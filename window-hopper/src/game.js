/* game.js — owns reset(), the per-frame update order, mode handling (select
 * expand/shrink and death pause/spiral collapse, mystery picker pause),
 * dev-tools pause gating, canvas resize/rescaling, the main rAF loop and boot order.
 * Reads: WH.G, WH.CFG, WH.dom, WH.COL, all system/entity modules.
 * Exposes: WH.game { reset, update, draw, resize, select, toSelect, deathPlace,
 * withSpiral } and starts the loop on load.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const dom = WH.dom;
  const ctx = dom.ctx;
  const COL = WH.COL;
  const { rand, shuffle, TAU } = WH.util;

  function reset() {
    G.wins = []; G.ghosts = []; G.entities = []; G.pending = []; G.blueShots = []; G.redShots = []; G.fx = [];
    G.t = 0; G.stranded = 0; G.kills = 0; G.spawnT = 1.5; G.edgeT = 1.5; G.gunnerT = CFG.gunnerEvery; G.lastBlink = -9; G.dashBuf = 0;
    G.upgradeSpawnT = CFG.upgrades && CFG.upgrades.firstDelay != null ? CFG.upgrades.firstDelay : 8;
    G.capHeld = false; G.deathT = 0;
    if (WH.upgrades && WH.upgrades.cancelMystery) WH.upgrades.cancelMystery();
    G.mystery = null;
    G.lvl = 1; G.xp = 0; G.need = CFG.xpFirstLevel; G.shake = 0;
    G.U = { fire: 1, cd: 1, speed: 1, dash: 1, life: 1, dmg: 1, dashAtk: 0, slow: 0, regen: 0, momentum: 0, allyHp: 0, allyHaste: 0, necroLife: 0, allyCount: 0, allyTier: 0, atkSize: 0, multiShot: 0, homing: 0, splash: 0, n: {} };
    const sh = WH.shifters.current();
    G.abilityT = WH.windows.abilityCooldown();                 // first window ability after one full cooldown
    if (sh.startingUpgrades) {
      for (const k of Object.keys(sh.startingUpgrades)) G.U[k] = sh.startingUpgrades[k];
      for (const k of Object.keys(sh.startingUpgrades)) G.U.n[k] = sh.startingUpgrades[k];
    }
    G.dev = { open: false, hidden: false };
    if (WH.devtools) WH.devtools.render();
    WH.player.reset();                                        // reset first so placement sees full health
    const sz = CFG.windowSizeMult == null ? 1 : CFG.windowSizeMult;
    const lm = CFG.windowLifeMult == null ? 1 : CFG.windowLifeMult;
    const cw = G.W / 3 * sz, ch = G.H / 3 * sz;
    G.wins.push(WH.windows.make(G.W / 2 - cw / 2, G.H / 2 - ch / 2, cw, ch, 'live', 0, 9 * lm));
    const lives = shuffle(Array.from({ length: CFG.startWindows - 1 }, (_, i) => (4 + i * 0.7 + rand(0, 0.5)) * lm));
    for (let i = 0; i < CFG.startWindows - 1; i++) {
      const c = WH.windows.place(CFG.overlapMax);
      if (!c) break;
      G.wins.push(WH.windows.make(c.x, c.y, c.w, c.h, 'live', 0, lives[i]));
    }
  }

  // Fixed order: time, window lifecycle, window refill/spawn timers (normal,
  // download upgrades, character ability), player movement/fire, upgrade
  // downloads, red spawn timers, pending -> red entities, entity updates,
  // separation, blue shots/collisions, red shots, fx.
  function update(dt) {
    G.t += dt;
    const k = WH.difficulty.ramp();
    WH.difficulty.updateCap();
    WH.windows.update(dt);
    WH.windows.updateSpawnTimer(dt, k);
    WH.windows.updateUpgradeSpawnTimer(dt);
    WH.windows.updateAbility(dt);
    WH.player.update(dt);
    if (G.mode === 'over') return;
    WH.upgrades.update(dt);
    if (WH.upgrades.isPicking()) return;                     // mystery picker freezes the rest of the frame
    WH.spawner.update(dt, k);
    for (const e of G.entities) {
      WH.entity.updateEntity(e, dt);
      if (G.mode === 'over') return;
    }
    WH.entity.commanderAura(dt);
    WH.entity.separateEntities();
    WH.projectiles.updateBlueShots(dt);
    if (G.mode === 'over') return;
    WH.projectiles.updateRedShots(dt);
    if (G.mode === 'over') return;
    G.entities = G.entities.filter(e => e.hp > 0);
    WH.fx.update(dt);
  }

  // Death sequence: double-length pause, then every drawn element individually
  // spirals toward the screen center (position-only spiral; shapes never
  // rotate) while shrinking, then the selection screen expands in.
  function deathPlace(x, y) {
    if (G.mode !== 'over') return { x, y, scale: 1 };
    const t = Math.max(0, (G.deathT || 0) - CFG.deathPause);
    const k = Math.max(0, Math.min(1, t / CFG.deathCollapse));
    if (k <= 0) return { x, y, scale: 1 };
    const e = k * k * (3 - 2 * k);
    const cx = G.W / 2, cy = G.H / 2;
    const dx = x - cx, dy = y - cy;
    const r0 = Math.hypot(dx, dy);
    const a0 = Math.atan2(dy, dx);
    // Deterministic per-element twist count: nearby elements spiral individually.
    const raw = Math.sin((x + 12.3) * 0.0137 + (y + 4.7) * 0.0191) * 43758.5453;
    const seed = raw - Math.floor(raw);
    const turns = 1.35 + seed * 1.3;
    const radius = r0 * (1 - e);
    const ang = a0 + e * TAU * turns;
    return {
      x: cx + Math.cos(ang) * radius,
      y: cy + Math.sin(ang) * radius,
      scale: Math.max(0.0001, 1 - e)
    };
  }

  function withSpiral(x, y, fn) {
    if (G.mode !== 'over') { fn(); return; }
    const p = deathPlace(x, y);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.scale, p.scale);
    ctx.translate(-x, -y);
    fn();
    ctx.restore();
  }

  function updateOver(dt) {
    G.deathT = (G.deathT || 0) + dt;
    if (G.deathT >= CFG.deathPause + CFG.deathCollapse) toSelect(true);
  }

  // Draw order: ordinary windows (non-tele then tele, including consumed
  // upgrade remnants), then live/telegraphing upgrade windows on top,
  // pending outlines, ghosts, beams, entities, red shots, blue shots, player,
  // additive particles/flashes.
  function draw() {
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, G.W, G.H);
    if (G.mode === 'select') return;                                 // selection screen is a DOM gray window over black
    const amp = G.shake > 0 ? G.S * 0.5 * (G.shake / 0.3) : 0;         // screen shake after taking damage
    ctx.save();
    if (G.mode !== 'over') {
      ctx.translate((Math.random() - 0.5) * 2 * amp, (Math.random() - 0.5) * 2 * amp);
    }
    const layer = (tele, upgrade) => {
      for (const w of G.wins) {
        if ((w.phase === 'tele') !== tele || !!w.upgrade !== upgrade) continue;
        const wx = w.x + w.w / 2, wy = w.y + w.h / 2;
        withSpiral(wx, wy, () => WH.windows.draw(w));
      }
    };
    layer(false, false);
    layer(true, false);
    layer(false, true);
    layer(true, true);
    if (!G.P) { ctx.restore(); return; }
    for (const p of G.pending) withSpiral(p.x, p.y, () => WH.entity.drawPending(p));
    WH.fx.drawGhosts();
    for (const e of G.entities) {
      const def = WH.entityTypes[e.type];
      if (def.drawBeam) withSpiral(e.x, e.y, () => def.drawBeam(e));
    }
    for (const e of G.entities) withSpiral(e.x, e.y, () => WH.entity.drawEntity(e));
    for (const b of G.redShots) withSpiral(b.x, b.y, () => WH.projectiles.drawRedShot(b));
    for (const b of G.blueShots) withSpiral(b.x, b.y, () => WH.projectiles.drawBlueShot(b));
    withSpiral(G.P.x, G.P.y, () => WH.player.draw());
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    WH.fx.draw();
    ctx.restore();
    ctx.restore();
  }

  function resize() {
    const r = dom.stage.getBoundingClientRect();
    const nW = Math.max(1, r.width), nH = Math.max(1, r.height);
    G.DPR = Math.min(2, window.devicePixelRatio || 1);
    dom.cv.width = Math.round(nW * G.DPR); dom.cv.height = Math.round(nH * G.DPR);
    ctx.setTransform(G.DPR, 0, 0, G.DPR, 0, 0);
    if (G.W && G.H) {
      const sx = nW / G.W, sy = nH / G.H;
      for (const w of G.wins) { w.x *= sx; w.y *= sy; w.w *= sx; w.h *= sy; }
      for (const l of [G.entities, G.pending, G.blueShots, G.redShots]) for (const o of l) { o.x *= sx; o.y *= sy; }
      if (G.P) { G.P.x *= sx; G.P.y *= sy; }
      G.mouse.x *= sx; G.mouse.y *= sy;
      G.ghosts = []; G.fx = [];
    }
    G.W = nW; G.H = nH;
    G.S = Math.min(G.W, G.H) / 30;
    for (const e of G.entities) {
      const def = WH.entityTypes[e.type];
      e.r = G.S * CFG.entityScale * (def.scale || 1);
    }
    draw();
  }

  function select(id) {
    const wasVisible = !dom.select.hidden;
    G.shifter = WH.shifters.get(id).id;
    reset();
    G.mode = 'ready';
    if (wasVisible) {
      // Selection screen shrinks away over CFG.selectShrink (0.5s).
      G.selectPhase = 'shrink';
      G.selectT = CFG.selectShrink;
      dom.select.className = 'select shrink';
    } else {
      G.selectPhase = null;
      G.selectT = 0;
      dom.select.hidden = true;
      dom.select.className = 'select';
    }
    WH.hud.setHint();
    draw();
    dom.stage.focus();
  }

  function toSelect(animateExpand) {
    reset();
    G.mode = 'select';
    G.keys = {}; G.dashBuf = 0;
    const expand = !!animateExpand;
    G.selectPhase = expand ? 'expand' : null;
    G.selectT = expand ? CFG.selectExpand : 0;
    dom.select.hidden = false;
    dom.select.className = expand ? 'select expand' : 'select';
    WH.shifters.renderSelect();
    WH.hud.setHint();
    draw();
  }

  function tickSelect(dt) {
    if (!G.selectPhase) return;
    G.selectT -= dt;
    if (G.selectT > 0) return;
    if (G.selectPhase === 'shrink') dom.select.hidden = true;
    dom.select.className = 'select';
    G.selectPhase = null;
    G.selectT = 0;
  }

  function init() {
    WH.devtools.init();
    WH.input.init();
    window.addEventListener('resize', resize);
    resize();
    toSelect(true);
    let last = window.performance.now();
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      tickSelect(dt);
      if (G.mode === 'play' && !WH.devtools.isOpen() && !(WH.upgrades && WH.upgrades.isPicking())) update(dt);
      else if (G.mode === 'over') updateOver(dt);
      draw();
      WH.hud.update();
      window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }

  WH.game = { reset, update, draw, resize, select, toSelect, deathPlace, withSpiral };
  init();
})();
