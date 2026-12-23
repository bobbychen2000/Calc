// Wheel wells of imported models that lack them. Pure arithmetic on the vertex arrays (js/live/models.js decodeModel, node tests).
//
//   main gear bay   the 787's belly opens (its doors are pieces of their own), but there is nothing behind them: one looked through
//                   the fuselage at the inside of the opposite window row. A dark bay is built up to just under the skin.
//   nose gear bay   the noses of the 777 and 787 models are closed skin, and the nose legs of the models stand and swing through it. A dark
//                   copy of the skin, 12 mm outside it, marks the opening: a wheel that passes it is gone, as in a dark bay. The rear part
//                   shows as long as the leg is out, the front part only while the front doors are open.
//   nose gear doors front pair (open only while the leg moves) and rear pair (open while the leg is down) of both types, cut from
//                   the model's own skin so that they carry its paint.
//
// obs: 777-300ER A7-BEP (30 Apr 2025), G-STBO (12 Sep 2025), N2737U (30 Apr 2025), all with the gear down (titles, licences:
// docs/ATTRIBUTION.md): one door each side beside the nose leg, open, from about 1.55 m ahead to 0.3 m behind the axle, 0.75-0.8 m
// deep, nothing open further forward. 787: from 1.22 m ahead to 0.12 m behind the axle, 0.62 m from the centre line, lower edge 1.31-1.37 m
// above the ground (js/aircraft/model.js gear787, the photographs measured there). inf: that a second pair ahead of it shuts again once the
// leg is down, its length (long enough for the wheels when they are up), and what the bays look like inside.
import { rotAbout, at } from './gearmotion.js';
const SUNK = 0.07;                                                            // the front doors and the bay above them are built this far inside the skin: shut, nothing of them may show, and the noses have hollows
const OFF = 0.012;                                                            // patches and shut doors: distance from the skin (model units, about 1 m)
// nose: x of the axle (null = from the rig), half = half width of the opening, rear / front = its two parts, metres ahead of the axle; door = the rear doors' length
const WELLS = {
  b77w: { nose: { half: 0.74, rear: [-0.45, 1.55], front: [1.57, 3.95], door: [-0.30, 1.55] } },
  b772: { nose: { half: 0.74, rear: [-0.45, 1.55], front: [1.57, 3.95], door: [-0.30, 1.55] } },
  b788: { nose: { axle: -5.41, half: 0.62, rear: [-0.40, 1.20], front: [1.22, 3.10], door: [-0.12, 1.20] }, main: true },
};
export const hasWell = (key) => !!WELLS[key];

/** S = { pos, nrm, uv, zone, extra, idx, nv, draws, mats } as in decodeModel, on the mesh as drawn; R = buildGearRig's result, which gets
 *  the new moving parts. -> the same arrays with the new pieces after the old ones (unchanged S if the model needs none) */
