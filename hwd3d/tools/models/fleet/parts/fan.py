"""
Turbofan fan and engine: wide-chord blades, spinner, hub, inlet barrel, on the cowl of lib/nacelle.py.

lib.nacelle._fan draws a straight paddle in one colour.  Here a blade is lofted from sections that lie on cylinders about the engine axis (so its tip follows the casing), each section a camber line
integrated from two flow angles with a thickness on both sides, the sections shifted along their chord (sweep) and along the turn (lean).  The method - camber from flow angles, chordwise sweep, a metal
strip on the leading edge - follows the two fans of this repository's sfo3d (tools/models/hero_777.py, hero_787.py); the laws below are this library's own formulas, not their tables.

Frame: as lib.nacelle: s = metres aft along the engine axis e, u = up, the fan turns right-handed about `axis`.  Every length in metres, angles in degrees.

LAWS over q = 0 (hub) .. 1 (tip), unless the caller gives a table [(q, value), ...]:
    stagger   the flow comes in along the axis with one speed over the whole radius, so tan(angle) grows with the radius: atan(r / R tan(stagger at the tip))
    chord     tip chord = solidity x blade spacing at the tip; 72 % of it at the hub, 106 % at 0.78                                            [inf: own choice]
    camber    turning of the section: `camber` at the hub, 5 deg at the tip                                                                   [inf]
    sweep     share of the tip chord: forward in the middle, aft at the tip (`belly`, `sweep`)                                                 [inf]
    lean      `lean` degrees round the axis, largest in the middle                                                                            [inf]
    thick     share of the chord: 9.5 % at the hub, 2 % at the tip                                                                            [inf]
"""
from __future__ import annotations

import numpy as np
from scipy.interpolate import PchipInterpolator

from lib.details import A, _grid, axes_of, rev, surface, u1
from lib.kernel import Bag, Mesh, fast, grid_normals
from lib.nacelle import Nacelle
from lib.surf import unit

LAWS = ("chord", "stagger", "camber", "sweep", "lean", "thick")


def blade_laws(n, r_tip, r_hub, solidity=1.22, stagger=61.0, camber=44.0, belly=0.08, sweep=0.20, lean=4.0, t_hub=0.095, t_tip=0.020, laws=None):
    """{name: function of q (0 hub .. 1 tip)}: chord m, stagger deg, camber deg, sweep m (+ aft along the chord), lean deg (+ with the rotation), thick (share of the chord)."""
    ct = solidity * 2 * np.pi * r_tip / n
    g = PchipInterpolator([0.0, 0.40, 0.78, 1.0], [0.72, 0.90, 1.06, 0.99])
    rr = lambda q: r_hub + (r_tip - r_hub) * np.asarray(q, float)
    out = {
        "chord": lambda q: ct * g(q),
        "stagger": lambda q: np.degrees(np.arctan(rr(q) / r_tip * np.tan(np.radians(stagger)))),
        "camber": lambda q: 5.0 + (camber - 5.0) * (1 - np.asarray(q, float)) ** 1.4,
        "sweep": lambda q: ct * (sweep * np.asarray(q, float) ** 4 - belly * np.sin(np.pi * np.asarray(q, float)) ** 1.3),
        "lean": lambda q: lean * np.sin(np.pi * np.asarray(q, float)),
        "thick": lambda q: t_tip + (t_hub - t_tip) * (1 - np.asarray(q, float)) ** 1.3,
    }
    for k, t in (laws or {}).items():
        if k not in LAWS:
            raise ValueError(f"fan law {k!r}: one of {LAWS}")
        t = A(t)
        f = PchipInterpolator(t[:, 0], t[:, 1])
        out[k] = lambda q, f=f, a=t[0, 0], b=t[-1, 0]: f(np.clip(q, a, b))
    return out


