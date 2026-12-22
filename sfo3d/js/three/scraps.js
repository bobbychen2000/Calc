// Low broken cloud (FEW / SCT below 5,000 ft) as small ray-marched volumes in the scene (js/env/atmo/scraps.js: shapes, places, the
// rule that keeps a FEW layer out of the flight paths). One instanced box per cloud, drawn from the back; the ray stops at the scene
// depth of the prepass, so terrain, aircraft and buildings stand in the cloud without a cut edge, and the camera may be inside.
// Light: the Sun through the higher layers (sky.js cirrusShadow), the optical depth towards the Sun baked into the volume, the droplets'
// forward peak, light scattered again, sky from above, ground from below; then the haze to the cloud's distance. Places and
// fading are a pure function of the scene clock; no per-frame noise.
import { THREE, TSL } from './lib.js';
import { VOL, shapes, sunDepth, detailNoise, scrapAt } from '../env/atmo/scraps.js';
const { Fn, int, Break, uniform, attribute, varying, vec2, vec3, vec4, float, texture3D, exp, log, pow, sqrt, max, min, mix, clamp, dot, abs, normalize, smoothstep, positionGeometry, positionWorld, cameraPosition, cameraViewMatrix, cameraNear, cameraFar, screenUV, If, Loop, select, perspectiveDepthToViewZ } = TSL;
const MAXN = 700, STEPS = 14, STEPS_MAX = 36, STEP_M = 14, DETAIL_M = 130, ASP = 0.68, SUN_Q = 2 * Math.PI / 180, SUN_K = 2, UP_K = 1.5;
export class Scraps {
  constructor(E, sky, { time, depthNode = null }) {
    this.sky = sky; this.time = time; const { K, NX, NY, NZ } = VOL;
    this.vol = new THREE.Data3DTexture(new Uint8Array(K * NX * NY * NZ * 4), NX, NY, NZ * K); Object.assign(this.vol, { format: THREE.RGBAFormat, type: THREE.UnsignedByteType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, unpackAlignment: 1 });
    const n = 32; this.det = new THREE.Data3DTexture(detailNoise(n), n, n, n); Object.assign(this.det, { format: THREE.RedFormat, type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, unpackAlignment: 1, needsUpdate: true });
    const box = new THREE.BoxGeometry(1, 1, 1), g = new THREE.InstancedBufferGeometry(); g.index = box.index; g.setAttribute('position', box.getAttribute('position'));
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAXN * 4), 4); for (const x of [this.a, this.b]) x.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.instanceCount = 0;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: !depthNode, side: depthNode ? THREE.BackSide : THREE.FrontSide }); m.fog = false;
    // iA = (centre x, base y, centre z, width), iB = (height, shape, extinction x what is left of it, noise offset)
    const iA = attribute('iA', 'vec4'), iB = attribute('iB', 'vec4'); m.positionNode = vec3(iA.x.add(positionGeometry.x.mul(iA.w)), iA.y.add(positionGeometry.y.add(0.5).mul(iB.x)), iA.z.add(positionGeometry.z.mul(iA.w)));
    const vA = varying(iA, 'v_scrA'), vB = varying(iB, 'v_scrB'), U = sky.u; this.uPx = U.pxAng;
    const hg = (mu, k) => float(1 - k * k).div(pow(float(1 + k * k).sub(mu.mul(2 * k)), 1.5)).div(4 * Math.PI);
    const shade = Fn(() => {
      const ro = cameraPosition, rd = normalize(positionWorld.sub(ro)).toVar(), w = vA.w, h = vB.x; const lo = vec3(vA.x.sub(w.mul(0.5)), vA.y, vA.z.sub(w.mul(0.5))).toVar(), size = vec3(w, h, w).toVar();
      const inv = vec3(1.0).div(select(abs(rd).lessThan(1e-5), vec3(1e-5), rd)).toVar(), q0 = lo.sub(ro).mul(inv).toVar(), q1 = lo.add(size).sub(ro).mul(inv).toVar(), a3 = min(q0, q1), b3 = max(q0, q1);
      const t0 = max(max(a3.x, a3.y), max(a3.z, 0.0)).toVar(), t1 = min(b3.x, min(b3.y, b3.z)).toVar();
      if (depthNode) { const vz = cameraViewMatrix.mul(vec4(rd, 0.0)).z; t1.assign(min(t1, perspectiveDepthToViewZ(depthNode.sample(screenUV).r, cameraNear, cameraFar).div(min(vz, -1e-3)))); }
      const col = vec3(0.0).toVar(), Tv = float(1.0).toVar(), len = t1.sub(t0).toVar();
      If(len.greaterThan(0.0), () => {
        const tm = t0.add(t1).mul(0.5).toVar(), px = tm.mul(this.uPx).toVar();
        // steps: STEPS for a cloud far away; nearer and inside as many as keep them STEP_M apart (or 1 % of the distance), or the slices of the noise show
        const ns = clamp(len.div(max(tm.mul(0.01), STEP_M)).ceil(), STEPS, STEPS_MAX).toVar();
        const k = vB.y.add(0.5).floor().toVar(), dt = len.div(ns).toVar(), sg = vB.z, mu = dot(rd, U.sunDir).toVar();
        // the volume's own detail fades where its waves are below a pixel (mips of the noise)
        const lodD = max(log(max(px, dt.mul(0.4).mul(smoothstep(4000.0, 1500.0, tm))).mul(n / DETAIL_M)).div(Math.LN2), 0.0).toVar(), half = w.mul(0.5);
        const sunL = U.sunColor.mul(sky.cirrusShadow(vec3(vA.x, vA.y, vA.z))).toVar(); const p1 = hg(mu, 0.82).toVar(), p2 = hg(mu, 0.35).mul(0.85).toVar();
        const iter = float(0.5).toVar();
        Loop({ start: int(0), end: int(ns), type: 'int', condition: '<' }, () => {
          const p = ro.add(rd.mul(t0.add(dt.mul(iter)))).toVar(), q = p.sub(lo).div(size).toVar(); iter.addAssign(1.0);
          const s = texture3D(this.vol, vec3(q.x, q.y, clamp(q.z, 0.5 / NZ, 1 - 0.5 / NZ).add(k).div(K))).level(0).toVar();
          If(s.r.greaterThan(0.004), () => {
            const nz = texture3D(this.det, p.div(DETAIL_M).add(vB.w.mul(7.0))).level(lodD).r.sub(0.5);
            const d = clamp(s.r.add(nz.mul(float(1.0).sub(s.r.mul(0.65))).mul(1.5)), 0.0, 1.0).mul(smoothstep(0.0, 0.12, s.r)).toVar(); const e = d.mul(sg).toVar(), st = exp(e.mul(dt).negate()).toVar();
            // optical depths of this cloud towards the Sun (s.g = exp(-SUN_K x that of the unit volume)) and towards the zenith (s.b, UP_K); up = height in the cloud
            const ts = log(max(s.g, 0.004)).div(-SUN_K).mul(half).mul(sg).toVar(), tu = log(max(s.b, 0.004)).div(-UP_K).mul(half).mul(sg).toVar(), up = q.y;
            // Sun: forward peak, light scattered a few times, many times (diffuse: falls off as 1 / (1 + a tau), not as an exponential). Sky: from above through
            // the cloud over the point, direct and diffuse. Ground: at the base
            const J = sunL.mul(p1.mul(exp(ts.negate())).add(p2.mul(exp(ts.mul(-0.5)))).add(float(0.036).div(ts.mul(0.26).add(1.0)))).add(U.skyUp.mul(exp(tu.mul(-0.9)).mul(up.mul(0.45).add(0.24)).add(float(0.17).div(tu.mul(0.11).add(1.0))))).add(U.ground.mul(float(1.0).sub(up).mul(0.12).add(0.08)).add(U.skyFloor.mul(0.5))).add(U.flashCol.mul(U.flash.w).mul(0.4));
            col.addAssign(J.mul(Tv).mul(float(1.0).sub(st))); Tv.mulAssign(st); If(Tv.lessThan(0.004), () => { Break(); });
          });
        });
        const al = float(1.0).sub(Tv).toVar(); const F = sky.airTo(ro.add(rd.mul(tm))); col.assign(mix(F.glow.mul(al), col, F.T).add(F.flood.mul(al)));
      });
      return vec4(col.div(max(float(1.0).sub(Tv), 1e-4)), float(1.0).sub(Tv));
    }).once();
    m.colorNode = shade().rgb; m.opacityNode = shade().a;
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'scraps'; this.mesh.visible = false; E.scene.add(this.mesh);
  }
  // layers: sky.scraps; the light baked for the Sun's direction to the nearest 2 deg (the same in every session of a film)
  setLayers(layers, sunDir) {
    this.layers = layers; this.mesh.visible = layers.length > 0; if (!layers.length) return;
    const el = Math.max(4 * Math.PI / 180, Math.round(Math.asin(sunDir[1]) / SUN_Q) * SUN_Q), az = Math.round(Math.atan2(sunDir[0], sunDir[2]) / SUN_Q) * SUN_Q, key = el.toFixed(3) + ',' + az.toFixed(3);
    if (key !== this.key) { this.key = key; const D = shapes().d, Z = (this.zen ??= sunDepth([0, 1, 0], ASP)), S = sunDepth([Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)], ASP), o = this.vol.image.data; for (let i = 0; i < D.length; i++) { o[i * 4] = Math.round(D[i] * 255); o[i * 4 + 1] = Math.round(255 * Math.exp(-S[i] * SUN_K)); o[i * 4 + 2] = Math.round(255 * Math.exp(-Z[i] * UP_K)); } this.vol.needsUpdate = true; }
  }
  update(camPos) {
    if (!this.mesh.visible) return; const t = this.time.value, L = [];
    for (const l of this.layers) for (const s of l.field.items) { const [x, z, k] = scrapAt(l.field, s, l.drift, t, l.carry); if (k > 0.004) L.push([x, z, s, k * l.field.sigma, (x - camPos[0]) ** 2 + (z - camPos[2]) ** 2 + (s.y + s.h / 2 - camPos[1]) ** 2]); }
    L.sort((a, b) => b[4] - a[4]); const n = Math.min(MAXN, L.length), A = this.a.array, B = this.b.array;
    for (let i = 0; i < n; i++) { const [x, z, s, e] = L[L.length - n + i]; A.set([x, s.y, z, s.w], i * 4); B.set([s.h, s.k, e, s.s], i * 4); }
    this.a.needsUpdate = this.b.needsUpdate = true; this.mesh.geometry.instanceCount = n; this.n = n;
  }
}
