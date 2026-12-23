// forked from Hongqiao@f2bb14d0 sha3d/js/env/lighting/lamp_glare.js
// How a landing or taxi lamp looks in the picture: a small bright core and the light that the lens (or the eye) scatters round it, which falls off with
// the square of the angle from the lamp. Until 23 Dec 2026 it was a flat white disc of 19 pixels radius at every distance. Pure numbers, no graphics and no
// memory of the picture before: the same instant gives the same picture. Drawn by js/three/lights.js LampGlare; which lamps burn, where to and with how many
// candelas: js/env/aircraft_lights.js.
//   core: the illuminance E = I T / d2 of the lamp over the area it covers in the picture, its lens or at least CORE_PX (a lamp smaller than a pixel keeps its
//         energy, and the soft spot is wide enough not to flicker when it moves across the pixels), times the exposure. By day and at sunset that is all, as
//         a camera sees it; at night the eye's law for point lights takes over between 0.5 and -5.5 deg of sun.
//   glare: K E / angle2, the law of the glare round the sun; haze adds to it. It ends softly where it can no longer be seen.
// All values are inferred [inf]. Changed against the original: one unit of radiance is 6,665 cd/m2 day and night here, one lamp is one record, white lamps only.
const UNIT = 6665;                                   // cd/m2 of one unit of scene radiance (js/three/renderer3.js LUX_PER_UNIT)
const EYE = [0.5, -5.5], GAIN = [1.0, 6.0], POW = [0.95, 0.4], GROW = 2.3;   // [day, night]
const CORE_PX = 0.99, REF_H = 860;                   // smallest radius of the core (1 / e) in pixels up to REF_H lines, wider in a larger picture
const CAP = [40, 11];                                // soft ceiling of the core in display units [day, night]
const K = [1.5e-3, 6e-4], HAZE = 5;                  // glare: part of the light per (angle in rad)2 [day, night] (a clean lens 6e-4, the eye 3e-3); how much more of it in thick haze
const SEE = 0.006;                                   // glare below this much of the display's white is not drawn
const RMAX = 0.13, RMAX_LOW = 0.05, WHITE = [0.03, 0.012];   // largest radius of the glare, and of the part of it that is all white [day, night], against the height of the picture

const mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 0: the lamps look as a camera sees them, 1: the eye's response at night; el = sun's elevation (deg) */
export const eyeAt = (el) => ss(EYE[0], EYE[1], el);

/** One lamp in the picture. lamp = { E: lx at the camera, d: distance (m), T: what the air lets through, lens: radius of its lens (m), eye: eyeAt }, pic = { ex: exposure
 *  (display units per unit of radiance), H: lines of the picture, px: angle of one pixel, low: phone }.
 *  -> null (not to be seen) or { s: half size of the square (px), w: brightness of the core (display units), Rc: its radius (px), m: shape of its edge (1 soft spot .. 12
 *  disc), g: glare (display units x px2) } */
export function lampLook({ E, d, T, lens, eye }, { ex, H, px, low }) {
  const s0 = CORE_PX * Math.max(1, H / REF_H), a = lens / (d * px); let Rc = Math.hypot(s0, a); const m = Math.min(12, Math.max(1, a / (1.3 * s0)));
  const x = E / (Math.PI * Rc * Rc * px * px) / UNIT * ex, u = Math.exp(Math.log(GAIN[1]) * eye) * Math.pow(x, mix(POW[0], POW[1], eye)); if (!(u >= 0.012)) return null;
  const top = mix(CAP[0], CAP[1], eye), w = top * (1 - Math.exp(-u / top));
  Rc *= mix(Math.pow(Math.log1p(u) / Math.log1p(w), 0.5 / m), Math.min(Math.pow(Math.max(1, u / w), 0.45), GROW), eye);   // (what the ceiling takes off the top still widens the spot)
  const g0 = mix(K[0], K[1], eye) * (1 + HAZE * (1 - T)) * E / UNIT * ex / (px * px), g = g0 / (1 + g0 / (mix(WHITE[0], WHITE[1], eye) * H) ** 2), Rg = Math.min(Math.sqrt(g / SEE), (low ? RMAX_LOW : RMAX) * H);
  const Rq = Rc * Math.pow(Math.max(1, Math.log(Math.max(w, 0.02) / 0.004)), 0.5 / m) * 1.12 + 0.7; return { s: Math.max(Rq, Rg), w, Rc, m, g };
}

/** Part of the axis intensity that a landing or taxi lamp sends `off` deg beside its axis: a smooth bell (0.76 at the half angle `half`, 0.12 at twice, 0.015 at three times it)
 *  and a trace of stray light from lens and reflector over the whole front, so that seen from the side the lamp is no more than a pale lens. */
export function beamPart(off, half) { const u = off / (1.5 * half), q = 1 + u * u * u * u; return 1 / (q * Math.sqrt(q)) + (off < 90 ? 3e-4 * Math.cos(off * Math.PI / 180) : 0); }
