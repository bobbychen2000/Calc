"""
How a folding leg fits into its aeroplane: the lower skin round it, the opening and its doors, the well, the folding brace, and a check of all of it over the whole travel.

THE RULE FOR A DOOR ON THE LEG.  A plate that lies in the skin while the gear is up, G metres under the retraction bearing, turns with the leg round that bearing.  With the leg down it stands G metres outboard of the leg,
and on the way it goes through the skin's level at every distance up to G tan(angle / 2) outboard of the bearing.  So (1) the skin must come close to the bearing at the leg, although it lies deeper under the folded
wheels: `under()`;  (2) the opening must reach G + the thickness outboard of the bearing;  (3) rods must hold the plate to the leg;  (4) what is left of the opening outboard of the bearing is shut by a door of its own,
hinged at the outer edge.  A plate at the depth of the wheels (0.6 m) stands 0.6 m beside the leg and cuts through the wing.

THE RULE FOR A THIN WING.  Where the leg lies the wing of an airliner is 0.3 to 0.6 m thick; the folded wheels and a brace that folds above the leg need 0.7 to 1.4 m.  So (1) the brace folds flat BESIDE the leg, inside the
height the leg itself takes: `side_brace()`;  (2) the well has two roofs, a low one over the slot of the leg, which rises outboard with the folded leg, and a high one over the wheels: `Roof`;  (3) everything that moves
and the well are held against the upper skin: `faults()`.

Model axes; `swing` angles as a pivot's: degrees about an axis, 0 = gear down.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from lib import gear as G
from lib.details import rbox
from lib.kernel import Bag, Mesh, planar_cap, rotation_about
from lib.surf import Surf, cut, refine
from lib.verify import crossings

A = np.array


# ------------------------------------------------------------------------------------------------ the skin
def ramp(t, a=0.25, b=0.10):
    """0 .. 1 with a straight middle and round ends (share a at the start, b at the end)."""
    t, m = np.clip(t, 0.0, 1.0), 1.0 / (1.0 - 0.5 * (a + b))
    return np.where(t < a, m * t * t / (2 * a), np.where(t > 1 - b, 1 - m * (1 - t) ** 2 / (2 * b), m * (t - 0.5 * a)))


def field(f, xlim, ylim, step=2e-4):
    """Skin given by its height f(x, y) -> Surf over (x, y), its outside down, with .z(x, y); step = reach of the differences its normals are made of."""
    S = Surf(lambda uv: np.stack([uv[:, 0], uv[:, 1], f(uv[:, 0], uv[:, 1])], 1), sign=-1.0, du=step, dv=step, ulim=tuple(xlim), vlim=tuple(ylim))
    S.z = lambda x, y: f(*(q.astype(float) for q in np.broadcast_arrays(np.asarray(x), np.asarray(y))))
    return S


def under(z_leg, z_wheels, y_leg, y_wheels, xlim, ylim, slope=0.0):
    """Lower skin of a wing root: from y = -y_leg outward the plane of the wing (z_leg high at the leg, rising outboard by `slope`), from y = -y_wheels inward z_wheels (the belly fairing), a ramp between.  -> Surf"""
    def z(x, y):
        k = ramp((-y - y_leg) / max(y_wheels - y_leg, 1e-6))
        return (1 - k) * (z_leg + slope * y) + k * z_wheels
    return field(z, xlim, ylim)


def own_skin(path, xlim, ylim, step=0.02):
    """The caller's own aeroplane round the leg.  path = JSON {"axes": "xfwd" | "gltf", "triangles": [x, y, z, x, y, z, ...]}: metres, starboard side, origin on the ground under the retraction bearing, nine numbers a
    triangle.  The lowest triangles along the vertical are the lower skin; from there up, the upper skin is where the open air begins (`_air`), so also under the round side of a fuselage beside the wing.  Surfaces inside the
    aeroplane and gaps under 0.2 m do no harm.  -> (Surf of the lower skin, function (x, y) -> height of the upper skin)"""
    from scipy.ndimage import distance_transform_edt, grey_closing, grey_opening, map_coordinates
    from .gltf import AXES
    d = json.loads(Path(path).read_text(encoding="utf8"))
    T = np.asarray(d["triangles"], float).reshape(-1, 3, 3) @ AXES[d.get("axes", "xfwd")]
    o = A([xlim[0], ylim[0]])
    n = np.ceil((A([xlim[1], ylim[1]]) - o) / step).astype(int) + 1
    low, high, cols, hits = np.full(n, np.inf), np.full(n, -np.inf), [], []
    T = T[((T[..., :2].max(1) >= o) & (T[..., :2].min(1) <= o + n * step)).all(1)]
    for t in T:
        i, j = np.maximum(np.ceil((t[:, :2].min(0) - o) / step - 1e-9), 0).astype(int), np.minimum(np.floor((t[:, :2].max(0) - o) / step + 1e-9), n - 1).astype(int)
        e1, e2 = t[1] - t[0], t[2] - t[0]
        det = e1[0] * e2[1] - e1[1] * e2[0]
        if (j < i).any() or abs(det) < 1e-10:
            continue
        X, Y = np.meshgrid(o[0] + step * np.arange(i[0], j[0] + 1) - t[0, 0], o[1] + step * np.arange(i[1], j[1] + 1) - t[0, 1], indexing="ij")
        u, v = (X * e2[1] - Y * e2[0]) / det, (e1[0] * Y - e1[1] * X) / det
        z, k, box = t[0, 2] + u * e1[2] + v * e2[2], (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9), np.s_[i[0]:j[0] + 1, i[1]:j[1] + 1]
        low[box], high[box] = np.where(k, np.minimum(low[box], z), low[box]), np.where(k, np.maximum(high[box], z), high[box])
        a, b = np.nonzero(k)
        cols.append((a + i[0]) * n[1] + b + i[1]), hits.append(z[k])
    gone = ~np.isfinite(low)
    if gone.mean() > 0.98:
        raise ValueError(f"{path}: no triangle within {xlim[0]:.1f} .. {xlim[1]:.1f} m along and {ylim[0]:.1f} .. {ylim[1]:.1f} m across; the origin is the ground under the retraction bearing")
    c, z = np.concatenate(cols), np.concatenate(hits)
    k = np.lexsort((z, c))
    c, z = c[k], z[k]
    k = np.nonzero((np.diff(c) == 0) & (np.diff(z) > 0.2))[0]                                                   # between two skins of one column: air or the inside?
    air = _air(T, np.r_[o, z.min() - 0.2], np.r_[o + n * step, z.max() + 0.2])
    q = o + step * np.stack([c[k] // n[1], c[k] % n[1]], 1)
    k = k[np.mean([air(np.c_[q, z[k] + f * (z[k + 1] - z[k])]) for f in (np.arange(7) + 0.5) / 7], 0) > 0.5][::-1]      # the lowest such place counts: it is written last
    high.ravel()[c[k]] = z[k]
    low = low[tuple(distance_transform_edt(gone, return_distances=False, return_indices=True))]                 # beside the aeroplane: the height of its nearest edge, and no thickness
    high = np.where(gone, low, high)
    a, b = grey_opening(low, 5), grey_closing(high, 5)                                                         # hairline cracks between its triangles: a few points lie on the surface behind them
    low, high = np.where(low - a > 0.03, a, low), np.where(b - high > 0.03, b, high)

    def at(g):
        def h(x, y):
            x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
            return map_coordinates(g, [(x.ravel() - o[0]) / step, (y.ravel() - o[1]) / step], order=1, mode="nearest").reshape(x.shape)
        return h
    return field(at(low), xlim, ylim, 1.5 * step), at(high)


def _air(T, lo, hi, h=0.04, share=0.08):
    """The open air round triangles T: cells of h metres that are seen from outside from more than `share` of 54 directions.  (Not: that can be reached from outside.  The meshes of finished airliners have gaps at the wing
    root, through which one would reach the cabin; almost nothing is seen through them.)  -> function (points (n, 3)) -> bool"""
    n = np.ceil((hi - lo) / h).astype(int) + 1
    wall = np.zeros(n, bool)
    for t in T:
        k = int(np.ceil(np.linalg.norm(t - np.roll(t, 1, 0), axis=1).max() / (0.45 * h))) + 1
        u, v = np.meshgrid(np.linspace(0, 1, k), np.linspace(0, 1, k))
        w = u + v <= 1 + 1e-9
        q = np.floor((t[0] + u[w][:, None] * (t[1] - t[0]) + v[w][:, None] * (t[2] - t[0]) - lo) / h).astype(int)
        q = q[((q >= 0) & (q < n)).all(1)]
        wall[q[:, 0], q[:, 1], q[:, 2]] = True
    up, down = np.logical_or.accumulate(wall, 2), np.logical_or.accumulate(wall[:, :, ::-1], 2)[:, :, ::-1]
    free, count = ~(up & down), np.zeros(n, np.uint8)                                                           # nothing above or nothing below: what light comes in through at the sides of the box
    for ax in range(3):
        W, F, C = (np.moveaxis(q, ax, 0) for q in (~wall, free, count))
        for sg in (1, -1):
            for a, b in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1), (0.5, 0.5), (0.5, -0.5), (-0.5, 0.5), (-0.5, -0.5)):
                lit = None
                for k, i in enumerate(range(len(W))[::sg]):
                    new = F[i].copy()                                                                           # the edges of the layer
                    if lit is not None:
                        da, db = (int(np.floor(k * q + 0.5) - np.floor((k - 1) * q + 0.5)) for q in (a, b))
                        A_, B_ = new.shape
                        new[max(da, 0):A_ + min(da, 0), max(db, 0):B_ + min(db, 0)] = lit[max(-da, 0):A_ + min(-da, 0), max(-db, 0):B_ + min(-db, 0)]
                    lit = new & W[i]
                    C[i] += lit
    seen = count > share * 54

    def f(P):
        q = np.clip(np.floor((np.asarray(P) - lo) / h).astype(int), 0, n - 1)
        return seen[q[:, 0], q[:, 1], q[:, 2]]
    return f


def sheet(S, opening, pad=(0.35, 0.35, 0.35, 1.30)):
    """The skin round an opening (margins fore, aft, port, starboard in metres) with the hole cut out.  -> Mesh"""
    lo, hi = opening.lo - [pad[0], pad[2]], opening.hi + [pad[1], pad[3]]
    m = S.grid(np.linspace(lo[0], hi[0], 25), np.linspace(lo[1], hi[1], 41))
    g = S.metric(lambda Q: opening.sdf(Q[:, 0], Q[:, 1]))
    m = cut(S, refine(S, m, [(g, 0.03)], levels=4, sag=0.0007), g)[1]
    return Mesh(m.V, m.F, m.N)


def along(P, S, step=0.08):
    """Corners of an outline (n, 2) -> points of the closed line on the skin (m, 3), one at least every `step` metres wherever the skin is not level or not straight, so that straight lines between them stay on it."""
    out = []
    for p, q in zip(P, np.roll(P, -1, 0)):
        k = max(1, int(np.ceil(np.linalg.norm(q - p) / step - 1e-6)))
        c = S.P(p + (q - p) * np.linspace(0, 1, k + 1)[:, None])
        out.append(c[:-1] if np.ptp(c[:, 2]) > 5e-4 else c[:1])
    return np.vstack(out)


class Roof:
    """Roof of the well of a leg that folds across a wing: `low` (z at y = 0, slope) over the slot x0 .. x1 in which the leg lies and as far inboard as y = -y_r; `high` over the wheels, inboard of that.  Where the opening
    is already as wide as the wheels (y < -y_b) but the roof still low (y_r > y_b), a wheel comes in beside the slot on its arc round the bearing: there the roof lies just over its way (`over`), so that it does not fill
    the root of the wing more than it must."""

    def __init__(self, S, ring, x0, x1, y_b, y_r, low, high):
        self.S, self.ring, self.x0, self.x1, self.y_b, self.y_r, self.low, self.high, self.beside = S, ring, x0, x1, y_b, y_r, low, high, {}

    def slot(self, y):
        return self.low[0] + self.low[1] * y

    def rim(self, x):
        """Outboard end of the wide part of the opening at x, not farther inboard than the step."""
        p, q = self.ring, np.roll(self.ring, -1, 0)
        k = (np.abs(q[:, 0] - p[:, 0]) > 1e-9) & (np.minimum(p[:, 0], q[:, 0]) <= x + 1e-7) & (np.maximum(p[:, 0], q[:, 0]) >= x - 1e-7)
        y = (p[:, 1] + (x - p[:, 0]) / np.where(np.abs(q[:, 0] - p[:, 0]) > 1e-9, q[:, 0] - p[:, 0], 1.0) * (q[:, 1] - p[:, 1]))[k]
        y = y[y < -self.y_b + 1e-6]
        return max(float(y.max()), -self.y_r) if len(y) else -self.y_b

    def over(self, P, upper=None, edge=0.022, clear=0.025, m=13, n=7):
        """Lays the two pieces beside the slot over the points P (n, 3) of everything that moves: `clear` metres above them and `edge` above the skin, under the skin `upper` where that is lower."""
        p, q = self.ring, np.roll(self.ring, -1, 0)
        k = (p[:, 1] + self.y_r) * (q[:, 1] + self.y_r) <= 0
        x = np.r_[p[k, 0], q[k, 0]]
        P = P[(P[:, 1] > -self.y_r - 0.08) & (P[:, 1] < -self.y_b + 0.08)]
        for s, a, b in ((-1, x.min(), self.x0), (1, x.max(), self.x1)):
            xx, t = np.linspace(a, b, m), np.linspace(0.0, 1.0, n)
            Y = np.stack([-self.y_r + t * (self.rim(u) + self.y_r) for u in xx])
            Z = np.zeros_like(Y)
            for i, u in enumerate(xx):
                Q = P[np.abs(P[:, 0] - u) < 0.5 * abs(b - a) / (m - 1) + 0.03]
                gx, gy = 0.5 * abs(b - a) / (m - 1), 0.5 * abs(Y[i, 0] - Y[i, -1]) / (n - 1)
                for j, y in enumerate(Y[i]):
                    need = Q[np.abs(Q[:, 1] - y) < gy + 0.03, 2].max(initial=-9.0)
                    v = [(x_, -self.y_r + min(max(t[j] + f / (n - 1), 0.0), 1.0) * (self.rim(x_) + self.y_r)) for x_ in np.clip(u + 2 * gx * np.linspace(-1, 1, 7), min(a, b), max(a, b)) for f in np.linspace(-1, 1, 7)]
                    ground = float(self.S.z(*np.transpose(v)).max())                                            # of the skin in the opening as far as the next points: its steep side must not be cut
                    z = max(ground + edge, need + clear)
                    Z[i, j] = max(min(z, float(upper(u, y)) - 0.006), need + 0.004, float(self.S.z(u, y)) + 0.012) if upper else z
            self.beside[s] = xx, t, Z
        return self

    def side(self, x, y):
        """Height of the roof beside the slot."""
        xx, t, Z = self.beside[-1 if x < 0.5 * (self.x0 + self.x1) else 1]
        i = np.clip(abs(x - xx[0]) / max(abs(xx[-1] - xx[0]), 1e-9), 0, 1) * (len(xx) - 1)
        j = np.clip((y + self.y_r) / max(self.rim(x) + self.y_r, 1e-6), 0, 1) * (len(t) - 1)
        a, b = min(int(i), len(xx) - 2), min(int(j), len(t) - 2)
        i, j = i - a, j - b
        return float((1 - i) * ((1 - j) * Z[a, b] + j * Z[a, b + 1]) + i * ((1 - j) * Z[a + 1, b] + j * Z[a + 1, b + 1]))

    def z(self, x, y):
        """Height of the roof over any point of the opening."""
        return self.high if y < -self.y_r else self.slot(y) if self.x0 <= x <= self.x1 or y > -self.y_b or not self.beside else self.side(x, y)


def _ring(P):
    """Outline counter-clockwise, without twins."""
    P = P if np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]) > 0 else P[::-1]
    return P[np.linalg.norm(P - np.roll(P, 1, 0), axis=1) > 1e-6]


def _half(P, k, v, sg):
    """Outline (n, 2) cut by the line where coordinate k is v, the side sg * (P[k] - v) > 0 kept."""
    out = []
    for p, q in zip(P, np.roll(P, -1, 0)):
        a, b = sg * (p[k] - v), sg * (q[k] - v)
        if a >= 0:
            out.append(p)
        if a * b < 0:
            out.append(p + (q - p) * a / (a - b))
    return A(out)


def well(S, opening, roof, liner="gear_bay", frame=0.03, crease=0.8):
    """Liner over an opening: walls that stand exactly on its outline, two frames across, a roof at the height `roof` or a Roof with its steps.  (lib.gear.well() takes its walls from the rim of a cut mesh, a few millimetres
    off in the corners, and rounds the shading of sharp ones.)  -> Bag"""
    R = roof if isinstance(roof, Roof) else None
    P = _ring(opening.pts)
    if R:                                                                                                       # corners where the roof changes its height
        for k, v in ((1, -R.y_r), (0, R.x0), (0, R.x1), *((0, u) for g in R.beside.values() for u in g[0])):
            Q = []
            for p, q in zip(P, np.roll(P, -1, 0)):
                Q.append(p)
                if (p[k] - v) * (q[k] - v) < -1e-12:
                    Q.append(p + (q - p) * (v - p[k]) / (q[k] - p[k]))
            P = A(Q)
        P = P[np.linalg.norm(P - np.roll(P, 1, 0), axis=1) > 1e-6]
    E = np.roll(P, -1, 0) - P
    n = np.stack([-E[:, 1], E[:, 0]], 1) / np.linalg.norm(E, axis=1)[:, None]                                  # of each piece of wall, into the well (outline counter-clockwise)

    def height(q, inside):
        """Of the roof over the point q of a wall whose inner side is at `inside`"""
        if not R:
            return roof
        if inside[1] < -R.y_r:
            return R.high
        return R.slot(q[1]) if R.x0 < inside[0] < R.x1 or inside[1] > -R.y_b or not R.beside else R.side(*q)
    V, N, F = [], [], []

    def quad(p, m):
        o = len(V)
        V.extend(p), N.extend(m)
        F.extend([[o, o + 2, o + 1], [o, o + 3, o + 2]])
    for i in range(len(P)):
        ends = [n[i] + n[j] if n[i] @ n[j] > crease else n[i] for j in (i - 1, (i + 1) % len(P))]
        k = max(1, int(np.ceil(np.linalg.norm(E[i]) / 0.05)))                                                   # the skin may slope along a straight piece
        for a in range(k):
            q = P[i] + E[i] * np.array([[a / k], [(a + 1) / k]])
            z0, up = S.P(q)[:, 2], [height(v, q.mean(0) + 1e-3 * n[i]) for v in q]
            m = [e / np.linalg.norm(e) for e in ends]
            w = [(1 - a / k) * m[0] + a / k * m[1], (1 - (a + 1) / k) * m[0] + (a + 1) / k * m[1]]
            quad([[*q[0], z0[0]], [*q[1], z0[1]], [*q[1], up[1]], [*q[0], up[0]]], [[*(v / np.linalg.norm(v)), 0.0] for v in (w[0], w[1], w[1], w[0])])
    caps, bay = [(np.c_[P, np.full(len(P), roof)], (0, 0, -1.0))] if not R else [], P
    if R:
        slot = lambda Q: np.c_[Q, R.slot(Q[:, 1])]
        bay, down = _half(P, 1, -R.y_r, -1), (0, R.low[1], -1.0)
        caps = [(np.c_[bay, np.full(len(bay), R.high)], (0, 0, -1.0)), (slot(_half(P, 1, -R.y_b + 1e-6, 1)), down)]
        if R.beside:
            caps.append((slot(A([[R.x0, -R.y_r], [R.x1, -R.y_r], [R.x1, -R.y_b], [R.x0, -R.y_b]])), down))
        step = [(R.x0, R.slot(-R.y_r)), (R.x1, R.slot(-R.y_r))]
        for s, (xx, t, Z) in R.beside.items():                                                                  # the roof over the wheels' way beside the slot, and the slot's walls over it
            g = np.stack([np.c_[np.full(len(t), u), -R.y_r + t * (R.rim(u) + R.y_r), z] for u, z in zip(xx, Z)])
            for a in range(len(xx) - 1):
                for b in range(len(t) - 1):
                    c = [g[a, b], g[a, b + 1], g[a + 1, b + 1], g[a + 1, b]]
                    m = np.cross(c[2] - c[0], c[3] - c[1])
                    quad(c, [m * (-1 if m[2] > 0 else 1) / max(np.linalg.norm(m), 1e-9)] * 4)
            for a, b in zip(g[-1], g[-1][1:]):
                quad([a, b, [*b[:2], R.slot(b[1])], [*a[:2], R.slot(a[1])]], [[-s, 0, 0]] * 4)
            step = [*step, *zip(xx[-1:], Z[-1:, 0]), *zip(xx[::-1], Z[::-1, 0])] if s > 0 else [*zip(xx, Z[:, 0]), *step]
        for (xa, za), (xb, zb) in zip(step, step[1:]):                                                          # the step up to the wheels
            if xb - xa > 1e-6:
                quad([[xa, -R.y_r, za], [xb, -R.y_r, zb], [xb, -R.y_r, R.high], [xa, -R.y_r, R.high]], [[0, -1.0, 0]] * 4)
    m = Mesh(A(V), A(F), A(N))
    fn = np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]])
    m.F = np.where((np.sum(fn * m.N[m.F].sum(1), 1) < 0)[:, None], m.F[:, ::-1], m.F)
    b = Bag([(m, liner)] + [(planar_cap(q, d), liner) for q, d in caps])
    top, lo, hi, e = R.high if R else roof, bay.min(0), bay.max(0), np.roll(bay, -1, 0) - bay
    for i in range(1, 3) if frame > 0.008 else ():
        x = lo[0] + (hi[0] - lo[0]) * i / 3
        t = (x - bay[:, 0]) / np.where(np.abs(e[:, 0]) < 1e-9, np.inf, e[:, 0])
        y = np.sort((bay[:, 1] + t * e[:, 1])[(t >= 0) & (t < 1) & (np.abs(e[:, 0]) >= 1e-9)])
        if len(y) > 1:
            b.add(rbox([x, 0.5 * (y[0] + y[-1]), top - 0.5 * frame], (0.012, y[-1] - y[0], frame), 0.002, None, 1), liner)
    return b


# ------------------------------------------------------------------------------------------------ the travel
def swing(V, T, axis, deg, n=25):
    """Points in n positions of the leg from down (0) to up (deg).  -> (n, len(V), 3)"""
    return np.stack([V @ (M := rotation_about(axis, np.radians(a), T))[:3, :3].T + M[:3, 3] for a in np.linspace(0.0, deg, n)])


def verts(bag):
    return np.vstack([m.V for m, _ in bag.meshes])


def points(bag, step=0.05):
    """The vertices of a Bag and points at most `step` metres apart along its longer edges (a smooth strut has corners at its two ends only)."""
    out = []
    for m, _ in bag.meshes:
        e = np.unique(np.sort(np.concatenate([m.F[:, [0, 1]], m.F[:, [1, 2]], m.F[:, [2, 0]]]), 1), axis=0)
        a, d = m.V[e[:, 0]], m.V[e[:, 1]] - m.V[e[:, 0]]
        k = np.ceil(np.linalg.norm(d, axis=1) / step).astype(int)
        out += [m.V] + [a[k == n] + d[k == n] * t for n in np.unique(k[k > 1]) for t in np.arange(1, n) / n]
    return np.vstack(out)


def lean(way, hinge, reach, clear=0.035):
    """How far past the vertical (deg) a door must open that hangs from `hinge` = (y, z) at the outer edge and is `reach` long, so that points `way` (n, 3) of a leg passing inboard of it stay `clear` metres away."""
    dy, dz = way[:, 1] - hinge[0], hinge[1] - way[:, 2]
    r = np.hypot(dy, dz)
    k = (dz > 0) & (r > 1.2 * clear) & (r < reach + clear)
    need = np.degrees(np.arctan2(dy[k], dz[k]) + np.arcsin(clear / r[k])) if k.any() else np.zeros(1)
    return float(np.clip(np.ceil(need.max()), 4.0, 85.0))


# ------------------------------------------------------------------------------------------------ the brace
def folding_brace(T, foot, fold, axis, deg, hold, off, over, spread=0.80):
    """Places a two-link brace that folds clear above the leg: it holds the leg `hold` metres down its line T -> foot, `off` metres from that line on the side the leg folds to (unit vector `fold`), and hangs on the
    airframe `spread` x hold to that side, `over` metres above the line of the folded leg.  The links are unequal by 0.8 of the shortest distance of their ends, which keeps the knee low; `bend` is the mean of the
    knee's sides over the travel, so that the knee never changes sides (lib.gear.solve_knee takes the side where knee @ bend > 0).  -> dict(P0, P1, L1, L2, bend, rise)"""
    T, foot, fold, z = A(T), A(foot), A(fold), A([0, 0, 1.0])
    u = (foot - T) / np.linalg.norm(foot - T)
    f = fold - (fold @ u) * u
    P1 = T + hold * u + off * f / np.linalg.norm(f)
    us = rotation_about(axis, np.radians(deg))[:3, :3] @ u                                                      # the leg's line when it is up
    P0 = T + spread * hold * fold + (spread * hold * us[2] / (us @ fold) + over) * z
    P0[0 if abs(fold[1]) > 0.5 else 1] = P1[0 if abs(fold[1]) > 0.5 else 1]                                     # both ends in one plane square to the axis
    way = swing(P1[None], T, axis, deg, 181)[:, 0] - P0
    D = np.linalg.norm(way, axis=1)
    total, diff = 1.004 * D[0], 0.8 * D.min()
    L1, L2 = 0.5 * (total - diff), 0.5 * (total + diff)
    side = np.cross(A(axis, float), way / D[:, None])
    side *= np.sign(side[-1] @ z)
    bend = side[0] / np.linalg.norm(side[0]) + side[-1] / np.linalg.norm(side[-1])
    bend /= np.linalg.norm(bend)
    if D.max() > D[0] + 1e-6 or (side @ bend).min() < 0.05:
        raise ValueError(f"brace: the links do not fold with the leg held {hold:.2f} m below its bearing")
    a = (L1 ** 2 - L2 ** 2 + D ** 2) / (2 * D)
    knee = P0 + way / D[:, None] * a[:, None] + side * np.sqrt(np.maximum(L1 ** 2 - a ** 2, 0.0))[:, None]
    return dict(P0=P0, P1=P1, L1=float(L1), L2=float(L2), bend=bend.tolist(), top=float(knee[:, 2].max()))


