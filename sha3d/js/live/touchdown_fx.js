// Tyre smoke at touchdown, and the program of the turning wheels and fans (docs/phase4/moving_parts.md). Extension 'touchdown_fx'.
//
// Smoke: a landing leaves a row of soft puffs where its main wheels touched and slid for a moment until they turned as fast as the ground passes.
// puffs(td, now, ...) is a pure function of the touchdown (time, place, speed), the wind and a seed: the same instant always shows the same smoke.
// Every landing near the camera gets it (SMOKE.near, at most SMOKE.cap at once, fewer puffs on the small tiers). Sizes, times and densities are
// estimates after videos of landings [inf]; the light is the scene's sun and sky (js/shaders/sprites.js SMOKE_FS).
//
// window.SHA.moving = RIG (js/aircraft/rig.js): on, shutter, rate, override, detail (js/aircraft/detail_77w.js: on, px). window.SHA.smoke = SMOKE.
import { registerExtension } from './ext.js';
import { RIG, DETAIL } from '../aircraft/rig.js'; import { SHARP } from './models.js';
import { ROTOR_VS, ROTOR_FS } from '../aircraft/detail_rotor.js';
import { GROUND_Y } from '../geo.js';

export const SMOKE = { on: true, near: 2200, cap: 3, puffs: { lite: 12, low: 16, medium: 20, high: 26, ultra: 34 }, slideS: 0.32, lifeS: 4.6, density: 1, src: 'inf' };
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }, clamp = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * The smoke of one touchdown, dt seconds after it. L: { p: [x, y, z] of the middle between the main wheels at the touchdown, f: [fx, fz] direction,
 * v: m/s, track: m between the legs, arm: half length of a truck (m), heavy: 0 .. 1 size of the aircraft }; w: wind [x, z] m/s; n: puffs per leg
 * -> [{ p, s (m), a (opacity), seed }] as js/scene.js smokeFns wants them
 */
export function puffs(L, dt, w = [0, 0], n = 26, seed = 1) {
  const out = []; if (!(dt > 0) || dt > SMOKE.lifeS + SMOKE.slideS) return out; const [fx, fz] = L.f, rx = -fz, rz = fx, big = 0.65 + 0.35 * (L.heavy ?? 1);
  for (let leg = 0; leg < 2; leg++) for (let i = 0; i < n; i++) {
    const h = (k) => hash(seed * 13.7 + leg * 91.3 + i * 7.31 + k * 3.17), u = (i + h(0) * 0.8) / n, te = SMOKE.slideS * Math.pow(u, 1.25), t = dt - te; if (t <= 0) continue;   // (most of it in the first tenth of a second)
    const life = SMOKE.lifeS * (0.55 + 0.45 * h(1)), k = t / life; if (k >= 1) continue;
    // the air behind the wheels is dragged along at first, then the puff drifts with the wind; it is rolled outward and up a little by the wing's wake
    const tau = 0.32 + 0.2 * h(2), carry = L.v * (0.16 + 0.16 * h(3)) * tau * (1 - Math.exp(-t / tau)), along = L.v * te + carry - (L.arm || 0) * (te < 0.12 ? 1 : 0) + (h(4) - 0.5) * 1.6 * big;
    const wk = 1 - Math.exp(-t / 0.9), out1 = ((h(5) - 0.5) * 0.9 + (leg ? 1 : -1) * 0.9 * wk) * big * (0.6 + 0.8 * h(6)), side = (leg ? 1 : -1) * L.track / 2 + out1, s = big * Math.pow(26 / n, 0.4) * (0.55 + 1.75 * Math.sqrt(t) * (0.6 + 0.7 * h(7)) + 0.4 * t), up = 0.34 * s + big * (0.15 + 1.15 * h(8) * h(8)) * Math.pow(t, 0.8) * 1.15;
    const a = 0.95 * SMOKE.density * Math.min(1, t / 0.04) * Math.pow(1 - k, 1.5) * (1 - 0.4 * u) / (1 + 0.13 * s * s / (big * big));
    if (a < 0.004) continue; out.push({ p: [L.p[0] + fx * along + rx * side + w[0] * t * 0.8, L.p[1] + up, L.p[2] + fz * along + rz * side + w[1] * t * 0.8], s, a: Math.min(0.85, a), seed: h(9) });
  }
  return out;
}

