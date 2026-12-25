/* ============================================================
   数据层：规范化 / 本地存储 / 导入前的结构清洗 / 示例数据重置
   ============================================================ */
function splitTagString(value) {
  if (Array.isArray(value)) {
    const out = [];
    value.forEach(v => {
      const s = str(v).trim();
      if (s && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }
  const s = str(value);
  if (!s.trim()) return [];
  const out = [];
  s.split(/[,，、;；#\n]+/).forEach(part => {
    const t = part.trim();
    if (t && out.indexOf(t) < 0) out.push(t);
  });
  return out;
}

function parseIngredientString(text) {
  const s = str(text).trim();
  if (!s) return null;
  try {
    if (window.RecipeParser && window.RecipeParser._internals && window.RecipeParser._internals.parseIngredientLine) {
      return window.RecipeParser._internals.parseIngredientLine(s);
    }
  } catch (e) { /* ignore */ }
  const m = s.match(/^(.+?)\s+(\S.*)$/);
  return m ? { name: m[1].trim(), amount: m[2].trim() } : { name: s, amount: '' };
}

function normalizeRecipeRecord(raw, now, takeId) {
  if (!raw || typeof raw !== 'object') return null;
  const name = firstString(raw.name, raw.title, raw.recipeName).replace(/\s+/g, ' ').trim();
  if (!name) return null;

  const ingRaw = Array.isArray(raw.ingredients) ? raw.ingredients : (Array.isArray(raw.materials) ? raw.materials : []);
  const ingredients = [];
  ingRaw.forEach(item => {
    if (typeof item === 'string') {
      const p = parseIngredientString(item);
      if (p && (p.name || p.amount)) ingredients.push({ name: str(p.name).trim(), amount: str(p.amount).trim() });
    } else if (item && typeof item === 'object') {
      const iname = firstString(item.name, item.ingredient, item.item, item.title);
      const iamount = firstString(item.amount, item.quantity, item.qty, item.measure);
      if (iname || iamount) ingredients.push({ name: iname, amount: iamount });
    }
  });

  const stepsRaw = Array.isArray(raw.steps) ? raw.steps : (Array.isArray(raw.method) ? raw.method : (Array.isArray(raw.instructions) ? raw.instructions : []));
  const steps = [];
  stepsRaw.forEach(item => {
    if (typeof item === 'string') {
      const t = item.trim();
      if (t) steps.push({ text: t, substeps: [] });
    } else if (item && typeof item === 'object') {
      const text = firstString(item.text, item.content, item.step, item.description, item.detail);
      let subsRaw = [];
      if (Array.isArray(item.substeps)) subsRaw = item.substeps;
      else if (Array.isArray(item.subSteps)) subsRaw = item.subSteps;
      else if (Array.isArray(item.children)) subsRaw = item.children;
      const substeps = [];
      subsRaw.forEach(x => {
        const t = typeof x === 'string' ? x.trim() : (x && typeof x === 'object' ? firstString(x.text, x.content, x.step, x.title) : '');
        if (t) substeps.push(t);
      });
      if (text || substeps.length) steps.push({ text, substeps });
    }
  });

  const tipsRaw = Array.isArray(raw.tips) ? raw.tips : (raw.tips ? [raw.tips] : []);
  const tips = [];
  tipsRaw.forEach(x => {
    const t = typeof x === 'string' ? x.trim() : (x && typeof x === 'object' ? firstString(x.text, x.content, x.tip) : '');
    if (t) tips.push(t);
  });

  return {
    id: takeId(raw.id, 'r'),
    name,
    description: firstString(raw.description, raw.desc, raw.intro, raw.summary),
    tags: splitTagString(raw.tags),
    servings: firstString(raw.servings, raw.serving, raw.portion, raw.yield),
    time: firstString(raw.time, raw.duration, raw.cookTime, raw.cook_time),
    ingredients,
    steps,
    tips,
    sourceText: firstString(raw.sourceText, raw.rawText, raw.originalText),
    createdAt: Number(raw.createdAt) || now,
    updatedAt: Number(raw.updatedAt) || now
  };
}

function normalizeDishRecord(raw, recipes, takeId) {
  if (!raw) return null;
  let name = '';
  let rawRecipeId = '';
  let rawId = '';
  if (typeof raw === 'string') {
    name = raw.trim();
  } else if (typeof raw === 'object') {
    name = firstString(raw.name, raw.dish, raw.title);
    rawRecipeId = firstString(raw.recipeId, raw.recipe, raw.recipeID);
    rawId = raw.id;
  }
  if (!name && !rawRecipeId) return null;

  let recipe = null;
  if (rawRecipeId) recipe = recipes.find(r => r.id === rawRecipeId) || null;
  if (!recipe && name) recipe = recipes.find(r => normText(r.name) === normText(name)) || null;

  const id = takeId(rawId, 'd');
  if (recipe) return { id, name: recipe.name, recipeId: recipe.id };
  return { id, name: (name || 'Untitled dish').replace(/\s+/g, ' '), recipeId: null };
}

function normalizeWeekRecord(raw, now, takeId, recipes) {
  if (!raw || typeof raw !== 'object') return null;
  let start = firstString(raw.start, raw.startDate, raw.from, raw.begin);
  let end = firstString(raw.end, raw.endDate, raw.to, raw.finish);
  if (!isValidISO(start) || !isValidISO(end)) return null;
  if (start > end) { const t = start; start = end; end = t; }

  let rowsRaw = null;
  if (Array.isArray(raw.rows)) rowsRaw = raw.rows;
  else if (Array.isArray(raw.groups)) rowsRaw = raw.groups;
  else if (Array.isArray(raw.pairs)) rowsRaw = raw.pairs;

  const rows = [];
  const archived = isArchivedWeek({ start, end });
  if (rowsRaw) {
    rowsRaw.forEach(r => {
      let cells = [];
      if (Array.isArray(r)) cells = r.slice();
      else if (r && typeof r === 'object') {
        if (Array.isArray(r.dishes)) cells = r.dishes.slice();
        else cells = [r.left || r.a || null, r.right || r.b || null];
      }
      // 每组可以有多道菜：去掉旧数据里的空位，保留紧凑的菜品对象数组
      const dishes = [];
      cells.forEach(c => {
        const dish = normalizeDishRecord(c, recipes, takeId);
        if (dish) dishes.push(dish);
      });
      const row = { id: takeId(r && typeof r === 'object' ? r.id : '', 'rw'), dishes };
      if (r && typeof r === 'object' && typeof r.checked === 'boolean') row.checked = r.checked;
      else if (archived) row.checked = true;
      rows.push(row);
    });
  }

  return {
    id: takeId(raw.id, 'w'),
    start,
    end,
    rows,
    createdAt: Number(raw.createdAt) || now,
    updatedAt: Number(raw.updatedAt) || now
  };
}

// 把任意来源（localStorage / 备份 JSON）整理成当前版本的数据结构；
// 非法条目会被跳过并计入 skipped。
function normalizeData(raw) {
  const now = Date.now();
  const seen = new Set();
  const takeId = (rawId, prefix) => {
    let id = safeId(rawId, prefix);
    if (seen.has(id)) {
      do { id = uid(prefix); } while (seen.has(id));
    }
    seen.add(id);
    return id;
  };
  const src = raw && typeof raw === 'object' ? raw : {};
  const recipes = [];
  let skipped = 0;
  (Array.isArray(src.recipes) ? src.recipes : []).forEach(item => {
    const rec = normalizeRecipeRecord(item, now, takeId);
    if (rec) recipes.push(rec); else skipped++;
  });
  const weeks = [];
  (Array.isArray(src.weeks) ? src.weeks : []).forEach(item => {
    const wk = normalizeWeekRecord(item, now, takeId, recipes);
    if (wk) weeks.push(wk); else skipped++;
  });
  return { recipes, weeks, skipped };
}

/* ============================================================
   本地存储与「未导出更改」角标
   ============================================================ */
let storageWarned = false;

function currentDataSnapshot() {
  return JSON.stringify({ recipes: state.recipes, weeks: state.weeks });
}

function persistRaw() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ version: DATA_VERSION, recipes: state.recipes, weeks: state.weeks }));
    return true;
  } catch (e) {
    console.warn('Failed to save local data', e);
    if (!storageWarned) {
      storageWarned = true;
      showToast('Your browser cannot write to local storage. Export a backup soon.', { tone: 'error', duration: 5000 });
    }
    return false;
  }
}

