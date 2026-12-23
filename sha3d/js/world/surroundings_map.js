// SHA Live 3D surroundings: the colour of the ground, painted at the start on two canvases (new). They take the places of two pictures that the ground program
// already has (no new sampler): uS2 = inside the extent's rectangle (2-4 m a pixel instead of the 10 m Sentinel-2 hint, which stays the basis), uFarCol = 20 km
// round it (5-10 m a pixel; alpha = 1 - water). Encoding as before: 255 x srgb(min(1, 2 x reflectance)). Reflectances of the class medians come from the
// hint and data/sha_landcover_far.js; everything else is a rendering default [inf], and what is drawn beyond the extent is generic (js/world/surroundings_plan.js).
import { BF, TREE_SHARE, rngOf } from './surroundings_plan.js';
import { ROAD_W, WATER_W } from './ground.js';

const enc = (l) => { const c = Math.min(1, Math.max(0, 2 * l)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055); };
const css = (c, k = 1, a = 1) => `rgba(${enc(c[0] * k) | 0},${enc(c[1] * k) | 0},${enc(c[2] * k) | 0},${a})`;
export const mkCanvas = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
const C = { asphalt: [0.088, 0.087, 0.086], walk: [0.165, 0.158, 0.145], yard: [0.150, 0.145, 0.122], lawn: [0.060, 0.080, 0.036], slabs: [0.185, 0.178, 0.162], lot: [0.205, 0.199, 0.184], earth: [0.165, 0.135, 0.100], wood: [0.026, 0.038, 0.020], bank: [0.066, 0.076, 0.038], wall: [0.21, 0.205, 0.19], ballast: [0.115, 0.105, 0.092], water: [0.045, 0.055, 0.045] };
const CROPS = [[0.150, 0.125, 0.075], [0.175, 0.150, 0.095], [0.120, 0.100, 0.070], [0.055, 0.082, 0.032], [0.070, 0.092, 0.040], [0.100, 0.105, 0.052], [0.135, 0.108, 0.078]];

/** a tile of soft and of fine blotches, grey round 128, for 'overlay' */
export function grain(N, seed, cells, amp) {
  const R = rngOf(seed), g = cells.map(c => Float32Array.from({ length: c * c }, () => R() - 0.5)), cv = mkCanvas(N, N), cx = cv.getContext('2d'), im = cx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let k = 0; k < cells.length; k++) { const c = cells[k], X = x * c / N, Y = y * c / N, i = X | 0, j = Y | 0, u = X - i, v = Y - j, i1 = (i + 1) % c, j1 = (j + 1) % c, G = g[k]; s += amp[k] * ((G[j * c + i] * (1 - u) + G[j * c + i1] * u) * (1 - v) + (G[j1 * c + i] * (1 - u) + G[j1 * c + i1] * u) * v); } const o = (y * N + x) * 4, q = Math.max(0, Math.min(255, 128 + 255 * s)); im.data[o] = q; im.data[o + 1] = q; im.data[o + 2] = q; im.data[o + 3] = 255; }
  cx.putImageData(im, 0, 0); return cv;
}

/** a canvas over rect (x0, z0, w, h) at res m a pixel, drawn in world metres */
export function sheet(rect, res) {
  const W = Math.round(rect[2] / res), H = Math.round(rect[3] / res), cv = mkCanvas(W, H), cx = cv.getContext('2d'); cx.lineJoin = cx.lineCap = 'round'; const base = () => cx.setTransform(1 / res, 0, 0, 1 / res, -rect[0] / res, -rect[1] / res); base();
  const line = (p) => { cx.beginPath(); cx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) cx.lineTo(p[i][0], p[i][1]); };
  return { cv, cx, W, H, rect, res, base,
    fill(rings, s) { cx.fillStyle = s; cx.beginPath(); for (const r of rings) { if (!r || r.length < 3) continue; cx.moveTo(r[0][0], r[0][1]); for (let i = 1; i < r.length; i++) cx.lineTo(r[i][0], r[i][1]); cx.closePath(); } cx.fill('evenodd'); },
    line(p, w, s) { if (p.length < 2) return; cx.strokeStyle = s; cx.lineWidth = Math.max(w, res * 0.7); line(p); cx.stroke(); },
    turned(x, z, c, s, f) { cx.save(); cx.transform(c, s, -s, c, x, z); f(cx); cx.restore(); },
    grain(tile, m, op, a) { cx.save(); cx.globalCompositeOperation = op; cx.globalAlpha = a; const p = cx.createPattern(tile, 'repeat'); cx.scale(m / tile.width, m / tile.width); cx.fillStyle = p; const k = tile.width / m; cx.fillRect(rect[0] * k, rect[1] * k, rect[2] * k, rect[3] * k); cx.restore(); } };
}

