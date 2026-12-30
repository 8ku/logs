/* ============================================================
   Global search + statistics
   ============================================================ */
function escapeRegExp(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

function highlightText(text, query) {
  const safe = escapeHtml(text);
  const q = (query || '').trim();
  if (!q) return safe;
  try {
    const re = new RegExp(escapeRegExp(escapeHtml(q)), 'gi');
    return safe.replace(re, m => `<mark>${m}</mark>`);
  } catch (e) { return safe; }
}

function buildSearchIndex() {
  return sortedEntries().map(entry => {
    const p = dateParts(entry.date);
    const title = entry.title.trim();
    const plain = stripMarkdown(entry.content);
    const weather = (WEATHER[entry.weather] || WEATHER.sunny).label;
    const meta = `${entry.date} ${p.y}年${p.m}月${p.d}日 ${p.m}月${p.d}日 ${WEEK_CN[p.wd]} ${weather} ${title}`;
    return { entry, p, title, plain, meta, metaLower: meta.toLowerCase(), plainLower: plain.toLowerCase(), titleLower: title.toLowerCase() };
  }).reverse();
}

function searchDiary(query) {
  const q = (query || '').trim().toLowerCase();
  const qCompact = q.replace(/\s+/g, '');
  const index = buildSearchIndex();
  if (!q) {
    return index.map(it => ({
      entry: it.entry, rank: 0,
      snippet: excerptOf(it.entry.content, 74) || '还没有写下正文'
    }));
  }
  const out = [];
  index.forEach(it => {
    const inTitle = it.titleLower.includes(q);
    const inMeta = it.metaLower.includes(q) || (qCompact && it.metaLower.replace(/\s+/g, '').includes(qCompact));
    const inBody = it.plainLower.includes(q);
    if (!inTitle && !inMeta && !inBody) return;
    let rank = 3;
    if (inTitle) rank = 1; else if (inMeta) rank = 2;
    let snippet;
    const pos = it.plainLower.indexOf(q);
    if (pos >= 0 && it.plain) {
      const radius = 28;
      let st = Math.max(0, pos - radius);
      let en = Math.min(it.plain.length, pos + q.length + radius + 18);
      while (st > 0 && st < pos && /[A-Za-z0-9]/.test(it.plain[st - 1] || '')) st--;
      if (st > 0) st++;
      snippet = (st > 0 ? '…' : '') + it.plain.slice(st, en).trim() + (en < it.plain.length ? '…' : '');
    } else {
      snippet = excerptOf(it.entry.content, 74) || '没有正文，只有标题与日期。';
    }
    out.push({ entry: it.entry, rank, snippet });
  });
  out.sort((a, b) => a.rank - b.rank || b.entry.date.localeCompare(a.entry.date));
  return out;
}

function openSearch() {
  state.searchIndex = 0;
  openModal(`
    <section class="search-card" role="dialog" aria-modal="true" aria-label="全局搜索">
      <div class="search-bar">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.5 15.5 4.3 4.3"/></svg>
        <input type="search" class="search-input" id="searchInput" placeholder="搜索标题、正文、日期或天气…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" aria-label="搜索全部日记">
        <span class="search-esc">ESC</span>
        <button type="button" class="search-close" data-close aria-label="关闭搜索"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button>
      </div>
      <div class="search-meta" id="searchMeta"></div>
      <div class="search-results" id="searchResults" role="listbox" aria-label="搜索结果"></div>
    </section>`, {
    kind: 'search',
    backdropClass: 'search-backdrop',
    initialFocus: '#searchInput',
    onMount(root) {
      const input = root.querySelector('#searchInput');
      const resultsEl = root.querySelector('#searchResults');
      const metaEl = root.querySelector('#searchMeta');
      let current = [];

      function paint() {
        const q = input.value;
        current = searchDiary(q);
        if (state.searchIndex >= current.length) state.searchIndex = Math.max(0, current.length - 1);
        if (state.searchIndex < 0) state.searchIndex = 0;
        if (!q.trim()) {
          metaEl.innerHTML = `<span>全部日记</span><span>${current.length} 篇 · 按日期倒序</span>`;
        } else {
          metaEl.innerHTML = `<span>${current.length ? '找到 ' + current.length + ' 篇' : '没有匹配'}</span><span>${current.length ? '↑↓ 选择 · Enter 打开' : ''}</span>`;
        }
        if (!current.length) {
          if (!state.entries.length) {
            resultsEl.innerHTML = `<div class="search-empty"><div class="se-mark">空</div><p>还没有可以搜索的日记</p><span>先写下第一篇，再回来找它。</span></div>`;
          } else {
            resultsEl.innerHTML = `<div class="search-empty"><div class="se-mark">无</div><p>没有找到「${escapeHtml(q.trim())}」</p><span>换一个词试试：一个地点、一个名字，或当时的心情。</span></div>`;
          }
          return;
        }
        resultsEl.innerHTML = current.map((r, i) => {
          const e = r.entry, p = dateParts(e.date);
          const title = e.title.trim();
          return `<button type="button" class="search-row${i === state.searchIndex ? ' is-active' : ''}" role="option" aria-selected="${i === state.searchIndex}" data-result-index="${i}" id="search-opt-${i}">
            <span class="sr-date"><span class="sr-day">${p.d}</span><span class="sr-mon">${p.y}.${pad2(p.m)}</span></span>
            <span class="sr-main">
              <span class="sr-title${title ? '' : ' is-untitled'}" style="display:block;">${title ? highlightText(title, q) : '无题'}</span>
              <span class="sr-snippet" style="display:-webkit-box;">${highlightText(r.snippet, q)}</span>
            </span>
            <span class="sr-side">${weatherIcon(e.weather)}<span class="sr-weekday">${WEEK_CN[p.wd]}</span></span>
          </button>`;
        }).join('');
      }

      function moveActive(next) {
        if (!current.length) return;
        state.searchIndex = (next + current.length) % current.length;
        $$('.search-row', resultsEl).forEach((row, i) => {
          const on = i === state.searchIndex;
          row.classList.toggle('is-active', on);
          row.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        const cur = resultsEl.querySelector('.search-row.is-active');
        if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
      }

      function openIndex(i) {
        const r = current[i];
        if (!r) return;
        closeModal(false);
        navigateToDate(r.entry.date);
      }

      input.addEventListener('input', () => {
        state.searchIndex = 0;
        paint();
      });
      input.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(state.searchIndex + 1); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(state.searchIndex - 1); }
        else if (e.key === 'Enter') { e.preventDefault(); openIndex(state.searchIndex); }
      });
      resultsEl.addEventListener('click', e => {
        const row = e.target.closest('[data-result-index]');
        if (!row) return;
        openIndex(+row.dataset.resultIndex);
      });
      resultsEl.addEventListener('mousemove', e => {
        const row = e.target.closest('[data-result-index]');
        if (!row) return;
        const i = +row.dataset.resultIndex;
        if (i !== state.searchIndex) moveActive(i);
      });
      paint();
    }
  });
}

