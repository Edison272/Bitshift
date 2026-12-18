/* hud.js — owns the DOM HUD (time, HP, kills, windows, stranded), the golden
 * XP bar/Lvl label and the hint line.
 * Reads: WH.G { t, wins, stranded, P, kills, lvl, xp, need, mode }, WH.CFG,
 *        WH.difficulty.target(), WH.dom.
 * Exposes: WH.hud { update, setHint, fmt, state }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const G = WH.G;
  const dom = WH.dom;
  const state = { lastHud: '' };

  function fmt(s) {
    s = Math.floor(s);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function update() {
    const a = fmt(G.t), b = G.wins.length + ' / ' + WH.difficulty.target(), c = G.stranded.toFixed(1) + 's';
    const hp = G.P ? G.P.hp + '/' + G.P.maxHp : '';
    const key = [a, b, c, hp, G.kills, G.lvl, G.xp, G.need].join('|');
    if (key === state.lastHud) return;
    state.lastHud = key;
    dom.hTime.textContent = a; dom.hWin.textContent = b; dom.hStr.textContent = c;
    dom.hHp.textContent = hp; dom.hKills.textContent = G.kills;
    dom.xpLab.textContent = 'Lvl ' + G.lvl;
    dom.xpFill.style.width = (G.xp / G.need * 100) + '%';
  }

  function setHint() {
    dom.hint.hidden = G.mode === 'levelup';
    if (G.mode === 'ready') {
      dom.hint.className = 'hint ready'; dom.hint.textContent = 'Click or press any key to start';
    } else if (G.mode === 'over') {
      dom.hint.className = 'hint over';
      dom.hint.textContent = 'Down at Lvl ' + G.lvl + ' · survived ' + fmt(G.t) + ' · ' + G.kills + ' kills · press R to restart';
    } else {
      dom.hint.className = 'hint'; dom.hint.textContent = 'WASD move · Space dash · Mouse aims, auto-fire · R restart';
    }
  }

  WH.hud = { update, setHint, fmt, state };
})();
