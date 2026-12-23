// Puts the new nose of js/aircraft/flightdeck.js (skin with real openings, frames, seals, wipers, probes, dark far panes) into the close-up mesh of js/aircraft/detail_77w.js
// (docs/phase4/flightdeck.md). Pure: no WebGL, no DOM. Axes and units of the model: x forward (nose 0), y up, z starboard, metres of the aircraft / deck.scale.
//   cutNose(M, hide, cut)   before the round outlines are made: hides the model's own windows, posts, wipers, lining and skin round them, and tells the rounder which edges must stay
//                           straight (cut: triangle numbers) -> the cut, or null. M: as buildDetail takes it, with M.head (materials and draws of the .sfom file)
//   putNose(K, C)           as the LAST part that goes into the Kit: the dark panes must be the last triangles without a texture, so that a range of the draw can leave them out
//                           -> deck: { glass, inside (made when first asked for), scale, mats, box, eye: the first officer's, panes: [normal x square metres of each pane, both sides], far: indices of the dark panes }
//                           it also rounds the radome: its triangles divided twice more and laid on the surface of the table, so that no corner is left in the outline
import { cutFlightdeck, specOf } from './flightdeck.js'; import * as room from './flightdeck_inside.js';

// (bare metal of the probes: matt, or the shader's polished one flashes like a lamp; the frame half as bright as the paint and a little warmer: 0.46 to 0.62 on three photographs; half metal, half paint, as a plain grey was as good as white in the sun and too dark in the shade. The shader knows frame and joint by these numbers: deckFrame)
const LOOK = { metal: (m) => ({ ...m, kind: 'dark', color: m.color.map(v => v * 0.55) }), plate: (m) => ({ ...m, color: [0.40, 0.389, 0.369], metal: 0.55 }), joint: (m) => ({ ...m, color: [0.11, 0.108, 0.104], metal: 0.55 }) };
const KIND = { paint: 0, glass: 1, metal: 2, dark: 3, light: 4 };
/** roughness of the dark panes: the mark by which js/shaders/aircraft_real.js and js/live/skin.js know them from the glass of the file (0.5) */
export const PANE = 0.05;

