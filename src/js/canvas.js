// Planfläche: Ansicht (Zoom/Verschieben), Zeichnen und Zeigerbedienung.
import { state, pageData, metresPerUnit, currentCal, addMeasurement, checkpoint, touch } from './store.js';
import { fmt, dist, pathLength, measuredArea, orthoConstrain, hitTest } from './geometry.js';

const MIN_ZOOM = 0.02, MAX_ZOOM = 32;
const MEASURING = new Set(['calibrate', 'distance', 'route', 'area']);

let canvas, ctx, work, pdfView, hooks;
let colors = {};
let raf = 0;
let space = false;
let dprQuery = null;

export const isMeasuring = () => MEASURING.has(state.mode);
const dpr = () => window.devicePixelRatio || 1;

export function init(opts) {
  ({ canvas, work, pdfView, hooks } = opts);
  ctx = canvas.getContext('2d');
  refreshColors();
  new ResizeObserver(resize).observe(work);
  watchPixelRatio();
  bindPointer();
}

export function refreshColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = n => cs.getPropertyValue(n).trim();
  colors = {
    distance: v('--p-distance'), route: v('--p-route'), area: v('--p-area'), cal: v('--p-cal'), error: v('--p-error'),
    labelBg: v('--p-label-bg'), labelInk: v('--p-label-ink'), paper: v('--paper'),
    dxfLine: v('--dxf-line'), dxfText: v('--dxf-text'), ink: v('--ink-strong'), muted: v('--muted'),
  };
  requestDraw();
}

export function requestDraw() {
  if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); });
}

export const workSize = () => ({ w: work.clientWidth, h: work.clientHeight });

function resize() {
  syncBacking();
  requestDraw();
  pdfView.schedule();
}

/** Auflösung der Zeichenfläche an Größe und Pixeldichte angleichen; true, wenn sie sich geändert hat. */
function syncBacking() {
  const d = dpr(), { w, h } = workSize();
  const cw = Math.round(w * d), ch = Math.round(h * d);
  if (canvas.width === cw && canvas.height === ch) return false;
  canvas.width = cw;
  canvas.height = ch;
  return true;
}

/** Fenster auf einen Monitor mit anderer Skalierung gezogen: Die CSS-Größe kann dabei gleich bleiben. */
function watchPixelRatio() {
  dprQuery = matchMedia(`(resolution: ${dpr()}dppx)`);
  dprQuery.addEventListener('change', () => { resize(); watchPixelRatio(); }, { once: true });
}

// ---- Ansicht -----------------------------------------------------------------
export function toPlan(e) {
  const r = canvas.getBoundingClientRect(), v = state.view;
  return { x: (e.clientX - r.left - v.ox) / v.zoom, y: (e.clientY - r.top - v.oy) / v.zoom };
}
const toScreen = p => ({ x: state.view.ox + p.x * state.view.zoom, y: state.view.oy + p.y * state.view.zoom });

/** Zoom, bei dem der ganze Plan sichtbar ist. DXF-Einheiten sind beliebig, daher dort ohne feste Obergrenze. */
function fitZoom() {
  const d = state.doc, { w, h } = workSize();
  const pad = Math.min(65, Math.max(16, w * 0.06));
  const z = Math.min(Math.max(w - pad * 2, 1) / d.width, Math.max(h - pad * 2, 1) / d.height);
  return d.kind === 'dxf' ? z : Math.min(z, 3);
}

/** Zoom auf den für diesen Plan sinnvollen Bereich begrenzen (bei DXF relativ zur Plangröße). */
function clampZoom(z) {
  const f = state.doc ? fitZoom() : 1;
  const [min, max] = state.doc?.kind === 'dxf' ? [f / 4, f * 500] : [Math.min(MIN_ZOOM, f), MAX_ZOOM];
  return Math.max(min, Math.min(max, z));
}

export function fit() {
  const d = state.doc;
  if (!d) return;
  const { w, h } = workSize();
  const v = state.view;
  v.zoom = clampZoom(fitZoom());
  v.ox = (w - d.width * v.zoom) / 2 - (d.x || 0) * v.zoom;
  v.oy = (h - d.height * v.zoom) / 2 - (d.y || 0) * v.zoom;
  requestDraw();
  pdfView.schedule();
}

