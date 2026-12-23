/* difficulty.js — owns ramp(), window target count, regular red-entity cap/room
 * with hysteresis (latch at cap, release below 60% of cap) excluding bosses,
 * minibosses, summons and blue entities, and the scaling multipliers from ramp.
 * Reads: WH.G { t, entities, pending, capHeld }, WH.CFG, WH.util, WH.entityTypes.
 * Exposes: WH.difficulty { ramp, target, redCap, redRoom, isRegular,
 *          eligibleCount, updateCap, hpScale, speedScale, cooldownScale }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { lerp } = WH.util;

  // 0 -> 1 over CFG.levelRamp as the player gains levels from kills. The
  // fraction toward the next level contributes continuously, so every kill
  // nudges difficulty rather than waiting for a level-up.
  function ramp() {
    const lvl = Math.max(1, G.lvl || 1);
    const frac = G.need > 0 ? Math.max(0, Math.min(0.999999, (G.xp || 0) / G.need)) : 0;
    return Math.max(0, Math.min(1, (lvl - 1 + frac) / CFG.levelRamp));
  }

  // Target maximum number of normal windows: starts high and ramps down
  // (wobbles 6-8 once fully ramped). Red windows are extra and excluded.
  function target() {
    const k = ramp();
    let n = lerp(CFG.startTarget, CFG.endTarget, k);
    if (k >= 1) n += Math.sin(G.t * 0.07);
    return Math.max(6, Math.round(n));
  }

  function redCap() {
    return Math.round(lerp(CFG.capStart, CFG.capEnd, ramp()));
  }

  // Regular red entities count toward the cap / hysteresis. Bosses,
  // minibosses (Gunner), flagged summon types and blue entities are excluded.
  function isRegular(e) {
    if (!e || e.blue) return false;
    if (e.excludeCap) return false;
    const def = WH.entityTypes && WH.entityTypes[e.type];
    return !(def && (def.excludeCap || def.boss || def.miniboss || def.summon));
  }

  function eligibleCount() {
    let n = 0;
    for (const e of G.entities) if (e.hp > 0 && isRegular(e)) n++;
    for (const p of G.pending) if (isRegular(p)) n++;
    return n;
  }

  // Hysteresis latch: reached at the cap, released only once the eligible
  // count falls below capReleaseFrac (60%) of the current cap.
  function updateCap() {
    const cap = redCap(), n = eligibleCount();
    if (G.capHeld) { if (n < cap * CFG.capReleaseFrac) G.capHeld = false; }
    else if (n >= cap) G.capHeld = true;
    return G.capHeld;
  }

  function redRoom() {
    updateCap();
    if (G.capHeld) return 0;
    return Math.max(0, redCap() - eligibleCount());
  }

  // Shared red-entity scaling: HP, movement speed and fire/charge cooldown factors (overridden to 1 for blue entities in entity.js).
  function hpScale(k) {
    return 1 + CFG.hpGain * k;
  }

  function speedScale(ready, k) {
    return (ready ? 1 : CFG.spawnSlow) * (1 + CFG.speedGain * k);
  }

  function cooldownScale(k) {
    return 1 - CFG.shootGain * k;
  }

  WH.difficulty = { ramp, target, redCap, redRoom, isRegular, eligibleCount, updateCap, hpScale, speedScale, cooldownScale };
})();
