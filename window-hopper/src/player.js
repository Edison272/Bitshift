/* player.js — owns the player entity P: reset state (Shifter HP/speed),
 * movement, queued knockback, dash, aiming, auto-fire (Knight AoE pulse,
 * Gunner heavy-shot counter, universal attack-size multiplier, Necromancer
 * homing/spread/lifetime), timed Haste, regen, damage/invulnerability,
 * blue glow/particles scaled by stamina, solid player-blue Commander aura ring, Knight pulse
 * reticle, and the circle player + pointer indicator drawing.
 * Reads: WH.G { P, keys, mouse, wins, U, dashBuf, stranded, shake, mode, t, W, H, S },
 *        WH.CFG, WH.util, WH.COL, WH.dom.ctx, WH.fx, WH.windows, WH.entity.
 * Exposes: WH.player { reset, update, hurt, knockback, draw, dashDistance, dashReach, regenInterval, knightRadius, sizeMult, radius, attackSizeMult, staminaFraction, staminaRechargeTime, outlineColor }.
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
    const sh = WH.shifters.current();
    const maxHp = CFG.hp + (sh.hpMod || 0);
    const maxStamina = sh.dashCount || CFG.dashCharges || 1;
    G.P = {
      x: G.W / 2, y: G.H / 2, ang: -Math.PI / 2, fx: 0, fy: -1, dx: 0, dy: -1,
      stamina: maxStamina, staminaMax: maxStamina, dashT: 0, dashActive: false, dashN: 0, gacc: 0, on: true,
      hp: maxHp, maxHp, inv: 0, fire: 0, pEmit: 0, regenT: CFG.regenEvery,
      shield: false, haste: false, hasteT: 0, kbx: 0, kby: 0, shotN: 0
    };
    G.mouse.x = G.W / 2;
    G.mouse.y = 0;
  }

  // Entity-size multiplier from the current Shifter (Knight = 1.3). Player
  // hitbox and drawing scale 1:1 with this value.
  function sizeMult() {
    return (WH.shifters && WH.shifters.current().sizeMult) || 1;
  }

  // Effective player hitbox / visual radius in pixels.
  function radius() {
    return G.S * CFG.playerR * sizeMult();
  }

  // Universal player attack-size multiplier (+CFG.attackSizeStep per
  // Expanded impact stack); scales bullets, AoEs, and dash-strike reach.
  function attackSizeMult() {
    return 1 + CFG.attackSizeStep * ((G.U && G.U.atkSize) || 0);
  }

  // Turn rate in rad/s for player projectiles: Necromancer's baseline homing
  // plus universal Homing rounds stacks.
  function shotHomingTurn() {
    const sh = WH.shifters.current();
    let turn = sh.homing ? CFG.shifters.necroHomeTurn : 0;
    if (G.U.homing > 0) turn += CFG.upgrades.homingTurnStep * G.U.homing;
    return turn;
  }

  // Knight pulse radius in pixels: base Units radius scaled by attack size.
  function knightRadius() {
    return CFG.shifters.knightAoeRadius * WH.util.unit() * attackSizeMult();
  }

  // General dash-strike reach: 0.6x the current dash distance once the upgrade
  // is owned (or the short legacy reach without it), scaled by universal attack size.
  function dashReach() {
    const reach = (G.U && G.U.dashAtk > 0)
      ? dashDistance() * CFG.dashRangeFrac
      : radius() * CFG.dashLegacyMult;
    return reach * attackSizeMult();
  }

  // Knight attack: circular AoE in front of the aim direction. The blast
  // circle has radius knightRadius() (base CFG.shifters.knightAoeRadius Units)
  // and its center is placed so the player circle only touches its rear edge.
  function knightPulse(P, sh) {
    const S = G.S, unit = WH.util.unit();
    const R = knightRadius();
    const pr = radius();
    const cx = P.x + Math.cos(P.ang) * (R + pr);
    const cy = P.y + Math.sin(P.ang) * (R + pr);
    const dmg = (G.U.dmg || 1) * CFG.shifters.knightDmgMult;
    const kb = CFG.shifters.knightKnockback * unit;
    for (const e of G.entities) {
      if (e.blue || e.hp <= 0) continue;
      const dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy);
      if (d > R + e.r) continue;
      const dl = d || 1;
      WH.entity.hurtRed(e, dmg);
      if (e.hp > 0) WH.entity.knockback(e, dx / dl, dy / dl, kb);
    }
    // Destroy red shots currently inside the blast circle.
    for (const b of G.redShots) {
      if (b.dead) continue;
      if (Math.hypot(b.x - cx, b.y - cy) <= R) {
        b.dead = true;
        WH.fx.explode(b.x, b.y, 4, 6, COL.arrow);
      }
    }
    G.redShots = G.redShots.filter(b => !b.dead);
    WH.fx.ring(cx, cy, R, COL.accent);
    WH.fx.explode(cx, cy, 16, 11, COL.arrow);
  }

  function dashDistance() {
    return G.S * CFG.dashLen * G.U.dash;
  }

  function regenInterval() {
    const stacks = Math.max(1, G.U.regen || 1);
    return Math.max(CFG.regenMin, CFG.regenEvery * Math.pow(CFG.regenStep, stacks - 1));
  }

  // Seconds to regenerate one full dash charge; Quick dash reduces this.
  function staminaRechargeTime() {
    return Math.max(0.001, CFG.dashCooldown * ((G.U && G.U.cd) || 1));
  }

  // Current stamina as a 0..1 fraction of the Shifter's dash capacity.
  function staminaFraction() {
    const P = G.P;
    if (!P || !P.staminaMax) return 0;
    return Math.max(0, Math.min(1, P.stamina / P.staminaMax));
  }

  // Normal player outline is binary, never gray: white while at least one
  // full dash charge is available, dark otherwise.
  function outlineColor() {
    const P = G.P;
    return P && P.stamina >= 1 - 1e-9 ? '#fff' : COL.dark;
  }

  // Continuous blue drifting particles; faster during a dash strike, and
  // scaled by stamina so they vanish at empty and return as stamina refills.
  function emitParticles(dt, dashAtk, glow) {
    const P = G.P, S = G.S;
    P.pEmit += dt * (dashAtk ? 60 : 12 * glow);
    while (P.pEmit >= 1) {
      P.pEmit -= 1;
      const a = Math.random() * TAU, rr = radius() * rand(0.7, 1.15);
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

    P.stamina = Math.min(P.staminaMax, P.stamina + dt / staminaRechargeTime());
    P.inv = Math.max(0, P.inv - dt);
    G.dashBuf = Math.max(0, G.dashBuf - dt);
    if (G.dashBuf > 0 && P.stamina >= 1 - 1e-9 && P.dashT <= 0) {
      P.stamina = Math.max(0, P.stamina - 1);
      P.dashT = CFG.dashTime; G.dashBuf = 0;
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
      const shMul = WH.shifters.current().speedMult || 1;
      const sp = S * CFG.walk * (P.on ? G.U.speed : CFG.slowMult) * shMul;
      P.x += ux * sp * dt; P.y += uy * sp * dt;
      if (!P.on) G.stranded += dt;
    }
    // Queued knockback (e.g. crawler contact) moves a fixed total distance.
    if (P.kbx || P.kby) {
      const f = Math.min(1, dt * CFG.playerKbRate);
      const mx = P.kbx * f, my = P.kby * f;
      P.x += mx; P.y += my; P.kbx -= mx; P.kby -= my;
      if (Math.hypot(P.kbx, P.kby) < 0.001) { P.kbx = 0; P.kby = 0; }
    }
    const pr = radius();
    P.x = Math.max(pr, Math.min(G.W - pr, P.x));
    P.y = Math.max(pr, Math.min(G.H - pr, P.y));

    // aim + spread auto-fire at the mouse
    const ax = mouse.x - P.x, ay = mouse.y - P.y;
    if (Math.hypot(ax, ay) > 1) P.ang = Math.atan2(ay, ax);
    P.fire -= dt;
    if (P.fire <= 0) {
      const sh = WH.shifters.current();
      const fireMult = ((sh.fireIntervalMult || 1) / (sh.fireRateMult || 1)) /
        (P.haste ? CFG.hasteSpeedMult : 1);
      P.fire = (CFG.fireEvery / G.U.fire) * fireMult;
      if (sh.attack === 'pulse') {
        knightPulse(P, sh);
      } else {
        const spreadDeg = sh.id === 'necromancer' ? CFG.shifters.necroSpreadDeg : CFG.spreadDeg;
        const spread = spreadDeg * Math.PI / 180;
        const baseA = P.ang + (Math.random() - 0.5) * spread;
        let heavy = false;
        if (sh.id === 'gunner') {
          P.shotN = (P.shotN || 0) + 1;
          heavy = P.shotN % CFG.shifters.gunnerHeavyEvery === 0;
        }
        const extra = Math.max(0, (G.U.multiShot || 0) | 0);
        const fanStep = CFG.upgrades.multishotSpreadDeg * Math.PI / 180;
        const turnRate = shotHomingTurn();
        for (let i = 0; i <= extra; i++) {
          const fan = extra > 0 ? (i - extra / 2) * fanStep : 0;
          const a = baseA + fan;
          const isHeavy = heavy && i === 0;
          WH.projectiles.spawnPlayerShot(P.x, P.y, Math.cos(a), Math.sin(a), a, {
            scale: (isHeavy ? 1.6 : 1) * attackSizeMult(),
            homing: !!sh.homing || turnRate > 0,
            turnRate,
            heavy: isHeavy,
            life: sh.id === 'necromancer' ? CFG.shifters.necroShotLife : null
          });
        }
      }
    }

    // regeneration: heal 2 HP on a timer; extra stacks shorten the interval
    if (G.U.regen > 0) {
      P.regenT -= dt;
      if (P.regenT <= 0) {
        P.regenT = regenInterval();
        if (P.hp < P.maxHp) {
          P.hp = Math.min(P.maxHp, P.hp + (CFG.regenHeal || 2));
          WH.fx.plusBurst(P.x, P.y, COL.arrow);
        }
      }
    }

    emitParticles(dt, P.dashActive && G.U.dashAtk > 0, staminaFraction());
  }

  // Queue a knockback displacement away from (sx, sy) totalling dist.
  function knockback(sx, sy, dist) {
    const P = G.P;
    if (!P || !dist) return;
    let dx = P.x - sx, dy = P.y - sy, d = Math.hypot(dx, dy);
    if (d < 0.0001) { dx = -P.fx; dy = -P.fy; d = Math.hypot(dx, dy) || 1; }
    P.kbx += dx / d * dist; P.kby += dy / d * dist;
  }

  // Returns true when the hit was processed (even if a shield absorbed it),
  // false when it was ignored (dash/invulnerability/non-play).
  function hurt(kind, attacker) {
    const P = G.P;
    // Dashing dodges every attack (contact, dasher, bullets and beams).
    if (P.inv > 0 || P.dashActive || P.dashT > 0 || G.mode !== 'play') return false;
    // The shield protects from one instance of any damage source, is consumed
    // only when an attack reaches the player hitbox, and knocks a close-range
    // attacker back by the shield radius when it breaks.
    if (P.shield) {
      P.shield = false;
      WH.fx.explode(P.x, P.y, 16, 12, COL.help);
      if (attacker && attacker.hp > 0 && !attacker.blue) {
        const sr = radius() * CFG.shieldRadiusMult;
        const dx = attacker.x - P.x, dy = attacker.y - P.y;
        const dl = Math.hypot(dx, dy) || 1;
        if (kind === 'contact' || dl <= sr) {
          WH.entity.knockback(attacker, dx / dl, dy / dl, sr);
        }
      }
      return true;
    }
    P.hp--; P.inv = CFG.invuln; G.shake = 0.3;
    if (P.hp <= 0) {
      P.hp = 0;
      G.mode = 'over';
      G.deathT = 0;
      G.shake = 0;
      G.keys = {};
      WH.hud.setHint();
    }
    return true;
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

  // Commander UI: solid darker-blue circle (player color) marking the heal aura radius.
  function drawCommanderAura(x, y) {
    const S = G.S;
    const R = CFG.shifters.commanderAuraRadius * WH.util.unit();
    ctx.save();
    ctx.strokeStyle = COL.arrow; ctx.lineWidth = Math.max(2, S * 0.12);
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  // Knight UI: dashed circular reticle showing the aim-forward pulse blast.
  function drawKnightReticle(P, pr) {
    const S = G.S;
    const R = knightRadius();
    const cx = P.x + Math.cos(P.ang) * (R + pr);
    const cy = P.y + Math.sin(P.ang) * (R + pr);
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = COL.accent; ctx.lineWidth = Math.max(1.5, S * 0.07);
    ctx.setLineDash([S * 0.32, S * 0.22]);
    ctx.lineDashOffset = -G.t * S * 1.5;
    ctx.shadowColor = COL.accent; ctx.shadowBlur = S * 0.45;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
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
    const P = G.P, S = G.S, pr = radius();
    const dashAtk = P.dashActive && G.U.dashAtk > 0;
    const glow = staminaFraction();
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

    // weak blue radial-gradient glow halo; scales with current stamina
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

    // circle body: blue fill + binary stamina-dependent outline (white while
    // a full dash charge is available, dark otherwise; never gray).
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
      ctx.strokeStyle = outlineColor(); ctx.stroke();
    }
    ctx.restore();

    const sh = WH.shifters.current();
    if (sh.id === 'commander') drawCommanderAura(P.x, P.y);
    if (sh.attack === 'pulse') drawKnightReticle(P, pr);
    if (P.shield) drawShield(P.x, P.y, pr);
    drawPointer(P.x, P.y, P.ang, pr);
  }

  WH.player = { reset, update, hurt, knockback, draw, dashDistance, dashReach, regenInterval, knightRadius, sizeMult, radius, attackSizeMult, shotHomingTurn, staminaFraction, staminaRechargeTime, outlineColor };
})();
