// Clear flight-deck glass and what stands behind it, drawn near the camera only (models with `deck`: js/aircraft/flightdeck.js, js/aircraft/flightdeck_inside.js).
//
// Far away (DECK_FAR and beyond), on the low tier and in the old renderer the panes are the opaque dark glass that is part of the aircraft's own mesh (material tex -2);
// near, that part is left out and two more meshes take its place:
//   inside   opaque; colour, roughness, metal, own light and the share of the sky that reaches each corner through the panes come with the corners. Takes and
//            throws sun shadows like the rest of the aircraft: the sun falls through the openings onto the crew and the seats.
//   glass    a thin dark-tinted sheet: sky, clouds and sun glint by Fresnel (two surfaces), the rest lets the inside through. Drawn after all opaque
//            things and after the sky, back faces (the far side's panes seen through the near ones) before front faces, no depth written: clouds, smoke and rain
//            in front of it come later. Between DECK_NEAR and DECK_FAR it darkens to the look of the far panes, so the change is not seen.
// Costs one draw for the inside, two for the glass, one more for each shadow cascade, at most 15,000 triangles, for aircraft inside DECK_FAR only.
import { THREE, TSL } from './lib.js';
import { DECK_MATS } from '../aircraft/flightdeck_inside.js';
import { facingNormalView, lampK } from './tsl/common.js';
const { uniform, attribute, vec3, vec4, float, dot, clamp, mix, pow } = TSL;

export const DECK_NEAR = 110, DECK_FAR = 150;                 // metres at the default lens (inf: a pane is some 8 pixels high at 150 m on a 1080-line picture)
export const TINT = 0.30;                                     // share of the light from inside that the pane keeps (inf, tuned on photographs)
export const DOME = 0.05;                                     // light in the cockpit at night, lamp units (inf: a dimmed dome light, about 1.5 lux)

const ou = (key, init) => uniform(init).onObjectUpdate(({ object }) => { const U = object.userData.acU; return U && U[key] !== undefined ? U[key] : init; });

function glassMaterial() {
  const m = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, clearcoat: 1 }); m.forceSinglePass = false;   // back faces, then front faces
  const dark = ou('deckDark', 0), n = facingNormalView(), nv = clamp(dot(n, TSL.positionViewDirection), 0.0, 1.0), f = pow(float(1.0).sub(nv), 5.0).mul(0.96).add(0.04), F = float(1.0).sub(float(1.0).sub(f).mul(float(1.0).sub(f)));
  const keep = mix(float(TINT), float(1.0), dark);
  m.colorNode = vec4(vec3(0.012, 0.013, 0.015).mul(keep), 1.0); m.opacityNode = F.add(float(1.0).sub(F).mul(keep));
  m.roughnessNode = float(0.06); m.metalnessNode = float(0.0); m.clearcoatNode = float(1.0); m.clearcoatRoughnessNode = float(0.02); m.normalNode = n; m.clearcoatNormalNode = n;
  // the light computed for the sheet is light per area, the blender multiplies by the coverage again: divide first (before the haze is added), or the reflection
  // of a clear pane would lose two thirds of its strength
  m.setupOutput = function (builder, o) { const c = o.toVar(); return THREE.NodeMaterial.prototype.setupOutput.call(this, builder, vec4(c.rgb.div(c.a.max(0.02)), c.a)); };
  return m;
}
function insideMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide }), a = attribute('deckA', 'vec4'), b = attribute('deckB', 'vec2'), cabin = ou('fusB', new THREE.Vector4()).w;
  m.colorNode = vec4(a.xyz, 1.0); m.roughnessNode = a.w; m.metalnessNode = b.x; m.aoNode = b.y; m.normalNode = facingNormalView();
  m.emissiveNode = mix(attribute('deckDay', 'vec3'), attribute('deckNight', 'vec3').add(a.xyz.mul(vec3(1.0, 0.86, 0.66)).mul(DOME)), cabin).mul(lampK);
  return m;
}
const insideGeometry = (D) => {
  const n = D.mat.length, A = new Float32Array(n * 4), B = new Float32Array(n * 2), E = new Float32Array(n * 3), N = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const q = DECK_MATS[D.mat[i]]; A.set(q.rgb, i * 4); A[i * 4 + 3] = q.rough; B[i * 2] = q.metal; B[i * 2 + 1] = D.amb[i]; E.set(q.day, i * 3); N.set(q.night, i * 3); }
  return shape(D, { deckA: [A, 4], deckB: [B, 2], deckDay: [E, 3], deckNight: [N, 3] });
};
const shape = (D, more = {}) => { const g = new THREE.BufferGeometry(); for (const [k, [a, s]] of Object.entries({ position: [D.pos, 3], normal: [D.nrm, 3], ...more })) g.setAttribute(k, new THREE.BufferAttribute(a, s)); g.setIndex(new THREE.BufferAttribute(D.idx, 1)); g.computeBoundingSphere(); return g; };

