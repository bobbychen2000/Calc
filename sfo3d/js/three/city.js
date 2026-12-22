// Buildings and trees of the land around the airport (data/terrain/city.bin, tools/terrain/build_city.py: OSM footprints, roof shapes and heights from the
// 3DEP lidar, tree crowns from lidar + NAIP). Drawn by the three.js renderer only; the WebGL2 renderer keeps its painted city.
//   buildings: one mesh per 600 m chunk and size class. Vertices are shared (flat shading gives the facet normals); the roofs take their colour from the
//              ground images (js/three/ground.js landAt), seen from above like in the survey; walls (colour, windows, doors) are inferred per kind of building
//   trees:     instanced crowns per chunk, three levels of detail
//   update(camera position): hides chunks beyond the range of their class
import { THREE, TSL } from './lib.js';
import { landAt, landTexture } from './ground.js';
import { HQ, H0 } from '../world/terrain_data.js';
import { B3D_INTEGRATION } from '../../data/buildings3d/integration.js';   // footprints of the airport's own building models
const { Fn, attribute, varying, vec2, vec3, vec4, float, texture, max, min, mod, floor, fract, abs, fwidth, positionWorld, clamp, mix, step, smoothstep, normalize, cross, dFdx, dFdy, normalWorld, positionLocal, length, select, sin } = TSL;

