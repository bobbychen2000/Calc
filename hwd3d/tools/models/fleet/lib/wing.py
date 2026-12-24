"""
Lifting surfaces (package A1; seed: sf50_wing.py:41-176, :392-442, :561): the wing and, with another span axis, stabiliser and fin (lib/tail.py uses this file).
LEVEL axes.  Everything is built for the RIGHT side; assemble.both() makes the left.

Surface parameters (s, w): s = metres along the span axis (y of a wing, z of a fin), w in [-1, 1]: chord share x = w^2, upper (or starboard) side for w > 0; so the
leading edge is round and evenly sampled.

    pf   = Planform([(y, x_le, chord, z, twist), ...], [(0, naca4c(.02, .4, .12))])
    W    = Wing(pf, body=B)
    flap = W.slotted_flap(y0, y1, x_lo=.70, x_lip=.77, max=30, settings=(0, 10, 20, 30), hinge=(.80, -.06))        # each call registers its cut-out
    W.plain(y0, y1, xh=.77, kind='aileron', range=(-20, 15), corrugated=dict(pitch=.076, depth=.004))              # and returns its Part
    W.tip('drooped', length=.18)
    parts += both(att.pose(W.build()))                      # [wing_R, flap_R, aileron_R, ...]

The Parts come back empty and get their geometry in build(): call build() (once) before using them.  A chord share (x_lo, x_lip, xh, xt) is a number, a pair (at y0, at y1) or a function
of the span: a hinge line at a fixed distance from the trailing edge of a tapered wing is a pair.
"""
from __future__ import annotations

import builtins

import numpy as np

from .kernel import Airfoil, Bag, Mesh, Opening, Section, bezier, cos_pts, cylinder, disk, fast, grid_count, grid_step, grid_surface, naca00, planar_cap, rotation_about, soap_film
from .body import cut, pin, refine, wall
from .surf import BIG, Fillet, Surf, rounded_and, unit

A = np.array
SPOILER_PAN = 0.009             # depth of the recess under a spoiler panel (m)
LIP = 0.001                     # thickness of the skin's lip over the nose of a plain surface (m)
LAMP_COLOUR = {"red": "light_red", "green": "light_green", "white": "light_white"}


def law(v, a=0.0, b=1.0):
    """number | (at a, at b) | [(s, value), ...] | function -> vectorised function of s."""
    if callable(v):
        return v
    v = np.asarray(v, float)
    if v.ndim == 0:
        return lambda s: np.full(np.shape(s), float(v)) if np.ndim(s) else float(v)
    if v.shape == (2,):
        v = A([[a, v[0]], [b, v[1]]])
    return lambda s: np.interp(s, v[:, 0], v[:, 1])


def faired(t, te=0.16):
    """Symmetric section of a strut or leg fairing, thickness t (share of the chord): elliptic to 34 % chord, tapering to a round trailing edge te times as thick as the section.  A thick NACA section
    ends in a knife edge of 50 degrees, round which no fillet can be laid.  -> Airfoil"""
    h, m = 0.5 * t, 0.34
    r = te * h                                                                   # radius of the trailing edge, chord units

    def th(x):
        x = np.clip(np.asarray(x, float), 0, 1)
        fore = np.sqrt(np.clip(1 - ((m - x) / m) ** 2, 0, 1))
        u = np.clip((x - m) / (1 - m), 0, 1)
        aft = 1 - (1 - te) * u ** 1.7 * (1 + 0.15 * (1 - u))
        return h * np.where(x < m, fore, aft) * np.sqrt(np.clip(1 - np.clip((x - (1 - r)) / r, 0, 1) ** 2, 0, 1))
    return Airfoil(f"faired {t:.2f}", th, lambda x: 0.0 * np.asarray(x, float))


def round_w(n):
    """Section samples w for a surface with a round trailing edge: dense at both edges."""
    return np.sin(0.5 * np.pi * np.linspace(-1, 1, n))


# ------------------------------------------------------------------------------------------------ planform
class Planform:
    """Planform(stations, airfoils, axis='y', ref=0.25, smooth=0.0)
      stations   [(s, x_le, chord, h, twist)], s rising, straight between rows (breaks allowed; two rows closer than 5 mm = a step):
                   axis 'y'  wing, stabiliser: s = butt line >= 0,   h = height z of the chord line at `ref`,  twist (deg) + = leading edge up
                   axis 'z'  fin:              s = height,           h = butt line y of the chord plane,       twist (deg) + = leading edge to starboard
                 x_le = station of the leading edge before the twist
      airfoils   [(s, Airfoil)], blended linearly between rows
      ref        chord share the twist turns about and the height is given at
      smooth     half length (m) over which breaks are rounded off (0 = sharp)
    Attributes .s0 .s1.  Vectorised in s: .x_le(s) .chord(s) .h(s) .twist(s); beyond the first and last row the end panels go on straight."""

    def __init__(self, stations, airfoils, axis="y", ref=0.25, smooth=0.0):
        S = np.asarray(stations, float)
        if S.ndim != 2 or S.shape[1] != 5 or len(S) < 2 or (np.diff(S[:, 0]) <= 0).any() or (S[:, 2] <= 0).any():
            raise ValueError("Planform: stations = [(s, x_le, chord > 0, h, twist)], at least two, s rising")
        if axis not in ("y", "z"):
            raise ValueError("Planform: axis 'y' or 'z'")
        self.rows, self.axis, self.ref, self.smooth = S, axis, float(ref), float(smooth)
        self.s0, self.s1 = float(S[0, 0]), float(S[-1, 0])
        self.airfoils = sorted(((float(s), a) for s, a in airfoils), key=lambda q: q[0])
        self._as = A([s for s, _ in self.airfoils])
        self.x_le, self.chord, self.h, self.twist = (self._line(k) for k in (1, 2, 3, 4))

    def _line(self, k):
        s, v = self.rows[:, 0], self.rows[:, k]
        m = np.diff(v) / np.diff(s)
        if k == 4:
            m = np.r_[0.0, m, 0.0]                                     # the twist stays as at the end rows
            knots, jumps, first = s, np.diff(m), 0.0
        else:
            knots, jumps, first = s[1:-1], np.diff(m), m[0]
        L = self.smooth

        def f(q):
            q = np.asarray(q, float)
            out = v[0] + first * (q - s[0])
            for a, j in zip(knots, jumps):
                u = q - a
                out = out + j * (np.maximum(u, 0.0) if L <= 0 else np.where(np.abs(u) < L, (u + L) ** 2 / (4 * L), np.maximum(u, 0.0)))
            return out if out.ndim else float(out)
        return f

    def _weights(self, s):
        s = np.asarray(s, float)
        if len(self._as) == 1:
            return [np.ones(s.shape)]
        return [np.interp(s, self._as, np.eye(len(self._as))[i]) for i in range(len(self._as))]

    def camber_thickness(self, s, x):
        """(camber, half thickness) in chord units at spans s, chord shares x (same shape)."""
        s, x = np.broadcast_arrays(np.asarray(s, float), np.clip(np.asarray(x, float), 0.0, 1.0))
        c, t = np.zeros(x.shape), np.zeros(x.shape)
        for w, (_, a) in zip(self._weights(s), self.airfoils):
            if (w > 0).any():
                c, t = c + w * a._c(x), t + w * a._t(x)
        return c, t

    def airfoil(self, s):
        """Airfoil at span s."""
        s = float(s)
        w = [float(q) for q in self._weights(s)]
        on = [(q, a) for q, (_, a) in zip(w, self.airfoils) if q > 0]
        return on[0][1] if len(on) == 1 else on[0][1].blend(on[1][1], on[1][0])

    def section(self, s):
        """kernel.Section at span s (.point(x, z) in chord units, .upper(x), .lower(x), .camber_pt(x)) for loops, ribs and hinge points."""
        s = float(s)
        x, h = float(self.x_le(s)), float(self.h(s))
        y = self.axis == "y"
        return Section(le=A([x, s, h] if y else [x, h, s]), chord=float(self.chord(s)), e_c=A([1.0, 0, 0]), e_t=A([0, 0, 1.0] if y else [0, 1.0, 0]),
                       twist=np.radians(float(self.twist(s))), airfoil=self.airfoil(s), pivot_frac=self.ref)

    def point(self, s, xc, zc):
        """Point(s) (..., 3) at span s, chord share xc, ordinate zc (chord units)."""
        s, xc, zc = np.broadcast_arrays(*(np.asarray(v, float) for v in (s, xc, zc)))
        c, tw = self.chord(s), np.radians(self.twist(s))
        cs, sn, u = np.cos(tw), np.sin(tw), xc - self.ref
        x = self.x_le(s) + (self.ref + u * cs + zc * sn) * c
        h = self.h(s) + (zc * cs - u * sn) * c
        return np.stack([x, s, h] if self.axis == "y" else [x, h, s], -1)

    def area(self, s0=0.0):
        """Reference area (m2): both sides for axis 'y' from the centre line (the inner row's lines carried to s0), one side for axis 'z'."""
        a = s0 if self.axis == "y" else self.s0
        q = np.unique(np.r_[np.linspace(a, self.s1, 4001), self.rows[:, 0]])
        q = q[q >= a]
        return float(np.trapezoid(self.chord(q), q)) * (2.0 if self.axis == "y" else 1.0)

    def mac(self):
        """(length, x of its leading edge) of the mean aerodynamic chord (m)."""
        q = np.linspace(0.0 if self.axis == "y" else self.s0, self.s1, 8001)
        c = self.chord(q)
        S = np.trapezoid(c, q)
        return float(np.trapezoid(c * c, q) / S), float(np.trapezoid(c * self.x_le(q), q) / S)


# ------------------------------------------------------------------------------------------------ junction of two skins
def gradient(f, P, e=8e-4):
    """Gradient of a field f(P (n, 3)) by central differences -> (n, 3)."""
    return np.stack([(f(P + e * v) - f(P - e * v)) / (2 * e) for v in np.eye(3)], 1)


def pierce(surf, w, implicit, s_out, s_in, n=140):
    """Span parameter at which the surface leaves `implicit` >= 0, coming from s_out, for each w -> (s, hit)."""
    s = np.linspace(s_out, s_in, n)
    F = A([implicit(surf.P(np.stack([np.full(len(w), q), w], 1))) for q in s])
    ins = F < 0
    hit = ins.any(0)
    k = np.clip(np.argmax(ins, 0), 1, n - 1)
    a, b = s[k - 1].copy(), s[k].copy()
    for _ in range(36):
        m = 0.5 * (a + b)
        q = implicit(surf.P(np.stack([m, w], 1))) < 0
        a, b = np.where(q, a, m), np.where(q, m, b)
    return 0.5 * (a + b), hit & ~ins[0]


def _run(hit):
    """Longest run of True -> (first, last)."""
    best, i = (0, -1), 0
    while i < len(hit):
        if hit[i]:
            j = i
            while j + 1 < len(hit) and hit[j + 1]:
                j += 1
            if j - i > best[1] - best[0]:
                best = (i, j)
            i = j + 1
        else:
            i += 1
    return best


def _spread(v, x, upper):
    """number | [(chord share, upper, lower)] -> value at chord shares x on the upper / lower side."""
    if np.ndim(v) == 0:
        return np.full(len(x), float(v))
    T = np.asarray(v, float)
    return np.where(upper, np.interp(x, T[:, 0], T[:, 1]), np.interp(x, T[:, 0], T[:, 2]))


def _smooth(d, n, closed=False):
    for _ in range(n):
        if closed:
            d = (np.roll(d, 1, 0) + 2 * d + np.roll(d, -1, 0)) / 4
        else:
            d = d.copy()
            d[1:-1] = (d[:-2] + 2 * d[1:-1] + d[2:]) / 4
    return d


def _tucked(m, nu, nv, lift, flip):
    """A fairing grid of nu x nv points (Surf.grid; flip: its triangles were turned) raised by `lift`, its two long edges turned down into the skins they lie on: a gentle slope outward, 5 lifts
    wide, that ends 2 lifts under the skin.  The turned-down row keeps the normal of the edge, so it does not show as a line.  (An upright wall does: once the packer has moved its points by a quarter of a
    millimetre it overhangs here and there, is seen from behind and lit from the wrong side: a dotted light hairline on dark paint.)"""
    if not lift:
        return m
    V, N, F, uv, n = [m.V + lift * m.N], [m.N], [m.F], [m.UV], m.nv
    a = np.arange(nu) * nv
    for col in (0, nv - 1):
        e = a + col
        p, q = (e[1:], e[:-1]) if col == 0 else (e[:-1], e[1:])                         # against the direction in which the grid beside it runs along the edge
        k = n + np.arange(nu)
        p_, q_ = (k[1:], k[:-1]) if col == 0 else (k[:-1], k[1:])
        T = np.vstack([np.stack([p, q, q_], 1), np.stack([p, q_, p_], 1)])
        F.append(T[:, ::-1] if flip else T)
        o = m.V[e] - m.V[e + (1 if col == 0 else -1)]
        o = unit(o - np.sum(o * m.N[e], 1)[:, None] * m.N[e])
        V.append(m.V[e] + 5.0 * lift * o - 2.0 * lift * m.N[e])
        N.append(m.N[e])
        uv.append(m.UV[e])
        n += nu
    return Mesh(np.vstack(V), np.vstack(F), np.vstack(N), np.vstack(uv))


def _walk(implicit, S, d, hg, m=7):
    """From the points S along the skin of a body (field `implicit`) in the directions d, hg metres far -> (points, directions there)."""
    Q = S.copy()
    for _ in range(m):
        n_ = unit(gradient(implicit, Q))
        d = unit(d - np.sum(d * n_, 1)[:, None] * n_)
        Q = Q + d * (hg / m)[:, None]
        for _ in range(2):
            g = gradient(implicit, Q)
            Q = Q - (implicit(Q) / np.maximum(np.sum(g * g, 1), 1e-9))[:, None] * g
    return Q, d


def _handles(F, Q, S, k):
    """Lengths of the two Bezier handles, k of the distance between the edges as in surf.Fillet, but none reaches past the corner S of the two skins.  -> (n, 1), (n, 1)"""
    L = np.linalg.norm(Q - F, axis=1)
    return (np.minimum(k[0] * L, np.linalg.norm(S - F, axis=1))[:, None], np.minimum(k[1] * L, np.linalg.norm(S - Q, axis=1))[:, None])


def _above(surf, w, ss, fs, F, tf, Q, tq, h1, h2, n=33):
    """How far the fairing's section at every w stays above the skin of the surface between the corner (span ss) and the foot (span fs): the smallest distance (m, < 0 = it runs under the skin)."""
    t = np.linspace(0, 1, n)
    uv = np.stack([(ss[:, None] + (fs - ss)[:, None] * t).ravel(), np.repeat(w, n)], 1)
    K, N = surf.P(uv).reshape(-1, n, 3), surf.N(uv).reshape(-1, n, 3)
    v = np.linspace(0, 1, 15)[1:-1]
    a, b, c, d = ((1 - v) ** 3, 3 * (1 - v) ** 2 * v, 3 * (1 - v) * v * v, v ** 3)
    B = sum(p[:, None, :] * q[None, :, None] for p, q in ((F, a), (F + tf * h1, b), (Q + tq * h2, c), (Q, d)))
    best, out, i = np.full(B.shape[:2], np.inf), np.zeros(B.shape[:2]), np.arange(len(w))
    for o in (0, -1, 1, -2, 2, -4, 4, -6, 6):                                                 # the nearest point of the skin may lie at a neighbouring w (round the leading edge)
        r = np.clip(i + o, 0, len(w) - 1)
        D = np.linalg.norm(B[:, :, None] - K[r][:, None], axis=3)
        q = np.argmin(D, 2)
        e = np.take_along_axis(D, q[:, :, None], 2)[:, :, 0]
        out = np.where(e < best, np.sum((B - K[r[:, None], q]) * N[r[:, None], q], 2), out)
        best = np.minimum(best, e)
    return out.min(1)


