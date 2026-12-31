/* ============================================================
   Boot · theme, viewport, events, shortcuts and initialization
   ============================================================ */
const THEME_COLORS = { light: '#EAE4D9', dark: '#13161A' };
let vpRaf = 0;

function applyTheme(theme, persist) {
  const t = theme === 'dark' ? 'dark' : 'light';
  state.theme = t;
  document.documentElement.setAttribute('data-theme', t);
  const meta = $('#themeColorMeta');
  if (meta) meta.setAttribute('content', THEME_COLORS[t]);
  const btn = $('#themeBtn');
  if (btn) {
    const label = t === 'dark' ? '切换到日间模式' : '切换到夜间模式';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  }
  if (persist) lsSet(THEME_KEY, t);
}

function initTheme() {
  const saved = lsGet(THEME_KEY);
  let theme = (saved === 'dark' || saved === 'light') ? saved : null;
  if (!theme) {
    try {
      theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch (e) { theme = 'light'; }
  }
  applyTheme(theme, false);
}

function toggleTheme() {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark', true);
}

function syncViewportHeight() {
  const vv = window.visualViewport;
  const h = vv && vv.height ? vv.height : window.innerHeight;
  document.documentElement.style.setProperty('--app-h', Math.round(h) + 'px');
}

function scheduleViewportSync() {
  if (vpRaf) return;
  vpRaf = requestAnimationFrame(() => {
    vpRaf = 0;
    syncViewportHeight();
  });
}

function isMacPlatform() {
  const p = navigator.platform || '';
  return /Mac|iPhone|iPad|iPod/i.test(p) || (/Macintosh/.test(navigator.userAgent) && !/Windows/i.test(navigator.userAgent));
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return !!el.isContentEditable;
}

function isModalOpen() {
  const m = $('#modalRoot');
  return !!(m && m.innerHTML.trim());
}

function isConfirmOpen() {
  const c = $('#confirmRoot');
  return !!(c && c.innerHTML.trim());
}

function refocusEditor(sel) {
  const ta = getEditor();
  if (!ta) return;
  try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
  if (sel) {
    try { ta.setSelectionRange(sel.start, sel.end); } catch (e) {}
    ta._lastSel = { start: sel.start, end: sel.end };
  }
}

/* ---------- pointer / click delegation ---------- */
function bindGlobalEvents() {
  // top bar
  $('#brandBtn').addEventListener('click', goToday);
  $('#searchBtn').addEventListener('click', openSearch);
  $('#statsBtn').addEventListener('click', openStats);
  $('#dataBtn').addEventListener('click', openDataModal);
  $('#themeBtn').addEventListener('click', toggleTheme);

  // side arrows
  $('#arrowPrev').addEventListener('click', () => programmaticTurn(-1));
  $('#arrowNext').addEventListener('click', () => programmaticTurn(1));

  // modal backdrop & close buttons
  $('#modalRoot').addEventListener('click', (e) => {
    const backdrop = e.target.closest('[data-modal-backdrop]');
    if (!backdrop) return;
    if (e.target === backdrop) closeModal();
    else if (e.target.closest('[data-close]')) closeModal();
  });

  // confirm dialog
  $('#confirmRoot').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-confirm]');
    if (btn) { settleConfirm(btn.dataset.confirm === '1'); return; }
    const backdrop = e.target.closest('[data-confirm-backdrop]');
    if (backdrop && e.target === backdrop) settleConfirm(false);
  });

  // action buttons (dock, page, empty state, popover close)
  document.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'hl-close') {
      const sel = hlSavedSel;
      closeHlPop();
      if (state.editing) refocusEditor(sel);
      return;
    }
    if (actionEl.disabled) return;
    switch (action) {
      case 'edit': startEdit(); break;
      case 'done': finishEdit(); break;
      case 'cancel': cancelEdit(); break;
      case 'delete': requestDeleteEntry(); break;
      case 'new': openNewModal(); break;
      case 'prev': programmaticTurn(-1); break;
      case 'next': programmaticTurn(1); break;
      case 'contents': openContentsModal(); break;
      case 'weather': openWeatherModal(); break;
    }
  });

  // keep editor selection when pressing formatting buttons
  $('#pageHost').addEventListener('mousedown', (e) => {
    if (e.target.closest('.tool-btn, .tool-caret')) e.preventDefault();
  });

  // highlight colour swatches (the popover lives at body level)
  document.addEventListener('click', (e) => {
    const sw = e.target.closest && e.target.closest('[data-hl-color]');
    if (sw) chooseHighlightColor(sw.dataset.hlColor, true);
  });

  // formatting toolbar clicks
  $('#pageHost').addEventListener('click', (e) => {
    const fmt = e.target.closest('[data-format]');
    if (fmt) { applyFormat(fmt.dataset.format); return; }
    if (e.target.closest('#hlCaret')) {
      if (hlPopOpen) { closeHlPop(); refocusEditor(hlSavedSel); }
      else openHlPop();
    }
  });

  // close popover when clicking elsewhere, scrolling the page, or resizing
  document.addEventListener('pointerdown', (e) => {
    if (!hlPopOpen) return;
    if (e.target.closest && e.target.closest('.hl-wrap, #hlPop')) return;
    closeHlPop();
  }, true);
  document.addEventListener('scroll', (e) => {
    if (hlPopOpen && e.target && e.target.id === 'editScroll') closeHlPop();
  }, true);
  window.addEventListener('resize', () => { if (hlPopOpen) closeHlPop(); });

  // editor input & selection tracking
  const host = $('#pageHost');
  host.addEventListener('input', (e) => {
    const entry = currentEntry();
    if (!entry) return;
    if (e.target.id === 'titleInput') {
      entry.title = e.target.value;
      entry.updatedAt = new Date().toISOString();
      scheduleSave();
    } else if (e.target.id === 'editor') {
      entry.content = e.target.value;
      entry.updatedAt = new Date().toISOString();
      rememberEditorSelection(e.target);
      scheduleSave();
    }
  });
  ['keyup', 'mouseup', 'touchend', 'select', 'focus'].forEach(ev => {
    host.addEventListener(ev, (e) => {
      if (e.target && e.target.id === 'editor') rememberEditorSelection(e.target);
    }, true);
  });

    host.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'editDate') changeEntryDate(e.target.value, e.target);
  });

  document.addEventListener('selectionchange', () => {
    const ta = getEditor();
    if (ta && document.activeElement === ta) rememberEditorSelection(ta);
  });
  
  // paste plain text into title to avoid stray markup / newlines
  host.addEventListener('keydown', (e) => {
    if (e.target && e.target.id === 'titleInput' && e.key === 'Enter') {
      e.preventDefault();
      const ta = getEditor();
      if (ta) { try { ta.focus({ preventScroll: true }); } catch (err) { ta.focus(); } }
    }
  });

  // highlight custom colour picker (popover lives at body level)
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'hlCustom') return;
    const color = normalizeHex(e.target.value);
    if (!color) return;
    const chip = $('#hlCustomChip'); if (chip) chip.style.background = color;
    const code = $('#hlCustomCode'); if (code) code.textContent = color;
  });
  document.addEventListener('change', (e) => {
    if (e.target.id !== 'hlCustom') return;
    chooseHighlightColor(e.target.value, true);
  });

  // hidden import file input
  const importInput = $('#importFile');
  if (importInput) {
    importInput.addEventListener('change', () => {
      const file = importInput.files && importInput.files[0];
      importInput.value = '';
      if (file && typeof dataImportHandler === 'function') dataImportHandler(file);
    });
  }

  // release any pending snapshot work when the tab goes away
  window.addEventListener('pagehide', () => { flushSave(); });
  // Closing / reloading the tab: ask the browser to show its "leave site?" dialog
  // whenever the diary holds changes that were never exported as a backup.
  window.addEventListener('beforeunload', (e) => {
    flushSave();
    refreshExportState();
    if (isDataDirty()) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });

  // viewport height (mobile browser chrome + soft keyboard)
  syncViewportHeight();
  window.addEventListener('resize', scheduleViewportSync);
  window.addEventListener('orientationchange', () => setTimeout(syncViewportHeight, 120));
  if (window.visualViewport) {
    const syncAppH = () => {
      const h = window.visualViewport.height + 'px';
      if (state.editing && window.innerWidth <= 760) document.documentElement.style.setProperty('--app-h', h);
      else document.documentElement.style.removeProperty('--app-h');
    };
    window.visualViewport.addEventListener('resize', syncAppH);
    window.visualViewport.addEventListener('scroll', syncAppH);
  }
}

