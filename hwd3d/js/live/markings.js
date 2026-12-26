// HWD paint: every line and mark on the pavement as geometry (never a picture). Runway marks (FAA AC 150/5340-1M Chg 1, measured on NAIP 2024 and on the laser picture of 2019),
// taxi lines, lead lines, taxiway and ramp edges, the boundary of the movement area, vehicle roads, helicopter ramp, apron lines, tie-down tees, hold bars, painted signs and single marks.
// Phase 4 (W3; docs/phase4_design.md 6.4). Data: data/signs/marks.js, data/signs/signs.js (painted signs), made by tools/signs/build_data.py. Began as a fork of sfo3d/js/live/markings.js @ a967f9b.
//
// One program, two kinds of geometry:
//  - ribbons: a line with a PROFILE, the pattern across and along it worked out in the fragment shader as the share of the pixel that the paint covers (box filter over the pixel's footprint).
//    So a double line costs as much as a single one, and dashes and rungs melt into their mean before they get smaller than a pixel. The ribbon is widened by 0.75 pixel to each side, taken ACROSS
//    THE PROJECTED LINE (SFO's cure, their commit 0f41439b: taken in the ground plane, a line that crosses the view was far under a pixel high from a low camera and broke into pieces: R-005).
//  - areas (letters, arrows, fields): triangles, cut along the mesh of the ground.
// Everything lies on the drawn ground: lines are cut where it bends (site.drape), areas at every edge of its triangles (site.field), LIFT above it; tools/signs/test_signs.mjs holds it to 1 to 4 cm.
// `tone` = the share of the paint that is still there: fresh on the vehicle roads (painted again before 2024), worn on the old aprons [inf, set against NAIP 2024].
//
// Every dimension of the runway marks cites AC 150/5340-1M (Chg 1, 12/23/2020; the full AC is in refs/cache/local/faa/, paras 2.8, 2.9.1 and 3.3.4.1 are also committed in
// refs/cache/faa/ac150_5340_1m_chg1_p52-54_63.pdf). Re-read on 2026-11-13 against the full AC: Table 2-1 / 2-2 / 2-4, paras 2.3-2.9 and 3.3.4, Figures A-1, A-2, A-6, A-7, A-8, A-10 and A-13. Where
// the paint differs from the figures, the measured value is used (END_PAINT_OBS below). Feet are converted with FT = 0.3048 (geo.js). Where the AC leaves a choice, the inventory record says so.
import { Mesh } from '../gl.js';
import { FT, RWY_ENDS, RWY_DATA, RWY_PAIRS, rwyAxis, thrDispM } from '../geo.js';
import { earcut } from '../world/earcut.js';
import { rings, widthOf } from '../world/glyphs.js';
import { MARKS } from '../../data/signs/marks.js';
import { SIGNS } from '../../data/signs/signs.js';

const IN = 0.0254, DEG = Math.PI / 180;
export const LIFT = 0.025;    // paint above the ground surface (m); a polygon offset in the render item besides
const SEG = 8;                // longest piece of a line (m)
// paint albedo (linear): white; yellow FS 33538; the red of the hold signs, the black of contrast fields and the blue of the compass rose [inf]
export const WHT = [0.80, 0.80, 0.78], YEL = [0.85, 0.6, 0.06], PALE = [0.78, 0.66, 0.30], RED = [0.46, 0.035, 0.03], BLK = [0.022, 0.022, 0.024], BLU = [0.16, 0.28, 0.46], ORG = [0.80, 0.36, 0.03];
const COLOUR = { white: WHT, yellow: YEL, pale: PALE, black: [0.075, 0.075, 0.08] };
const TONE_RWY = 0.86;        // runway marks: NASR says "good"
export const PROFILE = { line: 0, double: 1, boundary: 2, zipper: 3, enhanced: 4, bar: 5, ladder: 6 };
// how the kinds of data/signs/marks.js look: tone [inf, against NAIP 2024], and which paint lies on top where two meet (order of the list)
const LOOK = [
  [/^vehicle road/, 0.97], [/^old line painted black/, 0.38], [/^old taxi line/, 0.22], [/^apron: box with a cross/, 0.2], [/^taxi line/, 0.80], [/^lead line/, 0.84], [/^taxiway edge/, 0.74], [/^run-up pad/, 0.55], [/^ramp edge/, 0.70], [/^movement area/, 0.82], [/^helicopter lane/, 0.80], [/^helicopter ramp/, 0.72],
  [/^walkway/, 0.86], [/^car park/, 0.78], [/^apron: pale line/, 0.34], [/^apron: .*(NE pad)/, 0.92], [/^apron/, 0.66], [/^enhanced/, 0.95], [/^run-up bar/, 0.60]];
const toneOf = (kind) => (LOOK.find(l => l[0].test(kind)) || [0, 0.75])[1];

