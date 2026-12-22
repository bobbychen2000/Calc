// Distance from a point to an aircraft, in aircraft coordinates (x from the nose tip, aft negative; y above the main-gear ground
// plane; z to the right): on the drawn model's own mesh where there is one (data/models/*.sfom, surface sampled every 0.3 m), else on
// the type's dimensions. `inside` = the surface surrounds the point (rays in 26 directions; at least 20 meet it).
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { ROOT } from './browser.mjs';
const C = 0.4, key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);
const { TYPE_MODEL, MODEL_BASE } = await import('../../../js/aircraft/fit.js'); const { TYPES } = await import('../../../js/aircraft/types.js');
import { findFans } from '../../../js/anim/wheelspin.js'; import { fansOf } from '../../../js/aircraft/stretch.js'; const FANS = new Map();
export class Hull {
  static of(type, meta) { const C = Object.values(meta.craft).find(c => c.type === type) || meta.types[type]; const k = TYPE_MODEL[type], f = k && path.join(ROOT, 'data/models', k + '.sfom'); if (!f || !fs.existsSync(f)) return Hull.dims(C); return new Hull(f, C.L, (TYPES[MODEL_BASE[k]] || C).L, C.Hc, TYPES[type]?.fit?.stretch); }
  /** Fan discs of a type in aircraft coordinates: [{at: [x, y, z], R}], from the drawn mesh (js/anim/wheelspin.js findFans); [] = none found. */
  static fansOf(type, meta) { if (!FANS.has(type)) FANS.set(type, Hull.of(type, meta).fans || []); return FANS.get(type); }
  static dims(C) { return { distance: (p) => {                    // fuselage cylinder, a swept wing slab, engines, tail
    const { L, R = 2, Hc = 4, span = 30 } = C; const [x, y, z] = p, az = Math.abs(z); const fx = Math.max(x - 0, -L - x, 0), fr = Math.max(0, Math.hypot(y - Hc, z) - R), dF = Math.hypot(fx, fr);
    const s = Math.min(1, az / (span / 2)), xm = -L * (0.44 + 0.13 * s), ch = L * (0.17 - 0.13 * s) * 0.5 + 0.5, dW = Math.hypot(Math.max(0, Math.abs(x - xm) - ch), Math.max(0, Math.abs(y - (Hc - R * 0.5 + 0.09 * az)) - 0.8), Math.max(0, az - span / 2));
    const dE = Math.hypot(Math.max(0, Math.abs(x + L * 0.415) - L * 0.06), Math.max(0, Math.hypot(y - Hc * 0.45, az - span * 0.16) - R * 0.65)); const dT = Math.hypot(Math.max(0, Math.abs(x + L * 0.93) - L * 0.07), Math.max(0, Hc - y, y - Hc - R * 3.6), Math.max(0, az - (y > Hc + R ? 0.5 : span * 0.17))); const dG = Math.hypot(Math.max(0, Math.abs(x + L * 0.5) - 2.5), Math.max(0, y - Hc), Math.max(0, az - 6 * R / 3)); const d = Math.min(dF, dW, dE, dT, dG); return { d, inside: d <= 0 }; } }; }
  constructor(file, L, base = L, Hc = 0, stretch = null) {
    let raw = fs.readFileSync(file); if (raw[0] === 0x1f) raw = zlib.gunzipSync(raw); const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), dv = new DataView(ab), hl = dv.getUint32(8, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 12, hl))), B = 12 + hl, q = h.quant, n = h.nv; const pq = new Uint16Array(ab, B + h.offsets.pos, n * 3), ix = h.idxType === 'u16' ? new Uint16Array(ab, B + h.offsets.idx, h.ni) : new Uint32Array(ab, B + h.offsets.idx, h.ni);
    this.wheels = !!h.dims.hasGear; const s = L / h.dims.L, sy = base / h.dims.L, low = h.dims.hasGear ? h.dims.low ?? 0 : -Hc / sy;   // (js/live/aircraft.js placement(): on its own wheels, or its centre line at the type's height)
    const P = (i) => [(q.pmin[0] + pq[i * 3] * q.pscale[0]) * s, (q.pmin[1] + pq[i * 3 + 1] * q.pscale[1] - low) * sy, (q.pmin[2] + pq[i * 3 + 2] * q.pscale[2]) * sy]; this.g = new Map(); this.b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    const put = (p) => { for (let k = 0; k < 3; k++) { this.b[k] = Math.min(this.b[k], p[k]); this.b[k + 3] = Math.max(this.b[k + 3], p[k]); } const k = key(Math.floor(p[0] / C), Math.floor(p[1] / C), Math.floor(p[2] / C)); let a = this.g.get(k); if (!a) this.g.set(k, a = []); if (a.length < 24) a.push(p); };
    for (let t = 0; t + 2 < h.ni; t += 3) { const a = P(ix[t]), b = P(ix[t + 1]), c = P(ix[t + 2]); const m = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2])), k = Math.min(400, Math.max(1, Math.ceil(m / 0.3))); for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) { const u = i / k, v = j / k, w = 1 - u - v; put([a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v]); } }
    const zone = new Uint8Array(ab, B + h.offsets.zone, n), pos = new Float32Array(n * 3), ex = new Float32Array(n * 4); for (let i = 0; i < n; i++) { ex[i * 4] = zone[i]; for (let k = 0; k < 3; k++) pos[i * 3 + k] = q.pmin[k] + pq[i * 3 + k] * q.pscale[k]; }
    const F = findFans(pos, ex, ix, n, fansOf(h, stretch)); this.fans = F ? F.at.map(f => ({ at: [f.x * s, (f.y - low) * sy, f.z * sy], R: f.R * sy })) : null;
    this.D = []; for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) { const l = Math.hypot(x, y, z); this.D.push([x / l, y / l, z / l]); }
  }
  distance(p) {
    const b = this.b; const o = Math.hypot(...[0, 1, 2].map(k => Math.max(b[k] - p[k], p[k] - b[k + 3], 0))); if (o > 25) return { d: o, inside: false };
    const c = p.map(v => Math.floor(v / C)); let best = 1e9; for (let r = 0; r < 160; r++) { if ((r - 1) * C > best) break; for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) { const full = Math.abs(i) === r || Math.abs(j) === r; for (let k = -r; k <= r; k += full ? 1 : 2 * r || 1) { const a = this.g.get(key(c[0] + i, c[1] + j, c[2] + k)); if (a) for (const q of a) { const d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (d < best) best = d; } } } if (r > 62) break; }
    let hit = 0; if (best < 6) for (const d of this.D) for (let s = 0.3; s < 16; s += 0.2) { if (this.g.has(key(Math.floor((p[0] + d[0] * s) / C), Math.floor((p[1] + d[1] * s) / C), Math.floor((p[2] + d[2] * s) / C)))) { hit++; break; } } return { d: best, inside: hit >= 20, hit };
  }
}
