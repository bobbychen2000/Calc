"""
Fittings and surface lines (package A2; seeds: sf50_wing.py:647, :673-733, sf50_interior.py:20-120).  Any axes: a fitting is placed by a skin point p and its outward normal n (Body.on_side ...,
Wing.on_skin ...); `aft` = the direction it streams toward.  Everything returns a Bag.  Put small ones (wicks, vanes, whips, steps) in a part with detail=True: 'details_small'.

The first section holds the shapes the other kits of A2 are made of (rev, rod, tube, arm, plate, rbox, mound).  They count their own segments (chord error SEG_TOL), keep creases sharp and never guess
an orientation: outside follows from the order of the points.  They ignore the kernel's PC12_RES doubling, so that a kit stays inside its triangle budget (design 4.3).
"""
from __future__ import annotations
import numpy as np

from .kernel import Bag, Mesh, Outline, fast, planar_cap
from .surf import Surf, unit

A = lambda *v: np.asarray(v[0] if len(v) == 1 else v, float)
SEG_TOL = 2.4e-4                 # chord error of round shapes, m: the geometric error of level 0 (design 4.1); a fast build takes four times that


# ------------------------------------------------------------------------------------------------ shapes
def nseg(r, lo=8, hi=96, tol=None):
    """Segments of a full circle of radius r (m) at the chord error SEG_TOL, even, between lo and hi (a fast build: hi / 2)."""
    t = (tol or SEG_TOL) * (4.0 if fast() else 1.0)
    n = np.pi / np.arccos(np.clip(1.0 - t / max(float(r), 2 * t), -1.0, 0.999999))
    return int(2 * round(np.clip(n, lo, max(lo, hi / 2 if fast() else hi)) / 2))


def u1(v):
    """v as a unit vector."""
    v = A(v)
    return v / max(float(np.linalg.norm(v)), 1e-12)


def axes_of(n, aft=(1.0, 0.0, 0.0)):
    """(a, l, n): right-handed unit axes of a fitting on a skin with normal n: a = `aft` laid into the skin, l = n x a."""
    n = u1(n)
    a = A(aft) - np.dot(A(aft), n) * n
    if np.linalg.norm(a) < 1e-6:
        a = np.cross([0.0, 1.0, 0.0], n) if abs(n[1]) < 0.9 else np.cross([0.0, 0.0, 1.0], n)
    a = u1(a)
    return a, np.cross(n, a), n


def ring_axes(axis, up=(0.0, 0.0, 1.0)):
    """(e1, e2) with e1 x e2 = axis; e1 = `up` as far as it is square to the axis."""
    a = u1(axis)
    e1 = A(up) - np.dot(A(up), a) * a
    if np.linalg.norm(e1) < 1e-6:
        e1 = np.cross(a, [0.0, 1.0, 0.0]) if abs(a[1]) < 0.9 else np.cross(a, [1.0, 0.0, 0.0])
    e1 = u1(e1)
    return e1, np.cross(a, e1)


def _runs(p, crease, closed=False):
    """Split a polyline (n, 2) at corners sharper than `crease` degrees -> [index array]."""
    n = len(p)
    d = np.diff(np.vstack([p, p[:1]]) if closed else p, axis=0)
    ang = np.unwrap(np.arctan2(d[:, 1], d[:, 0]))
    if closed:
        turn = np.abs((np.roll(ang, 1) - ang + np.pi) % (2 * np.pi) - np.pi)          # at vertex k, between edges k-1 and k
        c = np.nonzero(turn > np.radians(crease))[0]
        if len(c) == 0:
            return [np.r_[np.arange(n), 0]], True
        return [np.arange(a, (b if b > a else b + n) + 1) % n for a, b in zip(c, np.roll(c, -1))], False
    turn = np.abs(np.diff(ang))
    c = np.r_[0, np.nonzero(turn > np.radians(crease))[0] + 1, n - 1]
    return [np.arange(a, b + 1) for a, b in zip(c[:-1], c[1:])], False


def _tangents(q, wrap=False):
    d = np.diff(q, axis=0)
    L = np.linalg.norm(d, axis=1, keepdims=True)
    e = d / np.maximum(L, 1e-12)
    t = np.zeros_like(q)
    t[:-1] += e / np.maximum(L, 1e-9)                               # the shorter neighbour counts more: exact on circles with uneven steps
    t[1:] += e / np.maximum(L, 1e-9)
    if wrap:
        t[0] = t[-1] = t[0] + t[-1]
    elif len(q) > 2:                                                 # ends: reflect the inner tangent about the chord (second order)
        a, b = unit(t[1:2])[0], unit(t[-2:-1])[0]
        t[0], t[-1] = 2 * np.dot(a, e[0]) * e[0] - a, 2 * np.dot(b, e[-1]) * e[-1] - b
    return unit(t)


def rev(prof, c, axis, n=None, crease=32.0, closed=False):
    """Surface of revolution about `axis` through c.  prof = [(s along the axis, radius)]; the outside is on the LEFT of the direction of travel with s to the right and the
    radius up: a shaft is listed toward +s, a bore toward -s.  Corners sharper than `crease` degrees stay sharp; closed = the profile is a ring."""
    p = A(prof)
    p = p[np.r_[True, np.linalg.norm(np.diff(p, axis=0), axis=1) > 1e-9]]
    n = n or nseg(np.abs(p[:, 1]).max())
    a = u1(axis)
    e1, e2 = ring_axes(a)
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    er = np.cos(th)[:, None] * e1 + np.sin(th)[:, None] * e2
    V, N, F, off = [], [], [], 0
    runs, wrap = _runs(p, crease, closed)
    for ix in runs:
        q = p[ix]
        t = _tangents(q, wrap)
        k = len(q)
        V.append((A(c) + q[:, 0, None, None] * a + q[:, 1, None, None] * er[None]).reshape(-1, 3))
        N.append((-t[:, 1, None, None] * a + t[:, 0, None, None] * er[None]).reshape(-1, 3))
        i, j = np.meshgrid(np.arange(k - 1), np.arange(n), indexing="ij")
        aa, dd = (i * n + j).ravel(), (i * n + (j + 1) % n).ravel()
        bb, cc = aa + n, dd + n
        r0, r1 = q[i.ravel(), 1] > 1e-7, q[i.ravel() + 1, 1] > 1e-7
        F += [np.stack([aa, dd, cc], 1)[r0] + off, np.stack([aa, cc, bb], 1)[r1] + off]
        off += k * n
    return Mesh(np.vstack(V), np.vstack(F), np.vstack(N))


def rod(p0, p1, r, r1=None, cap=True, edge=None, n=None):
    """Round bar from p0 to p1, radius r (r1 at p1), with bevelled ends of `edge` metres (default 8 % of r, at most 1.5 mm; 0 = sharp).  cap False = open."""
    p0, p1 = A(p0), A(p1)
    L = float(np.linalg.norm(p1 - p0))
    r1 = r if r1 is None else r1
    if not cap:
        return rev([(0, r), (L, r1)], p0, p1 - p0, n)
    e = min(0.0015, 0.08 * min(r, r1)) if edge is None else edge
    e = min(e, 0.3 * L)
    pr = [(0, 0), (0, r - e), (e, r), (L - e, r1), (L, r1 - e), (L, 0)] if e > 2e-4 else [(0, 0), (0, r), (L, r1), (L, 0)]
    return rev(pr, p0, p1 - p0, n or nseg(max(r, r1)))


