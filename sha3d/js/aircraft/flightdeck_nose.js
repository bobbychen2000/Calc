// forked from sfo3d@096a917a js/aircraft/flightdeck_nose.js
// Nose surface of one type from its table (spec.skin): S(x, th) = (-x, yc(x) + r cos th, r sin th); x = metres aft of the nose,
// th = degrees from straight up (positive = starboard, symmetric). yc and r are tables joined by natural cubic splines: smooth to the second
// derivative, so no line in the reflections. Shared by flightdeck.js (skin, openings, glass) and flightdeck_inside.js (what stands behind them).
// Pure arithmetic, no WebGL.
function spline(X, Y) {                      // natural cubic spline: second derivatives
  const n = X.length, M = new Float64Array(n), u = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const s = (X[i] - X[i - 1]) / (X[i + 1] - X[i - 1]), p = s * M[i - 1] + 2; M[i] = (s - 1) / p;
    u[i] = (6 * ((Y[i + 1] - Y[i]) / (X[i + 1] - X[i]) - (Y[i] - Y[i - 1]) / (X[i] - X[i - 1])) / (X[i + 1] - X[i - 1]) - s * u[i - 1]) / p;
  }
  M[n - 1] = 0; for (let k = n - 2; k >= 0; k--) M[k] = M[k] * M[k + 1] + u[k]; M[0] = 0; return M;
}
function at(X, Y, M, x) {
  let a = 0, b = X.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (X[m] > x) b = m; else a = m; }
  const h = X[b] - X[a], A = (X[b] - x) / h, B = 1 - A; return A * Y[a] + B * Y[b] + ((A * A * A - A) * M[a] + (B * B * B - B) * M[b]) * h * h / 6;
}
export function makeNose(spec) {
  const K = spec.skin, X = K.x, nt = K.theta.length, TH = [], Mc = [], C = []; for (let j = -4; j < nt; j++) TH.push(j < 0 ? -K.theta[-j] : K.theta[j]);
  for (let j = 0; j < nt; j++) { C.push(X.map((_, i) => K.r[i][j])); Mc.push(spline(X, C[j])); } const My = spline(X, K.yc);
  const yc = (x) => at(X, K.yc, My, x); let lx = NaN, R = null, MR = null;
  const row = (x) => { if (x === lx) return; const q = C.map((c, j) => at(X, c, Mc[j], x)); R = TH.map((_, i) => i < 4 ? q[4 - i] : q[i - 4]); MR = spline(TH, R); lx = x; };
  const r = (x, th) => { row(x); return at(TH, R, MR, Math.min(180, Math.abs(th))); };
  const raw = (x, th) => { const a = th * Math.PI / 180, q = r(x, th); return [-x, yc(x) + q * Math.cos(a), q * Math.sin(a)]; };
  const normal = (x, th) => {                // outward, from central differences
    const a = raw(x + 2e-3, th), b = raw(x - 2e-3, th), c = raw(x, th + 0.1), d = raw(x, th - 0.1), u = [0, 1, 2].map(k => a[k] - b[k]), v = [0, 1, 2].map(k => c[k] - d[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; return n.map(q => q / l);
  };
  const point = (x, th, off = 0) => { const p = raw(x, th); if (!off) return p; const n = normal(x, th); return p.map((q, k) => q + off * n[k]); };   // off > 0 = outside
  const crown = (x) => yc(x) + r(x, 0);
  // half-breadth of the skin at (x metres aft, height y), inset = metres inside the skin (radial); null above the crown
  const halfWidth = (x, y, inset = 0) => { let lo = 0, hi = 180; const f = (t) => yc(x) + (r(x, t) - inset) * Math.cos(t * Math.PI / 180); if (f(0) < y || f(180) > y) return null; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) > y) lo = m; else hi = m; } return (r(x, lo) - inset) * Math.sin(lo * Math.PI / 180); };
  const chart = (p) => { const x = -p[0], y = p[1] - yc(x), th = Math.atan2(p[2], y) * 180 / Math.PI; return { x, th, depth: r(x, th) - Math.hypot(y, p[2]) }; };   // depth > 0 = inside the skin
  return { yc, r, point, normal, crown, halfWidth, chart, range: [X[0], X[X.length - 1]] };
}
