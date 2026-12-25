// The lamps of Hayward: runway edge, threshold and end lights, taxiway lamps, slope lights (VASI, PAPI), end lights (REIL), beacon, wind cone, street lamps of the town.
// Phase 4 (W3; docs/phase4_design.md 6.3). This file knows where a lamp is, what it shows to whom, and when; the housings are js/world/field_gear.js, who switches is
// js/env/lighting/controller.js, how bright a lamp looks js/shaders/sprites.js LAMP_VS. It replaces the lights of phase 2 (edge lights at a rule's places, white all round; slope lights with
// guessed angles) that had replaced sfo3d/js/live/lights.js @ a967f9b.
//
// Places [obs unless marked in the data]: data/signs/lights.js, data/signs/signs.js. What they shine:
//   edge lights        L-861 of medium intensity: at least 125 cd white, 67 yellow, 46 green, 5 red (AC 150/5345-46F, table for L-861), all round, main beam from the horizon to about 12 degrees.
//                      Yellow instead of white on the last 2,000 ft of 10R/28L seen against the end of the landing [data]
//   threshold and end  L-861E: green 46 to the approach, red 5 to the runway, two halves
//   taxiway            L-861T, blue, 2 cd; along Z east there are reflectors and no lamps [obs]
//   VASI               two bars (L-880 family): white above, red below, the change over a quarter of a degree [inf]; far bar aimed at the glide angle, near bar half a degree lower (Order 6850.2C);
//                      15,000 cd white, 40 % of it red [inf]
//   PAPI               iso-candela of AC 150/5345-28H figure 3-1: 30,000 cd within 2 degrees, 20,000 within 4 x 2.5, 14,000 within 6 x 3, 8,000 within 8 x 3.5, 5,000 within 10 x 4; red half of it.
//                      The change from red to white takes 3 minutes of arc
//   REIL               120 flashes a minute, both at once; 15,000 / 1,500 / 300 cd (AC 150/5345-51B style E, inf that it is this style); 15 degrees out, 10 up
//   beacon             L-801A: 24 flashes a minute, white and green in turn from one turning head, so two beams at 12 turns a minute; 50,000 cd white, green 15 % (AC 150/5345-12)
//   street lamps       places inf (data/signs/street_lamps.js); 60 cd upward: 5,000 lm that a pale street sends back [inf]
// Lamps are drawn in both depth ranges of the renderer (R-016) and never cast light on the ground: the pools of light belong to the picture round (R-015).
import { gl, Mesh } from '../gl.js';
import { v3 } from '../math.js';
import { LAMP_VS, LAMP_FS } from '../shaders/sprites.js';
import { SIGNS } from '../../data/signs/signs.js';
import { LIGHTS } from '../../data/signs/lights.js';
import { STREET_LAMPS } from '../../data/signs/street_lamps.js';
import { papiWhite, papiCd, flashGain } from '../env/lighting/photometry.js';
import { controller, controllerFromEnv, LampLevels, towerOpenAt, TOWER_HOURS } from '../env/lighting/controller.js';
import { setWind as setSocks, poleLamps } from '../world/field_gear.js';
export { towerOpenAt, TOWER_HOURS };

