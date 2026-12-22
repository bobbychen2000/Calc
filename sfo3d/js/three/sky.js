// Sky, sun, image-based lighting, fog and clouds for the three.js renderer.
//   - clear sky: js/env/atmo/sky_spectral.js on the GPU: 8 wavelength bins, single scattering by air, aerosol and ozone +
//     multiple scattering (Hillaire 2020), with the aerosol of a clear day of the month (js/env/atmo/clear_day.js). (Until
//     December 2026 the RGB single-scattering sky of js/shaders/common.js SKY_PRECOMPUTE_FS, which live.html still uses.)
//   - sun colour from the transmittance and the ambient terms from a CPU evaluation of the same model
//     (js/env/atmo/sky_model.js skyAmbientCPU / modelLight)
//   - sky dome with the sun disk (the decorative cirrus of js/shaders/env.js SKY_FS is gone: clear means clear)
//   - reflection/IBL environment with clouds and a ground below the horizon: env.js ENV_FS, here rendered into a
//     cube by PMREMGenerator.fromScene (GGX-prefiltered IBL instead of box-filtered equirect mips)
// Environment step 3 (2026-11-05, docs/research/environment_impl.md §3; spec docs/research/environment_spec.md §4, §7):
//   - haze: the clear air of the day (air + aerosol, exponential in height, one extinction per colour channel) between the
//     camera and every surface, fading to the sky's horizon colour at the same angle from the Sun
//   - fog: the piecewise-constant σ(y) slabs of EnvState (spec §4.4 / §7.3; js/env/atmo/sky_model.js renderSlabs), their
//     excess over the clear air, with the exact optical depth along each view ray, no see-through cap (the old 0.97 opacity cap and the 0.004 m⁻¹
//     density cap are gone); in-scatter = the blurred sky (clear air) blended to the ambient sky radiance in dense fog;
//     the background (sky) is attenuated by the non-cloud slabs (and by a cloud slab the camera is in)
//   - clouds: up to 6 reported layers (spec §4.5 / §7.4), each a density d = smoothstep(thr ± 0.08, n) of the app's
//     cloud texture at two octaves, thr solved on the CPU so that the area mean of d is the layer's de-summed coverage;
//     layers based below 5,000 ft are drawn as planes (cloudSlabMaterial; base and top), higher layers in the sky
//     shader; the sun (or Moon) light is multiplied by the product of (1 − d) over the layers above the point (each
//     layer casts its own shadow)
//   - Moon disc with its phase from the geometry (sphere normal · Sun direction seen from the Moon), C171 luminance;
//     night-sky floor from EnvState (natural ÷ D + artificial, spec §4.9); no stars (Q12 default: takram stars.bin not
//     shipped, no starfield with verified open terms)
//   - lightning: a glow around the flash direction and a sky-wide brightening for the flash envelope (spec §4.6, I)
//   - pre-exposure (spec §7.2): the sky textures are rendered at sunI × pre (preBake) and sampled × preRel = pre /
//     preBake; every light uniform below is set CPU-side already × pre (js/three/renderer3.js)
import { THREE, TSL } from './lib.js';
import { FIELD_LAYERS, LAMP_H, FLOOD_COLOR } from './flood.js';
import { GROUND_Y } from '../geo.js';
import { skyAmbientCPU, modelLight, cirrusLight, hazeCoeffs, slabAir, slabExcess, MAX_SLABS, MAX_CLOUD_LAYERS, CLOUD_RAMP, CLOUD_DETAIL, MOON_TERM, PATCH_WAVES, PATCH_RAMP, LOBE_RAMP_M, HORIZ_SAMPLES, PATCH_R_M, PATCH_FADE_M, patchThreshold } from '../env/atmo/sky_model.js';
import { SPEC } from '../../data/sky_spectral.js';
import { Re, Ra, HR, HM, OZ_H, OZ_W, MIE_G, MIE_EXT, OP_W, OP_H, MS_W, MS_H, MS_MU0, Y_MIN, VIEW_STEPS, opticalPath, msTable, coeffs } from '../env/atmo/sky_spectral.js';
import { cirrusTexture, CIR_P, CIR_ROT, CIR_OFF, MIX, FINE, RAMP_P, RAMP_W, TAU_MAX, PHASE, G_ICE, SLAB, BEAM_K, VEIL_K, CIR_N } from '../env/atmo/cirrus.js';
import { SCRAP_MAX, MAP_N, KEEP_N, KEEP_W, keepMap, carryOver } from '../env/atmo/scraps.js';
import { ALBEDO, TAB_W, TAB_H, EL0, EL1 } from '../env/atmo/ibl_probe.js';
export { skyAmbientCPU };
const { Fn, uniform, vec2, vec3, vec4, float, uv, texture, texture3D, dot, exp, log, pow, sqrt, max, min, mix, smoothstep, clamp, normalize, length, abs, sin, cos, acos, atan, floor, Loop, If, select, positionWorld, positionWorldDirection, cameraPosition, fract, step } = TSL;
const PI = Math.PI;

// ---------------------------------------------------------------- spectral sky (js/env/atmo/sky_spectral.js)
const HTOP = Ra - Re;
const B4 = (a) => [vec4(a[0], a[1], a[2], a[3]), vec4(a[4], a[5], a[6], a[7])];   // 8 bins = 2 x vec4
const ozone = (h) => max(float(1.0).sub(abs(h.sub(OZ_H)).div(OZ_W)), 0.0);
const muHorizon = (h) => sqrt(max(float(1.0).sub(pow(float(Re).div(h.add(Re)), 2.0)), 0.0)).negate();
// 2-D data texture of half floats, linear filtering, clamped
function halfTex(data, w, h) {
  const a = new Uint16Array(data.length); for (let i = 0; i < data.length; i++) a[i] = THREE.DataUtils.toHalfFloat(Math.min(65000, data[i]));
  const t = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = false; t.needsUpdate = true; return t;
}
const texel = (u, n) => u.mul((n - 1) / n).add(0.5 / n);   // 0..1 -> centre of the first .. last texel
// twilight haze (review look2-2): below the horizon the low air is in the Earth's shadow (shadow height over the observer
// ≈ R δ² / 2: 2.2 km at δ = 1.5°), lit by the sky only: the clear-air in-scatter blends from the blurred sky near the
// view azimuth (sunlit haze) to the ambient term between Sun +0.5° and −1.5° (geometric, refraction ~0.5°; I on M)
export const TWI_EL0 = 0.5, TWI_EL1 = -1.5;
// CIE standard overcast sky (CIE S 011/E:2003 type 1 = Moon & Spencer 1942): L(γ) ∝ (1 + 2 sin γ) / 3; normalised so
// that its cosine-weighted mean over the hemisphere is 1: 3 (1 + 2 sin γ) / 7 (V law, the normalisation M) - the base
// of a closed low deck has the sky-up radiance on average (it IS the sky that lights the ground; review look2-8: the
// base was ~0.45 x that, uniform and brighter towards the horizon than overhead); radiance mottling ±DECK_MOTTLE (I)
const DECK_MOTTLE = 0.12;
// fog-top glow over the floodlit aprons (review look2-6): radiance emerging from the top of the lowest slab = E_flood
// (at the ground under the entry point) x FOG_TOP_K x (1 − e^−τ_slab) / π (multiple scattering + ground bounce through the
// layer, lumped; FOG_TOP_K 0.3 I / NV, reviewer's estimate "20 lx x ~0.3 / π")
const FOG_TOP_K = 0.3;
// background path length cap inside a slab the camera is in, for near-horizontal rays (m; beyond it the sky model's
// own aerial perspective holds, I)
const BG_MAX = 50000.0;
// cirrus: filter taps along the view (anisotropy), vertical extent of a filament (m: seen from the side it is smeared along the
// view by this much / tan(elevation)), and the width (m) over which a shadow is blurred by the Sun's disc (0.53 deg at 11 km)
const CIR_ANISO = 8, CIR_DEPTH = 120, CIR_SHADOW_M = 100;

// old renderer equirect convention (dirToEquirect in common.js): u = atan(d.x, -d.z)/2pi + 0.5, v = acos(d.y)/pi
export const dirToEquirect = (d) => vec2(atan(d.x, d.z.negate()).div(2 * PI).add(0.5), acos(clamp(d.y, -1.0, 1.0)).div(PI));
const equirectToDir = (u) => { const phi = u.x.sub(0.5).mul(2 * PI), th = u.y.mul(PI); return vec3(sin(th).mul(sin(phi)), cos(th), sin(th).mul(cos(phi)).negate()); };

