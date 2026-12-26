// The outline of an aircraft seen from above, as the app draws it: for tools/ramp/build_parked.py (does it fit where one stood on the photograph?) and tools/ramp/test_parked.mjs.
//
//   node tools/ramp/measure_plan.mjs              -> tools/ramp/plans.json   (run it again after a new or changed aircraft model or stand-in)
//   node tools/ramp/measure_plan.mjs --check      compares the file with the models
//
// Per type, in the local frame of the app (a = metres ahead of the main wheels' contact, s = to starboard):
//   half    [a0, step, [w ...]]   the greatest distance of the drawn shape from the centre line in each slice of `step` metres, from the tail end a0 forward; the gap between a
//           swept wing and the hull counts as filled. Propellers and rotors that turn are left out
//   mid     middle of the wing's chord, half way out to the tip: the point that stand_x, stand_z of parking[] and the readings of the photograph mean; a helicopter: its mast
//   span, L         span and length of that shape (a propeller aircraft without its spinner); low: height of the underside of the wing half way out
//   prop [a, r]     where the spinner ends and the radius of the propeller; wheels [[a, s] ..]
// Shapes: the files of js/aircraft/models/ in their parked pose; types without a file: the stand-in of js/aircraft/placeholder.js.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { posedTriangles } from '../models/fleet/pack/common.mjs';
import { convertGLB, unpackGLB } from '../../js/aircraft/glb.js';
import { fleetLoadOpts, fleetKey, fleetEntry } from '../../js/aircraft/models.js';
import { FLEET } from '../../js/aircraft/fleet_index.js';
import { placeholderGeo } from '../../js/aircraft/placeholder.js';
import { parkedDims } from '../../js/live/parked.js';

const HWD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), OUT = path.join(HWD, 'tools/ramp/plans.json'), STEP = 0.1, r3 = (v) => Math.round(v * 1000) / 1000;
/** the types without a file that build_parked.py may choose from (sizes: FAA Aircraft Characteristics Data, js/aircraft/ga_acd.js) */
export const STAND_INS = ['AA1', 'PA22', 'PA46', 'DHC2', 'BE55', 'BE58', 'BE60', 'BE95', 'PA30', 'DA42', 'BE50', 'TBM7', 'P46T', 'C208', 'C510', 'E50P', 'HDJT', 'C25M', 'GLEX'];

