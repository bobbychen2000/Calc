// Sky: an analytic dome drawn in DISPLAY colours (not tone mapped: the photographed sky, as it looks), and a
// separate lighting version rendered into the image-based light (scene-referred radiance).
//
// The dome (day) is fitted to the sunny listing photos and video frames through their registered cameras
// (out/tmp/light: p01 / hero, p18-p26, the rear video frames; cloudless): an elevation gradient for the side of the sky
// AWAY from the sun -- the horizon haze (200, 224, 248) at 0-5 deg, (74, 130, 210) at 20, (49, 115, 206) at 30 (p26,
// anti-sun: (56, 118, 208)), a deep blue zenith -- and the sun's side brighter by toward x ((1 + cos angle) / 2)^1.5
// (fitted at 30 deg elevation on p26 (anti-sun), p22 (100 deg off the sun: (86, 137, 224)) and p01 (57 deg off:
// (119, 161, 236); 20 deg elevation (133, 173, 236), 10 deg (184, 211, 240))) plus the circumsolar glow (p18, 13 deg
// from the sun: (221, 237, 251)).  p01's top corner reads darker than the fit (its vignette / sky grade).
// 2026-12 refit on every measured sky point at once (out/tmp/light_r2/dfit2.py; sRGB rms 16.9 / 11.8 / 8.1 -> 12.0 /
// 8.8 / 5.7): the sun's side brightens in a narrower lobe (towardP 3.5) that fades out above 28-47 deg elevation (the
// old fit read 30-40 deg on the sun's side ~+30 too light in red: p21 (140, 176, 242) against (99, 144, 224)), a
// tighter glow, a deeper zenith.  The lighting copy keeps its own colours: the light's calibration (stage.js LOOK) does
// not move when the dome's look is tuned.
import * as THREE from 'three';

