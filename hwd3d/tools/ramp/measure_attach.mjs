// Where a tie-down rope holds an aircraft and where its wheels stand, measured on the drawn models (phase 4, builder W4; docs/phase4_design.md section 8).
//
//   node tools/ramp/measure_attach.mjs            -> data/ramp/attach.js   (run it again after a new or changed aircraft model)
//   node tools/ramp/measure_attach.mjs --check    compares the file with the models (used by tools/ramp/test_ramp.mjs)
//
// Method: the model in its parked pose, in the local frame of the app (a = metres ahead of the main wheels' contact, y = up from the ground, s = to starboard).
//   wing   a vertical ray from below at a share of the half span that fits the rings on the ground (high wing: just outboard of the strut's end, low wing: half
//          way out), at 30 % of the local chord: the lowest surface it meets
//          five models have tie-down rings of their own (eyes() below): there the rope ends in the eye of the ring, eye: 1
//   tail   the same on the centre line, over the last quarter of the hull: the point farthest aft whose belly is wider than 6 cm
//   wheels the tyres: centre, radius, width
// The heights are measured on our own models [obs of the model]; that a ring sits just there on the real aircraft is inferred.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { posedTriangles } from '../models/fleet/pack/common.mjs';
import { convertGLB, unpackGLB } from '../../js/aircraft/glb.js';
import { MODELS, MODEL_LOAD_OPTS, modelDims, fleetLoadOpts } from '../../js/aircraft/models.js';
import { FLEET } from '../../js/aircraft/fleet_index.js';

const HWD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), OUT = path.join(HWD, 'data/ramp/attach.js');
const r3 = (v) => Math.round(v * 1000) / 1000;

