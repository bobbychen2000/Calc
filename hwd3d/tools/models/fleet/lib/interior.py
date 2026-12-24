"""
What shows through the glass (package A2; seed: sf50_interior.py:20-90).  LEVEL axes, x of a seat = front edge of its cushion.  Few triangles (design 4.3: 20,000 a single, 15,000 a jet,
25,000 a helicopter, 1,500 a seat).  Parts: 'cockpit_interior' (panel, glareshield, controls, crew seats), 'cabin_seats', 'cabin_lining'; the group 'Interior' switches on the baked window light.

Everything faces forward (-x); turn a Bag with .moved(rotation_about((0, 0, 1), pi, p)) for a seat that faces aft.
"""
from __future__ import annotations
import numpy as np

from .kernel import Bag, Mesh, box, fast, grid_count, planar_cap
from .body import refine
from .surf import Surf, cut, unit
from .details import A, _grid, bent_path, fan, plate, rbox, rev, rod, surface, tube


# ------------------------------------------------------------------------------------------------ seats
def _pad(yn, half, loop, shape):
    """Upholstery: a closed loop (m, 2) of (a, b) in the seat's side view, swept across; half(b) = half width there, shape(yn, a, b) -> (a, b) moulds it.  -> grid (len(yn), m, 3) of (a, y, b)"""
    P = []
    for y in yn:
        w = np.sqrt(max(1 - abs(y) ** 9, 0.0)) if abs(y) < 1 else 0.0                      # the sides round off
        c = loop.mean(0)
        q = c + (loop - c) * (0.80 + 0.20 * w)
        a, b = shape(y, q[:, 0], q[:, 1])
        P.append(np.stack([a, y * half(b), b], 1))
    return A(P)