def _apart(P, a, b):
    """Distance of points P from the pieces of line a .. b (all (..., 2))."""
    d, q = b - a, P - a
    t = np.clip(np.sum(q * d, -1) / np.maximum(np.sum(d * d, -1), 1e-12), 0, 1)
    return np.linalg.norm(q - t[..., None] * d, axis=-1)


def side_brace(hold, inset, deg, r, r_b, reach, lift=0.0, limit=None, floor=None, n=61):
    """Two-link brace in a plane beside the leg, which folds flat into the height that the leg itself takes, so that a thin wing holds both.  Plane coordinates from the bearing: (inboard, up), square to the retraction axis.
      hold, inset   where the leg's line is, gear down, at the place that is held: `hold` metres down, `inset` inboard;  deg = the folding angle;  r, r_b = radii of leg and links;  reach = how far inboard its upper end may lie
      lift          how much higher than the leg the brace has to lie in its own plane to be level with it (a leaning leg has a tilted axis)
      limit, floor  functions (inboard) -> height that no piece may pass, and of the door on the leg when the gear is up; None = the edges of the folded leg
    Of all bearings and lengths of the links it takes, among those whose pieces stay clear of each other, of the trunnion and of the door on the leg at every angle, the one nearest to a brace that stands out as far as
    it holds the leg.  -> dict(P0, P1, L1, L2, bend, knee, top) in plane coordinates, or None"""
    end, th = np.radians(deg), np.radians(np.linspace(0, deg, n))
    c, s_, half = np.cos(th), np.sin(th), 1.2 * r
    line = lambda i: i * (inset * np.sin(end) - hold * np.cos(end)) / (inset * np.cos(end) + hold * np.sin(end)) + lift    # of the folded leg
    limit, floor = limit or (lambda i: line(i) + half), floor or (lambda i: line(i) - half)
    rk, pin, best = 1.35 * r_b, 1.2 * r_b, None
    cb, sb = np.cos(end - th), np.sin(end - th)                                                                 # turns what is seen at each angle to where the leg is up
    for off in (0.0, 0.3 * r, 0.6 * r, -0.3 * r):
        P1 = (inset + off + lift) * np.stack([c, s_], 1) + hold * np.stack([s_, -c], 1)
        for out in np.arange(0.45, 1.16, 0.05):
            for up in np.linspace(-0.75, 0.75, 7):
                P0 = A([out * hold, line(out * hold) + up * r])
                w = P1 - P0
                D = np.linalg.norm(w, axis=1)
                if D[0] < D.max() - 1e-6 or D.min() < 0.08 * hold or P0[0] + pin > reach or P0[1] + pin > limit(P0[0]) or P0[1] - pin < floor(P0[0]):
                    continue
                u = w / D[:, None]
                for k in (0.6, 0.8, 0.9, 0.95, 0.98, 0.995):
                    L1, L2 = 0.5 * (1.004 * D[0] - k * D.min()), 0.5 * (1.004 * D[0] + k * D.min())
                    t = (L1 ** 2 - L2 ** 2 + D ** 2) / (2 * D)
                    h = np.sqrt(np.maximum(L1 ** 2 - t ** 2, 0.0))
                    for sg in (1.0, -1.0):
                        p = sg * np.stack([-u[:, 1], u[:, 0]], 1)
                        bend = p[0] + p[-1]
                        if (bend @ bend) < 1e-3 or (p @ bend).min() < 0.05 * np.linalg.norm(bend):
                            continue
                        K = P0 + t[:, None] * u + h[:, None] * p
                        legs = K[:, 0] * cb - K[:, 1] * sb, K[:, 0] * sb + K[:, 1] * cb                         # the knee as the leg sees it: its door comes along
                        if (K[:, 1] + rk > limit(K[:, 0])).any() or K[:, 0].max() + rk > reach or (legs[1] - rk < floor(legs[0])).any():
                            continue
                        room = min(_apart(np.zeros(2), P0[None], K).min(), _apart(np.zeros(2), K, P1).min()) - 1.1 * r - rk
                        pins = min(_apart(P0, K, P1).min() - 2.45 * r_b, _apart(P1, P0[None], K).min() - 2.9 * r_b)
                        if room < 0.004 or pins < 0.002 or np.linalg.norm(np.diff(K, axis=0), axis=1).max() > 0.13 * L1:
                            continue
                        cost = abs(out - 0.9) + 0.4 * abs(up) + 0.5 * abs(off) / r + 0.6 * max(0.0, 0.03 - pins) / 0.03 + 0.3 * max(0.0, 0.18 * hold - D.min()) / hold
                        if best is None or cost < best[0]:
                            best = cost, dict(P0=P0, P1=P1[0], L1=float(L1), L2=float(L2), bend=bend / np.linalg.norm(bend), knee=K, top=float(max(K[:, 1].max() + rk, P0[1] + pin)))
    return best and best[1]


