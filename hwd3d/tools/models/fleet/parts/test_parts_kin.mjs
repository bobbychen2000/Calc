// Test of js/aircraft/parts_kin.js.      nice -n 19 node tools/models/fleet/parts/test_parts_kin.mjs [--dir=<folder with files of test_parts.py --poses=>] [--python=python3]
// 1. poses: the matrices of the JS rig against gltf.py pose() (an implementation of its own on lib/gear.py and lib/kernel.py) for legs, doors, braces, wheels, flap paths, spoilers, propeller, rotor, in both axes
// 2. local transforms: translation + quaternion give the same as the matrices       3. the time rules do not depend on the frame step       5. the reader: every number against a second way of reading, for a Node Buffer,
//    a Uint8Array and an ArrayBuffer
// 4. against js/aircraft/kinematics.js on the smoke-test aircraft of the library, if out/fleet/build/demo.glb is there (skipped elsewhere)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const HERE = path.dirname(fileURLToPath(import.meta.url)), opt = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || `=${d}`).split('=').slice(1).join('=');
const KINFILE = [opt('kin', ''), path.resolve(HERE, '../../../../js/aircraft/parts_kin.js')].find(f => f && fs.existsSync(f));
const { PartRig, readPartsGLB, gearSequence, spoilerAt, wheelStep, wheelAngle, stepToward, pathAt } = await import(KINFILE);
let bad = 0; const say = (ok, name, text = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${text ? ': ' + text : ''}`); };
const inv = (o) => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; m[12] = -o[0]; m[13] = -o[1]; m[14] = -o[2]; return m; };
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const worst = (a, b) => { let w = 0; for (let i = 0; i < 16; i++) w = Math.max(w, Math.abs(a[i] - b[i])); return w; };

let dir = opt('dir', ''), made = false;
if (!dir) { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parts-')); made = true; const r = spawnSync(opt('python', 'python3'), ['-B', path.join(HERE, 'test_parts.py'), `--poses=${dir}`, '--fast'], { encoding: 'utf8' }); if (r.status) { console.log(r.stderr); process.exit(2); } }
const toRad = (s) => { const o = { ...s }; for (const [k, j] of [['spin', 'spin'], ['rotor', 'rotor']]) if (o[k] != null) o[j] = o[k] * Math.PI / 180; if (s.blade_pitch != null) o.bladePitch = s.blade_pitch; if (s.rotor_k != null) o.rotorK = s.rotor_k; if (s.wheel_s != null) o.wheelS = s.wheel_s; return o; };
/** What a file holds, read number by number with DataView: [positions, normals, indices, min, max of the accessor] of each primitive */
function slowly(u8) { const d = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), nj = d.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + nj))), out = [];
  const get = (i) => { const a = J.accessors[i], n = a.count * (a.type === 'VEC3' ? 3 : 1), o = 28 + nj + J.bufferViews[a.bufferView].byteOffset, q = new Array(n); for (let k = 0; k < n; k++) q[k] = a.componentType === 5126 ? d.getFloat32(o + 4 * k, true) : a.componentType === 5123 ? d.getUint16(o + 2 * k, true) : d.getUint32(o + 4 * k, true); return q; };
  J.nodes.forEach((q) => { if (q.mesh != null) for (const p of J.meshes[q.mesh].primitives) out.push([get(p.attributes.POSITION), get(p.attributes.NORMAL), get(p.indices), J.accessors[p.attributes.POSITION].min, J.accessors[p.attributes.POSITION].max]); }); return out; }
function readerFault(file) {      // '' or what is wrong
  const buf = fs.readFileSync(file), want = slowly(new Uint8Array(buf)), odd = new Uint8Array(buf.length + 3); odd.set(buf, 3); let n = 0;      // odd: bytes that do not start at a multiple of 4
  for (const [what, b] of [['Buffer', buf], ['Uint8Array', new Uint8Array(buf)], ['Uint8Array at an odd place', odd.subarray(3)], ['ArrayBuffer', new Uint8Array(buf).buffer]]) { const { prims } = readPartsGLB(b); if (prims.length !== want.length) return `${what}: ${prims.length} primitives, ${want.length} in the file`;
    for (let i = 0; i < prims.length; i++) { const p = prims[i], [pos, nrm, idx, lo, hi] = want[i], same = (a, b2) => a.length === b2.length && b2.every((v, k) => v === a[k]);
      if (!same(p.pos, pos) || !same(p.nrm, nrm) || !same(p.idx, idx)) return `${what}: primitive ${i}: ${p.pos.length} / ${p.nrm.length} / ${p.idx.length} numbers, ${pos.length} / ${nrm.length} / ${idx.length} in the file, or other values`;
      for (let k = 0; k < p.pos.length; k++) if (!(p.pos[k] >= lo[k % 3] - 1e-6 && p.pos[k] <= hi[k % 3] + 1e-6)) return `${what}: primitive ${i}: a position outside min / max of its accessor`;
      if (p.idx.some(v => v >= p.pos.length / 3)) return `${what}: primitive ${i}: an index beyond the vertices`; n += p.idx.length / 3; } }
  return ''; }
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('_poses.json')).sort()) {
  const stem = f.replace('_poses.json', ''), { json, prims } = readPartsGLB(fs.readFileSync(path.join(dir, stem + '.glb'))), rig = new PartRig(json); let w = 0, n = 0, wl = 0, at = '';
  for (const row of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) {
    const st = toRad(row.state), W = rig.world(st);
    json.nodes.forEach((q, i) => { const want = row.nodes[q.name]; if (!want) return; n++; const e = worst(mul(W[i], inv(rig.abs[i])), want); if (e > w) { w = e; at = q.name + ' ' + JSON.stringify(row.state); } });      // the rig's matrix of a node x its rest place = the motion of the part
    const L = new Map(rig.local(st).map(q => [q.node, q])), M = []; const go = (i) => M[i] || (M[i] = (() => { const q = L.get(i), t = q ? q.t : rig.t0[i], [x, y, z, s] = q ? q.q : [0, 0, 0, 1];
      const m = new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + z * s), 2 * (x * z - y * s), 0, 2 * (x * y - z * s), 1 - 2 * (x * x + z * z), 2 * (y * z + x * s), 0, 2 * (x * z + y * s), 2 * (y * z - x * s), 1 - 2 * (x * x + y * y), 0, t[0], t[1], t[2], 1]); return rig.up[i] < 0 ? m : mul(go(rig.up[i]), m); })());
    json.nodes.forEach((_, i) => { wl = Math.max(wl, worst(go(i), W[i])); });
  }
  const rf = readerFault(path.join(dir, stem + '.glb')); say(!rf, stem + ': read as a Buffer, a Uint8Array and an ArrayBuffer', rf || `${prims.length} primitives, every position, normal and index`);
  say(w < 2e-5 && wl < 2e-5 && prims.length > 0, stem, `${n} node poses, largest difference ${w.toExponential(1)} (local transforms ${wl.toExponential(1)})${w >= 2e-5 ? ' at ' + at : ''}`);
}
if (made) fs.rmSync(dir, { recursive: true });

// ---------------------------------------------------------------- time rules
say(spoilerAt(20.3, 20) === 0 && Math.abs(spoilerAt(21, 20) - 0.5) < 1e-9 && spoilerAt(21.6, 20) === 1 && spoilerAt(44, 20, 44.4) === 1 && Math.abs(spoilerAt(45.9, 20, 44.4) - 0.5) < 1e-9 && spoilerAt(47.5, 20, 44.4) === 0 && spoilerAt(5, null) === 0, 'spoilerAt: 0.4 s, up in 1.2 s, in over 3 s', 'a function of time alone, so no frame step in it');
const roll = (dt) => { const S = {}; let gear = 1; const v0 = 30; for (let i = 0; i * dt < 10 - 1e-9; i++) { const t = i * dt; const ground = t < 4; gear = t < 6 ? 1 : 0.5; wheelStep(S, { ds: ground ? v0 * dt : 0, ground, gear }, dt); } return S; };
const R = [1 / 60, 0.04, 0.1, 0.25, 0.5].map(roll), s0 = R[0].s; say(R.every(q => Math.abs(q.s - s0) < 0.02 * 1 && q.v === 0), 'wheelStep: no slip, the same at five frame steps', R.map(q => q.s.toFixed(3)).join(' ') + ' m');
say(Math.abs(roll(0.04).s - (120 + 30 * 40 * (1 - Math.exp(-2 / 40)) + 30 * Math.exp(-2 / 40) / 3)) < 0.05, 'wheelStep: 120 m on the ground, runs on for 2 s, braked when the gear moves');
{ const S = { s: 0, v: 0 }; let most = 0, prev = 0; const r = 0.54; for (let i = 0; i < 900; i++) { const v = i < 450 ? i / 10 : (900 - i) / 10; wheelStep(S, { ds: v / 30 }, 1 / 30); const a = wheelAngle(S, r, 1 / 30, 9, 30); most = Math.max(most, Math.abs(a - prev)); prev = a; }
  say(most <= 0.4 * 2 * Math.PI / 9 + 1e-9, 'wheelAngle: never more than 0.4 of an opening between two pictures, no jump on the way back', `${(most * 180 / Math.PI).toFixed(1)} deg, openings 40 deg apart`); }
{ const a = gearSequence(1), b = gearSequence(0), c = gearSequence(0.5); say(a.leg === 0 && a.door === 0 && a.doorDown === 1 && b.leg === 1 && b.door === 0 && b.doorDown === 0 && c.leg > 0.49 && c.leg < 0.51 && c.door === 1, 'gearSequence: doors before and after the leg'); }
{ const rig = new PartRig({ nodes: [{ name: 'w', extras: { pivot: { kind: 'wheel', origin: [0, 0, 0], axis: [1, 0, 0], axes: 'gltf', r: 0.5 } } }] }), q = (s) => rig.local(s)[0].q[0]; say(Math.abs(q({ wheelS: 0.5 }) - Math.sin(0.5)) < 1e-9 && q({ roll: 0.5 }) === q({ wheelS: 0.5 }) && q({ aileron: 1 }) === 0, 'wheelS: metres rolled / radius; its older name roll is still read'); }
say(stepToward(0.2, 1, 0.5, 1) === 0.7 && stepToward(0.9, 1, 0.5, 1) === 1 && Math.abs(stepToward(0.9, 0, 0.5, 1, 0.2) - 0.8) < 1e-12, 'stepToward');
say(pathAt([[0, 0, 0, 0], [10, 1, 0, 2], [20, 3, 0, 2]], 15).join() === '2,0,2' && pathAt([[0, 0, 0, 0], [10, 1, 0, 2]], 99).join() === '1,0,2', 'pathAt');

// ---------------------------------------------------------------- the app's own kinematics on a whole aircraft
const HWD = path.resolve(HERE, '../../../..'), demo = path.join(HWD, 'out/fleet/build/demo.glb'), kin = path.join(HWD, 'js/aircraft/kinematics.js');
if (fs.existsSync(demo) && fs.existsSync(kin)) {
  const { Kinematics } = await import(kin), { convertGLB } = await import(path.join(HWD, 'js/aircraft/glb.js')), buf = fs.readFileSync(demo), rig = new PartRig(readJSON(buf)), m = await convertGLB(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)), K = new Kinematics(m); let w = 0, n = 0; const kinds = new Set();
  // the app's frame: x forward, y up, z starboard, origin at the main contact: local = (-Z, Y, X) - origin
  for (const [a, b] of [[{ gear: 1, flaps: 22 }, { gear: 1, flap: 22 }], [{ gear: 0.55, flaps: 30, roll: 0.6, pitch: -0.4, yaw: 0.5 }, { gear: 0.55, flap: 30, aileron: 0.6, elevator: -0.4, rudder: 0.5 }], [{ gear: 0, bladePitch: 12, rotorAng: 1.1 }, { gear: 0, bladePitch: 12, spin: 1.1 }]]) {
    const P = K.pose(a), W = rig.world(b);
    for (const i of K.movers) { const part = m.parts[i], j = rig.names.indexOf(part.id), kd = part.pivot.kind; if (j < 0 || kd === 'steer' || (kd === 'gear_door' && rig.pv[j].seq === undefined && rig.pv[j].rest)) continue; if (K.unsupported.some(u => u.startsWith(part.id + ':'))) continue; kinds.add(kd); n++;
      const G = mul(W[j], inv(rig.abs[j])), o = part.pivot.origin, g = rig.abs[j], q = (M, p) => [0, 1, 2].map(k => M[k] * p[0] + M[4 + k] * p[1] + M[8 + k] * p[2] + M[12 + k]);        // compare what happens to three points
      for (const d of [[0, 0, 0], [0.5, 0.2, -0.3], [-0.4, 0.3, 0.6]]) { const pg = [g[0] + d[0], g[1] + d[1], g[2] + d[2]], pl = [o[0] - d[2], o[1] + d[1], o[2] + d[0]], x = q(G, pg), y = q(P[i], pl); const dx = [-(x[2] - pg[2]), x[1] - pg[1], x[0] - pg[0]], dy = [y[0] - pl[0], y[1] - pl[1], y[2] - pl[2]]; w = Math.max(w, ...dx.map((v, k) => Math.abs(v - dy[k]))); } }
  }
  say(w < 1e-4, `the smoke-test aircraft poses as with js/aircraft/kinematics.js`, `${n} poses of ${[...kinds].join(', ')}; largest difference ${(w * 1000).toFixed(3)} mm`);
} else console.log('SKIP  comparison with js/aircraft/kinematics.js (no out/fleet/build/demo.glb here)');
function readJSON(b) { const n = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + n).toString('utf8')); }
console.log(bad ? `${bad} faults` : 'all pass'); process.exit(bad ? 1 : 0);