export class Sky {
  constructor(engine, { cloudTex, noiseTex, baseRes = 1024, horizSamples = HORIZ_SAMPLES, maxSlabs = MAX_SLABS, maxLayers = MAX_CLOUD_LAYERS, floodSamples = 6, floodSamplesBg = 8, cirN = CIR_N, volumes = false }) {
    this.E = engine; this.cloudTex = cloudTex; this.noiseTex = noiseTex; this.horizN = horizSamples;
    // flood in-scatter samples per fogged fragment / background pixel (review look2-10: tiered; phone 3 / 4)
    this.floodN = floodSamples; this.floodNbg = floodSamplesBg;
    // shader loop counts (review look1-12: the environment's GPU cost was the same on every tier): the phone tier
    // compiles 4 slabs / 4 cloud layers (the lowest ones: setSlabs / setLayers keep them), the others 6
    this.nS = Math.min(MAX_SLABS, maxSlabs); this.nL = Math.min(MAX_CLOUD_LAYERS, maxLayers);
    const V3 = () => uniform(new THREE.Vector3()), V4 = () => uniform(new THREE.Vector4());
    this.u = {
      sunDir: uniform(new THREE.Vector3(0, 1, 0)), sunColor: uniform(new THREE.Color(1, 1, 1)), skyUp: uniform(new THREE.Color(0.3, 0.4, 0.6)),
      skyHorizon: uniform(new THREE.Color(0.5, 0.55, 0.6)), ground: uniform(new THREE.Color(0.1, 0.1, 0.1)),
      fog: uniform(new THREE.Vector4(0.0001, 1 / 700, 1, 0.97)), cloud: uniform(new THREE.Vector4(0.12, 1500, 14000, 0.5)), cloudWind: uniform(new THREE.Vector2(0, 0)),
      time: uniform(0), night: uniform(0), skyFloor: uniform(new THREE.Color(0, 0, 0)), sunI: uniform(20),
      msA: V4(), msB: V4(),                                 // aerosol scattering per wavelength bin (1/km, sea level)
      airR: V3(), airM: V3(),                               // haze: extinction of air / aerosol per colour channel (1/m, sea level)
      iblOn: uniform(0),                                    // terrain table of the environment probe loaded (setHorizon)
      camH: uniform(30), skyClouds: uniform(1), refPos: uniform(new THREE.Vector3(0, 60, 0)),
      // environment step 3
      preRel: uniform(1),                                   // pre / preBake for the sky textures
      lightDir: uniform(new THREE.Vector3(0, 1, 0)),        // direction of the directional light (Sun, or the Moon at night): cloud shadows
      nSlabs: uniform(0), slab: Array.from({ length: MAX_SLABS }, V4), airSigma: uniform(5e-5), // slab: (y0, y1, σ in excess of the clear air, isCloud); clear air σ (1/m at the ground)
      fogCol: uniform(new THREE.Color(0.5, 0.5, 0.5)), fogDense: uniform(0), sunGlow: uniform(1),
      deckK: uniform(0),   // cover of the low (plane) layers: 1 - prod(1 - own) (close-out round 3, env-4: fogInscatter under a deck)
      nLayers: uniform(0), layA: Array.from({ length: MAX_CLOUD_LAYERS }, V4), layB: Array.from({ length: MAX_CLOUD_LAYERS }, V4), layC: Array.from({ length: MAX_CLOUD_LAYERS }, V4),
      // layA: (base y, thr, opacity, period m); layB: (off u, off v, drift x, drift z m/s); layC: (sun transmittance above, sky-shader layer 1/0, thickness m, 0)
      // cirrus (js/env/atmo/cirrus.js): cirA = (threshold, gain, wind x, z: unit, towards), cirB = (drift x, z m/s, base y, on), the beam and the
      // diffuse light at that height, both x pre; cirTop = share of the seen sky that lies above it; pxAng = angle of a pixel (rad)
      cirA: uniform(new THREE.Vector4(99, 0, 1, 0)), cirB: uniform(new THREE.Vector4(0, 0, 6099, 0)), cirC: uniform(new THREE.Vector2(1, 1)), cirSun: uniform(new THREE.Color(0, 0, 0)), cirAmb: uniform(new THREE.Color(0, 0, 0)), cirTop: uniform(new THREE.Color(0, 0, 0)), pxAng: uniform(0.0006),
      // low broken cloud drawn as volumes (js/three/scraps.js), per layer: scrA = (mean height y, tile m, on, keep-out rule on), scrB = (drift x, z m/s, displacement carried over from an earlier wind x, z m)
      scrA: Array.from({ length: SCRAP_MAX }, V4), scrB: Array.from({ length: SCRAP_MAX }, V4),
      moonDir: V3(), moonRight: V3(), moonUp: V3(), moonSun: V3(), moonRad: uniform(0.0045), moonL: uniform(0),
      flash: uniform(new THREE.Vector4(0, 1, 0, 0)), flashCol: uniform(new THREE.Color(0, 0, 0)),
      wetFilm: uniform(0), wetPore: uniform(0), puddle: uniform(0),
      // horizontal structure of the lowest slab (review truth1-6; js/env/atmo/sky_model.js horizDelta is the mirror):
      // hPatch = (σ_patch − σ0, threshold, on, σ0), lobe[k] = (azimuth rad, σ_k − σ0, r0 m, top y)
      hOn: uniform(0), hPatch: uniform(new THREE.Vector4(0, 2, 0, 0)), nLobes: uniform(0), lobe: Array.from({ length: 4 }, V4),
      // apron floodlight in-scatter in the fog (review look1-1): floodFog = σ of the lowest slab while the floods are on
      // (0 = off), floodI = the floods' intensity (renderer3: on x LAMP_M x pre, as js/three/flood.js FloodLight),
      // floodRect = the field's box (x0, z0, width, depth)
      floodFog: uniform(0), floodI: uniform(0), floodRect: uniform(new THREE.Vector4(0, 0, 1, 1)),
      twi: uniform(0),        // 0 by day .. 1 with the low air in the Earth's shadow (TWI_EL0 .. TWI_EL1, look2-2)
    };
    const W = baseRes, H = baseRes / 2;
    const rtOpts = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping };
    this.base = new THREE.RenderTarget(W, H, rtOpts); this.base.texture.wrapS = THREE.RepeatWrapping;
    this.small = new THREE.RenderTarget(64, 32, rtOpts); this.small.texture.wrapS = THREE.RepeatWrapping;
    this.opTex = halfTex(opticalPath(), OP_W, OP_H); this.msTex = [0, 1].map(() => halfTex(new Float32Array(MS_W * MS_H * 4), MS_W, MS_H)); this._mie = null;
    this.hzTex = halfTex(new Float32Array(TAB_W * TAB_H * 4), TAB_W, TAB_H); this.hzTex.wrapS = THREE.RepeatWrapping;
    { const T = cirrusTexture(11, cirN), a = new Uint16Array(T.data.length); for (let i = 0; i < a.length; i++) a[i] = THREE.DataUtils.toHalfFloat(T.data[i]);
      const t = this.cirTex = new THREE.DataTexture(a, T.N, T.N, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = CIR_ANISO; t.needsUpdate = true; }
    this.volumes = volumes; if (volumes) {
      const u8 = (d, n, f, wrap) => { const t = new THREE.DataTexture(d, n, n, f, THREE.UnsignedByteType); t.wrapS = t.wrapT = wrap; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
      this.scrMap = u8(new Uint8Array(MAP_N * MAP_N * 2), MAP_N, THREE.RGFormat, THREE.RepeatWrapping); this.scrKeep = u8(keepMap(), KEEP_N, THREE.RedFormat, THREE.ClampToEdgeWrapping);
    }
    this.preMat = new THREE.NodeMaterial(); this.preMat.colorNode = this.precomputeNode(); this.preMat.depthTest = false; this.preMat.depthWrite = false;
    this.quad = new THREE.QuadMesh(this.preMat);
    this.baseTex = texture(this.base.texture); this.smallTex = texture(this.small.texture);
    // IBL scene: inside-out sphere whose colour is the ENV_FS composition for its direction
    this.envScene = new THREE.Scene();
    const envMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
    envMat.colorNode = this.envColor(TSL.normalize(TSL.positionLocal)); envMat.fog = false;
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), envMat));
    this.pmrem = null; this.envRT = null;
    this.light = null; this.rawLight = null; this.pre = 1; this.preBake = 1; this.layers = [];
  }
  // ------------------------------------------------------------ cloud layers
  // density of layer k at world xz (0..1, x opacity): n = c(uv) + DETAIL (c(7.3 uv + c0) - 0.5), uv = (xz - drift t)/P + off
  layerDensity(k, xz) {
    const U = this.u; const A = U.layA[k], B = U.layB[k];
    const q = xz.sub(B.zw.mul(U.time)).div(A.w).add(B.xy);
    const n = texture(this.cloudTex, q).r.add(texture(this.cloudTex, q.mul(7.3).add(vec2(0.43, 0.71))).r.sub(0.5).mul(CLOUD_DETAIL));
    return smoothstep(A.y.sub(CLOUD_RAMP), A.y.add(CLOUD_RAMP), n).mul(A.z);
  }
  // raw noise value of layer k (the input of the density threshold; mottles the base of a closed deck)
  layerNoise(k, xz) {
    const U = this.u; const A = U.layA[k], B = U.layB[k];
    const q = xz.sub(B.zw.mul(U.time)).div(A.w).add(B.xy);
    return texture(this.cloudTex, q).r.add(texture(this.cloudTex, q.mul(7.3).add(vec2(0.43, 0.71))).r.sub(0.5).mul(CLOUD_DETAIL));
  }
  // radiance of the BASE of low layer k (a plane layer) at xz, seen at elevation sin γ = sy (≥ 0) from below, and its
  // density: the closed part follows the CIE overcast law at the sky-up mean (header), mottled; the broken part keeps the
  // round-1 shading (sky + ground bounce + the sun through the gaps). Used by the plane material, the water's reflected
  // sky and the IBL (one look for the deck everywhere; look2-3 / look2-8)
  slabBase(k, xz, sy) {
    const U = this.u; const C = U.layC[k];
    const d = this.layerDensity(k, xz).toVar();
    const n = this.layerNoise(k, xz);
    const od = float(1.0).sub(d);
    const gL = dot(U.ground, vec3(0.2126, 0.7152, 0.0722));
    const broken = U.skyUp.mul(0.5).add(vec3(gL).mul(0.3)).add(U.sunColor.mul(C.x).mul(od.mul(od).mul(0.14).add(od.mul(0.035))).mul(0.8)).mul(mix(float(1.0), float(0.82), d));
    const cie = max(sy, 0.0).mul(2.0).add(1.0).mul(3.0 / 7.0);
    const mot = clamp(n.sub(0.5).mul(4.0), -1.0, 1.0).mul(DECK_MOTTLE).add(1.0);
    const closed = U.skyUp.mul(cie).mul(mot);
    const w = smoothstep(0.6, 1.0, d);
    return { col: mix(broken, closed, w), d };
  }
  // ---- cirrus: value n and ln m of the field at world xz (js/env/atmo/cirrus.js cirrusN is the mirror). how = { g: [gx, gz] } filters
  // over a pixel's footprint (two world vectors, m), { lod: metres } over a round one; reads: how many of the three reads
  cirrusField(p, how, reads = 3, fine = null) {
    const U = this.u, A = U.cirA, B = U.cirB; const turn = (v) => vec2(dot(v, A.zw), v.y.mul(A.z).sub(v.x.mul(A.w)));
    const q = turn(p.sub(B.xy.mul(U.time))).toVar(), G = how.g ? how.g.map(g => turn(g).toVar()) : null;
    let n = float(0.0), m = float(0.0);
    for (let k = 0; k < reads; k++) {
      const c = Math.cos(CIR_ROT[k]) / CIR_P[k], s = Math.sin(CIR_ROT[k]) / CIR_P[k]; const uvk = (v) => vec2(v.x.mul(c).add(v.y.mul(s)), v.y.mul(c).sub(v.x.mul(s)));
      let t = texture(this.cirTex, uvk(q).add(vec2(...CIR_OFF[k]))); t = (G ? t.grad(uvk(G[0]), uvk(G[1])) : t.level(max(TSL.log2(float(how.lod).mul(this.cirTex.image.width / CIR_P[k])), 0.0))).toVar();
      const f = k === 2 && fine ? fine : float(1.0);
      n = n.add(dot(t, vec4(...MIX[k])).mul(f)); if (FINE[k].some(v => v)) m = m.add(dot(t, vec4(...FINE[k])).mul(f));
    }
    return { n, m };
  }
  // vertical optical depth of the cirrus at world xz
  cirrusTau(p, how, reads, fine) { const A = this.u.cirA, f = this.cirrusField(p, how, reads, fine); return float(1.0).sub(exp(A.y.mul(pow(log(exp(min(f.n.sub(A.x).div(RAMP_W), 50.0)).add(1.0)).mul(RAMP_W), RAMP_P)).mul(exp(f.m)).div(-TAU_MAX))).mul(TAU_MAX); }
  // where the ray ro + t rd meets the cirrus (a sphere around the Earth's centre: it goes down to the horizon): t and the sine of the angle there
  cirrusHit(ro, rd) { const h = max(this.u.cirB.z.sub(ro.y), 1.0), b = max(rd.y, 0.0).mul(Re), c = h.mul(2 * Re).add(h.mul(h)); const t = c.div(b.add(sqrt(b.mul(b).add(c)))).toVar(); return { h, t, mu: max(rd.y, 0.0).add(t.div(Re)).toVar() }; }
  // the cirrus over the sky colour bg along rd. foot: null = the pixel (backgrounds), else the angle (rad) a reflection is blurred over
  cirrusOver(ro, rd, bg, foot = null) {
    const U = this.u; const pi4 = 1 / (4 * PI);
    const hg = (mu, g) => { const x = float(1 + g * g).sub(mu.mul(2 * g)); return float(1 - g * g).div(x.mul(sqrt(x))); };
    const phase = (mu, s) => hg(mu, PHASE.g1 * s).mul(PHASE.w).add(hg(mu, PHASE.g2 * s).mul(1 - PHASE.w));
    const slab = (A, B) => { const d = B.sub(A).toVar(); const e = select(abs(d).lessThan(1e-4), float(1e-4), d); return B.mul(exp(A.negate()).sub(exp(A.add(e).negate()))).div(e); };   // (no growing exponential: a very long slant path of a low Sun overflowed)
    return Fn(() => {
      const out = vec3(bg).toVar();
      If(U.cirB.w.greaterThan(0.5).and(rd.y.greaterThan(0.0)).and(ro.y.lessThan(U.cirB.z)), () => {
        const H = this.cirrusHit(ro, rd), t = H.t, mu = H.mu; const p = ro.xz.add(rd.xz.mul(t)).toVar();
        const hl = max(length(rd.xz), 1e-4), dir = rd.xz.div(hl).toVar(); let how;
        if (foot == null) { const w = t.mul(U.pxAng).toVar(); how = { g: [dir.mul(w.add(hl.mul(CIR_DEPTH)).div(mu)), vec2(dir.y.negate(), dir.x).mul(w)] }; }
        else how = { lod: t.mul(foot).div(sqrt(mu)) };
        // low above the horizon a line of sight crosses many of the finest filaments one behind the other: they average out; the last
        // degree above the horizontal belongs to the haze
        const tau = this.cirrusTau(p, how, foot == null ? 3 : 2, smoothstep(0.03, 0.42, mu)).mul(smoothstep(0.0, 0.022, rd.y)).toVar();
        If(tau.greaterThan(0.0005), () => {
          const mu0 = max(U.sunDir.y, 0.06), a = tau.div(mu0).toVar(), b = min(tau.div(mu), 40.0).toVar(), cs = dot(rd, U.sunDir).toVar();
          const L1 = phase(cs, 1).mul(slab(a.mul(SLAB.k1), b.mul(SLAB.k1))).mul(pi4 / SLAB.k1);
          const L2 = phase(cs, SLAB.s2).mul(slab(a.mul(SLAB.k2), b.mul(SLAB.k2))).mul(float(1.0).sub(exp(a.mul(-SLAB.q)))).mul(pi4 * SLAB.w2 / SLAB.k2);
          const u3 = float(1.0).sub(exp(tau.mul(-SLAB.q3))).toVar(), L3 = mu0.mul(mu0.add(2 / 3)).div(tau.mul(1 - G_ICE).add(4 / 3)).mul(min(mu, 1.0).mul(SLAB.m3).add(1.0)).mul(u3.mul(u3)).mul(SLAB.c3 / PI);
          const veil = float(1.0).sub(exp(b.mul(-VEIL_K)));
          const L = U.cirSun.mul(L1.add(L2).add(L3)).add(U.cirAmb.add(U.flashCol.mul(U.flash.w).mul(0.4)).mul(veil));
          // through the clear air below it: extinction from the eye to the cloud (its in-scatter is part of bg already)
          const col = (Hs) => exp(max(ro.y, 0.0).div(-Hs)).sub(exp(U.cirB.z.div(-Hs))).mul(Hs).mul(t).div(H.h);
          // and the sky beyond the cloud dimmed by it: the share of the colour seen that comes from above it
          const T = exp(U.airR.mul(col(HR)).add(U.airM.mul(col(HM))).negate()).toVar(); out.assign(out.mul(vec3(1.0).sub(U.cirTop.mul(T).mul(veil))).add(L.mul(T)));
        });
      });
      return out;
    })();
  }
  // transmittance of the directional light through the cirrus over wp: cirC = (area mean, share of the contrast around it: sky_model.js cloudLayers)
  cirrusShadow(wp) {
    const U = this.u, mu = max(U.lightDir.y, 0.05);
    return Fn(() => { const r = float(1.0).toVar();
      If(U.cirB.w.greaterThan(0.5).and(wp.y.lessThan(U.cirB.z)), () => { r.assign(exp(this.cirrusTau(wp.xz.add(U.lightDir.xz.mul(U.cirB.z.sub(wp.y).div(mu))), { lod: CIR_SHADOW_M }, 2).mul(-BEAM_K).div(mu))); r.assign(clamp(mix(U.cirC.x, r, U.cirC.y), 0.0, 1.0)); });
      return r; })();
  }
  // cover (0..1, seen from straight below) of the low broken cloud of slot j at world xz: the column of the same volumes that are drawn
  scrapCover(j, xz, lod = 0) {
    const A = this.u.scrA[j], B = this.u.scrB[j]; const e = A.y.mul(0.5).sub(max(abs(xz.x), abs(xz.y)));
    return texture(this.scrMap, xz.sub(B.xy.mul(this.u.time)).sub(B.zw).div(A.y).add(0.5)).level(lod)[j ? 'g' : 'r'].mul(mix(float(1.0), texture(this.scrKeep, xz.div(KEEP_W).add(0.5)).level(0).r, A.w)).mul(smoothstep(0.0, 1800.0, e));
  }
  // their colour from far away or in a reflection (mean of the marched volumes: lit side to base): mu = cosine to the Sun
  scrapLook(mu, shade) { const U = this.u; const g = 0.6, hg = float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5)).div(4 * PI); return U.sunColor.mul(shade).mul(hg.mul(0.5).add(0.05)).add(U.skyUp.mul(0.42)).add(U.ground.mul(0.18)); }
  // transmittance of the directional light (Sun / Moon / flash) through every layer above wp (product of 1 - d)
  cloudShadow(wp) {
    const U = this.u;
    return Fn(() => {
      const r = this.cirrusShadow(wp).toVar();
      if (this.volumes) for (let j = 0; j < SCRAP_MAX; j++) { const A = U.scrA[j];
        If(A.z.greaterThan(0.5).and(wp.y.lessThan(A.x)), () => { const mu = max(U.lightDir.y, 0.12); const p = wp.xz.add(U.lightDir.xz.mul(A.x.sub(wp.y).div(mu))); r.mulAssign(pow(max(float(1.0).sub(this.scrapCover(j, p)), 0.004), float(0.7).div(mu))); }); }
      for (let k = 0; k < this.nL; k++) {
        If(U.nLayers.greaterThan(k + 0.5).and(wp.y.lessThan(U.layA[k].x)), () => {
          const t = U.layA[k].x.sub(wp.y).div(max(U.lightDir.y, 0.05));
          r.mulAssign(float(1.0).sub(this.layerDensity(k, wp.xz.add(U.lightDir.xz.mul(t)))));
        });
      }
      return r;
    })();
  }
  // ------------------------------------------------------------ clear sky (GPU form of sky_spectral.js skyRadiance; per unit
  // steps in km, quadratic in the ray length; directions below Y_MIN repeat the horizon)
  precomputeNode() {
    const U = this.u; const cR = B4(SPEC.tauR.map(t => t / (HR / 1000))), cO = B4(SPEC.betaO.map(b => b * 1000)), W = [0, 1, 2].map(k => B4(SPEC.rgb[k])); const cS = [U.msA, U.msB];
    return Fn(() => {
      const d0 = equirectToDir(uv()).toVar(); const y = max(d0.y, Y_MIN).toVar();
      const hl = sqrt(float(1.0).sub(y.mul(y)).div(max(float(1.0).sub(d0.y.mul(d0.y)), 1e-9)));
      const mu = d0.x.mul(hl).mul(U.sunDir.x).add(y.mul(U.sunDir.y)).add(d0.z.mul(hl).mul(U.sunDir.z)).toVar();
      const r0 = U.camH.add(Re).toVar(); const len = sqrt(max(r0.mul(r0).mul(y.mul(y).sub(1.0)).add(Ra * Ra), 0.0)).sub(r0.mul(y)).toVar();
      const g = MIE_G; const pR = mu.mul(mu).add(1.0).mul(3 / (16 * PI));
      const pM = mu.mul(mu).add(1.0).mul(3 / (8 * PI) * (1 - g * g)).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5).mul(2 + g * g));
      const T = [vec4(1.0).toVar(), vec4(1.0).toVar()], L = [vec4(0.0).toVar(), vec4(0.0).toVar()]; const N = VIEW_STEPS;
      Loop(N, ({ i }) => {
        const a = float(i).div(N), b = float(i).add(1.0).div(N); const t0 = a.mul(a).mul(len), t1 = b.mul(b).mul(len); const t = t0.add(t1).mul(0.5).toVar(), dt = t1.sub(t0).div(1000.0).toVar();
        const r = sqrt(r0.mul(r0).add(t.mul(t)).add(r0.mul(t).mul(y).mul(2.0))).toVar(); const h = clamp(r.sub(Re), 0.0, HTOP).toVar(); const ms = r0.mul(U.sunDir.y).add(t.mul(mu)).div(r).toVar();
        const dR = exp(h.div(-HR)), dM = exp(h.div(-HM)), dO = ozone(h); const mh = muHorizon(h).toVar();
        const vis = smoothstep(-0.00465, 0.00465, ms.sub(mh)).toVar();
        const op = texture(this.opTex, vec2(texel(sqrt(clamp(ms.sub(mh).div(float(1.0).sub(mh)), 0.0, 1.0)), OP_W), texel(sqrt(h.div(HTOP)), OP_H))).level(0).toVar();
        const um = select(ms.lessThan(0.0), sqrt(clamp(ms.div(MS_MU0), 0.0, 1.0)).negate(), sqrt(clamp(ms, 0.0, 1.0))).mul(0.5).add(0.5);
        const muv = vec2(texel(um, MS_W), texel(sqrt(h.div(HTOP)), MS_H)).toVar();
        for (let q = 0; q < 2; q++) {
          const sR = cR[q].mul(dR).toVar(), sM = cS[q].mul(dM).toVar(); const e = sR.add(sM.mul(MIE_EXT)).add(cO[q].mul(dO)).toVar(); const Tt = exp(e.mul(dt).negate()).toVar();
          const Ts = exp(cR[q].mul(op.x).add(cS[q].mul(MIE_EXT).mul(op.y)).add(cO[q].mul(op.z)).negate()).mul(vis); const psi = texture(this.msTex[q], muv).level(0);
          L[q].addAssign(T[q].mul(vec4(1.0).sub(Tt)).div(max(e, vec4(1e-9))).mul(Ts.mul(sR.mul(pR).add(sM.mul(pM))).add(psi.mul(sR.add(sM))))); T[q].mulAssign(Tt);
        }
      });
      const c = [0, 1, 2].map(k => dot(L[0], W[k][0]).add(dot(L[1], W[k][1])));
      return vec4(max(vec3(c[0], c[1], c[2]), vec3(0.0)).mul(U.sunI), 1.0);
    })();
  }
  // aerosol of the day: per-bin scattering, multiple-scattering table and the haze coefficients (all from js/env/atmo)
  setAerosol(mie) {
    if (this._mie === mie) return; this._mie = mie; const U = this.u, C = coeffs(mie), M = msTable(mie), H = hazeCoeffs(mie);
    U.msA.value.set(C.Ms[0], C.Ms[1], C.Ms[2], C.Ms[3]); U.msB.value.set(C.Ms[4], C.Ms[5], C.Ms[6], C.Ms[7]); U.airR.value.set(...H.R); U.airM.value.set(...H.M);
    for (let q = 0; q < 2; q++) { const a = this.msTex[q].image.data; for (let i = 0; i < MS_W * MS_H; i++) for (let k = 0; k < 4; k++) a[i * 4 + k] = THREE.DataUtils.toHalfFloat(M[i * 8 + q * 4 + k]); this.msTex[q].needsUpdate = true; }
  }
  // terrain seen by the environment probe (js/env/atmo/ibl_probe.js horizonTable)
  setHorizon(tab) { const a = this.hzTex.image.data; for (let i = 0; i < a.length; i++) a[i] = THREE.DataUtils.toHalfFloat(tab[i]); this.hzTex.needsUpdate = true; this.u.iblOn.value = 1; }
  // ------------------------------------------------------------ cloud layers in the sky shader (layers >= 5,000 ft)
  // composited from the highest to the lowest along rd from ro (below the layer). Lighting as SKY_FS cloudLayer: sun x
  // self-shadow x HG + sky; the sun term x the transmittance of the layers above (layC.x, area mean)
  cloudLayers(ro, rd, bg, foot = null) {
    const U = this.u;
    return Fn(() => {
      const out = this.cirrusOver(ro, rd, bg, foot).toVar();
      const mu = dot(rd, U.sunDir); const g = 0.55;
      const hg = float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5)).mul(0.25);
      for (let k = this.nL - 1; k >= 0; k--) {
        const A = U.layA[k], C = U.layC[k];
        If(U.nLayers.greaterThan(k + 0.5).and(C.y.greaterThan(0.5)).and(rd.y.greaterThan(0.002)).and(ro.y.lessThan(A.x)), () => {
          const t = A.x.sub(ro.y).div(rd.y).toVar();
          const p = ro.xz.add(rd.xz.mul(t)).toVar();
          const d = this.layerDensity(k, p).toVar();
          const d2 = this.layerDensity(k, p.add(U.sunDir.xz.div(max(U.sunDir.y, 0.2)).mul(180.0)));
          const selfSh = exp(d2.mul(-2.2));
          const lit = U.sunColor.mul(C.x).mul(selfSh.mul(0.55).add(0.08)).mul(hg.mul(1.8).add(0.6)).mul(0.45).add(U.skyUp.mul(0.55)).add(U.skyHorizon.mul(0.15)).mul(mix(1.0, 0.72, d)).toVar();
          // lightning: cloud bodies lit from inside / below around the flash direction (I)
          lit.addAssign(U.flashCol.mul(U.flash.w).mul(pow(max(dot(rd, U.flash.xyz), 0.0), 6.0).mul(3.0).add(0.4)));
          const alpha = smoothstep(0.0, 0.6, d).mul(float(1.0).sub(smoothstep(18000.0, 60000.0, t)));
          lit.assign(mix(out, lit, exp(t.mul(-0.00004))));
          out.assign(mix(out, lit, alpha));
        });
      }
      return out;
    })();
  }
  // Moon disc (radiance, sky units x pre) along rd: a sphere lit by the Sun direction seen from the Moon
  // (js/env/atmo/sky_model.js moonShade is the JS mirror the A-MOON gate checks)
  moonDisc(rd) {
    const U = this.u;
    return Fn(() => {
      const out = vec3(0).toVar();
      const mu = dot(rd, U.moonDir);
      If(U.moonL.greaterThan(0.0).and(mu.greaterThan(cos(U.moonRad))), () => {
        const x = dot(rd, U.moonRight).div(sin(U.moonRad)), y = dot(rd, U.moonUp).div(sin(U.moonRad));
        const r2 = x.mul(x).add(y.mul(y));
        const z = sqrt(max(float(1.0).sub(r2), 0.0));
        const n = U.moonRight.mul(x).add(U.moonUp.mul(y)).sub(U.moonDir.mul(z));
        const lit = smoothstep(-MOON_TERM, MOON_TERM, dot(n, U.moonSun));
        const edge = float(1.0).sub(smoothstep(0.96, 1.0, r2)); // anti-aliased rim
        out.assign(vec3(1.0, 0.96, 0.9).mul(U.moonL).mul(lit).mul(edge));
      });
      return out;
    })();
  }
  // ---- horizontal structure of the lowest slab: extra extinction at world point p (patch mask, sector lobes; review
  // truth1-6). CPU mirror: js/env/atmo/sky_model.js horizDelta / patchNoise / lobeWeight.
  horizDelta(p) {
    const U = this.u;
    let n = float(0.5);
    for (const [l, t, f] of PATCH_WAVES) n = n.add(sin(p.x.mul(Math.cos(t * PI / 180)).add(p.z.mul(Math.sin(t * PI / 180))).mul(2 * PI / l).add(f)).mul(0.125));
    const az = atan(p.x, p.z.negate()); const r = length(p.xz);
    const pd = select(U.hPatch.z.greaterThan(0.5), smoothstep(U.hPatch.y.sub(PATCH_RAMP), U.hPatch.y.add(PATCH_RAMP), n).mul(float(1.0).sub(smoothstep(PATCH_R_M, PATCH_R_M + PATCH_FADE_M, r))).mul(U.hPatch.x), float(0.0));
    let ld = float(0.0);
    for (let k = 0; k < 4; k++) {
      const Lb = U.lobe[k];
      const d0 = az.sub(Lb.x); const dd = d0.sub(floor(d0.add(PI).div(2 * PI)).mul(2 * PI));
      const ang = select(abs(dd).lessThan(PI / 4), cos(dd.mul(2.0)), float(0.0));
      const ramp = select(Lb.z.greaterThan(0.0), smoothstep(Lb.z, Lb.z.add(LOBE_RAMP_M), r), float(1.0));
      ld = ld.add(select(U.nLobes.greaterThan(k + 0.5).and(p.y.lessThan(Lb.w)), ang.mul(ramp).mul(Lb.y), float(0.0)));
    }
    return max(max(pd, ld), min(U.airSigma.sub(U.hPatch.w), 0.0));
  }
  // extra optical depth of the horizontal structure along a -> a + dir * len, over the part below the lowest slab's top
  // (stratified samples; this.horizN per tier)
  horizTau(a, dir, len) {
    const U = this.u; const N = this.horizN;
    return Fn(() => {
      const out = float(0).toVar();
      If(U.hOn.greaterThan(0.5), () => {
        const y1 = U.slab[0].y; const dy = dir.y.mul(len);
        const sc = y1.sub(a.y).div(select(abs(dy).lessThan(1e-6), float(1e-6), dy));
        const s0 = select(dy.lessThan(0.0), clamp(sc, 0.0, 1.0), float(0.0)), s1 = select(dy.greaterThan(0.0), clamp(sc, 0.0, 1.0), select(a.y.lessThan(y1).or(dy.lessThan(0.0)), float(1.0), float(0.0)));
        const span = max(s1.sub(s0), 0.0);
        If(span.greaterThan(0.0), () => {
          const sum = float(0).toVar();   // (jittered per pixel / frame as floodScatter; the CPU mirror takes the midpoints)
          const jit = TSL.interleavedGradientNoise(TSL.screenCoordinate.xy.add(fract(U.time.mul(5.31)).mul(64.0)));
          Loop(N, ({ i }) => { sum.addAssign(this.horizDelta(a.add(dir.mul(len.mul(s0.add(span.mul(jit.add(float(i)).div(N)))))).toVar())); });   // (a shader loop: unrolled, the fog was 2/3 of every material's code)
          out.assign(sum.div(N).mul(len).mul(span));
        });
      });
      return out;
    })();
  }
  // ---- apron floodlight in-scatter (review look1-1: at night the fog received no light from the floods and the night-fog
  // views were black). Single scattering of the floodlight field (js/three/flood.js: the vector irradiance E_v and the
  // horizontal spread S of every mast, 3-D texture over the aprons, receiver heights 2-23 m) along the view ray below the
  // lamp height: L = ∫ σ F(s) p T(s) ds with the scalar irradiance F = |(E_v.y, S)| (exact for one lamp), an isotropic
  // phase p = 1/4π (I: fog droplets scatter forward, g ~ 0.85, so the side-lit glow may be over-estimated by ~2x),
  // T(s) = the lowest slab's extinction from where the ray enters it (+ the slabs above it the camera looks through),
  // FLOOD_SAMPLES stratified samples over at most 4 mean free paths. Multiple scattering is not modelled (I).
  // setFlood(light) must be called before fogNode() / backgroundNode() are built (renderer3 _buildStatic).
  setFlood(light) { this.flood = light; this.u.floodRect.value.copy(light.rect); }
  floodField(p) {
    const L = this.flood, r = this.u.floodRect; const NL = FIELD_LAYERS.length, H0 = FIELD_LAYERS[0], H1 = FIELD_LAYERS[NL - 1];
    const u = p.x.sub(r.x).div(r.z), v = p.z.sub(r.y).div(r.w);
    const inside = step(0.0, u).mul(step(u, 1.0)).mul(step(0.0, v)).mul(step(v, 1.0));
    const hgt = p.y.sub(GROUND_Y);
    const w = clamp(hgt, H0, H1).sub(H0).div(H1 - H0).mul((NL - 1) / NL).add(0.5 / NL);
    const above = float(1.0).sub(smoothstep(LAMP_H - 4.0, LAMP_H - 0.5, hgt));
    const f = texture3D(L.fieldTex, vec3(u, v, w)).level(0);   // explicit LOD: also sampled in the rain's vertex stage
    return length(vec2(max(f.y, 0.0), max(f.w, 0.0))).mul(inside).mul(above);
  }
  // (sample offsets jittered per pixel and frame: interleaved gradient noise, resolved by TRAA; the fixed stratified
  // offsets drew horizontal bands across the background in the first render, fix1_E9_squall_gate, 2026-11-05)
  floodScatter(a, dir, len, N = 6) {
    const U = this.u; if (!this.flood) return vec3(0.0);
    return Fn(() => {
      const out = vec3(0).toVar();
      If(U.floodFog.greaterThan(0.0).and(U.floodI.greaterThan(0.0)), () => {
        const sig = U.floodFog, yTop = min(float(GROUND_Y + LAMP_H), U.slab[0].y);   // inside the lowest slab only (e.g. MIFG: 6 ft)
        const dy = dir.y.mul(len); const dys = select(abs(dy).lessThan(1e-6), float(1e-6), dy);
        const sc = yTop.sub(a.y).div(dys);
        const s0 = select(dy.lessThan(0.0), clamp(sc, 0.0, 1.0), float(0.0));
        const s1 = select(dy.greaterThan(0.0), clamp(sc, 0.0, 1.0), select(a.y.lessThan(yTop).or(dy.lessThan(0.0)), float(1.0), float(0.0)));
        // entry into the lowest slab (the camera may be above it) and the optical depth of the slabs above it on the way
        const y1 = U.slab[0].y; const sIn = select(a.y.greaterThan(y1).and(dy.lessThan(0.0)), clamp(y1.sub(a.y).div(dys), 0.0, 1.0), float(0.0));
        const tauAbove = float(0).toVar();
        for (let k = 1; k < this.nS; k++) {
          const S = U.slab[k];
          If(U.nSlabs.greaterThan(k + 0.5).and(a.y.greaterThan(S.x)), () => { tauAbove.addAssign(S.z.mul(max(min(a.y, S.y).sub(max(y1, S.x)), 0.0)).div(max(abs(dir.y), 0.02))); });
        }
        const sEnd = min(s1, max(s0, sIn).add(min(float(4.0).div(sig), 1500.0).div(len)));   // <= 4 mean free paths, <= 1.5 km
        const span = max(sEnd.sub(s0), 0.0);
        If(span.greaterThan(0.0), () => {
          const sum = float(0).toVar();
          const jit = TSL.interleavedGradientNoise(TSL.screenCoordinate.xy.add(fract(U.time.mul(7.13)).mul(64.0)));
          Loop(N, ({ i }) => {
            const sk = s0.add(span.mul(jit.add(float(i)).div(N))).toVar();
            const p = a.add(dir.mul(len.mul(sk))).toVar();
            sum.addAssign(this.floodField(p).mul(exp(sig.mul(len).mul(max(sk.sub(sIn), 0.0)).add(tauAbove).negate())));
          });
          out.assign(vec3(...FLOOD_COLOR).mul(U.floodI).mul(sum.mul(span.mul(len)).div(N)).mul(sig).div(4 * PI));
        });
        // fog-top glow (look2-6): the camera above the lowest slab, the ray entering its top before it ends
        If(sIn.greaterThan(0.0).and(sIn.lessThan(0.999)), () => {
          const pe = a.add(dir.mul(len.mul(sIn)));
          const Eg = this.floodField(vec3(pe.x, float(GROUND_Y + 2.0), pe.z));
          const tauS = sig.mul(max(y1.sub(GROUND_Y), 0.0));
          out.addAssign(vec3(...FLOOD_COLOR).mul(U.floodI).mul(Eg).mul(FOG_TOP_K).mul(float(1.0).sub(exp(tauS.negate()))).mul(exp(tauAbove.negate())).div(PI));
        });
      });
      return out;
    })();
  }
  // background transmittance along rd from the camera: non-cloud slabs (excess over the sky model's clear air) and the
  // cloud slab the camera is in (spec §7.3, I)
  bgTransmittance(ro, rd) {
    const U = this.u;
    return Fn(() => {
      const tau = float(0).toVar(); const cy = ro.y;
      for (let k = 0; k < this.nS; k++) {
        const S = U.slab[k];
        If(U.nSlabs.greaterThan(k + 0.5), () => {
          const y0 = k === 0 ? float(-1e6) : S.x;
          const inside = cy.greaterThanEqual(y0).and(cy.lessThan(S.y));
          const use = S.w.lessThan(0.5).or(inside);
          const sig = S.z;   // (already the excess over the clear air)
          // path length inside [y0, y1] for a ray to infinity
          const up = max(S.y.sub(max(cy, y0)), 0.0).div(max(rd.y, 1e-4));
          const dn = max(min(cy, S.y).sub(y0), 0.0).div(max(rd.y.negate(), 1e-4));
          const len = min(select(rd.y.greaterThanEqual(0.0), up, dn), BG_MAX);
          If(use, () => { tau.addAssign(sig.mul(len)); });
        });
      }
      // horizontal structure (patches, sector lobes, the gap bank) along the first 20 km of the ray (I)
      tau.addAssign(this.horizTau(ro, rd, float(20000.0)));
      return exp(tau.negate());
    })();
  }
  // direction near the horizon whose angle from the Sun equals that of rd: the haze along rd scatters the light like the air
  // near the horizon at the SAME scattering angle. (Before: the horizon in the azimuth of rd, so every steep downward view
  // toward the Sun's side mirrored the bright glow around the Sun: a 'plume' over the bay and the airfield seen from above.)
  hazeDir(rd) {
    const s = this.u.sunDir; const y = max(rd.y, 0.0).mul(0.5).add(0.012); const c = sqrt(float(1.0).sub(y.mul(y)));
    const sh = max(length(s.xz), 1e-4); const ax = s.xz.div(sh); const px = vec2(ax.y.negate(), ax.x);
    const ca = clamp(dot(rd, s).sub(y.mul(s.y)).div(c.mul(sh)), -1.0, 1.0); const sa = sqrt(max(float(1.0).sub(ca.mul(ca)), 0.0)).mul(select(dot(rd.xz, px).lessThan(0.0), float(-1.0), float(1.0)));
    const h = ax.mul(ca).add(px.mul(sa)).mul(c); return vec3(h.x, y, h.y);
  }
  fogInscatter(rd) {
    const U = this.u;
    const hd = this.hazeDir(rd);
    // under a low deck (plane layers, cover deckK) the air below it is lit by the deck and the ground, not by the clear sky:
    // its in-scatter tends to the mean radiance around it, 0.5 x (deck mean over the upper hemisphere + ground); the deck
    // follows the CIE overcast law of slabBase (skyUp x 3/7 x (1 + 2 sin el): solid-angle mean 6/7 skyUp). Without it the
    // horizon under the OVC005 marine layer showed the clear-sky blur as a band 1.24-1.5 x brighter than the deck overhead
    // (close-out round 3, env-4 / look2-8; isotropic-phase equilibrium, I)
    const deckAir = U.skyUp.mul(6.0 / 7.0).add(U.ground).mul(0.5);
    const clearIn = mix(mix(this.baseTex.sample(dirToEquirect(hd)).rgb.mul(U.preRel), deckAir, U.deckK), U.fogCol, U.twi);   // twilight: the low air in the Earth's shadow (look2-2)
    // dense fog / mist: forward scattering of the direct Sun (fog droplets, g 0.75) that the ambient fog colour lacks. The clear
    // air has its aerosol lobe in the sky model already (until December 2026 this term was added to it a second time).
    const mu = dot(rd, U.sunDir); const g = 0.75;
    const hg = float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5)).div(4 * PI);
    return mix(clearIn, U.fogCol, U.fogDense).add(U.sunColor.mul(hg).mul(U.sunGlow).mul(U.fogDense).mul(0.08)).add(U.flashCol.mul(U.flash.w).mul(0.3));
  }
  // sky seen along direction rd from the camera (background): the composition below + the sun disk, attenuated by the
  // fog slabs towards the in-scatter colour
  backgroundNode() {
    const U = this.u;
    return Fn(() => {
      const rd = normalize(positionWorldDirection).toVar();
      const col = this.skyAlong(cameraPosition, rd, 2).toVar();
      const mu = dot(rd, U.sunDir); const sunR = 0.99998918;
      // sun disc above the horizon only (below it the terrain / bay hides it; the ground of the sky dome is no surface)
      If(mu.greaterThan(sunR).and(rd.y.greaterThan(-0.002)), () => { const r = sqrt(max(0.0, float(1.0).sub(float(1.0).sub(mu).div(1.0 - sunR)))); col.addAssign(U.sunColor.mul(900.0).mul(r.mul(0.6).add(0.4)).mul(this.cloudShadowSky(cameraPosition, rd))); });
      const T = this.bgTransmittance(cameraPosition, rd);
      return mix(this.fogInscatter(rd), col, T).add(this.floodScatter(cameraPosition, rd, float(3000.0), this.floodNbg));
    })();
  }
  // transmittance of the sky-shader layers along rd (for the sun disc: a cloud in front of it hides it)
  cloudShadowSky(ro, rd) {
    const U = this.u;
    return Fn(() => {
      const r = float(1.0).toVar();
      If(U.cirB.w.greaterThan(0.5).and(ro.y.lessThan(U.cirB.z)), () => { const H = this.cirrusHit(ro, rd); r.assign(exp(this.cirrusTau(ro.xz.add(rd.xz.mul(H.t)), { lod: CIR_SHADOW_M }, 2).div(H.mu).negate())); });
      for (let k = 0; k < this.nL; k++) {
        If(U.nLayers.greaterThan(k + 0.5).and(rd.y.greaterThan(0.002)).and(ro.y.lessThan(U.layA[k].x)), () => {
          const t = U.layA[k].x.sub(ro.y).div(rd.y);
          r.mulAssign(float(1.0).sub(this.layerDensity(k, ro.xz.add(rd.xz.mul(t)))));
        });
      }
      return r;
    })();
  }
  // sky radiance seen from ro along rd: precomputed sky (no invented cirrus: with CLR nothing is drawn), the Moon, the cloud
  // layers, the night floor (EnvState natural + artificial luminance, a little stronger and warmer towards the horizon,
  // where the Bay Area's light pollution sits: inferred) and, below the horizon, the horizon colour fading to the
  // ground. Used for the background (ro = camera) and for the water's reflections (ro = the water point).
  // slabs: 0 = sky-shader layers only; 1 = also the plane (low) layers to the horizon + the fog slabs on the way (a
  // reflection: no plane geometry behind it); 2 = the plane layers only beyond the planes' 20-38 km fade (the background
  // behind the drawn planes: the deck continues to the horizon instead of revealing the clear sky; review look2-8)
  skyAlong(ro, rdIn, slabs = 0) {
    const withSlabs = !!slabs;
    const U = this.u;
    return Fn(() => {
      const rd = normalize(rdIn).toVar();
      const ru = normalize(vec3(rd.x, max(rd.y, 0.0), rd.z));
      const col = this.baseTex.sample(dirToEquirect(ru)).rgb.mul(U.preRel).toVar();
      // night-sky floor with the light-pollution dome toward the horizon: up to 5 x the zenith value, warm, within ~10°
      // (review look1-7: the 2.2 x gain left the horizon sky black above the lit land; city sky glow rises steeply toward
      // the horizon, the factor is I / NV, Q14 parameter with the 3 mcd/m² zenith default)
      const hz = pow(float(1.0).sub(ru.y), 8.0);
      col.assign(max(col, U.skyFloor.mul(mix(vec3(1.0), vec3(5.0, 4.2, 3.2), hz))));
      col.addAssign(this.moonDisc(rd));
      col.assign(this.cloudLayers(ro, ru, col, slabs === 1 ? 0.02 : null));   // (0.02 rad: the spread of the waves' facets)
      if (withSlabs) {
        // the low (plane) layers seen from below along rd and the fog slabs on the way (review look2-3: the bay mirrored
        // the clear sunlit sky under the OVC005 marine deck; the planes are drawn as geometry, so the background leaves
        // them out, but a reflection must include them)
        for (let k = this.nL - 1; k >= 0; k--) {
          const A = U.layA[k], C = U.layC[k];
          If(U.nLayers.greaterThan(k + 0.5).and(C.y.lessThan(0.5)).and(ru.y.greaterThan(0.002)).and(ro.y.lessThan(A.x)), () => {
            const t = A.x.sub(ro.y).div(ru.y); const p = ro.xz.add(ru.xz.mul(t));
            const B = this.slabBase(k, p, ru.y);
            const far = smoothstep(20000.0, 38000.0, t.mul(length(ru.xz)));   // the planes' own distance fade
            col.assign(mix(col, B.col, B.d.mul(slabs === 2 ? far : float(1.0))));
          });
        }
        if (slabs === 1 && this.volumes) for (let j = SCRAP_MAX - 1; j >= 0; j--) { const A = U.scrA[j];
          If(A.z.greaterThan(0.5).and(ru.y.greaterThan(0.004)).and(ro.y.lessThan(A.x)), () => { const t = A.x.sub(ro.y).div(ru.y); const c = this.scrapCover(j, ro.xz.add(ru.xz.mul(t)), 1);
            col.assign(mix(col, this.scrapLook(dot(ru, U.sunDir), this.cirrusShadow(ro)), float(1.0).sub(pow(max(float(1.0).sub(c), 0.01), float(1.0).div(ru.y.add(0.25)))).mul(exp(t.div(-25000.0))))); }); }
        if (slabs === 1) col.assign(mix(this.fogInscatter(ru), col, this.bgTransmittance(ro, ru)));
      }
      // below the horizon the horizon's own colour: the terrain and the bay end at 60 km, behind them lies haze
      If(rd.y.lessThan(-0.03), () => { col.assign(mix(col, U.ground, smoothstep(-0.03, -0.35, rd.y))); });
      return col;
    })();
  }
  // ENV_FS: environment seen from refPos along d (clouds from below, ground/water below the horizon)
  envColor(d) {
    const U = this.u;
    return Fn(() => {
      const rd = normalize(d).toVar();
      const col = this.baseTex.sample(dirToEquirect(rd)).rgb.mul(U.preRel).toVar();
      col.assign(max(col, U.skyFloor)); // night: natural + artificial sky luminance (EnvState nightSky)
      If(rd.y.greaterThan(0.0), () => {
        // every layer from below (low slab layers too: the IBL is seen from below the deck)
        col.assign(this.cirrusOver(U.refPos, rd, col, 0.012));
        const mu = dot(rd, U.sunDir); const g = 0.55; const hg = float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5)).mul(0.25);
        for (let k = this.nL - 1; k >= 0; k--) {
          const A = U.layA[k], C = U.layC[k];
          If(U.nLayers.greaterThan(k + 0.5).and(U.refPos.y.lessThan(A.x)), () => {
            const t = A.x.sub(U.refPos.y).div(max(rd.y, 0.01)).toVar(); const p = U.refPos.xz.add(rd.xz.mul(t));
            const dd = this.layerDensity(k, p); const d2 = this.layerDensity(k, p.add(U.sunDir.xz.div(max(U.sunDir.y, 0.2)).mul(180.0)));
            const litSky = U.sunColor.mul(C.x).mul(exp(d2.mul(-2.2)).mul(0.55).add(0.08)).mul(hg.mul(1.8).add(0.6)).mul(0.45).add(U.skyUp.mul(0.55)).add(U.skyHorizon.mul(0.15));
            // plane layers (< 5,000 ft): the same base radiance as their planes (slabBase: CIE overcast, look2-8)
            const lit = select(C.y.greaterThan(0.5), litSky, this.slabBase(k, p, rd.y).col);
            const a = smoothstep(0.0, 0.6, dd).mul(float(1.0).sub(smoothstep(18000.0, 60000.0, t)));
            col.assign(mix(col, mix(col, lit, exp(t.mul(-0.00004))), a));
          });
        }
      });
      if (this.volumes) for (let j = SCRAP_MAX - 1; j >= 0; j--) { const A = U.scrA[j];
        If(A.z.greaterThan(0.5).and(rd.y.greaterThan(0.01)).and(U.refPos.y.lessThan(A.x)), () => { const t = A.x.sub(U.refPos.y).div(rd.y); const c = this.scrapCover(j, U.refPos.xz.add(rd.xz.mul(t)), 2);
          col.assign(mix(col, this.scrapLook(dot(rd, U.sunDir), float(0.8)), float(1.0).sub(pow(max(float(1.0).sub(c), 0.01), float(1.0).div(rd.y.add(0.25)))).mul(exp(t.div(-25000.0))))); }); }
      // ground, bay and hills around the airport (js/env/atmo/ibl_probe.js: ray-marched on the loaded terrain): lit by the
      // horizontal illuminance (U.ground = E x airfield albedo / pi), seen through the haze; the bay mirrors the sky (Schlick, F0
      // 0.02, at the wave-slope-limited incidence). Below EL0 and without a table: the airfield around the probe.
      const g3 = (a) => vec3(...a.map((v, k) => v / ALBEDO.airfield[k]));
      const near = U.ground;
      const el = TSL.asin(clamp(rd.y, -1.0, 1.0)).mul(180 / PI);
      const h = texture(this.hzTex, vec2(atan(rd.x, rd.z.negate()).div(2 * PI), el.sub(EL0).div(EL1 - EL0))).level(0).toVar();
      const hit = clamp(h.x, 0.0, 1.0).mul(U.iblOn).mul(step(el, EL1)).toVar(); const inv = float(1.0).div(max(h.x, 1e-3));
      const wf = clamp(h.y.mul(inv), 0.0, 1.0), kind = clamp(h.w.mul(inv), -1.0, 1.0); const dist = log(clamp(h.z.mul(inv), 1e-4, 1.0)).mul(-40000.0);
      const land = near.mul(mix(mix(g3(ALBEDO.city), g3(ALBEDO.hills), max(kind, 0.0)), vec3(1.0), max(kind.negate(), 0.0)));
      const ry = max(abs(rd.y), 0.14);   // (waves tilt the mean reflecting facet: a low view never sees the horizon itself, I)
      const Fw = pow(float(1.0).sub(ry), 5.0).mul(0.98).add(0.02);
      const sea = near.mul(g3(ALBEDO.bay)).add(max(this.baseTex.sample(dirToEquirect(normalize(vec3(rd.x, ry, rd.z)))).rgb.mul(U.preRel), U.skyFloor).mul(Fw));
      const T = exp(U.airR.add(U.airM).mul(dist).negate());
      const surf = mix(this.fogInscatter(rd), mix(land, sea, wf), T);
      const below = clamp(el.negate().sub(-EL0 - 4.0).div(4.0), 0.0, 1.0);
      const noTab = step(rd.y, 0.0).mul(float(1.0).sub(U.iblOn));
      col.assign(mix(mix(col, surf, hit), near, max(below, noTab)));
      // the fog / mist slabs between refPos and the sky (review look2-4: wet surfaces and puddles mirrored the deck
      // un-veiled while the viewer sees it through the mist; also the sky light that lights objects in mist)
      If(rd.y.greaterThan(0.0), () => { col.assign(mix(this.fogInscatter(rd), col, this.bgTransmittance(U.refPos, rd))); });
      return col;
    })();
  }
  // low cloud layer k as a plane at its base (top = false: seen from below) or its top (top = true: seen from above),
  // following the camera (centre uniform), 40 km half extent. Shading as the old CLOUD_FS slab (js/shaders/env.js).
  cloudSlabMaterial(k, top, centre) {
    const U = this.u; const A = U.layA[k], C = U.layC[k];
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const p = TSL.attribute('position', 'vec3');
    const H = top ? A.x.add(C.z) : A.x;
    const extent = 40000.0;
    m.positionNode = vec3(p.x.mul(extent).add(centre.x), H, p.z.mul(extent).add(centre.y));
    const core = Fn(() => {
      const wp = positionWorld; const V = normalize(cameraPosition.sub(wp));
      const d = this.layerDensity(k, wp.xz).toVar();
      const d2 = this.layerDensity(k, wp.xz.add(U.sunDir.xz.div(max(U.sunDir.y, 0.25)).mul(70.0)));
      const mu = dot(V.negate(), U.sunDir); const g = 0.6; const hg = float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5)).mul(0.08);
      const col = vec3(0).toVar(); const vis = float(0).toVar();
      if (!top) {
        If(cameraPosition.y.lessThan(H), () => {
          // (review look1-11: a marine-stratus base looked warm: the direct-sun term fades out where the deck is closed and
          // the ground bounce is its luminance; review look2-8: the closed part follows the CIE overcast law at the sky-up
          // mean, mottled - slabBase)
          const B = this.slabBase(k, wp.xz, V.y.negate());
          const od = float(1.0).sub(d);
          col.assign(B.col.add(U.sunColor.mul(C.x).mul(od.mul(od).mul(0.14).add(od.mul(0.035))).mul(hg.mul(6.0).add(0.5).sub(0.8)).mul(mix(float(1.0), float(0.82), d)).mul(float(1.0).sub(smoothstep(0.6, 1.0, d)))));
          vis.assign(1.0);
        });
      } else {
        If(cameraPosition.y.greaterThan(H), () => {
          const shade = exp(d2.mul(-1.4));
          col.assign(U.sunColor.mul(C.x).mul(shade.mul(0.3).add(0.08)).mul(hg.mul(3.0).add(0.8)).add(U.skyUp.mul(0.8))); vis.assign(1.0);
        });
      }
      col.addAssign(U.flashCol.mul(U.flash.w).mul(0.6));
      const a = d.mul(vis).mul(float(1.0).sub(smoothstep(20000.0, 38000.0, length(wp.xz.sub(cameraPosition.xz)))));
      return vec4(col, a);
    }).once();
    m.colorNode = core().rgb; m.opacityNode = core().a;
    return m;
  }
  // blurred sky radiance for fog in-scatter (skyEnv(hd, 5.0) in applyFog): the 64x32 precompute, bilinear
  skyEnvBlur(d) { return this.smallTex.sample(dirToEquirect(normalize(d))).rgb.mul(this.u.preRel); }
  // haze and fog along camera -> fragment: the clear air (exponential in height, one extinction per colour channel) and the
  // slabs' excess over it (exact piecewise optical depth); js/env/atmo/sky_model.js slabTau is the JS mirror the A-FOG gate
  // checks. Returns the fogged colour of the fragment (scene.fogNode, called with the lit colour in TSL.output)
  fogNode() { return Fn(() => { const F = this.airTo(positionWorld); return vec4(mix(F.glow, TSL.output.rgb, F.T).add(F.flood), TSL.output.a); })(); }
  // the air between the camera and the point b (inside an Fn): transmittance T, its own light: glow (weight 1 - T) and flood
  airTo(b) {
    const U = this.u;
    const expPath = (ya, yb, L, H) => { const a = max(ya, 0.0), b = max(yb, 0.0), d = b.sub(a); const far = exp(a.div(-H)).sub(exp(b.div(-H))).mul(H).div(select(abs(d).lessThan(0.01 * H), float(1.0), d));
      return L.mul(select(abs(d).lessThan(0.01 * H), exp(a.add(b).div(-2 * H)), far)); };
    const a = cameraPosition; const dv = b.sub(a).toVar();
    const L = max(length(dv), 1e-3).toVar(); const rd = dv.div(L).toVar();
    const ylo = min(a.y, b.y).toVar(), yhi = max(a.y, b.y).toVar(); const h = yhi.sub(ylo).toVar();
    const tau = float(0).toVar();
    const frac = (y0, y1) => select(h.lessThan(1e-3), select(a.y.greaterThanEqual(y0).and(a.y.lessThan(y1)), float(1.0), float(0.0)), max(min(yhi, y1).sub(max(ylo, y0)), 0.0).div(max(h, 1e-3)));
    for (let k = 0; k < this.nS; k++) {
      const S = U.slab[k];
      If(U.nSlabs.greaterThan(k + 0.5), () => { tau.addAssign(S.z.mul(frac(k === 0 ? float(-1e6) : S.x, S.y)).mul(L)); });
    }
    tau.addAssign(this.horizTau(a, rd, L));   // patches / sector lobes (review truth1-6)
    const T = exp(U.airR.mul(expPath(a.y, b.y, L, HR)).add(U.airM.mul(expPath(a.y, b.y, L, HM))).add(tau).negate());
    // (the floodlight in-scatter along the ray is a radiance: added as it is)
    return { T, glow: this.fogInscatter(rd), flood: this.floodScatter(a, rd, L, this.floodN) };
  }
  // ------------------------------------------------------------ per-environment setup (Renderer.setupSky)
  // light terms on the CPU (synchronous, so js/live/app.js can post-process R.light right after setupSky as it does with
  // the old renderer); the GPU sky textures are rendered by renderSky() once the renderer is ready
  static lightFor(env) {
    const m = modelLight(env.sunDir, env.mie, env.sunI);
    const E = m.sunColor.map((s, k) => s * Math.max(env.sunDir[1], 0) + m.skyUp[k] * Math.PI);
    const ground = E.map(e => e * 0.16 / Math.PI);
    if (env.physical) return { sunDir: env.sunDir, sunColor: m.sunColor, skyUp: m.skyUp, skyHorizon: m.skyHorizon.map((v, k) => v * 0.6 + ground[k] * 0.4), ground };
    const cc = env.cloud ? env.cloud[0] : 0;
    const direct = m.sunColor.map(s => s * (1 - 0.55 * cc));
    return { sunDir: env.sunDir, sunColor: direct, skyUp: m.skyUp.map(v => v * (1 + 0.3 * cc)), skyHorizon: m.skyHorizon.map((v, k) => v * 0.6 + ground[k] * 0.4), ground };
  }
  setEnv(env) {
    const U = this.u;
    // the sky textures are rendered at sunI x pre (renderSky); until then the samples keep preRel = pre / the old preBake
    U.sunDir.value.set(...env.sunDir); this.setAerosol(env.mie); U.sunI.value = env.sunI * this.pre; U.camH.value = 30; this._preNext = this.pre;
    this._env = { sunDir: env.sunDir, mie: env.mie, sunI: env.sunI }; if (this.cirrus) this._cirLight();
    U.fog.value.set(...env.fog); U.cloud.value.set(...env.cloud); U.cloudWind.value.set(...env.cloudWind); U.refPos.value.set(...(env.refPos || [0, 60, 0]));
    U.skyClouds.value = env.slab ? 0 : 1;
    { const a = Math.sin(TWI_EL0 * PI / 180), b = Math.sin(TWI_EL1 * PI / 180); const t = Math.min(1, Math.max(0, (env.sunDir[1] - a) / (b - a))); U.twi.value = t * t * (3 - 2 * t); }
  }
  // fog slabs [{y0, y1, sigma, isCloud}] (sorted), in-scatter colour for dense fog (raw sky units) and its weight
  setSlabs(slabs, fogCol, dense) {
    const U = this.u; const n = Math.min(this.nS, slabs.length);
    const air = slabAir(slabs); U.airSigma.value = air.sigma;
    for (let k = 0; k < MAX_SLABS; k++) { const s = slabs[k]; if (k < n) U.slab[k].value.set(s.y0, s.y1, slabExcess(s, air), s.isCloud ? 1 : 0); else U.slab[k].value.set(0, 0, 0, 0); }
    U.nSlabs.value = n;
    // horizontal structure of the lowest slab (js/env/state.js horizontalFor)
    const H = n ? slabs[0].horiz : null, s0 = n ? slabs[0].sigma : 0;
    U.hOn.value = H ? 1 : 0;
    if (H && H.patch) U.hPatch.value.set(H.patch.sigma - s0, patchThreshold(H.patch.cover), 1, s0); else U.hPatch.value.set(0, 2, 0, s0);
    const Lb = H ? (H.lobes || []).slice(0, 4) : []; U.nLobes.value = Lb.length;
    for (let k = 0; k < 4; k++) { const l = Lb[k]; if (l) U.lobe[k].value.set(l.az * PI / 180, l.sigma - s0, l.r0, l.top); else U.lobe[k].value.set(0, 0, 0, -1e6); }
    this.rawFog = fogCol; U.fogDense.value = dense;
    this._applyPre();
  }
  // cloud layers (js/env/atmo/sky_model.js cloudLayers) + the mean sun transmittance above each
  setLayers(layers) {
    const U = this.u; this.layers = layers; this.scraps = layers.filter(l => l.tech === 'scraps').slice(0, this.volumes ? SCRAP_MAX : 0);
    this.scraps.forEach((l, j) => { l.carry = carryOver((this._scrWind || [])[j], l, U.time.value); }); this._scrWind = this.scraps.map(({ key, drift, carry }) => ({ key, drift, carry }));
    for (let j = 0; j < SCRAP_MAX; j++) { const l = this.scraps[j]; if (l) { U.scrA[j].value.set(l.field.mid, l.field.tile, 1, l.field.keep ? 1 : 0); U.scrB[j].value.set(l.drift[0], l.drift[1], l.carry[0], l.carry[1]); } else U.scrA[j].value.set(0, 1000, 0, 0); }
    if (this.volumes) { const key = this.scraps.map(l => l.key).join('|'); if (key !== this._scrKey) { this._scrKey = key; const d = this.scrMap.image.data; for (let j = 0; j < SCRAP_MAX; j++) { const m = this.scraps[j] ? this.scraps[j].field.map : null; for (let i = 0; i < MAP_N * MAP_N; i++) d[i * 2 + j] = m ? m[i] : 0; } this.scrMap.needsUpdate = true; } }
    const cir = this.cirrus = layers.find(l => l.tech === 'cirrus') || null;
    if (cir) { U.cirA.value.set(cir.thr, cir.gain, cir.along[0], cir.along[1]); U.cirB.value.set(cir.drift[0], cir.drift[1], cir.baseY, 1); U.cirC.value.set(cir.beam, cir.contrast); } else U.cirB.value.w = 0;
    const all = layers; layers = this.sheets = all.filter(l => l.tech === 'sheet').slice(0, this.nL); const n = layers.length;
    for (let k = 0; k < MAX_CLOUD_LAYERS; k++) {
      const l = layers[k];
      if (k < n) {
        let Tab = 1; for (const j of all) if (j.baseY > l.baseY) Tab *= j.beam;
        U.layA[k].value.set(l.baseY, l.thr, l.opacity, l.scale); U.layB[k].value.set(l.off[0], l.off[1], l.drift[0], l.drift[1]); U.layC[k].value.set(Tab, l.slab ? 0 : 1, l.thickness, 0);
      } else { U.layA[k].value.set(1e7, 2, 0, 1000); U.layB[k].value.set(0, 0, 0, 0); U.layC[k].value.set(1, 0, 0, 0); }
    }
    U.nLayers.value = n;
    let clear = 1; for (let k = 0; k < n; k++) if (layers[k].slab) clear *= 1 - (layers[k].own || 0); U.deckK.value = 1 - clear; this._cirLight();
  }
  // light at the height of the cirrus: beam, diffuse light and the sky above it (js/env/atmo/sky_model.js cirrusLight)
  _cirLight() { const e = this._env; this.rawCir = this.cirrus && e ? cirrusLight(e.sunDir, e.mie, e.sunI, this.cirrus.baseY) : null; this._applyPre(); }
  setMoon(D) {
    const U = this.u;
    if (!D) { this.rawMoonL = 0; this._applyPre(); return; }
    U.moonDir.value.set(...D.dir); U.moonRight.value.set(...D.right); U.moonUp.value.set(...D.up); U.moonSun.value.set(...D.sunFromMoon); U.moonRad.value = D.rad;
    this.rawMoonL = D.units; this._applyPre();
  }
  // lightning: direction (unit, towards the flash), level 0..1 and the flash colour (raw sky units)
  setFlash(dir, level, col) { const U = this.u; U.flash.value.set(dir[0], dir[1], dir[2], level); this.rawFlash = col; this._applyPre(); }
  renderSky(renderer) {
    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(this.base); this.quad.render(renderer);
    renderer.setRenderTarget(this.small); this.quad.render(renderer);
    renderer.setRenderTarget(prevRT);
    if (this._preNext != null) { this.preBake = this._preNext; this.u.preRel.value = this.pre / this.preBake; }
  }
  // light uniforms (raw sky units); the shader sees them x pre
  applyLight(L) { this.rawLight = { sunColor: L.sunColor.slice(), skyUp: L.skyUp.slice(), skyHorizon: L.skyHorizon.slice(), ground: L.ground.slice(), skyFloor: (L.skyFloor || [0, 0, 0]).slice() }; this._applyPre(); }
  setPre(pre) { this.pre = pre; this.u.preRel.value = pre / (this.preBake || 1); this._applyPre(); }
  _applyPre() {
    const U = this.u, p = this.pre, L = this.rawLight;
    if (L) { U.sunColor.value.setRGB(...L.sunColor.map(v => v * p)); U.skyUp.value.setRGB(...L.skyUp.map(v => v * p)); U.skyHorizon.value.setRGB(...L.skyHorizon.map(v => v * p)); U.ground.value.setRGB(...L.ground.map(v => v * p)); U.skyFloor.value.setRGB(...L.skyFloor.map(v => v * p)); }
    if (this.rawFog) U.fogCol.value.setRGB(...this.rawFog.map(v => v * p));
    if (this.rawCir && L) { const C = this.rawCir; U.cirSun.value.setRGB(...C.sun.map(v => v * p)); U.cirTop.value.setRGB(...C.share); U.cirAmb.value.setRGB(...C.amb.map((v, k) => (v + 0.2 * L.ground[k] + L.skyFloor[k]) * p)); }   // (lit from below by the ground, at night by the city)
    U.moonL.value = (this.rawMoonL || 0) * p;
    if (this.rawFlash) U.flashCol.value.setRGB(...this.rawFlash.map(v => v * p)); else U.flashCol.value.setRGB(0, 0, 0);
  }
  // GGX-prefiltered environment (PMREM) of the ENV_FS composition (rendered at the current pre-exposure)
  updateEnvironment(renderer, scene) {
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(renderer);
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { size: 256, renderTarget: this.envRT || null });
    this.envRT = rt; scene.environment = rt.texture; this.preEnv = this.pre;
    return rt.texture;
  }
}
