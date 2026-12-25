"""Roofs from laser points: parts of a building, their outlines, roof profiles, parapets and things on the roof (used by buildings.py).

A "part" is a connected roof surface without a step of more than STEP between neighbouring 0.25 m cells. Every roof on the field but one
is a profile that is pushed along one axis, so a part is stored as: outline ring; axis u (unit vector in x, z) along which the profile
does not change (the ridge); knots [d, h] of the profile across it (d metres from the part's centre, positive to the right of u seen
from above, h metres above the building's ground); slope along u. That covers flat, shed, gable, multi-gable and curved roofs."""
import math
import numpy as np
from scipy import ndimage
from shapely.geometry import Polygon, box
from shapely import contains_xy
from shapely.ops import unary_union

Q = 0.25; STEP = 0.32


def raster(P, h, x0, z0, nx, nz, q=Q):
    k = np.floor((P['z'] - z0) / q).astype(int) * nx + np.floor((P['x'] - x0) / q).astype(int); T = np.full(nx * nz, -9.0); np.maximum.at(T, k, h)
    return T.reshape(nz, nx)


def fill_small(T, empty=-9.0):
    """empty cells take the median of the filled cells around them (twice): the laser misses some 5 % of the 0.25 m cells"""
    T = T.copy()
    for _ in range(2):
        e = T == empty
        if not e.any(): break
        S = np.where(e, np.nan, T); st = np.stack([np.roll(np.roll(S, a, 0), b, 1) for a in (-1, 0, 1) for b in (-1, 0, 1) if a or b])
        n = (~np.isnan(st)).sum(0); m = np.nanmedian(np.where(n[None] >= 5, st, 0), 0); T = np.where(e & (n >= 5), m, T)
    return T


def label(T, hmin=2.0, amin=6.0, q=Q, step=STEP):
    """-> int32 labels 1..n (largest first) of connected cells above hmin whose neighbours differ by less than step; 0 = none"""
    nz, nx = T.shape; ok = T > hmin; idx = np.arange(nz * nx).reshape(nz, nx); E = []
    for a, b in ((np.s_[:, :-1], np.s_[:, 1:]), (np.s_[:-1, :], np.s_[1:, :])):
        m = ok[a] & ok[b] & (np.abs(T[a] - T[b]) < step); E.append((idx[a][m], idx[b][m]))
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    r = np.concatenate([e[0] for e in E]); c = np.concatenate([e[1] for e in E])
    n, L = connected_components(coo_matrix((np.ones(len(r), np.uint8), (r, c)), shape=(nz * nx,) * 2), directed=False); L = L.reshape(nz, nx)
    cnt = np.bincount(L[ok], minlength=n); keep = np.nonzero(cnt * q * q >= amin)[0]; keep = keep[np.argsort(-cnt[keep])]; m = np.zeros(n, np.int32); m[keep] = np.arange(1, len(keep) + 1); return np.where(ok, m[L], 0)


def components(T, **kw):
    """the same as a list of masks (small rasters only)"""
    L = label(T, **kw); return [L == k for k in range(1, L.max() + 1)]


def axis_of(xs, zs, guess=None, span=45.0):
    """direction (deg from +x toward +z, modulo 90) that lines up the boundary cells best"""
    best = (-1, 0)
    for step, wid in ((1.0, span), (0.1, 1.2)):
        c = best[1] if best[0] >= 0 else (guess if guess is not None else 45.0)
        for a in np.arange(c - wid, c + wid + 1e-6, step):
            t = math.radians(a); u = xs * math.cos(t) + zs * math.sin(t); v = -xs * math.sin(t) + zs * math.cos(t); s = 0.0
            for w in (u, v):
                k = np.round(w / 0.2).astype(int); k -= k.min(); hst = np.bincount(k).astype(float); s += float((hst ** 2).sum())
            if s > best[0]: best = (s, a)
    return best[1]


