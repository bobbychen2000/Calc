// HWD world assembly (fork map 2.4 contract): ground, pavement, paint, buildings, markers, textures.
// Replaces sfo3d/js/live/world.js @ a967f9b buildLiveWorld (fork map 1.3). Kept from sfo3d: one function that registers
// the world programs, builds the static render items (terrain chunks with world bboxes for culling; decal paint as an
// alpha-blended item drawn in both range passes with a polygon offset; buildings as obj items), creates the shared
// textures (clouds, noise) and returns them with the ground uniforms; releaseAirportMap(). Changed: the SFO procedural
// region / Bay water / city bakes / EMAS / masts / signs / Blender asset groups are gone; the terrain is a tensor grid
// over the HWD site (10 m inside the aerodrome, growing outward to 40 km) whose heights come from site.groundY (NASR
// runway profiles, js/world/site.js); the pavement map and the NAIP backdrops (0.6 m HWD mosaic downsampled to 1.2 / 2.4 m,
// and a 24 km 8 / 16 m regional resampling around it) are js/live/airport.js; the paint is js/live/markings.js; the
// buildings js/live/buildings.js; windsock, wind cones, segmented circle, VASI / PAPI units and beacon js/live/lights.js.
// The ground is NAIP by default (docs/phase2_world.md section 3: rendered both ways, the imagery wins away from the
// pavement; the procedural dry grass shows while the textures load and with setGroundMode('procedural')).
//
//   buildHwdWorld(R, airport, { site, quality = 'high', taxigraph = null, naip = true, log }) -> World
//   World = { items, site, towerPos, towerEye, textures, groundU, waterU: null, staticSprites(t), stats, ready (Promise),
//             setWind(fromDeg, speedMs, ext), setGroundMode('naip' | 'procedural'), lightEnv, inventory }
//   quality 'high' | 'low' (phone): pavement map 0.5 / 1.0 m, NAIP 1.2 / 2.4 m, region 8 / 16 m, terrain cells 10 / 12.5 m.
//   staticSprites(t) uses R.curCam (this frame's camera, set by js/live/app.js before scene.frame) for the direction-dependent VASI / PAPI colours, and
//   world.lightEnv, which js/env/render_env.js applyEnvToRenderer sets. Light sprites are blended items: the renderer
//   draws them in the near range only (cam.split), so keep split >= ~4 km where approach lights matter (at 2.5 km they popped on in an approach).
//
// PHASE 4 (docs/phase4_design.md; js/world/site_model.js switches ground, pavement and buildings from 'old' to 'new'): with the new ground the terrain is
// js/world/terrain.js, the water js/world/water.js, the photographs and the pavement those of js/world/tex/pictures.json, all shaded by LAND_FS of js/shaders/ground.js.
// Every other part of the airport is a module with build(ctx) (MODULES below). New members of World:
//   frame(t, { traffic, parking, cam, light })   called before every scene.frame; world.items is then complete for this camera
//   first(name, generator) / later(name, generator) / settled()   work in slices: before the airport is shown, after it, and a promise for both
//   modules {name: what build returned}, lamps []
import { gl, Mesh, texture } from '../gl.js';
import { makeCloudTexture, makeNoiseTexture } from '../world/textures.js';
import { GROUND_VS, GROUND_FS, LAND_FS, LAND_VARIANTS } from '../shaders/ground.js';
import { SITE } from '../world/site_model.js';
import { PAVEMENT } from '../../data/ground/pavement.js';
import { WATER } from '../../data/ground/water.js';
import { DECAL_VS, DECAL_FS } from '../shaders/env.js';
import { OBJ_VS, OBJ_FS } from '../shaders/objects.js';
import '../shaders/common.js';
import { GRID } from '../world/grid.js';
import { RWY_PAIRS, RWY_DATA, FT, rwyAxis, thrDispM } from '../geo.js';
import { paintAirportMap, mapTexture, naipTexture, regionTexture, naipAircraft, pictures, photograph, asphalt, paintPavement } from './airport.js';
import { PAINT_VS, PAINT_FS, buildPaint } from './markings.js';
import { buildBuildings } from './buildings.js';
import { buildMarkers } from './lights.js';
import * as terrainM from '../world/terrain.js';
import * as waterM from '../world/water.js';
import * as towerM from '../world/tower.js';
import * as townM from '../world/town.js';
import * as signsM from '../world/signs.js';
import * as gearM from '../world/field_gear.js';
import * as rampM from '../world/ramp_life.js';
import * as fencesM from '../world/fences.js';

