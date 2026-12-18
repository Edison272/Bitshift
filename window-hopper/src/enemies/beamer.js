/* beamer.js — owns the beamer enemy ('beamer'): creeps in,
 * freezes/tracks its aim while telegraphing a map-wide beam, fires, recoils
 * half a side length, recovers and cools down; includes aim-rect/front-glow/
 * beam drawing and pending outline.
 * Reads: WH.G { P, W, H, S, fx, t, mode }, WH.CFG, WH.util, WH.dom.ctx, WH.COL,
 *        WH.player.hurt, WH.fx.explode, WH.enemy helpers.
 * Exposes: registers WH.enemyTypes.beamer (with optional drawBeam hook).
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, wrap } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function beamerPath(r) {
    ctx.rect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
  }

  // Aim telegraph drawn in the beamer's rotated/scaled frame.
  function drawAimRect(e) {
    const half = e.r * 0.85, p = e.st / CFG.aimTime, L = Math.hypot(G.W, G.H);
    ctx.save();
    ctx.globalAlpha *= 0.4 + 0.6 * p;
    ctx.strokeStyle = COL.red; ctx.lineWidth = 2;
    ctx.setLineDash([12, 9]); ctx.lineDashOffset = -G.t * 40;
    ctx.strokeRect(half, -half, L, half * 2);
    ctx.restore();
  }

  function drawFrontGlow(e) {
    const half = e.r * 0.85, p = e.state === 'aim' ? e.st / CFG.aimTime : 1;
    ctx.save();
    ctx.shadowColor = COL.red; ctx.shadowBlur = G.S * (0.6 + 1.4 * p);
    ctx.strokeStyle = '#ff5a62'; ctx.lineWidth = 2 + 4 * p;
    ctx.beginPath(); ctx.moveTo(half, -half); ctx.lineTo(half, half); ctx.stroke(); ctx.stroke();
    ctx.restore();
  }

  // Beam is drawn in its own translate/rotate frame; fades out over the last 15%.
  function drawBeam(e) {
    if (e.state !== 'fire') return;
    const half = e.r * 0.85, sw = half * 2, L = Math.hypot(G.W, G.H);
    const k = e.st / CFG.beamTime, fade = k > 0.85 ? (1 - k) / 0.15 : 1;
    ctx.save();
    ctx.translate(e.x, e.y); ctx.rotate(e.ang);
    ctx.globalAlpha = Math.max(0, fade) * (0.88 + 0.12 * Math.sin(e.st * 70));
    ctx.shadowColor = COL.red; ctx.shadowBlur = G.S * 1.6;
    ctx.fillStyle = 'rgba(255,59,68,0.85)';
    ctx.fillRect(half, -sw / 2, L, sw);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,225,225,0.92)';
    ctx.fillRect(half, -sw * 0.2, L, sw * 0.4);
    ctx.restore();
  }

  WH.enemyTypes.beamer = {
    hp: () => CFG.beamerHp,
    rotates: true,

    update(e, dt, frame) {
      const { k, ready, spd, ux, uy, d, frozen } = frame;
      const S = G.S, P = G.P;
      const half = e.r * 0.85, sw = half * 2, L = Math.hypot(G.W, G.H);
      if (e.rt > 0) {
        if (!frozen) { e.x += e.rdx * dt; e.y += e.rdy * dt; }
        e.rt -= dt;
      }
      if (e.state === 'chase') {
        e.ang += wrap(Math.atan2(uy, ux) - e.ang) * Math.min(1, dt * 6);
        if (d > CFG.beamerKeep * S) { e.x += ux * CFG.beamerSpeed * S * spd * dt; e.y += uy * CFG.beamerSpeed * S * spd * dt; }
        e.dcd -= dt;
        if (ready && e.dcd <= 0) { e.state = 'aim'; e.st = 0; }
      } else if (e.state === 'aim') {
        e.st += dt;
        if (e.st < CFG.aimTime - CFG.aimLock) e.ang += wrap(Math.atan2(uy, ux) - e.ang) * Math.min(1, dt * 6);
        const dx = Math.cos(e.ang), dy = Math.sin(e.ang), p = e.st / CFG.aimTime;
        const ox = e.x + dx * half, oy = e.y + dy * half;
        const n = 1 + Math.floor(p * 3);
        for (let i = 0; i < n; i++) {                              // glowing particles flow into the firing face
          const a = rand(S * 1.5, S * 5), side = rand(-1, 1) * sw * 0.8, l = 0.3;
          const sx = ox + dx * a - dy * side, sy = oy + dy * a + dx * side;
          G.fx.push({ k: 'dot', x: sx, y: sy, vx: (ox - sx) / l, vy: (oy - sy) / l, l, l0: l, s: S * rand(0.07, 0.15), drag: 0 });
        }
        if (e.st >= CFG.aimTime) {
          e.state = 'fire'; e.st = 0;
          e.rt = 0.12; e.rdx = -dx * (0.5 * sw) / 0.12; e.rdy = -dy * (0.5 * sw) / 0.12;   // recoil half its width
        }
      } else if (e.state === 'fire') {
        e.st += dt;
        const dx = Math.cos(e.ang), dy = Math.sin(e.ang);
        const rx = P.x - (e.x + dx * half), ry = P.y - (e.y + dy * half);
        const along = rx * dx + ry * dy, perp = -rx * dy + ry * dx;
        if (along > -half && along < L && Math.abs(perp) < half + S * 0.3 && !P.dashActive && P.inv <= 0 && G.mode === 'play') {
          WH.player.hurt();                                      // a hit destroys the beam
          WH.fx.explode(P.x, P.y, 10, 8);
          e.state = 'recover'; e.st = 0;
        } else if (e.st >= CFG.beamTime) { e.state = 'recover'; e.st = 0; }
      } else {
        e.st += dt;
        if (e.st >= CFG.beamerRecover) { e.state = 'chase'; e.dcd = rand(CFG.beamerCdRange[0], CFG.beamerCdRange[1]) * (1 - 0.3 * k); }
      }
    },

    draw(e) {
      if (e.state === 'aim') drawAimRect(e);
      WH.enemy.drawShape(e, beamerPath, false);
      if (e.state === 'aim' || e.state === 'fire') drawFrontGlow(e);
    },

    drawPending(p) {
      WH.enemy.drawPendingOutline(p, true, beamerPath);
    },

    drawBeam
  };
})();
