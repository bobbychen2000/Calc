"""
Parametric-surface toolkit of the SF50 model (OD5 round, 2026-12-22): every skin is an analytic function P(u, v); meshes are
refined and cut IN PARAMETER SPACE and their positions and normals are then evaluated from the function.  So

  * a cut (window, door, paint edge, seam) is a line on the smooth surface, never a chord of a coarse grid;
  * both sides of a cut hold the same (u, v), hence the same point and the same normal: paint edges are crack-free and the
    highlight runs through them;
  * normals are the surface's own (central differences of P), not averages of facets: no zebra breaks;
  * thin features (a 3 mm seam, an 8 mm pin-stripe) cannot fall between grid vertices: the mesh is refined along them first.

Surf          one analytic patch: P(uv), N(uv), grid(us, vs)
Surf.metric   a field f(P) divided by its surface gradient: ~ distance along the surface in metres
refine        split edges near the zero sets of fields (conforming 1 -> 2 / 3 / 4 split), and long edges of curved areas
cut / regions / imprint   split a mesh along a zero set; paint a mesh by a list of (name, field)
rounded_and   intersection of two half-planes with an exact corner radius
Fillet        concave fairing between a wing-like contour and the fuselage skin (wing root, V-tail root)
"""
from __future__ import annotations
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator

from sf50_kernel import Mesh, boundary_loops

BIG = 10.0


def unit(a):
    n = np.linalg.norm(a, axis=-1, keepdims=True)
    return a / np.where(n < 1e-300, 1.0, n)


class Surf:
    """fn(uv (n, 2)) -> P (n, 3).  sign: +1 if (dP/du x dP/dv) points outward, -1 otherwise.  du, dv: difference steps."""

    def __init__(self, fn, sign=1.0, du=2e-4, dv=2e-4, ulim=None, vlim=None, pole_normal=None):
        self.fn, self.sign, self.du, self.dv = fn, float(sign), du, dv
        self.ulim, self.vlim, self.pole_normal = ulim, vlim, pole_normal

    def P(self, uv):
        return self.fn(np.asarray(uv, float))

    def _d(self, uv, k, h, lim):
        a, b = uv.copy(), uv.copy()
        a[:, k] += h
        b[:, k] -= h
        if lim is not None:
            a[:, k] = np.minimum(a[:, k], lim[1])
            b[:, k] = np.maximum(b[:, k], lim[0])
        w = (a[:, k] - b[:, k])[:, None]
        return a, b, np.where(np.abs(w) < 1e-15, 1.0, w)

    def frame(self, uv):
        uv = np.asarray(uv, float)
        a, b, w = self._d(uv, 0, self.du, self.ulim)
        Pu = (self.P(a) - self.P(b)) / w
        a, b, w = self._d(uv, 1, self.dv, self.vlim)
        Pv = (self.P(a) - self.P(b)) / w
        return Pu, Pv

    def N(self, uv):
        Pu, Pv = self.frame(uv)
        n = np.cross(Pu, Pv) * self.sign
        L = np.linalg.norm(n, axis=1)
        bad = L < 1e-9 * np.maximum(np.linalg.norm(Pu, axis=1) * np.linalg.norm(Pv, axis=1), 1e-12) + 1e-14
        out = unit(n)
        if bad.any():
            # degenerate point (a pole): the mean of the normals just beside it
            q = np.asarray(uv, float)[bad]
            if self.pole_normal is not None:
                out[bad] = self.pole_normal
            else:
                acc = np.zeros((bad.sum(), 3))
                for k, h in ((0, 20 * self.du), (0, -20 * self.du)):
                    r = q.copy()
                    r[:, k] = np.clip(r[:, k] + h, *(self.ulim or (-1e9, 1e9)))
                    A, B = self.frame(r)
                    acc += unit(np.cross(A, B) * self.sign)
                out[bad] = unit(acc)
        return out

    def finish(self, m, lift=0.0):
        """Positions and normals of m from its (u, v) (lift: offset along the normal, m)."""
        if m is None or m.nf == 0:
            return m
        N = self.N(m.UV)
        return Mesh(self.P(m.UV) + (lift * N if lift else 0.0), m.F, N, m.UV)

    def grid(self, us, vs):
        us, vs = np.asarray(us, float), np.asarray(vs, float)
        U, V = np.meshgrid(us, vs, indexing="ij")
        uv = np.stack([U.ravel(), V.ravel()], 1)
        nu, nv = len(us), len(vs)
        i, j = np.meshgrid(np.arange(nu - 1), np.arange(nv - 1), indexing="ij")
        a = (i * nv + j).ravel()
        b, c, d = a + nv, a + nv + 1, a + 1
        P = self.P(uv)
        # split every quad along its shorter diagonal
        d1 = np.linalg.norm(P[a] - P[c], axis=1)
        d2 = np.linalg.norm(P[b] - P[d], axis=1)
        s = (d1 <= d2)[:, None]
        F = np.vstack([np.where(s, np.stack([a, b, c], 1), np.stack([a, b, d], 1)),
                       np.where(s, np.stack([a, c, d], 1), np.stack([b, c, d], 1))])
        if self.sign < 0:
            F = F[:, ::-1]
        e = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1)
        F = F[e > 1e-12]
        return Mesh(P, F, self.N(uv), uv)

    def metric(self, f, floor=1e-3):
        """f(P) -> g(P, uv) ~ signed distance along this surface to f = 0 (f over its surface gradient)."""
        def g(P, uv):
            uv = np.asarray(uv, float)
            f0 = f(P)
            a, b, w = self._d(uv, 0, self.du, self.ulim)
            Pa, Pb = self.P(a), self.P(b)
            Pu, fu, h_u = (Pa - Pb) / w, (f(Pa) - f(Pb)) / w[:, 0], w[:, 0]
            a, b, w = self._d(uv, 1, self.dv, self.vlim)
            Pa, Pb = self.P(a), self.P(b)
            Pv, fv, h_v = (Pa - Pb) / w, (f(Pa) - f(Pb)) / w[:, 0], w[:, 0]
            # a field with a jump (BIG outside its validity) divided by the "gradient" across the jump came out near 0: a stray 33 mm piece
            # of panel line stood on the nose where the parachute cover's field starts.  A step is no slope: such points keep the plain value
            fu, fv = np.where(np.abs(fu * h_u) > 0.5, 0.0, fu), np.where(np.abs(fv * h_v) > 0.5, 0.0, fv)
            E, F_, G_ = np.sum(Pu * Pu, 1), np.sum(Pu * Pv, 1), np.sum(Pv * Pv, 1)
            D = np.maximum(E * G_ - F_ * F_, 1e-18)
            g2 = (G_ * fu * fu - 2 * F_ * fu * fv + E * fv * fv) / D
            return f0 / np.sqrt(np.maximum(g2, floor))
        return g


