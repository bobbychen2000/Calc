"""
Embraer Phenom 300: the calls that turn params.py into parts (package T3).  The Gulfstream imports the functions that suit both jets (type_module('e55p', 'build_type')).

  airframe in level axes: make_body, make_wing, make_tail, make_engines, make_interior, make_details, make_far    ->    ctx.att.pose()
  gear in parked axes: make_gear (the tyres stand on z = 0)
"""
from __future__ import annotations
import numpy as np

from scipy.interpolate import PchipInterpolator, RectBivariateSpline

from lib import coarse, details, gear, glazing, interior, nacelle, tail, verify, wing
from lib.assemble import both, new_part
from lib.body import Body, cut, refine, tidy, unpinched, wall, welded
from lib.kernel import Bag, Mesh, Opening, Outline, boundary_loops, grid_count, grid_step, grid_surface, naca4c, planar_cap, res, smin
from lib.surf import Surf, rounded_and, unit

A = np.array


class FairedBody(Body):
    """A Body (the pressure hull) whose lower half runs smoothly into a wing-to-body fairing: at every station the section is the outer envelope, seen from the hull's widest height, of the hull and of a
    fairing with its own keel, half breadth, middle height (lines over the station) and height of its side above the middle; blend (m) = how softly the two run into each other.  Everything lib/ does with a Body works on the sum."""

    def __init__(self, fairing, **kw):
        super().__init__(**kw)
        from lib.body import SmoothLine
        k, h = (A(fairing[n], float) for n in ("keel", "half"))
        self.f0, self.f1 = max(k[0, 0], h[0, 0]), min(k[-1, 0], h[-1, 0])
        line = lambda t: SmoothLine(t, t[0, 0], t[-1, 0], ("open", "open"))
        self._fk, self._fh, self._fz, self._ft, self._fm = line(k), line(h), line(A(fairing["mid"], float)), float(fairing["top"]), float(fairing.get("belly", 2.0))
        mid, low, up = SmoothLine(kw["zmw"], self.x0, self.x1, self.ends), self.z_bot, self.z_top
        self.z_mw = lambda x: np.clip(mid(x), low(x) + 0.08 * (up(x) - low(x)), up(x) - 0.08 * (up(x) - low(x)))          # of the hull, whatever hangs below it
        self.hull_bot, self._fb, self._clean = low, float(fairing["blend"]), bool(fairing.get("clean"))              # clean: the blend acts on the stations of the fairing only.  Without it the keel comes out up to a
        #                                                                                                                sixth of the blend too low wherever the hull is less deep than the blend: the tip of the nose does not close
        self.z_bot = lambda x: self.z_mw(x) - self._deep(np.asarray(x, float))
        self._box = self._box or (lambda x: None)                                       # sections are solved by bisection, not in closed form

    def _reach(self, x, dy, dz):
        """Distance from the hull's middle (0, z_mw) to the fairing's outline in the direction (dy, dz <= 0), a unit vector; 0 outside the fairing's stations.  Below its own middle the fairing is a
        super-ellipse of exponent `belly` (2 = an ellipse, more = flatter underneath); above it its side runs in an S up to `top` metres higher, where it lies just inside the hull."""
        x, dy, dz = np.broadcast_arrays(np.asarray(x, float), np.abs(dy), dz)
        zc, zb, m = self.z_mw(x), self._fz(x), self._fm
        wb, hl, zt = np.maximum(self._fh(x), 0.02), np.maximum(zb - self._fk(x), 0.02), np.minimum(zb + self._ft, zc)
        n = self.n_bot(x)
        yh = 0.955 * self.half_w(x) * np.maximum(1 - np.clip((zc - zt) / np.maximum(zc - self.hull_bot(x), 1e-6), 0, 1) ** n, 0.0) ** (1 / n)

        def side(z):
            t, d = np.clip((z - zb) / np.maximum(zt - zb, 1e-6), 0, 1), np.maximum(z - zt, 0.0)
            return wb + (yh - wb) * t * t * (3 - 2 * t) - 0.8 * d * d / (d + 0.15)
        far = 4 * (wb + hl)
        rb = np.where(dz < -1e-6, np.minimum(np.maximum(zc - zb, 0.0) / np.maximum(-dz, 1e-6), far), far)          # where the ray passes the height of the middle
        below = dy * rb < wb
        lo, hi = np.where(below, rb, 0.0), np.where(below, rb + far, rb)
        for _ in range(34):
            r = 0.5 * (lo + hi)
            z = zc + dz * r
            q = np.where(below, (dy * r / wb) ** m + (np.maximum(zb - z, 0.0) / hl) ** m < 1, dy * r < side(z))
            lo, hi = np.where(q, r, lo), np.where(q, hi, r)
        return np.where((x > self.f0) & (x < self.f1), 0.5 * (lo + hi), 0.0)

    def _soft(self, x, a, b, dz):
        """Smooth envelope of the two radii: it differs from the larger one only where they are closer than the blend; that fades out where the direction is level, so that the upper half joins without a step."""
        u = np.clip(-dz / 0.35, 0, 1)
        k = self._fb * u * u * (3 - 2 * u) * (np.where(b > 0, 1.0, 0.0) if self._clean else 1.0) + 1e-9
        return np.maximum(a, b) + k / 6 * np.maximum(1 - np.abs(a - b) / k, 0.0) ** 3

    def _deep(self, x):
        hull = self.z_mw(x) - self.hull_bot(x)
        return self._soft(x, hull, self._reach(x, np.zeros_like(x), np.full_like(x, -1.0)), np.full_like(x, -1.0))

    _fb = None                                                                          # (Body's constructor asks for a section before the fairing is there)

    def _rho(self, x, s, c, up, w, h):
        if self._fb is None:
            return super()._rho(x, s, c, up, w, h)
        n = np.where(up, self.n_top(x), self.n_bot(x))
        with np.errstate(divide="ignore", under="ignore"):
            top = (s ** n + c ** n) ** (-1.0 / n)
            hh = np.maximum(self.z_mw(x) - self.hull_bot(x), 1e-9)
            low = (s ** n + (c * h / hh) ** n) ** (-1.0 / n)
        if np.all(up):
            return top
        L = np.maximum(np.hypot(w * s, h * c), 1e-9)
        dz = -h * c / L
        r = self._soft(x, low * L, self._reach(x, w * s / L, dz), dz) / L
        return np.where(up, top, r)


def hull(P):
    q = P.wing
    return FairedBody(dict(keel=q.fairing_keel, half=q.fairing_half, mid=q.fairing_mid, top=q.fairing_top, blend=q.fairing_blend, belly=q.get("fairing_belly", 2.0), clean=q.get("fairing_clean", 0)), **P.body)


# ------------------------------------------------------------------------------------------------ helpers both jets use
def ellipse(x, y, a, b, n=72):
    t = 2 * np.pi * np.arange(n) / n
    return Outline(np.stack([x + a * np.cos(t), y + b * np.sin(t)], 1))


def shape(corners, radii):
    return Outline.poly(corners, [float(r) for r in radii] if np.ndim(radii) else float(radii))


def rrect(w):
    """Outline of a window row (middle x, middle z, half width, half height, corner radius)."""
    return Outline.rrect(*(float(v) for v in w))


def skin_path(b, o, side, gap=0.0, n=1600):
    """The line `gap` metres inside (+) or outside (-) an outline of the side view, on one side of a Body: the longest run that lies on the skin (an outline may reach ahead of a windshield, where there is
    no skin).  -> (points (k, 3), normals)"""
    P = np.vstack([o.pts, o.pts[:1]])
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    q = np.linspace(0, d[-1], n, endpoint=False)
    X = np.stack([np.interp(q, d, P[:, 0]), np.interp(q, d, P[:, 1])], 1)
    if gap:
        e = 1e-3
        G = np.stack([o.sdf(X[:, 0] + e, X[:, 1]) - o.sdf(X[:, 0] - e, X[:, 1]), o.sdf(X[:, 0], X[:, 1] + e) - o.sdf(X[:, 0], X[:, 1] - e)], 1)
        X = X - gap * G / np.maximum(np.linalg.norm(G, axis=1, keepdims=True), 1e-9)
    ok = (X[:, 1] < b.z_top(X[:, 0]) - 1e-4) & (X[:, 1] > b.z_bot(X[:, 0]) + 1e-4)
    if not ok.all():
        X = np.roll(X, -int(np.nonzero(~ok)[0][-1]) - 1, 0)
        ok = (X[:, 1] < b.z_top(X[:, 0]) - 1e-4) & (X[:, 1] > b.z_bot(X[:, 0]) + 1e-4)
        X = X[:int(np.argmin(ok))] if not ok.all() else X
    return b.on_side(X[:, 0], X[:, 1], side)


