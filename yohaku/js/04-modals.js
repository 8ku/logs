/* ============================================================
   Modal foundations + weather / new / link / contents
   ============================================================ */
let lastModalFocus = null;
let modalKind = '';

function openModal(html, opts = {}) {
  hideToast();
  lastModalFocus = document.activeElement;
  const root = $('#modalRoot');
  root.innerHTML = `<div class="modal-backdrop ${opts.backdropClass || ''}" data-modal-backdrop>${html}</div>`;
  document.body.classList.add('modal-open');
  modalKind = opts.kind || '';
  if (typeof opts.onMount === 'function') opts.onMount(root);
  if (opts.initialFocus) {
    setTimeout(() => {
      const el = root.querySelector(opts.initialFocus);
      if (el && root.contains(el)) { try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); } }
    }, 30);
  }
}

function closeModal(restoreFocus = true) {
  const root = $('#modalRoot');
  if (!root || !root.innerHTML) return;
  root.innerHTML = '';
  modalKind = '';
  if (!document.body.classList.contains('modal-open') || !$('#confirmRoot').innerHTML) {
    // keep scroll lock only if a confirm dialog is still open
    if (!$('#confirmRoot').innerHTML) document.body.classList.remove('modal-open');
  }
  const target = lastModalFocus;
  lastModalFocus = null;
  if (restoreFocus && target && target.isConnected && typeof target.focus === 'function') {
    try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
  }
}

function openConfirm(opts) {
  hideToast();
  return new Promise(resolve => {
    const root = $('#confirmRoot');
    const previousFocus = document.activeElement;
    confirmResolver = resolve;
    confirmPreviousFocus = previousFocus;
    root.innerHTML = `<div class="confirm-backdrop" data-confirm-backdrop>
      <div class="confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" aria-describedby="confirmMsg">
        <h3 id="confirmTitle">${escapeHtml(opts.title || '请确认')}</h3>
        <p id="confirmMsg">${escapeHtml(opts.message || '')}</p>
        <div class="confirm-actions">
          <button type="button" class="c-cancel" data-confirm="0">${escapeHtml(opts.cancelLabel || '取消')}</button>
          <button type="button" class="c-ok${opts.danger ? ' is-danger' : ''}" data-confirm="1">${escapeHtml(opts.okLabel || '确定')}</button>
        </div>
      </div>
    </div>`;
    document.body.classList.add('modal-open');
    setTimeout(() => {
      const btn = root.querySelector(opts.danger ? '.c-cancel' : '.c-ok');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); } }
    }, 30);
  });
}

let confirmResolver = null;
let confirmPreviousFocus = null;
function settleConfirm(value) {
  const root = $('#confirmRoot');
  if (!confirmResolver) return;
  const resolve = confirmResolver;
  confirmResolver = null;
  root.innerHTML = '';
  if (!$('#modalRoot').innerHTML) document.body.classList.remove('modal-open');
  const target = confirmPreviousFocus;
  confirmPreviousFocus = null;
  if (target && target.isConnected && typeof target.focus === 'function') {
    try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
  }
  resolve(!!value);
}

/* ---------- weather picker ---------- */
function openWeatherModal() {
  const entry = currentEntry();
  if (!entry) return;
  const ta = state.editing ? getEditor() : null;
  const selection = ta ? currentEditorSelection(ta, ta._lastSel) : null;
  const editScroll = $('#editScroll');
  const scrollTop = editScroll ? editScroll.scrollTop : 0;
  const p = dateParts(entry.date);
  openModal(`
    <section class="modal-card weather-card" role="dialog" aria-modal="true" aria-labelledby="weatherTitle">
      <div class="modal-head">
        <div>
          <p class="eyebrow">WEATHER</p>
          <h2 id="weatherTitle">今日天气</h2>
        </div>
        <button type="button" class="modal-close" data-close aria-label="关闭"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button>
      </div>
      <p class="modal-lead">${p.m}月${p.d}日 · ${WEEK_CN[p.wd]}，今天是什么样的天气？</p>
      <div class="weather-grid" role="group" aria-label="选择天气">
        ${WEATHER_KEYS.map(k => `<button type="button" class="weather-opt${entry.weather === k ? ' is-active' : ''}" data-weather="${k}" aria-pressed="${entry.weather === k}">${weatherIcon(k)}<span class="w-label">${WEATHER[k].label}</span><span class="w-en">${WEATHER[k].en}</span></button>`).join('')}
      </div>
      <p class="modal-footnote">选择后自动保存</p>
    </section>`, {
    kind: 'weather',
    initialFocus: '.weather-opt.is-active',
    onMount(root) {
      root.addEventListener('click', e => {
        const btn = e.target.closest('[data-weather]');
        if (!btn) return;
        const key = btn.dataset.weather;
        closeModal(false);
        applyWeatherChoice(key);
        if (state.editing && currentEntry()) {
          renderAll({ focusEditor: true, selection: selection || undefined, scrollTop });
        } else {
          renderAll();
        }
      });
    }
  });
}

