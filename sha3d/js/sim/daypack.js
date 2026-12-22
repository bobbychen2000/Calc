// SHA Live 3D Phase 3 (package P3-C3): a committed day as plain compact data (docs/phase3/faststart.md). New file, pure ES
// module (node, browser page, module worker). Three users of one format:
//   the worker      sends what it has committed since its last message (a batch, DayExporter.take);
//   the day files   data/sha_sim_days/<day>.json hold one batch with the whole day, its plan and a validity key;
//   the page        puts batches into a DayStore, which stands in for the scheduler inside a Sim that commits nothing itself.
// Nothing here decides anything: records, stands and counters are copied, times stay integers (ms), lengths cm.
//
// COVERAGE. A batch is taken only between two decisions and says `next`: the commit time of the first decision that is still open.
// Every instant t < next is final: a later decision never changes what is visible before its own commit time (schedule.md s.5: a
// departure is decided at least 5 min before its off-block, an arrival before its drawn final starts, and a direction switch at ts
// only touches movements whose push or final starts after ts). ready(t) is exactly t < next.
// CORRECTIONS. A direction switch or a re-planned stand replaces earlier records. A batch says how many records of the list so far
// stay (`keep`) and brings everything after them again. The store checks every replaced, new and dropped record: the first instant at which
// the versions can differ on the screen (DayStore.differs) must not be before the coverage it had already reported; a batch that breaks this
// is refused as a whole.
import { SCHED } from './sched.js';
import { fnv1a32 } from './rng.js';

export const DAYPACK = { v: 1, format: 'sha3d-simday' };
const FAR = 9e15;
const hex = (h) => (h >>> 0).toString(16).padStart(8, '0');

// ================================================================================================ integers and tables as text
// Base-40 digits, least significant first, in 80 printable ASCII characters: 0-39 end a number, 40-79 say that another digit follows.
// Negative numbers by zigzag. Not used: space, quotation mark, backslash (JSON), and digits, '-' and '`', so that the packed text can never
// happen to spell a flight number or a registration (tools/sim/audit_identity.py reads these files).
const ALPHA = (() => { let s = ''; for (let c = 33; c < 127; c++) if (!'"\\-`0123456789'.includes(String.fromCharCode(c))) s += String.fromCharCode(c); return s; })();
const BASE = 40; const CODE = new Int16Array(128).fill(-1); for (let i = 0; i < ALPHA.length; i++) CODE[ALPHA.charCodeAt(i)] = i;
export function packInts(a) {
  let s = ''; for (let i = 0; i < a.length; i++) { let v = a[i]; v = v < 0 ? -2 * v - 1 : 2 * v; while (v >= BASE) { const r = v % BASE; s += ALPHA[BASE + r]; v = (v - r) / BASE; } s += ALPHA[v]; } return s;
}
export function unpackInts(s) {
  const out = []; let v = 0, m = 1;
  for (let i = 0; i < s.length; i++) { const c = CODE[s.charCodeAt(i)]; if (!(c >= 0)) throw new Error('daypack: bad character in a number list'); if (c >= BASE) { v += (c - BASE) * m; m *= BASE; } else { v += c * m; out.push(v % 2 ? -(v + 1) / 2 : v / 2); v = 0; m = 1; } }
  if (m !== 1) throw new Error('daypack: a number list ends early'); return out;
}
const cost1 = (v) => { v = v < 0 ? -2 * v - 1 : 2 * v; let n = 1; while (v >= BASE) { v = Math.floor(v / BASE); n++; } return n; };
const cost = (a) => { let n = 0; for (let i = 0; i < a.length; i++) n += cost1(a[i]); return n; };

/**
 * ints -> the shortest of ['i', text] as they are, ['d', text] differences, ['t', values, index form] few distinct values,
 * ['r', values, run lengths], ['b', n, base, text] small numbers 0 .. base - 1, several to a character
 */