def smooth_path(P, n=8):
    """Catmull-Rom path through points P (k, 3), n points per piece."""
    P = A(P)
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(Q) - 2):
        t = np.linspace(0, 1, n, endpoint=i == len(Q) - 3)[:, None]
        a, b, c, d = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack(out)


def bent_path(P, r, n=6):
    """Polyline through P (k, 3) with its corners rounded to radius r (one number or one per corner): the axis of a bent tube."""
    P = A(P)
    out = [P[0]]
    for i in range(1, len(P) - 1):
        a, b = u1(P[i - 1] - P[i]), u1(P[i + 1] - P[i])
        ang = np.arccos(np.clip(a @ b, -1, 1))
        if np.pi - ang < 0.02:
            out.append(P[i])
            continue
        R = r[i - 1] if np.ndim(r) else r
        d = min(R / np.tan(ang / 2), 0.49 * np.linalg.norm(P[i - 1] - P[i]), 0.49 * np.linalg.norm(P[i + 1] - P[i]))
        R = d * np.tan(ang / 2)
        ce = P[i] + u1(a + b) * R / np.sin(ang / 2)
        u = u1(P[i] + a * d - ce)
        w = u1((P[i] + b * d - ce) - ((P[i] + b * d - ce) @ u) * u)
        for q in np.linspace(0, np.pi - ang, max(3, int(np.ceil(n * (np.pi - ang) / (np.pi / 2))) + 1)):
            out.append(ce + R * (np.cos(q) * u + np.sin(q) * w))
    return np.vstack(out + [P[-1]])


def _transport(path, start=None):
    T = unit(np.gradient(path, axis=0)) if len(path) > 2 else np.repeat(u1(path[-1] - path[0])[None], len(path), 0)
    f = A(start) if start is not None else (A(0, 0, 1.0) if abs(T[0, 2]) < 0.9 else A(1.0, 0, 0))
    f = u1(f - (f @ T[0]) * T[0])
    fs = [f]
    for k in range(1, len(path)):
        f = fs[-1] - (fs[-1] @ T[k]) * T[k]
        fs.append(u1(f))
    return T, A(fs)


def tube(path, r, n=None, cap="flat"):
    """Round tube along a path (k, 3); r = radius or one per point; cap 'flat' | 'round' | None."""
    path = A(path)
    r = np.broadcast_to(np.asarray(r, float), (len(path),))
    T, f = _transport(path)
    g = np.cross(T, f)
    n = n or nseg(r.max(), hi=48)
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    er = np.cos(th)[None, :, None] * f[:, None] + np.sin(th)[None, :, None] * g[:, None]
    P = path[:, None] + r[:, None, None] * er
    N = er
    if cap == "round":
        for sg, k in ((-1, 0), (1, -1)):
            m = 3 if r.max() < 0.01 else 4
            a = np.linspace(0, np.pi / 2, m + 1)[1:]
            rows = path[k] + r[k] * (np.cos(a)[:, None, None] * er[k][None] + sg * np.sin(a)[:, None, None] * T[k])
            nr = np.cos(a)[:, None, None] * er[k][None] + sg * np.sin(a)[:, None, None] * T[k]
            P, N = (np.vstack([rows[::-1], P]), np.vstack([nr[::-1], N])) if sg < 0 else (np.vstack([P, rows]), np.vstack([N, nr]))
    out = [_grid(P, N)]
    if cap == "flat":
        out += [fan(P[0], -T[0]), fan(P[-1], T[-1])]
    return Mesh.merge(out)


def _grid(P, N, closed=True):
    """Triangles of a (k, n) grid whose normals N are known (closed in n); the winding follows N."""
    k, n = P.shape[:2]
    i, j = np.meshgrid(np.arange(k - 1), np.arange(n if closed else n - 1), indexing="ij")
    a, d = (i * n + j).ravel(), (i * n + (j + 1) % n).ravel()
    b, c = a + n, d + n
    V, NN = P.reshape(-1, 3), N.reshape(-1, 3)
    s = (np.linalg.norm(V[a] - V[c], axis=1) <= np.linalg.norm(V[b] - V[d], axis=1))[:, None]
    F = np.vstack([np.where(s, np.stack([a, b, c], 1), np.stack([a, b, d], 1)), np.where(s, np.stack([a, c, d], 1), np.stack([b, c, d], 1))])
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    F = F[np.linalg.norm(fn, axis=1) > 1e-13]
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    if np.sum(np.sum(fn * NN[F].sum(1), 1)) < 0:
        F = F[:, ::-1]
    return Mesh(V, F, NN)


def fan(ring, nrm):
    """Flat cap over a ring (n, 3) that is star-shaped about its middle."""
    ring = A(ring)
    n = len(ring)
    i = np.arange(n)
    m = Mesh(np.vstack([ring, ring.mean(0)]), np.stack([i, (i + 1) % n, np.full(n, n)], 1), np.tile(u1(nrm), (n + 1, 1)))
    if np.sum(m.face_normals() @ u1(nrm)) < 0:
        m.F = m.F[:, ::-1].copy()
    return m


def surface(P, closed=False, out=None):
    """Smooth grid surface (k, n, 3); the outside is the side of the point or function `out`: a direction (3,), or a point given as ('from', p)."""
    from .kernel import grid_normals
    P = A(P)
    N = grid_normals(P, False, closed)
    if out is not None:
        ref = (P.reshape(-1, 3) - A(out[1])) if isinstance(out[0], str) else np.tile(A(out), (P.shape[0] * P.shape[1], 1))
        if np.sum(ref * N.reshape(-1, 3)) < 0:
            N = -N
    return _grid(P, N, closed)


def arm(path, secs, fore=(1.0, 0.0, 0.0), e=2.6, n=None, cap=True):
    """Forged arm or streamlined leg: super-elliptic sections (half width along `fore`, half width across[, exponent]) along a path (k, 3); fewer sections than points are spread
    evenly over its length."""
    path = A(path)
    secs = A(secs)
    if len(secs) != len(path):
        q = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        secs = np.stack([np.interp(q / q[-1], np.linspace(0, 1, len(secs)), c) for c in secs.T], 1)
    T = unit(np.gradient(path, axis=0)) if len(path) > 2 else np.repeat(u1(path[-1] - path[0])[None], len(path), 0)
    f = np.tile(A(fore), (len(path), 1))
    f = unit(f - np.sum(f * T, 1)[:, None] * T)
    g = np.cross(T, f)
    s = A(secs)
    ex = s[:, 2] if s.shape[1] > 2 else np.full(len(s), float(e))
    n = n or nseg(s[:, :2].max(), lo=12, hi=40)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    ca, sa = np.cos(a)[None], np.sin(a)[None]
    r = (np.abs(ca) ** ex[:, None] + np.abs(sa) ** ex[:, None]) ** (-1 / ex[:, None])
    P = path[:, None] + (s[:, :1] * ca * r)[..., None] * f[:, None] + (s[:, 1:2] * sa * r)[..., None] * g[:, None]
    nc = np.sign(ca * r) * np.abs(ca * r) ** (ex[:, None] - 1) / s[:, :1]
    ns = np.sign(sa * r) * np.abs(sa * r) ** (ex[:, None] - 1) / s[:, 1:2]
    N = unit(nc[..., None] * f[:, None] + ns[..., None] * g[:, None])
    out = [_grid(P, N)]
    if cap:
        out += [fan(P[0], -T[0]), fan(P[-1], T[-1])]
    return Mesh.merge(out)


