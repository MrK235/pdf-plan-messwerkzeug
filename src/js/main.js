// Verdrahtung: Dateien laden, Dialoge, Tastatur, Export, Theme.
import {
  state, pageData, currentCal, hasMeasurements, onChange, resetDocument, setCalibration, removeMeasurement,
  undo, redo, clearHistory, saveNow, serialize, parseProject, applyProject, projectKeyFor, loadStored, forgetStored,
} from './store.js';
import { fmt, dist, pathLength, parseDecimal, parseScale, metresPerUnitFromScale, isAmbiguousNumber, SnapIndex } from './geometry.js';
import { parseDxf } from './dxf.js';
import { buildCsv, safeFileName } from './csv.js';
import { PdfView, pdfErrorMessage } from './pdf.js';
import * as view from './canvas.js';
import * as ui from './ui.js';

const { $, status } = ui;
const canvas = $('stage'), work = $('workspace');

const pdfView = new PdfView({
  getView: () => state.view,
  getSize: () => view.workSize(),
  onRaster: () => view.requestDraw(),
});

function refresh() {
  ui.renderList();
  ui.updateHeader();
  ui.updateUndo();
  ui.updatePageSelect();
  ui.updateCanvasLabel();
  view.requestDraw();
}
onChange(refresh);

view.init({
  canvas, work, pdfView,
  hooks: {
    status,
    modeChanged: m => ui.updateToolbar(m),
    draftChanged: () => ui.updateDraftActions(),
    selectionChanged: () => ui.updateSelection(),
    openCalibration,
    cursor: p => {
      const mpu = currentCal()?.mpu;
      $('cursorInfo').textContent = mpu ? `X ${fmt(p.x * mpu)} m · Y ${fmt(p.y * mpu)} m` : `X ${fmt(p.x, 0)} · Y ${fmt(p.y, 0)}`;
    },
  },
});

// ---- Theme ---------------------------------------------------------------------
const THEME_KEY = 'melzer-suite-theme';
const themeQuery = matchMedia('(prefers-color-scheme: dark)');
const THEME_LABEL = { auto: 'Auto', light: 'Hell', dark: 'Dunkel' };
function applyTheme(mode) {
  const dark = mode === 'dark' || (mode === 'auto' && themeQuery.matches);
  const root = document.documentElement;
  root.dataset.themeMode = mode;
  root.dataset.theme = dark ? 'dark' : 'light';
  $('theme-color').content = dark ? '#0f141d' : '#273a69';
  $('themeLabel').textContent = THEME_LABEL[mode];
  $('themeToggle').setAttribute('aria-label', `Darstellung: ${THEME_LABEL[mode]}. Zum Wechseln klicken.`);
  view.refreshColors();
}
$('themeToggle').onclick = () => {
  const next = { auto: 'light', light: 'dark', dark: 'auto' }[document.documentElement.dataset.themeMode] ?? 'auto';
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  applyTheme(next);
};
themeQuery.addEventListener('change', () => { if (document.documentElement.dataset.themeMode === 'auto') applyTheme('auto'); });
applyTheme(document.documentElement.dataset.themeMode || 'auto');

// ---- Werkzeuge & Ansicht -------------------------------------------------------
document.querySelectorAll('.tool[data-mode]').forEach(b => { b.onclick = () => selectTool(b.dataset.mode); });
function selectTool(mode) {
  if (!state.doc && mode !== 'pan') { status('Erst einen Plan öffnen'); return; }
  view.setMode(mode);
}
$('zoomIn').onclick = () => view.setZoom(state.view.zoom * 1.25);
$('zoomOut').onclick = () => view.setZoom(state.view.zoom / 1.25);
$('fitButton').onclick = () => view.fit();
$('undoButton').onclick = () => doUndo();
$('redoButton').onclick = () => doRedo();
$('draftDone').onclick = () => view.finishDraft();
$('draftBack').onclick = () => view.backDraft();
$('errorClose').onclick = ui.hideError;
$('measureToggle').onclick = () => {
  const open = !$('measurePanel').classList.contains('open');
  $('measurePanel').classList.toggle('open', open);
  $('measureToggle').setAttribute('aria-expanded', String(open));
};
function doUndo() { if (undo()) status('Rückgängig gemacht'); }
function doRedo() { if (redo()) status('Wiederhergestellt'); }

