// SHA Live 3D film recorder: the day of the film without a browser - the hero aircraft, its events and its pose at any instant.
//   const F = await loadFacts(sha3dDir, film)   film = {day, hero: {airline, icao, arrival: '14', departure: '16'}}
//   F.events   {touchdown, onblock, dock, docked, undock, pushstart, pushend, takeoff, liftoff}  epoch ms (takeoff = start of roll)
//   F.pose(t)  {o: [x, y, z] main-gear contact, hdg, pitch, roll (rad), gs, gear, flaps, spoilers, phase, ground}
//   F.motion(t)  the state of its moving parts (js/aircraft/rig.js motionOf); F.model() the model with its parts (tools/aircraft/pose.mjs rigged)
//   F.others(t)  the other aircraft in the same shape + {id, airline, icao, L, span, H}
//   F.rwy(name) {a, dir}, F.stand(name) {nose, hdg}, F.groundY, F.T (drawn type of the hero), F.sun(t) {az, el, dir}
// Everything comes from the simulator's own files (js/sim, data/sha_sim_days), so a day that is built anew is followed by itself. The pose is
// the drawn one (cam.mjs poser).
import { EVENTS, heroOf, runwayPoint, poser } from './cam.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
export const SHA3D = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export { EVENTS };
const DEG = Math.PI / 180;

export async function loadFacts(dir = SHA3D, film = {}) {
  const imp = (f) => import(pathToFileURL(path.join(dir, f)).href), J = (n) => JSON.parse(fs.readFileSync(path.join(dir, 'data', n), 'utf8'));
  const [{ ride }, { createSim }, { makeRouter }, { perfOf }, DP, EPH, GEO, { TYPES }, FIT, GS] = await Promise.all(['js/aircraft/ride.js', 'js/sim/sim.js', 'js/sim/router.js', 'js/sim/perf.js', 'js/sim/daypack.js', 'js/env/ephemeris.js', 'js/geo.js', 'js/aircraft/types.js', 'js/aircraft/fit.js', 'js/live/gate_system.js'].map(imp));
  const inputs = J('sha_sim_inputs.json'), stands = J('sha_stands.json'), taxigraph = J('sha_taxigraph.json'), routes = J('sha_routes.json'), gateTimes = J('sha_gate_times.json'), snapshot = J('sha_snapshot.json'), airport = J('sha_airport.json');
  await DP.readCode(async (u) => fs.readFileSync(fileURLToPath(u), 'utf8')); GEO.initGeo(airport);
  const day = film.day || '2026-11-10', H = { airline: 'CES', icao: 'B77W', arrival: '14', departure: '16', ...(film.hero || {}) };
  const f = DP.openDay(fs.readFileSync(path.join(dir, `data/sha_sim_days/${day}.json`), 'utf8'), { day, inputs, stands, gateTimes }); if (!f.ok) throw new Error(`the stored day ${day} cannot be used: ${f.reason}`);
  const sched = { minTurnNarrowMs: inputs.turnaround.minNarrowS * 1000, minTurnWideMs: inputs.turnaround.minWideS * 1000 };
  const sim = createSim({ plan: f.plan, router: makeRouter(taxigraph, { table: routes, stands, slim: true }), perf: perfOf, gateTimes, wx: { reports: snapshot.days.find(x => x.day === day).metars }, notams: inputs.notams, params: { sched }, stands, routeTable: routes, taxigraph, imported: true });
  { const r = sim.importDay(f.batch, f.key); if (!r.ok) throw new Error(`the stored day ${day} does not fit the code: ${r.reason}`); }
  const hour = (t) => new Date(t + 8 * 3600e3).toISOString().slice(11, 13), E = {}, MV = f.plan.movements;
  for (const e of sim.events(f.plan.t0 - 1, f.plan.t1)) { const q = (E[e.id || e.mv] ||= {}); q[e.kind] = e.t; if (e.kind === 'takeoff') q.liftoff = e.liftoff ?? (e.data && e.data.liftoff); }
  const P = heroOf(MV, H, (id, k) => (E[id] ? E[id][k] : null), hour); if (!P) throw new Error('no such aircraft on this day: ' + JSON.stringify(H));
  const A = E[P.arr.id], D = E[P.dep.id], events = { touchdown: A.touchdown, onblock: A.onblock, dock: A.dock, docked: A.docked, undock: D.undock, pushstart: D.pushstart, pushend: D.pushend, takeoff: D.takeoff, liftoff: D.liftoff };
  for (const k of EVENTS) if (!Number.isFinite(events[k])) throw new Error('event missing: ' + k);
  // the state of its moving parts (js/aircraft/rig.js motionOf) needs the measures of the drawn model: read from its file the first time somebody asks (0.4 s)
  const RIG = await imp('js/aircraft/rig.js'), { rigged } = await imp('tools/aircraft/pose.mjs'), key = FIT.typeForIcao(H.icao).m; let model = null; const geom = () => (model ||= rigged(key, H.icao)).geom, moving = (a, t) => RIG.motionOf(a.mv ? sim.record(a.mv) : null, a.mv && a.phase !== 'gate' && a.phase !== 'parked' ? sim.trajs(a.mv) : null, a, t, geom());
  const { typeOf, poseOf, dimsOf } = poser({ GEO, TYPES, FIT, noseGearX: GS.noseGearX, lift: (a, t) => moving(a, t).lift });
  const id = P.arr.af; let last = null; const state = (t) => (last && last.t === t ? last.s : (last = { t, s: sim.stateAt(t) }).s);
  const drawn = (a, t) => (a && a.mv && a.phase !== 'gate' && a.phase !== 'parked' ? ride(a, sim.trajs(a.mv), t, typeOf(a).T) : a), row = (t) => drawn(state(t).aircraft.find(a => a.id === id || a.af === id) || null, t);   // (drawn: rotation and push-back as js/live/traffic.js has them)
  const row0 = row(events.touchdown), hero = typeOf(row0);
  return { dir, day, id, arr: P.arr.id, dep: P.dep.id, standName: String(P.dep.stand), events, sim, plan: f.plan, airport, stands, T: hero.T, dims: dimsOf(row0), back: hero.back, groundY: GEO.GROUND_Y,
    row, pose: (t) => { const a = row(t); return a && poseOf(a, t); }, motion: (t) => { const a = row(t); return a && moving(a, t); }, model: () => { geom(); return model; },
    others: (t) => state(t).aircraft.filter(a => a.id !== id && a.af !== id).map(a => ({ ...poseOf(drawn(a, t)), id: a.id, airline: a.airline, icao: a.icao, ...dimsOf(a) })),
    rwy: (n) => runwayPoint(GEO, n), stand: (n) => { const s = stands.stands.find(s => String(s.name) === String(n)); return s ? { nose: s.nose, hdg: s.hdg } : null; },
    sun: (t) => { const s = EPH.sunPosition ? EPH.sunPosition(new Date(t), GEO.ORIGIN.lat, GEO.ORIGIN.lon) : null; return s; }, EPH, GEO };
}
