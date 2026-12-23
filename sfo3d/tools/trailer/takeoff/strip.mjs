#!/usr/bin/env node
// What the hero does in every output frame (JSON lines), for the data strip and the labels of assemble.py.
//   node strip.mjs --shots S.json --out PROBE_DIR [--fps 24]     {i, shot, k, T, rate, kt, ft, gear, ground}: drawn ground speed (kt), drawn height above the ground (ft)
//   A shot list with "speed": "reports" shows the reported ground speed instead, smoothed over one second and never above the drawn one: on a take-off roll the drawn aircraft catches up
//   late, overshoots and waits, and a counter that reads its speed would stand still in mid-roll.
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import * as CAM from './cam.mjs';
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d; }; const L = CAM.loadShots(path.resolve(opt('shots')), { fps: +opt('fps', 0) || null }), P = new CAM.Poses(path.resolve(opt('out')));
const reported = (() => {
  if (L.speed !== 'reports') return null; const F0 = L.F0s, R = []; let rec = {}, last = null;
  const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.resolve(path.dirname(path.resolve(opt('shots'))), L.pack))));
  for (const e of d.events) for (const [h, a, gone] of e.p.d) if (h === L.hex) { rec = { ...rec, ...a }; for (const f of gone || []) delete rec[f]; if (rec._pt !== last && rec.gs != null) { last = rec._pt; if (!R.length || rec._pt - F0 > R[R.length - 1][0] + 0.02) R.push([rec._pt - F0, rec.gs]); } }   // (the pack stores only what changed)
  const lin = (t) => { let i = 0, j = R.length - 1; if (t <= R[0][0]) return R[0][1]; if (t >= R[j][0]) return R[j][1]; while (j - i > 1) { const m = (i + j) >> 1; if (R[m][0] <= t) i = m; else j = m; } return R[i][1] + (R[j][1] - R[i][1]) * (t - R[i][0]) / (R[j][0] - R[i][0]); };
  return (T) => { let a = 0, w = 0; for (let u = -4; u <= 4.001; u += 0.1) { const g = Math.exp(-0.5 * u * u); a += g * lin(T + u); w += g; } return a / w; };
})();
console.log(JSON.stringify({ meta: { fps: L.fps, F0: L.F0s, events: P.meta.events[L.hex] || {}, shots: L.shots.map(s => ({ id: s.id, f0: s.f0, frames: s.frames })) } })); let i = 0;
for (const s of L.shots) for (let k = 0; k < s.frames; k++, i++) { const T = CAM.timeAt(s, (k + 0.5) / L.fps), q = P.at(L.hex, T) || {}; console.log(JSON.stringify({ i, shot: s.id, k, T: +T.toFixed(3), rate: +CAM.speedAt(s, (k + 0.5) / L.fps).toFixed(3), kt: +Math.min((q.gs || 0) / 0.514444, reported ? reported(T) : Infinity).toFixed(1), ft: +(((q.y ?? CAM.GROUND_Y) - CAM.GROUND_Y) / 0.3048).toFixed(1), gear: q.gear, ground: q.ground })); }
