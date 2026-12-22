// SHA Live 3D Phase 3 (package P3-D): what the UI says about an aircraft (docs/phase3/design.md s.6.1, s.7.1 UiTrack).
//   makeTrack(a, L, opts) / updateTrack(tr, a, L, opts)   AcState (js/sim/sim.js) + label texts (js/sim/identity.js labelFor,
//                                                         through the host) -> the frozen UiTrack that js/live/ui.js reads
//   phaseLabel(tr, now), category(tr), gateLabel(g)       re-exported by js/live/traffic_api.js
//   labelItems(list, cam, W, H, opts)                     3-D labels: which aircraft get one, where, in what order
// The texts themselves (tier wording, source lines) live in js/sim/identity.js; nothing here invents an identity: the
// registration exists only on a tier-2 movement with a local overlay, and it is taken from the ACTIVE movement (plan.md s.8).
import { typeInfo, airlineInfo } from './lookup.js';
import { runwayEnd, GROUND_Y } from '../geo.js';

const KT = 0.514444, FT = 0.3048, NM = 1852;
const ARR = new Set(['approach', 'final', 'landing']), DEP = new Set(['pushback', 'lineup', 'takeoff', 'departure']);
export const PARKED = new Set(['gate', 'parked']);

/** list category: arr / dep = moving in or out, ground = at a stand, other = not bound for SHA (observed overflights) */
export function category(tr) {
  if (!tr) return 'other';
  return tr.cat || 'other';
}
function catOf(phase, role) {
  if (PARKED.has(phase)) return 'ground';
  if (ARR.has(phase)) return 'arr'; if (DEP.has(phase)) return 'dep';
  return role === 'arr' ? 'arr' : role === 'dep' ? 'dep' : 'other';
}
export const gateLabel = (g) => (g && (g.label || g.name)) || '';

/** a short text for the phase; now = sim time (ms); short = for the list, whose second line already names the stand */
export function phaseLabel(tr, now = null, short = false) {
  if (!tr) return '';
  const rw = tr.runway || '', st = tr.gate ? tr.gate.name : '';
  switch (tr.phase) {
    case 'gate': case 'parked': return st ? 'At stand ' + st : 'Parked';
    case 'pushback': return 'Push-back' + (st && !short ? ' from ' + st : '');
    case 'holding': return tr.cat === 'dep' && tr.disp.gs < 0.1 && tr.pushEndT != null && now != null && now - tr.pushEndT < 90000 ? 'Starting engines' : 'Holding';
    case 'taxi': return tr.cat === 'arr' ? 'Taxiing in' : 'Taxiing out';
    case 'lineup': return (tr.disp.gs > 0.5 ? 'Entering ' : 'Lined up ') + rw;   // (the phase begins when the aircraft leaves the hold)
    case 'takeoff': return 'Take-off roll ' + rw;
    case 'departure': return 'Departed ' + rw;
    case 'approach': return 'Approach ' + rw;
    case 'final': { const E = rw && runwayEnd(rw); if (!E || !E.thr) return 'Final ' + rw; const d = Math.hypot(tr.disp.x - E.thr[0], tr.disp.z - E.thr[1]) / NM; return d > 0.15 ? `Final ${rw} · ${d.toFixed(1)} NM` : 'Landing ' + rw; }
    case 'landing': return 'Landed ' + rw;
    case 'enroute': return 'En route';
    default: return tr.phase || '';
  }
}

// (some type names repeat the maker: "Gulfstream Gulfstream G280")
const typeFull = (icao) => { const t = icao && typeInfo(icao); return ((t && t.full) || icao || 'Type not known').replace(/^(.+?) \1(?![a-z0-9])/i, '$1'); };
const altFt = (a) => { if (a.ground) return null; const f = (a.y - GROUND_Y) / FT; return f < 1000 ? Math.round(f / 25) * 25 : Math.round(f / 100) * 100; };

