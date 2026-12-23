// Fleet packer (package B; docs/phase3_fleet_design.md 4): the plain .glb of tools/models/fleet/build.py -> the file the app loads.
//
//   nice -n 19 node tools/models/fleet/pack/fleet_pack.mjs c172 [options]          (from hwd3d/; `_demo` is the library's smoke test)
//      --src=<dir>       where <type>.glb and <type>_meta.json of the builder are (default out/fleet/build)
//      --out=<dir>       where the packed pair goes (default out/fleet/pack)
//      --install         also write it to js/aircraft/models/fleet/ (only a full build without problems and stubs, and inside its limits)
//      --fast            no baked light, no lamp tables: for a look at the shape (sheet.mjs --fast uses it)
//      --exact           L0 as built (to see what its simplification changes; never for the app)
//      --tune='{"L0": {"nw": 1}}'   other values for the table T of levels.mjs (experiments)
//      --rays=96 --threads=1      the bake        --report      triangles per part and level        --meshopt=<package dir>
//
// Writes <type>.glb (HWD_mesh_pack, js/aircraft/glb.js: lod 0 = L0, 1 = L1, 2 = S0, 4 = L2, 5 = L3; the static parts of L2, S0 and L3 on the part `lod_body`; the lamp tables behind the
// geometry, lamps.mjs) and <type>_meta.json (the builder's, plus `packed`: triangles, bytes and movers per level, the frame measured on the packed file, hashes).  The same source file
// and tool give the same bytes.  Exit code 1 when a limit of the type is broken.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { G, GLB, HWD, BASE, BUILD, PACKED, SHIPPED, FLEET, LEVELS, MESHOPT, MODELS, args, opt, flag, words, sha, rel, json as readJson, say, stem, meshopt, splitLevels, modelOf, tailPoint } from './common.mjs';
import { readSource, buildLevels } from './levels.mjs';
import { bakeLamps, lampsBlock, appendLamps } from './lamps.mjs';

export const STEP = 1e-4, NBITS = 13;   // positions in 0.1 mm steps, 13-bit normals (design 4.4)
const r3 = (v) => Math.round(v * 1000) / 1000;
/** The options the app converts a fleet model with (js/aircraft/models.js MODEL_LOAD_OPTS): the origin is given for skids, measured from the tyres otherwise. */
export async function fleetLoadOpts(meta) { const { AC_MAT, AC_PART_MAT } = await MODELS(), tyres = (meta.parts || []).some(p => (p.materials || []).some(m => /^tire/.test(m))); return { name: meta.icao, matId: AC_MAT, partMatId: AC_PART_MAT, ...(tyres ? {} : { originGl: meta.frame.originGl }) }; }

/** Bytes a level takes when its share of every plane is deflated on its own. */
export function levelBytes(g) {
  const X = g.json.extensions[GLB.PACK], raw = zlib.inflateSync(Buffer.from(g.bin.subarray(0, X.bytes))), N = X.nv, M = X.ni, oP = M * 3, oN = oP + N * 9, oA = oN + N * 4, by = {}; let v = 0, i = 0;
  for (const m of g.json.meshes) for (const p of m.primitives) { const e = p.extensions[GLB.PACK], b = by[e.lod || 0] || (by[e.lod || 0] = []); b.push([v, e.nv, i, e.ni]); v += e.nv; i += e.ni; }
  return Object.fromEntries(Object.entries(LEVELS).filter(([, L]) => by[L.lod]).map(([k, L]) => { const S = []; for (let q = 0; q < 3; q++) for (const [, , a, n] of by[L.lod]) S.push(raw.subarray(q * M + a, q * M + a + n)); for (let q = 0; q < 3; q++) for (const [a, n] of by[L.lod]) S.push(raw.subarray(oP + q * N * 3 + a * 3, oP + q * N * 3 + (a + n) * 3));
    for (let q = 0; q < 2; q++) for (const [a, n] of by[L.lod]) S.push(raw.subarray(oN + q * N * 2 + a * 2, oN + q * N * 2 + (a + n) * 2)); for (const [a, n] of by[L.lod]) S.push(raw.subarray(oA + a * 2, oA + (a + n) * 2)); return [k, zlib.deflateSync(Buffer.concat(S), { level: 9, memLevel: 9 }).length]; }));
}
export const sources = () => { const own = fs.readdirSync(path.join(FLEET, 'pack')).filter(f => /^(common|levels|lamps|fleet_pack)\.mjs$/.test(f)).map(f => path.join(FLEET, 'pack', f)); return Object.fromEntries([...own.map(f => ['hwd3d/' + rel(f), sha(f)]), ['hwd3d/tools/models/pc12/glbpack.mjs', sha(path.join(BASE, 'tools/models/pc12/glbpack.mjs'))]]); };

