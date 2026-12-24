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
    showToast('无法自动下载，已打开备份文本，请长按全选复制保存', { tone: 'info', duration: 5000 });
  } else {
    markExported();
    showToast('备份已导出，之后可在「导入」里恢复', { tone: 'success' });
  }
  return true;
}

async function doExport(content, filename, mime) {
  // 1) 支持文件系统 API 的桌面浏览器：弹出“另存为”
  if ('showSaveFilePicker' in window && window.isSecureContext) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: 'JSON 数据备份', accept: { [mime]: ['.json'] } }]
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
          '<div class="modal-head-main"><div class="modal-kicker">Backup</div><h3 class="modal-title" id="exportFallbackTitle">导出备份文本</h3></div>' +
          '<button type="button" class="modal-close" onclick="closeModal()" aria-label="关闭">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<p class="hint">浏览器没能自动保存文件。请长按（或全选）下面的文本，复制并保存为 <b>' + esc(filename) + '</b>。这份文本就是完整的数据备份。</p>' +
          '<textarea id="fallbackExportText" readonly aria-label="备份 JSON 文本">' + esc(content) + '</textarea>' +
        '</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn btn-secondary" onclick="closeModal()">关闭</button>' +
          '<button type="button" class="btn btn-primary" onclick="copyFallbackExport()">复制备份文本</button>' +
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
    showToast('已复制备份文本，可粘贴到备忘录或文件里', { tone: 'success' });
  };
  const fail = function () {
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    if (ok) {
      done();
    } else {
      showToast('复制失败，请长按文本框手动全选复制，数据之后仍可再导出', { tone: 'error', duration: 5000 });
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
          '<div class="modal-head-main"><div class="modal-kicker">Backup &amp; Restore</div><h3 class="modal-title" id="importModalTitle">导入备份</h3>' +
          '<p class="modal-sub">支持本工具导出的 .json 备份；导入前会先显示预览，不会立刻改动数据。</p></div>' +
          '<button type="button" class="modal-close" onclick="closeModal()" aria-label="关闭">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<button type="button" class="drop-zone" id="importDropZone" onclick="pickImportFiles()" aria-label="导入备份文件：点击选择文件，或把备份文件拖到这里">' +
            '<span class="drop-zone-ic" aria-hidden="true">' + icon('upload') + '</span>' +
            '<span class="drop-zone-title">把备份文件拖到这里</span>' +
            '<span class="drop-zone-sub">点击这里也可以选择文件；在 iPhone 上会从「文件」App 选择 .json 备份</span>' +
            '<span class="btn btn-secondary btn-sm drop-zone-btn">' + icon('file') + '选择文件…</span>' +
            '<span class="hint">可以一次选择多个备份文件，内容会合并预览</span>' +
          '</button>' +
          '<input type="file" id="importFileInput" accept=".json,application/json" multiple hidden onchange="handleImportFileInput(event)">' +
          '<div class="import-or">或者粘贴备份文本</div>' +
          '<div class="import-paste-row">' +
            '<textarea id="importPasteText" class="form-textarea" rows="2" placeholder="在这里粘贴备份 JSON 文本…" aria-label="粘贴备份文本"></textarea>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="usePastedImportText()">识别文本</button>' +
          '</div>' +
          '<div id="importPreview"></div>' +
          '<details class="danger-zone">' +
            '<summary>数据管理（恢复示例 / 清空全部）</summary>' +
            '<div class="danger-zone-body">' +
              '<p>这两项操作都会覆盖当前全部数据且无法撤销，建议先导出备份。</p>' +
              '<div class="danger-zone-actions">' +
                '<button type="button" class="btn btn-secondary btn-sm" onclick="resetToSeedData()">' + icon('refresh') + '恢复示例数据</button>' +
                '<button type="button" class="btn btn-secondary btn-sm btn-danger" onclick="clearAllData()">' + icon('trash') + '清空全部数据</button>' +
              '</div>' +
            '</div>' +
          '</details>' +
        '</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn btn-ghost" onclick="closeModal()">取消</button>' +
          '<button type="button" class="btn btn-primary" id="importRunBtn" onclick="runImport()" disabled>导入</button>' +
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
        reader.onload = function () { resolve({ name: f.name || '未命名文件', text: String(reader.result || '') }); };
        reader.onerror = function () { resolve({ name: f.name || '未命名文件', text: '', error: true }); };
        reader.readAsText(f);
      } catch (e) {
        resolve({ name: f.name || '未命名文件', text: '', error: true });
      }
    });
  })).then(addImportResults);
}