def over_crown(b, o, p, gap=0.0, reach=0.32):
    """The part of skin_path() near the crown drawn anew.  There the outline runs level and nearly along the skin: 2 mm in station are 6 cm across, and the path ended in a straight piece over the middle.  Within `reach`
    metres of the middle plane the station is solved for every butt line instead.  o, gap as in skin_path(), p = its points.  -> points from crown to crown, front end first"""
    p = p if p[0, 0] < p[-1, 0] else p[::-1]
    sg = np.sign(p[len(p) // 2, 1])
    y, ends = reach * np.sin(np.linspace(0, np.pi / 2, 33)), []
    for q, front in ((p, True), (p[::-1], False)):
        k = int(np.argmax(np.abs(q[:, 1]) > reach + 0.004))
        x0, x1 = q[:k + 1, 0].min(), q[:k + 1, 0].max()
        lo, hi = (np.full(len(y), v) for v in ((x0 - 0.03, x1 + 0.05) if front else (x1 + 0.03, x0 - 0.05)))      # outside, inside the outline
        for _ in range(36):
            m = 0.5 * (lo + hi)
            i = o.sdf(m, b.on_top(m, sg * y)[0][:, 2]) < -gap
            lo, hi = np.where(i, lo, m), np.where(i, m, hi)
        ends.append((np.asarray(b.on_top(0.5 * (lo + hi), sg * y)[0], float), k))
    (a, i), (c, j) = ends
    return np.vstack([a, p[i:len(p) - j], c[::-1]])


def to_crown(b, p, front=None):
    """A skin_path() round the windows of a flight deck carried on to the crown line at both ends, where its two sides meet; front: ahead of this station it runs straight across the nose instead,
    the corner rounded.  -> points"""
    p = p if p[0, 0] < p[-1, 0] else p[::-1]                                                 # from the base of the windshield to its top
    if front is not None:
        sg, step = np.sign(p[len(p) // 2, 1]), 0.008
        p = p[int(np.argmax(p[:, 0] >= front)):]
        y = np.arange(-0.20, abs(p[0, 1]) - 0.005, step)                                       # (from beyond the middle, so that the rounding leaves the line square to it)
        q = np.vstack([b.on_top(np.full(len(y), float(front)), sg * y)[0], p])
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
        q = np.stack([np.interp(np.arange(0, d[-1], step), d, c) for c in q.T], 1)
        n = int(0.6 / step)
        for _ in range(3):
            q[5:n, :2] = np.mean([q[5 + k:n + k, :2] for k in range(-5, 6)], 0)
        q[:n] = b.on_top(q[:n, 0], q[:n, 1])[0]
        p = q[int(np.argmax(sg * q[:, 1] > 1e-4)):]
    return np.vstack([b.on_top(float(p[0, 0]))[0], p, b.on_top(float(p[-1, 0]))[0]])


def slots_on(b, x, z, side, n, size, pitch, lift=0.0045, material="inlet_dark"):
    """n upright slots (size = height, width) behind one another on the side of the body b, middle at (x, z), the first and the last one shorter, so that the group is an oval: thin dark lids that follow the round skin
    4.5 mm over it (level L1 moves the skin by up to 3 mm and swallowed flatter ones), their edges turned down into it.  -> Bag"""
    h = 0.5 * size[0] - 0.5 * size[1]
    zz = np.concatenate([[-0.5 * size[0], -h - 0.35 * size[1]], h * np.linspace(-1, 1, 5), [h + 0.35 * size[1], 0.5 * size[0]]])
    ww = 0.5 * size[1] * np.concatenate([[0.08, 0.72], np.ones(5), [0.72, 0.08]])
    out = Bag()
    for i in range(n):
        e = abs(2 * i / (n - 1) - 1)
        P = np.array([[np.stack(b.on_side(x + (i - (n - 1) / 2) * pitch + q, z + dz, side)) for q in (-w, w)] for dz, w in zip(zz * (1 - 0.30 * max(e - 0.6, 0.0) / 0.4), ww)])        # [row, edge, point | normal, xyz]
        top, low = P[:, :, 0] + lift * P[:, :, 1], P[:, :, 0] - 0.002 * P[:, :, 1]
        out.add(details.surface(top, False, (0, float(side), 0)), material)
        ring = lambda R: np.vstack([R[:, 0], R[::-1, 1], R[:1, 0]])
        g = grid_surface(np.stack([ring(top), ring(low)], 1))
        out.add(g if np.sum(g.N * (g.V - top.mean((0, 1)))) > 0 else g.flipped(), material)
    return out


def skin_dots(b, o, side, gap, pitch, r=0.0042, front=None, lift=0.0004, taken=None, free=None, then=(), crown=False):
    """Screw heads along skin_path(), `pitch` metres apart: flat discs that fade like the panel lines; front: as in to_crown(), of the outline itself.
    taken: list of the heads set before; one that comes nearer than 0.7 pitch to them is left out (two rows run side by side where the frame is narrow), the others are added.
    free(x, z) -> metres of bare frame round a point of the side view: a head with less than 2 mm round it goes to the first of the lines `then` (other gaps) where it has them, or is left out.
    crown: the row goes on over the crown at both ends, over_crown(), its steps stretched a little so that they come out even with the other side's.  -> Bag"""
    square = lambda p: unit(np.stack([b.implicit(p + e) - b.implicit(p - e) for e in 1e-3 * np.eye(3)], 1))

    def second(g):
        """A line of `then`; at the crown its points lie up to 6 cm apart, and the heads moved to the nearest of them stood at uneven steps there: with `crown` it is drawn anew, a point every 2 mm."""
        q, m = skin_path(b, o, side, g)
        if crown:
            q = over_crown(b, o, q, g)
            l_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
            q = np.stack([np.interp(np.arange(0, l_[-1], 0.002), l_, c) for c in q.T], 1)
            m = square(q)
        return q, m
    p, n = skin_path(b, o, side, gap)
    more = [second(g) for g in then] if free is not None else []
    if crown or front is not None:
        p = over_crown(b, o, p, gap) if crown else to_crown(b, p, front + gap)
        n = square(p)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    if crown:
        step = s[-1] / round(s[-1] / pitch)
        q = np.arange(0.5 * step, s[-1], step)
        p, n, s = np.stack([np.interp(q, s, c) for c in p.T], 1), np.stack([np.interp(q, s, c) for c in n.T], 1), q
    k = np.arange(len(p)) if crown else np.unique(np.searchsorted(s, np.arange(0.5 * pitch, s[-1], pitch)))
    out = []
    for c, m in zip(p[k], n[k]):
        if free is not None and float(free(c[0], c[2])) < r + 0.002:
            near = [(q[i], w[i]) for q, w in more for i in (int(np.argmin(np.linalg.norm(q - c, axis=1))),) if float(free(q[i, 0], q[i, 2])) >= r + 0.002]
            if not near:
                continue
            c, m = near[0]
        if taken is not None:
            if any(np.linalg.norm(c - q) < 0.7 * pitch for q in taken):
                continue
            taken.append(c)
        a, l_, m = details.axes_of(m)
        t = 2 * np.pi * np.arange(8) / 8
        out.append(details.fan(c + lift * m + r * (np.cos(t)[:, None] * a + np.sin(t)[:, None] * l_), m))
    return Bag([(Mesh.merge(out), "seam")] if out else [])


def union(outlines, mid, n=400, soft=0.06):
    """Outline round several outlines that overlap, the corners between them rounded; every ray from the point `mid` leaves the union once."""
    t = 2 * np.pi * np.arange(n) / n
    d = np.stack([np.cos(t), np.sin(t)], 1)
    lo, hi = np.zeros(n), np.full(n, 3.0)
    for _ in range(34):
        m = 0.5 * (lo + hi)
        q = A(mid) + m[:, None] * d
        g = outlines[0].sdf(*q.T)
        for o in outlines[1:]:
            g = smin(g, o.sdf(*q.T), soft)
        i = g < 0
        lo, hi = np.where(i, m, lo), np.where(i, hi, m)
    return Outline(A(mid) + lo[:, None] * d)


def lower_skin(b, W, box, k=0.10):
    """The lower skin of hull and wing as one height over the plan (x, y) of a box (x0, x1, y0, y1), the two run into each other over k metres: for doors and wells that lie across the wing's root.  -> Surf"""
    x0, x1, y0, y1 = box

    xs, ys = (np.linspace(u, v, int((v - u) / 0.014) + 2) for u, v in ((x0, x1), (y0, y1)))
    t = np.linspace(0, 1, 1441)
    rows = []
    for x in xs:                                                                              # under the hull and its fairing, which is wider than the hull: from the keel out to its widest place, then up its side
        q = b.section(np.full(len(t), x), t)
        q = q[q[:, 1] >= 0]
        wide = q[np.argmax(q[:, 1])]
        low = q[(q[:, 2] <= wide[2] + 1e-9)]
        low = low[np.argsort(low[:, 1])]
        rows.append(np.interp(ys, low[:, 1], low[:, 2]) + 3.0 * np.maximum(ys - 0.995 * wide[1], 0.0))
    body = A(rows)
    X, Y = np.meshgrid(xs, ys, indexing="ij")
    w = W.on_skin(X.ravel(), np.maximum(Y.ravel(), W.pf.s0 + 1e-3), upper=False)[0][:, 2].reshape(X.shape)
    f = RectBivariateSpline(xs, ys, np.minimum(body, w) - k / 6 * np.maximum(1 - np.abs(body - w) / k, 0.0) ** 3)            # once on a grid of 14 mm: the skins are solved by bisection
    return Surf(lambda uv: np.stack([uv[:, 0], uv[:, 1], f.ev(uv[:, 0], uv[:, 1])], 1), sign=-1.0, du=1e-3, dv=1e-3, ulim=(x0, x1), vlim=(y0, y1))


def hatch(b, x0, x1, y, z, r, side, w=0.004):
    """Outline of a hatch on the shoulder of the nose, from the height z at its lower edge up to `y` metres beside the centre line, drawn in the unrolled skin (station, distance from the crown): its upper edge runs along
    the crown, which an outline in the side view cannot do there.  r = corner radius.  -> Bag"""
    xs, t = np.linspace(x0, x1, 25), np.linspace(0, 0.5, 241)
    P = b.section(xs[:, None], t[None])
    q = np.concatenate([np.zeros((len(xs), 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), 1)], 1)                     # distance from the crown round the section
    at = lambda i, v: float(np.interp(v, t, q[i]))
    top = [at(i, float(b.t_of(x, float(b.top_z(x, y))))) for i, x in enumerate(xs)]
    low = [at(i, float(b.t_of(x, z))) for i, x in enumerate(xs)]
    k = np.nonzero((xs == xs[0]) | (xs == xs[-1]) | ((xs > x0 + 2.2 * r) & (xs < x1 - 2.2 * r)))[0]          # (room for the round corners)
    c = [(xs[i], top[i]) for i in k] + [(xs[i], low[i]) for i in k[::-1]]
    n = len(k)
    o = Outline.poly(c, [r if i in (0, n - 1, n, 2 * n - 1) else 0.0 for i in range(2 * n)]).pts
    o = np.vstack([o, o[:1]])
    l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(o, axis=0), axis=1))]
    v = np.union1d(l, np.arange(0, l[-1], 0.02))[:-1]                                             # round the section the straight sides follow the curve of the hull
    o = np.stack([np.interp(v, l, o[:, i]) for i in (0, 1)], 1)
    q_ = RectBivariateSpline(xs, t, q)
    lo, hi = np.zeros(len(o)), np.full(len(o), 0.5)
    for _ in range(40):                                                                          # back from the distance to the section's parameter
        m = 0.5 * (lo + hi)
        i = q_.ev(o[:, 0], m) < o[:, 1]
        lo, hi = np.where(i, m, lo), np.where(i, hi, m)
    m = 0.5 * (lo + hi)
    uv = np.stack([o[:, 0], m if side > 0 else 1.0 - m], 1)
    return details.seam(b, np.vstack([uv, uv[:1]]), w=w, own=True, closed=True)                 # (closed: an open line fades out at its ends, and a gap of 7 mm stood at one corner)


def frame_line(b, x, rake=0.0, t=None):
    """A panel joint round a Body at station x, leaning aft towards the keel by `rake` degrees.  -> Bag (seam)"""
    t = np.linspace(0, 1, 181) if t is None else t
    zc = float(b.z_mw(x))
    X = np.full(len(t), float(x))
    for _ in range(4):
        X = x - np.tan(np.radians(rake)) * (b.section(X, t)[:, 2] - zc)
    return details.seam(b, np.stack([X, t], 1))


def winglet(pf, y_bend, length, cant, blend, rows, cap=0.03, around=57):
    """Winglet that grows out of the last station of a planform: flat out to the butt line `y_bend`, a bend of radius `blend` in the front view, then straight, leaning outward by `cant` degrees, `length` metres along
    its own line in all; rows = [(length from the last station, how far its leading edge lies aft of that station's, chord)], monotone curves through them.  -> Bag with .surf (as lib.wing.winglet)"""
    s1, d = pf.s1, 0.01
    f0, f1 = np.arctan2(float(pf.h(s1) - pf.h(s1 - d)), d), np.radians(90.0 - cant)
    R, L, flat = float(blend), float(length), (float(y_bend) - s1) / np.cos(f0)
    La = flat + R * (f1 - f0)
    q = np.linspace(0, L, 1600)
    phi = np.where(q < flat, f0, np.where(q < La, f0 + (q - flat) / R, f1))
    r = A(rows, float)
    X = float(pf.x_le(s1)) + PchipInterpolator(r[:, 0], r[:, 1])(np.minimum(q, r[-1, 0]))
    C = PchipInterpolator(r[:, 0], r[:, 2] * float(pf.chord(s1)) / r[0, 2])(np.minimum(q, r[-1, 0]))
    dq = q[1] - q[0]
    integ = lambda f: np.r_[0, np.cumsum(0.5 * (f[1:] + f[:-1]) * dq)]
    Y, Z = s1 + integ(np.cos(phi)), float(pf.h(s1)) + integ(np.sin(phi))
    af, tw0, ct = pf.airfoil(s1), np.radians(float(pf.twist(s1))), C[-1]
    st = lambda u: u * u * (3 - 2 * u)

    def fn(uv):
        l_, w = np.clip(uv[:, 0], 0, L), np.clip(uv[:, 1], -1, 1)
        x, u = w * w, np.clip(l_ / L, 0, 1)
        e = np.clip((l_ - (L - cap)) / cap, 0, 1)
        le = np.interp(l_, q, X) + 0.50 * ct * (1 - np.sqrt(np.maximum(1 - np.clip((l_ - (L - 0.10)) / 0.10, 0, 1) ** 2.4, 0.0)))
        c = np.interp(l_, q, C) - (le - np.interp(l_, q, X))
        z = (af._c(x) * (1 - 0.6 * u) + np.where(w >= 0, 1.0, -1.0) * af._t(x) * (1 - 0.25 * u) * np.sqrt(np.maximum(1 - e * e, 0.0))) * c
        ph = np.interp(l_, q, phi) - f0 * (1 - st(np.clip(l_ / La, 0, 1)))
        tw = tw0 * (1 - u)
        a = x * c - pf.ref * c
        dx, dz = pf.ref * c + a * np.cos(tw) + z * np.sin(tw), z * np.cos(tw) - a * np.sin(tw)
        return np.stack([le + dx, np.interp(l_, q, Y) - dz * np.sin(ph), np.interp(l_, q, Z) + dz * np.cos(ph)], -1)
    S = Surf(fn, du=6e-4, dv=2e-4, ulim=(0, L), vlim=(-1, 1))
    if S.N(A([[0.01, 0.6]]))[0, 2] < 0:
        S.sign = -1.0
    ls = np.unique(np.r_[np.linspace(0, La, grid_count(15, 7)), np.linspace(La, L - cap, grid_count(20, 9)), L - cap * (1 - np.sin(np.linspace(0, np.pi / 2, grid_count(6, 4))))])
    low, high = cut(S, S.grid(ls, np.linspace(-1, 1, grid_count(around, 37))), lambda P, uv: uv[:, 0] - 0.75 * La)
    out = Bag([(low, "livery_plan"), (high, "livery_plan")])                                   # all of it wears the colour of the wing tip
    out.surf = S
    return out


def fine(part, size, materials=()):
    """Moves what is small on a part (a mesh whose box is under `size` metres across, or in one of `materials`; never paint, tyres, panes) to a part of its own that rides on it and is marked `detail`:
    left out of the far levels and of the shadow.  -> [part, details_<part>]"""
    small = [(m, mt) for m, mt in part.meshes if not mt.startswith(("livery_", "tire", "lens", "seam")) and (mt in materials or np.linalg.norm(np.ptp(m.V, axis=0)) < size)]
    gone = {id(m) for m, _ in small}
    part.meshes[:] = [(m, mt) for m, mt in part.meshes if id(m) not in gone]
    return [part, new_part("details_" + part.id, parent=part.id if part.pivot else None, name="Fittings of the " + part.name[0].lower() + part.name[1:], detail=True).take(Bag(small))]


def shut_edges(meshes, t, lead=0.0018):
    """gear.gear_door() leaves a slit as wide as the rolled edge between the door's inner panel and the wall round it: one looks onto the back of the outer skin.  meshes = those of the door (outer skin
    first), t = its thickness.  -> (Mesh, material) that closes it"""
    out, lead = [], min(lead, 0.3 * t)
    for k in boundary_loops(meshes[0][0]):
        if len(k) < 6:
            continue
        V, N = meshes[0][0].V[k], meshes[0][0].N[k]
        side = unit(np.cross(np.roll(V, -1, 0) - np.roll(V, 1, 0), N))
        side = side if np.mean(np.sum(side * (V - V.mean(0)), 1)) > 0 else -side
        R = A([V - t * N - 0.004 * side, V + lead * side - (lead + t) * N])
        out.append(details._grid(np.concatenate([R, R[:, :1]], 1), np.concatenate([[-N, -N], [-N[:1], -N[:1]]], 1)))
    return Mesh.merge(out), "gear_bay"


def grow(o, d):
    """An outline d metres wider all round (one that every ray from its middle leaves once).  -> Outline"""
    v = o.pts - o.mid
    return Outline(o.mid + v * (1 + d / np.linalg.norm(v, axis=1, keepdims=True)))


GEAR_FINE = dict(gear_main_R=(0.190, ("brake_housing", "black", "steel")), wheel_main_R=(0.180, ("brake_disc", "cadmium", "metal")), nose_steer=(0.155, ("steel",)), wheel_nose=(0.100, ("cadmium", "metal")))


def fine_gear(parts, drum=0.0015, middle=False):
    """fine() for the legs and wheels of both jets.  drum = how far (m) the closed back stands behind the dark disc that shows through the slots of a wheel; where it reaches the barrel of the other half
    (0.104 of the tyre's width) nothing is open behind the brake, and what is left is thick enough for the far levels.  middle: that dark disc is a full one, not a ring round the hub.  -> parts"""
    for p in parts:
        if p.id.startswith("wheel_"):                                                          # the dark disc behind the slots of a wheel is seen from behind too, past the brake: a full one back to back
            for i, (m, mt) in [(i, q) for i, q in enumerate(p.meshes) if q[1] == "black"]:
                n, c = details.u1(m.N.mean(0)), m.V.mean(0)
                r, main = float(np.linalg.norm(m.V - c, axis=1).max()), "main" in p.id
                p.add(details.rev([(0.0, r), (0.0, 0.0)], c - (drum if main else 0.0015) * n, -n, 32), mt)
                if middle:                                                                     # far away, without the hub cap, one saw the closed back from behind through the ring
                    p.meshes[i] = (details.rev([(0.0, r), (0.0, 0.0)], c, n, 40), mt)
                if main and drum > 0.003:                                                      # the barrel between the web and the closed back: through the slots one saw the inside of the tyre
                    p.add(details.rev([(1.5 * drum + 0.010, r), (-drum, r)], c, n, 40), "wheel_main")                 # (gear.wheel: the web of a slotted wheel stands 0.24 of the tyre's width out, the disc 0.084)
    return [q for p in parts for q in (fine(p, *GEAR_FINE[p.id]) if p.id in GEAR_FINE else [p])]


def trimmed(m, field):
    """The part of a loose mesh where field(mesh) > 0 (its triangles cut along field = 0).  -> Mesh"""
    from cad.mesh import trim_fn
    return trim_fn(m, field)


# ------------------------------------------------------------------------------------------------ fuselage, level axes
def openings(P, b):
    """[four panes of the flight deck], [cabin windows], the riveted frame round the panes, [wells and lamp windows]"""
    g, q = P.glazing, P.gear
    o = shape(g.shield, g.shield_r)
    w, r = float(g.post), float(g.post_r)
    pane = glazing.windshield(b, [lambda R: rounded_and(o.sdf(R[:, 0], R[:, 2]), w - np.abs(R[:, 1]), r)], frame=g.seal, reveal=0.022)
    crew = glazing.side_window(b, "crew", shape(g.crew, g.crew_r), 0, frame=g.seal, reveal=0.022, frame_material="gloss_black", glass="glass_windshield")
    cabin = [v for i, k in enumerate(g.cabin) for v in glazing.side_window(b, f"cabin{i}", rrect(k), 0, frame=g.ring, reveal=0.030)]
    cabin.append(glazing.side_window(b, "galley", rrect(g.galley), 1, frame=g.ring, reveal=0.030))
    f = shape(g.frame, g.frame_r)
    band = Opening("frame", b.metric(lambda R: f.sdf(R[:, 0], R[:, 2])), 0.02, {"outline": f})
    x0, x1, h, rr = (float(v) for v in q.nose_bay)
    holes = [b.opening("nose_bay", Outline.rrect(0.5 * (x0 + x1), 0.0, 0.5 * (x1 - x0), h, rr), "plan", -1)]
    return [pane, *crew], cabin, band, holes


def main_bay(P):
    """(outline of the wheel's oval opening in the belly, of the leg's door, of the bay that both share), plan views (x, |y|).  The door is a rectangle whose inboard corner follows the wheel's opening
    `leg_door_gap` metres outside it: hanging down it shows the arc round the hub that the photographs show."""
    q = P.gear
    x, y, a, b = (float(v) for v in q.wheel_bay)
    x0, x1, y0, y1 = (float(v) for v in q.leg_door)
    ri, ro, g = float(q.leg_door_r[0]), float(q.leg_door_r[1]), float(q.leg_door_gap)
    wheel = ellipse(x, y, a, b)
    ang = lambda c, s: np.arctan2(s / (b + g), c / (a + g))
    t0, t1 = ang(-(a + g) * np.sqrt(1 - ((y0 - y) / (b + g)) ** 2), y0 - y), ang(x1 - x, (b + g) * np.sqrt(1 - ((x1 - x) / (a + g)) ** 2))
    t = np.linspace(t0, t1, 25)
    arc = [(x + (a + g) * np.cos(v), y + (b + g) * np.sin(v)) for v in t]
    door = Outline.poly([(x0, y0), *arc, (x1, y1), (x0, y1)], [ri, 0.012, *[0.0] * (len(arc) - 2), 0.012, ro, ro])
    return wheel, door, union((wheel, grow_out(door, 0.005)), [float(v) for v in q.bay_mid], soft=0.03)


def grow_out(o, d):
    """An outline moved d metres outward (- inward) square to itself; also one with a hollow side.  -> Outline"""
    e, X = 5e-4, o.pts
    G = np.stack([o.sdf(X[:, 0] + e, X[:, 1]) - o.sdf(X[:, 0] - e, X[:, 1]), o.sdf(X[:, 0], X[:, 1] + e) - o.sdf(X[:, 0], X[:, 1] - e)], 1)
    return Outline(X + d * G / np.maximum(np.linalg.norm(G, axis=1, keepdims=True), 1e-9))


def finer(b, m, sag=1.2e-4):
    """The hull's skin beside and behind the wing in smaller facets: there its side runs in an S from the belly fairing up to the cabin, and over facets as large as Body.skin() makes them the reflections bent in steps."""
    x0, x1 = b.f0 + 1.7, b.f0 + 7.2
    z0, z1 = float(b._fz(0.5 * (x0 + x1))) + 0.02, float(b._fz(0.5 * (x0 + x1))) + b._ft + 0.30
    on = lambda uv: (lambda R: (uv[:, 0] > x0) & (uv[:, 0] < x1) & (R[:, 2] > z0) & (R[:, 2] < z1))(b.surf.P(uv))
    m = refine(b.surf, m, levels=4, sag=sag * (1.0 if grid_step(1.0) == 1.0 else 4.0), sag_levels=4, sag_in=on)
    return b.surf.finish(m)


def make_body(P, ctx):
    b = hull(P)
    ctx.body = b
    deck, cabin, band, holes = openings(P, b)
    wheel, trough, bay = main_bay(P)
    lower = lambda R: R[:, 2] - b._fz(R[:, 0]) - 0.12                                          # up to a height inside the thickness of the wing: the hull above it lies over the same plan
    holes.append(Opening("main_bay", b.metric(lambda R: np.maximum(bay.sdf(R[:, 0], np.abs(R[:, 1])), lower(R))), 0.016))
    _, low, rear = seal_lines(P)
    under = lambda R: R[:, 2] - b._fz(R[:, 0]) - 0.22
    strips = [Opening("seal_front", b.metric(lambda R: np.maximum(low(R[:, 0], np.abs(R[:, 1])), under(R))), 0.02), Opening("seal_rear", b.metric(lambda R: np.maximum(rear(R[:, 0], np.abs(R[:, 1])), R[:, 2] - b._fz(R[:, 0]) - 0.03)), 0.02)]
    lens = Outline.poly(P.lamps.root, float(P.lamps.root_r))
    xe = float(P.wing.seal_belly) - float(P.wing.seal_half)
    for t, s in (("R", 1), ("L", -1)):                                                         # the lamps' pane ends 15 mm ahead of the strip
        o = b.opening(f"lens_{t}", Outline(lens.pts * [s, 1.0]), "front", -1)
        holes.append(Opening(o.name, lambda R, uv, g=o.g: rounded_and(np.maximum(g(R, uv), R[:, 0] - xe), 0.015 - low(R[:, 0], np.abs(R[:, 1])), 0.020), o.h, o.info))
    pc = b.skin([*deck, *cabin, band, *holes, *strips])
    fus = new_part("fuselage", info={"length": f"{P.dims.length:.2f} m over the bullet and the tailplane [obs]"})
    fus.add(finer(b, tidy(pc["skin"], 0.005)), "livery_side").add(pc["frame"], "frame_metal").add(pc["seal_front"], "seal").add(pc["seal_rear"], "seal").add(b.reveal(pc["nose_bay"], 0.02), "gear_bay")
    rim = rim_only(b.reveal(pc["main_bay"], 0.02), bay.sdf, 0.965)
    fus.add(rim, "gear_bay").take(backed(trimmed(rim, lambda m: np.abs(m.V[:, 1]) - 0.86)))
    hem = trimmed(fus.meshes[0][0], lambda m: np.minimum(np.minimum(0.008 - bay.sdf(m.V[:, 0], np.abs(m.V[:, 1])), np.abs(m.V[:, 1]) - 0.90), -lower(m.V)))
    # beside the root fairing the hull rises steeply between its cut edge and the well's wall 4 mm farther out: there its inside shows, highest up through a slit of 1 mm that needs a closed back
    fus.add(Mesh(hem.V - 0.0005 * hem.N, hem.F, hem.N).flipped(), "gear_bay").take(backed(trimmed(hem, lambda m: np.abs(m.V[:, 1]) - 0.975), 0.0015))
    shield = new_part("windshield").take(*(glazing.glaze(b, o, pc[o.name]) for o in deck))
    panes = new_part("cabin_windows").take(*(glazing.glaze(b, o, pc[o.name]) for o in cabin))
    lamps = [lamp_window(b, pc[f"lens_{t}"], s, P.lamps.heads, float(P.lamps.head_r)) for t, s in (("R", 1), ("L", -1))]
    for g in lamps:                                                                            # far away the pane alone stands for the lamps
        fus.add(*g.meshes.pop(0))
    # wells
    q = P.gear
    x0, x1, h, rr = (float(v) for v in q.nose_bay)
    fus.take(gear.well(b, holes[0].info["outline"], float(q.nose_deep)))
    lines = new_part("details_lines", detail=True).take(skin_lines(P, b, band), *lamps)
    return b, [*deck, *cabin], [fus, shield, panes, lines]


def lamp_window(b, piece, side, heads, r):
    """Lamps behind glass flush with the skin: pane, walls, dark back and two lamp heads of radius r; heads = their places (x, |y|), the first one gives the anchor.  The glass faces down and only a little forward: heads that
    looked out straight ahead lay so deep behind it that the skin in front hid their light from every eye above them.  So they lie flat, close behind the glass.  -> Bag"""
    back = b.finish(piece, -0.075)
    out = Bag([(Mesh(piece.V, piece.F, piece.N), "lens"), (b.reveal(piece, 0.075), "metal_dark"), (Mesh(back.V, back.F, back.N), "metal_dark")])
    for i, (x, y) in enumerate([float(v) for v in q] for q in heads):
        j = int(np.argmin(np.hypot(piece.V[:, 0] - x, np.abs(piece.V[:, 1]) - y)))
        n, g = details.u1(piece.N[j]), piece.V[j]
        g = A([x, side * y, g[2] - ((x - g[0]) * n[0] + (side * y - g[1]) * n[1]) / n[2]])           # the point of the glass over the middle of the head
        out.take(lamp_head(g - (0.0015 + 0.20 * r) * n, n, r))
        if not i:
            out.lamp("landR" if side > 0 else "landL", g - 0.004 * n, "white", "[obs] lens in the front of the wing fairing; [inf] use and place of the lamps")
    return out


def lamp_head(p, k, r):
    """A lamp head that shines along k: bezel with its middle at p, a flat bowl, a round housing behind it and in the middle, on a short foot, a bulb that stands wholly proud of the bezel, so that no rim hides it from the
    side.  -> Bag"""
    s = np.linspace(0.40, 1, 5)
    return Bag([(details.rev([(-0.004 - 0.30 * r * (1 - v ** 2), 0.93 * r * v) for v in s], p, k, crease=80), "chrome"), (details.rev([(0.0, 1.07 * r), (0.0015, 1.05 * r), (0.0015, 0.97 * r), (-0.004, 0.93 * r)], p, k), "metal"),
                (details.rev([(-1.5 * r, 0), (-1.5 * r, 0.60 * r), (-0.9 * r, 0.95 * r), (0.0, 1.07 * r)], p, k, crease=60), "metal_dark"),
                (details.rev([(-0.004 - 0.30 * r, 0.42 * r), (0.0, 0.42 * r)], p, k), "chrome"), (details._dome(p, k, 0.42 * r, 0.20 * r, 5), "light_white")])


def skin_lines(P, b, band):
    """Panel lines, doors, handles, screws of the windshield frame."""
    d, g, q, out = P.doors, P.glazing, P.details, Bag()
    f = band.info["outline"]
    x0, rake = q.joints[0], d.radome[1]
    out.take(frame_line(b, float(x0), float(rake)), *(frame_line(b, float(x)) for x in q.joints[1:]))
    door = shape(d.outline, d.r)
    out.take(details.outline_seam(b, door, "side", -1, w=0.014, material="seal"), *(details.handle(*b.on_side(x, z, -1), size=(L, 0.036)) for x, z, L in d.handle))
    out.take(details.outline_seam(b, shape(d.exit, d.exit_r), "side", 1, w=0.005))
    # round the frame of the flight deck: both sides as one closed line. The renderer fades every line out at its ends, and two halves that met on the middle line left a gap of 13 mm there
    ring = np.vstack([over_crown(b, f, skin_path(b, f, s)[0])[::s][:-1] for s in (1, -1)])
    out.take(details.seam(b, np.roll(ring, len(ring) // 4, axis=0), w=0.004, closed=True))
    for s in (1, -1):
        out.take(hatch(b, *(float(v) for v in d.baggage), side=s))
        heads, panes = [], [shape(g.crew, g.crew_r), shape(g.shield, g.shield_r)]
        free = lambda x, z: np.minimum(-f.sdf(A([x]), A([z])), np.min([o.sdf(A([x]), A([z])) for o in panes], 0) - float(g.seal))[0]           # to the edge of the frame, to the seals of the panes
        for o, gap in ((f, 0.020), *((o, -0.022) for o in panes)):
            out.take(skin_dots(b, o, s, gap, 0.048, taken=heads, free=free, then=[0.75 * gap, 0.55 * gap], crown=o is f))
        x, z, a = (float(v) for v in g.joint)                                                 # the frame is made in pieces: the joint between windshield and side window runs up the middle of the post
        z0, z1 = (float(v) for v in g.joint_z)
        t = np.linspace(z0, z1, 40)
        out.take(details.seam(b, b.on_side(x + (t - z) / np.tan(np.radians(a)), t, s)[0], w=0.004))
        for x, z, L, a in ((float(v) for v in q_) for q_ in d.latch):
            a = np.radians(a)
            out.take(details.handle(*b.on_side(x, z, s), along=(np.cos(a), 0.0, np.sin(a)), size=(L, 0.015), material="metal_dark"))
        x, z, a = (float(v) for v in d.dot)
        k, n = b.on_side(x, z, s)
        out.add(details.rev([(-0.001, 0.5 * a), (0.0007, 0.5 * a), (0.0007, 0.0)], k, n, 20), "metal_dark")
    out.take(details.outline_seam(b, shape(d.aft, d.aft_r), "side", -1, w=0.004))
    return out


# ------------------------------------------------------------------------------------------------ wing
def planform(P):
    q = P.wing
    return wing.Planform(q.stations, [(y, naca4c(m, 0.45, t)) for y, m, t in q.sections])


def seal_lines(P):
    """The dark strip along the edge of the wing's root fairing, plan view.  -> (top, low, rear): fields f(x, |y|) in metres, negative inside the strip, for the upper side, for the lower side, where it turns into a strip
    across the belly, and for the narrower one across the belly behind the wheels, which comes from its rear end; .side(x, |y|) = metres outboard of its middle line (negative inboard), near the wing.  The first two meet
    at the leading edge, the first and the last at the trailing edge."""
    q, slope = P.wing, np.tan(np.radians(float(P.wing.sweep)))
    le = lambda y: float(q.stations[0][1]) + slope * y
    h = float(q.seal_half)

    def field(rows, end=None):
        t = A([(-0.10, rows[0][1] + 0.10 * np.tan(np.radians(14.0))), *rows], float)                   # a little way on ahead of the leading edge
        Q = np.stack([t[:, 0] + le(t[:, 1]), t[:, 1]], 1)
        if end is not None:                                                                      # a round turn into the line straight across
            d, k = Q[-1] - Q[-2], np.linspace(0, 1, 13)[1:, None]
            c = Q[-1], Q[-1] + 0.10 * d / np.linalg.norm(d), A([end, Q[-1, 1] - 0.14]), A([end, Q[-1, 1] - 0.26])
            Q = np.vstack([Q, (1 - k) ** 3 * c[0] + 3 * (1 - k) ** 2 * k * c[1] + 3 * (1 - k) * k * k * c[2] + k ** 3 * c[3], [[end, -1.0]]])
        f = near(Q, h)
        f.side = lambda x, y: y - np.interp(x - le(y), t[:, 0], t[:, 1])
        return f

    def near(Q, h):                                                                              # h = half the width, or its value at every point of the line
        a, d = Q[:-1], np.diff(Q, axis=0)
        h = np.broadcast_to(np.asarray(h, float), len(Q))

        def f(x, y):
            R = np.stack(np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)), -1).reshape(-1, 2)
            k = np.clip(np.einsum("ijk,jk->ij", R[:, None] - a[None], d) / np.sum(d * d, 1), 0, 1)
            return (np.linalg.norm(R[:, None] - a[None] - k[..., None] * d[None], axis=2) - (h[:-1] + k * np.diff(h))).min(1).reshape(np.shape(x))
        return f
    top, (xr, hr) = [tuple(float(v) for v in r) for r in q.seal_top], (float(v) for v in q.seal_rear)
    e = A([top[-1][0] + le(top[-1][1]), top[-1][1]])                                               # its rear end, at the trailing edge
    k = np.linspace(0, 1, 9)[:, None]
    turn = (1 - k) ** 2 * e + 2 * (1 - k) * k * A([xr, e[1] - 0.02]) + k * k * A([xr, e[1] - 0.14])
    rear = near(np.vstack([turn, [[xr, -1.2]]]), np.r_[h + (hr - h) * k[:, 0], hr])                    # as wide as the upper strip where it leaves it
    rear.x = float(e[0])                                                                          # station of the trailing edge
    return field(top), field([tuple(r) for r in q.seal_low], float(q.seal_belly)), rear


def root_strip(W, b, P, lift=0.0017, reach=0.22):
    """The root fairing of the wing with its dark strip.  The strip of seal_lines() is cut out of the wing's skin and out of the fairing, both in the material 'seal': one strip across the two; outboard of it the bare metal
    of the leading edge begins.  And the fairing leaves the hull without a line: over the last `reach` of its height its normals turn into those of the hull, and it stands `lift` metres over the skins, its turned-down
    rim as much under them: in the hollow above the wing the facets of the hull stood up to half a millimetre over the thin edge and broke the reflections into ticks."""
    q = P.wing
    top, low, rear = seal_lines(P)
    y = lambda R: np.abs(R[:, 1])
    over = lambda R: R[:, 2] - np.asarray(W.pf.point(y(R), (R[:, 0] - W.pf.x_le(y(R))) / W.pf.chord(y(R)), 0.0), float)[:, 2]                 # height over the chord of the wing at the same butt line

    # behind the trailing edge the upper strip runs out over the edge in which the fairing ends, and turns under it into the strip across the belly; ahead of it the wing's lower side stays clear of both
    def g(R, up, dz=0.0):
        x, v = R[:, 0], y(R)
        t_, r_ = top(x, v), np.maximum(rear(x, v), rear.x - x)
        return np.where(up, np.minimum(t_, np.maximum(r_, dz - 0.036 + 0.40 * np.clip(x - rear.x, 0.0, 0.10))), np.minimum(low(x, v), np.minimum(r_, np.maximum(t_, rear.x - x))))
    W._holes.append((Opening("root_seal", lambda R, uv: np.where(uv[:, 0] < 1.6, g(R, uv[:, 1] > 0), 1.0), 0.015), "seal", 0.0))
    y0, y1, u0, u1, d = (float(v) for v in q.edge)
    side, u = (lambda R, up: np.where(up, top.side(R[:, 0], y(R)), low.side(R[:, 0], y(R)))), wing.law((u0, u1), y0, y1)
    # the wing's skin that the fairing covers, up to 6 mm inside its edge, and what is left between that edge and the strip wear the hull's paint: a few millimetres under the fairing the light colour of the wing
    # came through on dark hulls, as specks in level L1 and in patches in level L2
    under = lambda s, w: s - np.interp(w, W._fair["w"], W._fair["foot_s"]) + 0.006
    W._holes.append((Opening("root_side", lambda R, uv: np.where(uv[:, 0] < 1.6, np.minimum(under(uv[:, 0], uv[:, 1]), side(R, uv[:, 1] > 0)), 1.0), 0.015), "livery_side", 0.0))
    W._bands.append(("inlet_lip", lambda R, uv: rounded_and(uv[:, 1] ** 2 * W.pf.chord(uv[:, 0]) - np.where(uv[:, 1] >= 0, u(uv[:, 0]), d), np.maximum(-side(R, uv[:, 1] > 0), uv[:, 0] - y1), 0.004), 0.030, 0.0))
    # ---- the fairing: grid rows first, then the two turned-down rows (wing._tucked)
    m, mt = W._fair_bag.meshes[0]
    S, n = W._fair["surf"], len(m.V) - 2 * len(np.unique(np.round(m.UV[:, 0], 9)))
    ease_ = lambda t_: np.clip(t_, 0, 1) ** 2 * (3 - 2 * np.clip(t_, 0, 1))
    far = lambda P_: reach + (0.80 - reach) * ease_((P_[:, 0] - rear.x + 0.20) / 0.30)              # the tail behind the trailing edge runs out over nearly all of its length: it ended in a bright V
    soft = lambda P_, N, uv: (lambda v: unit((1 - v)[:, None] * N + v[:, None] * unit(wing.gradient(b.implicit, P_))))(ease_((uv[:, 1] - 1) / far(P_) + 1))
    inner = (m.F < n).all(1)
    f = lambda R, uv: (lambda dz: g(R, dz > 0, dz))(over(R))
    body = refine(S, Mesh(S.P(m.UV[:n]), m.F[inner], m.N[:n], m.UV[:n]), [(f, 0.012 if grid_step(1.0) == 1.0 else 0.02)], levels=5)
    out = []
    for piece, mat in zip(cut(S, body, f), ("seal", mt)):
        if piece is not None and piece.nf:
            N = soft(piece.V, S.N(piece.UV), piece.UV)
            out.append((Mesh(piece.V + lift * N, piece.F, N, piece.UV), mat))
    N = soft(m.V, m.N, m.UV)
    V = np.vstack([S.P(m.UV[:n]) + lift * N[:n], m.V[n:] - (lift - 0.0005) * N[n:]])
    hem = Mesh(V, m.F[~inner], N)
    k = f(V, None)
    out += [(trimmed(hem, lambda _: -k), "seal"), (trimmed(hem, lambda _: k), mt)]
    W._fair_bag.meshes[:] = [(v, mat) for v, mat in out if v is not None and v.nf]


def track_fairings(W, rows, lo, ahead=0.030, behind=0.070, under=0.005):
    """Fairings of the flap's tracks under the wing: rows = [(span, chord share of the nose and of the tail, depth, half width)], lo(span) = chord share where the flap begins.  Each is a pointed body
    with a flat lid; the fixed half (it goes to the wing) ends `behind` the flap's nose, its lid runs `ahead` of it from 4 mm inside the wing's skin to `under` below it, so that the nose lies free above; the rest rides
    on the flap, its lid inside the flap.  -> Bag of the riding halves, for the flap's part once the wing is built"""
    ride = Bag()
    for y, x0, x1, depth, half in ((float(v) for v in r) for r in rows):
        sec, xs = W.pf.section(y), float(lo(y)) + behind

        def rings(x, lid):
            t = np.clip((x - x0) / (x1 - x0), 0, 1)
            sh = np.maximum(t ** 0.72 * (1 - t) ** 0.98 / 0.5113, 0.05)[:, None]                  # (both ends 4 mm wide and closed)
            base, a = sec.point(x, sec.airfoil.lower(x))[:, None], np.linspace(-0.5 * np.pi, 0.5 * np.pi, grid_count(21, 11))[None]
            lat, down = half * sh * np.sin(a), np.maximum(depth * sh * np.cos(a), -lid[:, None])
            down[:, [0, -1]] = -lid[:, None]                                                         # its two edges meet the lid, inside the wing's skin too
            hood = base + lat[..., None] * W.e_span - down[..., None] * W.e_up
            v = np.linspace(-1, 1, 3)[None, :, None]
            return hood, base + v * half * sh[..., None] * W.e_span + lid[:, None, None] * W.e_up

        def body(x, lid, ends):
            hood, top = rings(x, lid)
            out = Bag([(details.surface(hood, False, -W.e_up), "livery_plan"), (details.surface(top, False, W.e_up), "livery_plan")])
            for i, sg in ends:
                out.add(planar_cap(np.vstack([hood[i], top[i][1:2]]), (sg, 0, 0)), "livery_plan")
            return out
        near = float(lo(y)) - ahead
        x = np.unique(np.r_[x0 + (xs - x0) * np.linspace(0, 1, grid_count(19, 9)) ** 1.5, near - 0.012, near])
        W.take(body(x, np.interp(x, [near - 0.012, near], [0.004, -under]), ((0, -1.0), (-1, 1.0))))
        x = np.linspace(xs + 0.003 / sec.chord, x1, grid_count(11, 6))
        ride.take(body(x, np.full(len(x), 0.004), ((0, -1.0), (-1, 1.0))))
    return ride


def ease(flap, deg=1.0, low=0.006):
    """A flap's path with one more row at its first degree, `low` metres under the straight line between its rows: the nose slides out from under the shroud lip before it rises behind it."""
    p = flap.pivot["path"]
    at = [float(np.interp(deg, [r[0] for r in p], [r[k] for r in p])) for k in (1, 2, 3)]
    flap.pivot["path"] = sorted([*p, [float(deg), at[0], at[1], at[2] - low]], key=lambda r: r[0])


def rim_only(m, sdf, wide=99.0):
    """The inward wall along the edge of a cut-out, kept only where that edge runs on the outline the doors close (sdf(x, |y|) = 0): the skins of hull and wing also end inside a bay that lies across the
    wing's root, and a wall along those ends would hang in the open bay.  wide: nothing farther than this from the centre line (where the hull's edge meets the wing's one shared point would make one
    piece of hull and wings, and the packer simplifies pieces one by one: 20 % more triangles).  -> Mesh"""
    return trimmed(m, lambda q: np.minimum(sdf(q.V[:, 0], np.abs(q.V[:, 1])) + 0.006, wide - np.abs(q.V[:, 1])))


def backed(m, t=0.0022, material="seal"):
    """The other side of a piece of loose wall, t metres behind it, and its rim: where skins meet in a corner level L1, exact to 1.5 mm, opens a crack through which one saw a wall from
    behind.  Black, so that its rim is no bright line along the opening.  -> Bag"""
    return Bag() if m is None or not m.nf else Bag([(Mesh(m.V - t * m.N, m.F, m.N).flipped(), material), (wall(m, t), material)])


def meet_skin(well_, outline, skin, fair):
    """gear.well() ends on the smooth sum of hull and wing, which in the corner between them runs up to 17 mm below the true skins (its wall stuck out) and beside the root fairing above them (a crack stayed open).  Its wall
    and roof are drawn anew on a dense copy of the `outline`: the lower edge on the true skin, the lowest of hull and wing (`skin`, lower_skin() without rounding) and the root fairing `fair` (Mesh).  -> Bag"""
    T = fair.V[fair.F]
    T = T[np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])[:, 2] * np.sign(np.sum(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]) * fair.N[fair.F[:, 0]], 1)) < 0]          # what faces down
    a, e1, e2 = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    det = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
    ok = np.abs(det) > 1e-10
    a, e1, e2, det = a[ok], e1[ok], e2[ok], det[ok]
    o = np.vstack([outline.pts, outline.pts[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(o, axis=0), axis=1))]
    q = np.linspace(0, s[-1], int(s[-1] / 0.0025), endpoint=False)
    V = np.stack([np.interp(q, s, o[:, 0]), np.interp(q, s, o[:, 1]), 0 * q], 1)
    V[:, 2] = skin.P(V[:, :2])[:, 2]
    for i in range(len(V)):
        d = V[i, :2] - a[:, :2]
        u, v = (d[:, 0] * e2[:, 1] - d[:, 1] * e2[:, 0]) / det, (e1[:, 0] * d[:, 1] - e1[:, 1] * d[:, 0]) / det
        k = (u > -0.01) & (v > -0.01) & (u + v < 1.01)
        if k.any():
            V[i, 2] = min(V[i, 2], float((a[k, 2] + u[k] * e1[k, 2] + v[k] * e2[k, 2]).min()))
    V[:, 2] += 0.0003
    keep, i = [0], 0                                                                                  # without the points that lie within 0.3 mm of the line between their neighbours
    while i < len(V) - 1:
        j = i + 1
        while j < len(V) - 1 and j - i < 40:
            c = V[i:j + 2]
            e = (c[-1] - c[0]) / max(np.linalg.norm(c[-1] - c[0]), 1e-9)
            r = c - c[0]
            if np.linalg.norm(r - (r @ e)[:, None] * e, axis=1).max() > 0.0003:
                break
            j += 1
        keep.append(j)
        i = j
    V = V[keep]
    roof = V * [1, 1, 0] + [0, 0, float(well_.meshes[1][0].V[:, 2].mean())]
    d = np.roll(V, -1, 0) - np.roll(V, 1, 0)
    n = unit(np.cross(d, [0, 0, 1.0]))
    n = n if np.sum(n * (V - V.mean(0))) < 0 else -n                                                 # the walls face into the well
    R = lambda q: np.vstack([q, q[:1]])
    hem = trimmed(details._grid(A([R(V - 0.0005 * n) + [0, 0, 0.03], R(V - 0.0005 * n)]), A([R(-n)] * 2)), lambda m: 0.07 - np.abs(m.V[:, 1] - 0.97))             # its outside, seen through the crack where hull, fairing and well meet
    return Bag([(details._grid(A([R(V), R(0.5 * (V + roof)), R(roof)]), A([R(n)] * 3)), well_.meshes[0][1]), (hem, well_.meshes[0][1]), (planar_cap(roof, (0, 0, -1.0)), well_.meshes[1][1]), *well_.meshes[2:]])


