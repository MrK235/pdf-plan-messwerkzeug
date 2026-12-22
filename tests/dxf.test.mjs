import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDxf, expandBulges, splinePoints } from '../src/js/dxf.js';

const dxf = (...groups) => groups.flat().join('\n');
const sec = (name, ...body) => ['0', 'SECTION', '2', name, ...body.flat(), '0', 'ENDSEC'];
const ent = (type, ...codes) => ['0', type, ...codes.flat()];
const eof = ['0', 'EOF'];

test('LINE, Einheit und Füllmaß', () => {
  const r = parseDxf(dxf(
    sec('HEADER', ['9', '$INSUNITS', '70', '4']),
    sec('ENTITIES', ent('LINE', ['8', '0', '10', '0', '20', '0', '11', '1000', '21', '0'])), eof));
  assert.equal(r.unitMm, 1);
  assert.equal(r.paths.length, 1);
  const p = r.paths[0].pts;
  assert.equal(Math.hypot(p[2] - p[0], p[3] - p[1]), 1000);
  assert.equal(r.unsupportedCount, 0);
});

test('INSERT mit Verschiebung, Skalierung und Drehung', () => {
  const r = parseDxf(dxf(
    sec('BLOCKS', ['0', 'BLOCK', '2', 'B', '10', '0', '20', '0'], ent('LINE', ['10', '0', '20', '0', '11', '10', '21', '0']), ['0', 'ENDBLK']),
    sec('ENTITIES', ent('INSERT', ['2', 'B', '10', '100', '20', '0', '41', '2', '42', '2', '50', '90'])), eof));
  const p = r.paths[0].pts; // Länge 10·2 = 20, nach 90° senkrecht
  assert.ok(Math.abs(Math.hypot(p[2] - p[0], p[3] - p[1]) - 20) < 1e-9);
  assert.ok(Math.abs(p[2] - p[0]) < 1e-9);
});

test('LWPOLYLINE mit Bogen (Bulge 1 = Halbkreis)', () => {
  const pts = expandBulges([[0, 0, 1], [2, 0, 0]], false);
  const mid = pts[Math.floor(pts.length / 2)];
  assert.ok(Math.abs(mid[0] - 1) < 0.1 && Math.abs(Math.abs(mid[1]) - 1) < 0.05);
  assert.ok(pts.length > 10);
});

test('ARC, CIRCLE, ELLIPSE, SPLINE, TEXT werden gezeichnet', () => {
  const r = parseDxf(dxf(sec('ENTITIES',
    ent('ARC', ['10', '0', '20', '0', '40', '5', '50', '0', '51', '90']),
    ent('CIRCLE', ['10', '20', '20', '0', '40', '2']),
    ent('ELLIPSE', ['10', '0', '20', '10', '11', '4', '21', '0', '40', '0.5', '41', '0', '42', '6.283185307']),
    ent('SPLINE', ['71', '2', '40', '0', '40', '0', '40', '0', '40', '1', '40', '1', '40', '1', '10', '0', '20', '0', '10', '5', '20', '5', '10', '10', '20', '0']),
    ent('MTEXT', ['10', '3', '20', '3', '40', '2', '1', '{\\fArial|b0;Raum\\P01}']),
    ent('HATCH', ['8', '0']), ent('HATCH'), ent('LEADER')), eof));
  assert.equal(r.paths.length, 4);
  assert.equal(r.texts[0].text, 'Raum 01');
  assert.deepEqual(r.unsupported, { HATCH: 2, LEADER: 1 });
  assert.equal(r.unsupportedCount, 3);
});

test('Layer aus, Papierbereich und POLYLINE/VERTEX', () => {
  const r = parseDxf(dxf(
    sec('TABLES', ['0', 'TABLE', '2', 'LAYER'], ['0', 'LAYER', '2', 'AUS', '70', '1', '62', '7'], ['0', 'LAYER', '2', 'AN', '70', '0', '62', '7'], ['0', 'ENDTAB']),
    sec('ENTITIES',
      ent('LINE', ['8', 'AUS', '10', '0', '20', '0', '11', '5', '21', '0']),
      ent('LINE', ['8', 'AN', '67', '1', '10', '0', '20', '0', '11', '5', '21', '0']),
      ent('POLYLINE', ['8', 'AN', '70', '1']),
      ent('VERTEX', ['10', '0', '20', '0']), ent('VERTEX', ['10', '4', '20', '0']), ent('VERTEX', ['10', '4', '20', '3']),
      ['0', 'SEQEND']), eof));
  assert.equal(r.hiddenByLayer, 1);
  assert.equal(r.paperSpace, 1);
  assert.equal(r.paths.length, 1);
  assert.equal(r.paths[0].closed, true);
  assert.equal(r.paths[0].pts.length, 6);
});

test('Spline durch Kontrollpunkte erreicht Endpunkte', () => {
  const p = splinePoints(2, [0, 0, 0, 1, 1, 1], [[0, 0], [5, 5], [10, 0]]);
  assert.deepEqual(p[0].map(Math.round), [0, 0]);
  assert.deepEqual(p.at(-1).map(Math.round), [10, 0]);
});

test('Fehler: leer und binär', () => {
  assert.throws(() => parseDxf(dxf(sec('ENTITIES'), eof)), /Keine darstellbare/);
  assert.throws(() => parseDxf('AutoCAD Binary DXF\r\n'), /Binäre/);
});

test('Rahmen richtet sich nach der Plangröße, Koordinaten bleiben mit alten Projekten vereinbar', () => {
  const plan = (w, h) => parseDxf(dxf(sec('ENTITIES', ent('LINE', ['10', '0', '20', '0', '11', w, '21', h])), eof));
  const m = plan('20', '12');       // Zeichnung in Metern
  assert.ok(m.width < 22 && m.height < 14);
  assert.ok(Math.abs(m.x + m.width / 2 - 25) < 1e-9);   // mittig um die Geometrie
  assert.equal(Math.min(m.paths[0].pts[0], m.paths[0].pts[2]), 15); // Versatz wie in v0.3.0
  const mm = plan('120000', '60000');
  assert.equal(mm.x, 0);
  assert.equal(mm.y, 0);
});
