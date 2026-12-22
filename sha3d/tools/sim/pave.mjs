// SHA Live 3D Phase 3 (package P3-C2): the drawn pavement as a point test in node (design s.5 "Pavement"). Node 22 and the page.
//
//   node tools/sim/pave.mjs                         self checks and the baseline (centrelines, stand nodes) of the taxi graph
//   SOFTGL=1 node livetest.mjs tools/sim/pave.mjs   the same 10,000 points through SHA.qa.pavedVec in the page (one browser run,
//                                                   no render): 0 disagreements expected, the polygons are the same
//
//   import { makePave } from './pave.mjs';  const pv = makePave({airport, buildings3d});
//   pv.paved(x, z)     drawn pavement: exactly the polygons of js/live/gates.js vectorPavement (runway, shoulders and blast pads,
//                      taxiways, taxiway shoulders, aprons, helipads, plus what the terminals package paints through its
//                      pavement(api) hook: airside fill, its apron part, stand-head fill); even-odd per polygon with its holes
//   pv.load(x, z)      load-bearing pavement: the same without shoulders and blast pads
//   pv.dist(x, z)      distance (m) from a point to the nearest drawn pavement edge (0 on pavement)
//   gapOf(x, z, d)     the KNOWN_GAPS entry that a point d m off the pavement belongs to, or null
//   openGaps(pv, taxigraph)   the entries that are still true: a taxi centreline leaves the pavement there
// The test itself is written here from scratch (cells of 8 m: inside, outside, or edge -> exact test over the edges of the cell's
// band), so that a defect of the page's code would show as a disagreement.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), DATA = path.join(HERE, '../../data/');
const J = (n) => JSON.parse(fs.readFileSync(DATA + n, 'utf8'));
const CELL = 8;

/** the fills of the airfield map: [{rings, load, src}] in the page's order */
export function fillsOf(airport, buildings3d) {
  const F = []; const add = (rings, load, src) => { const R = (rings || []).filter(r => r && r.length >= 3); if (R.length) F.push({ rings: R, load, src }); };
  const S = airport.surfaces || {}; const pr = (p) => [p.ring, ...(p.holes || [])];
  for (const [k, load] of [['runway', true], ['runway_shoulders_blast_pads', false], ['taxiway', true], ['taxiway_shoulders', false]]) for (const p of S[k] || []) add(pr(p), load, k);
  for (const a of airport.aprons || []) add(pr(a), true, 'apron'); for (const h of airport.helipads || []) add(pr(h), true, 'helipad');
  const B = buildings3d || {}; const A = B.airside_fill, H = B.stand_head_fill;
  if (A) { for (const p of A.polys || []) add(p, true, 'airside_fill'); for (const p of A.apron_polys || []) add(p, true, 'airside_fill apron'); }
  if (H) for (const p of H.polys || []) add(p, true, 'stand_head_fill');
  return F;
}

