// Draws the vehicles on the freeways, the bridge and the airport roads (js/anim/roadtraffic.js: where they are; data/terrain/traffic.bin). All from one instance buffer
// that is filled again for every frame from the time alone:
//   far vehicles   one draw call: three boxes each (body, cabin or load, cab), 30 triangles
//   near vehicles  one draw call per type in view (sedan, SUV, pickup, van, box truck, tractor-trailer, bus), 120 to 300 triangles
//   shadows        one draw call: a quad on the road under each, darkened where the box of the vehicle keeps the Sun off (analytic, soft by the pixel) and close to
//                  the body; by the share of the sky in the light (renderer3 shadeK), as far as the air lets it through. It ends at the edge of a deck. Not in
//                  the shadow maps.
// Motion vectors for TRAA come with each instance (metres since the last frame along its heading). High tiers only.
import { THREE, TSL } from './lib.js';
import { buildTraffic, vehiclesAt, viewPlanes, STRIDE } from '../anim/roadtraffic.js';
const { Fn, If, attribute, varying, uniform, uniformArray, vec2, vec3, vec4, float, int, floor, fract, min, max, abs, clamp, mix, step, smoothstep, normalize, cross, dot, length, exp, fwidth, select, positionWorld, cameraPosition, sign } = TSL;
const CAP = 9000, NEAR_CAP = 160, NEAR_PX = 5, MIN_PX = 1.1;
const PAINT = 0, GLASS = 1, DARK = 2, HEAD = 3, TAIL = 4, LOAD = 5;

