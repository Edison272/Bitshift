/* game.js — owns reset(), the per-frame update order, mode handling, canvas
 * resize/rescaling, the main rAF loop and boot order.
 * Reads: WH.G, WH.CFG, WH.dom, WH.COL, all system/entity modules.
 * Exposes: WH.game { reset, update, draw, resize } and starts the loop on load.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const CFG = WH.CFG;
  const G = WH.G;
  const dom = WH.dom;
  const ctx = dom.ctx;
  const COL = WH.COL;
  const { rand, shuffle } = WH.util;

  function reset() {
    G.wins = []; G.ghosts = []; G.enemies = []; G.pending = []; G.pshots = []; G.eshots = []; G.fx = []; G.traps = [];
    G.t = 0; G.stranded = 0; G.kills = 0; G.spawnT = 1.5; G.edgeT = 1.5; G.gunnerT = CFG.gunnerEvery; G.lastBlink = -9; G.dashBuf = 0;
    G.lvl = 1; G.xp = 0; G.need = CFG.firstLevelKills; G.picks = 0; G.options = []; G.shake = 0;
    G.U = { fire: 1, cd: 1, speed: 1, dash: 1, life: 1, dmg: 1, dashAtk: 0, dashKb: 0, slow: 0, regen: 0, n: {} };
    WH.xp.hideOverlay();
    WH.player.reset();                                        // reset first so placement sees full health
    const cw = G.W / 3, ch = G.H / 3;
    G.wins.push(WH.windows.make(G.W / 2 - cw / 2, G.H / 2 - ch / 2, cw, ch, 'live', 0, 9));
    const lives = shuffle(Array.from({ length: CFG.startWindows - 1 }, (_, i) => 4 + i * 0.7 + rand(0, 0.5)));
    for (let i = 0; i < CFG.startWindows - 1; i++) {
      const c = WH.windows.place(CFG.overlapMax);
      if (!c) break;
      G.wins.push(WH.windows.make(c.x, c.y, c.w, c.h, 'live', 0, lives[i]));
    }
  }

  // Fixed order: time, window lifecycle, window refill/spawn timer, player
  // (move, dash, aim, fire), enemy spawn timers, pending -> enemies, enemy
  // updates, separation, player shots/collisions, enemy shots, fx.
  function update(dt) {
    G.t += dt;
    const k = WH.difficulty.ramp();
    WH.windows.update(dt);
    WH.windows.updateSpawnTimer(dt, k);
    WH.player.update(dt);
    WH.spawner.update(dt, k);
    for (const e of G.enemies) WH.enemy.updateEnemy(e, dt);
    WH.enemy.separateEnemies();
    WH.projectiles.updatePlayerShots(dt);
    WH.projectiles.updateEnemyShots(dt);
    WH.fx.update(dt);
  }

  // Draw order: windows (non-tele then tele), pending outlines, ghosts, beams,
  // enemies, enemy shots, player shots, player, additive particles/flashes.
  function draw() {
    ctx.fillStyle = COL.bg; ctx.fillRect(0, 0, G.W, G.H);
    const amp = G.shake > 0 ? G.S * 0.5 * (G.shake / 0.3) : 0;         // screen shake after taking damage
    ctx.save();
    ctx.translate((Math.random() - 0.5) * 2 * amp, (Math.random() - 0.5) * 2 * amp);
    for (const w of G.wins) if (w.phase !== 'tele') WH.windows.draw(w);
    for (const w of G.wins) if (w.phase === 'tele') WH.windows.draw(w);
    if (!G.P) { ctx.restore(); return; }
    for (const p of G.pending) WH.enemy.drawPending(p);
    WH.fx.drawGhosts();
    for (const e of G.enemies) { const def = WH.enemyTypes[e.type]; if (def.drawBeam) def.drawBeam(e); }
    for (const e of G.enemies) WH.enemy.drawEnemy(e);
    for (const b of G.eshots) WH.projectiles.drawEnemyShot(b);
    for (const b of G.pshots) WH.projectiles.drawPlayerShot(b);
    WH.player.draw();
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
      for (const l of [G.enemies, G.pending, G.pshots, G.eshots, G.traps]) for (const o of l) { o.x *= sx; o.y *= sy; if ('w' in o) { o.w *= sx; o.h *= sy; } }
      if (G.P) { G.P.x *= sx; G.P.y *= sy; }
      G.mouse.x *= sx; G.mouse.y *= sy;
      G.ghosts = []; G.fx = [];
    }
    G.W = nW; G.H = nH;
    G.S = Math.min(G.W, G.H) / 30;
    for (const e of G.enemies) {
      const def = WH.enemyTypes[e.type];
      e.r = G.S * CFG.enemyScale * (def.scale || 1);
    }
    draw();
  }

  function init() {
    WH.input.init();
    window.addEventListener('resize', resize);
    resize();
    reset();
    WH.hud.setHint();
    draw();
    let last = window.performance.now();
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (G.mode === 'play') update(dt);
      else if (G.mode === 'over') WH.fx.update(dt);
      draw();
      WH.hud.update();
      window.requestAnimationFrame(frame);
    }
    window.requestAnimationFrame(frame);
  }

  WH.game = { reset, update, draw, resize };
  init();
})();
