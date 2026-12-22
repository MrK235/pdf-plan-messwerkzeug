// Oberfläche: Messliste, Kopfzeile, Meldungen, Dialoge.
import { state, pageData, metresPerUnit, currentCal, hasMeasurements, canUndo, canRedo, checkpoint, touch, removeMeasurement } from './store.js';
import { fmt, dist, pathLength, measuredArea, scaleFromMetresPerUnit } from './geometry.js';
import { requestDraw } from './canvas.js';

export const $ = id => document.getElementById(id);
const pad2 = n => String(n).padStart(2, '0');

export function status(text) { $('status').textContent = text; }

export function showError(text) {
  $('errorText').textContent = text;
  $('errorBanner').hidden = false;
  status(text);
}
export const hideError = () => { $('errorBanner').hidden = true; };

let loadingTimer = 0;
export function showLoading(text = 'Plan wird geladen …') {
  $('loadingText').textContent = text;
  clearTimeout(loadingTimer);
  loadingTimer = setTimeout(() => { $('loading').hidden = false; }, 150);
  status(text);
}
export const setLoadingText = text => { $('loadingText').textContent = text; };
export function hideLoading() { clearTimeout(loadingTimer); $('loading').hidden = true; }

export function fmtSize(bytes) {
  return bytes < 1048576 ? fmt(Math.max(bytes / 1024, 0.1), 1) + ' KB' : fmt(bytes / 1048576, 1) + ' MB';
}

/** Bestätigungsdialog; liefert true bei „OK“, false bei „Abbrechen“ und null bei Escape. */
export function confirmDialog({ title, text, ok = 'OK', cancel = 'Abbrechen' }) {
  const dlg = $('confirmDialog');
  $('confirmTitle').textContent = title;
  $('confirmText').textContent = text;
  $('confirmOk').textContent = ok;
  $('confirmCancel').textContent = cancel;
  return new Promise(resolve => {
    dlg.addEventListener('close', () => resolve({ ok: true, cancel: false }[dlg.returnValue] ?? null), { once: true });
    dlg.returnValue = '';
    dlg.showModal();
    $('confirmOk').focus();
  });
}

// ---- Kopfzeile -----------------------------------------------------------------
export function describeScale(cal, doc) {
  if (!cal) return '';
  if (doc?.kind === 'pdf' && doc.unitMm) {
    const n = scaleFromMetresPerUnit(cal.mpu, doc.unitMm);
    return `1 : ${n < 10 ? fmt(n, 1).replace(',0', '') : Math.round(n)}`;
  }
  return `1 Einheit = ${cal.mpu >= 1 ? fmt(cal.mpu, 3) + ' m' : fmt(cal.mpu * 1000, cal.mpu * 1000 < 10 ? 2 : 1) + ' mm'}`;
}

export function updateHeader() {
  const doc = state.doc, cal = currentCal();
  $('fileName').textContent = doc ? doc.name : 'Kein Plan geladen';
  $('fileName').title = doc ? doc.name : '';
  $('fileMeta').textContent = doc ? doc.meta : 'PDF oder DXF importieren';
  const chip = $('scaleChip');
  if (!doc) {
    chip.dataset.state = 'none';
    $('calStatus').textContent = 'Nicht kalibriert';
    $('calDetail').textContent = 'Erst Plan öffnen';
    return;
  }
  if (cal) {
    chip.dataset.state = 'ok';
    $('calStatus').textContent = 'Kalibriert';
    const ref = cal.source === 'ref' && cal.refLength ? `Referenz ${fmt(cal.refLength)} m · ` : '';
    $('calDetail').textContent = ref + describeScale(cal, doc);
  } else {
    chip.dataset.state = 'warn';
    $('calStatus').textContent = 'Nicht kalibriert';
    $('calDetail').textContent = 'Erst kalibrieren';
  }
}