def _shorter(surf, w, ss, fs, F, tf, Q, tq, S, k):
    """Where the two skins meet at a flat angle, or the surface's own skin is hollow between corner and foot (a planform that dives into the body at the root), a fairing with handles as long as
    surf.Fillet makes them runs under that skin, and the facets of the skin make its edge: a wavy line.  Shorter handles lift it out; both edges stay where they are and tangent to the skins.
    -> (share of _handles(), weight 0..1 of that cure) for every w, both even lines, or None when nothing lies more than 0.5 mm under the skin (the fairing then stays as it is, to the last bit)"""
    near = lambda f, v: f(np.stack([v[np.clip(np.arange(len(v)) + i, 0, len(v) - 1)] for i in range(-4, 5)]), 0)
    L = np.linalg.norm(Q - F, axis=1)[:, None]
    deep = _above(surf, w, ss, fs, F, tf, Q, tq, k[0] * L, k[1] * L)
    if not (deep[w * w < 0.97] < -5e-4).any():                                                # (at the trailing edge the fan takes over)
        return None
    h1, h2 = _handles(F, Q, S, k)
    q, ok = np.zeros(len(w)), np.ones(len(w), bool)
    for v in np.linspace(0.4, 1.0, 25):
        ok &= _above(surf, w, ss, fs, F, tf, Q, tq, v * h1, v * h2) > -1e-4
        q[ok] = v
    by = np.zeros(len(w))
    for run in np.split(np.arange(len(w)), np.nonzero(np.diff((deep < -3e-4).astype(int)))[0] + 1):
        if deep[run[0]] < -3e-4 and (q[run] > 0)[w[run] ** 2 < 0.95].all():                   # what handles of 0.4 do not lift out (the edge of a sharp nose) stays as it is
            by[run] = 1.0
    if not by.any():
        return None
    return np.maximum(1 - 1.15 * (1 - _smooth(near(np.min, np.maximum(q, 0.4)), 10)), 0.4), _smooth(near(np.max, by), 10)


def junction(surf, implicit, s_out, s_in, foot, height, tail=0.0, w=None, fan=34, k=(0.60, 0.50), steps=12, rows=None, cut_off=False, lift=0.0005, clear=False, fade=0.0):
    """Concave fairing where a surface P(s, w) (wing, fin, strut, pylon; w = -1..1 lower / upper with x = w^2) runs into a body given by its field `implicit` (< 0 inside).
      s_out, s_in   a span outside the body and one inside it: where the intersection is looked for
      foot, height  width (m) on the surface and on the body: a number or [(chord share, upper, lower)];   tail = extra length behind the trailing edge (m)
    The foot is a line of constant distance on the surface, the top one on the body (walked along its skin), between them a Bezier surface tangent to both.  Where only a part of the contour meets the
    body (a wing whose upper skin is the cabin roof) the fairing covers that part and runs out at its ends.
      cut_off       w stops short of the trailing edge, at the lips of a cove: there the fairing keeps its size and ends in a flat wall
      lift          (m) both edges stand this much over the skins and are turned down into them (_tucked): between two points of the edge a rounder skin bulges past the straight line and would show as nicks
      clear         a flatter fairing where it would run under the skin of the surface (_shorter); nothing changes where it does not
      fade          (m) with cut_off: over so many metres ahead of the cut the fairing runs out to a tenth of its size, so that no wall stands there
    -> (Mesh, dict(w=, s=, foot_s=, closed=, surf=, flat= where `clear` changed something, or None)) or (None, ...)"""
    w = np.linspace(-1, 1, grid_count(177, 81)) if w is None else np.asarray(w, float)
    ss, hit = pierce(surf, w, implicit, s_out, s_in)
    i0, i1 = _run(hit)
    if i1 - i0 < 8:
        return None, {"w": w, "s": ss, "foot_s": ss, "closed": False, "hit": hit, "surf": None}
    closed = i0 == 0 and i1 == len(w) - 1 and not cut_off
    w_, ss = w[i0:i1 + 1], ss[i0:i1 + 1]
    x, up = w_ * w_, w_ >= 0
    ft, hg = _spread(foot, x, up), _spread(height, x, up)
    if not closed:                                                        # run out where the contour leaves the body
        L = np.linspace(0, 1, len(w_))
        lim = lambda at_end: np.sqrt(np.clip(at_end / 0.16, 0, 1))
        r = np.ones(len(w_))
        if i0 > 0 and not cut_off:
            r = np.minimum(r, lim(L))
        if i1 < len(w) - 1 and not cut_off:
            r = np.minimum(r, lim(1 - L))
        ft, hg = ft * (0.10 + 0.90 * r), hg * (0.10 + 0.90 * r)
    if cut_off and fade > 0:
        c_ = np.linalg.norm(surf.P(np.stack([ss, np.ones(len(ss))], 1)) - surf.P(np.stack([ss, np.zeros(len(ss))], 1)), axis=1)                    # chord
        far = np.clip(np.where(up, x[-1] - x, x[0] - x) * c_ / fade, 0, 1)
        far = far * far * (3 - 2 * far)
        ft, hg = ft * (0.10 + 0.90 * far), hg * (0.10 + 0.90 * far)
    if closed:                                                            # upper and lower side blend round the leading edge
        ft, hg = _smooth(ft, 6), _smooth(hg, 6)
    sg = np.sign(s_out - s_in)
    P = lambda s, q: surf.P(np.stack([s, q], 1))
    S = P(ss, w_)
    nb = unit(gradient(implicit, S))
    T = unit(np.gradient(S, axis=0))
    d = unit(np.cross(nb, T))
    nw = surf.N(np.stack([ss, w_], 1))
    d *= np.where(np.sum(d * nw, 1) < 0, -1.0, 1.0)[:, None]
    fs = ss + sg * ft
    F = P(fs, w_)
    tf = -sg * unit(P(fs + 1e-3, w_) - P(fs - 1e-3, w_))
    n0 = unit((nb[0] + nb[-1])[None])[0]
    e1 = unit((A([1.0, 0, 0]) - n0[0] * n0)[None])[0]
    blunt = closed and np.linalg.norm(S[0] - S[-1]) < 1e-6 and min(d[0] @ e1, d[-1] @ e1) > 0.8       # a round trailing edge: the contour is smooth all the way round and needs no fan
    if blunt:
        hg = hg + tail * np.clip(np.sum(d * e1, 1), 0, 1) ** 2 * np.clip((x - 0.5) / 0.4, 0, 1)
        S, F, tf, d, hg = S[:-1], F[:-1], tf[:-1], d[:-1], _smooth(hg[:-1], 4, True)
        S, F, tf, d, hg = (np.concatenate([v, v[:1]]) for v in (S, F, tf, d, hg))
    elif closed:
        # toward the trailing edge the directions turn aft, over the last quarter of the chord already, and go on through a fan behind it: the fairing ends in one smooth tail
        turn = np.radians(38.0) * np.clip((x - 0.72) / 0.28, 0, 1) ** 2 * (3 - 2 * np.clip((x - 0.72) / 0.28, 0, 1))
        aft = e1 - np.sum(e1 * nb, 1)[:, None] * nb
        across = unit(d - np.sum(d * unit(aft), 1)[:, None] * unit(aft))
        th0 = np.arctan2(np.sum(d * across, 1), np.sum(d * unit(aft), 1))                 # angle from aft
        th1 = np.maximum(th0 - turn, np.minimum(th0, 0.35))
        d = np.cos(th1)[:, None] * unit(aft) + np.sin(th1)[:, None] * across
        oval = lambda base, t: 1.0 / np.sqrt((np.cos(t) / (base + tail)) ** 2 + (np.sin(t) / base) ** 2)        # the tail's outline: half an ellipse, `base` wide and base + tail long
        base = hg.clip(1e-3)
        hg = np.where(x > 0.72, base * oval(base, th1) / oval(base, th0), base)
        lean = np.radians(76.0) * np.clip((x - 0.86) / 0.14, 0, 1) ** 2 * 0.35
        tf = unit(np.cos(lean)[:, None] * tf + np.sin(lean)[:, None] * e1)
        q = np.linspace(0, 1, fan + 2)[1:-1]
        a, b = th1[-1], th1[0]
        s_ = 1 - 2 * q                                                          # +1 upper side .. -1 lower side
        th = np.where(s_ >= 0, a * s_, b * -s_)
        side = (1 - q)[:, None] * across[-1] - q[:, None] * across[0]
        side = np.where(np.linalg.norm(side, axis=1)[:, None] < 1e-6, across[-1], side)
        side = unit(side - (side @ e1)[:, None] * e1)
        dd = np.cos(th)[:, None] * e1 + np.sin(np.where(s_ >= 0, th, -th))[:, None] * side
        Se = (1 - q)[:, None] * S[-1] + q[:, None] * S[0]
        fse = (1 - q) * fs[-1] + q * fs[0]
        Fe = (1 - q)[:, None] * P(fse, np.ones(fan)) + q[:, None] * P(fse, -np.ones(fan))
        te = (1 - q)[:, None] * tf[-1] + q[:, None] * tf[0]
        c = np.radians(76.0) * (0.35 + 0.65 * np.sin(np.pi * q) ** 1.2)            # behind the trailing edge the fairing leaves the surface aft: a tail cone, not a pinched fan
        te = unit(te - (te @ e1)[:, None] * e1)
        te = np.cos(c)[:, None] * te + np.sin(c)[:, None] * e1
        he = oval((1 - q) * base[-1] * base[-1] / oval(base[-1], th0[-1]) + q * base[0] * base[0] / oval(base[0], th0[0]), th)
        S, F, tf, d = np.vstack([S, Se]), np.vstack([F, Fe]), np.vstack([tf, te]), np.vstack([d, dd])
        hg = np.r_[hg, he]
        hg, d, tf = _smooth(hg, 8, True), unit(_smooth(d, 8, True)), unit(_smooth(tf, 8, True))
        S, F, tf, d, hg = (np.concatenate([v, v[:1]]) for v in (S, F, tf, d, hg))
    else:
        hg, d = _smooth(hg, 5), unit(_smooth(d, 5))
    Q, d = _walk(implicit, S, d, hg)
    n_ = unit(gradient(implicit, Q))
    d = unit(d - np.sum(d * n_, 1)[:, None] * n_)
    if closed:
        i = np.r_[np.arange(len(Q) - 1)]
        Q[i], d[i] = _smooth(Q[i], 4, True), unit(_smooth(d[i], 4, True))
        for _ in range(2):
            g = gradient(implicit, Q)
            Q = Q - (implicit(Q) / np.maximum(np.sum(g * g, 1), 1e-9))[:, None] * g
        Q[-1], d[-1] = Q[0], d[0]
    n = len(w_)
    flat = _shorter(surf, w_, ss, fs[:n], F[:n], tf[:n], Q[:n], -d[:n], S[:n], k) if clear and not blunt else None
    if flat is not None:                                                  # the handles of the contour in shares of the distance between the edges; behind the trailing edge as ever
        L, own, (q, by) = np.linalg.norm(Q - F, axis=1)[:, None], np.zeros((len(F), 1)), flat
        own[:n, 0] = by * np.clip((1 - x) / 0.05, 0, 1) if closed else by
        q, flat = np.r_[q, np.ones(len(F) - n)][:, None], by > 0.02
        k = [v + own * (q * h / np.maximum(L, 1e-9) - v) for h, v in zip(_handles(F, Q, S, k), k)]
    fl = Fillet(F, tf, Q, -d, k[0], k[1])
    j = int(np.argmin(np.abs(w_ - 0.55))) if (w_ > 0.3).any() else len(w_) // 2
    uv = A([[fl.c[j], 0.5]])
    if np.dot(fl.surf.N(uv)[0], nw[j] + nb[j]) < 0:
        fl.surf.sign *= -1
    # rows even along the contour, dense where it turns (nose and tail)
    tt = unit(np.gradient(0.5 * (F + Q), axis=0))
    turn = np.r_[0, np.cumsum(np.arccos(np.clip(np.sum(tt[1:] * tt[:-1], 1), -1, 1)))]
    mes = fl.c * 1.0 + 0.35 * turn / max(turn[-1], 1e-9)
    nr = rows or grid_count(int(np.clip(fl.length / 0.030, 56, 170)), 40)
    u = np.interp(np.linspace(0, mes[-1], nr), mes, fl.c)
    nv = grid_count(steps, 7)
    mesh = _tucked(fl.surf.grid(u, np.linspace(0, 1, nv)), nr, nv, lift, fl.surf.sign < 0)
    if cut_off:                                                            # flat walls where the contour was cut, from the fairing's edge to the corner it fills
        V = mesh.V[:nr * nv].reshape(nr, nv, 3)
        for i, c in ((0, S[0]), (-1, S[-1])):
            ring = np.vstack([V[i], c[None]])
            mesh = Mesh.merge([mesh, planar_cap(ring, (1.0, 0.0, 0.0))])
    return mesh, {"w": w_, "s": ss, "foot_s": fs[:len(w_)], "closed": closed, "hit": hit, "surf": fl.surf, "top": Q, "foot": F, "flat": flat}


# ------------------------------------------------------------------------------------------------ loops in chord units
def _near(fn, xh, zh, a, b):
    """Point of the curve z = fn(x) nearest to (xh, zh) for x in a..b -> (x, distance)."""
    x = np.linspace(a, b, 400)
    d = np.hypot(x - xh, fn(x) - zh)
    k = int(np.argmin(d))
    return float(x[k]), float(d[k])


class _Hinge:
    """Round nose of a plain surface hinged on the camber line at chord share xh: tangent to both skins."""

    def __init__(self, af, xh):
        self.af, self.xh, self.zh = af, xh, float(af.camber(xh))
        b = min(xh + 0.12, 0.999)
        self.xu, self.ru = _near(af.upper, xh, self.zh, xh - 0.06, b)
        self.xl, self.rl = _near(af.lower, xh, self.zh, xh - 0.06, b)
        self.au = np.arctan2(float(af.upper(self.xu)) - self.zh, self.xu - xh)
        self.al = np.arctan2(float(af.lower(self.xl)) - self.zh, self.xl - xh) + 2 * np.pi

    def nose(self, n=17):
        """Arc from the upper tangent point forward round to the lower one -> (n, 2)."""
        q = np.linspace(0, 1, n)
        th = self.au + (self.al - self.au) * q
        r = self.ru + (self.rl - self.ru) * (0.5 - 0.5 * np.cos(np.pi * q))
        return np.stack([self.xh + r * np.cos(th), self.zh + r * np.sin(th)], 1)

    def cove(self, slot, xa, xb, skin=0.001, n=23):
        """Fixed side: from the lip of the upper skin (chord share xa) under it, round the nose at `slot` clearance and back to the lip of the lower skin (xb).  -> (m, 2)"""
        q = np.linspace(0.03, 0.97, n)
        th = self.au + (self.al - self.au) * q
        r = self.ru + (self.rl - self.ru) * q + slot
        arc = np.stack([self.xh + r * np.cos(th), self.zh + r * np.sin(th)], 1)
        arc[:, 0] = np.minimum(arc[:, 0], np.where(arc[:, 1] > self.zh, xa, xb) - 2e-4)                             # it does not reach past the lips
        arc[:, 1] = np.clip(arc[:, 1], self.af.lower(arc[:, 0]) + skin, self.af.upper(arc[:, 0]) - skin)          # and stays inside the skin (asked last: at the station where it ends up)
        up, lo = A([xa, float(self.af.upper(xa))]), A([xb, float(self.af.lower(xb))])
        return np.vstack([up, up - [0, skin], arc, lo + [0, skin], lo])


def _slot_nose(af, x_lo, x_up, dx, n=22):
    """Hidden nose of a slotted flap: from its upper skin edge x_up forward under the shroud, round and back to its lower skin edge x_lo -> (n, 2).  At x_up it leaves the skin at 4 degrees and
    curves away with a radius of 0.45 of the flap's depth there, so that it slides out from under the lip without touching it (as long as the hinge lies ahead of the lip: see slotted_flap)."""
    zu, zl = float(af.upper(x_up)), float(af.lower(x_lo))
    mu, ml = float(af.upper(x_up + 1e-3) - zu) * 1e3, float(af.lower(x_lo + 1e-3) - zl) * 1e3
    H = zu - zl
    xn, zn = x_lo - dx, zl + 0.34 * H
    l1 = min(0.32 * H, 0.45 * (x_up - xn))
    a = bezier([x_up, zu], [x_up - l1, zu - l1 * (mu + 0.07)], [xn, zn + 0.36 * H], [xn, zn], n=int(0.65 * n))
    b = bezier([xn, zn], [xn, zn - 0.22 * H], [x_lo - 0.45 * dx, zl - 0.45 * dx * ml], [x_lo, zl], n=n - int(0.65 * n) + 1)
    return np.vstack([a, b[1:]])


