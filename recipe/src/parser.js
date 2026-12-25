/*
 * 周快手菜计划 · 食谱文本解析器
 * ------------------------------------------------------------
 * 把「粘贴来的段落文本」解析成结构化食谱：
 *   { name, description, servings, ingredients[], steps[], tips[] }
 *
 * 当前内置三种格式：
 *   1. 分节式   —— 食材（约 2 人份） / 做法步骤 / 小贴士，步骤内可有 • 子步骤
 *   2. 步骤编号式 —— 用料 / 步骤 1 / 步骤 2 / 小贴士，类似下厨房复制文本
 *   3. 分组步骤式 —— 顶层编号是主步骤（如 1. 备料 / 2. 过程），缩进的子编号是子步骤
 *
 * 设计目标：以后遇到新格式时，只改下面 4 个「适配点」中的一处或几处，
 * 不必重写整段解析逻辑。详见 README.md。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RecipeParser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CN_NUM = '零〇一二三四五六七八九十百两半';
  const WATER_UNITS = '克|千克|公斤|斤|两|钱|毫升|升|个|只|根|片|瓣|勺|汤匙|茶匙|小勺|大勺|碗|杯|粒|颗|把|撮|滴|块|条|段|朵|头|棵|束|张|片|寸|克重|g|kg|ml|l|lb|oz|tbsp|tsp';
  const AMOUNT_WORDS = '适量|少许|少量|若干|酌量|按需|各适量|随意';

  /* ============================================================
   * 1) 文本预处理
   * ============================================================ */
  function normalizeSource(raw) {
    return String(raw == null ? '' : raw)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u00A0\u2007\u202F\u3000]/g, ' ')
      .replace(/[\u200B-\u200D\uFEFF]/g, '');
  }

  function stripMarkdown(line) {
    return String(line)
      .replace(/^\s{0,3}#{1,6}\s*/, '')
      .replace(/\*\*|__/g, '')
      .trim();
  }

  function stripOuterBrackets(s) {
    let t = String(s || '').trim();
    const pairs = [['【', '】'], ['[', ']'], ['《', '》'], ['「', '」'], ['“', '”'], ['"', '"']];
    for (const [a, b] of pairs) {
      if (t.startsWith(a) && t.endsWith(b)) t = t.slice(a.length, -b.length).trim();
    }
    return t;
  }

  function cleanName(s) {
    return stripOuterBrackets(String(s || '').replace(/[：:]\s*$/, '').trim())
      .replace(/的做法\s*$/, '')
      .trim();
  }

  function cleanHeadingBase(line) {
    return stripOuterBrackets(stripMarkdown(line).replace(/[：:]\s*$/, '').trim());
  }

  function normalizeHeadingText(line) {
    return cleanHeadingBase(line).replace(/\s+/g, ' ').trim();
  }

  /* ============================================================
   * 2) 适配点 A：章节标题识别
   *    classifyHeading(line) -> { type, nameHint?, servingsHint? } | null
   *    新增「食材 / 做法 / 小贴士」的同义标题，只需往下面正则里加词。
   * ============================================================ */
  const INGREDIENT_CORE = [
    '食材清单', '所需食材', '准备食材', '食材准备', '食材', '备料', '用料', '原料', '材料',
    '主料', '辅料', '配料', '调料', '调味料', '调味品', '酱汁', '碗汁'
  ];
  const STEP_CORE = [
    '做法与步骤', '做法步骤', '烹饪步骤', '制作步骤', '详细步骤', '步骤说明',
    '烹饪方法', '制作方法', '做法', '步骤', '制法', '流程'
  ];
  const TIP_CORE = [
    '小贴士', '小窍门', '注意事项', '温馨提示', '贴士', '提示', '心得', 'Tips', 'Notes'
  ];
  const DESC_CORE = ['菜品简介', '简介', '介绍', '描述', '关于这道菜'];

  const ALT = arr => arr.slice().sort((a, b) => b.length - a.length).join('|');
  const ING_HEAD_RE = new RegExp('^(' + ALT(INGREDIENT_CORE) + ')\\s*(?:[（(]([^）)]*)[）)])?$', 'i');
  const ING_WITH_DISH_RE = new RegExp('^(.+?)的(?:' + ALT(INGREDIENT_CORE) + ')\\s*(?:[（(]([^）)]*)[）)])?$', 'i');
  const STEP_HEAD_RE = new RegExp('^(?:' + ALT(STEP_CORE) + ')$', 'i');
  const STEP_WITH_DISH_RE = new RegExp('^(.+?)的(?:' + ALT(STEP_CORE) + ')$', 'i');
  const TIP_HEAD_RE = new RegExp('^(?:' + ALT(TIP_CORE) + ')(?:\\s*[/／、&和]\\s*(?:' + ALT(TIP_CORE) + '))*$', 'i');
  const TIP_WITH_DISH_RE = new RegExp('^(.+?)的(?:' + ALT(TIP_CORE) + ')(?:\\s*[/／、&和]\\s*(?:' + ALT(TIP_CORE) + '))*$', 'i');
  const DESC_HEAD_RE = new RegExp('^(?:' + ALT(DESC_CORE) + ')$', 'i');

  function looksLikeBulletLine(rawLine) {
    return /^\s*(?:[•·●○◦▪▫‣⁃∙]|[-*+–—]\s+)/.test(rawLine);
  }

  function classifyHeading(rawLine) {
    // 列表项不可能是章节标题（例如食材里的 “• 调味：盐…”）
    if (looksLikeBulletLine(rawLine)) return null;
    const raw = String(rawLine || '');
    // 以冒号结尾的 “调味：盐…” 不是标题；这里先把 markdown 标记去掉再判断
    const hasMdHeading = /^\s{0,3}#{1,6}\s+/.test(raw);

    let text = normalizeHeadingText(raw);
    if (!text) return null;

    // 带括号补充说明的标题：食材（约 2 人份） / 食材(2人份)
    let m = text.match(/^(.+?)\s*[（(]([^）)]*)[）)]\s*$/);
    if (m) {
      const base = cleanHeadingBase(m[1]);
      const paren = m[2].trim();
      const ingBase = ING_HEAD_RE.exec(base);
      if (ingBase) {
        const hints = [];
        if (ingBase[2] && ingBase[2].trim()) hints.push(ingBase[2].trim());
        if (/人份|人餐|份量|人食用/.test(paren)) hints.push(paren);
        return { type: 'ingredients', servingsHint: hints.find(h => /人份|人餐|份量|人食用/.test(h)) || '' };
      }
      const stepBase = STEP_HEAD_RE.test(base);
      if (stepBase) return { type: 'steps' };
    }

    // 完整标题行（允许结尾冒号，已在 cleanHeadingBase 中去掉）
    if (ING_HEAD_RE.test(text)) {
      const mm = ING_HEAD_RE.exec(text);
      return { type: 'ingredients', servingsHint: mm[2] && /人份|人餐|份量|人食用/.test(mm[2]) ? mm[2].trim() : '' };
    }
    m = text.match(ING_WITH_DISH_RE);
    if (m) return { type: 'ingredients', nameHint: cleanName(m[1]), servingsHint: m[2] && /人份|人餐|份量|人食用/.test(m[2]) ? m[2].trim() : '' };

    m = text.match(STEP_WITH_DISH_RE);
    if (m) return { type: 'steps', nameHint: cleanName(m[1]) };
    if (STEP_HEAD_RE.test(text)) return { type: 'steps' };

    m = text.match(TIP_WITH_DISH_RE);
    if (m) return { type: 'tips', nameHint: cleanName(m[1]) };
    if (TIP_HEAD_RE.test(text)) return { type: 'tips' };

    if (DESC_HEAD_RE.test(text)) return { type: 'description' };

    if (hasMdHeading) {
      // markdown 一级标题本身就带出菜名，但只有它能被识别为 “# 苦瓜炒蛋” 时才在 preamble 里处理
      return null;
    }
    return null;
  }

  /* ============================================================
   * 3) 适配点 B：步骤标记识别
   *    detectStepMarker(line, strongOnly) -> { strong, marker, rest } | null
   *    strong = 可脱离「做法步骤」章节独立出现的标记（步骤 1 / Step 1 / 第1步）
   * ============================================================ */
  function detectStepMarker(line, strongOnly) {
    const s = String(line || '').trim();
    if (!s) return null;
    let m;

    // 步骤 1 / 步骤1：…… / Step 2
    m = s.match(/^(?:步骤|step)\s*([0-9０-９]+|[一二三四五六七八九十百]+)\s*[:：、.\-—]?\s*(.*)$/i);
    if (m) return { strong: true, marker: m[1], rest: (m[2] || '').trim() };

    // 第 1 步 / 第一步：
    m = s.match(/^第\s*([0-9０-９]+|[一二三四五六七八九十百]+)\s*步\s*[:：、.\-—]?\s*(.*)$/);
    if (m) return { strong: true, marker: m[1], rest: (m[2] || '').trim() };

    if (strongOnly) return null;

    // (1) …… / （1）……
    m = s.match(/^[（(]\s*([0-9]+)\s*[)）]\s*(.*)$/);
    if (m) return { strong: false, marker: m[1], rest: (m[2] || '').trim() };

    // 1. …… / 1、…… / 1) ……
    m = s.match(/^([0-9]+)\s*[.、．)）]\s*(.*)$/);
    if (m) return { strong: false, marker: m[1], rest: (m[2] || '').trim() };

    // 1 ……
    m = s.match(/^([0-9]+)\s+(.+)$/);
    if (m) return { strong: false, marker: m[1], rest: (m[2] || '').trim() };

    // ① ② ③
    m = s.match(/^([①-⑳])\s*(.*)$/);
    if (m) return { strong: false, marker: m[1], rest: (m[2] || '').trim() };

    return null;
  }

  /* ============================================================
   * 4) 适配点 C：列表符号 & 子步骤
   * ============================================================ */
  function stripBullet(line) {
    const s = String(line || '').trim();
    let m = s.match(/^[•·●○◦▪▫‣⁃∙]\s*(.*)$/);
    if (m) return { changed: true, text: m[1].trim() };
    m = s.match(/^[-*+–—]\s+(.*)$/);
    if (m) return { changed: true, text: m[1].trim() };
    return { changed: false, text: s };
  }

  function stripAnyListMarker(line) {
    let r = stripBullet(line);
    if (r.changed) return r;
    const s = String(line || '').trim();
    let m;
    m = s.match(/^[（(]?\s*\d+\s*[)）.．、]\s*(.*)$/);
    if (m) return { changed: true, text: m[1].trim() };
    m = s.match(/^[①-⑳]\s*(.*)$/);
    if (m) return { changed: true, text: m[1].trim() };
    m = s.match(/^[A-Za-z]\s*[.)、]\s+(.*)$/);
    if (m) return { changed: true, text: m[1].trim() };
    return { changed: false, text: s };
  }

  function parseSubstep(rawLine) {
    const s = String(rawLine || '').trim();
    if (!s) return null;
    let m = s.match(/^[•·●○◦▪▫‣⁃∙]\s*(.*)$/);
    if (m) return m[1].trim() || null;
    m = s.match(/^[-–—]\s+(.*)$/);
    if (m) return m[1].trim() || null;
    m = s.match(/^[（(]?\s*[a-zA-Z0-9一二三四五六七八九十]+\s*[)）.．、]\s+(.*)$/);
    if (m) return m[1].trim() || null;
    return null;
  }

  // 缩进宽度：Tab 按 4 个空格计；用于判断「顶层步骤 / 缩进子步骤」
  function lineIndentWidth(rawLine) {
    const m = String(rawLine || '').match(/^[\t ]*/);
    const s = m ? m[0] : '';
    let width = 0;
    for (let i = 0; i < s.length; i++) width += s[i] === '\t' ? 4 : 1;
    return width;
  }

  function findNextNonEmptyLine(rawLines, fromIndex) {
    for (let i = fromIndex + 1; i < rawLines.length; i++) {
      const raw = rawLines[i];
      const trimmed = String(raw || '').trim();
      if (trimmed) return { index: i, raw, trimmed };
    }
    return null;
  }

  function markerNumber(marker) {
    const s = String(marker || '').replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
    if (!/^[0-9]+$/.test(s)) return NaN;
    return Number(s);
  }

  // 判断一行编号文本是否是「分组步骤式」的开头：
  //   - 下一行是缩进更深的编号 / 列表项（如 1. 备料 后跟 Tab + 1. …）；或
  //   - 下一行同级编号正好是连续的下一个数字（如 1. … / 2. … 且没有缩进子项）。
  function looksLikeOutlineStart(rawLines, index, marker, requireIndentedChild) {
    if (!marker || marker.strong) return false;
    const baseIndent = lineIndentWidth(rawLines[index]);
    const next = findNextNonEmptyLine(rawLines, index);
    if (!next) return false;
    const nextIndent = lineIndentWidth(next.raw);
    const nextMarker = detectStepMarker(next.trimmed, false);
    if (nextIndent > baseIndent && (nextMarker || parseSubstep(next.raw))) return true;
    if (requireIndentedChild) return false;
    if (nextIndent === baseIndent && nextMarker && !nextMarker.strong) {
      const a = markerNumber(marker.marker);
      const b = markerNumber(nextMarker.marker);
      if (isFinite(a) && isFinite(b) && b === a + 1) return true;
    }
    return false;
  }

  /* ============================================================
   * 5) 适配点 D：食材行 / 小贴士行切分
   *    parseIngredientLine(line) -> { name, amount } | null
   * ============================================================ */
  function stripIngredientPrefix(line) {
    return stripAnyListMarker(line).text.replace(/^[：:]\s*/, '').trim();
  }

  function parseIngredientLine(rawLine) {
    const s = stripIngredientPrefix(rawLine);
    if (!s) return null;
    // 纯分隔说明/装饰行忽略
    if (/^[-=—_*·\s]+$/.test(s)) return null;

    let m;

    // (a) 冒号分隔：调味：盐、糖少许…
    m = s.match(/^([^：:]{1,14})[：:]\s*(.+)$/);
    if (m && m[1].trim() && m[2].trim()) {
      return { name: m[1].trim(), amount: m[2].trim() };
    }

    // (b) 空白分隔，且右侧看起来像用量（支持 “约 2 个 / 2–4 个 / 一根（300克） / 适量”）
    const qtyStart = '(?:约|大约|大概|将近|切|共)?\\s*(?:[0-9０-９]+(?:\\.[0-9]+)?|[' + CN_NUM + ']+)' +
      '(?:\\s*[-–—~～至到]\\s*(?:[0-9０-９]+|[' + CN_NUM + ']+))?\\s*.+';
    const amountLike = new RegExp('^(?:' + qtyStart + '|' + AMOUNT_WORDS + ')$');
    m = s.match(/^(.+?)\s+(\S.*)$/);
    if (m) {
      // 找到最靠左、右侧仍像用量的拆分点（这样 “olive oil 2 tbsp” 不会被拆成 olive / oil 2 tbsp）
      const candidates = [];
      const re = /\s+/g;
      let mm;
      while ((mm = re.exec(s))) {
        const left = s.slice(0, mm.index).trim();
        const right = s.slice(mm.index + mm[0].length).trim();
        if (left && right) candidates.push({ left, right });
      }
      const hit = candidates.find(c => amountLike.test(c.right));
      if (hit) return { name: hit.left.replace(/[：:]\s*$/, '').trim(), amount: hit.right };
      // 极简 A B 形式：取第一段空白拆分
      const parts = s.split(/\s+/);
      if (parts.length >= 2 && parts[0]) {
        return { name: parts[0], amount: parts.slice(1).join(' ').trim() };
      }
    }

    // (c) 无空白：名称紧跟用量，如 “五花肉500克”“盐适量”“生抽1勺”
    const unitTail = new RegExp('((?:约|大约)?\\s*(?:[0-9０-９]+(?:\\.[0-9]+)?|[' + CN_NUM + ']+)\\s*(?:' + WATER_UNITS + ').*|(?:' + AMOUNT_WORDS + '))$', 'i');
    m = s.match(unitTail);
    if (m && m[1] && s.slice(0, s.length - m[1].length).trim()) {
      return { name: s.slice(0, s.length - m[1].length).trim(), amount: m[1].trim() };
    }

    return { name: s, amount: '' };
  }

  function parseTipLine(rawLine, hasCurrent) {
    const s = String(rawLine || '').trim();
    const stripped = stripAnyListMarker(s);
    if (stripped.changed) return { startNew: true, text: stripped.text };
    // 没有任何列表符号的续行，合并到上一条；若还没有上一条则新建
    return { startNew: !hasCurrent, text: s };
  }

  function joinContinuation(prev, next) {
    if (!prev) return next;
    const a = prev.slice(-1);
    const b = next.slice(0, 1);
    // 中文与中文之间直接相连；英文/数字之间补空格；若上一段以句末标点结束则换行分段
    if (/[。！？!?；;：:]/.test(a)) return prev + '\n' + next;
    if (/[A-Za-z0-9]/.test(a) && /[A-Za-z0-9]/.test(b)) return prev + ' ' + next;
    return prev + next;
  }

  /* ============================================================
   * 6) 主流程：按章节状态机消费每一行
   * ============================================================ */
  function parseRecipeText(raw, opts) {
    const options = opts || {};
    const src = normalizeSource(raw);
    if (!src.trim()) {
      return { ok: false, error: 'Paste a recipe first.' };
    }

    const rawLines = src.split('\n');
    let state = 'preamble';
    let anyHeading = false;
    let usedStrongStepMarker = false;
    let usedOutlineMarker = false;
    let nameHint = '';
    let servingsHint = '';
    const preamble = [];
    const descSection = [];
    const ingredients = [];
    const steps = [];
    const tips = [];
    let currentStep = null;
    let currentStepIndent = null;
    let hasTip = false;

    for (let lineIndex = 0; lineIndex < rawLines.length; lineIndex++) {
      const rawLine = rawLines[lineIndex];
      const trimmed = rawLine.trim();
      const indent = lineIndentWidth(rawLine);

      if (!trimmed) {
        // 空行只作为段落分隔；当前步骤/小贴士保持打开，便于跨行续写
        continue;
      }

      // ---- 章节标题 ----
      const heading = classifyHeading(rawLine);
      if (heading) {
        anyHeading = true;
        if (heading.nameHint) nameHint = heading.nameHint;
        if (heading.servingsHint) servingsHint = heading.servingsHint;

        if (heading.type === 'description') {
          state = 'description';
          currentStep = null;
          currentStepIndent = null;
          hasTip = tips.length > 0;
          continue;
        }
        state = heading.type;
        if (heading.type === 'steps') {
          currentStep = null;
          currentStepIndent = null;
        }
        if (heading.type === 'tips') hasTip = tips.length > 0;
        continue;
      }

      // ---- 开头自由段落 ----
      if (state === 'preamble') {
        const weakMarker = detectStepMarker(trimmed, false);
        if (weakMarker && looksLikeOutlineStart(rawLines, lineIndex, weakMarker, false)) {
          state = 'steps';
          usedOutlineMarker = true;
          currentStepIndent = indent;
          currentStep = { text: weakMarker.rest || '', substeps: [] };
          steps.push(currentStep);
          continue;
        }
        preamble.push(trimmed);
        continue;
      }
      if (state === 'description') {
        descSection.push(trimmed);
        continue;
      }

      // ---- 没有任何章节标题时，强步骤标记也能把状态切到「步骤」 ----
      if (state !== 'steps') {
        const strongMarker = detectStepMarker(trimmed, true);
        if (strongMarker) {
          state = 'steps';
          usedStrongStepMarker = true;
          currentStepIndent = indent;
          currentStep = { text: strongMarker.rest || '', substeps: [] };
          steps.push(currentStep);
          continue;
        }
      }

      // ---- 食材 ----
      if (state === 'ingredients') {
        // 食材标题后直接跟「1. 备料 / 2. 过程」这种缩进分组时，切换到步骤
        const weakOutline = detectStepMarker(trimmed, false);
        if (weakOutline && looksLikeOutlineStart(rawLines, lineIndex, weakOutline, true)) {
          state = 'steps';
          usedOutlineMarker = true;
          currentStepIndent = indent;
          currentStep = { text: weakOutline.rest || '', substeps: [] };
          steps.push(currentStep);
          continue;
        }
        const ing = parseIngredientLine(rawLine);
        if (ing) ingredients.push(ing);
        continue;
      }

      // ---- 做法步骤 ----
      if (state === 'steps') {
        const marker = detectStepMarker(trimmed, false);
        if (marker) {
          // 强标记（步骤 1 / Step 2 / 第 3 步）始终另起主步骤
          if (marker.strong) {
            usedStrongStepMarker = true;
            currentStepIndent = indent;
            currentStep = { text: marker.rest || '', substeps: [] };
            steps.push(currentStep);
            continue;
          }
          // 比当前主步骤缩进更深的编号，视为该步的子步骤
          if (currentStep && currentStepIndent != null && indent > currentStepIndent) {
            if (marker.rest) currentStep.substeps.push(marker.rest);
            usedOutlineMarker = true;
            continue;
          }
          currentStepIndent = indent;
          currentStep = { text: marker.rest || '', substeps: [] };
          steps.push(currentStep);
          continue;
        }

        const sub = parseSubstep(rawLine);
        if (sub) {
          if (!currentStep) {
            currentStep = { text: '', substeps: [] };
            currentStepIndent = indent;
            steps.push(currentStep);
          }
          currentStep.substeps.push(sub);
          continue;
        }

        if (!currentStep) {
          currentStep = { text: trimmed, substeps: [] };
          currentStepIndent = indent;
          steps.push(currentStep);
        } else if (currentStep.text) {
          currentStep.text = joinContinuation(currentStep.text, trimmed);
        } else {
          currentStep.text = trimmed;
        }
        continue;
      }

      // ---- 小贴士 ----
      if (state === 'tips') {
        const tip = parseTipLine(rawLine, hasTip);
        if (tip.startNew) {
          tips.push(tip.text);
        } else {
          tips[tips.length - 1] = joinContinuation(tips[tips.length - 1], tip.text);
        }
        hasTip = true;
        continue;
      }
    }

    // ---- 收尾：标题 / 简介 / 菜名 ----
    let detectedName = cleanName(nameHint);
    const preambleLines = [];
    for (let i = 0; i < preamble.length; i++) {
      const line = preamble[i];
      const mdTitle = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
      const bracketed = line.match(/^[【\[](.+?)[】\]]\s*$/);
      if (!detectedName && preambleLines.length === 0 && i === 0 && (mdTitle || bracketed)) {
        detectedName = cleanName(mdTitle ? mdTitle[1] : bracketed[1]);
        continue;
      }
      preambleLines.push(stripMarkdown(line));
    }

    const descriptionParts = [];
    if (preambleLines.length) descriptionParts.push(preambleLines.join('\n'));
    if (descSection.length) descriptionParts.push(descSection.join('\n'));
    const description = descriptionParts.join('\n').trim();

    const overrideName = cleanName(options.name || '');
    const name = overrideName || detectedName;

    // 清理空步骤 / 多余空白
    const cleanSteps = steps
      .map(s => ({
        text: String(s.text || '').replace(/[ \t]+\n/g, '\n').trim(),
        substeps: s.substeps.map(x => String(x || '').trim()).filter(Boolean)
      }))
      .filter(s => s.text || s.substeps.length);

    if (!ingredients.length && !cleanSteps.length) {
      return {
        ok: false,
        error: 'No ingredients or steps detected. Check the text format, or use Manual Entry instead.'
      };
    }

    let format = 'plain';
    let formatLabel = 'Freeform';
    if (usedOutlineMarker) {
      format = 'outline';
      formatLabel = 'Grouped steps';
    } else if (usedStrongStepMarker) {
      format = 'numbered';
      formatLabel = 'Numbered steps';
    } else if (anyHeading) {
      format = 'sectioned';
      formatLabel = 'Sectioned';
    }

    const warnings = [];
    if (!name) warnings.push('No dish name found in the text — enter one above.');
    if (!ingredients.length) warnings.push('No ingredients detected — you can add them manually in the form.');
    if (!cleanSteps.length) warnings.push('No steps detected — you can add them manually in the form.');

    return {
      ok: true,
      format,
      formatLabel,
      name,
      nameDetected: !!detectedName,
      nameSource: overrideName ? 'input' : (detectedName ? 'text' : 'none'),
      description,
      servings: servingsHint,
      ingredients,
      steps: cleanSteps,
      tips,
      warnings
    };
  }

  return {
    parseRecipeText,
    // 以下导出主要供单元测试 / 未来扩展使用
    _internals: {
      normalizeSource,
      classifyHeading,
      detectStepMarker,
      parseIngredientLine,
      parseTipLine,
      cleanName
    }
  };
});
