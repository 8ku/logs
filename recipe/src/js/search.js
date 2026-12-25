/* ============================================================
   全局搜索：食谱名（模糊）+ 相关食材/标签 + 计划中的菜（本周与归档）
   ============================================================ */

function searchRelatedReason(recipe, query) {
  const nq = normText(query);
  if (!nq) return '';
  const ing = (recipe.ingredients || []).find(function (i) { return normText(i.name).indexOf(nq) >= 0; });
  if (ing) return 'Uses "' + ing.name + '"';
  const tag = (recipe.tags || []).find(function (t) { return normText(t).indexOf(nq) >= 0; });
  if (tag) return 'Tag: "' + tag + '"';
  const step = (recipe.steps || []).find(function (s) {
    return normText(richTextToPlain(s.text)).indexOf(nq) >= 0 || (s.substeps || []).some(function (x) { return normText(richTextToPlain(x)).indexOf(nq) >= 0; });
  });
  if (step) return 'Mentioned in steps';
  if (normText(recipe.description).indexOf(nq) >= 0) return 'Mentioned in description';
  return 'Related content';
}

function computeSearchResults(query) {
  const q = String(query || '').trim();
  const out = { query: q, groups: [], flat: [] };
  if (!q) return out;

  const matchedIds = {};
  // 1) 食谱名模糊匹配
  const ranked = rankRecipes(q, Math.max(12, state.recipes.length));
  const recipeItems = ranked.map(function (entry) {
    matchedIds[entry.recipe.id] = true;
    return { type: 'recipe', recipe: entry.recipe, score: entry.score };
  });
  if (recipeItems.length) out.groups.push({ key: 'recipes', title: 'Recipes', items: recipeItems });

  // 2) 没命中菜名，但食材 / 标签 / 步骤 / 简介里提到的相关食谱
  const nq = normText(q);
  const related = [];
  if (nq) {
    state.recipes.forEach(function (r) {
      if (matchedIds[r.id]) return;
      const hay = [
        (r.ingredients || []).map(function (i) { return i.name + i.amount; }).join(' '),
        (r.tags || []).join(' '),
        r.description || '',
        (r.steps || []).map(function (s) { return richTextToPlain(s.text) + ' ' + (s.substeps || []).map(richTextToPlain).join(' '); }).join(' ')
      ].join(' ');
      if (normText(hay).indexOf(nq) >= 0) {
        related.push({ type: 'related', recipe: r, reason: searchRelatedReason(r, q) });
      }
    });
  }
  related.sort(function (a, b) {
    const ai = state.recipes.indexOf(a.recipe);
    const bi = state.recipes.indexOf(b.recipe);
    return ai - bi;
  });
  if (related.length) out.groups.push({ key: 'related', title: 'Related recipes (ingredients / tags)', items: related.slice(0, 5) });

  // 3) 计划里出现过的菜（含归档）：菜名快照随食谱改名同步
  const occ = [];
  state.weeks.forEach(function (week) {
    (week.rows || []).forEach(function (row, rowIndex) {
      const dishes = Array.isArray(row.dishes) ? row.dishes : [];
      dishes.forEach(function (dish, slot) {
        if (!dish) return;
        const name = dishDisplayName(dish);
        const score = fuzzyScore(q, name);
        if (score < 0) return;
        occ.push({
          type: 'occurrence',
          week: week,
          row: row,
          rowIndex: rowIndex,
          slot: slot,
          dish: dish,
          name: name,
          score: score
        });
      });
    });
  });
  occ.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    const aa = isArchivedWeek(a.week) ? 1 : 0;
    const ba = isArchivedWeek(b.week) ? 1 : 0;
    if (aa !== ba) return aa - ba;
    if (a.week.start !== b.week.start) return b.week.start.localeCompare(a.week.start);
    if (a.rowIndex !== b.rowIndex) return a.rowIndex - b.rowIndex;
    return a.slot - b.slot;
  });
  if (occ.length) out.groups.push({ key: 'plan', title: 'Dishes in plans', items: occ.slice(0, 12) });

  out.groups.forEach(function (g) {
    g.items.forEach(function (item) { out.flat.push(item); });
  });
  return out;
}

