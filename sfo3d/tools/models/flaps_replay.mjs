// The app's traffic engine (js/live/traffic.js + ground.js) over a replay pack, on a fixed grid, with no renderer: the flap lever,
// ground spoiler and gear state of the named aircraft against time. Wiring as tools/trailer/takeoff/parked_engine.mjs.
// CANVAS_MODULE=<@napi-rs/canvas/index.js> node tools/models/flaps_replay.mjs [--hex a28dc8,a9825a] [--dt 0.1] [--every 1] [--out rows.json]
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), PK = path.join(ROOT, 'tools/trailer/takeoff/pack');
export async function replay({ hexes = null, dt = 0.1, every = 1, until = Infinity, pack = path.join(PK, 'replay_20261108_2038_2126.json.gz'), parked = path.join(PK, 'parked_20261108_2038.json'), F0 = Date.parse('2026-11-08T20:45:58.662Z') / 1000 } = {}) {
  const { createCanvas } = await import(process.env.CANVAS_MODULE || '@napi-rs/canvas').then(m => m.createCanvas ? m : m.default);
  globalThis.document = { createElement: () => createCanvas(1, 1), hidden: false }; const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  const P = JSON.parse(zlib.gunzipSync(fs.readFileSync(pack))); let now = (P.from - 0.5) * 1000; const RealDate = Date; globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
  const imp = (p) => import(path.join(ROOT, p));
  const { AIRPORT } = await imp('data/sfo_airport.js'), { DETAILS } = await imp('data/sfo_details.js'), { STANDS } = await imp('data/sfo_stands.js'), { PAINT } = await imp('data/sfo_paint.js'), { PAVEMENT } = await imp('data/sfo_pavement.js'), { TAXIGRAPH } = await imp('data/sfo_taxigraph.js');
  const { standGates, paintAirportMapReal, endZoneRects } = await imp('js/live/airport.js'), { Traffic } = await imp('js/live/traffic.js'), { GroundPhysics, buildingGrid } = await imp('js/live/ground.js'), { parsePayload } = await imp('js/live/feed.js');
  const gates = standGates(STANDS), apt = paintAirportMapReal(AIRPORT, gates, undefined, DETAILS, { paint: PAINT, pavement: PAVEMENT, endZones: endZoneRects() }), building = buildingGrid(AIRPORT);
  if (parked && fs.existsSync(parked)) store['sfolive.parked.v4'] = fs.readFileSync(parked, 'utf8');
  const traffic = new Traffic({ gates, airport: AIRPORT, persist: true, centerlines: DETAILS.centerlines, taxigraph: TAXIGRAPH, stands: STANDS }); traffic.buildingAt = building; traffic.towBy = new Map(); traffic.towLog = []; traffic.persist = false;
  const physics = new GroundPhysics({ paved: apt.paved, building, net: traffic.net }), st = {}, rows = {}; let n = 0; const m = Math.max(1, Math.round(every / dt));
  const expand = (p) => p.ac ? p : { ...p, ac: p.d.map(([h, ch, del]) => { const a = st[h] || (st[h] = { hex: h }); Object.assign(a, ch); for (const k of del || []) delete a[k]; return a; }) };
  const step = () => { now += dt * 1000; traffic.update(now, dt); physics.resolve(traffic, dt); if (n++ % m) return;
    for (const tr of traffic.tracks.values()) { if (hexes && !hexes.includes(tr.hex)) continue; const D = tr.disp; if (!D.valid) continue; (rows[tr.hex] || (rows[tr.hex] = { flight: tr.info.flight, icao: tr.info.icao, d: [] })).d.push([+(now / 1000 - F0).toFixed(2), +D.flaps.toFixed(4), +D.spoilers.toFixed(3), +D.gear.toFixed(3), +(D.gs / 0.514444).toFixed(1), Math.round((D.y - 0) / 0.3048), tr.phase, tr.cfg.L, D.ground ? 1 : 0]); } };
  for (const e of P.events) { const t = (e.T + 0.05) * 1000; if (e.T - F0 > until) break; while (now + dt * 1000 <= t) step(); traffic.ingest(parsePayload(structuredClone(expand(e.p)), e.T * 1000), t); }
  for (const h of Object.keys(rows)) { const tr = traffic.tracks.get(h); if (tr) rows[h].hist = tr.hist.map(q => [+(q[0] / 1000 - F0).toFixed(1), q[1], q[2]]); }
  const events = traffic.events.filter(e => !hexes || hexes.includes(e.hex)).map(e => [e.hex, +(e.t / 1000 - F0).toFixed(1), e.kind || e.type]);
  globalThis.Date = RealDate; return { rows, events };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const A = process.argv, opt = (k, d) => { const i = A.indexOf('--' + k); return i > 0 ? A[i + 1] : d; }; const hx = opt('hex', 'a28dc8,a9825a');
  const R = await replay({ hexes: hx === 'all' ? null : hx.split(','), dt: +opt('dt', 0.1), every: +opt('every', 1), until: +opt('until', 1e9) }); if (opt('out')) fs.writeFileSync(opt('out'), JSON.stringify(R));
  for (const [h, r] of Object.entries(R.rows)) { console.log(h, r.flight, r.icao, r.d.length, 'rows'); let L = null, ph = null, sp = null; for (const q of r.d) { const s = q[2] > 0.99 ? 'up' : q[2] < 0.01 ? 'in' : 'moving'; if (q[7] !== L || q[6] !== ph || (s !== sp && s !== 'moving')) { console.log(`  ${q[0].toFixed(1).padStart(7)} s  ${String(q[6]).padEnd(10)} lever ${q[7]}  surfaces ${q[1].toFixed(2)}  spoilers ${q[2]}  gear ${q[3]}  ${q[4]} kt  ${q[5]} ft`); L = q[7]; ph = q[6]; if (s !== 'moving') sp = s; } } }
  console.log(R.events.map(e => e.join(' ')).join('\n')); process.exit(0);
}