function isDirtySinceExport() {
  return currentDataSnapshot() !== ui.lastExportSnapshot;
}

function updateExportBadge() {
  const btn = $('#exportBtn');
  if (!btn) return;
  const dirty = isDirtySinceExport();
  btn.classList.toggle('has-unsaved', dirty);
  btn.title = dirty ? 'You have unexported changes. Click to export a JSON backup' : 'Export JSON backup';
  btn.setAttribute('aria-label', dirty ? 'Export backup (unexported changes)' : 'Export backup');
}

function markExported() {
  ui.lastExportSnapshot = currentDataSnapshot();
  try { localStorage.setItem(EXPORT_SNAP_KEY, ui.lastExportSnapshot); } catch (e) { /* ignore */ }
  updateExportBadge();
}

function saveData() {
  persistRaw();
  updateChrome();
}

function loadInitialState() {
  let loaded = false;
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const normalized = normalizeData(parsed);
        state = { recipes: normalized.recipes, weeks: normalized.weeks };
        loaded = true;
      }
    }
  } catch (e) {
    console.warn('Failed to read local data; loading sample data instead', e);
    loaded = false;
  }
  if (!loaded) {
    state = buildSeedData();
    persistRaw();
  }
  try { ui.lastExportSnapshot = localStorage.getItem(EXPORT_SNAP_KEY) || ''; } catch (e) { ui.lastExportSnapshot = ''; }
  if (!ui.lastExportSnapshot) {
    ui.lastExportSnapshot = currentDataSnapshot();
    try { localStorage.setItem(EXPORT_SNAP_KEY, ui.lastExportSnapshot); } catch (e) { /* ignore */ }
  }
}

