// Signs of the movement area with their words: 110 on legs (phase 4, W3; docs/phase4_design.md 6.2). The signs painted on the ground are js/live/markings.js.
//   place, length, height     data/signs/signs.js [obs: laser survey of 2019]
//   which way it is read      from the way it stands to [obs, inf where both sides were possible]
//   words                     the rules of AC 150/5340-18H [inf]: they fit the measured length of each sign with the letter widths of AC 150/5345-44L; five direction signs and six
//                             information boards stay without words, nobody can read them
//   make                      AC 150/5345-44L: size 1 (panel 18 in, letters 12 in), distance signs size 4 (panel 48 in, figures 40 in) lit from inside with the lights of 10R/28L; thin black edge
//                             round white letters on red; yellow border on the black location panel, 13/16 in wide, 11/16 in inside; black line of 1 5/16 in between two yellow messages
// Letters are geometry (js/world/glyphs.js). A sign has one face: no return and no photograph shows a second one; its back is a plain dark sheet.
import { Mesh } from '../gl.js';
import { Geo } from '../geom.js';
import { m4 } from '../math.js';
import { SIGNS } from '../../data/signs/signs.js';
import { rings, fill, grow, widthOf } from './glyphs.js';
import { SIGN_VS, SIGN_FS } from '../shaders/signs.js';

const IN = 0.0254, DEG = Math.PI / 180;
export const COLOURS = { L: { field: [0.018, 0.018, 0.02], text: [0.80, 0.50, 0.02] }, M: { field: [0.42, 0.018, 0.022], text: [0.76, 0.76, 0.73] }, Y: { field: [0.80, 0.50, 0.02], text: [0.018, 0.018, 0.02] }, B: { field: [0.018, 0.018, 0.02], text: [0.78, 0.78, 0.75] } };
export const SIZE = { 1: { face: 18 * IN, legend: 12 * IN }, 4: { face: 48 * IN, legend: 40 * IN } };
const FRAME = 0.022, MARGIN = 3.2 * IN;                         // frame round the face; from the panel's edge to the first letter (before it is fitted to the measured length)

