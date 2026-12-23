// Terrain, airfield and water for the three.js renderer: TSL ports of js/shaders/ground.js and env.js WATER_FS.
//   - bakes (rendered to textures in tiles of at most 1024 x 1024 texels, a few per frame, as js/world/world.js
//     runBake did "to keep individual draws short": one full-target draw of the 16-sample far-city bake risks the GPU
//     watchdog on phones / Windows TDR, review round 1): BAKE_APT_FS (airfield albedo + coverage, green no-taxi paint),
//     BAKE_AUX_FS (seawall distance, concrete mask), BAKE_CITY_FS / BAKE_CITYFAR_FS (procedural city). The bake
//     materials use NoBlending: three r186 forces alpha = 1 for opaque materials with normal blending
//     (NodeMaterial.js 897-901), which erased the airfield coverage alpha (review round 1: airport grass drawn over the
//     Burlingame shore inside APT_RECT)
//   - per-pixel ground: GROUND_FS incl. groundfuncs runwayAt()/endMarkings()/glyph() — the SDF runway markings with
//     analytic anti-aliasing (FAA AC 150/5340-1M dimensions as documented in ground.js), blast-pad chevrons, rubber,
//     concrete joints; lit by three.js (sun + CSM shadows + PMREM IBL + GTAO + the apron floodlights, js/three/flood.js);
//     at night the city has street-light pools and lamp points (energy-conserving far away)
//   - water: WATER_FS wave-slope normals scaled with the wind, Fresnel via IOR 1.333, foam at the seawall; its sky
//     reflection is the same sky/cloud composition as the visible sky, evaluated along the reflected ray FROM THE WATER
//     POINT (review round 1: the IBL cube built at a fixed point showed clouds that were not in the visible sky)
// Geometry (terrain chunks, water grid) comes unchanged from js/live/world.js buildLiveWorld.
import { THREE, TSL } from './lib.js';
import { POROSITY, ROUGH_FILM, ROUGH_PUDDLE, PUDDLE_ALBEDO } from '../env/atmo/weather_fx.js';
import { shoreField } from '../env/shore_field.js';   // NAIP shoreline distance for the seawall foam (env-13)
import { hash12, hash13, hash22, vnoise, fbm2 } from './tsl/common.js';
import { geometryOf, textureOf } from './convert.js';
import { APT_RECT } from '../world/airfield.js';
import { LANDSIDE } from '../../data/sfo_landside.js';   // OSM airside paths with their NAIP tone (env-11)
import { SFO_APROADS } from '../../data/sfo_aproads.js';   // service roads on the ramp
import { worldToST } from '../geo.js';

// OSM surface=asphalt airside paths (close-out round 3, env-11; static_closeout R3.3.1): js/live/airport.js paves them
// but only `material` 'concrete' goes into the concrete layer, so the bake drew them with the dark 0.13 asphalt while NAIP
// 2024 images them as light as the concrete paths (tools/build_landside.py naip_grey per drawn entry: asphalt median 198,
// p10 177, p90 219; concrete 203 / 184 / 224; runways 173-189). Their albedo = the bake's mean PCC albedo x naip_grey /
// PATH_GREY_CONC (M: NAIP DN taken as proportional to reflectance between paths of the same imagery; I: the PCC albedo
// as the reference), clamped to [0.6, 1.1] x PCC, on the asphalt texture (no slab joints). A path-tone layer at 2 m (r =
// albedo / 0.5, a = coverage) drawn here from data/sfo_landside.js the way airport.js draws the paths (polyline, width w).
const PATH_GREY_CONC = 203, PATH_CONC_ALB = 0.355, PATH_RES = 2.0;
// roads: the map of ground kinds draws the service roads on the ramp (KIND.road): their OSM stretches add no tone here
function pathToneTexture(roads = false) {
  const P = (LANDSIDE.airside_paths || []).filter((r, i) => !(roads && SFO_APROADS.paths.includes(i)) && r.drawn && r.w && r.material === 'asphalt' && r.naip_grey != null);
  if (!P.length || typeof document === 'undefined') return null;
  const W = Math.round(APT_RECT.w / PATH_RES), H = Math.round(APT_RECT.h / PATH_RES);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d');
  cx.clearRect(0, 0, W, H); cx.lineCap = 'round'; cx.lineJoin = 'round';
  const tx = (x, z) => { const [s, t] = worldToST(x, z); return [(s - APT_RECT.s0) / PATH_RES, (APT_RECT.t0 + APT_RECT.h - t) / PATH_RES]; };
  let km = 0;
  for (const r of P) {
    const alb = PATH_CONC_ALB * Math.min(1.1, Math.max(0.6, r.naip_grey / PATH_GREY_CONC)); const v = Math.round(Math.min(1, alb / 0.5) * 255);
    cx.strokeStyle = `rgba(${v},${v},${v},1)`; cx.lineWidth = r.w / PATH_RES; cx.beginPath();
    r.pts.forEach((p, i) => { const q = tx(p[0], p[1]); if (i) cx.lineTo(q[0], q[1]); else cx.moveTo(q[0], q[1]); if (i) km += Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) / 1000; });
    cx.stroke();
  }
  // tone times coverage, so that tone = r / a holds between the texels too (the canvas hands out the plain tone beside empty texels: whitish seams along the paths)
  const im = cx.getImageData(0, 0, W, H), D = im.data, px = new Uint8Array(W * H * 4); for (let i = 0; i < D.length; i += 4) if (D[i + 3]) { px[i] = px[i + 1] = px[i + 2] = Math.round(D[i] * D[i + 3] / 255); px[i + 3] = D[i + 3]; }
  const t = new THREE.DataTexture(px, W, H, THREE.RGBAFormat); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  t.userData.stats = { paths: P.length, km: +km.toFixed(2) };
  return t;
}
// Land cover and relief of the terrain (js/world/terrain.js coverArray; tools/terrain/build_cover.py): one RGBA8 texture array (one
// sampler), nested windows (the first that contains the point). coverAt(xz) -> { w: tree, urban, turf, shrub weights; q: normal x, z (coded), commercial, bare }
const coverCache = new WeakMap();
export function coverTexture(world, aniso = 8) {
  const T = world.terrain; if (coverCache.has(T)) return coverCache.get(T);
  const C = T.coverArray && T.coverArray() || { data: new Uint8Array(2 * 2 * 4 * 6).map((_, i) => i >= 48 && i % 4 < 2 ? 128 : 0), n: 2, layers: 6, windows: [[-1, -1, 1, 1], [-1, -1, 1, 1], [-61440, -61440, 61440, 61440]] };
  const t = new THREE.DataArrayTexture(C.data, C.n, C.n, C.layers); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true;
  t.userData.windows = C.windows; T._cover = null; coverCache.set(T, t); return t;
}
export function coverAt(tex, xz) {
  const W = tex.userData.windows, N = W.length; const { select, vec2, float, step, dFdx, dFdy, int } = TSL;
  const inside = (r) => step(float(r[0]), xz.x).mul(step(xz.x, float(r[2]))).mul(step(float(r[1]), xz.y)).mul(step(xz.y, float(r[3]))).greaterThan(0.5);
  const inW = W.slice(0, N - 1).map(r => inside(r).toVar()); const pick = (f) => { let n = f(W[N - 1], N - 1); for (let i = N - 2; i >= 0; i--) n = select(inW[i], f(W[i], i), n); return n; };
  const org = pick(r => vec2(r[0], r[1])).toVar(), inv = pick(r => vec2(1 / (r[2] - r[0]), 1 / (r[3] - r[1]))).toVar(), layer = pick((r, i) => int(i)).toVar();
  const u = xz.sub(org).mul(inv).toVar(), gx = dFdx(xz).mul(inv).toVar(), gy = dFdy(xz).mul(inv).toVar();
  return { w: TSL.texture(tex, u).depth(layer).grad(gx, gy).toVar(), q: TSL.texture(tex, u).depth(layer.add(int(N))).grad(gx, gy).toVar() };
}
// world normal of the relief layers
export function coverNormal(q) { const { vec3, float, sqrt, max } = TSL; const d = q.xy.mul(255.0 / 127.0).sub(128.0 / 127.0); const n = d.mul(d.abs()); return vec3(n.x, sqrt(max(float(1.0).sub(n.x.mul(n.x)).sub(n.y.mul(n.y)), 0.02)), n.y); }