export const PAINT_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
uniform float uPxScale; // world size of one pixel at unit distance
out vec3 vWP; out vec4 vCol; out vec4 vPat; flat out vec4 vFix;
void main(){
  // ribbons: aNrm.xz = perpendicular (longer at corners), aNrm.y = painted part of a period, aUV = (profile, rise of the ground across the line), aExtra = (half width, side -1 left / +1 right, metres along, period (0 = none));
  // areas: aExtra.x < 0 (drawn as given)
  vec3 wp = aPos; vPat = vec4(0.0); vFix = vec4(-1.0);
  if (aExtra.x >= 0.0) {
    vec3 toC = uCamPos - aPos; float dist = max(length(toC), 1e-2); vec3 vd = toC / dist; vec2 n = normalize(aNrm.xz);
    // how much smaller the line's width gets in its own picture: height of the view over its angle to the line
    float dv = vd.x * n.y - vd.z * n.x, fore = clamp(abs(vd.y) / sqrt(max(1.0 - dv * dv, 1e-6)), 0.012, 1.0);
    float o = aExtra.y * (aExtra.x + min(dist * uPxScale * 0.75 / fore, 12.0));
    wp = aPos + vec3(aNrm.x * o, aUV.y * o, aNrm.z * o);
    vPat = vec4(o, aExtra.z, 0.0, 0.0); vFix = vec4(floor(aUV.x + 0.5), 2.0 * aExtra.x, aExtra.w, aNrm.y);
  }
  vWP = wp; vCol = aCol;
  emitClip(wp, wp);
}`;
export const PAINT_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vWP; in vec4 vCol; in vec4 vPat; flat in vec4 vFix;
// share of the pixel [x - f/2, x + f/2] that the strip [a, b] covers
float strip(float x, float f, float a, float b){ return clamp((min(b, x + 0.5 * f) - max(a, x - 0.5 * f)) / f, 0.0, 1.0); }
// share of the pixel that a row of dashes covers: D painted of every P, one starts at 0
float dashInt(float x, float P, float D){ float k = floor(x / P); return k * D + min(x - k * P, D); }
float dashes(float x, float f, float P, float D){ return P > 0.0 ? clamp((dashInt(x + 0.5 * f, P, D) - dashInt(x - 0.5 * f, P, D)) / f, 0.0, 1.0) : 1.0; }
const float LN = 0.15;        // a 6 inch line
void main(){
  vec3 wp = vWP; vec3 V = uCamPos - wp; float dist = length(V); V /= dist;
  float mark = 1.0, field = 1.0;
  if (vFix.x > -0.5) {
    float v = vPat.x, s = vPat.y, fv = max(length(vec2(dFdx(v), dFdy(v))), 1e-3), fs = max(length(vec2(dFdx(s), dFdy(s))), 1e-3), W = vFix.y, h = 0.5 * W, P = vFix.z, D = vFix.w; int K = int(vFix.x) % 10; bool blk = vFix.x > 9.5;
    if (K == 0) mark = strip(v, fv, -h, h) * dashes(s, fs, P, D);
    else if (K == 1) mark = (strip(v, fv, -h, -h + LN) + strip(v, fv, h - LN, h)) * dashes(s, fs, P, D);
    else if (K == 2) mark = strip(v, fv, -h, -h + LN) + strip(v, fv, h - LN, h) * dashes(s, fs, P, D);                             // solid left, dashed right
    else if (K == 3) mark = strip(v, fv, -h, 0.0) * dashes(s, fs, 4.0 * W, 2.0 * W) + strip(v, fv, 0.0, h) * dashes(s + 2.0 * W, fs, 4.0 * W, 2.0 * W);   // blocks of 1.2 x 0.3 m set against each other
    else if (K == 4) mark = strip(v, fv, -0.5 * LN, 0.5 * LN) + (strip(v, fv, -h, -h + LN) + strip(v, fv, h - LN, h)) * dashes(s, fs, P, D);
    else if (K == 5) { float u = W / 7.0; mark = strip(v, fv, -h, -h + u) + strip(v, fv, -h + 2.0 * u, -h + 3.0 * u) + (strip(v, fv, h - 3.0 * u, h - 2.0 * u) + strip(v, fv, h - u, h)) * dashes(s, fs, P, D); }
    else { float r = strip(v, fv, -h, -h + 0.22) + strip(v, fv, h - 0.22, h); mark = r + (1.0 - min(r, 1.0)) * strip(v, fv, -h, h) * dashes(s, fs, P, D); }
    mark = min(mark, 1.0); field = blk ? max(mark, strip(v, fv, -h, h)) : mark;
  }
  // worn paint: the share vCol.a of it is left, gone in patches of a metre and in specks (no source for its state but the photographs)
  float worn = 0.6 * texture(uNoise, wp.xz * 0.61).b + 0.25 * texture(uNoise, wp.xz * 0.093).b + 0.15 * texture(uNoise, wp.xz * 2.7).r, t = 0.74 - 0.48 * vCol.a;
  float left = mix(0.30 + 0.55 * vCol.a, 1.0, smoothstep(t - 0.10, t + 0.10, worn));
  float a = field * left * (1.0 - smoothstep(4000.0, 8000.0, dist));
  if (a < 0.003) discard;
  vec3 N = vec3(0, 1, 0);
  float sh = getShadowGround(wp, N, dist) * cloudShadow(wp);
  vec3 alb = mix(vec3(0.022), vCol.rgb * (0.86 + 0.14 * texture(uNoise, wp.xz * 0.23).r) * (0.9 + 0.1 * texture(uNoise, wp.xz * 0.011).b), clamp(mark / max(field, 1e-4), 0.0, 1.0));
  vec3 col = shadePBR(alb, N, V, 0.6, 0.0, sh, skyOpen(wp), 0.6);
  col = applyFog(col, wp);
  writeOut(col, wp, a);
}`;

