/* state.js — owns WH.G (all shared mutable game state), the canvas/context,
 * DOM element references and the CSS colour tokens.
 * Reads: DOM (#c, #stage, HUD, XP bar, level-up overlay), CSS custom properties,
 *        WH.CFG (initial miniboss timer).
 * Exposes: WH.G, WH.dom, WH.COL.
 */
(function () {
  'use strict';
  const WH = window.WH = window.WH || {};

  const cv = document.getElementById('c'), ctx = cv.getContext('2d');
  const stage = document.getElementById('stage');
  const hTime = document.getElementById('hTime'), hWin = document.getElementById('hWin'), hStr = document.getElementById('hStr');
  const hHp = document.getElementById('hHp'), hKills = document.getElementById('hKills');
  const hint = document.getElementById('hint');
  const xpLab = document.getElementById('xpLab'), xpFill = document.getElementById('xpFill');
  const lv = document.getElementById('lv'), lvCards = document.getElementById('lvCards');
  const css = window.getComputedStyle(document.documentElement);
  const col = n => css.getPropertyValue(n).trim();
  const COL = {
    bg: col('--bg'), win: col('--win'), edge: col('--win-edge'), bar: col('--win-bar'), load: col('--win-load'),
    rwin: col('--rwin'), redge: col('--rwin-edge'), rbar: col('--rwin-bar'),
    tele: col('--tele'), flash: col('--flash'), arrow: col('--arrow'), slow: col('--arrow-slow'),
    accent: col('--accent'), dark: col('--dark-blue'), heal: col('--heal'),
    red: col('--red'), redEdge: col('--red-edge'),
    help: col('--help'), helpEdge: col('--help-edge'), helpBar: col('--help-bar')
  };

  const G = {
    W: 0, H: 0, S: 0, DPR: 1,
    t: 0, mode: 'ready', keys: {}, mouse: { x: 0, y: 0 },
    wins: [], P: null, ghosts: [],
    enemies: [], pending: [], pshots: [], eshots: [], fx: [], traps: [],
    spawnT: 1.5, edgeT: 1.5, gunnerT: WH.CFG.gunnerEvery, lastBlink: -9, dashBuf: 0,
    kills: 0, stranded: 0, shake: 0,
    lvl: 1, xp: 0, need: 3, picks: 0, options: [],
    U: { fire: 1, cd: 1, speed: 1, dash: 1, life: 1, dmg: 1, dashAtk: 0, dashKb: 0, slow: 0, regen: 0, n: {} }
  };

  WH.G = G;
  WH.dom = { cv, ctx, stage, hTime, hWin, hStr, hHp, hKills, hint, xpLab, xpFill, lv, lvCards };
  WH.COL = COL;
})();
