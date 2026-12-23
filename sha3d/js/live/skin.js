// The close-range skin of an airliner (docs/phase4/skin.md): one extra picture of distances (tools/liveries/skin.py: joints, doors, windows, lettering, stains), worn in
// addition to the livery while the aircraft is near, on the high and ultra tiers. This file knows which livery has one, tells the shader (js/shaders/aircraft_real.js,
// chunk 'acr_skin') which part of the aircraft a vertex belongs to, and loads and frees the picture within the budget of the sharp liveries (js/live/models.js SHARP).
import { gl } from '../gl.js';
import { SKIN as CES_B77W } from '../../data/liveries/CES/b77w-skin.js';
import { ENG_77W as ENG } from '../aircraft/stretch.js';

export const SKINS = { 'CES:b77w': CES_B77W };
/** on: js/live/app.js sets the budget of the sharp liveries by tier; a skin needs the 288 MB of the high tier. px: pixels per metre from which on it is worn */
export const SKIN = { on: true, minBudget: 256e6, px: 2.5, bytes: 4096 * 2048 * 4 * 4 / 3 };
const keys = new Set(Object.keys(SKINS).map(k => k.split(':')[1]));
export const hasSkin = (modelKey) => keys.has(modelKey);

const HALF = [[57, 3.10], [60, 2.75], [62, 2.46], [64, 2.07], [66, 1.63], [68, 1.14], [70, 0.75], [72.8, 0.24]];   // half the width of the body behind the last window [cut from the model]
const bodyW = (s) => { let i = 1; while (i < HALF.length - 1 && HALF[i][0] < s) i++; const [a, u] = HALF[i - 1], [b, v] = HALF[i]; return s < 57 ? 3.1 : Math.max(0.2, u + (v - u) * (s - a) / (b - a)); }, axisY = (s) => (s < 10 ? -0.64 * (1 - s / 10) ** 2 : s > 55.5 ? 0.085 * (s - 55.5) : 0);
/** which chart a triangle of the 777 belongs to (0 none, 1 body, 2 wing, 3 fin, 4 tailplane, 5 cowl, 6 the walls inside the slit of the elevator), from its middle and its normal, in model units */
export function chartOf(zone, kind, x, y, z, nx, ny, nz) {
  if (kind !== 0) return 0; const s = -x, a = Math.abs(z);
  if (zone === 1) return 3;
  if (zone === 2) { const dy = y - ENG.y, dz = a - ENG.z, r = Math.hypot(dy, dz), q = s + ENG.x; return r > 1.35 && r < 2.05 && q > 0.2 && q < 5.4 && (ny * dy + nz * Math.sign(z) * dz) / r > 0.3 ? 5 : 0; }
  if (zone !== 0 && zone !== 4) return 0;
  if (s > 57 && a < 0.62 && y > 3.12) return 3;
  if (s > 62.3 + 0.769 * a && a > bodyW(s) + 0.05 && y > 0.8 && y < 2.9) return Math.abs(ny) > 0.35 ? 4 : Math.abs(nx) > 0.6 && Math.abs(nz) > 0.3 ? 6 : 0;   // (behind the leading edge of the tailplane: ahead of it the body itself is that wide, and its rear door lost a corner)
  if (s > 57) return a < bodyW(s) + 0.25 && Math.hypot(y - axisY(s), z) < 3.75 ? 1 : 0;       // (the tail cone is flat at the sides and pointed: every part of it is body)
  const fair = s > 22 && s < 47;                                                             // (the fairing under the wing root is a box: its corners lie further out than the round body, its walls beyond the wing's first rib)
  if (zone === 0 && a > 3.2 && s > 24 && s < 52) return Math.abs(ny) > 0.3 || nx > 0.5 ? 2 : fair && a < 3.6 && y < -1.2 ? 1 : 0;
  const r = Math.hypot(y - axisY(s), z); if (zone === 4 && s > 30 && ny * y + nz * z < 0.2 * r) return 0;        // (the inside of the doors of the main gear)
  return a < 3.35 && r < (fair ? 4.6 : 3.75) && r > (s < 5 ? 0 : 0.7 * bodyW(s)) ? 1 : 0;
}
/** four numbers per vertex: the chart in the first; on the panes of the cockpit the distances to their (up to) four sides, for the frames */
export function skinAttribute({ pos, nrm, extra, idx, nv }) {
  const out = new Float32Array(nv * 4), panes = [], at = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const I = [idx[t], idx[t + 1], idx[t + 2]], e = extra[I[2] * 4], zone = Math.floor(e % 16 + 0.5), kind = Math.floor(extra[I[2] * 4 + 1] % 8 + 0.5), m = [0, 0, 0], n = [0, 0, 0];
    for (const i of I) for (let k = 0; k < 3; k++) { m[k] += pos[i * 3 + k] / 3; n[k] += nrm[i * 3 + k] / 3; }
    if (kind === 1) { if (m[0] > -4 && extra[I[2] * 4 + 2] > 0.1) panes.push(I); continue; }   // (rougher than 0.1: not the panes of js/aircraft/flightdeck_join.js, which have frames of their own)
    const c = extra[I[2] * 4 + 3] > 0.05 ? 0 : chartOf(zone, kind, m[0], m[1], m[2], n[0], n[1], n[2]); if (c) for (const i of I) if (!out[i * 4]) out[i * 4] = c;
  }
  // panes: triangles that share a place belong together; an edge of only one triangle is an outer edge; outer edges that go on nearly straight are one side
  const key = (i) => at(i).map(v => Math.round(v * 40)).join(), seen = new Map(), grp = panes.map((_, i) => i), root = (i) => { while (grp[i] !== i) i = grp[i]; return i; };
  panes.forEach((T, i) => { for (const v of T) { const k = key(v); if (seen.has(k)) grp[root(i)] = root(seen.get(k)); else seen.set(k, i); } });
  const G = new Map(); panes.forEach((T, i) => { const r = root(i); if (!G.has(r)) G.set(r, []); G.get(r).push(T); });
  for (const L of G.values()) {
    const E = new Map(); for (const T of L) for (let c = 0; c < 3; c++) { const a = T[c], b = T[(c + 1) % 3], k = [key(a), key(b)].sort().join('|'); E.set(k, E.has(k) ? null : [a, b]); }
    const next = new Map(), P = new Map(); for (const e of E.values()) if (e) for (const [a, b] of [e, [e[1], e[0]]]) { const k = key(a); P.set(k, at(a)); if (!next.has(k)) next.set(k, []); next.get(k).push(key(b)); }
    const loop = []; let k = next.keys().next().value, prev = null; while (k && loop.length < 40) { loop.push(k); const q = next.get(k).find(x => x !== prev && x !== loop[0]) || null; prev = k; k = loop.includes(q) ? null : q; }
    const pt = loop.map(q => P.get(q)), N = pt.length, dir = (i) => { const a = pt[i], b = pt[(i + 1) % N], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1; return [...d.map(v => v / l), l]; };
    let sides = []; for (let i = 0; i < N; i++) { const d = dir(i), p = dir((i + N - 1) % N), turn = d[0] * p[0] + d[1] * p[1] + d[2] * p[2]; if (turn < 0.86 || !sides.length) sides.push([i]); else sides[sides.length - 1].push(i); }
    if (sides.length > 1) { const d = dir(0), p = dir(N - 1); if (d[0] * p[0] + d[1] * p[1] + d[2] * p[2] >= 0.86) sides[0] = [...sides.pop(), ...sides[0]]; }
    sides = sides.map(q => ({ q, l: q.reduce((a, i) => a + dir(i)[3], 0) })).sort((a, b) => b.l - a.l).slice(0, 4);
    const dist = (p, i) => { const a = pt[i], d = dir(i), t = Math.max(0, Math.min(d[3], (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2])); return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t, p[2] - a[2] - d[2] * t); };
    for (const T of L) for (const v of T) for (let j = 0; j < 4; j++) out[v * 4 + j] = sides[j] ? Math.min(...sides[j].q.map(i => dist(at(v), i))) : 9;
  }
  return out;
}
/** gives a model that has a skin its attribute (location 9; other models read the constant 0) */
export function attachSkin(mesh, M) {
  if (!hasSkin(M.key)) return; gl.bindVertexArray(mesh.vao); const b = gl.createBuffer(); mesh.bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, skinAttribute(M), gl.STATIC_DRAW); gl.enableVertexAttribArray(9); gl.vertexAttribPointer(9, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
}

let none = null; const lin = (h) => [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** a picture of numbers (no colour space) with its smaller copies */
export function dataTexture(img) {
  const w = img.width, h = img.height, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); return { tex: t, w, h };
}
/** the uniforms of the skin for one aircraft: tex (or null) comes from js/live/models.js skinTexture */
export function skinUniforms(U, tex, sk) {
  if (!none) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1); none = { tex: t }; }   // (0.016: no paint swallows a colour altogether)
  U.uSkin = tex || none; U.uSkinOn = tex ? 1 : sk && !(typeof window !== 'undefined' && window.SHA_LIVERY_BASE && !window.SHA_LIVERY_SKIN) ? -1 : 0;   // (-1: it has one but is far away; a copy in one folder says with SHA_LIVERY_SKIN that it has the picture)
  if (tex) U.uPaint = sk.lin || (sk.lin = sk.paints.flatMap(lin).map(v => Math.max(v, 0.016)));
}