function encInts(a, deep = 0) {
  const n = a.length, d = new Array(n); let p = 0, lo = 0, hi = 0; for (let i = 0; i < n; i++) { const v = a[i]; d[i] = v - p; p = v; if (v < lo) lo = v; if (v > hi) hi = v; }
  let best = { c: cost(a), put: () => ['i', packInts(a)] }; const cand = (c, put) => { if (c < best.c) best = { c, put }; }; cand(cost(d), () => ['d', packInts(d)]);
  const V = [], N = []; for (let i = 0; i < n && V.length < n / 2; i++) { if (i && a[i] === a[i - 1]) N[N.length - 1]++; else { V.push(a[i]); N.push(1); } } if (V.length < n / 2) cand(cost(V) + cost(N) + 4, () => ['r', packInts(V), packInts(N)]);
  if (lo >= 0 && hi < 9 && n) { const b = hi + 1, m = PER[b]; cand(Math.ceil(n / m) + 6, () => { let s = ''; for (let i = 0; i < n; i += m) { let v = 0; for (let k = m - 1; k >= 0; k--) v = v * b + (a[i + k] || 0); s += ALPHA[v]; } return ['b', n, b, s]; }); }
  if (!deep) { const ix = new Map(), at = new Array(n); for (let i = 0; i < n; i++) { let k = ix.get(a[i]); if (k === undefined) ix.set(a[i], k = ix.size); at[i] = k; } if (ix.size < n / 2) { const v = [...ix.keys()], e = encInts(at, 1); cand(cost(v) + e.c + 6, () => ['t', packInts(v), e.put()]); } }
  return best;
}
const PER = [1, 80, 6, 3, 3, 2, 2, 2, 2, 1];   // digits of a base that fit into one of 80 characters
function decInts(e) {
  if (e[0] === 'i') return unpackInts(e[1]); if (e[0] === 'd') { const a = unpackInts(e[1]); let p = 0; for (let i = 0; i < a.length; i++) a[i] = p += a[i]; return a; }
  if (e[0] === 't') { const v = unpackInts(e[1]), a = decInts(e[2]); for (let i = 0; i < a.length; i++) a[i] = v[a[i]]; return a; }
  if (e[0] === 'r') { const v = unpackInts(e[1]), n = unpackInts(e[2]), a = []; for (let i = 0; i < v.length; i++) for (let k = 0; k < n[i]; k++) a.push(v[i]); return a; }
  if (e[0] === 'b') { const a = new Array(e[1]), b = e[2], m = PER[b]; if (e[3].length !== Math.ceil(e[1] / m)) throw new Error('daypack: a number list ends early'); for (let i = 0; i < e[1]; i += m) { let v = CODE[e[3].charCodeAt(i / m)]; for (let k = 0; k < m && i + k < e[1]; k++) { a[i + k] = v % b; v = Math.floor(v / b); } } return a; }
  throw new Error('daypack: unknown number list ' + e[0]);
}
const isInt = (v) => typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= 2e15 && !Object.is(v, -0);   // (differences and the zigzag double stay below 2^53)
const PN = /^(.*?)(\d{1,9})$/;
/**
 * One column (values: numbers, strings, booleans, null). earlier: the integer columns before it (and the context columns), whose
 * difference is tried; keysOf: the columns that may determine it. Forms: ['c', value] constant, ['m', k, ints] ints minus column k,
 * ints forms, ['p', prefixes, widths, numbers ...] 'text + digits', ['f', k, values] a function of column k, ['v', values, index] else.
 */
function encCol(a, earlier, keyCols) {
  const n = a.length; let same = true; for (let i = 1; i < n && same; i++) if (a[i] !== a[0]) same = false; if (same) return ['c', n ? a[0] : null];
  let ints = true; for (let i = 0; i < n && ints; i++) if (!isInt(a[i])) ints = false;
  const cand = [];
  if (ints) {
    const e = encInts(a); cand.push([e.c + 6, () => e.put()]);
    for (const [k, b] of earlier) { const d = new Array(n); for (let i = 0; i < n; i++) d[i] = a[i] - b[i]; const q = encInts(d); cand.push([q.c + 12, () => ['m', k, q.put()]]); }
  }
  const ix = new Map(), at = new Array(n); for (let i = 0; i < n; i++) { const q = a[i]; let k = ix.get(q); if (k === undefined) ix.set(q, k = ix.size); at[i] = k; } const vals = [...ix.keys()]; const vc = JSON.stringify(vals).length;
  if (!ints || vals.length < n / 4) {
    const e = encInts(at); cand.push([vc + e.c + 10, () => ['v', vals, e.put()]]);
    for (const [k, b] of keyCols) {   // a function of an earlier column: its values in the order in which that column's values first appear
      const m = new Map(); let ok = true; for (let i = 0; i < n && ok; i++) { if (!m.has(b[i])) m.set(b[i], a[i]); else if (m.get(b[i]) !== a[i]) ok = false; }
      if (ok && m.size < n) { const v = [...m.values()]; cand.push([JSON.stringify(v).length + 10, () => ['f', k, v]]); }
    }
  }
  if (!ints && a.every(x => x === null || (typeof x === 'string' && PN.test(x)))) {   // 'm:0123' -> prefix, width, number (null: prefix -1)
    const pre = new Map(), P = [], W = [], N = []; let ok = true;
    for (const x of a) { if (x === null) { P.push(-1); W.push(0); N.push(0); continue; } const [, s, d] = PN.exec(x); if (!pre.has(s)) pre.set(s, pre.size); P.push(pre.get(s)); const w = d.length > 1 && d[0] === '0' ? d.length : 0; W.push(w); N.push(+d); if ((w ? String(+d).padStart(w, '0') : String(+d)) !== d) ok = false; }
    if (ok) { const names = [...pre.keys()]; const A = encInts(P), B = encInts(W); let C = encInts(N), k = null; for (const [q, b] of earlier) { const e = encInts(N.map((v, i) => v - b[i])); if (e.c + 4 < C.c) { C = e; k = q; } }
      cand.push([JSON.stringify(names).length + A.c + B.c + C.c + 16, () => ['p', names, A.put(), B.put(), k, C.put()]]); }
  }
  let b = cand[0]; for (const c of cand) if (c[0] < b[0]) b = c; return b[1]();
}
function decCol(e, n, cols) {
  if (e[0] === 'c') return new Array(n).fill(e[1]);
  let a;
  if (e[0] === 'm') { const b = cols.get(e[1]); a = decInts(e[2]); for (let i = 0; i < a.length; i++) a[i] += b[i]; }
  else if (e[0] === 'v') { const v = e[1]; a = decInts(e[2]).map(k => v[k]); }
  else if (e[0] === 'f') { const b = cols.get(e[1]), m = new Map(); a = new Array(n); let k = 0; for (let i = 0; i < n; i++) { if (!m.has(b[i])) m.set(b[i], e[2][k++]); a[i] = m.get(b[i]); } }
  else if (e[0] === 'p') { const P = decInts(e[2]), W = decInts(e[3]), N = decInts(e[5]), b = e[4] == null ? null : cols.get(e[4]); a = P.map((p, i) => { if (p < 0) return null; const v = b ? N[i] + b[i] : N[i]; return e[1][p] + (W[i] ? String(v).padStart(W[i], '0') : v); }); }
  else a = decInts(e);
  if (a.length !== n) throw new Error('daypack: a column has the wrong length'); return a;
}
/**
 * A list of flat objects. Objects with the same keys in the same order form one table, so a field added later is carried without a
 * change here. o.ctx: {name: (row, index in the table) -> int}: columns both sides can compute (planned times), used only as a
 * reference for differences; they may read the keys listed in o.first, which are coded before the others. Values that are objects are
 * stored as JSON text. '#' marks context columns.
 */