/** a tile of tree crowns seen from above (dark, clear between them): what the ground shows where the trees themselves are too far away to be drawn */
function crowns(N, m) { const cv = mkCanvas(N, N), c = cv.getContext('2d'), R = rngOf(41); for (let i = 0; i < 1500; i++) { const x = R() * N, y = R() * N, r = (2.6 + 3.2 * R()) * N / m; c.fillStyle = css(C.wood, 0.75 + 0.9 * R(), 0.9); for (const p of [-N, 0, N]) for (const q of [-N, 0, N]) if (x + p > -9 && x + p < N + 9 && y + q > -9 && y + q < N + 9) { c.beginPath(); c.arc(x + p, y + q, r, 0, 6.3); c.fill(); } } return cv; }
const hit = (bb, r) => bb[0] < r[0] + r[2] && bb[2] > r[0] && bb[1] < r[1] + r[3] && bb[3] > r[1];
/** the ground of the generic blocks, streets and canals */
export function* paintFar(S, F) {
  const { cx } = S; let n = 0; const b = F.b, tc = cx.createPattern(crowns(256, 420), 'repeat'); tc.setTransform({ a: 420 / 256, b: 0, c: 0, d: 420 / 256, e: 0, f: 0 });
  for (const u of F.blocks) {
    if (!hit(u.bb, S.rect)) continue; if (!(++n % 120)) yield; const R = rngOf(u.seed ^ 77), v = 0.88 + 0.24 * R(), P = u.P, k = u.kind, town = !(k === 'wood' || k === 'field' || k === 'park');
    S.fill([P], css(k === 'wood' ? C.wood : k === 'park' ? C.lawn : k === 'field' ? C.lawn : k === 'halls' ? C.lot : k === 'office' || k === 'school' ? C.slabs : k === 'site' ? C.earth : C.yard, v)); if (k === 'wood' || k === 'water') continue;
    cx.save(); cx.beginPath(); P.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]))); cx.clip(); S.turned(u.cx, u.cz, u.ex, u.ez, (c) => {
      const w = u.w0 + 30, d = u.d0 / 2 + 30, box = (x, z, a, e, s) => { c.fillStyle = s; c.fillRect(x, z, a, e); };
      if (k === 'field') { let z = -d; const turn = R() < 0.4; if (turn) c.rotate(Math.PI / 2); while (z < w) { const h = 14 + 34 * R(); let x = -w - 20; while (x < w + 20) { const l = 60 + 150 * R(); box(x, z, l - 1.5, h - 1.5, css(CROPS[Math.floor(R() * R() * 7)], 0.8 + 0.4 * R())); if (R() < 0.07) for (let q = 2; q < h - 6; q += 7) box(x + 4, z + q, l - 10, 5, css([0.30, 0.31, 0.30], 0.8 + 0.3 * R())); x += l; } z += h; } }
      else if (k === 'park') { c.strokeStyle = css(C.walk); c.lineWidth = 3; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-w, (R() - 0.5) * 2 * d); c.bezierCurveTo(-w / 3, (R() - 0.5) * 2 * d, w / 3, (R() - 0.5) * 2 * d, w, (R() - 0.5) * 2 * d); c.stroke(); } if (R() < 0.6) { c.fillStyle = css(C.water); c.beginPath(); c.ellipse((R() - 0.5) * w * 0.7, (R() - 0.5) * d * 0.6, 26 + 26 * R(), 14 + 18 * R(), R() * 3, 0, 6.3); c.fill(); } }
      else {
        for (let i = 0; i < 26; i++) { const g = R(); box((R() - 0.5) * 2 * w, (R() - 0.5) * 2 * d, 14 + 50 * R(), 8 + 26 * R(), css(g < 0.45 ? C.lawn : g < 0.8 ? C.slabs : C.lot, 0.8 + 0.4 * R(), k === 'halls' ? 0.35 : 0.6)); }
        const lane = css(k === 'halls' ? C.asphalt : C.slabs, 0.95); for (let i = 0; i < 3; i++) box(-w, -d + (i + 0.5 + 0.3 * (R() - 0.5)) * 2 * d / 3, 2 * w, k === 'halls' ? 8 : 5, lane); for (let i = 0; i < 3; i++) box(-w + (i + 0.5 + 0.4 * (R() - 0.5)) * 2 * w / 3, -d, k === 'halls' ? 8 : 5, 2 * d, lane);
      }
    });
    if (u.track) S.turned(u.track[0][0], u.track[0][1], Math.cos(u.track[1]), Math.sin(u.track[1]), (c) => { c.lineWidth = 9; c.strokeStyle = css([0.21, 0.075, 0.055]); c.fillStyle = css([0.055, 0.095, 0.038]); c.beginPath(); c.roundRect(-82, -44, 164, 88, 44); c.fill(); c.stroke(); });
    cx.restore(); if (town) footprints(S, b, u.b0, u.b1);
    if (k !== 'field') { const g = Math.min(0.92, 0.10 + 2.6 * (TREE_SHARE[k] ?? 0.1) * (0.6 + 1.2 * u.f[0])); cx.save(); cx.globalAlpha = g; cx.fillStyle = tc; cx.beginPath(); P.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]))); cx.fill(); cx.restore(); }
  }
  yield; for (const g of [2, 1, 0]) for (const r of F.roads) if (Math.min(r.cls, 2) === g) { if (!(++n % 1500)) yield; if (r.cls === 3) S.line(r.pts, r.w, css([0.17, 0.165, 0.15])); else { S.line(r.pts, r.w + 3, css(C.walk)); S.line(r.pts, r.w - (r.cls ? 5 : 0), css(C.asphalt)); } }
  yield; for (const w of F.canals) { S.line(w.pts, w.w + 15, css(C.bank)); S.line(w.pts, w.w + 1.2, css(C.wall)); S.line(w.pts, w.w, css(C.water)); if (S.water) S.water(w.pts, w.w); }
}
/** the damp, dark foot of every building and the paving round it */
function footprints(S, b, i0, i1) { const { cx } = S; for (let i = i0; i < i1; i++) { const o = i * BF, w = b[o + 4], d = b[o + 5]; if (b[o] < S.rect[0] - 60 || b[o] > S.rect[0] + S.rect[2] + 60 || b[o + 1] < S.rect[1] - 60 || b[o + 1] > S.rect[1] + S.rect[3] + 60) continue; S.turned(b[o], b[o + 1], b[o + 2], b[o + 3], () => { const k = b[o + 8] % 8, t = b[o + 10]; cx.fillStyle = css(C.slabs, 0.85 + 0.3 * t, 0.7); cx.fillRect(-w / 2 - 3, -d / 2 - 3.5, w + 6, d + 6);
    if (k === 0 || k === 4) { cx.fillStyle = css(C.lawn, 0.8 + 0.5 * t, 0.85); cx.fillRect(-w / 2, d / 2 + 2.4, w, 5.5 + 3 * t); cx.fillStyle = css(C.asphalt, 1.35, 0.9); cx.fillRect(-w / 2 - 7, -d / 2 - 7.2, w + 14, 4.6); if (t > 0.5) cx.fillRect(w / 2 + 3, -d / 2 - 7, 4.4, d + 20); } else if (k === 2 || k === 3) { cx.fillStyle = css(C.lawn, 0.8 + 0.5 * t, 0.8); if (t < 0.6) cx.fillRect(-w / 2, d / 2 + 2, w * (0.5 + t), 4 + 9 * t); if (t > 0.3) cx.fillRect(-w / 2 - 4 - 7 * t, -d / 2, 2 + 7 * t, d); cx.fillStyle = css(C.lot, 0.8 + 0.3 * t, 0.7); if (t > 0.45) cx.fillRect(w / 2 + 2, -d / 2 - 3, 15, d + 12); } else if (k === 1) { cx.fillStyle = css(C.lot, 0.9 + 0.3 * t, 0.8); cx.fillRect(-w / 2 - 9, d / 2 + 1, w + 18, 12); } cx.fillStyle = css(C.yard, 0.45, 0.8); cx.fillRect(-w / 2 - 0.8, -d / 2 - 0.8, w + 1.6, d + 1.6); }); } }

