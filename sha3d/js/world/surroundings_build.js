// SHA Live 3D surroundings: loading and building (new; js/live/surroundings.js imports it only on the tiers that show the surroundings). The work is a generator
// that yields every few milliseconds; the extension runs it a slice a frame, the film recorder at once.
import { gl, Mesh, texture } from '../gl.js';
import { Surroundings, SUR_TIER, streets, roadMesh, traffic } from './surroundings.js';
import { decodeNear, farCitySlices, clearSun, heightLimit, vary, BF } from './surroundings_plan.js';
import { farSheet, nearSheet, mkCanvas } from './surroundings_map.js';
import { bakeTrees } from './surroundings_tree.js';
import { mapBuildings } from './surroundings_poly.js';

const NONE = { buildings: '', trees: { n: 0, cell: 32, nx: 0, nz: 0, counts: '', data: '' }, rect: [0, 0, 0, 0], far: null, service_road: [] };   // (without the file: the outlines and streets of the map alone)
async function pixels(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const bmp = await createImageBitmap(new Blob([u], { type: u[0] === 0xff ? 'image/jpeg' : 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), cv = mkCanvas(bmp.width, bmp.height), cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(bmp, 0, 0); if (bmp.close) bmp.close(); return { w: cv.width, h: cv.height, cv, data: cx.getImageData(0, 0, cv.width, cv.height).data };
}
/** a painted sheet as a texture; at most 4 samples along a slanted footprint (js/gl.js would take window.ANISO, up to 16) */
function sharp(S) { const A = window.ANISO; window.ANISO = Math.min(A || 1, 4); try { return texture(S.W, S.H, { source: S.cv, mips: true, aniso: 4 }); } finally { window.ANISO = A; } }
/** all the work, yielding every few milliseconds */
function* work(S, ctx, D, s2, far, attr) {
  const T = S.T, U = ctx.ground.uniforms, A = ctx.airport, t0 = performance.now(), near = decodeNear(D), lim = heightLimit(A); let t = t0; const lap = (k) => { const n = performance.now(); (S.info.ms ||= {})[k] = Math.round(n - t); t = n; }; S.info.varied = [vary(near.b, near.n, lim)]; clearSun(near.b, near.n, undefined, near.trees); yield;
  // the outlines of the map: nearly rectangular ones join the kits
  const B3 = (typeof window !== 'undefined' && window.SHA_BUILDINGS3D) || { claims: [] }, red = (x, z) => { const i = Math.floor((x - s2.rect[0]) / s2.res), j = Math.floor((z - s2.rect[1]) / s2.res); if (i < 0 || j < 0 || i >= s2.w || j >= s2.h) return 0; const o = (j * s2.w + i) * 4; return s2.data[o] > 1.06 * s2.data[o + 1] ? 1 : 0; };
  // (and the airport's own small buildings that no one has given a form: pump houses, sheds, gate houses)
  const own = (B3.parts || []).filter(p => p.style === 'generic' && p.polys && p.polys.length).map(p => ({ id: p.of || p.id, ring: p.polys[0][0], area_m2: p.area, kind: p.area < 700 ? 'shed' : 'building', height_m: p.area < 450 ? 5.4 : p.h })), skip = new Set(B3.claims); for (const p of own) skip.delete(p.id);
  const M = mapBuildings([...(A.context.buildings || []), ...own], skip, lim, red); { const b = new Float32Array(near.b.length + M.kit.length); b.set(near.b); b.set(M.kit, near.b.length); near.b = b; near.n += M.n; } if (M.data) S.poly.mesh = new Mesh(M.data); lap('map'); yield;
  const F = D.far ? yield* farCitySlices(A, D.far, { reach: Math.min(T.far, 9900) }) : { blocks: [], b: new Float32Array(0), n: 0, roads: [], canals: [] }; S.info.varied.push(vary(F.b, F.n, lim, 1)); clearSun(F.b, F.n); lap('far city'); yield; S.build(near, F); lap('kits'); yield;
  const L = streets(A, F, lim); yield; const rm = yield* roadMesh(L, D.service_road, fenceRuns(A, ctx.ground.pavedAt, B3)); S.setRoads(rm); S.roads(traffic(L, T.dense)); lap('streets'); yield;
  const trees = yield* bakeTrees(T.tex); S.setTrees(trees.data, trees.w, trees.h); lap('trees'); S.ready = true; yield;
  const n = yield* nearSheet(s2, A, ctx.ground.pavedAt, near, F, D, T.nearRes); U.uS2 = sharp(n); U.uS2Mix = 1; U.uHasS2 = 1; U.uCityOn = 1; lap('ground near'); yield;
  if (far) { const f = yield* farSheet(F, far.rect, T.farRes, far.cv, attr); U.uFarCol = sharp(f); U.uFarHi = 1; lap('ground far'); }
  S.rev = 1; S.info.state = 'ready'; S.info.total = Math.round(performance.now() - t0); S.info.counts = { nearBuildings: near.n, mapRaised: M.raised, farBuildings: F.n, trees: near.trees.n, blocks: F.blocks.length, streets: L.length };
}
/** the fence of the aerodrome: its mapped boundary where it runs through open ground, not along pavement or through a building */
function fenceRuns(A, paved, B3) {
  const polys = (B3.parts || []).concat(B3.hangars || []).flatMap(p => (p.polys && p.polys.length ? [p.polys[0][0]] : p.ring ? [p.ring] : [])), bb = polys.map(r => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9])), out = [];
  const free = (x, z) => { for (let k = 0; k < 8; k++) if (paved(x + 9 * Math.cos(k * 0.785), z + 9 * Math.sin(k * 0.785)) > 0.4) return false; return !bb.some(b => x > b[0] - 8 && x < b[2] + 8 && z > b[1] - 8 && z < b[3] + 8); };
  for (const r of A.aerodrome.rings) { let run = []; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12)); for (let k = 0; k < n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; if (free(...p)) run.push(p); else { if (run.length > 4) out.push(run); run = []; } } } if (run.length > 4) out.push(run); }
  return out;
}
/** the scene object with its renderer items; load() reads the data and returns the work */
export function surroundings(ctx) {
  const S = new Surroundings(ctx.R, { ...SUR_TIER[ctx.quality.name], name: ctx.quality.name }); S.poly = { mesh: null, bbox: null, count: 0, draw() { if (this.mesh) this.mesh.draw(); } }; S.info = { state: 'loading' }; const items = S.items([S.poly]);
  return { S, items, async load() {
    const D = await fetch(new URL('../../data/sha_surroundings.json', import.meta.url)).then(r => { if (!r.ok) throw new Error('data/sha_surroundings.json: ' + r.status); return r.json(); }).catch(e => { console.warn('[surroundings] only what the map has', e); return NONE; }), W = window, G2 = W.SHA_GROUND_S2, LF = W.SHA_LANDCOVER_FAR;
    const s2 = Object.assign(await pixels(G2.png), { rect: G2.rect, res: G2.res_m || 10 }), far = LF ? Object.assign(await pixels(LF.png_col), { rect: LF.rect }) : null, attr = LF ? await pixels(LF.png_attr) : null; S.info.state = 'building'; return work(S, ctx, D, s2, far, attr);
  } };
}
