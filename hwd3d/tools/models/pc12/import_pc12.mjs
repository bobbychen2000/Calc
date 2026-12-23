// Import of the PC-12 (hwd3d Phase 3; OD5, 2026-12-22: the NEWEST PC-12 model of this repository, docs/phase3_models.md section 16).
//   node tools/models/pc12/import_pc12.mjs [--src=<pc12.glb>] [--meshopt=<package dir>] [--report] [--sources-only]
// Source: pc12/out/pc12.glb + pc12_meta.json of branch claude/pc12-modeling-migration-jcghrf @ SRC.commit, read from git (nothing is checked out,
// pc12/ is never written); --src: the same file from disk. The bytes are checked against SRC.sha256 either way.
// What the committed model holds (docs section 16.1):
//   near    every exterior surface at the source's full tessellation: skins with every paint boundary, glazing, seams, doors' outer
//           skins, wing, flaps with their canoes, control surfaces, gear, wheels, propeller, inlet, stacks, lights, antennas. Left out: triangles
//           no ray can reach from outside (inside the belly fairing and the joints; tested with the flaps, the gear and its doors away) and the parts of DROP.
//           The cabin and the flight deck as seen through the windows: simplified to INT_ERR (their baked _AO occlusion / window light kept).
//   far     the same surfaces within FAR.error; js/aircraft/detailed.js draws it where that error is far below a pixel
//   shadow  opaque surfaces within SHADOW.error: what the shadow maps draw
//   lines   the panel lines ('seam' strips under LINE_MAX wide; glbpack.mjs lines): drawn on the skin by the program 'acline' (js/aircraft/detailed.js)
//   _AO     channel 0 of the exterior: ambient visibility, ray-cast here (glbpack.mjs bakeAmbient)
// Tool dependency (offline only, nothing of it is committed): meshoptimizer 0.22.0 (MIT, Arseny Kapoulkine), npm; if it is not found:
//   mkdir -p out/npm && cd out/npm && npm pack meshoptimizer@0.22.0 && mkdir -p meshoptimizer-0.22.0 && tar xzf meshoptimizer-0.22.0.tgz -C meshoptimizer-0.22.0
// Writes js/aircraft/models/pc12.glb (HWD_mesh_pack, js/aircraft/glb.js), pc12_meta.json and SOURCES.json (--sources-only: just the other models'
// entries of SOURCES.json, from their own meta files). Deterministic: the same source and tool give the same bytes (test_models.mjs checks the record).
import fs from 'node:fs';
import path from 'node:path';
import v8 from 'node:v8';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { convertGLB, unpackGLB, PACK } from '../../../js/aircraft/glb.js';
import { ANIMATED } from '../../../js/aircraft/kinematics.js';
import { MODELS, MODEL_LOAD_OPTS, AC_MAT } from '../../../js/aircraft/models.js';
import * as G from './glbpack.mjs';

const HWD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), REPO = path.resolve(HWD, '..'), OUT = path.join(HWD, 'js/aircraft/models');
const args = process.argv.slice(2), opt = (k, d) => { const a = args.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; }, REPORT = args.includes('--report');
const sha = (b) => crypto.createHash('sha256').update(typeof b === 'string' ? fs.readFileSync(b) : b).digest('hex');
export const SRC = { commit: 'ce305b33', branch: 'claude/pc12-modeling-migration-jcghrf', glb: 'pc12/out/pc12.glb', meta: 'pc12/out/pc12_meta.json',
  sha256: '9f972538f80e3477cc0b3a4b9c5d37583ca3f737a1cf093446f3e8257007416d', bytes: 50257212 };
const MESHOPT = '0.22.0';

// ---------------------------------------------------------------- what is kept
// parts nothing of which can be seen from outside with the doors shut
const DROP = /^(structure|eng_.*|engine_mount|firewall|pedal_.*|table_.*|door_airstair_(cable|rail|rail_up|rail_sleeve))$/;
// cockpit legends, breaker glow and annunciators: print and lamps of 1-10 mm
const DROP_MAT = /^(legend_|fdb_|annun_|placard_|light_amber|net$)/;
const INTERIOR = (p) => p.extras.group === 'Interior';
const DOOR = /^(door_airstair|door_cargo|exit_hatch|door_frames)$/, DOOR_SKIN = /^(paint_|glass|seal|seam|trim_black)/;   // the doors' own works are cabin-side: simplified like the cabin
const INT_ERR = { error: 0.0025, nw: 0.02, aw: 0.01 };
const FAR = { error: 0.0015, nw: 0.02, aw: 0.006 }, FAR_INT = { error: 0.008, nw: 0.02, aw: 0.01 };
const SHADOW = { error: 0.004, nw: 0 }, SHADOW_INT = { error: 0.02, nw: 0 };
const RAYS = 96;
const LINE_MAX = 0.0095, LINE_MATS = /^seam$/;

