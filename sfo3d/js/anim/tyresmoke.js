// Tyre smoke at touchdown: when and where each main-gear bogie meets the runway, and what is left of its puff at a given time.
//
// When: the app detects a landing from the recorded motion (js/live/traffic.js touchdown(): tr.m.td, event 'touchdown'); the drawn aircraft comes down to the
// runway close to that time, often a little rolled. A bogie makes smoke at the moment its drawn wheels reach the runway (height of the main-gear origin and the
// roll angle, between two engine steps by their crossing point), if the app has a touchdown of that aircraft within TD_S of it. So the lower side comes
// first (UAL900, 8 Nov 2026: the right one, the left about 0.4 s later) and an aircraft that only flies low, or appears on the ground, makes none.
//
// What: at() gives, for a display time, the puffs not yet gone: a pure function of that time and the contacts. js/three/tyresmoke.js draws them.
// [inferred, no measurement at this airport: the wheels take about 0.2 s to reach the speed of the runway, and the rubber smokes in that time; the smoke is first
// dragged along by the wheels and the air behind the aircraft, then drifts with the wind and outwards with the air the wing presses down, and has mixed
// away after 3 s. Amount by wheel size, wheels per bogie and the square of the speed.]
import { TYPES } from '../aircraft/types.js';
import { antOf } from '../live/traffic.js';
export const LIFE = 3.0, GROUND = 3;
const TD_S = 20, ARM_M = 0.35, TOUCH_M = 0.012, KEEP_S = 8, V_MIN = 25;

/** Main-gear bogies of a type: x metres behind the main-gear origin of the drawing, z metres to starboard, wheels, tyre radius and width. */
export function bogies(T) {
  const g = T && T.gear; if (!g || !g.main || !g.main.length) return []; const x0 = Math.min(...g.main.map(m => m.x)), out = [];
  for (const m of g.main) for (const s of [1, -1]) out.push({ side: s > 0 ? 'right' : 'left', back: g.main.length > 1 ? m.x - x0 : 0, z: s * m.z, wheels: m.wheels || 2, r: g.r || 0.5, w: g.w || 0.35 }); return out;
}
/** Pose of the main-gear origin from the engine's display state (js/live/app.js draws the aircraft the same way). */
const pose = (d, T, o) => { const b = T.xMain - antOf(T), s = Math.sin(d.hdg), c = Math.cos(d.hdg); o.x = d.x - s * b; o.z = d.z + c * b; o.y = d.y; o.s = s; o.c = c; o.roll = d.roll || 0; o.v = d.gs || 0; return o; };

export class TyreSmoke {
  constructor() { this.list = []; this.n = 0; }
  /** After an engine step: t = display time (ms). */
  step(tracks, t) {
    if (this.t !== undefined && (t < this.t - 1 || t - this.t > 5000)) { this.list = []; for (const tr of tracks.values()) if (tr._smoke) tr._smoke = null; }      // a jump in time
    const t0 = this.t; this.t = t; if (this.list.length && t - this.list[0].t > KEEP_S * 1000) this.list = this.list.filter(p => t - p.t <= KEEP_S * 1000);
    if (t0 === undefined) return;
    for (const tr of tracks.values()) {
      const d = tr.disp; if (tr.vehicle || !d || !d.valid) { if (tr._smoke) tr._smoke = null; continue; } const S = tr._smoke; const low = d.y - GROUND < 12;
      if (!low || (d.ground && !S)) { if (S) tr._smoke = null; continue; } const T = tr.model && TYPES[tr.model.t]; if (!T) continue;
      if (!S || S.T !== T) { const B = bogies(T), h = B.map(b => d.y - GROUND - b.z * Math.sin(d.roll || 0)); tr._smoke = { T, B, up: h.map(q => !d.ground && q > ARM_M), h, p: pose(d, T, {}), q: {} }; continue; }
      const p = S.p, q = pose(d, T, S.q), far = Math.hypot(q.x - p.x, q.z - p.z) > 60; let open = 0;
      for (let i = 0; i < S.B.length; i++) { const b = S.B[i], h = q.y - GROUND - b.z * Math.sin(q.roll), h0 = S.h[i]; S.h[i] = h; if (h > ARM_M) S.up[i] = true; if (!S.up[i]) continue; open++; if (h > TOUCH_M || far) continue;
        S.up[i] = false; open--; if (q.v < V_MIN) continue; const k = h0 > h ? Math.min(1, Math.max(0, (h0 - TOUCH_M) / (h0 - h))) : 1, m = (a, c) => a + (c - a) * k, s = m(p.s, q.s), c = m(p.c, q.c), l = Math.hypot(s, c) || 1, v = m(p.v, q.v);
        const X = m(p.x, q.x) - s / l * b.back + c / l * b.z, Z = m(p.z, q.z) + c / l * b.back + s / l * b.z;      // (forward (s, -c), starboard (c, s) in x, z)
        this.list.push({ hex: tr.hex, tr, side: b.side, t: t0 + (t - t0) * k, x: X, z: Z, dx: s / l, dz: -c / l, v, wheels: b.wheels, pair: b.w * 2.7, r: b.r, back: b.back, span: T.wing ? T.wing.span : 30, out: b.side === 'right' ? 1 : -1, L: T.L, seed: ((tr.hex ? parseInt(tr.hex, 16) || 0 : 0) * 0.6180339 + i * 0.37) % 1,
          amount: Math.min(1.3, (b.wheels / 4) ** 0.6 * (b.r / 0.64) ** 2 * (v / 72) ** 2), body: { z: b.z, back: T.xMain, R: T.R, Hc: T.Hc, root: T.wing ? T.wing.rootLE : 0.36 * T.L, chord: T.wing ? T.wing.rootC : 0.18 * T.L, sweep: T.wing ? Math.tan((T.wing.sweep || 25) * Math.PI / 180) : 0.45, tip: T.wing ? T.wing.tipC : 1.5 } }); }
      S.p = q; S.q = p; if (d.ground && !open) tr._smoke = null;
    }
  }
  /** Puffs at display time t (ms): contacts of landings the app has recorded, 0 <= age < LIFE s. out: array to fill. */
  at(t, out = []) {
    out.length = 0; for (const p of this.list) { const a = (t - p.t) / 1000; if (a < 0 || a >= LIFE) continue; const td = p.tr.m && p.tr.m.td; if (!td || Math.abs(td.t - p.t) > TD_S * 1000) continue; out.push({ p, age: a }); } return out;
  }
}
/** Wrap the engine's update; traffic.tyreSmoke is read by the renderer. */
export function installTyreSmoke(traffic) {
  if (traffic.tyreSmoke) return traffic.tyreSmoke; const S = traffic.tyreSmoke = new TyreSmoke(), up = traffic.update.bind(traffic);
  traffic.update = (now, dt) => { const r = up(now, dt); try { S.step(traffic.tracks, traffic.displayTime(now)); } catch (e) { if (!S.failed) console.warn('tyre smoke', e); S.failed = true; } return r; }; return S;
}
