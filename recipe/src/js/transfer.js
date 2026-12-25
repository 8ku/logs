/* ============================================================
   导入 / 导出（参考 reading-journal.html 的 iPhone 友好流程）
   导出：文件系统 API → Web Share（iOS 分享面板 / 存到“文件”）→ 下载 → 文本兜底
   导入：拖拽 / 选择文件 / 粘贴 JSON → 解析预览 → 合并或替换 → 二次确认
   ============================================================ */
async function exportData() {
  const payload = {
    app: 'weekly-kitchen',
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    recipes: state.recipes,
    weeks: state.weeks
  };
  const json = JSON.stringify(payload, null, 2);
  const filename = 'weekly-kitchen-' + todayISO() + '.json';
  const how = await doExport(json, filename, 'application/json');
  if (!how) return false;
  if (how === 'manual') {
    // 文本还没真正复制出去，等用户点「复制备份文本」成功后再清掉「未导出」角标
    showToast('Could not download automatically. Backup text is open; press and hold to select all, copy, and save it', { tone: 'info', duration: 5000 });
  } else {
    markExported();
    showToast('Backup exported. You can restore it later via Import', { tone: 'success' });
  }
  return true;
}

async function doExport(content, filename, mime) {
  // 1) 支持文件系统 API 的桌面浏览器：弹出“另存为”
  if ('showSaveFilePicker' in window && window.isSecureContext) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'JSON data backup', accept: { [mime]: ['.json'] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(content);
      await writable.close();
      return 'saved';
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
      // 被环境限制时继续走后面的兜底
    }
  }

  // 2) iPhone / iPad：调用系统分享面板，“存储到文件”或隔空投送
  let file = null;
  try { file = new File([content], filename, { type: mime }); } catch (e) { file = null; }
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
      // 分享失败 → 继续尝试下载
      if (fallbackDownload(content, filename, mime)) return 'download';
      openExportFallback(content, filename);
      return 'manual';
    }
  }

  // 3) 普通浏览器下载
  if (fallbackDownload(content, filename, mime)) return 'download';

  // 4) 都不行：把完整 JSON 放进只读文本框，让用户自己复制
  openExportFallback(content, filename);
  return 'manual';
}

function fallbackDownload(content, filename, mime) {
  try {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { a.remove(); } catch (e) { /* ignore */ }
      URL.revokeObjectURL(url);
    }, 2500);
    return true;
  } catch (e) {
    return false;
  }
}

function openExportFallback(content, filename) {
  const root = $('#modalRoot');
  if (!root) return;
  root.innerHTML =
    '<div class="modal-overlay" onclick="if(event.target===this) closeModal()">' +
      '<div class="modal-box wide export-fallback" role="dialog" aria-modal="true" aria-labelledby="exportFallbackTitle">' +
        '<div class="modal-head">' +
          '<div class="modal-head-main"><div class="modal-kicker">Backup</div><h3 class="modal-title" id="exportFallbackTitle">Export backup text</h3></div>' +
          '<button type="button" class="modal-close" onclick="closeModal()" aria-label="Close">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<p class="hint">Your browser could not save the file automatically. Press and hold (or select all) the text below, copy it, and save it as <b>' + esc(filename) + '</b>. This text is your complete data backup.</p>' +
          '<textarea id="fallbackExportText" readonly aria-label="Backup JSON text">' + esc(content) + '</textarea>' +
        '</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>' +
          '<button type="button" class="btn btn-primary" onclick="copyFallbackExport()">Copy backup text</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  syncBodyLock();
}

function copyFallbackExport() {
  const ta = $('#fallbackExportText');
  if (!ta) return;
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, ta.value.length);
  const done = function () {
    markExported();
    showToast('Backup text copied. Paste it into Notes or Files', { tone: 'success' });
  };
  const fail = function () {
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ok) {
      done();
    } else {
      showToast('Copy failed. Press and hold in the text box to select all and copy manually; you can still export again later', { tone: 'error', duration: 5000 });
    }
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(ta.value).then(done).catch(fail);
  } else {
    fail();
  }
}