// SOURCES.json entries of the other registered models (SF50: tools/models/sf50, M1), from their meta _provenance; the
// file hash is recomputed and compared with the hash the builder recorded
function otherSources(S) {
  for (const [type, e] of Object.entries(MODELS)) {
    if (type === 'PC12') continue;
    const glb = fileURLToPath(e.url), meta = fileURLToPath(e.meta); if (!fs.existsSync(glb) || !fs.existsSync(meta)) continue;
    const M = JSON.parse(fs.readFileSync(meta, 'utf8')), pv = M._provenance || {}, h = sha(glb);
    const name = path.basename(glb), mname = path.basename(meta);
    // fix round 2: the builder is untracked (tools/models), so 'repo @ HEAD' alone does not identify it: name the working
    // tree state and the sha256 of the builder sources recorded at build time
    const src = pv.sources_tree_sha256 ? `${pv.made_by || 'unknown builder'}, ${pv.builder_state || 'state not recorded'}, sources tree sha256 ${pv.sources_tree_sha256} (per-file hashes in ${mname} _provenance.sources_sha256; git HEAD at build ${pv.repo_rev || '?'}), built ${pv.built || '?'}`
      : `${pv.made_by || 'unknown builder'} @ ${pv.repo_rev || '?'}, built ${pv.built || '?'}`;
    S[name] = { url: null, source: src, sha256: h, builder_state: pv.builder_state || null, sources_tree_sha256: pv.sources_tree_sha256 || null, rebuild: pv.rebuild || null,
      sha256_recorded_by_builder: pv.glb_sha256 || null, sha256_match: pv.glb_sha256 ? pv.glb_sha256 === h : null, licence: pv.licence || null,
      facts: pv.facts || null, doc: pv.doc || null, note: `${type} detailed model (registry js/aircraft/models.js); provenance as recorded by its builder in ${mname} _provenance` };
    // fix round 3 (finding V1): the meta entry names its maker and carries a note like every SOURCES entry
    S[mname] = { url: null, source: `${pv.made_by || 'unknown builder'}, ${pv.builder_state || '@ ' + (pv.repo_rev || '?')}`, sha256: sha(meta), licence: pv.licence || null,
      made_by: pv.made_by || null, note: `${type} model metadata written by its builder with the GLB (parts, pivots, light anchors, checks, frame, _provenance); facts and their sources: ${pv.facts || '?'}` };
    console.log(`${type}: ${name} sha256 ${h.slice(0, 12)}… ${pv.glb_sha256 ? (pv.glb_sha256 === h ? '= builder record' : '!= builder record ' + pv.glb_sha256.slice(0, 12)) : '(no builder record)'}`);
  }
}
if (args.includes('--sources-only')) { const SF = path.join(OUT, 'SOURCES.json'); const S = fs.existsSync(SF) ? JSON.parse(fs.readFileSync(SF, 'utf8')) : {}; otherSources(S); fs.writeFileSync(SF, JSON.stringify(S, null, 1) + '\n'); process.exit(0); }

// ---------------------------------------------------------------- the source and the tool
const blob = (p) => execFileSync('git', ['-C', REPO, 'cat-file', 'blob', `${SRC.commit}:${p}`], { maxBuffer: 1 << 28 });
const srcGlb = opt('src') ? fs.readFileSync(path.resolve(opt('src'))) : blob(SRC.glb); if (sha(srcGlb) !== SRC.sha256) throw new Error(`source sha256 ${sha(srcGlb)}, ${SRC.sha256} expected`);
const srcMeta = opt('src') ? fs.readFileSync(path.resolve(opt('src')).replace(/\.glb$/, '_meta.json')) : blob(SRC.meta);
const commit = execFileSync('git', ['-C', REPO, 'rev-parse', SRC.commit]).toString().trim(), date = execFileSync('git', ['-C', REPO, 'log', '-1', '--format=%cI', SRC.commit]).toString().trim();
const moDir = [opt('meshopt'), path.join(HWD, `out/npm/meshoptimizer-${MESHOPT}/package`)].filter(Boolean).find(d => fs.existsSync(path.join(d, 'meshopt_simplifier.module.js')));
if (!moDir) throw new Error(`meshoptimizer ${MESHOPT} not found (header: npm pack)`);
if (JSON.parse(fs.readFileSync(path.join(moDir, 'package.json'), 'utf8')).version !== MESHOPT) throw new Error('meshoptimizer version');
const mo = (f) => import(pathToFileURL(path.join(moDir, f)).href);
const { MeshoptSimplifier: S } = await mo('meshopt_simplifier.module.js'), { MeshoptEncoder: E } = await mo('meshopt_encoder.module.js'); await S.ready; await E.ready;
const T0 = Date.now(), say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1) + 's', ...a);

const { json, parts: all } = G.readParts(srcGlb);
const byNode = new Map(all.map(p => [p.node, p])), kindOf = (p) => (p.extras.pivot && ANIMATED.has(p.extras.pivot.kind) ? p.extras.pivot.kind : null);
const chain = (p) => { const c = []; for (let q = p; q; q = byNode.get(q.parent)) if (kindOf(q)) c.push(q); return c; };   // the movers of a part, nearest first
// the G3000 pages are an emissive texture (dropped): the displays become the runtime's self-lit 'screen_page' (js/aircraft/models.js id 22)
for (const m of json.materials) { if (m.name === 'display_page') { m.name = 'screen_page'; m.pbrMetallicRoughness.baseColorFactor = [0.012, 0.018, 0.026, 1]; } delete m.emissiveTexture; delete m.emissiveFactor; }
const kept = [], stat = { source: 0, dropped_parts: 0, dropped_materials: 0, hidden: 0, interior_before: 0, interior_after: 0, welded: 0 };
for (const p of all) { const n = G.triCount(p.prims); stat.source += n; if (DROP.test(p.id)) { stat.dropped_parts += n; continue; }
  const q = p.prims.filter(x => !DROP_MAT.test(x.name)); stat.dropped_materials += n - G.triCount(q); p.prims = q; for (const x of q) delete x.uv; kept.push(p); }
// the crew controls have no pivot here: the yokes stand at their parked rest (the viewer's rule at a zero command)
for (const p of kept) if (p.extras.pivot && p.extras.pivot.kind === 'yoke' && p.extras.pivot.rest) { const r = p.extras.pivot.rest, d = [r[1], r[2], r[0]]; for (const x of p.prims) for (let i = 0; i < x.pos.length; i++) x.pos[i] += d[i % 3]; }

