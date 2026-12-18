#!/usr/bin/env node
/* sim.js — headless smoke test: stubs document/window/rAF/canvas 2D context,
 * loads the built single-file game once, and drives 60 x 400 frames (24,000
 * total) with random pointer moves, WASD/Space presses, periodic R restarts
 * and random 1-6 level-up picks.
 * Usage: node test/sim.js [path/to/window-hopper.html]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const target = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(__dirname, '..', 'dist', 'window-hopper.html');

const html = fs.readFileSync(target, 'utf8');
const scripts = [];
const re = /<script>([\s\S]*?)<\/script>/g;
let m;
while ((m = re.exec(html)) !== null) scripts.push(m[1]);
if (!scripts.length) {
  console.error('sim.js: no <script> block found in ' + target);
  process.exit(1);
}
const code = scripts.join('\n;\n');
const compiled = new vm.Script(code, { filename: path.basename(target) });

// Deterministic xorshift PRNG: one stream for game Math.random, one for inputs.
function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
const rng = makeRng(0xC0FFEE);
const gameRng = makeRng(0xBADC0DE);

const COLORS = {
  '--bg': '#000000', '--win': '#c9cdd3', '--win-edge': '#8f949d', '--win-bar': '#b2b7bf',
  '--rwin': '#c4565c', '--rwin-edge': '#7e2b30', '--rwin-bar': '#a6414a',
  '--tele': '#9aa0a9', '--flash': '#ffffff', '--arrow': '#2f7bff', '--arrow-slow': '#5a6c93',
  '--red': '#ff3b44', '--red-edge': '#8f1820', '--win-load': '#43474f',
  '--help': '#8fe3e6', '--help-edge': '#3f8d96', '--help-bar': '#63c4ca',
  '--accent': '#6aa0ff', '--dark-blue': '#0b2458', '--heal': '#6dffa8'
};

function makeCtx() {
  const state = { globalAlpha: 1, lineWidth: 1, shadowBlur: 0, fillStyle: '', strokeStyle: '' };
  return new Proxy(state, {
    get(t, prop) {
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (prop in t) return t[prop];
      return function () {};
    },
    set(t, prop, val) { t[prop] = val; return true; }
  });
}

function makeEl() {
  return {
    textContent: '', innerHTML: '', className: '', hidden: false,
    style: {}, width: 0, height: 0,
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); },
    getBoundingClientRect() { return this._rect || { left: 0, top: 0, width: 960, height: 600 }; },
    focus() { this._focused = true; }
  };
}

function createSim() {
  const canvas = makeEl();
  canvas._ctx = makeCtx();
  canvas.getContext = () => canvas._ctx;
  const stage = makeEl();
  stage._rect = { left: 0, top: 0, width: 960, height: 600 };

  const els = {
    c: canvas, stage,
    hTime: makeEl(), hHp: makeEl(), hKills: makeEl(), hWin: makeEl(), hStr: makeEl(),
    hint: makeEl(), xpLab: makeEl(), xpFill: makeEl(), lv: makeEl(), lvCards: makeEl()
  };
  els.lv.hidden = true;

  const doc = {
    documentElement: {},
    getElementById(id) { return els[id] || (els[id] = makeEl()); },
    addEventListener() {}
  };

  let clock = 0;
  let pendingRaf = null;
  const winListeners = {};
  const win = {
    devicePixelRatio: 1,
    performance: { now: () => clock },
    requestAnimationFrame(cb) { pendingRaf = cb; return 1; },
    getComputedStyle() { return { getPropertyValue(n) { return COLORS[n] || '#ffffff'; } }; },
    addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); }
  };
  const math = Object.create(Math);
  math.random = gameRng;

  const sandbox = {
    window: win, document: doc, console, Math: math,
    getComputedStyle: () => win.getComputedStyle(),
    performance: win.performance,
    requestAnimationFrame: win.requestAnimationFrame,
    setTimeout, clearTimeout
  };
  compiled.runInContext(vm.createContext(sandbox));
  const G = win.WH.G;

  function fireWin(type, ev) {
    for (const fn of (winListeners[type] || [])) fn(ev);
  }
  function stageFire(type, ev) {
    for (const fn of (stage.listeners[type] || [])) fn(ev);
  }
  function keyDown(codeCode) {
    fireWin('keydown', { code: codeCode, repeat: false, metaKey: false, ctrlKey: false, altKey: false, preventDefault() {} });
  }
  function keyUp(codeCode) { fireWin('keyup', { code: codeCode }); }
  function pointerMove(x, y) { stageFire('pointermove', { clientX: x, clientY: y }); }
  function pointerDown(x, y) { stageFire('pointerdown', { clientX: x, clientY: y }); }

  return { G, stage, els, win, math, keyDown, keyUp, pointerMove, pointerDown, fireWin, stageFire,
    now: () => clock, advance: ms => { clock += ms; },
    frame() {
      if (!pendingRaf) throw new Error('no pending requestAnimationFrame callback');
      const cb = pendingRaf;
      pendingRaf = null;
      cb(clock);
    } };
}

const stats = {
  frames: 0, modes: {}, restarts: 0, picks: 0,
  levelUps: 0, maxLvl: 1, totalKills: 0, maxKills: 0, maxEnemies: 0,
  upgradesOwned: 0, maxOptions: 0, beamerSpawned: 0, beamerAimFrames: 0, beamerFireFrames: 0, beamerRecoverFrames: 0,
  akimboSpawned: 0, shooterSpawned: 0, crawlerSpawned: 0,
  gunnerSpawned: 0, gunnerAimFrames: 0, gunnerFireFrames: 0, gunnerOvalFrames: 0,
  helpfulSpawned: 0, helpfulUsed: 0, helpfulTypes: {},
  shieldFrames: 0, hasteFrames: 0, frozenFrames: 0,
  dasherChargeFrames: 0, dasherDashFrames: 0, pshotFrames: 0, eshotFrames: 0, fxFrames: 0, ghostFrames: 0
};

let sim;

try {
  sim = createSim();
  const G = sim.G;
  const held = new Set();
  const releases = [];
  const seenBeamer = new WeakSet(), seenAkimbo = new WeakSet(), seenShooter = new WeakSet(), seenCrawler = new WeakSet(), seenGunner = new WeakSet();
  const seenHelp = new WeakSet(), seenHelpUsed = new WeakSet();
  let nextRestart = 700 + Math.floor(rng() * 500);
  let pendingPickWait = false, pickDelay = 0, pickCode = null;
  let lastLvl = G.lvl, lastKills = G.kills;
  let resized = 0, blurred = 0;

  for (let block = 0; block < 60; block++) {
    for (let f = 0; f < 400; f++) {
      const frameIndex = block * 400 + f;

      if (G.mode === 'ready' && frameIndex < 8) {
        if (rng() < 0.5) sim.pointerDown(rng() * 900, rng() * 560);
        else { sim.keyDown('KeyW'); sim.keyUp('KeyW'); }
      }

      // Random pointer moves, often near a non-beamer enemy so shots kill and
      // level-ups occur; beamers are mostly left alone so beams get exercised
      // in the beamer variant.
      const r = sim.stage._rect;
      const targets = G.enemies.filter(e => e.type !== 'beamer');
      if (targets.length && rng() < 0.8) {
        const e = targets[Math.floor(rng() * targets.length)];
        sim.pointerMove(e.x + (rng() - 0.5) * 10, e.y + (rng() - 0.5) * 10);
      } else if (rng() < 0.35) {
        sim.pointerMove(rng() * r.width, rng() * r.height);
      }

      // Exercise resize/rescale several times.
      if (frameIndex > 0 && frameIndex % 2500 === 1200 && resized < 8) {
        resized++;
        const w = [960, 720, 1120, 820][resized % 4], h = [600, 480, 680, 520][resized % 4];
        sim.stage._rect = { left: 0, top: 0, width: w, height: h };
        sim.fireWin('resize', {});
      }
      // Exercise blur (clears held keys).
      if (frameIndex > 0 && frameIndex % 3100 === 1700 && blurred < 8) {
        blurred++;
        sim.fireWin('blur', {});
        held.clear(); releases.length = 0;
      }

      // Held WASD keys and occasional Space dashes.
      for (let i = releases.length - 1; i >= 0; i--) {
        releases[i].frame--;
        if (rng() < 0.04 || releases[i].frame < -45) {
          sim.keyUp(releases[i].code); held.delete(releases[i].code); releases.splice(i, 1);
        }
      }
      if (rng() < 0.08) {
        const k = ['KeyW', 'KeyA', 'KeyS', 'KeyD'][Math.floor(rng() * 4)];
        if (!held.has(k)) { held.add(k); sim.keyDown(k); releases.push({ frame: 0, code: k }); }
      }
      if (rng() < 0.025) { sim.keyDown('Space'); releases.push({ frame: 0, code: 'Space' }); }

      // Random 1-6 pick while the level-up overlay is open.
      if (G.mode === 'levelup') {
        if (G.options.length > stats.maxOptions) stats.maxOptions = G.options.length;
        if (!pendingPickWait) {
          pendingPickWait = true; pickDelay = 1 + Math.floor(rng() * 3);
          pickCode = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'][Math.floor(rng() * 6)];
        }
        pickDelay--;
        if (pickDelay <= 0) {
          sim.keyDown(pickCode); sim.keyUp(pickCode);
          stats.picks++;
          pendingPickWait = false;
        }
      } else {
        pendingPickWait = false;
      }

      // Periodic R restarts from any mode.
      if (frameIndex >= nextRestart) {
        sim.keyDown('KeyR'); sim.keyUp('KeyR');
        stats.restarts++;
        nextRestart = frameIndex + 900 + Math.floor(rng() * 1200);
        for (const k of Array.from(held)) { sim.keyUp(k); held.delete(k); }
        releases.length = 0;
        pendingPickWait = false;
      }

      sim.advance(1000 / 60);
      sim.frame();
      stats.frames++;
      stats.modes[G.mode] = (stats.modes[G.mode] || 0) + 1;
      if (G.lvl > lastLvl) { stats.levelUps += G.lvl - lastLvl; lastLvl = G.lvl; }
      if (G.lvl < lastLvl) lastLvl = G.lvl; // reset on R
      if (G.kills > lastKills) stats.totalKills += G.kills - lastKills;
      lastKills = G.kills;
      if (G.lvl > stats.maxLvl) stats.maxLvl = G.lvl;
      if (G.kills > stats.maxKills) stats.maxKills = G.kills;
      if (G.enemies.length > stats.maxEnemies) stats.maxEnemies = G.enemies.length;
      const owned = Object.values(G.U.n).reduce((a, b) => a + b, 0);
      if (owned > stats.upgradesOwned) stats.upgradesOwned = owned;
      if (G.pshots.length) stats.pshotFrames++;
      if (G.eshots.length) stats.eshotFrames++;
      if (G.eshots.some(b => b.oval)) stats.gunnerOvalFrames++;
      if (G.fx.length) stats.fxFrames++;
      if (G.ghosts.length) stats.ghostFrames++;
      if (G.P && G.P.shield) stats.shieldFrames++;
      if (G.P && G.P.haste) stats.hasteFrames++;
      for (const w of G.wins) {
        if (!w.help) continue;
        if (!seenHelp.has(w)) { seenHelp.add(w); stats.helpfulSpawned++; stats.helpfulTypes[w.help] = (stats.helpfulTypes[w.help] || 0) + 1; }
        if (w.used && !seenHelpUsed.has(w)) { seenHelpUsed.add(w); stats.helpfulUsed++; }
      }
      for (const e of G.enemies) {
        if (e.freezeT > 0) stats.frozenFrames++;
        if (e.type === 'beamer' && !seenBeamer.has(e)) { seenBeamer.add(e); stats.beamerSpawned++; }
        if (e.type === 'beamer') {
          if (e.state === 'aim') stats.beamerAimFrames++;
          else if (e.state === 'fire') stats.beamerFireFrames++;
          else if (e.state === 'recover') stats.beamerRecoverFrames++;
        }
        if (e.type === 'akimbo' && !seenAkimbo.has(e)) { seenAkimbo.add(e); stats.akimboSpawned++; }
        if (e.type === 'shooter' && !seenShooter.has(e)) { seenShooter.add(e); stats.shooterSpawned++; }
        if (e.type === 'crawler' && !seenCrawler.has(e)) { seenCrawler.add(e); stats.crawlerSpawned++; }
        if (e.type === 'gunner' && !seenGunner.has(e)) { seenGunner.add(e); stats.gunnerSpawned++; }
        if (e.type === 'gunner') {
          if (e.state === 'aim') stats.gunnerAimFrames++;
          else if (e.state === 'fire') stats.gunnerFireFrames++;
        }
        if (e.type === 'dasher') {
          if (e.state === 'charge') stats.dasherChargeFrames++;
          else if (e.state === 'dash') stats.dasherDashFrames++;
        }
      }
    }
  }
} catch (err) {
  console.error('sim.js: FAILED after ' + stats.frames + ' frames');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
}

console.log('sim.js: OK on ' + target);
console.log('  frames driven: ' + stats.frames + ' (60 x 400)');
console.log('  modes visited: ' + Object.keys(stats.modes).sort().join(', '));
console.log('  R restarts: ' + stats.restarts + ', level ups: ' + stats.levelUps +
  ', max level: ' + stats.maxLvl + ', 1-6 picks: ' + stats.picks +
  ', max level-up options: ' + stats.maxOptions + ', max owned upgrades: ' + stats.upgradesOwned);
console.log('  total kills: ' + stats.totalKills + ', max kills in a run: ' + stats.maxKills +
  ', max live enemies: ' + stats.maxEnemies);
console.log('  frames with: pshots=' + stats.pshotFrames + ', eshots=' + stats.eshotFrames +
  ', fx=' + stats.fxFrames + ', ghosts=' + stats.ghostFrames);
console.log('  spawns: crawler=' + stats.crawlerSpawned + ', shooter=' + stats.shooterSpawned +
  ', akimbo=' + stats.akimboSpawned + ', beamer=' + stats.beamerSpawned);
console.log('  beamer aim frames: ' + stats.beamerAimFrames + ', beam frames: ' + stats.beamerFireFrames +
  ', recover frames: ' + stats.beamerRecoverFrames);
console.log('  gunner spawned: ' + stats.gunnerSpawned + ', aim frames: ' + stats.gunnerAimFrames +
  ', fire frames: ' + stats.gunnerFireFrames + ', oval-shot frames: ' + stats.gunnerOvalFrames);
console.log('  helpful windows: ' + stats.helpfulSpawned + ', used: ' + stats.helpfulUsed +
  ', types: ' + JSON.stringify(stats.helpfulTypes) + ', shield frames: ' + stats.shieldFrames +
  ', haste frames: ' + stats.hasteFrames + ', frozen enemy frames: ' + stats.frozenFrames);
console.log('  dasher charge frames: ' + stats.dasherChargeFrames + ', dash frames: ' + stats.dasherDashFrames);

if (stats.levelUps === 0 || stats.picks === 0) {
  console.error('sim.js: expected level-ups and random 1-6 picks to be exercised');
  process.exit(1);
}
if (stats.maxOptions !== 6) {
  console.error('sim.js: expected 6 upgrade options per level-up, got ' + stats.maxOptions);
  process.exit(1);
}
if (stats.helpfulSpawned === 0) {
  console.error('sim.js: expected helpful windows to spawn');
  process.exit(1);
}
for (const type of ['heal', 'shield', 'haste', 'freeze']) {
  if (!stats.helpfulTypes[type]) {
    console.error('sim.js: expected helpful window type "' + type + '" to spawn, got ' +
      JSON.stringify(stats.helpfulTypes));
    process.exit(1);
  }
}
const isBeamerVariant = /spawnBeamerChance:\s*0\.8\b/.test(html) && /const lvl = 4;/.test(html);
const isAkimboVariant = /spawnAkimboChance:\s*0\.8\b/.test(html) && /const lvl = 4;/.test(html);
const isGunnerVariant = /gunnerEvery:\s*4\b/.test(html);
const isPatchedVariant = isBeamerVariant || isAkimboVariant || isGunnerVariant;

if (stats.helpfulUsed === 0 || stats.shieldFrames === 0 || stats.hasteFrames === 0) {
  console.error('sim.js: expected helpful-window effects to be exercised (used=' + stats.helpfulUsed +
    ', shieldFrames=' + stats.shieldFrames + ', hasteFrames=' + stats.hasteFrames + ')');
  process.exit(1);
}
if (!isPatchedVariant && stats.frozenFrames === 0) {
  console.error('sim.js: expected freeze-trap windows to freeze enemies on the base run');
  process.exit(1);
}

// Deterministic checks of the level-gated picker thresholds (skip on patched variants).
if (!isBeamerVariant && !isAkimboVariant) {
  const WH = sim.win.WH;
  const G = sim.G;
  const prevRandom = sim.math.random;
  const saved = { lvl: G.lvl, enemies: G.enemies, pending: G.pending };
  function pickAt(lvl, r, enemies, pending) {
    G.lvl = lvl; G.enemies = enemies || []; G.pending = pending || [];
    sim.math.random = () => r;
    return WH.spawner.pickType();
  }
  const failures = [];
  function expect(lvl, r, want, enemies, pending) {
    const got = pickAt(lvl, r, enemies, pending);
    if (got !== want) failures.push('L' + lvl + ' r=' + r + ' -> ' + got + ' (want ' + want + ')');
  }
  expect(1, 0.99, 'crawler');
  expect(2, 0.1, 'dasher'); expect(2, 0.5, 'crawler');
  expect(3, 0.1, 'shooter'); expect(3, 0.3, 'dasher'); expect(3, 0.9, 'crawler');
  expect(4, 0.10, 'beamer'); expect(4, 0.22, 'akimbo'); expect(4, 0.40, 'shooter');
  expect(4, 0.70, 'dasher'); expect(4, 0.95, 'crawler');
  expect(4, 0.10, 'akimbo', [{ type: 'beamer' }, { type: 'beamer' }]);
  expect(4, 0.20, 'shooter', [{ type: 'beamer' }, { type: 'beamer' }]);
  expect(4, 0.50, 'dasher', [{ type: 'beamer' }, { type: 'beamer' }]);
  expect(4, 0.95, 'crawler', [{ type: 'beamer' }, { type: 'beamer' }]);
  expect(4, 0.10, 'akimbo', [{ type: 'beamer' }], [{ type: 'beamer' }]);
  sim.math.random = prevRandom;
  G.lvl = saved.lvl; G.enemies = saved.enemies; G.pending = saved.pending;
  if (failures.length) {
    console.error('sim.js: spawner level-gate check failed:\n  ' + failures.join('\n  '));
    process.exit(1);
  }
  console.log('  spawner level-gate thresholds: OK');
}

if (isBeamerVariant && (stats.beamerSpawned === 0 || stats.beamerFireFrames === 0)) {
  console.error('sim.js: beamer variant did not exercise beamers/beams (spawned=' +
    stats.beamerSpawned + ', beamFrames=' + stats.beamerFireFrames + ')');
  process.exit(1);
}
if (isAkimboVariant && stats.akimboSpawned === 0) {
  console.error('sim.js: akimbo variant did not spawn any akimbos');
  process.exit(1);
}
if (isGunnerVariant && (stats.gunnerSpawned === 0 || stats.gunnerAimFrames === 0 ||
  stats.gunnerFireFrames === 0 || stats.gunnerOvalFrames === 0)) {
  console.error('sim.js: gunner variant did not exercise spawn/aim/fire/oval shots (spawned=' +
    stats.gunnerSpawned + ', aimFrames=' + stats.gunnerAimFrames + ', fireFrames=' +
    stats.gunnerFireFrames + ', ovalFrames=' + stats.gunnerOvalFrames + ')');
  process.exit(1);
}
