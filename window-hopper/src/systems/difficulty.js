/* difficulty.js — owns ramp(), window target count, enemy cap/room and the
 * scaling multipliers derived from ramp.
 * Reads: WH.G { t, enemies, pending }, WH.CFG, WH.util.
 * Exposes: WH.difficulty { ramp, target, enemyCap, enemyRoom, hpScale, speedScale, cooldownScale }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { lerp } = WH.util;

  // 0 -> 1 over CFG.rampSeconds; everything that scales peaks at 1.
  function ramp() {
    return Math.min(1, G.t / CFG.rampSeconds);
  }

  // Target maximum number of normal windows: starts high and ramps down
  // (wobbles 6-8 once fully ramped). Red enemy windows are extra and excluded.
  function target() {
    const k = ramp();
    let n = lerp(CFG.startTarget, CFG.endTarget, k);
    if (k >= 1) n += Math.sin(G.t * 0.07);
    return Math.max(6, Math.round(n));
  }

  function enemyCap() {
    return Math.round(lerp(CFG.capStart, CFG.capEnd, ramp()));
  }

  function enemyRoom() {
    return enemyCap() - G.enemies.length - G.pending.length;
  }

  // Shared enemy scaling: HP, movement speed and fire/charge cooldown factors.
  function hpScale(k) {
    return 1 + CFG.hpGain * k;
  }

  function speedScale(ready, k) {
    return (ready ? 1 : CFG.spawnSlow) * (1 + CFG.speedGain * k);
  }

  function cooldownScale(k) {
    return 1 - CFG.shootGain * k;
  }

  WH.difficulty = { ramp, target, enemyCap, enemyRoom, hpScale, speedScale, cooldownScale };
})();
