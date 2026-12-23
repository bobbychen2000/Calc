// Clear flight-deck glass and what stands behind it, drawn near the camera only (models with `deck`: js/aircraft/flightdeck.js, js/aircraft/flightdeck_inside.js).
//
// Far away (DECK_FAR and beyond), on the low tier and in the old renderer the panes are the opaque dark glass that is part of the aircraft's own mesh (material tex -2);
// near, that part is left out and two more meshes take its place:
//   inside   opaque; colour, roughness, metal, own light and the share of the sky that reaches each corner through the panes come with the corners. Takes and
//            throws sun shadows like the rest of the aircraft: the sun falls through the openings onto the crew and the seats.
//   glass    a thin sheet: sky, clouds and sun glint by Fresnel, from the outer surface and from the coloured conducting film of the heating (deck.glass.film), the rest lets the inside through. Drawn after all opaque
//            things and after the sky, back faces (the far side's panes seen through the near ones) before front faces, no depth written: clouds, smoke and rain
//            in front of it come later. Between DECK_NEAR and DECK_FAR it darkens to the look of the far panes, so the change is not seen.
// Costs one draw for the inside, two for the glass, one more for each shadow cascade, at most 15,000 triangles, for aircraft inside DECK_FAR only.
import { THREE, TSL } from './lib.js';
import { DECK_MATS } from '../aircraft/flightdeck_inside.js';
import { viewerPixel, lightViewer } from '../env/aircraft_lights.js';
import { facingNormalView, lampK } from './tsl/common.js';
const { uniform, attribute, vec3, vec4, float, dot, clamp, mix, pow } = TSL;

export const DECK_NEAR = 110, DECK_FAR = 150;                 // metres with a 50-degree lens on 1080 lines (inf: a pane is some 5 pixels high at 150 m); a longer lens or more lines reach further by the same factor
const PIXEL = 2 * Math.tan(25 * Math.PI / 180) / 1080;        // the angle of a pixel of that lens
export const TINT = 0.60;                                     // share of the light from inside that the pane keeps, besides what it reflects (inf; N22995 at SFO, 24 Oct 2026: a sunlit white shirt behind the side pane is 0.8 as bright as the paint)
export const BOUNCE = 0.0107;                                 // sunlight thrown about in the cockpit, per square metre of sunlit pane: 0.75 (glass) x 0.3 / (1 - 0.3) (mean reflectance) / 30 m2 (walls, floor, ceiling, seats) (inf)
export const DOME = 0.05;                                     // light in the cockpit at night, lamp units (inf: a dimmed dome light, about 1.5 lux)

const ou = (key, init) => uniform(init).onObjectUpdate(({ object }) => { const U = object.userData.acU; return U && U[key] !== undefined ? U[key] : init; });