/* ---------- new entry ---------- */
function defaultNewDate(preset) {
  if (preset && isValidDate(preset) && !getEntry(preset)) return preset;
  if (preset && isValidDate(preset)) return preset;
  let d = todayStr();
  for (let i = 0; i < 400 && getEntry(d); i++) d = addDays(d, -1);
  return d;
}

function openNewModal(presetDate) {
  const chosen = defaultNewDate(presetDate);
  openModal(`
    <section class="modal-card new-modal" role="dialog" aria-modal="true" aria-labelledby="newTitle">
      <div class="modal-head">
        <div>
          <p class="eyebrow">NEW PAGE</p>
          <h2 id="newTitle">新建日记</h2>
        </div>
        <button type="button" class="modal-close" data-close aria-label="关闭"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button>
      </div>
      <p class="modal-lead">每一天，只写一页。选一个日期，留一点时间给自己。</p>
      <div class="field">
        <label for="newDate">日期</label>
        <input type="date" id="newDate" value="${chosen}" min="1900-01-01" max="2100-12-31">
        <div class="quick-dates" aria-label="快捷日期">
          <button type="button" class="chip-btn" data-quick="0">今天</button>
          <button type="button" class="chip-btn" data-quick="-1">昨天</button>
          <button type="button" class="chip-btn" data-quick="-2">前天</button>
        </div>
        <p class="field-hint" id="newDateNote"></p>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn-ghost" data-close>取消</button>
        <button type="button" class="btn-primary" id="newCreateBtn">开始写</button>
      </div>
    </section>`, {
    kind: 'new',
    initialFocus: '#newDate',
    onMount(root) {
      const input = root.querySelector('#newDate');
      const note = root.querySelector('#newDateNote');
      const btn = root.querySelector('#newCreateBtn');

      function refresh() {
        const date = input.value;
        if (!isValidDate(date)) {
          note.textContent = '请选择一个有效的日期。';
          note.classList.add('is-warn');
          btn.disabled = true;
          btn.textContent = '开始写';
          return;
        }
        btn.disabled = false;
        if (getEntry(date)) {
          note.textContent = '这一天已经有日记了，将直接为你打开那一页。';
          note.classList.add('is-warn');
          btn.textContent = '打开这一天';
        } else {
          note.textContent = '将在这天写下一张新页面，默认天气为「晴」，稍后可以更改。';
          note.classList.remove('is-warn');
          btn.textContent = '开始写';
        }
      }

      function submit() {
        const date = input.value;
        if (!isValidDate(date)) { input.focus(); return; }
        flushSave();
        closeModal(false);
        if (getEntry(date)) {
          navigateToDate(date);
          showToast('已为你打开这一天的日记');
        } else {
          createEntry(date);
        }
      }

      root.querySelectorAll('[data-quick]').forEach(b => b.addEventListener('click', () => {
        input.value = addDays(todayStr(), +b.dataset.quick);
        refresh();
      }));
      input.addEventListener('input', refresh);
      input.addEventListener('change', refresh);
      btn.addEventListener('click', submit);
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
      });
      refresh();
    }
  });
}