export function encRows(rows, { ctx = {}, first = [] } = {}) {
  const shapes = new Map(), of = []; for (const r of rows) { const k = Object.keys(r).filter(q => r[q] !== undefined).join(' '); let s = shapes.get(k); if (!s) shapes.set(k, s = { k: k ? k.split(' ') : [], rows: [], i: shapes.size }); of.push(s.i); s.rows.push(r); }
  const T = [...shapes.values()].map(s => {
    const ints = [], keys = [], cols = []; const K = [...first.filter(k => s.k.includes(k)), ...s.k.filter(k => !first.includes(k))]; let c0 = false;
    for (const k of K) {
      if (!c0 && !first.includes(k)) { c0 = true; for (const c in ctx) ints.push(['#' + c, s.rows.map(ctx[c])]); }
      let a = s.rows.map(r => r[k]), js = false; if (a.some(v => typeof v === 'object' && v !== null || typeof v === 'number' && !Number.isFinite(v))) { a = a.map(v => JSON.stringify(v)); js = true; }
      const e = encCol(a, ints, keys); cols.push(js ? [k, e, 1] : [k, e]); if (js || e[0] === 'c') continue; if (a.every(isInt)) ints.push([k, a]); else if (e[0] !== 'p') keys.push([k, a]);
    }
    return K.join() === s.k.join() ? { n: s.rows.length, c: cols } : { n: s.rows.length, c: cols, k: s.k };
  });
  return { n: rows.length, o: T.length > 1 ? encInts(of).put() : 0, t: T };
}
export function decRows(p, { ctx = {} } = {}) {
  const S = p.t.map(t => {
    const cols = new Map(); let R = Array.from({ length: t.n }, () => ({}));
    const need = (e) => { const k = e[0] === 'm' || e[0] === 'f' ? e[1] : e[0] === 'p' ? e[4] : null; if (k == null || cols.has(k)) return; if (k[0] !== '#' || !ctx[k.slice(1)]) throw new Error('daypack: unknown column ' + k); cols.set(k, R.map(ctx[k.slice(1)])); };
    for (const [k, e, js] of t.c) { need(e); const a = decCol(e, t.n, cols); if (js) for (let i = 0; i < t.n; i++) R[i][k] = JSON.parse(a[i]); else { for (let i = 0; i < t.n; i++) R[i][k] = a[i]; cols.set(k, a); } }
    if (t.k) R = R.map(r => { const q = {}; for (const k of t.k) q[k] = r[k]; return q; }); return R;
  });
  const L = p.o ? (() => { const at = S.map(() => 0); return decInts(p.o).map(k => S[k][at[k]++]); })() : S[0] || [];
  if (L.length !== p.n || L.some(x => !x)) throw new Error('daypack: rows are missing'); return L;
}

// ================================================================================================ the plan
/** the published rows of a day in the plan's numbering ('pub:<n>', js/sim/plan.js step 3): their flight numbers stay in the plan inputs */
const pubRows = (inputs, day) => [...(inputs.published.hkg || []), ...(inputs.published.tsa || [])].filter(r => r.day === day);
const PUB = ['flight', 'far', 'farDate'];
const byIx = { ctx: { i: (r, i) => i } };
const visitCtx = (t0, t1, mv) => ({ first: ['arr', 'dep'], ctx: { a: (v) => (v.arr ? mv(v.arr).tBlock : t0), d: (v) => (v.dep ? mv(v.dep).tBlock : t1) } });
/**
 * A DayPlan (js/sim/plan.js) as data. publicOnly (day files): refuses a plan that carries an identity of its own. Published flight
 * numbers (tier 3) are never written: the reader takes them from its own plan inputs.
 */