// ------------------------------------------------------------------ geometry accumulator
export function polyLen(p) { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; }
const lerp = (a, b, t) => a + (b - a) * t;
class Paint {
  // site: groundY, drape (lines), field (the mesh of the measured ground; null on the old one)
  constructor(site) { this.gy = site.groundY; this.site = site; this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.ext = []; this.idx = []; this.tris = 0; this.breaks = []; }
  /** A mark that no yellow line runs over (AC 150/5340-1M 4.2.3: the centre line of a taxiway is interrupted for the runway markings) */
  keepClear(ring, holes = []) { this.breaks.push({ ring, holes, bb: bounds(ring) }); }
  y(x, z) { return this.gy(x, z) + LIFT; }
  /** A line. o: { w over all, profile, colour, tone, dash: [period, painted], s0: metres along at the first point, black: contrast paint in the gaps, off: shift to the right (m) } */
  ribbon(pts, o = {}) {
    if (o.off) pts = shift(pts, o.off);
    pts = split(this.site.drape ? this.site.drape(pts, 0.004) : pts, SEG); if (pts.length < 2) return;
    const n = pts.length, hw = (o.w || 0.15) / 2, prof = (PROFILE[o.profile || 'line'] || 0) + (o.black ? 10 : 0), P = o.dash ? o.dash[0] : 0, D = o.dash ? o.dash[1] : 0, C = o.colour || YEL, tone = o.tone ?? 0.8, base = this.pos.length / 3; let s = o.s0 || 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i], u = (q, r) => { const x = r[0] - q[0], z = r[1] - q[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; }, u1 = i ? u(pts[i - 1], p) : u(p, pts[1]), u2 = i < n - 1 ? u(p, pts[i + 1]) : u1;
      let nx = -(u1[1] + u2[1]), nz = u1[0] + u2[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; { const k = 1 / Math.max(0.5, -u1[1] * nx + u1[0] * nz); nx *= k; nz *= k; }   // the true corner of the two pieces, however long each of them is
      if (i > 0) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const h = Math.max(hw, 0.25), y0 = this.gy(p[0], p[1]), yr = this.gy(p[0] + nx * h, p[1] + nz * h), yl = this.gy(p[0] - nx * h, p[1] - nz * h), rise = (yr - yl) / (2 * h), mid = Math.max(y0, (yr + yl) / 2);   // over a ridge the ribbon lies on its top
      for (const side of [-1, 1]) { this.pos.push(p[0], mid + LIFT, p[1]); this.nrm.push(nx, D, nz); this.uv.push(prof, rise); this.col.push(C[0], C[1], C[2], tone); this.ext.push(hw, side, s, P); }
    }
    for (let i = 0; i < n - 1; i++) { const a = base + i * 2; this.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); this.tris += 2; }
  }
  /** A filled area with holes; cut along the triangles of the ground */
  poly(outer, color, holes = [], tone = 0.8) {
    const flat = [], hi = []; for (const p of outer) flat.push(p[0], p[1]); for (const h of holes) { hi.push(flat.length / 2); for (const p of h) flat.push(p[0], p[1]); }
    const tri = earcut(flat, hi.length ? hi : undefined), F = this.site.field, put = (q) => {
      const b = this.pos.length / 3; for (const p of q) { this.pos.push(p[0], this.y(p[0], p[1]), p[1]); this.nrm.push(0, 0, 0); this.uv.push(0, 0); this.col.push(color[0], color[1], color[2], tone); this.ext.push(-1, 0, 0, 0); }
      for (let i = 1; i < q.length - 1; i++) { this.idx.push(b, b + i, b + i + 1); this.tris++; } };
    for (let i = 0; i < tri.length; i += 3) { const T = [tri[i], tri[i + 1], tri[i + 2]].map(k => [flat[2 * k], flat[2 * k + 1]]); if (F && T.every(p => F.inside(p[0], p[1]))) onMesh(F, T, put); else for (const q of small(T, SEG)) put(q); }
  }
  disc(x, z, r, color, tone, n = 40) { this.poly(ringPts(x, z, r, n), color, [], tone); }
  circle(x, z, d, w, o) { const r = (d - w) / 2, p = ringPts(x, z, r, Math.max(20, Math.ceil(r * 7))); p.push(p[0]); this.ribbon(p, { ...o, w }); }
  /** The stretches of a line of half width hw that touch none of those marks: [{ pts, s: metres along to the first point }]. A stub under 1 m that a cut leaves is not drawn */
  clearOf(pts, hw) {
    const b = bounds(pts), B = this.breaks.filter(q => q.bb[0] < b[2] + hw && q.bb[2] > b[0] - hw && q.bb[1] < b[3] + hw && q.bb[3] > b[1] - hw); if (!B.length) return [{ pts, s: 0 }];
    const hit = (x, z) => B.some(q => x > q.bb[0] && x < q.bb[2] && z > q.bb[1] && z < q.bb[3] && within(x, z, q.ring) && !q.holes.some(h => within(x, z, h))), out = [], P = split(pts, 0.05), own = new Set(pts.map(p => `${p[0].toFixed(4)},${p[1].toFixed(4)}`)); let run = [], s = 0, s0 = 0, cut = false;
    const end = () => { if (run.length > 1) out.push({ pts: run.filter((p, i) => !i || i === run.length - 1 || own.has(`${p[0].toFixed(4)},${p[1].toFixed(4)}`)), s: s0 }); run = []; };      // (the corners of the line itself, and the two ends)
    P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], c = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / l * hw, nz = (c[0] - a[0]) / l * hw; if (i) s += Math.hypot(p[0] - a[0], p[1] - a[1]);
      if (hit(p[0], p[1]) || hit(p[0] + nx, p[1] + nz) || hit(p[0] - nx, p[1] - nz)) { cut = true; end(); } else { if (!run.length) s0 = s; run.push(p); } }); end();
    return cut ? out.filter(q => polyLen(q.pts) >= 1) : [{ pts, s: 0 }];
  }
  data() { return { pos: new Float32Array(this.pos), nrm: new Float32Array(this.nrm), uv: new Float32Array(this.uv), col: new Float32Array(this.col), extra: new Float32Array(this.ext), idx: new Uint32Array(this.idx) }; }
  bbox() { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < this.pos.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], this.pos[i + k]); b[k + 3] = Math.max(b[k + 3], this.pos[i + k]); } b[1] -= 1; b[4] += 1; return b; }
}
/** The stretches of a line that lie on asphalt or concrete; a closed way is asphalt, too */
function onPavement(site, pts) { if (!site.surface) return [pts]; const out = []; let run = []; for (const p of split(pts, 0.5)) { if (site.surface(p[0], p[1]) !== 'grass') run.push(p); else { if (run.length > 2) out.push(run); run = []; } } if (run.length > 2) out.push(run); return out; }
const bounds = (r) => [Math.min(...r.map(p => p[0])), Math.min(...r.map(p => p[1])), Math.max(...r.map(p => p[0])), Math.max(...r.map(p => p[1]))];
const within = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const ringPts = (x, z, r, n) => Array.from({ length: n }, (_, k) => { const a = k / n * 2 * Math.PI; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
function split(pts, maxL) {
  const out = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-4) continue; const n = Math.max(1, Math.ceil(L / maxL)); for (let k = 1; k <= n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]); }
  return out;
}
// a line moved to the right (+) of its own direction
export function shift(pts, d) { return pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / l * d, p[1] + (b[0] - a[0]) / l * d]; }); }
// a convex area cut by a half plane a x + b z >= c
function half(q, a, b, c) { const o = []; for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length], u = a * p[0] + b * p[1] - c, v = a * r[0] + b * r[1] - c; if (u >= 0) o.push(p); if ((u > 0 && v < 0) || (u < 0 && v > 0)) { const t = u / (u - v); o.push([lerp(p[0], r[0], t), lerp(p[1], r[1], t)]); } } return o; }
function onMesh(F, T, put) {
  const i0 = Math.floor((Math.min(T[0][0], T[1][0], T[2][0]) - F.x0) / F.step), i1 = Math.floor((Math.max(T[0][0], T[1][0], T[2][0]) - F.x0) / F.step), j0 = Math.floor((Math.min(T[0][1], T[1][1], T[2][1]) - F.z0) / F.step), j1 = Math.floor((Math.max(T[0][1], T[1][1], T[2][1]) - F.z0) / F.step);
  for (let j = j0; j <= j1; j++) { const z = F.z0 + j * F.step, R = half(half(T, 0, 1, z), 0, -1, -z - F.step); if (R.length < 3) continue;
    for (let i = i0; i <= i1; i++) { const x = F.x0 + i * F.step, C = half(half(R, 1, 0, x), -1, 0, -x - F.step); if (C.length < 3) continue;
      for (const s of [1, -1]) { const q = half(C, s, -s, s * (x - z)); if (q.length > 2 && area(q) > 1e-5) put(q); } } }
}
const area = (q) => { let a = 0; for (let i = 0; i < q.length; i++) { const p = q[i], r = q[(i + 1) % q.length]; a += p[0] * r[1] - r[0] * p[1]; } return Math.abs(a) / 2; };
function small(T, L) { const e = [0, 1, 2].map(i => Math.hypot(T[i][0] - T[(i + 1) % 3][0], T[i][1] - T[(i + 1) % 3][1])), k = e.indexOf(Math.max(...e)); if (e[k] <= L) return [T]; const a = T[k], b = T[(k + 1) % 3], c = T[(k + 2) % 3], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return [...small([a, m, c], L), ...small([m, b, c], L)]; }

// ------------------------------------------------------------------ runway designator glyphs (AC Figure A-6)
// In feet, box 20 ft wide x 60 ft high (Fig. A-6 note 2: 60 ft high, 20 ft wide, vertical stroke 5 ft, horizontal
// stroke 10 ft, diagonal stroke 5 ft); x to the pilot's right, y away from the threshold. Each glyph = [outer, holes].
// The stroke layout of 0, 2, 8, L, R and the two-digit "1" (7 ft wide: 5 ft stem + 2 ft flag, Fig. A-6 and Painting
// Note 2 "Numeral 1 is 7 feet wide") follows Fig. A-6. The 2, the 8 and the R are the figures as painted, measured on the laser picture of 2019 to 0.3 ft
// (data/signs/marks.js runway_figures, obs); 1, 0 and L agree with the drawing.
const R4 = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const FIG = MARKS.runway_figures.glyphs;
export const GLYPHS = {
  '0': { w: 20, parts: [[R4(0, 0, 20, 60), [R4(5, 10, 15, 50)]]] },
  '1': { w: 7, parts: [[[[2, 0], [7, 0], [7, 60], [2, 60], [0, 57], [0, 50], [2, 50]], []]] },
  '2': { w: 20, parts: [[FIG['2'].outline, []]] },
  '8': { w: 20, parts: [[FIG['8'].outline, FIG['8'].holes]] },
  'L': { w: 20, parts: [[R4(0, 0, 5, 60), []], [R4(5, 0, 20, 10), []]] },
  'R': { w: 20, parts: [[FIG.R.outline, FIG.R.holes]] },
};