function usePastedImportText() {
  const ta = $('#importPasteText');
  if (!ta) return;
  const text = ta.value;
  if (!text.trim()) {
    showToast('先粘贴备份 JSON 文本', { tone: 'error' });
    return;
  }
  ta.value = '';
  // 粘贴是重试操作：清掉上一次粘贴留下的报错 / 提醒，避免和这次成功的结果混在一起
  const s = ui.importSession;
  if (s) {
    s.errors = s.errors.filter(function (e) { return e.indexOf('粘贴的备份文本：') !== 0; });
    s.warnings = s.warnings.filter(function (w) { return w.indexOf('粘贴的备份文本：') !== 0; });
  }
  addImportResults([{ name: '粘贴的备份文本', text: text }]);
}

function addImportResults(results) {
  const s = ui.importSession;
  if (!s) return;
  results.forEach(function (r) {
    if (r.error) {
      s.errors.push((r.name || '文件') + '：无法读取文件内容');
      return;
    }
    const sig = r.name + '|' + r.text.length + '|' + r.text.slice(0, 80);
    if (s.sources.some(function (x) { return x.sig === sig; })) return;
    let parsed;
    try { parsed = parseBackupText(r.name, r.text); } catch (e) { parsed = { error: '解析备份时出错：' + (e.message || '未知错误') }; }
    if (parsed.error) {
      s.errors.push((r.name || '文件') + '：' + parsed.error);
      return;
    }
    s.sources.push({ sig: sig, name: r.name || '备份', recipeCount: parsed.recipes.length, weekCount: parsed.weeks.length });
    if (parsed.skipped) s.warnings.push((r.name || '文件') + '：已忽略 ' + parsed.skipped + ' 条无法识别的数据');
    s.recipes = s.recipes.concat(parsed.recipes);
    s.weeks = s.weeks.concat(parsed.weeks);
  });
  renderImportPreview();
}

