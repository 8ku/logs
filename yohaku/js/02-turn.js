/* ============================================================
   Page curl · iBooks-style 2D canvas page turn
   ------------------------------------------------------------
   Pages are snapshotted through SVG <foreignObject>. During a
   turn the leaf is drawn on a canvas as a rolled sheet: the
   flat front keeps the page content, while the curled-over
   back is plain paper (base tone + soft curvature lighting,
   shadows and a crisp crease). Page content is never drawn on
   the back, so no shrunken "mini page" appears. The revealed
   page stays in the DOM, full-size and crisp, underneath.
   ============================================================ */
const XHTML_NS = 'http://www.w3.org/1999/xhtml';
let cachedCssText = null;
let activeTurn = null;      // animation { dir, snaps, progress, anchorY, raf }
let activeDrag = null;      // drag session { dir, token, ready, snaps, progress, anchorY, released, target, raf, failed, cancelled }
let turnToken = 0;

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function getCssText() {
  if (cachedCssText == null) {
    cachedCssText = $$('style').map(s => s.textContent || '').join('\n');
  }
  return cachedCssText;
}

function snapshotRoot(el, W, H) {
  const root = document.createElementNS(XHTML_NS, 'div');
  const cs = getComputedStyle(document.documentElement);
  const parts = [
    'width:' + W + 'px', 'height:' + H + 'px', 'overflow:hidden', 'position:relative',
    'background:' + getComputedStyle(el).backgroundColor,
    'font-family:' + getComputedStyle(document.body).fontFamily
  ];
  for (let i = 0; i < cs.length; i++) {
    const prop = cs[i];
    if (prop.slice(0, 2) === '--') {
      const v = cs.getPropertyValue(prop).trim();
      if (v) parts.push(prop + ':' + v);
    }
  }
  root.setAttribute('style', parts.join(';'));
  const styleEl = document.createElementNS(XHTML_NS, 'style');
  // SVG images cannot load external resources; strip remote @font-face rules so a
  // pending/blocked web-font request can never stall or break the snapshot.
  styleEl.textContent = getCssText().replace(/@font-face\s*\{[^}]*\}/gi, '');
  root.appendChild(styleEl);

  const clone = el.cloneNode(true);
  const ecs = getComputedStyle(el);
  clone.style.width = '100%';
  clone.style.height = '100%';
  clone.style.opacity = '1';
  clone.style.visibility = 'visible';
  clone.style.transform = 'none';
  clone.style.background = ecs.background;
  clone.style.backgroundColor = ecs.backgroundColor;
  clone.style.backgroundImage = ecs.backgroundImage;
  clone.style.boxShadow = 'none';
  clone.style.borderRadius = '0';
  clone.removeAttribute('id');
  $$('[id]', clone).forEach(n => n.removeAttribute('id'));
  root.appendChild(clone);
  return root;
}