// ---------------------------------------------------------------- geometry of one state only (part extras `show`: js/aircraft/glb.js, detailed.js)
const synth = (id, name, from, show, prims) => { const p = { id, extras: { part: id, name, group: from.extras.group, show }, node: 1e6 + kept.length, parent: from.node, at: from.at.slice(), prims }; byNode.set(p.node, p); kept.push(p); return p; };
// tyres: the source builds them flattened on the ground (main 41 mm, nose 16 mm of deflection); the flying aircraft's are made whole from the upper,
// unloaded half (wheel axis along the butt line, centre = the top less the radius measured along the station)
for (const [gear, tag] of [['gear_main_R', 'main_R'], ['gear_main_L', 'main_L'], ['gear_nose_steer', 'nose']]) { const g = kept.find(p => p.id === gear), T = g.prims.filter(x => /^tire/.test(x.name)); let y1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const x of T) for (let i = 0; i < x.pos.length; i += 3) { y1 = Math.max(y1, x.pos[i + 1]); z0 = Math.min(z0, x.pos[i + 2]); z1 = Math.max(z1, x.pos[i + 2]); }
  const h = y1 - (z1 - z0) / 2; g.prims = g.prims.filter(x => !T.includes(x)); synth('tyre_' + tag, 'Tyre on the ground', g, 'ground', T); synth('tyre_' + tag + '_air', 'Tyre in the air', g, 'air', T.map(x => G.mirrored(x, h)));
  (stat.tyres || (stat.tyres = {}))[tag] = { radius_m: +((z1 - z0) / 2).toFixed(4), deflection_mm: Math.round(((z1 - z0) / 2 - h) * 1000) }; }
// spinner: the dark blade cuffs in their openings show only while the propeller is slow; when it is a blur, a band over the openings has the chrome dimmed by
// the share of the turn they take (in the ambient channel)
{ const g = kept.find(p => p.id === 'propeller'), cuffs = g.prims.filter(x => x.name === 'deice_boot'), chrome = g.prims.filter(x => x.name === 'chrome'), O = g.extras.pivot.origin, A = g.extras.pivot.axis, NB = 24, T0 = -0.105, T1 = 0.105;
  g.prims = g.prims.filter(x => !cuffs.includes(x)); synth('prop_cuffs', 'Blade cuffs', g, 'slow', cuffs);
  const pol = (P, v) => { const d = [0, 1, 2].map(k => P[v * 3 + k] - O[k]), t = d[0] * A[0] + d[1] * A[1] + d[2] * A[2]; return [t, Math.hypot(d[0] - A[0] * t, d[1] - A[1] * t, d[2] - A[2] * t)]; }, rmax = new Float64Array(NB), area = new Float64Array(NB), bin = (t) => Math.floor((t - T0) / (T1 - T0) * NB);
  for (const x of chrome) for (let t = 0; t < x.idx.length; t += 3) { const I = [x.idx[t], x.idx[t + 1], x.idx[t + 2]], c = I.map(v => pol(x.pos, v)), q = bin((c[0][0] + c[1][0] + c[2][0]) / 3); if (q < 0 || q >= NB) continue; const [a, b, d] = I.map(v => [0, 1, 2].map(k => x.pos[v * 3 + k])), u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - a[k]);
    area[q] += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; rmax[q] = Math.max(rmax[q], (c[0][1] + c[1][1] + c[2][1]) / 3); }
  const open = Array.from(rmax, (r, q) => Math.max(0, 1 - area[q] / (2 * Math.PI * r * (T1 - T0) / NB))).map((v, q, a) => (a[Math.max(0, q - 1)] + 2 * v + a[Math.min(NB - 1, q + 1)]) / 4);
  const e1 = Math.abs(A[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], k1 = e1[0] * A[0] + e1[1] * A[1] + e1[2] * A[2]; let U = e1.map((v, k) => v - A[k] * k1); const ul = Math.hypot(...U); U = U.map(v => v / ul); const V = [A[1] * U[2] - A[2] * U[1], A[2] * U[0] - A[0] * U[2], A[0] * U[1] - A[1] * U[0]];
  const SEG = 128, pos = [], nrm = [], ao = [], idx = []; for (let q = 0; q < NB; q++) { const t = T0 + (q + 0.5) * (T1 - T0) / NB, r = rmax[q] + (q === 0 || q === NB - 1 ? 0 : 0.002), dr = (rmax[Math.min(NB - 1, q + 1)] - rmax[Math.max(0, q - 1)]) / ((T1 - T0) / NB * (Math.min(NB - 1, q + 1) - Math.max(0, q - 1))), nl = Math.hypot(1, dr);
    for (let i = 0; i <= SEG; i++) { const f = i / SEG * 2 * Math.PI, c = Math.cos(f), s = Math.sin(f); for (let k = 0; k < 3; k++) { const e = U[k] * c + V[k] * s; pos.push(O[k] + A[k] * t + e * r); nrm.push((e - A[k] * dr) / nl); } ao.push(Math.round(255 * Math.max(0, 1 - 1.5 * open[q])), 255); if (q && i) { const v = pos.length / 3 - 1, w = v - SEG - 1; idx.push(w - 1, w, v - 1, v - 1, w, v); } } }
  const band = synth('prop_band', 'Spinner, blade openings blurred', g, 'fast', [{ mat: chrome[0].mat, name: 'chrome', pos: Float64Array.from(pos), nrm: Float32Array.from(nrm), ao: Uint8Array.from(ao), idx: Uint32Array.from(idx), noBake: true }]); void band; stat.spinner_openings = Math.round(100 * Math.max(...open)) / 100; }