export function updateToolbar(mode) {
  document.querySelectorAll('.tool[data-mode]').forEach(b => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  const tips = {
    pan: 'Mausrad zoomt · Ziehen verschiebt den Plan',
    select: 'Messung anklicken · Punkte ziehen zum Verschieben · Entf löscht',
    calibrate: 'Zwei Punkte einer bekannten Strecke anklicken',
    distance: 'Start- und Endpunkt anklicken · Shift: 45°-Raster',
    route: 'Eckpunkte anklicken · Enter oder Doppelklick beendet · Rücktaste: letzter Punkt',
    area: 'Eckpunkte anklicken · Startpunkt, Enter oder Doppelklick schließt',
  };
  $('canvasTip').textContent = tips[mode];
  updateDraftActions();
}

export function updateDraftActions() {
  const show = state.draft.length > 0 && (state.mode === 'route' || state.mode === 'area');
  $('draftActions').hidden = !show;
  if (show) $('draftDone').disabled = state.draft.length < (state.mode === 'area' ? 3 : 2);
}

export function updateUndo() {
  $('undoButton').disabled = !canUndo();
  $('redoButton').disabled = !canRedo();
}

export function updatePageSelect() {
  const doc = state.doc, sel = $('pageSelect');
  const multi = doc?.kind === 'pdf' && doc.numPages > 1;
  sel.hidden = !multi;
  if (!multi) return;
  if (sel.options.length !== doc.numPages) {
    sel.replaceChildren(...Array.from({ length: doc.numPages }, (_, i) => new Option(`Seite ${i + 1} / ${doc.numPages}`, i + 1)));
  }
  sel.value = String(state.page);
}

export function updateCanvasLabel() {
  const doc = state.doc;
  const n = pageData().measurements.length;
  $('stage').setAttribute('aria-label', doc
    ? `Planfläche: ${doc.name}${doc.numPages > 1 ? `, Seite ${state.page}` : ''}. ${n} Messung${n === 1 ? '' : 'en'}. Werkzeuge über die Werkzeugleiste, Tastaturkürzel H, V, K, S, L, F.`
    : 'Planfläche. Noch kein Plan geladen. PDF oder DXF hineinziehen oder über „Plan öffnen“ wählen.');
}

// ---- Messliste ---------------------------------------------------------------
const TYPE_LABEL = { distance: 'Einzelstrecke', route: 'Verlauf', area: 'Fläche' };

export function renderList() {
  const list = $('measureList'), mpu = metresPerUnit();
  const ms = pageData().measurements;
  const active = document.activeElement;
  const keep = list.contains(active) ? { id: active.closest('.measure')?.dataset.id, cls: [...active.classList][0] } : null;
  list.replaceChildren();
  let total = 0, totalArea = 0;
  for (const m of ms) {
    const len = m.type === 'area' ? 0 : pathLength(m.points) * (mpu || 0);
    const units = m.type === 'area' ? measuredArea(m.points) : 0;
    const crossed = units === null;
    const sqm = (units ?? 0) * (mpu || 0) ** 2;
    total += len; totalArea += sqm;

    const li = document.createElement('li');
    li.className = 'measure' + (m.id === state.selected ? ' selected' : '');
    li.dataset.id = m.id;

    const top = document.createElement('div');
    top.className = 'measure-top';
    const sw = document.createElement('span');
    sw.className = 'swatch ' + (m.type === 'distance' ? '' : m.type);
    const name = document.createElement('input');
    name.className = 'measure-name';
    name.value = m.name;
    name.setAttribute('aria-label', `Name der ${TYPE_LABEL[m.type]}`);
    name.addEventListener('change', () => {
      const v = name.value.trim() || m.name;
      if (v !== m.name) { checkpoint(); m.name = v; touch(true); updateUndo(); }
      name.value = m.name;
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'delete';
    del.title = 'Messung löschen (Strg+Z macht es rückgängig)';
    del.setAttribute('aria-label', `Messung „${m.name}“ löschen`);
    del.innerHTML = '<svg class="ic"><use href="#i-close"/></svg>';
    del.addEventListener('click', () => { removeMeasurement(m.id); status(`${m.name} gelöscht – Strg+Z macht es rückgängig`); });
    top.append(sw, name, del);

    const body = document.createElement('button');
    body.type = 'button';
    body.className = 'measure-body';
    body.setAttribute('aria-label', `${m.name} auswählen`);
    const desc = document.createElement('span');
    if (crossed) desc.className = 'crossed';
    desc.textContent = crossed ? 'Umriss überkreuzt sich – nicht gewertet' : m.type === 'area' ? `${m.points.length} Eckpunkte · Fläche` : m.type === 'route' ? `${m.points.length - 1} Abschnitte · Verlauf` : 'Einzelstrecke';
    const val = document.createElement('b');
    val.textContent = mpu && !crossed ? (m.type === 'area' ? `${fmt(sqm)} m²` : `${fmt(len)} m`) : m.type === 'area' ? '— m²' : '— m';
    body.append(desc, val);
    body.addEventListener('click', () => { state.selected = m.id; updateSelection(); requestDraw(); });
    li.append(top, body);

    if (m.type === 'route') {
      const seg = document.createElement('div');
      seg.className = 'segments';
      m.points.slice(1).forEach((p, i) => {
        const row = document.createElement('div');
        const a = document.createElement('span'), b = document.createElement('span');
        a.textContent = `Abschnitt ${i + 1}`;
        b.textContent = mpu ? `${fmt(dist(p, m.points[i]) * mpu)} m` : '— m';
        row.append(a, b);
        seg.append(row);
      });
      li.append(seg);
    }
    list.append(li);
  }
  if (!ms.length) {
    const el = document.createElement('li');
    el.className = 'empty';
    el.textContent = state.doc
      ? 'Noch keine Messungen auf dieser Seite. Wähle „Strecke“, „Verlauf“ oder „Fläche“ in der Werkzeugleiste.'
      : 'Öffne einen Plan, um zu messen.';
    list.append(el);
  }
  if (keep?.id) list.querySelector(`.measure[data-id="${CSS.escape(keep.id)}"] .${keep.cls}`)?.focus();

  $('totalLength').innerHTML = `${mpu ? fmt(total) : '—'} <em>m</em>`;
  $('totalArea').innerHTML = `${mpu ? fmt(totalArea) : '—'} <em>m²</em>`;
  $('totalCount').textContent = pad2(ms.length);
  $('count').textContent = pad2(ms.length);
  $('calHint').hidden = !(state.doc && !mpu);
  const canExport = Object.values(state.pages).some(p => p.measurements.length && p.cal);
  $('exportButton').disabled = !canExport;
  $('exportHint').textContent = canExport ? 'Exportiert alle kalibrierten Seiten mit Summen.'
    : !state.doc ? 'Zum Exportieren erst einen Plan öffnen.'
    : !hasMeasurements() ? 'Zum Exportieren erst messen.' : 'Zum Exportieren erst den Plan kalibrieren.';
  $('saveProject').disabled = $('loadProject').disabled = !state.doc;
}

export function updateSelection() {
  document.querySelectorAll('#measureList .measure').forEach(li => {
    const on = li.dataset.id === state.selected;
    li.classList.toggle('selected', on);
    if (on) li.scrollIntoView({ block: 'nearest' });
  });
}