const HIGH = new Set(['C208']), dimsOf = (type) => parkedDims(type, HIGH.has(type));   // (drawn with the wing on top)
async function triangles(type) {   // Float32Array of x0 y0 z0 x1 ..: x ahead, y up, z starboard
  if (!fleetKey(type)) { const G = placeholderGeo(dimsOf(type)), out = []; for (const d of [G.body, G.gear]) if (d) for (const i of d.idx) out.push(d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]); return out; }
  const e = fleetEntry(type), m = convertGLB(await unpackGLB(fs.readFileSync(path.join(HWD, 'js/aircraft/models/fleet', e.file)).buffer.slice(0)), { ...fleetLoadOpts(e), groupBy: 'part' }), P = posedTriangles(m, { gear: 1 }), out = [];
  for (let k = 0; k < P.n; k++) { const g = m.groups[P.grp[k]], p = g.part >= 0 ? m.parts[g.part] : null; if (p && /Propeller|Rotor/i.test(p.group || '') || /blade|prop_/.test((p ? p.id : '') + ' ' + m.materials[P.mat[k]].name)) continue; for (let i = 0; i < 9; i++) out.push(P.T[k * 9 + i]); }
  return out;
}
export async function plan(type) {
  const T = dimsOf(type), V = await triangles(type); let a0 = 1e9, a1 = -1e9, span = 0;
  for (let i = 0; i < V.length; i += 3) { a0 = Math.min(a0, V[i]); a1 = Math.max(a1, V[i]); span = Math.max(span, Math.abs(V[i + 2]) * 2); }
  const n = Math.ceil((a1 - a0) / STEP), half = new Float64Array(n);
  // the widest point of each triangle inside a slice: its corners there, and where its edges cross the borders of the slice
  const put = (a, s) => { const q = (a - a0) / STEP; for (const k of [Math.floor(q - 1e-6), Math.floor(q + 1e-6)]) if (k >= 0 && k < n) half[k] = Math.max(half[k], Math.abs(s)); };
  for (let i = 0; i < V.length; i += 9) for (let e = 0; e < 3; e++) { const p = i + e * 3, q = i + ((e + 1) % 3) * 3; put(V[p], V[p + 2]); const lo = Math.min(V[p], V[q]), hi = Math.max(V[p], V[q]);
    for (let k = Math.ceil((lo - a0) / STEP); k <= Math.floor((hi - a0) / STEP); k++) { const a = a0 + k * STEP, u = (a - V[p]) / (V[q] - V[p] || 1); if (u >= 0 && u <= 1) put(a, V[p + 2] + u * (V[q + 2] - V[p + 2])); } }
  // the wing half way out: the triangles over the line |s| = span / 4
  let lo = 1e9, hi = -1e9, low = 1e9; const s0 = span / 4;
  if (T.cls === 'heli') { const h = fleetEntry(type).rotor.hub[0]; lo = hi = T.xMain - h; low = null; }   // (the mast: metres behind the nose)
  else for (let i = 0; i < V.length; i += 9) for (let e = 0; e < 3; e++) { const p = i + e * 3, q = i + ((e + 1) % 3) * 3, za = Math.abs(V[p + 2]), zb = Math.abs(V[q + 2]); if ((za - s0) * (zb - s0) > 0 || za === zb || V[p + 2] * V[q + 2] < 0) continue; const u = (s0 - za) / (zb - za), a = V[p] + u * (V[q] - V[p]), y = V[p + 1] + u * (V[q + 1] - V[p + 1]); lo = Math.min(lo, a); hi = Math.max(hi, a); low = Math.min(low, y); }
  return { by: fleetKey(type) ? 'model' : 'stand-in', cls: T.cls, wing: T.cls === 'heli' ? null : T.wing.pos, engines: T.engines || 1, L: r3(a1 - a0), span: r3(span), mid: r3((lo + hi) / 2), nose: r3(a1), low: low == null ? null : r3(low), H: r3(T.H), prop: T.cls === 'heli' || T.cls === 'jet' || T.cls === 'twin' ? null : [r3(T.xMain), 1.05], wheels: T.cls === 'heli' ? [] : [[0, r3(T.track / 2)], [0, r3(-T.track / 2)], [r3(T.xMain - T.xNose), 0]], half: [r3(a0), STEP, Array.from(half, v => Math.round(v * 100) / 100)] };
}
export async function all() { const R = {}; for (const t of [...Object.keys(FLEET), ...STAND_INS].sort()) R[t] = await plan(t); return R; }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const R = await all(), doc = { what: 'Outlines of the drawn aircraft seen from above (own models and stand-ins of this project), generated by tools/ramp/measure_plan.mjs, whose header explains the fields. Do not edit.', plans: R }, txt = JSON.stringify(doc).replace(/("[A-Z0-9]+":\{"by")/g, '\n $1').replace(/\}\}$/, '\n}}') + '\n';
  if (process.argv.includes('--check')) { const same = fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === txt; console.log(same ? 'tools/ramp/plans.json agrees with the models' : 'tools/ramp/plans.json is older than the models: run tools/ramp/measure_plan.mjs, then build_parked.py'); process.exit(same ? 0 : 1); }
  fs.writeFileSync(OUT, txt); for (const [t, p] of Object.entries(R)) console.log(t.padEnd(5), p.by.padEnd(8), p.cls.padEnd(10), String(p.wing).padEnd(5), 'span', p.span, 'L', p.L, 'mid', p.mid, 'nose ahead of mid', r3(p.nose - p.mid), 'wing above', p.low);
}
