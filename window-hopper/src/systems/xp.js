/* xp.js — owns XP/level progression (fixed per-type red-entity XP drops scaled
 * 1x -> 2x over 2 minutes), the upgrade pool (data entries, including
 * Shifter-only Necromancer, Commander, and Knight upgrades), the level-up
 * queue, random card options, picking and overlay DOM rendering.
 * Reads: WH.G { xp, need, lvl, picks, mode, options, U, wins, P, t }, WH.CFG,
 *        WH.util.shuffle/lerp, WH.dom { lv, lvCards, stage }, WH.hud.setHint.
 * Exposes: WH.xp { UPGRADES, addXp, dropFor, timeScale, gainFor, openLevelUp,
 *          choose, hideOverlay }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { shuffle, lerp } = WH.util;
  const dom = WH.dom;

  const UPGRADES = [
    { id: 'fire',  name: 'Rapid fire',      desc: '+20% fire rate',               apply() { G.U.fire *= 1.2; } },
    { id: 'dmg',   name: 'Heavy rounds',    desc: '+1 bullet damage',             apply() { G.U.dmg = (G.U.dmg || 1) + 1; } },
    { id: 'cd',    name: 'Quick dash',      desc: '-15% dash cooldown',           apply() { G.U.cd *= 0.85; } },
    { id: 'speed', name: 'Window sprint',   desc: '+12% speed on windows',        apply() { G.U.speed *= 1.12; } },
    { id: 'dash',  name: 'Long dash',       desc: '+15% dash distance',           apply() { G.U.dash *= 1.15; } },
    { id: 'life',  name: 'Sturdy windows',  desc: '+25% gray-window lifetime',
      apply() { G.U.life *= 1.25; for (const w of G.wins) if (w.phase !== 'blink') w.liveDur *= 1.25; } },
    { id: 'hp',    name: 'Extra health',    desc: '+2 max HP and heal 1',
      apply() {
        G.P.maxHp += 2;
        const before = G.P.hp;
        G.P.hp = Math.min(G.P.maxHp, G.P.hp + 1);
        if (G.P.hp > before) WH.fx.plusBurst(G.P.x, G.P.y, WH.COL.arrow);
      } },
    { id: 'dashAtk', name: 'Dash strike',   desc: 'Dashing through red entities deals damage and knocks them back (stacks stronger)',
      apply() { G.U.dashAtk = (G.U.dashAtk || 0) + 1; } },
    { id: 'slow',  name: 'Slowing rounds',  desc: 'Bullets slow red entities by 30% for 2.5s (stacks stronger)',
      apply() { G.U.slow = (G.U.slow || 0) + 1; } },
    { id: 'regen', name: 'Regeneration',    desc: 'Heal 1 HP every 8s (stacks shorten interval)',
      apply() { G.U.regen = (G.U.regen || 0) + 1; if (G.P) G.P.regenT = WH.player.regenInterval(); } },
    // Speedrunner-only upgrade: Extra Dash windows become more common.
    { id: 'extraDashRate', only: 'speedrunner', name: 'Momentum windows', desc: 'Extra Dash windows are 50% more common per stack',
      apply() { G.U.extraDashRate = (G.U.extraDashRate || 0) + 1; } },
    // Necromancer-only upgrades: raised-ally health, speed/damage, lifetime.
    { id: 'allyHp', only: 'necromancer', name: 'Reinforced dead', desc: '+25% health for raised blue allies',
      apply() {
        const step = CFG.shifters.necroAllyHpStep;
        G.U.allyHp = (G.U.allyHp || 0) + 1;
        const f = (1 + step * G.U.allyHp) / (1 + step * (G.U.allyHp - 1));
        for (const e of G.entities) if (e.blue && e.necroAlly && e.hp > 0) {
          const max = e.hpMax == null ? e.hp : e.hpMax;
          e.hpMax = max * f; e.hp *= f;
        }
      } },
    { id: 'allyHaste', only: 'necromancer', name: 'Necrotic haste', desc: '+15% raised-ally speed and damage',
      apply() {
        const step = CFG.shifters.necroAllyHasteStep;
        G.U.allyHaste = (G.U.allyHaste || 0) + 1;
        const f = (1 + step * G.U.allyHaste) / (1 + step * (G.U.allyHaste - 1));
        for (const e of G.entities) if (e.blue && e.necroAlly && e.hp > 0) {
          e.speedMult = (e.speedMult == null ? 1 : e.speedMult) * f;
          e.dmgMult = (e.dmgMult == null ? 1 : e.dmgMult) * f;
        }
      } },
    { id: 'necroLife', only: 'necromancer', name: 'Lingering undeath', desc: '+0.3s lifetime for raised blue allies',
      apply() { G.U.necroLife = (G.U.necroLife || 0) + 1; } },
    // Commander-only upgrades: reinforcement count and type quality.
    { id: 'allyCount', only: 'commander', name: 'Reinforcement count', desc: '+1 reinforcement per Reinforcements window',
      apply() { G.U.allyCount = (G.U.allyCount || 0) + 1; } },
    { id: 'allyTier', only: 'commander', name: 'Elite reinforcements', desc: 'Improves reinforcement types (shooters most common, beamers rarest)',
      apply() { G.U.allyTier = (G.U.allyTier || 0) + 1; } },
    // Knight-only upgrade: larger AoE pulse (matches the reticle radius).
    { id: 'knightSize', only: 'knight', name: 'Expanded impact', desc: '+25% Knight attack size',
      apply() { G.U.knightSize = (G.U.knightSize || 0) + 1; } }
  ];

  // Fixed base XP per red entity type (rarer = larger), reduced 10% overall
  // (xpDropMult), then multiplied by a global 1x -> 2x time scale over
  // CFG.xpScaleSeconds (2 minutes).
  function dropFor(type) {
    const mult = CFG.xpDropMult == null ? 1 : CFG.xpDropMult;
    return ((CFG.xpDrop && CFG.xpDrop[type]) || 1) * mult;
  }

  function timeScale() {
    return lerp(1, 2, Math.min(1, G.t / CFG.xpScaleSeconds));
  }

  function gainFor(type) {
    return dropFor(type) * timeScale();
  }

  function addXp(amount) {
    const mult = WH.shifters.current().xpMult || 1;
    G.xp += (amount || 0) * mult;
    while (G.xp >= G.need) { G.xp -= G.need; G.lvl++; G.need += CFG.xpPerLevel; G.picks++; }
    if (G.picks > 0 && G.mode === 'play') openLevelUp();
  }

  function openLevelUp() {
    G.mode = 'levelup';
    const shifterId = WH.shifters.current().id;
    const pool = UPGRADES.filter(u => !u.only || u.only === shifterId);
    G.options = shuffle(pool.slice()).slice(0, CFG.upgradeChoices);
    dom.lvCards.innerHTML = G.options.map((u, i) =>
      '<button class="card" data-i="' + i + '"><div class="k">' + (i + 1) + '</div><div class="nm">' + u.name +
      '</div><div class="ds">' + u.desc + '</div>' +
      (G.U.n[u.id] ? '<div class="ow">Owned x' + G.U.n[u.id] + '</div>' : '') + '</button>').join('');
    dom.lv.hidden = false;
    WH.hud.setHint();
  }

  function choose(i) {
    const u = G.options[i];
    if (!u) return;
    u.apply();
    G.U.n[u.id] = (G.U.n[u.id] || 0) + 1;
    G.picks--;
    if (G.picks > 0) openLevelUp();
    else { dom.lv.hidden = true; G.mode = 'play'; WH.hud.setHint(); dom.stage.focus(); }
  }

  function hideOverlay() {
    dom.lv.hidden = true;
  }

  WH.xp = { UPGRADES, addXp, dropFor, timeScale, gainFor, openLevelUp, choose, hideOverlay };
})();
