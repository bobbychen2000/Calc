// SHA Live 3D Phase 3 (package P3-C2): the report of the day suite. Node 22, no browser. Reads the results of tools/sim/test_day.mjs.
//
//   node tools/sim/day_report.mjs            prints the tables of docs/phase3/day_suite.md (markdown)
//   node tools/sim/day_report.mjs findings   prints every example of every failed row (day, instant, movement ids, stand)
//   node tools/sim/day_report.mjs plots      writes docs/phase3/day_suite_{hours,waits}.svg (aggregates of a day, no movement)
//   env: OUT=<dir under out/> (default out/phase3/C2)
// Nothing per flight goes into a plot or a table; `findings` names movement ids of the public plans only. The day with the local
// overlay arrives here as counts (test_day.mjs drops everything else).
import fs from 'node:fs';
import path from 'node:path';
import { SHA, SCENARIOS } from './fixture_sim.mjs';

const OUT = path.resolve(SHA, process.env.OUT || 'out/phase3/C2'), DOCS = path.join(SHA, 'docs/phase3');
const read = (n) => { try { return JSON.parse(fs.readFileSync(path.join(OUT, n), 'utf8')); } catch (e) { return null; } };
const R = Object.keys(SCENARIOS).map(n => read(`day_${n.replace(/\W+/g, '_')}.json`)).filter(r => r && !r.skipped && r.agg && r.agg.ms), S = read('suite.json');
const short = { '2026-11-10': '10 Nov', '2026-11-12': '12 Nov', '2026-11-13': '13 Nov', '2026-11-14': '14 Nov', '2026-11-20': '20 Nov', south: 'south flow (test)', switch: 'switches (test)', closure: 'closure (test)', fog: 'fog (test)', 'oe:2026-11-12': '12 Nov local' };
const observed = R.filter(r => /^2026/.test(r.name)); const row = (r, id) => r.rows.find(q => q.id === id); const table = (H, L) => [`| ${H.join(' | ')} |`, `|${H.map(() => '---').join('|')}|`, ...L.map(l => `| ${l.join(' | ')} |`)].join('\n');

function tables() {
  const mark = { pass: 'ok', fail: '**FAIL**', known: 'known', info: 'i' }; const ids = [...new Set(R.flatMap(r => r.rows.map(q => q.id)))]; const o = [];
  if (S) o.push(`Suite of ${S.at.slice(0, 16)}Z, ${S.sec} s: ${S.sum.pass} pass, ${S.sum.fail} fail, ${S.sum.known} known fail, ${S.sum.info} info. js/sim: ${Object.entries(S.sim).map(([k, v]) => `${k.replace('.js', '')} ${v}`).join(', ')}${S.changed.length ? ' CHANGED DURING THE RUN: ' + S.changed.join() : ''}`);
  o.push(table(['Row', ...R.map(r => short[r.name])], ids.map(id => [id, ...R.map(r => { const q = row(r, id); return q ? mark[q.status] : '-'; })])));
  const A = (f) => R.map(r => { const v = f(r.agg); return v == null ? '-' : String(v); });
  o.push(table(['', ...R.map(r => short[r.name])], [
    ['Landings + take-offs', ...A(a => `${a.rwy.n.arr} + ${a.rwy.n.dep}`)], ['Contacts (moving / moving, moving / parked)', ...A(a => `${a.pairs.contact.mm} / ${a.pairs.contact.mp}`)], ['Pairs under 3 m', ...A(a => `${a.pairs.u3.mm} / ${a.pairs.u3.mp}`)], ['Pairs under 10 m', ...A(a => `${a.pairs.u10.mm} / ${a.pairs.u10.mp}`)], ['Smallest moving / parked distance (m)', ...A(a => a.pairs.minMP)], ['Passes under 4.5 / 7.5 m: at the 25 tight pairs / elsewhere', ...A(a => `${a.wing.tight} / ${a.wing.open}`)], ['Following pairs under 60 m, smallest (m)', ...A(a => `${a.follow.under} of ${a.follow.n}, ${a.follow.min ?? '-'}`)],
    ['Direction switches', ...A(a => a.switches.length)], ['ROT narrow p50 / p90 / max (s)', ...A(a => a.rwy.rot.narrow)], ['Narrow-bodies on 18L/36R within 50 s (%)', ...A(a => a.rwy.rot.n50)], ['ROT wide p50 / p90 / max (s)', ...A(a => a.rwy.rot.wide)], ['Wheel samples off the drawn pavement (%)', ...A(a => (100 * a.pave.off / a.pave.n).toFixed(3))]]));
  o.push(table(['Waits, p50 / p90 / max (s)', ...R.map(r => short[r.name])], [
    ['At the stand beyond the plan', ...A(a => a.waits.stand)], ['Landing later than the plan', ...A(a => a.waits.air)], ['Stops on the way out, all', ...A(a => a.waits.taxiOut)], ['Stops on the way in, all', ...A(a => a.waits.taxiIn)], ['Crossing hold of 18L/36R (crossing departures)', ...A(a => a.waits.crossWait)], ['Runway hold (those that stop)', ...A(a => a.waits.by.lineup.q)], ['End-around hold (those that stop)', ...A(a => a.waits.by.endbox.q)], ['Later than 10 min at the stand / 5 min in the air / 5 min of stops', ...A(a => `${a.waits.over.stand10} / ${a.waits.over.air5} / ${a.waits.over.taxi5}`)]]));
  const K = [...new Set(R.flatMap(r => Object.keys(r.agg.waits.cause)))]; o.push(table(['Delay of departures by cause (min a day)', ...R.map(r => short[r.name])], K.map(k => [k, ...A(a => a.waits.cause[k] || 0)])));
  o.push(table(['', ...R.map(r => short[r.name])], [['Commit (ms, two workers)', ...A(a => a.commitMs)], ['Day in all (s)', ...A(a => Math.round(a.ms / 1000))], ['Commit hash', ...A(a => a.commit || '-')], ['Plan hash', ...A(a => a.planHash || '-')]])); return o.join('\n\n');
}
function findings() {
  const o = []; for (const r of [read('day_planted.json'), read('day_cost.json'), ...R]) { if (!r) continue; const F = r.rows.filter(q => q.status === 'fail'); if (!F.length) continue; o.push(`== ${r.label}`); for (const q of F) { o.push(`FAIL ${q.id}: ${q.rule} | target ${q.target} | ${q.value}`); for (const e of q.ex || []) o.push('    ' + (typeof e === 'string' ? e : Object.entries(e).filter(x => x[1] != null).map(x => x.join(' ')).join(', '))); } }
  for (const r of R) if (r.agg.long) { o.push(`== longest waits, ${r.label}`); for (const w of r.agg.long.slice(0, 12)) o.push('    ' + Object.entries(w).filter(x => x[1]).map(x => x.join(' ')).join(', ')); } return o.join('\n');
}

