/* ============================================================
   Backup · import / export (iPhone-friendly) and data management
   ============================================================ */
let dataImportHandler = null;
const EXPORTED_FP_KEY = 'yohaku.exported.fp.v1';
const EXPORTED_AT_KEY = 'yohaku.exported.at.v1';

/* ---------- unexported-change tracking ----------
   A compact fingerprint of what a backup actually contains (date / weather /
   title / content). Anything that differs from the last successful export —
   or was never exported at all — counts as "not backed up yet". */
function entriesFingerprint() {
  const list = sortedEntries();
  let total = 0;
  let h = 0x811c9dc5;
  for (const e of list) {
    const s = e.date + '\u0001' + e.weather + '\u0001' + (e.title || '') + '\u0001' + (e.content || '');
    total += s.length;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  }
  return list.length.toString(36) + '-' + total.toString(36) + '-' + (h >>> 0).toString(36);
}

function isDataDirty() {
  if (!state.entries.length) return false;
  return entriesFingerprint() !== (state.exportedFp || '');
}

function markDataExported() {
  state.exportedFp = entriesFingerprint();
  lsSet(EXPORTED_FP_KEY, state.exportedFp);
  lsSet(EXPORTED_AT_KEY, new Date().toISOString());
  refreshExportState();
}

function formatExportedAt(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d.getTime())) return '';
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function renderDataExportStatus() {
  const el = $('#dataExportStatus');
  if (!el) return;
  const dirty = isDataDirty();
  const exportedAt = lsGet(EXPORTED_AT_KEY);
  if (dirty) {
    el.className = 'data-export-status is-dirty';
    el.innerHTML = `<span class="status-dot" aria-hidden="true"></span><span class="status-text"><b>有尚未导出的数据</b><small>关闭页面或清理浏览器前，请先导出备份。</small></span>`;
  } else if (!state.entries.length) {
    el.className = 'data-export-status is-neutral';
    el.innerHTML = `<span class="status-dot" aria-hidden="true"></span><span class="status-text"><b>目前还没有日记</b><small>写下内容后，这里会提醒你是否已导出备份。</small></span>`;
  } else {
    const when = formatExportedAt(exportedAt);
    el.className = 'data-export-status is-clean';
    el.innerHTML = `<span class="status-dot" aria-hidden="true"></span><span class="status-text"><b>所有日记都已导出备份</b><small>${when ? escapeHtml(when) + ' 导出' : '备份与当前内容一致'}</small></span>`;
  }
}

function refreshExportState() {
  const dirty = isDataDirty();
  const app = $('#app');
  if (app) app.classList.toggle('has-unexported', dirty);
  const btn = $('#dataBtn');
  if (btn) {
    btn.classList.toggle('has-export-dot', dirty);
    btn.setAttribute('aria-label', dirty ? '导入导出与数据管理（有尚未导出的数据）' : '导入导出与数据管理');
    btn.setAttribute('title', dirty ? '有尚未导出的数据 · 点击导出备份' : '导入与导出');
  }
  renderDataExportStatus();
}

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function buildExportPayload() {
  return {
    app: 'yohaku-diary',
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: sortedEntries().map(e => ({
      date: e.date, weather: e.weather, title: e.title, content: e.content,
      createdAt: e.createdAt, updatedAt: e.updatedAt
    }))
  };
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    try { URL.revokeObjectURL(url); } catch (e) {}
  }, 12000);
}