def plain(f):
    """A field of P alone in the (P, uv) signature."""
    return lambda P, uv: f(P)


# ------------------------------------------------------------------------------------------------ refinement
def _edges(F):
    A = F.reshape(-1)
    B = F[:, [1, 2, 0]].reshape(-1)
    lo, hi = np.minimum(A, B), np.maximum(A, B)
    n = int(hi.max()) + 1
    _, first, inv = np.unique(lo.astype(np.int64) * n + hi, return_index=True, return_inverse=True)
    return lo[first], hi[first], inv.ravel()


def split_edges(UV, F, on, eid, ea, eb):
    """Conforming split of the marked edges at their parameter midpoints -> (UV, F, index of the new vertices)."""
    idx = np.full(len(ea), -1, np.int64)
    k = np.nonzero(on)[0]
    idx[k] = len(UV) + np.arange(len(k))
    UV2 = np.vstack([UV, 0.5 * (UV[ea[k]] + UV[eb[k]])])
    M = idx[eid].reshape(-1, 3)
    S = M >= 0
    pat = S[:, 0] * 1 + S[:, 1] * 2 + S[:, 2] * 4
    out = [F[pat == 0]]
    for r in range(3):
        q = pat == (1 << r)
        if q.any():
            a, b, c, m = F[q, r], F[q, (r + 1) % 3], F[q, (r + 2) % 3], M[q, r]
            out += [np.stack([a, m, c], 1), np.stack([m, b, c], 1)]
        q = pat == ((1 << r) | (1 << ((r + 1) % 3)))
        if q.any():
            a, b, c = F[q, r], F[q, (r + 1) % 3], F[q, (r + 2) % 3]
            m0, m1 = M[q, r], M[q, (r + 1) % 3]
            out += [np.stack([m0, b, m1], 1), np.stack([a, m0, m1], 1), np.stack([a, m1, c], 1)]
    q = pat == 7
    if q.any():
        a, b, c = F[q, 0], F[q, 1], F[q, 2]
        m0, m1, m2 = M[q, 0], M[q, 1], M[q, 2]
        out += [np.stack([a, m0, m2], 1), np.stack([m0, b, m1], 1), np.stack([m2, m1, c], 1), np.stack([m0, m1, m2], 1)]
    return UV2, np.vstack(out)