/* ============================================================
   Statistics
   ============================================================ */
function currentStreak() {
  const set = new Set(state.entries.map(e => e.date));
  let d = todayStr();
  if (!set.has(d)) d = addDays(d, -1);
  let n = 0;
  while (set.has(d) && n < 5000) { n++; d = addDays(d, -1); }
  return n;
}

function rangeStats(start, end) {
  const list = state.entries.filter(e => e.date >= start && e.date <= end);
  let chars = 0;
  list.forEach(e => { chars += charCount(e.content) + Array.from(e.title.trim()).length; });
  return { count: list.length, chars, dates: new Set(list.map(e => e.date)) };
}

function weekStatsData(offset) {
  const start = addDays(startOfWeekStr(todayStr()), offset * 7);
  const end = addDays(start, 6);
  const today = todayStr();
  const rs = rangeStats(start, end);
  const startP = dateParts(start), endP = dateParts(end);
  const label = startP.y === endP.y
    ? `${startP.y}年${startP.m}月${startP.d}日 – ${endP.m}月${endP.d}日`
    : `${startP.y}年${startP.m}月${startP.d}日 – ${endP.y}年${endP.m}月${endP.d}日`;
  const buckets = [];
  for (let i = 0; i < 7; i++) {
    const ds = addDays(start, i);
    const p = dateParts(ds);
    const count = rs.dates.has(ds) ? 1 : 0;
    buckets.push({
      count, isCurrent: ds === today,
      labelHtml: `<b>${WEEK_SHORT[i]}</b><span>${p.d}日</span>`,
      title: `${p.m}月${p.d}日 ${WEEK_CN[p.wd]} · ${count} 篇`
    });
  }
  return { start, end, label, context: offset === 0 ? '本周' : '这一周', count: rs.count, chars: rs.chars, buckets, chartClass: 'weekly' };
}

