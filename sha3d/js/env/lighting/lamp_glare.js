// SHA Live 3D (new): how a lamp of an aircraft looks in the picture: a small bright core and the light that the lens (or the eye) scatters round it, which
// falls off with the square of the distance from the lamp. Used by js/env/aircraft_lights.js; drawn by js/shaders/sprites.js. Pure numbers, no graphics:
// the picture's exposure, height and tier are read from window.SHA when it is there.
//   core: the illuminance E = I T / d2 of the lamp over the area it covers in the picture, its lens or at least CORE_PX (a lamp smaller than a pixel keeps its
//         energy, and the soft spot is wide enough not to flicker when it moves across the pixels), times the exposure. By day and at sunset that is all, as a camera
//         sees it; at night the eye's law for point lights takes over between 0.5 and -5.5 deg of sun, with the numbers of the airfield lamps (RESP and CAP in js/live/airfield_lights.js).
//   glare: K E / angle2, the law of the glare round the sun in js/film/post.js, in a film more or less of it by the shot's lens.flare as there; haze adds to it. It
//         ends softly where it can no longer be seen. It arises in the lens, so nothing in the scene cuts it: it is there as long as the lamp itself is seen
//         (js/shaders/sprites.js lampSeen).
// All values are inferred [inf] unless a source is named. Photographs they were compared with, for looking only (https://www.flickr.com/photos/<owner>/<id>): a 777 head
// on with its lamps lit, 67846102@N03/16667892116; a 787 at dusk with its red beacon, 136257077@N03/33346047358; a 737 from below in full sunlight, 73672066@N00/3248512041.
const UNIT = 6665, UNIT_NIGHT = 29;                  // cd/m2 of one unit of scene radiance: by day (js/live/airfield_lights.js) and in the brighter units the app's night is drawn in (20 lx = 1: photometry.js lampUnits)
const EYE = [0.5, -5.5], GAIN = [1.0, 6.0], POW = [0.95, 0.4], GROW = 2.3;   // [day, night], as RESP of the airfield lamps
const CORE_PX = 0.99, REF_H = 860;                   // smallest radius of the core (1 / e) in pixels up to REF_H lines, wider in a larger picture
const CAP = { white: [40, 11], red: [3.4, 2.5], green: [5.5, 5.5], film: { white: 60, red: 10, green: 8 } };   // soft ceiling of the core in display units [day, night]: coloured lamps stay coloured (the film's tone curve lets them be brighter)
const K = [1.5e-3, 6e-4], HAZE = 5;                  // glare: part of the light per (angle in rad)2 [day, night] (a clean lens 6e-4, the eye 3e-3); how much more of it in thick haze
const SEE = 0.006;                                   // glare below this much of the display's white is not drawn
const RMAX = 0.13, RMAX_LITE = 0.05, WHITE = [0.03, 0.012];   // largest radius of the glare, and of the part of it that is all white [day, night], against the height of the picture: the aircraft stays to be seen behind its lamps
const ONE_PX = 8;                                    // a glare up to this radius is drawn together with the core
export const LAMP_GLARE = { UNIT, UNIT_NIGHT, EYE, GAIN, POW, GROW, CORE_PX, REF_H, CAP, K, HAZE, SEE, RMAX, RMAX_LITE, WHITE, src: 'inf' };

const mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 0: the lamps look as a camera sees them, 1: the eye's response at night; el = sun's elevation (deg) */
export const eyeAt = (el) => ss(EYE[0], EYE[1], el);

/** the picture the lamps are drawn into; also hands the distances of the last picture to the shader, which looks up there whether a lamp is hidden */
export function pictureNow() {
  const A = globalThis.SHA, R = A && A.R, t = R && R.resAux && R.resAux.tex && R.resAux.tex[0]; if (R && t) { const C = R.extraCommon || (R.extraCommon = {}); C.uLampAux = t; C.uLampAuxOn = 1; }
  const F = R && R.film && R.film.frame, Q = A && A.quality; return { film: F ? F.n || 1 : 0, flare: F ? 0.6 + 1.6 * (F.flare || 0) : 1, expo: (A && A.post && A.post.exposure) || 0.45, H: (R && R.H) || 720, lite: !!(Q && (Q.lite || Q.name === 'low')), front: !!t };
}

