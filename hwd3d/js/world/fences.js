// Fences and gates (phase 4, builder W4; docs/phase4_design.md section 8): the five fence lines of the map inside the field with their measured heights, chain link on
// round posts, a sliding gate where the map has a gate. Lines, gates [obs: OpenStreetMap; heights: laser survey], look [inf]. Data: data/ramp/ramp.js.
// Form of a module of the world (3.3): build(ctx) -> { items, inventory, stats }, solids() -> [{ id, kind, ring, h, src }] (also in Node: no DOM, no WebGL when it runs)
//
// The wire is 3.8 mm thick in a 5 cm mesh, far under a pixel from a few metres on. So the shader works out how much of a pixel the wires cover (the exact mean of the
// pattern over the pixel) and blends with that: near by one sees wires, far off a thin veil, and nothing crawls in between.
import { Mesh } from '../gl.js';
import { Geo } from '../geom.js';
import { m4 } from '../math.js';
import { RAMP } from '../../data/ramp/ramp.js';
import { rod, bbox, C } from './ramp_models.js';

const POST = 3.05, STEEL = [0.36, 0.37, 0.38, 1], E_STEEL = [0.5, 0.55, 0, 0], BARB = 2.3;   // m between posts (10 ft); from this height on the top 0.3 m are three strands of barbed wire [inf]
const LINES = [...RAMP.fences, ...RAMP.gates.map(g => ({ id: g.id, pts: [g.a, g.b], h: g.h, src: g.src, gate: true }))];

/** The bodies: a strip of 0.8 m along every piece (the engine keeps clear of them) */
export function solids() {
  const out = []; for (const L of LINES) for (let i = 1; i < L.pts.length; i++) { const [a, b] = [L.pts[i - 1], L.pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; const u = [(b[0] - a[0]) / l * 0.4, (b[1] - a[1]) / l * 0.4], n = [-u[1], u[0]];
    out.push({ id: `fence:${L.id}/${i}`, kind: L.gate ? 'gate' : 'fence', ring: [[a[0] - n[0], a[1] - n[1]], [b[0] - n[0], b[1] - n[1]], [b[0] + n[0], b[1] + n[1]], [a[0] + n[0], a[1] + n[1]]], h: L.h, src: L.src }); }
  return out;
}

const LINK_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=4) in vec4 aExtra;
out vec3 vWP; out vec3 vN; out vec2 vUV; out float vK;
void main(){ vWP = aPos; vN = aNrm; vUV = aUV; vK = aExtra.x; emitClip(aPos, aPos); }`;
const LINK_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vWP; in vec3 vN; in vec2 vUV; in float vK;
// the share of [x - w/2, x + w/2] that lies inside wires of width d at every whole p (metres)
float wires(float x, float p, float d){ float w = max(fwidth(x), 1e-5), a = (x - 0.5 * w) / p, b = (x + 0.5 * w) / p, k = d / p;
  return clamp(((floor(b) - floor(a)) * k + min(fract(b), k) - min(fract(a), k)) * p / w, 0.0, 1.0); }
void main(){
  vec3 wp = vWP, V = uCamPos - wp; float dist = length(V); V /= dist; float c;
  if (vK < 0.5) { float a = (vUV.x + vUV.y) * 0.70711, b = (vUV.x - vUV.y) * 0.70711; float ca = wires(a, 0.0508, 0.0042), cb = wires(b, 0.0508, 0.0042); c = 1.0 - (1.0 - ca) * (1.0 - cb); }
  else { float s = wires(vUV.y, 0.10, 0.006), q = wires(vUV.x, 0.125, 0.012) * wires(vUV.y + 0.012, 0.10, 0.030); c = max(s, q); }   // barbed strands: three wires, a barb every 12 cm
  c *= 1.0 - smoothstep(900.0, 1800.0, dist); if (c < 0.004) discard;
  vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N; N = normalize(N + vec3(0.0, 0.35, 0.0)); float sh = getShadow(wp, N, dist) * cloudShadow(wp);
  vec3 col = applyFog(shadePBR(vec3(0.38, 0.39, 0.40) * (vK < 0.5 ? 1.0 : 0.72), N, V, 0.55, 0.35, sh, 0.8, 0.6), wp); writeOut(col, wp, c);
}`;

