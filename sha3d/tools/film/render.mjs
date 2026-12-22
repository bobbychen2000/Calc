// SHA Live 3D film recorder: renders a whole shot list, one browser after the other, and joins the pieces of every shot.
//   node tools/film/render.mjs <list.json> --out <dir> [--piece 144] [--jobs 1] [--queue <command>] [--tries 3] [every option of record.mjs]
// Pieces: at most --piece frames per browser (short shots share one, long shots are cut). What is complete is not drawn again, so the same command goes
// on where a stopped one left off; --keep draws everything again. A piece belongs to one version of its shot: <dir>/state.json holds a hash of the shot, of the
// options and of the stored day, and a shot that has changed is drawn anew (its old pieces are deleted). A change of the app's code is not
// noticed: --keep. One status line per piece on the screen and in <dir>/status.log.
// Result: <dir>/<shot>.mp4 and <shot>.jsonl for every shot, and <dir>/film.txt, the list of them in order for ffmpeg -f concat (tools/film/assemble.py adds
// music and titles). --queue: the command put before every browser ("gl.sh": a waiting line shared with others). --rough <file.mp4>: also joins all shots.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawn, execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { args } from './record.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), o = args(process.argv.slice(2)); if (!o._[0] || !o.out) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); process.exit(2); }
const listFile = path.resolve(o._[0]), list = JSON.parse(fs.readFileSync(listFile, 'utf8')), out = path.resolve(o.out), fps = +(o.fps || (o.draft ? 8 : list.film.fps || 24)), max = +(o.piece || (o.draft ? 400 : 144)), MINE = ['_', 'out', 'piece', 'jobs', 'queue', 'tries', 'rough', 'shots', 'frames', 'keep', 'verbose', 'profile'];
fs.mkdirSync(out, { recursive: true }); const stamp = () => new Date().toISOString().slice(11, 19), say = (m) => { const l = `${stamp()} ${m}`; console.log(l); fs.appendFileSync(path.join(out, 'status.log'), l + '\n'); };
const opts = Object.fromEntries(Object.entries(o).filter(([k]) => !MINE.includes(k))), hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 12), stateFile = path.join(out, 'state.json'), state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {}, only = o.shots ? String(o.shots).split(',') : null;
const dayHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(HERE, `../../data/sha_sim_days/${list.film.day}.json`))).digest('hex').slice(0, 12);   // (a day that was built anew moves the aircraft)
// the shots, their pieces, what is still missing
const F = []; { let t = 0; for (const s of list.shots) { F.push({ s, id: s.id, frame0: Math.round(t * fps), frames: Math.round(s.dur * fps) }); t += +s.dur; } }
const pad = (n) => String(n).padStart(4, '0'), piece = (f, a, b) => path.join(out, `${f.id}.${pad(a)}-${pad(b)}`), have = (p) => fs.existsSync(p + '.mp4') && fs.existsSync(p + '.jsonl');
for (const f of F) {
  const { label, note, what, ...drawn } = f.s, h = hash([dayHash, list.film.hero, opts, drawn]); f.pieces = []; const n = Math.ceil(f.frames / max); for (let i = 0; i < n; i++) f.pieces.push([Math.floor(i * f.frames / n), Math.floor((i + 1) * f.frames / n) - 1]);
  if (state[f.id] !== h || o.keep && (!only || only.includes(f.id))) { for (const x of fs.readdirSync(out)) if (x.startsWith(f.id + '.') && /^\.(\d{4}-\d{4}\.)?(mp4|jsonl|mp4\.part)$/.test(x.slice(f.id.length))) fs.unlinkSync(path.join(out, x)); state[f.id] = h; }
}
fs.writeFileSync(stateFile, JSON.stringify(state, null, 1));
const todo = []; for (const f of F) if ((!only || only.includes(f.id)) && !fs.existsSync(path.join(out, f.id + '.mp4'))) for (const [a, b] of f.pieces) if (!have(piece(f, a, b))) todo.push({ f, a, b });
// browsers: neighbouring pieces together up to `max` frames
const runs = []; for (const p of todo) { const r = runs[runs.length - 1], n = p.b - p.a + 1; if (r && r.n + n <= max && r.L[r.L.length - 1].f.frame0 + r.L[r.L.length - 1].b + 1 === p.f.frame0 + p.a) { r.L.push(p); r.n += n; } else runs.push({ L: [p], n }); }
const total = F.reduce((a, f) => a + f.frames, 0); say(`${F.length} shots, ${total} frames; to draw: ${todo.reduce((a, p) => a + p.b - p.a + 1, 0)} frames in ${runs.length} browsers`);
function browser(r, i) {
  const a = [path.join(HERE, 'record.mjs'), listFile, '--out', out, '--shots', [...new Set(r.L.map(p => p.f.id))].join(','), '--frames', `${r.L[0].f.frame0 + r.L[0].a}-${r.L[r.L.length - 1].f.frame0 + r.L[r.L.length - 1].b}`]; for (const [k, v] of Object.entries(opts)) { a.push('--' + k); if (v !== true) a.push(String(v)); }
  const q = o.queue ? String(o.queue).split(' ') : [], cmd = [...q, process.execPath, ...a], log = fs.openSync(path.join(out, `run_${pad(i)}.log`), 'a');
  return new Promise(res => { const p = spawn(cmd[0], cmd.slice(1), { stdio: ['ignore', log, log] }); p.on('error', (e) => { fs.closeSync(log); res(String(e)); }); p.on('close', c => { fs.closeSync(log); res(c); }); });
}
let bad = 0, next = 0; const tries = +(o.tries || 3);
async function worker() { while (next < runs.length) { const i = next++, r = runs[i], what = r.L.map(p => `${p.f.id} ${p.a}-${p.b}`).join(', '); let ok = false; for (let k = 1; k <= tries && !ok; k++) { const t0 = Date.now(), c = await browser(r, i), left = r.L.filter(p => !have(piece(p.f, p.a, p.b))); ok = !left.length; const s = (Date.now() - t0) / 1000; say(`${ok ? 'done ' : 'FAILED'} browser ${i + 1}/${runs.length}: ${what}  ${r.n} frames, ${s.toFixed(0)} s (${(s / r.n).toFixed(2)} s a frame with start and waiting)${ok ? '' : `, exit ${c}, try ${k} of ${tries}, see run_${pad(i)}.log`}`); } if (!ok) bad++; } }
await Promise.all(Array.from({ length: +(o.jobs || 1) }, worker));
// every shot in one file (the pieces have the same encoder settings: joined without loss)
const join = (parts, to) => { const l = to + '.txt'; fs.writeFileSync(l, parts.map(p => `file '${p}'`).join('\n') + '\n'); execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', l, '-c', 'copy', '-movflags', '+faststart', '-f', 'mp4', to + '.part']); fs.renameSync(to + '.part', to); fs.unlinkSync(l); };
for (const f of F) { const to = path.join(out, f.id + '.mp4'); if (fs.existsSync(to) || !f.pieces.every(([a, b]) => have(piece(f, a, b)))) continue; join(f.pieces.map(([a, b]) => piece(f, a, b) + '.mp4'), to); }
// the rows of every shot, with the frame's place in the film as the list is now (a shot is not drawn again because another one before it got longer)
for (const f of F) if (f.pieces.every(([a, b]) => have(piece(f, a, b)))) fs.writeFileSync(path.join(out, f.id + '.jsonl'), f.pieces.map(([a, b]) => fs.readFileSync(piece(f, a, b) + '.jsonl', 'utf8').trim()).join('\n').split('\n').map(l => { const r = JSON.parse(l); r.film = f.frame0 + r.frame; return JSON.stringify(r); }).join('\n') + '\n');
const ready = F.filter(f => fs.existsSync(path.join(out, f.id + '.mp4'))); fs.writeFileSync(path.join(out, 'film.txt'), ready.map(f => `file '${path.join(out, f.id + '.mp4')}'`).join('\n') + '\n'); if (o.rough && ready.length) join(ready.map(f => path.join(out, f.id + '.mp4')), path.resolve(o.rough));
say(`${ready.length} of ${F.length} shots are ready${bad ? `; ${bad} browsers failed` : ''}`); process.exit(bad ? 1 : 0);
