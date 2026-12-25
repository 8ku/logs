/* ============================================================
   核心：常量 / 状态 / 基础工具 / 图标 / 主题 / 日期 / 反馈组件
   ============================================================ */
const APP_NAME = 'Weekly Kitchen';
const STORE_KEY = 'weeklyKitchenData_v1';
const EXPORT_SNAP_KEY = 'weeklyKitchenExportSnapshot_v1';
const THEME_KEY = 'weeklyKitchenTheme_v1';
const HIGHLIGHT_KEY = 'weeklyKitchenHighlightColor_v1';
const LIBRARY_VIEW_KEY = 'weeklyKitchenLibraryView_v1';
const DEFAULT_HIGHLIGHT_COLOR = '#f6d488';
const DATA_VERSION = 1;

let state = { recipes: [], weeks: [] };

const ui = {
  route: null,
  currentHash: '#/plan',
  lastExportSnapshot: '',
  editor: null,
  editorKey: '',
  editorDirty: false,
  editorPreferredTab: 'paste',
  highlightColor: '',
  libraryView: '',
  stepSelections: {},
  newRecipePreset: null,
  picker: null,
  dateModal: null,
  importSession: null,
  search: null,
  drag: null,
  lastFreshWeekId: null,
  planEditId: null,
  archiveEditId: null,
  lastWarnedArchiveId: null,
  snapshotId: '',
  planAdded: null,
  pendingFocusDishId: null,
  pendingFocusWeekId: null,
  pendingFocusSlot: null
};

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function escAttr(value) {
  return esc(String(value == null ? '' : value).replace(/[\r\n\t]+/g, ' '));
}

function uid(prefix) {
  const p = prefix || 'id';
  const rand = Math.random().toString(36).slice(2, 8);
  return p + '_' + Date.now().toString(36) + rand;
}

// 导入数据里的 id 会进入 HTML 属性与内联事件，必须严格限制字符集
function safeId(raw, prefix) {
  const s = raw == null ? '' : String(raw);
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : uid(prefix || 'id');
}

function str(value) {
  if (value == null) return '';
  return typeof value === 'string' ? value : String(value);
}

function firstString() {
  for (let i = 0; i < arguments.length; i++) {
    const v = arguments[i];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && isFinite(v)) return String(v);
  }
  return '';
}

function cloneDeep(value) {
  try { return JSON.parse(JSON.stringify(value)); } catch (e) { return value; }
}

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* ============================================================
   图标（全部内联，离线可用）
   ============================================================ */
const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.45"/><circle cx="15" cy="6" r="1.45"/><circle cx="9" cy="12" r="1.45"/><circle cx="15" cy="12" r="1.45"/><circle cx="9" cy="18" r="1.45"/><circle cx="15" cy="18" r="1.45"/></g>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 12h9l1-12M10 11v5M14 11v5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  calendarDays: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 9h18M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  archive: '<path d="M3 4h18v4H3zM5 8v11h14V8M10 12h4"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V21h16"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18.5A2 2 0 0 0 3.5 21.5h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  sparkles: '<path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3ZM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/>',
  tip: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l2-2A5 5 0 0 0 12 4l-1 1M14 11a5 5 0 0 0-7.1 0l-2 2A5 5 0 0 0 12 20l1-1"/>',
  utensils: '<path d="M4 3v7a2 2 0 0 0 4 0V3M6 3v18M16 3v18M16 3c2 2 3 4 3 7h-3"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
  wand: '<path d="m15 4 5 5L7 22H2v-5L15 4ZM14 5l5 5M6 3v4M4 5h4M19 15v4M17 17h4"/>',
  circlePlus: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  spark: '<path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>'
};

