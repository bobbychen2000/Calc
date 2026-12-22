#!/usr/bin/env node
// After the render: does the film show what its labels and cuts say? Everything is recomputed from the per-frame logs of the
// rendered chunks (film.mjs run), not from the plan.
//   node verify.mjs --shots S.json --out DIR [--size 2560x1440] [--fps 24] [--only id,..] [--partial] [--no-gate]
//   1. every frame of every shot rendered exactly once, by chunks of one setting, and the clips hold as many frames as their logs
//   2. roll start, rotation, lift-off, gear start / up (or touchdown, gear down ...) of every tracked aircraft from the drawn poses
//      (definitions: events.mjs) against the probe's: at most one film frame apart
//   3. every mark ("marks" of a shot: {s | frame, event, hex}) and label ("labels" of the list: {shot, s, event | value}) at most
//      one frame off the event it names; label values ({kt} / {ft}) within 1 kt / 25 ft of the drawn aircraft
//   4. the camera gate again on the logged cameras and poses (check_cameras.mjs --logs)
import fs from 'fs'; import path from 'path'; import { execFileSync, spawnSync } from 'child_process'; import { fileURLToPath } from 'url'; import * as CAM from './cam.mjs'; import { crossingNear, DEFS } from './events.mjs'; import { readLogs } from './check_cameras.mjs'; import { ROOT, HERE } from './browser.mjs';

