/* ============================================================
   食谱库 / 食谱详情 / 食谱编辑器（手动填写 + 粘贴文本识别）
   ============================================================ */

const PASTE_SAMPLES = {
  A: {
    label: 'Sample A · Sectioned',
    text: `食材（约 2 人份）

• 苦瓜 1 根（约 160–250g，偏翠绿偏白、纹路清晰的口感更脆嫩）
• 鸡蛋 2–4 个
• 调味：盐、糖少许、白胡椒粉少许、香油/麻油几滴；喜欢香味可加蒜末、葱花或少量米酒/料酒

做法步骤

1. 处理苦瓜：剖开去籽，尽量刮净白瓤后切薄片。加少许盐抓匀静置几分钟出水，能减轻苦味。
2. 焯水与控干：沸水加一点点盐和油，下苦瓜焯烫约 1–2 分钟捞起，过冷水或冰水保持脆绿，再挤干水分（水分太多会让蛋液变水、难成型）。
3. 打蛋液：鸡蛋打散，加少许盐、白胡椒粉和几滴香油拌匀（想更嫩可加一丢丢清水）。
4. 炒制合炒（二选一）：
	• 分开炒更稳妥：热油炒香蒜末/葱花，下苦瓜大火翻炒断生；另起锅或推到一边倒入蛋液，凝固大半后合炒调味，出锅前淋香油。
	• 煎饼式：苦瓜先干炒去多余水汽备用；锅中放油倒蛋液，微凝时铺上苦瓜，中小火煎定型后翻面熟透即可。`
  },
  B: {
    label: 'Sample B · Numbered steps',
    text: `苦瓜是百搭的好食材，那么如何在保证苦瓜不苦情况下又能炒出嫩滑的鸡蛋呢？
用料
苦瓜 一根（300克）
鸡蛋 3粒
苦瓜炒蛋的做法步骤
步骤 1
苦瓜纵面切成2半，用勺子将中间的瓤去掉，然后将紧缚在苦瓜内层的白色膜也尽量刮除干净（这个是带给你苦感的东西）

步骤 2
切成薄片，用适量盐搓片刻，看见苦瓜稍微变软即可

步骤 3
烧开水，放点盐和色拉油，将苦瓜片放入焯烫变色即可捞起浸入冰水中降温

步骤 4
鸡蛋加少许盐和一勺清水打散

步骤 5
烧热锅，冷油倒入鸡蛋液，用筷子快速拨散至凝固即可盛出

步骤 6
利用底油（也可以再加少许油），倒入苦瓜翻炒片刻

步骤 7
最后将鸡蛋倒入，根据自己口味放点盐就可以了

苦瓜炒蛋的小贴士/注意事项：
1、苦瓜用盐搓后再焯烫，不但能帮助去些苦味，还能保持本色的清香
2、放点盐和油，过冰水可以保持苦瓜焯烫后的青绿感
3、鸡蛋加点水，热锅冷油滑炒都是为了让鸡蛋炒出来的口感嫩滑些`
  },
  C: {
    label: 'Sample C · Grouped steps',
    text: `## 蚂蚁上树
1. 备料
\t1. 蒜末，姜末，红泡椒15g切碎，小葱切葱花，芹菜切段
2. 过程
\t1. 热油，加一点青花椒
\t2. 加肉末，中小火炒40s
\t3. 加姜蒜、泡椒末，加豆瓣酱3g，小火炒香出红油
\t4. 下粉条，翻炒30s
\t5. 加生抽2g,老抽2g,一点盐，味精1g,一点白糖
\t6. 加葱花和芹菜
\t7. 再加一点点油翻炒后出锅`
  }
};

function clipText(value, max) {
  const chars = Array.from(str(value));
  if (chars.length <= max) return chars.join('');
  return chars.slice(0, max).join('') + '…';
}

/* 当前使用的高亮颜色属于界面偏好，跟随本机保存，不进入食谱数据 / 备份 */
function getHighlightColor() {
  if (!ui.highlightColor) {
    let saved = '';
    try { saved = localStorage.getItem(HIGHLIGHT_KEY) || ''; } catch (e) { /* ignore */ }
    ui.highlightColor = normalizeHexColor(saved) || DEFAULT_HIGHLIGHT_COLOR;
  }
  return ui.highlightColor;
}

function setHighlightColor(value) {
  const hex = normalizeHexColor(value);
  if (!hex) return getHighlightColor();
  ui.highlightColor = hex;
  try { localStorage.setItem(HIGHLIGHT_KEY, hex); } catch (e) { /* ignore */ }
  return hex;
}

function syncHighlightColorUI() {
  const color = getHighlightColor();
  $$('.fmt-hl-dot').forEach(function (el) { el.style.background = color; });
  $$('.fmt-color-input').forEach(function (el) {
    if (normalizeHexColor(el.value) !== color) el.value = color;
  });
}

/* ============================================================
   食谱库
   ============================================================ */
function getLibraryView() {
  if (ui.libraryView !== 'cards' && ui.libraryView !== 'list') {
    let saved = '';
    try { saved = localStorage.getItem(LIBRARY_VIEW_KEY) || ''; } catch (e) { /* ignore */ }
    ui.libraryView = saved === 'list' ? 'list' : 'cards';
  }
  return ui.libraryView;
}

function setLibraryView(view) {
  const next = view === 'list' ? 'list' : 'cards';
  if (getLibraryView() === next) return;
  ui.libraryView = next;
  try { localStorage.setItem(LIBRARY_VIEW_KEY, next); } catch (e) { /* ignore */ }
  syncLibraryViewUI();
  const wrap = $('#recipeGridWrap');
  if (wrap) wrap.innerHTML = libraryResultsHtml();
  const count = $('#libraryCount');
  if (count) count.innerHTML = libraryCountHtml();
}

