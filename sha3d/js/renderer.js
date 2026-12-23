// forked from sfo3d@e3218d6 js/renderer.js
// sha3d: the camera may carry what only the film recorder uses (js/film/, never loaded by the app): jitter [x, y] in pixels, seed (0..1: turns the dither of wire fences from sub-frame to sub-frame), shadowFocus (three spheres
// {c, r} to put the shadow maps round instead of slices of the view), keepShadows (draw none, use the last ones), and R.film, an object whose
// finish(R, C, t, post) takes the picture over after the resolve and whose frame {i, n} says which sub-frame of how many this is (their samples of shadows and occlusion make one pattern). Without them nothing changes.
import { gl, Program, FBO, ShadowMaps, texture, fullscreen } from './gl.js';
import { m4, v3, clamp } from './math.js';
import { SKY_VIEW, SKY_VIEW_FS, SKY_BASE_FS, FS_VERT } from './shaders/common.js';
import { POST_VS, MBLUR_FS, DOWN_FS, UP_FS, FINAL_FS } from './shaders/post.js';
import { AO_MAX, AO_FS, AO_MIX_FS, AO_UP_FS } from './shaders/occlusion.js';
import { SKY_VS, SKY_FS, ENV_FS } from './shaders/env.js';
import { TO_RGB, airOf, skyTables, coefs, sunAt, skyLightOf, hazeGlow, ambientSH, lift } from './atmosphere.js';

const HF = () => ({ internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT });
const SHADOW_FS = `void main(){}`;

const SR = 0.265 * Math.PI / 180;   // half the width of the sun
const GOLDEN = Math.PI * (3 - Math.sqrt(5));   // the angle from one sample to the next in the patterns of shadows and occlusion
/** sunlight at the height camH through the air of env.air (js/atmosphere.js), 1 = above the air */
export function sunTransmittance(sunDir, air, camH = 30) { return sunAt(air, sunDir[1], camH); }
/** the disc of the sun as the camera sees it: radiance of its lower and its upper edge, [half width (rad), height / width, how far the air moves its edge (parts of the half width)] */
export function discOf(air, sunDir, sunI, share) {
  const el = Math.asin(sunDir[1]) / Math.PI * 180, sr = SR * 180 / Math.PI, q = el > -1 ? (lift(Math.max(el - sr, -0.6)) - lift(Math.max(el + sr, -0.4))) / (2 * sr) : 0, flat = Math.min(1, Math.max(0.7, 1 - q)), k = sunI * share / (Math.PI * SR * SR * 0.8);
  const at = (e) => sunAt(air, Math.sin((el + e * sr * flat) * Math.PI / 180)).map(v => Math.min(3e4, v * k)); return { uDiscLo: at(-0.7), uDiscHi: at(0.7), uDisc: [el > -1 ? SR : 0, flat, 0.004 + 0.035 * Math.exp(-Math.max(el, 0) / 1.6)] };
}

// The sun under clouds [inf]: `share` = the part of its direct light that is left by total cloud cover (eighths / 8, env.cover): up to 4/8 as
// before (1 - 0.55 x cover), then down to 1/4 under BKN (6/8) and next to nothing under OVC; `rain`: never more than this while it rains (the
// deck above the rain is closed, whatever the report's lowest layer says). `back`: the part of the light taken away beyond the old rule that
// comes back as sky light, colourless, so that the scene is flat but not dark.
export const CLOUD_SUN = { share: [[0, 1], [0.5, 0.725], [0.75, 0.25], [1, 0.04]], rain: 0.04, back: 0.6, src: 'inf' };
const GROUND = [0.20, 0.185, 0.155];   // what grass, concrete and asphalt send back, together [inf]
export function sunShare(env) {
  const c = env.cover ?? (env.cloud ? env.cloud[0] : 0), P = CLOUD_SUN.share; let i = 1; while (i < P.length - 1 && c > P[i][0]) i++;
  const f = P[i - 1][1] + (P[i][1] - P[i - 1][1]) * clamp((c - P[i - 1][0]) / (P[i][0] - P[i - 1][0]), 0, 1); return env.rain ? Math.min(f, CLOUD_SUN.rain) : f;
}
/** the sun's light for the scene and, for the tops of a deck seen from above, without the loss below it (js/shaders/env.js CLOUD_FS) */
export function sunLight(env, T) { const f = sunShare(env), c = 1 - 0.55 * (env.cloud ? env.cloud[0] : 0); return { sunColor: T.map(t => t * env.sunI * f), sunTop: T.map(t => t * env.sunI * Math.max(f, c)), lost: Math.max(0, c - f) }; }

