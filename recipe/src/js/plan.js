/* ============================================================
   周计划 / 归档时间轴 / 日期弹窗 / 选菜弹窗 / 拖拽与键盘换位
   ============================================================ */

function recipeGlyphChar(name) {
  const chars = Array.from(String(name || '').trim());
  if (!chars.length) return 'D';
  const ch = chars[0];
  return /[a-z]/.test(ch) ? ch.toUpperCase() : ch;
}

function recipeToneClass(recipeOrName) {
  const name = typeof recipeOrName === 'string' ? recipeOrName : (recipeOrName && recipeOrName.name) || '';
  return 'tone-' + recipeToneIndex(name);
}

function linkedRecipeOf(dish) {
  if (!dish || !dish.recipeId) return null;
  return getRecipe(dish.recipeId);
}

function weekYearLabel(week) {
  const a = yearOf(week.start);
  const b = yearOf(week.end);
  return a === b ? a : a + '–' + b;
}

function weekStatusHint(start, end, archiveOnly) {
  const today = todayISO();
  if (archiveOnly) return 'Backfilled into the Archive Timeline; you can add or edit dishes right after saving.';
  if (end < today) return 'Ends before today, so after saving it goes straight to the Archive Timeline.';
  const monday = startOfWeekISO(today, 1);
  const sunday = addDaysISO(monday, 6);
  if (start === monday && end === sunday) return 'This is the current week (Mon–Sun); it will show as "This wk" on the Plan page.';
  if (start <= today && today <= end) return 'Today is inside this period; it will show in your Week Plan.';
  return 'A future period; it will show in your Week Plan and archive automatically once the end date passes.';
}

function dayCountLabel(start, end) {
  if (!isValidISO(start) || !isValidISO(end) || start > end) return '';
  const n = daysBetweenISO(start, end) + 1;
  return n + (n === 1 ? ' day' : ' days');
}

/* ============================================================
   周卡片渲染
   ============================================================ */
function dishChipHtml(dish, week, row, rowIndex, slot, opts) {
  const o = opts || {};
  const editable = !o.readonly;
  const linked = linkedRecipeOf(dish);
  const name = dishDisplayName(dish);
  const linkedTone = linked ? ' tone-' + recipeToneIndex(linked.name) : '';
  const wid = escAttr(week.id);
  const rid = escAttr(row.id);
  const did = escAttr(dish.id);
  const nameAttr = escAttr(name);
  const posLabel = 'Group ' + (rowIndex + 1) + ', dish ' + (slot + 1);

  let html = '<div class="dish-chip' + (editable ? '' : ' readonly') + linkedTone + '"' +
    ' data-dish-id="' + did + '" data-week-id="' + wid + '" data-row-id="' + rid + '" data-slot="' + slot + '">';

  if (editable) {
    html += '<button type="button" class="dish-handle" data-drag-dish="1"' +
      ' aria-label="Drag to reorder ' + nameAttr + '; arrow keys move it when focused"' +
      ' title="Drag to reorder · arrow keys work too">' + icon('grip') + '</button>';
  }

  html += '<span class="dish-dot' + (linked ? '' : ' custom') + '" aria-hidden="true"></span>';
  html += '<button type="button" class="dish-name' + (linked ? '' : ' custom') + '"' +
    ' onclick="openDishFromPlan(\'' + wid + '\',\'' + rid + '\',' + slot + ')"' +
    ' aria-label="' + escAttr((linked ? 'View recipe for \'' + nameAttr + '\'' : 'Create a recipe for \'' + nameAttr + '\'') + ', ' + posLabel) + '"' +
    ' title="' + (linked ? 'View recipe for \'' + nameAttr + '\'' : 'Create a recipe for \'' + nameAttr + '\'') + '">' +
    esc(name) + '</button>';

  if (editable) {
    html += '<button type="button" class="dish-remove" onclick="removeDish(\'' + wid + '\',\'' + rid + '\',' + slot + ')"' +
      ' aria-label="Remove \'' + nameAttr + '\' from ' + posLabel + '" title="Remove from this group">' + icon('x') + '</button>';
  }

  html += '</div>';
  return html;
}

function addSlotHtml(week, row, rowIndex) {
  const wid = escAttr(week.id);
  const rid = escAttr(row.id);
  return '<div class="slot add-slot" data-add-slot="1" data-week-id="' + wid + '" data-row-id="' + rid + '">' +
    '<button type="button" class="slot-add" onclick="openPicker(\'' + wid + '\',\'' + rid + '\')"' +
      ' aria-label="Add a dish to Group ' + (rowIndex + 1) + '" title="Add a dish to this group">' +
      icon('plus') + '<span>Add dish</span></button>' +
  '</div>';
}

function slotHtml(week, row, rowIndex, slot, dish, opts) {
  const o = opts || {};
  const wid = escAttr(week.id);
  const rid = escAttr(row.id);
  return '<div class="slot" data-slot="' + slot + '" data-week-id="' + wid + '" data-row-id="' + rid + '">' +
    dishChipHtml(dish, week, row, rowIndex, slot, o) +
  '</div>';
}

function isRowChecked(week, row) {
  if (!week || !row) return false;
  if (typeof row.checked === 'boolean') return row.checked;
  // 没有显式记录时：归档条目默认为已勾选，周计划条目默认为未勾选
  return isArchivedWeek(week);
}

function pairRowHtml(week, row, rowIndex, opts) {
  const o = opts || {};
  const readonly = !!o.readonly;
  const wid = escAttr(week.id);
  const rid = escAttr(row.id);
  const no = pad2(rowIndex + 1);
  const checked = isRowChecked(week, row);
  const checkLabel = 'Group ' + (rowIndex + 1) + ', ' + (checked ? 'checked, click to uncheck' : 'unchecked, click to check');
  const rows = Array.isArray(week.rows) ? week.rows : [];
  const isFirst = rowIndex === 0;
  const isLast = rowIndex === rows.length - 1;

  let html = '<div class="pair-row' + (readonly ? ' readonly' : ' is-editable') + (checked ? ' checked' : '') + '" data-week-id="' + wid + '" data-row-id="' + rid + '">';

  if (readonly) {
    // 展示模式只保留清晰的组序号，不显示不可操作的拖动手柄
    html += '<div class="row-index" aria-hidden="true"><span class="row-no">' + no + '</span></div>';
  } else {
    html += '<button type="button" class="row-handle" data-drag-row="1" data-week-id="' + wid + '" data-row-id="' + rid + '"' +
      ' aria-label="Group ' + (rowIndex + 1) + ', drag or press Up/Down arrow keys to reorder" title="Drag to reorder · focus and press ↑ ↓ to move">' +
      icon('grip') + '<span class="row-no">' + no + '</span></button>' +
      '<div class="row-edit-label" aria-hidden="true">Group ' + (rowIndex + 1) + '</div>';
  }

  const dishes = Array.isArray(row.dishes) ? row.dishes : [];
  let slotsHtml = '';
  dishes.forEach(function (dish, idx) {
    if (dish) slotsHtml += slotHtml(week, row, rowIndex, idx, dish, o);
  });
  if (!readonly) {
    slotsHtml += addSlotHtml(week, row, rowIndex);
  } else if (!slotsHtml) {
    slotsHtml += '<div class="slot-empty-ro">No dishes yet</div>';
  }
  html += '<div class="row-slots' + (slotsHtml && (!dishes.length) ? ' is-empty' : '') + '">' + slotsHtml + '</div>';

  html += '<div class="row-actions">';
  // 勾选是日常高频操作：无论展示模式还是编辑模式，都可以直接点击切换
  html += '<button type="button" class="row-check' + (checked ? ' checked' : '') + '" role="checkbox" aria-checked="' + (checked ? 'true' : 'false') + '"' +
    ' aria-label="' + checkLabel + '" title="' + (checked ? 'Uncheck this group' : 'Check this group (done)') + '" data-row-index="' + rowIndex + '"' +
    ' onclick="toggleRowChecked(\'' + wid + '\',\'' + rid + '\')"><span class="row-check-circle">' + icon('check') + '</span></button>';
  if (!readonly) {
    // 手机端的上下移动按钮（桌面端隐藏，仍可用拖动 / 方向键）
    html += '<button type="button" class="row-move row-up" onclick="moveRowBy(\'' + wid + '\',\'' + rid + '\',-1)"' +
      ' aria-label="Move Group ' + (rowIndex + 1) + ' up" title="Move this group up"' + (isFirst ? ' disabled' : '') + '>' + icon('arrowUp') + '</button>' +
      '<button type="button" class="row-move row-down" onclick="moveRowBy(\'' + wid + '\',\'' + rid + '\',1)"' +
      ' aria-label="Move Group ' + (rowIndex + 1) + ' down" title="Move this group down"' + (isLast ? ' disabled' : '') + '>' + icon('arrowDown') + '</button>' +
      '<button type="button" class="row-del" onclick="removeRow(\'' + wid + '\',\'' + rid + '\')"' +
      ' aria-label="Delete group ' + (rowIndex + 1) + '" title="Delete this group">' + icon('trash') + '</button>';
  }
  html += '</div>';

  html += '</div>';
  return html;
}

function syncRowCheckedUI(weekId, rowId, checked) {
  let weekCheckedCount = 0;
  $$('.pair-row').forEach(function (rowEl) {
    if (rowEl.dataset.weekId !== weekId) return;
    if (rowEl.dataset.rowId === rowId) {
      rowEl.classList.toggle('checked', checked);
      const btn = $('.row-check', rowEl);
      if (btn && btn.tagName === 'BUTTON') {
        const idx = Number(btn.dataset.rowIndex) + 1;
        btn.classList.toggle('checked', checked);
        btn.setAttribute('aria-checked', checked ? 'true' : 'false');
        btn.setAttribute('aria-label', 'Group ' + idx + ', ' + (checked ? 'checked, click to uncheck' : 'unchecked, click to check'));
        btn.title = checked ? 'Uncheck this group' : 'Check this group (done)';
      }
    }
    if (rowEl.classList.contains('checked')) weekCheckedCount++;
  });
  // 同步卡片标题下的「已做 N 组」，勾选后不必整页重绘
  const card = findWeekCardEl(weekId);
  const sub = card && $('.week-sub', card);
  if (!sub) return;
  let done = $('.week-done-count', sub);
  let sep = $('.week-done-sep', sub);
  if (weekCheckedCount > 0) {
    if (!done) {
      if (!sep) {
        sep = document.createElement('span');
        sep.className = 'week-sub-sep week-done-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '·';
        sub.appendChild(sep);
      }
      done = document.createElement('span');
      done.className = 'week-done-count';
      done.innerHTML = icon('check') + '<span class="week-done-text"></span>';
      sub.appendChild(done);
    }
    const text = $('.week-done-text', done);
    if (text) text.textContent = weekCheckedCount + ' done';
  } else {
    if (done) done.remove();
    if (sep) sep.remove();
  }
}