// the winglets' static wicks: the source hangs them at the tip's butt line, 30 mm below the tip, where the canted trailing edge is 37 mm further inboard - they stood
// clear of the winglet in the air; moved onto its trailing edge (glTF X = butt line, Z = station)
for (const p of kept) if (/^winglet_[RL]$/.test(p.id)) for (const x of p.prims) if (x.name === 'black') { let n = 0; for (let i = 0; i < x.pos.length; i += 3) if (Math.abs(x.pos[i]) > 8.12 && x.pos[i + 2] > 7.0) { x.pos[i] -= Math.sign(x.pos[i]) * 0.037; x.pos[i + 2] -= 0.017; n++; } if (n) stat.wicks = (stat.wicks || 0) + 1; }
// the source writes the winglets' flat lamp lenses with a normal along the leading edge, more than 45 deg off their faces: the faces' own normal instead
for (const p of kept) for (const x of p.prims) { if (!/^light_/.test(x.name) || x.inside) continue; const N = new Float64Array(x.pos.length), done = new Uint8Array(x.pos.length / 3); let off = 0;
  for (let t = 0; t < x.idx.length; t += 3) { const I = [x.idx[t], x.idx[t + 1], x.idx[t + 2]], [a, b, c] = I.map(v => [0, 1, 2].map(k => x.pos[v * 3 + k])), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (l < 1e-12) continue;
    for (const v of I) { let q = 0; for (let k = 0; k < 3; k++) { N[v * 3 + k] += n[k]; q += n[k] / l * x.nrm[v * 3 + k]; } if (q < 0.7) { done[v] = 1; off++; } } }
  if (!off) continue; stat.lens_normals = (stat.lens_normals || 0) + done.reduce((s, v) => s + v, 0); for (let v = 0; v < done.length; v++) if (done[v]) { const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1; for (let k = 0; k < 3; k++) x.nrm[v * 3 + k] = N[v * 3 + k] / l; } }

// the lenses of the lamps on the legs are discs whose normals point aft, into the lamp: turned forward, the way the lamp shines (glb.js lampShape takes the side
// a one-sided lamp shows to from them, and hid the lit landing lights from ahead)
for (const p of kept) if (/^gear_/.test(p.id)) for (const x of p.prims) if (x.name === 'lens') { let z = 0; for (let i = 2; i < x.nrm.length; i += 3) z += x.nrm[i]; if (z <= 0.5 * x.nrm.length / 3) continue; stat.lenses_turned = (stat.lenses_turned || 0) + 1;
  for (let i = 0; i < x.nrm.length; i++) x.nrm[i] = -x.nrm[i]; for (let t = 0; t < x.idx.length; t += 3) { const v = x.idx[t]; x.idx[t] = x.idx[t + 1]; x.idx[t + 1] = v; } }

// the exhaust stacks are open tubes at their inner end, where the engine (left out) would be: from behind one saw the blue cowl through them. A dark wall closes each bore
// 0.30 m from the centre line, ahead of the bend
{ const p = kept.find(q => q.id === 'exhaust_stacks'), soot = p.prims.find(x => x.name === 'exhaust_soot'), pos = [], nrm = [], idx = [], X0 = 0.30;
  for (const s of [-1, 1]) { let Q = []; for (let i = 0; i < soot.pos.length; i += 3) if (Math.abs(soot.pos[i] * s - X0) < 0.012) Q.push([soot.pos[i + 1], soot.pos[i + 2]]); const c = [0, 1].map(k => (Math.min(...Q.map(q => q[k])) + Math.max(...Q.map(q => q[k]))) / 2); if (Q.length < 24) throw new Error('exhaust bore not found');
    const NA = 48, r = new Float64Array(NA); for (const q of Q) { const a = Math.floor(((Math.atan2(q[1] - c[1], q[0] - c[0]) / (2 * Math.PI)) % 1 + 1) % 1 * NA); r[a] = Math.max(r[a], Math.hypot(q[0] - c[0], q[1] - c[1])); } for (let i = 0; i < NA; i++) if (!r[i]) { let k = 1; while (!r[(i + k) % NA] && k < NA) k++; r[i] = r[(i + k) % NA]; }
    const b = pos.length / 3; for (const f of [0.15, 0.45, 0.75, 1]) for (let i = 0; i < NA; i++) { const a = (i + 0.5) / NA * 2 * Math.PI; pos.push(s * X0, c[0] + Math.cos(a) * r[i] * f, c[1] + Math.sin(a) * r[i] * f); nrm.push(s, 0, 0); }
    for (let q = 0; q < 3; q++) for (let i = 0; i < NA; i++) { const j = (i + 1) % NA, v = b + q * NA; idx.push(v + i, v + j, v + NA + i, v + j, v + NA + j, v + NA + i); } for (let i = 1; i < NA - 1; i++) idx.push(b, b + i, b + i + 1); }
  p.prims.push({ mat: soot.mat, name: soot.name, pos: Float64Array.from(pos), nrm: Float32Array.from(nrm), ao: null, idx: Uint32Array.from(idx) }); stat.stacks_closed = 2; }

// the nose-gear doors are perfectly flat slabs in the source: a low sun flashed off the whole blue plank at once, white from end to end. Their normals are turned as on a
// slightly bulged panel, 26 deg over its height and 4 deg over its length, so the flash is a band that runs along it [inf: for the look; the shape stays the source's]
for (const p of kept) if (/^gear_door_N[RL]$/.test(p.id)) { const s = p.id.endsWith('R') ? 1 : -1, O = p.extras.pivot.origin; for (const x of p.prims) { let y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < x.pos.length; i += 3) { y0 = Math.min(y0, x.pos[i + 1]); y1 = Math.max(y1, x.pos[i + 1]); z0 = Math.min(z0, x.pos[i + 2]); z1 = Math.max(z1, x.pos[i + 2]); } void O;
  for (let i = 0; i < x.pos.length; i += 3) { if (Math.abs(x.nrm[i]) < 0.8) continue; const out = Math.sign(x.nrm[i]) * s, a = 26 * Math.PI / 180 * ((x.pos[i + 1] - y0) / (y1 - y0) - 0.5) * out, b = 4 * Math.PI / 180 * ((x.pos[i + 2] - z0) / (z1 - z0) - 0.5) * out, v = [x.nrm[i], x.nrm[i + 1] + Math.tan(a), x.nrm[i + 2] + Math.tan(b)], l = Math.hypot(...v); for (let k = 0; k < 3; k++) x.nrm[i + k] = v[k] / l; } } stat.doors_bent = (stat.doors_bent || 0) + 1; }