/** L = labelFor(movement) of the active movement; opts: {role, airlineName, note, plan movement m} */
export function updateTrack(tr, a, L, opts = {}) {
  tr.phase = a.phase; tr.tier = a.tier; tr.mv = a.mv; tr.role = opts.role || tr.role || null; tr.cat = catOf(a.phase, tr.role);
  const D = tr.disp; D.x = a.x; D.y = a.y; D.z = a.z; D.ground = a.ground; D.gs = a.gs; D.hdg = a.hdg; D.valid = true;
  tr.info.icao = a.icao; tr.info.altBaro = altFt(a); tr.runway = a.runway || null;
  tr.gate = a.stand ? { name: a.stand, label: opts.standLabel || a.stand } : null;
  if (tr._L !== L || tr._mv !== a.mv) {      // (texts only when the active movement changes)
    tr._L = L; tr._mv = a.mv;
    const m = opts.m || {};
    tr.cs = { display: L ? L.title : a.icao, airline: { name: opts.airlineName || a.airline || '' } }; const al = a.airline && airlineInfo(a.airline);
    tr.codes = a.airline ? [a.airline, al && al.iata].filter(Boolean) : ['BIZ'];   // (the first is the one on the map, js/sim/identity.js label)
    tr.label = L ? L.label : a.icao; tr.sub = L ? L.sub : null; tr.row = L ? L.row : a.icao; tr.chips = L ? L.chips : ['inf']; tr.lines = L ? L.lines : []; tr.modelNote = L ? L.modelNote : null;
    tr.info.flight = m.tier === 'oe' || m.tier === 'pub' || m.tier === 'rep' ? tr.cs.display : null;
    if (m.tier === 'oe' && m.reg && L && L.chips.includes('obs elsewhere')) tr.info.reg = m.reg; else delete tr.info.reg;
    tr.overflow = m.overflow || null; tr.type.full = typeFull(a.icao);
  }
  return tr;
}
export function makeTrack(a, L, opts = {}) {
  const tr = { hex: a.id, id: a.id, src: 'inf', tier: a.tier, stale: false, cat: 'other', phase: a.phase, role: null, runway: null, mv: null, disp: { valid: true, x: 0, y: 0, z: 0, ground: true, gs: 0, hdg: 0 },
    info: { icao: a.icao, altBaro: null, flight: null }, cs: null, type: { full: '' }, gate: null, chips: [], lines: [], modelNote: null, label: '', sub: null, row: '' };
  return updateTrack(tr, a, L, opts);
}
/** a live observed ADS-B aircraft (relay with --adsb; never simulated): src 'obs' */
export function observedTrack(r) {
  const cs = String(r.flight || '').trim() || null;
  return { hex: 'obs:' + r.hex, id: 'obs:' + r.hex, src: 'obs', tier: 'obs', stale: false, cat: 'other', phase: 'enroute', role: null, runway: null, mv: null, disp: { valid: true, x: 0, y: 0, z: 0, ground: false, gs: 0, hdg: 0 },
    info: { icao: r.t || null, altBaro: Number.isFinite(r.alt_baro) ? r.alt_baro : null, flight: cs }, cs: { display: cs || 'Observed aircraft', airline: { name: 'Observed (ADS-B)' } }, type: { full: typeFull(r.t) }, gate: null, chips: ['obs'],
    lines: ['Observed: ADS-B position received by open receivers (adsb.lol), carried forward along its track since the last report. Not bound for Hongqiao as far as we know.'], modelNote: null, label: cs || 'ADS-B', sub: r.t || null, row: cs || 'Observed aircraft' };
}

// ---------------------------------------------------------------- 3-D labels
export const LABELS = { max: 30, parkedMax: 10, parkedM: 420, movingM: 16000, basis: 'design s.6.4: at most 30; parked aircraft only near the camera (inf)' };
/**
 * labelItems(list, C, W, H, opts) -> items for ui.updateLabels. list: [{tr, top: [x, y, z]}] (top = the point above the body the
 * label hangs over); C = the renderer's current camera (pos, vpNear). Selected first, then moving aircraft by distance, then
 * parked ones close to the camera; simulated tiers without an identity are drawn dimmer and in italics (`dim`).
 */
export function labelItems(list, C, W, H, { selected = null } = {}) {
  const vp = C.vpNear, cp = C.pos, out = [];
  let parked = 0;
  const near = [];
  for (const { tr, top } of list) {
    const x = top[0] - cp[0], y = top[1] - cp[1], z = top[2] - cp[2], d = Math.sqrt(x * x + y * y + z * z), sel = tr.id === selected, still = PARKED.has(tr.phase);
    if (!sel && d > (still ? LABELS.parkedM : LABELS.movingM)) continue;
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; if (cw < 0.5) continue;
    const sx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / cw, sy = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / cw;
    if (Math.abs(sx) > 1.1 || Math.abs(sy) > 1.1) continue;
    near.push({ hex: tr.hex, x: (sx * 0.5 + 0.5) * W, y: (0.5 - sy * 0.5) * H, depth: d, pri: sel ? 0 : still ? 2 : 1, cat: tr.cat, text: tr.label, sub: tr.sub || '', sel: sel ? 1 : 0, dim: tr.src === 'inf' && !tr.info.flight, obs: tr.src === 'obs' });
  }
  near.sort((a, b) => (a.pri - b.pri) || (a.depth - b.depth));
  for (const it of near) { if (it.pri === 2 && ++parked > LABELS.parkedMax) continue; out.push(it); }
  return out;
}
export { KT };