/** The records of one lamp for js/scene.js put(): p place, c linear colour, cd intensity towards the camera, kind {lens: radius of its lens (m), cap: 'white' (default)
 *  | 'red' | 'green', flash: as short as one picture, glow: more glare than its candelas give (default 1)}, d distance (m), T what the air lets through, px angle of
 *  one pixel, eye (eyeAt), pic (pictureNow).
 *  Record: s = half size of the square (px), i = core (scene radiance), dir = [core radius (px), shape of its edge (1 soft spot .. 12 disc; 0 in a glare: a little streaky), glare (radiance x px2)],
 *  k = -1: hidden by whatever stands in front of the lamp, k = -2: lies over the whole picture while the lamp is seen. */
export function lampLook(p, c, cd, { lens, cap = 'white', flash = false, glow = 1 }, d, T, px, eye, pic) {
  const E = cd * T / (d * d), ex = pic.expo, s0 = CORE_PX * Math.max(1, pic.H / REF_H), a = lens / (d * px), out = [];
  let Rc = Math.hypot(s0, a); const m = Math.min(12, Math.max(1, a / (1.3 * s0)));
  const x = E / (Math.PI * Rc * Rc * px * px) / UNIT * ex, u = Math.exp(Math.log(GAIN[1]) * eye) * Math.pow(x, mix(POW[0], POW[1], eye)); if (!(u >= 0.012)) return out;
  const top = mix(pic.film ? CAP.film[cap] * (flash ? pic.film : 1) : CAP[cap][0], CAP[cap][1], eye), w = top * (1 - Math.exp(-u / top));   // (a flash is there in one sub-frame of the film's frame only)
  Rc *= mix(Math.pow(Math.log1p(u) / Math.log1p(w), 0.5 / m), Math.min(Math.pow(Math.max(1, u / w), 0.45), GROW), eye);   // (what the ceiling takes off the top still widens the spot)
  const U = UNIT * Math.pow(UNIT_NIGHT / UNIT, eye), g0 = mix(K[0], K[1], eye) * (pic.flare || 1) * mix(glow, Math.sqrt(glow), eye) * (1 + HAZE * (1 - T)) * E / U * ex / (px * px), g = g0 / (1 + g0 / (mix(WHITE[0], WHITE[1], eye) * pic.H) ** 2), Rg = Math.min(Math.sqrt(g / SEE), (pic.lite ? RMAX_LITE : RMAX) * pic.H);
  const Rq = Rc * Math.pow(Math.max(1, Math.log(Math.max(w, 0.02) / 0.004)), 0.5 / m) * 1.12 + 0.7, one = Rg <= ONE_PX * Math.max(1, pic.H / 720) || !pic.front;
  out.push({ p, c, i: w / ex, s: one ? Math.max(Rq, Math.min(Rg, pic.front ? 1e9 : 3 * Rq)) : Rq, dir: [Rc, m, one ? g / ex : 0], k: -1, phys: true });
  if (!one) out.push({ p, c, i: 0, s: Rg, dir: [Rc, pic.lite ? 1 : 0, g / ex], k: -2, phys: true, glare: true });
  return out;
}

/** Part of the axis intensity that a landing or taxi lamp sends `off` deg beside its axis: a smooth bell (0.76 at the half angle `half`, 0.12 at twice, 0.015 at three times it)
 *  and a trace of stray light from lens and reflector over the whole front, so that seen from the side the lamp is no more than a pale lens. */
export function beamPart(off, half) { const u = off / (1.5 * half), q = 1 + u * u * u * u; return 1 / (q * Math.sqrt(q)) + (off < 90 ? 3e-4 * Math.cos(off * Math.PI / 180) : 0); }