function toggleRowChecked(weekId, rowId) {
  const week = getWeek(weekId);
  if (!week || !Array.isArray(week.rows)) return;
  const row = week.rows.find(function (r) { return r.id === rowId; });
  if (!row) return;
  const next = !isRowChecked(week, row);
  const fallback = isArchivedWeek(week);
  // 回到对应场景的默认值时就不写 checked：普通计划默认未勾选、归档默认已勾选
  if (next === fallback) delete row.checked;
  else row.checked = next;
  week.updatedAt = Date.now();
  saveData();
  syncRowCheckedUI(weekId, rowId, next);
}

function weekCardHtml(week, opts) {
  const o = opts || {};
  const readonly = !!o.readonly;
  const archived = isArchivedWeek(week);
  const editing = !readonly;
  const rows = Array.isArray(week.rows) ? week.rows : [];
  const badge = archived ? { text: 'Archived', cls: 'archived' } : weekBadgeInfo(week);
  const count = weekDishCount(week);
  const checkedCount = rows.filter(function (r) { return isRowChecked(week, r); }).length;
  const wid = escAttr(week.id);
  const hasEditDock = !readonly && !!o.editDock;
  const cls = ['week-card'];
  if (o.fresh) cls.push('is-fresh');
  if (o.focus) cls.push('is-focus');
  if (archived) cls.push('is-archived');
  if (editing) cls.push('is-editing');
  if (hasEditDock) cls.push('has-edit-dock');

  let html = '<article class="' + cls.join(' ') + '" data-week-card="' + wid + '" aria-label="' + escAttr(rangeLabel(week)) + (archived ? ' archive entry' : ' week plan') + '">';

  html += '<div class="week-head">' +
    '<div class="week-title-wrap">' +
      '<div class="week-kicker">' +
        '<span>' + (archived ? 'Archive' : 'Weekly Plan') + '</span><span class="wk-sep">/</span><span class="wk-year">' + esc(weekYearLabel(week)) + '</span>' +
        '<span class="week-badge ' + badge.cls + '">' + esc(badge.text) + '</span>' +
        (editing ? '<span class="week-badge editing">Editing</span>' : '') +
      '</div>' +
      '<h2 class="week-range">' + esc(rangeLabel(week)) + '</h2>' +
      '<div class="week-sub">' +
        '<span class="week-count"><b>' + count + '</b>' + (count === 1 ? ' dish' : ' dishes') + '</span>' +
        (rows.length ? '<span class="week-sub-sep" aria-hidden="true">·</span><span class="week-group-count">' + rows.length + (rows.length === 1 ? ' group' : ' groups') + '</span>' : '') +
        (checkedCount ? '<span class="week-sub-sep week-done-sep" aria-hidden="true">·</span><span class="week-done-count">' + icon('check') + '<span class="week-done-text">' + checkedCount + ' done</span></span>' : '') +
      '</div>' +
    '</div>' +
    '<div class="week-tools">';

  if (readonly) {
    if (archived) {
      // html += '<button type="button" class="btn btn-secondary btn-sm" onclick="startArchiveEdit(\'' + wid + '\')" title="编辑这条归档记录" aria-label="编辑这条归档记录">' + icon('edit') + '编辑</button>' +
      html += '<button type="button" class="btn btn-secondary btn-sm" onclick="startArchiveEdit(\'' + wid + '\')" title="Edit this archive entry" aria-label="Edit this archive entry">' + icon('edit') + '</button>' +
        '<button type="button" class="icon-btn danger" onclick="deleteWeek(\'' + wid + '\')" title="Delete this archive entry" aria-label="Delete this archive entry">' + icon('trash') + '</button>';
    } else {
      // html += '<button type="button" class="btn btn-secondary btn-sm week-edit-btn" onclick="startPlanEdit(\'' + wid + '\')" title="编辑这个周期" aria-label="编辑这个周期">' + icon('edit') + '编辑</button>' +
      html += '<button type="button" class="btn btn-secondary btn-sm week-edit-btn" onclick="startPlanEdit(\'' + wid + '\')" title="Edit this period" aria-label="Edit this period">' + icon('edit') + '</button>' +
        '<button type="button" class="icon-btn danger" onclick="deleteWeek(\'' + wid + '\')" title="Delete this period" aria-label="Delete this period">' + icon('trash') + '</button>';
    }
  } else if (archived) {
    html += '<button type="button" class="icon-btn" onclick="openWeekDateModal(\'edit\',\'' + wid + '\')" title="Edit archive dates" aria-label="Edit dates for this archive entry">' + icon('calendarDays') + '</button>' +
      '<button type="button" class="icon-btn danger" onclick="deleteWeek(\'' + wid + '\')" title="Delete this archive entry" aria-label="Delete this archive entry">' + icon('trash') + '</button>' +
      '<button type="button" class="btn btn-primary btn-sm" onclick="finishArchiveEdit()" title="Finish editing" aria-label="Finish editing this archive entry">' + icon('check') + 'Done</button>';
  } else {
    html += '<button type="button" class="icon-btn" onclick="openWeekDateModal(\'edit\',\'' + wid + '\')" title="Edit period dates" aria-label="Edit dates for this period">' + icon('calendarDays') + '</button>' +
      '<button type="button" class="icon-btn danger" onclick="deleteWeek(\'' + wid + '\')" title="Delete this period" aria-label="Delete this period">' + icon('trash') + '</button>' +
      '<button type="button" class="btn btn-primary btn-sm" onclick="finishPlanEdit()" title="Finish editing" aria-label="Finish editing this period">' + icon('check') + 'Done</button>';
  }

  html += '</div></div>';

  html += '<div class="week-body">';
  if (rows.length) {
    html += '<div class="pair-list' + (readonly ? ' is-readonly' : '') + '">' + rows.map(function (row, i) {
      return pairRowHtml(week, row, i, o);
    }).join('') + '</div>';
  } else {
    html += '<div class="week-empty-rows">' + icon('utensils') + '<div><b>' +
      (archived
        ? (readonly ? 'No dishes in this archive entry yet' : 'No groups in this archive entry yet')
        : (readonly ? 'No dishes planned for this period yet' : 'No groups in this period yet')) + '</b><br>' +
      (archived
        ? (readonly ? 'Click Edit to backfill or edit dishes, or reuse this in a new period.' : 'Tap Add group below to backfill what you ate.')
        : (readonly ? 'Click Edit to add groups and dishes, or copy this to next week.' : 'Each group can hold several dishes; tap the button below to start planning.')) +
      '</div></div>';
  }
  html += '</div>';

  if (readonly) {
    html += '<div class="week-body week-foot-wrap">' +
      '<div class="week-foot">' +
        (archived
          ? '<span class="drag-hint">' + icon('archive') + 'Archive entry · backfill, edit, delete, or reuse in a new period</span>' +
            '<button type="button" class="add-row-btn" onclick="reuseArchivedWeek(\'' + wid + '\')">' + icon('clipboard') + 'Reuse in new period</button>'
          : '<span class="drag-hint">' + icon('check') + 'Tap the circle to mark done, tap a dish for its recipe; Edit at top right adjusts the plan</span>' +
            '<button type="button" class="add-row-btn" onclick="duplicateWeek(\'' + wid + '\')" title="Copy this period to next week">' + icon('clipboard') + 'Copy to next week</button>') +
      '</div></div>';
  } else {
    html += '<div class="week-body week-foot-wrap">' +
      '<div class="week-foot">' +
        '<button type="button" class="add-row-btn" onclick="addRow(\'' + wid + '\')">' + icon('plus') + 'Add group</button>' +
        '<span class="drag-hint">' + icon('grip') + 'Changes save automatically · tap Done when finished</span>' +
      '</div></div>';
    if (hasEditDock) {
      // 手机端编辑时固定在底部导航上方，随手加组、随时完成
      html += '<div class="plan-edit-dock" role="region" aria-label="Edit actions bar">' +
        '<div class="plan-edit-dock-inner">' +
          '<span class="plan-edit-dock-note" title="Changes save automatically">' + icon('check') + 'Auto-save</span>' +
          '<div class="plan-edit-dock-actions">' +
            '<button type="button" class="btn btn-secondary" onclick="addRow(\'' + wid + '\')">' + icon('plus') + 'Add group</button>' +
            '<button type="button" class="btn btn-primary" onclick="finishPlanEdit()">' + icon('check') + 'Done</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }
  }

  html += '</article>';
  return html;
}

/* ============================================================
   页面：本周计划
   ============================================================ */
function viewPlan() {
  const weeks = activeWeeks();
  if (ui.planEditId && !weeks.some(function (w) { return w.id === ui.planEditId; })) {
    ui.planEditId = null;
  }
  const editingId = ui.planEditId;
  const archivedCount = archivedWeeks().length;

  let html = '<section aria-label="Week Plan">' +
    '<div class="page-hero plan-hero">' +
      '<div class="page-hero-main">' +
        '<div class="eyebrow">Weekly Kitchen · Flexible weekly meal planning</div>' +
        '<p class="page-lead plan-lead">Plan a week of dinners in groups and check each off when done; ended periods are archived automatically.</p>' +
      '</div>' +
      '<div class="hero-stamp" aria-hidden="true"><span>Eat<br>well</span></div>' +
      '<div class="hero-actions">' +
        '<button type="button" class="btn btn-primary" onclick="openWeekDateModal(\'add\')">' + icon('calendarDays') + 'New period</button>' +
        '<button type="button" class="btn btn-secondary" onclick="startNewRecipe(\'paste\')">' + icon('clipboard') + 'Paste recipe</button>' +
      '</div>' +
    '</div>';

  if (weeks.length) {
    html += weeks.map(function (w) {
      return weekCardHtml(w, { readonly: editingId !== w.id, editDock: true });
    }).join('');
  } else {
    html += '<div class="empty-state">' +
      '<div class="empty-ic">' + icon('calendarDays') + '</div>' +
      '<h3>No active week plans yet</h3>' +
      '<p>Create a period, choose any start and end dates, then group the dishes you want (any number per group). Ended periods are archived automatically so you can look back anytime.</p>' +
      '<div class="empty-actions">' +
        '<button type="button" class="btn btn-primary" onclick="openWeekDateModal(\'add\')">' + icon('plus') + 'New period</button>' +
        '<a class="btn btn-secondary" href="#/recipes">' + icon('book') + 'Browse Recipes</a>' +
      '</div>' +
    '</div>';
  }

  if (archivedCount > 0) {
    html += '<div class="archive-callout">' +
      '<div class="archive-callout-main">' +
        '<span class="archive-callout-ic">' + icon('archive') + '</span>' +
        '<div><h3>Archive Timeline</h3><p>Archived periods: ' + archivedCount + '. View, edit, delete, or reuse them in a new period anytime.</p></div>' +
      '</div>' +
      '<a class="btn btn-secondary" href="#/archive">View Archive (' + archivedCount + ')' + icon('arrowRight') + '</a>' +
    '</div>';
  }

  html += '<p class="local-note">' + icon('lock') +
    '<span>Your data stays in this browser on this device and is never uploaded. Before switching devices or clearing browser data, export a backup.</span>' +
    '<button type="button" class="text-link" onclick="exportData()">Export backup</button>' +
  '</p>';

  html += '</section>';
  return html;
}

/* ============================================================
   页面：归档时间轴
   ============================================================ */
function viewArchive(focusId) {
  const weeks = archivedWeeks();
  if (ui.archiveEditId && !weeks.some(function (w) { return w.id === ui.archiveEditId; })) {
    ui.archiveEditId = null;
  }
  const editingId = ui.archiveEditId;
  const totalDishes = weeks.reduce(function (n, w) { return n + weekDishCount(w); }, 0);

  let html = '<section aria-labelledby="archiveTitle">' +
    '<div class="detail-topbar">' +
      '<a class="back-link" href="#/plan">' + icon('arrowLeft') + 'Back to Week Plan</a>' +
      '<div class="detail-actions">' +
        '<button type="button" class="btn btn-primary btn-sm" onclick="openWeekDateModal(\'add-archive\')">' + icon('plus') + 'Backfill</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" onclick="openWeekDateModal(\'add\')">' + icon('calendarDays') + 'New period</button>' +
      '</div>' +
    '</div>' +
    '<div class="page-hero">' +
      '<div class="page-hero-main">' +
        '<div class="eyebrow">Archive · Archive Timeline</div>' +
        // '<h1 class="page-title" id="archiveTitle">归档<span class="title-mark">时间轴</span></h1>' +
        '<p class="page-lead">When a period ends before today, it moves here from the Plan page automatically.</p>' +
      '</div>' +
    '</div>';

  if (!weeks.length) {
    html += '<div class="empty-state">' +
      '<div class="empty-ic">' + icon('archive') + '</div>' +
      '<h3>Your Archive Timeline is empty</h3>' +
      '<p>Once a period ends (end date before today), it will show up here automatically.<br>You can also backfill a past entry to save what you ate back then.</p>' +
      '<div class="empty-actions">' +
        '<button type="button" class="btn btn-primary" onclick="openWeekDateModal(\'add-archive\')">' + icon('plus') + 'Backfill archive entry</button>' +
        '<a class="btn btn-secondary" href="#/plan">' + icon('calendarDays') + 'Back to Week Plan</a>' +
      '</div>' +
    '</div>';
  } else {
    const groups = [];
    const byYear = {};
    weeks.forEach(function (w) {
      const y = yearOf(w.start);
      if (!byYear[y]) { byYear[y] = []; groups.push({ year: y, weeks: byYear[y] }); }
      byYear[y].push(w);
    });

    html += '<div class="archive-summary">' +
      '<span class="pill herb">' + icon('archive') + weeks.length + (weeks.length === 1 ? ' archived period' : ' archived periods') + '</span>' +
      '<span class="pill">' + icon('utensils') + totalDishes + (totalDishes === 1 ? ' dish saved' : ' dishes saved') + '</span>' +
      // '<span class="pill outline">可补录、编辑或删除归档记录</span>' +
    '</div>';

    html += '<div class="timeline">';
    groups.forEach(function (g) {
      html += '<div class="tl-year">' + esc(g.year) + '<span>· ' + g.weeks.length + (g.weeks.length === 1 ? ' period' : ' periods') + '</span></div>';
      g.weeks.forEach(function (w) {
        html += '<div class="tl-item" id="archive-item-' + escAttr(w.id) + '">' +
          weekCardHtml(w, { readonly: editingId !== w.id, focus: focusId === w.id }) +
        '</div>';
      });
    });
    html += '</div>';
  }

  html += '<p class="local-note">' + icon('info') + '<span>Archive entries are generated automatically from period dates, and you can also backfill, edit, or delete them manually. When backfilling, the end date must be before today; to plan this week or the future, use New period.</span></p>';
  html += '</section>';
  return html;
}

/* ============================================================
   日期弹窗（新建 / 修改周期）
   ============================================================ */
function nextSuggestedWeekStart() {
  const monday = startOfWeekISO(todayISO(), 1);
  const sunday = addDaysISO(monday, 6);
  const hasThisWeek = state.weeks.some(function (w) { return w.start === monday && w.end === sunday; });
  return hasThisWeek ? addDaysISO(monday, 7) : monday;
}

function validateWeekDraft() {
  const d = ui.dateModal;
  if (!d) return { ok: false, msg: 'Please select dates' };
  if (!isValidISO(d.start) || !isValidISO(d.end)) return { ok: false, msg: 'Please select both a start date and an end date' };
  if (d.start > d.end) return { ok: false, msg: 'End date cannot be earlier than start date' };
  if (d.mode === 'add-archive' && d.end >= todayISO()) {
    return { ok: false, msg: 'Archive entries must end before today; to plan this week or the future, use New period' };
  }
  const dup = state.weeks.find(function (w) { return w.id !== d.weekId && w.start === d.start && w.end === d.end; });
  if (dup) return { ok: false, msg: 'A period already exists for ' + rangeLabel(dup) + '. Pick different dates.' };
  return { ok: true, msg: '' };
}

function openWeekDateModal(mode, weekId) {
  let week = null;
  if (mode === 'edit' && weekId) week = getWeek(weekId);
  if (mode === 'edit' && !week) {
    showToast('This archive entry no longer exists', { tone: 'error' });
    return;
  }
  const isAddArchive = mode === 'add-archive';
  let start;
  let end;
  if (week) {
    start = week.start;
    end = week.end;
  } else if (isAddArchive) {
    const monday = startOfWeekISO(todayISO(), 1);
    start = addDaysISO(monday, -7);
    end = addDaysISO(monday, -1);
    let guard = 0;
    while (guard < 60 && state.weeks.some(function (w) { return w.start === start && w.end === end; })) {
      start = addDaysISO(start, -7);
      end = addDaysISO(end, -7);
      guard++;
    }
  } else {
    start = nextSuggestedWeekStart();
    end = addDaysISO(start, 6);
  }
  ui.dateModal = {
    mode: isAddArchive ? 'add-archive' : (week ? 'edit' : 'add'),
    weekId: week ? week.id : null,
    start: start,
    end: end,
    error: ''
  };
  renderDateModal();
}

function dateHintHtml() {
  const d = ui.dateModal;
  if (!d) return '';
  const check = validateWeekDraft();
  if (!check.ok) return icon('alert') + '<span>' + esc(check.msg) + '</span>';
  const isAddArchive = d.mode === 'add-archive';
  const status = weekStatusHint(d.start, d.end, isAddArchive);
  const archived = d.end < todayISO();
  const badge = isAddArchive ? 'Backfill' : (archived ? 'Will archive' : (d.start <= todayISO() ? 'Ongoing' : 'Future period'));
  return icon(archived ? 'archive' : 'calendar') +
    '<span><b>' + esc(dayCountLabel(d.start, d.end)) + ' · ' + badge + '</b>, ' + esc(status) + '</span>';
}

function renderDateModal() {
  const d = ui.dateModal;
  const root = $('#modalRoot');
  if (!d || !root) return;
  const isEdit = d.mode === 'edit';
  const isAddArchive = d.mode === 'add-archive';
  const check = validateWeekDraft();
  const today = todayISO();
  const monday = startOfWeekISO(today, 1);
  const presets = isAddArchive ? [
    { key: 'last', label: 'Last wk (Mon–Sun)', start: addDaysISO(monday, -7) },
    { key: 'prev2', label: '2 wks ago (Mon–Sun)', start: addDaysISO(monday, -14) },
    { key: 'prev4', label: '4 wks ago (Mon–Sun)', start: addDaysISO(monday, -28) }
  ] : [
    { key: 'this', label: 'This wk (Mon–Sun)', start: monday },
    { key: 'next', label: 'Next wk (Mon–Sun)', start: addDaysISO(monday, 7) },
    { key: 'rolling', label: 'Next 7 days', start: today }
  ];
  const kicker = isEdit ? 'Edit Period' : (isAddArchive ? 'Backfill Archive' : 'New Period');
  const title = isEdit ? 'Edit period dates' : (isAddArchive ? 'Backfill an archive entry' : 'New period');
  const sub = isAddArchive
    ? 'Pick a past period to add to the Archive Timeline; after saving you will be in edit mode and can add the dishes you had.'
    : 'Choose any start and end dates.';
  const note = isAddArchive
    ? 'Backfilled entries only appear in the Archive Timeline, and the end date must be before today. After saving you can add groups and dishes right away.'
    : 'If the end date is before today, this period goes straight to the Archive after saving and will not appear on the Plan page.';
  const saveLabel = isEdit ? 'Save dates' : (isAddArchive ? 'Backfill' : 'Create period');

  root.innerHTML =
    '<div class="modal-overlay" onclick="if(event.target===this) closeModal()">' +
      '<div class="modal-box narrow" role="dialog" aria-modal="true" aria-labelledby="dateModalTitle">' +
        '<div class="modal-head">' +
          '<div class="modal-head-main">' +
            '<div class="modal-kicker">' + kicker + '</div>' +
            '<h3 class="modal-title" id="dateModalTitle">' + title + '</h3>' +
            '<p class="modal-sub">' + sub + '</p>' +
          '</div>' +
          '<button type="button" class="modal-close" onclick="closeModal()" aria-label="Close">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<div class="date-form">' +
            '<div class="date-presets">' +
              '<span class="label">Quick select</span>' +
              presets.map(function (p) {
                return '<button type="button" class="preset-chip" onclick="applyWeekPreset(\'' + p.key + '\')">' + esc(p.label) + '</button>';
              }).join('') +
            '</div>' +
            '<div class="date-row">' +
              '<div class="field">' +
                '<label for="weekStartInput">Start date</label>' +
                '<input type="date" class="date-input" id="weekStartInput" value="' + escAttr(d.start) + '" onchange="onWeekDateInput(\'start\')" oninput="onWeekDateInput(\'start\')">' +
              '</div>' +
              '<div class="field">' +
                '<label for="weekEndInput">End date</label>' +
                '<input type="date" class="date-input" id="weekEndInput" value="' + escAttr(d.end) + '" onchange="onWeekDateInput(\'end\')" oninput="onWeekDateInput(\'end\')">' +
              '</div>' +
            '</div>' +
            '<p class="date-hint' + (check.ok ? '' : ' err') + '" id="dateHint" aria-live="polite">' + dateHintHtml() + '</p>' +
            '<p class="date-note">' + icon('info') + ' ' + note + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>' +
          '<button type="button" class="btn btn-primary" id="dateSaveBtn" onclick="saveWeekDateModal()"' + (check.ok ? '' : ' disabled') + '>' + icon('check') + saveLabel + '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  syncBodyLock();
}

function updateDateModalUI() {
  const d = ui.dateModal;
  if (!d) return;
  const hint = $('#dateHint');
  const btn = $('#dateSaveBtn');
  const check = validateWeekDraft();
  if (hint) {
    hint.className = 'date-hint' + (check.ok ? '' : ' err');
    hint.innerHTML = dateHintHtml();
  }
  if (btn) btn.disabled = !check.ok;
  const s = $('#weekStartInput');
  const e = $('#weekEndInput');
  if (s && s.value !== d.start) s.value = d.start;
  if (e && e.value !== d.end) e.value = d.end;
}

function onWeekDateInput(kind) {
  const d = ui.dateModal;
  if (!d) return;
  const sEl = $('#weekStartInput');
  const eEl = $('#weekEndInput');
  const start = sEl ? sEl.value : d.start;
  const end = eEl ? eEl.value : d.end;
  if (kind === 'start') {
    d.start = start;
    // 开始日期变化后，如果原结束日期早于新开始日期，自动补成 7 天周期
    if (isValidISO(start) && (!isValidISO(end) || end < start)) {
      d.end = addDaysISO(start, 6);
    } else {
      d.end = end;
    }
  } else {
    d.start = start;
    d.end = end;
  }
  updateDateModalUI();
}

function applyWeekPreset(key) {
  const d = ui.dateModal;
  if (!d) return;
  const today = todayISO();
  const monday = startOfWeekISO(today, 1);
  let start = today;
  if (key === 'this') start = monday;
  else if (key === 'next') start = addDaysISO(monday, 7);
  else if (key === 'last') start = addDaysISO(monday, -7);
  else if (key === 'prev2') start = addDaysISO(monday, -14);
  else if (key === 'prev4') start = addDaysISO(monday, -28);
  d.start = start;
  d.end = addDaysISO(start, 6);
  updateDateModalUI();
}

function saveWeekDateModal() {
  const d = ui.dateModal;
  if (!d) return;
  const check = validateWeekDraft();
  if (!check.ok) {
    updateDateModalUI();
    showToast(check.msg, { tone: 'error' });
    return;
  }
  const now = Date.now();
  const willArchive = d.end < todayISO();
  const isAddArchive = d.mode === 'add-archive';

  if (d.mode === 'edit' && d.weekId) {
    const week = getWeek(d.weekId);
    if (!week) {
      closeModal();
      showToast('This period no longer exists', { tone: 'error' });
      return;
    }
    const wasArchived = isArchivedWeek(week);
    const stillEditingArchive = wasArchived && ui.archiveEditId === week.id;
    const stillEditingPlan = !wasArchived && ui.planEditId === week.id;
    week.start = d.start;
    week.end = d.end;
    // 进入归档时所有分组默认勾选；从归档移回计划时恢复为默认未勾选
    if (!wasArchived && willArchive) {
      (week.rows || []).forEach(function (row) { if (row) row.checked = true; });
    } else if (wasArchived && !willArchive) {
      (week.rows || []).forEach(function (row) { if (row) delete row.checked; });
    }
    week.updatedAt = now;
    saveData();
    closeModal();
    if (willArchive) {
      if (ui.planEditId === week.id) ui.planEditId = null;
      if (stillEditingArchive) {
        navigate('#/archive/' + week.id);
        showToast('Archive dates updated to ' + rangeLabel(week), { tone: 'success' });
      } else {
        ui.archiveEditId = null;
        navigate('#/archive/' + week.id);
        showToast(wasArchived ? 'Dates updated; archive entry saved' : 'Dates updated; it ends before today, so it was archived automatically', { tone: 'info' });
      }
    } else if (stillEditingPlan) {
      ui.lastFreshWeekId = week.id;
      renderRoute({ keepScroll: true, animate: false });
      showToast('Period dates updated to ' + rangeLabel(week), { tone: 'success' });
    } else {
      if (ui.archiveEditId === week.id) ui.archiveEditId = null;
      ui.planEditId = null;
      ui.lastFreshWeekId = week.id;
      navigate('#/plan');
      showToast(wasArchived ? 'Dates updated; moved from Archive back to Week Plan' : 'Period dates updated to ' + rangeLabel(week), { tone: 'success' });
    }
    return;
  }

  const week = {
    id: uid('w'),
    start: d.start,
    end: d.end,
    rows: [createEmptyRow(willArchive)],
    createdAt: now,
    updatedAt: now
  };
  state.weeks.push(week);
  saveData();
  closeModal();
  if (willArchive) {
    ui.planEditId = null;
    ui.archiveEditId = week.id;
    navigate('#/archive/' + week.id);
    showToast(isAddArchive ? 'Archive entry backfilled; you can start adding dishes' : 'Period created; it ends before today so it was archived automatically, and you can keep editing', { tone: 'success' });
  } else {
    if (ui.archiveEditId) ui.archiveEditId = null;
    // 新建的周计划直接进入编辑模式，方便马上添加分组和菜品
    ui.planEditId = week.id;
    ui.lastFreshWeekId = week.id;
    navigate('#/plan');
    showToast('New period added. Start planning your dishes!', { tone: 'success' });
  }
}

/* ============================================================
   归档记录的编辑模式（补录 / 修改 / 删除）
   ============================================================ */
function startArchiveEdit(weekId) {
  const week = getWeek(weekId);
  if (!week) {
    showToast('This archive entry no longer exists', { tone: 'error' });
    return;
  }
  if (!isArchivedWeek(week)) {
    ui.archiveEditId = null;
    navigate('#/plan');
    return;
  }
  ui.archiveEditId = week.id;
  const target = '#/archive/' + week.id;
  if (location.hash === target) renderRoute({ keepScroll: true, animate: false });
  else navigate(target);
  showToast('Editing archive entry ' + rangeLabel(week) + '; changes save automatically', { tone: 'info', duration: 2600 });
}

function finishArchiveEdit() {
  const id = ui.archiveEditId;
  ui.archiveEditId = null;
  renderRoute({ keepScroll: true, animate: false });
  if (id) {
    const card = findWeekCardEl(id);
    if (card) {
      try { card.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
    }
  }
  showToast('Finished editing; archive entry saved', { tone: 'success' });
}

/* ============================================================
   本周计划的编辑模式（默认只读展示，点「编辑」进入）
   ============================================================ */
function startPlanEdit(weekId) {
  const week = getWeek(weekId);
  if (!week) {
    showToast('This period no longer exists', { tone: 'error' });
    return;
  }
  if (isArchivedWeek(week)) {
    ui.planEditId = null;
    navigate('#/archive/' + week.id);
    return;
  }
  ui.planEditId = week.id;
  if (ui.route && ui.route.name === 'plan') renderRoute({ keepScroll: true, animate: false });
  else navigate('#/plan');
  showToast('Editing period ' + rangeLabel(week) + '; changes save automatically', { tone: 'info', duration: 2600 });
}

function finishPlanEdit() {
  const id = ui.planEditId;
  ui.planEditId = null;
  renderRoute({ keepScroll: true, animate: false });
  if (id) {
    const card = findWeekCardEl(id);
    if (card) {
      try { card.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); } catch (e) { /* ignore */ }
    }
  }
  showToast('Finished editing; week plan saved', { tone: 'success' });
}

/* ============================================================
   周期与分组操作
   ============================================================ */
function cloneRowsForCopy(rows) {
  return (rows || []).map(function (row) {
    const src = row && Array.isArray(row.dishes) ? row.dishes : [];
    return {
      id: uid('rw'),
      dishes: src.filter(Boolean).map(function (d) {
        const rec = linkedRecipeOf(d);
        return { id: uid('d'), name: rec ? rec.name : (d.name || 'Unnamed dish'), recipeId: rec ? rec.id : null };
      })
    };
  });
}

function findFreeWeekStart(preferredStart) {
  let start = preferredStart;
  let guard = 0;
  while (guard < 300) {
    const end = addDaysISO(start, 6);
    const conflict = state.weeks.some(function (w) { return w.start === start && w.end === end; });
    if (!conflict) return start;
    start = addDaysISO(start, 7);
    guard++;
  }
  return preferredStart;
}

async function deleteWeek(weekId) {
  const week = getWeek(weekId);
  if (!week) return;
  const wasArchived = isArchivedWeek(week);
  const wasEditingArchive = ui.archiveEditId === weekId;
  const wasEditingPlan = ui.planEditId === weekId;
  const ok = await confirmDialog({
    title: wasArchived ? 'Delete this archive entry?' : 'Delete this period?',
    message: 'This also deletes ' + weekDishCount(week) + (weekDishCount(week) === 1 ? ' dish' : ' dishes') + ' in ' + rangeLabel(week) + '; recipes in your Recipe Library are unaffected.',
    confirmLabel: wasArchived ? 'Delete archive entry' : 'Delete period',
    danger: true
  });
  if (!ok) return;
  const current = getWeek(weekId);
  if (!current) return;
  const snapshot = cloneDeep(current);
  const at = state.weeks.indexOf(current);
  const onArchive = ui.route && ui.route.name === 'archive';
  if (ui.archiveEditId === weekId) ui.archiveEditId = null;
  if (ui.planEditId === weekId) ui.planEditId = null;
  state.weeks = state.weeks.filter(function (w) { return w.id !== weekId; });
  saveData();
  if (onArchive) {
    if (ui.route.weekId === weekId) navigate('#/archive');
    else renderRoute({ keepScroll: true, animate: false });
  } else {
    renderRoute({ keepScroll: true, animate: false });
  }
  showToast('Deleted ' + (wasArchived ? 'archive entry ' : 'period ') + rangeLabel(snapshot), {
    actionLabel: 'Undo',
    onAction: function () {
      if (getWeek(weekId)) return;
      state.weeks.splice(Math.min(at, state.weeks.length), 0, snapshot);
      saveData();
      if (isArchivedWeek(snapshot) && ui.route && ui.route.name === 'archive') {
        ui.archiveEditId = wasEditingArchive ? snapshot.id : null;
        ui.planEditId = null;
        navigate('#/archive/' + snapshot.id);
      } else {
        if (!isArchivedWeek(snapshot) && ui.route && ui.route.name === 'plan') {
          ui.planEditId = wasEditingPlan ? snapshot.id : null;
        }
        ui.lastFreshWeekId = snapshot.id;
        renderRoute({ keepScroll: true, animate: false });
      }
      showToast(wasArchived ? 'Archive entry restored' : 'Period restored', { tone: 'success' });
    }
  });
}

function duplicateWeek(weekId) {
  const src = getWeek(weekId);
  if (!src) return;
  const start = findFreeWeekStart(addDaysISO(src.end, 1));
  const end = addDaysISO(start, 6);
  const now = Date.now();
  const copy = { id: uid('w'), start: start, end: end, rows: cloneRowsForCopy(src.rows), createdAt: now, updatedAt: now };
  state.weeks.push(copy);
  saveData();
  if (isArchivedWeek(copy)) {
    ui.planEditId = null;
    navigate('#/archive/' + copy.id);
    showToast('Copied to ' + rangeLabel(copy) + ' (ends before today, so it was archived automatically)', { tone: 'info' });
  } else {
    ui.planEditId = null;
    ui.lastFreshWeekId = copy.id;
    navigate('#/plan');
    showToast('Copied as a new period: ' + rangeLabel(copy), { tone: 'success' });
  }
}

function reuseArchivedWeek(weekId) {
  const src = getWeek(weekId);
  if (!src) return;
  const active = activeWeeks();
  let preferred = startOfWeekISO(todayISO(), 1);
  if (active.length) preferred = addDaysISO(active[active.length - 1].end, 1);
  const start = findFreeWeekStart(preferred);
  const end = addDaysISO(start, 6);
  const now = Date.now();
  const copy = { id: uid('w'), start: start, end: end, rows: cloneRowsForCopy(src.rows), createdAt: now, updatedAt: now };
  state.weeks.push(copy);
  saveData();
  ui.planEditId = null;
  ui.lastFreshWeekId = copy.id;
  navigate('#/plan');
  showToast('Reused ' + rangeLabel(src) + ' as ' + rangeLabel(copy), { tone: 'success', actionLabel: 'Undo', onAction: function () {
    const w = getWeek(copy.id);
    if (!w) return;
    state.weeks = state.weeks.filter(function (x) { return x.id !== copy.id; });
    saveData();
    renderRoute({ keepScroll: true, animate: false });
    showToast('Reuse undone', { tone: 'info' });
  } });
}

/* 统一的 rows 变更提交：保存 → 重绘 → 可撤销 Toast */
function commitRows(weekId, mutate, opts) {
  const o = opts || {};
  const week = getWeek(weekId);
  if (!week) return false;
  if (!Array.isArray(week.rows)) week.rows = [];
  const prevRows = cloneDeep(week.rows);
  const prevUpdatedAt = week.updatedAt;
  if (mutate(week) === false) return false;
  week.updatedAt = Date.now();
  if (typeof o.beforeRender === 'function') o.beforeRender();
  saveData();
  renderRoute({ keepScroll: true, animate: false });
  if (typeof o.afterRender === 'function') o.afterRender();
  const message = typeof o.message === 'function' ? o.message() : o.message;
  if (message) {
    showToast(message, {
      tone: 'success',
      actionLabel: 'Undo',
      onAction: function () {
        const w = getWeek(weekId);
        if (!w) return;
        w.rows = cloneDeep(prevRows);
        w.updatedAt = prevUpdatedAt;
        saveData();
        renderRoute({ keepScroll: true, animate: false });
        if (typeof o.afterUndo === 'function') o.afterUndo();
        showToast(typeof o.undoMessage === 'function' ? o.undoMessage() : (o.undoMessage || 'Undone'), { tone: 'success' });
      }
    });
  }
  return true;
}

function addRow(weekId) {
  const week = getWeek(weekId);
  if (!week) return;
  if (!Array.isArray(week.rows)) week.rows = [];
  // 归档（以及补录中的归档）新增分组默认为已勾选
  const row = createEmptyRow(isArchivedWeek(week));
  week.rows.push(row);
  week.updatedAt = Date.now();
  saveData();
  renderRoute({ keepScroll: true, animate: false });
  const rowEl = $$('.pair-row').find(function (el) { return el.dataset.rowId === row.id; });
  if (rowEl) {
    const btn = $('.slot-add', rowEl);
    // 手机端有固定在底部的编辑操作栏：把新分组滚到操作栏上方，避免「加菜」被挡住
    const dock = $('.plan-edit-dock');
    const dockRect = dock ? dock.getBoundingClientRect() : null;
    const visibleBottom = dockRect && dockRect.height > 0 ? dockRect.top : window.innerHeight;
    const rect = rowEl.getBoundingClientRect();
    if (rect.bottom > visibleBottom - 12) {
      try { window.scrollBy({ top: rect.bottom - visibleBottom + 12, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); } catch (e) { window.scrollBy(0, rect.bottom - visibleBottom + 12); }
    } else if (rect.top < 72) {
      try { window.scrollBy({ top: rect.top - 84, behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); } catch (e2) { window.scrollBy(0, rect.top - 84); }
    }
    if (btn) {
      try { btn.focus({ preventScroll: true }); } catch (e3) { btn.focus(); }
    }
  }
}

async function removeRow(weekId, rowId) {
  const week = getWeek(weekId);
  if (!week) return;
  const idx = week.rows.findIndex(function (r) { return r.id === rowId; });
  if (idx < 0) return;
  const dishCount = (week.rows[idx].dishes || []).filter(Boolean).length;
  const ok = await confirmDialog({
    title: 'Delete Group ' + (idx + 1) + '?',
    message: 'This removes the group' + (dishCount ? ' and its ' + dishCount + (dishCount === 1 ? ' dish' : ' dishes') : '') + ' from ' + rangeLabel(week) + '. Recipes in your Recipe Library are unaffected.',
    confirmLabel: 'Delete group',
    danger: true
  });
  if (!ok) return;
  let removedIndex = -1;
  const done = commitRows(weekId, function (w) {
    const i = w.rows.findIndex(function (r) { return r.id === rowId; });
    if (i < 0) return false;
    removedIndex = i;
    w.rows.splice(i, 1);
    return true;
  }, {
    message: function () { return 'Deleted group ' + (removedIndex + 1); },
    undoMessage: 'Group restored',
    afterUndo: null
  });
  // 撤销时 commitRows 的快照就是删除前的 rows，已经能完整恢复
  void done;
}

async function removeDish(weekId, rowId, slot) {
  const week = getWeek(weekId);
  if (!week) return;
  const rowIdx = (week.rows || []).findIndex(function (r) { return r.id === rowId; });
  const row = week.rows[rowIdx];
  const dish = row && Array.isArray(row.dishes) ? row.dishes[slot] : null;
  if (!dish) return;
  const ok = await confirmDialog({
    title: 'Remove "' + dishDisplayName(dish) + '"?',
    message: 'It will be removed from Group ' + (rowIdx + 1) + ' in ' + rangeLabel(week) + '. Recipes in your Recipe Library are unaffected.',
    confirmLabel: 'Remove dish',
    danger: true
  });
  if (!ok) return;
  let removedName = '';
  const done = commitRows(weekId, function (w) {
    const r = w.rows.find(function (x) { return x.id === rowId; });
    if (!r || !Array.isArray(r.dishes) || !r.dishes[slot]) return false;
    removedName = dishDisplayName(r.dishes[slot]);
    r.dishes.splice(slot, 1);
    return true;
  }, {
    message: function () { return 'Removed "' + removedName + '" from the plan'; },
    undoMessage: function () { return 'Restored "' + removedName + '"'; }
  });
  void done;
}

function focusRowHandle(rowId) {
  const el = $$('.pair-row').find(function (row) { return row.dataset.rowId === rowId; });
  if (!el) return;
  const handle = $('.row-handle', el);
  if (handle) {
    try { handle.focus({ preventScroll: true }); } catch (e) { handle.focus(); }
  }
}

function focusDishHandle(dishId) {
  const chip = $$('.dish-chip').find(function (el) { return el.dataset.dishId === dishId; });
  if (!chip) return;
  const handle = $('.dish-handle', chip);
  if (handle) {
    try { handle.focus({ preventScroll: true }); } catch (e) { handle.focus(); }
  }
}

/* ---------- 键盘方向键换位 ---------- */
function onPlanReorderKeydown(e) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (planDragState && planDragState.active) return;
  const t = e.target;
  if (!t || !t.closest) return;

  const rowHandle = t.closest('.row-handle[data-drag-row]');
  if (rowHandle && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    moveRowBy(rowHandle.dataset.weekId, rowHandle.dataset.rowId, e.key === 'ArrowUp' ? -1 : 1);
    return;
  }

  const dishHandle = t.closest('.dish-handle[data-drag-dish]');
  if (dishHandle && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    const chip = dishHandle.closest('.dish-chip');
    if (!chip) return;
    e.preventDefault();
    moveDishByKey(chip.dataset.weekId, chip.dataset.rowId, Number(chip.dataset.slot), e.key);
  }
}

function moveRowBy(weekId, rowId, delta) {
  const week = getWeek(weekId);
  if (!week || !Array.isArray(week.rows)) return;
  const from = week.rows.findIndex(function (r) { return r.id === rowId; });
  if (from < 0) return;
  const to = from + delta;
  if (to < 0) { showToast('Already the first group', { tone: 'info', duration: 1600 }); return; }
  if (to >= week.rows.length) { showToast('Already the last group', { tone: 'info', duration: 1600 }); return; }
  commitRows(weekId, function (w) {
    const i = w.rows.findIndex(function (r) { return r.id === rowId; });
    if (i < 0 || i + delta < 0 || i + delta >= w.rows.length) return false;
    const moved = w.rows.splice(i, 1)[0];
    w.rows.splice(i + delta, 0, moved);
    return true;
  }, {
    message: (delta < 0 ? 'Moved up to ' : 'Moved down to ') + 'Group ' + (to + 1),
    undoMessage: 'Move undone',
    afterRender: function () { focusRowHandle(rowId); }
  });
}

function moveDishByKey(weekId, rowId, slot, key) {
  const week = getWeek(weekId);
  if (!week || !Array.isArray(week.rows)) return;
  const fromRowIdx = week.rows.findIndex(function (r) { return r.id === rowId; });
  if (fromRowIdx < 0) return;
  const fromRow = week.rows[fromRowIdx];
  const fromDishes = Array.isArray(fromRow.dishes) ? fromRow.dishes : [];
  const dish = fromDishes[slot];
  if (!dish) return;

  let targetRowIdx = fromRowIdx;
  let targetSlot = slot;
  if (key === 'ArrowLeft') {
    if (slot <= 0) { showToast('Already the first dish in this group', { tone: 'info', duration: 1600 }); return; }
    targetSlot = slot - 1;
  } else if (key === 'ArrowRight') {
    if (slot >= fromDishes.length - 1) { showToast('Already the last dish in this group', { tone: 'info', duration: 1600 }); return; }
    targetSlot = slot + 1;
  } else if (key === 'ArrowUp') {
    if (fromRowIdx === 0) { showToast('Already in the first group; cannot move up', { tone: 'info', duration: 1600 }); return; }
    targetRowIdx = fromRowIdx - 1;
  } else if (key === 'ArrowDown') {
    if (fromRowIdx === week.rows.length - 1) { showToast('Already in the last group; cannot move down', { tone: 'info', duration: 1600 }); return; }
    targetRowIdx = fromRowIdx + 1;
  } else {
    return;
  }

  const targetRow = week.rows[targetRowIdx];
  const targetDishes = Array.isArray(targetRow.dishes) ? targetRow.dishes : [];
  const targetDish = targetRowIdx === fromRowIdx ? targetDishes[targetSlot] : (targetDishes[targetSlot] || null);
  const mode = (targetRowIdx !== fromRowIdx && !targetDishes[targetSlot]) ? 'move' : 'swap';
  const movedName = dishDisplayName(dish);
  const targetName = targetDish ? dishDisplayName(targetDish) : '';
  const movedId = dish.id;

  commitRows(weekId, function (w) {
    const a = w.rows[fromRowIdx];
    const b = w.rows[targetRowIdx];
    if (!a || !b || !Array.isArray(a.dishes) || !a.dishes[slot]) return false;
    if (!Array.isArray(b.dishes)) b.dishes = [];
    if (a === b) {
      if (!b.dishes[targetSlot]) return false;
      const tmp = a.dishes[slot];
      a.dishes[slot] = b.dishes[targetSlot];
      b.dishes[targetSlot] = tmp;
      return true;
    }
    if (mode === 'swap') {
      if (!b.dishes[targetSlot]) return false;
      const moved = a.dishes[slot];
      const dst = b.dishes[targetSlot];
      a.dishes[slot] = dst;
      b.dishes[targetSlot] = moved;
      return true;
    }
    // 目标组没有对应位置的菜：把菜移进目标组，追加到末尾
    const moved = a.dishes.splice(slot, 1)[0];
    b.dishes.push(moved);
    return true;
  }, {
    beforeRender: function () { ui.pendingFocusDishId = movedId; },
    afterRender: function () { focusDishHandle(movedId); },
    message: targetDish
      ? 'Swapped "' + movedName + '" and "' + targetName + '"'
      : (targetRowIdx === fromRowIdx ? 'Adjusted the position of "' + movedName + '"' : 'Moved "' + movedName + '" to Group ' + (targetRowIdx + 1)),
    undoMessage: 'Move undone'
  });
}

/* ============================================================
   选菜弹窗（模糊搜索食谱 + 新建入口）
   ============================================================ */
function pickerWeekContext(picker) {
  const week = picker ? getWeek(picker.weekId) : null;
  if (!week) return null;
  const rowIndex = (week.rows || []).findIndex(function (r) { return r.id === picker.rowId; });
  if (rowIndex < 0) return null;
  const row = week.rows[rowIndex];
  return { week: week, row: row, rowIndex: rowIndex };
}

function pickerQueryName(p) {
  return String((p && p.query) || '').trim().replace(/\s+/g, ' ');
}

function pickerModel() {
  const p = ui.picker;
  if (!p) return { recipes: [], actions: [], queryName: '', hasExact: false };
  const q = pickerQueryName(p);
  const recipes = q
    ? rankRecipes(q, Math.max(12, state.recipes.length)).map(function (entry) { return entry.recipe; })
    : state.recipes.slice();
  // 精确命中已有食谱时只展示匹配结果，不再提示新建 / 存为文本
  const hasExact = !!q && state.recipes.some(function (r) { return normText(r.name) === normText(q); });
  const actions = (q && !hasExact)
    ? [{ type: 'create', name: q }, { type: 'plain', name: q }]
    : [];
  return { recipes: recipes, actions: actions, queryName: q, hasExact: hasExact };
}

function pickerFlatItems() {
  const model = pickerModel();
  const items = model.recipes.map(function (r, i) { return { type: 'recipe', recipe: r, index: i }; });
  model.actions.forEach(function (a) { items.push({ type: a.type, name: a.name, index: items.length }); });
  return items;
}

function pickerActionHtml(item, idx, on) {
  const isCreate = item.type === 'create';
  const cls = 'picker-option action ' + (isCreate ? 'create' : 'plain') + (on ? ' active' : '');
  const title = isCreate
    ? 'New recipe "' + esc(item.name) + '"'
    : 'Save as plain text "' + esc(item.name) + '"';
  const sub = isCreate
    ? 'Open the new recipe page, fill in ingredients and steps; it joins this group after saving'
    : 'Just adds the dish name to this group without linking a recipe; tap it later to add a recipe';
  const pill = isCreate ? '<span class="pill accent">New</span>' : '<span class="pill">Plain text</span>';
  return '<button type="button" class="' + cls + '" role="option" aria-selected="' + (on ? 'true' : 'false') + '" data-picker-idx="' + idx + '" onclick="pickDishAt(' + idx + ')" onmouseenter="setPickerActive(' + idx + ', false)">' +
    '<span class="mini-tile">' + icon(isCreate ? 'plus' : 'edit') + '</span>' +
    '<span class="po-main"><span class="po-name">' + title + '</span><span class="po-sub">' + sub + '</span></span>' +
    '<span class="po-meta">' + pill + '<span class="picker-enter">' + icon('arrowRight') + '</span></span>' +
  '</button>';
}

function pickerListHtml() {
  const p = ui.picker;
  if (!p) return '';
  const model = pickerModel();
  const q = model.queryName;
  const items = pickerFlatItems();
  if (!items.length) {
    return '<div class="picker-empty">Your Recipe Library is empty.<br>Type a dish name above; if nothing matches, you can <b>add a new recipe</b> or <b>save as plain text</b>.</div>';
  }
  const active = Math.max(0, Math.min(p.activeIndex || 0, items.length - 1));
  let html = '';
  if (!q) {
    html += '<div class="picker-group-label" aria-hidden="true">From your recipes</div>';
  } else if (model.recipes.length) {
    html += '<div class="picker-group-label" aria-hidden="true">Matches · ' + model.recipes.length + '</div>';
  } else {
    html += '<div class="picker-empty match-empty">No recipes match "<b>' + esc(q) + '</b>".<br>You can add a new recipe, or save it as plain text for now.</div>';
  }
  model.recipes.forEach(function (r, idx) {
    const on = idx === active;
    const sub = [];
    if (r.time) sub.push(r.time);
    if (r.servings) sub.push(r.servings);
    if (r.ingredients && r.ingredients.length) sub.push(r.ingredients.length + (r.ingredients.length === 1 ? ' ingredient' : ' ingredients'));
    if (!sub.length) sub.push('Click to add to this group');
    html += '<button type="button" class="picker-option' + (on ? ' active' : '') + '" role="option" aria-selected="' + (on ? 'true' : 'false') + '" data-picker-idx="' + idx + '" onclick="pickDishAt(' + idx + ')" onmouseenter="setPickerActive(' + idx + ', false)">' +
      '<span class="mini-tile ' + recipeToneClass(r) + '">' + esc(recipeGlyphChar(r.name)) + '</span>' +
      '<span class="po-main"><span class="po-name">' + (q ? highlightText(r.name, q) : esc(r.name)) + '</span><span class="po-sub">' + esc(sub.join(' · ')) + '</span></span>' +
      '<span class="po-meta">' + (r.tags && r.tags.length ? '<span class="pill">' + esc(r.tags[0]) + '</span>' : '') + '<span class="picker-enter">' + icon('arrowRight') + '</span></span>' +
    '</button>';
  });
  if (model.actions.length) {
    if (model.recipes.length) {
      html += '<div class="picker-group-label action-sep" aria-hidden="true">None of these?</div>';
    }
    model.actions.forEach(function (a, i) {
      const idx = model.recipes.length + i;
      html += pickerActionHtml(a, idx, idx === active);
    });
  }
  return html;
}

function pickerContextText() {
  const ctx = pickerWeekContext(ui.picker);
  if (!ctx) return '';
  return 'Add to ' + rangeLabel(ctx.week) + ' · Group ' + (ctx.rowIndex + 1);
}

function updatePickerList() {
  const p = ui.picker;
  if (!p) return;
  const list = $('#pickerList');
  const clear = $('#pickerClear');
  const footCtx = $('#pickerContext');
  if (list) list.innerHTML = pickerListHtml();
  if (clear) clear.classList.toggle('show', !!p.query);
  if (footCtx) footCtx.innerHTML = '<span class="dot"></span>' + esc(pickerContextText());
}

function openPicker(weekId, rowId) {
  const week = getWeek(weekId);
  if (!week || !Array.isArray(week.rows)) return;
  const row = week.rows.find(function (r) { return r.id === rowId; });
  if (!row) return;
  ui.picker = { weekId: weekId, rowId: rowId, query: '', activeIndex: 0 };
  const root = $('#modalRoot');
  if (!root) return;
  root.innerHTML =
    '<div class="modal-overlay" onclick="if(event.target===this) closeModal()">' +
      '<div class="modal-box picker-box" role="dialog" aria-modal="true" aria-labelledby="pickerTitle">' +
        '<div class="modal-head">' +
          '<div class="modal-head-main">' +
            '<div class="modal-kicker">Add a Dish</div>' +
            '<h3 class="modal-title" id="pickerTitle">Add a dish</h3>' +
            '<p class="modal-sub">Type a dish name and we will fuzzy-match your Recipe Library; if nothing matches, you can add a new recipe or save it as plain text.</p>' +
          '</div>' +
          '<button type="button" class="modal-close" onclick="closeModal()" aria-label="Close">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<div class="picker-search">' +
            icon('search') +
            '<input type="text" id="pickerInput" placeholder="Type a dish name, e.g. 番茄炒蛋…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="60" enterkeyhint="done" aria-label="Type a dish name to fuzzy-match recipes" aria-controls="pickerList" oninput="onPickerInput(this.value)" onkeydown="onPickerKeydown(event)">' +
            '<button type="button" class="picker-clear" id="pickerClear" onclick="clearPickerSearch()" aria-label="Clear input" title="Clear input">' + icon('x') + '</button>' +
          '</div>' +
          '<div class="picker-list" id="pickerList" role="listbox" aria-label="Matching recipes and actions">' + pickerListHtml() + '</div>' +
          '<div class="picker-foot">' +
            '<span class="picker-context" id="pickerContext"><span class="dot"></span>' + esc(pickerContextText()) + '</span>' +
            '<span class="picker-keys"><kbd>↑</kbd><kbd>↓</kbd> Select <kbd>Enter</kbd> Confirm <kbd>Esc</kbd> Close</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  syncBodyLock();
  const input = $('#pickerInput');
  if (input) {
    try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
  }
}

function onPickerInput(value) {
  const p = ui.picker;
  if (!p) return;
  p.query = String(value || '');
  p.activeIndex = 0;
  updatePickerList();
  const list = $('#pickerList');
  if (list) list.scrollTop = 0;
}

function clearPickerSearch() {
  const p = ui.picker;
  if (!p) return;
  p.query = '';
  p.activeIndex = 0;
  const input = $('#pickerInput');
  if (input) { input.value = ''; input.focus(); }
  updatePickerList();
  const list = $('#pickerList');
  if (list) list.scrollTop = 0;
}

function setPickerActive(idx, scroll) {
  const p = ui.picker;
  if (!p) return;
  const items = pickerFlatItems();
  if (!items.length) return;
  const clamped = Math.max(0, Math.min(idx, items.length - 1));
  p.activeIndex = clamped;
  $$('#pickerList .picker-option').forEach(function (el, i) {
    const on = i === clamped;
    el.classList.toggle('active', on);
    el.setAttribute('aria-selected', on ? 'true' : 'false');
    if (on && scroll !== false) {
      try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
    }
  });
}

function onPickerKeydown(e) {
  if (e.isComposing || e.keyCode === 229) return;
  const p = ui.picker;
  if (!p) return;
  const items = pickerFlatItems();
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (!items.length) return;
    setPickerActive(((p.activeIndex || 0) + 1) % items.length, true);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (!items.length) return;
    setPickerActive(((p.activeIndex || 0) - 1 + items.length) % items.length, true);
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (!items.length) return;
    pickDishAt(Math.max(0, Math.min(p.activeIndex || 0, items.length - 1)));
  }
}

function pickDishAt(idx) {
  const p = ui.picker;
  if (!p) return;
  const items = pickerFlatItems();
  const item = items[idx];
  if (!item) return;
  if (item.type === 'create') {
    createRecipeFromPicker();
    return;
  }
  if (item.type === 'plain') {
    savePlainDishFromPicker();
    return;
  }
  const ctx = pickerWeekContext(p);
  if (!ctx) { closeModal(); showToast('This spot no longer exists; reopen the Add dish panel', { tone: 'error' }); return; }
  const recipe = item.recipe;
  const dish = { id: uid('d'), name: recipe.name, recipeId: recipe.id };
  if (!Array.isArray(ctx.row.dishes)) ctx.row.dishes = [];
  ctx.row.dishes.push(dish);
  ctx.week.updatedAt = Date.now();
  closeModal();
  saveData();
  ui.pendingFocusDishId = dish.id;
  renderRoute({ keepScroll: true, animate: false });
  showToast('Added "' + recipe.name + '" to ' + rangeLabel(ctx.week) + ' · Group ' + (ctx.rowIndex + 1), {
    tone: 'success',
    actionLabel: 'View recipe',
    onAction: function () { navigate('#/recipe/' + recipe.id); }
  });
}

function createRecipeFromPicker() {
  const p = ui.picker;
  if (!p) return;
  const name = pickerQueryName(p);
  if (!name) return;
  ui.newRecipePreset = {
    name: name.slice(0, 60),
    link: { weekId: p.weekId, rowId: p.rowId }
  };
  ui.editorPreferredTab = 'paste';
  closeModal();
  navigate('#/recipes/new');
}

function savePlainDishFromPicker() {
  const p = ui.picker;
  if (!p) return;
  const name = pickerQueryName(p);
  if (!name) return;
  const ctx = pickerWeekContext(p);
  if (!ctx) { closeModal(); showToast('This spot no longer exists; reopen the Add dish panel', { tone: 'error' }); return; }
  const dish = { id: uid('d'), name: name.slice(0, 60), recipeId: null };
  if (!Array.isArray(ctx.row.dishes)) ctx.row.dishes = [];
  ctx.row.dishes.push(dish);
  ctx.week.updatedAt = Date.now();
  closeModal();
  saveData();
  ui.pendingFocusDishId = dish.id;
  renderRoute({ keepScroll: true, animate: false });
  showToast('Added "' + dish.name + '" as plain text to ' + rangeLabel(ctx.week) + ' · Group ' + (ctx.rowIndex + 1), { tone: 'success' });
}

/* ============================================================
   计划页内跳转
   ============================================================ */
function findDishAt(weekId, rowId, slot) {
  const week = getWeek(weekId);
  if (!week) return null;
  const rowIndex = (week.rows || []).findIndex(function (r) { return r.id === rowId; });
  if (rowIndex < 0) return null;
  const row = week.rows[rowIndex];
  const dish = row.dishes ? row.dishes[slot] : null;
  if (!dish) return null;
  return { week: week, row: row, rowIndex: rowIndex, slot: slot, dish: dish };
}

function openDishFromPlan(weekId, rowId, slot) {
  const ctx = findDishAt(weekId, rowId, slot);
  if (!ctx) return;
  const recipe = linkedRecipeOf(ctx.dish);
  if (recipe) {
    navigate('#/recipe/' + recipe.id);
    return;
  }
  // 还没关联食谱的菜：带着菜名去新建，保存后自动关联并排回原来的组
  ui.newRecipePreset = {
    name: dishDisplayName(ctx.dish),
    link: { weekId: weekId, rowId: rowId, dishId: ctx.dish.id }
  };
  ui.editorPreferredTab = 'paste';
  navigate('#/recipes/new');
}

/* ============================================================
   拖拽：Pointer Events 自定义实现（鼠标 / 触摸 / 触控笔通用）
   ============================================================ */
let planDragState = null;

function initPlanInteractions() {
  document.addEventListener('pointerdown', onPlanPointerDown);
  window.addEventListener('pointermove', onPlanPointerMove, { passive: false });
  window.addEventListener('pointerup', onPlanPointerUp);
  window.addEventListener('pointercancel', onPlanPointerCancel);
  document.addEventListener('keydown', onPlanReorderKeydown);
}

function onPlanPointerDown(e) {
  if (planDragState) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const target = e.target;
  if (!target || !target.closest) return;
  const handle = target.closest('[data-drag-row], [data-drag-dish]');
  if (!handle) return;
  const row = handle.closest('.pair-row');
  if (!row || row.classList.contains('readonly')) return;
  const weekId = row.dataset.weekId;
  if (!weekId) return;
  const isDish = handle.hasAttribute('data-drag-dish');

  if (isDish) {
    const chip = handle.closest('.dish-chip');
    if (!chip) return;
    planDragState = {
      type: 'dish',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      pointerX: e.clientX,
      pointerY: e.clientY,
      active: false,
      weekId: weekId,
      rowId: chip.dataset.rowId,
      slot: Number(chip.dataset.slot),
      dishId: chip.dataset.dishId,
      sourceRow: row,
      sourceEl: chip,
      ghost: null,
      drop: null,
      dropEl: null,
      dropCls: '',
      offsetX: 0,
      offsetY: 0
    };
  } else {
    planDragState = {
      type: 'row',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      pointerX: e.clientX,
      pointerY: e.clientY,
      active: false,
      weekId: weekId,
      rowId: row.dataset.rowId,
      slot: -1,
      dishId: '',
      sourceRow: row,
      sourceEl: row,
      ghost: null,
      drop: null,
      dropEl: null,
      dropCls: '',
      offsetX: 0,
      offsetY: 0
    };
  }
}

function startPlanDrag(st) {
  const rect = st.sourceEl.getBoundingClientRect();
  st.offsetX = Math.max(0, Math.min(rect.width, st.startX - rect.left));
  st.offsetY = Math.max(0, Math.min(rect.height, st.startY - rect.top));
  st.active = true;

  const ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.style.width = rect.width + 'px';

  const badge = document.createElement('span');
  badge.className = 'ghost-badge';
  badge.textContent = st.type === 'row' ? 'Moving group' : 'Moving dish';

  const clone = st.sourceEl.cloneNode(true);
  clone.removeAttribute('data-dish-id');
  clone.removeAttribute('data-week-id');
  clone.removeAttribute('data-row-id');
  clone.removeAttribute('data-slot');
  clone.removeAttribute('data-add-slot');
  Array.prototype.forEach.call(clone.querySelectorAll('[data-dish-id],[data-week-id],[data-row-id],[data-slot],[data-add-slot],[id]'), function (el) {
    el.removeAttribute('data-dish-id');
    el.removeAttribute('data-week-id');
    el.removeAttribute('data-row-id');
    el.removeAttribute('data-slot');
    el.removeAttribute('data-add-slot');
    el.removeAttribute('id');
  });

  if (st.type === 'row') {
    clone.classList.remove('dragging', 'drop-before', 'drop-after');
    ghost.appendChild(clone);
    st.sourceEl.classList.add('dragging');
  } else {
    clone.classList.remove('drag-source');
    clone.style.width = '100%';
    ghost.appendChild(clone);
    st.sourceEl.classList.add('drag-source');
  }
  ghost.appendChild(badge);
  document.body.appendChild(ghost);
  st.ghost = ghost;

  document.body.classList.add('is-dragging');
  positionPlanGhost(st);
  if (navigator.vibrate) { try { navigator.vibrate(10); } catch (e) { /* ignore */ } }
}

function positionPlanGhost(st) {
  if (!st.ghost) return;
  const x = st.pointerX - st.offsetX;
  const y = st.pointerY - st.offsetY;
  st.ghost.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
}

function updatePlanDropTarget(st) {
  if (st.dropEl) {
    st.dropEl.classList.remove(st.dropCls);
    st.dropEl = null;
    st.dropCls = '';
    st.drop = null;
  }
  const el = document.elementFromPoint(st.pointerX, st.pointerY);
  if (!el || !el.closest) return;

  if (st.type === 'row') {
    const row = el.closest('.pair-row');
    if (!row || row === st.sourceEl || row.classList.contains('readonly')) return;
    if (row.dataset.weekId !== st.weekId) return;
    const rect = row.getBoundingClientRect();
    const after = st.pointerY > rect.top + rect.height / 2;
    const cls = after ? 'drop-after' : 'drop-before';
    row.classList.add(cls);
    st.dropEl = row;
    st.dropCls = cls;
    st.drop = { type: 'row', rowId: row.dataset.rowId, position: after ? 'after' : 'before' };
    return;
  }

  const slot = el.closest('.slot');
  if (!slot) return;
  const row = slot.closest('.pair-row');
  if (!row || row.dataset.weekId !== st.weekId) return;
  if (slot.hasAttribute('data-add-slot')) {
    // 拖到另一组（或本组末尾）的「加菜」槽：把菜追加进该组
    const week = getWeek(st.weekId);
    const targetRow = week && (week.rows || []).find(function (r) { return r.id === row.dataset.rowId; });
    const dishes = targetRow && Array.isArray(targetRow.dishes) ? targetRow.dishes : [];
    const alreadyLast = row.dataset.rowId === st.rowId && st.slot === dishes.length - 1;
    if (alreadyLast) return;
    slot.classList.add('drop-target');
    st.dropEl = slot;
    st.dropCls = 'drop-target';
    st.drop = { type: 'dish', rowId: row.dataset.rowId, add: true };
    return;
  }
  const targetSlot = Number(slot.dataset.slot);
  if (!(row.dataset.rowId === st.rowId && targetSlot === st.slot)) {
    slot.classList.add('drop-target');
    st.dropEl = slot;
    st.dropCls = 'drop-target';
    st.drop = { type: 'dish', rowId: row.dataset.rowId, slot: targetSlot };
  }
}

function onPlanPointerMove(e) {
  const st = planDragState;
  if (!st || e.pointerId !== st.pointerId) return;
  if (!st.active) {
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
    startPlanDrag(st);
  }
  if (!st.active) return;
  if (e.cancelable) e.preventDefault();
  st.pointerX = e.clientX;
  st.pointerY = e.clientY;
  positionPlanGhost(st);
  updatePlanDropTarget(st);
}

function endPlanDrag(st) {
  if (!st) return null;
  const drop = st.drop;
  if (st.ghost && st.ghost.parentNode) st.ghost.parentNode.removeChild(st.ghost);
  if (st.dropEl) st.dropEl.classList.remove(st.dropCls);
  if (st.type === 'row') st.sourceEl.classList.remove('dragging');
  else st.sourceEl.classList.remove('drag-source');
  document.body.classList.remove('is-dragging');
  planDragState = null;
  return drop;
}

function onPlanPointerUp(e) {
  const st = planDragState;
  if (!st || e.pointerId !== st.pointerId) return;
  if (!st.active) {
    planDragState = null;
    return;
  }
  st.pointerX = e.clientX;
  st.pointerY = e.clientY;
  updatePlanDropTarget(st);
  const info = {
    type: st.type,
    weekId: st.weekId,
    rowId: st.rowId,
    slot: st.slot,
    dishId: st.dishId
  };
  const drop = endPlanDrag(st);
  if (drop) performPlanDrop(info, drop);
}

function onPlanPointerCancel(e) {
  const st = planDragState;
  if (!st || e.pointerId !== st.pointerId) return;
  if (st.active) endPlanDrag(st);
  else planDragState = null;
}

function cancelActiveDrag() {
  if (typeof cancelStepDrag === 'function') cancelStepDrag();
  if (planDragState) {
    if (planDragState.active) endPlanDrag(planDragState);
    else planDragState = null;
  }
  $$('.drag-ghost').forEach(function (el) { el.remove(); });
  document.body.classList.remove('is-dragging');
  $$('.pair-row.dragging').forEach(function (el) { el.classList.remove('dragging'); });
  $$('.dish-chip.drag-source').forEach(function (el) { el.classList.remove('drag-source'); });
}

function performPlanDrop(info, drop) {
  if (info.type === 'row') {
    if (drop.type !== 'row' || drop.rowId === info.rowId) return;
    commitRows(info.weekId, function (week) {
      const from = week.rows.findIndex(function (r) { return r.id === info.rowId; });
      if (from < 0) return false;
      const targetBefore = week.rows.findIndex(function (r) { return r.id === drop.rowId; });
      if (targetBefore < 0) return false;
      const moved = week.rows.splice(from, 1)[0];
      const targetNow = week.rows.findIndex(function (r) { return r.id === drop.rowId; });
      const insertAt = drop.position === 'after' ? targetNow + 1 : targetNow;
      if (insertAt === from) {
        week.rows.splice(from, 0, moved);
        return false;
      }
      week.rows.splice(insertAt, 0, moved);
      return true;
    }, {
      message: 'Group order updated',
      undoMessage: 'Reorder undone',
      afterRender: function () { focusRowHandle(info.rowId); }
    });
    return;
  }

  // 菜名拖拽：拖到某道菜上 → 交换；拖到某组的「加菜」槽 → 追加进该组
  const weekNow = getWeek(info.weekId);
  if (!weekNow) return;
  const srcCtx = findDishAt(info.weekId, info.rowId, info.slot);
  if (!srcCtx) return;
  const targetRow = (weekNow.rows || []).find(function (r) { return r.id === drop.rowId; });
  if (!targetRow) return;
  const movedName = dishDisplayName(srcCtx.dish);
  const movedId = info.dishId || srcCtx.dish.id;

  if (drop.add) {
    const sameRow = drop.rowId === info.rowId;
    const targetRowIdx = (weekNow.rows || []).indexOf(targetRow);
    commitRows(info.weekId, function (week) {
      const fromRow = week.rows.find(function (r) { return r.id === info.rowId; });
      const toRow = week.rows.find(function (r) { return r.id === drop.rowId; });
      if (!fromRow || !toRow || !Array.isArray(fromRow.dishes)) return false;
      const idx = fromRow.dishes.findIndex(function (d) { return d && d.id === movedId; });
      if (idx < 0) return false;
      if (fromRow === toRow) {
        if (idx === fromRow.dishes.length - 1) return false;
        const moved = fromRow.dishes.splice(idx, 1)[0];
        fromRow.dishes.push(moved);
        return true;
      }
      if (!Array.isArray(toRow.dishes)) toRow.dishes = [];
      const moved = fromRow.dishes.splice(idx, 1)[0];
      toRow.dishes.push(moved);
      return true;
    }, {
      beforeRender: function () { ui.pendingFocusDishId = movedId; },
      afterRender: function () { focusDishHandle(movedId); },
      message: sameRow ? 'Moved "' + movedName + '" to the end of this group' : 'Moved "' + movedName + '" to Group ' + (targetRowIdx + 1),
      undoMessage: 'Move undone'
    });
    return;
  }

  const dstDish = targetRow.dishes ? targetRow.dishes[drop.slot] : null;
  const dstName = dstDish ? dishDisplayName(dstDish) : '';
  commitRows(info.weekId, function (week) {
    const fromRow = week.rows.find(function (r) { return r.id === info.rowId; });
    const toRow = week.rows.find(function (r) { return r.id === drop.rowId; });
    if (!fromRow || !toRow) return false;
    if (fromRow === toRow && info.slot === drop.slot) return false;
    if (!Array.isArray(fromRow.dishes) || !Array.isArray(toRow.dishes)) return false;
    const src = fromRow.dishes[info.slot];
    if (!src) return false;
    const dst = toRow.dishes[drop.slot];
    if (!dst) return false;
    fromRow.dishes[info.slot] = dst;
    toRow.dishes[drop.slot] = src;
    return true;
  }, {
    beforeRender: function () { ui.pendingFocusDishId = movedId; },
    afterRender: function () { focusDishHandle(movedId); },
    message: dstDish
      ? 'Swapped "' + movedName + '" and "' + dstName + '"'
      : 'Moved "' + movedName + '" to the new position',
    undoMessage: 'Move undone'
  });
}
