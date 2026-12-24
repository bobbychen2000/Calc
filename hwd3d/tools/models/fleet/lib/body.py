"""
Body: any closed or cut-off tube of an airframe -- fuselage, cabin pod, cowl, tail boom, helicopter cabin, wheel pant -- from fitted control lines and section
laws (package A1; seed: sf50_geom.py:96-204, sf50_fuselage.py:22-50).  LEVEL axes (kernel.py header): the caller poses the finished parts.

Section at station x, in the direction angle a = 2 pi t:   t = 0 crown, 0.25 starboard widest line, 0.5 keel, 0.75 port, 1 = 0
  upper half  |y / half|^n_top + |(z - zmw) / (crown - zmw)|^n_top = 1        lower half the same with keel and n_bot
  box (x, q, r_top, r_bot):  that curve blended with a rounded box of the same width and height, corner radii r_top / r_bot;  q = 0 super-ellipse, 1 slab-sided
The corners of the box are super-ellipses of exponent 2.3, whose curvature falls to zero where they meet the flat faces: highlights run round them without a step.
"""
from __future__ import annotations

import numpy as np
from scipy.interpolate import BSpline, PchipInterpolator, make_lsq_spline
from scipy.spatial import cKDTree

from .kernel import Mesh, Opening, boundary_loops, grid_count, grid_step, planar_cap
from .surf import Surf, _edges, imprint, split_edges, unit

CORNER = 2.3                      # exponent of the box corners
FIT_BASE, FIT_REL = 0.0025, 0.0005   # a control line may leave its table by this much + this share of its length (m): the tables are readings themselves [inf]
FIT_LAW = 0.04                    # the same for exponents


# ------------------------------------------------------------------------------------------------ fair lines
class _Piece:
    """One spline of a SmoothLine between a and b.  tau in [0, 1] is regular at a tip: x leaves the tip like tau^2."""

    def __init__(self, xs, fs, a, b, tips, tol, knots):
        self.a, self.b, self.tips = a, b, tips
        t = self.tau(xs)
        keep = np.r_[True, np.diff(t) > 1e-9]
        t, fs = t[keep], fs[keep]
        self.res = 0.0
        if len(t) < 3 or np.ptp(fs) < 1e-12:                                      # a straight piece
            self.s = BSpline(np.r_[0.0, 0.0, 1.0, 1.0], np.array([fs[0], fs[-1]]), 1)
            return
        f = PchipInterpolator(t, fs)
        if knots is not None:
            q = np.linspace(0, 1, 1500)
            k = self.tau(np.asarray([v for v in knots if a < v < b], float))
            w = np.ones_like(q)
            w[0] = w[-1] = 300.0
            self.s = make_lsq_spline(q, f(q), np.r_[[0.0] * 6, k, [1.0] * 6], k=5, w=w)
            self.res = float(np.abs(self.s(t) - fs).max())
            return
        # penalised quintic B-spline: as fair (small third derivative) as the tolerance allows; the end values are held exactly
        n = int(np.clip(2 * len(t), 10, 56))
        T = np.r_[[0.0] * 5, np.linspace(0, 1, n + 1), [1.0] * 5]
        m = len(T) - 6
        q = np.linspace(0, 1, 14 * n)
        base = BSpline(T, np.eye(m), 5)
        B, D = base(q), base.derivative(3)(q) / 14.0 / n
        fq = f(q)
        c = np.zeros(m)
        c[0], c[-1] = fs[0], fs[-1]
        BB, DD = B.T @ B, D.T @ D
        rb, rd = B.T @ fq - BB @ c, -(DD @ c)
        Bt = base(t)

        def solve(lam):
            q_ = c.copy()
            q_[1:-1] = np.linalg.solve(BB[1:-1, 1:-1] + lam * DD[1:-1, 1:-1] + 1e-12 * np.eye(m - 2), (rb + lam * rd)[1:-1])
            return q_, float(np.abs(Bt @ q_ - fs).max()), float(np.abs(B @ q_ - fq).max())
        lo, hi = -12.0, 8.0
        best = solve(10 ** lo)
        for _ in range(16):
            mid = 0.5 * (lo + hi)
            r = solve(10 ** mid)
            if r[1] <= tol and r[2] <= 1.6 * tol:
                lo, best = mid, r
            else:
                hi = mid
        self.s, self.res = BSpline(T, best[0], 5), best[1]

    def tau(self, x):
        u = np.clip((np.asarray(x, float) - self.a) / (self.b - self.a), 0.0, 1.0)
        if self.tips == (True, True):
            return np.arccos(1.0 - 2.0 * u) / np.pi
        if self.tips == (True, False):
            return np.arccos(1.0 - u) / (0.5 * np.pi)
        if self.tips == (False, True):
            return np.arcsin(u) / (0.5 * np.pi)
        return u

    def x(self, tau):
        tau = np.asarray(tau, float)
        u = {(True, True): lambda: 0.5 * (1 - np.cos(np.pi * tau)), (True, False): lambda: 1 - np.cos(0.5 * np.pi * tau),
             (False, True): lambda: np.sin(0.5 * np.pi * tau), (False, False): lambda: tau}[self.tips]()
        return self.a + (self.b - self.a) * u


