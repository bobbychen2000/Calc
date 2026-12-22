// Test of js/aircraft/shared_state.js: does the shared state of the three projects (LIST.md, question 8) move our parts the way it says?      nice -n 19 node tools/models/fleet/parts/test_shared_state.mjs [options]
//   --app=<folder with js/aircraft>     whose glb.js, kinematics.js, models.js and models to use (default: this project; another work tree of it to test newer models)      --only=PC12,SF50,parts,round
//   --file=<x.glb>                      one more aircraft: a build of the fleet library, for example out/fleet/build/c172.glb          --shared=<file>   another shared_state.js (to see that a wrong one fails)
//   --python=python3                    for the parts of export.py (a bogie, a flap with spoilers, a rotor); without numpy they are skipped
// Nothing here trusts a sign in a file: every check moves the real triangles through toKinematics / toPartRig and looks where the points go (trailing edge down, nose right, blades leading edge first).
// PASS, FAIL; KNOWN: a fault of a model file, named in KNOWN_FAULTS; SKIP. Exit code 1 on any FAIL.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const HERE = path.dirname(fileURLToPath(import.meta.url)), HWD = path.resolve(HERE, '../../../..'), opt = (k, d) => (process.argv.find(a => a.startsWith(`--${k}=`)) || `=${d}`).split('=').slice(1).join('=');
const APP = path.resolve(opt('app', HWD)), ONLY = opt('only', 'PC12,SF50,parts,round').split(',');
const { toKinematics, fromKinematics, toPartRig, fromPartRig, limitsOf, pivotToShared, NEW_KINDS, SENSE, tableAt } = await import(path.resolve(opt('shared', path.join(HWD, 'js/aircraft/shared_state.js'))));
const { Kinematics, rotAbout } = await import(path.join(APP, 'js/aircraft/kinematics.js')), { convertGLB, unpackGLB, parseGLB } = await import(path.join(APP, 'js/aircraft/glb.js')), MODELS = await import(path.join(APP, 'js/aircraft/models.js'));
const { PartRig, readPartsGLB } = await import(path.join(HWD, 'js/aircraft/parts_kin.js'));

const KNOWN_FAULTS = { 'SF50 fan: leading edges first': "the axis of the fan's pivot points aft, but its blades are drawn for a fan that turns clockwise seen from behind (tools/models/sf50/sf50_nacelle.py build_fan): turn the axis round, or mirror the blades" };
let bad = 0, n = 0; const say = (ok, name, text = '') => { const k = !ok && KNOWN_FAULTS[name]; if (!ok && !k) bad++; n++; console.log(`${ok ? 'PASS ' : k ? 'KNOWN' : 'FAIL '} ${name}${text ? ': ' + text : ''}${k ? '\n      ' + k : ''}`); };
const at = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const D = Math.PI / 180, mm = (v) => (v * 1000).toFixed(0) + ' mm', near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
/** mean of the points whose coordinate k is in the lowest (end = -1) or highest (+1) tenth of its range */
function edge(P, k, end) { let lo = Infinity, hi = -Infinity; for (const p of P) { if (p[k] < lo) lo = p[k]; if (p[k] > hi) hi = p[k]; } const lim = end < 0 ? lo + 0.1 * (hi - lo) : hi - 0.1 * (hi - lo), Q = P.filter(p => end < 0 ? p[k] <= lim : p[k] >= lim); return [0, 1, 2].map(i => Q.reduce((s, p) => s + p[i], 0) / Q.length); }
/** Which way the blades of a rotor have to turn, by their own shape: the forward edge of a blade is its leading edge. tri = corners about the hub, x forward -> + clockwise seen from behind, - the other way */
function bladeSense(tri) {
  let R = 0; for (const p of tri) R = Math.max(R, Math.hypot(p[1], p[2])); let c = 0, a = 0;
  for (let i = 0; i < tri.length; i += 3) { const [A, B, C] = [tri[i], tri[i + 1], tri[i + 2]], u = B.map((v, k) => v - A[k]), w = C.map((v, k) => v - A[k]), q = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], S = Math.hypot(...q), y = (A[1] + B[1] + C[1]) / 3, z = (A[2] + B[2] + C[2]) / 3, r = Math.hypot(y, z);
    if (!(S > 0) || r < 0.55 * R || r > 0.85 * R) continue; c -= q[0] * (q[2] * y - q[1] * z) / r / S; a += S; }
  return c / a;
}

