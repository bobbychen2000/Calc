// The apron close-range layer in the page (quality high and ultra; loaded by js/live/gates.js): what is drawn in detail near the camera, and where.
//  - engine vehicles (js/live/gate_system.js placeVehicles): same places, detailed meshes (js/world/gse_vehicles.js) nearer than RANGE.gear
//  - the push-back tractor of js/live/traffic.js: same place and heading, js/world/gse_tug.js
//  - jet bridges of the nearest stands: js/world/gse_bridge.js writes them into the engine's own meshes, on the engine's poses
//  - people and the small things round an aircraft (chocks, cones, hoses, containers): placed here by rule from the engine's state and the simulated time, so that
//    the same moment always looks the same [all inf: nobody has surveyed the ground handling of Hongqiao]
import { m4 } from '../math.js';
import { GSE_VS, GSE_FS, packTint } from './gse_shader.js';
import { NearLayer } from './gse_near.js';
import { Kit } from './gse_kit.js';
import { P } from './gse_mats.js';
import { tug } from './gse_tug.js';
import { person, CREW } from './gse_crew.js';
import { fitBridges } from './gse_bridge_fit.js';
import { VEH, belt, catering, stairs, variant } from './gse_vehicles.js';
import { vehicleSettings } from './gates.js';
import { makeTurn } from './gse_turn.js';
import { FlashClock } from './gse_flash.js';

// px: a person this tall on the screen gets the near form with face and hands (film: from the second number on, no picture has to be ready in time); foot: tyres of aircraft
export const RANGE = { gear: 170, crew: 135, tug: 420, stands: 150, px: 90, pxFilm: 60, foot: 260, src: 'inf' };
// the engine's paints are new and clean; these are the same after some years outside
const worn = (r, g, b) => (r > 0.8 && b < 0.2 ? (g > 0.5 ? [0.58, 0.32, 0.03] : [0.52, 0.13, 0.02]) : r < 0.2 && b > 0.35 ? [0.03, 0.075, 0.2] : r > 0.8 ? [0.67, 0.67, 0.65] : [r * r * 0.9, g * g * 0.9, b * b * 0.9]);
const LIB = {};
const MAN = [{ dirs: 14, res: 48 }, { dirs: 20, res: 84, bias: 0.02 }];   // (q: 0 far, 1 near; keys p_ / P_ people, w_ / W_ the ten phases of a step)
for (const n in CREW) for (const q of [0, 1]) LIB[(q ? 'P_' : 'p_') + n] = () => { const k = new Kit(), sit = CREW[n].pose === 'drive' || n === 'op_loader'; person(k, { ...CREW[n], q }); return { body: k, ao: { ...MAN[q], ground: sit ? null : 0 }, shade: sit ? null : [-0.26, -0.26, 0.30, 0.26, 0.55] }; };
for (const k in VEH) LIB[k] = VEH[k]; LIB.push = () => ({ ...tug(), shade: [-3.2, -2.25, 6.0, 2.25, 0.92] });
const WALK = 20; for (let i = 0; i < WALK; i++) for (const q of [0, 1]) LIB[(q ? 'W_' : 'w_') + i] = () => { const k = new Kit(); person(k, { pose: 'walk', ph: i / WALK, seed: 5, radio: true, q }); return { body: k, ao: MAN[q], shade: [-0.4, -0.3, 0.4, 0.3, 0.5] }; };

