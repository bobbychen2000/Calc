// Forked from sfo3d/js/renderer.js @ a967f9b. Kept: the whole renderer (3 shadow cascades, MSAA main target with velocity
// aux, sky precompute + env map, far / near split passes, motion blur, bloom, final grade, present, resize, readPixels,
// setOverlay) and its API (fork map 2.5). Changed: default shadow cascade ends [60, 400, 2500] m for 8-15 m GA aircraft
// on a 2 km field (sfo3d [120, 700, 3500]; [inf]); new optional render-item field `groundRef` (ground y under an object,
// fed to the obj shader's contact AO, reset for every draw); post.ca scales the final pass's edge chromatic aberration
// (OD4, 2026-11-14), default 0 = off since OD4 iteration 2 (review F8; sfo3d's constant = 1); bloom knee (post.bloomKnee,
// default BLOOM_KNEE = 4; OD4 iteration 3, docs/phase3_models.md 15.7): the bloom comes from highlights, diffuse surfaces keep
// their brightness as a gain instead of veiling their dark neighbours (0 = sfo3d's bloom); scene-depth copy for the lens
// occlusion of aircraft light sprites (OD4 iteration 4, review G1, docs/phase3_models.md 15.8) and render-item field `cullFront` (draw
// only back faces; G4: two-pass double-sided glass, as three.js draws transparent double-sided materials): when a frame's items ask for it
// (render-item field `needsDepth`), the near pass's MSAA depth is resolved into a single-sample texture (R.sceneDepth) after
// the opaque near draws, before the blended ones; frames without such items do no copy. For js/aircraft/fleet.js (many aircraft in one item): R.pass = { kind: 'shadow' | 'far' | 'near', cascade }
// says which pass is being drawn, R.cascades holds the cascades of the frame, R.frameNo counts the frames drawn. Dropped: nothing.
// Light round (docs/PLAN.md OD19): less sun under clouds (CLOUD_SUN), haze light in the shade (hazeShare), and the shade from the sky on days and nights without a sun (skyShade).
import { gl, Program, FBO, texture, fullscreen } from './gl.js';
// bloom knee (post.bloomKnee; OD4 iteration 3, docs/phase3_models.md section 15.7): display-referred luminance at which a pixel
// gives half its bloom; 0 = no knee (sfo3d: every pixel blooms)
export const BLOOM_KNEE = 4;
import { m4, v3, clamp } from './math.js';
import { SKY_PRECOMPUTE_FS, SHADE_FS, FS_VERT } from './shaders/common.js';
import { POST_VS, SPECK_FS, MBLUR_FS, DOWN_FS, UP_FS, FINAL_FS } from './shaders/post.js';
import { SKY_VS, SKY_FS, ENV_FS } from './shaders/env.js';
import { PICTURE } from './env/lighting/lamp_glare.js';

const HF = () => ({ internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT });
const SHADOW_FS = `void main(){}`;

// Atmosphere constants (must match shader)
const Re = 6360e3, Ra = 6420e3, bR = [5.8e-6, 13.5e-6, 33.1e-6], Hr = 7994, Hm = 1200;
export function sunTransmittance(sunDir, mie, camH = 50) {
  // optical depth from camera to top of atmosphere along sunDir
  const ro = [0, Re + camH, 0]; const rd = sunDir;
  const b = v3.dot(ro, rd), c = v3.dot(ro, ro) - Ra * Ra; const t = -b + Math.sqrt(b * b - c);
  const N = 64; let odR = 0, odM = 0; const seg = t / N;
  for (let i = 0; i < N; i++) {
    const p = v3.add(ro, v3.mul(rd, seg * (i + 0.5))); const h = v3.len(p) - Re;
    if (h < 0) return [0, 0, 0];
    odR += Math.exp(-h / Hr) * seg; odM += Math.exp(-h / Hm) * seg;
  }
  const bO = [0.65e-6 * 1.8, 1.881e-6 * 1.8, 0.085e-6 * 1.8];
  return bR.map((br, k) => Math.exp(-((br + bO[k]) * odR + mie * 1.1 * odM)));
}

export const SHADOW_SPLITS = [60, 400, 2500];