def aero_loop(n=24, t=0.12, te=0.02):
    """Closed streamlined outline (x 0 .. 1 from the nose, y) of thickness t: antennas, masts, vanes, fairings.  n points, nose first, +y side first; `te` = thickness of the tail."""
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    x = 0.5 * (1 - np.cos(a))
    y = 5 * t * (0.2969 * np.sqrt(x) - 0.126 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4) + 0.5 * te * t * x
    return np.stack([x, np.where(a < np.pi, y, -y)], 1)


def fin_plate(p, up, aft, h, chord, taper=1.0, sweep=0.0, t=0.1, n=20, round_tip=0.1, rows=5):
    """Small streamlined fin of height h on p: root chord, taper, sweep (deg), thickness share t; its top edge is rounded over the last `round_tip` of h."""
    a, l, k = axes_of(up, aft)
    lp = aero_loop(n, t)
    P = []
    q1 = np.r_[np.linspace(0, 1 - round_tip, max(2, rows - 2)), 1 - round_tip * (1 - np.sin(np.radians([40.0, 70.0]))), 1.0]
    for q in q1:
        w = np.sqrt(max(1 - max(0.0, (q - 1 + round_tip) / round_tip) ** 2, 0.0)) if round_tip else 1.0
        c = chord * (1 - (1 - taper) * q)
        x = 0.45 + (lp[:, 0] - 0.45) * (1 - 0.30 * (1 - w))
        P.append(A(p) + k * h * q + a * (np.tan(np.radians(sweep)) * h * q) + (x * c)[:, None] * a + (lp[:, 1] * c * max(w, 0.05))[:, None] * l)
    P = A(P)
    return Mesh.merge([surface(P, True, ("from", P.reshape(-1, 3).mean(0))), fan(P[-1], k)])


def plate(pts, p, ex, ey, t, crease=32.0, edge=0.0):
    """Flat plate: outline pts (m, 2) in the plane p + a ex + b ey, thickness t centred on that plane, walls smooth except at corners; edge = bevel of the front rim (m)."""
    q = A(pts)
    if np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]) < 0:
        q = q[::-1]
    ex, ey = u1(ex), u1(ey)
    ez = np.cross(ex, ey)
    P3 = lambda w, h: A(p) + w[:, :1] * ex + w[:, 1:] * ey + h * ez
    d = np.roll(q, -1, 0) - np.roll(q, 1, 0)
    inn = q + edge * unit(np.stack([-d[:, 1], d[:, 0]], 1)) if edge else q
    out = [planar_cap(P3(inn, t / 2), ez), planar_cap(P3(q, -t / 2), -ez)]
    runs, wrap = _runs(q, crease, True)
    lev = [(q, -t / 2), (q, t / 2 - edge)]
    for ix in runs:
        w = q[ix]
        tg = _tangents(w, wrap)
        nn = tg[:, 1:] * ex - tg[:, :1] * ey
        out.append(_grid(A([P3(a[ix], h) for a, h in lev]), A([nn, nn]), False))
        if edge:
            nb = unit(nn + ez)
            out.append(_grid(A([P3(q[ix], t / 2 - edge), P3(inn[ix], t / 2)]), A([nb, nb]), False))
    return Mesh.merge(out)


def rrect_pts(hx, hy, r, k=3):
    """Outline (m, 2) of a rounded rectangle about 0, corner radius r with k steps a corner."""
    r = min(r, 0.999 * min(hx, hy))
    out = []
    for cx, cy, a0 in ((hx - r, hy - r, 0), (r - hx, hy - r, 90), (r - hx, r - hy, 180), (hx - r, r - hy, 270)):
        a = np.radians(np.linspace(a0, a0 + 90, k + 1))
        out.append(np.stack([cx + r * np.cos(a), cy + r * np.sin(a)], 1))
    return np.vstack(out)


def rbox(c, size, r, R=None, k=2):
    """Box with rounded edges of radius r, k steps a quarter turn (k = 2: 300 triangles, 1: 108); R = its axes as columns."""
    h = A(size) / 2
    r = min(r, 0.999 * h.min())
    a = np.linspace(-1, 1, 2 * k + 1)[:k + 1]                       # -1 .. 0: the rounded corner; mirrored for the other
    w = np.r_[a, -a[::-1]]
    V, N, F, off = [], [], [], 0
    s = len(w)
    for ax in range(3):
        for sg in (-1, 1):
            U, W = np.meshgrid(np.arange(s), np.arange(s), indexing="ij")
            q = np.zeros((s * s, 3))                                 # direction on the unit cube of the corner, and which corner
            o = [(ax + 1) % 3, (ax + 2) % 3]
            sgn = np.zeros((s * s, 3))
            for d, G in zip(o, (U.ravel(), W.ravel())):
                q[:, d] = np.where(G <= k, w[G], w[G])
                sgn[:, d] = np.where(G <= k, -1, 1)
            q[:, ax] = sg
            sgn[:, ax] = sg
            q = np.tan(q * np.pi / 4)
            nn = unit(q)
            V.append(sgn * (h - r) + nn * r)
            N.append(nn)
            i, j = np.meshgrid(np.arange(s - 1), np.arange(s - 1), indexing="ij")
            aa = (i * s + j).ravel()
            f = np.vstack([np.stack([aa, aa + s, aa + s + 1], 1), np.stack([aa, aa + s + 1, aa + 1], 1)])
            F.append((f if sg > 0 else f[:, ::-1]) + off)
            off += s * s
    m = Mesh(np.vstack(V), np.vstack(F), np.vstack(N)).remove_degenerate(1e-13)
    if R is not None:
        m = Mesh(m.V @ A(R).T, m.F, m.N @ A(R).T)
    return Mesh(m.V + A(c), m.F, m.N)


def mound(p, ax, hx, hy, h, e=2.6, n=None, rows=5, skirt=0.0):
    """Low rounded body on a skin: super-elliptic plan (half length hx along ax[0], half width hy), height h along ax[2], ellipse in section; skirt = depth below the skin."""
    a, l, k = (A(v) for v in ax)
    n = n or nseg(max(hx, hy), lo=12, hi=40)
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    c, s = np.cos(th), np.sin(th)
    r = (np.abs(c) ** e + np.abs(s) ** e) ** (-1 / e)
    q = np.sin(np.linspace(0, np.pi / 2, rows))
    w = np.sqrt(np.maximum(1 - q ** 2, 0))
    w[-1] = min(max(0.02, 0.0006 / min(hx, hy)), 0.3)                       # the flat top stays wide enough for the packer's 0.12 mm weld
    P = A(p) + (hx * w[:, None] * c * r)[..., None] * a + (hy * w[:, None] * s * r)[..., None] * l + (h * q)[:, None, None] * k
    if skirt:
        P = np.vstack([P[:1] - skirt * k, P])
    return Mesh.merge([surface(P, True, ("from", A(p) - 0.5 * h * k)), fan(P[-1], k)])


def ring_plate(c, axis, r0, r1, t, n=None):
    """Flat ring between radii r0 and r1, thickness t centred on c, all edges sharp: discs, flanges, washers."""
    h = t / 2
    return rev([(-h, r0), (-h, r1), (h, r1), (h, r0), (-h, r0)], c, axis, n)


def hex_nut(p, axis, r=0.006, h=0.005):
    """Hexagon head on p, facing `axis`."""
    return rev([(0, r), (h * 0.8, r), (h, 0.8 * r), (h, 0)], p, axis, 6, crease=10)