async function load(type) {
  if (FLEET[type]) { const e = FLEET[type]; return convertGLB(await unpackGLB(fs.readFileSync(path.join(HWD, 'js/aircraft/models/fleet', e.file)).buffer.slice(0)), { ...fleetLoadOpts(e), groupBy: 'part' }); }
  return convertGLB(await unpackGLB(fs.readFileSync(fileURLToPath(MODELS[type].url)).buffer.slice(0)), { ...MODEL_LOAD_OPTS(type), groupBy: 'part' });
}
// The tie-down rings of our own models (tools/models/fleet/lib/details.py tie_ring: an upright eye of steel, 4 to 6 cm long, 5 to 7 cm high, 1.6 to 2.4 cm thick), found on the mesh:
// one under each wing, one under the tail -> [{ a, s, y }] the middle of each eye. Five models have them; one or two alone would be a fault
function eyes(P, m, type) {
  const C = []; for (let k = 0; k < P.n; k++) { const g = m.groups[P.grp[k]]; if (!/^steel/.test(m.materials[P.mat[k]].name) || !/^details(_small)?$/.test(g.part >= 0 ? m.parts[g.part].id : '')) continue;
    const c = [0, 1, 2].map(j => (P.T[k * 9 + j] + P.T[k * 9 + 3 + j] + P.T[k * 9 + 6 + j]) / 3); let q = C.find(b => Math.abs((b[0] + b[3]) / 2 - c[0]) < 0.06 && Math.abs((b[1] + b[4]) / 2 - c[1]) < 0.07 && Math.abs((b[2] + b[5]) / 2 - c[2]) < 0.05); if (!q) C.push(q = [9, 9, 9, -9, -9, -9]);
    for (let i = 0; i < 9; i++) { const v = P.T[k * 9 + i], j = i % 3; q[j] = Math.min(q[j], v); q[j + 3] = Math.max(q[j + 3], v); } }
  const E = C.filter(b => { const l = b[3] - b[0], h = b[4] - b[1], w = b[5] - b[2]; return l > 0.036 && l < 0.066 && h > 0.04 && h < 0.075 && w > 0.012 && w < 0.028 && b[1] > 0.3; }).map(b => ({ a: (b[0] + b[3]) / 2, s: (b[2] + b[5]) / 2, y: b[1] + (b[3] - b[0]) / 2 }));
  const out = { port: E.filter(e => e.s < -1), stbd: E.filter(e => e.s > 1), tail: E.filter(e => Math.abs(e.s) < 0.05 && e.a < -2) }, n = [out.port.length, out.stbd.length, out.tail.length]; if (n.every(k => k === 0)) return null; if (n.some(k => k !== 1)) throw new Error(`${type}: ${n} tie-down rings`);
  return { port: out.port[0], stbd: out.stbd[0], tail: out.tail[0] };
}
// the lowest hit of a vertical line at (a, s): y, over the triangles that are no wheel, gear or propeller
function under(P, a, s) {
  let best = null; const T = P.T;
  for (let k = 0; k < P.n; k++) { if (P.skip[k]) continue; const o = k * 9, x0 = T[o], z0 = T[o + 2], x1 = T[o + 3], z1 = T[o + 5], x2 = T[o + 6], z2 = T[o + 8];
    if (Math.min(x0, x1, x2) > a || Math.max(x0, x1, x2) < a || Math.min(z0, z1, z2) > s || Math.max(z0, z1, z2) < s) continue;
    const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2); if (Math.abs(d) < 1e-12) continue; const u = ((z1 - z2) * (a - x2) + (x2 - x1) * (s - z2)) / d, v = ((z2 - z0) * (a - x2) + (x0 - x2) * (s - z2)) / d;
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue; const y = u * T[o + 1] + v * T[o + 4] + (1 - u - v) * T[o + 7]; if (best == null || y < best) best = y; }
  return best;
}
export async function measure(type) {
  const T = modelDims(type, null), m = await load(type), P = posedTriangles(m, { gear: 1 }), names = m.materials.map(q => q.name), pid = m.groups.map(g => g.part >= 0 ? m.parts[g.part] : null);
  P.skip = new Uint8Array(P.n); const tyre = [];
  for (let k = 0; k < P.n; k++) { const p = pid[P.grp[k]], id = p ? p.id : '', grp = p ? p.group || '' : '';
    if (/tire|tyre/i.test(names[P.mat[k]]) || /^tyre_/.test(id)) tyre.push(k); if (/Landing gear|Propeller|Rotor|Interior/i.test(grp) || /tire|tyre|wheel|gear|prop|blade|spinner|cabin|seat|pilot/i.test(id + ' ' + names[P.mat[k]])) P.skip[k] = 1; }
  const out = { heli: T.cls === 'heli', frame: { L: r3(T.L), span: r3(T.span), xMain: r3(T.xMain), xNose: T.xNose == null ? null : r3(T.xNose) } };
  // ---- tyres: groups by place
  const W = []; for (const k of tyre) { let cx = 0, cz = 0; for (let c = 0; c < 3; c++) { cx += P.T[k * 9 + c * 3] / 3; cz += P.T[k * 9 + c * 3 + 2] / 3; } let w = W.find(q => Math.abs((q.x0 + q.x1) / 2 - cx) < 0.6 && Math.abs((q.z0 + q.z1) / 2 - cz) < 0.45); if (!w) W.push(w = { x0: 9e9, x1: -9e9, y0: 9e9, y1: -9e9, z0: 9e9, z1: -9e9 });
    for (let c = 0; c < 3; c++) { const o = k * 9 + c * 3; w.x0 = Math.min(w.x0, P.T[o]); w.x1 = Math.max(w.x1, P.T[o]); w.y0 = Math.min(w.y0, P.T[o + 1]); w.y1 = Math.max(w.y1, P.T[o + 1]); w.z0 = Math.min(w.z0, P.T[o + 2]); w.z1 = Math.max(w.z1, P.T[o + 2]); } }
  out.wheels = W.filter(w => w.y0 < 0.06 && w.y1 > 0.1).map(w => ({ a: r3((w.x0 + w.x1) / 2), s: r3((w.z0 + w.z1) / 2), r: r3((w.y1 - Math.max(0, w.y0)) / 2), w: r3(w.z1 - w.z0) })).sort((p, q) => q.a - p.a || p.s - q.s);
  if (out.heli) return out;
  // ---- wing
  const hs = T.span / 2, high = T.wing && T.wing.pos === 'high', s = r3(high ? Math.min(2.75, 0.52 * hs) : Math.min(3.4, 0.52 * hs)); let lo = null, hi = null;
  for (let a = T.xMain; a > T.xMain - T.L; a -= 0.02) { const y = under(P, a, s); if (y != null && y > 0.25) { if (hi == null) hi = a; lo = a; } else if (hi != null && hi - lo > 0.6) break; else { hi = lo = null; } }
  const a = r3(hi - 0.30 * (hi - lo)), yl = under(P, a, -s), yr = under(P, a, s); out.wing = { a, s, y: r3(Math.min(yl, yr)), dy: r3(Math.abs(yl - yr)), chord: r3(hi - lo) };
  const K = eyes(P, m, type); if (K) out.wing = { a: r3((K.port.a + K.stbd.a) / 2), s: r3((K.stbd.s - K.port.s) / 2), y: r3((K.port.y + K.stbd.y) / 2), dy: r3(Math.abs(K.port.y - K.stbd.y)), chord: r3(hi - lo), eye: 1 };
  // ---- tail: from the end forward
  const end = T.xMain - T.L; for (let q = end + 0.05; q < end + 0.3 * T.L; q += 0.02) { const y = under(P, q, 0), y2 = under(P, q, 0.03), y3 = under(P, q, -0.03); if (y == null || y2 == null || y3 == null || y > 0.62 * T.H) continue; if (Math.max(y, y2, y3) - Math.min(y, y2, y3) > 0.1) continue; out.tail = { a: r3(q + 0.12), y: r3(under(P, q + 0.12, 0) ?? y) }; break; }
  if (K) out.tail = { a: r3(K.tail.a), y: r3(K.tail.y), eye: 1 };
  return out;
}
export async function all() { const R = {}; for (const t of [...Object.keys(MODELS), ...Object.keys(FLEET)].sort()) R[t] = await measure(t); return R; }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const R = await all(), txt = JSON.stringify(R).replace(/("[A-Z0-9]+":\{"heli")/g, '\n $1').replace(/\}$/, '\n}');
  if (process.argv.includes('--check')) { const { ATTACH } = await import(pathToFileURL(OUT).href); const same = JSON.stringify(ATTACH) === JSON.stringify(R); console.log(same ? 'data/ramp/attach.js agrees with the models' : 'data/ramp/attach.js is older than the models: run tools/ramp/measure_attach.mjs'); process.exit(same ? 0 : 1); }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `// Tie-down points and wheels of the drawn aircraft models, metres: a ahead of the main wheels, s to starboard, y above the ground.
// generated by tools/ramp/measure_attach.mjs from the models in js/aircraft/models/ (own work). Do not edit. Run it again after a new or changed model.
// wing: where a rope meets the underside of the wing; tail: under the end of the hull; wheels: middle, radius, width. Measured on the model [obs of the model];
// that the real type has its ring just there is inferred.
export const ATTACH = ${txt};
`); console.log(fs.readFileSync(OUT, 'utf8'));
}