// ---- Dokumente laden -----------------------------------------------------------
async function confirmDiscard() {
  if (!hasMeasurements()) return true;
  return ui.confirmDialog({
    title: 'Anderen Plan öffnen?',
    text: state.doc?.key
      ? 'Der aktuelle Plan enthält Messungen. Sie bleiben im Browser gespeichert und kommen zurück, sobald du dieselbe Datei erneut öffnest. Mit „Projekt sichern“ legst du zusätzlich eine Datei an.'
      : 'Die Messungen am Beispielplan gehen verloren.',
    ok: 'Plan wechseln',
  });
}

/** Macht den Plan zum aktuellen Dokument und stellt Gespeichertes wieder her. Liefert den Text für die Statuszeile. */
async function activate(doc) {
  // Erst entscheiden, dann den Zustand wechseln: Solange die Rückfrage offen ist, bleibt der gespeicherte Stand unberührt.
  const stored = doc.key ? loadStored(doc.key) : null;
  const count = stored ? Object.values(stored.pages).reduce((n, p) => n + p.measurements.length, 0) : 0;
  const hasCal = !!stored && Object.values(stored.pages).some(p => p.cal);
  let discard = false;
  if (count) {
    const answer = await ui.confirmDialog({
      title: 'Gespeicherte Messungen gefunden',
      text: `Zu dieser Datei ${count === 1 ? 'ist 1 Messung' : `sind ${count} Messungen`} im Browser gespeichert. „Verwerfen“ löscht den gespeicherten Stand endgültig.`,
      ok: 'Wiederherstellen', cancel: 'Verwerfen',
    });
    discard = answer === false;   // nur ausdrücklich, nicht bei Escape
  }
  resetDocument(doc);
  if (discard) forgetStored(doc.key);
  else if (count || hasCal) { applyProject(stored); clearHistory(); }
  view.setMode('pan');
  view.fit();
  refresh();
  if (discard || !(count || hasCal)) return 'Plan geladen';
  return count ? 'Plan geladen – Messungen wiederhergestellt' : 'Plan geladen – gespeicherter Maßstab übernommen';
}

let loading = false;
async function loadFile(file) {
  if (loading) { status('Bitte warten, ein Plan wird noch geladen'); return; }
  if (!/\.(pdf|dxf)$/i.test(file.name)) { ui.showError('Nur PDF- und DXF-Dateien werden unterstützt.'); return; }
  loading = true;
  try { await loadFileInner(file); } finally { loading = false; }
}

async function loadFileInner(file) {
  if (!(await confirmDiscard())) return;
  saveNow();
  ui.hideError();
  ui.showLoading('Plan wird geladen …');
  try {
    const base = { name: file.name, size: file.size, key: projectKeyFor(file) };
    let doc, note = '';
    if (/\.pdf$/i.test(file.name)) {
      const info = await pdfView.open(file, f => ui.setLoadingText(`PDF wird geladen … ${Math.round(f * 100)} %`));
      const size = await pdfView.setPage(1);
      doc = { ...base, kind: 'pdf', ...size, unitMm: info.unitMm, unitKind: 'paper', numPages: info.numPages, meta: `PDF · ${ui.fmtSize(file.size)}${info.numPages > 1 ? ` · ${info.numPages} Seiten` : ''}` };
    } else {
      ui.setLoadingText('DXF wird ausgewertet …');
      await new Promise(r => setTimeout(r, 30));
      const dxf = parseDxf(await file.text());
      await pdfView.close();
      const cell = Math.max(dxf.width, dxf.height) / 200 || 50;
      doc = { ...base, kind: 'dxf', x: dxf.x, y: dxf.y, width: dxf.width, height: dxf.height, unitMm: dxf.unitMm, unitKind: 'real', numPages: 1, dxf, snapIndex: new SnapIndex(dxf.snap, cell), meta: `DXF · ${ui.fmtSize(file.size)}` };
      const parts = [];
      if (dxf.unsupportedCount) parts.push(`${dxf.unsupportedCount} Element${dxf.unsupportedCount === 1 ? '' : 'e'} nicht unterstützt (${Object.entries(dxf.unsupported).slice(0, 6).map(([k, n]) => `${k} ×${n}`).join(', ')})`);
      if (dxf.paperSpace) parts.push(`${dxf.paperSpace} Papierbereichs-Element${dxf.paperSpace === 1 ? '' : 'e'} ausgelassen`);
      if (dxf.hiddenByLayer) parts.push(`${dxf.hiddenByLayer} Element${dxf.hiddenByLayer === 1 ? '' : 'e'} auf ausgeblendeten Layern`);
      note = parts.join(' · ');
    }
    const message = await activate(doc);
    ui.hideLoading();
    if (note) { ui.showError('Plan geladen, aber unvollständig dargestellt: ' + note + '.'); }
    else status(message);
  } catch (err) {
    console.error(err);
    ui.hideLoading();
    ui.showError('Plan konnte nicht geladen werden: ' + (pdfErrorMessage(err)));
  }
}