// ---------------------------------------------------------------- whole aircraft: shared state -> kinematics.js -> where do the points go
async function aircraft(type, f = path.join(APP, 'js/aircraft/models', type.toLowerCase() + '.glb')) {
  if (!fs.existsSync(f)) return console.log('SKIP  ' + type + ': no ' + f);
  const b = fs.readFileSync(f), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), m = await convertGLB(unpackGLB ? await unpackGLB(ab) : ab, (MODELS.MODEL_LOAD_OPTS && MODELS.MODEL_LOAD_OPTS(type, {})) || {});
  const K = new Kinematics(m), P = m.parts, L = limitsOf(P), T = (what) => type + ' ' + what, idx = (id) => P.findIndex(p => p.id === id);
  const riders = (i) => { const s = new Set([i]); let more = true; while (more) { more = false; P.forEach((p, j) => { if (!s.has(j) && s.has(p.parent)) { s.add(j); more = true; } }); } return s; };
  const pts = (i, tri = false) => { const s = riders(i), out = []; for (const g of m.groups) { if (!(s.has(g.mover) || s.has(g.part)) || !g.opaque || g.show === 'air') continue; const d = g.opaque; if (tri) for (const k of d.idx) out.push([d.pos[3 * k], d.pos[3 * k + 1], d.pos[3 * k + 2]]); else for (let k = 0; k < d.pos.length; k += 3) out.push([d.pos[k], d.pos[k + 1], d.pos[k + 2]]); } return out; };
  const pose = (s) => K.pose(toKinematics(s, L)), cache = new Map(), E = (id, k, end) => { const q = id + k + end; if (!cache.has(q)) cache.set(q, edge(pts(idx(id)), k, end)); return cache.get(q); };
  const go = (id, k, end, s) => { const p = E(id, k, end), q = at(pose(s)[idx(id)], p), o = at(pose({})[idx(id)], p); return q.map((v, i) => v - o[i]); };        // how the edge `end` of a part along axis k moves from the rest state
  const has = (id) => idx(id) >= 0 && P[idx(id)].pivot, defl = (s, id) => { pose(s); return K.defl[id]; };        // the angle (deg) a state gives a part
  say(L.kinds.length > 5 && L.engines.length === 1, T('limits'), `flap table ${JSON.stringify(L.flapTable)}, ailerons ${L.aileron}, elevator ${L.elevator}, rudder ${L.rudder} deg, + of our trim is ${L.trim < 0 ? 'the other way round' : 'the same'}, ${L.engines[0].id} axis ${L.engines[0].sign > 0 ? 'forward' : 'AFT'}`);

  { const r = ['flap_R', 'flap_L'].map(id => go(id, 0, -1, { flaps: 1 })), s = { flaps: 15 / L.flapTable[1][1] }, h = go('flap_R', 0, -1, s), a = defl(s, 'flap_R');
    say(r.every(d => d[1] < -0.1) && near(r[0][1], r[1][1], 2e-3) && h[1] < 0 && h[1] > r[0][1] && near(a, 15), T('flaps 1: trailing edges down on both sides'), `${mm(-r[0][1])}, ${mm(-r[1][1])}; the share of 15 deg gives ${a.toFixed(2)} deg`); }
  { const a = go('aileron_R', 0, -1, { ctlRoll: 1 }), b2 = go('aileron_L', 0, -1, { ctlRoll: 1 }); say(a[1] > 0.02 && b2[1] < -0.02, T('ctlRoll + : right aileron up, left aileron down'), `${mm(a[1])}, ${mm(b2[1])}`);
    const s = { aileronR: 6 * D, aileronL: -share2(6, L) * D }, r = defl(s, 'aileron_R'), l = defl(s, 'aileron_L'); say(near(r, 6) && go('aileron_R', 0, -1, s)[1] < -0.01 && near(l, -share2(6, L)) && go('aileron_L', 0, -1, s)[1] > 0.01, T('aileronR + (rad): trailing edge down by that angle'), `${r.toFixed(3)} deg, the left one ${l.toFixed(3)}`); }
  const el = has('elevator_R') ? ['elevator_R', 'elevator_L'] : ['ruddervator_R', 'ruddervator_L'], vt = el[0] === 'ruddervator_R';
  { const r = el.map(id => go(id, 0, -1, { ctlPitch: 1 })[1]); say(r.every(v => v > 0.02), T(`ctlPitch + (nose up): trailing edges of ${el[0].slice(0, -2)}s up`), r.map(mm).join(', '));
    const q = el.map(id => go(id, 0, -1, { elevator: 5 * D })[1]), a = defl({ elevator: 5 * D }, el[0]); say(q.every(v => v < -0.01) && near(a, 5), T('elevator + (rad): trailing edge down by that angle'), `${a.toFixed(3)} deg`); }
  { const ids = vt ? el : ['rudder'], r = ids.map(id => go(id, 0, -1, { ctlYaw: 1 })[2]); say(r.every(v => v > 0.01), T('ctlYaw + (nose right): trailing edge to starboard'), ids.map((id, i) => `${id} ${mm(r[i])}`).join(', '));
    if (!vt) { const a = defl({ rudder: 10 * D }, 'rudder'); say(near(a, 10) && go('rudder', 0, -1, { rudder: 10 * D })[2] > 0.01, T('rudder + (rad): trailing edge to starboard by that angle'), `${a.toFixed(3)} deg`); } }
  if (has('yaw_sas_R')) { const r = ['yaw_sas_R', 'yaw_sas_L'].map(id => go(id, 0, -1, { ctlYaw: 1 })[2]); say(r.every(v => v > 0), T('yaw-damper surfaces: trailing edge to starboard'), r.map(mm).join(', ') + ' (they follow the pedals; on the aircraft a damper of its own moves them)'); }
  if (has('stabilizer')) { const a = go('stabilizer', 0, 1, { stabTrim: 2 * D }), b2 = go('stabilizer', 0, -1, { stabTrim: 2 * D }); say(a[1] < 0 && b2[1] > 0, T('stabTrim + : leading edge down, trailing edge up'), `${mm(a[1])}, ${mm(b2[1])}; ours is ${toKinematics({ stabTrim: 2 * D }, L).stabTrim} deg`); }
  const st = P.find(p => p.pivot && p.pivot.kind === 'steer');
  if (st && !K.unsupported.length) { const d = go(st.id, 0, 1, { steer: 8 * D }), a = defl({ steer: 8 * D }, st.id); say(d[2] > 0.01 && near(a, 8), T('steer + : the front of the nose wheel to starboard'), `${mm(d[2])}, ${a.toFixed(3)} deg (by the pedals: more than ${L.pedal} deg cannot be shown today)`); } else console.log(`SKIP  ${T('steer')}: ${st ? 'this kinematics.js does not know the kind' : 'no steered nose wheel in the file'}`);
  { const i = idx(L.engines[0].id), o = P[i].pivot.origin, M = pose({ engAng: [0.3] })[i], q = at(M, [o[0], o[1] + 1, o[2]]); say(q[2] - o[2] > 0.25, T(`engAng + : ${P[i].id} clockwise seen from behind`), `a point above the hub goes ${mm(q[2] - o[2])} to starboard`);
    const s = bladeSense(pts(i, true).map(p => p.map((v, k) => v - o[k]))), ours = L.engines[0].sign;      // the app turns `rotorAng` forward: does that take the leading edges first?
    say(Math.abs(s) > 0.1 && Math.sign(s) === ours, T(`${P[i].id}: leading edges first`), `the blades are made to turn ${s > 0 ? 'clockwise' : 'counter-clockwise'} seen from behind (${s.toFixed(2)}), rotorAng + turns ${ours > 0 ? 'clockwise' : 'counter-clockwise'}`); }
  if (has('blade_1') && L.feather > 0) { const p = P[idx('blade_1')].pivot, Q = pts(idx('blade_1')).filter(q => { const d = q.map((v, k) => v - p.origin[k]), r = d[0] * p.axis[0] + d[1] * p.axis[1] + d[2] * p.axis[2]; return r > 0.9 && r < 1.1; }), ext = (s) => { const M = pose(s)[idx('blade_1')], X = Q.map(q => at(M, q)[0]); return Math.max(...X) - Math.min(...X); };
    const w = [0, 20, L.feather].map(b3 => ext({ bladePitch: b3 })); say(w[0] < w[1] && w[1] < w[2], T('bladePitch + : coarser'), `depth of the blade along the shaft at 0, 20, ${L.feather} deg: ${w.map(mm).join(', ')}`); }
  const leg = P.find(p => p.pivot && p.pivot.kind === 'gear'); if (!leg) console.log(`SKIP  ${T('gear')}: fixed`);
  if (leg) { const c = m.contacts.parts.mainR, a = go(c, 1, -1, { gear: 0 }), door = P.find(p => p.pivot && p.pivot.kind === 'gear_door'), q = (g) => [defl({ gear: g }, c), door ? defl({ gear: g }, door.id) : 0], [l0, d0] = q(1), [l1] = q(0.95), [l2, d2] = q(0);
    say(a[1] > 0.2 && Math.abs(l0) < 1e-9 && Math.abs(l1) < 1e-9 && Math.abs(l2) > 60, T('gear 1 = down, 0 = up'), `the main wheel rises ${mm(a[1])}; at 0.95 the leg still stands (doors first); ${door ? door.id + ' ' + d0.toFixed(0) + ' deg with the gear down, ' + d2.toFixed(0) + ' up' : 'no door'}`); }
  { const d = P.find(p => p.pivot && p.pivot.kind === 'door'); if (d) { const a = defl({ doors: { [d.id]: 1 } }, d.id); say(near(a, d.pivot.open / D, 1e-4), T('doors { part: 1 } = open'), `${d.id} ${a.toFixed(0)} deg`); } }
  { const k = toKinematics({ pitch: 0.1, roll: -0.2 }, L); say(k.pitch === 0 && k.roll === 0, T('the attitude does not move the controls')); }
  // the pivots written the shared way: one rule for all, angle = the state value, about an axis that SENSE names
  { const flat = P.filter(p => p.pivot && SENSE[p.pivot.kind] && p.pivot.kind !== 'pitch'), out = flat.filter(p => { const q = pivotToShared(p.pivot), s = SENSE[q.kind]; return !(q.axis[0] * s[0] + q.axis[1] * s[1] + q.axis[2] * s[2] > 0.2); }), turned = flat.filter(p => pivotToShared(p.pivot) !== p.pivot).map(p => p.id);
    say(!out.length, T('pivotToShared: every axis on the side the list says'), `turned round: ${turned.join(', ') || 'none'}${out.length ? '; wrong: ' + out.map(p => p.id + ' ' + p.pivot.axis.map(v => v.toFixed(2))).join(', ') : ''}`);
    const p = P[idx('stabilizer')]; if (p && p.pivot) { const q = pivotToShared(p.pivot), a = rotAbout(q.origin, q.axis, 2 * D), b2 = pose({ stabTrim: 2 * D })[idx('stabilizer')]; say([...a].every((v, i) => near(v, b2[i], 1e-6)), T('stabilizer by the shared pivot = by kinematics.js'), `travel ${q.range} deg`); } }
}
const share2 = (deg, L) => deg / L.aileron[1] * -L.aileron[0];