// ... and the gap round them was bare: shut, it broke into dots under the nose of a passing aircraft. A 4 mm seal round each door's outer face: a rim of its paint and a dark line on it
for (const p of kept) if (/^gear_door_N[RL]$/.test(p.id)) { const s = p.id.endsWith('R') ? 1 : -1; for (const x of p.prims.slice()) { const r = G.skirt(x, (n) => n[0] * s > 0.75, 0.004, 0.0008); if (r) { p.prims.push(r, { ...r, pos: r.pos.slice(), nrm: r.nrm.slice(), idx: r.idx.slice(), mat: json.materials.findIndex(m => m.name === 'seam'), name: 'seam', line: true }); stat.door_seals = (stat.door_seals || 0) + 1; } } }

// ---------------------------------------------------------------- weld: strokes and skins share their edges exactly
const welds = new Map(); for (const p of kept) { const c = chain(p), k = (c.length ? c[0].id : 'static') + (p.extras.show ? '#' + p.extras.show : ''); if (!welds.has(k)) welds.set(k, []); welds.get(k).push(...p.prims); }
for (const L of welds.values()) stat.welded += G.weld(L, 1.2e-4);
for (const L of welds.values()) stat.stitched = (stat.stitched || 0) + G.stitch(L);
// The outlines of the airstair door, the cargo door and the exit hatch: a 7 mm dark band on the skin round each opening (part door_frames, 0.8 mm proud of it) and inside it the
// open gap of 4 mm. Both are thinner than a pixel from 13 m on and came and went in pieces as the camera moved. The band becomes a line on the skin like the panel lines (it lies
// on whole skin), and the gap is closed by a rim of the door in the paint beside it, 0.8 mm down
{ const out = (n, p) => { const y = p[1] - 1.85, l = Math.hypot(p[0], y) || 1; return (n[0] * p[0] + n[1] * y) / l > 0.7; }, F = kept.find(p => p.id === 'door_frames'), sub = (x, T) => { const re = new Map(), P = [], N = [], A = x.ao && [], I = []; for (const t of T) for (let k = 0; k < 3; k++) { const v = x.idx[t + k]; let q = re.get(v); if (q === undefined) { re.set(v, q = re.size); for (let c = 0; c < 3; c++) { P.push(x.pos[v * 3 + c]); N.push(x.nrm[v * 3 + c]); } if (A) A.push(x.ao[v * 2], x.ao[v * 2 + 1]); } I.push(q); } return { ...x, pos: Float64Array.from(P), nrm: Float32Array.from(N), ao: A && Uint8Array.from(A), idx: Uint32Array.from(I) }; };
  for (const x of F.prims.filter(q => q.name === 'seam')) { const on = [], rest = []; for (let t = 0; t < x.idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(q => x.pos[x.idx[t + k] * 3 + q])), u = b.map((q, i) => q - a[i]), w = c.map((q, i) => q - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); (l > 1e-14 && (out(n.map(q => q / l), a) || out(n.map(q => -q / l), a)) ? on : rest).push(t); }
    F.prims = F.prims.filter(q => q !== x); if (rest.length) F.prims.push(sub(x, rest)); if (on.length) F.prims.push({ ...sub(x, on), line: true }); stat.door_band_tris = (stat.door_band_tris || 0) + on.length; }
  for (const id of ['door_airstair', 'door_cargo', 'exit_hatch']) { const p = kept.find(q => q.id === id), r = G.outlineRim(p.prims.filter(x => /^paint_/.test(x.name)), out, 0.004, 0.0008); p.prims.push(...r); (stat.door_rim_tris || (stat.door_rim_tris = {}))[id] = G.triCount(r); if (!r.length) throw new Error('no outline: ' + id);
    const c = chain(p), k = (c.length ? c[0].id : 'static') + (p.extras.show ? '#' + p.extras.show : ''); welds.get(k).push(...r); } }
// panel lines out of the skins
{ const by = new Map(); for (const p of kept) { if (INTERIOR(p)) continue; const c = chain(p), k = (c.length ? c[0].id : 'static') + (p.extras.show ? '#' + p.extras.show : ''); if (!by.has(k)) by.set(k, []); by.get(k).push({ part: p, prims: p.prims.slice() }); } const F = []; for (const L of by.values()) F.push(...G.lines(L, { names: LINE_MATS, maxWidth: LINE_MAX }));
  stat.lines = F.length; stat.line_m = Math.round(F.reduce((a, f) => a + f.length, 0)); say('lines:', F.length, 'strips,', stat.line_m, 'm'); if (REPORT) for (const f of F) console.log('   ', JSON.stringify(f));
  welds.clear(); for (const p of kept) { const c = chain(p), k = (c.length ? c[0].id : 'static') + (p.extras.show ? '#' + p.extras.show : ''); if (!welds.has(k)) welds.set(k, []); welds.get(k).push(...p.prims); } }