async function exportDiary() {
  const payload = buildExportPayload();
  const json = JSON.stringify(payload, null, 2);
  const filename = `yohaku-diary-${todayStr()}.json`;
  const blob = new Blob([json], { type: 'application/json' });
  let file = null;
  try { file = new File([blob], filename, { type: 'application/json' }); } catch (e) { file = null; }

  const share = (navigator.share && file) ? navigator.share.bind(navigator) : null;
  let canShareFile = false;
  if (share && navigator.canShare) {
    try { canShareFile = navigator.canShare({ files: [file] }); } catch (e) { canShareFile = false; }
  }

  // iPhone / iPad: open the system share sheet so the user can "Save to Files"
  if (isIOS()) {
    if (canShareFile) {
      try {
        await share({ files: [file], title: '余白日记备份' });
        markDataExported();
        showToast('备份已导出');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    triggerDownload(blob, filename);
    markDataExported();
    showToast('备份文件已生成，请在「下载」中保存');
    return;
  }

  // Desktop Chromium: native "Save as" dialog
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: [{ description: '余白日记备份 (JSON)', accept: { 'application/json': ['.json'] } }]
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      markDataExported();
      showToast('备份已保存');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  // Android / other mobile: share sheet when possible
  if (canShareFile && /Android|Mobile/i.test(navigator.userAgent)) {
    try {
      await share({ files: [file], title: '余白日记备份' });
      markDataExported();
      showToast('备份已导出');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  triggerDownload(blob, filename);
  markDataExported();
  showToast('备份已下载');
}

function readFileText(file) {
  if (file && typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsText(file);
  });
}

function parseImportText(text) {
  let parsed;
  try { parsed = JSON.parse(text); }
  catch (e) { throw new Error('这个文件不是有效的 JSON 备份文件。'); }
  const arr = Array.isArray(parsed) ? parsed : (parsed && (parsed.entries || (parsed.data && parsed.data.entries)));
  if (!Array.isArray(arr)) throw new Error('没有在文件中找到日记备份（缺少 entries 列表）。');
  const entries = normalizeEntries(arr);
  if (!entries.length) throw new Error('备份里没有有效的日记内容。');
  return entries;
}

function openDataModal() {
  const count = state.entries.length;
  openModal(`
    <section class="modal-card data-card" role="dialog" aria-modal="true" aria-labelledby="dataTitle">
      <div class="modal-head">
        <div>
          <p class="eyebrow">ARCHIVE</p>
          <h2 id="dataTitle">数据与备份</h2>
        </div>
        <button type="button" class="modal-close" data-close aria-label="关闭"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15"/></svg></button>
      </div>
      <p class="modal-lead">日记只保存在这台设备的浏览器里，不会上传到任何地方。换设备、换浏览器或清理站点数据前，记得先导出一份备份。</p>
      <div class="data-export-status" id="dataExportStatus" aria-live="polite"></div>
      <div class="data-actions">
        <button type="button" class="data-tile primary" id="exportBtn">
          <span class="dt-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/></svg></span>
          <span class="dt-text"><b>导出备份</b><small>${isIOS() ? '打开系统分享面板，可「存储到文件」或隔空投送' : '保存为 JSON 备份文件'}</small></span>
        </button>
        <button type="button" class="data-tile" id="importPickBtn">
          <span class="dt-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4 4 4M5 19h14"/></svg></span>
          <span class="dt-text"><b>导入备份</b><small>从文件恢复或合并日记</small></span>
        </button>
      </div>
      <div class="drop-zone" id="importDrop"><span>也可以把备份文件拖到这里</span></div>
      <div id="importPreview" aria-live="polite"></div>
      <div class="data-danger">
        <button type="button" id="restoreSampleBtn">恢复示例日记</button>
        <button type="button" id="clearAllBtn" class="danger">清空全部日记</button>
      </div>
      <p class="data-meta">当前共 ${count} 篇日记 · 所有内容仅存于本机浏览器。</p>
    </section>`, {
    kind: 'data',
    initialFocus: '#exportBtn',
    onMount(root) {
      const previewEl = root.querySelector('#importPreview');
      const dropEl = root.querySelector('#importDrop');
      const fileInput = $('#importFile');
      let pending = null;
      renderDataExportStatus();

      function resetDrop() {
        dropEl.innerHTML = '<span>也可以把备份文件拖到这里</span>';
        dropEl.classList.remove('is-armed');
      }

      function showImportError(message) {
        resetDrop();
        previewEl.innerHTML = `<div class="import-error" role="alert">${escapeHtml(message)}</div>`;
      }

      function renderPreview() {
        if (!pending) { previewEl.innerHTML = ''; return; }
        const imported = pending.entries;
        const existing = new Set(state.entries.map(e => e.date));
        const newCount = imported.filter(e => !existing.has(e.date)).length;
        const updateCount = imported.length - newCount;
        const first = imported[0].date, last = imported[imported.length - 1].date;
        const range = first === last ? cnDate(first) : `${cnDate(first)} – ${cnDate(last)}`;
        previewEl.innerHTML = `
          <div class="import-preview">
            <div class="import-file"><b>${escapeHtml(pending.fileName)}</b><span>${imported.length} 篇 · ${range}</span></div>
            <label class="import-mode">
              <input type="radio" name="importMode" value="merge" checked>
              <span class="radio" aria-hidden="true"></span>
              <span><b>合并导入</b><small>保留现有日记，同一天的日记以导入内容为准（新增 ${newCount} 篇，更新 ${updateCount} 篇）。</small></span>
            </label>
            <label class="import-mode">
              <input type="radio" name="importMode" value="replace">
              <span class="radio" aria-hidden="true"></span>
              <span><b>替换全部</b><small>先清空现有的 ${state.entries.length} 篇，只保留备份中的 ${imported.length} 篇。</small></span>
            </label>
            <div class="import-actions">
              <button type="button" class="btn-ghost" id="importCancelBtn">取消</button>
              <button type="button" class="btn-primary" id="importConfirmBtn">导入 ${imported.length} 篇</button>
            </div>
          </div>`;
        previewEl.querySelector('#importCancelBtn').addEventListener('click', () => {
          pending = null;
          previewEl.innerHTML = '';
          resetDrop();
          if (fileInput) fileInput.value = '';
        });
        previewEl.querySelector('#importConfirmBtn').addEventListener('click', confirmImport);
      }

      async function confirmImport() {
        if (!pending) return;
        const modeEl = previewEl.querySelector('input[name="importMode"]:checked');
        const mode = modeEl ? modeEl.value : 'merge';
        const imported = pending.entries;
        if (mode === 'replace') {
          const ok = await openConfirm({
            title: '替换全部日记？',
            message: `现有的 ${state.entries.length} 篇日记将被清空，只保留备份中的 ${imported.length} 篇。`,
            okLabel: '替换全部', danger: true
          });
          if (!ok) return;
        }
        const before = state.entries.length;
        if (mode === 'replace') {
          state.entries = imported.map(e => Object.assign({}, e));
        } else {
          const map = new Map(state.entries.map(e => [e.date, e]));
          imported.forEach(e => map.set(e.date, Object.assign({}, e)));
          state.entries = Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
        }
        clearTimeout(saveTimer); saveTimer = null;
        state.editing = false;
        const today = todayStr();
        if (!getEntry(state.currentDate)) {
          state.currentDate = getEntry(today) ? today : (sortedEntries().slice(-1)[0] || {}).date || null;
        }
        persistNow();
        rememberLastDate();
        pending = null;
        if (fileInput) fileInput.value = '';
        closeModal(false);
        renderAll({ enter: true });
        // A full replace makes the diary identical to the backup file it came from.
        // A merge may still contain local edits that were never exported, so it stays flagged.
        if (mode === 'replace') markDataExported();
        const diff = state.entries.length - before;
        if (mode === 'replace') showToast(`已替换为备份中的 ${imported.length} 篇日记`);
        else showToast(`已导入 ${imported.length} 篇日记${diff > 0 ? '，共 ' + state.entries.length + ' 篇' : ''}`);
      }

      async function handleFile(file) {
        if (!file) return;
        if (file.size > 20 * 1024 * 1024) { showImportError('文件超过 20 MB，似乎不是一份普通的日记备份。'); return; }
        resetDrop();
        previewEl.innerHTML = '<div class="drop-zone" style="margin:0;">正在读取备份文件…</div>';
        try {
          const text = await readFileText(file);
          const entries = parseImportText(text);
          pending = { fileName: file.name || '日记备份.json', entries };
          dropEl.classList.add('is-armed');
          dropEl.innerHTML = `<span>已读取 ${escapeHtml(pending.fileName)}</span>，请选择导入方式`;
          renderPreview();
        } catch (err) {
          pending = null;
          showImportError(err && err.message ? err.message : '无法读取这个文件，请确认它是余白导出的 JSON 备份。');
        }
      }

      dataImportHandler = handleFile;

      root.querySelector('#exportBtn').addEventListener('click', () => { exportDiary(); });
      root.querySelector('#importPickBtn').addEventListener('click', () => { if (fileInput) { fileInput.value = ''; fileInput.click(); } });

      // drag & drop (desktop)
      ['dragenter', 'dragover'].forEach(ev => dropEl.addEventListener(ev, e => {
        e.preventDefault(); e.stopPropagation();
        dropEl.classList.add('is-over');
      }));
      ['dragleave', 'dragend'].forEach(ev => dropEl.addEventListener(ev, e => {
        e.preventDefault(); dropEl.classList.remove('is-over');
      }));
      dropEl.addEventListener('drop', e => {
        e.preventDefault(); e.stopPropagation();
        dropEl.classList.remove('is-over');
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) handleFile(f);
      });

      root.querySelector('#restoreSampleBtn').addEventListener('click', async () => {
        const ok = await openConfirm({
          title: '恢复示例日记？',
          message: `现有的 ${state.entries.length} 篇日记将被示例内容替换，此操作无法撤销。`,
          okLabel: '恢复示例', danger: true
        });
        if (!ok) return;
        clearTimeout(saveTimer); saveTimer = null;
        state.entries = buildSeedEntries();
        state.editing = false;
        state.currentDate = getEntry(todayStr()) ? todayStr() : (sortedEntries().slice(-1)[0] || {}).date || null;
        persistNow();
        rememberLastDate();
        closeModal(false);
        renderAll({ enter: true });
        showToast('已恢复示例日记');
      });

      root.querySelector('#clearAllBtn').addEventListener('click', async () => {
        if (!state.entries.length) { showToast('现在没有日记可以清空'); return; }
        const backup = JSON.parse(JSON.stringify(state.entries));
        const ok = await openConfirm({
          title: '清空全部日记？',
          message: `共 ${state.entries.length} 篇日记将被移除。清空后可以立刻在提示条上点「撤销」恢复。`,
          okLabel: '清空全部', danger: true
        });
        if (!ok) return;
        clearTimeout(saveTimer); saveTimer = null;
        state.entries = [];
        state.editing = false;
        state.currentDate = null;
        persistNow();
        rememberLastDate();
        closeModal(false);
        renderAll({ enter: false });
        showToast('已清空全部日记', {
          actionLabel: '撤销',
          duration: 8000,
          onAction: () => {
            if (state.entries.length) return;
            state.entries = backup;
            const today = todayStr();
            state.currentDate = backup.some(e => e.date === today) ? today : sortedEntries().slice(-1)[0].date;
            persistNow();
            rememberLastDate();
            renderAll({ enter: true });
            showToast('日记已恢复');
          }
        });
      });
    }
  });
}