class SmoothLine:
    """Fair line through a fitted table [(x, value)]: a quintic least-squares spline, smooth in the tip-regular angle at a 'tip' end (the line then leaves
    the tip like sqrt(distance)) and in x at an 'open' end.

    SmoothLine(table, x0, x1, ends=('tip', 'tip'), creases=(), knots=None, tol=None)
      table     [(x m, value m or -)], x rising, covering x0..x1
      creases   stations where the slope may jump (a windshield base): the line is one spline per piece
      knots     inner knot stations; None = as fair as `tol` (largest distance from the table; None: 2.5 mm + 0.05 % of the length) allows
    __call__(x) -> value (vectorised, clamped to x0..x1);  .max_residual = largest distance from the table (m)"""

    def __init__(self, table, x0, x1, ends=("tip", "tip"), creases=(), knots=None, tol=None):
        a = np.asarray(table, float)
        if a.ndim != 2 or a.shape[1] != 2 or (np.diff(a[:, 0]) <= 0).any():
            raise ValueError("SmoothLine: table = [(x, value)] with x rising")
        self.x0, self.x1 = float(x0), float(x1)
        tol = FIT_BASE + FIT_REL * (self.x1 - self.x0) if tol is None else float(tol)
        cuts = [self.x0] + sorted(float(c) for c in creases if self.x0 + 1e-6 < c < self.x1 - 1e-6) + [self.x1]
        whole = PchipInterpolator(a[:, 0], a[:, 1]) if len(a) > 1 else (lambda x: np.full(np.shape(x), a[0, 1]))
        at = lambda x: float(whole(np.clip(x, a[0, 0], a[-1, 0])))
        self.pieces = []
        for i, (p, q) in enumerate(zip(cuts[:-1], cuts[1:])):
            m = (a[:, 0] > p + 1e-6) & (a[:, 0] < q - 1e-6)
            xs, fs = np.r_[p, a[m, 0], q], np.r_[at(p), a[m, 1], at(q)]
            tips = (i == 0 and ends[0] == "tip", i == len(cuts) - 2 and ends[1] == "tip")
            self.pieces.append(_Piece(xs, fs, p, q, tips, tol, knots))
        self.cuts = np.array(cuts)
        self.max_residual = max(p.res for p in self.pieces)

    def __call__(self, x):
        x = np.clip(np.asarray(x, float), self.x0, self.x1)
        if len(self.pieces) == 1:
            p = self.pieces[0]
            return p.s(p.tau(x))
        k = np.clip(np.searchsorted(self.cuts, x, side="right") - 1, 0, len(self.pieces) - 1)
        out = np.empty(x.shape)
        for i, p in enumerate(self.pieces):
            m = k == i
            if m.any():
                out[m] = p.s(p.tau(x[m]))
        return out if out.ndim else float(out)


def _box_radius(s, c, w, h, r):
    """Polar radius (in the half-axis frame) of the rounded box of half width w, half height h and corner radius r in the direction (s, c) >= 0."""
    m = np.maximum(s, c)
    rho = 1.0 / np.maximum(m, 1e-12)
    r = np.clip(r, 1e-5, 0.999 * np.minimum(w, h))
    dy, dz, cy, cz = w * s, h * c, w - r, h - r
    k = (rho * dy > cy) & (rho * dz > cz)
    if k.any():
        R, dy, dz, cy, cz, r = rho[k], dy[k], dz[k], cy[k], cz[k], r[k]
        for _ in range(9):                                       # convex, started outside: Newton falls onto the curve from one side
            a, b = np.maximum((R * dy - cy) / r, 0.0), np.maximum((R * dz - cz) / r, 0.0)
            f = a ** CORNER + b ** CORNER - 1.0
            R = R - f / np.maximum(CORNER * (a ** (CORNER - 1) * dy + b ** (CORNER - 1) * dz) / r, 1e-9)
        rho = rho.copy()
        rho[k] = R
    return rho


LINE_TOL = 0.00035                # a cut line may bow this far from its chord (m) before the mesh along it is split further


def refine(surf, m, fields=(), levels=7, sag=None, sag_levels=3, reach=8.0, tol=LINE_TOL, poles=(), sag_in=None):
    """surf.refine with the cut lines measured: along the zero set of a field (g(P, uv), h) an edge is split while it is longer than reach * h, and down to h only where the line turns
    (g at the edge's middle differs from the mean of its ends by more than tol): straight window edges stay cheap, corners round.  sag as in surf.refine;
    poles = values of u at which the surface shrinks to a point: the fan of short edges there is not split for its sag;  sag_in(uv) -> bool: only edges whose middle lies there are.  -> Mesh"""
    UV, F = m.UV, m.F
    P = surf.P(UV)
    vals = [g(P, UV) for g, _ in fields]
    for lv in range(levels):
        ea, eb, eid = _edges(F)
        L = np.linalg.norm(P[ea] - P[eb], axis=1)
        on = np.zeros(len(ea), bool)
        for (g, h), v in zip(fields, vals):
            fa, fb = v[ea], v[eb]
            k = np.nonzero((L > h) & ~on & (((fa < 0) != (fb < 0)) | (np.minimum(np.abs(fa), np.abs(fb)) < 0.55 * L)))[0]
            if not len(k):
                continue
            long_ = L[k] > reach * h
            on[k[long_]] = True
            k = k[~long_]
            q = 0.5 * (UV[ea[k]] + UV[eb[k]])
            on[k[np.abs(g(surf.P(q), q) - 0.5 * (fa[k] + fb[k])) > tol]] = True
        if sag is not None and lv < sag_levels:
            mid = surf.P(0.5 * (UV[ea] + UV[eb]))
            bow = np.linalg.norm(mid - 0.5 * (P[ea] + P[eb]), axis=1) > sag
            if sag_in is not None:
                bow &= sag_in(0.5 * (UV[ea] + UV[eb]))
            for u in poles:
                bow &= (np.abs(UV[ea, 0] - u) > 1e-7) & (np.abs(UV[eb, 0] - u) > 1e-7)
            on |= bow
        if not on.any():
            break
        n0 = len(UV)
        UV, F = split_edges(UV, F, on, eid, ea, eb)
        Pn = surf.P(UV[n0:])
        vals = [np.concatenate([v, g(Pn, UV[n0:])]) for (g, _), v in zip(fields, vals)]
        P = np.vstack([P, Pn])
    return Mesh(P, F, surf.N(UV), UV)


SNAP = 0.10                       # a vertex this close to a cut line (share of the edge that crosses it) is moved onto the line instead of leaving a sliver


