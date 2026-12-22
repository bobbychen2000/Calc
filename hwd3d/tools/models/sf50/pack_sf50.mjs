// SF50, second step of the build (hwd3d OD5, docs/phase3_sf50.md section 11): the builder's glb -> the file the app loads, on the same path as the PC-12
// (tools/models/pc12/import_pc12.mjs; mesh tools tools/models/pc12/glbpack.mjs).
//   python3 -B tools/models/sf50/build_sf50.py                 # -> out/sf50_src/sf50.glb + sf50_meta.json (plain glTF, ~30 s)
//   node tools/models/sf50/pack_sf50.mjs [--src=out/sf50_src] [--meshopt=<package dir>] [--out=<file.glb>: trial, no meta] [--report] [--cache=<file>]
// What it adds (nothing of the shape changes):
//   near    the builder's surfaces at full tessellation, less triangles no ray reaches from outside; the cabin as seen through the panes, within INT_ERR
//   far     the same surfaces within FAR.error (js/aircraft/detailed.js FAR_ERR), shadow: opaque surfaces within SHADOW.error
//   _AO     channel 0: ambient visibility of the exterior; channel 1: window light of the cabin (glbpack.mjs bakeAmbient, bakeWindowLight), so the renderer
//           shades both detailed aircraft by the same rules (js/aircraft/detailed.js ACOBJ_FS uBakedAO)
//   lines   panel lines, pin-stripes and door seals (glbpack.mjs lines): strips under LINE_MAX wide leave the surfaces and are drawn on them by the program
//           'acline' (js/aircraft/detailed.js), which keeps a line narrower than a pixel whole and still
//   tyres   the builder stands them flattened on the ground; round ones for the air (part extras `show`)
// Writes js/aircraft/models/sf50.glb (HWD_mesh_pack, js/aircraft/glb.js), sf50_meta.json (the builder's, with the hashes of both files) and the SF50's
// entries of SOURCES.json. Deterministic: the same source file and tool give the same bytes. meshoptimizer 0.22.0: see import_pc12.mjs.
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { convertGLB, unpackGLB, PACK } from '../../../js/aircraft/glb.js';
import { ANIMATED, rotAbout, xform, xdir } from '../../../js/aircraft/kinematics.js';
import { MODEL_LOAD_OPTS } from '../../../js/aircraft/models.js';
import * as G from '../pc12/glbpack.mjs';

const HWD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), OUT = path.join(HWD, 'js/aircraft/models');
const args = process.argv.slice(2), opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; }, REPORT = args.includes('--report');
const sha = (b) => crypto.createHash('sha256').update(typeof b === 'string' ? fs.readFileSync(b) : b).digest('hex');
const MESHOPT = '0.22.0', SRC = path.resolve(HWD, opt('src', 'out/sf50_src'));
// the levels' tolerances: import_pc12.mjs (the shadow level finer: at 4 mm the inlet lip threw a polygon on the pylon)
const INT_ERR = { error: 0.0025, nw: 0.02, aw: 0.01 }, FAR = { error: 0.0015, nw: 0.02, aw: 0.006 }, FAR_INT = { error: 0.008, nw: 0.02, aw: 0.01 }, SHADOW = { error: 0.002, nw: 0 }, SHADOW_INT = { error: 0.02, nw: 0 }, RAYS = 96;
// what shows close behind the panes keeps its curves: the reveals as built, the doors' inner skins and the lining round the windows within 0.15 / 0.4 mm
const intErr = (p) => (p.id === 'cabin_lining' ? { ...INT_ERR, error: 0.0004 } : p.extras.group === 'Interior' ? INT_ERR : { ...INT_ERR, error: 0.00015 }), AS_BUILT = /^(cabin_windows|windshield)$/;
const LINE_MAX = 0.0105, LINE_MATS = /^(seam|paint_pin)$/;
// cabin-side surfaces: the interior parts, and the linings on the doors and window frames
const inside = (p, x) => p.extras.group === 'Interior' || /^(lining|leather|carpet)/.test(x.name);

