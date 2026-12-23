// Procedural airliner geometry. Local frame: x forward, y up, z right (starboard).
// Origin: ground contact point below the main gear (gear down, level attitude).
import { Geo, earcut } from '../geom.js';
import { m4, v3 } from '../math.js';

import { TYPES } from './types.js';
export { TYPES };

// part ids for shader
export const PART = { generic: 0, fuselage: 1, wing: 2, fin: 3, nacelle: 4, fan: 5, tire: 6, gear: 7, hstab: 8, exhaust: 10, lip: 11, pylon: 12, flap: 13, hub: 14 };
const E = (part, rough = 0.3, metal = 0) => [rough, metal, part, 0];

export function fuselageSection(T, xn) { // xn: distance from nose. returns {yt, yb, y0, w} relative to centerline
  const { L, R, Ln, Lt } = T; const top = (T.top || 1.03) * R;
  let yt = top, yb = -R, w = R;
  if (xn < Ln) {
    const s = 1 - xn / Ln; // 1 at tip
    const yTip = -(T.noseTip ?? 0.2) * R;
    const q = Math.max(0, 1 - s * s);
    const nz = T.nose || { pt: 0.85, pb: 0.85, pw: 0.67 }; // exponents: higher = pointier (Boeing), lower = rounder (Airbus)
    // upper profile: either a smooth power curve, or (for noses with a distinct windshield "knee") a monotone spline
    // through control points: gently rising radome, steeper windshield facet, then the crown.
    yt = yTip + (top - yTip) * (T.noseTop ? noseSpline(T.noseTop, xn / Ln) : Math.pow(q, nz.pt));
    yb = yTip - (R + yTip) * Math.pow(q, nz.pb);
    w = R * Math.pow(q, nz.pw);
  } else if (xn > L - Lt) {
    const s = (xn - (L - Lt)) / Lt;
    const endY = T.pointyTail ? 0.45 : 0.6;
    yt = top * (1 - (1 - endY - 0.05) * Math.pow(s, 2.0));
    yb = -R + R * (1 + endY) * Math.pow(s, 1.25);
    w = R * (1 - 0.95 * Math.pow(s, T.pointyTail ? 1.3 : 1.5));
  }
  const y0 = (yt + yb) / 2 * (xn < Ln || xn > L - Lt ? 1 : 0) + (xn >= Ln && xn <= L - Lt ? (top - R) / 2 : 0);
  if (T.hump) { // 747 upper deck
    const H = T.hump; const ramp = smooth01((xn - 1.2) / 6.8) * (1 - smooth01((xn - (H.x1 - 11)) / 11));
    yt += H.h * ramp;
  }
  return { yt, yb, w, y0 };
}
const smooth01 = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
// monotone cubic (Fritsch-Carlson) through [[u, f]...]; square-root start gives the rounded (vertical-tangent) nose tip
function noseSpline(P, u) {
  u = Math.max(0, Math.min(1, u));
  if (u < P[1][0]) return P[1][1] * Math.sqrt(u / P[1][0]);
  const n = P.length; if (!P._m) {
    const d = []; for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
    const m = [d[0]]; for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])); m.push(0);
    m[1] = Math.min(m[1], 3 * d[1]); P._m = m;
  }
  const m = P._m; let i = 1; while (i < n - 2 && u > P[i + 1][0]) i++;
  const h = P[i + 1][0] - P[i][0], t = (u - P[i][0]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * P[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * P[i + 1][1] + (t3 - t2) * h * m[i + 1];
}

function airfoil(n, tc) { // closed loop from TE along upper to LE to lower back to TE: returns [[xi, y]]
  const pts = [];
  const th = (x) => 5 * tc * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x);
  const camber = (x) => 0.02 * Math.sin(Math.PI * Math.pow(x, 0.8)) * tc * 3;
  for (let i = 0; i <= n; i++) { const x = 0.5 * (1 + Math.cos(Math.PI * i / n)); pts.push([x, camber(x) + th(x)]); } // TE->LE upper
  for (let i = 1; i < n; i++) { const x = 0.5 * (1 - Math.cos(Math.PI * i / n)); pts.push([x, camber(x) - th(x) * 0.85]); } // LE->TE lower
  return pts;
}

// Loft a lifting surface through stations: {x (LE), y, z, c, tc, twist}; axis: 'z' spanwise (wing) or 'y' (fin)
function loftSurface(g, stations, n, col, ext, opts = {}) {
  const loops = stations.map(st => airfoil(n, st.tc).map(([xi, yy]) => {
    const cx = st.x + xi * st.c; const cy = yy * Math.abs(st.c);
    if (opts.vertical) return [cx, st.y, st.z + cy]; // fin: thickness along z
    // twist about quarter chord
    const tw = (st.twist || 0) * Math.PI / 180; const dx = cx - (st.x + 0.25 * st.c);
    return [st.x + 0.25 * st.c + dx * Math.cos(tw) + cy * Math.sin(tw), st.y + cy * Math.cos(tw) - dx * Math.sin(tw), st.z];
  }));
  const m = loops[0].length; const base = g.nv;
  // normals via neighbors
  for (let j = 0; j < loops.length; j++) {
    for (let i = 0; i < m; i++) {
      const p = loops[j][i]; const pa = loops[j][(i + m - 1) % m], pb = loops[j][(i + 1) % m];
      const q = loops[Math.min(loops.length - 1, j + 1)][i], r = loops[Math.max(0, j - 1)][i];
      let n1 = v3.norm(v3.cross(v3.sub(pb, pa), v3.sub(q, r)));
      if (opts.flip) n1 = v3.mul(n1, -1);
      g.vert(p, n1, col, ext, [j / (loops.length - 1), i / m]);
    }
  }
  for (let j = 0; j < loops.length - 1; j++) for (let i = 0; i < m; i++) {
    const a = base + j * m + i, b = base + j * m + (i + 1) % m, c = a + m, d = b + m;
    if (opts.flip) g.idx.push(a, b, c, b, d, c); else g.idx.push(a, c, b, b, c, d);
  }
  // end caps
  for (const j of [0, loops.length - 1]) {
    if (opts.noCap && opts.noCap.includes(j)) continue;
    const ctr = loops[j].reduce((s, p) => v3.add(s, p), [0, 0, 0]).map(v => v / m);
    const nn = v3.norm(v3.sub(ctr, loops[j === 0 ? 1 : loops.length - 2].reduce((s, p) => v3.add(s, p), [0, 0, 0]).map(v => v / m)));
    const c0 = g.vert(ctr, nn, col, ext); const b0 = g.nv;
    loops[j].forEach(p => g.vert(p, nn, col, ext));
    for (let i = 0; i < m; i++) { const i1 = b0 + i, i2 = b0 + (i + 1) % m; if ((j === 0) !== !!opts.flip) g.idx.push(c0, i1, i2); else g.idx.push(c0, i2, i1); }
  }
}