def bolt_circle(c, axis, s, r, n, rad=0.005, h=0.005, phase=0.5):
    """n hexagon heads on a circle of radius r, s metres along the axis from c."""
    a = u1(axis)
    e1, e2 = ring_axes(a)
    t = 2 * np.pi * (np.arange(n) + phase) / max(n, 1)
    return Mesh.merge([hex_nut(A(c) + s * a + r * (np.cos(q) * e1 + np.sin(q) * e2), a, rad, h) for q in t])


# ------------------------------------------------------------------------------------------------ dropping points on a surface
def _surf(s):
    return s if isinstance(s, Surf) else s.surf


def _domain(s):
    f = _surf(s)
    u = f.ulim or (getattr(s, "x0", None), getattr(s, "x1", None))
    if u[0] is None:
        u = (getattr(getattr(s, "pf", None), "s0", 0.0), getattr(getattr(s, "pf", None), "s1", 1.0))
    v = f.vlim or ((-1.0, 1.0) if hasattr(s, "pf") else (0.0, 1.0))
    return u, v


def _grid_uv(s, nu=140, nv=140):
    f = _surf(s)
    cache = getattr(f, "_drop_grid", None)
    if cache is None:
        u, v = _domain(s)
        U, V = np.meshgrid(np.linspace(*u, nu), np.linspace(*v, nv), indexing="ij")
        uv = np.stack([U.ravel(), V.ravel()], 1)
        cache = f._drop_grid = (uv, f.P(uv), f.N(uv))
    return cache


def drop(surface_, pts, view=None, side=1, it=12):
    """Surface parameters (n, 2) of points near a Surf / Body / Wing.  view None: the nearest point; 'side' | 'plan' | 'front': the skin point seen at (x, z) | (x, y) | (y, z) (the other
    coordinate is ignored) on the face whose normal points to `side` (+1 starboard / upper / aft, -1 port / lower / forward)."""
    from scipy.spatial import cKDTree
    f = _surf(surface_)
    q = np.atleast_2d(A(pts))
    uv, P, N = _grid_uv(surface_)
    keep, other = {None: ([0, 1, 2], None), "side": ([0, 2], 1), "plan": ([0, 1], 2), "front": ([1, 2], 0)}[view]
    if view is not None:
        if q.shape[1] == 3:
            q = q[:, keep]
        m = N[:, other] * side > 0.02
        uv, P = uv[m], P[m]
    x = uv[cKDTree(P[:, keep]).query(q)[1]].copy()
    ul, vl = f.ulim, f.vlim
    for _ in range(it):
        d = q - f.P(x)[:, keep]
        Ju, Jv = (g[:, keep] for g in f.frame(x))
        a, b, c = np.sum(Ju * Ju, 1), np.sum(Ju * Jv, 1), np.sum(Jv * Jv, 1)
        r, s = np.sum(Ju * d, 1), np.sum(Jv * d, 1)
        det = np.maximum(a * c - b * b, 1e-14)
        st = np.stack([(c * r - b * s) / det, (a * s - b * r) / det], 1)
        lim = np.maximum(1.0, np.linalg.norm(st[:, :1] * Ju + st[:, 1:] * Jv, axis=1) / 0.08)
        x = x + st / lim[:, None]
        if ul is not None:
            x[:, 0] = np.clip(x[:, 0], *ul)
        if vl is not None:
            x[:, 1] = np.clip(x[:, 1], *vl)
        if np.abs(d).max() < 1e-7:
            break
    return x


def _unwrap(surface_, uv):
    """Polyline parameters without the jump at t = 0 / 1 of a closed section."""
    uv = A(uv).copy()
    if _surf(surface_).vlim is None and not hasattr(surface_, "pf"):
        uv[:, 1] = np.unwrap(uv[:, 1], period=1.0)
    return uv