// ------------------------------------------------------------------ runway markings
// Per-end facts beyond NASR (marking type PIR / NPI, displaced thresholds): what precedes each runway end, read on
// NAIP 2024 (out/phase1/crop_2024_<end>_end.png, 0.2 m crops; docs/phase2_world.md section 4):
//   10R, 28L: paved aligned taxiway area before the runway end with a yellow demarcation bar and 4 yellow arrowheads
//             (AC Fig. A-10 case: "aligned taxiway preceding a displaced threshold");
//   10L:      paved area before the end with a white threshold bar at the end and 3 yellow arrowheads (Fig. A-8 case);
//   28R:      a perpendicular taxiway at the end, no threshold bar.
export const END_SCHEME = {
  '10R': { preceded: 'aligned_taxiway', src: 'obs', evidence: 'NAIP 2024 crop 10R end: yellow bar at the runway end, 4 yellow arrowheads on the paved area before it' },
  '28L': { preceded: 'aligned_taxiway', src: 'obs', evidence: 'NAIP 2024 crop 28L end: yellow bar at the runway end, 4 yellow arrowheads on the paved area before it' },
  '10L': { preceded: 'aligned_taxiway', src: 'obs', evidence: 'NAIP 2024 crop 10L end: white threshold bar at the end, 3 yellow arrowheads on the paved area before it' },
  '28R': { preceded: 'none', src: 'obs', evidence: 'NAIP 2024 crop 28R end: threshold stripes, no bar; a taxiway crosses at the end' },
};
// Per-end deviations of the painted layout from the AC 150/5340-1M standard figures, measured on NAIP 2024 (0.6 m pixels)
// along the runway axes with dev/measure_paint.py and dev/naip_compare.py (out/phase2/naip_paint_measure.json,
// out/phase2/cmp_rwy*_end.png; docs/phase2_world.md section 4). Values in ft; every one is [obs], +-2 ft.
//   stripeStartFt: threshold stripes start (AC 2.5.3 Location: 20 ft; the superseded practice was 30 ft when a threshold bar is
//                  painted, AC 2.5.3 "Previously ... increased to 30 feet"). 10L: white run 27.9-178.1 ft -> 30 ft; the
//                  designation and the first centreline stripe follow it (+10 ft; NAIP: L foot at 217.8-228.2 ft).
//   letterFt, numberFt, centreFt: base of the letter and of the number, start of the first centre line stripe (laser picture 2019, +-0.3 ft; 28R's centre line follows its number, inf).
//   aimLenFt:      aiming point length (AC 2.6.5 item 1: 150 ft for >= 4,200 ft between thresholds, else 100 ft; HWD
//                  10R/28L has 5,694 - 826 - 676 = 4,192 ft, so the AC rule gives 100 ft). NAIP: 10R 1,018.9-1,169.5 ft,
//                  28L 1,020.1-1,171.6 ft -> both painted 150 ft long.
//   arrowTipFt:    last displaced-area centreline arrow tip before the threshold (AC Fig. A-7: 100 ft before the threshold
//                  stripes = 80 ft). NAIP head runs: 10R tip ~83 ft (AC kept), 28L ~67 ft (70 ft on the laser picture, taken), 200 ft pitch on both.
//   edgeStartFt:   where the edge stripes begin from the runway end (AC 2.8.5: full length). 28R: a taxiway crosses at
//                  the end and NAIP shows the stripes from the threshold-stripe start (~20 ft).
//   tdz:           the touchdown-zone groups as painted, [start ft from the threshold, bars per side] (fix round 1). NAIP
//                  2024 and 2022, white runs sampled along the axis at the inner / outer bar offsets (+-11.9 m, +-15.3 m):
//                  10R 516-593 ft (3-bar), 1,519-1,595 ft inner bar only (1-bar pair), 2,019-2,095 ft both (2-bar pair);
//                  28L 520-596 ft (3-bar), 1,520-1,596 ft both (2-bar pair). The AC 2.7.3.1 900-ft no-marking rule (from
//                  the midpoint, 2,096 ft) would leave only the 3-bar groups - the paint does not follow it.
export const END_PAINT_OBS = {
  '10R': { aimLenFt: 150, tdz: [[520, 3], [1520, 1], [2020, 2]] },
  '28L': { aimLenFt: 150, arrowTipFt: 70, tdz: [[520, 3], [1520, 2]] },
  '10L': { stripeStartFt: 29.2, letterFt: 219, numberFt: 299, centreFt: 399.4 },
  '28R': { stripeStartFt: 21.8, letterFt: 212, numberFt: 292, centreFt: 392, edgeStartFt: 20 },
};

// arrowheads across a runway (Fig. A-7 / A-8 chart): count and spacing by runway width W (ft)
function arrowheadRow(Wft) {
  if (Wft >= 100) return { n: 4, pitch: Wft / 4 };   // spacing W/4, to the edge W/8
  if (Wft >= 60) return { n: 3, pitch: Wft / 3 };    // W/3, W/6
  return { n: 2, pitch: Wft / 2 };                   // W/2, W/4
}
// arrowhead chevron (Fig. A-7 detail): 45 ft long, 15 ft across the rear, prong stroke 3 ft; tip at (tip, c), pointing
// +along; returns 2 quads in (along, across) feet
function chevron(tip, c) {
  const L = 45, hw = 7.5, s = 3;
  const t = s * Math.hypot(L, hw) / L;   // across-offset of a prong's inner edge (3 ft measured perpendicular to the prong)
  const apexIn = tip - t * L / hw;       // where the inner edges of the two prongs meet on the axis
  // each prong: rear outer corner, tip, inner apex, rear inner corner
  return [
    [[tip - L, c + hw], [tip, c], [apexIn, c], [tip - L, c + hw - t]],
    [[tip - L, c - hw], [tip - L, c - hw + t], [apexIn, c], [tip, c]],
  ];
}

/**
 * Runway marking geometry for both HWD runways. Returns the inventory (one record per element) used by the docs and
 * the dev page. groundY from the site model.
 */
