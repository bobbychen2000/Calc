// SHA Live 3D obstruction lights (new): red lamps on the control tower, the hangars, the apron masts, the tall buildings of the airport, on every generic building from 45 m up and on the
// cranes (js/world/surroundings_plan.js). That the tower is lit is in the AIP (mirror; data/sha_buildings3d.json towers[].h_note); every other lamp, its place, strength and rhythm is
// inferred [inf]. Medium, high and ultra; the low tier (phones) and ?lights=0 have none.
//   steady   small lamps (32 cd) on what is lower than 45 m; stronger steady ones (2,000 cd) on the control tower and the cranes
//   flashing 2,000 cd, 30-40 a minute, each building in its own time, on what is 45 m high or more
// These are the usual kinds of such lamps, from memory; no table of a standard was opened and no FAA value is used. On from ON_EL deg of the sun downwards or under ON_VIS m of visibility.
// Drawn as js/live/airfield_lights.js draws its lamps: illuminance I T / d2 spread over a spot that is never smaller than MIN_PX, times the exposure; at night the eye's response for point
// lights takes over. One draw call per depth range. Time is the scene's time: the same frame gives the same picture. In the page: SHA.obstruction = {info(), force('auto' | 'on' | 'off')}.
import { registerExtension } from './ext.js';
import { Mesh } from '../gl.js';

