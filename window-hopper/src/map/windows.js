/* windows.js — owns the window/platform model: creation, size + uniform
 * placement (slightly clustered, <= half-width overlap, low-HP adjacency),
 * spawn timer + immediate refill to the normal window cap (red windows are
 * extra and never consume the cap), helpful teal windows rolled from the
 * current Shifter's pool (default heal/bonusTokens; consumed helpers revert to
 * gray), character window abilities spawned as extra helpful windows on their
 * own cooldown, tele -> live -> blink -> dead lifecycle, blink safety rule, red-window rune telegraphs,
 * platform support check (player counts as supported/inside when any part of
 * its hitbox circle overlaps a live/blink window rect, not just its center)
 * and window drawing.
 * Reads: WH.G { wins, pending, entities, t, lastBlink, spawnT, P, W, H, S },
 *        WH.CFG, WH.util, WH.COL, WH.dom.ctx, WH.difficulty, WH.player.dashDistance,
 *        WH.spawner.pickType, WH.fx.plusBurst/explode, WH.entity.makeEntity.
 * Exposes: WH.windows { make, randSize, place, spawnWindow, updateSpawnTimer,
 *          updateAbility, abilityCooldown, spawnAbilityWindow, updateHelpful,
 *          update, canBlink, supported, draw }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, lerp, TAU, mix, rectGap, overlapFrac } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;
  const HELP_LABELS = {
    heal: 'Heal', bonusTokens: 'Bonus Tokens', extraDash: 'Extra Dash',
    shield: 'Shield', haste: 'Haste', freeze: 'Freeze Trap', reinforce: 'Reinforcements'
  };

  // Effective helper weight from CFG.helperWeights (default 1).
  function helpWeight(h) {
    const weights = CFG.helperWeights || {};
    return weights[h] == null ? 1 : weights[h];
  }

  // Roll a helpful-window type from the current Shifter's pool using effective weights.
  function rollHelp(red) {
    if (red || Math.random() >= CFG.helpfulChance) return null;
    const pool = (WH.shifters && WH.shifters.current().helpers) || ['heal', 'bonusTokens'];
    let total = 0;
    for (const h of pool) total += helpWeight(h);
    let r = Math.random() * total;
    for (const h of pool) {
      r -= helpWeight(h);
      if (r < 0) return h;
    }
    return pool[pool.length - 1];
  }

  function make(x, y, w, h, phase, teleDur, liveDur, red, helpOverride) {
    const help = red ? null : (helpOverride !== undefined ? helpOverride : rollHelp(false));
    return {
      x, y, w, h, phase, age: 0, teleDur, liveDur, blinkDur: CFG.blink,
      red: !!red, redOrigin: !!red, help, used: false, fade: 0
    };
  }

  function normalCount() {
    let n = 0;
    for (const w of G.wins) if (!w.redOrigin && !w.abilityWindow) n++;
    return n;
  }

  function randSize() {
    const m = Math.min(G.W, G.H);
    if (Math.random() < 0.3) { const s = rand(0.2, 0.34) * m; return [s, s]; }
    return [rand(0.18, 0.42) * G.W, rand(0.18, 0.42) * G.H];
  }

  // Share of the narrower window's width that two overlapping windows may cover.
  function overlapWidthFrac(a, b) {
    const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return ox > 0 && oy > 0 ? ox / Math.min(a.w, b.w) : 0;
  }

  // Sample up to 2 rounds of 120 uniform candidates; stay within reach of a
  // live window, never exceed the overlap limits (ovLimit area /
  // CFG.overlapWidthMax width), then prefer windows that sit somewhat close to
  // the nearest existing window without biasing placement toward the map
  // center. At low player health, strongly prefer spawning next to an existing
  // window.
  function place(ovLimit) {
    const wins = G.wins;
    const stable = wins.filter(w => w.phase === 'live' && w.liveDur - w.age > 1);
    const pool = stable.length ? stable : wins.filter(w => w.phase === 'live');
    const low = !!(G.P && G.P.hp > 0 && G.P.hp / G.P.maxHp <= 0.5);
    const clusterW = low ? 2.0 : 0.85, noise = low ? 0.14 : 0.28;
    for (let pass = 0; pass < 2; pass++) {
      const good = [];
      for (let i = 0; i < 120; i++) {
        const [w, h] = randSize();
        const c = { x: rand(0, G.W - w), y: rand(0, G.H - h), w, h };
        if (pool.length && !pool.some(q => rectGap(c, q) <= WH.player.dashDistance() * CFG.reachFrac)) continue;
        if (wins.some(q => overlapFrac(c, q) > ovLimit || overlapWidthFrac(c, q) > CFG.overlapWidthMax)) continue;
        let nearest = Infinity;
        for (const q of wins) { const gap = rectGap(c, q); if (gap < nearest) nearest = gap; }
        const clusterD = isFinite(nearest) ? Math.min(1, nearest / (G.S * 8)) : 1;
        const score = clusterW * clusterD + Math.random() * noise;
        good.push({ c, score });
      }
      if (good.length) {
        good.sort((a, b) => a.score - b.score);
        return good[0].c;
      }
    }
    return null;
  }

  function addWindow(c, red, k) {
    let life = lerp(rand(CFG.liveStart[0], CFG.liveStart[1]), rand(CFG.liveEnd[0], CFG.liveEnd[1]), k);
    life *= CFG.newLifeMult * G.U.life;                         // non-starting windows live 30% longer
    const win = make(c.x, c.y, c.w, c.h, 'tele', lerp(CFG.teleStart, CFG.teleEnd, k), life, red);
    win.blinkDur = lerp(CFG.blink, CFG.blinkEnd, k);
    G.wins.push(win);
    if (red) {
      // Red entities are outlined inside the window while it telegraphs, then drop in when it goes live.
      let n = Math.round(lerp(CFG.redSpawnStart, CFG.redSpawnEnd, k) + rand(-0.5, 0.5));
      n = Math.max(1, Math.min(n, WH.difficulty.redRoom()));
      const r = G.S * CFG.entityScale, barH = Math.max(8, G.S * 0.45);
      for (let i = 0; i < n; i++) {
        G.pending.push({
          type: WH.spawner.pickType(), t: 0, dur: win.teleDur,
          x: rand(win.x + r * 1.5, Math.max(win.x + r * 1.5, win.x + win.w - r * 1.5)),
          y: rand(win.y + barH + r * 1.3, Math.max(win.y + barH + r * 1.3, win.y + win.h - r * 1.5))
        });
      }
    }
    return win;
  }

  function spawnWindow() {
    const k = WH.difficulty.ramp();
    // Only normal windows count toward the cap; red windows are extra and
    // never block or consume a normal slot.
    if (normalCount() >= WH.difficulty.target()) return false;
    const c = place(CFG.overlapMax);
    if (!c) return false;
    addWindow(c, false, k);
    if (G.t > CFG.redAfter && WH.difficulty.redRoom() >= 1 &&
        Math.random() < lerp(CFG.redStart, CFG.redEnd, k)) {
      const rc = place(CFG.overlapMax);
      if (rc) addWindow(rc, true, k);
    }
    return true;
  }

  // Keep the map at the normal window cap: any deficit (normal window expired
  // or target rose) is refilled immediately instead of waiting for the next
  // spawn tick; the faster spawn timer still drives regular attempts. Red
  // windows spawn as extras alongside refills and are never counted.
  function updateSpawnTimer(dt, k) {
    G.spawnT -= dt;
    if (G.spawnT <= 0) {
      G.spawnT = rand(lerp(CFG.spawnStart[0], CFG.spawnEnd[0], k), lerp(CFG.spawnStart[1], CFG.spawnEnd[1], k));
      spawnWindow();                                           // no-op when already at the cap
    }
    const target = WH.difficulty.target();
    for (let i = 0; i < 3 && normalCount() < target; i++) {
      if (!spawnWindow()) break;
    }
  }

  // Character window abilities: each Shifter's special helpful window is no
  // longer rolled randomly; instead it appears as a new extra helpful window
  // on its own cooldown. Entering it triggers the same effect as before.
  function abilityCooldown() {
    const sh = WH.shifters.current();
    if (!sh.ability) return 0;
    let base = (CFG.abilityCooldowns && CFG.abilityCooldowns[sh.ability]) || 0;
    if (sh.ability === 'extraDash') {
      const step = CFG.shifters.speedrunnerAbilityCdStep || 0;
      base *= Math.max(0.25, 1 - step * ((G.U && G.U.momentum) || 0));
    }
    return base;
  }

  function spawnAbilityWindow() {
    const ability = WH.shifters.current().ability;
    if (!ability) return false;
    const c = place(CFG.overlapMax);
    if (!c) return false;
    const life = (CFG.abilityWindowLife || 10) * ((G.U && G.U.life) || 1);
    const win = make(c.x, c.y, c.w, c.h, 'tele', CFG.teleStart, life, false, ability);
    win.abilityWindow = true;
    G.wins.push(win);
    return true;
  }

  function updateAbility(dt) {
    if (!WH.shifters.current().ability) return;
    G.abilityT = Math.max(0, (G.abilityT || 0) - dt);
    if (G.abilityT > 0) return;
    if (spawnAbilityWindow()) G.abilityT = abilityCooldown();
    else G.abilityT = 0.25;                                    // placement failed: retry shortly
  }

  // A window may start blinking only if at least 2 other windows are live and
  // the stagger interval since the last blink start has elapsed.
  function canBlink(w) {
    const others = G.wins.filter(o => o !== w && o.phase === 'live').length;
    return others >= CFG.minAlive && G.t - G.lastBlink >= lerp(CFG.blinkStagger, CFG.blinkStaggerEnd, WH.difficulty.ramp());
  }

  function pointInWin(x, y, w) {
    return x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h;
  }

  // Circle-vs-rect overlap: the player counts as touching/standing on a window
  // when any part of their hitbox circle overlaps the window rect (so narrow
  // cracks between overlapping windows do not drop support mid-step).
  function circleTouchesWin(x, y, r, w) {
    const nx = Math.max(w.x, Math.min(x, w.x + w.w));
    const ny = Math.max(w.y, Math.min(y, w.y + w.h));
    const dx = x - nx, dy = y - ny;
    return dx * dx + dy * dy <= r * r;
  }

  function playerTouchesWin(w) {
    const P = G.P;
    return circleTouchesWin(P.x, P.y, WH.player.radius(), w);
  }

  function supported() {
    return G.wins.some(w => (w.phase === 'live' || w.phase === 'blink') && playerTouchesWin(w));
  }

  // Apply helpful-window effects for the current frame. Every helper arms once
  // on first entry and consumes the window, reverting it to normal gray:
  // Heal (+2 HP and, for Commander, heals blue reinforcements in the rect),
  // Bonus Tokens, Extra Dash (cooldown -> 0), Haste (+35% attack speed for 3s),
  // and Reinforcements (Commander spawns 2-3 + count-upgrade blue crawlers at
  // 75% base stats). Legacy Shield/Freeze branches remain unreachable.
  // Commander reinforcement types by upgrade tier: shooters are always the
  // most common improved type, followed by dashers, strafers, and beamers
  // (rarest). Tier 0 is crawlers only.
  function commanderTypeWeights(tier) {
    const t = Math.max(0, tier || 0);
    if (t === 0) return { crawler: 1 };
    return {
      crawler: Math.max(0.1, 0.35 - 0.05 * t),
      shooter: 0.45 + 0.10 * t,
      dasher: 0.12 + 0.05 * t,
      strafer: 0.06 + 0.04 * t,
      beamer: 0.02 + 0.025 * t
    };
  }

  function pickCommanderType() {
    const weights = commanderTypeWeights(G.U.allyTier || 0), types = Object.keys(weights);
    let total = 0;
    for (const k of types) total += weights[k];
    let r = Math.random() * total;
    for (const k of types) { r -= weights[k]; if (r < 0) return k; }
    return 'crawler';
  }

  function spawnReinforcements(w) {
    const S = G.S, r = S * CFG.entityScale, pad = r * 1.3;
    const barH = Math.max(8, S * 0.45);
    const x0 = w.x + Math.min(pad, w.w / 2), x1 = w.x + w.w - Math.min(pad, w.w / 2);
    const y0 = w.y + Math.min(barH + pad, w.h / 2), y1 = w.y + w.h - Math.min(pad, w.h / 2);
    const extra = CFG.shifters.commanderCountStep * (G.U.allyCount || 0);
    const n = CFG.reinforceMin + ((Math.random() * (CFG.reinforceMax - CFG.reinforceMin + 1)) | 0) + extra;
    for (let i = 0; i < n; i++) {
      const type = pickCommanderType();
      const x = x1 > x0 ? rand(x0, x1) : w.x + w.w / 2;
      const y = y1 > y0 ? rand(y0, y1) : w.y + w.h / 2;
      const e = WH.entity.makeEntity(type, x, y, true, {
        hpMult: CFG.reinforceHpMult, dmgMult: CFG.reinforceDmgMult,
        summoned: true, commanderAlly: true
      });
      G.entities.push(e);
    }
    WH.fx.explode(w.x + w.w / 2, w.y + w.h / 2, 18, 10, COL.arrow);
  }

  function updateHelpful(dt) {
    const P = G.P;
    if (!P) return;
    P.hasteT = Math.max(0, (P.hasteT || 0) - dt);
    P.haste = P.hasteT > 0;
    for (const w of G.wins) {
      if (!w.help || w.phase === 'tele' || w.phase === 'dead') continue;
      if (!playerTouchesWin(w) || w.used) continue;
      w.used = true;
      const help = w.help;
      w.help = null;                                           // consumed -> normal gray window
      if (help === 'heal') {
        const before = P.hp;
        P.hp = Math.min(P.maxHp, P.hp + CFG.helpHeal);
        if (P.hp > before) WH.fx.plusBurst(P.x, P.y, COL.arrow);
        // Commander's Heal window heals all blue reinforcements inside the rect at entry.
        if (WH.shifters.is('commander')) {
          for (const e of G.entities) {
            if (e.blue && e.hp > 0 && pointInWin(e.x, e.y, w)) WH.entity.healBlue(e, CFG.helpHeal);
          }
        }
      } else if (help === 'bonusTokens') {
        WH.tokens.grant(CFG.helpTokens);
      } else if (help === 'extraDash') {
        P.stamina = P.staminaMax;
        WH.fx.explode(P.x, P.y, 12, 8, COL.arrow);
      } else if (help === 'shield') {
        if (!P.shield) P.shield = true;                        // legacy unreachable helper
      } else if (help === 'haste') {
        P.hasteT = CFG.hasteDuration;
        P.haste = true;
      } else if (help === 'freeze') {
        for (const e of G.entities) {
          if (!e.blue && pointInWin(e.x, e.y, w)) {
            e.freezeT = Math.max(e.freezeT || 0, CFG.freezeDuration);
          }
        }
      } else if (help === 'reinforce') {
        spawnReinforcements(w);
      }
    }
  }

  // Advance ages, fades and phase transitions; cull dead windows.
  function update(dt) {
    for (const w of G.wins) {
      w.age += dt;
      if (w.fade > 0) w.fade = Math.max(0, w.fade - dt);
      if (w.phase === 'tele' && w.age >= w.teleDur) {
        w.phase = 'live'; w.age = 0;
        if (w.red) { w.red = false; w.fade = CFG.redFade; }      // red entities drop in, then the window turns normal (still redOrigin)
      }
      else if (w.phase === 'live' && w.age >= w.liveDur && canBlink(w)) { w.phase = 'blink'; w.age = 0; G.lastBlink = G.t; }
      else if (w.phase === 'blink' && w.age >= w.blinkDur) { w.phase = 'dead'; }
    }
    G.wins = G.wins.filter(w => w.phase !== 'dead');
  }

  function drawHelpLabel(w) {
    if (!w.help) return;
    const label = HELP_LABELS[w.help] || w.help;
    const barH = Math.max(8, G.S * 0.45);
    const fs = Math.max(10, Math.min(w.w * 0.13, w.h * 0.17));
    ctx.save();
    ctx.font = '700 ' + fs + 'px "Space Grotesk", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (w.phase === 'tele') {
      ctx.globalAlpha *= 0.55 + 0.45 * Math.min(1, w.age / w.teleDur);
      ctx.fillStyle = COL.help;
    } else {
      ctx.fillStyle = '#062022';
    }
    ctx.fillText(label, w.x + w.w / 2, w.y + barH + (w.h - barH) / 2, Math.max(8, w.w - 8));
    ctx.restore();
  }

  function draw(w) {
    const S = G.S;
    if (w.phase === 'tele') {
      const p = w.age / w.teleDur;
      ctx.save();
      ctx.globalAlpha = 0.4 + 0.6 * p;
      ctx.strokeStyle = w.help ? COL.help : (w.red ? COL.red : COL.tele); ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]); ctx.lineDashOffset = -G.t * 24;
      ctx.strokeRect(w.x + 1, w.y + 1, w.w - 2, w.h - 2);
      drawHelpLabel(w);
      ctx.restore();
      return;
    }
    const flash = w.phase === 'blink' && Math.floor(w.age * CFG.blinkHz * 2) % 2 === 0;
    const pop = w.phase === 'live' ? Math.min(1, w.age / 0.12) : 1;
    const barH = Math.max(8, S * 0.45);
    ctx.save();
    ctx.globalAlpha = pop;
    const helpful = !!w.help;
    const rk = helpful ? 0 : (w.red ? 1 : w.fade / CFG.redFade); // red while spawning, then fades to normal
    const edgeCol = helpful ? COL.helpEdge : mix(COL.edge, COL.redge, rk);
    ctx.fillStyle = flash ? COL.flash : (helpful ? COL.help : mix(COL.win, COL.rwin, rk));
    ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = flash ? COL.flash : (helpful ? COL.helpBar : mix(COL.bar, COL.rbar, rk));
    ctx.fillRect(w.x, w.y, w.w, barH);
    ctx.fillStyle = edgeCol;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(w.x + 9 + i * 9, w.y + barH / 2, 2, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = edgeCol; ctx.lineWidth = 1;
    ctx.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);
    if (w.phase === 'live') {                                    // dark-gray loading ring: full -> empty
      const frac = Math.max(0, Math.min(1, 1 - w.age / w.liveDur));
      if (frac > 0) {
        const lr = Math.max(5, Math.min(S * 0.38, w.w * 0.12, w.h * 0.12));
        const pad = Math.max(4, S * 0.22);
        const cx = w.x + w.w - lr - pad;
        const cy = w.y + Math.max(barH, pad) + lr + pad * 0.5;
        ctx.save();
        ctx.strokeStyle = helpful ? COL.helpEdge : COL.load; ctx.lineWidth = Math.max(2.5, S * 0.17);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, lr, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
        ctx.stroke();
        ctx.restore();
      }
    }
    if (helpful) drawHelpLabel(w);
    ctx.restore();
  }

  WH.windows = { make, randSize, place, spawnWindow, updateSpawnTimer, updateAbility, abilityCooldown, spawnAbilityWindow, updateHelpful, update, canBlink, supported, draw };
})();