export function check(L, P, by, { partial = false } = {}) {
  const bad = [], info = []; const fail = (w) => bad.push(w);
  const shots = L.shots.filter(s => by[s.id] || !partial);
  for (const s of shots) { const r = by[s.id] || []; const got = new Set(r.map(q => q.i)); const miss = []; for (let i = 0; i < s.frames; i++) if (!got.has(i)) miss.push(i); if (miss.length && !partial) fail(`${s.id}: ${miss.length} of ${s.frames} frames not rendered (first ${miss[0]})`);
    for (const q of r) { const c = CAM.timeAt(s, (q.i + 0.5) / L.fps); if (Math.abs(c - q.T) > 2e-3) { fail(`${s.id} frame ${q.i}: rendered at T ${q.T}, the list says ${c.toFixed(3)}`); break; } } }
  // on which film frame does T fall?
  const frameOf = (T, only) => { const out = []; for (const s of shots) { if (only && s.id !== only) continue; const r = by[s.id] || []; for (let i = 1; i < r.length; i++) if ((r[i - 1].T <= T && T < r[i].T) || (i === r.length - 1 && r[i].T === T)) { out.push({ shot: s.id, f: r[i - 1].i + (T - r[i - 1].T) / (r[i].T - r[i - 1].T || 1), dT: Math.abs(r[i].T - r[i - 1].T) }); break; } } return out; };
  // drawn events, per aircraft: in every shot that shows one, the moment the drawn pose crosses the event's threshold
  const drawn = {}; for (const hex of Object.keys(P.meta.craft)) for (const k of Object.keys(DEFS)) { const want = (P.meta.events[hex] || {})[k]; if (want == null) continue; const fr = frameOf(want); if (!fr.length) { info.push(`${hex} ${k}: T ${want} not on screen`); continue; }
    for (const q of fr) { const rows = by[q.shot].map(r => [r.T, r.pose[hex]]).filter(r => r[1]); const got = crossingNear(rows, k, want), tol = q.dT + 1e-3; if (got == null || Math.abs(got - want) > tol) { fail(`${hex} ${k} in ${q.shot}: ${got == null ? 'not drawn' : `drawn at T ${got.toFixed(2)}`}, simulation T ${want.toFixed(2)}: more than one frame (${tol.toFixed(3)} s) apart`); if (got != null) (drawn[hex] ||= {})[k] = got; } else { (drawn[hex] ||= {})[k] = got; info.push(`${hex} ${k}: drawn T ${got.toFixed(2)}, simulation ${want.toFixed(2)}, ${q.shot} frame ${q.f.toFixed(1)}`); } } }
  const at = (m, s) => m.frame ?? m.s * L.fps - 0.5; const val = (m, s, w) => { const hex = m.hex || s.hex; const r = (by[s.id] || []); const f = at(m, s); const q = r.reduce((a, b) => !a || Math.abs(b.i - f) < Math.abs(a.i - f) ? b : a, null); if (!q) return partial ? null : fail(`${w}: no rendered frame`); const p = q.pose[hex]; if (!p) return fail(`${w}: ${hex} not drawn there`);
    if (m.value.kt != null && Math.abs(p.kt - m.value.kt) > 1) fail(`${w}: says ${m.value.kt} kt, drawn ${p.kt.toFixed(1)} kt`); if (m.value.ft != null && Math.abs(p.agl / 0.3048 - m.value.ft) > 25) fail(`${w}: says ${m.value.ft} ft, drawn ${(p.agl / 0.3048).toFixed(0)} ft`); };
  const marks = [...L.shots.flatMap(s => (s.marks || []).map(m => ({ ...m, shot: s.id, w: 'mark' }))), ...(L.labels || []).map(m => ({ ...m, w: 'label' }))]; let nm = 0;
  for (const m of marks) { const s = L.shots.find(q => q.id === m.shot), w = `${m.w} "${m.text || m.what || m.event || ''}" in ${m.shot}`; if (!s) { fail(w + ': no such shot'); continue; } if (partial && !by[s.id]) continue; if (m.value) { nm++; val(m, s, w); } if (!m.event) continue; nm++; if (!DEFS[m.event]) { fail(`${w}: unknown event ${m.event}`); continue; }
    const hex = m.hex || s.hex, T = (drawn[hex] || {})[m.event] ?? (P.meta.events[hex] || {})[m.event]; if (T == null) { fail(`${w}: ${hex} has no ${m.event}`); continue; } const fr = frameOf(T + (m.offset || 0), m.shot)[0]; const f = at(m, s); if (!fr) fail(`${w}: ${m.event} (T ${T.toFixed(2)}) is not in this shot`); else if (Math.abs(fr.f - f) > 1) fail(`${w}: at frame ${f.toFixed(1)}, the picture shows ${m.event} at frame ${fr.f.toFixed(1)}`); else info.push(`${w}: ${(fr.f - f).toFixed(2)} frames off ${m.event}`); }
  return { bad, info, drawn, marks: nm };
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d; }, has = k => A.includes('--' + k); const size = opt('size') ? opt('size').split('x').map(Number) : null; const L = CAM.loadShots(path.resolve(opt('shots')), { fps: +opt('fps', 0) || null }); if (size) L.size = size; const out = path.resolve(opt('out', path.join(ROOT, 'refs/cache/film/out'))); if (opt('only')) { const o = opt('only').split(','); L.shots = L.shots.filter(s => o.includes(s.id)); }
  const P = new CAM.Poses(out), dir = path.join(out, 'chunks', `${L.size[0]}x${L.size[1]}_${L.fps}`); const S = path.join(out, 'site.json'); if (fs.existsSync(S)) for (const r of JSON.parse(fs.readFileSync(S)).runways) CAM.RUNWAYS[r.name] = r;
  const by = readLogs(dir), R = check(L, P, by, { partial: has('partial') });
  // chunk files: one setting per shot, no overlap, frame counts
  const seen = {}; for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) { const j = JSON.parse(fs.readFileSync(path.join(dir, f))); if (!L.shots.some(s => s.id === j.shot)) continue; (seen[j.shot] ||= []).push(j); const n = +execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', path.join(dir, f.replace(/json$/, 'mp4'))]).toString(); if (n !== j.b - j.a + 1) R.bad.push(`${f}: ${n} frames in the clip, ${j.b - j.a + 1} in the log`); }
  for (const [id, c] of Object.entries(seen)) { if (new Set(c.map(q => q.key)).size > 1) R.bad.push(`${id}: chunks rendered with different settings`); c.sort((a, b) => a.a - b.a); for (let i = 1; i < c.length; i++) if (c[i].a <= c[i - 1].b) R.bad.push(`${id}: frames ${c[i].a}-${Math.min(c[i].b, c[i - 1].b)} are in two chunks`); }
  for (const l of R.info) console.log('ok   ' + l); for (const l of R.bad) console.log('FAIL ' + l); let g = 0; if (!has('no-gate')) { const r = spawnSync(process.execPath, [path.join(HERE, 'check_cameras.mjs'), '--shots', path.resolve(opt('shots')), '--out', out, '--logs', dir, ...(opt('fps') ? ['--fps', opt('fps')] : []), ...(opt('only') ? ['--only', opt('only')] : [])], { stdio: 'inherit' }); g = r.status; }
  console.log(`${R.marks} marks and labels, ${R.bad.length} failures` + (g ? ', camera gate failed' : '')); process.exit(R.bad.length || g ? 1 : 0);
}
