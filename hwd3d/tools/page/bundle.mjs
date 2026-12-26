// One page that holds everything: the 3-D airport exactly as tested (out/page) and the finished films, behind a start page (hub.html). -> out/bundle/site + out/bundle/publish.json
//   node tools/page/bundle.mjs [--page=out/page]
// Nothing is built or rendered again: the airport's files are copied as they are, only its index.html is called airport.html, and each film is split without encoding it anew (split_film.py proves that
// the pieces give the same file again). The films and three pictures of the start page show recorded flights and are never committed.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const HWD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), at = (...a) => path.join(HWD, ...a), opt = (k, d) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const PAGE = at(opt('page', 'out/page')), SITE = at('out/bundle/site'), MIB = 1048576;
const FILMS = { 'sf50-takeoff': { src: 'out/video/S/sf50_takeoff.mp4', still: 121.333, crop: '1600:900:600:280' }, 'pc12-landing': { src: 'out/video/P/pc12_landing.mp4', still: 53.333, crop: '1600:900:760:290' } }, HERO = 'out/owner/final/3_28L_final_evening.jpg';
const files = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(d, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort(), sha = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
fs.rmSync(SITE, { recursive: true, force: true }); fs.cpSync(PAGE, SITE, { recursive: true }); fs.renameSync(path.join(SITE, 'index.html'), path.join(SITE, 'airport.html')); fs.mkdirSync(path.join(SITE, 'start'));
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]), M = {}, clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
for (const [id, F] of Object.entries(FILMS)) { const d = path.join(SITE, 'films', id); process.stdout.write(execFileSync('python3', ['-I', at('tools/page/split_film.py'), at(F.src), d])); M[id] = JSON.parse(fs.readFileSync(path.join(d, 'pieces.json'), 'utf8')); fs.rmSync(path.join(d, 'pieces.json'));
  ff('-ss', String(F.still), '-i', at(F.src), '-frames:v', '1', '-vf', `crop=${F.crop}`, '-q:v', '3', path.join(SITE, 'start', id + '.jpg')); }   // (the part of the picture without clock and captions)
ff('-i', at(HERO), '-q:v', '3', path.join(SITE, 'start/airport.jpg'));
// One version of the page holds 256 MiB at most: pieces already uploaded to the artifact as assets (out/bundle/assets.json: file -> { id, sha256 } as the upload answered) are asked for there and are no files of the page.
const UP = at('out/bundle/assets.json'), up = fs.existsSync(UP) ? JSON.parse(fs.readFileSync(UP, 'utf8')) : {}, BLOB = at('out/bundle/assets'), bad = []; fs.rmSync(BLOB, { recursive: true, force: true }); fs.mkdirSync(BLOB, { recursive: true });
for (const [f, a] of Object.entries(up)) { const g = path.join(SITE, f); if (!fs.existsSync(g) || sha(g) !== a.sha256) { bad.push(f + ': the asset is not this piece'); continue; } fs.renameSync(g, path.join(BLOB, a.id + '.mp4')); const [, id, n] = f.split('/'); M[id].parts.find(p => p.f === n).at = '/_blob/' + a.id; }
const web = Object.fromEntries(Object.entries(M).map(([k, { bytes, head, parts }]) => [k, { bytes, head, parts }]));
fs.writeFileSync(path.join(SITE, 'index.html'), fs.readFileSync(at('tools/page/hub.html'), 'utf8').replace('%SF50%', () => clock(M['sf50-takeoff'].seconds)).replace('%PC12%', () => clock(M['pc12-landing'].seconds)).replace('%FILMS%', () => JSON.stringify(web)));
for (const f of files(PAGE)) { const g = f === 'index.html' ? 'airport.html' : f; if (sha(path.join(PAGE, f)) !== sha(path.join(SITE, g))) bad.push('not the tested file: ' + g); }
const L = files(SITE).map(f => ({ as: f, path: path.join(SITE, f), bytes: fs.statSync(path.join(SITE, f)).size })); for (const f of L) if (f.bytes > 32 * MIB) bad.push(`${f.as}: more than 32 MiB`);
if (L.reduce((s, f) => s + f.bytes, 0) > 256 * MIB) console.log('more than 256 MiB: upload some of the film pieces as assets and list them in out/bundle/assets.json');
if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
const big = L.filter(f => f.as.startsWith('films/')), publishes = [L.filter(f => !f.as.startsWith('films/'))]; for (const f of big) { let q = publishes.at(-1); if (publishes.length === 1 || q.reduce((s, x) => s + x.bytes, 0) + f.bytes > 62 * MIB) publishes.push(q = []); q.push(f); }
fs.writeFileSync(at('out/bundle/publish.json'), JSON.stringify({ title: 'Hayward Live 3D: airport and films', files: L.length, bytes: L.reduce((s, f) => s + f.bytes, 0), films: Object.fromEntries(Object.entries(M).map(([k, v]) => [k, v.sha256])), publishes }, null, 1));
console.log(`${L.length} files, ${(L.reduce((s, f) => s + f.bytes, 0) / 1e6).toFixed(1)} MB in ${publishes.length} publishes: ${publishes.map(p => `${p.length} files ${(p.reduce((s, f) => s + f.bytes, 0) / MIB).toFixed(1)} MiB`).join(', ')}`);