export function addWells(key, S, R) {
  const W = WELLS[key]; if (!W || !R) return S;
  const P = [], N = [], U = [], Z = [], X = [], I = new Map(), mats = S.mats.slice(), dark = mats.push({ kind: 'dark', color: [0.045, 0.045, 0.048], tex: -1, rough: 0.9, metal: 0, white: 1 }) - 1, primer = mats.push({ kind: 'dark', color: [0.52, 0.53, 0.50], tex: -1, rough: 0.6, metal: 0, white: 1 }) - 1;
  const boneNo = (name) => { let n = R.names.indexOf(name); if (n < 0) n = R.names.push(name) - 1; return n; };
  const vert = (p, n, uv, z, bone) => { P.push(...p); N.push(...n); U.push(...uv); Z.push(z); X.push(z === 4 ? 4 + 4 * 0.05 + boneNo(bone) * 0.0005 : z); return S.nv + Z.length - 1; };   // role 4: stays when the legs are put away
  const tri = (m, a, b, c) => { let L = I.get(m); if (!L) I.set(m, L = []); L.push(a, b, c); };
  const skin = skinRays(S);
  // a sheet over the grid xs x zs: fn(x, z) -> { p, n, uv }, drawn with material m
  const sheet = (xs, zs, fn, m, bone, flip) => { const id = xs.map(x => zs.map(z => { const q = fn(x, z); return q && vert(q.p, q.n, q.uv || [0, 0], bone ? 4 : 0, bone); })); for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) { const a = id[i][j], b = id[i + 1][j], c = id[i + 1][j + 1], d = id[i][j + 1]; if ([a, b, c, d].some(v => v == null)) continue; flip ? (tri(m, a, c, b), tri(m, a, d, c)) : (tri(m, a, b, c), tri(m, a, c, d)); } };
  const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

  if (W.nose) {
    const w = W.nose, xa = w.axle ?? R.rig.nose.C[0], h = w.half, on = (off, up = 0) => (x, z) => { const q = skin(x, z).lo; return q && { p: [x + q.n[0] * off, q.y + q.n[1] * off + up, z + q.n[2] * off], n: q.n, uv: q.uv, m: q.m }; };
    // dark openings: the rear one is drawn outside the skin and pulled in when the doors are shut, the front one the other way round
    const covers = R.rig.covers ||= [];
    sheet(span(xa + w.rear[0], xa + w.rear[1], 8), span(-h, h, 10), on(OFF), dark, 'nWell'); covers.push({ bone: 'nWell', move: [0, 3 * OFF, 0], seq: 'doorDown', when: 0 });
    sheet(span(xa + w.front[0], xa + w.front[1], 10), span(-h, h, 10), on(OFF, SUNK), dark, 'nWellF'); covers.push({ bone: 'nWellF', move: [0, -SUNK, 0], seq: 'door', when: 1 });
    for (const sg of [-1, 1]) {
      const s = sg < 0 ? 'P' : 'S', zs = span(sg * 0.012, sg * h, 6);
      const plate = (x0, x1, bone, open, seq) => {
        // hinge along the outer edge, straight, at the skin; `open` > 0: built standing open by that angle
        const q0 = skin(x0, sg * h).lo, q1 = skin(x1, sg * h).lo; if (!q0 || !q1) return; const hinge = [x0, q0.y, sg * h], ax = [x1 - x0, q1.y - q0.y, 0], turn = sg * (x1 > x0 ? -1 : 1);
        const T = open ? rotAbout(hinge, ax, turn * open) : null, D = open ? rotAbout([0, 0, 0], ax, turn * open) : null, put = (off, side) => (x, z) => { const q = on(off, open ? 0 : SUNK)(x, z); if (!q) return null; const n = side < 0 ? q.n.map(v => -v) : q.n; return { p: T ? at(T, q.p) : q.p, n: D ? at(D, n) : n, uv: q.uv }; };
        const xs = span(x0, x1, 8), m = skin((x0 + x1) / 2, sg * h * 0.5).lo.m;
        sheet(xs, zs, put(open ? OFF : -0.6 * OFF, 1), m, bone, sg > 0); sheet(xs, zs, put(open ? -0.02 : -0.6 * OFF - 0.02, -1), primer, bone, sg < 0);
        R.rig.doors.push({ bone, P: hinge, h: ax, ang: open ? -turn * open : turn * 95 * Math.PI / 180, seq, nose: true, sunk: open ? 0 : SUNK });
      };
      plate(xa + w.front[0], xa + w.front[1], 'nFront' + s, 0, 'door');
      plate(xa + w.door[0], xa + w.door[1], 'nRear' + s, 99 * Math.PI / 180, 'shut');   // 99 = hangs straight down: the skin falls 9 deg towards the keel there
    }
  }
  if (W.main) {
    // the bay of each main leg: roof 0.08 under whatever skin is above it (at most 0.2 above the axis of the fuselage), walls down to the doors
    for (const D of R.rig.doors.filter(d => /^door[PS]$/.test(d.bone))) {
      const sg = D.P[2] < 0 ? -1 : 1, x0 = D.x[0] + 0.01, x1 = D.x[1] - 0.01, xs = span(x0, x1, 10), zi = D.in0 + 0.005, zs = [...span(zi, 2.5, 6), ...span(2.6, D.out + 0.35, 7)].map(z => z * sg);
      const roof = (x, z) => { let y = 0.2; for (const dx of [-0.12, 0, 0.12]) for (const dz of [-0.08, 0, 0.08]) { const q = skin(Math.min(x1, Math.max(x0, x + dx)), z + dz).hi; if (q) y = Math.min(y, q.y - 0.08); } return y; };
      sheet(xs, zs, (x, z) => ({ p: [x, roof(x, z), z], n: [0, -1, 0] }), dark, null, sg < 0);
      const low = (x, z) => { const q = skin(x + (x < (x0 + x1) / 2 ? -0.12 : 0.12), z).lo; return q ? q.y + 0.015 : roof(x, z); };   // the edge of the opening
      for (const [x, n] of [[x0, 1], [x1, -1]]) { const id = zs.map(z => [vert([x, roof(x, z), z], [n, 0, 0], [0, 0], 0), vert([x, Math.min(roof(x, z), low(x, z)), z], [n, 0, 0], [0, 0], 0)]); for (let j = 0; j + 1 < zs.length; j++) { tri(dark, id[j][0], id[j + 1][0], id[j + 1][1]); tri(dark, id[j][0], id[j + 1][1], id[j][1]); } }
      const id = xs.map(x => [vert([x, roof(x, zs[0]), zs[0]], [0, 0, sg], [0, 0], 0), vert([x, D.P[1] + 0.02, zs[0]], [0, 0, sg], [0, 0], 0)]); for (let j = 0; j + 1 < xs.length; j++) { tri(dark, id[j][0], id[j + 1][0], id[j + 1][1]); tri(dark, id[j][0], id[j + 1][1], id[j][1]); }
    }
  }
  const nv = S.nv + Z.length, grow = (A, B, k) => { const C = new A.constructor(nv * k); C.set(A.subarray(0, S.nv * k)); C.set(B, S.nv * k); return C; }, extra = new Float32Array(nv * 4); extra.set(S.extra.subarray(0, S.nv * 4)); X.forEach((x, i) => { extra[(S.nv + i) * 4] = x; });
  const extraIdx = [], draws = S.draws.slice(); for (const [mat, L] of I) { draws.push({ mat, first: S.idx.length + extraIdx.length, count: L.length }); for (const i of L) extraIdx.push(i); }
  const idx = new Uint32Array(S.idx.length + extraIdx.length); idx.set(S.idx); idx.set(extraIdx, S.idx.length);
  return { pos: grow(S.pos, P, 3), nrm: grow(S.nrm, N, 3), uv: grow(S.uv, U, 2), zone: grow(S.zone, Z, 1), extra, idx, nv, draws, mats };
}
// vertical ray casts on the skin (all but gear, doors, glass edges): (x, z) -> { lo, hi } lowest / highest hit { y, n (outward), uv, m }
function skinRays(S) {
  const C = 0.4, g = new Map(), { pos, nrm, uv, zone, idx } = S, mat = new Int32Array(idx.length / 3); for (const d of S.draws) for (let i = d.first; i < d.first + d.count; i += 3) mat[i / 3] = d.mat;
  for (let t = 0; t < idx.length; t += 3) { const v = [idx[t], idx[t + 1], idx[t + 2]]; if (v.some(i => zone[i] === 3 || zone[i] === 4 || zone[i] === 8 || zone[i] === 2)) continue; const xs = v.map(i => pos[i * 3]), zs = v.map(i => pos[i * 3 + 2]); for (let x = Math.floor(Math.min(...xs) / C); x <= Math.floor(Math.max(...xs) / C); x++) for (let z = Math.floor(Math.min(...zs) / C); z <= Math.floor(Math.max(...zs) / C); z++) { const k = x * 65536 + z; let L = g.get(k); if (!L) g.set(k, L = []); L.push(t); } }
  return (x, z) => {
    let lo = null, hi = null; for (const t of g.get(Math.floor(x / C) * 65536 + Math.floor(z / C)) || []) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3], bz = pos[b * 3 + 2], cx = pos[c * 3], cz = pos[c * 3 + 2], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
      const w0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, w1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w2 = 1 - w0 - w1; if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
      const y = w0 * pos[a * 3 + 1] + w1 * pos[b * 3 + 1] + w2 * pos[c * 3 + 1]; if (lo && y > lo.y && hi && y < hi.y) continue; const mixv = (A, k, q) => w0 * A[a * k + q] + w1 * A[b * k + q] + w2 * A[c * k + q];
      let n = [0, 1, 2].map(q => mixv(nrm, 3, q)); const l = Math.hypot(...n) || 1; n = n.map(v => v / l); const hit = { y, n, uv: [mixv(uv, 2, 0), mixv(uv, 2, 1)], m: mat[t / 3] }; if (!lo || y < lo.y) lo = hit; if (!hi || y > hi.y) hi = hit;
    }
    if (lo && lo.n[1] > 0) lo.n = lo.n.map(v => -v); return { lo, hi };
  };
}