// Ground albedo images (js/world/terrain_data.js loadLand; tools/terrain/build_land.py), one RGBA8 texture array with nested windows. landAt(xz) ->
// { rgb: albedo, a: 1 inside the outermost window (soft rim), texel: size of a texel there (m) }. The borders between the windows are ragged (noise), so
// the step in resolution does not show as a line.
const landCache = new WeakMap();
export function landTexture(world, aniso = 8) {
  const T = world.terrain; if (landCache.has(T)) return landCache.get(T); const L = T.data && T.data.land;
  if (!L || !L.data) { landCache.set(T, null); return null; }
  const t = new THREE.DataArrayTexture(L.data, L.n, L.n, L.layers); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true;
  t.userData.windows = L.windows; t.userData.n = L.n; L.data = null; t.onUpdate = () => { t.image = { data: null, width: L.n, height: L.n, depth: L.layers }; t.onUpdate = null; }; landCache.set(T, t); return t;   // (the CPU copy goes once it is on the GPU)
}
// chroma + 22 %: the haze between the camera aircraft and the ground took part of it (inferred; the brightness stays)
const vivid = (c) => TSL.max(TSL.mix(TSL.vec3(TSL.dot(c, TSL.vec3(.2126, .7152, .0722))), c, 1.22), 0);
export function landAt(tex, xz, jitter = null) {
  const W = tex.userData.windows, N = W.length, n = tex.userData.n; const { select, vec2, float, dFdx, dFdy, int, min, smoothstep } = TSL;
  const edge = (r) => min(min(xz.x.sub(r[0]), float(r[2]).sub(xz.x)), min(xz.y.sub(r[1]), float(r[3]).sub(xz.y)));
  const inW = W.slice(0, N - 1).map(r => edge(r).greaterThan(jitter ? jitter.mul(0.03 * (r[2] - r[0])).add(2) : 2).toVar()); const pick = (f) => { let v = f(W[N - 1], N - 1); for (let i = N - 2; i >= 0; i--) v = select(inW[i], f(W[i], i), v); return v; };
  const org = pick(r => vec2(r[0], r[1])).toVar(), inv = pick(r => vec2(1 / (r[2] - r[0]), 1 / (r[3] - r[1]))).toVar(), layer = pick((r, i) => int(i)).toVar();
  const u = xz.sub(org).mul(inv).toVar(), c = TSL.texture(tex, u).depth(layer).grad(dFdx(xz).mul(inv), dFdy(xz).mul(inv)).toVar();
  return { rgb: vivid(c.rgb.mul(c.rgb)), a: smoothstep(0, 900, edge(W[N - 1])), texel: pick(r => float((r[2] - r[0]) / n)) };
}
// the same images averaged over at least `m` metres (isotropic): tone of a surface without what stands on it
export function landTone(tex, xz, m) {
  const W = tex.userData.windows, N = W.length, n = tex.userData.n; const { select, vec2, float, int, min, max, smoothstep, log2, length, fwidth } = TSL; const edge = (r) => min(min(xz.x.sub(r[0]), float(r[2]).sub(xz.x)), min(xz.y.sub(r[1]), float(r[3]).sub(xz.y)));
  const inW = W.slice(0, N - 1).map(r => edge(r).greaterThan(m * 2).toVar()); const pick = (f) => { let v = f(W[N - 1], N - 1); for (let i = N - 2; i >= 0; i--) v = select(inW[i], f(W[i], i), v); return v; };
  const org = pick(r => vec2(r[0], r[1])), inv = pick(r => vec2(1 / (r[2] - r[0]), 1 / (r[3] - r[1]))).toVar(), layer = pick((r, i) => int(i)).toVar(); const lv = log2(max(length(fwidth(xz)).mul(.7), float(m)).mul(inv.x).mul(n)).max(0);
  const c = TSL.texture(tex, xz.sub(org).mul(inv)).depth(layer).level(lv).toVar(); return { rgb: vivid(c.rgb.mul(c.rgb)), a: smoothstep(0, 900, edge(W[N - 1])) };
}

// Kinds of airfield ground with sharp borders (data/terrain/surface.webp, tools/markings/build_surface.py): one RGBA8 texel per metre of APT_RECT, r, g =
// the way to the nearest border between two kinds in s and t (3 m range, 0 = further away), b = kind. The way is linear across a border, so a border
// comes out as an exact line at any distance from the camera, and the colour of either side is taken from the airfield bake a good metre off it, where
// the bake is not blended yet. Without the file the ground looks as before (borders 1 to 2 m soft).
const SURF_RANGE = 3, KIND = { imaged: 0, dark: 1, concrete: 2, green: 3, light: 4, road: 5 };
const surfCache = new WeakMap();
export function surfaceTexture(world) {
  const T = world.terrain; if (surfCache.has(T)) return surfCache.get(T); const S = T.data && T.data.surface; let t = null;
  if (S && S.data && S.w === Math.round(APT_RECT.w) && S.h === Math.round(APT_RECT.h)) {
    t = new THREE.DataTexture(S.data, S.w, S.h, THREE.RGBAFormat, THREE.UnsignedByteType); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; S.data = null;
  }
  surfCache.set(T, t); return t;
}
// { v: way to the border, l: its length (0 = none within reach), u: its direction }
function borderAt(tex, st) {
  const { vec2, float, max, length, select } = TSL; const uv = vec2(st.x.sub(APT_RECT.s0).div(APT_RECT.w), float(APT_RECT.t0 + APT_RECT.h).sub(st.y).div(APT_RECT.h));
  const v = TSL.texture(tex, uv).level(0).rg.mul(255).sub(128).mul(SURF_RANGE / 127).toVar(), n = length(v).toVar(); const l = select(n.lessThan(0.012), float(0), n).toVar(); return { v, l, u: v.div(max(n, 1e-4)).toVar() };
}
const kindAt = (tex, st) => { const { ivec2, clamp, floor, vec2, float, round, int } = TSL; const p = clamp(floor(vec2(st.x.sub(APT_RECT.s0), float(APT_RECT.t0 + APT_RECT.h).sub(st.y))), vec2(0, 0), vec2(APT_RECT.w - 1, APT_RECT.h - 1)); return round(TSL.textureLoad(tex, ivec2(p), int(0)).b.mul(255)); };

const { Fn, uniform, uniformArray, vec2, vec3, vec4, float, uv, texture, dot, exp, pow, sqrt, max, min, mix, smoothstep, step, clamp, normalize, length, abs, floor, fract, mod, select, If, fwidth, dFdx, dFdy, positionWorld, cameraPosition, normalWorld, cameraViewMatrix, sin, cos, atan, reflect } = TSL;

const toView = (nW) => normalize(cameraViewMatrix.mul(vec4(nW, 0.0)).xyz);

// ---------------------------------------------------------------- grass (groundfuncs grassCol)
function grassCol(p, fw) {
  const n1 = fbm2(p.mul(0.02), 4), n2 = vnoise(p.mul(0.25)), n3 = vnoise(p.mul(1.7));
  const c = mix(vec3(0.50, 0.42, 0.26), vec3(0.40, 0.33, 0.20), smoothstep(0.3, 0.7, n1)).toVar();
  c.assign(mix(c, vec3(0.26, 0.30, 0.15), smoothstep(0.55, 0.8, fbm2(p.mul(0.006).add(3.0), 3)).mul(0.7)));
  const det = float(1.0).sub(smoothstep(0.2, 1.0, fw));
  c.mulAssign(mix(float(0.5), n2, det).mul(0.3).add(0.85));
  c.mulAssign(mix(float(0.5), n3, float(1.0).sub(smoothstep(0.05, 0.3, fw))).mul(0.16).add(0.92));
  return c.mul(0.85);
}
const segD = (p, a, b) => { const pa = p.sub(a), ba = b.sub(a); const h = clamp(dot(pa, ba).div(dot(ba, ba)), 0.0, 1.0); return length(pa.sub(ba.mul(h))); };
// signed distance to the airport land polygon (16 points, constants), inside positive (BAKE_APT_FS polySDF)
function polySDF(p, poly) {
  const d = float(1e9).toVar(); const inside = float(0).toVar();
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]; const A = vec2(a[0], a[1]), B = vec2(b[0], b[1]);
    d.assign(min(d, segD(p, A, B)));
    const cond = p.y.lessThan(a[1]).notEqual(p.y.lessThan(b[1])).and(p.x.lessThan(float(b[0] - a[0]).mul(p.y.sub(a[1])).div(b[1] - a[1] === 0 ? 1e-9 : b[1] - a[1]).add(a[0])));
    If(cond, () => { inside.assign(float(1.0).sub(inside)); });
  }
  return select(inside.greaterThan(0.5), d, d.negate());
}

