// ASCII-DXF-Import ohne DOM-Bezug.
// Ergebnis: Linienzüge (flach: [x0,y0,x1,y1,…]), Texte, Fangpunkte, Einheit und eine Liste
// der nicht unterstützten Elementtypen. Die y-Achse wird gespiegelt (Bildschirmkoordinaten).

const INSUNITS_MM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 7: 1e6, 10: 914.4, 13: 0.001, 14: 100, 15: 1e4, 16: 1e5 };
const SILENT = new Set(['ATTRIB', 'SEQEND', 'VIEWPORT', 'ENDBLK', 'VERTEX']);
const MAX_DEPTH = 8;
const MAX_INSTANCES = 20000;

// Affine 2D-Matrix [a,b,c,d,e,f]: x' = a·x + c·y + e, y' = b·x + d·y + f
const IDENT = [1, 0, 0, 1, 0, 0];
const FLIP_Y = [1, 0, 0, -1, 0, 0];
const MIRROR_X = [-1, 0, 0, 1, 0, 0];
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const translate = (x, y) => [1, 0, 0, 1, x, y];
const rotate = deg => { const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [c, s, -s, c, 0, 0]; };
const scale = (x, y) => [x, 0, 0, y, 0, 0];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function readPairs(text) {
  if (text.startsWith('AutoCAD Binary DXF')) throw new Error('Binäre DXF-Dateien werden nicht unterstützt. Bitte als ASCII-DXF speichern.');
  const lines = text.split(/\r\n|\r|\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i], 10);
    if (Number.isNaN(code)) continue;
    pairs.push([code, lines[i + 1].trim()]);
  }
  return pairs;
}

const val = (e, code, fallback = 0) => {
  const hit = e.pairs.find(p => p[0] === code);
  if (!hit) return fallback;
  const n = Number(hit[1]);
  return Number.isFinite(n) ? n : fallback;
};
const str = (e, code, fallback = '') => e.pairs.find(p => p[0] === code)?.[1] ?? fallback;
const all = (e, code) => e.pairs.filter(p => p[0] === code).map(p => Number(p[1]));

/** Liest Entitäten ab Position i bis zum Abschnitts-/Blockende. */
function readEntities(pairs, i, endMarkers) {
  const list = [];
  let cur = null;
  for (; i < pairs.length; i++) {
    const [code, value] = pairs[i];
    if (code === 0) {
      if (endMarkers.includes(value)) break;
      if (value === 'VERTEX' && cur?.type === 'POLYLINE') {
        cur.verts.push({ pairs: [] });
        continue;
      }
      if (value === 'SEQEND') { cur = null; continue; }
      cur = { type: value, pairs: [], verts: [] };
      list.push(cur);
      continue;
    }
    if (!cur) continue;
    const vert = cur.type === 'POLYLINE' && cur.verts.length ? cur.verts.at(-1) : null;
    (vert ?? cur).pairs.push([code, value]);
  }
  return { list, next: i };
}

function parse(pairs) {
  const header = {}, layers = new Map(), blocks = new Map();
  let entities = [];
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i][0] !== 0 || pairs[i][1] !== 'SECTION' || pairs[i + 1]?.[0] !== 2) continue;
    const name = pairs[i + 1][1];
    const start = i + 2;
    if (name === 'HEADER') {
      for (let j = start; j < pairs.length && !(pairs[j][0] === 0 && pairs[j][1] === 'ENDSEC'); j++) {
        if (pairs[j][0] === 9) {
          const key = pairs[j][1];
          const next = pairs[j + 1];
          if (next) header[key] = next[1];
        }
      }
    } else if (name === 'TABLES') {
      const { list } = readEntities(pairs, start, ['ENDSEC']);
      for (const e of list) {
        if (e.type !== 'LAYER') continue;
        const flags = val(e, 70), color = val(e, 62, 7);
        layers.set(str(e, 2), { hidden: (flags & 1) !== 0 || color < 0 });
      }
    } else if (name === 'BLOCKS') {
      let j = start;
      while (j < pairs.length && !(pairs[j][0] === 0 && pairs[j][1] === 'ENDSEC')) {
        if (pairs[j][0] === 0 && pairs[j][1] === 'BLOCK') {
          const { list, next } = readEntities(pairs, j, ['ENDBLK', 'ENDSEC']);
          const head = list.shift();
          if (head) blocks.set(str(head, 2), { base: [val(head, 10), val(head, 20)], entities: list });
          j = next;
        }
        j++;
      }
    } else if (name === 'ENTITIES') {
      entities = readEntities(pairs, start, ['ENDSEC']).list;
    }
  }
  return { header, layers, blocks, entities };
}

