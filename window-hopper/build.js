#!/usr/bin/env node
/* build.js — owns the single-file build: reads index.html, inlines every
 * ordered <script src="..."> from src/ into one classic <script> block and
 * writes dist/window-hopper.html.
 * Reads: index.html and every src/ JS file referenced by it (relative to this file).
 * Exposes: nothing (Node CLI: `node build.js`).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = __dirname;
const indexPath = path.join(root, 'index.html');
const distDir = path.join(root, 'dist');
const outPath = path.join(distDir, 'window-hopper.html');

let html = fs.readFileSync(indexPath, 'utf8');
const scriptTag = /<script\s+src="([^"]+)"\s*><\/script>/g;
const sources = [];
let m;
while ((m = scriptTag.exec(html)) !== null) sources.push(m[1]);

if (!sources.length) {
  console.error('build.js: no <script src="..."> tags found in index.html');
  process.exit(1);
}

const combined = sources.map(rel => {
  const file = path.join(root, rel);
  const code = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trimEnd();
  return '/* ===== ' + rel + ' ===== */\n' + code;
}).join('\n\n');

let first = true;
html = html.replace(scriptTag, () => {
  if (first) {
    first = false;
    return '<script>\n' + combined + '\n</script>';
  }
  return '';
});

// Remove leftover blank lines between the script tags if any.
html = html.replace(/<script\s+src="[^"]+"\s*><\/script>\s*/g, '');

fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');

const stat = fs.statSync(outPath);
console.log('Built ' + path.relative(root, outPath) + ' (' + sources.length + ' scripts, ' + stat.size + ' bytes)');