export function setZoom(next, x = work.clientWidth / 2, y = work.clientHeight / 2) {
  const v = state.view;
  next = clampZoom(next);
  const wx = (x - v.ox) / v.zoom, wy = (y - v.oy) / v.zoom;
  v.zoom = next;
  v.ox = x - wx * next;
  v.oy = y - wy * next;
  requestDraw();
  pdfView.schedule();
}

export function setMode(m) {
  state.mode = m;
  state.draft = [];
  state.hover = null;
  updateCursor();
  hooks.modeChanged(m);
  requestDraw();
}

export function setSpace(on) { space = on; updateCursor(); }
function updateCursor() {
  work.style.cursor = state.mode === 'pan' || space ? 'grab' : state.mode === 'select' ? 'default' : 'crosshair';
}

// ---- Messung abschließen -----------------------------------------------------
function dropDuplicateTail() {
  const z = state.view.zoom, d = state.draft;
  while (d.length > 1 && dist(d.at(-1), d.at(-2)) * z < 3) d.pop();
}
export function finishDraft() {
  const mode = state.mode;
  if (mode !== 'route' && mode !== 'area') return;
  dropDuplicateTail();
  const need = mode === 'route' ? 2 : 3;
  if (state.draft.length >= need) {
    const m = addMeasurement(mode, state.draft);
    hooks.status(mode === 'area' && measuredArea(m.points) === null
      ? `${m.name}: Umriss überkreuzt sich – Punkte mit „Auswählen“ korrigieren`
      : `${m.name} erfasst`);
  } else hooks.status(mode === 'area' ? 'Eine Fläche benötigt mindestens drei Eckpunkte' : 'Ein Verlauf benötigt mindestens zwei Punkte');
  state.draft = [];
  hooks.draftChanged();
  requestDraw();
}
export function backDraft() {
  if (!state.draft.length) return false;
  state.draft.pop();
  hooks.draftChanged();
  requestDraw();
  return true;
}
export function cancelDraft() {
  if (!state.draft.length) return false;
  state.draft = [];
  hooks.draftChanged();
  requestDraw();
  return true;
}

function place(p) {
  const mode = state.mode, d = state.draft;
  if (mode === 'area' && d.length >= 3 && dist(toScreen(p), toScreen(d[0])) <= 12) return finishDraft();
  if (d.length && dist(p, d.at(-1)) * state.view.zoom < 2) return;
  d.push({ x: p.x, y: p.y });
  if (mode === 'calibrate' && d.length === 2) {
    state.calPending = [...d];
    state.draft = [];
    hooks.openCalibration(state.calPending);
  } else if (mode === 'distance' && d.length === 2) {
    const m = addMeasurement('distance', d);
    hooks.status(`${m.name} erfasst`);
    state.draft = [];
  }
  hooks.draftChanged();
  requestDraw();
}

/** Zeigerposition in Plankoordinaten mit 45°-Raster bzw. Fang; grab = Abstand Zeiger–Punkt beim Ziehen. */
function resolve(e, grab = { x: 0, y: 0 }) {
  let p = toPlan(e), snapped = false;
  p = { x: p.x - grab.x, y: p.y - grab.y };
  if (e.shiftKey && state.draft.length) p = orthoConstrain(state.draft.at(-1), p);
  else if (state.doc?.snapIndex && !e.altKey) {
    const s = state.doc.snapIndex.nearest(p, 10 / state.view.zoom);
    if (s) { p = { x: s.x, y: s.y }; snapped = true; }
  }
  return { x: p.x, y: p.y, snapped };
}