const srcBuf = fs.readFileSync(path.join(SRC, 'sf50.glb')), srcMeta = JSON.parse(fs.readFileSync(path.join(SRC, 'sf50_meta.json'), 'utf8'));
if (sha(srcBuf) !== srcMeta._provenance.glb_sha256) throw new Error('sf50.glb and sf50_meta.json of the builder do not belong together');
const moDir = [opt('meshopt'), path.join(HWD, `out/npm/meshoptimizer-${MESHOPT}/package`)].filter(Boolean).find(d => fs.existsSync(path.join(d, 'meshopt_simplifier.module.js')));
if (!moDir) throw new Error(`meshoptimizer ${MESHOPT} not found (import_pc12.mjs header: npm pack)`);
if (JSON.parse(fs.readFileSync(path.join(moDir, 'package.json'), 'utf8')).version !== MESHOPT) throw new Error('meshoptimizer version');
const mo = (f) => import(pathToFileURL(path.join(moDir, f)).href);
const { MeshoptSimplifier: S } = await mo('meshopt_simplifier.module.js'), { MeshoptEncoder: E } = await mo('meshopt_encoder.module.js'); await S.ready; await E.ready;
const T0 = Date.now(), say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1) + 's', ...a);

const { json, parts: kept } = G.readParts(srcBuf), byNode = new Map(kept.map(p => [p.node, p]));
const kindOf = (p) => (p.extras.pivot && ANIMATED.has(p.extras.pivot.kind) ? p.extras.pivot.kind : null);
const chain = (p) => { const c = []; for (let q = p; q; q = byNode.get(q.parent)) if (kindOf(q)) c.push(q); return c; };   // the movers of a part, nearest first
const stat = { source: kept.reduce((s, p) => s + G.triCount(p.prims), 0), hidden: 0, interior_before: 0, interior_after: 0, welded: 0, stitched: 0, split: 0, tyres: {} };
for (const p of kept) for (const x of p.prims) { delete x.uv; if (inside(p, x)) x.inside = true; }
// the light anchors are child nodes of the builder's parts: kept as part extras (js/aircraft/glb.js lightAnchors 1b), glTF axes
{ const N = json.nodes, up = new Int32Array(N.length).fill(-1); N.forEach((n, i) => (n.children || []).forEach(c => { up[c] = i; })); const at = (i) => { const t = [0, 0, 0]; for (let q = i; q >= 0; q = up[q]) if (N[q].translation) N[q].translation.forEach((v, k) => { t[k] += v; }); return t; };
  N.forEach((n, i) => { const e = n.extras; if (!e || !e.light) return; let q = up[i]; while (!(N[q].extras && N[q].extras.part)) q = up[q]; const p = byNode.get(q); (p.anchors || (p.anchors = {}))[e.light] = { p: at(i).map(v => Math.round(v * 1e5) / 1e5), axes: 'gl', colour: e.colour || undefined, src: (e.src || 'inf') + (e.basis ? ': ' + e.basis : '') }; }); }

// ---------------------------------------------------------------- tyres of the air (part extras `show`; as import_pc12.mjs)
const synth = (id, name, from, show, prims) => { const p = { id, extras: { part: id, name, group: from.extras.group, show }, node: 1e6 + kept.length, parent: from.node, at: from.at.slice(), prims }; byNode.set(p.node, p); kept.push(p); };
for (const [gear, tag] of [['gear_main_R', 'main_R'], ['gear_main_L', 'main_L'], ['gear_nose', 'nose']]) { const g = kept.find(p => p.id === gear), T = g.prims.filter(x => /^tire/.test(x.name)); let y1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const x of T) for (let i = 0; i < x.pos.length; i += 3) { y1 = Math.max(y1, x.pos[i + 1]); z0 = Math.min(z0, x.pos[i + 2]); z1 = Math.max(z1, x.pos[i + 2]); }
  const h = y1 - (z1 - z0) / 2; g.prims = g.prims.filter(x => !T.includes(x)); synth('tyre_' + tag, 'Tyre on the ground', g, 'ground', T); synth('tyre_' + tag + '_air', 'Tyre in the air', g, 'air', T.map(x => G.mirrored(x, h)));
  stat.tyres[tag] = { radius_m: +((z1 - z0) / 2).toFixed(4), deflection_mm: Math.round(((z1 - z0) / 2 - h) * 1000) }; }

