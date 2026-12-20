/* dasher.js — owns the dasher entity type ('dasher'): chases its target,
 * telegraphs a stationary charge with inward particles and a dashed
 * attack arrow, dashes with spaced afterimages, recovers by steering its
 * heading back toward its target in a curve, and cools down.
 * Draws two rear triangular fins behind its body that glow (white with a
 * faction-colored outline/blur) during the charge/dash attack, matching the
 * body. Only its dashing state deals contact damage. Palette comes from the
 * entity faction.
 * Reads: WH.G { P, S, fx, ghosts }, WH.CFG, WH.util, WH.dom.ctx, WH.fx,
 *        WH.difficulty.cooldownScale, WH.entity helpers.
 * Exposes: registers WH.entityTypes.dasher.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, TAU, wrap } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function dasherPath(r) {
    ctx.moveTo(r * 1.1, 0); ctx.lineTo(-r * 0.65, -r * 0.95); ctx.lineTo(-r * 0.65, r * 0.95); ctx.closePath();
  }

  // Total dash travel in pixels (also the length of the charge telegraph).
  function dashDistancePx() {
    return CFG.dasherDashSpeed * CFG.dasherDashTime * G.S;
  }

  // Move a proposed position against the arena edges; when it crosses a wall,
  // reflect the overshoot back inward (a crash bounce) and report the hit.
  function bounceAtWall(nx, ny, r) {
    const minX = r, maxX = G.W - r, minY = r, maxY = G.H - r;
    let x = nx, y = ny, hit = false;
    if (x < minX) { x = Math.min(maxX, minX + (minX - x)); hit = true; }
    else if (x > maxX) { x = Math.max(minX, maxX - (x - maxX)); hit = true; }
    if (y < minY) { y = Math.min(maxY, minY + (minY - y)); hit = true; }
    else if (y > maxY) { y = Math.max(minY, maxY - (y - maxY)); hit = true; }
    return { x, y, hit };
  }

  function clampToArena(nx, ny, r) {
    return {
      x: Math.max(r, Math.min(G.W - r, nx)),
      y: Math.max(r, Math.min(G.H - r, ny))
    };
  }

  // Two small triangular fins trailing behind the body (one per side); their
  // bases sit under the main triangle so they read as shapes behind it.
  function rearFinsPath(r) {
    const bx = -r * 0.5, tx = -r * 1.25, outer = r * 0.8, inner = r * 0.18, tip = r * 0.46;
    ctx.moveTo(bx, -outer); ctx.lineTo(tx, -tip); ctx.lineTo(bx, -inner); ctx.closePath();
    ctx.moveTo(bx, inner); ctx.lineTo(tx, tip); ctx.lineTo(bx, outer); ctx.closePath();
  }

  // Rear fins use the faction palette normally and glow white/faction-colored
  // during the charge telegraph and dash, matching the charged body.
  function drawRearFins(e, charged) {
    const pal = charged ? WH.pal(e.blue) : WH.entity.pal(e);
    ctx.save();
    if (charged) {
      ctx.shadowColor = pal.glow; ctx.shadowBlur = G.S * 1.2;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = pal.glow; ctx.lineWidth = 3;
    } else {
      ctx.fillStyle = pal.body; ctx.strokeStyle = pal.edge; ctx.lineWidth = 2;
    }
    ctx.beginPath();
    rearFinsPath(e.r);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // Dashed attack line that grows from 0 to the full dash distance during charge.
  function drawChargeArrow(e) {
    const p = Math.min(1, e.st / CFG.chargeTime), pal = WH.pal(e.blue);
    const maxLen = dashDistancePx();
    const start = e.r, end = start + maxLen * p;
    if (end <= start) return;
    const head = Math.min(G.S * 0.9, (end - start) * 0.35 + G.S * 0.25);
    ctx.save();
    ctx.globalAlpha *= 0.35 + 0.65 * p;
    ctx.strokeStyle = pal.glow; ctx.lineWidth = 2.5;
    ctx.setLineDash([G.S * 0.55, G.S * 0.4]);
    ctx.beginPath(); ctx.moveTo(start, 0); ctx.lineTo(end, 0); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(end, 0); ctx.lineTo(end - head, -head * 0.55);
    ctx.moveTo(end, 0); ctx.lineTo(end - head, head * 0.55);
    ctx.stroke();
    ctx.restore();
  }

  WH.entityTypes.dasher = {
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
        if (e.chaseRamp == null) e.chaseRamp = 1;
        if (e.chaseRamp < 1) e.chaseRamp = Math.min(1, e.chaseRamp + dt / CFG.dasherChaseRamp);
        const rampSpe = CFG.dasherRecoverSpeedMult + (1 - CFG.dasherRecoverSpeedMult) * e.chaseRamp;
        e.x += ux * CFG.dasherSpeed * rampSpe * S * spd * dt;
        e.y += uy * CFG.dasherSpeed * rampSpe * S * spd * dt;
        e.dcd -= dt;
        // Only charge when the target is within half of the total dash travel.
        if (ready && e.dcd <= 0 && d <= dashDistancePx() * 0.5) { e.state = 'charge'; e.st = 0; }
      } else if (e.state === 'charge') {
        e.st += dt;
        e.ang = Math.atan2(uy, ux);
        for (let i = 0; i < 2; i++) {                            // particles stream in toward the dasher
          const a = Math.random() * TAU, R = S * rand(2.4, 3.6), l = 0.3;
          G.fx.push({ k: 'dot', x: e.x + Math.cos(a) * R, y: e.y + Math.sin(a) * R, vx: -Math.cos(a) * R / l, vy: -Math.sin(a) * R / l, l, l0: l, s: S * rand(0.07, 0.14), drag: 0, c: e.blue ? COL.arrow : undefined });
        }
        if (e.st >= CFG.chargeTime) {
          e.state = 'dash'; e.st = 0; e.gacc = S * CFG.tGhost; e.wallBounce = false;
          e.dvx = ux * CFG.dasherDashSpeed * S; e.dvy = uy * CFG.dasherDashSpeed * S;
          e.ang = Math.atan2(uy, ux);
        }
      } else if (e.state === 'dash') {
        e.st += dt;
        if (!frozen) {
          const ox = e.x, oy = e.y;
          const b = bounceAtWall(e.x + e.dvx * dt, e.y + e.dvy * dt, e.r);
          if (b.hit) {
            // Crashed into the arena wall mid-dash: bounce off and immediately
            // begin the post-crash recovery (follow target at recovery speed).
            e.x = b.x; e.y = b.y;
            e.state = 'recover'; e.st = 0;
            e.turnDur = rand(CFG.dasherTurnMin, CFG.dasherTurnMax);
            e.wallBounce = true;
            e.ang = Math.atan2(uy, ux);
            WH.fx.explode(e.x, e.y, 6, 8, WH.pal(e.blue).glow);
          } else {
            e.x = b.x; e.y = b.y;
            WH.fx.emitGhosts(e, ox, oy, e.x, e.y, S * CFG.tGhost, (x, y) => G.ghosts.push({ k: 'd', x, y, a: e.ang, blue: e.blue, l: CFG.ghostLife, l0: CFG.ghostLife }));
          }
        }
        if (e.state === 'dash' && e.st >= CFG.dasherDashTime) {
          e.state = 'recover'; e.st = 0;
          e.turnDur = rand(CFG.dasherTurnMin, CFG.dasherTurnMax);
          e.wallBounce = false;
        }
      } else if (e.state === 'recover') {
        // Recover moves along its current heading while steering toward the
        // target, carving a curved path. Speed starts at dash speed and
        // decelerates (60% faster rate than turn progress) to the slower
        // recovery speed. A wall crash cancels deceleration: it bounces off
        // and follows the target at recovery speed for the rest of recovery.
        e.st += dt;
        const targetAng = Math.atan2(uy, ux);
        if (e.wallBounce) {
          e.ang = targetAng;
          if (!frozen) {
            const speed = CFG.dasherSpeed * CFG.dasherRecoverSpeedMult * S * spd;
            const p = clampToArena(e.x + Math.cos(e.ang) * speed * dt,
              e.y + Math.sin(e.ang) * speed * dt, e.r);
            e.x = p.x; e.y = p.y;
          }
        } else {
          const remaining = Math.max(1e-3, e.turnDur - e.st);
          e.ang += wrap(targetAng - e.ang) * Math.min(1, dt / remaining);
          if (!frozen) {
            const turnK = Math.max(0, Math.min(1, e.st / e.turnDur));
            const decelK = Math.min(1, turnK * CFG.dasherDecelRateMult);
            const recoverSpeed = CFG.dasherSpeed * CFG.dasherRecoverSpeedMult;
            const speed = (CFG.dasherDashSpeed + (recoverSpeed - CFG.dasherDashSpeed) * decelK) * S * spd;
            const b = bounceAtWall(e.x + Math.cos(e.ang) * speed * dt,
              e.y + Math.sin(e.ang) * speed * dt, e.r);
            e.x = b.x; e.y = b.y;
            if (b.hit) {
              e.wallBounce = true;
              e.ang = targetAng;
              WH.fx.explode(e.x, e.y, 6, 8, WH.pal(e.blue).glow);
            }
          }
        }
        if (e.st >= e.turnDur) {
          e.state = 'chase';
          e.ang = targetAng;
          e.chaseRamp = 0;
          e.wallBounce = false;
          e.dcd = rand(CFG.dasherDashCdRange[0], CFG.dasherDashCdRange[1]) * WH.difficulty.cooldownScale(k);
        }
      }
    },

    draw(e) {
      if (e.state === 'charge') drawChargeArrow(e);
      const charged = e.state === 'charge' || e.state === 'dash';
      drawRearFins(e, charged);
      WH.entity.drawShape(e, dasherPath, charged);
    },

    drawPending(p) {
      WH.entity.drawPendingOutline(p, true, r => { dasherPath(r); rearFinsPath(r); });
    }
  };
})();
