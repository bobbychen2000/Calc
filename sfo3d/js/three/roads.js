// Material of the motorway / ramp / bridge surfaces (js/world/terrain_roads.js, prog 'road'): lanes, shoulders and lane lines from the
// lateral and longitudinal coordinates of each surface, anti-aliased with fwidth.
// Lane lines: California MUTCD figure 3A-102 detail 12 (45 mph and more: 12 ft line, 36 ft gap), left edge line yellow (detail 25), right edge
// line white (detail 27B), 6 in wide; gores with 12 in chevrons every 20 ft. Surface tone: the ground image averaged over 5 m (which stretch is
// concrete and which asphalt, as in 2024); outside the images PCC 0.27, asphalt 0.13. Oil-darkened lane centres.
import { THREE, TSL } from './lib.js';
import { landTone } from './ground.js';
const { Fn, attribute, varying, vec2, vec3, vec4, float, texture, max, min, mod, floor, abs, fwidth, positionWorld, clamp, mix, step, smoothstep, exp, normalLocal, dot } = TSL;
const FT = 0.3048;
// share of the pixel footprint f that a line of half width h at distance d covers (box filter: the overlap, at most the whole line)
const line = (d, h, f) => clamp(float(h).add(f.mul(0.5)).sub(abs(d)).div(max(f, 1e-4)), 0, min(float(1), float(2 * h).div(max(f, 1e-4))));

export function roadMaterial({ noiseTex, reversed, land = null }) {   // land: the ground images (js/three/ground.js landTexture)
  const off = reversed ? 1 : -1; const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: off * 1, polygonOffsetUnits: off * 2, roughness: 0.93, metalness: 0 });
  const uv = varying(attribute('uv', 'vec2'), 'vRoadUv'), L = varying(attribute('color', 'vec4'), 'vRoadLanes'), E = varying(attribute('extra', 'vec4'), 'vRoadExtra');
  mat.colorNode = Fn(() => {
    const u = uv.x, s = uv.y, wp = positionWorld; const code = floor(E.w.add(0.5)), two = step(3.5, code), c2 = code.sub(two.mul(4)), conc = step(1.5, c2).toVar(); const n = floor(L.y.add(0.5));
    const lw = L.x.mul(2).sub(L.z).sub(L.w).div(n), a = u.add(L.x).sub(L.z), W = lw.mul(n); const f = fwidth(u), fs = fwidth(s);
    const inside = step(0, a).mul(step(a, W)); const n1 = texture(noiseTex, vec2(wp.x.mul(0.8).add(wp.z.mul(0.6)), wp.z.mul(0.8).sub(wp.x.mul(0.6))).mul(0.0087)).b, n2 = texture(noiseTex, wp.xz.mul(0.31)).r, n3 = texture(noiseTex, vec2(u.mul(0.11), s.mul(0.0035))).r;
    // aged concrete / asphalt; shoulders of motorways are asphalt
    const pcc = vec3(0.272, 0.263, 0.243), ac = vec3(0.128, 0.128, 0.128); const base = mix(ac, pcc, conc.mul(max(inside, E.z))).toVar(); const gore = step(15.5, code);
    if (land) { const t = landTone(land, wp.xz, 5); const Y = dot(t.rgb, vec3(.21, .72, .07)); base.assign(mix(base, mix(vec3(Y).mul(vec3(1.01, 1.0, .97)), t.rgb, .4).clamp(.055, .31), t.a)); conc.assign(mix(conc, smoothstep(.17, .24, Y), t.a)); }
    const c = base.mul(n1.mul(0.22).add(n2.mul(0.16)).add(n3.mul(0.12)).add(0.75)).toVar();
    // lane centres darkened by oil, wheel paths a little lighter on asphalt; sawn joints every 4.6 m on concrete, only close up
    const q = mod(a, lw).div(lw).sub(0.5); const wear = exp(q.mul(q).mul(-26)).mul(inside).mul(smoothstep(2.5, 0.8, f)); c.mulAssign(float(1).sub(wear.mul(mix(float(0.10), float(0.27), conc)).mul(float(1).sub(gore))));
    const j = mod(s, 4.57).sub(2.285); c.mulAssign(float(1).sub(line(j, 0.012, fs).mul(0.5).mul(conc).mul(inside).mul(smoothstep(0.35, 0.05, fs))));
    // lane lines
    const k = floor(a.div(lw).add(0.5)), dl = a.sub(k.mul(lw)), P = 48 * FT, D = 12 * FT; const isLane = step(0.5, k).mul(step(k, n.sub(0.5))).mul(float(1).sub(two.mul(step(abs(k.sub(n.mul(0.5))), 0.25))));
    const m = mod(s, P), dash = clamp(m.div(max(fs, 1e-4)).add(0.5), 0, 1).mul(clamp(float(D).sub(m).div(max(fs, 1e-4)).add(0.5), 0, 1)); const dsh = mix(dash, float(D / P), smoothstep(P * 0.3, P * 0.9, fs));
    const h = 3 * 0.0254; const white = line(dl, h, f).mul(isLane).mul(dsh).add(line(a.sub(W), h, f).mul(float(1).sub(E.y))).add(line(a, h, f).mul(float(1).sub(E.x)).mul(two)); const yellow = line(a, h, f).mul(float(1).sub(E.x)).mul(float(1).sub(two)).add(line(abs(a.sub(W.mul(0.5))).sub(0.11), h * 0.7, f).mul(two));
    const chev = line(mod(s.add(abs(u)), 6.1).sub(3.05), 0.21, max(f, fs)).mul(gore).mul(step(1.5, L.y)).mul(step(abs(u), L.x.sub(0.25))).mul(0.8);
    c.assign(mix(c, vec3(0.62, 0.62, 0.60), clamp(mix(white, chev, gore), 0, 1).mul(0.85))); c.assign(mix(c, vec3(0.62, 0.40, 0.07), clamp(yellow, 0, 1).mul(0.85).mul(float(1).sub(gore))));
    // the edge drop into the ground: gravel and dirt
    c.assign(mix(c, vec3(0.20, 0.17, 0.13), float(1).sub(step(0.5, normalLocal.y)).mul(0.8)));
    return vec4(c, 1);
  })();
  return mat;
}