def refine(surf, m, fields=(), levels=7, sag=None, sag_levels=3):
    """fields: [(g(P, uv), h)]: edges that cross or graze the zero set of g are split until shorter than h (m).
    sag: also split edges whose curve bows more than sag (m) from the chord (tested at the parameter midpoint)."""
    UV, F = m.UV, m.F
    P = surf.P(UV)
    vals = [g(P, UV) for g, _ in fields]
    for lv in range(levels):
        ea, eb, eid = _edges(F)
        L = np.linalg.norm(P[ea] - P[eb], axis=1)
        on = np.zeros(len(ea), bool)
        for (g, h), v in zip(fields, vals):
            fa, fb = v[ea], v[eb]
            on |= (L > h) & (((fa < 0) != (fb < 0)) | (np.minimum(np.abs(fa), np.abs(fb)) < 0.55 * L))
        if sag is not None and lv < sag_levels:
            mid = surf.P(0.5 * (UV[ea] + UV[eb]))
            on |= np.linalg.norm(mid - 0.5 * (P[ea] + P[eb]), axis=1) > sag
        if not on.any():
            break
        n0 = len(UV)
        UV, F = split_edges(UV, F, on, eid, ea, eb)
        Pn = surf.P(UV[n0:])
        vals = [np.concatenate([v, g(Pn, UV[n0:])]) for (g, _), v in zip(fields, vals)]
        P = np.vstack([P, Pn])
    return Mesh(P, F, surf.N(UV), UV)


# ------------------------------------------------------------------------------------------------ cutting
def _compact(V, N, UV, F):
    used = np.unique(F)
    re = np.full(len(V), -1, np.int64)
    re[used] = np.arange(len(used))
    return Mesh(V[used], re[F], N[used], UV[used])


def imprint(surf, m, g):
    """Insert the line g = 0 into m (vertices and edges along it) without separating it.  A band |g| < w / 2 cut afterwards is
    then continuous whatever its width: every edge that crosses it has a vertex on its centre line."""
    r = cut(surf, m, g, joined=True)
    return r


def cut(surf, m, g, joined=False):
    """Split m along g = 0 -> (part with g < 0 | None, part with g >= 0 | None); the cut points lie on the surface."""
    if m is None or m.nf == 0:
        return m if joined else (None, None)
    # the cut points are evaluated on the surface itself, so a mesh that has been lifted off it (Surf.finish(m, lift)) must be cut before the lift: cut
    # after it, the cabin door's inner skin had its cut vertices on the outer one and showed through it as hairlines round the window
    q = np.linspace(0, len(m.V) - 1, min(len(m.V), 40)).astype(int)
    if np.abs(surf.P(m.UV[q]) - m.V[q]).max() > 2e-4:
        raise ValueError("cut(): the mesh does not lie on the surface it is cut on (lifted before the cut?)")
    f = g(m.V, m.UV)
    if joined and ((f < 0).all() or (f >= 0).all()):
        return m
    if not (f < 0).any():
        return None, m
    if not (f >= 0).any():
        return m, None
    UV, F = m.UV, m.F
    ea, eb, eid = _edges(F)
    fa, fb = f[ea], f[eb]
    # a vertex within 3 % of its shortest cut edge counts as on the line (no slivers)
    cr = (fa < 0) != (fb < 0)
    t = np.zeros(len(ea))
    t[cr] = fa[cr] / (fa[cr] - fb[cr])
    # one regula-falsi step on the true field: the line is exact even where the field bends inside an edge
    k = np.nonzero(cr)[0]
    q = UV[ea[k]] * (1 - t[k])[:, None] + UV[eb[k]] * t[k][:, None]
    fq = g(surf.P(q), q)
    ta, tb = np.zeros(len(k)), np.ones(len(k))
    va, vb = fa[k].copy(), fb[k].copy()
    same = (fq < 0) == (va < 0)
    ta, va = np.where(same, t[k], ta), np.where(same, fq, va)
    tb, vb = np.where(same, tb, t[k]), np.where(same, vb, fq)
    den = np.where(np.abs(va - vb) < 1e-15, 1.0, va - vb)
    t2 = np.clip(ta + (tb - ta) * np.where(np.abs(va - vb) < 1e-15, 0.5, va / den), 0.02, 0.98)
    q = UV[ea[k]] * (1 - t2)[:, None] + UV[eb[k]] * t2[:, None]
    idx = np.full(len(ea), -1, np.int64)
    idx[k] = len(UV) + np.arange(len(k))
    V2 = np.vstack([m.V, surf.P(q)])
    N2 = np.vstack([m.N, surf.N(q)])
    UV2 = np.vstack([UV, q])
    M = idx[eid].reshape(-1, 3)
    neg = f[F] < 0
    cnt = neg.sum(1)
    A, B = [F[cnt == 3]], [F[cnt == 0]]
    for r in range(3):
        for want, one, two in ((1, A, B), (2, B, A)):      # the lone vertex r is negative (cnt 1) / positive (cnt 2)
            lone = neg[:, r] if want == 1 else ~neg[:, r]
            s = (cnt == want) & lone
            if not s.any():
                continue
            a, b, c = F[s, r], F[s, (r + 1) % 3], F[s, (r + 2) % 3]
            mab, mca = M[s, r], M[s, (r + 2) % 3]
            one.append(np.stack([a, mab, mca], 1))
            d1 = np.linalg.norm(V2[mab] - V2[c], axis=1)
            d2 = np.linalg.norm(V2[b] - V2[mca], axis=1)
            u = (d1 <= d2)[:, None]
            two.append(np.where(u, np.stack([mab, b, c], 1), np.stack([mab, b, mca], 1)))
            two.append(np.where(u, np.stack([mab, c, mca], 1), np.stack([b, c, mca], 1)))
    if joined:
        return _compact(V2, N2, UV2, np.vstack(A + B))
    return _compact(V2, N2, UV2, np.vstack(A)), _compact(V2, N2, UV2, np.vstack(B))