// ------------------------------------------------------------------------------------------------ plots (static, light)
const INK = '#191919', SOFT = '#666666', GRID = '#e6e6e6', C = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17']; const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" fill="${o.c || SOFT}" font-size="${o.z || 12}"${o.b ? ' font-weight="600"' : ''} text-anchor="${o.a || 'start'}">${esc(s)}</text>`;
const svg = (w, h, b, title) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif" role="img" aria-label="${esc(title)}"><rect width="${w}" height="${h}" fill="#ffffff"/>${b}</svg>\n`;
/** movements per hour of the five November days: mean and range of the simulated days against the profile with its delays */
function plotHours() {
  const W = 960, H = 552, L = 56, Rr = 20, pw = W - L - Rr, ph = 170, ord = [...Array(24)].map((_, i) => (i + 4) % 24), dx = pw / 24; let b = T(L, 28, 'Movements per hour, five November 2026 days', { c: INK, z: 16, b: 1 }) + T(L, 48, 'Simulated runway times of the public plans (dot: mean of the days, line: smallest to largest) against the planned profile spread by its delays', { z: 12 });
  b += `<circle cx="${L + 6}" cy="68" r="4.5" fill="${C[0]}"/>${T(L + 16, 72, 'simulated')}<path d="M${L + 96} 68h28" stroke="${SOFT}" stroke-width="1.5" stroke-dasharray="6 4"/>${T(L + 130, 72, 'profile with delays')}`;
  for (const [k, role, name] of [[0, 'arr', 'Landings'], [1, 'dep', 'Take-offs']]) {
    const y0 = 110 + k * (ph + 46) + ph, sy = (v) => y0 - v / 40 * ph; b += T(L, y0 - ph - 8, name, { c: INK, z: 13, b: 1 }); for (const v of [0, 10, 20, 30, 40]) b += `<path d="M${L} ${sy(v)}H${W - Rr}" stroke="${GRID}" stroke-width="1"/>${T(L - 8, sy(v) + 4, v, { a: 'end' })}`;
    let p = ''; ord.forEach((h, i) => { const v = observed.map(r => r.agg.conv[role][h]).reduce((a, c) => a + c, 0) / observed.length; p += `${i ? 'L' : 'M'}${(L + dx * (i + 0.5)).toFixed(1)} ${sy(v).toFixed(1)}`; }); b += `<path d="${p}" fill="none" stroke="${SOFT}" stroke-width="1.5" stroke-dasharray="6 4"/>`;
    ord.forEach((h, i) => { const V = observed.map(r => r.agg.hours.flown[role][h]), m = V.reduce((a, c) => a + c, 0) / V.length, x = (L + dx * (i + 0.5)).toFixed(1); const mn = Math.min(...V), mx = Math.max(...V); if (mx > mn) b += `<path d="M${x} ${sy(mn).toFixed(1)}V${sy(mx).toFixed(1)}" stroke="${C[0]}" stroke-width="2" stroke-linecap="round" opacity="0.45"/>`; b += `<circle cx="${x}" cy="${sy(m).toFixed(1)}" r="4.5" fill="${C[0]}" stroke="#ffffff" stroke-width="2"><title>${name} ${String(h).padStart(2, '0')}:00: mean ${m.toFixed(1)}, ${mn} to ${mx}</title></circle>`; if (i % 2 === 0) b += T(x, y0 + 18, String(h).padStart(2, '0'), { a: 'middle' }); });
  }
  b += T(W / 2, H - 14, 'local hour (UTC+8) of the operating day', { a: 'middle' }); return svg(W, H, b, 'Movements per hour against the planned profile');
}
/** how long departures wait and for what: minutes a day, stacked by cause (public plans only) */
function plotWaits() {
  const Rp = R.filter(r => !r.local);
  const N = { 'other take-offs': 'other take-offs', 'the ground (taxiways, neighbouring stands, promised gaps)': 'the ground (taxiways, stands)', 'landings on the parallel': 'landings on the parallel', 'crossing traffic': 'crossing traffic' }; const K = [...Object.keys(N), '+']; const val = (r, k) => (k === '+' ? Object.entries(r.agg.waits.cause).filter(e => !N[e[0]]).reduce((a, e) => a + e[1], 0) : r.agg.waits.cause[k] || 0); const name = (k) => N[k] || 'late aircraft, direction switch';
  const W = 960, L = 140, Rr = 70, bh = 20, gap = 14, y1 = 112, H = y1 + Rp.length * (bh + gap) + 56, mx = Math.max(...Rp.map(r => K.reduce((a, k) => a + val(r, k), 0))), top = Math.ceil(mx / 500) * 500, sx = (v) => v / top * (W - L - Rr); let b = T(24, 28, 'What departures wait for', { c: INK, z: 16, b: 1 }) + T(24, 48, 'Minutes a day between the planned and the simulated take-off, about 400 departures; the separation rules applied again at every 5 s of the wait', {});
  let x = 24; K.forEach((k, i) => { b += `<rect x="${x}" y="64" width="12" height="12" rx="3" fill="${C[i]}"/>${T(x + 18, 75, name(k))}`; x += 18 + name(k).length * 6.3 + 20; }); const yb = y1 + Rp.length * (bh + gap); for (let v = 0; v <= top; v += 500) b += `<path d="M${L + sx(v)} ${y1 - 8}V${yb}" stroke="${GRID}" stroke-width="1"/>${T(L + sx(v), yb + 16, v.toLocaleString('en-US'), { a: 'middle' })}`;
  Rp.forEach((r, j) => { const y = y1 + j * (bh + gap); b += T(L - 10, y + 15, short[r.name], { a: 'end', c: INK }); let u = L; const V = K.map(k => val(r, k)), tot = V.reduce((a, c) => a + c, 0); const last = V.reduce((a, v, i) => (sx(v) > 2 ? i : a), 0); V.forEach((v, i) => { const w = sx(v); if (w > 2) { const g = i === last ? 0 : 2; b += i === last ? `<path d="M${u} ${y}h${Math.max(0, w - 4)}q4 0 4 4v${bh - 8}q0 4 -4 4h${-Math.max(0, w - 4)}z" fill="${C[i]}"><title>${short[r.name]}, ${name(K[i])}: ${v} min</title></path>` : `<rect x="${u}" y="${y}" width="${(w - g).toFixed(1)}" height="${bh}" fill="${C[i]}"><title>${short[r.name]}, ${name(K[i])}: ${v} min</title></rect>`; } u += w; }); b += T(u + 8, y + 15, tot.toLocaleString('en-US'), { c: INK }); });
  b += T(L + (W - L - Rr) / 2, yb + 38, 'minutes a day', { a: 'middle' }); return svg(W, H, b, 'Delay of departures by cause');
}

const mode = process.argv[2] || 'tables'; if (!R.length) { console.error(`no results in ${OUT}: run node tools/sim/test_day.mjs first`); process.exit(1); }
if (mode === 'findings') console.log(findings()); else if (mode === 'plots') { for (const [n, f] of [['day_suite_hours.svg', plotHours], ['day_suite_waits.svg', plotWaits]]) { fs.writeFileSync(path.join(process.env.PLOTS || DOCS, n), f()); console.log('wrote', path.join(process.env.PLOTS || DOCS, n)); } } else console.log(tables());