def _section(c, st, ca, tc, edge, nc):
    """One section in the unrolled cylinder: (upper (nc, 2), lower (nc, 2), normals of both), columns (aft, with the rotation), leading edge first; the point k_edge = nc_edge ends the metal strip."""
    ue = float(np.clip(edge / c, 0.02, 0.30))
    u = np.r_[0.0, 0.12 * ue, 0.45 * ue, ue, ue + (1 - ue) * (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, nc - 3)))[1:]]
    w = np.linspace(0, 1, 241)
    be = np.radians(st + ca * (0.5 - w))                                                    # angle of the camber line from the axis, leading -> trailing edge
    cum = lambda f: np.r_[0, np.cumsum(0.5 * (f[1:] + f[:-1]) * np.diff(w))]
    x, y = cum(np.cos(be)) * c, -cum(np.sin(be)) * c
    x, y = x - np.interp(0.5, w, x), y - np.interp(0.5, w, y)
    um, te = 0.46, 0.10                                                                      # elliptic to the thickest point, then a parabola to a blunt trailing edge
    v = np.clip((u - um) / (1 - um), 0, 1)
    h = 0.5 * tc * c * np.where(u < um, np.sqrt(np.clip(1 - ((um - u) / um) ** 2, 0, 1)), 1 - (1 - te) * v ** 1.8)
    h = np.maximum(h, np.where(u > 0, 0.0006, 0.0))
    bu = np.interp(u, w, be)
    n = np.stack([np.sin(bu), np.cos(bu)], 1)                                                # square to the camber line, toward the rotation
    m = np.stack([np.interp(u, w, x), np.interp(u, w, y)], 1)
    return m + h[:, None] * n, m - h[:, None] * n


def blades(n, r_tip, r_hub, c, e, axis, up=(0.0, 0.0, 1.0), edge=0.030, detail=2, blade="fan_dark", metal="titanium", laws=None, root=0.93, only=None, **kw):
    """The blade row: n blades about the axis through c (the middle of the sections), e = aft, axis = axis of the turn (right-handed), +-e.
      r_tip    radius of the tips (leave 0.3-0.5 % of it to the casing);  r_hub = radius of the hub at the front of the blades;  root = the blades begin at this share of r_hub, inside the hub
      edge     width of the metal leading edge (m), 0 = none;  blade, metal = materials
      detail   1 (141 triangles a blade), 2 (435), 3 (1,207);  laws, kw = blade_laws()
      only     number of blades actually built (None = all): one blade for an instanced renderer
    -> Bag, closed blades; .reach = (front, rear) extent along e about c (m)"""
    nc, ns = {1: (7, 6), 2: (10, 12), 3: (16, 20)}[int(detail)]
    L = blade_laws(n, r_tip, r_hub, laws=laws, **kw)
    ax, e = u1(axis), u1(e)
    e1 = u1(A(up) - (A(up) @ ax) * ax)
    e2 = np.cross(ax, e1)                                                                    # + angle = with the rotation
    q = np.linspace(0, 1, ns) ** 0.92
    q = np.r_[-(1 - root) * r_hub / (r_tip - r_hub), q[1:]]
    r = r_hub + (r_tip - r_hub) * q
    qq = np.clip(q, 0, 1)
    ch, st, ca, sw, ln, tk = (np.asarray(L[k](qq), float) for k in LAWS)
    metal_on = edge > 0
    S = []
    for i in range(ns):
        up_, lo_ = _section(ch[i], st[i], ca[i], tk[i], edge if metal_on else 0.10 * ch[i], nc)
        b = np.radians(st[i])
        d = sw[i] * A([np.cos(b), -np.sin(b)])                                               # aft along the chord
        S.append(np.concatenate([up_[::-1], lo_[1:]]) + d)                                   # trailing edge, face with the rotation, leading edge, other face, trailing edge
    S = A(S)                                                                                  # (ns, 2 nc - 1, (aft, turn))
    th = S[..., 1] / r[:, None] + np.radians(ln)[:, None]
    m = S.shape[1]
    mid = nc - 1

    def place(a):
        t = th + a
        er = np.cos(t)[..., None] * e1 + np.sin(t)[..., None] * e2
        return A(c) + S[..., 0][..., None] * e + r[:, None, None] * er
    P0 = place(0.0)
    N0 = grid_normals(P0, False, False)
    cen = P0.mean(1, keepdims=True)
    if np.sum(N0 * (P0 - cen)) < 0:
        N0 = -N0
    lead = unit(P0[:, mid] - 0.5 * (P0[:, mid - 3] + P0[:, mid + 3]))                         # the nose looks forward along the chord
    N0[:, mid] = lead
    out, F = Bag(), {blade: [], metal: []}
    k = 3
    for i in range(int(only or n)):
        a = 2 * np.pi * i / n
        R = np.cos(a) * np.eye(3) + np.sin(a) * _cross(ax) + (1 - np.cos(a)) * np.outer(ax, ax)
        P, N = A(c) + (P0 - A(c)) @ R.T, N0 @ R.T
        cols = [(0, mid - k, blade), (mid - k, mid + k, metal if metal_on else blade), (mid + k, m - 1, blade)]
        for lo, hi, mat in cols:
            F[mat].append(_grid(P[:, lo:hi + 1], N[:, lo:hi + 1], False))
        er = unit(P[-1].mean(0) - A(c) - ((P[-1].mean(0) - A(c)) @ ax) * ax)
        u_, l_ = P[-1, :mid + 1][::-1], P[-1, mid:]                                          # tip face between the two sides, leading edge first
        F[blade].append(_grid(A([u_, l_]), np.broadcast_to(er, (2, nc, 3)), False))
        te = A([P[:, 0], P[:, -1]])                                                           # trailing edge
        back = unit(P[:, 0] - P[:, mid])
        F[blade].append(_grid(te, A([back, back]), False))
    for mat, ms in F.items():
        if ms:
            out.add(Mesh.merge(ms), mat)
    out.reach = (float(S[..., 0].min()), float(S[..., 0].max()))
    out.tris_blade = out.tri_count() // int(only or n)
    out.laws = L
    return out


