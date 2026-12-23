#!/usr/bin/env node
// One film on several machines. Every machine has the same commit of this repository and renders its own share of the shot list with film.mjs; the
// pictures do not depend on the machine (README.md, "Determinism"). Inputs and finished chunks travel on branches without history: PREFIX-in and PREFIX-w1, -w2 ...
//
//   node farm.mjs pack    --shots S --out DIR --to film/x                              probe, exposures and site model -> branch film/x-in
//   node farm.mjs list    --shots S --out DIR --workers N                              who renders what, with the expected hours
//   node farm.mjs work    --shots S --out DIR --to film/x --workers N --worker K       K = 1..N: render the share, push after every browser session; start it again after a stop
//   node farm.mjs status  --shots S --out DIR --to film/x --workers N                  frames that are there, per worker
//   node farm.mjs collect --shots S --out DIR --to film/x --workers N                  all chunks -> DIR/chunks; then verify.mjs
// Options of film.mjs (--size, --fps, --budget, --any-scene ...) must be the same in every call. Environment: FARM_TRAILER = last lines of the commit messages,
// MEM_FLOOR_MB (a container may allow less memory than /proc/meminfo shows: 3200 for a limit of 13.7 GB in 16), FARM_REMOTE (origin).
import fs from 'fs'; import path from 'path'; import os from 'os'; import { execFileSync } from 'child_process';
import { underLock, ROOT, HERE } from './browser.mjs'; import * as CAM from './cam.mjs'; import { plan, covered } from './film.mjs';

const [cmd, ...rest] = process.argv.slice(2); const opt = (k, d) => { const i = rest.indexOf('--' + k); return i >= 0 ? rest[i + 1] : d; };
const OWN = ['to', 'workers', 'worker']; const passOn = () => rest.filter((a, i) => !(a.startsWith('--') && OWN.includes(a.slice(2))) && !(i && rest[i - 1].startsWith('--') && OWN.includes(rest[i - 1].slice(2))));
const REMOTE = process.env.FARM_REMOTE || 'origin', INPUTS = ['probe.json', 'probe.bin', 'others.json', 'gates.json', 'site.json', 'site_top.bin', 'ev.json']; const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const START_S = +(process.env.FARM_START_S || 370), COPY_S = +(process.env.FARM_COPY_S || 8.6);                              // s per browser session and per copy at 2560x1440 (measured 22 Dec 2026)
const git = (a, o = {}) => execFileSync('git', a, { cwd: ROOT, maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'pipe'], ...o }); const text = (a, o) => git(a, o).toString().trim();