function monthStatsData(offset) {
  const now = parseDate(todayStr());
  const firstDate = new Date(now.getFullYear(), now.getMonth() + offset, 1, 12);
  const y = firstDate.getFullYear(), m = firstDate.getMonth();
  const lastDate = new Date(y, m + 1, 0, 12);
  const start = fmtDate(firstDate), end = fmtDate(lastDate);
  const today = todayStr();
  const rs = rangeStats(start, end);
  const daysInMonth = lastDate.getDate();
  const startOffset = (firstDate.getDay() + 6) % 7;
  const weeks = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const wi = Math.floor((d - 1 + startOffset) / 7);
    if (!weeks[wi]) weeks[wi] = { from: d, to: d, count: 0, dates: [] };
    weeks[wi].to = d;
    const ds = `${y}-${pad2(m + 1)}-${pad2(d)}`;
    weeks[wi].dates.push(ds);
    if (rs.dates.has(ds)) weeks[wi].count++;
  }
  const buckets = weeks.map((w, i) => ({
    count: w.count,
    isCurrent: w.dates.includes(today),
    labelHtml: `<b>第${i + 1}周</b><span>${w.from}–${w.to}日</span>`,
    title: `第${i + 1}周（${w.from}–${w.to}日）· ${w.count} 篇`
  }));
  return { start, end, label: `${y}年${m + 1}月`, context: offset === 0 ? '本月' : '这个月', count: rs.count, chars: rs.chars, buckets, chartClass: 'monthly' };
}

function yearStatsData(offset) {
  const now = parseDate(todayStr());
  const y = now.getFullYear() + offset;
  const start = `${y}-01-01`, end = `${y}-12-31`;
  const rs = rangeStats(start, end);
  const buckets = [];
  for (let m = 1; m <= 12; m++) {
    const prefix = `${y}-${pad2(m)}`;
    let count = 0;
    rs.dates.forEach(d => { if (d.startsWith(prefix)) count++; });
    buckets.push({
      count,
      isCurrent: offset === 0 && m === now.getMonth() + 1,
      labelHtml: `<b>${m}月</b>`,
      title: `${y}年${m}月 · ${count} 篇`
    });
  }
  return { start, end, label: `${y}年`, context: offset === 0 ? '今年' : '这一年', count: rs.count, chars: rs.chars, buckets, chartClass: 'yearly' };
}

function statsData(tab, offset) {
  if (tab === 'month') return monthStatsData(offset);
  if (tab === 'year') return yearStatsData(offset);
  return weekStatsData(offset);
}

/* ---------- calendar views (week / month / year) ---------- */
function statsDayAria(ds) {
  const p = dateParts(ds);
  return `${p.y}年${p.m}月${p.d}日 ${WEEK_CN[p.wd]}${ds === todayStr() ? '，今天' : ''}${getEntry(ds) ? '，有日记' : '，空白'}`;
}
function statsDayTitle(ds) {
  const p = dateParts(ds), e = getEntry(ds);
  if (!e) return `${p.m}月${p.d}日 ${WEEK_CN[p.wd]} · 空白，点击补写`;
  return `${p.m}月${p.d}日 ${WEEK_CN[p.wd]} · ${e.title.trim() || '有日记'}`;
}
function statsCalLegendHTML(data) {
  return `<div class="stats-cal-legend">
    <span><i class="sc-legend-dot"></i>有日记</span>
    <span><i class="sc-legend-ring"></i>今天</span>
    <span><i class="sc-legend-sq"></i>当前页</span>
    <span class="sc-legend-count">${data.count} 篇</span>
  </div>`;
}

