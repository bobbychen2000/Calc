// SHA Live 3D film recorder: what happens to a picture after the scene is drawn (js/renderer.js calls R.film.finish instead of its own post
// passes). Loaded by js/film/film.js only. One film frame is made of n sub-frames; each goes through lens blur and motion blur over its own share of the
// open shutter and is added up in linear light; the last one closes the frame: glare, grade, tone curve, vignette, grain.
//   film.frame = {i, n, shutter (0..1: the part of the time since the last drawn sub-frame that this one is exposed for), blur, focus (m), exposure, flare, grade, sun: {uv, vis}, seed}
// Motion blur after McGuire et al. 2012 ("A Reconstruction Filter for Plausible Motion Blur"): the largest motion of a neighbourhood decides the
// direction, depth and speed of both pixels decide what may smear over what, so a sharp aircraft gets no halo from the ground that streaks behind it.
// Lens blur: every pixel gathers the neighbours whose disc reaches it (disc = thin lens, |1 - focus / distance|); what lies behind a pixel cannot spread
// over it, what lies in front does.
import { gl, Program, FBO, fullscreen } from '../gl.js';
import { POST_VS } from '../shaders/post.js';

const HF = () => ({ internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }), HN = () => ({ ...HF(), nearest: true });
const HASH = `float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

// motion of the sub-frame in pixels (never more than uMax), distance; anything that is not a number stands still
const VEL_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uAux; uniform vec2 uRes; uniform float uShutter; uniform float uMax;
void main(){ vec4 a = texelFetch(uAux, ivec2(gl_FragCoord.xy), 0); vec2 v = a.gb * uRes * uShutter; float l = length(v); if (!(l >= 0.0 && l < 1e6)) { v = vec2(0.0); l = 0.0; } if (l > uMax) { v *= uMax / l; l = uMax; } o = vec4(v, clamp(a.r, 0.05, 60000.0), l); }`;
const TILE_FS = `out vec4 o; uniform sampler2D uSrc; uniform ivec2 uDir; uniform int uK;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), s = textureSize(uSrc, 0) - 1; ivec2 b = uDir.x == 1 ? ivec2(p.x * uK, p.y) : ivec2(p.x, p.y * uK); vec4 m = vec4(0.0);
  for (int i = 0; i < uK; i++) { vec4 c = texelFetch(uSrc, min(b + uDir * i, s), 0); if (c.w > m.w) m = c; } o = m; }`;