// ---- shapes: x right, y up, front at -z; metres, then divided by the nominal length, width and height
class Shape {
  constructor() { this.p = []; this.n = []; this.k = []; this.i = []; }
  quad(a, b, c, d, kind, nrm) {      // counter-clockwise seen from outside
    const u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]); let n = nrm || [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l); const o = this.k.length;
    for (const q of [a, b, c, d]) { this.p.push(...q); this.n.push(...n); this.k.push(kind); } this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  // box without a floor; top drawn in by dx on both sides, dz0 at the front, dz1 at the rear; kinds: { side, front, rear, top }
  box(x, y0, y1, z0, z1, kinds, dx = 0, dz0 = 0, dz1 = 0) {
    const K = typeof kinds === 'number' ? { side: kinds, front: kinds, rear: kinds, top: kinds } : kinds, X = x - dx, a = z0 + dz0, b = z1 - dz1;
    this.quad([x, y0, z1], [x, y0, z0], [X, y1, a], [X, y1, b], K.side); this.quad([-x, y0, z0], [-x, y0, z1], [-X, y1, b], [-X, y1, a], K.side);
    this.quad([x, y0, z0], [-x, y0, z0], [-X, y1, a], [X, y1, a], K.front); this.quad([-x, y0, z1], [x, y0, z1], [X, y1, b], [-X, y1, b], K.rear); this.quad([-X, y1, a], [-X, y1, b], [X, y1, b], [X, y1, a], K.top);
  }
  // lower body along (z, top) stations: sides, a shoulder and the top; sill and bumpers dark
  body(x, y0, st) {
    const S = 0.10, h = 0.09; for (let i = 0; i + 1 < st.length; i++) { const [a, p, wa = 1] = st[i], [b, q, wb = 1] = st[i + 1], xa = x * wa, xb = x * wb, m = y0 + 0.13;
      for (const s of [1, -1]) { const f = (A, B, C, D, k) => s > 0 ? this.quad(A, B, C, D, k) : this.quad(B, A, D, C, k);
        f([s * xb, y0, b], [s * xa, y0, a], [s * xa, m, a], [s * xb, m, b], DARK); f([s * xb, m, b], [s * xa, m, a], [s * xa, p - h, a], [s * xb, q - h, b], PAINT); f([s * xb, q - h, b], [s * xa, p - h, a], [s * (xa - S), p, a], [s * (xb - S), q, b], PAINT); }
      this.quad([-(xa - S), p, a], [-(xb - S), q, b], [xb - S, q, b], [xa - S, p, a], PAINT); }
    const e = (z, y, w, f) => { const X = x * w, m = y0 + 0.13, q = (y_, Y_, k, x0 = X, x1 = X) => f ? this.quad([x0, y_, z], [-x0, y_, z], [-x1, Y_, z], [x1, Y_, z], k) : this.quad([-x0, y_, z], [x0, y_, z], [x1, Y_, z], [-x1, Y_, z], k); q(y0, m, DARK); q(m, y - h, PAINT); q(y - h, y, PAINT, X, X - S); };
    e(st[0][0], st[0][1], st[0][2] || 1, true); const z = st[st.length - 1]; e(z[0], z[1], z[2] || 1, false);
  }
  lamps(z, y0, y1, x0, x1, kind) { for (const s of [1, -1]) { const a = s * x0, b = s * x1; kind === HEAD ? this.quad([Math.max(a, b), y0, z], [Math.min(a, b), y0, z], [Math.min(a, b), y1, z], [Math.max(a, b), y1, z], kind) : this.quad([Math.min(a, b), y0, z], [Math.max(a, b), y0, z], [Math.max(a, b), y1, z], [Math.min(a, b), y1, z], kind); } }
  wheels(x, r, w, zs, seg = 10) { for (const z of zs) for (const s of [1, -1]) { const o = s * x, c = s * (x - w); for (let i = 0; i < seg; i++) { const a = i / seg * 6.28319, b = (i + 1) / seg * 6.28319, A = [r + r * Math.sin(a), z + r * Math.cos(a)], B = [r + r * Math.sin(b), z + r * Math.cos(b)];
        s > 0 ? this.quad([o, A[0], A[1]], [c, A[0], A[1]], [c, B[0], B[1]], [o, B[0], B[1]], DARK) : this.quad([c, A[0], A[1]], [o, A[0], A[1]], [o, B[0], B[1]], [c, B[0], B[1]], DARK); const n = this.k.length; for (const q of s > 0 ? [[o, r, z], [o, B[0], B[1]], [o, A[0], A[1]]] : [[o, r, z], [o, A[0], A[1]], [o, B[0], B[1]]]) { this.p.push(...q); this.n.push(s, 0, 0); this.k.push(DARK); } this.i.push(n, n + 1, n + 2); } } }
  arrays([L, W, H]) { const p = new Float32Array(this.p); for (let i = 0; i < p.length; i += 3) { p[i] /= W; p[i + 1] /= H; p[i + 2] /= L; } return { p, n: new Float32Array(this.n), k: new Float32Array(this.k), i: this.i }; }
}
const GLASSED = { side: GLASS, front: GLASS, rear: GLASS, top: PAINT };
function shapes(T) {
  const make = (t, f) => { const [L, W, H] = T[t], s = new Shape(); f(s, L / 2, W / 2, H); return s.arrays([L, W, H]); };
  return [
    make(0, (s, l, w, h) => { s.body(w, 0.20, [[-l, 0.66, .86], [-l + .22, .76, .97], [-1.05, .95], [1.55, 1.02], [l - .12, 1.0, .97], [l, .86, .88]]); s.box(w - .10, .93, h, -1.12, 1.86, GLASSED, .17, .85, .72); s.lamps(-l - .01, .55, .68, .46, .76, HEAD); s.lamps(l + .01, .68, .84, .44, .78, TAIL); s.wheels(w + .01, .335, .23, [-1.45, 1.40]); }),
    make(1, (s, l, w, h) => { s.body(w, 0.26, [[-l, 0.80, .88], [-l + .2, .92, .98], [-1.0, 1.08], [l - .1, 1.12, .98], [l, 1.0, .92]]); s.box(w - .09, 1.06, h, -1.12, l - .06, GLASSED, .15, .72, .38); s.lamps(-l - .01, .68, .82, .48, .82, HEAD); s.lamps(l + .01, .80, 1.0, .58, .84, TAIL); s.wheels(w + .01, .37, .24, [-1.42, 1.38]); }),
    make(2, (s, l, w, h) => { s.body(w, 0.34, [[-l, 1.0, .9], [-l + .15, 1.12, .98], [-1.35, 1.18], [l - .05, 1.16], [l, 1.12, .98]]); s.box(w - .10, 1.14, h, -1.45, .85, GLASSED, .16, .66, .18); s.quad([-w + .14, 1.165, .95], [-w + .14, 1.165, l - .1], [w - .14, 1.165, l - .1], [w - .14, 1.165, .95], DARK); s.lamps(-l - .01, .82, 1.0, .56, .88, HEAD); s.lamps(l + .01, .78, 1.08, .78, .94, TAIL); s.wheels(w + .01, .41, .27, [-1.85, 1.80]); }),
    make(3, (s, l, w, h) => { s.body(w, 0.28, [[-l, 0.95, .88], [-l + .55, 1.22, .98], [l, 1.25]]); s.box(w - .04, 1.22, h, -l + .55, l - .02, { side: PAINT, front: GLASS, rear: PAINT, top: PAINT }, .10, .85, .06); for (const q of [1, -1]) { const x = q * (w - .055), z0 = -l + 1.15, z1 = -l + 2.0, A = [[x, 1.3, z1], [x, 1.3, z0], [x - q * .045, 1.85, z0 + .3], [x - q * .045, 1.85, z1]]; q > 0 ? s.quad(...A, GLASS) : s.quad(A[1], A[0], A[3], A[2], GLASS); } s.lamps(-l - .01, .72, .9, .6, .88, HEAD); s.lamps(l + .01, .9, 1.35, .84, .98, TAIL); s.wheels(w + .01, .36, .24, [-1.95, 1.65]); }),
    make(4, (s, l, w, h) => { s.box(w - .12, .55, .95, -l + .1, l - .1, DARK); s.box(w - .1, .5, 2.35, -l, -l + 2.05, PAINT, .08, .55, 0); s.quad([w - .16, 1.35, -l + .22], [-w + .16, 1.35, -l + .22], [-w + .2, 2.2, -l + .47], [w - .2, 2.2, -l + .47], GLASS); s.box(w, .95, h, -l + 2.15, l, LOAD); s.lamps(-l - .01, .7, .9, .7, 1.05, HEAD); s.lamps(l + .01, .7, .85, .8, 1.1, TAIL); s.wheels(w - .02, .46, .28, [-l + 1.2, l - 2.2]); }),
    make(5, (s, l, w, h) => { s.box(w - .35, .75, 1.15, -l + .4, l - .2, DARK); s.box(w - .08, .55, 2.9, -l, -l + 3.7, PAINT, .1, .75, 0); s.quad([w - .2, 1.75, -l + .4], [-w + .2, 1.75, -l + .4], [-w + .22, 2.65, -l + .68], [w - .22, 2.65, -l + .68], GLASS); s.box(w, 1.12, h, -l + 4.3, l, LOAD); s.lamps(-l - .01, .8, 1.05, .75, 1.1, HEAD); s.lamps(l + .01, .85, 1.0, .85, 1.15, TAIL); s.wheels(w - .02, .5, .34, [-l + 1.1, -l + 5.2, -l + 6.5, l - 3.2, l - 1.95]); }),
    make(6, (s, l, w, h) => { s.box(w, .32, 1.28, -l, l, PAINT); s.box(w - .015, 1.28, 2.45, -l + .02, l - .02, GLASS); s.box(w, 2.45, h, -l, l, PAINT, .12, .08, .08); s.lamps(-l - .01, .6, .85, .8, 1.12, HEAD); s.lamps(l + .01, .7, 1.05, .95, 1.15, TAIL); s.wheels(w - .01, .5, .3, [-l + 2.6, l - 3.0]); }),
  ];
}
// far shape: per type body, cabin / load, cab as (front, rear, bottom, top) in shares of the length (0 = front) and the height
const FAR = [[[0, 1, .08, .67], [.29, .87, .66, 1], [0, 0, 0, 0]], [[0, 1, .1, .64], [.28, .99, .63, 1], [0, 0, 0, 0]], [[0, 1, .12, .62], [.25, .64, .61, 1], [0, 0, 0, 0]], [[0, 1, .08, .5], [.1, 1, .49, 1], [0, 0, 0, 0]], [[.02, .98, .1, .3], [.25, 1, .27, 1], [0, .24, .14, .68]], [[.02, .98, .1, .3], [.215, 1, .27, 1], [0, .185, .13, .72]], [[0, 1, .09, .39], [0, 1, .38, .74], [0, 1, .73, 1]]];
function farShape() { const s = new Shape(), part = []; for (let k = 0; k < 3; k++) { const n = s.k.length, q = k === 1; s.box(0.5, 0, 1, 0, 1, k, q ? .07 : 0, 0, 0); for (let i = n; i < s.k.length; i++) part.push(k); } return { p: new Float32Array(s.p), n: new Float32Array(s.n), k: new Float32Array(part), i: s.i }; }