// ---- Zeigerbedienung (Maus, Stift, Touch) ------------------------------------
function bindPointer() {
  const pointers = new Map();
  let gesture = null, drag = null, tap = null;

  canvas.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  canvas.addEventListener('auxclick', e => e.preventDefault());
  canvas.addEventListener('contextmenu', e => { if (isMeasuring()) e.preventDefault(); });

  canvas.addEventListener('pointerdown', e => {
    if (!state.doc) return;
    if (e.button !== 0 && e.button !== 1) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], v = state.view;
      gesture = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom: v.zoom, ox: v.ox, oy: v.oy };
      drag = tap = null;
      return;
    }
    if (pointers.size > 2) return;
    const v = state.view;
    const pan = () => { drag = { type: 'pan', x: e.clientX, y: e.clientY, ox: v.ox, oy: v.oy }; work.style.cursor = 'grabbing'; };
    if (state.mode === 'pan' || space || e.button === 1) return pan();
    if (state.mode === 'select') {
      const hit = hitTest(pageData().measurements, toPlan(e), (e.pointerType === 'touch' ? 18 : 10) / v.zoom);
      state.selected = hit?.id ?? null;
      hooks.selectionChanged();
      if (hit && hit.vertex >= 0) {
        const at = pageData().measurements.find(m => m.id === hit.id).points[hit.vertex], p = toPlan(e);
        drag = {
          type: 'vertex', id: hit.id, index: hit.vertex, moved: false, x: e.clientX, y: e.clientY,
          slop: e.pointerType === 'touch' ? 8 : 4, grab: { x: p.x - at.x, y: p.y - at.y },
        };
      }
      else if (!hit) pan();
      requestDraw();
      return;
    }
    tap = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });

  canvas.addEventListener('pointermove', e => {
    const rec = pointers.get(e.pointerId);
    if (rec) { rec.x = e.clientX; rec.y = e.clientY; }
    const v = state.view;
    if (gesture && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const r = canvas.getBoundingClientRect();
      const nz = clampZoom(gesture.zoom * d / gesture.d);
      const wx = (gesture.mx - r.left - gesture.ox) / gesture.zoom, wy = (gesture.my - r.top - gesture.oy) / gesture.zoom;
      v.zoom = nz;
      v.ox = mx - r.left - wx * nz;
      v.oy = my - r.top - wy * nz;
      requestDraw();
      return;
    }
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
    if (drag?.type === 'pan') {
      v.ox = drag.ox + e.clientX - drag.x;
      v.oy = drag.oy + e.clientY - drag.y;
      requestDraw();
      return;
    }
    if (drag?.type === 'vertex') {
      const m = pageData().measurements.find(x => x.id === drag.id);
      if (!m) return;
      if (!drag.moved) {
        // Ein Klick mit leichtem Zittern wählt nur aus und darf die Messung nicht verändern.
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < drag.slop) return;
        checkpoint();
        drag.moved = true;
      }
      const p = resolve(e, drag.grab);
      m.points[drag.index] = { x: p.x, y: p.y };
      requestDraw();
      return;
    }
    if (!state.doc || e.pointerType === 'touch') return;
    const p = toPlan(e);
    hooks.cursor(p);
    if (isMeasuring()) {
      state.hover = resolve(e);
      requestDraw();
    }
  });

  const end = e => {
    pointers.delete(e.pointerId);
    if (gesture && pointers.size < 2) { gesture = null; pdfView.schedule(); }
    if (drag?.type === 'pan') pdfView.schedule();
    if (drag?.type === 'vertex' && drag.moved) { touch(); hooks.status('Punkt verschoben'); }
    drag = null;
    updateCursor();
    if (e.type === 'pointerup' && tap && tap.id === e.pointerId && state.doc) place(resolve(e));
    tap = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch' && state.hover) { state.hover = null; requestDraw(); } });

  canvas.addEventListener('dblclick', e => {
    if (state.mode === 'route' || state.mode === 'area') { e.preventDefault(); finishDraft(); }
  });

  work.addEventListener('wheel', e => {
    if (!state.doc) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    setZoom(state.view.zoom * Math.exp(-dy * 0.0012), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
}

// ---- Zeichnen ----------------------------------------------------------------
const mcolor = type => colors[type] || colors.distance;

function pathOn(pts, close) {
  ctx.beginPath();
  pts.forEach((p, i) => { const q = toScreen(p); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); });
  if (close) ctx.closePath();
}

function dot(p, color, r = 4, halo = false) {
  const q = toScreen(p);
  ctx.beginPath();
  ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = halo ? '#fff' : colors.labelBg;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function areaText(pts, mpu) {
  const a = measuredArea(pts);
  return a === null ? 'überkreuzt' : fmt(a * mpu * mpu) + ' m²';
}

function labelText(m, mpu) {
  if (m.type === 'area' && measuredArea(m.points) === null) return 'überkreuzt';
  if (!mpu) return 'nicht kalibriert';
  return m.type === 'area' ? areaText(m.points, mpu) : fmt(pathLength(m.points) * mpu) + ' m';
}

/** Aktuellen Pfad mit hellem Saum zeichnen, damit er sich von Planlinien abhebt. */
function strokeWithHalo(color, width) {
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,.8)';
  ctx.lineWidth = width + 3;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function draw() {
  const d = dpr(), { w, h } = workSize();
  if (!w || !h) return;
  if (syncBacking()) pdfView.schedule();
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const doc = state.doc, v = state.view;
  const zl = document.getElementById('zoomLabel');
  if (!doc) {
    ctx.textAlign = 'center';
    ctx.fillStyle = colors.ink;
    ctx.font = '600 21px system-ui, "Segoe UI", sans-serif';
    ctx.fillText('Plan hier ablegen', w / 2, h / 2 - 14);
    ctx.fillStyle = colors.muted;
    ctx.font = '14px system-ui, "Segoe UI", sans-serif';
    ctx.fillText('PDF oder DXF · alternativ den Beispielplan öffnen', w / 2, h / 2 + 14);
    ctx.textAlign = 'left';
    zl.textContent = '—';
    return;
  }
  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(v.zoom, v.zoom);
  if (doc.kind === 'pdf') drawPdf(doc);
  else if (doc.kind === 'dxf') drawDxf(doc, w, h);
  else drawDemo(doc);
  ctx.restore();
  drawOverlay(w, h);
  zl.textContent = Math.round((doc.kind === 'dxf' ? v.zoom / fitZoom() : v.zoom * (doc.kind === 'pdf' ? 96 / 72 : 1)) * 100) + ' %';
}

function drawPdf(doc) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.32)';
  ctx.shadowBlur = 18;     // Schatten wird nicht mit der Ansicht skaliert (Canvas-Spezifikation)
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, doc.width, doc.height);
  ctx.restore();
  const r = pdfView.raster;
  if (pdfView.canvas && r) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, doc.width, doc.height);
    ctx.clip();
    ctx.drawImage(pdfView.canvas, r.x, r.y, r.width, r.height);
    ctx.restore();
  }
}