class Raster {
  constructor(fills) {
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const f of fills) for (const r of f.rings) for (const p of r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    this.x0 = Math.floor(x0 / CELL) * CELL - CELL; this.z0 = Math.floor(z0 / CELL) * CELL - CELL; this.w = Math.ceil((x1 - this.x0) / CELL) + 2; this.h = Math.ceil((z1 - this.z0) / CELL) + 2;
    // per cell: 0 outside every fill, 1 inside at least one fill whose edges do not touch the cell, 2 decide exactly
    this.c = new Uint8Array(this.w * this.h); this.fills = fills.map(f => this.index(f)); const edge = new Map();   // cell -> fills with an edge in it
    this.fills.forEach((F, k) => { for (const e of F.E) this.walk(e, (i) => { let L = edge.get(i); if (!L) edge.set(i, L = new Set()); L.add(k); }); });
    this.edge = edge;
    this.fills.forEach((F, k) => {   // cells of the fill without one of its own edges: decided by their centre
      const a = Math.max(0, Math.floor((F.bb[0] - this.x0) / CELL)), b = Math.min(this.w - 1, Math.floor((F.bb[2] - this.x0) / CELL)), c = Math.max(0, Math.floor((F.bb[1] - this.z0) / CELL)), d = Math.min(this.h - 1, Math.floor((F.bb[3] - this.z0) / CELL));
      for (let j = c; j <= d; j++) { const zc = this.z0 + (j + 0.5) * CELL; const X = this.cross(F, zc); for (let i = a; i <= b; i++) { const q = j * this.w + i; if (this.c[q] === 1) continue; const E = edge.get(q); if (E && E.has(k)) continue; const xc = this.x0 + (i + 0.5) * CELL; let n = 0; for (const x of X) if (x > xc) n++; if (n & 1) this.c[q] = 1; } }
    });
    for (const q of edge.keys()) if (this.c[q] !== 1) this.c[q] = 2;
  }
  index(f) {
    const E = [], bb = [1e9, 1e9, -1e9, -1e9]; for (const r of f.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[j], b = r[i]; E.push([a[0], a[1], b[0], b[1]]); bb[0] = Math.min(bb[0], b[0]); bb[1] = Math.min(bb[1], b[1]); bb[2] = Math.max(bb[2], b[0]); bb[3] = Math.max(bb[3], b[1]); }
    const rows = new Map(); for (const e of E) for (let k = Math.floor(Math.min(e[1], e[3]) / CELL); k <= Math.floor(Math.max(e[1], e[3]) / CELL); k++) { let L = rows.get(k); if (!L) rows.set(k, L = []); L.push(e); }
    return { E, bb, rows };
  }
  /** the x of every crossing of a horizontal line with a fill's edges (half-open in z: a vertex counts once) */
  cross(F, z) { const o = []; for (const e of F.rows.get(Math.floor(z / CELL)) || []) if ((e[1] <= z) !== (e[3] <= z)) o.push(e[0] + (e[2] - e[0]) * (z - e[1]) / (e[3] - e[1])); return o; }
  /** every cell an edge passes (the cells of its bounding box that its line comes near) */
  walk(e, f) {
    const L = Math.hypot(e[2] - e[0], e[3] - e[1]), n = Math.max(1, Math.ceil(L / (CELL / 4))); let last = -1;
    for (let k = 0; k <= n; k++) { const i = Math.floor((e[0] + (e[2] - e[0]) * k / n - this.x0) / CELL), j = Math.floor((e[1] + (e[3] - e[1]) * k / n - this.z0) / CELL); if (j * this.w + i === last) continue; last = j * this.w + i; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) f((j + a) * this.w + i + b); }   // (one cell of margin: a diagonal step cannot miss a corner)
  }
  inFill(F, x, z) { let n = 0; for (const q of this.cross(F, z)) if (q > x) n++; return (n & 1) === 1; }
  test(x, z) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL); if (i < 0 || j < 0 || i >= this.w || j >= this.h) return false; const q = j * this.w + i; const v = this.c[q]; if (v < 2) return v === 1;
    for (const k of this.edge.get(q)) if (this.inFill(this.fills[k], x, z)) return true; return false;
  }
}

export function makePave({ airport, buildings3d } = {}) {
  airport = airport || J('sha_airport.json'); buildings3d = buildings3d || J('sha_buildings3d.json');
  const F = fillsOf(airport, buildings3d); const all = new Raster(F), load = new Raster(F.filter(f => f.load));
  const dist = (x, z) => { if (all.test(x, z)) return 0; let d = 1e9; for (const f of all.fills) { if (x < f.bb[0] - d || x > f.bb[2] + d || z < f.bb[1] - d || z > f.bb[3] + d) continue; for (const e of f.E) { const ex = e[2] - e[0], ez = e[3] - e[1]; const t = Math.max(0, Math.min(1, ((x - e[0]) * ex + (z - e[1]) * ez) / (ex * ex + ez * ez || 1))); const q = Math.hypot(e[0] + ex * t - x, e[1] + ez * t - z); if (q < d) d = q; } } return d; };
  return { paved: (x, z) => all.test(x, z), load: (x, z) => load.test(x, z), dist, fills: F, info: { fills: F.length, bySrc: F.reduce((o, f) => { o[f.src] = (o[f.src] || 0) + 1; return o; }, {}) } };
}

/** where the OSM pavement polygons stop short of a junction, so that even the taxi centreline runs over grass (nodes: docs/phase3/movement.md s.7).
 *  r: around the node(s); max: how far off a wheel gets there today. Anything farther, or anywhere else, is not explained by them. For the owner of sha_airport.json */
export const KNOWN_GAPS = [
  { name: 'east apron (277, -391), nodes 662 and 473', x: 277, z: -391, r: 18, max: 8 },
  { name: 'east apron (245, -794), nodes 603 and 464', x: 245, z: -794, r: 12, max: 2.5 },
  { name: 'east apron (241, -981), node 544', x: 241, z: -981, r: 20, max: 17 },
];
export const gapOf = (x, z, d = 0) => KNOWN_GAPS.find(g => Math.hypot(x - g.x, z - g.z) <= g.r && d <= g.max) || null;
export function openGaps(pv, taxigraph) {
  return KNOWN_GAPS.filter(g => taxigraph.links.some(l => l.status === 'open' && l.pts.some((b, i) => { if (!i) return false; const a = l.pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))); if (Math.min(a[0], b[0]) > g.x + g.r || Math.max(a[0], b[0]) < g.x - g.r) return false; for (let k = 0; k <= n; k++) { const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n; if (Math.hypot(x - g.x, z - g.z) <= g.r && !pv.paved(x, z)) return true; } return false; })));
}