/** source .glb (Buffer) + builder meta -> { buf, stat, records }: everything but the files. */
export async function pack(srcBuf, meta, { fast = false, exact = false, rays = 96, threads = 1, tune = {}, S, E, lamps = !fast && !exact }) {
  const src = readSource(srcBuf), { json, parts, stat } = await buildLevels(src, { S, rays, threads, fast, exact, tune, limits: meta.limits || {} }), index = new Map(parts.map((p, i) => [p.node, i]));
  const packed = G.writePacked(json, parts.map(p => ({ id: p.id, parent: p.parent >= 0 && index.has(p.parent) ? index.get(p.parent) : -1, at: p.at, levels: p.levels,
    extras: { part: p.id, name: p.extras.name, group: p.extras.group, ...(p.extras.show ? { show: p.extras.show } : {}), ...(p.extras.detail ? { detail: true } : {}), ...(p.extras.pivot ? { pivot: p.extras.pivot } : {}), ...(p.anchors ? { light_anchors: p.anchors } : {}) } })),
    { E, step: STEP, nbits: NBITS, asset: { generator: 'hwd3d/tools/models/fleet build.py + pack/fleet_pack.mjs', copyright: 'own work of this repository' }, note: `${meta.icao}: from build.py output sha256 ${sha(srcBuf)}` });
  let buf = packed.buf, records = [];
  if (lamps) {   // on the packed file itself: what the app would have computed.  Rotor blades are no occluders (they turn whenever a lamp is on, as propeller blades: glb.js lampTables)
    const g = await GLB.unpackGLB(buf), m = modelOf(g, { 0: 0, 1: 1 }, await fleetLoadOpts(meta)), rotor = new Set(m.parts.map((p, i) => (p.pivot && p.pivot.was === 'rotor' ? i : -1)).filter(i => i >= 0)), under = (i) => { for (let q = i; q >= 0; q = m.parts[q].parent) if (rotor.has(q)) return true; return false; };
    m.groups = m.groups.filter(x => x.mover < 0 || !under(x.mover)); const r = await bakeLamps(m), block = lampsBlock(r.records); records = r.records; buf = appendLamps(buf, block); stat.lamps = { n: records.length, ms: r.ms, bytes: block ? block.bin.length : 0, header_bytes: block ? JSON.stringify(block.head).length : 0 };
    say(`lamp tables: ${records.length} lamps, ${(r.ms / 1000).toFixed(1)} s, ${stat.lamps.bytes} bytes`); }
  stat.bytes = { file: buf.length, ...levelBytes(GLB.parseGLB(buf)) }; stat.vertices = packed.nv; return { buf, stat, records };
}
/** Broken limits of design 4.3 as sentences. */
export function overLimits(stat, limits, movers) { const out = []; for (const [k, v] of Object.entries(stat.triangles)) if (limits[k] && v > limits[k]) out.push(`${k}: ${v} triangles, limit ${limits[k]}`); if (movers > limits.movers) out.push(`${movers} movers, limit ${limits.movers}`); if (stat.bytes.file > limits.bytes) out.push(`${stat.bytes.file} bytes, limit ${limits.bytes}`); return out; }

