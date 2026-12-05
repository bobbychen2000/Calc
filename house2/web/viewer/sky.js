// Sky: an analytic dome drawn in DISPLAY colours (not tone mapped: the photographed sky, as it looks), and a
// separate lighting version rendered into the image-based light (scene-referred radiance).
//
// The dome (day) is fitted to the sunny listing photos and video frames through their registered cameras
// (out/tmp/light: p01 / hero, p18-p26, the rear video frames; cloudless): an elevation gradient for the side of the sky
// AWAY from the sun -- the horizon haze (200, 224, 248) at 0-5 deg, (86, 137, 210) at 20, (49, 115, 206) at 30 (p26,
// anti-sun: (56, 118, 208)), a deep blue zenith -- and the sun's side brighter by toward x ((1 + cos angle) / 2)^1.5
// (fitted at 30 deg elevation on p26 (anti-sun), p22 (100 deg off the sun: (86, 137, 224)) and p01 (57 deg off:
// (119, 161, 236); 20 deg elevation (133, 173, 236), 10 deg (184, 211, 240))) plus the circumsolar glow (p18, 13 deg
// from the sun: (221, 237, 251)).  p01's top corner reads darker than the fit (its vignette / sky grade).  The lighting
// copy keeps its own colours: the light's calibration (stage.js LOOK) does not move when the dome's look is tuned.
import * as THREE from 'three';

// sRGB hex.  dome: elevation stops (degrees) of the anti-sun sky; toward: what the sun's side adds (linear, x
// (0.5 + 0.5 cos angle)^towardP), glow: the circumsolar halo (linear, x exp(-angle / glowW rad)).
// light: the lighting copy (the legacy gradient: horizon .. mid over sin(el) 0 .. 0.22, .. zenith over 0.15 .. 0.85).
export const SKIES = {
  day: {
    dome: [[0, 0xc8e0f8], [4, 0xbcd6f2], [10, 0xa0bbda], [20, 0x5689d2], [30, 0x3173ce], [45, 0x2a66c4], [90, 0x2860bc]],
    toward: [0.225, 0.27, 0.30], towardP: 1.5,
    glowCol: [0.9, 0.85, 0.6], glowW: 0.25,
    ground: 0x7d8a72, sun: 0xfff6e4, clouds: 0.0,           // every sunny image is cloudless
    cloudLit: 0xffffff, cloudShade: 0xc3ccd6,
    light: {
      // the low sky dimmer than it looks (0xc9dcec / 0x7fa9d6 seen): an upright face in open shade gets about the light
      // a level one does (~0.15 of level sunlit ground) -- the photos' eave bands and shaded walls -- not 1.4x it
      zenith: 0x3a6cae, mid: 0x79a1cc, horizon: 0xa0afbc, glow: 0.22,
      scale: 1.0,
      // what the lower hemisphere sends back up: lawn, beds, paving, much of it in the house's own shadow -- a mean
      // albedo ~0.08 under the light on level ground (it was ~0.4: every shaded face lit as if it stood over white
      // paving, twice the photos' shade on walls, eave bands and the fireplace)
      bounce: 0x5d5a53,
      desat: 0.8,               // the lighting copy is less blue than the sky looks (shaded paving: B/R ~1.5 in p01)
    },
    lightDesat: 0.8,            // (read by looks/water.js)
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
uniform vec3 uZenith, uMid, uHorizon, uGround, uSun, uCloudLit, uCloudShade, uSunDir, uToward, uGlowCol;
uniform vec3 uStopC[${NSTOP}];
uniform float uStopE[${NSTOP}];
uniform float uGlow, uClouds, uScale, uTime, uDesat, uAlpha, uStops, uTowardP, uGlowW;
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
    col += uToward * pow(0.5 + 0.5 * mu, uTowardP) + uGlowCol * exp(-ang / uGlowW);
  } else {                                                   // the lighting copy (legacy gradient)
    col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, e));
    col = mix(col, uZenith, smoothstep(0.15, 0.85, e));
    float m = max(mu, 0.0);
    col += uSun * uGlow * (0.28 * pow(m, 8.0) + 0.5 * pow(m, 64.0));
  }
  col = mix(col, uSun * 1.6, smoothstep(0.99975, 0.99992, mu));  // the disc
  if (uClouds > 0.0 && e > 0.02) {                           // flat cloud layer, perspective-projected
    vec2 q = d.xz / (e + 0.12) * 0.9 + vec2(uTime * 0.004, 0.0);
    float n = fbm(q * 1.3) * 0.75 + fbm(q * 4.1) * 0.25;
    float c = smoothstep(1.0 - uClouds * 0.92, 1.0 - uClouds * 0.92 + 0.22, n) * smoothstep(0.02, 0.18, e);
    float lit = clamp(0.55 + 0.6 * (fbm(q * 1.3 + normalize(uSunDir).xz * 0.25) - n) * 3.0 + 0.3 * max(mu, 0.0), 0.0, 1.0);
    col = mix(col, mix(uCloudShade, uCloudLit, lit), c * 0.92);
  }
  col = mix(uGround, col, smoothstep(-0.04, 0.0, e));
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
    uCloudLit: { value: C(k.cloudLit) }, uCloudShade: { value: C(k.cloudShade) }, uSunDir: { value: sunDir.clone() },
    uGlow: { value: lighting ? (L.glow ?? 0) : (k.glow ?? 0) }, uClouds: { value: lighting ? 0 : k.clouds },
    uScale: { value: scale }, uTime: { value: 0 }, uDesat: { value: lighting ? (L.desat || 0) : 0 }, uAlpha: { value: 1 },
    uStops: { value: !lighting && k.dome ? 1 : 0 }, uStopC: { value: stopC }, uStopE: { value: stopE },
    uToward: { value: v3(k.toward) }, uTowardP: { value: k.towardP || 1 }, uGlowCol: { value: v3(k.glowCol) },
    uGlowW: { value: k.glowW || 0.3 },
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

  set(time, sunDir) {
    const u = uniforms(SKIES[time], sunDir, 1);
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
export function skyRadiance(time, d, gain = 1) {
  const k = SKIES[time], L = k.light, e = d.y;
  const ss = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
  const col = C(L.horizon).lerp(C(L.mid), ss(0.0, 0.22, e)).lerp(C(L.zenith), ss(0.15, 0.85, e));
  const lum = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
  return col.lerp(new THREE.Color(lum, lum, lum), L.desat || 0).multiplyScalar((L.scale ?? 1) * gain);
}

// the lighting copy's ground (what the lower hemisphere sends), as the environment map holds it
export function groundRadiance(time, gain = 1) {
  const L = SKIES[time].light, col = C(L.bounce);
  const lum = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
  return col.lerp(new THREE.Color(lum, lum, lum), L.desat || 0).multiplyScalar((L.scale ?? 1) * gain);
}
