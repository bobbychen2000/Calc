// Aircraft that a recording shows by CLASS instead of type (D1, docs/phase6_page.md section 3; used by the published page).
//
// A type that flew in the recorded hour only on aircraft with a privacy flag (LADD / PIA) would point to those aircraft. The page's recording
// (tools/live/build_replay.py --flagged-types class) therefore carries a class in the type field of such an aircraft: one of the names of CLASSES below.
// Everything that reads the type then has the class and nothing else: label, list, card, counts, the drawn stand-in, the traffic engine.
//
//   CLASSES     class name (as written in the recording and on the screen) -> { of: which rows of the FAA table belong to it | null, text }
//   isClass(t)  is this "type" a class?     classNote(t, dims)  the card's line about the drawn stand-in
//
// The stand-in of a class: every size and speed is the MEDIAN over the rows of that class in the FAA Aircraft Characteristics Database (js/aircraft/ga_acd.js) [inf: no
// single type stands behind it]; the layout follows the class rules of js/aircraft/ga_dims.js [inf]. The values are entered into the tables that module reads, under
// the class name, when this file is loaded; helicopters and gliders have no row there and keep the default sizes of ga_dims.js [inf].
import { ACD } from '../aircraft/ga_acd.js';
import { HELI_TYPES } from '../aircraft/ga_dims.js';

const engines = (r) => r[6] || 1, AIRLINER_KG = 50000;   // (the same cut between business jets and airliners as ga_dims.js classOf) [inf]
export const CLASSES = {
  'Piston single': { of: (r) => r[5] === 'Piston' && engines(r) < 2, text: 'single-engine piston aircraft' },
  'Piston twin': { of: (r) => r[5] === 'Piston' && engines(r) >= 2, text: 'twin-engine piston aircraft' },
  'Turboprop single': { of: (r) => r[5] === 'Turboprop' && engines(r) < 2, text: 'single-engine turboprop' },
  'Turboprop twin': { of: (r) => r[5] === 'Turboprop' && engines(r) >= 2, text: 'twin-engine turboprop' },
  'Business jet': { of: (r) => r[5] === 'Jet' && r[4] != null && r[4] <= AIRLINER_KG, text: 'business jet' },
  'Jet airliner': { of: (r) => r[5] === 'Jet' && r[4] != null && r[4] > AIRLINER_KG, text: 'jet airliner' },
  Helicopter: { of: null, text: 'helicopter' },
  Glider: { of: null, text: 'glider' },
};
const median = (a) => { const s = a.filter(v => v != null).sort((p, q) => p - q); return s.length ? s[s.length >> 1] : null; };
/** the class rows, in the column order of ga_acd.js: [L, span, span with winglets, H, MTOW, engine class, engines, row, name, approach speed] */
export const CLASS_ROWS = Object.fromEntries(Object.entries(CLASSES).filter(([, c]) => c.of).map(([name, c]) => {
  const R = Object.values(ACD).filter(c.of), m = (f) => median(R.map(f));
  return [name, [m(r => r[0]), m(r => r[1] ?? r[2]), null, m(r => r[3]), m(r => r[4]), R[0][5], m(engines), `none (median of the ${R.length} rows of this class) [inf]`, name, m(r => r[9])]];
}));
for (const [name, row] of Object.entries(CLASS_ROWS)) ACD[name.toUpperCase()] = row;   // (ga_dims.js looks types up in capitals)
HELI_TYPES.add('Helicopter'); HELI_TYPES.add('HELICOPTER');

export const isClass = (t) => t != null && Object.prototype.hasOwnProperty.call(CLASSES, t);
/** the card's line about what is drawn; dims: the drawn stand-in's record */
export function classNote(t, dims) {
  const size = !dims || !dims.L ? '' : CLASS_ROWS[t] ? `: ${dims.L.toFixed(1)} m long, ${dims.span.toFixed(1)} m span, the medians of the class in the FAA table` : dims.rotor ? `: rotor ${dims.rotor.toFixed(1)} m` : '';
  return `Shown by its class, not by its type (see About). Drawn as a stand-in of a typical ${CLASSES[t].text}${size}; not its own size or shape [inferred].`;
}