function statsWeekCalHTML(data) {
  const today = todayStr();
  let cells = '';
  for (let i = 0; i < 7; i++) {
    const ds = addDays(data.start, i);
    const p = dateParts(ds), e = getEntry(ds);
    const cls = ['sc-week-cell'];
    if (e) cls.push('has-entry');
    if (ds === today) cls.push('is-today');
    if (ds === state.currentDate) cls.push('is-current');
    if (ds > today && !e) cls.push('is-future');
    const wknd = (i === 0 || i === 6) ? ' is-weekend' : '';
    cells += `<button type="button" class="${cls.join(' ')}" data-stats-date="${ds}" aria-label="${escapeAttr(statsDayAria(ds))}" title="${escapeAttr(statsDayTitle(ds))}">
      <span class="sc-dow${wknd}">${WEEK_SHORT[i]}</span>
      <span class="sc-num">${p.d}</span>
      <span class="sc-foot">${e ? `<span class="sc-wx">${weatherIcon(e.weather)}</span>` : '<i class="sc-empty-dot" aria-hidden="true"></i>'}</span>
    </button>`;
  }
  return `<div class="stats-cal is-week" role="group" aria-label="${escapeAttr(data.label + ' 周历')}">${cells}</div>${statsCalLegendHTML(data)}`;
}

function statsMonthCalHTML(data) {
  const first = parseDate(data.start);
  const y = first.getFullYear(), m = first.getMonth();
  const startOffset = (first.getDay() + 6) % 7;
  const gridStart = addDays(data.start, -startOffset);
  const daysInMonth = parseDate(data.end).getDate();
  const total = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const today = todayStr();
  let cells = '';
  for (let i = 0; i < total; i++) {
    const ds = addDays(gridStart, i);
    const p = dateParts(ds), e = getEntry(ds);
    const out = p.m !== m + 1 || p.y !== y;
    const cls = ['sc-month-cell'];
    if (out) cls.push('is-out');
    if (e) cls.push('has-entry');
    if (ds === today) cls.push('is-today');
    if (ds === state.currentDate) cls.push('is-current');
    if (!out && ds > today && !e) cls.push('is-future');
    cells += `<button type="button" class="${cls.join(' ')}" data-stats-date="${ds}" aria-label="${escapeAttr(statsDayAria(ds))}" title="${escapeAttr(statsDayTitle(ds))}">
      <span class="sc-mnum">${p.d}</span>${e ? '<i class="sc-mdot" aria-hidden="true"></i>' : ''}
    </button>`;
  }
  return `<div class="stats-cal is-month" role="group" aria-label="${escapeAttr(data.label + ' 月历')}">
    <div class="sc-weekdays" aria-hidden="true">${WEEK_SHORT.map((w, i) => `<span${i === 0 || i === 6 ? ' class="is-weekend"' : ''}>${w}</span>`).join('')}</div>
    <div class="sc-month-grid">${cells}</div>
  </div>${statsCalLegendHTML(data)}`;
}