// The sun under clouds, from the Hongqiao project (sha3d/js/renderer.js CLOUD_SUN, its numbers; all [inf]): `share` = the part of the direct light that is left by the total cover of the sky
// (js/env/render_env.js env.cover): as before up to half a sky of clouds (1 - 0.55 x cover), a quarter under a broken deck, next to nothing under a closed one or in rain. `back`: the part of the
// loss beyond the old rule that comes back as light of the sky, without colour: a grey day is flat, not dark.
export const CLOUD_SUN = { share: [[0, 1], [0.5, 0.725], [0.75, 0.25], [1, 0.04]], rain: 0.04, back: 0.6 };
export function sunShare(env) {
  const c = env.cover ?? (env.cloud ? env.cloud[0] : 0), P = CLOUD_SUN.share; let i = 1; while (i < P.length - 1 && c > P[i][0]) i++;
  const f = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * clamp((c - P[i - 1][0]) / (P[i][0] - P[i - 1][0]), 0, 1); return env.rain ? Math.min(f, CLOUD_SUN.rain) : f;
}
// The light that haze throws forward out of the sun's beam is missing in a sky worked out with one scattering and little haze (mie 21e-6): the sky gave 0.17 of the light on level ground at a sun
// of 28 degrees, the newer model of the Hongqiao project 0.23, and what is missing is the part without blue. So a share of the sun's light on level ground, 1 - exp(-HAZE_TAU / sin(height of the
// sun)), is added to the light of the sky (not to its picture) [inf]. That makes the sky's light a third stronger at any sun from 8 degrees up (0.21 at 28 degrees) and the shade a quarter less blue
// against red. The public domain photograph of the field (NAIP 2024, a sun near 68 degrees) says the same: the shadow of a hangar on pavement keeps 0.21 / 0.28 / 0.37 (red / green / blue) of
// the light beside it; here it was 0.06 / 0.10 / 0.18 and is 0.09 / 0.13 / 0.21.
export const HAZE_TAU = 0.034;
const hazeShare = (y) => (y > 0.01 ? 1 - Math.exp(-HAZE_TAU / y) : 0);
// Without a sun (a closed deck, rain, night) nothing darkened the ground under an aircraft or a car, and it seemed to float. The three shadow maps have no sun to work for then: two of them look up
// from below the ground instead and hold how high above it things begin; js/shaders/common.js skyOpen() works out from that how much of the sky a spot of ground still sees. near, far: how far
// from the camera each reaches (m); size: pixels a side in the texture; band: heights over the field that count (m): an aircraft in the air shades nothing; full: the most it takes away.
export const SKY_SHADE = { near: 80, far: 450, size: 1024, band: [-40, 60], full: 0.85 };

