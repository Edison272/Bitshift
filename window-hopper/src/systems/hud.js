/* hud.js — owns the DOM HUD (time, HP, kills, windows, eligible red-entity
 * count / red-entity cap, stranded), the golden XP bar/Lvl label, the
 * stamina bar (segmented by dash capacity) and the hint line.
 * Reads: WH.G { t, wins, stranded, P, kills, lvl, xp, need, mode }, WH.CFG,
 *        WH.difficulty.target(), eligibleCount(), redCap(), WH.dom.
 * Exposes: WH.hud { update, setHint, fmt, state }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const G = WH.G;
  const dom = WH.dom;
  const state = { lastHud: '', segCount: 0 };

  function fmt(s) {
    s = Math.floor(s);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  // Keep the stamina fill and segment dividers in sync every frame.
  function syncStamina() {
    const P = G.P;
    if (!P || !dom.staminaFill || !dom.staminaSegs) return;
    const max = Math.max(1, Math.round(P.staminaMax || 1));
    if (state.segCount !== max) {
      state.segCount = max;
      let segs = '';
      for (let i = 1; i < max; i++) segs += '<i style="left:' + (i / max * 100) + '%"></i>';
      dom.staminaSegs.innerHTML = segs;
    }
    const frac = Math.max(0, Math.min(1, P.stamina / max));
    dom.staminaFill.style.width = (Math.round(frac * 10000) / 100) + '%';
  }

  function update() {
    syncStamina();
    const a = fmt(G.t), b = G.wins.length + ' / ' + WH.difficulty.target(), c = G.stranded.toFixed(1) + 's';
    const hp = G.P ? G.P.hp + ' / ' + G.P.maxHp : '';
    const cap = WH.difficulty.eligibleCount() + ' / ' + WH.difficulty.redCap();
    const shifter = WH.shifters.current().name;
    const key = [a, b, c, hp, G.kills, G.lvl, G.xp, G.need, cap, shifter].join('|');
    if (key === state.lastHud) return;
    state.lastHud = key;
    dom.hTime.textContent = a; dom.hWin.textContent = b; dom.hStr.textContent = c;
    dom.hHp.textContent = hp; dom.hKills.textContent = G.kills; dom.hCap.textContent = cap;
    if (dom.hShifter) dom.hShifter.textContent = shifter;
    dom.xpLab.textContent = 'Lvl ' + G.lvl;
    dom.xpFill.style.width = (G.xp / G.need * 100) + '%';
  }

  function setHint() {
    dom.hint.hidden = G.mode === 'levelup' || G.mode === 'select';
    if (G.mode === 'ready') {
      dom.hint.className = 'hint ready';
      dom.hint.textContent = WH.shifters.current().name + ' selected - click or press any key to start (R to change Shifter)';
    } else if (G.mode === 'over') {
      dom.hint.className = 'hint over';
      dom.hint.textContent = 'Down at Lvl ' + G.lvl + ' · survived ' + fmt(G.t) + ' · ' + G.kills + ' kills · press R to choose a Shifter';
    } else if (G.mode === 'play') {
      dom.hint.className = 'hint';
      dom.hint.textContent = 'WASD move · Space dash · Mouse aims, auto-fire · R change Shifter';
    }
  }

  WH.hud = { update, setHint, fmt, state, syncStamina };
})();
