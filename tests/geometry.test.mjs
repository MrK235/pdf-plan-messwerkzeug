import test from 'node:test';
import assert from 'node:assert/strict';
import { pathLength, polygonArea, parseDecimal, parseScale, metresPerUnitFromScale, scaleFromMetresPerUnit,
  orthoConstrain, hitTest, SnapIndex, MM_PER_PDF_POINT } from '../src/js/geometry.js';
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