export function encodePlan(plan, inputs, { publicOnly = false } = {}) {
  const pub = pubRows(inputs, plan.day); let kept = 0;
  const strip = (m) => { if (m.tier !== 'pub') return m; const r = pub[+m.slot.slice(4)]; if (!r || PUB.some(k => (r[k] ?? null) !== (m[k] ?? null))) { kept++; return m; } const o = { ...m }; for (const k of PUB) o[k] = 0; return o; };
  const mv = plan.movements.map(strip);
  if (publicOnly && (plan.identity !== 'none' || kept || mv.some(m => m.tier === 'oe' || m.tier === 'rep' || m.ident != null || m.reg != null || m.sigmaS != null || (m.flight != null && m.flight !== 0)) || plan.airframes.some(a => a.reg != null)))
    throw new Error('daypack: only a public plan may be written to a file');
  const by = new Map(plan.movements.map(m => [m.id, m])), V = [], W = [];
  for (const k of Object.keys(plan.stands)) for (const { service, ...r } of plan.stands[k]) { for (const w of service) W.push({ v: V.length, ...w }); V.push({ stand: k, ...r }); }
  const { movements, airframes, stands, ...rest } = plan;
  return { keys: Object.keys(plan), rest, movements: encRows(mv, byIx), airframes: encRows(airframes, byIx), stands: encRows(V, visitCtx(plan.t0, plan.t1, (id) => by.get(id))),
    windows: encRows(W, { first: ['v'], ctx: { a: (w) => V[w.v].from, b: (w) => V[w.v].to } }) };
}
/** the DayPlan again, frozen like the original; plan.stands (nobody on the page reads it) is decoded when it is first asked for */
export function decodePlan(p, inputs) {
  const { rest } = p, pub = pubRows(inputs, rest.day); const movements = decRows(p.movements, byIx);
  for (const m of movements) { if (m.tier === 'pub' && m.flight === 0) { const r = pub[+m.slot.slice(4)]; if (!r) throw new Error('daypack: a published row is missing in the plan inputs'); for (const k of PUB) m[k] = r[k]; } Object.freeze(m); }
  const airframes = decRows(p.airframes, byIx), byId = new Map(movements.map(m => [m.id, m])); let st = null;
  const stands = () => { if (st) return st; const V = decRows(p.stands, visitCtx(rest.t0, rest.t1, (id) => byId.get(id))), W = decRows(p.windows, { ctx: { a: (w) => V[w.v].from, b: (w) => V[w.v].to } }); st = {}; const S = V.map(() => []);
    for (const { v, ...w } of W) S[v].push(w); V.forEach(({ stand, ...r }, i) => (st[stand] || (st[stand] = [])).push({ ...r, service: S[i] })); return st; };
  const plan = {}; for (const k of p.keys) { if (k === 'stands') Object.defineProperty(plan, k, { get: stands, enumerable: true }); else plan[k] = k === 'movements' ? Object.freeze(movements) : k === 'airframes' ? Object.freeze(airframes) : rest[k]; }
  Object.defineProperty(plan, '_byId', { value: byId, enumerable: false }); return Object.freeze(plan);
}

// ================================================================================================ validity
const seen = new WeakMap();
/** fingerprint of a data object (JSON text); kept per object, 1-6 ms the first time */
export function fingerprint(o) { if (o == null) return '-'; if (typeof o !== 'object') return hex(fnv1a32(String(o))); let f = seen.get(o); if (!f) seen.set(o, f = hex(fnv1a32(JSON.stringify(o)))); return f; }
/** the taxi graph: every link and node with all fields that js/sim/router.js reads, in whole centimetres (its 1.3 MB of text would take 25 ms) */
export function graphPrint(G) {
  if (!G) return '-'; let f = seen.get(G); if (f) return f; let h = 0x811c9dc5; const mix = (v) => { h = Math.imul(h ^ (v | 0), 0x01000193); h ^= h >>> 15; }; const str = (s) => { h = fnv1a32(String(s) + ';', h) | 0; };
  for (const l of G.links) { mix(l.id); mix(l.a); mix(l.b); mix(Math.round(l.len * 100)); str([l.dir, l.use, l.status, l.kind, l.ref || '', l.stand || '', l.for_landing ? 1 : 0, l.span_max ?? ''].join('|')); for (const p of l.pts) { mix(Math.round(p[0] * 100)); mix(Math.round(p[1] * 100)); } }
  for (const n of G.nodes) { mix(n.id); mix(Math.round(n.x * 100)); mix(Math.round(n.z * 100)); str([n.kind, n.ref || '', n.runway || '', n.end || ''].join('|')); } for (const k in G.turns) { mix(+k); for (const [a, b] of G.turns[k]) { mix(a); mix(b); } } str(JSON.stringify(G.runways) + JSON.stringify(G.hold_inf || 0));
  seen.set(G, f = hex(h)); return f;
}
/**
 * The program text that a day depends on: js/sim/sim.js and every module it imports, directly or not (test_days.mjs refuse compares this
 * list with the import statements). Text, not functions: a constant or a helper that is not exported decides as much as an exported one. Not in the
 * list: data/models/manifest.js, which is data (the outlines drawn from it are in the part `types`).
 */
export const CODE_FILES = ['alloc.js', 'daypack.js', 'identity.js', 'inputs.js', 'notam.js', 'path.js', 'perf.js', 'plan.js', 'resv.js', 'rng.js', 'router.js', 'runway.js', 'sched.js', 'sim.js', 'traj.js',
  '../aircraft/fit.js', '../aircraft/types.js', '../env/wx/metar.js', '../env/wx/metar_zsss.js', '../geo.js'];
