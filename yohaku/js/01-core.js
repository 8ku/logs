/* ============================================================
   余白 YOHAKU · Core: utilities, weather, markdown, storage, seed
   ============================================================ */
const STORAGE_KEY = 'yohaku.diary.v1';
const THEME_KEY = 'yohaku.theme.v1';
const HL_KEY = 'yohaku.highlight.v1';
const LAST_KEY = 'yohaku.lastDate.v1';

const WEEK_CN = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const WEEK_EN = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const WEEK_SHORT = ['一', '二', '三', '四', '五', '六', '日'];
const MONTH_CN = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

const HIGHLIGHT_PALETTE = [
  { name: '藤黄', color: '#F3D27A' },
  { name: '珊瑚', color: '#F4A58A' },
  { name: '若草', color: '#BFD8A6' },
  { name: '浅葱', color: '#9FD4D0' },
  { name: '藤紫', color: '#C9B6DD' },
  { name: '薄红', color: '#F2B8C6' }
];

const WEATHER = {
  sunny:  { label: '晴',   en: 'SUNNY' },
  partly: { label: '多云', en: 'PARTLY' },
  cloudy: { label: '阴',   en: 'CLOUDY' },
  rain:   { label: '雨',   en: 'RAIN' },
  storm:  { label: '雷雨', en: 'STORM' },
  snow:   { label: '雪',   en: 'SNOW' },
  wind:   { label: '风',   en: 'WIND' },
  fog:    { label: '雾',   en: 'MIST' }
};
const WEATHER_KEYS = Object.keys(WEATHER);

/* ---------- tiny DOM & string helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
const escapeAttr = escapeHtml;

function pad2(n) { return String(n).padStart(2, '0'); }
function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
function normalizeHex(hex) {
  let h = String(hex || '').trim();
  if (/^#?[0-9a-fA-F]{3}$/.test(h)) { h = '#' + h.slice(-3).split('').map(c => c + c).join(''); }
  return /^#[0-9a-fA-F]{6}$/.test(h) ? h.toUpperCase() : null;
}

/* ---------- date helpers (all local-time, noon anchored) ---------- */
function parseDate(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || ''));
  if (!m) return null;
  const y = +m[1], mo = +m[2], da = +m[3];
  if (y < 1900 || y > 2100) return null;
  const d = new Date(y, mo - 1, da, 12, 0, 0, 0);
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
  return d;
}
function isValidDate(str) { return !!parseDate(str); }
function fmtDate(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
function todayStr() { return fmtDate(new Date()); }
function addDays(dateStr, n) { const d = parseDate(dateStr); d.setDate(d.getDate() + n); return fmtDate(d); }
function dateParts(str) {
  const d = parseDate(str);
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), wd: d.getDay(), date: d };
}
function cnDate(str) { const p = dateParts(str); return `${p.y}年${p.m}月${p.d}日`; }
function cnMonthDay(str) { const p = dateParts(str); return `${p.m}月${p.d}日`; }
function cnMonthDayWeek(str) { const p = dateParts(str); return `${p.m}月${p.d}日 ${WEEK_CN[p.wd]}`; }
function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / 86400000); }
function startOfWeekStr(str) {
  const d = parseDate(str);
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return fmtDate(d);
}