def _cross(a):
    return A([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])


NOSES = {"cone": (1.0, 1.06), "coniptical": (1.45, 1.35), "ellipse": (2.0, 2.0)}


def spinner_law(r, L, kind="coniptical"):
    """radius(x) of a spinner, x = metres behind its tip, r its radius at x = L."""
    a, b = NOSES[kind]
    return lambda x: r * (1 - (1 - np.clip(np.asarray(x, float) / L, 0, 1)) ** a) ** (1 / b)


def spinner(r, L, c, e, axis, kind="coniptical", spiral=True, turns=0.70, back=0.0, r_back=None, material="spinner_grey", mark="blade_white"):
    """Spinner with its hub: tip L metres ahead of c, radius r at c, from there a platform to `back` metres behind c with radius r_back (it hides the blade roots).
    spiral = a painted comma (a ribbon 1.5 mm proud, `turns` round the axis).  -> Bag"""
    ax, e = u1(axis), u1(e)
    f = spinner_law(r, L, kind)
    x = L * np.r_[0, 0.004, 0.015, 0.035, 0.07, 0.12, np.linspace(0.18, 1.0, 9 if fast() else 14)]
    prof = [(v - L, float(f(v))) for v in x] + ([(back, r_back or r)] if back else [])
    b = Bag([(rev(prof, c, e, 48 if fast() else 80, crease=60), material)])
    if spiral:
        u1_, n = u1(A(0, 0, 1.0) - e[2] * e), 90
        u2 = np.cross(ax, u1_)
        t = np.linspace(0, 1, n)
        s = L * (0.03 + 0.72 * t ** 1.15)
        g = 2 * np.pi * turns * t ** 0.9
        w = 0.20 * r * np.sin(np.pi * np.clip(0.03 + 0.97 * t, 0, 1) ** 0.8)
        dr = (f(np.minimum(s + 1e-3, L)) - f(s - 1e-3)) / (np.minimum(s + 1e-3, L) - s + 1e-3)
        rows = []
        er = np.cos(-g)[:, None] * u1_ + np.sin(-g)[:, None] * u2
        mer = unit(e + dr[:, None] * er)
        for k in (-0.5, 0.0, 0.5):
            sk = np.clip(s + k * w * (mer @ e), 1e-4, L)
            rows.append(A(c) + (sk - L)[:, None] * e + f(sk)[:, None] * er)
        nn = unit(er - dr[:, None] * e)
        b.add(_grid(A(rows) + 0.0015 * nn, A([nn] * 3), False), mark)
    return b


