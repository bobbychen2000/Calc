// Who and what is round a parked aircraft near the camera, besides the vehicles the gate engine places: containers and their loaders at a wide body, chocks, hoses,
// waiting equipment in the painted equipment areas, people. A rule, not a record: everything follows from the stand, the aircraft type, the simulated time and the
// block times of the simulator, so the same moment is always the same picture and a time-lapse shows a turnaround go by [all inf; the kinds of equipment as in the
// open-licence photographs 09, 14, 16-18, docs/phase1/photos_credits.md].
import { m4, v3 } from '../math.js';
import { TYPES } from '../aircraft/model.js';
import { Kit } from './gse_kit.js';
import { P } from './gse_mats.js';

// minutes after block-on (a, b) or before block-off (c): when a piece of the turnaround is there
export const TURN = { chock: 0.6, unchock: 5, loaderFwd: [2.5, 12], loaderAft: [5, 9], trainGap: 8.5, trainStay: 5.6, fuel: [24, 55], cable: 1.3, hose: 3, tugWait: 14, src: 'inf' };
// a film may run the clock faster than people and vehicles move: from this many simulated seconds per film second on nobody walks (they stand where they work), and from
// the second number on no train of containers is seen on its way, only where it stops
export const LAPSE = { people: 12, trains: 150, src: 'inf' };
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }, frac = (h, k) => ((Math.imul(h ^ (k * 2654435761 >>> 0), 1597334677) >>> 0) % 9973) / 9973;
const WHITE = [0.68, 0.68, 0.66], YEL = [0.60, 0.33, 0.03];

/** a road through points [x, z] with rounded corners: at(s) -> [x, z, dx, dz] */
export function road(Q, r = 6) {
  const P2 = []; for (let i = 0; i < Q.length; i++) { const p = Q[i]; if (!i || i === Q.length - 1) { P2.push(p); continue; } const a = Q[i - 1], b = Q[i + 1], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(r, la * 0.48, lb * 0.48), A = [p[0] + (a[0] - p[0]) / la * k, p[1] + (a[1] - p[1]) / la * k], B = [p[0] + (b[0] - p[0]) / lb * k, p[1] + (b[1] - p[1]) / lb * k]; for (let j = 0; j <= 8; j++) { const t = j / 8, u = 1 - t; P2.push([u * u * A[0] + 2 * u * t * p[0] + t * t * B[0], u * u * A[1] + 2 * u * t * p[1] + t * t * B[1]]); } }
  const S = [0]; for (let i = 1; i < P2.length; i++) S.push(S[i - 1] + Math.hypot(P2[i][0] - P2[i - 1][0], P2[i][1] - P2[i - 1][1])); const L = S[S.length - 1];
  return { L, pts: P2, at(s) { let i = 1; while (i < S.length - 1 && s > S[i]) i++; const a = P2[i - 1], b = P2[i], l = S[i] - S[i - 1] || 1, t = (s - S[i - 1]) / l; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; } };
}

