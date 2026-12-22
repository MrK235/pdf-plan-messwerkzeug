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

const side = (a, b, p) => Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
const same = (a, b) => a.x === b.x && a.y === b.y;

/** Kreuzen sich zwei Wege (a–v–b und c–v–d) im gemeinsamen Punkt v? Bloßes Berühren zählt nicht. */
function crossesAt(v, a, b, c, d) {
  const angle = p => Math.atan2(p.y - v.y, p.x - v.x);
  const from = angle(a), turn = p => (angle(p) - from + 4 * Math.PI) % (2 * Math.PI);
  const B = turn(b), C = turn(c), D = turn(d), eps = 1e-9;
  const tied = (p, q) => Math.abs(p - q) < eps || Math.abs(p - q) > 2 * Math.PI - eps;
  if ([C, D].some(t => tied(t, 0) || tied(t, B))) return false;
  return (C < B) !== (D < B);
}

/**
 * Kreuzt sich der Umriss selbst? Dann heben sich Teilflächen auf und der Flächenwert ist falsch.
 * Berührungen und doppelt durchlaufene Kanten (Ausschnitt über eine Verbindungslinie) sind erlaubt.
 */
export function selfIntersects(points) {
  const pts = points.filter((p, i) => !same(p, points[(i + 1) % points.length]));
  const n = pts.length, at = i => pts[(i + n) % n];
  for (let i = 0; i < n; i++) {
    const a = at(i), b = at(i + 1);
    for (let j = 0; j < n; j++) {
      const c = at(j), d = at(j + 1);
      if (j > i) {
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
        if (same(a, c) && crossesAt(a, at(i - 1), b, at(j - 1), d)) return true;
      }
      // Eckpunkt a liegt genau auf der Kante c–d und der Umriss wechselt dort die Seite.
      const onEdge = side(c, d, a) === 0 && (a.x - c.x) * (a.x - d.x) + (a.y - c.y) * (a.y - d.y) < 0;
      if (onEdge && side(c, d, at(i - 1)) * side(c, d, b) < 0) return true;
    }
  }
  return false;
}

/** Fläche in Planeinheiten² oder null, wenn sich der Umriss überkreuzt. */
export const measuredArea = pts => (selfIntersects(pts) ? null : polygonArea(pts));

/** Zahl mit Komma oder Punkt, optional mit Tausenderpunkt ("1.234,5"). */
export function parseDecimal(text) {
  let s = String(text ?? '').trim().replace(/\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return /^[+-]?\d*\.?\d+(e[+-]?\d+)?$/i.test(s) ? Number(s) : NaN;
}

/** "1.200" kann 1,2 oder 1200 heißen – bei Längen nachfragen statt raten. */
export const isAmbiguousNumber = text => /^[1-9]\d{0,2}\.\d{3}$/.test(String(text ?? '').trim());

/** "1:50", "1 : 50" oder "50" -> 50, "1:1.000" -> 1000 (Tausenderpunkt); sonst NaN. */
export function parseScale(text) {
  const m = String(text ?? '').trim().match(/^(?:1\s*:\s*)?(\d[\d.,]*)$/);
  const v = !m ? NaN : parseDecimal(/^[1-9]\d{0,2}(\.\d{3})+$/.test(m[1]) ? m[1].replaceAll('.', '') : m[1]);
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
