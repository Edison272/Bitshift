/* akimbo.js — owns the akimbo entity type ('akimbo'): a shooter variant with
 * two short side-by-side gun rectangles and a faction-aware palette. It
 * strafes and keeps range, firing 2-shot bursts 0.3s apart (alternating
 * barrels) every 2.5s. Inside strafing range it fires 4-shot bursts every
 * 1.5s. Draw + pending outline.
 * Reads: WH.G { P, S }, WH.CFG, WH.util, WH.dom.ctx, WH.projectiles,
 *        WH.difficulty.cooldownScale, WH.entity helpers.
 * Exposes: registers WH.entityTypes.akimbo.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function drawGuns(e) {
    const r = e.r, gw = r * CFG.akimboGunLen, gh = r * CFG.akimboGunW;
    const gx = r * CFG.akimboGunGx, off = r * CFG.akimboGunOffset, pal = WH.pal(e.blue);
    ctx.save();
    ctx.rotate(e.ang);
    ctx.fillStyle = pal.body; ctx.strokeStyle = pal.edge; ctx.lineWidth = 2;
    for (const s of [-1, 1]) {
      const y = s * off - gh / 2;
      ctx.fillRect(gx, y, gw, gh);
      ctx.strokeRect(gx, y, gw, gh);
    }
    ctx.restore();
  }

  WH.entityTypes.akimbo = {
    hp: () => CFG.akimboHp,
    rotates: false,

    update(e, dt, frame) {
      const { k, ready, spd, ux, uy, d } = frame;
      const S = G.S, range = CFG.akimboRange * S, strafeRange = CFG.akimboStrafeRange * S;
      e.ang = Math.atan2(uy, ux);

      // Strafe + approach to keep range (faster/more frequent strafing up close).
      const q = 1 - Math.min(1, d / range);                     // 0 far away, 1 point blank
      e.strafeT += dt * (1 + CFG.closeStrafeRate * q);
      if (e.strafeT >= 1) { e.strafeT -= 1; e.strafeDir = Math.random() < 0.5 ? -1 : 1; }
      const env = Math.sin(Math.PI * e.strafeT);
      const ss = CFG.strafeSpeed * (1 + CFG.closeStrafeSpeed * q) * S;
      let vx = -uy * e.strafeDir * ss * env;
      let vy = ux * e.strafeDir * ss * env;
      if (d > range * 0.8) { vx += ux * CFG.akimboSpeed * S; vy += uy * CFG.akimboSpeed * S; }
      e.x += vx * spd * dt; e.y += vy * spd * dt;

      // Continue the current burst: 0.3s between bullets, alternating barrels.
      if (ready && e.burstLeft > 0) {
        e.burstT -= dt;
        if (e.burstT <= 0) {
          WH.projectiles.spawnAkimboShot(e, ux, uy, e.burstSide);
          e.burstSide = -e.burstSide;
          e.burstLeft--;
          e.burstT += CFG.akimboBurstGap;
        }
      }

      if (ready && d <= range) {
        e.shootT -= dt;
        if (e.shootT <= 0 && e.burstLeft <= 0) {
          const close = d <= strafeRange;                        // within strafing range
          const burst = close ? CFG.akimboCloseBurst : CFG.akimboBurst;
          const every = (close ? CFG.akimboCloseEvery : CFG.akimboEvery) *
            WH.difficulty.cooldownScale(k);
          e.shootT = every;
          e.burstSide = -1;
          WH.projectiles.spawnAkimboShot(e, ux, uy, e.burstSide); // first bullet of the burst
          e.burstSide = 1;
          e.burstLeft = burst - 1;
          e.burstT = CFG.akimboBurstGap;
        }
      }
    },

    draw(e) {
      drawGuns(e);
      WH.entity.drawShape(e, r => ctx.arc(0, 0, r, 0, TAU), false);
    },

    drawPending(p) {
      WH.entity.drawPendingOutline(p, false, r => ctx.arc(0, 0, r, 0, TAU));
    }
  };
})();
