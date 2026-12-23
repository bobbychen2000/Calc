// SHA Live 3D film recorder: a shot list -> simulated time and camera of every film instant. Pure ES module: no DOM, no node; the page
// (js/film/film.js) and the checker (tools/film/check.mjs) run the same code.
//
//   const S = openShot(shot, ctx)
//   S.sim(t)      simulated epoch ms at film second t of the shot (t may lie outside 0..dur: straight on)
//   S.rate(t)     simulated seconds per film second
//   S.camera(t)   {pos, dir, up, fov (rad, vertical), roll (rad, already in `up`), focus (m), blur, near, split, far, shadowFocus, aim, aimDist, heroDist}
//   ctx = {events: {touchdown: ms, ...}, pose(ms) -> {o: [x, y, z], hdg (deg), pitch, roll (rad), lift (m, may be missing)}, rwy(name) -> {a: [x, z], dir}, stand(name) -> {nose: [x, z], hdg},
//          groundY, dims: {L, xMain, span, H, Hc, R}, aspect}
//
// Curves. Every number of the camera (each coordinate of a point in the frame it is given in, the field of view as log tan(fov / 2), roll, blur)
// runs through its keys on a monotone cubic (Fritsch-Carlson): never beyond the two keys it lies between. The curve is then averaged over
// +-SOFT_S film seconds, which rounds the corners of the acceleration at the keys and cannot overshoot either. Before the first and after the
// last key it goes straight on with the speed it has there, so a move does not stop at a cut. "ease": "smooth" (default) | "inout" (at rest in the first
// and the last key) | "linear" (straight between the keys, corners rounded). clock.keys: the same curve, never backwards.
const DEG = Math.PI / 180;
export const SOFT_S = 0.2, BEAT_S = 0.625, AIR_NEAR = 6;   // (AIR_NEAR: the near plane of a camera with nothing near it; 1.2 m on the apron, where a mast or a vehicle may stand close by)
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k;

/** monotone cubic through (x[i], y[i]); ends: 'free' (one-sided slope) or 'rest' (0); straight on outside */
export function curve(x, y, { ends = 'free', linear = false } = {}) {
  const n = x.length; if (n === 1) return { at: () => y[0], slope: () => 0 };
  const h = [], d = [], m = new Array(n); for (let i = 0; i < n - 1; i++) { h.push(x[i + 1] - x[i]); d.push((y[i + 1] - y[i]) / h[i]); }
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (h[i - 1] + h[i]) * 3 / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i]);
  const end = (h0, h1, d0, d1) => { if (d1 === undefined) return d0; const s = ((2 * h0 + h1) * d0 - h0 * d1) / (h0 + h1); return s * d0 <= 0 ? 0 : d0 * d1 <= 0 && Math.abs(s) > 3 * Math.abs(d0) ? 3 * d0 : s; };
  m[0] = ends === 'rest' ? 0 : end(h[0], h[1], d[0], d[1]); m[n - 1] = ends === 'rest' ? 0 : end(h[n - 2], h[n - 3], d[n - 2], d[n - 3]);
  const seg = (t) => { let i = 0; while (i < n - 2 && t > x[i + 1]) i++; return i; };
  if (linear) return { at: (t) => { const i = seg(t); return y[i] + (t - x[i]) * d[i]; }, slope: (t) => d[seg(t)] };
  return {
    at(t) { if (t <= x[0]) return y[0] + (t - x[0]) * m[0]; if (t >= x[n - 1]) return y[n - 1] + (t - x[n - 1]) * m[n - 1]; const i = seg(t), u = (t - x[i]) / h[i], v = 1 - u; return y[i] * v * v * (1 + 2 * u) + y[i + 1] * u * u * (3 - 2 * u) + h[i] * u * v * (m[i] * v - m[i + 1] * u); },
    slope(t) { if (t <= x[0]) return m[0]; if (t >= x[n - 1]) return m[n - 1]; const i = seg(t), u = (t - x[i]) / h[i]; return 6 * u * (1 - u) * d[i] + m[i] * (1 - u) * (1 - 3 * u) + m[i + 1] * u * (3 * u - 2); },
  };
}
const KERNEL = [-0.875, -0.625, -0.375, -0.125, 0.125, 0.375, 0.625, 0.875], KW = KERNEL.map(k => 1 - Math.abs(k)), KS = KW.reduce((a, b) => a + b, 0);
/** the curve averaged over +-w (triangle weights) */
export const soften = (f, w) => (w > 0 ? (t) => { let s = 0; for (let i = 0; i < 8; i++) s += KW[i] * f(t + KERNEL[i] * w); return s / KS; } : f);