# ------------------------------------------------------------------------------------------------ the check
def _soup(meshes):
    T = [m.V[m.F] for m, mat in meshes if m.nf and not mat.startswith(("seam", "rivet_row"))]
    return np.concatenate(T) if T else np.zeros((0, 3, 3))


def faults(parts, steps=13, depth=0.0015):
    """Goes through the travel of a gear made by builders.gear_main or gear_nose and looks where solid things pass through each other: leg, wheels, brace and doors through the skin round the opening (it reaches 1.3 m
    outboard, also when skin=0) and through the walls and the roof of the well; doors through the leg, the wheels, the brace and each other; the brace through the leg, away from its lug.  Where the caller told how
    high his upper skin lies (info 'upper'), all of these and the well are held against it.  -> [(text, metres)], the worst place of each pair"""
    from . import gltf
    top = next(p for p in parts if p.pivot and p.pivot["kind"] == "gear")
    skin, upper = top.info.get("skin"), top.info.get("upper")
    rb = top.info.get("lug", 0.0)
    worst = {}

    def over(k, X, g):
        X = X.reshape(-1, 3)
        d = X[:, 2] - upper(X[:, 0], X[:, 1])
        j = np.nonzero(d > depth)[0]                                                                            # beside a steep skin: as high as it is 2 cm away
        if len(j):
            d[j] = X[j, 2] - np.max([upper(X[j, 0] + a, X[j, 1] + b) for a, b in ((0, 0), (0.02, 0), (-0.02, 0), (0, 0.02), (0, -0.02))], 0)
        i = int(d.argmax())
        if d[i] > max(depth, worst.get((k, "your upper skin"), (0,))[0]):
            worst[k, "your upper skin"] = (float(d[i]), g, X[i])

    def look(a, b, X, Y, g, free=None):
        P, d = crossings(X, Y)
        if free is not None and len(P):
            k = np.linalg.norm(P - free[0], axis=1) > free[1]
            P, d = P[k], d[k]
        if len(d) and d.max() > max(depth, worst.get((a, b), (0,))[0]):
            i = int(d.argmax())
            worst[a, b] = (float(d[i]), g, P[i])
    turn = max([0.0] + [p.pivot.get("max_deg", 0.0) for p in parts if p.pivot and p.pivot["kind"] == "steer"])
    for state in [{"gear": float(g)} for g in np.linspace(1.0, 0.0, steps)] + ([{"gear": 1.0, "steer": v} for v in (-turn, -0.5 * turn, 0.5 * turn, turn)] if turn else []):
        g, Q = state["gear"], gltf.posed(parts, state)
        q = {k: _soup([t for p in Q if f(p) for t in p.meshes]) for k, f in (
            ("the leg", lambda p: p.id.startswith(("gear_main", "gear_nose", "nose_steer"))), ("a wheel", lambda p: p.id.startswith("wheel")), ("the brace", lambda p: p.id.startswith("brace")))}
        doors = {f"door {p.id[10:]}": _soup(p.meshes) for p in Q if p.id.startswith("gear_door")}
        well = _soup([t for p in Q if p.id == "well" for t in p.meshes if t[1] != "livery_side"])
        for k, X in {**q, **doors}.items():
            if skin is not None and len(X):
                look(k, "the skin beside the opening", X, skin, g)
            if len(well) and len(X):
                look(k, "the wall or the roof of the well", X, well, g)
            if upper and len(X):
                over(k, X, g)
        if upper and len(well):
            over("the well", well, g)
        names = list(doors)
        for i, k in enumerate(names):
            for j, X in q.items():
                if len(X):
                    look(k, j, doors[k], X, g)
            for j in names[i + 1:]:
                look(k, j, doors[k], doors[j], g)
        if len(q["the brace"]):
            up = next(p for p in parts if p.pivot and p.pivot["kind"] == "brace" and p.pivot["role"] == "upper")
            B = (gltf.pose(parts, state)[up.pivot["gear"]] @ np.r_[up.pivot["B0"], 1])[:3]
            look("the brace", "the leg", q["the brace"], q["the leg"], g, (B, rb))
            look("the brace", "a wheel", q["the brace"], q["a wheel"], g)
            lo = next(p for p in Q if p.parent == up.id)
            K = (gltf.pose(parts, state)[lo.id] @ np.r_[lo.pivot["origin"], 1])[:3]
            look("one link of the brace", "the other", _soup(next(p for p in Q if p.id == up.id).meshes), _soup(lo.meshes), g, (K, rb))
    return [(f"{a} goes through {b}: {1000 * d:.0f} mm with the gear at {g:.2f} (x {P[0]:.2f}, y {P[1]:.2f}, {P[2]:.2f} m up)", d) for (a, b), (d, g, P) in worst.items()]


