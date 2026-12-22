"""Painted yellow lines on the USDA NAIP 2024 picture (public domain, flown 20 May 2024): line filter, line following, curves.

Used by build_markings.py (fits every line of the airfield to the paint) and measure_lines.py (compares lines with the paint).

  Paint()                    yellowness Y = min(R, G) - B of the 0.5 m world raster (tools/imagery/naip_world.py) over the airfield and the answer
                             of an oriented line filter (24 directions, 1.5 m along, 0.45 m across, minus the brighter of the two sides 2 m away):
                             ridge strength R and direction. The filter takes two minutes: cached in refs/cache/markings/.
  P.follow(c, half)          a line near curve c (n x 2, about 1 m steps): the best continuous path through the filter answers within +-half metres
                             (dynamic programming over the straightened picture), refined to the centre of the painted stripe
  P.offsets(c)               the paint next to a given line: per point (offset in m, + = right of travel, contrast), nan where there is none
  fit(c, q, w, Lc)           smooth curve through the measured points: least squares with a penalty on the change of curvature (third differences).
                             Straights stay straight, arcs keep their radius, and detail shorter than about Lc metres is averaged out. The curve is
                             tangent-continuous everywhere by construction
World frame: x east, z south, metres (js/geo.js).
"""
import json, math, os
import numpy as np, cv2
from scipy.linalg import solveh_banded
from scipy.ndimage import map_coordinates

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
NAIP = os.path.join(ROOT, 'refs', 'cache', 'naip'); CACHE = os.path.join(ROOT, 'refs', 'cache', 'markings')
META = json.load(open(os.path.join(NAIP, 'naip_2024_world_0.5m.json'))); RES = META['res']
X0, Z0, X1, Z1 = -2600.0, -2350.0, 2050.0, 1900.0       # the airfield
cv2.setNumThreads(2)


def picture():
    """NAIP over the airfield (H x W x 3, BGR, uint8)"""
    npy = os.path.join(NAIP, 'naip_2024_world_0.5m_bgr.npy')
    if not os.path.exists(npy): np.save(npy, cv2.imread(npy.replace('_bgr.npy', '.png'), cv2.IMREAD_COLOR))
    im = np.load(npy, mmap_mode='r'); c0, r0 = int((X0 - META['x0']) / RES), int((Z0 - META['z0']) / RES)
    return np.array(im[r0:r0 + int((Z1 - Z0) / RES), c0:c0 + int((X1 - X0) / RES)])


NDIR = 24


def line_filter(Y):
    yy, xx = np.mgrid[-9:10, -9:10].astype(np.float32); best = np.full(Y.shape, -1e9, np.float32); arg = np.zeros(Y.shape, np.uint8)
    for k in range(NDIR):
        a = math.pi * k / NDIR; al = xx * math.cos(a) + yy * math.sin(a); ac = -xx * math.sin(a) + yy * math.cos(a); g = np.exp(-0.5 * (al / 3.0) ** 2)
        K = [g * np.exp(-0.5 * ((ac - o) / s) ** 2) for o, s in ((0, 0.9), (4, 1.1), (-4, 1.1))]; C, A, B = (cv2.filter2D(Y, -1, q / q.sum()) for q in K)
        R = C - np.maximum(A, B); m = R > best; best[m] = R[m]; arg[m] = k
    return best, arg