// long triangles split for the baked light: the legs, struts and brakes to 50 mm (an oleo has vertices only at its hidden ends), the airframe to 250 mm
{ const lit = (p) => p.prims.filter(x => !x.noBake && !/^light_|^lens$/.test(x.name) && json.materials[x.mat].alphaMode !== 'BLEND'); for (const p of kept) if (!INTERIOR(p)) stat.split = (stat.split || 0) + G.refine(DOOR.test(p.id) ? lit(p).filter(x => DOOR_SKIN.test(x.name)) : lit(p), chain(p).some(q => /^(gear|brace)$/.test(kindOf(q))) ? 0.05 : 0.25); }
say('read', stat.source, 'triangles;', kept.length, 'parts kept; vertices moved to a shared edge position', stat.welded, ', added on open edges', stat.stitched, ', triangles split', stat.split);

// ---------------------------------------------------------------- cabin and flight deck, and the doors' cabin side
// steps, latches and jambs on the doors' cabin side go by the names of metals the outside has too: they get names of their own, by which the runtime counts them as cabin
// (js/aircraft/models.js AC_MAT: lit through the windows, and not drawn edge-on, when they came through the door's skin as thin ticks at 30 m)
const cabinMats = new Map(), cabinSide = (i) => { const m = json.materials[i]; if (m.alphaMode === 'BLEND' || AC_MAT({ name: m.name, cls: 'opaque' }) >= 22) return i; if (!cabinMats.has(i)) { cabinMats.set(i, json.materials.length); json.materials.push({ ...m, name: 'cabin_' + m.name }); } return cabinMats.get(i); };
const outer = (x) => { if (x.name !== 'metal_dark' || G.triCount([x]) < 500) return false; for (let i = 0; i < x.pos.length; i += 3) { const y = x.pos[i + 1] - 1.85; if ((x.nrm[i] * x.pos[i] + x.nrm[i + 1] * y) / Math.hypot(x.pos[i], y) < 0.7) return false; } return true; };
for (const p of kept) {
  const sel = INTERIOR(p) ? p.prims : DOOR.test(p.id) ? p.prims.filter(x => !DOOR_SKIN.test(x.name) && !x.line) : []; if (!sel.length) continue;
  const rest = p.prims.filter(x => !sel.includes(x)), before = G.triCount(sel); for (const x of sel) if (!x.ao) x.ao = new Uint8Array(x.pos.length / 3 * 2).fill(255);
  // surfaces of the doors with no baked light: between the walls, dark
  if (DOOR.test(p.id)) for (const x of sel) if (x.ao.every(v => v === 255)) x.ao.fill(40);
  // (the release handle of each door is a patch on the outer skin, 1.2 mm proud: it keeps its metal)
  if (DOOR.test(p.id)) for (const x of sel) { if (outer(x)) { (stat.door_handles || (stat.door_handles = [])).push(p.id); continue; } x.mat = cabinSide(x.mat); x.name = json.materials[x.mat].name; }
  const out = G.split(G.simplify(S, G.merge(sel), INT_ERR)); for (const x of out) { x.name = json.materials[x.mat].name; x.inside = true; }
  p.prims = [...rest, ...out]; stat.interior_before += before; stat.interior_after += G.triCount(out);
}
if (new Set(stat.door_handles).size !== 3) throw new Error('outer door handles: ' + stat.door_handles);
say('interior', stat.interior_before, '->', stat.interior_after, '; handles on', stat.door_handles.join(', '));

// ---------------------------------------------------------------- ambient visibility of the exterior; triangles no ray reaches
const soup = (sel) => { const L = []; for (const p of kept) if (sel(p)) for (const x of p.prims) if (json.materials[x.mat].alphaMode !== 'BLEND' && !x.line) L.push(x); const o = new Float32Array(G.triCount(L) * 9); let k = 0; for (const x of L) for (const v of x.idx) { o[k++] = x.pos[v * 3]; o[k++] = x.pos[v * 3 + 1]; o[k++] = x.pos[v * 3 + 2]; } return o; };
const top = (p) => { const c = chain(p); return c.length ? kindOf(c[c.length - 1]) : null; }, still = (p) => !top(p) || top(p) === 'door';
const GEAR = new Set(['gear', 'gear_door', 'brace']);
// occluders: 0 the airframe alone (what moves must not leave its shade on the skin or in the coves), 1 the airframe with the gear down, 2 with the propeller,
// 3 with the round tyres of the air; the others nothing but the moving part itself: flaps, control surfaces and tabs come out of their coves
const occ = [soup(still), soup(p => still(p) || (GEAR.has(top(p)) && p.extras.show !== 'air')), soup(p => still(p) || (top(p) === 'spin' && p.extras.show !== 'fast')), soup(p => still(p) || (GEAR.has(top(p)) && p.extras.show !== 'ground'))], jobs = [];
const own = new Map();
for (const p of kept) { const L = p.prims.filter(x => !x.inside && !x.noBake && !/^light_|^lens$/.test(x.name)); if (!L.length) continue; const t = top(p); let o = still(p) ? 0 : GEAR.has(t) ? (p.extras.show === 'air' ? 3 : 1) : t === 'spin' ? 2 : -1;
  if (o < 0) { const r = chain(p).pop(); if (!own.has(r.id)) { own.set(r.id, occ.length); occ.push(soup(q => { const c = chain(q); return c.length && c[c.length - 1].id === r.id; })); } o = own.get(r.id); }
  jobs.push({ prims: L, occ: o, p }); }