export function build(ctx) {
  const { R, site } = ctx, gy = site.groundY, items = []; let tris = 0, posts = 0, len = 0; R.addProgram('chainlink', LINK_VS, LINK_FS);
  const quad = (g, p, uv, k, n) => { const b = g.nv; p.forEach((q, i) => g.vert(q, n, [1, 1, 1, 1], [k, 0, 0, 0], uv[i])); g.tri(b, b + 1, b + 2); g.tri(b, b + 2, b + 3); };
  const byFence = new Map(); for (const L of LINES) { const k = L.gate ? (RAMP.gates.find(g => g.id === L.id).fence || L.id) : L.id; if (!byFence.has(k)) byFence.set(k, []); byFence.get(k).push(L); }
  for (const [id, LL] of byFence) {
    const S = new Geo(), W = new Geo();
    for (const L of LL) {
      if (L.gate) { gate(S, W, L, gy, quad); posts += 2; continue; }
      const barb = L.h >= BARB, hf = barb ? L.h - 0.30 : L.h; let u0 = 0;
      const P = []; for (let i = 1; i < L.pts.length; i++) { const a = L.pts[i - 1], b = L.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / POST)); len += l; for (let k = i === 1 ? 0 : 1; k <= n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, k === 0 || k === n]); }
      const Y = P.map(p => gy(p[0], p[1]));
      P.forEach((p, i) => { posts++; const r = p[2] ? 0.036 : 0.026, y = Y[i], q = P[Math.min(P.length - 1, i + 1)], o = P[Math.max(0, i - 1)], dx = q[0] - o[0], dz = q[1] - o[1], l = Math.hypot(dx, dz) || 1, n = [-dz / l, dx / l]; rod(S, [[p[0], y - 0.05, p[1]], [p[0], y + hf + 0.03, p[1]]], r, 7, STEEL, E_STEEL); if (barb) rod(S, [[p[0], y + hf, p[1]], [p[0] + n[0] * 0.21, y + L.h, p[1] + n[1] * 0.21]], 0.014, 5, STEEL, E_STEEL); });
      for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], ya = Y[i - 1], yb = Y[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, 0, (b[0] - a[0]) / l], u1 = u0 + l;
        rod(S, [[a[0], ya + hf - 0.02, a[1]], [b[0], yb + hf - 0.02, b[1]]], 0.021, 6, STEEL, E_STEEL, false);
        quad(W, [[a[0], ya + 0.05, a[1]], [b[0], yb + 0.05, b[1]], [b[0], yb + hf - 0.02, b[1]], [a[0], ya + hf - 0.02, a[1]]], [[u0, 0], [u1, 0], [u1, hf], [u0, hf]], 0, n);
        if (barb) quad(W, [[a[0], ya + hf, a[1]], [b[0], yb + hf, b[1]], [b[0] + n[0] * 0.21, yb + L.h, b[1] + n[2] * 0.21], [a[0] + n[0] * 0.21, ya + L.h, a[1] + n[2] * 0.21]], [[u0, 0.055], [u1, 0.055], [u1, 0.36], [u0, 0.36]], 1, n);
        u0 = u1; }
    }
    const s = S.data(), w = W.data(); tris += (s.idx.length + w.idx.length) / 3; const pad = (b) => [b[0] - 0.3, b[1] - 0.3, b[2] - 0.3, b[3] + 0.3, b[4] + 0.3, b[5] + 0.3], bb = pad(w.bbox), mid = [(bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2];
    items.push({ mesh: new Mesh(s), prog: 'obj', model: m4.ident(), bbox: pad(s.bbox), castShadow: true, shadowMaxCascade: 2, uniforms: { uEmissiveBoost: 1 }, fence: id });
    items.push({ mesh: new Mesh({ pos: w.pos, nrm: w.nrm, uv: w.uv, extra: w.extra, idx: w.idx }), prog: 'chainlink', blend: 'alpha', bothPasses: true, noCull: true, castShadow: false, bbox: bb, sortKey: (p) => -2e9 + Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]), fence: id });   // (after the paint on the ground, which has no key)
  }
  const n = RAMP.gates.length, inventory = [
    { element: 'fences', count: new Set(RAMP.fences.map(f => f.id)).size, obs: new Set(RAMP.fences.map(f => f.id)).size, inf: 0, src: 'obs', note: `${Math.round(len)} m; lines of the map, heights from the laser survey (two short ones [inf]); posts, mesh and barbed wire [inf]` },
    { element: 'gates', count: n, obs: n, inf: 0, src: 'obs', note: 'gate nodes of the map; width, kind and that they are shut [inf]' }];
  return { items, inventory, stats: { tris, posts, metres: Math.round(len) } };
}
// a sliding gate between its posts a and b: a frame with a bar in the middle, 12 cm before the fence line, two heavier posts, a rail on the ground
function gate(S, W, L, gy, quad) {
  const [a, b] = L.pts, l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-u[1], u[0]], h = Math.min(L.h, 1.9), P = (s, y, o) => { const x = a[0] + u[0] * s + n[0] * o, z = a[1] + u[1] * s + n[1] * o; return [x, y, z]; }, ya = gy(a[0], a[1]), yb = gy(b[0], b[1]), Y = (s) => ya + (yb - ya) * s / l;
  for (const [s, y] of [[0, ya], [l, yb]]) { rod(S, [P(s, y - 0.05, 0), P(s, y + h + 0.12, 0)], 0.057, 9, STEEL, E_STEEL); rod(S, [P(s + (s ? 0.35 : -0.35), y - 0.05, 0.24), P(s + (s ? 0.35 : -0.35), y + h, 0.24)], 0.045, 8, STEEL, E_STEEL); }
  const s0 = -0.25, s1 = l + 0.25, o = 0.12, B = 0.09; for (const y of [B, h * 0.5, h - 0.03]) rod(S, [P(s0, Y(s0) + y, o), P(s1, Y(s1) + y, o)], 0.024, 6, STEEL, E_STEEL); const k = Math.max(2, Math.round(l / 2)); for (let i = 0; i <= k; i++) { const s = s0 + (s1 - s0) * i / k; rod(S, [P(s, Y(s) + B, o), P(s, Y(s) + h - 0.03, o)], 0.022, 6, STEEL, E_STEEL); }
  quad(W, [P(s0, Y(s0) + B, o + 0.03), P(s1, Y(s1) + B, o + 0.03), P(s1, Y(s1) + h, o + 0.03), P(s0, Y(s0) + h, o + 0.03)], [[0, 0], [s1 - s0, 0], [s1 - s0, h - B], [0, h - B]], 0, [n[0], 0, n[1]]);
  const c = P(s0 - 0.9, Y(s0) + 0.45, 0.55), M = m4.basis([u[0], 0, u[1]], [0, 1, 0], c); bbox(S, [0, 0, 0], [0.20, 0.45, 0.22], 0.03, C.grey, [0.6, 0, 0, 0], M);   // the drive
}
export const ABOUT = [
  { what: 'Fences and gates', src: 'mixed', text: 'The fence lines and gates of OpenStreetMap inside the field, with heights from the laser survey. Mesh, posts and that the gates are shut are assumed. The outer fence is in no source with its line and is not drawn.' },
];