// the fan's blades: replaced by a blurred disc when it runs (js/aircraft/detailed.js: `show` slow), the spinner stays
{ const f = kept.find(p => p.id === 'fan'), B = f.prims.filter(x => x.name === 'fan'); f.prims = f.prims.filter(x => !B.includes(x)); synth('fan_blades', 'Fan blades', f, 'slow', B); }

// ---------------------------------------------------------------- shared edges; long triangles split for the baked light
const groupKey = (p) => { const c = chain(p); return (c.length ? c[0].id : 'static') + (p.extras.show ? '#' + p.extras.show : ''); };
const welds = new Map(); for (const p of kept) { const k = groupKey(p); if (!welds.has(k)) welds.set(k, []); welds.get(k).push(...p.prims); }
for (const L of welds.values()) stat.welded += G.weld(L, 1.2e-4);
for (const L of welds.values()) stat.stitched += G.stitch(L);
// panel lines and seals out of the surfaces
{ const by = new Map(); for (const p of kept) { const k = groupKey(p); if (!by.has(k)) by.set(k, []); by.get(k).push({ part: p, prims: p.prims.slice() }); } const F = []; for (const L of by.values()) F.push(...G.lines(L, { names: LINE_MATS, maxWidth: LINE_MAX, skip: (x) => !!x.inside }));
  stat.lines = F.length; stat.line_m = Math.round(F.reduce((a, f) => a + f.length, 0)); welds.clear(); for (const p of kept) { const k = groupKey(p); if (!welds.has(k)) welds.set(k, []); welds.get(k).push(...p.prims); }
  say('lines:', F.length, 'strips,', stat.line_m, 'm; widths (mm)', [...new Set(F.map(f => (f.width * 1000).toFixed(1)))].sort((a, b) => a - b).join(' ')); if (REPORT) for (const f of F) console.log('   ', JSON.stringify(f)); }
const lit = (x) => !/^light_|^lens$/.test(x.name) && json.materials[x.mat].alphaMode !== 'BLEND';
for (const p of kept) { stat.split += G.refine(p.prims.filter(x => lit(x) && !x.inside), chain(p).some(q => /^(gear|brace)$/.test(kindOf(q))) ? 0.05 : 0.25); G.refine(p.prims.filter(x => x.inside), 0.08); }
say('read', stat.source, 'triangles;', kept.length, 'parts; vertices moved to a shared edge position', stat.welded, ', added on open edges', stat.stitched, ', triangles split', stat.split);