function searchItemHtml(item, idx, active, q) {
  if (item.type === 'recipe' || item.type === 'related') {
    const r = item.recipe;
    let meta;
    if (item.type === 'related') {
      meta = item.reason + (r.time ? ' · ' + r.time : '');
    } else {
      const parts = [];
      if (r.time) parts.push(r.time);
      if (r.servings) parts.push(r.servings);
      parts.push((r.ingredients || []).length + ((r.ingredients || []).length === 1 ? ' ingredient' : ' ingredients'));
      meta = parts.join(' · ');
    }
    return '<button type="button" id="search-item-' + idx + '" class="search-item' + (active ? ' active' : '') + '" role="option" aria-selected="' + (active ? 'true' : 'false') + '" data-search-idx="' + idx + '" onclick="pickSearchAt(' + idx + ')" onmouseenter="setSearchActive(' + idx + ', false)">' +
      '<span class="mini-tile ' + recipeToneClass(r) + '">' + esc(recipeGlyphChar(r.name)) + '</span>' +
      '<span class="si-main">' +
        '<span class="si-name">' + highlightText(r.name, q) + '</span>' +
        '<span class="si-meta">' + esc(meta) + '</span>' +
      '</span>' +
      '<span class="si-side">' + (item.type === 'related' ? '<span class="pill">Related</span>' : '') + icon('arrowRight') + '</span>' +
    '</button>';
  }

  const w = item.week;
  const archived = isArchivedWeek(w);
  const badge = archived ? { text: 'Archived', cls: 'archived' } : weekBadgeInfo(w);
  const linked = linkedRecipeOf(item.dish);
  const pos = 'Group ' + (item.rowIndex + 1) + ' · Dish ' + (item.slot + 1);
  const meta = badge.text + ' · ' + rangeLabel(w) + ' · ' + pos;
  return '<button type="button" id="search-item-' + idx + '" class="search-item' + (active ? ' active' : '') + '" role="option" aria-selected="' + (active ? 'true' : 'false') + '" data-search-idx="' + idx + '" onclick="pickSearchAt(' + idx + ')" onmouseenter="setSearchActive(' + idx + ', false)">' +
    '<span class="mini-tile' + (linked ? ' ' + recipeToneClass(linked) : '') + '">' + (linked ? esc(recipeGlyphChar(item.name)) : icon('utensils')) + '</span>' +
    '<span class="si-main">' +
      '<span class="si-name">' + highlightText(item.name, q) + '</span>' +
      '<span class="si-meta">' + esc(meta) + '</span>' +
    '</span>' +
    '<span class="si-side"><span class="pill ' + (archived ? '' : (badge.cls === 'future' ? 'gold' : 'herb')) + '">' + esc(badge.text) + '</span>' + icon('arrowRight') + '</span>' +
  '</button>';
}