export function cutNose(M, hide, cut) {
  const C = cutFlightdeck(M.head.key, { pos: M.pos, nrm: M.nrm, uv: M.uv, zone: M.zone, idx: M.idx, nv: M.nv, draws: M.head.draws, mats: M.head.mats }, room, undefined, true); if (!C) return null;
  C.clash = 0; for (let t = 0; t < hide.length; t++) if (C.gone[t]) { if (hide[t]) C.clash++; hide[t] = 1; cut.push(t); } return C;
}
export function putNose(K, C) {
  // the skin round the nose has been divided by now (rounder): the kept rests take the corners they share with it bit for bit, a middle can be rounded either way
  const S = K.buf(0), M = new Map(), Q = (v, d) => Math.round(v * 2000 + d); for (let i = 0; i < S.n; i++) if (S.pos[i * 3] > -8) M.set(Q(S.pos[i * 3], 0) + ',' + Q(S.pos[i * 3 + 1], 0) + ',' + Q(S.pos[i * 3 + 2], 0), i);
  const D3 = [-1e-3, 1e-3], shared = (p) => { for (const a of D3) for (const b of D3) for (const c of D3) { const i = M.get(Q(p[0], a) + ',' + Q(p[1], b) + ',' + Q(p[2], c)); if (i !== undefined && Math.abs(S.pos[i * 3] - p[0]) + Math.abs(S.pos[i * 3 + 1] - p[1]) + Math.abs(S.pos[i * 3 + 2] - p[2]) < 4e-6) return [S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]]; } return p; };
  const rim = new Set();   // (places of the rests of the cut triangles)
  const L = C.draws.filter(d => d.part), last = (d) => (d.part === 'far' ? 1 : 0); let far = 0; L.sort((a, b) => last(a) - last(b));
  for (const d of L) {
    const m = LOOK[d.part] ? LOOK[d.part](C.mats[d.mat]) : C.mats[d.mat], g = K.buf(d.part === 'far' ? -1 : m.tex ?? -1), at = new Map(); g.room(d.count, d.count); const kind = KIND[m.kind] + (m.alphaTest ? 8 : 0), film = d.part === 'far' ? C.deck.glass.film : null;
    for (let i = d.first; i < d.first + d.count; i++) {
      const v = C.idx[i]; let n = at.get(v); if (n === undefined) { at.set(v, n = g.n++); const p = [C.pos[v * 3], C.pos[v * 3 + 1], C.pos[v * 3 + 2]], e = d.part === 'cut' ? shared(p) : p; if (d.part === 'cut') rim.add(at3(e)); for (let k = 0; k < 3; k++) { g.pos[n * 3 + k] = e[k]; g.nrm[n * 3 + k] = C.nrm[v * 3 + k]; } g.uv[n * 2] = C.uv[v * 2]; g.uv[n * 2 + 1] = C.uv[v * 2 + 1]; g.col.set([...m.color, m.white ?? 1], n * 4); g.extra.set([C.zone[v], kind, d.part === 'far' ? PANE : m.rough, m.metal], n * 4); }
      g.idx[g.ni++] = n;
    }
    // (a dark pane carries the colour of its conducting film, the same for the whole pane: nearest corner of the clear one)
    if (film) { const G = C.deck.glass, key = (P, i) => [0, 1, 2].map(k => Math.round(P[i * 3 + k] * 2000)).join(), F = new Map(); for (let i = 0; i < G.pos.length / 3; i++) F.set(key(G.pos, i), i); for (const [v, n] of at) { const i = F.get(key(C.pos, v)); if (i !== undefined) g.col.set([film[i * 3], film[i * 3 + 1], film[i * 3 + 2], 1], n * 4); } far = d.count; }
    K.tris += d.count / 3;
  }
  roundTip(K, S, rim, -0.95 / C.deck.scale); smoothTip(S, specOf(C.deck.key).nose, C.deck.scale);
  const D = C.deck, G = D.glass, s2 = D.scale * D.scale, P = new Map(); for (let t = 0; t < G.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(j => G.pos[G.idx[t + k] * 3 + j])), u = b.map((v, j) => v - a[j]), w = c.map((v, j) => v - a[j]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], k = (a[2] > 0 ? 's' : 'p') + pane(G, G.idx[t]); const q = P.get(k) || [0, 0, 0]; P.set(k, q.map((v, j) => v + n[j] * 0.5 * s2)); }
  D.far = far; D.eye = specOf(D.key).eye.map(v => v / D.scale); D.mats = room.DECK_MATS; D.panes = [...P.values()]; return D;
}
// (which pane a corner of the clear glass belongs to: triangles that share corners are one pane; js/live/flightdeck.js reads it as glass.of)
const pane = (G, i) => { if (!G.of) { const n = G.pos.length / 3, up = Int32Array.from({ length: n }, (_, k) => k), f = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let t = 0; t < G.idx.length; t += 3) { const a = f(G.idx[t]); up[f(G.idx[t + 1])] = a; up[f(G.idx[t + 2])] = a; } G.of = Int32Array.from({ length: n }, (_, k) => f(k)); } return G.of[i]; };
const at3 = (p) => Math.fround(p[0]) + ',' + Math.fround(p[1]) + ',' + Math.fround(p[2]);
/**
 * The tip of the radome divided twice more: its outline is a polygon whose corners turn by 26 degrees. Every edge ahead of x0 is halved, its middle bulges as the normals at its ends say (as the rounder of
 * js/aircraft/detail_77w.js); whether an edge is halved depends on its two places alone, so the triangles on both sides of it agree. Edges on the rim (places of the cut triangles' rests) stay as they are.
 */