def cut(surf, m, g):
    """surf.cut without slivers: split m along g(P, uv) = 0 -> (part with g < 0 | None, part with g >= 0 | None).  Inner vertices next to the line are first moved onto it along the surface; vertices
    on the border of m stay, because a neighbouring piece shares them."""
    if m is None or m.nf == 0:
        return None, None
    f = g(m.V, m.UV)
    if not (f < 0).any():
        return None, m
    if not (f >= 0).any():
        return m, None
    UV, F, V, N = m.UV.copy(), m.F, m.V.copy(), m.N.copy()
    ea, eb, eid = _edges(F)

    def crossing(a, b, fa, fb):
        """Parameters of the points g = 0 on the edges a -> b (UV), by the secant rule kept inside a bracket."""
        ta, tb, va, vb = np.zeros(len(a)), np.ones(len(a)), fa.copy(), fb.copy()
        t = va / (va - vb)
        for _ in range(3):
            q = UV[a] * (1 - t)[:, None] + UV[b] * t[:, None]
            fq = g(surf.P(q), q)
            same = (fq < 0) == (va < 0)
            ta, va, tb, vb = np.where(same, t, ta), np.where(same, fq, va), np.where(same, tb, t), np.where(same, vb, fq)
            d = va - vb
            t = np.clip(ta + (tb - ta) * np.where(np.abs(d) < 1e-15, 0.5, va / np.where(np.abs(d) < 1e-15, 1.0, d)), 1e-4, 1 - 1e-4)
        return t
    k = np.nonzero((f[ea] < 0) != (f[eb] < 0))[0]
    t = crossing(ea[k], eb[k], f[ea[k]], f[eb[k]])
    rim_ = np.zeros(len(V), bool)
    n = np.bincount(eid, minlength=len(ea))
    rim_[ea[n == 1]] = rim_[eb[n == 1]] = True
    zero = np.zeros(len(V), bool)
    best = np.full(len(V), SNAP)
    move = UV.copy()
    q = UV[ea[k]] * (1 - t)[:, None] + UV[eb[k]] * t[:, None]
    for v, d in ((ea[k], t), (eb[k], 1 - t)):
        o = np.argsort(-d, kind="stable")                                         # the nearest crossing is written last
        o = o[(d[o] < best[v[o]]) & ~rim_[v[o]]]
        move[v[o]], best[v[o]], zero[v[o]] = q[o], d[o], True
    # a move must not turn a triangle over (in the parameter plane)
    area = lambda W: (W[F[:, 1], 0] - W[F[:, 0], 0]) * (W[F[:, 2], 1] - W[F[:, 0], 1]) - (W[F[:, 2], 0] - W[F[:, 0], 0]) * (W[F[:, 1], 1] - W[F[:, 0], 1])
    a0 = area(UV)
    for _ in range(4):
        a1 = area(np.where(zero[:, None], move, UV))
        bad = (a1 * a0 < 0.02 * a0 * a0) & (np.abs(a0) > 1e-18)
        if not (bad[:, None] & zero[F]).any():
            break
        zero[F[bad].ravel()] = False
    UV = np.where(zero[:, None], move, UV)
    if zero.any():
        V[zero], N[zero], f = surf.P(UV[zero]), surf.N(UV[zero]), np.where(zero, 0.0, f)
    s = np.where(zero, 0, np.where(f < 0, -1, 1))
    k = np.nonzero(s[ea] * s[eb] < 0)[0]
    t = crossing(ea[k], eb[k], f[ea[k]], f[eb[k]])
    q = UV[ea[k]] * (1 - t)[:, None] + UV[eb[k]] * t[:, None]
    idx = np.full(len(ea), -1, np.int64)
    idx[k] = len(V) + np.arange(len(k))
    V, N, UV = np.vstack([V, surf.P(q)]), np.vstack([N, surf.N(q)]), np.vstack([UV, q])
    M, S = idx[eid].reshape(-1, 3), s[F]
    neg, pos = (S < 0).sum(1), (S > 0).sum(1)
    flat = np.nonzero((pos == 0) & (neg == 0))[0]                                  # all three corners on the line: across a sharp corner of the line the face itself says where it lies
    if len(flat):
        q = UV[F[flat]].mean(1)
        neg[flat[g(surf.P(q), q) < -1e-4]] = 3
    A, B = [F[(pos == 0) & (neg > 0)]], [F[(neg == 0)]]
    for r in range(3):
        a, b, c, sa, sb, sc = F[:, r], F[:, (r + 1) % 3], F[:, (r + 2) % 3], S[:, r], S[:, (r + 1) % 3], S[:, (r + 2) % 3]
        mab, mbc, mca = M[:, r], M[:, (r + 1) % 3], M[:, (r + 2) % 3]
        # one corner on the line, the opposite edge crossed: two triangles
        w = (sa == 0) & (sb * sc < 0)
        for one, x, y, v in ((sb, a, b, mbc), (sc, a, None, mbc)):
            tri = np.stack([a, b, mbc], 1) if y is not None else np.stack([a, mbc, c], 1)
            A.append(tri[w & (one < 0)])
            B.append(tri[w & (one > 0)])
        # a lone corner cut off by two crossed edges: a triangle and a quad
        w = (sb * sa < 0) & (sc * sa < 0)
        lone = np.stack([a, mab, mca], 1)
        d1 = np.zeros(len(F), bool)
        if w.any():
            d1[w] = np.linalg.norm(V[mab[w]] - V[c[w]], axis=1) <= np.linalg.norm(V[b[w]] - V[mca[w]], axis=1)
        q1 = np.where(d1[:, None], np.stack([mab, b, c], 1), np.stack([mab, b, mca], 1))
        q2 = np.where(d1[:, None], np.stack([mab, c, mca], 1), np.stack([b, c, mca], 1))
        for side, other, sg in ((A, B, -1), (B, A, 1)):
            z = w & (sa == sg)
            side.append(lone[z])
            other += [q1[z], q2[z]]

    def piece(fs):
        G = np.vstack(fs)
        return Mesh(V, G, N, UV).compact() if len(G) else None
    return piece(A), piece(B)