/** getText(url, name) -> the text of a module; one fingerprint of them all */
export async function printCode(getText) { const P = await Promise.all(CODE_FILES.map(async (f) => f + ' ' + hex(fnv1a32(await getText(new URL(f, import.meta.url).href, f))))); return hex(fnv1a32(P.join('\n'))); }
let _code = null, reading = null;
/** reads the text of the modules that run here (once; a failure is tried again with the next call). To be awaited before a key is asked for */
export function readCode(getText) { return reading || (reading = printCode(getText).then(c => (_code = c), (e) => { reading = null; throw e; })); }
/** the fingerprint of the program text, null as long as readCode() has not finished: a key without it equals no other key */
export const codePrint = () => _code;
/** what a commit reads of the runway timeline: the direction and the low-visibility flag over time (js/sim/runway.js) */
export function timelinePrint(tl) { let s = tl.rule + '|', q = ''; for (const p of tl.points) { const k = p.dir + (tl.lowVisAt(p.t) ? 'L' : ''); if (k !== q) s += p.t + ':' + k + ';'; q = k; } return hex(fnv1a32(s)); }
const typesPrint = (plan, perf, shape) => hex(fnv1a32([...new Set(plan.movements.map(m => m.icao))].sort().map(t => { const { basis, src, ...p } = perf(t), b = shape(t); return t + JSON.stringify(p) + JSON.stringify([b.cu, b.r, b.hw, b.tail, b.nose, b.parts.map(q => [Array.from(q.U), Array.from(q.V)])]); }).join('|')));
/** the plan inputs that decide a public plan without a warm start: buildDayPlan is a pure function of them, so equal parts mean an equal plan. The options are hashed: they can hold flight numbers from local tables (repCandidates), and a reason text is logged */
export const planKey = ({ day, inputs, stands, gateTimes, rule, planOpts }) => { const { nowMs, ...o } = planOpts || {}; return { v: DAYPACK.v, code: codePrint(), day, inputs: fingerprint(inputs), stands: fingerprint(stands), gates: fingerprint(gateTimes && gateTimes.stands), opts: (rule || 'tailwind') + (Object.keys(o).length ? ' with options ' + hex(fnv1a32(JSON.stringify(o))) : '') }; };
/** everything a committed day depends on */
export const commitKey = ({ plan, timeline, stands, gateTimes, routeTable, taxigraph, notams, P, perf, shape }) => ({ v: DAYPACK.v, code: codePrint(), plan: plan.hash, reports: timelinePrint(timeline), routes: fingerprint(routeTable), graph: graphPrint(taxigraph), stands: fingerprint(stands), gates: fingerprint(gateTimes && gateTimes.stands), notams: fingerprint(notams), types: typesPrint(plan, perf, shape), params: hex(fnv1a32(JSON.stringify(P))) });
const PARTS = { v: 'file format', code: 'simulator code', plan: 'day plan', day: 'day', inputs: 'plan inputs', opts: 'runway rule or plan options', reports: 'runway directions (weather reports)', routes: 'route table', graph: 'taxi graph', stands: 'stand data', gates: 'gate times', notams: 'NOTAM records', types: 'aircraft types (outlines, speeds)', params: 'scheduler parameters' };
/** null when every part of `page` is equal in `file`, else which parts differ */
export function keyDiff(file, page) { const L = Object.keys(page).filter(k => !file || page[k] == null || file[k] !== page[k]); return L.length ? 'built for other inputs: ' + L.map(k => `${PARTS[k] || k} (file ${file && file[k] !== undefined ? file[k] : 'none'}, page ${page[k] ?? 'not known'})`).join('; ') : null; }

// ================================================================================================ records
const recCtx = (mv) => ({ first: ['id'], ctx: { i: (r, i) => i, p: (r) => mv(r.id).tBlock, q: (r) => mv(r.id).tRwy } });
/** commit records (js/sim/sched.js) as data; m and v are found again by the id, the planned stand is written as 0 */
function encRecs(recs, mv) {
  const S = []; const rows = recs.map(r => { const o = { ...r }; o.m = 0; if ('v' in o) o.v = 0; if (o.stand === r.m.stand) o.stand = 0; if (o.stops) { const b = r.taxi0; for (const s of r.stops) { const { sCm, a, b: e, kind, ...x } = s; S.push({ sCm, a: a - b, w: e - a, kind, ...x }); } o.stops = r.stops.length; } return o; });
  return { r: encRows(rows, recCtx(mv)), s: encRows(S) };
}
function decRecs(p, mv, visitOf) {
  const L = decRows(p.r, recCtx(mv)), S = decRows(p.s); let k = 0;
  for (const r of L) { const m = mv(r.id); if (!m) throw new Error('daypack: unknown movement ' + r.id); r.m = m; if ('v' in r) r.v = visitOf(r.id); if (r.stand === 0) r.stand = m.stand;
    if (r.stops != null) { const n = r.stops; r.stops = []; for (let i = 0; i < n; i++) { const { sCm, a, w, kind, ...x } = S[k++]; r.stops.push({ sCm, a: r.taxi0 + a, b: r.taxi0 + a + w, kind, ...x }); } } }
  return L;
}
const same = (a, b) => { const f = (k, v) => (k === 'm' || k === 'v' ? undefined : v); return JSON.stringify(a, f) === JSON.stringify(b, f); };