// ---------------------------------------------------------------- points
const KINDS = ['hero', 'body', 'rwy', 'stand', 'world'];
/** the frame a point is given in (its signature) and its three numbers in it */
export function frameOf(p) {
  if (!p || typeof p !== 'object') throw new Error('not a point: ' + JSON.stringify(p));
  if (p.from != null) { if (!Array.isArray(p.hero)) throw new Error('a point with "from" needs "hero": [f, u, r]: ' + JSON.stringify(p)); return { kind: 'from', sig: `from:${p.from}:${p.at || 0}:${p.ground ? 'G' : ''}`, ev: p.from, at: +p.at || 0, ground: !!p.ground, c: p.hero }; }
  if (Array.isArray(p.hero)) return { kind: p.ground ? 'heroG' : 'hero', sig: p.ground ? 'heroG' : 'hero', c: p.hero };
  if (Array.isArray(p.body)) return { kind: 'body', sig: 'body', c: p.body };
  if (p.rwy != null) return { kind: 'rwy', sig: 'rwy:' + p.rwy, name: String(p.rwy), c: [+p.s || 0, +p.h || 0, +p.lat || 0] };
  if (p.stand != null) return { kind: 'stand', sig: 'stand:' + p.stand, name: String(p.stand), c: p.local };
  if (Array.isArray(p.world)) return { kind: 'world', sig: 'world', c: p.world };
  throw new Error(`unknown point ${JSON.stringify(p)} (one of ${KINDS.join(', ')}, from)`);
}
/** axes of a frame at simulated time t: {o, f, u, r} */
export function axes(F, t, ctx) {
  const G = ctx.groundY ?? 0, flat = (o, hx, hz) => ({ o, f: [hx, 0, hz], u: [0, 1, 0], r: [-hz, 0, hx] });
  if (F.kind === 'world') return { o: [0, 0, 0], f: [1, 0, 0], u: [0, 1, 0], r: [0, 0, 1] };
  if (F.kind === 'rwy') { const R = ctx.rwy(F.name); if (!R) throw new Error('no runway end ' + F.name); return flat([R.a[0], G, R.a[1]], R.dir[0], R.dir[1]); }
  if (F.kind === 'stand') { const S = ctx.stand(F.name); if (!S) throw new Error('no stand ' + F.name); return flat([S.nose[0], G, S.nose[1]], Math.sin(S.hdg * DEG), -Math.cos(S.hdg * DEG)); }
  if (F.kind === 'from') { const e = ctx.events[F.ev]; if (!Number.isFinite(e)) throw new Error('no event ' + F.ev); t = e + F.at * 1000; }
  const P = ctx.pose(t); if (!P) throw new Error('the aircraft is not there at ' + new Date(t).toISOString()); const hx = Math.sin(P.hdg * DEG), hz = -Math.cos(P.hdg * DEG);
  if (F.kind !== 'body') return flat(F.kind === 'heroG' || F.ground ? [P.o[0], G, P.o[2]] : P.o, hx, hz);
  const cp = Math.cos(P.pitch), sp = Math.sin(P.pitch), cr = Math.cos(P.roll), sr = Math.sin(P.roll), f = [hx * cp, sp, hz * cp], r0 = [-hz, 0, hx], u0 = cross(r0, f), u = add(mul(u0, cr), mul(r0, sr)); return { o: P.lift ? [P.o[0], P.o[1] + P.lift, P.o[2]] : P.o, f, u, r: cross(f, u) };
}
export const inFrame = (A, c) => [A.o[0] + A.f[0] * c[0] + A.u[0] * c[1] + A.r[0] * c[2], A.o[1] + A.f[1] * c[0] + A.u[1] * c[1] + A.r[1] * c[2], A.o[2] + A.f[2] * c[0] + A.u[2] * c[1] + A.r[2] * c[2]];
/** a point of a shot list at simulated time t -> world */
export const pointAt = (p, t, ctx) => { const F = frameOf(p); return inFrame(axes(F, t, ctx), F.c); };

