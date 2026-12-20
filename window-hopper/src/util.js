/* util.js — owns small math/random/colour helpers shared by every module.
 * Reads: nothing (uses Math.random).
 * Exposes: WH.util { rand, lerp, TAU, wrap, shuffle, mix, rectGap, overlapFrac, unit }.
 */
(function () {
  'use strict';
  const WH = window.WH = window.WH || {};

  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, k) => a + (b - a) * k;
  const TAU = Math.PI * 2;

  function wrap(a) {
    return Math.atan2(Math.sin(a), Math.cos(a));
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Hex colour blend; returns the endpoint unchanged at/below 0 or at/above 1.
  function mix(a, b, k) {
    if (k <= 0) return a;
    if (k >= 1) return b;
    const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
    const x = p(a), y = p(b);
    return 'rgb(' + x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',') + ')';
  }

  // Parse #rgb / #rrggbb / rgb() / rgba() into [r, g, b]; null when unparseable.
  function parseColor(c) {
    if (!c || typeof c !== 'string') return null;
    if (c[0] === '#') {
      const h = c.slice(1);
      if (h.length === 3) return [0, 1, 2].map(i => parseInt(h[i] + h[i], 16));
      if (h.length === 6) return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
      return null;
    }
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    return m[1].split(',').slice(0, 3).map(v => parseFloat(v));
  }

  // Desaturate a colour toward its luma gray; k = 1 keeps it unchanged,
  // k = 0 returns pure gray. Used to show entity health through saturation.
  function desat(color, k) {
    const f = Math.max(0, Math.min(1, k == null ? 1 : k));
    if (f >= 0.999) return color;
    const rgb = parseColor(color);
    if (!rgb || rgb.some(v => !isFinite(v))) return color;
    const gray = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    const c = v => Math.round(gray + (v - gray) * f);
    return 'rgb(' + c(rgb[0]) + ',' + c(rgb[1]) + ',' + c(rgb[2]) + ')';
  }

  // Shortest distance between two axis-aligned rects {x, y, w, h}.
  function rectGap(a, b) {
    const dx = Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w));
    const dy = Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h));
    return Math.hypot(dx, dy);
  }

  // Overlap area as a fraction of the smaller rect's area.
  function overlapFrac(a, b) {
    const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return (ox * oy) / Math.min(a.w * a.h, b.w * b.h);
  }

  // Standard distance unit: 1 Unit = crawler diameter = 2 * crawler radius.
  // Crawler radius is S * CFG.entityScale, so 1 Unit = 2 * S * entityScale.
  function unit() {
    return 2 * WH.G.S * WH.CFG.entityScale;
  }

  WH.util = { rand, lerp, TAU, wrap, shuffle, mix, desat, rectGap, overlapFrac, unit };
})();