// The clear sky's light (luminance of `skyUp` before the night floor) by the sun's elevation (deg, without refraction), worked out from js/atmosphere.js for a clear day.
// Between two refreshes of the sky (js/live/app.js SKY_STEP) followSky() scales the sky's light and its picture by it, so that at x60 a sunset has no steps.
const SKY_LUM = [[-9, 1.9e-5], [-8, 6.4e-5], [-7, 1.6e-4], [-6, 5.5e-4], [-5, 2.0e-3], [-4, 4.7e-3], [-3, 9.7e-3], [-2, 0.0198], [-1, 0.039], [0, 0.0586], [1, 0.08], [2, 0.105], [3, 0.133], [4, 0.161], [6, 0.214], [8, 0.259], [10, 0.303], [12, 0.334], [15, 0.387], [18, 0.415], [22, 0.476], [30, 0.534], [40, 0.589], [60, 0.672]];
// The night of this app is drawn in brighter units than its day (a floodlit apron would be 1 / 5,000 of a sunlit one, here it is 1 / 15). So that the twilight does not go black
// between the two, the light of the sky is taken into the units of the night step by step once the sun is down [inf]: factor by the sun's elevation (deg)
const TWILIGHT = [[-10, 90], [-9, 70], [-7, 22], [-5, 6], [-3, 2.4], [-1, 1], [0, 1]];
export function twilight(el) { let i = 1; while (i < TWILIGHT.length - 1 && el > TWILIGHT[i][0]) i++; const [a, b] = [TWILIGHT[i - 1], TWILIGHT[i]], u = clamp((el - a[0]) / (b[0] - a[0]), 0, 1); return Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * u); }
export function skyLum(el) { let i = 1; while (i < SKY_LUM.length - 1 && el > SKY_LUM[i][0]) i++; const [a, b] = [SKY_LUM[i - 1], SKY_LUM[i]], u = clamp((el - a[0]) / (b[0] - a[0]), 0, 1); return Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * u); }

