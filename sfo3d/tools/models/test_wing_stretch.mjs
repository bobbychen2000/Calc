// The fuselage plugs of a stretched or shortened type (js/aircraft/fit.js, js/aircraft/stretch.js) must not deform the wing.
// For every type made from another type's model: (1) every wing edge outboard of the fuselage is as long as without the aft plug
// (looked at from the body's radius outward; until 22 Dec 2026 from 0.4 outside it, which missed 18 triangles at the 777-300's root)
// (and the tip is where the wing box is: moved by the forward plug alone), (2) the tailplane moves by both plugs, (3) the
// largest change is printed. The forward plug may still press the wing root's leading edge where a section is taken out right
// at the wing (777-200LR); that is reported, not judged.  Run: node tools/models/test_wing_stretch.mjs [--old]  (--old: without
// the rule, as it was drawn until 22 Dec 2026; must fail)
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
import { TYPES, SPEC } from '../../js/aircraft/types.js'; import { TYPE_MODEL, fitType } from '../../js/aircraft/fit.js'; import { applyStretch } from '../../js/aircraft/stretch.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), OLD = process.argv.includes('--old'), cache = new Map();
function load(k) {
  if (cache.has(k)) return cache.get(k);
  let raw = fs.readFileSync(path.join(ROOT, 'data/models', k + '.sfom')); if (raw[0] === 0x1f) raw = zlib.gunzipSync(raw);
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), hl = new DataView(ab).getUint32(8, true), h = JSON.parse(Buffer.from(ab, 12, hl).toString()), B = 12 + hl, q = h.quant, nv = h.nv;
  const pq = new Uint16Array(ab, B + h.offsets.pos, nv * 3), zone = new Uint8Array(ab, B + h.offsets.zone, nv), pos = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) pos[i] = q.pmin[i % 3] + pq[i] * q.pscale[i % 3];
  const idx = h.idxType === 'u16' ? new Uint16Array(ab, B + h.offsets.idx, h.ni) : new Uint32Array(ab, B + h.offsets.idx, h.ni);
  const m = { pos, zone, nv, idx, dims: h.dims }; cache.set(k, m); return m;
}
let bad = 0, seen = 0;
for (const t of Object.keys(TYPE_MODEL)) {
  const k = TYPE_MODEL[t]; if (!k || !SPEC[t] || !TYPES[t] || !fs.existsSync(path.join(ROOT, 'data/models', k + '.sfom'))) continue;
  fitType(t, k); const f = TYPES[t].fit; if (!f || !f.stretch || f.stretch.cut1 == null || !f.stretch.d2) continue;
  const M = load(k), st = { ...f.stretch }, { cut1, cut2, d1, d2, bl2, wingAft, ...rest } = st; if (OLD) delete st.wingAft;
  const run = (s) => { const p = M.pos.slice(); applyStretch(p, M.zone, M.nv, s, { ...M.dims }); return p; };
  const A = run(st), N = run({ ...rest, cut1, cut2, d1, d2: 0 }), R = M.dims.R, X = -0.8 * M.dims.L;
  const out = (i) => Math.abs(M.pos[i * 3 + 2]) > R && ![2, 3, 7].includes(M.zone[i]), wing = (i) => out(i) && M.pos[i * 3] >= X, len = (p, a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  let edge = 0, move = 0, root = 0, tail = 0, nw = 0, nt = 0;
  for (let i = 0; i < M.nv; i++) { const e = A[i * 3] - N[i * 3]; if (wing(i)) { nw++; move = Math.max(move, Math.abs(e)); } else if (out(i)) { nt++; tail = Math.max(tail, Math.abs(e + d2)); } }
  for (let j = 0; j < M.idx.length; j += 3) for (let e = 0; e < 3; e++) { const a = M.idx[j + e], b = M.idx[j + (e + 1) % 3], wa = wing(a), wb = wing(b); if (!wa && !wb) continue; const c = Math.abs(len(A, a, b) - len(N, a, b)); if (wa && wb) edge = Math.max(edge, c); else root = Math.max(root, c); }
  // (5) a plug that is put in stretches its own 2 cm band and nothing else: no other triangle has corners that move by different amounts
  let pulled = 0; if (d2 > 0) for (let j = 0; j < M.idx.length; j += 3) { const v = [0, 1, 2].map(e => M.idx[j + e]), e = v.map(i => A[i * 3] - N[i * 3]), x = v.map(i => M.pos[i * 3]); if (Math.max(...e) - Math.min(...e) > 1e-3 && Math.max(...x) - Math.min(...x) > 0.05) pulled++; }
  const ok = nw > 100 && nt > 20 && edge < 1e-3 && move < 1e-3 && tail < 1e-3 && root < 1e-3 && !pulled; seen++; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${t.padEnd(5)} on ${k}: aft plug ${(d2 * f.s).toFixed(2)} m, wing moved by it ${(move * f.s).toFixed(2)} m, wing edges changed ${(edge * f.s).toFixed(2)} m, at the wing root ${(root * f.s).toFixed(2)} m, tail off by ${(tail * f.s).toFixed(3)} m, triangles pulled outside the plug's band ${pulled}`);
}
// (4) the moving parts cut out of the wing (js/aircraft/highlift.js: flaps, slats, spoilers and the coves behind them; cut before the
// stretch, as js/live/models.js does) keep their shape and place on the wing: the aft plug moves no corner of a device
{
  const { cutHighLift, hlSurf } = await import('../../js/aircraft/highlift.js'), { load: whole } = await import('./sfom_node.mjs'); const cuts = new Map(); let n = 0, off = 0;
  for (const t of Object.keys(TYPE_MODEL)) {
    const k = TYPE_MODEL[t], f = k && TYPES[t] && TYPES[t].fit; if (!f || !f.stretch || f.stretch.cut1 == null) continue;
    if (!cuts.has(k)) cuts.set(k, cutHighLift(k, whole(k))); const C = cuts.get(k); if (!C) continue; const st = { ...f.stretch }; if (OLD) delete st.wingAft;
    const { cut1, cut2, d1, d2, bl2, wingAft, ...rest } = st, run = (s) => { const p = C.pos.slice(); applyStretch(p, C.zone, C.nv, s, { ...load(k).dims }); return p; }, A = run(st), N = run({ ...rest, cut1, cut2, d1, d2: 0 }), O = run(rest);
    let worst = 0, dev = 0, fwd = 0; for (let i = 0; i < C.nv; i++) if (hlSurf(C.zone[i] + C.code[i])) { dev++; worst = Math.max(worst, Math.abs(A[i * 3] - N[i * 3])); fwd = Math.max(fwd, Math.abs(N[i * 3] - O[i * 3] + d1)); }
    n++; if (worst > 1e-3) off++; console.log(`${worst > 1e-3 ? 'FAIL' : 'ok  '} ${t.padEnd(5)} on ${k}: ${dev} corners on flaps, slats and spoilers, off their place on the wing by ${(worst * f.s).toFixed(3)} m${fwd > 1e-3 ? `; pressed by the forward plug up to ${(fwd * f.s).toFixed(2)} m (reported, not judged)` : ''}`);
  }
  if (off || n < 10) bad++;
}
console.log(bad || seen < 15 ? `FAIL: ${bad} of ${seen} types` : `PASS: the wing keeps its shape on all ${seen} stretched and shortened types`); process.exitCode = bad || seen < 15 ? 1 : 0;
