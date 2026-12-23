/* projectiles.js — owns blue shots (player shots incl. blue-entity shots) and
 * red shots (red-entity shots): creation, source tracking, movement, bounds
 * filtering, collisions (blue shots skip blue entities and damage red
 * entities; red shots damage whichever blue entity they hit first — player
 * or blue unit), drawing.
 * Reads: WH.G { blueShots, redShots, entities, P, W, H, S }, WH.CFG, WH.COL, WH.dom.ctx.
 * Exposes: WH.projectiles { spawnPlayerShot, spawnRedShot, spawnRedShotAt,
 *          spawnStraferShot, spawnBlueShot, spawnGunnerShot, updateBlueShots,
 *          updateRedShots, drawRedShot, drawBlueShot }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  function spawnPlayerShot(x, y, cx, cy, a, opts) {
    const S = G.S, o = opts || {};
    const scale = o.scale == null ? 1 : o.scale;
    G.blueShots.push({
      x: x + cx * S * 0.6, y: y + cy * S * 0.6,
      vx: cx * CFG.shotSpeed * S, vy: cy * CFG.shotSpeed * S, a,
      scale, homing: !!o.homing, turnRate: o.turnRate == null ? null : o.turnRate,
      heavy: !!o.heavy, playerShot: true,
      life: o.life == null ? null : o.life
    });
  }

  function spawnRedShotAt(x, y, ux, uy, src) {
    const S = G.S;
    G.redShots.push({
      x, y, vx: ux * CFG.bulletSpeed * S, vy: uy * CFG.bulletSpeed * S,
      src: src || null
    });
  }

  function spawnRedShot(e, ux, uy) {
    spawnRedShotAt(e.x + ux * e.r, e.y + uy * e.r, ux, uy, e);
  }

  function spawnBlueShotAt(x, y, ux, uy, dmg) {
    const S = G.S;
    G.blueShots.push({
      x, y, vx: ux * CFG.blueShotSpeed * S, vy: uy * CFG.blueShotSpeed * S,
      a: Math.atan2(uy, ux), dmg: dmg == null ? CFG.blueShotDmg : dmg, blueShot: true
    });
  }

  // Strafer fires one bullet from the selected side barrel (-1 left, +1 right).
  // Red instances add to red shots; blue instances add to blue shots.
  function spawnStraferShot(e, ux, uy, side) {
    const r = e.r, px = -uy, py = ux;
    const off = r * CFG.straferGunOffset;
    const fwd = r * (CFG.straferGunGx + CFG.straferGunLen);
    const x = e.x + ux * fwd + px * off * side, y = e.y + uy * fwd + py * off * side;
    const dmg = CFG.blueShotDmg * (e.dmgMult == null ? 1 : e.dmgMult);
    if (e.blue) spawnBlueShotAt(x, y, ux, uy, dmg);
    else spawnRedShotAt(x, y, ux, uy, e);
  }

  // Blue shooter fires a blue player-style shot at its red target, scaled by
  // the shooter's damage multiplier (0.75 for Commander Reinforcements).
  function spawnBlueShot(e, ux, uy) {
    const off = e.r * 1.25;
    spawnBlueShotAt(e.x + ux * off, e.y + uy * off, ux, uy,
      CFG.blueShotDmg * (e.dmgMult == null ? 1 : e.dmgMult));
  }

  // Gunner fires an oval bullet at 3x standard speed from its muzzle into its
  // own faction's shot list (red shots for red instances, blue for blue).
  function spawnGunnerShot(e, a) {
    const S = G.S, ux = Math.cos(a), uy = Math.sin(a);
    const m = e.r * CFG.gunnerMuzzle;
    const shot = {
      x: e.x + ux * m, y: e.y + uy * m,
      vx: ux * CFG.bulletSpeed * CFG.gunnerShotSpeedMult * S,
      vy: uy * CFG.bulletSpeed * CFG.gunnerShotSpeedMult * S,
      oval: true, src: e
    };
    if (e.blue) {
      shot.a = a;
      shot.dmg = CFG.blueShotDmg * (e.dmgMult == null ? 1 : e.dmgMult);
      shot.blueShot = true;
      G.blueShots.push(shot);
    } else {
      G.redShots.push(shot);
    }
  }

  // Gunner heavy shot detonation: damages and knocks back every red entity
  // within 2 Units (2 crawler diameters) scaled by universal attack size.
  function detonateHeavyShot(b) {
    const S = G.S, unit = WH.util.unit();
    const R = CFG.shifters.gunnerHeavyRadius * unit * WH.player.attackSizeMult();
    const dmg = (G.U.dmg || 1) * CFG.shifters.gunnerHeavyDmgMult;
    const targets = G.entities.filter(e => !e.blue && e.hp > 0 &&
      Math.hypot(e.x - b.x, e.y - b.y) <= R + e.r);
    for (const e of targets) {
      if (e.hp <= 0 || e.blue) continue;
      const dx = e.x - b.x, dy = e.y - b.y, d = Math.hypot(dx, dy) || 1;
      WH.entity.hurtRed(e, dmg);
      if (e.hp > 0) {
        const kb = CFG.shifters.gunnerHeavyKnockback * unit;
        WH.entity.knockback(e, dx / d, dy / d, kb);
      }
      if (G.U.slow > 0 && !e.blue) e.slowT = CFG.slowTime;
    }
    WH.fx.ring(b.x, b.y, R, COL.arrow);
    WH.fx.explode(b.x, b.y, 24, 14, COL.arrow);
  }

  // Splash rounds: a player projectile impact bursts for an AoE scaled by
  // stacks and universal attack size. The primary target takes normal damage;
  // splash damages every other red entity in range once.
  function splashRadius(stacks) {
    const U = CFG.upgrades;
    return (U.splashRadiusUnits + U.splashRadiusStep * Math.max(0, stacks - 1)) *
      WH.util.unit() * WH.player.attackSizeMult();
  }

  function splashShot(b, primary, baseDmg) {
    const stacks = G.U.splash || 0;
    if (stacks <= 0 || !b.playerShot) return;
    const U = CFG.upgrades;
    const R = splashRadius(stacks);
    const frac = Math.min(U.splashDmgMax, U.splashDmgFrac + U.splashDmgStep * (stacks - 1));
    const dmg = baseDmg * frac;
    WH.fx.ring(b.x, b.y, R, COL.accent);
    WH.fx.explode(b.x, b.y, 8, 7, COL.accent);
    for (const e of G.entities) {
      if (e === primary || e.blue || e.hp <= 0) continue;
      if (Math.hypot(e.x - b.x, e.y - b.y) > R + e.r) continue;
      WH.entity.hurtRed(e, dmg);
      if (e.hp > 0 && G.U.slow > 0) e.slowT = CFG.slowTime;
    }
  }

  // Move blue shots, cull (incl. Necromancer 0.75s lifetime), apply homing
  // (Necromancer baseline + universal Homing rounds), hit red entities
  // (per-shot dmg or U.dmg, 0.07 s white flash), apply Splash rounds and
  // Gunner heavy detonations, kill and clear dead.
  function updateBlueShots(dt) {
    const S = G.S;
    for (const b of G.blueShots) {
      if (b.dead) continue;
      if (b.life != null) {
        b.life -= dt;
        if (b.life <= 0) {
          WH.fx.bulletExpire(b.x, b.y);
          b.dead = true;
          continue;
        }
      }
      if (b.homing && !b.blueShot) {
        let best = null, bd = Infinity;
        for (const e of G.entities) {
          if (e.blue || e.hp <= 0) continue;
          const dd = Math.hypot(e.x - b.x, e.y - b.y);
          if (dd < bd) { bd = dd; best = e; }
        }
        if (best) {
          const sp = Math.hypot(b.vx, b.vy) || 1;
          let a = Math.atan2(b.vy, b.vx);
          const ta = Math.atan2(best.y - b.y, best.x - b.x);
          const da = WH.util.wrap(ta - a);
          const maxTurn = (b.turnRate == null ? CFG.shifters.necroHomeTurn : b.turnRate) * dt;
          a += Math.max(-maxTurn, Math.min(maxTurn, da));
          b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; b.a = a;
        }
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
    }
    const pad = S * 3;
    G.blueShots = G.blueShots.filter(b => !b.dead &&
      b.x > -pad && b.x < G.W + pad && b.y > -pad && b.y < G.H + pad);
    for (const b of G.blueShots) {
      if (b.heavy) {
        for (const e of G.entities) {
          if (e.blue || e.hp <= 0) continue;
          const hitR = e.r + S * 0.2 * (b.scale || 1);
          if (Math.hypot(b.x - e.x, b.y - e.y) < hitR) {
            detonateHeavyShot(b);
            b.dead = true;
            break;
          }
        }
        continue;
      }
      for (const e of G.entities) {
        if (e.blue || e.hp <= 0) continue;
        if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + S * 0.2 * (b.scale || 1)) {
          const dmg = b.dmg || G.U.dmg || 1;
          e.hp -= dmg; e.hit = 0.07; b.dead = true;
          if (G.U.slow > 0 && !b.blueShot) e.slowT = CFG.slowTime;
          WH.fx.spill(b.x, b.y, WH.entity.pal(e).body, 3);
          splashShot(b, e, dmg);
          if (e.hp <= 0) WH.entity.killEntity(e);
          break;
        }
      }
    }
    G.blueShots = G.blueShots.filter(b => !b.dead);
    G.entities = G.entities.filter(e => e.hp > 0);
  }

  // Move red shots, damage whichever blue entity they hit first (player
  // or blue unit), then cull dead/off-map shots.
  function updateRedShots(dt) {
    const S = G.S, P = G.P;
    const pad = S * 3;
    for (const b of G.redShots) {
      b.x += b.vx * dt; b.y += b.vy * dt;
      const bulletR = b.oval ? (CFG.gunnerShotLong + CFG.gunnerShotShort) / 2 : CFG.redShotR;
      const hitR = S * (bulletR + CFG.redShotHitR * WH.player.sizeMult());
      if (!P.dashActive && Math.hypot(b.x - P.x, b.y - P.y) < hitR) {
        b.dead = true; WH.player.hurt('shot', b.src);
      } else {
        for (const a of G.entities) {
          if (!a.blue || a.hp <= 0) continue;
          if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + S * bulletR) {
            b.dead = true; WH.entity.hurtBlue(a); break;
          }
        }
      }
    }
    G.redShots = G.redShots.filter(b => !b.dead && b.x > -pad && b.x < G.W + pad && b.y > -pad && b.y < G.H + pad);
  }

  function drawRedShot(b) {
    const S = G.S, pal = WH.pal(b.src && b.src.blue);
    ctx.save();
    ctx.shadowColor = pal.glow; ctx.shadowBlur = S * 0.9;
    ctx.translate(b.x, b.y);
    if (b.oval) {                                               // gunner shots: oval along velocity
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.beginPath();
      ctx.ellipse(0, 0, S * CFG.gunnerShotLong, S * CFG.gunnerShotShort, 0, 0, TAU);
    } else {
      ctx.beginPath(); ctx.arc(0, 0, S * CFG.redShotR, 0, TAU);
    }
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = pal.glow; ctx.stroke();
    ctx.restore();
  }

  // White circle with a blue outline and no internal gradient; glow is 1.5x
  // the old blur. Blue Gunner-style oval shots are velocity-aligned ellipses.
  function drawBlueShot(b) {
    const S = G.S, sc = b.scale || 1;
    ctx.save();
    ctx.shadowColor = 'rgba(70,150,255,0.95)'; ctx.shadowBlur = S * 1.05 * sc;
    if (b.oval) {
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx));
      ctx.beginPath();
      ctx.ellipse(0, 0, S * CFG.gunnerShotLong, S * CFG.gunnerShotShort, 0, 0, TAU);
    } else {
      ctx.beginPath(); ctx.arc(b.x, b.y, S * 0.24 * sc, 0, TAU);
    }
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 2.5; ctx.strokeStyle = COL.arrow; ctx.stroke();
    ctx.restore();
  }

  WH.projectiles = {
    spawnPlayerShot, spawnRedShot, spawnRedShotAt, spawnStraferShot, spawnBlueShot, spawnGunnerShot,
    updateBlueShots, updateRedShots, drawRedShot, drawBlueShot, detonateHeavyShot, splashRadius, splashShot
  };
})();
