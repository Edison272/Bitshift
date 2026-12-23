#!/usr/bin/env node
/* sim.js — headless smoke test: stubs document/window/rAF/canvas 2D context,
 * loads the built single-file game once, and drives 60 x 400 frames (24,000
 * total) with random pointer moves, WASD/Space presses and periodic R returns
 * to selection; upgrades are downloaded through upgrade windows.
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
  '--accent': '#6aa0ff', '--dark-blue': '#0b2458', '--heal': '#6dffa8',
  '--upg': '#789687', '--upg-edge': '#365445', '--upg-bar': '#abc6b6', '--upg-track': '#1d392b',
  '--upg-load': '#70e096', '--upg-ink': '#f5fff8', '--upg-accent': '#8dff9f', '--upg-alt': '#b784ff'
};

function makeCtx() {
  const state = { globalAlpha: 1, lineWidth: 1, shadowBlur: 0, fillStyle: '', strokeStyle: '', lastArcR: 0, lastArcAlpha: 1, lastText: '', texts: [] };
  return new Proxy(state, {
    get(t, prop) {
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      if (prop === 'arc') return (x, y, r) => { t.lastArcR = r; t.lastArcAlpha = t.globalAlpha; };
      if (prop === 'fillText') return (text) => { t.lastText = String(text); t.texts.push(String(text)); };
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
    hTime: makeEl(), hHp: makeEl(), hKills: makeEl(), hWin: makeEl(), hCap: makeEl(), hStr: makeEl(), hShifter: makeEl(),
    hint: makeEl(), xpLab: makeEl(), xpFill: makeEl(),
    select: makeEl(), selectCards: makeEl()
  };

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

  return { G, stage, els, win, math, ctx: canvas._ctx, keyDown, keyUp, pointerMove, pointerDown, fireWin, stageFire,
    now: () => clock, advance: ms => { clock += ms; },
    frame() {
      if (!pendingRaf) throw new Error('no pending requestAnimationFrame callback');
      const cb = pendingRaf;
      pendingRaf = null;
      cb(clock);
    } };
}

const stats = {
  frames: 0, modes: {}, restarts: 0, rToSelect: 0,
  levelUps: 0, maxLvl: 1, totalKills: 0, maxKills: 0, maxEntities: 0,
  upgradesOwned: 0, upgradeWinsSeen: 0, upgradesCompleted: 0, mysteryWinsSeen: 0, mysteryPicked: 0, beamerSpawned: 0, beamerAimFrames: 0, beamerFireFrames: 0, beamerRecoverFrames: 0,
  straferSpawned: 0, shooterSpawned: 0, crawlerSpawned: 0,
  gunnerSpawned: 0, gunnerAimFrames: 0, gunnerFireFrames: 0, gunnerOvalFrames: 0,
  helpfulSpawned: 0, helpfulUsed: 0, helpfulTypes: {},
  shieldFrames: 0, hasteFrames: 0, frozenFrames: 0,
  dasherChargeFrames: 0, dasherDashFrames: 0, blueShotFrames: 0, redShotFrames: 0, fxFrames: 0, ghostFrames: 0
};

let sim;

try {
  sim = createSim();
  const G = sim.G;
  // Character selection is shown on boot; choose Vanilla for the long smoke run.
  sim.win.WH.game.select('vanilla');
  const held = new Set();
  const releases = [];
  const seenBeamer = new WeakSet(), seenStrafer = new WeakSet(), seenShooter = new WeakSet(), seenCrawler = new WeakSet(), seenGunner = new WeakSet();
  const seenHelp = new WeakSet(), seenHelpUsed = new WeakSet(), seenUpgWin = new WeakSet(), seenUpgDone = new WeakSet(), seenMystery = new WeakSet();
  let nextRestart = 700 + Math.floor(rng() * 500);
  let lastLvl = G.lvl, lastKills = G.kills;
  let resized = 0, blurred = 0;

  for (let block = 0; block < 60; block++) {
    for (let f = 0; f < 400; f++) {
      const frameIndex = block * 400 + f;

      // After R or a death transition, pick Vanilla again and start so the
      // long smoke run keeps exercising gameplay.
      if (G.mode === 'select') {
        sim.keyDown('Digit1'); sim.keyUp('Digit1');
        sim.keyDown('KeyW'); sim.keyUp('KeyW');
      }

      if (G.mode === 'ready' && frameIndex < 8) {
        if (rng() < 0.5) sim.pointerDown(rng() * 900, rng() * 560);
        else { sim.keyDown('KeyW'); sim.keyUp('KeyW'); }
      }

      // Random pointer moves, often near a non-beamer red entity so shots kill and
      // level-ups occur; beamers are mostly left alone so beams get exercised
      // in the beamer variant.
      const r = sim.stage._rect;
      const targets = G.entities.filter(e => e.type !== 'beamer');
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

      // Periodic R immediately returns to the selection screen.
      if (frameIndex >= nextRestart) {
        sim.keyDown('KeyR'); sim.keyUp('KeyR');
        stats.restarts++;
        if (G.mode === 'select' && !sim.els.select.hidden) stats.rToSelect++;
        nextRestart = frameIndex + 900 + Math.floor(rng() * 1200);
        for (const k of Array.from(held)) { sim.keyUp(k); held.delete(k); }
        releases.length = 0;
      }

      // Mystery picker pauses gameplay until one of its 3 cards is chosen.
      if (sim.win.WH.upgrades.isPicking()) {
        const pickIdx = Math.floor(rng() * 3);
        sim.keyDown('Digit' + (pickIdx + 1)); sim.keyUp('Digit' + (pickIdx + 1));
        stats.mysteryPicked++;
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
      if (G.entities.length > stats.maxEntities) stats.maxEntities = G.entities.length;
      const owned = Object.values(G.U.n).reduce((a, b) => a + b, 0);
      if (owned > stats.upgradesOwned) stats.upgradesOwned = owned;
      if (G.blueShots.length) stats.blueShotFrames++;
      if (G.redShots.length) stats.redShotFrames++;
      if (G.redShots.some(b => b.oval)) stats.gunnerOvalFrames++;
      if (G.fx.length) stats.fxFrames++;
      if (G.ghosts.length) stats.ghostFrames++;
      if (G.P && G.P.shield) stats.shieldFrames++;
      if (G.P && G.P.haste) stats.hasteFrames++;
      for (const w of G.wins) {
        if (w.help && !seenHelp.has(w)) { seenHelp.add(w); stats.helpfulSpawned++; stats.helpfulTypes[w.help] = (stats.helpfulTypes[w.help] || 0) + 1; }
        if (w.used && !w.upgradeOrigin && !seenHelpUsed.has(w)) { seenHelpUsed.add(w); stats.helpfulUsed++; }
        if (w.upgrade && !seenUpgWin.has(w)) { seenUpgWin.add(w); stats.upgradeWinsSeen++; }
        if (w.upgrade && w.upgrade.mystery && !seenMystery.has(w)) { seenMystery.add(w); stats.mysteryWinsSeen++; }
        if (w.upgradeOrigin && w.used && !w.upgrade && !seenUpgDone.has(w)) {
          seenUpgDone.add(w); stats.upgradesCompleted++;
        }
      }
      for (const e of G.entities) {
        if (e.freezeT > 0) stats.frozenFrames++;
        if (e.type === 'beamer' && !seenBeamer.has(e)) { seenBeamer.add(e); stats.beamerSpawned++; }
        if (e.type === 'beamer') {
          if (e.state === 'aim') stats.beamerAimFrames++;
          else if (e.state === 'fire') stats.beamerFireFrames++;
          else if (e.state === 'recover') stats.beamerRecoverFrames++;
        }
        if (e.type === 'strafer' && !seenStrafer.has(e)) { seenStrafer.add(e); stats.straferSpawned++; }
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
console.log('  R returns to select: ' + stats.rToSelect + '/' + stats.restarts + ', level ups: ' + stats.levelUps +
  ', max level: ' + stats.maxLvl + ', upgrade windows: ' + stats.upgradeWinsSeen +
  ' (mystery: ' + stats.mysteryWinsSeen + ', picked: ' + stats.mysteryPicked + ')' +
  ', upgrades completed: ' + stats.upgradesCompleted + ', max owned upgrades: ' + stats.upgradesOwned);
console.log('  total kills: ' + stats.totalKills + ', max kills in a run: ' + stats.maxKills +
  ', max live entities: ' + stats.maxEntities);
console.log('  frames with: blueShots=' + stats.blueShotFrames + ', redShots=' + stats.redShotFrames +
  ', fx=' + stats.fxFrames + ', ghosts=' + stats.ghostFrames);
console.log('  spawns: crawler=' + stats.crawlerSpawned + ', shooter=' + stats.shooterSpawned +
  ', strafer=' + stats.straferSpawned + ', beamer=' + stats.beamerSpawned);
console.log('  beamer aim frames: ' + stats.beamerAimFrames + ', beam frames: ' + stats.beamerFireFrames +
  ', recover frames: ' + stats.beamerRecoverFrames);
console.log('  gunner spawned: ' + stats.gunnerSpawned + ', aim frames: ' + stats.gunnerAimFrames +
  ', fire frames: ' + stats.gunnerFireFrames + ', oval-shot frames: ' + stats.gunnerOvalFrames);
console.log('  helpful windows: ' + stats.helpfulSpawned + ', used: ' + stats.helpfulUsed +
  ', types: ' + JSON.stringify(stats.helpfulTypes) + ', shield frames: ' + stats.shieldFrames +
  ', haste frames: ' + stats.hasteFrames + ', frozen red-entity frames: ' + stats.frozenFrames);
console.log('  dasher charge frames: ' + stats.dasherChargeFrames + ', dash frames: ' + stats.dasherDashFrames);

if (stats.restarts === 0 || stats.rToSelect !== stats.restarts) {
  console.error('sim.js: expected R to immediately return to selection (rToSelect=' +
    stats.rToSelect + '/' + stats.restarts + ')');
  process.exit(1);
}
if (stats.levelUps === 0) {
  console.error('sim.js: expected level-ups to be exercised');
  process.exit(1);
}
if (stats.upgradeWinsSeen === 0) {
  console.error('sim.js: expected upgrade windows to spawn');
  process.exit(1);
}
if (stats.modes.levelup) {
  console.error('sim.js: legacy levelup mode should never be visited');
  process.exit(1);
}
if (stats.helpfulSpawned === 0) {
  console.error('sim.js: expected helpful windows to spawn');
  process.exit(1);
}
for (const type of ['heal', 'bonusXp']) {
  if (!stats.helpfulTypes[type]) {
    console.error('sim.js: expected Vanilla helpful window type "' + type + '" to spawn, got ' +
      JSON.stringify(stats.helpfulTypes));
    process.exit(1);
  }
}
for (const type of ['shield', 'freeze', 'reinforce', 'extraDash', 'haste']) {
  if (stats.helpfulTypes[type]) {
    console.error('sim.js: unexpected non-Vanilla helpful window type "' + type + '" spawned, got ' +
      JSON.stringify(stats.helpfulTypes));
    process.exit(1);
  }
}
const isBeamerVariant = /spawnBeamerChance:\s*0\.8\b/.test(html) && /const lvl = 4;/.test(html);
const isStraferVariant = /spawnStraferChance:\s*0\.8\b/.test(html) && /const lvl = 4;/.test(html);
const isGunnerVariant = /gunnerEvery:\s*4\b/.test(html);
const isPatchedVariant = isBeamerVariant || isStraferVariant || isGunnerVariant;

if (stats.helpfulUsed === 0) {
  console.error('sim.js: expected helpful-window effects to be exercised (used=' + stats.helpfulUsed + ')');
  process.exit(1);
}

// Deterministic helpful-window check: entering a Freeze Trap window freezes
// red entities inside immediately (no delay), leaves outside red entities and
// blue entities inside untouched.
{
  const WH = sim.win.WH, G = sim.G, CFG = WH.CFG;
  WH.game.reset(); G.mode = 'play'; G.wins.length = 0; G.entities.length = 0; G.keys = {};
  G.P.x = 100; G.P.y = 100; G.P.inv = 0;
  const inside = WH.entity.makeEntity('crawler', 150, 150);
  const outside = WH.entity.makeEntity('crawler', 700, 500);
  const blueInside = WH.entity.makeEntity('crawler', 120, 120, true);
  inside.age = 2; outside.age = 2; blueInside.age = 2;
  G.entities.push(inside, outside, blueInside);
  G.wins.push(WH.windows.make(50, 50, 200, 200, 'live', 0, 30, false, 'freeze'));
  WH.windows.updateHelpful(1 / 60);
  if (inside.freezeT !== CFG.freezeDuration || outside.freezeT !== 0 || blueInside.freezeT !== 0 ||
      G.wins[0].help !== null) {
    console.error('sim.js: freeze trap did not freeze inside red entities instantly on entry (inside=' +
      inside.freezeT + ', outside=' + outside.freezeT + ', blueInside=' + blueInside.freezeT +
      ', help=' + G.wins[0].help + ')');
    process.exit(1);
  }
  console.log('  freeze trap instant-freeze check: OK');
}

// Deterministic helpful-window effect checks: Vanilla only rolls heal/bonusXp,
// helper consumption reverts to gray, Bonus XP applies the Shifter XP
// multiplier, Speedrunner Extra Dash fully refills stamina, Gunner Haste lasts 3s,
// Commander Reinforcements spawns 2-3 crawlers at 75% base stats, and
// Commander Heal windows heal reinforcements inside the rect.
{
  const WH = sim.win.WH, G = sim.G, CFG = WH.CFG;
  const problems = [];
  function pick(id) {
    WH.game.select(id);
    G.mode = 'play'; G.wins.length = 0; G.entities.length = 0; G.keys = {};
    G.P.x = 100; G.P.y = 100; G.P.inv = 0;
  }
  function enter(help) {
    G.P.hp = 3; G.P.haste = false; G.P.hasteT = 0; G.P.shield = false;
    G.wins.length = 0;
    G.wins.push(WH.windows.make(50, 50, 200, 200, 'live', 0, 30, false, help));
    WH.windows.updateHelpful(1 / 60);
  }
  if (WH.shifters.defs.vanilla.helpers.join(',') !== 'heal,bonusXp') problems.push('vanilla-helper-pool');
  pick('vanilla');
  if (G.P.maxHp !== CFG.hp + CFG.shifters.vanillaHpBonus) problems.push('vanilla-hp');
  enter('heal');
  if (G.P.hp !== Math.min(G.P.maxHp, 3 + CFG.helpHeal) || G.wins[0].help !== null) problems.push('heal');
  pick('vanilla');
  G.xp = 0; G.lvl = 1; G.need = 20;
  enter('bonusXp');
  if (Math.abs(G.xp - CFG.helpXp * CFG.shifters.vanillaXpMult) > 1e-9 || G.wins[0].help !== null) problems.push('bonus-xp');

  pick('speedrunner');
  if (G.P.maxHp !== CFG.hp + CFG.shifters.speedrunnerHpMod) problems.push('speedrunner-hp');
  G.P.stamina = 0.25;
  enter('extraDash');
  if (G.P.stamina !== G.P.staminaMax || G.P.stamina !== 2 || G.wins[0].help !== null) problems.push('extra-dash');

  pick('gunner');
  enter('haste');
  if (!G.P.haste || G.P.hasteT !== CFG.hasteDuration || G.wins[0].help !== null) problems.push('haste-enter');
  WH.windows.updateHelpful(CFG.hasteDuration - 0.05);
  if (!G.P.haste) problems.push('haste-early-expire');
  WH.windows.updateHelpful(0.2);
  if (G.P.haste) problems.push('haste-late-expire');
  if (Math.abs(CFG.hasteSpeedMult - 1.35) > 1e-12) problems.push('haste-mult');

  pick('commander');
  if (G.P.maxHp !== CFG.hp) problems.push('commander-hp');
  enter('reinforce');
  const spawned = G.entities.slice();
  const reinfHpOk = spawned.every(e =>
    Math.abs(e.hp - WH.entityTypes[e.type].hp() * CFG.reinforceHpMult) < 1e-9 &&
    Math.abs(e.dmgMult - CFG.reinforceDmgMult) < 1e-9 && e.summoned && e.commanderAlly);
  if (G.wins[0].help !== null || spawned.length < CFG.reinforceMin || spawned.length > CFG.reinforceMax ||
      spawned.some(e => !e.blue || e.type !== 'crawler') || !reinfHpOk) problems.push('reinforce');

  // Commander reinforcement count upgrade adds +2 (doubled) per stack.
  pick('commander');
  G.U.allyCount = 2;
  const extraReinf = CFG.shifters.commanderCountStep * 2;
  enter('reinforce');
  if (G.entities.length < CFG.reinforceMin + extraReinf || G.entities.length > CFG.reinforceMax + extraReinf) problems.push('reinforce-count');

  // Commander Heal window heals blue reinforcements inside the rect at entry.
  pick('commander');
  G.P.hp = 2;
  G.wins.push(WH.windows.make(50, 50, 200, 200, 'live', 0, 30, false, 'heal'));
  const inside = WH.entity.makeEntity('crawler', 120, 120, true, { hpMult: CFG.reinforceHpMult, dmgMult: CFG.reinforceDmgMult, summoned: true, commanderAlly: true });
  const outside = WH.entity.makeEntity('crawler', 400, 400, true, { hpMult: CFG.reinforceHpMult, dmgMult: CFG.reinforceDmgMult, summoned: true, commanderAlly: true });
  inside.hp = 1; outside.hp = 1;
  G.entities.push(inside, outside);
  WH.windows.updateHelpful(1 / 60);
  if (!(inside.hp > 1) || outside.hp !== 1 || G.P.hp !== Math.min(G.P.maxHp, 2 + CFG.helpHeal)) problems.push('commander-heal-window');

  if (problems.length) {
    console.error('sim.js: deterministic helpful-window checks failed: ' + problems.join(', '));
    process.exit(1);
  }
  console.log('  helpful-window effects check: OK');
}

// Deterministic Commander reinforcement stat check: blue reinforcements have
// 75% of base health and deal 75% of base damage with blue shots and contact.
{
  const WH = sim.win.WH, G = sim.G, CFG = WH.CFG;
  const problems = [];
  const hpMult = CFG.reinforceHpMult, dmgMult = CFG.reinforceDmgMult;
  if (Math.abs(hpMult - 0.75) > 1e-12 || Math.abs(dmgMult - 0.75) > 1e-12) problems.push('reinf-config');
  function fresh(id) {
    WH.game.select(id || 'commander');
    G.mode = 'play'; G.wins.length = 0; G.entities.length = 0; G.pending.length = 0;
    G.blueShots.length = 0; G.redShots.length = 0; G.fx.length = 0; G.keys = {};
    G.P.x = 900; G.P.y = 900; G.P.inv = 0;
  }
  fresh();
  const blueShooter = WH.entity.makeEntity('shooter', 260, 100, true, { hpMult, dmgMult, summoned: true, commanderAlly: true });
  const redTarget = WH.entity.makeEntity('crawler', 180, 100);
  blueShooter.age = 2; blueShooter.shootT = 0; redTarget.age = 2;
  G.entities.push(blueShooter, redTarget);
  if (Math.abs(blueShooter.hp - CFG.shooterHp * hpMult) > 1e-12) problems.push('reinf-shooter-hp');
  WH.entity.updateEntity(blueShooter, 1 / 60);
  const shot = G.blueShots[G.blueShots.length - 1];
  if (!shot || Math.abs(shot.dmg - CFG.blueShotDmg * dmgMult) > 1e-12) problems.push('reinf-shooter-dmg');

  fresh();
  const blueCrawler = WH.entity.makeEntity('crawler', 300, 100, true, { hpMult, dmgMult, summoned: true, commanderAlly: true });
  const victim = WH.entity.makeEntity('crawler', 300 + blueCrawler.r + G.S * CFG.entityScale, 100);
  blueCrawler.age = 2; victim.age = 2; victim.hp = 5;
  G.entities.push(blueCrawler, victim);
  if (Math.abs(blueCrawler.hp - CFG.crawlerHp * hpMult) > 1e-12) problems.push('reinf-crawler-hp');
  WH.entity.updateEntity(blueCrawler, 1 / 60);
  if (Math.abs((5 - victim.hp) - dmgMult) > 1e-12) problems.push('reinf-crawler-dmg');

  fresh();
  const normalBlue = WH.entity.makeEntity('shooter', 260, 100, true);
  if (normalBlue.hp !== CFG.shooterHp || normalBlue.dmgMult !== 1) problems.push('normal-blue-stats');

  if (problems.length) {
    console.error('sim.js: Reinforcements stat scaling check failed: ' + problems.join(', '));
    process.exit(1);
  }
  console.log('  reinforcement stat scaling check: OK');
}

// Deterministic faction targeting/combat check: red entities target the
// nearest blue entity (player or blue unit), hit it with shots/contact,
// and blue entities target/hit red entities. Blue deaths never add kills/XP.
{
  const WH = sim.win.WH, G = sim.G;
  const problems = [];
  function fresh() {
    WH.game.reset();
    G.mode = 'play'; G.wins.length = 0; G.entities.length = 0; G.pending.length = 0;
    G.blueShots.length = 0; G.redShots.length = 0; G.fx.length = 0; G.keys = {};
    G.P.x = 80; G.P.y = 100; G.P.inv = 0;
  }
  fresh();
  G.P.x = 900; G.P.y = 900;
  const blueShooter = WH.entity.makeEntity('shooter', 260, 100, true);
  const red = WH.entity.makeEntity('shooter', 180, 100);
  blueShooter.age = 2; blueShooter.shootT = 99; red.age = 2; red.shootT = 0;
  G.entities.push(blueShooter, red);
  WH.entity.updateEntity(red, 1 / 60);
  WH.entity.updateEntity(blueShooter, 1 / 60);
  if (red.target !== blueShooter || G.redShots.length !== 1 || !(G.redShots[0].vx > 0)) {
    problems.push('red-targets-blue-nearest');
  }
  if (blueShooter.target !== red) problems.push('blue-targets-red-nearest');
  G.redShots.length = 0;

  const hpBefore = blueShooter.hp, killsBefore = G.kills, xpBefore = G.xp;
  WH.projectiles.spawnRedShotAt(blueShooter.x - 8, blueShooter.y, 1, 0, red);
  WH.projectiles.updateRedShots(1 / 60);
  if (blueShooter.hp !== hpBefore - 1 || G.redShots.length !== 0) problems.push('red-shot-damages-blue');
  blueShooter.hp = 1; blueShooter.invT = 0;
  WH.entity.hurtBlue(blueShooter);
  if (blueShooter.hp > 0 || G.kills !== killsBefore || G.xp !== xpBefore) problems.push('blue-death-no-reward');

  fresh();
  G.P.x = 900; G.P.y = 500;
  const blueTarget = WH.entity.makeEntity('crawler', 300, 100, true);
  const redCrawler = WH.entity.makeEntity('crawler', 280, 100);
  blueTarget.age = 2; redCrawler.age = 2;
  G.entities.push(blueTarget, redCrawler);
  const blueHp = blueTarget.hp;
  WH.entity.updateEntity(redCrawler, 1 / 60);
  if (redCrawler.target !== blueTarget || blueTarget.hp !== blueHp - 1) problems.push('red-contact-blue');

  fresh();
  G.P.x = 900; G.P.y = 500;
  const redTarget = WH.entity.makeEntity('crawler', 300, 100);
  const blueCrawler = WH.entity.makeEntity('crawler', 280, 100, true);
  redTarget.age = 2; blueCrawler.age = 2;
  G.entities.push(redTarget, blueCrawler);
  WH.entity.updateEntity(blueCrawler, 1 / 60);
  if (blueCrawler.target !== redTarget || redTarget.hp !== 2) problems.push('blue-contact-red');

  fresh();
  G.P.x = 900; G.P.y = 500;
  const redForStrafer = WH.entity.makeEntity('crawler', 360, 100);
  const blueStrafer = WH.entity.makeEntity('strafer', 300, 100, true);
  redForStrafer.age = 2; blueStrafer.age = 2; blueStrafer.shootT = 0;
  G.entities.push(redForStrafer, blueStrafer);
  WH.entity.updateEntity(blueStrafer, 1 / 60);
  if (G.blueShots.length !== 1 || G.redShots.length !== 0) problems.push('blue-strafer-blue-shot');

  // Red beamer beam stops at the first blue entity in its path without touching
  // the far player, bursting square sparks and a light pulse at the contact point.
  fresh();
  const CFG = WH.CFG;
  G.P.x = 900; G.P.y = 500;
  const beamBlue = WH.entity.makeEntity('crawler', 300, 100, true);
  const redBeamer = WH.entity.makeEntity('beamer', 100, 100);
  beamBlue.age = 2; redBeamer.age = 2;
  redBeamer.state = 'fire'; redBeamer.st = 0; redBeamer.ang = 0;
  G.entities.push(beamBlue, redBeamer);
  const beamBlueHp = beamBlue.hp;
  WH.entity.updateEntity(redBeamer, 1 / 60);
  if (beamBlue.hp !== beamBlueHp - 1 || redBeamer.state !== 'fire' || !redBeamer.beamHit ||
      !(redBeamer.beamLen > 0 && redBeamer.beamLen < 600) ||
      Math.abs(redBeamer.beamLen - (beamBlue.x - beamBlue.r - (redBeamer.x + redBeamer.r * 0.85))) > 0.01 ||
      !G.fx.some(p => p.k === 'sq') || !G.fx.some(p => p.k === 'burst')) {
    problems.push('red-beam-stops-at-blue-contact');
  }
  const beamFull = Math.hypot(G.W, G.H);
  beamBlue.y = 400;
  WH.entity.updateEntity(redBeamer, 1 / 60);
  if (beamBlue.hp !== beamBlueHp - 1 || Math.abs(redBeamer.beamLen - beamFull) > 1e-9) {
    problems.push('red-beam-extends-when-target-moves-out');
  }
  // When the blocked target is destroyed the beam also extends to full length.
  fresh();
  G.P.x = 900; G.P.y = 500;
  const beamBlueDead = WH.entity.makeEntity('crawler', 300, 100, true);
  beamBlueDead.hp = 1; beamBlueDead.age = 2;
  const redBeamer2 = WH.entity.makeEntity('beamer', 100, 100);
  redBeamer2.age = 2; redBeamer2.state = 'fire'; redBeamer2.st = 0; redBeamer2.ang = 0;
  G.entities.push(beamBlueDead, redBeamer2);
  WH.entity.updateEntity(redBeamer2, 1 / 60);
  if (beamBlueDead.hp > 0 || redBeamer2.beamLen >= beamFull) problems.push('red-beam-clips-destroyed-target-first');
  WH.entity.updateEntity(redBeamer2, 1 / 60);
  if (Math.abs(redBeamer2.beamLen - beamFull) > 1e-9) problems.push('red-beam-extends-when-target-destroyed');
  // Existing deterministic final-frame recovery check uses restarted beam.
  fresh();
  G.P.x = 900; G.P.y = 500;
  const beamBlue2 = WH.entity.makeEntity('crawler', 300, 100, true);
  const redBeamer3 = WH.entity.makeEntity('beamer', 100, 100);
  beamBlue2.age = 2; redBeamer3.age = 2;
  redBeamer3.state = 'fire'; redBeamer3.st = 0; redBeamer3.ang = 0;
  G.entities.push(beamBlue2, redBeamer3);
  const beamBlueHp2 = beamBlue2.hp;
  WH.entity.updateEntity(redBeamer3, 1 / 60);
  redBeamer3.st = CFG.beamTime - 0.001;
  WH.entity.updateEntity(redBeamer3, 1 / 60);
  if (beamBlue2.hp !== beamBlueHp2 - 1 || redBeamer3.state !== 'recover') problems.push('red-beam-damage-once-recover');

  // Blue beamer beam stops at the first red entity and damages it once.
  fresh();
  G.P.x = 900; G.P.y = 500;
  const beamRed = WH.entity.makeEntity('crawler', 300, 100);
  const blueBeamer = WH.entity.makeEntity('beamer', 100, 100, true);
  beamRed.age = 2; blueBeamer.age = 2;
  blueBeamer.state = 'fire'; blueBeamer.st = 0; blueBeamer.ang = 0;
  G.entities.push(beamRed, blueBeamer);
  const beamRedHp = beamRed.hp;
  WH.entity.updateEntity(blueBeamer, 1 / 60);
  if (beamRed.hp !== beamRedHp - 1 || blueBeamer.state !== 'fire' || !blueBeamer.beamHit ||
      !(blueBeamer.beamLen > 0 && blueBeamer.beamLen < 600) ||
      !G.fx.some(p => p.k === 'sq') || !G.fx.some(p => p.k === 'burst')) {
    problems.push('blue-beam-stops-at-red-contact');
  }
  blueBeamer.st = CFG.beamTime - 0.001;
  WH.entity.updateEntity(blueBeamer, 1 / 60);
  if (beamRed.hp !== beamRedHp - 1 || blueBeamer.state !== 'recover') problems.push('blue-beam-damage-once-recover');

  if (problems.length) {
    console.error('sim.js: deterministic faction checks failed: ' + problems.join(', '));
    process.exit(1);
  }
  console.log('  red/blue faction targeting and combat check: OK');
}

// Deterministic Shifter kit checks: selection/HP, merged dash upgrade, speed,
// Commander fire/size/aura, Gunner heavy AoE, Knight pulse, Necromancer
// homing/conversion/decay/upgrades, and unit definition.
{
  const WH = sim.win.WH, G = sim.G, CFG = WH.CFG;
  const problems = [];
  function fresh(id) {
    WH.game.select(id);
    G.mode = 'play'; G.wins.length = 0; G.entities.length = 0; G.pending.length = 0;
    G.blueShots.length = 0; G.redShots.length = 0; G.fx.length = 0; G.keys = {}; G.t = 0;
    G.P.x = 100; G.P.y = 100; G.P.inv = 0; G.P.hp = G.P.maxHp; G.P.fire = 999; G.dashBuf = 0;
    G.mouse.x = 200; G.mouse.y = 100;
  }
  function bigWindow() {
    G.wins.push(WH.windows.make(0, 0, G.W, G.H, 'live', 0, 30));
  }

  // Unit: 1 Unit = crawler diameter = 2 * S * entityScale.
  if (Math.abs(WH.util.unit() - 2 * G.S * CFG.entityScale) > 1e-12) problems.push('unit');
  // Base tuning: all starting HP -2 (5 -> 3) and base attack speed -25%.
  if (CFG.hp !== 3) problems.push('base-hp');
  if (Math.abs(CFG.fireEvery - 0.28 / 0.75) > 1e-12) problems.push('base-fire-interval');

  // Base attack intervals and per-Shifter attack speed penalties.
  fresh('vanilla'); G.P.fire = 0; WH.player.update(1 / 60);
  if (Math.abs(G.P.fire - CFG.fireEvery) > 1e-9) problems.push('vanilla-fire-rate');
  fresh('speedrunner'); G.P.fire = 0; WH.player.update(1 / 60);
  if (Math.abs(G.P.fire - CFG.fireEvery) > 1e-9) problems.push('speedrunner-fire-rate');
  fresh('necromancer'); G.P.fire = 0; WH.player.update(1 / 60);
  if (Math.abs(G.P.fire - CFG.fireEvery / CFG.shifters.necroFireRateMult) > 1e-9) problems.push('necro-fire-rate');
  fresh('gunner'); G.P.fire = 0; WH.player.update(1 / 60);
  if (Math.abs(G.P.fire - CFG.fireEvery / CFG.shifters.gunnerFireRateMult) > 1e-9) problems.push('gunner-fire-rate');
  fresh('knight'); G.P.fire = 0; WH.player.update(1 / 60);
  if (Math.abs(G.P.fire - CFG.fireEvery / CFG.shifters.knightFireRateMult) > 1e-9) problems.push('knight-fire-rate');

  // Heal plus particle: one fully solid plus per heal, same color as healed
  // entity, 30% larger size range 0.26-0.65 Units.
  fresh('commander');
  const plusUnit = WH.util.unit();
  if (CFG.healPlusCount !== 1 || Math.abs(CFG.healPlusMin - 0.26) > 1e-12 ||
      Math.abs(CFG.healPlusMax - 0.65) > 1e-12) problems.push('heal-plus-config');
  const allyHurt = WH.entity.makeEntity('crawler', G.P.x + 20, G.P.y, true,
    { hpMult: 0.75, dmgMult: 0.75, summoned: true, commanderAlly: true });
  allyHurt.hp = 1; G.entities.push(allyHurt); G.fx.length = 0;
  WH.entity.healBlue(allyHurt, 0.5);
  let healPlus = G.fx.filter(p => p.k === 'plus');
  if (healPlus.length !== 1 || healPlus.some(p => p.c !== WH.pal(true).body ||
      p.s < CFG.healPlusMin * plusUnit - 1e-9 || p.s > CFG.healPlusMax * plusUnit + 1e-9)) {
    problems.push('heal-plus-blue');
  }
  G.fx.length = 0;
  WH.fx.plusBurst(50, 50, WH.pal(false).body);
  healPlus = G.fx.filter(p => p.k === 'plus');
  if (healPlus.length !== 1 || healPlus.some(p => p.c !== WH.pal(false).body ||
      p.s < 0.26 * plusUnit - 1e-9 || p.s > 0.65 * plusUnit + 1e-9)) {
    problems.push('heal-plus-red');
  }

  // All character window ability cooldowns are halved from the original
  // 10s / 12s / 15s.
  if (Math.abs(CFG.abilityCooldowns.extraDash - 5) > 1e-12 ||
      Math.abs(CFG.abilityCooldowns.haste - 6) > 1e-12 ||
      Math.abs(CFG.abilityCooldowns.reinforce - 7.5) > 1e-12) problems.push('ability-cooldowns-halved');
  fresh('speedrunner');
  if (Math.abs(WH.windows.abilityCooldown() - 5) > 1e-12) problems.push('speedrunner-ability-cd');
  fresh('gunner');
  if (Math.abs(WH.windows.abilityCooldown() - 6) > 1e-12) problems.push('gunner-ability-cd');
  fresh('commander');
  if (Math.abs(WH.windows.abilityCooldown() - 7.5) > 1e-12) problems.push('commander-ability-cd');

  // Speedrunner-only upgrade shortens the Extra Dash window-ability cooldown.
  fresh('speedrunner');
  const speedUp = WH.upgrades.CATALOG.find(u => u.id === 'momentum');
  if (!speedUp || speedUp.only !== 'speedrunner') problems.push('speedrunner-dash-upgrade');
  else {
    const cd0 = WH.windows.abilityCooldown();
    speedUp.apply();
    const cd1 = WH.windows.abilityCooldown();
    if (G.U.momentum !== 1 || !(cd1 < cd0) ||
        Math.abs(cd1 / cd0 - (1 - CFG.shifters.speedrunnerAbilityCdStep)) > 1e-12) {
      problems.push('speedrunner-dash-cooldown');
    }
  }
  if ('extraDashRate' in G.U) problems.push('old-extra-dash-weight-state');

  // Character window abilities are created as extra helpful windows on their
  // cooldown instead of being rolled randomly from the Shifter helper pool.
  fresh('speedrunner');
  G.wins.length = 0;
  G.abilityT = 0;
  WH.windows.updateAbility(1 / 60);
  const abilityWin = G.wins.find(w => w.abilityWindow);
  if (!abilityWin || abilityWin.help !== 'extraDash' || G.abilityT <= 0) problems.push('speedrunner-ability-window');
  else if (WH.windows.abilityCooldown() > 0 && Math.abs(G.abilityT - WH.windows.abilityCooldown()) > 1e-9) {
    problems.push('speedrunner-ability-cooldown-reset');
  }
  if (WH.shifters.defs.vanilla.helpers.join(',') !== 'heal,bonusXp' ||
      WH.shifters.defs.speedrunner.helpers.join(',') !== 'heal,bonusXp') problems.push('ability-not-random-pool');

  // Merged dash upgrade: one upgrade, no dashKb; attack and knockback both scale.
  if (WH.upgrades.CATALOG.some(u => u.id === 'dashKb') || !WH.upgrades.CATALOG.some(u => u.id === 'dashAtk')) problems.push('dash-merged-pool');
  if ('dashKb' in G.U) problems.push('dashKb-state');

  // Vanilla/Speedrunner HP and Speedrunner 25% movement bonus.
  fresh('vanilla'); bigWindow(); G.keys.KeyD = true;
  const vx0 = G.P.x;
  WH.player.update(1 / 60);
  const vMove = G.P.x - vx0;
  fresh('speedrunner'); bigWindow(); G.keys.KeyD = true;
  const sx0 = G.P.x;
  WH.player.update(1 / 60);
  const sMove = G.P.x - sx0;
  if (G.P.maxHp !== CFG.hp + CFG.shifters.speedrunnerHpMod) problems.push('speedrunner-hp');
  if (Math.abs(sMove / vMove - CFG.shifters.speedrunnerSpeedMult) > 0.001) problems.push('speedrunner-speed');

  // Stamina dash system: base Shifters have one dash, Speedrunner starts
  // full with two; dashing consumes one and stamina regenerates over time.
  if (CFG.dashCharges !== 1 || WH.shifters.defs.speedrunner.dashCount !== 2) problems.push('dash-charge-config');
  if (Math.abs(CFG.playerOutline - 2.5) > 1e-12) problems.push('player-outline-thickness');
  fresh('vanilla');
  if (G.P.stamina !== 1 || G.P.staminaMax !== 1) problems.push('stamina-vanilla-start');
  fresh('speedrunner');
  if (G.P.stamina !== 2 || G.P.staminaMax !== 2) problems.push('stamina-speedrunner-start');
  else {
    G.P.fire = 999; G.dashBuf = 0.1;
    WH.player.update(1 / 60);
    const afterFirst = G.P.stamina;
    G.P.dashT = 0; G.dashBuf = 0.1;
    WH.player.update(1 / 60);
    if (G.P.dashN !== 2 || !(afterFirst < 1.1) || G.P.stamina >= 1) problems.push('speedrunner-two-dashes');
    G.P.dashT = 0; G.dashBuf = 0.1;
    WH.player.update(1 / 60);
    if (G.P.dashN !== 2) problems.push('stamina-blocks-third-dash');
  }
  fresh('vanilla');
  G.P.fire = 999; G.P.stamina = 0;
  WH.player.update(CFG.dashCooldown / 2);
  if (Math.abs(G.P.stamina - 0.5) > 1e-9) problems.push('stamina-recharge-rate');
  WH.player.update(CFG.dashCooldown / 2 + 0.01);
  if (Math.abs(G.P.stamina - 1) > 1e-9) problems.push('stamina-recharge-cap');
  fresh('vanilla');
  G.U.cd = 0.85; G.P.fire = 999; G.P.stamina = 0;
  WH.player.update(CFG.dashCooldown * 0.85 / 2);
  if (Math.abs(G.P.stamina - 0.5) > 1e-9) problems.push('quick-dash-stamina-rate');
  fresh('vanilla');
  G.P.stamina = 0;
  if (WH.player.staminaFraction() !== 0 || WH.player.outlineColor() !== WH.COL.dark) problems.push('outline-empty');
  G.P.stamina = 0.5;
  if (WH.player.outlineColor() !== WH.COL.dark) problems.push('outline-half-binary');
  G.P.stamina = 0.999;
  if (WH.player.outlineColor() !== WH.COL.dark) problems.push('outline-below-one-binary');
  G.P.stamina = 1;
  if (WH.player.staminaFraction() !== 1 || WH.player.outlineColor() !== '#fff') problems.push('outline-full');
  fresh('speedrunner');
  G.P.stamina = 1;
  if (WH.player.outlineColor() !== '#fff') problems.push('outline-speedrunner-one-charge');
  G.P.stamina = 0.5;
  if (WH.player.outlineColor() !== WH.COL.dark) problems.push('outline-speedrunner-partial');
  fresh('speedrunner');
  G.P.stamina = 1;
  WH.hud.update();
  if (WH.dom.staminaFill.style.width !== '50%' ||
      (WH.dom.staminaSegs.innerHTML.match(/<i /g) || []).length !== 1) problems.push('stamina-hud-two-segments');
  fresh('vanilla');
  WH.hud.update();
  if (WH.dom.staminaFill.style.width !== '100%' || WH.dom.staminaSegs.innerHTML !== '') problems.push('stamina-hud-one-segment');

  // Knight: +2 HP, Dash strike owned, aim-forward tangent AoE hits in front,
  // knocks back, clears red bullets inside, and leaves behind untouched.
  fresh('knight');
  if (G.P.maxHp !== CFG.hp + CFG.shifters.knightHpBonus || G.U.dashAtk !== 1) problems.push('knight-start');
  if (Math.abs(CFG.shifters.knightFireRateMult - 0.5) > 1e-12 ||
      Math.abs(CFG.shifters.knightAoeRadius - 1.4) > 1e-12 ||
      Math.abs(CFG.shifters.knightSizeMult - 1.3) > 1e-12) problems.push('knight-config');
  const unit = WH.util.unit();
  const basePlayerR = G.S * CFG.playerR, knightPlayerR = WH.player.radius();
  if (Math.abs(knightPlayerR / basePlayerR - 1.3) > 1e-12) problems.push('knight-hitbox-size');
  const kR = CFG.shifters.knightAoeRadius * unit, pr = knightPlayerR;
  const kcx = G.P.x + (kR + pr), kcy = G.P.y;
  G.P.fire = 0; G.mouse.x = G.P.x + 100; G.mouse.y = G.P.y;
  const kFront = WH.entity.makeEntity('crawler', kcx + kR * 0.4, kcy);
  const kBack = WH.entity.makeEntity('crawler', G.P.x - 40, G.P.y);
  kFront.hp = kFront.hpMax = 10; kBack.hp = kBack.hpMax = 10;
  const kBullet = { x: kcx, y: kcy, vx: 0, vy: 0 };
  G.entities.push(kFront, kBack); G.redShots.push(kBullet);
  WH.player.update(1 / 60);
  if (!(kFront.hp < 10) || kBack.hp !== 10 || !(kFront.kvx > 0) || G.redShots.length !== 0) problems.push('knight-pulse');
  // Universal Expanded impact upgrade: available to every Shifter and scales
  // bullets, Knight pulses, Gunner heavy blasts, and dash-strike reach.
  const atkUp = WH.upgrades.CATALOG.find(u => u.id === 'atkSize');
  if (!atkUp || atkUp.only) problems.push('attack-size-upgrade-pool');
  else {
    fresh('vanilla');
    const kr0 = WH.player.attackSizeMult(), dr0 = WH.player.dashReach();
    const dd0 = WH.player.dashDistance();
    G.U.dashAtk = 1;
    const drOwned0 = WH.player.dashReach();
    atkUp.apply();
    const kr1 = WH.player.attackSizeMult(), dr1 = WH.player.dashReach();
    if (Math.abs(kr1 - (1 + CFG.attackSizeStep)) > 1e-12 ||
        Math.abs(dr1 / drOwned0 - (1 + CFG.attackSizeStep)) > 1e-12 ||
        Math.abs(drOwned0 - dd0 * CFG.dashRangeFrac) > 1e-9 ||
        Math.abs(dr0 - WH.player.radius() * CFG.dashLegacyMult) > 1e-9) {
      problems.push('attack-size-general');
    }
  }
  fresh('knight');
  const krBase = WH.player.knightRadius();
  atkUp.apply();
  const krUp = WH.player.knightRadius();
  if (Math.abs(krUp / krBase - (1 + CFG.attackSizeStep)) > 1e-12) problems.push('attack-size-knight-pulse');
  fresh('knight');
  G.U.atkSize = 1;
  const kR2 = WH.player.knightRadius(), pr2 = WH.player.radius();
  const kcx2 = G.P.x + (kR2 + pr2), kcy2 = G.P.y;
  G.P.fire = 0; G.mouse.x = G.P.x + 100; G.mouse.y = G.P.y;
  const kFar2 = WH.entity.makeEntity('crawler', kcx2 + kR2 * 0.9, kcy2);
  kFar2.hp = kFar2.hpMax = 10;
  G.entities.push(kFar2);
  WH.player.update(1 / 60);
  if (!(kFar2.hp < 10)) problems.push('attack-size-knight-pulse-hit');

  // Dash-strike reach is a general property: 0.6x the current dash distance
  // when owned (legacy short reach otherwise), scaled by attack size; dash
  // distance itself is 10% longer.
  fresh('knight');
  const kReach = WH.player.dashReach();
  if (Math.abs(CFG.dashLen - 5.25 * 1.1) > 1e-9 ||
      Math.abs(kReach - WH.player.dashDistance() * CFG.dashRangeFrac) > 1e-9) {
    problems.push('dash-reach-distance');
  }
  const savedDash = G.U.dash;
  G.U.dash *= 1.15;
  if (Math.abs(WH.player.dashReach() / WH.player.dashDistance() - CFG.dashRangeFrac) > 1e-12) {
    problems.push('dash-reach-follows-distance');
  }
  G.U.dash = savedDash;
  G.P.dashActive = true; G.P.dashN = 1; G.P.dx = 1; G.P.dy = 0;
  const kCrawlerR = G.S * CFG.entityScale;
  const dHit = WH.entity.makeEntity('crawler', G.P.x + kCrawlerR + kReach * 0.98, G.P.y);
  const dMiss = WH.entity.makeEntity('crawler', G.P.x + kCrawlerR + kReach * 1.02, G.P.y + G.S * 5);
  dHit.hp = dHit.hpMax = 10; dMiss.hp = dMiss.hpMax = 10;
  G.entities.push(dHit, dMiss);
  WH.entity.updateEntity(dHit, 0); WH.entity.updateEntity(dMiss, 0);
  if (!(dHit.hp < 10) || dMiss.hp !== 10) problems.push('knight-dash-reach');

  // Commander: 50% slower fire, no bullet-size buff, proximity aura.
  fresh('commander');
  if ('commanderShotScale' in CFG.shifters) problems.push('commander-shot-scale-config');
  G.P.fire = 0; G.mouse.x = G.P.x + 300; G.mouse.y = G.P.y;
  WH.player.update(1 / 60);
  const cShot = G.blueShots[G.blueShots.length - 1];
  if (!cShot || cShot.scale !== 1 ||
      Math.abs(G.P.fire - CFG.fireEvery * CFG.shifters.commanderFireSlowMult) > 1e-9) problems.push('commander-fire-shot');
  fresh('commander');
  const auraIn = WH.entity.makeEntity('crawler', G.P.x + unit, G.P.y, true, { hpMult: 0.75, dmgMult: 0.75, summoned: true, commanderAlly: true });
  const auraOut = WH.entity.makeEntity('crawler', G.P.x + unit * (CFG.shifters.commanderAuraRadius + 2), G.P.y, true, { hpMult: 0.75, dmgMult: 0.75, summoned: true, commanderAlly: true });
  auraIn.hp = auraOut.hp = 1;
  G.entities.push(auraIn, auraOut);
  WH.entity.commanderAura(1);
  if (Math.abs((auraIn.hp - 1) - CFG.shifters.commanderAuraHeal) > 1e-9 || auraOut.hp !== 1) problems.push('commander-aura');
  if (Math.abs(CFG.shifters.commanderAuraHeal - 1 / 3) > 1e-12) problems.push('commander-aura-rate');

  // Gunner: every 5th player shot is a heavy AoE; detonation radius = 2 Units.
  fresh('gunner');
  G.P.fire = 0; G.mouse.x = G.P.x + 300; G.mouse.y = G.P.y;
  let sawHeavy = -1;
  for (let i = 1; i <= 5; i++) {
    G.blueShots.length = 0; G.P.fire = 0;
    WH.player.update(1 / 60);
    const shot = G.blueShots[G.blueShots.length - 1];
    if (shot && shot.heavy) sawHeavy = i;
  }
  if (sawHeavy !== 5) problems.push('gunner-every-5th');
  fresh('gunner');
  G.blueShots.length = 0;
  const gx = 400, gy = 200, gR = CFG.shifters.gunnerHeavyRadius * unit;
  const gNear = WH.entity.makeEntity('crawler', gx + gR * 0.5, gy);
  const gFar = WH.entity.makeEntity('crawler', gx + gR + unit * 2, gy);
  gNear.hp = gNear.hpMax = 20; gFar.hp = gFar.hpMax = 20;
  G.entities.push(gNear, gFar);
  WH.projectiles.detonateHeavyShot({ x: gx, y: gy });
  if (!(gNear.hp < 20) || gFar.hp !== 20 || !(gNear.kvx > 0)) problems.push('gunner-heavy-aoe');
  fresh('gunner');
  G.U.atkSize = 1;
  G.blueShots.length = 0; G.P.fire = 0; G.mouse.x = G.P.x + 300; G.mouse.y = G.P.y;
  WH.player.update(1 / 60);
  const gShot = G.blueShots[G.blueShots.length - 1];
  if (!gShot || Math.abs(gShot.scale - WH.player.attackSizeMult()) > 1e-12) problems.push('atk-size-bullet-scale');
  G.blueShots.length = 0;
  const atkMult = WH.player.attackSizeMult();
  const gNear2 = WH.entity.makeEntity('crawler', gx + gR * atkMult - unit * 0.2, gy);
  const gFar2 = WH.entity.makeEntity('crawler', gx + gR * atkMult + unit, gy);
  gNear2.hp = gNear2.hpMax = 20; gFar2.hp = gFar2.hpMax = 20;
  G.entities.push(gNear2, gFar2);
  WH.projectiles.detonateHeavyShot({ x: gx, y: gy });
  if (!(gNear2.hp < 20) || gFar2.hp !== 20 || Math.abs(atkMult - 1.5) > 1e-12) problems.push('atk-size-heavy-radius');

  // Heavier hits applies extra damage to dash strikes too.
  fresh('vanilla');
  G.U.dashAtk = 1; G.P.dashActive = true; G.P.dashN = 1; G.P.dx = 1; G.P.dy = 0;
  const dashUnit = WH.util.unit();
  const dmgTarget = WH.entity.makeEntity('crawler', G.P.x + dashUnit, G.P.y);
  const hpBeforeDash = dmgTarget.hp;
  G.entities.push(dmgTarget);
  WH.entity.updateEntity(dmgTarget, 0);
  const dashDamageBase = hpBeforeDash - dmgTarget.hp;
  fresh('vanilla');
  G.U.dmg = 3; G.U.dashAtk = 1; G.P.dashActive = true; G.P.dashN = 1; G.P.dx = 1; G.P.dy = 0;
  const dmgTarget2 = WH.entity.makeEntity('crawler', G.P.x + dashUnit, G.P.y);
  const hpBeforeDash2 = dmgTarget2.hp;
  G.entities.push(dmgTarget2);
  WH.entity.updateEntity(dmgTarget2, 0);
  if (Math.abs((hpBeforeDash2 - dmgTarget2.hp) - (dashDamageBase + 2)) > 1e-9) problems.push('heavier-hits-dash');

  // Necromancer: homing shot turns toward nearest red (halved homing
  // strength), 5 degree spread, 0.75s bullet lifetime; kills raise blue allies
  // at 0.75x base max HP; ally drains max HP per second based on lifetime;
  // upgrades extend lifetime by 0.3s and boost ally health/speed/damage.
  if (Math.abs(CFG.shifters.necroHomeTurn - 1) > 1e-12 ||
      Math.abs(CFG.shifters.necroSpreadDeg - 5) > 1e-12 ||
      Math.abs(CFG.shifters.necroShotLife - 0.75) > 1e-12 ||
      Math.abs(CFG.shifters.necroAllyBaseHpMult - 0.75) > 1e-12) {
    problems.push('necro-config');
  }
  fresh('necromancer');
  WH.projectiles.spawnPlayerShot(100, 100, 1, 0, 0, { homing: true });
  const homeRed = WH.entity.makeEntity('crawler', 300, 20);
  G.entities.push(homeRed);
  WH.projectiles.updateBlueShots(0.05);
  if (!G.blueShots.length || !(G.blueShots[0].vy < 0)) problems.push('necro-homing');
  else {
    const turn = Math.atan2(G.blueShots[0].vy, G.blueShots[0].vx);
    if (Math.abs(turn + CFG.shifters.necroHomeTurn * 0.05) > 1e-6) problems.push('necro-homing-turn');
  }

  fresh('necromancer');
  G.P.fire = 0; G.mouse.x = G.P.x + 100; G.mouse.y = G.P.y; G.blueShots.length = 0;
  const savedRandom = sim.math.random;
  sim.math.random = () => 0;
  WH.player.update(1 / 60);
  sim.math.random = savedRandom;
  const necroShot = G.blueShots[G.blueShots.length - 1];
  if (!necroShot) problems.push('necro-shot-missing');
  else {
    const shotAng = Math.atan2(necroShot.vy, necroShot.vx);
    const wantOff = (CFG.shifters.necroSpreadDeg * Math.PI / 180) / 2;
    if (Math.abs(Math.abs(shotAng) - wantOff) > 1e-6) problems.push('necro-spread');
    if (Math.abs(necroShot.life - CFG.shifters.necroShotLife) > 1e-12) problems.push('necro-life');
    WH.projectiles.updateBlueShots(0.5);
    if (G.blueShots.length !== 1) problems.push('necro-life-early');
    G.fx.length = 0;
    WH.projectiles.updateBlueShots(CFG.shifters.necroShotLife - 0.5 + 0.01);
    if (G.blueShots.length !== 0) problems.push('necro-life-expire');
    const minis = G.fx.filter(p => p.k === 'mini');
    if (!minis.length || minis.length > 4 || minis.some(p => !(p.l > 0 && p.l <= p.l0))) {
      problems.push('necro-expire-particles');
    }
    const miniS = G.S, miniLo = 0.035 * miniS * 1.5, miniHi = 0.065 * miniS * 1.5;
    const spLo = 0.2 * miniS * 1.25, spHi = 0.7 * miniS * 1.25;
    if (minis.some(p => p.s < miniLo - 1e-9 || p.s > miniHi + 1e-9)) problems.push('expire-size');
    if (minis.some(p => {
      const sp = Math.hypot(p.vx, p.vy);
      return sp < spLo - 1e-9 || sp > spHi + 1e-9;
    })) problems.push('expire-spacing');
  }

  fresh('necromancer');
  const victim = WH.entity.makeEntity('crawler', 300, 100);
  G.entities.push(victim);
  const killsBefore = G.kills;
  WH.entity.hurtRed(victim, 99);
  const baseAllyHp = CFG.crawlerHp * CFG.shifters.necroAllyBaseHpMult * WH.shifters.allyHpMult();
  if (!victim.blue || !victim.necroAlly || Math.abs(victim.hp - baseAllyHp) > 1e-12 ||
      Math.abs(victim.hpMax - baseAllyHp) > 1e-12 || G.kills !== killsBefore + 1) problems.push('necro-raise');
  const lifeBase = WH.shifters.allyLife();
  if (Math.abs(lifeBase - CFG.shifters.necroLife) > 1e-12) problems.push('necro-life-base');
  const hpBeforeDecay = victim.hp;
  WH.entity.updateEntity(victim, 1);
  const expectedDrain = victim.hpMax / lifeBase;
  if (Math.abs((hpBeforeDecay - victim.hp) - expectedDrain) > 1e-6) problems.push('necro-decay');
  const lifeUp = WH.upgrades.CATALOG.find(u => u.id === 'necroLife');
  const hasteUp = WH.upgrades.CATALOG.find(u => u.id === 'allyHaste');
  const hpUp = WH.upgrades.CATALOG.find(u => u.id === 'allyHp');
  if (!lifeUp || !hasteUp || !hpUp || lifeUp.only !== 'necromancer') problems.push('necro-upgrades');
  else {
    lifeUp.apply();
    if (Math.abs(WH.shifters.allyLife() - (CFG.shifters.necroLife + CFG.shifters.necroLifeStep)) > 1e-12) problems.push('necro-life-step');
    const hp0 = victim.hpMax, sp0 = victim.speedMult, dm0 = victim.dmgMult;
    hpUp.apply(); hasteUp.apply();
    if (!(victim.hpMax > hp0) || !(victim.speedMult > sp0) || !(victim.dmgMult > dm0)) problems.push('necro-ally-upgrades');
  }
  if (!WH.upgrades.CATALOG.some(u => u.id === 'allyCount' && u.only === 'commander') ||
      !WH.upgrades.CATALOG.some(u => u.id === 'allyTier' && u.only === 'commander')) problems.push('commander-upgrades');
  if (!WH.upgrades.CATALOG.some(u => u.id === 'atkSize' && !u.only)) problems.push('universal-upgrade-pool');

  // Health saturation: full HP keeps full faction colour, 0 HP desaturates
  // body + outline to 15%; glow stays vivid for danger readability.
  fresh('vanilla');
  const satUnit = WH.entity.makeEntity('crawler', 300, 100);
  satUnit.hp = satUnit.hpMax = 4;
  if (Math.abs(WH.entity.healthSat(satUnit) - 1) > 1e-12 ||
      WH.entity.pal(satUnit).body !== WH.pal(false).body) problems.push('saturation-full');
  satUnit.hp = 2;
  const halfPal = WH.entity.pal(satUnit);
  if (Math.abs(WH.entity.healthSat(satUnit) - 0.575) > 1e-12 ||
      halfPal.body === WH.pal(false).body ||
      halfPal.glow !== WH.pal(false).glow) problems.push('saturation-half');
  satUnit.hp = 0;
  if (Math.abs(WH.entity.healthSat(satUnit) - 0.15) > 1e-12 ||
      WH.entity.pal(satUnit).body !== WH.util.desat(WH.pal(false).body, 0.15)) problems.push('saturation-dead');

  // Solid non-glowing hit spill in the damaged entity's current body colour.
  fresh('vanilla');
  const spillTarget = WH.entity.makeEntity('crawler', 300, 100);
  spillTarget.hp = spillTarget.hpMax = 4;
  G.entities.push(spillTarget); G.fx.length = 0;
  WH.entity.hurtRed(spillTarget, 1);
  const spilt = G.fx.filter(f => f.k === 'spill');
  if (spillTarget.hp !== 3 || spilt.length !== 4 ||
      spilt.some(f => f.c !== WH.entity.pal(spillTarget).body) ||
      spilt.some(f => f.s < 0.112 * G.S - 1e-9 || f.s > 0.256 * G.S + 1e-9) ||
      G.fx.some(f => f.k === 'dot')) problems.push('solid-hit-spill');
  // Spill particles shrink to 50% and fade linearly over their lifetime.
  const spillP = { k: 'spill', x: 10, y: 10, vx: 0, vy: 0, l: 0.25, l0: 1, s: 20, drag: 0, c: '#ff0000' };
  G.fx = [spillP];
  sim.ctx.lastArcR = 0; sim.ctx.lastArcAlpha = 1;
  WH.fx.draw();
  if (Math.abs(sim.ctx.lastArcR - (20 * (0.5 + 0.5 * 0.25))) > 1e-9 ||
      Math.abs(sim.ctx.lastArcAlpha - 0.25) > 1e-9) problems.push('spill-shrink-fade');
  spillP.l = 0.0001;
  WH.fx.draw();
  if (Math.abs(sim.ctx.lastArcR - 10) > 0.01 || !(sim.ctx.lastArcAlpha < 0.001)) problems.push('spill-end-half-faded');

  // Dasher phasing: a charging dasher overlaps entities with no separation,
  // while ordinary overlap still separates.
  fresh('vanilla');
  const phaseDasher = WH.entity.makeEntity('dasher', 300, 100);
  phaseDasher.state = 'charge';
  const phaseCrawler = WH.entity.makeEntity('crawler', 300 + phaseDasher.r * 0.5, 100);
  G.entities.push(phaseDasher, phaseCrawler);
  const pdX = phaseDasher.x, pcX = phaseCrawler.x;
  WH.entity.separateEntities();
  if (phaseDasher.x !== pdX || phaseCrawler.x !== pcX) problems.push('dasher-charge-phasing');
  phaseDasher.state = 'chase';
  WH.entity.separateEntities();
  if (phaseDasher.x === pdX && phaseCrawler.x === pcX) problems.push('dasher-separation-after-charge');

  // Dasher dash travel increased 30% (15.21 S), and charging is gated at
  // half of that total travel distance.
  fresh('vanilla');
  if ('dasherRange' in CFG ||
      Math.abs(CFG.dasherDashSpeed * CFG.dasherDashTime - 15.21) > 1e-9) problems.push('dasher-travel-config');
  G.P.x = 100; G.P.y = 300;
  const reachDasher = WH.entity.makeEntity('dasher', 200, 300);
  reachDasher.age = 2; reachDasher.state = 'chase'; reachDasher.dcd = 0;
  const dashTravel = CFG.dasherDashSpeed * CFG.dasherDashTime * G.S;
  G.entities.push(reachDasher);
  G.P.x = reachDasher.x + dashTravel * 0.5 + G.S * 0.5; G.P.y = reachDasher.y;
  WH.entity.updateEntity(reachDasher, 1 / 60);
  if (reachDasher.state !== 'chase') problems.push('dasher-charge-outside-half');
  reachDasher.x = 200; reachDasher.y = 300; reachDasher.state = 'chase'; reachDasher.dcd = 0; reachDasher.ang = 0;
  G.P.x = reachDasher.x + dashTravel * 0.5 - G.S * 0.5; G.P.y = reachDasher.y;
  WH.entity.updateEntity(reachDasher, 1 / 60);
  if (reachDasher.state !== 'charge') problems.push('dasher-charge-inside-half');

  // Dasher post-dash recover starts at dash speed and decelerates smoothly
  // to the slower recovery speed as it steers its heading back toward the
  // target over a randomized 1.5-2s window, curving rather than sliding
  // straight; chase then ramps speed back up to full chase speed.
  fresh('vanilla');
  G.P.x = 100; G.P.y = 100;
  const dasher = WH.entity.makeEntity('dasher', 300, 100);
  dasher.age = 2; dasher.state = 'dash'; dasher.st = CFG.dasherDashTime - 0.001;
  dasher.dvx = CFG.dasherDashSpeed * G.S; dasher.dvy = 0; dasher.ang = 0;
  G.entities.push(dasher);
  WH.entity.updateEntity(dasher, 0.01);
  if (dasher.state !== 'recover' || !(dasher.turnDur >= CFG.dasherTurnMin && dasher.turnDur <= CFG.dasherTurnMax)) {
    problems.push('dasher-recover-start');
  } else {
    dasher.turnDur = 1.5;
    const x0 = dasher.x, a0 = dasher.ang;
    let firstDist = 0, lastDist = 0, lastRecoverStep = 0, midRecoverStep = 0, p10x = 0, p10y = 0, h1 = 0, h2 = 0, a1 = 0;
    for (let i = 0; i < 110 && dasher.state === 'recover'; i++) {
      const px = dasher.x, py = dasher.y;
      WH.entity.updateEntity(dasher, 1 / 60);
      const dist = Math.hypot(dasher.x - px, dasher.y - py);
      lastRecoverStep = dist;
      if (i === 44) midRecoverStep = dist;
      if (i < 5) firstDist += dist;
      if (i >= 85) lastDist += dist;
      if (i === 9) {
        const dx1 = dasher.x - x0, dy1 = dasher.y - 100;
        h1 = Math.atan2(dy1, dx1);
        a1 = dasher.ang; p10x = dasher.x; p10y = dasher.y;
      }
      if (i === 29) {
        const dx2 = dasher.x - p10x, dy2 = dasher.y - p10y;
        h2 = Math.atan2(dy2, dx2);
      }
    }
    const stepCount = 5 / 60;
    const earlySpeed = firstDist / stepCount / G.S;
    const lateSpeed = lastDist / stepCount / G.S;
    const lastRecoverSpeed = lastRecoverStep * 60 / G.S;
    const midRecoverSpeed = midRecoverStep * 60 / G.S;
    const recSpeed = CFG.dasherSpeed * CFG.dasherRecoverSpeedMult;
    const expectedMid = recSpeed + (CFG.dasherDashSpeed - recSpeed) *
      (1 - Math.min(1, 0.5 * CFG.dasherDecelRateMult));
    if (!(firstDist > 0) || !(a1 !== a0) || !(h2 > h1 + 0.05)) problems.push('dasher-recover-curve');
    if (!(earlySpeed > CFG.dasherSpeed * 3) || earlySpeed > CFG.dasherDashSpeed * 1.05 ||
        !(lateSpeed < earlySpeed * 0.5) || Math.abs(lastRecoverSpeed - recSpeed) > 0.1) {
      problems.push('dasher-recover-decel');
    }
    if (Math.abs(CFG.dasherDecelRateMult - 1.6) > 1e-9 ||
        Math.abs(midRecoverSpeed - expectedMid) > 0.15) problems.push('dasher-decel-rate');
    if (dasher.state !== 'chase') problems.push('dasher-recover-finish');
    let chaseFirst = 0, chaseLast = 0;
    for (let i = 0; i < 100 && dasher.state === 'chase'; i++) {
      const px = dasher.x, py = dasher.y;
      WH.entity.updateEntity(dasher, 1 / 60);
      const dist = Math.hypot(dasher.x - px, dasher.y - py);
      if (i < 5) chaseFirst += dist;
      if (i >= 95) chaseLast += dist;
    }
    const firstChaseSpeed = chaseFirst / stepCount / G.S;
    const lastChaseSpeed = chaseLast / stepCount / G.S;
    if (dasher.state !== 'chase' || !(firstChaseSpeed < CFG.dasherSpeed * 0.75) ||
        !(lastChaseSpeed > firstChaseSpeed * 1.25) ||
        Math.abs(lastChaseSpeed - CFG.dasherSpeed) > 0.15) problems.push('dasher-chase-reaccel');
    const toTarget = Math.atan2(G.P.y - dasher.y, G.P.x - dasher.x);
    if (Math.abs(WH.util.wrap(dasher.ang - toTarget)) > 1e-9) problems.push('dasher-chase-facing');

    // Wall crash during recover: deceleration stops immediately, the dasher
    // bounces inward off the wall, and follows its target at recovery speed
    // for the rest of the recovery duration.
    fresh('vanilla');
    G.P.x = 100; G.P.y = G.H / 2;
    const wallDasher = WH.entity.makeEntity('dasher', 100, 100);
    wallDasher.age = 2; wallDasher.state = 'recover'; wallDasher.st = 0;
    wallDasher.turnDur = 1.5; wallDasher.wallBounce = false; wallDasher.ang = 0;
    wallDasher.x = G.W - wallDasher.r - 2; wallDasher.y = G.H / 2;
    G.entities.push(wallDasher);
    WH.entity.updateEntity(wallDasher, 1 / 60);
    if (!wallDasher.wallBounce || wallDasher.state !== 'recover' ||
        wallDasher.x > G.W - wallDasher.r + 1e-9 ||
        Math.abs(WH.util.wrap(wallDasher.ang - Math.PI)) > 1e-6) problems.push('dasher-wall-crash');
    const crashX = wallDasher.x;
    let followDist = 0;
    for (let i = 0; i < 5; i++) {
      const px = wallDasher.x, py = wallDasher.y;
      WH.entity.updateEntity(wallDasher, 1 / 60);
      followDist += Math.hypot(wallDasher.x - px, wallDasher.y - py);
    }
    const followSpeed = followDist / (5 / 60) / G.S;
    if (!(wallDasher.x < crashX) || !wallDasher.wallBounce ||
        Math.abs(followSpeed - recSpeed) > 0.15) problems.push('dasher-wall-follow-speed');
    for (let i = 0; i < 120 && wallDasher.state === 'recover'; i++) WH.entity.updateEntity(wallDasher, 1 / 60);
    if (wallDasher.state !== 'chase' || wallDasher.wallBounce) problems.push('dasher-wall-recover-finish');

    // Mid-dash wall crash also bounces into recovery instead of riding the wall.
    fresh('vanilla');
    G.P.x = 100; G.P.y = G.H / 2;
    const dashWall = WH.entity.makeEntity('dasher', 100, 100);
    dashWall.age = 2; dashWall.state = 'dash'; dashWall.st = 0;
    dashWall.x = G.W - dashWall.r - 2; dashWall.y = G.H / 2;
    dashWall.dvx = CFG.dasherDashSpeed * G.S; dashWall.dvy = 0; dashWall.ang = 0;
    G.entities.push(dashWall);
    WH.entity.updateEntity(dashWall, 1 / 60);
    if (dashWall.state !== 'recover' || !dashWall.wallBounce ||
        dashWall.x > G.W - dashWall.r + 1e-9) problems.push('dasher-wall-dash-crash');
  }

  if (problems.length) {
    console.error('sim.js: deterministic Shifter checks failed: ' + problems.join(', '));
    process.exit(1);
  }
  console.log('  Shifter kits / upgrades / units check: OK');
  WH.game.select('vanilla'); G.mode = 'play';
}

// Deterministic cap/XP/HUD check: +50% red-entity cap ramp, 10% reduced XP
// drops, and the HUD's eligible red-entity count / cap readout.
{
  const WH = sim.win.WH, G = sim.G, CFG = WH.CFG;
  const problems = [];
  WH.game.select('vanilla'); G.mode = 'play';
  if (Math.abs(CFG.capStart - 7.5) > 1e-9 || Math.abs(CFG.capEnd - 30) > 1e-9) problems.push('cap-config');
  if (Math.abs(CFG.xpDropMult - 0.9) > 1e-9) problems.push('xp-mult-config');
  if (Math.abs(WH.xp.dropFor('crawler') - 0.9) > 1e-9 ||
      Math.abs(WH.xp.dropFor('dasher') - 1.8) > 1e-9) problems.push('xp-drop-reduced');

  WH.game.reset();
  G.mode = 'play'; G.wins.length = 0; G.entities.length = 0; G.pending.length = 0;
  G.blueShots.length = 0; G.redShots.length = 0; G.fx.length = 0; G.t = 0;
  if (WH.difficulty.redCap() !== 8) problems.push('cap-start');
  G.lvl = CFG.levelRamp + 1; G.xp = 0;
  if (WH.difficulty.redCap() !== 30) problems.push('cap-end');
  G.lvl = 1; G.xp = 0; G.need = CFG.xpFirstLevel;
  const red = WH.entity.makeEntity('crawler', 200, 100);
  const blue = WH.entity.makeEntity('crawler', 300, 100, true);
  red.age = 2; blue.age = 2;
  G.entities.push(red, blue);
  G.pending.push({ type: 'dasher', x: 400, y: 100, t: 0.5, dur: 1.1 });
  WH.hud.update();
  if (WH.dom.hCap.textContent !== '2 / 8') problems.push('hud-cap:"' + WH.dom.hCap.textContent + '"');
  if (WH.dom.hHp.textContent !== '4 / 4') problems.push('hud-hp:"' + WH.dom.hHp.textContent + '"');
  if (!/<span class="lab">Enemies<\/span>/.test(html) || /Red Entities/.test(html)) problems.push('hud-enemies-label');

  if (problems.length) {
    console.error('sim.js: deterministic cap/XP/HUD check failed: ' + problems.join(', '));
    process.exit(1);
  }
  console.log('  cap (+50%) / XP (-10%) / HUD cap display check: OK');
}

// Deterministic checks of the level-gated picker thresholds (skip on patched variants).
if (!isBeamerVariant && !isStraferVariant) {
  const WH = sim.win.WH;
  const G = sim.G;
  const prevRandom = sim.math.random;
  const saved = { lvl: G.lvl, entities: G.entities, pending: G.pending };
  function pickAt(lvl, r, entities, pending) {
    G.lvl = lvl; G.entities = entities || []; G.pending = pending || [];
    sim.math.random = () => r;
    return WH.spawner.pickType();
  }
  const failures = [];
  function expect(lvl, r, want, entities, pending) {
    const got = pickAt(lvl, r, entities, pending);
    if (got !== want) failures.push('L' + lvl + ' r=' + r + ' -> ' + got + ' (want ' + want + ')');
  }
  expect(1, 0.99, 'crawler');
  expect(2, 0.1, 'dasher'); expect(2, 0.5, 'crawler');
  expect(3, 0.1, 'shooter'); expect(3, 0.3, 'dasher'); expect(3, 0.9, 'crawler');
  expect(4, 0.10, 'beamer'); expect(4, 0.22, 'strafer'); expect(4, 0.40, 'shooter');
  expect(4, 0.70, 'dasher'); expect(4, 0.95, 'crawler');
  expect(4, 0.10, 'strafer', [{ type: 'beamer' }, { type: 'beamer' }]);
  expect(4, 0.20, 'shooter', [{ type: 'beamer' }, { type: 'beamer' }]);
  expect(4, 0.50, 'dasher', [{ type: 'beamer' }, { type: 'beamer' }]);
  expect(4, 0.95, 'crawler', [{ type: 'beamer' }, { type: 'beamer' }]);
  expect(4, 0.10, 'strafer', [{ type: 'beamer' }], [{ type: 'beamer' }]);
  sim.math.random = prevRandom;
  G.lvl = saved.lvl; G.entities = saved.entities; G.pending = saved.pending;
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
if (isStraferVariant && stats.straferSpawned === 0) {
  console.error('sim.js: strafer variant did not spawn any strafers');
  process.exit(1);
}
if (isGunnerVariant && (stats.gunnerSpawned === 0 || stats.gunnerAimFrames === 0 ||
  stats.gunnerFireFrames === 0 || stats.gunnerOvalFrames === 0)) {
  console.error('sim.js: gunner variant did not exercise spawn/aim/fire/oval shots (spawned=' +
    stats.gunnerSpawned + ', aimFrames=' + stats.gunnerAimFrames + ', fireFrames=' +
    stats.gunnerFireFrames + ', ovalFrames=' + stats.gunnerOvalFrames + ')');
  process.exit(1);
}

// Deterministic selection / death transition check: R immediately returns to
// selection (C does nothing), death freezes 1s then spirals away individually
// for 2s (no shape rotation) into an expanding (.7s) gray-window selection
// screen, and picking a Shifter shrinks the selection screen away over 0.5s.
{
  const WH = sim.win.WH, G = sim.G, CFG = WH.CFG, dom = WH.dom;
  const problems = [];
  if (!/class="select-win"/.test(html)) problems.push('select-window-markup');
  if (Math.abs(CFG.deathPause - 1) > 1e-9 || Math.abs(CFG.deathCollapse - 2) > 1e-9 ||
      Math.abs(CFG.selectExpand - 0.7) > 1e-9) problems.push('death-timing-doubled');
  function step(seconds) {
    const n = Math.max(1, Math.ceil(seconds * 60 - 1e-6));
    for (let i = 0; i < n; i++) { sim.advance(1000 / 60); sim.frame(); }
  }
  dom.select.hidden = true; dom.select.className = 'select';
  G.selectPhase = null; G.selectT = 0;
  WH.game.select('vanilla');
  G.mode = 'play'; G.wins.length = 0; G.entities.length = 0; G.fx.length = 0;
  G.t = 5; G.P.inv = 0; G.P.hp = 1; G.P.shield = false;

  // C no longer opens character select.
  sim.keyDown('KeyC'); sim.keyUp('KeyC');
  if (G.mode !== 'play') problems.push('C-removed');

  // Lethal hit freezes gameplay for the death pause (mode over, G.t unchanged).
  const died = WH.player.hurt('contact', null);
  if (!died || G.mode !== 'over' || G.deathT !== 0) problems.push('death-start');
  const tDeath = G.t;
  step(CFG.deathPause - 0.1);
  if (G.mode !== 'over' || G.t !== tDeath) problems.push('death-freeze');
  step(0.2);
  if (G.mode !== 'over' || G.t !== tDeath) problems.push('death-collapse-frozen');

  // Death spiral moves each element's x/y independently with no rotation field.
  const savedDeathT = G.deathT;
  G.deathT = CFG.deathPause + CFG.deathCollapse * 0.5;
  const dp1 = WH.game.deathPlace(100, 100), dp2 = WH.game.deathPlace(860, 500);
  if (!(Math.hypot(dp1.x - G.W / 2, dp1.y - G.H / 2) < Math.hypot(100 - G.W / 2, 100 - G.H / 2)) ||
      !(dp1.scale > 0 && dp1.scale < 1) || 'rot' in dp1 || 'rot' in dp2) {
    problems.push('death-spiral-shape');
  }
  const angDelta = (px, py, dp) => {
    const a0 = Math.atan2(py - G.H / 2, px - G.W / 2);
    const a1 = Math.atan2(dp.y - G.H / 2, dp.x - G.W / 2);
    return Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
  };
  const d1 = angDelta(100, 100, dp1), d2 = angDelta(860, 500, dp2);
  if (Math.abs(d1 - d2) < 1e-6) problems.push('death-spiral-not-rigid');
  G.deathT = savedDeathT;
  step(CFG.deathCollapse - 0.1 + 0.05);
  if (G.mode !== 'select' || dom.select.hidden || dom.select.className.indexOf('expand') < 0) {
    problems.push('death-to-expanding-select');
  }

  // Expansion finishes, then selecting a Shifter shrinks the screen over 0.5s.
  step(CFG.selectExpand + 0.05);
  if (G.mode !== 'select' || dom.select.className !== 'select') problems.push('select-expanded');
  sim.keyDown('Digit1'); sim.keyUp('Digit1');
  if (G.mode !== 'ready' || dom.select.hidden || dom.select.className.indexOf('shrink') < 0) {
    problems.push('select-shrink-start');
  }
  step(CFG.selectShrink - 0.1);
  if (dom.select.hidden) problems.push('select-shrink-early');
  step(0.2);
  if (!dom.select.hidden) problems.push('select-shrink-done');

  // R from play immediately shows the selection screen and resets the run.
  G.mode = 'play'; G.t = 12;
  sim.keyDown('KeyR'); sim.keyUp('KeyR');
  if (G.mode !== 'select' || dom.select.hidden || G.t !== 0 ||
      dom.select.className !== 'select' || G.selectPhase !== null) {
    problems.push('R-to-select');
  }

  if (problems.length) {
    console.error('sim.js: selection/death transition check failed: ' + problems.join(', '));
    process.exit(1);
  }
  console.log('  selection/death transition + R-to-select check: OK');
}

// Deterministic dev-tools check: G opens during play and pauses simulation,
// the panel can be hidden/restored without resuming, summon adds a ready red
// entity at screen center, clear removes red entities/pending/red shots while
// keeping blue units, and G closes/resumes. G is ignored outside play.
{
  const WH = sim.win.WH, G = sim.G, CFG = WH.CFG, dom = WH.dom, els = sim.els;
  const problems = [];
  function step(seconds) {
    const n = Math.max(1, Math.ceil(seconds * 60 - 1e-6));
    for (let i = 0; i < n; i++) { sim.advance(1000 / 60); sim.frame(); }
  }
  if (!/id="devtools"/.test(html) || !/id="devShowBtn"/.test(html) || !/Developer Tools/.test(html)) {
    problems.push('devtools-markup');
  }
  if (!els.devtools || !els.devShow || !els.devShowBtn || !els.devHide || !els.devClear || !els.devSummon) {
    problems.push('devtools-dom-refs');
  }
  if (!/\.dev-body\s*\{[^}]*overflow-y:\s*auto/.test(html)) problems.push('devtools-scroll');
  if (!/\.dev-show\s*\{[^}]*left:\s*0/.test(html)) problems.push('devtools-show-left');

  // Ignored outside play (selection screen).
  G.mode = 'select';
  sim.keyDown('KeyG'); sim.keyUp('KeyG');
  if (G.dev.open || !els.devtools.hidden) problems.push('G-outside-play');

  WH.game.select('vanilla');
  G.mode = 'play'; G.t = 5; G.wins.length = 0; G.entities.length = 0;
  G.pending.length = 0; G.redShots.length = 0; G.blueShots.length = 0; G.fx.length = 0;
  G.P.inv = 0;
  const runner = WH.entity.makeEntity('crawler', 300, 200);
  runner.age = CFG.spawnCooldown;
  G.entities.push(runner);

  // G opens the dev tools and pauses gameplay.
  sim.keyDown('KeyG'); sim.keyUp('KeyG');
  if (!G.dev.open || els.devtools.hidden || !els.devShow.hidden) problems.push('G-opens');
  const tOpen = G.t, rx = runner.x, ry = runner.y;
  sim.keyDown('KeyW'); sim.keyDown('KeyR'); sim.keyUp('KeyR');
  sim.pointerDown(400, 300);
  step(0.5);
  if (G.t !== tOpen || runner.x !== rx || runner.y !== ry) problems.push('paused-simulation');
  if (G.mode !== 'play') problems.push('paused-R-ignored');
  if (G.keys.KeyW) problems.push('paused-input-swallowed');

  // Summon buttons exist for every registered entity type; summon puts a
  // ready red entity at screen center.
  for (const type of Object.keys(WH.entityTypes)) {
    if (els.devSummon.innerHTML.indexOf('data-type="' + type + '"') < 0) problems.push('summon-button-' + type);
  }
  const summoned = WH.devtools.summon('dasher');
  if (!summoned || summoned.type !== 'dasher' || summoned.blue || summoned.x !== G.W / 2 ||
      summoned.y !== G.H / 2 || summoned.age < CFG.spawnCooldown || G.entities.indexOf(summoned) < 0) {
    problems.push('summon-center');
  }
  const summonClick = els.devSummon.listeners.click && els.devSummon.listeners.click[0];
  if (summonClick) {
    summonClick({ target: { closest: () => ({ dataset: { type: 'shooter' } }) } });
    if (!G.entities.some(e => e.type === 'shooter' && !e.blue && e.x === G.W / 2 && e.y === G.H / 2)) {
      problems.push('summon-click');
    }
  }

  // Clear all enemies drops red entities, pending and red shots; keeps blue.
  const blue = WH.entity.makeEntity('crawler', 320, 220, true);
  blue.age = CFG.spawnCooldown;
  G.entities.push(blue);
  G.pending.push({ type: 'crawler', x: 50, y: 50, t: 0, dur: 1 });
  G.redShots.push({ x: 10, y: 10, vx: 1, vy: 0, r: 3, dead: false });
  WH.devtools.clearEnemies();
  if (G.entities.length !== 1 || G.entities[0] !== blue) problems.push('clear-enemies');
  if (G.pending.length !== 0 || G.redShots.length !== 0) problems.push('clear-pending-shots');

  // Hide shows the large restore button while staying paused; restore works.
  const hideClick = els.devHide.listeners.click && els.devHide.listeners.click[0];
  if (!hideClick) problems.push('hide-listener');
  else {
    hideClick();
    if (!G.dev.open || !G.dev.hidden || !els.devtools.hidden || els.devShow.hidden) problems.push('hide-panel');
    step(0.3);
    if (G.t !== tOpen) problems.push('hidden-still-paused');
    const showClick = els.devShowBtn.listeners.click && els.devShowBtn.listeners.click[0];
    if (!showClick) problems.push('show-listener');
    else {
      showClick();
      if (!G.dev.open || G.dev.hidden || els.devtools.hidden || !els.devShow.hidden) problems.push('show-panel');
      step(0.2);
      if (G.t !== tOpen) problems.push('shown-still-paused');
    }
  }

  // G closes and resumes the game.
  sim.keyUp('KeyW');
  sim.keyDown('KeyG'); sim.keyUp('KeyG');
  if (G.dev.open || !els.devtools.hidden || !els.devShow.hidden) problems.push('G-closes');
  step(0.25);
  if (!(G.t > tOpen + 0.15)) problems.push('G-resumes');

  // toSelect() also closes dev tools and clears the overlays.
  WH.devtools.open();
  WH.game.toSelect();
  if (G.dev.open || G.dev.hidden || !els.devtools.hidden || !els.devShow.hidden) problems.push('toSelect-closes-dev');

  if (problems.length) {
    console.error('sim.js: dev-tools check failed: ' + problems.join(', '));
    process.exit(1);
  }
  console.log('  dev-tools toggle / pause / hide / summon / clear check: OK');
}

// Deterministic downloadable upgrade-window checks: catalog tiers/eligibility,
// separate cap/cadence, global 15% size and 6% lifetime, stack-scaled download
// time, download pausing/resuming/completion/expiry, topmost draw layer, and
// universal multishot/homing/splash mechanics.
{
  const WH = sim.win.WH, G = sim.G, CFG = WH.CFG;
  const problems = [];
  function fresh(id) {
    WH.game.select(id || 'vanilla');
    G.mode = 'play'; G.wins.length = 0; G.entities.length = 0; G.pending.length = 0;
    G.blueShots.length = 0; G.redShots.length = 0; G.fx.length = 0; G.ghosts.length = 0;
    G.keys = {}; G.t = 0; G.P.x = 100; G.P.y = 100; G.P.inv = 0; G.P.hp = G.P.maxHp; G.P.fire = 999; G.dashBuf = 0;
    G.mouse.x = 200; G.mouse.y = 100; G.lvl = 1; G.xp = 0; G.need = CFG.xpFirstLevel;
  }

  // CFG tuning + legacy level-up removal.
  if (Math.abs(CFG.windowSizeMult - 0.85) > 1e-12 || Math.abs(CFG.windowLifeMult - 1.06) > 1e-12) {
    problems.push('window-size-life-config');
  }
  const U = CFG.upgrades;
  if (!U || Math.abs(U.minorTime[0] - 1) > 1e-12 || Math.abs(U.minorTime[1] - 1.5) > 1e-12 ||
      Math.abs(U.majorTime[0] - 2.5) > 1e-12 || Math.abs(U.majorTime[1] - 4) > 1e-12 ||
      Math.abs(U.lifeFactor - 0.75) > 1e-12 || Math.abs(U.firstDelay - 6.4) > 1e-12 ||
      Math.abs(U.cooldownStart - 12.8) > 1e-12 || Math.abs(U.cooldownEnd - 7.2) > 1e-12 ||
      U.capStart !== 1 || U.capEnd !== 3 || U.capLevel !== 6) {
    problems.push('upgrade-window-tuning');
  }
  if (Math.abs(CFG.attackSizeStep - 0.5) > 1e-12 ||
      Math.abs(CFG.slowBase - 0.6) > 1e-12 || Math.abs(CFG.slowPerStack - 0.3) > 1e-12 ||
      Math.abs(CFG.slowMax - 0.9) > 1e-12 || Math.abs(CFG.dashDmg - 2) > 1e-12 ||
      Math.abs(CFG.dashKbSpeed - 36) > 1e-12 || Math.abs(CFG.regenHeal - 2) > 1e-12 ||
      Math.abs(CFG.shifters.speedrunnerAbilityCdStep - 0.3) > 1e-12 ||
      Math.abs(CFG.shifters.necroLifeStep - 0.6) > 1e-12 ||
      Math.abs(CFG.shifters.necroAllyHpStep - 0.5) > 1e-12 ||
      Math.abs(CFG.shifters.necroAllyHasteStep - 0.3) > 1e-12 ||
      Math.abs(CFG.shifters.commanderCountStep - 2) > 1e-12 ||
      Math.abs(U.homingTurnStep - 1.0) > 1e-12 ||
      Math.abs(U.splashRadiusUnits - 1.4) > 1e-12 ||
      Math.abs(U.splashRadiusStep - 0.5) > 1e-12 ||
      Math.abs(U.splashDmgFrac - 1.0) > 1e-12 ||
      Math.abs(U.splashDmgStep - 0.2) > 1e-12 ||
      Math.abs(U.splashDmgMax - 1.6) > 1e-12) {
    problems.push('doubled-upgrade-tuning');
  }
  if ('UPGRADES' in WH.xp || 'choose' in WH.xp || 'picks' in G || 'options' in G ||
      /id="lv"/.test(html) || /class="levelup"/.test(html) || /\.levelup\b/.test(html)) {
    problems.push('levelup-removed');
  }

  // Level-based difficulty ramp (not elapsed time).
  fresh('vanilla');
  G.lvl = 1; G.xp = 0; G.need = 3;
  if (Math.abs(WH.difficulty.ramp()) > 1e-12) problems.push('ramp-start');
  G.t = 999;
  G.xp = 0.5;
  if (Math.abs(WH.difficulty.ramp() - (0.5 / 3) / CFG.levelRamp) > 1e-12) problems.push('ramp-xp-fraction');
  G.lvl = 2; G.xp = 0; G.need = 5;
  if (Math.abs(WH.difficulty.ramp() - 1 / CFG.levelRamp) > 1e-12) problems.push('ramp-level');
  G.lvl = CFG.levelRamp + 1; G.xp = 0;
  if (WH.difficulty.ramp() !== 1) problems.push('ramp-cap');
  // Passive addXp levels without any mode/overlay.
  fresh('vanilla');
  const modeBefore = G.mode;
  WH.xp.addXp(CFG.xpFirstLevel / 1.1);
  if (G.lvl !== 2 || G.mode !== modeBefore) problems.push('passive-levelup');
  if (Math.abs(WH.xp.dropFor('crawler') - 0.9) > 1e-9) problems.push('xp-drop');

  // Catalog: expected tiers, universal vs Shifter-exclusive, stack-growth time.
  const cat = WH.upgrades.CATALOG;
  const ids = {};
  for (const d of cat) ids[d.id] = d;
  for (const id of ['fire', 'dmg', 'cd', 'speed', 'dash', 'life', 'slow']) {
    if (!ids[id] || ids[id].tier !== 'minor') problems.push('minor-catalog-' + id);
  }
  for (const id of ['hp', 'atkSize', 'dashAtk', 'regen', 'multiShot', 'homing', 'splash']) {
    if (!ids[id] || ids[id].tier !== 'major') problems.push('major-catalog-' + id);
  }
  if (!ids.multiShot || !ids.homing || !ids.splash || !ids.multiShot.shotOnly || !ids.homing.shotOnly || !ids.splash.shotOnly) {
    problems.push('shot-upgrade-catalog');
  }
  for (const id of ['momentum', 'allyHp', 'allyHaste', 'necroLife', 'allyCount', 'allyTier']) {
    if (!ids[id] || !ids[id].only) problems.push('shifter-upgrade-catalog-' + id);
  }
  const fireDef = ids.fire, dmgDef = ids.dmg;
  const baseT = 2.4;
  if (Math.abs(WH.upgrades.windowTime(fireDef, baseT, 0) - baseT) > 1e-12 ||
      Math.abs(WH.upgrades.windowTime(fireDef, baseT, 1) - baseT * U.stackTimeMult) > 1e-12 ||
      Math.abs(WH.upgrades.windowTime(fireDef, baseT, 20) - baseT * U.stackTimeCap) > 1e-12) {
    problems.push('upgrade-stack-duration');
  }

  // Offers respect level gates, max stacks, duplicates, and Knight pulse exclusion.
  fresh('vanilla');
  G.lvl = 1;
  if (WH.upgrades.rollOffer(['fire', 'dmg', 'cd', 'speed', 'dash', 'life', 'slow', 'hp']) !== null) {
    problems.push('offer-level-gate');
  }
  G.lvl = 10; G.U.n.fire = fireDef.maxStacks;
  for (let i = 0; i < 80; i++) {
    const offer = WH.upgrades.rollOffer();
    if (!offer || offer.id === 'fire') { problems.push('offer-max-stack'); break; }
  }
  fresh('knight');
  G.lvl = 10;
  for (let i = 0; i < 120; i++) {
    const offer = WH.upgrades.rollOffer();
    if (!offer) { problems.push('offer-empty'); break; }
    if (offer.id === 'multiShot' || offer.id === 'homing' || offer.id === 'splash') {
      problems.push('offer-pulse-shot-only'); break;
    }
  }
  const dup = WH.upgrades.rollOffer(['dmg', 'hp']);
  if (dup && (dup.id === 'dmg' || dup.id === 'hp')) problems.push('offer-duplicate');
  if (WH.upgrades.eligible(ids.momentum) || WH.upgrades.eligible(ids.allyHp)) {
    problems.push('offer-exclusive-shifter');
  }

  // Spawn: separate cap, scaled size/lifetime, global +6% lifetime.
  fresh('vanilla');
  G.lvl = 1; G.xp = 0;
  const savedR = sim.math.random;
  sim.math.random = () => 0.5;
  try {
    const ok = WH.windows.spawnUpgradeWindow();
    const w = G.wins[G.wins.length - 1];
    if (!ok || !w || !w.upgrade || !w.upgradeOrigin || w.phase !== 'tele') problems.push('upgrade-window-spawn');
    else {
      const wantBase = w.upgrade.tier === 'major' ? 3.25 : 1.25;
      if (Math.abs(w.upgrade.total - wantBase) > 1e-9 ||
          Math.abs(w.upgrade.baseTime - wantBase) > 1e-9) problems.push('upgrade-download-time');
      const gray = 6.5 * CFG.newLifeMult * CFG.windowLifeMult;
      const wantLife = gray + w.upgrade.total * U.lifeFactor * CFG.windowLifeMult;
      if (Math.abs(w.liveDur - wantLife) > 1e-9) problems.push('upgrade-lifetime');
      if (Math.abs(w.w - 0.3 * G.W * CFG.windowSizeMult) > 1e-9 ||
          Math.abs(w.h - 0.3 * G.H * CFG.windowSizeMult) > 1e-9) problems.push('upgrade-window-size');
      if (Math.abs(w.teleDur - CFG.teleStart) > 1e-9) problems.push('upgrade-tele');
      if (WH.windows.upgradeTarget() !== 1 || WH.windows.upgradeCount() !== 1) problems.push('upgrade-target-start');
      if (WH.windows.spawnUpgradeWindow()) problems.push('upgrade-cap-start');
    }
  } finally { sim.math.random = savedR; }

  // Normal window size/lifetime also uses both global multipliers.
  fresh('vanilla');
  sim.math.random = () => 0.5;
  try {
    const ok = WH.windows.spawnWindow();
    const nw = G.wins[G.wins.length - 1];
    const gray = 6.5 * CFG.newLifeMult * CFG.windowLifeMult;
    if (!ok || !nw) problems.push('normal-window-spawn');
    else {
      if (Math.abs(nw.w - 0.3 * G.W * CFG.windowSizeMult) > 1e-9 ||
          Math.abs(nw.h - 0.3 * G.H * CFG.windowSizeMult) > 1e-9) problems.push('normal-window-size');
      if (Math.abs(nw.liveDur - gray) > 1e-9) problems.push('normal-window-lifetime');
    }
  } finally { sim.math.random = savedR; }

  // Upgrade cadence/target scale with level progress and stay separate from the
  // normal-window cap; ability window lifetime gets the global +6%.
  fresh('vanilla');
  const coolLow = WH.windows.upgradeCooldown();
  if (WH.windows.upgradeTarget() !== 1) problems.push('upgrade-target-l1');
  G.lvl = 5;
  if (WH.windows.upgradeTarget() !== 2) problems.push('upgrade-target-l5');
  G.lvl = 6;
  if (WH.windows.upgradeTarget() !== 3) problems.push('upgrade-target-l6');
  G.lvl = CFG.levelRamp + 1;
  if (WH.windows.upgradeTarget() !== U.capEnd || !(WH.windows.upgradeCooldown() < coolLow)) {
    problems.push('upgrade-rarity-cadence-ramp');
  }
  // Spawn up to the separate upgrade cap, then verify normal windows still fill to target.
  for (let i = 0; i < 60 && WH.windows.upgradeCount() < U.capEnd; i++) WH.windows.spawnUpgradeWindow();
  if (WH.windows.upgradeCount() !== U.capEnd || WH.windows.spawnUpgradeWindow()) problems.push('upgrade-cap-ramp');
  const normalTarget = WH.difficulty.target();
  for (let i = 0; i < 80; i++) WH.windows.spawnWindow();
  let normalN = 0, upgradeN = 0;
  for (const w of G.wins) {
    if (w.upgradeOrigin) upgradeN++;
    else if (!w.redOrigin && !w.abilityWindow && !w.upgrade) normalN++;
  }
  if (normalN < normalTarget - 1 || upgradeN !== U.capEnd) problems.push('separate-window-caps');
  fresh('speedrunner');
  G.abilityT = 0;
  sim.math.random = () => 0.5;
  try {
    WH.windows.updateAbility(1 / 60);
    const aw = G.wins.find(w => w.abilityWindow);
    if (!aw || Math.abs(aw.liveDur - CFG.abilityWindowLife * CFG.windowLifeMult) > 1e-9) problems.push('ability-window-lifetime');
  } finally { sim.math.random = savedR; }

  // Download progress: accumulates while overlapping, pauses off-window,
  // completes once, and the consumed window remains as a gray extra window.
  fresh('vanilla');
  const def = WH.upgrades.get('dmg');
  const w = WH.windows.make(100, 100, 200, 200, 'live', 0, 30, false, null);
  w.upgradeOrigin = true;
  w.upgrade = { id: 'dmg', def, tier: 'minor', baseTime: 2, total: 2, progress: 0, started: false, active: false };
  G.wins.push(w);
  G.U.dmg = 1; G.U.n = {};
  G.P.x = 150; G.P.y = 150;
  WH.upgrades.update(1);
  if (!w.upgrade || Math.abs(w.upgrade.progress - 1) > 1e-9 || !w.upgrade.active || !w.upgrade.started) {
    problems.push('download-progress');
  }
  G.P.x = 600; G.P.y = 500;
  WH.upgrades.update(1);
  if (!w.upgrade || Math.abs(w.upgrade.progress - 1) > 1e-9 || w.upgrade.active) problems.push('download-pause');
  G.P.x = 150; G.P.y = 150;
  WH.upgrades.update(1);
  if (w.upgrade || !w.used || !w.upgradeOrigin || G.U.dmg !== 3 || G.U.n.dmg !== 1) problems.push('download-complete');
  const toast = G.fx.find(p => p.k === 'text');
  if (!toast || toast.text !== '+2 damage' || toast.c !== WH.COL.upgLoad) problems.push('upgrade-toast');
  WH.upgrades.update(1);
  if (G.U.n.dmg !== 1 || G.U.dmg !== 3) problems.push('download-once');
  // Upgrade-window lifetime freezes while actively downloading, even past its
  // liveDur, and resumes decaying once the player leaves.
  fresh('vanilla');
  G.lvl = 10;
  const dlWin = WH.windows.make(100, 100, 200, 200, 'live', 0, 1, false, null);
  dlWin.upgradeOrigin = true;
  dlWin.upgrade = { id: 'dmg', def, tier: 'minor', baseTime: 30, total: 30, progress: 0, started: false, active: false };
  const dlKeep1 = WH.windows.make(400, 100, 80, 80, 'live', 0, 100, false, null);
  const dlKeep2 = WH.windows.make(400, 300, 80, 80, 'live', 0, 100, false, null);
  G.wins.push(dlWin, dlKeep1, dlKeep2);
  G.lastBlink = -1000;
  G.P.x = 150; G.P.y = 150;
  for (let i = 0; i < 20; i++) { WH.windows.update(0.1); WH.upgrades.update(0.1); }
  if (dlWin.phase !== 'live' || Math.abs(dlWin.lifeAge) > 1e-9 || !dlWin.upgrade ||
      Math.abs(dlWin.upgrade.progress - 2) > 1e-9 || !dlWin.upgrade.active) {
    problems.push('download-lifetime-pause');
  }
  G.P.x = 600; G.P.y = 500;
  let dlLeftLive = false;
  for (let i = 0; i < 20 && !dlLeftLive; i++) {
    WH.windows.update(0.1); WH.upgrades.update(0.1);
    dlLeftLive = dlWin.phase !== 'live';
  }
  if (!dlLeftLive || !(dlWin.lifeAge >= 1 - 1e-9) || Math.abs(dlWin.upgrade.progress - 2) > 1e-9) {
    problems.push('download-lifetime-resume');
  }
  // Doubled upgrade strength and stat-change summaries.
  fresh('vanilla');
  G.lvl = 10;
  const hpBefore = G.P.maxHp, hpMsg = WH.upgrades.get('hp').apply();
  if (G.P.maxHp !== hpBefore + 4 || hpMsg !== '+4 max HP') problems.push('upgrade-hp-doubled');
  G.P.hp = 1;
  const regenMsg = WH.upgrades.get('regen').apply();
  if (regenMsg !== '+2hp/8s' || Math.abs(WH.player.regenInterval() - 8) > 1e-12) problems.push('upgrade-regen-doubled');
  G.P.fire = 999; G.P.hp = 1; G.P.regenT = 0.01;
  WH.player.update(0.02);
  if (G.P.hp !== 3) problems.push('regen-heals-2');
  const speedMsg = WH.upgrades.get('speed').apply();
  if (Math.abs(G.U.speed - 1.24) > 1e-12 || speedMsg !== '+2.6 speed') problems.push('upgrade-speed-doubled');
  const multiMsg = WH.upgrades.get('multiShot').apply();
  if (G.U.multiShot !== 2 || multiMsg !== '+2 projectiles') problems.push('upgrade-multishot-doubled');
  const slowMsg = WH.upgrades.get('slow').apply();
  if (slowMsg !== '-60% enemy speed') problems.push('upgrade-slow-doubled');
  // Other doubled minor/major upgrades report concrete stat changes.
  fresh('vanilla');
  if (WH.upgrades.get('fire').apply() !== '+40% attack speed' || Math.abs(G.U.fire - 1.4) > 1e-12) {
    problems.push('upgrade-fire-doubled');
  }
  if (WH.upgrades.get('cd').apply() !== '-30% dash recharge' || Math.abs(G.U.cd - 0.7) > 1e-12) {
    problems.push('upgrade-cd-doubled');
  }
  if (WH.upgrades.get('dash').apply() !== '+30% dash distance' || Math.abs(G.U.dash - 1.3) > 1e-12) {
    problems.push('upgrade-dash-doubled');
  }
  const lifeWin = WH.windows.make(0, 0, 10, 10, 'live', 0, 10, false, null);
  const lifeBefore = lifeWin.liveDur;
  G.wins.push(lifeWin);
  if (WH.upgrades.get('life').apply() !== '+50% window life' ||
      Math.abs(G.U.life - 1.5) > 1e-12 ||
      Math.abs(lifeWin.liveDur / lifeBefore - 1.5) > 1e-12) problems.push('upgrade-life-doubled');
  if (WH.upgrades.get('atkSize').apply() !== '+50% attack size' ||
      Math.abs(WH.player.attackSizeMult() - 1.5) > 1e-12) problems.push('upgrade-atksize-doubled');
  if (WH.upgrades.get('dashAtk').apply() !== '+2 dash damage & knockback' ||
      G.U.dashAtk !== 1) problems.push('upgrade-dashatk-doubled');
  if (WH.upgrades.get('homing').apply() !== '+1 rad/s homing' ||
      G.U.homing !== 1) problems.push('upgrade-homing-doubled');
  if (WH.upgrades.get('splash').apply() !== 'Splash 1.4u, 100% dmg' ||
      G.U.splash !== 1) problems.push('upgrade-splash-doubled');
  fresh('speedrunner');
  if (WH.upgrades.get('momentum').apply() !== '-30% Extra Dash cooldown' ||
      G.U.momentum !== 1) problems.push('upgrade-momentum-doubled');
  fresh('necromancer');
  if (WH.upgrades.get('necroLife').apply() !== '+0.6s ally lifetime' ||
      Math.abs(WH.shifters.allyLife() - (CFG.shifters.necroLife + 0.6)) > 1e-12) {
    problems.push('upgrade-necrolife-doubled');
  }
  if (WH.upgrades.get('allyHp').apply() !== '+50% ally health' ||
      Math.abs(WH.shifters.allyHpMult() - 1.5) > 1e-12) problems.push('upgrade-allyhp-doubled');
  if (WH.upgrades.get('allyHaste').apply() !== '+30% ally speed & dmg' ||
      Math.abs(WH.shifters.allyHasteMult() - 1.3) > 1e-12) problems.push('upgrade-allyhaste-doubled');
  fresh('commander');
  if (WH.upgrades.get('allyCount').apply() !== '+2 reinforcements' ||
      G.U.allyCount !== 1) problems.push('upgrade-allycount-doubled');
  if (WH.upgrades.get('allyTier').apply() !== '+2 reinforcement tiers' ||
      G.U.allyTier !== 2) problems.push('upgrade-allytier-doubled');
  // Green floating stat text follows the player and renders above them.
  G.fx.length = 0;
  WH.fx.floatText('+2 damage', WH.COL.upgLoad);
  G.P.x = 250; G.P.y = 180;
  WH.fx.update(0.1);
  const ft = G.fx.find(p => p.k === 'text');
  if (!ft || ft.x !== 250 || ft.y !== 180) problems.push('float-text-follow');
  sim.ctx.texts.length = 0;
  WH.fx.draw();
  if (!sim.ctx.texts.includes('+2 damage')) problems.push('float-text-draw');

  // Download label appears only while active with remaining time; pausing keeps progress and bar.
  fresh('vanilla');
  const wl = WH.windows.make(100, 100, 220, 180, 'live', 0, 10, false, null);
  wl.upgradeOrigin = true;
  wl.upgrade = { id: 'dmg', def, tier: 'minor', baseTime: 2, total: 2, progress: 0.75, started: true, active: true };
  sim.ctx.texts.length = 0;
  WH.windows.draw(wl);
  if (!sim.ctx.texts.some(t => /^downloading \(\d+\.\d+s\)$/.test(t)) || !(sim.ctx.lastArcR > 0)) problems.push('downloading-label');
  wl.upgrade.active = false;
  wl.age = 1;
  sim.ctx.texts.length = 0;
  WH.windows.draw(wl);
  if (sim.ctx.texts.some(t => t.includes('downloading')) || !sim.ctx.texts.some(t => /s left$/.test(t)) ||
      Math.abs(wl.upgrade.progress - 0.75) > 1e-12) problems.push('paused-loading-state');

  // Expiry discards unfinished progress without applying the upgrade.
  fresh('vanilla');
  const we = WH.windows.make(100, 100, 200, 200, 'live', 0, 5, false, null);
  we.upgradeOrigin = true;
  we.upgrade = { id: 'dmg', def, tier: 'minor', baseTime: 5, total: 5, progress: 0, started: false, active: false };
  G.wins.push(we);
  G.P.x = 150; G.P.y = 150;
  WH.upgrades.update(1);
  we.phase = 'blink'; we.age = 0; we.blinkDur = 0.2;
  WH.windows.update(0.3);
  WH.upgrades.update(10);
  if (G.wins.indexOf(we) >= 0 || G.U.n.dmg || G.U.dmg !== 1) problems.push('download-expiry');

  // Draw layering: unfinished upgrade windows draw after all ordinary windows.
  fresh('vanilla');
  const wn = WH.windows.make(0, 0, 50, 50, 'live', 0, 30, false, null);
  const wt = WH.windows.make(60, 0, 50, 50, 'tele', 1, 30, false, null);
  const ut = WH.windows.make(120, 0, 50, 50, 'tele', 1, 30, false, null);
  ut.upgradeOrigin = true;
  ut.upgrade = { id: 'dmg', def, tier: 'minor', baseTime: 2, total: 2, progress: 0, started: false, active: false };
  const ul = WH.windows.make(180, 0, 50, 50, 'live', 0, 30, false, null);
  ul.upgradeOrigin = true;
  ul.upgrade = { id: 'hp', def: WH.upgrades.get('hp'), tier: 'major', baseTime: 5, total: 5, progress: 0, started: false, active: false };
  G.wins.push(wn, wt, ut, ul);
  const seenOrder = [];
  const origDrawWin = WH.windows.draw;
  WH.windows.draw = win => { seenOrder.push(win); };
  try { WH.game.draw(); } finally { WH.windows.draw = origDrawWin; }
  const ix = o => seenOrder.indexOf(o);
  if (ix(wn) < 0 || ix(wt) < 0 || ix(ul) < 0 || ix(ut) < 0 ||
      !(ix(wn) < ix(wt) && ix(wt) < ix(ul) && ix(ul) < ix(ut))) problems.push('upgrade-top-layer');

  // Universal shot upgrades: Multishot fans two projectiles ±half-step;
  // Homing adds universal turn rate (Necromancer keeps its baseline);
  // Splash damages nearby secondary red entities on impact.
  fresh('vanilla');
  WH.upgrades.get('multiShot').apply(); G.P.fire = 0; G.mouse.x = G.P.x + 100; G.mouse.y = G.P.y;
  const savedR2 = sim.math.random;
  sim.math.random = () => 0.5;
  try { WH.player.update(1 / 60); } finally { sim.math.random = savedR2; }
  if (G.U.multiShot !== 2 || G.blueShots.length !== 3) problems.push('multishot-count');
  else {
    const a0 = Math.atan2(G.blueShots[0].vy, G.blueShots[0].vx);
    const a1 = Math.atan2(G.blueShots[1].vy, G.blueShots[1].vx);
    const a2 = Math.atan2(G.blueShots[2].vy, G.blueShots[2].vx);
    const expected = U.multishotSpreadDeg * Math.PI / 180;
    if (Math.abs(Math.abs(a1 - a0) - expected) > 1e-6 ||
        Math.abs(Math.abs(a2 - a1) - expected) > 1e-6) problems.push('multishot-spread');
  }
  fresh('vanilla');
  if (WH.player.shotHomingTurn() !== 0) problems.push('homing-base');
  G.U.homing = 2;
  if (Math.abs(WH.player.shotHomingTurn() - 2 * U.homingTurnStep) > 1e-12) problems.push('homing-upgrade-turn');
  fresh('necromancer');
  G.U.homing = 1;
  if (Math.abs(WH.player.shotHomingTurn() - (CFG.shifters.necroHomeTurn + U.homingTurnStep)) > 1e-12) {
    problems.push('homing-necro-stack');
  }

  fresh('vanilla');
  G.U.splash = 1; G.U.dmg = 1;
  const sPrimary = WH.entity.makeEntity('crawler', 110, 100);
  const sSecond = WH.entity.makeEntity('crawler', 124, 100);
  sPrimary.hp = sPrimary.hpMax = 10; sSecond.hp = sSecond.hpMax = 10;
  G.entities.push(sPrimary, sSecond);
  WH.projectiles.spawnPlayerShot(100, 100, 1, 0, 0, {});
  WH.projectiles.updateBlueShots(0.01);
  const splashFrac = Math.min(U.splashDmgMax, U.splashDmgFrac);
  if (!(sPrimary.hp < 10) || Math.abs((10 - sSecond.hp) - 1 * splashFrac) > 1e-9) problems.push('splash-rounds');

  // Mystery windows: 25% of upgrade spawns, 3 unique eligible offers locked
  // at spawn, completed by download, then a paused 3-card picker (keyboard or
  // click) applies exactly one chosen upgrade.
  if (Math.abs(U.mysteryChance - 0.25) > 1e-12 || U.mysteryChoices !== 3 ||
      !Array.isArray(U.mysteryTime) || Math.abs(U.mysteryTime[0] - 1.5) > 1e-12 ||
      Math.abs(U.mysteryTime[1] - 2.5) > 1e-12) {
    problems.push('mystery-tuning');
  }
  fresh('knight');
  G.lvl = 10;
  for (let i = 0; i < 40; i++) {
    const mOffer = WH.upgrades.rollMysteryOffer();
    if (!mOffer || !mOffer.mystery || mOffer.id !== 'mystery' || !mOffer.def || mOffer.def.icon !== 'mystery' ||
        !Array.isArray(mOffer.choices) || mOffer.choices.length !== 3) {
      problems.push('mystery-offer-shape'); break;
    }
    const seenIds = {};
    for (const c of mOffer.choices) {
      if (seenIds[c.id]) { problems.push('mystery-offer-duplicate'); break; }
      seenIds[c.id] = true;
      if (!WH.upgrades.eligible(c.def)) problems.push('mystery-offer-ineligible');
      if (c.id === 'multiShot' || c.id === 'homing' || c.id === 'splash') problems.push('mystery-offer-pulse-shot-only');
    }
    if (mOffer.baseTime < 1.5 - 1e-12 || mOffer.baseTime > 2.5 + 1e-12 ||
        mOffer.total < mOffer.baseTime - 1e-12 || mOffer.total > mOffer.baseTime * U.stackTimeCap + 1e-12) {
      problems.push('mystery-offer-time'); break;
    }
  }
  fresh('vanilla');
  G.lvl = 10;
  const mOfferEx = WH.upgrades.rollMysteryOffer(['dmg', 'hp']);
  if (!mOfferEx || mOfferEx.choices.some(c => c.id === 'dmg' || c.id === 'hp')) problems.push('mystery-offer-exclude');

  // Only one eligible upgrade remains at level 1 -> fallback to a normal window.
  fresh('vanilla');
  G.lvl = 1;
  for (const id of ['fire', 'dmg', 'cd', 'speed', 'dash']) G.U.n[id] = WH.upgrades.get(id).maxStacks;
  const mysterySavedR = sim.math.random;
  try {
    let chanceRoll = true;
    sim.math.random = () => { if (chanceRoll) { chanceRoll = false; return 0.1; } return 0.5; };
    const fallOk = WH.windows.spawnUpgradeWindow();
    const fallWin = G.wins[G.wins.length - 1];
    if (!fallOk || !fallWin || !fallWin.upgrade || fallWin.upgrade.mystery || fallWin.upgrade.id !== 'life') {
      problems.push('mystery-fallback');
    }
  } finally { sim.math.random = mysterySavedR; }

  // Spawn a mystery on the 25% roll, then a normal window must avoid all three offered ids.
  fresh('vanilla');
  G.lvl = CFG.levelRamp + 1;
  try {
    let mSeed = 0x51F15EED >>> 0, mChance = null;
    sim.math.random = () => {
      if (mChance !== null) { const v = mChance; mChance = null; return v; }
      mSeed = (mSeed * 1664525 + 1013904223) >>> 0;
      return mSeed / 4294967296;
    };
    mChance = 0.1;                                             // force the mystery window roll
    const myOk = WH.windows.spawnUpgradeWindow();
    const myWin = G.wins[G.wins.length - 1];
    if (!myOk || !myWin || !myWin.upgrade || !myWin.upgrade.mystery || myWin.upgrade.choices.length !== 3 ||
        !myWin.upgradeOrigin || myWin.phase !== 'tele') {
      problems.push('mystery-spawn');
    } else {
      if (myWin.upgrade.baseTime < 1.5 - 1e-12 || myWin.upgrade.baseTime > 2.5 + 1e-12 ||
          Math.abs(myWin.upgrade.total - myWin.upgrade.baseTime) > 1e-9) {
        problems.push('mystery-window-time');
      }
      const grayPart = myWin.liveDur - myWin.upgrade.total * U.lifeFactor * CFG.windowLifeMult;
      const grayLo = CFG.liveEnd[0] * CFG.newLifeMult * CFG.windowLifeMult;
      const grayHi = CFG.liveEnd[1] * CFG.newLifeMult * CFG.windowLifeMult;
      if (grayPart < grayLo - 1e-9 || grayPart > grayHi + 1e-9) {
        problems.push('mystery-window-lifetime');
      }
      mChance = 0.5;                                           // next roll is a regular offer
      const regOk = WH.windows.spawnUpgradeWindow();
      const regWin = G.wins[G.wins.length - 1];
      if (!regOk || !regWin || !regWin.upgrade || regWin.upgrade.mystery) {
        problems.push('mystery-next-regular');
      } else {
        const offeredIds = myWin.upgrade.choices.map(c => c.id);
        if (offeredIds.indexOf(regWin.upgrade.id) >= 0) problems.push('mystery-active-offer-exclusion');
      }
      if (WH.windows.upgradeCount() !== G.wins.filter(q => q.upgrade && q.phase !== 'dead').length) {
        problems.push('mystery-counts-toward-cap');
      }
      // TAG / title and content draw as MYSTERY with its canvas icon glyph.
      myWin.phase = 'live'; myWin.age = 0.2;
      sim.ctx.texts.length = 0;
      WH.windows.draw(myWin);
      if (!sim.ctx.texts.includes('MYSTERY') || !sim.ctx.texts.includes('Mystery upgrade')) problems.push('mystery-title-draw');
    }
  } finally { sim.math.random = mysterySavedR; }

  // Download completion opens the paused 3-card picker; only then does a
  // choice apply once, consume the window, and close the overlay.
  fresh('vanilla');
  G.lvl = 10;
  const pickOffer = WH.upgrades.rollMysteryOffer();
  const pickWin = WH.windows.make(100, 100, 200, 200, 'live', 0, 30, false, null);
  pickWin.upgradeOrigin = true;
  pickWin.upgrade = pickOffer;
  G.wins.push(pickWin);
  G.P.x = 150; G.P.y = 150; G.fx.length = 0;
  const pickTotal = pickOffer.total;
  WH.upgrades.update(pickTotal - 0.5);
  if (WH.upgrades.isPicking() || !pickWin.upgrade || pickWin.upgrade.progress < pickTotal - 0.6 ||
      pickWin.upgrade.progress > pickTotal - 0.4) {
    problems.push('mystery-picker-early');
  }
  WH.upgrades.update(1);
  if (!WH.upgrades.isPicking() || !G.mystery || G.mystery.win !== pickWin || G.mystery.choices.length !== 3 ||
      !pickWin.upgrade || pickWin.upgrade.progress !== pickTotal || pickWin.used || pickWin.upgrade.active ||
      WH.dom.mystery.hidden || (WH.dom.mysteryCards.innerHTML.match(/mystery-card/g) || []).length !== 3) {
    problems.push('mystery-picker-open');
  }
  if (Object.keys(G.U.n).some(k => G.U.n[k] > 0)) problems.push('mystery-applies-before-choice');
  // Gameplay is paused while the picker is open: frame loop does not advance G.t.
  G.mode = 'play';
  const pickT0 = G.t;
  sim.advance(1000 / 60);
  sim.frame();
  if (G.t !== pickT0 || !WH.upgrades.isPicking()) problems.push('mystery-pauses-gameplay');
  // Keyboard 2 chooses the middle card.
  const keyChoice = G.mystery.choices[1];
  sim.keyDown('Digit2'); sim.keyUp('Digit2');
  if (WH.upgrades.isPicking() || G.mystery || !WH.dom.mystery.hidden || pickWin.upgrade || !pickWin.used ||
      !pickWin.upgradeOrigin || G.U.n[keyChoice.id] !== 1) {
    problems.push('mystery-keyboard-choice');
  }
  if (!G.fx.some(p => p.k === 'text' && p.c === WH.COL.upgLoad)) problems.push('mystery-choice-toast');
  const chosenStacksAfter = G.U.n[keyChoice.id];
  sim.keyDown('Digit3'); sim.keyUp('Digit3');
  if (G.U.n[keyChoice.id] !== chosenStacksAfter ||
      Object.keys(G.U.n).reduce((a, k) => a + G.U.n[k], 0) !== 1) {
    problems.push('mystery-choice-once');
  }

  // Clicking the third card also works, and R closes the picker on reset.
  fresh('vanilla');
  G.lvl = 10;
  const clickOffer = WH.upgrades.rollMysteryOffer();
  const clickWin = WH.windows.make(100, 100, 200, 200, 'live', 0, 30, false, null);
  clickWin.upgradeOrigin = true;
  clickWin.upgrade = clickOffer;
  G.wins.push(clickWin);
  G.P.x = 150; G.P.y = 150;
  WH.upgrades.update(clickOffer.total + 0.1);
  if (!WH.upgrades.isPicking()) problems.push('mystery-picker-open-click');
  else {
    const clickChoice = G.mystery.choices[2];
    const clickListener = WH.dom.mysteryCards.listeners.click && WH.dom.mysteryCards.listeners.click[0];
    if (!clickListener) problems.push('mystery-click-listener');
    else clickListener({ target: { closest: sel => sel === '.mystery-card' ? { dataset: { index: '2' } } : null } });
    if (WH.upgrades.isPicking() || G.mystery || !WH.dom.mystery.hidden || G.U.n[clickChoice.id] !== 1 || clickWin.upgrade) {
      problems.push('mystery-click-choice');
    }
  }
  fresh('vanilla');
  G.lvl = 10;
  const rOffer = WH.upgrades.rollMysteryOffer();
  const rWin = WH.windows.make(100, 100, 200, 200, 'live', 0, 30, false, null);
  rWin.upgradeOrigin = true;
  rWin.upgrade = rOffer;
  G.wins.push(rWin);
  G.P.x = 150; G.P.y = 150;
  WH.upgrades.update(rOffer.total + 0.1);
  if (!WH.upgrades.isPicking()) problems.push('mystery-picker-open-r');
  sim.keyDown('KeyR'); sim.keyUp('KeyR');
  if (G.mode !== 'select' || G.mystery || WH.upgrades.isPicking() || !WH.dom.mystery.hidden || WH.dom.mysteryCards.innerHTML !== '') {
    problems.push('mystery-R-closes-picker');
  }

  // An unfinished mystery window expiring never opens the picker or applies anything.
  fresh('vanilla');
  G.lvl = 10;
  const expOffer = WH.upgrades.rollMysteryOffer();
  const expWin = WH.windows.make(100, 100, 200, 200, 'live', 0, 5, false, null);
  expWin.upgradeOrigin = true;
  expWin.upgrade = expOffer;
  G.wins.push(expWin);
  G.P.x = 150; G.P.y = 150;
  WH.upgrades.update(1);
  expWin.phase = 'blink'; expWin.age = 0; expWin.blinkDur = 0.2;
  WH.windows.update(0.3);
  WH.upgrades.update(10);
  if (G.wins.indexOf(expWin) >= 0 || WH.upgrades.isPicking() || !WH.dom.mystery.hidden ||
      Object.keys(G.U.n).some(k => G.U.n[k] > 0)) {
    problems.push('mystery-expiry-discard');
  }

  if (problems.length) {
    console.error('sim.js: deterministic upgrade-window check failed: ' + problems.join(', '));
    process.exit(1);
  }
  console.log('  upgrade windows / progression / shot upgrades check: OK');
  WH.game.select('vanilla'); G.mode = 'play';
}