// The modules of phase 4 (docs/phase4_design.md 3.3), each with build(ctx) -> { items, frame, sprites, inventory, stats, solids }.
// ctx = { R, site, airport, data: { taxigraph }, ground: { y, normal, drape }, log, world } (world: for modules that add items after the start).
//   items      array, or a function (camPos) => array that is asked before every frame
//   frame      (t, { traffic, parking, cam, light }) before every frame; reads the traffic, never writes into it
//   sprites    (t, light) => lamps
// An error in one module is written to the console and leaves that part out; it never stops the app.
const MODULES = [['terrain', terrainM], ['water', waterM], ['tower', towerM], ['town', townM], ['signs', signsM], ['field_gear', gearM], ['ramp_life', rampM], ['fences', fencesM]];

export const QUALITY = {
  high: { mapRes: 0.5, naip: '1m2', region: '8m', inner: 10 },
  low: { mapRes: 1.0, naip: '2m4', region: '16m', inner: 12.5 },
};
// terrain extent: 40 km from the ARP (the camera far plane, fork map 2.5 starting point far 40,000 m)
const FAR = 40000;

// tensor-grid coordinates: `step` inside [a, b], then geometric growth x1.1 per cell outward to +-FAR
function axisCoords(a, b, step) {
  const c = []; const n = Math.ceil((b - a) / step); for (let i = 0; i <= n; i++) c.push(a + (b - a) * i / n);
  let x = b, s = step; while (x < FAR) { s *= 1.1; x += s; c.push(Math.min(x, FAR)); }
  x = a; s = step; const lo = []; while (x > -FAR) { s *= 1.1; x -= s; lo.push(Math.max(x, -FAR)); }
  return lo.reverse().concat(c);
}

function buildTerrain(site, inner) {
  const r = site.rect;
  const xs = axisCoords(r.x0, r.x0 + r.w, inner), zs = axisCoords(r.z0, r.z0 + r.h, inner);
  const CH = 24; const chunks = [];
  const nx = xs.length, nz = zs.length;
  const Y = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) Y[j * nx + i] = site.groundY(xs[i], zs[j]);
  const yAt = (i, j) => Y[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];
  for (let j0 = 0; j0 < nz - 1; j0 += CH) for (let i0 = 0; i0 < nx - 1; i0 += CH) {
    const i1 = Math.min(nx - 1, i0 + CH), j1 = Math.min(nz - 1, j0 + CH);
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    const pos = new Float32Array(w * h * 3), nrm = new Float32Array(w * h * 3); const idx = [];
    const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = ((j - j0) * w + (i - i0)) * 3; const y = yAt(i, j);
      pos[k] = xs[i]; pos[k + 1] = y; pos[k + 2] = zs[j];
      // normal from central differences of the grid heights
      const dx = xs[Math.min(nx - 1, i + 1)] - xs[Math.max(0, i - 1)], dz = zs[Math.min(nz - 1, j + 1)] - zs[Math.max(0, j - 1)];
      const gx = (yAt(i + 1, j) - yAt(i - 1, j)) / dx, gz = (yAt(i, j + 1) - yAt(i, j - 1)) / dz; const l = Math.hypot(gx, 1, gz);
      nrm[k] = -gx / l; nrm[k + 1] = 1 / l; nrm[k + 2] = -gz / l;
      bb[0] = Math.min(bb[0], xs[i]); bb[3] = Math.max(bb[3], xs[i]); bb[1] = Math.min(bb[1], y); bb[4] = Math.max(bb[4], y); bb[2] = Math.min(bb[2], zs[j]); bb[5] = Math.max(bb[5], zs[j]);
    }
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; idx.push(a, a + w, a + w + 1, a, a + w + 1, a + 1); }
    bb[1] -= 0.5; bb[4] += 0.5;
    chunks.push({ pos, nrm, idx: new Uint32Array(idx), bbox: bb });
  }
  return { chunks, verts: nx * nz, tris: 2 * (nx - 1) * (nz - 1), nx, nz };
}