def _slot_cove(af, x_lo, x_lip, nose, gap, sheet, deeper=None, over=None):
    """Fixed side of a flap slot, from the lower skin edge x_lo to the shroud lip x_lip: the flap's own nose curve (_slot_nose) moved out by `gap`, kept `sheet` below the upper skin (deeper(x) more
    where something else lies in the skin); over(x) = height of a vane above the lower skin that the slot runs over.  All in chord units.  -> (n, 2), lower end first"""
    t = np.gradient(nose, axis=0)
    n = np.stack([-t[:, 1], t[:, 0]], 1) / np.linalg.norm(t, axis=1)[:, None]                  # the curve runs from the upper edge forward and down: outward is to its right
    k = int(np.argmin(nose[:, 0]))
    if n[k, 0] > 0:
        n = -n
    c = nose + gap * n
    if over is None:
        c[k:, 0] = c[k, 0]
        c[k:, 1] = np.linspace(c[k, 1], float(af.lower(x_lo)), len(c) - k)
    else:
        q = np.linspace(0, 1, len(c) - k)
        c[k:, 0] = c[k, 0] + (x_lo - c[k, 0]) * q
        c[k:, 1] = np.maximum(c[k, 1] * (1 - q) + (float(af.lower(x_lo)) + gap) * q, af.lower(c[k:, 0]) + over(c[k:, 0]) + gap)
    c[:, 0] = np.clip(c[:, 0], x_lo, x_lip)
    roof = af.upper(c[:, 0]) - sheet - (0.0 if deeper is None else deeper(c[:, 0]))
    c[:, 1] = np.minimum(c[:, 1], roof)
    lip = [[x_lip, float(af.upper(x_lip)) - sheet], [x_lip, float(af.upper(x_lip))]]
    return np.vstack([[[x_lo, float(af.lower(x_lo))]], c[::-1], lip])


def corrugate(surface, pitch, depth, x0, x1, along="s", width=None):
    """The same Surf with beads: V-shaped, rounded ribs running chordwise from chord share x0 to x1 (faded out over 10 % at both ends), `pitch` apart along the span,
    `depth` high (m), on both faces.  along = 'x': beads along the span, `pitch` (m) apart in chord direction.  x0, x1: law() of the span.
    width (m): narrow ridges of this width with flat skin between them (crimped sheet); None: one rounded wave after the other.  -> Surf"""
    fa, fb = law(x0), law(x1)

    def rib(q):
        """Rounded triangle wave 0..1, period 1, crest at q = 1/2."""
        if width is not None:
            d = np.abs(np.mod(q, 1.0) - 0.5) * pitch / (0.5 * width)
            return np.where(d < 1, 0.5 + 0.5 * np.cos(np.pi * np.minimum(d, 1.0)), 0.0)
        a = 2 * np.pi * (q - 0.5)
        v = np.cos(a) + np.cos(3 * a) / 9 + np.cos(5 * a) / 25
        return 0.5 + 0.5 * v / (1 + 1 / 9 + 1 / 25)

    def fn(uv):
        s, w = uv[:, 0], np.clip(uv[:, 1], -1, 1)
        x = w * w
        a, b = fa(s), fb(s)
        q = np.clip((x - a) / (0.10 * (b - a)), 0, 1) * np.clip((b - x) / (0.10 * (b - a)), 0, 1)
        q = q * q * (3 - 2 * q)
        if along == "s":
            phase = s / pitch
        else:
            c = np.linalg.norm(surface.P(np.stack([s, np.ones(len(s))], 1)) - surface.P(np.stack([s, 0 * s], 1)), axis=1)
            phase = x * c / pitch
        o = depth * rib(phase) * q
        P = surface.P(uv)
        k = o > 1e-7
        if k.any():
            P[k] += o[k, None] * surface.N(uv[k])
        return P
    return Surf(fn, sign=surface.sign, du=4e-4, dv=4e-4, ulim=surface.ulim, vlim=surface.vlim)