def regions(surf, m, rules, base):
    """rules: [(name, g)] in order of precedence: the part with g < 0 becomes `name`; the remainder `base`.  -> {name: Mesh}"""
    out = {}
    for name, g in rules:
        a, m = cut(surf, m, g)
        if a is not None:
            out.setdefault(name, []).append(a)
        if m is None:
            break
    if m is not None and m.nf:
        out.setdefault(base, []).append(m)
    return {k: Mesh.merge(v) for k, v in out.items()}


def rounded_and(a, b, r):
    """max(a, b) of two signed distances (negative inside) whose corner is a circle of radius r."""
    u, v = np.maximum(a + r, 0.0), np.maximum(b + r, 0.0)
    return np.where((a > -r) & (b > -r), np.hypot(u, v) - r, np.maximum(a, b))


def rim(m, depth, keep=None, lead=0.0, along=None):
    """Inward wall along the boundary loops of m (a door edge, a window reveal).  keep(V (n,3)) -> bool per loop; lead: a
    small rolled edge (m) before the wall drops, so that the edge catches the light; along(V (n,3)) -> bool per point: only those stretches of the loops."""
    out = []
    for loop in boundary_loops(m):
        if len(loop) < 6 or (keep is not None and not keep(m.V[loop])):
            continue
        V, N = m.V[loop], m.N[loop]
        rows = [V]
        nxt = np.roll(V, -1, 0) - np.roll(V, 1, 0)
        side = unit(np.cross(nxt, N))                   # in-surface, across the edge
        c = V.mean(0)
        if np.mean(np.sum(side * (V - c), 1)) < 0:
            side = -side
        if lead:
            for a in (np.pi / 6, np.pi / 3, np.pi / 2):
                rows.append(V + side * lead * np.sin(a) - N * lead * (1 - np.cos(a)))
        rows.append(rows[-1] - N * depth)
        R = np.array(rows)
        k, n = len(R), len(V)
        i, j = np.meshgrid(np.arange(k - 1), np.arange(n), indexing="ij")
        a = (i * n + j).ravel()
        b = (i * n + (j + 1) % n).ravel()
        F = np.vstack([np.stack([a, b, b + n], 1), np.stack([a, b + n, a + n], 1)])
        VV = R.reshape(-1, 3)
        # crease-split normals: the wall is flat-shaded across its depth, smooth along the edge
        P0, P1 = R[:-1].reshape(-1, 3), R[1:].reshape(-1, 3)
        Nw = np.repeat(side[None], k - 1, 0).reshape(-1, 3)
        W = np.vstack([P0, P1])
        NN = np.vstack([Nw, Nw])
        q = (k - 1) * n
        a = np.arange(q)
        b = (i * n + (j + 1) % n).ravel()
        F = np.vstack([np.stack([a, b, b + q], 1), np.stack([a, b + q, a + q], 1)])
        fnrm = np.cross(W[F[:, 1]] - W[F[:, 0]], W[F[:, 2]] - W[F[:, 0]])
        if np.mean(np.sum(fnrm * NN[F[:, 0]], 1)) < 0:
            F = F[:, ::-1]
        if along is not None:
            on = along(V)
            F = F[on[F % n].all(1)]
            if not len(F):
                continue
        out.append(Mesh(W, F, NN))
        del VV
    return Mesh.merge(out) if out else None