function setup(need = true) {
  const L = CAM.loadShots(path.resolve(opt('shots')), { fps: opt('fps') ? +opt('fps') : null, size: opt('size') ? opt('size').split('x').map(Number) : null });
  L.out = path.resolve(opt('out')); L.quality = opt('quality', L.quality || 'high'); L.delay = +opt('delay', L.delay ?? 12); L.budget = +opt('budget', 170); L.dir = path.join(L.out, 'chunks', `${L.size[0]}x${L.size[1]}_${L.fps}`); fs.mkdirSync(L.dir, { recursive: true });
  if (need) plan(L); return L;
}
// ---- branches without history of their own: files in a flat tree, one commit per push
const fetchTip = (b) => { try { git(['fetch', '-q', '--depth', '1', REMOTE, `+refs/heads/${b}:refs/farm/${b}`]); return text(['rev-parse', `refs/farm/${b}`]); } catch { return null; } };
const listTip = (c) => c ? text(['ls-tree', '--full-tree', '-l', c]).split('\n').filter(Boolean).map(l => { const m = /^\d+ blob (\w+)\s+(\d+)\t(.+)$/.exec(l); return { id: m[1], size: +m[2], name: m[3] }; }) : [];
function save(c, dir, want = () => true) { let n = 0; for (const f of listTip(c)) { const to = path.join(dir, f.name); if (!want(f.name) || (fs.existsSync(to) && fs.statSync(to).size === f.size)) continue; fs.writeFileSync(to + '.new', git(['cat-file', 'blob', f.id])); fs.renameSync(to + '.new', to); n++; } return n; }
function push(b, tip, files, message) {                              // files: [[name, path], ...] added to what is there; returns the new tip
  const ix = path.join(os.tmpdir(), `farm_${process.pid}.idx`), env = { ...process.env, GIT_INDEX_FILE: ix }; fs.rmSync(ix, { force: true }); if (tip) git(['read-tree', tip], { env }); else git(['read-tree', '--empty'], { env });
  for (const [n, f] of files) git(['update-index', '--add', '--cacheinfo', `100644,${text(['hash-object', '-w', f])},${n}`], { env });
  const tree = text(['write-tree'], { env }), msg = message + (process.env.FARM_TRAILER ? '\n\n' + process.env.FARM_TRAILER.replace(/\\n/g, '\n') : ''); const c = text(['commit-tree', tree, ...(tip ? ['-p', tip] : [])], { input: msg }); fs.rmSync(ix, { force: true });
  for (let k = 0; ; k++) { try { git(['push', '-q', REMOTE, `${c}:refs/heads/${b}`]); break; } catch (e) { if (k >= 4) throw e; log('push failed, again in', 2 ** (k + 1), 's:', String(e.stderr || e).trim().split('\n').pop()); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000 * 2 ** k); } } return c;
}
// ---- shares: the sessions of the whole film, longest first to whoever has least to do; inside a share in film order
export function shares(L, N) {
  const S = CAM.sessions(L, (s) => [[0, s.frames - 1]]).map((q, i) => ({ ...q, i, cost: START_S + q.r * COPY_S * (6.4e5 + L.size[0] * L.size[1]) / (6.4e5 + 2560 * 1440) })); const W = Array.from({ length: N }, (_, k) => ({ k: k + 1, cost: 0, S: [] }));
  for (const q of [...S].sort((a, b) => b.cost - a.cost || a.i - b.i)) { const w = W.reduce((a, b) => b.cost < a.cost ? b : a); w.S.push(q); w.cost += q.cost; } for (const w of W) w.S.sort((a, b) => a.i - b.i); return W;
}
const missing = (L, s) => { const out = []; let p = 0; for (const [a, b] of covered(L, s)) { if (a > p) out.push([p, a - 1]); p = Math.max(p, b + 1); } if (p < s.frames) out.push([p, s.frames - 1]); return out; };
const both = (A, B) => A.flatMap(([a, b]) => B.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([x, y]) => x <= y)).sort((x, y) => x[0] - y[0]);
const rangesOf = (w, s) => w.S.flatMap(q => q.chunks).filter(c => c.shot === s.id).map(c => [c.a, c.b]);
const name = (c) => `${c.shot}_${String(c.a).padStart(4, '0')}_${String(c.b).padStart(4, '0')}`;
const complete = (L) => fs.readdirSync(L.dir).filter(f => /_\d{4,}_\d{4,}\.json$/.test(f) && ['mp4', 'jsonl'].every(x => fs.existsSync(path.join(L.dir, f.replace(/json$/, x))))).flatMap(f => ['json', 'jsonl', 'mp4'].map(x => f.replace(/json$/, x)));

async function work(L, B, N, K) {
  const w = shares(L, N)[K - 1], branch = `${B}-w${K}`; let tip = fetchTip(branch); if (tip) log('already on', branch + ':', save(tip, L.dir), 'files taken over'); log(`worker ${K} of ${N}: ${w.S.length} sessions, about ${(w.cost / 3600).toFixed(1)} h`);
  const film = process.env.FARM_SESSION || path.join(HERE, 'film.mjs'); let bad = 0;
  const send = () => { const there = new Set(listTip(tip).map(f => f.name)), F = complete(L).filter(f => !there.has(f)); if (F.length) { tip = push(branch, tip, F.map(f => [f, path.join(L.dir, f)]), `Film parts: ${F.filter(f => f.endsWith('.mp4')).map(f => f.slice(0, -4)).join(' ')}`); log('pushed', F.length, 'files'); } return F.length; };
  for (;;) {
    send(); const Q = CAM.sessions(L, (s) => both(missing(L, s), rangesOf(w, s))); if (!Q.length) { log('complete: every frame of this share is on', branch); return 0; }
    const st = fs.statfsSync(L.dir); if (st.bavail * st.bsize < 5e9) { log('less than 5 GB of disk left'); return 5; }
    const q = Q[0]; log(`${Q.length} sessions left; next ${q.chunks.map(name).join(' ')} (${q.r} copies)`); const before = complete(L).length, t0 = Date.now();
    const c = await underLock(film, ['session', ...passOn(), '--chunks', q.chunks.map(c => `${c.shot}:${c.a}:${c.b}`).join(',')], { lock: 'none', log: path.join(L.out, `log_farm_${K}.txt`), screen: `${Math.max(1280, L.size[0])}x${Math.max(720, L.size[1])}x24` });
    const got = complete(L).length - before; log(`session exit ${c}, ${got / 3} chunks, ${((Date.now() - t0) / 60000).toFixed(1)} min`); if (got) bad = 0; else if (++bad >= 3) { log('three sessions in a row without a chunk: see', path.join(L.out, `log_farm_${K}.txt`)); return 3; }
  }
}
function count(L, names) { const by = {}; for (const f of names) { const m = /^(.+)_(\d{4,})_(\d{4,})\.mp4$/.exec(f); if (m) (by[m[1]] ||= []).push([+m[2], +m[3]]); } let n = 0; for (const s of L.shots) { let p = 0; for (const [a, b] of (by[s.id] || []).sort((x, y) => x[0] - y[0])) { n += Math.max(0, b + 1 - Math.max(a, p)); p = Math.max(p, b + 1); } } return n; }