function drawDxf(doc, w, h) {
  const v = state.view;
  ctx.fillStyle = colors.paper;
  ctx.fillRect(doc.x, doc.y, doc.width, doc.height);
  ctx.strokeStyle = colors.dxfLine;
  ctx.lineWidth = 1 / v.zoom;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const p of doc.dxf.paths) {
    const a = p.pts;
    ctx.moveTo(a[0], a[1]);
    for (let i = 2; i < a.length; i += 2) ctx.lineTo(a[i], a[i + 1]);
    if (p.closed) ctx.closePath();
  }
  ctx.stroke();
  ctx.fillStyle = colors.dxfText;
  for (const t of doc.dxf.texts) {
    if (t.h * v.zoom < 4) continue;
    const sx = t.x * v.zoom + v.ox, sy = t.y * v.zoom + v.oy;
    if (sx < -300 || sy < -300 || sx > w + 300 || sy > h + 300) continue;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate(t.angle);
    ctx.font = `${t.h}px system-ui, "Segoe UI", sans-serif`;
    ctx.fillText(t.text, 0, 0);
    ctx.restore();
  }
}

function drawDemo(doc) {
  const c = ctx, W = doc.width, H = doc.height;
  c.fillStyle = '#f4f6f2';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = '#d3dcd9';
  c.lineWidth = 1;
  c.beginPath();
  for (let x = 45; x < W; x += 25) { c.moveTo(x, 30); c.lineTo(x, H - 30); }
  for (let y = 30; y < H; y += 25) { c.moveTo(45, y); c.lineTo(W - 35, y); }
  c.stroke();
  c.strokeStyle = '#2d5058';
  c.lineWidth = 7;
  c.strokeRect(90, 95, 790, 520);
  c.lineWidth = 4;
  c.beginPath();
  c.moveTo(470, 95); c.lineTo(470, 435);
  c.moveTo(90, 435); c.lineTo(470, 435);
  c.moveTo(650, 435); c.lineTo(880, 435);
  c.stroke();
  c.strokeStyle = '#8da6a7';
  c.lineWidth = 2;
  c.strokeRect(150, 160, 165, 105);
  c.strokeRect(575, 175, 195, 160);
  c.strokeRect(560, 500, 165, 60);
  c.fillStyle = '#55737a';
  c.font = '15px system-ui, "Segoe UI", sans-serif';
  c.fillText('RAUM 01', 168, 305);
  c.fillText('RAUM 02', 600, 365);
  c.fillText('FLUR / VERTEILUNG', 480, 470);
  c.font = 'bold 14px system-ui, "Segoe UI", sans-serif';
  c.fillText('BEISPIELGRUNDRISS · EG', 90, 65);
  c.strokeStyle = '#497b85';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(90, 650); c.lineTo(880, 650);
  c.moveTo(90, 640); c.lineTo(90, 660);
  c.moveTo(880, 640); c.lineTo(880, 660);
  c.stroke();
  c.fillText('BEKANNTE BREITE: 10,00 m', 375, 678);
}

