/* devtools.js — owns the secret developer tools screen toggled with G:
 * pauses gameplay (game.js skips update while open), a hideable gray-window
 * panel with a large restore button, clear all enemies, and center-of-screen
 * summons for every registered entity type.
 * Reads: WH.G { dev, keys, dashBuf, shake, entities, pending, redShots, W, H },
 *        WH.CFG, WH.entityTypes, WH.entity.makeEntity, WH.dom.
 * Exposes: WH.devtools { init, open, close, toggle, hidePanel, showPanel,
 *          clearEnemies, summon, isOpen, render }.
 */
(function () {
  'use strict';
  const WH = window.WH;
  const G = WH.G;
  const dom = WH.dom;

  const NAMES = {
    crawler: 'Crawler', shooter: 'Shooter', strafer: 'Strafer',
    gunner: 'Gunner', dasher: 'Dasher', beamer: 'Beamer'
  };

  function isOpen() {
    return !!(G.dev && G.dev.open);
  }

  function render() {
    const open = isOpen();
    if (dom.devtools) dom.devtools.hidden = !open || !!G.dev.hidden;
    if (dom.devShow) dom.devShow.hidden = !(open && G.dev.hidden);
  }

  function open() {
    if (isOpen()) return;
    if (!G.dev) G.dev = { open: false, hidden: false };
    G.dev.open = true; G.dev.hidden = false;
    G.keys = {}; G.dashBuf = 0; G.shake = 0;                 // clean pause: no held keys/shake leak across it
    render();
    if (dom.devHide && dom.devHide.focus) dom.devHide.focus();
  }

  function close() {
    if (!isOpen()) return;
    G.dev.open = false; G.dev.hidden = false;
    render();
    if (dom.stage && dom.stage.focus) dom.stage.focus();
  }

  function toggle() {
    if (isOpen()) close(); else open();
  }

  function hidePanel() {
    if (!isOpen()) return;
    G.dev.hidden = true;
    render();
  }

  function showPanel() {
    if (!isOpen()) return;
    G.dev.hidden = false;
    render();
    if (dom.devHide && dom.devHide.focus) dom.devHide.focus();
  }

  // Remove every red entity, pending red spawn telegraph and in-flight red shot;
  // blue units, windows, blue shots and fx stay. No kills or XP are awarded.
  function clearEnemies() {
    G.entities = G.entities.filter(e => e.blue);
    G.pending = [];
    G.redShots = [];
  }

  // Spawn one live red entity at the center of the screen, already past its
  // spawn-in cooldown so it acts immediately when the game resumes.
  function summon(type) {
    if (!WH.entityTypes || !WH.entityTypes[type]) return null;
    const e = WH.entity.makeEntity(type, G.W / 2, G.H / 2);
    e.age = WH.CFG.spawnCooldown;
    G.entities.push(e);
    return e;
  }

  function init() {
    if (dom.devHide) dom.devHide.addEventListener('click', hidePanel);
    if (dom.devClear) dom.devClear.addEventListener('click', clearEnemies);
    if (dom.devShowBtn) dom.devShowBtn.addEventListener('click', showPanel);
    if (dom.devSummon) {
      const types = WH.entityTypes ? Object.keys(WH.entityTypes) : [];
      dom.devSummon.innerHTML = types.map(t =>
        '<button class="dev-btn" data-type="' + t + '">' + (NAMES[t] || t) + '</button>').join('');
      dom.devSummon.addEventListener('click', e => {
        const b = e.target.closest ? e.target.closest('[data-type]') : null;
        if (b) summon(b.dataset.type);
      });
    }
    render();
  }

  WH.devtools = { init, open, close, toggle, hidePanel, showPanel, clearEnemies, summon, isOpen, render };
})();
