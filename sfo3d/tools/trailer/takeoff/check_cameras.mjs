#!/usr/bin/env node
// Camera gate: is every camera of the shot list somewhere a camera could be, and does it see its subject?
//   node check_cameras.mjs --shots S.json --out DIR [--only id,..] [--logs DIR/chunks/2560x1440_24] [--json report.json]
// Exit 0 only if no rule is broken. Needs "film.mjs probe" (poses, other traffic, bridges, service vehicles, ground, tops of
// everything built). --logs runs every rule a second time on the cameras and poses in the rendered frames' logs.
//
//   node check_cameras.mjs --shots S.json --out DIR --scan tripod --at 1838 [--within 60-900] [--step 40] [--hex ..]   where such a camera may stand
//
// A shot can waive a rule on purpose: "waive": {"rsa": "drone position not possible during an active take-off"}. The gate then prints the
// waiver (and lists it in the report) instead of failing: such a shot must be labelled in the film's notes.
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import * as CAM from './cam.mjs'; import { Hull } from './hull.mjs'; import { ROOT, scene } from './browser.mjs';
const V = CAM.V, G = CAM.GROUND_Y, KT = 0.514444;

// ---------------------------------------------------------------- platforms: a name that is not here fails
// agl [min, max] of the lens (m above the terrain); v / a: speed (m/s) and acceleration (m/s2) limits in the airport's time;
// clear: distance to any aircraft (m); fixed to the ground: on land, not on pavement used by aircraft, runway and taxiway
// areas; crew: people stand there (object free areas and jet wake count too)
export const PLATFORMS = {
  tripod:       { agl: [0.3, 3.2], v: 0.02, a: 0.05, clear: 7.5, ground: true, crew: true },
  remote:       { agl: [0.15, 1.6], v: 0.02, a: 0.05, clear: 5, ground: true, crew: false },           // small unmanned camera on a frangible stake
  dolly:        { agl: [0.3, 3.2], v: 3, a: 2, clear: 7.5, ground: true, crew: true },
  vehicle:      { agl: [0.8, 4], v: 27, a: 4, clear: 15, ground: true, crew: true, pavement: true },
  mast:         { agl: [3, 30], v: 1.5, a: 1, clear: 10, ground: true, crew: true, tall: true },           // crane, pneumatic mast, light mast
  roof:         { agl: [0, 80], v: 0.5, a: 0.5, clear: 7.5, roof: true },                                     // 1-4 m above a roof
  tower:        { agl: [30, 90], v: 0.5, a: 0.5, clear: 20, tower: true },                                      // inside the control tower's cab
  drone:        { agl: [2, 122], v: 27, a: 12, clear: 10, air: true },
  helicopter:   { agl: [30, 1500], v: 80, a: 8, clear: 60, air: true },
  camera_plane: { agl: [60, 12000], v: 175, a: 20, clear: 60, air: true },
  onboard:      { onboard: true, clear: 0.05, max: 2.0 },                                                      // fixed to an aircraft's skin
  satellite:    { agl: [2000, 1e7], v: 1e9, a: 1e9, clear: 1000 },
};
// FAA AC 150/5300-13B, runway design code D / E, group V: safety area 500 ft wide, 1,000 ft beyond the ends; object free
// area 800 ft wide; taxiway safety area 214 ft and taxiway object free area 270 ft wide for group V
const RSA_HALF = 76.2, RSA_END = 304.8, ROFA_HALF = 121.9, TSA_HALF = 32.6, TOFA_HALF = 41.1;
// 50-mph jet-wake zone behind a wide-body twin, half-width and length (m) [approximate, inferred: rounded from the shape of the
// manufacturer's contours for ground idle, breakaway and take-off thrust]
const WAKE = { idle: [12, 40], taxi: [18, 90], takeoff: [35, 380] };
const RULES = { platform: 'unknown platform', terrain: 'inside the ground', agl: 'height above ground outside the platform\'s range', water: 'ground platform on water', building: 'inside a building', aircraft: 'too close to / inside an aircraft', bridge: 'inside a jet bridge', vehicle: 'inside a service vehicle', sight: 'subject hidden behind a building or the ground', subject: 'subject out of frame', rsa: 'inside a runway safety area', rofa: 'inside a runway object free area', tsa: 'inside a taxiway safety / object free area', pavement: 'on pavement used by aircraft', speed: 'platform faster than possible', accel: 'platform accelerates harder than possible', wake: 'in the jet wake', tower: 'not inside the tower cab', roof: 'not on a roof', wheels: 'wheel hubs that do not turn are large while rolling', fan: 'fan faces that do not turn are large while the engines run' };