export const CITY_RANGE = { ultra: { small: 9000, large: 20000, tree: 5000, near: 900 }, high: { small: 5200, large: 16000, tree: 3200, near: 520 }, medium: { small: 2600, large: 8000, tree: 1300, near: 250 }, low: { small: 1000, large: 3500, tree: 0, near: 0 }, lite: { small: 0, large: 2500, tree: 0, near: 0 } };
// wall colours (linear albedo; inferred): stucco and siding of Peninsula houses; tilt-up concrete, painted metal and render of the commercial blocks
const HOUSE = [[.56, .53, .47], [.62, .60, .56], [.47, .42, .34], [.40, .39, .37], [.55, .47, .37], [.36, .40, .42], [.50, .50, .46], [.58, .49, .42], [.30, .28, .26], [.44, .47, .41]];
const WORKS = [[.52, .51, .48], [.60, .59, .56], [.44, .42, .38], [.36, .37, .38], [.50, .46, .39], [.40, .30, .24]];
const OFFICE = [[.50, .49, .46], [.42, .40, .36], [.58, .57, .54], [.33, .33, .34]];
const hash = (n) => { let h = n * 374761393 | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

export class City {
  constructor(world, opts) {
    this.group = new THREE.Group(); this.group.name = 'city'; const T = world.terrain, F = T.data && T.data.city; this.R = CITY_RANGE[opts.tier] || CITY_RANGE.medium; this.chunks = []; this.stats = null; if (!F) return;
    const t0 = performance.now(); this._buildings(F, T, buildingMaterial(world, opts)); if (this.R.tree) this._trees(F, T, treeMaterial(opts)); T.data.city = null;
    this.stats = { ...F.head.stats, meshes: this.chunks.length, vertices: this.nv, triangles: this.nt, ms: Math.round(performance.now() - t0) };
  }
  _buildings(F, T, mat) {
    const S = F.S, CH = F.head.chunk, hd = S.head.data, xz = S.xz.data, Y = S.y.data, tri = S.tri.data, C = S.chunks.data; let h = 0, v = 0, t = 0, id = 0; this.nv = this.nt = 0;
    for (let c = 0; c < C.length; c += 5) {
      const ox = F.head.x0 + C[c] * CH, oz = F.head.z0 + C[c + 1] * CH, B = [new Buf(), new Buf()];
      for (let k = 0; k < C[c + 2]; k++) {
        const f = hd[h * 5], kind = f & 15, nr = f >> 5 & 1023, n0 = hd[h * 5 + 1], n = hd[h * 5 + 2], nt = hd[h * 5 + 3], base = hd[h * 5 + 4] * HQ + H0; const rings = []; let left = n0; for (let i = 1; i < nr; i++) { rings.push(hd[(h + i) * 5]); left -= hd[(h + i) * 5]; } rings.push(left); h += nr;
        if (f >> 15) { let x = ox, z = oz; for (let i = 0; i < n0; i++) { x += xz[(v + i) * 2] / 10 / n0; z += xz[(v + i) * 2 + 1] / 10 / n0; } if (modelled(x, z)) { v += n; t += nt * 3; if (kind !== 5) id++; continue; } }
        let top = 0, lo = 1e9; for (let i = 0; i < n; i++) { const y = Y[v + i] * HQ + H0; if (y > top) top = y; if (i < n0 && y < lo) lo = y; } if (kind !== 5) id++;
        const G = B[kind === 0 || kind === 5 && top - base < 4 ? 0 : 1], r = hash(id), pal = kind === 0 ? HOUSE : kind === 1 ? HOUSE : kind === 2 ? WORKS : OFFICE; const w = kind === 5 ? [.42, .42, .41] : pal[Math.floor(r * pal.length)], g = 0.68 + 0.24 * hash(id + 7919);
        const flat = top - lo < 0.12 && kind > 0, par = flat ? (kind === 5 ? 0 : 0.7) : 0, seed = Math.floor(hash(id + 104729) * 255), foot = kind === 5 ? base : footOf(T, xz, v, n0, ox, oz, base), col = [w[0] * g, w[1] * g, w[2] * g]; const a = G.n;
        // walls: ring at the top (raised by a parapet on flat roofs), ring at the foot; roof vertices of their own when there is a parapet
        for (let i = 0; i < n0; i++) { const x = xz[(v + i) * 2] / 10, z = xz[(v + i) * 2 + 1] / 10, y = Y[v + i] * HQ + H0; G.v(x, y + par, z, col, kind, seed, base + 0.5, y); G.v(x, foot, z, col, kind, seed, base + 0.5, y); }
        for (let q = 0, o = 0; q < rings.length; o += rings[q++]) for (let i = 0; i < rings[q]; i++) { const p = a + (o + i) * 2, s = a + (o + (i + 1) % rings[q]) * 2; G.i.push(p, p + 1, s, s, p + 1, s + 1); }
        const b = G.n; for (let i = par ? 0 : n0; i < n; i++) G.v(xz[(v + i) * 2] / 10, Y[v + i] * HQ + H0, xz[(v + i) * 2 + 1] / 10, col, kind, seed, base + 0.5, top);
        const at = (i) => par ? b + i : i < n0 ? a + i * 2 : b + i - n0; for (let i = 0; i < nt * 3; i++) G.i.push(at(tri[t + i])); v += n; t += nt * 3;
      }
      B.forEach((G, k) => { if (!G.n || !(k ? this.R.large : this.R.small)) return; const m = new THREE.Mesh(G.geometry(), mat); m.position.set(ox, 0, oz); m.updateMatrix(); m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; m.name = k ? 'city-large' : 'city-small'; this.group.add(m); this.nv += G.n; this.nt += G.i.length / 3; this.chunks.push({ m, x: ox + CH / 2, z: oz + CH / 2, r: k ? this.R.large : this.R.small }); });
    }
  }
  _trees(F, T, mat) {
    const S = F.S, CH = F.head.chunk, C = S.tchunks.data, P = S.txz.data, Z = S.tsize.data, K = S.tcol.data; const lods = [crownGeometry(2, true), crownGeometry(1, false), crownGeometry(0, false)]; let o = 0; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color(); this.nTree = 0;
    for (let c = 0; c < C.length; c += 3) {
      const n = C[c + 2], ox = F.head.x0 + C[c] * CH, oz = F.head.z0 + C[c + 1] * CH; const im = new THREE.InstancedMesh(lods[0], mat, n); let top = -1e9, lo = 1e9;
      for (let i = 0; i < n; i++, o++) { const x = P[o * 2] / 10, z = P[o * 2 + 1] / 10, h = Z[o * 2] / 5, r = Z[o * 2 + 1] / 20, y = T.meshY(ox + x, oz + z); q.setFromAxisAngle(up, hash(o) * 6.283); M.compose(p.set(x, y, z), q, s.set(r * 1.12, h, r * 1.12)); im.setMatrixAt(i, M); if (y + h > top) top = y + h; if (y < lo) lo = y;
        // the crown colour as imaged from above (sunlit side), held inside the range of living foliage (red at most 0.84 - 1.04 of green: a 1 m pixel mixes in soil and shade)
        let a = (K[o * 3] / 255) ** 2, b = (K[o * 3 + 1] / 255) ** 2, d = (K[o * 3 + 2] / 255) ** 2; const Y = Math.max(.02, .3 * a + .6 * b + .1 * d), g = Math.min(.125, Math.max(.06, Y * 1.25)) / Y; a *= g; b *= g; d *= g; const m = Math.max(a, b * .72); im.setColorAt(i, col.setRGB(Math.min(m, b * (.84 + .20 * hash(o + 5e5))), Math.max(b, .045), Math.min(d, b * .60))); }
      const box = new THREE.Box3(new THREE.Vector3(-8, lo, -8), new THREE.Vector3(CH + 8, top, CH + 8)); im.boundingBox = box; im.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const L = lods.map((g, k) => { if (!k) return im; const m = new THREE.InstancedMesh(g, mat, n); m.instanceMatrix = im.instanceMatrix; m.instanceColor = im.instanceColor; m.boundingBox = box; m.boundingSphere = im.boundingSphere; return m; });
      for (const m of L) { m.position.set(ox, 0, oz); m.updateMatrix(); m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = m !== L[2]; m.name = 'city-trees'; m.visible = false; this.group.add(m); }
      this.chunks.push({ L, x: ox + CH / 2, y: (lo + top) / 2, z: oz + CH / 2, r: this.R.tree, near: this.R.near }); this.nTree += n;
    }
  }
  update(P) {
    if (!P) return; const x = P[0] !== undefined ? P[0] : P.x, y = P[1] !== undefined ? P[1] : P.y, z = P[2] !== undefined ? P[2] : P.z;
    for (const c of this.chunks) { const d = Math.hypot(x - c.x, z - c.z, (y - (c.y || 40)) * .7) ; const on = d < c.r + 420; if (c.L) { const k = !on ? -1 : d < c.near * .45 + 420 ? 0 : d < c.near * 2 + 420 ? 1 : 2; c.L.forEach((m, i) => { m.visible = i === k; }); } else { c.m.visible = on; c.m.castShadow = d < (c.m.name === 'city-small' ? 2400 : 6000); } }   // (no shadows from what is a few pixels high: a fifth of the cost)
  }
}

// is there a model of its own at (x, z)? (outer rings of all assets, boxes of the landside units except the AirTrain)
function modelled(x, z) {
  for (const [r] of B3D_INTEGRATION.physics.rings) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; if (c) return true; }
  return B3D_INTEGRATION.units.landside.some(({ unit, box: b }) => !/^airtrain/.test(unit) && x > b[0] && x < b[3] && z > b[2] && z < b[5]);
}
// foot of a building: under the lowest drawn ground along its outline (the mesh is coarser than the survey on slopes)
export function footOf(T, xz, v, n0, ox, oz, base) { let g = base - 0.3; for (let i = 0; i < n0; i++) { const y = T.meshY(ox + xz[(v + i) * 2] / 10, oz + xz[(v + i) * 2 + 1] / 10) - 0.3; if (y < g) g = y; } return g; }

