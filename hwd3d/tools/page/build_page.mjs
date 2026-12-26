// Builds the shareable page of Hayward Live 3D: a self-contained static site in out/page/ (gitignored), for the host of docs/phase6_page.md section 1.
//
//   node tools/page/build_page.mjs [--out=out/page] [--pack=<hwd-pack/1 .json[.gz]>] [--window=weekend] [--all-models] [--keep-comments]
//
// What the host allows (docs/phase6_page.md section 1) decides the form: index.html is one complete document; js, css, json and images are
// served, .glb / .bin / .gz are not; no other server may be asked; 32 MiB a file; 256 files and 64 MiB in one publish.
//  1. pack: tools/live/build_replay.py --pack <window> --flagged-types class (type-only) unless --pack names one; refused unless EVERY record is type-only, the types that
//     only privacy-flagged aircraft flew are given as classes, and the lookahead is 120 s. The page's copy says "a Sunday in November 2026", carries no build date, no
//     count of flagged aircraft and no pointer to the recording it was made from.
//  2. program: every module js/live/entry.js reaches (static imports, literal import()s), under the same paths; comments are taken out where TypeScript is installed
//     (globally or in the project), else copied as they are. A header that names a copyright or a licence stays whole, and the build fails if one is lost.
//     The airport data set goes in without the aircraft types that were seen at its parking spots.
//  3. assets: every file js/aircraft/models.js MODELS (any file:// address in it) and, when it is there, js/aircraft/fleet_index.js FLEET name - so a new type needs no
//     change here - of the types that come into the picture in the recorded hour (within 5 NM and 3,000 ft; by their own designator, an ALIASES entry or the app's own choice, models.js fleetKey; --all-models: every type) - plus js/world/tex/pictures.json, the index of the ground pictures, and every picture it names; binary files as base64 in parts of 3 MB. tools/page/boot.js answers the app's fetch() from them.
//  4. index.html (page_text.mjs, with the host's search text), live.css, boot.js, assets/manifest.js, the data offered under ODbL as plain JSON.
//  5. checks: the form of index.html, sizes and counts against the host's limits, syntax of every module, no file type and nothing embedded that the host refuses, no
//     working word of this project (branch names, the name of the notes file) in any file, every licence notice still there, and tools/page/check_ident.py:
//     no registration, callsign or address of the recorded window in any file, no type that only flagged aircraft flew. Any failure: exit code 1 and no publish plan.
//  6. out/page_work/publish.json: the publishes (index.html first; each within the host's limits), every file as { as: its served path, path: its absolute path }, the size
//     table and one sum over all files. Two builds of the same tree differ (random keys in the pack), so the build that is published is recognised by that sum:
//     node tools/page/build_page.mjs --sum   prints the sum of the files in out/page as they are now and builds nothing.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { indexHtml, aboutTop, TITLE, SEARCH, HOST_TAG } from './page_text.mjs';
import { isClass } from '../../js/live/replay_classes.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), HWD = path.resolve(HERE, '..', '..');
const opt = (k, d = null) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; }, flag = (k) => process.argv.includes('--' + k);
const OUT = path.resolve(HWD, opt('out', 'out/page')), WORK = path.join(HWD, 'out/page_work'), REL = (f) => path.relative(HWD, f).split(path.sep).join('/');
if (!REL(OUT).startsWith('out/')) throw new Error('--out must be under hwd3d/out/ (gitignored)');
const PLAN = path.join(WORK, path.basename(OUT) === 'page' ? 'publish.json' : `publish_${path.basename(OUT)}.json`);
const MIB = 1024 * 1024, LIMIT = { file: 32 * MIB, publishFiles: 256, publishBytes: 64 * MIB, dataUris: 100 }, PART = 3 * 768 * 1024;   // a part: 2.36 MB of data = 3.1 MB of text (a multiple of 3 bytes)
const WHEN = { weekend: 'a Sunday from noon to 1 pm in November 2026', weekday: 'a Monday from 1 to 2 pm in November 2026' };
const say = (...a) => console.log('[page]', ...a), mb = (b) => (b / 1e6).toFixed(2) + ' MB', files = new Map();   // published path -> { bytes, group }
const put = (rel, data, group) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); files.set(rel, { bytes: fs.statSync(f).size, group }); };
// one sum over a build: sha256 of the lines "sha256  path", sorted by path (the same as sha256sum over the sorted list of files, summed once more)
const sha = (b) => createHash('sha256').update(b).digest('hex'), sumOf = (dir) => sha(fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.relative(dir, path.join(e.parentPath, e.name)).split(path.sep).join('/')).sort().map(f => `${sha(fs.readFileSync(path.join(dir, f)))}  ${f}\n`).join(''));
const js = (s) => JSON.stringify(s).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// ---------------------------------------------------------------- 1 pack
function readPack() {
  const win = opt('window', 'weekend'); if (!WHEN[win]) throw new Error('--window is one of ' + Object.keys(WHEN).join(', ') + ' (the two presets of tools/live/build_replay.py)'); let f = opt('pack') && path.resolve(HWD, opt('pack'));
  if (!f) { const d = path.join(WORK, 'pack'); execFileSync('python3', ['-B', 'tools/live/build_replay.py', '--pack', win, '--flagged-types', 'class', '--out', d], { cwd: HWD, stdio: ['ignore', 'ignore', 'inherit'] }); f = path.join(d, `pack_${win}.json.gz`); }
  const raw = fs.readFileSync(f), P = JSON.parse((raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw).toString('utf8')), bad = [];
  if (P.v !== 'hwd-pack/1') bad.push('not an hwd-pack/1'); if (!P.d1 || P.d1.ident !== 'type-only' || P.ident) bad.push('not type-only'); if (P.lookahead_s !== 120) bad.push(`lookahead ${P.lookahead_s} s, not 120`);
  if (!P.d1 || P.d1.flagged_types !== 'class') bad.push('types that only flagged aircraft flew are not given as classes (build_replay.py --flagged-types class)');
  const no = new Set(['flight', 'r', 'ownOp', 'year', 'squawk', 'dbFlags', '_mx', 'desc', 'hex']), types = {}, first = new Set(), at = {}, seen = new Set(); let recs = 0;
  for (const e of P.events) for (const [k, ch] of e.p.d) { recs++; if (!/^x[0-9a-f]{8}$/.test(k)) bad.push('a key that is not opaque'); if (!first.has(k)) { first.add(k); if (ch._masked !== 'type-only') bad.push('an aircraft that is not masked'); }
    for (const q in ch) if (no.has(q)) bad.push('field ' + q); if (ch.t) { if (!/^[A-Z0-9]{2,4}$/.test(ch.t) && !isClass(ch.t)) bad.push('a type that is neither a designator nor a class of js/live/replay_classes.js'); (types[ch.t] ||= new Set()).add(k); } }
  // the types that come into the picture: the app draws up to 5 NM and 3,000 ft over the field, a tenth more once an aircraft is in view (js/live/traffic.js inView); here a little wider still
  for (const e of P.events) for (const [k, ch, gone] of e.p.d) { const a = Object.assign(at[k] ||= {}, ch); for (const q of gone || []) delete a[q]; if (!a.t || a.lat == null) continue;
    const r = Math.hypot((a.lon - P.center.lon) * Math.cos(a.lat * Math.PI / 180), a.lat - P.center.lat) * 60, alt = [a.alt_baro, a.alt_geom].filter(Number.isFinite); if (r <= 5.6 && (a.alt_baro === 'ground' || !alt.length || Math.min(...alt) <= 3900)) seen.add(a.t); }
  { const r = spawnSync(process.execPath, ['tools/ramp/clear_parked.mjs', '--check', f], { cwd: HWD, encoding: 'utf8' }); if (r.status) bad.push('the parked aircraft that its own aircraft need to be away are not worked out (node tools/ramp/clear_parked.mjs <pack>): ' + r.stdout.trim()); }
  if (bad.length) throw new Error('pack refused: ' + [...new Set(bad)].slice(0, 6).join('; '));
  const when = WHEN[P.name] || 'one hour in November 2026'; if (!P.metar.length) say('WARNING: the pack carries no weather report');
  const page = { v: P.v, name: 'recorded hour', desc: when, licence: P.licence, attribution: P.attribution, attribution_map: P.attribution_map, source: { provider: 'adsb.lol' }, from: P.from, until: P.until, lookahead_s: P.lookahead_s, center: P.center, filter: P.filter,
    d1: { ident: 'type-only', note: 'every aircraft by type only; a type flown in this hour, or in the part of the sky the page draws, only by aircraft with a privacy flag (LADD, PIA) is given as its class; the keys are random per build' }, ident: null, sampling: P.sampling, holes_note: P.holes_note, events: P.events, metar: P.metar, ...(P.parked ? { parked: P.parked } : {}) };
  say(`pack: ${P.events.length} payloads, ${recs} records, ${first.size} aircraft, ${P.metar.length} weather reports, type-only`);
  return { text: JSON.stringify(page), src: f, when, window: P.window, from: P.from * 1000, byClass: Object.keys(types).some(isClass), types: Object.fromEntries(Object.entries(types).map(([t, s]) => [t, s.size])), seen: [...seen], lookaheadS: P.lookahead_s, aircraft: first.size, parked: P.parked || null };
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
// a file's header: the comment at its top. A notice in it: a copyright, a licence, a database under the ODbL ("decision (c)" or a paragraph number is none)
const headerOf = (s) => (/^(?:\s*\/\/.*\n|\s*\/\*[\s\S]*?\*\/\s*\n)+/.exec(s) || [''])[0];
const OWNER = /[Cc]opyright|COPYRIGHT|©|\([cC]\) +(\d{4}|[A-Z])/, NOTICE = new RegExp(OWNER.source + '|ODbL|[Ll]icen[cs]e|LICENSE');
/** the lines of a source that must be in its published copy: the header's notices, and whoever is named as an owner anywhere in its comments */
const noticesOf = (s) => { const h = headerOf(s); return [...h.split('\n').filter(l => NOTICE.test(l)), ...s.slice(h.length).split('\n').filter(l => /^\s*(\/\/|\/?\*)/.test(l) && OWNER.test(l))].map(l => l.trim()); };
// The airport data set names the aircraft types that were seen at its parking spots, over days of recordings. The app does not read them, and beside the recorded hour they
// could give away a type that is shown by class: the page's copy, loaded and offered, goes without them and without the sizes taken from them
const SEEN = new Set(['types', 'observed_type_spans_m', 'observed_max_span_m', 'observed_src', 'observed_basis', 'max_type_span_m', 'planform', 'size.observed_max_span_m']);
function pageAirport() {
  const cut = (o) => { if (Array.isArray(o)) return o.map(cut); if (!o || typeof o !== 'object') return typeof o === 'string' ? o.replace(/largest adsb\.lol type seen here: [\d.]+ m; /, '') : o; return Object.fromEntries(Object.entries(o).filter(([k]) => !SEEN.has(k)).map(([k, v]) => [k, cut(v)])); };
  const A = JSON.parse(fs.readFileSync(path.join(HWD, 'data/hwd_airport.json'), 'utf8')); A.parking = cut(A.parking); A.parking_fields = cut(A.parking_fields); A.what += ' This copy: without the aircraft types seen at the parking spots and the sizes taken from them.';
  return JSON.stringify(A);
}
// ---------------------------------------------------------------- 3 assets
async function assets(inPack, out) {
  const A = new Map(), names = [], add = (f, model) => { const rel = REL(f); if (rel.startsWith('..') || !fs.existsSync(f)) throw new Error('asset not found: ' + rel); A.set(rel, { model: !!model }); };
  const { MODELS, fleetKey } = await import(pathToFileURL(path.join(HWD, 'js/aircraft/models.js')).href);
  const urls = (o, d = 0) => typeof o === 'string' ? (o.startsWith('file://') ? [fileURLToPath(o)] : []) : o && typeof o === 'object' && d < 4 ? Object.values(o).flatMap(v => urls(v, d + 1)) : [];
  const ix = path.join(HWD, 'js/aircraft/fleet_index.js'), { FLEET = {}, ALIASES = {} } = fs.existsSync(ix) ? await import(pathToFileURL(ix).href) : {}, left = [];
  const { PARKED } = await import(pathToFileURL(path.join(HWD, 'data/ramp/parked.js')).href), stand = PARKED.planes.filter(p => !(out || []).includes(p[0])).map(p => p[2]);   // the parked aircraft of the photograph that this hour shows (the page asks for a file when one is near enough to need it)
  const flown = new Set([...inPack, ...stand].flatMap(t => [t, ALIASES[t], fleetKey ? fleetKey(t) : null])), wanted = (t) => flag('all-models') || flown.has(t) || (left.push(t), false);
  for (const [t, e] of Object.entries(MODELS)) { const u = urls(e); if (!u.length || !wanted(t)) continue; names.push(t); for (const f of u) add(f, /\.glb$/.test(f)); }
  for (const [t, e] of Object.entries(FLEET)) { if (names.includes(t) || !wanted(t)) continue; const f = path.join(HWD, 'js/aircraft/models/fleet', e.file); add(f, true); const m = f.replace(/\.glb$/, '_meta.json'); if (fs.existsSync(m)) add(m, false); names.push(t); }
  if (left.length) say(`models left out, no such aircraft comes into the picture in the recorded hour or stands parked on the photograph: ${[...new Set(left)].join(', ')}`);
  const ix2 = path.join(HWD, PICS); add(ix2, false);
  return { A, names, nice: names.map(n => NICE[n] || (FLEET[n] && FLEET[n].name) || n), images: picturesOf(JSON.parse(fs.readFileSync(ix2, 'utf8'))) };
}
const PICS = 'js/world/tex/pictures.json';
/** every picture that the index names, wherever in it, as the app asks for it (js/live/airport.js: the address of the index + the name) */
const picturesOf = (o) => { const S = new Set(), walk = (v, k) => { if (typeof v === 'string') { if (/^[\w.-]+\.(webp|png|jpg)$/.test(v)) S.add(v); } else if (v && typeof v === 'object') for (const [q, w] of Object.entries(v)) walk(w, q); }; walk(o); return [...S].sort().map(f => path.posix.join(path.posix.dirname(PICS), f)); };
const NICE = { PC12: 'PC-12', SF50: 'SF50' };
// Data of the program that hold something of OpenStreetMap: offered under the ODbL at their own address, each with its line in the About sheet. Which they are is read from the head of the
// file (it names the ODbL); a file without its words here stops the build.
const OFFERED = {
  'data/ground/pavement.js': 'the pavement of the airport, measured on USDA photographs and the USGS laser survey, with some outlines of OpenStreetMap',
  'data/buildings/buildings.js': 'the buildings of the airport, measured; ids and names from OpenStreetMap',
  'data/buildings/town.js': 'the houses of the town on their outlines in OpenStreetMap, with heights and trees from the USGS laser survey',
  'data/signs/marks.js': 'the paint on the ground, measured; some lines were first found with OpenStreetMap',
  'data/signs/signs.js': 'the signs of the airport, measured; some are tied to holding positions of OpenStreetMap',
  'data/signs/lights.js': 'the lights of the airport, measured',
  'data/signs/street_lamps.js': 'street lamps, set at equal steps along the streets of OpenStreetMap',
  'data/ramp/ramp.js': 'fences and gates of OpenStreetMap, and the vehicles on the ramps',
  'js/aircraft/pave_naip.js': 'asphalt that OpenStreetMap does not map, read from USDA photographs next to it',
  'js/live/pave_gaps.js': 'gaps between the pieces of the mapped pavement, read from USDA photographs',
};
const link = (f) => `<a href="${f}" target="_blank" rel="noopener">${f}</a>`;

async function main() {
  fs.mkdirSync(WORK, { recursive: true }); fs.rmSync(OUT, { recursive: true, force: true }); fs.rmSync(PLAN, { force: true });
  const P = readPack(), M = modules('js/live/entry.js'), ts = stripper(), ASSETS = {}, bad = [], airport = pageAirport();
  for (const [rel, { s }] of M) {
    let t = s; if (rel === 'data/hwd_airport.js') t = `${headerOf(s)}\nexport const HWD_AIRPORT = ${airport};\n`; else if (ts && !rel.startsWith('data/')) {
      const r = ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, removeComments: true, newLine: ts.NewLineKind.LineFeed }, fileName: rel.replace(/\.js$/, '.mjs') });
      const head = headerOf(s); t = (NOTICE.test(head) ? head : '') + r.outputText.replace(/\n\/\/# sourceMappingURL=.*$/, '\n');
    }
    for (const l of noticesOf(s)) if (!t.includes(l)) bad.push(`${rel}: a licence notice of its source is lost: ${l.slice(0, 90)}`);
    put(rel, t, rel.startsWith('data/') ? 'airport data' : 'program');
  }
  put('live.css', ts ? fs.readFileSync(path.join(HWD, 'live.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*\n+/g, '\n') : fs.readFileSync(path.join(HWD, 'live.css')), 'program');
  const { A, names, nice, images } = await assets(P.seen, P.parked && P.parked.out), TYPE = { '.json': 'application/json', '.glb': 'model/gltf-binary' };
  for (const [rel, { model }] of [...A].sort((a, b) => a[0].localeCompare(b[0]))) {
    const f = path.join(HWD, rel), b = fs.readFileSync(f), base = 'assets/' + rel.replace(/^js\/(aircraft\/models|world)\//, '').replace(/[^\w.]+/g, '-'), group = model ? 'aircraft models' : 'indexes', type = TYPE[path.extname(f)] || 'application/octet-stream';
    if (path.extname(f) === '.json') { const o = JSON.parse(b.toString('utf8')); delete o._provenance;   // (how a model was built, commits and tools: not for the page)
      put(base + '.js', `export default ${js(JSON.stringify(o))};\n`, group); ASSETS[rel] = { type, text: 1, parts: [{ f: base + '.js' }] }; continue; }
    const parts = []; for (let i = 0; i < b.length; i += PART) { const c = b.subarray(i, i + PART), n = `${base}.${parts.length + 1}.js`; put(n, `export default '${c.toString('base64')}';\n`, group); parts.push({ f: n, n: c.length }); }
    ASSETS[rel] = { type, bytes: b.length, ...(model ? { model: 1 } : {}), parts };
  }
  for (const r of images) put(r, fs.readFileSync(path.join(HWD, r)), 'ground photographs');
  const packName = 'out/replay/pack.json'; put('assets/pack.js', `export default ${js(P.text)};\n`, 'recorded traffic'); ASSETS[packName] = { type: 'application/json', text: 1, parts: [{ f: 'assets/pack.js' }] };
  const offer = { pack: 'data/recorded_hour.json', airport: 'data/hwd_airport.json', graph: 'data/hwd_taxigraph.json' };
  const osm = [...M].filter(([f, { s }]) => (/^data\/[^/]+\//.test(f) || OFFERED[f]) && /ODbL|Open Database Licen[cs]e/.test(headerOf(s))).map(([f]) => f).sort(); for (const f of osm) if (!OFFERED[f]) bad.push(`${f}: names the ODbL, but the page has no words to offer it (OFFERED)`);
  for (const [k, t] of [['pack', P.text], ['airport', airport], ['graph', fs.readFileSync(path.join(HWD, offer.graph))]]) put(offer[k], t, 'data offered under ODbL (not loaded by the page)');
  const code = [...M.keys()].filter(f => f !== 'out/replay/replay_shim.js');
  const page = { pack: packName, code, from: P.from, about: aboutTop({ when: P.when, names: nice, files: offer, lookaheadS: P.lookaheadS, byClass: P.byClass }) };
  if (!/<li><b>The paint is not the aircraft's own\.<\/b>/.test(M.get('js/live/about.js').s)) bad.push('js/live/about.js: its sentence on paint is not found; boot.js replaces it by the one of page_text.mjs');
  // the list of the data in the About sheet: after the taxiway graph stand the files of this build
  { const L = /(<li><a href="data\/hwd_taxigraph\.json"[^\n]*<\/li>)[\s\S]*?<\/ul>/; if (!L.test(page.about)) bad.push('the list of the offered data in aboutTop (page_text.mjs) not understood'); page.about = page.about.replace(L, (m, graph) => graph + osm.map(f => `\n<li>${link(f)}: ${OFFERED[f]}</li>`).join('') + '</ul>'); }
  put('assets/manifest.js', `// written by tools/page/build_page.mjs\nexport const PAGE = ${js(page)};\nexport const ASSETS = ${js(ASSETS)};\n`, 'program');
  let boot = fs.readFileSync(path.join(HERE, 'boot.js'), 'utf8'); if (ts) boot = ts.transpileModule(boot, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, removeComments: true }, fileName: 'boot.mjs' }).outputText; put('boot.js', boot, 'program');
  put('index.html', indexHtml({ css: 'live.css', preload: ['boot.js', 'assets/manifest.js', ...code, 'assets/pack.js'] }), 'program');   // (the replay script: boot.js asks for it, the frozen instant does not need it)

  // ---------------------------------------------------------------- checks
  const total = [...files.values()].reduce((a, f) => a + f.bytes, 0), OKTYPE = /\.(js|css|json|png|jpg|webp|svg|woff2|html)$/;
  for (const [f, { bytes }] of files) { if (bytes > LIMIT.file) bad.push(`${f}: ${mb(bytes)} > ${mb(LIMIT.file)}`); if (!OKTYPE.test(f)) bad.push(f + ': a file type the host does not serve'); if (/\.js$/.test(f) && !/^assets\/.*\.\d+\.js$/.test(f)) { const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(path.join(OUT, f)) }); if (r.status) bad.push(`${f}: ${String(r.stderr).split('\n')[4] || 'syntax'}`); } }
  // what the host cannot review or does not serve, and the working words of this project: its branch names and the name of its notes file, which begin like the host's own
  // tag (HOST_TAG: allowed there, once, and nowhere else)
  const WORDS = new RegExp(HOST_TAG.split(':')[0], 'i');
  for (const [f] of files) {
    if (/\.(png|jpg|webp|woff2)$/.test(f)) continue; const s = fs.readFileSync(path.join(OUT, f), 'utf8'), bin = /^assets\/.*\.(glb)\.(\d+)\.js$/.exec(f);
    if ((s.match(/\bdata:[a-z]+\//g) || []).length > LIMIT.dataUris) bad.push(f + ': more data: addresses than the host reviews'); if (/['"](UEsDB|H4sI|JVBERi0|N3q8r|UmFyIR)/.test(s)) bad.push(f + ': an embedded archive or PDF');
    let text = s; if (bin) { if (bin[2] !== '1') continue; const b = Buffer.from(/'([^']*)'/.exec(s)[1], 'base64'); text = b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'); }   // (of a model: the readable part at its start)
    if (f === 'index.html') text = text.replace(`<meta name="${HOST_TAG}" `, '<meta '); const w = WORDS.exec(text); if (w) bad.push(`${f}: a working word of the project: "${text.slice(Math.max(0, w.index - 30), w.index + 40).replace(/\s+/g, ' ')}"`);
  }
  // the pictures of the ground: the index as the page serves it, and every picture it names, whole
  { const ix = ASSETS[PICS], text = ix && files.has(ix.parts[0].f) ? JSON.parse(fs.readFileSync(path.join(OUT, ix.parts[0].f), 'utf8').replace(/^export default /, '').replace(/;\s*$/, '')) : null, named = text ? picturesOf(JSON.parse(text)) : []; if (!named.length) bad.push(PICS + ': not in the page, or it names no picture');
    for (const f of named) if (!files.has(f) || files.get(f).bytes !== fs.statSync(path.join(HWD, f)).size || !files.get(f).bytes) bad.push(`${f}: named in pictures.json, not in the page`); say(`pictures of the ground: ${named.length}, ${named.map(f => path.basename(f)).join(', ')}`); }
  for (const m of page.about.matchAll(/href="(?!https?:|#)([^"]+)"/g)) if (!files.has(m[1])) bad.push(`the About sheet offers ${m[1]}, which is not in the page`); for (const f of [...Object.values(offer), ...osm]) if (!page.about.includes(`href="${f}"`)) bad.push(`${f}: offered data without a line in the About sheet`);
  const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8'), css = fs.readFileSync(path.join(OUT, 'live.css'), 'utf8'), n = (re) => (html.match(re) || []).length, vp = (/<meta name="viewport" content="([^"]*)"/.exec(html) || [])[1] || '', words = TITLE.split(/\s+/).length, sent = (SEARCH.match(/[.!?](\s|$)/g) || []).length;
  if (!html.startsWith('<!DOCTYPE html>') || n(/<html[ >]/g) !== 1 || n(/<head>/g) !== 1 || n(/<body>/g) !== 1 || !/<\/html>\s*$/.test(html)) bad.push('index.html must be one complete document that begins with <!DOCTYPE html>');
  if (words < 2 || words > 4 || !html.includes(`<title>${TITLE}</title>\n<meta name="${HOST_TAG}" content="`)) bad.push('index.html: a title of two to four words and the search text right after it'); if (SEARCH.length >= 600 || sent < 2 || sent > 4) bad.push(`the search text: ${SEARCH.length} characters, ${sent} sentences (under 600, two to four)`); if (n(new RegExp(`name="${HOST_TAG.split(':')[0]}:`, 'g')) !== 1) bad.push('index.html: only one tag for the host');
  if (!/width=device-width/.test(vp)) bad.push('index.html: viewport'); if (/viewport-fit=cover/.test(vp) && !['top', 'right', 'bottom', 'left'].every(k => css.includes(`env(safe-area-inset-${k}`))) bad.push('viewport-fit=cover without the safe areas in live.css');
  const id = spawnSync('python3', ['-B', path.join(HERE, 'check_ident.py'), OUT, '--from', String(P.window.from), '--until', String(P.window.until)], { encoding: 'utf8' }); process.stdout.write(id.stdout); if (id.status) { bad.push('identity check failed'); process.stderr.write(id.stderr); }

  // ---------------------------------------------------------------- table and publish plan
  const G = {}; for (const { bytes, group } of files.values()) { const g = G[group] ||= { files: 0, bytes: 0 }; g.files++; g.bytes += bytes; }
  for (const [g, v] of Object.entries(G)) say(`${g.padEnd(48)} ${String(v.files).padStart(4)} files ${mb(v.bytes).padStart(10)}`); say(`${'total'.padEnd(48)} ${String(files.size).padStart(4)} files ${mb(total).padStart(10)}`);
  const present = Object.entries(P.types).filter(([t]) => names.includes(t)); say(`detailed models: ${names.join(', ')}; in the recorded hour: ${present.map(([t, n]) => `${t} x${n}`).join(', ') || 'none'} of ${P.aircraft} aircraft`);
  if (bad.length) { for (const b of bad) say('FAILED', b); process.exit(1); }
  const sum = sumOf(OUT), order = [...files.keys()].filter(f => f !== 'index.html').sort((a, b) => (files.get(a).group === 'aircraft models') - (files.get(b).group === 'aircraft models')), pub = []; let cur = null;
  for (const f of order) { const n = files.get(f).bytes; if (!cur || cur.files.length + 1 >= LIMIT.publishFiles || cur.bytes + n > LIMIT.publishBytes) pub.push(cur = { files: [], bytes: files.get('index.html').bytes }); cur.files.push(f); cur.bytes += n; }
  fs.writeFileSync(PLAN, JSON.stringify({ title: TITLE, root: OUT, count: files.size, total, sum, publishes: pub.map(p => ({ bytes: p.bytes, files: ['index.html', ...p.files].map(f => ({ as: f, path: path.join(OUT, f) })) })), sizes: G }, null, 1)); say(`sum over all files: ${sum}`); say(`publish plan: ${pub.map((p, i) => `${i + 1}) index.html + ${p.files.length} files, ${mb(p.bytes)}`).join('  ')} -> ${REL(PLAN)}`);
  if (pub.length > 1) say(`NOTE: ${pub.length} publishes, one after the other to the same address (never tried so far, docs/phase6_page.md section 7)`);
}
if (flag('sum')) console.log(sumOf(OUT)); else await main();
