/* player.js — owns the player entity P: reset state, movement, dash, aiming,
 * spread auto-fire (haste-window boost), helpful shield/heal effects, regen,
 * damage/invulnerability, blue glow/particles, shield ring and the circle
 * player + pointer indicator drawing.
 * Reads: WH.G { P, keys, mouse, wins, U, dashBuf, stranded, shake, mode, t, W, H, S },
 *        WH.CFG, WH.util, WH.COL, WH.dom.ctx, WH.fx, WH.windows.
 * Exposes: WH.player { reset, update, hurt, draw, dashDistance, regenInterval }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, TAU, mix } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function reset() {
    G.P = {
      x: G.W / 2, y: G.H / 2, ang: -Math.PI / 2, fx: 0, fy: -1, dx: 0, dy: -1,
      cd: 0, cdMax: CFG.dashCooldown, dashT: 0, dashActive: false, dashN: 0, gacc: 0, on: true,
      hp: CFG.hp, maxHp: CFG.hp, inv: 0, fire: 0, pEmit: 0, regenT: CFG.regenEvery,
      shield: false, haste: false
    };
    G.mouse.x = G.W / 2;
    G.mouse.y = 0;
  }

  function dashDistance() {
    return G.S * CFG.dashLen * G.U.dash;
  }

  function regenInterval() {
    const stacks = Math.max(1, G.U.regen || 1);
    return Math.max(CFG.regenMin, CFG.regenEvery * Math.pow(CFG.regenStep, stacks - 1));
  }

  // Passive glow is 0 after a dash and fades linearly back in during the
  // remaining cooldown, reaching full strength when dash is ready again.
  function glowLevel() {
    const P = G.P;
    if (P.dashActive) return 0;
    if (P.cd <= 0) return 1;
    const fadeSpan = Math.max(0.001, P.cdMax - CFG.dashTime);
    return Math.max(0, Math.min(1, 1 - P.cd / fadeSpan));
  }

  // Continuous blue drifting particles; faster during a dash strike, and
  // scaled by the passive glow so they vanish and fade back in after a dash.
  function emitParticles(dt, dashAtk, glow) {
    const P = G.P, S = G.S;
    P.pEmit += dt * (dashAtk ? 60 : 12 * glow);
    while (P.pEmit >= 1) {
      P.pEmit -= 1;
      const a = Math.random() * TAU, rr = S * CFG.playerR * rand(0.7, 1.15);
      const sp = S * rand(0.35, 1.1), l = rand(0.35, 0.75);
      G.fx.push({
        k: 'dot', x: P.x + Math.cos(a) * rr, y: P.y + Math.sin(a) * rr,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, l, l0: l,
        s: S * rand(0.045, 0.1), drag: 1.6, c: COL.accent
      });
    }
  }

  function update(dt) {
    const P = G.P, S = G.S;
    const keys = G.keys, mouse = G.mouse;

    // movement input
    const ix = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const iy = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    const il = Math.hypot(ix, iy);
    let ux = 0, uy = 0;
    if (il) { ux = ix / il; uy = iy / il; P.fx = ux; P.fy = uy; }

    P.cd = Math.max(0, P.cd - dt);
    P.inv = Math.max(0, P.inv - dt);
    G.dashBuf = Math.max(0, G.dashBuf - dt);
    if (G.dashBuf > 0 && P.cd <= 0 && P.dashT <= 0) {
      P.dashT = CFG.dashTime; P.cdMax = CFG.dashCooldown * G.U.cd; P.cd = P.cdMax; G.dashBuf = 0;
      P.dx = il ? ux : P.fx; P.dy = il ? uy : P.fy;
      P.gacc = S * CFG.pGhost;                                   // first echo drops at the start point
      P.dashN++;
    }
    P.on = WH.windows.supported();
    WH.windows.updateHelpful(dt);
    P.dashActive = P.dashT > 0;
    if (P.dashT > 0) {
      const step = Math.min(dt, P.dashT), ox = P.x, oy = P.y;
      P.x += P.dx * (dashDistance() / CFG.dashTime) * step;
      P.y += P.dy * (dashDistance() / CFG.dashTime) * step;
      WH.fx.emitGhosts(P, ox, oy, P.x, P.y, S * CFG.pGhost, (x, y) => G.ghosts.push({ k: 'p', x, y, a: P.ang, l: CFG.ghostLife, l0: CFG.ghostLife }));
      P.dashT = Math.max(0, P.dashT - dt);
    } else {
      const sp = S * CFG.walk * (P.on ? G.U.speed : CFG.slowMult);
      P.x += ux * sp * dt; P.y += uy * sp * dt;
      if (!P.on) G.stranded += dt;
    }
    const pr = S * CFG.playerR;
    P.x = Math.max(pr, Math.min(G.W - pr, P.x));
    P.y = Math.max(pr, Math.min(G.H - pr, P.y));

    // aim + spread auto-fire at the mouse
    const ax = mouse.x - P.x, ay = mouse.y - P.y;
    if (Math.hypot(ax, ay) > 1) P.ang = Math.atan2(ay, ax);
    P.fire -= dt;
    if (P.fire <= 0) {
      P.fire = (CFG.fireEvery / G.U.fire) * (P.haste ? CFG.hasteMult : 1);
      const spread = CFG.spreadDeg * Math.PI / 180;
      const a = P.ang + (Math.random() - 0.5) * spread;
      WH.projectiles.spawnPlayerShot(P.x, P.y, Math.cos(a), Math.sin(a), a);
    }

    // regeneration: heal 1 HP on a timer; extra stacks shorten the interval
    if (G.U.regen > 0) {
      P.regenT -= dt;
      if (P.regenT <= 0) {
        P.regenT = regenInterval();
        if (P.hp < P.maxHp) { P.hp++; WH.fx.plusBurst(P.x, P.y); }
      }
    }

    emitParticles(dt, P.dashActive && G.U.dashAtk > 0, glowLevel());
  }

  function hurt() {
    const P = G.P;
    // Dashing dodges every attack (contact, dasher, bullets and beams).
    if (P.inv > 0 || P.dashActive || P.dashT > 0 || G.mode !== 'play') return;
    // The shield has no hitbox of its own: it only absorbs an attack that
    // already reached the player's hitbox, then breaks immediately.
    if (P.shield) {
      P.shield = false;
      WH.fx.explode(P.x, P.y, 16, 12, COL.help);
      return;
    }
    P.hp--; P.inv = CFG.invuln; G.shake = 0.3;
    if (P.hp <= 0) { G.mode = 'over'; WH.hud.setHint(); }
  }

  // Hollow glowing shield ring, 4x the player's radius.
  function drawShield(x, y, pr) {
    const S = G.S;
    ctx.save();
    ctx.strokeStyle = COL.help; ctx.lineWidth = Math.max(2, S * 0.14);
    ctx.shadowColor = COL.help; ctx.shadowBlur = S * 1.4;
    ctx.globalAlpha = 0.82 + 0.18 * Math.sin(G.t * 4.5);
    ctx.beginPath(); ctx.arc(x, y, pr * CFG.shieldRadiusMult, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  // Aim pointer: a thin arc (20% of a semicircle for the 20 degree spread)
  // slightly farther from the player, with a narrower arrow at its outer edge.
  function drawPointer(x, y, ang, pr) {
    const dist = pr * CFG.pointerDist, sweep = Math.PI * CFG.spreadArcFrac;
    const tri = G.S * CFG.pointerTri, arrowW = tri * 0.5, arrowLen = tri * 1.15;
    const edge = dist + CFG.pointerArcWidth / 2;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang);
    ctx.strokeStyle = COL.accent; ctx.fillStyle = COL.accent;
    ctx.lineWidth = CFG.pointerArcWidth; ctx.shadowColor = COL.accent; ctx.shadowBlur = G.S * 0.45;
    ctx.beginPath(); ctx.arc(0, 0, dist, -sweep / 2, sweep / 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(edge + arrowLen, 0);
    ctx.lineTo(edge, -arrowW / 2);
    ctx.lineTo(edge, arrowW / 2);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function draw() {
    if (G.mode === 'over') return;
    const P = G.P, S = G.S, pr = S * CFG.playerR;
    const dashAtk = P.dashActive && G.U.dashAtk > 0;
    const glow = glowLevel();
    const flick = P.inv > 0 && Math.floor(P.inv * 14) % 2 === 0;

    // dark-blue pulsing circle whenever the player is not on a window
    if (!P.on) {
      const pulse = 1 + 0.1 * Math.sin(G.t * 2.2);
      const br = pr * 2 * pulse;
      ctx.save();
      ctx.globalAlpha = 0.55; ctx.fillStyle = COL.dark;
      ctx.beginPath(); ctx.arc(P.x, P.y, br, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.85; ctx.strokeStyle = COL.dark; ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // weak blue radial-gradient glow halo; gone after a dash until cooldown fades it back in
    if (glow > 0.005 || dashAtk) {
      ctx.save();
      const glowR = pr * (dashAtk ? 3.2 : CFG.glowR);
      const grad = ctx.createRadialGradient(P.x, P.y, pr * 0.25, P.x, P.y, glowR);
      if (dashAtk) {
        grad.addColorStop(0, 'rgba(230,245,255,0.90)');
        grad.addColorStop(0.45, 'rgba(90,165,255,0.65)');
        grad.addColorStop(1, 'rgba(47,123,255,0)');
      } else {
        const a = (CFG.glowAlpha * glow).toFixed(3);
        grad.addColorStop(0, 'rgba(90,165,255,' + a + ')');
        grad.addColorStop(1, 'rgba(47,123,255,0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(P.x, P.y, glowR, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // circle body: blue fill + glow-dependent outline. The outline is part of
    // the passive glow: dark-blue right after a dash, fading back to white.
    ctx.save();
    ctx.beginPath(); ctx.arc(P.x, P.y, pr, 0, TAU);
    if (dashAtk) {
      ctx.shadowColor = '#b8dcff'; ctx.shadowBlur = S * 1.9;
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = COL.arrow; ctx.stroke();
    } else if (flick) {
      ctx.shadowColor = COL.arrow; ctx.shadowBlur = S * 1.2;
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = COL.arrow; ctx.stroke();
    } else {
      ctx.shadowColor = 'rgba(80,155,255,' + (0.9 * glow).toFixed(3) + ')';
      ctx.shadowBlur = S * 0.9 * glow;
      ctx.fillStyle = COL.arrow; ctx.fill();
      ctx.lineWidth = CFG.playerOutline;
      ctx.strokeStyle = mix(COL.dark, '#fff', glow); ctx.stroke();
    }
    ctx.restore();

    if (P.shield) drawShield(P.x, P.y, pr);
    drawPointer(P.x, P.y, P.ang, pr);
  }

  WH.player = { reset, update, hurt, draw, dashDistance, regenInterval };
})();