def _resample(f, uv, step, closed, tol=1.2e-4, longest=0.12, own=False):
    """Points of a surface line: `step` metres apart (own: the points given, so that corners and fillets keep theirs), those that add nothing (chord error under tol) left out -> (P, N)."""
    if closed and np.linalg.norm(f.P(uv[:1]) - f.P(uv[-1:])) > 1e-6:
        uv = np.vstack([uv, uv[:1]])
    P = f.P(uv)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    ok = np.r_[True, np.diff(s) > 1e-9]
    s, uv = s[ok], uv[ok]
    step = step * (2.0 if fast() else 1.0)
    k = max(2, int(np.ceil(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], k)
    if own:
        t, k = s, len(s)
    uv = np.stack([np.interp(t, s, uv[:, 0]), np.interp(t, s, uv[:, 1])], 1)
    P, N = f.P(uv), f.N(uv)
    keep, i = [0], 0
    while i < k - 1:
        j = i + 1
        while j + 1 < k and t[j + 1] - t[i] <= longest and N[i] @ N[j + 1] > 0.996:
            c = P[j + 1] - P[i]
            L = np.linalg.norm(c)
            q = P[i + 1:j + 1] - P[i]
            if L < 1e-9 or np.linalg.norm(q - (q @ c)[:, None] * c / L ** 2, axis=1).max() > tol:
                break
            j += 1
        keep.append(j)
        i = j
    return P[keep], N[keep]


def strip_on(surface_, polyline, w, lift, closed=False, step=0.02, own=False):
    """Flat strip along a line of a surface -> Mesh (left edge first, then the right edge: the order rivets() counts on).  own=True: through the points as given instead of one every `step`,
    corners mitred (outlines)."""
    f = _surf(surface_)
    L = A(polyline)
    uv = L if L.shape[1] == 2 else drop(surface_, L)
    P, N = _resample(f, _unwrap(surface_, uv), step, closed, own=own)
    n = len(P)
    d = np.gradient(P, axis=0) if n > 2 else np.repeat((P[-1] - P[0])[None], n, 0)
    if closed and n > 3:
        d[0] = d[-1] = (P[1] - P[0]) + (P[-1] - P[-2])
    miter = 1.0
    if own and n > 2:                                                                 # the points lie as far apart as the line turns: the bisector of the two sides, and the full width across a corner
        e = unit(np.diff(P, axis=0))
        e = np.vstack([e[-1:] if closed else e[:1], e, e[:1] if closed else e[-1:]])
        d = e[:-1] + e[1:]
        miter = np.minimum(2.0 / np.maximum(np.linalg.norm(d, axis=1), 1e-9), 1.6)[:, None]
    S = unit(np.cross(N, unit(d))) * miter
    V = np.vstack([P + S * w / 2, P - S * w / 2]) + lift * np.vstack([N, N])
    i = np.arange(n - 1)
    return Mesh(V, np.vstack([np.stack([i, i + n, i + n + 1], 1), np.stack([i, i + n + 1, i + 1], 1)]), np.vstack([N, N]))


# ------------------------------------------------------------------------------------------------ lines on a skin (design 1.4 (1), (2)): ribbons, never cuts
def seam(surface, polyline, w=0.0034, lift=0.0006, closed=False, step=0.02, material="seam", own=False):
    """Panel line: a strip w wide, `lift` above the skin (m).  surface = Surf, or a Body / Wing (its .surf); polyline = (n, 2) surface parameters (u, v), or (n, 3) points near the skin
    that are dropped onto it.  Resampled to `step` metres (own=True: the points as given, corners mitred), points that add nothing left out.  -> Bag"""
    return Bag([(strip_on(surface, polyline, w, lift, closed, step, own), material)])


def seam_across(first, then, w=0.0034, lift=0.0006, step=0.02, material="seam"):
    """Panel line that runs from one surface on to the next, each (surface, (n, 2) parameters), both listed from the place where they meet: one strip, because the renderer lets every line fade out at its ends
    and two of them end to end leave a hole.  -> Bag"""
    (P1, N1), (P2, N2) = (_resample(_surf(s), _unwrap(s, A(uv)), step, False) for s, uv in (first, then))
    P, N = np.vstack([P1[::-1], P2[1:]]), np.vstack([N1[::-1], N2[1:]])
    n, S = len(P), unit(np.cross(N, unit(np.gradient(P, axis=0))))
    V, i = np.vstack([P + S * w / 2, P - S * w / 2]) + lift * np.vstack([N, N]), np.arange(n - 1)
    return Bag([(Mesh(V, np.vstack([np.stack([i, i + n, i + n + 1], 1), np.stack([i, i + n + 1, i + 1], 1)]), np.vstack([N, N])), material)])


def outline_seam(surface, outline, view, side=1, **kw):
    """seam() along an Outline seen in a view: 'side' (x, z), 'plan' (x, y) or 'front' (y, z), dropped onto the skin on `side` (+1 starboard / upper, -1 port / lower; 'front' always the forward face):
    doors, hatches, cowls.  outline = Outline or (n, 2) points; closed unless closed=False.  The line goes through the outline's own points (corners stay corners, fillets keep every chord of
    `Outline.poly`), with others between them every 2 cm.  -> Bag"""
    q = outline.pts if isinstance(outline, Outline) else A(outline)
    kw.setdefault("closed", True)
    kw.setdefault("own", True)
    if kw["closed"]:
        q = np.vstack([q, q[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]              # long straight sides need points between: the skin is curved
    t = np.unique(np.r_[s, np.linspace(0, s[-1], max(8, int(s[-1] / 0.02)))])
    q = np.stack([np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1])], 1)
    return seam(surface, drop(surface, q, view, -1 if view == "front" else side), **kw)


def rivets(surface, polyline, axis="x", w=0.008, lift=0.0003, step=0.05):
    """Rivet row: a strip that looks like the skin below it; the app's shader raises a dome every `pitch` metres along it.  Pitch and head radius are one pair per type
    (params: details=dict(rivet_pitch=V, rivet_head=V), handed on in the meta file), never drawn here.
      axis   the model axis the row runs along and the domes are counted on: 'x' stringers, 'y' spars, 'z' frames -> material 'rivet_row_x' | '_y' | '_z'
    The strip's mesh carries .AO = (1, 0) on one edge and (1, 1) on the other: the second channel is the position ACROSS the row (Bag, Part and write_glb pass it on; the
    packer must bake only the first channel of these materials).  surface, polyline, step as seam().  -> Bag"""
    if axis not in ("x", "y", "z"):
        raise ValueError(f"rivets: axis {axis!r}, not 'x', 'y' or 'z'")
    m = strip_on(surface, polyline, w, lift, False, step)
    n = m.nv // 2
    m.AO = np.stack([np.ones(2 * n), np.repeat([0.0, 1.0], n)], 1)
    return Bag([(m, "rivet_row_" + axis)])


def screws(p, n, r=0.004, material="steel_dark"):
    """Flat screw heads at points p (n, 3) with normals n (few: fasteners of a cowl edge, a window frame).  -> Bag"""
    p, n = np.atleast_2d(A(p)), np.atleast_2d(A(n))
    n = np.broadcast_to(n, p.shape)
    return Bag([(Mesh.merge([rev([(-0.0004, r), (0.0011, 0.88 * r), (0.0011, 0)], a, b, 8) for a, b in zip(p, n)]), material)])


def handle(p, n, along=(1.0, 0.0, 0.0), size=(0.12, 0.03), kind="flush", material="metal"):
    """Door handle: 'flush' (paddle in a dish) | 'lever' (a bar on its pivot boss) | 'ring' (fold-out D ring).  size = (length along `along`, width) m.  -> Bag"""
    a, l, k = axes_of(n, along)
    p, (L, W) = A(p), size
    b = Bag()
    if kind == "flush":
        b.add(plate(rrect_pts(L / 2, W / 2, 0.45 * W), p + 0.0002 * k, a, l, 0.0012), "seal")
        b.add(rbox(p + 0.0016 * k + 0.02 * L * a, (0.90 * L, 0.72 * W, 0.0036), 0.0014, np.stack([a, l, k], 1), 1), material)
        b.add(rod(p - 0.40 * L * a - 0.30 * W * l + 0.003 * k, p - 0.40 * L * a + 0.30 * W * l + 0.003 * k, 0.0022), "steel_dark")
    elif kind == "lever":
        b.add(rev([(0, 0.55 * W), (0.006, 0.50 * W), (0.012, 0.32 * W), (0.020, 0.30 * W), (0.022, 0)], p - 0.38 * L * a, k), material)
        P = np.stack([p - 0.38 * L * a + 0.017 * k, p - 0.10 * L * a + 0.020 * k, p + 0.40 * L * a + 0.019 * k, p + 0.50 * L * a + 0.015 * k])
        b.add(arm(smooth_path(P, 4), [(0.0045, 0.30 * W), (0.0045, 0.26 * W), (0.0045, 0.30 * W), (0.0040, 0.20 * W)], fore=k, n=12), material)
    else:
        b.add(plate(rrect_pts(L / 2, W / 2, 0.3 * W), p, a, l, 0.002), "seal")
        t = np.linspace(0, np.pi, 9)
        D = np.vstack([p + 0.004 * k - 0.36 * W * l + (0.42 * L * 0.9) * a, p + 0.004 * k + (-0.36 * W * np.cos(t))[:, None] * l + (-0.2 * L - 0.30 * L * np.sin(t))[:, None] * a, p + 0.004 * k + 0.36 * W * l + (0.42 * L * 0.9) * a])
        b.add(tube(D, 0.0028, 8), material).add(rod(p + 0.004 * k - 0.42 * W * l + 0.38 * L * a, p + 0.004 * k + 0.42 * W * l + 0.38 * L * a, 0.0035), material)
    return b


def hinge(p, n, along=(1.0, 0.0, 0.0), size=(0.06, 0.012), material="slot_upper"):
    """External door hinge: two leaves and a knuckle along `along`; size = (length, width of a leaf) m.  -> Bag"""
    a, l, k = axes_of(n, along)
    p, (L, W) = A(p), size
    r = 0.30 * W
    b = Bag([(plate(rrect_pts(L / 2, W, 0.2 * W, 2), p + 0.0006 * k, a, l, 0.0022, edge=0.0006), material)])
    for s0, s1 in ((-0.5, -0.18), (-0.165, 0.165), (0.18, 0.5)):
        b.add(rod(p + (s0 * L) * a + 0.8 * r * k, p + (s1 * L) * a + 0.8 * r * k, r), material)
    return b


def hinge_cover(p, n, along=(1.0, 0.0, 0.0), size=(0.26, 0.044, 0.014), material="livery_side"):
    """Streamlined cover over an external door hinge: a drop lying on the skin, blunt end at p, pointed end `size[0]` further along; size = (length, width, height) m.  -> Bag"""
    a, l, k = axes_of(n, along)
    p, (L, W, H) = A(p), size
    r = 0.5 * W / L                                                                  # the blunt end is half a circle
    s = np.r_[r * (1 - np.cos(np.linspace(0, np.pi / 2, 6))), np.linspace(r, 1.0, 9)[1:]]
    u = np.clip((s - r) / (1 - r), 0, 1)
    w = np.where(s < r, np.sqrt(np.clip(1 - ((r - s) / r) ** 2, 0, 1)), 1 - u ** 1.25).clip(0.03)
    th = np.linspace(-0.5 * np.pi, 0.5 * np.pi, 13)
    lift = H * np.minimum(w, 1.0) ** 0.8
    P = p + (L * s)[:, None, None] * a + (0.5 * W * w)[:, None, None] * np.sin(th)[None, :, None] * l + (lift[:, None] * np.cos(th)[None] - 0.004)[..., None] * k
    return Bag([(surface(P, False, tuple(k)), material)])


def louvre(p, n, along=(1.0, 0.0, 0.0), n_slots=6, size=(0.05, 0.006), pitch=0.018, material="vent_dark", hood=None):
    """Group of slots behind one another along `along` (each size[0] long across it, size[1] open), or a NACA inlet with n_slots = 0 (size = length, width).  hood = paint of the stamped
    hoods in front of the slots ('livery_side'), None = plain slots.  -> Bag"""
    a, l, k = axes_of(n, along)
    p = A(p)
    b = Bag()
    if not n_slots:
        L, W = size
        x = np.linspace(0, 1, 15)
        half = W * (0.11 + 0.39 * (0.5 - 0.5 * np.cos(np.pi * x ** 0.85)))
        o = np.vstack([np.stack([(x - 0.5) * L, -half], 1), np.stack([(x - 0.5) * L, half], 1)[::-1]])
        b.add(plate(o, p, a, l, 0.0012), material)
        b.add(rbox(p + 0.5 * L * a + 0.001 * k, (0.006, 1.02 * W, 0.0045), 0.002, np.stack([a, l, k], 1), 1), hood or "metal")
        return b
    L, H = size
    for i in range(int(n_slots)):
        c = p + (i - (n_slots - 1) / 2) * pitch * a
        b.add(plate(rrect_pts(H / 2, L / 2, 0.45 * H, 2), c + 0.0002 * k, a, l, 0.0012), material)
        if hood:
            u, v = np.linspace(-1, 1, 9), np.linspace(0, 1, 5)
            w = np.sqrt(np.maximum(1 - np.abs(u) ** 4, 0))
            P = c + ((-0.5 * H - 1.1 * H * (1 - v))[:, None, None] * a + (0.52 * L * u)[None, :, None] * l + (1.15 * H * np.sin(v * np.pi / 2)[:, None] * w)[..., None] * k)
            P = P + (0.75 * H * v ** 2)[:, None, None] * a
            q = surface(P, False, k)
            b.add(q, hood).add(Mesh(q.V - 0.0004 * q.N, q.F, q.N).flipped(), material)                     # dark inside: a hood is looked into from behind
    return b


# ------------------------------------------------------------------------------------------------ antennas, probes, fittings
def antenna_blade(p, n, h=0.20, chord=0.12, taper=0.62, sweep=20.0, t=0.10, aft=(1.0, 0.0, 0.0), material="antenna_white"):
    """Blade antenna: height h, root chord (m), taper, sweep (deg), thickness share t; p = middle of its foot.  -> Bag"""
    ax = axes_of(n, aft)
    p = A(p)
    b = Bag([(fin_plate(p - 0.5 * chord * ax[0] - 0.004 * ax[2], ax[2], ax[0], h, chord, taper, sweep, t, round_tip=0.08), material)])
    b.add(mound(p, ax, 0.62 * chord, max(0.16 * chord, 0.011), 0.005, 2.3, 24, 4, 0.003), material)
    return b


def antenna_whip(p, n, L=0.40, rake=45.0, r=0.0022, base=True, aft=(1.0, 0.0, 0.0), material="antenna_white"):
    """Whip antenna: length L, raked aft by `rake` degrees from the normal, on an insulator foot.  -> Bag"""
    ax = axes_of(n, aft)
    a, _, k = ax
    p = A(p)
    b = Bag()
    z = 0.0
    if base:
        z = max(0.016, 5 * r)
        b.add(mound(p, ax, 0.030 + 3 * r, 0.013 + r, 0.55 * z, 2.2, 18, 4, 0.002), material)
        b.add(rev([(0, 2.6 * r + 0.002), (0.7 * z, 2.0 * r + 0.001), (z, 1.3 * r), (z, 0)], p, k), "black")
    d = u1(np.cos(np.radians(rake)) * k + np.sin(np.radians(rake)) * a)
    q = p + 0.9 * z * k
    path = np.vstack([q, q + 0.35 * z * k + 0.1 * z * a, q + 0.3 * z * k + 0.05 * L * d, q + 0.3 * z * k + L * d])
    b.add(tube(path, A(1.25, 1.2, 1.0, 0.55) * r, 8, "round"), material)
    return b


def antenna_vee(p, L=0.55, sweep=45.0, rise=5.0, r=0.003):
    """VOR 'rabbit ears' at a fin top: two rods of length L swept aft (deg from square across) and raised (deg), on a small cross mount.  -> Bag"""
    p = A(p)
    b = Bag([(rbox(p, (0.050, 0.026, 0.020), 0.008), "antenna_white")])
    for s in (-1, 1):
        d = u1([np.sin(np.radians(sweep)), s * np.cos(np.radians(sweep)), np.tan(np.radians(rise))])
        b.add(rod(p + 0.008 * d, p + 0.042 * d, 2.1 * r, 1.5 * r), "black").add(tube([p + 0.03 * d, p + 0.6 * L * d, p + L * d], A(1.0, 0.9, 0.7) * r, 8, "round"), "steel")
    return b


def puck(p, n, size=(0.12, 0.09, 0.018), aft=(1.0, 0.0, 0.0), material="antenna_white"):
    """Low rounded antenna (GPS): length, width, height (m).  -> Bag"""
    ax = axes_of(n, aft)
    return Bag([(mound(p, ax, size[0] / 2, size[1] / 2, size[2], 2.8, 28, 6, 0.003), material)])


def pitot(p, n, kind="L", size=(0.12, 0.16), aft=(1.0, 0.0, 0.0), material="metal"):
    """Pitot under a wing or on a nose: 'L' (mast and forward tube), 'blade' (flat blade mast), 'probe' (heated tube on a plate), 'nose' (straight ahead); size = (standoff, tube length).  -> Bag"""
    ax = a, l, k = axes_of(n, aft)
    p, (h, L) = A(p), size
    b = Bag()
    if kind == "nose":
        d = u1(n)
        b.add(rev([(0, 0.016), (0.10 * L, 0.012), (0.55 * L, 0.0085), (0.97 * L, 0.0065), (L, 0.0055), (L, 0.003), (0.96 * L, 0.0025)], p, d), material)
        return b.add(rev([(0.965 * L, 0.0026), (0.965 * L, 0)], p, d, 10), "black")
    if kind == "blade":
        lp = aero_loop(20, 0.16)
        P = A([p + (q * h - 0.003) * k + ((lp[:, 0] - 0.5) * c + x)[:, None] * a + (lp[:, 1] * c)[:, None] * l for q, c, x in ((0, 0.105, 0.0), (0.4, 0.092, 0.018), (0.8, 0.082, 0.038), (1.0, 0.076, 0.048))])
        b.add(surface(P, True, ("from", P.reshape(-1, 3).mean(0))), "slot_lower" if material == "metal" else material)
        b.add(plate(A([[-0.5, -0.09], [-0.46, 0.06], [0.42, 0.06], [0.5, 0.0], [0.42, -0.09]]) * 0.076, p + h * k + 0.048 * a, a, l, 0.004), material)
        return b.add(rev([(0, 0.0032), (0.0006, 0.0032), (0.0006, 0)], p + 0.90 * h * k + (0.043 - 0.040) * a, -a, 10), "black")
    b.add(mound(p, ax, 0.034, 0.020, 0.004, 2.4, 20, 3, 0.002), material)
    r = 0.0075
    if kind == "probe":
        P = bent_path([p, p + 0.7 * h * k, p + h * k - 0.35 * L * a, p + h * k - L * a], 0.4 * h, 5)
        b.add(arm(P[:2], [(0.016, 0.006), (0.014, 0.0055)], fore=a, e=2.0), material)
    else:
        lp = aero_loop(18, 0.24)
        M = A([p + z * k + ((lp[:, 0] - 0.4) * 0.040)[:, None] * a + (lp[:, 1] * 0.040)[:, None] * l for z in (-0.003, 0.72 * h)])
        for q in (surface(M, True, ("from", M.reshape(-1, 3).mean(0))), fan(M[-1], k)):
            b.add(q, "slot_lower" if material == "metal" else material)
        P = bent_path([p + 0.55 * h * k, p + h * k, p + h * k - L * a], 0.022, 5)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))] / max(1e-9, np.linalg.norm(np.diff(P, axis=0), axis=1).sum())
    P = np.vstack([P[:-1], P[-1] + 0.12 * L * a, P[-1]])
    b.add(tube(P, np.r_[np.interp(s[:-1], [0, 0.5, 1], [1.05 * r, r, 0.9 * r]), 0.88 * r, 0.62 * r], 14, None), material)
    e = P[-1]
    b.add(rev([(0, 0.62 * r), (0, 0.38 * r), (-0.006, 0.36 * r)], e, -a, 14), material).add(rev([(-0.004, 0.38 * r), (-0.004, 0)], e, -a, 10), "black")
    return b


