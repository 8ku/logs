/* ============================================================
   Page curl · iBooks-style page turn on live DOM
   ------------------------------------------------------------
   Nothing is snapshotted or rasterized. The flat front of the
   turning leaf is the real page in #pageHost; each frame only
   moves a clip-path silhouette across it to hide the peeled
   part. The target page is inserted underneath as a visual-only
   live copy (#turnUnder, ids stripped). The canvas overlay
   paints lighting only — cast shadows, the plain-paper rolled
   back and the crease — never page content, so no shrunken
   "mini page" can appear on any browser engine.
   ============================================================ */
let activeTurn = null;      // animation { dir, W, H, dpr, paper, progress, anchorY, raf }
let activeDrag = null;      // drag session { dir, ready, turn, progress, anchorY, released, target, raf, failed, cancelled }
let turnToken = 0;
let turnUnder = null;       // live target page shown beneath the turning leaf

function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function supportsClipCurl() {
  try {
    if (typeof CSS === 'undefined' || !CSS.supports) return false;
    const poly = 'polygon(0px 0px, 10px 0px, 10px 10px)';
    return CSS.supports('clip-path', poly) || CSS.supports('-webkit-clip-path', poly);
  } catch (e) { return false; }
}

/* ---------- live target page underneath ---------- */
function removeTurnUnder() {
  if (turnUnder && turnUnder.parentNode) turnUnder.parentNode.removeChild(turnUnder);
  turnUnder = null;
}