/* ---------- weather icons ---------- */
function weatherIcon(key) {
  const k = WEATHER[key] ? key : 'sunny';
  const c = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  let body = '';
  if (k === 'sunny') {
    body = `<circle cx="24" cy="24" r="8" fill="currentColor" opacity=".16"/><circle cx="24" cy="24" r="8" ${c}/><path d="M24 6v4M24 38v4M6 24h4M38 24h4M11.3 11.3l2.8 2.8M33.9 33.9l2.8 2.8M36.7 11.3l-2.8 2.8M14.1 33.9l-2.8 2.8" ${c}/>`;
  } else if (k === 'partly') {
    body = `<circle cx="18.5" cy="18.5" r="5.6" fill="currentColor" opacity=".16"/><circle cx="18.5" cy="18.5" r="5.6" ${c}/><path d="M18.5 6.5v2.8M6.5 18.5h2.8M10 10l2 2M27 10l-2 2" ${c}/><path d="M19 37h17.5a5.6 5.6 0 0 0 .8-11.15 8.8 8.8 0 0 0-16.75 1.1A5.15 5.15 0 0 0 19 37Z" fill="var(--paper)" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (k === 'cloudy') {
    body = `<path d="M14 35h20a7 7 0 0 0 1-13.93A10.8 10.8 0 0 0 14.6 22.4 6.3 6.3 0 0 0 14 35Z" fill="currentColor" opacity=".12"/><path d="M14 35h20a7 7 0 0 0 1-13.93A10.8 10.8 0 0 0 14.6 22.4 6.3 6.3 0 0 0 14 35Z" ${c}/>`;
  } else if (k === 'rain') {
    body = `<path d="M14 29h20a7 7 0 0 0 1-13.93A10.8 10.8 0 0 0 14.6 16.4 6.3 6.3 0 0 0 14 29Z" fill="currentColor" opacity=".1"/><path d="M14 29h20a7 7 0 0 0 1-13.93A10.8 10.8 0 0 0 14.6 16.4 6.3 6.3 0 0 0 14 29Z" ${c}/><path d="M17.5 34.5 15.8 39M25 34.5 23.3 39M32.5 34.5 30.8 39" ${c}/>`;
  } else if (k === 'storm') {
    body = `<path d="M14 28h20a7 7 0 0 0 1-13.93A10.8 10.8 0 0 0 14.6 15.4 6.3 6.3 0 0 0 14 28Z" fill="currentColor" opacity=".1"/><path d="M14 28h20a7 7 0 0 0 1-13.93A10.8 10.8 0 0 0 14.6 15.4 6.3 6.3 0 0 0 14 28Z" ${c}/><path d="m25 30-4.4 7.2h5L23 43l7.3-9.2h-5l2.7-3.8Z" fill="currentColor" stroke="none" opacity=".85"/>`;
  } else if (k === 'snow') {
    body = `<path d="M24 7v34M9.3 15.5l29.4 17M38.7 15.5 9.3 32.5M24 12l-3.2-3M24 12l3.2-3M24 36l-3.2 3M24 36l3.2 3M12.5 20.5l.7-4.2M35.5 27.5l-.7 4.2M33.5 19l3.8-2M14.5 29l-3.8 2M14.2 17l-3.8-2M33.8 31l3.8 2" ${c}/>`;
  } else if (k === 'wind') {
    body = `<path d="M6 18h20a5 5 0 1 0-4.6-6.9M6 25h29a5.5 5.5 0 1 1-5 8M6 32h13a4 4 0 1 1-3.7 5.6" ${c}/>`;
  } else {
    body = `<path d="M17 21a6.4 6.4 0 0 1 12.1-2.3" ${c}/><path d="M8 27h32M11 33h24M15 39h18" ${c} opacity=".85"/>`;
  }
  return `<span class="w-icon w-${k}" aria-hidden="true"><svg viewBox="0 0 48 48">${body}</svg></span>`;
}

/* ============================================================
   Markdown — safe, self-contained, tuned for journal writing
   ============================================================ */
function normalizeUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  if (s.startsWith('//')) s = 'https:' + s;
  else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) {
    if (/^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/.*)?$/.test(s)) s = 'https://' + s;
    else return null;
  }
  try {
    const u = new URL(s);
    if (!['http:', 'https:', 'mailto:'].includes(u.protocol)) return null;
    if ((u.protocol === 'http:' || u.protocol === 'https:') && !u.hostname) return null;
    return u.href;
  } catch (e) { return null; }
}

function inlineEmphasis(input) {
  let s = input;
  // <u>…</u> arrives HTML-escaped from source
  s = s.replace(/&lt;u&gt;([\s\S]+?)&lt;\/u&gt;/gi, '<u>$1</u>');
  s = s.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_\n]+?)__/g, '<strong>$1</strong>');
  s = s.replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
  s = s.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^_\w])_([^_\n]+?)_(?![_\w])/g, '$1<em>$2</em>');
  s = s.replace(/==(?:#([0-9a-fA-F]{3,8})\|)?([\s\S]+?)==/g, (m, color, text) => {
    const style = color && /^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color)
      ? ` style="--hl:#${color}"` : '';
    return `<mark class="md-mark"${style}>${text}</mark>`;
  });
  return s;
}

function renderInline(src) {
  const codes = [];
  const links = [];
  let s = escapeHtml(String(src == null ? '' : src).replace(/\u0000/g, ''));
  s = s.replace(/`([^`\n]+)`/g, (m, code) => {
    codes.push(`<code>${code}</code>`);
    return `\u0000C${codes.length - 1}\u0000`;
  });
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (m, label, urlRaw) => {
    const href = normalizeUrl(urlRaw.replace(/&amp;/g, '&'));
    if (!href) return m;
    const html = `<a class="md-link" href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" draggable="false">${inlineEmphasis(label)}<span class="ext-arrow" aria-hidden="true">↗</span></a>`;
    links.push(html);
    return `\u0000L${links.length - 1}\u0000`;
  });
  s = inlineEmphasis(s);
  s = s.replace(/\u0000L(\d+)\u0000/g, (m, i) => links[+i] || '');
  s = s.replace(/\u0000C(\d+)\u0000/g, (m, i) => codes[+i] || '');
  return s.replace(/\n/g, '<br>');
}

function isBlockStart(line) {
  return /^\s*```/.test(line) ||
    /^\s{0,3}#{1,4}\s+/.test(line) ||
    /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line) ||
    /^\s{0,3}>\s?/.test(line) ||
    /^\s*[-*+]\s+/.test(line) ||
    /^\s*\d+[.)]\s+/.test(line);
}

function renderMarkdown(src) {
  const lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').replace(/\u0000/g, '').split('\n');
  let html = '';
  let i = 0;
  const isBlank = (l) => /^\s*$/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) { i++; continue; }

    if (/^\s*```/.test(line)) {
      const buf = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      if (i < lines.length) i++;
      html += `<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`;
      continue;
    }

    const h = line.match(/^\s{0,3}(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (h) {
      const lvl = Math.min(h[1].length + 1, 4);
      html += `<h${lvl}>${renderInline(h[2])}</h${lvl}>`;
      i++;
      continue;
    }

    if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
      html += '<hr class="md-hr">';
      i++;
      continue;
    }

    if (/^\s{0,3}>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
        i++;
      }
      const chunks = [];
      let cur = [];
      buf.forEach(l => {
        if (isBlank(l)) { if (cur.length) { chunks.push(cur); cur = []; } }
        else cur.push(l);
      });
      if (cur.length) chunks.push(cur);
      if (!chunks.length) chunks.push(['']);
      html += `<blockquote>${chunks.map(c => `<p>${renderInline(c.join('\n'))}</p>`).join('')}</blockquote>`;
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(renderInline(lines[i].replace(/^\s*[-*+]\s+/, '')));
        i++;
      }
      html += `<ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>`;
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(renderInline(lines[i].replace(/^\s*\d+[.)]\s+/, '')));
        i++;
      }
      html += `<ol>${items.map(x => `<li>${x}</li>`).join('')}</ol>`;
      continue;
    }

    const para = [];
    while (i < lines.length && !isBlank(lines[i]) && !isBlockStart(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    if (para.length) html += `<p>${renderInline(para.join('\n'))}</p>`;
    else { // safety valve, should not happen
      html += `<p>${renderInline(lines[i])}</p>`;
      i++;
    }
  }
  return html;
}

