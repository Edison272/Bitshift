/* dasher.js — owns the dasher enemy ('dasher'): chases,
 * telegraphs a stationary charge with inward red particles and a dashed
 * attack arrow, dashes with spaced afterimages, recovers and cools down.
 * Only its dashing state deals contact damage.
 * Reads: WH.G { P, S, fx, ghosts }, WH.CFG, WH.util, WH.dom.ctx, WH.COL,
 *        WH.fx, WH.difficulty.cooldownScale, WH.enemy helpers.
 * Exposes: registers WH.enemyTypes.dasher.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function dasherPath(r) {
    ctx.moveTo(r * 1.1, 0); ctx.lineTo(-r * 0.65, -r * 0.95); ctx.lineTo(-r * 0.65, r * 0.95); ctx.closePath();
  }

  // Dashed attack line that grows from 0 to the full dash distance during charge.
  function drawChargeArrow(e) {
    const p = Math.min(1, e.st / CFG.chargeTime);
    const maxLen = CFG.dasherDashSpeed * CFG.dasherDashTime * G.S;
    const start = e.r, end = start + maxLen * p;
    if (end <= start) return;
    const head = Math.min(G.S * 0.9, (end - start) * 0.35 + G.S * 0.25);
    ctx.save();
    ctx.globalAlpha *= 0.35 + 0.65 * p;
    ctx.strokeStyle = COL.red; ctx.lineWidth = 2.5;
    ctx.setLineDash([G.S * 0.55, G.S * 0.4]);
    ctx.beginPath(); ctx.moveTo(start, 0); ctx.lineTo(end, 0); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(end, 0); ctx.lineTo(end - head, -head * 0.55);
    ctx.moveTo(end, 0); ctx.lineTo(end - head, head * 0.55);
    ctx.stroke();
    ctx.restore();
  }

  WH.enemyTypes.dasher = {
    hp: () => CFG.dasherHp,
    rotates: true,

    // Contact hurts only during the glowing dash.
    contactHurts(e) {
      return e.state === 'dash';
    },

    update(e, dt, frame) {
      const { k, ready, spd, ux, uy, d, frozen } = frame;
      const S = G.S;
      if (e.state === 'chase') {
        e.ang = Math.atan2(uy, ux);
        e.x += ux * CFG.dasherSpeed * S * spd * dt; e.y += uy * CFG.dasherSpeed * S * spd * dt;
        e.dcd -= dt;
        if (ready && e.dcd <= 0 && d <= CFG.dasherRange * S) { e.state = 'charge'; e.st = 0; }
      } else if (e.state === 'charge') {
        e.st += dt;
        e.ang = Math.atan2(uy, ux);
        for (let i = 0; i < 2; i++) {                            // red particles stream in toward the dasher
          const a = Math.random() * TAU, R = S * rand(2.4, 3.6), l = 0.3;
          G.fx.push({ k: 'dot', x: e.x + Math.cos(a) * R, y: e.y + Math.sin(a) * R, vx: -Math.cos(a) * R / l, vy: -Math.sin(a) * R / l, l, l0: l, s: S * rand(0.07, 0.14), drag: 0 });
        }
        if (e.st >= CFG.chargeTime) {
          e.state = 'dash'; e.st = 0; e.gacc = S * CFG.tGhost;
          e.dvx = ux * CFG.dasherDashSpeed * S; e.dvy = uy * CFG.dasherDashSpeed * S;
          e.ang = Math.atan2(uy, ux);
        }
      } else if (e.state === 'dash') {
        e.st += dt;
        if (!frozen) {
          const ox = e.x, oy = e.y;
          e.x += e.dvx * dt; e.y += e.dvy * dt;
          WH.fx.emitGhosts(e, ox, oy, e.x, e.y, S * CFG.tGhost, (x, y) => G.ghosts.push({ k: 'd', x, y, a: e.ang, l: CFG.ghostLife, l0: CFG.ghostLife }));
        }
        if (e.st >= CFG.dasherDashTime) { e.state = 'recover'; e.st = 0; }
      } else {
        e.st += dt;
        if (e.st >= CFG.recover) {
          e.state = 'chase';
          e.dcd = rand(CFG.dasherDashCdRange[0], CFG.dasherDashCdRange[1]) * WH.difficulty.cooldownScale(k);
        }
      }
    },

    draw(e) {
      if (e.state === 'charge') drawChargeArrow(e);
      const charged = e.state === 'charge' || e.state === 'dash';
      WH.enemy.drawShape(e, dasherPath, charged);
    },

    drawPending(p) {
      WH.enemy.drawPendingOutline(p, true, dasherPath);
    }
  };
})();
