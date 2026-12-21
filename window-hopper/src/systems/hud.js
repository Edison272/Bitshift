/* hud.js — owns the DOM HUD (centered stats strip, large top-right HP panel,
 * large top-left star token counter with upgrade-available ring, kill/enemy
 * counters, stranded), the segmented stamina bar, the upgrade-available notice
 * above it and the hint line.
 * Reads: WH.G { t, wins, stranded, P, kills, tokens, mode }, WH.CFG,
 *        WH.difficulty.target(), eligibleCount(), redCap(), WH.shop.hasAffordable(),
 *        WH.devtools.isOpen(), WH.dom.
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
    const notice = G.mode === 'play' && !(WH.devtools && WH.devtools.isOpen()) &&
      !!(WH.shop && WH.shop.hasAffordable());
    const key = [a, b, c, hp, G.kills, G.tokens, cap, shifter, G.mode, notice ? 1 : 0].join('|');
    if (key === state.lastHud) return;
    state.lastHud = key;
    dom.hTime.textContent = a; dom.hWin.textContent = b; dom.hStr.textContent = c;
    dom.hHp.textContent = hp; dom.hKills.textContent = G.kills; dom.hCap.textContent = cap;
    if (dom.hShifter) dom.hShifter.textContent = shifter;
    if (dom.hStars) dom.hStars.textContent = String(G.tokens);
    if (dom.upgradeNotice) dom.upgradeNotice.hidden = !notice;
    if (dom.upgradeBadge) dom.upgradeBadge.hidden = !notice;
    if (dom.starPanel) dom.starPanel.className = notice ? 'star-panel can-buy' : 'star-panel';
  }

  function setHint() {
    dom.hint.hidden = G.mode === 'shop' || G.mode === 'select';
    if (G.mode === 'ready') {
      dom.hint.className = 'hint ready';
      dom.hint.textContent = WH.shifters.current().name + ' selected - click or press any key to start (R to change Shifter)';
    } else if (G.mode === 'over') {
      dom.hint.className = 'hint over';
      dom.hint.textContent = 'Down - ' + G.kills + ' kills - ' + G.tokens + ' tokens - survived ' + fmt(G.t) + ' - press R to choose a Shifter';
    } else if (G.mode === 'play') {
      dom.hint.className = 'hint';
      dom.hint.textContent = 'WASD move - Space dash - F shop - Mouse aims, auto-fire - R change Shifter';
    }
  }

  WH.hud = { update, setHint, fmt, state, syncStamina };
})();