/** a moving point through keys [{t, p}]; p = a point, or [p1, p2] where the kind changes (a cross-fade while both are given) */
function track(keys, opt, ctx) {
  const tr = new Map(), at = keys.map(k => (Array.isArray(k.p) ? k.p : [k.p]).map(p => { const F = frameOf(p); let T = tr.get(F.sig); if (!T) tr.set(F.sig, T = { F, x: [], y: [[], [], []] }); T.x.push(k.t); for (let i = 0; i < 3; i++) T.y[i].push(+F.c[i]); return F.sig; }));
  for (const T of tr.values()) { T.cv = T.y.map(y => soften(curve(T.x, y, opt).at, opt.soft)); }
  const one = (sig, t, ts) => { const T = tr.get(sig); return inFrame(axes(T.F, ts, ctx), T.cv.map(c => c(clamp(t, T.x[0] === keys[0].t ? -1e9 : T.x[0], T.x[T.x.length - 1] === keys[keys.length - 1].t ? 1e9 : T.x[T.x.length - 1])))); };
  return (t, ts) => {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1].t) i++; if (keys.length === 1) return one(at[0][0], t, ts);
    const A = at[i], B = at[i + 1], both = A.filter(s => B.includes(s)); let a, b; if (both.length === 1) a = b = both[0]; else if (both.length) [a, b] = both; else { a = A[0]; b = B[B.length - 1]; }
    if (a === b) return one(a, t, ts); const u = clamp((t - keys[i].t) / (keys[i + 1].t - keys[i].t), 0, 1), w = u * u * u * (u * (6 * u - 15) + 10), p = one(a, t, ts), q = one(b, t, ts); return p.map((v, k) => mix(v, q[k], w));
  };
}
/** a number through the keys that have it; the default where no key has it */
function number(keys, name, dflt, opt, { f = (v) => v, g = (v) => v } = {}) {
  const L = keys.filter(k => k[name] != null); if (!L.length) return () => dflt; const c = soften(curve(L.map(k => k.t), L.map(k => f(+k[name])), opt).at, opt.soft); return (t) => g(c(t));
}
/** hand-held movement: three angles (yaw, pitch, roll) of about 1 at most, from film time and the shot's name only */
export function shake(t, seed) {
  const W = [[0.63, 0.45], [1.37, 0.28], [2.9, 0.16], [6.1, 0.1], [11.3, 0.06]]; const h = (i) => { const x = Math.sin((seed + 1) * 127.1 + i * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 * Math.PI; };
  return [0, 1, 2].map(k => W.reduce((s, [hz, a], i) => s + a * Math.sin(2 * Math.PI * hz * (1 + 0.13 * k) * t + h(i + 7 * k)), 0) * (k === 2 ? 0.6 : 1));
}
/** a number from a name (the grain and the shake of a shot do not depend on its place in the film) */
export const seedOf = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 9973; return h; };

// ---------------------------------------------------------------- the hero of the film (the page and node ask the simulator the same way)
export const EVENTS = ['touchdown', 'onblock', 'dock', 'docked', 'undock', 'pushstart', 'pushend', 'takeoff', 'liftoff'];
/** the runway end by name: {a: start of the pavement [x, z], dir: unit vector of the direction of travel} */
export function runwayPoint(GEO, name) { const e = GEO.runwayEnd(name); if (!e) return null; const R = e.rw, fwd = R.ends[0] === name; return { a: fwd ? R.a : R.b, dir: fwd ? R.dir : [-R.dir[0], -R.dir[1]], len: R.len }; }
/** the arrival and departure of one airframe that land and leave in the given local hours: {arr, dep}. time(id, kind) -> ms | null */
export function heroOf(MV, H, time, hour) {
  for (const dep of MV) { if (dep.role !== 'dep' || dep.airline !== H.airline || dep.icao !== H.icao) continue; const arr = MV.find(x => x.af === dep.af && x.role === 'arr'); if (!arr) continue;
    const a = time(arr.id, 'touchdown'), d = time(dep.id, 'takeoff'); if (a && d && hour(a) === String(H.arrival).padStart(2, '0') && hour(d) === String(H.departure).padStart(2, '0')) return { arr, dep }; }
  return null;
}
/**
 * The drawn pose of the simulator's aircraft, as js/live/traffic.js place() makes it: main gear = nose gear - wheel base of the drawn model along the axis,
 * pitch capped so that the tail stays clear of the ground. js/film/film.js compares it with the aircraft on the screen in every frame. lift(a, t): metres the body stands higher on its legs; body points move with it, hero points do not.
 */