const NEIGH_FS = `out vec4 o; uniform sampler2D uSrc;
void main(){ ivec2 p = ivec2(gl_FragCoord.xy), s = textureSize(uSrc, 0) - 1; vec4 m = vec4(0.0); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec4 c = texelFetch(uSrc, clamp(p + ivec2(i, j), ivec2(0), s), 0); if (c.w > m.w) m = c; } o = m; }`;
const MB_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uColor; uniform sampler2D uVel; uniform sampler2D uNeigh; uniform vec2 uRes; uniform int uK; uniform int uTaps; uniform float uSeed;
${HASH}
float cone(float d, float v){ return clamp(1.0 - d / max(v, 1e-3), 0.0, 1.0); }
float cyl(float d, float v){ return 1.0 - smoothstep(0.95 * v, 1.05 * v + 1e-3, d); }
float nearer(float a, float b){ return clamp(1.0 - (a - b) / max(0.03 * min(a, b), 0.05), 0.0, 1.0); }   // 1: a is not behind b
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 cx = texelFetch(uColor, p, 0); vec4 n = texelFetch(uNeigh, p / uK, 0); if (n.w < 0.75) { o = cx; return; }
  vec4 vx = texelFetch(uVel, p, 0); float lx = max(0.5 * vx.w, 0.25), j = ign(gl_FragCoord.xy + uSeed * 5.588238) - 0.5; ivec2 hi = ivec2(uRes) - 1;
  // half the taps along the largest motion around, half along the pixel's own (Guertin 2014): what turns or moves against the rest keeps its own direction
  float w = 1.0 / lx, sw = w; vec3 s = cx.rgb * w; bool own = vx.w > 0.75;
  for (int i = 0; i < uTaps; i++) {
    float t = (float(i) + 0.5 + j) / float(uTaps) - 0.5; vec2 dir = own && (i & 1) == 1 ? vx.xy : n.xy; vec2 off = dir * t; ivec2 q = clamp(ivec2(floor(gl_FragCoord.xy + off)), ivec2(0), hi);   // (also where it is the pixel itself: left out, a short blur is a comb)
    vec4 vy = texelFetch(uVel, q, 0); float d = length(off), ly = max(0.5 * vy.w, 0.25), f = nearer(vy.z, vx.z), b = nearer(vx.z, vy.z);
    float a = f * cone(d, ly) + b * cone(d, lx) + cyl(d, ly) * cyl(d, lx) * 2.0; s += texelFetch(uColor, q, 0).rgb * a; sw += a;
  }
  o = vec4(s / sw, 1.0);
}`;

// the disc of a distance in pixels (radius); half-size colour that prefers what is blurred, with its disc radius
const COC = `uniform float uFocus; uniform float uDisc; float coc(float d){ float c = uDisc * (1.0 - uFocus / max(d, 0.05)); return clamp(abs(c), 0.0, uDisc * 1.6); }`;
const HALF_FS = `layout(location=0) out vec4 o; layout(location=1) out vec4 oD; uniform sampler2D uColor; uniform sampler2D uAux; ${COC}
void main(){ ivec2 p = ivec2(gl_FragCoord.xy) * 2, s = textureSize(uColor, 0) - 1; vec4 c = vec4(0.0); float dm = 0.0, cm = -1.0; for (int k = 0; k < 4; k++) { ivec2 q = min(p + ivec2(k & 1, k >> 1), s); float d = clamp(texelFetch(uAux, q, 0).r, 0.05, 60000.0), r = coc(d), w = 0.02 + r * r; c += vec4(min(texelFetch(uColor, q, 0).rgb, vec3(2000.0)) * w, w); if (r > cm) { cm = r; dm = d; } } o = vec4(c.rgb / c.w, cm); oD = vec4(dm, cm, 0.0, dm < uFocus ? cm : 0.0); }`;   // (w: the disc of what lies nearer than the focus, for the tiles)
const DOF_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uColor; uniform sampler2D uAux; uniform sampler2D uHalf; uniform sampler2D uHalfD; uniform sampler2D uNear; uniform int uK; uniform vec2 uRes; uniform int uTaps; uniform float uSeed; ${COC}
${HASH}
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy), hs = textureSize(uHalf, 0) - 1; vec3 cx = texelFetch(uColor, p, 0).rgb; float dx = clamp(texelFetch(uAux, p, 0).r, 0.05, 60000.0), rx = coc(dx), R = max(rx, texelFetch(uNear, p / 2 / uK, 0).w); if (R < 0.6) { o = vec4(cx, 1.0); return; } R += 1.0;   // (what lies behind cannot spread over the pixel: only its own disc and the discs in front of it count)
  float area = R * R / float(uTaps), own = min(1.0, area / max(rx * rx, 1.0)); vec3 s = cx * max(own, step(rx, 1.0)), nr = vec3(0.0); float sw = max(own, step(rx, 1.0)), nw = 0.0, rot = uSeed * 2.399963 * 0.618, jt = ign(gl_FragCoord.xy + uSeed * 5.588238) * 6.2831853;
  for (int i = 0; i < uTaps; i++) {
    float r = R * sqrt((float(i) + 0.2 + 0.8 * fract(uSeed * 0.754878)) / float(uTaps)), a = float(i) * 2.399963 + rot + jt; ivec2 h = clamp(ivec2((gl_FragCoord.xy + r * vec2(cos(a), sin(a))) * 0.5), ivec2(0), hs);
    vec2 D = texelFetch(uHalfD, h, 0).xy; bool front = D.x < dx * 0.97 - 0.05 && D.y > rx + 0.75; float ry = D.x > dx ? min(D.y, rx) : D.y; if (ry < 1.0) continue; float m = smoothstep(r - 1.0, r + 1.0, ry) * area / (ry * ry); if (m <= 0.0) continue; vec3 c = texelFetch(uHalf, h, 0).rgb;
    if (front) { nr += c * m; nw += m; } else { s += c * m; sw += m; }
  }
  vec3 c = s / sw; if (nw > 0.0) c = mix(c, nr / nw, clamp(nw, 0.0, 1.0)); o = vec4(c, 1.0);
}`;
// a sub-frame is added to the picture. Drawn smaller than the picture (uScale < 1), every one of its pixels counts at the place it was looking at: the sub-pixel
// offsets of the sub-frames then add up to more detail than one of them has (gaussian weights, sigma 0.47 of a picture pixel; the weights are divided out at the end)
const ADD_FS = `out vec4 o; uniform sampler2D uColor; uniform float uW, uScale; uniform vec2 uJit;
vec3 ok(ivec2 q){ vec3 c = texelFetch(uColor, q, 0).rgb; if (!(dot(c, vec3(1.0)) < 1e6)) c = vec3(0.0); return min(c, vec3(3000.0)); }
void main(){
  if (uScale > 0.999) { o = vec4(ok(ivec2(gl_FragCoord.xy)) * uW, uW); return; }
  vec2 u = gl_FragCoord.xy * uScale + uJit; ivec2 b = ivec2(floor(u)), hi = textureSize(uColor, 0) - 1; vec4 s = vec4(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { ivec2 q = b + ivec2(i, j); vec2 d = (vec2(q) + 0.5 - u) / uScale; float w = exp(-2.26 * dot(d, d)); s += vec4(ok(clamp(q, ivec2(0), hi)), 1.0) * w; }
  o = s * uW;
}`;
// how much of the sun's disc is in the clear (0..1), one pixel
const SUNVIS_FS = `out vec4 o; uniform sampler2D uAux; uniform vec2 uSun; uniform vec2 uSunR; uniform float uW;
void main(){ float s = 0.0; for (int i = 0; i < 48; i++) { float r = sqrt((float(i) + 0.5) / 48.0), a = float(i) * 2.399963; vec2 q = uSun + uSunR * r * vec2(cos(a), sin(a)); if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)))) s += step(50000.0, textureLod(uAux, q, 0.0).r); else s += 1.0; } o = vec4(s / 48.0 * uW); }`;