// sRGB hex.  dome: elevation stops (degrees) of the anti-sun sky; toward: what the sun's side adds (linear, x
// (0.5 + 0.5 cos angle)^towardP x (1 - tFade[0] smoothstep(tFade[1], tFade[2], elevation deg))), glow: the circumsolar
// halo (linear, x exp(-angle / glowW rad)).
// light: the lighting copy (the legacy gradient: horizon .. mid over sin(el) 0 .. 0.22, .. zenith over 0.15 .. 0.85;
// below the horizon nadir .. bounce: nadir + (bounce - nadir) exp(-|sin el| / groundW)).
export const SKIES = {
  day: {
    dome: [[0, 0xc8e0f8], [4, 0xbcd6f2], [10, 0x9ac0f6], [20, 0x6298e6], [30, 0x387dd9], [45, 0x2c6ccf], [90, 0x2058b6]],
    toward: [0.31, 0.31, 0.24], towardP: 3.5, tFade: [0.85, 28, 47],
    glowCol: [0.9, 0.85, 0.6], glowW: 0.15,
    ground: 0x7d8a72, sun: 0xfff6e4, clouds: 0.0,           // every sunny image is cloudless
    cloudLit: 0xffffff, cloudShade: 0xc3ccd6,
    light: {
      // 2026-12 (out/tmp/light_r2/irr2.py, at 328 / 44, shares of G = the light on level sunlit ground): the horizon as
      // bright as the visible haze (0xc8e0f8, was 0xa0afbc: the same sky in the reflections), so a level face in open
      // shade keeps ~0.16 G (B/R 1.40; the photos' flagstone in the house's shadow 0.114 / 0.117 of the sunlit, after
      // the tone curve's toe) and an upright one gets 0.12 G from the sky (0.10) ...
      zenith: 0x3a6cae, mid: 0x79a1cc, horizon: 0xc8e0f8, glow: 0.22,
      scale: 1.0,
      // ... and 0.08 G more from the ground: the lower hemisphere is the sunlit garden near the horizon (bounce, ~0.33 of
      // G) and the shaded ground at the foot of the wall below (nadir), groundW the sine of the depression over which
      // one turns into the other.  An upright face in open shade 0.19 G (was 0.14: the checker read the video's shaded
      // column faces at 0.172 of their sunlit ones against the frame's 0.267), 0.29 of the same face lit at cos 0.38
      // (0.23), a soffit 0.095 G (0.076).  The bounce was 0x5d5a53 everywhere (one dim ground under every face),
      // 0xc4beb0 before that (every shaded face over white paving).
      bounce: 0xb0aa9c, nadir: 0x403e38, groundW: 0.4,
      desat: 0.8,               // the lighting copy is less blue than the sky looks (shaded paving: B/R ~1.5 in p01)
      // The DIFFUSE light is less grey than that (2026-12-05, out/tmp/light_r5): an UPRIGHT face in open shade sees
      // mostly the low sky, which desat 0.8 had turned near neutral (its light B/R 1.14, the face's in the render 1.05
      // against the photos' 1.21-1.32: hero's / v25000's open-shade trim, linear), and under a porch roof the light is
      // mostly the sunlit ground's bounce, which is warm (sunlit paving / lawn x the sun) and desat 0.8 made neutral too.
      // desatLo (the horizon; desat again from sin el 0.6 up) and desatG (the ground): the sky as the diffuse light
      // sees it -- the JS twin skyRadiance (picture.js's sky samples, the mean sky) and, for the image-based light,
      // diffSat: the same as a re-saturation of the map's diffuse irradiance (stage.js), its sky part by diffSat[0]
      // facing up .. [1] upright .. [2] facing down, its ground part by [3] (fitted to desatLo / desatG within 1.4 % of
      // the colour, out/tmp/light_r5) -- the map itself keeps desat 0.8 (the reflections: water.js undoes exactly that).
      // An upright face's light 1.14 -> 1.26, one under a porch roof ~1.07 -> 1.09, a level face 1.43 -> 1.59 (the
      // photos' shaded paving 1.56 against the render's 1.28-1.47); the luminance unchanged.  Not in the white model
      // (stage.js `white`, skyRadiance `neutral`): the clay keeps the uniform desat.
      // 2026-12-12 (round 6): upright 1.97 -> 2.8 (an upright face's open-shade light B/R ~1.27 -> ~1.42, luminance
      // kept): the cream trim's open-shade / sunlit B/R, same image, photo 1.45 (v153500) against the render's 1.29, and
      // the open-shade trim's B/R itself 1.27-1.44 in hero / p21 / v25000 / v153500 against 1.10-1.14 (ray-cast
      // classes, round 6 objective; level faces matched already and keep 1.29).  The walls under a roof take their warm
      // hue in looks/cover.js (covHid)
      desatLo: 0.25, desatG: 0.3, diffSat: [1.29, 2.8, 3.1, 3.5],
    },
    lightDesat: 0.8,            // (read by looks/water.js)
    // the WINTER AERIALS' sky as seen (build.py SUNS sky 'haze': p28 / p29; stage.js setSkyKey): a pale, milky blue
    // down to the horizon -- p28's sky band (0.7-6.9 deg elevation through its registered camera) reads (212-221,
    // 226-233, 244-247) sRGB at every row, B/R ~1.13, against the summer dome's (200, 224, 248) haze turning saturated
    // blue by 10 deg.  The dome only: the lighting copy (`light`) and the calibrated light do not move.
    haze: {
      dome: [[0, 0xd6e4f4], [4, 0xd9e6f5], [8, 0xd8e6f6], [15, 0xbcd3ef], [30, 0x8fb4e4], [45, 0x76a2dc], [90, 0x6290d2]],
      toward: [0.12, 0.12, 0.10], glowCol: [0.45, 0.43, 0.32],
    },
    // the VIDEO's sky as seen (build.py _SESSIONS sky 'deep': every drone session; stage.js setSkyKey): the drone's
    // camera shows a deeper blue with almost no brightening on the sun's side -- fitted on the blue-sky pixels (>= 10 deg,
    // B - R > 40) of v25000 (sun 37-76 deg away), v153500 and v133400 (64-142 deg) per elevation band (round 6,
    // out/tmp/r6/light/p2/skyfit2.py): sRGB rms 21.3 with the listing photos' dome -> 4.9 (v25000 14-18 deg: photo
    // (113, 172, 229), day dome (167, 200, 253), this (123, 173, 239)).  The dome only: light and exposure stay the day's
    deep: {
      dome: [[0, 0xb4d2f2], [4, 0xa4c8f0], [10, 0x84b8f2], [20, 0x6298e6], [30, 0x4a88dc], [45, 0x2c6ccf], [90, 0x2058b6]],
      toward: [0.047, 0.047, 0.036], glowCol: [0.27, 0.255, 0.18],
    },
  },
  // An OVERCAST day (the winter porch shots p23 / p24: no cast shadow anywhere, the sky white-grey): no sun (stage.js
  // LOOK.overcast), the whole light from a cloud deck a little brighter overhead than at the horizon, near neutral.  A
  // bright, thin deck: the horizon at ~0.88 of the zenith (the CIE overcast sky's 0.36 put an upright face at 0.48 of
  // level ground, a horizon at 0.5 at 0.55, this one at 0.61: the checker read p24's upright faces too dark against its
  // paving -- the photographs' grade lifts them further, p24's fireplace face 0.78 of the paving), the ground under it
  // lit by that sky alone and nowhere in a sun's shadow (bounce ~0.27 of the zenith, the foot of a wall ~0.8 of that).
  // Level open ground: the light's E / pi as before (scale 0.93 for the brighter mid / horizon) -- p24's paving 0.156
  // against the photograph's 0.147 at exposure 1; p23 is exposed 2.1 x brighter (build.py SUNS ev: its lawn 0.254
  // against 0.248).  The dome as seen: a bright grey-white (p23's sky 234 231 230 near the horizon), a little lighter
  // overhead, a faint brightening where the sun stands behind the clouds (build.py gives p23 / p24 a fixed az / el, so
  // the look does not depend on the view before), no disc.  env as the day's (stage.js LOOK.overcast): the mirror-like
  // materials keep their 1 / envGain.
  overcast: {
    dome: [[0, 0xdcdfe3], [4, 0xdfe2e6], [10, 0xe2e5e9], [20, 0xe5e8ec], [30, 0xe8eaee], [45, 0xebedf0], [90, 0xeef0f2]],
    toward: [0.025, 0.025, 0.02], towardP: 2.0, tFade: [0, 0, 1],
    glowCol: [0.035, 0.035, 0.025], glowW: 0.5,
    ground: 0x7a8072, sun: 0xf4f2ee, clouds: 0.0, disc: 0,
    cloudLit: 0xffffff, cloudShade: 0xd0d4d8,
    light: {
      zenith: 0xfbfcff, mid: 0xf3f5f8, horizon: 0xeceff2, glow: 0.03,
      scale: 0.93,
      bounce: 0x8e9087, nadir: 0x7a7c73, groundW: 0.4,
      desat: 0.5,
    },
    lightDesat: 0.5,            // (read by looks/water.js)
  },
  dusk: {
    zenith: 0x8d9cc4, mid: 0xb7b4d2, horizon: 0xe6c3c8, ground: 0x4a4d50,
    sun: 0xffc9a0, glow: 0.9, clouds: 0.25, cloudLit: 0xf2c8c8, cloudShade: 0x9a9fba,
    light: { zenith: 0x8d9cc4, mid: 0xb7b4d2, horizon: 0xe6c3c8, glow: 0.36, scale: 1.0, bounce: 0x6a6660, desat: 0.2 },
    lightDesat: 0.2,
  },
};

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 0.0);      // rotate only: the dome is at infinity
  gl_Position = (projectionMatrix * vec4(p.xyz, 1.0)).xyww;
}`;

const NSTOP = 7;
const FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform vec3 uZenith, uMid, uHorizon, uGround, uNadir, uSun, uCloudLit, uCloudShade, uSunDir, uToward, uGlowCol, uTFade;
uniform vec3 uStopC[${NSTOP}];
uniform float uStopE[${NSTOP}];
uniform float uGlow, uClouds, uScale, uTime, uDesat, uAlpha, uStops, uTowardP, uGlowW, uGroundW, uDisc;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float e = d.y;                                             // sine of the elevation
  float mu = dot(d, normalize(uSunDir));
  vec3 col;
  if (uStops > 0.5) {                                        // the dome: elevation stops + the sun's side + the glow
    float el = degrees(asin(clamp(e, 0.0, 1.0)));
    col = uStopC[0];
    for (int i = 1; i < ${NSTOP}; i++) {
      float t = clamp((el - uStopE[i - 1]) / max(uStopE[i] - uStopE[i - 1], 1e-3), 0.0, 1.0);
      if (el > uStopE[i - 1]) col = mix(uStopC[i - 1], uStopC[i], t * t * (3.0 - 2.0 * t) * 0.5 + 0.5 * t);
    }
    float ang = acos(clamp(mu, -1.0, 1.0));
    col += uToward * pow(0.5 + 0.5 * mu, uTowardP) * (1.0 - uTFade.x * smoothstep(uTFade.y, uTFade.z, el))
         + uGlowCol * exp(-ang / uGlowW);
  } else {                                                   // the lighting copy (legacy gradient)
    col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, e));
    col = mix(col, uZenith, smoothstep(0.15, 0.85, e));
    float m = max(mu, 0.0);
    col += uSun * uGlow * (0.28 * pow(m, 8.0) + 0.5 * pow(m, 64.0));
  }
  col = mix(col, uSun * 1.6, uDisc * smoothstep(0.99975, 0.99992, mu));  // the disc (none behind the clouds)
  if (uClouds > 0.0 && e > 0.02) {                           // flat cloud layer, perspective-projected
    vec2 q = d.xz / (e + 0.12) * 0.9 + vec2(uTime * 0.004, 0.0);
    float n = fbm(q * 1.3) * 0.75 + fbm(q * 4.1) * 0.25;
    float c = smoothstep(1.0 - uClouds * 0.92, 1.0 - uClouds * 0.92 + 0.22, n) * smoothstep(0.02, 0.18, e);
    float lit = clamp(0.55 + 0.6 * (fbm(q * 1.3 + normalize(uSunDir).xz * 0.25) - n) * 3.0 + 0.3 * max(mu, 0.0), 0.0, 1.0);
    col = mix(col, mix(uCloudShade, uCloudLit, lit), c * 0.92);
  }
  vec3 gnd = uGroundW > 0.0 ? uNadir + (uGround - uNadir) * exp(-max(-e, 0.0) / uGroundW) : uGround;
  col = mix(gnd, col, smoothstep(-0.04, 0.0, e));
  col = mix(col, vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), uDesat);
  gl_FragColor = vec4(min(col, vec3(1.0)) * uScale, uAlpha);
  #include <colorspace_fragment>
}`;

