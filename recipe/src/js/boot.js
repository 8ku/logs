/* ============================================================
   路由 / 视图挂载 / 全局快捷键 / 初始化
   ============================================================ */

function routeKey(route) {
  if (!route) return '';
  return [route.name, route.mode || '', route.id || '', route.weekId || ''].join(':');
}

function parseHash(hash) {
  let raw = String(hash || '').replace(/^#\/?/, '');
  const qIdx = raw.indexOf('?');
  if (qIdx >= 0) raw = raw.slice(0, qIdx);
  const parts = raw.split('/').filter(Boolean).map(function (p) {
    try { return decodeURIComponent(p); } catch (e) { return p; }
  });
  if (!parts.length) return { name: 'plan' };
  switch (parts[0]) {
    case 'plan':
      return { name: 'plan' };
    case 'archive':
      return parts[1] ? { name: 'archive', weekId: parts[1] } : { name: 'archive' };
    case 'recipes':
      if (parts[1] === 'new') return { name: 'recipe-editor', mode: 'new', id: null };
      if (parts[1] && parts[2] === 'edit') return { name: 'recipe-editor', mode: 'edit', id: parts[1] };
      return { name: 'recipes' };
    case 'recipe':
      if (parts[1]) return { name: 'recipe-detail', id: parts[1] };
      return { name: 'not-found' };
    default:
      return { name: 'not-found' };
  }
}

function viewNotFound(title, text, backHref, backLabel) {
  return '<div class="detail-wrap">' +
    '<div class="empty-state" style="margin-top:24px;">' +
      '<div class="empty-ic">' + icon('search') + '</div>' +
      '<h3>' + esc(title || 'Page not found') + '</h3>' +
      '<p>' + esc(text || 'The link may be wrong, or the content has been moved.') + '</p>' +
      '<div class="empty-actions">' +
        '<a class="btn btn-primary" href="#/plan">' + icon('calendarDays') + 'Back to Week Plan</a>' +
        '<a class="btn btn-secondary" href="' + escAttr(backHref || '#/recipes') + '">' + esc(backLabel || 'Back to Recipes') + '</a>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function navigate(hash) {
  let target = String(hash || '#/plan');
  if (target.charAt(0) !== '#') {
    target = '#' + (target.charAt(0) === '/' ? '' : '/') + target;
  }
  if (location.hash === target) {
    renderRoute();
    return;
  }
  location.hash = target;
}

function findWeekCardEl(weekId) {
  return $$('.week-card').find(function (el) { return el.dataset.weekCard === weekId; }) || null;
}

function findDishChipEl(dishId) {
  return $$('.dish-chip').find(function (el) { return el.dataset.dishId === dishId; }) || null;
}

function renderRoute(opts) {
  const o = opts || {};
  cancelActiveDrag();
  const app = $('#app');
  if (!app) return;

  const prevRoute = ui.route;
  let hash = location.hash;
  if (!hash || hash.charAt(0) !== '#') hash = '#/plan';
  const route = parseHash(hash);
  const prevScroll = window.scrollY || window.pageYOffset || 0;

  // 切换页面时关闭普通弹层与搜索层；确认框在独立容器里，不受影响
  if (!o.keepOverlays) {
    const modalRoot = $('#modalRoot');
    const searchRoot = $('#searchRoot');
    if (modalRoot) modalRoot.innerHTML = '';
    if (searchRoot) searchRoot.innerHTML = '';
    ui.picker = null;
    ui.dateModal = null;
    ui.importSession = null;
    ui.search = null;
  }

  ui.route = route;
  ui.currentHash = hash;

  // 归档记录的编辑状态只在对应的归档卡片路由下保留；周计划的编辑状态只在计划页保留
  if (ui.archiveEditId && (route.name !== 'archive' || route.weekId !== ui.archiveEditId)) {
    ui.archiveEditId = null;
  }
  if (ui.planEditId && route.name !== 'plan') {
    ui.planEditId = null;
  }

  // 离开某个页面时的状态清理
  if (prevRoute && prevRoute.name === 'recipe-editor' && route.name !== 'recipe-editor') {
    ui.editor = null;
    ui.editorKey = '';
    ui.editorDirty = false;
  }
  if (prevRoute && prevRoute.name === 'recipe-detail' && route.name !== 'recipe-detail') {
    ui.planAdded = null;
  }

  if (route.name === 'recipe-editor') {
    ensureEditorForRoute(route);
  }

  let html = '';
  switch (route.name) {
    case 'plan':
      document.title = 'Week Plan · ' + APP_NAME;
      html = viewPlan();
      break;
    case 'archive':
      document.title = (route.weekId ? 'Archive Period · ' : 'Archive Timeline · ') + APP_NAME;
      html = viewArchive(route.weekId || null);
      break;
    case 'recipes':
      document.title = 'Recipes · ' + APP_NAME;
      html = viewRecipes();
      break;
    case 'recipe-detail': {
      const recipe = getRecipe(route.id);
      document.title = (recipe ? recipe.name : 'Recipe not found') + ' · ' + APP_NAME;
      html = viewRecipeDetail(route.id);
      break;
    }
    case 'recipe-editor': {
      const editing = route.mode === 'edit' ? getRecipe(route.id) : null;
      document.title = (route.mode === 'edit' ? (editing ? 'Edit ' + editing.name : 'Recipe not found') : 'New Recipe') + ' · ' + APP_NAME;
      html = viewRecipeEditor(route);
      break;
    }
    default:
      document.title = 'Page not found · ' + APP_NAME;
      html = viewNotFound('Page not found', 'The link may be wrong, or this page has been moved.', '#/plan', 'Back to Week Plan');
  }

  app.innerHTML = o.animate === false ? html : '<div class="view-enter">' + html + '</div>';
  fillStaticIcons(app);
  syncNav(route);
  if (!o.keepOverlays) syncBodyLock();
  updateChrome();
  afterRender(route, o, prevScroll);
}

function afterRender(route, o, prevScroll) {
  const reduce = prefersReducedMotion();

  // 1) 滚动位置：局部刷新保持原位；进入归档周期时定位到该周期
  if (o.keepScroll) {
    window.scrollTo(0, prevScroll);
  } else if (route.name === 'archive' && route.weekId) {
    const item = document.getElementById('archive-item-' + route.weekId);
    if (item) {
      const y = item.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0) - 88;
      window.scrollTo(0, Math.max(0, y));
    } else {
      window.scrollTo(0, 0);
    }
  } else {
    window.scrollTo(0, 0);
  }

  // 不存在的归档周期：只提示一次
  if (route.name === 'archive' && route.weekId) {
    const exists = document.getElementById('archive-item-' + route.weekId);
    if (!exists) {
      if (ui.lastWarnedArchiveId !== route.weekId) {
        ui.lastWarnedArchiveId = route.weekId;
        showToast('Archive period not found — it may have been moved back to the plan or deleted.', { tone: 'info', duration: 3600 });
      }
    } else if (ui.lastWarnedArchiveId === route.weekId) {
      ui.lastWarnedArchiveId = null;
    }
  }

  // 2) 新加入的周期：播放入场动画并滚到可见处
  if (ui.lastFreshWeekId) {
    const el = findWeekCardEl(ui.lastFreshWeekId);
    if (el) {
      el.classList.add('is-fresh');
      try { el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
    }
    ui.lastFreshWeekId = null;
  }

  // 3) 搜索 / 选菜跳转后的定位高亮
  const focusWeekId = ui.pendingFocusWeekId || null;
  const focusDishId = ui.pendingFocusDishId || null;
  ui.pendingFocusWeekId = null;
  ui.pendingFocusDishId = null;
  ui.pendingFocusSlot = null;

  if (focusWeekId) {
    const card = findWeekCardEl(focusWeekId);
    if (card) {
      card.classList.add('is-focus');
      if (!focusDishId) {
        try { card.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
      }
    }
  }

  if (focusDishId) {
    const chip = findDishChipEl(focusDishId);
    if (chip) {
      chip.classList.add('flash');
      chip.classList.add('flash-tone');
      const card = chip.closest('.week-card');
      if (card) card.classList.add('is-focus');
      try { chip.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
      setTimeout(function () { chip.classList.remove('flash-tone'); }, 2000);
    }
  }
}

function confirmDiscardChanges() {
  return confirmDialog({
    title: 'Discard unsaved changes?',
    message: 'This recipe has not been saved. Your changes will be lost if you leave.',
    confirmLabel: 'Discard',
    cancelLabel: 'Keep Editing',
    danger: true
  });
}

async function onHashChange() {
  const prev = ui.route;
  const prevHash = ui.currentHash || '#/plan';
  const nextHash = location.hash || '#/plan';
  if (ui.editorDirty && prev && prev.name === 'recipe-editor' && nextHash !== prevHash) {
    const ok = await confirmDiscardChanges();
    if (!ok) {
      // 取消离开：把地址栏恢复成编辑器地址，不触发新的 hashchange
      try { history.replaceState(null, '', prevHash); } catch (e) { location.hash = prevHash; }
      return;
    }
    ui.editorDirty = false;
  }
  renderRoute();
}

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}

function onGlobalKeydown(e) {
  if (e.key === 'Escape' || e.key === 'Esc') {
    if (e.isComposing) return;
    handleGlobalEscape();
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !e.altKey && (e.key === 'k' || e.key === 'K')) {
    if (confirmResolver) return;
    e.preventDefault();
    openSearch();
    return;
  }
  if (e.key === '/' && !mod && !e.altKey) {
    if (isTypingTarget(e.target) || confirmResolver) return;
    const modalRoot = $('#modalRoot');
    if (modalRoot && modalRoot.innerHTML.trim()) return;
    e.preventDefault();
    openSearch();
  }
}

function initApp() {
  initTheme();
  loadInitialState();
  fillStaticIcons(document);
  initPlanInteractions();
  initRecipeEditorInteractions();

  if (!location.hash || location.hash.charAt(0) !== '#') {
    try { history.replaceState(null, '', '#/plan'); } catch (e) { location.hash = '#/plan'; }
  }

  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('keydown', onGlobalKeydown);
  window.addEventListener('beforeunload', function (e) {
    if (ui.editorDirty) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
  });

  renderRoute();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
