// Side-by-side sheets of a fleet type (package B; docs/phase3_fleet_design.md 5.4): the type | PC-12 | SF50, same cameras, same light, drawn by today's renderer.
//
//   nice -n 19 node tools/models/fleet/pack/sheet.mjs c172 [options]          (from hwd3d/)       ONE COMMAND: packs when the builder's file is newer, makes the preview, the stills, the sheets
//      --build              run build.py first (--fast: its fast build, and a pack without baked light: about a minute to the first picture)
//      --fast               as above; without --build the builder's file as it is, packed without light
//      --livery=sweep:Harbor   a layout and a palette, cut into the preview's triangles (needs meta.layouts); a palette alone (--livery=Harbor) paints whole pieces
//      --only=nose,gear     these cameras (names of JOBS below)          --size=1448x816          --jobs=<file.json> more cameras: { name: dev/model.js parameters }
//      --level=L2           the type drawn at this level                  --levels   level pairs at 0.77 x each switch distance and how many pixels differ (design 5.4)
//      --png                lossless stills (to measure differences)
//      --refs               only the PC-12 and SF50 stills          --out=<dir> (default out/fleet/build/sheets/<type>)          --refresh   take a new copy of the viewer
//
// Writes <type>_sheet_1_overall.jpg (front 3/4, rear 3/4, side, front), <type>_sheet_2_close.jpg (nose, gear, tail, chase), <type>_sheet_3_poses.jpg (the type alone: gear, flaps, from
// below) and every still.  The stills of the two neighbours are made once per copy of the viewer.  A rasteriser without a GPU draws them: 10-40 s each.
//
// The viewer is dev/model.html of the tree common.mjs BASE names (until the renderer update is merged: a copy of it).  Nothing in it is edited: the server hands out js/aircraft/models.js
// with the previewed type added to its registry.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { GLB, HWD, BASE, BUILD, PACKED, FLEET, LEVELS, args, opt, flag, words, sha, rel, json as readJson, say, stem, meshopt } from './common.mjs';
import { preview } from './preview.mjs';

export const JOBS = {
  front34: { cam: 'front34' }, rear34: { cam: 'rear34' }, side: { cam: 'side' }, front: { cam: 'front' }, nose: { cam: 'nose' }, gear: { cam: 'gear' }, tail: { cam: 'tail' }, chase: { cam: 'chase', at: 'rwy28L', hdg: null },
  top: { cam: 'top' }, below: { cam: 'under', alt: 9 }, gear_half: { cam: 'under', gear: 0.5, alt: 9, flaps: 99 }, gear_up: { cam: 'front34', gear: 0, alt: 9 }, flaps: { cam: 'rear34', flaps: 99 },
};
const BASEJOB = { eye: null, tgt: null, fov: null, gear: 1, flaps: 0, rpm: 0, rotor: null, bpitch: null, alt: 0, apitch: 0, aroll: 0, ctl: null, trim: null, doors: null, lights: null, at: 'ramp', hdg: 135, alpha: null, lseed: null };
const SHEETS = [['1_overall', ['front34', 'rear34', 'side', 'front']], ['2_close', ['nose', 'gear', 'tail', 'chase']]], POSES = ['top', 'below', 'gear_half', 'gear_up', 'flaps'], HERE = path.join(BUILD, 'B');