async function openDemo() {
  if (!(await confirmDiscard())) return;
  await pdfView.close();
  await activate({ kind: 'demo', name: 'Beispielgrundriss · EG', size: 0, key: null, width: 1000, height: 720, unitMm: null, unitKind: null, numPages: 1, meta: 'Demo · 1 Planansicht' });
  ui.hideError();
  status('Beispielplan geladen – kalibriere mit der bekannten Breite von 10,00 m');
}

async function switchPage(n) {
  if (!state.doc || state.doc.kind !== 'pdf') return;
  if (loading) { ui.updatePageSelect(); return; }   // gerade wird ein anderer Plan geöffnet
  ui.showLoading(`Seite ${n} wird geladen …`);
  try {
    const size = await pdfView.setPage(n);
    if (!size) return;   // inzwischen wurde eine andere Seite oder ein anderer Plan gewählt
    view.cancelDraft();
    state.page = n;
    state.selected = null;
    Object.assign(state.doc, size);
    view.fit();
    refresh();
    ui.hideLoading();
    status(pageData().cal ? `Seite ${n}` : `Seite ${n} – Maßstab noch nicht festgelegt`);
  } catch (err) {
    ui.hideLoading();
    ui.showError('Seite konnte nicht geladen werden: ' + pdfErrorMessage(err));
    ui.updatePageSelect();
  }
}
$('pageSelect').onchange = e => switchPage(Number(e.target.value));

$('demoButton').onclick = openDemo;
$('openButton').onclick = () => $('fileInput').click();
$('fileInput').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) loadFile(f); };

for (const name of ['dragenter', 'dragover']) work.addEventListener(name, e => { e.preventDefault(); work.classList.add('dragging'); });
for (const name of ['dragleave', 'drop']) work.addEventListener(name, e => {
  e.preventDefault();
  if (name === 'drop' || !work.contains(e.relatedTarget)) work.classList.remove('dragging');
});
work.addEventListener('drop', e => {
  const f = [...e.dataTransfer.files].find(f => /\.(pdf|dxf)$/i.test(f.name));
  if (f) loadFile(f); else ui.showError('Bitte eine PDF- oder DXF-Datei ablegen.');
});

// ---- Kalibrierung --------------------------------------------------------------
const calDlg = $('calDialog');
let calRef = null, calPrevMode = null;

function openCalibration(refPoints) {
  const doc = state.doc;
  if (!doc) return;
  calRef = refPoints;
  calPrevMode = state.mode;
  state.calPending = refPoints;
  view.requestDraw();
  $('calError').textContent = '';
  $('actualLength').value = '';
  $('scaleInput').value = '';
  $('calRefBlock').hidden = !refPoints;
  $('calNoRef').hidden = !!refPoints;
  if (refPoints) {
    $('calRefInfo').textContent = doc.kind === 'pdf' && doc.unitMm
      ? `Die orange Referenzlinie ist auf dem Papier ca. ${fmt(pathLength(refPoints) * doc.unitMm / 10, 1)} cm lang. Gib ihre tatsächliche Länge ein.`
      : 'Die markierte Referenzlinie ist im Plan orange dargestellt. Gib ihre tatsächliche Länge ein.';
  }
  $('calScaleBlock').hidden = doc.unitKind !== 'paper';
  $('calScaleLabel').textContent = refPoints ? 'Oder Maßstab des Plans' : 'Maßstab des Plans';
  $('calUnitBlock').hidden = !(doc.unitKind === 'real' && doc.unitMm);
  if (!$('calUnitBlock').hidden) {
    const mm = doc.unitMm;
    $('calUnitButton').textContent = `Zeichnungseinheit aus der Datei übernehmen (1 Einheit = ${mm >= 1000 ? fmt(mm / 1000, mm % 1000 ? 3 : 0) + ' m' : fmt(mm, mm % 1 ? 1 : 0) + ' mm'})`;
  }
  const cal = currentCal();
  if (cal?.source === 'scale' && cal.scale) $('scaleInput').value = String(cal.scale);
  $('calAllPagesRow').hidden = doc.numPages <= 1;
  $('calAllPages').checked = false;
  calDlg.showModal();
  (refPoints ? $('actualLength') : doc.unitKind === 'paper' ? $('scaleInput') : $('calUnitButton')).focus();
}