// ---------------------------------------------------------------- bakes (world.js bakeGround)
export class GroundBakes {
  constructor(engine, world, sky, Q) {
    this.E = engine; this.W = world; this.sky = sky; this.Q = Q;
    const res = Q.aptRes || 0.8; this.aw = Math.round(APT_RECT.w / res); this.ah = Math.round(APT_RECT.h / res); this.res = res;
    const mk = (w, h, mips = true) => { const rt = new THREE.RenderTarget(w, h, { depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter }); rt.texture.anisotropy = Q.aniso || 8; return rt; };
    this.apt = mk(this.aw, this.ah); this.aux = mk(Math.round(APT_RECT.w / 2), Math.round(APT_RECT.h / 2));
    // the airfield source maps are released by js/live/world.js releaseAirportMap right after the (synchronous) bake
    // call, while this bake runs at the next frame: take the three.js textures (which keep the pixel arrays) now
    const T = world.textures;
    this.src = { apt: textureOf(T.aptTex, { anisotropy: 1 }), paint: T.paintTex ? textureOf(T.paintTex) : null, path: pathToneTexture(!!(world.terrain && world.terrain.data && world.terrain.data.surface)) };
  }
  aptPoly() { const a = this.W.aptPoly; const P = []; for (let i = 0; i < a.length; i += 2) P.push([a[i], a[i + 1]]); return P; }
  aptMaterial() {
    const aptTex = this.src.apt, paintTex = this.src.paint, pathTex = this.src.path;
    const A = [APT_RECT.s0, APT_RECT.t0, APT_RECT.w, APT_RECT.h]; const poly = this.aptPoly(); const fw = float(this.res); const land = landTexture(this.W, this.Q.aniso), Vw = this.W.groundU.uVw, Uw = this.W.groundU.uUw, surf = land && surfaceTexture(this.W);
    const m = bakeMat();
    m.colorNode = Fn(() => {
      const vu = uv(); const st = vec2(float(A[0]).add(vu.x.mul(A[2])), float(A[1]).add(float(1.0).sub(vu.y).mul(A[3]))).toVar();
      const xz = vec2(Vw[0], Vw[1]).mul(st.x).add(vec2(Uw[0], Uw[1]).mul(st.y)).toVar();
      const apt = texture(aptTex, vu).toVar();
      const sdf = polySDF(st, poly);
      // unpaved ground and everything not mapped as airfield pavement: as imaged (NAIP 2024, tools/terrain/build_land.py); without the images dry grass
      // (surf: near a border the image is read 2.2 m off it, where no pavement or paint is mixed in)
      let kind = null, gxz = xz;
      if (surf) {
        const b = borderAt(surf, st), off = (m) => select(b.l.greaterThan(0).and(b.l.lessThan(m)), b.l.sub(m), float(0)); kind = kindAt(surf, st.add(b.u.mul(off(1.0)))).toVar();
        const q = b.u.mul(off(2.2)); gxz = xz.add(vec2(Vw[0], Vw[1]).mul(q.x)).add(vec2(Uw[0], Uw[1]).mul(q.y)).toVar();
      }
      const isK = (k) => abs(kind.sub(k)).lessThan(0.5);
      const g = land ? landAt(land, gxz).rgb.toVar() : grassCol(st, fw);
      const n1 = fbm2(st.mul(0.013), 3).toVar(), n2 = vnoise(st.mul(0.6)).toVar();
      const asph = vec3(0.13, 0.13, 0.135).mul(n1.mul(0.3).add(0.85)).mul(n2.mul(0.14).add(0.93)).toVar();
      const pc = floor(st.div(vec2(37.0, 23.0))); asph.mulAssign(select(hash12(pc.add(3.1)).lessThan(0.12), float(1.2), float(1.0)));
      const conc = vec3(0.38, 0.37, 0.345).mul(n1.mul(0.2).add(0.88)).toVar(); // weathered PCC ~0.3-0.4 (was 0.42: sunlit apron sat within ~25 sRGB levels of white paint)
      const slab = floor(st.div(7.62)); conc.mulAssign(hash12(slab.add(5.3)).mul(0.06).add(0.965));
      conc.mulAssign(fbm2(st.mul(0.004).add(7.0), 4).mul(0.3).add(0.85)); conc.mulAssign(float(1.0).sub(smoothstep(0.55, 0.8, fbm2(st.mul(0.03), 3)).mul(0.12)));
      const jf = abs(fract(st.div(7.62).add(0.5)).sub(0.5)).mul(7.62);
      const joint = float(1.0).sub(smoothstep(0.0, fw.mul(0.6), min(jf.x, jf.y))).mul(0.03).div(fw);
      conc.mulAssign(float(1.0).sub(clamp(joint, 0.0, 1.0).mul(0.25)));
      conc.mulAssign(float(1.0).sub(smoothstep(0.6, 0.9, vnoise(st.mul(0.15))).mul(vnoise(st.mul(1.3))).mul(0.18)));
      if (surf) {
        // aged asphalt of the shoulders: lighter than the lanes, warm grey, blotchy, without slab joints; asphalt paths in their own tone
        // (the shoulders are 203 in the grey of the pictures as well: the same scale, 0.298 / 203)
        const aged = vec3(0.305, 0.298, 0.280).mul(n1.mul(0.22).add(0.87)).mul(n2.mul(0.10).add(0.95)).mul(fbm2(st.mul(0.021).add(3.0), 4).mul(0.26).add(0.87)).toVar();
        if (pathTex) { const pt = texture(pathTex, vu); aged.assign(mix(aged, vec3(1.02, 1.0, 0.94).mul(pt.r.div(max(pt.a, 0.01)).mul(0.5 * 0.298 / PATH_CONC_ALB)).mul(n1.mul(0.3).add(0.85)).mul(n2.mul(0.14).add(0.93)), step(0.5, pt.a))); }
        const green = vec3(0.075, 0.2, 0.105).mul(n1.mul(0.2).add(0.9)).mul(n2.mul(0.1).add(0.95));
        // vehicle service roads on the ramp: 178 in the grey of NAIP 2024 against 204 of the asphalt around them, in linear light 0.443 : 0.602, so 0.219 beside 0.298
        const road = vec3(0.222, 0.219, 0.211).mul(n1.mul(0.14).add(0.92)).mul(n2.mul(0.08).add(0.96)).toVar();
        const pv = select(isK(KIND.concrete), conc, select(isK(KIND.light), aged, select(isK(KIND.road), road, asph))).toVar(); pv.mulAssign(float(1.0).sub(apt.b.mul(vnoise(st.mul(0.3)).mul(0.3).add(0.5))));
        pv.assign(select(isK(KIND.green), mix(aged, green, 0.95), pv));
        return vec4(select(isK(KIND.imaged), g, pv), max(step(0.5, kind), smoothstep(-1.0, 1.0, sdf)));
      }
      if (pathTex) { const pt = texture(pathTex, vu); asph.assign(mix(asph, vec3(pt.r.div(max(pt.a, 0.01)).mul(0.5)).mul(n1.mul(0.3).add(0.85)).mul(n2.mul(0.14).add(0.93)), pt.a.mul(float(1.0).sub(step(0.5, apt.g))))); }   // light aged asphalt as imaged (env-11)
      const pav = mix(asph, conc, apt.g).toVar();
      pav.mulAssign(float(1.0).sub(apt.b.mul(vnoise(st.mul(0.3)).mul(0.3).add(0.5))));
      if (land) If(apt.a.greaterThan(0.4), () => { pav.assign(g); });   // landside roads and car parks as imaged
      else If(apt.a.greaterThan(0.8), () => { pav.assign(mix(pav, vec3(0.17, 0.17, 0.18).mul(n1.mul(0.2).add(0.9)), 0.85)); })
        .ElseIf(apt.a.greaterThan(0.4), () => {
          const lot = vec3(0.19, 0.19, 0.2).mul(n1.mul(0.2).add(0.9)).toVar();
          const g2 = vec2(st.x.div(2.7), st.y.div(5.6)); const cf = fract(g2); const cc = floor(g2);
          const row = step(1.0, mod(cc.y, 3.0));
          lot.assign(mix(lot, vec3(0.75), row.mul(step(0.94, cf.x)).mul(0.7)));
          const occ = step(hash12(cc.add(17.0)), 0.7).mul(row);
          const car = occ.mul(step(0.14, cf.x)).mul(step(cf.x, 0.86)).mul(step(0.1, cf.y)).mul(step(cf.y, 0.9));
          const carCol = select(hash12(cc.add(19.0)).greaterThan(0.85), vec3(0.5, 0.07, 0.05), mix(vec3(0.82), vec3(0.07, 0.08, 0.1), hash12(cc.add(18.0))));
          pav.assign(mix(lot, carCol, car));
        });
      if (paintTex) { const gp = texture(paintTex, vu).r; const green = vec3(0.075, 0.2, 0.105).mul(n1.mul(0.2).add(0.9)).mul(n2.mul(0.1).add(0.95)); pav.assign(mix(pav, green, gp.mul(0.95))); }
      const col = mix(g, pav, apt.r);
      const cover = max(apt.r, smoothstep(-1.0, 1.0, sdf));
      return vec4(col, cover);
    })();
    return m;
  }
  auxMaterial() {
    const aptTex = this.src.apt; const A = [APT_RECT.s0, APT_RECT.t0, APT_RECT.w, APT_RECT.h]; const poly = this.aptPoly(), surf = landTexture(this.W, this.Q.aniso) && surfaceTexture(this.W);
    const m = bakeMat();
    m.colorNode = Fn(() => {
      const vu = uv(); const st = vec2(float(A[0]).add(vu.x.mul(A[2])), float(A[1]).add(float(1.0).sub(vu.y).mul(A[3])));
      const sdf = polySDF(st, poly); const apt = texture(aptTex, vu);
      return vec4(clamp(sdf.negate().div(40.0), 0.0, 1.0), clamp(sdf.div(40.0).mul(0.5).add(0.5), 0.0, 1.0), surf ? select(abs(kindAt(surf, st).sub(KIND.concrete)).lessThan(0.5), float(1.0), select(kindAt(surf, st).greaterThan(KIND.light - 0.5), float(0.45), float(0.0))) : apt.r.mul(apt.g).mul(float(1.0).sub(step(0.3, apt.a))), 1.0);
    })();
    return m;
  }
  // queue the bakes as tiles; step() renders a few tiles per frame. Nothing in them depends on the sun (the procedural city that did is replaced by
  // the ground images and real buildings), so a sun-only rebake has nothing to do
  enqueue({ sunOnly = false } = {}) {
    if (!this.queue) this.queue = [];
    if (!sunOnly) { this.tilesOf(this.apt, () => this.aptMaterial(), 'apt'); this.tilesOf(this.aux, () => this.auxMaterial(), 'aux'); }
  }
  tilesOf(rt, makeMat, kind, T = 1024) {
    const W = rt.width, H = rt.height; const nx = Math.ceil(W / T), ny = Math.ceil(H / T); const job = { makeMat, mat: null, rt };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      this.queue.push({ kind, job, first: i === 0 && j === 0, last: i === nx - 1 && j === ny - 1, u0: i * T / W, u1: Math.min(1, (i + 1) * T / W), v0: j * T / H, v1: Math.min(1, (j + 1) * T / H) });
    }
  }
  get pending() { return this.queue ? this.queue.length : 0; }
  // render up to `budget` tiles; returns true once the queue is empty. Each tile is its own draw and submit.
  step(renderer, budget = 1) {
    const Q = this.queue; if (!Q || !Q.length) return true;
    if (!this.tileMesh) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(8), 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
      this.tileMesh = new THREE.Mesh(g); this.tileMesh.frustumCulled = false; this.tileCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); // as THREE.QuadMesh
    }
    const prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = false;
    for (let n = 0; n < budget && Q.length; n++) {
      const t = Q.shift(); const J = t.job; const rt = J.rt; const tex = rt.texture;
      if (!J.mat) { J.mat = J.makeMat(); tex.generateMipmaps = true; renderer.initRenderTarget(rt); } // allocate with its mip chain
      tex.generateMipmaps = t.last; // mip chain once, after the last tile of the target
      // tile quad in NDC with the full-target uv (THREE.QuadMesh convention: v = 0 at the top, y = 1 - 2v)
      const x0 = t.u0 * 2 - 1, x1 = t.u1 * 2 - 1, yT = 1 - t.v0 * 2, yB = 1 - t.v1 * 2;
      const P = this.tileMesh.geometry.attributes.position, U = this.tileMesh.geometry.attributes.uv;
      P.array.set([x0, yT, 0, x0, yB, 0, x1, yB, 0, x1, yT, 0]); U.array.set([t.u0, t.v0, t.u0, t.v1, t.u1, t.v1, t.u1, t.v0]); P.needsUpdate = U.needsUpdate = true;
      this.tileMesh.material = J.mat; renderer.setRenderTarget(rt); renderer.render(this.tileMesh, this.tileCam);
      if (t.last) { J.mat.dispose(); J.mat = null; tex.generateMipmaps = true; if (t.kind === 'apt') this.aptDone = true; }
    }
    renderer.autoClear = ac; renderer.setRenderTarget(prev);
    // airfield source maps: one-time (released once the airfield and aux bakes are complete)
    if (this.src && this.aptDone && !Q.some(t => t.kind === 'apt' || t.kind === 'aux')) { for (const t of [this.src.apt, this.src.paint, this.src.path]) if (t) t.dispose(); this.src = null; }
    return Q.length === 0;
  }
}
// bake materials: no depth, NoBlending so the alpha written is kept (three forces alpha 1 for opaque NormalBlending)
function bakeMat() { const m = new THREE.NodeMaterial(); m.depthTest = m.depthWrite = false; m.blending = THREE.NoBlending; m.transparent = false; return m; }