function icon(name, extraClass) {
  const body = ICONS[name] || '';
  return '<svg class="icon' + (extraClass ? ' ' + extraClass : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
}

function fillStaticIcons(root) {
  $$('[data-icon]', root || document).forEach(el => {
    if (el.dataset.iconDone) return;
    el.innerHTML = icon(el.dataset.icon);
    el.dataset.iconDone = '1';
  });
}

/* ============================================================
   主题
   ============================================================ */
function applyTheme(theme) {
  const t = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
  const meta = document.getElementById('themeColorMeta');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#17130F' : '#F5EFE4');
  const btn = document.getElementById('themeBtn');
  if (btn) btn.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
}
function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (e) { /* ignore */ }
  if (saved !== 'dark' && saved !== 'light') {
    saved = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  applyTheme(saved);
}
function toggleTheme() {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
}

/* ============================================================
   日期工具（全部按本地时区，中午 12 点计算避免夏令时误差）
   ============================================================ */
function pad2(n) { return n < 10 ? '0' + n : String(n); }
function toISO(date) { return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()); }
function todayISO() { return toISO(new Date()); }
function parseISO(iso) {
  const p = String(iso || '').split('-').map(Number);
  return new Date(p[0], (p[1] || 1) - 1, p[2] || 1, 12, 0, 0, 0);
}
function isValidISO(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return false;
  const d = parseISO(iso);
  return !isNaN(d.getTime()) && d.getFullYear() === Number(iso.slice(0, 4)) && d.getMonth() + 1 === Number(iso.slice(5, 7)) && d.getDate() === Number(iso.slice(8, 10));
}
function addDaysISO(iso, n) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}
function daysBetweenISO(a, b) {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);
}
const MONTHS_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function monthDay(iso) {
  const d = parseISO(iso);
  return MONTHS_EN[d.getMonth()] + ' ' + d.getDate();
}
function rangeLabel(week) {
  const a = parseISO(week.start);
  const b = parseISO(week.end);
  const ay = a.getFullYear();
  const by = b.getFullYear();
  if (ay === by) return monthDay(week.start) + ' – ' + monthDay(week.end);
  return monthDay(week.start) + ', ' + ay + ' – ' + monthDay(week.end) + ', ' + by;
}
function rangeYearLabel(week) {
  const a = parseISO(week.start).getFullYear();
  const b = parseISO(week.end).getFullYear();
  return a === b ? String(a) : a + '–' + b;
}
function yearOf(iso) { return String(parseISO(iso).getFullYear()); }
function startOfWeekISO(iso, weekStartsOn) {
  const ws = weekStartsOn == null ? 1 : weekStartsOn;
  const d = parseISO(iso);
  const diff = (d.getDay() - ws + 7) % 7;
  d.setDate(d.getDate() - diff);
  return toISO(d);
}
function isArchivedWeek(week) { return week.end < todayISO(); }
function activeWeeks() {
  return state.weeks.filter(w => !isArchivedWeek(w)).sort((a, b) => a.start.localeCompare(b.start) || (a.createdAt || 0) - (b.createdAt || 0));
}
function archivedWeeks() {
  return state.weeks.filter(isArchivedWeek).sort((a, b) => b.start.localeCompare(a.start) || (b.createdAt || 0) - (a.createdAt || 0));
}
function weekBadgeInfo(week) {
  const today = todayISO();
  if (week.end < today) return { text: 'Archived', cls: 'archived' };
  const monday = startOfWeekISO(today, 1);
  if (week.start <= today && today <= week.end) {
    if (week.start === monday && week.end === addDaysISO(monday, 6)) return { text: 'This wk', cls: '' };
    return { text: 'Ongoing', cls: '' };
  }
  const nextMonday = addDaysISO(monday, 7);
  if (week.start === nextMonday && week.end === addDaysISO(nextMonday, 6)) return { text: 'Next wk', cls: 'future' };
  return { text: 'Future', cls: 'future' };
}