// ================================================================================================ routes given by their links
// A few movements a day (25-45) do not follow the route table: the way without taxiway C or D, or round a parked aircraft. The scheduler
// makes a router for each such case (30-60 ms and 6-7 MB each). To draw them the page needs only the link list: its base router is
// asked again while the table entry of that stand holds the recorded links. The geometry is compared with the recorded one; when it differs
// (1 case in 40: the push path sees closed links) the router of the variant is made after all.
const geomPrint = (rt) => { let h = 0x811c9dc5; const mix = (v) => { h = Math.imul(h ^ (v | 0), 0x01000193); h ^= h >>> 15; }; for (const P of rt.push ? [rt.pieces, rt.push.path.pieces] : [rt.pieces]) for (const p of P) { mix(p.s0Cm); mix(p.lenCm); mix(p.kind === 'arc' ? p.rCm * p.turn : 0); mix(Math.round(p.g.x0 * 10)); mix(Math.round(p.g.z0 * 10)); } return h >>> 0; };
const linksOf = (rt) => { const o = { v: rt.variant, l: packInts(rt.links.map(q => q[0])), g: geomPrint(rt), c: rt.cls }; if (rt.push) Object.assign(o, { p: rt.push.nLinks, w: rt.push.swing ?? -1, d: rt.push.run.turnDeg ?? -1 }); return o; };
function routeByLinks(router, table, rec, x, spanCm) {
  const dep = rec.role === 'dep', key = dep ? `dep|${rec.end}|${rec.entry}|base` : `arr|${rec.exitId}|${x.c}|base`; const G = table.groups, had = Object.prototype.hasOwnProperty.call(G, key), old = G[key], i = table.stands.indexOf(rec.stand); if (i < 0) return null;
  const L = unpackInts(x.l), t = []; L.forEach((id, k) => t.push(id, k - 1)); const at = (v) => { const a = []; a[i] = v; return a; }; let r = null;
  try {
    G[key] = { rev: false, t, leaf: at(L.length - 1), pn: at(x.p), sw: at(x.w), td: at(x.d) }; router.clearCache();
    r = dep ? router.departure(rec.stand, rec.end, { entry: rec.entry, spanCm }) : router.arrival(rec.exitId, rec.stand, { spanCm });
  } finally { if (had) G[key] = old; else delete G[key]; router.clearCache(); }
  if (!r || r.links.length !== L.length || r.links.some((q, k) => q[0] !== L[k]) || geomPrint(r) !== x.g) return null;
  r.variant = x.v; return r;
}

// ================================================================================================ export
/**
 * What a Sim has committed, in batches. s: {plan, router (base), sch() -> the scheduler, timeline(), committedTo(), routeOf(record)}.
 * take({ms = true}) -> a batch with everything new since the last one, or null (nothing new, or a decision is half done). After the Sim
 * has started over (setReports with reset) the numbering starts at 0 again.
 */
export class DayExporter {
  constructor(s) { this.s = s; this.start(); }
  start() { this.sch = this.s.sch(); this.seq = 0; this.L = []; this.nLog = 0; this.at = ''; this.vis = new Map(); const V = planVisits(this.s.plan, [...this.sch.stand.keys()]); this.ix = new Map(V.list.map((v, i) => [v.arr || v.dep, i])); for (const [k, L] of V.by) this.vis.set(k, L.map(v => this.ix.get(v.arr || v.dep)).join()); }
  take({ ms = true } = {}) {
    if (this.s.sch() !== this.sch) this.start(); const sch = this.sch, plan = this.s.plan; if (sch.gen) return null; const nx = sch.queue[sch.qi], next = nx ? nx.t : null; const at = [sch.nCommits, next, sch.tNow, this.s.committedTo(), timelinePrint(this.s.timeline())].join(); if (this.seq && at === this.at) return null; this.at = at;
    const now = [...sch.recs.values()]; let keep = 0; while (keep < now.length && keep < this.L.length && now[keep] === this.L[keep]) keep++; const tail = now.slice(keep); this.L = now; const mv = (id) => sch.mv.get(id);
    const x = {}; for (const r of tail) if (!r.gone && r.variant !== 'base') { const rt = this.s.routeOf(r); if (rt) x[r.id] = linksOf(rt); }
    const vis = {}; for (const [k, L] of sch.visits) { const q = L.map(v => this.ix.get(v.arr || v.dep)).join(); if (q !== this.vis.get(k)) { this.vis.set(k, q); vis[k] = q === '' ? [] : q.split(',').map(Number); } }
    const stats = {}; for (const k of Object.keys(sch.stats)) stats[k] = /^ms[A-Z]/.test(k) && !ms ? 0 : sch.stats[k];
    const rest = []; for (let i = sch.qi; i < sch.queue.length; i++) rest.push(sch.queue[i].t - plan.t0); const log = sch.log.slice(this.nLog), nLog = this.nLog; this.nLog = sch.log.length;
    // (a copy without references into the scheduler: a batch may be kept, posted or written later)
    return JSON.parse(JSON.stringify({ v: DAYPACK.v, seq: this.seq++, plan: plan.hash, tl: timelinePrint(this.s.timeline()), next, tNow: sch.tNow ?? null, to: Number.isFinite(this.s.committedTo()) ? this.s.committedTo() : null, n: sch.nCommits, hash: sch.hash >>> 0,
      keep, recs: encRecs(tail, mv), x, vis, log: [nLog, log], stats, queue: encInts(rest).put() }));
  }
}

// ================================================================================================ import
/** the visits of a plan as the scheduler makes them (sched.js setup): {list, by: Map(stand -> visits by planned start)} */
export function planVisits(plan, names) {
  const by = new Map(names.map(k => [k, []])), last = new Map(), list = []; const push = (v) => { by.get(v.stand).push(v); list.push(v); last.set(v.af, v); };
  for (const m of plan.movements) {
    if (m.role === 'arr') { push({ af: m.af, stand: m.stand, arr: m.id, dep: null, from: m.tBlock, to: plan.t1, on: null, off: null, cross: m.overflow }); continue; }
    let v = last.get(m.af); if (!v || v.dep || m.startsParked) { v = { af: m.af, stand: m.stand, arr: null, dep: null, from: plan.t0, to: 0, on: plan.t0, off: null, parked0: true, cross: m.overflow }; push(v); } v.dep = m.id; v.to = m.tBlock;
  }
  for (const L of by.values()) L.sort((a, b) => a.from - b.from); return { list, by };
}
/**
 * The reading side of a Scheduler, filled with batches: the fields that sim.js reads (recs, visits, mv, stand, stats, log, hash, tNow,
 * run, pendingAt, gateRow, fixedRoute) with the same meaning. o: as the Scheduler's, plus routeTable.
 */