// ---------------------------------------------------------------- runway markings (groundfuncs)
// Paint is filtered over the pixel's footprint measured along and across the runway separately. At a grazing view a pixel
// covers metres along the runway and centimetres across it; one isotropic width (the longer of the two) smeared the
// stripe edges sideways and broke the designation numbers up.
//   boxCov: exact coverage of the interval [a, b] by a footprint of width f centred on x
//   pulseCov: the same for stripes of width w repeated every P (x measured from the start of a stripe)
const boxCov = (x, a, b, f) => { const h = f.mul(0.5); return clamp(min(x.add(h), b).sub(max(x.sub(h), a)).div(f), 0.0, 1.0); };
const pulseCov = (x, P, w, f) => { const I = t => { const k = floor(t.div(P)); return k.mul(w).add(min(t.sub(k.mul(P)), w)); }; const h = f.mul(0.5); return clamp(I(x.add(h)).sub(I(x.sub(h))).div(f), 0.0, 1.0); };
const GLYPH_W = 7.2, GLYPH_H = 18.3, GLYPH_N = 8, GLYPH_SD = 64 / 21.9;   // m, m, samples, metres per unit of the distance field (22 atlas px per m)
export function makeGlyph(glyphTex) {
  // SDF glyph atlas (textures.js makeGlyphAtlas: 16 cells, 0.5 = edge, 64 atlas px per unit): GLYPH_N samples along the
  // longer axis of the pixel footprint, each filtered over its share. g = position in the glyph box [m] (x right, y up);
  // long / short = the footprint's axes in that frame [m per pixel]
  return (code, g, long, short) => {
    const uvOf = v => vec2(v.x.div(GLYPH_W * 16), v.y.div(-GLYPH_H)); const gl = uvOf(long).div(GLYPH_N), gs = uvOf(short);
    const w = clamp(max(length(short), length(long).div(GLYPH_N)), 0.02, 2.0); let sum = float(0);
    for (let i = 0; i < GLYPH_N; i++) {
      const p = g.add(long.mul((i + 0.5) / GLYPH_N - 0.5)); const inside = step(0.0, p.x).mul(step(p.x, GLYPH_W)).mul(step(0.0, p.y)).mul(step(p.y, GLYPH_H));
      const d = texture(glyphTex, vec2(code.add(p.x.div(GLYPH_W)).div(16.0), float(1.0).sub(p.y.div(GLYPH_H)))).grad(gs, gl).r.sub(0.5).mul(GLYPH_SD);
      sum = sum.add(clamp(d.div(w).add(0.5), 0.0, 1.0).mul(inside));
    }
    return sum.div(GLYPH_N).mul(step(code, 14.5));
  };
}
// endMarkings(x, y, disp, codes, F, long, short): x = distance from the pavement end inward, y lateral (pilot's right),
// F = pixel footprint [m] along x and across y, long / short = the footprint's axes as (y, x) vectors
function endMarkings(x, y, disp, codes, F, long, short, glyph) {
  const ay = abs(y).toVar(); const m = float(0).toVar(); const xt = x.sub(disp).toVar(); const fx = F.x, fy = F.y;
  // threshold bar at every end (AC 150/5340-1M Chg 1, 2.9.1.2-2.9.1.5; js/shaders/ground.js): 10 ft on the landing side
  // of the (displaced) threshold, between the edge markings - NAIP 2024 shows it at all eight SFO ends
  m.assign(max(m, boxCov(xt, 0.0, 3.05, fx).mul(boxCov(ay, -29.27, 29.27, fy))));
  // displaced threshold: arrowhead row at +-25 / +-75 ft, centreline arrows every 55 m (HANDOFF §4, imagery-measured)
  If(disp.greaterThan(1.0).and(xt.lessThan(0.0)), () => {
    const SL = 2.3 / 12.0; const fe = length(vec2(fy, fx.mul(SL))); const tri = (half, off) => clamp(half.sub(off).div(fe).add(0.5), 0.0, 1.0);
    const xa = xt.negate().sub(5.0); const yy = min(abs(ay.sub(7.62)), abs(ay.sub(22.86)));
    m.assign(max(m, tri(xa.mul(SL), yy).mul(boxCov(xa, 0.0, 12.0, fx))));
    const xr = xt.negate().sub(25.0);
    If(xr.greaterThan(0.0).and(x.greaterThan(20.0)), () => {
      const k = floor(xr.div(55.0)); const xl = xr.sub(k.mul(55.0));
      If(x.sub(float(27.0).sub(xl)).greaterThan(12.0).or(k.lessThan(0.5)), () => {
        const head = tri(xl.mul(SL), ay).mul(boxCov(xl, 0.0, 12.0, fx));
        const shaft = boxCov(ay, -0.45, 0.45, fy).mul(boxCov(xl, 12.0, 27.0, fx));
        m.assign(max(m, max(head, shaft)));
      });
    });
  });
  // threshold stripes (AC 150/5340-1M 2.5.5): 16 x 5.75 ft, double centre gap
  m.assign(max(m, pulseCov(ay.sub(1.75), 3.5, 1.75, fy).mul(boxCov(ay, 0.875, 28.875, fy)).mul(boxCov(xt, 6.1, 51.8, fx))));
  // designation: letter (nearest the threshold), then the digits
  If(xt.greaterThan(56.0).and(xt.lessThan(120.0)).and(ay.lessThan(14.0)), () => {
    const l = floor(codes.div(256.0)), d1 = floor(mod(codes, 256.0).div(16.0)), d2 = mod(codes, 16.0); const single = step(14.5, d2);
    const g0 = glyph(l, vec2(y.add(3.6), xt.sub(64.0)), long, short);
    const g1 = glyph(d1, vec2(mix(y.add(8.8), y.add(3.6), single), xt.sub(94.5)), long, short);
    const g2 = glyph(d2, vec2(y.sub(1.6), xt.sub(94.5)), long, short).mul(float(1.0).sub(single));
    m.assign(max(m, max(g0, max(g1, g2))));
  });
  // aiming point (2.6) and touchdown zone bars
  m.assign(max(m, boxCov(xt, 310.9, 356.6, fx).mul(boxCov(ay, 11.0, 20.1, fy))));
  const tdz = [[152.4, 3], [457.2, 2], [609.6, 2], [762.0, 1], [914.4, 1]]; const bars = pulseCov(ay.sub(10.7), 3.35, 1.83, fy).toVar();
  for (const [x0, nb] of tdz) m.assign(max(m, bars.mul(boxCov(ay, 9.94, 9.94 + nb * 3.35, fy)).mul(boxCov(xt, x0, x0 + 22.9, fx))));
  return m;
}
// runwayAt: returns {m, rub, flag, local}; runway data are constants read from world.groundU (uRw, uRwInfo, uRwEnd)
export function runwayAt(st, G, glyph) {
  const rw = G.uRw, info = G.uRwInfo, ends = G.uRwEnd;
  // pixel footprint in runway axes: Jx / Jy = change of st over one pixel to the right / down; F = its extent along u and v
  const Jx = dFdx(st).toVar(), Jy = dFdy(st).toVar(); const ext = length(vec2(Jx.x, Jy.x)).toVar(), eyt = length(vec2(Jx.y, Jy.y)).toVar();
  const fU = float(1).toVar(), fV = float(1).toVar(), axX = float(0).toVar();
  const found = float(0).toVar(); const flag = float(0).toVar(); const m = float(0).toVar(); const rub = float(0).toVar(); const local = vec2(0).toVar();
  const ex = float(0).toVar(), ey = float(0).toVar(), edisp = float(0).toVar(), ecode = float(0).toVar(), x0v = float(0).toVar(), x1v = float(0).toVar(), dvv = float(0).toVar(), d0v = float(0).toVar(), d1v = float(0).toVar();
  for (let i = 0; i < rw.length / 4; i++) {
    const axis = rw[i * 4], c = rw[i * 4 + 1], a0 = rw[i * 4 + 2], a1 = rw[i * 4 + 3];
    const disp0 = info[i * 4], disp1 = info[i * 4 + 1], code0 = info[i * 4 + 2], code1 = info[i * 4 + 3];
    const eA = ends ? ends[i * 4] : 0, lA = ends ? ends[i * 4 + 1] : 0, eB = ends ? ends[i * 4 + 2] : 0, lB = ends ? ends[i * 4 + 3] : 0;
    const u = axis < 0.5 ? st.x : st.y, v = axis < 0.5 ? st.y : st.x; const fu = max(axis < 0.5 ? ext : eyt, 0.01), fv = max(axis < 0.5 ? eyt : ext, 0.002);
    const dv = v.sub(c); const inW = abs(dv).lessThan(30.48);
    let padCond = null;
    if (eA > 0.5) padCond = u.lessThanEqual(a0).and(u.greaterThan(a0 - lA));
    if (eB > 0.5) { const cB = u.greaterThanEqual(a1).and(u.lessThan(a1 + lB)); padCond = padCond ? padCond.or(cB) : cB; }
    if (padCond) If(found.lessThan(0.5).and(inW).and(padCond), () => {
      found.assign(1.0);
      const atA = u.lessThanEqual(a0); const xb = select(atA, float(a0).sub(u), u.sub(a1)); const typ = select(atA, float(eA), float(eB));
      // chevron apexes on the axis every 100 ft (30.48 m), the first 17.0 m beyond the runway end: NAIP 2024 yellow peaks
      // 10L 17.1, 10R 16.6, 28R 17.3, 28L 17.1 m, pitch 30.4-30.6 m (docs/requests/static_geometry_round2.md,
      // bridges_engine.md §2; AC 150/5340-1M Fig. A-9: 100 ft spacing); identical to js/shaders/ground.js (was 15.0 / 29.7)
      const q = xb.sub(abs(dv)).sub(17.0); const fq = length(vec2(fu, fv));
      const chev = pulseCov(q.add(0.64), 30.48, 1.28, fq).mul(step(-15.24, q));
      const mm = max(chev, boxCov(xb, 0.0, 0.91, fu)).mul(boxCov(abs(dv), -29.9, 29.9, fv));
      m.assign(select(typ.lessThan(1.5), mm, float(0.0))); flag.assign(select(typ.lessThan(1.5), float(2.0), float(3.0))); local.assign(vec2(u, dv));
    });
    If(found.lessThan(0.5).and(inW).and(u.greaterThan(a0)).and(u.lessThan(a1)), () => {
      found.assign(1.0); flag.assign(1.0); fU.assign(fu); fV.assign(fv); axX.assign(axis < 0.5 ? 1 : 0);
      const x0 = u.sub(a0), x1 = float(a1).sub(u); const y0 = axis < 0.5 ? dv.negate() : dv;
      const first = x0.lessThan((a1 - a0) * 0.5);
      ex.assign(select(first, x0, x1)); ey.assign(select(first, y0, y0.negate())); edisp.assign(select(first, float(disp0), float(disp1))); ecode.assign(select(first, float(code0), float(code1)));
      x0v.assign(x0); x1v.assign(x1); dvv.assign(dv); d0v.assign(disp0); d1v.assign(disp1); local.assign(vec2(u, dv));
      // rubber in the touchdown zones (landing ends: the 28s land on the x1 side)
      const xl = i < 2 ? x1.sub(disp1) : x0.sub(disp0);
      rub.assign(smoothstep(80.0, 250.0, xl).mul(float(1.0).sub(smoothstep(700.0, 1300.0, xl))).mul(float(1.0).sub(smoothstep(6.0, 14.0, abs(dv)))).mul(vnoise(vec2(u.mul(0.05), dv.mul(1.3))).mul(0.4).add(0.6)));
    });
  }
  If(flag.greaterThan(0.5).and(flag.lessThan(1.5)), () => {
    // footprint axes as (y, x) of the runway-end frame, up to a common sign, which the symmetric sampling does not see
    // (ex = +-u, ey = -+dv on the x-axis runways and +-dv on the others)
    const toEnd = J => select(axX.greaterThan(0.5), vec2(J.y.negate(), J.x), J); const jx = toEnd(Jx).toVar(), jy = toEnd(Jy).toVar(); const xLong = dot(jx, jx).greaterThan(dot(jy, jy));
    const mk = endMarkings(ex, ey, edisp, ecode, vec2(fU, fV), select(xLong, jx, jy).toVar(), select(xLong, jy, jx).toVar(), glyph).toVar();
    // centreline: 120 ft stripes, 80 ft gaps from 120 m past the threshold (existing renderer values)
    const xc = x0v.sub(120.0).sub(d0v);
    const onC = step(d0v.add(120.0), x0v).mul(step(d1v.add(120.0), x1v));
    mk.assign(max(mk, boxCov(abs(dvv), -0.45, 0.45, fV).mul(pulseCov(xc, 60.96, 36.58, fU)).mul(onC)));
    mk.assign(max(mk, boxCov(abs(dvv), 29.27, 30.18, fV)));
    m.assign(mk);
  });
  return { m, rub, flag, local };
}