export function buildAircraft(typeName, lod = 1) {
  const T = TYPES[typeName]; const { L, R, Hc, xMain } = T;
  const X = (xn) => xMain - xn; // nose-based distance -> local x
  const parts = {};
  const body = new Geo();
  const white = [0.9, 0.9, 0.9, 1];
  const hi = lod > 0.5;
  // ---------- fuselage (two half-ellipses per section) ----------
  const nAround = hi ? 56 : 18, nAlong = hi ? 110 : 30;
  const W = T.wing;
  {
    const base = body.nv; const xs = [];
    for (let i = 0; i <= nAlong; i++) { const u = i / nAlong;
      let xn; if (u < 0.22) xn = T.Ln * 1.5 * Math.pow(u / 0.22, 1.6); else if (u > 0.78) xn = L - T.Lt * 1.15 * Math.pow((1 - u) / 0.22, 1.1); else xn = T.Ln * 1.5 + (L - T.Lt * 1.15 - T.Ln * 1.5) * (u - 0.22) / 0.56; xs.push(Math.min(L, Math.max(0, xn))); }
    xs[0] = 0.0001;
    const bx0 = W.rootLE - 3, bx1 = W.rootLE + W.rootC + 4;
    for (const xn of xs) {
      const S = fuselageSection(T, xn);
      let bump = 0; if (xn > bx0 && xn < bx1) { const t = (xn - bx0) / (bx1 - bx0); bump = Math.sin(Math.PI * t) ** 0.7; }
      const ring = [];
      for (let k = 0; k <= nAround; k++) {
        const th = k / nAround * Math.PI * 2; const c = Math.cos(th), s = Math.sin(th);
        let y = c >= 0 ? S.y0 + (S.yt - S.y0) * c : S.y0 + (S.y0 - S.yb) * c; let z = S.w * s;
        if (c < 0) { y -= bump * 0.15 * R * (-c) ** 1.5; z *= 1 + bump * 0.11 * (-c); }
        ring.push([y, z, c, s]);
      }
      // arc length from the top centreline (both sides), used to place flight-deck windows on the surface
      const arc = new Array(nAround + 1).fill(0);
      for (let k = 1; k <= nAround / 2; k++) arc[k] = arc[k - 1] + Math.hypot(ring[k][0] - ring[k - 1][0], ring[k][1] - ring[k - 1][1]);
      for (let k = nAround - 1; k > nAround / 2; k--) arc[k] = arc[k + 1] + Math.hypot(ring[k][0] - ring[k + 1][0], ring[k][1] - ring[k + 1][1]);
      for (let k = 0; k <= nAround; k++) {
        const [y, z, c, s] = ring[k]; const dTop = S.yt - y;
        const e = E(PART.fuselage, 0.28, 0); e[3] = arc[k];
        body.vert([X(xn), Hc + y, z], [0, c, s], [0.9, 0.9, 0.9, dTop], e, [xn, y]);
      }
    }
    const cols = nAround + 1;
    for (let i = 0; i < xs.length; i++) for (let k = 0; k <= nAround; k++) {
      const idx = base + i * cols + k; const P = (ii, kk) => { const id = base + Math.min(xs.length - 1, Math.max(0, ii)) * cols + ((kk + nAround) % nAround); return [body.pos[id * 3], body.pos[id * 3 + 1], body.pos[id * 3 + 2]]; };
      const du = v3.sub(P(i + 1, k), P(i - 1, k)), dv = v3.sub(P(i, k + 1), P(i, k - 1));
      let n = v3.norm(v3.cross(dv, du)); if (i === 0) n = [1, 0, 0];
      body.nrm[idx * 3] = n[0]; body.nrm[idx * 3 + 1] = n[1]; body.nrm[idx * 3 + 2] = n[2];
    }
    for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < nAround; k++) { const a = base + i * cols + k, b = a + 1, c = a + cols, d = c + 1; body.idx.push(a, b, c, b, d, c); }
  }
  // ---------- wings ----------
  const nAf = hi ? 22 : 8;
  const tanS = Math.tan(W.sweep * Math.PI / 180), tanD = Math.tan(W.dihedral * Math.PI / 180);
  const z0 = R * 0.88, semi = W.span / 2 - (W.tip === 'raked' ? W.tipH * 0.9 : 0) - (['sharklet', 'blended', 'split', 'curved', 'small'].includes(W.tip) ? 0.35 : 0);
  const wingY = (z) => Hc - W.y * R + (z - z0) * tanD + W.flex * Math.pow(Math.max(0, z - z0) / (semi - z0), 2);
  const leX = (z) => X(W.rootLE) - (z - z0) * tanS;
  const chordAt = (z) => z < W.kinkZ ? W.rootC + (W.kinkC - W.rootC) * (z - z0) / (W.kinkZ - z0) : W.kinkC + (W.tipC - W.kinkC) * (z - W.kinkZ) / (semi - W.kinkZ);
  const tcAt = (z) => W.tcRoot + (W.tcTip - W.tcRoot) * Math.min(1, Math.max(0, (z - z0) / (semi - z0)));
  const stAt = (z) => { const c = chordAt(z); const tw = -2.5 * (z - z0) / (semi - z0); return { x: leX(z), y: wingY(z), cFull: c, twist: -tw }; };
  const flapZ0 = z0 + 0.4, flapZ1 = z0 + (semi - z0) * 0.72, flapFrac = 0.74;
  const wcol = [0.78, 0.79, 0.8, 1], wext = E(PART.wing, 0.42, 0.35);
  const buildWing = (sg) => {
    const g = new Geo();
    const zs = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
    const inner = zs(z0 - 0.3, flapZ1, hi ? 8 : 3).map(z => { const s = stAt(z); return { x: s.x, y: s.y, z: z * sg, c: -s.cFull * flapFrac, tc: tcAt(z) / flapFrac * 0.9, twist: s.twist }; });
    const outer = zs(flapZ1, semi, hi ? 8 : 3).map(z => { const s = stAt(z); return { x: s.x, y: s.y, z: z * sg, c: -s.cFull, tc: tcAt(z), twist: s.twist }; });
    loftSurface(g, inner, nAf, wcol, wext, { flip: sg < 0 });
    loftSurface(g, outer, nAf, wcol, wext, { flip: sg < 0 });
    const tip = stAt(semi); const tc = tcAt(semi);
    const tipLoft = (fn, n = 5, tcx = 0.1) => { const ws = []; for (let i = 0; i <= n; i++) { const t = i / n; const q = fn(t); ws.push({ x: q.x, y: q.y, z: q.z * sg, c: -q.c, tc: tcx }); } loftSurface(g, ws, nAf, wcol, wext, { flip: sg < 0 }); };
    const h = W.tipH || 0;
    if (W.tip === 'sharklet') tipLoft(t => { const a = Math.min(1, t * 1.6); return { x: tip.x - t * t * 1.2 - 0.25 * tip.cFull * a, y: tip.y + h * Math.pow(t, 0.9) + 0.25 * a, z: semi + 0.55 * Math.sin(a * 1.57), c: tip.cFull * (1 - 0.6 * t) }; }, 6, 0.09);
    else if (W.tip === 'blended') tipLoft(t => { const a = Math.min(1, t * 1.3); return { x: tip.x - t * 1.5 - 0.2 * tip.cFull * a, y: tip.y + h * Math.pow(t, 1.3), z: semi + 0.8 * Math.sin(a * 1.57), c: tip.cFull * (1 - 0.62 * t) }; }, 7, 0.09);
    else if (W.tip === 'split') { tipLoft(t => ({ x: tip.x - t * 1.3 - 0.2 * tip.cFull, y: tip.y + h * Math.pow(t, 1.1), z: semi + 0.5 * Math.min(1, t * 2), c: tip.cFull * (1 - 0.6 * t) }), 6, 0.09); tipLoft(t => ({ x: tip.x - 0.25 * tip.cFull - t * 0.9, y: tip.y - 0.9 * t, z: semi + 0.35 * t, c: tip.cFull * 0.7 * (1 - 0.6 * t) }), 3, 0.09); }
    else if (W.tip === 'raked') tipLoft(t => ({ x: tip.x - t * h * 1.05, y: tip.y + t * t * 0.3, z: semi + t * h * 0.9, c: tip.cFull * (1 - 0.82 * t) }), 5, tc);
    else if (W.tip === 'curved') tipLoft(t => { const a = t * 1.45; return { x: tip.x - t * 1.8, y: tip.y + h * (1 - Math.cos(a)), z: semi + h * 0.95 * Math.sin(a), c: tip.cFull * (1 - 0.65 * t) }; }, 8, tc);
    else if (W.tip === 'small') tipLoft(t => ({ x: tip.x - t * 0.9 - 0.15 * tip.cFull, y: tip.y + h * t, z: semi + 0.3 * Math.min(1, t * 2), c: tip.cFull * (1 - 0.55 * t) }), 4, 0.09);
    else if (W.tip === 'fence') { tipLoft(t => ({ x: tip.x + 0.2 - t * 0.9, y: tip.y + h * 0.62 * t, z: semi + 0.05, c: tip.cFull * (1 - 0.35 * t) }), 3, 0.06); tipLoft(t => ({ x: tip.x + 0.2 - t * 0.5, y: tip.y - h * 0.38 * t, z: semi + 0.05, c: tip.cFull * 0.8 * (1 - 0.3 * t) }), 3, 0.06); }
    return g;
  };
  const buildFlap = (sg, zA, zB) => {
    const g = new Geo(); const col = [0.72, 0.73, 0.75, 1]; const ext = E(PART.flap, 0.45, 0.3);
    const zs = Array.from({ length: 4 }, (_, i) => zA + (zB - zA) * i / 3);
    const sts = zs.map(z => { const s = stAt(z); return { x: s.x - s.cFull * flapFrac, y: s.y - 0.01 * s.cFull, z: z * sg, c: -s.cFull * (1 - flapFrac) * 1.05, tc: 0.35 * tcAt(z) / (1 - flapFrac) * 0.5 }; });
    loftSurface(g, sts, 8, col, ext, { flip: sg < 0 });
    const sm = stAt((zA + zB) / 2);
    return { g, hinge: [sm.x - sm.cFull * flapFrac, sm.y, (zA + zB) / 2 * sg], chord: sm.cFull * (1 - flapFrac) };
  };
  const buildSpoiler = (sg, zA, zB) => {
    const g = new Geo(); const col = [0.7, 0.71, 0.73, 1]; const ext = E(PART.flap, 0.45, 0.3);
    const sA = { ...stAt(zA), z: zA }, sB = { ...stAt(zB), z: zB };
    const f0 = 0.52, f1 = flapFrac - 0.01;
    const top = (s, f) => { const xi = f; const tcz = tcAt(s.z); const yy = 5 * tcz * (0.2969 * Math.sqrt(xi) - 0.126 * xi - 0.3516 * xi * xi + 0.2843 * xi ** 3 - 0.1036 * xi ** 4) * s.cFull + 0.02 * Math.sin(Math.PI * Math.pow(xi, 0.8)) * tcz * 3 * s.cFull; return [s.x - f * s.cFull, s.y + yy + 0.035, s.z * sg]; };
    const p0 = top(sA, f0), p1 = top(sA, f1), p2 = top(sB, f1), p3 = top(sB, f0);
    if (sg > 0) g.quad(p0, p3, p2, p1, col, ext); else g.quad(p0, p1, p2, p3, col, ext);
    return { g, hinge: p0, hinge2: p3 };
  };
  body.merge(buildWing(1)); body.merge(buildWing(-1));
  parts.flaps = []; parts.spoilers = [];
  for (const sg of [1, -1]) {
    parts.flaps.push({ ...buildFlap(sg, flapZ0, W.kinkZ), side: sg, kind: 'inboard' });
    parts.flaps.push({ ...buildFlap(sg, W.kinkZ + 0.3, flapZ1), side: sg, kind: 'outboard' });
    const n = hi ? 4 : 2; for (let i = 0; i < n; i++) { const zA = W.kinkZ * 0.6 + (flapZ1 - W.kinkZ * 0.6) * i / n, zB = W.kinkZ * 0.6 + (flapZ1 - W.kinkZ * 0.6) * (i + 1) / n - 0.1; parts.spoilers.push({ ...buildSpoiler(sg, zA, zB), side: sg }); }
  }
  // ---------- vertical fin (+ dorsal) ----------
  const F = T.fin; const tSf = Math.tan(F.sweep * Math.PI / 180);
  const finRootY = Hc + fuselageSection(T, F.x + F.rootC * 0.5).yt - 0.3;
  {
    const sts = [0, 0.33, 0.66, 1].map(f => { const h = F.h * f; const c = F.rootC + (F.tipC - F.rootC) * f; return { x: X(F.x) - h * tSf, y: finRootY + h, c: -c, tc: 0.11 }; });
    const loops = sts.map(s => airfoil(nAf, s.tc).map(([xi, yy]) => [s.x + xi * s.c, s.y, yy * Math.abs(s.c) * 0.9]));
    const m = loops[0].length; const base = body.nv;
    for (let j = 0; j < loops.length; j++) for (let i = 0; i < m; i++) {
      const p = loops[j][i]; const pa = loops[j][(i + m - 1) % m], pb = loops[j][(i + 1) % m];
      body.vert(p, v3.norm(v3.cross([0, 1, 0], v3.sub(pb, pa))), white, E(PART.fin, 0.28, 0), [j / 3, (p[1] - finRootY) / F.h]);
    }
    for (let j = 0; j < loops.length - 1; j++) for (let i = 0; i < m; i++) { const a = base + j * m + i, b = base + j * m + (i + 1) % m, c = a + m, d = b + m; body.idx.push(a, b, c, b, d, c); }
    const topC = loops[3].reduce((s, p) => v3.add(s, p), [0, 0, 0]).map(v => v / m); const c0 = body.vert(topC, [0, 1, 0], white, E(PART.fin, 0.28, 0), [1, 1]); const b0 = body.nv;
    loops[3].forEach(p => body.vert(p, [0, 1, 0], white, E(PART.fin, 0.28, 0), [1, 1]));
    for (let i = 0; i < m; i++) body.idx.push(c0, b0 + (i + 1) % m, b0 + i);
    if (F.dorsal) { // small fillet ahead of the fin root
      const d = [0, 1].map(f => ({ x: X(F.x) + 3.2 * (1 - f) , y: finRootY + f * 1.1, c: -(3.2 + F.rootC * 0.25) * (1 - f) - F.rootC * 0.25 * f - 0.3, tc: 0.12 }));
      const dl = d.map(s => airfoil(8, s.tc).map(([xi, yy]) => [s.x + xi * s.c, s.y, yy * Math.abs(s.c) * 0.5]));
      const mm = dl[0].length; const bb = body.nv;
      for (let j = 0; j < 2; j++) for (let i = 0; i < mm; i++) { const p = dl[j][i]; const pa = dl[j][(i + mm - 1) % mm], pb = dl[j][(i + 1) % mm]; body.vert(p, v3.norm(v3.cross([0, 1, 0], v3.sub(pb, pa))), white, E(PART.fin, 0.28, 0), [0, 0]); }
      for (let i = 0; i < mm; i++) { const a = bb + i, b = bb + (i + 1) % mm, c = a + mm, dd = b + mm; body.idx.push(a, b, c, b, dd, c); }
    }
  }
  // ---------- horizontal stabilizer ----------
  {
    const H = T.hstab; const tS = Math.tan(H.sweep * Math.PI / 180), tD = Math.tan(H.dihedral * Math.PI / 180);
    const hz0 = H.tTail ? 0.2 : 0.35 * R;
    const hx = H.tTail ? X(F.x) - F.h * tSf - 0.3 : X(H.x);
    const hy = H.tTail ? finRootY + F.h - 0.1 : Hc + H.y * R + 0.3;
    for (const sg of [1, -1]) {
      const sts = [0, 0.5, 1].map(f => { const z = hz0 + (H.span / 2 - hz0) * f; const c = H.rootC + (H.tipC - H.rootC) * f; return { x: hx - (z - hz0) * tS, y: hy + (z - hz0) * tD, z: z * sg, c: -c, tc: 0.11 }; });
      loftSurface(body, sts, nAf, [0.85, 0.86, 0.87, 1], E(PART.hstab, 0.32, 0.1), { flip: sg < 0 });
    }
  }
  // ---------- engines ----------
  const nSeg = hi ? 40 : 14; const engines = [];
  const nacelle = (M, r, len, flat, chevron) => {
    const S = flat ? m4.mul(M, m4.scale(1, 1, 1)) : M;
    const prof = [[r * 0.84, 0], [r * 0.95, 0.05 * len], [r * 1.0, 0.18 * len], [r * 1.0, 0.45 * len], [r * 0.92, 0.72 * len], [r * 0.78, 0.9 * len], [r * 0.74, 0.93 * len]];
    body.lathe(prof.slice(0, 2), nSeg, [0.75, 0.76, 0.78, 1], E(PART.lip, 0.18, 1.0), S);
    body.lathe(prof.slice(1), nSeg, white, E(PART.nacelle, 0.3, 0), S);
    body.lathe([[r * 0.84, 0], [r * 0.82, 0.06 * len], [r * 0.8, 0.14 * len]], nSeg, [0.25, 0.26, 0.28, 1], E(PART.generic, 0.5, 0.6), S);
    body.lathe([[r * 0.8, 0.14 * len], [r * 0.25, 0.14 * len], [r * 0.22, 0.12 * len], [r * 0.12, 0.08 * len], [0.01, 0.06 * len]], nSeg, [0.12, 0.12, 0.13, 1], E(PART.fan, 0.35, 0.8), S);
    body.lathe([[r * 0.74, 0.93 * len], [r * 0.62, 1.05 * len], [r * 0.5, 1.12 * len]], nSeg, [0.35, 0.33, 0.3, 1], E(chevron ? PART.exhaust : PART.exhaust, 0.5, 0.7), S);
    body.lathe([[r * 0.5, 1.12 * len], [r * 0.38, 1.16 * len], [r * 0.2, 1.25 * len], [0.02, 1.3 * len]], nSeg, [0.28, 0.26, 0.24, 1], E(PART.exhaust, 0.55, 0.6), S);
  };
  for (const eg of T.eng) for (const sg of [1, -1]) {
    const zE = eg.z * sg; const wingLEatE = leX(eg.z); const xFront = wingLEatE + eg.fwd; const yE = wingY(eg.z) - eg.y;
    let M = m4.mul(m4.translate(xFront, yE, zE), m4.rotZ(Math.PI / 2));
    if (eg.flat) M = m4.mul(m4.translate(xFront, yE, zE), m4.mul(m4.scale(1, eg.flat, 1), m4.mul(m4.translate(0, 0, 0), m4.rotZ(Math.PI / 2))));
    nacelle(M, eg.r, eg.len, eg.flat, eg.chevron);
    // pylon
    const r = eg.r, len = eg.len; const pw = r * 0.2;
    const px0 = xFront - 0.25 * len, px1 = xFront - 1.05 * len; const yTop = wingY(eg.z) - 0.1, yBot = yE + r * 0.85 * (eg.flat || 1);
    const pts = [[px0, yBot], [px1, yBot + r * 0.1], [px1 + 0.3, yTop], [wingLEatE + 0.4, yTop + 0.15], [px0 + 0.8, yBot + (yTop - yBot) * 0.3]];
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; body.quad([a[0], a[1], zE - pw], [b[0], b[1], zE - pw], [b[0], b[1], zE + pw], [a[0], a[1], zE + pw], white, E(PART.pylon, 0.35, 0)); }
    body.quad([pts[0][0], pts[0][1], zE + pw], [pts[1][0], pts[1][1], zE + pw], [pts[2][0], pts[2][1], zE + pw], [pts[3][0], pts[3][1], zE + pw], white, E(PART.pylon, 0.35, 0));
    body.quad([pts[3][0], pts[3][1], zE - pw], [pts[2][0], pts[2][1], zE - pw], [pts[1][0], pts[1][1], zE - pw], [pts[0][0], pts[0][1], zE - pw], white, E(PART.pylon, 0.35, 0));
    engines.push({ front: [xFront, yE, zE], r, len });
  }
  if (T.rear) { // fuselage-mounted engines (CRJ)
    const e = T.rear;
    for (const sg of [1, -1]) {
      const xFront = X(e.x); const yE = Hc + e.y * R; const zE = sg * e.z;
      nacelle(m4.mul(m4.translate(xFront, yE, zE), m4.rotZ(Math.PI / 2)), e.r, e.len, false, false);
      // stub pylon to fuselage
      const px0 = xFront - e.len * 0.3, px1 = xFront - e.len * 0.8; const zin = sg * R * 0.6, zout = sg * (e.z - e.r * 0.8);
      const q = [[px0, yE - 0.18, zin], [px1, yE - 0.18, zin], [px1, yE - 0.18, zout], [px0, yE - 0.18, zout]];
      const q2 = q.map(p => [p[0], p[1] + 0.36, p[2]]);
      body.quad(q2[0], q2[1], q2[2], q2[3], white, E(PART.pylon, 0.35, 0)); body.quad(q[3], q[2], q[1], q[0], white, E(PART.pylon, 0.35, 0));
      body.quad(q[0], q2[0], q2[3], q[3], white, E(PART.pylon, 0.35, 0)); body.quad(q[2], q2[2], q2[1], q[1], white, E(PART.pylon, 0.35, 0));
      engines.push({ front: [xFront, yE, zE], r: e.r, len: e.len });
    }
  }
  // ---------- landing gear ----------
  const gearCol = [0.72, 0.73, 0.74, 1], tireCol = [0.06, 0.06, 0.065, 1], hubCol = [0.55, 0.56, 0.57, 1];
  const wheel = (g, cx, cy, cz, rw, ww) => {
    const M = m4.mul(m4.translate(cx, cy, cz + ww / 2), m4.rotX(Math.PI / 2));
    g.lathe([[rw * 0.55, 0], [rw * 0.93, -0.01], [rw, -ww * 0.2], [rw, -ww * 0.8], [rw * 0.93, -ww * 0.99], [rw * 0.55, -ww]], hi ? 24 : 10, tireCol, E(PART.tire, 0.85, 0), M);
    g.lathe([[rw * 0.55, -ww * 0.02], [rw * 0.3, -ww * 0.08], [0.01, -ww * 0.1]], 12, hubCol, E(PART.hub, 0.4, 0.8), M, false);
    g.lathe([[0.01, -ww * 0.9], [rw * 0.3, -ww * 0.92], [rw * 0.55, -ww * 0.98]], 12, hubCol, E(PART.hub, 0.4, 0.8), M, false);
  };
  const strut = (g, x, y0, y1, z, r) => g.cylinder(r, y1 - y0, 12, gearCol, E(PART.gear, 0.3, 0.9), m4.translate(x, y0, z));
  const rw = T.gear.r, ww = T.gear.w;
  parts.gear = [];
  if (GEAR_787[typeName]) parts.gear = gear787(GEAR_787[typeName], T, X, hi);
  else {
  for (const unit of T.gear.main) for (const sg of [1, -1]) {
    const g = new Geo(); const zg = sg * unit.z; const xg = X(unit.x);
    const isBody = unit.z < R * 0.9;
    let pivotY = isBody ? Hc - R * 0.75 : Math.min(wingY(unit.z) - 0.2, Hc - R * 0.2);
    // under an imported model: the strut reaches 0.15 m into the model's own skin above the gear (js/aircraft/fit.js
    // gearTop; the procedural wing height left gaps of 0.1-0.4 m under the A320 / A330 / MD-11 / 787 models)
    if (!isBody && T.fit && T.fit.gearTop != null && T.fit.gearTop + 0.15 > pivotY && T.fit.gearTop < Hc) pivotY = T.fit.gearTop + 0.15;
    const heavy = unit.wheels > 2;
    strut(g, xg, rw, pivotY, zg, heavy ? 0.26 : 0.14);
    if (unit.wheels === 2) { wheel(g, xg, rw, zg + 0.46, rw, ww); wheel(g, xg, rw, zg - 0.46, rw, ww); }
    else {
      const nAx = unit.wheels / 2; const sp = 1.45;
      g.box([xg - (nAx - 1) * sp / 2 - 0.3, rw - 0.12, zg - 0.12], [xg + (nAx - 1) * sp / 2 + 0.3, rw + 0.12, zg + 0.12], gearCol, E(PART.gear, 0.3, 0.9));
      for (let a = 0; a < nAx; a++) { const x = xg - (nAx - 1) * sp / 2 + a * sp; wheel(g, x, rw, zg + 0.68, rw, ww); wheel(g, x, rw, zg - 0.68, rw, ww); }
    }
    if (!isBody) g.box([xg - 0.9, rw + 0.9, zg + sg * 0.35], [xg + 0.9, pivotY - 0.2, zg + sg * 0.42], white, E(PART.generic, 0.3, 0));
    parts.gear.push(isBody ? { g, pivot: [xg, pivotY, zg], axis: [0, 0, 1], angle: -Math.PI / 2 * 0.95, kind: 'body' } : { g, pivot: [xg, pivotY, zg], axis: [1, 0, 0], angle: sg * Math.PI / 2 * 0.98, kind: 'main' });
  }
  {
    const g = new Geo(); const xg = X(T.gear.nose.x); const rn = T.gear.nose.r; const pivotY = Hc - R * 0.7;
    strut(g, xg, rn, pivotY, 0, rn > 0.45 ? 0.16 : 0.1);
    wheel(g, xg, rn, rn * 0.9, rn, rn * 0.7); wheel(g, xg, rn, -rn * 0.9, rn, rn * 0.7);
    parts.gear.push({ g, pivot: [xg, pivotY, 0], axis: [0, 0, 1], angle: Math.PI / 2 * 0.95, kind: 'nose' });
  }
  }
  // lights (local positions)
  const tipY = wingY(semi) + (W.tipH || 0) * (W.tip === 'raked' ? 0.05 : 0.08);
  // a plain tip (no device: 737-600, 777-200 / -200ER; tip 'plain' / none) ends at semi, where the lights sit on the tip
  // fairing (close-out round 4, fix round 2, verifier finding 4: the device offset put them 0.60 m outboard of the tip)
  const plainTip = !W.tip || W.tip === 'plain' || W.tip === 'none';
  const tipZ = semi + (W.tip === 'raked' ? W.tipH * 0.9 : plainTip ? 0 : 0.4), out = plainTip ? 0.05 : 0.2;
  // raked tip: its leading edge sweeps aft of the straight wing LE line (tip loft above at t = 1: x = LE(semi) - 1.05 tipH),
  // so the navigation light sits at the loft's tip, not on the extended LE line (1.5 m ahead of the tip, review round 1)
  const navX = W.tip === 'raked' ? leX(semi) - W.tipH * 1.05 - 0.1 : leX(tipZ) - 0.3;
  const lights = {
    navL: [navX, tipY, -tipZ - out], navR: [navX, tipY, tipZ + out],
    strobeL: [leX(semi) - chordAt(semi) * 0.8, tipY, -tipZ - out / 2], strobeR: [leX(semi) - chordAt(semi) * 0.8, tipY, tipZ + out / 2],
    tail: [X(L) + 0.2, Hc + 0.6 * R, 0], beaconTop: [X(L * 0.45), Hc + fuselageSection(T, L * 0.45).yt + 0.1, 0], beaconBot: [X(L * 0.5), Hc - R * 1.1, 0],
    landL: [leX(R * 1.5) - 0.5, wingY(R * 1.5) - 0.2, -R * 1.5], landR: [leX(R * 1.5) - 0.5, wingY(R * 1.5) - 0.2, R * 1.5],
    taxi: [X(T.gear.nose.x), T.gear.nose.r + 1.4, 0],
  };
  return { type: typeName, T, body: body.data(), flaps: parts.flaps.map(f => ({ ...f, data: f.g.data() })), spoilers: parts.spoilers.map(s => ({ ...s, data: s.g.data() })), gear: parts.gear.map(gg => ({ ...gg, data: gg.g.data() })), gearRig: parts.gear.rig || null, engines, lights, dims: { L, R, Hc, xMain, span: W.span } };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Boeing 787 landing gear (the imported model has none). obs = Boeing D6-58333 Rev Q (787 ACAP, Oct 2025): tyres 7.2 (787-8
// 50x20.0 R22 / 40x16.0 R16, 787-9 / -10 54x21.0 R23), bogie axle and wheel spacing from the footprint 7.2, track and wheelbase
// 2.2 (T.gear); outline of the main leg door, of the nose-gear doors, lean of the leg, side-brace and link positions measured on
// the side and front views of 2.2.2 (16.4 px per m: +-0.05 m). Diameters of the struts, braces, links, wheel detail: inf.
// Frame as the other gear: ground y = 0, x forward. The wheels of one axle (tyres + rims, not the brakes) are a part of their own,
// hinged like their leg, with part.wheel = { c: axle centre, r: tyre radius }: a caller turns it by -(metres rolled) / r about z.
const GEAR_787 = {
  b788: { r: 0.635, w: 0.508, axle: 1.46, lat: 1.30, rim: 0.292, nr: 0.508, nw: 0.406, nlat: 0.72, nrim: 0.214 },
  b789: { r: 0.686, w: 0.533, axle: 1.51, lat: 1.52, rim: 0.305, nr: 0.508, nw: 0.406, nlat: 0.72, nrim: 0.214 },
  b78x: { r: 0.686, w: 0.533, axle: 1.51, lat: 1.52, rim: 0.305, nr: 0.508, nw: 0.406, nlat: 0.72, nrim: 0.214 },
};
const LEAN = 0.165;                                                          // lean of the leg (obs 9.5 deg)
// What the drawings do not show (inf; found by a search with tools/models/gearcheck.mjs, checked by tools/models/test_gear_rig.mjs):
// swing / nose = angle a main / the nose leg folds through: the tyres rest above the shut belly doors, the leg inside the wing root; ext = extension kept in
// the well (m); F / A = the side brace ahead of / behind the leg: up = how far it runs on into the wing beyond the point where the
// front view loses it (share of its length), f = place of its knee, to = side to which the knee moves (x forward, y up, z outboard)
export const GEAR_787_FOLD = { swing: 88, ext: 0.08, nose: 92, F: { up: 0.15, f: 0.40, to: [0, 0.3, 1] }, A: { up: 0.15, f: 0.60, to: [1.5, -0.15, 1] } };
function gear787(D, T, X, hi) {
  const steel = [0.70, 0.71, 0.72, 1], dull = [0.50, 0.51, 0.52, 1], chrome = [0.86, 0.87, 0.88, 1], black = [0.035, 0.035, 0.04, 1], tyre = [0.055, 0.055, 0.058, 1], inner = [0.74, 0.75, 0.73, 1];
  const eS = E(PART.gear, 0.42, 0.35), eC = E(PART.gear, 0.12, 1.0), eD = E(PART.gear, 0.6, 0.2), eT = E(PART.tire, 0.88, 0), eR = E(PART.hub, 0.38, 0.55), eI = E(PART.generic, 0.5, 0), eP = E(PART.generic, 0.32, 0), skin = [0.80, 0.805, 0.80, 1];
  const SEG = hi ? 56 : 24, sg12 = hi ? 20 : 10;
  // closed round bar from a to b, radius r0 -> r1
  const bar = (g, a, b, r0, r1, col, ext, seg = sg12) => {
    const d = v3.norm(v3.sub(b, a)), u = v3.norm(v3.cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), w = v3.cross(d, u);
    const at = (p, r, t) => [0, 1, 2].map(k => p[k] + r * (u[k] * Math.cos(t) + w[k] * Math.sin(t))); const base = g.nv;
    for (const [p, r] of [[a, r0], [b, r1]]) for (let i = 0; i <= seg; i++) { const t = i / seg * 2 * Math.PI; g.vert(at(p, r, t), [0, 1, 2].map(k => u[k] * Math.cos(t) + w[k] * Math.sin(t)), col, ext); }
    for (let i = 0; i < seg; i++) { const q = base + i; g.idx.push(q, q + seg + 1, q + 1, q + 1, q + seg + 1, q + seg + 2); }
    for (const [p, r, n] of [[a, r0, v3.sub([0, 0, 0], d)], [b, r1, d]]) { const c = g.vert(p, n, col, ext); for (let i = 0; i <= seg; i++) g.vert(at(p, r, i / seg * 2 * Math.PI), n, col, ext); for (let i = 1; i <= seg; i++) g.idx.push(c, c + i, c + i + 1); }
  };
  // flat plate: outline [[x, y]...] at butt line z, thickness t; outer face (towards +z when sd > 0) and rim painted, inner face primer
  const plate = (g, poly, z, t, sd) => {
    const n = poly.length, area = poly.reduce((q, p, i) => { const b = poly[(i + 1) % n]; return q + p[0] * b[1] - b[0] * p[1]; }, 0), P = area > 0 ? poly : poly.slice().reverse(), tr = earcut(P);
    for (const [zz, nz, col, ext] of [[z + sd * t / 2, sd, skin, eP], [z - sd * t / 2, -sd, inner, eI]]) { const b = g.nv; P.forEach(p => g.vert([p[0], p[1], zz], [0, 0, nz], col, ext)); for (let i = 0; i < tr.length; i += 3) nz > 0 ? g.idx.push(b + tr[i], b + tr[i + 1], b + tr[i + 2]) : g.idx.push(b + tr[i], b + tr[i + 2], b + tr[i + 1]); }
    for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; g.quad([p[0], p[1], z + t / 2], [p[0], p[1], z - t / 2], [q[0], q[1], z - t / 2], [q[0], q[1], z + t / 2], skin, eP); }
  };
  // rounded corners of an outline
  const round = (P, r, k = 5) => P.flatMap((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], u = [a[0] - p[0], a[1] - p[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), q = Math.min(r, lu / 2, lv / 2);
    const A = [p[0] + u[0] / lu * q, p[1] + u[1] / lu * q], B = [p[0] + v[0] / lv * q, p[1] + v[1] / lv * q]; return Array.from({ length: k + 1 }, (_, j) => { const t = j / k; return [0, 1].map(m => (1 - t) ** 2 * A[m] + 2 * t * (1 - t) * p[m] + t * t * B[m]); }); });
  // wheel: tyre with rounded shoulders and three grooves, rim with web, ten cut-outs and tie bolts, hub cap; out = side (+-1) of its
  // outer face; the brake pack stands on the other side
  const wheel = (g, gs, cx, cy, cz, R, W, rb, out) => {
    const h = W / 2, M = m4.mul(m4.translate(cx, cy, cz), m4.rotX(Math.PI / 2));
    const half = [[rb + 0.004, 0.76 * h], [rb + 0.035, 0.90 * h], [rb + 0.40 * (R - rb), 0.995 * h], [rb + 0.60 * (R - rb), 0.985 * h], [rb + 0.80 * (R - rb), 0.92 * h], [rb + 0.91 * (R - rb), 0.83 * h], [R - 0.012, 0.70 * h], [R - 0.003, 0.58 * h], [R, 0.48 * h]];
    const gr = (y) => [[R, y + 0.011], [R - 0.010, y + 0.007], [R - 0.010, y - 0.007], [R, y - 0.011]];
    g.lathe([...half, ...gr(0.30 * h), ...gr(0), ...gr(-0.30 * h), ...half.map(([r, y]) => [r, -y]).reverse()], SEG, tyre, eT, M);
    for (const s of [out, -out]) {
      const web = s === out ? 0.46 * h : 0.30 * h;
      const pr = [[rb + 0.006, 0.76 * h], [rb + 0.002, 0.815 * h], [rb - 0.016, 0.82 * h], [rb - 0.026, 0.77 * h], [rb - 0.040, web + 0.03], [0.80 * rb, web], [0.44 * rb, web], [0.38 * rb, web + 0.022], [0.34 * rb, web + 0.075], [0.26 * rb, web + 0.095], [0.0, web + 0.098]].map(([r, y]) => [r, s * y]);
      g.lathe(s > 0 ? pr : pr.slice().reverse(), SEG, dull, eR, M);
      if (!hi) continue;
      for (let k = 0; k < 10; k++) {
        const t = k / 10 * 2 * Math.PI, zf = cz + s * (web + 0.0025), px = cx + 0.625 * rb * Math.cos(t), py = cy + 0.625 * rb * Math.sin(t), c = g.vert([px, py, zf], [0, 0, s], black, eD), rr = 0.115 * rb;
        for (let i = 0; i <= 12; i++) { const q = i / 12 * 2 * Math.PI; g.vert([px + rr * Math.cos(q), py + rr * Math.sin(q), zf], [0, 0, s], black, eD); }
        for (let i = 1; i <= 12; i++) s > 0 ? g.idx.push(c, c + i, c + i + 1) : g.idx.push(c, c + i + 1, c + i);
        const u = t + Math.PI / 10, bx = cx + 0.70 * rb * Math.cos(u), by = cy + 0.70 * rb * Math.sin(u); bar(g, [bx, by, cz + s * web], [bx, by, cz + s * (web + 0.016)], 0.011, 0.010, steel, eS, 6);
      }
    }
    bar(gs, [cx, cy, cz - out * 0.33 * h], [cx, cy, cz - out * 0.94 * h], 0.78 * rb, 0.74 * rb, black, eD, hi ? 32 : 14);             // brake pack
    if (hi) for (let k = 0; k < 7; k++) { const t = k / 7 * 2 * Math.PI; bar(gs, [cx + 0.55 * rb * Math.cos(t), cy + 0.55 * rb * Math.sin(t), cz - out * 0.92 * h], [cx + 0.55 * rb * Math.cos(t), cy + 0.55 * rb * Math.sin(t), cz - out * 1.02 * h], 0.032, 0.028, dull, eS, 10); }
  };
  // The gear is built twice: as one mesh per leg, drawn while nothing on it moves (`rest`), and as one mesh per moving part
  // (`bone`: js/aircraft/gearmotion.js legPose), drawn while it does. gears.rig = the joints. Until 22 Dec 2026 a leg was one stiff
  // piece: its braces swung with it, up to 1.3 m out of the wing, and the nose leg went through its own doors.
  const gears = [], rig = gears.rig = { nose: null, main: [], doors: [] }, lerp3 = (a, b, t) => [0, 1, 2].map(k => a[k] + t * (b[k] - a[k]));
  const emit = (q, B, rest) => {
    const all = new Geo(); for (const b in B) { const o = all.nv; for (const k of ['pos', 'nrm', 'col', 'ext', 'uv']) for (const v of B[b][k]) all[k].push(v); for (const i of B[b].idx) all.idx.push(o + i); }
    gears.push({ ...rest, g: all, rest: true }); for (const b in B) gears.push({ ...rest, g: B[b], bone: q + b });
  };
  for (const unit of T.gear.main) for (const sd of [1, -1]) {
    const B = {}, part = (b) => (B[b] ||= new Geo()), xg = X(unit.x), zg = sd * unit.z, R = D.r, axles = [], q = sd > 0 ? 's' : 'p', g = part(''), truck = part('Truck');
    const top = T.fit && T.fit.gearTop != null && T.fit.gearTop < T.Hc ? T.fit.gearTop + 0.15 : Math.min(3.4, T.Hc - T.R * 0.2);
    const at = (dx, y, dz) => [xg + dx, y, zg + sd * dz];                   // dz + = outboard
    const leg = (y) => LEAN * (y - R);                                      // the leg leans: its upper end is ahead of the bogie (obs 9.5 deg)
    // the axis the leg swings about: through its top, square to it, so that it folds straight inboard; as it leans, the truck comes to
    // rest 0.45 m further forward than it stood, in the middle of the opening the imported model has for it (inf)
    const h = v3.norm([1, -LEAN, 0]), u = v3.norm([-LEAN, -1, 0]), L = { q, P: at(leg(top), top, 0), h, ang: sd * GEAR_787_FOLD.swing * Math.PI / 180, u, C: at(0, R + 0.05, 0), stow: -Math.atan(LEAN), stowExt: GEAR_787_FOLD.ext, links: [], bars: [], wheels: [] };
    for (const a of [1, -1]) {
      const w = new Geo(); for (const b of [1, -1]) { wheel(w, truck, xg + a * D.axle / 2, R, zg + b * D.lat / 2, R, D.w, D.rim, b); L.wheels.push({ d: [a * D.axle / 2, -0.05, b * D.lat / 2], r: R, w: D.w }); } axles.push({ g: w, wheel: { c: [xg + a * D.axle / 2, R, zg], r: R } });
      bar(truck, at(a * D.axle / 2, R, -D.lat / 2), at(a * D.axle / 2, R, D.lat / 2), 0.075, 0.075, steel, eS);                              // axle
      bar(truck, at(a * D.axle / 2, R, -0.17), at(a * D.axle / 2, R, 0.17), 0.150, 0.150, steel, eS);                                       // axle housing
      bar(truck, at(a * D.axle / 2, R + 0.02, 0), at(a * 0.14, R + 0.06, 0), 0.125, 0.165, steel, eS);                                      // bogie beam
    }
    bar(truck, at(0, R + 0.05, -0.23), at(0, R + 0.05, 0.23), 0.165, 0.165, steel, eS);                                                     // bogie pivot
    const y1 = R + 0.62, y2 = 1.62, yk = 1.57, slide = part('Slide');
    bar(slide, at(leg(R + 0.08), R + 0.08, 0), at(leg(R + 0.26), R + 0.26, 0), 0.165, 0.150, steel, eS);
    bar(slide, at(leg(R + 0.2), R + 0.2, 0), at(leg(y1 + 0.75), y1 + 0.75, 0), 0.118, 0.118, chrome, eC);                                  // oleo piston (reaches 0.75 m up into the cylinder: the leg extends in the air)
    bar(g, at(leg(y1), y1, 0), at(leg(top), top, 0), 0.180, 0.195, steel, eS);                                                             // outer cylinder
    for (const [ya, yb, r] of [[y1 - 0.02, y1 + 0.10, 0.205], [y2 - 0.12, y2 + 0.10, 0.225], [2.62, 2.80, 0.222]]) bar(g, at(leg(ya), ya, 0), at(leg(yb), yb, 0), r, r, steel, eS);
    // torque links behind the leg; the knee 0.57 m behind it (obs 0.52 +- 0.05): long enough for 0.50 m of extension
    const kn = at(-0.57, R + 0.50, 0), t1 = part('Tq1'), t2 = part('Tq2');
    for (const s of [-1, 1]) {
      bar(t1, at(leg(y1) - 0.17, y1 + 0.06, s * 0.13), [kn[0], kn[1], kn[2] + sd * s * 0.035], 0.040, 0.030, steel, eS); bar(t2, at(-0.14, R + 0.14, s * 0.13), [kn[0], kn[1], kn[2] + sd * s * 0.035], 0.040, 0.030, steel, eS);
    }
    bar(t1, [kn[0], kn[1], kn[2] - 0.08], [kn[0], kn[1], kn[2] + 0.08], 0.045, 0.045, dull, eS);
    L.links.push({ bones: [q + 'Tq1', q + 'Tq2'], A: at(leg(y1) - 0.17, y1 + 0.06, 0), K: kn, B: at(-0.14, R + 0.14, 0), h: [0, 0, 1], on: [q, q + 'Slide'] });
    const ta = at(leg(1.18) + 0.16, 1.24, 0), tb = at(0.50, R + 0.13, 0); bar(part('Trim'), ta, tb, 0.042, 0.030, steel, eS); L.bars.push({ bone: q + 'Trim', A: ta, B: tb, on: [q, q + 'Truck'] });   // bogie trim actuator
    // side braces: from the leg at 1.57 m to 2.94 m, 1.45 m inboard (obs front view), one ahead and one behind; each folds at a knee,
    // lock links from the leg at 2.7 m hold the knee (obs: two-part struts with lock links on KLM Boeing 787-9 PH-BHI, sources in
    // docs/ATTRIBUTION.md; where the knee sits: inf, chosen so that the folded strut stays inside the wing root)
    for (const s of [1, -1]) {
      const n = s > 0 ? 'F' : 'A', W = GEAR_787_FOLD[n], side = (d, p, r, k) => { const v = v3.norm([d[0], d[1], sd * d[2]]), e = v3.norm(v3.sub(r, p)), c = v3.dot(v, e), w = v3.norm([0, 1, 2].map(i => v[i] - c * e[i])); return { toward: v, off: w.map(x => x * k) }; };
      const a = at(leg(yk) + s * 0.13, yk, -0.18), b0 = at(leg(yk) + (s > 0 ? 0.95 : -0.80), Math.min(2.94, top - 0.1), -1.45), b = lerp3(b0, a, -W.up), sb = side(W.to, b, a, 0.02), m = v3.add(lerp3(b, a, W.f), sb.off);
      const b1 = part('Br1' + n), b2 = part('Br2' + n); bar(b1, b, m, 0.062, 0.070, steel, eS); bar(b2, m, a, 0.070, 0.062, steel, eS); bar(b1, [m[0] - 0.09, m[1], m[2]], [m[0] + 0.09, m[1], m[2]], 0.078, 0.078, dull, eS);
      const i = L.links.push({ bones: [q + 'Br1' + n, q + 'Br2' + n], A: b, K: m, B: a, toward: sb.toward, on: ['', q] }) - 1;
      const c = at(leg(2.7) + s * 0.10, 2.70, -0.15), e = [m[0], m[1] + 0.03, m[2]], sj = side([1, 0.1, 0], c, e, 0.09), j = v3.add(lerp3(c, e, 0.5), sj.off);
      bar(part('Lk1' + n), c, j, 0.032, 0.032, steel, eS); bar(part('Lk2' + n), j, e, 0.032, 0.032, steel, eS); bar(part('Lk1' + n), [j[0] - 0.05, j[1], j[2]], [j[0] + 0.05, j[1], j[2]], 0.045, 0.045, dull, eS, 10);
      L.links.push({ bones: [q + 'Lk1' + n, q + 'Lk2' + n], A: c, K: j, B: e, toward: sj.toward, on: [q, 'knee:' + i] });
    }
    // hydraulic lines on the front of the leg, and the hoses from there to the truck
    if (hi) {
      for (const s of [-0.07, 0.07]) { bar(g, at(leg(top) + 0.20, top - 0.05, s), at(leg(y1) + 0.21, y1 + 0.02, s), 0.012, 0.012, black, eD, 8); bar(part('Hose'), at(leg(y1) + 0.21, y1 + 0.02, s), at(0.26, R + 0.12, s * 1.6), 0.012, 0.012, black, eD, 8); }
      L.bars.push({ bone: q + 'Hose', A: at(leg(y1) + 0.21, y1 + 0.02, 0), B: at(0.26, R + 0.12, 0), on: [q, q + 'Truck'] });
    }
    // leg door (obs outline, metres ahead of the bogie centre / above the ground on the 787-9; its top follows this type's wing)
    const up = (y) => y <= 1.65 ? y : 1.65 + (y - 1.65) * (top - 0.10 - 1.65) / (3.29 - 1.65);
    const O = round([[1.44, 3.26], [0.52, 1.65], [-1.16, 2.05], [-0.70, 2.32], [-0.30, 3.29]].map(([x, y]) => [xg + x, up(y)]), 0.12);
    plate(g, O, zg + sd * 0.40, 0.045, sd);
    const cxy = [xg + 0.10, 2.45], I = O.map(p => [cxy[0] + (p[0] - cxy[0]) * 0.86, cxy[1] + (p[1] - cxy[1]) * 0.86]); plate(g, I, zg + sd * 0.362, 0.03, sd);   // inner stiffener
    for (const y of [1.95, 2.80]) for (const s of [-0.16, 0.16]) bar(g, at(leg(y) + s, y, 0.10), at(leg(y) + s, y, 0.36), 0.022, 0.022, dull, eS, 10);
    sd > 0 ? rig.main.push(L) : rig.main.unshift(L);
    const rest = { pivot: L.P, axis: h, angle: L.ang, kind: 'main' }; emit(q, B, rest); for (const w of axles) gears.push({ ...rest, ...w, bone: q + 'Truck' });
  }
  {
    const B = {}, part = (b) => (B[b] ||= new Geo()), g = part(''), slide = part('Slide'), w = new Geo(), xg = X(T.gear.nose.x), R = D.nr, top = T.Hc - T.R * 0.7;
    for (const s of [1, -1]) wheel(w, slide, xg, R, s * D.nlat / 2, R, D.nw, D.nrim, s);
    bar(slide, [xg, R, -D.nlat / 2], [xg, R, D.nlat / 2], 0.058, 0.058, steel, eS); bar(slide, [xg, R - 0.02, 0], [xg, R + 0.16, 0], 0.105, 0.085, steel, eS);
    bar(slide, [xg, R + 0.1, 0], [xg, 1.50, 0], 0.075, 0.075, chrome, eC); bar(g, [xg, 1.02, 0], [xg, top, 0], 0.118, 0.125, steel, eS);
    for (const [a, b, r] of [[1.00, 1.09, 0.140], [1.20, 1.34, 0.165], [1.62, 1.70, 0.150]]) bar(g, [xg, a, 0], [xg, b, 0], r, r, steel, eS);
    const k = [xg - 0.40, 0.86, 0], la = [xg + 0.08, 1.45, 0], lb = [xg + 1.00, Math.min(2.45, top), 0], lk = lerp3(lb, la, 0.5); lk[0] += 0.02; lk[1] += 0.02;
    for (const s of [-1, 1]) {
      const z = (p, v) => [p[0], p[1], v];
      bar(part('Tq1'), [xg - 0.11, 1.10, s * 0.09], z(k, s * 0.03), 0.028, 0.022, steel, eS); bar(part('Tq2'), [xg - 0.08, R + 0.12, s * 0.08], z(k, s * 0.03), 0.028, 0.022, steel, eS);     // torque links
      bar(g, [xg + 0.03, 1.27, s * 0.15], [xg - 0.28, 1.27, s * 0.17], 0.050, 0.050, dull, eS);                                                                                      // steering actuators
      bar(part('Br1'), z(lb, s * 0.34), z(lk, s * 0.22), 0.045, 0.045, steel, eS); bar(part('Br2'), z(lk, s * 0.22), z(la, s * 0.10), 0.045, 0.045, steel, eS);                                 // drag brace, folding at its middle (inf)
      bar(g, [xg + 0.10, 1.52, s * 0.20], [xg + 0.19, 1.51, s * 0.20], 0.060, 0.085, dull, eS); bar(g, [xg + 0.19, 1.51, s * 0.20], [xg + 0.197, 1.509, s * 0.20], 0.078, 0.078, [0.80, 0.82, 0.84, 1], E(PART.hub, 0.08, 1.0));   // lamps
    }
    bar(part('Br1'), [lk[0], lk[1], -0.27], [lk[0], lk[1], 0.27], 0.032, 0.032, dull, eS, 10);
    bar(g, [xg + 0.05, 1.52, -0.22], [xg + 0.05, 1.52, 0.22], 0.03, 0.03, steel, eS); bar(part('Tq1'), [xg - 0.45, 0.86, 0], [xg - 0.36, 0.86, 0], 0.03, 0.03, dull, eS);
    const L = rig.nose = { q: 'n', P: [xg, top, 0], h: [0, 0, 1], ang: GEAR_787_FOLD.nose * Math.PI / 180, u: [0, -1, 0], C: [xg, R, 0], bars: [], wheels: [1, -1].map(s => ({ d: [0, 0, s * D.nlat / 2], r: R, w: D.nw })), links: [
      { bones: ['nTq1', 'nTq2'], A: [xg - 0.11, 1.10, 0], K: k, B: [xg - 0.08, R + 0.12, 0], h: [0, 0, 1], on: ['n', 'nSlide'] }, { bones: ['nBr1', 'nBr2'], A: lb, K: lk, B: la, h: [0, 0, 1], on: ['', 'n'] }] };
    const rest = { pivot: L.P, axis: L.h, angle: L.ang, kind: 'nose' }; emit('n', B, rest); gears.push({ ...rest, g: w, wheel: { c: [xg, R, 0], r: R }, bone: 'nSlide' });
    // the two doors ahead of the leg (obs: 1.22 m ahead to 0.12 m behind the axle, lower edge 1.37 .. 1.31 m, 0.62 m from the centre line) are cut
    // from the skin of the imported model: js/aircraft/gearwell.js
  }
  return gears;
}