export function poser({ GEO, TYPES, FIT, noseGearX, lift = null }) {
  const drawn = new Map(), typeOf = (a) => { const k = a.icao + '|' + (a.model || ''); let r = drawn.get(k); if (r) return r; const M = FIT.typeForIcao(a.model) || FIT.typeForIcao(a.icao) || FIT.typeForIcao('A320'); if (M.m) FIT.seatType(M.t, M.m); const T = TYPES[M.t]; drawn.set(k, r = { T, back: T.xMain - noseGearX(T, M.m || null) }); return r; };
  return { typeOf,
    poseOf(a, t) { const { T, back } = typeOf(a), h = GEO.hdgVec(a.hdg), d = T.L - T.Lt - T.xMain, cap = d > 1 ? Math.max(0, Math.atan2(T.Hc - T.R + Math.max(0, a.y - GEO.GROUND_Y), d) - DEG) : Math.PI / 2;
      return { o: [a.x - h[0] * back, a.y, a.z - h[1] * back], hdg: a.hdg, pitch: a.pitchLof !== undefined ? a.pitch * DEG : Math.min((a.pitch || 0) * DEG, cap), roll: (a.roll || 0) * DEG, gs: a.gs, gear: a.gear, flaps: a.flaps, spoilers: a.spoilers, phase: a.phase, ground: a.ground, get lift() { const v = lift && t !== undefined ? lift(a, t) || 0 : 0; Object.defineProperty(this, 'lift', { value: v }); return v; } }; },   // (lift: how far the body stands above the track on its legs, js/aircraft/rig.js; worked out when a point on the body asks)
    dimsOf(a) { const { T } = typeOf(a); return { L: T.L, xMain: T.xMain, span: T.wing.span, H: T.H || 0.25 * T.L, Hc: T.Hc, R: T.R }; } };
}

// ---------------------------------------------------------------- the hero as a simple solid (distances and picture size)
/** points on the outline of the aircraft in its body axes [forward, up, right] from the main-gear contact */
export function outline(D) {
  const n = D.xMain, a = D.xMain - D.L, s = D.span / 2, c = D.Hc, R = D.R, w = D.xMain - 0.46 * D.L, P = [];
  for (let i = 0; i <= 10; i++) { const x = mix(n, a, i / 10), r = i === 0 ? 0 : i >= 9 ? R * 0.3 : R, y = i >= 8 ? c + R * 0.5 : c; P.push([x, y + r, 0], [x, y - r, 0], [x, y, r], [x, y, -r]); }
  for (const k of [-1, 1]) for (const u of [0.3, 0.65, 1]) P.push([mix(w + 6, w - 0.17 * D.L, u), mix(c - 1.2, c + 1.6, u), k * s * u]);
  for (const k of [-1, 1]) P.push([w + 9, 0.32 * c, k * s * 0.3], [a + 2, c + 1.5, k * s * 0.33], [0, 0, k * 5.5], [2, 0, k * 5.5]); P.push([a + 1, D.H, 0], [a + 9, D.H, 0], [D.xMain - 0.08 * D.L, 0, 0]); return P;
}
/** projects a world point: [x, y] in half pictures (-1..1 inside), depth along the view, or null behind the camera */
export function project(C, aspect, p) { const d = sub(p, C.pos), z = dot(d, C.dir); if (z <= 0.05) return null; const r = norm(cross(C.dir, C.up)), k = 1 / (z * Math.tan(C.fov / 2)); return [dot(d, r) * k / aspect, dot(d, C.up) * k, z]; }