// Brightness of the photographs and of the pavement against NAIP 2024 (F-036): the photograph already holds its own sun and colour balance. bal, sat, gain bring the drawn
// ground to the photograph's look when it is lit by the sun of the flight; measured with tools/world/measure_tone.mjs [inf look, set against NAIP]
export const TONE = { bal: [1.24, 1.32, 1.38], sat: 0.92, gain: 0.55 };
// rectangle of the pavement pictures in the HWD grid (js/world/tex/pictures.json asphalt.rect; checked when they load)
const PAVE_RECT = { s0: -924, t0: -664, w: 1937, h: 1047 };
function blankArray() { const t = gl.createTexture(), T = gl.TEXTURE_2D_ARRAY; gl.bindTexture(T, t); gl.texStorage3D(T, 1, gl.R8, 1, 1, 1); return { tex: t }; }
// a queue of generators: up to 8 ms at a time once the airport is shown, longer before
function jobQueue(shown) {
  const Q = [], waits = []; let timer = false;
  const kick = () => { if (!timer && Q.length) { timer = true; setTimeout(run, 0); } };
  const run = () => { timer = false; const end = performance.now() + (shown() ? 8 : 30);
    while (Q.length) { const J = Q[0]; let r; try { r = J.gen.next(J.v); } catch (e) { Q.shift(); console.error('world job ' + J.name + ':', e); J.done(null); continue; } J.v = undefined;
      if (r.done) { Q.shift(); J.done(r.value); } else if (r.value && typeof r.value.then === 'function') { Q.shift(); open++; r.value.then(v => { J.v = v; }, (e) => { J.gen = (function* () { throw e; })(); }).then(() => { open--; Q.push(J); kick(); }); }
      if (performance.now() >= end) break; }
    if (Q.length) kick(); else if (!open) while (waits.length) waits.pop()(); };
  let open = 0;
  return { add(name, gen) { return new Promise(done => { Q.push({ name, gen, done, v: undefined }); kick(); }); }, idle: () => new Promise(r => { if (!Q.length && !open) r(); else waits.push(r); }) };
}