async function main() {
  const type = words()[0]; if (!type) { console.log('fleet_pack.mjs <type> [options]: see the header'); return 2; }
  const name = stem(type), dir = path.resolve(HWD, opt('src', rel(BUILD))), out = path.resolve(HWD, opt('out', rel(PACKED))), glb = path.join(dir, name + '.glb'), meta = readJson(path.join(dir, name + '_meta.json')), fast = flag('fast');
  const srcBuf = fs.readFileSync(glb); if (sha(srcBuf) !== meta._provenance.glb_sha256) throw new Error(`${rel(glb)} and its meta file do not belong together: build again`);
  const { S, E } = await meshopt(), { buf, stat } = await pack(srcBuf, meta, { S, E, fast, exact: flag('exact'), tune: JSON.parse(opt('tune', '{}')), rays: +opt('rays', 96), threads: +opt('threads', 1) });
  const g = await GLB.unpackGLB(buf), m = splitLevels(g, await fleetLoadOpts(meta)), L0 = m.L0, movers = L0.parts.filter(p => p.pivot && !p.extras.show).length, over = overLimits(stat, meta.limits, movers), c = L0.contacts, tail = meta.livery_class === 'heli' ? null : tailPoint(splitLevels(g, { ...await fleetLoadOpts(meta), groupBy: 'part' }).L0), pv = meta._provenance;
  const kB = (n) => (n / 1000).toFixed(0) + ' kB', per = Object.entries(LEVELS).filter(([k]) => stat.bytes[k]).map(([k]) => `${k} ${stat.triangles[k]} tri ${kB(stat.bytes[k])} (${(stat.bytes[k] / stat.triangles[k]).toFixed(2)} B)`);
  say(`${name}.glb ${buf.length} bytes: ${per.join(', ')}, lamps ${kB(stat.lamps ? stat.lamps.bytes : 0)}; ${movers} movers`);
  if (flag('report')) for (const p of g.json.nodes) if (p.extras && p.extras.part) console.log('  ' + p.extras.part.padEnd(20), Object.values(LEVELS).map(L => String((p.mesh == null ? [] : g.json.meshes[p.mesh].primitives).filter(q => (q.extensions[GLB.PACK].lod || 0) === L.lod).reduce((s, q) => s + q.extensions[GLB.PACK].ni / 3, 0)).padStart(7)).join(' '));
  const o = { ...meta, _provenance: { ...pv, made_by: pv.made_by + ', then tools/models/fleet/pack/fleet_pack.mjs', glb_sha256: sha(buf), builder_glb_sha256: sha(srcBuf), rebuild: `cd hwd3d && ${pv.rebuild} && node tools/models/fleet/pack/fleet_pack.mjs ${type}`, packer_sha256: sources(), made_with: `meshoptimizer ${MESHOPT} (MIT; offline tool, nothing of it is in the file), node ${process.versions.node}` },
    packed: { form: GLB.PACK + ' (js/aircraft/glb.js; lod 0 L0, 1 L1, 2 S0, 4 L2, 5 L3)', quality: fast ? 'fast' : flag('exact') ? 'exact' : 'full', step: STEP, nbits: NBITS, ...stat, lamps: stat.lamps ? { n: stat.lamps.n, bytes: stat.lamps.bytes } : null, movers_L0: movers, over_limits: over,
      frame: { originGl: L0.originGl.map(r3), L: r3(L0.bbox[3] - L0.bbox[0]), span: r3(L0.bbox[5] - L0.bbox[2]), H: r3(L0.bbox[4]), ...(c ? { track: r3(L0.track), ...(L0.wheelbase ? { wheelbase: r3(L0.wheelbase) } : {}) } : {}), ...(tail ? { tail } : {}) } } };
  const write = (d) => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, name + '.glb'), buf); fs.writeFileSync(path.join(d, name + '_meta.json'), JSON.stringify(o, null, 1) + '\n'); say('wrote', rel(path.join(d, name + '.glb'))); };
  write(out); for (const x of over) console.log('  OVER ', x);
  if (flag('install')) { const why = [(fast || flag('exact')) && 'packed with --fast or --exact', meta.quality !== 'full' && 'built with --fast', meta.problems.length && 'the builder reports problems', meta.stubs.length && 'library functions are still stubs', type.startsWith('_') && 'the smoke test never ships', over.length && 'over its limits'].filter(Boolean); if (why.length) { console.log('NOT installed: ' + why.join('; ')); return 1; } write(SHIPPED); }
  return over.length ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main());
void args;
