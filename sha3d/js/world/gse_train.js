// The way of a container train at a wide body: in along the head of the stand, a stop beside the loader, out again, clear of everything that belongs to a neighbour stand. What may stand there is taken
// from the stands themselves, not from who happens to be parked: the wings and the equipment of the largest aircraft of every neighbour (from its nose to its tail), its bridge from the drum to the door, its
// painted equipment areas, the terminal, the drums and columns of the own bridge. So the way of a stand is the same at every moment. A list of ways is tried, the widest turns first; when none is
// free the train stays beside the loader and is not seen coming or going [all inf]. Pure: tools/gates/test_apron.mjs holds it against the engine's own vehicles through a whole day.
export const TRAIN = { cars: 4, first: 3.1, pitch: 3.95, half: 0.95, margin: 0.7, speed: 4.2, wing: 1.2, src: 'inf' };
/** a road through points [x, z] with rounded corners: at(s) -> [x, z, dx, dz] */
export function road(Q, r = 6) {
  const P2 = []; for (let i = 0; i < Q.length; i++) { const p = Q[i]; if (!i || i === Q.length - 1) { P2.push(p); continue; } const a = Q[i - 1], b = Q[i + 1], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), k = Math.min(r, la * 0.48, lb * 0.48), A = [p[0] + (a[0] - p[0]) / la * k, p[1] + (a[1] - p[1]) / la * k], B = [p[0] + (b[0] - p[0]) / lb * k, p[1] + (b[1] - p[1]) / lb * k]; for (let j = 0; j <= 8; j++) { const t = j / 8, u = 1 - t; P2.push([u * u * A[0] + 2 * u * t * p[0] + t * t * B[0], u * u * A[1] + 2 * u * t * p[1] + t * t * B[1]]); } }
  const S = [0]; for (let i = 1; i < P2.length; i++) S.push(S[i - 1] + Math.hypot(P2[i][0] - P2[i - 1][0], P2[i][1] - P2[i - 1][1])); const L = S[S.length - 1];
  return { L, pts: P2, at(s) { let i = 1; while (i < S.length - 1 && s > S[i]) i++; const a = P2[i - 1], b = P2[i], l = S[i] - S[i - 1] || 1, t = (s - S[i - 1]) / l; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; } };
}
const segD = (p, a, b) => { const x = b[0] - a[0], z = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / (x * x + z * z || 1))); return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - z * t); };
export const inRing = (R, p) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) if ((R[i][1] > p[1]) !== (R[j][1] > p[1]) && p[0] < (R[j][0] - R[i][0]) * (p[1] - R[i][1]) / (R[j][1] - R[i][1]) + R[i][0]) c = !c; return c; };
/** distance of p to a ring, below 0 inside */
export const ringD = (R, p) => { let d = 1e9; for (let i = 0, j = R.length - 1; i < R.length; j = i++) d = Math.min(d, segD(p, R[j], R[i])); return inRing(R, p) ? -d : d; };
/** what stands in the way round the stand g: functions p -> metres free */
export function obstacles(g, gates, rings = [], buildings = []) {
  const O = [], n = g.nose, near = (p, d) => Math.hypot(p[0] - n[0], p[1] - n[1]) < d;
  for (const q of gates) { if (q.id === g.id || q.sharesBridgesOf === g.id || g.sharesBridgesOf === q.id || !near(q.nose, 150)) continue; const f = q.dir, r = [-f[1], f[0]], L = q.maxLen || q.len, H = Math.min(q.maxSpan || q.span, q.span) / 2, at = (a, s) => [q.nose[0] - f[0] * a + r[0] * s, q.nose[1] - f[1] * a + r[1] * s];
    // the wings of its largest aircraft; the strip beside its fuselage where loaders, belts and trains of its own stand
    const w = H + TRAIN.wing, e = Math.min(H + 0.5, q.wide ? 17 : 13); O.push({ id: q.id, what: 'wing', R: [at(0.20 * L, -w), at(0.20 * L, w), at(0.80 * L, w), at(0.80 * L, -w)] }); O.push({ id: q.id, what: 'body', R: [at(-5, -e), at(-5, e), at(L + 2, e), at(L + 2, -e)] }); }
  for (const q of gates) for (const b of q.bridges || []) { const A = b.rotundaW || b.attach, B = b.cabW; if (!A || !near(A, 150)) continue; O.push({ id: q.id, what: 'drum', a: A, b: A, r: 2.3 }); if (B && q.id !== g.id) O.push({ id: q.id, what: 'bridge', a: A, b: B, r: 3.4 }); }
  for (const e of rings) if (e.stand !== g.name && near(e.ring[0], 170)) O.push({ id: e.stand, what: 'area', R: e.ring });
  for (const R of buildings) if (R.some(p => near(p, 260))) O.push({ id: '', what: 'building', R });
  for (const o of O) { const P = o.R || [o.a, o.b]; o.c = [0, 1].map(k => (Math.min(...P.map(p => p[k])) + Math.max(...P.map(p => p[k]))) / 2); o.q = Math.max(...P.map(p => Math.hypot(p[0] - o.c[0], p[1] - o.c[1]))) + (o.r || 0); } return O;   // (c, q: a circle round it)
}
const free = (o, p) => (o.R ? ringD(o.R, p) : segD(p, o.a, o.b) - o.r);
/** metres between the train's outline and the nearest obstacle on the way R, from s0 to s1: {d, o} */
export function clearance(R, O, s0 = 0, s1 = R.L, enough = -1e9) { let d = 1e9, w = null; for (let s = s0; s <= s1 + 1e-6 && d >= enough; s += 1.5) { const p = R.at(Math.min(s, R.L)); for (const o of O) { if (Math.hypot(p[0] - o.c[0], p[1] - o.c[1]) - o.q - TRAIN.half > d) continue; const x = free(o, p) - TRAIN.half; if (x < d) { d = x; w = o; } } } return { d, o: w }; }
/** the ways of the train at the loader i (0 forward, 1 aft): x the door behind the nose, lat how far out it stops, T the type, at(a, s): the point a behind the nose, s to the right
 *  -> {R, stop, d, moves, cars}: stop = metres along R at which the tractor stops */