function glassMaterial() {
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, clearcoat: 1 }); m.forceSinglePass = false;   // back faces, then front faces
  const dark = ou('deckDark', 0), n = facingNormalView(), g = pow(float(1.0).sub(clamp(dot(n, TSL.positionViewDirection), 0.0, 1.0)), 5.0).toVar(), film = mix(attribute('deckFilm', 'vec3'), vec3(0.04), dark);   // (plain glass far away, like the dark panes)
  const F = float(1.0).sub(float(0.96).mul(float(1.0).sub(g)).mul(float(1.0).sub(dot(film, vec3(1 / 3)))).mul(float(1.0).sub(g)));   // share reflected by the two together
  const keep = mix(float(TINT), float(1.0), dark);
  m.colorNode = vec4(vec3(0.012, 0.013, 0.015).mul(keep), 1.0); m.opacityNode = F.add(float(1.0).sub(F).mul(keep));
  m.roughnessNode = float(0.06); m.metalnessNode = float(0.0); m.clearcoatNode = float(1.0); m.clearcoatRoughnessNode = float(0.02); m.normalNode = n; m.clearcoatNormalNode = n; m.ior = 1.5; m.specularColorNode = film.div(0.04);
  // the light computed for the sheet is light per area, the blender multiplies by the coverage again: divide first (before the haze is added), or the reflection
  // of a clear pane would lose two thirds of its strength
  m.setupOutput = function (builder, o) { const c = o.toVar(); return THREE.NodeMaterial.prototype.setupOutput.call(this, builder, vec4(c.rgb.div(c.a.max(0.02)), c.a)); };
  return m;
}
function insideMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), a = attribute('deckA', 'vec4'), b = attribute('deckB', 'vec3'), cabin = ou('fusB', new THREE.Vector4()).w, up = attribute('normal', 'vec3').y;
  m.colorNode = vec4(a.xyz, 1.0); m.roughnessNode = a.w; m.metalnessNode = b.x; m.aoNode = b.y; m.normalNode = facingNormalView();
  // b.z: how much of the light that is thrown about in here reaches the corner: 1 = as everywhere, more on the faces above the white shirts, 0 on the screws outside. The dome light comes from above
  m.emissiveNode = mix(attribute('deckDay', 'vec3'), attribute('deckNight', 'vec3').add(a.xyz.mul(vec3(1.0, 0.86, 0.66)).mul(up.mul(0.4).add(0.6)).mul(DOME).mul(TSL.min(b.z, 1.0))), cabin).mul(lampK).add(a.xyz.mul(ou('deckSun', new THREE.Vector3())).mul(b.z.mul(1 / Math.PI)));
  m.receivedShadowPositionNode = TSL.positionWorld.add(TSL.normalWorldGeometry.mul(0.015));       // shadows are looked up 1.5 cm over the surface: the folds of a sleeve are smaller than the texels of the shadow map (a weave of dots otherwise)
  m.shadowTaps = 16;      // the light that falls in through a window is all soft edge (js/three/engine.js pcfTemporal)
  return m;
}
const insideGeometry = (D) => {
  const n = D.mat.length, A = new Float32Array(n * 4), B = new Float32Array(n * 3), E = new Float32Array(n * 3), N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const q = DECK_MATS[D.mat[i]]; A.set(q.rgb, i * 4); A[i * 4 + 3] = q.rough; B[i * 3] = q.metal; B[i * 3 + 1] = D.amb[i]; B[i * 3 + 2] = D.lit ? D.lit[i] : 1; E.set(q.day, i * 3); N.set(q.night, i * 3); }
  return shape(D, { deckA: [A, 4], deckB: [B, 3], deckDay: [E, 3], deckNight: [N, 3] });
};
const shape = (D, more = {}) => { const g = new THREE.BufferGeometry(); for (const [k, [a, s]] of Object.entries({ position: [D.pos, 3], normal: [D.nrm, 3], ...more })) g.setAttribute(k, new THREE.BufferAttribute(a, s)); g.setIndex(new THREE.BufferAttribute(D.idx, 1)); g.computeBoundingSphere(); return g; };

