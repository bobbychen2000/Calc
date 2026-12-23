// New layouts, facts or notes for a type that is packed already (package F): the builder's new meta file with the levels, light and lamps of the pack that is there.
//
//   node tools/models/fleet/pack/repaint.mjs c172 [--src=<dir of the builder's pair>] [--out=<dir of the packed pair>]          (from hwd3d/; a second instead of a full pack)
//
// The packed .glb holds no paint (the layouts stand in the meta file), so it stays as it is, byte for byte.  Refused, with the reason, when it no longer belongs to the builder's files: another mesh, another
// frame, other limits or parts.  Then run fleet_pack.mjs.  A packer that has changed since is only reported: the meta file goes on naming the one that made the pack.
import fs from 'node:fs';
import path from 'node:path';
import { HWD, BUILD, PACKED, opt, words, sha, rel, json as readJson, stem } from './common.mjs';
import { sources } from './fleet_pack.mjs';

const type = words()[0]; if (!type) { console.log('repaint.mjs <type> [--src=<dir>] [--out=<dir>]: see the header'); process.exit(2); }
const s = stem(type), src = path.resolve(HWD, opt('src', rel(BUILD))), out = path.resolve(HWD, opt('out', rel(PACKED))), f = (d, e) => path.join(d, s + e), now = readJson(f(src, '_meta.json')), old = readJson(f(out, '_meta.json')), P = old._provenance, N = now._provenance;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), newer = !same(sources(), P.packer_sha256), why = [
  sha(f(src, '.glb')) !== N.glb_sha256 && 'the mesh and the meta file of the builder do not belong together: build again',
  sha(f(out, '.glb')) !== P.glb_sha256 && 'the packed file and its meta file do not belong together',
  N.glb_sha256 !== P.builder_glb_sha256 && 'the builder made another mesh than the one that was packed',
  ...['icao', 'livery_class', 'quality', 'frame', 'limits', 'parts', 'pivots', 'light_anchors'].filter(k => !same(now[k], old[k])).map(k => `"${k}" of the meta file is another`)].filter(Boolean);
if (why.length) { console.log(`NOT repainted, run fleet_pack.mjs: ${why.join('; ')}`); process.exit(1); }
const o = { ...now, _provenance: { ...N, made_by: P.made_by, glb_sha256: P.glb_sha256, builder_glb_sha256: P.builder_glb_sha256, rebuild: P.rebuild, packer_sha256: P.packer_sha256, made_with: P.made_with }, packed: old.packed };
const text = JSON.stringify(o, null, 1) + '\n', before = Object.keys(o).filter(k => !same(o[k], old[k])); fs.writeFileSync(f(out, '_meta.json') + '.tmp', text); fs.renameSync(f(out, '_meta.json') + '.tmp', f(out, '_meta.json'));
console.log(`${rel(f(out, '_meta.json'))}: ${before.length ? 'new ' + before.join(', ') : 'nothing was different'}; ${s}.glb untouched (${P.glb_sha256.slice(0, 16)})${newer ? '; the packer has changed since this pack was made (out/fleet/design/requests/F.md says whether that matters)' : ''}`);