class Buf {
  constructor() { this.p = []; this.c = []; this.k = []; this.i = []; this.n = 0; }
  v(x, y, z, c, kind, seed, base, roof) { this.p.push(x, y, z); this.c.push(Math.sqrt(c[0]) * 255, Math.sqrt(c[1]) * 255, Math.sqrt(c[2]) * 255, seed); this.k.push(base, roof - base, kind); this.n++; }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('wall', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true)); g.setAttribute('house', new THREE.BufferAttribute(new Float32Array(this.k), 3)); g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}

// crown of unit height and unit radius standing on y = 0: a lumpy ellipsoid from 22 % to 100 % of the height; lod 1 with a trunk
function crownGeometry(detail, trunk) {
  const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position, n = P.count; const N = new Float32Array(n * 3), pos = [], nor = []; const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).normalize(); const k = 1 + .20 * Math.sin(v.x * 5.1 + v.y * 3.3 + 1.7) * Math.sin(v.z * 4.7 - v.y * 4.1) + .15 * Math.sin(v.x * 11 + 2) * Math.sin(v.z * 9.3 + v.y * 8.1); const w = v.y < 0 ? 1 : 1 - .16 * v.y * v.y; pos.push(v.x * k * w, .60 + v.y * k * (v.y > 0 ? .40 : .38), v.z * k * w); nor.push(v.x, v.y * .8 + .25, v.z); }
  if (trunk) for (let i = 0; i < 5; i++) { const a = i / 5 * 6.2832, b = (i + 1) / 5 * 6.2832, r = .07, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)]; for (const [p, y] of [[A, 0], [B, .4], [B, 0], [A, 0], [A, .4], [B, .4]]) { pos.push(p[0] * r, y, p[1] * r); nor.push(p[0], 0, p[1]); } }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); o.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); return o;
}
function treeMaterial({ noiseTex }) {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: .9, metalness: 0 });
  mat.colorNode = Fn(() => {   // leaf masses: light and dark clumps at 1.5 m and 0.4 m, darker towards the ground; bark on the trunk
    const w = positionWorld, l = positionLocal; const p = vec2(w.x.add(w.y.mul(.7)), w.z.sub(w.y.mul(.5))); const f = float(1).sub(smoothstep(.3, 1.6, length(fwidth(w)))); const n = texture(noiseTex, p.mul(.045)).r.sub(.5).mul(1.1).add(texture(noiseTex, p.yx.mul(.155)).r.sub(.5).mul(f).mul(1.3)).add(1);
    return vec4(vec3(max(n, .3)).mul(smoothstep(.1, .85, l.y).mul(.55).add(.5)), 1);
  })();
  return mat;
}

