// The travel of the landing gear, on what the app draws: every type whose model carries its own gear (777, 737), the 787s with
// their procedural gear (js/aircraft/model.js gear787) and every other model that has belly doors. The triangles are posed with the
// app's own functions (tools/models/gearcheck.mjs) at 21 moments of the travel, 0 = down .. 20 = up;
// 777 and 787 leave "down" with hanging trucks and long struts, as in flight (js/aircraft/gearmotion.js LEGS). Per type:
//   order     the legs stand still until the doors are open, the doors stand still until the legs are up; both ends of the travel as before
//   doors     no triangle of a leg, truck or brace cuts a belly door or a nose-gear door (7,520 pairs on the 777-300ER before 22 Dec 2026)
//   opening   no open area under the belly doors with the gear down and with the gear up (34.8 m2 on the 787 before)
//   skin      pairs (gear, skin): the count at each step is printed; the ceiling below is what the model forces, see SKIN
//   wing      no point of a leg or brace higher above the wing's upper skin than when the gear is down, or than 0.05 m (as before)
//   braces    every link of a folding strut keeps its length to 1 cm and its joints stay closed to 1 cm
//   tearing   no triangle that spans two moving parts grows by more than 0.3 m
//   dip       the lowest main wheel does not sink by more than 0.10 m while the legs swing (787 0.30: its trucks are turned square to the leg)
//   ends      gear down: every gear vertex where the model has it; gear up: the main wheels where the old rotation put them (own-gear
//             models), port and starboard apart, no tyre of a main gear below the belly doors' plane, the nose tyres inside the belly
//   roles     whole zone numbers in extra.x (the shaders read them), the same parts on port and starboard
// usage: node tools/models/test_gear_rig.mjs [type,type]   (exit 1 on failure; about 12 s for all, on 4 processes)
import { spawn } from 'child_process'; import { fileURLToPath } from 'url';
import { TYPES, gearScene, stateAt, pose, gridOf, crossings, rays, openArea, outside, loadModel, hanging } from './gearcheck.mjs';
import { TYPE_MODEL } from '../../js/aircraft/fit.js';
import { gearSequence, at, rotAbout, IDENT } from '../../js/aircraft/gearmotion.js';
const OWN = new Set(['b738', 'b772', 'b77w']), hasDoors = (key) => { const M = loadModel(key); return M.zone.includes(4); };
const modelOf = (t) => TYPE_MODEL[t] || (TYPES[t].fit && TYPES[t].fit.model), all = Object.keys(TYPES).filter(t => TYPE_MODEL[t] && (OWN.has(TYPE_MODEL[t]) || hasDoors(TYPE_MODEL[t])));
// Pairs (gear, door) at the last step only: the procedural wheels of these types, folded, touch the shut door of a model whose bay is
// flatter than the wheels are wide. Not hidden, not made worse: the count must not grow. (Those legs are not drawn once the gear is up.)
const SHUT = { a333: 200, a332: 200, a339: 200, a338: 200, a320: 45, a20n: 45, a319: 45, a19n: 45, a321: 75, a21n: 75 };
// Pairs (main gear, skin) summed over the 21 steps, as measured on 22 Dec 2026 (+ 5 % allowed). Where it comes from:
// 777: the legs stand in the wing (as built) and the trucks reach the ceiling of the model's bay, which is 0.2-0.4 m too low for them, in
// the last 30 % of the swing. 787: the rear tyres pass the rear edge of the opening by up to 0.18 m half way (the real trucks shift forward by a
// drag-link geometry that no source gives), the struts stand in the wing. The rest: legs drawn into models without wells.
const SKIN = { a19n: 3630, a20n: 3809, a21n: 3518, a319: 3630, a320: 3809, a321: 3521, a332: 12171, a333: 12259, a338: 11704, a339: 11484, b37m: 9689, b38m: 9204, b39m: 9502, b3xm: 9220, b736: 9948, b737: 9898, b738: 9682, b739: 9442, b744: 7145, b762: 6482, b763: 5992, b764: 5980, b772: 12848, b773: 12848, b779: 16249, b77l: 16321, b77w: 15651, b788: 11006, b789: 15641, b78x: 10161, bcs1: 9092, crj2: 8559, crj7: 5610, crj9: 4939, e170: 5728, e190: 6736, e195: 6754 };
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log(c ? 'ok  ' : 'FAIL', m); return c; };