class Paint:
    def __init__(self, ridge=True):
        self.im = picture(); b = self.im.astype(np.float32); self.Y = np.minimum(b[..., 2], b[..., 1]) - b[..., 0]; self.V = b.max(-1)
        if ridge:
            f = os.path.join(CACHE, 'ridge.npz')
            if not os.path.exists(f): os.makedirs(CACHE, exist_ok=True); r, a = line_filter(self.Y); np.savez(f, r=r.astype(np.float16), a=a)
            d = np.load(f); self.R = d['r'].astype(np.float32); self.A = d['a']

    def rc(self, X, Z): return (np.asarray(Z) - Z0) / RES - 0.5, (np.asarray(X) - X0) / RES - 0.5

    def at(self, F, X, Z, order=1):
        r, c = self.rc(X, Z); return map_coordinates(F, [np.ravel(r), np.ravel(c)], order=order, mode='nearest').reshape(np.shape(X))

    def straight(self, c, o, F=None, along=1.5):
        """the picture along curve c, straightened: [point, offset], averaged along the curve (Gaussian, `along` metres)"""
        t = tangents(c); n = np.stack([-t[:, 1], t[:, 0]], 1); X = c[:, 0:1] + n[:, 0:1] * o[None]; Z = c[:, 1:2] + n[:, 1:2] * o[None]
        I = self.at(self.Y if F is None else F, X, Z)
        if along: st = max(0.2, _len(c) / max(1, len(c) - 1)); I = cv2.GaussianBlur(I.astype(np.float32), (1, 0) if False else (1, 2 * int(math.ceil(3 * along / st)) + 1), sigmaX=0.01, sigmaY=along / st, borderType=cv2.BORDER_REPLICATE)
        return I, t, n

    def peaks(self, c, o0, win=0.7, along=1.5):
        """centre of the painted stripe near offset o0 (per point): (offset, contrast). Centroid of the yellowness above the straight line
        between its two sides (+-win .. +-win + 0.5 m): a stripe on the border of dark and light pavement is not pulled to one side"""
        st = 0.1; o = np.arange(-win - 0.5, win + 0.501, st); t = tangents(c); n = np.stack([-t[:, 1], t[:, 0]], 1); q = c + n * np.asarray(o0)[:, None]
        X = q[:, 0:1] + n[:, 0:1] * o[None]; Z = q[:, 1:2] + n[:, 1:2] * o[None]; I = self.at(self.Y, X, Z).astype(np.float32)
        s = max(0.2, _len(c) / max(1, len(c) - 1)); I = cv2.GaussianBlur(I, (1, 2 * int(math.ceil(3 * along / s)) + 1), sigmaX=0.01, sigmaY=along / s, borderType=cv2.BORDER_REPLICATE)
        k = int(round(0.5 / st)); lo, hi = I[:, :k].mean(1), I[:, -k:].mean(1); bg = lo[:, None] + (hi - lo)[:, None] * (o - o[0])[None] / (o[-1] - o[0])
        E = np.clip(I - bg, 0, None); pk = E.max(1); E = np.clip(E - 0.35 * pk[:, None], 0, None); s_ = E.sum(1)
        return np.asarray(o0) + np.where(s_ > 1e-3, (E * o).sum(1) / np.maximum(s_, 1e-3), 0), pk

    def follow(self, c, half=4.0, turn=0.35, centre=0.004, cap=22.0, align=True):
        """-> offsets of the best continuous painted path within +-half of c, its contrast"""
        st = 0.1; o = np.arange(-half, half + 1e-6, st); R, t, n = self.straight(c, o, self.R, along=0)
        if align:   # only lines that run along the path count
            th = np.arctan2(t[:, 1], t[:, 0]); X = c[:, 0:1] + n[:, 0:1] * o[None]; Z = c[:, 1:2] + n[:, 1:2] * o[None]; r, q = self.rc(X, Z)
            a = self.A[np.clip(np.rint(r).astype(int), 0, self.A.shape[0] - 1), np.clip(np.rint(q).astype(int), 0, self.A.shape[1] - 1)] * (math.pi / NDIR)
            d = np.abs((a - th[:, None] + math.pi / 2) % math.pi - math.pi / 2); R = R * np.clip(1.6 - d / math.radians(22), 0, 1)
        S = np.clip(R, 0, cap) / cap - centre * (o[None] / 1.0) ** 2; m = len(o); K = 6; cost = np.array([turn * (k * st) ** 2 * 10 for k in range(-K, K + 1)])
        D = S[0].copy(); back = np.zeros((len(c), m), np.int8)
        for i in range(1, len(c)):
            C = np.full((2 * K + 1, m), -1e9)
            for j, k in enumerate(range(-K, K + 1)): a, b = max(0, -k), min(m, m - k); C[j, a:b] = D[a + k:b + k] - cost[j]
            j = C.argmax(0); D = C[j, np.arange(m)] + S[i]; back[i] = j - K
        p = np.zeros(len(c), int); p[-1] = int(D.argmax())
        for i in range(len(c) - 1, 0, -1): p[i - 1] = p[i] + back[i, p[i]]
        off, pk = self.peaks(c, o[p]); bad = np.abs(off - o[p]) > 0.6; off = np.where(bad, o[p], off); return off, np.where(bad, 0, pk)

    def offsets(self, c, half=3.0, minc=8.0, along=1.5):
        """paint nearest to a given line, per point: (offset or nan, contrast). A stripe counts when it is a local maximum of the yellowness
        across the line, at least minc above both its sides and at least 45 % of the strongest one in reach"""
        st = 0.1; o = np.arange(-half - 1.2, half + 1.201, st); I, t, n = self.straight(c, o, along=along); w = 12       # sides 1.2 m away
        E = I[:, w:-w] - np.maximum(I[:, :-2 * w], I[:, 2 * w:]); oo = o[w:-w]; loc = (E >= np.roll(E, 1, 1)) & (E >= np.roll(E, -1, 1)); loc[:, 0] = loc[:, -1] = False
        top = E.max(1, keepdims=True); ok = loc & (E >= minc) & (E >= 0.45 * top); d = np.where(ok, np.abs(oo)[None], 1e9); k = d.argmin(1); has = d[np.arange(len(c)), k] < 1e8
        off, pk = self.peaks(c, oo[k], win=0.7, along=along); return np.where(has, off, np.nan), np.where(has, pk, 0.0)


