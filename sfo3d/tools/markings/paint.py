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