# ------------------------------------------------------------------------------------------------ the wing
class Wing:
    """Wing(planform, body=None, name='wing', material='livery_plan', group=None)
      body       trims the root (everything inside body.implicit < 0 is dropped) and carries the root fairing
      name       part id stem: 'wing' -> wing_R ...; 'stabilizer', 'fin' (one part, no side): see lib/tail.py
      material   of skins, coves and moving surfaces
    Attributes .pf (Planform), .surf (Surf over (s, w)), .parts (moving parts registered so far)."""

    def __init__(self, planform, body=None, name="wing", material="livery_plan"):
        self.pf, self.body, self.name, self.material = planform, body, name, material
        pf = planform

        def fn(uv):
            s, w = uv[:, 0], np.clip(uv[:, 1], -1, 1)
            x = w * w
            c, t = pf.camber_thickness(s, x)
            return pf.point(s, x, c + np.where(w >= 0, 1.0, -1.0) * t)
        self.surf = Surf(fn, sign=1.0, du=2e-4, dv=2e-4, vlim=(-1, 1))
        n = self.surf.N(A([[0.5 * (pf.s0 + pf.s1), 0.6]]))[0]
        if n[2 if pf.axis == "y" else 1] < 0:
            self.surf.sign = -1.0
        self.parts, self._moving, self._bands, self._holes, self._late = [], [], [], [], []
        self._tip, self._tipsurf, self._extra, self._fair = None, None, Bag(), None
        self._fair_args, self._fair_bag, self._tracks, self._tails = None, Bag(), Bag(), []
        self._whole, self._trim, self._built = False, None, None
        self.info, self._tip_aft = {}, []

    # ---------------------------------------------------------------- names
    def _id(self, stem):
        return stem if self.pf.axis == "z" else f"{stem}_R"

    @property
    def e_up(self):
        """Direction of the upper (starboard) side."""
        return A([0, 0, 1.0]) if self.pf.axis == "y" else A([0, 1.0, 0])

    @property
    def e_span(self):
        return A([0, 1.0, 0]) if self.pf.axis == "y" else A([0, 0, 1.0])

    def _section(self, s):
        return self.pf.section(s)

    # ---------------------------------------------------------------- where things sit
    def _w_at(self, x, s, upper):
        """Surface parameter w of the skin point at station x, span s."""
        x, s = np.broadcast_arrays(np.asarray(x, float), np.asarray(s, float))
        c, le = self.pf.chord(s), self.pf.x_le(s)
        u = np.clip((x - le) / c, 0, 1)
        g = 1.0 if upper else -1.0
        for _ in range(5):
            P = self.surf.P(np.stack([s.ravel(), g * np.sqrt(u).ravel()], 1)).reshape(x.shape + (3,))
            u = np.clip(u + (x - P[..., 0]) / c, 0, 1)
        return g * np.sqrt(u)

    def _pn(self, s, w):
        s, w = np.broadcast_arrays(np.asarray(s, float), np.asarray(w, float))
        uv = np.stack([s.ravel(), w.ravel()], 1)
        return self.surf.P(uv).reshape(s.shape + (3,)), self.surf.N(uv).reshape(s.shape + (3,))

    def on_skin(self, x, s, upper=True):
        """(P, N) of the skin at station x, span s (vectorised); upper = False: lower (port) side.  For lamps, caps, antennas, seams."""
        return self._pn(s, self._w_at(x, s, upper))

    def on_chord(self, s, xc, upper=True):
        """(P, N) at span s and chord share xc."""
        return self._pn(s, (1.0 if upper else -1.0) * np.sqrt(np.clip(np.asarray(xc, float), 0, 1)))

    def implicit(self, P):
        """< 0 inside the wing (for trimming struts, pylons, legs), about metres near the skin."""
        P = np.asarray(P, float)
        pf = self.pf
        s, h = (P[..., 1], P[..., 2]) if pf.axis == "y" else (P[..., 2], P[..., 1])
        sc = np.clip(s, pf.s0, pf.s1)
        c, tw = pf.chord(sc), np.radians(pf.twist(sc))
        dx, dh = P[..., 0] - (pf.x_le(sc) + pf.ref * c), h - pf.h(sc)
        cs, sn = np.cos(tw), np.sin(tw)
        xc, zc = pf.ref + (dx * cs - dh * sn) / c, (dx * sn + dh * cs) / c
        q = np.clip(xc, 0, 1)
        cam, th = pf.camber_thickness(sc, q)
        f = np.hypot(np.maximum(np.abs(zc - cam) - th, 0.0), xc - q) + np.minimum(np.abs(zc - cam) - th, 0.0) * (np.abs(xc - q) < 1e-12)
        return np.maximum(f * c, np.maximum(pf.s0 - s, s - pf.s1) if pf.axis == "y" else s - pf.s1)

    def patch(self, s, xa, xb, upper=True, n=9, lift=0.0, surf=None, xs=None):
        """A piece of the skin between chord shares xa and xb (law() of the span) on the spans s, n points in chord direction (or the inner shares xs).  -> Mesh with UV"""
        s = np.asarray(s, float)
        fa, fb = law(xa, s[0], s[-1]), law(xb, s[0], s[-1])
        a, b = np.asarray(fa(s), float), np.asarray(fb(s), float)
        rows = []
        for i in range(len(s)):
            if xs is None:
                wa, wb = np.sqrt(np.clip(a[i], 0, 1)), np.sqrt(np.clip(b[i], 0, 1))
                rows.append(np.linspace(wa, wb, n))
            else:
                q = np.asarray(xs, float)
                rows.append(np.sqrt(np.r_[a[i], np.clip(q, a[i], b[i]), b[i]]))
        W = A(rows) * (1.0 if upper else -1.0)
        uv = np.stack([np.repeat(s, W.shape[1]), W.ravel()], 1)
        return self._quads(uv, len(s), W.shape[1], surf or self.surf, lift)

    @staticmethod
    def _quads(uv, nu, nv, surf, lift=0.0):
        P, N = surf.P(uv), surf.N(uv)
        i, j = np.meshgrid(np.arange(nu - 1), np.arange(nv - 1), indexing="ij")
        a = (i * nv + j).ravel()
        b, c, d = a + nv, a + nv + 1, a + 1
        s = (np.linalg.norm(P[a] - P[c], axis=1) <= np.linalg.norm(P[b] - P[d], axis=1))[:, None]
        F = np.vstack([np.where(s, np.stack([a, b, c], 1), np.stack([a, b, d], 1)), np.where(s, np.stack([a, c, d], 1), np.stack([b, c, d], 1))])
        n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        ok = np.linalg.norm(n, axis=1) > 1e-12
        F, n = F[ok], n[ok]
        if np.sum(n * N[F].mean(1)) < 0:                                          # one parameter domain: it turns as a whole
            F = F[:, ::-1]
        return Mesh(P + lift * N, F, N, uv)

    # ---------------------------------------------------------------- moving surfaces: cut-out, cove and ribs go to the wing, the Part is returned
    def _spans(self, a, b, step=0.14):
        if callable(step):
            return step(a, b)
        br = [q for q in self.pf.rows[1:-1, 0] if a + 0.01 < q < b - 0.01]
        cuts = [a] + sorted(br) + [b]
        out = [a]
        for p, q in zip(cuts[:-1], cuts[1:]):
            out += np.linspace(p, q, max(2, int(np.ceil((q - p) / grid_step(step))) + 1))[1:].tolist()
        return A(out)

    def _hinge_line(self, y0, y1, xf, dz=None):
        """End points of a hinge line at chord share xf(s): on the camber line, or dz metres above the lower skin."""
        out = []
        for s in (y0, y1):
            q, x = self._section(s), float(xf(s))
            z = float(q.airfoil.camber(x)) if dz is None else float(q.airfoil.lower(x))
            out.append(q.point(A(x), A(z)) + (0.0 if dz is None else dz * self.e_up))
        return out

    def slotted_flap(self, y0, y1, x_lo, x_lip, max, settings, hinge, travel=None, gap=0.006, corrugated=None, name="flap", tracks=(), vane=None, aft_first=None, slot=None, nose=None):
        """Single-slotted flap between spans y0 and y1.
          x_lo       chord share where the lower skin ends (cove start); x_lip = where the upper skin ends (shroud lip), x_lip > x_lo
          max        largest deflection (deg); settings = selectable angles (deg), first 0
          hinge      (chord share, height below the lower surface in metres, negative = below): the drop hinge.  The upper skin slides out under the lip without cutting it when the hinge lies ahead of
                     the lip: chord share about x_lip - (slope of the upper skin there) x (depth of the hinge below it / chord), typically x_lip - 0.02
          travel     (dx, dz) metres of extra aft / down motion at max (added to the rotation), or None
          gap        clearance at each end (m); corrugated = corrugate() keywords (pitch, depth[, x0, x1]) or None
          tracks     hinge fairings: spans (two plates, hinge_bracket(), from the wing and the flap to the drop hinge), or dict(y=, x0=, x1=, depth=, half=) (a canoe()): the fixed part goes to the wing, the moving part to the flap;
                     or dict(y=, reach=0.028, t=0.004): a track plate inside the cove, hidden while the flap is up, on which the nose of the lowered flap runs (Part details_tracks_R, `detail`);
                     a canoe dict with split= and droop= (deg at max): its tail is a part of its own, fairing_R_1 .., which turns by `droop` while the flap turns by max, about the upper edge of the cut, so that
                     the fairing does not gape
          aft_first  None: the flap moves in proportion to its angle (`travel`).  A number: aft first, then down, on a pivot `path` (lib/flap_path.py): 1 = aft travel in proportion, 2 = the usual lead of a
                     Fowler flap; travel[0] = the whole aft travel, the height follows from the open slot: slot = its height under the lip (m; None: 3 % of the flap's chord)
          nose       how far the round of the flap's nose reaches ahead of the edge of its lower skin (m; None: 1.2 % of the chord).  With the flap up this is the width of the groove in the lower side
                     behind the 1 cm of the gap: on a wing with a chord of 5 m the default leaves 6 cm; 0.015 closes it to a line
        -> Part flap_R, pivot kind 'flap'"""
        from .assemble import new_part, pivot
        lo, lip = law(x_lo, y0, y1), law(x_lip, y0, y1)
        a, b = self._hinge_line(y0, y1, law(hinge[0], y0, y1), hinge[1])
        # a hinge line with dihedral or sweep carries the flap sideways, its trailing edge more than its nose.  Its tracks run fore and aft: half of the way is taken back by the travel, and both ends get
        # room for the other half
        x = np.linspace(float(lo(y0)), 1.0, 7)
        q = np.vstack([self._section(s).point(x, 0 * x) for s in (y0, y1)])
        M = rotation_about(b - a, np.radians(float(max)), a)
        way = (q @ M[:3, :3].T + M[:3, 3] - q) @ self.e_span
        side, half = -0.5 * float(way.min() + way.max()), 0.5 * float(np.ptp(way))
        extra = {} if travel is None and abs(side) < 5e-4 else {"travel": tuple(float(v) for v in A([(travel or (0, 0))[0], 0.0, (travel or (0, 0))[1]]) + side * self.e_span)}
        slip = (half, half)
        p = new_part(self._id(name), pivot("flap", a, b - a, max=float(max), settings=[float(q) for q in settings], **extra))
        self._moving.append(dict(type="slot", part=p, y0=float(y0), y1=float(y1), lo=lo, up=lip, gap=float(gap), hinge=(float(law(hinge[0], y0, y1)(0.5 * (y0 + y1))), float(hinge[1])), slip=slip, corr=corrugated, tracks=tuple(tracks), vane=vane, tabs=[], horn=None, nose=nose))
        self.parts.append(p)
        if aft_first is not None:
            if travel is None:
                raise ValueError("slotted_flap: aft_first needs travel=(aft, down): its first number is the whole aft travel")
            self._late.append(lambda: self._aft_first(p, float(travel[0]), float(aft_first), slot))
        return p

    def _aft_first(self, p, aft, lead, slot):
        """Gives a built flap its `path` (lib/flap_path.py) in place of `travel`."""
        from .flap_path import solve
        m = self._record(p)
        y0, y1, lip = m["y0"], m["y1"], m["up"]
        busy = [float(t["y"] if isinstance(t, dict) else t) for t in m["tracks"]]
        lips = []
        for s in np.linspace(y0 + 0.04 * (y1 - y0), y1 - 0.04 * (y1 - y0), 9):
            if builtins.min([abs(s - y) for y in busy], default=1.0) > 0.06 * (y1 - y0):                 # a fairing's tail on the flap is no part of the slot
                sec = self._section(s)
                x = float(lip(s))
                lips.append(sec.point(A(x), A(float(sec.airfoil.upper(x)) - LIP / sec.chord)))
        c = 0.5 * (y0 + y1)
        rows = solve(p, lips or [self._section(c).point(A(float(lip(c))), A(0.0))], aft, slot or 0.03 * (1 - float(m["lo"](c))) * float(self.pf.chord(c)), lead)
        t = p.pivot["travel"]                                                               # the sideways part (slotted_flap), in step with the angle
        rows = [[r[0], r[1], t[1] * np.sin(np.radians(r[0])) / np.sin(np.radians(rows[-1][0])), r[3]] for r in rows]
        p.pivot = dict(p.pivot, travel=rows[-1][1:], path=rows)

    def _fairing_tail(self, m, y, droop, split, moving, k):
        """The tail of a canoe() as a part of its own (tracks=dict(droop=)): 4 % slimmer than the fixed half and flush with it on top, so that the lower edge goes into that half as it turns.  -> Part"""
        from .assemble import new_part, pivot
        ring = moving.meshes[-1][0].V                                                        # its flat front end
        c, h = ring.mean(0), ring @ self.e_up
        M = np.eye(4)
        M[:3, :3] = np.eye(3) - 0.04 * (np.outer(self.e_span, self.e_span) + np.outer(self.e_up, self.e_up))
        o = c + (h.max() - 0.002 - c @ self.e_up) * self.e_up                                    # the point on top that stays, 2 mm down
        M[:3, 3] = (c - c @ M[:3, :3].T) @ np.outer(self.e_span, self.e_span) + (o + 0.002 * self.e_up - (o + 0.002 * self.e_up) @ M[:3, :3].T) @ np.outer(self.e_up, self.e_up) - 0.002 * self.e_up
        p = new_part(self._id("fairing") + f"_{k}", pivot("flap", o - 0.25 * (h.max() - h.min()) * self.e_up, self.e_span, max=float(droop), settings=[0.0, float(droop)], lever=float(m["part"].pivot["max"])), info={"carries": m["part"].id})
        return p.take(moving.moved(M))

    def fowler_flap(self, y0, y1, x_lo, x_lip, max, settings, travel, hinge=None, vane=None, gap=0.006, name="flap", tracks=(), aft_first=None, slot=None, nose=None):
        """Fowler flap: as slotted_flap, with travel = (dx, dz) metres at max (required) and the rotation about its own nose (hinge None) or a given point;
        vane = (x0, x1) chord shares of a fixed fore vane (double slotted) or None: x0 = x_lo, the flap's own lower skin begins at x1; aft_first=2.0 lets it run aft before it turns.  -> Part flap_R"""
        if hinge is None:
            lo = law(x_lo, y0, y1)
            q = self._section(0.5 * (y0 + y1))
            x = float(lo(0.5 * (y0 + y1))) + 0.02
            hinge = (lambda s: lo(s) + 0.02, 0.5 * float(q.airfoil.thickness(x)) * q.chord)
        return self.slotted_flap(y0, y1, x_lo, x_lip, max, settings, hinge, travel, gap, None, name, tracks, vane, aft_first, slot, nose)

    def plain(self, y0, y1, xh, kind="aileron", range=(-20.0, 15.0), gap=0.006, slot=0.008, corrugated=None, horn=None, name=None, with_tip=None, inner=None, root_open=False):
        """Plain surface hinged at chord share xh on the camber line, round nose in a round cove.
          kind    'aileron' | 'elevator' | 'rudder' (pivot kind and sense, assemble.PIVOTS)
          range   (-up, +down) deg; rudder (-port, +starboard)
          gap     end clearance (m) or a pair (inner, outer end); slot = clearance of nose and cove (m)
          horn    dict(s=..., x=...[, slant=metres]) balance horn: outboard of span s the surface starts at chord share x; slant: its inner edge lies so much further outboard at the front than at
                  the hinge (the Z of a Cessna's rudder);  lid=True: with a tip that is cut by the horn's slot, both walls of the slot are closed where they go past its joint (_ledge)
          inner   (span at the trailing edge, metres) chamfered inner end: at the hinge the surface begins at y0, keeps that for so many metres behind the hinge line and runs from there straight out to
                  the given span at the trailing edge (elevators beside a rudder); the fixed surface ends at the hinge all the way to the root (root_open)
          root_open   the cut-out goes on from y0 to the first station, though the surface begins at y0 (a rudder over its foot): nothing fixed is left behind the hinge line there
          xh      number | pair (at y0, at y1): a straight hinge line between the two | table | function of the span
          with_tip   the part of the tip() behind the surface's nose moves with it (a rudder or elevator that ends at the last station); None: yes for these two, no for an aileron
        -> Part <kind>_R (rudder: no side)"""
        from .assemble import new_part, pivot
        xf = self._straight(xh, y0, y1)
        a, b = self._hinge_line(y0, y1, xf)
        extra = {"sign": 1} if kind == "aileron" else {}
        with_tip = (kind != "aileron" if with_tip is None else with_tip) and y1 > self.pf.s1 - 1e-6
        ends = [float(v) for v in gap] if np.ndim(gap) else [float(gap)] * 2
        gap = builtins.min(ends)
        if inner is not None and not (float(inner[0]) > y0 and float(inner[1]) >= 0):
            raise ValueError("plain: inner = (span at the trailing edge > y0, metres behind the hinge where the chamfer begins)")
        p = new_part(name or self._id(kind), pivot(kind, a, b - a, range=[float(q) for q in range], **extra))
        q = np.linspace(y0, y1, 17)
        H = [_Hinge(self.pf.airfoil(s), float(xf(s))) for s in q]
        c = A([float(self.pf.chord(s)) for s in q])
        xu, xl = A([h.xu for h in H]), A([h.xl for h in H])
        # the lips end so far ahead of where the nose touches the skin line that the round nose passes under them, and that at the limit the straight skin behind it, which then rises from under
        # the lip, stays clear of the lip's lower edge
        def room(r, deg, low=LIP + 0.0010):
            t = np.radians(min(abs(float(deg)), 60.0))
            d = np.sqrt(2 * r * low)
            return np.where(r * np.sin(t) > d, np.maximum(d, r * np.tan(0.5 * t) + low / max(np.tan(t), 1e-3)), d)
        lead = [A([h.ru for h in H]) * c, A([h.rl for h in H]) * c]
        k = 1 if kind == "rudder" else 0                                             # the starboard lip limits the swing to starboard, the upper one that up
        du, dl = room(lead[0], range[k]), room(lead[1], range[1 - k])
        self._moving.append(dict(type="plain", part=p, y0=float(y0), y1=float(y1), xh=xf, gap=float(gap), slip=(ends[0] - gap, ends[1] - gap), slot=float(slot), corr=corrugated, horn=horn, tabs=[], tracks=(), tip=with_tip,
                                 mu=law(np.stack([q, xu], 1)), ml=law(np.stack([q, xl], 1)), up=law(np.stack([q, xu - du / c], 1)), lo=law(np.stack([q, xl - dl / c], 1)),
                                 c0=self.pf.s0 if inner is not None or root_open else float(y0), inner=None if inner is None else (float(inner[0]), float(inner[1]))))
        self._refair()
        self.parts.append(p)
        return p

    def _straight(self, xh, y0, y1):
        """law(xh), but a pair gives a hinge line that is straight in space: shares that run evenly along a tapered wing bend it (8 mm in the middle of a light aircraft's aileron), and a surface that
        turns about the straight axis would cut its cove."""
        if callable(xh) or np.shape(xh) != (2,):
            return law(xh, y0, y1)
        X = [float(self.pf.x_le(s) + x * self.pf.chord(s)) for s, x in zip((y0, y1), xh)]
        return lambda s: (X[0] + (X[1] - X[0]) * (np.asarray(s, float) - y0) / (y1 - y0) - self.pf.x_le(s)) / self.pf.chord(s)

    def _record(self, part):
        for m in self._moving:
            if m["part"] is part or (isinstance(part, str) and m["part"].id == part):
                return m
        raise ValueError(f"{getattr(part, 'id', part)} is not a moving surface of this {self.name}")

    def tab(self, parent, y0, y1, xt, gearing, range=None, gap=0.004, name=None):
        """Tab in the trailing edge of a plain() surface: parent = its Part, chord share xt; gearing x parent deflection (0 = trim tab at rest; < 0 = servo or balance
        tab; > 0 = anti-servo); range (deg).  Cut out of the parent.  -> Part <parent>_tab"""
        from .assemble import new_part, pivot
        m = self._record(parent)
        xf = law(xt, y0, y1)
        a, b = self._hinge_line(y0, y1, xf)
        pid = m["part"].id
        extra = {} if range is None else {"range": [float(q) for q in range]}
        p = new_part(name or (f"{pid[:-2]}_tab{pid[-2:]}" if pid.endswith(("_R", "_L")) else f"{pid}_tab"), pivot("tab", a, b - a, gearing=float(gearing), **extra))
        m["tabs"].append(dict(part=p, y0=float(y0), y1=float(y1), xt=xf, gap=float(gap)))
        self.parts.append(p)
        return p

    def spoiler(self, y0, y1, x0, x1, open, n=1, name="spoiler"):
        """Upper-skin panel(s) between chord shares x0 (hinge) and x1, n panels side by side, `open` degrees at full.  Ahead of a slotted flap x1 must end some 60 mm before the flap's lip (x_lip): nearer,
        the recess under the panel (9 mm deep) stands in the nose of the stowed flap (verify.movers_clear reports it).  -> [Part spoiler_R_1 ...]"""
        from .assemble import new_part, pivot
        fa, fb = law(x0, y0, y1), law(x1, y0, y1)
        q = np.linspace(y0, y1, n + 1)
        out = []
        for k in np.arange(n):
            a, b = (self.on_chord(s, fa(s))[0] for s in (q[k], q[k + 1]))
            p = new_part(self._id(name) + (f"_{k + 1}" if n > 1 else ""), pivot("spoiler", a, a - b, open=float(open)))
            self._moving.append(dict(type="spoiler", part=p, y0=float(q[k]), y1=float(q[k + 1]), xa=fa, xb=fb, gap=0.004, tabs=[], corr=None, tracks=(), horn=None))
            self.parts.append(p)
            out.append(p)
        g = lambda P, uv: np.where(uv[:, 1] > 0, np.maximum(np.maximum(y0 - uv[:, 0], uv[:, 0] - y1), np.maximum(fa(uv[:, 0]) - uv[:, 1] ** 2, uv[:, 1] ** 2 - fb(uv[:, 0]))
                                                            * self.pf.chord(uv[:, 0])), BIG)
        self._holes.append((Opening(name, g, 0.012, {"corners": [(s, np.sqrt(float(f(s)))) for s in q[[0, -1]] for f in (fa, fb)]}), "", 0.0))
        return out

    # ---------------------------------------------------------------- the fixed wing
    def opening(self, name, outline, upper=False, depth=0.03, material=None):
        """Hole in the lower (or upper) skin given by an Outline in plan view (x, s): a wheel well, a landing lamp window, a filler cap.  depth = reveal (m);
        material: None = a real hole, else the piece stays, in that material (a flush lens, a cap).  -> Opening (also registered)"""
        g = lambda P, uv: np.where((uv[:, 1] > 0) == upper, outline.sdf(P[:, 0], uv[:, 0]), BIG)
        o = Opening(name, g, 0.012 if np.ptp(outline.pts, 0).max() < 0.25 else 0.018, {"depth": depth, "material": material, "upper": upper})
        self._holes.append((o, material, depth))
        return o

    def _band(self, y0, y1, up, lo, r):
        u, d = law(up, y0, y1), law(lo, y0, y1)

        def g(P, uv):
            s, w = uv[:, 0], uv[:, 1]
            return rounded_and(w * w * self.pf.chord(s) - np.where(w >= 0, u(s), d(s)), np.maximum(y0 - s, s - y1), r)
        return g

    def boots(self, y0, y1, up, lo, material="deice_boot", lift=0.0, r=0.018):
        """Leading-edge band from y0 to y1 reaching `up` metres back on the upper and `lo` on the lower side, ends rounded with r: rubber boot ('deice_boot'), bare metal
        ('inlet_lip'), porous panel ('strip_grey'), or a clear cover over lamps ('lens', then cut out: see lamp bay).  Registered; -> self"""
        self._bands.append((material, self._band(y0, y1, up, lo, r), 0.030, float(lift)))
        return self

    def lamp_bay(self, y0, y1, up, lo, lamps, r=0.02):
        """Leading-edge lamp window: clear cover flush with the skin, dark housing, round lamp heads.
          lamps   [(span, kind of LAMP_KINDS or None, 'red' | 'green' | 'white', lamp radius m, 'fwd' | 'square')]
        -> Bag (lens, housing, lamps, anchors): give it to take() or to any part that stays with the wing; the hole in the skin is registered"""
        g = self._band(y0, y1, up, lo, r)
        self._holes.append((Opening(f"lamps_{len(self._holes)}", g, 0.012), "", 0.0))
        c = float(self.pf.chord(0.5 * (y0 + y1)))
        wu, wl = np.sqrt(1.6 * float(np.max(up)) / c), np.sqrt(1.6 * float(np.max(lo)) / c)
        m = self.surf.grid(np.linspace(y0 - 0.02, y1 + 0.02, 11), np.linspace(-min(wl, 0.9), min(wu, 0.9), 19))
        lens, _ = cut(self.surf, refine(self.surf, m, [(g, 0.012)], levels=4), g)
        depth = max(0.6 * min(float(np.max(up)), float(np.max(lo))), 0.02)

        def head(s):
            P, N = self._pn(A([s - 0.01, s, s + 0.01]), np.zeros(3))
            return P[1], unit((P[2] - P[0])[None])[0]

        def seat(s, r):
            """Centre of a lamp head that stands inside the nose: halfway between the skins, as far back as its rim (1.28 r) needs to clear them by 2 mm."""
            sec = self._section(s)
            x = np.linspace(0.002, 0.25, 500)
            free = sec.airfoil.thickness(x) * sec.chord >= 2 * (1.28 * r + 0.002)
            if not free.any():
                raise ValueError(f"lamp_bay: a lamp of radius {r:.3f} m does not fit into the nose of the {self.name} at span {s:.2f}")
            k = int(np.argmax(free))
            return sec.point(A(x[k]), A(float(sec.airfoil.camber(x[k]))))
        return self._lamp_unit(self.surf, lens, depth, [(*head(q[0]), *q[1:5], seat(q[0], float(q[3])) if q[4] == "fwd" else None) for q in lamps])

    def _lamp_unit(self, surf, lens, depth, heads):
        """Lens with dark housing behind it and lamp heads [(point on the edge, tangent of the edge, kind, colour, radius, 'fwd' | 'square' | 'out'[, centre])]."""
        b = Bag([(surf.finish(lens), "lens")])
        skin = surf.finish(lens)
        n0 = unit(skin.N.mean(0)[None])[0]
        back = soap_film(skin)                                                   # the back wall spans the rim; a lens on a flat skin gets a shallow box behind it
        deep = np.linalg.norm(back.V - skin.V, axis=1).max()
        if deep < 0.8 * depth:
            back = Mesh(skin.V - 0.9 * depth * skin.N, skin.F)
            b.add(wall(lens, depth * 0.9, hole=True), "gloss_black")
        back.V = back.V - 0.0006 * n0
        b.add(back if np.sum(back.compute_normals().N @ n0) > 0 else back.flipped(), "gloss_black")
        for p, t, kind, colour, r, look, *own in heads:
            fwd = A([-1.0, 0, 0])
            out = unit((fwd - fwd @ t * t)[None])[0] if look != "out" else n0
            d = fwd if look == "fwd" else out
            c = p - min(0.55 * deep, 0.45 * depth + 0.35 * r) * out if deep >= 0.8 * depth else p - 0.6 * depth * n0
            c = own[0] if own and own[0] is not None else c
            b.add(disk(c, d, r, n=24), LAMP_COLOUR[colour]).add(disk(c - 0.0008 * d, d, 1.28 * r, n=24), "metal").add(cylinder(c - 0.012 * d, c - 0.001 * d, 1.28 * r, n=20, cap=False), "metal_dark")
            if kind:
                b.lamp(kind, c + 0.012 * d, colour, "[inf] lamp unit of the wing")
        return b

    def tip(self, kind, **kw):
        """Close the wing outboard of its last station.  Registered; -> Bag of the tip (also in build()).
          'round'     length (m, default half the tip thickness)                              'square'    r (m) edge radius
          'drooped'   length, droop (m the edge turns down)                                   'upswept'   length, rise (m), rake (chord share the leading edge moves aft)
          'winglet'   winglet() keywords
        Common: rake, te (m the trailing edge moves aft at the edge, - = forward), fall (share of the length lost from mid chord to the trailing edge: a swept fin cap whose top sinks aft), lens = dict(x=(x0, x1) chord shares, up=, lo=, lamps=[(chord share, kind, colour, radius, 'fwd' | 'square' | 'out')],
        depth=) for the position and strobe lamps along the edge, material (default the wing's).  length is measured along the span, outboard of the last station."""
        mat = kw.pop("material", self.material)
        if kind == "winglet":
            self._tip = winglet(self.pf, **kw)
            return self._tip
        pf, s1 = self.pf, self.pf.s1
        af = pf.airfoil(s1)
        c1 = float(pf.chord(s1))
        xs = np.linspace(0.02, 0.98, 97)
        tmax = float(np.max(af._t(xs))) * c1
        lens = kw.pop("lens", None)
        L = float(kw.pop("r", 0.012) if kind == "square" else kw.pop("length", 1.0 * tmax if kind == "round" else 0.12 * c1))
        rake = float(kw.pop("rake", {"round": min(0.30, 0.55 * L / c1), "drooped": min(0.30, 0.6 * L / c1), "upswept": 0.40, "square": 0.0}[kind]))
        te = float(kw.pop("te", {"round": -0.30 * L, "drooped": -0.25 * L, "upswept": 0.35 * L, "square": 0.0}[kind]))
        droop, rise, fall = float(kw.pop("droop", 0.35 * tmax)), float(kw.pop("rise", 0.6 * tmax)), float(kw.pop("fall", 0.0))
        if kw:
            raise ValueError(f"tip {kind}: unknown {sorted(kw)}")
        q1 = 2.2

        def fn(uv):
            a, w = np.sin(np.clip(uv[:, 0], 0, np.pi / 2)), np.clip(uv[:, 1], -1, 1)
            x = w * w
            s = s1 + L * a
            if fall:
                s = s - L * a * fall * np.clip((x - 0.45) / 0.55, 0, 1) ** 2
            c0 = pf.chord(s)
            cr = np.sqrt(np.maximum(1 - a ** 2, 0.0))
            if kind == "square":
                off = L * (1 - cr)
                k, ext = 0.8 * off / c0, -0.8 * off
            else:
                k, ext = rake * (1 - np.sqrt(np.maximum(1 - a ** 2.6, 0.0))), te * a ** 3
            c = c0 * (1 - k) + ext
            cam, th = af._c(x), af._t(x)
            zu, zl = (cam + th) * c, (cam - th) * c
            far, near = 1 - np.sqrt(np.maximum(1 - a ** q1, 0.0)), 0.78 * a ** 2.4
            near = near + 0.22 * far
            if kind == "square":
                z = np.where(w >= 0, zu - np.minimum(off, 0.8 * th * c), zl + np.minimum(off, 0.8 * th * c))
            elif kind == "round":
                z = cam * c + np.where(w >= 0, th, -th) * c * cr
            else:
                if kind == "drooped":
                    shape = (1 - (1 - np.clip(x / 0.22, 0, 1)) ** 2) * (1 - 0.75 * np.clip((x - 0.55) / 0.45, 0, 1) ** 2)
                    e, ku, kl = 0.9 * zl - droop * shape, far, near
                else:
                    e, ku, kl = 0.35 * zu + rise * np.clip(x, 0, 1) ** 2.2, near, far
                z = np.where(w >= 0, zu + (e - zu) * ku, zl + (e - zl) * kl)
            X = k * c0 + x * c - pf.ref * c0                               # metres from the twist axis
            tw = np.radians(pf.twist(s))
            cs, sn = np.cos(tw), np.sin(tw)
            px, ph = pf.x_le(s) + pf.ref * c0 + X * cs + z * sn, pf.h(s) + z * cs - X * sn
            return np.stack([px, s, ph] if pf.axis == "y" else [px, ph, s], -1)
        T = Surf(fn, sign=self.surf.sign, du=6e-4, dv=2e-4, ulim=(0, np.pi / 2), vlim=(-1, 1))
        T.sign = 1.0
        if T.N(A([[0.3, 0.6]]))[0] @ self.surf.N(A([[s1 - 0.01, 0.6]]))[0] < 0:
            T.sign = -1.0
        self._tipsurf = (T, kind, L)
        us = np.linspace(0, np.pi / 2, grid_count(7 if kind == "square" else int(np.clip(8 + L / 0.012, 12, 30)), 5))
        ws = np.linspace(-1, 1, grid_count(81, 41))
        m = T.grid(us, ws)
        b = Bag()
        if lens:
            x0, x1 = lens["x"]
            up, lo = float(lens.get("up", 0.4 * L)), float(lens.get("lo", 0.4 * L))

            def g(P, uv):
                a, w = np.sin(np.clip(uv[:, 0], 0, np.pi / 2)), uv[:, 1]
                x, c = w * w, pf.chord(P[:, 1 if pf.axis == "y" else 2])
                d = L * (1 - a)
                ends = np.maximum(x0 - x, x - x1) * c if x0 > 1e-6 else (x - x1) * c
                return rounded_and(d - np.where(w >= 0, up, lo), ends, min(0.02, 0.45 * (x1 - x0) * c1, 0.45 * (up + lo)))
            m = refine(T, m, [(g, 0.008)], levels=4)
            piece, m = cut(T, m, g)
            if piece is not None:
                heads = []
                for q in lens.get("lamps", ()):
                    w0 = float(np.sqrt(q[0]))
                    e = T.P(A([[1.45, w0 - 0.02], [1.45, w0], [1.45, w0 + 0.02]]))
                    heads.append((e[1], unit((e[2] - e[0])[None])[0], *q[1:]))
                b.take(self._lamp_unit(T, piece, float(lens.get("depth", 0.022)), heads))
        b.add(m, mat)
        if kind == "square":
            w = np.linspace(-1, 1, 61)
            ring = T.P(np.stack([np.full(61, np.pi / 2), w], 1))
            b.add(planar_cap(ring[:-1] if np.linalg.norm(ring[0] - ring[-1]) < 1e-6 else ring, self.e_span), mat)
        else:                                                                     # its trailing edge may be open: a blunt section, or the edge that turns down
            b.add(self._te_strip(T, us), mat)
        self._tip = b
        return b

    def _te_strip(self, surf, us):
        """Closes a blunt trailing edge between w = -1 and w = 1."""
        a, b = (surf.P(np.stack([us, np.full(len(us), w)], 1)) for w in (-1.0, 1.0))
        if np.linalg.norm(a - b, axis=1).max() < 1e-4:
            return None
        g = grid_surface(np.stack([a, b], 1))
        return g if g.N[:, 0].mean() > 0 else g.flipped()

    def root_fairing(self, foot, height, tail=0.0, material="livery_side", steps=12):
        """Concave fairing between the wing and the body (junction()).  foot, height: width on the wing and height on the body in metres, a number or
        [(chord share, m upper, m lower)]; tail (m) = how far it runs on behind the trailing edge.  -> Bag (also in build())"""
        if self.body is None:
            raise ValueError("root_fairing: the wing has no body")
        self._fair_args, self._fair_bag = (foot, height, tail, material, steps), Bag()
        self._refair()
        return self._fair_bag

    def _refair(self):
        """The root fairing for the cut-outs known so far: where a surface is hinged right up to the root (c0 = the first station) it covers the fixed part of the chord and runs out
        toward the lips, over four times its width: at full size its end is a wall 2 cm high that faces aft, a dark hook from behind."""
        if self._fair_args is None:
            return
        foot, height, tail, material, steps = self._fair_args
        out = min(self.pf.s1, self._root_span() + 1.2 * float(np.max(foot)) + 0.35) if self.pf.axis == "y" else self.pf.s1
        cut_ = next((m for m in self._moving if m["type"] == "plain" and m["c0"] <= self.pf.s0 + 1e-6), None)
        w = None
        if cut_ is not None:
            back = 0.002 / float(self.pf.chord(self.pf.s0))
            w = np.linspace(-np.sqrt(float(cut_["lo"](self.pf.s0)) - back), np.sqrt(float(cut_["up"](self.pf.s0)) - back), grid_count(161, 73))
        m, self._fair = junction(self.surf, self.body.implicit, out, self.pf.s0, foot, height, tail, w=w, steps=steps, cut_off=cut_ is not None, clear=True,
                                 fade=4.0 * max(float(np.max(np.atleast_2d(foot)[:, -2:])), float(np.max(np.atleast_2d(height)[:, -2:]))))
        self._fair_bag.meshes[:] = [(m, material)] if m is not None else []

    def _under_fairing(self, out=0.015):
        """Where the root fairing had to be made flatter (junction(clear=True)) the skin under it is hollow, and wide facets of a hollow skin stand up to 2.5 mm off it, over the fairing's edge.
        -> f(uv) -> bool: there, up to `out` metres beyond the foot; or None"""
        f = self._fair
        if f is None or f.get("flat") is None:
            return None
        flat = f["flat"].astype(float)
        return lambda uv: (np.interp(uv[:, 1], f["w"], flat, left=0, right=0) > 0) & (uv[:, 0] < np.interp(uv[:, 1], f["w"], f["foot_s"]) + out) & (uv[:, 0] > np.interp(uv[:, 1], f["w"], f["s"]) - out)

    def take(self, *bags) -> "Wing":
        """Add loose geometry (a lamp_bay(), seams(), fittings on the skin) to the fixed part this wing builds.  -> self"""
        self._extra.take(*bags)
        return self

    def _root_span(self):
        """Largest span at which any point of the section is inside the body."""
        s, w = np.linspace(self.pf.s0, self.pf.s1, 160), np.linspace(-1, 1, 25)
        S, W = np.meshgrid(s, w, indexing="ij")
        f = self.body.implicit(self.surf.P(np.stack([S.ravel(), W.ravel()], 1))).reshape(S.shape)
        k = (f < 0).any(1)
        return float(s[np.nonzero(k)[0].max()]) if k.any() else self.pf.s0

    def strut(self, p_body, p_wing, chord, t, cuffs=None, material="livery_plan", section=None):
        """Streamlined strut from p_body to p_wing (level points on its axis, 35 % chord; trimmed at both skins): chord (m) or (chord at body, at wing), thickness share t; section = an Airfoil (None:
        faired(t), with a round trailing edge); cuffs = dict(length, width,
        height) fairings at the ends (reach along the strut, on the skins; body = / wing = dict for one end; material = that of the cuff, 'livery_side' for
        one on the fuselage, so that it takes the hull's paint) or None.  -> Part strut_R"""
        from .assemble import new_part
        p0, p1 = A(p_body, float), A(p_wing, float)
        D = float(np.linalg.norm(p1 - p0))
        a = (p1 - p0) / D
        ec = unit((A([1.0, 0, 0]) - a[0] * a)[None])[0]
        et = np.cross(a, ec)
        et = et if et[2] > 0 else -et
        ch = law(chord if np.ndim(chord) == 0 else tuple(chord), 0.0, D)
        af = section or faired(t)

        def fn(uv):
            s, w = uv[:, 0], np.clip(uv[:, 1], -1, 1)
            x, c = w * w, ch(np.clip(s, 0, D))
            return p0 + s[:, None] * a + ((x - 0.35) * c)[:, None] * ec + ((af._c(x) + np.where(w >= 0, 1.0, -1.0) * af._t(x)) * c)[:, None] * et
        S = Surf(fn, du=5e-4, dv=2e-4, vlim=(-1, 1))
        if S.N(A([[0.5 * D, 0.6]]))[0] @ et < 0:
            S.sign = -1.0
        p = new_part("strut_R")
        w = round_w(grid_count(45, 25)) if section is None else np.linspace(-1, 1, grid_count(37, 21))
        ends = []                                                          # (field, span outside, span inside)
        if self.body is not None:
            ends.append(("body", self.body.implicit, 0.45 * D, -0.25))
        ends.append(("wing", self.implicit, 0.55 * D, D + 0.25))
        s = np.r_[np.linspace(-0.25, 0.0, 4), np.linspace(0, D, grid_count(16, 6))[1:-1], np.linspace(D, D + 0.25, 4)]
        m = S.grid(s, w)
        for which, f, so, si in ends:
            e, hit = pierce(S, w, f, so, si)                                      # what comes out on the far side of the skin is not wanted
            far = (e[hit].min() - 0.03, e[hit].max() + 0.03) if hit.any() else (-9.0, 9.0)
            m = Mesh(m.V, m.F[(m.UV[m.F][:, :, 0].max(1) > far[0]) if so > si else (m.UV[m.F][:, :, 0].min(1) < far[1])], m.N, m.UV)
            g = S.metric(f)
            m = refine(S, m, [(g, 0.020)], levels=4)
            _, m = cut(S, m, lambda P, uv, g=g: g(P, uv) + 0.004)
            q = dict(cuffs or {})
            q = dict(q, **q.get(which, {}))
            if cuffs and q.get("length"):
                j, _ = junction(S, f, so, si, float(q["length"]), float(q.get("height", q.get("width", 0.02))), tail=float(q.get("tail", 0.01)), w=round_w(grid_count(161, 81)) if section is None else None, fan=20, steps=11,
                                k=(0.62, 0.55))
                p.add(j, q.get("material", material))
        p.add(m, material)
        self.info["strut"] = S
        return p

    # ---------------------------------------------------------------- meshing
    def _regions(self):
        """Cut-outs of slots and plain surfaces: [(y0, y1, lower edge law, upper edge law, record)]; a horn is a second region."""
        out = []
        for m in self._moving:
            if m["type"] == "spoiler":
                continue
            if m["horn"]:
                sh, xn = float(m["horn"]["s"]), float(m["horn"]["x"])
                out.append((m.get("c0", m["y0"]), sh, m["lo"], m["up"], m))
                out.append((sh, m["y1"], law(xn), law(xn), m))
            else:
                out.append((m.get("c0", m["y0"]), m["y1"], m["lo"], m["up"], m))
        return sorted(out, key=lambda r: r[0])

    def skin(self, cutouts=(), step=0.26, around=97):
        """The fixed right-hand skin with every registered hole and extra Openings cut.  -> {'skin': Mesh, 'cove': Mesh, 'ribs': Mesh, <opening>: Mesh, <band material>: Mesh}"""
        pf, S = self.pf, self.surf
        reg = self._regions()
        a, b = pf.s0, pf.s1
        lines = {a, b}
        for r in reg:
            lines |= {r[0], r[1]}
        for q in pf.rows[1:-1, 0]:
            if pf.smooth <= 0:
                lines |= {q - 0.004, q, q + 0.004}
            else:
                lines |= {q - pf.smooth, q, q + pf.smooth}
        lines = np.unique(np.clip(np.round(sorted(lines), 9), a, b))
        keep = [lines[0]]
        for q in lines[1:]:
            if q - keep[-1] > 0.002:
                keep.append(q)
        keep[-1] = b
        s = [keep[0]]
        for p, q in zip(keep[:-1], keep[1:]):
            s += np.linspace(p, q, max(1, int(np.ceil((q - p) / grid_step(step) - 1e-6))) + 1)[1:].tolist()
        s = A(s)
        # chord lines of the grid follow the edges of the cut-outs: w knots per row
        n = grid_count(around, 41)
        base = np.linspace(-1, 1, n if n % 2 else n + 1)

        def edges(k):
            """Edge share at every row: that of the region the row lies in, between regions interpolated."""
            pts = []
            for r in reg:
                q = [v for v in s if r[0] - 1e-9 <= v <= r[1] + 1e-9]
                pts += [(v + (1e-7 if v == q[0] else -1e-7 if v == q[-1] else 0), float(r[k](v))) for v in q]
            pts.sort()
            pts = A(pts)
            return pts
        if reg:
            Lo, Up = edges(2), edges(3)
            rows, ss, runs = [], [], [[]]
            for v in s:
                ends = [r for r in reg if abs(r[0] - v) < 1e-9 or abs(r[1] - v) < 1e-9]
                variants = sorted({(round(float(r[2](v)), 6), round(float(r[3](v)), 6)) for r in ends}) or [(float(np.interp(v, *Lo.T)), float(np.interp(v, *Up.T)))]
                if len(variants) > 1:                                             # a jump of the edge at this span: two rows, the regions' order kept
                    order = sorted(ends, key=lambda r: r[0])
                    variants = [(float(r[2](v)), float(r[3](v))) for r in order]
                for n_, e in enumerate(variants):
                    if n_:
                        runs.append([])
                    runs[-1].append(e)
                    ss.append(v)
            for run in runs:                                                        # one grid line per edge from jump to jump: picked row by row it could change over and leave a tongue of skin behind the edge
                k = self._lines(base, *(A(run).mean(0)))
                rows += [self._warp(base, lo, up, *k) for lo, up in run]
            W, s = A(rows), A(ss)
        else:
            W = np.tile(base, (len(s), 1))
        uv = np.stack([np.repeat(s, W.shape[1]), W.ravel()], 1)
        m = self._quads(uv, len(s), W.shape[1], S)
        c = m.UV[m.F].mean(1)
        drop = np.ptp(m.UV[m.F][:, :, 0], axis=1) < 1e-9                             # between two rows at one span
        for y0, y1, lo, up, _ in reg:
            x = c[:, 1] ** 2
            drop |= (c[:, 0] > y0) & (c[:, 0] < y1) & (x > np.where(c[:, 1] >= 0, up(c[:, 0]), lo(c[:, 0])))
        m = Mesh(m.V, m.F[~drop], m.N, m.UV)
        # everything with a free outline is refined and cut
        ops = [(o, mat, d) for o, mat, d in self._holes] + [(o if isinstance(o, Opening) else Opening(*o), "", 0.0) for o in cutouts]
        q = 1.6 if fast() else 1.0
        fields = [(o.g, q * o.h) for o, _, _ in ops] + [(g, q * h) for _, g, h, _ in self._bands]
        root = None
        if self.body is not None:
            f = self.body.implicit
            root = S.metric(f)
            fields.append((lambda P, uv: self._near(root, f, P, uv), 0.035 * q))
        m = refine(S, m, fields, levels=5) if fields else m
        under = self._under_fairing()
        if under is not None:
            m = refine(S, m, levels=5, sag=4e-4 * q, sag_levels=5, sag_in=under)
        for o, _, _ in ops:
            if o.info and "corners" in o.info:
                m = pin(S, refine(S, m, [(o.g, 0.7 * q * o.h)], levels=4), o.info["corners"])
        if root is not None:
            _, m = cut(S, m, lambda P, uv: self._near(root, f, P, uv) + 0.006)
        out = {}
        for o, mat, d in ops:
            p, m = cut(S, m, o.g)
            out[o.name] = p
        for mat, g, h, lift in self._bands:
            p, m = cut(S, m, g)
            if p is not None:
                if lift:
                    p = Mesh.merge([S.finish(p, lift), wall(S.finish(p, lift), lift * 1.5)])
                out[mat] = p if mat not in out else Mesh.merge([out[mat], p])
        out["skin"] = m
        out["cove"], out["ribs"] = self._walls(reg)
        if pf.axis == "z" or pf.s0 > 0.02:                                              # a root end that may stand out of the body behind it
            w = np.linspace(-1, 1, grid_count(41, 21))
            ring = S.P(np.stack([np.full(len(w), pf.s0), w], 1))
            end = planar_cap(ring[:-1] if np.linalg.norm(ring[0] - ring[-1]) < 1e-6 else ring, -self.e_span)
            hung = next((r[4] for r in reg if r[0] <= pf.s0 + 1e-6 and r[4]["type"] == "plain"), None)
            if hung is not None:                                                        # a surface hinged down to the root: the end face runs from its cove forward
                w = np.linspace(-np.sqrt(float(hung["lo"](pf.s0))), np.sqrt(float(hung["up"](pf.s0))), grid_count(41, 21))
                ring = np.vstack([S.P(np.stack([np.full(len(w), pf.s0), w], 1)), self._pt(pf.s0, self._cove_curve(hung)(self._section(pf.s0)))[::-1][1:-1]])
                end = planar_cap(ring, -self.e_span)
            out["ribs"] = Mesh.merge([out["ribs"], end])
        te = self._te_strip(S, s)
        if te is not None:
            keep = np.ones(len(te.F), bool)
            y = te.V[te.F].mean(1)[:, 1 if pf.axis == "y" else 2]
            for y0, y1, *_ in reg:
                keep &= ~((y > y0) & (y < y1))
            te = Mesh(te.V, te.F[keep], te.N)
            out["ribs"] = Mesh.merge([out["ribs"], te])
        return out

    @staticmethod
    def _near(g, f, P, uv, near=0.25):
        v = np.array(f(P), float)
        k = np.abs(v) < near
        if k.any():
            v[k] = g(P[k], uv[k])
        return v

    @staticmethod
    def _lines(base, lo, up):
        """Indices of the grid lines nearest to the lower edge -sqrt(lo) and the upper edge sqrt(up)."""
        i, j = int(np.argmin(np.abs(base + np.sqrt(lo)))), int(np.argmin(np.abs(base - np.sqrt(up))))
        return min(max(i, 1), len(base) - 2), min(max(j, 1), len(base) - 2)

    @staticmethod
    def _warp(base, lo, up, i, j):
        """w samples with the grid lines i and j exactly at the lower edge -sqrt(lo) and the upper edge sqrt(up)."""
        mid = len(base) // 2
        return np.interp(base, [-1.0, base[i], base[mid], base[j], 1.0], [-1.0, -np.sqrt(lo), 0.0, np.sqrt(up), 1.0])

    def _sweep(self, s, fn, hint):
        """Surface through a 2-D chord-unit curve fn(section) at every span of s, facing `hint`."""
        rows = [self._pt(q, fn(self._section(q))) for q in s]
        m = grid_surface(A(rows))
        return m if m.N.mean(0) @ A(hint, float) > 0 else m.flipped()

    def _pt(self, s, c):
        q = self._section(s)
        return q.point(c[:, 0], c[:, 1])

    def _rib(self, s, front, x_lo, x_up, sgn, x_end=1.0):
        """Flat section face at span s: front curve (lower end first) + the skins aft of its ends."""
        af = self.pf.airfoil(s)
        xu, xl = cos_pts(grid_count(14, 7), 0, 1) * (x_end - x_up) + x_up, (cos_pts(grid_count(14, 7), 0, 1) * (x_end - x_lo) + x_lo)[::-1]
        P = np.vstack([front, np.stack([xu, af.upper(xu)], 1), np.stack([xl, af.lower(xl)], 1)])
        k = np.r_[True, np.linalg.norm(np.diff(P, axis=0), axis=1) > 1e-6]
        P = P[k]
        if np.linalg.norm(P[0] - P[-1]) < 1e-6:
            P = P[:-1]
        return planar_cap(self._pt(s, P), sgn * self.e_span)

    def _face(self, s, x, hint, surf=None):
        """Ruled strip between the skins (of `surf`: a beaded one) at chord share x(s) along the spans s."""
        S, w = surf or self.surf, np.sqrt(np.asarray(law(x)(np.asarray(s, float)), float))
        a, b = S.P(np.stack([s, -w], 1)), S.P(np.stack([s, w], 1))
        m = grid_surface(np.stack([a, 0.5 * (a + b), b], 1))
        return m if m.N[:, 0].mean() * hint > 0 else m.flipped()

    def _ledge(self, x, fore, up=0.004):
        """The two walls of a horn's slot go `up` metres past the joint of the tip.  The end wall of the tip's half stands square to the fuselage, the slot's wall at one chord share: with sweep or incidence
        it stands up to 3 mm off that end wall and its back shows through the slit.  A lid and two cheeks make a solid ledge of what is past the joint.
        x = chord share of the wall (number or function of the span); fore: the body lies ahead of the wall (the fixed half), else behind it (the horn).  -> Mesh"""
        s1, d = self.pf.s1, 1.0 if fore else -1.0
        x = x if callable(x) else (lambda s, v=float(x): v)
        lo, hi = (A([self.surf.P(A([[s, sg * np.sqrt(float(x(s)))]]))[0] for s in (s1, s1 + up)]) for sg in (-1.0, 1.0))
        e = unit((hi[0] - lo[0])[None])[0]
        lo, hi = lo + 4e-4 * e, hi - 4e-4 * e                                                  # just inside the two skins
        edge = 0.5 * float(lo[0, 0] + hi[0, 0])                                              # where the tip's half ends (Wing._add_tip)
        far = d * (min(d * edge, float((d * A([lo, hi])[:, :, 0]).min())) - 0.001)            # 1 mm inside the body, behind everything that shows
        back = lambda q: A([far, q[1], q[2]])
        ends = [e * -1.0, e]
        out = [planar_cap(A([lo[1], hi[1], back(hi[1]), back(lo[1])]), self.e_span)]
        out += [planar_cap(A([q[0], q[1], back(q[1]), back(q[0])]), n) for q, n in zip((lo, hi), ends)]
        return Mesh.merge(out)

    def _end(self, s, x0, x1, sgn, surf=None, n=14):
        """Flat section face at span s between chord shares x0 and x1, its edges on the skins of `surf`."""
        S, w = surf or self.surf, np.sqrt(np.linspace(x0, x1, grid_count(n, 7)))
        lo, up = S.P(np.stack([np.full(len(w), s), -w], 1)), S.P(np.stack([np.full(len(w), s), w], 1))
        P = np.vstack([lo, up[::-1][1:] if np.linalg.norm(lo[-1] - up[-1]) < 1e-6 else up[::-1]])
        return planar_cap(P, sgn * self.e_span)

    def _cove_curve(self, m):
        """fn(section) -> the fixed side's cove curve (lower end first)."""
        def slot(sec):
            s, c = self._s_of(sec), sec.chord
            lids = [q for q in self._moving if q["type"] == "spoiler" and q["y0"] - 0.03 < s < q["y1"] + 0.03]
            deep = None if not lids else lambda x: np.max([np.where((x > float(q["xa"](s)) - 0.01 / c) & (x < float(q["xb"](s)) + 0.006 / c), 1.15 * SPOILER_PAN / c, 0.0) for q in lids], 0)
            over = None if not m["vane"] else (lambda x: self._vane_height(m, sec, x))
            return _slot_cove(sec.airfoil, float(m["lo"](s)), float(m["up"](s)), self._slot_nose(m, sec), 0.008 / c, 0.0008 / c, deep, over)

        def plain(sec):
            s = self._s_of(sec)
            h = _Hinge(sec.airfoil, float(m["xh"](s)))
            return h.cove(m["slot"] / sec.chord, float(m["up"](s)), float(m["lo"](s)), LIP / sec.chord)[::-1]
        return slot if m["type"] == "slot" else plain

    @staticmethod
    def _slot_edges(m, s, c):
        """Chord shares where a slotted flap's own skins begin: (upper, lower)."""
        lo = float(m["vane"][1]) if m["vane"] else float(m["lo"](s))
        return float(m["up"](s)) + 0.0060 / c, lo + 0.010 / c + (0.012 if m.get("nose") is None else m["nose"] / c)

    def _slot_nose(self, m, sec):
        """Nose curve of a slotted flap at a section, upper end first."""
        xu, xl = self._slot_edges(m, self._s_of(sec), sec.chord)
        return _slot_nose(sec.airfoil, xl, xu, 0.012 if m.get("nose") is None else m["nose"] / sec.chord, grid_count(26, 14))

    def _s_of(self, sec):
        return float(sec.le[1 if self.pf.axis == "y" else 2])

    def _walls(self, reg):
        """Coves and section faces of the fixed wing at its cut-outs."""
        cove, ribs = [], []
        for m in self._moving:
            if m["type"] == "spoiler":
                s = self._spans(m["y0"], m["y1"])
                cove += [self.patch(s, m["xa"], m["xb"], True, n=5, lift=-SPOILER_PAN), wall(self.patch(s, m["xa"], m["xb"], True, n=5), SPOILER_PAN, hole=True)]
                continue
            y0, y1 = m.get("c0", m["y0"]), m["y1"]
            horn = m["horn"]
            ye = float(horn["s"]) if horn else y1
            cove.append(self._sweep(self._spans(y0, ye, 0.12), self._cove_curve(m), (1.0, 0, 0)))
            others = [r for r in reg if r[4] is not m]
            open_ = lambda y, d: any(r[0] - 0.02 < y + d < r[1] + 0.02 for r in others)
            fn = self._cove_curve(m)
            for y, sg in ((y0, 1.0), (ye, -1.0)):
                if (y == y0 and (open_(y, -0.004) or y <= self.pf.s0 + 1e-6)) or (y == ye and not horn and (open_(y, 0.004) or m.get("tip"))):
                    d = -0.004 if y == y0 else 0.004                                    # the neighbour's cut-out goes on here; where this one reaches further forward the wall stands up to the neighbour's edge
                    for r in others:
                        if r[0] - 0.02 < y + d < r[1] + 0.02:
                            xe = min(float(r[2](y)), float(r[3](y)))
                            if xe > max(float(m["lo"](y)), float(m["up"](y))) + 0.01:
                                ribs.append(self._rib(y, fn(self._section(y)), float(m["lo"](y)), float(m["up"](y)), sg, xe))
                    continue
                if horn and y == ye:                                                   # inner face beside the horn: from the horn's nose to the cove
                    continue
                ribs.append(self._rib(y, fn(self._section(y)), float(m["lo"](y)), float(m["up"](y)), sg))
            if horn:
                xn = float(horn["x"])
                ribs.append(self._face(self._spans(ye, y1 + (0.004 if m["tip"] else 0.0), 0.12), xn, 1.0))         # 4 mm into the tip: no slit where the tip's own wall begins
                if m["tip"] and horn.get("lid"):
                    ribs.append(self._ledge(xn, True))
                af = self.pf.airfoil(ye)
                xl, xu = np.linspace(xn, float(m["lo"](ye)), 14), np.linspace(float(m["up"](ye)), xn, 14)
                P = np.vstack([np.stack([xl, af.lower(xl)], 1), fn(self._section(ye))[1:-1], np.stack([xu, af.upper(xu)], 1)])          # back to the cove, in which the nose beside the horn goes on
                ribs.append(planar_cap(self._pt(ye, P), self.e_span))
                if not m["tip"]:
                    x = np.linspace(xn, 1.0, 20)
                    P = np.vstack([np.stack([x, af.lower(x)], 1), np.stack([x, af.upper(x)], 1)[::-1][1:]])
                    ribs.append(planar_cap(self._pt(y1, P), -self.e_span))
        return (Mesh.merge(cove) if cove else None), (Mesh.merge(ribs) if ribs else None)

    def _chamfer(self, m, ya):
        """Chord share at which a surface with a chamfered inner end stops, as a function of the span (1 outboard of the chamfer), or None."""
        if not m.get("inner"):
            return None
        pf, (yt, d) = self.pf, m["inner"]
        a, b = float(pf.x_le(ya) + m["xh"](ya) * pf.chord(ya)) + d, float(pf.x_le(yt) + pf.chord(yt))
        return lambda s: np.clip((a + (b - a) * (np.asarray(s, float) - ya) / (yt - ya) - pf.x_le(s)) / pf.chord(s), 0.0, 1.0)

    def _bead(self, m, x0, x1, chamfer=None):
        """Surface of a moving part: the wing's, with beads if it is corrugated."""
        if not m["corr"]:
            return self.surf, 0.14
        c = dict(m["corr"])
        a, b = c.pop("x0", None), c.pop("x1", 0.985)
        lo = law(a, m["y0"], m["y1"]) if a is not None else (lambda s: np.maximum(x0(s), x1(s)) + 0.012)
        y0, y1 = m["y0"], m["y1"]
        S = corrugate(self.surf, c["pitch"], c["depth"], lo, law(b, y0, y1), c.get("along", "s"), c.get("width"))
        raw, plain = S.fn, self.surf.P
        e0, e1 = m["ends"]

        def fn(uv):                                                        # flat over the last 10 mm at both ends, where the end ribs are
            k = np.clip(np.minimum(uv[:, 0] - e0, e1 - uv[:, 0]) / 0.010, 0, 1)[:, None]
            if chamfer is not None:                                                    # and toward a chamfered end
                k = k * np.clip((chamfer(uv[:, 0]) - uv[:, 1] ** 2) * self.pf.chord(uv[:, 0]) / 0.030, 0, 1)[:, None]
            P = plain(uv)
            return P + k * (raw(uv) - P)
        S.fn = fn
        if c.get("width") and c.get("along", "s") == "s":                    # rows of points at the feet, the flanks and the crest of every ridge, none wasted on the flat skin
            pi, w = c["pitch"], c["width"]

            def rows(a_, b_):
                k = np.arange(np.floor(a_ / pi) - 1, np.ceil(b_ / pi) + 1)
                q = np.sort(np.r_[tuple((k + 0.5) * pi + f * w for f in ((-0.5, 0.0, 0.5) if fast() else (-0.5, -0.25, 0.0, 0.25, 0.5)))])
                q = q[(q > a_ + 0.002) & (q < b_ - 0.002)]
                return np.r_[a_, q, b_]
            return S, rows
        return S, c["pitch"] / (6 if fast() else 8)

    def _fill(self, m):
        """Geometry of a moving surface and its tabs."""
        p, mat, g = m["part"], self.material, m["gap"]
        y0, y1 = m["y0"], m["y1"]
        if m["type"] == "spoiler":
            s = self._spans(y0 + g, y1 - g)
            top = self.patch(s, lambda q: m["xa"](q) + 0.003, lambda q: m["xb"](q) - 0.003, True, n=7)
            under = Mesh(top.V - 0.005 * top.N, top.F, top.N).flipped()
            p.add(top, mat).add(under, mat).add(wall(top, 0.005), mat)
            return
        tip = bool(m.get("tip")) and self._tipsurf is not None
        s0_, s1_ = m.get("slip", (0.0, 0.0))
        ya, yb = y0 + g + s0_, y1 if tip else y1 - g - s1_
        chord = self.pf.chord
        if m["type"] == "slot":
            pick = lambda k: (lambda s: np.array([self._slot_edges(m, v, float(chord(v)))[k] for v in np.ravel(s)]).reshape(np.shape(s)))
            fu, fl_ = pick(0), pick(1)
            nose = lambda sec: self._slot_nose(m, sec)[::-1]
        else:
            fu, fl_ = m["mu"], m["ml"]

            def nose(sec):                                                              # it ends on the front edges of the skins themselves: the tangent points are found on a raster (0.7 mm on a chord of 1.5 m), theirs are fair lines
                s, af = self._s_of(sec), sec.airfoil
                P = _Hinge(af, float(m["xh"](s))).nose(grid_count(17, 9))[::-1]
                xl, xu = float(fl_(s)), float(fu(s))
                P[0], P[-1] = (xl, float(af.lower(xl))), (xu, float(af.upper(xu)))
                return P
        horn = m["horn"]
        yh = float(horn["s"]) + g if horn else yb
        m["ends"], chamfer = (ya, yh), self._chamfer(m, ya)
        S, step = self._bead(m, fu, fl_, chamfer)
        # chord samples common to all pieces, so that neighbours share their corners
        xt = [float(t["xt"](0.5 * (t["y0"] + t["y1"]))) for t in m["tabs"]]
        x_front = max(float(np.max(fu(A([ya, yh])))), float(np.max(fl_(A([ya, yh])))))
        inner = np.unique(np.r_[x_front + (1 - x_front) * cos_pts(grid_count(11 if m["corr"] else 9, 5), 0, 1)[1:-1], xt])

        def strip(a, b, x0u, x0l, x1, flat=False):
            if b - a < 0.004:
                return
            Q, st = (self.surf, 0.14) if flat else (S, step)
            s = self._spans(a, b, st)
            lim = lambda v: inner[(inner > max(float(np.max(x0u(s))), float(np.max(x0l(s)))) + 1e-4) & (inner < v - 1e-4)]
            xs = lim(float(np.max(law(x1, a, b)(s))))
            p.add(self.patch(s, x0u, x1, True, surf=Q, xs=xs), mat)
            p.add(self.patch(s, x0l, x1, False, surf=Q, xs=xs), mat)
        spans, q = [], ya
        if chamfer:
            yt = m["inner"][0]
            if any(t["y0"] < yt - 1e-6 for t in m["tabs"]):
                raise ValueError(f"{p.id}: a tab begins inboard of the chamfered end (span {yt:.3f} m at the trailing edge)")
            strip(ya, yt, fu, fl_, chamfer)
            face = self._face(self._spans(ya, yt, step), chamfer, 1.0, S)
            e = face.V[face.F]
            p.add(Mesh(face.V, face.F[np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) > 1e-10], face.N), mat)
            q = yt
        for t in sorted(m["tabs"], key=lambda t: t["y0"]):
            spans += [(q, t["y0"], None), (t["y0"], t["y1"], t)]
            q = t["y1"]
        spans.append((q, yh, None))
        for a, b, t in spans:
            strip(a, b, fu, fl_, t["xt"] if t else 1.0)
            if t:
                p.add(self._face(self._spans(a, b, step), t["xt"], 1.0, S), mat)
                for y, sg in ((a, 1.0), (b, -1.0)):
                    if (sg > 0 and y - ya > 0.004) or (sg < 0 and yh - y > 0.004):
                        p.add(self._end(y, float(t["xt"](y)), 1.0, sg, S, 11), mat)
                self._fill_tab(t)
        sn, L = self._spans(ya, yh, 0.12), self.pf.smooth
        if m["corr"] and L > 0:                                                        # beaded skins have a row at every ridge: where a break of the planform is rounded off the nose has to follow (slit of 1 mm otherwise)
            near = (self.pf.rows[1:-1, :1] + L * np.linspace(-1, 1, grid_count(9, 5))).ravel()
            sn = np.unique(np.r_[sn, near[(near > ya + 0.006) & (near < yh - 0.006)]])
        p.add(self._sweep(sn, nose, (-1.0, 0, 0)), mat)
        x_in = [t for t in m["tabs"] if t["y0"] - ya <= 0.004], [t for t in m["tabs"] if yh - t["y1"] <= 0.004]
        for y, sg, near in ((ya, -1.0, x_in[0]), (yh, 1.0, x_in[1])):
            if (y == yh and horn) or (y == yb and tip and not horn):
                continue
            sec = self._section(y)
            p.add(self._rib(y, nose(sec), float(fl_(y)), float(fu(y)), sg, float(near[0]["xt"](y)) if near else float(chamfer(y)) if chamfer and y == ya else 1.0), mat)
        if horn:
            xn = float(horn["x"])
            fh = lambda s: xn + g / chord(s)
            h_in = np.unique(np.r_[xn + (1 - xn) * cos_pts(grid_count(17, 9), 0, 1)[1:-1]])
            s = self._spans(yh, yb, 0.10)
            for up in (True, False):
                p.add(self.patch(s, fh, 1.0, up, xs=h_in[h_in > float(np.max(fh(s))) + 1e-3]), mat)
            p.add(self._face(self._spans(yh, yb + (0.004 if tip else 0.0), 0.10), fh, -1.0), mat)
            if tip and horn.get("lid"):
                p.add(self._ledge(fh, False), mat)
            x, af = np.linspace(float(fh(yh)), max(float(fu(yh)), float(fl_(yh))), 14), self.pf.airfoil(yh)
            p.add(planar_cap(self._pt(yh, np.vstack([np.stack([x, af.lower(x)], 1), np.stack([x, af.upper(x)], 1)[::-1]])), -self.e_span), mat)
            if not tip:
                x, af = np.linspace(float(fh(yb)), 1.0, 22), self.pf.airfoil(yb)
                p.add(planar_cap(self._pt(yb, np.vstack([np.stack([x, af.lower(x)], 1), np.stack([x, af.upper(x)], 1)[::-1][1:]])), self.e_span), mat)
        te = self._te_strip(self.surf, self._spans(yt if chamfer else ya, yb))
        if te is not None:
            p.add(te, mat)
        if m["vane"] if m["type"] == "slot" else None:
            self._extra.take(self._vane(m))
        for t in m["tracks"]:
            if isinstance(t, dict) and "depth" not in t:
                self._tracks.take(self._track(m, **t))
                continue
            if isinstance(t, dict):
                q = dict(t)
                y_, droop = q.pop("y"), q.pop("droop", None)
                if droop is not None:
                    q.setdefault("lid", float(m["lo"](y_)) - 0.004 / float(chord(y_)))
                fixed, moving = canoe(self, y_, **q)
                if droop is not None:
                    if not q.get("split"):
                        raise ValueError("tracks: droop needs split= (where the tail begins)")
                    self._tails.append(self._fairing_tail(m, y_, droop, q["split"], moving, len(self._tails) + 1))
                    moving = Bag()
            else:
                lo, (xh, dh) = float(m["lo"](t)), m["hinge"]                       # a plate on the wing and one beside it on the flap, joined by the hinge bolt
                fixed = hinge_bracket(self, float(t), lo - 0.085, lo - 0.010, -dh, xm=xh, bolt=False)
                moving = hinge_bracket(self, float(t) + 0.011, lo + 0.025, builtins.min(lo + 0.15, 0.97), -dh, xm=xh)
            self._extra.take(fixed)
            p.take(moving)
        self._slant(m, p)

    def _slant(self, m, part):
        """horn slant: everything near the inner edge of a horn slides along the skin, by `slant` at the horn's front, by nothing at the hinge; surface and fixed part alike, so the slot keeps its width."""
        L = float((m["horn"] or {}).get("slant") or 0.0)
        if not L:
            return
        pf, s0, xn = self.pf, float(m["horn"]["s"]), float(m["horn"]["x"])
        xh, w = min(float(m["lo"](s0)), float(m["up"](s0))), max(3.2 * abs(L), 0.06)
        k, t = (1, 2) if pf.axis == "y" else (2, 1)

        def shift(x, s):
            xc = (x - pf.x_le(s)) / pf.chord(s)
            fade = np.clip((xn - 0.02 - xc) / 0.10, 0, 1)
            return L * np.clip((xh - xc) / (xh - xn), 0, 1) * (1 - fade * fade * (3 - 2 * fade)) * (0.5 + 0.5 * np.cos(np.pi * np.clip((s - s0) / w, -1, 1)))
        out = []
        for me, mat in part.meshes:
            x, s = me.V[:, 0], np.clip(me.V[:, k], pf.s0, pf.s1)
            d = shift(x, s)
            if not np.any(np.abs(d) > 1e-7):
                out.append((me, mat))
                continue
            s1, V, N, e = np.clip(s + d, pf.s0, pf.s1), me.V.copy(), me.N.copy(), 1e-5
            r = np.asarray(pf.chord(s1)) / np.asarray(pf.chord(s))
            xc = (x - pf.x_le(s)) / pf.chord(s)
            a, b = pf.point(s, xc, 0 * xc), pf.point(s1, xc, 0 * xc)
            V += b - a
            V[:, t] += (me.V[:, t] - a[:, t]) * (r - 1)
            ds, dx = (shift(x, s + e) - shift(x, s - e)) / (2 * e), (shift(x + e, s) - shift(x - e, s)) / (2 * e)
            N[:, k] = N[:, k] / (1 + ds)
            N[:, 0] -= dx * N[:, k]
            out.append((Mesh(V, me.F, N / np.linalg.norm(N, axis=1, keepdims=True), me.UV), mat))
        part.meshes[:] = out

    def _track(self, m, y, reach=0.028, t=0.004):
        """Track plate of a slotted flap: upright in the cove at span y, from its front wall along under the shroud to `reach` metres behind the lip, a dark slot and two rollers on each face.  -> Bag"""
        sec = self._section(y)
        c, lo, lip = sec.chord, float(m["lo"](y)), float(m["up"](y))
        up = lambda x: np.asarray(sec.airfoil.upper(x), float)
        H = float(sec.airfoil.thickness(lo)) * c
        at = lambda x, deep: np.stack([np.asarray(x, float), up(np.asarray(x, float)) - np.asarray(deep, float) / c], -1)         # chord shares, metres below the upper skin
        a, b, e = lo + 0.004 / c, lip - 0.003 / c, lip + reach / c
        h = min(0.022, 0.24 * H)                                                 # half the plate's depth at its rear end, where the nose of the lowered flap sits
        q = np.linspace(0.5, -0.5, 7) * np.pi
        tip = np.stack([e + (h * np.cos(q) - h) / c, np.full(7, float(up(e)) - 1.5 * h / c) + h * np.sin(q) / c], 1)
        P = np.vstack([at(np.linspace(a, b, 6), 0.0014), tip, at([lo + 0.45 * (e - lo), a], [3.0 * h, min(3.6 * h, 0.80 * H)])])
        ring, n = self._pt(y, P), self.e_span
        out = Bag([(planar_cap(ring + 0.5 * t * n, n), self.material), (planar_cap(ring - 0.5 * t * n, -n), self.material)])
        R = np.vstack([ring, ring[:1]])
        g = grid_surface(np.stack([R - 0.5 * t * n, R + 0.5 * t * n], 1))
        g = g if np.sum((g.V - ring.mean(0)) * g.N) > 0 else g.flipped()
        out.add(Mesh(g.V[g.F].reshape(-1, 3), np.arange(3 * g.nf).reshape(-1, 3)), self.material)
        x = np.linspace(a + 0.018 / c, e - 1.1 * h / c, 6)
        mid = np.interp(x, [a, e], [1.9 * h, 1.5 * h])
        for sg in (1.0, -1.0):
            A_, B_ = self._pt(y, at(x, mid - 0.0045)) + sg * (0.5 * t + 0.0006) * n, self._pt(y, at(x, mid + 0.0045)) + sg * (0.5 * t + 0.0006) * n
            s = grid_surface(np.stack([A_, B_], 1))
            out.add(s if s.N.mean(0) @ n * sg > 0 else s.flipped(), "black")
            for k in (3, 5):
                p = 0.5 * (A_[k] + B_[k])
                out.add(cylinder(p - sg * 0.002 * n, p + sg * 0.006 * n, 0.0085, n=14), "steel_dark")
        return out

    def _fill_tab(self, t):
        g, mat, p = t["gap"], self.material, t["part"]
        ya, yb, chord = t["y0"] + g, t["y1"] - g, self.pf.chord
        fx = lambda s: t["xt"](s) + g / chord(s)
        s = self._spans(ya, yb)
        lim = float(np.max(fx(s)))

        def nose(sec):
            x = float(fx(self._s_of(sec)))
            r = 0.5 * float(sec.airfoil.upper(x) - sec.airfoil.lower(x))
            z, th = float(sec.airfoil.camber(x)), np.linspace(1.5 * np.pi, 0.5 * np.pi, 9)
            return np.stack([x + min(0.5 * r, 0.7 * g / sec.chord) * np.cos(th), z + r * np.sin(th)], 1)          # it stays ahead of its gap, clear of the parent's face
        xs = lim + (1 - lim) * A([0.25, 0.5, 0.75])
        for up in (True, False):
            p.add(self.patch(s, fx, 1.0, up, xs=xs), mat)
        p.add(self._sweep(s, nose, (-1.0, 0, 0)), mat)
        for y, sg in ((ya, -1.0), (yb, 1.0)):
            p.add(self._rib(y, nose(self._section(y)), float(fx(y)), float(fx(y)), sg), mat)

    @staticmethod
    def _vane_height(m, sec, x):
        """Height of the vane above the lower skin at chord shares x (chord units)."""
        x0, x1 = float(m["vane"][0]) + 0.006 / sec.chord, float(m["vane"][1])
        u = np.clip((np.asarray(x, float) - x0) / (x1 - x0), 0, 1)
        return 0.30 * float(sec.airfoil.thickness(0.5 * (x0 + x1))) * np.sqrt(u) * (1 - u) ** 0.8 * 1.75

    def _vane(self, m):
        """Fixed fore vane of a double-slotted flap: it closes the lower skin between chord shares x0 and x1, the slot runs over it."""
        x0, x1 = (float(v) for v in m["vane"])
        u = 0.5 * (1 - np.cos(np.linspace(0, np.pi, 15)))
        rows = []
        for q in self._spans(m["y0"] + 0.008, m["y1"] - 0.008):
            sec = self._section(q)
            x = x0 + 0.006 / sec.chord + (x1 - x0 - 0.006 / sec.chord) * u
            lo = sec.airfoil.lower(x)
            up = lo + self._vane_height(m, sec, x)
            rows.append(sec.point(np.r_[x, x[::-1][1:-1]], np.r_[lo, up[::-1][1:-1]]))
        R = A(rows)
        g = grid_surface(R, close_v=True)
        g = g if np.sum((R - R.mean(1)[:, None]).reshape(-1, 3) * g.N) > 0 else g.flipped()
        return Bag([(g, self.material), (planar_cap(R[0], -self.e_span), self.material), (planar_cap(R[-1], self.e_span), self.material)])

    def build(self, step=0.26, around=97):
        """Everything registered -> [Part <name>_R (skins, coves, ribs, tip, root fairing, bands), then the moving parts, tabs after their surface]."""
        if self._built is not None:
            return list(self._built)
        from .assemble import new_part
        pid = {"wing": "wing_R"}.get(self.name, self.name)
        w = new_part(pid, self._trim)
        for m in self._moving:
            self._fill(m)
        mats = {}
        holes = {o.name: (mat, d) for o, mat, d in self._holes}
        for k, me in self.skin(step=step, around=around).items():
            if me is None:
                continue
            if k in holes:
                mat, d = holes[k]
                if mat:
                    mats.setdefault(mat, []).append(me)
                elif mat is None and d:
                    mats.setdefault("gear_bay", []).append(wall(me, d, hole=True))
            else:
                mats.setdefault(self.material if k in ("skin", "cove", "ribs") else k, []).append(me)
        for mat, ms in mats.items():
            for me in ms:
                w.add(me, mat)
        self._add_tip(w)
        w.take(self._extra, self._fair_bag)
        parts = [w]
        for m in self._moving:
            parts.append(m["part"])
            parts += [t["part"] for t in m["tabs"]]
        parts += self._tails
        if self._tracks.meshes:
            flap = next(m["part"].id for m in self._moving if m["type"] == "slot")
            parts.append(new_part(self._id("details_tracks"), detail=True, info={"carries": flap}).take(self._tracks))
        for m in self._moving:
            if m["horn"]:
                self._slant(m, w)
        if self._whole:
            b = Bag(w.meshes)
            b.anchors = dict(w.info.get("light_anchors", {}))
            w.take(b.mirrored())
        for f in self._late:
            f()
        self._built = parts
        return list(parts)

    def _add_tip(self, w):
        """The tip goes to the fixed part; what lies behind the nose of a surface that ends at the last station goes with that surface."""
        if self._tip is None:
            return
        rec = [m for m in self._moving if m.get("tip")]
        if not rec or self._tipsurf is None:
            w.take(self._tip)
            return
        m = rec[0]
        T, s1 = self._tipsurf[0], self.pf.s1
        xn = float(m["horn"]["x"]) if m["horn"] else 0.5 * (float(m["mu"](s1)) + float(m["ml"](s1)))
        P0 = self._section(s1).point(A(xn), A(0.0))[0]
        g, room = m["gap"], m.get("tip_room", 0.0)                                      # room (m): the fixed half of the tip ends so much further forward, for a surface that turns far (set on _record())
        b = Bag()
        b.anchors = dict(self._tip.anchors)
        for me, mat in self._tip.meshes:
            if mat != self.material or me.UV is None:
                b.add(me, mat)
                continue
            f = T.metric(lambda P: P[:, 0] - P0)
            q = refine(T, me, [(f, 0.012), (lambda P, uv: f(P, uv) - g, 0.012)], levels=4)
            fore, aft = cut(T, q, f)
            if room:
                fore, _ = cut(T, refine(T, fore, [(lambda P, uv: f(P, uv) + room, 0.012)], levels=4), lambda P, uv: f(P, uv) + room)
            b.add(fore, mat)
            if aft is not None:
                _, aft = cut(T, aft, lambda P, uv: f(P, uv) - g)
            behind = Bag([(aft, mat)])
            for piece, x, sg, dst in ((fore, P0 - room, 1.0, b), (aft, P0 + g, -1.0, behind)):
                if piece is None:
                    continue
                v = piece.V[np.abs(piece.V[:, 0] - x) < 1.5e-4]
                if len(v) < 4:
                    continue
                k = 2 if self.pf.axis == "y" else 1
                span, up = v[:, 1 if self.pf.axis == "y" else 2], v[:, k]
                c = A([span.min(), 0.5 * (up.min() + up.max())])
                o = np.argsort(np.arctan2(up - c[1], span - c[0] + 1e-6))
                v = v[o]
                v = v[np.r_[True, np.linalg.norm(np.diff(v, axis=0), axis=1) > 2e-4]]
                if len(v) > 3:
                    dst.add(planar_cap(v, (sg, 0, 0)), mat)
            m["part"].take(behind)
            self._tip_aft += behind.meshes
        w.take(b)

    # ---------------------------------------------------------------- surface lines
    def free_runs(self, s, w, margin=0.012, least=0.05):
        """Splits a line of surface parameters (s, w) into the runs that lie on the fixed skin: outside the body and its fairing and outside every cut-out by `margin` (m), runs shorter than
        `least` dropped.  -> [(n, 2)]"""
        uv = np.stack(np.broadcast_arrays(np.asarray(s, float), np.asarray(w, float)), 1)
        P = self.surf.P(uv)
        ok = np.ones(len(uv), bool)
        c = self.pf.chord(uv[:, 0])
        for y0, y1, lo, up, _ in self._regions():
            ok &= ~((uv[:, 0] > y0 - margin) & (uv[:, 0] < y1 + margin) & (uv[:, 1] ** 2 * c > np.where(uv[:, 1] >= 0, up(uv[:, 0]), lo(uv[:, 0])) * c - margin))
        for o, _, _ in self._holes:
            ok &= o.g(P, uv) > margin
        for _, g, _, _ in self._bands:
            ok &= g(P, uv) > margin
        if self.body is not None:
            ok &= self.body.implicit(P) > margin
            if self._fair is not None and self._fair["surf"] is not None:
                f = self._fair
                near = np.interp(uv[:, 1], f["w"], f["foot_s"], left=-1e9, right=-1e9)
                ok &= uv[:, 0] > near + 0.004
        out, i = [], 0
        while i < len(uv):
            if ok[i]:
                j = i
                while j + 1 < len(uv) and ok[j + 1]:
                    j += 1
                if j > i and np.linalg.norm(np.diff(P[i:j + 1], axis=0), axis=1).sum() > least:
                    out.append(uv[i:j + 1])
                i = j + 1
            else:
                i += 1
        return out

    def seams(self, ribs=(), spars=(), rivets=False, upper=True, lower=True):
        """Panel lines of a sheet-metal wing at these spans (ribs) and chord shares (spars); rivets = True adds a rivet row along each (details.rivets), 'only' the rivets without the seams.
        Drawn on the fixed skin only.  -> Bag ('seam', 'rivet_row_*')"""
        from . import details
        b, spanwise = Bag(), "y" if self.pf.axis == "y" else "z"
        lines = []
        for g in ([1.0] if upper else []) + ([-1.0] if lower else []):
            for y in ribs:
                lines.append((np.full(400, float(y)), g * np.linspace(0.0, 0.997, 400), "x"))
            for x in spars:
                f = law(x, self.pf.s0, self.pf.s1)
                s = np.linspace(self.pf.s0, self.pf.s1, 600)
                lines.append((s, g * np.sqrt(f(s)), spanwise))
        for s, w, ax in lines:
            for uv in self.free_runs(s, w):
                if rivets != "only":
                    if ax == "x":                                                # fine steps round the leading edge, long ones on the flat rest
                        k = np.abs(uv[:, 1]) < 0.30
                        n = int(k.sum())
                        for piece, st in ((uv[:n + 1], 0.004), (uv[max(n, 0):], 0.045)):
                            if len(piece) > 2 and np.ptp(piece[:, 1]) > 1e-3:
                                b.take(details.seam(self.surf, piece, step=st))
                    else:
                        b.take(details.seam(self.surf, uv, step=0.10))
                if rivets:
                    k = 0.011
                    off = uv.copy()                                              # the row runs beside the joint
                    if ax == "x":
                        off[:, 0] += k
                    else:
                        c = self.pf.chord(uv[:, 0])
                        off[:, 1] = np.sign(uv[:, 1]) * np.sqrt(np.clip(uv[:, 1] ** 2 - k / c, 1e-4, 1))
                    b.take(details.rivets(self.surf, off, axis=ax, step=0.02 if ax == "x" else 0.10))
        return b