/** L: the near layer; times(g, now) -> {since, togo} (s after block-on / before block-off, NaN when unknown) */
export function makeTurn({ L, sys, G, times, apronRings }) {
  const areas = new Map(); for (const e of apronRings || []) { let a = areas.get(e.stand); if (!a) areas.set(e.stand, a = []); a.push(e); }
  const basis = (x, z, d, y = G) => m4.basis([d[0], 0, d[1]], [0, 1, 0], [x, y, z]);
  // hoses and cables lie where the aircraft and the bridge are: one mesh each per stand, type and place
  const laid = (key, f) => { if (!L.lib[key]) L.lib[key] = () => { const k = new Kit(); f(k); return { body: k, ao: false }; }; L.put(key, m4.ident()); };
  const sag = (A, B, n, dy) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - dy * 4 * t * (1 - t), A[2] + (B[2] - A[2]) * t]; });
  // 0: real time and slow motion, 1: nobody walks, 2: nothing on its way. Settled when a shot begins (the simulated time or the clock's rate jumps) and kept to its end, so
  // that nobody comes or goes in between because of this rule
  let lapse = 0, part = null, last = null, rate = 0;
  function pace(now) {
    const F = (typeof window !== 'undefined' && window.SHA_FILM) || null; if (F === part) return; part = F; if (!F || !F.on) { lapse = 0; last = null; return; }
    const step = now - last, q = (F.rate + 1) / (rate + 1); if (last === null || step < 0 || step > 1000 + 3000 * F.rate / F.fps || q > 1.5 || q < 0.67) lapse = F.rate > LAPSE.trains ? 2 : F.rate > LAPSE.people ? 1 : 0; last = now; rate = F.rate;
  }
  /** stand g, `now` (ms, simulated), d: distance to the camera */
  function stand(g, now, d, near) {
    pace(now); const h = hash(g.id), f = g.dir, r = [-f[1], f[0]], T = g.acType && TYPES[g.acType], here = T && g.dock && T.wing;
    if (here && T.R > 2.6 && g.bridge) busy.add(g.id); else busy.delete(g.id); const c0 = here ? times(g, now) : null; staged(g, h, now, d, c0 && T.R > 2.6 && c0.since > 140 && c0.togo > 540 ? 1 : 0); { const q = [g.nose[0] + f[0] * 15 + r[0] * (g.wide ? 12.5 : 9.5), g.nose[1] + f[1] * 15 + r[1] * (g.wide ? 12.5 : 9.5)]; if (g.bridge && d < 165 && frac(h, 41) < 0.75) L.put('cabinet', basis(q[0], q[1], f)); }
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
      const S = 3.0, sk = (x) => (T.fit && T.fit.skinHW && T.fit.skinHW(x, S)) || T.R * 0.7, doors = [[T.L * 0.178, TURN.loaderFwd, 0], [T.L * 0.655, TURN.loaderAft, 1]];
      for (const [x, [a, z], i] of doors) { if (!(min > a && left > z)) continue; const hw = sk(x), c = at(x, hw + 2.32); L.put('loader', basis(c[0], c[1], D(0, -1)), { tint: i ? YEL : WHITE }); const crew = () => { const p = at(x + 2.6, hw + 8.9), q = at(x - 2.9, hw + 7.4); L.put('p_loader', basis(p[0], p[1], D(0.3, -0.95))); L.put(i ? 'p_stand2' : 'p_porter', basis(q[0], q[1], D(-0.7, -0.7))); }; if (men && lapse > 1) crew();
        const per = TURN.trainGap * 60, t = since - a * 60 - i * per * 0.5 - 40, k = Math.floor(t / per); if (t < 0 || (left < z + 6)) continue; const s = t - k * per, lat = hw + 10.6, stay = TURN.trainStay * 60, v = 4.2;
        const Q = i ? [at(-26, 40), at(-13, T.wing.span / 2 + 5), at(x - 14, T.wing.span / 2 + 5), at(x - 1, lat), at(x + 9, lat), at(x + 15, T.wing.span / 2 + 4), at(x - 16, T.wing.span / 2 + 9), at(-14, T.wing.span / 2 + 9), at(-26, 44)] : [at(-30, 38), at(-16, 20), at(x - 13, lat), at(x + 5, lat), at(x + 8.5, lat + 7), at(x - 6, T.wing.span / 2 - 4), at(-16, 30), at(-30, 42)], R = road(Q, 6);
        { let bs = 0, bd = 1e9; const w = at(x + 4.5, lat); for (let q = 0; q < R.L; q += 0.5) { const p = R.at(q), e = Math.hypot(p[0] - w[0], p[1] - w[1]); if (e < bd) { bd = e; bs = q; } } R.stop = bs; } const t1 = R.stop / v, pos = s < t1 ? s * v : s < t1 + stay ? R.stop : R.stop + (s - t1 - stay) * v; if (pos > R.L) continue; const stops = s > t1 && s < t1 + stay; if (lapse > 1 && !stops) continue; const full = s < t1 + stay * 0.5 ? i !== 0 : i === 0;
        for (let j = 0; j < 5; j++) { const q = pos - (j ? 3.1 + (j - 1) * 3.95 : 0); if (q < 0) continue; const p = R.at(q); L.put(j ? (full || (j > 2 && s > t1 && s < t1 + stay) ? 'uld' : 'dolly') : 'tug', basis(p[0], p[1], [p[2], p[3]]), { tint: YEL, id: `tr${g.id}${i}${j}`, beacon: !j }); }
        if (men && stops && lapse < 2) crew(); }
      if (!has('fuel') && min > TURN.fuel[0] && min < TURN.fuel[1] && T.eng.length) { const e = T.eng[T.eng.length - 1], p = at(T.xMain - 5.5, e.z + 7.5); L.put('fuel', basis(p[0], p[1], D(1, 0)), { tint: WHITE }); if (men) { const q = at(T.xMain - 2.0, e.z + 5.4); L.put('p_stand', basis(q[0], q[1], D(0, 1))); } }
      if (!has('catering') && min > 16 && min < 47) { const F = Math.max(2.8, Math.round((T.dockSill2 ?? T.sill2 ?? 5) * 5) / 5), x = T.doors[1] + 1, p = at(x, T.R + 5.25); L.put('catering' + Math.round(F * 100), basis(p[0], p[1], D(0, -1)), { tint: WHITE }); }
    }
    if (!men) return;
    // people: at the nose, along the left side, one on a round
    if (!leaving && min > -0.2) { if (min < 9) { const p = at(xN - 3.4, 2.3), q = at(xN - 0.4, -2.1); L.put('p_headset', basis(p[0], p[1], D(-0.8, -0.6))); if (min < 3.5) L.put('p_stand', basis(q[0], q[1], D(-0.35, 0.93))); }
      const w = since * 1.25, X = [at(-3, 3), at(-3, -3.2), at(T.wing.rootLE * 0.62, -(T.R + 5.5)), at(T.wing.rootLE + 2, -(T.eng[0] ? T.eng[0].z + 5 : 12)), at(T.wing.rootLE - 6, -(T.R + 7)), at(8, -(T.R + 2.6)), at(-3, 3)], R = road(X, 3), p = R.at(w % R.L); if (lapse === 1) { const m = (T.gear && T.gear.main && T.gear.main[0]) || { z: 5 }, q = at(T.xMain - 4.2, -(m.z - 1.4)); L.put('p_stand2', basis(q[0], q[1], D(-0.9, -0.4))); } else if (!lapse && min > 0.4) walk(L, basis, p, w, 'rd' + g.id);
      if (turn && min > 4 && left > 6) { const p = at(xN + 4.4, 5.6), q = at(T.wing.rootLE + 5, T.R + 6.5); if (frac(h, 5) < 0.8) L.put('p_stand2', basis(p[0], p[1], D(-0.5, 0.86))); if (frac(h, 6) < 0.7) L.put('p_stand', basis(q[0], q[1], D(-0.9, 0.4))); } }
    if (leaving || (turn && left < 7)) { const p = at(xN - 2.6, -4.4), q = at(xN - 4.5, 3.8); L.put('p_headset', basis(p[0], p[1], D(-0.5, 0.86))); L.put('p_stand', basis(q[0], q[1], D(-0.7, -0.7))); }
  }
  // what waits in the painted equipment areas and at the head of the stand
  function staged(g, h, now, d, turn) {
    if (d > 165 || turn) return; const A = areas.get(g.name); if (A) A.forEach((e, i) => { const R = e.ring, a = R[0], b = R[1], c = R[3], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - a[0], c[1] - a[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), U = u.map(x => x / lu), at = (s, t) => [a[0] + u[0] * s / lu + v[0] * t / lv, a[1] + u[1] * s / lu + v[1] * t / lv], put = (k, s, t, dir, o) => { const p = at(s, t); L.put(k, basis(p[0], p[1], dir), o); }, q = frac(h, 11 + i);
      if (lu < 8 || lv < 3.6) return; const n = Math.min(4, Math.floor((lu - 3) / 4)); if (q < 0.55) { for (let j = 0; j < n; j++) put(frac(h, 20 + j) < 0.45 ? 'uld' : 'dolly', 2.3 + j * 3.95, 1.5, [-U[0], -U[1]]); if (lv > 6) put('gpu', 2.2, lv - 1.5, [U[0], U[1]], { tint: YEL }); if (lv > 5) put('towbar', lu - 4, lv - 1.4, U); }
      else { put('tug', 2.2, 1.6, U, { tint: q < 0.8 ? YEL : WHITE }); for (let j = 0; j < Math.min(3, n); j++) put('cart', 5.6 + j * 3.5, 1.6, U); if (lv > 5) put('towbar', 4, lv - 1.3, U); if (lv > 6.5) put('car', lu - 3.2, lv - 1.6, [-U[0], -U[1]], { tint: WHITE }); }
      put('cone', 0.4, lv - 0.5, U); put('cone', lu - 0.4, 0.5, U); });
  }
  /** an engine vehicle at (x, z) that would stand in the way of a container loader or its train at a wide body: not drawn */
  const busy = new Set(), blocked = (k, x, z) => { if (k !== 'tug' && k !== 'cart') return false; for (const id of busy) { const g = byId.get(id), n = g.dock && g.dock.nose; if (n && Math.hypot(n[0] - x, n[1] - z) < 90) return true; } return false; }, byId = new Map(sys.gates.map(g => [g.id, g]));
  return { stand, blocked, get lapse() { return lapse; } };
}
const NW = 10;
export function walk(L, basis, p, s, id) { const ph = ((s / 1.42) % 1 + 1) % 1; return L.put('w_' + Math.floor(ph * NW), basis(p[0], p[1], [p[2], p[3]]), { id }); }