def bay_rims(W, wing_part, sdf, inner=None):
    """rim_only() for the wall that Wing.opening() made round the leg's trough (not for the wells, which reach deeper).  inner: nearer than this to the centre line the wall gets its other side too (its inboard end stands
    free in the corner of hull, fairing and well, and one sees it from behind)."""
    for i, (m, mt) in enumerate(list(wing_part.meshes)):
        if mt == "gear_bay" and (m.V[:, 2] - W.belly.P(np.abs(m.V[:, :2]))[:, 2]).max() < 0.06:
            wing_part.meshes[i] = (rim_only(m, sdf), mt)
            end = trimmed(wing_part.meshes[i][0], lambda q: inner - np.abs(q.V[:, 1])) if inner and i == 0 else None             # (the wall of the opening comes first; the others are hems, which have their other side)
            if end is not None and end.nf:
                wing_part.add(Mesh(end.V - 0.0004 * end.N, end.F, end.N).flipped(), mt)


def shroud_end(W, flap, front):
    """End wall of the shroud over a flap's bay where an aileron begins (Wing's own walls stand only where the neighbour's cut-out reaches less far forward): through the gap beside the aileron one would
    look into the wing.  front = chord share where the wall begins.  -> Mesh"""
    m = W._record(flap)
    y, af = m["y1"], W.pf.airfoil(m["y1"])
    c = W._cove_curve(m)(W._section(y))
    xl, xu = np.linspace(front, c[0, 0], 5)[:-1], np.linspace(c[-1, 0], front, 9)[1:]
    return planar_cap(W._pt(y, np.vstack([np.stack([xl, af.lower(xl)], 1), c, np.stack([xu, af.upper(xu)], 1)])), W.e_span)


def bay_end(W, flap, ail):
    """The lower half of what shroud_end() closes: the end of a flap's bay from the wing's lower skin up to the cove, and back to the aileron's own bay.  -> Mesh"""
    m, y = W._record(flap), W._record(flap)["y1"]
    af, sec = W.pf.airfoil(y), W._section(y)
    c, ca = W._cove_curve(m)(sec), W._cove_curve(W._record(ail))(sec)                              # both from the lower end up
    top = c[int(np.argmin(c[:, 0])):]                                                              # the flap's cove above its foremost point
    under = ca[:, 1] < np.interp(ca[:, 0], top[:, 0], top[:, 1])
    k = int(np.argmin(under)) if not under.all() else len(ca)
    ca = ca[:k]
    x = np.linspace(c[0, 0], ca[0, 0], 5)[1:-1]
    return planar_cap(W._pt(y, np.vstack([np.stack([x, af.lower(x)], 1), ca, c[c[:, 0] < ca[-1, 0]][::-1]])), -A(W.e_span))


