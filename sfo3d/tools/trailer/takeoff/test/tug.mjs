#!/usr/bin/env node
// Push-back tug (js/anim/pushtug.js): coupled from ?pushtugfrom on, released after the push, gone afterwards, never back on the taxi-out or the take-off roll.
import { PushTug } from '../../../../js/anim/pushtug.js';
const HZ = 10, F0 = 1000, PUSH = [60, 140], END = 1800;                                                                      // s: tug wanted from 0, tow 60-140, taxi, roll
const d = { valid: true, ground: true, x: 0, z: 0, hdg: 0, alpha: 1 }, tr = { hex: 'a28dc8', model: { t: 'b77w' }, disp: d };
const T = { tracks: new Map([[tr.hex, tr]]), displayTime: (n) => n, towOn: (_, t) => t >= (F0 + PUSH[0]) * 1000 && t < (F0 + PUSH[1]) * 1000, update() { } };
const P = Object.assign(Object.create(PushTug.prototype), { traffic: T, from: new Map([[tr.hex, F0 * 1000]]) }); const on = [];
for (let k = 0; k < END * HZ; k++) { const s = k / HZ; d.z += s < PUSH[0] ? 0 : s < PUSH[1] ? 1 / HZ : s < 1700 ? -8 / HZ : -70 / HZ; P.step((F0 + s) * 1000, 1 / HZ); on.push(d.tugOn || 0); }
const at = (s) => on[Math.round(s * HZ)], last = on.reduce((a, v, i) => v ? i / HZ : a, -1); const back = on.some((v, i) => v > 0.75 && i / HZ > PUSH[1] + 1);
const R = [['coupled before the push', at(30) === 1], ['coupled during the push', at(100) === 1], ['released after the push', at(PUSH[1] + 5) === 0.5], [`out of sight within 120 s (last seen ${(last - PUSH[1]).toFixed(0)} s after the push)`, last < PUSH[1] + 120], ['never coupled again (taxi, take-off roll)', !back && at(1750) === 0]];
for (const [n, ok] of R) console.log(ok ? 'PASS' : 'FAIL', n); process.exit(R.every(r => r[1]) ? 0 : 1);