/** one per scene: the two materials, the meshes per model, the switch per aircraft */
export class FlightDecks {
  constructor(group, { on = true } = {}) { this.group = group; this.on = on; this.shapes = new WeakMap(); this.mats = null; }
  /** stands for the dark panes of the aircraft's own mesh while the clear ones are drawn */
  static hidden = Object.assign(new THREE.MeshBasicNodeMaterial(), { visible: false });
  meshesOf(model) {
    let s = this.shapes.get(model); if (s) return s;
    if (!this.mats) {
      this.mats = { glass: glassMaterial(), inside: insideMaterial() };
      // one triangle without area in each material, always drawn: the programs are there before the first aircraft comes near (no missing pane on the first picture)
      const keep = (g, m, order, cast) => { const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = order; q.castShadow = cast; q.receiveShadow = true; this.group.add(q); };
      const D = { pos: new Float32Array(9), nrm: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), idx: new Uint32Array([0, 1, 2]), mat: new Uint8Array(3), amb: new Float32Array(3) }; keep(shape(D), this.mats.glass, 2, false); keep(insideGeometry(D), this.mats.inside, 0, true);
    }
    s = { glass: shape(model.deck.glass), inside: insideGeometry(model.deck.inside) }; this.shapes.set(model, s); return s;
  }
  // e: the aircraft's entry in js/three/aircraft.js, d: distance to the camera in metres. Returns true when the clear glass is drawn (the dark panes stay away)
  update(e, ac, model, d, shadow) {
    const near = this.on && !!model && !!model.deck && d < DECK_FAR; if (!model || !model.deck || !this.on) { this.hide(e); return false; }
    const S = this.meshesOf(model); if (!near) { this.hide(e); return false; }
    if (!e.deck || e.deck.model !== model) {
      this.drop(e); const mesh = (g, m, order) => { const q = new THREE.Mesh(g, m); q.matrixAutoUpdate = false; q.userData.acU = e.U; q.renderOrder = order; q.receiveShadow = true; e.group.add(q); return q; };
      e.deck = { model, glass: mesh(S.glass, this.mats.glass, 2), inside: mesh(S.inside, this.mats.inside, 0) };
    }
    const t = Math.min(1, Math.max(0, (d - DECK_NEAR) / (DECK_FAR - DECK_NEAR))); e.U.deckDark = t * t * (3 - 2 * t);
    const P = ac.placement(); for (const q of [e.deck.glass, e.deck.inside]) { q.matrix.fromArray(P); q.matrixWorldNeedsUpdate = true; q.visible = true; } e.deck.inside.castShadow = shadow; e.deck.glass.castShadow = false;
    return true;
  }
  hide(e) { if (e.deck) e.deck.glass.visible = e.deck.inside.visible = false; }
  drop(e) { if (e.deck) { e.group.remove(e.deck.glass, e.deck.inside); e.deck = null; } }
}
