// Flaps, slats and spoilers of the imported models (js/aircraft/highlift.js, highlift_table.js; states js/anim/config.js).
//   up       every corner stays where it is; the wing looks as it did before the cut: height pictures of the model and of the cut
//            model from above, below, behind and ahead (3 cm pixels): share of pixels in which one has a surface and the other has
//            none (outline: nothing may be lost; what is gained are see-through slits and open fairing ends of the model that the cut
//            closes), and that differ by more than 1 cm (relief); the same four times obliquely, 25 degrees from the horizontal: what
//            one looks at must not lie more than 3 cm (40 cm: seen through) deeper than in the model (openings under a lip are hidden
//            from straight above); no piece of the tail, a gear door, an engine or a pylon rides on a device
//            the outer skin shows the model's paint, not the dark cove or the back of a slat in its place
//   out      no triangle joins two surfaces (so none is stretched: no spikes); turn and shift per 1/16 of the travel bounded; the
//            fixed wing ahead of the flaps has no hole seen from above or below; no part of a flap stands above the skin ahead of its lip
//   config   the lever / spoiler state does not depend on the frame step; the two film flights over the recorded traffic (needs
//            CANVAS_MODULE=<@napi-rs/canvas/index.js>, ~2 min; without it that part is skipped and said so)
// usage: [MODELS=<folder with the .sfom files>] node tools/models/test_flaps.mjs [types,comma,separated] [--no-replay]      (exit 1 on failure)
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), imp = (p) => import(path.join(ROOT, p));
const { cutHighLift, rigHighLift, hlMove, hlSurf, HL_STEPS, HL_ROW } = await imp('js/aircraft/highlift.js'), { HIGHLIFT } = await imp('js/aircraft/highlift_table.js'), { stepConfig, LEVER, TRAVEL_S } = await imp('js/anim/config.js');
let bad = 0, n = 0; const ok = (c, s) => { n++; if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + s); };
export function load(key) {
  let b = fs.readFileSync(path.join(process.env.MODELS || path.join(ROOT, "data/models"), key + ".sfom")); if (b[0] === 0x1f) b = zlib.gunzipSync(b); const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), dv = new DataView(ab), hl = dv.getUint32(8, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 12, hl))), B = 12 + hl, o = h.offsets, q = h.quant, nv = h.nv;
  const pq = new Uint16Array(ab, B + o.pos, nv * 3), nq = new Int8Array(ab, B + o.nrm, nv * 4), uq = new Uint16Array(ab, B + o.uv, nv * 2), zone = new Uint8Array(ab, B + o.zone, nv).slice(), pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = q.pmin[k] + pq[i * 3 + k] * q.pscale[k]; nrm[i * 3 + k] = nq[i * 4 + k] / 127; } uv[i * 2] = q.umin[0] + uq[i * 2] * q.uscale[0]; uv[i * 2 + 1] = q.umin[1] + uq[i * 2 + 1] * q.uscale[1]; }
  return { pos, nrm, uv, zone, idx: h.idxType === 'u16' ? new Uint16Array(ab, B + o.idx, h.ni).slice() : new Uint32Array(ab, B + o.idx, h.ni).slice(), nv, draws: h.draws, mats: h.mats };
}
// nearest surface along d over a grid in (u, v); zones: which corners count
const R = 0.03;
function picture(pos, idx, V, B) {
  const W = Math.ceil((B[1] - B[0]) / R), H = Math.ceil((B[3] - B[2]) / R), D = new Float32Array(W * H).fill(-1e9), T = new Int32Array(W * H).fill(-1), dot = (i, a) => pos[i * 3] * a[0] + pos[i * 3 + 1] * a[1] + pos[i * 3 + 2] * a[2];
  for (let t = 0; t < idx.length; t += 3) {
    const p = [0, 1, 2].map(k => { const i = idx[t + k]; return [(dot(i, V.u) - B[0]) / R, (dot(i, V.v) - B[2]) / R, dot(i, V.d)]; }), [a, b, c] = p, x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5)); if (x0 > x1 || y0 > y1) continue;
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(d) < 1e-12) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const X = x + 0.5, Y = y + 0.5, u = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d, v = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d, w = 1 - u - v; if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue; const q = u * a[2] + v * b[2] + w * c[2]; if (q > D[y * W + x]) { D[y * W + x] = q; T[y * W + x] = t / 3; } }
  }
  return { D, T, W, H };
}
const VIEWS = { above: { u: [1, 0, 0], v: [0, 0, 1], d: [0, 1, 0] }, below: { u: [1, 0, 0], v: [0, 0, 1], d: [0, -1, 0] }, behind: { u: [0, 0, 1], v: [0, 1, 0], d: [-1, 0, 0] }, ahead: { u: [0, 0, 1], v: [0, 1, 0], d: [1, 0, 0] } };
const only = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2].split(',') : Object.keys(HIGHLIFT);
for (const key of only) {
  const M = load(key), C = cutHighLift(key, M); if (!C) { ok(false, `${key}: nothing cut`); continue; } const G = rigHighLift(C, C.pos, key);
  const count = {}; for (const s of C.surfaces) if (s.side > 0) count[s.cls] = (count[s.cls] || 0) + 1; ok(C.surfaces.length && C.surfaces.length % 2 === 0 && !C.notes.length, `${key}: per side ${Object.entries(count).map(([k, v]) => v + ' ' + k).join(', ')}${C.notes.length ? ' NOTES ' + C.notes.join('; ') : ''}`);
  const s = new Uint8Array(C.nv); for (let i = 0; i < C.nv; i++) s[i] = hlSurf(C.zone[i] + C.code[i]);
  const at = (f, sp) => { const P = new Float32Array(C.nv * 3); for (let i = 0; i < C.nv; i++) P.set(hlMove(G, s[i], [C.pos[i * 3], C.pos[i * 3 + 1], C.pos[i * 3 + 2]], f, sp), i * 3); return P; };
  // up
  const P0 = at(0, 0); let d0 = 0; for (let i = 0; i < P0.length; i++) d0 = Math.max(d0, Math.abs(P0[i] - C.pos[i])); let x0 = 0, zm = 0; for (let i = 0; i < M.nv; i++) { x0 = Math.min(x0, M.pos[i * 3]); if (M.zone[i] === 0) zm = Math.max(zm, M.pos[i * 3 + 2]); }
  const zi = Math.min(...C.surfaces.map(q => q.el.z[0])) - 0.3, X0 = 0.8 * x0, X1 = 0.22 * x0;
  let out = 0, rel = 0, on = 0, gone = 0, sunk = 0; const worst = []; for (const [name, V] of Object.entries(VIEWS)) { const B = V.u[0] ? [X0, X1, zi, zm + 0.1] : [zi, zm + 0.1, -7, 7], a = picture(M.pos, M.idx, V, B), b = picture(C.pos, C.idx, V, B); let o = 0, r = 0, k = 0, lost = 0; const at = new Map(); for (let i = 0; i < a.D.length; i++) { const p = a.D[i] > -1e8, q = b.D[i] > -1e8; if (p) k++; if (p !== q) { o++; if (p) lost++; if (process.env.WHERE) { const c = (B[0] + (i % a.W) * R).toFixed(0) + ',' + (B[2] + Math.floor(i / a.W) * R).toFixed(1); at.set(c, (at.get(c) || 0) + (p ? 1 : -1)); } } else if (p && Math.abs(a.D[i] - b.D[i]) > 0.01) { r++; if (name === 'above' && a.D[i] - b.D[i] > 0.03) sunk++; } } out += o; rel += r; on += k; worst.push(`${name} ${o}/${r}`); gone += lost; if (process.env.WHERE) console.log('  ', key, name, 'lost', lost, 'of', o, [...at].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 8).map(e => e.join(':')).join('  ')); }
  ok(d0 < 1e-5 && gone / on < 0.0001 && (out - gone) / on < 0.003 && rel / on < 0.02, `${key} up: corners move ${d0.toExponential(1)} m; outline differs in ${(100 * out / on).toFixed(3)} %, relief > 1 cm in ${(100 * rel / on).toFixed(2)} % of ${on} pixels; ${gone} pixels of the outline lost, ${out - gone} gained (${worst.join(', ')})`);
  ok(sunk * R * R < 0.06, `${key} up: ${(sunk * R * R * 1e4).toFixed(0)} cm2 of the upper skin (one side) missing, that is more than 3 cm deeper than in the model`);
  // the skin of the model shows, not the dark cove or the light back of a slat in its place (at its height, within 2.5 cm; not beside a step: some models have slits of their own along the flaps, 10 to 40 cm deep, that the cove closes)
  { const mat = new Int32Array(C.idx.length / 3); for (const d of C.draws) mat.fill(d.mat, d.first / 3, (d.first + d.count) / 3); const sum = { cove: 0, inner: 0 };
    for (const name of ['above', 'below']) { const V = VIEWS[name], B = [X0, X1, zi, zm + 0.1], a = picture(M.pos, M.idx, V, B), b = picture(C.pos, C.idx, V, B), at = new Map(); const step = (i) => { for (let d = -4; d <= 4; d++) if (!(Math.abs((a.D[i + d] ?? 1e9) - a.D[i]) < 0.02 + 0.01 * Math.abs(d))) return true; return false; };
      for (let i = 0; i < a.D.length; i++) { const h = b.T[i] >= 0 && C.mats[mat[b.T[i]]].hl; if (!h || Math.abs(a.D[i] - b.D[i]) >= 0.025 || step(i)) continue; sum[h] += R * R * 1e4; const z = `${h} ${(B[2] + Math.floor(i / a.W) * R).toFixed(0)}`; at.set(z, (at.get(z) || 0) + 1); }
      if (process.env.WHERE && at.size) console.log('  ', key, name, 'new faces in the place of the skin at z', [...at].sort((x, y) => y[1] - x[1]).slice(0, 8).map(e => e.join(':')).join('  ')); }
    ok(sum.cove < 500 && sum.inner < 3000, `${key} up: in the place of the outer skin show ${sum.cove.toFixed(0)} cm2 of dark cove, ${sum.inner.toFixed(0)} cm2 of light inner faces`); }
  { const ca = Math.cos(25 * Math.PI / 180), sa = Math.sin(25 * Math.PI / 180); let sum = 0, through = 0; const each = [];
    for (const [name, dx, dy] of [['aft above', -1, 1], ['aft below', -1, -1], ['fore above', 1, 1], ['fore below', 1, -1]]) {
      const V = { u: [0, 0, 1], v: [-dx * dy * sa, ca, 0], d: [dx * ca, dy * sa, 0] }, e = [X0, X1].map(x => x * V.v[0]), B = [zi, zm + 0.1, Math.min(...e) - 6, Math.max(...e) + 6], a = picture(M.pos, M.idx, V, B), b = picture(C.pos, C.idx, V, B); let k = 0; const at = new Map();
      for (let i = 0; i < a.D.length; i++) if (a.D[i] > -1e8 && a.D[i] - b.D[i] > 0.03) { k++; if (a.D[i] - b.D[i] > 0.4) through++; if (process.env.WHERE) { const v = B[2] + (Math.floor(i / a.W) + 0.5) * R, z = B[0] + (i % a.W + 0.5) * R, c = (v * V.v[0] + a.D[i] * V.d[0]).toFixed(1) + ',' + z.toFixed(1); at.set(c, (at.get(c) || 0) + 1); } }
      sum += k; each.push(`${name} ${(k * R * R * 1e4).toFixed(0)}`); if (process.env.WHERE && k) console.log('  ', key, name, 'deeper', k, [...at].sort((x, y) => y[1] - x[1]).slice(0, 10).map(e => e.join(':')).join('  ')); }
    ok(sum * R * R < 0.25 && through * R * R < 0.06, `${key} up, seen obliquely: ${(sum * R * R * 1e4).toFixed(0)} cm2 more than 3 cm deeper than in the model (${each.join(', ')}), ${(through * R * R * 1e4).toFixed(0)} cm2 more than 40 cm deeper`); }
  // a flap with an aft element ends at its own lip: its end faces must not reach over the place the aft element has left
  C.surfaces.forEach((v, k) => { if (v.cls !== 'vane') return; let far = 0; const lip = Math.min(...v.el.up) - 0.03; for (let i = 0; i < C.nv; i++) if (s[i] === v.parent && C.zone[i] === 0) far = Math.max(far, lip - C.pos[i * 3]); ok(far <= 0, `${key}: the flap of surface ${k + 1} ends at its lip${far ? `, but reaches ${far.toFixed(2)} m behind it` : ''}`); });
  // what a device takes along belongs to it: nothing far from its own cut line in height or in chord (tailplane, gear doors, pieces of engines and pylons filed under the wing), on either side
  { let stray = 0; const by = {}; for (let i = 0; i < C.nv; i++) { const q = s[i] && C.surfaces[s[i] - 1]; if (!q || q.ref.N0 === undefined) continue; const e = q.el, l = e.up || e.hinge, zz = (j) => Math.abs(C.pos[j * 3 + 2]), z = zz(i), u = Math.min(1, Math.max(0, (z - e.z[0]) / (e.z[1] - e.z[0]))), a = q.ref.N0, b = q.ref.N1, w = Math.min(1, Math.max(0, (z - zz(a)) / (zz(b) - zz(a))));
      const x = C.pos[i * 3] - l[0] - (l[1] - l[0]) * u, y = C.pos[i * 3 + 1] - C.pos[a * 3 + 1] - (C.pos[b * 3 + 1] - C.pos[a * 3 + 1]) * w, [aft, fore, low, high] = q.cls === 'slat' ? [0.2, 1.5, 0.9, 0.1] : q.cls === 'spoiler' ? [1.8, 1, 0.5, 0.25] : [0.6 + 0.1 * zm, 1.4, 0.5 + 0.032 * zm, 0.55];
      if (!(x > -aft && x < fore && y > -low && y < high && z > e.z[0] - 0.2 && z < e.z[1] + 0.2)) { stray++; const k = q.cls + (q.side < 0 ? ' left' : ' right'); by[k] = (by[k] || 0) + 1; } }
    ok(!stray, `${key}: ${stray} corners on the devices that are no part of them${stray ? ' ' + JSON.stringify(by) : ''}`); }
  // out
  let mix = 0; for (let t = 0; t < C.idx.length; t += 3) if (s[C.idx[t]] !== s[C.idx[t + 1]] || s[C.idx[t]] !== s[C.idx[t + 2]]) mix++; let turn = 0, shift = 0; for (const K of G.samples) for (let k = 1; k < K.length; k++) { turn = Math.max(turn, Math.abs(K[k][0] - K[k - 1][0]) * 180 / Math.PI); shift = Math.max(shift, Math.hypot(K[k][1] - K[k - 1][1], K[k][2] - K[k - 1][2])); }
  ok(!mix && turn < 14 && shift < 0.3, `${key} out: ${mix} triangles across two surfaces; at most ${turn.toFixed(1)} deg and ${shift.toFixed(2)} m per 1/${HL_STEPS} of the travel`);
  const V = VIEWS.above, B = [X0, X1, zi, zm + 0.1], skin = picture(M.pos, M.idx, V, B); let hole = 0, area = 0, poke = -1, holeAt = '', pokeAt = '';
  for (const f of [LEVER[1], LEVER[5], LEVER[20], 1]) { const P = at(f, 0), p = picture(P, C.idx, V, B); let h = 0, k = 0; for (const q of C.surfaces) { if (q.side < 0 || !['flap', 'drop'].includes(q.cls)) continue; const [z0, z1] = q.el.g || q.el.z; for (let z = z0 + 0.1; z < z1 - 0.1; z += R) { const u = (z - z0) / (z1 - z0), xl = q.el.up[0] + (q.el.up[1] - q.el.up[0]) * u, j = Math.floor((z - zi) / R); for (let x = xl + 0.03; x < xl + 1.2; x += R) { const i = j * p.W + Math.floor((x - X0) / R); if (skin.D[i] < -1e8) continue; k++; if (p.D[i] < -1e8) h++; } } } if (h > hole) { hole = h; holeAt = ' at lever ' + f; } area = k;
    // flap corners ahead of the lip against the skin above them
    for (let i = 0; i < C.nv; i++) { const q = s[i] && C.surfaces[s[i] - 1]; if (!q || q.side < 0 || q.cls !== 'flap') continue; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], [z0, z1] = q.el.z; if (z < z0 + 0.05 || z > z1 - 0.05) continue; const xl = q.el.up[0] + (q.el.up[1] - q.el.up[0]) * (z - z0) / (z1 - z0); if (x < xl + 0.04) continue; let t = -1e9; const j = Math.floor((z - zi) / R) * skin.W + Math.floor((x - X0) / R); for (const a of [-2, -1, 0, 1, 2]) for (const b of [-1, 0, 1]) t = Math.max(t, skin.D[j + a * skin.W + b]);   // (+- 2 pixels: the models have slits between the flaps)
      if (t > -1e8 && y - t > poke) { poke = y - t; pokeAt = ` (surface ${s[i]}, x ${x.toFixed(2)}, z ${z.toFixed(2)}, lever ${f})`; } } }
  ok(hole / area < 0.002 && poke < 0.03, `${key} out: ${hole} of ${area} pixels of the wing ahead of the flaps open to the sky${holeAt}; highest flap corner ahead of the lip ${poke.toFixed(3)} m from the skin${pokeAt}`);
}
// ---------------------------------------------------------------- lever and spoilers
{ // one flight in smooth functions of time: approach, landing, taxi in; then push-back, taxi, take-off, climb
  const flight = (t) => { const s = t / 1000; if (s < 400) { const kt = 250 - 0.3 * s, agl = Math.max(0, (400 - s) * 3.9); return { ph: s < 150 ? 'approach' : s < 390 ? 'final' : 'flare', phT: s < 150 ? 0 : s < 390 ? 150e3 : 390e3, ground: false, kt, agl, gear: agl < 900, gearFt: 900 / 0.3048 }; }
    if (s < 440) return { ph: 'rollout', phT: 400e3, ground: true, kt: 130 - 2.5 * (s - 400), agl: 0, tdT: 400e3, arrived: true }; if (s < 700) return { ph: 'taxi', phT: 440e3, ground: true, kt: 15, agl: 0, tdT: 400e3, arrived: true };
    if (s < 1000) return { ph: 'still', phT: 700e3, ground: true, kt: 0, agl: 0 }; if (s < 1090) return { ph: 'pushback', phT: 1000e3, ground: true, kt: 3, agl: 0, dep: true, offT: 1000e3 }; if (s < 1200) return { ph: 'still', phT: 1090e3, ground: true, kt: 0, agl: 0, dep: true, offT: 1000e3 };
    if (s < 1500) return { ph: 'taxi', phT: 1200e3, ground: true, kt: 15, agl: 0, dep: true, offT: 1000e3 }; if (s < 1540) return { ph: 'takeoff', phT: 1500e3, ground: true, kt: 4.2 * (s - 1500), agl: 0, dep: true, offT: 1000e3 }; return { ph: s < 1660 ? 'climb' : 'departure', phT: s < 1660 ? 1540e3 : 1660e3, ground: false, kt: 168 + 0.75 * (s - 1540), agl: (s - 1540) * 11, dep: true, offT: 1000e3 }; };
  const runs = [1000 / 60, 40, 100, 250, 500].map(dt => { let S = null; const m = new Map(); for (let k = 0; k * dt <= 1700e3; k++) { const t = k * dt; S = stepConfig(S, { t, icao: 'B77W', ...flight(t) }); if (Math.abs(t / 500 - Math.round(t / 500)) < 1e-6) m.set(Math.round(t / 500), [S.flaps, S.spoilers, S.L]); } return { dt, m }; });
  let df = 0, ds = 0; for (const r of runs) for (const [k, v] of r.m) { const q = runs[0].m.get(k); if (!q) continue; df = Math.max(df, Math.abs(q[0] - v[0])); ds = Math.max(ds, Math.abs(q[1] - v[1])); } ok(df < 0.012 && ds < 0.02, `lever: the same flight at 16.7 / 40 / 100 / 250 / 500 ms a frame: flaps differ by at most ${df.toFixed(4)}, spoilers by ${ds.toFixed(4)}`);
  let v = 0; const m = runs[0].m; for (const [k, q] of m) { const p = m.get(k - 1); if (p) v = Math.max(v, Math.abs(q[0] - p[0])); } ok(v <= 0.5 / TRAVEL_S + 1e-6, `lever: never faster than ${TRAVEL_S} s for the full travel (largest step in 0.5 s ${v.toFixed(4)})`);
  const g = (s) => m.get(s * 2); ok(g(398)[0] === 1 && g(403)[1] === 1 && g(399)[1] === 0 && g(445)[1] === 0 && g(520)[0] === 0 && g(1089)[0] === 0 && Math.abs(g(1190)[0] - LEVER[15]) < 1e-6 && Math.abs(g(1560)[0] - LEVER[15]) < 1e-6 && g(1695)[0] < 0.4, `lever: 30 at touchdown, spoilers up at 3 s and in 5 s after the turn-off, flaps up after it; 15 between push-back and take-off, coming in after 1000 ft`);
}
if (!process.argv.includes('--no-replay')) {
  let R0 = null; try { const { replay } = await imp('tools/models/flaps_replay.mjs'); R0 = await replay({ hexes: ['a28dc8', 'a9825a'], every: 0.5 }); } catch (e) { console.log('skip the recorded flights: ' + String(e && e.message || e).slice(0, 120)); }
  if (R0) {
    const row = (h, t) => R0.rows[h].d.reduce((a, q) => (Math.abs(q[0] - t) < Math.abs(a[0] - t) ? q : a)), show = (h, L) => L.map(t => `${t} s ${row(h, t)[1].toFixed(2)}/${row(h, t)[2].toFixed(1)}`).join(', ');
    // UAL857 (777-300ER, a28dc8): push-back 246.988, roll 1808.621, lift-off 1846.159; UAL900 (787-9, a9825a): gear out 791.023, touchdown 985.492
    const D = 'a28dc8', A = 'a9825a', q = (h, t) => row(h, t); ok(q(D, 246)[1] === 0 && q(D, 330)[1] === 0 && Math.abs(q(D, 420)[1] - LEVER[15]) < 0.01 && Math.abs(q(D, 1808)[1] - LEVER[15]) < 0.01 && Math.abs(q(D, 1870)[1] - LEVER[15]) < 0.01, `UAL857: flaps / spoilers ${show(D, [246, 330, 420, 1808, 1846, 1870, 1900, 1930])}`);
    ok(q(A, 760)[1] >= LEVER[5] - 0.01 && q(A, 830)[1] >= LEVER[20] - 0.01 && q(A, 980)[1] === 1 && q(A, 984)[2] === 0 && q(A, 990)[2] === 1 && q(A, 1025)[1] === 1 && q(A, 1045)[2] === 0 && q(A, 1100)[1] === 0, `UAL900: flaps / spoilers ${show(A, [660, 760, 795, 830, 980, 984, 990, 1025, 1045, 1100])}`);
    let v = 0; for (const h of [D, A]) for (let i = 1; i < R0.rows[h].d.length; i++) { const a = R0.rows[h].d[i - 1], b = R0.rows[h].d[i]; if (b[0] - a[0] < 0.7) v = Math.max(v, Math.abs(b[1] - a[1])); } ok(v < 0.5 / TRAVEL_S + 0.003, `both flights: largest step of the flaps in 0.5 s ${v.toFixed(4)}`);
  }
}
void HL_ROW; console.log(`${n - bad}/${n} checks passed`); process.exit(bad ? 1 : 0);