def _back(p, w, h, recline, yn, places, material, shell, top=0.62):
    """Seat back from the pivot p (its foot, middle of the thickness), h high.  -> Bag"""
    n = 9
    t = np.linspace(0, 1, n)
    front = np.stack([-0.055 - 0.018 * np.sin(np.pi * np.clip(t / 0.55, 0, 1)) + 0.020 * t ** 2, h * t], 1)                    # lumbar swell, thinner on top
    rear = np.stack([0.050 - 0.026 * t[::-1] ** 1.5, h * t[::-1]], 1)
    cap = np.stack([[-0.018, 1.022 * h], [0.012, 1.020 * h]], 0) * [1, 1]
    loop = np.vstack([front, cap, rear, [[0.0, -0.012]]])
    half = lambda b: 0.5 * w * (1 - (1 - top) * np.clip(b / h - 0.45, 0, 1) ** 2 / 0.3025 if places == 1 else 1 - 0.0 * b)

    def shape(y, a, b):
        s = np.abs(y * places - np.round((y * places - (places - 1) % 2) / 2) * 2 - (places - 1) % 2) if places > 1 else abs(y)           # 0 middle of a place .. 1 its edge
        k = np.clip((s - 0.55) / 0.35, 0, 1)
        k = k * k * (3 - 2 * k)
        fr = np.clip(-a / 0.05, 0, 1)
        wing = 0.034 if places == 1 else 0.016
        return a - fr * wing * k * np.sin(np.pi * np.clip(b / h, 0, 1)) ** 0.5, b
    P = _pad(yn, half, loop, shape)
    P = np.where(np.isfinite(P), P, 0)
    m, r = surface(P, True, ("from", P.reshape(-1, 3).mean(0))), np.radians(recline)
    c, s = np.cos(r), np.sin(r)
    R = A([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    V, N = m.V @ R.T + A(p), m.N @ R.T
    isf = np.isin(np.arange(len(loop)), np.arange(n + 1))
    col = np.arange(len(V)) % len(loop)
    fr = isf[col[m.F]].all(1)
    b = Bag([(Mesh(V, m.F[fr], N).compact(), material), (Mesh(V, m.F[~fr], N).compact(), shell)])
    for k, sg in ((0, -1), (-1, 1)):
        b.add(fan(P[k] @ R.T + A(p), (0, sg, 0)), material)
    return b, R


def _cushion(p, w, L, yn, places, material, shell):
    """Seat cushion, p = middle of its front edge at the height of its underside, L long.  -> Bag"""
    H = 0.125
    loop = A([[0.03, 0.0], [0.0, 0.035], [0.002, 0.085], [0.035, 0.118], [0.12, 0.122], [0.25, 0.108], [0.38, 0.100], [L - 0.02, 0.098], [L, 0.07], [L - 0.01, 0.0]]) * [1, H / 0.122]

    def shape(y, a, b):
        s = np.abs(y * places - np.round((y * places - (places - 1) % 2) / 2) * 2 - (places - 1) % 2) if places > 1 else abs(y)
        k = np.clip((s - 0.50) / 0.35, 0, 1)
        k = k * k * (3 - 2 * k)
        up = np.clip((b - 0.05) / 0.05, 0, 1)
        return a, b + up * ((0.026 if places == 1 else 0.010) * k - 0.006 * (1 - k))
    P = _pad(yn, lambda b: 0.5 * w + 0 * b, loop, shape)
    m = surface(P, True, ("from", P.reshape(-1, 3).mean(0)))
    return Bag([(Mesh(m.V + A(p), m.F, m.N), material), (fan(P[0] + A(p), (0, -1, 0)), material), (fan(P[-1] + A(p), (0, 1, 0)), material)])


def _strap(P, w, t=(0.0, 1.0, 0.0), out=(-1.0, 0, 0)):
    """Webbing strip of width w along points P, its width along t."""
    P, t = A(P), A(t) / np.linalg.norm(t)
    d = np.gradient(P, axis=0)
    N = unit(np.cross(d, t))
    N = N * np.where(N @ A(out) < 0, -1, 1)[:, None]
    return _grid(A([P - 0.5 * w * t, P + 0.5 * w * t]), A([N, N]), False)


def _pillow(c, size, R):
    """Rounded headrest: an oval cushion, flatter below than on top, thinning out toward its rim.  c = middle, size = (depth, width, height), R = its axes as columns.  -> Mesh"""
    k, n = (7, 12) if fast() else (11, 24)
    f, a = np.linspace(-np.pi / 2, np.pi / 2, k), np.linspace(0, 2 * np.pi, n, endpoint=False)
    pw = lambda v, e: np.sign(v) * np.abs(v) ** e
    r = np.cos(f)[:, None] ** 0.62                                                         # full across its face, round at the rim
    y, z = r * pw(np.cos(a), 0.80), r * pw(np.sin(a), 0.72)
    P = np.stack([np.broadcast_to(np.sin(f)[:, None], y.shape), y * (1 - 0.10 * np.clip(z, 0, 1)), z], 2) * (A(size) / 2)
    return surface(P @ A(R).T + A(c), True, ("from", A(c)))


def seat(p, w=0.48, back_h=0.58, recline=14.0, headrest=True, base=0.25, harness=True, material="leather", shell="leather_crew_shell", L=0.50):
    """One seat facing forward: p = (x of the cushion's front edge, y, floor z), width w, height of the back, recline (deg), base height (m), L = depth of the cushion; headrest: True a block with
    rounded edges | 'round' an oval cushion | False.
    -> Bag (900 triangles, at most 1,500)"""
    p = A(p)
    yn = A([-1, -0.97, -0.86, -0.70, -0.52, -0.25, 0.25, 0.52, 0.70, 0.86, 0.97, 1.0])
    if fast():
        yn = A([-1, -0.9, -0.6, 0, 0.6, 0.9, 1.0])
    z = p[2] + base
    b = _cushion(p + [0, 0, base], w, L, yn, 1, material, shell)
    q = p + [L - 0.02, 0, base + 0.065]
    bk, R = _back(q, 0.98 * w, back_h, recline, yn, 1, material, shell)
    b.take(bk)
    at = lambda a, y, h: q + R @ A(a, y, h)
    if headrest:
        c, size = at(-0.018, 0, back_h + 0.115), (0.085, 0.52 * w, 0.150)
        b.add(_pillow(c, A(size) * [1.10, 1.06, 1.12], R) if headrest == "round" else rbox(c, size, 0.036, R, 1 if fast() else 2), material)
        for s in (-1, 1):
            b.add(rod(at(-0.005, s * 0.12 * w, back_h - 0.02), at(-0.005, s * 0.12 * w, back_h + 0.06), 0.006, cap=False, n=6), "metal")
    if base > 0.08:                                                                       # frame on two floor rails
        b.add(box([p[0] + 0.27, p[1], z - 0.010], (0.40, 0.86 * w, 0.02)), shell)
        for s in (-1, 1):
            y = p[1] + s * 0.36 * w
            b.add(box([p[0] + 0.27, y, p[2] + 0.010], (0.46, 0.030, 0.020)), "metal_dark")
            for x0, x1 in ((0.10, 0.06), (0.40, 0.46)):
                b.add(box([p[0] + 0.5 * (x0 + x1), y, p[2] + 0.5 * base], (0.030, 0.022, base - 0.02)), "metal_dark")
    if harness:
        fr = lambda h: -0.066 - 0.018 * np.sin(np.pi * np.clip(h / back_h / 0.55, 0, 1)) + 0.020 * (h / back_h) ** 2
        for s in (-1, 1):
            H = back_h * A([1.03, 0.99, 0.80, 0.55, 0.30, 0.12])
            P = A([at((0.0 if i == 0 else fr(h)), s * (0.055 + 0.06 * h / back_h), h) for i, h in enumerate(H)])
            P = np.vstack([P, p + [L - 0.17, s * 0.035, base + 0.135]])
            b.add(_strap(P, 0.045), "harness")
            Q = A([p + [L - 0.17, s * 0.03, base + 0.137], p + [L - 0.13, s * 0.25 * w, base + 0.140], p + [L - 0.08, s * 0.47 * w, base + 0.150], p + [L - 0.04, s * 0.52 * w, base + 0.06]])
            b.add(_strap(Q, 0.045, (1.0, 0, 0.0), (0, 0, 1.0)), "harness")
        b.add(rbox(p + [L - 0.17, 0, base + 0.140], (0.055, 0.055, 0.016), 0.006, None, 1), "metal")
    return b


def bench(p, w, back_h=0.50, places=2, headrests=True, material="leather", recline=14.0, base=0.22, L=0.46, shell="leather_crew_shell", harness=True):
    """Bench seat, p as seat() at its middle, w = total width (m); headrests as seat().  -> Bag"""
    p = A(p)
    u = A([-0.96, -0.80, -0.55, 0.0, 0.55, 0.80, 0.96]) if not fast() else A([-0.9, 0.0, 0.9])
    yn = np.unique(np.r_[-1, [((2 * i + 1 - places) + u) / places for i in range(places)] and np.concatenate([((2 * i + 1 - places) + u) / places for i in range(places)]), 1])
    b = _cushion(p + [0, 0, base], w, L, yn, places, material, shell)
    q = p + [L - 0.02, 0, base + 0.065]
    bk, R = _back(q, w, back_h, recline, yn, places, material, shell)
    b.take(bk)
    b.add(box([p[0] + 0.24, p[1], p[2] + 0.5 * base], (0.40, 0.94 * w, base)), shell)
    for i in range(places):
        y = (2 * i + 1 - places) / places * 0.5 * w
        if headrests:
            c, size = q + R @ A(-0.015, y, back_h + 0.085), (0.075, min(0.26, 0.55 * w / places), 0.125)
            b.add(_pillow(c, A(size) * [1.10, 1.06, 1.12], R) if headrests == "round" else rbox(c, size, 0.032, R, 1 if fast() else 2), material)
            b.add(rod(q + R @ A(-0.005, y, back_h - 0.02), q + R @ A(-0.005, y, back_h + 0.04), 0.010, cap=False, n=6), "metal")
        if harness:
            Q = A([p + [L - 0.13, y - 0.18 * w / places * 2, base + 0.128], p + [L - 0.16, y, base + 0.130], p + [L - 0.13, y + 0.18 * w / places * 2, base + 0.128]])
            b.add(_strap(Q, 0.045, (1.0, 0, 0.0), (0, 0, 1.0)), "harness").add(rbox(Q[1] + [0, 0, 0.004], (0.045, 0.05, 0.012), 0.004, None, 1), "metal")
    return b


# ------------------------------------------------------------------------------------------------ panel and controls
def _edge(body, x, z, gap):
    """Half width of the room at (x, z), `gap` inside the skin."""
    return np.maximum(body.side_y(np.clip(x, body.x0, body.x1), z) - gap, 0.02)


def panel(body, x, z0, z1, displays=(), lean=0.0, gauges=(), material="panel_dark", gap=0.03, width=None):
    """Instrument panel across the body at station x (of its lower edge) between heights z0 and z1, following its walls `gap` metres inside the skin (or `width` metres wide).
      lean      deg its top leans forward
      displays  [(y, z, width, height)] glass displays (material 'screen', dark, no fake picture);  gauges = [(y, z, r)] round instruments
    -> Bag"""
    zz = np.linspace(z0, z1, 7)
    tl = np.tan(np.radians(lean))
    X = lambda z: x - (z - z0) * tl
    hw = _edge(body, X(zz), zz, gap)
    if width:
        hw = np.minimum(hw, width / 2)
    hw[-1] = min(hw[-1], hw[-2] - 0.35 * (zz[-1] - zz[-2]))                                # the upper corners are cut off a little
    n = unit(A([[1.0, 0, tl]]))[0]
    yy = np.linspace(-1, 1, 3)
    P = np.stack([np.stack([X(zz), hw * y, zz], 1) for y in yy], 1)
    b = Bag([(_grid(P, np.broadcast_to(n, P.shape), False), material), (_grid(P - 0.012 * n, np.broadcast_to(-n, P.shape), False), "black")])
    e = np.vstack([P[:, 0], P[::-1, -1]])                                                  # rim
    c = e.mean(0)
    o = unit((e - c) * [0, 1, 1])
    b.add(_grid(A([e, e - 0.012 * n]), A([o, o])), material)
    R = np.stack([np.cross(A(0, 1.0, 0), n), A(0, 1.0, 0), n], 1)                          # columns: up the panel (reversed), across, out
    for y, z, w, h in displays:
        q = A(X(z), y, z)
        b.add(rbox(q + 0.004 * n, (h + 0.030, w + 0.030, 0.018), 0.005, R, 1), "gloss_black")
        b.add(plate([(-h / 2, -w / 2), (h / 2, -w / 2), (h / 2, w / 2), (-h / 2, w / 2)], q + 0.0135 * n, R[:, 0], R[:, 1], 0.0012), "screen")
    for y, z, r in gauges:
        q = A(X(z), y, z)
        k = 16 if fast() else 24
        b.add(rev([(0.0, 1.16 * r), (0.004, 1.14 * r), (0.006, 1.04 * r), (0.003, r)], q, n, k), "black").add(rev([(0.0025, r), (0.0025, 0)], q, n, k), "panel_dark")        # (not 'screen': that one glows at night)
        for a in (35.0, 215.0):                                                           # a pale hand, no reading meant
            d = np.sin(np.radians(a)) * A(0, 1.0, 0) + np.cos(np.radians(a)) * -R[:, 0]
            s = np.cross(n, d)
            L = 0.72 * r if a < 90 else 0.25 * r
            b.add(planar_cap(A([q - 0.02 * r * s, q + 0.02 * r * s, q + L * d + 0.02 * r * s, q + L * d - 0.02 * r * s]) + 0.0032 * n, n), "strip_grey")
    return b


def glareshield(body, x0, x1, z, crown=0.03, material="leather_glareshield", gap=0.025, lip=0.035, t=0.011):
    """Hood from the panel (x1) forward to the windshield base (x0), crowned by `crown` metres; it stays `gap` metres under the skin.  A closed body: a pad t thick, its rear edge a padded roll
    `lip` high (radius 12 to 18 mm), both ends closed.  (It was one open sheet with a thin lip, which the packer's simplifier tore into teeth.)  -> Bag"""
    n = 13 if fast() else 21
    v = np.linspace(-1, 1, n)
    r = float(np.clip(lip / 2, 0.012, 0.018))
    xr = x1 + 0.018 - r                                                                    # middle of the roll

    def top(x):
        """A row across on the upper side."""
        zt = float(body.z_top(np.clip(x, body.x0, body.x1)))
        y = v * _edge(body, x, min(z, zt - gap - 0.05), gap)
        return np.stack([np.full(n, x), y, np.minimum(z + crown * (1 - v ** 2), body.top_z(np.clip(x, body.x0, body.x1), y) - gap)], 1)
    up = [top(x) for x in np.r_[np.linspace(x0, xr - 1.3 * r, 6 if fast() else 9), xr]]
    a = np.radians(np.linspace(90.0, -180.0 - np.degrees(np.arcsin(1 - t / r)), 8 if fast() else 13))[1:]          # round the edge and up to the underside of the pad
    roll = [up[-1] + [r * np.cos(q), 0, r * (np.sin(q) - 1)] for q in a]
    low = [q - [0, 0, t] for q in up[-2::-1]]
    P = np.stack(up + roll + low, 1)                                                       # (across, round the section, 3)
    b = Bag([(surface(P, False, ("from", P.reshape(-1, 3).mean(0))), material), (_grid(np.stack([up[0], low[-1]]), np.tile(A(-1.0, 0, 0), (2, n, 1)), False), material)])
    for k, sg in ((0, -1.0), (-1, 1.0)):                                                   # the ends: the pad, then the roll from a point that sees all of its rim
        b.add(_grid(np.stack([np.stack([q[k] for q in up[:-1]]), np.stack([q[k] for q in low[::-1]])]), np.tile(A(0, sg, 0), (2, len(low), 1)), False), material)
        ring = np.stack([up[-1][k] - [0.2 * r, 0, 0.5 * t]] + [q[k] for q in up[-2:] + roll + low[:1]])
        i = np.arange(1, len(ring))
        F = np.stack([np.zeros(len(i), int), i, np.r_[i[1:], 1]], 1)
        b.add(Mesh(ring, F if sg > 0 else F[:, ::-1], np.tile(A(0, sg, 0), (len(ring), 1))), material)
    return b


def yoke(p, w=0.30, shaft=0.25, material="black"):
    """Control wheel on its shaft: p = hub, axis along x (the shaft runs forward).  -> Bag"""
    p = A(p)
    half = [(0.012, 0.06, -0.032), (0.010, 0.30 * w, -0.040), (0.0, 0.47 * w, -0.014), (-0.004, 0.50 * w, 0.050), (0.006, 0.455 * w, 0.108)]
    P = bent_path([p + [a, -y, z] for a, y, z in half[::-1]] + [p + [a, y, z] for a, y, z in half], 0.035, 2 if fast() else 3)
    b = Bag([(tube(P, 0.0125, 8, "round"), material), (rbox(p + [0.004, 0, -0.026], (0.036, 0.16, 0.058), 0.012, None, 1), material)])
    return b.add(rod(p - [shaft, 0, 0.026], p - [0, 0, 0.026], 0.0125, cap=False, n=10), "steel")


def stick(p, h=0.40, side=0.0, material="black"):
    """Centre stick or side stick: foot p, height h (m), leaning sideways by `side` (deg).  -> Bag"""
    p = A(p)
    t = np.tan(np.radians(side))
    q = lambda f, a: p + [a, t * f * h, f * h]
    b = Bag([(rev([(0, 0.045), (0.02, 0.040), (0.05, 0.020), (0.055, 0.012)], p, (0, 0, 1), 14), "leather_crew_shell")])
    b.add(tube([q(0.05, 0), q(0.45, 0.01), q(0.68, 0.005)], 0.011, 8, None), "metal_dark")
    return b.add(tube([q(0.66, 0.006), q(0.80, 0.0), q(0.95, -0.012), q(1.0, -0.018)], [0.017, 0.0165, 0.019, 0.015], 10, "round"), material)


def cyclic(p, h=0.55, kind="T", material="black", span=0.80):
    """Helicopter cyclic: 'T' (one post between the seats with a bar over both laps, `span` between the grips) | 'single' (curved stick in front of a seat); foot p.  -> Bag"""
    p = A(p)
    grip = lambda q, d: tube([q, q + 0.045 * A(d), q + 0.10 * A(d) + [0.006, 0, 0], q + 0.125 * A(d) + [0.0, 0, 0]], [0.015, 0.0165, 0.0175, 0.013], 10, "round")
    if kind == "single":
        P = bent_path([p, p + [-0.02, 0, 0.45 * h], p + [0.10, 0, 0.62 * h], p + [0.10, 0, 0.85 * h]], 0.08, 4)
        return Bag([(rev([(0, 0.05), (0.02, 0.045), (0.05, 0.02)], p, (0, 0, 1), 14), "leather_crew_shell"), (tube(P, 0.012, 10, None), "metal_dark"), (grip(P[-1], (0, 0, 1)), material)])
    t = p + [0.05, 0, h]
    b = Bag([(rev([(0, 0.05), (0.02, 0.045), (0.05, 0.022)], p, (0, 0, 1), 14), "leather_crew_shell"), (tube(bent_path([p, p + [0.0, 0, 0.75 * h], t], 0.10, 4), 0.017, 10, "round"), "metal_dark")])
    s = 0.5 * span
    b.add(rbox(t, (0.05, 0.08, 0.05), 0.014, None, 1), "metal_dark")
    P = bent_path([t + [0.01, -s, -0.10], t + [0.01, -s, 0.012], t + [0.01, s, 0.012], t + [0.01, s, -0.10]], 0.05, 4)
    b.add(tube(P, 0.0105, 10, None), "metal_dark")
    for y in (-s, s):
        b.add(grip(t + [0.01, y, -0.085], (0, 0, -1.0)), material)
    return b


def collective(p, L=0.45, angle=20.0, material="black"):
    """Collective lever: pivot p, length L (m), raised by `angle` (deg), pointing forward.  -> Bag"""
    p, a = A(p), np.radians(angle)
    d = A(-np.cos(a), 0, np.sin(a))
    b = Bag([(tube([p, p + 0.70 * L * d], 0.013, 10, None), "metal_dark"), (tube([p + 0.68 * L * d, p + 0.80 * L * d, p + 0.97 * L * d, p + L * d], [0.017, 0.019, 0.019, 0.014], 10, "round"), material)])
    b.add(rbox(p + 0.93 * L * d + [0, 0, 0.014], (0.060, 0.046, 0.038), 0.012, None, 1), material)
    return b.add(rod(p - [0, 0.025, 0], p + [0, 0.025, 0], 0.020, n=12), "metal_dark")


def headset_hook(p, headset=True, material="black"):
    """Hook at p with a headset hanging on it, seen from the side.  -> Bag"""
    p = A(p)
    b = Bag([(tube(bent_path([p, p - [0, 0, 0.022], p + [0.022, 0, -0.022], p + [0.022, 0, -0.004]], 0.008, 3), 0.0028, 6), "metal")])
    if headset:
        t = np.linspace(-0.12, np.pi + 0.12, 7 if fast() else 11)
        c = p + [0.012, 0, -0.105]
        P = np.stack([np.full(len(t), c[0]), c[1] + 0.078 * np.cos(t), c[2] + 0.086 * np.sin(t)], 1)
        b.add(tube(P, 0.0065, 6, "round"), material)
        for s in (-1, 1):
            q = c + [0, s * 0.078, -0.035]
            b.add(rev([(-0.020, 0), (-0.020, 0.026), (-0.012, 0.036), (0.004, 0.038), (0.012, 0.030), (0.012, 0)], q, (0, s, 0), 14), "leather_crew_shell")
    return b


# ------------------------------------------------------------------------------------------------ walls
def cabin_lining(body, x0, x1, z_floor, offset=0.03, openings=(), bulkheads=(), step=0.10, around=52, material="lining", grow=0.004):
    """Inner skin `offset` metres inside the body from x0 to x1 with the window holes left open (openings = the Openings cut into the outer skin, `grow` metres wider), floor at z_floor, flat
    bulkheads at these stations.  z_floor: a height, or rows [(x, z), ...]: from x on the floor lies at z, with a riser where it steps.  Use the rows instead of two calls end to end: two pieces
    with their own points round the section do not meet in a tight corner of the roof (verify.lining_closed).  Make the reveals of the windows some 3 mm deeper than `offset` and let the lining lap
    over them (grow=-0.003): it then runs into their walls and no light comes through between.  -> Bag ('lining', 'carpet')"""
    s = body.surf
    rows = [(x0, float(z_floor))] if np.ndim(z_floor) == 0 else [(max(float(x), x0), float(z)) for x, z in z_floor]
    ends = [x for x, _ in rows[1:]] + [x1]
    k = grid_count(max(4, int((x1 - x0) / step)), 4)
    us = np.linspace(x0, x1, k + 1)
    if len(rows) > 1:                                                                      # a ring of points at every step of the floor
        us = np.unique(np.r_[us[[np.abs(np.array(ends[:-1]) - u).min() > 0.3 * step for u in us]], ends[:-1], x0, x1])
    m = s.grid(us, np.linspace(0, 1, grid_count(around, 24) + 1))
    gs = [(lambda P, uv, g=o.g: g(P, uv) - grow) for o in openings]
    m = refine(s, m, [(g, 0.045 * (2 if fast() else 1)) for g in gs], levels=3)
    for g in gs:
        _, m = cut(s, m, g)
    b = Bag()
    whole, xm = m, None if len(rows) == 1 else m.V[m.F, 0].mean(1)
    for (a, z), e in zip(rows, ends):
        m = whole if xm is None else Mesh(whole.V, whole.F[(xm > a) & (xm < e)], whole.N, whole.UV)
        m = cut(s, m, lambda P, uv, z=z: z - 0.02 - P[:, 2])[0]                            # < 0 above the floor
        if m is not None:
            q = s.finish(m, -offset).flipped()
            b.add(Mesh(q.V, q.F, q.N), material)
        xs = np.linspace(a, e, max(3, k // 2 + 1) if len(rows) == 1 else max(3, int(np.ceil((e - a) / (2 * step))) + 1))
        hw = _edge(body, xs, np.full(len(xs), z), offset)
        P = np.stack([np.stack([xs, y * hw, np.full(len(xs), z)], 1) for y in (-1, 0, 1)], 0)
        b.add(_grid(P, np.broadcast_to(A(0, 0, 1.0), P.shape), False), "carpet")
    for (_, za), (x, zb) in zip(rows, rows[1:]):                                           # risers
        zs = np.linspace(za, zb, 5)
        hw = _edge(body, np.full(5, x), zs, offset)
        P = np.stack([np.stack([np.full(5, x), y * hw, zs], 1) for y in (-1, 0, 1)], 0)
        n = A(-1.0 if zb > za else 1.0, 0, 0)
        b.add(_grid(P, np.broadcast_to(n, P.shape), False), "carpet")
    for x in bulkheads:
        b.take(bulkhead(body, x, next(z for a, z in reversed(rows) if x >= a - 1e-9), material=material))
    return b


def bulkhead(body, x, z0=None, z1=None, door=None, material="lining", gap=0.02, t=0.02):
    """Wall across the body at station x between heights z0 and z1 (None: all of it), `gap` inside the skin, t thick, door = Outline (y, z) opening or None.  -> Bag"""
    z0 = float(body.z_bot(x)) + gap if z0 is None else z0
    z1 = float(body.z_top(x)) - gap if z1 is None else z1
    lo, hi = max(z0, float(body.z_bot(x)) + gap), min(z1, float(body.z_top(x)) - gap)
    if door is None:
        z = hi - (hi - lo) * (1 - np.cos(np.linspace(np.pi / 2, 0, 13 if fast() else 23)))         # close together under the roof, where the width grows fastest
        y = np.maximum(body.side_y(np.full(len(z), x), z) - gap, 0.004)
        q = np.vstack([np.stack([y, z], 1), np.stack([-y, z], 1)[::-1]])
        return Bag([(plate(q, [x, 0, 0], (0, 1, 0), (0, 0, 1), t), material)])
    w = float(body.half_w(x))
    S = Surf(lambda uv: np.stack([np.full(len(uv), x), uv[:, 0], uv[:, 1]], 1), ulim=(-w, w), vlim=(lo, hi))
    n = 13 if fast() else 21
    m = S.grid(np.linspace(-w, w, n), np.linspace(lo, hi, n))
    g1 = lambda P, uv: body.implicit(P) + gap
    g2 = lambda P, uv: door.sdf(P[:, 1], P[:, 2])
    m = refine(S, m, [(g1, 0.05), (g2, 0.04)], levels=3)
    m = cut(S, m, g1)[0]
    m = cut(S, m, g2)[1]
    F1 = m.F if m.N[0, 0] > 0 else m.F[:, ::-1]
    up = np.tile(A(1.0, 0, 0), (m.nv, 1))
    b = Bag([(Mesh(m.V + [t / 2, 0, 0], F1, up), material), (Mesh(m.V - [t / 2, 0, 0], F1[:, ::-1], -up), material)])
    q = door.pts                                                                          # the door frame
    d = np.roll(q, -1, 0) - np.roll(q, 1, 0)
    nn = unit(np.stack([0 * d[:, 0], d[:, 1], -d[:, 0]], 1))
    P = np.stack([np.full(len(q), x), q[:, 0], q[:, 1]], 1)
    if np.sum(nn * (P - P.mean(0))) > 0:
        nn = -nn
    return b.add(_grid(A([P + [t / 2, 0, 0], P - [t / 2, 0, 0]]), A([nn, nn])), material)