def spoiler_panels(W, part, place, n, gap=0.004, edge=0.003, rim="livery_plan"):
    """The spoiler of a side as n panels side by side over one recess, 2 x gap apart; they rise together, so they are one mover: the lid that Wing.build() made is drawn anew.
    edge = air ahead of them and behind them inside the recess; rim = material of their edges ('seal': dark, as paint the sun drew them in the gap)."""
    y0, y1, x0, x1 = (float(v) for v in place)
    fa, fb = (wing.law(x, y0, y1) for x in (x0, x1))
    part.meshes.clear()
    e = np.linspace(y0, y1, n + 1)
    for a, c in zip(e[:-1], e[1:]):
        top = W.patch(W._spans(a + gap, c - gap), lambda q: fa(q) + edge, lambda q: fb(q) - edge, True, n=7)
        part.add(top, "livery_plan").add(Mesh(top.V - 0.005 * top.N, top.F, top.N).flipped(), "livery_plan").add(wall(top, 0.005), rim)


def make_wing(P, ctx, b):
    q = P.wing
    W = wing.Wing(planform(P), body=b)
    lo, v = float(q.lo_in), float(q.vane)
    W.inner = W.fowler_flap(*q.flap_in, x_lo=lo, x_lip=tuple(q.lip_in), max=q.flap_max_in, settings=q.flap_set_in, travel=(float(q.travel_in), 0.0), vane=(lo, lo + v), gap=float(q.gap), aft_first=2.0)
    lo = float(q.lo_out)
    W.outer = W.fowler_flap(*q.flap_out, x_lo=lo, x_lip=float(q.lip_out), max=q.flap_max, settings=q.flap_set, travel=(float(q.travel_out), 0.0), vane=(lo, lo + v), gap=float(q.gap), aft_first=2.0)
    W.inner.id, W.outer.id = "flap_R_in", "flap_R_out"
    ail = W.plain(*q.y_aileron, float(q.xh_aileron), "aileron", q.aileron_range, gap=float(q.gap))
    y0, y1, xt = q.aileron_tab
    W.tab(ail, y0, y1, xt, gearing=0.0, range=q.aileron_tab_range)
    lid, = W.spoiler(*q.spoiler, open=q.spoiler_open)
    bay = main_bay(P)[2]
    W.opening("trough", bay, upper=False, depth=0.02)
    W._tip = winglet(W.pf, *(float(v) for v in q.winglet), q.winglet_rows)
    s0, s1 = q.lamps
    W.take(tip_lens(W, *(float(v) for v in q.lens), [(s1, "navR", "green", 0.014, "fwd"), (s0, "strobeR", "white", 0.016, "fwd")]))
    W.root_fairing([tuple(r) for r in q.root], [tuple(r) for r in q.root_height], tail=float(q.root_tail))
    root_strip(W, b, P)
    f = lambda m: np.where(m.V[:, 2] < W.pf.h(np.abs(m.V[:, 1])) + 0.03, bay.sdf(m.V[:, 0], m.V[:, 1]), 1.0)                    # the leg's trough goes through the fairing too
    fair, box = Mesh.merge([m for m, _ in W._fair_bag.meshes]), (bay.lo[0] - 0.1, bay.hi[0] + 0.1, bay.lo[1] - 0.1, bay.hi[1] + 0.1)
    W._fair_bag.meshes[:] = [(trimmed(m, f), mt) for m, mt in W._fair_bag.meshes]
    under = lambda q: np.minimum(np.minimum(0.035 - bay.sdf(q.V[:, 0], q.V[:, 1]), 1.10 - q.V[:, 1]), W.pf.h(np.abs(q.V[:, 1])) - 0.03 - q.V[:, 2])
    edge = [trimmed(m, under) for m, _ in W._fair_bag.meshes]                                    # its lower half beside the wheel's opening: one looks under that edge from inboard
    W.belly = lower_skin(b, W, box)
    well_ = meet_skin(gear.well(W.belly, grow(bay, 0.004), float(P.gear.bay_deep)), grow(bay, 0.004), lower_skin(b, W, box, 1e-6), fair)
    W.take(well_)
    for m, _ in well_.meshes:                                                                    # the foot of its wall in the corner of hull, wing and fairing: three skins meet there within a few millimetres
        W.take(backed(trimmed(m, lambda k: np.minimum(np.minimum(k.V[:, 1] - 0.86, 1.04 - k.V[:, 1]), W.belly.P(k.V[:, :2])[:, 2] + 0.09 - k.V[:, 2]))))
    W.take(Bag([(q, "gear_bay") for m in edge if m.nf for q in (Mesh(m.V - 0.0022 * m.N, m.F, m.N).flipped(), wall(m, 0.0022))]))       # 2 mm inside (L1 is exact to 1.5 mm), closed along the rim
    lines = W.seams(ribs=q.ribs, spars=q.spars)                                                # panel lines end where the tip piece begins: farther out they followed the edge aft in two kinks
    lines.meshes[:] = [(trimmed(m, lambda k: float(q.seams_to) - np.abs(k.V[:, 1])), mt) for m, mt in lines.meshes]
    W.take(lines)
    x, y = q.cap
    W.take(details.fuel_cap(*W.on_skin(x, y), r=0.050))
    W.take(gear_mounts(P, ctx.att, W.belly, bay))
    ride = [(W.inner, track_fairings(W, q.tracks[:1], lambda y: q.lo_in)), (W.outer, track_fairings(W, q.tracks[1:], lambda y: q.lo_out))]
    parts = W.build()
    spoiler_panels(W, lid, q.spoiler, 2, edge=0.001, rim="seal")
    wing_ = next(p for p in parts if p.id == "wing_R")
    bay_rims(W, wing_, bay.sdf, inner=1.005)
    wing_.add(shroud_end(W, W.outer, float(q.lo_out) - 0.10), "livery_plan").add(bay_end(W, W.outer, ail), "livery_plan")
    for flap, bag in ride:
        flap.meshes[:] = [(Mesh(m.V + [0.002, 0.0, -0.0012], m.F, m.N), mt) for m, mt in flap.meshes]              # 1 mm of air between its skin and the shroud's lip: L0 is exact to a quarter of a millimetre only
        flap.take(bag)
        ease(flap)
    tab_bar(*(next(p for p in parts if p.id == i) for i in ("aileron_R", "aileron_tab_R")))
    parts = fixed_tab(parts, "aileron_tab_R", "aileron_R")
    return W, both([q for p in parts for q in (fine(p, 0.170, ("gloss_black",)) if p.id == "wing_R" else [p])])


def tip_lens(W, y0, y1, up, low, r, lamps):
    """Wing.lamp_bay() at the corner of a wing tip, where the leading edge turns aft: in plan its cover is a rectangle that stands on the straight line between the edge's points at the butt lines y0 and y1 and reaches `up`
    (above) and `low` (below) metres back from it, the corners rounded with r.  (lamp_bay() measures along the chord: where the edge runs aft that strip is thin and ends in a point.)  -> Bag"""
    a, c = (np.array([float(W.pf.x_le(v)), v]) for v in (y0, y1))
    L = float(np.linalg.norm(c - a))
    t = (c - a) / L
    n = np.array([t[1], -t[0]])                                                                # aft and inboard

    def g(R, uv):
        q = R[:, :2] - a
        s = q @ t
        return np.where(np.abs(R[:, 1] - 0.5 * (y0 + y1)) < 0.35, rounded_and(q @ n - np.where(uv[:, 1] >= 0, up, low), np.maximum(-s, s - L), r), 1.0)
    W._band = lambda *_: g
    try:
        return W.lamp_bay(y0 - 0.04, y1 + 0.02, 0.16, 0.07, lamps)                               # (these numbers only size the grid and the depth of the housing here; the slanting rectangle reaches farther inboard than y0)
    finally:
        del W._band


def tab_bar(host, tab, deep=0.030):
    """A dark strip in the middle of the gap ahead of a trim tab, on the part that carries it (a real one hangs on a piano hinge there): one looked through the gap, a dotted light line along the tab.
    It ends half a millimetre inside the tab's front face, on the hinge line, where the tab hardly moves."""
    o, a = A(tab.pivot["origin"], float), details.u1(A(tab.pivot["axis"], float))
    f = next(m for m, _ in tab.meshes if m.N[:, 0].mean() < -0.6)
    t = (f.V - o) @ a
    d = f.V - o - t[:, None] * a
    k = np.hypot(d[:, 1], d[:, 2]) < 0.4 * np.hypot(d[:, 1], d[:, 2]).max()
    x = float(np.median(d[k, 0])) + 0.0005
    e = A([1.0, 0, 0]) - a[0] * a
    c = A([o + s * a + v * e for s, v in ((t.min() - 0.005, x), (t.max() + 0.005, x), (t.max() + 0.005, x - deep), (t.min() - 0.005, x - deep))])
    n = details.u1(np.cross(c[1] - c[0], c[3] - c[0]))
    host.add(planar_cap(c, n), "seal").add(planar_cap(c, -n), "seal")


def fixed_tab(parts, tab, host):
    """A trim tab that no state of the app moves becomes part of the surface that carries it (its gaps stay): one mover less."""
    t = next(p for p in parts if p.id == tab)
    next(p for p in parts if p.id == host).take(t)
    return [p for p in parts if p is not t]


# ------------------------------------------------------------------------------------------------ tail
def make_tail(P, ctx, b):
    q = P.tail
    pf = wing.Planform(q.fin, [(z, naca4c(0, 0, t)) for z, t in q.t_fin], axis="z")
    F = tail.fin(pf, body=b, tip=None, fairing=dict(foot=float(q.root[0]), height=float(q.root[1])))
    rud = rudder(F, q, float(q.rudder_slot), back=0.016, sharp=0.0006, nose="seal", follow=True, slim=True)
    z0, z1, xt = q.rudder_tab
    F.tab(rud, z0, z1, xt, gearing=0.0, range=q.rudder_tab_range)
    # the bullet: its nose is fixed on the fin, the rest rides with the tailplane; a gap between them
    B = bullet_body(q)
    H = tail.stabiliser(wing.Planform(q.stab, [(y, naca4c(0, 0, float(t))) for y, t in zip((0.0, 2.6), q.t_stab)]), body=B, tip="upswept", tip_kw=dict(zip(("length", "rake", "te", "rise"), (float(v) for v in q.stab_tip))), fairing=dict(foot=0.023, height=0.026, steps=9))
    strip = next((i for i, (m, _) in enumerate(H._tip.meshes) if m.UV is not None and np.ptp(m.UV[:, 1]) < 1.5), None)          # the open rear edge of the raised tip: Wing._add_tip() would read this strip as a piece of the tip's skin
    strip = None if strip is None else H._tip.meshes.pop(strip)
    y0, y1, xt = q.elevator_tab
    el = tail.elevator(H, *q.y_elevator, tuple(q.xh_elevator), q.elevator_range, tab=dict(y0=y0, y1=y1, xt=xt, gearing=0.0, range=q.elevator_tab_range), tab_side="both", gap=float(q.gap))
    slit_horn(H, el[0], *(float(v) for v in q.horn))
    y0, y1, up, low = q.edge
    H.boots(float(y0), float(y1), float(up), float(low), material="inlet_lip", r=0.004)
    H.take(H.seams(ribs=(0.62, 1.70), spars=(0.22,)))
    F.take(F.seams(ribs=(2.95,)))
    z = np.linspace(pf.s0, float(q.z_rudder[1]) - 0.012, 300)                                    # the line along the front spar: straight, up to the fixed cap (at a constant share of the chord it bent with the front edge and jumped there)
    x = np.interp(z, (2.6, 3.6), [float(pf.x_le(v) + 0.20 * pf.chord(v)) for v in (2.6, 3.6)]) + np.where(z > 3.6, z - 3.6, np.minimum(z - 2.6, 0.0)) * float(pf.x_le(3.6) + 0.20 * pf.chord(3.6) - pf.x_le(2.6) - 0.20 * pf.chord(2.6))
    w = np.sqrt((x - pf.x_le(z)) / pf.chord(z))
    F.take(*(details.seam(F.surf, uv, step=0.10) for k in (1, -1) for uv in F.free_runs(z, k * w)))
    F.take(fin_lid(F), fin_lid(F, float(q.z_rudder[1]) + 0.022, 0.985, -1.0, "seal"))             # and a second lid just above the slot of the rudder: at level L1 a crack at its upper end let one look up into the bullet
    parts = F.build() + H.build()[:1] + el
    for p in el if strip else []:
        if p.id in ("elevator_R", "elevator_L"):
            m, k = strip[0], A([1.0, 1.0 if p.id.endswith("R") else -1.0, 1.0])
            p.add(Mesh(m.V * k, m.F if k[1] > 0 else m.F[:, ::-1], m.N * k), strip[1])
    next(p for p in parts if p.id == "fin").take(rudder_notch(F, rud, q))
    for p in parts:                                                                            # the front edge of a trim tab, inside its gap, is dark
        if "_tab" in p.id:
            p.meshes[:] = [(m, "seal" if m.N[:, 0].mean() < -0.6 else mt) for m, mt in p.meshes]
            h = next(h for h in parts if h.id == p.id.replace("_tab", ""))
            lo, hi = np.min([m.V.min(0) for m, _ in p.meshes], 0) - 0.03, np.max([m.V.max(0) for m, _ in p.meshes], 0) + 0.03
            h.meshes[:] = [(m, "seal" if mt.startswith("livery") and m.N[:, 0].min() > 0.7 and (m.V > lo).all() and (m.V < hi).all() else mt) for m, mt in h.meshes]      # so is the wall it turns in front of
            tab_bar(h, p)
    parts += [split_bullet(B, q, F, H, parts), tail.dorsal(b, F, q.dorsal, half=[tuple(r) for r in q.dorsal_half])]
    parts += tail.ventral(b, q.ventral, t=float(q.ventral_t), foot=0.03, moving=q.ventral_rudder)
    parts[-1].meshes[:] = keel_rudder([tuple(float(v) for v in r) for r in q.ventral_rudder], 0.9 * float(q.ventral_t)).meshes
    return parts, F, H, B


def keel_rudder(o, t, r=0.012):
    """Rudder of the ventral fin: outline o = [(x, z)] in the order lower corner, foot and top of the trailing edge, top and foot of the hinge line; t = thickness (m), r = radius of its two ends (m).  Its sections run
    from the hinge line to the trailing edge and are thin at the edge up to the corner (tail.ventral() cuts level sections: near a rising top edge they are short, and the corner came out thick).  -> Bag"""
    c, b0, b1, a1, a0 = (np.asarray(v, float) for v in o)
    af = naca4c(0, 0, 0.10)
    w = np.unique(np.r_[np.linspace(0, 1, grid_count(17, 9)), np.sqrt((c[0] - a0[0]) / (b0[0] - a0[0]))])
    u = w * w
    low = np.stack([a0[0] + u * (b0[0] - a0[0]), np.interp(u, [0, (c[0] - a0[0]) / (b0[0] - a0[0]), 1], [a0[1], c[1], b0[1]])], 1)
    top = a1 + u[:, None] * (b1 - a1)
    h = np.asarray(af.thickness(u), float)
    h = 0.5 * t * (h - h[-1] * u) / (h - h[-1] * u).max()
    k = np.sin(np.linspace(0, np.pi / 2, 5))
    tall = np.linalg.norm(top - low, axis=1).mean()
    v = np.r_[r / tall * (1 - np.sqrt(1 - k ** 2)), np.linspace(r / tall, 1 - r / tall, 8)[1:-1], 1 - r / tall * (1 - np.sqrt(1 - k ** 2))[::-1]]
    e = np.r_[k, np.ones(6), k[::-1]]
    b = Bag()
    for s in (1.0, -1.0):
        P = np.array([[(*(low[i] + vv * (top[i] - low[i])), s * ee * h[i]) for i in range(len(u))] for vv, ee in zip(v, e)])[..., [0, 2, 1]]
        b.add(details.surface(P, False, (0, s, 0)), "livery_side")
    return b


