/* crawler.js — owns the crawler entity type ('crawler'): a slow contact grunt
 * that moves straight at its target (nearest blue entity for red instances,
 * nearest red entity for blue instances; palette-agnostic colors). Two
 * smaller staggered circles swing front/back like dragging hands. Red
 * instances glow while touching a blue target and knock the player back by
 * twice the crawler's body diameter (4r); blue instances glow blue and deal
 * contact damage to nearby red entities on a short cadence.
 * Reads: WH.G { P, S, entities }, WH.CFG, WH.util, WH.dom.ctx, WH.entity helpers.
 * Exposes: registers WH.entityTypes.crawler.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function drawArm(x, y, r, touching, blue) {
    const pal = WH.pal(blue);
    ctx.save();
    if (touching) { ctx.shadowColor = pal.glow; ctx.shadowBlur = G.S * 1.2; }
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = touching ? '#fff' : pal.body;
    ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = touching ? pal.glow : pal.edge;
    ctx.stroke();
    ctx.restore();
  }

  WH.entityTypes.crawler = {
    hp: () => CFG.crawlerHp,
    rotates: true,

    // Red crawlers are the one non-dasher contact threat. On contact they
    // knock the player back by twice the crawler's body diameter (4 * radius).
    contactHurts() {
      return true;
    },
    playerKnockback: 4,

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
      drawArm(swing, -off, ar, e.touching, e.blue);
      drawArm(-swing, off, ar, e.touching, e.blue);
      WH.entity.drawShape(e, r => ctx.arc(0, 0, r, 0, TAU), !!e.touching);
    },

    drawPending(p) {
      WH.entity.drawPendingOutline(p, false, r => ctx.arc(0, 0, r, 0, TAU));
    }
  };
})();
