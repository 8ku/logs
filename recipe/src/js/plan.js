/* ============================================================
   周计划 / 归档时间轴 / 日期弹窗 / 选菜弹窗 / 拖拽与键盘换位
   ============================================================ */

function recipeGlyphChar(name) {
  const chars = Array.from(String(name || '').trim());
  if (!chars.length) return '菜';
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
  if (archiveOnly) return '会补录进归档时间轴，保存后可以直接添加或修改菜品。';
  if (end < today) return '结束日期早于今天，保存后会直接进入归档时间轴。';
  const monday = startOfWeekISO(today, 1);
  const sunday = addDaysISO(monday, 6);
  if (start === monday && end === sunday) return '正好是本周（周一至周日），会作为「本周」显示在计划页。';
  if (start <= today && today <= end) return '今天包含在这个周期里，会显示在本周计划中。';
  return '这是未来周期，会显示在本周计划里，结束日期一过自动归档。';
}

function dayCountLabel(start, end) {
  if (!isValidISO(start) || !isValidISO(end) || start > end) return '';
  return '共 ' + (daysBetweenISO(start, end) + 1) + ' 天';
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
  const posLabel = '第 ' + (rowIndex + 1) + ' 组第 ' + (slot + 1) + ' 道菜';

  let html = '<div class="dish-chip' + (editable ? '' : ' readonly') + linkedTone + '"' +
    ' data-dish-id="' + did + '" data-week-id="' + wid + '" data-row-id="' + rid + '" data-slot="' + slot + '">';

  if (editable) {
    html += '<button type="button" class="dish-handle" data-drag-dish="1"' +
      ' aria-label="拖动「' + nameAttr + '」换位；聚焦后可用方向键移动"' +
      ' title="拖动换位 · 方向键也可移动">' + icon('grip') + '</button>';
  }

  html += '<span class="dish-dot' + (linked ? '' : ' custom') + '" aria-hidden="true"></span>';
  html += '<button type="button" class="dish-name' + (linked ? '' : ' custom') + '"' +
    ' onclick="openDishFromPlan(\'' + wid + '\',\'' + rid + '\',' + slot + ')"' +
    ' aria-label="' + escAttr((linked ? '查看「' + nameAttr + '」的食谱' : '为「' + nameAttr + '」创建食谱') + '，' + posLabel) + '"' +
    ' title="' + (linked ? '查看「' + nameAttr + '」的食谱' : '为「' + nameAttr + '」创建食谱') + '">' +
    esc(name) + '</button>';

  if (editable) {
    html += '<button type="button" class="dish-remove" onclick="removeDish(\'' + wid + '\',\'' + rid + '\',' + slot + ')"' +
      ' aria-label="把「' + nameAttr + '」从' + posLabel + '移出" title="移出这一组">' + icon('x') + '</button>';
  }

  html += '</div>';
  return html;
}