// ---------------------------------------------------------------- a shot
export function openShot(shot, ctx) {
  const K = shot.cam.keys.map(k => ({ ...k, t: +k.t })), ease = shot.cam.ease || 'smooth'; for (let i = 1; i < K.length; i++) if (!(K[i].t > K[i - 1].t)) throw new Error(`${shot.id}: the camera keys are not in order`);
  const opt = { linear: ease === 'linear', ends: ease === 'inout' ? 'rest' : 'free', soft: K.length > 2 ? SOFT_S : 0 }, ck = shot.clock.keys.map(k => [+k[0], +k[1]]); for (let i = 1; i < ck.length; i++) if (!(ck[i][0] > ck[i - 1][0]) || ck[i][1] < ck[i - 1][1]) throw new Error(`${shot.id}: clock.keys must run forwards`);
  const ev = ctx.events[shot.clock.ev]; if (!Number.isFinite(ev)) throw new Error(`${shot.id}: no event "${shot.clock.ev}"`);
  const clock = curve(ck.map(k => k[0]), ck.map(k => k[1])), pos = track(K.map(k => ({ t: k.t, p: k.pos })), opt, ctx), aim = track(K.map(k => ({ t: k.t, p: k.aim })), opt, ctx), fk = K.map(k => ({ t: k.t, p: k.focus || k.aim })), focus = track(fk, opt, ctx);
  const fov = number(K, 'fov', 40, opt, { f: (v) => Math.log(Math.tan(v * DEG / 2)), g: (v) => 2 * Math.atan(Math.exp(v)) }), roll = number(K, 'roll', 0, opt), blur = number(K, 'blur', 0, opt), evk = number(K, 'ev', 0, opt), L = shot.lens || {}, sh = +L.shake || 0, seed = seedOf(shot.id), out = ctx.dims ? outline(ctx.dims) : null;
  const sim = (t) => ev + clock.at(t) * 1000;
  function camera(t) {
    const ts = sim(t), P = pos(t, ts), A = aim(t, ts), F = focus(t, ts); let dir = norm(sub(A, P)), ro = roll(t) * DEG;
    if (sh) { const [y, p, r] = shake(t, seed), R0 = norm(cross(dir, [0, 1, 0])), U0 = cross(R0, dir); dir = norm(add(dir, add(mul(R0, Math.tan(y * sh * DEG)), mul(U0, Math.tan(p * sh * DEG))))); ro += r * sh * DEG; }
    const r = norm(cross(dir, [0, 1, 0])), u = cross(r, dir), up = add(mul(u, Math.cos(ro)), mul(r, Math.sin(ro))), C = { pos: P, dir, up, fov: fov(t), roll: ro, focus: len(sub(F, P)), blur: clamp(blur(t), 0, 1), ev: evk(t), aim: A, aimDist: len(sub(A, P)) };
    ranges(C, ts); return C;
  }
  /** near and far planes and the three shadow maps, by what is in the picture: a long lens needs its shadows round the aircraft, not round itself */
  function ranges(C, ts) {
    const G = ctx.groundY ?? 0, asp = ctx.aspect || 16 / 9, ty = Math.tan(C.fov / 2), rt = cross(C.dir, C.up), h = Math.max(0.2, C.pos[1] - G); let g = 1e9;
    for (const sx of [-1, 0, 1]) for (const sy of [-1, 1]) { const y = C.dir[1] + rt[1] * sx * ty * asp + C.up[1] * sy * ty; if (y < -1e-6) g = Math.min(g, h / -y); }   // (view depth of the nearest ground in the picture)
    let hd = 1e9, c = null; const Q = ctx.pose(ts); if (Q && out) { const X = axes({ kind: 'body' }, ts, ctx); for (const p of out) hd = Math.min(hd, len(sub(inFrame(X, p), C.pos))); c = inFrame(X, [ctx.dims.xMain - ctx.dims.L / 2, ctx.dims.Hc, 0]); }
    C.heroDist = hd; C.near = clamp(Math.min(0.5 * g, 0.4 * Math.max(0.5, hd - 6)), 0.12, h > 60 || C.aimDist > 400 ? AIR_NEAR : 1.2); C.split = clamp(Math.max(hd, C.aimDist) * 1.6 + 200, 500, 6000); C.far = 180000;
    const seen = C.aimDist * ty * Math.hypot(1, asp), q = (v) => Math.pow(2, Math.ceil(Math.log2(v) * 2 - 1e-6) / 2), D = C.aimDist; let c0 = C.aim, r0 = clamp(1.25 * seen, 10, 64);
    if (c && len(sub(c, C.aim)) < 60) { const k = clamp((seen - 15) / 25, 0, 1); c0 = [0, 1, 2].map(i => mix(C.aim[i], c[i], k)); r0 = mix(r0, 52, k); }   // (the whole aircraft in the picture: one map for all of it)
    r0 = q(r0); const r1 = q(clamp(Math.max(5 * r0, Math.min(1.15 * D, 900)), 90, 1100)), m = clamp(1500 / Math.max(1, Math.hypot(C.dir[0], C.dir[2]) * 2500), 0, 0.6);
    C.shadowFocus = [{ c: c0, r: r0 }, { c: D < 900 ? [0, 1, 2].map(i => mix(C.aim[i], C.pos[i], 0.35)) : C.aim, r: r1 }, { c: [mix(C.pos[0], C.pos[0] + C.dir[0] * 5000, m), G, mix(C.pos[2], C.pos[2] + C.dir[2] * 5000, m)], r: 4096 }];
  }
  return { shot, sim, rate: (t) => clock.slope(t), camera, ev, dur: +shot.dur, t0: sim(0), t1: sim(+shot.dur) };
}
/** all shots in order with their place in the film: [{shot, S, t0, frame0, frames}] */
export function openFilm(list, ctx, fps = (list.film && list.film.fps) || 24) { let t = 0; return list.shots.map(shot => { const S = openShot(shot, ctx), frames = Math.round(shot.dur * fps), r = { shot, S, t0: t, frame0: Math.round(t * fps), frames }; t += +shot.dur; return r; }); }
