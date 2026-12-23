/* xp.js — owns kill-based XP/level progression only: fixed per-type XP drops
 * scaled 1x -> 2x over 2 minutes. Level-ups are passive (no picks or overlay);
 * G.lvl drives difficulty scaling and upgrade-window rarity/availability.
 * Reads: WH.G { xp, need, lvl, t }, WH.CFG, WH.shifters.current.
 * Exposes: WH.xp { dropFor, timeScale, gainFor, addXp }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { lerp } = WH.util;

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

  // Kills award XP and may raise the player's difficulty level silently.
  function addXp(amount) {
    const mult = (WH.shifters.current() || {}).xpMult || 1;
    G.xp += (amount || 0) * mult;
    while (G.xp >= G.need) { G.xp -= G.need; G.lvl++; G.need += CFG.xpPerLevel; }
  }

  WH.xp = { dropFor, timeScale, gainFor, addXp };
})();