function addSlotHtml(week, row, rowIndex) {
  const wid = escAttr(week.id);
  const rid = escAttr(row.id);
  return '<div class="slot add-slot" data-add-slot="1" data-week-id="' + wid + '" data-row-id="' + rid + '">' +
    '<button type="button" class="slot-add" onclick="openPicker(\'' + wid + '\',\'' + rid + '\')"' +
      ' aria-label="为第 ' + (rowIndex + 1) + ' 组添加一道菜" title="添加一道菜到这一组">' +
      icon('plus') + '<span>加菜</span></button>' +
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
  const checkLabel = '第 ' + (rowIndex + 1) + ' 组，' + (checked ? '已勾选，点击取消勾选' : '未勾选，点击勾选');
  const rows = Array.isArray(week.rows) ? week.rows : [];
  const isFirst = rowIndex === 0;
  const isLast = rowIndex === rows.length - 1;

  let html = '<div class="pair-row' + (readonly ? ' readonly' : ' is-editable') + (checked ? ' checked' : '') + '" data-week-id="' + wid + '" data-row-id="' + rid + '">';

  if (readonly) {
    // 展示模式只保留清晰的组序号，不显示不可操作的拖动手柄
    html += '<div class="row-index" aria-hidden="true"><span class="row-no">' + no + '</span></div>';
  } else {
    html += '<button type="button" class="row-handle" data-drag-row="1" data-week-id="' + wid + '" data-row-id="' + rid + '"' +
      ' aria-label="第 ' + (rowIndex + 1) + ' 组，拖动或按上下方向键调整顺序" title="拖动排序 · 聚焦后按 ↑ ↓ 移动">' +
      icon('grip') + '<span class="row-no">' + no + '</span></button>' +
      '<div class="row-edit-label" aria-hidden="true">第 ' + (rowIndex + 1) + ' 组</div>';
  }

  const dishes = Array.isArray(row.dishes) ? row.dishes : [];
  let slotsHtml = '';
  dishes.forEach(function (dish, idx) {
    if (dish) slotsHtml += slotHtml(week, row, rowIndex, idx, dish, o);
  });
  if (!readonly) {
    slotsHtml += addSlotHtml(week, row, rowIndex);
  } else if (!slotsHtml) {
    slotsHtml += '<div class="slot-empty-ro">还没有菜</div>';
  }
  html += '<div class="row-slots' + (slotsHtml && (!dishes.length) ? ' is-empty' : '') + '">' + slotsHtml + '</div>';

  html += '<div class="row-actions">';
  // 勾选是日常高频操作：无论展示模式还是编辑模式，都可以直接点击切换
  html += '<button type="button" class="row-check' + (checked ? ' checked' : '') + '" role="checkbox" aria-checked="' + (checked ? 'true' : 'false') + '"' +
    ' aria-label="' + checkLabel + '" title="' + (checked ? '取消勾选这一组' : '勾选这一组（已做）') + '" data-row-index="' + rowIndex + '"' +
    ' onclick="toggleRowChecked(\'' + wid + '\',\'' + rid + '\')"><span class="row-check-circle">' + icon('check') + '</span></button>';
  if (!readonly) {
    // 手机端的上下移动按钮（桌面端隐藏，仍可用拖动 / 方向键）
    html += '<button type="button" class="row-move row-up" onclick="moveRowBy(\'' + wid + '\',\'' + rid + '\',-1)"' +
      ' aria-label="第 ' + (rowIndex + 1) + ' 组上移" title="上移这一组"' + (isFirst ? ' disabled' : '') + '>' + icon('arrowUp') + '</button>' +
      '<button type="button" class="row-move row-down" onclick="moveRowBy(\'' + wid + '\',\'' + rid + '\',1)"' +
      ' aria-label="第 ' + (rowIndex + 1) + ' 组下移" title="下移这一组"' + (isLast ? ' disabled' : '') + '>' + icon('arrowDown') + '</button>' +
      '<button type="button" class="row-del" onclick="removeRow(\'' + wid + '\',\'' + rid + '\')"' +
      ' aria-label="删除第 ' + (rowIndex + 1) + ' 组" title="删除这一组">' + icon('trash') + '</button>';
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
        btn.setAttribute('aria-label', '第 ' + idx + ' 组，' + (checked ? '已勾选，点击取消勾选' : '未勾选，点击勾选'));
        btn.title = checked ? '取消勾选这一组' : '勾选这一组（已做）';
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
    if (text) text.textContent = '已做 ' + weekCheckedCount + ' 组';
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
  const badge = archived ? { text: '已归档', cls: 'archived' } : weekBadgeInfo(week);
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

  let html = '<article class="' + cls.join(' ') + '" data-week-card="' + wid + '" aria-label="' + escAttr(rangeLabel(week)) + (archived ? ' 归档记录' : ' 周计划') + '">';

  html += '<div class="week-head">' +
    '<div class="week-title-wrap">' +
      '<div class="week-kicker">' +
        '<span>' + (archived ? 'Archive' : 'Weekly Plan') + '</span><span class="wk-sep">/</span><span class="wk-year">' + esc(weekYearLabel(week)) + '</span>' +
        '<span class="week-badge ' + badge.cls + '">' + esc(badge.text) + '</span>' +
        (editing ? '<span class="week-badge editing">编辑中</span>' : '') +
      '</div>' +
      '<h2 class="week-range">' + esc(rangeLabel(week)) + '</h2>' +
      '<div class="week-sub">' +
        '<span class="week-count">共 <b>' + count + '</b> 道菜</span>' +
        (rows.length ? '<span class="week-sub-sep" aria-hidden="true">·</span><span class="week-group-count">' + rows.length + ' 组</span>' : '') +
        (checkedCount ? '<span class="week-sub-sep week-done-sep" aria-hidden="true">·</span><span class="week-done-count">' + icon('check') + '<span class="week-done-text">已做 ' + checkedCount + ' 组</span></span>' : '') +
      '</div>' +
    '</div>' +
    '<div class="week-tools">';

  if (readonly) {
    if (archived) {
      html += '<button type="button" class="btn btn-secondary btn-sm" onclick="startArchiveEdit(\'' + wid + '\')" title="编辑这条归档记录" aria-label="编辑这条归档记录">' + icon('edit') + '编辑</button>' +
        '<button type="button" class="icon-btn danger" onclick="deleteWeek(\'' + wid + '\')" title="删除这条归档记录" aria-label="删除这条归档记录">' + icon('trash') + '</button>';
    } else {
      html += '<button type="button" class="btn btn-secondary btn-sm week-edit-btn" onclick="startPlanEdit(\'' + wid + '\')" title="编辑这个周期" aria-label="编辑这个周期">' + icon('edit') + '编辑</button>' +
        '<button type="button" class="icon-btn danger" onclick="deleteWeek(\'' + wid + '\')" title="删除这个周期" aria-label="删除这个周期">' + icon('trash') + '</button>';
    }
  } else if (archived) {
    html += '<button type="button" class="icon-btn" onclick="openWeekDateModal(\'edit\',\'' + wid + '\')" title="修改归档日期" aria-label="修改这条归档记录的日期">' + icon('calendarDays') + '</button>' +
      '<button type="button" class="icon-btn danger" onclick="deleteWeek(\'' + wid + '\')" title="删除这条归档记录" aria-label="删除这条归档记录">' + icon('trash') + '</button>' +
      '<button type="button" class="btn btn-primary btn-sm" onclick="finishArchiveEdit()" title="完成编辑" aria-label="完成编辑这条归档记录">' + icon('check') + '完成</button>';
  } else {
    html += '<button type="button" class="icon-btn" onclick="openWeekDateModal(\'edit\',\'' + wid + '\')" title="修改周期日期" aria-label="修改这个周期的日期">' + icon('calendarDays') + '</button>' +
      '<button type="button" class="icon-btn danger" onclick="deleteWeek(\'' + wid + '\')" title="删除这个周期" aria-label="删除这个周期">' + icon('trash') + '</button>' +
      '<button type="button" class="btn btn-primary btn-sm" onclick="finishPlanEdit()" title="完成编辑" aria-label="完成编辑这个周期">' + icon('check') + '完成</button>';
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
        ? (readonly ? '这条归档记录还没有排菜' : '这条归档记录还没有分组')
        : (readonly ? '这个周期还没有排菜' : '这个周期还没有分组')) + '</b><br>' +
      (archived
        ? (readonly ? '点「编辑」可以补录或修改菜品，也可以复用到新周期。' : '点下方「添加一组」，把当时吃的菜补录进来。')
        : (readonly ? '点「编辑」可以开始添加分组和菜品，也可以复制为下一周期。' : '每一组可以放多道菜，点下方按钮开始排菜。')) +
      '</div></div>';
  }
  html += '</div>';

  if (readonly) {
    html += '<div class="week-body week-foot-wrap">' +
      '<div class="week-foot">' +
        (archived
          ? '<span class="drag-hint">' + icon('archive') + '归档记录 · 可补录、编辑、删除或复用到新周期</span>' +
            '<button type="button" class="add-row-btn" onclick="reuseArchivedWeek(\'' + wid + '\')">' + icon('clipboard') + '复用到新周期</button>'
          : '<span class="drag-hint">' + icon('check') + '点右侧圆圈标记已做，点菜名看食谱；右上角「编辑」可调整本周安排</span>' +
            '<button type="button" class="add-row-btn" onclick="duplicateWeek(\'' + wid + '\')" title="复制这个周期为下一周期">' + icon('clipboard') + '复制为下一周期</button>') +
      '</div></div>';
  } else {
    html += '<div class="week-body week-foot-wrap">' +
      '<div class="week-foot">' +
        '<button type="button" class="add-row-btn" onclick="addRow(\'' + wid + '\')">' + icon('plus') + '添加一组</button>' +
        '<span class="drag-hint">' + icon('grip') + '修改会自动保存 · 完成后点「完成」</span>' +
      '</div></div>';
    if (hasEditDock) {
      // 手机端编辑时固定在底部导航上方，随手加组、随时完成
      html += '<div class="plan-edit-dock" role="region" aria-label="编辑操作栏">' +
        '<div class="plan-edit-dock-inner">' +
          '<span class="plan-edit-dock-note">' + icon('check') + '修改自动保存</span>' +
          '<div class="plan-edit-dock-actions">' +
            '<button type="button" class="btn btn-secondary" onclick="addRow(\'' + wid + '\')">' + icon('plus') + '添加一组</button>' +
            '<button type="button" class="btn btn-primary" onclick="finishPlanEdit()">' + icon('check') + '完成</button>' +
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

  let html = '<section aria-label="本周计划">' +
    '<div class="page-hero plan-hero">' +
      '<div class="page-hero-main">' +
        '<div class="eyebrow">Weekly Kitchen · 每周灵活配菜</div>' +
        '<p class="page-lead plan-lead">按组排好一周晚餐，做好一组就勾一下；周期结束会自动收进归档。</p>' +
      '</div>' +
      '<div class="hero-stamp" aria-hidden="true"><span>好好<br>吃饭</span></div>' +
      '<div class="hero-actions">' +
        '<button type="button" class="btn btn-primary" onclick="openWeekDateModal(\'add\')">' + icon('calendarDays') + '新建周期</button>' +
        '<button type="button" class="btn btn-secondary" onclick="startNewRecipe(\'paste\')">' + icon('clipboard') + '粘贴食谱</button>' +
      '</div>' +
    '</div>';

  if (weeks.length) {
    html += weeks.map(function (w) {
      return weekCardHtml(w, { readonly: editingId !== w.id, editDock: true });
    }).join('');
  } else {
    html += '<div class="empty-state">' +
      '<div class="empty-ic">' + icon('calendarDays') + '</div>' +
      '<h3>还没有进行中的周计划</h3>' +
      '<p>新建一个周期，自由选择起止日期，然后把想吃的菜排成一组（组内菜数不限）。以前结束的周期会自动归档，随时可以回来翻看。</p>' +
      '<div class="empty-actions">' +
        '<button type="button" class="btn btn-primary" onclick="openWeekDateModal(\'add\')">' + icon('plus') + '新建周期</button>' +
        '<a class="btn btn-secondary" href="#/recipes">' + icon('book') + '去食谱库看看</a>' +
      '</div>' +
    '</div>';
  }

  if (archivedCount > 0) {
    html += '<div class="archive-callout">' +
      '<div class="archive-callout-main">' +
        '<span class="archive-callout-ic">' + icon('archive') + '</span>' +
        '<div><h3>归档时间轴</h3><p>已经有 ' + archivedCount + ' 个周期归档。可以随时翻看、编辑、删除或复用到新周期。</p></div>' +
      '</div>' +
      '<a class="btn btn-secondary" href="#/archive">查看归档（' + archivedCount + '）' + icon('arrowRight') + '</a>' +
    '</div>';
  }

  html += '<p class="local-note">' + icon('lock') +
    '<span>数据只保存在这台设备的浏览器里，不会上传。换设备或清理浏览器前，记得先导出备份。</span>' +
    '<button type="button" class="text-link" onclick="exportData()">导出备份</button>' +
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
      '<a class="back-link" href="#/plan">' + icon('arrowLeft') + '返回本周计划</a>' +
      '<div class="detail-actions">' +
        '<button type="button" class="btn btn-primary btn-sm" onclick="openWeekDateModal(\'add-archive\')">' + icon('plus') + '补录归档</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" onclick="openWeekDateModal(\'add\')">' + icon('calendarDays') + '新建周期</button>' +
      '</div>' +
    '</div>' +
    '<div class="page-hero">' +
      '<div class="page-hero-main">' +
        '<div class="eyebrow">Archive · 归档时间轴</div>' +
        // '<h1 class="page-title" id="archiveTitle">归档<span class="title-mark">时间轴</span></h1>' +
        '<p class="page-lead">周期结束日期早于今天，就会自动从计划页收进这里。</p>' +
      '</div>' +
    '</div>';

  if (!weeks.length) {
    html += '<div class="empty-state">' +
      '<div class="empty-ic">' + icon('archive') + '</div>' +
      '<h3>归档时间轴还是空的</h3>' +
      '<p>等一个周期结束（结束日期早于今天），它会自动出现在这里。<br>也可以直接补录一条过去的记录，把当时吃过的菜留存下来。</p>' +
      '<div class="empty-actions">' +
        '<button type="button" class="btn btn-primary" onclick="openWeekDateModal(\'add-archive\')">' + icon('plus') + '补录归档记录</button>' +
        '<a class="btn btn-secondary" href="#/plan">' + icon('calendarDays') + '回到本周计划</a>' +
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
      '<span class="pill herb">' + icon('archive') + '共 ' + weeks.length + ' 个归档周期</span>' +
      '<span class="pill">' + icon('utensils') + totalDishes + ' 道菜被留存</span>' +
      // '<span class="pill outline">可补录、编辑或删除归档记录</span>' +
    '</div>';

    html += '<div class="timeline">';
    groups.forEach(function (g) {
      html += '<div class="tl-year">' + esc(g.year) + '<span>· ' + g.weeks.length + ' 个周期</span></div>';
      g.weeks.forEach(function (w) {
        html += '<div class="tl-item" id="archive-item-' + escAttr(w.id) + '">' +
          weekCardHtml(w, { readonly: editingId !== w.id, focus: focusId === w.id }) +
        '</div>';
      });
    });
    html += '</div>';
  }

  html += '<p class="local-note">' + icon('info') + '<span>归档会按周期日期自动生成，也可以手动补录、编辑或删除。补录时结束日期需要早于今天；需要安排本周或未来，请用「新建周期」。</span></p>';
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
  if (!d) return { ok: false, msg: '请选择日期' };
  if (!isValidISO(d.start) || !isValidISO(d.end)) return { ok: false, msg: '请选择完整的开始日期和结束日期' };
  if (d.start > d.end) return { ok: false, msg: '结束日期不能早于开始日期' };
  if (d.mode === 'add-archive' && d.end >= todayISO()) {
    return { ok: false, msg: '归档记录的结束日期需要早于今天；安排本周或未来请用「新建周期」' };
  }
  const dup = state.weeks.find(function (w) { return w.id !== d.weekId && w.start === d.start && w.end === d.end; });
  if (dup) return { ok: false, msg: '已有相同日期的周期「' + rangeLabel(dup) + '」，换个日期吧' };
  return { ok: true, msg: '' };
}

function openWeekDateModal(mode, weekId) {
  let week = null;
  if (mode === 'edit' && weekId) week = getWeek(weekId);
  if (mode === 'edit' && !week) {
    showToast('这条归档记录已经不存在了', { tone: 'error' });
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
  const badge = isAddArchive ? '补录归档' : (archived ? '将归档' : (d.start <= todayISO() ? '进行中' : '未来周期'));
  return icon(archived ? 'archive' : 'calendar') +
    '<span><b>' + esc(dayCountLabel(d.start, d.end)) + ' · ' + badge + '</b>，' + esc(status) + '</span>';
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
    { key: 'last', label: '上周一~周日', start: addDaysISO(monday, -7) },
    { key: 'prev2', label: '上上周一~周日', start: addDaysISO(monday, -14) },
    { key: 'prev4', label: '四周前的一周', start: addDaysISO(monday, -28) }
  ] : [
    { key: 'this', label: '本周一~周日', start: monday },
    { key: 'next', label: '下周一~周日', start: addDaysISO(monday, 7) },
    { key: 'rolling', label: '今天起 7 天', start: today }
  ];
  const kicker = isEdit ? 'Edit Period' : (isAddArchive ? 'Backfill Archive' : 'New Period');
  const title = isEdit ? '修改周期日期' : (isAddArchive ? '补录一条归档记录' : '新建一个周期');
  const sub = isAddArchive
    ? '选择过去的一个周期补录进归档时间轴；保存后会自动进入编辑状态，可以继续添加当时的菜品。'
    : '标题会自动显示为「xx月xx日~xx月xx日」，起止日期都可以自由选择。';
  const note = isAddArchive
    ? '补录的记录只出现在归档时间轴，结束日期必须早于今天。保存后可以直接添加分组和菜品。'
    : '结束日期早于今天时，这个周期保存后会直接归档，不出现在计划页。区块标题固定为「xx月xx日~xx月xx日」，跨年也没问题。';
  const saveLabel = isEdit ? '保存日期' : (isAddArchive ? '补录归档' : '创建周期');

  root.innerHTML =
    '<div class="modal-overlay" onclick="if(event.target===this) closeModal()">' +
      '<div class="modal-box narrow" role="dialog" aria-modal="true" aria-labelledby="dateModalTitle">' +
        '<div class="modal-head">' +
          '<div class="modal-head-main">' +
            '<div class="modal-kicker">' + kicker + '</div>' +
            '<h3 class="modal-title" id="dateModalTitle">' + title + '</h3>' +
            '<p class="modal-sub">' + sub + '</p>' +
          '</div>' +
          '<button type="button" class="modal-close" onclick="closeModal()" aria-label="关闭">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<div class="date-form">' +
            '<div class="date-presets">' +
              '<span class="label">快速选择</span>' +
              presets.map(function (p) {
                return '<button type="button" class="preset-chip" onclick="applyWeekPreset(\'' + p.key + '\')">' + esc(p.label) + '</button>';
              }).join('') +
            '</div>' +
            '<div class="date-row">' +
              '<div class="field">' +
                '<label for="weekStartInput">开始日期</label>' +
                '<input type="date" class="date-input" id="weekStartInput" value="' + escAttr(d.start) + '" onchange="onWeekDateInput(\'start\')" oninput="onWeekDateInput(\'start\')">' +
              '</div>' +
              '<div class="field">' +
                '<label for="weekEndInput">结束日期</label>' +
                '<input type="date" class="date-input" id="weekEndInput" value="' + escAttr(d.end) + '" onchange="onWeekDateInput(\'end\')" oninput="onWeekDateInput(\'end\')">' +
              '</div>' +
            '</div>' +
            '<p class="date-hint' + (check.ok ? '' : ' err') + '" id="dateHint" aria-live="polite">' + dateHintHtml() + '</p>' +
            '<p class="date-note">' + icon('info') + ' ' + note + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn btn-ghost" onclick="closeModal()">取消</button>' +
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
      showToast('这个周期已经不存在了', { tone: 'error' });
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
        showToast('归档日期已更新为 ' + rangeLabel(week), { tone: 'success' });
      } else {
        ui.archiveEditId = null;
        navigate('#/archive/' + week.id);
        showToast(wasArchived ? '日期已更新，归档记录已保存' : '日期已更新；结束日期早于今天，已自动归档', { tone: 'info' });
      }
    } else if (stillEditingPlan) {
      ui.lastFreshWeekId = week.id;
      renderRoute({ keepScroll: true, animate: false });
      showToast('周期日期已更新为 ' + rangeLabel(week), { tone: 'success' });
    } else {
      if (ui.archiveEditId === week.id) ui.archiveEditId = null;
      ui.planEditId = null;
      ui.lastFreshWeekId = week.id;
      navigate('#/plan');
      showToast(wasArchived ? '日期已更新，已从归档移回本周计划' : '周期日期已更新为 ' + rangeLabel(week), { tone: 'success' });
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
    showToast(isAddArchive ? '归档记录已补录，可以开始添加菜品了' : '周期已创建；结束日期早于今天，已自动归档，可以继续编辑', { tone: 'success' });
  } else {
    if (ui.archiveEditId) ui.archiveEditId = null;
    // 新建的周计划直接进入编辑模式，方便马上添加分组和菜品
    ui.planEditId = week.id;
    ui.lastFreshWeekId = week.id;
    navigate('#/plan');
    showToast('新周期已添加，开始排菜吧', { tone: 'success' });
  }
}

