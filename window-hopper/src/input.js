/* input.js — owns keyboard/pointer/focus listeners and select -> ready -> play
 * key handling; R immediately returns to Shifter selection; G toggles the
 * secret dev tools during play (other input is swallowed while they are open);
 * while the mystery picker is open only 1-3/Numpad choose a card and pointer
 * clicks select a mystery card.
 * Reads: WH.G { mode, keys, mouse, dashBuf }, WH.dom { stage, selectCards, mysteryCards },
 *        WH.game.toSelect/select, WH.upgrades, WH.hud.setHint, WH.shifters.order.
 * Exposes: WH.input { init }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const G = WH.G;
  const dom = WH.dom;

  // Selection shortcuts: keyboard 1-6 and clicks.
  const PICK = {
    Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4, Digit6: 5,
    Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3, Numpad5: 4, Numpad6: 5
  };
  const GAME_KEYS = ['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

  function begin() {
    G.mode = 'play';
    WH.hud.setHint();
  }

  function init() {
    window.addEventListener('keydown', e => {
      if (GAME_KEYS.includes(e.code)) e.preventDefault();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyG' && !e.repeat) {
        if (WH.devtools.isOpen()) { WH.devtools.close(); return; }
        if (G.mode === 'play' && !(WH.upgrades && WH.upgrades.isPicking())) { WH.devtools.open(); return; }
      }
      if (WH.devtools.isOpen()) return;                          // paused dev tools swallow all other input
      if (e.code === 'KeyR') { WH.game.toSelect(); return; }
      if (WH.upgrades && WH.upgrades.isPicking()) {              // mystery picker: 1-3 chooses, other game keys wait
        if (!e.repeat && e.code in PICK) {
          const idx = PICK[e.code];
          if (idx < 3) WH.upgrades.chooseMystery(idx);
        }
        return;
      }
      if (G.mode === 'select') {
        if (e.code in PICK) {
          const id = WH.shifters.order[PICK[e.code]];
          if (id) WH.game.select(id);
        }
        return;
      }
      if (G.mode === 'over') return;
      const wasReady = G.mode === 'ready';
      if (wasReady && e.code !== 'Tab') begin();
      G.keys[e.code] = true;
      if (wasReady) return;
      if (e.code === 'Space' && !e.repeat && G.mode === 'play') G.dashBuf = 0.15;
    });
    window.addEventListener('keyup', e => { G.keys[e.code] = false; });
    window.addEventListener('blur', () => { G.keys = {}; });
    dom.stage.addEventListener('pointermove', e => {
      if (WH.devtools.isOpen()) return;
      const r = dom.stage.getBoundingClientRect();
      G.mouse.x = e.clientX - r.left; G.mouse.y = e.clientY - r.top;
    });
    dom.stage.addEventListener('pointerdown', e => {
      if (WH.devtools.isOpen()) return;
      if (WH.upgrades && WH.upgrades.isPicking()) return;
      dom.stage.focus();
      if (G.mode === 'select' || G.mode === 'over') return;
      if (G.mode === 'play' || G.mode === 'ready') {
        const r = dom.stage.getBoundingClientRect();
        G.mouse.x = e.clientX - r.left; G.mouse.y = e.clientY - r.top;
      }
      if (G.mode === 'ready') begin();
    });
    dom.selectCards.addEventListener('click', e => {
      const b = e.target.closest ? e.target.closest('.card') : null;
      if (b && G.mode === 'select') WH.game.select(b.dataset.id);
    });
    if (dom.mysteryCards) dom.mysteryCards.addEventListener('click', e => {
      const b = e.target && e.target.closest ? e.target.closest('.mystery-card') : null;
      if (!b || !WH.upgrades || !WH.upgrades.isPicking()) return;
      WH.upgrades.chooseMystery(Number(b.dataset.index));
    });
  }

  WH.input = { init };
})();