/* ---------- keyboard shortcuts ---------- */
function handleGlobalKeydown(e) {
  const target = e.target;
  const mod = e.metaKey || e.ctrlKey;

  // editor gets first refusal (bold, underline, link, finish, popover escape)
  if (target && target.id === 'editor') {
    handleEditorKeydown(e);
    return;
  }

  if (e.key === 'Escape') {
    if (isConfirmOpen()) { e.preventDefault(); settleConfirm(false); return; }
    if (isModalOpen()) { e.preventDefault(); closeModal(); return; }
    if (hlPopOpen) { e.preventDefault(); const sel = hlSavedSel; closeHlPop(); refocusEditor(sel); return; }
    return;
  }

  // shortcuts for the currently open dialog
  if (isConfirmOpen()) return;
  if (isModalOpen()) return;
  if (state.editing) return;
  if (isTypingTarget(target)) return;

  if (mod && !e.altKey && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault();
    openSearch();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); openSearch(); return; }
  if (e.key === 'ArrowLeft') { e.preventDefault(); programmaticTurn(-1); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); programmaticTurn(1); return; }
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'e') { e.preventDefault(); startEdit(); return; }
  if (k === 'n') { e.preventDefault(); openNewModal(); return; }
  if (k === 't') { e.preventDefault(); goToday(); return; }
}

/* ---------- initialization ---------- */
function boot() {
  initTheme();

  const savedHl = normalizeHex(lsGet(HL_KEY));
  state.highlightColor = savedHl || '#F3D27A';
  document.documentElement.style.setProperty('--highlight', state.highlightColor);

  state.exportedFp = lsGet(EXPORTED_FP_KEY) || '';
  const stored = loadStoredEntries();
  if (stored === null) {
    state.entries = buildSeedEntries();
    state.storageOk = true;
    persistNow();
  } else {
    state.entries = stored;
  }

  const last = lsGet(LAST_KEY);
  const has = (d) => !!(d && getEntry(d));
  const list = sortedEntries();
  if (has(last)) state.currentDate = last;
  else if (has(todayStr())) state.currentDate = todayStr();
  else state.currentDate = list.length ? list[list.length - 1].date : null;
  rememberLastDate();

  initTurnGestures();
  bindGlobalEvents();
  document.addEventListener('keydown', handleGlobalKeydown);

  const kbd = $('#searchKbd');
  if (kbd) kbd.textContent = isMacPlatform() ? '⌘K' : 'Ctrl K';

  renderAll();
  refreshExportState();

  // late safety: if this is opened inside an iframe or with zero height, resync
  setTimeout(syncViewportHeight, 60);
  window.addEventListener('load', scheduleViewportSync);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
