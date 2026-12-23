// Surface-marking ribbons (taxiway centrelines, holding positions, enhanced centrelines, edges, service roads, stand
// lead-ins, stop bars, red equipment boxes) for the three.js renderer: TSL port of js/live/markings.js MARK_VS/MARK_FS.
// The ribbon geometry is built unchanged by js/live/markings.js buildMarkings / buildStandMarks (via js/live/world.js).
// Across the line the paint is filtered: its true width smoothed over 1 px on either side, measured on the projected
// perpendicular. A thin line so becomes a soft one 2 px wide that keeps the same light wherever it lies between two rows of
// pixels. (Before: a hard ribbon of at least 1.2 px, which was brighter on a row than between two.) The ribbon is that much
// wider than the paint: 1 px x (metres per pixel at that distance) divided by the foreshortening of the ribbon across its
// own picture: |v.up| / sqrt(1 - (d.v)^2), v towards the camera, d along the line. (Before: sqrt(1 - (n.v)^2) of the perpendicular n, the same for lines square to the view only; at a low
// camera the perpendicular of an oblique line is seen mostly along the line itself, and the line broke up into pieces.)
// Floored at 0.012, i.e. a camera 1.5 m up sees lines whole to ~120 m; the filter keeps the area, so a far line has the
// same average contrast as its true coverage and the same footprint in every frame (stable under TRAA).
// Fragment: dashes anti-aliased with fwidth, averaging out far away; fade between 2.5 and 6 km. Lit by three.js (sun,
// CSM shadows, IBL, apron floodlights) with an up normal.
import { THREE, TSL } from './lib.js';
import { geometryOf } from './convert.js';
const { Fn, attribute, varying, vec3, vec4, float, texture, max, mod, smoothstep, length, fwidth, positionWorld, cameraPosition, cameraViewMatrix, normalize, abs, clamp, sqrt } = TSL;

const FILTER_PX = 1.0;
export function markingMaterial({ noiseTex, pxScale, reversed }) {
  const off = reversed ? 1 : -1;
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: off * 2, polygonOffsetUnits: off * 6, roughness: 0.6, metalness: 0 });
  const aPos = attribute('position', 'vec3'), aNrm = attribute('normal', 'vec3'), aExt = attribute('extra', 'vec4');
  // aNrm.xz = unit perpendicular, aNrm.y = dash duty ratio; aExt = (half width, side -1/+1, distance along, dash period)
  const toC = cameraPosition.sub(aPos); const dist = length(toC); const v = toC.div(max(dist, 1e-3));
  // n carries the miter length at polyline joints (js/live/markings.js Ribbons.line: up to 2x): the foreshortening is taken on the unit direction
  // (with the miter-scaled n each corner of the red boxes became a translucent triangle, found in the round-2 renders)
  const n = vec3(aNrm.x, 0.0, aNrm.z), u = normalize(n); const dv = v.x.mul(u.z).sub(v.z.mul(u.x));
  const fore = clamp(abs(v.y).div(sqrt(max(float(1.0).sub(dv.mul(dv)), 1e-6))), 0.012, 1.0);
  const soft = dist.mul(pxScale).mul(FILTER_PX).div(fore).toVar(), hw = aExt.x.add(soft);
  mat.positionNode = aPos.add(n.mul(aExt.y).mul(hw));
  const vAcross = varying(aExt.y.mul(hw), 'vAcross'), vHalf = varying(aExt.x, 'vHalf'), vSoft = varying(soft, 'vSoft'), vAlong = varying(aExt.z, 'vAlong'), vPeriod = varying(aExt.w, 'vPeriod'), vDuty = varying(aNrm.y.mul(aExt.w), 'vDuty');
  const col = attribute('color', 'vec4');
  mat.colorNode = Fn(() => {
    const wp = positionWorld; return vec4(col.rgb.mul(texture(noiseTex, wp.xz.mul(0.23)).r.mul(0.18).add(0.82)), 1.0);
  })();
  mat.opacityNode = Fn(() => {
    const step1 = (x) => smoothstep(vSoft.negate(), vSoft, x), a = col.a.mul(clamp(step1(vHalf.add(vAcross)).sub(step1(vAcross.sub(vHalf))), 0.0, 1.0)).toVar();
    const fw = fwidth(vAlong).add(1e-4);
    const f = mod(vAlong, max(vPeriod, 1e-3));
    const dash = smoothstep(fw.negate(), fw, f).mul(float(1.0).sub(smoothstep(vDuty.sub(fw), vDuty.add(fw), f))).mul(float(1.0).sub(smoothstep(vPeriod.mul(0.35), vPeriod, fw)));
    // far away the dash pattern averages to its duty ratio
    const avg = vDuty.div(max(vPeriod, 1e-3));
    const dashed = dash.add(avg.mul(smoothstep(vPeriod.mul(0.35), vPeriod, fw)));
    a.mulAssign(TSL.select(vPeriod.greaterThan(0.0), dashed, float(1.0)));
    const d = length(cameraPosition.sub(positionWorld));
    a.mulAssign(float(1.0).sub(smoothstep(2500.0, 6000.0, d)));
    return a;
  })();
  mat.normalNode = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz);
  return mat;
}
export function markingMeshes(world, mat) {
  const group = new THREE.Group(); group.name = 'markings';
  for (const it of world.items) if (it.prog === 'mark' && it.mesh) { const m = new THREE.Mesh(geometryOf(it.mesh), mat); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 1; m.matrixAutoUpdate = false; group.add(m); }
  return group;
}
