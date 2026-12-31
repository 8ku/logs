/* ============================================================
   Page rendering, reading / editing, dock, formatting, gestures
   ============================================================ */
function weatherChipHTML(key, clickable) {
  const k = WEATHER[key] ? key : 'sunny';
  const w = WEATHER[k];
  const inner = `${weatherIcon(k)}<span class="weather-label">${w.label}</span>` +
    (clickable ? `<svg class="w-chev" viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>` : '');
  if (clickable) {
    return `<button type="button" class="weather-chip is-button" data-action="weather" aria-label="天气：${w.label}，点击更换">${inner}</button>`;
  }
  return `<div class="weather-chip" role="img" aria-label="天气：${w.label}">${inner}</div>`;
}

function weatherBadgeHTML(key) {
  const k = WEATHER[key] ? key : 'sunny';
  const w = WEATHER[k];
  return `<div class="weather-badge" role="img" aria-label="天气：${w.label}">
    ${weatherIcon(k)}
    <span class="wb-text"><span class="wb-label">${w.label}</span><span class="wb-en">${w.en}</span></span>
  </div>`;
}

function pageHeadHTML(entry) {
  const p = dateParts(entry.date);
  return `<header class="page-head display-head">
    <time class="date-lockup" datetime="${entry.date}" aria-label="${p.y}年${p.m}月${p.d}日 ${WEEK_CN[p.wd]}">
      <span class="date-day" aria-hidden="true">${p.d}</span>
      <span class="date-meta">
        <span class="date-ym">${p.y} <i>·</i> ${MONTH_CN[p.m - 1]}</span>
        <span class="date-week">${WEEK_CN[p.wd]} <em>${WEEK_EN[p.wd]}</em></span>
      </span>
    </time>
    ${weatherBadgeHTML(entry.weather)}
  </header>`;
}

function emptyNoteHTML(entry) {
  const label = entry.title.trim() ? '标题已写好，正文还空着。' : '这一页还没有落笔。';
  return `<div class="empty-note">
    <div class="enso" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M47.5 11.5C34.8 2.6 15.4 7.4 9.2 23.6 3.2 40 16.6 55.2 32.8 54.3c15.2-.8 24.6-12.8 22.7-26.7-.8-7.3-4.5-12.6-8.6-15.8"/></svg></div>
    <p>${label}</p>
    <button type="button" class="ink-btn" data-action="edit">写下此刻</button>
  </div>`;
}

function displayPageHTML(entry, pageNo, total, opts = {}) {
  const empty = !entry.content.trim();
  const body = empty ? emptyNoteHTML(entry) : renderMarkdown(entry.content);
  const p = dateParts(entry.date);
  const titleHtml = entry.title.trim()
    ? `<h1 class="entry-title">${escapeHtml(entry.title.trim())}</h1>
      <div class="title-rule" aria-hidden="true"><span></span></div>`
    : '';
  return `<div class="page display" data-date="${entry.date}">
    <div class="page-scroll" id="pageScroll">
      ${pageHeadHTML(entry)}
      ${titleHtml}
      <article class="prose md">${body}</article>
    </div>
    <footer class="page-foot">
      <span class="foot-no">No. ${String(pageNo).padStart(2, '0')}</span>
      <span class="foot-year">${p.y}</span>
      <span class="foot-end">
        <span class="foot-tools">
          <button type="button" class="foot-btn foot-btn-delete" data-action="delete" aria-label="删除这一页" title="删除这一页"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.8 7l.8 12.1a1 1 0 0 0 1 .9h6.8a1 1 0 0 0 1-.9L17.2 7M10 10.8v5.4M14 10.8v5.4"/></svg></button>
          <button type="button" class="foot-btn" data-action="edit" aria-label="编辑这一页" title="编辑这一页（E）"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15.6 5.4 3 3M4 20l1-4.2L16.4 4.4a1.5 1.5 0 0 1 2.2 0l1 1a1.5 1.5 0 0 1 0 2.2L8.2 19 4 20Z"/></svg></button>
          
        </span>
      </span>
    </footer>
  </div>`;
}

