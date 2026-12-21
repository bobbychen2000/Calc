// Rebuild the local work files of the two OD3 cases from the committed recordings (hwd3d Phase 3, docs/phase3_video.md section 19):
//   out/od3/windows.json + out/od3/packs/pack_od3{s,p}.json.gz    the harness windows (tools/traffic/{replay_engine,od3_trace}.mjs;
//                                                                 their _meta.json: the D1 scan of tools/check_airport.py)
//   out/od3/video_{S,P}.json + out/video/packs/pack_v{S,P}.json.gz the video jobs (tools/video/render.mjs, dev/video.html)
//   out/replay/replay_shim.js                                      the in-page shim the frozen app snapshot copies
//
// usage: node tools/video/build_jobs.mjs [--case=S|P] [--jobs-only]      (from hwd3d/; ~1.5 min; python3's standard library only)
//   --jobs-only: the packs on disk are kept, only windows.json and the jobs are written again (a shot list was edited)
//
// The sources are tools/video/jobs/{S,P}.template.json (shots, speeds, times relative to the event) and the recordings: the hero
// movement is found by rule (tools/video/find_hero.py). D1: the templates hold no date, clock time or window; everything written
// here goes to out/ (gitignored) and this script prints none of it. The packs are type-only (build_replay.py's default and leak
// check). The pack keys are salted per build: a rebuilt pack is not byte-identical, the traffic engine's result is the same.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), P = (...a) => path.join(ROOT, ...a);
const argv = process.argv.slice(2), only = (argv.find(a => a.startsWith('--case=')) || '').slice(7), jobsOnly = argv.includes('--jobs-only');
if (argv.some(a => !/^--(case=[SP]|jobs-only)$/.test(a))) { console.error('usage: node tools/video/build_jobs.mjs [--case=S|P] [--jobs-only]'); process.exit(2); }
const py = (args) => {   // (a failure is reported without the tool's own output lines: they give the window's times)
  const r = spawnSync('python3', ['-B', ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${path.basename(args[0])} failed: ${String(r.stderr).trim().split('\n').pop()}`);
  return r.stdout;
};
const iso = (s) => new Date(s * 1000).toISOString();
const winPath = P('out', 'od3', 'windows.json'), windows = fs.existsSync(winPath) ? JSON.parse(fs.readFileSync(winPath, 'utf8')) : {};
fs.mkdirSync(P('out', 'od3'), { recursive: true });

for (const c of only ? [only] : ['S', 'P']) {
  const { v, about, packs, ...J } = JSON.parse(fs.readFileSync(P('tools', 'video', 'jobs', c + '.template.json'), 'utf8'));
  if (v !== 'hwd-video-job/1' || J.case !== c) throw new Error(`jobs/${c}.template.json: not a hwd-video-job/1 of case ${c}`);
  const H = JSON.parse(py(['tools/video/find_hero.py', '--type', J.type, '--event', J.event, '--runway', J.runway, '--show']));   // (captured here, not printed)
  const first = Math.floor(H.first / 60) * 60, last = Math.floor(H.last / 60) * 60;     // the minutes the hero is first / last heard in
  const made = {};
  for (const [k, dir] of [['video', 'out/video/packs'], ['harness', 'out/od3/packs']]) {
    const q = packs[k], from = first - q.before_min * 60, minutes = (last + q.after_min * 60 - from) / 60, file = `${dir}/pack_${q.name}.json.gz`;
    if (!jobsOnly || !fs.existsSync(P(file))) py(['tools/live/build_replay.py', '--from', String(from), '--minutes', String(minutes), '--name', q.name, '--out', dir]);
    made[k] = { file, from, minutes, name: q.name, until: from + minutes * 60 };
  }
  // the harness window
  const w = made.harness; windows[w.name] = { pack: w.file, type: J.type, from: iso(w.from), minutes: w.minutes };
  // the job: seconds relative to the event minute -> instants (events of the scout trace stay relative: { event, dt })
  const at = (t) => (typeof t === 'number' ? iso(H.anchor + t) : t), W = made.video;
  const job = { ...J, window: { from: iso(W.from), to: iso(W.until) }, pack: { file: W.file, build: { from: iso(W.from), minutes: W.minutes, name: W.name } },
    segments: J.segments.map(s => ({ ...s, from: at(s.from), to: at(s.to) })), shots: J.shots.map(s => ({ ...s, from: at(s.from) })),
    tests: Object.fromEntries(Object.entries(J.tests || {}).map(([k, t]) => [k, { ...t, from: at(t.from) }])) };
  fs.writeFileSync(P('out', 'od3', `video_${c}.json`), JSON.stringify(job, null, 1) + '\n');
  console.log(`case ${c}: ${H.n} movement(s) in the recordings fit the rule's conditions, its pick taken; ${jobsOnly ? 'packs kept' : 'type-only packs ' + W.name + ', ' + w.name + ' built'}; out/od3/video_${c}.json written`);
}
fs.writeFileSync(winPath, JSON.stringify(windows, null, 1) + '\n');
fs.mkdirSync(P('out', 'replay'), { recursive: true }); fs.copyFileSync(P('tools', 'live', 'replay_shim.js'), P('out', 'replay', 'replay_shim.js'));
console.log('out/od3/windows.json written (' + Object.keys(windows).join(', ') + ')');