function closeCalibration() {
  calRef = null;
  state.calPending = null;
  view.requestDraw();
  if (calDlg.open) calDlg.close();
}
calDlg.addEventListener('close', () => { state.calPending = null; calRef = null; view.requestDraw(); });
$('cancelCal').onclick = closeCalibration;
$('calButton').onclick = () => openCalibration(null);
$('calHintButton').onclick = () => view.setMode('calibrate');

function applyCal(cal) {
  const all = !$('calAllPagesRow').hidden && $('calAllPages').checked;
  setCalibration(cal, all);
  closeCalibration();
  status('Plan kalibriert' + (all ? ' (alle Seiten)' : ''));
  if (calPrevMode === 'calibrate') view.setMode('distance');
}

$('calForm').addEventListener('submit', async e => {
  e.preventDefault();
  const doc = state.doc, err = t => { $('calError').textContent = t; };
  const lenTxt = $('actualLength').value.trim(), scTxt = $('scaleInput').value.trim();
  if (calRef && lenTxt) {
    const v = parseDecimal(lenTxt), u = pathLength(calRef);
    if (isAmbiguousNumber(lenTxt)) return err(`„${lenTxt}“ ist mehrdeutig. Bitte ${fmt(v, 3).replace(/0+$/, '').replace(/,$/, '')} oder ${lenTxt.replace('.', '')} eingeben.`);
    if (!(v > 0)) return err('Bitte eine positive Länge in Metern eingeben.');
    if (!(u > 0)) return err('Die Referenzpunkte liegen aufeinander. Bitte neu kalibrieren.');
    return applyCal({ mpu: v / u, source: 'ref', refLength: v, refPoints: calRef, scale: null });
  }
  if (scTxt && doc.unitKind === 'paper') {
    const s = parseScale(scTxt);
    if (!(s > 0)) return err('Bitte einen Maßstab wie 50 oder 1:50 eingeben.');
    if (s < 5) {
      const label = `1:${fmt(s, 3).replace(/,?0+$/, '')}`;
      const ok = await ui.confirmDialog({
        title: `Maßstab ${label} übernehmen?`,
        text: 'So große Maßstäbe sind nur bei Detailzeichnungen üblich. Für einen Grundriss wären alle Messwerte falsch.',
        ok: `${label} übernehmen`, cancel: 'Korrigieren',
      });
      if (!ok) { $('scaleInput').focus(); return; }
    }
    return applyCal({ mpu: metresPerUnitFromScale(doc.unitMm, s), source: 'scale', scale: s, refLength: null, refPoints: null });
  }
  err(calRef ? 'Bitte die tatsächliche Länge der Referenz eingeben.' : 'Bitte einen Maßstab eingeben.');
});
$('calUnitButton').onclick = () => applyCal({ mpu: state.doc.unitMm / 1000, source: 'unit', scale: null, refLength: null, refPoints: null });

