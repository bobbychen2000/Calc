// SHA Live 3D Phase 3 (package P3-C3): the replay days, already scheduled -> data/sha_sim_days/<day>.json + data/SOURCES_simdays.json.
//   node tools/sim/build_days.mjs                     every day of data/sha_snapshot.json days[] (two processes, about 20 s)
//   node tools/sim/build_days.mjs --day 2026-11-20    one day (SOURCES_simdays.json is then not rewritten)
//   node tools/sim/build_days.mjs --check             are the committed files current? builds every day again and compares the bytes; exit 1 when not
//   node tools/sim/build_days.mjs --check --quick     compares the keys only (1 s a day): what a page would do
//   --out <dir>                                       another directory (tests)
// Public plans only (no identity overlay is read), the default runway rule, the reports of the day itself. No clock and no randomness: two builds
// give the same bytes. To be run again after any change to js/sim/sim.js or a module it imports (daypack.js CODE_FILES; a comment counts too), the route
// table, the taxi graph, the stands, the plan inputs, the gate times, the aircraft types or the snapshot.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { buildSim } from '../../js/sim/sim.js';
import { encodeDay, planKey, keyDiff, readCode } from '../../js/sim/daypack.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DATA = path.join(HERE, '../../data/'); const J = (n) => JSON.parse(fs.readFileSync(DATA + n, 'utf8'));
const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; }, has = (k) => argv.includes(k);
const OUT = opt('--out') ? path.resolve(opt('--out')) : path.join(DATA, 'sha_sim_days'); const days = J('sha_snapshot.json').days.map(d => d.day);
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
await readCode(async (u) => fs.readFileSync(fileURLToPath(u), 'utf8'));
const LICENCE = 'ODbL 1.0: contains information from OpenStreetMap (c) OpenStreetMap contributors (taxi graph, stands) and, through the aggregates of data/sha_sim_inputs.json, from ADSB.lol; weather: NOAA/NWS Aviation Weather Center data (only the runway directions drawn from it are here)';

function build(day, quick = false) {
  const inputs = J('sha_sim_inputs.json'), stands = J('sha_stands.json'), gateTimes = J('sha_gate_times.json'); const reports = J('sha_snapshot.json').days.find(d => d.day === day).metars;
  const sim = buildSim({ day, inputs, stands, taxigraph: J('sha_taxigraph.json'), routes: J('sha_routes.json'), gateTimes, reports });
  if (sim.plan.identity !== 'none') throw new Error('not a public plan'); if (quick) return { sim, planKey: planKey({ day, inputs, stands, gateTimes }) };
  sim.commitUntil(sim.plan.t1); return encodeDay(sim, { inputs, stands, gateTimes, generator: 'tools/sim/build_days.mjs', licence: LICENCE });
}
if (has('--one')) {   // a child process: one day
  const day = opt('--one'), f = path.join(OUT, day + '.json'), old = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
  if (!has('--check')) { const t = build(day); fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(f, t); const h = JSON.parse(t.slice(0, t.indexOf('"plan":{"keys"')).replace(/,\s*$/, '') + '}'); console.log(`${day}: ${t.length} bytes, commit ${h.commit}`); process.exit(0); }
  if (old == null) { console.log(`${day}: STALE, there is no file`); process.exit(1); }
  if (has('--quick')) { let h = null; try { h = JSON.parse(old); } catch (e) { console.log(`${day}: STALE, the file is damaged`); process.exit(1); } const { sim, planKey: pk } = build(day, true); const d = keyDiff(h.planKey, pk) || keyDiff(h.key, sim.key()); console.log(d ? `${day}: STALE, ${d}` : `${day}: current (key)`); process.exit(d ? 1 : 0); }
  const t = build(day), same = t === old; let why = ''; if (!same) { try { const a = JSON.parse(old), b = JSON.parse(t); why = keyDiff(a.planKey, b.planKey) || keyDiff(a.key, b.key) || (a.commit !== b.commit ? `the commit hash is ${b.commit} now (file ${a.commit})` : 'other bytes for the same day'); } catch (e) { why = 'the file is damaged'; } }
  console.log(same ? `${day}: current` : `${day}: STALE, ${why}`); process.exit(same ? 0 : 1);
}
const list = opt('--day') ? [opt('--day')] : days.slice(); if (list.some(d => !days.includes(d))) { console.error('not a replay day of data/sha_snapshot.json: ' + list.join()); process.exit(2); }
const Q = list.slice(); let bad = 0; const pass = ['--check', '--quick'].filter(has); if (opt('--out')) pass.push('--out', OUT);
await Promise.all([0, 1].map(async () => { while (Q.length) { const day = Q.shift(); const code = await new Promise(r => spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', day, ...pass], { stdio: 'inherit' }).on('close', r)); if (code) bad++; } }));
const src = path.join(DATA, 'SOURCES_simdays.json');
const sources = () => JSON.stringify({ what: 'sources of data/sha_sim_days/<day>.json (P3-C3): the replay days, already scheduled (docs/phase3/faststart.md)', generator: 'tools/sim/build_days.mjs', licence: LICENCE, src: 'inf',
  identity: 'none: public plans only. The published flight numbers of tier 3 are not in these files (the page takes them from data/sha_sim_inputs.js)',
  inputs: Object.fromEntries(['sha_sim_inputs', 'sha_stands', 'sha_taxigraph', 'sha_routes', 'sha_gate_times', 'sha_snapshot'].map(n => [n, { file: `data/${n}.json`, sha256_16: sha(fs.readFileSync(DATA + n + '.json')) }])), code: 'js/sim/sim.js and every module it imports (the fingerprint `code` in each key; js/sim/daypack.js CODE_FILES)',
  output: Object.fromEntries(days.map(d => { const t = fs.readFileSync(path.join(OUT, d + '.json'), 'utf8'), h = JSON.parse(t); return [d, { file: `data/sha_sim_days/${d}.json`, bytes: Buffer.byteLength(t), sha256_16: sha(t), movements: h.n, plan: h.key.plan, commit: h.commit }]; })),
  deterministic: 'no clock or randomness; two builds give the same bytes (tools/sim/test_days.mjs)' }, null, 1) + '\n';
if (!bad && !has('--check') && !opt('--out') && !opt('--day')) fs.writeFileSync(src, sources());
if (!bad && has('--check') && !has('--quick') && !opt('--out') && list.length === days.length && (!fs.existsSync(src) || fs.readFileSync(src, 'utf8') !== sources())) { console.log('data/SOURCES_simdays.json: STALE'); bad++; }
if (has('--check')) console.log(bad ? 'NOT current: run node tools/sim/build_days.mjs' : 'every day file is current'); process.exit(bad ? 1 : 0);