export function buildRunwayPaint(P) {
  const inv = [];
  const rec = (end, el, n, ac, src, extra = {}) => inv.push({ end, element: el, count: n, ac, src, ...extra });
  for (const [a, b] of RWY_PAIRS) {
    const id = `${a}/${b}`; const D = RWY_DATA[id]; const Wft = D.widthFt; const W = Wft * FT, hw = W / 2;
    const L = rwyAxis(a).length;
    const prec = RWY_ENDS[a].marking === 'PIR';
    const edgeW = (Wft >= 100 ? 36 : 18) * IN;          // 2.8.5: min 36 in for runways >= 100 ft wide, 18 in otherwise
    const clW = (prec ? 36 : 18) * IN;                  // 2.4.5 item 2: 36 in precision, 18 in non-precision
    const th = { [a]: thrDispM(a), [b]: thrDispM(b) };  // surveyed displacement (m) from each end
    // runway-local helper from end `e` (along from that end, across + = right of a pilot landing on e)
    const AX = { [a]: rwyAxis(a), [b]: rwyAxis(b) };
    const W2 = (e, al, ac) => { const A = AX[e]; return [A.origin[0] + al * A.dir[0] + ac * A.right[0], A.origin[1] + al * A.dir[1] + ac * A.right[1]]; };
    // a rectangle is a ribbon along its longer side, so that its edges stay smooth and thin ones stay whole from far away
    // every white mark but the stripes along the edges breaks the yellow lead lines: on the laser picture of 2019 stripes, bars, letters, figures and arrows lie whole over them [obs]
    const rect = (e, al0, al1, ac0, ac1, col, over = true) => { const o = { colour: col, tone: TONE_RWY }; if (col === WHT && over) P.keepClear([W2(e, al0, ac0), W2(e, al1, ac0), W2(e, al1, ac1), W2(e, al0, ac1)]);
      if (al1 - al0 >= ac1 - ac0) P.ribbon([W2(e, al0, (ac0 + ac1) / 2), W2(e, al1, (ac0 + ac1) / 2)], { ...o, w: ac1 - ac0 }); else P.ribbon([W2(e, (al0 + al1) / 2, ac0), W2(e, (al0 + al1) / 2, ac1)], { ...o, w: al1 - al0 }); };
    const polyFt = (e, base, pts, col, holes = []) => { const R = pts.map(([u, v]) => W2(e, base + u * FT, v * FT)), H = holes.map(h => h.map(([u, v]) => W2(e, base + u * FT, v * FT))); if (col === WHT) P.keepClear(R, H); P.poly(R, col, H, TONE_RWY); };
    // --- edge stripes (2.8): outer edge on the runway edge, the full length incl. the displaced areas (2.8.5 item 1)
    const eA = ((END_PAINT_OBS[a] || {}).edgeStartFt || 0) * FT, eB = ((END_PAINT_OBS[b] || {}).edgeStartFt || 0) * FT;
    for (const s of [-1, 1]) rect(a, eA, L - eB, s > 0 ? hw - edgeW : -hw, s > 0 ? hw : -hw + edgeW, WHT, false);
    rec(id, 'edge stripes', 2, `2.8 (width ${Wft >= 100 ? 36 : 18} in, full length, 2.8.5 item 1)`, 'obs', { note: 'stripes measured on NAIP 2024 / 2022 within 0.12 m of the NASR edges (Phase 1 report section 2)' + (eA || eB ? `; from ${((eA || eB) / FT).toFixed(0)} ft past the ${eA ? a : b} end (NAIP 2024, a taxiway crosses there)` : '') });
    for (const e of [a, b]) {
      const o = e === a ? b : a; const disp = th[e]; const S = END_SCHEME[e];
      // --- threshold bar (2.9.1): 10 ft white, outboard edge on the (displaced) threshold, between the edge markings;
      // required for a displaced threshold or an aligned taxiway before the threshold (2.9.1.2)
      if (disp > 0 || S.preceded === 'aligned_taxiway') { rect(e, disp, disp + 10 * FT, -(hw - edgeW), hw - edgeW, WHT); rec(e, 'threshold bar', 1, '2.9.1.3 / 2.9.1.5 (10 ft, outboard edge on the threshold)', S.src, { evidence: S.evidence }); }
      // --- threshold stripes (2.5): 20 ft from the threshold, 150 ft long, 5.75 ft stripes and gaps, the two central
      // stripes 11.5 ft apart; count from Table 2-2 (12 for 150 ft, 6 for 75 ft)
      const nStr = Wft >= 150 ? 12 : Wft >= 100 ? 8 : Wft >= 75 ? 6 : 4;
      const OB = END_PAINT_OBS[e] || {}; const sS = OB.stripeStartFt || 20;
      for (let k = 0; k < nStr / 2; k++) for (const s of [-1, 1]) { const c0 = (11.5 / 2 + k * 11.5) * FT; rect(e, disp + sS * FT, disp + (sS + 150) * FT, s > 0 ? c0 : -c0 - 5.75 * FT, s > 0 ? c0 + 5.75 * FT : -c0, WHT); }
      rec(e, 'threshold stripes', nStr, `2.5.3 + 2.5.5 + Table 2-2 + Fig. A-1/A-2 (${sS} ft from the threshold, 150 x 5.75 ft, 11.5 ft central gap)`, OB.stripeStartFt ? 'obs' : 'inf', { note: OB.stripeStartFt ? `start ${sS} ft measured on NAIP 2024 (AC: 20 ft; superseded 30-ft practice, 2.5.3)` : 'AC standard layout; NAIP 2024 shows the stripe groups at all four ends, position matched within 1 m (out/phase2/cmp_rwy*_end.png)' });
      // --- designation (2.3 + Fig. A-1 / A-6): letter 210-270 ft, numerals 290-350 ft from the threshold, stacked
      const num = e.replace(/[LRC]$/, ''), let_ = e.slice(num.length);
      if (let_) { const g = GLYPHS[let_]; for (const [o2, hs] of g.parts) polyFt(e, disp + (OB.letterFt || 210) * FT, o2.map(([x, y]) => [y, x - g.w / 2]), WHT, hs.map(h => h.map(([x, y]) => [y, x - g.w / 2]))); }
      { const gs = [...num].map(ch => GLYPHS[ch]); const tot = gs.reduce((s, g) => s + g.w, 0) + 15 * (gs.length - 1); let x0 = -tot / 2;
        for (const g of gs) { for (const [o2, hs] of g.parts) polyFt(e, disp + (let_ ? OB.numberFt || 290 : 210) * FT, o2.map(([x, y]) => [y, x0 + x]), WHT, hs.map(h => h.map(([x, y]) => [y, x0 + x]))); x0 += g.w + 15; } }
      rec(e, `designation ${e}`, 1, `2.3 + Fig. A-1 (stacked: letter from ${OB.letterFt || 210} ft, number from ${OB.numberFt || 290} ft) + Fig. A-6 (60 x 20 ft glyphs, 15 ft numeral spacing)`, 'obs', { note: 'places and the figures 2, 8, R measured on the laser picture of 2019 (+-0.3 ft)' });
      // --- displaced threshold arrows (2.9.2 + Fig. A-7): 4 / 3 arrowheads (W/4 or W/3 apart) with tips 5 ft before
      // the threshold; centreline arrows (80 ft tail 1.5 ft wide + 45 ft head = 120 ft) every 200 ft, the last tip
      // 100 ft before the start of the threshold stripes (= 80 ft before the threshold)
      if (disp > 0) {
        const row = arrowheadRow(Wft);
        for (let k = 0; k < row.n; k++) { const c = (k - (row.n - 1) / 2) * row.pitch; for (const q of chevron(disp / FT - 5, c)) polyFt(e, 0, q, WHT); }
        let nA = 0;
        const tipFt = OB.arrowTipFt || 80;
        for (let tip = disp / FT - tipFt; tip - 120 > 0; tip -= 200) {
          for (const q of chevron(tip, 0)) polyFt(e, 0, q, WHT);
          polyFt(e, 0, [[tip - 120, -0.75], [tip - 40, -0.75], [tip - 40, 0.75], [tip - 120, 0.75]], WHT); nA++;
        }
        rec(e, 'displaced-threshold arrowheads', row.n, 'Fig. A-7 (45 ft, 15 ft wide, 3 ft stroke; tips 5 ft before the threshold; chart: n and spacing by width)', 'inf');
        rec(e, 'displaced-area centreline arrows', nA, `Fig. A-7 (120 ft arrows = 80 ft tail 1.5 ft wide + 45 ft head 15 ft wide, every 200 ft; last tip ${tipFt} ft before the threshold${OB.arrowTipFt ? ' [NAIP 2024; AC 80 ft]' : ''})`, OB.arrowTipFt ? 'obs' : 'inf', { note: 'count and pitch match NAIP 2024 (10R 4, 28L 3)' });
      }
      // --- before the runway end: yellow demarcation bar (2.9.3: 3 ft, on the taxiway, its runway-side edge at the
      // start of the runway, across the paved width) + yellow arrowheads (Fig. A-10 / A-8 chart, tips 5 ft before the
      // bar or the threshold bar)
      if (S.preceded === 'aligned_taxiway') {
        const row = arrowheadRow(Wft);
        if (disp > 0) { rect(e, -3 * FT, 0, -hw, hw, YEL); rec(e, 'demarcation bar', 1, '2.9.3.3 / 2.9.3.5 (3 ft yellow, on the taxiway at the start of the runway)', S.src, { evidence: S.evidence }); }
        const tip0 = (disp > 0 ? -3 : 0) - 5;
        for (let k = 0; k < row.n; k++) { const c = (k - (row.n - 1) / 2) * row.pitch; for (const q of chevron(tip0, c)) polyFt(e, 0, q, YEL); }
        rec(e, 'yellow arrowheads (aligned taxiway)', row.n, `2.9.2.4 item 2 + Fig. ${disp > 0 ? 'A-10' : 'A-8'} (tips 5 ft before the ${disp > 0 ? 'demarcation' : 'threshold'} bar [inf for A-10, dimensioned in A-8 only])`, S.src, { evidence: S.evidence });
      }
      // --- aiming point (2.6): 1,020 ft from the threshold; 150 ft long for >= 4,200 ft between thresholds, else
      // 100 ft; width / inner spacing by runway width (2.6.5); Table 2-1: required on precision runways; on
      // non-precision runways only when instrumented and >= 4,200 ft (Note 3) - 10L/28R is 3,108 ft: none
      const between = D.lenFt - RWY_ENDS[e].disp - RWY_ENDS[o].disp;
      if (prec) {
        const apRule = between >= 4200 ? 150 : 100, apL = OB.aimLenFt || apRule; const apW = Wft >= 150 ? 30 : Wft >= 100 ? 20 : Wft >= 75 ? 15 : 12; const apIn = Wft >= 150 ? 72 : Wft >= 100 ? 48 : Wft >= 75 ? 36 : 28.8;
        for (const s of [-1, 1]) rect(e, disp + 1020 * FT, disp + (1020 + apL) * FT, s > 0 ? apIn / 2 * FT : -(apIn / 2 + apW) * FT, s > 0 ? (apIn / 2 + apW) * FT : -apIn / 2 * FT, WHT);
        rec(e, 'aiming point', 2, `2.6.3 / 2.6.5 (1,020 ft; ${apW} ft wide, ${apIn} ft inner spacing; ${apL} ft long${OB.aimLenFt && OB.aimLenFt !== apRule ? ` as painted (NAIP 2024) - the 2.6.5 rule gives ${apRule} ft for ${between} ft between the thresholds` : ''})`, OB.aimLenFt ? 'obs' : 'inf');
        // --- touchdown zone (2.7): groups start 500 ft apart from 20 ft past the threshold (Table 2-3 Note 1);
        // 3-bar group at 520 ft, 2-bar at 1,520 / 2,020, 1-bar at 2,520 / 3,020; bars 75 x 6 ft, 5 ft spaces, inner
        // sides on the aiming point's (2.7.5 item 3); pairs that extend within 900 ft of the midpoint between the thresholds
        // are not painted (2.7.3.1) - with 4,192 ft between the HWD thresholds only the 3-bar group remains
        const mid = between / 2; const groupsAC = [[520, 3], [1520, 2], [2020, 2], [2520, 1], [3020, 1]].filter(([g0]) => g0 + 75 <= mid - 900);
        const groups = OB.tdz || groupsAC; let ng = 0;
        for (const [g0, nb] of groups) {
          for (const s of [-1, 1]) for (let k = 0; k < nb; k++) { const c0 = (apIn / 2 + k * 11) * FT; rect(e, disp + g0 * FT, disp + (g0 + 75) * FT, s > 0 ? c0 : -c0 - 6 * FT, s > 0 ? c0 + 6 * FT : -c0, WHT); }
          ng++;
        }
        rec(e, 'touchdown zone bars', ng, OB.tdz ? '2.7 + 2.7.5 (75 x 6 ft, 5 ft spaces); the groups as painted (NAIP 2024 / 2022, fix round 1) - more than the 2.7.3.1 900-ft rule leaves' : '2.7 + Table 2-4 / 2.7.3.1 (900 ft no-marking zone from the midpoint) + 2.7.5 (75 x 6 ft, 5 ft spaces)', OB.tdz ? 'obs' : 'inf', { note: `${ng} group(s) (${groups.map(g => g[0] + ' ft x' + g[1]).join(', ')}); midpoint ${mid.toFixed(0)} ft from the threshold` });
      }
    }
    // --- centreline (2.4): 120 ft stripes, 80 ft gaps, from 40 ft past the designation (390 ft from each threshold,
    // Fig. A-1); adjustments made near the midpoint by shortening stripes (>= 80 ft) and gaps (>= 40 ft) (2.4.5 item 3)
    {
      const dA = ((END_PAINT_OBS[a] || {}).centreFt || 390) - 390, dB = ((END_PAINT_OBS[b] || {}).centreFt || 390) - 390;
      const s0 = (th[a] / FT + 390 + dA), s1 = (L / FT - th[b] / FT - 390 - dB); const Lc = s1 - s0;
      const n = Math.ceil((Lc + 80) / 200); let ex = n * 120 + (n - 1) * 80 - Lc;
      const st = new Array(n).fill(120), gp = new Array(n - 1).fill(80);
      // shrink symmetric pairs around the middle until the excess is absorbed
      const order = []; const m = (n - 1) / 2; for (let i = 0; i < n; i++) order.push(i); order.sort((p, q) => Math.abs(p - m) - Math.abs(q - m));
      for (const i of order) { if (ex <= 1e-6) break; const d = Math.min(40, ex); st[i] -= d; ex -= d; if (i < n - 1 && ex > 1e-6) { const d2 = Math.min(40, ex); gp[i] -= d2; ex -= d2; } }
      let u = s0; for (let i = 0; i < n; i++) { rect(a, u * FT, (u + st[i]) * FT, -clW / 2, clW / 2, WHT); u += st[i] + (gp[i] || 0); }
      rec(id, 'centreline', n, `2.4.5 (120 ft / 80 ft, ${prec ? 36 : 18} in wide; starts 390 ft from each threshold per Fig. A-1${dA || dB ? ` (${390 + dA} / ${390 + dB} ft, laser picture 2019)` : ''}; midpoint adjustment 2.4.5 item 3)`, 'inf', { note: 'stripe positions matched on NAIP 2024 within ~2 ft (out/phase2/cmp_rwy*_end.png)' });
    }
  }
  return inv;
}