// (--cache=<file>: development only - the bake of an identical run, by vertex count)
const cache = opt('cache'), flatJobs = jobs.flatMap(j => j.prims);
if (cache && fs.existsSync(cache)) { const C = v8.deserialize(fs.readFileSync(cache)); if (C.length !== flatJobs.length) throw new Error('stale --cache'); flatJobs.forEach((x, i) => { if (C[i].hidden.length !== x.pos.length / 3) throw new Error('stale --cache'); x.ao = C[i].ao; x.hidden = C[i].hidden; }); }
else { await G.bakeAmbient(jobs, occ, { rays: RAYS, threads: 2 }); if (cache) fs.writeFileSync(cache, v8.serialize(flatJobs.map(x => ({ ao: x.ao, hidden: x.hidden })))); }
for (const L of welds.values()) { const q = L.filter(x => x.hidden); if (q.length) G.smoothAmbient(q, { fill: true }); }
const gone = new Map(), solid = jobs.map(j => ({ ...j, prims: j.prims.filter(x => !x.line) })); { const flat = solid.flatMap(j => j.prims); (await G.hiddenFaces(solid, occ, { rays: RAYS, threads: 2, keep: /^(exhaust|inlet_dark)/ })).forEach((h, i) => gone.set(flat[i], h)); }
// lamp domes are whole ellipsoids set half into their bases: the buried half goes (the lamp's seen share is counted over its surface, glb.js lampTables)
{ const L = kept.filter(p => still(p)).flatMap(p => p.prims.filter(x => !x.inside && /^light_/.test(x.name))), T = L.map(x => ({ pos: x.pos, nrm: x.nrm })); await G.bakeAmbient([{ prims: T, occ: 0 }], occ.slice(0, 1), { rays: RAYS, threads: 1 }); L.forEach((x, i) => { x.hidden = T[i].hidden; }); }
for (const p of kept) if (still(p)) for (const x of p.prims) { if (!x.hidden || x.line || json.materials[x.mat].alphaMode === 'BLEND') continue; const I = [], H = gone.get(x);
  for (let t = 0; t < x.idx.length; t += 3) if (H ? H[t / 3] : x.hidden[x.idx[t]] && x.hidden[x.idx[t + 1]] && x.hidden[x.idx[t + 2]]) stat.hidden++; else I.push(x.idx[t], x.idx[t + 1], x.idx[t + 2]); x.idx = Uint32Array.from(I); }
for (const p of kept) p.prims = p.prims.filter(x => x.idx.length);
say('ambient visibility baked;', stat.hidden, 'hidden triangles left out');

