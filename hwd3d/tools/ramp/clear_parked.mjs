// Which parked aircraft of the photograph (data/ramp/parked.js) are left out of a recording: every one whose place an aircraft of the hour uses, or that a drawn one comes nearer to than CLEAR m, so that
// nothing appears or vanishes while one watches. The traffic engine runs over the recording as in tools/traffic/replay_engine.mjs; the list goes into the pack: pack.parked = { id, engine, clear_m, out: [place ids] }.
//   node tools/ramp/clear_parked.mjs <pack.json.gz> ..        writes the list into each pack (tools/live/build_replay.py runs it on every pack it makes)
//   node tools/ramp/clear_parked.mjs --check <pack.json.gz> ..  says whether the lists are there and made with these planes and this engine; exit code 1 if not
// The page may start inside the hour and one instant is shown from ten minutes before it on, where the engine has seen less of the past: those starts are run as well (STARTS).
// The list names places, nothing of the aircraft that need them. A pack is generated and never committed.
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildSite } from '../../js/world/site.js';
import { HWD_AIRPORT } from '../../data/hwd_airport.js';
import { TAXIGRAPH } from '../../data/hwd_taxigraph.js';
import { parsePayload } from '../../js/live/feed.js';
import { Traffic } from '../../js/live/traffic.js';
import { ParkingModel } from '../../js/live/parking.js';
import { GroundPhysics } from '../../js/live/ground.js';
import { ParkedPlanes, CLEAR, gapOf } from '../../js/live/parked.js';
import { PARKED } from '../../data/ramp/parked.js';

const HWD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), MARGIN = 0.05;   // m more than CLEAR: the engine draws nearly the same at every frame rate, not quite
const STARTS = [15, 30, 45], PRE_S = 600;   // minutes after which the page can start again (js/live/entry.js jump); s before the one instant (entry.js PRE_S)
export const ENGINE = createHash('sha256').update(['traffic', 'motion', 'classifier', 'parking', 'ground', 'lookup', 'pave_gaps'].map(f => fs.readFileSync(path.join(HWD, 'js/live', f + '.js'))).join('') + fs.readFileSync(path.join(HWD, 'data/hwd_airport.js')) + fs.readFileSync(path.join(HWD, 'data/hwd_taxigraph.js'))).digest('hex').slice(0, 12);
export const readPack = (f) => { const b = fs.readFileSync(f); return JSON.parse((b[0] === 0x1f ? zlib.gunzipSync(b) : b).toString('utf8')); };
/** Runs the engine over a part of a pack (s after its start) and calls each(traffic, now) every `every` steps. */
export function run(pack, { from = 0, until = 1e9, hz = 10, every = 2, look = pack.lookahead_s || 60, each }) {
  const site = buildSite(HWD_AIRPORT), parking = new ParkingModel({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site }), traffic = new Traffic({ airport: HWD_AIRPORT, taxigraph: TAXIGRAPH, site, parking, persist: false }); traffic.setLookahead(look);
  const physics = new GroundPhysics({ site, net: traffic.net, parking }), st = {}, expand = (p) => ({ now: p.now, dataNow: p.dataNow, seq: p.seq, _source: p._source, ac: p.d.map(r => { const a = st[r[0]] || (st[r[0]] = { hex: r[0] }); for (const k in r[1]) a[k] = r[1][k]; if (r[2]) for (const k of r[2]) delete a[k]; return { ...a }; }) });
  const t0 = pack.from + look + from, t1 = Math.min(pack.until, t0 + until), dt = 1 / hz; let ei = 0, first = true, n = 0;
  for (let t = t0; t <= t1; t += dt) {
    while (ei < pack.events.length && pack.events[ei].T <= t) { const e = pack.events[ei++], p = expand(e.p); if (e.T < t0 - look - 5) continue; const rc = first ? (p.now != null && p.now < t0 * 1000 - 3000 ? p.now : t0 * 1000) : e.T * 1000; traffic.ingest(parsePayload(p, rc), rc); }
    first = false; traffic.update(t * 1000, dt); physics.resolve(traffic, dt); if (n++ % every === 0) each(traffic, t * 1000, { site, parking });
  }
  return { site, parking, traffic };
}
/** The places to leave empty. */
export function placesNeeded(pack, log = () => {}) {
  const need = new Map(); let all = null; const L = pack.lookahead_s || 60, len = pack.until - pack.from - L;
  const each = (traffic, now, { site, parking }) => {
    if (!all) all = new ParkedPlanes({ site, parking }).list; const tD = traffic.displayTime(now);
    for (const tr of traffic.tracks.values()) { if (tr.park && tr.park.spotId && !tr.park.inside && !need.has(tr.park.spotId)) need.set(tr.park.spotId, 'used');
      for (const [B] of ParkedPlanes.ways(tr, tD, site, false)) for (const p of all) if (!need.has(p.id) && gapOf(p.B, B, CLEAR + MARGIN) < CLEAR + MARGIN) need.set(p.id, 'near'); } };
  const T0 = Date.now(), parts = [[0, 1e9], ...STARTS.filter(m => m * 60 < len - 300).map(m => [m * 60, 420])]; let best = -1, S = null; const lo = pack.from + Math.min(PRE_S, (pack.until - pack.from) / 3), hi = pack.until - L - 1; for (const e of pack.events) if (e.T >= lo && e.T <= hi && e.p.d.length > best) { best = e.p.d.length; S = e.T; }
  if (S != null) parts.push([Math.max(0, S - pack.from - L - PRE_S), PRE_S + L]);
  const found = []; for (const [from, until] of parts) { const n = need.size; run(pack, { from, until, each }); found.push(need.size - n); }
  const ids = new Set(PARKED.planes.map(p => p[0])), out = [...need.keys()].filter(k => ids.has(k)).sort(); log(`${out.length} of ${PARKED.planes.length} planes left out (${out.filter(k => need.get(k) === 'used').length} places used, ${out.filter(k => need.get(k) === 'near').length} too near); by the whole hour ${found[0]} places, by the other starts ${found.slice(1).join(', ')} more; ${((Date.now() - T0) / 1000).toFixed(0)} s`);
  return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check'), files = process.argv.slice(2).filter(a => !a.startsWith('--')); let bad = 0; if (!files.length) { console.log('usage: node tools/ramp/clear_parked.mjs [--check] <pack.json.gz> ..'); process.exit(2); }
  for (const f of files) {
    const pack = readPack(f), P = pack.parked;
    if (check) { const why = !P ? 'no list' : P.id !== PARKED.id ? 'made for other planes' : P.engine !== ENGINE ? 'made with another engine or airport' : null; if (why) bad++; console.log(`${path.basename(f)}: ${why || P.out.length + ' places left empty'}`); continue; }
    pack.parked = { id: PARKED.id, engine: ENGINE, clear_m: CLEAR, out: placesNeeded(pack, (s) => console.log(`${path.basename(f)}: ${s}`)) };
    const t = f + '.new', s = Buffer.from(JSON.stringify(pack)); fs.writeFileSync(t, /\.gz$/.test(f) ? zlib.gzipSync(s, { level: 9 }) : s); fs.renameSync(t, f);
  }
  process.exit(bad ? 1 : 0);
}
