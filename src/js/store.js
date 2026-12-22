// Zentraler Zustand, Rückgängig/Wiederholen und Speicherung (localStorage + JSON-Datei).

export const state = {
  doc: null,        // { kind, name, size, key, width, height, unitMm, unitKind, numPages, dxf, snapIndex }
  page: 1,
  pages: {},        // Seite -> { measurements: [], cal: null }
  mode: 'pan',
  draft: [],
  hover: null,      // { x, y, snapped }
  selected: null,
  calPending: null, // Referenzpunkte, solange der Kalibrierdialog offen ist
  view: { zoom: 1, ox: 0, oy: 0 },
  dirty: false,     // ungesicherte Änderungen seit letztem Export
};

export const MEASURE_TYPES = ['distance', 'route', 'area'];
const PROJECT_FORMAT = 'melzer-plan-messwerkzeug';
const STORAGE_PREFIX = 'melzer-plan-project:';

const listeners = new Set();
export const onChange = fn => listeners.add(fn);
const notify = () => listeners.forEach(fn => fn());

export const pageData = (n = state.page) => (state.pages[n] ??= { measurements: [], cal: null });
export const currentCal = () => pageData().cal;
export const metresPerUnit = () => pageData().cal?.mpu ?? null;
export const hasMeasurements = () => Object.values(state.pages).some(p => p.measurements.length);

// ---- Rückgängig / Wiederholen -------------------------------------------------
const undoStack = [], redoStack = [];
const LIMIT = 100;

export function checkpoint() {
  undoStack.push(JSON.stringify(state.pages));
  if (undoStack.length > LIMIT) undoStack.shift();
  redoStack.length = 0;
}
export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;
export function clearHistory() { undoStack.length = redoStack.length = 0; }

function restore(snapshot) {
  state.pages = JSON.parse(snapshot);
  if (state.selected && !allMeasurements().some(m => m.id === state.selected)) state.selected = null;
  touch();
}
export function undo() {
  if (!undoStack.length) return false;
  redoStack.push(JSON.stringify(state.pages));
  restore(undoStack.pop());
  return true;
}
export function redo() {
  if (!redoStack.length) return false;
  undoStack.push(JSON.stringify(state.pages));
  restore(redoStack.pop());
  return true;
}

const allMeasurements = () => pageData().measurements;

// ---- Änderungen ---------------------------------------------------------------
let saveTimer = 0;
let unsaved = false;   // Änderungen, die noch nicht im Browserspeicher stehen
/** Nach jeder Datenänderung aufrufen: markiert, speichert automatisch und benachrichtigt die Oberfläche. */
export function touch(quiet = false) {
  state.dirty = hasMeasurements();
  unsaved = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
  if (!quiet) notify();
}

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function addMeasurement(type, points) {
  checkpoint();
  const list = pageData().measurements;
  const label = { distance: 'Strecke', route: 'Verlauf', area: 'Fläche' }[type];
  let n = list.filter(m => m.type === type).length + 1;
  while (list.some(m => m.name === `${label} ${n}`)) n++;
  const m = { id: newId(), type, name: `${label} ${n}`, points: points.map(p => ({ x: p.x, y: p.y })) };
  list.push(m);
  state.selected = m.id;
  touch();
  return m;
}

export function removeMeasurement(id) {
  const list = pageData().measurements;
  const i = list.findIndex(m => m.id === id);
  if (i < 0) return null;
  checkpoint();
  const [m] = list.splice(i, 1);
  if (state.selected === id) state.selected = null;
  touch();
  return m;
}

export function setCalibration(cal, allPages = false) {
  checkpoint();
  if (allPages) {
    for (let p = 1; p <= (state.doc?.numPages || 1); p++) pageData(p).cal = { ...cal, refPoints: p === state.page ? cal.refPoints : null };
  } else pageData().cal = cal;
  touch();
}

export function resetDocument(doc) {
  saveNow();   // offene Änderungen des bisherigen Plans sichern
  unsaved = false;
  state.doc = doc;
  state.page = 1;
  state.pages = {};
  state.draft = [];
  state.hover = null;
  state.selected = null;
  state.dirty = false;
  clearHistory();
}

// ---- Speicherung --------------------------------------------------------------
export function serialize() {
  const d = state.doc;
  return {
    format: PROJECT_FORMAT, version: 1, savedAt: new Date().toISOString(),
    plan: { name: d.name, kind: d.kind, size: d.size, numPages: d.numPages },
    pages: state.pages,
  };
}

const validPoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);

/** Prüft ein geladenes Projekt und gibt bereinigte Seitendaten zurück (oder wirft). */
export function parseProject(data) {
  if (!data || data.format !== PROJECT_FORMAT || typeof data.pages !== 'object') throw new Error('Keine gültige Projektdatei dieses Werkzeugs.');
  const pages = {};
  for (const [key, p] of Object.entries(data.pages)) {
    const n = Number(key);
    if (!Number.isInteger(n) || n < 1) continue;
    const measurements = (Array.isArray(p?.measurements) ? p.measurements : []).filter(m =>
      MEASURE_TYPES.includes(m?.type) && Array.isArray(m.points) && m.points.every(validPoint) &&
      m.points.length >= (m.type === 'area' ? 3 : 2)).map(m => ({
      id: String(m.id ?? newId()), type: m.type, name: String(m.name ?? m.type).slice(0, 80),
      points: m.points.map(q => ({ x: q.x, y: q.y })),
    }));
    const c = p?.cal;
    const cal = c && Number.isFinite(c.mpu) && c.mpu > 0
      ? { mpu: c.mpu, source: ['ref', 'scale', 'unit'].includes(c.source) ? c.source : 'ref',
        refLength: Number.isFinite(c.refLength) ? c.refLength : null,
        scale: Number.isFinite(c.scale) ? c.scale : null,
        refPoints: Array.isArray(c.refPoints) && c.refPoints.length === 2 && c.refPoints.every(validPoint) ? c.refPoints.map(q => ({ x: q.x, y: q.y })) : null }
      : null;
    pages[n] = { measurements, cal };
  }
  return { pages, plan: data.plan ?? {} };
}

export function applyProject(parsed) {
  checkpoint();
  state.pages = parsed.pages;
  state.selected = null;
  touch();
}

export const projectKeyFor = file => `${file.name}|${file.size}|${file.lastModified}`;

/** Schreibt nur nach echten Änderungen: Ein frisch geöffneter, leerer Plan darf den gespeicherten Stand nicht löschen. */
export function saveNow() {
  clearTimeout(saveTimer);
  const d = state.doc;
  if (!d?.key || !unsaved) return;
  try {
    if (hasMeasurements() || Object.values(state.pages).some(p => p.cal)) localStorage.setItem(STORAGE_PREFIX + d.key, JSON.stringify(serialize()));
    else localStorage.removeItem(STORAGE_PREFIX + d.key);
    unsaved = false;
  } catch { /* Speicher voll oder gesperrt: Export per Datei bleibt möglich */ }
}

export function loadStored(key) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? parseProject(JSON.parse(raw)) : null;
  } catch { return null; }
}

export function forgetStored(key) {
  try { localStorage.removeItem(STORAGE_PREFIX + key); } catch {}
}