function searchResultsHtml() {
  const s = ui.search;
  if (!s) return '';
  const q = s.query.trim();
  if (!q) {
    return '<div class="search-empty">' +
        '<span class="big">What are you in the mood for?</span>' +
        'Type a dish name, ingredient, or keyword to see matching recipes and planned dishes together.' +
      '</div>' +
      '<div class="search-tip">' + icon('sparkles') +
        '<span>Fuzzy search is supported: missing or extra characters, typos, or a single character will still find matches. Try ' +
          '<button type="button" class="text-link" onclick="setSearchQuery(\'番茄\')">番茄</button>, ' +
          '<button type="button" class="text-link" onclick="setSearchQuery(\'蛋\')">蛋</button>, or ' +
          '<button type="button" class="text-link" onclick="setSearchQuery(\'西蓝花\')">西蓝花</button>' +
        ' (intentionally misspelled).</span>' +
      '</div>' +
      '<div class="search-tip">' + icon('utensils') +
        '<span>You can also search ingredients, such as ' +
          '<button type="button" class="text-link" onclick="setSearchQuery(\'鸡翅\')">鸡翅</button> or ' +
          '<button type="button" class="text-link" onclick="setSearchQuery(\'土豆\')">土豆</button>, to list recipes that use them.</span>' +
      '</div>';
  }

  const res = s.results || computeSearchResults(q);
  if (!res.flat.length) {
    return '<div class="search-empty">' +
      '<span class="big">No results for "' + esc(q) + '"</span>' +
      'Try another keyword, or create a new recipe for it.' +
      '<div style="margin-top:14px;">' +
        '<button type="button" class="btn btn-primary btn-sm" onclick="createRecipeFromSearch()">' + icon('plus') + 'New recipe "' + esc(q) + '"</button>' +
      '</div>' +
    '</div>';
  }

  let html = '';
  let flatIdx = 0;
  const active = Math.max(0, Math.min(s.activeIndex || 0, res.flat.length - 1));
  res.groups.forEach(function (g) {
    html += '<div class="search-group-title">' + esc(g.title) + '<span>' + g.items.length + (g.items.length === 1 ? ' item' : ' items') + '</span></div>';
    g.items.forEach(function (item) {
      html += searchItemHtml(item, flatIdx, flatIdx === active, q);
      flatIdx++;
    });
  });
  if (res.flat.length) {
    html += '<div class="search-tip">' + icon('info') +
      '<span>Click a recipe to open it; click a planned dish to jump to its period and highlight it. Cannot find the dish you want? You can <button type="button" class="text-link" onclick="createRecipeFromSearch()">create a new recipe</button>.</span>' +
    '</div>';
  }
  return html;
}

function renderSearchResults() {
  const s = ui.search;
  if (!s) return;
  s.results = computeSearchResults(s.query);
  const maxIdx = Math.max(0, s.results.flat.length - 1);
  if (s.activeIndex > maxIdx) s.activeIndex = maxIdx;
  if (s.activeIndex < 0) s.activeIndex = 0;
  const box = $('#searchResults');
  if (box) box.innerHTML = searchResultsHtml();
  const input = $('#searchInput');
  if (input) input.setAttribute('aria-activedescendant', s.results.flat.length ? 'search-item-' + s.activeIndex : '');
}

function openSearch(initialQuery) {
  const root = $('#searchRoot');
  if (!root) return;
  const q = typeof initialQuery === 'string' ? initialQuery : '';
  if (ui.search) {
    ui.search.prevFocus = document.activeElement || ui.search.prevFocus;
    if (typeof initialQuery === 'string') {
      ui.search.query = q;
      ui.search.activeIndex = 0;
      const input = $('#searchInput');
      if (input) { input.value = q; }
      renderSearchResults();
    }
    const existing = $('#searchInput');
    if (existing) {
      try { existing.focus({ preventScroll: true }); } catch (e) { existing.focus(); }
      existing.select();
    }
    return;
  }

  ui.search = {
    query: q,
    activeIndex: 0,
    results: null,
    prevFocus: document.activeElement || null
  };
  root.innerHTML =
    '<div class="modal-overlay search-overlay" id="searchOverlay" onclick="if(event.target===this) closeSearch()">' +
      '<div class="search-box" role="dialog" aria-modal="true" aria-label="Search everything">' +
        '<div class="search-head">' +
          icon('search') +
          '<input type="text" id="searchInput" placeholder="Search dishes, ingredients, keywords…" autocomplete="off" spellcheck="false" aria-label="Search everything" aria-controls="searchResults" value="' + escAttr(q) + '" oninput="onSearchInput(this.value)" onkeydown="onSearchKeydown(event)">' +
          '<button type="button" class="search-esc" onclick="closeSearch()" aria-label="Close search">Esc</button>' +
        '</div>' +
        '<div class="search-results" id="searchResults" role="listbox" aria-label="Search results"></div>' +
        '<div class="search-foot">' +
          '<span><kbd>↑</kbd><kbd>↓</kbd> Select</span>' +
          '<span><kbd>Enter</kbd> Open</span>' +
          '<span><kbd>Esc</kbd> Close</span>' +
          '<span>Searches dish names, ingredients, tags, and plan entries</span>' +
        '</div>' +
      '</div>' +
    '</div>';
  syncBodyLock();
  renderSearchResults();
  const input = $('#searchInput');
  if (input) {
    setTimeout(function () {
      if (!ui.search || !document.getElementById('searchInput')) return;
      try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
      if (q) {
        try { input.setSelectionRange(q.length, q.length); } catch (e2) { /* ignore */ }
      }
    }, 30);
  }
}

