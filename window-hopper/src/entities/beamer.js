/* beamer.js — owns the beamer entity type ('beamer'): creeps in, freezes/
 * tracks its aim while telegraphing a map-wide beam, fires, recoils half a
 * side length, recovers and cools down; includes aim-rect/front-glow/beam
 * drawing and pending outline. A beam stops at its first opposing target
 * (player or opposite-faction entity) instead of breaking, clipping itself at
 * the point of contact with square spark particles and a light burst; draws
 * its beam clipped to that point. The beam re-scans targets every fire frame:
 * it extends back to full length if the blocker moves out of the beam or is
 * destroyed, and clips at any new first blocker (each target is damaged at
 * most once per beam). Palette is faction-agnostic.
 * Reads: WH.G { P, W, H, S, fx, t, mode, entities }, WH.CFG, WH.util, WH.dom.ctx,
 *        WH.COL, WH.player.hurt, WH.fx.beamImpact/beamSpark/beamGlow, WH.entity helpers.
 * Exposes: registers WH.entityTypes.beamer (with optional drawBeam hook).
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
    const half = e.r * 0.85, p = e.st / CFG.aimTime, L = Math.hypot(G.W, G.H), pal = WH.pal(e.blue);
    ctx.save();
    ctx.globalAlpha *= 0.4 + 0.6 * p;
    ctx.strokeStyle = pal.glow; ctx.lineWidth = 2;
    ctx.setLineDash([12, 9]); ctx.lineDashOffset = -G.t * 40;
    ctx.strokeRect(half, -half, L, half * 2);
    ctx.restore();
  }

  function drawFrontGlow(e) {
    const half = e.r * 0.85, p = e.state === 'aim' ? e.st / CFG.aimTime : 1, pal = WH.pal(e.blue);
    ctx.save();
    ctx.shadowColor = pal.glow; ctx.shadowBlur = G.S * (0.6 + 1.4 * p);
    ctx.strokeStyle = pal.glow; ctx.lineWidth = 2 + 4 * p;
    ctx.beginPath(); ctx.moveTo(half, -half); ctx.lineTo(half, half); ctx.stroke(); ctx.stroke();
    ctx.restore();
  }

  // Beam is drawn in its own translate/rotate frame; fades out over the last 15%.
  function drawBeam(e) {
    if (e.state !== 'fire') return;
    const half = e.r * 0.85, sw = half * 2, L = Math.hypot(G.W, G.H);
    const len = Math.max(0, Math.min(L, e.beamLen == null ? L : e.beamLen));
    const k = e.st / CFG.beamTime, fade = k > 0.85 ? (1 - k) / 0.15 : 1;
    const pal = WH.pal(e.blue);
    ctx.save();
    ctx.translate(e.x, e.y); ctx.rotate(e.ang);
    ctx.globalAlpha = Math.max(0, fade) * (0.88 + 0.12 * Math.sin(e.st * 70));
    ctx.shadowColor = pal.glow; ctx.shadowBlur = G.S * 1.6;
    ctx.globalAlpha *= 0.55;
    ctx.fillStyle = pal.glow;
    if (len > 0) ctx.fillRect(half, -sw / 2, len, sw);
    ctx.globalAlpha /= 0.55;
    ctx.shadowBlur = 0;
    ctx.fillStyle = e.blue ? '#dcecff' : 'rgba(255,225,225,0.92)';
    if (len > 0) ctx.fillRect(half, -sw * 0.2, len, sw * 0.4);
    ctx.restore();
  }

  WH.entityTypes.beamer = {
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
          G.fx.push({ k: 'dot', x: sx, y: sy, vx: (ox - sx) / l, vy: (oy - sy) / l, l, l0: l, s: S * rand(0.07, 0.15), drag: 0, c: e.blue ? COL.arrow : undefined });
        }
        if (e.st >= CFG.aimTime) {
          e.state = 'fire'; e.st = 0; e.beamLen = L; e.beamHit = false; e.beamHits = []; e.impactT = 0;
          e.rt = 0.12; e.rdx = -dx * (0.5 * sw) / 0.12; e.rdy = -dy * (0.5 * sw) / 0.12;   // recoil half its width
        }
      } else if (e.state === 'fire') {
        e.st += dt;
        const dx = Math.cos(e.ang), dy = Math.sin(e.ang);
        const fx = e.x + dx * half, fy = e.y + dy * half, pal = WH.pal(e.blue);
        if (e.beamLen == null) e.beamLen = L;
        if (!e.beamHits) e.beamHits = [];
        // Re-scan opposing targets every frame: clip the beam at the first
        // target it currently reaches, and extend back to full length if that
        // target moves out of the beam or is destroyed.
        let best = null, bestT = Infinity;
        const consider = (a, rad, isPlayer) => {
          const ax = a.x - fx, ay = a.y - fy;
          const along = ax * dx + ay * dy, perp = -ax * dy + ay * dx;
          const over = Math.max(0, Math.abs(perp) - half);
          if (over >= rad || along + rad <= 0 || along - rad >= L) return;
          const back = Math.sqrt(Math.max(0, rad * rad - over * over));
          const t = Math.max(0, along - back);
          if (t < bestT) { bestT = t; best = { target: a, isPlayer: !!isPlayer }; }
        };
        if (e.blue) {
          for (const o of G.entities) if (!o.blue && o.hp > 0) consider(o, o.r, false);
        } else {
          const playerHit = e.beamHits.indexOf(P) !== -1;
          if (P.hp > 0 && G.mode === 'play' && (playerHit || (!P.dashActive && P.inv <= 0))) {
            consider(P, S * 0.3 * WH.player.sizeMult(), true);
          }
          for (const a of G.entities) if (a.blue && a.hp > 0) consider(a, a.r, false);
        }
        if (best) {
          e.beamLen = Math.min(L, bestT);
          e.beamX = fx + dx * e.beamLen; e.beamY = fy + dy * e.beamLen;
          if (e.beamHits.indexOf(best.target) === -1) {
            e.beamHits.push(best.target);
            e.beamHit = true;
            if (best.isPlayer) WH.player.hurt('beam', e);
            else if (e.blue) WH.entity.hurtRed(best.target, e.dmgMult);
            else WH.entity.hurtBlue(best.target);
            WH.fx.beamImpact(e.beamX, e.beamY, dx, dy, pal.glow);
            e.impactT = 0.06;
          } else {
            // Sustained contact: keep throwing square sparks and small light pulses.
            e.impactT = (e.impactT || 0) - dt;
            if (e.impactT <= 0) {
              e.impactT = 0.045;
              WH.fx.beamSpark(e.beamX, e.beamY, dx, dy, pal.glow);
              if (Math.random() < 0.25) WH.fx.beamGlow(e.beamX, e.beamY, pal.glow, 0.55);
            }
          }
        } else {
          e.beamLen = L;
          e.impactT = 0;
        }
        if (e.st >= CFG.beamTime) { e.state = 'recover'; e.st = 0; }
      } else {
        e.st += dt;
        if (e.st >= CFG.beamerRecover) { e.state = 'chase'; e.dcd = rand(CFG.beamerCdRange[0], CFG.beamerCdRange[1]) * (1 - 0.3 * k); }
      }
    },

    draw(e) {
      if (e.state === 'aim') drawAimRect(e);
      WH.entity.drawShape(e, beamerPath, false);
      if (e.state === 'aim' || e.state === 'fire') drawFrontGlow(e);
    },

    drawPending(p) {
      WH.entity.drawPendingOutline(p, true, beamerPath);
    },

    drawBeam
  };
})();
