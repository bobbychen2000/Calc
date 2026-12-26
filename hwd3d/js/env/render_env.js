// Environment -> WebGL2 renderer glue (new for hwd3d, fork map 2.6): the work of sfo3d/js/live/app.js applyEnv() and
// setClouds() @ a967f9b (lines 181-258), moved out of the app shell so that P4 does not re-implement the fog, cloud and
// exposure logic. Kept from sfo3d (verbatim rules): the main cloud deck (lowest BKN/OVC <= 5,000 ft at its METAR base,
// else the lowest reported layer, layers < 100 ft are fog, not cloud), visibility 10SM / P6SM as lower bounds, the fog
// density from the EnvState surface extinction and the fog / sub-cloud top, the de-summed own cloud cover, the cloud
// drift = METAR surface wind, the night factor and the keyed exposure ramp (below), the 3-plane low cloud slab under a
// BKN/OVC deck below 5,000 ft. Changed: the light after sunset and at night (twilight() below, in place of sfo3d's night
// ambient floors); ground y = the HWD field (world.site / geo.js FIELD_ELEV_Y, not SFO's 3 m); no ground re-bake (the HWD ground shader has no sun-dependent bake); no water uniforms (no Bay water
// modelled); the windsock is turned by the METAR wind (world.setWind). Dropped: the SFO aircraft-light environment hook
// (P3 calls js/env/aircraft_lights.js setLightEnv itself) and the SFO airfield lighting.
//
//   applyEnvToRenderer(R, world, E, { quality, force = false }) -> { exposure, nightF, changed }
import { Mesh } from '../gl.js';
import { CLOUD_VS, CLOUD_FS } from '../shaders/env.js';
import { metarSummary } from './wx/metar.js';
import { FIELD_ELEV_Y, FT } from '../geo.js';
import { towerOpenAt } from '../live/lights.js';
import { PICTURE } from './lighting/lamp_glare.js';

const DEG = Math.PI / 180;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const COVER = { FEW: 0.14, SCT: 0.4, BKN: 0.68, OVC: 0.95 };

// Exposure at a low sun (Phase 6; docs/phase6_page.md section 5): what is added to the 0.45 of a clear day. sfo3d's exposure is one constant from noon down to a
// sun 8 deg high and opens by 0.25 between 8 and 2 deg, so early-morning and late scenes came out about half as bright as noon and nearly black at sunset. It now
// opens evenly between a sun 25 and 6 deg high, by 0.33 (0.45 -> 0.78, +0.8 stops), and goes on through sunset (the second term) into the night ramp: +0.6 to
// +0.8 stops against sfo3d's from 12 to 4 deg, never darker as the sun goes down, unchanged above 25 deg. Below 4 deg TWI.dusk (next block) adds to it. A camera or an eye opens up as
// well; how far is a choice of appearance [inf].
export const lowSunBoost = (el) => sstep(25, 6, el) * (0.33 - 0.08 * sstep(2, -2, el)) + 0.45 * sstep(7, 0, el) * sstep(-6, -1, el);

// The light after sunset (docs/phase6_page.md section 5). From a sun 4 deg high down to -9 deg the real light falls more than ten thousand times, from there on a town is lit by its lamps. An eye follows that,
// a camera opens up; this renderer draws its night in units that suit the lamps (exposure 2.4, not 10,000). So the light of the sky, which js/renderer.js setupSky works out for the real height of
// the sun (js/shaders/common.js SKY_PRECOMPUTE_FS), is brought into those units step by step: `gain` = [height of the sun, deg; the picture of the sky; its light on ground, walls and aircraft].
// Both are 1 at 4 deg and nothing here acts above that. The light column is solved from the measured light of the sky so that the ground gets darker evenly (of 255: 42 at 4 deg, 38 at
// -3, 30 at -6, 21 at -9, 17 from -12 on, view along the runways); the picture falls faster than the ground, or the sky would stay as bright at -6 deg as at sunset. All [inf]: appearance.
// glow, zenith: the town's light in the night sky (radiance at the horizon and overhead). lamps: the light of its street, yard and house lamps on everything, which are not drawn one by one; it
// comes in between a sun 1 deg high and -9 deg and stays (sfo3d had less than a third of it as the floor of its night). dusk: how much the exposure opens on top of lowSunBoost, toward the night's 2.4.
export const TWI = {
  gain: [
    [-12, 399, 26800], [-11, 327, 11700], [-10, 260, 3810], [-9, 200, 1640], [-8, 125, 715], [-7, 69.3, 295], [-6, 37.2, 126], [-5.5, 26.3, 83], [-5, 18.9, 54.7], [-4.5, 13.3, 35.8],
    [-4, 9.61, 23.9], [-3.5, 6.88, 16.3], [-3, 5.15, 11.5], [-2.5, 3.9, 8.36], [-2, 3.07, 6.25], [-1.5, 2.45, 4.77], [-1, 1.99, 3.68], [-0.5, 1.7, 3.05], [0, 1.48, 2.57],
    [0.5, 1.32, 2.19], [1, 1.23, 1.93], [1.5, 1.16, 1.73], [2, 1.11, 1.55], [2.5, 1.06, 1.38], [3, 1.04, 1.24], [3.5, 1.02, 1.12], [4, 1, 1]],
  glow: [0.017, 0.0135, 0.0105], zenith: 0.007, lamps: 0.042, dusk: 0.43 };
