import test from 'node:test';
import assert from 'node:assert/strict';

const data = new Map();
globalThis.localStorage = {
  getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: k => data.delete(k),
};
const { state, resetDocument, setCalibration, addMeasurement, removeMeasurement, saveNow, loadStored } = await import('../src/js/store.js');

const doc = key => ({ kind: 'pdf', name: key, size: 1, key, numPages: 1 });
const cal = { mpu: 0.1, source: 'scale', scale: 50, refLength: null, refPoints: null };
const line = [{ x: 0, y: 0 }, { x: 10, y: 0 }];

test('Speichern ohne Änderung lässt den vorhandenen Stand unberührt', () => {
  resetDocument(doc('a'));
  addMeasurement('distance', line);
  saveNow();
  resetDocument(doc('a'));   // Datei erneut geöffnet, noch nichts wiederhergestellt
  saveNow();                 // z. B. beforeunload
  assert.equal(loadStored('a').pages[1].measurements.length, 1);
});

test('Maßstab ohne Messung wird gespeichert und geladen', () => {
  resetDocument(doc('b'));
  setCalibration(cal);
  saveNow();
  assert.equal(loadStored('b').pages[1].cal.scale, 50);
});

test('Planwechsel sichert offene Änderungen des alten Plans', () => {
  resetDocument(doc('c'));
  addMeasurement('distance', line);
  resetDocument(doc('d'));
  assert.equal(loadStored('c').pages[1].measurements.length, 1);
  assert.equal(loadStored('d'), null);
});

test('Löschen der letzten Messung entfernt den Eintrag weiterhin', () => {
  resetDocument(doc('e'));
  const m = addMeasurement('distance', line);
  saveNow();
  removeMeasurement(m.id);
  saveNow();
  assert.equal(loadStored('e'), null);
  assert.equal(state.dirty, false);
});
