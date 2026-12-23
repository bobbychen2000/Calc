// Loader of the terrain files (data/terrain/*.bin, built by tools/terrain/, format in tools/terrain/pack.py): the 3DEP height
// rings and patches, the lakes, the mesh quadtrees, the land-cover class maps and the motorway network. One await before
// buildLiveWorld / buildBaseWorld; everything after it (js/world/terrain.js) is synchronous.
//   tiers: ultra / high / medium read the *_hi files, low / lite (phones) the *_lo ones
//   window.SFO_TERRAIN_BASE / SFO_TERRAIN_EXT: other location or extension (artifact builds rename the files)
export const TIER_SET = { ultra: 'hi', high: 'hi', medium: 'hi', low: 'lo', lite: 'lo' };
export const HQ = 0.05, H0 = -50;            // height code -> world y (m)
const DT = { u8: Uint8Array, i16: Int16Array, u16: Uint16Array, u32: Uint32Array, i32: Int32Array, f32: Float32Array };

async function gunzip(buf) {
  const b = new Uint8Array(buf, 0, 2); if (!(b[0] === 0x1f && b[1] === 0x8b)) return buf;   // (a server may have undone the gzip as a content encoding)
  return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
// 'h16': zigzag residuals of the plane predictor, high and low bytes in separate planes
function decodeH16(src, nz, nx) {
  const n = nz * nx, q = new Uint16Array(n);
  for (let j = 0, k = 0; j < nz; j++) { let left = 0, upLeft = 0;   // q[j, i] = d + q[j, i-1] + q[j-1, i] - q[j-1, i-1]
    for (let i = 0; i < nx; i++, k++) { const z = src[k] << 8 | src[n + k], d = z & 1 ? -((z + 1) >> 1) : z >> 1; const up = j ? q[k - nx] : 0; const v = (d + left + up - upLeft) & 0xFFFF; q[k] = v; left = v; upLeft = up; } }
  return q;
}
export async function parseTerrainFile(buf) {
  const raw = await gunzip(buf); const dv = new DataView(raw); if (dv.getUint32(0, false) !== 0x53465431) throw new Error('terrain file: bad magic');
  const n = dv.getUint32(4, true); const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 8, n))); const S = {};
  for (const s of head.sections) { const o = 8 + n + s.off;
    S[s.name] = { ...s, data: s.enc === 'h16' ? decodeH16(new Uint8Array(raw, o, s.len), s.shape[0], s.shape[1]) : new DT[s.enc](raw.slice(o, o + s.len)) }; }
  return { head, S };
}
// Ground albedo images around the airport (land.json, land_<k>.webp; tools/terrain/build_land.py: NAIP 2024, public domain): nested windows,
// finest first, sqrt(albedo) in 8 bits -> { n, windows, layers, data (RGBA, layer after layer) } for js/three/ground.js landTexture
export const LAND_RES = { ultra: 4096, high: 4096, medium: 2048, low: 2048, lite: 1024 };   // low, lite: only the airport and the outermost image (2.7 MB), no buildings
async function loadLand(base, tier) {
  try {
    const r = await fetch(base + 'land.json'); if (!r.ok) throw new Error('land.json: HTTP ' + r.status); const H = await r.json(); const n = Math.min(H.n, LAND_RES[tier] || 2048), L = tier === 'low' || tier === 'lite' ? H.layers.filter(l => l.name === 'airport' || l.name === 'all') : H.layers, data = new Uint8Array(n * n * 4 * L.length);
    let next = 0; const work = async () => {
      const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(n, n) : Object.assign(document.createElement('canvas'), { width: n, height: n }); const cx = cv.getContext('2d', { willReadFrequently: true });
      for (let k = next++; k < L.length; k = next++) {
        const q = await fetch(base + L[k].file); if (!q.ok) throw new Error(L[k].file + ': HTTP ' + q.status); const bmp = await createImageBitmap(await q.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(n < H.n ? { resizeWidth: n, resizeHeight: n, resizeQuality: 'high' } : {}) });
        cx.globalCompositeOperation = 'copy'; cx.drawImage(bmp, 0, 0); bmp.close(); for (let y = 0; y < n; y += 512) data.set(cx.getImageData(0, y, n, 512).data, (k * n + y) * n * 4);
      } };
    await Promise.all([work(), work()]); return { n, data, layers: L.length, windows: L.map(l => l.window) };
  } catch (e) { console.warn('terrain: no ground images, plain land-cover colours instead:', e.message || e); return null; }
}
// Kinds of airfield ground with their borders (surface.webp, lossless, one texel per metre; tools/markings/build_surface.py) -> { w, h, data } for js/three/ground.js surfaceTexture
async function loadSurface(base) {
  try {
    const q = await fetch(base + 'surface.webp'); if (!q.ok) throw new Error('surface.webp: HTTP ' + q.status); const bmp = await createImageBitmap(await q.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), w = bmp.width, h = bmp.height;
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }), cx = cv.getContext('2d', { willReadFrequently: true }); cx.globalCompositeOperation = 'copy'; cx.drawImage(bmp, 0, 0); bmp.close(); return { w, h, data: new Uint8Array(cx.getImageData(0, 0, w, h).data.buffer) };
  } catch (e) { console.warn('terrain: no map of the airfield surfaces, softer borders instead:', e.message || e); return null; }
}
// opts: { tier, base, ext, land: true = with the ground images, buildings and trees around the airport (three.js renderer), read(name) -> ArrayBuffer (tests in Node) }; returns null when the files cannot be read (Terrain then
// falls back to a flat coast, with a warning)
export async function loadTerrain(opts = {}) {
  const w = typeof window !== 'undefined' ? window : {}; const set = TIER_SET[opts.tier] || 'hi';
  const base = opts.base || w.SFO_TERRAIN_BASE || 'data/terrain/', ext = opts.ext || w.SFO_TERRAIN_EXT || '.bin';
  const read = opts.read || (async (name) => { const r = await fetch(base + name + ext); if (!r.ok) throw new Error(name + ': HTTP ' + r.status); return await r.arrayBuffer(); });
  const get = async (name, optional) => { try { return await parseTerrainFile(await read(name)); } catch (e) { if (!optional) throw e; console.warn('terrain:', e.message || e); return null; } };
  try {
    const [height, lod, cover, roads, land, city, traffic, surface] = await Promise.all([get('height_' + set), get('lod'), get('cover_' + set, true), get('roads', true), opts.land && typeof createImageBitmap !== 'undefined' ? loadLand(base, opts.tier || 'high') : null, opts.land && set === 'hi' ? get('city', true) : null, opts.land && set === 'hi' ? get('traffic', true) : null, opts.land && set === 'hi' && typeof createImageBitmap !== 'undefined' ? loadSurface(base) : null]);
    return { tier: opts.tier || 'high', height, lod, cover, roads, land, city, traffic, surface };   // (traffic: vehicles on the freeways, js/three/roadtraffic.js; surface: kinds of airfield ground, js/three/ground.js)
  } catch (e) { console.error('terrain data not loaded, flat coast instead:', e); return null; }
}