// Wing-tip devices for the imported models that lack them (js/aircraft/fit.js TIP_ADD): the A320neo family's sharklet and the split tip of the 737 MAX, both sides,
// in the model's own units (x forward, y up, z starboard), u = model units per metre. They grow out of the wing's own section: a sleeve round the last metre of the
// wing, a bend from its dihedral up to the blade, a blade with a section, a rounded tip. The section turns with the path, so nothing is thinned in the bend.
// forked from Hongqiao@f2bb14d0 sha3d/js/aircraft/model.js tipDeviceData (without its marks, the older A320s' fences and the C919); path law there from
// hwd3d@91a88509 tools/models/fleet/lib/wing.py winglet(). Shapes measured there on photographs [inf]; published are the spans. Test: tools/aircraft/test_tips.mjs
//   semi: half the published span (m); R: radius of the bend; cant: degrees the blade leans out from the vertical; sweep: metres aft per metre up along the leading edge; tip: chord there; paint: from which part of the way out the airline's colour begins
export const TIP_SHAPES = { src: 'inf',
  sharklet: { semi: 17.90, R: 0.60, cant: 5, sweep: 0.62, tip: 0.52, paint: 0.24 },
  split: { semi: 17.96, R: 0.42, cant: 12, sweep: 0.28, tip: 0.31, paint: 0.10, low: { h: 0.9, R: 0.10, cant: 40, sweep: 0.32, tip: 0.33, chord: 0.86, x: 0.13 } } };