// ---------------------------------------------------------------- far and shadow levels, one simplification per moving group across its parts and materials
const groups = new Map(); kept.forEach((p, i) => { const c = chain(p), k = (c.length ? c[0].id : 'static') + (p.extras.show ? '#' + p.extras.show : ''); for (const x of p.prims) { if (x.line) continue; const key = k + (json.materials[x.mat].alphaMode === 'BLEND' ? '|glass' : x.inside ? '|in' : '|out'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push({ ...x, mat: i * 1000 + x.mat }); } });
const levels = kept.map(p => [p.prims.filter(x => !x.line), [], [], p.prims.filter(x => x.line)]);
for (const [key, L] of groups) { const inside = key.endsWith('|in'), glass = key.endsWith('|glass'), lamps = L.filter(x => /^light_|^lens$/.test(x.name)), rest = L.filter(x => !lamps.includes(x));
  const put = (lod, prims) => { for (const x of prims) levels[Math.floor(x.mat / 1000)][lod].push({ ...x, mat: x.mat % 1000 }); };
  put(1, lamps); if (!rest.length) continue; const m = G.merge(rest); put(1, G.split(G.relight(G.simplify(S, m, inside ? FAR_INT : FAR), m, { reach: inside ? 0.02 : 0.004 })));
  if (!glass) put(2, G.split(G.simplify(S, m, { ...(inside ? SHADOW_INT : SHADOW), prune: true }))); }
stat.overlapped = G.overlapShadow(kept.map((p, i) => ({ kind: kindOf(p), prims: levels[i][2] })));   // no sun through the slots of the control surfaces
const cnt = (l) => levels.reduce((s, L) => s + G.triCount(L[l]), 0); stat.near = cnt(0); stat.far = cnt(1); stat.shadow = cnt(2); stat.line_tris = cnt(3); say('levels: near', stat.near, 'far', stat.far, 'shadow', stat.shadow, 'lines', stat.line_tris);
if (REPORT) kept.forEach((p, i) => console.log('  ' + p.id.padEnd(22), levels[i].map(L => String(G.triCount(L)).padStart(7)).join(' '), [...new Set(p.prims.map(x => x.name))].join(' ')));

// ---------------------------------------------------------------- write
const index = new Map(kept.map((p, i) => [p.node, i])), upKept = (p) => { let q = byNode.get(p.parent); while (q && !index.has(q.node)) q = byNode.get(q.parent); return q ? index.get(q.node) : -1; };
const packed = G.writePacked(json, kept.map((p, i) => ({ id: p.id, parent: upKept(p), at: p.at, levels: levels[i],
  extras: { part: p.id, name: p.extras.name, group: p.extras.group, ...(p.extras.show ? { show: p.extras.show } : {}), ...(kindOf(p) ? { pivot: p.extras.pivot } : {}) } })), { E, step: 5e-5, nbits: 15,
  asset: { generator: 'hwd3d/tools/models/pc12/import_pc12.mjs', copyright: 'own work of this repository (pc12/)' }, note: `from ${SRC.glb} @ ${SRC.commit}, sha256 ${SRC.sha256}` });
const file = opt('out') ? path.resolve(opt('out')) : path.join(OUT, 'pc12.glb'); fs.writeFileSync(file, packed.buf);
say(`${path.relative(HWD, file)}: ${packed.buf.length} bytes (${packed.nv} vertices, ${packed.ni / 3} triangles in three levels; compressed alone:`, JSON.stringify(packed.sizes) + ')');
if (opt('out')) process.exit(0);

// ---------------------------------------------------------------- meta (the runtime's own conversion: the recorded frame is the app's) and provenance
const m = convertGLB(await unpackGLB(fs.readFileSync(file)), MODEL_LOAD_OPTS('PC12')), meta = JSON.parse(srcMeta.toString()), r3 = (v) => Math.round(v * 1000) / 1000, glbSha = sha(file);
const out = {
  _provenance: { source: `${SRC.glb} + ${SRC.meta} of branch ${SRC.branch} (this repository: the from-scratch parametric PC-12 PRO model, its notes in pc12/CLAUDE.md of that branch), exterior at full tessellation, cabin simplified (docs/phase3_models.md section 16)`,
    commit, commit_date: date, source_sha256: SRC.sha256, source_meta_sha256: sha(srcMeta), glb_sha256: glbSha, licence: 'own work (this repository)',
    made_by: 'hwd3d/tools/models/pc12/import_pc12.mjs', made_with: `meshoptimizer ${MESHOPT} (MIT; offline tool, nothing of it is in the file), node ${process.versions.node}`, triangles: stat,
    facts: 'dimensions and configuration facts with their sources: pc12/CLAUDE.md "Sourced facts" (Pilatus, POH NGX, EASA TCDS, Jane\'s); contours, airfoils, interior and livery are estimated / reconstructed ("Estimated / reconstructed" there)',
    livery: 'the pc12 project\'s blue scheme (pc12/model/livery.py), reconstructed from photographs of a real PC-12 PRO; no registration, logo or lettering' },
  frame: { note: 'hwd3d aircraft local frame (+x forward, +y up, +z starboard, origin = main-gear ground contact on pc12\'s own ground plane), measured by js/aircraft/glb.js convertGLB with js/aircraft/models.js MODEL_LOAD_OPTS',
    origin_gl: m.originGl.map(r3), contacts: Object.fromEntries(Object.entries(m.contacts).filter(([k]) => k !== 'parts').map(([k, v]) => [k, v && v.map(r3)])),
    wheelbase_m: r3(m.wheelbase), track_m: r3(m.track), bbox_local: m.bbox.map(r3), length_m: r3(m.bbox[3] - m.bbox[0]), span_m: r3(m.bbox[5] - m.bbox[2]), height_m: r3(m.bbox[4]), nose_to_main_m: r3(m.bbox[3]), nose_to_nosewheel_m: r3(m.bbox[3] - m.contacts.nose[0]),
    // a 'src' field holds only obs / inf (tools/check_airport.py); an anchor is a model position: inf unless its text says [obs] and nothing inferred
    lights: Object.fromEntries(Object.entries(m.lights).map(([k, v]) => [k, v && { p: v.p.map(r3), part: v.part >= 0 ? m.parts[v.part].id : null, src: /\[obs/.test(v.src || '') && !/inf/.test(v.src || '') ? 'obs' : 'inf', basis: v.src || null }])),
    tris_drawn: m.stats.lodTris },
  checks: meta.checks, wing: meta.wing, stats: { source_parts: all.length, parts: kept.length, tris: m.stats.tris, verts: m.stats.verts },
  parts: kept.map((p, i) => { const b = meta.bom.find(x => x.id === p.id) || {}; return { id: p.id, name: p.extras.name, group: p.extras.group, note: b.note, tris: levels[i].map(G.triCount), source_tris: b.tris, info: b.info || null }; }),
  pivots: m.parts.filter(p => p.pivot).map(p => ({ id: p.id, kind: p.pivot.kind, ...Object.fromEntries(Object.entries(p.pivot.raw).filter(([k]) => !['origin', 'axis', 'A', 'B0', 'K0', 'bend', 'travel'].includes(k))) })),
};
fs.writeFileSync(path.join(OUT, 'pc12_meta.json'), JSON.stringify(out, null, 1) + '\n');
const SF = path.join(OUT, 'SOURCES.json'); const J = fs.existsSync(SF) ? JSON.parse(fs.readFileSync(SF, 'utf8')) : {};
J['pc12.glb'] = { url: null, source: `${SRC.glb} @ ${commit} (${date}, branch ${SRC.branch}), this repository, sha256 ${SRC.sha256}; exterior at full tessellation, cabin simplified, ambient visibility baked, packed (${PACK}: js/aircraft/glb.js) - owner decision OD5 (2026-12-22)`,
  sha256: glbSha, licence: 'own work (this repository); no third-party geometry or texture', made_by: 'pc12/model/build.py of that branch (loftkit, plain Python + numpy); hwd3d/tools/models/pc12/import_pc12.mjs', overrides: null,
  note: `Pilatus PC-12 PRO (NGX) parametric model, ${kept.length} of ${all.length} parts, pivots in node extras. Sourced dimensions in pc12/CLAUDE.md; reconstructed contours marked there. Its blue paint is the pc12 project\'s reconstruction of a real PC-12 PRO\'s scheme from photographs; no registration, logo or lettering.` };
J['pc12_meta.json'] = { url: null, source: `subset of ${SRC.meta} @ ${commit} + the frame measured by js/aircraft/glb.js`, sha256: sha(path.join(OUT, 'pc12_meta.json')), licence: 'own work (this repository)', made_by: 'hwd3d/tools/models/pc12/import_pc12.mjs' };
otherSources(J); fs.writeFileSync(SF, JSON.stringify(J, null, 1) + '\n');
say(`origin_gl ${out.frame.origin_gl}, wheelbase ${out.frame.wheelbase_m}, track ${out.frame.track_m}, L ${out.frame.length_m} span ${out.frame.span_m} H ${out.frame.height_m}, nose -> main ${out.frame.nose_to_main_m}, nose -> nose wheel ${out.frame.nose_to_nosewheel_m}`);