// night lighting of the city (street lights). The apron floodlights are NOT here: they are a light
// (js/three/flood.js) that lights the ground, paint, buildings and aircraft alike (review round 1).
// Lamps on a jittered 34 m grid (72 % of the cells), sodium orange or LED white (inferred mix). Per lamp:
//   - the pool of light it throws on the ground: ~15 lux at the centre (0.47 units; 20 lux = 0.62 units,
//     js/three/flood.js E_STAND), Gaussian radius 12 m, over a general street level of ~4 lux (0.12 units);
//   - the lamp itself seen from above: radius 0.8 m, peak radiance 20 units; far away the spot is widened to stay
//     >= ~1.2 px with its peak scaled down so its energy is constant, and it becomes the cell average once the pixel
//     footprint approaches the lamp spacing (review round 1: the old widening grew the average with the footprint^2,
//     which made the far city a pure-white band on the horizon).
// Far-field average: ~0.03-0.04 units of emission (a warm glow, not a white band).
// Review round 2: far away the city read as a continuous orange-brown wash (a sunset-lit desert, not a lit city): the
// lamp spots became their cell average and the ground pools a uniform glow. Now a second, sparse layer of brighter
// light clusters (arterial intersections, lots, shop fronts: a 140 m jittered grid, 45 % of the cells, 2.5 x a street
// lamp) stays point-like out to where the pixel footprint reaches ~40 % of its spacing (several km), with constant
// energy per cluster (radius >= 1 px, peak scaled down); the street-lamp glow far away is 0.6 x its average, so the
// total far emission stays about the same. Sodium share lowered to 40 % (most Peninsula street lights are now LED
// warm white: inferred, not verified per city).
function cityNight(xz, fw, urb, albedo, fwMin = fw) {
  const S = 34.0; const g = xz.div(S); const c = floor(g); const f = fract(g).sub(0.5);
  const h = hash12(c.mul(1.37).add(11.0)); const off = vec2(hash12(c.add(3.1)), hash12(c.add(7.7))).sub(0.5).mul(0.7);
  const d = length(f.sub(off)).mul(S); const on = step(0.28, h);
  const lc = mix(vec3(1.0, 0.6, 0.3), vec3(1.0, 0.86, 0.7), step(0.4 * 0.72 + 0.28, h));
  const farK = smoothstep(6.0, 18.0, fw);
  const poolE = mix(exp(d.mul(d).div(-144.0)).mul(0.47).mul(on), float(0.47 * Math.PI * 144.0 / (34.0 * 34.0) * 0.72 * 0.6), farK).add(float(0.12).mul(float(1.0).sub(farK.mul(0.4))));
  const r0 = 0.8; const r = max(float(r0), fw.mul(1.2)); const peak = float(20.0 * r0 * r0).div(r.mul(r));
  const spot = exp(d.mul(d).negate().div(r.mul(r))).mul(peak).mul(on);
  const lum = mix(spot, float(20.0 * Math.PI * r0 * r0 / (34.0 * 34.0) * 0.72 * 0.6), smoothstep(34.0 * 0.3, 34.0 * 0.8, fw));
  // sparse clusters
  const S2 = 140.0; const g2 = xz.div(S2); const c2 = floor(g2); const f2 = fract(g2).sub(0.5);
  const h2 = hash12(c2.mul(1.91).add(5.0)); const off2 = vec2(hash12(c2.add(1.3)), hash12(c2.add(8.1))).sub(0.5).mul(0.6);
  const d2 = length(f2.sub(off2)).mul(S2); const on2 = step(0.55, h2);
  const e2 = 20.0 * 2.5 * Math.PI * 1.2 * 1.2; const r2 = max(float(1.2), fw.mul(1.0));
  const spot2 = exp(d2.mul(d2).negate().div(r2.mul(r2))).mul(float(e2 / Math.PI).div(r2.mul(r2))).mul(on2);
  const lum2 = mix(spot2, float(e2 * 0.45 / (S2 * S2)), smoothstep(S2 * 0.25, S2 * 0.45, fw));
  const lc2 = mix(vec3(1.0, 0.72, 0.45), vec3(1.0, 0.92, 0.8), step(0.8, h2));
  // environment review look1-7 (night views from the airfield: the shoreline and hills read as a uniform brown band,
  // brighter than the sky, with no discrete lights): far away (pixel footprint >= ~20 m) the uniform pool / street-level
  // glow keeps FAR_UNIFORM of its energy, and the rest goes into a third, sparse layer of bright point clusters
  // (commercial centres, major intersections, lots: a 520 m jittered grid, 60 % of the cells, I) that stays point-like
  // (>= 1 px, energy kept) out to the horizon, so distant land is dark between lights. Total far emission unchanged
  // (cluster energy = the removed share of the far glow, ~0.012 units per m², I; city-light layout not surveyed, NV).
  const FAR_UNIFORM = 0.4, S3 = 520.0, E3 = 0.012 * S3 * S3 / 0.6;
  const farU = mix(float(1.0), float(FAR_UNIFORM), smoothstep(12.0, 40.0, fw));
  const g3 = xz.div(S3); const c3 = floor(g3); const f3 = fract(g3).sub(0.5);
  const h3 = hash12(c3.mul(2.31).add(17.0)); const off3 = vec2(hash12(c3.add(4.7)), hash12(c3.add(9.3))).sub(0.5).mul(0.7);
  const d3 = length(f3.sub(off3)).mul(S3); const on3 = step(0.4, h3);
  // (radius from the ACROSS-view pixel footprint fwMin: with the isotropic footprint the far clusters, seen at grazing
  // angles, were drawn as horizontal streaks many pixels wide; TRAA resolves the sub-pixel depth extent; first render
  // fix1_E3 / fix1_E7, 2026-11-05)
  const r3 = max(float(3.0), fwMin.mul(1.2));
  const lum3 = exp(d3.mul(d3).negate().div(r3.mul(r3))).mul(float(E3 / Math.PI).div(r3.mul(r3))).mul(on3).mul(smoothstep(12.0, 40.0, fw));
  const lc3 = mix(vec3(1.0, 0.7, 0.42), vec3(1.0, 0.93, 0.82), step(0.75, h3));
  return albedo.mul(lc).mul(poolE.mul(1.0 / Math.PI)).mul(farU).add(lc.mul(lum).mul(farU)).add(lc2.mul(lum2)).add(lc3.mul(lum3)).mul(urb);
}