function hlPopHTML() {
  const cur = state.highlightColor;
  return `<div class="hl-pop" id="hlPop" role="dialog" aria-label="选择高亮颜色" hidden>
    <div class="hl-pop-head"><span>高亮颜色</span><button type="button" class="hl-pop-close" data-action="hl-close" aria-label="关闭颜色面板"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="m3 3 8 8M11 3l-8 8"/></svg></button></div>
    <div class="hl-swatches">
      ${HIGHLIGHT_PALETTE.map(p => `<button type="button" class="swatch${p.color === cur ? ' is-active' : ''}" style="--c:${p.color}" data-hl-color="${p.color}" title="${p.name} ${p.color}" aria-label="${p.name}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="m2.5 7.2 3 3 6-6.4"/></svg></button>`).join('')}
    </div>
    <label class="hl-custom">
      <span class="hl-custom-chip" id="hlCustomChip" style="background:${cur}"></span>
      <span>自定义颜色</span>
      <span class="hl-custom-code" id="hlCustomCode">${cur}</span>
      <input type="color" id="hlCustom" value="${cur}" aria-label="自定义高亮颜色">
    </label>
    <p class="hl-pop-tip">选一个颜色，会直接应用到选中的文字；没有选中文字时，只更换当前高亮色。</p>
  </div>`;
}

function editPageHTML(entry, pageNo, total) {
  const p = dateParts(entry.date);
  return `<div class="page is-editing" data-date="${entry.date}">
    <div class="page-scroll edit-scroll" id="editScroll">
      <div class="edit-top">
        <div class="edit-meta">
          <div class="edit-meta-left">
            <input type="date" class="edit-date" id="editDate" value="${entry.date}" min="1900-01-01" max="2100-12-31" aria-label="修改这一页的日期" title="修改这一页的日期">
            ${weatherChipHTML(entry.weather, true)}
          </div>
          <div class="edit-meta-actions">
            <span class="autosave edit-autosave" role="status" aria-label="已自动保存" title="已自动保存"><i></i><span>已自动保存</span></span>
            <button type="button" class="meta-icon-btn ghost" data-action="cancel" aria-label="取消编辑" title="取消编辑（放弃本次修改）"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/></svg></button>
            <button type="button" class="meta-icon-btn primary" data-action="done" aria-label="保存" title="保存"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.5 12.5 4.2 4.2L18.5 8"/></svg></button>
          </div>
        </div>
        <input class="title-input" id="titleInput" type="text" maxlength="80" placeholder="无题 · 标题可留空" value="${escapeAttr(entry.title)}" aria-label="日记标题" autocomplete="off" enterkeyhint="next">
      </div>
      <div class="editor-wrap">
        <textarea id="editor" class="editor" spellcheck="false" placeholder="今天发生了什么？&#10;&#10;支持 Markdown：**加粗**、==高亮==、&lt;u&gt;下划线&lt;/u&gt;、[链接](https://example.com)" aria-label="日记正文">${escapeHtml(entry.content)}</textarea>
      </div>
      <div class="editor-toolbar" role="toolbar" aria-label="文字格式工具">
        <div class="tool-scroll">
          <button type="button" class="tool-btn" data-format="bold" title="加粗 (Ctrl/⌘ + B)" aria-label="加粗"><span class="tb-b" aria-hidden="true">B</span><span>加粗</span></button>
          <div class="hl-wrap">
            <button type="button" class="tool-btn tool-hl" data-format="highlight" title="高亮选中的文字" aria-label="高亮"><span class="hl-dot" id="hlDot" style="background:${state.highlightColor}"></span><span>高亮</span></button>
            <button type="button" class="tool-caret" id="hlCaret" aria-label="选择高亮颜色" aria-haspopup="true" aria-expanded="false"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg></button>
          </div>
          <button type="button" class="tool-btn" data-format="underline" title="下划线 (Ctrl/⌘ + U)" aria-label="下划线"><span class="tb-u" aria-hidden="true">U</span><span>下划线</span></button>
          <button type="button" class="tool-btn" data-format="divider" title="插入分隔线 ---" aria-label="分隔线"><svg class="tb-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8h12"/><path d="M8 4.5v7" opacity=".35"/></svg><span>分隔线</span></button>
          <button type="button" class="tool-btn" data-format="link" title="插入外部链接" aria-label="外部链接"><svg class="tb-ic" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.8 9.2a3 3 0 0 0 4.2 0l1.8-1.8a3 3 0 0 0-4.2-4.2l-1 1"/><path d="M9.2 6.8a3 3 0 0 0-4.2 0L3.2 8.6a3 3 0 0 0 4.2 4.2l1-1"/></svg><span>链接</span></button>
        </div>
      </div>
    </div>
    <footer class="page-foot">
      <span>No. ${String(pageNo).padStart(2, '0')}</span>
      <span class="foot-edit">正在书写</span>
      <span>${p.y}</span>
    </footer>
  </div>`;
}

function emptyBookHTML() {
  return `<div class="page display">
    <div class="page-scroll" style="display:flex;align-items:center;justify-content:center;text-align:center;">
      <div class="empty-note" style="padding-top:0;">
        <div class="enso" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M47.5 11.5C34.8 2.6 15.4 7.4 9.2 23.6 3.2 40 16.6 55.2 32.8 54.3c15.2-.8 24.6-12.8 22.7-26.7-.8-7.3-4.5-12.6-8.6-15.8"/></svg></div>
        <p>还没有日记。<br>从今天开始，写下一件小事吧。</p>
        <button type="button" class="ink-btn" data-action="new">＋ 写下第一篇</button>
      </div>
    </div>
    <footer class="page-foot"><span>No. —</span><span>${new Date().getFullYear()}</span></footer>
  </div>`;
}

function rememberLastDate() {
  if (state.currentDate) lsSet(LAST_KEY, state.currentDate); else lsRemove(LAST_KEY);
}

function renderPage(opts = {}) {
  const host = $('#pageHost');
  const entry = currentEntry();
  const list = sortedEntries();
  const idx = currentIndex();
  const enter = !!opts.enter;

  if (!entry) {
    host.innerHTML = emptyBookHTML();
  } else if (state.editing) {
    host.innerHTML = editPageHTML(entry, idx + 1, list.length);
  } else {
    host.innerHTML = displayPageHTML(entry, idx + 1, list.length);
  }
  const pageEl = host.firstElementChild;
  if (pageEl && enter) pageEl.classList.add('enter');

  $('#bookWrap').parentElement.classList.toggle('is-editing', !!state.editing && !!entry);
  $('#app').classList.toggle('is-editing', !!state.editing && !!entry);
  document.title = entry
    ? `${entry.title.trim() || cnMonthDay(entry.date)} · 余白`
    : '余白 · 日记';

  if (entry && state.editing) {
    const ta = $('#editor');
    if (ta) {
      if (opts.focusEditor) {
        try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
        const sel = opts.selection || { start: ta.value.length, end: ta.value.length };
        try { ta.setSelectionRange(sel.start, sel.end); } catch (e) {}
        ta._lastSel = { start: ta.selectionStart, end: ta.selectionEnd };
      }
      const sc = $('#editScroll');
      if (sc && opts.scrollTop != null) sc.scrollTop = opts.scrollTop;
    }
  }
  updateArrows();
}

function updateArrows() {
  const prev = $('#arrowPrev'), next = $('#arrowNext');
  if (!prev || !next) return;
  const list = sortedEntries();
  const idx = list.findIndex(e => e.date === state.currentDate);
  const blocked = state.editing || !!activeTurn || !!activeDrag || !state.currentDate;
  prev.disabled = blocked || idx <= 0;
  next.disabled = blocked || idx < 0 || idx >= list.length - 1;
}

function renderDock() {
  const dock = $('#dock');
  const entry = currentEntry();
  if (!entry) {
    dock.classList.remove('is-edit');
    dock.innerHTML = `<button type="button" class="btn-primary dock-start" data-action="new" style="padding:0 22px;">＋ 写下第一篇</button>`;
    updateArrows();
    return;
  }
  if (state.editing) {
    dock.classList.add('is-edit');
    dock.innerHTML = `
      <span class="autosave" id="autosave"><i></i>已自动保存</span>
      <button type="button" class="dock-text dock-cancel" data-action="cancel">取消</button>
      <button type="button" class="btn-primary" data-action="done">保存</button>`;
  } else {
    const list = sortedEntries();
    const idx = list.findIndex(e => e.date === state.currentDate);
    const today = todayStr();
    const rel = entry.date === today ? '今天' : cnMonthDay(entry.date);
    dock.classList.remove('is-edit');
    dock.innerHTML = `
      <button type="button" class="dock-icon" data-action="prev" aria-label="上一篇日记" title="上一篇（←）" ${idx <= 0 ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg></button>
      <button type="button" class="dock-center" data-action="contents" aria-label="打开目录与日历" title="目录与日历">
        <span class="dock-count">${idx + 1} / ${list.length}</span>
        <span class="dock-sub">${rel} · 目录</span>
      </button>
      <button type="button" class="dock-icon" data-action="next" aria-label="下一篇日记" title="下一篇（→）" ${idx >= list.length - 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg></button>
      <span class="dock-divider" aria-hidden="true"></span>
      <button type="button" class="dock-new" data-action="new" aria-label="新建日记" title="新建日记（N）"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>新建</span></button>`;
  }
  updateArrows();
}

function renderAll(opts = {}) {
  renderPage(opts);
  renderDock();
}

/* ---------- navigation ---------- */
function applyTurnCommit(dir) {
  const target = neighborDate(dir);
  if (!target) { renderAll(); return; }
  state.editing = false;
  editSnapshot = null;
  state.currentDate = target;
  state.animateNext = false;
  rememberLastDate();
  renderAll();
  updateArrows();
}

function navigateToDate(date, opts = {}) {
  if (!isValidDate(date)) return;
  flushSave();
  state.editing = false;
  editSnapshot = null;
  closeHlPop();
  state.currentDate = date;
  state.animateNext = opts.animate !== false;
  rememberLastDate();
  renderAll({ enter: state.animateNext });
  state.animateNext = false;
}

function goToday() {
  const today = todayStr();
  if (getEntry(today)) {
    if (state.currentDate === today && !state.editing) return;
    navigateToDate(today);
  } else {
    openNewModal(today);
  }
}

/* ---------- reading / editing lifecycle ---------- */
let editSnapshot = null;

function captureEditSnapshot(entry, isNew, prevDate) {
  editSnapshot = {
    date: entry.date,
    weather: entry.weather,
    title: entry.title,
    content: entry.content,
    updatedAt: entry.updatedAt,
    prevDate: prevDate === undefined ? state.currentDate : prevDate,
    isNew: !!isNew
  };
}

function startEdit() {
  const entry = currentEntry();
  if (!entry) return;
  hideToast();
  captureEditSnapshot(entry, false);
  state.editing = true;
  renderAll({ focusEditor: false });
  const ta = $('#editor');
  if (ta) {
    try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
    const pos = ta.value.length;
    try { ta.setSelectionRange(pos, pos); } catch (e) {}
    ta._lastSel = { start: pos, end: pos };
  }
}

function finishEdit() {
  const entry = currentEntry();
  if (entry) {
    entry.title = entry.title.trim();
    entry.updatedAt = new Date().toISOString();
  }
  flushSave();
  const savedOk = state.storageOk;
  closeHlPop();
  state.editing = false;
  editSnapshot = null;
  renderAll();
  showToast(savedOk ? '这一页已保存' : '已离开编辑，但浏览器未能保存，请及时导出备份');
}

function cancelEdit() {
  if (!state.editing) return;
  const snap = editSnapshot;
  const entry = currentEntry();
  clearTimeout(saveTimer);
  saveTimer = null;
  closeHlPop();
  state.editing = false;
  state.animateNext = false;
  editSnapshot = null;
  let message = '已取消，本次修改未保存';
  if (snap && snap.isNew) {
    // A page created for this editing session leaves no trace when cancelled.
    if (entry) state.entries = state.entries.filter(e => e !== entry);
    const rest = sortedEntries();
    const prevOk = snap.prevDate && getEntry(snap.prevDate) ? snap.prevDate : null;
    state.currentDate = prevOk || (rest.length ? rest[rest.length - 1].date : null);
    message = '已取消新建';
  } else if (snap && entry) {
    // Put back the page exactly as it was before editing began (date, weather, title, body).
    const dateTaken = getEntry(snap.date) && getEntry(snap.date) !== entry;
    if (!dateTaken) {
      entry.date = snap.date;
      state.entries.sort((a, b) => a.date.localeCompare(b.date));
      state.currentDate = snap.date;
    }
    entry.title = snap.title;
    entry.content = snap.content;
    entry.weather = snap.weather;
    if (snap.updatedAt) entry.updatedAt = snap.updatedAt;
  }
  persistNow();
  const savedOk = state.storageOk;
  rememberLastDate();
  renderAll();
  showToast(savedOk ? message : `${message}；但浏览器未能保存，请及时导出备份`);
}

function requestDeleteEntry() {
  const entry = currentEntry();
  if (!entry) return;
  flushSave();
  const label = entry.title.trim() ? `「${entry.title.trim()}」` : cnDate(entry.date);
  openConfirm({
    title: '删除这一页？',
    message: `${label}将被永久移除，此操作无法撤销。`,
    okLabel: '删除',
    danger: true
  }).then(ok => { if (ok) deleteCurrentEntry(); });
}

function deleteCurrentEntry() {
  const entry = currentEntry();
  if (!entry) return;
  const backup = JSON.parse(JSON.stringify(entry));
  const list = sortedEntries();
  const idx = list.findIndex(e => e.date === entry.date);
  state.entries = state.entries.filter(e => e.date !== entry.date);
  const rest = sortedEntries();
  const next = rest[Math.min(idx, rest.length - 1)] || null;
  state.editing = false;
  state.currentDate = next ? next.date : null;
  state.animateNext = false;
  closeHlPop();
  persistNow();
  rememberLastDate();
  renderAll({ enter: !!next });
  showToast(`已删除 ${cnMonthDay(entry.date)} 的日记`, {
    actionLabel: '撤销',
    onAction: () => {
      if (getEntry(backup.date)) return;
      state.entries.push(backup);
      state.entries.sort((a, b) => a.date.localeCompare(b.date));
      state.currentDate = backup.date;
      state.editing = false;
      persistNow();
      rememberLastDate();
      renderAll({ enter: true });
      showToast('日记已恢复');
    }
  });
}

function createEntry(date) {
  if (!isValidDate(date)) return null;
  const existing = getEntry(date);
  if (existing) return existing;
  const prevDate = state.currentDate;
  const stamp = new Date().toISOString();
  const entry = { date, weather: 'sunny', title: '', content: '', createdAt: stamp, updatedAt: stamp };
  state.entries.push(entry);
  state.entries.sort((a, b) => a.date.localeCompare(b.date));
  state.currentDate = date;
  state.editing = true;
  captureEditSnapshot(entry, true, prevDate);
  state.animateNext = false;
  closeHlPop();
  persistNow();
  rememberLastDate();
  renderAll({ focusEditor: true, selection: { start: 0, end: 0 } });
  return entry;
}

function changeEntryDate(newDate, input) {
  const entry = currentEntry();
  if (!entry || !state.editing) return;
  if (!isValidDate(newDate)) { if (input) input.value = entry.date; return; }
  if (newDate === entry.date) return;
  if (getEntry(newDate)) {
    if (input) input.value = entry.date;
    showToast(`${cnMonthDay(newDate)} 已经有日记了，请换一天`);
    return;
  }
  const ta = getEditor();
  const sel = ta ? { start: ta.selectionStart, end: ta.selectionEnd } : { start: 0, end: 0 };
  const sc = $('#editScroll');
  const scrollTop = sc ? sc.scrollTop : 0;
  entry.date = newDate;
  entry.updatedAt = new Date().toISOString();
  state.entries.sort((a, b) => a.date.localeCompare(b.date));
  state.currentDate = newDate;
  persistNow();
  rememberLastDate();
  renderAll({ focusEditor: true, selection: sel, scrollTop });
  showToast(`这一页已改到 ${cnMonthDay(newDate)}`);
}

function applyWeatherChoice(key) {
  const entry = currentEntry();
  if (!entry || !WEATHER[key]) return;
  entry.weather = key;
  entry.updatedAt = new Date().toISOString();
  persistNow();
}

/* ---------- formatting toolbar ---------- */
let hlPopOpen = false;
let hlSavedSel = null;

function getEditor() { return $('#editor'); }

function currentEditorSelection(ta, fallback) {
  if (!ta) return { start: 0, end: 0 };
  let start = ta.selectionStart, end = ta.selectionEnd;
  if ((start == null || end == null) && fallback) { start = fallback.start; end = fallback.end; }
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

function setEditorValue(ta, value, selStart, selEnd) {
  ta.value = value;
  const entry = currentEntry();
  if (entry) {
    entry.content = value;
    entry.updatedAt = new Date().toISOString();
  }
  try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
  try { ta.setSelectionRange(selStart, selEnd); } catch (e) {}
  ta._lastSel = { start: selStart, end: selEnd };
  scheduleSave();
}

function applyWrap(ta, sel, pre, suf, placeholder) {
  const val = ta.value;
  const start = sel.start, end = sel.end;
  if (start === end) {
    const ins = pre + placeholder + suf;
    const nv = val.slice(0, start) + ins + val.slice(end);
    const ps = start + pre.length, pe = ps + placeholder.length;
    setEditorValue(ta, nv, ps, pe);
    return;
  }
  const selText = val.slice(start, end);
  if (selText.length >= pre.length + suf.length && selText.startsWith(pre) && selText.endsWith(suf)) {
    const inner = selText.slice(pre.length, selText.length - suf.length);
    setEditorValue(ta, val.slice(0, start) + inner + val.slice(end), start, start + inner.length);
    return;
  }
  if (start >= pre.length && val.slice(end, end + suf.length) === suf && val.slice(start - pre.length, start) === pre) {
    const ns = start - pre.length, ne = end + suf.length;
    setEditorValue(ta, val.slice(0, ns) + selText + val.slice(ne), ns, ns + selText.length);
    return;
  }
  const ns = start + pre.length, ne = end + pre.length;
  setEditorValue(ta, val.slice(0, start) + pre + selText + suf + val.slice(end), ns, ne);
}

function applyHighlight(ta, sel, colorInput) {
  const color = normalizeHex(colorInput) || '#F3D27A';
  const hex = color.slice(1);
  const pre = '==#' + hex + '|', suf = '==';
  const val = ta.value;
  const start = sel.start, end = sel.end;
  const placeholder = '高亮文字';
  if (start === end) {
    const nv = val.slice(0, start) + pre + placeholder + suf + val.slice(end);
    const ps = start + pre.length, pe = ps + placeholder.length;
    setEditorValue(ta, nv, ps, pe);
    return;
  }
  const selText = val.slice(start, end);
  // whole highlight is selected: recolor, or unwrap if the colour matches
  const whole = /^==(?:#([0-9a-fA-F]{3,6})\|)?((?:(?!==)[\s\S])+?)==$/.exec(selText);
  if (whole) {
    const inner = whole[2];
    const cur = whole[1] ? normalizeHex(whole[1]) : null;
    if (cur === color) {
      setEditorValue(ta, val.slice(0, start) + inner + val.slice(end), start, start + inner.length);
    } else {
      const repl = pre + inner + suf;
      setEditorValue(ta, val.slice(0, start) + repl + val.slice(end), start + pre.length, start + pre.length + inner.length);
    }
    return;
  }
  const before = val.slice(0, start), after = val.slice(end);
  const cm = /(==#([0-9a-fA-F]{3,6})\|)$/.exec(before);
  if (cm && after.startsWith('==')) {
    const cur = normalizeHex(cm[2]);
    const token = cm[1];
    if (cur === color) {
      // remove surrounding highlight wrapper
      const ns = start - token.length;
      const nv = before.slice(0, -token.length) + selText + after.slice(2);
      setEditorValue(ta, nv, ns, ns + selText.length);
    } else {
      const ns = start - token.length + pre.length;
      const nv = before.slice(0, -token.length) + pre + selText + after;
      setEditorValue(ta, nv, ns, ns + selText.length);
    }
    return;
  }
  if (before.endsWith('==') && after.startsWith('==')) {
    // plain ==text== → colorize
    const nv = before.slice(0, -2) + pre + selText + after;
    const ns = start - 2 + pre.length;
    setEditorValue(ta, nv, ns, ns + selText.length);
    return;
  }
  const nv = before + pre + selText + suf + after;
  const ns = start + pre.length;
  setEditorValue(ta, nv, ns, ns + selText.length);
}

function applyDivider(ta, sel) {
  const val = ta.value;
  const start = sel.start, end = sel.end;
  const before = val.slice(0, start), after = val.slice(end);
  let pre = '';
  if (before.length) {
    if (before.endsWith('\n\n')) pre = '';
    else if (before.endsWith('\n')) pre = '\n';
    else pre = '\n\n';
  }
  let post = '';
  if (after.length) {
    if (after.startsWith('\n\n')) post = '';
    else if (after.startsWith('\n')) post = '\n';
    else post = '\n\n';
  }
  const ins = pre + '---' + post;
  const nv = before + ins + after;
  const caret = start + pre.length + 3 + (post.length ? 1 : 0);
  setEditorValue(ta, nv, caret, caret);
}

function markdownLink(text, href) {
  const safeText = text.replace(/\[/g, '【').replace(/\]/g, '】').replace(/\n/g, ' ');
  const safeHref = href.replace(/\(/g, '%28').replace(/\)/g, '%29');
  return `[${safeText}](${safeHref})`;
}

function insertLinkAt(linkText, url, sel) {
  const ta = getEditor();
  const entry = currentEntry();
  if (!ta || !entry) return;
  const href = normalizeUrl(url);
  if (!href) return;
  let text = (linkText || '').trim();
  if (!text) {
    try { text = href.replace(/^mailto:/, '').replace(/^https?:\/\//, '').replace(/\/$/, ''); }
    catch (e) { text = href; }
  }
  const md = markdownLink(text, href);
  const s = sel || currentEditorSelection(ta, ta._lastSel);
  const val = ta.value;
  const nv = val.slice(0, s.start) + md + val.slice(s.end);
  const caret = s.start + md.length;
  setEditorValue(ta, nv, caret, caret);
}

function applyFormat(kind) {
  const ta = getEditor();
  const entry = currentEntry();
  if (!ta || !entry) return;
  // make sure saved content is current
  entry.content = ta.value;
  const sel = currentEditorSelection(ta, ta._lastSel);
  try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
  if (kind === 'bold') applyWrap(ta, sel, '**', '**', '加粗文字');
  else if (kind === 'underline') applyWrap(ta, sel, '<u>', '</u>', '下划线文字');
  else if (kind === 'highlight') applyHighlight(ta, sel, state.highlightColor);
  else if (kind === 'divider') applyDivider(ta, sel);
  else if (kind === 'link') {
    ta._lastSel = sel;
    openLinkModal(sel);
  }
}

/* ---------- highlight colour popover ---------- */
function syncHighlightUI() {
  const color = state.highlightColor;
  document.documentElement.style.setProperty('--highlight', color);
  const dot = $('#hlDot'); if (dot) dot.style.background = color;
  const chip = $('#hlCustomChip'); if (chip) chip.style.background = color;
  const code = $('#hlCustomCode'); if (code) code.textContent = color;
  const input = $('#hlCustom'); if (input && input.value.toUpperCase() !== color) input.value = color;
  $$('.hl-pop .swatch').forEach(sw => sw.classList.toggle('is-active', (sw.dataset.hlColor || '').toUpperCase() === color));
}

function ensureHlPop() {
  let pop = $('#hlPop');
  if (!pop) {
    // Lives at body level so the scrolling toolbar / page can never clip it.
    document.body.insertAdjacentHTML('beforeend', hlPopHTML());
    pop = $('#hlPop');
  }
  return pop;
}

function positionHlPop() {
  const pop = $('#hlPop'), caret = $('#hlCaret');
  if (!pop || pop.hidden || !caret) return;
  const r = caret.getBoundingClientRect();
  const pr = pop.getBoundingClientRect();
  const vw = window.innerWidth, vh = window.innerHeight;
  let left = r.left + r.width / 2 - 44;
  left = clamp(left, 10, Math.max(10, vw - pr.width - 10));
  let top = r.bottom + 12;
  let above = false;
  if (top + pr.height > vh - 10 && r.top - 12 - pr.height >= 10) {
    top = r.top - 12 - pr.height;
    above = true;
  }
  pop.classList.toggle('is-above', above);
  pop.style.left = Math.round(left) + 'px';
  pop.style.top = Math.round(top) + 'px';
  const arrowX = clamp(r.left + r.width / 2 - left - 4.5, 14, pr.width - 23);
  pop.style.setProperty('--arrow-x', Math.round(arrowX) + 'px');
}

function openHlPop() {
  const pop = ensureHlPop();
  const ta = getEditor();
  hlSavedSel = ta ? currentEditorSelection(ta, ta._lastSel) : null;
  syncHighlightUI();
  pop.hidden = false;
  pop.classList.remove('is-above');
  hlPopOpen = true;
  positionHlPop();
  const caret = $('#hlCaret'); if (caret) caret.setAttribute('aria-expanded', 'true');
}

function closeHlPop() {
  const pop = $('#hlPop');
  if (pop) pop.hidden = true;
  hlPopOpen = false;
  const caret = $('#hlCaret'); if (caret) caret.setAttribute('aria-expanded', 'false');
}

function chooseHighlightColor(colorInput, applyToSelection) {
  const color = normalizeHex(colorInput);
  if (!color) return;
  state.highlightColor = color;
  lsSet(HL_KEY, color);
  syncHighlightUI();
  const saved = hlSavedSel;
  closeHlPop();
  const ta = getEditor();
  if (!ta) return;
  if (applyToSelection && saved && saved.end > saved.start) {
    // re-read current value in case text changed while popover was open
    applyHighlight(ta, saved, color);
  } else {
    try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
    if (saved) { try { ta.setSelectionRange(saved.start, saved.end); } catch (e) {} }
  }
}

/* ---------- editor event helpers ---------- */
function rememberEditorSelection(ta) {
  if (!ta) return;
  ta._lastSel = { start: ta.selectionStart, end: ta.selectionEnd };
}

function handleEditorKeydown(e) {
  if (e.key === 'Escape') {
    if (hlPopOpen) { e.preventDefault(); closeHlPop(); return; }
  }
  const mod = e.metaKey || e.ctrlKey;
  if (!mod) return;
  const key = e.key.toLowerCase();
  if (key === 'enter') {
    e.preventDefault();
    finishEdit();
  } else if (key === 'b' && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    applyFormat('bold');
  } else if (key === 'u' && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    applyFormat('underline');
  } else if (key === 'k' && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    const ta = getEditor();
    if (ta) {
      rememberEditorSelection(ta);
      applyFormat('link');
    }
  } else if (key === 'h' && e.shiftKey) {
    e.preventDefault();
    applyFormat('highlight');
  }
}

/* ---------- iBooks-style pointer drag ---------- */
function initTurnGestures() {
  const book = $('#book');
  let pending = null;
  let session = null;
  let drag = null;

  function startSession(p, dir, e) {
    if (!neighborDate(dir) || state.editing) return null;
    const s = beginTurnDrag(dir);
    if (!s) return null;
    session = s;
    drag = {
      dir, startX: p.startX, W: p.W, H: p.H,
      progress: 0, anchorY: 0.5,
      lastX: e.clientX, lastT: performance.now()
    };
    // Once a turn has started, keep receiving move/up events even if the finger
    // or cursor leaves the book (touch pointers are only implicitly captured to
    // the original target, which may be a text node deep inside the page).
    if (!p.captured) {
      try { book.setPointerCapture(p.id); p.captured = true; } catch (err) {}
    }
    return s;
  }

  book.addEventListener('pointerdown', (e) => {
    if (state.editing || state.currentDate == null || activeTurn || activeDrag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('a, button, input, textarea, select')) return;
    const rect = book.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let edgeDir = 0;
    if (e.pointerType === 'mouse') {
      if (x >= rect.width - 36) edgeDir = 1;
      else if (x <= 36) edgeDir = -1;
      else return;
    }
    pending = {
      id: e.pointerId, pointerType: e.pointerType, startX: e.clientX, startY: e.clientY,
      x0: x, y0: y, W: rect.width, H: rect.height, edgeDir, captured: false
    };
    if (e.pointerType === 'mouse') {
      try { book.setPointerCapture(e.pointerId); pending.captured = true; } catch (err) {}
    }
  });

  book.addEventListener('pointermove', (e) => {
    if (!pending || e.pointerId !== pending.id) return;
    const p = pending;
    const dx = e.clientX - p.startX, dy = e.clientY - p.startY;

    if (!session) {
      if (p.pointerType === 'mouse') {
        const dir = p.edgeDir;
        if (!dir) { pending = null; return; }
        if (dir === 1 && dx > -4) return;
        if (dir === -1 && dx < 4) return;
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 0.8) return;
        if (!neighborDate(dir)) return;
        if (!startSession(p, dir, e)) return;
      } else {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) {
          if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) pending = null; // let vertical scroll win
          return;
        }
        const dir = dx < 0 ? 1 : -1;
        if (!neighborDate(dir)) return;
        if (!startSession(p, dir, e)) return;
      }
    }

    if (session) {
      const now = performance.now();
      drag.lastX = e.clientX;
      drag.lastT = now;
      const raw = drag.dir === 1 ? -dx : dx;
      const progress = clamp(raw / (p.W * 0.82), 0, 1);
      const rect = book.getBoundingClientRect();
      const anchorY = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
      drag.progress = progress;
      drag.anchorY = anchorY;
      updateTurnDrag(session, progress, anchorY);
      if (e.cancelable) e.preventDefault();
    }
  });

  function finishPointer(e, cancelled) {
    if (pending && e && e.pointerId !== pending.id) return;
    const p = pending;
    pending = null;
    if (!session) return;
    const s = session, d = drag;
    session = null; drag = null;
    if (!d) { releaseTurnDrag(s, 0); return; }
    let target = 0;
    if (!cancelled) {
      const dt = Math.max(1, performance.now() - d.lastT);
      const velocity = Math.abs((e ? e.clientX : d.lastX) - d.lastX) / dt;
      const towards = d.dir === 1 ? (e && e.clientX <= d.lastX + 1) : (e && e.clientX >= d.lastX - 1);
      if (d.progress >= 0.3 || (towards && velocity > 0.55 && d.progress > 0.08)) target = 1;
    }
    releaseTurnDrag(s, target);
  }

  book.addEventListener('pointerup', (e) => finishPointer(e, false));
  book.addEventListener('pointercancel', (e) => finishPointer(e, true));
  book.addEventListener('lostpointercapture', (e) => {
    // Capture events bubble: when we move capture from the touched element to the
    // book, the old target's lostpointercapture passes through here first. Only a
    // loss on the book itself means the drag can no longer receive the pointer.
    if (e.target !== book) return;
    if (session && pending && e.pointerId === pending.id) finishPointer(e, true);
  });

  // Never let the browser turn a reading swipe into a native drag: on touch
  // devices a long-press or text drag can float a ghost copy of the page in a
  // corner of the screen. Keep selection, callout and drag gestures out of the
  // reading page while editing stays untouched.
  book.addEventListener('dragstart', (e) => {
    if (!state.editing) e.preventDefault();
  });
  const touchLike = !!(window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches);
  if (touchLike) {
    book.addEventListener('selectstart', (e) => {
      if (!state.editing) e.preventDefault();
    });
    book.addEventListener('contextmenu', (e) => {
      if (!state.editing) e.preventDefault();
    });
  }
}
