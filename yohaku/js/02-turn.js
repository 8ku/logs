/* ============================================================
   Page curl · iBooks-style 2D canvas page turn
   ------------------------------------------------------------
   Pages are snapshotted through SVG <foreignObject>, then a
   rolled sheet is rendered strip-by-strip with lighting, a
   foreshortened back side, cast shadows and a crisp fold edge.
   ============================================================ */
const XHTML_NS = 'http://www.w3.org/1999/xhtml';
let cachedCssText = null;
let activeTurn = null;      // animation or ready snapshot { dir, snaps, progress, anchorY, raf }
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
  // Only the sheet is rasterized: the revealed page stays in the DOM, so it is always full-size,
  // crisp, and rendered with the real web font instead of a snapshot.
  // Direction only flips the geometry inside drawCurlFrame().
  return rasterizeElement(currentEl, W, H, dpr).then(sheet => ({ dir, W, H, dpr, sheet }));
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
  // room = how far the roll can extend past the fold before leaving the page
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
  // Fully turned: the live target page underneath is already in place.
  if (p >= 0.9995) return;

  // dir = +1: fold sweeps right -> left (next page is revealed on the right).
  // dir = -1: the same geometry mirrored horizontally; fold sweeps left -> right.
  const rev = dir === -1;
  const f = rev ? pw * p : pw * (1 - p);
  const anchor = clamp((anchorY == null ? 0.5 : anchorY), 0, 1);
  const lean = (anchor - 0.5) * 2 * pw * 0.085 * Math.sin(Math.PI * p);
  const sLean = rev ? -lean : lean;
  const k = 0.64 + 0.10 * Math.sin(Math.PI * p);
  const dark = state.theme === 'dark';

  const foldTop = curlFoldAt(0, f, sLean, ph);
  const foldBottom = curlFoldAt(ph, f, sLean, ph);
  const bMid = curlGeometry(ph / 2, f, sLean, ph, pw, k, rev).b;

  // 1 · soft shadow cast on the page underneath, along the fold
  if (bMid > 1 || (f > 0 && f < pw)) {
    const gx = clamp(f, 0, pw);
    const sg = rev
      ? ctx.createLinearGradient(gx + 2, 0, Math.max(0, gx - pw * 0.16), 0)
      : ctx.createLinearGradient(gx - 2, 0, Math.min(pw, gx + pw * 0.16), 0);
    sg.addColorStop(0, dark ? 'rgba(0,0,0,.52)' : 'rgba(24,16,8,.34)');
    sg.addColorStop(0.38, dark ? 'rgba(0,0,0,.2)' : 'rgba(24,16,8,.14)');
    sg.addColorStop(1, 'rgba(24,16,8,0)');
    const inner = rev ? 0 : pw;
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

  // 2 · remaining flat front of the sheet
  const outer = rev ? pw : 0;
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
    const sA = rev ? Math.min(pw, f + pw * 0.1) : Math.max(0, f - pw * 0.1);
    const sB = rev ? Math.min(pw, f) : Math.max(0, f);
    const frontShade = ctx.createLinearGradient(sA, 0, sB, 0);
    frontShade.addColorStop(0, 'rgba(20,14,8,0)');
    frontShade.addColorStop(1, dark ? 'rgba(0,0,0,.28)' : 'rgba(20,14,8,.12)');
    ctx.fillStyle = frontShade;
    ctx.fillRect(0, 0, pw, ph);
  }
  ctx.restore();

  // 3 · the rolled-back sheet (mirrored, foreshortened, lit)
  const stripH = 2;
  for (let y = 0; y < ph; y += stripH) {
    const gy = curlGeometry(y + stripH * 0.5, f, sLean, ph, pw, k, rev);
    const foldY = gy.foldY;
    const b = gy.b;
    if (b < 0.35 || gy.d < 0.35) continue;
    // Forward: peel [pw - d, pw] and mirror it left of the fold.
    // Backward: peel [0, d] and mirror it right of the fold.
    const srcX = rev ? 0 : pw - gy.d;
    const srcW = gy.d;
    const shCss = Math.min(ph - y, stripH + 0.8);
    const sy = y * dprY;
    const sh = Math.min(dh - sy, shCss * dprY);
    ctx.save();
    ctx.translate(rev ? foldY + b : foldY, y);
    ctx.scale(-1, 1);
    ctx.drawImage(sheet, srcX * dprX, sy, srcW * dprX, sh, 0, 0, b, shCss);
    ctx.restore();
  }

  // 4 · paper wash + curvature lighting clipped to the back side
  if (bMid > 1.5) {
    ctx.save();
    ctx.beginPath();
    let started = false;
    const stepY = 6;
    for (let y = 0; y <= ph; y += stepY) {
      const gy = curlGeometry(y, f, sLean, ph, pw, k, rev);
      if (gy.b < 0.3) continue;
      const x = rev ? gy.foldY + gy.b : gy.foldY - gy.b;
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    for (let y = ph; y >= 0; y -= stepY) {
      const gy = curlGeometry(y, f, sLean, ph, pw, k, rev);
      if (gy.b < 0.3) continue;
      ctx.lineTo(gy.foldY, y);
    }
    ctx.closePath();
    ctx.clip();

    // translucent wash (back of the paper, softer than the front)
    ctx.fillStyle = dark ? 'rgba(17,15,12,.27)' : 'rgba(252,247,238,.26)';
    ctx.fillRect(0, 0, pw, ph);

    // highlight / shade across the roll (outer edge -> fold in either direction)
    const outerMid = rev ? Math.min(pw, f + bMid) : Math.max(0, f - bMid);
    const foldMid = rev ? Math.max(0, Math.min(f, outerMid - 2)) : Math.min(pw, Math.max(f, outerMid + 2));
    const bg = ctx.createLinearGradient(outerMid, 0, foldMid, 0);
    if (dark) {
      bg.addColorStop(0, 'rgba(0,0,0,.5)');
      bg.addColorStop(0.1, 'rgba(0,0,0,.16)');
      bg.addColorStop(0.3, 'rgba(255,240,218,.16)');
      bg.addColorStop(0.52, 'rgba(255,240,218,.05)');
      bg.addColorStop(0.8, 'rgba(0,0,0,.16)');
      bg.addColorStop(0.95, 'rgba(0,0,0,.38)');
      bg.addColorStop(1, 'rgba(0,0,0,.56)');
    } else {
      bg.addColorStop(0, 'rgba(32,22,12,.36)');
      bg.addColorStop(0.08, 'rgba(84,62,38,.10)');
      bg.addColorStop(0.26, 'rgba(255,252,246,.26)');
      bg.addColorStop(0.46, 'rgba(255,252,246,.08)');
      bg.addColorStop(0.7, 'rgba(60,42,24,.04)');
      bg.addColorStop(0.89, 'rgba(32,22,12,.24)');
      bg.addColorStop(1, 'rgba(20,13,6,.46)');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, pw, ph);

    // soft darkening at the very top and bottom of the curled sheet
    const vg = ctx.createLinearGradient(0, 0, 0, ph);
    vg.addColorStop(0, dark ? 'rgba(0,0,0,.34)' : 'rgba(30,20,10,.2)');
    vg.addColorStop(0.09, 'rgba(0,0,0,0)');
    vg.addColorStop(0.91, 'rgba(0,0,0,0)');
    vg.addColorStop(1, dark ? 'rgba(0,0,0,.38)' : 'rgba(30,20,10,.24)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, pw, ph);
    ctx.restore();

    // outer paper edge (subtle line + glint)
    ctx.save();
    ctx.beginPath();
    let first = true;
    for (let y = 0; y <= ph; y += 4) {
      const gy = curlGeometry(y, f, sLean, ph, pw, k, rev);
      if (gy.b < 0.3) continue;
      const x = rev ? gy.foldY + gy.b : gy.foldY - gy.b;
      if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = dark ? 'rgba(255,240,220,.18)' : 'rgba(255,255,255,.5)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  // 5 · crisp fold edge (paper thickness catches the light)
  if (p <= 0.0005) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(foldTop, 0);
  ctx.lineTo(foldBottom, ph);
  ctx.strokeStyle = dark ? 'rgba(255,236,210,.28)' : 'rgba(255,255,255,.72)';
  ctx.lineWidth = 1.15;
  ctx.stroke();
  ctx.beginPath();
  const edgeOff = rev ? 1.2 : -1.2;
  ctx.moveTo(foldTop + edgeOff, 0);
  ctx.lineTo(foldBottom + edgeOff, ph);
  ctx.strokeStyle = dark ? 'rgba(0,0,0,.5)' : 'rgba(40,28,14,.2)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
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
    const duration = 860;
    const turn = { dir, snaps, progress: 0, anchorY: 0.5, raf: 0 };
    activeTurn = turn;
    const tick = (now) => {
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
  const duration = 260 + 260 * Math.abs(to - from);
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
