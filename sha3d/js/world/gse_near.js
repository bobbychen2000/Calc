// The apron close-range layer (quality high and ultra): near the camera the plain boxes of js/world/gates.js and js/live/gate_system.js give way to detailed
// ground equipment, jet bridges and people. Nothing here decides where a vehicle or a bridge stands: places, hulls and times are the gate engine's, this file only
// draws. What it adds of its own (the people, the equipment of a wide-body turnaround, chocks, hoses) is generic and inferred, src 'inf' (docs/phase2/gates.md).
//   const L = new NearLayer({R, film}); per frame: L.begin(camPos); L.put(key, M, {tint, id}) ...; L.foot(...) ...; items.push(...L.end())
// riders [[key, x, y, z], ...] of a mesh: who sits on it, drawn through L.man(key, M, id) as a person of their own. Every wheel that stands on the ground darkens it (the feet of the Kit).
// A mesh is built when it is first needed (about 0.1 s of work at most each: one step per frame in the app - first the shape, in a later frame how much sky each corner of it sees -, all at once in a film).
import { Mesh } from '../gl.js';
import { packTint } from './gse_shader.js';

const mulPoint = (M, x, y, z) => [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]];
export class NearLayer {
  /** lib: {key: () => ({body: Kit, glass?: Kit, shade?: [x0, z0, x1, z1, dark], riders?})} */
  constructor({ lib, uniforms = null }) { this.lib = lib; this.uniforms = uniforms; this.M = new Map(); this.slots = new Map(); this.prev = new Map(); this.now = new Map(); this.made = 0; this.eager = false; this.waiting = 0; this.stats = { v: 0, t: 0, ms: 0 }; this.half = new Map(); this.feet = []; this.man = null; this.footRange = 90; }
  has(key) { return !!this.lib[key]; }
  /** the mesh of `key`, built now if this frame may build one more; null: not yet */
  mesh(key) {
    let m = this.M.get(key); if (m) return m; if (!this.lib[key]) return null; if (!this.eager && this.made > 0) { this.waiting++; return null; }
    const t0 = performance.now(), B = this.half.get(key) || this.lib[key](); if (!this.eager && !this.half.has(key)) { this.half.set(key, B); this.stats.ms += performance.now() - t0; this.made++; this.waiting++; return null; } this.half.delete(key); const D = B.body.data(B.ao ?? true); m = { body: D, glass: B.glass && B.glass.nv ? B.glass.data(false) : null, shade: B.shade || null, riders: B.riders || null, feet: B.body.feet, bbox: D.bbox }; if (m.glass) for (let k = 0; k < 3; k++) { m.bbox[k] = Math.min(m.bbox[k], m.glass.bbox[k]); m.bbox[k + 3] = Math.max(m.bbox[k + 3], m.glass.bbox[k + 3]); }
    this.stats.v += D.pos.length / 3; this.stats.t += D.idx.length / 3; this.stats.ms += performance.now() - t0; this.made++; this.M.set(key, m); return m;
  }
  begin(cam) {
    // the places of the picture before, for the motion blur. The film's recorder asks several times for the same sub-frame (until everything is loaded, then to draw it);
    // window.SHA_FILM is a new object for every sub-frame, so the picture before stays the picture before
    const f = (typeof window !== 'undefined' && window.SHA_FILM) || null; if (!f || f !== this.film) this.prev = this.now; this.film = f; this.cam = cam; this.made = 0; this.waiting = 0; for (const s of this.slots.values()) s.n = 0; this.now = new Map(); this.feet.length = 0;
  }
  /** the dark foot of a tyre (or of anything that stands) at (x, z): half sizes a along (dx, dz), b across it, the last `soft` metres of them outside what stands there; dark 0..1 */
  foot(x, z, dx, dz, a, b, dark = 0.8) { this.feet.push(x, z, dx, dz, a, b, dark); }
  /** draw `key` at matrix M; tint: [r, g, b] or a packed number; seed 0..3: its wear; id: name of a thing that moves (its motion for the blur); crew false: nobody sits on it; returns false while its mesh is not built */
  put(key, M, { tint = [0.7, 0.7, 0.68], id = null, beacon = false, seed = 0, crew = true } = {}) {
    if (!this.mesh(key)) return false; let s = this.slots.get(key); if (!s) this.slots.set(key, s = { a: new Float32Array(256), n: 0, last: null, at: null, bb: null });
    if (16 * (s.n + 1) > s.a.length) { const b = new Float32Array(2 * s.a.length); b.set(s.a); s.a = b; } const a = s.a, o = 16 * s.n++; let d = [0, 0, 0];
    if (id != null) { const p = this.prev.get(id); if (p) { d = [p[0] - M[12], p[1] - M[13], p[2] - M[14]]; if (Math.hypot(...d) > 30) d = [0, 0, 0]; } this.now.set(id, [M[12], M[13], M[14]]); }
    a[o] = M[0]; a[o + 1] = M[4]; a[o + 2] = M[8]; a[o + 3] = M[12]; a[o + 4] = M[1]; a[o + 5] = M[5]; a[o + 6] = M[9]; a[o + 7] = M[13]; a[o + 8] = M[2]; a[o + 9] = M[6]; a[o + 10] = M[10]; a[o + 11] = M[14]; a[o + 12] = d[0]; a[o + 13] = d[1]; a[o + 14] = d[2]; a[o + 15] = typeof tint === 'number' ? tint : packTint(tint, beacon, seed);
    const m = this.M.get(key), c = this.cam; if (crew && m.riders && this.man) for (const [i, [who, x, y, z]] of m.riders.entries()) { const T = new Float32Array(M), p = mulPoint(M, x, y, z); T[12] = p[0]; T[13] = p[1]; T[14] = p[2]; this.man(who, T, id == null ? null : id + 'r' + i); }
    if (m.feet.length && c && Math.abs(M[12] - c[0]) < this.footRange && Math.abs(M[14] - c[2]) < this.footRange) { const k = Math.hypot(M[0], M[2]) || 1; for (const [x, z, r, w] of m.feet) { const g = Math.min(0.34, 0.75 * r); this.foot(M[0] * x + M[8] * z + M[12], M[2] * x + M[10] * z + M[14], M[0] / k, M[2] / k, (0.28 * r + g) * k, (w / 2 + g) * k, 0.80); } }
    return true;
  }
  /** the renderer items of this frame */
  end({ shadowMaps = 3, ground = 0 } = {}) {
    const out = [], U = this.uniforms || { uEmissiveBoost: 1 }; const Q = this.sh || (this.sh = { a: new Float32Array(16 * 64), n: 0 }); Q.n = 0; let qb = null;
    for (const [key, s] of this.slots) { if (!s.n) continue; const m = this.M.get(key), n = 16 * s.n; let same = s.last && s.last.length === n; if (same) for (let i = 0; i < n; i++) if (s.last[i] !== s.a[i]) { same = false; break; }
      if (!s.mesh) { s.mesh = new Mesh(m.body); s.pane = m.glass ? new Mesh(m.glass) : null; m.body = m.glass = null; same = false; }
      if (!same) { s.last = s.a.slice(0, n); s.mesh.setInstances(s.last, s.n); if (s.pane) s.pane.setInstances(s.last, s.n); const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], b = m.bbox, L = s.last; for (let i = 0; i < n; i += 16) for (let c = 0; c < 8; c++) { const x = c & 1 ? b[3] : b[0], y = c & 2 ? b[4] : b[1], z = c & 4 ? b[5] : b[2]; for (let r = 0; r < 3; r++) { const v = L[i + 4 * r] * x + L[i + 4 * r + 1] * y + L[i + 4 * r + 2] * z + L[i + 4 * r + 3]; if (v < bb[r]) bb[r] = v; if (v > bb[r + 3]) bb[r + 3] = v; } } s.bb = bb; }
      out.push({ mesh: s.mesh, prog: 'gseI', bbox: s.bb, castShadow: true, shadowMaxCascade: shadowMaps, uniforms: U, ownFlood: true });
      if (s.pane) out.push({ mesh: s.pane, prog: 'gseP', bbox: s.bb, castShadow: false, blend: 'alpha', noCull: true, sortKey: () => 1, uniforms: U, ownFlood: true });
      if (m.shade) { const [x0, z0, x1, z1, dark] = m.shade, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, gx = (x1 - x0) / 2, gz = (z1 - z0) / 2, mg = Math.min(0.55, 1.5 * Math.min(gx, gz)), hx = gx + mg, hz = gz + mg, L = s.last; for (let i = 0; i < n; i += 16) { if (16 * (Q.n + 1) > Q.a.length) { const b = new Float32Array(2 * Q.a.length); b.set(Q.a); Q.a = b; } const o = 16 * Q.n++, A = Q.a, f = (r) => L[i + r] * cx + L[i + r + 2] * cz + L[i + r + 3];
        A[o] = L[i] * hx; A[o + 1] = 0; A[o + 2] = L[i + 2] * hz; A[o + 3] = f(0); A[o + 4] = 0; A[o + 5] = 1; A[o + 6] = 0; A[o + 7] = ground + 0.025; A[o + 8] = L[i + 8] * hx; A[o + 9] = 0; A[o + 10] = L[i + 10] * hz; A[o + 11] = f(8); A[o + 12] = hx; A[o + 13] = hz; A[o + 14] = dark ?? 0.6; A[o + 15] = 0;
        qb = qb || [1e9, ground, 1e9, -1e9, ground + 0.05, -1e9]; const R = Math.abs(hx) + Math.abs(hz); qb[0] = Math.min(qb[0], A[o + 3] - R); qb[3] = Math.max(qb[3], A[o + 3] + R); qb[2] = Math.min(qb[2], A[o + 11] - R); qb[5] = Math.max(qb[5], A[o + 11] + R); } } }
    for (let i = 0, F = this.feet; i < F.length; i += 7) { if (16 * (Q.n + 1) > Q.a.length) { const b = new Float32Array(2 * Q.a.length); b.set(Q.a); Q.a = b; } const A = Q.a, o = 16 * Q.n++, a = F[i + 4], b = F[i + 5]; A[o] = F[i + 2] * a; A[o + 1] = 0; A[o + 2] = -F[i + 3] * b; A[o + 3] = F[i]; A[o + 4] = 0; A[o + 5] = 1; A[o + 6] = 0; A[o + 7] = ground + 0.03; A[o + 8] = F[i + 3] * a; A[o + 9] = 0; A[o + 10] = F[i + 2] * b; A[o + 11] = F[i + 1]; A[o + 12] = a; A[o + 13] = b; A[o + 14] = -F[i + 6]; A[o + 15] = 0;
      qb = qb || [1e9, ground, 1e9, -1e9, ground + 0.05, -1e9]; const R = a + b; qb[0] = Math.min(qb[0], F[i] - R); qb[3] = Math.max(qb[3], F[i] + R); qb[2] = Math.min(qb[2], F[i + 1] - R); qb[5] = Math.max(qb[5], F[i + 1] + R); }
    if (Q.n) { if (!this.quad) this.quad = new Mesh({ pos: new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), nrm: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), uv: new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), col: new Float32Array([0, 0, 0, 0.62, 0, 0, 0, 0.62, 0, 0, 0, 0.62, 0, 0, 0, 0.62]), extra: new Float32Array([1, 0, 40, 0, 1, 0, 40, 0, 1, 0, 40, 0, 1, 0, 40, 0]), idx: new Uint32Array([0, 1, 2, 0, 2, 3]) });
      this.quad.setInstances(Q.a.slice(0, 16 * Q.n), Q.n); out.push({ mesh: this.quad, prog: 'gseP', bbox: qb, castShadow: false, blend: 'alpha', noCull: true, polyOffset: [-2, -8], sortKey: () => 1e10, uniforms: U, ownFlood: true }); }
    return out;
  }
}
export { mulPoint };