function stripMarkdown(md) {
  return String(md == null ? '' : md)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, '$1')
    .replace(/==(?:#[0-9a-fA-F]{3,8}\|)?([\s\S]*?)==/g, '$1')
    .replace(/<\/?u>/gi, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/^\s*([-*_])(?:\s*\1){2,}\s*$/gm, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/_([^_\n]+)_/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function excerptOf(md, maxLen = 72) {
  const s = stripMarkdown(md);
  const arr = Array.from(s);
  return arr.length > maxLen ? arr.slice(0, maxLen).join('') + '…' : s;
}
function charCount(md) {
  return Array.from(stripMarkdown(md).replace(/\s+/g, '')).length;
}

/* ---------- storage ---------- */
function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function lsSet(key, val) { try { localStorage.setItem(key, val); return true; } catch (e) { return false; } }
function lsRemove(key) { try { localStorage.removeItem(key); } catch (e) {} }

function cleanEntry(e) {
  const weather = WEATHER[e.weather] ? e.weather : 'sunny';
  return {
    date: e.date,
    weather,
    title: typeof e.title === 'string' ? e.title : '',
    content: typeof e.content === 'string' ? e.content : '',
    createdAt: e.createdAt || new Date().toISOString(),
    updatedAt: e.updatedAt || e.createdAt || new Date().toISOString()
  };
}

function normalizeEntries(raw) {
  const map = new Map();
  (Array.isArray(raw) ? raw : []).forEach(e => {
    if (!e || typeof e !== 'object') return;
    if (!isValidDate(e.date)) return;
    map.set(e.date, cleanEntry(e));
  });
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function loadStoredEntries() {
  const raw = lsGet(STORAGE_KEY);
  if (raw == null) return null; // first launch → seed
  try {
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed) ? parsed : (parsed && parsed.entries);
    if (!Array.isArray(arr)) return null;
    return normalizeEntries(arr);
  } catch (e) { return null; }
}

/* ---------- state ---------- */
const state = {
  entries: [],
  currentDate: null,
  editing: false,
  theme: 'light',
  highlightColor: '#F3D27A',
  searchIndex: 0,
  stats: { tab: 'week', offset: 0, view: 'calendar' },
  animateNext: false,
  storageOk: true,
  exportedFp: ''
};

function sortedEntries() { return state.entries.slice().sort((a, b) => a.date.localeCompare(b.date)); }
function getEntry(date) { return state.entries.find(e => e.date === date) || null; }
function currentEntry() { return state.currentDate ? getEntry(state.currentDate) : null; }
function currentIndex() { return sortedEntries().findIndex(e => e.date === state.currentDate); }
function neighborDate(dir) {
  const list = sortedEntries();
  const idx = list.findIndex(e => e.date === state.currentDate);
  return (idx >= 0 && list[idx + dir]) ? list[idx + dir].date : null;
}

/* ---------- persistence ---------- */
let saveTimer = null;
let storageWarned = false;

function persistNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  const payload = { app: 'yohaku-diary', version: 1, entries: sortedEntries() };
  const ok = lsSet(STORAGE_KEY, JSON.stringify(payload));
  state.storageOk = ok;
  if (!ok && !storageWarned) {
    storageWarned = true;
    showToast('浏览器未能写入本地存储，请及时导出备份');
  }
  refreshExportState();
  return ok;
}

function setSaveIndicator(mode) {
  const saving = mode === 'saving';
  const label = saving ? '正在保存' : '已自动保存';
  $$('.autosave').forEach(el => {
    el.classList.toggle('is-saving', saving);
    el.setAttribute('aria-label', label);
    el.setAttribute('title', label);
    el.innerHTML = `<i></i><span>${label}</span>`;
  });
}

function scheduleSave() {
  setSaveIndicator('saving');
  refreshExportState();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persistNow();
    setSaveIndicator('saved');
  }, 320);
}

function flushSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
    persistNow();
    setSaveIndicator('saved');
  } else if (!state.storageOk) {
    // a previous autosave failed (quota / private mode); retry whenever we leave or hide the page
    persistNow();
  }
}

/* ---------- toast ---------- */
let toastTimer = null;
function hideToast() {
  const root = $('#toastRoot');
  if (!root) return;
  const el = root.firstElementChild;
  if (!el) return;
  el.classList.add('is-leaving');
  setTimeout(() => { if (root.firstElementChild === el) root.innerHTML = ''; }, 210);
}
function showToast(message, opts = {}) {
  const root = $('#toastRoot');
  if (!root) return;
  clearTimeout(toastTimer);
  root.innerHTML = `<div class="toast"><span>${escapeHtml(message)}</span>${opts.actionLabel ? `<button type="button" data-toast-action>${escapeHtml(opts.actionLabel)}</button>` : ''}</div>`;
  const btn = root.querySelector('[data-toast-action]');
  if (btn) {
    btn.addEventListener('click', () => {
      hideToast();
      if (typeof opts.onAction === 'function') opts.onAction();
    });
  }
  const duration = opts.duration || (opts.actionLabel ? 6500 : 3000);
  toastTimer = setTimeout(hideToast, duration);
}

/* ---------- first-run sample diary ---------- */
function buildSeedEntries() {
  const today = todayStr();
  const samples = [
    {
      offset: 0, weather: 'sunny', title: '冬日的留白',
      content: `清晨醒来，窗玻璃上结了一层薄薄的雾。用手指划开一道，外面是**很淡的蓝**。

泡了一杯焙茶，坐在桌前，什么也没做，只是看光一点点移过地板。==#F3D27A|原来无所事事，也是一种积蓄。==

午后去了趟旧书店，买到一本想了很久的随笔集。店主用牛皮纸仔细包好，又在袋口贴了一小枚纸胶带。

> 日子不必填得太满，留一点空白，风才进得来。

---
明天想把书桌整理出来，再写一封信。`
    },
    {
      offset: -1, weather: 'partly', title: '岁末大扫除',
      content: `把书桌和抽屉彻底整理了一遍，翻出许多旧物：

- 一张已经褪色的电影票根
- 高中时用的钢笔
- 写了一半的明信片

<u>原来很多舍不得扔的东西，并不是因为珍贵，而是因为它们替我们记着某一天。</u>

晚上列了新年想做的三件小事，其中一件是：**每个星期，认真写一篇日记。**`
    },
    {
      offset: -2, weather: 'rain', title: '',
      content: `雨下了一整天，没有出门。

中午煮了一锅白菜豆腐味噌汤，热气把厨房的窗蒙成一片白。收音机里在放一首很慢的钢琴曲，连洗碗的声音都变得轻了。

==#BFD8A6|雨天也有雨天的好，世界安静下来，人也跟着慢下来。==

睡前读了几页书，听雨落在空调外机上，滴滴答答。`
    },
    {
      offset: -4, weather: 'wind', title: '周末的早市',
      content: `起了个大早去早市。卖花的婆婆认出了我，多送了两枝尤加利叶，说放在水里能香很久。

买了新鲜的橘子、一小把菠菜，还有刚出炉的芝麻烧饼。回家的路上，风里有糖炒栗子的味道。

## 今日小记
- 早市的花比花店便宜一半
- 芝麻烧饼要趁热吃
- 下周想试试自己烤面包`
    },
    {
      offset: -9, weather: 'cloudy', title: '一个人的电影夜',
      content: `晚上把灯关掉，重看了一遍《小森林》。没有跌宕的情节，只有四季、食物和一个认真生活的人。

有些电影像一碗温热的粥，不惊艳，却让人踏实。

> 如果想过怎样的生活，就先从今天的晚饭开始吧。

看完以后，给自己煮了一小壶热茶。窗外很安静，远处有几盏灯还亮着。`
    },
    {
      offset: -18, weather: 'sunny', title: '图书馆的下午',
      content: `在图书馆待了一整个下午，借了三本书：

1. 一本关于日本美学的随笔
2. 一本植物图鉴
3. 一本薄薄的诗集

==#C9B6DD|喜欢图书馆里纸张和木头混在一起的味道，让人想起下雨前的森林。==

摘抄一句今天读到的话：

> 美不是被制造出来的，而是被发现的。`
    },
    {
      offset: -37, weather: 'snow', title: '十二月，你好',
      content: `今天下了今年的第一场雪，很小，落地就化了。

换了新的月历，十二月的那一页是一幅雪中的小镇。晚上把年初写下的愿望清单翻出来看，有些实现了，有些已经不再重要。

<u>没关系，人本来就会一边走，一边换掉一些愿望。</u>

这个月想慢一点过：好好吃饭，早点睡觉，把想说的话认真说完。`
    },
    {
      offset: -75, weather: 'partly', title: '秋日的散步',
      content: `傍晚沿着河边走了很久。银杏叶落了一地，踩上去有很轻的沙沙声。

遇到一只橘猫，蹲在长椅上看了我一会儿，又若无其事地转过头去。

==#F4A58A|秋天好像总能把人变得温柔一点。==

回家时买了一个烤红薯，捧在手里，一路暖到家门口。`
    },
    {
      offset: -140, weather: 'storm', title: '夏夜',
      content: `夜里突然下起雷雨，闪电把窗帘映成白色。

关掉空调，打开窗，凉风一下子涌进来。雨点砸在楼下的铁皮雨棚上，吵得人心安。

- 听雷声
- 喝冰镇麦茶
- 等雨停

**夏天最奢侈的事情，大概就是一场痛快的雨。**`
    },
    {
      offset: -230, weather: 'sunny', title: '春分',
      content: `春分。白天和夜晚一样长。

阳台上的薄荷冒出了新芽，去年差点被我养死，没想到它自己熬过了冬天。

[青空文库](https://www.aozora.gr.jp/) 上读了一篇很短的小说。虽然有几句看不太懂，但那种安静的语气很喜欢。

==#BFD8A6|春天是重新开始的季节。==

晚上把厚被子收起来，换上了薄一点的毯子。`
    },
    {
      offset: -320, weather: 'cloudy', title: '元旦',
      content: `新的一年，第一天。

没有特意安排什么，睡到自然醒，煮了一碗年糕汤，然后把去年没用完的日记本收进抽屉。

<u>新的一年，不一定要成为更好的人，只要更诚实一点就好。</u>

**今年想做到的事：**
- 少熬夜
- 多走路
- 多记录`
    }
  ];
  const stamp = new Date().toISOString();
  return samples.map(s => {
    const date = addDays(today, s.offset);
    return { date, weather: s.weather, title: s.title, content: s.content, createdAt: stamp, updatedAt: stamp };
  }).sort((a, b) => a.date.localeCompare(b.date));
}
