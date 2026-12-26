// How a lamp of an aircraft looks in the picture: a small bright core and the light that the lens (or the eye) scatters round it, which falls with the square of the distance from the lamp.
// Ported from the Hongqiao project (sha3d/js/env/lighting/lamp_glare.js; its film and small-tier parts left out). Used by js/env/aircraft_lights.js for landing and taxi lights, strobes and
// beacons (R-008, R-009, R-058, V-013: they were white discs, half a metre and more across); drawn by js/shaders/sprites.js. Pure numbers, no graphics.
//   core: the light E = I T / d2 (lx) that arrives, over the area the lamp covers in the picture, its lens or at least CORE_PX (a lamp smaller than a pixel keeps its energy, and the soft spot is
//         wide enough not to flicker when it moves across the pixels), times the exposure. By day that is all, as a camera sees it: a landing light far away by day is a faint point. At night the
//         eye's law for point lights takes over between 0.5 and -5.5 degrees of sun.
//   glare: K E / angle2; haze adds to it. It ends softly where it can no longer be seen. It arises in the lens, so nothing in the scene cuts it: it is there as long as the lamp itself is seen
//         (js/shaders/sprites.js).
// All values are inferred [inf], by eye.
const UNIT = 6665, UNIT_NIGHT = 29;                  // cd/m2 of one unit of scene radiance: by day, and in the brighter units the night is drawn in (20 lx = 1: photometry.js lampUnits)
const EYE = [0.5, -5.5], GAIN = [1.0, 6.0], POW = [0.95, 0.4], GROW = 2.3;   // [day, night]
const CORE_PX = 0.99, REF_H = 860;                   // smallest radius of the core (1 / e) in pixels up to REF_H lines, wider in a larger picture
const CAP = { white: [40, 11], red: [3.4, 2.5] };    // soft ceiling of the core in display units [day, night]: red lamps stay red
const K = [1.5e-3, 6e-4], HAZE = 5;                  // glare: part of the light per (angle in rad)2 [day, night]; how much more of it in thick haze
const SEE = 0.006;                                   // glare below this much of the display's white is not drawn
const RMAX = 0.13, WHITE = [0.03, 0.012];            // largest radius of the glare, and of the part of it that is all white [day, night], against the height of the picture: the aircraft stays to be seen behind its lamps
const ONE_PX = 8;                                    // a glare up to this radius is drawn together with the core
export const LAMP_GLARE = { UNIT, UNIT_NIGHT, EYE, GAIN, POW, GROW, CORE_PX, REF_H, CAP, K, HAZE, SEE, RMAX, WHITE, src: 'inf' };
/** The picture the lamps are drawn into: its exposure (js/env/render_env.js) and its height in pixels (js/renderer.js). */
export const PICTURE = { exposure: 0.45, H: 720 };

const mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 0: the lamps look as a camera sees them, 1: the eye's response at night; el = height of the sun (deg) */
export const eyeAt = (el) => ss(EYE[0], EYE[1], el);

/** The records of one lamp for js/scene.js put(): p place, c linear colour, cd intensity towards the camera, look {lens: radius of its lens (m), cap: 'white' (default) | 'red', glow: more glare than its
 *  candelas give (default 1)}, d distance (m), T what the air lets through, px angle of one pixel, eye (eyeAt).
 *  Record: s = half size of the square (px), i = core (scene radiance), dir = [core radius (px), shape of its edge (1 soft spot .. 12 disc; 0 in a glare: a little streaky), glare (radiance x px2)], k = -1 */
export function lampLook(p, c, cd, { lens, cap = 'white', glow = 1 }, d, T, px, eye) {
  const { exposure: ex, H } = PICTURE, E = cd * T / (d * d), s0 = CORE_PX * Math.max(1, H / REF_H), a = lens / (d * px), out = [];
  let Rc = Math.hypot(s0, a); const m = Math.min(12, Math.max(1, a / (1.3 * s0)));
  const x = E / (Math.PI * Rc * Rc * px * px) / UNIT * ex, u = Math.exp(Math.log(GAIN[1]) * eye) * Math.pow(x, mix(POW[0], POW[1], eye)); if (!(u >= 0.012)) return out;
  const top = mix(CAP[cap][0], CAP[cap][1], eye), w = top * (1 - Math.exp(-u / top));
  Rc *= mix(Math.pow(Math.log1p(u) / Math.log1p(w), 0.5 / m), Math.min(Math.pow(Math.max(1, u / w), 0.45), GROW), eye);   // (what the ceiling takes off the top still widens the spot)
  const U = UNIT * Math.pow(UNIT_NIGHT / UNIT, eye), g0 = mix(K[0], K[1], eye) * mix(glow, Math.sqrt(glow), eye) * (1 + HAZE * (1 - T)) * E / U * ex / (px * px), g = g0 / (1 + g0 / (mix(WHITE[0], WHITE[1], eye) * H) ** 2), Rg = Math.min(Math.sqrt(g / SEE), RMAX * H);
  const Rq = Rc * Math.pow(Math.max(1, Math.log(Math.max(w, 0.02) / 0.004)), 0.5 / m) * 1.12 + 0.7, one = Rg <= ONE_PX * Math.max(1, H / 720);
  out.push({ p, c, i: w / ex, s: one ? Math.max(Rq, Rg) : Rq, dir: [Rc, m, one ? g / ex : 0], k: -1, phys: true });
  if (!one) out.push({ p, c, i: 0, s: Rg, dir: [Rc, 0, g / ex], k: -1, phys: true, glare: true });
  return out;
}