/** the 20 km round the airport. base: canvas of the 50 m class colours of data/sha_landcover_far.js over the same rectangle */
export function* farSheet(F, rect, res, base, attr) {
  const S = sheet(rect, res), cuts = []; S.water = (p, w) => cuts.push([p, w]); S.cx.imageSmoothingEnabled = true; S.cx.imageSmoothingQuality = 'high'; S.cx.drawImage(base, rect[0], rect[1], rect[2], rect[3]); yield* paintFar(S, F);
  // rivers and lakes of the land-cover data: its water share, smoothed and cut at 0.42, with a bank
  const a = attr, w = mkCanvas(a.w * 4, a.h * 4), wc = w.getContext('2d'), m = mkCanvas(a.w, a.h), mc = m.getContext('2d'), im = mc.createImageData(a.w, a.h); for (let i = 0; i < a.w * a.h; i++) im.data[i * 4 + 3] = a.data[i * 4]; mc.putImageData(im, 0, 0); wc.imageSmoothingQuality = 'high'; wc.drawImage(m, 0, 0, w.width, w.height); yield;
  const q = wc.getImageData(0, 0, w.width, w.height), bk = wc.createImageData(w.width, w.height); let any = 0; for (let i = 0; i < q.data.length; i += 4) { const v = q.data[i + 3]; bk.data[i] = enc(C.bank[0]); bk.data[i + 1] = enc(C.bank[1]); bk.data[i + 2] = enc(C.bank[2]); bk.data[i + 3] = Math.max(0, Math.min(255, (v - 50) * 5)); const e = Math.max(0, Math.min(255, (v - 92) * 9)); q.data[i] = enc(C.water[0]); q.data[i + 1] = enc(C.water[1]); q.data[i + 2] = enc(C.water[2]); q.data[i + 3] = e; any += e > 128 ? 1 : 0; }
  wc.putImageData(bk, 0, 0); S.cx.drawImage(w, rect[0], rect[1], rect[2], rect[3]); wc.putImageData(q, 0, 0); S.cx.drawImage(w, rect[0], rect[1], rect[2], rect[3]); yield;
  S.grain(grain(256, 5, [16, 64, 128], [0.10, 0.10, 0.12]), 1500, 'overlay', 0.8); yield; S.grain(grain(256, 6, [32, 128], [0.10, 0.22]), 700, 'overlay', 0.6); yield;
  S.cx.globalCompositeOperation = 'destination-out'; S.cx.globalAlpha = 0.97; S.cx.drawImage(w, rect[0], rect[1], rect[2], rect[3]); for (const [p, ww] of cuts) S.line(p, ww, '#000'); S.cx.globalCompositeOperation = 'source-over'; S.cx.globalAlpha = 1;
  return S;
}