def winglet(planform, height, cant, sweep, blend, tip_chord=None, toe=0.0, airfoil=None, cap=0.03):
    """Winglet that grows out of the last station of a planform: height (m) above the tip, cant (deg from vertical, + outward), sweep (deg, leading edge), blend = radius
    of the bend (m), tip_chord (m), toe (deg, + = leading edge outward).  -> Bag (right side, livery_plan inside the bend, livery_side above it)"""
    pf, s1 = planform, planform.s1
    c1, af = float(pf.chord(s1)), pf.airfoil(s1)
    ds = 0.05
    f0 = np.arctan2(float(pf.h(s1) - pf.h(s1 - ds)), ds)                          # dihedral at the tip
    f1 = np.radians(90.0 - cant)
    R = float(blend)
    rise = R * (np.cos(f0) - np.cos(f1))
    if rise > 0.92 * height:
        R *= 0.92 * height / rise
        rise = 0.92 * height
    La = R * (f1 - f0)
    Ls = (height - rise) / np.sin(f1)
    L = La + Ls
    ct = float(tip_chord or 0.45 * c1)
    le0 = float(pf.x_le(s1) - pf.x_le(s1 - ds)) / ds
    t1 = np.tan(np.radians(sweep))
    tw0 = np.radians(float(pf.twist(s1)))
    af1 = airfoil or af
    q = np.linspace(0, L, 1200)
    phi = np.where(q < La, f0 + q / max(R, 1e-9), f1)
    st = lambda u: u * u * (3 - 2 * u)
    slope = le0 + (t1 - le0) * st(np.clip(q / max(La, 0.25 * L), 0, 1))
    dq = q[1] - q[0]
    integ = lambda f: np.r_[0, np.cumsum(0.5 * (f[1:] + f[:-1]) * dq)]
    X, Y, Z = pf.x_le(s1) + integ(slope), s1 + integ(np.cos(phi)), pf.h(s1) + integ(np.sin(phi))
    dc0 = float(pf.chord(s1) - pf.chord(s1 - ds)) / ds
    u_ = q / L
    C = c1 + dc0 * q * (1 - u_) ** 2 + (ct - c1) * st(u_) ** 0.9 * 1.0

    def fn(uv):
        l_, w = np.clip(uv[:, 0], 0, L), np.clip(uv[:, 1], -1, 1)
        x = w * w
        e = np.clip((l_ - (L - cap)) / cap, 0, 1)
        k = np.sqrt(np.maximum(1 - e * e, 0.0))
        c0 = np.interp(l_, q, C)
        le = np.interp(l_, q, X) + 0.30 * ct * (1 - np.sqrt(np.maximum(1 - np.clip((l_ - (L - 0.28 * ct)) / (0.28 * ct), 0, 1) ** 2.4, 0.0)))
        c = c0 - (le - np.interp(l_, q, X))
        ph = np.interp(l_, q, phi) - f0 * (1 - st(np.clip(l_ / max(La, 0.05), 0, 1)))          # the wing's last section stands upright, whatever the dihedral
        b = np.clip(l_ / L, 0, 1)
        cam, th = (1 - b) * af._c(x) + b * af1._c(x), ((1 - b) * af._t(x) + b * af1._t(x)) * (1 - 0.12 * b)
        z = (cam + np.where(w >= 0, 1.0, -1.0) * th * k) * c
        tw = tw0 * (1 - b) - np.radians(toe) * b
        u = x * c - pf.ref * c
        cs, sn = np.cos(tw), np.sin(tw)
        dx, dz = pf.ref * c + u * cs + z * sn, z * cs - u * sn
        return np.stack([le + dx, np.interp(l_, q, Y) - dz * np.sin(ph), np.interp(l_, q, Z) + dz * np.cos(ph)], -1)
    S = Surf(fn, du=6e-4, dv=2e-4, ulim=(0, L), vlim=(-1, 1))
    n = S.N(A([[0.01, 0.6]]))[0]
    if n[2] < 0:
        S.sign = -1.0
    ls = np.unique(np.r_[np.linspace(0, La, grid_count(15, 7)), np.linspace(La, L - cap, grid_count(12, 5)), L - cap * (1 - np.sin(np.linspace(0, np.pi / 2, grid_count(9, 5))))])
    m = S.grid(ls, np.linspace(-1, 1, grid_count(73, 37)))
    low, high = cut(S, m, lambda P, uv: uv[:, 0] - 0.75 * La)
    b = Bag([(low, "livery_plan"), (high, "livery_side")])
    b.surf = S
    return b