function rasterizeElement(el, W, H, dpr) {
  return new Promise((resolve, reject) => {
    let svg;
    try {
      const root = snapshotRoot(el, W, H);
      const xml = new XMLSerializer().serializeToString(root);
      const fixedXml = /xmlns=/.test(xml.slice(0, xml.indexOf('>') + 1)) ? xml : xml.replace('<div ', '<div xmlns="' + XHTML_NS + '" ');
      svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * dpr}" height="${H * dpr}" viewBox="0 0 ${W} ${H}">` +
        `<foreignObject x="0" y="0" width="${W}" height="${H}">${fixedXml}</foreignObject></svg>`;
    } catch (e) { reject(e); return; }

    const img = new Image();
    img.decoding = 'sync';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        // touch a pixel to make sure the canvas is readable (not tainted)
        ctx.getImageData(0, 0, 1, 1);
        resolve(canvas);
      } catch (e) { reject(e); }
    };
    img.onerror = () => reject(new Error('Page snapshot could not be rendered'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

function captureTurnSnapshots(dir) {
  const book = $('#book');
  const rect = book.getBoundingClientRect();
  const W = Math.round(rect.width);
  const H = Math.round(rect.height);
  if (W < 20 || H < 20) return Promise.reject(new Error('No page size'));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const list = sortedEntries();
  const idx = list.findIndex(e => e.date === state.currentDate);
  const targetEntry = list[idx + dir];
  if (!targetEntry) return Promise.reject(new Error('No neighbour page'));
  const currentEl = $('#pageHost .page');
  if (!currentEl) return Promise.reject(new Error('No current page'));

  // The sheet being turned is always the current page; the page underneath is always the target.
  // Only the flat front of the sheet uses the snapshot: the curled-over back is plain paper.
  // The revealed page stays in the DOM, so it is always full-size, crisp and uses the real web font.
  const paper = getComputedStyle(book).backgroundColor;
  return rasterizeElement(currentEl, W, H, dpr).then(sheet => ({ dir, W, H, dpr, sheet, paper }));
}

let turnUnderShown = false;

function showTurnUnderPage(dir) {
  const host = $('#pageHost');
  const list = sortedEntries();
  const idx = list.findIndex(e => e.date === state.currentDate);
  const target = list[idx + dir];
  if (!host || !target) return false;
  host.innerHTML = displayPageHTML(target, idx + dir + 1, list.length, { noEnter: true });
  const sc = host.querySelector('.page-scroll');
  if (sc) sc.scrollTop = 0;
  turnUnderShown = true;
  return true;
}

function restoreTurnPage() {
  if (!turnUnderShown) return;
  turnUnderShown = false;
  const cur = $('#pageHost .page');
  if (!cur || cur.dataset.date !== state.currentDate) renderPage();
}

/* ---------- curl geometry ---------- */
function curlFoldAt(y, f, lean, H) {
  const v = (y / H) * 2 - 1;
  return f + lean * v;
}
function curlGeometry(y, f, lean, H, W, k, rev) {
  const foldY = curlFoldAt(y, f, lean, H);
  // d = width of the peeled slice (forward: right of the fold, backward: left of the fold)
  const d = rev ? clamp(foldY, 0, W) : clamp(W - foldY, 0, W);
  // room = how far the roll can extend away from the fold before leaving the page
  const room = rev ? clamp(W - foldY, 0, W) : clamp(foldY, 0, W);
  const b = Math.min(room, k * d);
  return { foldY, d, b };
}

function drawCurlFrame(snaps, p, anchorY) {
  const canvas = $('#turnCanvas');
  if (!canvas) return;
  const { W, H, dpr, sheet, dir } = snaps;
  const ctx = canvas.getContext('2d');
  const dw = canvas.width, dh = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, dw, dh);

  if (p < 0) return;

  // Work in CSS-pixel coordinates; the transform maps onto the HiDPI canvas.
  // The canvas stays transparent where the sheet has been peeled away: the live
  // target page in #pageHost shows through with its real fonts and layout.
  const pw = W, ph = H;
  const dprX = dw / pw;
  const dprY = dh / ph;
  ctx.setTransform(dprX, 0, 0, dprY, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // Fully turned: the live target page underneath is already in place.
  if (p >= 0.9995) return;

  // dir = +1: fold sweeps right -> left (next page is revealed on the right).
  // dir = -1: the same geometry mirrored horizontally; fold sweeps left -> right.
  const rev = dir === -1;
  const f = rev ? pw * p : pw * (1 - p);
  const anchor = clamp((anchorY == null ? 0.5 : anchorY), 0, 1);
  const lean = (anchor - 0.5) * 2 * pw * 0.075 * Math.sin(Math.PI * p);
  const sLean = rev ? -lean : lean;
  const k = 0.46 + 0.09 * Math.sin(Math.PI * p);
  const dark = state.theme === 'dark';
  const back = snaps.paper || (dark ? 'rgb(34, 32, 28)' : 'rgb(252, 249, 242)');

  const foldTop = curlFoldAt(0, f, sLean, ph);
  const foldBottom = curlFoldAt(ph, f, sLean, ph);
  const mid = curlGeometry(ph / 2, f, sLean, ph, pw, k, rev);
  const bMid = mid.b;
  const foldMid = clamp(f, 0, pw);
  const inner = rev ? 0 : pw;   // the revealed target page lies on this side
  const outer = rev ? pw : 0;   // the flat front of the sheet lies on this side

  // 1 · soft shadow cast on the revealed page, fading away from the fold
  if (f > 0 && f < pw) {
    const gx = foldMid;
    const reach = pw * 0.2;
    const sg = rev
      ? ctx.createLinearGradient(gx - 2, 0, Math.max(0, gx - reach), 0)
      : ctx.createLinearGradient(gx + 2, 0, Math.min(pw, gx + reach), 0);
    sg.addColorStop(0, dark ? 'rgba(0,0,0,.58)' : 'rgba(28,19,10,.33)');
    sg.addColorStop(0.35, dark ? 'rgba(0,0,0,.26)' : 'rgba(28,19,10,.13)');
    sg.addColorStop(1, 'rgba(28,19,10,0)');
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(foldTop, 0);
    ctx.lineTo(inner, 0);
    ctx.lineTo(inner, ph);
    ctx.lineTo(foldBottom, ph);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, pw, ph);
    ctx.restore();
  }

  // 2 · soft shadow cast by the raised roll onto the flat front of the sheet
  if (bMid > 0.5) {
    const reach = pw * 0.07;
    const fg = rev
      ? ctx.createLinearGradient(Math.min(pw, f + reach), 0, Math.max(0, f - 2), 0)
      : ctx.createLinearGradient(Math.max(0, f - reach), 0, Math.min(pw, f + 2), 0);
    fg.addColorStop(0, 'rgba(20,14,8,0)');
    fg.addColorStop(1, dark ? 'rgba(0,0,0,.5)' : 'rgba(22,15,8,.26)');
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(outer, 0);
    ctx.lineTo(clamp(foldTop, 0, pw), 0);
    ctx.lineTo(clamp(foldBottom, 0, pw), ph);
    ctx.lineTo(outer, ph);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, pw, ph);
    ctx.restore();
  }

  // 3 · flat front of the sheet (the only place page content is ever drawn)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(outer, 0);
  ctx.lineTo(clamp(foldTop, 0, pw), 0);
  ctx.lineTo(clamp(foldBottom, 0, pw), ph);
  ctx.lineTo(outer, ph);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(sheet, 0, 0, pw, ph);
  // gentle darkening near the curl
  if (p > 0.0005) {
    const sA = rev ? clamp(f + pw * 0.055, 0, pw) : clamp(f - pw * 0.055, 0, pw);
    const sB = clamp(f, 0, pw);
    const frontShade = ctx.createLinearGradient(sA, 0, sB, 0);
    frontShade.addColorStop(0, 'rgba(20,14,8,0)');
    frontShade.addColorStop(1, dark ? 'rgba(0,0,0,.3)' : 'rgba(20,14,8,.14)');
    ctx.fillStyle = frontShade;
    ctx.fillRect(0, 0, pw, ph);
  }
  ctx.restore();

  // 4 · the curled-over back: plain paper, never page content
  const samples = [];
  const N = 48;
  for (let i = 0; i <= N; i++) {
    const y = ph * i / N;
    const gy = curlGeometry(y, f, sLean, ph, pw, k, rev);
    samples.push({
      y,
      fold: gy.foldY,
      outer: rev ? gy.foldY + gy.b : gy.foldY - gy.b
    });
  }

  if (bMid > 0.8) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(samples[0].outer, samples[0].y);
    for (let i = 1; i < samples.length; i++) ctx.lineTo(samples[i].outer, samples[i].y);
    for (let i = samples.length - 1; i >= 0; i--) ctx.lineTo(samples[i].fold, samples[i].y);
    ctx.closePath();
    ctx.clip();

    // paper back base tone
    ctx.fillStyle = back;
    ctx.fillRect(0, 0, pw, ph);

    // curvature lighting across the roll (outer edge -> fold)
    const edgeX = rev ? Math.min(pw, foldMid + bMid) : Math.max(0, foldMid - bMid);
    const bg = ctx.createLinearGradient(edgeX, 0, foldMid, 0);
    if (dark) {
      bg.addColorStop(0.00, 'rgba(0,0,0,.55)');
      bg.addColorStop(0.06, 'rgba(0,0,0,.22)');
      bg.addColorStop(0.22, 'rgba(255,238,214,.16)');
      bg.addColorStop(0.46, 'rgba(255,238,214,.05)');
      bg.addColorStop(0.72, 'rgba(0,0,0,.08)');
      bg.addColorStop(0.92, 'rgba(0,0,0,.26)');
      bg.addColorStop(1.00, 'rgba(0,0,0,.46)');
    } else {
      bg.addColorStop(0.00, 'rgba(96,72,44,.34)');
      bg.addColorStop(0.08, 'rgba(96,72,44,.10)');
      bg.addColorStop(0.26, 'rgba(255,255,252,.54)');
      bg.addColorStop(0.48, 'rgba(255,254,249,.22)');
      bg.addColorStop(0.74, 'rgba(110,82,50,.05)');
      bg.addColorStop(0.92, 'rgba(96,72,44,.18)');
      bg.addColorStop(1.00, 'rgba(52,38,20,.38)');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, pw, ph);

    // soft darkening at the very top and bottom of the curled sheet
    const vg = ctx.createLinearGradient(0, 0, 0, ph);
    vg.addColorStop(0, dark ? 'rgba(0,0,0,.34)' : 'rgba(60,42,24,.18)');
    vg.addColorStop(0.10, 'rgba(0,0,0,0)');
    vg.addColorStop(0.90, 'rgba(0,0,0,0)');
    vg.addColorStop(1, dark ? 'rgba(0,0,0,.38)' : 'rgba(60,42,24,.2)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, pw, ph);
    ctx.restore();

    // outer paper edge (subtle shadow line + glint just inside it)
    const inX = rev ? -1.3 : 1.3;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(samples[0].outer, samples[0].y);
    for (let i = 1; i < samples.length; i++) ctx.lineTo(samples[i].outer, samples[i].y);
    ctx.strokeStyle = dark ? 'rgba(0,0,0,.55)' : 'rgba(84,62,36,.4)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(samples[0].outer + inX, samples[0].y);
    for (let i = 1; i < samples.length; i++) ctx.lineTo(samples[i].outer + inX, samples[i].y);
    ctx.strokeStyle = dark ? 'rgba(255,235,210,.14)' : 'rgba(255,255,255,.55)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  // 5 · crisp crease along the fold
  if (p > 0.0005) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(foldTop, 0);
    ctx.lineTo(foldBottom, ph);
    ctx.strokeStyle = dark ? 'rgba(255,236,210,.28)' : 'rgba(255,255,255,.72)';
    ctx.lineWidth = 1.15;
    ctx.stroke();
    ctx.beginPath();
    const edgeOff = rev ? 1.1 : -1.1;
    ctx.moveTo(foldTop + edgeOff, 0);
    ctx.lineTo(foldBottom + edgeOff, ph);
    ctx.strokeStyle = dark ? 'rgba(0,0,0,.48)' : 'rgba(40,28,14,.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
}

/* ---------- canvas setup ---------- */
function openCurlCanvas(snaps) {
  const canvas = $('#turnCanvas');
  canvas.width = Math.round(snaps.W * snaps.dpr);
  canvas.height = Math.round(snaps.H * snaps.dpr);
  if (!showTurnUnderPage(snaps.dir)) return;
  canvas.classList.add('is-on');
  drawCurlFrame(snaps, 0, 0.5);
}
function closeCurlCanvas() {
  const canvas = $('#turnCanvas');
  if (!canvas) return;
  canvas.classList.remove('is-on');
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

function cleanupTurn(keepUnder) {
  if (activeTurn && activeTurn.raf) cancelAnimationFrame(activeTurn.raf);
  activeTurn = null;
  activeDrag = null;
  closeCurlCanvas();
  if (keepUnder) turnUnderShown = false;
  else restoreTurnPage();
  updateArrows();
}

function finishTurn(dir, snaps) {
  cleanupTurn(true);
  applyTurnCommit(dir);
}

/* ---------- programmatic turn (buttons / keyboard) ---------- */
function programmaticTurn(dir) {
  if (!neighborDate(dir) || state.editing) return;
  if (activeTurn || activeDrag) return;
  if (prefersReducedMotion()) { applyTurnCommit(dir); return; }
  const token = ++turnToken;
  const placeholder = { dir, ready: false };
  activeDrag = placeholder;
  captureTurnSnapshots(dir).then(snaps => {
    if (token !== turnToken || activeDrag !== placeholder) return;
    activeDrag = null;
    openCurlCanvas(snaps);
    const start = performance.now();
    const duration = 720;
    const turn = { dir, snaps, progress: 0, anchorY: 0.5, raf: 0 };
    activeTurn = turn;
    const tick = (now) => {
      if (activeTurn !== turn) return;
      const t = clamp((now - start) / duration, 0, 1);
      const p = easeInOutCubic(t);
      turn.progress = p;
      drawCurlFrame(snaps, p, 0.5);
      if (t < 1) {
        turn.raf = requestAnimationFrame(tick);
      } else {
        finishTurn(dir, snaps);
      }
    };
    turn.raf = requestAnimationFrame(tick);
  }).catch(() => {
    if (token !== turnToken || activeDrag !== placeholder) return;
    activeDrag = null;
    fallbackTurn(dir);
  });
}

function fallbackTurn(dir) {
  const host = $('#pageHost');
  if (!host || !neighborDate(dir)) { applyTurnCommit(dir); return; }
  if (prefersReducedMotion()) { applyTurnCommit(dir); return; }
  const outCls = dir === 1 ? 'fb-out-next' : 'fb-out-prev';
  const inCls = dir === 1 ? 'fb-in-next' : 'fb-in-prev';
  host.classList.add(outCls);
  setTimeout(() => {
    host.classList.remove(outCls);
    applyTurnCommit(dir);
    const fresh = $('#pageHost');
    fresh.classList.add(inCls);
    setTimeout(() => fresh.classList.remove(inCls), 300);
  }, 200);
}

/* ---------- pointer-driven turn ---------- */
function beginTurnDrag(dir) {
  if (!neighborDate(dir) || state.editing) return null;
  if (prefersReducedMotion()) return null;
  const token = ++turnToken;
  const session = {
    dir, token, ready: false, snaps: null, progress: 0, anchorY: 0.5,
    released: false, target: 0, raf: 0, startTime: 0, from: 0, failed: false, cancelled: false
  };
  activeDrag = session;
  captureTurnSnapshots(dir).then(snaps => {
    if (session.cancelled || token !== turnToken) return;
    session.snaps = snaps;
    session.ready = true;
    openCurlCanvas(snaps);
    if (session.released) {
      animateDragRelease(session);
    } else {
      drawCurlFrame(snaps, session.progress, session.anchorY);
    }
  }).catch(() => {
    if (session.cancelled || token !== turnToken) return;
    session.failed = true;
    if (session.released) {
      if (session.target >= 0.5) fallbackTurn(session.dir); else cleanupTurn();
    }
  });
  return session;
}

function updateTurnDrag(session, progress, anchorY) {
  if (!session) return;
  session.progress = clamp(progress, 0, 1);
  if (anchorY != null) session.anchorY = anchorY;
  if (session.ready && !session.released) {
    drawCurlFrame(session.snaps, session.progress, session.anchorY);
  }
}

function animateDragRelease(session) {
  if (!session || !session.ready) return;
  if (session.raf) cancelAnimationFrame(session.raf);
  const from = session.progress;
  const to = clamp(session.target, 0, 1);
  if (Math.abs(to - from) < 0.001) {
    if (to >= 0.999) finishTurn(session.dir, session.snaps);
    else cleanupTurn();
    return;
  }
  const duration = 260 + 300 * Math.abs(to - from);
  const ease = to === 0 ? easeOutCubic : easeInOutCubic;
  const start = performance.now();
  const tick = (now) => {
    if (activeDrag !== session) return;
    const t = clamp((now - start) / duration, 0, 1);
    const p = from + (to - from) * ease(t);
    session.progress = p;
    drawCurlFrame(session.snaps, p, session.anchorY);
    if (t < 1) {
      session.raf = requestAnimationFrame(tick);
    } else {
      session.raf = 0;
      if (to >= 0.999) finishTurn(session.dir, session.snaps);
      else cleanupTurn();
    }
  };
  session.raf = requestAnimationFrame(tick);
}

function releaseTurnDrag(session, target) {
  if (!session || session.cancelled) return;
  session.released = true;
  session.target = clamp(target, 0, 1);
  if (session.ready) animateDragRelease(session);
  else if (session.failed) {
    if (session.target >= 0.5) fallbackTurn(session.dir); else cleanupTurn();
  }
}

function cancelTurnDrag(session, immediate) {
  if (!session) return;
  session.cancelled = true;
  if (activeDrag === session) activeDrag = null;
  if (immediate || !session.ready) {
    if (activeDrag == null) { closeCurlCanvas(); restoreTurnPage(); }
  } else {
    // animate it back closed, but no longer tied to the pointer
    activeDrag = session;
    session.cancelled = false;
    session.released = true;
    session.target = 0;
    animateDragRelease(session);
  }
}

function abortActiveTurn() {
  turnToken++;
  cleanupTurn();
}