// ------------------------------------------------------------------ everything else on the ground (data/signs/marks.js, data/signs/signs.js)
const abs = (q) => { const o = [[q[0] / 100, q[1] / 100]]; for (let i = 2; i < q.length; i += 2) { const p = o[o.length - 1]; o.push([p[0] + q[i] / 100, p[1] + q[i + 1] / 100]); } return o; };
/** The lines of marks.js in metres: [{ kind, profile, colour, w, dash, src, id, pts, side }] */
export function* markLines() { for (const g of MARKS.groups) for (const [id, q] of g.lines) yield { ...g, lines: undefined, id, pts: abs(q), side: g.side ? g.side[id.split('.')[0]] : undefined }; }
// local axes of a mark whose reader moves to `hdg` (deg true): r to his right, f ahead
const axes = (hdg) => { const a = hdg * DEG, f = [Math.sin(a), -Math.cos(a)]; return { f, r: [-f[1], f[0]] }; };
const at = (x, z, A, u, v) => [x + A.r[0] * u + A.f[0] * v, z + A.r[1] * u + A.f[1] * v];
const box = (x, z, A, u0, u1, v0, v1) => [at(x, z, A, u0, v0), at(x, z, A, u1, v0), at(x, z, A, u1, v1), at(x, z, A, u0, v1)];
// words on the pavement, centred at (x, z); squeezed to `fit` metres where the field is narrower than the words (the FAA lets the painter do that) -> width as drawn
function words(P, str, x, z, hdg, h, colour, tone, { set = 'P', gap = 0.075, fit = 1e9, up = 0 } = {}) {
  const T = rings(str, h, { set, gap }), k = Math.min(1, fit / T.width), A = axes(hdg);
  for (const g of T.glyphs) { const R = g.rings.map(r => r.map(([a, b]) => at(x, z, A, (a - T.width / 2) * k, b - h / 2 + up))); P.poly(R[0], colour, R.slice(1), tone); }
  return T.width * k;
}