def canoe(wing, y, x0, x1, depth, half, split=None, lid=None):
    """Flap-track fairing under the wing at span y from chord share x0 to x1: depth and half width (m), deepest at 60 %, pointed aft; split = chord share where the
    moving tail begins (None = all fixed); lid = chord share from which the top of the fixed half stays 3 mm under the lower skin, clear of a flap's nose.  -> (fixed Bag, moving Bag)"""
    sec = wing.pf.section(y)
    c = sec.chord
    lim = 0.999

    def fn(uv):
        t, a = np.clip(uv[:, 0], 0, 1), 2 * np.pi * uv[:, 1]
        sh = t ** 0.72 * (1 - t) ** 0.98 / 0.5113
        x = x0 + (x1 - x0) * t
        q = np.clip(x, 0, lim)
        base = sec.point(q, sec.airfoil.lower(q)) + ((x - q) * c)[:, None] * A([1.0, 0, 0])
        lat, down = half * sh * np.sin(a), np.where(np.cos(a) > 0, depth, 0.25 * depth) * sh * np.cos(a)
        return base + lat[:, None] * wing.e_span - (down - 0.10 * depth * sh)[:, None] * wing.e_up

    def under(uv):
        P = fn(uv)
        x = np.clip(x0 + (x1 - x0) * np.clip(uv[:, 0], 0, 1), 0, lim)
        top = sec.point(x, sec.airfoil.lower(x)) @ wing.e_up - 0.003
        h = P @ wing.e_up
        r = np.clip((x - lid) * c / 0.02 + 1.0, 0, 1)                                       # over 2 cm ahead of the lid
        return P - (np.maximum(h - top, 0) * r)[:, None] * wing.e_up
    S = Surf(fn, du=5e-4, dv=1e-3, ulim=(0, 1))
    if S.N(A([[0.6, 0.0]]))[0] @ wing.e_up > 0:
        S.sign = -1.0
    m = S.grid(np.linspace(0, 1, grid_count(29, 13)) ** 1.5, np.linspace(0, 1, grid_count(29, 13)))                # dense at the blunt nose
    if split is None:
        return Bag([(m, wing.material)]), Bag()
    ts = (split - x0) / (x1 - x0)
    d = 0.003 / ((x1 - x0) * c)
    fore, aft = cut(S, m, lambda P, uv: uv[:, 0] - ts)
    if aft is not None:
        _, aft = cut(S, aft, lambda P, uv: uv[:, 0] - ts - d)
    v = np.linspace(0, 1, 28, endpoint=False)
    cap = lambda t, sg, S=S: planar_cap(S.P(np.stack([np.full(28, t), v], 1)), (sg, 0, 0))
    front = S
    if lid is not None:
        front = Surf(under, sign=S.sign, du=5e-4, dv=1e-3, ulim=(0, 1))
        tl = (float(lid) - x0) / (x1 - x0)
        m = front.grid(np.unique(np.r_[np.linspace(0, 1, grid_count(29, 13)) ** 1.5 * ts, [max(tl - 0.02 / ((x1 - x0) * c), 0.0), tl]]), np.linspace(0, 1, grid_count(41, 21)))
        fore = cut(front, m, lambda P, uv: uv[:, 0] - ts)[0] or m
    return Bag([(fore, wing.material), (cap(ts, 1.0, front), wing.material)]), Bag([(aft, wing.material), (cap(ts + d, -1.0), wing.material)])