def aoa_vane(p, n, L=0.09, aft=(1.0, 0.0, 0.0)):
    """Angle-of-attack vane on its plate.  -> Bag"""
    a, l, k = axes_of(n, aft)
    p = A(p)
    b = Bag([(rev([(-0.002, 0.036), (0.0015, 0.036), (0.0028, 0.034), (0.0028, 0)], p, k), "metal"), (rev([(0.002, 0.012), (0.012, 0.0105), (0.013, 0.009), (0.013, 0)], p, k), "steel")])
    o = A([[0.0, -0.004], [0.72, -0.15], [1.0, 0.0], [0.92, 0.05], [0.0, 0.05]]) * L
    return b.add(plate(o, p + 0.011 * k, a, l, 0.0036, edge=0.0010), "steel")


def stall_tab(p, n, w=0.03, aft=(1.0, 0.0, 0.0)):
    """Stall-warning vane in a leading edge: a small bent tab in its plate, n = the direction it points (forward).  -> Bag"""
    a, l, k = axes_of(n, (0.0, 1.0, 0.0) if abs(A(aft) @ u1(n)) > 0.8 else np.cross(u1(n), A(aft)))
    p = A(p)
    b = Bag([(plate(rrect_pts(0.9 * w, 0.55 * w, 0.2 * w), p, a, l, 0.002), "metal")])
    return b.add(plate(rrect_pts(0.5 * w, 0.35 * w, 0.1 * w, 1), p + 0.35 * w * k, a, u1(k + 0.35 * l), 0.0012), "steel")


