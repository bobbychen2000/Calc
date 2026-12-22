// make_parked.py's engine run: js/live/traffic.js over a stream (tools/live/build_stream.py), then its own saveParked().
// Wiring as tools/live/replay_engine.mjs (no renderer, no bridges). node parked_engine.mjs stream.jsonl.gz <t end, s> out.json
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import readline from 'readline'; import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'); const [STREAM, TEND, OUT] = process.argv.slice(2); const DT = 0.5;
const { createCanvas } = await import(process.env.CANVAS_MODULE || '@napi-rs/canvas').then(m => m.createCanvas ? m : m.default);
globalThis.document = { createElement: () => createCanvas(1, 1), hidden: false }; const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
let simNow = 0; const RealDate = Date; globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(simNow); } static now() { return simNow; } };
const imp = (p) => import(path.join(ROOT, p));
const { AIRPORT } = await imp('data/sfo_airport.js'), { DETAILS } = await imp('data/sfo_details.js'), { STANDS } = await imp('data/sfo_stands.js'), { PAINT } = await imp('data/sfo_paint.js'), { PAVEMENT } = await imp('data/sfo_pavement.js'), { TAXIGRAPH } = await imp('data/sfo_taxigraph.js');
const { standGates, paintAirportMapReal, endZoneRects } = await imp('js/live/airport.js'), { Traffic } = await imp('js/live/traffic.js'), { GroundPhysics, buildingGrid } = await imp('js/live/ground.js'), { parsePayload } = await imp('js/live/feed.js');
const gates = standGates(STANDS); const apt = paintAirportMapReal(AIRPORT, gates, undefined, DETAILS, { paint: PAINT, pavement: PAVEMENT, endZones: endZoneRects() }); const building = buildingGrid(AIRPORT);
const traffic = new Traffic({ gates, airport: AIRPORT, persist: false, centerlines: DETAILS.centerlines, taxigraph: TAXIGRAPH, stands: STANDS }); traffic.buildingAt = building; traffic.towBy = new Map(); traffic.towLog = [];
const physics = new GroundPhysics({ paved: apt.paved, building, net: traffic.net });
const rl = readline.createInterface({ input: fs.createReadStream(STREAM).pipe(zlib.createGunzip()), crlfDelay: Infinity }); let n = 0;
for await (const l of rl) { if (!l) continue; const e = JSON.parse(l); const t = (e.T + 0.05) * 1000; if (!simNow) simNow = t;
  while (simNow + DT * 1000 <= t) { simNow += DT * 1000; traffic.update(simNow, DT); physics.resolve(traffic, DT); }
  traffic.ingest(parsePayload(e.p, e.T * 1000), t); if (++n % 2000 === 0) console.log(new RealDate(simNow).toISOString(), traffic.tracks.size, 'tracks'); }
while (simNow < +TEND * 1000) { simNow += DT * 1000; traffic.update(simNow, DT); physics.resolve(traffic, DT); }
traffic.persist = true; traffic.saveParked(); const P = JSON.parse(Object.values(store)[0]); fs.writeFileSync(OUT, JSON.stringify(P)); console.log(Object.keys(P).length, 'parked,', Object.values(P).filter(r => r.gate).length, 'at a stand'); console.log(JSON.stringify(P.a28dc8 || null));