// ---------------------------------------------------------------- the kinds kinematics.js does not know, on exported parts
function parts() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shared-')), env = { ...process.env, OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1' };
  const make = (part, ...a) => { const r = spawnSync(opt('python', 'python3'), ['-B', path.join(HERE, 'export.py'), part, ...a, '--axes=xfwd', '--fast', `--out=${dir}`], { encoding: 'utf8', env }); if (r.status) { console.log(`SKIP  ${part}: export.py: ${(r.stderr || r.stdout || '').trim().split('\n').pop()}`); return null; } return readPartsGLB(new Uint8Array(fs.readFileSync(path.join(dir, part + '.glb')))); };   // (a plain array: Buffer.slice does not copy)
  const inv = (o) => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; m[12] = -o[0]; m[13] = -o[1]; m[14] = -o[2]; return m; }, mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const cloud = (F, rig, i) => sane(F.prims.filter(p => p.node === i).flatMap(p => { const out = []; for (let k = 0; k < p.pos.length; k += 3) out.push([p.pos[k] + rig.abs[i][0], p.pos[k + 1] + rig.abs[i][1], p.pos[k + 2] + rig.abs[i][2]]); return out; }));
  /** the matrix of a node by parts_kin.js, and by NEW_KINDS on the shared pivot */
  const both = (rig, L, i, s) => { const A = mul(rig.world(toPartRig(s, L))[i], inv(rig.abs[i])), q = pivotToShared(rig.pv[i]), [deg, tr] = NEW_KINDS[q.kind](q, { ...s }); return [A, rotAbout(q.origin, q.axis, deg * D, tr)]; };
  const sane = (P) => { if (!P.length || P.some(p => p.some(v => !(Math.abs(v) < 20)))) throw new Error('positions of an exported part make no sense'); return P; };
  const same = ([A, B]) => Math.max(...[...A].map((v, i) => Math.abs(v - B[i]))) < 2e-5, find = (rig, kind) => rig.nodes.filter(i => rig.pv[i].kind === kind);
  try {
    let F = make('flap', 'fairings=0', 'spoilers=2'); if (F) { const rig = new PartRig(F.json), L = limitsOf(rig.info().map(q => ({ id: q.name, pivot: q.pivot }))), i = find(rig, 'flap')[0], j = find(rig, 'spoiler')[0], p = edge(cloud(F, rig, i), 0, -1), q = edge(cloud(F, rig, j), 0, -1);
      const a = [0.1, 0.4, 0.75, 1].map(f => both(rig, L, i, { flaps: f })), d = a.map(m => at(m[0], p).map((v, k) => v - p[k])); say(a.every(same) && d[3][1] < -0.05 && d[3][0] < -0.05 && d[0][0] / d[3][0] > d[0][1] / d[3][1], 'flap with a path as a table: aft first, then down', `at a tenth of the lever ${mm(-d[0][0])} aft and ${mm(-d[0][1])} down, at the end ${mm(-d[3][0])} and ${mm(-d[3][1])}`);
      const s = both(rig, L, j, { spoilers: 1 }), e = at(s[0], q); say(same(s) && e[1] - q[1] > 0.03, 'spoilers 1: trailing edge up', mm(e[1] - q[1])); }
    F = make('gear_main', 'axles=2'); if (F) { const rig = new PartRig(F.json), L = limitsOf(rig.info().map(q => ({ id: q.name, pivot: q.pivot }))), w = find(rig, 'wheel').sort((a, b) => rig.pv[a].origin[0] - rig.pv[b].origin[0]), [rear, front] = w.map(i => rig.pv[i].origin), i = w[1], r = rig.pv[i].r;
      const s = both(rig, L, i, { wheelS: 0.1 }), c = rig.pv[i].origin, t = at(s[0], [c[0], c[1] + r, c[2]]), g = at(s[0], [c[0], c[1] - r, c[2]]); say(same(s) && near(t[0] - c[0], Math.sin(0.1 / r) * r, 1e-4) && g[0] < c[0], 'wheelS + : the top of the tyre goes forward, no slip', `0.1 m rolled: top ${mm(t[0] - c[0])}, tread on the ground ${mm(g[0] - c[0])}`);
      const mid = rear.map((v, k) => (v + front[k]) / 2), pv = { kind: 'truck_tilt', origin: mid, axis: SENSE.truck_tilt, range: [-5, 15] }, [deg] = NEW_KINDS.truck_tilt(pv, { truckTilt: 13 * D }), M = rotAbout(mid, pv.axis, deg * D), a = at(M, rear), b = at(M, front); say(a[1] < rear[1] - 0.05 && b[1] > front[1] + 0.05, 'truckTilt + : rear wheels low (the pivot the bogie of parts/ does not have yet)', `rear axle ${mm(a[1] - rear[1])}, front axle ${mm(b[1] - front[1])}`); }
    F = make('gear_nose'); if (F) { const rig = new PartRig(F.json), L = limitsOf(rig.info().map(q => ({ id: q.name, pivot: q.pivot }))), i = find(rig, 'steer')[0], c = rig.abs[find(rig, 'wheel')[0]], A = mul(rig.world(toPartRig({ steer: 30 * D }, L))[i], inv(rig.abs[i])), f = at(A, [c[0] + 0.3, c[1], c[2]]), h = at(A, c); say(f[2] > h[2] + 0.1, 'steer + : nose wheel to the right, 30 deg, whatever the rudder does', `its front ${mm(f[2] - h[2])} to starboard`); }
    F = make('rotor'); if (F) { const rig = new PartRig(F.json), L = limitsOf(rig.info().map(q => ({ id: q.name, pivot: q.pivot }))), i = find(rig, 'rotor')[0], b = find(rig, 'blade_flap')[0], o = rig.abs[i], s = both(rig, L, i, { rotorAng: 0.3 }), q = at(s[0], [o[0] + 1, o[1], o[2]]), tip = edge(cloud(F, rig, b), 0, 1), up = both(rig, L, b, { rotorK: 1 }), h = at(up[1], tip)[1] - tip[1];
      say(same(s) && q[2] < o[2] - 0.25, 'rotorAng + : counter-clockwise seen from above', `the blade ahead goes ${mm(o[2] - q[2])} to port`); say(same(both(rig, L, b, { rotorK: 1 })) && h > 0.05, 'rotorK 0 .. 1: the blades hang at rest and cone up at speed', `tip ${mm(h)} higher`); }
    for (const turn of ['cw', 'ccw']) { F = make('fan', `turn=${turn}`); if (!F) break; const rig = new PartRig(F.json), L = limitsOf(rig.info().map(q => ({ id: q.name, pivot: q.pivot }))), i = find(rig, 'spin')[0], o = rig.abs[i], tri = []; for (const p of F.prims) if (/blade|fan|metal|composite|edge/.test(p.material.name)) for (const k of p.idx) tri.push([p.pos[3 * k], p.pos[3 * k + 1], p.pos[3 * k + 2]]);
      sane(tri); const s = bladeSense(tri), q = at(mul(rig.world(toPartRig({ engAng: [0.3] }, L))[i], inv(o)), [o[0], o[1] + 1, o[2]]); say(q[2] - o[2] > 0.25 && Math.abs(s) > 0.1 && Math.sign(s) === L.engines[0].sign && (turn === 'cw') === (s > 0), `fan turn=${turn}: engAng + is clockwise from behind for both, the blades and the axis agree`, `axis ${L.engines[0].sign > 0 ? 'forward' : 'aft'}, blade sense ${s.toFixed(2)}`); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// ---------------------------------------------------------------- there and back
function round() {
  const L = limitsOf([{ id: 'flap_R', pivot: { kind: 'flap', axis: [0, 0, 1], max: 40 } }, { id: 'aileron_R', pivot: { kind: 'aileron', axis: [0, 0, 1], range: [-20, 15], sign: 1 } }, { id: 'elevator_R', pivot: { kind: 'elevator', axis: [0, 0, 1], range: [-20, 15] } }, { id: 'rudder', pivot: { kind: 'rudder', axis: [0, 1, 0], range: [-25, 25] } },
    { id: 'stab', pivot: { kind: 'trim', axis: [0, 0, 1], range: [-4, 2] } }, { id: 'steer', pivot: { kind: 'steer', axis: [0, -1, 0], pedal_deg: 12 } }, { id: 'fan', pivot: { kind: 'spin', axis: [-1, 0, 0] } }]);
  let seed = 7, w = 0, wp = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, worst = (a, b) => Math.max(...Object.keys(a).map(k => typeof a[k] === 'object' ? 0 : Math.abs(a[k] - b[k])));
  for (let i = 0; i < 500; i++) { const k = { gear: rnd(), flaps: 40 * rnd(), rotorAng: 6 * rnd(), bladePitch: 60 * rnd(), roll: 2 * rnd() - 1, pitch: 2 * rnd() - 1, yaw: 2 * rnd() - 1, stabTrim: 6 * rnd() - 4, ailTrim: 10 * rnd(), rudTrim: 10 * rnd() }; w = Math.max(w, worst(k, toKinematics(fromKinematics(k, L), L)));
    const p = { gear: rnd(), flap: 40 * rnd(), spoiler: rnd(), roll: 900 * rnd(), steer: 60 * rnd(), spin: 6 * rnd(), bladePitch: 60 * rnd(), rotor: 6 * rnd(), rotorK: rnd(), aileron: 2 * rnd() - 1, elevator: 2 * rnd() - 1, rudder: 2 * rnd() - 1, trim: 6 * rnd() - 4 }; wp = Math.max(wp, worst(p, toPartRig(fromPartRig(p, L), L))); }
  say(w < 1e-9, 'kinematics.js state -> shared -> back', `500 states, largest difference ${w.toExponential(1)}`); say(wp < 1e-9, 'parts_kin.js state -> shared -> back', `500 states, largest difference ${wp.toExponential(1)}`);
  const c = toKinematics({ aileronL: 10 * D, aileronR: 10 * D }, L); say(c.roll < 0.2, 'two ailerons that droop together', `do not fit one roll input (roll ${c.roll.toFixed(2)}): kinematics.js needs aileronL and aileronR (proposed line)`);
  say(tableAt([[0, 0], [0.33, 10], [0.67, 20], [1, 30]], 0.5)[0] === 15, 'tableAt');
}

for (const t of ['PC12', 'SF50']) if (ONLY.includes(t)) await aircraft(t);
if (opt('file', '')) await aircraft(path.basename(opt('file', ''), '.glb').toUpperCase(), path.resolve(opt('file', '')));
if (ONLY.includes('parts')) parts();
if (ONLY.includes('round')) round();
console.log(bad ? `${bad} faults` : `${n} checks, no unexpected fault`); process.exit(bad ? 1 : 0);
