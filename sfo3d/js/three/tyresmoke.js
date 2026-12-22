// Tyre smoke at touchdown (js/anim/tyresmoke.js: when and where) as small ray-marched volumes: one instanced box per bogie, drawn from the back; the ray stops at
// the scene depth of the prepass, so runway, wheels and flaps stand in the smoke without a cut edge. Everything is a function of the puff's age (no state here).
//
// Shape: a parcel released s seconds after the contact starts under the wheels (v s ahead of the contact), is dragged along at first and slows down, drifts
// with the wind and the air under the wing, and spreads: a soft profile across, half of one upwards from the runway, two streams (inner and outer tyres) that
// merge. The amount falls off within about 0.2 s as the wheels come up to speed. Billows: noise that grows with the parcel. Gone after LIFE s.
// Light: the Sun through the smoke (and under the aircraft: its body and wing as flat shapes), fine particles (forward, some scattered again: blue-grey), sky from above, runway
// from below, haze to the camera. The smoke's own soft shadow on the runway is a second quad (times the share of the sky in the light, as for the vehicles).
// [inferred: sizes, times and opacity, after public films of landings; see js/anim/tyresmoke.js]
import { THREE, TSL } from './lib.js';
import { detailNoise } from '../env/atmo/scraps.js';
import { LIFE, GROUND } from '../anim/tyresmoke.js';
const { Fn, int, Break, attribute, varying, vec2, vec3, vec4, float, texture3D, exp, pow, sqrt, max, min, mix, clamp, dot, abs, normalize, step, smoothstep, positionGeometry, positionWorld, cameraPosition, cameraViewMatrix, cameraNear, cameraFar, screenUV, screenCoordinate, fract, If, Loop, select, perspectiveDepthToViewZ } = TSL;
const MAXN = 24, STEP_M = 0.30, STEPS = 38, T_EMIT = 0.5, DRAG = 0.30, TAU = 0.35, OPAC = 3.3;
// growth of a parcel of age a: half width across and height (m, times the tyre size)
const wide = (a) => 0.24 + 0.62 * Math.pow(a, 0.75), high = (a) => 0.40 + 1.05 * Math.pow(a, 0.70);
export class TyreSmokeFx {
  constructor(E, sky, { depthNode, sunDir, shadeK, reversed, frame = null }) {
    this.sky = sky; this.group = new THREE.Group(); this.group.name = 'tyre smoke'; this.n = 0; this.tmp = []; this.S = sunDir;
    const n = 32; this.det = new THREE.Data3DTexture(detailNoise(n), n, n, n); Object.assign(this.det, { format: THREE.RedFormat, type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false, unpackAlignment: 1 }); this.det.needsUpdate = true;
    const names = ['iA', 'iB', 'iC', 'iD', 'iE', 'iF', 'iG']; this.attr = names.map(() => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; });
    const geo = (g0) => { const g = new THREE.InstancedBufferGeometry(); g.index = g0.index; g.setAttribute('position', g0.getAttribute('position')); names.forEach((k, i) => g.setAttribute(k, this.attr[i])); g.instanceCount = 0; return g; };
    // iA contact x, z, direction x, z | iB age, speed, amount, seed | iC drift along, across (m/s), half distance of the tyre pair, size | iD box from (along, across), to
    // iE box height; main gear ahead of the contact now; lateral place of the bogie; fuselage radius | iF height of the wing, nose ahead of the gear, length, half span | iG wing: root edge ahead of the gear, root chord, tan sweep, tip chord
    const flat = (p) => names.map(k => varying(attribute(k, 'vec4'), 'v' + p + k)); const U = sky.u;
    const make = (V) => {
      const [A, B, C, D, Ex, F, G] = V, age = B.x, v = B.y, size = C.w;
      const local = (p) => { const x = p.x.sub(A.x), z = p.z.sub(A.y); return vec3(x.mul(A.z).add(z.mul(A.w)), p.y.sub(GROUND), z.mul(A.z).sub(x.mul(A.w))); };       // (along, up, to starboard)
      const dirL = (d) => vec3(d.x.mul(A.z).add(d.z.mul(A.w)), d.y, d.z.mul(A.z).sub(d.x.mul(A.w)));
      // extinction (1/m) at q; noise: with the billows
      const dens = (q, noise) => {
        const go = (s) => { const a = max(age.sub(s), 0.0); return v.mul(DRAG * TAU).mul(float(1.0).sub(exp(a.div(-TAU)))).add(C.x.mul(a)); };
        const s1 = q.x.sub(go(float(0.05))).div(v), s2 = q.x.sub(go(s1)).div(v), s = q.x.sub(go(s2)).div(v).toVar(), a = max(age.sub(s), 0.0).toVar();
        const w = pow(a, 0.75).mul(0.62).add(0.24).mul(size).toVar(), h = pow(a, 0.70).mul(1.05).add(0.40).mul(size).toVar(), e = q.z.sub(C.y.mul(a)).toVar();
        const soft = w.div(v).mul(0.9).toVar();       // the ends of the trail are as soft as it is wide
        const rate = smoothstep(soft.negate(), soft.add(0.012), s).mul(exp(max(s, 0.0).div(-0.14))).mul(smoothstep(T_EMIT, T_EMIT * 0.6, s)).mul(smoothstep(-0.004, 0.02, age.sub(s)));
        const amp = B.z.mul(OPAC).div(h).div(w.mul(2.5066)).mul(h.mul(0.4).add(0.6)).mul(smoothstep(LIFE, LIFE * 0.38, age)).mul(rate).toVar();
        const shape = (sh, hh) => { const g1 = e.sub(sh).sub(C.z).div(w), g2 = e.sub(sh).add(C.z).div(w), yh = q.y.div(hh); return exp(g1.mul(g1).mul(-0.5)).add(exp(g2.mul(g2).mul(-0.5))).mul(0.5).mul(exp(yh.mul(yh).mul(-0.9))).mul(smoothstep(0.0, hh.mul(0.38).add(0.05), q.y).mul(0.88).add(0.12)).mul(step(0.0, q.y)); };   // (thin in the last decimetres above the runway: no hard edge)
        if (!noise) return shape(float(0), h).mul(amp).mul(0.8);
        const o = float(0.0).toVar(); If(amp.greaterThan(0.004).and(q.y.lessThan(h.mul(2.6))), () => {
          // the noise belongs to the parcel: it grows with it, rolls slowly, and is offset for every puff. Large waves move the puff about and lift its top, small ones make the billows
          const L = w.mul(5.6).add(0.5), m = vec3(s.mul(v).div(L).add(B.w.mul(5.3)), q.y.div(L).sub(a.mul(0.16)).add(B.w.mul(3.1)), e.div(L).add(a.mul(0.05)).add(B.w)).toVar();
          const n0 = texture3D(this.det, vec3(m.x.mul(0.41), a.mul(0.06).add(B.w), m.z.mul(0.3))).level(0).r.sub(0.5).toVar(); const b = shape(n0.mul(w).mul(2.2), h.mul(clamp(n0.mul(2.4).add(0.92), 0.55, 1.35))).toVar();
          const n1 = texture3D(this.det, m).level(0).r, n2 = texture3D(this.det, m.mul(2.71).add(vec3(0.37, a.mul(-0.21), 0.11))).level(0).r; const nz = n1.mul(0.66).add(n2.mul(0.34)).sub(0.5);
          o.assign(amp.mul(b).mul(clamp(nz.mul(5.4).add(sqrt(b).mul(1.9)).add(0.15), 0.0, 2.0)));
        }); return o;
      };
      // the Sun at q under the aircraft: its body and wing as flat shapes at the height of the wing
      const lit = (q, S) => { const k = max(F.x.sub(q.y), 0.0).div(max(S.y, 0.08)), f = q.x.add(S.x.mul(k)).sub(Ex.y), l = abs(q.z.add(S.z.mul(k)).add(Ex.z)), edge = 0.7;
        const body = smoothstep(Ex.w.add(edge), Ex.w.sub(edge), l).mul(smoothstep(F.y.add(1.0), F.y.sub(3.0), f)).mul(smoothstep(F.y.sub(F.z).sub(1.0), F.y.sub(F.z).add(4.0), f)); const le = G.x.sub(l.mul(G.z)), c = mix(G.y, G.w, clamp(l.div(F.w), 0.0, 1.0));
        const wing = smoothstep(le.add(edge), le.sub(edge), f).mul(smoothstep(le.sub(c).sub(edge), le.sub(c).add(edge), f)).mul(smoothstep(F.w.add(0.5), F.w.sub(0.5), l)); return float(1.0).sub(max(body, wing).mul(0.94)); };
      return { local, dirL, dens, lit, D, Ex };
    };
    // ---- the smoke
    { const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide }); m.fog = false; const at = names.map(k => attribute(k, 'vec4')), g = positionGeometry;
      const u = mix(at[3].x, at[3].z, g.x.add(0.5)), w = mix(at[3].y, at[3].w, g.z.add(0.5)); m.positionNode = vec3(at[0].x.add(at[0].z.mul(u)).sub(at[0].w.mul(w)), at[4].x.mul(g.y.add(0.5)).add(GROUND), at[0].y.add(at[0].w.mul(u)).add(at[0].z.mul(w)));
      const M = make(flat('s')); const hg = (mu, k) => float(1 - k * k).div(pow(float(1 + k * k).sub(mu.mul(2 * k)), 1.5)).div(4 * Math.PI);
      const shade = Fn(() => {
        const ro = cameraPosition, rd = normalize(positionWorld.sub(ro)).toVar(), o = M.local(ro).toVar(), d = M.dirL(rd).toVar(), S = M.dirL(sunDir).toVar(); const inv = vec3(1.0).div(select(abs(d).lessThan(1e-5), vec3(1e-5), d)).toVar();
        const q0 = vec3(M.D.x, 0.0, M.D.y).sub(o).mul(inv), q1 = vec3(M.D.z, M.Ex.x, M.D.w).sub(o).mul(inv), a3 = min(q0, q1).toVar(), b3 = max(q0, q1).toVar(); const t0 = max(max(a3.x, a3.y), max(a3.z, 0.05)).toVar(), t1 = min(b3.x, min(b3.y, b3.z)).toVar();
        const vz = cameraViewMatrix.mul(vec4(rd, 0.0)).z; t1.assign(min(t1, perspectiveDepthToViewZ(depthNode.sample(screenUV).r, cameraNear, cameraFar).div(min(vz, -1e-3))));
        const col = vec3(0.0).toVar(), Tv = float(1.0).toVar(), len = t1.sub(t0).toVar();
        If(len.greaterThan(0.0), () => {
          const ns = clamp(len.div(STEP_M).ceil(), 10.0, STEPS).toVar(), dt = len.div(ns).toVar(), mu = dot(rd, sunDir).toVar(), tm = t0.add(t1).mul(0.5), p1 = hg(mu, 0.62).toVar(), p2 = hg(mu, 0.25).mul(0.8).toVar(), sunL = U.sunColor.mul(sky.cloudShadow(positionWorld)).toVar(), i = (frame ? fract(fract(dot(screenCoordinate.xy.add(frame.mul(5.588238)), vec2(0.06711056, 0.00583715))).mul(52.9829189)).mul(0.6).add(0.2) : float(0.5)).toVar(); const fine = vec3(0.82, 0.91, 1.0), many = vec3(0.84, 0.89, 0.94);
          // (the first step is moved by up to 0.6 of its length, another way for every pixel and frame: the pictures of a frame and the temporal antialiasing average the slices away)
          Loop({ start: int(0), end: int(ns), type: 'int', condition: '<' }, () => {
            const q = o.add(d.mul(t0.add(dt.mul(i)))).toVar(); i.addAssign(1.0); const e = M.dens(q, true).toVar();
            If(e.greaterThan(0.002), () => {
              const st = exp(e.mul(dt).negate()).toVar(); const L1 = 0.45, L2 = 1.5; const ts = M.dens(q.add(S.mul(0.25)), true).mul(L1).add(M.dens(q.add(S.mul(0.45 + L2 / 2)), false).mul(L2)).toVar(), tu = M.dens(q.add(vec3(0.0, 0.7, 0.0)), false).mul(1.3).toVar(), up = clamp(q.y.div(max(M.Ex.x.mul(0.8), 0.5)), 0.0, 1.0);
              const J = sunL.mul(M.lit(q, S)).mul(fine.mul(p1.mul(exp(ts.negate()))).add(many.mul(p2.mul(exp(ts.mul(-0.5))))).add(many.mul(float(0.075).div(ts.mul(0.45).add(1.0))))).add(U.skyUp.mul(many).mul(exp(tu.mul(-0.8)).mul(0.50).add(float(0.22).div(tu.mul(0.3).add(1.0))))).add(U.ground.mul(many).mul(float(1.0).sub(up).mul(0.16).add(0.10))).add(U.skyFloor.mul(0.5));
              col.addAssign(J.mul(Tv).mul(float(1.0).sub(st))); Tv.mulAssign(st); If(Tv.lessThan(0.01), () => { Break(); });
            });
          });
          const al = float(1.0).sub(Tv).toVar(), H = sky.airTo(ro.add(rd.mul(tm))); col.assign(mix(H.glow.mul(al), col, H.T).add(H.flood.mul(al)));
        });
        return vec4(col.div(max(float(1.0).sub(Tv), 1e-4)), float(1.0).sub(Tv));
      }).once();
      m.colorNode = shade().rgb; m.opacityNode = shade().a; this.mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(1, 1, 1)), m); this.mesh.name = 'tyre smoke'; this.mesh.renderOrder = 6; }
    // ---- its shadow on the runway
    { const off = reversed ? 1 : -1, m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: off * 2, polygonOffsetUnits: off * 6, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); m.fog = false;
      const at = names.map(k => attribute(k, 'vec4')), g = positionGeometry, A = at[0], D = at[3]; const up = max(sunDir.y, 0.12), k = at[4].x.div(up).negate(), sx = sunDir.x.mul(A.z).add(sunDir.z.mul(A.w)).mul(k), sz = sunDir.z.mul(A.z).sub(sunDir.x.mul(A.w)).mul(k);
      const u = mix(D.x.add(min(sx, 0.0)), D.z.add(max(sx, 0.0)), g.x.add(0.5)), w = mix(D.y.add(min(sz, 0.0)), D.w.add(max(sz, 0.0)), g.y.add(0.5)); m.positionNode = vec3(A.x.add(A.z.mul(u)).sub(A.w.mul(w)), GROUND + 0.02, A.y.add(A.w.mul(u)).add(A.z.mul(w)));
      const M = make(flat('g')); m.colorNode = Fn(() => {
        const q = M.local(positionWorld).toVar(), S = M.dirL(sunDir).toVar(), l = M.Ex.x.div(max(S.y, 0.12)).toVar(), t = float(0.0).toVar(), p = vec3(q.x, 0.02, q.z).toVar(); for (let i = 0; i < 6; i++) t.addAssign(M.dens(p.add(S.mul(l.mul((i + 0.5) / 6))), i < 3).mul(l.div(6)));
        const cov = float(1.0).sub(exp(t.mul(-0.75))).mul(M.lit(p, S)).mul(smoothstep(0.0, 0.05, S.y)); return vec4(vec3(1.0).sub(vec3(1.0).sub(shadeK).mul(cov).mul(sky.airTo(positionWorld).T)), 1.0); })();
      this.shadow = new THREE.Mesh(geo(new THREE.PlaneGeometry(1, 1)), m); this.shadow.name = 'tyre smoke shadow'; this.shadow.renderOrder = 3; }
    for (const m of [this.mesh, this.shadow]) { m.frustumCulled = false; m.matrixAutoUpdate = false; this.group.add(m); }
  }
  /** src: traffic.tyreSmoke; t: display time (ms); wind: surface wind towards (x, z), m/s; eye: camera position */
  update(src, t, wind, eye) {
    const L = src ? src.at(t, this.tmp) : (this.tmp.length = 0, this.tmp); for (const q of L) q.d = (q.p.x - eye[0]) ** 2 + (q.p.z - eye[2]) ** 2; L.sort((a, b) => b.d - a.d); let n = 0; const [A, B, C, D, E, F, G] = this.attr.map(a => a.array);
    for (const q of L) {
      if (n >= MAXN || q.d > 6e7) continue; const p = q.p, a = q.age, o = n * 4, size = Math.max(0.45, p.r / 0.64), v = p.v, b = p.body;
      // the wind near the runway (0.7 of the 10 m wind) and the air pressed out from under the wing (1.2 m/s for a 60 m span, dying down)
      const wx = wind[0] * 0.7, wz = wind[1] * 0.7, al = wx * p.dx + wz * p.dz, ac = wz * p.dx - wx * p.dz + p.out * 1.2 * p.span / 60 * (1 - Math.exp(-a / 1.5)) / Math.max(a, 0.05) * 1.5;
      const W = wide(a) * size * 3.1 + p.pair / 2, H = high(a) * size * 2.6, drag = v * DRAG * TAU * (1 - Math.exp(-a / TAU)), x0 = -W + Math.min(0, al * a), x1 = Math.min(a, T_EMIT) * v + drag + W * 0.5 + Math.max(0, al * a);
      A[o] = p.x; A[o + 1] = p.z; A[o + 2] = p.dx; A[o + 3] = p.dz; B[o] = a; B[o + 1] = v; B[o + 2] = p.amount; B[o + 3] = p.seed; C[o] = al; C[o + 1] = ac; C[o + 2] = p.pair / 2; C[o + 3] = size;
      D[o] = x0; D[o + 1] = -W + Math.min(0, ac * a); D[o + 2] = x1; D[o + 3] = W + Math.max(0, ac * a); E[o] = H; E[o + 1] = v * a + p.back; E[o + 2] = b.z; E[o + 3] = b.R; F[o] = b.Hc; F[o + 1] = b.back; F[o + 2] = p.L; F[o + 3] = p.span / 2; G[o] = b.back - b.root; G[o + 1] = b.chord; G[o + 2] = b.sweep; G[o + 3] = b.tip; n++;
    }
    if (n) for (const a of this.attr) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } this.mesh.geometry.instanceCount = this.shadow.geometry.instanceCount = n; this.n = n; return n;
  }
}
