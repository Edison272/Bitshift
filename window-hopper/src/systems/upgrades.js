/* upgrades.js — owns the downloadable upgrade catalog and progression:
 * tiered definitions (minor 2-3s / major 5-8s), Shifter/attack eligibility,
 * level-weighted offers, per-upgrade stack time growth, window download
 * progress (standing overlap, pause/resume, one-time completion), applying
 * stacks with descriptive stat-change toasts, mystery offers that open a
 * paused 3-card picker after download, and the minimalist canvas glyphs/labels
 * used by upgrade windows and picker cards.
 * Reads: WH.G { wins, U, lvl, xp, need, P, mystery }, WH.CFG, WH.util, WH.COL,
 *        WH.shifters, WH.difficulty.ramp, WH.windows.playerTouchesWin, WH.fx.
 * Exposes: WH.upgrades { CATALOG, get, stacks, eligible, windowTime, rollOffer,
 *          rollMysteryOffer, update, chooseMystery, cancelMystery, isPicking,
 *          drawIcon, DRAW_ICONS }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, lerp, TAU } = WH.util;
  const COL = WH.COL;
  const baseCtx = WH.dom.ctx;
  let ctx = baseCtx;

  const CATALOG = [
    // ---- Minor upgrades: strong stat gains, base download 2-3s ----
    { id: 'fire', name: 'Faster hits', desc: '+40% attack speed for all attacks', tier: 'minor', icon: 'fire', maxStacks: 8,
      apply() { G.U.fire *= 1.4; return '+40% attack speed'; } },
    { id: 'dmg', name: 'Heavier hits', desc: '+2 damage for all attacks', tier: 'minor', icon: 'dmg', maxStacks: 8,
      apply() { G.U.dmg = (G.U.dmg || 1) + 2; return '+2 damage'; } },
    { id: 'cd', name: 'Quick dash', desc: '-30% stamina recharge time', tier: 'minor', icon: 'cd', maxStacks: 6,
      apply() { G.U.cd *= 0.7; return '-30% dash recharge'; } },
    { id: 'speed', name: 'Window sprint', desc: '+24% speed on windows', tier: 'minor', icon: 'speed', maxStacks: 6,
      apply() {
        const before = G.U.speed || 1;
        G.U.speed = before * 1.24;
        return '+' + ((G.U.speed - before) * CFG.walk).toFixed(1) + ' speed';
      } },
    { id: 'dash', name: 'Long dash', desc: '+30% dash distance', tier: 'minor', icon: 'dash', maxStacks: 6,
      apply() { G.U.dash *= 1.3; return '+30% dash distance'; } },
    { id: 'life', name: 'Sturdy windows', desc: '+50% gray-window lifetime', tier: 'minor', icon: 'life', maxStacks: 5,
      apply() {
        G.U.life *= 1.5;
        for (const w of G.wins) {
          if (w.phase !== 'blink' && w.phase !== 'dead' && !w.upgrade && !w.abilityWindow) w.liveDur *= 1.5;
        }
        return '+50% window life';
      } },
    { id: 'slow', name: 'Slowing rounds', desc: 'Bullets slow enemies by 60% (up to 90%) for 2.5s', tier: 'minor', icon: 'slow', minLevel: 2, maxStacks: 5,
      apply() {
        const stacks = (G.U.slow = (G.U.slow || 0) + 1);
        const frac = Math.min(CFG.slowMax, CFG.slowBase + CFG.slowPerStack * (stacks - 1));
        return '-' + Math.round(frac * 100) + '% enemy speed';
      } },

    // ---- Major upgrades: new capability or play-changing stat, base 5-8s ----
    { id: 'atkSize', name: 'Expanded impact', desc: '+50% size/radius for all attacks and splash', tier: 'major', icon: 'aoe', minLevel: 3, maxStacks: 5,
      apply() { G.U.atkSize = (G.U.atkSize || 0) + 1; return '+50% attack size'; } },
    { id: 'hp', name: 'Extra health', desc: '+4 max HP and heal 2', tier: 'major', icon: 'health', minLevel: 3, maxStacks: 5,
      apply() {
        G.P.maxHp += 4;
        const before = G.P.hp;
        G.P.hp = Math.min(G.P.maxHp, G.P.hp + 2);
        if (G.P.hp > before) WH.fx.plusBurst(G.P.x, G.P.y, COL.arrow);
        return '+4 max HP';
      } },
    { id: 'dashAtk', name: 'Dash strike', desc: 'Dash through enemies: +2 damage and knockback per stack', tier: 'major', icon: 'strike', minLevel: 2, maxStacks: 5,
      apply() { G.U.dashAtk = (G.U.dashAtk || 0) + 1; return '+2 dash damage & knockback'; } },
    { id: 'regen', name: 'Regeneration', desc: 'Heal 2 HP every 8s (stacks shorten it)', tier: 'major', icon: 'regen', minLevel: 4, maxStacks: 5,
      apply() {
        G.U.regen = (G.U.regen || 0) + 1;
        const iv = WH.player.regenInterval();
        if (G.P) G.P.regenT = iv;
        const sec = Math.abs(iv - Math.round(iv)) < 0.05 ? String(Math.round(iv)) : iv.toFixed(1);
        return '+' + (CFG.regenHeal || 2) + 'hp/' + sec + 's';
      } },
    { id: 'multiShot', name: 'Multishot', desc: '+2 projectiles per shot', tier: 'major', icon: 'multishot', minLevel: 4, maxStacks: 3, shotOnly: true, weight: 0.8,
      apply() { G.U.multiShot = (G.U.multiShot || 0) + 2; return '+2 projectiles'; } },
    { id: 'homing', name: 'Homing rounds', desc: 'Player shots curve toward enemies (+1 rad/s turn)', tier: 'major', icon: 'homing', minLevel: 4, maxStacks: 3, shotOnly: true, weight: 0.8,
      apply() { G.U.homing = (G.U.homing || 0) + 1; return '+' + CFG.upgrades.homingTurnStep + ' rad/s homing'; } },
    { id: 'splash', name: 'Splash rounds', desc: 'Player shots burst for 1.4+ Units and 100%+ splash damage', tier: 'major', icon: 'splash', minLevel: 4, maxStacks: 3, shotOnly: true, weight: 0.8,
      apply() {
        const stacks = (G.U.splash = (G.U.splash || 0) + 1);
        const U = CFG.upgrades;
        const radius = U.splashRadiusUnits + U.splashRadiusStep * (stacks - 1);
        const frac = Math.min(U.splashDmgMax, U.splashDmgFrac + U.splashDmgStep * (stacks - 1));
        return 'Splash ' + radius.toFixed(1) + 'u, ' + Math.round(frac * 100) + '% dmg';
      } },

    // Speedrunner-only: Extra Dash window ability recharges faster.
    { id: 'momentum', only: 'speedrunner', name: 'Momentum', desc: 'Extra Dash window cooldown -30% per stack', tier: 'minor', icon: 'haste', minLevel: 2, maxStacks: 5, weight: 0.8,
      apply() { G.U.momentum = (G.U.momentum || 0) + 1; return '-30% Extra Dash cooldown'; } },

    // Necromancer-only: raised-ally health, speed/damage, lifetime.
    { id: 'allyHp', only: 'necromancer', name: 'Reinforced dead', desc: '+50% health for raised allies', tier: 'major', icon: 'health', minLevel: 3, maxStacks: 5,
      apply() {
        const step = CFG.shifters.necroAllyHpStep;
        G.U.allyHp = (G.U.allyHp || 0) + 1;
        const f = (1 + step * G.U.allyHp) / (1 + step * (G.U.allyHp - 1));
        for (const e of G.entities) if (e.blue && e.necroAlly && e.hp > 0) {
          const max = e.hpMax == null ? e.hp : e.hpMax;
          e.hpMax = max * f; e.hp *= f;
        }
        return '+50% ally health';
      } },
    { id: 'allyHaste', only: 'necromancer', name: 'Necrotic haste', desc: '+30% raised-ally speed and damage', tier: 'major', icon: 'haste', minLevel: 3, maxStacks: 5,
      apply() {
        const step = CFG.shifters.necroAllyHasteStep;
        G.U.allyHaste = (G.U.allyHaste || 0) + 1;
        const f = (1 + step * G.U.allyHaste) / (1 + step * (G.U.allyHaste - 1));
        for (const e of G.entities) if (e.blue && e.necroAlly && e.hp > 0) {
          e.speedMult = (e.speedMult == null ? 1 : e.speedMult) * f;
          e.dmgMult = (e.dmgMult == null ? 1 : e.dmgMult) * f;
        }
        return '+30% ally speed & dmg';
      } },
    { id: 'necroLife', only: 'necromancer', name: 'Lingering undeath', desc: '+0.6s raised-ally lifetime', tier: 'major', icon: 'lifetime', minLevel: 4, maxStacks: 5,
      apply() { G.U.necroLife = (G.U.necroLife || 0) + 1; return '+0.6s ally lifetime'; } },

    // Commander-only: reinforcement count and type quality.
    { id: 'allyCount', only: 'commander', name: 'Reinforcement count', desc: '+2 reinforcements per Reinforcements window', tier: 'major', icon: 'count', minLevel: 3, maxStacks: 4,
      apply() { G.U.allyCount = (G.U.allyCount || 0) + 1; return '+2 reinforcements'; } },
    { id: 'allyTier', only: 'commander', name: 'Elite reinforcements', desc: 'Improves reinforcement types (+2 tiers per stack)', tier: 'major', icon: 'tier', minLevel: 4, maxStacks: 4,
      apply() { G.U.allyTier = (G.U.allyTier || 0) + 2; return '+2 reinforcement tiers'; } }
  ];

  // Display-only pseudo-upgrade shown on unfinished mystery windows; never rolled.
  const MYSTERY_DEF = {
    id: 'mystery', name: 'Mystery upgrade', desc: 'Choose 1 of 3 upgrades',
    tier: 'mystery', icon: 'mystery', maxStacks: 0
  };

  const BY_ID = {};
  for (const def of CATALOG) BY_ID[def.id] = def;

  function get(id) { return BY_ID[id] || null; }
  function stacks(id) { return (G.U && G.U.n && G.U.n[id]) || 0; }

  function eligible(def) {
    if (!def) return false;
    if (def.only && (!WH.shifters || !WH.shifters.is(def.only))) return false;
    if (def.shotOnly && WH.shifters.current().attack === 'pulse') return false;
    if ((G.lvl || 1) < (def.minLevel || 1)) return false;
    return stacks(def.id) < (def.maxStacks == null ? Infinity : def.maxStacks);
  }

  function tierWeights(tier) {
    const U = CFG.upgrades;
    const pair = tier === 'major' ? U.majorWeight : U.minorWeight;
    const k = WH.difficulty.ramp();
    return lerp(pair[0], pair[1], k);
  }

  function weightFor(def) {
    return (def.weight == null ? 1 : def.weight) * tierWeights(def.tier);
  }

  function baseTimeFor(def) {
    const U = CFG.upgrades;
    const band = def.tier === 'major' ? U.majorTime : U.minorTime;
    return rand(band[0], band[1]);
  }

  // Next level of an already-invested upgrade takes longer.
  function windowTime(def, base, ownedStacks) {
    const U = CFG.upgrades;
    const mult = Math.min(U.stackTimeCap || Infinity, Math.pow(U.stackTimeMult || 1, ownedStacks || 0));
    return base * mult;
  }

  function offerFor(def) {
    const base = baseTimeFor(def);
    return {
      id: def.id, def, tier: def.tier, baseTime: base,
      total: windowTime(def, base, stacks(def.id)),
      progress: 0, started: false, active: false
    };
  }

  // Weighted roll from currently eligible upgrades, excluding ids already
  // offered by active upgrade windows. Returns the locked offer for the window.
  function rollOffer(exclude) {
    const ex = exclude || [];
    const pool = CATALOG.filter(def => eligible(def) && ex.indexOf(def.id) < 0);
    if (!pool.length) return null;
    let total = 0;
    const weights = pool.map(def => { const w = weightFor(def); total += w; return w; });
    let r = Math.random() * total, chosen = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r < 0) { chosen = pool[i]; break; }
    }
    return offerFor(chosen);
  }

  // Mystery windows lock `count` distinct weighted offers at spawn. Returns
  // null when fewer than three eligible upgrades are available (caller falls
  // back to a normal single-upgrade window).
  function rollMysteryOffer(exclude, count) {
    const U = CFG.upgrades;
    const n = count || U.mysteryChoices || 3;
    const ex = exclude || [];
    const pool = CATALOG.filter(def => eligible(def) && ex.indexOf(def.id) < 0);
    if (pool.length < n) return null;
    const choices = [];
    while (choices.length < n) {
      let total = 0;
      const weights = pool.map(def => { const w = weightFor(def); total += w; return w; });
      let r = Math.random() * total, chosen = pool.length - 1;
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r < 0) { chosen = i; break; }
      }
      choices.push(offerFor(pool[chosen]));
      pool.splice(chosen, 1);
    }
    const band = U.mysteryTime || [3, 5];
    const base = rand(band[0], band[1]);
    let maxStacks = 0;
    for (const c of choices) maxStacks = Math.max(maxStacks, stacks(c.id));
    return {
      id: MYSTERY_DEF.id, def: MYSTERY_DEF, tier: MYSTERY_DEF.tier, mystery: true,
      choices, baseTime: base, total: windowTime(MYSTERY_DEF, base, maxStacks),
      progress: 0, started: false, active: false
    };
  }

  function isPicking() { return !!(G.mystery && G.mystery.active); }

  function hidePicker() {
    const el = WH.dom.mystery;
    if (el) { el.hidden = true; el.className = 'mystery'; }
  }

  function cancelMystery() {
    G.mystery = null;
    hidePicker();
    if (WH.dom.mysteryCards) WH.dom.mysteryCards.innerHTML = '';
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, ch => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
  }

  function renderPicker(choices) {
    const cards = WH.dom.mysteryCards;
    if (!cards) return;
    let html = '';
    for (let i = 0; i < choices.length; i++) {
      const def = choices[i].def;
      html += '<button type="button" class="mystery-card ' + escapeHtml(def.tier) + '" data-index="' + i + '">' +
        '<span class="mystery-key">' + (i + 1) + '</span>' +
        '<canvas class="mystery-icon" width="112" height="112" aria-hidden="true"></canvas>' +
        '<span class="mystery-name">' + escapeHtml(def.name) + '</span>' +
        '<span class="mystery-desc">' + escapeHtml(def.desc) + '</span>' +
        '<span class="mystery-tier"><i></i>' + escapeHtml(def.tier) + '</span>' +
        '</button>';
    }
    cards.innerHTML = html;
    // Canvas icons are drawn after the DOM nodes exist; the headless test stub
    // has no querySelectorAll, so icon rendering is skipped there.
    if (typeof cards.querySelectorAll === 'function') {
      const nodes = cards.querySelectorAll('.mystery-card');
      for (let i = 0; i < nodes.length; i++) {
        const c = choices[i];
        const cv = nodes[i].querySelector ? nodes[i].querySelector('.mystery-icon') : null;
        const cctx = cv && cv.getContext ? cv.getContext('2d') : null;
        if (!c || !cctx) continue;
        if (cctx.setTransform) cctx.setTransform(1, 0, 0, 1, 0, 0);
        cctx.clearRect(0, 0, 112, 112);
        drawIcon(c.def.icon, 56, 56, 36, cctx);
      }
    }
  }

  function openPicker(w, u) {
    G.mystery = { win: w, choices: u.choices.slice(), active: true };
    renderPicker(G.mystery.choices);
    const el = WH.dom.mystery;
    if (el) { el.hidden = false; el.className = 'mystery'; }
    if (el && el.focus) el.focus();
  }

  // Choosing a card applies that upgrade once, consumes the mystery window, and
  // closes the paused picker. Additional choice input is ignored.
  function chooseMystery(index) {
    const m = G.mystery;
    if (!m || !m.active) return false;
    const choice = m.choices[index];
    if (!choice) return false;
    m.active = false;
    const w = m.win;
    const gained = choice.def.apply();
    if (!G.U.n) G.U.n = {};
    G.U.n[choice.id] = (G.U.n[choice.id] || 0) + 1;
    if (w) {
      w.upgradeOrigin = true;
      w.upgrade = null;
      w.used = true;
    }
    G.mystery = null;
    hidePicker();
    if (WH.dom.mysteryCards) WH.dom.mysteryCards.innerHTML = '';
    if (WH.dom.stage && WH.dom.stage.focus) WH.dom.stage.focus();
    if (gained && WH.fx && WH.fx.floatText) WH.fx.floatText(gained, COL.upgLoad);
    if (w) {
      const cx = w.x + w.w / 2, cy = w.y + w.h / 2;
      WH.fx.ring(cx, cy, Math.max(20, Math.min(w.w, w.h) * 0.48), COL.upgLoad, 0.34);
      WH.fx.explode(cx, cy, 16, 8, COL.upgLoad);
    }
    return true;
  }

  function finish(w) {
    const u = w.upgrade;
    if (!u) return;
    u.progress = u.total;
    u.active = false;
    if (u.mystery) { openPicker(w, u); return; }
    const gained = u.def.apply();
    G.U.n[u.id] = (G.U.n[u.id] || 0) + 1;
    // Consumed upgrade window reverts to an ordinary gray platform for the
    // rest of its lifetime (origin marker keeps it outside the normal cap).
    w.upgradeOrigin = true;
    w.upgrade = null;
    w.used = true;
    if (gained && WH.fx && WH.fx.floatText) WH.fx.floatText(gained, COL.upgLoad);
    const cx = w.x + w.w / 2, cy = w.y + w.h / 2;
    WH.fx.ring(cx, cy, Math.max(20, Math.min(w.w, w.h) * 0.48), COL.upgLoad, 0.34);
    WH.fx.explode(cx, cy, 16, 8, COL.upgLoad);
  }

  // Standing on an unfinished upgrade window accumulates download time.
  // Leaving pauses progress; it never resets except when the window expires.
  // A completed mystery window opens the paused picker instead of applying.
  function update(dt) {
    if (isPicking()) return;
    const done = [];
    for (const w of G.wins) {
      const u = w.upgrade;
      if (!u) continue;
      u.active = false;
      if (w.phase === 'tele' || w.phase === 'dead') continue;
      if (WH.windows.playerTouchesWin(w)) {
        u.started = true;
        u.active = true;
        u.progress = Math.min(u.total, u.progress + dt);
        if (u.progress >= u.total - 1e-9) done.push(w);
      }
      // Align the lifetime tick windows.update made with the pre-player-update
      // position: actively downloading must leave lifeAge unchanged.
      if (w.phase === 'live') {
        const ticked = !!w.lifeTicked;
        if (u.active && ticked) w.lifeAge = Math.max(0, w.lifeAge - dt);
        else if (!u.active && !ticked) w.lifeAge = (w.lifeAge || 0) + dt;
        w.lifeTicked = false;
      }
    }
    for (const w of done) {
      if (isPicking()) break;                                  // finish remaining completions after the pick
      if (w.upgrade) finish(w);
    }
  }

  // ---- Minimal canvas glyphs: white line/dot marks with green/purple accents ----
  function dot(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  function oval(x, y, rx, ry, rot, color) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot || 0);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function strokeArc(x, y, r, a0, a1) {
    ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.stroke();
  }
  function plus(x, y, arm, thick, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x - thick / 2, y - arm, thick, arm * 2);
    ctx.fillRect(x - arm, y - thick / 2, arm * 2, thick);
  }
  function dottedRing(cx, cy, ringR, count, dotR, color, start) {
    for (let i = 0; i < count; i++) {
      const a = (start || 0) + i / count * TAU;
      dot(cx + Math.cos(a) * ringR, cy + Math.sin(a) * ringR, dotR, color);
    }
  }

  const DRAW_ICONS = {
    speed() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 0.15;
      strokeArc(0.28, 0, 0.4, 0, TAU);
      const ys = [-0.24, 0, 0.24], xs = [-0.86, -0.7, -0.82];
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(xs[i], ys[i]); ctx.lineTo(-0.32, ys[i]); ctx.stroke();
      }
    },
    fire() {
      const ink = COL.upgInk;
      oval(-0.42, 0.2, 0.16, 0.11, -0.55, ink);
      oval(-0.18, -0.1, 0.16, 0.11, -0.55, ink);
      oval(0.16, 0.18, 0.16, 0.11, -0.55, ink);
      oval(0.4, -0.14, 0.16, 0.11, -0.55, ink);
      dot(0, 0.02, 0.075, COL.upgAccent);
    },
    dmg() {
      const ink = COL.upgInk;
      dot(0, 0, 0.28, ink);
      ctx.strokeStyle = ink; ctx.lineWidth = 0.14;
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 0.5, Math.sin(a) * 0.5);
        ctx.lineTo(Math.cos(a) * 0.78, Math.sin(a) * 0.78);
        ctx.stroke();
      }
      dot(-0.58, -0.58 * 0 + 0.58, 0.07, COL.upgAccent);
    },
    cd() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.15;
      strokeArc(0, 0, 0.55, -Math.PI * 0.62, Math.PI * 0.92);
      ctx.beginPath();
      ctx.moveTo(0.23, 0.52); ctx.lineTo(0.48, 0.76); ctx.lineTo(0.63, 0.43);
      ctx.closePath(); ctx.fillStyle = ink; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, -0.32); ctx.lineTo(0, 0.05); ctx.lineTo(0.3, 0.23); ctx.stroke();
      dot(0, 0.05, 0.075, COL.upgAccent);
    },
    dash() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.17;
      for (let i = 0; i < 2; i++) {
        const x = -0.55 + i * 0.44;
        ctx.beginPath(); ctx.moveTo(x, -0.42); ctx.lineTo(x + 0.38, 0); ctx.lineTo(x, 0.42); ctx.stroke();
      }
      dot(0.62, 0, 0.11, COL.upgAccent);
    },
    life() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.13;
      ctx.strokeRect(-0.68, -0.55, 1.36, 1.1);
      ctx.beginPath(); ctx.moveTo(-0.68, -0.22); ctx.lineTo(0.68, -0.22); ctx.stroke();
      for (let i = 0; i < 3; i++) dot(-0.45 + i * 0.2, -0.385, 0.055, ink);
      dot(0, 0.2, 0.13, COL.upgAccent);
    },
    health() {
      dottedRing(0, 0, 0.72, 12, 0.095, COL.upgAlt, -Math.PI / 2);
      plus(0, 0, 0.32, 0.16, COL.upgInk);
    },
    regen() {
      dottedRing(0, 0, 0.72, 10, 0.085, COL.upgAccent, -Math.PI / 2);
      ctx.strokeStyle = COL.upgInk; ctx.lineWidth = 0.12;
      strokeArc(0, 0, 0.43, Math.PI * 0.22, Math.PI * 1.38);
      ctx.beginPath(); ctx.moveTo(-0.29, 0.41); ctx.lineTo(-0.43, 0.16); ctx.lineTo(-0.15, 0.23); ctx.closePath();
      ctx.fillStyle = COL.upgInk; ctx.fill();
      plus(0, 0, 0.2, 0.12, COL.upgInk);
    },
    slow() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.15;
      strokeArc(0.34, 0, 0.34, 0, TAU);
      oval(-0.55, -0.16, 0.16, 0.085, 0, ink);
      oval(-0.28, 0.1, 0.13, 0.075, 0, ink);
      dot(0.34, 0, 0.11, COL.upgAlt);
      dot(-0.58, 0.4, 0.08, COL.upgAlt);
    },
    aoe() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.14;
      strokeArc(0, 0, 0.35, 0, TAU);
      dottedRing(0, 0, 0.75, 8, 0.085, COL.upgAccent, -Math.PI / 2);
      dot(0, 0, 0.15, ink);
    },
    splash() {
      const ink = COL.upgInk;
      strokeArc(0, 0.24, 0.44, Math.PI * 1.12, Math.PI * 1.88);
      ctx.strokeStyle = ink; ctx.lineWidth = 0.14;
      dot(0, 0.25, 0.155, ink);
      dottedRing(0, 0.24, 0.68, 7, 0.085, COL.upgAccent, -Math.PI / 2);
      dot(0, -0.48, 0.09, ink);
    },
    strike() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.16;
      strokeArc(-0.12, 0, 0.38, 0, TAU);
      ctx.beginPath(); ctx.moveTo(-0.7, 0.55); ctx.lineTo(0.66, -0.56); ctx.stroke();
      dot(0.56, -0.48, 0.11, COL.upgAccent);
      dot(-0.55, 0.45, 0.085, COL.upgAccent);
    },
    haste() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.15;
      strokeArc(0.28, 0, 0.4, 0, TAU);
      ctx.strokeStyle = COL.upgAccent;
      ctx.beginPath(); ctx.moveTo(-0.85, -0.25); ctx.lineTo(-0.43, -0.25); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.78, 0); ctx.lineTo(-0.34, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-0.85, 0.25); ctx.lineTo(-0.43, 0.25); ctx.stroke();
      dot(0.28, 0, 0.11, ink);
    },
    lifetime() {
      dottedRing(0, 0, 0.7, 12, 0.085, COL.upgAccent, -Math.PI / 2);
      ctx.strokeStyle = COL.upgInk; ctx.lineWidth = 0.13;
      strokeArc(0, 0, 0.35, 0, TAU);
      dot(0, 0, 0.2, COL.upgAlt);
      dot(0.52, 0.5, 0.07, COL.upgInk);
    },
    count() {
      const ink = COL.upgInk;
      dot(-0.42, 0.22, 0.18, ink);
      dot(0.02, 0.34, 0.18, ink);
      dot(0.42, 0.12, 0.18, ink);
      plus(0.2, -0.38, 0.25, 0.09, COL.upgAccent);
    },
    tier() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.15;
      for (let i = 0; i < 3; i++) {
        const y = -0.42 + i * 0.37;
        ctx.beginPath(); ctx.moveTo(-0.5, y + 0.2); ctx.lineTo(0, y - 0.15); ctx.lineTo(0.5, y + 0.2); ctx.stroke();
      }
      dot(0, -0.68, 0.1, COL.upgAccent);
    },
    multishot() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.13;
      strokeArc(0, 0.34, 0.5, Math.PI * 1.12, Math.PI * 1.88);
      oval(0, -0.48, 0.09, 0.15, 0, ink);
      oval(0, -0.1, 0.09, 0.15, 0, ink);
      oval(-0.55, 0.06, 0.075, 0.13, -0.75, COL.upgAccent);
      oval(-0.31, 0.34, 0.075, 0.13, -0.5, COL.upgAccent);
      oval(0.55, 0.06, 0.075, 0.13, 0.75, COL.upgAccent);
      oval(0.31, 0.34, 0.075, 0.13, 0.5, COL.upgAccent);
    },
    homing() {
      const ink = COL.upgInk;
      ctx.strokeStyle = ink; ctx.lineWidth = 0.13;
      strokeArc(0.36, -0.25, 0.3, 0, TAU);
      ctx.strokeStyle = COL.upgAccent; ctx.lineWidth = 0.1;
      ctx.beginPath();
      ctx.moveTo(-0.76, 0.55);
      ctx.quadraticCurveTo(-0.66, -0.1, -0.06, -0.26);
      ctx.stroke();
      dot(-0.72, 0.48, 0.11, COL.upgAccent);
      dot(-0.35, 0.05, 0.075, COL.upgAccent);
      dot(0.36, -0.25, 0.12, ink);
    },
    mystery() {
      const ink = COL.upgInk;
      dottedRing(0, 0, 0.84, 10, 0.065, COL.upgAlt, -Math.PI / 2);
      ctx.strokeStyle = ink; ctx.lineWidth = 0.15;
      ctx.beginPath();
      ctx.arc(0, -0.16, 0.34, Math.PI * 0.85, Math.PI * 2.25);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0.17, 0.14);
      ctx.quadraticCurveTo(0, 0.2, 0, 0.38);
      ctx.stroke();
      dot(0, 0.62, 0.095, COL.upgAlt);
    }
  };

  function drawIcon(iconId, cx, cy, r, targetCtx) {
    const prev = ctx;
    if (targetCtx) ctx = targetCtx;
    try {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(r, r);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(8, 28, 18, 0.55)';
      ctx.shadowBlur = 0.16;
      const fn = DRAW_ICONS[iconId] || DRAW_ICONS.aoe;
      fn();
      ctx.restore();
    } finally {
      ctx = prev;
    }
  }

  WH.upgrades = {
    CATALOG, get, stacks, eligible, baseTimeFor, windowTime, rollOffer, rollMysteryOffer,
    update, chooseMystery, cancelMystery, isPicking, drawIcon, DRAW_ICONS
  };
})();
