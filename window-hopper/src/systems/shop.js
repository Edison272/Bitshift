/* shop.js — owns the upgrade catalog/prices and the F-to-open shop overlay:
 * 3 displayed upgrades, buying (deducts tokens, applies the upgrade, rerolls
 * unlocked slots), per-slot lock toggles (locked slots survive rerolls),
 * restock (10 tokens, doubling each restock) and rendering. While the shop is
 * open G.mode === 'shop' so the game is paused.
 * Reads: WH.G { mode, tokens, U, shop, P, wins, entities, W, H }, WH.CFG,
 *        WH.util.shuffle, WH.dom { shop, shopCards, shopBalance, shopRestock, stage },
 *        WH.hud.setHint.
 * Exposes: WH.shop { UPGRADES, byId, priceFor, hasAffordable, open, close,
 *          hide, buy, restock, toggleLock, fillUnlocked, render, isOpen }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { shuffle } = WH.util;
  const dom = WH.dom;

  // Upgrade pool. `price` is the base token price before the +50% per-owned
  // stack multiplier; `only` restricts an entry to one Shifter.
  const UPGRADES = [
    { id: 'fire',  price: 20, name: 'Faster hits',      desc: '+20% attack speed for all attacks', apply() { G.U.fire *= 1.2; } },
    { id: 'dmg',   price: 20, name: 'Heavier hits',     desc: '+1 damage for all attacks',        apply() { G.U.dmg = (G.U.dmg || 1) + 1; } },
    { id: 'atkSize', price: 25, name: 'Expanded impact', desc: '+25% size for all player attacks',
      apply() { G.U.atkSize = (G.U.atkSize || 0) + 1; } },
    { id: 'cd',    price: 10, name: 'Quick dash',      desc: '-15% stamina recharge time',     apply() { G.U.cd *= 0.85; } },
    { id: 'speed', price: 10, name: 'Window sprint',   desc: '+12% speed on windows',        apply() { G.U.speed *= 1.12; } },
    { id: 'dash',  price: 10, name: 'Long dash',       desc: '+15% dash distance',           apply() { G.U.dash *= 1.15; } },
    { id: 'life',  price: 15, name: 'Sturdy windows',  desc: '+25% gray-window lifetime',
      apply() { G.U.life *= 1.25; for (const w of G.wins) if (w.phase !== 'blink') w.liveDur *= 1.25; } },
    { id: 'hp',    price: 20, name: 'Extra health',    desc: '+2 max HP and heal 1',
      apply() {
        G.P.maxHp += 2;
        const before = G.P.hp;
        G.P.hp = Math.min(G.P.maxHp, G.P.hp + 1);
        if (G.P.hp > before) WH.fx.plusBurst(G.P.x, G.P.y, WH.COL.arrow);
      } },
    { id: 'dashAtk', price: 25, name: 'Dash strike',   desc: 'Dashing through enemies deals damage and knocks them back (stacks stronger)',
      apply() { G.U.dashAtk = (G.U.dashAtk || 0) + 1; } },
    { id: 'slow',  price: 15, name: 'Slowing rounds',  desc: 'Bullets slow enemies by 30% for 2.5s (stacks stronger)',
      apply() { G.U.slow = (G.U.slow || 0) + 1; } },
    { id: 'regen', price: 20, name: 'Regeneration',    desc: 'Heal 1 HP every 8s (stacks shorten interval)',
      apply() { G.U.regen = (G.U.regen || 0) + 1; if (G.P) G.P.regenT = WH.player.regenInterval(); } },
    // Speedrunner-only upgrade: Extra Dash window ability recharges faster.
    { id: 'momentum', price: 20, only: 'speedrunner', name: 'Momentum windows', desc: 'Extra Dash window cooldown -15% per stack',
      apply() { G.U.momentum = (G.U.momentum || 0) + 1; } },
    // Necromancer-only upgrades: raised-ally health, speed/damage, lifetime.
    { id: 'allyHp', price: 20, only: 'necromancer', name: 'Reinforced dead', desc: '+25% health for raised blue allies',
      apply() {
        const step = CFG.shifters.necroAllyHpStep;
        G.U.allyHp = (G.U.allyHp || 0) + 1;
        const f = (1 + step * G.U.allyHp) / (1 + step * (G.U.allyHp - 1));
        for (const e of G.entities) if (e.blue && e.necroAlly && e.hp > 0) {
          const max = e.hpMax == null ? e.hp : e.hpMax;
          e.hpMax = max * f; e.hp *= f;
        }
      } },
    { id: 'allyHaste', price: 20, only: 'necromancer', name: 'Necrotic haste', desc: '+15% raised-ally speed and damage',
      apply() {
        const step = CFG.shifters.necroAllyHasteStep;
        G.U.allyHaste = (G.U.allyHaste || 0) + 1;
        const f = (1 + step * G.U.allyHaste) / (1 + step * (G.U.allyHaste - 1));
        for (const e of G.entities) if (e.blue && e.necroAlly && e.hp > 0) {
          e.speedMult = (e.speedMult == null ? 1 : e.speedMult) * f;
          e.dmgMult = (e.dmgMult == null ? 1 : e.dmgMult) * f;
        }
      } },
    { id: 'necroLife', price: 15, only: 'necromancer', name: 'Lingering undeath', desc: '+0.3s lifetime for raised blue allies',
      apply() { G.U.necroLife = (G.U.necroLife || 0) + 1; } },
    // Commander-only upgrades: reinforcement count and type quality.
    { id: 'allyCount', price: 25, only: 'commander', name: 'Reinforcement count', desc: '+1 reinforcement per Reinforcements window',
      apply() { G.U.allyCount = (G.U.allyCount || 0) + 1; } },
    { id: 'allyTier', price: 25, only: 'commander', name: 'Elite reinforcements', desc: 'Improves reinforcement types (shooters most common, beamers rarest)',
      apply() { G.U.allyTier = (G.U.allyTier || 0) + 1; } }
  ];

  const byId = id => UPGRADES.find(u => u.id === id);

  // Inline line-art icons keyed by upgrade id (white 3px strokes, 48x48).
  const svg = inner => '<svg class="up-ico" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + inner + '</svg>';
  const ICONS = {
    fire: svg('<path d="M6 17h14M6 24h10M6 31h14"/><circle cx="33" cy="24" r="8"/>'),
    dmg: svg('<circle cx="24" cy="24" r="14"/><circle cx="24" cy="24" r="4.5"/><path d="M24 4v7M24 37v7M4 24h7M37 24h7"/>'),
    atkSize: svg('<path d="M9 19V9h10M39 29v10H29"/><path d="M9 9l11 11M39 39L28 28"/><path d="M34 20l5 4-5 4M14 28l-5-4 5-4"/>'),
    cd: svg('<circle cx="24" cy="24" r="15"/><path d="M24 14v11l8 5"/>'),
    speed: svg('<path d="M11 12l11 12-11 12M27 12l11 12-11 12"/>'),
    dash: svg('<path d="M7 24h31M28 13l11 11-11 11"/><path d="M7 14h8M7 34h8"/>'),
    life: svg('<rect x="8" y="10" width="32" height="28" rx="3"/><path d="M8 18h32M19 18v20"/>'),
    hp: svg('<path d="M24 40S7 30 7 18a9 9 0 0 1 17-4 9 9 0 0 1 17 4c0 12-17 22-17 22z"/><path d="M24 17v12M18 23h12"/>'),
    dashAtk: svg('<path d="M7 41L28 20M22 12l14 14M13 29l6 6"/><circle cx="34" cy="14" r="6"/>'),
    slow: svg('<path d="M24 6v36M8 15l32 18M40 15L8 33"/><path d="M18 9l6 5 6-5M18 39l6-5 6 5"/>'),
    regen: svg('<path d="M38 24a14 14 0 1 1-4.1-9.9"/><path d="M38 10v9h-9"/><path d="M24 18v12M18 24h12"/>'),
    momentum: svg('<path d="M8 34a16 16 0 1 1 32 0"/><path d="M24 34l9-11"/><circle cx="24" cy="34" r="3"/>'),
    allyHp: svg('<path d="M24 6l14 5v11c0 9-6 16-14 20-8-4-14-11-14-20V11z"/><path d="M24 16v12M18 22h12"/>'),
    allyHaste: svg('<path d="M27 4L11 27h11l-2 17 17-24H26z"/>'),
    necroLife: svg('<path d="M13 7h22M13 41h22M15 7c0 9 9 11 9 17s-9 8-9 17M33 7c0 9-9 11-9 17s9 8 9 17"/>'),
    allyCount: svg('<circle cx="14" cy="24" r="7"/><circle cx="30" cy="15" r="6"/><circle cx="32" cy="33" r="6"/>'),
    allyTier: svg('<path d="M24 5l5.6 11.4 12.6 1.8-9.1 8.9 2.1 12.5L24 33.7 12.8 39.6l2.1-12.5-9.1-8.9 12.6-1.8z"/>')
  };
  const FALLBACK_ICON = svg('<circle cx="24" cy="24" r="14"/><path d="M24 10v28M10 24h28"/>');
  const STAR_SVG = '<svg class="star-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4l2.95 6 6.62.95-4.8 4.67 1.14 6.6L12 17.5l-5.91 3.12 1.14-6.6L2.43 9.35 9.05 8.4z"/></svg>';
  const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const UNLOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7-2.6"/></svg>';

  function eligiblePool() {
    const shifterId = WH.shifters.current().id;
    return UPGRADES.filter(u => !u.only || u.only === shifterId);
  }

  // Base price raised 50% per already-owned stack, rounded up to a clean 5.
  function priceFor(u, owned) {
    if (!u) return 0;
    const n = owned == null ? ((G.U.n && G.U.n[u.id]) || 0) : owned;
    const step = CFG.upgradePriceStep == null ? 1.5 : CFG.upgradePriceStep;
    const round = CFG.upgradePriceRound || 1;
    return Math.ceil(u.price * Math.pow(step, n) / round) * round;
  }

  // Reroll every unlocked slot, excluding upgrades kept in locked slots and
  // avoiding duplicates within the displayed three.
  function fillUnlocked() {
    const slots = G.shop.slots;
    const taken = new Set();
    for (const s of slots) if (s.locked && s.id) taken.add(s.id);
    const available = shuffle(eligiblePool().filter(u => !taken.has(u.id)));
    for (const s of slots) {
      if (s.locked && s.id) continue;
      let u = available.shift();
      if (!u) {
        const extra = eligiblePool().filter(x => !taken.has(x.id));
        u = extra.length ? extra[Math.floor(Math.random() * extra.length)] : byId(s.id) || UPGRADES[0];
      }
      s.id = u.id;
      taken.add(u.id);
    }
  }

  function ensureSlots() {
    const want = CFG.shopChoices || 3;
    if (!G.shop || !Array.isArray(G.shop.slots) || G.shop.slots.length !== want) {
      G.shop = G.shop || { restockCost: CFG.restockBase };
      G.shop.restockCost = G.shop.restockCost || CFG.restockBase;
      G.shop.slots = Array.from({ length: want }, () => ({ id: null, locked: false }));
      fillUnlocked();
    }
  }

  // True while at least one currently offered shop slot is affordable.
  function hasAffordable() {
    ensureSlots();
    for (const slot of G.shop.slots) {
      const u = byId(slot.id);
      if (u && G.tokens >= priceFor(u)) return true;
    }
    return false;
  }

  function render() {
    if (!dom.shopCards) return;
    ensureSlots();
    if (dom.shopBalance) dom.shopBalance.textContent = String(G.tokens);
    dom.shopCards.innerHTML = G.shop.slots.map((slot, i) => {
      const u = byId(slot.id);
      if (!u) return '';
      const owned = (G.U.n && G.U.n[u.id]) || 0;
      const price = priceFor(u);
      const can = G.tokens >= price;
      const lockTxt = slot.locked ? 'Locked' : 'Unlocked';
      const lockIcon = slot.locked ? LOCK_SVG : UNLOCK_SVG;
      return '<div class="shop-slot' + (slot.locked ? ' is-locked' : '') + '" data-slot="' + i + '">' +
        '<div class="shop-lv">Lv. ' + (owned + 1) + '</div>' +
        '<button type="button" class="shop-card" data-buy="' + i + '"' + (can ? '' : ' disabled') +
          ' aria-label="Buy ' + u.name + ' for ' + price + ' tokens: ' + u.desc + '">' +
          '<span class="shop-icon">' + (ICONS[u.id] || FALLBACK_ICON) + '</span>' +
          '<span class="shop-nm">' + u.name + '</span>' +
          '<span class="shop-ds">' + u.desc + '</span>' +
        '</button>' +
        '<div class="shop-price' + (can ? '' : ' short') + '">' + STAR_SVG + '<span>' + price + '</span></div>' +
        '<button type="button" class="shop-lock' + (slot.locked ? ' locked' : '') + '" data-lock="' + i +
          '" aria-pressed="' + (slot.locked ? 'true' : 'false') + '" aria-label="' + lockTxt + ' slot: ' +
          u.name + '" title="' + (slot.locked ? 'Unlock slot' : 'Lock slot (kept on refresh)') + '">' +
          lockIcon + '<span class="shop-lock-txt">' + lockTxt + '</span>' +
        '</button>' +
      '</div>';
    }).join('');
    const canRestock = G.tokens >= G.shop.restockCost;
    if (dom.shopRestock) {
      dom.shopRestock.disabled = !canRestock;
      dom.shopRestock.innerHTML = '<span>restock</span><span class="shop-cost">' + STAR_SVG +
        '<span>' + G.shop.restockCost + '</span></span>';
    }
  }

  function focusFirst() {
    if (!dom.shopCards || !dom.shopCards.querySelector) return;
    const b = dom.shopCards.querySelector('button:not([disabled])') || dom.shopRestock;
    if (b && b.focus) b.focus();
  }

  function isOpen() { return G.mode === 'shop'; }

  function open() {
    if (G.mode !== 'play') return false;
    ensureSlots();
    G.mode = 'shop';
    G.keys = {}; G.dashBuf = 0;
    if (dom.shop) dom.shop.hidden = false;
    render();
    WH.hud.setHint();
    focusFirst();
    return true;
  }

  function close() {
    if (G.mode !== 'shop') return false;
    if (dom.shop) dom.shop.hidden = true;
    G.mode = 'play';
    G.keys = {};
    WH.hud.setHint();
    if (dom.stage && dom.stage.focus) dom.stage.focus();
    return true;
  }

  function hide() {
    if (dom.shop) dom.shop.hidden = true;
  }

  function buy(i) {
    ensureSlots();
    const slot = G.shop.slots[i];
    const u = slot && byId(slot.id);
    if (!u) return false;
    const price = priceFor(u);
    if (G.tokens < price) return false;
    G.tokens -= price;
    u.apply();
    G.U.n[u.id] = (G.U.n[u.id] || 0) + 1;
    fillUnlocked();                                             // locked slots keep their upgrades
    render();
    return true;
  }

  function restock() {
    ensureSlots();
    const cost = G.shop.restockCost;
    if (G.tokens < cost) return false;
    G.tokens -= cost;
    fillUnlocked();
    G.shop.restockCost = Math.round(cost * (CFG.restockMult == null ? 2 : CFG.restockMult));
    render();
    return true;
  }

  function toggleLock(i) {
    ensureSlots();
    const slot = G.shop.slots[i];
    if (!slot) return false;
    slot.locked = !slot.locked;
    render();
    return slot.locked;
  }

  WH.shop = { UPGRADES, byId, priceFor, hasAffordable, open, close, hide, buy, restock, toggleLock, fillUnlocked, render, isOpen };
})();
