// A small software rasteriser for looking at model geometry in node (flat shading, z buffer, 2 x 2 supersampling) and a PNG writer. For tests and previews only.
import zlib from 'node:zlib'; import fs from 'node:fs';
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function writePng(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1); }
  const ch = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const I = Buffer.alloc(13); I.writeUInt32BE(w, 0); I.writeUInt32BE(h, 4); I[8] = 8; I[9] = 2; fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', I), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]));
}
/** triangles (idx into pos) seen from `eye` towards `at`; color(t) -> [r, g, b] 0..1 or null (left out); fov deg, or ortho: metres of half height */
export function render({ pos, idx, eye, at, up = [0, 1, 0], fov = 30, ortho = 0, w = 1200, h = 700, color, bg = [0.55, 0.62, 0.7] }) {
  const W = w * 2, H = h * 2, Z = new Float32Array(W * H).fill(1e9), C = new Float32Array(W * H * 3); for (let i = 0; i < W * H; i++) { C[i * 3] = bg[0]; C[i * 3 + 1] = bg[1]; C[i * 3 + 2] = bg[2]; }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nm = (a) => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const f = nm(sub(at, eye)), r = nm(cr(f, up)), u = cr(r, f), k = ortho ? H / 2 / ortho : H / 2 / Math.tan(fov * Math.PI / 360), L = nm([f[0] * -0.5 + u[0] * 0.9 + r[0] * 0.4, f[1] * -0.5 + u[1] * 0.9 + r[1] * 0.4, f[2] * -0.5 + u[2] * 0.9 + r[2] * 0.4]);
  const P = (i) => { const d = [pos[i * 3] - eye[0], pos[i * 3 + 1] - eye[1], pos[i * 3 + 2] - eye[2]], z = dt(d, f), q = ortho ? k : k / z; return [W / 2 + dt(d, r) * q, H / 2 - dt(d, u) * q, z, d]; };
  for (let t = 0; t < idx.length; t += 3) {
    const c = color(t / 3); if (!c) continue; const a = P(idx[t]), b = P(idx[t + 1]), e = P(idx[t + 2]); if (a[2] < 0.05 || b[2] < 0.05 || e[2] < 0.05) continue;
    const n = nm(cr(sub(b[3], a[3]), sub(e[3], a[3]))), s = 0.35 + 0.65 * Math.abs(dt(n, L)); const D = (b[0] - a[0]) * (e[1] - a[1]) - (e[0] - a[0]) * (b[1] - a[1]); if (Math.abs(D) < 1e-9) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], e[0]) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], e[0]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], e[1]) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(a[1], b[1], e[1]) - 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, w1 = ((px - a[0]) * (e[1] - a[1]) - (e[0] - a[0]) * (py - a[1])) / D, w2 = ((b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1])) / D, w0 = 1 - w1 - w2; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = ortho ? w0 * a[2] + w1 * b[2] + w2 * e[2] : 1 / (w0 / a[2] + w1 / b[2] + w2 / e[2]), i = y * W + x; if (z >= Z[i]) continue; Z[i] = z; C[i * 3] = c[0] * s; C[i * 3 + 1] = c[1] * s; C[i * 3 + 2] = c[2] * s;
    }
  }
  const o = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { const i = (y * 2 * W + x * 2) * 3 + c; o[(y * w + x) * 3 + c] = Math.max(0, Math.min(255, 255 * Math.sqrt(Math.max(0, (C[i] + C[i + 3] + C[i + W * 3] + C[i + W * 3 + 3]) / 4)))); } return o;
}
