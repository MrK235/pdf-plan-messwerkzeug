// Reine Mess- und Geometriefunktionen ohne DOM-Bezug (einzeln testbar).

export const MM_PER_PDF_POINT = 25.4 / 72;

export const fmt = (n, d = 2) =>
  Number(n || 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const pathLength = pts => {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  return s;
};

export const polygonArea = pts => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const q = pts[(i + 1) % pts.length];
    s += pts[i].x * q.y - q.x * pts[i].y;
  }
  return Math.abs(s) / 2;
};

/** Zahl mit Komma oder Punkt, optional mit Tausenderpunkt ("1.234,5"). */
export function parseDecimal(text) {
  let s = String(text ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^[+-]?\d*\.?\d+(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN;
}

/** "1:50", "1 : 50" oder "50" -> 50; sonst NaN. */
export function parseScale(text) {
  const m = String(text ?? '').trim().match(/^(?:1\s*:\s*)?(\d+(?:[.,]\d+)?)$/);
  const v = m ? parseDecimal(m[1]) : NaN;
  return v > 0 ? v : NaN;
}

/** Meter pro Planeinheit aus Papiermaßstab 1:n (unitMm = Millimeter Papier je Planeinheit). */
export const metresPerUnitFromScale = (unitMm, denominator) => (unitMm / 1000) * denominator;
export const scaleFromMetresPerUnit = (mpu, unitMm) => (mpu * 1000) / unitMm;

/** Richtung auf Vielfache von 45° festlegen, Abstand bleibt erhalten. */
export function orthoConstrain(origin, p) {
  const dx = p.x - origin.x, dy = p.y - origin.y;
  const len = Math.hypot(dx, dy);
  if (!len) return { ...p };
  const step = Math.PI / 4;
  const a = Math.round(Math.atan2(dy, dx) / step) * step;
  return { x: origin.x + Math.cos(a) * len, y: origin.y + Math.sin(a) * len };
}

export function distToSegment(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function pointInPolygon(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Trefferprüfung für Messungen. tol in Planeinheiten.
 * Liefert { id, vertex } (vertex = Index des getroffenen Punkts oder -1) oder null.
 * Eckpunkte haben Vorrang vor Linien, Linien vor Flächeninnerem.
 */
export function hitTest(measurements, p, tol) {
  let best = null;
  for (let k = measurements.length - 1; k >= 0; k--) {
    const m = measurements[k];
    for (let i = 0; i < m.points.length; i++) {
      const d = dist(p, m.points[i]);
      if (d <= tol && (!best || best.rank > 0 || d < best.d)) best = { id: m.id, vertex: i, rank: 0, d };
    }
  }
  if (best) return { id: best.id, vertex: best.vertex };
  let seg = null;
  for (let k = measurements.length - 1; k >= 0; k--) {
    const m = measurements[k];
    const n = m.type === 'area' ? m.points.length : m.points.length - 1;
    for (let i = 0; i < n; i++) {
      const d = distToSegment(p, m.points[i], m.points[(i + 1) % m.points.length]);
      if (d <= tol && (!seg || d < seg.d)) seg = { id: m.id, vertex: -1, d };
    }
  }
  if (seg) return { id: seg.id, vertex: -1 };
  for (let k = measurements.length - 1; k >= 0; k--) {
    const m = measurements[k];
    if (m.type === 'area' && m.points.length >= 3 && pointInPolygon(p, m.points)) return { id: m.id, vertex: -1 };
  }
  return null;
}

/** Gitterindex für schnelles Einrasten auf Punkte. */
export class SnapIndex {
  constructor(points, cell = 50) {
    this.cell = cell;
    this.grid = new Map();
    for (const p of points) {
      const key = this.#key(Math.floor(p.x / cell), Math.floor(p.y / cell));
      (this.grid.get(key) ?? this.grid.set(key, []).get(key)).push(p);
    }
  }
  #key(cx, cy) { return cx + ',' + cy; }
  nearest(p, radius) {
    const c = this.cell, r = Math.ceil(radius / c);
    const cx = Math.floor(p.x / c), cy = Math.floor(p.y / c);
    let best = null, bd = radius;
    for (let x = cx - r; x <= cx + r; x++) {
      for (let y = cy - r; y <= cy + r; y++) {
        for (const q of this.grid.get(this.#key(x, y)) ?? []) {
          const d = dist(p, q);
          if (d <= bd) { bd = d; best = q; }
        }
      }
    }
    return best;
  }
}