def _gap(P, T):
    """Smallest distance of points (n, 3) from triangles (k, 3, 3)."""
    a, ab, ac = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    best = np.inf
    for p in np.array_split(P, max(1, len(P) * len(T) // 400_000)):
        for o, u, v in ((a, ab, ac), (a, ab, None), (a, ac, None), (T[:, 1], ac - ab, None)):                  # the face, then its three edges
            q = p[:, None] - o[None]
            uu, qu = np.sum(u * u, 1), np.sum(q * u, 2)
            if v is None:
                s = np.clip(qu / np.maximum(uu, 1e-18), 0, 1)
                d = q - s[..., None] * u
            else:
                vv, uv, qv = np.sum(v * v, 1), np.sum(u * v, 1), np.sum(q * v, 2)
                k = np.maximum(uu * vv - uv * uv, 1e-18)
                s, t = (qu * vv - qv * uv) / k, (qv * uu - qu * uv) / k
                d = np.where(((s >= 0) & (t >= 0) & (s + t <= 1))[..., None], q - s[..., None] * u - t[..., None] * v, 9.0)
            best = min(best, float(np.sqrt(np.sum(d * d, 2).min())))
    return best


def pieces(bag, touch=0.004):
    """The loose pieces of a Bag or a Part: meshes are split where they do not hang together; two pieces that go through each other or come within `touch` metres are one.  -> [vertices (n, 3) of each piece], largest
    first"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    T = np.concatenate([m.V[m.F] for m, _ in bag.meshes])
    F = np.unique(np.round(T.reshape(-1, 3) / 2e-4).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1, 3)      # corners in the same place are one, whatever mesh they come from
    group = lambda i, j, n: connected_components(coo_matrix((np.ones(len(i)), (i, j)), (n, n)), directed=False)
    n, lab = group(np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]], F.max() + 1)
    bits = [T[lab[F[:, 0]] == k] for k in range(n)]
    lo, hi = A([b.min((0, 1)) for b in bits]) - touch, A([b.max((0, 1)) for b in bits]) + touch
    box = lambda X, i: X[((X.max(1) >= lo[i]) & (X.min(1) <= hi[i])).all(1)]

    def one(i, j):
        if (lo[i] > hi[j]).any() or (lo[j] > hi[i]).any():
            return False
        if len(crossings(bits[i], bits[j])[0]):
            return True
        X, Y = box(bits[i], j), box(bits[j], i)
        return len(X) > 0 and len(Y) > 0 and min(_gap(np.unique(X.reshape(-1, 3), axis=0), Y), _gap(np.unique(Y.reshape(-1, 3), axis=0), X)) < touch
    pair = A([(i, j) for i in range(n) for j in range(i + 1, n) if one(i, j)] or [(0, 0)])
    n, lab = group(pair[:, 0], pair[:, 1], n)
    return sorted((np.concatenate([bits[i].reshape(-1, 3) for i in np.nonzero(lab == k)[0]]) for k in range(n)), key=len, reverse=True)