export class DayStore {
  constructor(o) {
    this.imported = true; this.o = o; this.plan = o.plan; this.P = { ...SCHED, ...(o.params || {}) }; this.P.cost = { ...SCHED.cost, ...((o.params || {}).cost || {}) };
    this.mv = new Map(o.plan.movements.map(m => [m.id, m])); this.recs = new Map(); this.stand = new Map((o.stands.stands || []).map(s => [s.name, { name: s.name, nose: s.nose, hdg: s.hdg, contact: !!s.contact }]));
    const V = planVisits(o.plan, [...this.stand.keys()]); this.vlist = V.list; this.visits = V.by; this.vOf = new Map(); for (const v of V.list) { if (v.arr) this.vOf.set(v.arr, v); if (v.dep) this.vOf.set(v.dep, v); }
    this.log = []; this.hash = 0x811c9dc5; this.nCommits = 0; this.gen = null; this.qi = 0; this.next = -Infinity; this.queue = null; this.seq = 0; this.x = new Map(); this.stats = { dropped: 0, droppedIds: [], diverted: 0, divertedIds: [], realloc: 0, replanned: 0, keptOldEnd: 0, rearranged: 0, parkedTight: 0, parkedKept: 0, outlineKept: 0, solves: 0, expansions: 0, legs: 0, msRoute: 0, msTraj: 0, msItin: 0, msSearch: 0, msOutline: 0 };
    this.info = { batches: 0, replaced: 0, dropped: 0, moved: 0, byLinks: 0, byRouter: 0 };
  }
  run(t) { return t < this.next; }
  /** decisions still missing for the state at t: 0 exactly when t is covered */
  pendingAt(t) { if (t < this.next) return 0; if (!this.queue) return Math.max(1, this.plan.movements.length); let n = 0; for (const q of this.queue) if (q.t <= t) n++; return Math.max(1, n); }
  gateRow(m, stand) { const G = this.o.gateTimes && this.o.gateTimes.stands; return (G && G[stand] && G[stand][m.typeKey]) || null; }
  /** the first instant at which a record shows: the bridge leaving or the push of a departure, the drawn final of an arrival */
  shows(r) { if (r.gone) return FAR; if (r.role === 'arr') return r.t0; return this.stand.get(r.stand).contact && this.gateRow(r.m, r.stand) ? Math.min(r.undock, r.off) : r.off; }
  /**
   * The first instant at which two versions of a record can differ on the screen (or, with one of them, at which it shows). The final depends on the
   * runway end, the landing time and the touchdown point, the landing roll also on the exit and the speed there, the taxi on everything else: a direction
   * switch may give an aircraft that is on its final another way or other stops on the taxiways (sched.js commitSwitch: landing time and stand stay).
   */
  differs(a, b) {
    if (!a || !b) return this.shows(a || b); const first = Math.min(this.shows(a), this.shows(b)); if (a.gone || b.gone || a.stand !== b.stand) return first;
    if (a.role === 'dep') return a.undock === b.undock ? Math.min(a.off, b.off) : first;
    if (a.end !== b.end || a.t0 !== b.t0 || a.td !== b.td || a.tdOffsetCm !== b.tdOffsetCm) return first; return a.exitId === b.exitId && a.vExit === b.vExit && a.taxi0 === b.taxi0 ? a.taxi0 : a.td;
  }
  /** another runway timeline whose past is the same (Sim.setReports without a reset): a new switch ends the coverage where it starts */
  retime(timeline) { this.o.timeline = timeline; const s = timeline.switches.find(q => q.t > (this.tNow ?? -Infinity)); if (s && s.t < this.next) this.next = s.t; }
  /** adds a batch; {ok, reason, from, to, records, replaced}. A refused batch changes nothing */
  apply(b) {
    const no = (reason) => ({ ok: false, reason, from: this.next, to: this.next });
    if (!b || b.v !== DAYPACK.v) return no(`batch format ${b && b.v}, expected ${DAYPACK.v}`); if (b.plan !== this.plan.hash) return no(`the batch belongs to another plan (${b.plan}, here ${this.plan.hash})`); if (b.seq !== this.seq) return no(`batch ${b.seq} came, ${this.seq} expected`);
    const tl = timelinePrint(this.o.timeline); if (b.tl !== tl) return no(`the batch was committed with other runway directions (${b.tl}, here ${tl})`); const next = b.next == null ? Infinity : b.next; if (next < this.next) return no('the batch covers less than the one before it');
    const old = [...this.recs.values()]; if (b.keep > old.length || b.log[0] !== this.log.length) return no('the batch does not fit on what is here'); let tail, queue;
    try { tail = decRecs(b.recs, (id) => this.mv.get(id), (id) => this.vOf.get(id)); queue = decInts(b.queue); } catch (e) { return no('damaged batch: ' + e.message); }
    const was = new Map(old.slice(b.keep).map(r => [r.id, r])), ids = new Set(old.slice(0, b.keep).map(r => r.id)); let replaced = 0, bad = null; const put = [];
    for (const r of tail) { if (ids.has(r.id)) return no('damaged batch: a movement twice'); ids.add(r.id); const q = was.get(r.id); was.delete(r.id); if (q && same(q, r)) { put.push([r, q]); continue; } if (q) replaced++; if (this.differs(q, r) < this.next) bad = bad || r.id; put.push([r, null]); }
    for (const q of was.values()) if (this.differs(q, null) < this.next) bad = bad || q.id; if (bad) return no(`movement ${bad} would change before ${new Date(this.next).toISOString()}, which was reported as final`);
    if (next === Infinity && ids.size !== this.plan.movements.length) return no(`the day is incomplete: ${ids.size} of ${this.plan.movements.length} movements`);
    // ---- from here on nothing can fail
    for (const k in b.vis) { const L = b.vis[k].map(i => this.vlist[i]); for (const v of L) v.stand = k; this.visits.set(k, L); }
    for (const q of old.slice(b.keep)) { this.recs.delete(q.id); this.x.delete(q.id); const v = this.vOf.get(q.id); if (q.role === 'dep') v.off = null; else v.on = null; }
    for (const [r, q] of put) { const s = q || r; this.recs.set(s.id, s); if (b.x[s.id]) this.x.set(s.id, b.x[s.id]); if (!s.gone) { if (s.role === 'dep') s.v.off = s.off; else s.v.on = s.on; } }
    const from = this.next; this.next = next; this.queue = queue.map(t => ({ t: t + this.plan.t0 })); if (b.tNow != null) this.tNow = b.tNow; this.nCommits = b.n; this.hash = b.hash; for (const e of b.log[1]) this.log.push(e); this.stats = b.stats; this.seq++;
    const I = this.info; I.batches++; I.replaced += replaced; I.dropped += was.size; I.moved += Object.keys(b.vis).length;
    return { ok: true, reason: null, from, to: next, records: put.length, replaced, done: next === Infinity };
  }
  /** the route of a record that does not follow the route table, or undefined (then sim.js asks the router of its variant) */
  fixedRoute(r) {
    const x = this.x.get(r.id); if (!x) return undefined; const rt = routeByLinks(this.o.router, this.o.routeTable, r, x, this.o.perf(r.m.icao).spanCm); if (rt) { this.info.byLinks++; return rt; } this.x.delete(r.id); this.info.byRouter++; return undefined;
  }
}