function drawOverlay(W, H) {
  const mpu = metresPerUnit();
  const placed = [];
  const label = (q, text, color, dy = -30) => {
    ctx.font = '600 13px system-ui, "Segoe UI", sans-serif';
    const w = ctx.measureText(text).width + 16, h = 24;
    let x = Math.min(Math.max(4, q.x + 10), W - w - 4), y = Math.min(Math.max(4, q.y + dy), H - h - 4);
    for (let i = 0; i < 8 && placed.some(r => x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y); i++) {
      y = Math.min(y + h + 2, H - h - 4);
    }
    placed.push({ x, y, w, h });
    ctx.fillStyle = colors.labelBg;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = colors.labelInk;
    ctx.fillText(text, x + 8, y + 16);
  };

  // gespeicherte Referenzlinie bzw. Referenz im Kalibrierdialog
  const ref = state.calPending ?? currentCal()?.refPoints;
  if (ref) {
    const [a, b] = ref.map(toScreen);
    ctx.strokeStyle = colors.cal;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 5]);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.setLineDash([]);
    dot(ref[0], colors.cal, 5); dot(ref[1], colors.cal, 5);
    const len = currentCal()?.refLength;
    label({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, state.calPending ? 'Referenz' : `Referenz ${len ? fmt(len) + ' m' : ''}`.trim(), colors.cal, -34);
  }

  for (const m of pageData().measurements) {
    const sel = m.id === state.selected;
    const color = m.type === 'area' && measuredArea(m.points) === null ? colors.error : mcolor(m.type);
    if (m.type === 'area') {
      pathOn(m.points, true);
      ctx.globalAlpha = sel ? 0.3 : 0.13;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;
      strokeWithHalo(color, sel ? 4 : 2.5);
    } else {
      pathOn(m.points, false);
      strokeWithHalo(color, sel ? 4.5 : 2.5);
    }
    m.points.forEach(p => dot(p, color, sel ? 6 : 3.8, sel));
    let anchor;
    if (m.type === 'area') {
      const c = m.points.reduce((s, p) => ({ x: s.x + p.x / m.points.length, y: s.y + p.y / m.points.length }), { x: 0, y: 0 });
      anchor = toScreen(c);
    } else anchor = toScreen(m.points.at(-1));
    label(anchor, labelText(m, mpu), color, m.type === 'area' ? -12 : -30);
  }

  if (state.draft.length) {
    const color = state.mode === 'calibrate' ? colors.cal : mcolor(state.mode);
    const pts = state.hover ? [...state.draft, state.hover] : state.draft;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = color;
    if (state.mode === 'area' && pts.length > 2) {
      pathOn(pts, true);
      ctx.globalAlpha = 0.13; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1;
    }
    pathOn(pts, false);
    ctx.stroke();
    ctx.setLineDash([]);
    state.draft.forEach((p, i) => dot(p, color, i === 0 && state.mode === 'area' ? 6.5 : 4));
    if (state.hover) {
      let text;
      if (state.mode === 'area') text = mpu && state.draft.length >= 2 ? areaText(pts, mpu) : 'Zum Start klicken, um zu schließen';
      else text = mpu ? fmt(pathLength(pts) * mpu) + ' m' : state.mode === 'calibrate' ? 'Zweiten Punkt setzen' : 'Punkt setzen';
      if (state.mode === 'area' && state.draft.length < 3) text = 'Punkt setzen';
      label(toScreen(state.hover), text, color);
    }
  }
  if (state.hover?.snapped && isMeasuring()) {
    const q = toScreen(state.hover);
    ctx.strokeStyle = colors.cal;
    ctx.lineWidth = 2;
    ctx.strokeRect(q.x - 6, q.y - 6, 12, 12);
  }
}