function arcPoints(cx, cy, r, a0, sweep, rx = r, ry = r) {
  const n = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 36)));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (sweep * i) / n;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

/** Punkte [x,y,bulge] eines Linienzugs in Punktliste mit tesselierten Bögen. */
export function expandBulges(verts, closed) {
  const out = [];
  const n = verts.length;
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = verts[i], b = verts[(i + 1) % n];
    out.push([a[0], a[1]]);
    const bulge = a[2] || 0;
    if (!bulge) continue;
    const theta = 4 * Math.atan(bulge);
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (!len) continue;
    const h = len / 2 / Math.tan(theta / 2);
    const cx = (a[0] + b[0]) / 2 - (dy / len) * h, cy = (a[1] + b[1]) / 2 + (dx / len) * h;
    const r = Math.hypot(a[0] - cx, a[1] - cy);
    const pts = arcPoints(cx, cy, r, Math.atan2(a[1] - cy, a[0] - cx), theta);
    for (let k = 1; k < pts.length - 1; k++) out.push(pts[k]);
  }
  out.push([verts[closed ? 0 : n - 1][0], verts[closed ? 0 : n - 1][1]]);
  if (closed) out.pop();
  return out;
}

/** Nicht-rationales/rationales B-Spline per de Boor. */
export function splinePoints(degree, knots, ctrl, weights) {
  const n = ctrl.length;
  if (n < 2 || knots.length < n + degree + 1) return ctrl;
  const lo = knots[degree], hi = knots[n];
  const samples = Math.max(24, n * 12);
  const out = [];
  for (let s = 0; s <= samples; s++) {
    const t = s === samples ? hi : lo + ((hi - lo) * s) / samples;
    let k = degree;
    while (k < n - 1 && t >= knots[k + 1]) k++;
    const d = [];
    for (let j = 0; j <= degree; j++) {
      const idx = k - degree + j, w = weights?.[idx] ?? 1;
      d.push([ctrl[idx][0] * w, ctrl[idx][1] * w, w]);
    }
    for (let r = 1; r <= degree; r++) {
      for (let j = degree; j >= r; j--) {
        const i = k - degree + j;
        const den = knots[i + degree - r + 1] - knots[i];
        const a = den ? (t - knots[i]) / den : 0;
        d[j] = [(1 - a) * d[j - 1][0] + a * d[j][0], (1 - a) * d[j - 1][1] + a * d[j][1], (1 - a) * d[j - 1][2] + a * d[j][2]];
      }
    }
    const p = d[degree];
    out.push([p[0] / p[2], p[1] / p[2]]);
  }
  return out;
}

function cleanText(s) {
  return s
    .replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[cC]/g, 'Ø').replace(/%%[uUoO]/g, '')
    .replace(/\\P/g, ' ').replace(/\\~/g, ' ')
    .replace(/\\[fFcCHhQqWwTtAa][^;]*;/g, '').replace(/\\[LlOoKk]/g, '')
    .replace(/\\([\\{}])/g, '$1').replace(/[{}]/g, '').trim();
}