// ---------------------------------------------------------------- ground material (GROUND_FS)
export function groundMaterial(world, bakes, sky, Q, opts = {}) {   // opts.ssr: js/three/ssr.js makeSSR() (wet-pavement object reflections, env-2)
  const G = world.groundU; const T = world.textures;
  const coverTex = coverTexture(world, Q.aniso); const noiseTex = textureOf(T.noise, { anisotropy: Q.aniso }); const glyphTex = textureOf(T.glyphs);
  const AR = G.uAptRect, Vw = G.uVw, Uw = G.uUw; const land = landTexture(world, Q.aniso), surf = land && surfaceTexture(world);
  const aptAlb = bakes.apt.texture, aptAux = bakes.aux.texture;
  const glyph = makeGlyph(glyphTex);
  const night = sky.u.night;
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  // one evaluation shared by the colour, roughness and emissive slots (TSL Fn.once())
  const core = Fn(() => {
    const wp = positionWorld; const dist = length(cameraPosition.sub(wp)).toVar();
    const N = normalize(normalWorld).toVar();
    const st = vec2(dot(wp.xz, vec2(Vw[0], Vw[1])), dot(wp.xz, vec2(Uw[0], Uw[1]))).toVar();
    const fw = length(fwidth(wp.xz)).mul(0.7).add(0.001).toVar();
    const cov = coverAt(coverTex, wp.xz);   // measured land cover (js/world/terrain.js CLASS_W)
    const nzA = texture(noiseTex, wp.xz.mul(1 / 2300)).toVar(), nzB = texture(noiseTex, wp.xz.mul(1 / 170)).toVar();
    const h = wp.y;
    // natural ground: dry grassland, watered turf, chaparral, bare soil / sand, trees (November, linear albedo)
    const albedo = mix(vec3(0.215, 0.168, 0.098), vec3(0.165, 0.128, 0.076), nzA.g).toVar();
    albedo.assign(mix(albedo, vec3(0.075, 0.115, 0.042), cov.w.z));
    albedo.assign(mix(albedo, mix(vec3(0.105, 0.105, 0.055), vec3(0.075, 0.082, 0.042), nzA.b), cov.w.w));
    albedo.assign(mix(albedo, vec3(0.29, 0.25, 0.18), cov.q.w));
    albedo.mulAssign(nzB.r.mul(0.3).add(0.85));
    const treeC = mix(vec3(0.05, 0.066, 0.03), vec3(0.036, 0.05, 0.024), nzB.g).mul(nzA.a.mul(0.3).add(0.85));
    const shore = float(1.0).sub(smoothstep(0.1, 0.7, h)).toVar();
    albedo.assign(mix(albedo, vec3(0.19, 0.17, 0.13), shore));
    const auv = vec2(st.x.sub(AR[0]).div(AR[2]), float(1.0).sub(st.y.sub(AR[1]).div(AR[3]))).toVar();
    const inApt = step(0.0, auv.x).mul(step(auv.x, 1.0)).mul(step(0.0, auv.y)).mul(step(auv.y, 1.0)).toVar();
    const aptA = texture(aptAlb, auv).mul(inApt).toVar();
    if (surf) {
      // borders between the kinds of ground: either side from the bake M metres off the border, the border itself filtered over the pixel's footprint
      // across it. Ground without pavement has a ragged edge (grass and soil reach up to 0.2 m over the shoulder, crumbs lie further in).
      // What is smaller than the footprint of a pixel (seen from a low camera 0.1 m deep 30 m away) is averaged: the crumbs of 1 to 6 cm go over to
      // their mean cover, the ragged edge to a soft one of the same width. (Single crumbs came and went as teeth one pixel high along the border.)
      const M = 1.2; const b = borderAt(surf, st), gx = dFdx(auv).toVar(), gy = dFdy(auv).toVar(), jx = dFdx(st).toVar(), jy = dFdy(st).toVar();
      const e1 = texture(noiseTex, wp.xz.mul(0.31)).r.toVar(), e2 = texture(noiseTex, wp.xz.mul(1.27)).g.toVar(), e3 = texture(noiseTex, wp.xz.mul(4.1)).b.toVar();
      If(inApt.greaterThan(0.5).and(b.l.greaterThan(0.0)).and(b.l.lessThan(M)).and(fw.lessThan(1.6)), () => {
        const own = kindAt(surf, st.add(b.u.mul(b.l.sub(1.0)))).toVar(), oth = kindAt(surf, st.add(b.u.mul(b.l.add(1.0)))).toVar();
        If(abs(own.sub(oth)).greaterThan(0.5), () => {
          const at = (d) => { const q = st.add(b.u.mul(b.l.add(d))); return texture(aptAlb, vec2(q.x.sub(AR[0]).div(AR[2]), float(1.0).sub(q.y.sub(AR[1]).div(AR[3])))).grad(gx, gy); };
          const A = at(-M).toVar(), B = at(M).toVar(); const f = max(length(vec2(dot(jx, b.u), dot(jy, b.u))), 0.004).toVar();
          const o0 = own.lessThan(0.5), t0 = oth.lessThan(0.5); const sg = select(o0, float(1.0), select(t0, float(-1.0), float(0.0))).toVar();
          // (only soil and grass, told by their hue; the image also shows service roads and slabs, whose edge is as straight as the other pavement's)
          const im = select(o0, A.rgb, B.rgb).toVar(), soil = smoothstep(0.1, 0.26, im.r.sub(im.b).div(max(im.r, 0.01))).toVar();
          const foot = max(length(dFdx(wp.xz)), length(dFdy(wp.xz))).toVar(), far1 = smoothstep(0.07, 0.25, foot).toVar(), far2 = smoothstep(0.012, 0.045, foot).toVar();   // cells of 20 cm; of 1 to 6 cm
          const rag = e1.sub(0.5).mul(0.20).mul(float(1.0).sub(far1)).add(e2.sub(0.5).mul(0.13).add(e3.sub(0.5).mul(0.08)).mul(float(1.0).sub(far2))).mul(soil);
          const s = b.l.sub(sg.mul(rag)).toVar(); const c = clamp(s.div(length(vec2(f, soil.mul(abs(sg)).mul(far1.mul(0.11).add(far2.mul(0.05)))))).add(0.5), 0.0, 1.0).toVar();
          aptA.assign(mix(B, A, c));
          // crumbs of soil on the pavement next to it, a dark joint between two pavements
          const nearB = float(1.0).sub(smoothstep(0.0, 0.9, b.l)).toVar();   // the mean of the step over the noise: 0.093 + 0.24 n + 0.153 n^2 (computed from the noise of js/world/textures.js)
          const crumbs = mix(smoothstep(0.62, 0.72, e3.mul(0.55).add(e2.mul(0.45)).add(nearB.mul(0.16))), nearB.mul(0.153).add(0.24).mul(nearB).add(0.093), far2).mul(float(1.0).sub(smoothstep(0.35, 0.95, b.l))).mul(0.55);
          const pavedHere = select(o0, float(1.0).sub(c), c);
          aptA.assign(mix(aptA, vec4(im.mul(0.85), aptA.a), crumbs.mul(soil).mul(abs(sg)).mul(pavedHere)));
          aptA.rgb.mulAssign(float(1.0).sub(clamp(float(0.03).add(f.mul(0.5)).sub(b.l).div(f), 0.0, 1.0).mul(min(1.0, float(0.05).div(f))).mul(0.4).mul(float(1.0).sub(abs(sg)))));
        });
      });
    }
    const aux = texture(aptAux, auv).toVar();
    // urban
    const urb = cov.w.y.mul(float(1.0).sub(shore)).mul(float(1.0).sub(aptA.a)).toVar();
    // the town outside the ground images: roofs, streets and yards as one mean tone with block-size variation
    albedo.assign(mix(albedo, vec3(0.175, 0.166, 0.150).mul(nzB.g.mul(0.5).add(0.75)).mul(nzA.a.mul(0.3).add(0.85)), urb));
    albedo.assign(mix(albedo, treeC, cov.w.x.mul(float(1.0).sub(aptA.a))));
    // inside them: the ground as imaged; where a texel covers several pixels, fine structure of its kind (foliage, grass, pavement) on top
    if (land) {
      const L = landAt(land, wp.xz, nzB.r); const veg = clamp(cov.w.x.add(cov.w.w).add(cov.w.z.mul(0.5)), 0, 1);
      const near = float(1).sub(smoothstep(0.25, 1.0, fw.div(L.texel))); const d1 = texture(noiseTex, wp.xz.mul(0.043)).r, d2 = texture(noiseTex, wp.xz.mul(0.16)).g, d3 = texture(noiseTex, wp.xz.mul(0.61)).b;
      const fine = d1.mul(0.4).add(d2.mul(0.35)).add(d3.mul(0.25)).sub(0.5).mul(mix(float(0.35), float(0.9), veg)).mul(near).add(1);
      albedo.assign(mix(albedo, mix(L.rgb.mul(fine), vec3(0.17, 0.155, 0.125), shore.mul(0.6)), L.a));
    }
    const rough = float(0.95).toVar();
    // airfield
    albedo.assign(mix(albedo, aptA.rgb, aptA.a));
    // rip-rap at the waterline of the airfield; the images already carry its colour, so there only its stones (and only on the bank: car parks north-west lie at 2 m)
    const rip = float(1.0).sub(land ? smoothstep(0.5, 1.4, h) : smoothstep(1.6, 2.7, h)).mul(smoothstep(-3.0, -1.0, h)).mul(aptA.a);
    const rk = texture(noiseTex, st.mul(0.35)).r.mul(0.6).add(texture(noiseTex, st.mul(1.1)).g.mul(0.4));
    albedo.assign(mix(albedo, (land ? albedo : vec3(0.3, 0.28, 0.26)).mul(rk.mul(0.8).add(land ? 0.6 : 0.5)), rip));
    const R = runwayAt(st, G, glyph);
    const paintM = float(0).toVar(); // marking paint on the runways (no puddles on it; wet surfaces below)
    const n1 = texture(noiseTex, R.local.mul(vec2(0.0012, 0.02))).b, n2 = texture(noiseTex, R.local.mul(vec2(0.02, 0.5))).r;
    If(R.flag.greaterThan(1.5).and(inApt.greaterThan(0.5)), () => {
      const asph = vec3(0.105, 0.108, 0.118).mul(n1.mul(0.4).add(0.8)).mul(n2.mul(0.12).add(0.94));
      const yel = vec3(0.62, 0.42, 0.06).mul(n2.mul(0.15).add(0.85));
      albedo.assign(mix(asph, yel, R.m)); rough.assign(mix(0.85, 0.65, R.m)); paintM.assign(R.m);
    }).ElseIf(R.flag.greaterThan(0.5).and(inApt.greaterThan(0.5)), () => {
      const asph = vec3(0.12, 0.12, 0.125).mul(n1.mul(0.4).add(0.8)).mul(n2.mul(0.12).add(0.94)).toVar();
      asph.mulAssign(smoothstep(8.0, 20.0, abs(R.local.y)).mul(0.08).add(0.95));
      asph.mulAssign(float(1.0).sub(R.rub.mul(0.62)));
      const paint = mix(vec3(0.74, 0.74, 0.72).mul(n2.mul(0.12).add(0.88)), asph, R.rub.mul(0.7));
      albedo.assign(mix(asph, paint, R.m)); rough.assign(mix(0.8, 0.6, R.m)); paintM.assign(R.m);
    });
    // joints of the concrete slabs: a seal 2.5 cm wide, 30 % darker (area-correct: filtered over the pixel's own footprint across it, each direction for
    // itself, so that joints running away from the camera do not fade with the long side of the footprint)
    const concMask = aux.b.mul(inApt).toVar();
    const jf = abs(fract(st.div(7.62).add(0.5)).sub(0.5)).mul(7.62).toVar(), jw = max(fwidth(st), vec2(0.005)).toVar();
    const jointAt = (d, w) => float(1.0).sub(smoothstep(0.012, w.add(0.012), d)).mul(min(1.0, float(0.025).div(w))).mul(0.3);
    const jOn = step(0.5, concMask).mul(step(R.flag, 0.5)).mul(float(1.0).sub(smoothstep(500.0, 900.0, dist)));
    albedo.mulAssign(float(1.0).sub(jointAt(jf.x, jw.x).add(jointAt(jf.y, jw.y)).mul(jOn)));
    // structure below the resolution of the images and bakes. Dry grass and soil (told by the hue: blue well under red / green): bent straw, thatch and
    // bare patches from 9 m clumps down to 5 cm, a few green shoots after the first rain; pavement: aggregate and dirt
    const dd = texture(noiseTex, wp.xz.mul(0.9)).a.mul(0.6).add(texture(noiseTex, wp.xz.mul(3.7)).r.mul(0.4));
    const gm = smoothstep(0.20, 0.40, float(1).sub(albedo.b.div(max(max(albedo.r, albedo.g), 0.01)))).mul(step(R.flag, 0.5)).mul(float(1).sub(cov.w.x.mul(float(1).sub(aptA.a)))).mul(smoothstep(0.5, 0.7, albedo.r.div(max(albedo.g, 0.01)))).toVar();   // (red / green: not the green no-taxi paint)
    // near structure only (the patches of tens of metres come from the image): five turned noise layers with periods of 76, 47, 25, 22 and 8 m, features 1 m .. 0.07 m;
    // each fades out by its own pixel footprint (geometric mean across and along the view) before its period can be seen from above
    const fg = sqrt(fw.mul(dist).mul(0.0008)).toVar(), nl = (k, c, d, ch, lo, hi) => texture(noiseTex, vec2(wp.x.mul(c).add(wp.z.mul(d)), wp.z.mul(c).sub(wp.x.mul(d))).mul(k))[ch].sub(0.5).mul(float(1).sub(smoothstep(lo, hi, fg)));
    const g1 = nl(0.0131, 0.8, 0.6, 'b', 0.05, 0.25).toVar(), g2 = nl(0.0407, 0.28, 0.96, 'b', 0.08, 0.4).toVar();
    const gd = g1.mul(0.8).add(g2.mul(0.9)).add(nl(0.0213, 0.7, -0.714, 'g', 0.3, 0.9).mul(0.28)).add(nl(0.0463, 0.6, -0.8, 'a', 0.12, 0.35).mul(0.35)).add(nl(0.119, 0.96, 0.28, 'a', 0.05, 0.14).mul(0.35)).toVar();
    albedo.assign(mix(albedo, mix(albedo.mul(vec3(0.80, 0.77, 0.72)), albedo.mul(vec3(1.10, 1.10, 1.06)), smoothstep(-0.30, 0.26, gd)).mul(gd.mul(0.6).add(1)), gm));
    albedo.assign(mix(albedo, albedo.mul(vec3(0.80, 1.03, 0.70)), gm.mul(smoothstep(0.05, 0.22, g1.add(g2.mul(0.4)))).mul(0.4)));   // green shoots after the first rain (inferred)
    albedo.mulAssign(mix(float(1.0), dd.mul(0.3).add(0.85), float(1.0).sub(smoothstep(100.0, 400.0, dist)).mul(float(1).sub(gm))));
    // wet surfaces (environment step 4; spec §4.7 / §7.6, Lagarde 2013: albedo x lerp(1, lerp(1, 0.2, porosity), wet);
    // js/env/atmo/weather_fx.js wetMaterial is the mirror the A-WET gate checks). sky.u.wetPore darkens every ground
    // surface (porosity 0.5; concrete 0.3), sky.u.wetFilm smooths the paved surfaces (runway asphalt and the concrete
    // mask), puddles (sky.u.puddle) form in a noise mask on paint-free paved surfaces: flat water, roughness 0.03, so
    // the PMREM environment mirrors the sky (no slope data: the mask is I), over the wet diffuse (PUDDLE_ALBEDO 1: review
    // look1-3, puddles were dark stains); lamps are mirrored by renderer3's reflected light sprites (no SSR). Uniforms:
    // js/three/renderer3.js
    If(sky.u.wetPore.greaterThan(0.0).or(sky.u.puddle.greaterThan(0.0)), () => {
      const paved = clamp(max(surf ? smoothstep(0.1, 0.4, concMask) : concMask, step(0.5, R.flag).mul(inApt)), 0.0, 1.0);
      const por = mix(float(POROSITY.asphalt), float(POROSITY.concrete), concMask);
      albedo.mulAssign(float(1.0).add(float(1.0).add(por.mul(0.2 - 1.0)).sub(1.0).mul(sky.u.wetPore)));
      rough.assign(mix(rough, float(ROUGH_FILM), sky.u.wetFilm.mul(paved)));
      const pm = smoothstep(0.58, 0.66, texture(noiseTex, st.mul(0.021)).g.mul(0.65).add(texture(noiseTex, st.mul(0.11)).r.mul(0.35))).mul(paved).mul(float(1.0).sub(paintM));
      const pud = clamp(sky.u.puddle.mul(pm), 0.0, 1.0);
      albedo.mulAssign(mix(float(1.0), float(PUDDLE_ALBEDO), pud)); rough.assign(mix(rough, float(ROUGH_PUDDLE), pud));
    });
    return vec4(albedo, rough);
  }).once();
  // night light (emissive): street lights in the city (the apron floodlights are a light: js/three/flood.js)
  const emis = Fn(() => {
    const c = core(); const wp = positionWorld; const h = wp.y;
    const st = vec2(dot(wp.xz, vec2(Vw[0], Vw[1])), dot(wp.xz, vec2(Uw[0], Uw[1])));
    const fw = length(fwidth(wp.xz)).mul(0.7).add(0.001);
    const cov = coverAt(coverTex, wp.xz);
    const shore = float(1.0).sub(smoothstep(0.1, 0.7, h));
    const auv = vec2(st.x.sub(AR[0]).div(AR[2]), float(1.0).sub(st.y.sub(AR[1]).div(AR[3])));
    const inApt = step(0.0, auv.x).mul(step(auv.x, 1.0)).mul(step(0.0, auv.y)).mul(step(auv.y, 1.0));
    const aptA = texture(aptAlb, auv).a.mul(inApt);
    const urbN = cov.w.y.mul(float(1.0).sub(shore)).mul(float(1.0).sub(aptA));
    const fwMin = min(length(dFdx(wp.xz)), length(dFdy(wp.xz))).add(0.001);
    return cityNight(wp.xz, fw, urbN, c.xyz, fwMin).mul(night);
  }).once();
  // relief: the height field's own normal per pixel (finer than the mesh far away); the airfield plane keeps the mesh normal
  mat.normalNode = toView(Fn(() => {
    const wp = positionWorld; const st = vec2(dot(wp.xz, vec2(Vw[0], Vw[1])), dot(wp.xz, vec2(Uw[0], Uw[1]))); const auv = vec2(st.x.sub(AR[0]).div(AR[2]), float(1.0).sub(st.y.sub(AR[1]).div(AR[3])));
    const inApt = step(0.0, auv.x).mul(step(auv.x, 1.0)).mul(step(0.0, auv.y)).mul(step(auv.y, 1.0));
    return normalize(mix(coverNormal(coverAt(coverTex, wp.xz).q), normalize(normalWorld), texture(aptAlb, auv).a.mul(inApt)));
  })());
  mat.colorNode = vec4(core().xyz, 1.0);
  mat.roughnessNode = core().w;
  // + screen-space reflections of objects in the wet, glossy pavement (js/three/ssr.js; close-out round 3, env-2)
  mat.emissiveNode = opts.ssr ? emis().add(opts.ssr(core().w)) : emis();
  return mat;
}