/* ============================================================
   导入
   ============================================================ */
function openImportModal() {
  ui.importSession = {
    recipes: [],
    weeks: [],
    sources: [],
    errors: [],
    warnings: [],
    opts: { scope: 'merge', policy: 'skip' }
  };
  const root = $('#modalRoot');
  root.innerHTML =
    '<div class="modal-overlay" onclick="if(event.target===this) closeModal()">' +
      '<div class="modal-box wide" role="dialog" aria-modal="true" aria-labelledby="importModalTitle">' +
        '<div class="modal-head">' +
          '<div class="modal-head-main"><div class="modal-kicker">Backup &amp; Restore</div><h3 class="modal-title" id="importModalTitle">Import backup</h3>' +
          '<p class="modal-sub">Works with .json backups exported from this app. You will see a preview first; nothing changes until you confirm.</p></div>' +
          '<button type="button" class="modal-close" onclick="closeModal()" aria-label="Close">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<button type="button" class="drop-zone" id="importDropZone" onclick="pickImportFiles()" aria-label="Import backup file: click to choose a file, or drop a backup file here">' +
            '<span class="drop-zone-ic" aria-hidden="true">' + icon('upload') + '</span>' +
            '<span class="drop-zone-title">Drop backup files here</span>' +
            '<span class="drop-zone-sub">Or click to choose files; on iPhone, pick a .json backup from the Files app</span>' +
            '<span class="btn btn-secondary btn-sm drop-zone-btn">' + icon('file') + 'Choose files…</span>' +
            '<span class="hint">You can choose several backup files at once; they will be combined in the preview</span>' +
          '</button>' +
          '<input type="file" id="importFileInput" accept=".json,application/json" multiple hidden onchange="handleImportFileInput(event)">' +
          '<div class="import-or">Or paste backup text</div>' +
          '<div class="import-paste-row">' +
            '<textarea id="importPasteText" class="form-textarea" rows="2" placeholder="Paste backup JSON text here…" aria-label="Paste backup text"></textarea>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="usePastedImportText()">Read text</button>' +
          '</div>' +
          '<div id="importPreview"></div>' +
          '<details class="danger-zone">' +
            '<summary>Data management (restore sample / clear all)</summary>' +
            '<div class="danger-zone-body">' +
              '<p>Both actions overwrite all current data and cannot be undone. Export a backup first.</p>' +
              '<div class="danger-zone-actions">' +
                '<button type="button" class="btn btn-secondary btn-sm" onclick="resetToSeedData()">' + icon('refresh') + 'Restore sample data</button>' +
                '<button type="button" class="btn btn-secondary btn-sm btn-danger" onclick="clearAllData()">' + icon('trash') + 'Clear all data</button>' +
              '</div>' +
            '</div>' +
          '</details>' +
        '</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>' +
          '<button type="button" class="btn btn-primary" id="importRunBtn" onclick="runImport()" disabled>Import</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  syncBodyLock();
  bindImportDropZone('importDropZone');
  updateImportRunButton();
}

function bindImportDropZone(id) {
  const zone = document.getElementById(id);
  if (!zone) return;
  ['dragenter', 'dragover'].forEach(function (type) {
    zone.addEventListener(type, function (e) {
      e.preventDefault();
      e.stopPropagation();
      zone.classList.add('dragover');
    });
  });
  ['dragleave', 'dragend'].forEach(function (type) {
    zone.addEventListener(type, function (e) {
      e.preventDefault();
      e.stopPropagation();
      zone.classList.remove('dragover');
    });
  });
  zone.addEventListener('drop', function (e) {
    e.preventDefault();
    e.stopPropagation();
    zone.classList.remove('dragover');
    const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
    if (files.length) readImportFiles(files);
  });
}

function pickImportFiles() {
  const input = $('#importFileInput');
  if (input) input.click();
}

function handleImportFileInput(ev) {
  const files = Array.from(ev.target.files || []);
  ev.target.value = '';
  if (files.length) readImportFiles(files);
}