// 食谱改名 / 导入合并后，让周计划里已关联菜名的快照保持同步
function syncLinkedDishNames() {
  const map = {};
  state.recipes.forEach(r => { map[r.id] = r; });
  state.weeks.forEach(w => (w.rows || []).forEach(row => (row.dishes || []).forEach(d => {
    if (d && d.recipeId && map[d.recipeId]) d.name = map[d.recipeId].name;
  })));
}

function findRecipeByName(name, exceptId) {
  const n = normText(name);
  return state.recipes.find(r => r.id !== exceptId && normText(r.name) === n) || null;
}

async function resetToSeedData() {
  const ok = await confirmDialog({
    title: 'Restore sample data?',
    message: 'This replaces all current recipes and week plans with the 6 sample recipes, this week, and two weeks of archived examples.',
    confirmLabel: 'Restore sample',
    danger: true
  });
  if (!ok) return;
  state = buildSeedData();
  ui.editorDirty = false;
  ui.planEditId = null;
  ui.archiveEditId = null;
  ui.lastFreshWeekId = null;
  persistRaw();
  updateChrome();
  closeModal();
  navigate('#/plan');
  showToast('Sample data restored', { tone: 'success' });
}

async function clearAllData() {
  const ok = await confirmDialog({
    title: 'Clear all data?',
    message: 'All recipes, week plans, and archives will be deleted. This cannot be undone, so export a backup first.',
    confirmLabel: 'Clear all',
    danger: true
  });
  if (!ok) return;
  state = { recipes: [], weeks: [] };
  ui.editorDirty = false;
  ui.planEditId = null;
  ui.archiveEditId = null;
  ui.lastFreshWeekId = null;
  persistRaw();
  updateChrome();
  closeModal();
  navigate('#/plan');
  showToast('All data cleared. You can start over with a single dish.', { tone: 'info' });
}