def _len(c): return float(np.hypot(*np.diff(c, axis=0).T).sum()) if len(c) > 1 else 0.0
def arc(c): return np.r_[0.0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]


def tangents(c):
    d = np.empty_like(c, float); d[1:-1] = c[2:] - c[:-2]; d[0] = c[1] - c[0]; d[-1] = c[-1] - c[-2]; l = np.hypot(d[:, 0], d[:, 1]); l[l == 0] = 1; return d / l[:, None]


def resample(c, step=1.0, closed=False):
    c = np.asarray(c, float)
    if closed: c = np.vstack([c, c[:1]])
    keep = np.r_[True, np.hypot(*np.diff(c, axis=0).T) > 1e-6]; c = c[keep]; s = arc(c); n = max(2, int(round(s[-1] / step)) + 1); u = np.linspace(0, s[-1], n)
    out = np.stack([np.interp(u, s, c[:, 0]), np.interp(u, s, c[:, 1])], 1); return out[:-1] if closed else out


def fit(c, q, w, Lc=16.0, tang=1e-3, ends=(0.0, 0.0), closed=False):
    """smooth curve near the points q (one per point of c, on the normal of c), weights w >= 0; Lc: shortest wave kept, metres; ends: extra
    weight that holds the first / last point where q has it (in both directions)"""
    n = len(c); st = _len(c) / max(1, n - 1); lam = (Lc / (2 * math.pi)) ** 6 / st ** 5
    if closed:   # wrapped: solve on a line that goes round 1.3 times and take the middle
        k = min(n, int(60 / st) + 1); i = np.r_[np.arange(n - k, n), np.arange(n), np.arange(k)]; r = fit(c[i], q[i], w[i], Lc, tang); return r[k:k + n]
    if n < 5: return q.copy()
    t = tangents(c); nn = np.stack([-t[:, 1], t[:, 0]], 1); u = 7; ab = np.zeros((u, 2 * n)); rhs = np.zeros(2 * n)
    wt = np.full(n, tang); wt[0] += ends[0]; wt[-1] += ends[1]; wn = np.asarray(w, float) + 1e-6; wn[0] += ends[0]; wn[-1] += ends[1]
    A = wn[:, None, None] * nn[:, :, None] * nn[:, None, :] + wt[:, None, None] * t[:, :, None] * t[:, None, :]; b = np.einsum('nij,nj->ni', A, q); rhs[0::2] = b[:, 0]; rhs[1::2] = b[:, 1]
    ab[-1, 0::2] += A[:, 0, 0]; ab[-1, 1::2] += A[:, 1, 1]; ab[-2, 1::2] += A[:, 0, 1]
    d3 = np.array([-1.0, 3.0, -3.0, 1.0])
    for a in range(4):
        for e in range(a, 4):       # sum over i of lam d3[a] d3[e] r[i+a] r[i+e]
            v = lam * d3[a] * d3[e]; i = np.arange(n - 3); col = 2 * (i + e); row = 2 * (i + a)
            for ax in (0, 1): np.add.at(ab, (u - 1 - (col - row), col + ax), v)
    return solveh_banded(ab, rhs).reshape(n, 2)