function closeSearch() {
  const root = $('#searchRoot');
  if (!ui.search && (!root || !root.innerHTML.trim())) return;
  const prevFocus = ui.search ? ui.search.prevFocus : null;
  if (root) root.innerHTML = '';
  ui.search = null;
  syncBodyLock();
  if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function' && !prevFocus.disabled) {
    try { prevFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
}

function onSearchInput(value) {
  const s = ui.search;
  if (!s) return;
  s.query = String(value || '');
  s.activeIndex = 0;
  renderSearchResults();
  const box = $('#searchResults');
  if (box) box.scrollTop = 0;
}

function setSearchQuery(q) {
  const s = ui.search;
  if (!s) return;
  s.query = String(q || '');
  s.activeIndex = 0;
  const input = $('#searchInput');
  if (input) {
    input.value = s.query;
    input.focus();
    try { input.setSelectionRange(s.query.length, s.query.length); } catch (e) { /* ignore */ }
  }
  renderSearchResults();
  const box = $('#searchResults');
  if (box) box.scrollTop = 0;
}

function setSearchActive(idx, scroll) {
  const s = ui.search;
  if (!s) return;
  const flat = s.results ? s.results.flat : [];
  if (!flat.length) return;
  const clamped = Math.max(0, Math.min(idx, flat.length - 1));
  s.activeIndex = clamped;
  $$('#searchResults .search-item').forEach(function (el, i) {
    const on = i === clamped;
    el.classList.toggle('active', on);
    el.setAttribute('aria-selected', on ? 'true' : 'false');
    if (on && scroll !== false) {
      try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
    }
  });
  const input = $('#searchInput');
  if (input) input.setAttribute('aria-activedescendant', 'search-item-' + clamped);
}

function onSearchKeydown(e) {
  if (e.isComposing || e.keyCode === 229) return;
  const s = ui.search;
  if (!s) return;
  const flat = s.results ? s.results.flat : [];
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (flat.length) setSearchActive(((s.activeIndex || 0) + 1) % flat.length, true);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (flat.length) setSearchActive(((s.activeIndex || 0) - 1 + flat.length) % flat.length, true);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (flat.length) pickSearchAt(Math.max(0, Math.min(s.activeIndex || 0, flat.length - 1)));
  }
}

function jumpToOccurrence(item) {
  if (!item || !item.week || !item.dish) return;
  const week = getWeek(item.week.id);
  const ctx = findDishContext(item.dish.id);
  if (!week || !ctx) {
    showToast('The dishes in this period just changed. Please search again', { tone: 'info' });
    return;
  }
  ui.pendingFocusWeekId = ctx.week.id;
  ui.pendingFocusDishId = ctx.dish.id;
  if (isArchivedWeek(ctx.week)) navigate('#/archive/' + ctx.week.id);
  else navigate('#/plan');
}

function pickSearchAt(idx) {
  const s = ui.search;
  if (!s) return;
  const item = s.results && s.results.flat[idx];
  if (!item) return;
  if (item.type === 'recipe' || item.type === 'related') {
    const id = item.recipe.id;
    closeSearch();
    navigate('#/recipe/' + id);
    return;
  }
  closeSearch();
  jumpToOccurrence(item);
}

function createRecipeFromSearch() {
  const q = ui.search ? ui.search.query.trim() : '';
  closeSearch();
  ui.newRecipePreset = q ? { name: q, link: null } : null;
  ui.editorPreferredTab = 'paste';
  navigate('#/recipes/new');
}