const DEG = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
export const COL = { W: [1, 0.86, 0.62], Y: [1, 0.60, 0.10], G: [0.06, 1, 0.42], R: [1, 0.06, 0.03], B: [0.07, 0.20, 1], '-': [0, 0, 0] };
export const CD = { W: 125, Y: 67, G: 46, R: 5, B: 2, '-': 0 };
export const LAMP_H = { edge: 0.34, taxi: 0.34 };                                          // L-861 at most 14 in high (AC 150/5345-46F)
export const PAPI_ISO = [[2, 2, 30000], [4, 2.5, 20000], [6, 3, 14000], [8, 3.5, 8000], [10, 4, 5000]].map(([h, v, c]) => ({ h: [-h, h], v: [-v, v], white: c, red: c / 2 }));
export const VASI = { white: 15000, red: 6000, half: 0.125, azimuth: 15, up: 5, down: 3 };   // half width of the change (deg); beam: whole to these angles, then falling
export const REIL = { perMinute: 120, on: 0.0002, cd: 15000, h: 15, v: 5 };
export const BEACON = { turns: 12, green: LIGHTS.beacon.green_factor, half: 2.6, cd: [[-4, 200], [0, 9000], [1, 25000], [2.5, 38000], [3, 50000], [7, 50000], [8, 25000], [10, 25000], [16, 800], [40, 200]] };   // candela by angle above the horizon: AC 150/5345-12 from 1 to 10 degrees, the ends inf
const table = (T, x) => { if (x <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (x <= T[i][0]) return lerp(T[i - 1][1], T[i][1], (x - T[i - 1][0]) / (T[i][0] - T[i - 1][0])); return T[T.length - 1][1]; };
const WARM = [1, 0.84, 0.62];
const GROUPS = ['MIRL 10R/28L', 'MIRL 10L/28R', 'taxiway', 'windsock', 'street', 'now'];
// the two headings of each runway: who lands on the first end looks along the first
const RWY_HDG = { 0: null, 1: null };

/** What a slope-light box shows to an eye: { cd, w (share of white) }. el: angle above the horizon seen from the box; dh: angle off its axis (deg) */
export function slopeLight(u, el, dh) {
  if (u.sys === 'PAPI') { const w = papiWhite(u.aim, el, dh), I = papiCd(PAPI_ISO, dh, el - u.aim); return { cd: lerp(I.red, I.white, w), w }; }
  const w = clamp((el - u.aim) / (2 * VASI.half) + 0.5, 0, 1), a = Math.abs(dh), v = el - u.aim, f = (x, e) => clamp(1 - (x - e) / (0.6 * e), 0, 1);
  return { cd: lerp(VASI.red, VASI.white, w) * f(a, VASI.azimuth) * (v > 0 ? f(v, VASI.up) : f(-v, VASI.down)), w };
}
/** REIL: candela to an eye dh off the axis and dv above it (deg) */
export const reilCd = (dh, dv) => REIL.cd * clamp(1 - (Math.hypot(dh / REIL.h, dv / REIL.v) - 1) / 1.2, 0, 1);

/** All standing lamps: [{ p, group, a, b (colour letters), axis, src }]; Node-pure, so that tests can read it. y(x, z) = ground */
export function standingLamps(y, rwyHeading) {
  const out = [];
  for (const [x, z, r, c, o, k] of LIGHTS.runway) { const h = rwyHeading(r) * DEG; out.push({ p: [x, y(x, z) + LAMP_H.edge - 0.03, z], group: r, a: c[0], b: c[1], axis: [Math.sin(h), -Math.cos(h)], src: o === 'o' ? 'obs' : 'inf', what: k === 'E' ? 'edge' : 'end' }); }
  for (const [x, z, k, o] of LIGHTS.taxi) if (k === 'L') out.push({ p: [x, y(x, z) + LAMP_H.taxi - 0.03, z], group: 2, a: 'B', b: 'B', axis: [0, 0], src: o === 'o' ? 'obs' : 'inf', what: 'taxi' });
  return out;
}
/** Lamps whose brightness depends on the eye and on the clock: [{ p, c, cd }] for an eye at `cam`; out = the controller's systems, t in seconds */
export function movingLamps(units, cam, lev, t, tPrev) {
  const L = [];
  for (const u of units) {
    const dx = cam[0] - u.p[0], dy = cam[1] - u.p[1], dz = cam[2] - u.p[2], h = Math.hypot(dx, dz) || 1e-3, el = Math.atan2(dy, h) / DEG;
    if (u.kind === 'beacon') {
      const g = lev('beacon'); if (!g) continue; const az = Math.atan2(dx, -dz) / DEG, v = table(BEACON.cd, el);
      for (const [k, off] of [['W', 0], ['G', 180]]) {
        // the beam sweeps 72 degrees a second: in the time of one picture it may pass the eye, so the nearest point of the sweep counts
        const at = (s) => { let d = (az - off - BEACON.turns * 6 * s) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; }, a = at(t), dt = clamp(t - tPrev, 0, 0.1), b = a + BEACON.turns * 6 * dt, near = a <= 0 && b >= 0 ? 0 : Math.min(Math.abs(a), Math.abs(b));
        const I = Math.exp(-((near / BEACON.half) ** 2)) * v * (k === 'G' ? BEACON.green : 1) * g; if (I > 5) L.push({ p: u.p, c: k === 'W' ? [1, 0.96, 0.88] : COL.G, cd: I, r: 0.25 }); }
      continue; }
    const along = dx * u.back[0] + dz * u.back[1]; if (along <= 0) continue; const dh = Math.atan2(dx * u.back[1] - dz * u.back[0], along) / DEG;
    if (u.kind === 'reil') { const g = lev('REIL ' + u.end); if (!g) continue; const f = flashGain(tPrev, t, 60 / REIL.perMinute, 0, REIL.on); if (f) L.push({ p: u.p, c: [0.92, 0.96, 1], cd: reilCd(dh, el - u.up) * g * f, r: 0.1 }); continue; }
    const g = lev(u.sys + ' ' + u.end); if (!g) continue; const q = slopeLight(u, el, dh); if (q.cd * g < 1) continue;
    for (const k of [-1, 0, 1]) L.push({ p: [u.p[0] + u.back[1] * u.row * k, u.p[1], u.p[2] - u.back[0] * u.row * k], c: [1, lerp(0.05, 0.93, q.w), lerp(0.03, 0.80, q.w)], cd: q.cd * g / 3, r: u.sys === 'PAPI' ? 0.075 : 0.10 });   // three lamps side by side in a box [inf]
  }
  return L;
}
/** The boxes, flash heads and the beacon as light units */
export function lightUnits(y) {
  const U = []; const v = (hdg) => [Math.sin(hdg * DEG), -Math.cos(hdg * DEG)];
  for (const s of SIGNS.slope) { const h = v(SLOPE_HDG(s.end)); U.push({ kind: 'slope', sys: s.sys, end: s.end, bar: s.bar, aim: s.aim, p: [s.x - h[0] * (s.along / 2 + 0.03), y(s.x, s.z) + (s.sys === 'PAPI' ? s.top - 0.15 : s.top - 0.23), s.z - h[1] * (s.along / 2 + 0.03)], back: [-h[0], -h[1]], row: s.sys === 'PAPI' ? 0.27 : (s.across + 0.05) / 3 }); }
  for (const r of SIGNS.reil) U.push({ kind: 'reil', end: r.end, up: r.up, p: [r.x, y(r.x, r.z) + r.top - 0.12, r.z], back: v(r.hdg) });   // hdg = where the flash goes: to those who come in
  U.push({ kind: 'beacon', p: [LIGHTS.beacon.x, y(LIGHTS.beacon.x, LIGHTS.beacon.z) + LIGHTS.beacon.h, LIGHTS.beacon.z] });
  return U;
}
let SLOPE_HDG = (end) => (/^10/.test(end) ? 119.857 : 299.857);                                // true heading of the landing (js/geo.js; both runways are parallel)

export function buildMarkers(site, airport, { R = null, ctx = null } = {}) {
  const y = site.groundY, inventory = [], quad = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]);
  const stand = standingLamps(y, () => 119.857), units = lightUnits(y), over = site.terrainY || site.groundY;
  if (R) R.addProgram('lamp', LAMP_VS, LAMP_FS);
  // ---------------------------------------------------------------- the switches
  const levels = new LampLevels(); let last = { t: null, n: -1, ctl: null }, moved = 0;
  function tick() {
    const t = R && R.env ? R.env.time || 0 : 0, n = R ? R.frameNo : 0; if (n === last.n && last.ctl) return; const LE = (ctx && ctx.world && ctx.world.lightEnv) || {};
    const night = (LE.sunEl ?? 30) < 0, ctl = R && R.envState ? controllerFromEnv(R.envState) : { inputs: { open: LE.towerOpen !== false }, out: controller({ night, open: LE.towerOpen !== false, papiNight: (LE.nightW ?? 0) > 0.5 }) };
    last = { t: last.now ?? t, now: t, n, ctl }; levels.update(t, ctl.out, LE.tEnv ?? null); field.out = ctl.out; field.inputs = ctl.inputs;
  }
  const field = { out: {}, inputs: {}, level: (s) => { if (s === 'street') { const e = (ctx && ctx.world && ctx.world.lightEnv && ctx.world.lightEnv.sunEl) ?? 30; return clamp((0.5 - e) / 4, 0, 1); } return s === 'now' ? 1 : levels.of(s); }, tick, eye };
  // How a lamp looks follows the sky, not the clock (R-096): what the picture's exposure does between day (0.45) and night (2.4) sets the light that makes a full bright dot, so a lamp gets neither
  // bigger nor smaller when a photocell switches or the exposure opens at dusk
  function eye() {
    const w = ctx && ctx.world, ex = (w && w._env && w._env.exposure) || ((w && w.nightF) > 0.5 ? 2.4 : 0.45), k = clamp(Math.log(ex / 0.45) / Math.log(2.4 / 0.45), 0, 1), sig = (w && w.lightEnv && w.lightEnv.sigma) || 3.3e-5;
    return [sig, Math.pow(10, lerp(-2.6, -3.9, k)), lerp(1.0, 1.9, k) / ex, Math.pow(10, lerp(-3.5, -7.6, k))];
  }
  const U = (extra) => { const C = R.curCam, near = !(R.pass && R.pass.kind === 'far'), right = v3.norm(v3.cross(C.dir, C.up)); return { uCamRight: right, uCamUp: v3.cross(right, C.dir), uCamDir: C.dir, uFovScale: 2 * Math.tan(C.fov / 2) / R.H, uRange: R.curRange || [0, 1e9], uLev: GROUPS.map(field.level), uEye: eye(), uSceneDepth: (near && R.sceneDepth) || R.noDepth, uOcclude: near && R.sceneDepth ? 1 : 0, ...extra }; };
  const items = [];
  if (R) {
    // ---------------------------------------------------------------- lamps that stand still
    const POLES = poleLamps(), WALLS = 400, N = stand.length + 1 + POLES.length + STREET_LAMPS.n + WALLS, F = new Float32Array(N * 16); let o = 0, used = 0;
    const put = (p, grp, a, ca, b, cb, axis, kind, r) => { F.set([p[0], p[1], p[2], grp, a[0], a[1], a[2], ca, b[0], b[1], b[2], cb, axis[0], axis[1], kind, r], o); o += 16; };
    for (const l of stand) put(l.p, l.group, COL[l.a], CD[l.a], COL[l.b], CD[l.b], l.axis, l.a === l.b ? 0 : 1, 0.085);
    const ws = SIGNS.wind.find(w => w.lit); put([ws.x, y(ws.x, ws.z) + ws.top + 0.35, ws.z], 3, COL.W, 40, COL.W, 40, [0, 0], 0, 0.06);          // the lamp over the lighted cone [inf: 40 cd]
    for (const p of POLES) put([p[0], y(p[0], p[2]) + p[1] - 0.1, p[2]], 4, WARM, 700, WARM, 700, [0, 0], 0, 0.12);                                // area lamps on poles: 700 cd to the side [inf]
    const base = o; o += STREET_LAMPS.n * 16; const wall = o, lamps = new Mesh({ pos: quad }); used = o / 16; lamps.setInstances(F.subarray(0, o), used);
    // lamps on buildings: world.lamps [x, y, z, kind, src], filled by js/world/tower.js with the places of W2 (data/buildings/buildings.js)
    const walls = () => { o = wall; for (const l of ctx.world.lamps.slice(0, WALLS)) put(l, 4, WARM, 350, WARM, 350, [0, 0], 0, 0.10); used = o / 16; lamps.setInstances(F.subarray(0, o), used); };   // a wall flood of 3,000 lm seen from the ramp or the air: 350 cd [inf]
    // the town's lamps once its ground is known (its heights are unpacked after the first picture)
    const town = () => { let x = 0, z = 0, q = base; for (let i = 0; i < STREET_LAMPS.n; i++) { x += STREET_LAMPS.d[2 * i]; z += STREET_LAMPS.d[2 * i + 1]; const wide = i >= STREET_LAMPS.narrow, warm = ((x * 7 + z * 13) % 10 + 10) % 10 < 2; F.set([x, over(x, z) + (wide ? 10 : 8), z, 4, 1, warm ? 0.70 : 0.90, warm ? 0.36 : 0.74, wide ? 100 : 55, 0, 0, 0, 0, 0, 0, 3, 0.2], q); q += 16; } lamps.setInstances(F.subarray(0, used * 16), used); };
    town(); let hills = false, nWall = 0;
    const late = () => { const w = ctx && ctx.world; if (!w) return; if (!hills && w.modules && w.modules.terrain) { hills = true; const r = w.modules.terrain.ready; if (r && r.then) r.then(town); } if (w.lamps && w.lamps.length !== nWall) { nWall = w.lamps.length; walls(); } };
    const lampItem = (mesh, extra) => ({ mesh, prog: 'lamp', blend: 'add', bothPasses: true, needsDepth: true, sortKey: () => -1e9, noCull: true, castShadow: false, bbox: null, ...extra });
    items.push(lampItem(lamps, { uniforms: () => { tick(); late(); return U(); } }));
    // ---------------------------------------------------------------- lamps that depend on the eye and the moment
    const B = new Float32Array(16 * 96), live = new Mesh({ pos: quad }); live.setInstances(B.subarray(0, 0), 0);
    items.push(lampItem(live, { uniforms: () => { tick(); if (moved !== last.n) { moved = last.n; const M = movingLamps(units, R.curCam.pos, field.level, last.now, last.t).slice(0, 96); M.forEach((m, i) => B.set([m.p[0], m.p[1], m.p[2], 5, m.c[0], m.c[1], m.c[2], m.cd, 0, 0, 0, 0, 0, 0, 2, m.r], i * 16)); live.setInstances(B.subarray(0, M.length * 16), M.length); gl.bindVertexArray(null); field.shown = M; } return U(); } }));
  }
  // ---------------------------------------------------------------- what stands where
  const cnt = (f) => { const L = stand.filter(f); return { count: L.length, obs: L.filter(l => l.src === 'obs').length, inf: L.filter(l => l.src !== 'obs').length }; };
  for (const r of [0, 1]) for (const w of ['edge', 'end']) inventory.push({ element: `${w === 'edge' ? 'runway edge lights' : 'threshold and end lights'} ${LIGHTS.runways[r]}`, ...cnt(l => l.what === w && l.group === r), src: 'places: laser survey 2019 (obs) or the steps of the rule (inf, ' + LIGHTS.runway_why + '); type MIRL: NASR (obs)' });
  inventory.push({ element: 'taxiway lamps', ...cnt(l => l.what === 'taxi'), src: 'obs / inf as in the data' }, { element: 'blue reflectors on Z east', count: LIGHTS.taxi.filter(t => t[2] === 'M').length, src: 'obs' });
  for (const s of ['VASI 10R', 'VASI 28L', 'PAPI 10L', 'PAPI 28R']) { const L = SIGNS.slope.filter(u => u.sys + ' ' + u.end === s); inventory.push({ element: s, count: L.length, aim: L.map(u => u.aim), src: 'places obs (laser survey), aim inf (Order JO 6850.2C), brightness as in the header' }); }
  inventory.push({ element: 'end lights (REIL) 10R, 28L', count: SIGNS.reil.length, src: 'places obs, aim and style inf' }, { element: 'beacon', count: 1, src: 'place obs (laser survey), use inf' }, { element: 'street lamps of the town', count: STREET_LAMPS.n, src: 'streets obs (OpenStreetMap), lamps inf (every 45 m)' });
  if (ctx) ctx.fieldLights = field;
  return { items, inventory, setWind: setSocks, sprites: () => [], field, windState: {}, vgsi: units.filter(u => u.kind === 'slope'), edgeLights: stand.filter(l => l.what === 'edge') };
}

export const ABOUT = [
  { what: 'Runway, taxiway and approach-slope lights', src: 'mixed', text: 'Half of the runway lights and all slope lights stand where the laser survey of 2019 found them; the others follow the equal steps between them. Colours, angles and brightness follow the FAA rules.' },
  { what: 'When the lights are on', src: 'mixed', text: 'As the FAA tells its towers, and as the airport directory says for the hours without a tower. Nobody raises them over the radio in this app (inf).' },
  { what: 'Street lamps in the town', src: 'inf', text: 'One every 45 m along the mapped streets. Nobody has mapped the real ones.' }];