export function buildHwdWorld(R, airport, { site, quality = 'high', taxigraph = null, naip = true, log = () => {} } = {}) {
  const Q = QUALITY[quality] || QUALITY.high;
  let t0 = performance.now(); const T = {};
  const lap = (k) => { const t = performance.now(); T[k] = Math.round(t - t0); t0 = t; };
  const land = SITE.ground === 'new';   // phase 4: the measured ground with its own shader, pictures, hills and water
  if (land) for (const k in LAND_VARIANTS) R.addProgram(k, GROUND_VS, LAND_FS, LAND_VARIANTS[k]); else R.addProgram('ground', GROUND_VS, GROUND_FS);
  R.addProgram('decal', DECAL_VS, DECAL_FS);
  R.addProgram('obj', OBJ_VS, OBJ_FS);
  R.addProgram('objI', OBJ_VS, OBJ_FS, { INSTANCED: 1 });
  R.addProgram('paint', PAINT_VS, PAINT_FS);
  R.addProgram('mark', PAINT_VS, PAINT_FS);   // sfo3d name of the ribbon program (fork map 2.5), same shader
  const clouds = makeCloudTexture(11), noise = makeNoiseTexture();
  lap('textures');
  // ---- pavement map
  const maxTex = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const map = land ? paintPavement(PAVEMENT, PAVE_RECT, (WATER.near.find(w => /golf/.test(w.name || '')) || { polys: [] }).polys, { maxTex }) : paintAirportMap(airport, site, { res: Q.mapRes, maxTex }), mapTex = mapTexture(map);
  lap('map');
  // ---- ground uniforms
  const rw = [], rwi = [];
  for (const [a, b] of RWY_PAIRS) { const A = rwyAxis(a); rw.push(A.origin[0], A.origin[1], A.dir[0], A.dir[1]); rwi.push(RWY_DATA[`${a}/${b}`].widthFt * FT / 2, A.length, thrDispM(a), A.length - thrDispM(b)); }
  const naipBorder = [0.3467, 0.3095, 0.2502];   // js/world/tex/naip2024.json border_linear_rgb (replaced when it loads)
  const placeholder = texture(1, 1, { data: new Uint8Array([150, 140, 120, 255]) });
  const groundU = land ? {
    uMap: mapTex, uMapRect: [map.rect.s0, map.rect.t0, map.rect.w, map.rect.h], uMapSize: [map.w, map.h], uGs: GRID.s, uGt: GRID.t, uRw: rw, uRwI: rwi, uTone: placeholder, uToneOn: 0, uDet: blankArray(), uDetP: [0, 0, 1, 1],
    uIn: placeholder, uInU: [0, 0, -1], uInV: [0, 0, -1], uOut: placeholder, uOutU: [0, 0, -1], uOutV: [0, 0, -1], uReg: placeholder, uRegU: [0, 0, -1], uRegV: [0, 0, -1], uTown: placeholder, uTownS: [0, 1, 0, 1], uTownT: [0, 1, 0, 1], uTownOn: 0, uOn: [0, 0, 0], uBal: TONE.bal, uSat: TONE.sat, uGain: TONE.gain,
  } : {
    uAptMap: mapTex, uMapRect: [map.rect.s0, map.rect.t0, map.rect.w, map.rect.h], uMapSize: [map.w, map.h], uGs: GRID.s, uGt: GRID.t,
    uRw: rw, uRwI: rwi,
    uNaip: placeholder, uNaipU: [0, 0, -1], uNaipV: [0, 0, -1], uNaipMix: 0, uNaipGain: 0.55, uNaipBorder: naipBorder, uNaipBal: [1.24, 1.32, 1.38], uNaipSat: 0.92,
    uReg: placeholder, uRegU: [0, 0, -1], uRegV: [0, 0, -1], uRegBorder: naipBorder, uRegOn: 0,
  };
  const items = [], ctx = { R, site, airport, data: { taxigraph }, ground: { y: site.groundY, normal: site.normal, drape: site.drape }, log, world: null };
  // ---- terrain (phase 4: js/world/terrain.js)
  const TR = land ? { chunks: [], verts: 0, tris: 0, nx: 0, nz: 0 } : buildTerrain(site, Q.inner);
  for (const c of TR.chunks) items.push({ mesh: new Mesh({ pos: c.pos, nrm: c.nrm, idx: c.idx }), prog: 'ground', uniforms: groundU, bbox: c.bbox, castShadow: false });
  lap('ground');
  // ---- paint
  const paint = buildPaint(R, site, airport, ctx); if (paint.item) items.push(paint.item); if (paint.items) items.push(...paint.items);
  lap('paint');
  // ---- buildings
  const B = buildBuildings(site, ctx); items.push(...B.items);
  lap('buildings');
  // ---- markers, beacon
  const MK = buildMarkers(site, airport, { R, ctx }); items.push(...MK.items);
  lap('markers');
  const tw = site.anchors.tower;
  const jobs = jobQueue(() => world.shown), must = [];
  const world = {
    items, site,
    // work in slices after the start: first(name, generator) belongs to world.ready (the airport is shown when it is done), later(name, generator) does not; settled()
    // waits for everything. A generator may yield a promise and gets its value back.
    first: (name, gen) => { const p = jobs.add(name, gen); must.push(p); return p; }, later: (name, gen) => jobs.add(name, gen), settled: async () => { await world.ready; await jobs.idle(); },
    towerPos: tw ? [tw.x, tw.top, tw.z] : [0, 30, 0],
    towerEye: tw ? [tw.x, tw.eyeY, tw.z] : [0, 25, 0],
    textures: { clouds, noise, map: mapTex, naip: null, region: null },
    groundU, waterU: null, map,
    nightF: 0, sunEl: 30,
    // light environment for the static sprites, set by js/env/render_env.js applyEnvToRenderer:
    // {sunEl, nightW (ASOS photocell night weight), towerOpen (0700-2100 local, NASR), sigma (surface extinction 1/m)}
    lightEnv: { sunEl: 30, nightW: 0, towerOpen: true, sigma: 3.3e-5 },
    staticSprites: (t) => { const out = MK.sprites(t, world.lightEnv); for (const m of lit) { const L = m.sprites(t, world.lightEnv); for (let i = 0; i < L.length; i++) out.push(L[i]); } return out; },
    modules: {}, lamps: [],
    // before every frame (js/live/app.js), after the camera is known and before scene.frame
    shown: false,
    frame(t, live = {}) {
      world.shown = true;
      const a = { traffic: null, parking: null, light: world.lightEnv, ...live, cam: live.cam || (R.curCam ? R.curCam.pos : null) };
      for (const m of moving) m.frame(t, a);
      if (seen.length) { const keep = world.items.filter(it => !it.perFrame); for (const m of seen) for (const it of m.items(a.cam)) { it.perFrame = true; keep.push(it); } world.items = keep; }
    },
    setWind: (fromDeg, speedMs, ext) => MK.setWind(fromDeg, speedMs, ext),
    setGroundMode: (m) => { if (land) return; groundU.uNaipMix = m === 'naip' && world.textures.naip ? 1 : 0; world.groundMode = groundU.uNaipMix ? 'naip' : 'procedural'; },
    groundMode: 'procedural',
    inventory: { paint: paint.inventory, buildings: B.list, markers: MK.inventory },
    stats: { ms: T, terrain: { verts: TR.verts, tris: TR.tris, chunks: TR.chunks.length, grid: `${TR.nx} x ${TR.nz}`, inner_m: Q.inner }, map: { w: map.w, h: map.h, res: map.res }, paint: { tris: paint.tris, verts: paint.verts }, buildings: B.stats, quality },
  };
  // ---- the modules of phase 4
  ctx.world = world; const lit = [], moving = [paint, B, MK].filter(m => m.frame), seen = [];
  for (const [name, M] of MODULES) {
    let m; try { m = M.build(ctx) || {}; } catch (e) { console.error('world module ' + name + ':', e); m = { error: String(e && e.message || e) }; }
    world.modules[name] = m; if (typeof m.items === 'function') seen.push(m); else if (m.items) world.items.push(...m.items);
    if (m.frame) moving.push(m); if (m.sprites) lit.push(m); if (m.inventory) world.inventory[name] = m.inventory; if (m.stats) world.stats[name] = m.stats;
    lap(name);
  }
  if (land) {
    // ---- the photographs and the pictures of the pavement (async; plain colours until they are in)
    const U = groundU, on = (k) => { U.uOn = U.uOn.map((v, i) => i === k ? 1 : v); }, load = async (name, k, tex, u, v) => { const P = await photograph(name); U[tex] = P.tex; U[u] = P.U; U[v] = P.V; on(k); world.textures[name] = P.tex; (world.stats.pictures ||= {})[name] = { w: P.meta.width, h: P.meta.height, m: P.meta.pixel_size_m, fit_m: +P.residual_m.toFixed(3) }; world.groundMode = 'naip'; };
    // the picture of the town has its own rule for the place of a pixel (js/world/tex/pictures.json grid; js/shaders/ground.js onTown)
    const town = async () => { const P = await photograph('town'), M = P.meta, rule = (q) => { const r = q.b / q.a, f = (v) => Math.asinh((v - q.c) * r), lo = f(q.lo); return [q.c, r, lo, 1 / (f(q.hi) - lo)]; };
      U.uTown = P.tex; U.uTownS = rule(M.grid.s); U.uTownT = rule(M.grid.t); U.uTownOn = 1; world.textures.town = P.tex; (world.stats.pictures ||= {}).town = { w: M.width, h: M.height, m: M.pixel_size_m }; };
    const pave = async () => { const A = await asphalt(); U.uTone = A.tone; U.uToneOn = 1; U.uDet = A.detail; U.uDetP = A.P; const d = Math.max(...['s0', 't0', 'w', 'h'].map(q => Math.abs(A.rect[q] - PAVE_RECT[q]))); if (d > 0.01) throw new Error('the asphalt pictures were made for another rectangle'); };
    const safe = (p, key) => p.catch(e => { log('picture not loaded: ' + e.message); world.stats[key] = { error: String(e.message || e) }; });
    if (naip) must.push(safe(load('in06', 0, 'uIn', 'uInU', 'uInV'), 'naip'), safe(load('out12', 1, 'uOut', 'uOutU', 'uOutV'), 'naip'), safe(load('region8', 2, 'uReg', 'uRegU', 'uRegV'), 'region'), safe(town(), 'town'), safe(pave(), 'naip'));
    world.ready = Promise.all(must); world.ready.then(() => log('NAIP photographs ' + JSON.stringify(world.stats.pictures) + ' land ' + JSON.stringify((world.stats.terrain && world.stats.terrain.land) || null)));
  } else {
  // ---- NAIP backdrop (async; the ground shows the procedural grass until it is in): the 0.6 m HWD mosaic (downsampled)
  // and the 24 km regional resampling around it
  const pNaip = naip ? naipTexture(Q.naip, { blobs: naipAircraft(airport) }).then(N => {
    groundU.uNaip = N.tex; groundU.uNaipU = N.U; groundU.uNaipV = N.V; groundU.uNaipBorder = N.meta.border_linear_rgb;
    world.textures.naip = N.tex; world.stats.naip = { level: Q.naip, w: N.level.width, h: N.level.height, residual_m: Math.round(N.residual_m * 1000) / 1000, aircraft_inpainted: N.inpainted };
    world.setGroundMode('naip');
    log('NAIP backdrop ' + Q.naip + ' ' + N.level.width + 'x' + N.level.height + ' fit residual ' + N.residual_m.toFixed(4) + ' m');
  }).catch(e => { log('NAIP backdrop not loaded: ' + e.message); world.stats.naip = { error: String(e.message || e) }; }) : Promise.resolve();
  const pReg = naip ? regionTexture(Q.region).then(G => {
    groundU.uReg = G.tex; groundU.uRegU = G.U; groundU.uRegV = G.V; groundU.uRegBorder = G.meta.border_linear_rgb || groundU.uRegBorder; groundU.uRegOn = 1;
    world.textures.region = G.tex; world.stats.region = { level: Q.region, w: G.level.width, h: G.level.height, residual_m: Math.round(G.residual_m * 100) / 100 };
    log('NAIP region ' + Q.region + ' ' + G.level.width + 'x' + G.level.height + ' fit residual ' + G.residual_m.toFixed(2) + ' m');
  }).catch(e => { log('NAIP region not loaded: ' + e.message); world.stats.region = { error: String(e.message || e) }; }) : Promise.resolve();
  world.ready = Promise.all([pNaip, pReg]);
  }
  log('world ' + JSON.stringify(world.stats));
  return world;
}
// the sfo3d contract: after the first bake the airport source map can be released. HWD keeps the map texture (the ground
// shader samples it every frame); only the CPU copy is dropped.
export function releaseAirportMap(world) { if (world.map) world.map.data = null; }
