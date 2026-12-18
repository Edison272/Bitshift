/* enemy.js — owns the enemy type registry WH.enemyTypes and all shared enemy
 * mechanics: makeEnemy, per-enemy update frame, separation, pending-outline
 * helper, spawn-in draw wrapper, hit/kill handling and dispatch to type files.
 * Reads: WH.G { enemies, pending, P, W, H, S, t, kills }, WH.CFG, WH.util,
 *        WH.COL, WH.dom.ctx, WH.difficulty, WH.fx, WH.xp, WH.player.
 * Exposes: WH.enemyTypes (filled by crawler.js/shooter.js/akimbo.js/gunner.js/dasher.js/beamer.js),
 *          WH.enemy { makeEnemy, updateEnemy, separateEnemies, drawEnemy,
 *                     drawPending, drawPendingOutline, drawShape, killEnemy }.
 */
(function () {
  'use strict';
  const WH = window.WH = window.WH || {};
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  WH.enemyTypes = {};

  function makeEnemy(type, x, y) {
    const def = WH.enemyTypes[type];
    const base = def.hp();
    const P = G.P;
    return {
      type, x, y, r: G.S * CFG.enemyScale * (def.scale || 1),
      hp: Math.round(base * WH.difficulty.hpScale(WH.difficulty.ramp())),
      age: 0, hit: 0, ang: Math.atan2(P.y - y, P.x - x), gacc: 0,
      strafeT: Math.random(), strafeDir: Math.random() < 0.5 ? -1 : 1, shootT: rand(0.8, 1.4),
      burstLeft: 0, burstT: 0, burstSide: -1,
      state: 'chase', st: 0, dcd: rand(0.8, 1.6), dvx: 0, dvy: 0, rt: 0, rdx: 0, rdy: 0,
      aimFrom: 0, aimDelta: 0, shotN: 0,
      slowT: 0, freezeT: 0, kvx: 0, kvy: 0, lastDashHit: 0
    };
  }

  function updateEnemy(e, dt) {
    const k = WH.difficulty.ramp();
    const P = G.P, S = G.S;
    e.age += dt;
    e.hit = Math.max(0, e.hit - dt);
    if (e.slowT > 0) e.slowT = Math.max(0, e.slowT - dt);
    if (e.freezeT > 0) e.freezeT = Math.max(0, e.freezeT - dt);
    const frozen = e.freezeT > 0;
    const ready = e.age >= CFG.spawnCooldown;
    const slow = (e.slowT > 0 && G.U.slow > 0)
      ? Math.max(1 - CFG.slowMax, 1 - (CFG.slowBase + CFG.slowPerStack * (G.U.slow - 1)))
      : 1;
    const spd = WH.difficulty.speedScale(ready, k) * slow * (frozen ? 0 : 1);
    const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;

    const def = WH.enemyTypes[e.type];
    const sx = e.x, sy = e.y;
    def.update(e, dt, { k, ready, spd, ux, uy, d, frozen });
    if (frozen) { e.x = sx; e.y = sy; }                      // frozen enemies cannot move at all

    // Knockback impulse from a dashing player decays over a few frames.
    if (e.kvx || e.kvy) {
      if (frozen) { e.kvx = 0; e.kvy = 0; }
      else {
        e.x += e.kvx * dt; e.y += e.kvy * dt;
        const f = Math.max(0, 1 - CFG.dashKbDecay * dt);
        e.kvx *= f; e.kvy *= f;
        if (Math.hypot(e.kvx, e.kvy) < S * 0.05) { e.kvx = 0; e.kvy = 0; }
      }
    }
    e.x = Math.max(e.r, Math.min(G.W - e.r, e.x));
    e.y = Math.max(e.r, Math.min(G.H - e.r, e.y));
    const touching = d < e.r + S * 0.4;
    e.touching = ready && touching;
    // Contact damage is opt-in per type (dasher only while dashing; crawler always).
    if (e.touching && def.contactHurts && def.contactHurts(e)) WH.player.hurt();

    // Dash strike / knockback: each dash hits each enemy at most once.
    if (P.dashActive && e.hp > 0 && e.lastDashHit !== P.dashN) {
      const pdx = e.x - P.x, pdy = e.y - P.y, pd = Math.hypot(pdx, pdy);
      if (pd < e.r + S * 0.4) {
        e.lastDashHit = P.dashN;
        const nux = pd > 0.001 ? pdx / pd : P.dx;
        const nuy = pd > 0.001 ? pdy / pd : P.dy;
        if (G.U.dashKb > 0) {
          const push = CFG.dashKbSpeed * S * G.U.dashKb;
          e.kvx += nux * push; e.kvy += nuy * push;
        }
        if (G.U.dashAtk > 0) {
          e.hp -= CFG.dashDmg * G.U.dashAtk;
          e.hit = 0.07;
          WH.fx.explode(e.x, e.y, 6, 9);
          if (e.hp <= 0) WH.enemy.killEnemy(e);
        }
      }
    }
  }

  // Push overlapping enemies apart so they do not stack.
  function separateEnemies() {
    const enemies = G.enemies;
    for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) {
      const a = enemies[i], b = enemies[j];
      const fa = a.freezeT > 0, fb = b.freezeT > 0;
      if (fa && fb) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, min = (a.r + b.r) * 0.95;
      if (d < min) {
        if (fa) { const push = (min - d) / d; b.x += dx * push; b.y += dy * push; }
        else if (fb) { const push = (min - d) / d; a.x -= dx * push; a.y -= dy * push; }
        else { const push = (min - d) / 2 / d; a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push; }
      }
    }
  }

  // Shared pending-outline frame; type files supply the shape path.
  function drawPendingOutline(p, rotate, pathFn) {
    const k = p.t / p.dur;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (rotate) ctx.rotate(Math.atan2(G.P.y - p.y, G.P.x - p.x));
    ctx.globalAlpha = 0.4 + 0.6 * k;
    ctx.strokeStyle = COL.red; ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]); ctx.lineDashOffset = -G.t * 20;
    ctx.beginPath();
    pathFn(G.S * CFG.enemyScale);
    ctx.stroke();
    ctx.restore();
  }

  function drawPending(p) {
    const def = WH.enemyTypes[p.type];
    def.drawPending(p);
  }

  // Shared body paint for hit flash / charged glow; pathFn adds commands after beginPath.
  function drawShape(e, pathFn, charged) {
    ctx.beginPath();
    pathFn(e.r);
    if (charged) {
      ctx.shadowColor = COL.red; ctx.shadowBlur = G.S * 1.2;
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = COL.red; ctx.stroke();
    } else {
      ctx.fillStyle = e.hit > 0 ? '#fff' : COL.red; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = COL.redEdge; ctx.stroke();
    }
  }

  // Spawn-in drop/scale/alpha wrapper; type draw() runs inside the transformed frame.
  function drawEnemy(e) {
    const drop = Math.max(0, 1 - e.age / 0.2);
    const sc = 1 + 0.6 * drop;
    const al = Math.min(1, 0.55 + 0.45 * Math.min(1, e.age / CFG.spawnCooldown));
    const def = WH.enemyTypes[e.type];
    ctx.save();
    ctx.translate(e.x, e.y);
    if (def.rotates) ctx.rotate(e.ang);
    ctx.scale(sc, sc);
    ctx.globalAlpha = al * (1 - 0.5 * drop);
    def.draw(e);
    ctx.restore();
    if (e.freezeT > 0) {                                     // frozen-by-trap indicator
      ctx.save();
      ctx.globalAlpha = 0.7 + 0.3 * Math.min(1, e.freezeT / CFG.freezeDuration);
      ctx.strokeStyle = COL.help; ctx.lineWidth = 2;
      ctx.shadowColor = COL.help; ctx.shadowBlur = G.S * 0.6;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 1.15, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  // Death: 24 red particles, a short radial flash, then kills++ and XP.
  function killEnemy(e) {
    WH.fx.explode(e.x, e.y, 24, 14);
    WH.fx.flash(e.x, e.y, 0.2);
    G.kills++;
    WH.xp.addXp();
  }

  WH.enemy = {
    makeEnemy, updateEnemy, separateEnemies, drawEnemy, drawPending,
    drawPendingOutline, drawShape, killEnemy
  };
})();
