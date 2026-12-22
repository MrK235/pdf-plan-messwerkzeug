import test from 'node:test';
import assert from 'node:assert/strict';
import { pathLength, polygonArea, parseDecimal, parseScale, metresPerUnitFromScale, scaleFromMetresPerUnit,
  orthoConstrain, hitTest, SnapIndex, MM_PER_PDF_POINT, isAmbiguousNumber, selfIntersects, measuredArea } from '../src/js/geometry.js';
import { buildCsv, safeFileName } from '../src/js/csv.js';

test('Länge und Fläche', () => {
  assert.equal(pathLength([{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 3, y: 10 }]), 11);
  assert.equal(polygonArea([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 1 }, { x: 0, y: 1 }]), 5);
});

test('Referenz 10 m ergibt 10 m, Rechteck 5 m²', () => {
  const mpu = 10 / pathLength([{ x: 0, y: 0 }, { x: 790, y: 0 }]);
  assert.ok(Math.abs(pathLength([{ x: 5, y: 5 }, { x: 795, y: 5 }]) * mpu - 10) < 1e-9);
  const side = 2.5 / mpu, h = 2 / mpu;
  const sqm = polygonArea([{ x: 0, y: 0 }, { x: side, y: 0 }, { x: side, y: h }, { x: 0, y: h }]) * mpu * mpu;
  assert.ok(Math.abs(sqm - 5) < 1e-9);
});

test('Zahlen und Maßstab parsen', () => {
  assert.equal(parseDecimal('5,00'), 5);
  assert.equal(parseDecimal('1.234,5'), 1234.5);
  assert.equal(parseDecimal('2.5'), 2.5);
  assert.ok(Number.isNaN(parseDecimal('abc')));
  assert.equal(parseScale('1:50'), 50);
  assert.equal(parseScale('1 : 100'), 100);
  assert.equal(parseScale('200'), 200);
  assert.ok(Number.isNaN(parseScale('2:1')));
});

test('Maßstab 1:50 bei PDF-Punkten', () => {
  const mpu = metresPerUnitFromScale(MM_PER_PDF_POINT, 50);
  assert.ok(Math.abs(mpu - 0.017639) < 1e-5);
  assert.ok(Math.abs(scaleFromMetresPerUnit(mpu, MM_PER_PDF_POINT) - 50) < 1e-9);
});

test('Ortho rastet auf 45°-Schritte', () => {
  const p = orthoConstrain({ x: 0, y: 0 }, { x: 10, y: 1 });
  assert.ok(Math.abs(p.y) < 1e-9 && Math.abs(p.x - Math.hypot(10, 1)) < 1e-9);
});

test('Trefferprüfung: Punkt vor Linie vor Fläche', () => {
  const ms = [{ id: 1, type: 'area', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }] }];
  assert.deepEqual(hitTest(ms, { x: 0.5, y: 0.5 }, 1), { id: 1, vertex: 0 });
  assert.deepEqual(hitTest(ms, { x: 5, y: 0.4 }, 1), { id: 1, vertex: -1 });
  assert.deepEqual(hitTest(ms, { x: 5, y: 5 }, 1), { id: 1, vertex: -1 });
  assert.equal(hitTest(ms, { x: 50, y: 50 }, 1), null);
});

test('Fangindex findet nächsten Punkt', () => {
  const idx = new SnapIndex([{ x: 0, y: 0 }, { x: 100, y: 100 }], 20);
  assert.deepEqual(idx.nearest({ x: 98, y: 101 }, 5), { x: 100, y: 100 });
  assert.equal(idx.nearest({ x: 50, y: 50 }, 5), null);
});

test('CSV: BOM, Semikolon, Summen, Seiten ohne Maßstab übersprungen', () => {
  const m = [{ id: 1, name: 'Strecke 1', type: 'distance', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }];
  const { text, skipped } = buildCsv({ planName: 'plan.pdf', scaleLabel: { 1: '1:50' },
    pages: [{ page: 1, measurements: m, mpu: 0.1 }, { page: 2, measurements: m, mpu: null }] });
  assert.ok(text.startsWith('﻿"Plan";"Seite"'));
  assert.ok(text.includes('"Strecke 1";"Strecke";"1";"10,00";"m"'));
  assert.ok(text.includes('"Summe Länge";"";"";"10,00";"m"'));
  assert.deepEqual(skipped, [2]);
  assert.equal(safeFileName('Plan EG (v2).pdf'), 'Plan_EG_v2_');
});

test('Maßstab mit Tausenderpunkt ist nicht 1:1', () => {
  assert.equal(parseScale('1:1.000'), 1000);
  assert.equal(parseScale('2.500'), 2500);
  assert.equal(parseScale('1:10.000'), 10000);
  assert.equal(parseScale('1:2.5'), 2.5);
  assert.equal(parseScale('1:2,5'), 2.5);
  assert.ok(Number.isNaN(parseScale('1.2.3')));
});

test('Längen wie 1.200 gelten als mehrdeutig', () => {
  assert.ok(isAmbiguousNumber('1.200'));
  assert.ok(isAmbiguousNumber(' 12.500 '));
  for (const t of ['1,200', '1.2', '0.500', '1200', '1.200,5', '1.2000']) assert.ok(!isAmbiguousNumber(t), t);
});

const poly = (...c) => c.map(([x, y]) => ({ x, y }));
test('Überkreuzte Flächen werden erkannt', () => {
  const bow = poly([0, 0], [10, 10], [10, 0], [0, 10]);
  assert.ok(selfIntersects(bow));
  assert.equal(measuredArea(bow), null);
  // Kreuzung genau in einem doppelt besuchten bzw. auf einer Kante liegenden Eckpunkt
  assert.ok(selfIntersects(poly([0, 0], [5, 5], [10, 10], [10, 0], [5, 5], [0, 10])));
  assert.ok(selfIntersects(poly([0, 0], [5, 5], [10, 10], [10, 0], [0, 10])));
});

test('Gültige Flächen bleiben gültig', () => {
  assert.equal(measuredArea(poly([0, 0], [10, 0], [10, 10], [0, 10])), 100);
  assert.equal(measuredArea(poly([0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4])), 12);
  assert.equal(measuredArea(poly([0, 0], [5, 0], [10, 0], [10, 10])), 50); // Punkt auf gerader Kante
  // Ausschnitt über eine doppelt durchlaufene Verbindungslinie: 100 − 4
  const hole = poly([0, 0], [10, 0], [10, 10], [0, 10], [0, 0], [4, 4], [4, 6], [6, 6], [6, 4], [4, 4]);
  assert.equal(measuredArea(hole), 96);
});

test('CSV: überkreuzte Fläche ohne Wert und nicht in der Summe', () => {
  const area = (name, points) => ({ id: name, name, type: 'area', points });
  const { text, crossed } = buildCsv({ planName: 'p', pages: [{ page: 1, mpu: 1, measurements: [
    area('gut', poly([0, 0], [2, 0], [2, 2], [0, 2])), area('schlecht', poly([0, 0], [10, 10], [10, 0], [0, 9]))] }] });
  assert.ok(text.includes('"schlecht";"Fläche";"überkreuzt – nicht gewertet";"";"m²"'));
  assert.ok(text.includes('"Summe Fläche";"";"";"4,00";"m²"'));
  assert.equal(crossed, 1);
});