const C = (h) => new THREE.Color(h);                           // sRGB hex -> linear working space

function uniforms(k, sunDir, scale, lighting = false) {
  const L = k.light || {};
  const stops = !lighting && k.dome ? k.dome : [[0, 0], [90, 0]];
  const stopC = [], stopE = [];
  for (let i = 0; i < NSTOP; i++) {
    const s = stops[Math.min(i, stops.length - 1)];
    stopC.push(C(s[1])); stopE.push(i < stops.length ? s[0] : 90 + i);
  }
  const v3 = (a) => new THREE.Vector3(...(a || [0, 0, 0]));
  return {
    uZenith: { value: C(L.zenith ?? k.zenith ?? 0) }, uMid: { value: C(L.mid ?? k.mid ?? 0) },
    uHorizon: { value: C(L.horizon ?? k.horizon ?? 0) },
    uGround: { value: C(lighting ? L.bounce : k.ground) }, uSun: { value: C(k.sun) },
    uNadir: { value: C(lighting ? (L.nadir ?? L.bounce) : k.ground) }, uGroundW: { value: lighting ? (L.groundW || 0) : 0 },
    uTFade: { value: v3(!lighting && k.tFade ? k.tFade : [0, 0, 1]) },
    uCloudLit: { value: C(k.cloudLit) }, uCloudShade: { value: C(k.cloudShade) }, uSunDir: { value: sunDir.clone() },
    uGlow: { value: lighting ? (L.glow ?? 0) : (k.glow ?? 0) }, uClouds: { value: lighting ? 0 : k.clouds },
    uScale: { value: scale }, uTime: { value: 0 }, uDesat: { value: lighting ? (L.desat || 0) : 0 }, uAlpha: { value: 1 },
    uStops: { value: !lighting && k.dome ? 1 : 0 }, uStopC: { value: stopC }, uStopE: { value: stopE },
    uToward: { value: v3(k.toward) }, uTowardP: { value: k.towardP || 1 }, uGlowCol: { value: v3(k.glowCol) },
    uGlowW: { value: k.glowW || 0.3 }, uDisc: { value: k.disc ?? 1 },
  };
}