async function main() {
  const B = opt('to'), N = +opt('workers', 1), K = +opt('worker', 0);
  if (cmd === 'pack' && !process.env.FARM_ANY_MERGE) {              // no film is handed out while a finished fix is missing (../check_merged.py); FARM_ANY_MERGE=1 for trials only
    try { execFileSync('python3', [path.join(HERE, '../check_merged.py')], { cwd: ROOT, stdio: 'inherit' }); } catch { throw new Error('a finished fix is missing in this version: merge it first'); }
  }
  if (cmd === 'pack') { const L = setup(false); const F = INPUTS.filter(f => fs.existsSync(path.join(L.out, f))); if (!F.includes('ev.json')) log('no ev.json: every shot needs its own "ev"'); const c = push(`${B}-in`, fetchTip(`${B}-in`), F.map(f => [f, path.join(L.out, f)]), 'Film inputs: probe, exposures, site model'); log(`${B}-in`, c.slice(0, 9), F.join(' ')); return; }
  if (cmd === 'work' && !fs.existsSync(path.join(path.resolve(opt('out')), 'probe.bin'))) { fs.mkdirSync(path.resolve(opt('out')), { recursive: true }); const c = fetchTip(`${B}-in`); if (!c) throw new Error(`no branch ${B}-in: run farm.mjs pack first`); log('inputs:', save(c, path.resolve(opt('out'))), 'files'); }
  const L = setup();
  if (cmd === 'list') { for (const w of shares(L, N)) log(`worker ${w.k}: ${w.S.length} sessions, ${w.S.reduce((a, q) => a + q.f, 0)} frames, ${w.S.reduce((a, q) => a + q.r, 0)} copies, about ${(w.cost / 3600).toFixed(1)} h: ${w.S.map(q => q.chunks.map(name).join('+')).join(' ')}`); return; }
  if (cmd === 'work') { if (!(K >= 1 && K <= N)) throw new Error('--worker 1..' + N); process.exitCode = await work(L, B, N, K); return; }
  if (cmd === 'status' || cmd === 'collect') { let all = 0; for (const w of shares(L, N)) { const c = fetchTip(`${B}-w${w.k}`), f = listTip(c), n = count(L, f.map(q => q.name)), want = w.S.reduce((a, q) => a + q.f, 0); all += n; log(`worker ${w.k}: ${n} of ${want} frames${c ? ', last push ' + text(['log', '-1', '--format=%cI', c]) : ', nothing yet'}, ${(f.reduce((a, q) => a + q.size, 0) / 1e6).toFixed(0)} MB`); if (cmd === 'collect' && c) save(c, L.dir); }
    log(`${all} of ${L.frames} frames`); if (cmd === 'collect') { const M = L.shots.flatMap(s => missing(L, s).map(([a, b]) => `${s.id}:${a}-${b}`)); log(M.length ? 'still missing: ' + M.join(' ') : 'every frame is here: run verify.mjs'); process.exitCode = M.length ? 4 : 0; } return; }
  throw new Error('unknown command ' + cmd);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(path.join(HERE, 'farm.mjs'))) main().catch(e => { console.error(String(e && e.stack || e)); process.exit(2); });