/* ---------- external link ---------- */
function openLinkModal(sel) {
  const ta = getEditor();
  if (!ta) return;
  const selected = ta.value.slice(sel.start, sel.end).replace(/\s*\n\s*/g, ' ');
  openModal(`
    <section class="modal-card link-modal" role="dialog" aria-modal="true" aria-labelledby="linkTitle">
      <div class="modal-head">
        <div>
          <p class="eyebrow">LINK</p>
          <h2 id="linkTitle">插入外部链接</h2>
        </div>
        <button type="button" class="modal-close" data-close aria-label="关闭"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button>
      </div>
      <p class="modal-lead">链接在展示页会以新窗口打开，手机上会跳转到对应浏览器或应用。</p>
      <div class="field">
        <label for="linkText">链接文字 <span style="font-weight:400;opacity:.65;">（可留空）</span></label>
        <input type="text" id="linkText" maxlength="120" value="${escapeAttr(selected)}" placeholder="例如：青空文库" autocomplete="off">
      </div>
      <div class="field">
        <label for="linkUrl">链接地址</label>
        <input type="url" id="linkUrl" value="" placeholder="https://example.com" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false">
        <p class="field-error" id="linkError" aria-live="polite"></p>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn-ghost" data-close>取消</button>
        <button type="button" class="btn-primary" id="linkApply">插入链接</button>
      </div>
    </section>`, {
    kind: 'link',
    initialFocus: selected ? '#linkUrl' : '#linkText',
    onMount(root) {
      const textInput = root.querySelector('#linkText');
      const urlInput = root.querySelector('#linkUrl');
      const errorEl = root.querySelector('#linkError');
      function submit() {
        const url = urlInput.value.trim();
        if (!url) {
          errorEl.textContent = '请填写链接地址，例如 https://example.com';
          urlInput.focus();
          return;
        }
        if (!normalizeUrl(url)) {
          errorEl.textContent = '这个地址看起来不太对，请输入 http(s):// 或 mailto: 开头的有效链接。';
          urlInput.focus();
          return;
        }
        errorEl.textContent = '';
        closeModal(false);
        insertLinkAt(textInput.value, url, sel);
      }
      root.querySelector('#linkApply').addEventListener('click', submit);
      [textInput, urlInput].forEach(inp => inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); submit(); }
      }));
      urlInput.addEventListener('input', () => { if (errorEl.textContent) errorEl.textContent = ''; });
    }
  });
}

/* ---------- contents & calendar ---------- */
function monthStartOf(dateStr) {
  const p = dateParts(dateStr);
  return new Date(p.y, p.m - 1, 1, 12, 0, 0, 0);
}
function shiftMonth(monthDate, n) {
  return new Date(monthDate.getFullYear(), monthDate.getMonth() + n, 1, 12, 0, 0, 0);
}

function calendarCellsHTML(monthDate, selectedDate) {
  const y = monthDate.getFullYear(), m = monthDate.getMonth();
  const first = new Date(y, m, 1, 12, 0, 0, 0);
  const startOffset = (first.getDay() + 6) % 7;
  const gridStart = addDays(fmtDate(first), -startOffset);
  const today = todayStr();
  let out = '';
  for (let i = 0; i < 42; i++) {
    const ds = addDays(gridStart, i);
    const p = dateParts(ds);
    const other = (p.m !== m + 1) || (p.y !== y);
    const has = !!getEntry(ds);
    out += `<button type="button" class="cal-day${other ? ' is-out' : ''}${ds === today ? ' is-today' : ''}${ds === selectedDate ? ' is-selected' : ''}${has ? ' has-entry' : ''}" data-cal-date="${ds}" aria-label="${cnDate(ds)}${has ? '，有日记' : '，空白'}${ds === today ? '，今天' : ''}"${ds === selectedDate ? ' aria-current="date"' : ''}><span>${p.d}</span>${has ? '<i class="cal-dot" aria-hidden="true"></i>' : ''}</button>`;
  }
  return out;
}

