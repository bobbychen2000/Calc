// The generated index of the fleet models (package B; docs/phase3_fleet_design.md 1.1, 3.5, 6): from the packed files' metas to js/aircraft/fleet_index.js and
// js/aircraft/models/fleet/SOURCES.json.
//
//   node tools/models/fleet/pack/registry.mjs [--from=<dir>] [--types=c172,sr22] [--demo] [--out=<dir>] [--install] [--check]          (from hwd3d/)
//      --from      directory of the packed pairs (default js/aircraft/models/fleet; --from=out/fleet/pack for a look at types not installed yet)
//      --out       where the two files go (default out/fleet/build/registry)          --install   write them into js/aircraft/ (package I; only types in js/aircraft/models/fleet)
//      --demo      let the library's smoke test in (for the renderer's first tests; refused with --install)          --check   exit code 1 when the files in js/ are not what this would write
//
// fleet_index.js exports
//   FLEET     { <ICAO>: { file, sha256, bytes, name, cls, livery, frame, originGl | null, power, rotor, rivets, look, deck, layouts, exclude, lamps, tris, pivots } }
//               file       name in js/aircraft/models/fleet/                frame    { L, span, H, xMain, xNose, track, wheelbase } as js/aircraft/models.js MODELS[..].frame
//                                                                                    + tail { d, h }: metres behind and above the main contact, what touches first when the nose comes up (fixed wing)
//               cls        single_hw | single_lw | jet | heli              livery   the class of the palette weights: single | jet | heli
//               originGl   only for types without tyres (skids): convertGLB cannot measure their origin; null = measured from the tyres
//               layouts    { name: { note, side, plan } }, the zones of lib/livery.py export_layouts: rest frame of the app, a = metres forward; a line has d > 0 on the RIGHT of its
//                          direction, an area d < 0 inside; curve points thinned to 0.2 mm        exclude   ['layout:Palette', '*:Palette']
//               pivots     { kind: count }, what kinematics.js must know
//   ALIASES   { <other designator>: <ICAO> }          FLEET_BYTES   sum of the files
import fs from 'node:fs';
import path from 'node:path';
import { HWD, SHIPPED, BUILD, opt, flag, sha, rel, json as readJson, say } from './common.mjs';

/** Douglas-Peucker: the points of a polyline that keep it within tol metres. */
export function thin(P, tol = 2e-4) { if (P.length < 3) return P; const keep = new Uint8Array(P.length), st = [[0, P.length - 1]]; keep[0] = keep[P.length - 1] = 1;
  while (st.length) { const [a, b] = st.pop(), [x0, y0] = P[a], ux = P[b][0] - x0, uy = P[b][1] - y0, l = Math.hypot(ux, uy); let w = tol, at = -1; for (let i = a + 1; i < b; i++) { const dx = P[i][0] - x0, dy = P[i][1] - y0, d = l > 1e-9 ? Math.abs(dx * uy - dy * ux) / l : Math.hypot(dx, dy); if (d > w) { w = d; at = i; } } if (at >= 0) { keep[at] = 1; st.push([a, at], [at, b]); } } return P.filter((_, i) => keep[i]); }
const r4 = (v) => (Array.isArray(v) ? v.map(r4) : typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r4(x)])) : v);
const zone = (z) => z && { ...z, curves: (z.curves || []).map(c => ({ ...c, pts: thin(c.kind === 'area' ? [...c.pts, c.pts[0]] : c.pts).slice(0, c.kind === 'area' ? -1 : undefined) })) };