function statsYearCalHTML(data) {
  const y = parseDate(data.start).getFullYear();
  const today = todayStr();
  let months = '';
  for (let m = 1; m <= 12; m++) {
    const first = new Date(y, m - 1, 1, 12);
    const daysInMonth = new Date(y, m, 0, 12).getDate();
    const offset = (first.getDay() + 6) % 7;
    const prefix = `${y}-${pad2(m)}`;
    let cells = '';
    for (let i = 0; i < offset; i++) cells += '<span class="sc-mini-blank" aria-hidden="true"></span>';
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${prefix}-${pad2(d)}`;
      const e = getEntry(ds);
      const cls = ['sc-mini-day'];
      if (e) cls.push('has-entry');
      if (ds === today) cls.push('is-today');
      if (ds === state.currentDate) cls.push('is-current');
      if (ds > today && !e) cls.push('is-future');
      cells += `<button type="button" class="${cls.join(' ')}" data-stats-date="${ds}" aria-label="${escapeAttr(statsDayAria(ds))}" title="${escapeAttr(statsDayTitle(ds))}"><span>${d}</span></button>`;
    }
    const count = data.buckets[m - 1].count;
    months += `<div class="sc-mini">
      <div class="sc-mini-head" title="${y}年${m}月 · ${count} 篇"><span class="sc-mini-name">${m}月</span><span class="sc-mini-count">${count ? count + ' 篇' : ''}</span></div>
      <div class="sc-mini-week" aria-hidden="true">${WEEK_SHORT.map(w => `<span>${w}</span>`).join('')}</div>
      <div class="sc-mini-grid">${cells}</div>
    </div>`;
  }
  return `<div class="stats-cal is-year" role="group" aria-label="${escapeAttr(data.label + ' 年历')}">${months}</div>${statsCalLegendHTML(data)}`;
}

function statsBodyHTML() {
  const tab = state.stats.tab, offset = state.stats.offset;
  const data = statsData(tab, offset);
  const maxCount = Math.max(1, ...data.buckets.map(b => b.count));
  const fmt = n => Number(n).toLocaleString('zh-CN');
  const avg = data.count ? Math.round(data.chars / data.count) : 0;
  const subLine = data.count
    ? `共 ${fmt(data.chars)} 字 · 平均每篇 ${fmt(avg)} 字`
    : '留白也是日记的一部分。';
  const notes = {
    0: '这一段时间还是空白。不妨从今天开始，写下一句话也好。',
    low: '不必每天都写。只要偶尔停下来，记下此刻就够了。',
    mid: '已经写下了不少日子。回头翻看时，会看见时间留下的纹理。',
    high: '几乎每一天都留下了痕迹。愿这些文字，在往后的日子里继续发光。'
  };
  let note;
  if (data.count === 0) note = notes[0];
  else if (tab === 'week') note = data.count >= 5 ? notes.high : data.count >= 2 ? notes.mid : notes.low;
  else if (tab === 'month') note = data.count >= 15 ? notes.high : data.count >= 5 ? notes.mid : notes.low;
  else note = data.count >= 120 ? notes.high : data.count >= 30 ? notes.mid : notes.low;

  const bars = data.buckets.map((b, i) => {
    const h = b.count > 0 ? Math.max(10, Math.round((b.count / maxCount) * 100)) : 0;
    const fillCls = 'bar-fill' + (b.count === 0 ? ' is-zero' : '') + (b.isCurrent ? ' is-accent' : '');
    return `<div class="bar-col${b.isCurrent ? ' is-current' : ''}" title="${escapeAttr(b.title)}">
      <div class="bar-track">
        <div class="${fillCls}" style="--h:${h}%;--i:${i}">
          ${b.count > 0 ? `<span class="bar-value">${b.count}</span>` : ''}
        </div>
      </div>
      <div class="bar-label">${b.labelHtml}</div>
    </div>`;
  }).join('');

  const chartLabel = data.buckets.map(b => b.title).join('；');
  const view = state.stats.view === 'chart' ? 'chart' : 'calendar';
  const viewToggle = `<div class="stats-view-toggle" role="tablist" aria-label="统计视图">
    <button type="button" role="tab" aria-selected="${view === 'chart'}" class="${view === 'chart' ? 'is-active' : ''}" data-stats-view="chart"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4.5 14.5v-5M9 14.5v-11M13.5 14.5v-7"/></svg>图表</button>
    <button type="button" role="tab" aria-selected="${view === 'calendar'}" class="${view === 'calendar' ? 'is-active' : ''}" data-stats-view="calendar"><svg viewBox="0 0 18 18" aria-hidden="true"><rect x="2.6" y="3.8" width="12.8" height="11.4" rx="2.2"/><path d="M2.6 7.4h12.8M6 2.3v3M12 2.3v3"/></svg>日历</button>
  </div>`;
  const cardTitle = view === 'chart'
    ? (tab === 'week' ? '每日篇数' : tab === 'month' ? '每周篇数' : '每月篇数')
    : (tab === 'week' ? '周历' : tab === 'month' ? '月历' : '年历');
  const cardBody = view === 'calendar'
    ? (tab === 'week' ? statsWeekCalHTML(data) : tab === 'month' ? statsMonthCalHTML(data) : statsYearCalHTML(data))
    : `<div class="stats-chart ${data.chartClass}" role="img" aria-label="${escapeAttr(data.context + '日记篇数：' + chartLabel)}">
        <div class="chart-gridlines" aria-hidden="true"><span></span><span></span><span></span></div>
        ${bars}
      </div>`;

  return `
    <div class="stats-toprow">
      <div class="segmented" role="tablist" aria-label="统计范围">
        ${[['week', '周'], ['month', '月'], ['year', '年']].map(([k, label]) => `<button type="button" role="tab" aria-selected="${tab === k}" class="${tab === k ? 'is-active' : ''}" data-stats-tab="${k}">${label}</button>`).join('')}
      </div>
      <div class="period-nav" aria-label="切换统计周期">
        <button type="button" class="period-btn" data-stats-nav="-1" aria-label="上一个周期"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="m11 4-5 5 5 5"/></svg></button>
        <span class="period-label">${data.label}</span>
        <button type="button" class="period-btn" data-stats-nav="1" aria-label="下一个周期" ${offset >= 0 ? 'disabled' : ''}><svg viewBox="0 0 18 18" aria-hidden="true"><path d="m7 4 5 5-5 5"/></svg></button>
        ${offset !== 0 ? `<button type="button" class="period-now" data-stats-reset>回到本期</button>` : ''}
      </div>
    </div>
    <div class="stats-hero">
      <div class="stats-hero-main">
        <span class="stats-context">${data.context}写下</span>
        <span class="stats-number" key="${tab}-${offset}-${data.count}">${data.count}</span>
        <span class="stats-unit">篇</span>
      </div>
      <p class="stats-sub">${subLine}</p>
    </div>
    <div class="stats-chart-card">
      <div class="stats-card-head">
        <span class="stats-card-title">${cardTitle}</span>
        ${viewToggle}
      </div>
      ${cardBody}
    </div>
    <div class="stats-mini">
      <div class="mini-card"><span class="mini-label">连续记录</span><span class="mini-val">${fmt(currentStreak())}<small>天</small></span></div>
      <div class="mini-card"><span class="mini-label">累计日记</span><span class="mini-val">${fmt(state.entries.length)}<small>篇</small></span></div>
      <div class="mini-card"><span class="mini-label">累计字数</span><span class="mini-val">${fmt(state.entries.reduce((n, e) => n + charCount(e.content) + Array.from(e.title.trim()).length, 0))}<small>字</small></span></div>
    </div>
    <p class="stats-note">${note}</p>`;
}

function openStats() {
  state.stats.offset = 0;
  openModal(`
    <section class="stats-sheet" role="dialog" aria-modal="true" aria-labelledby="statsTitle">
      <header class="stats-head">
        <div>
          <p class="eyebrow">INSIGHTS</p>
          <h2 id="statsTitle">日记统计</h2>
        </div>
        <button type="button" class="modal-close" data-close aria-label="关闭统计"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button>
      </header>
      <div id="statsBody"></div>
    </section>`, {
    kind: 'stats',
    backdropClass: 'stats-backdrop',
    initialFocus: '.segmented .is-active',
    onMount(root) {
      const sheet = root.querySelector('.stats-sheet');
      const body = root.querySelector('#statsBody');
      function paint() { body.innerHTML = statsBodyHTML(); }
      paint();
      sheet.addEventListener('click', e => {
        const tabBtn = e.target.closest('[data-stats-tab]');
        if (tabBtn) {
          const key = tabBtn.dataset.statsTab;
          if (key !== state.stats.tab) { state.stats.tab = key; state.stats.offset = 0; paint(); sheet.scrollTop = 0; }
          return;
        }
        const viewBtn = e.target.closest('[data-stats-view]');
        if (viewBtn) {
          const key = viewBtn.dataset.statsView;
          if (key !== state.stats.view) { state.stats.view = key; paint(); }
          return;
        }
        const nav = e.target.closest('[data-stats-nav]');
        if (nav) {
          const dir = +nav.dataset.statsNav;
          if (dir > 0 && state.stats.offset >= 0) return;
          state.stats.offset += dir;
          paint();
          return;
        }
        if (e.target.closest('[data-stats-reset]')) {
          state.stats.offset = 0;
          paint();
          return;
        }
        const day = e.target.closest('[data-stats-date]');
        if (day) {
          const date = day.dataset.statsDate;
          closeModal(false);
          if (getEntry(date)) navigateToDate(date);
          else openNewModal(date);
        }
      });
    }
  });
}
