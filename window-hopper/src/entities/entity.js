/* entity.js — owns the character type registry WH.entityTypes and all shared
 * entity mechanics usable by either faction (red or blue): makeEntity,
 * per-entity update frame (red targets the nearest blue entity = player or
 * blue unit; blue targets the nearest red entity; general dash reach scaled
 * by player radius), separation, knockback
 * helper, blue-unit damage, pending-outline helper, spawn-in draw wrapper,
 * hit/kill handling and dispatch to type files.
 * Reads: WH.G { entities, pending, P, W, H, S, t, kills, U }, WH.CFG, WH.util,
 *        WH.COL, WH.dom.ctx, WH.difficulty, WH.fx, WH.tokens, WH.player.
 * Exposes: WH.entityTypes (filled by crawler.js/shooter.js/strafer.js/gunner.js/dasher.js/beamer.js),
 *          WH.entity { makeEntity, updateEntity, separateEntities, drawEntity,
 *                      drawPending, drawPendingOutline, drawShape, killEntity,
 *                      knockback, nearestRed, nearestBlue, hurtBlue, hurtRed,
 *                      healBlue, commanderAura, pal, healthSat }.
 */
(function () {
  'use strict';
  const WH = window.WH = window.WH || {};
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, TAU } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;

  WH.entityTypes = {};

  // Faction flag: `blue` marks a blue entity; otherwise red. Optional opts
  // carries per-instance multipliers (`hpMult`, `dmgMult`, `speedMult`,
  // default 1) and blue summon flags used by Commander Reinforcements (75%
  // base health and damage) and Necromancer raised allies.
  function makeEntity(type, x, y, blue, opts) {
    const def = WH.entityTypes[type];
    const base = def.hp();
    const P = G.P;
    const hpMult = blue && opts && opts.hpMult != null ? opts.hpMult : 1;
    const dmgMult = opts && opts.dmgMult != null ? opts.dmgMult : 1;
    const speedMult = blue && opts && opts.speedMult != null ? opts.speedMult : 1;
    const hp = blue ? base * hpMult : Math.round(base * WH.difficulty.hpScale(WH.difficulty.ramp()));
    return {
      type, x, y, r: G.S * CFG.entityScale * (def.scale || 1), blue: !!blue,
      hp, hpMax: hp, dmgMult, speedMult,
      summoned: !!(blue && opts && opts.summoned),
      commanderAlly: !!(blue && opts && opts.commanderAlly),
      necroAlly: !!(blue && opts && opts.necroAlly),
      age: 0, hit: 0, ang: Math.atan2(P.y - y, P.x - x), gacc: 0,
      strafeT: Math.random(), strafeDir: Math.random() < 0.5 ? -1 : 1, shootT: rand(0.8, 1.4),
      burstLeft: 0, burstT: 0, burstSide: -1,
      state: 'chase', st: 0, dcd: rand(0.8, 1.6), dvx: 0, dvy: 0, turnDur: 0, rt: 0, rdx: 0, rdy: 0,
      aimFrom: 0, aimDelta: 0, shotN: 0,
      slowT: 0, freezeT: 0, kvx: 0, kvy: 0, lastDashHit: 0, atkT: 0, invT: 0, healT: 0,
      target: null
    };
  }

  // Health drives saturation: full HP keeps the full faction colour, 0% HP
  // drops to 15% saturation. Glow stays vivid so telegraphs still read as danger.
  function healthSat(e) {
    const max = e.hpMax == null ? e.hp : e.hpMax;
    const frac = max > 0 ? Math.max(0, Math.min(1, e.hp / max)) : 0;
    return 0.15 + 0.85 * frac;
  }

  function palFor(e) {
    const base = WH.pal(e.blue), k = healthSat(e);
    return {
      body: WH.util.desat(base.body, k),
      edge: WH.util.desat(base.edge, k),
      dark: base.dark, glow: base.glow
    };
  }

  // Heal a blue unit (used by Commander Heal windows and proximity healing).
  function healBlue(e, amount) {
    if (!e || !e.blue || e.hp <= 0) return false;
    const before = e.hp, max = e.hpMax == null ? e.hp : e.hpMax;
    e.hp = Math.min(max, e.hp + amount);
    if (e.hp > before) {
      WH.fx.plusBurst(e.x, e.y, WH.pal(e.blue).body);
      return true;
    }
    return false;
  }

  // Convert a defeated red entity into a decaying blue ally for Necromancer.
  // Raised allies start with 0.75x the base entity's max HP (multiplied by
  // ally-health upgrade stacks).
  function raiseAlly(e) {
    const def = WH.entityTypes[e.type];
    const baseHpMult = CFG.shifters.necroAllyBaseHpMult == null ? 1 : CFG.shifters.necroAllyBaseHpMult;
    const haste = WH.shifters.allyHasteMult();
    const hp = def.hp() * baseHpMult * WH.shifters.allyHpMult();
    e.blue = true;
    e.summoned = true; e.necroAlly = true; e.commanderAlly = false;
    e.hp = hp; e.hpMax = hp;
    e.dmgMult = haste; e.speedMult = haste;
    e.slowT = 0; e.freezeT = 0; e.invT = 0; e.hit = 0; e.healT = 0;
    e.kvx = 0; e.kvy = 0;
    e.lastDashHit = 0; e.atkT = 0; e.target = null;
    e.age = Math.max(e.age, CFG.spawnCooldown);
    e.state = 'chase'; e.st = 0; e.burstLeft = 0; e.burstT = 0;
    e.shootT = rand(0.8, 1.4); e.dcd = rand(0.8, 1.6);
    e.rt = 0; e.aimFrom = 0; e.aimDelta = 0; e.shotN = 0;
    e.beamLen = null; e.beamHit = false; e.beamHits = []; e.impactT = 0;
    WH.fx.explode(e.x, e.y, 12, 10, COL.arrow);
  }

  // Commander passive: heal nearby living blue reinforcements over time.
  function commanderAura(dt) {
    if (!WH.shifters.is('commander') || !G.P) return;
    const S = CFG.shifters;
    const R = S.commanderAuraRadius * WH.util.unit();
    for (const e of G.entities) {
      if (!e.blue || e.hp <= 0 || !e.commanderAlly) continue;
      const max = e.hpMax == null ? e.hp : e.hpMax;
      if (e.hp >= max) continue;
      if (Math.hypot(e.x - G.P.x, e.y - G.P.y) <= R + e.r) {
        const before = e.hp;
        e.hp = Math.min(max, e.hp + S.commanderAuraHeal * dt);
        if (e.hp > before) {
          e.healT = (e.healT || 0) + dt;
          if (e.healT >= 0.5) { e.healT = 0; WH.fx.plusBurst(e.x, e.y, WH.pal(e.blue).body); }
        }
      }
    }
  }

  // Add a decaying knockback impulse whose total displacement is ~dist.
  function knockback(e, ux, uy, dist) {
    if (!e || e.hp <= 0 || e.blue) return;
    const v = dist * CFG.dashKbDecay;
    e.kvx += ux * v; e.kvy += uy * v;
  }

  // Nearest living red entity (target for blue units).
  function nearestRed(self) {
    let best = null, bd = Infinity;
    for (const o of G.entities) {
      if (o === self || o.blue || o.hp <= 0) continue;
      const dd = Math.hypot(o.x - self.x, o.y - self.y);
      if (dd < bd) { bd = dd; best = o; }
    }
    return best;
  }

  // Nearest living blue target (player or blue unit) for a red entity.
  function nearestBlue(self) {
    let best = null, bd = Infinity;
    if (G.P && G.P.hp > 0) { bd = Math.hypot(G.P.x - self.x, G.P.y - self.y); best = G.P; }
    for (const o of G.entities) {
      if (o === self || !o.blue || o.hp <= 0) continue;
      const dd = Math.hypot(o.x - self.x, o.y - self.y);
      if (dd < bd) { bd = dd; best = o; }
    }
    return best;
  }

  // Damage a blue unit; red units never call this on self.
  // Returns true when the target exists and was hit (even while its brief
  // post-hit invulnerability is active, so projectiles are still consumed).
  function hurtBlue(a) {
    if (!a || !a.blue || a.hp <= 0) return false;
    if (a.invT > 0) return true;
    a.hp -= 1; a.hit = 0.07; a.invT = CFG.blueInvuln;
    WH.fx.spill(a.x, a.y, palFor(a).body, 4);
    if (a.hp <= 0) killEntity(a);
    return true;
  }

  // Damage a red entity from any blue-faction source (blue melee/beam or
  // player shots); returns true when damage was applied. `amount` defaults
  // to 1 (incoming damage is passed explicitly for upgrades/multipliers).
  function hurtRed(a, amount) {
    if (!a || a.blue || a.hp <= 0) return false;
    a.hp -= amount == null ? 1 : amount; a.hit = 0.07;
    WH.fx.spill(a.x, a.y, palFor(a).body, 4);
    if (a.hp <= 0) killEntity(a);
    return true;
  }

  function updateEntity(e, dt) {
    if (!e || e.hp <= 0) return;
    const k = WH.difficulty.ramp();
    const P = G.P, S = G.S, blue = !!e.blue;
    e.age += dt;
    e.hit = Math.max(0, e.hit - dt);
    if (e.invT > 0) e.invT = Math.max(0, e.invT - dt);
    if (e.slowT > 0) e.slowT = Math.max(0, e.slowT - dt);
    if (e.freezeT > 0) e.freezeT = Math.max(0, e.freezeT - dt);
    const frozen = !blue && e.freezeT > 0;
    const ready = e.age >= CFG.spawnCooldown;
    const slow = (e.slowT > 0 && G.U.slow > 0)
      ? Math.max(1 - CFG.slowMax, 1 - (CFG.slowBase + CFG.slowPerStack * (G.U.slow - 1)))
      : 1;
    const spd = blue ? (e.speedMult || 1) : WH.difficulty.speedScale(ready, k) * slow * (frozen ? 0 : 1);
    // Necromancer raised allies continuously drain a fraction of max HP based
    // on their current lifetime (base + 0.3s per lifetime upgrade stack).
    if (blue && e.necroAlly) {
      const max = e.hpMax == null ? e.hp : e.hpMax;
      const life = Math.max(0.1, WH.shifters.allyLife());
      e.hp -= (max / life) * dt;
      if (e.hp <= 0) { e.hp = 0; killEntity(e); return; }
    }

    // Red entities target the nearest blue entity (player or blue unit);
    // blue units target the nearest red entity.
    const target = blue ? nearestRed(e) : nearestBlue(e);
    e.target = target;
    const tx = target ? target.x : e.x, ty = target ? target.y : e.y;
    const dx = tx - e.x, dy = ty - e.y, dl = Math.hypot(dx, dy), d = target ? dl : 0;
    const ux = dl > 0.0001 ? dx / dl : 0, uy = dl > 0.0001 ? dy / dl : 0;

    const def = WH.entityTypes[e.type];
    const sx = e.x, sy = e.y;
    def.update(e, dt, { k, ready, spd, ux, uy, d, frozen, target });
    if (frozen) { e.x = sx; e.y = sy; }                      // frozen red entities cannot move at all

    // Knockback impulse from a dashing player / shield burst decays over time.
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

    if (blue) {
      e.touching = false;
      if (e.atkT > 0) e.atkT -= dt;
      if (def.contactHurts && def.contactHurts(e)) {
        if (e.type === 'crawler') {
          // Blue crawlers sweep adjacent red entities, damage on a short
          // cadence, and glow blue (via e.touching) while in contact.
          if (target) for (const o of G.entities) {
            if (o.blue || o.hp <= 0) continue;
            if (Math.hypot(o.x - e.x, o.y - e.y) < e.r + o.r + S * 0.1) {
              e.touching = true;
              if (e.atkT <= 0 && hurtRed(o, e.dmgMult)) e.atkT = CFG.blueCrawlerHitEvery;
              break;
            }
          }
        } else if (target && d < e.r + target.r) {
          // Other blue contact types (e.g. a blue dasher while dashing) hit
          // their nearest red target on contact.
          e.touching = true;
          if (e.atkT <= 0 && hurtRed(target, e.dmgMult)) e.atkT = CFG.blueCrawlerHitEvery;
        }
      }
    } else {
      const tr = target === P ? S * 0.4 * WH.player.sizeMult() : (target ? target.r : S * 0.4);
      const touching = !!target && d < e.r + tr;
      e.touching = ready && touching;
      // Contact damage is opt-in per type (dasher only while dashing; crawler always).
      if (e.touching && def.contactHurts && def.contactHurts(e)) {
        if (target === P) {
          if (WH.player.hurt('contact', e) && def.playerKnockback) {
            WH.player.knockback(e.x, e.y, e.r * def.playerKnockback);
          }
        } else if (target) {
          hurtBlue(target);
        }
      }
    }

    // Merged dash strike/knockback: each dash hits each red entity at most
    // once. Reach is a general property: 0.6x the current dash distance when
    // owned (or the short legacy reach), scaled by attack size.
    if (!blue && P.dashActive && e.hp > 0 && e.lastDashHit !== P.dashN) {
      const pdx = e.x - P.x, pdy = e.y - P.y, pd = Math.hypot(pdx, pdy);
      const dashReach = WH.player.dashReach();
      if (pd < e.r + dashReach) {
        e.lastDashHit = P.dashN;
        const nux = pd > 0.001 ? pdx / pd : P.dx;
        const nuy = pd > 0.001 ? pdy / pd : P.dy;
        if (G.U.dashAtk > 0) {
          const push = CFG.dashKbSpeed * S * G.U.dashAtk;
          e.kvx += nux * push; e.kvy += nuy * push;
          e.hp -= (CFG.dashDmg * G.U.dashAtk) + ((G.U.dmg || 1) - 1);
          e.hit = 0.07;
          WH.fx.spill(e.x, e.y, palFor(e).body, 6);
          if (e.hp <= 0) killEntity(e);
        }
      }
    }
  }

  // Push overlapping entities apart so they do not stack.
  function separateEntities() {
    const entities = G.entities;
    for (let i = 0; i < entities.length; i++) for (let j = i + 1; j < entities.length; j++) {
      const a = entities[i], b = entities[j];
      // Dashers phase through other entities while charging their dash.
      if ((a.type === 'dasher' && a.state === 'charge') ||
          (b.type === 'dasher' && b.state === 'charge')) continue;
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
    pathFn(G.S * CFG.entityScale);
    ctx.stroke();
    ctx.restore();
  }

  function drawPending(p) {
    const def = WH.entityTypes[p.type];
    def.drawPending(p);
  }

  // Shared body paint for hit flash / charged glow; pathFn adds commands after beginPath.
  function drawShape(e, pathFn, charged) {
    const pal = palFor(e);
    ctx.beginPath();
    pathFn(e.r);
    if (charged) {
      ctx.shadowColor = pal.glow; ctx.shadowBlur = G.S * 1.2;
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = pal.glow; ctx.stroke();
    } else {
      ctx.fillStyle = e.hit > 0 ? '#fff' : pal.body; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = pal.edge; ctx.stroke();
    }
  }

  // Spawn-in drop/scale/alpha wrapper; type draw() runs inside the transformed frame.
  function drawEntity(e) {
    const drop = Math.max(0, 1 - e.age / 0.2);
    const sc = 1 + 0.6 * drop;
    const al = Math.min(1, 0.55 + 0.45 * Math.min(1, e.age / CFG.spawnCooldown));
    const def = WH.entityTypes[e.type];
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

  // Death: 24 particles (blue for blue units, red for red), a short
  // radial flash; only red-entity deaths count as kills and drop token pickups.
  // Necromancer converts defeated red entities into decaying blue allies
  // after awarding the kill and dropping tokens.
  function killEntity(e) {
    WH.fx.explode(e.x, e.y, 24, 14, e.blue ? COL.arrow : undefined);
    WH.fx.flash(e.x, e.y, 0.2);
    if (e.blue) return;
    G.kills++;
    WH.tokens.drop(e.x, e.y, e.type);
    if (WH.shifters.is('necromancer')) raiseAlly(e);
  }

  WH.entity = {
    makeEntity, updateEntity, separateEntities, drawEntity, drawPending,
    drawPendingOutline, drawShape, killEntity, knockback, nearestRed, nearestBlue,
    hurtBlue, hurtRed, healBlue, commanderAura, pal: palFor, healthSat
  };
})();