# ------------------------------------------------------------------------------------------------ fillets
class Fillet:
    """Concave fairing between a contour on a lifting surface (the foot line) and the fuselage skin (the top line).

    foot  (n, 3) points on the lifting surface;  tf (n, 3) unit tangents there, along the surface toward the fuselage
    top   (n, 3) points on the fuselage skin;    tt (n, 3) unit tangents there, along the skin toward the lifting surface
    The surface is the cubic Bezier foot -> top with those end tangents: tangent-continuous at both edges."""

    def __init__(self, foot, tf, top, tt, k_foot=0.55, k_top=0.55, closed=False, sign=1.0):
        L = np.linalg.norm(top - foot, axis=1)[:, None]
        P1, P2 = foot + tf * L * k_foot, top + tt * L * k_top
        mid = 0.5 * (foot + top)
        c = np.r_[0, np.cumsum(np.linalg.norm(np.diff(mid, axis=0), axis=1))]
        self.c = c / c[-1]
        self.length = float(c[-1])
        self.closed = closed
        self.ctrl = [self.curve(A, k == 0) for k, A in enumerate((foot, P1, P2, top))]
        self.surf = Surf(self._fn, sign=sign, du=2e-4, dv=2e-3, ulim=None if closed else (0, 1), vlim=(0, 1))

    def curve(self, A, corners=False):
        """A control curve through the points A (one per self.c).  closed: the last point is the first one again and the curve runs on over the join with one
        slope and one curvature (an open one has another slope on either side of it, and the light showed that as a crease); corners: keep the corners of A."""
        if not self.closed:
            return PchipInterpolator(self.c, A)
        k = 8
        return (PchipInterpolator if corners else CubicSpline)(np.r_[self.c[-1 - k:-1] - 1, self.c, self.c[1:k + 1] + 1], np.vstack([A[-1 - k:-1], A, A[1:k + 1]]))

    def _fn(self, uv):
        A, B, C, D = (f(uv[:, 0] if self.closed else np.clip(uv[:, 0], 0, 1)) for f in self.ctrl)
        v = np.clip(uv[:, 1], 0, 1)[:, None]
        w = 1 - v
        return w ** 3 * A + 3 * w * w * v * B + 3 * w * v * v * C + v ** 3 * D

    def orient(self, uv, outward):
        """Set the sign so that the normal at uv points along `outward`."""
        if np.dot(self.surf.N(np.array([uv], float))[0], outward) < 0:
            self.surf.sign *= -1
        return self


def march_to(implicit, Q, d, s0, s1, n=60, it=50):
    """First crossing of implicit = 0 from the outside (implicit > 0 at s0) along Q + s d, s0 -> s1 (vectorised)."""
    s = np.linspace(s0, s1, n)
    F = np.array([implicit(Q + si * d) for si in s])          # (n, m)
    ins = F < 0
    hit = ins.any(0)
    k = np.argmax(ins, 0)
    k = np.where(hit, np.maximum(k, 1), 1)
    a, b = s[k - 1].copy(), s[k].copy()
    for _ in range(it):
        mid = 0.5 * (a + b)
        f = implicit(Q + mid[:, None] * d)
        inside = f < 0
        b = np.where(inside, mid, b)
        a = np.where(inside, a, mid)
    return np.where(hit[:, None], Q + (0.5 * (a + b))[:, None] * d, np.nan), hit


def ribbon(P, N, w, lift=0.0006, side=None):
    """Flat strip of width w (scalar or per point) along a polyline P with surface normals N."""
    P, N = np.asarray(P, float), unit(np.asarray(N, float))
    T = unit(np.gradient(P, axis=0))
    S = unit(np.cross(N, T))
    h = (np.asarray(w, float) * 0.5 * np.ones(len(P)))[:, None]
    V = np.vstack([P - S * h, P + S * h]) + np.vstack([N, N]) * lift
    n = len(P)
    i = np.arange(n - 1)
    F = np.vstack([np.stack([i, i + 1, i + n + 1], 1), np.stack([i, i + n + 1, i + n], 1)])
    m = Mesh(V, F, np.vstack([N, N]))
    fnrm = m.face_normals()
    if np.mean(np.sum(fnrm * N[np.minimum(F[:, 0], n - 1)], 1)) < 0:
        m = Mesh(V, F[:, ::-1], np.vstack([N, N]))
    return m