const arg = process.argv[2] && process.argv[2] !== '--quick' ? process.argv[2].split(',') : null;
if (!arg) {
  // order of doors and legs, on the function that every renderer uses
  let bad = 0; for (let i = 0; i <= 1000; i++) { const q = gearSequence(1 - i / 1000); if (q.leg > 0 && q.leg < 1 && q.door < 0.9999) bad++; if (q.leg > 0 && q.leg < 1 && q.doorDown < 0.9999) bad++; }
  ok(bad === 0, `the legs move only while the doors stand fully open (${bad} of 1001 moments with both moving)`);
  const a = gearSequence(1), b = gearSequence(0); ok(a.leg === 0 && a.door === 0 && a.doorDown === 1 && b.leg === 1 && b.door === 0 && b.doorDown === 0, 'ends of the travel: down = legs down, belly doors shut, rear nose doors open; up = legs up, all doors shut');
  ok(gearSequence(0.999).door > 0 && gearSequence(0.001).door > 0, 'the travel uses the whole time from first to last movement (the film times of the gear stay)');
  // the types on four processes, one line of work each; output in the order of the types
  const jobs = [[], [], [], []]; all.forEach((t, i) => jobs[i % 4].push(t));
  const out = await Promise.all(jobs.map(j => new Promise(res => { const p = spawn(process.execPath, ['--no-warnings', fileURLToPath(import.meta.url), j.join(',')]); let s = ''; p.stdout.on('data', d => { s += d; }); p.stderr.on('data', d => { s += d; }); p.on('close', code => res({ s, code })); })));
  for (const o of out) { console.log(o.s.trimEnd()); if (o.code) fail++; }
  console.log(fail ? 'FAILED' : `all passed (${all.length} types)`); process.exit(fail ? 1 : 0);
}
for (const t of arg) {
  const S = gearScene(t), own = S.own && OWN.has(S.key), doors = S.parts.filter(p => p.kind === 'door'), id = `${t} (${S.key})`, m = S.unit, gears = (P) => P.list.filter(p => p.kind === 'leg' || p.kind === 'truck' || p.kind === 'brace');
  const skin = gridOf(S.skin), top = rays(S.skin), above = (T) => { let w = -9; for (let j = 0; j < T.length; j += 3) { const h = top(T[j], T[j + 2]); if (h) w = Math.max(w, T[j + 1] - h[1]); } return w * m; };
  const carry = hanging(S), D = [], N = [], K = [], out = [], rear = []; let low0 = 0, dip = 0, short = 0, gap = 0, len = 0, tear = 0, up = -9, upN = '', base = null, last = null; const open = [0, 0];
  for (let i = 0; i <= 20; i++) {
    const st = stateAt(S, 1 - i / 20, carry), P = pose(S, st), G = gears(P), by = {}; for (const p of G) by[p.name] = above(p.tri);
    const of = (kind) => { const T = P.list.filter(p => p.kind === kind).map(p => p.tri), L = T.reduce((n, x) => n + x.length, 0), o = new Float32Array(L); let k = 0; for (const x of T) { o.set(x, k); k += x.length; } return o; };
    const d = of('door'), n = of('nosedoor'), gd = gridOf(d), gn = gridOf(n);
    D.push(G.reduce((s, p) => s + crossings(p.tri, gd), 0)); N.push(G.reduce((s, p) => s + crossings(p.tri, gn), 0)); K.push(G.filter(p => p.name[0] !== 'n').reduce((s, p) => s + crossings(p.tri, skin), 0));
    if (!i) base = by; else for (const k in by) { const e = by[k] - Math.max(0, base[k]); if (e > up) { up = e; upN = `${k} at ${i}`; } }
    if (i === 0 || i === 20) { const o = outside(S, P.list, i ? /^n(Front|Well)/ : /^n(Front|WellF)/), r = i ? outside(S, P.list, /^nRear/) : null; if (o !== null) out.push(o); if (r !== null) rear.push(r); }
    if (i === 0 || i === 20) open[i / 20] = openArea(S, P.list, p => p.kind !== 'leg');
    if (S.rig && P.M) {
      short = Math.max(short, P.short * m);
      for (const L of [...(S.rig.nose ? [S.rig.nose] : []), ...S.rig.main]) { const knees = []; for (const l of L.links || []) {
        const [a, b] = l.bones.map(x => P.M[x]), A = at(a, l.A), k1 = at(a, l.K), k2 = at(b, l.K), B = at(b, l.B), dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), on = (o, p) => (o === '' ? p : o.startsWith('knee:') ? knees[+o.slice(5)] : at(P.M[o], p));
        len = Math.max(len, Math.abs(dist(A, k1) - dist(l.A, l.K)) * m, Math.abs(dist(k2, B) - dist(l.K, l.B)) * m); gap = Math.max(gap, dist(k1, k2) * m, dist(A, on(l.on[0], l.A)) * m, dist(B, on(l.on[1], l.B)) * m); knees.push(k1); } }
    }
    const f0 = S.parts.find(p => p.name === 'flex'), f1 = P.list.find(p => p.name === 'flex'); if (f0) for (let j = 0; j < f0.tri.length; j += 9) for (let e = 0; e < 3; e++) { const x = j + e * 3, y = j + ((e + 1) % 3) * 3, l = (T) => Math.hypot(T[x] - T[y], T[x + 1] - T[y + 1], T[x + 2] - T[y + 2]); tear = Math.max(tear, (l(f1.tri) - l(f0.tri)) * m); }
    { let y = 1e9; for (const p of G) if (p.name[0] !== 'n') for (let j = 1; j < p.tri.length; j += 3) y = Math.min(y, p.tri[j]); if (!i) low0 = y; dip = Math.max(dip, (low0 - y) * m || 0); }
    if (i === 20) last = P;
  }
  const sum = (a) => a.reduce((x, y) => x + y, 0), lim = SHUT[t] || 0;
  ok(sum(D.slice(0, 20)) === 0 && D[20] <= lim, `${id} gear x belly doors: ${sum(D)} pairs over 21 steps${sum(D) ? ` (${D.join(' ')}; only at the end, <= ${lim})` : ''}`);
  if (S.parts.some(p => p.kind === 'nosedoor')) ok(sum(N) === 0, `${id} gear x nose-gear doors: ${sum(N)} pairs${sum(N) ? ' ' + N.join(' ') : ''}`);
  if (doors.length || S.parts.some(p => p.name === 'doorsShut')) ok(open[0] <= 0.05 && open[1] <= 0.05, `${id} open belly area: ${open[0].toFixed(2)} m2 gear down, ${open[1].toFixed(2)} m2 gear up (<= 0.05)`);
  if (out.length) ok(Math.max(...out) <= -0.004 && Math.max(0, ...rear) <= 0.016, `${id} hidden: bay sheets and shut front nose doors ${(-Math.max(...out) * 1000).toFixed(0)} mm inside the skin at least (>= 4)${rear.length ? `, shut rear nose doors ${(rear[0] * 1000).toFixed(0)} mm proud of it (12 meant, <= 16)` : ''}`);
  ok(!SKIN[t] || sum(K) <= 1.05 * SKIN[t], `${id} main gear x skin: ${sum(K)} pairs${SKIN[t] ? ' (<= ' + Math.round(1.05 * SKIN[t]) + ', what the model forces)' : ''}: ${K.join(' ')}`);
  const maxDip = own ? 0.10 : S.rig && S.rig.main.length ? 0.30 : 0.35;   // 787: the truck is first turned square to its leaning leg
  ok(dip <= maxDip, `${id} lowest wheel dips ${dip.toFixed(3)} m below its level on the ground while it swings (<= ${maxDip.toFixed(2)})`);
  if (!S.rig || !S.rig.main.length) continue;
  ok(up <= 0.05, `${id} highest point of a leg or brace above the wing's upper skin, beyond the built position: ${up.toFixed(3)} m (${upN}) <= 0.05`);
  ok(short <= 0.01 && len <= 0.01 && gap <= 0.01, `${id} folding struts: links change length by ${(len * 1000).toFixed(1)} mm, joints open by ${(gap * 1000).toFixed(1)} mm, ends out of reach by ${(short * 1000).toFixed(1)} mm (<= 10)`);
  ok(tear <= 0.3, `${id} hoses over two parts stretch by ${tear.toFixed(2)} m at most (<= 0.3)`);
  // ends of the travel
  const box = (T) => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let j = 0; j < T.length; j += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], T[j + k]); b[k + 3] = Math.max(b[k + 3], T[j + k]); } return b; };
  const truck = (q) => last.list.filter(p => p.kind === 'truck' && p.name[0] === q || (p.part && p.part.wheel && (p.part.bone || '')[0] === q)).map(p => box(p.tri)), zs = (q) => truck(q).reduce((b, x) => [Math.min(b[0], x[2]), Math.max(b[1], x[5])], [1e9, -1e9]);
  if (truck('p').length) { const p = zs('p'), s = zs('s'); ok(s[0] - p[1] >= 0.05 / m, `${id} folded trucks are ${((s[0] - p[1]) * m).toFixed(2)} m apart (>= 0.05)`); }
  if (own) {
    const M = S.M, [, , yM, zM, aN, aM] = M.G; let e = 0, down = 0;   // (with the truck level: its `stow` angle turns it about its pivot after that)
    for (const L of S.rig.main) for (const w of L.wheels) { const c = w.d.map((v, k) => v + L.C[k]), a = at(last.M[L.q + 'Slide'], c), b = at(rotAbout([0, yM, zM * L.sg0 || L.P[2]], [1, 0, 0], aM * Math.sign(L.P[2])), c); e = Math.max(e, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * m); }
    ok(e <= 0.01, `${id} folded main wheels: ${(e * 1000).toFixed(1)} mm from where they were before the parts moved on their own (<= 10)${S.rig.main[0].stow ? `, then the truck ${(S.rig.main[0].stow * 57.2958).toFixed(0)} deg about its pivot` : ''}`);
    const isW = (i) => { const b = M.bones.names[Math.floor((M.extra[i * 4] - M.zone[i]) * 2000 + 0.5) % 100]; return /Truck$/.test(b); }; for (let i = 0; i < M.nv0; i++) if (M.zone[i] === 3 && isW(i)) down = Math.max(down, Math.hypot(M.pos[i * 3] - M.built[i * 3], M.pos[i * 3 + 1] - M.built[i * 3 + 1], M.pos[i * 3 + 2] - M.built[i * 3 + 2]) * m);
    ok(down === 0, `${id} gear down: wheels, axles and beams where the model has them (${down.toFixed(4)} m)`);
    // every wheel on the part that turns with its truck (737: legs without trucks)
    if (S.key !== 'b738') { let n = 0; const tot = [S.rig.nose, ...S.rig.main].reduce((k, L) => k + L.wheels.length, 0); for (const L of [S.rig.nose, ...S.rig.main]) { const T = S.parts.find(p => p.name === L.q + (L.q === 'n' ? 'Slide' : 'Truck')).tri; for (const w of L.wheels) { let y = 1e9; for (let j = 0; j < T.length; j += 3) if (Math.abs(T[j] - L.C[0] - w.d[0]) < 0.1 && Math.abs(T[j + 2] - L.C[2] - w.d[2]) < w.w / 2 + 0.02) y = Math.min(y, T[j + 1]); if (Math.abs(y - (L.C[1] + w.d[1] - w.r)) < 0.01) n++; } } ok(n === tot && tot === 14, `${id} wheels that move with their truck or slide: ${n} of ${tot}`); }
    // roles: whole zone numbers, port = starboard
    const cnt = {}; let bad = 0; for (let i = 0; i < M.nv0; i++) { if (M.zone[i] !== 3 && M.zone[i] !== 4) continue; if (Math.floor(M.extra[i * 4] + 0.5) !== M.zone[i]) bad++; const r = Math.floor((M.extra[i * 4] - M.zone[i]) * 20 + 0.01); cnt[r] = (cnt[r] || 0) + 1; }
    ok(bad === 0 && cnt[1] > 0 && cnt[2] > 0 && Math.abs(cnt[2] - cnt[3]) <= 0.05 * cnt[2] && (cnt[5] || 0) === (cnt[6] || 0), `${id} zones whole, vertices per role ${JSON.stringify(cnt)}`);
  }
  // nose tyres against the belly: share of their folded vertices above the lowest skin
  // (the 737's nose leg is one piece: the lower 35 % of it as built)
  let nose = last.list.filter(p => p.name[0] === 'n' && (p.kind === 'truck' || (p.part && p.part.wheel))).map(p => p.tri);
  if (!nose.length) { const a = S.parts.find(p => p.name === 'n'), b = last.list.find(p => p.name === 'n'), y = box(a.tri), o = []; for (let j = 0; j < a.tri.length; j += 3) if (a.tri[j + 1] < y[1] + 0.35 * (y[4] - y[1])) o.push(b.tri[j], b.tri[j + 1], b.tri[j + 2]); nose = [Float32Array.from(o)]; }
  let n = 0, inB = 0; for (const T of nose) { const lo = Math.min(...Array.from(T).filter((_, j) => j % 3 === 1)); for (let j = 0; j < T.length; j += 3) { const h = top(T[j], T[j + 2]); n++; if (!h || T[j + 1] > h[0] - 0.02 / m) inB++; } }
  if (n) ok(inB / n >= 0.98, `${id} nose gear folded: ${(100 * inB / n).toFixed(1)} % of ${n} points of slide and tyres inside the belly (>= 98)`);
}
process.exit(fail ? 1 : 0);