def part_span_ring(r, c, e, w=0.05, t=0.012, material="titanium"):
    """Ring of the part-span shrouds of a narrow-chord fan: radius r, width w along the axis, thickness t.  -> Bag"""
    q = np.linspace(0, 2 * np.pi, 17)
    return Bag([(rev([(0.5 * w * np.cos(v), r - 0.5 * t * np.sin(v)) for v in q], c, e, 72, crease=80, closed=False), material)])


def rotor(dia=1.80, n=20, hub=0.30, c=(0.0, 0.0, 0.0), e=(1.0, 0.0, 0.0), turn="cw", clearance=0.004, nose="coniptical", nose_len=0.62, spiral=True, shroud=0.0, detail=2, only=None, with_spinner=True, **kw):
    """Blades, spinner and hub of a fan (with_spinner False: the blades alone).  dia = diameter inside the casing, hub = hub / tip radius, turn 'cw' | 'ccw' seen from behind, nose_len = spinner length in fan radii, shroud = share of the radius of
    a part-span ring (0 = none).  -> (Bag, axis of the turn, tip radius, (front, rear) of the blades about c)"""
    e = u1(e)
    axis = -e if turn == "cw" else e
    R = 0.5 * dia
    rt, rh = R * (1 - clearance), R * hub
    row = blades(int(n), rt, rh, c, e, axis, detail=detail, only=only, **kw)
    a, b = row.reach
    ch, st = float(row.laws["chord"](0.0)), float(row.laws["stagger"](0.0))
    half = 0.5 * ch * np.cos(np.radians(st))
    x0 = -half - 0.02 * R                                                                    # the spinner ends just ahead of the roots, the platform runs under them
    bag = Bag().take(row, spinner(rh, nose_len * R, A(c) + x0 * e, e, axis, nose, spiral, back=2 * half + 0.05 * R, r_back=1.10 * rh) if with_spinner else None)
    if shroud:
        bag.take(part_span_ring(rh + (rt - rh) * float(shroud), c, e, 0.045 * R + 0.02))
    bag.tris_blade = row.tris_blade
    return bag, axis, rt, (min(a, x0), max(b, x0 + 2 * half + 0.05 * R))


class Engine(Nacelle):
    """lib.nacelle.Nacelle with this file's fan, an inlet barrel that is as deep as the blades need, and the dark end of the duct behind them.  fan = dict(dia, n, hub, turn, ... of rotor())."""

    def __init__(self, axis_p, axis_d, stations, lip, duct, fan, nozzle, squash=None, scoop=(), liner="liner_grey"):
        self.liner = liner
        super().__init__(axis_p, axis_d, stations, lip, dict(duct, material="_duct"), dict(fan, r=0.5 * fan["dia"]), nozzle, squash, scoop)

    def _fan(self, side):
        from lib.assemble import new_part, pivot
        p, e, _, _ = self._axes(side)
        c = p + self.duct["x"] * e
        kw = {k: v for k, v in self.fan.items() if k != "r"}
        bag, axis, self.r_tip, self.reach = rotor(c=c, e=e, **kw)
        self.tris_blade = bag.tris_blade
        return new_part(f"fan_{side}", pivot("spin", c, axis, blades=int(self.fan["n"]))).take(bag)

    def build(self, side="R", **kw):
        out, fan = super().build(side, **kw)
        i = next(k for k, (_, mat) in enumerate(out.meshes) if mat == "_duct")
        del out.meshes[i:i + 2]                                                               # the library's duct and the disc 55 mm behind its fan face: too shallow for wide blades
        p, e, _, _ = self._axes(side)
        L, xf, R = self.lip, self.duct["x"], self.fan["r"]
        xi, rt = L["x"][1], L["throat"]
        x0, x1 = xf + self.reach[0] - 0.02, xf + self.reach[1] + 0.03                         # the casing round the blades is a cylinder
        x0 = max(x0, xi + 0.05)
        d = PchipInterpolator([xi, xi + 0.4 * (x0 - xi), x0], [rt, rt + 0.42 * (R - rt), R])
        s = np.linspace(xi, x0, 7 if fast() else 12)
        n = 48 if fast() else 96
        sq = lambda v: np.clip(1 - (v - xi) / (0.9 * (x0 - xi)), 0, 1)                        # the barrel turns round by the fan
        S = self._surface(lambda v: (v, d(np.clip(v, xi, x0)), sq(v)), side, (0.5 * (xi + x0), (xi, x0)), (0.0, -1.0))
        g = S.grid(s, np.linspace(0, 1, n + 1))
        out.add(Mesh(g.V, g.F, g.N), self.liner)
        out.add(rev([(x1, R), (x0, R)], p, e, n), "inlet_dark").add(rev([(x1, 0), (x1, R)], p, e, 48), "inlet_dark")
        return [out, fan]


