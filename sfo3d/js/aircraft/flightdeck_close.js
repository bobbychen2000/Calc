// Closed flight-deck windows for models that come with six bare holes in the nose: through them one saw the inside of the far wall. Not the real windows of
// js/aircraft/flightdeck.js, only the repair for aircraft that stand in the background: a flat dark pane in every hole. Applied when a model is loaded
// (js/live/models.js decodeModel); the .sfom file stays as it is.
//
//   b738 (drawn for every 737)   the model's window surround is a set of strips (material `frame`, 4 to 5 cm wide) whose inner edges are six closed rings:
//                                two windshields of four corners, four side windows of twelve. Each ring lies in a plane within 12 mm (measured on the file);
//                                the pane is that polygon. The strips were drawn as glass, black like the panes: they get the grey the file gives them.
//
// The panes share the material group of the other untextured parts: no draw call of their own. Pure arithmetic: tools/models/test_flightdeck.mjs runs it.
export const OPEN_WINDOWS = { b738: { frame: 14, rings: 6, area: [0.1, 0.5] } };                 // m2: the outer edge of the surround (1.4 m2) is not a pane
export const hasOpenWindows = (key) => !!OPEN_WINDOWS[key];

/** mesh { pos, nrm, uv, zone, idx, nv, draws, mats } -> the same with the panes added (new corners after all others), or null when the file is another one */
export function closeWindows(key, M) {
  const S = OPEN_WINDOWS[key]; if (!S) return null; const { pos, idx } = M, at = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  // free edges of the surround, corners at the same place (4 mm) taken as one
  const ids = new Map(), P = [], id = (i) => { const p = at(i), k = p.map(v => Math.round(v * 250)).join(); let j = ids.get(k); if (j === undefined) { ids.set(k, j = P.length); P.push(p); } return j; }, E = new Set();
  for (const d of M.draws) if (d.mat === S.frame) for (let i = d.first; i < d.first + d.count; i += 3) { const t = [id(idx[i]), id(idx[i + 1]), id(idx[i + 2])]; if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) for (let k = 0; k < 3; k++) E.add(t[k] + ',' + t[(k + 1) % 3]); }
  const next = new Map(); for (const e of E) { const [a, b] = e.split(',').map(Number); if (!E.has(b + ',' + a)) next.set(b, a); }       // backwards: the pane's side of the edge
  const seen = new Set(), rings = [];
  for (const s of next.keys()) { const L = []; let a = s; while (a !== undefined && !seen.has(a)) { seen.add(a); L.push(P[a]); a = next.get(a); } if (a !== s || L.length < 3) continue;
    const n = [0, 0, 0], c = [0, 0, 0]; L.forEach((p, i) => { const q = L[(i + 1) % L.length]; for (let k = 0; k < 3; k++) { const u = (k + 1) % 3, v = (k + 2) % 3; n[k] += p[u] * q[v] - p[v] * q[u]; c[k] += p[k] / L.length; } });
    const l = Math.hypot(...n); if (l / 2 >= S.area[0] && l / 2 <= S.area[1]) rings.push({ L, c, n: n.map(v => v / l) }); }
  if (rings.length !== S.rings) return null;
  const np = [], nn = [], ni = []; for (const { L, c, n } of rings) { const b = M.nv + np.length / 3; for (const p of [c, ...L]) { np.push(...p); nn.push(...n); } for (let i = 0; i < L.length; i++) ni.push(b, b + 1 + i, b + 1 + (i + 1) % L.length); }
  const mats = M.mats.map((m, i) => (i === S.frame ? { ...m, kind: 'dark', rough: 0.5 } : m)); mats.push({ kind: 'glass', color: [0.02, 0.02, 0.02], tex: -1, rough: 0.05, metal: 0, white: 1 });
  const nv = M.nv + np.length / 3, grow = (A, B, Ty) => { const R = new Ty(A.length + B.length); R.set(A); R.set(B, A.length); return R; };
  return { pos: grow(pos, np, Float32Array), nrm: grow(M.nrm, nn, Float32Array), uv: grow(M.uv, new Float32Array(np.length / 3 * 2), Float32Array), zone: grow(M.zone, new Uint8Array(np.length / 3).fill(5), Uint8Array), idx: grow(idx, ni, Uint32Array), nv,
    draws: [...M.draws, { mat: mats.length - 1, first: idx.length, count: ni.length, part: 'pane' }], mats };
}