export function parseDxf(text) {
  const { header, layers, blocks, entities } = parse(readPairs(text));
  const paths = [], texts = [], snap = [];
  const unsupported = {};
  let paperSpace = 0, hiddenByLayer = 0, instances = 0;

  const addPath = (m, pts, closed, snapAll = false) => {
    if (pts.length < 2) return;
    const flat = [];
    for (const [x, y] of pts) { const p = apply(m, x, y); flat.push(p[0], p[1]); }
    paths.push({ pts: flat, closed });
    if (snapAll) for (let i = 0; i < flat.length; i += 2) snap.push({ x: flat[i], y: flat[i + 1] });
    else {
      snap.push({ x: flat[0], y: flat[1] });
      snap.push({ x: flat[flat.length - 2], y: flat[flat.length - 1] });
    }
  };

  function emit(e, m, depth, parentLayer) {
    let layer = str(e, 8, '0');
    if (layer === '0' && parentLayer) layer = parentLayer;
    if (layers.get(layer)?.hidden) { hiddenByLayer++; return; }
    const ext = val(e, 230, 1) < 0;
    const me = ext ? mul(m, MIRROR_X) : m;
    switch (e.type) {
      case 'LINE':
        addPath(m, [[val(e, 10), val(e, 20)], [val(e, 11), val(e, 21)]], false);
        break;
      case 'LWPOLYLINE': {
        const verts = [];
        for (const [code, v] of e.pairs) {
          if (code === 10) verts.push([Number(v), 0, 0]);
          else if (code === 20 && verts.length) verts.at(-1)[1] = Number(v);
          else if (code === 42 && verts.length) verts.at(-1)[2] = Number(v);
        }
        const closed = (val(e, 70) & 1) !== 0;
        if (verts.length > 1) addPath(me, expandBulges(verts, closed), closed, true);
        break;
      }
      case 'POLYLINE': {
        if (val(e, 70) & (16 | 64)) { unsupported.POLYLINE_MESH = (unsupported.POLYLINE_MESH || 0) + 1; break; }
        const verts = e.verts.filter(v => !((val(v, 70)) & 16)).map(v => [val(v, 10), val(v, 20), val(v, 42)]);
        const closed = (val(e, 70) & 1) !== 0;
        if (verts.length > 1) addPath(me, expandBulges(verts, closed), closed, true);
        break;
      }
      case 'CIRCLE': {
        const [cx, cy, r] = [val(e, 10), val(e, 20), val(e, 40)];
        if (r > 0) { addPath(me, arcPoints(cx, cy, r, 0, 2 * Math.PI * 0.99999), true); const c = apply(me, cx, cy); snap.push({ x: c[0], y: c[1] }); }
        break;
      }
      case 'ARC': {
        const [cx, cy, r] = [val(e, 10), val(e, 20), val(e, 40)];
        const a0 = (val(e, 50) * Math.PI) / 180;
        let sweep = (((val(e, 51) - val(e, 50)) % 360) + 360) % 360;
        if (sweep === 0) sweep = 360;
        if (r > 0) addPath(me, arcPoints(cx, cy, r, a0, (sweep * Math.PI) / 180), false);
        break;
      }
      case 'ELLIPSE': {
        const [cx, cy, mx, my, ratio] = [val(e, 10), val(e, 20), val(e, 11), val(e, 21), val(e, 40, 1)];
        const t0 = val(e, 41), t1 = val(e, 42, 2 * Math.PI);
        let sweep = t1 - t0;
        if (sweep <= 0) sweep += 2 * Math.PI;
        const n = Math.max(8, Math.ceil(sweep / (Math.PI / 36)));
        const pts = [];
        for (let i = 0; i <= n; i++) {
          const t = t0 + (sweep * i) / n;
          pts.push([cx + Math.cos(t) * mx - Math.sin(t) * my * ratio, cy + Math.cos(t) * my + Math.sin(t) * mx * ratio]);
        }
        addPath(m, pts, false);
        break;
      }
      case 'SPLINE': {
        const xs = all(e, 10), ys = all(e, 20), fx = all(e, 11), fy = all(e, 21);
        let pts;
        if (xs.length > 1 && all(e, 40).length) {
          const w = all(e, 41);
          pts = splinePoints(val(e, 71, 3), all(e, 40), xs.map((x, i) => [x, ys[i]]), w.length === xs.length ? w : null);
        } else pts = fx.map((x, i) => [x, fy[i]]);
        addPath(m, pts, false);
        break;
      }
      case 'TEXT':
      case 'MTEXT': {
        const mtext = e.type === 'MTEXT';
        const content = mtext ? e.pairs.filter(p => p[0] === 3).map(p => p[1]).join('') + str(e, 1) : str(e, 1);
        const t = cleanText(content);
        if (!t) break;
        const aligned = !mtext && (val(e, 72) || val(e, 73)) && e.pairs.some(p => p[0] === 11);
        const [x, y] = aligned ? [val(e, 11), val(e, 21)] : [val(e, 10), val(e, 20)];
        const rot = mtext && e.pairs.some(p => p[0] === 11)
          ? (Math.atan2(val(e, 21), val(e, 11)) * 180) / Math.PI : val(e, 50);
        const mm = mul(me, rotate(rot));
        const p = apply(me, x, y);
        const h = (val(e, 40, 2.5) || 2.5) * Math.sqrt(Math.abs(mm[0] * mm[3] - mm[1] * mm[2]));
        texts.push({ x: p[0], y: p[1], h, angle: Math.atan2(mm[1], mm[0]), text: t });
        break;
      }
      case 'INSERT':
      case 'DIMENSION': {
        const name = str(e, 2);
        const block = blocks.get(name);
        if (!block) { if (e.type === 'INSERT') unsupported['INSERT (Block fehlt)'] = (unsupported['INSERT (Block fehlt)'] || 0) + 1; break; }
        if (depth >= MAX_DEPTH) { unsupported['INSERT (zu tief verschachtelt)'] = (unsupported['INSERT (zu tief verschachtelt)'] || 0) + 1; break; }
        const isDim = e.type === 'DIMENSION';
        const cols = isDim ? 1 : Math.max(1, val(e, 70, 1)), rows = isDim ? 1 : Math.max(1, val(e, 71, 1));
        const dc = val(e, 44), dr = val(e, 45);
        const base = [val(e, 10), val(e, 20)];
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (++instances > MAX_INSTANCES) return;
            let t = isDim ? m : mul(me, translate(base[0], base[1]));
            if (!isDim) {
              t = mul(t, rotate(val(e, 50)));
              t = mul(t, translate(c * dc, r * dr));
              t = mul(t, scale(val(e, 41, 1), val(e, 42, 1)));
              t = mul(t, translate(-block.base[0], -block.base[1]));
            }
            for (const child of block.entities) emit(child, t, depth + 1, layer);
          }
        }
        break;
      }
      default:
        if (!SILENT.has(e.type)) unsupported[e.type] = (unsupported[e.type] || 0) + 1;
    }
  }

  for (const e of entities) {
    if (val(e, 67) === 1) { paperSpace++; continue; }
    emit(e, FLIP_Y, 0, '');
  }
  if (!paths.length && !texts.length) throw new Error('Keine darstellbare Geometrie im Modellbereich gefunden.');

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x, y) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
  for (const p of paths) for (let i = 0; i < p.pts.length; i += 2) grow(p.pts[i], p.pts[i + 1]);
  for (const t of texts) grow(t.x, t.y);
  // pad legt den Koordinatenursprung fest und bleibt unverändert, damit gespeicherte Messungen passen.
  // Der sichtbare Rahmen (x, y, width, height) richtet sich dagegen nur nach der Plangröße.
  const pad = Math.max(15, (maxX - minX + maxY - minY) * 0.02);
  const margin = (maxX - minX + maxY - minY) * 0.02 || 1;
  const dx = pad - minX, dy = pad - minY;
  for (const p of paths) for (let i = 0; i < p.pts.length; i += 2) { p.pts[i] += dx; p.pts[i + 1] += dy; }
  for (const t of texts) { t.x += dx; t.y += dy; }
  for (const s of snap) { s.x += dx; s.y += dy; }

  const unitMm = INSUNITS_MM[Number(header.$INSUNITS ?? header['$INSUNITS'] ?? 0)] ?? null;
  return {
    paths, texts, snap,
    x: pad - margin, y: pad - margin,
    width: maxX - minX + margin * 2, height: maxY - minY + margin * 2,
    unitMm,
    unsupported, unsupportedCount: Object.values(unsupported).reduce((a, b) => a + b, 0),
    paperSpace, hiddenByLayer,
  };
}