// ---------------------------------------------------------------- site model of the probe
export class Site {
  constructor(dir) {
    const S = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'))); this.S = S; this.top = fs.readFileSync(path.join(dir, 'site_top.bin')); this.pv = Buffer.from(S.paved.bits, 'base64');
    for (const r of S.runways) CAM.RUNWAYS[r.name] = r; const g = path.join(dir, 'gates.json'); this.gates = fs.existsSync(g) ? JSON.parse(fs.readFileSync(g)) : { gates: [], vehicles: [] }; const o = path.join(dir, 'others.json'); this.others = fs.existsSync(o) ? JSON.parse(fs.readFileSync(o)) : [];
    const D = fs.readFileSync(path.join(ROOT, 'data/sfo_details.js'), 'utf8'); const m = /export const \w+ *= */.exec(D); const d = JSON.parse(D.slice(m.index + m[0].length).trim().replace(/;$/, '')); this.taxi = d.centerlines.filter((_, i) => d.centerlineMeta[i].ref);   // (named taxiways; stand lead-in lines have no name)
  }
  height(x, z) { const T = this.S.terrain, a = V.clamp((x - T.x0) / T.st, 0, T.n - 1.001), b = V.clamp((z - T.z0) / T.st, 0, T.n - 1.001), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, h = (p, q) => T.h[q * T.n + p]; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; }
  roof(x, z) { const K = this.S.top, i = Math.floor((x - K.x0) / K.st), j = Math.floor((z - K.z0) / K.st); const v = i < 0 || j < 0 || i >= K.nx || j >= K.nz ? 0 : this.top[j * K.nx + i]; if (!v) return 0; const y = v * K.scale + K.base; return y > this.height(x, z) + 1.5 ? y : 0; }     // world y of the highest thing built there, 0 = nothing (the hills are in the raster too)
  paved(x, z) { const K = this.S.paved, i = Math.floor((x - K.x0) / K.st), j = Math.floor((z - K.z0) / K.st); if (i < 0 || j < 0 || i >= K.n || j >= K.n) return false; const q = j * K.n + i; return !!(this.pv[q >> 3] & (1 << (q & 7))); }
  water(x, z) { return this.height(x, z) < 1.2 && !this.paved(x, z); }
  runway(x, z) { let best = null; for (const r of this.S.runways) { const dx = x - r.start[0], dz = z - r.start[1], al = dx * r.dir[0] + dz * r.dir[1], la = Math.abs(-dx * r.dir[1] + dz * r.dir[0]); if (al > -RSA_END && al < r.len + RSA_END && (!best || la < best.lat)) best = { name: r.name, along: al, lat: la }; } return best; }
  taxiDist(x, z) { let m = 1e9; for (const L of this.taxi) for (let i = 1; i < L.length; i++) { const [a, b] = [L[i - 1], L[i]], dx = b[0] - a[0], dz = b[1] - a[1], u = V.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); m = Math.min(m, Math.hypot(x - a[0] - u * dx, z - a[1] - u * dz)); } return m; }
  // other traffic at T (1 s records)
  near(T) { const O = this.others; if (!O.length) return []; let i = Math.round(T - O[0][0]); i = V.clamp(i, 0, O.length - 1); while (i > 0 && O[i][0] > T + 0.6) i--; while (i < O.length - 1 && O[i][0] < T - 0.6) i++; return Math.abs(O[i][0] - T) < 1.6 ? O[i][1] : null; }
  bridges(T) { const S = new Map(); for (const [t, name, , , sol] of this.gates.gates) { if (t > T + 0.5) break; if (sol) S.set(name, sol); } return [...S.values()].flat(); }
  vehicles(T) { let q = null; for (const v of this.gates.vehicles) { if (v[0] > T && q) break; q = v; } return q ? Object.entries(q[1]).flatMap(([k, l]) => l.map(p => [k, ...p])) : []; }
  // first thing between two points: buildings (2 m tops) and terrain; the first `from` metres (the tower's own cab and gallery) and the last `end` metres (the subject itself) are not tested
  blocked(a, b, end, from = 2.5) { const d = V.sub(b, a), L = V.len(d), u = V.mul(d, 1 / L); let run = 0; for (let s = from; s < L - end; s += 1) { const x = a[0] + u[0] * s, y = a[1] + u[1] * s, z = a[2] + u[2] * s; const r = this.roof(x, z); if (r && y < r - 0.3) { if (++run >= 2) return { what: 'building', at: [x, y, z].map(v => +v.toFixed(0)), s: +s.toFixed(0) }; } else run = 0; if (y < this.height(x, z) - 0.8) return { what: 'ground', at: [x, y, z].map(v => +v.toFixed(0)), s: +s.toFixed(0) }; } return null; }
}
const boxDist = (b, p) => { const dx = p[0] - b[0], dz = p[2] - b[1], u = Math.abs(dx * b[2] + dz * b[3]) - b[4], v = Math.abs(-dx * b[3] + dz * b[2]) - b[5], y = Math.max(b[6] - p[1], p[1] - b[7]); const q = [Math.max(u, 0), Math.max(v, 0), Math.max(y, 0)]; return u < 0 && v < 0 && y < 0 ? Math.max(u, v, y) : Math.hypot(...q); };