export function trainWay({ i, x, lat, T, at, O }) {
  const H = T.wing.span / 2, C = []; let best = null;
  for (const [o, b] of i ? [[5, 9], [3, 6.5], [0.5, 4], [-3, 0.5], [-7, -3.4]] : [[-12.4, -4], [-14, -7]]) for (const [ex, fr] of [[40, 26], [32, 26], [24, 26], [24, 19], [16, 20], [10, 16], [52, 24]]) C.push(i
    ? [at(-fr, ex), at(-fr / 2, H + o), at(x - 14, H + o), at(x - 1, lat), at(x + 9, lat), at(x + 15, H + o - 1), at(x + 3, H + b), at(x - 16, H + b), at(-fr / 2, H + b), at(-fr, ex + 4)]
    : [at(-fr - 4, ex - 2), at(-fr * 0.6, Math.min(20, ex - 4)), at(x - 13, lat), at(x + 5, lat), at(x + 8.5, lat + 7), at(x - 6, H + b), at(-fr * 0.6, Math.min(30, ex + 4)), at(-fr - 4, ex + 2)]);
  if (i) for (const [o, b] of [[5, 9], [3, 6.5], [0.5, 4], [-3, 0.5], [-7, -3.4]]) for (const [a, c] of [[21, 24.5], [25, 28.5], [18, 21.5]]) for (const fr of [26, 18]) C.push([at(-fr, a), at(12, a), at(x - 16, Math.min(H + o, 33)), at(x - 7, H + o), at(x - 1, lat), at(x + 9, lat), at(x + 15, H + o - 1), at(x + 3, H + b), at(x - 14, H + b), at(14, c), at(-fr, c)]);   // (between the fuselage and the wing tips of the two stands, then out in front of the wing)
  const w = at(x + 4.5, lat), stopOf = (R) => { let bs = 0, bd = 1e9; for (let q = 0; q < R.L; q += 0.5) { const p = R.at(q), e = Math.hypot(p[0] - w[0], p[1] - w[1]); if (e < bd) { bd = e; bs = q; } } return bs; };
  for (const Q of C) { const R = road(Q, 6), c = clearance(R, O, 0, R.L, best ? Math.min(best.d, TRAIN.margin) : -1e9); if (!best || c.d > best.d) best = { R, stop: stopOf(R), d: c.d, o: c.o, moves: c.d >= TRAIN.margin, cars: TRAIN.cars }; if (best.moves) return best; }
  // no free way: it stands beside the loader, with as many dollies as there is room for
  const R = road([at(x - 26, lat), at(x + 8, lat)], 6), stop = stopOf(R); let cars = 0; for (let n = TRAIN.cars; n > 0; n--) if (clearance(R, O, stop - TRAIN.first - (n - 1) * TRAIN.pitch - 1.7, stop).d >= 0.3) { cars = n; break; }
  return { R, stop, d: best.d, o: best.o, moves: false, cars };
}