def hinge_bracket(wing, y, x0, x1, depth, t=0.004, xm=None, bolt=True):
    """Flat triangular hinge plate under the wing (chord shares x0..x1, depth m, thickness t); xm = chord share of its lowest point, where the bolt is.  -> Bag"""
    sec = wing.pf.section(y)
    x = np.linspace(x0, x1, 9)
    top = sec.point(x, sec.airfoil.lower(x)) + 0.004 * wing.e_up
    xm = x0 + 0.52 * (x1 - x0) if xm is None else float(xm)
    low = sec.point(A(xm), A(float(sec.airfoil.lower(xm)))) - depth * wing.e_up
    r = min(0.22 * depth, 0.011)
    a = np.linspace(0, np.pi, 9)
    arc = low + (r * np.cos(a))[:, None] * A([-1.0, 0, 0]) + (r * (1 - np.sin(a)))[:, None] * wing.e_up
    ring = np.vstack([top[::-1], arc])
    e = wing.e_span * 0.5 * t
    b = Bag([(planar_cap(ring + e, wing.e_span), wing.material), (planar_cap(ring - e, -wing.e_span), wing.material)])
    g = grid_surface(np.stack([np.vstack([ring, ring[:1]]) - e, np.vstack([ring, ring[:1]]) + e], 1))
    if np.mean(np.sum(g.N * (g.V - ring.mean(0)), 1)) < 0:
        g = g.flipped()
    b.add(Mesh(g.V[g.F].reshape(-1, 3), np.arange(3 * g.nf).reshape(-1, 3)), wing.material)
    if bolt:
        b.add(cylinder(low + r * wing.e_up - 2.2 * e, low + r * wing.e_up + 2.2 * e, 0.006, n=12), "steel_dark")
    return b