def outline(mask, x0, z0, q=Q, guess=None, tol=0.55, frame=None):
    """-> dict(ring in x, z; kind 'rectilinear' or 'free'; angle deg; iou)"""
    m = ndimage.binary_fill_holes(ndimage.binary_closing(np.pad(mask, 4), iterations=2))[4:-4, 4:-4]; edge = m & ~ndimage.binary_erosion(m)
    j, i = np.nonzero(edge); xs = x0 + (i + 0.5) * q; zs = z0 + (j + 0.5) * q; a = axis_of(xs, zs, guess, 45.0 if guess is None else 6.0) if frame is None else frame; t = math.radians(a); ca, sa = math.cos(t), math.sin(t)
    jj, ii = np.nonzero(m); X = x0 + (ii + 0.5) * q; Z = z0 + (jj + 0.5) * q; U = X * ca + Z * sa; V = -X * sa + Z * ca
    u0, v0 = U.min() - 1, V.min() - 1; nu = int((U.max() + 1 - u0) / q) + 1; nv = int((V.max() + 1 - v0) / q) + 1
    gu, gv = np.meshgrid(u0 + (np.arange(nu) + 0.5) * q, v0 + (np.arange(nv) + 0.5) * q); gx = gu * ca - gv * sa; gz = gu * sa + gv * ca
    ci = np.floor((gx - x0) / q).astype(int); cj = np.floor((gz - z0) / q).astype(int); ins = (ci >= 0) & (cj >= 0) & (ci < m.shape[1]) & (cj < m.shape[0]); M = np.zeros((nv, nu), bool); M[ins] = m[cj[ins], ci[ins]]
    A = float(M.sum()) * q * q

    def cuts(D, n):
        """positions along one axis where the mask starts or ends over at least 1.2 m"""
        prof = np.abs(np.diff(D.astype(int), axis=1)).sum(0) * q; out = []; w = np.convolve(prof, [1, 1, 1], 'same'); used = np.zeros(len(w), bool)
        for k in np.argsort(-w):
            if w[k] < 1.2: break
            if used[max(0, k - 2):k + 3].any(): continue
            used[k] = True; lo, hi = max(0, k - 2), min(len(prof), k + 3); out.append(float((prof[lo:hi] * (np.arange(lo, hi) + 1)).sum() / prof[lo:hi].sum()))
        return sorted(out)
    cu, cv = cuts(M, nu), cuts(M.T, nv); C = np.zeros((nv + 1, nu + 1)); C[1:, 1:] = M.cumsum(0).cumsum(1); cells = []
    for a0, a1 in zip(cu, cu[1:]):
        for b0, b1 in zip(cv, cv[1:]):
            i0, i1, j0, j1 = int(round(a0)), int(round(a1)), int(round(b0)), int(round(b1))
            if i1 <= i0 or j1 <= j0: continue
            f = (C[j1, i1] - C[j0, i1] - C[j1, i0] + C[j0, i0]) / ((i1 - i0) * (j1 - j0))
            if f > 0.5: cells.append(box(u0 + a0 * q, v0 + b0 * q, u0 + a1 * q, v0 + b1 * q))
    runs = []
    for jr in range(nv):
        d = np.diff(np.concatenate([[0], M[jr].astype(int), [0]])); s = np.nonzero(d == 1)[0]; e = np.nonzero(d == -1)[0]; runs += [box(u0 + p * q, v0 + jr * q, u0 + r * q, v0 + (jr + 1) * q) for p, r in zip(s, e)]
    full = unary_union(runs).buffer(1e-6); full = max(getattr(full, 'geoms', [full]), key=lambda g: g.area); rec = unary_union(cells).buffer(0.02, join_style=2).buffer(-0.02, join_style=2) if cells else Polygon()
    rec = max(getattr(rec, 'geoms', [rec]), key=lambda g: g.area) if not rec.is_empty else rec; iou = rec.intersection(full).area / rec.union(full).area if not rec.is_empty else 0
    kind = 'rectilinear'
    if iou < 0.955: rec = Polygon(full.exterior).simplify(tol); kind = 'free'; iou = rec.intersection(full).area / rec.union(full).area
    r = np.array(Polygon(rec.exterior).simplify(0.12).exterior.coords)[:-1]; ring = np.column_stack([r[:, 0] * ca - r[:, 1] * sa, r[:, 0] * sa + r[:, 1] * ca])
    return {'ring': ring, 'kind': kind, 'deg': a % 90, 'iou': round(float(iou), 3), 'area': A}