/* ============================================================
   归档记录的编辑模式（补录 / 修改 / 删除）
   ============================================================ */
function startArchiveEdit(weekId) {
  const week = getWeek(weekId);
  if (!week) {
    showToast('这条归档记录已经不存在了', { tone: 'error' });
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
  showToast('正在编辑归档记录 ' + rangeLabel(week) + '，修改会自动保存', { tone: 'info', duration: 2600 });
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
  showToast('已完成编辑，归档记录已保存', { tone: 'success' });
}

/* ============================================================
   本周计划的编辑模式（默认只读展示，点「编辑」进入）
   ============================================================ */
function startPlanEdit(weekId) {
  const week = getWeek(weekId);
  if (!week) {
    showToast('这个周期已经不存在了', { tone: 'error' });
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
  showToast('正在编辑周期 ' + rangeLabel(week) + '，修改会自动保存', { tone: 'info', duration: 2600 });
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
  showToast('已完成编辑，周计划已保存', { tone: 'success' });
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
        return { id: uid('d'), name: rec ? rec.name : (d.name || '未命名菜'), recipeId: rec ? rec.id : null };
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
    title: wasArchived ? '删除这条归档记录？' : '删除这个周期？',
    message: '「' + rangeLabel(week) + '」中的 ' + weekDishCount(week) + ' 道菜记录会一起删除；食谱库里的食谱不受影响。',
    confirmLabel: wasArchived ? '删除归档记录' : '删除周期',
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
  showToast('已删除' + (wasArchived ? '归档记录 ' : '周期 ') + rangeLabel(snapshot), {
    actionLabel: '撤销',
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
      showToast(wasArchived ? '归档记录已恢复' : '周期已恢复', { tone: 'success' });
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
    showToast('已复制为 ' + rangeLabel(copy) + '（结束日期早于今天，已自动归档）', { tone: 'info' });
  } else {
    ui.planEditId = null;
    ui.lastFreshWeekId = copy.id;
    navigate('#/plan');
    showToast('已复制为 ' + rangeLabel(copy) + ' 的新周期', { tone: 'success' });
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
  showToast('已把「' + rangeLabel(src) + '」复用为 ' + rangeLabel(copy), { tone: 'success', actionLabel: '撤销', onAction: function () {
    const w = getWeek(copy.id);
    if (!w) return;
    state.weeks = state.weeks.filter(function (x) { return x.id !== copy.id; });
    saveData();
    renderRoute({ keepScroll: true, animate: false });
    showToast('已撤销复用', { tone: 'info' });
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
      actionLabel: '撤销',
      onAction: function () {
        const w = getWeek(weekId);
        if (!w) return;
        w.rows = cloneDeep(prevRows);
        w.updatedAt = prevUpdatedAt;
        saveData();
        renderRoute({ keepScroll: true, animate: false });
        if (typeof o.afterUndo === 'function') o.afterUndo();
        showToast(typeof o.undoMessage === 'function' ? o.undoMessage() : (o.undoMessage || '已撤销'), { tone: 'success' });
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

function removeRow(weekId, rowId) {
  let removedIndex = -1;
  let removedDishes = 0;
  const ok = commitRows(weekId, function (week) {
    const idx = week.rows.findIndex(function (r) { return r.id === rowId; });
    if (idx < 0) return false;
    removedIndex = idx;
    removedDishes = (week.rows[idx].dishes || []).filter(Boolean).length;
    week.rows.splice(idx, 1);
    return true;
  }, {
    message: function () { return '已删除第 ' + (removedIndex + 1) + ' 组'; },
    undoMessage: '已恢复分组',
    afterUndo: null
  });
  if (!ok) return;
  // 撤销时 commitRows 的快照就是删除前的 rows，已经能完整恢复
  void removedDishes;
}

function removeDish(weekId, rowId, slot) {
  let removedName = '';
  const ok = commitRows(weekId, function (week) {
    const row = week.rows.find(function (r) { return r.id === rowId; });
    if (!row || !Array.isArray(row.dishes) || !row.dishes[slot]) return false;
    removedName = dishDisplayName(row.dishes[slot]);
    row.dishes.splice(slot, 1);
    return true;
  }, {
    message: function () { return '已把「' + removedName + '」移出计划'; },
    undoMessage: function () { return '已恢复「' + removedName + '」'; }
  });
  if (!ok) return;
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
  if (to < 0) { showToast('已经是第一组了', { tone: 'info', duration: 1600 }); return; }
  if (to >= week.rows.length) { showToast('已经是最后一组了', { tone: 'info', duration: 1600 }); return; }
  commitRows(weekId, function (w) {
    const i = w.rows.findIndex(function (r) { return r.id === rowId; });
    if (i < 0 || i + delta < 0 || i + delta >= w.rows.length) return false;
    const moved = w.rows.splice(i, 1)[0];
    w.rows.splice(i + delta, 0, moved);
    return true;
  }, {
    message: '已' + (delta < 0 ? '上移' : '下移') + '到第 ' + (to + 1) + ' 组',
    undoMessage: '已撤销移动',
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
    if (slot <= 0) { showToast('已经是这一组的第一个菜了', { tone: 'info', duration: 1600 }); return; }
    targetSlot = slot - 1;
  } else if (key === 'ArrowRight') {
    if (slot >= fromDishes.length - 1) { showToast('已经是这一组的最后一个菜了', { tone: 'info', duration: 1600 }); return; }
    targetSlot = slot + 1;
  } else if (key === 'ArrowUp') {
    if (fromRowIdx === 0) { showToast('已经是第一组了，不能再往上', { tone: 'info', duration: 1600 }); return; }
    targetRowIdx = fromRowIdx - 1;
  } else if (key === 'ArrowDown') {
    if (fromRowIdx === week.rows.length - 1) { showToast('已经是最后一组了，不能再往下', { tone: 'info', duration: 1600 }); return; }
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
      ? '已交换「' + movedName + '」和「' + targetName + '」的位置'
      : (targetRowIdx === fromRowIdx ? '已调整「' + movedName + '」的位置' : '已把「' + movedName + '」移到第 ' + (targetRowIdx + 1) + ' 组'),
    undoMessage: '已撤销换位'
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
    ? '新增食谱「' + esc(item.name) + '」'
    : '保存为普通文本「' + esc(item.name) + '」';
  const sub = isCreate
    ? '去新建食谱页，填好食材和步骤；保存后自动排进这一组'
    : '只把菜名记进这一组，不关联食谱；之后点它还能补建食谱';
  const pill = isCreate ? '<span class="pill accent">新建</span>' : '<span class="pill">普通文本</span>';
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
    return '<div class="picker-empty">食谱库还是空的。<br>在上方输入菜名，匹配不到时可以 <b>新增食谱</b>，或直接 <b>保存为普通文本</b>。</div>';
  }
  const active = Math.max(0, Math.min(p.activeIndex || 0, items.length - 1));
  let html = '';
  if (!q) {
    html += '<div class="picker-group-label" aria-hidden="true">从食谱库里选</div>';
  } else if (model.recipes.length) {
    html += '<div class="picker-group-label" aria-hidden="true">匹配到的食谱 · ' + model.recipes.length + '</div>';
  } else {
    html += '<div class="picker-empty match-empty">没有找到和「<b>' + esc(q) + '</b>」匹配的食谱。<br>可以新增食谱，或先保存为普通文本记进计划。</div>';
  }
  model.recipes.forEach(function (r, idx) {
    const on = idx === active;
    const sub = [];
    if (r.time) sub.push(r.time);
    if (r.servings) sub.push(r.servings);
    if (r.ingredients && r.ingredients.length) sub.push(r.ingredients.length + ' 样食材');
    if (!sub.length) sub.push('点击加入这一组');
    html += '<button type="button" class="picker-option' + (on ? ' active' : '') + '" role="option" aria-selected="' + (on ? 'true' : 'false') + '" data-picker-idx="' + idx + '" onclick="pickDishAt(' + idx + ')" onmouseenter="setPickerActive(' + idx + ', false)">' +
      '<span class="mini-tile ' + recipeToneClass(r) + '">' + esc(recipeGlyphChar(r.name)) + '</span>' +
      '<span class="po-main"><span class="po-name">' + (q ? highlightText(r.name, q) : esc(r.name)) + '</span><span class="po-sub">' + esc(sub.join(' · ')) + '</span></span>' +
      '<span class="po-meta">' + (r.tags && r.tags.length ? '<span class="pill">' + esc(r.tags[0]) + '</span>' : '') + '<span class="picker-enter">' + icon('arrowRight') + '</span></span>' +
    '</button>';
  });
  if (model.actions.length) {
    if (model.recipes.length) {
      html += '<div class="picker-group-label action-sep" aria-hidden="true">没有想要的？</div>';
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
  return '添加到 ' + rangeLabel(ctx.week) + ' · 第 ' + (ctx.rowIndex + 1) + ' 组';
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
            '<h3 class="modal-title" id="pickerTitle">添加一道菜</h3>' +
            '<p class="modal-sub">直接输入菜名，会自动模糊匹配食谱库；匹配不到时，可以新增食谱，或保存为普通文本。</p>' +
          '</div>' +
          '<button type="button" class="modal-close" onclick="closeModal()" aria-label="关闭">' + icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<div class="picker-search">' +
            icon('search') +
            '<input type="text" id="pickerInput" placeholder="输入菜名，例如：番茄炒蛋、红烧肉…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="60" enterkeyhint="done" aria-label="输入菜名，自动模糊匹配食谱" aria-controls="pickerList" oninput="onPickerInput(this.value)" onkeydown="onPickerKeydown(event)">' +
            '<button type="button" class="picker-clear" id="pickerClear" onclick="clearPickerSearch()" aria-label="清空输入" title="清空输入">' + icon('x') + '</button>' +
          '</div>' +
          '<div class="picker-list" id="pickerList" role="listbox" aria-label="匹配到的食谱和操作">' + pickerListHtml() + '</div>' +
          '<div class="picker-foot">' +
            '<span class="picker-context" id="pickerContext"><span class="dot"></span>' + esc(pickerContextText()) + '</span>' +
            '<span class="picker-keys"><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd>Enter</kbd> 确认 <kbd>Esc</kbd> 关闭</span>' +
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
  if (!ctx) { closeModal(); showToast('这个位置已经不存在了，请重新打开加菜面板', { tone: 'error' }); return; }
  const recipe = item.recipe;
  const dish = { id: uid('d'), name: recipe.name, recipeId: recipe.id };
  if (!Array.isArray(ctx.row.dishes)) ctx.row.dishes = [];
  ctx.row.dishes.push(dish);
  ctx.week.updatedAt = Date.now();
  closeModal();
  saveData();
  ui.pendingFocusDishId = dish.id;
  renderRoute({ keepScroll: true, animate: false });
  showToast('已把「' + recipe.name + '」排进 ' + rangeLabel(ctx.week) + ' 第 ' + (ctx.rowIndex + 1) + ' 组', {
    tone: 'success',
    actionLabel: '看食谱',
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
  if (!ctx) { closeModal(); showToast('这个位置已经不存在了，请重新打开加菜面板', { tone: 'error' }); return; }
  const dish = { id: uid('d'), name: name.slice(0, 60), recipeId: null };
  if (!Array.isArray(ctx.row.dishes)) ctx.row.dishes = [];
  ctx.row.dishes.push(dish);
  ctx.week.updatedAt = Date.now();
  closeModal();
  saveData();
  ui.pendingFocusDishId = dish.id;
  renderRoute({ keepScroll: true, animate: false });
  showToast('已把「' + dish.name + '」作为普通文本排进 ' + rangeLabel(ctx.week) + ' 第 ' + (ctx.rowIndex + 1) + ' 组', { tone: 'success' });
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
  badge.textContent = st.type === 'row' ? '移动分组' : '移动菜名';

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
      message: '已调整分组顺序',
      undoMessage: '已撤销排序',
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
      message: sameRow ? '已把「' + movedName + '」移到这一组末尾' : '已把「' + movedName + '」移到第 ' + (targetRowIdx + 1) + ' 组',
      undoMessage: '已撤销移动'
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
      ? '已交换「' + movedName + '」和「' + dstName + '」的位置'
      : '已把「' + movedName + '」移到新位置',
    undoMessage: '已撤销换位'
  });
}