function parseBackupText(name, text) {
  const t = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!t) return { error: '内容为空' };
  let parsed;
  try { parsed = JSON.parse(t); } catch (e) { return { error: '不是有效的 JSON 文件' }; }
  let src = null;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    if (Array.isArray(parsed.recipes) || Array.isArray(parsed.weeks)) src = parsed;
    else if (parsed.data && typeof parsed.data === 'object' && (Array.isArray(parsed.data.recipes) || Array.isArray(parsed.data.weeks))) src = parsed.data;
  }
  if (!src) return { error: '这不是「周快手菜计划」的备份文件（缺少 recipes / weeks 字段）' };
  const normalized = normalizeData(src);
  if (!normalized.recipes.length && !normalized.weeks.length) return { error: '备份里没有可导入的食谱或周计划' };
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
  btn.textContent = s && s.recipes.length + s.weeks.length > 0 ? '导入预览中的内容' : '导入';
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
        '<span class="label">JSON 备份</span>' +
        '<span class="count">' + src.recipeCount + ' 食谱 · ' + src.weekCount + ' 周期</span>' +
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
        '<div class="line"><span>导入文件包含</span><strong>' + a.totalRecipes + ' 道食谱 · ' + a.totalWeeks + ' 个周期</strong></div>' +
        (a.totalArchived ? '<div class="line"><span>其中结束日期早于今天（将归档）</span><strong>' + a.totalArchived + ' 个周期</strong></div>' : '') +
        (merge
          ? '<div class="line"><span>食谱：新增 / 更新 / 跳过</span><strong>' + a.addRecipes + ' / ' + a.updateRecipes + ' / ' + a.skipRecipes + '</strong></div>' +
            '<div class="line"><span>周期：新增 / 更新 / 跳过</span><strong class="accent">' + a.addWeeks + ' / ' + a.updateWeeks + ' / ' + a.skipWeeks + '</strong></div>'
          : '<div class="line"><span>当前数据（将被清空）</span><strong>' + curRecipes + ' 道食谱 · ' + curWeeks + ' 个周期</strong></div>' +
            '<div class="line"><span>替换后保留</span><strong class="accent">' + a.addRecipes + ' 道食谱 · ' + a.addWeeks + ' 个周期</strong></div>') +
      '</div>';

    const scopeHtml =
      '<div class="import-options">' +
        '<div class="import-options-title">导入方式</div>' +
        '<label class="import-option">' +
          '<input type="radio" name="importScope" value="merge"' + (merge ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">合并到我的数据</span><span class="opt-sub">保留现有的 ' + curRecipes + ' 道食谱和 ' + curWeeks + ' 个周期，只加入导入文件里的内容。</span></span>' +
        '</label>' +
        '<label class="import-option">' +
          '<input type="radio" name="importScope" value="replace"' + (!merge ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">替换全部数据</span><span class="opt-sub">先清空当前所有食谱、周计划和归档，只保留这份备份里的内容。</span></span>' +
        '</label>' +
      '</div>';

    const policyHtml = merge ? (
      '<div class="import-options" style="margin-top:12px;">' +
        '<div class="import-options-title">遇到重复内容时（同 id 或同名食谱 / 相同起止日期的周期）</div>' +
        '<label class="import-option">' +
          '<input type="radio" name="importDupPolicy" value="skip"' + (a.policy === 'skip' ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">跳过重复项</span><span class="opt-sub">保留现有内容不动，只添加缺少的食谱和周期。</span></span>' +
        '</label>' +
        '<label class="import-option">' +
          '<input type="radio" name="importDupPolicy" value="update"' + (a.policy === 'update' ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">用导入内容更新重复项</span><span class="opt-sub">同名食谱被导入版本覆盖；相同日期的周期会替换排菜。</span></span>' +
        '</label>' +
        '<label class="import-option">' +
          '<input type="radio" name="importDupPolicy" value="add"' + (a.policy === 'add' ? ' checked' : '') + ' onchange="onImportOptionChange()">' +
          '<span class="opt-main"><span class="opt-label">全部作为新项添加</span><span class="opt-sub">不比较重复，导入的食谱和周期都作为新内容保留。</span></span>' +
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
      showToast('没有需要导入的新内容，全部都是重复项', { tone: 'info' });
      return;
    }
    msg = '将加入 ' + a.addRecipes + ' 道食谱、' + a.addWeeks + ' 个周期' +
      (upd ? '，更新 ' + a.updateRecipes + ' 道食谱、' + a.updateWeeks + ' 个周期' : '') +
      (skip ? '，跳过 ' + skip + ' 项重复内容' : '') + '。';
  } else {
    msg = '当前的 ' + state.recipes.length + ' 道食谱、' + state.weeks.length + ' 个周期（含归档）会被清空，并替换为导入的 ' + a.totalRecipes + ' 道食谱、' + a.totalWeeks + ' 个周期。此操作不可撤销，建议先导出当前备份。';
  }
  const ok = await confirmDialog({
    title: merge ? '导入这份备份？' : '替换全部数据？',
    message: msg,
    confirmLabel: merge ? '确认导入' : '替换并导入',
    danger: !merge
  });
  if (!ok) return;

  const wantedView = s.weeks.length ? '#/plan' : '#/recipes';
  const res = applyImportSession();
  persistRaw();
  closeModal();
  ui.libraryQuery = '';
  ui.editorDirty = false;
  ui.lastFreshWeekId = null;
  updateChrome();
  navigate(wantedView);

  const parts = [];
  if (res.addedRecipes || res.updatedRecipes) parts.push('食谱 +' + res.addedRecipes + (res.updatedRecipes ? ' / 更新 ' + res.updatedRecipes : ''));
  if (res.addedWeeks || res.updatedWeeks) parts.push('周期 +' + res.addedWeeks + (res.updatedWeeks ? ' / 更新 ' + res.updatedWeeks : ''));
  const skipped = res.skippedRecipes + res.skippedWeeks;
  showToast('导入完成：' + (parts.join('，') || '没有新增内容') + (skipped ? '，跳过 ' + skipped + ' 项重复' : ''), { tone: 'success', duration: 5000 });
}
