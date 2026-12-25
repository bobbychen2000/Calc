// The measured frame of a packed type (origin, size, track, wheelbase, tail) written anew after a change of the app's loader (js/aircraft/glb.js), without a new pack.
//
//   node tools/models/fleet/pack/reframe.mjs c172 sr22 .. [--dir=js/aircraft/models/fleet]          (from hwd3d/)          then: registry.mjs --install
import fs from 'node:fs';
import path from 'node:path';
import { GLB, HWD, SHIPPED, splitLevels, tailPoint, opt, words, rel, json as readJson, stem } from './common.mjs';
import { fleetLoadOpts } from './fleet_pack.mjs';

const r3 = (v) => +v.toFixed(3) + 0;
/** The same record as in fleet_pack.mjs (that file belongs to the stamp of every pack, so it is not changed for this). */
const frameOfLevel = (L0, tail) => ({ originGl: L0.originGl.map(r3), L: r3(L0.bbox[3] - L0.bbox[0]), span: r3(L0.bbox[5] - L0.bbox[2]), H: r3(L0.bbox[4]), ...(L0.contacts ? { track: r3(L0.track), ...(L0.wheelbase ? { wheelbase: r3(L0.wheelbase) } : {}) } : {}), ...(tail ? { tail } : {}) });

const dir = path.resolve(HWD, opt('dir', rel(SHIPPED)));
for (const t of words()) { const f = path.join(dir, stem(t) + '_meta.json'), m = readJson(f), g = await GLB.unpackGLB(fs.readFileSync(path.join(dir, stem(t) + '.glb'))), o = await fleetLoadOpts(m), L0 = splitLevels(g, o).L0;
  const now = frameOfLevel(L0, m.livery_class === 'heli' ? null : tailPoint(splitLevels(g, { ...o, groupBy: 'part' }).L0)), old = m.packed.frame, new_ = Object.keys(now).filter(k => JSON.stringify(now[k]) !== JSON.stringify(old[k]));
  if (new_.length) { m.packed.frame = now; fs.writeFileSync(f + '.tmp', JSON.stringify(m, null, 1) + '\n'); fs.renameSync(f + '.tmp', f); }
  console.log(stem(t), new_.length ? new_.map(k => `${k} ${JSON.stringify(old[k])} -> ${JSON.stringify(now[k])}`).join('; ') : 'nothing was different'); }