def engine(dia=1.80, blades=20, hub=0.30, nozzle="separate", length=0.0, flat=0.0, at=(0.0, 0.0, 0.0), aim=(-1.0, 0.0, 0.0), **fan_kw):
    """A generic turbofan nacelle sized from the fan diameter (every ratio below is an own design value [inf], no engine is meant).
      nozzle    'separate' (short cowl, core cowl and plug behind it) | 'mixed' (long cowl, one nozzle with a lobed mixer)
      length    of the cowl in fan diameters (0 = 1.45 separate, 2.05 mixed);  flat = how much flatter the underside of the cowl is (0 .. 0.12)
      at, aim   centre of the inlet, direction of thrust
    -> Engine"""
    D, R = float(dia), 0.5 * float(dia)
    mixed = nozzle == "mixed"
    Lc = (length or (2.05 if mixed else 1.45)) * D
    rh, rth, rm, sm = 1.045 * R, 0.965 * R, (1.20 if mixed else 1.215) * R, 0.62 * D
    xo, xi, xf = 0.085 * D, 0.13 * D, 0.50 * D
    re = (0.90 if mixed else 0.985) * R
    fore = lambda s: rh + (rm - rh) * np.sqrt(np.clip(1 - (1 - np.minimum(s, sm) / sm) ** 2.2, 0, 1))
    v = lambda s: np.clip((s - 0.85 * D) / (Lc - 0.85 * D), 0, 1)
    out = lambda s: fore(s) - (rm - re) * (0.62 * v(s) ** 2 + 0.38 * v(s) ** 3)
    ss = np.r_[xo, 0.16 * D, 0.28 * D, 0.45 * D, sm, 0.85 * D, np.linspace(0.85 * D, Lc, 6)[1:]]
    sq = [(xo, 1, 1, 1 - 0.7 * flat, 2.0 + 2 * flat), (0.45 * D, 1 + 0.35 * flat, 1, 1 - flat, 2.0 + 3 * flat), (Lc, 1, 1, 1, 2.0)] if flat else None
    noz = dict(x=(Lc - 0.10 * D, Lc), r=(0.55 * R, 0.965 * re), plug=(0.30 * R, 0.55 * D), kind="mixed", lobes=16) if mixed else \
        dict(x=(Lc + 0.52 * D, Lc), r=(0.47 * R, 0.965 * re), plug=(0.36 * R, 0.62 * D), kind="separate")
    return Engine(at, aim, [(float(s), float(out(s))) for s in ss], lip=dict(r=rh, throat=rth, x=(xo, xi)), duct=dict(x=xf, r=R), fan=dict(dia=D, n=int(blades), hub=hub, **fan_kw), nozzle=noz, squash=sq)
