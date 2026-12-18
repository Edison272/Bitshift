/* windows.js — owns the window/platform model: creation, size + uniform
 * placement (slightly clustered, <= half-width overlap, low-HP adjacency),
 * spawn timer + immediate refill to the normal window cap (red enemy windows
 * are extra and never consume the cap), helpful teal windows (heal/shield/
 * haste/freeze trap), tele -> live -> blink -> dead lifecycle, blink safety
 * rule, red-window enemy telegraphs, platform support check and window drawing.
 * Reads: WH.G { wins, pending, enemies, t, lastBlink, spawnT, P, W, H, S },
 *        WH.CFG, WH.util, WH.COL, WH.dom.ctx, WH.difficulty, WH.player.dashDistance,
 *        WH.spawner.pickType, WH.fx.plusBurst.
 * Exposes: WH.windows { make, randSize, place, spawnWindow, updateSpawnTimer,
 *          updateHelpful, update, canBlink, supported, draw }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const { rand, lerp, TAU, mix, rectGap, overlapFrac } = WH.util;
  const ctx = WH.dom.ctx;
  const COL = WH.COL;
  const HELP_TYPES = ['heal', 'shield', 'haste', 'freeze'];
  const HELP_LABELS = { heal: 'Heal', shield: 'Shield', haste: 'Haste', freeze: 'Freeze Trap' };

  function rollHelp(red) {
    if (red || Math.random() >= CFG.helpfulChance) return null;
    return HELP_TYPES[(Math.random() * HELP_TYPES.length) | 0];
  }

  function make(x, y, w, h, phase, teleDur, liveDur, red, helpOverride) {
    const help = red ? null : (helpOverride !== undefined ? helpOverride : rollHelp(false));
    return {
      x, y, w, h, phase, age: 0, teleDur, liveDur, blinkDur: CFG.blink,
      red: !!red, enemy: !!red, help, used: false, fade: 0
    };
  }

  function normalCount() {
    let n = 0;
    for (const w of G.wins) if (!w.enemy) n++;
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
      // enemies are outlined inside the window while it telegraphs, and drop in when it goes live
      let n = Math.round(lerp(CFG.redEnemiesStart, CFG.redEnemiesEnd, k) + rand(-0.5, 0.5));
      n = Math.max(1, Math.min(n, WH.difficulty.enemyRoom()));
      const r = G.S * CFG.enemyScale, barH = Math.max(8, G.S * 0.45);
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
    if (G.t > CFG.redAfter && WH.difficulty.enemyRoom() >= 1 &&
        Math.random() < lerp(CFG.redStart, CFG.redEnd, k)) {
      const rc = place(CFG.overlapMax);
      if (rc) addWindow(rc, true, k);
    }
    return true;
  }

  // Keep the map at the normal window cap: any deficit (normal window expired
  // or target rose) is refilled immediately instead of waiting for the next
  // spawn tick; the faster spawn timer still drives regular attempts. Red
  // enemy windows spawn as extras alongside refills and are never counted.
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

  // A window may start blinking only if at least 2 other windows are live and
  // the stagger interval since the last blink start has elapsed.
  function canBlink(w) {
    const others = G.wins.filter(o => o !== w && o.phase === 'live').length;
    return others >= CFG.minAlive && G.t - G.lastBlink >= lerp(CFG.blinkStagger, CFG.blinkStaggerEnd, WH.difficulty.ramp());
  }

  function pointInWin(x, y, w) {
    return x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h;
  }

  function supported() {
    const P = G.P;
    return G.wins.some(w => (w.phase === 'live' || w.phase === 'blink') && pointInWin(P.x, P.y, w));
  }

  // Apply helpful-window effects for the current frame. All buffs arm once on
  // first entry: Heal/Shield trigger immediately, Freeze queues a trap, and
  // Haste stays active for the rest of that window's lifetime (live + blink)
  // even if the player steps off it. An activated freeze trap remains queued
  // even if its window expires, then freezes every enemy inside its rect when
  // the delay elapses for freezeDuration seconds.
  function updateHelpful(dt) {
    const P = G.P;
    if (!P) return;
    P.haste = false;
    for (let i = G.traps.length - 1; i >= 0; i--) {
      const t = G.traps[i];
      t.t -= dt;
      if (t.t <= 0) {
        G.traps.splice(i, 1);
        for (const e of G.enemies) {
          if (pointInWin(e.x, e.y, t)) e.freezeT = Math.max(e.freezeT || 0, CFG.freezeDuration);
        }
      }
    }
    for (const w of G.wins) {
      if (!w.help || w.phase === 'tele' || w.phase === 'dead') continue;
      const inside = pointInWin(P.x, P.y, w);
      if (w.help === 'haste') {
        if (inside) w.used = true;                             // arm on first entry
        if (w.used) P.haste = true;                            // lasts for the window's lifetime
        continue;
      }
      if (!inside || w.used) continue;
      w.used = true;
      if (w.help === 'heal') {
        const before = P.hp;
        P.hp = Math.min(P.maxHp, P.hp + CFG.helpHeal);
        if (P.hp > before) WH.fx.plusBurst(P.x, P.y);
      } else if (w.help === 'shield') {
        if (!P.shield) P.shield = true;                        // shields cannot stack
      } else if (w.help === 'freeze') {
        G.traps.push({ x: w.x, y: w.y, w: w.w, h: w.h, t: CFG.freezeDelay });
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
        if (w.red) { w.red = false; w.fade = CFG.redFade; }      // enemies drop in, then the window turns normal (still an enemy window)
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

  WH.windows = { make, randSize, place, spawnWindow, updateSpawnTimer, updateHelpful, update, canBlink, supported, draw };
})();