// ================================================================================================ day files
/** the file of a committed day: text of one JSON object. sim: a Sim that has committed the whole day of a public plan */
export function encodeDay(sim, { inputs, stands, gateTimes, rule, planOpts, generator = '', licence = '' }) {
  if (!sim.covered().done) throw new Error('daypack: the day is not fully committed'); const plan = sim.plan; const commits = sim.exporter().take({ ms: false });
  const body = { plan: encodePlan(plan, inputs, { publicOnly: true }), commits };
  const head = { format: DAYPACK.format, v: DAYPACK.v, what: 'SHA Live 3D: a simulated traffic day (public plan, every movement inferred), already scheduled; see docs/phase3/faststart.md', generator, licence, src: 'inf', day: plan.day, n: plan.movements.length, commit: sim.hashes().commit,
    planKey: planKey({ day: plan.day, inputs, stands, gateTimes, rule, planOpts }), key: sim.key(), sum: hex(fnv1a32(JSON.stringify(body))) };
  const lines = [...Object.entries(head).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`), `"plan":${JSON.stringify(body.plan)}`, `"commits":${JSON.stringify(body.commits)}`]; return '{' + lines.join(',\n') + '}\n';
}
/**
 * Opens a day file: {ok, reason, plan, batch, key, commit}. ok only when the file is whole and its plan is the one this page would build
 * (the same code and plan inputs). The commit part is checked by Sim.importDay(batch, key) against the page's own key.
 * want: {day, inputs, stands, gateTimes, rule, planOpts}; a plan the caller has already built may be passed as want.plan (compared by hash).
 */
export function openDay(src, want) {
  const no = (reason) => ({ ok: false, reason }); let f = src; if (typeof src === 'string') { try { f = JSON.parse(src); } catch (e) { return no('the file is incomplete or damaged (not valid JSON)'); } }
  if (!f || f.format !== DAYPACK.format) return no('not a day file'); if (f.v !== DAYPACK.v) return no(`file format ${f.v}, this page reads ${DAYPACK.v}`); if (f.day !== want.day) return no(`the file is for ${f.day}, not ${want.day}`);
  if (!f.plan || !f.commits || hex(fnv1a32(JSON.stringify({ plan: f.plan, commits: f.commits }))) !== f.sum) return no('the file is damaged (checksum)');
  if (want.plan) { if (!f.key || want.plan.hash !== f.key.plan) return no(keyDiff(f.key, { plan: want.plan.hash })); return { ok: true, reason: null, plan: want.plan, batch: f.commits, key: f.key, commit: f.commit }; }
  const d = keyDiff(f.planKey, planKey(want)); if (d) return no(d); let plan; try { plan = decodePlan(f.plan, want.inputs); } catch (e) { return no('damaged plan: ' + e.message); }
  if (plan.hash !== f.key.plan) return no('the plan in the file is not the one its key names'); return { ok: true, reason: null, plan, batch: f.commits, key: f.key, commit: f.commit };
}
