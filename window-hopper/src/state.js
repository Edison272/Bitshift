/* state.js — owns WH.G (all shared mutable game state), the canvas/context,
 * DOM element references and the CSS colour tokens.
 * Reads: DOM (#c, #stage, HUD, star counter, stamina bar, shop overlay),
 *        CSS custom properties, WH.CFG (initial miniboss timer).
 * Exposes: WH.G, WH.dom, WH.COL.
 */
(function () {
  'use strict';
  const WH = window.WH = window.WH || {};

  const cv = document.getElementById('c'), ctx = cv.getContext('2d');
  const stage = document.getElementById('stage');
  const hTime = document.getElementById('hTime'), hWin = document.getElementById('hWin'), hStr = document.getElementById('hStr');
  const hHp = document.getElementById('hHp'), hKills = document.getElementById('hKills'), hCap = document.getElementById('hCap');
  const hStars = document.getElementById('hStars');
  const starPanel = document.getElementById('starPanel');
  const upgradeBadge = document.getElementById('upgradeBadge');
  const upgradeNotice = document.getElementById('upgradeNotice');
  const hShifter = document.getElementById('hShifter');
  const hint = document.getElementById('hint');
  const staminaFill = document.getElementById('staminaFill'), staminaSegs = document.getElementById('staminaSegs');
  const shop = document.getElementById('shop'), shopCards = document.getElementById('shopCards');
  const shopBalance = document.getElementById('shopBalance'), shopRestock = document.getElementById('shopRestock');
  const select = document.getElementById('select'), selectCards = document.getElementById('selectCards');
  const devtools = document.getElementById('devtools'), devHide = document.getElementById('devHide');
  const devClear = document.getElementById('devClear'), devSummon = document.getElementById('devSummon');
  const devShow = document.getElementById('devShow'), devShowBtn = document.getElementById('devShowBtn');
  const css = window.getComputedStyle(document.documentElement);
  const col = n => css.getPropertyValue(n).trim();
  const COL = {
    bg: col('--bg'), win: col('--win'), edge: col('--win-edge'), bar: col('--win-bar'), load: col('--win-load'),
    rwin: col('--rwin'), redge: col('--rwin-edge'), rbar: col('--rwin-bar'),
    tele: col('--tele'), flash: col('--flash'), arrow: col('--arrow'), slow: col('--arrow-slow'),
    accent: col('--accent'), dark: col('--dark-blue'), heal: col('--heal'),
    red: col('--red'), redEdge: col('--red-edge'),
    help: col('--help'), helpEdge: col('--help-edge'), helpBar: col('--help-bar'),
    token: col('--token')
  };

  // Faction palettes let any character type be drawn as either color faction:
  // blue (player faction) or red.
  const PAL = {
    player: { body: COL.arrow, edge: '#ffffff', dark: COL.dark, glow: COL.accent },
    red:    { body: COL.red, edge: COL.redEdge, dark: COL.redEdge, glow: COL.red },
    blue:   { body: COL.arrow, edge: COL.dark, dark: COL.dark, glow: COL.arrow }
  };
  const pal = blue => (blue ? PAL.blue : PAL.red);

  const G = {
    W: 0, H: 0, S: 0, DPR: 1,
    t: 0, mode: 'select', keys: {}, mouse: { x: 0, y: 0 },
    shifter: 'vanilla',
    wins: [], P: null, ghosts: [], pickups: [],
    entities: [], pending: [], blueShots: [], redShots: [], fx: [],
    spawnT: 1.5, edgeT: 1.5, gunnerT: WH.CFG.gunnerEvery, lastBlink: -9, dashBuf: 0, capHeld: false, abilityT: 0,
    deathT: 0, selectPhase: null, selectT: 0,
    dev: { open: false, hidden: false },
    kills: 0, stranded: 0, shake: 0, tokens: 0,
    shop: { slots: [], restockCost: WH.CFG.restockBase },
    U: { fire: 1, cd: 1, speed: 1, dash: 1, life: 1, dmg: 1, dashAtk: 0, slow: 0, regen: 0, momentum: 0, allyHp: 0, allyHaste: 0, necroLife: 0, allyCount: 0, allyTier: 0, atkSize: 0, n: {} }
  };

  WH.G = G;
  WH.dom = { cv, ctx, stage, hTime, hWin, hStr, hHp, hKills, hCap, hStars, starPanel, upgradeBadge, upgradeNotice, hShifter, hint, staminaFill, staminaSegs, shop, shopCards, shopBalance, shopRestock, select, selectCards, devtools, devHide, devClear, devSummon, devShow, devShowBtn };
  WH.COL = COL;
  WH.PAL = PAL;
  WH.pal = pal;
})();