export function buildFieldPaint(P) {
  const inv = [], count = {}; const S = MARKS.single, add = (element, n, src, extra = {}) => inv.push({ element, count: n, obs: src === 'obs' ? n : 0, inf: src === 'obs' ? 0 : n, src, ...extra });
  // fields first, so that lines and letters lie on top of them (one mesh, drawn in this order)
  const field = (x, z, A, w, d, col, tone) => P.poly(box(x, z, A, -w / 2, w / 2, -d / 2, d / 2), col, [], tone);
  // ---- painted hold signs: red field, black band on the near side, thin black edge [obs: laser picture and NAIP]; words by rule, their order from the place of the dash on the picture
  for (const s of SIGNS.painted) { const A = axes(s.read); P.keepClear(box(s.x, s.z, A, -s.w / 2, s.w / 2, -s.d / 2, s.d / 2));
    if (s.text) { field(...at(s.x, s.z, A, 0, -0.24), A, s.w + 0.16, s.d + 0.62, BLK, 0.95); field(s.x, s.z, A, s.w, s.d, RED, 0.96); words(P, s.text, s.x, s.z, s.read, 2.74, WHT, 0.96, { fit: s.w - 0.6 }); }
    else field(s.x, s.z, A, s.w, s.d, RED, 0.7); }
  add('painted hold signs with words', SIGNS.painted.filter(s => s.text).length, 'obs', { note: 'words inf (AC 150/5340-1M rule); order of the two numbers obs' }); add('red field before the bar of A1', 1, 'obs', { note: 'its pale letters cannot be read: drawn without' });
  for (const s of SIGNS.surface) { const A = axes(s.read), loc = s.kind === 'location'; field(s.x, s.z, A, s.w, s.d, loc ? YEL : YEL, 0.85);
    if (loc) { field(s.x, s.z, A, s.w - 0.3, s.d - 0.3, BLK, 0.95); words(P, s.text, s.x, s.z, s.read, s.h, YEL, 0.9); }
    else if (s.text) { const w = widthOf('A', s.h, { set: 'P' }), a = 1.25; words(P, 'A', s.x, s.z, s.read, s.h, BLK, 0.9);
      for (const sd of [-1, 1]) words(P, '\u2191', ...at(s.x, s.z, A, sd * (w / 2 + (s.w - w) / 4), 0), s.read + sd * 90, a / 0.53, BLK, 0.8, { up: a / 0.53 / 2 - a / 2 }); } }
  add('location signs on the ground', SIGNS.surface.filter(s => s.kind === 'location').length, 'obs'); add('direction signs on the ground', SIGNS.surface.filter(s => s.kind === 'direction' && s.text).length, 'obs'); add('yellow sign on the ground, words unknown', SIGNS.surface.filter(s => !s.text).length, 'obs', { note: 'small dark characters that nobody can read at 0.2 m: the field is drawn without them' });
  // ---- name of the field along F: black, faint
  { const N = S.field_name; for (const [ch, x, z] of N.letters) { const A = axes(N.hdg - 90), T = rings(ch, N.h, { set: 'D' }); for (const g of T.glyphs) { const R = g.rings.map(r => r.map(([a, b]) => at(x, z, A, a - T.width / 2, b))); P.poly(R[0], [0.10, 0.10, 0.10], R.slice(1), 0.04); } } add('name of the field along F', 1, 'obs', { note: 'seven black letters 19 m high, faint' }); }
  // ---- discs and pads
  { const D = S.disc_z; P.disc(D.x, D.z, D.ring / 2, BLK, 0.9, 56); P.disc(D.x, D.z, D.d / 2, YEL, 0.8, 56); P.circle(D.x, D.z, D.inner_circle_d, 0.18, { colour: BLK, tone: 0.2 }); add('yellow disc on Z', 1, 'obs', { note: 'purpose not found' }); }
  P.disc(S.ne_disc.x, S.ne_disc.z, S.ne_disc.d / 2, ORG, 0.9, 48); add('orange disc, north-east pad', 1, 'obs');
  for (const [x, z] of S.apron_discs.at) P.disc(x, z, S.apron_discs.d / 2, PALE, 0.5, 20); add('pale discs, north-east pad', S.apron_discs.at.length, 'obs');
  for (const [x, z, a] of S.south_pads) { const A = axes(119.86); P.ribbon([...box(x, z, A, -a / 2, a / 2, -a / 2, a / 2), at(x, z, A, -a / 2, -a / 2)], { colour: WHT, w: 0.15, tone: 0.55 }); } add('pads of the south area, border', S.south_pads.length, 'obs');
  // ---- helicopter ramp: circles on the six pads, crossed circles on the ways in; the circle north of the Green Ramp
  for (const [x, z] of S.heli_pads.at) P.circle(x, z, S.heli_pads.circle_d, S.heli_pads.line, { colour: WHT, tone: 0.74 }); add('circles of the helicopter pads', S.heli_pads.at.length, 'obs');
  for (const [x, z] of S.crossed_circles.at) { const q = S.crossed_circles, A = axes(q.hdg); P.circle(x, z, q.d, q.line, { colour: YEL, tone: 0.8 }); const r = q.d / 2 - q.line; P.ribbon([at(x, z, A, -r, 0), at(x, z, A, r, 0)], { w: q.line, colour: YEL, tone: 0.8 }); P.ribbon([at(x, z, A, 0, -r), at(x, z, A, 0, r)], { w: q.line, colour: YEL, tone: 0.8 }); } add('crossed circles on the ways to the pads', S.crossed_circles.at.length, 'obs');
  { const G = S.green_circle, A = axes(209.86); P.circle(G.x, G.z, G.d, G.line, { colour: YEL, tone: 0.85 }); field(G.x, G.z, A, G.box[0], G.box[1], ORG, 0.8); field(G.x, G.z, A, G.box[0] - 0.4, G.box[1] - 0.4, YEL, 0.5); words(P, 'H', G.x, G.z, 209.86, 2.7, WHT, 0.9, { set: 'D' }); add('helicopter circle north of the Green Ramp', 1, 'obs', { note: 'that the letter is an H: inf' }); }
  // ---- VOR check point: yellow circle in a white one, arrow to the station
  { const V = S.vor, A = axes(V.arrow_heading), r = V.d / 2, w = 6 * IN; P.circle(V.x, V.z, V.d + 4 * w, w, { colour: WHT, tone: 0.8 }); P.circle(V.x, V.z, V.d + 2 * w, w, { colour: YEL, tone: 0.9 }); const h = 42 * IN; P.poly([[-0.15, -r], [0.15, -r], [0.15, r - h], [0.45, r - h], [0, r], [-0.45, r - h], [-0.15, r - h]].map(([u, v]) => at(V.x, V.z, A, u, v)), YEL, [], 0.9); add('VOR receiver check point', 1, 'obs', { ac: 'AC 150/5340-1M Fig. A-26' }); }
  // ---- compass rose: blue disc in a white ring, twelve points, white hub, N outside
  { const R = S.rose, ring = ringPts(R.x, R.z, R.ring[1], 64); P.poly(ring, WHT, [], 0.92); P.disc(R.x, R.z, R.ring[0], BLU, 0.9, 60);
    for (let k = 0; k < 12; k++) { const A = axes(R.turn_deg + k * 30), long = k % 3 === 0, L = long ? R.long_points : R.short_points, r0 = R.hub * 0.8, half = (b, col, t) => P.poly([at(R.x, R.z, A, 0, r0), at(R.x, R.z, A, b, r0), at(R.x, R.z, A, 0, L)], col, [], t); half(long ? -1.2 : -0.65, WHT, 0.92); half(long ? 1.05 : 0.65, long ? [0.30, 0.42, 0.60] : WHT, 0.9); }   // the long points are white on their left half and blue on the right one [obs]
    P.disc(R.x, R.z, R.hub, WHT, 0.92, 40); const A = axes(R.turn_deg); words(P, 'N', ...at(R.x, R.z, A, 0, R.n_at), R.turn_deg, 1.3, WHT, 0.8, { set: 'D' }); add('compass rose', 1, 'obs', { note: 'a sign in its middle is left out (no logos, design decision 6)' }); }
  // ---- closed marks
  for (const X of S.closed_x) for (const t of [0, 90]) { const A = axes(X.turn + t); P.poly(box(X.x, X.z, A, -X.arm / 2, X.arm / 2, -X.size / 2, X.size / 2), YEL, [], 0.62); } add('closed marks (yellow X)', S.closed_x.length, 'obs');
  for (const [x, z] of S.covers.at) { P.circle(x, z, S.covers.d, 0.3, { colour: YEL, tone: 0.75 }); const A = axes(30), a = 0.75; P.ribbon([...box(x, z, A, -a, a, -a, a), at(x, z, A, -a, -a)], { w: 0.25, colour: YEL, tone: 0.6 }); } add('rings round covers in the apron', S.covers.at.length, 'obs', { note: 'that a cover lies in them: inf' });
  // ---- segmented circle (flat blocks, outer half white, inner half red) and the L marks of both circles
  for (const C of SIGNS.circles) { const c = Math.cos(C.first * DEG), s = Math.sin(C.first * DEG);
    for (let k = 0; k < C.segments; k++) { const a = k * 2 * Math.PI / C.segments, ca = Math.cos(a) * c - Math.sin(a) * s, sa = Math.sin(a) * c + Math.cos(a) * s, q = (r0, r1) => [[r0, -1], [r1, -1], [r1, 1], [r0, 1]].map(([r, e]) => [C.x + ca * r - sa * e * C.seg_len / 2, C.z + sa * r + ca * e * C.seg_len / 2]); P.poly(q(C.radius - C.seg_w / 2, C.radius), RED.map(v => v * 1.25), [], 0.8); P.poly(q(C.radius, C.radius + C.seg_w / 2), WHT, [], 0.92); }
    for (const [a, b] of C.bars) { P.poly(a, WHT, [], 0.92); P.poly(b, WHT, [], 0.92); } }
  add('segmented circle', 1, 'obs', { note: '16 flat blocks, four L marks: right pattern at 10L/28R, left pattern at 10R/28L' }); add('second, old circle: L marks', 1, 'obs');
  // ---- words on the vehicle roads, read by the driver of the lane
  { const Q = S.road_words; for (const [str, x, z, hdg, tone] of Q.at) { const [w, h] = Q.size[str], A = axes(hdg), T = rings(str, h, { set: 'P', gap: 0.12 }), k = w / T.width; for (const g of T.glyphs) { const R = g.rings.map(r => r.map(([a, b]) => at(x, z, A, (a - T.width / 2) * k, b - h / 2))); P.poly(R[0], WHT, R.slice(1), tone); } }
    for (const w of Object.keys(Q.size)) add(`word ${w} on the vehicle roads`, Q.at.filter(q => q[0] === w).length, 'obs', { note: Q.how }); }
  // ---- tie-down tees
  let nT = 0, nI = 0; const T = MARKS.tees; for (const r of T.rows) { const F = T.families[r.family], A = axes(r.hdg), o = { w: F.line_width_m, colour: WHT, tone: r.family === 'green' ? 0.74 : r.family === 'west' ? 0.5 : r.family === 'ne' ? 0.55 : 0.66 };
    for (const [x, z] of r.at) { P.ribbon([at(x, z, A, -F.half_bar_m, 0), at(x, z, A, F.half_bar_m, 0)], o); P.ribbon([at(x, z, A, 0, F.nub_ahead_m || 0), at(x, z, A, 0, -F.stem_m)], o); nT++; if (r.src !== 'obs') nI++; } }
  add('tie-down tees', nT, 'mixed', { obs: nT - nI, inf: nI, note: 'inf: three under aircraft at the new ends of rows of the west apron, in line with the row; five sizes; the size of the 21 tees of the small south-west and north-east groups is inf' });
  // ---- lines
  for (const l of markLines()) { const o = { w: l.w, profile: l.profile, colour: COLOUR[l.colour], tone: toneOf(l.kind), dash: l.dash, black: l.black, s0: l.s0 };
    let pts = l.pts; if (l.profile === 'boundary') { if (l.side < 0) pts = pts.slice().reverse(); o.off = 0.15; o.black = 1; } if (l.profile === 'zipper') o.dash = null;
    if (l.colour === 'black') { for (const q of onPavement(P.site, pts)) P.ribbon(q, o); } else if (l.colour === 'yellow' && (l.profile === 'line' || l.profile === 'enhanced')) for (const q of P.clearOf(pts, l.w / 2)) P.ribbon(q.pts, { ...o, s0: (o.s0 || 0) + q.s }); else P.ribbon(pts, o);          // black paint is only seen on pavement
    const c = count[l.kind] || (count[l.kind] = { n: 0, len: 0, obs: 0, inf: 0, why: l.why }); c.n++; c.len += polyLen(l.pts); c[l.src]++; if (l.why) c.why = l.why; }
  for (const [k, c] of Object.entries(count)) inv.push({ element: k, count: c.n, length_m: Math.round(c.len), obs: c.obs, inf: c.inf, src: c.inf ? (c.obs ? 'mixed' : 'inf') : 'obs', ...(c.why ? { note: c.why } : {}) });
  // ---- runway hold bars (AC 3.3.4.1 pattern A): two solid lines on the side of the taxiway, two dashed ones toward the runway, 12 in lines and spaces, all on black
  for (const [, , , x, z, dir, u0, u1, dash] of MARKS.hold_bars) { const c = Math.cos(dir * DEG), s = Math.sin(dir * DEG), p = (u) => [x + c * u, z + s * u]; P.ribbon([p(u0 - 0.1), p(u1 + 0.1)], { profile: 'line', w: 7 * 12 * IN + 0.24, colour: BLK, tone: 0.95 }); P.ribbon([p(u0), p(u1)], { profile: 'bar', w: 7 * 12 * IN, colour: YEL, tone: 0.95, black: 1, dash: [6 * FT, 3 * FT], s0: u0 - dash + 1.5 * FT }); }
  add('runway hold bars', MARKS.hold_bars.length, 'obs', { ac: '3.3.4.1 + Fig. A-13' });
  // ---- the two rows of small words at the boundary: seen, not readable: a faint band with its black shade, no letters
  add('small words beside the boundary of the movement area', 0, 'obs', { note: `${S.boundary_texts.at.length} places seen, nobody can read them: not drawn` });
  return inv;
}