export const RULE = { onEl: 4, onVis: 5000, flashFrom: 45, small: 32, strong: 2000, minPx: 2.0, refH: 860, src: 'inf' };
const VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=5) in vec4 iM0; layout(location=6) in vec4 iM1;   // x, y, z, cd; flashes a second (0: steady), phase
uniform vec2 uRange; uniform vec3 uCamDir; uniform vec3 uCamRight; uniform vec3 uCamUp; uniform float uPx; uniform float uMinPx; uniform float uExpo; uniform vec2 uResp; uniform float uOn;
out vec2 vQ; out vec3 vCol;
void main(){
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vClip = vPrevClip = gl_Position; vQ = aPos.xy; vCol = vec3(0.0); vec3 v = uCamPos - iM0.xyz; float d = max(length(v), 0.05), vd = -dot(v, uCamDir); if (vd <= uRange.x || vd > uRange.y) return;
  float x = fract(uTime * iM1.x + iM1.y), fl = iM1.x > 0.0 ? 0.02 + smoothstep(0.0, 0.12, x) * (1.0 - smoothstep(0.38, 0.60, x)) : 1.0, T = exp(-uAirB.r * airPath(uCamPos.y, iM0.y, d));
  float S = max(uMinPx * 1.6 * uPx * d, 0.16), q = iM0.w * fl * uOn * T / (0.143 * S * S) / 6665.0 * uExpo, u = uResp.x * pow(max(q, 0.0), uResp.y); if (u < 0.012) return;
  float w = 2.6 * (1.0 - exp(-u / 2.6)); S *= min(pow(max(u / w, 1.0), 0.45), 2.3); vCol = vec3(1.0, 0.045, 0.020) * w / uExpo;
  vec3 r = (-v + (uCamRight * aPos.x + uCamUp * aPos.y) * S) * (1.0 - min(0.02, 1.2 / d)); vec4 c = uViewProj * vec4(r, 1.0); vClip = c; vPrevClip = c; gl_Position = c;
}`;
const FS = `
#include <common>
in vec4 vClip; in vec4 vPrevClip; in vec2 vQ; in vec3 vCol; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oAux;
void main(){ float r2 = dot(vQ, vQ); if (r2 > 1.0) discard; oColor = vec4(vCol * (exp(-r2 * 20.0) + (exp(-r2 * 5.0) - 0.0067) * 0.07), 0.0); oAux = vec4(0.0); }`;

export const SHADERS = { vs: VS, fs: FS };   // (the tests compile them)
const h01 = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
/** the lamps of the airport's own things: [x, height above the ground, z, cd, flashes a second, phase] */
export function airportLamps(D, masts = [], R = RULE) {
  const L = [], put = (x, y, z, tall) => L.push([x, y, z, tall ? R.strong : R.small, tall ? 0.5 + 0.16 * h01(x, z) : 0, h01(z, x)]);
  for (const t of (D && D.towers) || []) if (t.form === 'control') { const w = t.dims.roof_w / 2 - 0.4, a = (t.yaw_deg || 0) * Math.PI / 180; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) L.push([t.x + (u * Math.cos(a) - v * Math.sin(a)) * w, t.h - 0.35, t.z + (u * Math.sin(a) + v * Math.cos(a)) * w, R.strong, 0, 0]); } else if (t.center) put(t.center[0], t.h + 8.4, t.center[1], false);
  const corners = (b, h) => { const ax = b.axis, ay = [-ax[1], ax[0]]; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(b.center[0] + ax[0] * u * (b.len / 2 - 1) + ay[0] * v * (b.wid / 2 - 1), h, b.center[1] + ax[1] * u * (b.len / 2 - 1) + ay[1] * v * (b.wid / 2 - 1), h >= R.flashFrom); };
  for (const b of (D && D.hangars) || []) if (b.h > 20) corners(b, b.h + 1.6); for (const p of (D && D.parts) || []) if (p.h >= 30 && /hotel|office|t1_dark/.test(p.style)) corners(p, p.h + 1.9);
  for (const m of masts) put(m.p[0], (m.h || 30) + 1.3, m.p[1], false); return L;
}
/** those of the generic town: every building of 45 m and more has two lamps at opposite corners, every crane one on its head and one at the end of the jib. b: BF numbers a building */
export function townLamps(b, n, BF, R = RULE) {
  const L = []; for (let i = 0; i < n; i++) { const o = i * BF, k = b[o + 8] % 8, h = b[o + 6], over = b[o + 7], x = b[o], z = b[o + 1]; if (k === 6 && over > 0) { const a = 6.2832 * ((b[o + 10] * 91.7) % 1), lx = b[o + 4] / 2, lz = b[o + 5] / 2, mx = x + lx * b[o + 2] - lz * b[o + 3], mz = z + lx * b[o + 3] + lz * b[o + 2], j = [Math.cos(a) * 46.5, Math.sin(a) * 46.5], y = h + over; L.push([mx, y + 7.8, mz, R.strong, 0, 0], [mx + j[0] * b[o + 2] - j[1] * b[o + 3], y + 1.8, mz + j[0] * b[o + 3] + j[1] * b[o + 2], R.strong, 0, 0]); }
    else if (h >= R.flashFrom) { const f = 0.5 + 0.16 * h01(x, z), p = h01(z, x), u = b[o + 4] / 2 - 1.5, v = b[o + 5] / 2 - 1.5, y = h + (k === 4 ? 7 : k === 7 || k === 3 ? 5.4 : 3.6), c = k === 4 ? 0.3 : 0.8; for (const s of [-1, 1]) L.push([x + s * c * (u * b[o + 2] - v * b[o + 3]), y, z + s * c * (u * b[o + 3] + v * b[o + 2]), R.strong, f, p]); } }
  return L;
}

const S = { on: false, mesh: null, item: null, n: 0, town: 0, force: 'auto', level: 0 };
const fill = (L, gy) => { const I = new Float32Array(16 * L.length); L.forEach((l, i) => I.set([l[0], gy + l[1], l[2], l[3], l[4], l[5], 0, 0], i * 16)); return I; };
registerExtension({
  name: 'obstruction', order: 61,
  buildWorld(ctx) {
    if (new URLSearchParams(location.search).get('lights') === '0' || !ctx.quality || ctx.quality.lite || !['medium', 'high', 'ultra'].includes(ctx.quality.name)) return { info: 'off' };
    ctx.R.addProgram('obstr', VS, FS); S.on = true; S.gy = ctx.groundY; return { info: { src: 'inf' } };
  },
  start(app) { if (S.on) (window.SHA || app).obstruction = app.obstruction = { info: () => ({ lamps: S.n, town: S.town, level: S.level, src: 'inf' }), force: (m = 'auto') => { S.force = m; } }; },
  frame(t, app) {
    if (!S.on || S.force === 'off') return []; const E = app.env(), el = E ? E.sun.elTrue : 45, vis = E && E.atm && E.atm.visM != null ? E.atm.visM : 9999, R = app.R;
    const k = S.level = S.force === 'on' || vis < RULE.onVis ? 1 : Math.min(1, Math.max(0, (RULE.onEl + 0.3 - el) / 0.6)); if (k <= 0) return [];
    const T = app.surroundings && app.surroundings.sys, ready = !!(T && T.ready && T.on && T.B); if (!S.mesh || S.ready !== ready) {      // (the town is there a few seconds after the start)
      const q = app.qa && app.qa.masts ? app.qa.masts().masts : [], L = airportLamps(window.SHA_BUILDINGS3D, q), town = ready ? townLamps(T.B, T.B.length / 16, 16) : []; S.town = town.length; S.n = L.length + town.length; S.ready = ready;
      S.mesh = S.mesh || new Mesh({ pos: new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]) }); S.mesh.setInstances(fill([...L, ...town], S.gy), S.n); }
    return [S.item ||= { mesh: S.mesh, prog: 'obstr', blend: 'add', bothPasses: true, bbox: null, castShadow: false, noCull: true, sortKey: () => -1e8, src: 'inf', uniforms: () => { const C = R.curCam, d = C.dir, u = C.up; let r = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]; const l = Math.hypot(...r); r = r.map(v => v / l); const e = E2(app);
      return { uRange: R.curRange || [0, 1e9], uCamDir: d, uCamRight: r, uCamUp: [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]], uPx: 2 * Math.tan(C.fov / 2) / R.H, uMinPx: RULE.minPx * Math.max(1, R.H / RULE.refH), uExpo: app.post ? app.post.exposure : 0.45, uResp: [Math.exp(Math.log(6) * e), 0.95 - 0.55 * e], uOn: S.level }; } }];
  },
});
/** how far the eye is at its night setting: 0 with the sun at 3.5 deg, 1 below -5.5: red points are seen earlier in the evening than the broad lamps of the field [inf] */
const E2 = (app) => { const E = app.env(), x = Math.min(1, Math.max(0, (3.5 - (E ? E.sun.elTrue : 45)) / 9)); return x * x * (3 - 2 * x); };