def slit_horn(H, el, y0, slope, width):
    """Balance horn of an elevator behind one straight slit that runs from the hinge line at the butt line y0 forward, `slope` metres per metre outboard, to the edge of the tip, `width` metres wide: the slit cuts the skins of
    the tailplane and of its tip alike.  (The horn of Wing.plain() is a step: ahead along one butt line, then outboard along one chord share.)  The elevator el is registered without a horn; here the tailplane's skin, cove
    and tip are cut along the front wall of the slit, the elevator gets the skins behind its rear wall in place of its round nose, and both walls are closed.  Call it before H.build()."""
    m, S, (T, _, _) = H._record(el), H.surf, H._tipsurf
    tip, = [q for q, _ in H._tip.meshes]
    mu, ml = m["mu"], m["ml"]
    n = np.array([1.0, slope]) / np.hypot(1.0, slope)                                          # square to the slit, toward the horn
    t = np.array([-slope, 1.0]) / np.hypot(1.0, slope)
    skin = lambda s, x, up: np.asarray(H.on_chord(np.atleast_1d(np.asarray(s, float)), np.atleast_1d(np.asarray(x, float)), up)[0], float)
    K = skin(y0, mu(y0), True)[0, :2]
    f = lambda R: (R[..., :2] - K) @ n                                                          # metres behind the rear wall
    fine_ = 0.008 if grid_step(1.0) == 1.0 else 0.016

    def edge(piece, at_, sheet=None):
        """Points of a cut piece on the wall f = at_, from the inner end to the tip's edge; sheet = 1 upper, -1 lower side."""
        e = np.sort(np.concatenate([piece.F[:, [0, 1]], piece.F[:, [1, 2]], piece.F[:, [2, 0]]]), 1)
        e, c = np.unique(e, axis=0, return_counts=True)
        k = np.unique(e[c == 1])
        k = k[(np.abs(f(piece.V[k]) - at_) < 6e-4) & (True if sheet is None else piece.UV[k, 1] * sheet > 0)]
        P_ = piece.V[k]
        return P_[np.argsort(P_[:, :2] @ t)]

    def joined(*rows):
        P_ = np.vstack(rows)
        return P_[np.r_[True, np.linalg.norm(np.diff(P_, axis=0), axis=1) > 1.5e-4]]

    def ring(G, at_):
        """A grid [span, point, xyz] of a nose or a cove cut off at the wall f = at_: the rows inboard of it and the points in which its lines meet it.  -> grid"""
        F_ = f(G) - at_
        i = (F_ >= 0).argmax(0)                                                                  # first row past the wall
        j = np.arange(G.shape[1])
        w = F_[i - 1, j] / (F_[i - 1, j] - F_[i, j])
        last = G[i - 1, j] + w[:, None] * (G[i, j] - G[i - 1, j])
        keep = int((F_ < -0.012).all(1).argmin())                                                # rows that lie wholly inboard
        return np.concatenate([G[:keep], last[None]])

    def sheet_of(G, old):
        g = grid_surface(G)
        near = lambda q: q.N[np.linalg.norm(q.V - G[len(G) // 2, G.shape[1] // 2], axis=1).argmin()]
        return g if near(g) @ near(old) > 0 else g.flipped()
    build_skin = H.skin

    def fixed_skin(**kw):
        out = build_skin(**kw)
        g = lambda R, uv: f(R) + width
        out["skin"], _ = cut(S, refine(S, out["skin"], [(g, fine_)], levels=5), g)
        cove, rows = out["cove"], len(H._spans(m["y0"], m["y1"], 0.12))
        G = ring(cove.V.reshape(rows, -1, 3), -width)
        out["cove"] = sheet_of(G, cove)
        fixed_skin.last, fixed_skin.skin = G[-1], out["skin"]
        return out

    def wall_(upper, lower, back, sg):
        """The section between the two skins on a wall of the slit: upper, lower = points from the inner end to the tip's edge, back = the curve from the lower to the upper inner end."""
        back = back if np.linalg.norm(back[0] - lower[0]) < np.linalg.norm(back[-1] - lower[0]) else back[::-1]
        P_ = joined(upper, lower[::-1], back)
        return planar_cap(P_, (*(sg * n), 0.0))

    def tip_(w):
        g0, g1 = (lambda R, uv: f(R) + width), (lambda R, uv: f(R))
        fine_tip = refine(T, tip, [(g0, fine_), (g1, fine_)], levels=5)
        fore, _ = cut(T, fine_tip, g0)
        _, aft = cut(T, fine_tip, g1)
        rows = [joined(edge(fixed_skin.skin, -width, k), edge(fore, -width, k)) for k in (1, -1)]
        w.take(Bag([(fore, H.material), (wall_(*rows, fixed_skin.last, 1.0), H.material)]))
        # the elevator: its nose ends at the rear wall, from there on the skins of the tailplane go on over it
        rn = len(H._spans(m["y0"] + m["gap"] + m["slip"][0], m["y1"], 0.12))
        i = next(i for i, (q, _) in enumerate(el.meshes) if q.nv == rn * grid_count(17, 9) and q.N[:, 0].mean() < -0.4)
        nose = ring(el.meshes[i][0].V.reshape(rn, -1, 3), 0.0)
        el.meshes[i] = (sheet_of(nose, el.meshes[i][0]), H.material)
        behind = [aft]
        for up, share in ((True, mu), (False, ml)):
            lo, hi = y0 - 0.10, m["y1"]
            for _ in range(40):                                                                  # where the front edge of the elevator's skin crosses the wall
                c = 0.5 * (lo + hi)
                lo, hi = (lo, c) if f(skin(c, share(c), up))[0] > 0 else (c, hi)
            s = np.unique(np.r_[np.linspace(hi, m["y1"], grid_count(9, 5)), [v for v in H._spans(m["y0"] + m["gap"], m["y1"]) if v > hi + 0.004]])
            s = s[np.r_[True, np.diff(s) > 0.002]]
            a, b = np.zeros(len(s)), np.asarray(share(s), float)
            c = b.copy()
            for _ in range(40):                                                                  # chord share of the wall at every span
                k = 0.5 * (a + c)
                j = f(skin(s, k, up)) < 0
                a, c = np.where(j, k, a), np.where(j, c, k)
            c[0] = b[0]
            W_ = np.sqrt(c)[:, None] + (np.sqrt(b) - np.sqrt(c))[:, None] * np.linspace(0, 1, grid_count(9, 5))
            W_ = W_ if up else -W_
            behind.append(H._quads(np.stack([np.repeat(s, W_.shape[1]), W_.ravel()], 1), len(s), W_.shape[1], S))
            behind[-1].front = S.P(np.stack([s, W_[:, 0]], 1))
        rows = [joined(behind[1 if k > 0 else 2].front, edge(aft, 0.0, k)) for k in (1, -1)]
        for q in behind:
            el.add(Mesh(q.V, q.F, q.N, q.UV), H.material)
        el.add(wall_(*rows, nose[-1], -1.0), H.material)
    H.skin, H._add_tip = fixed_skin, tip_


def rudder(F, q, slot=0.008, back=0.0, sharp=0.0, nose=None, follow=False, slim=False):
    """tail.rudder() with a foot, for a rudder with a wide open gap `slot` ahead of it; back = the lips of the fin end this much (m) farther ahead of the hinge than plain() sets them (a rudder with a
    large swing: its flat side rises from under them); sharp = the two sides of the foot meet in one line where they come nearer than this (m) to the middle plane (its rear edge was an open slit);
    nose = material of the round nose inside the slot (painted, the sun drew the slot as a bright line: the shadow's grid is too wide for it); follow = the top of the foot, which overlaps the gap below the
    rudder, leans with the trailing edge (it stood upright there and left a notch as deep as the edge leans over that height: 18 mm on the Phenom); slim = the foot is nowhere thicker than the rudder is
    behind the same place of its hinge: tail._foot() carries the whole section down over a foot that grows shorter, and its rear end swelled out like a boot.
    q.rudder_gap = air at both ends, or a pair (foot, top).  -> Part rudder"""
    z0, z1 = (float(v) for v in q.z_rudder)
    gaps = [float(v) for v in (q.rudder_gap if np.ndim(q.rudder_gap) else (q.rudder_gap,) * 2)]
    p = F.plain(z0, z1, tuple(q.xh_rudder), kind="rudder", range=q.rudder_range, gap=gaps if gaps[0] != gaps[1] else gaps[0], slot=slot, root_open=True)
    m = F._record(p)
    if back:
        m["lo"], m["up"] = ((lambda s, f=f: f(s) - back / F.pf.chord(s)) for f in (m["lo"], m["up"]))
        F._refair()                                                         # the root fairing ends at the same place
    if slim:                                                                # the wall of the slot runs 1 mm under the skin for a hand's breadth behind its lip: at level L1 it broke through as a dashed line
        plain_curve = F._cove_curve

        def curve(k):
            f = plain_curve(k)

            def deeper(sec):
                c, (xa, xb), ch, af = f(sec).copy(), (float(k["up"](F._s_of(sec))), float(k["lo"](F._s_of(sec)))), sec.chord, sec.airfoil
                room = lambda x, lip: (0.001 + np.minimum(0.30 * np.maximum((lip - x) * ch - 0.0005, 0), 0.0035)) / ch
                top = c[:, 1] > af.camber(c[:, 0])
                c[1:-1, 1] = np.where(top, np.minimum(c[:, 1], af.upper(c[:, 0]) - room(c[:, 0], xa)), np.maximum(c[:, 1], af.lower(c[:, 0]) + room(c[:, 0], xb)))[1:-1]
                return c
            return deeper if k is m else f
        F._cove_curve = curve
    def foot():
        bag = tail._foot(F, z0, wing.law(tuple(q.xh_rudder), z0, z1), [tuple(r) for r in q.rudder_foot], gaps[0])
        o, a = p.pivot["origin"], p.pivot["axis"]
        te = lambda z: np.asarray(F.pf.point(z, 1.0, 0.0), float)[..., 0]
        for m, _ in bag.meshes if follow else []:
            up = m.V[:, 2] > z0
            m.V[up, 0] += (te(m.V[up, 2]) - te(z0)) * np.clip((m.V[up, 0] - o[0]) / (te(z0) - o[0]), 0, 1)
        if slim:                                                                # after the lean: before it the top of the foot stood 1 mm proud of the rudder, a shelf that caught the light as a dotted line
            f = slim_foot(F, bag.meshes[0][0], z0, float(q.xh_rudder[0]), p.pivot)
            f.V[:, 1] -= np.sign(f.V[:, 1]) * np.minimum(0.0004 * np.clip((f.V[:, 2] - z0) / (f.V[:, 2].max() - z0), 0, 1), np.abs(f.V[:, 1]))
            top = f.V[f.V[:, 2] > f.V[:, 2].max() - 1e-6]
            bag.meshes[:2] = [(f, bag.meshes[0][1]), (planar_cap(top[:-1] if np.linalg.norm(top[0] - top[-1]) < 1e-6 else top, (0, 0, 1.0)), bag.meshes[1][1])]
        for m, _ in bag.meshes if sharp else []:
            m.V[np.abs(m.V[:, 1]) < sharp, 1] = 0.0
        behind = lambda V: V[:, 0] - o[0] - (V[:, 2] - o[2]) * a[0] / a[2]                          # metres behind the hinge line
        for i, (m, mt) in enumerate(p.meshes if nose else []):
            if behind(m.V).max() < 0.06:
                p.meshes[i] = (m, nose)
                if slim:                                                    # and the front of the foot under it, up to the same line: the slot is dark down to the hull
                    end = behind(m.V[m.V[:, 2] < z0 + 0.10]).max()
                    bag.meshes[:] = [(k, mat) for f, mt_ in bag.meshes for k, mat in ((trimmed(f, lambda g: behind(g.V) - end), mt_), (trimmed(f, lambda g: end - behind(g.V)), nose)) if k is not None and k.nf]
        return bag
    F._late.append(lambda: p.take(foot()))
    return p


def rudder_notch(F, p, q):
    """The front corner of the rudder's upper edge, lowered: the hinge leans aft, so the side of the rudder toward which it swings rises, by 34 mm beside the hinge and by nothing a quarter of a metre behind it.  The edge
    drops from q.rudder_notch[2] metres behind the hinge line forward by q.rudder_notch[0] at q.rudder_notch[1] and stays there.  And the lid for the fin: a dark plate in the middle plane that hangs into the gap down to
    7 mm over the rudder (there it never rises), so that nobody looks through between rudder and cap.  -> Bag"""
    deep, x0, x1 = (float(v) for v in q.rudder_notch)
    o, a = p.pivot["origin"], p.pivot["axis"]
    z1, gap, lean = float(q.z_rudder[1]), float(q.rudder_gap[1]), a[0] / a[2]
    hinge = lambda z: o[0] + (z - o[2]) * lean

    def drop(d):
        t = np.clip((x1 - d) / (x1 - x0), 0, 1)
        return deep * t * t * (3 - 2 * t)
    z0, zt = float(q.z_rudder[0]), z1 - gap

    def lowered(V):                                                                              # evenly over the whole height: pieces with other rows keep their common edges
        w = np.clip((V[:, 2] - z0) / (zt - z0), 0, 1) * drop(V[:, 0] - hinge(V[:, 2]))
        return V - w[:, None] * A([lean, 0, 1.0])
    lid = next(i for i, (m, _) in enumerate(p.meshes) if np.abs(m.V[:, 2] - zt).max() < 1e-4)
    p.meshes.pop(lid)
    edge = np.vstack([m.V for m, _ in p.meshes])
    edge = edge[(np.abs(edge[:, 2] - zt) < 1e-4) & (edge[:, 1] >= -1e-6)]
    edge = edge[np.unique(np.round(edge[:, 0], 5), return_index=True)[1]]
    p.meshes[:] = [(Mesh(lowered(m.V), m.F, m.N, m.UV), mt) for m, mt in p.meshes]
    g = details._grid(A([lowered(edge * [1, k, 1]) for k in (1, -1)]), np.broadcast_to(A([0, 0, 1.0]), (2, len(edge), 3)), False)
    p.add(g if np.cross(g.V[g.F[len(g.F) // 2, 1]] - g.V[g.F[len(g.F) // 2, 0]], g.V[g.F[len(g.F) // 2, 2]] - g.V[g.F[len(g.F) // 2, 0]])[2] > 0 else Mesh(g.V, g.F[:, ::-1], g.N), "seal")        # inside the gap, dark like the slot
    x, e = np.linspace(hinge(z1) - 0.085, float(F.pf.point(z1, 1.0, 0.0)[..., 0]) - 0.015, 25), lowered(edge)
    c = np.vstack([np.stack([x, 0 * x, np.interp(x, e[:, 0], e[:, 2]) + 0.007], 1), np.stack([x, 0 * x, 0 * x + z1 + 0.004], 1)[::-1]])
    side = [(details._grid(A([c[:25], c[:24:-1]]) + [0, k * 0.002, 0], np.broadcast_to(A([0, float(k), 0]), (2, 25, 3)), False), A([0, float(k), 0])) for k in (1, -1)]
    ring, d = np.vstack([c, c[:1]]), np.roll(c, -1, 0) - c                                       # and its narrow edge all round
    n = np.stack([d[:, 2], 0 * d[:, 0], -d[:, 0]], 1)
    n *= -np.sign(np.sum(n * (c.mean(0) - c), 1))[:, None]
    for i in range(len(c)):
        r = A([ring[i] - [0, 0.002, 0], ring[i + 1] - [0, 0.002, 0], ring[i + 1] + [0, 0.002, 0], ring[i] + [0, 0.002, 0]])
        side.append((planar_cap(r, unit(n[i:i + 1])[0]), n[i]))
    return Bag([(m if np.sum(np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]]) @ u) > 0 else Mesh(m.V, m.F[:, ::-1], m.N), "seal") for m, u in side])


def slim_foot(F, m, z0, xh, pv):
    """The grid of tail._foot() (rows of one height each) as thick as the fin's own section is at every place, measured from the hinge line in shares of the way to the trailing edge; its round front and lower edge
    stay.  -> Mesh"""
    nz = len(np.unique(np.round(m.UV[:, 0], 9)))
    V = m.V.reshape(nz, -1, 3).copy()
    o, a = pv["origin"], pv["axis"]
    te = lambda z: np.asarray(F.pf.point(z, 1.0, 0.0), float)[..., 0]
    z = V[..., 2]
    h = o[0] + (z - o[2]) * a[0] / a[2]
    u = xh + (1 - xh) * np.clip((V[..., 0] - h) / (te(z) - h), 0, 1)
    T = np.array([np.asarray(F.pf.airfoil(float(v[0]))._t(w), float) * float(F.pf.chord(float(v[0]))) for v, w in zip(z, u)])
    k = int(np.argmin(np.abs(z[:, 0] - z0)))
    V[..., 1] *= T / np.maximum(T[k][None], 1e-6)
    g = grid_surface(V)
    N = g.N if np.sum(g.N * m.N) > 0 else -g.N
    return Mesh(V.reshape(-1, 3), m.F, N, m.UV)


def fin_lid(F, s=None, share=1.0, up=1.0, material="livery_side"):
    """The fin closed on top, inside the bullet: through the gap between the bullet's fixed nose and the rest one would look into it.  Or closed at another height s, share = its size against the section there,
    up = 1 facing up, -1 down.  -> Bag"""
    k = grid_count(65)
    V = F.surf.P(np.stack([np.full(k, F.pf.s1 if s is None else s), np.linspace(-1, 1, k)], 1))
    c = 0.5 * (V.min(0) + V.max(0))
    return Bag([(planar_cap(c + share * (V - c), (0, 0, float(up))), material)])


def bullet_body(q):
    """The bullet at the crossing of fin and tailplane as a small Body."""
    c, k = A(q.bullet_crown), A(q.bullet_keel)
    return Body(q.bullet_crown, q.bullet_keel, q.bullet_half, [(x, 0.5 * (float(np.interp(x, *c.T)) + float(np.interp(x, *k.T)))) for x in np.linspace(c[0, 0], c[-1, 0], 24)], n_top=2.3, n_bot=2.5)


def split_bullet(B, q, F, H, parts):
    """The bullet cut at the gap before the moving tailplane: the rear goes to the part 'stabilizer'.  -> Part bullet (its nose, fixed on the fin)"""
    x, gap = (float(v) for v in q.bullet_gap)
    behind = (lambda R: R[:, 0] - (H.pf.x_le(np.abs(R[:, 1])) + float(q.xh_elevator[0]) * H.pf.chord(np.abs(R[:, 1])))) if q.get("bullet_collar") else None         # behind the hinge of the elevators its side is closed
    nose, rest = (cut_free(B, B.skin(x0=a, x1=c, step=0.05, around=64)["skin"], w, behind) for a, c, w in ((None, x - 0.5 * gap, (F,)), (x + 0.5 * gap, None, (F, H))))
    front = new_part("bullet").add(nose, "livery_side").add(ring_cap(B, x - 0.5 * gap, 1.0), "livery_side")
    if q.get("bullet_collar"):                                                                  # the root of the tailplane reaches forward over the gap: a collar `bullet_collar` metres under the skins hides its inside
        t, X = np.linspace(0, 1, 73), A([x - 0.5 * gap - 0.004, x + 0.5 * gap + 0.004])
        R = A([B.section(np.full(73, v), t) for v in X])
        m = R.mean(1, keepdims=True)
        N = unit((R - m) * [0, 1.0, 1.0])
        front.add(details._grid(R - float(q.bullet_collar) * N, N), "black")
    next(p for p in parts if p.id == "stabilizer").add(rest, "livery_side").add(ring_cap(B, x + 0.5 * gap, -1.0), "black")
    return front


def cut_free(B, m, wings, behind=None):
    """A piece of a small Body trimmed on the surfaces that run into it (tail.bullet's way); behind(R) > 0: where a tailplane leaves it whole."""
    for W in wings:
        f = (lambda R, W=W: np.minimum(W.implicit(R), W.implicit(R * [1, -1, 1]))) if W.pf.axis == "y" else W.implicit
        if behind is not None and W.pf.axis == "y":
            f = lambda R, g=f: np.maximum(g(R), behind(R))
        g = B.metric(f)
        _, m = cut(B.surf, refine(B.surf, m, [(g, 0.02)], levels=3), lambda R, uv, g=g: g(R, uv) + 0.004)
    return Mesh(m.V, m.F, m.N)


def ring_cap(B, x, sg):
    n = grid_count(72)
    return planar_cap(B.section(np.full(n, x), np.arange(n) / n), (sg, 0.0, 0.0))


# ------------------------------------------------------------------------------------------------ engines
def make_engines(P, ctx, b, blade_detail=2):
    q = P.nacelle
    p0, p1 = A(q.lip_p, float), A(q.exit_p, float)
    rh, rt, xo, xi = (float(v) for v in q.lip)
    xc, xb, rc, rb, rp, lp = (float(v) for v in q.nozzle)
    dia = float(q.fan_dia)
    n = nacelle.engine(p0, p0 - p1, q.stations, lip=dict(r=rh, throat=rt, x=(xo, xi)), duct=dict(x=float(q.fan_x), r=0.5 * dia), fan=dict(dia=dia, n=int(q.blades), hub=float(q.hub), nose="coniptical", nose_len=float(q.spinner), spiral=False, detail=1 if ctx.fast else blade_detail, **dict(q.get("fan_kw", {}))),
                       nozzle=dict(x=(xc, xb), r=(rc, rb), plug=(rp, lp), kind="mixed", lobes=12), squash=q.squash,
                       scoop=[dict(at=(q.scoop[0], q.scoop[1]), size=tuple(q.scoop[2:])), dict(at=(q.drain[0], q.drain[1]), size=tuple(q.drain[2:]))], liner=q.get("liner", "liner_grey"))
    js = [float(v) for v in q.joints]
    x, cb, cn, t, zb, zn, sweep, f = (float(v) for v in q.pylon)
    out = []
    for s in "RL":
        cowl, fan = n.build(s, seams=(*js, (js[0], js[-1], 100.0), (js[0], js[-1], 258.0)), step=float(q.get("step", 0.035)), around=int(q.get("around", 96)))
        if q.get("spinner_material"):
            fan.meshes = [(m, q.spinner_material if mt == "spinner_grey" else mt) for m, mt in fan.meshes]
        fan.detail = True                                                                     # far away the dark end of the inlet stands for it
        inner = new_part(f"details_nozzle_{s}", detail=True)
        for m in [m for m in cowl.meshes if m[1] == "exhaust" and m[0].nv == 5 * 12 * (6 if ctx.fast else 12)]:      # the lobed mixer comes as one sheet and is seen from both sides
            cowl.meshes.remove(m)
            if q.get("mixer"):
                inner.take(mixer(n, s, *(float(v) for v in q.mixer)))
                continue
            G, N = (v.reshape(5, -1, 3)[:, ::1 if ctx.fast else 2] for v in (m[0].V, m[0].N))
            back, e = G - 0.004 * N, (p1 - p0) / np.linalg.norm(p1 - p0)
            for q_, w in ((G, N), (back, -N), (np.stack([G[-1], back[-1]]), np.broadcast_to(e, (2, *G.shape[1:])))):
                inner.add(details._grid(q_, w), "exhaust")
        if q.get("cowl_dots"):
            inner_lines = [v for v in cowl.meshes if v[1] == "seam"]
            cowl.meshes[:] = [v for v in cowl.meshes if v[1] != "seam"]
            out.append(new_part(f"details_cowl_{s}", detail=True).take(Bag(inner_lines), cowl_dots(n, s, q.cowl_dots)))
        if q.get("lean"):
            for part in (cowl, *out[-1:]) if q.get("cowl_dots") else (cowl,):
                part.meshes[:] = [(leaned(m, p0 * [1, 1 if s == "R" else -1, 1], (p1 - p0) * [1, 1 if s == "R" else -1, 1], *(float(v) for v in q.lean)), mt) for m, mt in part.meshes]
        out += [cowl, fan, inner]
        out.append(nacelle.pylon(n, b, (cb, cn), t, x, z=zb, sweep=sweep, side=s, fairing=f, z_nacelle=zn, n=92))                    # (with 52 points the round nose of its fillet on the hull was a polygon)
    return out, n


def leaned(m, p, e, deg, end):
    """The front of an engine cowl sheared along its axis (through p, direction e): the lower lip goes aft and the upper one forward by `deg` degrees, fading out at the length `end` behind the lip.  -> Mesh"""
    e = e / np.linalg.norm(e)
    s = (m.V - p) @ e
    w = np.clip(1 - s / end, 0, 1)
    k = np.tan(np.radians(deg)) * w * w * (3 - 2 * w)
    V = m.V + (k * ((p + s[:, None] * e)[:, 2] - m.V[:, 2]))[:, None] * e
    return Mesh(V, m.F, unit(m.N + (k * (m.N @ e))[:, None] * [0, 0, 1.0]))


def mixer(n, side, s0, s1, r0, crest, valley, k):
    """The lobed mixer between the core's jet and the by-pass air, seen from behind in the nozzle: a tube of radius r0 at s0 whose wall waves out to `crest` and in to `valley` at s1 (metres behind the lip, radii), k lobes
    with nearly parallel sides, 3 mm thick, both sides and the rear edge closed.  -> Bag"""
    p, e, u, o = n._axes(side)
    k = int(k)
    th = np.linspace(0, 2 * np.pi, k * grid_count(15, 8) + 1)
    x = np.linspace(0, 1, grid_count(7, 5))
    w = np.tanh(1.7 * np.cos(k * th)) / np.tanh(1.7)
    g = x * x * (3 - 2 * x)
    r = r0 + g[:, None] * np.where(w > 0, (crest - r0) * w, (r0 - valley) * w)
    er = np.cos(th)[:, None] * u + np.sin(th)[:, None] * o
    P = p + (s0 + (s1 - s0) * x)[:, None, None] * e + r[..., None] * er
    N = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
    N[:, [0, -1]] = unit(N[:, [0, -1]].sum(1))[:, None]
    N = N if np.sum(N * er) > 0 else -N
    Q = P - 0.003 * N
    return Bag([(details._grid(P, N), "exhaust"), (details._grid(Q, -N), "exhaust"), (details._grid(A([P[-1], Q[-1]]), np.broadcast_to(e, (2, len(th), 3))), "exhaust")])


def cowl_dots(n, side, rows, r=0.0036, lift=0.0004):
    """Fasteners along the joints of a cowl: rows = [(station s0, s1, angle0, angle1, pitch)], along a ring (s0 = s1) or along the cowl (angle0 = angle1): flat discs that fade like the panel lines.  -> Bag"""
    out = []
    for s0, s1, a0, a1, pitch in ((float(v) for v in q) for q in rows):
        L = abs(s1 - s0) if s0 != s1 else abs(np.radians(a1 - a0)) * float(n.radius(s0))
        t = (np.arange(int(L / pitch)) + 0.5) * pitch / L
        P, N = n.on_skin(s0 + (s1 - s0) * t, a0 + (a1 - a0) * t, side)
        for c, m in zip(P, N):
            a, l_, m = details.axes_of(m)
            v = 2 * np.pi * np.arange(8) / 8
            out.append(details.fan(c + lift * m + r * (np.cos(v)[:, None] * a + np.sin(v)[:, None] * l_), m))
    return Bag([(Mesh.merge(out), "seam")])


# ------------------------------------------------------------------------------------------------ cabin
def make_interior(P, ctx, b, panes):
    q = P.interior
    z = float(q.floor)
    ck, st, lin = new_part("cockpit_interior"), new_part("cabin_seats", qty=6), new_part("cabin_lining")
    x, y = q.crew
    for s in (-1, 1):
        ck.take(interior.seat((x, s * y, z), w=0.50, back_h=0.62, recline=12.0, material="leather"))
    for x, y, sg in q.seats:
        for s in (-1, 1):
            g = interior.seat((float(x), s * float(y), z), w=0.47, back_h=0.62, recline=16.0, headrest=True, harness=False)
            st.take(g if sg < 0 else g.moved(turn_round(float(x), s * float(y))))
    x, z0, z1 = (float(v) for v in q.panel)
    ck.take(interior.panel(b, x, z0, z1, displays=[(v, z1 - 0.175, 0.31, 0.215) for v in (-0.36, 0.0, 0.36)]), interior.glareshield(b, *(float(v) for v in q.shield)))
    for s in (-1, 1):
        ck.take(interior.yoke((x + 0.24, s * float(q.crew[1]), z1 - 0.30), w=0.30))
    ck.take(deck_fittings(P, b, z), header(P, b))
    lin.take(interior.cabin_lining(b, 2.03, float(q.rear), [(2.03, float(q.nose_floor)), (float(q.step), z)], offset=0.032, openings=panes, step=0.09, around=72, grow=-0.003), rear_wall(b, float(q.rear) + 0.005, z))
    return [ck, st, lin]


def rear_wall(b, x, z, r=0.10):
    """The wall behind the cabin as one sheet that faces forward, with a round corner of radius r into the lining.  interior.bulkhead() is a plate 20 mm thick whose rim lies 20 mm under the skin, square to it: where a
    pixel is wider than that (30 m and more) the rasteriser took the depth of its middle, not of the spot it covers, and the rim shone through dark paint as a pale upright line behind the wing.  The corner leaves
    the lining at its own slope, and the wall square to the skin begins r farther in.  -> Bag"""
    s, k = np.linspace(0, 0.5, 41 if grid_step(1.0) == 1.0 else 21), 1e-3

    def ring(xs, g):                                                                             # half a section from crown to keel, g metres inside the skin
        q = lambda v: np.asarray(b.section(np.full(len(s), xs), v), float)[..., 1:]
        d = q(s + k) - q(s - k)
        n = np.stack([-d[:, 1], d[:, 0]], 1) / np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
        p = q(s)
        n = n * np.where(np.sum(n * (p - [0.0, 0.5 * (p[0, 1] + p[-1, 1])]), 1) < 0, 1.0, -1.0)[:, None]
        p = p + g * n
        return np.stack([np.full(len(s), xs), np.abs(p[:, 0]) * (np.abs(p[:, 0]) > 1e-6), p[:, 1]], 1)
    turn = np.linspace(0, 0.5 * np.pi, 7)                                                        # from just outside the lining (32 mm inside the skin) round to the wall
    R = np.stack([ring(x - r + r * np.sin(v), 0.030 + r * (1 - np.cos(v))) for v in turn])
    flat = np.stack([R[-1] * [1.0, u, 1.0] for u in (1.0, 0.0)])
    out = Bag()
    for g, up in ((R, None), (flat, (-1.0, 0, 0))):
        m = grid_surface(g)
        m = Mesh(m.V, m.F, m.N, m.UV) if (up is None and np.sum(m.N[:, 1] * m.V[:, 1]) < 0) or (up is not None and m.N[:, 0].mean() < 0) else m.flipped()
        m = trimmed(m, lambda q: q.V[:, 2] - z + 0.01)
        out.add(m, "lining").add(Mesh(m.V * [1, -1, 1], m.F[:, ::-1], m.N * [1, -1, 1]), "lining")
    return out


def deck_fittings(P, b, z):
    """What a jet's flight deck shows through the windshield beside seats, yokes and panel: centre pedestal with two thrust levers, control strip on the glareshield, overhead panel.  -> Bag"""
    q, out = P.interior, Bag()
    x, L, w, h = (float(v) for v in q.pedestal)                                                # middle, length, width, height over the floor
    top = z + h
    low = max(z, float(q.nose_floor)) if x - 0.5 * L < float(q.step) else z                    # over the nose bay it stands on the raised floor
    out.add(details.rbox([x, 0.0, 0.5 * (low + top)], (L, w, top - low), 0.018, None, 1), "panel_dark").add(details.rbox([x + 0.10, 0.0, top + 0.002], (0.62 * L, 0.78 * w, 0.006), 0.002, None, 1), "gloss_black")
    for s in (-1, 1):
        a, c = A([x - 0.22 * L, 0.034 * s, top - 0.01]), A([x - 0.32 * L, 0.034 * s, top + 0.135])
        out.add(details.rod(a, c, 0.007), "steel").add(details.rbox(c, (0.030, 0.050, 0.038), 0.008, None, 1), "black")
    x, y, zt = (float(v) for v in q.strip)                                                     # rear edge of the glareshield, half width, height
    if q.get("strip_soft"):                                                                      # a padded coaming that grows out of the glareshield, a dark strip of displays and four knobs in its rear face
        s = np.linspace(-1, 1, 15)
        k = np.sqrt(np.clip(1 - np.abs(s) ** 5, 0, 1))[:, None, None]                              # its ends run down into the glareshield
        a = np.linspace(0, 1, 11)
        sec = np.stack([x - 0.105 + 0.150 * a, zt - 0.029 + 0.056 * np.sin(np.pi * np.clip(a / 0.62, 0, 1) / 2) ** 1.2 - 0.024 * np.clip((a - 0.80) / 0.20, 0, 1) ** 2], 1)      # rises softly from the front, rounded edge behind
        G = np.stack([np.broadcast_to(sec[:, 0], (15, 11)), np.broadcast_to(y * s[:, None], (15, 11)), zt - 0.029 + (sec[:, 1] - zt + 0.029)[None] * k[:, :, 0]], -1)
        B = G[:, -1] * [1, 1, 0] + [0.002, 0, zt - 0.055]
        out.add(details.surface(G, False, (0, 0, 1.0)), "leather_glareshield").add(details._grid(A([G[:, -1], B]), np.broadcast_to(A([1.0, 0, 0]), (2, 15, 3))), "panel_dark")
        out.add(details.rbox([x + 0.046, 0.0, zt - 0.020], (0.004, 1.30 * y, 0.024), 0.0015, None, 1), "gloss_black")
        for v in (-0.80, -0.72, 0.72, 0.80):
            out.add(details.rod([x + 0.044, v * y, zt - 0.020], [x + 0.060, v * y, zt - 0.020], 0.0075), "black")
    else:
        out.add(details.rbox([x, 0.0, zt], (0.090, 2 * y, 0.058), 0.010, None, 1), "panel_dark").add(details.rbox([x + 0.044, 0.0, zt], (0.004, 1.86 * y, 0.040), 0.0015, None, 1), "gloss_black")
    x, L, w = (float(v) for v in q.overhead)
    s = float(b.z_top(x + 0.5 * L) - b.z_top(x - 0.5 * L)) / L
    c = 1 / np.hypot(1, s)
    M = np.stack([A([c, 0, s * c]), A([0, 1.0, 0]), A([-s * c, 0, c])], 1)
    return out.add(details.rbox([x, 0.0, float(b.z_top(x)) - float(q.overhead_drop)], (L, w, 0.045), 0.010, M, 1), "panel_dark")


def header(P, b):
    """Along the upper edge of the windshield: a folded sun visor on each side, the standby compass on the centre post; a headset on its hook by each side window.  -> Bag"""
    q, out = P.interior, Bag()
    x, y, w, h, drop = (float(v) for v in q.visor)
    for s in (-1, 1):
        z = float(b.top_z(x, s * y)) - drop
        k = np.radians(24.0)
        M = np.stack([A([np.cos(k), 0, np.sin(k)]), A([0, 1.0, 0]), A([-np.sin(k), 0, np.cos(k)])], 1)
        out.add(details.plate(details.rrect_pts(0.5 * h, 0.5 * w, 0.018), A([x, s * y, z]), M[:, 0], M[:, 1], 0.007), "gloss_black").add(details.rod([x + 0.45 * h, s * y - 0.40 * w, z + 0.26 * h], [x + 0.45 * h, s * y + 0.40 * w, z + 0.26 * h], 0.006), "steel_dark")
        out.take(interior.headset_hook([float(v) for v in q.headset] * A([1, s, 1])))
    x, dz = (float(v) for v in q.compass)
    c = A([x, 0.0, float(b.z_top(x)) - dz])
    out.add(details.rbox(c, (0.055, 0.062, 0.050), 0.010, None, 1), "black").add(details.plate(details.rrect_pts(0.022, 0.013, 0.003), c + [0.0285, 0, 0], (0, 1.0, 0), (0, 0, 1.0), 0.003), "gloss_black").add(details.rod(c + [0, 0, 0.02], c + [0, 0, 0.055], 0.008), "black")
    return out


def turn_round(x, y):
    """Half a turn about the upright through a seat's middle: a seat that faces aft."""
    from lib.kernel import rotation_about
    return rotation_about((0, 0, 1.0), np.pi, (x + 0.02, y, 0.0))


# ------------------------------------------------------------------------------------------------ gear, parked axes
def make_gear(P, ctx, b, W):
    q, att = P.gear, ctx.att
    dm, wm, rm = float(q.tyre_main), float(q.width_main), float(q.rim_main)
    ax = A([q.main[0], q.main[1], q.axle_main], float)
    T = att.point(A([*q.trunnion], float))
    ang, axis = float(q.main_angle), (1.0, 0, 0)
    leg = gear.main_leg("trailing", T, ax, dm, wm, rm, knee=(float(q.knee[0]), T[1], float(q.knee[1])), r=float(q.leg_r), n=64, holes=8)
    # the door: lower skin of wing and fairing over the trough, hinged along its outer edge, hangs down beside the leg
    o = main_bay(P)[1]
    y = float(o.hi[1]) - 0.006
    door = gear.gear_door("main_R", W.belly, o, [W.belly.P(A([[v, y]]))[0] for v in (float(o.lo[0]) + 0.06, float(o.hi[0]) - 0.06)], float(q.leg_door_open), seq="down", t=0.014)
    door.add(*shut_edges(door.meshes, 0.014))
    leg.add(details.rod(on_leg(q, T, float(q.brace[3])), brace_ends(q, att)[1] - [0.026, 0, 0], 0.016), "gear_leg")                                       # the pin beside the leg that the brace holds
    for m, mt in list(leg.meshes):                                                             # its collars are open rings: the lower one stands off the tapering leg, and with the gear half way one looked into it
        w = welded(m) if mt == "gear_leg" and np.ptp(m.V[:, 2]) < 0.06 else None
        r = boundary_loops(w) if w is not None else []
        for k in r if len(r) == 2 else []:
            c = w.V[k].mean(0)
            leg.add(details.rev([(0.0, float(np.linalg.norm(w.V[k] - c, axis=1).mean())), (0.0, 0.0)], c, details.u1(c - w.V.mean(0)), 36), mt)
    K0, K1 = brace_ends(q, att)
    L = float(np.linalg.norm(K1 - K0)) + 0.0008                                                    # straight, a little over the dead centre
    br = gear.brace("main_R", "gear_main_R", K0, K1, float(q.brace[4]) * L, (1 - float(q.brace[4])) * L, axis, (0, 0, 1.0), r=0.015)
    main = gear.retract_leg("gear_main_R", T, axis, ang, leg, braces=[br])
    # nose: arched fork, torque links aft, retracts forward between two long doors that stay open
    dn, wn = float(q.tyre_nose), float(q.width_nose)
    na = A([q.nose, 0.0, q.axle_nose], float)
    top = att.point(A([*q.nose_top], float))
    legn = gear.oleo_nose(top, na, "two", tyre_d=dn, tyre_w=wn, rim_d=float(q.rim_nose), r_cyl=0.043, r_piston=0.026, stroke_shown=0.20, pedal_deg=float(q.pedal), n=60, holes=6, crown=0.018)
    nose = gear.retract_leg("gear_nose", top, (0, 1.0, 0), float(q.nose_angle), legn)
    x0, x1, h, rr = (float(v) for v in q.nose_bay)
    doors = nose_door(b, (x0 + 0.005, x1 - 0.005, 0.004, h - 0.004), 0.035, [A([*b.on_belly(v, h - 0.002)[0]]) for v in (x0 + 0.05, x1 - 0.05)], float(q.nose_door_open))
    nose.append(new_part("details_nose_leg", parent="gear_nose", name="Fittings of the nose gear", detail=True).take(nose_fittings(top, na, dn)))
    parts = fine_gear(gear.turning(main + nose), drum=0.104 * wm, middle=True)
    return both(parts) + plain_main(q, T, ax), both(att.pose([door, doors])), dict(ax=ax, na=na, T=T, top=top, doors=[door, doors])


def on_leg(q, T, down):
    """Point of the middle line of gear.main_leg("trailing"), `down` metres below its trunnion T, parked axes."""
    K = A([float(q.knee[0]), float(q.main[1]) - 0.5 * float(q.width_main) - 0.6 * float(q.leg_r) - 0.012, float(q.knee[1])])                        # the knee, in the plane of the trailing arm
    path = details.smooth_path([T, T + 0.25 * (K - T) + [0, 0.15 * (T[1] - K[1]), 0], T + 0.70 * (K - T), K], 12)
    return A([np.interp(T[2] - down, path[::-1, 2], path[::-1, i]) for i in range(3)])


def brace_ends(q, att):
    """(fixed end, end on the leg) of the folding brace of a main leg, in the plane q.brace[0] metres ahead of the leg, parked axes."""
    ahead, y, z, down, _ = (float(v) for v in q.brace)
    T = att.point(A([*q.trunnion], float))
    B = on_leg(q, T, down) - [ahead, 0, 0]
    F = att.point(A([float(q.trunnion[0]) - ahead, y, z]))
    return A([B[0], F[1], F[2]]), B


def gear_mounts(P, att, belly, bay):
    """What holds a main leg and its brace in the bay: two plates each from the roof down round the pin, level axes.  -> Bag"""
    q, out = P.gear, Bag()
    T, F = att.point(A([*q.trunnion], float)), brace_ends(q, att)[0]
    roof = float(belly.P(bay.pts)[:, 2].max()) + float(q.bay_deep)
    for c, dx, r, wide in ((T, 0.118, 0.052, 0.080), (F, 0.040, 0.030, 0.060)):
        for s in (-1, 1):
            p = att.level(A([c + [s * dx, 0, 0]]))[0]
            h = max(roof + 0.004 - p[2], 0.010)
            t = np.linspace(np.pi, 2 * np.pi, 9)
            out.add(details.plate(np.vstack([np.stack([r * np.cos(t), r * np.sin(t)], 1), [[wide, h], [-wide, h]]]), p, (0, 1.0, 0), (0, 0, 1.0), 0.009), "gear_leg")
    return out


def nose_door(b, box, r, hinge, open_, t=0.005, high=0.018, frame=0.032, inner="door_inside"):
    """Right door of the nose bay, a piece of the belly of the body b: box = (x0, x1, y0, y1) plan view, its two corners at the hinge side rounded with r.  The skin is one regular grid across its bend with the normals of
    the belly itself (gear.gear_door() cuts it from a free mesh, whose long thin triangles drew the edge of a shadow along the bend as saw teeth).  Inside a light shell: a rim `frame` wide and `high` over the skin round
    a pan, with two ribs across it; t = the skin's thickness.  -> Part gear_door_nose_R"""
    from lib.assemble import pivot
    x0, x1, y0, y1 = box
    ny, nx = grid_count(23, 11), grid_count(41, 15)
    back = lambda y: r - np.sqrt(np.maximum(r * r - np.maximum(y - (y1 - r), 0.0) ** 2, 0.0))        # how far the rounded corners stand back at the butt line y
    on = lambda x, y: b.on_belly(np.asarray(x, float), np.asarray(y, float))

    def sheet(xa, xb, ys, n):
        """Points and normals of the belly over the rows ys, each from xa(y) to xb(y)."""
        s = np.linspace(0, 1, n)
        q = [on(xa(y) + (xb(y) - xa(y)) * s, np.full(n, y)) for y in ys]
        return A([v[0] for v in q]), A([v[1] for v in q])

    def mesh(P, N):
        m = details._grid(P, N, False)
        f = np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]])
        F = m.F[np.linalg.norm(f, axis=1) > 1e-10]
        return Mesh(m.V, F if np.sum(f * m.N[m.F[:, 0]]) > 0 else F[:, ::-1], m.N)
    shut = lambda q: np.concatenate([q, q[:1]])
    ys = np.unique(np.r_[np.linspace(y0, y1 - r, ny), y1 - r + r * np.sin(np.linspace(0, 0.5 * np.pi, grid_count(9, 5)))])
    P, N = sheet(lambda y: x0 + back(y), lambda y: x1 - back(y), ys, nx)
    bag = Bag([(mesh(P, N), "livery_side")])
    ring = lambda G: np.concatenate([G[0], G[1:, -1], G[-1, -2::-1], G[-2:0:-1, 0]])
    Q, n = ring(P), ring(N)
    out = unit(np.cross(np.roll(Q, -1, 0) - np.roll(Q, 1, 0), n))
    out = out if np.mean(np.sum(out * (Q - Q.mean(0)), 1)) > 0 else -out
    lip = lambda h, w: shut(Q + w * out - h * n)
    bag.add(mesh(A([lip(0, 0), lip(0.0005, 0.0010), lip(0.0016, 0.0016)]), A([shut(n), shut(unit(n + out)), shut(out)])), "livery_side")                # rolled edge
    bag.add(mesh(A([lip(0.0016, 0.0016), lip(high, 0.0016)]), A([shut(out)] * 2)), "livery_side")
    I, m = on(np.clip(Q[:, 0], x0 + frame, x1 - frame), np.clip(Q[:, 1], y0 + frame, y1 - frame))                    # the inner edge of the rim
    bag.add(mesh(A([lip(high, 0.0016), shut(I - high * m)]), A([shut(-n), shut(-m)])), inner)
    c = I.mean(0)
    wall_ = np.where((np.abs(I[:, 1] - y0 - frame) < 1e-6)[:, None], [0, 1.0, 0], np.where((np.abs(I[:, 1] - y1 + frame) < 1e-6)[:, None], [0, -1.0, 0], np.sign(c[0] - I[:, :1]) * A([1.0, 0, 0])))
    bag.add(mesh(A([shut(I - high * m), shut(I - t * m)]), A([shut(wall_)] * 2)), inner)
    P, N = sheet(lambda y: x0 + frame, lambda y: x1 - frame, np.linspace(y0 + frame, y1 - frame, grid_count(9, 5)), grid_count(21, 9))
    bag.add(mesh(P - t * N, -N), inner)
    for k in (1, 2):                                                                             # two ribs across the pan
        x = x0 + k * (x1 - x0) / 3
        yr = np.linspace(y0 + frame - 0.002, y1 - frame + 0.002, 7)
        R, m = on(np.full(7, x), yr)
        u = 0.010 * A([1.0, 0, 0])
        h = 0.8 * high
        bag.add(mesh(A([R - u - h * m, R + u - h * m]), A([-m, -m])), inner).add(mesh(A([R + u - t * m, R + u - h * m]), np.broadcast_to(A([1.0, 0, 0]), (2, 7, 3))), inner)
        bag.add(mesh(A([R - u - t * m, R - u - h * m]), np.broadcast_to(A([-1.0, 0, 0]), (2, 7, 3))), inner)
    return new_part("gear_door_nose_R", pivot("gear_door", hinge[0], hinge[1] - hinge[0], open=float(open_), seq="down", rest=0.0)).take(bag)


def plain_main(q, T, X, span=0.10):
    """The main legs with their wheels as plain shapes for level L2 and the shadow (coarse.mid_parts), parked axes, within 8 mm of gear.main_leg("trailing"): the simplifier leaves 2,000 triangles a leg.  -> [Part]"""
    r, rod, plate = float(q.leg_r), coarse.mid_rod, coarse.mid_plate
    E = X - [0, 0.5 * float(q.width_main) + 0.6 * r + 0.012, 0]                                  # inner end of the axle, in the plane of the trailing arm
    K = A([float(q.knee[0]), E[1], float(q.knee[1])])
    arm = E - K
    up = details.u1(np.cross(arm, [0, 1.0, 0]))
    up = up if up[2] > 0 else -up
    m = K + 0.45 * arm + 0.050 * np.linalg.norm(arm) * up                                         # the arm is bowed upward, the leg outward
    n, n2 = T + 0.25 * (K - T) + [0, 0.15 * (T[1] - K[1]), 0], T + 0.60 * (K - T) + [0, 0.02 * (T[1] - K[1]), 0]
    s1, s2 = T + 0.12 * (K - T) + [1.9 * r, 0.1 * (K[1] - T[1]), 0], K + 0.86 * arm + 0.95 * r * up
    s = s1 + 0.63 * (s2 - s1)
    leg = Bag().take(coarse.mid_wheel(X, 0.5 * float(q.tyre_main), float(q.width_main), 0.5 * float(q.rim_main), 0.5 * float(q.tyre_main) - X[2], 8), rod(T - [span, 0, 0], T + [span, 0, 0], 0.84 * r, n=6),
                     rod(T, n, 1.25 * r, 1.08 * r), rod(n, n2, 1.06 * r, 1.0 * r), rod(n2, K + 0.4 * r * details.u1(T - K), 1.02 * r, 0.98 * r), plate(K - 0.2 * r * details.u1(arm), m, 1.95 * r, 1.85 * r, 1.05 * r, up),
                     plate(m, E + 0.15 * r * details.u1(arm), 1.85 * r, 1.50 * r, 1.0 * r, up), rod(s1 + 0.4 * r * details.u1(s2 - s1), s, 0.84 * r), rod(s, s2, 0.48 * r, n=6, material="chrome"),
                     rod(E, X, 0.55 * r, n=6))
    return coarse.mid_parts([("gear_main_R", leg), ("gear_main_L", leg.mirrored())])


def stowed_inside(parts, W, P, att, box):
    """With the gear up nothing of a main leg may stand under the closed skins: rows of lib/verify.py with the smallest height over the lower skin of hull and wing: over the door (whose inner side reaches 26 mm in) for the
    leg and for its brace, in the wheel's opening for wheel and leg.  The brace is folded as js/aircraft/kinematics.js folds it."""
    from lib.kernel import rotation_about
    by, (wheel, door, _) = {p.id: p for p in parts if p.lod != "L3"}, main_bay(P)
    S = lower_skin(W.body, W, box, 1e-6)
    go = lambda M, V: V @ A(M)[:3, :3].T + A(M)[:3, 3]
    g, u = by["gear_main_R"].pivot, by["brace_main_R_up"].pivot
    G = rotation_about(g["axis"], np.radians(g["retract"]), g["origin"])
    F, B0, K0, x = (A(u[k], float) for k in ("A", "B0", "K0", "axis"))
    B = go(G, B0[None])[0]
    K = gear.solve_knee(F, B, u["L1"], u["L2"], x, A(u["bend"], float))
    turn = lambda a, c: np.degrees(np.arctan2(np.dot(np.cross(a, c), details.u1(x)), np.dot(a, c)))
    up, lo = rotation_about(x, np.radians(turn(K0 - F, K - F)), F), A(rotation_about(x, np.radians(turn(B0 - K0, B - K)), K0), float)
    lo[:3, 3] += K - K0
    low = {}
    for i, p in by.items():
        M = {"brace_main_R_up": up, "brace_main_R_lo": lo}.get(i, G if "main_R" in i and not i.startswith("gear_door") else None)
        if M is None:
            continue
        V = att.level(go(M, np.vstack([m.V for m, _ in p.meshes])))
        h, q = V[:, 2] - S.P(np.stack([V[:, 0], np.abs(V[:, 1])], 1))[:, 2], np.abs(V[:, 1])
        for name, k in (("door", door.sdf(V[:, 0], q) < 0), ("opening", wheel.sdf(V[:, 0], q) < 0)):
            if k.any():
                c = ("brace" if i.startswith("brace") else "leg", name)
                low[c] = min(low.get(c, 9.0), float(h[k].min()))
    return [verify.least(f"folded main {a}: over the skin of the {'closed door' if c == 'door' else 'belly beside the wheel'}", 0.032 if c == "door" else 0.015, v, source="[inf] own limit") for (a, c), v in sorted(low.items())]


def nose_fittings(T, X, tyre_d):
    """What hangs on the nose strut between the doors and the collar, in front of the torque links: steering cylinder across the leg with its two arms, a manifold block, the ends of the drag brace that runs up into the
    bay, three hoses in open loops [obs: photographs of P4; sizes inf].  T = top of the leg, X = axle, parked axes.  -> Bag"""
    d = details.u1(X - T)
    at = lambda z: T + (z - T[2]) / d[2] * d
    z = X[2] + 0.5 * tyre_d + 0.362                                                              # the middle of the group; nothing reaches down to the collar, which turns with the wheel
    f, out = details.u1(A([-1.0, 0, 0]) + d[0] * d), Bag()
    c = at(z)
    M = np.stack([-f, A([0, 1.0, 0]), -d], 1)
    out.add(details.rbox(c + 0.052 * f, (0.034, 0.060, 0.062), 0.006, M, 1), "gear_leg")
    q = c + 0.082 * f
    out.add(details.rod(q - [0, 0.068, 0], q + [0, 0.068, 0], 0.0185), "steel").add(details.rod(q - [0, 0.128, 0], q + [0, 0.128, 0], 0.0085), "chrome")
    for s in (-1, 1):
        e, g = q + [0, 0.122 * s, 0], at(z - 0.050) + [0, 0.050 * s, 0]
        out.add(details.rod(e - 0.017 * d, e + 0.017 * d, 0.0125), "steel_dark").add(details.arm([e, 0.5 * (e + g) + 0.012 * f, g], [[0.012, 0.008], [0.013, 0.008], [0.015, 0.009]], fore=(0, 0, 1.0), n=12), "gear_leg")
        a, b = c + [0, 0.040 * s, 0.020] + 0.010 * f, at(z + 0.27) + [0, 0.062 * s, 0] + 0.200 * f                      # drag brace, two tubes that meet the leg
        out.add(details.rod(a, b, 0.0125), "gear_leg").add(details.rod(a - [0, 0.012 * s, 0], a + [0, 0.016 * s, 0], 0.0175), "steel_dark")
    for y, top, low, wide in ((0.034, 0.120, -0.052, 0.070), (0.020, 0.150, -0.044, 0.092), (-0.036, 0.075, -0.056, 0.058)):               # hoses, all of another length
        p = [at(z + top) + [0, y, 0] + 0.040 * f, at(z + 0.45 * top) + [0, 2.0 * y, 0] + wide * f, at(z + 0.55 * low) + [0, 2.2 * y, 0] + 0.80 * wide * f, at(z + low) + [0, 1.2 * y, 0] + 0.036 * f]
        out.add(details.tube(details.smooth_path(p, 5), 0.0045, 8), "black")
    return out


# ------------------------------------------------------------------------------------------------ fittings, level axes
def probe_head(p, n, L=0.13, h=0.055, plate=(0.105, 0.105)):
    """An air-data probe: a square plate flush with the skin, a swept strut and a tube that points forward.  -> Bag"""
    a, l_, n = details.axes_of(n)
    M = np.stack([a, l_, n], 1)
    out = Bag([(details.rbox(p + 0.0008 * n, (*plate, 0.0030), 0.0012, M, 1), "metal_dark")])
    q = p + h * n - 0.045 * a
    out.add(details.arm([p - 0.004 * n + 0.01 * a, p + 0.5 * h * n - 0.012 * a, q], [[0.026, 0.0062], [0.020, 0.0056], [0.013, 0.0060]], fore=-a, n=14), "metal")
    return out.add(details.rev([(0.0, 0.0066), (0.75 * L, 0.0066), (0.93 * L, 0.0040), (L, 0.0018), (L, 0.0)], q + 0.012 * a, -a, 14), "metal").add(details.rev([(-0.002, 0.0), (-0.002, 0.0060), (0.0, 0.0066)], q + 0.012 * a, -a, 14), "metal")


def blade(p, n, h, chord, sweep, taper=0.55, t=0.13):
    """Swept blade antenna, h high, chord long at its foot, thickness share t.  -> Mesh"""
    a, l_, n = details.axes_of(n)
    a = a * np.sign(a[0])
    s = np.array([-0.006 / h, 0.35, 0.96, 1.0])
    c = 0.5 * chord * (1 + (taper - 1) * np.clip(s, 0, 1)) * [1, 1, 1, 0.8]
    return details.arm([A(p) + v * h * (n + np.tan(np.radians(sweep)) * a) for v in s], np.stack([c, t * c], 1), fore=-a, e=2.0, n=grid_count(20, 12))


def make_details(P, ctx, b, W, F, H, B, n, parts):
    q, la = P.details, P.lamps
    by = {p.id: p for p in parts}
    fit, big = new_part("details_small", detail=True), new_part("details", detail=True)
    both_sides = lambda bag: Bag().take(bag, bag.mirrored())
    # ---- antennas
    for rows, at, sw in ((q.vhf, b.on_top, 24.0), (q.belly_blade, b.on_belly, 26.0)):
        for x, h, c, cap in ((float(v) for v in r) for r in rows):
            p, nn = at(x)
            big.add(blade(p, nn, h, c, sw), "livery_side")
            if cap:                                                                          # a flat bar on the tip, pointing aft
                a, l_, nn = details.axes_of(nn)
                big.add(details.rbox(p + (h - 0.003) * nn + np.sign(a[0]) * (h * np.tan(np.radians(sw)) + 0.30 * c + 0.20 * cap) * a, (cap, 0.030, 0.007), 0.003, np.stack([a, l_, nn], 1), 1), "livery_side")
    for x, h, c in q.blades:
        fit.add(blade(*b.on_top(float(x)), float(h), float(c), 35.0), "livery_side")
    for x, L, w, h in q.pucks:
        fit.take(details.puck(*b.on_top(float(x)), size=(float(L), float(w), float(h)), material="livery_side"))
    for x, h, c in q.belly_small:
        fit.add(blade(*b.on_belly(float(x)), float(h), float(c), 30.0), "livery_side")
    # ---- nose: probes, lightning strips
    for s in (1, -1):
        for x, z in q.probes:
            fit.take(probe_head(*b.on_side(float(x), float(z), s)))
        x0, x1, y0, y1 = (float(v) for v in q.strips)
        t = np.linspace(0, 1, 24)
        m = details.strip_on(b, b.on_top(x0 + (x1 - x0) * t, s * (y0 + (y1 - y0) * t))[0], 0.011, 0.0022)
        fit.add(m, "strip_grey")
        for e, g in ((m.V[:len(m.V) // 2], m.N[:len(m.V) // 2]), (m.V[len(m.V) // 2:], m.N[len(m.V) // 2:])):          # with sides that go down into the skin: the nose of L1 lies up to 1.5 mm lower
            fit.add(details.surface(np.stack([e, e - 0.006 * g]), False, e.mean(0) - m.V.mean(0)), "strip_grey")
    p, nn = b.on_side(*(float(v) for v in la.inspection), -1)                                  # wing inspection lamp
    fit.add(details.rev([(-0.003, 0.040), (0.0015, 0.040), (0.0025, 0.034)], p, nn, 28), "metal").add(details.rev([(0.0025, 0.034), (0.0040, 0.018), (0.0044, 0.0)], p, nn, 28), "lens")
    # ---- lamps
    x = float(la.beacon[0])
    big.take(details.beacon(A([x, 0.0, float(B.z_top(x)) - 0.004]), (0, 0, 1.0), "beaconTop", r=0.034, h=0.036, src="[inf] on the bullet"))
    big.take(details.beacon(*(v + 0.0 for v in b.on_belly(float(la.belly[0]))), "beaconBot", r=0.040, h=0.050, src="[inf] under the belly fairing"))
    p = W.pf.point(float(la.tip[0]), 1.0, 0.0)                                                 # the white rear lights: one at the trailing edge of each wing tip, none on the tail
    lamp = details.nav_lamp(p - [0.014, 0, 0], (1.0, 0, 0), "tailR", r=0.012, h=0.020, src="[obs] seen at both wing tips")
    big.take(lamp, lamp.mirrored())
    # ---- tail cone: louvres, probes and hinge brackets of the fin
    k, h, w, pitch = (float(v) for v in q.slots)
    for i, s in ((0, 1), (0, -1), (1, 1)):                                                      # one on each side, a second one behind it to starboard only
        fit.take(slots_on(b, *(float(v) for v in q.louvre[i]), s, int(k), (h, w), pitch))
    x, z = (float(v) for v in q.fin_probe)
    p, nn = F.on_skin(x, z, upper=True)
    g = Bag([(details.arm([p - 0.004 * nn, p + 0.13 * nn + [0.03, 0, 0]], [[0.040, 0.008], [0.026, 0.006]], fore=(-1.0, 0, 0), n=12), "livery_side"),
             (details.rod(p + 0.134 * nn - [0.17, 0, 0], p + 0.134 * nn + [0.20, 0, 0], 0.011, 0.005), "metal")])
    fit.take(both_sides(g))
    xh = tuple(P.tail.xh_rudder)
    z0, z1 = (float(v) for v in P.tail.z_rudder)
    for z in (float(v) for v in q.rudder_hinges):
        u = (z - z0) / (z1 - z0)
        p = F.pf.point(z, xh[0] + (xh[1] - xh[0]) * u - 0.030, 0.0)
        y = float(F.on_skin(p[0], z)[0][1])
        xc = p[0] + 0.030 * float(F.pf.chord(z))                                               # the hinge line; the arm rises from the fin's skin over the swinging side of the rudder to a pin beside it
        g = Bag([(details.arm([[xc + d, y + h, z] for d, h in ((-0.170, -0.004), (-0.110, 0.004), (-0.060, 0.013), (-0.015, 0.027), (0.012, 0.034))], [[0.017, 0.0060]] * 5, fore=(0.0, 0.0, 1.0), e=4.0, n=16), "livery_side"),
                 (details.rod([xc, y + 0.031, z - 0.024], [xc, y + 0.031, z + 0.024], 0.0085), "steel_dark")])
        fit.take(both_sides(g))
    # ---- static wicks on the surfaces that carry them
    a, e = q.wicks
    for surf, pid, ys in ((W, "aileron", a), (H, "elevator", e)):
        for y in (float(v) for v in ys):
            w = details.wick(surf.pf.point(y, 0.998, 0.0) - [0.01, 0, 0], L=0.13, material="black")
            by[pid + "_R"].take(w)
            by[pid + "_L"].take(w.mirrored())
    S = W._tip.surf
    for l_ in (float(v) for v in q.wicks_tip):                                                  # on the trailing edges of the winglets
        fit.take(both_sides(details.wick(S.P(A([[l_ * S.ulim[1], 1.0]]))[0] - [0.008, 0, 0], L=0.12, material="black")))
    return [fit, big]


# ------------------------------------------------------------------------------------------------ far shape, level axes
def make_far(P, ctx, b, W, F, H, B, n, panes, dorsal, info):
    """Level L3: the same surfaces sampled coarsely; what folds or slides rides on its mover."""
    q, at, body = P.gear, ctx.att, Bag([])
    windows = [(k, s) for k in P.glazing.cabin for s in (1, -1)] + [(P.glazing.galley, 1)]
    hull_ = far_hull(b, 11, 16, tuned=True)
    pf, rows = W.pf, W.pf.rows                                                                # the many stations of the rounded tip count as none here
    pf.rows = np.vstack([rows[rows[:, 0] < 7.5], rows[-1:]])
    W._tip.far_rows = W._tip.surf.ulim[1] * A([0.0, 0.10, 0.21, 0.55, 1.0])
    wing_ = fuller(coarse.far_wing(W, ns=1, nw=7, without=[W.inner, W.outer]))
    pf.rows = rows
    body.take(hull_, far_shield(b, P.glazing, hull_), glazing.far_panes(b, flight_deck(panes), step=0.8), far_windows(b, windows), wing_, far_dorsal(dorsal, 4),
              coarse.far_plate(P.tail.ventral, 0.05), coarse.far_plate(P.tail.ventral_rudder, 0.05), coarse.far_wing(F, ns=1, nw=5), fuller(coarse.far_wing(H, ns=1, nw=5)), far_hull(B, 5, 6), far_root(W), far_cowl(P, n, (0.0, 0.17, 0.85, 1.75, 2.72), 8), *far_pylons(P, b))
    lev = lambda g: g.moved(at.Mi)
    ax, na, T, top = info["ax"], info["na"], info["T"], info["top"]
    K = A([float(q.knee[0]), ax[1] - 0.5 * float(q.width_main) - 0.065, float(q.knee[1])])              # (the knee stands inboard of the wheel)
    main = lev(Bag().take(far_wheel(ax, q.width_main, 8), coarse.far_tube(T, K, 0.06, 4, "gear_leg"), coarse.far_tube(K, ax - [0, 0.14, 0], 0.045, 4, "gear_leg"),
                          coarse.far_tube(T + [0.085, -0.05, -0.10], ax + [-0.045, -0.13, 0.13], 0.052, 3, "gear_leg")))          # leg, trailing arm, shock absorber
    links = na + A([[0.02, 0, 0.48], [0.19, 0, 0.32], [0.04, 0, 0.17]])                                   # the torque links behind the nose leg: one flat piece
    nose = lev(Bag([(planar_cap(links, (0, sg, 0)), "gear_leg") for sg in (1.0, -1.0)]).take(far_wheel(na, q.width_nose, 6), coarse.far_tube(top, na + [0, 0, 0.12], 0.045, 4, "gear_leg")))
    flaps = [(f"flap_{{}}_{t}", far_fowler(W, f, float(lo))) for t, f, lo in (("in", W.inner, P.wing.lo_in), ("out", W.outer, P.wing.lo_out))]
    movers = [("gear_main_R", main), ("gear_main_L", main.mirrored()), ("gear_nose", nose)]
    for d in info["doors"]:
        movers += [(d.id, far_door(d, "main" in d.id)), (d.id[:-1] + "L", far_door(d, "main" in d.id).mirrored())]
    movers += [(k.format("R"), g) for k, g in flaps] + [(k.format("L"), g.mirrored()) for k, g in flaps]
    return coarse.far_parts([body], movers)


def far_root(W):
    """The tail of the wing's root fairing behind the trailing edge, one flat piece per side from the hull out to the flap.  -> Bag"""
    V = np.vstack([m.V for m, _ in W._fair_bag.meshes])
    V = V[V[:, 0] > 8.6]
    end, mid = V[np.argmax(V[:, 0])], V[np.argmin(np.abs(V[:, 0] - 8.95) - 0.1 * V[:, 1])]
    out = V[np.argmax(V[:, 1])]
    g = Bag([(planar_cap(A([end - [0, 0.10, 0], end, mid, out, out - [0, 0.25, 0]]), (0, 0, s)), "livery_side") for s in (1.0, -1.0)])
    return g.take(g.mirrored())


def spread(D, start, n):
    """n rows of the table D (N, points, 3) that carry its shape best: from `start` on, always the row that lies farthest off the straight line between its chosen neighbours.  -> sorted indices"""
    pick = sorted(set(start))
    while len(pick) < n:
        far = (0.0, None)
        for a, c in zip(pick[:-1], pick[1:]):
            if c - a > 1:
                t = (np.arange(a + 1, c) - a) / (c - a)
                off = np.linalg.norm(D[a + 1:c] - D[a] - t[:, None, None] * (D[c] - D[a]), axis=2).max(1)
                i = int(np.argmax(off))
                far = max(far, (float(off[i]), a + 1 + i))
        if far[1] is None:
            break
        pick = sorted(pick + [far[1]])
    return pick


def far_dorsal(part, n):
    """The dorsal fin as n sections, set where its top line bends most.  -> Bag"""
    u = np.linspace(*part.surf.ulim, 161)
    k = spread(part.surf.P(np.stack([u, np.zeros(len(u))], 1))[:, None], [0, len(u) - 1], n)
    return coarse.far_surf(part.surf, u[k], (-1.0, 0.0, 1.0))


def settle(D, pick, rounds=6):
    """Rows of the table D (N, points, 3) chosen by spread(), each moved between its neighbours as long as the largest distance from the straight lines between them falls.  -> sorted indices"""
    def off(a, c):
        t = (np.arange(a, c + 1) - a) / (c - a)
        return float(np.linalg.norm(D[a:c + 1] - D[a] - t[:, None, None] * (D[c] - D[a]), axis=2).max())
    pick = list(pick)
    for _ in range(rounds):
        old = list(pick)
        for i in range(1, len(pick) - 1):
            a, c = pick[i - 1], pick[i + 1]
            pick[i] = min(range(a + 1, c), key=lambda k: max(off(a, k), off(k, c)))
        if pick == old:
            break
    return pick


def far_hull(b, nx, nt, tuned=False):
    """coarse.far_body with stations and angles where the hull bends most (the shoulder of the wing fairing, the nose), nx stations and nt points round it.  tuned: the stations are shifted by settle().  -> Bag"""
    x, t = np.linspace(b.x0, b.x1, 361), np.linspace(0, 1, 181)
    P = b.surf.P(np.stack([np.repeat(x, len(t)), np.tile(t, len(x))], 1)).reshape(len(x), len(t), 3)
    i = spread(P[:, :91:6], [0, len(x) - 1], nx)
    i = settle(P[:, :91:6], i) if tuned else i
    wide = int(np.argmax(P[i[1:-1], :91, 1].mean(0) if P[180, 45, 1] > 0 else -P[i[1:-1], :91, 1].mean(0)))      # crown, side, keel and what lies farthest off between them
    j = spread(np.swapaxes(P[i[1:-1], :91], 0, 1), [0, wide // 3, 2 * wide // 3, wide, 90], nt // 2 + 1)
    j = np.unique(np.r_[j, 180 - A(j)])
    out = coarse.far_surf(b.surf, x[i], t[j])
    for k, sg in ((0, -1.0), (-1, 1.0)):
        if np.ptp(P[k], axis=0).max() > 0.004:
            out.add(planar_cap(P[k, j[:-1]], (sg, 0, 0)), "livery_side")
    return out


def flight_deck(panes):
    """The openings of the flight deck, without the cabin's windows."""
    return [o for o in panes if not o.name.startswith(("cabin", "galley"))]


def far_windows(b, rows, lift=0.035):
    """Cabin windows as one dark plate each, as large as the window, `lift` outside the skin: rows = [((middle x, z, half width, half height, corner radius), side)].  -> Bag"""
    out = Bag()
    for (x, z, hx, hz, r), s in rows:
        x, z, hx, hz, r = (float(v) for v in (x, z, hx, hz, r))
        k = np.sqrt(1 - (4 - np.pi) * r * r / (4 * hx * hz))
        p, nn = b.on_side(x + k * hx * A([-1, 1, 1, -1]), z + k * hz * A([-1, -1, 1, 1]), s)
        out.add(planar_cap(p + lift * nn, nn.mean(0)), "glass_far")
    return out


def far_shield(b, g, hull_, lift=0.04):
    """The two windshield panes as one dark plate each, laid on the coarse hull `hull_`: it runs straight over the hollow at the windshield's base and would hide panes that lie on the true skin.  -> Bag"""
    zl, zh = float(np.min(A(g.shield, float)[:, 1])), float(np.max(A(g.shield, float)[:, 1]))
    x = np.linspace(b.x0 + 0.5, 0.5 * (b.x0 + b.x1), 600)
    crown = np.maximum.accumulate(b.section(x, np.zeros(len(x)))[:, 2])
    o, w = shape(g.shield, g.shield_r), 0.5 * float(g.post) + 0.02
    side = [b.on_side(*(A([v]) for v in (o.pts[np.abs(o.pts[:, 1] - z) < 0.03, 0].max(), z)), 1)[0][0] for z in (zl + 0.02, zh - 0.02)]
    T = np.concatenate([m.V[m.F] for m, _ in hull_.meshes])
    a, e1, e2 = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    det = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0] + 1e-15

    def on(q):                                                                                          # the highest point of the coarse hull at (x, y)
        d = q[:2] - a[:, :2]
        u, v = (d[:, 0] * e2[:, 1] - d[:, 1] * e2[:, 0]) / det, (e1[:, 0] * d[:, 1] - e1[:, 1] * d[:, 0]) / det
        k = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6)
        return A([q[0], q[1], (a[k, 2] + u[k] * e1[k, 2] + v[k] * e2[k, 2]).max()])

    rows = []
    for z, q in ((zl, side[0]), (zh, side[1])):                                                         # base and top edge: from the post to the side, over the ridge of the hull between them
        p0, p1 = on(A([np.interp(z, crown, x), w, 0])), on(q)
        mid = [on(p0 + t * (p1 - p0)) for t in np.linspace(0.1, 0.9, 33)]
        rows.append([p0, max(mid, key=lambda m: m[2] - np.interp(m[1], [p0[1], p1[1]], [p0[2], p1[2]])), p1])
    (p0, p1, p2), (q0, q1, q2) = rows
    out = Bag()
    for c in (A([p0, p1, q1, q0]), A([p1, p2, q2, q1])):
        n = np.cross(c[2] - c[0], c[3] - c[1])
        n *= np.sign(n[2]) / np.linalg.norm(n)
        out.add(planar_cap(c + [-0.4 * lift, 0, lift], n), "glass_far")
    return out.take(out.mirrored())


def far_wheel(p, width, n):
    """coarse.far_wheel on the ground under the axle p, its polygon widened to the round tyre.  -> Bag"""
    k = np.sqrt(2 * np.pi / n / np.sin(2 * np.pi / n))
    return coarse.far_wheel(A(p, float) * [1, 1, k], k * p[2], float(width), n=n)


def fuller(bag, d=0.006):
    """A far wing or tailplane whose skins stand d metres farther out: seen from ahead its few flat faces lie inside the round section.  Trailing edges stay.  -> Bag"""
    up = {}
    key = lambda v: tuple(np.round(v, 5))
    for m, _ in bag.meshes:
        for v, n in zip(m.V, m.N):
            if abs(n[2]) > 0.6:
                up.setdefault(key(v), set()).add(float(np.sign(n[2])))
    move = lambda v: d * sum(up.get(key(v), ())) * A([0, 0, 1.0])                        # (upper and lower side at one place: both signs, no move)
    return Bag([(Mesh(m.V + A([move(v) for v in m.V]), m.F, m.N), mt) for m, mt in bag.meshes])


def far_engines(P, n, ns, nt):
    """coarse.far_nacelle, its polygon widened to the area of the round cowl.  -> Bag"""
    k, c0, out = np.sqrt(2 * np.pi / nt / np.sin(2 * np.pi / nt)), 0.5 * (A(P.nacelle.lip_p, float) + A(P.nacelle.exit_p, float)), Bag()
    for m, mt in coarse.far_nacelle(n, ns, nt).meshes:
        c = c0 * [0.0, 1.0 if m.V[:, 1].mean() > 0 else -1.0, 1.0]
        out.add(Mesh(c + (m.V - c) * [1.0, k, k], m.F, m.N), mt)
    e, (rp, lp) = (A(P.nacelle.exit_p, float) - A(P.nacelle.lip_p, float)), (float(v) for v in P.nacelle.nozzle[4:6])
    e /= np.linalg.norm(e)
    tip = A(P.nacelle.exit_p, float) + (float(P.nacelle.nozzle[0]) - float(P.nacelle.nozzle[1]) + 0.9 * lp) * e                  # the plug behind the nozzle
    for sg in (1.0, -1.0):
        t = 2 * np.pi * np.arange(4) / 4
        ring = A(P.nacelle.exit_p, float) + 0.75 * rp * (np.cos(t)[:, None] * A([0, 1.0, 0]) + np.sin(t)[:, None] * A([0, 0, 1.0]))
        V = np.vstack([ring, tip[None]]) * [1.0, sg, 1.0]
        F_ = A([[i, (i + 1) % 4, 4] for i in range(4)])
        n_ = np.cross(V[F_[:, 1]] - V[F_[:, 0]], V[F_[:, 2]] - V[F_[:, 0]])
        F_ = np.where((np.sum(n_ * (V[F_].mean(1) - ring.mean(0) * [1, sg, 1]), 1) > 0)[:, None], F_, F_[:, ::-1])
        out.add(Mesh(V, F_, (V - (ring.mean(0) * [1, sg, 1] - 0.05 * e)) / np.linalg.norm(V - (ring.mean(0) * [1, sg, 1] - 0.05 * e), axis=1, keepdims=True)), "exhaust")
    return out


def far_cowl(P, n, stations, nt):
    """Both engines for level L3: the cowl through the given stations (metres behind the lip, the first one 0 = the lip itself), nt points round, its polygon widened to the area of the round cowl; dark ends, the plug
    behind the nozzle.  far_engines() begins where the cowl's own surface does, behind the lip.  -> Bag"""
    q, s0 = P.nacelle, float(n.s0)
    p, e = A(q.lip_p, float), unit(A(q.exit_p, float) - A(q.lip_p, float))
    k, th = np.sqrt(2 * np.pi / nt / np.sin(2 * np.pi / nt)), 360.0 * (np.arange(nt) + 0.5) / nt
    rows = []
    for s in (float(v) for v in stations):
        c, R = p + s * e, n.on_skin(max(s, s0), th)[0]
        f = 1.0 if s >= s0 else float(q.lip[0]) / float(n.radius(s0))
        rows.append(c + k * f * (R - (p + max(s, s0) * e)))
    m = grid_surface(A(rows), close_v=True)
    if np.sum((A(rows) - A(rows).mean(1)[:, None]).reshape(-1, 3) * m.N) < 0:
        m = m.flipped()
    rp, lp = (float(v) for v in q.nozzle[4:6])
    base, tip = p + float(stations[-1]) * e, p + (float(q.nozzle[0]) + 0.9 * lp) * e
    t = 2 * np.pi * np.arange(3) / 3
    ring = base + 0.85 * rp * (np.cos(t)[:, None] * A([0, 1.0, 0]) + np.sin(t)[:, None] * A([0, 0, 1.0]))
    V = np.vstack([ring, tip[None]])
    F = A([[i, (i + 1) % 3, 3] for i in range(3)])
    F = F if np.cross(V[F[0, 1]] - V[F[0, 0]], V[F[0, 2]] - V[F[0, 0]]) @ (V[F[0]].mean(0) - base) > 0 else F[:, ::-1]
    out = Bag([(m, "livery_side"), (planar_cap(rows[0], -e), "inlet_dark"), (planar_cap(rows[-1], e), "exhaust"), (Mesh(V, F, unit(V - (base - 0.05 * e))), "exhaust")])
    return Bag().take(out, out.mirrored())


def far_fowler(W, f, nose):
    """coarse.far_flap with the flap's nose in front of it, which lies inside the wing's far shape until the flap runs out: chord share `nose` (a number, or a pair at its two ends).  -> Bag"""
    m = W._record(f)
    y0, y1 = float(m["y0"]), float(m["y1"])
    at = wing.law(nose, y0, y1)
    s = [y0, y1]                                                                                    # straight from end to end: the wing's upward curve is 5 mm over the longer flap
    w = coarse._w_samples(5)
    V, P = coarse._rows(W, A(s), w).V.reshape(len(s), len(w), 3), []
    for i, y in enumerate(s):
        x = coarse._slot_share(m, y)
        up, lo = coarse._at_share(V[i], w, x)
        n0 = coarse._at_share(V[i], w, float(at(y)))
        P.append([0.35 * n0[0] + 0.65 * n0[1], up, V[i][-1], V[i][0], lo])
    R, out = A(P), Bag()
    cen = R.mean(1)[:, None]
    for i, j in ((0, 1), (1, 2), (3, 4), (4, 0)):
        g = grid_surface(R[:, [i, j]])
        out.add(g if np.sum((R[:, [i, j]] - cen).reshape(-1, 3) * g.N) > 0 else g.flipped(), W.material)
    for k, sg in ((0, -1.0), (-1, 1.0)):
        out.add(planar_cap(R[k][[0, 1, 2, 4]], sg * W.e_span), W.material)
    return out


def far_pylons(P, b):
    """Both pylons as four-sided bars.  -> [Bag]"""
    x, cb, cn, t, zb, zn, sweep = (float(v) for v in P.nacelle.pylon[:7])
    p, q = A(P.nacelle.lip_p, float), A(P.nacelle.exit_p, float)
    yb, axis = float(b.side_y(x + 0.5 * cb, zb)), float(np.interp(x + 0.5 * cb, [p[0], q[0]], [p[1], q[1]]))          # nacelle.pylon() counts from the hull's side to the engine's axis
    ends = [(y, (y - yb) / (axis - yb)) for y in (yb - 0.06, p[1] - 0.75 * float(P.nacelle.stations[3][1]))]
    V = A([[x + np.tan(np.radians(sweep)) * (y - yb) + dx * (cb + (cn - cb) * v), y, zb + (zn - zb) * v + dz * t] for y, v in ends for dx, dz in ((0.0, 0.0), (0.4, 0.5), (1.0, 0.0), (0.4, -0.5))])
    out = Bag()
    for i in range(4):
        c = V[[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i]]
        n = np.cross(c[2] - c[0], c[3] - c[1])
        n = n / np.linalg.norm(n) * (1.0 if n @ (c.mean(0) - V.mean(0)) > 0 else -1.0)
        out.add(planar_cap(c, n), "livery_side")
    return [out, out.mirrored()]


def far_door(door, bend=False):
    """A door as built (shut) as one plate through its four corners; bend: as two plates that meet where its skin leaves the straight line between its long edges most.  -> Bag"""
    V = door.meshes[0][0].V
    x, y = (V[:, 0].min(), V[:, 0].max()), (V[:, 1].min(), V[:, 1].max())
    near = lambda *c: V[int(np.argmin(np.sum((V[:, :2] - c) ** 2, 1)))]
    c = A([near(x[0], y[0]), near(x[1], y[0]), near(x[1], y[1]), near(x[0], y[1])])
    if not bend:
        return quad(c, 0.012)
    n = unit(np.cross(c[2] - c[0], c[3] - c[1])[None])[0]
    y_ = float(V[int(np.argmax(np.abs((V - c.mean(0)) @ n))), 1])
    m = A([near(x[0], y_), near(x[1], y_)])
    d = c[1, :2] - c[0, :2]
    e = V[int(np.argmax(((V[:, :2] - c[0, :2]) @ A([d[1], -d[0]]))))]                             # the corner that a straight edge would cut off (one end of the free edge follows the wheel in an arc)
    return Bag().take(quad(A([c[0], e, c[1], m[1], m[0]]), 0.012), quad(A([m[0], m[1], c[2], c[3]]), 0.012))


def far_plate(bag):
    """A door that hangs on a leg as one plate through its corners in the side view.  -> Bag"""
    V = np.vstack([m.V for m, _ in bag.meshes])
    x, z = (V[:, 0].min(), V[:, 0].max()), (V[:, 2].min(), V[:, 2].max())
    k = [int(np.argmin(np.sum((V[:, [0, 2]] - c) ** 2, 1))) for c in ((x[0], z[1]), (x[1], z[1]), (x[1], z[0]), (x[0], z[0]))]
    return quad(V[k], 0.02)


def quad(c, t, material="livery_side"):
    """A flat plate through four corners, t thick, both faces.  -> Bag"""
    c = A(c, float)
    n = np.cross(c[2] - c[0], c[3] - c[1])
    n = n / np.linalg.norm(n)
    up, lo = planar_cap(c + 0.5 * t * n, n), planar_cap(c - 0.5 * t * n, -n)
    return Bag([(up, material), (lo, material)])


def build(P, ctx):
    b, panes, parts = make_body(P, ctx)
    W, wings = make_wing(P, ctx, b)
    tails, F, H, B = make_tail(P, ctx, b)
    engines, n = make_engines(P, ctx, b)
    parts += wings + tails + engines + make_interior(P, ctx, b, panes)
    legs, doors, info = make_gear(P, ctx, b, W)
    parts += make_details(P, ctx, b, W, F, H, B, n, parts)
    parts += make_far(P, ctx, b, W, F, H, B, n, panes, next(p for p in tails if p.id == "dorsal"), info)
    out = unpinched(ctx.att.pose(parts) + legs + doors)
    main = main_bay(P)[2]
    nose = Outline.rrect(0.5 * (float(P.gear.nose_bay[0]) + float(P.gear.nose_bay[1])), 0.0, 0.5 * (float(P.gear.nose_bay[1]) - float(P.gear.nose_bay[0])), float(P.gear.nose_bay[2]), 0.02)
    if not ctx.fast or "check" in ctx.options:
        ctx.checks += verify.movers_clear(out, P) + verify.surface_travel(out, P, b, ctx.att) + verify.interior_inside(out, b, ctx.att)
        ctx.checks += verify.gear_sweep(out, P, b, W, ctx.att, wells=[(b, nose), (b, main), (W, main)])
        ctx.checks += verify.lining_closed(out, ctx.att) + stowed_inside(out, W, P, ctx.att, (main.lo[0] - 0.1, main.hi[0] + 0.1, 0.05, main.hi[1] + 0.1))
    return out