// ---------------------------------------------------------------- water (WATER_FS)
export function waterMaterial(world, bakes, sky) {
  const T = world.textures; const W = world.waterU; const G = world.groundU;
  const waves = textureOf(T.waves); waves.wrapS = waves.wrapT = THREE.RepeatWrapping; const noiseTex = textureOf(T.noise);
  const aux = bakes.aux.texture; const AR = G.uAptRect, Vw = G.uVw, Uw = G.uUw; const U = sky.u;
  const uWind = uniform(new THREE.Vector2(3, -1)), uAmp = uniform(1.0);
  const mat = new THREE.MeshPhysicalNodeMaterial({ metalness: 0, ior: 1.333 });
  const slope = (p) => texture(waves, p).rg;
  // wind: js/live/app.js sets uWaveAmp = 0.45 + knots / 22 (12 kt -> 1.0) and uWind (m/s, downwind). The slope gain and
  // the roughness follow it (review round 1: 12 kt left a mirror-calm bay). Near roughness 0.03 (calm) .. 0.1 (12 kt);
  // far (unresolved waves, Cox-Munk: slope variance 0.003 + 0.00512 U, U in m/s) 0.2 .. 0.36.
  const windK = clamp(uAmp.sub(0.45).div(0.85), 0.0, 1.5);
  const wcore = Fn(() => {
    const wp = positionWorld;
    const ws = length(uWind); const wd = select(ws.greaterThan(0.01), uWind.div(max(ws, 1e-4)), vec2(1, 0));
    const t = U.time; const p = wp.xz;
    const r1 = (v) => vec2(v.x.mul(0.8).sub(v.y.mul(0.6)), v.x.mul(0.6).add(v.y.mul(0.8)));
    const r2 = (v) => vec2(v.x.mul(0.28).add(v.y.mul(0.96)), v.x.mul(-0.96).add(v.y.mul(0.28)));
    const s = slope(p.div(61.0).sub(wd.mul(t).mul(0.028))).mul(0.9).toVar();
    s.addAssign(slope(r1(p).div(23.0).sub(wd.mul(t).mul(0.052))).mul(0.7));
    s.addAssign(slope(r2(p).div(9.1).sub(r2(wd).mul(t).mul(0.07))).mul(0.5));
    s.addAssign(slope(r1(r2(p)).div(3.7).sub(wd.mul(t).mul(0.11))).mul(0.35));
    const fw = length(fwidth(wp.xz));
    s.mulAssign(uAmp.mul(1.5).div(fw.mul(0.05).add(1.0)));
    return normalize(vec3(s.x.negate(), 1.0, s.y.negate()));
  }).once();
  // foam at the seawall and distance roughening. Distance into the water: the NAIP 2024 shoreline field (js/env/
  // shore_field.js, 2 m, exact Euclidean; close-out round 3, env-13) inside its coverage; elsewhere the aux bake's distance
  // from the 16-vertex AIRPORT_LAND_ST polygon (aux.r x 40 m) as before
  const SF = shoreField();
  const shoreTex = new THREE.DataTexture(SF.data, SF.w, SF.h, THREE.RedFormat, THREE.UnsignedByteType); shoreTex.minFilter = shoreTex.magFilter = THREE.LinearFilter; shoreTex.generateMipmaps = false; shoreTex.flipY = false; shoreTex.needsUpdate = true;
  const SR = SF.rect;
  const wfoam = Fn(() => {
    const wp = positionWorld; const p = wp.xz; const t = U.time;
    const st = vec2(dot(p, vec2(Vw[0], Vw[1])), dot(p, vec2(Uw[0], Uw[1])));
    const auv = vec2(st.x.sub(AR[0]).div(AR[2]), float(1.0).sub(st.y.sub(AR[1]).div(AR[3])));
    const inA = step(0.0, auv.x).mul(step(auv.x, 1.0)).mul(step(0.0, auv.y)).mul(step(auv.y, 1.0));
    const suv = p.sub(vec2(SR[0], SR[1])).div(vec2(SR[2], SR[3]));
    const inS = step(0.0, suv.x).mul(step(suv.x, 1.0)).mul(step(0.0, suv.y)).mul(step(suv.y, 1.0));
    const dA = mix(mix(float(100.0), texture(aux, auv).r.mul(40.0), inA), texture(shoreTex, clamp(suv, 0.0, 1.0)).r.mul(SF.maxM), inS);
    const fn = texture(noiseTex, st.mul(0.02).add(vec2(t.mul(0.004), 0.0))), fn2 = texture(noiseTex, st.mul(0.09).sub(vec2(0.0, t.mul(0.01))));
    return float(1.0).sub(smoothstep(0.0, fn.r.mul(4.0).add(3.0), dA)).mul(smoothstep(0.35, 0.75, fn2.g)).mul(step(dA, 8.0));
  }).once();
  const wrough = Fn(() => {
    const dist = length(cameraPosition.sub(positionWorld));
    const r = mix(windK.mul(0.07).add(0.03), windK.mul(0.16).add(0.2), smoothstep(30.0, 3000.0, dist));
    return mix(r, float(0.9), wfoam().mul(0.6));
  }).once();
  mat.normalNode = toView(wcore());
  // body colour (review round 2): three.js uses envNode for the diffuse irradiance too (x PI), and this envNode returns
  // the sky along the REFLECTED ray (near-horizon haze), so the body colour was lit ~2.2x too bright (milky bay). The
  // body is now emission with the old WATER_FS light: body x (skyUp x 0.9 + sun x max(sunDir.y, 0) x 0.35 x shade)
  // x (1 - F), foam x 0.55 x (skyUp + sun) (js/shaders/env.js WATER_FS); no diffuse albedo, so neither the IBL nor the
  // lights add to it. The specular reflection (envNode below, sun glint) is unchanged.
  mat.colorNode = vec4(0.0, 0.0, 0.0, 1.0);
  mat.emissiveNode = Fn(() => {
    const wp = positionWorld; const N = wcore(); const V = normalize(cameraPosition.sub(wp));
    const F = pow(float(1.0).sub(max(dot(N, V), 0.001)), 5.0).mul(0.98).add(0.02);
    // direct sun through the cloud layers above this point (review look2-3: the former 0.4 floor kept 40 % of the clear
    // beam under a closed OVC005 deck; the diffuse part is skyUp, which cloudAdjust already raised)
    const sh = sky.cloudShadow(wp);
    const sunIn = U.sunColor.mul(max(U.sunDir.y, 0.0));
    const lightIn = U.skyUp.mul(0.9).add(sunIn.mul(0.35).mul(sh));
    const body = vec3(0.045, 0.075, 0.07).mul(lightIn).mul(float(1.0).sub(F));
    return mix(body, U.skyUp.add(sunIn).mul(0.55), wfoam().mul(0.6));
  })();
  mat.roughnessNode = wrough();
  // environment = the visible sky along the reflected ray from this water point (sharp; blurred towards the
  // precomputed sky + average cloud colour as the roughness grows): the specular reflection.
  mat.envNode = Fn(() => {
    const wp = positionWorld; const V = normalize(wp.sub(cameraPosition));
    const Rr = reflect(V, wcore()).toVar(); Rr.y.assign(abs(Rr.y).max(0.003));
    // the low decks (planes) are part of the reflected sky, with the fog slabs on the way (skyAlong withSlabs; review
    // look2-3); the rough-water blur turns to the overcast mean with the cloud cover U.cloud.x = 1 − sunVisibleP, its sun
    // term scaled by the open fraction (was the clear beam x 0.2 and at most 80 % overcast)
    const sharp = sky.skyAlong(wp, Rr, 1);
    const cl = U.sunColor.mul(0.2).mul(float(1.0).sub(U.cloud.x)).add(U.skyUp.mul(0.55)).add(U.skyHorizon.mul(0.15));
    const blur = mix(sky.skyEnvBlur(Rr), cl, U.cloud.x);
    return mix(sharp, blur, smoothstep(0.08, 0.45, wrough()));
  })();
  mat.userData.uWind = uWind; mat.userData.uAmp = uAmp;
  return mat;
}

// build the ground/water scene objects from the world items (prog 'ground' | 'water')
export function buildGroundObjects(world, gMat, wMat) {
  const group = new THREE.Group(); group.name = 'ground';
  for (const it of world.items) {
    if (it.prog === 'ground') { const m = new THREE.Mesh(geometryOf(it.mesh), gMat); m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; group.add(m); }
    else if (it.prog === 'water') { const m = new THREE.Mesh(geometryOf(it.mesh), wMat); m.receiveShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = -1; group.add(m); }
  }
  return group;
}