def tidy(m, h=9e-4, passes=6):
    """m without its crumbs: edges shorter than h (the cut skin round the tip of a nose is full of them) are collapsed onto one end; an open edge moves by 0.3 mm at most and nothing folds.  -> Mesh"""
    if m is None or m.nf == 0:
        return m
    V, F_ = m.V, m.F.copy()
    for _ in range(passes):
        E = np.sort(np.concatenate([F_[:, [0, 1]], F_[:, [1, 2]], F_[:, [2, 0]]]), 1)
        E, n = np.unique(E, axis=0, return_counts=True)
        rim = np.zeros(len(V), bool)
        rim[E[n == 1]] = True
        L = np.linalg.norm(V[E[:, 0]] - V[E[:, 1]], axis=1)
        short = np.where((L < h) & (n == 2) & ~(rim[E[:, 0]] & rim[E[:, 1]]) | (L < 3e-4) & (n == 1))[0]
        if not len(short):
            break
        want = np.zeros(len(V), bool)
        want[E[short]] = True
        ring = {}
        for i in np.where(want[F_].any(1))[0]:
            for v in F_[i]:
                ring.setdefault(int(v), []).append(int(i))
        to, busy = np.arange(len(V)), np.zeros(len(V), bool)
        for i in short[np.argsort(L[short])]:
            a, b_ = (int(v) for v in E[i])
            if rim[a]:
                a, b_ = b_, a                                                                # a goes, b_ stays
            around, there = set(F_[ring[a]].ravel()) - {a}, set(F_[ring[b_]].ravel()) - {b_}
            if busy[list(around | {a})].any() or len(around & there) != n[i]:
                continue
            T = F_[[k for k in ring[a] if b_ not in F_[k]]]
            Q = np.where(T == a, b_, T)
            n0, n1 = (np.cross(V[q[:, 1]] - V[q[:, 0]], V[q[:, 2]] - V[q[:, 0]]) for q in (T, Q))
            if len(T) and (np.sum(n0 * n1, 1) < 0.5 * np.linalg.norm(n0, axis=1) * np.linalg.norm(n1, axis=1)).any():
                continue
            to[a] = b_
            busy[list(around | {a})] = True
        F_ = to[F_]
        F_ = F_[(F_[:, 0] != F_[:, 1]) & (F_[:, 1] != F_[:, 2]) & (F_[:, 0] != F_[:, 2])]
    u, inv = np.unique(F_, return_inverse=True)
    return Mesh(V[u], inv.reshape(-1, 3), m.N[u], None if m.UV is None else m.UV[u])


def _merged(m, tol):
    """Vertex -> representative: the first vertex within `tol` (m) that stands for itself, as the packer's weld joins them."""
    q = cKDTree(m.V).query_pairs(tol, output_type="ndarray")
    k = np.arange(m.nv)
    for i, j in q[np.lexsort((q[:, 0], q[:, 1]))]:                                                      # q[:, 0] < q[:, 1]
        if k[j] == j and k[i] == i:
            k[j] = i
    return k


def _folds(T):
    """T = corners of the triangles after the weld -> (triangles beside an edge that two of them run through in the same direction, those that the weld has left without area)."""
    flat = (T[:, 0] == T[:, 1]) | (T[:, 1] == T[:, 2]) | (T[:, 2] == T[:, 0])
    f = np.nonzero(~flat)[0]
    E = np.concatenate([T[f][:, [i, (i + 1) % 3]] for i in range(3)])
    _, g, n = np.unique(E, axis=0, return_inverse=True, return_counts=True)
    return np.unique(np.tile(f, 3)[n[g.ravel()] > 1]), np.nonzero(flat)[0]


def unpinched(parts, tol=3.2e-4, weld=1.2e-4, thin=6e-4):
    """The outermost ring of a rounded tip and the thin end of a gap that runs into it: where two skins have come together within `tol` (m) they are joined, triangles that then lie back to back are taken
    out, and slivers (lower than `thin`) that the packer's weld would leave folded as well.  Call it last, on all posed parts of a type; far shapes, the cabin and strips are left alone.  -> parts"""
    for p in parts:
        if p.lod == "L3" or p.group == "Interior":
            continue
        for mt in sorted({mt for _, mt in p.meshes}):
            if mt == "seam" or mt.startswith("rivet"):
                continue
            i = next(i for i, q in enumerate(p.meshes) if q[1] == mt)                                   # all of a part's skins in one material: the packer welds them as one, too
            m = Mesh.merge([Mesh(q.V, q.F, q.N) for q, a in p.meshes if a == mt])
            if not any(map(len, _folds(_merged(m, weld)[m.F]))):
                continue
            p.meshes[:] = [q for n, q in enumerate(p.meshes) if q[1] != mt or n == i]
            k, V, F = _merged(m, tol), m.V.copy(), m.F
            away = np.zeros(m.nv, bool)                                                                 # joined with a vertex of the other skin: its normal points the other way
            j = np.nonzero(k != np.arange(m.nv))[0]
            away[j] = np.sum(m.N[j] * m.N[k[j]], axis=1) < -0.2
            away[k[j[away[j]]]] = True
            on = away | away[k]
            V[on] = V[k[on]]
            T = np.where(on, k, np.arange(m.nv))[F]
            ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])
            r = np.argmin(T, 1)
            T = np.stack([T[np.arange(len(T)), (r + c) % 3] for c in range(3)], 1)                      # smallest corner first, the turn kept
            turn = T[:, 1] < T[:, 2]
            _, g = np.unique(np.stack([T[:, 0], T[:, 1:].min(1), T[:, 1:].max(1)], 1), axis=0, return_inverse=True)
            g = g.ravel()
            pair = (np.bincount(g, turn & ok) > 0) & (np.bincount(g, ~turn & ok) > 0)
            F = F[ok & ~pair[g]]
            for _ in range(12):
                bad, flat = _folds(_merged(Mesh(V, F, m.N), weld)[F])
                e = V[F[bad]]
                side = np.stack([np.linalg.norm(e[:, (c + 1) % 3] - e[:, c], axis=1) for c in range(3)], 1).max(1)
                low = np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) / np.maximum(side, 1e-12)
                bad = np.union1d(bad[low < thin], flat)
                if not len(bad):
                    break
                F = np.delete(F, bad, axis=0)
            p.meshes[i] = (Mesh(V, F, m.N), mt)
    return parts


def pin(surf, m, corners):
    """m with the vertex next to each of these points (u, v) moved onto it: the sharp corners of a cut line, which cut() alone would chop off by up to an edge's length.  -> Mesh"""
    UV, F = m.UV.copy(), m.F
    ea, eb, eid = _edges(F)
    n = np.bincount(eid, minlength=len(ea))
    held = np.zeros(len(UV), bool)
    held[ea[n == 1]] = held[eb[n == 1]] = True
    area = lambda W, f: (W[f[:, 1], 0] - W[f[:, 0], 0]) * (W[f[:, 2], 1] - W[f[:, 0], 1]) - (W[f[:, 2], 0] - W[f[:, 0], 0]) * (W[f[:, 1], 1] - W[f[:, 0], 1])
    P = surf.P(UV)
    for c in np.atleast_2d(np.asarray(corners, float)):
        d = np.linalg.norm(P - surf.P(c[None]), axis=1)
        for v in np.argsort(d)[:8]:
            f = F[(F == v).any(1)]
            old, a0 = UV[v].copy(), area(UV, f)
            UV[v] = c
            a1 = area(UV, f)
            if not held[v] and (a1 * a0 > 0.03 * a0 * a0).all():
                P[v], held[v] = surf.P(c[None])[0], True
                break
            UV[v] = old
    return Mesh(P, F, surf.N(UV), UV)