function showTurnUnderPage(dir) {
  removeTurnUnder();
  const host = $('#pageHost');
  if (!host || !host.parentNode) return false;
  const list = sortedEntries();
  const idx = list.findIndex(e => e.date === state.currentDate);
  const target = list[idx + dir];
  if (!target) return false;

  const wrap = document.createElement('div');
  wrap.className = 'page-host turn-under';
  wrap.id = 'turnUnder';
  wrap.setAttribute('aria-hidden', 'true');
  wrap.setAttribute('inert', '');
  wrap.innerHTML = displayPageHTML(target, idx + dir + 1, list.length, { noEnter: true });
  // The stand-in is visual only: strip ids so the live page keeps the only
  // #pageScroll, and keep it out of focus, selection and hit-testing.
  $$('[id]', wrap).forEach(n => n.removeAttribute('id'));
  const sc = wrap.querySelector('.page-scroll');
  if (sc) sc.scrollTop = 0;
  host.parentNode.insertBefore(wrap, host);
  turnUnder = wrap;
  return true;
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

function curlFrameGeom(turn, p, anchorY) {
  const pw = turn.W, ph = turn.H;
  const rev = turn.dir === -1;
  // dir = +1: fold sweeps right -> left (next page revealed on the right).
  // dir = -1: the same geometry mirrored horizontally; fold sweeps left -> right.
  const f = rev ? pw * p : pw * (1 - p);
  const anchor = clamp(anchorY == null ? 0.5 : anchorY, 0, 1);
  const lean = (anchor - 0.5) * 2 * pw * 0.075 * Math.sin(Math.PI * p);
  const sLean = rev ? -lean : lean;
  const k = 0.46 + 0.09 * Math.sin(Math.PI * p);
  return {
    rev, f, k, sLean,
    foldTop: curlFoldAt(0, f, sLean, ph),
    foldBottom: curlFoldAt(ph, f, sLean, ph),
    mid: curlGeometry(ph / 2, f, sLean, ph, pw, k, rev),
    foldMid: clamp(f, 0, pw)
  };
}

/* Clip the live front page (#pageHost) to the part of the leaf that has not
   been peeled away yet. Forward turns keep the left side (outer edge = 0),
   backward turns keep the right side (outer edge = W). The silhouette runs
   2px past the page edges so no hairline seam shows while dragging. */
function setFrontClip(turn, geom, p) {
  const host = $('#pageHost');
  if (!host) return;
  let clip = '';
  if (p <= 0.0005) {
    clip = '';
  } else if (p >= 0.9995 || !geom || !turn) {
    clip = 'polygon(0px 0px, 0px 0px, 0px 0px)';
  } else {
    const h2 = (turn.H + 2).toFixed(2);
    const ft = geom.foldTop.toFixed(2);
    const fb = geom.foldBottom.toFixed(2);
    if (geom.rev) {
      // backward: flat front stays on the right of the fold
      const w2 = (turn.W + 2).toFixed(2);
      clip = `polygon(${ft}px -2px, ${w2}px -2px, ${w2}px ${h2}px, ${fb}px ${h2}px)`;
    } else {
      // forward: flat front stays on the left of the fold
      clip = `polygon(-2px -2px, ${ft}px -2px, ${fb}px ${h2}px, -2px ${h2}px)`;
    }
  }
  host.style.webkitClipPath = clip;
  host.style.clipPath = clip;
}

function drawCurlFrame(turn, p, anchorY) {
  const canvas = $('#turnCanvas');
  if (!canvas || !turn) return;
  const ctx = canvas.getContext('2d');
  const dw = canvas.width, dh = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, dw, dh);

  p = clamp(p, 0, 1);
  if (p <= 0.0005) { setFrontClip(turn, null, 0); return; }
  if (p >= 0.9995) { setFrontClip(turn, null, 1); return; }

  const pw = turn.W, ph = turn.H;
  const geom = curlFrameGeom(turn, p, anchorY);
  setFrontClip(turn, geom, p);

  // Work in CSS-pixel coordinates; the transform maps onto the HiDPI canvas.
  // The canvas is transparent wherever the sheet has been peeled away: the
  // live target page in #turnUnder shows through with its real fonts and layout.
  const dprX = dw / pw;
  const dprY = dh / ph;
  ctx.setTransform(dprX, 0, 0, dprY, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const rev = geom.rev;
  const f = geom.f;
  const foldTop = geom.foldTop;
  const foldBottom = geom.foldBottom;
  const foldMid = geom.foldMid;
  const bMid = geom.mid.b;
  const k = geom.k;
  const sLean = geom.sLean;
  const dark = state.theme === 'dark';
  const back = turn.paper || (dark ? 'rgb(34, 32, 28)' : 'rgb(252, 249, 242)');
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

  // 3 · gentle darkening of the live front page near the curl
  // (the front page itself stays in #pageHost; setFrontClip shapes its edge)
  {
    const sA = rev ? clamp(f + pw * 0.055, 0, pw) : clamp(f - pw * 0.055, 0, pw);
    const sB = clamp(f, 0, pw);
    const frontShade = ctx.createLinearGradient(sA, 0, sB, 0);
    frontShade.addColorStop(0, 'rgba(20,14,8,0)');
    frontShade.addColorStop(1, dark ? 'rgba(0,0,0,.3)' : 'rgba(20,14,8,.14)');
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(outer, 0);
    ctx.lineTo(clamp(foldTop, 0, pw), 0);
    ctx.lineTo(clamp(foldBottom, 0, pw), ph);
    ctx.lineTo(outer, ph);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = frontShade;
    ctx.fillRect(0, 0, pw, ph);
    ctx.restore();
  }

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
function openCurlCanvas(dir) {
  const book = $('#book');
  const canvas = $('#turnCanvas');
  if (!book || !canvas) return null;
  const rect = book.getBoundingClientRect();
  const W = Math.round(rect.width), H = Math.round(rect.height);
  if (W < 20 || H < 20) return null;
  if (!showTurnUnderPage(dir)) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  canvas.classList.add('is-on');
  const turn = {
    dir, W, H, dpr,
    paper: getComputedStyle(book).backgroundColor,
    progress: 0, anchorY: 0.5, raf: 0
  };
  drawCurlFrame(turn, 0, 0.5);
  return turn;
}
function closeCurlCanvas() {
  const canvas = $('#turnCanvas');
  if (canvas) {
    canvas.classList.remove('is-on');
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  setFrontClip(null, null, 0);
}

function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

function cleanupTurn() {
  if (activeTurn && activeTurn.raf) cancelAnimationFrame(activeTurn.raf);
  if (activeDrag && activeDrag.raf) cancelAnimationFrame(activeDrag.raf);
  activeTurn = null;
  activeDrag = null;
  closeCurlCanvas();
  removeTurnUnder();
  updateArrows();
}

function finishTurn(dir) {
  cleanupTurn();
  applyTurnCommit(dir);
}

/* ---------- programmatic turn (buttons / keyboard) ---------- */
function programmaticTurn(dir) {
  if (!neighborDate(dir) || state.editing) return;
  if (activeTurn || activeDrag) return;
  if (prefersReducedMotion() || !supportsClipCurl()) { applyTurnCommit(dir); return; }
  const turn = openCurlCanvas(dir);
  if (!turn) { fallbackTurn(dir); return; }
  const start = performance.now();
  const duration = 720;
  activeTurn = turn;
  updateArrows();
  const tick = (now) => {
    if (activeTurn !== turn) return;
    const t = clamp((now - start) / duration, 0, 1);
    const p = easeInOutCubic(t);
    turn.progress = p;
    drawCurlFrame(turn, p, 0.5);
    if (t < 1) {
      turn.raf = requestAnimationFrame(tick);
    } else {
      finishTurn(turn.dir);
    }
  };
  turn.raf = requestAnimationFrame(tick);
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
  if (!supportsClipCurl()) {
    // No clip-path: still track the swipe and hand off to the fade fallback.
    const failed = {
      dir, ready: false, turn: null, progress: 0, anchorY: 0.5,
      released: false, target: 0, raf: 0, failed: true, cancelled: false
    };
    activeDrag = failed;
    updateArrows();
    return failed;
  }
  const turn = openCurlCanvas(dir);
  if (!turn) return null;
  const session = {
    dir, ready: true, turn, progress: 0, anchorY: 0.5,
    released: false, target: 0, raf: 0, failed: false, cancelled: false
  };
  activeDrag = session;
  updateArrows();
  return session;
}

function updateTurnDrag(session, progress, anchorY) {
  if (!session) return;
  session.progress = clamp(progress, 0, 1);
  if (anchorY != null) session.anchorY = anchorY;
  if (session.ready && !session.released && session.turn) {
    drawCurlFrame(session.turn, session.progress, session.anchorY);
  }
}

function animateDragRelease(session) {
  if (!session || !session.ready || !session.turn) return;
  if (session.raf) cancelAnimationFrame(session.raf);
  const from = session.progress;
  const to = clamp(session.target, 0, 1);
  if (Math.abs(to - from) < 0.001) {
    if (to >= 0.999) finishTurn(session.dir);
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
    drawCurlFrame(session.turn, p, session.anchorY);
    if (t < 1) {
      session.raf = requestAnimationFrame(tick);
    } else {
      session.raf = 0;
      if (to >= 0.999) finishTurn(session.dir);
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
    if (session.target >= 0.5) {
      if (activeDrag === session) activeDrag = null;
      fallbackTurn(session.dir);
    } else {
      cleanupTurn();
    }
  }
}

function cancelTurnDrag(session, immediate) {
  if (!session) return;
  session.cancelled = true;
  if (activeDrag === session) activeDrag = null;
  if (immediate || !session.ready) {
    if (activeDrag == null && !activeTurn) cleanupTurn();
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