export function twilight(el) {
  if (el >= 4) return null;
  const T = TWI.gain; let i = 1; while (i < T.length - 1 && el > T[i][0]) i++; const [a, b] = [T[i - 1], T[i]], u = Math.min(1, Math.max(0, (el - a[0]) / (b[0] - a[0])));
  const g = (k) => Math.exp(Math.log(a[k]) + (Math.log(b[k]) - Math.log(a[k])) * u), w = sstep(4, 1.5, el), n = sstep(1, -9, el), L = TWI.lamps * n, d = Math.min(1, (4 - el) / 3);
  // sky, light: [share of the twilight sky, gain, zenith glow, horizon glow] for the picture and for the light; dull: what clouds take off the light (js/renderer.js setupSky)
  return { sky: [w, g(1), TWI.zenith * n, n], light: [w, g(2), 0, 0], glow: TWI.glow, dull: 0.21 * d * (2 - d),
    lamps: { up: [0.90 * L, L, 1.25 * L], hz: [1.05 * L, 0.98 * L, 0.90 * L], ground: [0.16 * L, 0.16 * L, 0.18 * L] } };
}

export function applyEnvToRenderer(R, world, E, { quality = 'high', force = false } = {}) {
  const st = world._env || (world._env = { key: '', cloudItems: [], exposure: 0.45, nightF: 0 });
  const M = E.wx && E.wx.decoded ? metarSummary(E.wx.decoded) : null;
  R.envState = E;
  const sp = { az: E.sun.az, el: E.sun.el }, elN = E.sun.elTrue;
  const key = sp.az.toFixed(1) + ':' + sp.el.toFixed(1) + ':' + (M ? M.raw : '') + ':' + E.atm.sigmaSurface.toPrecision(2);
  if (!force && key === st.key) return { exposure: st.exposure, nightF: st.nightF, changed: false };
  st.key = key;
  const GY = world.site && world.site.groundY ? FIELD_ELEV_Y : FIELD_ELEV_Y;   // fog reference height: the field elevation
  const layers = M ? M.clouds.slice().sort((a, b) => a.ft - b.ft) : [];
  const cl = layers.filter(c => c.ft >= 100 && E.clouds.some(l => l.cover === c.cover && l.baseFt === c.ft));
  const main = cl.find(c => (c.cover === 'BKN' || c.cover === 'OVC') && c.ft <= 5000) || cl[0];
  const wdir = ((M && M.windDir) ?? 290) * DEG, wms = ((M && M.windKt) ?? 8) * 0.5144;
  const windTo = [-Math.sin(wdir), 0, Math.cos(wdir)];
  const lowSlab = !!(main && main.ft < 5000 && (main.cover === 'BKN' || main.cover === 'OVC'));
  const surf = E.atm.slabs.filter(sl => !/^(cloud|obscuration)/.test(sl.kind || ''));
  const fogTop = Math.max(5, (surf.length ? Math.max(...surf.map(sl => sl.y1)) : GY + 914) - GY);
  const ownOf = (c) => { const L = c && E.clouds.find(l => l.cover === c.cover && l.baseFt === c.ft); return L ? L.own : c ? COVER[c.cover] : 0; };
  const baseOf = (c) => { const L = c && E.clouds.find(l => l.cover === c.cover && l.baseFt === c.ft); return L ? L.base : c ? GY + c.ft * FT : 1500; };
  const env = {
    sunDir: E.sun.dir, mie: 21e-6, sunI: 20,
    fog: [E.atm.sigmaSurface * Math.exp(GY / fogTop), 1 / fogTop, 1.0, 1.0],
    cloud: [ownOf(main), main ? baseOf(main) : 1500, lowSlab ? 4200 : 14000, 0.5],
    cloudWind: [windTo[0] * wms, windTo[2] * wms], cloudTex: world.textures.clouds, noiseTex: world.textures.noise, refPos: [0, GY + 45, 0],
    slab: lowSlab, wind: [windTo[0] * wms, windTo[2] * wms], twilight: twilight(elN),
    // how much of the sky all layers but the high thin ones cover together, and does it rain: js/renderer.js CLOUD_SUN (a sky hidden in fog, VV, is closed)
    cover: Math.max(E.clouds.reduce((m, c) => (c.baseFt < 20000 ? Math.max(m, c.total ?? c.own ?? 0) : m), 0), ((E.wx.decoded && E.wx.decoded.sky) || []).some(q => q.cover === 'VV') ? 1 : 0), rain: !!E.precip,
  };
  R.setupSky(env);
  const nightF = sstep(6, -4, elN);
  const dark = sstep(2, -10, elN);
  const exposure = (0.45 + 0.25 * (env.cloud[0] > 0.6 ? 1 : 0) * (1 - dark)) * (1 - dark) + 2.4 * dark + lowSunBoost(elN) * (1 - dark) + TWI.dusk * sstep(4, -1, elN) * sstep(-9.5, -3.5, elN);
  R.extraCommon = Object.assign(R.extraCommon || {}, { uNight: nightF });
  setClouds(R, world, st, lowSlab ? { H: env.cloud[1], cov: env.cloud[0] } : null);
  if (world.setWind) world.setWind(E.wind && E.wind.fromTrue != null ? E.wind.fromTrue : null, E.wind ? E.wind.speed : 0, E.wind ? E.wind.sockExt : null);
  world.nightF = nightF; world.sunEl = elN;
  world.lightEnv = { sunEl: elN, nightW: E.photocell ? E.photocell.asosNightW : (elN < 0 ? 1 : 0), towerOpen: towerOpenAt(E.tEnv), sigma: E.atm.sigmaSurface, tEnv: E.tEnv };
  st.exposure = PICTURE.exposure = exposure; st.nightF = nightF;
  return { exposure, nightF, changed: true, metar: M };
}

