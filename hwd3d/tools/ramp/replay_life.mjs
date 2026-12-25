// The ramp life against recorded traffic (phase 4, builder W4): the traffic engine runs as in tools/traffic/replay_engine.mjs, js/world/ramp_life.js follows it at 2 Hz with an
// eye that sees everything. Exit code 1 when something is tied to a body that moves, or a tug stands off the pavement, in a building or in an aircraft.
//   node tools/ramp/replay_life.mjs <pack.json.gz> [--lookahead 120] [--list]      (--list: where and when ropes and tugs are drawn, for pictures; local only, never into a file of the repository)
import fs from 'node:fs'; import zlib from 'node:zlib';
import { buildSite } from '../../js/world/site.js';
import { HWD_AIRPORT } from '../../data/hwd_airport.js';
import { TAXIGRAPH } from '../../data/hwd_taxigraph.js';
import { parsePayload } from '../../js/live/feed.js';
import { Traffic } from '../../js/live/traffic.js';
import { ParkingModel } from '../../js/live/parking.js';
import { GroundPhysics, bodyOf, inside } from '../../js/live/ground.js';
import * as L from '../../js/world/ramp_life.js';
import { initGL } from '../../js/gl.js';
// a WebGL context that does nothing: build() makes meshes
initGL({ getContext: () => new Proxy({}, { get: (t, k) => typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? 1 : () => ({}) }) });

const args = process.argv.slice(2), at = args.indexOf('--lookahead'), look = at >= 0 ? +args[at + 1] : 120, pack = JSON.parse(zlib.gunzipSync(fs.readFileSync(args[0])).toString());
const site = buildSite(HWD_AIRPORT), parking = new ParkingModel({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site }), traffic = new Traffic({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site, parking, persist: false }); traffic.setLookahead(look);
const physics = new GroundPhysics({ site, net: traffic.net, parking }); L.SEE.kit = L.SEE.small = 1e9; L.SEE.rope = [1e9, 2e9];
const W = L.build({ R: { addProgram() {} }, site, airport: HWD_AIRPORT, log() {} }), st = {};
const expand = (p) => ({ now: p.now, dataNow: p.dataNow, seq: p.seq, _source: p._source, ac: p.d.map(r => { const a = st[r[0]] || (st[r[0]] = { hex: r[0] }); for (const k in r[1]) a[k] = r[1][k]; if (r[2]) for (const k of r[2]) delete a[k]; return { ...a }; }) });
const t0 = pack.from + look; let ei = 0, first = true, n = 0, bad = 0; const S = { frames: 0, kit_frames: 0, rope_frames: 0, chock_frames: 0, cone_frames: 0, tug_frames: 0, tied_and_moving: 0, tug_wrong: 0, most_kits: 0, least_warning_s: null }, runs = [], now = new Map(), gone = new Map(), kinds = {};
for (let t = t0; t <= pack.until; t += 0.1) {
  while (ei < pack.events.length && pack.events[ei].T <= t) { const e = pack.events[ei++], p = expand(e.p), rc = first ? (p.now != null && p.now < t0 * 1000 - 3000 ? p.now : t0 * 1000) : e.T * 1000; traffic.ingest(parsePayload(p, rc), rc); }
  first = false; traffic.update(t * 1000, 0.1); physics.resolve(traffic, 0.1); if (n++ % 5) continue;
  const td = traffic.displayTime(t * 1000), s = +(td / 1000 - t0 + traffic.delay / 1000).toFixed(1); traffic._lastNow = t * 1000; W.frame(t, { traffic, parking, cam: [0, 60, 0] }); S.frames++; S.most_kits = Math.max(S.most_kits, W.stats.kits);
  const note = (what, key, tr) => { const k = what + key, r = now.get(k); if (r && s - r.t1 < 3) { r.t1 = s; return; } const q = { what, spot: tr.park && tr.park.spotId, cls: tr.dims.cls, t0: s, t1: s, x: +tr.disp.x.toFixed(1), z: +tr.disp.z.toFixed(1) }; now.set(k, q); runs.push(q); };
  for (const [k, K] of W.qa.kits) { const tr = traffic.tracks.get(k), D = tr.disp; if (K.alpha < 0.05) continue; S.kit_frames++; S.chock_frames++; if (K.ropes) S.rope_frames++; if (K.solid.length > 2) S.cone_frames++; if (Math.hypot(D.x - K.P.x, D.z - K.P.z) > 0.03 || Math.abs(((D.hdg - K.P.hdg) % 360 + 540) % 360 - 180) > 0.5 || D.gs > 0.06) { S.tied_and_moving++; }
    note(K.ropes ? 'ropes' : K.solid.length > 2 ? 'cones' : 'chocks', k, tr); gone.set(k, { s, x: D.x, z: D.z }); }
  for (const [k, g] of [...gone]) { const tr = traffic.tracks.get(k); if (!tr || !tr.disp.valid) { gone.delete(k); continue; } if (Math.hypot(tr.disp.x - g.x, tr.disp.z - g.z) > 0.5) { const w = s - g.s; S.least_warning_s = S.least_warning_s == null ? w : Math.min(S.least_warning_s, w); gone.delete(k); } }
  for (const [k, G] of W.qa.tugs) { if (!G.q || G.alpha < 0.05) continue; const tr = traffic.tracks.get(k); S.tug_frames++; note('tug', k, tr); if (!site.paved(G.q.x, G.q.z) || site.building(G.q.x, G.q.z)) S.tug_wrong++; for (const o of traffic.tracks.values()) if (o.dims && o.disp.valid && o.disp.ground && Math.hypot(o.disp.x - G.q.x, o.disp.z - G.q.z) < 40 && inside(bodyOf(o.dims, o.disp.x, o.disp.z, o.disp.hdg), [G.q.x, G.q.z], 0.3)) S.tug_wrong++; }
}
bad = S.tied_and_moving + S.tug_wrong; for (const r of runs) { const q = kinds[r.what] || (kinds[r.what] = { cases: 0, minutes: 0 }); q.cases++; q.minutes += (r.t1 - r.t0) / 60; } for (const q of Object.values(kinds)) q.minutes = +q.minutes.toFixed(1);
console.log(JSON.stringify({ ...S, kinds })); if (args.includes('--list')) for (const r of runs) if (r.t1 - r.t0 > 1) console.log(JSON.stringify(r)); console.log(bad ? 'FAILED' : 'PASSED'); process.exit(bad ? 1 : 0);