export function entry(meta) {
  const f = meta.frame, tail = (meta.packed.frame || {}).tail, kinds = {}; for (const p of meta.pivots) kinds[p.kind] = (kinds[p.kind] || 0) + 1; const tyres = meta.parts.some(p => (p.materials || []).some(m => /^tire/.test(m)));
  return r4({ file: null, sha256: meta._provenance.glb_sha256, bytes: meta.packed.bytes.file, name: meta.name, cls: meta.cls, livery: meta.livery_class, frame: Object.fromEntries([...['L', 'span', 'H', 'xMain', 'xNose', 'track', 'wheelbase'].map(k => [k, f[k] ?? null]), ...(tail ? [['tail', { d: tail.d, h: tail.h }]] : [])]), originGl: tyres ? null : f.originGl,
    power: meta.power, rotor: meta.livery_class === 'heli' ? meta.rotor : null, rivets: meta.rivets, look: meta.look, deck: Object.keys(meta.deck || {}).length ? meta.deck : null, layouts: meta.layouts && Object.fromEntries(Object.entries(meta.layouts).map(([k, l]) => [k, { ...l, side: zone(l.side), plan: zone(l.plan) }])), exclude: (meta.livery || {}).exclude || [], lamps: meta.packed.lamps ? meta.packed.lamps.n : 0, tris: Object.fromEntries(['L0', 'L1', 'L2', 'L3', 'S0'].map(k => [k, meta.packed.triangles[k]])), pivots: kinds });
}
export function indexText(metas) {   // metas: [{ stem, meta }]
  const E = metas.map(({ stem, meta }) => [meta.icao, { ...entry(meta), file: stem + '.glb' }]).sort((a, b) => a[0].localeCompare(b[0])), AL = {}; for (const { meta } of metas) for (const a of meta.aliases || []) { if (AL[a] || E.some(([k]) => k === a)) throw new Error(`alias ${a} of ${meta.icao} is taken`); AL[a] = meta.icao; }
  return `// GENERATED by tools/models/fleet/pack/registry.mjs from the metas of js/aircraft/models/fleet/: do not edit. Fields: header of that file.\n// Own models of this repository (docs/phase3_fleet_design.md); facts and their sources: tools/models/fleet/types/<type>/FACTS.md.\nexport const FLEET = {\n${E.map(([k, e]) => `  ${JSON.stringify(k)}: ${JSON.stringify(e)},\n`).join('')}};\nexport const ALIASES = ${JSON.stringify(AL)};\nexport const FLEET_BYTES = ${E.reduce((s, [, e]) => s + e.bytes, 0)};\n`;
}
export function sourcesText(dir, metas) {
  const J = {}; for (const { stem, meta } of metas) { const pv = meta._provenance; J[stem + '.glb'] = { url: null, source: `tools/models/fleet/build.py ${stem} (sources tree sha256 ${pv.sources_tree_sha256}), then tools/models/fleet/pack/fleet_pack.mjs; per-file hashes in ${stem}_meta.json _provenance`, sha256: sha(path.join(dir, stem + '.glb')), licence: 'own work (this repository); no third-party geometry, drawing, logo or paint scheme', facts: 'hwd3d/' + pv.facts, rebuild: pv.rebuild,
      note: `${meta.name}: exterior model with four levels and a shadow level, lamp tables, no registration, logo or lettering (D1); dimensions with their sources in ${pv.facts}` };
    J[stem + '_meta.json'] = { url: null, source: `written with ${stem}.glb`, sha256: sha(path.join(dir, stem + '_meta.json')), licence: 'own work (this repository)', made_by: pv.made_by }; }
  return JSON.stringify(Object.fromEntries(Object.keys(J).sort().map(k => [k, J[k]])), null, 1) + '\n';
}

/** The exclusions are kept in js/aircraft/livery_tables.js EXCLUDE; a type repeats them in its params.py for its own pictures, and the two must agree. */
async function excluded(metas) { const f = path.join(HWD, 'js/aircraft/livery_tables.js'); if (!fs.existsSync(f)) return; const { EXCLUDE } = await import(f); for (const { meta } of metas) { if (meta.icao === 'DEMO') continue; const a = [...(EXCLUDE[meta.icao] || [])].sort(), b = [...((meta.livery || {}).exclude || [])].sort(); if (a.join() !== b.join()) throw new Error(`${meta.icao}: exclusions differ: livery_tables.js [${a}], params.py [${b}]`); } }

async function main() {
  const dir = path.resolve(HWD, opt('from', rel(SHIPPED))), want = opt('types') ? new Set(opt('types').split(',')) : null, metas = !fs.existsSync(dir) ? [] : fs.readdirSync(dir).filter(f => f.endsWith('_meta.json')).map(f => f.slice(0, -10)).filter(s => !want || want.has(s)).filter(s => flag('demo') || s !== 'demo').sort().map(stem => ({ stem, meta: readJson(path.join(dir, stem + '_meta.json')) }));
  for (const { stem, meta } of metas) if (sha(path.join(dir, stem + '.glb')) !== meta._provenance.glb_sha256) throw new Error(`${stem}: model and meta file do not belong together`);
  await excluded(metas);
  if (flag('install') && (path.resolve(dir) !== path.resolve(SHIPPED) || flag('demo'))) throw new Error('--install takes what is in ' + rel(SHIPPED) + ' and nothing else');
  const out = { 'fleet_index.js': indexText(metas), 'SOURCES.json': sourcesText(dir, metas) }, home = { 'fleet_index.js': path.join(HWD, 'js/aircraft/fleet_index.js'), 'SOURCES.json': path.join(SHIPPED, 'SOURCES.json') };
  if (flag('check')) { const bad = Object.keys(out).filter(k => !fs.existsSync(home[k]) || fs.readFileSync(home[k], 'utf8') !== out[k]); console.log(bad.length ? 'NOT current: ' + bad.map(k => rel(home[k])).join(', ') : 'current'); return bad.length ? 1 : 0; }
  const to = path.resolve(HWD, opt('out', rel(path.join(BUILD, 'registry')))); for (const k of Object.keys(out)) { const f = flag('install') ? home[k] : path.join(to, k); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, out[k]); say(rel(f), out[k].length, 'bytes'); }
  say(`${metas.length} types: ${metas.map(m => m.meta.icao).join(' ') || '(none)'}`); return 0;
}
process.exit(await main());
