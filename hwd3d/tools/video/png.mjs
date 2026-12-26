// The pictures of a film as files (hwd3d Phase 3, docs/phase3_video.md section 26): is a PNG whole, does it show anything, is it the same picture as another one. Node only.
import fs from 'node:fs'; import zlib from 'node:zlib';

// a complete, undamaged PNG: the signature, every chunk's CRC, and IEND as the last chunk. A frame cut short by a crash or
// a full disk fails this; ffmpeg 6.1 would log a decode error, repeat the previous frame and still exit 0 with the full
// frame count (tried: a truncated PNG in the middle of a 90-frame range gave a 90-frame clip), so render re-draws such a
// frame and encode refuses it
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export function pngOk(file) {
  let b; try { b = fs.readFileSync(file); } catch (e) { return false; }
  if (b.length < 57 || !b.subarray(0, 8).equals(PNG_SIG)) return false;
  for (let o = 8; o + 12 <= b.length;) {
    const n = b.readUInt32BE(o); if (o + 12 + n > b.length) return false;
    if (zlib.crc32(b.subarray(o + 4, o + 8 + n)) !== b.readUInt32BE(o + 8 + n)) return false;
    const type = b.toString('latin1', o + 4, o + 8); o += 12 + n;
    if (type === 'IEND') return o === b.length;
  }
  return false;
}
/** the pixels of a screenshot (8 bits, RGB or RGBA, not interlaced: what Chromium writes) -> { w, h, n (bytes a pixel), d } */
export function decodePng(b) {
  let w = 0, h = 0, n = 0; const parts = [];
  for (let o = 8; o + 12 <= b.length;) { const len = b.readUInt32BE(o), type = b.toString('latin1', o + 4, o + 8), at = o + 8; o += 12 + len;
    if (type === 'IHDR') { w = b.readUInt32BE(at); h = b.readUInt32BE(at + 4); n = { 2: 3, 6: 4 }[b[at + 9]]; if (b[at + 8] !== 8 || !n || b[at + 12]) throw new Error('not an 8-bit RGB(A) picture without interlace'); }
    else if (type === 'IDAT') parts.push(b.subarray(at, at + len)); }
  const z = zlib.inflateSync(Buffer.concat(parts)), S = w * n, d = Buffer.allocUnsafe(S * h);
  for (let y = 0, p = 0; y < h; y++) { const f = z[p++], q = y * S, up = q - S;
    if (f === 0 || (f === 2 && !y)) z.copy(d, q, p, p + S);
    else for (let i = 0; i < S; i++) { const a = i >= n ? d[q + i - n] : 0, u = y ? d[up + i] : 0; let v = z[p + i];
      if (f === 1) v += a; else if (f === 2) v += u; else if (f === 3) v += (a + u) >> 1; else { const c = i >= n && y ? d[up + i - n] : 0, e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      d[q + i] = v; }
    p += S; }
  return { w, h, n, d };
}
/** nothing drawn where no caption stands (the middle of the picture): hardly any difference in brightness (the rule of SFO's film tool, sfo3d/tools/trailer/takeoff/film.mjs), or one single colour over more
 *  than half of it, which even a clear sky is not. -> a text that says what is wrong, or null */
export function emptyPicture({ w, h, n, d }) {
  const seen = new Map(); let lo = 255, hi = 0, all = 0, most = 0;
  for (let y = Math.round(h * 0.27); y < h * 0.8; y += 7) for (let x = Math.round(w * 0.04) + y % 11; x < w * 0.96; x += 11) { const i = (y * w + x) * n, k = d[i] << 16 | d[i + 1] << 8 | d[i + 2], c = (seen.get(k) || 0) + 1; seen.set(k, c); all++; if (c > most) most = c;
    const g = (d[i] + 2 * d[i + 1] + d[i + 2]) / 4; if (g < lo) lo = g; if (g > hi) hi = g; }
  return hi - lo < 3 ? `brightness ${lo.toFixed(0)} to ${hi.toFixed(0)} only` : most > all / 2 ? `one colour over ${Math.round(100 * most / all)} % of the middle` : null;
}
/** two pictures of the same moment: { same: every byte of the pixels, max: largest difference of a channel, mean, over: share of the pixels that differ by more than 2 } */
export function comparePictures(A, B) {
  if (A.w !== B.w || A.h !== B.h || A.n !== B.n) return { same: false, max: 255, mean: 255, over: 1 };
  if (A.d.equals(B.d)) return { same: true, max: 0, mean: 0, over: 0 };
  let max = 0, sum = 0, over = 0; for (let i = 0; i < A.d.length; i += A.n) { let m = 0; for (let c = 0; c < 3; c++) { const e = Math.abs(A.d[i + c] - B.d[i + c]); sum += e; if (e > m) m = e; } if (m > max) max = m; if (m > 2) over++; }
  const px = A.d.length / A.n; return { same: false, max, mean: +(sum / px / 3).toFixed(4), over: +(over / px).toFixed(6) };
}