def full_grid(surf, us, vs):
    """surf.grid with the zero-area triangles at a pole (a closed tip) kept: while a mesh is refined and cut they hold the fan of the tip together.  Take them out with sound() at the end."""
    U, V = np.meshgrid(np.asarray(us, float), np.asarray(vs, float), indexing="ij")
    uv = np.stack([U.ravel(), V.ravel()], 1)
    nu, nv = len(us), len(vs)
    i, j = np.meshgrid(np.arange(nu - 1), np.arange(nv - 1), indexing="ij")
    a = (i * nv + j).ravel()
    b, c, d = a + nv, a + nv + 1, a + 1
    P = surf.P(uv)
    s = (np.linalg.norm(P[a] - P[c], axis=1) <= np.linalg.norm(P[b] - P[d], axis=1))[:, None]
    F = np.vstack([np.where(s, np.stack([a, b, c], 1), np.stack([a, b, d], 1)), np.where(s, np.stack([a, c, d], 1), np.stack([b, c, d], 1))])
    return Mesh(P, F[:, ::-1] if surf.sign < 0 else F, surf.N(uv), uv)


def sound(m):
    """m without its zero-area triangles."""
    if m is None or m.nf == 0:
        return m
    P = m.V[m.F]
    L = np.max(np.sum((P - P[:, [1, 2, 0]]) ** 2, 2), 1)
    k = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) > 1e-6 * L + 1e-12
    if k.all():
        return m
    return Mesh(m.V, m.F[k], m.N, m.UV).compact()