/** js/aircraft/models.js as served: the registry with the previewed type.  Its text is only added to; the one replacement lets a skid type give its origin (design 2.1). */
function registry(root, type, entry) {
  let s = fs.readFileSync(path.join(root, 'js/aircraft/models.js'), 'utf8'); if (!/originGl: e\.originGl/.test(s)) { const n = s.length; s = s.replace('groundGl: e.groundGl,', 'groundGl: e.groundGl, originGl: e.originGl,'); if (s.length === n) throw new Error('models.js: MODEL_LOAD_OPTS changed, adapt sheet.mjs'); }
  return entry ? `${s}\nMODELS[${JSON.stringify(type)}] = { ...${JSON.stringify(entry)}, exclude: [], groundGl: 0, look: { ...LOOK, ...${JSON.stringify(entry.look || {})} } };\n` : s;
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary' };
export async function studio({ root, type = null, entry = null, dir, size: [w, h], t = null }) {   // a page with the viewer; .open(model, query) -> { shot(job) -> Buffer, close }
  const server = http.createServer((q, r) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), p = u.startsWith('/fleet/') ? path.join(dir, u.slice(7)) : path.join(root, u); if (u === '/js/aircraft/models.js') { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(registry(root, type, entry)); }
    if (!(p.startsWith(root) || p.startsWith(dir)) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(p).pipe(r); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port, req = createRequire(import.meta.url), { chromium } = req('playwright'), browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] }), errors = [];
  const close = async () => { await browser.close(); server.close(); };
  return { errors, close, async open(model, extra = {}) { const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 }); page.on('pageerror', e => { errors.push(e.message); console.log('[page]', e.message); }); page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.log('[page]', m.text().slice(0, 200)); } });
      await page.goto(`http://127.0.0.1:${port}/dev/model.html?${new URLSearchParams({ shot: '1', model, scale: '1', ...(t ? { t } : {}), ...extra })}`); await page.waitForFunction(() => window.__modelReady || window.__modelError, null, { timeout: 580000 }); const err = await page.evaluate(() => window.__modelError || window.HWDM.error); if (err) throw new Error(String(err));
      return { page, async shot(job, png = false) { await page.evaluate(p => { window.HWDM.set(p); }, { ...BASEJOB, ...job }); const u = await page.evaluate(q => window.HWDM.shot(q ? { n: 3, type: 'image/png' } : { n: 3, jq: 0.92 }), png); return Buffer.from(u.split(',')[1], 'base64'); }, close: () => page.close() }; } };
}
/** cols: [{ title, file(job) }], rows: job names -> one picture (Pillow). */
function compose(out, cols, rows, note) {
  const py = `import json,sys
from PIL import Image,ImageDraw,ImageFont
J=json.loads(sys.stdin.read()); W=J["w"]; H=J["h"]; g=6; T=26
f=ImageFont.load_default(15); X=len(J["cols"])*(W+g)-g; N=[""]
for q in J["note"].split():
    if N[-1] and f.getlength(N[-1]+" "+q)>X-16: N.append("")
    N[-1]=(N[-1]+" "+q).strip()
S=Image.new("RGB",(X,T+len(J["rows"])*(H+g)-g+2+18*len(N)),(20,22,26)); d=ImageDraw.Draw(S)
for i,c in enumerate(J["cols"]):
    d.text((8+i*(W+g),5),c["title"],fill=(235,238,242),font=f)
    for k,r in enumerate(J["rows"]):
        p=c["files"][k]; x,y=i*(W+g),T+k*(H+g)
        if p: S.paste(Image.open(p).convert("RGB").resize((W,H),Image.LANCZOS),(x,y))
        else: d.text((x+20,y+20),"no picture",fill=(200,90,90),font=f)
        d.text((x+9,y+7),r,fill=(0,0,0),font=f); d.text((x+8,y+6),r,fill=(255,255,255),font=f)
for i,q in enumerate(N): d.text((8,S.height-18*(len(N)-i)),q,fill=(170,175,182),font=f)
S.save(J["out"],quality=90,subsampling=0)`;
  const [w, h] = opt('size', '1448x816').split('x').map(Number), k = 724 / w; execFileSync('python3', ['-B', '-c', py], { input: JSON.stringify({ out, w: 724, h: Math.round(h * k), rows, note, cols: cols.map(c => ({ title: c.title, files: rows.map(r => { const p = c.file(r); return p && fs.existsSync(p) ? p : null; }) })) }) }); say('sheet', rel(out));
}

