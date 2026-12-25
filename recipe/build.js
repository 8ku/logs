#!/usr/bin/env node
/*
 * 周快手菜计划 · 单文件构建脚本
 * ------------------------------------------------------------
 * 将 src/index.template.html 里的占位符替换为：
 *   __CSS__    ← src/css/base.css → plan.css → recipes.css → overlays.css（按顺序拼接）
 *   __PARSER__ ← src/parser.js（独立 <script>，暴露全局 RecipeParser，方便单独替换 / 测试）
 *   __APP__    ← src/js/seed.js → core.js → data.js → transfer.js → plan.js → search.js → recipes.js → boot.js
 *
 * 产物：项目根目录 index.html（零外部依赖，可直接双击 file:// 打开）。
 * 用法：node build.mjs
 */
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SRC = join(ROOT, 'src');

const CSS_FILES = ['css/base.css', 'css/plan.css', 'css/recipes.css', 'css/overlays.css'];
// 顺序有依赖：core.js 中的 ui/state/工具函数会被后续文件在运行时使用；
// boot.js 必须最后加载（DOMContentLoaded 后启动应用）。
const APP_FILES = [
  'js/seed.js',
  'js/core.js',
  'js/data.js',
  'js/transfer.js',
  'js/plan.js',
  'js/search.js',
  'js/recipes.js',
  'js/boot.js'
];

function read(rel) {
  return readFileSync(join(SRC, rel), 'utf8').replace(/^\uFEFF/, '');
}

// 内联到 <script> 中的代码不能出现字面量 </script（HTML 解析器会提前结束脚本）
function guardScript(code) {
  return code.replace(/<\/script/gi, '<\\/script');
}

function indentBlock(text, spaces) {
  const pad = ' '.repeat(spaces);
  return text.split('\n').map(line => (line.length ? pad + line : line)).join('\n');
}

function build() {
  const started = Date.now();
  const template = read('index.template.html');

  const css = CSS_FILES.map(rel => `/* ===== ${rel} ===== */\n${read(rel).trim()}`).join('\n\n');
  const parser = guardScript(read('parser.js').trim());
  const app = guardScript("'use strict';\n" + APP_FILES.map(rel => `/* ===== ${rel} ===== */\n${read(rel).trim()}`).join('\n\n'));

  for (const key of ['/*__CSS__*/', '/*__PARSER__*/', '/*__APP__*/']) {
    if (!template.includes(key)) throw new Error('模板缺少占位符：' + key);
  }

  let html = template
    .replace('/*__CSS__*/', () => indentBlock(css, 0))
    .replace('/*__PARSER__*/', () => indentBlock(parser, 2))
    .replace('/*__APP__*/', () => indentBlock(app, 2));

  if (html.includes('/*__CSS__*/') || html.includes('/*__PARSER__*/') || html.includes('/*__APP__*/')) {
    throw new Error('构建失败：仍有未替换的占位符');
  }

  const out = join(ROOT, 'index.html');
  writeFileSync(out, html, 'utf8');
  const kb = (statSync(out).size / 1024).toFixed(1);
  console.log(`[build] index.html 已生成：${kb} KB（CSS ${CSS_FILES.length} 个文件，应用脚本 ${APP_FILES.length} 个模块 + 解析器）`);
  console.log(`[build] 用时 ${Date.now() - started} ms`);
}

build();