def welded(m: Mesh, tol=1e-6) -> Mesh:
    """m with coincident vertices joined (the crown line t = 0 | 1, the two sides of a crease): for boundary loops only, the first vertex's normal is kept."""
    if m is None or m.nf == 0:
        return m
    pairs = cKDTree(m.V).query_pairs(tol, output_type="ndarray")
    to = np.arange(m.nv)
    for _ in range(8):
        if not len(pairs):
            break
        lo = np.minimum(to[pairs[:, 0]], to[pairs[:, 1]])
        old = to.copy()
        np.minimum.at(to, pairs[:, 0], lo)
        np.minimum.at(to, pairs[:, 1], lo)
        to = to[to]
        if (old == to).all():
            break
    F = to[m.F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    return Mesh(m.V, F, m.N, m.UV)


def wall(m, depth, lead=0.0, hole=False):
    """Wall of `depth` metres going inward from every edge of a piece of skin (coincident vertices are joined first), smooth along the edge, flat across it.  Its faces look away from the piece (the edge
    of a panel); hole = True: toward it (the reveal of the hole the piece was cut from).  lead = radius of a rolled edge before it drops (m).  -> Mesh or None"""
    if m is None or m.nf == 0:
        return None
    q = welded(m)
    out = []
    for loop in boundary_loops(q):
        if len(loop) < 3:
            continue
        V, N = q.V[loop], q.N[loop]
        side = unit(np.cross(np.roll(V, -1, 0) - np.roll(V, 1, 0), N))               # loops run with the faces on their left
        rows, nrm = [V], []
        if lead > 0 and not hole:
            for a in (np.pi / 6, np.pi / 3, np.pi / 2):
                rows.append(V + side * lead * np.sin(a) - N * lead * (1 - np.cos(a)))
                nrm.append(side * np.sin(a - np.pi / 12) + N * np.cos(a - np.pi / 12))
        rows.append(rows[-1] - N * depth)
        nrm.append(side)
        n = len(V)
        i = np.arange(n)
        j = (i + 1) % n
        for A, B, D in zip(rows[:-1], rows[1:], nrm):
            W = np.vstack([A, B])
            F = np.vstack([np.stack([i, j, j + n], 1), np.stack([i, j + n, i + n], 1)])
            D = -D if hole else D
            f = np.cross(W[F[:, 1]] - W[F[:, 0]], W[F[:, 2]] - W[F[:, 0]])
            if np.sum(f * np.vstack([D, D])[F[:, 0]]) < 0:
                F = F[:, ::-1]
            out.append(Mesh(W, F, np.vstack([D, D])))
    return Mesh.merge(out) if out else None


class _Skin(Surf):
    """The surface of a Body: at a closed tip, where the section shrinks to a point, the normal lies along the body (the lines leave a tip like sqrt(distance): it is round)."""
    poles = ()

    def N(self, uv):
        n = Surf.N(self, uv)
        for x, d in self.poles:
            n[np.abs(np.asarray(uv, float)[:, 0] - x) < 1e-7] = (d, 0.0, 0.0)
        return n


class Body:
    """Body(crown, keel, half, zmw, n_top=2.0, n_bot=2.0, box=None, creases=(), ends=('tip', 'tip'), knots=None, p_top=None)
      crown, keel   [(x, z)] highest and lowest line            half    [(x, y)] half breadth, >= 0
      zmw           [(x, z)] height of the widest line          n_top, n_bot   [(x, exponent)] or one number (2 = ellipse, > 2 = squarer)
      box           [(x, q, r_top, r_bot[, q_bot])] or None: rounded-box share and corner radii (header); q_bot = the share of the lower half where it differs (an arched windshield over a slab-sided hull)
      creases       stations where every line may bend, or {'crown': [x], ...} for single lines
      ends          at the first / last station: 'tip' = closed to a point, 'open' = cut off there (a cowl's front, a boom's root; close it with cowling() or cap())
      knots         {'crown': [x], ...} spline knots where the automatic ones do not follow the table
      p_top         [(x, exponent)] or None: an exponent of its own for y in the upper half, |y / half|^p_top + |(z - zmw) / (crown - zmw)|^n_top = 1.  p_top > n_top: flat in the middle, falling steeply at the
                    shoulders (a hull beside a windshield)

    Attributes: .x0 .x1; the smooth lines .z_top(x) .z_bot(x) .half_w(x) .z_mw(x) .n_top(x) .n_bot(x); .residuals {line: m}; .surf = Surf over (x, t) with outward
    normals.  Every method is vectorised; `side` is +1 starboard, -1 port."""

    LINES = ("crown", "keel", "half", "zmw", "n_top", "n_bot", "box_q", "r_top", "r_bot", "p_top")

    def __init__(self, crown, keel, half, zmw, n_top=2.0, n_bot=2.0, box=None, creases=(), ends=("tip", "tip"), knots=None, p_top=None):
        self.x0, self.x1 = float(crown[0][0]), float(crown[-1][0])
        self.ends = tuple(ends)
        knots = dict(knots or {})
        cr = creases if isinstance(creases, dict) else {k: creases for k in ("crown", "keel", "half", "zmw")}
        bad = [k for k in (*cr, *knots) if k not in self.LINES]
        if bad or any(e not in ("tip", "open") for e in self.ends):
            raise ValueError(f"Body: unknown lines {bad} in creases / knots, or ends not 'tip' | 'open'")

        def line(name, table, tol=None):
            if np.ndim(table) == 0:
                return SmoothLine([(self.x0, float(table)), (self.x1, float(table))], self.x0, self.x1, self.ends)
            return SmoothLine(table, self.x0, self.x1, self.ends, cr.get(name, ()), knots.get(name), tol)
        self.z_top, self.z_bot, mid_ = line("crown", crown), line("keel", keel), line("zmw", zmw)

        def z_mw(x):                                                                   # never outside the section: near a tip the three lines are fitted separately
            hi, lo = self.z_top(x), self.z_bot(x)
            return np.clip(mid_(x), lo + 0.08 * (hi - lo), hi - 0.08 * (hi - lo))
        self.z_mw = z_mw
        half_ = line("half", half)
        self.half_w = lambda x: np.maximum(half_(x), 0.0)
        self.n_top, self.n_bot = line("n_top", n_top, FIT_LAW), line("n_bot", n_bot, FIT_LAW)
        self.p_top = None if p_top is None else line("p_top", p_top, FIT_LAW)
        self.residuals = {"crown": self.z_top.max_residual, "keel": self.z_bot.max_residual, "half": half_.max_residual, "zmw": mid_.max_residual}
        self._box = None
        if box is not None and len(box):
            b = np.asarray(box, float)
            if b.ndim != 2 or b.shape[1] not in (4, 5):
                raise ValueError("Body: box = [(x, q, r_top, r_bot[, q_bot])]")
            q, rt, rb = (line(k, b[:, [0, i]], 0.01) for i, k in ((1, "box_q"), (2, "r_top"), (3, "r_bot")))
            qb = line("box_q", b[:, [0, 4]], 0.01) if b.shape[1] == 5 else q
            self._box = lambda x: (np.clip(q(x), 0.0, 1.0), np.clip(qb(x), 0.0, 1.0), np.maximum(rt(x), 1e-4), np.maximum(rb(x), 1e-4))
        for x in np.linspace(self.x0, self.x1, 200)[4:-4]:
            if not self.z_bot(x) < mid_(x) < self.z_top(x):
                raise ValueError(f"Body: at station {x:.3f} the widest line z = {float(mid_(x)):.3f} is not between keel {float(self.z_bot(x)):.3f} and crown {float(self.z_top(x)):.3f}")
        self.creases = np.array(sorted({float(c) for v in cr.values() for c in v if self.x0 + 1e-6 < c < self.x1 - 1e-6}))
        self.surf = self._surf((self.x0, self.x1))
        xm = 0.5 * (self.x0 + self.x1)
        if self.surf.N(np.array([[xm, 0.25]]))[0, 1] < 0:
            self.surf.sign = -1.0
        cuts = np.r_[self.x0, self.creases, self.x1]
        self._segments = [(a, b, self._surf((a, b), self.surf.sign)) for a, b in zip(cuts[:-1], cuts[1:])]

    def _surf(self, lim, sign=1.0):
        s = _Skin(lambda uv: self.section(np.clip(uv[:, 0], self.x0, self.x1), uv[:, 1]), sign=sign, du=1.5e-4, dv=1.5e-4, ulim=lim)
        s.poles = [(x, d) for x, d, e in ((self.x0, -1.0, self.ends[0]), (self.x1, 1.0, self.ends[1])) if e == "tip"]
        return s

    # ---------------------------------------------------------------- the shape
    def _rho(self, x, s, c, up, w, h):
        """Polar radius of the section in the half-axis frame, direction (s, c) >= 0."""
        n = np.where(up, self.n_top(x), self.n_bot(x))
        with np.errstate(divide="ignore", under="ignore"):
            rho = (s ** n + c ** n) ** (-1.0 / n)
        if self.p_top is not None:
            p = np.where(up, self.p_top(x), n)
            two = np.abs(p - n) > 1e-6
            if np.any(two):                                      # two exponents: (r s)^p + (r c)^n = 1, a rising convex function of r: Newton from above
                a, b, p, n_ = (np.broadcast_to(v, np.shape(rho))[two] for v in np.broadcast_arrays(s, c, p, n))
                r = np.minimum(1.0 / np.maximum(a, 1e-9), 1.0 / np.maximum(b, 1e-9))
                for _ in range(12):
                    u, v = (r * a) ** p, (r * b) ** n_
                    r = r - (u + v - 1.0) * r / (p * u + n_ * v)
                rho = np.array(rho)
                rho[two] = r
        if self._box is None:
            return rho
        q, qb, rt, rb = self._box(x)
        q = np.where(up, q, qb)
        if not (q > 1e-6).any():
            return rho
        s, c, w, h, r, q = np.broadcast_arrays(s, c, np.maximum(w, 1e-6), np.maximum(h, 1e-6), np.where(up, rt, rb), q)
        shape = s.shape
        return (1 - q) * rho + q * _box_radius(*(np.ravel(v) for v in (s, c, w, h, r))).reshape(shape)

    def section(self, x, t):
        """Point(s) of the skin at station x, section parameter t -> (..., 3)."""
        x, t = np.broadcast_arrays(np.asarray(x, float), np.asarray(t, float))
        a = 2 * np.pi * np.mod(t, 1.0)
        s, c = np.sin(a), np.cos(a)
        up = c >= 0
        zm, w = self.z_mw(x), self.half_w(x)
        h = np.maximum(np.where(up, self.z_top(x) - zm, zm - self.z_bot(x)), 0.0)
        r = self._rho(x, np.abs(s), np.abs(c), up, w, h)
        return np.stack([x, w * s * r, zm + h * c * r], -1)

    def _solve(self, x, target, up, along):
        """Direction angle a in [0, pi / 2] (from the vertical) where the section reaches `target` (0..1 of the half axis `along` = 's' | 'c')."""
        w = self.half_w(x)
        zm = self.z_mw(x)
        h = np.maximum(np.where(up, self.z_top(x) - zm, zm - self.z_bot(x)), 1e-9)
        target = np.clip(target, 0.0, 1.0)
        if self._box is None and self.p_top is None:             # closed form of the super-ellipse
            n = np.where(up, self.n_top(x), self.n_bot(x))
            o = (1.0 - target ** n) ** (1.0 / n)
            return np.arctan2(target, o) if along == "s" else np.arctan2(o, target)
        lo, hi = np.zeros(np.shape(target)), np.full(np.shape(target), 0.5 * np.pi)
        for _ in range(34):
            mid = 0.5 * (lo + hi)
            s, c = np.sin(mid), np.cos(mid)
            v = (s if along == "s" else c) * self._rho(x, s, c, up, w, h)
            low = v < target if along == "s" else v > target
            lo, hi = np.where(low, mid, lo), np.where(low, hi, mid)
        return 0.5 * (lo + hi)

    def _angle_at_z(self, x, z):
        zm = self.z_mw(x)
        up = z >= zm
        h = np.maximum(np.where(up, self.z_top(x) - zm, zm - self.z_bot(x)), 1e-9)
        return up, self._solve(x, np.abs(z - zm) / h, up, "c")

    def side_y(self, x, z):
        """Half breadth |y| (m) of the skin at (x, z); 0 above the crown and below the keel."""
        x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
        up, a = self._angle_at_z(x, z)
        y = np.abs(self.section(x, np.where(up, a, np.pi - a) / (2 * np.pi))[..., 1])
        return np.where((z > self.z_top(x)) | (z < self.z_bot(x)), 0.0, y)

    def _z_at(self, x, y, up):
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        a = self._solve(x, np.abs(y) / np.maximum(self.half_w(x), 1e-9), np.full(x.shape, up), "s")
        t = np.where(up, a, np.pi - a) / (2 * np.pi)
        return self.section(x, np.where(y >= 0, t, 1.0 - t)), np.where(y >= 0, t, 1.0 - t)

    def top_z(self, x, y):
        """Height (m) of the upper skin at (x, y), |y| up to the half breadth (roof antennas, a high wing's root)."""
        return self._z_at(x, y, True)[0][..., 2]

    def bot_z(self, x, y):
        """Height (m) of the lower skin at (x, y)."""
        return self._z_at(x, y, False)[0][..., 2]

    def t_of(self, x, z, side=1):
        """Section parameter t of the skin point at (x, z) on a side."""
        x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
        up, a = self._angle_at_z(x, z)
        t = np.where(up, a, np.pi - a) / (2 * np.pi)
        return t if side > 0 else 1.0 - t

    def implicit(self, P):
        """Smooth field of points (..., 3): < 0 inside, > 0 outside, about metres near the skin.  Used to trim wings, struts and fins against the body."""
        P = np.asarray(P, float)
        eps = 1e-4 * (self.x1 - self.x0)
        x = np.clip(P[..., 0], self.x0 + (eps if self.ends[0] == "tip" else 0.0), self.x1 - (eps if self.ends[1] == "tip" else 0.0))
        zm = self.z_mw(x)
        up = P[..., 2] >= zm
        w = np.maximum(self.half_w(x), 1e-4)
        h = np.maximum(np.where(up, self.z_top(x) - zm, zm - self.z_bot(x)), 1e-4)
        s, c = np.abs(P[..., 1]) / w, np.abs(P[..., 2] - zm) / h
        R = np.hypot(s, c)
        d = np.where(R < 1e-9, 1.0, R)
        f = (R / self._rho(x, s / d, np.where(R < 1e-9, 1.0, c / d), up, w, h) - 1.0) * np.minimum(w, h)
        return np.maximum(f, np.maximum(self.x0 - P[..., 0], P[..., 0] - self.x1))

    # ---------------------------------------------------------------- points for fittings: (P, N), both (..., 3); N = outward unit normal
    def _at(self, x, t):
        x, t = np.broadcast_arrays(np.asarray(x, float), np.asarray(t, float))
        uv = np.stack([x.ravel(), t.ravel()], 1)
        return self.surf.P(uv).reshape(x.shape + (3,)), self.surf.N(uv).reshape(x.shape + (3,))

    def on_side(self, x, z, side=1):
        """Skin point and normal at (x, z) on a side."""
        return self._at(x, self.t_of(x, z, side))

    def on_top(self, x, y=0.0):
        """Skin point and normal on the upper skin at (x, y)."""
        return self._at(x, self._z_at(x, y, True)[1])

    def on_belly(self, x, y=0.0):
        """Skin point and normal on the lower skin at (x, y)."""
        return self._at(x, self._z_at(x, y, False)[1])

    def opening(self, name, outline, view="plan", side=1, h=0.015):
        """Opening for skin() from an Outline seen in a view: 'plan' (x, y), side = +1 upper skin, -1 lower (a wheel well); 'side' (x, z), side = +1 starboard, -1 port; 'front' (y, z), side = +1 rear
        half, -1 front half of the body.  -> Opening"""
        i, j, k = {"plan": (0, 1, 2), "side": (0, 2, 1), "front": (1, 2, 0)}[view]
        mid = 0.5 * (self.x0 + self.x1)

        def f(P):
            other = P[:, 2] - self.z_mw(P[:, 0]) if k == 2 else P[:, 1] if k == 1 else P[:, 0] - mid
            return np.maximum(outline.sdf(P[:, i], P[:, j]), 0.01 - side * other)
        return Opening(name, self.metric(f), h, {"outline": outline, "view": view, "side": side})

    # ---------------------------------------------------------------- meshes
    def stations(self, step=0.035, x0=None, x1=None):
        """Grid stations x0..x1 (default the whole body): `step` metres apart, dense at tip ends, creases included (step through kernel.grid_step)."""
        a, b = self.x0 if x0 is None else max(float(x0), self.x0), self.x1 if x1 is None else min(float(x1), self.x1)
        step = grid_step(step)
        # near a tip the stations are even in the angle in which the lines are regular: x = d^2 / (2 r)
        r = 6.0 * step

        def march(lo, hi, tip):
            """Distances from lo to hi, dense at lo when it is a tip."""
            if not tip:
                n = max(1, int(np.ceil((hi - lo) / step)))
                return np.linspace(lo, hi, n + 1)
            n = 14
            q = r * np.linspace(0, 1, n) ** 2 * 0.75
            q = q[q < (hi - lo) * 0.45]
            return np.r_[lo + q, march(lo + q[-1], hi, False)[1:]]
        cuts = [a] + [float(c) for c in self.creases if a + 1e-6 < c < b - 1e-6] + [b]
        out = []
        for i, (p, q) in enumerate(zip(cuts[:-1], cuts[1:])):
            t0, t1 = p <= self.x0 + 1e-9 and self.ends[0] == "tip", q >= self.x1 - 1e-9 and self.ends[1] == "tip"
            if t0 and t1:
                m = 0.5 * (p + q)
                s = np.r_[march(p, m, True), (p + q - march(p, m, True))[::-1][1:]]
            elif t1:
                s = (p + q - march(p, q, True))[::-1]
            else:
                s = march(p, q, t0)
            out.append(s if i == 0 else s[1:])
        return np.concatenate(out)

    def metric(self, f, near=0.35):
        """f(P) -> g(P, uv): f as a distance along the skin (Surf.metric) within `near` metres of its zero line, f itself further off (faster, the same sign)."""
        g0 = self.surf.metric(f)

        def g(P, uv):
            v = np.array(f(P), float)
            k = np.abs(v) < near
            if k.any():
                v[k] = g0(P[k], np.asarray(uv, float)[k])
            return v
        return g

    def skin(self, openings=(), step=0.08, around=None, x0=None, x1=None, sag=0.0006, imprints=()):
        """The skin between x0 and x1 with holes.
          openings   [Opening] or [(name, field)]: a field takes P (n, 3) -> (n,), negative inside; it is made metric here
          step, around   grid step along (m) and points around, to begin with (None: as many as the largest section needs for `sag`); sag = allowed bow of an edge from the surface (m): edges that bow more are split (tight corners, noses)
          imprints   [g(P, uv)]: lines cut into the triangles without parting them (a later seam or a clean crease)
        -> {'skin': Mesh, <opening name>: Mesh or None}.  Every piece comes from one refined grid: the pieces share their rim vertices and normals, so a pane
        made of its piece fits without a gap.  Meshes keep .UV = (x, t) for later cuts with lib.surf.  The caller chooses the material (livery_side)."""
        ops = [o if isinstance(o, Opening) else Opening(o[0], self.metric(o[1])) for o in openings]
        xs = self.stations(step, x0, x1)
        if around is None:
            R = float(np.max(np.maximum(self.half_w(xs), 0.5 * (self.z_top(xs) - self.z_bot(xs)))))
            around = int(np.clip(np.ceil(np.pi / np.arccos(1 - 0.8 * sag / max(R, 0.02))), 48, 240))
        ts = np.linspace(0, 1, grid_count(around) + 1)
        k = 1.0 if grid_step(1.0) == 1.0 else 1.6
        fields = [(o.g, o.h * k) for o in ops] + [(g, 0.02 * k) for g in imprints]
        out = {o.name: [] for o in ops}
        out["skin"] = []
        for a, b, ns in self._segments:
            u = xs[(xs >= a - 1e-9) & (xs <= b + 1e-9)]
            if len(u) < 2:
                continue
            # both sides of a crease are refined and cut with the same surface, so they meet vertex for vertex; only the normals are one-sided
            m = refine(self.surf, full_grid(self.surf, u, ts), fields, levels=6 if k == 1.0 else 5, sag=sag * k * k, sag_levels=2, poles=[q[0] for q in self.surf.poles])
            for g in imprints:
                m = imprint(self.surf, m, g)
            for o in ops:
                p, m = cut(self.surf, m, o.g)
                if p is not None and p.nf:
                    out[o.name].append(ns.finish(sound(p)))
                if m is None:
                    break
            if m is not None and m.nf:
                out["skin"].append(ns.finish(sound(m)))
        return {k_: (Mesh.merge(v) if v else None) for k_, v in out.items()}

    def finish(self, m, lift=0.0):
        """Positions and normals of a piece from its (x, t), one-sided at the creases; lift = offset along the normal (m)."""
        return self.surf.finish(m, lift)

    def patch(self, x0, x1, z0, z1, side, pad=0.03, step=0.02, lift=0.0):
        """A separate piece of the skin over the side-view box x0..x1, z0..z1 (+ pad), raised by lift (m): a flush panel, hatch or plate to be cut with
        lib.surf.cut.  -> Mesh with UV."""
        a, b = max(x0 - pad, self.x0), min(x1 + pad, self.x1)
        xs = np.linspace(a, b, 9)
        ts = np.concatenate([self.t_of(xs, np.clip(q, self.z_bot(xs) + 1e-3, self.z_top(xs) - 1e-3), side) for q in (z0 - pad, z1 + pad)])
        lo, hi = (0.0, 0.5) if side > 0 else (0.5, 1.0)
        t0, t1 = max(ts.min() - 0.004, lo), min(ts.max() + 0.004, hi)
        d = grid_step(step)
        girth = np.linalg.norm(np.diff(self.section(np.full(40, 0.5 * (a + b)), np.linspace(t0, t1, 40)), axis=0), axis=1).sum()
        m = self.surf.grid(np.linspace(a, b, max(3, int(np.ceil((b - a) / d)) + 1)), np.linspace(t0, t1, max(3, int(np.ceil(girth / d)) + 1)))
        return self.surf.finish(m, lift) if lift else m

    def cap(self, end, recess=0.0):
        """Flat bulkhead over an 'open' end: end = 0 (front) or 1 (rear), set back by recess (m) inside the tube.  -> Mesh, normal outward."""
        x = self.x1 - recess if end else self.x0 + recess
        n = grid_count(96)
        ring = self.section(np.full(n, x), np.arange(n) / n)
        return planar_cap(ring, (1.0 if end else -1.0, 0.0, 0.0))

    def reveal(self, piece, depth=0.03, lead=0.0, hole=True):
        """Inward wall along the rim of a piece returned by skin(): depth (m), lead = rolled edge (m).  hole = True: the wall of the hole the piece came from (wheel
        well, inlet), seen from the opening; False: the edge of the piece itself (a door panel), seen from outside it.  -> Mesh or None."""
        return wall(piece, depth, 0.0 if hole else lead, hole)