function readImportFiles(files) {
  Promise.all(files.map(function (f) {
    return new Promise(function (resolve) {
      try {
        const reader = new FileReader();
        reader.onload = function () { resolve({ name: f.name || 'Untitled file', text: String(reader.result || '') }); };
        reader.onerror = function () { resolve({ name: f.name || 'Untitled file', text: '', error: true }); };
        reader.readAsText(f);
      } catch (e) {
        resolve({ name: f.name || 'Untitled file', text: '', error: true });
      }
    });
  })).then(addImportResults);
}

function usePastedImportText() {
  const ta = $('#importPasteText');
  if (!ta) return;
  const text = ta.value;
  if (!text.trim()) {
    showToast('Paste the backup JSON text first', { tone: 'error' });
    return;
  }
  ta.value = '';
  // 粘贴是重试操作：清掉上一次粘贴留下的报错 / 提醒，避免和这次成功的结果混在一起
  const s = ui.importSession;
  if (s) {
    s.errors = s.errors.filter(function (e) { return e.indexOf('Pasted backup text: ') !== 0; });
    s.warnings = s.warnings.filter(function (w) { return w.indexOf('Pasted backup text: ') !== 0; });
  }
  addImportResults([{ name: 'Pasted backup text', text: text }]);
}

function addImportResults(results) {
  const s = ui.importSession;
  if (!s) return;
  results.forEach(function (r) {
    if (r.error) {
      s.errors.push((r.name || 'File') + ': could not read the file');
      return;
    }
    const sig = r.name + '|' + r.text.length + '|' + r.text.slice(0, 80);
    if (s.sources.some(function (x) { return x.sig === sig; })) return;
    let parsed;
    try { parsed = parseBackupText(r.name, r.text); } catch (e) { parsed = { error: 'Could not parse backup: ' + (e.message || 'unknown error') }; }
    if (parsed.error) {
      s.errors.push((r.name || 'File') + ': ' + parsed.error);
      return;
    }
    s.sources.push({ sig: sig, name: r.name || 'Backup', recipeCount: parsed.recipes.length, weekCount: parsed.weeks.length });
    if (parsed.skipped) s.warnings.push((r.name || 'File') + ': skipped ' + parsed.skipped + (parsed.skipped === 1 ? ' unrecognized entry' : ' unrecognized entries'));
    s.recipes = s.recipes.concat(parsed.recipes);
    s.weeks = s.weeks.concat(parsed.weeks);
  });
  renderImportPreview();
}

function parseBackupText(name, text) {
  const t = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!t) return { error: 'The content is empty' };
  let parsed;
  try { parsed = JSON.parse(t); } catch (e) { return { error: 'Not a valid JSON file' }; }
  let src = null;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    if (Array.isArray(parsed.recipes) || Array.isArray(parsed.weeks)) src = parsed;
    else if (parsed.data && typeof parsed.data === 'object' && (Array.isArray(parsed.data.recipes) || Array.isArray(parsed.data.weeks))) src = parsed.data;
  }
  if (!src) return { error: 'This is not a Weekly Kitchen backup file (missing recipes / weeks fields)' };
  const normalized = normalizeData(src);
  if (!normalized.recipes.length && !normalized.weeks.length) return { error: 'The backup has no recipes or week plans to import' };
  return { recipes: normalized.recipes, weeks: normalized.weeks, skipped: normalized.skipped };
}

function importMatchRecipe(imp) {
  return state.recipes.find(function (r) { return r.id === imp.id; }) ||
    state.recipes.find(function (r) { return normText(r.name) === normText(imp.name); }) || null;
}
function importMatchWeek(imp) {
  return state.weeks.find(function (w) { return w.id === imp.id; }) ||
    state.weeks.find(function (w) { return w.start === imp.start && w.end === imp.end; }) || null;
}