/** 10,000 repeatable points: 40 % over the field, 60 % within 3 m of a polygon edge, where a wrong polygon or rule shows */
export function testPoints(pv, n = 10000) {
  let s = 0x5a17; const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let bb = [1e9, 1e9, -1e9, -1e9]; const E = []; let len = 0; for (const f of pv.fills) for (const r of f.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[j], b = r[i]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); E.push([a, b, len]); bb = [Math.min(bb[0], b[0]), Math.min(bb[1], b[1]), Math.max(bb[2], b[0]), Math.max(bb[3], b[1])]; }
  const P = []; for (let i = 0; i < n; i++) {
    if (i < 0.4 * n) { P.push([bb[0] - 50 + rnd() * (bb[2] - bb[0] + 100), bb[1] - 50 + rnd() * (bb[3] - bb[1] + 100)]); continue; }
    const u = rnd() * len; let lo = 0, hi = E.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (E[m][2] < u) lo = m + 1; else hi = m; } const [a, b] = E[lo], t = rnd(); P.push([a[0] + (b[0] - a[0]) * t + (rnd() - 0.5) * 6, a[1] + (b[1] - a[1]) * t + (rnd() - 0.5) * 6]);
  }
  return P.map(p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
}

// ---- the harness job: node livetest.mjs tools/sim/pave.mjs
export default async ({ page, base }) => {
  const pv = makePave(); const P = testPoints(pv); const mine = P.map(p => pv.paved(p[0], p[1]));
  await page.goto(base + 'live.html?fixedres=1&quality=low&t=' + encodeURIComponent('2026-11-14T03:00:00Z')); await page.waitForFunction(() => window.__shaReady || window.__shaError, null, { timeout: 0 });
  const err = await page.evaluate(() => window.__shaError || null); if (err) throw new Error(err);
  const V = await page.evaluate((P) => P.map(p => SHA.qa.pavedVec(p[0], p[1])), P);
  const bad = P.filter((p, i) => V[i] !== mine[i]); const res = { points: P.length, paved: mine.filter(Boolean).length, disagree: bad.length, first: bad.slice(0, 5), nulls: V.filter(v => v === null).length };
  const out = path.join(HERE, '../../out/phase3/C2'); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'pave_page.json'), JSON.stringify(res));
  console.log(`${bad.length === 0 ? 'PASS' : 'FAIL'} pave.mjs = SHA.qa.pavedVec on ${P.length} points: ${bad.length} disagreements, ${res.paved} on pavement, ${pv.info.fills} polygons`); if (bad.length) { console.log(JSON.stringify(bad.slice(0, 10))); process.exitCode = 1; }
};

// ---- self checks and baseline
function main() {
  let fail = 0; const ok = (n, c, d) => { if (!c) fail++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}: ${d}`); }; const t0 = performance.now(); const pv = makePave(); const t1 = performance.now(); console.log(`INFO ${pv.info.fills} polygons ${JSON.stringify(pv.info.bySrc)}, built in ${Math.round(t1 - t0)} ms`);
  // the cells against a plain even-odd test of every polygon
  const P = testPoints(pv); const plain = (x, z) => pv.fills.some(f => { let c = false; for (const r of f.rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; });
  let bad = 0, on = 0; for (const p of P) { const v = pv.paved(p[0], p[1]); if (v) on++; if (v !== plain(p[0], p[1])) bad++; } ok('cell test = plain even-odd test', bad === 0, `${bad} of ${P.length} points differ, ${on} on pavement`);
  const G = J('sha_taxigraph.json'), S = J('sha_stands.json'); const N = S.stands.filter(s => !pv.paved(s.nose[0], s.nose[1])); ok('stand stop nodes on pavement', N.length === 0, `${N.length} of ${S.stands.length} off`);
  let n = 0, off = 0; const L = new Map(); for (const l of G.links) { if (l.status !== 'open') continue; for (let i = 1; i < l.pts.length; i++) { const a = l.pts[i - 1], b = l.pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(d / 5)); for (let j = 0; j < k; j++) { const x = a[0] + (b[0] - a[0]) * j / k, z = a[1] + (b[1] - a[1]) * j / k; n++; if (!pv.paved(x, z)) { off++; L.set(l.id, Math.max(L.get(l.id) || 0, pv.dist(x, z))); } } } }
  console.log(`INFO baseline: ${off} of ${n} centreline samples (5 m) of the open links off the drawn pavement, on ${L.size} links, farthest ${Math.max(0, ...L.values()).toFixed(1)} m from it`);
  const O = openGaps(pv, G); ok('the known gaps are still there (else take them out of KNOWN_GAPS)', O.length === KNOWN_GAPS.length, `${O.length} of ${KNOWN_GAPS.length}: a taxi centreline leaves the pavement`);
  const q = performance.now(); let c = 0; for (let k = 0; k < 100; k++) for (const p of P) if (pv.paved(p[0], p[1])) c++; console.log(`INFO ${(1000 * (performance.now() - q) / (100 * P.length)).toFixed(2)} us per point (points near edges)`);
  process.exitCode = fail ? 1 : 0;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
