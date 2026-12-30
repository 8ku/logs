#!/usr/bin/env node
/* 余白 YOHAKU · zero-dependency single-file build
   Usage: node build.mjs
   Inlines styles/*.css and js/*.js into ./index.html */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = here;

const CSS_FILES = ['base.css', 'page.css', 'ui.css', 'responsive.css'];
const JS_FILES = [
  '01-core.js',
  '02-turn.js',
  '03-page.js',
  '04-modals.js',
  '05-search-stats.js',
  '06-data.js',
  '07-boot.js'
];

function read(rel) {
  const p = resolve(here, rel);
  if (!existsSync(p)) throw new Error('Missing source file: ' + rel);
  return readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
}

const css = CSS_FILES.map(f => `/* ---- ${f} ---- */\n${read('styles/' + f).trim()}\n`).join('\n');
if (/<\/style/i.test(css)) throw new Error('CSS contains a closing style tag; cannot inline safely.');

const jsBody = JS_FILES.map(f => `/* ---- ${f} ---- */\n${read('js/' + f).trim()}\n`).join('\n');
const js = `(function () {\n'use strict';\n${jsBody}\n})();\n`
  .replace(/<\/script/gi, '<\\/script');

let html = read('template.html');
if (!html.includes('/*__CSS__*/') || !html.includes('/*__JS__*/')) {
  throw new Error('template.html is missing the /*__CSS__*/ or /*__JS__*/ placeholder.');
}
html = html.split('/*__CSS__*/').join(css.trim());
html = html.split('/*__JS__*/').join(js.trim());

const out = resolve(root, 'index.html');
const prev = existsSync(out) ? readFileSync(out, 'utf8') : null;
writeFileSync(out, html, 'utf8');
const parentOut = resolve(root, '..', 'index.html');
if (prev && existsSync(parentOut) && readFileSync(parentOut, 'utf8') === prev) {
  writeFileSync(parentOut, html, 'utf8');
  console.log(`Synced ${parentOut}`);
}
const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Built ${out} (${kb} KB)`);
