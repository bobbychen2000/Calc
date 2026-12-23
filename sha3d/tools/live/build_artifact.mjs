// SHA Live 3D Phase 3 (package ART): the version of the app that runs as a page inside Claude (docs/phase3/artifact.md).
//   node tools/live/build_artifact.mjs              write out/artifact/site/ (the page's files and nothing else), out/artifact/manifest.json
//                                                   (path, bytes, sha256 of every file) and out/artifact/publish.json (what goes into which publish)
//   node tools/live/build_artifact.mjs --check      is out/artifact/ what this checkout would give? Builds beside it and compares; exit 1 when not
//   --out <dir>      another output directory (must lie under an out/ directory: the output is never committed)
//   --from <dir>     take live.html, live.css and js/ from another copy of sha3d/ (to try a patch); data and models still come from this checkout
//   --row <px>       keep that much free at the top of the page, for a host that draws its own controls over it (default 0; see artifact.md)
//   --list           print every file
// Snapshot and replay of the recorded days of data/sha_snapshot.js; no relay, no network, no flight identity. What goes in is worked out, not listed by hand:
//   index.html   live.html without its document skeleton and web fonts (system fonts: the page may ask nobody else), with live.css inside
//   js/**        the modules reached from js/live/entry.js by import, import(), new Worker(new URL()); byte for byte, because the simulator's day
//                files are only accepted by the program text they were made with (js/sim/daypack.js)
//   data/**      the scripts live.html loads, the files the modules load by URL, the day files
//   models/      the aircraft models of every type in the plans of those days, *.sfom published as *.wasm (the host refuses unknown file types)
//   liveries/    the textures those types and airlines ask for: 512 pixels (-lo), and 1024 (-mid) for an aircraft close to the camera
// Fails (exit 1, the old output stays) when a file is missing or comes from refs/, a data script differs from its .json, the page's own client would not
// take a day from its file (stale, damaged, other data), a module loads something in a way not listed here (LOADS: a check of the program text, see
// artifact.md), index.html names an outside address, or a limit of the host is broken.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';

const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(HERE, '../..'), REPO = path.resolve(APP, '..');
const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv[i + 1]; }, has = (k) => argv.includes(k);
const CODE = opt('--from') ? path.resolve(opt('--from')) : APP, CHECK = has('--check');
const OUT = path.resolve(opt('--out') || path.join(APP, 'out', 'artifact'));
const SRC = { models: path.join(REPO, 'sfo3d/data/models'), liveries: { sha: path.join(APP, 'data/liveries'), sfo: path.join(REPO, 'sfo3d/data/liveries') } };   // liveries: painted here, inherited (js/aircraft/liveries.js `home`)
// the host's limits (docs/phase3/artifact.md) and the file types it serves, as far as this page needs them
const MB = 1024 * 1024, LIMIT = { file: 32 * MB, publishFiles: 255, publishBytes: 64 * MB, files: 511, bytes: 256 * MB };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.wasm': 'application/wasm' };
// how long the page waits for a day file (ms). The client's own 8 s also count while the page is blocked, and a slow phone is, by building the scene: the
// file was there and the day was decided again all the same. A refused request still falls back at once.
const FILE_MS = 60000;
const TITLE = /<title>([^<]+)<\/title>/.exec(fs.readFileSync(path.join(CODE, 'live.html'), 'utf8'))[1], ROW = Math.max(0, Math.min(200, Math.round(+(opt('--row') || 0)) || 0));
// what the publish has to declare: the page brings its own controls, so the host's row of Share, Comment and people is not drawn over them
const SEARCH = 'A 3D model of Shanghai Hongqiao airport (SHA, ZSSS) with simulated aircraft that land, taxi, dock at jet bridges and take off. Pick one of five days in November 2026 with its recorded weather, play it at up to 60 times real time, follow an aircraft or fly to a stand. Looks like a flight tracker over a 3D airport, but every aircraft is simulated.';
const CAPABILITIES = { ui: { claims: 'all' } }, ICON = 'plane', DESCRIPTION = 'Shanghai Hongqiao airport in 3D with simulated traffic: five recorded days of weather, no live data.';

