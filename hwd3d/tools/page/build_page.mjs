// Builds the shareable page of Hayward Live 3D: a self-contained static site in out/page/ (gitignored), for the host of docs/phase6_page.md section 1.
//
//   node tools/page/build_page.mjs [--out=out/page] [--pack=<hwd-pack/1 .json[.gz]>] [--window=weekend] [--all-models] [--keep-comments] [--head=<file>]
//
// What the host allows (docs/phase6_page.md section 1) decides the form: index.html is content only (the host wraps it in a document); js, css, json and images are
// served, .glb / .bin / .gz are not; no other server may be asked; 32 MB a file, 255 files and 64 MB a publish, 256 MB in all.
//  1. pack: tools/live/build_replay.py --pack <window> (type-only) unless --pack names one; refused unless EVERY record is type-only and the lookahead is 120 s. The page's
//     copy says "a Sunday in November 2026", carries no build date, no count of flagged aircraft and no pointer to the recording it was made from.
//  2. program: every module js/live/entry.js reaches (static imports, literal import()s), under the same paths; comments are taken out where TypeScript is installed
//     (globally or in the project; licence headers and data files stay), else copied as they are.
//  3. assets: every file js/aircraft/models.js MODELS (any file:// address in it) and, when it is there, js/aircraft/fleet_index.js FLEET name - so a new type needs no
//     change here - of the types that occur in the recorded hour (by their own designator, an ALIASES entry or the app's own choice, models.js fleetKey; --all-models: every type) - plus the ground photographs' index; binary files as base64 in parts of 3 MB. tools/page/boot.js answers the app's fetch() from them.
//  4. index.html (with the lines of --head, default out/page_work/head.html when it is there: tags the host wants after the title), live.css, boot.js, assets/manifest.js, the data offered under ODbL as plain JSON.
//  5. checks: sizes and counts against the host's limits, syntax of every module, no file type the host refuses, and tools/page/check_ident.py: no registration, callsign or
//     address of the recorded window in any file. Any failure: exit code 1 and no publish plan.
//  6. out/page_work/publish.json: the publishes (index.html first; each <= 250 files and 60 MB) and the size table.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { indexHtml, aboutTop } from './page_text.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), HWD = path.resolve(HERE, '..', '..');
const opt = (k, d = null) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; }, flag = (k) => process.argv.includes('--' + k);
const OUT = path.resolve(HWD, opt('out', 'out/page')), WORK = path.join(HWD, 'out/page_work'), REL = (f) => path.relative(HWD, f).split(path.sep).join('/');
if (!REL(OUT).startsWith('out/')) throw new Error('--out must be under hwd3d/out/ (gitignored)');
const PLAN = path.join(WORK, path.basename(OUT) === 'page' ? 'publish.json' : `publish_${path.basename(OUT)}.json`);
const LIMIT = { file: 32e6, publishFiles: 250, publishBytes: 60e6, total: 256e6 }, PART = 3 * 768 * 1024;   // a part: 2.36 MB of data = 3.1 MB of text (a multiple of 3 bytes)
const WHEN = { weekend: 'a Sunday from noon to 1 pm in November 2026', weekday: 'a Monday from 1 to 2 pm in November 2026' };
const say = (...a) => console.log('[page]', ...a), mb = (b) => (b / 1e6).toFixed(2) + ' MB', files = new Map();   // published path -> { bytes, group }
const put = (rel, data, group) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); files.set(rel, { bytes: fs.statSync(f).size, group }); };
const js = (s) => JSON.stringify(s).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// ---------------------------------------------------------------- 1 pack
function readPack() {
  const win = opt('window', 'weekend'); if (!WHEN[win]) throw new Error('--window is one of ' + Object.keys(WHEN).join(', ') + ' (the two presets of tools/live/build_replay.py)'); let f = opt('pack') && path.resolve(HWD, opt('pack'));
  if (!f) { const d = path.join(WORK, 'pack'); execFileSync('python3', ['-B', 'tools/live/build_replay.py', '--pack', win, '--out', d], { cwd: HWD, stdio: ['ignore', 'ignore', 'inherit'] }); f = path.join(d, `pack_${win}.json.gz`); }
  const raw = fs.readFileSync(f), P = JSON.parse((raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw).toString('utf8')), bad = [];
  if (P.v !== 'hwd-pack/1') bad.push('not an hwd-pack/1'); if (!P.d1 || P.d1.ident !== 'type-only' || P.ident) bad.push('not type-only'); if (P.lookahead_s !== 120) bad.push(`lookahead ${P.lookahead_s} s, not 120`);
  const no = new Set(['flight', 'r', 'ownOp', 'year', 'squawk', 'dbFlags', '_mx', 'desc', 'hex']), types = {}, first = new Set(); let recs = 0;
  for (const e of P.events) for (const [k, ch] of e.p.d) { recs++; if (!/^x[0-9a-f]{8}$/.test(k)) bad.push('a key that is not opaque'); if (!first.has(k)) { first.add(k); if (ch._masked !== 'type-only') bad.push('an aircraft that is not masked'); }
    for (const q in ch) if (no.has(q)) bad.push('field ' + q); if (ch.t) (types[ch.t] ||= new Set()).add(k); }
  if (bad.length) throw new Error('pack refused: ' + [...new Set(bad)].slice(0, 6).join('; '));
  const when = WHEN[P.name] || 'one hour in November 2026'; if (!P.metar.length) say('WARNING: the pack carries no weather report');
  const page = { v: P.v, name: 'recorded hour', desc: when, licence: P.licence, attribution: P.attribution, attribution_map: P.attribution_map, source: { provider: 'adsb.lol' }, from: P.from, until: P.until, lookahead_s: P.lookahead_s, center: P.center, filter: P.filter,
    d1: { ident: 'type-only', note: 'every aircraft by type only; the keys are random per build' }, ident: null, sampling: P.sampling, holes_note: P.holes_note, events: P.events, metar: P.metar };
  say(`pack: ${P.events.length} payloads, ${recs} records, ${first.size} aircraft, ${P.metar.length} weather reports, type-only`);
  return { text: JSON.stringify(page), src: f, when, window: P.window, types: Object.fromEntries(Object.entries(types).map(([t, s]) => [t, s.size])), lookaheadS: P.lookahead_s, aircraft: first.size };
}
// ---------------------------------------------------------------- 2 program
function modules(entry) {
  const seen = new Map(), walk = (rel) => {
    if (seen.has(rel)) return; const src = rel === 'out/replay/replay_shim.js' ? 'tools/live/replay_shim.js' : rel, f = path.join(HWD, src); if (!fs.existsSync(f)) throw new Error('module not found: ' + rel);
    const s = fs.readFileSync(f, 'utf8'); seen.set(rel, { src, s });
    if (rel.startsWith('data/')) return;
    const code = s.replace(/^\s*\/\/.*$/gm, ''), at = [];
    for (const m of code.matchAll(/^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/gm)) at.push(m[1]); for (const m of code.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)) at.push(m[1]); for (const m of code.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)) at.push(m[1]);
    for (const a of at) if (/^\.\.?\//.test(a)) walk(path.posix.normalize(path.posix.join(path.posix.dirname(rel), a))); else throw new Error(`${rel} imports ${a}: not a relative module`);
  };
  walk(entry); walk('out/replay/replay_shim.js'); return seen;
}
function stripper() {
  if (flag('keep-comments')) return null; const req = createRequire(import.meta.url);
  for (const p of ['typescript', '/opt/node22/lib/node_modules/typescript', ...(() => { try { return [path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'typescript')]; } catch (e) { return []; } })()]) try { return req(p); } catch (e) { }
  say('WARNING: TypeScript not found - comments stay in the published program'); return null;
}
// ---------------------------------------------------------------- 3 assets
async function assets(inPack) {
  const A = new Map(), names = [], add = (f, model) => { const rel = REL(f); if (rel.startsWith('..') || !fs.existsSync(f)) throw new Error('asset not found: ' + rel); A.set(rel, { model: !!model }); };
  const { MODELS, fleetKey } = await import(pathToFileURL(path.join(HWD, 'js/aircraft/models.js')).href);
  const urls = (o, d = 0) => typeof o === 'string' ? (o.startsWith('file://') ? [fileURLToPath(o)] : []) : o && typeof o === 'object' && d < 4 ? Object.values(o).flatMap(v => urls(v, d + 1)) : [];
  const ix = path.join(HWD, 'js/aircraft/fleet_index.js'), { FLEET = {}, ALIASES = {} } = fs.existsSync(ix) ? await import(pathToFileURL(ix).href) : {}, left = [];
  const flown = new Set(Object.keys(inPack).flatMap(t => [t, ALIASES[t], fleetKey ? fleetKey(t) : null])), wanted = (t) => flag('all-models') || flown.has(t) || (left.push(t), false);
  for (const [t, e] of Object.entries(MODELS)) { const u = urls(e); if (!u.length || !wanted(t)) continue; names.push(t); for (const f of u) add(f, /\.glb$/.test(f)); }
  for (const [t, e] of Object.entries(FLEET)) { if (names.includes(t) || !wanted(t)) continue; const f = path.join(HWD, 'js/aircraft/models/fleet', e.file); add(f, true); const m = f.replace(/\.glb$/, '_meta.json'); if (fs.existsSync(m)) add(m, false); names.push(t); }
  if (left.length) say(`models left out, no such aircraft in the recorded hour: ${[...new Set(left)].join(', ')}`);
  const tex = path.join(HWD, 'js/world/tex'), N = JSON.parse(fs.readFileSync(path.join(tex, 'naip2024.json'), 'utf8')), { QUALITY } = await qualityOf(); add(path.join(tex, 'naip2024.json'), false);
  return { A, names, nice: names.map(n => NICE[n] || (FLEET[n] && FLEET[n].name) || n), images: ['js/world/tex/' + N.levels[QUALITY.naip].file, 'js/world/tex/' + (QUALITY.region === '16m' ? N.region.file_16m : N.region.file)] };
}
async function qualityOf() { const s = fs.readFileSync(path.join(HWD, 'js/live/world.js'), 'utf8'), m = /high:\s*\{[^}]*naip:\s*'([^']+)'[^}]*region:\s*'([^']+)'/.exec(s); if (!m) throw new Error('js/live/world.js QUALITY.high not understood'); return { QUALITY: { naip: m[1], region: m[2] } }; }
const NICE = { PC12: 'PC-12', SF50: 'SF50' };

async function main() {
  fs.mkdirSync(WORK, { recursive: true }); fs.rmSync(OUT, { recursive: true, force: true }); fs.rmSync(PLAN, { force: true });
  const P = readPack(), M = modules('js/live/entry.js'), ts = stripper(), ASSETS = {};
  for (const [rel, { s }] of M) {
    let t = s; if (ts && !rel.startsWith('data/')) {
      const r = ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, removeComments: true, newLine: ts.NewLineKind.LineFeed }, fileName: rel.replace(/\.js$/, '.mjs') });
      const head = /^(?:\s*\/\/.*\n|\s*\/\*[\s\S]*?\*\/\s*\n)+/.exec(s); t = (head && /copyright/i.test(head[0]) ? head[0] : '') + r.outputText.replace(/\n\/\/# sourceMappingURL=.*$/, '\n');
    }
    put(rel, t, rel.startsWith('data/') ? 'airport data' : 'program');
  }
  put('live.css', ts ? fs.readFileSync(path.join(HWD, 'live.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*\n+/g, '\n') : fs.readFileSync(path.join(HWD, 'live.css')), 'program');
  const { A, names, nice, images } = await assets(P.types), TYPE = { '.json': 'application/json', '.glb': 'model/gltf-binary' };
  for (const [rel, { model }] of [...A].sort((a, b) => a[0].localeCompare(b[0]))) {
    const f = path.join(HWD, rel), b = fs.readFileSync(f), base = 'assets/' + rel.replace(/^js\/(aircraft\/models|world)\//, '').replace(/[^\w.]+/g, '-'), group = model ? 'aircraft models' : 'indexes', type = TYPE[path.extname(f)] || 'application/octet-stream';
    if (path.extname(f) === '.json') { put(base + '.js', `export default ${js(JSON.stringify(JSON.parse(b.toString('utf8'))))};\n`, group); ASSETS[rel] = { type, text: 1, parts: [{ f: base + '.js' }] }; continue; }
    const parts = []; for (let i = 0; i < b.length; i += PART) { const c = b.subarray(i, i + PART), n = `${base}.${parts.length + 1}.js`; put(n, `export default '${c.toString('base64')}';\n`, group); parts.push({ f: n, n: c.length }); }
    ASSETS[rel] = { type, bytes: b.length, ...(model ? { model: 1 } : {}), parts };
  }
  for (const r of images) put(r, fs.readFileSync(path.join(HWD, r)), 'ground photographs');
  const packName = 'out/replay/pack.json'; put('assets/pack.js', `export default ${js(P.text)};\n`, 'recorded traffic'); ASSETS[packName] = { type: 'application/json', text: 1, parts: [{ f: 'assets/pack.js' }] };
  const offer = { pack: 'data/recorded_hour.json', airport: 'data/hwd_airport.json', graph: 'data/hwd_taxigraph.json' }; put(offer.pack, P.text, 'data offered under ODbL (not loaded by the page)');
  for (const k of ['airport', 'graph']) put(offer[k], fs.readFileSync(path.join(HWD, offer[k])), 'data offered under ODbL (not loaded by the page)');
  const code = [...M.keys()].filter(f => f !== 'out/replay/replay_shim.js');
  const page = { pack: packName, code, about: aboutTop({ when: P.when, names: nice, files: offer, lookaheadS: P.lookaheadS }) };
  put('assets/manifest.js', `// written by tools/page/build_page.mjs\nexport const PAGE = ${js(page)};\nexport const ASSETS = ${js(ASSETS)};\n`, 'program');
  let boot = fs.readFileSync(path.join(HERE, 'boot.js'), 'utf8'); if (ts) boot = ts.transpileModule(boot, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, removeComments: true }, fileName: 'boot.mjs' }).outputText; put('boot.js', boot, 'program');
  const hf = path.resolve(HWD, opt('head', 'out/page_work/head.html')); put('index.html', indexHtml({ head: fs.existsSync(hf) ? fs.readFileSync(hf, 'utf8').trim() + '\n' : '', css: 'live.css', preload: ['boot.js', 'assets/manifest.js', ...code, 'out/replay/replay_shim.js', 'assets/pack.js'] }), 'program');

  // ---------------------------------------------------------------- checks
  const bad = [], total = [...files.values()].reduce((a, f) => a + f.bytes, 0), OKTYPE = /\.(js|css|json|png|jpg|webp|svg|woff2|html)$/;
  for (const [f, { bytes }] of files) { if (bytes > LIMIT.file) bad.push(`${f}: ${mb(bytes)} > ${mb(LIMIT.file)}`); if (!OKTYPE.test(f)) bad.push(f + ': a file type the host does not serve'); if (/\.js$/.test(f) && !/^assets\/.*\.\d+\.js$/.test(f)) { const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(path.join(OUT, f)) }); if (r.status) bad.push(`${f}: ${String(r.stderr).split('\n')[4] || 'syntax'}`); } }
  if (total > LIMIT.total) bad.push(`${mb(total)} in all > ${mb(LIMIT.total)}`);
  const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8'); if (/<!doctype|<html|<head|<body/i.test(html)) bad.push('index.html must be content only');
  const id = spawnSync('python3', ['-B', path.join(HERE, 'check_ident.py'), OUT, '--from', String(P.window.from), '--until', String(P.window.until)], { encoding: 'utf8' }); process.stdout.write(id.stdout); if (id.status) { bad.push('identity check failed'); process.stderr.write(id.stderr); }

  // ---------------------------------------------------------------- table and publish plan
  const G = {}; for (const { bytes, group } of files.values()) { const g = G[group] ||= { files: 0, bytes: 0 }; g.files++; g.bytes += bytes; }
  for (const [g, v] of Object.entries(G)) say(`${g.padEnd(48)} ${String(v.files).padStart(4)} files ${mb(v.bytes).padStart(10)}`); say(`${'total'.padEnd(48)} ${String(files.size).padStart(4)} files ${mb(total).padStart(10)}`);
  const present = Object.entries(P.types).filter(([t]) => names.includes(t)); say(`detailed models: ${names.join(', ')}; in the recorded hour: ${present.map(([t, n]) => `${t} x${n}`).join(', ') || 'none'} of ${P.aircraft} aircraft`);
  if (bad.length) { for (const b of bad) say('FAILED', b); process.exit(1); }
  const order = [...files.keys()].filter(f => f !== 'index.html').sort((a, b) => (files.get(a).group === 'aircraft models') - (files.get(b).group === 'aircraft models')), pub = []; let cur = null;
  for (const f of order) { const n = files.get(f).bytes; if (!cur || cur.files.length >= LIMIT.publishFiles || cur.bytes + n > LIMIT.publishBytes) pub.push(cur = { files: [], bytes: files.get('index.html').bytes }); cur.files.push(f); cur.bytes += n; }
  fs.writeFileSync(PLAN, JSON.stringify({ title: 'Hayward Live 3D', root: OUT, page: 'index.html', total, publishes: pub, sizes: G }, null, 1)); say(`publish plan: ${pub.map((p, i) => `${i + 1}) index.html + ${p.files.length} files, ${mb(p.bytes)}`).join('  ')} -> ${REL(PLAN)}`);
}
await main();
