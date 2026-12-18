/* xp.js — owns XP/level progression, the upgrade pool (data entries), the
 * level-up queue, random card options, picking and overlay DOM rendering.
 * Reads: WH.G { xp, need, lvl, picks, mode, options, U, wins, P }, WH.CFG,
 *        WH.util.shuffle, WH.dom { lv, lvCards, stage }, WH.hud.setHint.
 * Exposes: WH.xp { UPGRADES, addXp, openLevelUp, choose, hideOverlay }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { shuffle } = WH.util;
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
      apply() { G.P.maxHp += 2; G.P.hp = Math.min(G.P.maxHp, G.P.hp + 1); } },
    { id: 'dashAtk', name: 'Dash strike',   desc: 'Dashing through enemies deals 1 damage (stacks +1)',
      apply() { G.U.dashAtk = (G.U.dashAtk || 0) + 1; } },
    { id: 'dashKb', name: 'Dash knockback', desc: 'Dashing contact knocks enemies back (stacks stronger)',
      apply() { G.U.dashKb = (G.U.dashKb || 0) + 1; } },
    { id: 'slow',  name: 'Slowing rounds',  desc: 'Bullets slow enemies by 30% for 2.5s (stacks stronger)',
      apply() { G.U.slow = (G.U.slow || 0) + 1; } },
    { id: 'regen', name: 'Regeneration',    desc: 'Heal 1 HP every 8s (stacks shorten interval)',
      apply() { G.U.regen = (G.U.regen || 0) + 1; if (G.P) G.P.regenT = WH.player.regenInterval(); } }
  ];

  function addXp() {
    G.xp++;
    while (G.xp >= G.need) { G.xp -= G.need; G.lvl++; G.need += CFG.killsPerLevel; G.picks++; }
    if (G.picks > 0 && G.mode === 'play') openLevelUp();
  }

  function openLevelUp() {
    G.mode = 'levelup';
    G.options = shuffle(UPGRADES.slice()).slice(0, CFG.upgradeChoices);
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

  WH.xp = { UPGRADES, addXp, openLevelUp, choose, hideOverlay };
})();