function buildingMaterial(world, { noiseTex, night, Q }) {
  const land = landTexture(world, Q && Q.aniso || 8); const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide }); mat.flatShading = true;
  const W = varying(attribute('wall', 'vec4'), 'vCityWall'), H = varying(attribute('house', 'vec3'), 'vCityHouse');
  const N = normalize(cross(dFdy(positionWorld), dFdx(positionWorld)));   // facet normal (sign not needed below)
  const core = Fn(() => {
    const wp = positionWorld, up = abs(N.y), isRoof = smoothstep(.25, .35, up).toVar(); const kind = floor(H.z.add(.5)).toVar(), seed = W.w;
    // roof: as imaged from above, gravel / shingle grain close up
    const px = length(fwidth(wp)).toVar(); const grain = texture(noiseTex, wp.xz.mul(.31)).r.mul(.5).add(texture(noiseTex, wp.xz.mul(1.3)).g.mul(.5)).sub(.5).mul(float(1).sub(smoothstep(.15, .8, px))).mul(.35).add(1);
    const roof0 = (land ? landAt(land, wp.xz).rgb : vec3(.3, .29, .27)).mul(grain).toVar();
    // white membrane roofs are clipped in the survey: soiling and ponding stains at 60, 14 and 4 m (inferred)
    const st = texture(noiseTex, wp.xz.mul(.0042)).r.mul(.45).add(texture(noiseTex, wp.xz.mul(.018).add(.37)).g.mul(.35)).add(texture(noiseTex, wp.xz.mul(.066)).b.mul(.2)); const roofC = roof0.mul(mix(vec3(1), mix(vec3(.80, .79, .765), vec3(1.0), smoothstep(.25, .75, st)), smoothstep(.30, .46, roof0.g)));
    // wall coordinates: along the wall, height above the ground at the foot
    const tx = normalize(vec2(N.z.negate(), N.x).add(vec2(1e-5, 0))); const u = wp.x.mul(tx.x).add(wp.z.mul(tx.y)).toVar(), h = wp.y.sub(H.x).toVar(); const col = W.xyz.mul(W.xyz).toVar(); const fu = max(fwidth(u), 1e-3), fh = max(fwidth(h), 1e-3);
    // box-filtered periodic bar: share of the pixel inside [a, b] of a pattern of period P
    const bar = (x, P, a, b, f) => { const c = (a + b) / 2, w = (b - a) / 2; const d = abs(fract(x.div(P)).mul(P).sub(c)); const e = clamp(float(w).add(f.mul(.5)).sub(d).div(f), 0, 1); return mix(e, float((b - a) / P), smoothstep(P * .35, P * .9, f)); };
    const res = step(kind, 1.5), works = step(1.5, kind).mul(step(kind, 2.5)), office = step(2.5, kind).mul(step(kind, 4.5)); const uu = u.add(seed.mul(17));
    const wR = bar(uu, 3.4, .9, 2.4, fu).mul(bar(h, 2.9, .95, 2.2, fh)), wO = bar(h, 3.8, 1.0, 2.9, fh).mul(bar(uu, 1.6, .08, 1.52, fu).mul(.9)), wW = bar(uu, 9.0, 2.0, 5.6, fu).mul(clamp(float(4.2).sub(h).div(fh).add(.5), 0, 1)).mul(step(.35, fract(floor(uu.div(9)).mul(.618).add(seed.mul(7)))));
    const above = clamp(H.y.sub(.35).sub(h).div(fh).add(.5), 0, 1); const glass = wR.mul(res).add(wO.mul(office)).mul(above).mul(step(.2, h)).toVar(); const door = wW.mul(works).mul(above);
    const grime = texture(noiseTex, vec2(u.mul(.06), wp.y.mul(.03))).r.mul(.22).add(.86); const joint = bar(uu, 7.3, 0, .06, fu).mul(works).mul(.35); col.mulAssign(grime.mul(float(1).sub(joint)).mul(smoothstep(-.5, .8, h).mul(.25).add(.75)));
    col.assign(mix(col, vec3(.30, .30, .29), door.mul(.75))); const pane = fract(sin(floor(uu.div(3.4)).mul(12.9898).add(floor(h.div(2.9)).mul(78.233)).add(seed.mul(431))).mul(43758.5453)); const blind = mix(float(.45), step(.55, pane).mul(pane), float(1).sub(smoothstep(.5, 2.5, fu)));   // drawn blinds and curtains behind some panes
    col.assign(mix(col, mix(vec3(.035, .040, .045), vec3(.22, .21, .19), blind.mul(.8)), glass));
    const c = mix(select(kind.greaterThan(4.5), W.xyz.mul(W.xyz), col), roofC, isRoof); return vec4(c, mix(mix(float(.9), float(.16), glass.mul(float(1).sub(isRoof))), float(.93), isRoof));
  }).once();
  const lit = Fn(() => { const wp = positionWorld, isRoof = smoothstep(.25, .35, abs(N.y)); const tx = normalize(vec2(N.z.negate(), N.x).add(vec2(1e-5, 0))); const u = wp.x.mul(tx.x).add(wp.z.mul(tx.y)), h = wp.y.sub(H.x); const c = core(); const r = fract(sin(floor(u.div(3.4)).mul(12.9898).add(floor(h.div(2.9)).mul(78.233)).add(W.w.mul(431))).mul(43758.5453));
    return vec3(1, .78, .52).mul(step(.72, r)).mul(smoothstep(.5, .2, c.w)).mul(float(1).sub(isRoof)).mul(night).mul(.35); });
  mat.colorNode = vec4(core().xyz, 1); mat.roughnessNode = core().w; if (night) mat.emissiveNode = lit(); return mat;
}