function analyzeImport() {
  const s = ui.importSession || { recipes: [], weeks: [], opts: { scope: 'merge', policy: 'skip' } };
  const opts = s.opts;
  const out = {
    scope: opts.scope, policy: opts.policy,
    totalRecipes: s.recipes.length, totalWeeks: s.weeks.length,
    totalArchived: s.weeks.filter(isArchivedWeek).length,
    addRecipes: 0, updateRecipes: 0, skipRecipes: 0,
    addWeeks: 0, updateWeeks: 0, skipWeeks: 0
  };
  if (opts.scope === 'replace') {
    out.addRecipes = out.totalRecipes;
    out.addWeeks = out.totalWeeks;
    return out;
  }
  s.recipes.forEach(function (imp) {
    const match = opts.policy === 'add' ? null : importMatchRecipe(imp);
    if (!match) out.addRecipes++;
    else if (opts.policy === 'update') out.updateRecipes++;
    else out.skipRecipes++;
  });
  s.weeks.forEach(function (imp) {
    const match = opts.policy === 'add' ? null : importMatchWeek(imp);
    if (!match) out.addWeeks++;
    else if (opts.policy === 'update') out.updateWeeks++;
    else out.skipWeeks++;
  });
  return out;
}

function onImportOptionChange() {
  const s = ui.importSession;
  if (!s) return;
  const scopeEl = document.querySelector('input[name="importScope"]:checked');
  const policyEl = document.querySelector('input[name="importDupPolicy"]:checked');
  if (scopeEl) s.opts.scope = scopeEl.value;
  if (policyEl) s.opts.policy = policyEl.value;
  renderImportPreview();
}

function updateImportRunButton() {
  const btn = $('#importRunBtn');
  const s = ui.importSession;
  if (!btn) return;
  btn.disabled = !s || (!s.recipes.length && !s.weeks.length);
  btn.textContent = s && s.recipes.length + s.weeks.length > 0 ? 'Import previewed items' : 'Import';
}