export class RoadTraffic {
  /** night: lamp scale (renderer3 nightE), sunDir, shadeK: uniforms; sky: Sky3 (airTo); reversed: reversed depth */
  constructor({ night, sunDir, shadeK, sky, reversed, shadows = true }) {
    this.group = new THREE.Group(); this.group.name = 'road traffic'; this.n = 0; this.t = null; this.T = null; this.stats = { vehicles: 0, near: 0, ms: 0 }; this.u = { night, sunDir, shadeK, px: uniform(1000) };
    this.data = new Float32Array(CAP * STRIDE); this.buf = this._buffer(this.data); const types = [[4.85, 1.85, 1.45], [4.75, 1.92, 1.72], [5.75, 2.00, 1.88], [5.95, 2.05, 2.55], [8.6, 2.45, 3.45], [20.2, 2.55, 4.05], [12.2, 2.55, 3.35]]; this.types = types;
    this.far = this._mesh(farShape(), this.buf, this._material(true), 'vehicles far'); const mat = this._material(false);
    this.near = shapes(types).map((g, i) => { const d = new Float32Array(NEAR_CAP * STRIDE), b = this._buffer(d); return { d, b, n: 0, mesh: this._mesh(g, b, mat, 'vehicles near ' + i) }; });
    if (shadows) { this.shadow = this._mesh({ p: new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), n: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), k: new Float32Array(4), i: [0, 1, 2, 0, 2, 3] }, this.buf, this._shadowMaterial(sky, reversed), 'vehicle shadows'); this.shadow.renderOrder = 2; this.shadow.receiveShadow = false; }
  }
  _buffer(d) { const b = new THREE.InstancedInterleavedBuffer(d, STRIDE, 1); b.setUsage(THREE.DynamicDrawUsage); return b; }
  _mesh(s, buf, mat, name) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(s.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(s.n, 3)); g.setAttribute('vk', new THREE.BufferAttribute(s.k, 1)); g.setIndex(s.i); ['iP', 'iD', 'iS', 'iC'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, 4, i * 4))); g.setAttribute('iW', new THREE.InterleavedBufferAttribute(buf, 3, 16)); g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; m.name = name; this.group.add(m); return m;
  }
  // position on the road and axes of an instance (right with the cross slope, up, forward)
  static frame() { const iP = attribute('iP', 'vec4'), iD = attribute('iD', 'vec4'); const f = iD.xyz, r = normalize(vec3(f.z.negate(), iD.w, f.x)).toVar(), u = normalize(cross(r, f)).toVar(); return { p: iP.xyz, back: iP.w, f, r, u }; }
  _material(far) {
    const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.FrontSide }); const iS = attribute('iS', 'vec4'), iC = attribute('iC', 'vec4'), vk = attribute('vk', 'float'); const vKind = varying(float(0), 'vRtKind'), vCol = varying(vec3(0), 'vRtCol'), vL = varying(vec3(0), 'vRtL'), vN = varying(vec3(0), 'vRtN'); const boxes = far ? uniformArray(FAR.flat().map(b => new THREE.Vector4(...b)), 'vec4') : null;
    mat.positionNode = Fn((_, builder) => {
      const F = RoadTraffic.frame(), ty = floor(iC.w), q = attribute('position', 'vec3').toVar(), n = attribute('normal', 'vec3').toVar(), on = float(1).toVar(); let kind = vk;
      if (far) {      // unit boxes -> the parts of this type
        const b = boxes.element(int(ty.mul(3).add(vk).add(0.5))).toVar(), truck = step(3.5, ty), bus = step(5.5, ty), cab = step(0.5, vk).mul(step(vk, 1.5)); const z = mix(q.z, q.z.mul(0.62).add(0.22), cab.mul(q.y).mul(float(1).sub(truck)));
        q.assign(vec3(q.x, mix(b.z, b.w, q.y), mix(b.x, b.y, z).sub(0.5))); n.assign(normalize(n.add(vec3(0, 0.45, 0).mul(cab).mul(float(1).sub(truck)).mul(step(abs(n.y), 0.5)))));
        // cabin: glass with a painted roof; load of a truck; window band of a bus. (Body and cab are paint.)
        kind = mix(float(PAINT), mix(mix(float(GLASS), float(PAINT), step(0.9, n.y)), mix(float(LOAD), float(GLASS), bus), truck), cab); on.assign(float(1).sub(iS.w));
      }
      const l = vec3(q.x.mul(iS.y), q.y.mul(iS.z), q.z.mul(iS.x)).mul(on).toVar(); vKind.assign(kind); vCol.assign(iC.rgb); vL.assign(vec3(q.x, q.y.mul(iS.z), q.z)); vN.assign(n);
      const w = F.p.add(F.r.mul(l.x)).add(F.u.mul(l.y)).sub(F.f.mul(l.z)).toVar(); TSL.normalLocal.assign(normalize(F.r.mul(n.x).add(F.u.mul(n.y)).sub(F.f.mul(n.z))));
      if (builder && builder.needsPreviousData && builder.needsPreviousData()) TSL.positionPrevious.assign(w.sub(F.f.mul(F.back)));
      return w;
    })();
    const k = floor(vKind.add(0.5)), is = (i) => step(abs(k.sub(i)), 0.25); const night = this.u.night;
    const lamp = far ? step(abs(vL.y.sub(0.72)), 0.14).mul(step(0.26, abs(vL.x))).mul(step(0.9, abs(vN.z))).mul(is(PAINT)) : float(0), front = far ? lamp.mul(step(vN.z, 0)) : is(HEAD), rear = far ? lamp.mul(step(0, vN.z)) : is(TAIL);
    mat.colorNode = Fn(() => {
      const c = vCol.mul(is(PAINT)).add(vec3(0.018, 0.02, 0.022).mul(is(GLASS))).add(vec3(0.022).mul(is(DARK))).add(mix(vec3(0.6, 0.6, 0.58), vCol, 0.25).mul(is(LOAD))).toVar();
      if (far) c.assign(mix(vec3(0.022), c, smoothstep(0.30, 0.42, vL.y)));      // wheels and sills
      c.assign(mix(c, vec3(0.55), front)); c.assign(mix(c, vec3(0.22, 0.012, 0.01), rear)); return vec4(c, 1);
    })();
    mat.roughnessNode = is(PAINT).mul(0.34).add(is(GLASS).mul(far ? 0.22 : 0.08)).add(is(DARK).mul(0.85)).add(is(LOAD).mul(0.5)).add(is(HEAD).mul(0.2)).add(is(TAIL).mul(0.3));
    mat.emissiveNode = vec3(1.0, 0.93, 0.82).mul(front.mul(9)).add(vec3(1.0, 0.05, 0.02).mul(rear.mul(1.6))).mul(night);
    return mat;
  }
  _shadowMaterial(sky, reversed) {
    const off = reversed ? 1 : -1, m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: off * 6, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); m.fog = false;
    const iS = attribute('iS', 'vec4'), S = this.u.sunDir, vQ = varying(vec2(0), 'vRsQ'), vH = varying(vec2(0), 'vRsH'), vS = varying(vec2(0), 'vRsS');
    m.positionNode = Fn(() => {
      const F = RoadTraffic.frame(), q = attribute('position', 'vec3'); const h = vec2(iS.y, iS.x).mul(0.5).toVar(), up = max(dot(S, F.u), 0.07), k = iS.z.mul(0.86).div(up).negate(); const s = vec2(dot(S, F.r), dot(S, F.f)).mul(k).toVar(); s.mulAssign(min(float(1), float(26).div(max(length(s), 1e-3))));
      const M = 0.55, lo = min(h.negate(), h.negate().add(s)).sub(M), hi = max(h, h.add(s)).add(M), iW = attribute('iW', 'vec3'), c = mix(vec2(max(lo.x, iW.x.negate()), lo.y), vec2(min(hi.x, iW.y), hi.y), vec2(q.x, q.z).mul(0.5).add(0.5)).toVar(); vQ.assign(c); vH.assign(h); vS.assign(s);
      // the ribbons of js/three/roads.js are drawn one pixel's worth of depth nearer than they are: the shadow goes a little further along the line of sight (same
      // place in the picture). The airport's decks are not, and a shadow drawn nearer would show through their parapets.
      const v = cameraPosition.sub(F.p).toVar(), d = length(v), up1 = max(abs(dot(v, F.u)).div(d), 0.01), pull = iW.z.mul(1.3).div(this.u.px).div(up1);
      return mix(F.p.add(F.r.mul(c.x)).add(F.f.mul(c.y)).add(F.u.mul(0.03)), cameraPosition, min(pull, 0.2));
    })();
    m.colorNode = Fn(() => {
      // the box swept along the shadow: q is covered while q - k s lies in the plan of the box for some k in 0 .. 1
      const q = vQ, h = vH, s = vS, e = vec2(select(s.x.lessThan(0), float(-1), float(1)), select(s.y.lessThan(0), float(-1), float(1))).mul(max(abs(s), 1e-3)).toVar(), a = q.sub(h).div(e), b = q.add(h).div(e), k0 = max(max(min(a.x, b.x), min(a.y, b.y)), 0), k1 = min(min(max(a.x, b.x), max(a.y, b.y)), 1); const px = max(fwidth(q.x), fwidth(q.y)), soft = max(px, 0.12);
      const cov = clamp(k1.sub(k0).mul(length(e)).div(soft), 0, 1).mul(smoothstep(0.0, 0.05, S.y)).toVar();
      const d = length(max(abs(q).sub(h.sub(0.12)), 0)), near = exp(d.mul(-5.5)).mul(0.62);
      const f = mix(vec3(1), this.u.shadeK, cov).mul(float(1).sub(near)); const T = sky ? sky.airTo(positionWorld).T : vec3(1);
      return vec4(vec3(1).sub(vec3(1).sub(f).mul(T)), 1);
    })();
    return m;
  }
  /** terrain: js/world/terrain.js with data.traffic (traffic.bin) and roadRaw (js/world/terrain_roads.js) */
  attach(terrain, groundY = 3) {
    if (this.T || this.tried || !terrain || !terrain.data) return; if (!terrain.data.traffic || !terrain.roadRaw) return; this.tried = true;
    try { this.T = buildTraffic(terrain.data.traffic, terrain.roadRaw, (x, z) => Math.max(groundY, terrain.meshY(x, z)), terrain.decks && terrain.decks.at); } catch (e) { console.warn('road traffic', e); this.T = null; }
  }
  /** t: the app's time (s); cam: { pos, dir, up, fov }; W, H: pixels */
  update(t, cam, W, H) {
    const T = this.T; if (!T) return 0; const t0 = performance.now(), px = H / 2 / Math.tan(cam.fov / 2); const dt = this.t === null ? 0 : t - this.t; this.t = t; this.u.px.value = px;
    const n = vehiclesAt(T, t, dt, { pos: cam.pos, planes: viewPlanes({ pos: cam.pos, dir: cam.dir, up: cam.up, fov: cam.fov, aspect: W / Math.max(1, H) }), px, minPx: MIN_PX, nearPx: NEAR_PX }, this.data);
    const D = this.data; let nn = 0; for (const q of this.near) q.n = 0;
    for (let i = 0, o = 0; i < n; i++, o += STRIDE) if (D[o + 11] > 0.5) { const q = this.near[Math.floor(D[o + 15])]; if (q.n >= NEAR_CAP) { D[o + 11] = 0; continue; } const e = q.n++ * STRIDE; for (let k = 0; k < STRIDE; k++) q.d[e + k] = D[o + k]; nn++; }
    const put = (buf, mesh, m) => { mesh.geometry.instanceCount = m; if (m) { buf.clearUpdateRanges(); buf.addUpdateRange(0, m * STRIDE); buf.needsUpdate = true; } };
    put(this.buf, this.far, n); for (const q of this.near) put(q.b, q.mesh, q.n); if (this.shadow) { this.shadow.geometry.instanceCount = n; }      // (0 instances: no draw call; the meshes stay in the list so that their programs are ready)
    this.n = n; const s = this.stats; s.vehicles = n; s.near = nn; s.ms = s.ms * 0.95 + (performance.now() - t0) * 0.05; return n;
  }
}