// geometry + inventory without WebGL (Node-testable)
export function buildPaintData(site) {
  const P = new Paint(site), runway = buildRunwayPaint(P), taxi = buildFieldPaint(P);
  return { P, inventory: { runway, taxi }, tris: P.tris, verts: P.pos.length / 3 };
}
// All paint as one render item (alpha-blended decal, drawn in both range passes, polygon offset as sfo3d markings)
export function buildPaint(R, site) {
  const D = buildPaintData(site), item = { mesh: new Mesh(D.P.data()), prog: 'paint', blend: 'alpha', bothPasses: true, noCull: true, sortKey: () => 1e12, bbox: D.P.bbox(), castShadow: false, polyOffset: [-2, -6],
    uniforms: () => ({ uPxScale: 2 * Math.tan((R.curCam ? R.curCam.fov : 0.9) / 2) / R.H }) };
  return { item, inventory: D.inventory, tris: D.tris, verts: D.verts };
}

export const ABOUT = [
  { what: 'Paint on the ground', src: 'mixed', text: 'About 37 km of lines, and the marks of both runways: taxi lines, edges, vehicle roads, helicopter ramp, tie-downs, painted signs. Their places come from the laser survey of 2019 and the aerial photographs to 2024. The words on the red and yellow fields and how worn each paint is are assumed. Eighteen lines of the map were looked for and not found; they are not drawn.' },
];