const FILM_FS = `in vec2 vUV; out vec4 o; uniform sampler2D uColor; uniform sampler2D uBloom; uniform sampler2D uVis; uniform vec2 uRes;
uniform float uExposure, uBloomMix, uVignette, uGrain, uSeed, uContrast, uSat, uShoulder, uFlare; uniform vec3 uBalance, uShadowTint, uHighTint, uSunCol; uniform vec2 uSun; uniform float uToe, uSharp;
vec3 pic(vec2 uv){ vec4 c = texture(uColor, uv); return c.rgb / max(c.a, 1e-4); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// scene light -> display light: a power curve that keeps 0.18 at 0.18 and bends over a long shoulder to white at uShoulder
vec3 tone(vec3 c){ const float g = 0.18; vec3 x = pow(max(c, vec3(1e-7)) / g, vec3(uContrast)); float w = pow(uShoulder / g, uContrast), b = w * (1.0 - g) / (g * w - 1.0); return g * (1.0 + b) * x / (x + b); }
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 uv = vUV, dc = uv - 0.5; float asp = uRes.x / uRes.y, r2 = dot(dc * vec2(asp, 1.0), dc * vec2(asp, 1.0)) / (0.25 * (asp * asp + 1.0));
  vec3 col = pic(uv); vec2 px = 1.0 / uRes;
  if (uSharp > 0.0) { vec3 a = pic(uv + vec2(px.x, 0.0)), b = pic(uv - vec2(px.x, 0.0)), c = pic(uv + vec2(0.0, px.y)), d = pic(uv - vec2(0.0, px.y)); vec3 lo = min(col, min(min(a, b), min(c, d))), hi = max(col, max(max(a, b), max(c, d))); col = clamp(col + (col - 0.25 * (a + b + c + d)) * uSharp, lo, hi); }   // (never beyond its neighbours: no halos)
  vec3 bl = texture(uBloom, uv).rgb; col += bl * uBloomMix;
  if (uFlare > 0.0) {   // the veil round the sun and two faint reflections in the lens, by how much of its disc is seen
    float vis = texelFetch(uVis, ivec2(0), 0).r; vec2 d = (uv - uSun) * vec2(asp, 1.0); float q = dot(d, d);
    vec3 v = uSunCol * (0.010 / (q + 0.010) * 0.55 + exp(-q * 5.0) * 0.12); vec2 m = vec2(0.5) - (uSun - 0.5);
    for (int i = 0; i < 2; i++) { vec2 g = mix(vec2(0.5), m, i == 0 ? 0.45 : 1.15); float e = length((uv - g) * vec2(asp, 1.0)) / (i == 0 ? 0.035 : 0.09); v += uSunCol * (i == 0 ? vec3(0.5, 0.9, 0.7) : vec3(0.9, 0.55, 0.45)) * 0.018 * smoothstep(1.0, 0.8, e) * (0.6 + 0.4 * e); }
    col += v * vis * uFlare;
  }
  col *= uExposure * uBalance * (1.0 - uVignette * smoothstep(0.1, 1.05, r2));
  col += uToe * 0.18 * exp(-lum(col) * 40.0) * uShadowTint;                                                       // open shadows: a little of the sky's colour
  float l = lum(col); vec3 pc = tone(col); float pl = tone(vec3(l)).x; vec3 hue = col * (pl / max(l, 1e-6)); col = mix(hue, pc, clamp(0.55 + pl * 0.45, 0.0, 1.0));   // (between a curve per channel, which bleaches, and one for the brightness, which keeps the hue)
  float y = lum(col); col = mix(vec3(y), col, uSat * mix(1.0, 0.86, smoothstep(0.75, 1.0, y))); col *= mix(uShadowTint, uHighTint, smoothstep(0.0, 0.55, y));
  col = max(col, 0.0); col = min(col, 0.88) + 0.12 * (1.0 - exp(-max(col - 0.88, 0.0) / 0.12));                            // (no channel runs into its end: a yellow sky keeps its gradient)
  col = toSRGB(col); vec2 gp = gl_FragCoord.xy + vec2(mod(uSeed, 61.0) * 37.0, mod(uSeed, 53.0) * 71.0); float g = hash12(gp) + hash12(gp + 191.7) - 1.0, ys = lum(col); col += g * uGrain * (0.35 + 1.3 * sqrt(max(ys * (1.0 - ys), 0.0))); col += (hash12(gp * 1.37 + 17.0) - 0.5) / 255.0;
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// balance: white balance; contrast: slope of the curve at mid grey; shoulder: the scene light (18 % grey = 0.18) that becomes white; toe: light added to the deepest shadows
export const GRADES = {
  day: { balance: [1.02, 1.0, 0.975], contrast: 1.42, shoulder: 9, sat: 1.12, toe: 0.02, shadow: [0.985, 1.0, 1.03], high: [1.015, 1.0, 0.985], ev: 0 },
  sunset: { balance: [1.03, 1.0, 0.96], contrast: 1.4, shoulder: 12, sat: 1.14, toe: 0.03, shadow: [0.975, 0.995, 1.05], high: [1.025, 1.0, 0.965], ev: 1.0 },
  dusk: { balance: [1.0, 1.0, 1.0], contrast: 1.36, shoulder: 12, sat: 1.1, toe: 0.04, shadow: [0.96, 0.99, 1.07], high: [1.03, 1.0, 0.95], ev: 1.3 },
};

export class FilmPost {
  constructor(R, opts = {}) {
    this.R = R; this.opts = { taps: 9, dofTaps: 56, vignette: 0.2, grain: 0.014, bloom: 0.010, sharp: 0.35, ...opts }; const P = (fs) => new Program(POST_VS, fs);
    this.p = { vel: P(VEL_FS), tile: P(TILE_FS), neigh: P(NEIGH_FS), mb: P(MB_FS), half: P(HALF_FS), dof: P(DOF_FS), add: P(ADD_FS), vis: P(SUNVIS_FS), film: P(FILM_FS) };
    this.vis = new FBO(1, 1, [HN()], null); this.frame = null; this.W = 0; this.OW = opts.OW || 0; this.OH = opts.OH || 0; this.scale = opts.scale || 1;
  }
  size() {
    const { W, H } = this.R; if (W === this.W && H === this.H) return; for (const k of ['vel', 'tx', 'ty', 'tn', 'mb', 'dx', 'dy', 'dn', 'half', 'dof', 'acc', 'out']) if (this[k]) this[k].dispose(); this.W = W; this.H = H; this.K = Math.max(8, Math.round(W / 64));
    const c = (a) => Math.ceil(a / this.K); this.vel = new FBO(W, H, [HN()], null); this.tx = new FBO(c(W), H, [HN()], null); this.ty = new FBO(c(W), c(H), [HN()], null); this.tn = new FBO(c(W), c(H), [HN()], null); this.mb = new FBO(W, H, [HF()], null);
    this.half = new FBO((W + 1) >> 1, (H + 1) >> 1, [HN(), HN()], null); this.dof = new FBO(W, H, [HF()], null); this.KD = Math.ceil(0.02 * 1.6 * H / 2) + 2; { const h = this.half, c = (a) => Math.ceil(a / this.KD); this.dx = new FBO(c(h.w), h.h, [HN()], null); this.dy = new FBO(c(h.w), c(h.h), [HN()], null); this.dn = new FBO(c(h.w), c(h.h), [HN()], null); } this.acc = new FBO(this.OW || W, this.OH || H, [HF()], null); this.out = new FBO(this.OW || W, this.OH || H, [{ internal: gl.RGBA8 }], null);
  }
  finish(R, C, t, post) {
    this.size(); const F = this.frame, p = this.p, res = [R.W, R.H]; let src = R.resColor.tex[0]; const aux = R.resAux.tex[0], n = F.n || 1; gl.disable(gl.BLEND);
    const disc = F.blur * 0.02 * R.H, tile = (src, k) => { this.dx.bind(); p.tile.use().setAll({ uSrc: src, uK: k }); gl.uniform2i(p.tile.u.uDir.loc, 1, 0); fullscreen(); this.dy.bind(); p.tile.use().setAll({ uSrc: this.dx.tex[0], uK: k }); gl.uniform2i(p.tile.u.uDir.loc, 0, 1); fullscreen(); this.dn.bind(); p.neigh.use().setAll({ uSrc: this.dy.tex[0] }); fullscreen(); };   // blur 1: the far background as discs of 4 % of the picture's height
    if (disc > 0.6) {
      const lens = { uFocus: F.focus, uDisc: disc }; this.half.bind(); p.half.use().setAll({ uColor: src, uAux: aux, ...lens }); fullscreen(); tile(this.half.tex[1], this.KD);
      this.dof.bind(); p.dof.use().setAll({ uColor: src, uAux: aux, uHalf: this.half.tex[0], uHalfD: this.half.tex[1], uNear: this.dn.tex[0], uK: this.KD, uRes: res, uTaps: Math.round(this.opts.dofTaps * Math.min(1, 0.35 + disc / (0.02 * R.H)) * (n > 1 ? 1 : 2)), uSeed: F.i, ...lens }); fullscreen(); src = this.dof.tex[0]; R._sync('dof');
    }
    if (F.shutter > 0) {
      this.vel.bind(); p.vel.use().setAll({ uAux: aux, uRes: res, uShutter: F.shutter, uMax: 2 * this.K }); fullscreen();
      this.tx.bind(); p.tile.use().setAll({ uSrc: this.vel.tex[0], uDir: [1, 0], uK: this.K }); gl.uniform2i(p.tile.u.uDir.loc, 1, 0); fullscreen();
      this.ty.bind(); p.tile.use().setAll({ uSrc: this.tx.tex[0], uK: this.K }); gl.uniform2i(p.tile.u.uDir.loc, 0, 1); fullscreen();
      this.tn.bind(); p.neigh.use().setAll({ uSrc: this.ty.tex[0] }); fullscreen();
      this.mb.bind(); p.mb.use().setAll({ uColor: src, uVel: this.vel.tex[0], uNeigh: this.tn.tex[0], uRes: res, uK: this.K, uTaps: this.opts.taps, uSeed: F.i }); fullscreen(); src = this.mb.tex[0]; R._sync('mblur');
    }
    if (F.i === 0) { this.acc.bind(); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); this.vis.bind(); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); this.acc.bind(); p.add.use().setAll({ uColor: src, uW: 1 / n, uScale: this.scale, uJit: F.jitter || [0, 0] }); fullscreen();
    if (F.flare > 0 && F.sun) { this.vis.bind(); p.vis.use().setAll({ uAux: aux, uSun: F.sun.uv, uSunR: F.sun.r, uW: F.sun.on / n }); fullscreen(); }
    gl.disable(gl.BLEND); R._sync('add'); if (F.i < n - 1) return;
    // the frame is complete: glare (the renderer's own pyramid), then the film stage
    let s = this.acc.tex[0]; const D = R.down, U = R.up, ow = this.acc.w, oh = this.acc.h; D.forEach((f, i) => { f.bind(); R.post.down.use().setAll({ uSrc: s, uTexel: [1 / (i ? D[i - 1].w : ow), 1 / (i ? D[i - 1].h : oh)], uFirst: i ? 0 : 1 }); fullscreen(); s = f.tex[0]; });
    let u = s; for (let i = D.length - 2; i >= 0; i--) { U[i].bind(); R.post.up.use().setAll({ uSrc: u, uBase: D[i].tex[0], uTexel: [1 / D[i + 1].w, 1 / D[i + 1].h], uMix: 1 }); fullscreen(); u = U[i].tex[0]; }
    const G = GRADES[F.grade] || GRADES.day, L = R.light.sunColor; this.out.bind();
    p.film.use().setAll({ uColor: this.acc.tex[0], uBloom: u, uVis: this.vis.tex[0], uRes: [ow, oh], uSharp: this.opts.sharp, uExposure: F.exposure * 2 ** G.ev, uBloomMix: this.opts.bloom * (1 + 1.2 * F.flare), uVignette: this.opts.vignette, uGrain: this.opts.grain, uSeed: F.seed || 0, uContrast: G.contrast, uSat: G.sat, uShoulder: G.shoulder,
      uToe: G.toe, uFlare: F.sun && F.sun.on ? F.flare : 0, uBalance: G.balance, uShadowTint: G.shadow, uHighTint: G.high, uSunCol: L, uSun: F.sun ? F.sun.uv : [0, 0] }); fullscreen(); R._sync('final');
  }
}