export class SkyDome {
  constructor() {
    this.geo = new THREE.SphereGeometry(1, 64, 32);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false,
      depthTest: true, toneMapped: false, uniforms: uniforms(SKIES.day, new THREE.Vector3(0, 1, 0), 1) });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
  }

  // variant: a dome of the day sky's own (SKIES.day.haze) over the same light, or none
  set(time, sunDir, variant = null) {
    const k = SKIES[time], v = variant && k[variant];
    const u = uniforms(v ? { ...k, ...v } : k, sunDir, 1);
    for (const k of Object.keys(u)) this.mat.uniforms[k].value = u[k].value;
  }

  // only the sun's direction (a sun moving between two views' times of day)
  setSunDir(sunDir) { this.mat.uniforms.uSunDir.value.copy(sunDir); }

  // the same sky as scene-referred radiance for the image-based light
  // gain: three r160 has no scene-wide environment intensity, so the level of the ambient light is baked into the map
  environment(pmrem, time, sunDir, gain = 1) {
    const k = SKIES[time];
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG.replace('#include <colorspace_fragment>', '')
      .replace('min(col, vec3(1.0))', 'col'), side: THREE.BackSide, depthWrite: false, toneMapped: false,
      uniforms: uniforms(k, sunDir, (k.light.scale ?? 1) * gain, true) });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(this.geo, mat));
    const rt = pmrem.fromScene(scene, 0.03);
    mat.dispose();
    return rt;
  }
}

