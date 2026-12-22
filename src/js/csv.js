import { fmt, pathLength, measuredArea, dist } from './geometry.js';

const quote = s => '"' + String(s).replaceAll('"', '""') + '"';

/**
 * CSV für Excel (BOM, Semikolon, Dezimalkomma).
 * pages: [{ page, measurements, mpu }] – Seiten ohne Maßstab werden übersprungen.
 */
export function buildCsv({ planName, pages, scaleLabel = {} }) {
  const rows = [['Plan', 'Seite', 'Maßstab', 'Name', 'Typ', 'Abschnitt', 'Wert', 'Einheit']];
  const skipped = [];
  let crossed = 0;
  for (const { page, measurements, mpu } of pages) {
    if (!measurements.length) continue;
    if (!mpu) { skipped.push(page); continue; }
    const label = scaleLabel[page] ?? '';
    let sumLen = 0, sumArea = 0;
    const base = [planName, page, label];
    for (const m of measurements) {
      if (m.type === 'area') {
        const units = measuredArea(m.points);
        if (units === null) {
          crossed++;
          rows.push([...base, m.name, 'Fläche', 'überkreuzt – nicht gewertet', '', 'm²']);
          continue;
        }
        const a = units * mpu * mpu;
        sumArea += a;
        rows.push([...base, m.name, 'Fläche', '', fmt(a), 'm²']);
      } else {
        const typ = m.type === 'route' ? 'Verlauf' : 'Strecke';
        m.points.slice(1).forEach((p, i) =>
          rows.push([...base, m.name, typ, i + 1, fmt(dist(p, m.points[i]) * mpu), 'm']));
        if (m.type === 'route') rows.push([...base, m.name, typ, 'Summe', fmt(pathLength(m.points) * mpu), 'm']);
        sumLen += pathLength(m.points) * mpu;
      }
    }
    rows.push([...base, 'Summe Länge', '', '', fmt(sumLen), 'm']);
    rows.push([...base, 'Summe Fläche', '', '', fmt(sumArea), 'm²']);
  }
  const text = '﻿' + rows.map(r => r.map(quote).join(';')).join('\r\n');
  return { text, skipped, crossed };
}

export function safeFileName(name) {
  return String(name || 'plan').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 80) || 'plan';
}
