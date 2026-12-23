// Grease, dust, wear and small labels on the landing gear of the 777 from close by: one GLSL chunk for the airliner shader (js/shaders/aircraft_real.js, only in the version with the close-range skin, so the low tiers
// never see it) and one for the wheels (js/aircraft/detail_rotor.js). A function of the place on the part, so it moves with it and is the same in every picture.
// What is where is taken from photographs (looked at and measured only; docs/phase4/moving_parts.md "Dirt on the gear"): black grease round every joint and under the gland of the leg, streaks running down from it, a brown film
// that gets thicker towards the wheels, hubs dark with brake dust but for a scuffed pale ring at the rim and the cap of the axle. Amounts [inf].
/** joints of the legs in the model, gear down: [x, y, |z|, reach of the grease] (js/aircraft/detail_gear.js) */
const X = -36.996, Z = 5.617, NX = -6.059, NA = -6.275;
export const JOINTS = {
  main: [[X, -3.50, Z, 0.40], [X - 0.83, -3.98, Z, 0.20], [X - 0.24, -3.40, Z, 0.24], [X - 0.24, -4.54, Z, 0.24], [X, -4.92, Z, 0.42], [X + 1.49, -4.92, Z, 0.40], [X - 1.49, -4.92, Z, 0.40], [X + 0.24, -3.29, Z - 0.26, 0.24], [X - 0.24, -3.29, Z - 0.26, 0.24], [X + 0.93, -4.71, Z, 0.17]],
  nose: [[NX, -3.80, 0, 0.26], [NX - 0.56, -4.24, 0, 0.15], [NX - 0.2, -3.82, 0, 0.16], [NX - 0.16, -4.65, 0, 0.17], [NA, -4.87, 0, 0.30], [NX + 0.16, -3.32, 0, 0.17]] };
