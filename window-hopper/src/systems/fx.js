/* fx.js — owns particles, radial flashes, square beam-impact sparks and light
 * bursts, afterimage spacing (emitGhosts), screen-shake decay, rising green
 * upgrade stat-change text above the player (floatText) and the drawing of
 * ghosts/particles/flashes/text.
 * Reads: WH.G { fx, ghosts, shake, t, P }, WH.CFG, WH.util, WH.COL, WH.dom.ctx.
 * Exposes: WH.fx { explode, spill, flash, ring, plusBurst, bulletExpire, beamSpark,
 *          beamGlow, beamImpact, floatText, emitGhosts, setShake, update,
 *          drawGhosts, draw }.
 * spill emits solid non-glowing entity-colour hit particles (60% larger, shrinking to 50% while fading out over their lifetime); plusBurst draws one fully solid non-glowing plus particle with a white center
 * and colored outline in the healed entity's color, sized 0.26-0.65 Units;
 * bulletExpire emits four larger, 25%-further-separated, non-glowing fading
 * white/blue-outlined particles; blue dasher ghosts use the blue palette.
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

  // Solid non-glowing particles in the entity's body colour, thrown out on
  // hit so the entity reads as leaking its own colour. 60% larger than the
  // original 0.07-0.16 S range; each shrinks by 50% and fades over its life.
  function spill(x, y, color, n) {
    const S = G.S, count = n == null ? 4 : n;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, sp = rand(0.35, 1.4) * S, l = rand(0.3, 0.7);
      G.fx.push({
        k: 'spill', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        l, l0: l, s: rand(0.07 * 1.6, 0.16 * 1.6) * S, drag: 2.6, c: color
      });
    }
  }

  // Short red radial flash at (x, y).
  function flash(x, y, life) {
    G.fx.push({ k: 'flash', x, y, l: life, l0: life });
  }

  // Expanding circular shockwave ring for AoE attacks.
  function ring(x, y, radius, color, life) {
    const l = life || 0.24;
    G.fx.push({ k: 'ring', x, y, r: radius, c: color, l, l0: l });
  }

  // One fully solid plus-sign particle per heal (no glow, no fade): white
  // center, colored outline matching the healed entity, sized 0.26-0.65 Units.
  function plusBurst(x, y, color) {
    const S = G.S, unit = WH.util.unit();
    const c = color || COL.arrow;
    const lo = CFG.healPlusMin == null ? 0.26 : CFG.healPlusMin;
    const hi = CFG.healPlusMax == null ? 0.65 : CFG.healPlusMax;
    const count = CFG.healPlusCount == null ? 1 : CFG.healPlusCount;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, sp = rand(0.7, 2.2) * S;
      const l = rand(0.5, 0.9);
      G.fx.push({
        k: 'plus', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        l, l0: l, s: rand(lo, hi) * unit, drag: 2.0, c
      });
    }
  }

  // Small non-glowing, white-filled, blue-outlined particles that fade when a
  // bullet expires: 50% larger than before, with outward speed +25% so they
  // separate 25% further apart.
  function bulletExpire(x, y) {
    const S = G.S;
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * TAU, sp = rand(0.2, 0.7) * S * 1.25;
      const l = rand(0.22, 0.42);
      G.fx.push({
        k: 'mini', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        l, l0: l, s: rand(0.035, 0.065) * S * 1.5, drag: 2.4
      });
    }
  }

  // Rising green stat-change notification anchored above the player.
  function floatText(text, color) {
    const l = 2.2;
    const stack = G.fx.reduce((n, p) => n + (p.k === 'text' && p.l > 0 ? 1 : 0), 0);
    G.fx.push({
      k: 'text', x: G.P ? G.P.x : 0, y: G.P ? G.P.y : 0,
      text: String(text || ''), c: color || COL.upgLoad, l, l0: l, stack
    });
  }

  // One square spark thrown out from a beam contact point toward the beam
  // direction; used for the initial impact and the sustained beam hit.
  function beamSpark(x, y, dx, dy, color) {
    const S = G.S, a = Math.random() * TAU, sp = rand(1.2, 6) * S, l = rand(0.25, 0.6);
    const flow = Math.random() < 0.45 ? -1 : 1;
    G.fx.push({
      k: 'sq', x, y,
      vx: (Math.cos(a) + dx * flow * 0.8) * sp,
      vy: (Math.sin(a) + dy * flow * 0.8) * sp,
      l, l0: l, s: rand(0.07, 0.17) * S, drag: 2.6, c: color
    });
  }

  // Short additive radial light burst at a beam contact point.
  function beamGlow(x, y, color, scale) {
    const l = 0.2;
    G.fx.push({ k: 'burst', x, y, l, l0: l, s: G.S * 1.7 * (scale || 1), c: color });
  }

  // Initial beam impact: a burst of square sparks plus a bright light pulse.
  function beamImpact(x, y, dx, dy, color) {
    for (let i = 0; i < 14; i++) beamSpark(x, y, dx, dy, color);
    beamGlow(x, y, color, 1.15);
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
      if (p.k === 'text') {
        if (G.P) { p.x = G.P.x; p.y = G.P.y; }
      } else if (p.k === 'dot' || p.k === 'plus' || p.k === 'sq' || p.k === 'mini' || p.k === 'spill') {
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
    const place = (WH.game && WH.game.withSpiral) || ((x, y, fn) => fn());
    for (const g of G.ghosts) place(g.x, g.y, () => {
      const k = g.l / g.l0;
      if (g.k === 'p') {
        const pr = (WH.player && WH.player.radius ? WH.player.radius() : S * CFG.playerR) * (0.85 + 0.15 * k);
        ctx.save();
        ctx.globalAlpha = 0.5 * k; ctx.fillStyle = COL.arrow;
        ctx.beginPath(); ctx.arc(g.x, g.y, pr, 0, TAU); ctx.fill();
        ctx.restore();
        return;
      }
      ctx.save();
      ctx.translate(g.x, g.y); ctx.rotate(g.a);
      ctx.globalAlpha = 0.5 * k;
      const r = S * CFG.entityScale * (0.85 + 0.15 * k);
      const pal = WH.pal(g.blue);
      ctx.beginPath();
      ctx.moveTo(r * 1.1, 0); ctx.lineTo(-r * 0.65, -r * 0.95); ctx.lineTo(-r * 0.65, r * 0.95); ctx.closePath();
      ctx.fillStyle = pal.body; ctx.fill();
      ctx.restore();
    });
  }

  // Dots and radial flashes; caller enables additive blending.
  function draw() {
    const S = G.S;
    const place = (WH.game && WH.game.withSpiral) || ((x, y, fn) => fn());
    for (const p of G.fx) place(p.x, p.y, () => {
      const k = p.l / p.l0;
      if (p.k === 'dot') {
        ctx.globalAlpha = k;
        ctx.fillStyle = p.c || COL.red;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (0.4 + 0.6 * k), 0, TAU); ctx.fill();
      } else if (p.k === 'text') {
        const pr = (WH.player && WH.player.radius ? WH.player.radius() : S * CFG.playerR);
        const rise = (1 - k) * S * 1.4;
        const fs = Math.max(10, Math.min(17, S * 0.72));
        const ty = p.y - pr - S * 0.9 - rise - (p.stack || 0) * fs * 1.18;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';          // crisp readable green text
        ctx.globalAlpha = Math.min(1, k * 2.5);
        ctx.font = '700 ' + fs + 'px "Space Grotesk", system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.lineWidth = Math.max(2, fs * 0.2);
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.strokeText(p.text, p.x, ty);
        ctx.fillStyle = p.c || COL.upgLoad;
        ctx.fillText(p.text, p.x, ty);
        ctx.restore();
      } else if (p.k === 'plus') {
        const sz = p.s, arm = sz * 0.32, h = sz / 2, t = arm / 2;
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';      // fully solid, not additive/glowing
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = p.c || COL.arrow;
        ctx.lineWidth = Math.max(1, sz * 0.12);
        ctx.beginPath();
        ctx.moveTo(p.x - t, p.y - h);
        ctx.lineTo(p.x + t, p.y - h);
        ctx.lineTo(p.x + t, p.y - t);
        ctx.lineTo(p.x + h, p.y - t);
        ctx.lineTo(p.x + h, p.y + t);
        ctx.lineTo(p.x + t, p.y + t);
        ctx.lineTo(p.x + t, p.y + h);
        ctx.lineTo(p.x - t, p.y + h);
        ctx.lineTo(p.x - t, p.y + t);
        ctx.lineTo(p.x - h, p.y + t);
        ctx.lineTo(p.x - h, p.y - t);
        ctx.lineTo(p.x - t, p.y - t);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (p.k === 'spill') {
        const sz = p.s * (0.5 + 0.5 * k);
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';      // solid non-glowing drop of entity colour
        ctx.globalAlpha = k;
        ctx.fillStyle = p.c || COL.red;
        ctx.beginPath(); ctx.arc(p.x, p.y, sz, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (p.k === 'mini') {
        const sz = p.s * (0.55 + 0.45 * k);
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';      // plain solid particles, no additive glow
        ctx.globalAlpha = k;
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = COL.arrow;
        ctx.lineWidth = Math.max(1, S * 0.035 * 1.5);
        ctx.beginPath(); ctx.arc(p.x, p.y, sz, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (p.k === 'sq') {
        const sz = p.s * (0.45 + 0.55 * k);
        ctx.save();
        ctx.globalAlpha = k;
        ctx.fillStyle = p.c || COL.red;
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.fillRect(-sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      } else if (p.k === 'ring') {
        const grow = 0.82 + 0.18 * (1 - k);
        ctx.save();
        ctx.globalAlpha = k * 0.85;
        ctx.strokeStyle = p.c || COL.accent;
        ctx.lineWidth = Math.max(2, S * 0.18);
        ctx.shadowColor = p.c || COL.accent; ctx.shadowBlur = S * 0.8;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * grow, 0, TAU); ctx.stroke();
        ctx.restore();
      } else if (p.k === 'burst') {
        const R = p.s * (1.7 - 0.7 * k);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
        g.addColorStop(0, 'rgba(255,255,255,' + (0.95 * k).toFixed(3) + ')');
        g.addColorStop(0.35, p.c || COL.arrow);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = k;
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        const R = S * 3.2 * (1.2 - 0.5 * k);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
        g.addColorStop(0, 'rgba(255,90,90,' + (0.75 * k) + ')');
        g.addColorStop(1, 'rgba(255,40,50,0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fill();
      }
    });
    ctx.globalAlpha = 1;
  }

  WH.fx = { explode, spill, flash, ring, plusBurst, bulletExpire, beamSpark, beamGlow, beamImpact, floatText, emitGhosts, setShake, update, drawGhosts, draw };
})();