async function main() {
  const type = words()[0]; if (!type && !flag('refs')) { console.log('sheet.mjs <type> [options]: see the header'); return 2; }
  const size = opt('size', '1448x816').split('x').map(Number), root = BASE, only = opt('only') ? opt('only').split(',') : null, jobs = { ...JOBS, ...(opt('jobs') ? readJson(path.resolve(HWD, opt('jobs'))) : {}) }, fast = flag('fast'), nice = { stdio: 'inherit', env: { ...process.env, OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1' }, cwd: HWD };
  // ---- the neighbours, once per viewer and size
  const key = sha(Buffer.concat(['js/aircraft/models.js', 'js/aircraft/detailed.js', 'js/aircraft/models/pc12.glb', 'js/aircraft/models/sf50.glb', 'dev/model.js'].map(f => fs.readFileSync(path.join(root, f))))).slice(0, 10) + '_' + size.join('x'), refs = path.join(HERE, 'refs', key), names = [...new Set(SHEETS.flatMap(([, r]) => r))].filter(n => !only || only.includes(n)); fs.mkdirSync(refs, { recursive: true });
  for (const m of ['PC12', 'SF50']) { const todo = names.filter(n => !fs.existsSync(path.join(refs, `${m}_${n}.jpg`))); if (!todo.length) continue; const s = await studio({ root, dir: refs, size }); try { const p = await s.open(m); for (const n of todo) { const t0 = Date.now(); fs.writeFileSync(path.join(refs, `${m}_${n}.jpg`), await p.shot(jobs[n])); say(m, n, ((Date.now() - t0) / 1000).toFixed(0) + ' s'); } } finally { await s.close(); } }
  if (!type) return 0;

  // ---- the type: build, pack, preview
  const s0 = stem(type), out = path.resolve(HWD, opt('out', path.join('out/fleet/build/sheets', s0))), src = path.resolve(HWD, opt('src', rel(BUILD))), packed = path.resolve(HWD, opt('packed', rel(fast ? path.join(out, 'fast') : PACKED))); fs.mkdirSync(out, { recursive: true });
  const wrote = () => { const f = path.join(src, s0 + '.glb'); return fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0; }, build = (quick) => { const t0 = wrote(); try { execFileSync('nice', ['-n', '19', 'python3', '-B', path.join(FLEET, 'build.py'), type, '--out=' + src, ...(quick ? ['--fast'] : [])], nice); } catch (e) { console.log(`build.py ${type}${quick ? ' --fast' : ''} ${wrote() > t0 ? 'found faults (above); going on with its file' : `wrote no file (exit code ${e.status}), see above`}`); } return wrote() > t0; };   // (build.py: exit code 1 for a fault in a check too, with its files written)
  if (flag('build') && !build(fast)) { if (!fast) return 1; console.log('the full build instead'); if (!build(false)) return 1; }
  const glb = path.join(packed, s0 + '.glb'), mf = path.join(packed, s0 + '_meta.json'), srcGlb = path.join(src, s0 + '.glb');
  if (fs.existsSync(srcGlb) && (!fs.existsSync(mf) || readJson(mf)._provenance.builder_glb_sha256 !== sha(srcGlb))) { try { execFileSync('nice', ['-n', '19', process.execPath, path.join(FLEET, 'pack/fleet_pack.mjs'), type, '--src=' + src, '--out=' + packed, '--threads=' + opt('threads', '1'), ...(fast ? ['--fast'] : [])], nice); } catch (e) { if (!fs.existsSync(mf)) throw e; } }   // (over a limit: exit code 1, the files are there)
  const g = await GLB.unpackGLB(fs.readFileSync(glb)), meta = readJson(mf), { E } = await meshopt(), T = meta.icao, f = meta.frame, [a, b] = (opt('livery') || '').split(':'), livery = b ? { layout: a, palette: b } : a ? { palette: a } : {};
  const entry = (file) => ({ url: `/fleet/${file}`, meta: `/fleet/none.json`, note: 'preview', ...(meta.contacts || f.wheelbase ? {} : { originGl: f.originGl }), look: meta.look, frame: { L: f.L, span: f.span, H: f.H, xMain: f.xMain, xNose: f.xNose, track: f.track, wheelbase: f.wheelbase, basis: 'preview' } }), make = (level) => { const n = `${s0}_preview_${level}.glb`; fs.writeFileSync(path.join(out, n), preview(g, meta, { E, level, ...livery })); return n; };
  fs.writeFileSync(path.join(out, 'none.json'), '{}');
  if (flag('levels')) return levels({ root, out, s0, T, entry, make, f });
  const level = opt('level', 'L0'), want = [...names, ...(only ? only.filter(n => !names.includes(n)) : [...POSES.filter(n => /gear_/.test(n) ? meta.pivots.some(p => p.kind === 'gear') : n === 'flaps' ? meta.pivots.some(p => p.kind === 'flap') : true), ...(opt('jobs') ? Object.keys(jobs).filter(n => !JOBS[n]) : [])])], file = (n) => path.join(out, `${s0}${level === 'L0' ? '' : '_' + level}_${n}.${flag('png') ? 'png' : 'jpg'}`);
  const st = await studio({ root, type: T, entry: entry(make(level)), dir: out, size }); try { const p = await st.open(T); for (const n of want) { const t0 = Date.now(); if (!jobs[n]) throw new Error('no camera called ' + n); fs.writeFileSync(file(n), await p.shot(jobs[n], flag('png'))); say(T, n, ((Date.now() - t0) / 1000).toFixed(0) + ' s'); } } finally { await st.close(); }
  const title = `${T} ${level}, preview ${opt('livery', 'Harbor, whole pieces')}${meta.quality === 'fast' ? ', FAST build' : ''}${meta.packed.quality === 'fast' ? ', no baked light' : ''}`, note = `Own models and renders of this repository. ${T}: ${sha(srcGlb && fs.existsSync(srcGlb) ? srcGlb : glb).slice(0, 12)}; livery shader, rivets and seam fade are not in this renderer yet.`, tag = level === 'L0' ? '' : '_' + level;
  for (const [n, rows] of SHEETS) { const R = rows.filter(r => names.includes(r)); if (R.length) compose(path.join(out, `${s0}${tag}_sheet_${n}.jpg`), [{ title, file }, { title: 'PC-12, same camera', file: r => path.join(refs, `PC12_${r}.jpg`) }, { title: 'SF50, same camera', file: r => path.join(refs, `SF50_${r}.jpg`) }], R, note); }
  const rest = want.filter(n => !names.includes(n)); if (rest.length) compose(path.join(out, `${s0}${tag}_sheet_3_poses.jpg`), [{ title, file }], rest, note); return st.errors.length ? 1 : 0;
}

// Design 5.4, level switch: both levels from 0.77 x the distance at which the finer one hands over (1920 x 1080, 45 deg), from the front and rear quarter; at most 500 pixels may differ by
// more than 24 levels.  Preview paint: the figures say what the geometry and its light change, not the livery shader.
async function levels({ root, out, s0, T, entry, make, f }) {
  const size = [1920, 1080], pairs = [['L0', 'L1', LEVELS.L1.px], ['L1', 'L2', LEVELS.L2.px], ['L2', 'L3', LEVELS.L3.px]], r = 0.5 * Math.hypot(f.L, f.span, f.H), tan = Math.tan(22.5 * Math.PI / 180), rows = [], files = {}; let bad = 0;
  const cams = Object.fromEntries(pairs.map(([a, , px]) => { const d = 0.77 * px * size[1] / (2 * tan) + r, c = [f.xMain - f.L / 2, f.H / 2, 0]; return [a, { front: [0.72, 0.16, 0.67], rear: [-0.8, 0.22, 0.56] }].map((v, i) => (i ? Object.fromEntries(Object.entries(v).map(([n, u]) => [n, { eye: c.map((x, k) => +(x + d * u[k]).toFixed(3)).join(','), tgt: c.map(x => +x.toFixed(3)).join(','), fov: 45 }])) : v)); }));
  for (const L of ['L0', 'L1', 'L2', 'L3']) { const st = await studio({ root, type: T, entry: entry(make(L)), dir: out, size }); try { const p = await st.open(T, { lod: 'near' }); for (const [a, b] of pairs) if (L === a || L === b) for (const [n, c] of Object.entries(cams[a])) { const F = path.join(out, `${s0}_switch_${a}${b}_${n}_${L}.png`); fs.writeFileSync(F, await p.shot(c, true)); (files[`${a}${b}_${n}`] = files[`${a}${b}_${n}`] || []).push(F); } say(L, 'drawn'); } finally { await st.close(); } }
  const py = 'import sys,json; import numpy as np; from PIL import Image; A,B=[np.asarray(Image.open(p).convert("RGB"),int) for p in sys.argv[1:3]]; D=np.abs(A-B).max(2); print(json.dumps({"over24":int((D>24).sum()),"changed":int((D>4).sum()),"mean":[float(A[D>4].mean()) if (D>4).any() else 0,float(B[D>4].mean()) if (D>4).any() else 0]}))';
  for (const [k, [A, B]] of Object.entries(files)) { const d = JSON.parse(execFileSync('python3', ['-B', '-c', py, A, B], { encoding: 'utf8' })); if (d.over24 > 500) bad++; rows.push({ switch: k, ...d, ok: d.over24 <= 500 }); console.log(`${d.over24 <= 500 ? 'PASS ' : 'FAIL '} ${k}: ${d.over24} of 2,073,600 pixels differ by more than 24 levels (limit 500), ${d.changed} by more than 4`); }
  fs.writeFileSync(path.join(out, `${s0}_switch.json`), JSON.stringify(rows, null, 1) + '\n'); return bad ? 1 : 0;
}
void args;
process.exit(await main());