// ---------------------------------------------------------------- window light of the cabin, then the cabin simplified
const opaque = (x) => json.materials[x.mat].alphaMode !== 'BLEND', top = (p) => { const c = chain(p); return c.length ? kindOf(c[c.length - 1]) : null; }, still = (p) => !top(p) || top(p) === 'door';
const lum = (x) => { const c = json.materials[x.mat].pbrMetallicRoughness.baseColorFactor; return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
{ const cab = kept.flatMap(p => p.prims.filter(x => x.inside)); for (const x of cab) x.bothSides = /^(lining|carpet)/.test(x.name);
  const walls = kept.filter(still).flatMap(p => p.prims.filter(opaque)).map(x => ({ pos: x.pos, idx: x.idx, albedo: x.inside ? lum(x) : 0.2, prim: x.inside ? x : undefined }));   // (the inside of a skin: bare lining, detailed.js id 25)
  // (--cache=<file>: development only - the window light of an identical source)
  const cf = opt('cache'), key = sha(srcBuf) + cab.map(x => x.pos.length).join(), C = cf && fs.existsSync(cf) ? v8.deserialize(fs.readFileSync(cf)) : null;
  if (C && C.key === key) cab.forEach((x, i) => { x.ao = C.ao[i]; }); else { await G.bakeWindowLight(cab, walls, { rays: RAYS, threads: 2 }); if (cf) fs.writeFileSync(cf, v8.serialize({ key, ao: cab.map(x => x.ao) })); }
  G.smoothAmbient(cab, { reach: 0.05, passes: 4, ch: 1 });
  // the displays emit; what the screens' own rule needs is not dimmed (js/aircraft/detailed.js id 22)
  const h = new Array(5).fill(0); let n = 0; for (const x of cab) for (let i = 1; i < x.ao.length; i += 2) { h[Math.min(4, Math.floor(x.ao[i] / 51))]++; n++; } say('window light of the cabin baked; share of its vertices per fifth of the scale', h.map(v => (100 * v / n).toFixed(0) + ' %').join(' ')); }
for (const p of kept) { const sel = p.prims.filter(x => x.inside); if (!sel.length) continue; if (AS_BUILT.test(p.id)) { stat.interior_before += G.triCount(sel); stat.interior_after += G.triCount(sel); continue; } const rest = p.prims.filter(x => !x.inside), before = G.triCount(sel);
  const out = G.split(G.simplify(S, G.merge(sel), intErr(p))); for (const x of out) { x.name = json.materials[x.mat].name; x.inside = true; } p.prims = [...rest, ...out]; stat.interior_before += before; stat.interior_after += G.triCount(out); }
say('interior', stat.interior_before, '->', stat.interior_after);

// ---------------------------------------------------------------- ambient visibility of the exterior; triangles no ray reaches
// The nose-gear doors are built shut and stand open whenever the gear is down (pivot seq 'down'): baked in the open pose, as the runtime takes a gear door's
// value for its open state (detailed.js uAoOpen); the whole gear is baked, and casts its shade, in that pose.
const posed = new Map(); for (const p of kept) { const pv = p.extras.pivot; if (kindOf(p) !== 'gear_door' || (pv.seq || 'transit') !== 'down' || pv.rest) continue; const M = rotAbout(pv.origin, pv.axis, (pv.open || 0) * Math.PI / 180); for (const x of p.prims) { const pos = new Float64Array(x.pos.length), nrm = new Float32Array(x.nrm.length); for (let i = 0; i < pos.length; i += 3) { pos.set(xform(M, [x.pos[i], x.pos[i + 1], x.pos[i + 2]]), i); nrm.set(xdir(M, [x.nrm[i], x.nrm[i + 1], x.nrm[i + 2]]), i); } posed.set(x, { pos, nrm }); } }
const at = (x) => (posed.get(x) || x).pos;
const soup = (sel) => { const L = []; for (const p of kept) if (sel(p)) for (const x of p.prims) if (opaque(x) && !x.line) L.push(x); const o = new Float32Array(G.triCount(L) * 9); let k = 0; for (const x of L) { const P = at(x); for (const v of x.idx) { o[k++] = P[v * 3]; o[k++] = P[v * 3 + 1]; o[k++] = P[v * 3 + 2]; } } return o; };
const GEAR = new Set(['gear', 'gear_door', 'brace']);
// occluders: 0 the airframe alone, 1 with the gear down, 2 with the fan, 3 with the round tyres of the air; flaps, control surfaces and tabs only against themselves
const occ = [soup(still), soup(p => still(p) || (GEAR.has(top(p)) && p.extras.show !== 'air')), soup(p => still(p) || top(p) === 'spin'), soup(p => still(p) || (GEAR.has(top(p)) && p.extras.show !== 'ground'))], jobs = [], own = new Map();
for (const p of kept) { const L = p.prims.filter(x => !x.inside && lit(x)); if (!L.length) continue; const t = top(p); let o = still(p) ? 0 : GEAR.has(t) ? (p.extras.show === 'air' ? 3 : 1) : t === 'spin' ? 2 : -1;
  if (o < 0) { const r = chain(p).pop(); if (!own.has(r.id)) { own.set(r.id, occ.length); occ.push(soup(q => { const c = chain(q); return c.length && c[c.length - 1].id === r.id; })); } o = own.get(r.id); }
  const proxy = L.map(x => (posed.has(x) ? { ...posed.get(x), idx: x.idx, src: x } : x)); jobs.push({ prims: proxy, occ: o }); }
await G.bakeAmbient(jobs, occ, { rays: RAYS, threads: 2 });
for (const j of jobs) for (const x of j.prims) if (x.src) { x.src.ao = x.ao; x.src.hidden = x.hidden; }
const gone = new Map(), solid = jobs.map(j => ({ ...j, prims: j.prims.filter(x => !(x.src || x).line) })); (await G.hiddenFaces(solid, occ, { rays: RAYS, threads: 2, keep: /^(exhaust|inlet_dark)/ })).forEach((h, i) => { const x = solid.flatMap(j => j.prims)[i]; gone.set(x.src || x, h); });
for (const L of welds.values()) { const q = L.filter(x => x.hidden); if (q.length) G.smoothAmbient(q, { fill: true }); }
// light between the aircraft's own surfaces, which the rays do not count (Jimenez et al. 2016: ao / (1 - A (1 - ao)), A = the reflectance around): the white shell lights the
// strakes and the pylon under the inlet, the polished lip and the duct light the fan [inf: A 0.72 = 0.8 x the white, 0.5]
for (const p of kept) for (const x of p.prims) { const A = top(p) === 'spin' ? 0.5 : /^(paint_white|antenna_white)$/.test(x.name) && still(p) ? 0.72 : 0; if (A && x.ao && !x.inside) for (let i = 0; i < x.ao.length; i += 2) { const a = x.ao[i] / 255; x.ao[i] = Math.round(255 * a / (1 - A * (1 - a))); } }
// (the lamps are kept whole: they lie under clear lenses, the tail lamp partly behind the skin the lens stands on; glb.js lampShape fits both)
for (const p of kept) if (still(p)) for (const x of p.prims) { const H = gone.get(x); if (!H || !opaque(x)) continue; const I = [];
  for (let t = 0; t < x.idx.length; t += 3) if (H[t / 3]) stat.hidden++; else I.push(x.idx[t], x.idx[t + 1], x.idx[t + 2]); x.idx = Uint32Array.from(I); }
for (const p of kept) p.prims = p.prims.filter(x => x.idx.length);
say('ambient visibility baked;', stat.hidden, 'hidden triangles left out');

// ---------------------------------------------------------------- far and shadow levels, one simplification per moving group (as import_pc12.mjs)
const groups = new Map(); kept.forEach((p, i) => { const k = groupKey(p); for (const x of p.prims) { if (x.line) continue; const key = k + (opaque(x) ? (x.inside ? '|in' : '|out') : '|glass'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push({ ...x, mat: i * 1000 + x.mat }); } });
const levels = kept.map(p => [p.prims.filter(x => !x.line), [], [], p.prims.filter(x => x.line)]);
for (const [key, L] of groups) { const inn = key.endsWith('|in'), glass = key.endsWith('|glass'), lamps = L.filter(x => /^light_|^lens$/.test(x.name)), rest = L.filter(x => !lamps.includes(x));
  const put = (lod, prims) => { for (const x of prims) levels[Math.floor(x.mat / 1000)][lod].push({ ...x, mat: x.mat % 1000 }); };
  put(1, lamps); if (!rest.length) continue; const m = G.merge(rest); put(1, G.split(G.relight(G.simplify(S, m, inn ? FAR_INT : FAR), m, { reach: inn ? 0.02 : 0.004 })));
  if (!glass) put(2, G.split(G.simplify(S, m, { ...(inn ? SHADOW_INT : SHADOW), prune: true }))); }
stat.overlapped = G.overlapShadow(kept.map((p, i) => ({ kind: kindOf(p), prims: levels[i][2] })));   // no sun through the slots of the control surfaces
const cnt = (l) => levels.reduce((s, L) => s + G.triCount(L[l]), 0); stat.near = cnt(0); stat.far = cnt(1); stat.shadow = cnt(2); stat.line_tris = cnt(3); say('levels: near', stat.near, 'far', stat.far, 'shadow', stat.shadow, 'lines', stat.line_tris);
if (REPORT) kept.forEach((p, i) => console.log('  ' + p.id.padEnd(22), levels[i].map(L => String(G.triCount(L)).padStart(7)).join(' '), [...new Set(p.prims.map(x => x.name))].join(' ')));

// ---------------------------------------------------------------- write
const index = new Map(kept.map((p, i) => [p.node, i]));
const packed = G.writePacked(json, kept.map((p, i) => ({ id: p.id, parent: p.parent >= 0 ? index.get(p.parent) : -1, at: p.at, levels: levels[i],
  extras: { part: p.id, name: p.extras.name, group: p.extras.group, ...(p.extras.show ? { show: p.extras.show } : {}), ...(p.extras.pivot ? { pivot: p.extras.pivot } : {}), ...(p.anchors ? { light_anchors: p.anchors } : {}),
    ...(p.extras.info && p.extras.info.reg_panel ? { info: { reg_panel: p.extras.info.reg_panel } } : {}) } })), { E, step: 5e-5, nbits: 15,
  asset: { generator: 'hwd3d/tools/models/sf50 build_sf50.py + pack_sf50.mjs', copyright: 'own work of this repository' }, note: `from build_sf50.py output sha256 ${sha(srcBuf)}` });
const file = opt('out') ? path.resolve(opt('out')) : path.join(OUT, 'sf50.glb'); fs.writeFileSync(file, packed.buf);
say(`${path.relative(HWD, file)}: ${packed.buf.length} bytes (${packed.nv} vertices, ${packed.ni / 3} triangles in three levels; compressed alone:`, JSON.stringify(packed.sizes) + ')');
if (opt('out')) process.exit(0);

const m = convertGLB(await unpackGLB(fs.readFileSync(file)), MODEL_LOAD_OPTS('SF50')), r3 = (v) => Math.round(v * 1000) / 1000, pv = srcMeta._provenance;
const packer = Object.fromEntries(['tools/models/sf50/pack_sf50.mjs', 'tools/models/pc12/glbpack.mjs'].map(f => ['hwd3d/' + f, sha(path.join(HWD, f))]));
srcMeta._provenance = { ...pv, made_by: 'hwd3d/tools/models/sf50/build_sf50.py (python3 -B; vendored loftkit kernel tools/models/kernel), then hwd3d/tools/models/sf50/pack_sf50.mjs', glb_sha256: sha(file), builder_glb_sha256: sha(srcBuf),
  packed: { form: PACK + ' (js/aircraft/glb.js)', made_with: `meshoptimizer ${MESHOPT} (MIT; offline tool, nothing of it is in the file), node ${process.versions.node}`, packer_sha256: packer, triangles: stat },
  rebuild: 'cd hwd3d && python3 -B tools/models/sf50/build_sf50.py && node tools/models/sf50/pack_sf50.mjs (deterministic: the same sources give the same GLB bytes)' };
srcMeta.stats = { ...srcMeta.stats, builder: srcMeta.stats, triangles: m.stats.tris, vertices: m.stats.verts, glb_bytes: packed.buf.length, parts: kept.length, tris_drawn: m.stats.lodTris };
srcMeta.frame = { ...srcMeta.frame, measured: { note: 'hwd3d aircraft local frame, measured by js/aircraft/glb.js convertGLB with js/aircraft/models.js MODEL_LOAD_OPTS', wheelbase_m: r3(m.wheelbase), track_m: r3(m.track), length_m: r3(m.bbox[3] - m.bbox[0]), span_m: r3(m.bbox[5] - m.bbox[2]), height_m: r3(m.bbox[4]), nose_to_main_m: r3(m.bbox[3]), nose_to_nosewheel_m: r3(m.bbox[3] - m.contacts.nose[0]) } };
fs.writeFileSync(path.join(OUT, 'sf50_meta.json'), JSON.stringify(srcMeta, null, 1) + '\n');
say('frame', JSON.stringify(srcMeta.frame.measured));
execFileSync(process.execPath, [path.join(HWD, 'tools/models/pc12/import_pc12.mjs'), '--sources-only'], { stdio: 'inherit' });
