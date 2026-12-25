// Letters for the signs, for the characters painted on the pavement and for the row letters on the hangars (phase 4, W3; docs/phase4_design.md 6.2). Node-pure.
// The shapes are the FAA's own (data/signs/glyphs.js, traced from AC 150/5345-44L and AC 150/5340-1M): no font of the computer, no picture.
//
//   text(str, height, { set = 'D' }) -> { width, height, pos: [x, y, ...], idx: [...] }     triangles in the plane, x to the right from 0, y up from the base line;
//                                                                                          triangles run counter-clockwise seen from the reader
//   rings(str, height, { set }) -> { width, glyphs: [{ ch, x, rings: [[[x, y], ..], ..] }] }  the outlines (first ring outside, the others holes)
//   widthOf(str, height, { set })
//
// gap: one gap between all characters (in letter heights) instead of the FAA's table.
// set 'D' letters and numerals of the small signs, 'C' numerals of the distance signs, 'P' characters on the pavement (tall and narrow).
// Arrows: '\u2190' left, '\u2191' up, '\u2192' right, '\u2193' down, '\u2196' '\u2197' '\u2198' '\u2199' the slants; '-' dash, '\u00b7' dot, ' ' a gap of half a letter height.
import { GLYPH_TABLE } from '../../data/signs/glyphs.js';
import { earcut } from './earcut.js';

const TURN = { '\u2191': 0, '\u2197': 45, '\u2192': 90, '\u2198': 135, '\u2193': 180, '\u2199': 225, '\u2190': 270, '\u2196': 315 };   // clockwise from up
export const isArrow = (ch) => TURN[ch] !== undefined;
// gap between two characters in twelfths of the letter height (AC 150/5345-44L Table A-1; the same shares hold for the other sizes): by the character before and the group of the one after
const G1 = 'BDEFHIKLMNPRU15', G2 = 'CGOQSXZ236890';                                    // everything else (A J T V W Y 4 7): third group
const ROW = {}; for (const [chars, g] of [['ALTVWY47', [2.25, 2.25, 0.75]], ['BDGPRS2356890', [2.8125, 2.25, 2.25]], ['CEFKXZ', [2.25, 2.25, 1.5]], ['HIJMNOQU1', [2.8125, 2.8125, 2.25]]]) for (const c of chars) ROW[c] = g;
const GAP_SYMBOL = 2.75;                                                                 // to a dash, a dot or an arrow (Figure A-5 note 3)
const plain = (c) => ROW[c] !== undefined;
export function gapBetween(a, b) { if (a === ' ' || b === ' ') return 0; if (!plain(a) || !plain(b)) return GAP_SYMBOL / 12; return ROW[a][G1.includes(b) ? 0 : G2.includes(b) ? 1 : 2] / 12; }

const cache = new Map();
/** One character at height 1: { w, rings } */
export function glyph(ch, set = 'D') {
  const k = set + ch; if (cache.has(k)) return cache.get(k); const T = GLYPH_TABLE[set]; let out = null;
  if (ch === ' ') out = { w: 0.5, rings: [] };
  else {
    const turn = TURN[ch], src = T[turn !== undefined ? '^' : ch === '\u00b7' ? '.' : ch] || (turn !== undefined ? GLYPH_TABLE.D['^'] : null); if (!src) throw new Error('no glyph for ' + ch + ' in set ' + set);
    let R = src.slice(1).map(r => { const q = []; for (let i = 0; i < r.length; i += 2) q.push([r[i] / 1000, r[i + 1] / 1000]); return q; });
    if (turn) {
      let ax = 1e9, bx = -1e9, ay = 1e9, by = -1e9; for (const p of R[0]) { ax = Math.min(ax, p[0]); bx = Math.max(bx, p[0]); ay = Math.min(ay, p[1]); by = Math.max(by, p[1]); }
      const cx = (ax + bx) / 2, cy = (ay + by) / 2, a = turn * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      R = R.map(r => r.map(([x, y]) => [(x - cx) * c + (y - cy) * s, -(x - cx) * s + (y - cy) * c + 0.5]));
    }
    let x0 = 1e9, x1 = -1e9; for (const p of R[0]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
    out = { w: x1 - x0, rings: R.map(r => r.map(([x, y]) => [x - x0, y])) };
  }
  cache.set(k, out); return out;
}
export function rings(str, height, { set = 'D', gap = null } = {}) {
  const out = []; let x = 0, prev = null;
  for (const ch of str) { const g = glyph(ch, set); if (prev !== null) x += (gap === null ? gapBetween(prev, ch) : gap) * height; const x0 = x; if (g.rings.length) out.push({ ch, x: x0, rings: g.rings.map(r => r.map(p => [x0 + p[0] * height, p[1] * height])) }); x += g.w * height; prev = ch; }
  return { width: x, height, glyphs: out };
}
export const widthOf = (str, height, o) => rings(str, height, o).width;
/** Triangles of closed rings (first outside, others holes), counter-clockwise */
export function fill(R) {
  const flat = [], holes = []; R.forEach((r, i) => { if (i) holes.push(flat.length / 2); for (const p of r) flat.push(p[0], p[1]); });
  const t = earcut(flat, holes.length ? holes : undefined), idx = []; for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]], s = (flat[2 * b] - flat[2 * a]) * (flat[2 * c + 1] - flat[2 * a + 1]) - (flat[2 * b + 1] - flat[2 * a + 1]) * (flat[2 * c] - flat[2 * a]); if (Math.abs(s) < 1e-12) continue; if (s > 0) idx.push(a, b, c); else idx.push(a, c, b); }
  return { pos: flat, idx };
}
export function text(str, height, { set = 'D', gap = null } = {}) {
  const T = rings(str, height, { set, gap }), pos = [], idx = [];
  for (const g of T.glyphs) { const F = fill(g.rings), b = pos.length / 2; for (const v of F.pos) pos.push(v); for (const i of F.idx) idx.push(b + i); }
  return { width: T.width, height, pos, idx };
}
/** The outline of a letter grown by d (the thin black edge round the white letters of a red sign): each corner moved along the mean of its two edges' normals */
export function grow(R, d) {
  return R.map(r => r.map((p, i) => { const n = r.length, a = r[(i + n - 1) % n], b = r[(i + 1) % n]; let ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1]; const l = Math.hypot(ux, uy) || 1, m = Math.hypot(vx, vy) || 1; ux /= l; uy /= l; vx /= m; vy /= m;
    let nx = uy + vy, ny = -(ux + vx); const k = Math.hypot(nx, ny); if (k < 1e-6) { nx = uy; ny = -ux; } else { nx /= k; ny /= k; } const c = Math.max(0.5, nx * uy - ny * ux); return [p[0] + nx * d / c, p[1] + ny * d / c]; }));
}