const V4 = (L) => L.map(j => `vec4(${j.map(v => v.toFixed(3)).join(', ')})`).join(', ');
export const GEAR_DIRT = `
const vec4 GD_MAIN[${JOINTS.main.length}] = vec4[${JOINTS.main.length}](${V4(JOINTS.main)}), GD_NOSE[${JOINTS.nose.length}] = vec4[${JOINTS.nose.length}](${V4(JOINTS.nose)});
// a label: a pale plate with a border and lines of small print; uv 0 .. 1 on the plate, s: which one
vec3 gdLabel(vec2 u, float s, float px){
  float row = floor(u.y * 5.0), v = fract(u.y * 5.0), w = hash12(vec2(row, s)), on = step(0.28, v) * step(v, 0.74) * step(0.09, u.x) * step(u.x, 0.55 + 0.37 * w) * step(0.10, u.y) * step(u.y, 0.92), c = step(0.34, hash12(vec2(floor(u.x * 34.0), row + 7.0 * s)));
  vec3 base = s < 1.5 ? vec3(0.62, 0.62, 0.60) : s < 2.5 ? vec3(0.62, 0.44, 0.05) : vec3(0.42, 0.03, 0.02), ink = s < 2.5 ? vec3(0.03) : vec3(0.65); return mix(base, ink, on * mix(0.55, c * 0.9, clamp(1.5 - 500.0 * px, 0.0, 1.0)));
}
// p: place in the model with the gear down, n: its normal there, uv: texture coordinates (2 .. 3 on a label), px: size of a pixel (m)
void gearDirt(vec3 p, vec3 n, vec2 uv, int kind, float px, inout vec3 col, inout float rough, inout float metal){
  if (kind == 4 || kind == 1) return; vec3 q = vec3(p.x, p.y, abs(p.z)); bool nose = p.x > -20.0, door = !nose && q.z > ${(Z + 0.44).toFixed(3)} && p.y > -3.9; float side = p.z < 0.0 ? 17.0 : 0.0, label = 0.0;
  if (uv.x > 1.5) { label = 1.0; col = gdLabel(vec2(fract(uv.x), fract(uv.y)), floor(uv.x) - 1.0, px); }
  float fine = 1.0 - smoothstep(0.004, 0.02, px), f1 = vnoise(vec2(p.x * 7.0 + p.z * 5.0 + side, p.y * 6.0)), f2 = mix(0.5, vnoise(vec2(p.x * 31.0 - p.z * 27.0 + side, p.y * 29.0 + p.z * 9.0)), fine), low = smoothstep(-2.3, -4.6, p.y);
  if (door) {   // the panel on the leg: thrown up by the tyres, more at its foot, streaks in the wind
    float s = vnoise(vec2(p.y * 9.0 + side, p.x * 1.3)) * 0.6 + f1 * 0.4; col *= mix(vec3(1.0), vec3(0.58, 0.53, 0.46), clamp((0.18 + 0.6 * smoothstep(-2.6, -3.8, p.y)) * smoothstep(0.25, 0.85, s), 0.0, 0.6)); return;
  }
  // grease: black and wet round the joints, ragged at its edge
  float g = 0.0; for (int i = 0; i < ${JOINTS.main.length}; i++) { if (nose && i >= ${JOINTS.nose.length}) break; vec4 J = nose ? GD_NOSE[i] : GD_MAIN[i]; vec3 d = q - J.xyz; if (nose) d.z = 0.6 * q.z; else d.z *= i == 4 || i == 5 || i == 6 ? 0.7 : 1.0; float r = length(d) / J.w; g = max(g, 1.0 - smoothstep(0.35, 1.0, r + (f2 - 0.5) * 0.5 + (f1 - 0.5) * 0.7)); }
  // ... and what runs down from the gland and the collars above it
  float a = nose ? atan(p.z, p.x - (${NX.toFixed(3)})) : atan(q.z - ${Z.toFixed(3)}, p.x - (${X.toFixed(3)})), upright = 1.0 - smoothstep(0.35, 0.75, abs(n.y)), run = smoothstep(0.52, 0.86, vnoise(vec2(a * 9.0 + side, p.y * 0.9)) * 0.65 + vnoise(vec2(a * 23.0, p.y * 2.1 + side)) * 0.35 * fine + 0.12) * upright;
  float film = clamp((0.16 + 0.50 * low) * (0.45 + 0.75 * f1) + 0.18 * (f2 - 0.5) + 0.42 * run * (0.35 + 0.65 * low), 0.0, 0.85);
  if (kind == 2) { film *= 0.30; g *= 0.55; }   // (the chromed piston is wiped at every stroke)
  if (label > 0.5) { film *= 0.5; g *= 0.25; }
  col *= mix(vec3(1.0), vec3(0.36, 0.31, 0.255), film); rough = mix(rough, 0.68, film * 0.7); metal *= 1.0 - 0.6 * film;
  g = clamp(g * 0.92, 0.0, 1.0); col = mix(col, vec3(0.024, 0.021, 0.017), g); rough = mix(rough, 0.34 + 0.25 * f2, g); metal *= 1.0 - g;
}
`;
/** the hub and the side of a tyre. r, th: polar coordinates on the wheel / its radius, th turns with it; sm: angle it turns during the exposure; main_, nose_: whose wheel */
export const WHEEL_DIRT = `
vec3 wheelDirt(float r, float th, float sm, float aa, bool main_, bool nose_, vec3 alb, inout float rough, inout float metal){
  float still = exp(-7.0 * sm), fine = 1.0 - smoothstep(0.006, 0.03, aa); vec2 c = vec2(cos(th), sin(th)) * r; float n1 = mix(0.5, vnoise(c * 9.0 + 3.7), still), n2 = mix(0.5, vnoise(c * 34.0 + 11.0), still * fine), ray = mix(0.5, vnoise(vec2(th * 9.0, r * 5.0)), still);
  if (r < 0.468) {
    float rim = smoothstep(0.392, 0.412, r), cap = 1.0 - smoothstep(0.100, 0.112, r);
    if (main_) { alb *= mix(vec3(0.215, 0.203, 0.188), vec3(0.88, 0.865, 0.84), max(rim, 0.60 * cap)) * (0.78 + 0.44 * n1); rough = mix(0.72, rough, max(rim, cap)); metal *= max(rim, cap); alb = mix(alb, vec3(0.055, 0.048, 0.040), rim * 0.55 * smoothstep(0.50, 0.78, n1 * 0.6 + n2 * 0.4)); }
    else { float k = (nose_ ? 0.62 : 0.5) * smoothstep(0.40, 0.12, r) * (0.55 + 0.9 * ray) + 0.22 * n1; alb *= mix(vec3(1.0), vec3(0.42, 0.37, 0.315), clamp(k, 0.0, 0.85)); rough = mix(rough, 0.65, k * 0.6); }
    float g = ring(r, 0.112, 0.112 + 0.045 * (0.4 + 1.2 * n1), max(aa, 0.008)) * 0.85; alb = mix(alb, vec3(0.022, 0.019, 0.016), g); rough = mix(rough, 0.4, g);   // (grease that the axle nut has thrown out)
  } else alb = alb * 0.82 + vec3(0.013, 0.0118, 0.0100) * (0.35 + 0.9 * n1) * smoothstep(0.62, 0.47, r) + vec3(0.011, 0.0102, 0.0090) * smoothstep(0.45, 0.8, n1 * 0.7 + n2 * 0.3) * smoothstep(0.70, 0.86, r);   // (brake dust near the rim, scuffs towards the shoulder)
  return alb;
}
`;