// ---- Export / Projekt ------------------------------------------------------------
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('exportButton').onclick = () => {
  const doc = state.doc;
  const pages = [], scaleLabel = {};
  for (let p = 1; p <= doc.numPages; p++) {
    const d = pageData(p);
    pages.push({ page: p, measurements: d.measurements, mpu: d.cal?.mpu ?? null });
    if (d.cal) scaleLabel[p] = ui.describeScale(d.cal, doc).replace(' : ', ':');
  }
  const { text, skipped, crossed } = buildCsv({ planName: doc.name, pages, scaleLabel });
  const stamp = new Date().toISOString().slice(0, 10);
  download(new Blob([text], { type: 'text/csv;charset=utf-8' }), `${safeFileName(doc.name)}_Messungen_${stamp}.csv`);
  state.dirty = false;
  const notes = [];
  if (skipped.length) notes.push(`Seite ${skipped.join(', ')} ohne Maßstab ausgelassen`);
  if (crossed) notes.push(`${crossed} überkreuzte Fläche${crossed === 1 ? '' : 'n'} nicht gewertet`);
  status(['CSV exportiert', ...notes].join(' – '));
};

$('saveProject').onclick = () => {
  const stamp = new Date().toISOString().slice(0, 10);
  download(new Blob([JSON.stringify(serialize(), null, 1)], { type: 'application/json' }), `${safeFileName(state.doc.name)}_Projekt_${stamp}.json`);
  state.dirty = false;
  status('Projekt gesichert');
};
$('loadProject').onclick = () => $('projectInput').click();
$('projectInput').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f || !state.doc) return;
  try {
    const parsed = parseProject(JSON.parse(await f.text()));
    const maxPage = Math.max(0, ...Object.keys(parsed.pages).map(Number));
    if (maxPage > state.doc.numPages) throw new Error(`Das Projekt enthält Seite ${maxPage}, der geöffnete Plan hat nur ${state.doc.numPages}.`);
    const same = parsed.plan.name === state.doc.name;
    if (hasMeasurements() || !same) {
      const ok = await ui.confirmDialog({
        title: 'Projekt laden?',
        text: `${same ? '' : `Das Projekt gehört zu „${parsed.plan.name ?? 'unbekannt'}“, geöffnet ist „${state.doc.name}“. `}Die aktuellen Messungen werden ersetzt (Strg+Z macht es rückgängig).`,
        ok: 'Projekt laden',
      });
      if (!ok) return;
    }
    applyProject(parsed);
    status('Projekt geladen');
  } catch (err) { ui.showError('Projekt konnte nicht geladen werden: ' + err.message); }
};

// ---- Tastatur -----------------------------------------------------------------
const isTyping = el => el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable);
const isButtonLike = el => el && (el.tagName === 'BUTTON' || el.tagName === 'A');
const TOOL_KEYS = { h: 'pan', v: 'select', k: 'calibrate', s: 'distance', l: 'route', f: 'area' };

window.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  const el = document.activeElement, mod = e.ctrlKey || e.metaKey;
  if (e.code === 'Space') {
    // Leertaste bleibt für fokussierte Schaltflächen und Eingabefelder erhalten.
    if (isTyping(el) || isButtonLike(el)) return;
    e.preventDefault();
    view.setSpace(true);
    return;
  }
  if (mod && !e.altKey) {
    const k = e.key.toLowerCase();
    if (k === 'z' && !isTyping(el)) { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if (k === 'y' && !isTyping(el)) { e.preventDefault(); doRedo(); }
    return;
  }
  if (isTyping(el)) return;
  if (e.key === 'Escape') {
    if (!view.cancelDraft() && state.selected) { state.selected = null; ui.updateSelection(); view.requestDraw(); }
  } else if (e.key === 'Enter' && !isButtonLike(el)) {
    view.finishDraft();
  } else if (e.key === 'Backspace') {
    if (view.backDraft()) e.preventDefault();
  } else if (e.key === 'Delete') {
    if (state.selected) {
      const m = removeMeasurement(state.selected);
      if (m) status(`${m.name} gelöscht – Strg+Z macht es rückgängig`);
    }
  } else if (e.key === '0' && state.doc) {
    view.fit();
  } else if (!e.altKey && TOOL_KEYS[e.key.toLowerCase()]) {
    selectTool(TOOL_KEYS[e.key.toLowerCase()]);
  }
});
window.addEventListener('keyup', e => { if (e.code === 'Space') view.setSpace(false); });
window.addEventListener('blur', () => view.setSpace(false));

window.addEventListener('beforeunload', e => {
  saveNow();
  if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
});

// ---- Start ---------------------------------------------------------------------
view.setMode('pan');
refresh();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}
