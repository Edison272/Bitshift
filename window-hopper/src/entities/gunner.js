/* gunner.js — owns the Gunner miniboss type ('gunner'): a 1.5x-size minigun
 * variant (half the old 3x size) that slowly drifts while preferring the map
 * center. Not counted toward the regular red-entity cap. Every attack it
 * rotates to face its nearest blue target (the player when no blue unit is
 * closer) over 1s while a 2s holographic 45-degree telegraph shows a
 * full-length 15%-opacity cone and a 50%-opacity cone expanding to match it.
 * It then fires for 3s (23 30%-larger oval, 3x-speed bullets every 0.2/1.5s
 * inside the 45-degree arc). Draw/pending/overlay.
 * Reads: WH.G { P, W, H, S }, WH.CFG, WH.util, WH.dom.ctx, WH.projectiles,
 *        WH.entity helpers.
 * Exposes: registers WH.entityTypes.gunner (with drawBeam telegraph hook).
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { TAU, wrap } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function beginAim(e, target) {
    e.state = 'aim'; e.st = 0;
    e.aimFrom = e.ang;
    e.aimDelta = target
      ? wrap(Math.atan2(target.y - e.y, target.x - e.x) - e.ang)
      : 0;
  }

  // Filled 45-degree holographic sector centered on the +x aiming direction.
  function drawSector(pal, radius, alpha) {
    if (radius <= 0) return;
    const half = CFG.gunnerArcDeg * Math.PI / 360;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pal.glow; ctx.strokeStyle = pal.glow;
    ctx.lineWidth = Math.max(2, G.S * 0.07);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, -half, half);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Static max-length 15% cone + growing 50% cone that catches up over 2s.
  function drawTelegraph(e) {
    const maxLen = CFG.gunnerArcLen * G.S, pal = WH.pal(e.blue);
    const p = Math.max(0, Math.min(1, e.st / CFG.gunnerTele));
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.ang);
    drawSector(pal, maxLen, 0.15);
    drawSector(pal, maxLen * p, 0.50);
    ctx.restore();
  }

  // Minigun: three parallel same-length rectangle barrels sticking out of the
  // body circle, a very thick muzzle block spanning all three at the end, a
  // thin mid clamp as wide as a barrel, and a slightly thicker base clamp
  // between the barrels and the circle. Palette comes from the entity faction.
  function drawGun(e) {
    const r = e.r, pal = WH.entity.pal(e);
    const body = e.hit > 0 ? '#fff' : pal.body;
    const edge = e.hit > 0 ? pal.glow : pal.edge;
    const lw = Math.max(2, r * 0.05);
    const bh = r * 0.13, gap = r * 0.12;                      // barrel thickness / spacing
    const span = bh * 3 + gap * 2;                            // combined height of the 3 barrels
    const x0 = r * 0.8, x1 = r * 2.5;                         // root inside circle -> muzzle
    const midX = (x0 + x1) / 2;
    ctx.save();
    ctx.lineWidth = lw; ctx.strokeStyle = edge; ctx.fillStyle = body;
    const rect = (x, y, w, h) => { ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke(); };
    for (let i = -1; i <= 1; i++) {                           // 3 equal-length barrels
      rect(x0, i * (bh + gap) - bh / 2, x1 - x0, bh);
    }
    rect(r * 1.02, -span / 2 - r * 0.03, r * 0.18, span + r * 0.06);  // slightly thicker base clamp
    rect(midX - bh / 2, -span / 2, bh, span);                        // thin mid clamp (barrel width)
    const ew = r * 0.30;
    rect(x1 - ew / 2, -span / 2 - r * 0.08, ew, span + r * 0.16);    // very thick muzzle block
    ctx.restore();
  }

  WH.entityTypes.gunner = {
    hp: () => CFG.gunnerHp,
    scale: CFG.gunnerScale,
    rotates: true,
    excludeCap: true,                                          // miniboss: never counted toward the regular red-entity cap

    update(e, dt, frame) {
      const { ready, spd, ux, uy, target } = frame;
      const S = G.S;
      const cx = G.W / 2, cy = G.H / 2, centerR = CFG.gunnerCenterRadius * S;
      const ox = e.x - cx, oy = e.y - cy, od = Math.hypot(ox, oy) || 1;
      const step = CFG.gunnerSpeed * S * spd * dt;

      // Return to the center zone if pushed out; inside it, drift slowly
      // toward the player but stop at the zone boundary.
      if (od > centerR) {
        e.x -= (ox / od) * step; e.y -= (oy / od) * step;
      } else {
        const nx = e.x + ux * step, ny = e.y + uy * step;
        if (Math.hypot(nx - cx, ny - cy) <= centerR) { e.x = nx; e.y = ny; }
      }

      if (e.state === 'chase') {
        e.dcd -= dt;
        if (ready && e.dcd <= 0) beginAim(e, target);
      } else if (e.state === 'aim') {
        e.st += dt;
        const p = Math.min(1, e.st / CFG.gunnerTurn);           // rotate during the first second
        e.ang = wrap(e.aimFrom + e.aimDelta * p);
        if (e.st >= CFG.gunnerTele) {
          e.state = 'fire'; e.st = 0; e.shootT = 0; e.shotN = 0;
        }
      } else if (e.state === 'fire') {
        e.st += dt;
        e.shootT -= dt;
        const half = CFG.gunnerArcDeg * Math.PI / 360;
        while (e.shootT <= 0 && e.shotN < CFG.gunnerShots) {
          const a = e.ang + (Math.random() * 2 - 1) * half;
          WH.projectiles.spawnGunnerShot(e, a);
          e.shotN++;
          e.shootT += CFG.gunnerShotEvery;
        }
        if (e.st >= CFG.gunnerFireTime) beginAim(e, target);
      }
    },

    draw(e) {
      drawGun(e);
      WH.entity.drawShape(e, r => ctx.arc(0, 0, r, 0, TAU), false);
    },

    drawPending(p) {
      const r = G.S * CFG.entityScale * CFG.gunnerScale;
      WH.entity.drawPendingOutline(p, false, () => ctx.arc(0, 0, r, 0, TAU));
    },

    // World-space overlay pass (same hook as beamer beams).
    drawBeam(e) {
      if (e.state === 'aim') drawTelegraph(e);
    }
  };
})();
