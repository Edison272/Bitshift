/* shooter.js — owns the shooter enemy ('shooter'): moves straight toward the
 * player, stops once inside its 35%-increased range, never strafes, and only
 * fires aimed bullets from its gun barrel while the player is in range at a
 * base cadence of 1 shot per 1.5s (+50% attack speed inside close range).
 * Reads: WH.G { P, S }, WH.CFG, WH.util, WH.dom.ctx, WH.COL, WH.projectiles,
 *        WH.difficulty.cooldownScale, WH.enemy helpers.
 * Exposes: registers WH.enemyTypes.shooter.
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
    const r = e.r, gw = r * 0.95, gh = r * 0.4, gx = r * 0.55;
    ctx.save();
    ctx.rotate(e.ang);
    ctx.fillStyle = COL.red; ctx.strokeStyle = COL.redEdge; ctx.lineWidth = 2;
    ctx.fillRect(gx, -gh / 2, gw, gh);
    ctx.strokeRect(gx, -gh / 2, gw, gh);
    ctx.restore();
  }

  WH.enemyTypes.shooter = {
    hp: () => CFG.shooterHp,
    rotates: false,

    update(e, dt, frame) {
      const { k, ready, spd, ux, uy, d } = frame;
      const S = G.S, range = CFG.shooterRange * S;
      e.ang = Math.atan2(uy, ux);
      if (d > range) {                                          // close in, then stop at range
        e.x += ux * CFG.shooterSpeed * S * spd * dt;
        e.y += uy * CFG.shooterSpeed * S * spd * dt;
      }
      if (ready && d <= range) {
        e.shootT -= dt;
        if (e.shootT <= 0) {
          WH.projectiles.spawnEnemyShot(e, ux, uy);
          let interval = rand(CFG.shooterShootEvery[0], CFG.shooterShootEvery[1]) *
            WH.difficulty.cooldownScale(k);                     // base: 1 shot per 1.5s
          if (d < CFG.shooterCloseRange * S) interval /= CFG.shooterCloseRate; // +50% inside close range
          e.shootT = interval;
        }
      }
    },

    draw(e) {
      drawGun(e);
      WH.enemy.drawShape(e, r => ctx.arc(0, 0, r, 0, TAU), false);
    },

    drawPending(p) {
      WH.enemy.drawPendingOutline(p, false, r => ctx.arc(0, 0, r, 0, TAU));
    }
  };
})();
