// Who and what is round a parked aircraft near the camera, besides the vehicles the gate engine places: containers and their loaders at a wide body, chocks, hoses,
// waiting equipment in the painted equipment areas, people. A rule, not a record: everything follows from the stand, the aircraft type, the simulated time and the
// block times of the simulator, so the same moment is always the same picture and a time-lapse shows a turnaround go by [all inf; the kinds of equipment as in the
// open-licence photographs 09, 14, 16-18, docs/phase1/photos_credits.md].
import { m4, v3 } from '../math.js';
import { TYPES } from '../aircraft/model.js';
import { Kit } from './gse_kit.js';
import { P } from './gse_mats.js';
import { variant, setOf, dollyKey } from './gse_vehicles.js';
import { TRAIN, road, obstacles, trainWay } from './gse_train.js';

// minutes after block-on (a, b) or before block-off (c): when a piece of the turnaround is there
export const TURN = { chock: 0.6, unchock: 5, loaderFwd: [2.5, 12], loaderAft: [5, 9], trainGap: 8.5, trainStay: 5.6, fuel: [24, 55], cable: 1.3, hose: 3, back: 3.2, crewOut: 13, spot: 290, src: 'inf' };   // (back: the loaders, lowered and drawn back, are driven away; crewOut: from here on the push-back crew gathers; spot: in a time-lapse nobody stays longer at one place, s)
// a film may run the clock faster than people and vehicles move: from this many simulated seconds per film second on nobody walks (they stand where they work), and from
// the second number on no train of containers is seen on its way, only where it stops
export const LAPSE = { people: 12, trains: 150, src: 'inf' };
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }, frac = (h, k) => ((Math.imul(h ^ (k * 2654435761 >>> 0), 1597334677) >>> 0) % 9973) / 9973;
const WHITE = [0.68, 0.68, 0.66], YEL = [0.60, 0.33, 0.03];