def wick(p, d=(1.0, 0.0, 0.0), L=0.125, material="black"):
    """Static wick from a trailing edge point p along d.  -> Bag"""
    p, d = A(p), u1(d)
    return Bag([(rev([(-0.004, 0.0032), (0.022, 0.0040), (0.026, 0.0022), (L - 0.012, 0.0016), (L, 0.0007), (L, 0)], p, d, 8), material)])


def step(p, n, drop=0.25, size=(0.12, 0.08), kind="tube", material="black"):
    """Boarding step: 'tube' (rod with a pad) | 'pad' (on a leg) | 'peg' (short rod standing out).  p = where it leaves the skin, n = that skin's normal, drop = metres below p,
    size = pad (length fore and aft, depth across).  -> Bag"""
    p, n = A(p), u1(n)
    o = u1([0.0, np.sign(n[1]) or 1.0, 0.0])
    b = Bag()
    if kind == "peg":
        q = p + max(size[1], 0.06) * n
        return b.add(rod(p - 0.01 * n, q, 0.008), material).add(rev([(0, 0.008), (0, 0.016), (0.005, 0.016), (0.007, 0.012), (0.007, 0)], q, n), material)
    q = p + (0.35 * size[1] + 0.04) * o - [0, 0, drop]
    if kind == "tube":
        r = 0.0095
        P = bent_path([p - 0.015 * n, p + 0.05 * n - [0, 0, 0.35 * drop], q + 0.02 * o * 0 - [0, 0, 0], q + 0.6 * size[1] * o], 0.03, 5)
        b.add(tube(P, r, 14), material)
        c = P[-1] - 0.42 * size[1] * o + [0, 0, r + 0.003]
    else:
        b.add(arm([p - 0.01 * n, p + 0.4 * (q - p), q], [(0.024, 0.008), (0.020, 0.0075), (0.022, 0.0075)], n=18), material)
        c = q + 0.2 * size[1] * o + [0, 0, 0.002]
    b.add(rbox(c, (size[0], size[1], 0.009), 0.0035, None, 1), material)
    return b.add(plate(rrect_pts(0.44 * size[0], 0.42 * size[1], 0.006, 2), c + [0, 0, 0.005], (1, 0, 0), (0, 1, 0), 0.0014), "strip_grey" if material != "strip_grey" else "black")


def tie_ring(p, n, r=0.018, wire=0.003, material="steel"):
    """Tie-down ring: an eye of radius r on a short shank.  -> Bag"""
    a, _, k = axes_of(n)
    p = A(p)
    t = np.linspace(0, 2 * np.pi, (10 if fast() else 20) + 1)
    c = p + (0.35 * r + r) * k
    return Bag([(tube(c + r * (np.cos(t)[:, None] * a + np.sin(t)[:, None] * k), wire, 8, None), material), (rev([(0, 2.6 * wire), (1.0 * wire, 2.4 * wire), (1.6 * wire, 1.3 * wire), (0.45 * r, 1.2 * wire)], p, k, 12), material)])


def fuel_cap(p, n, r=0.045, recess=0.0, material="metal"):
    """Filler cap flush with the skin: rim ring, cap and its fold-down lever.  recess > 0 darkens a ring round it, as if it sat in a scupper.  -> Bag"""
    a, l, k = axes_of(n)
    p = A(p)
    b = Bag()
    if recess:
        b.add(rev([(0.0006, 1.30 * r), (0.0006, 1.08 * r)], p, k), "vent_dark")
    b.add(rev([(-0.002, 1.12 * r), (0.0012, 1.12 * r), (0.0018, 1.08 * r), (0.0018, 1.01 * r), (0.0006, 1.00 * r)], p, k), material)
    b.add(rev([(0.0006, 0.97 * r), (0.0022, 0.97 * r), (0.0034, 0.92 * r), (0.0034, 0)], p, k), material)
    return b.add(rbox(p + 0.0045 * k, (1.10 * r, 0.30 * r, 0.004), 0.0015, np.stack([a, l, k], 1), 1), "steel_dark")


