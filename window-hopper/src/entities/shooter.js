/* shooter.js — owns the shooter entity type ('shooter'): moves straight toward
 * its target, stops once inside its 35%-increased range, never strafes, and
 * fires aimed bullets from its gun barrel while the target is in range at a
 * base cadence of 1 shot per 1.5s (+50% attack speed inside close range).
 * Red instances fire red shots at blue targets; blue instances chase the
 * nearest red entity and fire blue shots.
 * Reads: WH.G { P, S }, WH.CFG, WH.util, WH.dom.ctx, WH.projectiles,
 *        WH.difficulty.cooldownScale, WH.entity helpers.
 * Exposes: registers WH.entityTypes.shooter.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  // Small rectangle protruding from the body in the attack direction.
  function drawGun(e) {
    const r = e.r, gw = r * 0.95, gh = r * 0.4, gx = r * 0.55, pal = WH.entity.pal(e);
    ctx.save();
    ctx.rotate(e.ang);
    ctx.fillStyle = pal.body;
    ctx.strokeStyle = pal.edge;
    ctx.lineWidth = 2;
    ctx.fillRect(gx, -gh / 2, gw, gh);
    ctx.strokeRect(gx, -gh / 2, gw, gh);
    ctx.restore();
  }

  WH.entityTypes.shooter = {
    hp: () => CFG.shooterHp,
    rotates: false,

    update(e, dt, frame) {
      const { k, ready, spd, ux, uy, d, target } = frame;
      const S = G.S, range = CFG.shooterRange * S;

      // Blue shooter: chases and fires blue shots at the nearest red entity.
      if (e.blue) {
        if (!target) return;
        e.ang = Math.atan2(uy, ux);
        if (d > range) {
          e.x += ux * CFG.shooterSpeed * S * spd * dt;
          e.y += uy * CFG.shooterSpeed * S * spd * dt;
        }
        if (ready && d <= range) {
          e.shootT -= dt;
          if (e.shootT <= 0) {
            e.shootT = rand(CFG.shooterShootEvery[0], CFG.shooterShootEvery[1]);
            WH.projectiles.spawnBlueShot(e, ux, uy);
          }
        }
        return;
      }

      e.ang = Math.atan2(uy, ux);
      if (d > range) {                                          // close in, then stop at range
        e.x += ux * CFG.shooterSpeed * S * spd * dt;
        e.y += uy * CFG.shooterSpeed * S * spd * dt;
      }
      if (ready && d <= range) {
        e.shootT -= dt;
        if (e.shootT <= 0) {
          WH.projectiles.spawnRedShot(e, ux, uy);
          let interval = rand(CFG.shooterShootEvery[0], CFG.shooterShootEvery[1]) *
            WH.difficulty.cooldownScale(k);                     // base: 1 shot per 1.5s
          if (d < CFG.shooterCloseRange * S) interval /= CFG.shooterCloseRate; // +50% inside close range
          e.shootT = interval;
        }
      }
    },

    draw(e) {
      drawGun(e);
      WH.entity.drawShape(e, r => ctx.arc(0, 0, r, 0, TAU), false);
    },

    drawPending(p) {
      WH.entity.drawPendingOutline(p, false, r => ctx.arc(0, 0, r, 0, TAU));
    }
  };
})();
