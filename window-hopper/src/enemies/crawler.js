/* crawler.js — owns the crawler enemy ('crawler'): a slow contact grunt that
 * moves straight at the player. Two smaller staggered circles swing front/back
 * like dragging hands; it glows red like a charging dasher while touching the
 * player to deal damage.
 * Reads: WH.G { P, S }, WH.CFG, WH.util, WH.dom.ctx, WH.COL, WH.enemy helpers.
 * Exposes: registers WH.enemyTypes.crawler.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function drawArm(x, y, r, touching) {
    ctx.save();
    if (touching) { ctx.shadowColor = COL.red; ctx.shadowBlur = G.S * 1.2; }
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = touching ? '#fff' : COL.red;
    ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = touching ? COL.red : COL.redEdge; ctx.stroke();
    ctx.restore();
  }

  WH.enemyTypes.crawler = {
    hp: () => CFG.crawlerHp,
    rotates: true,

    // Crawlers are the one non-dasher contact threat.
    contactHurts() {
      return true;
    },

    update(e, dt, frame) {
      const { spd, ux, uy } = frame;
      const S = G.S;
      e.ang = Math.atan2(uy, ux);
      e.st += dt;
      e.x += ux * CFG.crawlerSpeed * S * spd * dt;
      e.y += uy * CFG.crawlerSpeed * S * spd * dt;
    },

    draw(e) {
      const phase = e.st * TAU / CFG.crawlerStride;
      const swing = Math.cos(phase) * e.r * CFG.crawlerArmSwing;
      const off = e.r * CFG.crawlerArmOffset;
      const ar = e.r * CFG.crawlerArmRadius;
      drawArm(swing, -off, ar, e.touching);
      drawArm(-swing, off, ar, e.touching);
      WH.enemy.drawShape(e, r => ctx.arc(0, 0, r, 0, TAU), !!e.touching);
    },

    drawPending(p) {
      WH.enemy.drawPendingOutline(p, false, r => ctx.arc(0, 0, r, 0, TAU));
    }
  };
})();
