/* projectiles.js — owns player shots and enemy shots: creation, movement,
 * bounds filtering, collisions and drawing.
 * Reads: WH.G { pshots, eshots, enemies, P, W, H, S }, WH.CFG, WH.COL, WH.dom.ctx.
 * Exposes: WH.projectiles { spawnPlayerShot, spawnEnemyShot, spawnEnemyShotAt,
 *          spawnAkimboShot, spawnGunnerShot, updatePlayerShots, updateEnemyShots,
 *          drawEnemyShot, drawPlayerShot }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function spawnPlayerShot(x, y, cx, cy, a) {
    const S = G.S;
    G.pshots.push({
      x: x + cx * S * 0.6, y: y + cy * S * 0.6,
      vx: cx * CFG.shotSpeed * S, vy: cy * CFG.shotSpeed * S, a
    });
  }

  function spawnEnemyShotAt(x, y, ux, uy) {
    const S = G.S;
    G.eshots.push({
      x, y, vx: ux * CFG.bulletSpeed * S, vy: uy * CFG.bulletSpeed * S
    });
  }

  function spawnEnemyShot(e, ux, uy) {
    spawnEnemyShotAt(e.x + ux * e.r, e.y + uy * e.r, ux, uy);
  }

  // Akimbo fires one bullet from the selected side barrel (-1 left, +1 right).
  function spawnAkimboShot(e, ux, uy, side) {
    const r = e.r, px = -uy, py = ux;
    const off = r * CFG.akimboGunOffset;
    const fwd = r * (CFG.akimboGunGx + CFG.akimboGunLen);
    spawnEnemyShotAt(e.x + ux * fwd + px * off * side, e.y + uy * fwd + py * off * side, ux, uy);
  }

  // Gunner miniboss fires an oval bullet at 3x standard speed from its muzzle.
  function spawnGunnerShot(e, a) {
    const S = G.S, ux = Math.cos(a), uy = Math.sin(a);
    const m = e.r * CFG.gunnerMuzzle;
    G.eshots.push({
      x: e.x + ux * m, y: e.y + uy * m,
      vx: ux * CFG.bulletSpeed * CFG.gunnerShotSpeedMult * S,
      vy: uy * CFG.bulletSpeed * CFG.gunnerShotSpeedMult * S,
      oval: true
    });
  }

  // Move, cull, hit enemies (1 damage, 0.07 s white flash), kill and clear dead.
  function updatePlayerShots(dt) {
    const S = G.S;
    for (const b of G.pshots) { b.x += b.vx * dt; b.y += b.vy * dt; }
    const pad = S * 3;
    G.pshots = G.pshots.filter(b => b.x > -pad && b.x < G.W + pad && b.y > -pad && b.y < G.H + pad);
    for (const b of G.pshots) {
      for (const e of G.enemies) {
        if (e.hp > 0 && Math.hypot(b.x - e.x, b.y - e.y) < e.r + S * 0.2) {
          e.hp -= (G.U.dmg || 1); e.hit = 0.07; b.dead = true;
          if (G.U.slow > 0) e.slowT = CFG.slowTime;
          WH.fx.explode(b.x, b.y, 3, 5);
          if (e.hp <= 0) WH.enemy.killEnemy(e);
          break;
        }
      }
    }
    G.pshots = G.pshots.filter(b => !b.dead);
    G.enemies = G.enemies.filter(e => e.hp > 0);
  }

  // Move enemy bullets, damage the player on contact, then cull off-map shots.
  function updateEnemyShots(dt) {
    const S = G.S, P = G.P;
    const pad = S * 3;
    for (const b of G.eshots) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      const bulletR = b.oval ? (CFG.gunnerShotLong + CFG.gunnerShotShort) / 2 : CFG.enemyShotR;
      const hitR = S * (bulletR + CFG.enemyShotHitR);
      if (!P.dashActive && Math.hypot(b.x - P.x, b.y - P.y) < hitR) { b.dead = true; WH.player.hurt(); }
    }
    G.eshots = G.eshots.filter(b => !b.dead && b.x > -pad && b.x < G.W + pad && b.y > -pad && b.y < G.H + pad);
  }

  function drawEnemyShot(b) {
    const S = G.S;
    ctx.save();
    ctx.shadowColor = COL.red; ctx.shadowBlur = S * 0.9;
    ctx.translate(b.x, b.y);
    if (b.oval) {                                               // gunner shots: oval along velocity
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.beginPath();
      ctx.ellipse(0, 0, S * CFG.gunnerShotLong, S * CFG.gunnerShotShort, 0, 0, TAU);
    } else {
      ctx.beginPath(); ctx.arc(0, 0, S * CFG.enemyShotR, 0, TAU);
    }
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = COL.red; ctx.stroke();
    ctx.restore();
  }

  // White circle with a blue outline and no internal gradient; glow is 1.5x the old blur.
  function drawPlayerShot(b) {
    const S = G.S;
    ctx.save();
    ctx.shadowColor = 'rgba(70,150,255,0.95)'; ctx.shadowBlur = S * 1.05;
    ctx.beginPath(); ctx.arc(b.x, b.y, S * 0.24, 0, TAU);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = COL.arrow; ctx.stroke();
    ctx.restore();
  }

  WH.projectiles = {
    spawnPlayerShot, spawnEnemyShot, spawnEnemyShotAt, spawnAkimboShot, spawnGunnerShot,
    updatePlayerShots, updateEnemyShots, drawEnemyShot, drawPlayerShot
  };
})();