def thin(c, tol=0.015, longest=12.0):
    """drop points of a dense smooth curve that a straight chord replaces within tol; no chord longer than `longest`"""
    keep = [0]; i = 0; n = len(c); s = arc(c)
    while i < n - 1:
        lo, hi = i + 1, n - 1
        hi = min(hi, max(lo, int(np.searchsorted(s, s[i] + longest, 'right')) - 1))
        def ok(j):
            if j - i < 2: return True
            d = c[j] - c[i]; l = np.hypot(*d)
            if l < 1e-9: return False
            v = c[i + 1:j] - c[i]; return np.abs(v[:, 0] * d[1] - v[:, 1] * d[0]).max() / l <= tol
        while lo < hi:
            m = (lo + hi + 1) // 2
            if ok(m): lo = m
            else: hi = m - 1
        keep.append(lo); i = lo
    return c[keep]


def radius(c):
    """radius of curvature per point (m), from points 2 steps apart"""
    n = len(c); r = np.full(n, np.inf)
    if n < 5: return r
    a, b, d = c[:-4], c[2:-2], c[4:]; A = np.abs((b[:, 0] - a[:, 0]) * (d[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (d[:, 0] - a[:, 0])); l = np.hypot(*(b - a).T) * np.hypot(*(d - b).T) * np.hypot(*(d - a).T)
    r[2:-2] = np.where(A > 1e-9, l / (2 * np.maximum(A, 1e-9)), np.inf); return r


# ---------------------------------------------------------------- following paint without a map
def _angdiff(a, b): return abs((a - b + math.pi / 2) % math.pi - math.pi / 2)


class Walker:
    """Walks along a painted line from a point: every metre the ridge near the predicted place (heading and curvature of the last metres) is taken;
    up to `gap` metres without paint are crossed when the line goes on beyond them in the predicted direction."""
    def __init__(self, P, thr=4.0, gap=7.0, reach=0.7, back=10):
        self.P = P; self.thr = thr; self.gap = gap; self.back = back; self.o = np.arange(-reach - 0.3, reach + 0.301, 0.1); self.reach = reach

    def probe(self, p, h, wide=0.0):
        P = self.P; n = np.array([-math.sin(h), math.cos(h)]); o = self.o if not wide else np.arange(-self.reach - wide, self.reach + wide + 0.01, 0.1)
        X = p[0] + n[0] * o; Z = p[1] + n[1] * o; r, c = (Z - Z0) / RES - 0.5, (X - X0) / RES - 0.5
        if r.min() < 1 or c.min() < 1 or r.max() > P.R.shape[0] - 3 or c.max() > P.R.shape[1] - 3: return None
        i, j = r.astype(int), c.astype(int); f, g = r - i, c - j; R = P.R; v = R[i, j] * (1 - f) * (1 - g) + R[i + 1, j] * f * (1 - g) + R[i, j + 1] * (1 - f) * g + R[i + 1, j + 1] * f * g
        k = int((v - 2.0 * o ** 2).argmax())
        if k in (0, len(o) - 1) or v[k] < self.thr: return None
        a = P.A[int(round(r[k])), int(round(c[k]))] * (math.pi / NDIR)
        if _angdiff(a, h) > math.radians(16): return None
        d = v[k - 1] - 2 * v[k] + v[k + 1]; s = 0.5 * (v[k - 1] - v[k + 1]) / d * 0.1 if d < -1e-6 else 0.0; return p + n * (o[k] + float(np.clip(s, -0.1, 0.1))), float(v[k])

    def state(self, L):
        q = np.array(L[-self.back:]); m = len(q)
        if m < 3: d = q[-1] - q[0]; return math.atan2(d[1], d[0]), 0.0
        s = np.arange(m) - (m - 1.0); deg = 2 if m >= 7 else 1; cx = np.polyfit(s, q[:, 0], deg); cz = np.polyfit(s, q[:, 1], deg)
        if deg == 1: return math.atan2(cz[0], cx[0]), 0.0
        x1, z1 = cx[1], cz[1]; h = math.atan2(z1, x1); k = (x1 * 2 * cz[0] - z1 * 2 * cx[0]) / max(1e-9, (x1 * x1 + z1 * z1) ** 1.5); return h, float(np.clip(k, -0.12, 0.12)) * (0.8 if m >= self.back else 0.4)

    def walk(self, start, h, n_max=4000, stop=None):
        """-> points beyond start (excluded). start: list of points already on the line (at least one), h: heading if there is only one"""
        L = [np.asarray(p, float) for p in start]; n0 = len(L); origin = L[0].copy()
        while len(L) - n0 < n_max:
            if len(L) >= 3: h, k = self.state(L)
            else: k = 0.0
            hit = None; g = 0
            while g <= self.gap:
                d = 1.0 + g; hh = h + k * d / 2; p = L[-1] + d * np.array([math.cos(hh), math.sin(hh)]); q = self.probe(p, h + k * d, wide=0.06 * g)
                if q is not None:
                    if g == 0: hit = (g, q[0]); break
                    # beyond a gap the paint must go on for three more metres
                    ok = all(self.probe(q[0] + e * np.array([math.cos(h + k * d), math.sin(h + k * d)]), h + k * d) is not None for e in (1.0, 2.0, 3.0))
                    if ok: hit = (g, q[0]); break
                g += 1
            if hit is None: break
            a = L[-1]
            for j in range(1, hit[0] + 1): L.append(a + (hit[1] - a) * j / (hit[0] + 1))
            L.append(hit[1])
            if stop is not None and stop(L[-1], h): break
            if len(L) - n0 > 30 and np.hypot(*(L[-1] - origin)) < 1.2: L.append(origin); break
        return L[n0:]


def ridge_points(P, thr=7.0, step=1):
    """local maxima of the ridge strength across its direction: (x, z, strength, angle)"""
    R, A = P.R, P.A; H, W = R.shape; r, c = np.where(R[2:-2, 2:-2] > thr); r += 2; c += 2; a = A[r, c] * (math.pi / NDIR); nx, nz = -np.sin(a), np.cos(a); v = R[r, c]; ok = np.ones(len(r), bool)
    for s in (-1.5, 1.5):
        rr, cc = r + nz * s, c + nx * s; i, j = np.floor(rr).astype(int), np.floor(cc).astype(int); i = np.clip(i, 0, H - 2); j = np.clip(j, 0, W - 2); f, g = rr - i, cc - j
        ok &= v > R[i, j] * (1 - f) * (1 - g) + R[i + 1, j] * f * (1 - g) + R[i, j + 1] * (1 - f) * g + R[i + 1, j + 1] * f * g
    r, c, v, a = r[ok], c[ok], v[ok], a[ok]; return np.stack([X0 + (c + 0.5) * RES, Z0 + (r + 0.5) * RES, v, a], 1)