export class Gate {
  constructor(L, P, site) { this.L = L; this.P = P; this.site = site; this.hulls = new Map(); this.W = L.size[0]; this.H = L.size[1]; const q = L.params || {}; this.spin = !!q.wheelspin; this.fan = !!q.fanspin; }
  hull(type) { if (!this.hulls.has(type)) this.hulls.set(type, Hull.of(type, this.P.meta)); return this.hulls.get(type); }
  // every rule for one instant: c = camera (cam.mjs camAt), poses = {hex: pose}
  at(shot, c, poses, put) {
    const F = PLATFORMS[shot.platform]; if (!F) return put('platform', String(shot.platform || '(none)')); const S = this.site, p = c.pos, tr = S.height(p[0], p[2]), agl = p[1] - tr; const own = F.onboard ? (shot.eye.hex || shot.hex) : null;
    if (agl < 0.1) put('terrain', `${agl.toFixed(2)} m above the ground`, -agl);
    if (F.agl && !F.roof && (agl < F.agl[0] - 1e-6 || agl > F.agl[1] + 1e-6)) put('agl', `${agl.toFixed(1)} m, ${shot.platform} is ${F.agl.join('-')} m`, Math.max(F.agl[0] - agl, agl - F.agl[1]));
    const roof = S.roof(p[0], p[2]); if (roof && p[1] < roof - (F.roof ? 0.1 : -0.3) && !F.tower && !F.onboard) put('building', `${(roof - p[1]).toFixed(1)} m below the top of what stands there`, roof - p[1]);
    if (F.roof) { const over = p[1] - roof; if (!roof || roof < G + 3 || over < 0.8 || over > 4.5) put('roof', roof ? `${over.toFixed(1)} m above the roof` : 'no roof here'); }
    if (F.tower) { const t = S.S.tower; const r = Math.hypot(p[0] - t.x, p[2] - t.z), ey = t.eyeY || G + 59; if (r > 4.5 || Math.abs(p[1] - ey) > 1.6) put('tower', `${r.toFixed(1)} m from the cab's centre, ${(p[1] - ey).toFixed(1)} m from eye height`, r); }
    // aircraft: the tracked ones on their real meshes, the others on their dimensions
    const air = []; for (const [hex, q] of Object.entries(poses)) { const C = this.P.craft(hex); if (!q || !C || q.alpha < 0.5) continue; const A = CAM.axes(C, q), l = CAM.acLocal(C, A, p); air.push([hex, this.hull(C.type).distance(l), l, C, q]); }
    const oth = S.near(c.T); if (oth === null) put('aircraft', 'no record of the other traffic at this time'); for (const [hex, x, y, z, h, type] of oth || []) { if (poses[hex] || !this.P.meta.types[type]) continue; const C = this.P.meta.types[type]; if (Math.hypot(p[0] - x, p[1] - y, p[2] - z) > C.L + 80) continue; const A = CAM.axes(C, { x, y, z, hdg: h, pitch: 0, roll: 0 }), l = CAM.acLocal(C, A, p); air.push([hex, Hull.dims(C).distance(l), l, C, null]); }
    for (const [hex, d, l] of air) { if (hex === own) { if (d.d < F.clear || d.inside) put('aircraft', `${d.inside ? 'inside' : 'in the skin of'} ${hex}`, 5); else if (d.d > F.max) put('aircraft', `${d.d.toFixed(1)} m off the skin it should be fixed to`, d.d); } else if (d.inside || d.d < F.clear) put('aircraft', `${d.inside ? 'INSIDE' : d.d.toFixed(1) + ' m from'} ${hex} at ${l.map(v => v.toFixed(1)).join(', ')}; ${shot.platform} keeps ${F.clear} m`, F.clear - (d.inside ? -5 : d.d)); }
    if (p[1] < G + 25) { for (const b of S.bridges(c.T)) { if (Math.abs(b[0] - p[0]) > 60 || Math.abs(b[1] - p[2]) > 60) continue; const d = boxDist(b, p); if (d < 0.5) { put('bridge', `${d.toFixed(1)} m`, 0.5 - d); break; } } for (const v of S.vehicles(c.T)) { const d = Math.hypot(v[1] - p[0], v[3] - p[2]); if (d < 5 && p[1] < G + 5) { put('vehicle', `${d.toFixed(1)} m from the middle of a ${v[0]}`, 5 - d); break; } } }
    // runway and taxiway areas: everything below 60 m counts, whatever carries it
    if (!F.onboard && !F.tower && !F.roof) {
      const r = S.runway(p[0], p[2]); if (r && agl < 60) { if (r.lat < RSA_HALF) put('rsa', `${r.lat.toFixed(0)} m from the centreline of ${r.name}, ${agl.toFixed(0)} m up`, RSA_HALF - r.lat); else if (r.lat < ROFA_HALF && F.ground && (F.crew || F.tall)) put('rofa', `${r.lat.toFixed(0)} m from the centreline of ${r.name}`, ROFA_HALF - r.lat); }
      if (F.ground) { if (S.water(p[0], p[2])) put('water', `ground at ${tr.toFixed(1)} m`); const td = S.taxiDist(p[0], p[2]); const lim = F.crew ? TOFA_HALF : TSA_HALF; if (td < lim && !F.pavement) put('tsa', `${td.toFixed(0)} m from a taxiway centreline, ${lim} m needed`, lim - td); if (!F.pavement && S.paved(p[0], p[2]) && (td < 60 || (r && r.lat < 45))) put('pavement', 'taxiway or runway pavement'); }
      if (F.ground || (F.air && agl < 30)) for (const [hex, , l, C, q] of air) { if (!q || !q.ground) continue; const st = q.gs > 20 && q.pow !== 0 ? 'takeoff' : q.gs > 1 ? 'taxi' : null; if (!st || (st === 'takeoff' && this.landing(hex, c.T))) continue; const [w, n] = WAKE[st], back = -l[0] - C.L * 0.47; if (back > 0 && back < n && Math.abs(l[2]) < w + back * 0.05 && l[1] < 15) put('wake', `${back.toFixed(0)} m behind the engines of ${hex} (${st})`, n - back); }
    }
    // the subject: in the frame and in sight
    const hex = shot.subject || shot.hex, q = poses[hex], C = this.P.craft(hex); if (!shot.no_subject && !F.onboard) {
      if (!q) put('subject', hex + ' is not there'); else { const A = CAM.axes(C, q); const pts = [[-C.L * 0.5, C.Hc || 5, 0], [-C.L * 0.12, C.Hc || 5, 0], [-C.L * 0.88, C.Hc || 5, 0]].map(l => CAM.acPoint(C, A, l)); const pr = pts.map(w => CAM.project(c, w, this.W, this.H)); const inside = pr.map(v => v[2] > 0 && v[0] > -0.05 * this.W && v[0] < 1.05 * this.W && v[1] > -0.05 * this.H && v[1] < 1.05 * this.H); const aimP = CAM.project(c, c.aim, this.W, this.H); const aimIn = this.hull(C.type).distance(CAM.acLocal(C, A, c.aim)).d < 15 && aimP[2] > 0 && aimP[0] > 0 && aimP[0] < this.W && aimP[1] > 0 && aimP[1] < this.H;
        if (!inside.some(Boolean) && !aimIn) put('subject', 'neither the aim point nor nose, middle or tail is in the frame');
        const t = [...pts.filter((_, i) => inside[i]), ...(aimIn && !inside.some(Boolean) ? [c.aim] : [])]; const hid = t.map(w => S.blocked(p, w, Math.min(12, 0.3 * V.len(V.sub(w, p))), F.tower ? 14 : 2.5)); if (t.length && hid.every(Boolean)) put('sight', `${hid[0].what} at ${hid[0].at.join(', ')} (${hid[0].s} m from the camera)`); } }
    // parts that do not turn in the model: small, or turned by the film-only hooks
    for (const [hex, , , C, q] of air) { if (!q || !q.ground && q.gear < 0.01) continue; const A = CAM.axes(C, q), k = C.L / 73.9; const size = (l, m) => { const v = CAM.project(c, CAM.acPoint(C, A, l), this.W, this.H); if (v[2] <= 0.5 || v[0] < 0 || v[0] > this.W || v[1] < 0 || v[1] > this.H) return 0; return m * this.H / 2 / Math.tan(c.fov * CAM.DEG / 2) / v[2] * 1440 / this.H; };
      const H = this.hull(C.type); if (!(this.spin && H.wheels) && q.gs > 30 * KT) { const side = V.sub(p, CAM.acPoint(C, A, [-36 * k, 0.6, 0])); const f = Math.abs(V.dot(V.norm(side), A.r)); const s = Math.max(size([-36.9 * k, 0.65, 5.6 * k], 1.3 * k), size([-36.9 * k, 0.65, -5.6 * k], 1.3 * k)) * f; if (s > 40) put('wheels', `${s.toFixed(0)} px at 1440p`, s - 40); }
      if (!(this.fan && H.fans) && q.gs > 1) for (const z of H.fans ? H.fans.map(f => f.at[2]) : [9.9 * k, -9.9 * k]) { const f = H.fans && H.fans.find(f => f.at[2] === z), l = f ? f.at : [-26.6 * k, 2.8, z], v = V.norm(V.sub(p, CAM.acPoint(C, A, l))), s = size(l, f ? 2 * f.R : 3.3 * k) * Math.max(0, V.dot(v, A.f)); if (s > 48) { put('fan', `${s.toFixed(0)} px at 1440p`, s - 48); break; } } }
  }
  landing(hex, T) { const e = (this.P.meta.events || {})[hex] || {}; return e.touchdown != null && T >= e.touchdown && !(e.roll != null && T >= e.roll - 5); }
  shot(shot, frames) {                                       // frames: [{c, poses, i, s}] in time order
    const B = {}; const put = (i, rule, why, by = 1) => { const b = B[rule] || (B[rule] = { rule, n: 0, first: i, last: i, by: -1e9 }); b.n++; b.last = i; if (by > b.by) { b.by = by; b.why = why; b.at = i; } };
    for (const f of frames) this.at(shot, f.c, f.poses, (r, w, by) => put(f.i, r, w, by));
    const F = PLATFORMS[shot.platform]; if (F && !F.onboard && F.v < 1e8) { const v = []; for (let k = 1; k < frames.length; k++) { const a = frames[k - 1], b = frames[k], dt = Math.abs(b.c.T - a.c.T); if (dt < 1e-4) continue; v.push([b.i, V.mul(V.sub(b.c.pos, a.c.pos), 1 / dt), dt]); }
      for (let k = 0; k < v.length; k++) { const s = V.len(v[k][1]); if (s > F.v * 1.001 + 0.01) put(v[k][0], 'speed', `${s.toFixed(1)} m/s, ${shot.platform} ${F.v} m/s`, s - F.v); if (k) { const a = V.len(V.sub(v[k][1], v[k - 1][1])) / ((v[k][2] + v[k - 1][2]) / 2); if (a > F.a * 1.05 + 0.05) put(v[k][0], 'accel', `${a.toFixed(1)} m/s2, ${shot.platform} ${F.a} m/s2`, a - F.a); } } }
    return Object.values(B).map(b => ({ shot: shot.id, ...b, waived: shot.waive && shot.waive[b.rule] || null }));
  }
}
export function planned(L, P, s, step = 2) { const hexes = Object.keys(P.meta.craft), out = []; const at = new Set(); for (let i = 0; i < s.frames; i += step) at.add(i); at.add(s.frames - 1); for (const i of at) { const c = CAM.camAt(P, s, (i + 0.5) / L.fps, L.size[0] / L.size[1]); out.push({ i, c, poses: Object.fromEntries(hexes.map(h => [h, P.at(h, c.T)]).filter(q => q[1])) }); } return out; }
export function readLogs(dir) { const by = {}; for (const f of fs.readdirSync(dir)) { if (!f.endsWith('.jsonl')) continue; for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) if (l) { const r = JSON.parse(l); (by[r.shot] ||= new Map()).set(r.i, r); } } return Object.fromEntries(Object.entries(by).map(([k, m]) => [k, [...m.values()].sort((a, b) => a.i - b.i)])); }