class Stop extends Error { }
const stop = (m) => { throw new Stop(m); };
const kB = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + ' MB' : (n / 1e3).toFixed(0) + ' kB');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const isIn = (dir, f) => { const r = path.relative(dir, f); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

// ---------------------------------------------------------------- reading: nothing from refs/, nothing outside the two trees
function read(f) {
  let real; try { real = fs.realpathSync(f); } catch (e) { stop('missing: ' + path.relative(REPO, f)); }
  for (const p of [f, real]) {
    if (/(^|\/)refs(\/|$)/i.test(path.relative(REPO, p)) || /(^|\/)refs\/cache(\/|$)/i.test(p)) stop('refused, it lies under refs/: ' + path.relative(REPO, p));
    if (/observed/i.test(path.basename(p))) stop('refused, the name says observed flights: ' + path.basename(p));
    if (![CODE, path.join(APP, 'data'), SRC.models, SRC.liveries.sfo].some(d => isIn(fs.realpathSync(d), fs.realpathSync(p)))) stop('refused, outside the app and its models: ' + p);
  }
  return fs.readFileSync(real);
}

// ---------------------------------------------------------------- the module graph
/** the program text without comments (strings and templates stay), so that an import in a comment does not count */
function bare(s) {
  let o = '', i = 0, last = ''; const n = s.length;
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if (c === '/' && d === '/') { while (i < n && s[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; o += ' '; continue; }
    if (c === '\'' || c === '"' || c === '`') { let j = i + 1; while (j < n && s[j] !== c) j += s[j] === '\\' ? 2 : 1; o += s.slice(i, j + 1); i = j + 1; last = c; continue; }
    if (c === '/' && !/[\w$)\]'"`}]/.test(last)) { let j = i + 1, cls = false; while (j < n && (cls || s[j] !== '/') && s[j] !== '\n') { if (s[j] === '\\') j++; else if (s[j] === '[') cls = true; else if (s[j] === ']') cls = false; j++; } o += s.slice(i, j + 1); i = j + 1; last = '/'; continue; }   // (a regular expression)
    o += c; if (!/\s/.test(c)) last = c; i++;
  }
  return o;
}
const DATA_DIR = 'data/';
// Every place where a module starts a request or gives an element an address, apart from new URL(..., import.meta.url), which graph() follows: what the
// text says there, how often, and why it is in order. Anything else stops the build: the file it wants would be missing in the page.
const LOADS = {
  'js/live/models.js': { 'fetch(src)': 1, 'fetch(url)': 1, '.src = url': 1 },        // models and liveries (traffic() finds them); an older Safari decodes a livery through an image with a blob: address
  'js/live/relay.js': { 'fetch(RELAY.ping,': 1, 'fetch(url,': 1 },                   // the relay: switched off in the page (SHA_RELAY)
  'js/live/traffic.js': { "fetch('api/observed_elsewhere?day='": 1 },                // asked only when a relay offers it
  'js/live/app.js': { '.href = u.href': 1 },                                         // the page itself again
  'js/sim/worker_client.js': { 'fetch(u,': 1, 'new Worker(new URL(': 1 },            // the days (added below), its own text, the worker (graph() follows it)
  'js/sim/sim_worker.js': { 'fetch(u,': 1 },                                         // the data scripts of live.html, its own text
  'js/sim/router.js': { ".src = c.outHow === 'hold'": 1 },                           // not an address: where a hold line comes from
};
const CALL = /(?<![\w$'"-])(?:(?:new\s+)?(?:fetch|importScripts|XMLHttpRequest|EventSource|WebSocket|SharedWorker|Worker|Request|FontFace|Audio)|(?:navigator\s*\.\s*)?sendBeacon)\b(?=\s*[^\w\s'"]|\s*$)(?!\s*===)|\.(?:src|srcset|href|poster)\s*=(?!=)|setAttribute(?:NS)?\s*\((?=[^\n)]{0,40}\b(?:src|srcset|href|poster)\b)|<(?:img|source|script|link|iframe|video|audio|object|embed|image|use)\b|url\((?=\s*[\\'"]*[\w./-]+\.[a-z0-9]{2,5}\b)/g;
/** stops when `t`, the text of module f without comments, loads something that LOADS does not name */
function loads(f, t) {
  const left = { ...(LOADS[f] || {}) };
  for (const m of t.matchAll(CALL)) {
    const x = t.slice(m.index, m.index + 200).replace(/\s+/g, ' '); if (/^fetch ?\( ?new URL\( ?['"][^'"]+['"], ?import\.meta\.url ?\)/.test(x)) continue;   // (graph() has put the file into the page)
    const k = Object.keys(left).find(k => left[k] > 0 && x.startsWith(k)); if (!k) stop(`${f}: '${x.slice(0, 70)}' loads something in a way that this tool does not know; make sure that the file is in the page and add it to LOADS`); left[k]--;
  }
}
/** -> {modules: [path], worker: [path], assets: [path]} relative to the app directory, breadth first from `entry` */
function graph(entry) {
  const seen = new Map([[entry, 'page']]), Q = [entry], assets = new Set(); let prefix = 0;
  while (Q.length) {
    const f = Q.shift(), from = seen.get(f), t = bare(read(path.join(CODE, f)).toString('utf8')); const at = (u) => path.posix.normalize(path.posix.join(path.posix.dirname(f), u));
    const add = (u, kind) => { if (!/^\.\.?\//.test(u)) stop(`${f} imports '${u}': only relative paths work in the page`); const g = at(u); if (g.startsWith('..')) stop(`${f} imports '${u}', outside the app`); if (!seen.has(g) || (seen.get(g) === 'worker' && kind === 'page')) { seen.set(g, kind); Q.push(g); } };
    for (const m of t.matchAll(/(?:^|[;}\n])\s*(?:import|export)\s[^'"`;()]*?\bfrom\s*(['"])([^'"\n]+)\1/g)) add(m[2], from);
    for (const m of t.matchAll(/(?:^|[;}\n])\s*import\s*(['"])([^'"\n]+)\1/g)) add(m[2], from);
    for (const m of t.matchAll(/\bimport\s*\(\s*([^)]*)\)/g)) { const q = /^(['"])([^'"]+)\1\s*$/.exec(m[1]); if (!q) stop(`${f}: import(${m[1].slice(0, 60)}) has no fixed path`); add(q[2], from); }
    // files loaded by URL: every new URL(..., import.meta.url) has to be of a kind that is known here
    for (const m of t.matchAll(/new URL\(\s*([^;]*?),\s*import\.meta\.url\s*\)/g)) {
      const q = /^(['"])([^'"]+)\1(\s*\+\s*\w+)?$/.exec(m[1]);
      if (q && !q[3] && /\.js$/.test(q[2])) { const w = at(q[2]); if (!seen.has(w)) { seen.set(w, 'worker'); Q.push(w); } }
      else if (q && !q[3]) assets.add(at(q[2]));
      else if (q && at(q[2]) + '/' === DATA_DIR || q && at(q[2]) === DATA_DIR) prefix++;                       // js/sim/worker_client.js: its scripts are live.html's, its days are added below
      else if (f === 'js/sim/daypack.js' && m[1] === 'f') { /* its own program text: CODE_FILES, checked below */ }
      else stop(`${f}: new URL(${m[1].slice(0, 60)}, import.meta.url) is a way to load a file that this tool does not know; add it`);
    }
    loads(f, t);
  }
  if (!prefix) stop('js/sim/worker_client.js no longer builds its data addresses the way this tool knows');
  const L = [...seen]; return { modules: L.filter(([, k]) => k === 'page').map(([f]) => f), worker: L.filter(([, k]) => k === 'worker').map(([f]) => f), assets: [...assets] };
}

// ---------------------------------------------------------------- index.html
/** the head and body of live.html as page content: the host adds doctype, html, head and body itself */
function page({ scripts, modules }) {
  const css = read(path.join(CODE, 'live.css')).toString('utf8').trim();
  if (/@import|url\(\s*['"]?(?!data:|#)/i.test(css)) stop('live.css loads a file; this tool does not carry it over');
  if (/<\/style/i.test(css)) stop('live.css holds </style');
  const S = scripts.map(f => `<script defer src="${f}"></script>`).join('\n');
  const M = modules.filter(f => f !== 'js/live/entry.js').map(f => `<link rel="modulepreload" href="${f}">`).join('\n');
  return `<title>${TITLE}</title>
<meta name="claude:search" content="${SEARCH}">
<style>
${css}
/* the page's own cover until the program is here (js/live/ui.js then shows its own loading box, which looks the same) */
#boot { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: var(--bg); }
#boot .bar i { transition: width 0.2s; }
${ROW ? `:root { --safe-t: calc(env(safe-area-inset-top, 0px) + ${ROW}px); }   /* free for the host's own row */\n` : ''}</style>
<div id="app"></div>
<div id="boot" role="status"><div class="lbox"><div class="brand big"><b>SHA</b> Live 3D</div><div class="place">Shanghai Hongqiao Airport, simulated traffic</div><div class="bar"><i style="width:0"></i></div><div class="msg">Loading the airport…</div></div></div>
<script>
// what this version of the app is: the recorded snapshot and its days, no relay, no network (js/live/entry.js, js/live/relay.js read these)
window.SHA_ARTIFACT = true;   // (js/live/sim_host.js: this copy has no flight identities)
window.SHA_MODE = 'snapshot'; window.SHA_RELAY = false;
window.SHA_MODEL_BASE = 'models/'; window.SHA_MODEL_EXT = '.wasm'; window.SHA_LIVERY_BASE = 'liveries/'; window.SHA_LIVERY_NEAR = 'mid'; window.SHA_LIVERY_SKIN = true; window.SHA_HIGHLIFT = 'highlift/'; window.SHA_HIGHLIFT_EXT = '.wasm'; window.SHA_MODEL_NEW = '';   // (flaps and the sharp paint of the 777: asked for on the high and ultra tiers only; the newer aircraft files, data/models/*-r2.sfom, are not in this copy: nothing asks for them, js/live/models.js NEWER)
(function () {   // the cover: how many of the files are here, and which one failed
  var boot = document.getElementById('boot'), app = document.getElementById('app'), bar = boot.querySelector('i'), msg = boot.querySelector('.msg'), total = ${scripts.length + modules.length}, failed = false, lost = '';
  function gone() { if (failed) return; clearInterval(timer); if (boot.parentNode) boot.parentNode.removeChild(boot); }
  function say(t) { if (failed) return; failed = true; msg.textContent = t; }   // (and the cover stays: without one of its files the program may still start, as an empty airport)
  function lack(f) { say('A file of this page did not load: ' + f + '. Open the page again.'); }
  var timer = setInterval(function () {
    if (document.getElementById('loading') || window.__shaReady) return gone();
    if (window.__shaError) return say('The program could not start: ' + String(window.__shaError).split('\\n')[0]);
    var n = 0; try { n = performance.getEntriesByType('resource').length; } catch (e) { } bar.style.width = Math.min(100, Math.round(n / total * 100)) + '%';
  }, 100);
  new MutationObserver(function (r, o) { if (document.getElementById('loading')) { o.disconnect(); gone(); } }).observe(app, { childList: true });
  addEventListener('error', function (e) {   // (a module that is missing is named by its modulepreload link; the script that wanted it only says that something is)
    var t = e.target; if (!t || t === window) return; if (t.tagName === 'LINK') lost = lost || t.getAttribute('href') || '';
    if (t.tagName === 'SCRIPT') { if (t.type !== 'module') lack(t.getAttribute('src')); else setTimeout(function () { lack(lost || 'js/live/entry.js or one that it needs'); }, 300); }
  }, true);
})();
</script>
${M}
${S}
<script type="module">import { CLIENT } from './js/sim/worker_client.js'; CLIENT.fileMs = ${FILE_MS};</script>
<script type="module" src="js/live/entry.js"></script>
`;
}

// ---------------------------------------------------------------- types, airlines, days
const imp = (f) => import(pathToFileURL(path.join(CODE, f)).href);
/** what the data scripts of the page set on window. The day files are made from the .json files beside them: the two must say the same */
function pageData(site, scripts) {
  const w = {}; for (const f of scripts) { const had = Object.keys(w); try { new Function('window', site.get(f).buf.toString('utf8'))(w); } catch (e) { stop(`${f} does not run: ${e.message}`); }
    const k = Object.keys(w).filter(k => !had.includes(k)); if (k.length !== 1 || w[k[0]] == null || typeof w[k[0]] !== 'object') stop(`${f} sets ${k.join() || 'nothing'} on window, one object is expected`);
    const j = path.join(APP, f.replace(/\.js$/, '.json')); if (fs.existsSync(j) && !isDeepStrictEqual(JSON.parse(read(j).toString('utf8')), w[k[0]])) stop(`${f} and ${path.basename(j)} say different things: build both again with their tool`); }
  for (const k of ['SHA_SNAPSHOT', 'SHA_SIM_INPUTS', 'SHA_ROUTES', 'SHA_GATE_TIMES', 'SHA_STANDS', 'SHA_TAXIGRAPH']) if (!w[k]) stop(`no data script of live.html sets ${k}`); return w;
}
/** opens every day as the page does: with its client (js/sim/worker_client.js), its data scripts, its files. Stops when a day would not come from its file */
async function openDays(site, W, days) {
  const { createSimClient, CLIENT } = await imp('js/sim/worker_client.js'), { dayWindow, dayOf } = await imp('js/sim/inputs.js'); if (typeof CLIENT.fileMs !== 'number') stop('js/sim/worker_client.js has no CLIENT.fileMs any more: index.html sets it');
  const inputs = W.SHA_SIM_INPUTS, data = { inputs, stands: W.SHA_STANDS, taxigraph: W.SHA_TAXIGRAPH, routes: W.SHA_ROUTES, gateTimes: W.SHA_GATE_TIMES }, snap = W.SHA_SNAPSHOT, inDay = snap.now - dayWindow(dayOf(snap.now, inputs), inputs)[0];
  const fetchText = async (u) => { const p = path.relative(CODE, fileURLToPath(u)).split(path.sep).join('/'); if (!site.has(p)) throw new Error('not in the page: ' + p); return site.get(p).buf.toString('utf8'); };
  const client = createSimClient({ data, fileDays: days, fetchText, use: { worker: false } });
  try { for (const day of days) {
    const [t0, t1] = dayWindow(day, inputs), t = t0 + inDay; client.load({ day, reports: snap.days.find(d => d.day === day).metars, overlay: null, rule: 'tailwind', planOpts: {}, t, until: t1 });   // (as js/live/traffic.js B.spec with the settings a page starts with)
    for (const a = Date.now(); !client.error && !client.info().notes.length && !client.ready(t);) { if (Date.now() - a > 60000) stop(`the day ${day} does not open in 60 s`); await new Promise(r => setTimeout(r, 5)); }
    const i = client.info(); if (client.error || i.source !== 'file' || i.notes.length) stop(`the page would not take the day ${day} from its file: ${client.error ? client.error.message : i.notes[0] || i.source}. Run node tools/sim/build_days.mjs`);
    if (client.plan.identity !== 'none' || client.overlay) stop(`the day file ${day} holds identities`); if (!client.stateAt(t).aircraft.length) stop(`the day ${day} has no aircraft at ${new Date(t).toISOString()}`);
  } } finally { client.dispose(); }
}
async function traffic(days, W) {
  const [{ buildDayPlan }, { typeForIcao }, { TYPES }, LIV, LOOK, { TYPE_MODELS }] = [await imp('js/sim/plan.js'), await imp('js/aircraft/fit.js'), await imp('js/aircraft/types.js'), await imp('js/aircraft/liveries.js'), await imp('js/live/lookup.js'), await imp('js/aircraft/fit.js')];
  const inputs = W.SHA_SIM_INPUTS, stands = W.SHA_STANDS, gateTimes = W.SHA_GATE_TIMES;
  const TYPE_ICAO = {}; for (const k in TYPE_MODELS) { const t = TYPE_MODELS[k].t; if (t && !TYPE_ICAO[t]) TYPE_ICAO[t] = k; }   // (as js/live/aircraft.js)
  const pairs = new Map(); let n = 0;
  for (const day of days) for (const rule of ['tailwind', 'intowind']) {        // (both rules of Settings: a plan may depend on it)
    const plan = buildDayPlan({ day, inputs, stands, overlay: null, notams: inputs.notams, gateTimes, prevEnd: null, opts: { rule } });
    if (plan.identity !== 'none') stop('the plan of ' + day + ' holds identities'); if (rule === 'tailwind') n += plan.movements.length;
    for (const m of plan.movements) {   // the drawn model of a movement: js/live/traffic.js drawnType
      const M = typeForIcao(m.model) || typeForIcao(m.icao) || typeForIcao('A320'), t = m.typeKey && TYPES[m.typeKey] ? m.typeKey : M.t, k = `${m.airline}|${m.icao}`;
      const p = pairs.get(k) || { airline: m.airline, icao: m.icao, as: m.model !== m.icao ? m.model : null, t, model: M.m || null, n: 0, af: m.af }; if (rule === 'tailwind') p.n++; pairs.set(k, p);
    }
  }
  const models = new Set(), files = new Map(), none = [];   // files: texture -> which of the two folders it comes from
  for (const p of pairs.values()) {
    if (!p.model) { p.paint = 'one-mesh body'; continue; } models.add(p.model);
    const L = LOOK.resolveLivery(LOOK.liveryForAirline(p.airline || null, null, null, p.icao), p.af, TYPE_ICAO[p.t] || null);
    for (const res of ['lo', 'mid']) {      // (both steps of js/aircraft/liveries.js liverySteps)
    const b = L.brand ? LIV.liveryTextureFor(L.brand, p.model, p.t, res) : null, neutral = LIV.neutralTextureFor(p.model, p.t, res);
    const add = (f) => { if (files.has(f.key) && files.get(f.key) !== f.home) stop('two textures are called ' + f.key); files.set(f.key, f.home); };
    const own = () => { p.paint = neutral ? 'neutral skin ' + neutral.key : 'the model\'s own white skin'; if (res === 'lo') none.push(p); };
    if (b) { add(b); p.paint = b.key; } else { if (neutral) add(neutral); own(); }
    for (const f of [b, neutral]) if (f && !f.key.endsWith(`-${res}.webp`)) stop(`no -${res} texture for ` + f.key);
    }
  }
  return { pairs: [...pairs.values()], models: [...models].sort(), liveries: [...files].sort((a, b) => (a[0] < b[0] ? -1 : 1)), none, n };
}

// ---------------------------------------------------------------- build
async function build(outDir) {
  const site = new Map(); const put = (to, buf, from, group) => { if (site.has(to)) stop('two sources for ' + to); site.set(to, { buf, from: from ? path.relative(REPO, from) : null, group }); };
  const html = read(path.join(CODE, 'live.html')).toString('utf8'); const entry = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map(m => m[1]);
  if (entry.length !== 1) stop('live.html has ' + entry.length + ' module scripts, one is expected'); const body = /<body>([\s\S]*)<\/body>/.exec(html);
  if (!body || body[1].replace(/<script type="module"[^>]*><\/script>/, '').trim() !== '<div id="app"></div>') stop('the body of live.html has changed: this tool writes only <div id="app"></div>');
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]); if (!scripts.length || scripts.some(s => !/^data\/[\w.]+\.js$/.test(s))) stop('the data scripts of live.html are not all in data/: ' + scripts.join());
  const G = graph(entry[0]);
  for (const f of [...G.modules, ...G.worker]) put(f, read(path.join(f.startsWith(DATA_DIR) ? APP : CODE, f)), path.join(f.startsWith(DATA_DIR) ? APP : CODE, f), G.worker.includes(f) ? 'worker' : 'module');
  for (const f of scripts) put(f, read(path.join(APP, f)), path.join(APP, f), 'data script');
  for (const f of G.assets) put(f, read(path.join(APP, f)), path.join(APP, f), 'data file');
  // the days on offer are the snapshot's; the page asks for a file for each of them
  const W = pageData(site, scripts), snap = W.SHA_SNAPSHOT, days = snap.days.map(d => d.day);
  const day0 = new Date(snap.now + 4 * 3600e3).toISOString().slice(0, 10);   // the operating day (04:00-04:00 local = 20:00Z) of the instant the page opens at
  if (!days.includes(day0)) stop('the snapshot instant lies in ' + day0 + ', which is not one of its days');
  for (const d of days) { const f = path.join(APP, 'data/sha_sim_days', d + '.json'); put(`data/sha_sim_days/${d}.json`, read(f), f, d === day0 ? 'first day' : 'day'); }
  const T = await traffic(days, W);
  for (const k of T.models) { const f = path.join(SRC.models, k + '.sfom'); put(`models/${k}.wasm`, read(f), f, 'model'); }
  for (const k of T.models) { const f = path.join(APP, 'data/highlift', k + '.bin'); if (fs.existsSync(f)) put(`highlift/${k}.wasm`, read(f), f, 'flaps'); }   // (js/live/models.js liftOf)
  if (T.liveries.some(([k]) => k === 'CES/b77w-mid.webp')) { const f = path.join(APP, 'data/liveries/CES/b77w-skin.webp'); put('liveries/CES/b77w-skin.webp', read(f), f, 'livery'); }   // (js/live/skin.js SKINS)
  for (const [k, home] of T.liveries) { const f = path.join(SRC.liveries[home], k); put(`liveries/${k}`, read(f), f, 'livery'); }
  const index = page({ scripts, modules: G.modules });
  for (const m of index.replace(/<style>[\s\S]*?<\/style>/, '').matchAll(/(?:src|href)="([^"]+)"/g)) if (!site.has(m[1])) stop('index.html names a file that is not in the page: ' + m[1]);
  for (const m of index.matchAll(/from '\.\/(js\/[^']+)'/g)) if (!site.has(m[1])) stop('index.html imports a file that is not in the page: ' + m[1]);
  if (/(?:src|href)\s*=\s*["']?(?:https?:)?\/\//i.test(index)) stop('index.html names an outside address');
  site.set('index.html', { buf: Buffer.from(index), from: null, group: 'page' });

  // the day files: made with exactly these modules and data?
  const D = await imp('js/sim/daypack.js');
  const code = await D.printCode(async (u, f) => { const p = path.posix.normalize('js/sim/' + f); if (!site.has(p)) stop('the program text of the simulator needs ' + p + ', which the module graph does not reach'); return site.get(p).buf.toString('utf8'); });
  for (const d of days) { const h = JSON.parse(site.get(`data/sha_sim_days/${d}.json`).buf.toString('utf8')); if (!h.key || h.key.code !== code) stop(`the day file ${d} is stale: made with program text ${h.key && h.key.code}, this checkout has ${code}. Run node tools/sim/build_days.mjs`); }
  const q = spawnSync(process.execPath, [path.join(APP, 'tools/sim/build_days.mjs'), '--check', '--quick'], { encoding: 'utf8' }); if (q.status !== 0) stop('a day file is stale (node tools/sim/build_days.mjs --check --quick):\n' + (q.stdout + q.stderr).trim());
  await openDays(site, W, days);   // (and whole, not only made with the same things)

  // limits
  const files = [...site].map(([p, f]) => ({ path: p, bytes: f.buf.length, sha256: sha(f.buf), gzip: zlib.gzipSync(f.buf, { level: 6 }).length, group: f.group, from: f.from }));
  for (const f of files) { if (f.bytes > LIMIT.file) stop(`${f.path} has ${f.bytes} bytes, more than the host takes for a file`); if (!TYPES[path.extname(f.path)]) stop(`${f.path}: the host may refuse this file type`); if (!/^[\w@./-]+$/.test(f.path)) stop('unusual characters in the path ' + f.path); }
  const total = files.reduce((a, f) => a + f.bytes, 0); if (files.length > LIMIT.files || total > LIMIT.bytes) stop(`${files.length} files, ${total} bytes: more than one version may hold`);
  // batches: index.html is the page of the first one; the rest in the order it is needed, so that a second batch, if there has to be one, holds liveries only
  const RANK = ['page', 'data script', 'module', 'data file', 'first day', 'worker', 'day', 'model', 'livery']; files.sort((a, b) => RANK.indexOf(a.group) - RANK.indexOf(b.group) || (a.path < b.path ? -1 : 1));
  const batches = [[]]; let bytes = 0; for (const f of files) { let B = batches[batches.length - 1]; if (B.length >= LIMIT.publishFiles || bytes + f.bytes > LIMIT.publishBytes) { batches.push(B = []); bytes = 0; } B.push(f); bytes += f.bytes; f.batch = batches.length; }
  const sum = (g, k = 'bytes') => files.filter(f => g.includes(f.group)).reduce((a, f) => a + f[k], 0), num = (g) => files.filter(f => g.includes(f.group)).length;
  const FIRST = ['page', 'data script', 'module', 'data file'], first = { files: num(FIRST), bytes: sum(FIRST), gzip: sum(FIRST, 'gzip') };
  const manifest = { what: 'SHA Live 3D as a page inside Claude (docs/phase3/artifact.md); written by tools/live/build_artifact.mjs, not committed', title: TITLE, days, opensAt: snap.now_utc, program: code,
    files: files.length, bytes: total, gzip: files.reduce((a, f) => a + f.gzip, 0), firstPicture: first, batches: batches.map(B => ({ files: B.length, bytes: B.reduce((a, f) => a + f.bytes, 0) })), list: files };
  fs.rmSync(outDir, { recursive: true, force: true });
  for (const [p, f] of site) { const to = path.join(outDir, 'site', p); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, f.buf); }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  // one publish: the page (index.html) and the map of its other files, {published path: path under root}
  const pub = { root: 'site', page: 'site/index.html', title: TITLE, icon: ICON, description: DESCRIPTION, capabilities: CAPABILITIES, batches: batches.map((B, i) => ({ files: Object.fromEntries(B.filter(f => f.path !== 'index.html').map(f => [f.path, { from: f.path, contentType: TYPES[path.extname(f.path)] }])), n: B.length, page: i === 0 })) };
  fs.writeFileSync(path.join(outDir, 'publish.json'), JSON.stringify(pub, null, 1) + '\n');
  return { manifest, T, sum, num, first, batches };
}

// ---------------------------------------------------------------- run
if (!OUT.split(path.sep).includes('out')) { console.error('--out must lie under an out/ directory (gitignored)'); process.exit(2); }
const work = OUT + '.new';
try {
  const { manifest: M, T, sum, num, first, batches } = await build(work); const L = M.list;
  if (CHECK) {
    let old = null; try { old = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')); } catch (e) { stop('there is no output to check: ' + path.relative(process.cwd(), OUT)); }
    const O = new Map(old.list.map(f => [f.path, f.sha256])), bad = [];
    for (const f of L) { if (O.get(f.path) !== f.sha256) bad.push((O.has(f.path) ? 'changed: ' : 'new: ') + f.path); O.delete(f.path); let b = null; try { b = fs.readFileSync(path.join(OUT, 'site', f.path)); } catch (e) { } if (!b || sha(b) !== f.sha256) bad.push('on disk: ' + f.path); }
    for (const p of O.keys()) bad.push('no longer needed: ' + p);
    const walk = (d, r = '') => fs.readdirSync(path.join(d, r), { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(d, r + e.name + '/') : [r + e.name])); const want = new Set(L.map(f => f.path)); for (const p of walk(path.join(OUT, 'site'))) if (!want.has(p)) bad.push('does not belong to the page: ' + p);
    fs.rmSync(work, { recursive: true, force: true }); if (bad.length) stop('the output is not current:\n  ' + bad.slice(0, 20).join('\n  ')); console.log(`current: ${L.length} files, ${kB(M.bytes)}`); process.exit(0);
  }
  fs.rmSync(OUT + '.old', { recursive: true, force: true });
  // (only what this tool wrote is replaced: other things in out/artifact/, such as test pictures, stay)
  fs.mkdirSync(OUT, { recursive: true }); for (const n of ['site', 'manifest.json', 'publish.json']) { fs.rmSync(path.join(OUT, n), { recursive: true, force: true }); fs.renameSync(path.join(work, n), path.join(OUT, n)); } fs.rmSync(work, { recursive: true, force: true });
  const row = (name, g) => console.log(`  ${name.padEnd(46)}${String(num(g)).padStart(4)}  ${kB(sum(g)).padStart(9)}  gzip ${kB(sum(g, 'gzip')).padStart(9)}`);
  console.log(`${path.relative(process.cwd(), path.join(OUT, 'site')) || '.'}: ${L.length} files, ${M.bytes} bytes (${kB(M.bytes)}; gzip ${kB(M.gzip)}), ${batches.length === 1 ? 'one publish' : batches.length + ' publishes: ' + batches.map(b => b.length + ' files').join(', ')}`);
  row('index.html (with live.css)', ['page']); row('data scripts of live.html', ['data script']); row('modules', ['module']); row('data files', ['data file']); row('the day it opens with', ['first day']); row('the worker (other runway rule)', ['worker']); row('the other days', ['day']); row('aircraft models (*.sfom as *.wasm)', ['model']); row('liveries (512 and 1024 px)', ['livery']);
  console.log(`before the first picture: ${first.files} files, ${first.bytes} bytes (${kB(first.bytes)}; gzip ${kB(first.gzip)}); aircraft in it: also the day, the models and the liveries in view`);
  console.log(`days ${M.days.join(', ')}; ${T.n} movements, ${T.pairs.length} pairs of airline and type`);
  const by = (k) => { const m = new Map(); for (const p of T.pairs) { const v = p[k]; if (v) m.set(v, (m.get(v) || 0) + p.n); } return [...m].sort((a, b) => b[1] - a[1]).map(([a, b]) => `${a} ${b}`).join(', '); };
  console.log(`models (movements): ${by('model')}`); const standIn = T.pairs.filter(p => p.as); if (standIn.length) console.log(`drawn as another type (the card says so): ${[...new Set(standIn.map(p => `${p.icao} as ${p.as}`))].join(', ')}`);
  const noModel = T.pairs.filter(p => !p.model); if (noModel.length) console.log(`no detailed model, drawn as a one-mesh body at every distance: ${noModel.map(p => `${p.airline} ${p.icao}`).join(', ')}`);
  const own = T.pairs.filter(p => p.model && !T.none.includes(p)), cnt = (P) => P.reduce((a, p) => a + p.n, 0);
  console.log(`airline scheme baked: ${own.length} pairs, ${cnt(own)} movements: ${own.map(p => `${p.airline} ${p.icao}`).join(', ')}`);
  console.log(`no baked scheme: ${T.none.length} pairs, ${cnt(T.none)} movements: the neutral skin of the type (or the model's own white one) in the airline's approximate colours, plain white where none are known; the card says which`);
  if (has('--list')) for (const f of L) console.log(`${f.sha256.slice(0, 12)} ${String(f.bytes).padStart(9)} ${f.path}`);
} catch (e) {
  fs.rmSync(work, { recursive: true, force: true }); console.error('NOT built: ' + (e instanceof Stop ? e.message : e.stack)); process.exit(1);
}