registerExtension({
  name: 'touchdown_fx', order: 62,
  buildWorld: async (ctx) => { try { ctx.R.addProgram('rotor', ROTOR_VS, ROTOR_FS); RIG.rotor = true; if (SHARP.budget >= DETAIL.minBudget) { const F = await import('../aircraft/detail_fan.js'); ctx.R.addProgram('fan', F.FAN_VS, F.FAN_FS); RIG.fan = F.fineFan; } } catch (e) { console.warn('[moving parts] wheels and fans stay as modelled', e); } return { items: [] }; },
  start: (app) => {
    app.moving = RIG; app.smoke = SMOKE; RIG.flood = app.flood || null; const n = SMOKE.puffs[app.quality.lite ? 'lite' : app.quality.name] || 18; app.smokes = [];   // (smokes: extra touchdowns for tests, { L, t0: page clock s, seed })
    app.scene.smokeFns.push(() => {
      if (!SMOKE.on) return []; const TR = app.traffic, cam = app.R.curCam ? app.R.curCam.pos : null, W = app.envCore && app.envCore.state && app.envCore.state.wind, w = W && W.fromTrue != null ? [-Math.sin(W.fromTrue * Math.PI / 180) * W.speed, Math.cos(W.fromTrue * Math.PI / 180) * W.speed] : [0, 0], L = [];
      if (TR && TR.on && TR.sim && cam) for (const r of TR.aircraft().values()) {
        const a = r.a; if (!r.ac || !a || !/^(landing|taxi)$/.test(a.phase)) continue; const rec = TR.sim.record(a.mv); if (!rec || rec.role !== 'arr') continue; const t = TR.state() ? TR.state().t : null, dt = (t - rec.td) / 1000; if (!(dt > 0 && dt < SMOKE.lifeS + SMOKE.slideS)) continue;
        // where it touched: back along the runway by what it has rolled since (the first seconds are straight)
        const q = TR.sim.trajs(a.mv), B = q && q[1], back = B ? rolledSince(B, t) : a.gs * dt, T = r.ac.T, f = [r.ac.fwd[0], r.ac.fwd[2]], p = [r.ac.pos[0] - f[0] * back, GROUND_Y, r.ac.pos[2] - f[1] * back], d = Math.hypot(p[0] - cam[0], p[2] - cam[2], cam[1] - p[1]); if (d > SMOKE.near) continue;
        L.push({ d, dt, seed: 1 + (parseInt(a.id.slice(3), 10) || 0) + (rec.td % 1e5) / 1e3, L: { p, f, v: B ? B.segs[0].v0Cms / 100 : a.gs, track: T.track || 6, arm: r.ac._rigG ? r.ac._rigG.arm : 0, heavy: clamp((T.L - 25) / 45) } });
      }
      for (const s of app.smokes) L.push({ d: 0, dt: s.dt, seed: s.seed || 1, L: s.L, w: s.w });
      L.sort((a, b) => a.d - b.d); return L.slice(0, SMOKE.cap).flatMap(s => puffs(s.L, s.dt, s.w || w, n, s.seed));
    });
  },
});
/** metres since the start of a trajectory (js/sim/traj.js segments) */
function rolledSince(tr, t) { let s = 0; const S = tr.segs, s0 = S[0].s0Cm; for (const g of S) { if (t >= g.t1) { s = g.s1Cm; continue; } const T = g.t1 - g.t0, u = Math.max(0, t - g.t0), v0 = g.v0Cms / 1000; s = T > 0 ? g.s0Cm + v0 * u + (g.s1Cm - g.s0Cm - v0 * T) / (T * T) * u * u : g.s0Cm; break; } return (s - s0) / 100; }