def dp(p, tol):
    """Douglas-Peucker on a function given as points (d, h), distance taken vertically"""
    if len(p) < 3: return p
    t = (p[:, 0] - p[0, 0]) / (p[-1, 0] - p[0, 0]); e = np.abs(p[:, 1] - (p[0, 1] + t * (p[-1, 1] - p[0, 1]))); k = int(e.argmax())
    return p[[0, -1]] if e[k] < tol else np.vstack([dp(p[:k + 1], tol)[:-1], dp(p[k:], tol)])


def profile(x, z, h, ring, deg, tol=0.06, bin_=0.5):
    """best pushed profile over the two axis directions -> dict(axis u, knots, slope along u, rmse, centre)"""
    c = Polygon(ring).centroid; best = None; R = np.asarray(ring) - (c.x, c.y)
    for a in (deg, deg + 90):
        t = math.radians(a); u = np.array([math.cos(t), math.sin(t)]); n = np.array([-u[1], u[0]]); s = (x - c.x) * u[0] + (z - c.y) * u[1]; d = (x - c.x) * n[0] + (z - c.y) * n[1]; e = 0.0
        d0, d1 = (R @ n).min(), (R @ n).max(); s0, s1 = (R @ u).min(), (R @ u).max(); nb = max(3, int(round((d1 - d0) / bin_))); b = np.clip(((d - d0) / (d1 - d0) * nb).astype(int), 0, nb - 1); w = np.linspace(d0, d1, nb + 1); need = max(2, min(8, len(x) // (4 * nb))); ctr = (w[1:] + w[:-1]) / 2
        for _ in range(3):
            v = h - e * s; med = np.full(nb, np.nan); o = np.argsort(b, kind='stable'); bs = b[o]; vs = v[o]; lim = np.searchsorted(bs, np.arange(nb + 1))
            for k in range(nb):
                q = vs[lim[k]:lim[k + 1]]
                if len(q) >= need: med[k] = np.median(q)
            if np.isnan(med).all(): med[:] = np.median(v)
            g = ~np.isnan(med); f = np.interp(d, ctr[g], med[g]); r = h - f - e * s; m = np.abs(r) < max(0.15, 2.5 * np.median(np.abs(r)))
            A = np.column_stack([s[m] - s[m].mean()]); e = e + float(np.linalg.lstsq(A, r[m] - r[m].mean(), rcond=None)[0][0])
        r = h - np.interp(d, ctr[g], med[g]) - e * s; rm = float(np.sqrt(np.mean(np.minimum(np.abs(r), 1.0) ** 2))); med_abs = float(np.median(np.abs(r)))
        if best is None or rm < best['rmse'] - 1e-4: best = dict(u=u, n=n, ctr=ctr[g], med=med[g], e=e, rmse=rm, mad=med_abs, d0=d0, d1=d1, s0=s0, s1=s1, c=(c.x, c.y))
    B = best; ctr, med = B['ctr'], B['med']; inner = (ctr > B['d0'] + 0.9) & (ctr < B['d1'] - 0.9)
    if inner.sum() >= 4:
        p = np.column_stack([ctr[inner], med[inner]]); k = dp(p, tol)
        ends = []
        for side in (0, -1):    # carry the outermost straight piece on to the edge of the roof
            a, b = (k[0], k[1]) if side == 0 else (k[-1], k[-2]); q = p[(p[:, 0] >= min(a[0], b[0])) & (p[:, 0] <= max(a[0], b[0]))]; c1 = np.polyfit(q[:, 0], q[:, 1], 1) if len(q) > 2 else np.array([(b[1] - a[1]) / (b[0] - a[0]), a[1] - a[0] * (b[1] - a[1]) / (b[0] - a[0])])
            dd = B['d0'] if side == 0 else B['d1']; ends.append([dd, float(np.polyval(c1, dd))])
        k = np.vstack([[ends[0]], k[1:-1], [ends[1]]])
    else: k = dp(np.column_stack([np.r_[B['d0'], ctr, B['d1']], np.r_[med[0], med, med[-1]]]), tol)
    B['knots'] = [[round(float(a), 2), round(float(b), 2)] for a, b in k]; return B


def roof_at(B, x, z):
    s = (x - B['c'][0]) * B['u'][0] + (z - B['c'][1]) * B['u'][1]; d = (x - B['c'][0]) * B['n'][0] + (z - B['c'][1]) * B['n'][1]; K = np.array(B['knots']); return np.interp(d, K[:, 0], K[:, 1]) + B['e'] * s


def kind_of(B):
    K = np.array(B['knots']); w = K[-1, 0] - K[0, 0]; rise = K[:, 1].max() - K[:, 1].min(); sl = np.diff(K[:, 1]) / np.maximum(np.diff(K[:, 0]), 1e-3)
    if rise < 0.006 * w + 0.12: return 'flat'
    sg = [1 if s > 0.008 else -1 if s < -0.008 else 0 for s in sl]; t = [a for n, a in enumerate(sg) if a and (n == 0 or a != next((b for b in reversed(sg[:n]) if b), None))]; ups = sum(1 for a in t if a > 0)
    if rise < 0.35 and len(t) != 1 and not (len(t) == 2 and t[0] > 0): return 'flat'
    if len(t) == 1: return 'shed'
    if len(t) == 2 and t[0] > 0:
        a, b = max(sl), -min(sl)
        if len(K) >= 6 and np.all(np.diff(sl) < 0.03): return 'curved'
        return 'gable'
    if len(t) == 2: return 'butterfly'
    return 'multi_gable'


def split(x, z, h, ring, deg, amin=18.0, depth=3):
    """cut a compound roof by lines along its axes where two profiles fit clearly better than one -> [(ring, profile)]"""
    B = profile(x, z, h, ring, deg)
    if depth == 0 or B['rmse'] < 0.085: return [(ring, B)]
    poly = Polygon(ring).buffer(0); c = poly.centroid; t0 = math.radians(deg); rng = np.random.default_rng(1); k = rng.permutation(len(x))[:6000]; xs, zs, hs = x[k], z[k], h[k]; best = None
    for a in (0, 1):
        t = t0 + a * math.pi / 2; u = np.array([math.cos(t), math.sin(t)]); w = (xs - c.x) * u[0] + (zs - c.y) * u[1]; lo, hi = np.percentile(w, [0.5, 99.5]); base = B['rmse'] ** 2 * len(xs)

        def cost(q):
            s_ = 0.0
            for m, sg in ((w < q, -1), (w >= q, 1)):
                if m.sum() < 80: return 1e9
                n = np.array([-u[1], u[0]]); big = 400.0; o = np.array([c.x, c.y]) + u * q; pg = Polygon([o - n * big, o + n * big, o + n * big + sg * u * big, o - n * big + sg * u * big]).intersection(poly)
                if pg.area < amin: return 1e9
                g = max(getattr(pg, 'geoms', [pg]), key=lambda v: v.area); s_ += profile(xs[m], zs[m], hs[m], list(g.exterior.coords)[:-1], deg)['rmse'] ** 2 * m.sum()
            return s_
        qs = np.arange(lo + 1.5, hi - 1.0, max(1.0, (hi - lo) / 60)); cs = [cost(q) for q in qs]
        if not len(cs): continue
        q0 = qs[int(np.argmin(cs))]; fine = np.arange(q0 - 1, q0 + 1.01, 0.25); cf = [cost(q) for q in fine]; v = min(cf)
        if best is None or v < best[0]: best = (v, base, u, float(fine[int(np.argmin(cf))]))
    if best is None or best[0] > 0.45 * best[1]: return [(ring, B)]
    v, base, u, q = best; n = np.array([-u[1], u[0]]); o = np.array([c.x, c.y]) + u * q; w = (x - c.x) * u[0] + (z - c.y) * u[1]; out = []
    for m, sg in ((w < q, -1), (w >= q, 1)):
        pg = Polygon([o - n * 400, o + n * 400, o + n * 400 + sg * u * 400, o - n * 400 + sg * u * 400]).intersection(poly)
        for g in getattr(pg, 'geoms', [pg]):
            if g.area < 3: continue
            r = np.array(g.simplify(0.05).exterior.coords)[:-1]; e = m & contains_xy(g, x, z)
            if e.sum() > 60: out += split(x[e], z[e], h[e], r, deg, amin, depth - 1)
    return out