function syncLibraryViewUI() {
  const view = getLibraryView();
  $$('.view-toggle-btn').forEach(function (btn) {
    const on = btn.dataset.view === view;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function recipeCardHtml(recipe, query) {
  const q = str(query).trim();
  const idx = state.recipes.indexOf(recipe);
  const no = pad2((idx >= 0 ? idx : 0) + 1);
  const desc = str(recipe.description).trim();
  const tags = (recipe.tags || []).slice(0, 3);
  const meta = [];
  if (recipe.time) meta.push('<span>' + icon('clock') + esc(recipe.time) + '</span>');
  if (recipe.servings) meta.push('<span>' + icon('users') + esc(recipe.servings) + '</span>');
  meta.push('<span>' + icon('list') + (recipe.ingredients || []).length + ' ingredients</span>' + '<span>' + icon('utensils') + (recipe.steps || []).length + ' steps</span>');

  return '<a class="recipe-card ' + recipeToneClass(recipe) + '" href="#/recipe/' + encodeURIComponent(recipe.id) + '" aria-label="View recipe ' + escAttr(recipe.name) + '">' +
    '<div class="recipe-cover">' +
      '<span class="recipe-no">RECIPE · ' + no + '</span>' +
      '<span class="recipe-glyph" aria-hidden="true">' + esc(recipeGlyphChar(recipe.name)) + '</span>' +
    '</div>' +
    '<div class="recipe-card-body">' +
      '<h3 class="recipe-name">' + (q ? highlightText(recipe.name, q) : esc(recipe.name)) + '</h3>' +
      '<p class="recipe-desc' + (desc ? '' : ' placeholder') + '">' + (desc ? esc(desc) : 'No description yet. Open to see how it is made.') + '</p>' +
      '<div class="recipe-meta">' + meta.join('') + '</div>' +
      '<div class="recipe-card-foot">' +
        '<div class="recipe-tags">' + tags.map(function (t) { return '<span class="pill">' + esc(t) + '</span>'; }).join('') + '</div>' +
        '<span class="recipe-arrow" aria-hidden="true">' + icon('arrowRight') + '</span>' +
      '</div>' +
    '</div>' +
  '</a>';
}

function recipeRowHtml(recipe, query) {
  const q = str(query).trim();
  const desc = str(recipe.description).trim();
  const tags = (recipe.tags || []).slice(0, 2);
  const meta = [];
  if (recipe.time) meta.push('<span>' + icon('clock') + esc(recipe.time) + '</span>');
  if (recipe.servings) meta.push('<span>' + icon('users') + esc(recipe.servings) + '</span>');
  meta.push('<span>' + icon('list') + (recipe.ingredients || []).length + ' ingredients</span>');
  meta.push('<span>' + icon('utensils') + (recipe.steps || []).length + ' steps</span>');

  return '<a class="recipe-row ' + recipeToneClass(recipe) + '" href="#/recipe/' + encodeURIComponent(recipe.id) + '" aria-label="View recipe ' + escAttr(recipe.name) + '">' +
    '<span class="recipe-row-glyph" aria-hidden="true">' + esc(recipeGlyphChar(recipe.name)) + '</span>' +
    '<span class="recipe-row-main">' +
      '<span class="recipe-row-title">' +
        '<span class="recipe-row-name">' + (q ? highlightText(recipe.name, q) : esc(recipe.name)) + '</span>' +
        (tags.length ? '<span class="recipe-row-tags">' + tags.map(function (t) { return '<span class="pill">' + esc(t) + '</span>'; }).join('') + '</span>' : '') +
      '</span>' +
      '<span class="recipe-row-desc' + (desc ? '' : ' placeholder') + '">' + (desc ? esc(desc) : 'No description yet') + '</span>' +
    '</span>' +
    '<span class="recipe-row-meta">' + meta.join('') + '</span>' +
    '<span class="recipe-arrow" aria-hidden="true">' + icon('arrowRight') + '</span>' +
  '</a>';
}

function libraryResultsHtml() {
  if (!state.recipes.length) {
    return '<div class="empty-state">' +
      '<div class="empty-ic">' + icon('book') + '</div>' +
      '<h3>No recipes yet</h3>' +
      '<p>Paste a whole recipe from Xiachufang, WeChat or your notes app and it is auto-detected into ingredients, steps and tips. Or start from a blank form and fill it in manually.</p>' +
      '<div class="empty-actions">' +
        '<button type="button" class="btn btn-primary" onclick="startNewRecipe(\'paste\')">' + icon('clipboard') + 'Paste & parse</button>' +
        '<button type="button" class="btn btn-secondary" onclick="startNewRecipe(\'manual\')">' + icon('plus') + 'Manual entry</button>' +
      '</div>' +
    '</div>';
  }
  if (getLibraryView() === 'list') {
    return '<div class="recipe-list">' + state.recipes.map(function (r) { return recipeRowHtml(r, ''); }).join('') + '</div>';
  }
  return '<div class="recipe-grid">' + state.recipes.map(function (r) { return recipeCardHtml(r, ''); }).join('') + '</div>';
}

function libraryCountHtml() {
  return '<b>' + state.recipes.length + '</b> recipes';
}

function viewRecipes() {
  const view = getLibraryView();
  return '<section aria-labelledby="recipesTitle">' +
    '<div class="page-hero">' +
      '<div class="page-hero-main">' +
        '<div class="eyebrow">Recipe Library · Offline cookbook</div>' +
        // '<h1 class="page-title" id="recipesTitle">我的<span class="title-mark">快手菜</span>食谱</h1>' +
      '</div>' +
      '<div class="hero-actions">' +
        '<button type="button" class="btn btn-primary" onclick="startNewRecipe(\'paste\')">' + icon('clipboard') + 'Paste & parse</button>' +
        '<button type="button" class="btn btn-secondary" onclick="startNewRecipe(\'manual\')">' + icon('plus') + 'Manual entry</button>' +
      '</div>' +
    '</div>' +
    '<div class="library-bar">' +
      '<div class="library-count" id="libraryCount" aria-live="polite">' + libraryCountHtml() + '</div>' +
      '<div class="view-toggle" role="group" aria-label="Layout">' +
        '<button type="button" class="view-toggle-btn' + (view === 'cards' ? ' active' : '') + '" data-view="cards" aria-pressed="' + (view === 'cards' ? 'true' : 'false') + '" onclick="setLibraryView(\'cards\')" title="Card layout">' + icon('grid') + '<span>Cards</span></button>' +
        '<button type="button" class="view-toggle-btn' + (view === 'list' ? ' active' : '') + '" data-view="list" aria-pressed="' + (view === 'list' ? 'true' : 'false') + '" onclick="setLibraryView(\'list\')" title="Compact list">' + icon('list') + '<span>Compact</span></button>' +
      '</div>' +
    '</div>' +
    '<div id="recipeGridWrap">' + libraryResultsHtml() + '</div>' +
    '<p class="local-note">' + icon('sparkles') + '<span>Tap any recipe to see the full recipe and steps. To find a recipe, use the top search bar or press / or Ctrl+K to open global search.</span></p>' +
  '</section>';
}

/* ============================================================
   食谱详情
   ============================================================ */
function planAddedBannerHtml() {
  const p = ui.planAdded;
  if (!p) return '';
  const ctx = findDishContext(p.dishId);
  if (!ctx) return '';
  const rowNo = (ctx.week.rows || []).indexOf(ctx.row) + 1;
  const dishNo = (ctx.row.dishes || []).indexOf(ctx.dish) + 1;
  const pos = dishNo > 0 ? 'Dish ' + dishNo : '';
  const archived = isArchivedWeek(ctx.week);
  return '<div class="plan-added-banner">' +
    '<span>' + icon('check') + ' Added to "' + esc((archived ? 'archived period ' : '') + rangeLabel(ctx.week)) + '" · Group ' + rowNo + (pos ? ' · ' + pos : '') + '. Want it again? Tap "Add to week plan" once more.</span>' +
    '<button type="button" class="text-link" onclick="goPlanAdded()">View in plan' + icon('arrowRight') + '</button>' +
  '</div>';
}

function goPlanAdded() {
  const p = ui.planAdded;
  ui.planAdded = null;
  if (!p) return;
  const ctx = findDishContext(p.dishId);
  if (!ctx) {
    navigate('#/plan');
    return;
  }
  ui.pendingFocusWeekId = ctx.week.id;
  ui.pendingFocusDishId = ctx.dish.id;
  if (isArchivedWeek(ctx.week)) navigate('#/archive/' + ctx.week.id);
  else navigate('#/plan');
}

function addRecipeToCurrentWeek(recipeId) {
  const recipe = getRecipe(recipeId);
  if (!recipe) {
    showToast('This recipe no longer exists', { tone: 'error' });
    return;
  }
  const now = Date.now();
  const today = todayISO();
  const active = activeWeeks();
  let week = null;

  if (active.length) {
    week = active.find(function (w) { return w.start <= today && today <= w.end; }) || active[0];
  } else {
    const start = startOfWeekISO(today, 1);
    week = {
      id: uid('w'),
      start: start,
      end: addDaysISO(start, 6),
      rows: [],
      createdAt: now,
      updatedAt: now
    };
    state.weeks.push(week);
  }

  if (!Array.isArray(week.rows)) week.rows = [];
  // 优先补进还不满 2 道菜的组（保持原有“找空位”的习惯）；没有就新开一组
  let targetRow = null;
  for (let i = 0; i < week.rows.length && !targetRow; i++) {
    const row = week.rows[i];
    if (!Array.isArray(row.dishes)) row.dishes = [];
    if (row.dishes.length < 2) targetRow = row;
  }
  if (!targetRow) {
    targetRow = createEmptyRow();
    week.rows.push(targetRow);
  }

  const dish = { id: uid('d'), name: recipe.name, recipeId: recipe.id };
  targetRow.dishes.push(dish);
  week.updatedAt = now;
  saveData();

  const rowIndex = week.rows.indexOf(targetRow);
  const dishNo = targetRow.dishes.length;
  const pos = 'Dish ' + dishNo;
  const badge = weekBadgeInfo(week).text;
  const label = badge + ' ' + rangeLabel(week);
  ui.planAdded = { recipeId: recipe.id, weekId: week.id, dishId: dish.id };

  if (ui.route && ui.route.name === 'recipe-detail' && ui.route.id === recipe.id) {
    renderRoute({ keepScroll: true, animate: false });
  } else {
    ui.pendingFocusWeekId = week.id;
    ui.pendingFocusDishId = dish.id;
    navigate('#/plan');
  }

  showToast('Added to "' + label + '" · Group ' + (rowIndex + 1) + ' · ' + pos, {
    tone: 'success',
    actionLabel: 'View plan',
    onAction: function () {
      ui.planAdded = null;
      ui.pendingFocusWeekId = week.id;
      ui.pendingFocusDishId = dish.id;
      navigate('#/plan');
    }
  });
}

function viewRecipeDetail(id) {
  const r = getRecipe(id);
  if (!r) {
    return viewNotFound('Recipe not found', 'It may have been deleted, or the link is wrong.', '#/recipes', 'Back to Recipes');
  }
  const tone = recipeToneClass(r);
  const ings = r.ingredients || [];
  const steps = r.steps || [];
  const tips = r.tips || [];

  let html = '<div class="detail-wrap">';
  html += '<div class="detail-topbar">' +
    '<a class="back-link" href="#/recipes">' + icon('arrowLeft') + 'All recipes</a>' +
    '<div class="detail-actions">' +
      '<button type="button" class="btn btn-primary btn-sm" onclick="addRecipeToCurrentWeek(\'' + escAttr(r.id) + '\')">' + icon('calendarDays') + 'Add to week plan</button>' +
      '<a class="btn btn-secondary btn-sm" href="#/recipes/' + encodeURIComponent(r.id) + '/edit">' + icon('edit') + 'Edit</a>' +
      '<button type="button" class="icon-btn danger" onclick="deleteRecipe(\'' + escAttr(r.id) + '\')" title="Delete recipe" aria-label="Delete recipe">' + icon('trash') + '</button>' +
    '</div>' +
  '</div>';

  html += planAddedBannerHtml();

  const chips = [];
  if (r.time) chips.push('<span class="meta-chip">' + icon('clock') + esc(r.time) + '</span>');
  if (r.servings) chips.push('<span class="meta-chip">' + icon('users') + esc(r.servings) + '</span>');
  chips.push('<span class="meta-chip">' + icon('list') + ings.length + ' ingredients</span>');
  chips.push('<span class="meta-chip">' + icon('utensils') + steps.length + ' steps</span>');
  (r.tags || []).forEach(function (t) { chips.push('<span class="meta-chip tag">#' + esc(t) + '</span>'); });

  html += '<section class="recipe-hero ' + tone + '" aria-labelledby="recipeTitle">' +
    '<span class="recipe-hero-glyph" aria-hidden="true">' + esc(recipeGlyphChar(r.name)) + '</span>' +
    '<div class="recipe-hero-main">' +
      '<div class="eyebrow no-line">Recipe · Quick &amp; home-style</div>' +
      '<h1 class="recipe-hero-title" id="recipeTitle">' + esc(r.name) + '</h1>' +
      (r.description ? '<p class="recipe-hero-desc">' + esc(r.description) + '</p>' : '') +
      '<div class="meta-chips">' + chips.join('') + '</div>' +
    '</div>' +
  '</section>';

  html += '<div class="recipe-layout">';

  html += '<aside class="ingredients-panel" aria-label="Ingredients">' +
    '<div class="panel-head"><h2>Ingredients</h2><span class="panel-note">' + esc(r.servings || (ings.length + ' items')) + '</span></div>';
  if (ings.length) {
    html += '<ul class="ing-list">' + ings.map(function (ing) {
      return '<li><span class="ing-name">' + esc(ing.name) + '</span><span class="ing-amount">' + esc(ing.amount || '') + '</span></li>';
    }).join('') + '</ul>';
  } else {
    html += '<p class="ing-empty">No ingredients yet. Tap "Edit" at the top right to add them.</p>';
  }
  html += '</aside>';

  html += '<div class="recipe-main">';
  html += '<div class="section-head"><h2 class="section-title">Steps<small>' + steps.length + ' total</small></h2></div>';
  if (steps.length) {
    html += '<ol class="step-list">' + steps.map(function (s, i) {
      const subs = s.substeps || [];
      return '<li class="step-item">' +
        '<span class="step-num" aria-hidden="true">' + (i + 1) + '</span>' +
        '<div class="step-content">' +
          '<p>' + richTextToHtml(s.text || '') + '</p>' +
          (subs.length ? '<ul class="substeps">' + subs.map(function (x) { return '<li>' + richTextToHtml(x) + '</li>'; }).join('') + '</ul>' : '') +
        '</div>' +
      '</li>';
    }).join('') + '</ol>';
  } else {
    html += '<p class="ing-empty">No steps yet. Tap "Edit" at the top right to add them.</p>';
  }

  if (tips.length) {
    html += '<div class="tips-card">' +
      '<div class="tips-head">' + icon('tip') + 'Tips</div>' +
      '<ol>' + tips.map(function (t) { return '<li>' + esc(t).replace(/\n/g, '<br>') + '</li>'; }).join('') + '</ol>' +
    '</div>';
  }

  if (r.sourceText) {
    html += '<details class="source-box">' +
      '<summary>View imported source text</summary>' +
      '<pre>' + esc(r.sourceText) + '</pre>' +
    '</details>';
  }

  html += '</div></div></div>';
  return html;
}

async function deleteRecipe(recipeId) {
  const recipe = getRecipe(recipeId);
  if (!recipe) return;
  let used = 0;
  state.weeks.forEach(function (w) {
    (w.rows || []).forEach(function (row) {
      (row.dishes || []).forEach(function (d) { if (d && d.recipeId === recipeId) used++; });
    });
  });
  const ok = await confirmDialog({
    title: 'Delete "' + recipe.name + '"?',
    message: 'This recipe will be removed from the Recipe Library. This cannot be undone.' +
      (used ? ' It is used in ' + used + (used === 1 ? ' planned dish' : ' planned dishes') + '; those dishes keep their names but will no longer link to a recipe.' : ' No planned meals use it right now.'),
    confirmLabel: 'Delete recipe',
    danger: true
  });
  if (!ok) return;
  if (!getRecipe(recipeId)) return;

  state.weeks.forEach(function (w) {
    let changed = false;
    (w.rows || []).forEach(function (row) {
      (row.dishes || []).forEach(function (d) {
        if (d && d.recipeId === recipeId) {
          d.recipeId = null;
          changed = true;
        }
      });
    });
    if (changed) w.updatedAt = Date.now();
  });
  state.recipes = state.recipes.filter(function (x) { return x.id !== recipeId; });
  syncLinkedDishNames();
  if (ui.planAdded && ui.planAdded.recipeId === recipeId) ui.planAdded = null;
  if (ui.editor && ui.editor.id === recipeId) {
    ui.editor = null;
    ui.editorKey = '';
    ui.editorDirty = false;
  }
  saveData();
  navigate('#/recipes');
  showToast('Deleted recipe "' + recipe.name + '"' + (used ? '. Planned dishes kept as custom dishes.' : ''), { tone: 'info' });
}

/* ============================================================
   编辑器：状态初始化 / 脏状态
   ============================================================ */
function emptyEditorForm() {
  return {
    name: '',
    description: '',
    time: '',
    servings: '',
    tagsText: '',
    ingredients: [{ name: '', amount: '' }],
    steps: [{ text: '', substeps: '', openSub: false }],
    tips: []
  };
}

function buildNewEditor(preset, tab) {
  const p = preset && typeof preset === 'object' ? preset : null;
  const form = emptyEditorForm();
  if (p && p.name) form.name = String(p.name).trim().slice(0, 60);
  return {
    id: null,
    activeTab: tab === 'manual' ? 'manual' : 'paste',
    pasteText: '',
    pasteName: '',
    sourceText: '',
    form: form,
    link: p && p.link ? {
      weekId: p.link.weekId,
      rowId: p.link.rowId,
      dishId: p.link.dishId ? String(p.link.dishId) : ''
    } : null,
    baseline: '',
    lastParse: null,
    lastParseOk: false
  };
}

function buildEditEditor(recipe) {
  const ings = (recipe.ingredients || []).length
    ? recipe.ingredients.map(function (x) { return { name: x.name || '', amount: x.amount || '' }; })
    : [{ name: '', amount: '' }];
  const steps = (recipe.steps || []).length
    ? recipe.steps.map(function (s) {
        const subs = s.substeps || [];
        return { text: s.text || '', substeps: subs.join('\n'), openSub: subs.length > 0 };
      })
    : [{ text: '', substeps: '', openSub: false }];
  return {
    id: recipe.id,
    activeTab: 'manual',
    pasteText: recipe.sourceText || '',
    pasteName: '',
    sourceText: recipe.sourceText || '',
    form: {
      name: recipe.name || '',
      description: recipe.description || '',
      time: recipe.time || '',
      servings: recipe.servings || '',
      tagsText: (recipe.tags || []).join('、'),
      ingredients: ings,
      steps: steps,
      tips: (recipe.tips || []).slice()
    },
    link: null,
    baseline: '',
    lastParse: null,
    lastParseOk: false
  };
}

function editorSnapshot(e) {
  return JSON.stringify({
    pasteText: e.pasteText,
    pasteName: e.pasteName,
    sourceText: e.sourceText,
    form: e.form
  });
}

function ensureEditorForRoute(route) {
  const key = route.mode === 'edit' ? 'edit:' + route.id : 'new';
  if (ui.editorKey === key && ui.editor) return ui.editor;
  ui.editorKey = key;
  ui.editorDirty = false;
  ui.stepSelections = {};
  if (route.mode === 'edit') {
    const recipe = getRecipe(route.id);
    if (!recipe) { ui.editor = null; return null; }
    ui.editor = buildEditEditor(recipe);
  } else {
    const preset = ui.newRecipePreset || null;
    ui.newRecipePreset = null;
    const tab = ui.editorPreferredTab || 'paste';
    ui.editorPreferredTab = null;
    ui.editor = buildNewEditor(preset, tab);
  }
  ui.editor.baseline = editorSnapshot(ui.editor);
  return ui.editor;
}

function markEditorDirty() {
  const e = ui.editor;
  if (!e) return;
  ui.editorDirty = editorSnapshot(e) !== e.baseline;
  updateEditorDirtyUI();
}

function updateEditorDirtyUI() {
  const el = $('#editorUnsaved');
  if (el) el.hidden = !ui.editorDirty;
}

function clearEditorNameError() {
  const err = $('#nameError');
  const input = $('#recipeNameInput');
  if (err) { err.textContent = ''; err.classList.remove('show'); }
  if (input) { input.classList.remove('invalid'); input.removeAttribute('aria-invalid'); }
}

/* ---------- 粘贴识别预览 ---------- */
function parseEditorPaste() {
  const e = ui.editor;
  if (!e || !e.pasteText.trim()) return { empty: true, result: null };
  let result;
  try {
    if (!window.RecipeParser || typeof window.RecipeParser.parseRecipeText !== 'function') {
      result = { ok: false, error: 'The text parser failed to load. Please refresh the page and try again.' };
    } else {
      result = window.RecipeParser.parseRecipeText(e.pasteText, { name: e.pasteName.trim() });
    }
  } catch (err) {
    result = { ok: false, error: 'Parsing error: ' + (err && err.message ? err.message : 'Unknown error') };
  }
  return { empty: false, result: result };
}

function pastePreviewHtml() {
  const info = parseEditorPaste();
  if (info.empty) {
    return '<div class="preview-empty">' + icon('clipboard') +
      '<b>Live preview as you paste</b>' +
      '<span>Paste a whole recipe on the left and the detected dish name, ingredients, steps and tips will show up here right away.<br>Supports sectioned text with headings like "食材" and "做法步骤", Xiachufang-style "用料" / "步骤 N", and grouped steps such as "1. 备料" / "2. 过程" with indented substeps.</span>' +
    '</div>';
  }
  const res = info.result;
  if (!res || !res.ok) {
    return '<div class="preview-head"><span class="preview-format fail">' + icon('alert') + 'Not recognized</span></div>' +
      '<div class="preview-error">' + esc((res && res.error) || 'Could not parse this text') + '</div>' +
      '<div class="preview-warnings"><span>Sectioned recipes usually have headings like "食材", "做法步骤" and "小贴士". Numbered-step recipes usually have markers like "步骤 1". Grouped-step recipes have main steps like "1. 备料" and "2. 过程", with substeps indented below using Tab or spaces. You can also switch to "Manual", or tap "Fill in manually" at the bottom left.</span></div>';
  }

  const e = ui.editor;
  const warnings = res.warnings || [];
  let title;
  if (res.name) {
    title = '<h4 class="preview-title">' + esc(res.name) + '</h4>';
  } else if (e && e.form.name.trim()) {
    title = '<h4 class="preview-title missing">No dish name detected. Using the form name "' + esc(clipText(e.form.name.trim(), 18)) + '"</h4>';
  } else {
    title = '<h4 class="preview-title missing">No dish name detected. Please enter it above.</h4>';
  }

  const ings = res.ingredients || [];
  const steps = res.steps || [];
  const tips = res.tips || [];
  let html = '<div class="preview-head">' +
    '<span class="preview-format">' + icon('sparkles') + esc(res.formatLabel || 'Recognized') + '</span>' +
    '<span class="pill herb">Live preview</span>' +
  '</div>' + title;

  if (res.description) {
    html += '<p class="preview-desc">' + esc(res.description) + '</p>';
  }

  html += '<div class="preview-stats">' +
    '<span class="pill herb">' + ings.length + ' ingredients</span>' +
    '<span class="pill accent">' + steps.length + ' steps</span>' +
    (tips.length ? '<span class="pill gold">' + tips.length + ' tips</span>' : '') +
    (res.servings ? '<span class="pill">' + esc(res.servings) + '</span>' : '') +
  '</div>';

  if (ings.length) {
    html += '<div class="preview-section-label">Ingredients preview</div><ul class="preview-list">' +
      ings.slice(0, 4).map(function (ing, i) {
        return '<li><span class="n">' + pad2(i + 1) + '</span><span class="t"><b>' + esc(ing.name || '(Untitled)') + '</b>' + (ing.amount ? ' · ' + esc(clipText(ing.amount, 34)) : '') + '</span></li>';
      }).join('') +
      (ings.length > 4 ? '<li><span class="t preview-more">' + (ings.length - 4) + ' more ingredients. Apply to the form to see them all.</span></li>' : '') +
    '</ul>';
  }

  if (steps.length) {
    html += '<div class="preview-section-label">Steps preview</div><ul class="preview-list">' +
      steps.slice(0, 4).map(function (s, i) {
        const subs = s.substeps || [];
        const stepText = richTextToPlain(s.text || '') || '(This step has substeps only)';
        return '<li><span class="n">' + pad2(i + 1) + '</span><span class="t">' + esc(clipText(stepText, 46)) +
          (subs.length ? ' <span class="pill">' + subs.length + ' substeps</span>' : '') + '</span></li>';
      }).join('') +
      (steps.length > 4 ? '<li><span class="t preview-more">' + (steps.length - 4) + ' more steps. Apply to the form to keep editing.</span></li>' : '') +
    '</ul>';
  }

  if (warnings.length) {
    html += '<ul class="preview-warnings">' + warnings.map(function (w) { return '<li>· ' + esc(w) + '</li>'; }).join('') + '</ul>';
  }

  return html;
}

function updatePastePreviewUI() {
  const e = ui.editor;
  if (!e) return;
  const info = parseEditorPaste();
  e.lastParse = info.result;
  e.lastParseOk = !!(info.result && info.result.ok);
  const box = $('#pastePreview');
  if (box) box.innerHTML = pastePreviewHtml();
  const btn = $('#applyParseBtn');
  if (btn) btn.disabled = !e.lastParseOk;
}

function onPasteInput(value) {
  const e = ui.editor;
  if (!e) return;
  e.pasteText = String(value || '');
  markEditorDirty();
  updatePastePreviewUI();
}

function onPasteNameInput(value) {
  const e = ui.editor;
  if (!e) return;
  e.pasteName = String(value || '');
  markEditorDirty();
  updatePastePreviewUI();
}

function fillPasteSample(key) {
  const sample = PASTE_SAMPLES[key];
  const e = ui.editor;
  if (!sample || !e) return;
  e.pasteText = sample.text;
  const ta = $('#pasteTextInput');
  if (ta) ta.value = sample.text;
  markEditorDirty();
  updatePastePreviewUI();
}

function setEditorTab(tab) {
  const e = ui.editor;
  if (!e) return;
  const next = tab === 'paste' ? 'paste' : 'manual';
  if (e.activeTab === next) return;
  e.activeTab = next;
  renderRoute({ keepScroll: true, animate: false });
}

function applyParsedToForm() {
  const e = ui.editor;
  if (!e) return;
  const info = parseEditorPaste();
  if (info.empty) {
    showToast('Paste recipe text first', { tone: 'error' });
    return;
  }
  const res = info.result;
  if (!res || !res.ok) {
    updatePastePreviewUI();
    showToast((res && res.error) || 'No ingredients or steps detected', { tone: 'error' });
    return;
  }

  const f = e.form;
  f.name = res.name || f.name || '';
  f.description = res.description || '';
  f.servings = res.servings || '';
  f.ingredients = (res.ingredients || []).length
    ? res.ingredients.map(function (x) { return { name: x.name || '', amount: x.amount || '' }; })
    : [{ name: '', amount: '' }];
  f.steps = (res.steps || []).length
    ? res.steps.map(function (s) {
        const subs = s.substeps || [];
        return { text: s.text || '', substeps: subs.join('\n'), openSub: subs.length > 0 };
      })
    : [{ text: '', substeps: '', openSub: false }];
  f.tips = (res.tips || []).slice();
  e.sourceText = e.pasteText;
  e.activeTab = 'manual';
  markEditorDirty();
  renderRoute({ keepScroll: true, animate: false });

  const hint = res.name ? '' : '; no dish name detected, please add one';
  showToast('Parsed as "' + (res.formatLabel || 'Recipe') + '": ' + res.ingredients.length + ' ingredients, ' + res.steps.length + ' steps' + hint, { tone: 'success' });
  try { window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); } catch (err) { window.scrollTo(0, 0); }
  if (!f.name.trim()) {
    const ni = $('#recipeNameInput');
    if (ni) setTimeout(function () { try { ni.focus({ preventScroll: true }); } catch (err) { ni.focus(); } }, 80);
  }
}

/* ---------- 手动填写：食材 / 步骤 / 小贴士 ---------- */
function onManualField(field, value) {
  const e = ui.editor;
  if (!e) return;
  if (!(field in e.form)) return;
  e.form[field] = String(value || '');
  if (field === 'name') clearEditorNameError();
  markEditorDirty();
}

function ingredientRowsHtml(e) {
  const list = e.form.ingredients;
  if (!list.length) return '<div class="edit-empty">No ingredients yet. Tap "Add ingredient" at the top right.</div>';
  return list.map(function (ing, i) {
    return '<div class="ing-edit-row">' +
      '<input type="text" class="form-input" placeholder="Ingredient, e.g. 鸡蛋" autocomplete="off" value="' + escAttr(ing.name) + '" oninput="onIngredientInput(' + i + ',\'name\',this.value)" aria-label="Ingredient ' + (i + 1) + ' name">' +
      '<input type="text" class="form-input ing-amount-input" placeholder="Amount, e.g. 3 个 / 适量" autocomplete="off" value="' + escAttr(ing.amount) + '" oninput="onIngredientInput(' + i + ',\'amount\',this.value)" aria-label="Ingredient ' + (i + 1) + ' amount">' +
      '<button type="button" class="edit-remove" onclick="removeIngredientRow(' + i + ')" aria-label="Delete ingredient ' + (i + 1) + '" title="Delete this row">' + icon('x') + '</button>' +
    '</div>';
  }).join('');
}

function refreshIngredientEditor() {
  const e = ui.editor;
  if (!e) return;
  const wrap = $('#ingredientEditList');
  const count = $('#ingredientCount');
  if (wrap) wrap.innerHTML = ingredientRowsHtml(e);
  if (count) count.textContent = e.form.ingredients.length + ' total';
}

function onIngredientInput(index, field, value) {
  const e = ui.editor;
  if (!e || !e.form.ingredients[index]) return;
  e.form.ingredients[index][field] = String(value || '');
  markEditorDirty();
}

function addIngredientRow() {
  const e = ui.editor;
  if (!e) return;
  e.form.ingredients.push({ name: '', amount: '' });
  markEditorDirty();
  refreshIngredientEditor();
  const rows = $$('#ingredientEditList .ing-edit-row');
  const last = rows[rows.length - 1];
  if (last) {
    try { last.scrollIntoView({ block: 'nearest' }); } catch (err) { /* ignore */ }
    const input = last.querySelector('input');
    if (input) { try { input.focus({ preventScroll: true }); } catch (err2) { input.focus(); } }
  }
}

async function removeIngredientRow(index) {
  const e = ui.editor;
  const ing = e && e.form.ingredients[index];
  if (!ing) return;
  const name = String(ing.name || '').trim();
  const ok = await confirmDialog({
    title: name ? 'Delete "' + name + '"?' : 'Delete this ingredient?',
    message: 'It will be removed from the ingredient list. Save the recipe to keep this change.',
    confirmLabel: 'Delete ingredient',
    danger: true
  });
  if (!ok) return;
  const cur = ui.editor;
  if (!cur || !cur.form.ingredients[index] || cur.form.ingredients[index] !== ing) return;
  cur.form.ingredients.splice(index, 1);
  markEditorDirty();
  refreshIngredientEditor();
}

function countSubsteps(text) {
  return String(text || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean).length;
}

function updateSubstepToggle(index) {
  const e = ui.editor;
  if (!e || !e.form.steps[index]) return;
  const s = e.form.steps[index];
  const btn = $('#substepToggle' + index);
  if (btn) {
    btn.setAttribute('aria-expanded', s.openSub ? 'true' : 'false');
    const span = btn.querySelector('span');
    if (span) span.textContent = (s.openSub ? 'Hide' : 'Show') + ' substeps (' + countSubsteps(s.substeps) + ')';
  }
}

function stepCardEl(index) {
  return document.querySelector('.step-edit-card[data-step-idx="' + index + '"]');
}

function setStepActiveField(index, field) {
  const card = stepCardEl(index);
  if (!card) return;
  card.dataset.activeField = field === 'substeps' ? 'substeps' : 'text';
  card.dataset.touched = '1';
}

function rememberStepSelection(index, field, ta) {
  if (!ta || !ui.stepSelections) return;
  ui.stepSelections[index + ':' + field] = { value: ta.value, start: ta.selectionStart, end: ta.selectionEnd };
}

function getStepTarget(index) {
  const card = stepCardEl(index);
  if (!card) return null;
  const wanted = card.dataset.activeField === 'substeps' ? 'substeps' : 'text';
  let ta = card.querySelector('textarea[data-step-field="' + wanted + '"]');
  if (!ta) ta = card.querySelector('textarea[data-step-field="text"]');
  if (!ta) return null;
  const field = ta.dataset.stepField === 'substeps' ? 'substeps' : 'text';
  return { card: card, field: field, ta: ta, touched: card.dataset.touched === '1' };
}

function getStepSelection(index, field, ta, touched) {
  if (!touched) return { start: ta.value.length, end: ta.value.length };
  if (document.activeElement === ta) return { start: ta.selectionStart, end: ta.selectionEnd };
  const saved = ui.stepSelections && ui.stepSelections[index + ':' + field];
  if (saved && saved.value === ta.value) return { start: saved.start, end: saved.end };
  return { start: ta.selectionStart, end: ta.selectionEnd };
}

function applyStepFormat(index, kind) {
  const e = ui.editor;
  if (!e || !e.form.steps[index]) return;
  const target = getStepTarget(index);
  if (!target) return;
  const ta = target.ta;
  const field = target.field;
  const raw = ta.value;
  const sel = getStepSelection(index, field, ta, target.touched);
  const res = kind === 'bold'
    ? richToggleBold(raw, sel.start, sel.end)
    : richFormatHighlight(raw, sel.start, sel.end, getHighlightColor(), true);
  if (res.changed) {
    ta.value = res.text;
    e.form.steps[index][field] = res.text;
    markEditorDirty();
    if (field === 'substeps') updateSubstepToggle(index);
  }
  try { ta.focus({ preventScroll: true }); } catch (err) { ta.focus(); }
  try { ta.setSelectionRange(res.start, res.end); } catch (err2) { /* ignore */ }
  rememberStepSelection(index, field, ta);
}

function onStepHighlightColor(index, value) {
  const color = setHighlightColor(value);
  syncHighlightColorUI();
  const e = ui.editor;
  if (!e || !e.form.steps[index]) return;
  const target = getStepTarget(index);
  if (!target || !target.touched) return;
  const ta = target.ta;
  const field = target.field;
  const sel = getStepSelection(index, field, ta, true);
  if (sel.start === sel.end) return;
  const res = richFormatHighlight(ta.value, sel.start, sel.end, color, false);
  if (!res.changed) return;
  ta.value = res.text;
  e.form.steps[index][field] = res.text;
  markEditorDirty();
  if (field === 'substeps') updateSubstepToggle(index);
  try { ta.setSelectionRange(res.start, res.end); } catch (err) { /* ignore */ }
  rememberStepSelection(index, field, ta);
}

function onStepTextareaKeydown(e, index, field) {
  if (e.isComposing || e.keyCode === 229) return;
  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey || e.shiftKey) return;
  if (e.key === 'b' || e.key === 'B') {
    e.preventDefault();
    setStepActiveField(index, field);
    applyStepFormat(index, 'bold');
  }
}

function stepCardsHtml(e) {
  const list = e.form.steps;
  if (!list.length) return '<div class="edit-empty">No steps yet. Tap "Add step" at the top right.</div>';
  const hlColor = getHighlightColor();
  return list.map(function (s, i) {
    const n = countSubsteps(s.substeps);
    return '<div class="step-edit-card" data-step-idx="' + i + '" data-active-field="text">' +
      '<div class="step-edit-side">' +
        '<button type="button" class="step-drag-handle" data-drag-step="1"' +
          ' aria-label="Step ' + (i + 1) + '. Drag or use the up and down arrow keys to reorder"' +
          ' title="Drag to reorder · focus and press ↑ ↓ to move">' + icon('grip') + '</button>' +
        '<div class="step-edit-no" aria-hidden="true">' + (i + 1) + '</div>' +
      '</div>' +
      '<div class="step-edit-main">' +
        '<div class="step-fmt-bar" role="toolbar" aria-label="Step ' + (i + 1) + ' text formatting" title="Select text first, then tap a format; with no selection, format marks are inserted into the current field">' +
          '<button type="button" class="fmt-btn" title="Bold selected text (Ctrl+B); inserts bold marks when nothing is selected" onmousedown="event.preventDefault()" onclick="applyStepFormat(' + i + ',\'bold\')"><span class="fmt-b-mark" aria-hidden="true">B</span>Bold</button>' +
          '<button type="button" class="fmt-btn" title="Highlight selected text with the current color; inserts highlight marks when nothing is selected" onmousedown="event.preventDefault()" onclick="applyStepFormat(' + i + ',\'highlight\')"><span class="fmt-hl-dot" aria-hidden="true" style="background:' + escAttr(hlColor) + '"></span>Highlight</button>' +
          '<label class="fmt-color" title="Custom highlight color (changing it with text selected applies right away)"><input type="color" class="fmt-color-input" value="' + escAttr(hlColor) + '" aria-label="Custom highlight color" onchange="onStepHighlightColor(' + i + ',this.value)" oninput="onStepHighlightColor(' + i + ',this.value)"><span>Color</span></label>' +
        '</div>' +
        '<textarea class="form-textarea" rows="2" data-step-field="text" placeholder="Describe this step…" aria-label="Step ' + (i + 1) + '" onfocus="setStepActiveField(' + i + ',\'text\')" onblur="rememberStepSelection(' + i + ',\'text\',this)" onselect="rememberStepSelection(' + i + ',\'text\',this)" onkeyup="rememberStepSelection(' + i + ',\'text\',this)" onmouseup="rememberStepSelection(' + i + ',\'text\',this)" onkeydown="onStepTextareaKeydown(event,' + i + ',\'text\')" oninput="onStepInput(' + i + ',\'text\',this.value,this)">' + esc(s.text) + '</textarea>' +
        '<div class="step-edit-tools">' +
          '<button type="button" class="substep-toggle" id="substepToggle' + i + '" aria-expanded="' + (s.openSub ? 'true' : 'false') + '" onclick="toggleSubsteps(' + i + ')">' +
            icon('chevronDown') + '<span>' + (s.openSub ? 'Hide' : 'Show') + ' substeps (' + n + ')</span>' +
          '</button>' +
          '<button type="button" class="edit-remove" onclick="removeStepRow(' + i + ')" aria-label="Delete step ' + (i + 1) + '" title="Delete this step">' + icon('trash') + '</button>' +
        '</div>' +
        '<div class="substep-box' + (s.openSub ? ' open' : '') + '" id="substepBox' + i + '">' +
          '<label for="substepInput' + i + '">Substeps / alternative method (one per line; bold and highlight work here too)</label>' +
          '<textarea class="form-textarea" id="substepInput' + i + '" rows="2" data-step-field="substeps" placeholder="One substep per line, e.g. two ways to stir-fry…" onfocus="setStepActiveField(' + i + ',\'substeps\')" onblur="rememberStepSelection(' + i + ',\'substeps\',this)" onselect="rememberStepSelection(' + i + ',\'substeps\',this)" onkeyup="rememberStepSelection(' + i + ',\'substeps\',this)" onmouseup="rememberStepSelection(' + i + ',\'substeps\',this)" onkeydown="onStepTextareaKeydown(event,' + i + ',\'substeps\')" oninput="onStepInput(' + i + ',\'substeps\',this.value,this)">' + esc(s.substeps) + '</textarea>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function refreshStepEditor() {
  const e = ui.editor;
  if (!e) return;
  ui.stepSelections = {};
  const wrap = $('#stepEditList');
  const count = $('#stepCount');
  if (wrap) wrap.innerHTML = stepCardsHtml(e);
  if (count) count.textContent = e.form.steps.length + ' total';
}

function onStepInput(index, field, value, ta) {
  const e = ui.editor;
  if (!e || !e.form.steps[index]) return;
  e.form.steps[index][field] = String(value || '');
  if (field === 'substeps') updateSubstepToggle(index);
  if (ta) rememberStepSelection(index, field, ta);
  markEditorDirty();
}

function toggleSubsteps(index) {
  const e = ui.editor;
  if (!e || !e.form.steps[index]) return;
  const s = e.form.steps[index];
  s.openSub = !s.openSub;
  const box = $('#substepBox' + index);
  if (box) box.classList.toggle('open', s.openSub);
  if (!s.openSub) {
    const card = stepCardEl(index);
    if (card && card.dataset.activeField === 'substeps') card.dataset.activeField = 'text';
  }
  updateSubstepToggle(index);
}

function addStepRow() {
  const e = ui.editor;
  if (!e) return;
  e.form.steps.push({ text: '', substeps: '', openSub: false });
  markEditorDirty();
  refreshStepEditor();
  const cards = $$('#stepEditList .step-edit-card');
  const last = cards[cards.length - 1];
  if (last) {
    try { last.scrollIntoView({ block: 'nearest' }); } catch (err) { /* ignore */ }
    const ta = last.querySelector('textarea');
    if (ta) { try { ta.focus({ preventScroll: true }); } catch (err2) { ta.focus(); } }
  }
}

async function removeStepRow(index) {
  const e = ui.editor;
  const step = e && e.form.steps[index];
  if (!step) return;
  const subCount = countSubsteps(step.substeps);
  const hasText = !!(String(step.text || '').trim() || subCount);
  const ok = await confirmDialog({
    title: 'Delete Step ' + (index + 1) + '?',
    message: hasText
      ? 'This step' + (subCount ? ' and its ' + subCount + (subCount === 1 ? ' substep' : ' substeps') : '') + ' will be removed from the recipe form. Save the recipe to keep this change.'
      : 'This empty step will be removed from the recipe form.',
    confirmLabel: 'Delete step',
    danger: true
  });
  if (!ok) return;
  const cur = ui.editor;
  if (!cur || !cur.form.steps[index] || cur.form.steps[index] !== step) return;
  cur.form.steps.splice(index, 1);
  markEditorDirty();
  refreshStepEditor();
}

/* ---------- 做法步骤：拖拽排序 + 键盘方向键换位 ---------- */
let stepDragState = null;

function initRecipeEditorInteractions() {
  document.addEventListener('pointerdown', onStepPointerDown);
  window.addEventListener('pointermove', onStepPointerMove, { passive: false });
  window.addEventListener('pointerup', onStepPointerUp);
  window.addEventListener('pointercancel', onStepPointerCancel);
  document.addEventListener('keydown', onStepReorderKeydown);
}

function onStepPointerDown(ev) {
  if (stepDragState) return;
  if (ev.pointerType === 'mouse' && ev.button !== 0) return;
  const target = ev.target;
  if (!target || !target.closest) return;
  const handle = target.closest('.step-drag-handle[data-drag-step]');
  if (!handle) return;
  const card = handle.closest('.step-edit-card');
  const list = card ? card.closest('#stepEditList') : null;
  if (!card || !list || !ui.editor) return;
  const from = Number(card.dataset.stepIdx);
  if (!(from >= 0)) return;
  try { handle.setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
  stepDragState = {
    pointerId: ev.pointerId,
    startX: ev.clientX,
    startY: ev.clientY,
    pointerX: ev.clientX,
    pointerY: ev.clientY,
    active: false,
    from: from,
    sourceEl: card,
    listEl: list,
    ghost: null,
    drop: null,
    dropEl: null,
    dropCls: '',
    offsetX: 0,
    offsetY: 0,
    scrollRaf: 0
  };
}

function startStepDrag(st) {
  const rect = st.sourceEl.getBoundingClientRect();
  st.offsetX = Math.max(0, Math.min(rect.width, st.startX - rect.left));
  st.offsetY = Math.max(0, Math.min(rect.height, st.startY - rect.top));
  st.active = true;

  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.style.width = rect.width + 'px';

  const badge = document.createElement('span');
  badge.className = 'ghost-badge';
  badge.textContent = 'Move step';

  const clone = st.sourceEl.cloneNode(true);
  clone.removeAttribute('data-step-idx');
  clone.removeAttribute('id');
  clone.setAttribute('aria-hidden', 'true');
  clone.setAttribute('inert', '');
  Array.prototype.forEach.call(clone.querySelectorAll('[id]'), function (el) {
    el.removeAttribute('id');
  });
  // 文本框当前输入的内容不一定在克隆节点里，手动同步一下让拖拽替身显示一致
  const srcAreas = st.sourceEl.querySelectorAll('textarea');
  const cloneAreas = clone.querySelectorAll('textarea');
  for (let i = 0; i < srcAreas.length && i < cloneAreas.length; i++) {
    cloneAreas[i].value = srcAreas[i].value;
  }
  const srcColors = st.sourceEl.querySelectorAll('input[type="color"]');
  const cloneColors = clone.querySelectorAll('input[type="color"]');
  for (let j = 0; j < srcColors.length && j < cloneColors.length; j++) {
    cloneColors[j].value = srcColors[j].value;
  }
  clone.classList.remove('dragging', 'drop-before', 'drop-after');
  ghost.appendChild(clone);
  ghost.appendChild(badge);
  document.body.appendChild(ghost);
  st.ghost = ghost;

  st.sourceEl.classList.add('dragging');
  document.body.classList.add('is-dragging');
  positionStepGhost(st);
  if (navigator.vibrate) { try { navigator.vibrate(10); } catch (err) { /* ignore */ } }
  st.scrollRaf = requestAnimationFrame(stepDragScrollTick);
}

function positionStepGhost(st) {
  if (!st.ghost) return;
  const x = st.pointerX - st.offsetX;
  const y = st.pointerY - st.offsetY;
  st.ghost.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
}

function clearStepDropTarget(st) {
  if (st.dropEl) {
    st.dropEl.classList.remove(st.dropCls);
    st.dropEl = null;
    st.dropCls = '';
  }
  st.drop = null;
}

function updateStepDropTarget(st) {
  clearStepDropTarget(st);
  const list = st.listEl;
  if (!list || !list.isConnected) return;
  const listRect = list.getBoundingClientRect();
  if (st.pointerX < listRect.left - 24 || st.pointerX > listRect.right + 24) return;
  if (st.pointerY < listRect.top - 16 || st.pointerY > listRect.bottom + 16) return;

  const cards = $$('.step-edit-card', list).filter(function (card) { return card !== st.sourceEl; });
  if (!cards.length) return;

  let targetEl = null;
  let position = 'after';
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const rect = card.getBoundingClientRect();
    if (st.pointerY < rect.top + rect.height / 2) {
      targetEl = card;
      position = 'before';
      break;
    }
    targetEl = card;
    position = 'after';
  }
  if (!targetEl) return;
  const targetIdx = Number(targetEl.dataset.stepIdx);
  if (!(targetIdx >= 0)) return;

  // 落在自己原来的位置附近时不显示插入线（也没有可移动的结果）
  const targetAfter = targetIdx > st.from ? targetIdx - 1 : targetIdx;
  const insertAt = position === 'after' ? targetAfter + 1 : targetAfter;
  if (insertAt === st.from) return;

  const cls = position === 'after' ? 'drop-after' : 'drop-before';
  targetEl.classList.add(cls);
  st.dropEl = targetEl;
  st.dropCls = cls;
  st.drop = { targetIdx: targetIdx, position: position };
}

function stepDragScrollTick() {
  const st = stepDragState;
  if (!st || !st.active) return;
  const y = st.pointerY;
  const vh = window.innerHeight || document.documentElement.clientHeight || 0;
  const edge = 72;
  let dy = 0;
  if (y < edge) dy = -Math.ceil((edge - y) / 5);
  else if (y > vh - edge) dy = Math.ceil((y - (vh - edge)) / 5);
  if (dy) {
    dy = Math.max(-18, Math.min(18, dy));
    window.scrollBy(0, dy);
    updateStepDropTarget(st);
  }
  st.scrollRaf = requestAnimationFrame(stepDragScrollTick);
}

function onStepPointerMove(ev) {
  const st = stepDragState;
  if (!st || ev.pointerId !== st.pointerId) return;
  if (!st.active) {
    const dx = ev.clientX - st.startX;
    const dy = ev.clientY - st.startY;
    if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
    startStepDrag(st);
  }
  if (!st.active) return;
  if (ev.cancelable) ev.preventDefault();
  st.pointerX = ev.clientX;
  st.pointerY = ev.clientY;
  positionStepGhost(st);
  updateStepDropTarget(st);
}

function endStepDrag(st) {
  if (!st) return null;
  const drop = st.drop;
  if (st.scrollRaf) {
    try { cancelAnimationFrame(st.scrollRaf); } catch (err) { /* ignore */ }
    st.scrollRaf = 0;
  }
  if (st.ghost && st.ghost.parentNode) st.ghost.parentNode.removeChild(st.ghost);
  clearStepDropTarget(st);
  if (st.sourceEl) st.sourceEl.classList.remove('dragging');
  document.body.classList.remove('is-dragging');
  stepDragState = null;
  return drop;
}

function onStepPointerUp(ev) {
  const st = stepDragState;
  if (!st || ev.pointerId !== st.pointerId) return;
  if (!st.active) {
    stepDragState = null;
    return;
  }
  st.pointerX = ev.clientX;
  st.pointerY = ev.clientY;
  updateStepDropTarget(st);
  const from = st.from;
  const drop = endStepDrag(st);
  if (drop) performStepDrop(from, drop);
}

function onStepPointerCancel(ev) {
  const st = stepDragState;
  if (!st || ev.pointerId !== st.pointerId) return;
  if (st.active) endStepDrag(st);
  else stepDragState = null;
}

function cancelStepDrag() {
  if (stepDragState) {
    if (stepDragState.active) endStepDrag(stepDragState);
    else stepDragState = null;
  }
  $$('.step-edit-card.dragging').forEach(function (el) { el.classList.remove('dragging'); });
  $$('.step-edit-card.drop-before, .step-edit-card.drop-after').forEach(function (el) {
    el.classList.remove('drop-before', 'drop-after');
  });
}

function performStepDrop(from, drop) {
  const e = ui.editor;
  if (!e || !Array.isArray(e.form.steps)) return;
  const list = e.form.steps;
  if (!(from >= 0 && from < list.length)) return;
  if (!drop || !(drop.targetIdx >= 0 && drop.targetIdx < list.length)) return;
  const targetAfter = drop.targetIdx > from ? drop.targetIdx - 1 : drop.targetIdx;
  const insertAt = drop.position === 'after' ? targetAfter + 1 : targetAfter;
  if (insertAt === from) return;
  const moved = list.splice(from, 1)[0];
  list.splice(insertAt, 0, moved);
  markEditorDirty();
  refreshStepEditor();
  focusStepHandle(insertAt);
}

function focusStepHandle(index) {
  const card = stepCardEl(index);
  if (!card) return;
  const handle = $('.step-drag-handle', card);
  if (handle) {
    try { handle.focus({ preventScroll: true }); } catch (err) { handle.focus(); }
  }
}

function onStepReorderKeydown(ev) {
  if (ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  if (stepDragState && stepDragState.active) return;
  const t = ev.target;
  if (!t || !t.closest) return;
  const handle = t.closest('.step-drag-handle[data-drag-step]');
  if (!handle || (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown')) return;
  const card = handle.closest('.step-edit-card');
  const e = ui.editor;
  if (!card || !e || !Array.isArray(e.form.steps)) return;
  ev.preventDefault();
  moveStepByKey(Number(card.dataset.stepIdx), ev.key === 'ArrowUp' ? -1 : 1);
}

function moveStepByKey(index, delta) {
  const e = ui.editor;
  if (!e || !Array.isArray(e.form.steps)) return;
  const list = e.form.steps;
  const from = Number(index);
  if (!(from >= 0 && from < list.length)) return;
  const to = from + delta;
  if (to < 0) { showToast('Already the first step, cannot move up', { tone: 'info', duration: 1600 }); return; }
  if (to >= list.length) { showToast('Already the last step, cannot move down', { tone: 'info', duration: 1600 }); return; }
  const moved = list.splice(from, 1)[0];
  list.splice(to, 0, moved);
  markEditorDirty();
  refreshStepEditor();
  focusStepHandle(to);
}

function tipRowsHtml(e) {
  const list = e.form.tips;
  if (!list.length) return '<div class="edit-empty">No tips yet. Tap "Add tip" at the top right.</div>';
  return list.map(function (tip, i) {
    return '<div class="tip-edit-row">' +
      '<textarea class="form-textarea" rows="2" placeholder="A tip, e.g. 鸡蛋刚凝固就盛出，回锅后不会变老…" aria-label="Tip ' + (i + 1) + '" oninput="onTipInput(' + i + ',this.value)">' + esc(tip) + '</textarea>' +
      '<button type="button" class="edit-remove" onclick="removeTipRow(' + i + ')" aria-label="Delete tip ' + (i + 1) + '" title="Delete this tip">' + icon('x') + '</button>' +
    '</div>';
  }).join('');
}

function refreshTipEditor() {
  const e = ui.editor;
  if (!e) return;
  const wrap = $('#tipEditList');
  const count = $('#tipCount');
  if (wrap) wrap.innerHTML = tipRowsHtml(e);
  if (count) count.textContent = e.form.tips.length + ' total';
}

function onTipInput(index, value) {
  const e = ui.editor;
  if (!e || typeof e.form.tips[index] === 'undefined') return;
  e.form.tips[index] = String(value || '');
  markEditorDirty();
}

function addTipRow() {
  const e = ui.editor;
  if (!e) return;
  e.form.tips.push('');
  markEditorDirty();
  refreshTipEditor();
  const rows = $$('#tipEditList .tip-edit-row');
  const last = rows[rows.length - 1];
  if (last) {
    try { last.scrollIntoView({ block: 'nearest' }); } catch (err) { /* ignore */ }
    const ta = last.querySelector('textarea');
    if (ta) { try { ta.focus({ preventScroll: true }); } catch (err2) { ta.focus(); } }
  }
}

async function removeTipRow(index) {
  const e = ui.editor;
  if (!e || typeof e.form.tips[index] === 'undefined') return;
  const tip = e.form.tips[index];
  const hasText = !!String(tip || '').trim();
  const ok = await confirmDialog({
    title: 'Delete this tip?',
    message: hasText
      ? 'It will be removed from the tips list. Save the recipe to keep this change.'
      : 'This empty tip will be removed from the tips list.',
    confirmLabel: 'Delete tip',
    danger: true
  });
  if (!ok) return;
  const cur = ui.editor;
  if (!cur || typeof cur.form.tips[index] === 'undefined' || cur.form.tips[index] !== tip) return;
  cur.form.tips.splice(index, 1);
  markEditorDirty();
  refreshTipEditor();
}

/* ---------- 编辑器渲染 ---------- */
function manualPanelHtml(e, isNew, backHref) {
  const f = e.form;
  const html = '<div class="editor-panel" role="tabpanel" aria-label="Manual">' +
    '<div class="form-grid">' +
      '<div class="field span-2">' +
        '<label for="recipeNameInput">Dish name <span class="opt">Required</span></label>' +
        '<input type="text" class="form-input" id="recipeNameInput" maxlength="60" autocomplete="off" placeholder="e.g. 番茄炒蛋" value="' + escAttr(f.name) + '" oninput="onManualField(\'name\', this.value)" aria-describedby="nameError">' +
        '<p class="field-error" id="nameError" role="alert"></p>' +
      '</div>' +
      '<div class="field span-2">' +
        '<label for="recipeDescInput">Short description <span class="opt">Optional</span></label>' +
        '<textarea class="form-textarea" id="recipeDescInput" rows="2" placeholder="Texture, when to serve it, or why the family loves it…" oninput="onManualField(\'description\', this.value)">' + esc(f.description) + '</textarea>' +
      '</div>' +
      '<div class="field">' +
        '<label for="recipeTimeInput">Time <span class="opt">Optional</span></label>' +
        '<input type="text" class="form-input" id="recipeTimeInput" maxlength="30" autocomplete="off" placeholder="e.g. 15 分钟" value="' + escAttr(f.time) + '" oninput="onManualField(\'time\', this.value)">' +
      '</div>' +
      '<div class="field">' +
        '<label for="recipeServingsInput">Servings <span class="opt">Optional</span></label>' +
        '<input type="text" class="form-input" id="recipeServingsInput" maxlength="30" autocomplete="off" placeholder="e.g. 2 人份" value="' + escAttr(f.servings) + '" oninput="onManualField(\'servings\', this.value)">' +
      '</div>' +
      '<div class="field span-2">' +
        '<label for="recipeTagsInput">Tags <span class="opt">Optional, separate with commas or spaces</span></label>' +
        '<input type="text" class="form-input" id="recipeTagsInput" autocomplete="off" placeholder="e.g. 下饭、快手、家常" value="' + escAttr(f.tagsText) + '" oninput="onManualField(\'tagsText\', this.value)">' +
      '</div>' +
    '</div>' +

    '<div class="form-block">' +
      '<div class="form-block-head">' +
        '<h2 class="form-block-title">Ingredients <small id="ingredientCount">' + f.ingredients.length + ' total</small></h2>' +
        '<button type="button" class="form-add-btn" onclick="addIngredientRow()">' + icon('plus') + 'Add ingredient</button>' +
      '</div>' +
      '<div class="edit-list" id="ingredientEditList">' + ingredientRowsHtml(e) + '</div>' +
    '</div>' +

    '<div class="form-block">' +
      '<div class="form-block-head">' +
        '<h2 class="form-block-title">Steps <small id="stepCount">' + f.steps.length + ' total</small></h2>' +
        '<button type="button" class="form-add-btn" onclick="addStepRow()">' + icon('plus') + 'Add step</button>' +
      '</div>' +
      '<div class="edit-list" id="stepEditList">' + stepCardsHtml(e) + '</div>' +
    '</div>' +

    '<div class="form-block">' +
      '<div class="form-block-head">' +
        '<h2 class="form-block-title">Tips <small id="tipCount">' + f.tips.length + ' total</small></h2>' +
        '<button type="button" class="form-add-btn" onclick="addTipRow()">' + icon('plus') + 'Add tip</button>' +
      '</div>' +
      '<div class="edit-list" id="tipEditList">' + tipRowsHtml(e) + '</div>' +
    '</div>' +

    '<div class="editor-actions">' +
      '<span class="editor-unsaved" id="editorUnsaved"' + (ui.editorDirty ? '' : ' hidden') + '><span class="dot"></span><span>Unsaved changes</span></span>' +
      '<div class="right">' +
        '<a class="btn btn-ghost" href="' + backHref + '">Cancel</a>' +
        '<button type="button" class="btn btn-primary" id="editorSaveBtn" onclick="saveEditor()">' + icon('check') + (isNew ? 'Save recipe' : 'Save changes') + '</button>' +
      '</div>' +
    '</div>' +
  '</div>';
  return html;
}

function pastePanelHtml(e) {
  const info = parseEditorPaste();
  const canApply = !!(info.result && info.result.ok);
  return '<div class="editor-panel" role="tabpanel" aria-label="Paste & parse">' +
    '<div class="paste-grid">' +
      '<div class="paste-left">' +
        '<label class="field-label" for="pasteTextInput">Paste recipe text <span class="opt">Supports sectioned, Xiachufang numbered-step and grouped-step formats</span></label>' +
        '<textarea class="paste-textarea" id="pasteTextInput" spellcheck="false" placeholder="Paste a whole recipe from Xiachufang, WeChat or Notes here…&#10;&#10;Example:&#10;食材（约 2 人份）&#10;• 苦瓜 1 根&#10;• 鸡蛋 3 个&#10;&#10;做法步骤&#10;1. 处理苦瓜…" oninput="onPasteInput(this.value)">' + esc(e.pasteText) + '</textarea>' +
        '<div class="field">' +
          '<label for="pasteNameInput">Dish name <span class="opt">Optional, overrides the name detected in the text</span></label>' +
          '<input type="text" class="paste-name" id="pasteNameInput" maxlength="60" autocomplete="off" placeholder="Enter the dish name if none is detected" value="' + escAttr(e.pasteName) + '" oninput="onPasteNameInput(this.value)">' +
        '</div>' +
        '<div class="paste-tools">' +
          '<span class="label">Not sure what to paste? Try</span>' +
          '<button type="button" class="sample-chip" onclick="fillPasteSample(\'A\')">' + esc(PASTE_SAMPLES.A.label) + '</button>' +
          '<button type="button" class="sample-chip" onclick="fillPasteSample(\'B\')">' + esc(PASTE_SAMPLES.B.label) + '</button>' +
          '<button type="button" class="sample-chip" onclick="fillPasteSample(\'C\')">' + esc(PASTE_SAMPLES.C.label) + '</button>' +
        '</div>' +
        '<div class="paste-actions">' +
          '<button type="button" class="btn btn-primary" id="applyParseBtn" onclick="applyParsedToForm()"' + (canApply ? '' : ' disabled') + '>' + icon('wand') + 'Parse & fill form</button>' +
          '<button type="button" class="btn btn-ghost" onclick="setEditorTab(\'manual\')">Fill in manually</button>' +
        '</div>' +
        '<p class="field-hint">How it works: paste text → check the preview on the right → tap "Parse & fill form" → review and edit in the Manual form → save the recipe. The source text is kept too, and can be expanded on the recipe page later.</p>' +
      '</div>' +
      '<aside class="paste-preview" id="pastePreview" aria-live="polite">' + pastePreviewHtml() + '</aside>' +
    '</div>' +
  '</div>';
}

/* 新建食谱时，如果菜名已预填或要自动排回某个位置，在编辑器顶部说明清楚 */
function editorContextHtml(e, isNew) {
  if (!isNew || !e) return '';
  const presetName = str(e.form.name).trim();
  let target = null;
  if (e.link) {
    const week = getWeek(e.link.weekId);
    const rowIndex = week && Array.isArray(week.rows)
      ? week.rows.findIndex(function (r) { return r.id === e.link.rowId; })
      : -1;
    const row = rowIndex >= 0 ? week.rows[rowIndex] : null;
    if (week && row && Array.isArray(row.dishes)) {
      if (e.link.dishId) {
        const existing = row.dishes.find(function (d) { return d && d.id === e.link.dishId; });
        if (existing && !linkedRecipeOf(existing)) {
          // 这道菜还是没关联食谱的自制菜：保存后直接关联它
          target = { week: week, rowIndex: rowIndex, mode: 'link', existingName: dishDisplayName(existing) };
        }
      } else {
        target = { week: week, rowIndex: rowIndex, mode: 'fill' };
      }
    }
  }
  let html = '<div class="editor-context" id="editorContext">' + icon('info');
  if (target && target.mode === 'fill') {
    html += '<span>Creating ' + (presetName ? '"<b>' + esc(clipText(presetName, 24)) + '</b>"' : 'a new recipe') +
      ' for <b>' + esc(rangeLabel(target.week)) + '</b> · Group ' + (target.rowIndex + 1) +
      '. Saving will add it to this group automatically.</span>';
  } else if (target && target.mode === 'link') {
    html += '<span>Filling in the recipe for "<b>' + esc(clipText(target.existingName, 24)) + '</b>" in <b>' + esc(rangeLabel(target.week)) + '</b> · Group ' + (target.rowIndex + 1) + '. Saving will link it automatically and keep it in this group.</span>';
  } else if (presetName) {
    html += '<span>Dish name is pre-filled as "<b>' + esc(clipText(presetName, 24)) + '</b>"' +
      (e.link ? '. The original plan spot is no longer available, so saving will only add it to the Recipe Library.' : '. Saving will add it to the Recipe Library.') + '</span>';
  } else {
    return '';
  }
  html += '</div>';
  return html;
}

function viewRecipeEditor(route) {
  const isNew = route.mode !== 'edit';
  if (!isNew) {
    if (!getRecipe(route.id)) {
      return viewNotFound('Recipe not found', 'It may have been deleted, or the link is wrong.', '#/recipes', 'Back to Recipes');
    }
  }
  const e = ensureEditorForRoute(route);
  if (!e) {
    return viewNotFound('Recipe not found', 'It may have been deleted, or the link is wrong.', '#/recipes', 'Back to Recipes');
  }
  const backHref = isNew ? '#/recipes' : '#/recipe/' + encodeURIComponent(route.id);
  const tab = e.activeTab === 'paste' ? 'paste' : 'manual';

  let html = '<div class="editor-wrap">' +
    '<div class="editor-top">' +
      '<a class="back-link" href="' + backHref + '">' + icon('arrowLeft') + (isNew ? 'All recipes' : 'Back to recipe') + '</a>' +
      '<span class="drag-hint">' + icon('lock') + 'Changes are held on this page for now. Tap "' + (isNew ? 'Save recipe' : 'Save changes') + '" to write them to your local data.</span>' +
    '</div>' +
    '<div class="editor-title-row">' +
      '<div>' +
        '<div class="eyebrow">' + (isNew ? 'New Recipe' : 'Edit Recipe') + '</div>' +
        '<h1 class="editor-title">' + (isNew ? 'New recipe' : 'Edit "' + esc(clipText(e.form.name || 'Untitled', 22)) + '"') + '</h1>' +
      '</div>' +
    '</div>' +
    editorContextHtml(e, isNew) +
    '<div class="editor-tabs" role="tablist" aria-label="Edit mode">' +
      '<button type="button" role="tab" aria-selected="' + (tab === 'manual' ? 'true' : 'false') + '" class="' + (tab === 'manual' ? 'active' : '') + '" onclick="setEditorTab(\'manual\')">' + icon('edit') + 'Manual</button>' +
      '<button type="button" role="tab" aria-selected="' + (tab === 'paste' ? 'true' : 'false') + '" class="' + (tab === 'paste' ? 'active' : '') + '" onclick="setEditorTab(\'paste\')">' + icon('clipboard') + 'Paste & parse</button>' +
    '</div>' +
    (tab === 'paste' ? pastePanelHtml(e) : manualPanelHtml(e, isNew, backHref)) +
  '</div>';
  return html;
}

/* ---------- 保存 ---------- */
function showEditorNameError(message) {
  const err = $('#nameError');
  const input = $('#recipeNameInput');
  if (err) { err.textContent = message; err.classList.add('show'); }
  if (input) {
    input.classList.add('invalid');
    input.setAttribute('aria-invalid', 'true');
    try { input.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
    try { input.focus({ preventScroll: true }); } catch (e2) { input.focus(); }
  }
  showToast(message, { tone: 'error' });
}

function saveEditor() {
  const e = ui.editor;
  if (!e) return;
  const isNew = !e.id;
  const f = e.form;
  const name = str(f.name).trim().replace(/\s+/g, ' ');

  if (!name) {
    if (e.activeTab !== 'manual') {
      e.activeTab = 'manual';
      renderRoute({ keepScroll: true, animate: false });
    }
    showEditorNameError('Please enter a dish name');
    return;
  }

  const dup = findRecipeByName(name, e.id || undefined);
  if (dup) {
    if (e.activeTab !== 'manual') {
      e.activeTab = 'manual';
      renderRoute({ keepScroll: true, animate: false });
    }
    showEditorNameError('A recipe named "' + dup.name + '" already exists. Try another name.');
    return;
  }

  const ingredients = (f.ingredients || []).map(function (x) {
    return { name: str(x.name).trim(), amount: str(x.amount).trim() };
  }).filter(function (x) { return x.name || x.amount; });

  const steps = (f.steps || []).map(function (s) {
    return {
      text: str(s.text).trim(),
      substeps: str(s.substeps).split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean)
    };
  }).filter(function (s) { return s.text || s.substeps.length; });

  if (!ingredients.length && !steps.length) {
    if (e.activeTab !== 'manual') {
      e.activeTab = 'manual';
      renderRoute({ keepScroll: true, animate: false });
    }
    const first = $('#ingredientEditList .ing-edit-row input') || $('#stepEditList textarea');
    if (first) {
      try { first.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); } catch (err) { /* ignore */ }
      try { first.focus({ preventScroll: true }); } catch (err2) { first.focus(); }
    }
    showToast('Add at least one ingredient or step before saving', { tone: 'error' });
    return;
  }

  const now = Date.now();
  const description = str(f.description).trim();
  const time = str(f.time).trim();
  const servings = str(f.servings).trim();
  const tags = splitTagString(f.tagsText);
  const tips = (f.tips || []).map(function (x) { return str(x).trim(); }).filter(Boolean);
  const sourceText = str(e.sourceText || '');

  let recipe = null;
  if (isNew) {
    recipe = {
      id: uid('r'),
      name: name,
      description: description,
      tags: tags,
      servings: servings,
      time: time,
      ingredients: ingredients,
      steps: steps,
      tips: tips,
      sourceText: sourceText,
      createdAt: now,
      updatedAt: now
    };
    state.recipes.unshift(recipe);
  } else {
    recipe = getRecipe(e.id);
    if (!recipe) {
      showToast('This recipe no longer exists. It may have just been deleted.', { tone: 'error' });
      return;
    }
    recipe.name = name;
    recipe.description = description;
    recipe.tags = tags;
    recipe.servings = servings;
    recipe.time = time;
    recipe.ingredients = ingredients;
    recipe.steps = steps;
    recipe.tips = tips;
    recipe.sourceText = sourceText;
    recipe.updatedAt = now;
  }

  // 如果是从加菜弹窗 / 未关联菜名过来的，保存后自动排进原来的组：
  // 新建食谱 → 追加进这一组；还没关联食谱的自制菜 → 直接关联到新食谱并保留在这一组
  let linkedCtx = null;
  if (isNew && e.link) {
    const week = getWeek(e.link.weekId);
    const row = week && (week.rows || []).find(function (r) { return r.id === e.link.rowId; });
    if (row && Array.isArray(row.dishes)) {
      if (e.link.dishId) {
        const existing = row.dishes.find(function (d) { return d && d.id === e.link.dishId; });
        if (existing && !linkedRecipeOf(existing)) {
          existing.name = recipe.name;
          existing.recipeId = recipe.id;
          week.updatedAt = now;
          linkedCtx = { week: week, row: row, dish: existing };
        }
      } else {
        const dish = { id: uid('d'), name: recipe.name, recipeId: recipe.id };
        row.dishes.push(dish);
        week.updatedAt = now;
        linkedCtx = { week: week, row: row, dish: dish };
      }
    }
  }

  syncLinkedDishNames();
  saveData();

  ui.editorDirty = false;
  ui.editor = null;
  ui.editorKey = '';
  ui.planAdded = null;

  if (linkedCtx) {
    ui.pendingFocusWeekId = linkedCtx.week.id;
    ui.pendingFocusDishId = linkedCtx.dish.id;
    navigate('#/plan');
    showToast('Recipe "' + recipe.name + '" saved and added to ' + rangeLabel(linkedCtx.week), { tone: 'success' });
    return;
  }

  navigate('#/recipe/' + recipe.id);
  showToast(isNew ? 'Recipe "' + recipe.name + '" created' : 'Saved changes to "' + recipe.name + '"', { tone: 'success' });
}

function startNewRecipe(tab) {
  ui.newRecipePreset = null;
  ui.editorPreferredTab = tab === 'manual' ? 'manual' : 'paste';
  navigate('#/recipes/new');
}