/** Where everything of a sign lies: { L (length of the face), h, bottom, panels: [{ type, x0, x1, text, x, k, width }] }, metres, x to the reader's right from the middle. Node-pure */
export function layout(s) {
  const Z = s.kind === 'distance' ? SIZE[4] : SIZE[1], blank = s.kind === 'information', face = blank ? s.top - (s.bottom || 0.25) - 2 * FRAME : Math.min(Z.face, s.top - 0.10), legend = Z.legend * Math.min(1, face / Z.face), set = s.kind === 'distance' ? 'C' : 'D';
  const w = s.panels.map(p => (p[1] ? widthOf(p[1], legend, { set }) : 0)), L = Math.max(s.len - 2 * FRAME, w.reduce((a, b) => a + b, 0) * 0.92 + s.panels.length * 2 * IN), P = s.panels.map((p, i) => (p[1] ? w[i] + 2 * MARGIN : legend * 1.2)), sum = P.reduce((a, b) => a + b, 0), spare = L - sum, words = w.reduce((a, b) => a + b, 0);
  // the measured length is given: what is over goes into the margins, what is missing first out of the margins (to 1 in), then out of the letters (to 92 %); the laser cuts the ends of a short sign, so the rest is length it did not see
  const least = s.panels.length * 2 * IN, m = Math.max((L - words) / (2 * s.panels.length), least / (2 * s.panels.length)), k = words > 0 ? Math.min(1, (L - 2 * m * s.panels.length) / words) : 1, out = []; let x = -L / 2;
  if (words === 0) s.panels.forEach((p) => { const a = L / s.panels.length; out.push({ type: p[0], text: '', x0: x, x1: x + a, x: x + a / 2, k: 1, width: 0 }); x += a; });
  else s.panels.forEach((p, i) => { const a = w[i] * k + 2 * m; out.push({ type: p[0], text: p[1], x0: x, x1: x + a, x: x + m, k, width: w[i] * k }); x += a; });
  return { L, h: face, legend, set, bottom: s.top - face - FRAME, panels: out, spare, blank };
}
/** Triangles of all faces: { pos, nrm, uv, col, extra, idx }, and the bodies as Geo. y(x, z) = ground */
export function signGeometry(y) {
  const F = { pos: [], nrm: [], uv: [], col: [], extra: [], idx: [] }, body = new Geo(), report = [];
  for (const s of SIGNS.signs) {
    const Q = layout(s), a = s.read * DEG, f = [Math.sin(a), -Math.cos(a)], r = [-f[1], f[0]], g0 = y(s.x, s.z), n = [-f[0], 0, -f[1]], depth = s.kind === 'distance' ? 0.30 : 0.20, yb = g0 + Q.bottom, at = (u, v, out = 0) => [s.x + r[0] * u - f[0] * (depth / 2 + out), yb + v, s.z + r[1] * u - f[1] * (depth / 2 + out)];
    const area = (R) => { let t = 0; for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; t += p[0] * q[1] - q[0] * p[1]; } return Math.abs(t) / 2; };
    for (const p of Q.panels) {
      const C = COLOURS[p.type], T = p.text ? rings(p.text, Q.legend, { set: Q.set }) : { glyphs: [] }, W = p.x1 - p.x0, v0 = (Q.h - Q.legend) / 2, map = ([u, v]) => [p.x + u * p.k, v0 + v];
      let ink = 0; for (const g of T.glyphs) g.rings.forEach((R, i) => { ink += (i ? -1 : 1) * area(R.map(map)); }); const edge = p.type === 'L' && p.text ? (13 / 16) * IN : 0, ins = (11 / 16) * IN; if (edge) ink += 2 * edge * (W + Q.h - 4 * ins - 2 * edge);
      const share = Math.min(0.6, ink / (W * Q.h)), mean = C.field.map((c, i) => c * (1 - share) + C.text[i] * share), lit = s.lit ? 1 : 0;
      const put = (P2, tri, col, layer, stroke) => { const b = F.pos.length / 3; for (const q of P2) { F.pos.push(...at(q[0], q[1])); F.nrm.push(...n); F.uv.push(stroke, 0); F.col.push(col[0], col[1], col[2], layer); F.extra.push(mean[0], mean[1], mean[2], lit); } for (let i = 0; i < tri.length; i += 3) F.idx.push(b + tri[i], b + tri[i + 1], b + tri[i + 2]); };
      const rect = (u0, u1, w0, w1, col, layer, stroke) => put([[u0, w0], [u1, w0], [u1, w1], [u0, w1]], [0, 1, 2, 0, 2, 3], col, layer, stroke);
      const stroke = Q.legend * 0.13; rect(p.x0, p.x1, 0, Q.h, C.field, 0, stroke);
      if (edge) { const a0 = p.x0 + ins, a1 = p.x1 - ins, b0 = ins, b1 = Q.h - ins; for (const q of [[a0, a1, b0, b0 + edge], [a0, a1, b1 - edge, b1], [a0, a0 + edge, b0 + edge, b1 - edge], [a1 - edge, a1, b0 + edge, b1 - edge]]) rect(...q, C.text, 1, edge); }
      for (const g of T.glyphs) { const R = g.rings.map(q => q.map(map)), add = (Rg, col, layer) => { const t = fill(Rg), P2 = []; for (let i = 0; i < t.pos.length; i += 2) P2.push([t.pos[i], t.pos[i + 1]]); put(P2, t.idx, col, layer, stroke); }; if (p.type === 'M') add(grow(R, 0.75 * IN), [0.018, 0.018, 0.02], 1); add(R, C.text, 2); }
    }
    for (let i = 1; i < Q.panels.length; i++) if (Q.panels[i].type === 'Y' && Q.panels[i - 1].type === 'Y') { const x = Q.panels[i].x0, w = (1 + 5 / 16) * IN / 2, C = COLOURS.Y, b = F.pos.length / 3; for (const q of [[x - w, 0], [x + w, 0], [x + w, Q.h], [x - w, Q.h]]) { F.pos.push(...at(q[0], q[1])); F.nrm.push(...n); F.uv.push(2 * w, 0); F.col.push(...C.text, 1); F.extra.push(...C.field, s.lit ? 1 : 0); } F.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    // the box: frame, dark back, legs that break off, slab flush with the grass. local x = the reader's right, z = toward the reader
    const M = new Float32Array([r[0], 0, r[1], 0, 0, 1, 0, 0, -f[0], 0, -f[1], 0, s.x, g0, s.z, 1]), hl = Q.L / 2, t0 = Q.bottom, t1 = Q.bottom + Q.h, grey = [0.05, 0.05, 0.052, 1], alu = [0.36, 0.36, 0.35, 1], e = [0.5, 0.2, 0, 0], d2 = depth / 2;
    body.box([-hl - FRAME, t1, -d2], [hl + FRAME, t1 + FRAME, d2 + 0.006], grey, e, M); body.box([-hl - FRAME, t0 - FRAME, -d2], [hl + FRAME, t0, d2 + 0.006], grey, e, M); body.box([-hl - FRAME, t0, -d2], [-hl, t1, d2 + 0.006], grey, e, M); body.box([hl, t0, -d2], [hl + FRAME, t1, d2 + 0.006], grey, e, M);
    body.box([-hl, t0, -d2], [hl, t1, -d2 + 0.01], [0.09, 0.09, 0.095, 1], [0.6, 0, 0, 0], M, ['nz']);
    const legs = Math.max(2, Math.round(Q.L / 0.95) + 1); for (let i = 0; i < legs; i++) { const u = -hl + 0.18 + (Q.L - 0.36) * (Q.L < 0.7 ? 0.5 * i : i / (legs - 1)); body.lathe([[0.075, 0.035], [0.028, 0.045], [0.028, t0 - FRAME]], 6, alu, [0.45, 0.6, 0, 0], m4.mul(M, m4.translate(u, 0, 0))); }
    // the slab lies in the plane of the ground
    { const u = hl + 0.28, v = d2 + 0.30; const P3 = [[-u, -v], [u, -v], [u, v], [-u, v]].map(([a2, b2]) => { const x = s.x + r[0] * a2 + f[0] * b2, z = s.z + r[1] * a2 + f[1] * b2; return [x, y(x, z), z]; }), hh = P3.map(q => q[1]), m0 = (hh[0] + hh[1] + hh[2] + hh[3]) / 4, du = (hh[1] + hh[2] - hh[0] - hh[3]) / 4, dv = (hh[2] + hh[3] - hh[0] - hh[1]) / 4; P3.forEach((q, i) => { q[1] = m0 + (i === 1 || i === 2 ? du : -du) + (i > 1 ? dv : -dv) + 0.035; }); const low = P3.map(p => [p[0], p[1] - 0.12, p[2]]), cc = [0.44, 0.43, 0.40, 1], ce = [0.9, 0, 2, 0]; body.quad(P3[0], P3[1], P3[2], P3[3], cc, ce); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; body.quad(low[i], low[j], P3[j], P3[i], cc, ce); } }
    report.push({ id: s.id, kind: s.kind, k: Math.min(1, ...Q.panels.map(p => p.k)), spare: Q.spare, bottom: Q.bottom });
  }
  return { faces: F, body, report };
}
export function build(ctx) {
  const { R } = ctx, G = signGeometry(ctx.ground.y), F = G.faces, d = { pos: new Float32Array(F.pos), nrm: new Float32Array(F.nrm), uv: new Float32Array(F.uv), col: new Float32Array(F.col), extra: new Float32Array(F.extra), idx: new Uint32Array(F.idx) }, bb = G.body.data();
  R.addProgram('sign', SIGN_VS, SIGN_FS);
  const lit = () => { const L = ctx.fieldLights; if (!L) return { uLit: 0 }; L.tick(); return { uLit: 0.62 * L.eye()[2] * L.level('distance signs') }; };
  const items = [{ mesh: new Mesh(d), prog: 'sign', bbox: bb.bbox, castShadow: false, uniforms: lit }, { mesh: new Mesh(bb), prog: 'obj', model: m4.ident(), bbox: bb.bbox, castShadow: true, shadowMaxCascade: 2, uniforms: { uEmissiveBoost: 1 } }];
  const by = {}; for (const s of SIGNS.signs) { const k = by[s.kind] || (by[s.kind] = { n: 0, words: 0 }); k.n++; if (s.text_src !== 'unknown') k.words++; }
  return { items, stats: { tris: { faces: F.idx.length / 3, bodies: bb.idx.length / 3 } }, inventory: Object.entries(by).map(([k, v]) => ({ element: 'signs: ' + k, count: v.n, with_words: v.words, src: 'place, length, height obs (laser survey 2019); words inf (AC 150/5340-18H)' })) };
}
export const ABOUT = [
  { what: 'Signs', src: 'mixed', text: 'All 110 signs stand where the laser survey of 2019 found them, with their measured length and height. The words follow the FAA\'s rules and fit those lengths; they were not read on site (inf). Eleven stand blank, five direction signs and six information boards: nobody knows their words.' }];
