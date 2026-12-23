// forked from sfo3d@956bbe31 tools/models/test_wing_stretch.mjs
// The fuselage plugs of a stretched or shortened type (js/aircraft/fit.js, js/aircraft/stretch.js) must not deform the wing.
// For every type made from another type's model: (1) every wing edge outboard of the fuselage is as long as without the aft plug
// (and the tip is where the wing box is: moved by the forward plug alone), (2) the tailplane moves by both plugs, (3) the
// largest change is printed. The forward plug may still press the wing root's leading edge where a section is taken out right
// at the wing (777-200LR); that is reported, not judged.  Run: node tools/aircraft/test_wing_stretch.mjs [--old]  (--old: without
// the rule, as it was drawn until 22 Dec 2026; must fail). sha3d: the rule stands in js/aircraft/stretch.js alone (wingOut; fit.js is part of the key of the stored days)
//; the types that were right before keep every number (last line). --newer: the same on the newer files of data/models/ (their own corners, so without that line)
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
import { TYPES, SPEC } from '../../js/aircraft/types.js'; import { TYPE_MODEL, fitType } from '../../js/aircraft/fit.js'; import { applyStretch } from '../../js/aircraft/stretch.js';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), OLD = process.argv.includes('--old'), NEWER = process.argv.includes('--newer'), cache = new Map();
function load(k) {
  if (cache.has(k)) return cache.get(k);
  const own = path.join(ROOT, 'data/models', k + '-r2.sfom'); let raw = fs.readFileSync(NEWER && fs.existsSync(own) ? own : path.join(ROOT, '../sfo3d/data/models', k + '.sfom')); if (raw[0] === 0x1f) raw = zlib.gunzipSync(raw);
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), hl = new DataView(ab).getUint32(8, true), h = JSON.parse(Buffer.from(ab, 12, hl).toString()), B = 12 + hl, q = h.quant, nv = h.nv;
  const pq = new Uint16Array(ab, B + h.offsets.pos, nv * 3), zone = new Uint8Array(ab, B + h.offsets.zone, nv), pos = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) pos[i] = q.pmin[i % 3] + pq[i] * q.pscale[i % 3];
  const idx = h.idxType === 'u16' ? new Uint16Array(ab, B + h.offsets.idx, h.ni) : new Uint32Array(ab, B + h.offsets.idx, h.ni);
  const m = { pos, zone, nv, idx, dims: h.dims }; cache.set(k, m); return m;
}
let bad = 0, seen = 0;
for (const t of Object.keys(TYPE_MODEL)) {
  const k = TYPE_MODEL[t]; if (!k || !SPEC[t] || !TYPES[t] || !fs.existsSync(path.join(ROOT, '../sfo3d/data/models', k + '.sfom'))) continue;
  fitType(t, k); const f = TYPES[t].fit; if (!f || !f.stretch || f.stretch.cut1 == null || !f.stretch.d2) continue;
  const M = load(k), st = { ...f.stretch }, { cut1, cut2, d1, d2, bl2, ...rest } = st; if (OLD) st.wingOut = 1e9;
  const run = (s) => { const p = M.pos.slice(); applyStretch(p, M.zone, M.nv, s, { ...M.dims }); return p; };
  const A = run(st), N = run({ ...rest, cut1, cut2, d1, d2: 0 }), R = M.dims.R + 0.4, X = -0.8 * M.dims.L;
  const out = (i) => Math.abs(M.pos[i * 3 + 2]) > R && ![2, 3, 7].includes(M.zone[i]), wing = (i) => out(i) && M.pos[i * 3] >= X, len = (p, a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  let edge = 0, move = 0, root = 0, tail = 0, nw = 0, nt = 0;
  for (let i = 0; i < M.nv; i++) { const e = A[i * 3] - N[i * 3]; if (wing(i)) { nw++; move = Math.max(move, Math.abs(e)); } else if (out(i)) { nt++; tail = Math.max(tail, Math.abs(e + d2)); } }
  for (let j = 0; j < M.idx.length; j += 3) for (let e = 0; e < 3; e++) { const a = M.idx[j + e], b = M.idx[j + (e + 1) % 3], wa = wing(a), wb = wing(b); if (!wa && !wb) continue; const c = Math.abs(len(A, a, b) - len(N, a, b)); if (wa && wb) edge = Math.max(edge, c); else root = Math.max(root, c); }
  const ok = nw > 100 && nt > 20 && edge < 1e-3 && move < 1e-3 && tail < 1e-3 && root < 1e-3; seen++; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${t.padEnd(5)} on ${k}: aft plug ${(d2 * f.s).toFixed(2)} m, wing moved by it ${(move * f.s).toFixed(2)} m, wing edges changed ${(edge * f.s).toFixed(2)} m, at the wing root ${(root * f.s).toFixed(2)} m, tail off by ${(tail * f.s).toFixed(3)} m`);
}
// the types our stored days and painted liveries use, by a sum over every vertex (22 Dec 2026, before the rule): a change here means other pictures and textures made anew (b77w is not among them: it has no plug, and applyStretch moves its engines; the three 737s have new sums since the heads of their main legs and braces stay under the skin, LEGS_737: 414 corners, all of the gear)
const KEEP = { a319: 'b3f91ff5', a320: 'a939894a', a321: '473dc8c3', a20n: '8d09784', a21n: '590adcb3', a332: '5c9470f5', a333: '7355bbd6', a359: '29b0407d', b737: 'efde8734', b738: 'f2f2c647', b38m: '6dc41f26', b788: '7be6acbc', b789: '44eaca03', b78x: 'bf8f2c94' };
{ const sum = (t) => { const k = TYPE_MODEL[t]; fitType(t, k); const f = TYPES[t].fit, M = load(k), p = M.pos.slice(); if (f.stretch) applyStretch(p, M.zone, M.nv, f.stretch, { ...M.dims }); const b = new Uint32Array(p.buffer); let h = 2166136261; for (const x of b) h = Math.imul(h ^ x, 16777619) >>> 0; return h.toString(16); };
  if (process.argv.includes('--sums')) { console.log(JSON.stringify(Object.fromEntries(Object.keys(KEEP).map(t => [t, sum(t)])))); process.exit(); }
  const off = Object.keys(KEEP).filter(t => !NEWER && sum(t) !== KEEP[t]); if (off.length && !OLD) bad++; console.log(`${off.length ? 'FAIL' : 'ok  '} ${Object.keys(KEEP).length - off.length} of ${Object.keys(KEEP).length} types of Hongqiao as before ${off.join(' ')}`); }
console.log(bad || seen < 15 ? `FAIL: ${bad} of ${seen} types` : `PASS: the wing keeps its shape on all ${seen} stretched and shortened types`); process.exitCode = bad || seen < 15 ? 1 : 0;
