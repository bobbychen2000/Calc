// SHA Live 3D Phase 4 (package LIV): airline x type pairs of the recorded days, for tools/liveries/pairs.py (JSON on stdout).
// The plans are the page's own (js/sim/plan.js, the days of data/sha_snapshot.json, the default runway rule, no identities), the drawn type and
// model as js/live/traffic.js drawnType: a type without a model of its own (C919: A320) takes its stand-in's.
import fs from 'node:fs';
import { buildDayPlan } from '../../js/sim/plan.js';
import { typeForIcao } from '../../js/aircraft/fit.js';
import { TYPES } from '../../js/aircraft/types.js';
import { airlineInfo } from '../../js/live/lookup.js';

const J = (n) => JSON.parse(fs.readFileSync(new URL('../../data/' + n, import.meta.url), 'utf8'));
const inputs = J('sha_sim_inputs.json'), stands = J('sha_stands.json'), gateTimes = J('sha_gate_times.json'), days = J('sha_snapshot.json').days.map(d => d.day);
const pairs = new Map(), names = {}; let movements = 0;
for (const day of days) {
  const plan = buildDayPlan({ day, inputs, stands, overlay: null, notams: inputs.notams, gateTimes, prevEnd: null, opts: { rule: 'tailwind' } });
  if (plan.identity !== 'none') throw new Error('the plan of ' + day + ' holds identities');
  movements += plan.movements.length;
  for (const m of plan.movements) {
    const M = typeForIcao(m.model) || typeForIcao(m.icao) || typeForIcao('A320'), t = m.typeKey && TYPES[m.typeKey] ? m.typeKey : M.t, k = `${m.airline || '-'}|${m.icao}`;
    const p = pairs.get(k) || { airline: m.airline || null, icao: m.icao, as: m.model !== m.icao ? m.model : null, t, model: M.m || null, n: 0 }; p.n++; pairs.set(k, p);
    if (m.airline && !names[m.airline]) { const a = airlineInfo(m.airline); names[m.airline] = (inputs.airlines && inputs.airlines[m.airline] && inputs.airlines[m.airline].name) || (a && a.name) || m.airline; }
  }
}
console.log(JSON.stringify({ days, movements, names, pairs: [...pairs.values()].sort((a, b) => b.n - a.n || (a.airline + a.icao < b.airline + b.icao ? -1 : 1)) }));