// A layer of the deck seen from above fades to a thin veil while the camera rises from `from` to `to` metres over it, so that the airport under it is seen from the overview (R-037). The rule and its
// numbers are Hongqiao's (sha3d/js/live/app.js DECK) [inf].
export const VEIL = { op: 0.012, from: -10, to: 30 };
function setClouds(R, world, st, slab) {
  world.items = world.items.filter(it => !st.cloudItems.includes(it)); st.cloudItems = [];
  if (!slab) return;
  if (!R.progs.cloud) R.addProgram('cloud', CLOUD_VS, CLOUD_FS);
  if (!setClouds.plane) {
    const N = 64, pos = [], idx = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, v = j / N * 2 - 1; const f = (x) => Math.sign(x) * Math.pow(Math.abs(x), 2.2); pos.push(f(u), 0, f(v)); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
    setClouds.plane = new Mesh({ pos: new Float32Array(pos), idx: new Uint32Array(idx) });
  }
  for (let k = 0; k < 3; k++) {
    const L = { H: slab.H + k * 32, cov: slab.cov, k: k / 2, off: 0, op: 0.55 };
    const it = { mesh: setClouds.plane, prog: 'cloud', blend: 'alpha', bothPasses: true, bbox: null, castShadow: false, noCull: true, sortKey: (cp) => Math.abs(cp[1] - L.H),
      uniforms: () => ({ uH: L.H, uExtent: 40000, uLayer: [L.cov, L.k, L.off, L.op + (VEIL.op - L.op) * sstep(VEIL.from, VEIL.to, R.curCam.pos[1] - L.H)], uSunColor: R.light.sunTop, uCamDir: R.curCam.dir, uRange: R.curRange }) };
    st.cloudItems.push(it); world.items.push(it);
  }
}