export function attachApron({ app, sys, G }) {
  const R = app.R, scene = app.scene; R.addProgram('gseI', GSE_VS, GSE_FS, { INSTANCED: 1 }); R.addProgram('gseP', GSE_VS, GSE_FS, { INSTANCED: 1, PANE: 1 }); R.addProgram('objG', GSE_VS, GSE_FS);
  const near = new Set(); sys.objUniforms = () => ({ uEmissiveBoost: 1, uFlash: flashU(), uNight: (R.extraCommon && R.extraCommon.uNight) || 0 }); const feet = new Map(), prepare = fitBridges(sys, G, near, feet);
  const FC = new FlashClock(), flashU = () => [FC.x % 1, FC.e], L = new NearLayer({ lib: LIB, uniforms: () => ({ uEmissiveBoost: 1, uFlash: flashU(), ...(app.flood || {}) }) }); L.footRange = 120;
  { const V = vehicleSettings(); for (const [k, S] of Object.entries(V.belts)) LIB[k] = () => belt(S); for (const [k, F] of Object.entries(V.caterings)) LIB[k] = () => catering(F); for (const [k, S] of Object.entries(V.stairs)) LIB[k] = () => stairs(S); }
  // the engine's vehicles: its instance lists are kept here and split by distance, what is near goes to the detailed meshes, the rest to the simple ones
  const lists = []; for (const k in sys.vehicleMeshes) { const far = sys.vehicleMeshes[k], set0 = far.setInstances.bind(far), Q = { k, far, a: new Float32Array(0), n: 0, sig: '', set0 }; far.setInstances = (a, n) => { Q.a = a.slice(0, 16 * n); Q.n = n; Q.sig = null; Q.tint = Array.from({ length: n }, (_, i) => packTint(worn(a[16 * i + 12], a[16 * i + 13], a[16 * i + 14]))); }; lists.push(Q); if (sys._inst && sys._inst[k] && sys._inst[k].n > 0) far.setInstances(sys._inst[k].a, sys._inst[k].n / 16); }
  function vehicles(cam) {
    for (const Q of lists) { const A = Q.a, rest = []; for (let i = 0; i < Q.n; i++) { const o = 16 * i, d = hyp(A[o + 3] - cam[0], A[o + 7] - cam[1], A[o + 11] - cam[2]); let near = d < RANGE.gear * (Q.k === 'cone' ? 0.6 : 1); if (near && turn && turn.blocked(Q.k, A[o + 3], A[o + 11])) continue; if (near) { const M = [A[o], A[o + 4], A[o + 8], 0, A[o + 1], A[o + 5], A[o + 9], 0, A[o + 2], A[o + 6], A[o + 10], 0, A[o + 3], A[o + 7], A[o + 11], 1]; const H = Math.abs(Math.round(A[o + 3] * 1.7 + A[o + 11] * 2.3)); near = L.put(variant(Q.k, H), M, { tint: Q.tint[i] + ((H & 3) << 22) }); } if (!near) rest.push(i); }
      const sig = rest.join(); if (sig !== Q.sig) { Q.sig = sig; const B = new Float32Array(Math.max(16, 16 * rest.length)); rest.forEach((i, j) => B.set(A.subarray(16 * i, 16 * i + 16), 16 * j)); Q.set0(B, rest.length); } }
  }
  const film = () => typeof window !== 'undefined' && window.SHA_FILM && window.SHA_FILM.on;
  const byStand = new Map(sys.gates.map(g => [g.id, g])), hyp = Math.hypot, place = (x, z, d, y = G) => m4.basis([d[0], 0, d[1]], [0, 1, 0], [x, y, z]);
  /** a person at (x, z) looking along d; walked: metres gone since some fixed point (the step), null: standing in pose `n` */
  const man = (n, x, z, d, walked, id) => L.man(walked == null ? n : walked, place(x, z, d), id);
  /** n: a figure's name, or the metres walked (every other of the twenty phases of a step in the app); near or far form by its height on the screen */
  L.man = (n, M, id = null) => { const c = L.cam, C = R.curCam, d = Math.max(1, hyp(M[12] - c[0], M[13] + 1 - c[1], M[14] - c[2])), F = film(), near = 1.74 * (R.H || 720) / (2 * Math.tan((C && C.fov || 0.8) / 2) * d) > (F ? RANGE.pxFilm : RANGE.px); let k = n; if (typeof n === 'number') { const ph = ((n / 1.42) % 1 + 1) % 1; k = F ? Math.floor(ph * WALK) : 2 * Math.floor(ph * WALK / 2); n = 'w'; } const o = { id }, a = n === 'w' ? 'w_' : 'p_'; return (near && L.put(a.toUpperCase() + k, M, o)) || L.put(a + k, M, o); };
  const isTug = (it) => it.tug || (it.prog === 'obj' && it.model && it.mesh && it.mesh.count === 324 && it.bbox && Math.abs(it.bbox[3] - it.bbox[0] - 18) < 1e-3);
  function pushes(items, cam) {   // the tractors, and who walks with them
    for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if (!isTug(it)) continue; const M = it.model, x = M[12], z = M[14], dc = hyp(x - cam[0], z - cam[2], cam[1] - G); if (dc > RANGE.tug) continue;
      let A = null, bd = 60; for (const ac of scene.aircraft) { const nx = ac.T.xMain - noseX(ac), q = [ac.pos[0] + ac.fwd[0] * nx, ac.pos[2] + ac.fwd[2] * nx], d = hyp(q[0] - x, q[1] - z); if (d < bd) { bd = d; A = ac; } } if (!A) continue;
      const wide = A.T.wing && A.T.wing.span > 41.5, s = wide ? 1 : 0.84, f = [M[0], M[2]], on = bd < 0.6, X = A.T.xMain - noseX(A), n = [A.pos[0] + A.fwd[0] * X, A.pos[2] + A.fwd[2] * X], N = on ? [x - f[0] * 0.2, z - f[1] * 0.2] : [x, z], K = m4.mul(place(N[0], N[1], f), m4.scale(s, s, s)); if (!L.put('push', K, { id: 'tug' + A.id, tint: wide ? [0.66, 0.66, 0.63] : [0.60, 0.33, 0.035], beacon: true })) continue; items.splice(i, 1);
      if (!on || dc > RANGE.crew) continue; const F = [A.fwd[0], A.fwd[2]], r = [-F[1], F[0]], g = nearStand(n), gone = g ? hyp(n[0] - g.nose[0], n[1] - g.nose[1]) : 0, mv = gone > 0.4 && gone < 400, at = (a, b) => [n[0] + F[0] * a + r[0] * b, n[1] + F[1] * a + r[1] * b], back = [-F[0], -F[1]];
      // the one with the headset walks beside the nose gear, on the left, looking at it; one at each wing tip looks aft, where the aircraft goes
      { const p = at(1.6, -4.6); man('headset', p[0], p[1], mv ? back : [r[0], r[1]], mv ? gone : null, 'hs' + A.id); }
      const W = A.T.wing, tipX = A.T.xMain - (W.rootLE + W.span / 2 * Math.tan((W.sweep || 25) * Math.PI / 180) + 1.5); for (const s2 of [-1, 1]) { const q = [A.pos[0] + F[0] * tipX + r[0] * s2 * (W.span / 2 + 1.6), A.pos[2] + F[1] * tipX + r[1] * s2 * (W.span / 2 + 1.6)]; man(s2 > 0 ? 'stand' : 'stand3', q[0], q[1], back, mv ? gone + 0.5 * s2 : null, 'ww' + s2 + A.id); }
    }
  }
  /** the dark foot of every tyre of the aircraft near the camera: it fades as the wheel leaves the ground */
  function tyres(cam) {
    for (const ac of scene.aircraft) { if (!(ac.gear > 0.98) || !(ac.pos[1] - G < 3) || ac.visible === false) continue; const d = hyp(ac.pos[0] - cam[0], ac.pos[2] - cam[2], cam[1] - G); if (d > RANGE.foot) continue; const F = [ac.fwd[0], ac.fwd[2]], l = hyp(...F) || 1, u = [F[0] / l, F[1] / l], rig = ac.rigOn && ac.model && ac.model.rig, S = [];
      if (rig && rig.wheels.length && ac._rigU && ac._rigU.group) { const W = ac.matrix(), P = ac.placement(), s = ac._rigG.s; for (const w of rig.wheels) { const g = ac._rigU.group, o = 12 * w.group, c = w.c, q = [0, 4, 8].map(k => g[o + k] * c[0] + g[o + k + 1] * c[1] + g[o + k + 2] * c[2] + g[o + k + 3]), a = m4.xform(P, q), p = m4.xform(W, a); S.push([p[0], p[1] - w.r * s, p[2], w.r * s, w.w * s * 2, w.group]); } }
      else { const T = ac.T, g = T.gear || {}, at = (x, z, r, w, k) => S.push([ac.pos[0] + u[0] * (T.xMain - x) - u[1] * z, ac.pos[1], ac.pos[2] + u[1] * (T.xMain - x) + u[0] * z, r, w, k]); for (const m of g.main || []) for (const e of [-1, 1]) { const n = m.wheels || 2, rows = n >= 6 ? 3 : n >= 4 ? 2 : 1; for (let i = 0; i < rows; i++) for (const t of n > 1 ? [-1, 1] : [0]) at(m.x + (i - (rows - 1) / 2) * 1.4, e * m.z + t * (n > 2 ? 0.65 : 0.45), 0.55, 0.42, e > 0 ? 1 : 0); } }
      const B = new Map(); for (const [x, y, z, r, w, k] of S) { const h = 1 - (y - G) / (0.7 * r); if (h <= 0.02) continue; const g = 0.62 * r; L.foot(x, z, u[0], u[1], 0.30 * r + g, w / 2 + g, 0.92 * Math.min(1, h) ** 1.5); const a = -(x - ac.pos[0]) * u[1] + (z - ac.pos[2]) * u[0], f = (x - ac.pos[0]) * u[0] + (z - ac.pos[2]) * u[1]; let b = B.get(k); if (!b) B.set(k, b = [1e9, -1e9, 1e9, -1e9, 0, 0]); b[0] = Math.min(b[0], f - 0.6 * r); b[1] = Math.max(b[1], f + 0.6 * r); b[2] = Math.min(b[2], a - w / 2); b[3] = Math.max(b[3], a + w / 2); b[4] = Math.max(b[4], Math.min(1, h)); b[5] = r; }
      for (const [f0, f1, a0, a1, h, r] of B.values()) { const f = (f0 + f1) / 2, a = (a0 + a1) / 2, g = 1.1 * r; L.foot(ac.pos[0] + u[0] * f - u[1] * a, ac.pos[2] + u[1] * f + u[0] * a, u[0], u[1], (f1 - f0) / 2 + g, (a1 - a0) / 2 + g, 0.52 * h); } }   // (and the wheels of one leg together: under the truck little of the sky is to be seen)
  }
  const noseX = (ac) => (ac._ngx ??= sys.noseGearX ? sys.noseGearX(ac.T, ac.modelKey) : 5.9);
  const nearStand = (p) => { let b = null, bd = 150; for (const g of sys.gates) { const d = hyp(g.nose[0] - p[0], g.nose[1] - p[1]); if (d < bd) { bd = d; b = g; } } return b; };
  /** the stands whose bridges are drawn in full detail: the nearest ones; a change writes their mesh anew */
  const maxNear = app.quality.name === 'ultra' ? 6 : 4, D2 = sys.gates.filter(g => g.bridge).map(g => ({ g, d: 0 }));
  function pick(cam) {
    if (cam[1] - G > 420) { if (near.size) { near.clear(); return true; } return false; }
    for (const o of D2) { const r = (o.g.bridges[0] || {}).rot, x = r ? (r[0] + o.g.nose[0]) / 2 : o.g.nose[0], z = r ? (r[2] + o.g.nose[1]) / 2 : o.g.nose[1]; o.d = hyp(x - cam[0], z - cam[2], cam[1] - G) - (near.has(o.g.id) ? 12 : 0); } D2.sort((a, b) => a.d - b.d); let ch = false, parts = 1; const want = new Set();   // (in the app one part a frame, and the bridge changes over when all are there)
    for (const o of D2) { if (want.size >= maxNear || o.d > RANGE.stands) break; if (near.has(o.g.id) || prepare(o.g, film() ? Infinity : parts)) want.add(o.g.id); else parts = 0; }
    for (const id of near) if (!want.has(id)) { near.delete(id); ch = true; } for (const id of want) if (!near.has(id)) { near.add(id); ch = true; } return ch;
  }
  // block times of the aircraft on a stand, from the simulator (null without traffic: the middle of a turnaround)
  const TM = new Map(), times = (g, now) => { const H = window.SHA && window.SHA.traffic && window.SHA.traffic.host; if (!H || !H.nextAt) return { since: 1800, togo: 1800 }; let c = TM.get(g.id); if (!c || Math.abs(now - c.at) > 15000 || now < c.on - 1000 || now > c.off || c.type !== g.acType) { const x = H.nextAt(g.name, now), dep = x && x.times.role === 'dep' ? x : null, pr = dep && dep.m.prev != null ? H.timesOf(dep.m.prev) : null; c = { type: g.acType, at: dep ? now : -1e15, on: pr && pr.on != null && pr.on <= now ? pr.on : now - 5400e3, off: dep ? dep.at : now + 7200e3 }; TM.set(g.id, c); } return { since: (now - c.on) / 1000, togo: (c.off - now) / 1000 }; };
  let turn = null; const near2 = sys.gates.map(g => ({ g, d: 0 }));
  function stands(cam) { if (!turn) turn = makeTurn({ L, sys, G, times, apronRings: (app.markings && app.markings.apron && (app.markings.apron() || {}).equipment) || [], buildings: ((app.data && app.data.airport && app.data.airport.buildings) || []).filter(b => b.kind === 'terminal').flatMap(b => [b.ring, ...(b.more_rings || [])]) }); const now = sys.now(); for (const o of near2) { o.d = hyp(o.g.nose[0] - cam[0], o.g.nose[1] - cam[2], cam[1] - G); if (o.d < RANGE.gear + 30) turn.stand(o.g, now, o.d, near.has(o.g.id)); } }
  const f0 = scene.frame.bind(scene);
  scene.frame = (t, cam) => { FC.tick(sys.now(), performance.now(), film() ? window.SHA_FILM : null); L.eager = !!film(); L.begin(cam); if (!sys._jump && pick(cam)) { sys.dirty = true; if (sys._chunked && sys._shown) sys.buildChunked(); } const fr = f0(t, cam); try { stands(cam); vehicles(cam); pushes(fr.items, cam); tyres(cam); for (const q of feet.values()) if (near.has(q.id)) for (const f of q.L) L.foot(...f); for (const it of L.end({ ground: G, shadowMaps: film() ? 3 : 2 })) if (it.blend) fr.items.push(it); else fr.items.unshift(it);   // (the solid ones first: they hide ground that is dear to draw)
     } catch (e) { if (!L.bad) { L.bad = true; console.error('[gates] close range', e); } } return fr; };
  return { layer: L, stats: () => ({ ...L.stats, meshes: L.M.size, near: [...near], waiting: L.waiting }) };
}