def vortex_generators(p, n, size=(0.025, 0.012), angle=15.0, alternate=True, material="slot_upper", aft=(1.0, 0.0, 0.0)):
    """Row of small vanes at points p with normals n, turned +-angle degrees.  -> Bag"""
    p, n = np.atleast_2d(A(p)), np.atleast_2d(A(n))
    n = np.broadcast_to(n, p.shape)
    L, H = size
    out = []
    for i, (q, m) in enumerate(zip(p, n)):
        a, l, k = axes_of(m, aft)
        t = np.radians(angle * ((-1) ** i if alternate else 1))
        d = np.cos(t) * a + np.sin(t) * l
        out.append(plate(A([[-0.5 * L, -0.001], [0.5 * L, -0.001], [0.5 * L, H], [-0.1 * L, H]]), q, d, k, 0.0010))
    return Bag([(Mesh.merge(out), material)])


# ------------------------------------------------------------------------------------------------ lamps: every one sets its anchor (kernel.LAMP_KINDS)
def _dome(p, ax, r, h, rows=6, bluff=2.3):
    """Lens dome of radius r and height h on p, its section a super-ellipse; profile base -> top."""
    q = np.linspace(0, np.pi / 2, rows)
    return rev(np.stack([h * np.sin(q) ** (2 / bluff), r * np.maximum(np.cos(q), 0) ** (2 / bluff)], 1), p, ax, crease=80)


def _colour(c):
    return "light_" + c


def beacon(p, n, kind="beaconTop", colour="red", r=0.035, h=0.05, src=""):
    """Anti-collision beacon: lens dome on a base ring, lamp inside.  kind 'beaconTop' | 'beaconBot' | 'strobeTail'.  src = basis line with [obs] / [inf].  -> Bag with the anchor"""
    p, k = A(p), u1(n)
    b = Bag([(rev([(-0.014, 0), (-0.014, 1.12 * r), (0.004, 1.22 * r), (0.007, 1.14 * r), (0.007, 1.0 * r)], p, k), "metal")])
    b.add(_dome(p + 0.006 * k, k, r, h), "lens").add(rev([(0.0065, 0.96 * r), (0.0065, 0)], p, k), "steel_dark")
    b.add(rev([(0.006, 0.80 * r), (0.55 * h, 0.76 * r), (0.80 * h, 0.55 * r), (0.90 * h, 0.25 * r), (0.90 * h, 0)], p, k, crease=60), _colour(colour))
    return b.lamp(kind, p + 0.5 * h * k, colour, src)


def strobe(p, n, kind, r=0.018, h=0.02, src=""):
    """White strobe lamp: 'strobeL' | 'strobeR' | 'strobeTail'.  -> Bag with the anchor"""
    p, k = A(p), u1(n)
    b = Bag([(rev([(-0.008, 0), (-0.008, 1.12 * r), (0.002, 1.2 * r), (0.0035, 1.1 * r), (0.0035, 0.98 * r)], p, k), "metal"), (_dome(p + 0.003 * k, k, r, h, 5), "lens")])
    b.add(rev([(0.002, 0.62 * r), (0.55 * h, 0.58 * r), (0.72 * h, 0.3 * r), (0.72 * h, 0)], p, k, crease=60), "light_white")
    return b.lamp(kind, p + 0.5 * h * k, "white", src)


def nav_lamp(p, n, kind, r=0.020, h=0.022, teardrop=0.0, src="", aft=(1.0, 0.0, 0.0)):
    """Position lamp: 'navR' green, 'navL' red, 'tail' (or 'tailR' and 'tailL', one at each wing tip) white (the colour follows the kind); teardrop = length of a streamlined housing (m) or 0.  -> Bag with the anchor"""
    a, l, k = axes_of(n, aft)
    p = A(p)
    colour = {"navR": "green", "navL": "red"}.get(kind, "white")
    b = Bag()
    if teardrop:                                                    # the lamp looks out of the front of a drop-shaped housing lying on the skin
        lp = aero_loop(20, 1.0)
        L, w = teardrop, 1.15 * r
        th = np.linspace(0, np.pi, 11)
        x = 0.5 * (1 - np.cos(np.linspace(0, np.pi, 13)))
        y = np.interp(x, lp[:10, 0], lp[:10, 1] / lp[:, 1].max())
        P = p + ((x * L - 0.25 * L)[:, None, None] * a + (w * y[:, None] * np.cos(th))[..., None] * l + (1.5 * w * y[:, None] * np.sin(th) - 0.002)[..., None] * k)
        b.add(surface(P[4:], False, k), "slot_upper").add(surface(P[:5], False, k), "lens")
        q = p - 0.13 * L * a + 0.55 * w * k
        b.add(_dome(q - 0.4 * r * k, k, 0.45 * r, 0.8 * r, 5), _colour(colour))
        return b.lamp(kind, q, colour, src)
    b.add(rev([(-0.008, 0), (-0.008, 1.14 * r), (0.002, 1.22 * r), (0.0035, 1.12 * r), (0.0035, 0.98 * r)], p, k), "metal").add(_dome(p + 0.003 * k, k, r, h, 6), "lens")
    b.add(_dome(p + 0.003 * k, k, 0.70 * r, 0.72 * h, 5), _colour(colour))
    return b.lamp(kind, p + 0.5 * h * k, colour, src)


def landing_lamp(p, d=(-1.0, 0.0, 0.0), kind="landR", r=0.06, housing="flush", depth=0.05, src="", material="metal_dark"):
    """Landing or taxi lamp: reflector bowl, lamp, clear cover, shining along d; kind 'landL' | 'landR' | 'taxi'; p = middle of its cover.
      housing  'flush'    bezel ring, everything else behind it: the caller cuts a round hole of radius r into the skin (prop.cowling does it for its `lamps`)
               'pod'      a round housing of its own, 1.6 r long, for a strut or a wing's leading edge       'bracket'  the same on a small arm down to p - 1.5 r;  material = paint of the housing
    -> Bag with the anchor"""
    p, k = A(p), u1(d)
    dp = min(depth, 0.9 * r)
    q = np.linspace(0.18, 1, 7)
    b = Bag([(rev([(-0.0045 - dp * (1 - s ** 2), 0.93 * r * s) for s in q], p, k, crease=80), "chrome")])
    b.add(rev([(0.0, 1.07 * r), (0.0022, 1.05 * r), (0.0022, 0.97 * r), (-0.004, 0.94 * r)], p, k), "metal")
    b.add(_dome(p - 0.003 * k, k, 0.95 * r, 0.055 * r + 0.003, 4, 2.0), "lens")
    b.add(_dome(p - (0.0045 + 0.96 * dp) * k, k, 0.20 * r, 0.30 * r, 5), "light_white").add(rev([(0, 0.10 * r), (0.004, 0.10 * r), (0.004, 0)], p - (0.0045 + 0.96 * dp - 0.30 * r) * k, k, 10), "light_white")
    if housing in ("pod", "bracket"):
        L = 1.6 * r
        b.add(rev([(-L, 0), (-L, 0.45 * r), (-0.86 * L, 0.72 * r), (-0.55 * L, 0.98 * r), (-0.15 * L, 1.07 * r), (0.0, 1.07 * r)], p, k, crease=60), material)
    if housing == "bracket":
        b.add(rod(p - 0.7 * r * k - [0, 0, 0.9 * r], p - 0.7 * r * k - [0, 0, 1.6 * r], 0.010), "metal_dark")
    return b.lamp(kind, p - 0.6 * dp * k, "white", src)