function roundTip(K, S, rim, x0) {
  const get = (A, i, m) => Array.from({ length: m }, (_, k) => A[i * m + k]), corner = (i) => ({ p: get(S.pos, i, 3), n: get(S.nrm, i, 3), u: get(S.uv, i, 2), c: get(S.col, i, 4), e: get(S.extra, i, 4) });
  let T = [], w = 0; const n0 = S.ni; for (let t = 0; t < n0; t += 3) { const I = [S.idx[t], S.idx[t + 1], S.idx[t + 2]]; if (I.some(i => S.pos[i * 3] > x0)) T.push(I.map(corner)); else { S.idx[w++] = I[0]; S.idx[w++] = I[1]; S.idx[w++] = I[2]; } }
  S.ni = w; const taken = T.length; K.tris -= taken; if (!taken) return;
  for (let pass = 0; pass < 2; pass++) {
    const dir = new Map(), O = [], mid = (a, b) => a.map((v, k) => (v + b[k]) / 2); for (const t of T) for (const q of t) { q.k = at3(q.p); const d = dir.get(q.k); if (d) for (let k = 0; k < 3; k++) d[k] += q.n[k]; else dir.set(q.k, q.n.slice()); }
    const D = (q) => { const d = dir.get(q.k), l = Math.hypot(...d) || 1; return d.map(v => v / l); }, seen = new Map();
    const half = (a, b) => {
      if (a.p[0] <= x0 || b.p[0] <= x0 || (rim.has(a.k) && rim.has(b.k)) || Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) < 0.06) return null; const id = a.k < b.k ? a.k + '|' + b.k : b.k + '|' + a.k; let p = seen.get(id);
      if (!p) { const q = mid(a.p, b.p), on = (c) => { const n = D(c), d = n[0] * (q[0] - c.p[0]) + n[1] * (q[1] - c.p[1]) + n[2] * (q[2] - c.p[2]); return q.map((v, k) => v - n[k] * d); }, o = mid(on(a), on(b)); p = q.map((v, k) => v + (o[k] - v) * 0.78); seen.set(id, p); }
      const n = mid(a.n, b.n), l = Math.hypot(...n) || 1; return { p, n: n.map(v => v / l), u: mid(a.u, b.u), c: a.c, e: a.e };
    };
    for (const [a, b, c] of T) {
      const P = [a, half(a, b), b, half(b, c), c, half(c, a)], m = [P[1], P[3], P[5]], k = m.filter(Boolean).length;
      if (!k) O.push([a, b, c]); else if (k === 3) O.push([a, m[0], m[2]], [m[0], b, m[1]], [m[2], m[1], c], [m[0], m[1], m[2]]);
      else { const L = P.filter(Boolean), f = L.indexOf(m.find((q, i) => q && !(m[(i + 2) % 3]))), R = [...L.slice(f), ...L.slice(0, f)]; for (let i = 1; i + 1 < R.length; i++) O.push([R[0], R[i], R[i + 1]]); }
    }
    T = O;
  }
  for (const t of T) K.raw(0, t);
}
/** ... and everything of the skin to 1 m behind the tip laid on the smooth surface of the table, place and direction: the facets of the file, the seam at the cut and the first hand of the new skin become one */
function smoothTip(S, nose, s) {
  const X = 0.0622, st = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }, seen = new Map();   // (X: the first ring of the file, 21 cm out: ahead of it a round cap that meets the table there with the same slope)
  // place [x, y, z] and normal of the smooth surface for a corner, and how much of it (1 to 0.78 m, 0 from 1.04 m on); every corner is there once for each of its triangles
  const lay = (x0, y0, z0) => {
    const x = -x0 * s, xc = Math.max(x, X), y = y0 * s - nose.yc(xc), z = z0 * s, a = Math.atan2(z, y), th = Math.abs(a) * 180 / Math.PI, r = Math.hypot(y, z), q = nose.r(xc, th); if (x > X && Math.abs(q - r) > 0.05) return null;   // (nothing but the skin)
    if (x < X + 0.01 && r <= q) { const u = r / q, c = 2 - q * 0.004 / (X * (nose.r(X + 0.004, th) - nose.r(X - 0.004, th))), k = X / q * (2 * c * u + 4 * (1 - c) * u * u * u), l = Math.hypot(1, k); return [-X * u * u * (c + (1 - c) * u * u) / s, y0, z0, 1 / l, k * Math.cos(a) / l, k * Math.sin(a) / l, 1]; }
    const f = 1 - st((x - 0.78) / 0.26), n = nose.normal(xc, th), d = (q - r) * f / s; return [x0, y0 + Math.cos(a) * d, z0 + Math.sin(a) * d, n[0], n[1], a < 0 ? -n[2] : n[2], f];
  };
  for (let i = 0; i < S.n * 3; i += 3) {
    if (S.pos[i] * s < -1.04) continue; const k = S.pos[i] + ',' + S.pos[i + 1] + ',' + S.pos[i + 2]; let e = seen.get(k); if (e === undefined) seen.set(k, e = lay(S.pos[i], S.pos[i + 1], S.pos[i + 2])); if (!e) continue;
    const m = [0, 1, 2].map(j => S.nrm[i + j] + (e[3 + j] - S.nrm[i + j]) * e[6]), w = Math.hypot(...m) || 1; for (let j = 0; j < 3; j++) { S.pos[i + j] = e[j]; S.nrm[i + j] = m[j] / w; }
  }
}
