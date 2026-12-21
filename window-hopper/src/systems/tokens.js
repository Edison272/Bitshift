/* tokens.js — owns the shop currency: red-entity token drops (split into at
 * most CFG.tokenMaxPickups pickups, retaining the old per-type drop ratios and
 * 1x -> 2x time ramp), the solid purple star pickup visuals, the magnet pull
 * that floats pickups to the player within CFG.tokenMagnetUnits Units, and
 * direct grants (Bonus Tokens helpful window).
 * Reads: WH.G { pickups, tokens, P, S, W, H, t }, WH.CFG, WH.util, WH.COL, WH.dom.ctx.
 * Exposes: WH.tokens { drop, grant, gainFor, dropFor, timeScale, update, drawPickup }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, lerp, TAU } = WH.util;
  const COL = WH.COL;
  const ctx = WH.dom.ctx;

  // Fixed base token value per red entity type (rarer types drop more).
  function dropFor(type) {
    return (CFG.tokenDrop && CFG.tokenDrop[type]) || 1;
  }

  // Global 1x -> 2x drop ramp over CFG.tokenScaleSeconds.
  function timeScale() {
    const max = CFG.tokenMaxScale == null ? 2 : CFG.tokenMaxScale;
    return lerp(1, max, Math.min(1, G.t / CFG.tokenScaleSeconds));
  }

  function gainFor(type) {
    return dropFor(type) * timeScale();
  }

  function tokenMult() {
    const sh = WH.shifters && WH.shifters.current();
    return (sh && sh.tokenMult) || 1;
  }

  // Spawn token pickups at (x, y): the total is split into at most
  // CFG.tokenMaxPickups pickups so large drops (Gunner) stay readable.
  function drop(x, y, type) {
    const total = Math.max(1, Math.round(gainFor(type) * tokenMult()));
    const maxParts = Math.max(1, CFG.tokenMaxPickups || 6);
    const n = Math.min(maxParts, total);
    const base = Math.floor(total / n), rem = total % n;
    const S = G.S;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = rand(0.7, 2.4) * S;
      G.pickups.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        value: base + (i < rem ? 1 : 0), magnet: false, speed: 0, dead: false
      });
    }
  }

  // Grant tokens directly (Bonus Tokens helpful window); scales with the
  // selected Shifter's token multiplier like enemy drops.
  function grant(amount) {
    const n = Math.max(0, Math.round((amount || 0) * tokenMult()));
    G.tokens += n;
    if (n > 0 && G.P && WH.fx) WH.fx.spill(G.P.x, G.P.y, COL.token, Math.min(8, 3 + n));
    return n;
  }

  function update(dt) {
    const P = G.P, S = G.S;
    if (!P) return;
    const magnetR = CFG.tokenMagnetUnits * WH.util.unit();
    const pr = WH.player && WH.player.radius ? WH.player.radius() : S * CFG.playerR;
    const tr = S * CFG.tokenRadius;
    const pickupR = pr + tr * 0.6;
    const friction = Math.max(0, 1 - 3.2 * dt);
    for (const t of G.pickups) {
      if (t.dead) continue;
      const dx = P.x - t.x, dy = P.y - t.y, d = Math.hypot(dx, dy);
      if (d <= magnetR) t.magnet = true;
      if (t.magnet) {
        if (d <= pickupR) {
          t.dead = true; G.tokens += t.value;
          if (WH.fx) WH.fx.spill(P.x, P.y, COL.token, 3);
          continue;
        }
        const ux = dx / d, uy = dy / d;
        t.speed = Math.min(CFG.tokenFlySpeed * S, (t.speed || 0) + CFG.tokenFlyAccel * S * dt);
        t.x += ux * t.speed * dt; t.y += uy * t.speed * dt;
        t.vx = 0; t.vy = 0;
        if (Math.hypot(P.x - t.x, P.y - t.y) <= pickupR) {
          t.dead = true; G.tokens += t.value;
          if (WH.fx) WH.fx.spill(P.x, P.y, COL.token, 3);
        }
      } else {
        t.x += t.vx * dt; t.y += t.vy * dt;
        t.vx *= friction; t.vy *= friction;
        const b = tr + 2;
        if (t.x < b) { t.x = b; t.vx = Math.abs(t.vx) * 0.4; }
        if (t.x > G.W - b) { t.x = G.W - b; t.vx = -Math.abs(t.vx) * 0.4; }
        if (t.y < b) { t.y = b; t.vy = Math.abs(t.vy) * 0.4; }
        if (t.y > G.H - b) { t.y = G.H - b; t.vy = -Math.abs(t.vy) * 0.4; }
      }
    }
    G.pickups = G.pickups.filter(t => !t.dead);
  }

  function starPath(rOuter, rInner, points, rot) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 ? rInner : rOuter;
      const a = rot + i * Math.PI / points;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  // Solid (non-glowing) purple star with a pale outline, roughly bullet-sized.
  function drawPickup(t) {
    const S = G.S, R = S * CFG.tokenRadius * 1.3;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.translate(t.x, t.y);
    ctx.rotate(G.t * 2.2 + (t.x + t.y) * 0.01);
    ctx.fillStyle = COL.token;
    ctx.strokeStyle = '#f0e2ff';
    ctx.lineWidth = Math.max(1.5, S * 0.055);
    ctx.lineJoin = 'round';
    starPath(R, R * 0.46, 5, -Math.PI / 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  WH.tokens = { drop, grant, gainFor, dropFor, timeScale, update, drawPickup };
})();