// The lighting sky's radiance toward d (three axes, unit, d.y = sine of the elevation), without sun and clouds:
// the JS twin of the lighting copy above, for the sky-light samples of picture.js and the light's level (stage.js).
// (below the horizon: the ground's gradient, as the shader)
const ss = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
function groundAt(L, e) {
  const far = C(L.bounce);
  if (!L.groundW) return far;
  return C(L.nadir).lerp(far, Math.exp(-Math.max(-e, 0) / L.groundW));
}
export function skyRadiance(time, d, gain = 1, neutral = false) {
  const k = SKIES[time], L = k.light, e = d.y;
  let col = C(L.horizon).lerp(C(L.mid), ss(0.0, 0.22, e)).lerp(C(L.zenith), ss(0.15, 0.85, e));
  if (e < 0) col = groundAt(L, e).lerp(col, ss(-0.04, 0.0, e));
  const lum = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
  const dz = L.desat || 0, dzLo = !neutral && L.desatLo != null ? L.desatLo : dz;
  const dzG = !neutral && L.desatG != null ? L.desatG : dz;
  const dd = dzG + (dzLo + (dz - dzLo) * ss(0.0, 0.6, e) - dzG) * ss(-0.04, 0.0, e);
  return col.lerp(new THREE.Color(lum, lum, lum), dd).multiplyScalar((L.scale ?? 1) * gain);
}

// the lighting copy's ground as an UPRIGHT face sees it: the cosine-weighted mean radiance of the lower hemisphere
// toward a horizontal normal (as the environment map holds it).  The stage's shader takes this x (1 - n.y) / 2 as the
// ground's part of the image-based light (picture.js: the part not replaced by sky samples; the canopy map: the
// part shaded under the crowns by the ground's own shade, not by the crowns' cover of the sky).
export function groundRadiance(time, gain = 1) {
  const L = SKIES[time].light, acc = new THREE.Color(0, 0, 0);
  let w = 0;
  for (let i = 0; i < 24; i++) {           // depression 0 .. 90 deg, azimuth folded: weight cos(depr) cos(depr) (dw, n.d)
    const t = (i + 0.5) / 24 * Math.PI / 2, wi = Math.cos(t) * Math.cos(t);
    acc.add(groundAt(L, -Math.sin(t)).multiplyScalar(wi));
    w += wi;
  }
  const col = acc.multiplyScalar(1 / w);
  const lum = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
  return col.lerp(new THREE.Color(lum, lum, lum), L.desat || 0).multiplyScalar((L.scale ?? 1) * gain);
}
