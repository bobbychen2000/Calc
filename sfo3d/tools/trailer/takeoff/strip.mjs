#!/usr/bin/env node
// What the hero does in every output frame (JSON lines), for the data strip and the labels of assemble.py.
//   node strip.mjs --shots S.json --out PROBE_DIR [--fps 24]     {i, shot, k, T, rate, kt, ft, gear, ground}: drawn ground speed (kt), drawn height above the ground (ft)
import path from 'path'; import * as CAM from './cam.mjs';
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d; }; const L = CAM.loadShots(path.resolve(opt('shots')), { fps: +opt('fps', 0) || null }), P = new CAM.Poses(path.resolve(opt('out')));
console.log(JSON.stringify({ meta: { fps: L.fps, F0: L.F0s, events: P.meta.events[L.hex] || {}, shots: L.shots.map(s => ({ id: s.id, f0: s.f0, frames: s.frames })) } })); let i = 0;
for (const s of L.shots) for (let k = 0; k < s.frames; k++, i++) { const T = CAM.timeAt(s, (k + 0.5) / L.fps), q = P.at(L.hex, T) || {}; console.log(JSON.stringify({ i, shot: s.id, k, T: +T.toFixed(3), rate: +CAM.speedAt(s, (k + 0.5) / L.fps).toFixed(3), kt: +((q.gs || 0) / 0.514444).toFixed(1), ft: +(((q.y ?? CAM.GROUND_Y) - CAM.GROUND_Y) / 0.3048).toFixed(1), gear: q.gear, ground: q.ground })); }