function createEmptyRow(checked) {
  // 每组可以放任意多道菜，dishes 为紧凑数组（不留空位）
  const row = { id: uid('rw'), dishes: [] };
  // 归档里的条目默认 checked；普通计划里的新分组不写 checked，保持未勾选
  if (checked === true) row.checked = true;
  return row;
}

/* ============================================================
   食谱 / 周期数据读取辅助
   ============================================================ */
function getRecipe(id) { return state.recipes.find(r => r.id === id) || null; }
function getWeek(id) { return state.weeks.find(w => w.id === id) || null; }
function recipeToneIndex(name) {
  const s = String(name || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 6;
}
function dishDisplayName(dish) {
  if (!dish) return '';
  const r = dish.recipeId ? getRecipe(dish.recipeId) : null;
  return r ? r.name : (dish.name || 'Untitled dish');
}
function dishTone(dish) {
  const r = dish && dish.recipeId ? getRecipe(dish.recipeId) : null;
  return r ? recipeToneIndex(r.name) : -1;
}
function weekDishCount(week) {
  let n = 0;
  (week.rows || []).forEach(row => (row.dishes || []).forEach(d => { if (d) n++; }));
  return n;
}
function weekFilledRows(week) {
  return (week.rows || []).filter(row => (row.dishes || []).some(Boolean)).length;
}
function findDishContext(dishId) {
  for (const week of state.weeks) {
    for (const row of (week.rows || [])) {
      const dishes = Array.isArray(row.dishes) ? row.dishes : [];
      for (let s = 0; s < dishes.length; s++) {
        const d = dishes[s];
        if (d && d.id === dishId) return { week, row, slot: s, dish: d };
      }
    }
  }
  return null;
}
function allDishesCount() {
  return state.weeks.reduce((n, w) => n + weekDishCount(w), 0);
}

/* ============================================================
   模糊搜索（归一化 / 子串 / 子序列 / 小错字容忍）
   ============================================================ */
function normText(value) {
  return str(value)
    .normalize ? str(value).normalize('NFKC').toLowerCase().replace(/[\s\u3000·•\-_/\\,，。.、;；:：!！?？'"“”‘’()（）\[\]【】「」《》<>~～|]+/g, '') : str(value).toLowerCase();
}
function levenshteinBounded(a, b, cutoff) {
  const limit = cutoff == null ? 99 : cutoff;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array(b.length + 1);
  let curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > limit) return limit + 1;
    const tmp = prev; prev = curr; curr = tmp;
  }
  return prev[b.length];
}
function fuzzyScore(query, target) {
  const q = normText(query);
  const t = normText(target);
  if (!q) return 0;
  if (!t) return -1;
  if (t === q) return 1000;
  if (t.startsWith(q)) return 830 - Math.min(70, (t.length - q.length) * 4);
  const idx = t.indexOf(q);
  if (idx >= 0) return 710 - Math.min(120, idx * 6 + (t.length - q.length) * 3);

  const tokens = str(query).trim().split(/\s+/).map(normText).filter(Boolean);
  if (tokens.length > 1 && tokens.every(tok => t.includes(tok))) {
    return 620 - Math.min(100, (t.length - tokens.join('').length) * 2);
  }

  // 子序列：允许漏字 / 只打关键词，如「苦蛋」→「苦瓜炒蛋」
  let ti = 0, first = -1, prev = -1, gaps = 0, streak = 0, maxStreak = 0, ok = true;
  for (let i = 0; i < q.length; i++) {
    const pos = t.indexOf(q[i], ti);
    if (pos < 0) { ok = false; break; }
    if (first < 0) first = pos;
    if (prev >= 0) {
      if (pos === prev + 1) { streak++; if (streak > maxStreak) maxStreak = streak; }
      else { streak = 0; gaps += pos - prev - 1; }
    }
    prev = pos; ti = pos + 1;
  }
  if (ok) return Math.max(190, 440 - gaps * 9 - first * 3 + maxStreak * 6 - (t.length - q.length) * 1.5);

  // 小错字：等长滑动窗口编辑距离（如「西蓝花」→「蒜蓉西兰花」、「番茄抄蛋」→「番茄炒蛋」）
  if (q.length >= 2) {
    const tol = q.length >= 5 ? 2 : 1;
    let best = 99;
    if (t.length > q.length) {
      for (let i = 0; i <= t.length - q.length; i++) {
        const d = levenshteinBounded(q, t.slice(i, i + q.length), tol);
        if (d < best) best = d;
        if (best === 0) break;
      }
    }
    const whole = levenshteinBounded(q, t, Math.max(tol, Math.abs(t.length - q.length)));
    if (whole < best) best = whole;
    if (best <= tol) return Math.max(120, 300 - best * 75 - Math.abs(t.length - q.length) * 3);
  }
  return -1;
}
function rankRecipes(query, limit) {
  const q = str(query).trim();
  if (!q) return [];
  const scored = [];
  state.recipes.forEach((recipe, index) => {
    const s = fuzzyScore(q, recipe.name);
    if (s >= 0) scored.push({ recipe, score: s, index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, limit || 8);
}

function highlightText(text, query) {
  const raw = str(text);
  const q = str(query).trim();
  if (!q) return esc(raw);
  // 1) 直接子串（忽略大小写与首尾空格）优先
  const rawLower = raw.toLowerCase();
  const qLower = q.toLowerCase();
  const direct = rawLower.indexOf(qLower);
  if (direct >= 0) {
    return esc(raw.slice(0, direct)) + '<mark>' + esc(raw.slice(direct, direct + q.length)) + '</mark>' + esc(raw.slice(direct + q.length));
  }
  // 2) 子序列逐字高亮
  const qChars = Array.from(normText(q));
  if (!qChars.length) return esc(raw);
  let qi = 0, marking = false, out = '';
  for (const ch of raw) {
    const nch = normText(ch);
    if (!nch) { out += esc(ch); continue; }
    if (qi < qChars.length && nch === qChars[qi]) {
      if (!marking) { out += '<mark>'; marking = true; }
      out += esc(ch);
      qi++;
    } else {
      if (marking) { out += '</mark>'; marking = false; }
      out += esc(ch);
    }
  }
  if (marking) out += '</mark>';
  return qi > 0 ? out : esc(raw);
}

/* ============================================================
   做法步骤的轻量富文本
   ------------------------------------------------------------
   存储仍是普通字符串，只在内联标记里携带格式：
     加粗：**文字**
     高亮：==文字==（跟随主题）或 ==#rrggbb|文字==（自定义颜色）
   做法编辑器工具栏会在选区上切换这些标记，详情页渲染成
   <strong> / <mark>；其余字段完全不受影响。
   ============================================================ */
function normalizeHexColor(value) {
  let s = String(value == null ? '' : value).trim().toLowerCase();
  if (s && s.charAt(0) !== '#') s = '#' + s;
  if (/^#[0-9a-f]{3}$/.test(s)) {
    s = '#' + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2) + s.charAt(3) + s.charAt(3);
  }
  return /^#[0-9a-f]{6}$/.test(s) ? s : '';
}

function parseRichNodes(input) {
  const src = String(input == null ? '' : input);
  function parseRange(start, end) {
    const nodes = [];
    let buf = '';
    let bufStart = start;
    function flush() {
      if (buf) { nodes.push({ type: 'text', value: buf, start: bufStart }); buf = ''; }
    }
    let i = start;
    while (i < end) {
      if (src.charAt(i) === '*' && src.charAt(i + 1) === '*') {
        const close = src.indexOf('**', i + 2);
        if (close > i + 2 && close < end) {
          flush();
          nodes.push({ type: 'strong', start: i, innerStart: i + 2, innerEnd: close, end: close + 2, children: parseRange(i + 2, close) });
          i = close + 2;
          continue;
        }
      }
      if (src.charAt(i) === '=' && src.charAt(i + 1) === '=') {
        let openEnd = i + 2;
        let color = '';
        if (src.charAt(openEnd) === '#') {
          const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\|/.exec(src.slice(openEnd, end));
          if (m) {
            color = normalizeHexColor('#' + m[1]);
            openEnd += m[0].length;
          }
        }
        const close = src.indexOf('==', openEnd);
        if (close > openEnd && close < end) {
          flush();
          nodes.push({ type: 'mark', start: i, innerStart: openEnd, innerEnd: close, end: close + 2, color: color, children: parseRange(openEnd, close) });
          i = close + 2;
          continue;
        }
      }
      if (!buf) bufStart = i;
      buf += src.charAt(i);
      i++;
    }
    flush();
    return nodes;
  }
  return parseRange(0, src.length);
}

function richMarkInlineStyle(color) {
  const hex = normalizeHexColor(color);
  if (!hex) return '';
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return 'background-color:' + hex + ';color:' + (lum > 152 ? '#2B2118' : '#FFF8ED') + ';';
}

function richTextToHtml(input) {
  function render(nodes) {
    let out = '';
    nodes.forEach(function (node) {
      if (node.type === 'text') {
        out += esc(node.value).replace(/\n/g, '<br>');
      } else if (node.type === 'strong') {
        out += '<strong>' + render(node.children) + '</strong>';
      } else if (node.type === 'mark') {
        const style = richMarkInlineStyle(node.color);
        out += '<mark class="rt-mark"' + (style ? ' style="' + style + '"' : '') + '>' + render(node.children) + '</mark>';
      }
    });
    return out;
  }
  return render(parseRichNodes(input));
}

function richTextToPlain(input) {
  function plain(nodes) {
    let out = '';
    nodes.forEach(function (node) {
      if (node.type === 'text') out += node.value;
      else out += plain(node.children);
    });
    return out;
  }
  return plain(parseRichNodes(input));
}

function richFlatten(input) {
  const chars = [];
  const positions = [];
  function walk(nodes, style) {
    nodes.forEach(function (node) {
      if (node.type === 'text') {
        for (let i = 0; i < node.value.length; i++) {
          chars.push({ ch: node.value.charAt(i), b: !!style.b, hl: style.hl });
          positions.push(node.start + i);
        }
      } else if (node.type === 'strong') {
        walk(node.children, { b: true, hl: style.hl });
      } else if (node.type === 'mark') {
        walk(node.children, { b: !!style.b, hl: node.color || '' });
      }
    });
  }
  walk(parseRichNodes(input), { b: false, hl: null });
  return { chars: chars, positions: positions };
}

// 原文位置 → 富文本内容字符下标（跳过 **、== 等标记本身）
function richContentIndexAt(positions, rawPos) {
  let lo = 0;
  let hi = positions.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (positions[mid] < rawPos) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function richCharsToMarkup(chars) {
  const n = chars.length;
  const startOff = new Array(n + 1);
  const endOff = new Array(n + 1);
  let out = '';
  let path = [];
  function tagKey(tag) { return tag.type === 'bold' ? 'b' : 'm:' + tag.color; }
  function openTag(tag) {
    if (tag.type === 'bold') return '**';
    return tag.color ? '==' + tag.color + '|' : '==';
  }
  function closeTag(tag) { return tag.type === 'bold' ? '**' : '=='; }
  for (let i = 0; i <= n; i++) {
    const nextPath = [];
    if (i < n) {
      if (chars[i].b) nextPath.push({ type: 'bold', color: '' });
      if (chars[i].hl !== null) nextPath.push({ type: 'mark', color: chars[i].hl });
    }
    let same = 0;
    while (same < path.length && same < nextPath.length && tagKey(path[same]) === tagKey(nextPath[same])) same++;
    for (let k = path.length - 1; k >= same; k--) out += closeTag(path[k]);
    for (let k = same; k < nextPath.length; k++) out += openTag(nextPath[k]);
    path = nextPath;
    if (i < n) {
      startOff[i] = out.length;
      out += chars[i].ch;
      endOff[i + 1] = out.length;
    }
  }
  endOff[0] = 0;
  startOff[n] = out.length;
  return { text: out, startOff: startOff, endOff: endOff };
}

function richToggleBold(input, start, end) {
  const src = String(input == null ? '' : input);
  const s = Math.max(0, Math.min(Number(start) || 0, src.length));
  const e = Math.max(0, Math.min(Number(end) || 0, src.length));
  if (s === e) {
    return { text: src.slice(0, s) + '****' + src.slice(s), start: s + 2, end: s + 2, changed: true };
  }
  const flat = richFlatten(src);
  const a = richContentIndexAt(flat.positions, Math.min(s, e));
  const b = richContentIndexAt(flat.positions, Math.max(s, e));
  if (a === b) return { text: src, start: s, end: e, changed: false };
  const chars = flat.chars;
  let allBold = true;
  for (let i = a; i < b; i++) {
    if (!chars[i].b) { allBold = false; break; }
  }
  for (let i = a; i < b; i++) chars[i].b = !allBold;
  const built = richCharsToMarkup(chars);
  return { text: built.text, start: built.startOff[a], end: built.endOff[b], changed: true };
}

function richFormatHighlight(input, start, end, color, toggle) {
  const src = String(input == null ? '' : input);
  const s = Math.max(0, Math.min(Number(start) || 0, src.length));
  const e = Math.max(0, Math.min(Number(end) || 0, src.length));
  const hex = normalizeHexColor(color) || DEFAULT_HIGHLIGHT_COLOR;
  if (s === e) {
    if (!toggle) return { text: src, start: s, end: e, changed: false };
    const open = '==' + hex + '|';
    return { text: src.slice(0, s) + open + '==' + src.slice(s), start: s + open.length, end: s + open.length, changed: true };
  }
  const flat = richFlatten(src);
  const a = richContentIndexAt(flat.positions, Math.min(s, e));
  const b = richContentIndexAt(flat.positions, Math.max(s, e));
  if (a === b) return { text: src, start: s, end: e, changed: false };
  const chars = flat.chars;
  let allSame = true;
  for (let i = a; i < b; i++) {
    if (chars[i].hl !== hex) { allSame = false; break; }
  }
  if (!toggle && allSame) return { text: src, start: s, end: e, changed: false };
  const target = toggle && allSame ? null : hex;
  for (let i = a; i < b; i++) chars[i].hl = target;
  const built = richCharsToMarkup(chars);
  return { text: built.text, start: built.startOff[a], end: built.endOff[b], changed: true };
}

/* ============================================================
   Toast / 确认框 / 通用弹层锁
   ============================================================ */
let toastTimer = null;
function hideToast() {
  const root = $('#toastRoot');
  if (root) root.innerHTML = '';
  if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
}
function showToast(message, opts) {
  const o = opts || {};
  const root = $('#toastRoot');
  if (!root) return;
  if (toastTimer) clearTimeout(toastTimer);
  const tone = o.tone === 'error' ? 'error' : (o.tone === 'success' ? 'success' : 'info');
  const ic = tone === 'error' ? 'alert' : (tone === 'success' ? 'check' : 'info');
  root.innerHTML = '<div class="toast ' + tone + '" role="status">' +
    '<span class="toast-ic">' + icon(ic) + '</span>' +
    '<span class="toast-msg">' + esc(message) + '</span>' +
    (o.actionLabel ? '<button type="button" class="toast-action" id="toastActionBtn">' + esc(o.actionLabel) + '</button>' : '') +
    '</div>';
  if (o.actionLabel) {
    const btn = $('#toastActionBtn');
    if (btn) btn.addEventListener('click', function () {
      hideToast();
      try { if (typeof o.onAction === 'function') o.onAction(); } catch (e) { console.error(e); }
    });
  }
  toastTimer = setTimeout(hideToast, o.duration || (o.actionLabel ? 6500 : 3400));
}

let confirmResolver = null;
function resolveConfirm(value) {
  const root = $('#confirmRoot');
  if (root) root.innerHTML = '';
  const fn = confirmResolver;
  confirmResolver = null;
  syncBodyLock();
  if (fn) fn(!!value);
}
function confirmDialog(opts) {
  const o = opts || {};
  return new Promise(function (resolve) {
    if (confirmResolver) { const prev = confirmResolver; confirmResolver = null; prev(false); }
    confirmResolver = resolve;
    const root = $('#confirmRoot');
    const danger = !!o.danger;
    root.innerHTML =
      '<div class="modal-overlay confirm-overlay" id="confirmOverlay">' +
        '<div class="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle">' +
          '<div class="confirm-ic' + (danger ? ' danger' : '') + '">' + icon(danger ? 'alert' : 'info') + '</div>' +
          '<h3 class="confirm-title" id="confirmTitle">' + esc(o.title || 'Confirm action?') + '</h3>' +
          '<p class="confirm-msg">' + esc(o.message || '') + '</p>' +
          '<div class="confirm-actions">' +
            '<button type="button" class="btn btn-secondary" id="confirmCancelBtn">' + esc(o.cancelLabel || 'Cancel') + '</button>' +
            '<button type="button" class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" id="confirmOkBtn">' + esc(o.confirmLabel || 'Confirm') + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    const overlay = $('#confirmOverlay');
    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) resolveConfirm(false); });
    $('#confirmCancelBtn').addEventListener('click', function () { resolveConfirm(false); });
    $('#confirmOkBtn').addEventListener('click', function () { resolveConfirm(true); });
    syncBodyLock();
    setTimeout(function () {
      const btn = $('#confirmCancelBtn') || $('#confirmOkBtn');
      if (btn) btn.focus();
    }, 40);
  });
}

function syncBodyLock() {
  const hasOverlay = !!document.querySelector('#modalRoot .modal-overlay, #confirmRoot .modal-overlay, #searchRoot .modal-overlay');
  document.body.classList.toggle('modal-open', hasOverlay);
}

function closeModal() {
  const root = $('#modalRoot');
  if (root) root.innerHTML = '';
  ui.picker = null;
  ui.dateModal = null;
  ui.importSession = null;
  syncBodyLock();
}

function handleGlobalEscape() {
  if (confirmResolver) { resolveConfirm(false); return; }
  if (ui.drag) { cancelActiveDrag(); return; }
  const searchRoot = $('#searchRoot');
  if (searchRoot && searchRoot.innerHTML.trim()) { closeSearch(); return; }
  const modalRoot = $('#modalRoot');
  if (modalRoot && modalRoot.innerHTML.trim()) { closeModal(); }
}

/* ============================================================
   顶栏角标 / 导航高亮 / Toast 兜底
   ============================================================ */
function updateChrome() {
  const archivedCount = state.weeks.filter(isArchivedWeek).length;
  const countEl = $('#archiveCount');
  if (countEl) countEl.textContent = archivedCount ? String(archivedCount) : '';
  const recipeCountEl = $('#recipeCount');
  if (recipeCountEl) recipeCountEl.textContent = state.recipes.length ? String(state.recipes.length) : '';
  updateExportBadge();
}
function syncNav(route) {
  let key = '';
  if (route.name === 'plan') key = 'plan';
  else if (route.name === 'archive') key = 'archive';
  else if (route.name === 'recipes' || route.name === 'recipe-detail' || route.name === 'recipe-editor') key = 'recipes';
  $$('.top-tabs a, .bottom-nav a').forEach(a => {
    a.classList.toggle('active', a.dataset.nav === key);
    if (a.dataset.nav === key) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}
