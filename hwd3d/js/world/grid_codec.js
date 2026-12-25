// Height grids as text (phase 4, W1; docs/phase4_design.md 9): whole numbers row by row, each as its difference to the plane through three earlier
// neighbours (left + up - up-left), then a Rice code whose step follows from the sizes of three earlier differences, most significant bit first, base64.
// No browser function for unpacking is needed, and the numbers come back exactly.
//   encodeGrid(Z, nx, nz) -> string            Z: whole numbers, |difference| < 32768
//   decodeGrid(text, nx, nz) -> Int32Array     decodeSteps(..) the same as a generator that rests after every `rows` rows (value: the array so far)
const ESC = 20;   // a quotient of 20 and more: 20 ones, then 16 bits
const kOf = (l, u, ur) => { const m = 0.18 * (2 * l + u + ur) + 0.55; return m < 2 ? 0 : 31 - Math.clz32(m); };

export function encodeGrid(Z, nx, nz) {
  const out = []; let acc = 0, n = 0;
  const bit = (b) => { acc = (acc << 1) | b; if (++n === 8) { out.push(acc); acc = 0; n = 0; } }, bits = (v, c) => { for (let i = c - 1; i >= 0; i--) bit((v >> i) & 1); };
  let up = new Int32Array(nx + 1), row = new Int32Array(nx + 1);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const q = j * nx + i, L = i ? Z[q - 1] : 0, U = j ? Z[q - nx] : 0, D = i && j ? Z[q - nx - 1] : 0, r = Z[q] - (i && j ? L + U - D : i ? L : U), u = r >= 0 ? 2 * r : -2 * r - 1;
      const k = kOf(i ? row[i - 1] : 0, up[i], up[i + 1]), t = u >> k;
      if (t >= ESC) { if (u > 65535) throw new Error('step too large at ' + i + ', ' + j); for (let b = 0; b < ESC; b++) bit(1); bits(u, 16); } else { for (let b = 0; b < t; b++) bit(1); bit(0); bits(u & ((1 << k) - 1), k); }
      row[i] = u;
    }
    const s = up; up = row; row = s; up[nx] = 0;
  }
  while (n) bit(0);
  let s = ''; for (let i = 0; i < out.length; i += 8190) s += String.fromCharCode(...out.slice(i, i + 8190)); return btoa(s);
}

export function* decodeSteps(text, nx, nz, rows = 32) {
  const s = atob(text), n = s.length, Z = new Int32Array(nx * nz); let p = 0, acc = 0, have = 0;   // acc: the next `have` bits, left-aligned in 32
  const fill = () => { while (have <= 24) { acc |= (p < n ? s.charCodeAt(p) : 0) << (24 - have); p++; have += 8; } }, take = (c) => { if (!c) return 0; fill(); const v = acc >>> (32 - c); acc <<= c; have -= c; return v; };
  let up = new Int32Array(nx + 1), row = new Int32Array(nx + 1);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = kOf(i ? row[i - 1] : 0, up[i], up[i + 1]); fill(); const t = Math.min(ESC, Math.clz32(~acc)); let u;
      if (t >= ESC) { acc <<= ESC; have -= ESC; u = take(16); } else { acc <<= t + 1; have -= t + 1; u = (t << k) | take(k); }
      row[i] = u; const q = j * nx + i, L = i ? Z[q - 1] : 0, U = j ? Z[q - nx] : 0, D = i && j ? Z[q - nx - 1] : 0;
      Z[q] = (i && j ? L + U - D : i ? L : U) + (u & 1 ? -((u + 1) >> 1) : u >> 1);
    }
    const x = up; up = row; row = x; up[nx] = 0; if (j % rows === rows - 1) yield Z;
  }
  return Z;
}
export function decodeGrid(text, nx, nz) { const g = decodeSteps(text, nx, nz, 1e9); let r; do r = g.next(); while (!r.done); return r.value; }
