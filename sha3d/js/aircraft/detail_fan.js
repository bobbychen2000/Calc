// The fan of the 777-300ER from close by in this app: program 'fan' (registered by js/live/touchdown_fx.js on the high and ultra tiers), drawn instead of the fans of rig.js rotorMesh on an
// aircraft that shows its close-up detail. Form: fan_ge90.js, look: fan_ge90_glsl.js; docs/phase4/moving_parts.md "The fan".
import '../shaders/objects.js'; import { N_GROUP } from './rig.js'; import { CASE, PART, hubMesh, caseMesh, lipMesh, shellMesh, fanForm } from './fan_ge90.js'; import { FAN_GLSL, glf } from './fan_ge90_glsl.js'; import { ENG_77W as ENG, cowlR } from './stretch.js';
/** the engine in the model of the 777-300ER (js/aircraft/stretch.js ENG_77W, which has moved the model's nacelle to its true size and place): x station of the inlet plane on the axis, k model units per metre, lean: m forward
 *  per m up at the lip, gone where the fan case begins; out: the outside of the lip, [s, r] in metres, as far as the edge of the paint; it lies 2 mm over the lip of detail_engine.js, which the lower tiers see */
export const ENGINE = { x: ENG.x, k: ENG.k, lean: ENG.lean, out: [0.004, 0.016, 0.036, 0.064, 0.10, 0.145, 0.20, 0.265, 0.335, ENG.lip].map(s => [s, cowlR(s)]) }; const fade = (s) => { const u = Math.min(1, Math.max(0, (s - 0.1) / 0.78)); return 1 - u * u * (3 - 2 * u); };
export const FAN_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;   // aCol: axis of the engine at its inlet plane (model), model units per metre; aExtra: group, part
uniform mat4 uModel; uniform mat4 uPrevModel; uniform vec4 uGroup[${N_GROUP * 3}]; uniform vec4 uSpin[${N_GROUP}];
out vec3 vWP; out vec3 vE; out vec3 vN; out float vS; flat out vec4 vK; flat out mat3 vM; flat out vec3 vSky[5];   // vE: place in the engine frame, m; vM: its axes (aft, up, starboard) in the world
void main(){
  int g = int(aExtra.x + 0.5); vec4 S = uSpin[g], h = vec4(aPos, 1.0); vec3 p = vec3(dot(uGroup[g * 3], h), dot(uGroup[g * 3 + 1], h), dot(uGroup[g * 3 + 2], h)); if (S.z < 0.5) p = vec3(0.0);
  vec4 wp = uModel * vec4(p, 1.0), pwp = uPrevModel * vec4(p, 1.0); vWP = wp.xyz; vec3 q = (aPos - aCol.xyz) / aCol.w; vE = vec3(-q.x, q.yz); vN = vec3(-aNrm.x, aNrm.yz); vS = aUV.x; vM = mat3(-normalize(uModel[0].xyz), normalize(uModel[1].xyz), normalize(uModel[2].xyz)); vK = vec4(aExtra.y, S.x, S.w > 0.5 ? -S.y : S.y, length(uModel[0].xyz) * aCol.w);
  vec3 D[5] = vec3[5](vec3(-1.0, 0.0, 0.0), vec3(-0.643, 0.766, 0.0), vec3(-0.643, -0.766, 0.0), vec3(-0.643, 0.0, 0.766), vec3(-0.643, 0.0, -0.766)); for (int i = 0; i < 5; i++) vSky[i] = skyEnv(vM * D[i], 5.0);
  emitClip(wp.xyz, pwp.xyz);
}`;
export const FAN_FS = `
#include <common>
#include <shadow>
#include <fout>
#include <sha_obj_flood>
uniform float uGroundY; uniform sampler2D uFanForm;
in vec3 vWP; in vec3 vE; in vec3 vN; in float vS; flat in vec4 vK; flat in mat3 vM; flat in vec3 vSky[5];
vec3 fgSky(vec3 d, float lod) { return skyEnv(vM * d, lod); }
${FAN_GLSL}
void main(){
  vec3 wp = vWP, Vw = wp - uCamPos; float dist = length(Vw); Vw /= dist; vec3 d = Vw * vM, n = normalize(vN), p = vE; int part = int(vK.x + 0.5); float px = length(vec2(length(dFdx(p) - d * dot(dFdx(p), d)), length(dFdy(p) - d * dot(dFdy(p), d)))) * 0.62;
  // the sun: what the lip leaves of it is worked out in the chunk; whether anything else is in the way (wing, body, clouds) is asked at the place where the ray leaves the inlet
  FgLight L; L.lean = ${glf(-ENGINE.lean)}; L.sun = uSunDir * vM; L.sunCol = vec3(0.0); for (int i = 0; i < 5; i++) L.front[i] = vSky[i]; if (L.sun.x < -0.03) { float t = (p.x + 0.35) / -L.sun.x; vec3 q = wp + uSunDir * t * vK.w; L.sunCol = uSunColor * getShadow(q, -vM[0], dist) * cloudShadow(q); }
  if (part == ${PART.lip}) L.sunCol = uSunColor * getShadow(wp, vM * n, dist) * cloudShadow(wp);
  vec3 col; if (part == ${PART.lip}) col = fgLip(p, n, d, vS, px, L); else if (part == ${PART.shell}) col = fgBlades(p, d, vK.y, vK.z < 0.0 ? FG_P : vK.z, px, L); else if (part <= ${PART.platform}) col = fgSpinner(p, n, d, vK.y, abs(vK.z), px, 1.0, L); else col = fgCase(p, n, d, float(part - ${PART.liner}), vS, px, L);
  if (part > ${PART.platform} && part < ${PART.shell} || part <= ${PART.platform}) col += shaObjFlood(wp, vM * n, part <= ${PART.platform} ? vec3(0.03) : vec3(0.3), wp.y - uGroundY) * 0.35; else col += shaObjFlood(wp, -vM[0], vec3(0.045), wp.y - uGroundY) * 0.5;
  writeOut(applyFog(col, wp), wp, 1.0);
}`;
/** the fans of a rig (rig.js buildRig) with spinners and the inside of the inlets, one mesh for the program above, and the table of the blades: { ...arrays, form } */
export function fineFan(rig) {
  const V = { pos: [], nrm: [], uv: [], col: [], extra: [], idx: [] }, { x, k, lean } = ENGINE; rig.fans.forEach((F, e) => { if (3 + e >= N_GROUP) return; for (const M of [hubMesh({ platform: false }), caseMesh(), lipMesh({ out: ENGINE.out, lift: 0.002 }), shellMesh()]) { const b = V.pos.length / 3, n = M.pos.length / 3; for (let i = 0; i < n; i++) { const y = M.pos[i * 3 + 1] * k; V.pos.push(x + M.pos[i * 3] * k + (M.part[i] === PART.liner || M.part[i] === PART.lip ? lean * fade(M.uv[i * 2]) * y : 0), F.c[1] + y, F.c[2] + M.pos[i * 3 + 2] * k); V.nrm.push(M.nrm[i * 3], M.nrm[i * 3 + 1], M.nrm[i * 3 + 2]); V.uv.push(M.uv[i * 2], M.uv[i * 2 + 1]); V.col.push(x, F.c[1], F.c[2], k); V.extra.push(3 + e, M.part[i], 0, 0); } for (const i of M.idx) V.idx.push(i + b); } });
  return { ...Object.fromEntries(['pos', 'nrm', 'uv', 'col', 'extra'].map(q => [q, new Float32Array(V[q])])), idx: new Uint32Array(V.idx), form: fanForm() };
}