export const TIP_WING = { b738: [0.533, 0.533, 0.533], a: [0.206, 0.21, 0.216] };      // linear rgb of the wings they grow out of
const smooth3 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
/** kind: a key of TIP_SHAPES; tip { x, c, y, z, root }: js/live/models.js wingTip (root: the section one metre inside the tip; without it, it is guessed); h: height of the
 *  device (m); hi false: few triangles; wing: colour of the wing. The painted part takes the fin's colour of the livery */
export function tipDeviceData(kind, tip, h, u, hi = true, wing = TIP_WING.a) {
  const S = TIP_SHAPES[kind], g = new Geo(), D = Math.PI / 180; if (!S) return g.data();
  const r = tip.root || { z: tip.z - u, x: tip.x + 0.5 * u, c: tip.c + 0.17 * u, y: tip.y, sweep: 0.5, dy: 0.09, taper: 0.2, tc: 0.11 };
  const vert = (p, n, painted) => g.vert(p, n, [...(painted ? [0.9, 0.9, 0.92] : wing), 1], E(painted ? PART.fin : PART.generic, 0.35, 0));
  const NS = hi ? 14 : 5, sec = Array.from({ length: NS + 1 }, (_, i) => (1 - Math.cos(i / NS * Math.PI)) / 2), thick = (x, t) => 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4), Q = hi ? { sleeve: 4, bend: 10, blade: 6, end: [0.3, 0.6, 0.85, 0.97, 1] } : { sleeve: 1, bend: 3, blade: 1, end: [0.7, 1] };
  const at15 = (T, s) => { const x = Math.acos(1 - 2 * s) / Math.PI * 14, i = Math.min(13, Math.floor(x)); return T[i] + (T[i + 1] - T[i]) * (x - i); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = v3.sub;
  // one blade: B { z, x, c, y: where it starts, f0: slope there, sleeve: how far it follows the wing, h, down }, all in model units; W: its shape in metres
  const blade = (sg, B, W) => {
    const f1 = (90 - W.cant) * D, k = B.down ? -1 : 1, R = W.R * u, arc = R * (f1 - B.f0), rise = B.sleeve * Math.sin(B.f0) + R * (Math.cos(B.f0) - Math.cos(f1)), Ls = Math.max(0.05 * u, (B.h - rise) / Math.sin(f1)), L = B.sleeve + arc + Ls, ct = W.tip * u, N = 400, P = [], rings = []; let x = B.x, y = B.y, z = B.z;
    for (let i = 0; i <= N; i++) { const q = i * L / N, f = q < B.sleeve ? B.f0 : Math.min(f1, B.f0 + (q - B.sleeve) / R), w = smooth3((q - B.sleeve) / (arc + 0.25 * Ls)); P.push([x, y, z, f]); x -= (B.sweep + (W.sweep - B.sweep) * w) * L / N; y += k * Math.sin(f) * L / N; z += Math.cos(f) * L / N; }
    const at = []; for (let i = 0; i <= Q.sleeve; i++) at.push(B.sleeve * i / Q.sleeve); for (let i = 1; i <= Q.bend; i++) at.push(B.sleeve + arc * i / Q.bend); for (let i = 1; i <= Q.blade; i++) at.push(B.sleeve + arc + Math.max(0, Ls - 0.25 * ct) * i / Q.blade); for (const a of Q.end) at.push(L - 0.25 * ct * (1 - a));
    const skin = (q) => {   // the section at q along the path: (s chordwise from the leading edge, side m, how far off the skin) -> place
      const p = P[Math.min(N, Math.round(q / L * N))], b = Math.max(0, q - B.sleeve) / (L - B.sleeve), e = Math.min(1, Math.max(0, (q - L) / (0.25 * ct) + 1)), round = 1 - Math.sqrt(1 - Math.min(0.999, e) ** 2.2), c1 = B.c - B.taper * Math.min(q, B.sleeve + arc * 0.5), le = 0.42 * ct * round, c = c1 + (ct - c1) * Math.pow(smooth3(b), 0.8) - le, tc = B.tc * (1 - 0.35 * b) * (1 - 0.75 * round), own = r.sec && !B.down ? 1 - smooth3(2.5 * b) : 0;
      return { p, c, le, painted: b > W.paint, on: (s, m, off = 0) => { const t = (m * thick(s, tc) * (1 - own) + (own && m ? at15(r.sec[m > 0 ? 0 : 1], s) * 1.02 * own : 0)) * c + m * (0.002 + 0.008 * own + off) * u; return [p[0] - le - s * c, p[1] + k * Math.cos(p[3]) * t, (p[2] - Math.sin(p[3]) * t) * sg]; } };
    };
    for (const q of at) { const S = skin(q), ring = []; for (let i = NS; i > -NS - 1; i--) ring.push(S.on(sec[Math.abs(i)], Math.sign(i))); rings.push({ ring, painted: S.painted }); }
    const M = 2 * NS + 1, flip = sg * k;
    rings.forEach(({ ring, painted }, j) => ring.forEach((p, i) => { const n = v3.norm(cross(sub(ring[Math.min(M - 1, i + 1)], ring[Math.max(0, i - 1)]), sub(rings[Math.min(rings.length - 1, j + 1)].ring[i], rings[Math.max(0, j - 1)].ring[i]))); ring[i].v = vert(p, n.map(a => -flip * a), painted); }));
    // (where the colour changes the ring stands twice, so that the border is sharp)
    for (let j = 0; j + 1 < rings.length; j++) { const A = rings[j], C = rings[j + 1]; let a = A.ring.map(p => p.v); if (A.painted !== C.painted) a = a.map((q, i) => vert(A.ring[i], g.nrm.slice(q * 3, q * 3 + 3), C.painted)); for (let i = 0; i + 1 < M; i++) { const b = C.ring[i].v, d = C.ring[i + 1].v; g.idx.push(...(flip > 0 ? [a[i], b, a[i + 1], a[i + 1], b, d] : [a[i], a[i + 1], b, a[i + 1], d, b])); } }
  };
  for (const sg of [1, -1]) {
    const f0 = Math.atan(r.dy);
    const f1 = (90 - S.cant) * D, H = h * u, R = S.R * u, side = R * (Math.sin(f1) - Math.sin(f0)) + Math.max(0, H - R * (Math.cos(f0) - Math.cos(f1))) / Math.tan(f1);   // (how far out bend and blade reach: the sleeve ends where the published span is met)
    const sleeve = Math.max(0.1 * u, S.semi * u - r.z - side), B = { z: r.z, x: r.x + 0.012 * u, c: r.c + 0.02 * u, y: r.y, f0, sleeve, h: H, sweep: r.sweep, taper: r.taper, tc: r.tc * 1.06 }; blade(sg, B, S);
    if (S.low) { const W = S.low, d = sleeve - 0.02 * u; blade(sg, { z: r.z + d, x: B.x - r.sweep * d - W.x * u, c: W.chord * u, y: r.y + r.dy * d, f0, sleeve: 0.02 * u, h: W.h * u, sweep: r.sweep, taper: 0, tc: 0.09, down: true }, { paint: 0, ...W }); }
  }
  return g.data();
}