/** Where could a ground camera stand? A grid of positions `step` m apart, `from`-`to` m from the subject at T, that break no rule
 *  there (time-lapse and moves still have to be checked as a shot). aspect: 0 = ahead of the nose, 90 = off the right side. */
export function scan(L, P, S, g, { platform, hex, T, from = 60, to = 900, step = 40, up = null }) {
  const F = PLATFORMS[platform], C = P.craft(hex), q = P.at(hex, T), A = CAM.axes(C, q), mid = CAM.acPoint(C, A, [-C.L / 2, C.Hc || 5, 0]); const h = up ?? Math.min(F.agl[1] * 0.8, Math.max(F.agl[0], 2)), out = []; const poses = Object.fromEntries(Object.keys(P.meta.craft).map(k => [k, P.at(k, T)]).filter(v => v[1]));
  for (let x = Math.ceil((mid[0] - to) / step) * step; x <= mid[0] + to; x += step) for (let z = Math.ceil((mid[2] - to) / step) * step; z <= mid[2] + to; z += step) { const d = Math.hypot(x - mid[0], z - mid[2]); if (d < from || d > to) continue; const y = S.height(x, z) + h, roof = S.roof(x, z), pos = [x, F.roof ? roof + h : y, z]; if (F.roof ? !roof : roof) continue;
    const dir = V.norm(V.sub(mid, pos)); const c = { T, pos, aim: mid, dir, fov: 2 * Math.atan(C.L * 0.6 / d) / CAM.DEG, dist: V.len(V.sub(mid, pos)) }; let bad = 0; g.at({ id: 'scan', platform, hex, eye: {}, aim: {} }, c, poses, (r) => { if (r !== 'wheels' && r !== 'fan') bad++; }); if (bad) continue; const l = CAM.acLocal(C, A, [x, q.y, z]); out.push({ x, up: +(pos[1] - G).toFixed(1), z, d: Math.round(d), aspect: Math.round(Math.atan2(l[2], l[0] + C.L / 2) / CAM.DEG), taxiway: Math.round(S.taxiDist(x, z)) }); }
  return out.sort((a, b) => a.d - b.d);
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d; }; const out = path.resolve(opt('out', path.join(ROOT, 'refs/cache/film/out'))); const L = CAM.loadShots(path.resolve(opt('shots')), { fps: +opt('fps', 0) || null }), P = new CAM.Poses(out), S = new Site(out), g = new Gate(L, P, S); const only = opt('only') && opt('only').split(','); let bad = 0, n = 0; const rep = [];
  if (opt('scan')) { const hex = opt('hex', L.hex), T = +opt('at'), [from, to] = opt('within', '60-900').split('-').map(Number); const R = scan(L, P, S, g, { platform: opt('scan'), hex, T, from, to, step: +opt('step', 40), up: opt('up') ? +opt('up') : null }); for (const r of R) console.log(`"in": "ground", "at": [${r.x}, ${r.up}, ${r.z}]`.padEnd(46), `${r.d} m`.padStart(7), `aspect ${r.aspect}`.padEnd(12), `taxiway ${r.taxiway} m`); console.log(R.length, 'positions for a', opt('scan'), 'at T', T); process.exit(0); }
  if (P.meta.scene !== scene().app && !A.includes('--any-scene')) { bad++; console.log('FAIL   the app (js, data, vendor/three, live3.html) is not the one of probe.json: buildings and poses may have moved; run "film.mjs probe" again (or --any-scene)'); }
  const show = (src, R) => { for (const r of R) { if (!r.waived) bad++; rep.push({ src, ...r }); console.log(`${r.waived ? 'WAIVED' : 'FAIL  '} ${src} ${r.shot}: ${RULES[r.rule]} - ${r.why} (frames ${r.first}-${r.last}, ${r.n} tested; worst ${r.at})${r.waived ? ' - ' + r.waived : ''}`); } };
  for (const s of L.shots) { if (only && !only.includes(s.id)) continue; n++; let R; try { R = PLATFORMS[s.platform] ? g.shot(s, planned(L, P, s, +opt('step', 2))) : [{ shot: s.id, rule: 'platform', n: 1, first: 0, last: 0, at: 0, why: String(s.platform || '(none)'), waived: null }]; } catch (e) { R = [{ shot: s.id, rule: 'subject', n: 1, first: 0, last: 0, at: 0, why: String(e.message), waived: null }]; } show('plan', R); }
  if (opt('logs')) { const by = readLogs(path.resolve(opt('logs'))); for (const s of L.shots) { const rows = by[s.id]; if (!rows) continue; let dc = 0; const fr = rows.map(r => { const c0 = CAM.camAt(P, s, (r.i + 0.5) / L.fps, L.size[0] / L.size[1]); dc = Math.max(dc, V.len(V.sub(r.cam.pos, c0.pos))); return { i: r.i, c: { ...c0, T: r.T, pos: r.cam.pos, dir: r.cam.dir, fov: r.cam.fov }, poses: { ...Object.fromEntries(Object.keys(P.meta.craft).map(h => [h, P.at(h, r.T)]).filter(q => q[1])), ...r.pose } }; }); show('log ', PLATFORMS[s.platform] ? g.shot(s, fr) : []); console.log(`log  ${s.id}: ${rows.length} rendered frames, camera within ${(dc * 1000).toFixed(1)} mm of the list`); if (dc > 0.05) { bad++; console.log(`FAIL   log  ${s.id}: rendered with another camera than the list's`); } } }
  if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(rep, null, 1)); console.log(`${n} shots, ${bad} broken rules, ${rep.filter(r => r.waived).length} waived`); process.exit(bad ? 1 : 0);
}