function renderImportPreview() {
  const wrap = $('#importPreview');
  const runBtn = $('#importRunBtn');
  if (!wrap) return;
  const s = ui.importSession || { recipes: [], weeks: [], sources: [], errors: [], warnings: [], opts: { scope: 'merge', policy: 'skip' } };
  const hasItems = s.recipes.length > 0 || s.weeks.length > 0;

  let html = '';
  if (s.sources.length) {
    html += '<div class="import-file-list">' + s.sources.map(function (src) {
      return '<div class="import-file-row">' +
        '<span class="name">' + esc(src.name) + '</span>' +
        '<span class="label">JSON backup</span>' +
        '<span class="count">' + src.recipeCount + (src.recipeCount === 1 ? ' recipe' : ' recipes') + ' · ' + src.weekCount + (src.weekCount === 1 ? ' period' : ' periods') + '</span>' +
      '</div>';
    }).join('') + '</div>';
  }
  if (s.errors.length) {
    html += '<div class="import-errors">' + s.errors.map(function (e) { return esc(e); }).join('<br>') + '</div>';
  }
  if (s.warnings.length) {
    html += '<div class="preview-warnings" style="margin-top:8px;">' + s.warnings.map(function (w) { return '<span>' + esc(w) + '</span>'; }).join('') + '</div>';
  }

  if (hasItems) {
    const a = analyzeImport();
    const merge = a.scope === 'merge';
    const curRecipes = state.recipes.length;
    const curWeeks = state.weeks.length;
    let summary =
      '<div class="import-summary">' +
        '<div class="line"><span>Import contains</span><strong>' + a.totalRecipes + (a.totalRecipes === 1 ? ' recipe' : ' recipes') + ' · ' + a.totalWeeks + (a.totalWeeks === 1 ? ' period' : ' periods') + '</strong></div>' +
        (a.totalArchived ? '<div class="line"><span>Ended before today (will be archived)</span><strong>' + a.totalArchived + (a.totalArchived === 1 ? ' period' : ' periods') + '</strong></div>' : '') +
        (merge
          ? '<div class="line"><span>Recipes: new / updated / skipped</span><strong>' + a.addRecipes + ' / ' + a.updateRecipes + ' / ' + a.skipRecipes + '</strong></div>' +
            '<div class="line"><span>Periods: new / updated / skipped</span><strong class="accent">' + a.addWeeks + ' / ' + a.updateWeeks + ' / ' + a.skipWeeks + '</strong></div>'
          : '<div class="line"><span>Current data (will be cleared)</span><strong>' + curRecipes + (curRecipes === 1 ? ' recipe' : ' recipes') + ' · ' + curWeeks + (curWeeks === 1 ? ' period' : ' periods') + '</strong></div>' +
            '<div class="line"><span>Kept after replace</span><strong class="accent">' + a.addRecipes + (a.addRecipes === 1 ? ' recipe' : ' recipes') + ' · ' + a.addWeeks + (a.addWeeks === 1 ? ' period' : ' periods') + '</strong></div>') +
      '</div>';

    const scopeHtml =
      '<div class="import-options">' +
        '<div class="import-options-title">Import mode</div>' +
        '<label class="import-option">' +
          '<input type="radio" name="importScope" value="merge"' + (merge ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">Merge into my data</span><span class="opt-sub">Keep your current ' + curRecipes + (curRecipes === 1 ? ' recipe' : ' recipes') + ' and ' + curWeeks + (curWeeks === 1 ? ' period' : ' periods') + '; only add what is in the import.</span></span>' +
        '</label>' +
        '<label class="import-option">' +
          '<input type="radio" name="importScope" value="replace"' + (!merge ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">Replace all data</span><span class="opt-sub">Clear all current recipes, week plans, and archives first, keeping only what is in this backup.</span></span>' +
        '</label>' +
      '</div>';

    const policyHtml = merge ? (
      '<div class="import-options" style="margin-top:12px;">' +
        '<div class="import-options-title">When duplicates are found (same id or recipe name / period with the same dates)</div>' +
        '<label class="import-option">' +
          '<input type="radio" name="importDupPolicy" value="skip"' + (a.policy === 'skip' ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">Skip duplicates</span><span class="opt-sub">Keep existing data as is and add only missing recipes and periods.</span></span>' +
        '</label>' +
        '<label class="import-option">' +
          '<input type="radio" name="importDupPolicy" value="update"' + (a.policy === 'update' ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">Update duplicates with imported data</span><span class="opt-sub">Recipes with the same name are overwritten by the imported version; periods with the same dates have their dishes replaced.</span></span>' +
        '</label>' +
        '<label class="import-option">' +
          '<input type="radio" name="importDupPolicy" value="add"' + (a.policy === 'add' ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">Add everything as new items</span><span class="opt-sub">Skip duplicate checks; all imported recipes and periods are kept as new items.</span></span>' +
        '</label>' +
      '</div>'
    ) : '';

    html += summary + scopeHtml + policyHtml;
  }

  wrap.innerHTML = html;
  if (runBtn) updateImportRunButton();
}

/* 把导入数据真正写入 state；返回操作统计 */
function applyImportSession() {
  const s = ui.importSession;
  const opts = s.opts;
  const now = Date.now();
  const res = {
    addedRecipes: 0, updatedRecipes: 0, skippedRecipes: 0,
    addedWeeks: 0, updatedWeeks: 0, skippedWeeks: 0
  };

  if (opts.scope === 'replace') {
    // 同名食谱只保留第一份，并让周期里的引用指向最终保留的食谱
    const byName = {};
    const idMap = {};
    const finalRecipes = [];
    s.recipes.forEach(function (imp) {
      const key = normText(imp.name);
      if (byName[key]) { idMap[imp.id] = byName[key].id; return; }
      const copy = cloneDeep(imp);
      copy.id = uid('r');
      copy.updatedAt = now;
      byName[key] = copy;
      idMap[imp.id] = copy.id;
      finalRecipes.push(copy);
    });
    const finalWeeks = [];
    s.weeks.forEach(function (imp) {
      const copy = cloneDeep(imp);
      copy.id = uid('w');
      copy.createdAt = imp.createdAt || now;
      copy.updatedAt = now;
      copy.rows = (imp.rows || []).map(function (row) {
        const mappedDishes = [];
        (Array.isArray(row.dishes) ? row.dishes : []).forEach(function (d) {
          if (!d) return;
          let rec = null;
          if (d.recipeId) {
            const mapped = idMap[d.recipeId];
            rec = mapped ? finalRecipes.find(function (r) { return r.id === mapped; }) || null : null;
          }
          if (!rec && d.name) rec = finalRecipes.find(function (r) { return normText(r.name) === normText(d.name); }) || null;
          mappedDishes.push({ id: uid('d'), name: rec ? rec.name : d.name, recipeId: rec ? rec.id : null });
        });
        const copyRow = { id: uid('rw'), dishes: mappedDishes };
        if (typeof row.checked === 'boolean') copyRow.checked = row.checked;
        return copyRow;
      });
      finalWeeks.push(copy);
    });
    res.skippedRecipes = s.recipes.length - finalRecipes.length;
    res.addedRecipes = finalRecipes.length;
    res.addedWeeks = finalWeeks.length;
    state.recipes = finalRecipes;
    state.weeks = finalWeeks;
    syncLinkedDishNames();
    return res;
  }

  // ---- 合并 ----
  // 先拿定主意（全部基于导入前的 state），再统一执行，避免同一批导入互相影响判断
  const recipePlans = s.recipes.map(function (imp) {
    const match = opts.policy === 'add' ? null : importMatchRecipe(imp);
    let action = 'add';
    if (match) action = opts.policy === 'update' ? 'update' : 'skip';
    return { imp: imp, match: match, action: action };
  });
  const recipeIdMap = {};
  recipePlans.forEach(function (p) {
    const imp = p.imp;
    if (p.action === 'skip') {
      res.skippedRecipes++;
      recipeIdMap[imp.id] = p.match.id;
    } else if (p.action === 'update') {
      const target = p.match;
      target.name = imp.name;
      target.description = imp.description || '';
      target.tags = imp.tags.slice();
      target.servings = imp.servings || '';
      target.time = imp.time || '';
      target.ingredients = cloneDeep(imp.ingredients);
      target.steps = cloneDeep(imp.steps);
      target.tips = imp.tips.slice();
      target.sourceText = imp.sourceText || '';
      target.updatedAt = now;
      recipeIdMap[imp.id] = target.id;
      res.updatedRecipes++;
    } else {
      const copy = cloneDeep(imp);
      let id = copy.id;
      if (state.recipes.some(function (r) { return r.id === id; })) id = uid('r');
      copy.id = id;
      copy.createdAt = imp.createdAt || now;
      copy.updatedAt = now;
      state.recipes.push(copy);
      recipeIdMap[imp.id] = id;
      res.addedRecipes++;
    }
  });

  function resolveRecipeId(rawId, fallbackName) {
    if (rawId && recipeIdMap[rawId]) {
      const mapped = state.recipes.find(function (r) { return r.id === recipeIdMap[rawId]; });
      if (mapped) return mapped;
    }
    if (rawId) {
      const direct = state.recipes.find(function (r) { return r.id === rawId; });
      if (direct) return direct;
    }
    const names = [];
    if (fallbackName) names.push(fallbackName);
    if (rawId) {
      // 导入的菜名可能和已存在食谱同名（但 id 不同）
      const imp = s.recipes.find(function (r) { return r.id === rawId; });
      if (imp && imp.name) names.push(imp.name);
    }
    for (let i = 0; i < names.length; i++) {
      const byName = state.recipes.find(function (r) { return normText(r.name) === normText(names[i]); });
      if (byName) return byName;
    }
    return null;
  }

  const weekPlans = s.weeks.map(function (imp) {
    const match = opts.policy === 'add' ? null : importMatchWeek(imp);
    let action = 'add';
    if (match) action = opts.policy === 'update' ? 'update' : 'skip';
    return { imp: imp, match: match, action: action };
  });
  weekPlans.forEach(function (p) {
    const imp = p.imp;
    if (p.action === 'skip') { res.skippedWeeks++; return; }
    let target;
    if (p.action === 'update') {
      target = p.match;
      target.start = imp.start;
      target.end = imp.end;
      target.updatedAt = now;
      res.updatedWeeks++;
    } else {
      target = cloneDeep(imp);
      let id = target.id;
      if (state.weeks.some(function (w) { return w.id === id; })) id = uid('w');
      target.id = id;
      target.createdAt = imp.createdAt || now;
      target.updatedAt = now;
      state.weeks.push(target);
      res.addedWeeks++;
    }
    target.rows = (imp.rows || []).map(function (row) {
      const mappedDishes = [];
      (Array.isArray(row.dishes) ? row.dishes : []).forEach(function (d) {
        if (!d) return;
        const rec = resolveRecipeId(d.recipeId, d.name);
        mappedDishes.push({ id: uid('d'), name: rec ? rec.name : d.name, recipeId: rec ? rec.id : null });
      });
      const copyRow = { id: uid('rw'), dishes: mappedDishes };
      if (typeof row.checked === 'boolean') copyRow.checked = row.checked;
      return copyRow;
    });
  });

  syncLinkedDishNames();
  return res;
}

async function runImport() {
  const s = ui.importSession;
  if (!s || (!s.recipes.length && !s.weeks.length)) return;
  const a = analyzeImport();
  const merge = a.scope === 'merge';
  let msg;
  if (merge) {
    const add = a.addRecipes + a.addWeeks;
    const upd = a.updateRecipes + a.updateWeeks;
    const skip = a.skipRecipes + a.skipWeeks;
    if (!add && !upd) {
      showToast('Nothing new to import; everything is a duplicate', { tone: 'info' });
      return;
    }
    msg = 'This will add ' + a.addRecipes + (a.addRecipes === 1 ? ' recipe' : ' recipes') + ' and ' + a.addWeeks + (a.addWeeks === 1 ? ' period' : ' periods') +
      (upd ? ', update ' + a.updateRecipes + (a.updateRecipes === 1 ? ' recipe' : ' recipes') + ' and ' + a.updateWeeks + (a.updateWeeks === 1 ? ' period' : ' periods') : '') +
      (skip ? ', and skip ' + skip + (skip === 1 ? ' duplicate item' : ' duplicate items') : '') + '.';
  } else {
    msg = 'Your current ' + state.recipes.length + (state.recipes.length === 1 ? ' recipe' : ' recipes') + ' and ' + state.weeks.length + (state.weeks.length === 1 ? ' period' : ' periods') + ' (including archived) will be cleared and replaced with ' + a.totalRecipes + (a.totalRecipes === 1 ? ' recipe' : ' recipes') + ' and ' + a.totalWeeks + (a.totalWeeks === 1 ? ' period' : ' periods') + ' from the backup. This cannot be undone, so export a backup first.';
  }
  const ok = await confirmDialog({
    title: merge ? 'Import this backup?' : 'Replace all data?',
    message: msg,
    confirmLabel: merge ? 'Confirm import' : 'Replace and import',
    danger: !merge
  });
  if (!ok) return;

  const wantedView = s.weeks.length ? '#/plan' : '#/recipes';
  const res = applyImportSession();
  persistRaw();
  closeModal();
  ui.editorDirty = false;
  ui.lastFreshWeekId = null;
  updateChrome();
  navigate(wantedView);

  const parts = [];
  if (res.addedRecipes || res.updatedRecipes) parts.push('Recipes +' + res.addedRecipes + (res.updatedRecipes ? ' / updated ' + res.updatedRecipes : ''));
  if (res.addedWeeks || res.updatedWeeks) parts.push('Periods +' + res.addedWeeks + (res.updatedWeeks ? ' / updated ' + res.updatedWeeks : ''));
  const skipped = res.skippedRecipes + res.skippedWeeks;
  showToast('Import complete: ' + (parts.join(', ') || 'nothing new') + (skipped ? '; skipped ' + skipped + ' duplicate ' + (skipped === 1 ? 'item' : 'items') : ''), { tone: 'success', duration: 5000 });
}