export class Renderer {
  constructor(W, H, opts = {}) {
    this.W = W; this.H = PICTURE.H = H; this.samples = opts.msaa ?? 4; this.shadowRes = opts.shadowRes || 4096;
    this.ms = new FBO(W, H, [HF(), HF()], 'rb', this.samples);
    this.resColor = new FBO(W, H, [HF()], null);
    this.resAux = new FBO(W, H, [HF()], null);
    this.mb = new FBO(W, H, [HF()], null);
    this.down = []; this.up = [];
    let w = W, h = H;
    for (let i = 0; i < 6; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); this.down.push(new FBO(w, h, [HF()], null)); this.up.push(new FBO(w, h, [HF()], null)); }
    this.final = new FBO(W, H, [{ internal: gl.RGBA8 }], null);
    this.shadowFBO = [0, 1, 2].map(() => new FBO(this.shadowRes, this.shadowRes, [], 'shadow'));
    this.progs = {};
    this.post = {
      speck: new Program(POST_VS, SPECK_FS), mblur: new Program(POST_VS, MBLUR_FS), down: new Program(POST_VS, DOWN_FS), up: new Program(POST_VS, UP_FS), final: new Program(POST_VS, FINAL_FS),
    };
    this.skyProg = new Program(SKY_VS, SKY_FS);
    this.overlayTex = texture(W, H, { internal: gl.RGBA8 });
    this.pixels = null;
    this.frameUniforms = {};
    this.prev = null;
    // OD4 iteration 4 (G1): single-sample copy of the near pass's depth (created on first use; copyDepth) and the 1 x 1 'far'
    // texture bound in its place when no copy was made this frame (a sampler never left without a texture)
    this.depthCopy = null; this.depthCopyOK = undefined; this.sceneDepth = null;
    this.noDepth = texture(1, 1, { internal: gl.R8, format: gl.RED, data: new Uint8Array([255]), nearest: true });
  }
  // OD4 iteration 4 (review G1): resolve the main target's MSAA depth (DEPTH_COMPONENT32F renderbuffer) into a single-sample
  // DEPTH_COMPONENT32F texture (glBlitFramebuffer DEPTH_BUFFER_BIT, NEAREST: one sample per pixel), then re-bind the main
  // target. Returns the texture, or null when the blit is not supported here (checked once: the occlusion test is then off).
  copyDepth() {
    if (this.depthCopyOK === false) return null;
    try {
      if (!this.depthCopy) this.depthCopy = new FBO(this.W, this.H, [], 'tex');
      if (this.depthCopyOK === undefined) for (let k = 0; k < 8 && gl.getError() !== gl.NO_ERROR; k++);   // first use: clear older error flags
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.depthCopy.fb);
      gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      this.ms.bind();
      if (this.depthCopyOK === undefined) { const e = gl.getError(); this.depthCopyOK = e === gl.NO_ERROR; if (!this.depthCopyOK) { console.warn('renderer: depth copy unsupported (GL error ' + e + '), light occlusion off'); return null; } }
      return this.depthCopy.depth;
    } catch (e) { this.depthCopyOK = false; this.ms.bind(); console.warn('renderer: depth copy failed, light occlusion off:', e && e.message); return null; }
  }
  addProgram(name, vs, fs, defines = {}) {
    this.progs[name] = { main: new Program(vs, fs, defines), shadow: new Program(vs, SHADOW_FS, Object.assign({ SHADOW_PASS: 1 }, defines)) };
  }

  // --- Sky precompute per lighting setup ---
  setupSky(env) {
    const { sunDir, mie, sunI } = env;
    if (!this.skyBase) {
      this.skyBase = new FBO(1024, 512, [HF()], null);
      this.skyPre = new Program(FS_VERT, SKY_PRECOMPUTE_FS);
      this.envProg = new Program(FS_VERT, ENV_FS);
      // env texture with mips
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA16F, 512, 256);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.envTex = { tex: t }; this.envFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.envFB);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const Tw = env.twilight, tw = { uTwi: Tw ? Tw.sky : [0, 1, 0, 0], uGlow: Tw ? Tw.glow : [0, 0, 0] };   // the sky once the sun is low (js/env/render_env.js twilight()); without it the sky of the day
    this.skyBase.bind(); this.skyPre.use().setAll({ uSunDir: sunDir, uMie: mie, uSunI: sunI, uCamH: 30, ...tw }); fullscreen();
    // integrate ambient from a small readback
    if (!this._skySmall) {
      try { this._skySmall = new FBO(64, 32, [{ internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT }], null); }
      catch (e) { this._skySmall = new FBO(64, 32, [{ internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }], null); }
    }
    const small = this._skySmall;
    small.bind(); this.skyPre.use().setAll({ uSunDir: sunDir, uMie: mie, uSunI: sunI, uCamH: 30, ...tw, ...(Tw ? { uTwi: Tw.light } : {}) }); fullscreen();
    const px = new Float32Array(64 * 32 * 4); gl.readPixels(0, 0, 64, 32, gl.RGBA, gl.FLOAT, px);
    let up = [0, 0, 0], wu = 0, hz = [0, 0, 0], wh = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
      const th = (y + 0.5) / 32 * Math.PI, phi = ((x + 0.5) / 64 - 0.5) * 2 * Math.PI;
      const d = [Math.sin(th) * Math.sin(phi), Math.cos(th), -Math.sin(th) * Math.cos(phi)];
      const i = (y * 64 + x) * 4; const sa = Math.sin(th);
      if (d[1] > 0) { const w = d[1] * sa; for (let k = 0; k < 3; k++) up[k] += px[i + k] * w; wu += w; }
      if (d[1] > 0 && d[1] < 0.5) { const w = sa; for (let k = 0; k < 3; k++) hz[k] += px[i + k] * w; wh += w; }
    }
    up = up.map(v => v / wu); hz = hz.map(v => v / wh);
    const T = sunTransmittance(sunDir, mie, 30);
    const sunColor = T.map(t => t * sunI);
    const cloudCover = env.cloud ? env.cloud[0] : 0, Y = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    // under clouds: less direct light, more from the sky (CLOUD_SUN), and that greyer, because clouds hide the blue; sunTop: the light on the clouds themselves, which are above the loss
    const share = sunShare(env), top = Math.max(share, 1 - 0.55 * cloudCover), grey = 0.85 * (1 - share / top), level = sunColor.map(s => s * Math.max(sunDir[1], 0) / Math.PI);
    const back = CLOUD_SUN.back * (top - share) * Y(level), haze = hazeShare(sunDir[1]) * share * (Tw ? 1 - Tw.light[0] : 1), dim = (c) => { const y = Y(c); return c.map(v => v + (y - v) * grey); };
    const skyUp = dim(up).map((v, k) => v * (1 + 0.3 * cloudCover) + level[k] * haze + back);
    // ground bounce radiance (albedo ~0.18)
    const ground = skyUp.map((v, k) => 0.16 * (v + level[k] * share));
    this.light = { sunDir, sunColor: sunColor.map(s => s * share), sunTop: sunColor.map(s => s * top), skyUp, skyHorizon: dim(hz).map((v, k) => v * 0.6 + ground[k] * 0.4 + level[k] * haze + 0.5 * back), ground, share };   // (an upright wall sees half the deck)
    // is there a sun to throw shadows? (el: its height in degrees; below the horizon its light is gone, js sunTransmittance)
    const el = Math.asin(clamp(sunDir[1], -1, 1)) * 180 / Math.PI;
    this.skyShade = SKY_SHADE.full * (share < 0.12 ? 1 : clamp((-0.3 - el) / 2, 0, 1)); this.noSun = el < -0.3 || share < 0.12;
    // a low sun (js/env/render_env.js twilight()): the eye gets used to a part of the blue; under clouds the light is greyer and a little weaker, so that it never grows while the sun goes down; and
    // the lamps of the town all round, which are not drawn one by one, give light without a direction. All of it before the clouds are lit
    if (Tw) {
      const L = this.light, F = Tw.lamps, w = Tw.light[0], ad = (0.35 + 0.35 * cloudCover) * w, dull = 1 - Tw.dull * Math.min(1, 1.8 * cloudCover);
      const q = Math.min(1, 1.7 * Y(L.skyUp) / Y(L.skyHorizon));   // (light from the horizon has no direction here: the narrow glow after sunset would shine on every wall)
      const mk = (c, m, f) => { const y = Y(c); return c.map((v, k) => (v + (y - v) * ad) * m + f[k]); };
      L.skyUp = mk(L.skyUp, dull, F.up); L.skyHorizon = mk(L.skyHorizon, q * dull, F.hz); L.ground = mk(L.ground, dull, F.ground);
    }
    // env compose
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.envFB); gl.viewport(0, 0, 512, 256);
    this.envProg.use();
    this.setLightUniforms(this.envProg, env);
    this.envProg.setAll({ uSunColor: this.light.sunTop, uSkyBase: this.skyBase.tex[0], uRefPos: env.refPos || [0, 50, 0], uGroundCol: ground.map(g => g * 0.9) });
    fullscreen();
    gl.bindTexture(gl.TEXTURE_2D, this.envTex.tex); gl.generateMipmap(gl.TEXTURE_2D);
    this.env = env;
  }
  setLightUniforms(p, env) {
    const L = this.light;
    p.setAll({
      uSunDir: L.sunDir, uSunColor: L.sunColor, uSkyUp: L.skyUp, uSkyHorizon: L.skyHorizon, uGroundBounce: L.ground,
      uSkyTex: this.envTex, uNoise: env.noiseTex, uFog: env.fog, uCloud: env.cloud, uCloudWind: env.cloudWind, uCloudTex: env.cloudTex, uTime: env.time || 0, uLamps: env.twilight ? env.twilight.lamps.up : [0, 0, 0],
    });
  }

  // --- camera & frustum ---
  computeCamera(cam) {
    // cam: {pos, target|dir, up, fov (vertical rad), near, split, far}
    const dir = cam.dir || v3.norm(v3.sub(cam.target, cam.pos));
    let up = cam.up || [0, 1, 0];
    if (cam.roll) { // roll around dir
      const r = v3.norm(v3.cross(dir, up)); const u = v3.cross(r, dir); const c = Math.cos(cam.roll), s = Math.sin(cam.roll);
      up = v3.add(v3.mul(u, c), v3.mul(r, s));
    }
    const view = m4.lookDir(dir, up);
    const aspect = this.W / this.H;
    // subpixel jitter not used
    const projNear = m4.perspective(cam.fov, aspect, cam.near, cam.split * 1.08);
    const projFar = m4.perspective(cam.fov, aspect, cam.split, cam.far);
    return { pos: cam.pos, dir, up, view, vpNear: m4.mul(projNear, view), vpFar: m4.mul(projFar, view), fov: cam.fov, aspect, near: cam.near, split: cam.split, far: cam.far };
  }
  frustumPlanes(vp) {
    const m = vp; const planes = [];
    const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
    const r0 = row(0), r1 = row(1), r2 = row(2), r3 = row(3);
    const add = (a, b, s) => a.map((v, i) => v + s * b[i]);
    for (const p of [add(r3, r0, 1), add(r3, r0, -1), add(r3, r1, 1), add(r3, r1, -1), add(r3, r2, 1), add(r3, r2, -1)]) {
      const l = Math.hypot(p[0], p[1], p[2]); planes.push(p.map(v => v / l));
    }
    return planes;
  }
  boxVisible(planes, bb, camPos) {
    if (!bb) return true;
    for (const p of planes) {
      const x = (p[0] > 0 ? bb[3] : bb[0]) - camPos[0], y = (p[1] > 0 ? bb[4] : bb[1]) - camPos[1], z = (p[2] > 0 ? bb[5] : bb[2]) - camPos[2];
      if (p[0] * x + p[1] * y + p[2] * z + p[3] < 0) return false;
    }
    return true;
  }

  // --- cascaded shadows ---
  computeCascades(C, splits) {
    const L = this.light.sunDir; const res = this.shadowRes; const out = [];
    let prev = C.near;
    const tanY = Math.tan(C.fov / 2), tanX = tanY * C.aspect;
    const right = v3.norm(v3.cross(C.dir, C.up)), upv = v3.cross(right, C.dir);
    for (let i = 0; i < 3; i++) {
      const d0 = i === 0 ? C.near : splits[i - 1] * 0.85, d1 = splits[i];
      // bounding sphere of frustum slice
      const corners = [];
      for (const d of [d0, d1]) for (const sx of [-1, 1]) for (const sy of [-1, 1])
        corners.push(v3.add(C.pos, v3.add(v3.mul(C.dir, d), v3.add(v3.mul(right, sx * tanX * d), v3.mul(upv, sy * tanY * d)))));
      let c = [0, 0, 0]; corners.forEach(p => c = v3.add(c, p)); c = v3.mul(c, 1 / 8);
      let r = 0; corners.forEach(p => r = Math.max(r, v3.dist(p, c)));
      r = Math.ceil(r);
      // light basis
      const lz = L; const lx = v3.norm(v3.cross([0, 1, 0.001], lz)); const ly = v3.cross(lz, lx);
      const texel = 2 * r / res;
      // snap center in light space
      let cx = v3.dot(c, lx), cy = v3.dot(c, ly), cz = v3.dot(c, lz);
      cx = Math.floor(cx / texel) * texel; cy = Math.floor(cy / texel) * texel;
      const depthR = Math.max(r, 3000);
      const view = new Float32Array([lx[0], ly[0], lz[0], 0, lx[1], ly[1], lz[1], 0, lx[2], ly[2], lz[2], 0, -cx, -cy, -cz, 1]);
      const proj = m4.ortho(-r, r, -r, r, -depthR - 1500, depthR);
      out.push({ vp: m4.mul(proj, view), texel, far: d1 });
      prev = d1;
    }
    return out;
  }

  // the two views from below (SKY_SHADE): straight up, x and z of the world are the axes of the map, what begins lowest is kept
  skyCascades(C) {
    const S = SKY_SHADE, y0 = (this.env.refPos ? this.env.refPos[1] - 45 : 0), lo = y0 + S.band[0], hi = y0 + S.band[1], h = 1 / (hi - lo), N = this.shadowRes, tanY = Math.tan(C.fov / 2), tanX = tanY * C.aspect, k2 = tanX * tanX + tanY * tanY;
    return [[C.near, S.near], [S.near * 0.8, S.far]].map(([a, b]) => {
      const r = Math.ceil(Math.max(b * Math.sqrt(k2), (b - a) / 1.52)), d = a + 0.76 * r, t = 2 * r / S.size, x = Math.floor((C.pos[0] + C.dir[0] * d) / t) * t, z = Math.floor((C.pos[2] + C.dir[2] * d) / t) * t;   // (skyOpen() trusts the inner 0.76 of a map: it begins at a and reaches b or farther, so that nothing at the camera's feet or between the two maps is left out)
      return { vp: new Float32Array([1 / r, 0, 0, 0, 0, 0, 2 * h, 0, 0, 1 / r, 0, 0, -x / r, -z / r, -(hi + lo) * h, 1]), texel: 2 * r / N, far: b, x, z, r, lo, band: hi - lo, y0 };
    });
  }
  // the two maps as one picture for skyOpen(): share of a spot that is covered, and that share x the height at which the cover begins; with its smaller copies, for wide blurs
  drawSkyShade(cas) {
    const S = SKY_SHADE; if (!this.shadeTex) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 7, gl.RGBA16F, S.size * 2, S.size);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      this.shadeTex = { tex: t }; this.shadeFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadeFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); this.shadeProg = new Program(FS_VERT, SHADE_FS);
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadeFB); this.shadeProg.use();
    cas.forEach((c, i) => { gl.viewport(i * S.size, 0, S.size, S.size); const d = this.shadowFBO[i].depth; this.shadeProg.set('uDepth', d); const par = (f, m) => { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, m); }; par(gl.NEAREST, gl.NONE);   // (read as numbers here, not compared)
      this.shadeProg.setAll({ uAt: [i * S.size, this.shadowRes / S.size], uH: [c.lo - c.y0, c.band] }); fullscreen(); par(gl.LINEAR, gl.COMPARE_REF_TO_TEXTURE); });
    gl.bindTexture(gl.TEXTURE_2D, this.shadeTex.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
  }

  drawItems(items, passName, vp, camPos, planes, filter) {
    for (const it of items) {
      if (filter && !filter(it)) continue;
      if (!this.boxVisible(planes, it.bbox, camPos)) continue;
      const pr = this.progs[it.prog]; if (!pr) continue;
      const p = passName === 'shadow' ? pr.shadow : pr.main;
      p.use();
      if (this._cur.get(p) !== this._frameId) { this._cur.set(p, this._frameId); this.applyFrameUniforms(p, passName); }
      p.set('uViewProj', vp); p.set('uCamPos', camPos);
      if (it.uniforms) p.setAll(typeof it.uniforms === 'function' ? it.uniforms() : it.uniforms);
      if (it.model) { p.set('uModel', it.model); p.set('uPrevModel', it.prevModel || it.model); }
      // ground-contact AO reference of obj / objI items (js/shaders/objects.js): set for every draw so that one item's value
      // never leaks to the next draw of the same program (GL keeps uniform values per program)
      if (p.u.uGroundRef) p.set('uGroundRef', it.groundRef ?? -1e4);
      if (p.u.uShade) p.set('uShade', this.skyShade > 0 ? this.shadeTex : this.noDepth);   // (for every draw: its texture unit is shared with other programs, js/gl.js)
      if (p.u.uAlpha) p.set('uAlpha', it.alpha ?? 1);   // screen-door fade of obj items (fix round 1); 1 = opaque
      if (it.blend === 'add') { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); }
      else if (it.blend === 'alpha') { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); }
      if (it.polyOffset && passName !== 'shadow') { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(it.polyOffset[0], it.polyOffset[1]); }
      // render-item field `cullFront` (OD4 iteration 4, review G4): draw only the BACK faces (a two-pass double-sided
      // transparent item, back faces first - js/aircraft/detailed.js glass); the main passes cull back faces otherwise
      if (it.noCull) gl.disable(gl.CULL_FACE); else if (it.cullFront) gl.cullFace(gl.FRONT);
      it.mesh.draw();
      if (it.noCull) { if (this.cull) gl.enable(gl.CULL_FACE); } else if (it.cullFront) gl.cullFace(gl.BACK);
      if (it.polyOffset) gl.disable(gl.POLYGON_OFFSET_FILL);
      if (it.blend) { gl.disable(gl.BLEND); gl.depthMask(true); }
    }
  }
  applyFrameUniforms(p, passName) {
    const F = this.frameUniforms; p.setAll(F.common);
    if (passName !== 'shadow') p.setAll(F.shadow);
    this.setLightUniforms(p, this.env);
  }

  _sync(label) { if (!this.profile) return; const px = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, this.final.fb); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const n = performance.now(); this.prof[label] = (this.prof[label] || 0) + n - this._pt; this._pt = n; }
  render(scene, camIn, t, post) {
    if (this.profile) { this._pt = performance.now(); this._sync('pre'); this._pt = performance.now(); }
    const C = this.computeCamera(camIn); this.curCam = C; this.frameNo = (this.frameNo || 0) + 1;
    this._frameId = (this._frameId || 0) + 1; this._cur = this._cur || new Map();
    this.env.time = t;
    const prev = this.prev || C;
    // shadows
    // default cascade ends (view distance, m): sfo3d [120, 700, 3500] were airliner scale; HWD aircraft are 8-15 m and the
    // field ~2 km [inf, fork map 2.5 starting point]. Callers pass cam.shadowSplits to override.
    const splits = camIn.shadowSplits || SHADOW_SPLITS;
    const cas = this.cascades = this.noSun ? this.skyCascades(C) : this.computeCascades(C, splits);
    this.frameUniforms.common = Object.assign({ uPrevCamPos: prev.pos, uTime: t }, this.extraCommon || {});
    this.frameUniforms.shadow = {
      uShadow0: this.shadowFBO[0].depth, uShadow1: this.shadowFBO[1].depth, uShadow2: this.shadowFBO[2].depth,
      uShadowMat0: cas[0].vp, uShadowMat1: cas[1].vp, uShadowMat2: (cas[2] || cas[1]).vp, uShadowSplits: this.noSun ? [0, 0, 0] : splits, uShadowTexel: [0, 1, 2].map(i => (cas[i] || cas[1]).texel), uShadowRes: this.shadowRes,   // (no sun: no spot asks for its shadow)
      uShadeK: this.noSun ? [this.skyShade, cas[0].y0, SKY_SHADE.size, 0] : [0, 0, 1, 0], uShadeA: this.noSun ? cas.flatMap(c => [c.x, c.z, 0.5 / c.r, 2 * c.r / SKY_SHADE.size]) : [0, 0, 0, 0, 0, 0, 0, 0],
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); this.cull = true;
    for (let i = 0; i < cas.length; i++) {
      this.shadowFBO[i].bind(); gl.clear(gl.DEPTH_BUFFER_BIT); if (this.noSun && !(this.skyShade > 0)) continue;
      if (!this.noSun) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2.0); }
      this.frameUniforms.common.uPrevViewProj = cas[i].vp;
      const planes = this.frustumPlanes(cas[i].vp);
      gl.disable(gl.CULL_FACE); this.pass = { kind: 'shadow', cascade: i };
      this.drawItems(scene.items, 'shadow', cas[i].vp, [0, 0, 0], planes, it => it.castShadow && (!it.shadowMaxCascade || i < it.shadowMaxCascade));
      gl.enable(gl.CULL_FACE);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    if (this.noSun && this.skyShade > 0) this.drawSkyShade(cas);
    this._sync('shadow');
    this._frameId++;
    // main passes
    this.ms.bind();
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]); gl.clearBufferfv(gl.COLOR, 1, [60000, 0, 0, 1]);
    const prevVP = m4.mul(m4.perspective(C.fov, C.aspect, C.near, C.far), prev.view);
    this.frameUniforms.common.uPrevViewProj = prevVP;
    // far range
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const planesFar = this.frustumPlanes(C.vpFar); this.pass = { kind: 'far', cascade: -1 };
    // range of the bbox in VIEW DEPTH (along C.dir): the near / far projections clip by view depth, not by Euclidean
    // distance. (Close-out round 3, env-14: with the Euclidean distance an off-axis item whose nearest point lies beyond
    // split x 1.08 but at a view depth below it was skipped by the near pass - at the overview camera 17 terrain chunks,
    // 8 of them the land west of the airport: holes showing the sea-level water plane, the "blue patch".)
    const dRange = (bb) => { const p = C.pos, d = C.dir; let lo = 1e30, hi = -1e30; for (let k = 0; k < 8; k++) { const v = ((k & 1 ? bb[3] : bb[0]) - p[0]) * d[0] + ((k & 2 ? bb[4] : bb[1]) - p[1]) * d[1] + ((k & 4 ? bb[5] : bb[2]) - p[2]) * d[2]; lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; };
    const distMin = (bb) => bb ? dRange(bb)[0] : 0;
    const distMax = (bb) => bb ? dRange(bb)[1] : 1e9;
    this.drawItems(scene.items, 'main', C.vpFar, C.pos, planesFar, it => !it.blend && !it.nearOnly && distMax(it.bbox) > C.split);
    // sky
    gl.depthMask(false);
    const invVP = m4.invert(C.vpFar);
    this.skyProg.use(); this.setLightUniforms(this.skyProg, this.env);
    this.skyProg.setAll({ uInvViewProj: invVP, uPrevViewProj: prevVP, uCamPos: C.pos, uSkyBase: this.skyBase.tex[0], uSunColor: this.light.sunTop || this.light.sunColor, uSunDiskScale: this.light.share < 0.12 ? 0 : 1, uTime: t, uSkyClouds: this.env.slab ? 0 : 1 });
    fullscreen();
    gl.depthMask(true);
    this.curRange = [C.split, 1e9];
    { const fb = scene.items.filter(it => it.blend && it.bothPasses).map(it => ({ it, key: it.sortKey(C.pos) })).sort((a, b) => b.key - a.key).map(o => o.it);
      this.drawItems(fb, 'main', C.vpFar, C.pos, planesFar, () => true); }
    this._sync('far+sky');
    // near range
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this._frameId++;
    const planesNear = this.frustumPlanes(C.vpNear); this.pass = { kind: 'near', cascade: -1 };
    this.drawItems(scene.items, 'main', C.vpNear, C.pos, planesNear, it => !it.blend && distMin(it.bbox) < C.split * 1.08);
    this.curRange = [0, C.split];
    // OD4 iteration 4 (G1): the opaque near pass is complete - copy its depth for items that test against it (the lens occlusion
    // of aircraft light sprites, js/shaders/sprites.js); the blended items below (glass, smoke, sprites) do not write depth
    this.sceneDepth = scene.items.some(it => it.needsDepth) ? this.copyDepth() : null;
    const blended = scene.items.filter(it => !!it.blend).map(it => ({ it, key: it.sortKey ? it.sortKey(C.pos) : -1e9 })).sort((a, b) => b.key - a.key).map(o => o.it);
    this.drawItems(blended, 'main', C.vpNear, C.pos, planesNear, it => !it.farOnly && distMin(it.bbox) < C.split * 1.08);
    this._sync('near');
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);
    // resolve
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.fb);
    gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resColor.fb);
    gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resAux.fb);
    gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    this._sync('resolve');
    // motion blur
    let src = this.resColor.tex[0];
    if (scene.items.some(it => it.prog === 'acobj' || it.prog === 'acinst')) {   // speck filter: into the motion-blur target when no blur follows
      const f = post.shutter > 0 ? (this.ds || (this.ds = new FBO(this.W, this.H, [HF()], null))) : this.mb;
      f.bind(); this.post.speck.use().setAll({ uColor: src, uAux: this.resAux.tex[0] }); fullscreen(); src = f.tex[0];
    }
    if (post.shutter > 0) {
      this.mb.bind(); this.post.mblur.use().setAll({ uColor: src, uAux: this.resAux.tex[0], uTexel: [1 / this.W, 1 / this.H], uShutter: post.shutter, uMaxPx: this.W * 0.03 }); fullscreen();
      src = this.mb.tex[0];
    }
    this._sync('mblur');
    // bloom
    let s = src;
    for (let i = 0; i < this.down.length; i++) { const f = this.down[i]; f.bind(); this.post.down.use().setAll({ uSrc: s, uTexel: [1 / (i === 0 ? this.W : this.down[i - 1].w), 1 / (i === 0 ? this.H : this.down[i - 1].h)], uFirst: i === 0 ? 1 : 0, uKnee: post.bloomKnee ?? BLOOM_KNEE, uExpo: post.exposure }); fullscreen(); s = f.tex[0]; }
    let u = this.down[this.down.length - 1].tex[0];
    for (let i = this.down.length - 2; i >= 0; i--) { const f = this.up[i]; f.bind(); this.post.up.use().setAll({ uSrc: u, uBase: this.down[i].tex[0], uTexel: [1 / this.down[i + 1].w, 1 / this.down[i + 1].h], uMix: 1.0 }); fullscreen(); u = f.tex[0]; }
    this._sync('bloom');
    // final
    this.final.bind();
    this.post.final.use().setAll({
      uColor: src, uBloom: u, uOverlay: this.overlayTex, uExposure: post.exposure, uBloomMix: post.bloom ?? 0.012, uTime: t,
      uVignette: post.vignette ?? 0.25, uGrain: post.grain ?? 0.012, uLift: post.lift || [0, 0, 0], uGain: post.gain || [1, 1, 1], uSat: post.sat ?? 1.0, uFade: post.fade ?? 1.0, uRes: [this.W, this.H], uCA: post.ca ?? 0.0, uKnee: post.bloomKnee ?? BLOOM_KNEE, uBloomLevels: this.down.length,
    });
    fullscreen();
    this._sync('final');
    this.prev = C;
    return C;
  }
  // copy the finished frame to the visible canvas (default framebuffer), scaling if needed
  present(cw, ch) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.final.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, cw, ch, gl.COLOR_BUFFER_BIT, (cw === this.W && ch === this.H) ? gl.NEAREST : gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
  resize(W, H) {
    if (W === this.W && H === this.H) return;
    const del = (f) => f && f.dispose && f.dispose();
    [this.ms, this.resColor, this.resAux, this.mb, this.ds, this.final, ...this.down, ...this.up].forEach(del);
    this.W = W; this.H = PICTURE.H = H; this.ds = null;
    this.ms = new FBO(W, H, [HF(), HF()], 'rb', this.samples);
    this.resColor = new FBO(W, H, [HF()], null); this.resAux = new FBO(W, H, [HF()], null); this.mb = new FBO(W, H, [HF()], null);
    this.down = []; this.up = []; let w = W, h = H;
    for (let i = 0; i < 6; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); this.down.push(new FBO(w, h, [HF()], null)); this.up.push(new FBO(w, h, [HF()], null)); }
    this.final = new FBO(W, H, [{ internal: gl.RGBA8 }], null);
    this.overlayTex = texture(W, H, { internal: gl.RGBA8 });
    if (this.depthCopy) { this.depthCopy.dispose(); this.depthCopy = null; } this.sceneDepth = null;
    this.pixels = null; this.prev = null;
  }
  readPixels() {
    if (!this.pixels) this.pixels = new Uint8Array(this.W * this.H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.final.fb);
    gl.readPixels(0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, this.pixels);
    return this.pixels;
  }
  setOverlay(canvas) {
    gl.bindTexture(gl.TEXTURE_2D, this.overlayTex.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }
}