/** one per scene: the two materials, the meshes per model, the switch per aircraft */
export class FlightDecks {
  constructor(group, { on = true } = {}) { this.group = group; this.on = on; this.shapes = new WeakMap(); this.waiting = new WeakSet(); this.mats = null; }
  /** stands for the dark panes of the aircraft's own mesh while the clear ones are drawn */
  static hidden = Object.assign(new THREE.MeshBasicNodeMaterial(), { visible: false });
  start() {
    if (this.mats) return; this.mats = { glass: glassMaterial(), inside: insideMaterial() };
    // one triangle without area in each material, always drawn: the programs are there before the first aircraft comes near (no missing pane on the first picture)
    const keep = (g, m, order, cast) => { const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = order; q.castShadow = cast; q.receiveShadow = true; this.group.add(q); };
    const D = { pos: new Float32Array(9), nrm: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), idx: new Uint32Array([0, 1, 2]), mat: new Uint8Array(3), amb: new Float32Array(3) }; keep(shape(D, { deckFilm: [new Float32Array(9), 3] }), this.mats.glass, 2, false); keep(insideGeometry(D), this.mats.inside, 0, true);
  }
  /** glass and inside of one model: made when an aircraft comes near, or before that in a quiet moment (some 0.2 to 0.7 s of arithmetic the first time) */
  meshesOf(model) {
    let s = this.shapes.get(model); if (s) return s;
    const G = model.deck.glass, m2 = (model.deck.scale || 1) ** 2, area = new Float32Array(G.idx.length), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();   // half the cross product of each triangle: normal x square metres
    for (let i = 0; i < G.idx.length; i += 3) { a.fromArray(G.pos, G.idx[i] * 3); b.fromArray(G.pos, G.idx[i + 1] * 3).sub(a); c.fromArray(G.pos, G.idx[i + 2] * 3).sub(a); b.cross(c).multiplyScalar(0.5 * m2).toArray(area, i); }
    s = { glass: shape(G, { deckFilm: [G.film, 3] }), inside: insideGeometry(model.deck.inside), area }; this.shapes.set(model, s); return s;
  }
  // sunlight that comes in through the panes and is thrown about inside: sun's colour x strength x sunlit pane area x BOUNCE
  sunInside(e, area) {
    const L = this.sun || (this.sun = (() => { let l = null; const top = this.group.parent || this.group; top.traverse(o => { if (o.isDirectionalLight && !l) l = o; }); return l; })()), out = e.U.deckSun || (e.U.deckSun = new THREE.Vector3()); if (!L || !(L.intensity > 0)) return out.set(0, 0, 0);
    const m = e.group.matrix.elements, x = L.position.x - L.target.position.x, y = L.position.y - L.target.position.y, z = L.position.z - L.target.position.z, l = Math.hypot(x, y, z) || 1;
    const a = (m[0] * x + m[1] * y + m[2] * z) / l, b = (m[4] * x + m[5] * y + m[6] * z) / l, c = (m[8] * x + m[9] * y + m[10] * z) / l; let S = 0; for (let i = 0; i < area.length; i += 3) S += Math.max(0, area[i] * a + area[i + 1] * b + area[i + 2] * c);
    const k = L.intensity * S * BOUNCE; return out.set(L.color.r * k, L.color.g * k, L.color.b * k);
  }
  later(model) { if (this.shapes.has(model) || this.waiting.has(model) || typeof requestIdleCallback !== 'function') return; this.waiting.add(model); requestIdleCallback(() => { if (this.on) this.meshesOf(model); }); }
  // e: the aircraft's entry in js/three/aircraft.js, d: distance to the camera in metres. Where the app has told its camera and lens (setLightViewer) the real distance from there to
  // the nose counts instead of d: the film renderer hands in a camera moved closer by its longest lens, and the lens must not count twice. Returns true when the clear glass is drawn (the dark panes stay away)
  update(e, ac, model, d, shadow) {
    if (!model || !model.deck || !this.on) { this.hide(e); return false; }
    const v = lightViewer(), px = viewerPixel(); if (v && px) { const r = (ac.T && ac.T.xMain) || 0, f = ac.fwd || [0, 0, 0], p = ac.pos; d = Math.hypot(v[0] - p[0] - f[0] * r, v[1] - p[1] - f[1] * r, v[2] - p[2] - f[2] * r) * px / PIXEL; }
    this.start(); if (!(d < DECK_FAR)) { this.hide(e); this.later(model); return false; }
    const S = this.meshesOf(model);
    if (!e.deck || e.deck.model !== model) {
      this.drop(e); const mesh = (g, m, order) => { const q = new THREE.Mesh(g, m); q.matrixAutoUpdate = false; q.userData.acU = e.U; q.renderOrder = order; q.receiveShadow = true; e.group.add(q); return q; };
      e.deck = { model, glass: mesh(S.glass, this.mats.glass, 2), inside: mesh(S.inside, this.mats.inside, 0) };
    }
    const t = Math.min(1, Math.max(0, (d - DECK_NEAR) / (DECK_FAR - DECK_NEAR))); e.U.deckDark = t * t * (3 - 2 * t); this.sunInside(e, S.area);
    const P = ac.placement(); for (const q of [e.deck.glass, e.deck.inside]) { q.matrix.fromArray(P); q.matrixWorldNeedsUpdate = true; q.visible = true; } e.deck.inside.castShadow = shadow; e.deck.glass.castShadow = false;
    return true;
  }
  hide(e) { if (e.deck) e.deck.glass.visible = e.deck.inside.visible = false; }
  drop(e) { if (e.deck) { e.group.remove(e.deck.glass, e.deck.inside); e.deck = null; } }
}