/**
 * The extent's rectangle. s2: {w, h, data (RGBA), rect, res}, airport, pavedAt(x, z), near: decoded data/sha_surroundings.json, F: the far city (its corner of the
 * rectangle), D: the file itself (service road).
 */
export function* nearSheet(s2, airport, pavedAt, near, F, D, res) {
  const S = sheet(s2.rect, res), { cx } = S, W = s2.w, H = s2.h, r0 = s2.res, K = airport.context, ext = airport.extent.ring; yield* paintFar(S, F);
  // ---- the hint, 10 m: colours of the ground alone. Roofs and their shadows are taken back to the ground between them (the houses stand there as solids);
  // on the aerodrome only pixels that are all grass keep their colour, the others take it from their neighbours
  const LIN = new Float32Array(256).map((_, v) => { const c = v / 255; return (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)) / 2; }), n = W * H, L = [0, 1, 2].map(k => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = LIN[s2.data[i * 4 + k]]; return a; });
  const mk = mkCanvas(W, H), mc = mk.getContext('2d', { willReadFrequently: true }); mc.setTransform(1 / r0, 0, 0, 1 / r0, -s2.rect[0] / r0, -s2.rect[1] / r0); const poly = (rings, col) => { mc.fillStyle = col; mc.beginPath(); for (const r of rings) { r.forEach((p, i) => (i ? mc.lineTo(p[0], p[1]) : mc.moveTo(p[0], p[1]))); mc.closePath(); } mc.fill(); };
  mc.globalCompositeOperation = 'lighter'; poly(airport.aerodrome.rings, '#f00'); mc.strokeStyle = '#00f'; for (const w of K.water_areas || []) poly([w.ring], '#00f'); const M = mc.getImageData(0, 0, W, H).data; yield;
  const wt = new Float32Array(n), G = L.map(a => new Float32Array(n)); let cnt = 0;
  for (let j = 0; j < H; j++) { if (!(j & 63)) yield; for (let i = 0; i < W; i++) { const k = j * W + i, x = s2.rect[0] + (i + 0.5) * r0, z = s2.rect[1] + (j + 0.5) * r0, r = L[0][k], g = L[1][k], b = L[2][k], l = (r + g + b) / 3;
    if (M[k * 4] > 127) { const pure = l < 0.135 && l > 0.035 && M[k * 4 + 2] < 20 && !(pavedAt(x, z) + pavedAt(x + 11, z) + pavedAt(x - 11, z) + pavedAt(x, z + 11) + pavedAt(x, z - 11) > 0); if (pure) { wt[k] = 1; G[0][k] = r; G[1][k] = g; G[2][k] = b; cnt++; } }
    else { const gi = (g - 0.5 * (r + b)) / (l + 0.01), veg = Math.min(1, Math.max(0, (gi - 0.05) / 0.12)), q = Math.min(0.215, Math.max(0.125, 0.55 * l + 0.090)), t = [1.03 * q, 1.0 * q, 0.90 * q]; for (let c = 0; c < 3; c++) L[c][k] = L[c][k] * veg + (0.75 * t[c] + 0.25 * Math.min(L[c][k], 0.17)) * (1 - veg); } } }
  yield; { // fill the holes: averages over ever larger squares (pull), then back (push)
    const lv = [[W, H, wt, G]]; while (Math.min(lv[lv.length - 1][0], lv[lv.length - 1][1]) > 5) { yield; const [w, h, q, a] = lv[lv.length - 1], w2 = w >> 1, h2 = h >> 1, q2 = new Float32Array(w2 * h2), a2 = a.map(() => new Float32Array(w2 * h2)); for (let j = 0; j < h2; j++) for (let i = 0; i < w2; i++) { let s = 0; const v = [0, 0, 0]; for (const [p, r] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = (2 * j + r) * w + 2 * i + p; s += q[k]; for (let c = 0; c < 3; c++) v[c] += a[c][k] * q[k]; } const k = j * w2 + i; q2[k] = Math.min(1, s); if (s > 0) for (let c = 0; c < 3; c++) a2[c][k] = v[c] / s; } lv.push([w2, h2, q2, a2]); }
    for (let t = lv.length - 2; t >= 0; t--) { const [w, h, q, a] = lv[t], [w2, h2, , a2] = lv[t + 1]; for (let j = 0; j < h; j++) { if ((j & 127) === 127) yield; for (let i = 0; i < w; i++) { const k = j * w + i; if (q[k] >= 1) continue; const X = Math.min(w2 - 1.001, Math.max(0, i / 2 - 0.25)), Y = Math.min(h2 - 1.001, Math.max(0, j / 2 - 0.25)), i0 = X | 0, j0 = Y | 0, u = X - i0, v = Y - j0; for (let c = 0; c < 3; c++) { const A = a2[c], o = j0 * w2 + i0, e = (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + w2] * (1 - u) + A[o + w2 + 1] * u) * v; a[c][k] = a[c][k] * q[k] + e * (1 - q[k]); } } } } }
  yield; const im = mc.createImageData(W, H), bl = []; for (const a of G) { yield; const o = new Float32Array(a), t = new Float32Array(n), r = 3; for (let p = 0; p < 2; p++) { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let q = -r; q <= r; q++) s += o[j * W + Math.min(W - 1, Math.max(0, i + q))]; t[j * W + i] = s / 7; } yield; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let q = -r; q <= r; q++) s += t[Math.min(H - 1, Math.max(0, j + q)) * W + i]; o[j * W + i] = s / 7; } yield; } bl.push(o); }
  for (let k = 0; k < n; k++) { if ((k & 65535) === 65535) yield; const a = M[k * 4] > 127; for (let c = 0; c < 3; c++) im.data[k * 4 + c] = enc(a ? 0.42 * G[c][k] + 0.58 * bl[c][k] : L[c][k]); im.data[k * 4 + 3] = 255; } mc.setTransform(1, 0, 0, 1, 0, 0); mc.globalCompositeOperation = 'source-over'; mc.putImageData(im, 0, 0); yield;
  // a soft edge along the extent: the hint fades into the generic ground beyond it
  const T = sheet(s2.rect, 10); T.cx.filter = 'none'; for (const [w, a] of [[0, 1], [40, 0.3], [90, 0.3], [150, 0.3]]) { if (w) { T.cx.globalCompositeOperation = 'destination-out'; T.line([...ext, ext[0]], w, `rgba(0,0,0,${a})`); } else T.fill([ext], '#000'); } T.cx.globalCompositeOperation = 'source-in'; T.cx.drawImage(mk, s2.rect[0], s2.rect[1], s2.rect[2], s2.rect[3]);
  cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.drawImage(T.cv, s2.rect[0], s2.rect[1], s2.rect[2], s2.rect[3]); yield;
  // ---- on top of it: grain, estates, banks, streets
  // (the aerodrome's turf keeps the picture's own patches and gets only a little)
  const g1 = grain(256, 8, [16, 64, 128], [0.10, 0.12, 0.16]), g2 = grain(256, 9, [64, 128, 256], [0.10, 0.12, 0.12]); for (const [out, a, b] of [[true, 0.75, 0.7], [false, 0.16, 0.30]]) { cx.save(); cx.beginPath(); if (out) cx.rect(...s2.rect); for (const r of airport.aerodrome.rings) { r.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]))); cx.closePath(); } cx.clip('evenodd'); S.grain(g1, 640, 'overlay', a); S.grain(g2, 330, 'overlay', b); cx.restore(); } yield; for (let i = 0; i < near.n; i += 400) { footprints(S, near.b, i, Math.min(near.n, i + 400)); yield; }
  const isOpen = (o) => !(o.tunnel && o.tunnel !== 'no') && !(o.layer != null && +o.layer < 0);
  for (const pass of [0, 1, 2]) { for (const w of K.water_areas || []) { if (pass < 2) S.line([...w.ring, w.ring[0]], pass ? 2.2 : 13, css(pass ? C.wall : C.bank, 1, pass ? 0.75 : 0.85)); else S.fill([w.ring, ...(w.holes || [])], css(C.water)); } for (const w of K.water_lines || []) { if (!isOpen({ tunnel: w.tunnel }) || /ditch|drain/.test(w.waterway)) continue; const q = WATER_W[w.waterway] || 4; for (const l of w.lines) S.line(l, q + [13, 2.2, 0][pass], css([C.bank, C.wall, C.water][pass], 1, [0.85, 0.75, 1][pass])); } } yield;
  for (const r of K.rail || []) if (r.railway === 'rail' && isOpen(r)) for (const l of r.lines) S.line(l, 6.5, css(C.ballast)); for (const r of K.rail || []) if (r.railway === 'rail' && isOpen(r)) for (const l of r.lines) S.line(l, 1.6, css([0.075, 0.066, 0.058]));
  const width = (r) => { const q = parseInt(r.lanes, 10); return q > 0 ? Math.max(6, q * 3.5 + (/^(motorway|trunk)$/.test(r.class) ? 3 : 1)) : ROAD_W[r.class] || 8; }; for (const p of [0, 1]) { yield; for (const r of K.roads || []) if (isOpen(r)) for (const l of r.lines) S.line(l, width(r) + (p ? 0 : 5), css(p ? C.asphalt : C.walk)); }
  for (const l of D.service_road || []) { S.line(l, 8.5, css([0.10, 0.095, 0.070], 1, 0.6)); S.line(l, 5.6, css([0.155, 0.150, 0.138])); }
  return S;
}
