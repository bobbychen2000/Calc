// The two film aircraft over the traffic pack, on the film's own clock (tools/trailer/takeoff/page.js: grid of 100 ms from 0.5 s before the pack, the
// replay shim's delivery every 200 ms, a constant display delay of 12 s), with no renderer: every display field of the drawn state at each grid step in
// given windows of film time. Used by tools/models/test_gear_motion.mjs (the committed trace) and for the height curves.
//   CANVAS_MODULE=<@napi-rs/canvas/index.js> node tools/models/gear_replay.mjs --out trace.json [--win a9825a:780-800,a9825a:978-1000] [--until s]
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), PK = path.join(ROOT, 'tools/trailer/takeoff/pack');
export const F0 = Date.parse('2026-11-08T20:45:58.662Z') / 1000, WINDOWS = 'a9825a:786-802,a9825a:976-1000,a28dc8:1836-1862', TICK = 100, DELAY = 12;
/** wins: [{ hex, a, b }]; onTick(traffic, T) after every grid step. -> { hex: [[T, disp copy, { ph, lo, td, icao, type }], ...] } */
export async function filmReplay({ wins, until = Infinity, onTick = null, pack = path.join(PK, 'replay_20261108_2038_2126.json.gz'), parked = path.join(PK, 'parked_20261108_2038.json') }) {
  const { createCanvas } = await import(process.env.CANVAS_MODULE || '@napi-rs/canvas').then(m => m.createCanvas ? m : m.default);
  globalThis.document = { createElement: () => createCanvas(1, 1), hidden: false }; const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  const P = JSON.parse(zlib.gunzipSync(fs.readFileSync(pack))), epoch = Math.round(P.from * 1000 - 500); let now = epoch; const RealDate = Date;
  globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(Math.floor(now)); } static now() { return now; } };
  const imp = (p) => import(path.join(ROOT, p));
  const { AIRPORT } = await imp('data/sfo_airport.js'), { DETAILS } = await imp('data/sfo_details.js'), { STANDS } = await imp('data/sfo_stands.js'), { PAINT } = await imp('data/sfo_paint.js'), { PAVEMENT } = await imp('data/sfo_pavement.js'), { TAXIGRAPH } = await imp('data/sfo_taxigraph.js');
  const { standGates, paintAirportMapReal, endZoneRects } = await imp('js/live/airport.js'), { Traffic } = await imp('js/live/traffic.js'), { GroundPhysics, buildingGrid } = await imp('js/live/ground.js'), { parsePayload } = await imp('js/live/feed.js');
  const gates = standGates(STANDS), apt = paintAirportMapReal(AIRPORT, gates, undefined, DETAILS, { paint: PAINT, pavement: PAVEMENT, endZones: endZoneRects() }), building = buildingGrid(AIRPORT);
  if (parked && fs.existsSync(parked)) store['sfolive.parked.v4'] = fs.readFileSync(parked, 'utf8');
  const traffic = new Traffic({ gates, airport: AIRPORT, persist: true, centerlines: DETAILS.centerlines, taxigraph: TAXIGRAPH, stands: STANDS }); traffic.buildingAt = building; traffic.towBy = new Map(); traffic.towLog = []; traffic.persist = false;
  traffic.adaptDelay = false; traffic.delay = traffic.delayTarget = DELAY * 500; traffic.audioDelay = traffic.audioDelayTarget = DELAY * 500;
  const physics = new GroundPhysics({ paved: apt.paved, building, net: traffic.net }), st = {}, out = {}; let i = 0;
  const expand = (p) => p.ac ? p : { ...p, ac: p.d.map(([h, ch, del]) => { const a = st[h] || (st[h] = { hex: h }); Object.assign(a, ch); for (const k of del || []) delete a[k]; return a; }) };
  for (let k = 1; ; k++) {
    now = epoch + k * TICK; const T = (now - DELAY * 1000) / 1000 - F0; if (T > until || now / 1000 > P.until) break;
    if (k % 2 === 0) while (i < P.events.length && P.events[i].T <= now / 1000) { const e = P.events[i++]; traffic.ingest(parsePayload(structuredClone(expand(e.p))), now); }
    traffic.update(now, TICK / 1000); physics.resolve(traffic, TICK / 1000); if (onTick) onTick(traffic, T);
    for (const w of wins) if (T >= w.a && T <= w.b) { const tr = traffic.tracks.get(w.hex); if (tr && tr.disp.valid) (out[w.hex] || (out[w.hex] = [])).push([+T.toFixed(3), { ...tr.disp }, { ph: tr.phase, m: tr.m.phase, lo: tr.m.lo ? +(tr.m.lo.t / 1000 - F0).toFixed(3) : null, td: tr.m.td ? +(tr.m.td.t / 1000 - F0).toFixed(3) : null, icao: tr.info.icao, type: tr.model && tr.model.t }]); }
  }
  globalThis.Date = RealDate; return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const A = process.argv, opt = (k, d) => { const i = A.indexOf('--' + k); return i > 0 ? A[i + 1] : d; }, t0 = Date.now();
  const wins = opt('win', WINDOWS).split(',').map(s => { const [h, r] = s.split(':'), [a, b] = r.split('-').map(Number); return { hex: h, a, b }; }), R = await filmReplay({ wins, until: +opt('until', Math.max(...wins.map(w => w.b))) });
  const r6 = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(6) : v])); for (const h of Object.keys(R)) R[h] = R[h].map(([T, d, m]) => [T, r6(d), m]);
  if (opt('out')) fs.writeFileSync(opt('out'), JSON.stringify(R)); console.log(Object.entries(R).map(([h, r]) => h + ' ' + r.length + ' rows').join(', '), ((Date.now() - t0) / 1000).toFixed(0) + ' s'); process.exit(0);
}