/** L: the near layer; times(g, now) -> {since, togo} (s after block-on / before block-off, NaN when unknown) */
export function makeTurn({ L, sys, G, times, apronRings, buildings = [] }) {
  const areas = new Map(); for (const e of apronRings || []) { let a = areas.get(e.stand); if (!a) areas.set(e.stand, a = []); a.push(e); }
  const basis = (x, z, d, y = G) => m4.basis([d[0], 0, d[1]], [0, 1, 0], [x, y, z]);
  // the ways of the container trains, once per stand, type and parked place
  const WAYS = new Map(), wayOf = (g, i, x, lat, T, at) => { const n = g.dock.nose, key = `${g.id}|${g.acType}|${i}|${n[0].toFixed(1)},${n[1].toFixed(1)}`; let w = WAYS.get(key); if (!w) { if (WAYS.size > 60) WAYS.clear(); let O = OBS.get(g.id); if (!O) OBS.set(g.id, O = obstacles(g, sys.gates, apronRings || [], buildings)); WAYS.set(key, w = trainWay({ i, x, lat, T, at, O })); } return w; }, OBS = new Map();
  // hoses and cables lie where the aircraft and the bridge are: one mesh each per stand, type and place
  const laid = (key, f) => { if (!L.lib[key]) L.lib[key] = () => { const k = new Kit(); f(k); return { body: k, ao: false }; }; L.put(key, m4.ident()); };
  const sag = (A, B, n, dy) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - dy * 4 * t * (1 - t), A[2] + (B[2] - A[2]) * t]; });
  // 0: real time and slow motion, 1: nobody walks, 2: nothing on its way. Settled when a shot begins (the simulated time or the clock's rate jumps) and kept to its end, so
  // that nobody comes or goes in between because of this rule
  let lapse = 0, part = null, last = null, rate = 0, held = 0;   // (held: in a time-lapse all sub-frames of a frame show the instant of the first, or whoever changes place in between is seen twice, half through)
  function pace(now) {
    const F = (typeof window !== 'undefined' && window.SHA_FILM) || null; if (F === part) return; part = F; if (!F || !F.on || !F.i || !(now >= held) || now - held > 2000 * F.rate / F.fps) held = now; if (!F || !F.on) { lapse = 0; last = null; return; }
    const step = now - last, q = (F.rate + 1) / (rate + 1); if (last === null || step < 0 || step > 1000 + 3000 * F.rate / F.fps || q > 1.5 || q < 0.67) lapse = F.rate > LAPSE.trains ? 2 : F.rate > LAPSE.people ? 1 : 0; last = now; rate = F.rate;
  }
  /** stand g, `now` (ms, simulated), d: distance to the camera */
  function stand(g, now, d, near) {
    pace(now); if (lapse) now = held; const h = hash(g.id), f = g.dir, r = [-f[1], f[0]], T = g.acType && TYPES[g.acType], here = T && g.dock && T.wing;
    if (here && T.R > 2.6 && g.bridge) busy.add(g.id); else busy.delete(g.id); const c0 = here ? times(g, now) : null; staged(g, h, now, d, c0 && T.R > 2.6 && c0.since > 140 && c0.togo > TURN.back * 60 ? 1 : 0);   // (what waits in the equipment area makes room for the loaders until they are driven away)
    { const q = [g.nose[0] + f[0] * 15 + r[0] * (g.wide ? 12.5 : 9.5), g.nose[1] + f[1] * 15 + r[1] * (g.wide ? 12.5 : 9.5)]; if (g.bridge && d < 165 && frac(h, 41) < 0.75) L.put('cabinet', basis(q[0], q[1], f)); }
    if (!here || (c0.since + c0.togo > 4.2 * 3600 && c0.since > 3000 && c0.togo > 3600)) return;   // (an aircraft that stays for many hours is left alone in between)
     const fd = g.dock.dir, rr = [-fd[1], fd[0]], n0 = g.dock.nose, at = (a, s) => [n0[0] - fd[0] * a + rr[0] * s, n0[1] - fd[1] * a + rr[1] * s], D = (c, s) => [fd[0] * c + rr[0] * s, fd[1] * c + rr[1] * s];
    const { since, togo } = times(g, now), A = sys.anims.get(g.id), docked = !A && g.bridge && sys.extension(g) >= 1, leaving = !!A && A.to === 0, turn = docked || !g.bridge, wide = T.R > 2.6, min = since / 60, left = togo / 60, xN = sys.noseGearX(T, null), men = d < 140;
    // chocks: nose wheels and the main gear
    if (min > TURN.chock && left > TURN.unchock) { const p = at(xN, 0); L.put('chock', basis(p[0], p[1], D(1, 0))); for (const s of [-1, 1]) for (const m of (T.gear && T.gear.main) || []) { const q = at(m.x, s * m.z), len = m.wheels >= 6 ? 3.6 : m.wheels >= 4 ? 2.35 : 1.12; for (const e of [-1, 1]) L.put('chock', m4.mul(basis(q[0] + D(1, 0)[0] * e * (len - 1.12) * 0.62, q[1] + D(1, 0)[1] * e * (len - 1.12) * 0.62, D(1, 0)), m4.scale(1.12, 1, 1))); } }
    // hoses from the bridge: ground power to the nose gear bay, air to the belly
    const b = (g.bridges || []).find(b => sys.docks(g, b)); if (docked && b && near && min > TURN.cable && left > 7) { const Q = sys.pose(g, b, 1), key = `${g.id}|${g.acType}|${n0[0].toFixed(1)},${n0[1].toFixed(1)}`, u = Q.dir, e = Q.q.e, dc = sys.driveAt(b, e), sec = sys.sections(b, e), ps = Math.max(sec[sec.length - 1][0] + 0.7, dc - 1.8), y0 = G + sys.floorAt(b, Q.q, ps) - 2.0, S = [b.rot[0] + u[0] * ps, y0, b.rot[2] + u[2] * ps], C = [b.rot[0] + u[0] * (e - 1.2), G + Q.q.h - 0.5, b.rot[2] + u[2] * (e - 1.2)];
      laid('cable ' + key, (k) => { const E = at(xN + 1.5, 0.35), e1 = at(xN + 1.9, 0.15), q = at(xN + 2.4, -1.7), lo = [C[0] + u[0] * 0.9, C[2] + u[2] * 0.9], y = G + 0.03, W = road([[lo[0], lo[1]], [q[0] - rr[0] * 2.8 + fd[0] * 2.2, q[1] - rr[1] * 2.8 + fd[1] * 2.2], q, e1], 2.4).pts, up = (a, b, y0, y1, n) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, c = t * t; return [a[0] + (b[0] - a[0]) * (1 - (1 - t) * (1 - t)), y0 + (y1 - y0) * c, a[1] + (b[1] - a[1]) * (1 - (1 - t) * (1 - t))]; }), drop = up([lo[0], lo[1]], [C[0], C[2]], y, C[1], 9).reverse();
        for (const o of [0, 0.07]) k.tube([...drop.map(p => [p[0] + o, p[1], p[2] + o]), ...W.map((p, i) => [p[0] + 0.05 * Math.sin(i * 1.3) + o, y, p[1] + 0.05 * Math.cos(i * 1.7) + o]), ...up(e1, E, y, G + 2.5, 8).map(p => [p[0] + o, p[1], p[2]])], 0.026, P.hoseK, 7); });
      if (wide || frac(h, 3) < 0.7) laid('hose ' + key, (k) => { const x = T.wing.rootLE - (wide ? 3.2 : 1.5), E = at(x, -0.35), q = at(x, -1.9), m = at(x - 7, -(T.R + 4)), W = road([[S[0] - u[0] * 0.2, S[2] - u[2] * 0.2], m, q], 5).pts, R = 0.27, y = G + R * 0.86, keel = G + (T.fit && T.fit.keelAt ? T.fit.keelAt(x) : T.Hc - T.R) + 0.05; k.tube([S, [S[0], S[1] - 0.6, S[2]], [S[0], y + 0.5, S[2]], ...W.map((p, i) => [p[0] + 0.25 * Math.sin(i * 1.7), y, p[1] + 0.25 * Math.cos(i * 1.3)]), [q[0] + rr[0] * 0.7, y + 0.35, q[1] + rr[1] * 0.7], [E[0], y + 1.0, E[1]], [E[0], keel, E[1]]], (t) => R * (1 + 0.05 * Math.sin(t * 160)), P.hose, 9); }); }
    const engine = sys._chunks && sys._chunks.get(g.id), veh = (engine && engine.veh) || {}, has = (p) => Object.keys(veh).some(k => k.startsWith(p) && veh[k].length);
    if (wide && turn && !T.freighterOnly) {
      // a loader at each lower-deck door on the right, a train of container dollies beside it that comes along the front, stands for a while and drives away round the front of the wing
      const S = 3.0, load = (k, i) => Math.imul(h ^ (k * 131 + i * 17), 2654435761) >>> 0, sk = (x) => (T.fit && T.fit.skinHW && T.fit.skinHW(x, S)) || T.R * 0.7, doors = [[T.L * 0.178, TURN.loaderFwd, 0], [T.L * 0.655, TURN.loaderAft, 1]];
      for (const [x, [a, z], i] of doors) { const hw = sk(x), c = at(x, hw + 2.32); if (min > a && left <= z && left > TURN.back) { const b = at(x + 1.5, hw + 13.5); L.put('loaderLow', basis(b[0], b[1], D(0, -1)), { tint: i ? YEL : WHITE, seed: i, crew: left > z - 2 }); continue; } if (!(min > a && left > z)) continue; L.put('loader', basis(c[0], c[1], D(0, -1)), { tint: i ? YEL : WHITE, seed: i + 1 }); { const q = Math.imul(h ^ (Math.floor((since - a * 60) / 170) * 7 + i), 2654435761) >>> 0, b = at(x, hw + 2.32 + 4.75); const kb = Math.floor((since - a * 60 - i * TURN.trainGap * 30 - 40) / (TURN.trainGap * 60)); if (lapse || q % 5) L.put('box' + setOf(i, load(kb, i), 0), basis(b[0], b[1], D(0, q & 1 ? 1 : -1), G + 2.825)); } const crew = () => { const p = at(x + 2.6, hw + 8.9), q = at(x - 2.9, hw + 7.4); L.man('loader', basis(p[0], p[1], D(0.3, -0.95))); L.man(i ? 'stand2' : 'porter', basis(q[0], q[1], D(-0.7, -0.7))); }; if (men && lapse > 1) crew();
        const per = TURN.trainGap * 60, t = since - a * 60 - i * per * 0.5 - 40, k = Math.floor(t / per); if (t < 0 || (left < z + 6)) continue; const s = t - k * per, lat = hw + (i ? 10.6 : 11.9), stay = TURN.trainStay * 60, v = TRAIN.speed, Y = wayOf(g, i, x, lat, T, at), R = Y.R;
        // (a stand without a free way: the train stands beside the loader all the time and its load does not change; in a time-lapse it does)
        const t1 = Y.stop / v, pos = !Y.moves || s >= t1 && s < t1 + stay ? Y.stop : s < t1 ? s * v : Y.stop + (s - t1 - stay) * v; if (pos > R.L) continue; const stops = !Y.moves || (s > t1 && s < t1 + stay); if (lapse > 1 && !stops) continue; const kk = Y.moves || lapse ? k : 0, full = !Y.moves && !lapse || s < t1 + stay * 0.5 ? i !== 0 : i === 0;
        for (let j = 0; j <= Y.cars; j++) { const q = pos - (j ? TRAIN.first + (j - 1) * TRAIN.pitch : 0); if (q < 0) continue; const p = R.at(q), H = Math.imul(h ^ (kk * 131 + i * 17 + j), 2654435761) >>> 0; L.put(j ? (full || (j > 2 && stops) ? 'uld' + setOf(i, load(kk, i), j) : dollyKey(H)) : variant('tug', h + i), basis(p[0], p[1], [p[2], p[3]]), { tint: YEL, id: `tr${g.id}${i}${j}`, beacon: !j, seed: H & 3 }); }
        if (men && stops && lapse < 2) crew(); }
      if (!has('fuel') && min > TURN.fuel[0] && min < TURN.fuel[1] && T.eng.length) { const e = T.eng[T.eng.length - 1], p = at(T.xMain - 5.5, e.z + 7.5); L.put('fuel', basis(p[0], p[1], D(1, 0)), { tint: WHITE }); if (men) { const q = at(T.xMain - 2.0, e.z + 5.4); L.man('stand', basis(q[0], q[1], D(0, 1))); } }
      if (!has('catering') && min > 16 && min < 47) { const F = Math.max(2.8, Math.round((T.dockSill2 ?? T.sill2 ?? 5) * 5) / 5), x = T.doors[1] + 1, p = at(x, T.R + 5.25); L.put('catering' + Math.round(F * 100), basis(p[0], p[1], D(0, -1)), { tint: WHITE }); }
    }
    if (!men) return;
    // people: at the nose, along the left side, one on a round; towards the end the push-back crew gathers and the loaders' men step back
    const say = (n, a, s, c, d, id = null) => { const p = at(a, s); L.man(n, basis(p[0], p[1], D(c, d)), id); };
    if (lapse) { crowd(T, xN, wide, min, left, now, h, say); return; }
    if (!leaving && min > -0.2) { if (min < 9) { say('headset', xN - 3.4, 2.3, -0.8, -0.6); if (min < 3.5) say('stand', xN - 0.4, -2.1, -0.35, 0.93); }
      const w = since * 1.25, X = [at(-3, 3), at(-3, -3.2), at(T.wing.rootLE * 0.62, -(T.R + 5.5)), at(T.wing.rootLE + 2, -(T.eng[0] ? T.eng[0].z + 5 : 12)), at(T.wing.rootLE - 6, -(T.R + 7)), at(8, -(T.R + 2.6)), at(-3, 3)], R = road(X, 3), p = R.at(w % R.L); if (min > 0.4) walk(L, basis, p, w, 'rd' + g.id);
      if (turn && min > 4 && left > 6) { if (frac(h, 5) < 0.8) say('stand2', xN + 4.4, 5.6, -0.5, 0.86); if (frac(h, 6) < 0.7) say('stand', T.wing.rootLE + 5, T.R + 6.5, -0.9, 0.4); } }
    if (leaving || (turn && left < TURN.crewOut)) { say('headset', xN - 2.6, -4.4, -0.5, 0.86); say('tablet', xN - 4.5, 3.8, -0.7, -0.7); if (left > TURN.unchock - 0.5) say('stand3', T.xMain - 3.1, wide ? 3.2 : 1.6, -0.95, 0.3); if (left > 1) { say('stand2', xN - 6.4, 8.6, 0.55, -0.83); say('stand3', xN - 5.2, 9.7, -0.5, -0.86); } if (wide && left > TURN.back) { say('porter', T.L * 0.178 + 3.2, T.R + 9.2, -0.7, -0.7); say('loader', T.L * 0.178 - 1.6, T.R + 6.1, 0.2, -0.98); say('porter', T.L * 0.655 - 3.4, T.R + 8.0, 0.7, -0.7); } }
  }
  // a time-lapse: the clock runs faster than anybody walks. Everyone stands where there is work, TURN.spot seconds at most, then somewhere else, each in their own beat; never two at one place
  function crowd(T, xN, wide, min, left, now, h, say) {
    if (!(min > 0) || !(left > 0)) return; const e = T.eng[0] ? T.eng[0].z : 8, xe = T.wing.rootLE - 2, d0 = T.L * 0.178, d1 = T.L * 0.655, r = T.R, load = wide && min > 3 && left > 11, end = left < TURN.crewOut;
    const S = [['stand2', xN - 3.6, 2.6, -0.8, -0.6], ['tablet', xN - 4.4, 4.6, -0.6, -0.8], ['stand', xN + 4.4, 5.6, -0.5, 0.86], ['stand3', xe - 2.5, e + 1.2, -0.9, -0.3], ['tablet', xe - 3.4, e - 2.2, -0.98, 0.1], ['point', T.xMain - 5.5, e * 0.55, -0.9, 0.2], ['stand3', T.xMain + 3.2, r + 1.8, 0.8, -0.6], ['stand', d1 + 4.5, r + 5.5, 0.4, -0.9], ['stand2', d0 + 5.2, r + 5.0, 0.7, -0.7], ['headset', xN - 1.5, -3.4, -0.5, 0.86],
      ...(load ? [['porter', d0 + 2.9, r + 7.6, -0.7, -0.7], ['loader', d0 - 2.9, r + 6.2, 0.3, -0.95], ['porter', d1 - 3.1, r + 7.4, 0.6, -0.8], ['loader', d1 + 2.7, r + 6.4, 0.3, -0.95], ['stand3', d0 + 9.5, r + 9.8, 0.9, -0.2]] : []), ...(end ? [['stand', xN - 6.2, 7.4, 0.5, -0.86], ['stand3', xN - 5.2, 8.6, -0.5, -0.86], ['headset', xN - 2.6, -4.4, -0.5, 0.86], ['porter', d0 + 3.4, r + 9.4, -0.7, -0.7], ['porter', d1 - 3.4, r + 8.2, 0.7, -0.7], ['loader', d0 - 1.4, r + 6.4, 0.2, -0.98]] : [])];
    const n = Math.min(S.length - 1, wide ? (end ? 11 : load ? 10 : 6) : 4), used = new Set(); for (let i = 0; i < n; i++) { const q = Math.floor(now / 1000 / TURN.spot + i * 0.377 + frac(h, 60 + i)); let k = Math.floor(frac(h ^ Math.imul(q, 40503), 80 + i) * S.length); while (used.has(k)) k = (k + 1) % S.length; used.add(k); const [p, a, s, c, d] = S[k], t = frac(h + q, i + 90) * 2 - 1; say(p, a + 0.8 * t, s + 0.6 * (frac(h + q, i + 97) - 0.3), c + 0.4 * t, d); }
  }
  // what waits in the painted equipment areas and at the head of the stand
  function staged(g, h, now, d, turn) {
    if (d > 165 || turn) return; const A = areas.get(g.name); if (A) A.forEach((e, i) => { const R = e.ring, a = R[0], b = R[1], c = R[3], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - a[0], c[1] - a[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), U = u.map(x => x / lu), at = (s, t) => [a[0] + u[0] * s / lu + v[0] * t / lv, a[1] + u[1] * s / lu + v[1] * t / lv], put = (k, s, t, dir, o = {}) => { const p = at(s, t), H = hash(g.id + i) + Math.round(s * 3); L.put(variant(k, H), basis(p[0], p[1], dir), { seed: H & 3, crew: false, ...o }); }, q = frac(h, 11 + i);
      if (lu < 8 || lv < 3.6) return; const n = Math.min(4, Math.floor((lu - 3) / 4)); if (q < 0.55) { for (let j = 0; j < n; j++) put(frac(h, 20 + j) < 0.45 ? 'uld' : 'dolly', 2.3 + j * 3.95, 1.5, [-U[0], -U[1]]); if (lv > 6) put('gpu', 2.2, lv - 1.5, [U[0], U[1]], { tint: YEL }); if (lv > 5) put('towbar', lu - 4, lv - 1.4, U); }
      else { put('tug', 2.2, 1.6, U, { tint: q < 0.8 ? YEL : WHITE }); for (let j = 0; j < Math.min(3, n); j++) put('cart', 5.6 + j * 3.5, 1.6, U); if (lv > 5) put('towbar', 4, lv - 1.3, U); if (lv > 6.5) put('car', lu - 3.2, lv - 1.6, [-U[0], -U[1]], { tint: WHITE }); }
      put('cone', 0.4, lv - 0.5, U); put('cone', lu - 0.4, 0.5, U); });
  }
  /** an engine vehicle at (x, z) that would stand in the way of a container loader or its train: the baggage tractor and the carts of a wide body that is being loaded, not those of its neighbours */
  const busy = new Set(), byId = new Map(sys.gates.map(g => [g.id, g])), blocked = (k, x, z) => { if (k !== 'tug' && k !== 'cart') return false; for (const id of busy) { const g = byId.get(id), n = g.dock && g.dock.nose, T = g.acType && TYPES[g.acType]; if (!n || !T) continue; const f = g.dock.dir, a = -((x - n[0]) * f[0] + (z - n[1]) * f[1]), s = (z - n[1]) * f[0] - (x - n[0]) * f[1]; if (a > -16 && a < T.L + 10 && Math.abs(s) < T.wing.span / 2 + 2) return true; } return false; };
  return { stand, blocked, get lapse() { return lapse; }, wayOf, WAYS };
}
export function walk(L, basis, p, s, id) { return L.man(s, basis(p[0], p[1], [p[2], p[3]]), id); }