export class Renderer {
  constructor(W, H, opts = {}) {
    this.W = W; this.H = H; this.samples = opts.msaa ?? 4; this.shadowRes = opts.shadowRes || 4096; this.softSun = !!opts.softSun;
    this.ms = new FBO(W, H, [HF(), HF()], 'rb', this.samples);
    this.resColor = new FBO(W, H, [HF()], null);
    this.resAux = new FBO(W, H, [HF()], null);
    this.mb = new FBO(W, H, [HF()], null);
    this.down = []; this.up = [];
    let w = W, h = H;
    for (let i = 0; i < 6; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); this.down.push(new FBO(w, h, [HF()], null)); this.up.push(new FBO(w, h, [HF()], null)); }
    this.final = new FBO(W, H, [{ internal: gl.RGBA8 }], null);
    this.shadowMaps = new ShadowMaps(this.shadowRes, 3);
    this.progs = {};
    this.post = {
      mblur: new Program(POST_VS, MBLUR_FS), down: new Program(POST_VS, DOWN_FS), up: new Program(POST_VS, UP_FS), final: new Program(POST_VS, FINAL_FS),
    };
    this.skyProg = new Program(SKY_VS, SKY_FS);
    this.overlayTex = texture(W, H, { internal: gl.RGBA8 });
    this.pixels = null;
    this.frameUniforms = {};
    this.prev = null;
  }
  addProgram(name, vs, fs, defines = {}) {
    if (this.softSun) defines = { ...defines, SOFT_SUN: 1 };   // (js/shaders/common.js: soft shadows are not even compiled on the small tiers)
    this.progs[name] = { main: new Program(vs, fs, defines), shadow: new Program(vs, SHADOW_FS, Object.assign({ SHADOW_PASS: 1 }, defines)) };
  }

  // --- the sky for one place of the sun: its picture, its reflection map and its light (js/atmosphere.js) ---
  setupSky(env) {
    const { sunDir, sunI } = env, air = env.air || (env.air = airOf({}));
    if (!this.skyBase) {
      this.skyView = new FBO(SKY_VIEW[0], SKY_VIEW[1], [HF()], null); this.skyBase = new FBO(512, 256, [HF()], null);
      this.skyPre = new Program(FS_VERT, SKY_VIEW_FS); this.baseProg = new Program(FS_VERT, SKY_BASE_FS);
      this.envProg = new Program(FS_VERT, ENV_FS);
      // env texture with mips
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA16F, 512, 256);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.envTex = { tex: t }; this.envFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.envFB);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    }
    const S = skyTables(air); if (this._airS !== S) {     // (the air has changed: its tables as pictures)
      this._airS = S; const up = (w, h, d) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, d); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return { tex: t }; };
      if (this._airT) for (const t of this._airT) gl.deleteTexture(t.tex); const c4 = new Float32Array(S.NM * S.NH * 4); for (let i = 0; i < S.NM * S.NH; i++) for (let k = 0; k < 3; k++) c4[i * 4 + k] = Math.min(6e4, S.col[i * 3 + k] / 1000);
      this._airT = [up(S.NM, S.NH, c4), up(S.psi.NU, S.psi.NY, S.psi.d)]; const K = coefs(air), row = (i) => K.map(k => k[i] * 1000); this._airU = { uColN: [S.NM, S.NH], uPsiN: [S.psi.NU, S.psi.NY], uKR: row(0), uKM: row(1), uKO: row(2), uSsa: air.A.ssa, uLobe: air.A.lobes.flat(), uToRGB: TO_RGB.flat(), uHazeH: air.H / 1000 };
    }
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    this.skyView.bind(); this.skyPre.use().setAll({ ...this._airU, uCol: this._airT[0], uPsi: this._airT[1], uSun: [sunDir[1], Math.sqrt(1 - sunDir[1] ** 2)], uSunI: sunI }); fullscreen();
    this.skyBase.bind(); this.baseProg.use().setAll({ uSkyView: this.skyView.tex[0], uSunDir: sunDir }); fullscreen();
    const Q = skyLightOf(S, sunDir[1]), up = Q.up.map(v => v * sunI);
    const T = sunTransmittance(sunDir, air, 30);
    const sunColor = T.map(t => t * sunI);
    const cloudCover = env.cloud ? env.cloud[0] : 0;
    // overcast: reduce direct, increase diffuse (CLOUD_SUN)
    const Su = sunLight(env, T), Y = 0.2126 * sunColor[0] + 0.7152 * sunColor[1] + 0.0722 * sunColor[2], back = CLOUD_SUN.back * Su.lost * Y * Math.max(sunDir[1], 0) / Math.PI, g1 = 1 + 0.3 * cloudCover;
    const skyUp = up.map(v => v * g1 + back), ground = skyUp.map((v, k) => GROUND[k] * (v + Su.sunColor[k] * Math.max(sunDir[1], 0) / Math.PI));   // (what grass and concrete send back up)
    const sh = ambientSH(Q.rays, sunDir[0], sunDir[2], sunI * g1, back, ground);
    this.light = { sunDir, sunColor: Su.sunColor, sunTop: Su.sunTop, skyUp, ground, sh, skyHorizon: [0, 1, 2].map(k => sh[k] + 0.5 * sh[15 + k]) };   // (skyHorizon: an upright surface, the mean of all directions)
    this.light.found = { up: skyUp, hz: this.light.skyHorizon, ground, sh }; env.skyGain = 1; this.sunLook(env);
    // env compose
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.envFB); gl.viewport(0, 0, 512, 256);
    this.envProg.use();
    this.setLightUniforms(this.envProg, env);
    this.envProg.setAll({ uSkyBase: this.skyBase.tex[0], uRefPos: env.refPos || [0, 50, 0], uGroundCol: ground });
    fullscreen();
    gl.bindTexture(gl.TEXTURE_2D, this.envTex.tex); gl.generateMipmap(gl.TEXTURE_2D);
    const G = hazeGlow(S, sunDir[1]), row = this._glow ||= new Float32Array(2048), a0 = Math.atan2(sunDir[0], -sunDir[2]); for (let x = 0; x < 512; x++) { let a = Math.abs((x + 0.5) / 512 * 2 * Math.PI - Math.PI - a0); if (a > Math.PI) a = 2 * Math.PI - a; const q = Math.min(G.length - 1.001, Math.sqrt(a / Math.PI) * (G.length - 1)), i = Math.floor(q); for (let k = 0; k < 3; k++) row[x * 4 + k] = (G[i][k] + (G[i + 1][k] - G[i][k]) * (q - i)) * sunI * g1 + back; row[x * 4 + 3] = 1; }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 255, 512, 1, gl.RGBA, gl.FLOAT, row);
    this.env = env;
  }
  /** what only the sky shows of the sun: its disc and its light on the high ice clouds (called whenever the sun has moved) */
  sunLook(env) { const L = this.light, f = sunShare(env); this._disc = { ...discOf(env.air, L.sunDir, env.sunI, f), uSunHigh: sunAt(env.air, L.sunDir[1], 9000).map(v => v * env.sunI * f) }; }
  /** the sky's light for the sun's elevation `el` now (deg), from what setupSky found at `el0`; `floor`: {up, hz, ground}, the least of each */
  followSky(el, el0, floor) {
    const L = this.light, B = L.found, g = this.env.skyGain = skyLum(el) * twilight(el) / (skyLum(el0) * twilight(el0)), k = (v, f) => v.map((x, i) => Math.max(x * g, f[i]));
    L.skyUp = k(B.up, floor.up); L.skyHorizon = k(B.hz, floor.hz); L.ground = k(B.ground, floor.ground); this.sunLook(this.env);
    const sh = L.sh = B.sh.map(v => v * g); for (let i = 0; i < 3; i++) { const u = L.skyUp[i] - B.up[i] * g, d = L.ground[i] - B.ground[i] * g; sh[i] += (u + d) / 2; sh[6 + i] += (u - d) / 2; }   // (the least light of the night: from above and from below)
  }
  setLightUniforms(p, env) {
    const L = this.light;
    p.setAll({
      uSkyGain: env.skyGain ?? 1,
      uSunDir: L.sunDir, uSunColor: L.sunColor, uSkyUp: L.skyUp, uSkyHorizon: L.skyHorizon, uGroundBounce: L.ground,
      uSkyTex: this.envTex, uNoise: env.noiseTex, uFog: env.fog, uAirB: env.air.rgb, uAirH: env.air.top, uSH: L.sh, uCityAir: (this.extraCommon && this.extraCommon.uCityAir) || [0, 0, 0], uCloud: env.cloud, uCloudWind: env.cloudWind, uCloudTex: env.cloudTex, uTime: env.time || 0,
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
    const projNear = m4.perspective(cam.fov, aspect, cam.near, cam.split * 1.08);
    const projFar = m4.perspective(cam.fov, aspect, cam.split, cam.far);
    if (cam.jitter) for (const P of [projNear, projFar]) { P[8] -= 2 * cam.jitter[0] / this.W; P[9] -= 2 * cam.jitter[1] / this.H; }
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
    if (C.shadowFocus) {
      const F = C.shadowFocus, o = F.map(s => this.cascadeAt(s.c, s.r, res, L, 1e6)), [a, b] = F, far = this.farThings(), top = Math.max(far, a.r + 10);
      // soft shadows: map 0 ends `top` metres towards the sun, so that a terminal cannot hide what stands between it and the subject; the shader asks map 1 for what lies beyond (js/shaders/common.js)
      if (this.softSun && v3.dist(a.c, b.c) + a.r < b.r && 1.5 * o[1].texel < 2 * SR * far) { o[0] = this.cascadeAt(a.c, a.r, res, L, 1e6, top); o[0].cut = (o[1].top - v3.dot(a.c, L) - top + v3.dot(b.c, L)) / o[1].range; }
      return o;
    }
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
      out.push(this.cascadeAt(c, Math.ceil(r), res, L, d1));
      prev = d1;
    }
    return out;
  }
  /** from how many metres on a thing is "far" for the soft shadows: beyond the next stand when the sun is low, 40 m by day */
  farThings() { return clamp(0.3 * 12 / Math.max(this.light.sunDir[1], 0.01), 40, 100); }
  /** the shadow map of a sphere (centre c, radius r), snapped to its own texels; top: how far it reaches towards the sun */
  cascadeAt(c, r, res, L, far, top = Math.max(r, 3000) + 1500) {
      // light basis
      const lz = L; const lx = v3.norm(v3.cross([0, 1, 0.001], lz)); const ly = v3.cross(lz, lx);
      const texel = 2 * r / res;
      // snap center in light space
      let cx = v3.dot(c, lx), cy = v3.dot(c, ly), cz = v3.dot(c, lz);
      cx = Math.floor(cx / texel) * texel; cy = Math.floor(cy / texel) * texel;
      const depthR = Math.max(r, 3000);
      const view = new Float32Array([lx[0], ly[0], lz[0], 0, lx[1], ly[1], lz[1], 0, lx[2], ly[2], lz[2], 0, -cx, -cy, -cz, 1]);
      const proj = m4.ortho(-r, r, -r, r, -top, depthR);
      return { vp: m4.mul(proj, view), texel, far, top, range: top + depthR };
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
      if (it.blend === 'add') { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); }
      else if (it.blend === 'alpha') { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); }
      else if (it.blend === 'light') { gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ONE); gl.depthMask(false); }   // (dst x (1 + src): js/shaders/objects.js LAMP)
      if (it.polyOffset && passName !== 'shadow') { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(it.polyOffset[0], it.polyOffset[1]); }
      if (it.noCull) gl.disable(gl.CULL_FACE);
      it.mesh.draw();
      if (it.noCull) { if (this.cull) gl.enable(gl.CULL_FACE); }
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
    const C = this.computeCamera(camIn); this.curCam = C;
    this._frameId = (this._frameId || 0) + 1; this._cur = this._cur || new Map();
    this.env.time = t;
    const prev = this.prev || C;
    // shadows
    C.shadowFocus = camIn.shadowFocus || null; const splits = C.shadowFocus ? [1e6, 1e6, 1e6] : camIn.shadowSplits || [120, 700, 3500];
    const keep = camIn.keepShadows && this._cas, cas = this._cas = keep ? this._cas : this.computeCascades(C, splits);
    this.frameUniforms.common = Object.assign({ uPrevCamPos: prev.pos, uTime: t }, this.extraCommon || {});
    const q = this.film && this.film.frame, sub = q ? [q.i, q.n] : [0, 1];   // (film: which sub-frame of how many; all of them together make one pattern of samples)
    this.frameUniforms.shadow = {
      uShadowMap: this.shadowMaps, uShadowZ: this.shadowMaps,
      uShadowMat0: cas[0].vp, uShadowMat1: cas[1].vp, uShadowMat2: cas[2].vp, uShadowSplits: splits, uShadowTexel: cas.map(c => c.texel), uShadowRes: this.shadowRes, uShadowRange: cas.map(c => c.range), uShadowSoft: [this.softSun ? SR : 0, camIn.seed || 0, sub[0], sub[1]], uShadowSpin: [Math.cos(sub[1] * GOLDEN), Math.sin(sub[1] * GOLDEN), -sub[0] * GOLDEN, 2 * SR * clamp(12 / Math.max(this.light.sunDir[1], 0.01), 40, 500)], uShadowCut: cas[0].cut || 0,
    };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); this.cull = true;
    if (!keep) for (let i = 0; i < 3; i++) {
      this.shadowMaps.bind(i); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2.0);
      this.frameUniforms.common.uPrevViewProj = cas[i].vp;
      const planes = this.frustumPlanes(cas[i].vp);
      gl.disable(gl.CULL_FACE);
      this.drawItems(scene.items, 'shadow', cas[i].vp, [0, 0, 0], planes, it => it.castShadow && (!it.shadowMaxCascade || i < it.shadowMaxCascade));
      gl.enable(gl.CULL_FACE);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    this._sync('shadow');
    this._frameId++;
    // main passes
    this.ms.bind();
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]); gl.clearBufferfv(gl.COLOR, 1, [60000, 0, 0, 1]);
    const prevP = m4.perspective(prev.fov, C.aspect, C.near, C.far); if (camIn.jitter) { prevP[8] -= 2 * camIn.jitter[0] / this.W; prevP[9] -= 2 * camIn.jitter[1] / this.H; }
    const prevVP = m4.mul(prevP, prev.view);   // (with the zoom of that frame and the jitter of this one: the motion vectors hold real motion only)
    this.frameUniforms.common.uPrevViewProj = prevVP;
    // far range
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const planesFar = this.frustumPlanes(C.vpFar);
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
    this.skyProg.setAll({ uInvViewProj: invVP, uPrevViewProj: prevVP, uCamPos: C.pos, uSkyView: this.skyView.tex[0], ...this._disc, uTime: t, uSkyClouds: this.env.slab ? 0 : 1 });
    fullscreen();
    gl.depthMask(true);
    this.curRange = [C.split * 1.08, 1e9];   // (the near pass draws, and covers, everything up to split x 1.08: clouds cut at split left a dark line there)
    { const fb = scene.items.filter(it => it.blend && it.bothPasses).map(it => ({ it, key: it.sortKey(C.pos) })).sort((a, b) => b.key - a.key).map(o => o.it);
      this.drawItems(fb, 'main', C.vpFar, C.pos, planesFar, () => true); }
    this._sync('far+sky');
    // near range
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this._frameId++;
    const planesNear = this.frustumPlanes(C.vpNear);
    this.drawItems(scene.items, 'main', C.vpNear, C.pos, planesNear, it => !it.blend && distMin(it.bbox) < C.split * 1.08);
    this.curRange = [0, C.split * 1.08];
    const blended = scene.items.filter(it => !!it.blend).map(it => ({ it, key: it.sortKey ? it.sortKey(C.pos) : -1e9 })).sort((a, b) => b.key - a.key).map(o => o.it);
    this.drawItems(blended, 'main', C.vpNear, C.pos, planesNear, it => !it.farOnly && !(this.softSun && it.late) && distMin(it.bbox) < C.split * 1.08);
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
    if (this.softSun) {
      this.occlude(C, sub);
      // smoke comes last: the shade of folds and of the ground under the wheels does not lie on it (it turned smoke orange), and it reads how far away the things are, for a soft edge where it meets them
      if (blended.some(it => it.late)) { this.resColor.bind(); this.drawItems(blended, 'main', C.vpNear, C.pos, planesNear, it => !!it.late); gl.disable(gl.CULL_FACE); }
    }
    if (this.film) { this.film.finish(this, C, t, post); this.prev = C; return C; }
    // motion blur
    let src = this.resColor.tex[0];
    if (post.shutter > 0) {
      this.mb.bind(); this.post.mblur.use().setAll({ uColor: this.resColor.tex[0], uAux: this.resAux.tex[0], uTexel: [1 / this.W, 1 / this.H], uShutter: post.shutter, uMaxPx: this.W * 0.03 }); fullscreen();
      src = this.mb.tex[0];
    }
    this._sync('mblur');
    // bloom
    let s = src;
    for (let i = 0; i < this.down.length; i++) { const f = this.down[i]; f.bind(); this.post.down.use().setAll({ uSrc: s, uTexel: [1 / (i === 0 ? this.W : this.down[i - 1].w), 1 / (i === 0 ? this.H : this.down[i - 1].h)], uFirst: i === 0 ? 1 : 0 }); fullscreen(); s = f.tex[0]; }
    let u = this.down[this.down.length - 1].tex[0];
    for (let i = this.down.length - 2; i >= 0; i--) { const f = this.up[i]; f.bind(); this.post.up.use().setAll({ uSrc: u, uBase: this.down[i].tex[0], uTexel: [1 / this.down[i + 1].w, 1 / this.down[i + 1].h], uMix: 1.0 }); fullscreen(); u = f.tex[0]; }
    this._sync('bloom');
    // final
    this.final.bind();
    this.post.final.use().setAll({
      uColor: src, uBloom: u, uOverlay: this.overlayTex, uExposure: post.exposure, uExposureLo: post.exposureLo ?? post.exposure, uBloomMix: post.bloom ?? 0.012, uTime: t,
      uVignette: post.vignette ?? 0.25, uGrain: post.grain ?? 0.012, uLift: post.lift || [0, 0, 0], uGain: post.gain || [1, 1, 1], uSat: post.sat ?? 1.0, uFade: post.fade ?? 1.0, uRes: [this.W, this.H],
    });
    fullscreen();
    this._sync('final');
    this.prev = C;
    return C;
  }
  /** less light from the sky in folds, under things and under the aircraft near the camera (js/shaders/occlusion.js), multiplied into the resolved picture; `this.grounded(camPos)` lists those aircraft */
  occlude(C, sub) {
    if (!this.post.ao) { this.post.ao = new Program(POST_VS, AO_FS); this.post.aoMix = new Program(POST_VS, AO_MIX_FS); this.post.aoUp = new Program(POST_VS, AO_UP_FS); }
    const w = (this.W + 1) >> 1, h = (this.H + 1) >> 1; if (!this.ao || this.ao.w !== w || this.ao.h !== h) { if (this.ao) { this.ao.dispose(); this.ao2.dispose(); } this.ao = new FBO(w, h, [{ ...HF(), nearest: true }], null); this.ao2 = new FBO(w, h, [{ ...HF(), nearest: true }], null); }
    const tanY = Math.tan(C.fov / 2), right = v3.norm(v3.cross(C.dir, C.up)), A = this._aoA ||= new Float32Array(16 * AO_MAX), L = this.grounded ? this.grounded(C.pos) : []; let n = 0;
    for (const a of L) { if (n >= AO_MAX) break; A.set([a.nose[0], a.axisY, a.nose[2], a.len, a.fwd[0], a.fwd[1], a.r, a.half, a.le, a.rootC, a.tipC, a.sweep, a.wingY, a.engZ, a.engX, a.engR], 16 * n++); }
    const cam = { uAux: this.resAux.tex[0], uRes: [this.W, this.H], uTan: [tanY * C.aspect, tanY] };
    this.ao.bind(); this.post.ao.use().setAll({ ...cam, uCamPos: C.pos, uDir: C.dir, uRight: right, uUp: v3.cross(right, C.dir), uSub: sub, uGroundY: (this.extraCommon && this.extraCommon.uGroundY) || 0, uZenith: 0.5 + 0.5 * clamp(this.light.sunDir[1] / 0.35, 0, 1), uN: n, uA: A }); fullscreen();
    this.ao2.bind(); this.post.aoMix.use().setAll({ uAo: this.ao.tex[0] }); fullscreen();
    this.resColor.bind(); gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); this.post.aoUp.use().setAll({ ...cam, uAo: this.ao2.tex[0], uBounce: this.light.ground.map((g, k) => clamp(0.4 * g / Math.max(this.light.skyUp[k], 1e-5), 0, 0.6)) }); fullscreen(); gl.disable(gl.BLEND); this._sync('ao');
  }
  // copy the finished frame to the visible canvas (default framebuffer), scaling if needed
  present(cw, ch) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.final.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, cw, ch, gl.COLOR_BUFFER_BIT, (cw === this.W && ch === this.H) ? gl.NEAREST : gl.LINEAR);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
  resize(W, H, samples = this.samples) {
    if (W === this.W && H === this.H && samples === this.samples) return; this.samples = samples;
    const del = (f) => f && f.dispose && f.dispose();
    [this.ms, this.resColor, this.resAux, this.mb, this.final, ...this.down, ...this.up].forEach(del);
    this.W = W; this.H = H;
    this.ms = new FBO(W, H, [HF(), HF()], 'rb', this.samples);
    this.resColor = new FBO(W, H, [HF()], null); this.resAux = new FBO(W, H, [HF()], null); this.mb = new FBO(W, H, [HF()], null);
    this.down = []; this.up = []; let w = W, h = H;
    for (let i = 0; i < 6; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); this.down.push(new FBO(w, h, [HF()], null)); this.up.push(new FBO(w, h, [HF()], null)); }
    this.final = new FBO(W, H, [{ internal: gl.RGBA8 }], null);
    this.overlayTex = texture(W, H, { internal: gl.RGBA8 });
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
