/* fx.js — owns particles, radial flashes, afterimage spacing (emitGhosts),
 * screen-shake decay and the drawing of ghosts/particles/flashes.
 * Reads: WH.G { fx, ghosts, shake, t }, WH.CFG, WH.util, WH.COL, WH.dom.ctx.
 * Exposes: WH.fx { explode, flash, plusBurst, emitGhosts, setShake, update, drawGhosts, draw }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  // Burst of n particles moving outward at up to `speed` S/s (optional colour).
  function explode(x, y, n, speed, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = rand(0.25, 1) * speed * G.S;
      const l = rand(0.35, 0.8);
      G.fx.push({ k: 'dot', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l, l0: l, s: rand(0.08, 0.2) * G.S, drag: 2.5, c: color });
    }
  }

  // Short red radial flash at (x, y).
  function flash(x, y, life) {
    G.fx.push({ k: 'flash', x, y, l: life, l0: life });
  }

  // Burst of green plus-sign particles (regen heal feedback).
  function plusBurst(x, y) {
    const S = G.S;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * TAU, sp = rand(0.7, 2.2) * S;
      const l = rand(0.5, 0.9);
      G.fx.push({
        k: 'plus', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        l, l0: l, s: rand(0.12, 0.22) * S, drag: 2.0, c: COL.heal
      });
    }
  }

  // Drops a fixed-spacing echo along a movement segment, instead of a continuous smear.
  function emitGhosts(o, x0, y0, x1, y1, spacing, make) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    let s = spacing - o.gacc;
    while (s <= d) { const f = d ? s / d : 0; make(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f); s += spacing; }
    o.gacc = d - (s - spacing);
  }

  function setShake(sec) {
    G.shake = sec;
  }

  function update(dt) {
    G.shake = Math.max(0, G.shake - dt);
    for (const p of G.fx) {
      p.l -= dt;
      if (p.k === 'dot' || p.k === 'plus') {
        p.x += p.vx * dt; p.y += p.vy * dt;
        const f = Math.max(0, 1 - p.drag * dt); p.vx *= f; p.vy *= f;
      }
    }
    G.fx = G.fx.filter(p => p.l > 0);
    for (const g of G.ghosts) g.l -= dt;
    G.ghosts = G.ghosts.filter(g => g.l > 0);
  }

  function drawGhosts() {
    const S = G.S;
    for (const g of G.ghosts) {
      const k = g.l / g.l0;
      if (g.k === 'p') {
        const pr = S * CFG.playerR * (0.85 + 0.15 * k);
        ctx.save();
        ctx.globalAlpha = 0.5 * k; ctx.fillStyle = COL.arrow;
        ctx.beginPath(); ctx.arc(g.x, g.y, pr, 0, TAU); ctx.fill();
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.translate(g.x, g.y); ctx.rotate(g.a);
      ctx.globalAlpha = 0.5 * k;
      const r = S * CFG.enemyScale * (0.85 + 0.15 * k);
      ctx.beginPath();
      ctx.moveTo(r * 1.1, 0); ctx.lineTo(-r * 0.65, -r * 0.95); ctx.lineTo(-r * 0.65, r * 0.95); ctx.closePath();
      ctx.fillStyle = COL.red; ctx.fill();
      ctx.restore();
    }
  }

  // Dots and radial flashes; caller enables additive blending.
  function draw() {
    const S = G.S;
    for (const p of G.fx) {
      const k = p.l / p.l0;
      if (p.k === 'dot') {
        ctx.globalAlpha = k;
        ctx.fillStyle = p.c || COL.red;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (0.4 + 0.6 * k), 0, TAU); ctx.fill();
      } else if (p.k === 'plus') {
        const sz = p.s * (0.4 + 0.6 * k), arm = sz * 0.32;
        ctx.globalAlpha = k;
        ctx.fillStyle = p.c || COL.heal;
        ctx.fillRect(p.x - sz / 2, p.y - arm / 2, sz, arm);
        ctx.fillRect(p.x - arm / 2, p.y - sz / 2, arm, sz);
      } else {
        const R = S * 3.2 * (1.2 - 0.5 * k);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
        g.addColorStop(0, 'rgba(255,90,90,' + (0.75 * k) + ')');
        g.addColorStop(1, 'rgba(255,40,50,0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  WH.fx = { explode, flash, plusBurst, emitGhosts, setShake, update, drawGhosts, draw };
})();