function contentsInnerHTML(monthDate) {
  const y = monthDate.getFullYear(), m = monthDate.getMonth() + 1;
  const selected = state.currentDate || todayStr();
  const monthPrefix = `${y}-${pad2(m)}`;
  const monthCount = state.entries.filter(e => e.date.startsWith(monthPrefix)).length;
  const rows = sortedEntries().reverse().map(e => {
    const p = dateParts(e.date);
    const title = e.title.trim();
    const ex = excerptOf(e.content, 42);
    return `<button type="button" class="entry-row${e.date === state.currentDate ? ' is-current' : ''}" data-entry-date="${e.date}">
      <span class="er-date"><span class="er-day">${p.d}</span><span class="er-month">${p.y}.${pad2(p.m)}</span></span>
      <span class="er-main">
        <span class="er-title${title ? '' : ' is-untitled'}">${title ? escapeHtml(title) : '无题'}</span>
        <span class="er-excerpt">${ex ? escapeHtml(ex) : '还没有写下正文'}</span>
      </span>
      <span class="er-w">${weatherIcon(e.weather)}</span>
    </button>`;
  }).join('');
  return `
    <div class="contents-head">
      <div>
        <p class="eyebrow">CONTENTS</p>
        <h2 id="contentsTitle">目录</h2>
      </div>
      <button type="button" class="modal-close" data-close aria-label="关闭目录"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button>
    </div>
    <div class="contents-grid">
      <section class="cal-panel" aria-label="日历">
        <div class="cal-nav">
          <button type="button" class="cal-navbtn" data-cal-nav="-1" aria-label="上个月"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="m11 4-5 5 5 5"/></svg></button>
          <h3 class="cal-title">${y}年${m}月</h3>
          <button type="button" class="cal-navbtn" data-cal-nav="1" aria-label="下个月"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="m7 4 5 5-5 5"/></svg></button>
          <button type="button" class="cal-today-btn" id="calToday">回到今天</button>
        </div>
        <div class="cal-weekdays" aria-hidden="true">${WEEK_SHORT.map(w => `<span>${w}</span>`).join('')}</div>
        <div class="cal-grid" role="group" aria-label="${y}年${m}月日历">${calendarCellsHTML(monthDate, selected)}</div>
        <div class="cal-legend">
          <span><i></i>有日记</span>
          <span><i class="ring"></i>今天</span>
          <span><i class="sq"></i>当前页</span>
          <span style="margin-left:auto;">本月 ${monthCount} 篇</span>
        </div>
      </section>
      <section class="entry-list-panel" aria-label="全部日记">
        <div class="entry-list-head"><span>全部日记</span><span>${state.entries.length} 篇</span></div>
        <div class="entry-list">${rows || '<div class="entry-empty">还没有日记。<br>点击日历上任意一天，写下第一篇。</div>'}</div>
      </section>
    </div>
    <div class="contents-foot">点击带圆点的日期翻到那一页；点击空白日期，可以直接补写那一天。</div>`;
}

function openContentsModal() {
  let monthDate = monthStartOf(state.currentDate || todayStr());
  openModal(`<section class="modal-card contents-card" role="dialog" aria-modal="true" aria-labelledby="contentsTitle"></section>`, {
    kind: 'contents',
    backdropClass: 'contents-backdrop',
    initialFocus: '.modal-close',
    onMount(root) {
      const card = root.querySelector('.contents-card');
      function paint() { card.innerHTML = contentsInnerHTML(monthDate); }
      paint();
      root.addEventListener('click', e => {
        const nav = e.target.closest('[data-cal-nav]');
        if (nav) {
          monthDate = shiftMonth(monthDate, +nav.dataset.calNav);
          paint();
          return;
        }
        if (e.target.closest('#calToday')) {
          monthDate = monthStartOf(todayStr());
          paint();
          return;
        }
        const cell = e.target.closest('[data-cal-date]');
        if (cell) {
          const date = cell.dataset.calDate;
          if (getEntry(date)) {
            closeModal(false);
            navigateToDate(date);
          } else {
            closeModal(false);
            openNewModal(date);
          }
          return;
        }
        const row = e.target.closest('[data-entry-date]');
        if (row) {
          closeModal(false);
          navigateToDate(row.dataset.entryDate);
        }
      });
    }
  });
}
