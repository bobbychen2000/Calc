"""
Landing gear (package A2; seed: sf50_gear.py).  PARKED axes: tyres stand flattened on z = 0, so nothing here is posed afterwards; attach points on the airframe
come in through Attitude.point().  RIGHT side; assemble.both() makes the left.  Wheel axles along y unless given.

Fixed gear:         part gear_main_R (no pivot) = spring_leg + wheel_set;  gear_nose (no pivot) > nose_steer from oleo_nose()
Retractable gear:   retract_leg() -> gear_main_R (kind 'gear') with its wheels, gear_door_*, brace_*;  nose the same with nose_steer below it
Wheels that turn:   parts = turning(parts) at the end of the type's gear function, before both(): rims, hubs, bolts and brake discs go to wheel_main_R / wheel_nose (kind 'wheel'); the tyres stay
                    on the leg, because they are flattened on the ground
Materials: 'tire', 'tire_tread', 'tire_groove', 'wheel', 'wheel_main', 'brake_disc', 'brake_housing', 'gear_leg', 'chrome', 'steel', 'steel_dark', 'cadmium', 'black'

Triangles (full build): tyre 5,900 (n = 72), wheel 2,300 a face, brake 650, spring leg 1,500, nose strut with fork 4,500, pant 7,000.  Inside a pant n = 56, holes = 0 and bolts = 0 save half.
"""
from __future__ import annotations
import numpy as np

from .kernel import Bag, Mesh, Opening, Outline, fast, grid_normals, planar_cap, rotation_about
from .assemble import new_part, pivot
from .body import refine                                             # splits along a cut line only where it turns: door and well outlines stay cheap
from .surf import cut, rim, rounded_and, unit
from .details import (A, arm, aero_loop, bolt_circle, fan, hex_nut, landing_lamp, nseg, plate, rbox, rev, ring_axes, ring_plate, rod, seam, smooth_path, surface, tube, u1,
                      _grid, _runs, _surf, _tangents)

SQUAT = 0.006            # default flattening of a tyre where it stands (m) [inf: SF50 value]
Y = (0.0, 1.0, 0.0)


# ------------------------------------------------------------------------------------------------ tyre, wheel, brake
def flange_h(r_rim):
    """Height of a rim flange over the bead seat (m): 12 mm on a 6-inch wheel, 23 mm on an 18-inch one [inf]."""
    return 0.006 + 0.075 * r_rim


def tyre(c, R, W, r_rim, axis=Y, grooves=(-0.29, 0.0, 0.29), squat=SQUAT, ground=0.0, n=88, square=2.9, flange=None):
    """Tyre standing on `ground`: c = axle centre, R = height of the axle above the ground (the free radius is R + squat), W = width, r_rim = rim radius (m); grooves at these
    shares of W; square = exponent of the crown (2 = round, 4 = flat); flange = height of the rim's flange (m), None: flange_h().  Where it stands the tread lies flat on the ground and the side walls bulge, also at the 40-50 mm of a loaded tyre; above
    the axle it is round (the packer mirrors that half for the tyre in the air).  -> Bag (sidewalls, tread ribs, grooves)"""
    c, a = A(c), u1(axis)
    Rf, hw = R + squat, 0.5 * W
    h0 = Rf - r_rim
    rm = r_rim + 0.46 * h0                                                               # widest point
    crown = lambda s: rm + (Rf - rm) * (1 - np.clip(np.abs(s) / hw, 0, 1) ** square) ** (1 / 2.35)
    gw, gd, s_sh = max(0.0045, 0.030 * W), max(0.0040, 0.020 * W), 0.80 * hw
    n = max(16, 4 * int(round((n / 2 if fast() else n) / 4)))
    k = 3 if fast() else 5
    # contour from the inboard bead over the crown to the outboard bead: (s, r)
    u = np.sin(np.linspace(0, 1, k + 1) * np.pi / 2)
    up = [(x, float(crown(x))) for x in s_sh + (hw - s_sh) * u]                          # shoulder -> widest
    lo = [(hw * (1 - 0.23 * t ** 1.9), rm - (rm - r_rim - 0.2 * flange_h(r_rim)) * t) for t in np.linspace(0, 1, k + 1)[1:]]
    if flange is not None:                                                               # the side wall comes down inside a flange of this height
        lo = [(hw * (1 - 0.19 * t ** 1.9), rm - (rm - r_rim - flange) * t) for t in np.linspace(0, 1, k + 1)[1:]] + [(0.385 * W, r_rim + 0.2 * flange)]
    side = A(up + lo)
    ed = [-s_sh] + [v for g in sorted(grooves) for v in (g * W - gw / 2, g * W + gw / 2)] + [s_sh]
    rib = [np.linspace(ed[i], ed[i + 1], 3 if fast() else 4) for i in range(0, len(ed), 2)]
    s = np.r_[-side[::-1, 0], np.concatenate(rib), side[:, 0]]
    r = np.r_[side[::-1, 1], crown(np.concatenate(rib)), side[:, 1]]
    # deformation: along the spoke direction the ground lies at rg
    e1, e2 = ring_axes(a, (0, 0, -1.0))
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    end = np.arccos(np.clip((c[2] - ground) / Rf, -1, 1)) if e1[2] < -0.99 else 0.0          # where the tread leaves the ground: spokes on both sides of the two ends of the patch
    if end > 0.05:
        extra = np.r_[end * A([0.72, 0.86, 0.95, 1.04, 1.14, 1.28, 1.46]), -end * A([0.72, 0.86, 0.95, 1.04, 1.14, 1.28, 1.46])] % (2 * np.pi)
        th = th[np.min(np.abs((th[:, None] - extra[None] + np.pi) % (2 * np.pi) - np.pi), 1) > 0.07 * end]
        th = np.sort(np.r_[th, extra])
        n = len(th)
    er = np.cos(th)[:, None] * e1 + np.sin(th)[:, None] * e2
    down = -er[:, 2]
    rg = np.where(down > 0.15, (c[2] - ground) / np.maximum(down, 0.15), 9.9)
    dl = np.maximum(Rf - rg, 0.0)

    def put(s_, r_, depth=0.0):
        S, Q = s_[:, None], r_[:, None]
        H = np.minimum(rg, Rf) - r_rim
        x = np.clip((Q - r_rim) / np.maximum(H, 1e-3), 0, 1) * 0.90
        S2 = S * (1 + 0.50 * dl / h0 * np.sin(np.pi * x) ** 1.5)
        q = r_rim + (Q - r_rim) * (1 - 0.35 * dl / h0 * np.clip((Rf - Q) / h0, 0, 1))    # the wall settles a little
        kb = np.where(rg < 9.0, np.clip(0.30 * squat, 1e-5, 0.012), 1e-5)                 # the tread rolls off the ground over 15-20 mm, no kink at the ends of the patch
        h = np.maximum(kb - np.abs(q - rg), 0) / kb
        q = np.minimum(q, rg) - h * h * kb * 0.25 - depth
        P = c + S2[..., None] * a + q[..., None] * er[None]
        P[..., 2] = np.maximum(P[..., 2], ground)
        return P
    P = put(s, r)
    dup = np.r_[False, np.diff(s) == 0] & np.r_[False, np.diff(r) == 0]                  # shoulder points listed twice: one normal for both
    keep = np.nonzero(~dup)[0]
    own = np.cumsum(~dup) - 1
    N = grid_normals(P[keep], False, True)[own]
    if np.mean(N[:, n // 2] @ er[n // 2]) < 0:
        N = -N
    m = len(side)
    b = Bag([(Mesh.merge([_grid(P[:m], N[:m]), _grid(P[-m:], N[-m:])]), "tire")])
    ribs, i = [], m
    for q in rib:
        ribs.append(_grid(P[i:i + len(q)], N[i:i + len(q)]))
        i += len(q)
    b.add(Mesh.merge(ribs), "tire_tread")
    gr = []
    for g in grooves:
        e = A([g * W - gw / 2, g * W + gw / 2])
        T, B = put(e, crown(e)), put(e + [0.12 * gw, -0.12 * gw], crown(e), gd)
        B[..., 2] = np.maximum(B[..., 2], np.where(down[None] > 0.15, ground + gd * 0.9, -9))
        nr = np.broadcast_to(er, (2,) + er.shape)
        aa = np.broadcast_to(a, nr.shape)
        gr += [_grid(A([T[0], B[0]]), aa), _grid(B, nr), _grid(A([B[1], T[1]]), -aa)]
    return b.add(Mesh.merge(gr) if gr else None, "tire_groove")


def _web(c, a, r0, r1, dish, hole, m=24):
    """Annular web between radii r0 and r1 with a ring of holes; dish(r) = axial position; hole = (count, centre radius, half radial, half across, exponent, taper) or None.
    -> (web, walls of the holes 12 mm deep)"""
    e1, e2 = ring_axes(a)
    dn = lambda r: (dish(r + 1e-4) - dish(r - 1e-4)) / 2e-4

    def P(r, t):
        er = np.cos(t)[..., None] * e1 + np.sin(t)[..., None] * e2
        return A(c) + dish(r)[..., None] * a + r[..., None] * er, unit(a - dn(r)[..., None] * er)
    if not hole or hole[0] < 2:
        r = np.linspace(r0, r1, 5)
        t = np.linspace(0, 2 * np.pi, nseg(r1), endpoint=False)
        X, N = P(np.repeat(r[:, None], len(t), 1), np.repeat(t[None], len(r), 0))
        return _grid(X, N), None
    nh, rc, ha, hb, ex, tp = hole
    nh = int(nh)
    m = max(12, m // 2) if fast() else m if nh < 10 else 16
    na = max(2, m // 4)
    w = np.pi / nh
    # one sector: its border in (r, t), counted round once; the hole is met along the direction from its centre
    q = np.linspace(-1, 1, na + 1)[:-1]
    br = np.concatenate([np.full(na, r1), r1 + (r0 - r1) * (q + 1) / 2, np.full(na, r0), r0 + (r1 - r0) * (q + 1) / 2])
    bt = np.concatenate([q, np.full(na, 1.0), -q, np.full(na, -1.0)]) * w
    x, y = br * np.cos(bt) - rc, br * np.sin(bt)
    al = np.arctan2(y / hb, x / ha)
    ca, sa = np.cos(al), np.sin(al)
    k = (np.abs(ca) ** ex + np.abs(sa) ** ex) ** (-1 / ex)
    hx = ha * ca * k
    hy = hb * sa * k * (1 + tp * hx / ha)
    webs, walls = [], []
    for i in range(nh):
        t0 = 2 * np.pi * i / nh
        rows = []
        for f in (0.0, 0.45, 1.0):
            X_, Y_ = x * (1 - f) + hx * f + rc, y * (1 - f) + hy * f
            rows.append((np.hypot(X_, Y_), np.arctan2(Y_, X_) + t0))
        X, N = P(A([q_[0] for q_ in rows]), A([q_[1] for q_ in rows]))
        webs.append(_grid(X, N))
        ring = X[-1]
        d = np.roll(ring, -1, 0) - np.roll(ring, 1, 0)
        nw = unit(np.cross(a, d))
        if np.sum(nw * (ring - ring.mean(0))) > 0:
            nw = -nw
        walls.append(_grid(A([ring, ring - 0.012 * a]), A([nw, nw])))
    return Mesh.merge(webs), Mesh.merge(walls)


def wheel(c, r_rim, W, axis=Y, side=1, style="split", holes=8, hub_r=0.03, bolts=8, cap=None, material="wheel", flange=None):
    """Wheel inside a tyre of width W: rim flanges, barrel, dished face on `side` (+1 outboard toward +axis, -1, 0 both).  style 'split' (two bolted halves, light GA) | 'slotted' (openings near
    the rim, jets) | 'disc' (plain) | 'spoked'; holes and bolts = counts; cap = (radius, height) of a hub cap or None; flange as tyre().  -> Bag"""
    c, ax = A(c), u1(axis)
    fh, b = flange_h(r_rim) if flange is None else float(flange), Bag()
    rb = r_rim - 0.05 * r_rim - 0.002                                                    # inside of the barrel
    depth = {"split": 0.17, "slotted": 0.24, "disc": 0.30, "spoked": 0.22}[style] * W    # the web lies this far out from the middle
    hub_r = min(hub_r, 0.55 * rb)
    for sg in ((1, -1) if side == 0 else (side, -side)):
        a = sg * ax
        shown = side == 0 or sg == side
        fl = [(0.385 * W, r_rim + 0.75 * fh), (0.400 * W, r_rim + 0.97 * fh), (0.412 * W, r_rim + fh), (0.425 * W, r_rim + 0.80 * fh), (0.422 * W, r_rim + 0.30 * fh), (0.405 * W, r_rim - 0.03 * r_rim),
              (0.385 * W, rb)]
        b.add(rev(fl + ([(depth + 0.010, rb), (depth, rb - 0.006)] if shown else [(0.02 * W, rb)]), c, a, crease=50), material)
        if not shown:
            continue
        r1, r0 = rb - 0.006, 1.12 * hub_r
        bulge = 0.10 * (r1 - r0)
        dish = lambda r: depth + bulge * np.sin(np.pi * np.clip((r - r0) / (r1 - r0), 0, 1)) ** 2 * (0 if style == "split" else 1)
        rm, hr = 0.5 * (r0 + r1), 0.5 * (r1 - r0)
        nh = int(holes)
        pitch = np.pi * 2 * rm / max(nh, 1)
        spec = {"split": (nh, r0 + 0.60 * (r1 - r0), 0.52 * hr, min(0.52 * hr, 0.30 * pitch), 2.0, 0.0), "slotted": (nh, r0 + 0.62 * (r1 - r0), 0.55 * hr, 0.24 * pitch, 2.6, 0.45),
                "spoked": (nh, rm, 0.78 * hr, 0.36 * pitch, 3.5, 0.5), "disc": None}[style]
        web, wall = _web(c, a, r0, r1, dish, spec)
        b.add(web, material).add(wall, "wheel_main")
        if spec:
            b.add(rev([(0.35 * depth, rb), (0.35 * depth, hub_r)], c, a, nseg(rb, hi=40)), "black")                      # what shows through the holes
        top = 0.33 * W
        b.add(rev([(depth - 0.001, r0), (depth + 0.004, r0), (depth + 0.010, hub_r), (top - 0.004, 0.94 * hub_r), (top, 0.86 * hub_r), (top, 0.60 * hub_r), (top - 0.004, 0.56 * hub_r)], c, a, crease=30), material)
        if cap:
            cr, ch = cap
            t = np.linspace(0, np.pi / 2, 6)
            b.add(rev(np.r_[[(top - 0.004, cr)], np.stack([top + ch * (0.35 + 0.65 * np.sin(t)), cr * np.cos(t) ** 0.6], 1)], c, a, crease=70), "metal")
        else:
            b.add(rev([(top - 0.006, 0.57 * hub_r), (top + 0.006, 0.52 * hub_r), (top + 0.008, 0.40 * hub_r), (top + 0.008, 0)], c, a), "metal")
            b.add(hex_nut(c + (top + 0.008) * a, a, 0.30 * hub_r, 0.004), "steel_dark")
        if bolts:
            rbolt = r0 + (0.16 if style != "split" else 0.10) * (r1 - r0) if style != "slotted" else r0 + 0.12 * (r1 - r0)
            b.add(bolt_circle(c, a, float(dish(A(rbolt))), rbolt, int(bolts), 0.0046 + 0.010 * r_rim, 0.006), "cadmium")
    return b


def _arc_block(prof, c, a, e_r0, deg0, deg1):
    """Block swept round the axis a through c from deg0 to deg1 (0 = e_r0): prof = closed profile [(s, r)], counter-clockwise with s right and r up."""
    p = A(prof)[::-1]                                                                    # rev's convention: outside on the left = clockwise
    e2 = np.cross(a, e_r0)
    k = max(4, int(nseg(p[:, 1].max()) * abs(deg1 - deg0) / 360) + 1)
    t = np.radians(np.linspace(deg0, deg1, k))
    er = np.cos(t)[:, None] * e_r0 + np.sin(t)[:, None] * e2
    out = []
    for ix in _runs(p, 32, True)[0]:
        q = p[ix]
        tg = _tangents(q)
        out.append(_grid(c + q[:, 0, None, None] * a + q[:, 1, None, None] * er[None], -tg[:, 1, None, None] * a + tg[:, 0, None, None] * er[None], False))
    et = np.cross(a, er)
    for i, sg in ((0, -1), (-1, 1)):
        out.append(planar_cap(c + p[:, :1] * a + p[:, 1:] * er[i], sg * np.sign(deg1 - deg0) * et[i]))
    return Mesh.merge(out)


def brake(c, r_disc, side=-1, at=90.0, axis=Y, kind="single", line=None, offset=0.065):
    """Disc brake on `side` of the wheel: exposed disc and caliper at `at` degrees (0 = aft, 90 = up; 'single'), or a multi-disc pack in the hub ('pack'); offset = distance of the disc (the
    pack's outer end) from the wheel's middle (m); line = [points] brake hose or None.  -> Bag"""
    c, a = A(c), u1(axis) * side
    b = Bag()
    aft = u1(A(1.0, 0, 0) - a[0] * a)
    if a @ np.cross(aft, A(0, 0, 1.0)) < 0:                                              # `at` counts from aft to up on both sides
        sgn = -1.0
    else:
        sgn = 1.0
    d = lambda q: np.cos(np.radians(q)) * aft + np.sin(np.radians(q)) * sgn * np.cross(a, aft)
    if kind == "pack":
        L = min(0.055, 0.9 * offset)
        pr, z = [], offset - L
        for i in range(5):
            pr += [(z + 0.18 * L * i, r_disc * (1.0 if i % 2 else 0.93)), (z + 0.18 * L * i + 0.17 * L, r_disc * (1.0 if i % 2 else 0.93))]
        b.add(rev(pr, c, a), "brake_disc")
        b.add(rev([(offset - 0.012, 0.95 * r_disc), (offset, 0.95 * r_disc), (offset + 0.006, 0.88 * r_disc), (offset + 0.006, 0.42 * r_disc), (offset + 0.012, 0.36 * r_disc), (offset + 0.012, 0)], c, a), "brake_housing")
        for i in range(5):
            q = c + (offset + 0.006) * a + 0.66 * r_disc * d(at + 72 * i)
            b.add(rev([(-0.002, 0.17 * r_disc), (0.010, 0.17 * r_disc), (0.013, 0.13 * r_disc), (0.013, 0)], q, a), "brake_housing").add(hex_nut(q + 0.013 * a, a, 0.055 * r_disc, 0.004), "steel_dark")
    else:
        b.add(ring_plate(c + offset * a, a, 0.50 * r_disc, r_disc, 0.0085), "brake_disc")
        b.add(rev([(0.30 * offset, 0.56 * r_disc), (offset + 0.001, 0.56 * r_disc), (offset + 0.001, 0.50 * r_disc), (0.30 * offset, 0.50 * r_disc)], c, a), "steel_dark")
        o, R = offset, r_disc
        e0 = d(0)
        sw = 30.0 * sgn
        t0 = at * sgn
        prof = [(o - 0.016, 0.72 * R), (o - 0.007, 0.70 * R), (o - 0.007, R + 0.003), (o + 0.007, R + 0.003), (o + 0.007, 0.66 * R), (o + 0.026, 0.68 * R), (o + 0.031, 0.75 * R), (o + 0.031, R + 0.006),
                (o + 0.024, R + 0.013), (o - 0.011, R + 0.013), (o - 0.016, R + 0.007)]
        b.add(_arc_block(prof, c, a, e0, t0 - sw, t0 + sw), "brake_housing")
        q = c + (o + 0.030) * a + 0.85 * R * d(at)
        b.add(rev([(-0.004, 0.0215), (0.012, 0.0215), (0.015, 0.0185), (0.015, 0)], q, a), "brake_housing").add(rev([(0.014, 0.009), (0.019, 0.009), (0.019, 0)], q, a, 6), "steel_dark")
        for k in (-22, 22):
            b.add(hex_nut(c + (o + 0.0305) * a + 0.93 * R * d(at + k), a, 0.0062, 0.005), "cadmium")
        P = [c + (o + 0.012) * a + q_ for q_ in (0.80 * R * d(at - 17), 0.80 * R * d(at + 17), 0.030 * d(at + 75), 0.030 * d(at + 180), 0.030 * d(at - 75))]          # torque plate to the axle
        e1, e2 = d(0), np.cross(a, d(0))
        b.add(plate([((p - c) @ e1, (p - c) @ e2) for p in P], c + (o + 0.013) * a, e1, e2, 0.006), "steel_dark")
    if line is not None:
        b.add(tube(smooth_path(line, 4), 0.0040, 8), "black")
    return b


def _turns(b, c, tyre_d, holes):
    """Marks a Bag's meshes as turning about the axle through c, for turning(): .turn = (centre, rolling radius, equal openings).  The rolling radius of a loaded tyre is its free radius less a third of
    the flattening [inf]."""
    for m, _ in b.meshes:
        m.turn = (tuple(float(v) for v in c), float(tyre_d / 2 - max(tyre_d / 2 - float(c[2]), 0.0) / 3), int(holes))
    return b


def turning(parts) -> list:
    """The same parts with the wheels as movers of their own: what wheel_set(), main_leg(), oleo_nose() and castor_nose() built to turn (rim, hub, bolts, brake disc; both wheels of a twin axle) leaves
    gear_main_R / nose_steer for a child part wheel_main_R / wheel_nose, pivot kind 'wheel' (+ = rolls forward).  Call it in parked axes, before both() and before any mesh of the leg is moved.  Legs whose
    wheels nobody sees (inside fairings) can go without: three movers less.  -> new list"""
    out = []
    for p in parts:
        out.append(p)
        pid = {"nose_steer": "wheel_nose"}.get(p.id, p.id.replace("gear_main_", "wheel_main_"))
        mine = [(m, mat) for m, mat in p.meshes if getattr(m, "turn", None) is not None]
        if pid == p.id or not mine:
            continue
        c, r, n = mine[0][0].turn
        p.meshes[:] = [(m, mat) for m, mat in p.meshes if getattr(m, "turn", None) is None]
        out.append(new_part(pid, pivot("wheel", c, (0.0, -1.0, 0.0), r=round(r, 4), **({"strobe": n} if n > 1 else {})), parent=p.id).take(Bag(mine)))
    if len(out) == len(parts):
        raise ValueError("turning: no wheel found on gear_main_R / _L or nose_steer (a leg that was moved after it was built has lost the marks)")
    return out


def wheel_set(p_axle, tyre_d, tyre_w, rim_d, twin=0.0, brake_side=-1, style="split", squat=SQUAT, axle_r=0.017, n=72, axle_in=0.10, brake_at=60.0, disc_r=None, square=2.9, axis=Y, **wheel_kw):
    """Tyre(s), wheel(s), brake(s) and axle at p_axle (its height is set to tyre_d / 2 - squat above the ground when z is None; a given height sets the squat).  twin = distance between two
    tyre centres (0 = one wheel); brake_side 0 = no brake.  axle_in = length of the axle inboard of the wheel's middle (m); brake_at = place of the caliper (deg, 0 aft, 90 up); n = tyre
    segments; wheel_kw = holes, bolts, hub_r, cap, material, flange (its height, m) of wheel().  -> Bag"""
    p = [0.0 if v is None else float(v) for v in p_axle]
    if p_axle[2] is None:
        p[2] = tyre_d / 2 - squat
    p, a = A(p), u1(axis)
    R = min(p[2], tyre_d / 2)
    sq, rr = tyre_d / 2 - R, rim_d / 2
    b = Bag()
    jet = style in ("slotted", "spoked") and rr > 0.09
    wheel_kw.setdefault("hub_r", 0.030 if rr < 0.1 else 0.30 * rr)
    if jet:
        wheel_kw.setdefault("holes", 9 if rr < 0.17 else 12)
    for off in ((0.0,) if not twin else (-twin / 2, twin / 2)):
        q = p + off * a
        side = 1 if off >= 0 else -1
        holes = wheel_kw.get("holes", 8)
        b.take(tyre(q, R, tyre_w, rr, a, squat=sq, n=n, square=square, flange=wheel_kw.get("flange")), _turns(wheel(q, rr, tyre_w, a, 0 if not brake_side and not twin else side, style, **wheel_kw), p, tyre_d, holes))
        if brake_side:
            bs = brake_side if not twin else -side
            if jet:
                k = brake(q, 0.80 * rr, bs, brake_at, a, "pack", offset=0.36 * tyre_w)
            else:
                k = brake(q, disc_r or rr + 1.45 * flange_h(rr), bs, brake_at, a, "single", offset=0.425 * tyre_w + 0.010)
            _turns(Bag((m, mat) for m, mat in k.meshes if mat == "brake_disc"), p, tyre_d, holes)
            b.take(k)
    ends = (-axle_in, 0.20 * tyre_w) if not twin else (-twin / 2, twin / 2)
    if brake_side or twin or axle_in > 0.10:
        b.add(rod(p + ends[0] * a, p + ends[1] * a, axle_r), "steel")
    return b


# ------------------------------------------------------------------------------------------------ fixed legs
def _cuff(path, s0, s1, chord, t, flare=0.18, material="slot_upper", nose=0.40, k=None):
    """Streamlined sleeve round a leg between arc lengths s0 and s1 (m) of its path, flaring toward s0; its nose points forward."""
    q = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    at = lambda s: np.stack([np.interp(s, q, path[:, i]) for i in range(3)], -1)
    ss = np.linspace(s0, s1, k or max(4, int((s1 - s0) / 0.05) + 1))
    C = at(ss)
    T = unit(at(np.minimum(ss + 0.01, q[-1])) - at(np.maximum(ss - 0.01, 0)))
    f = unit(np.array([[1.0, 0, 0]]) - T[:, :1] * T)
    g = np.cross(T, f)
    lp = aero_loop(20 if fast() else 32, t / chord, 0.05)
    w = 1 + flare * np.exp(-(ss - s0) / 0.035)
    P = C[:, None] + ((lp[:, 0] - nose)[None] * chord * w[:, None])[..., None] * f[:, None] + (lp[:, 1][None] * chord * w[:, None])[..., None] * g[:, None]
    return Bag([(surface(P, True, ("from", P.reshape(-1, 3).mean(0))), material), (fan(P[-1], T[-1]), material)])


def leg_path(p0, p1, bow=0.0, n=14):
    """Axis of a spring leg: p0 to p1, its middle `bow` metres off the straight line toward outboard and up (an arch), - = sagging."""
    p0, p1 = A(p0), A(p1)
    d = p1 - p0
    o = u1([0.0, -d[2], d[1]] if abs(d[1]) + abs(d[2]) > 1e-6 else [0, 0, 1.0])
    t = np.linspace(0, 1, n if abs(bow) > 1e-4 else max(3, n // 2))
    return p0 + t[:, None] * d + (4 * bow * t * (1 - t))[:, None] * o


def spring_leg(p_body, p_axle, sections, bow=0.0, fairing=None, step=None, brake_line=True, material="slot_upper", inset=0.10):
    """Cantilever spring leg of a light single (tubular steel, flat steel or composite) from the body to the axle.
      sections   [(share along the leg, half width fore-aft m, half thickness m, exponent)] super-elliptic sections; exponent 2 = tube
      bow        bow of its middle off the straight line (m, + = arched: outboard and up)
      fairing    dict(length, chord, t[, material]) streamlined cuff at the body (length = the whole leg: a full fairing), or None;  step = dict(at, size=(fore-aft, across)) step pad or None
      inset      the leg ends this far inboard of the wheel's middle (m), where wheel_set's axle begins
    -> Bag"""
    ax = A([p_axle[0], p_axle[1], p_axle[2]])
    e = ax - [0, inset, 0]
    path = leg_path(p_body, e, bow, 14)
    s = A(sections)
    if s.shape[1] < 4:
        s = np.c_[s, np.full(len(s), 2.0)]
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    q = L / L[-1]
    hf, ht, ex = (np.interp(q, s[:, 0], s[:, i]) for i in (1, 2, 3))
    k0 = 0.0 if not fairing else max(0.0, (min(float(fairing["length"]), 0.97 * L[-1]) - 0.015) / L[-1])          # the covered part of the leg is left out
    m = q > k0 + 1e-6
    at0 = lambda v: np.r_[np.interp(k0, q, v), v[m]]
    b = Bag([(arm(np.stack([at0(path[:, i]) for i in range(3)], 1), np.stack([at0(hf), at0(ht), at0(ex)], 1)), material)])
    r = max(0.024, 1.15 * ht[-1])                                                       # axle fitting: a boss square to the axle with its bolts
    b.add(rod(e - [0, 0.012, 0], e + [0, 0.018, 0], r), material).add(rbox(e + [0, 0.012, 0], (2.4 * max(hf[-1], r), 0.012, 2.4 * r), 0.004, None, 1), "steel_dark")
    for dx in (-1, 1):
        for dz in (-1, 1):
            b.add(hex_nut(e + [dx * 0.85 * r, -0.004, dz * 0.80 * r], (0, -1, 0), 0.0055, 0.004), "cadmium")
    if fairing:
        fl = min(float(fairing["length"]), 0.97 * L[-1])
        b.take(_cuff(path, 0.0, fl, fairing["chord"], fairing["t"], fairing.get("flare", 0.18), fairing.get("material", material)))
    if step:
        c = A([np.interp(step["at"], q, path[:, i]) for i in range(3)])
        lx, ly = step["size"]
        top = np.interp(step["at"], q, ht) + 0.012
        c2 = c + [0, 0, top + 0.012]
        b.add(rbox(c2, (lx, ly, 0.010), 0.004, None, 1), "black").add(rod(c, c2, 0.010), "black").add(plate([(-lx * .45, -ly * .43), (lx * .45, -ly * .43), (lx * .45, ly * .43), (-lx * .45, ly * .43)], c2 + [0, 0, 0.0055], (1, 0, 0), Y, 0.0012), "black")
    if brake_line and not (fairing and fairing["length"] > 0.8 * L[-1]):
        k = np.linspace(0.02, 0.96, 8)
        P = A([np.interp(k, q, path[:, i]) for i in range(3)]).T + np.stack([np.interp(k, q, hf) + 0.003, 0 * k, 0 * k], 1)
        P = np.vstack([P, e + [0.045, 0.0, 0.035], e + [0.050, 0.5 * inset - 0.02, 0.060]])
        b.add(tube(P, 0.0034, 8), "black")
    return b


def _links(p0, p1, reach, direction, half, material):
    p0, p1, d = A(p0), A(p1), u1(direction)
    ax = u1(p1 - p0)
    d = u1(d - (d @ ax) * ax)
    y = np.cross(ax, d)
    k = 0.5 * (p0 + p1) + reach * d
    out = []
    for a in (p0 + 0.10 * reach * d, p1 + 0.10 * reach * d):
        v = u1(k - a)
        o = np.cross(y, v)
        L = float(np.linalg.norm(k - a))
        # an A-frame link: wide at the strut, narrow at the knee, a hole in the middle left out as a slot between two legs
        for sg in (-1, 1):
            out.append(arm([a + sg * half * y, a + 0.55 * L * v + sg * 0.52 * half * y, k + sg * 0.24 * half * y], [[0.30 * half, 0.20 * half], [0.24 * half, 0.17 * half], [0.30 * half, 0.17 * half]], fore=o, n=12))
        out.append(rod(a - 1.25 * half * y, a + 1.25 * half * y, 0.30 * half, n=12))
        out.append(arm([a + 0.60 * L * v - 0.5 * half * y, a + 0.60 * L * v + 0.5 * half * y], [[0.20 * half, 0.12 * half]] * 2, fore=o, n=8))
    out.append(rod(k - 0.62 * half * y, k + 0.62 * half * y, 0.36 * half, n=12))
    return Bag([(Mesh.merge(out), material), (hex_nut(k + 0.62 * half * y, y, 0.30 * half, 0.004), "steel_dark"), (hex_nut(k - 0.62 * half * y, -y, 0.30 * half, 0.004), "steel_dark")])


def torque_links(p0, p1, reach, direction=(1.0, 0.0, 0.0), half=0.026, material="gear_leg"):
    """Scissor links between two points of a strut, their knee `reach` metres out along `direction`; half = half width at the strut.  -> Bag"""
    return _links(p0, p1, reach, direction, half, material)


def _collar(p, d, r, h, material="gear_leg"):
    return (rev([(-h / 2, r - 0.003), (-h / 2 + 0.002, r), (h / 2 - 0.002, r), (h / 2, r - 0.003), (h / 2, 0.6 * r)], p, d), material)


def oleo_main(p_top, p_axle, r_cyl, r_piston, stroke_shown, links="aft", fairing=None, inset=0.10, material="gear_leg"):
    """Straight oleo main leg (fixed low-wing singles): cylinder, chrome piston of which `stroke_shown` metres are visible, torque links on 'aft' | 'fwd', upper fairing
    dict(length, chord, t[, material]) or None; the strut stands `inset` metres inboard of the wheel's middle.  -> Bag"""
    T, X = A(p_top), A([p_axle[0], p_axle[1], p_axle[2]])
    F = X - [0, inset, 0] + [0, 0, 1.25 * r_cyl]                                        # foot of the piston, above the axle
    d = u1(F - T)
    L = float(np.linalg.norm(F - T))
    s1 = L - stroke_shown
    at = lambda s: T + s * d
    b = Bag([(rev([(0, 0), (0, r_cyl), (s1 - 0.030, r_cyl), (s1 - 0.026, 1.14 * r_cyl), (s1 - 0.003, 1.14 * r_cyl), (s1, 1.08 * r_cyl), (s1, r_piston)], T, d), material)])
    b.add(rod(at(s1 - 0.01), at(L + 0.005), r_piston, cap=False), "chrome")
    foot = X - [0, inset, 0]
    b.add(arm([at(L - 0.012), 0.5 * (at(L) + foot), foot - [0, 0, 1.0 * r_piston]], [[1.35 * r_piston, 1.35 * r_piston], [1.35 * r_piston, 1.25 * r_piston], [1.1 * r_piston, 1.15 * r_piston]], e=2.4), material)
    b.add(rod(foot - [0, 1.5 * r_piston, 0], foot + [0, 1.9 * r_piston, 0], 1.05 * r_piston), material)
    if links:
        x = A(1.0 if links == "aft" else -1.0, 0, 0)
        p0, p1 = at(s1 - 0.016) + 1.05 * r_cyl * x, at(L - 0.004) + 1.2 * r_piston * x
        b.take(torque_links(p0, p1, 0.62 * np.linalg.norm(p1 - p0) + 0.012, x, 0.75 * r_cyl, material))
    if fairing:
        path = np.array([T, at(0.5 * L), at(L)])
        b.take(_cuff(path, 0.0, min(float(fairing["length"]), s1), fairing["chord"], fairing["t"], fairing.get("flare", 0.12), fairing.get("material", "slot_upper")))
    k = 1.0 if links != "aft" else -1.0
    P = [at(0.06) + [k * (r_cyl + 0.004), 0, 0], at(s1 - 0.02) + [k * (1.2 * r_cyl + 0.004), 0, 0], 0.5 * (at(s1) + foot) + [k * (r_cyl + 0.035), 0.01, 0], foot + [k * 0.045, 0.03, 0.05]]
    return b.add(tube(smooth_path(P, 5), 0.0038, 8), "black")


def _fork(kind, crown, d, X, tyre_d, tyre_w, r_p, twin, material, arm_side, tuck=0.0):
    """Fork from the crown (on the strut axis, just over the tyre) to the axle X.  -> Bag"""
    b = Bag()
    top = X[2] + 0.5 * tyre_d
    if kind == "twin":
        b.add(arm([crown - 0.02 * d, 0.5 * (crown + X), X - [0, 0, 1.1 * r_p]], [[1.4 * r_p, 1.35 * r_p], [1.35 * r_p, 1.25 * r_p], [1.2 * r_p, 1.2 * r_p]], e=2.3), material)
        return b.add(rod(X - [0, 1.7 * r_p, 0], X + [0, 1.7 * r_p, 0], 1.3 * r_p), material)
    w = 0.5 * tyre_w + 0.020 - 0.5 * tuck
    kh = max(1.0, r_p / 0.021)
    sides = (-1, 1) if kind == "two" else (arm_side,)
    f = u1(A(1.0, 0, 0) - d[0] * d)
    for sg in sides:
        q = [crown + 0.004 * d * 0, crown + [0, sg * 0.45 * w, -0.002 - 0.6 * tuck], [crown[0] + 0.25 * (X[0] - crown[0]), sg * 0.94 * w, top - 0.012 - tuck], [X[0] + 0.35 * (crown[0] - X[0]), sg * w, 0.45 * top + 0.55 * X[2]],
             [X[0], sg * w, X[2] - 0.020 * kh]]
        b.add(arm(smooth_path(q, 2 if fast() else 4), A([[0.034, 0.0165], [0.032, 0.0150], [0.026, 0.0115], [0.022, 0.0095], [0.021, 0.0090], [0.017, 0.0085]]) * kh, fore=f), material)
        b.add(rod(X + [0, sg * (w - 0.004), 0], X + [0, sg * (w + 0.013), 0], 0.016 * kh), "steel").add(hex_nut(X + [0, sg * (w + 0.012), 0], (0, sg, 0), 0.0115 * kh, 0.007), "steel_dark")
    b.add(rod(X - [0, w if kind == "two" or arm_side < 0 else 0.4 * tyre_w, 0], X + [0, w if kind == "two" or arm_side > 0 else 0.4 * tyre_w, 0], 0.0105 * kh), "steel")
    b.add(rev([(-0.030 * kh, 1.05 * r_p), (-0.028 * kh, 1.45 * r_p), (0.012, 1.50 * r_p), (0.016, 1.35 * r_p), (0.016, 0)], crown, d), material)
    return b


def oleo_nose(p_top, p_axle, fork="two", r_cyl=0.030, r_piston=0.021, stroke_shown=0.10, tyre_d=0.0, tyre_w=0.0, rim_d=0.0, twin=0.0, links="aft", pedal_deg=10.0, max_deg=None,
              damper=True, lamp=None, bar=None, trail=0.0, arm_side=-1, material="gear_leg", style=None, n=64, crown=0.030, link_lift=0.0, tuck=0.0, **wheel_kw):
    """Nose strut from p_top (on the airframe) to the axle.
      fork        'one' (single-sided arm, on arm_side) | 'two' (yoke) | 'twin' (axle through the strut foot, two wheels `twin` apart)
      links       torque links on 'aft' | 'fwd' | None;  damper = shimmy damper;  bar = steering rods up to the firewall [(p0, p1)] or None
      pedal_deg   steering angle at full rudder (a castering nose too: the angle it trails at [inf], design 2.2)
      lamp        dict(p=, r=[, d=, housing=, src=]) taxi lamp on the strut -> anchor 'taxi', or None;  a list of dicts: several lamps, the first has the anchor
      trail       the axle lies this far behind the strut's axis (m);  style, n, wheel_kw as wheel_set()
      crown       height of the fork's crown over the tyre (m), small when a wheel fairing covers it;  link_lift = the torque links end this far above the crown (m), clear of a fairing;
                  tuck = the fork's shoulders sit this much lower and half as much closer to the tyre (m), to go inside a fairing
    -> [Part gear_nose (no pivot; retract_leg gives it one), Part nose_steer (kind 'steer', axis down the strut: piston, fork, wheel)]"""
    T = A(p_top)
    X = A([p_axle[0], p_axle[1], tyre_d / 2 - SQUAT if p_axle[2] is None else p_axle[2]])
    d = u1(X - [trail, 0, 0] - T)
    at = lambda z: T + (z - T[2]) / d[2] * d
    crown = at(X[2] + 0.5 * tyre_d + float(crown)) if fork != "twin" else at(X[2] + 2.2 * r_piston)
    Lc = float(np.linalg.norm(crown - T))
    s1 = Lc - stroke_shown                                                              # lower end of the cylinder
    P = lambda s: T + s * d
    fix, st = Bag(), Bag()
    fix.add(rev([(0, 0), (0, r_cyl), (s1 - 0.034, r_cyl), (s1 - 0.030, 1.16 * r_cyl), (s1 - 0.004, 1.16 * r_cyl), (s1, 1.08 * r_cyl), (s1, r_piston)], T, d), material)
    st.add(rod(P(s1 - 0.015), P(Lc), r_piston, cap=False), "chrome")
    st.take(_fork(fork, crown, d, X, tyre_d, tyre_w, r_piston, twin, material, arm_side, tuck))
    f = u1(A(1.0, 0, 0) - d[0] * d)
    if links:
        x = f if links == "aft" else -f
        p0, p1 = P(s1 - 0.046) + 1.10 * r_cyl * x, P(Lc - link_lift) + 1.35 * r_piston * x
        st.take(torque_links(p0, p1, 0.60 * np.linalg.norm(p1 - p0) + 0.010, x, 0.80 * r_cyl, material))
        st.add(*_collar(P(s1 - 0.046), d, 1.22 * r_cyl, 0.020, material))
    if damper:
        q = P(max(0.35 * s1, s1 - 0.11)) + (r_cyl + 0.018) * (-f if links == "aft" else f)
        fix.add(rod(q - [0, 0.075, 0], q + [0, 0.035, 0], 0.0125), "steel").add(rod(q + [0, 0.030, 0], q + [0, 0.080, 0], 0.0052), "chrome").add(rbox(q + 0.010 * (f if links == "aft" else -f), (0.026, 0.024, 0.026), 0.004, None, 1), material)
    for p0, p1 in bar or ():
        fix.add(rod(p0, p1, 0.0085), material)
        for e in (p0, p1):
            fix.add(rod(A(e) - [0, 0.010, 0], A(e) + [0, 0.010, 0], 0.0125, n=12), "steel_dark")
    for i, la in enumerate([lamp] if isinstance(lamp, dict) else lamp or ()):
        r = la.get("r", 0.04)
        g = landing_lamp(la["p"], la.get("d", (-1.0, 0.0, 0.0)), "taxi", r, la.get("housing", "pod"), src=la.get("src", "[inf] on the nose strut"))
        if i:
            g.anchors = {}
        q = A(la["p"]) + [0.8 * r, 0, 0]
        near = P(float(np.clip((q - T) @ d, 0.0, s1 - 0.01)))
        (st if la.get("steer") else fix).take(g).add(arm([q, near], [[0.010, 0.012]] * 2, fore=(0, 0, 1), n=10), material)
    sty = style or ("slotted" if rim_d > 0.19 else "split")
    wheel_kw.setdefault("bolts", 6)
    wheel_kw.setdefault("holes", 6)
    wheel_kw.setdefault("hub_r", 0.024 if rim_d < 0.2 else 0.15 * rim_d)
    if twin:
        for sg in (-1, 1):
            q = X + [0, sg * twin / 2, 0]
            st.take(tyre(q, X[2], tyre_w, rim_d / 2, squat=tyre_d / 2 - X[2], n=n, flange=wheel_kw.get("flange")), _turns(wheel(q, rim_d / 2, tyre_w, side=sg, style=sty, **wheel_kw), X, tyre_d, wheel_kw["holes"]))
        st.add(rod(X - [0, twin / 2, 0], X + [0, twin / 2, 0], 0.75 * r_piston), "steel")
    else:
        st.take(tyre(X, X[2], tyre_w, rim_d / 2, squat=tyre_d / 2 - X[2], n=n, flange=wheel_kw.get("flange")), _turns(wheel(X, rim_d / 2, tyre_w, side=0, style=sty, **wheel_kw), X, tyre_d, wheel_kw["holes"]))
    ex = {} if max_deg is None else {"max_deg": max_deg}
    return [new_part("gear_nose").take(fix), new_part("nose_steer", pivot("steer", T, d, pedal_deg=pedal_deg, **ex)).take(st)]


def castor_nose(p_top, p_pivot, p_axle, sections, tyre_d, tyre_w, rim_d, trail_deg=10.0, material="slot_upper", bow=0.0, max_deg=None, n=64, **wheel_kw):
    """Free-castering nose gear (a sprung tube with a pivoted fork): fixed tube from p_top to p_pivot, fork and wheel below, the axle behind the pivot.  sections as spring_leg();
    trail_deg = the angle it is shown trailing at with full rudder; bow = arch of the tube (m).  -> [Part gear_nose, Part nose_steer]"""
    T, Q = A(p_top), A(p_pivot)
    X = A([p_axle[0], p_axle[1], tyre_d / 2 - SQUAT if p_axle[2] is None else p_axle[2]])
    d = T - Q
    o = u1(np.cross([0, 1.0, 0], d))
    o = o if o[2] > 0 else -o
    t = np.linspace(0, 1, 12)
    path = T - t[:, None] * d + (4 * bow * t * (1 - t))[:, None] * o
    s = A(sections)
    s = np.c_[s, np.full(len(s), 2.0)] if s.shape[1] < 4 else s
    fix = Bag([(arm(path, np.stack([np.interp(t, s[:, 0], s[:, i]) for i in (1, 2, 3)], 1), fore=(0, 0, 1.0)), material)])
    r = max(0.024, 1.1 * s[-1, 1])
    fix.add(rev([(-0.045, 0), (-0.045, 0.8 * r), (-0.040, r), (0.028, r), (0.030, 0.9 * r)], Q, (0, 0, -1)), material)
    st = Bag()
    st.add(rev([(0.028, 1.12 * r), (0.040, 1.12 * r), (0.046, 1.0 * r), (0.052, 0)], Q, (0, 0, -1)), "steel_dark")
    w = 0.5 * tyre_w + 0.016
    top = X[2] + 0.5 * tyre_d
    y0 = min(Q[2] - 0.050, top + 0.030)
    for sg in (-1, 1):
        q = [[Q[0], 0, y0], [Q[0] + 0.02, sg * 0.70 * w, y0 - 0.004], [Q[0] + 0.30 * (X[0] - Q[0]), sg * w, y0 - 0.055], [X[0] - 0.02, sg * w, X[2] + 0.035], [X[0] + 0.012, sg * w, X[2] - 0.016]]
        st.add(arm(smooth_path(q, 2 if fast() else 4), [[0.026, 0.013], [0.024, 0.012], [0.021, 0.0085], [0.019, 0.0075], [0.015, 0.007]], fore=(1.0, 0, 0)), "gear_leg")
        st.add(hex_nut(X + [0, sg * (w + 0.006), 0], (0, sg, 0), 0.012, 0.008), "steel_dark")
    st.add(rod(X - [0, w + 0.006, 0], X + [0, w + 0.006, 0], 0.0105), "steel")
    wheel_kw.setdefault("bolts", 6)
    wheel_kw.setdefault("holes", 6)
    wheel_kw.setdefault("hub_r", 0.024)
    st.take(tyre(X, X[2], tyre_w, rim_d / 2, squat=tyre_d / 2 - X[2], n=n, flange=wheel_kw.get("flange")), _turns(wheel(X, rim_d / 2, tyre_w, side=0, **wheel_kw), X, tyre_d, wheel_kw["holes"]))
    ex = {} if max_deg is None else {"max_deg": max_deg}
    return [new_part("gear_nose").take(fix), new_part("nose_steer", pivot("steer", Q, (0, 0, -1), pedal_deg=trail_deg, note="castering", **ex)).take(st)]


# ------------------------------------------------------------------------------------------------ wheel fairing
def fairing_lines(outline, radii, half, tail_r=0.013):
    """lines= of pant() for a wheel fairing drawn as a side view of straight sides: outline = its corners in metres from the axle, front to rear over the top and back below (params.sides()), radii = one per
    corner: a large one makes a fair curve, a small one (under 3 cm) a crease; the front corner needs one; the rearmost corner is the apex of the tail, closed with the radius tail_r.
    half = [(share of the length, half width)].  -> dict(crown, keel, half, corners, apex)"""
    C, R = A(outline), A(radii)
    i, j = int(C[:, 0].argmin()), int(C[:, 0].argmax())
    sharp = (R < 0.03) & (np.arange(len(C)) != i)
    ring = Outline.poly(C, np.where(sharp, 0.0, R), 24).pts
    ring = np.roll(ring, -int(ring[:, 0].argmin()), 0)
    ring = np.vstack([ring, ring[:1]])
    k = int(ring[:, 0].argmax())
    two = sorted((ring[:k + 1], ring[k:][::-1]), key=lambda q: -q[:, 1].mean())            # crown, keel: from the nose to the apex
    x0, apex = float(ring[0, 0]), C[j]
    a = [np.arctan2(*(np.abs(C[(j + d) % len(C)] - apex))[::-1]) for d in (-1, 1)]         # steepness of the two chamfers
    x1 = float(apex[0]) - tail_r * np.tan(0.5 * (np.pi - a[0] - a[1])) * 0.5 * (np.cos(a[0]) + np.cos(a[1]))
    out = {}
    corners = {}
    for name, q in zip(("crown", "keel"), two):
        on = [float(c[0]) for c, s_ in zip(C, sharp) if s_ and c[0] < x1 - 1e-6 and np.min(np.hypot(*(q - c).T)) < 1e-6]
        x = np.unique(np.r_[x0 + (x1 - x0) * (1 - np.cos(np.linspace(0, np.pi / 2, 20))), on])
        x = x[np.r_[True, np.diff(x) > 1e-3]]
        out[name], corners[name] = np.stack([x, np.interp(x, *q.T)], 1), tuple(sorted(on))
    h = A(half)
    x = x0 + h[:, 0] * (x1 - x0)
    return dict(out, half=np.stack([x, h[:, 1]], 1), corners=corners, apex=tuple(apex))


def pant(p_axle, L, W, H, cut_z, step=0.02, nose_x=0.42, tail="pointed", top=0.55, leg=None, split_z=None, material="livery_side", tyre_size=None, max_x=0.40, tail_w=None, gap=0.012, n_top=2.05, lines=None):
    """Wheel fairing round a wheel as a Body, so that it carries the livery: length L, width W, height H (m); lower edge cut_z above the ground, open over the tyre with an inner
    reveal; nose_x = share of L ahead of the axle; tail 'pointed' | 'blunt'; top = share of H above the axle; leg = (r_fore, r_side) hole for the leg on top or None; split_z = height of the
    parting line (seam) or None.
      tyre_size  (diameter, width) of the wheel inside: the slot in the floor is `gap` wider than it (None: guessed from the axle's height and W)
      n_top      exponent of the upper half's section (2 = ellipse, 2.5 = squarer);  max_x = share of L where it is thickest;  tail_w = share of the thickness left at the tail (None: 0.45 blunt, 0.03 pointed)
      lines      dict(crown=[(dx, dz)], keel=[(dx, dz)], half=[(dx, w)], corners=dict(crown=(dx, ...), keel=(dx, ...))): the fairing's own side view and half widths in metres from the axle, front to rear,
                 in place of L, W, H, nose_x, top, tail and max_x (a chamfered tail, a straight ramp in front); corners = where a line bends sharply.  Crown and keel meet at the front; behind, what is left
                 between them is closed by a flat end, or, with apex = (dx, dz) where the two would meet, by a round edge tangent to both.  fairing_lines() makes the dict from a drawing of straight sides.
                 cut_z = height of the keel over the ground at the axle
    A tyre that would stand out of the fairing raises ValueError with the missing millimetres.
    -> (Bag, Body in parked axes built about y = 0: a main wheel's fairing lies at y + p_axle[1])"""
    from .body import Body
    X = A(p_axle)
    x0, x1, zt, zb = X[0] - nose_x * L, X[0] + (1 - nose_x) * L, X[2] + top * H, X[2] - (1 - top) * H
    blunt = tail == "blunt"
    tw = tail_w if tail_w is not None else (0.45 if blunt else 0.03)
    u = np.r_[0.0, 0.004, 0.016, 0.04, 0.08, 0.14, 0.22, 0.31, 0.40, 0.50, 0.60, 0.70, 0.80, 0.90, 1.0]
    m = max_x
    shape = np.where(u < m, np.sqrt(np.clip(1 - ((m - u) / m) ** 2, 0, 1)) ** 0.95, 1 - (1 - tw) * np.clip((u - m) / (1 - m), 0, 1) ** (2.0 if blunt else 1.7))
    if not blunt:
        shape[-1] = 0.0
    x = x0 + u * L
    zc = X[2] + (0.5 * (zt + zb) - X[2]) * 0.5 + (0.03 * H * np.clip((u - m) / (1 - m), 0, 1) ** 2 if blunt else 0.10 * H * np.clip((u - m) / (1 - m), 0, 1) ** 2)
    crown = zc + (zt - zc[0]) * shape
    keel = zc - (zc[0] - zb) * shape
    k = 0.030
    q = np.maximum(k - np.abs(keel - cut_z), 0) / k
    keel = np.where(shape > 0, np.minimum(np.maximum(keel, cut_z) + q * q * k * 0.25, zc), zc)
    flat = np.clip((cut_z - (zc - (zc[0] - zb) * shape)) / (0.35 * H), 0, 1)              # where the floor cuts deep, the lower half is squarer
    if lines:
        q_ = {n_: A(lines[n_]) for n_ in ("crown", "keel", "half")}
        x0, x1, blunt = X[0] + q_["crown"][0, 0], X[0] + q_["crown"][-1, 0], True
        L, W = x1 - x0, 2 * float(q_["half"][:, 1].max())
        for n_ in ("crown", "keel"):
            q_[n_] = q_[n_] + [X[0], X[2]]
        q_["half"] = q_["half"] + [X[0], 0.0]
        x = np.unique(np.r_[q_["crown"][:, 0], q_["keel"][:, 0], np.linspace(x0, x1, 15)])
        up, lo = np.interp(x, *q_["crown"].T), np.interp(x, *q_["keel"].T)
        cr = {n_: tuple(X[0] + float(v) for v in w_) for n_, w_ in dict(lines.get("corners", {})).items()}
        deep = np.clip((up - lo) / float((up - lo).max()), 0, 1)
        cr["zmw"] = tuple(sorted({v for w_ in cr.values() for v in w_}))
        nt, nb = [(x0, n_top), (x1, n_top)], list(zip(x, 2.4 + 6.0 * deep ** 2))
        if lines.get("apex") is not None and all(cr.get(n_) for n_ in ("crown", "keel")):    # a chamfer cuts the body off in a plane: its sections keep the full width, their corners grow sharp towards the edge
            a, b_ = cr["crown"][-1], cr["keel"][-1]
            nt = [(x0, n_top), (a, n_top), (0.5 * (a + x1), 2.6 * n_top), (x1, 16.0)]
            at = float(np.interp(b_, *A(nb).T))
            nb = [v for v in nb if v[0] < b_ - 1e-6] + [(b_, at), (0.5 * (b_ + x1), 0.5 * (at + 16.0)), (x1, 16.0)]
            cr["n_top"], cr["n_bot"] = (a,), (b_,)
        B = Body(crown=q_["crown"], keel=q_["keel"], half=q_["half"], zmw=list(zip(x, 0.52 * up + 0.48 * lo)), n_top=nt, n_bot=nb, creases=cr, ends=("tip", "open"))
    B = B if lines else Body(crown=list(zip(x, crown)), keel=list(zip(x, keel)), half=list(zip(x, 0.5 * W * shape)), zmw=list(zip(x, np.maximum(zc, keel + 0.25 * (crown - keel)))), n_top=n_top,
             n_bot=list(zip(x, 2.1 + 1.6 * flat)), ends=("tip", "open" if blunt else "tip"))
    td, twd = tyre_size or (2.05 * X[2], 0.62 * W)
    y0 = X[1]                                                                           # the Body is symmetric about y = 0; it is moved to the wheel afterwards
    f = np.linspace(0.05, 0.95, 13)                                                      # does the tyre fit?
    for s, r in ((0.0, td / 2), (0.33 * twd, 0.965 * td / 2), (0.44 * twd, 0.90 * td / 2)):
        q = np.stack([X[0] + r * np.cos(np.pi * f), np.full(13, s), X[2] + r * np.sin(np.pi * f)], 1)
        g = B.implicit(q)
        i = int(np.argmax(g))
        if g[i] > -0.003:
            raise ValueError(f"pant: a tyre {td:.3f} x {twd:.3f} m stands out of the fairing by {1000 * g[i] + 3:.0f} mm (3 mm air wanted) at {q[i, 0] - X[0]:+.3f} m from the axle, "
                             f"y {s:.3f}, {q[i, 2]:.3f} m above ground: raise `top` or H, widen W or n_top")
    a = np.sqrt(max((td / 2) ** 2 - (X[2] - cut_z) ** 2, (0.3 * td) ** 2)) + gap + 0.004
    a, hw = min(a, 0.42 * L), twd / 2 + gap
    ys = float(B.side_y(X[0], cut_z + 0.004))
    if hw < 0.94 * ys:                                                                   # a slot in the floor
        slot = Outline.rrect(X[0], 0.0, a, hw, 0.45 * twd)
        field = lambda P: np.where(P[:, 2] < X[2], slot.sdf(P[:, 0], P[:, 1]), 1.0)
    else:                                                                                # a slim fairing: open right across, level lower edge where the tyre just fits
        zs = np.linspace(cut_z + 0.004, cut_z + 0.06, 30)
        zo = float(zs[np.argmax(B.side_y(np.full(30, X[0]), zs) >= min(hw, 0.985 * 0.5 * W))])
        field = lambda P: rounded_and(np.abs(P[:, 0] - X[0]) - a, P[:, 2] - zo, 0.03)
    ops = [Opening("slot", B.metric(field), 0.018)]
    if leg:
        r1, r2, dx, dy = (tuple(leg) + (0.0, 0.0))[:4]
        ops.append(Opening("leg", B.metric(lambda P: np.where(P[:, 2] > X[2], (np.hypot((P[:, 0] - X[0] - dx) / r1, (P[:, 1] - dy) / r2) - 1) * min(r1, r2), 1.0)), 0.012))
    pcs = B.skin(ops, step=step, around=60, sag=1.0)                                       # even grid: no splitting by curvature (it opens slits at the tip)
    b = Bag([(pcs["skin"], material)])
    for nm in ("slot", "leg"):
        if pcs.get(nm) is not None:
            w = rim(pcs[nm], 0.018 if nm == "slot" else 0.006)
            b.add(w.flipped() if w is not None else None, "black")
    for nm, deep in (("slot", 0.016), ("leg", 0.005)):                                      # a dark floor just inside every opening, the tyre and the leg come through it: nothing of the inside shows
        if pcs.get(nm) is not None:
            q = B.surf.finish(pcs[nm], -deep)
            b.add(Mesh(q.V, q.F, q.N), "black")
    if blunt:
        r = B.section(np.full(48, x1), np.arange(48) / 48)
        c = r.mean(0)
        rr = [c + (r - c) * f + [dx, 0, 0] for f, dx in ((1.0, 0.0), (0.985, 0.0035), (0.95, 0.005), (0.5, 0.006))]                    # softly rounded edge
        if lines and lines.get("apex") is not None:                                          # two chamfers that meet: one round edge, a parabola tangent to both (a flat strip stood out like a thorn)
            az, up, lo = X[2] + float(lines["apex"][1]), float(B.z_top(x1)), float(B.z_bot(x1))
            dx, c = X[0] + float(lines["apex"][0]) - x1, A([x1, 0.0, 0.25 * (up + lo) + 0.5 * az])
            rr = []
            for s_ in np.linspace(0, 0.42, 5):                                                # s_ = 0.5: the edge itself, dx / 2 behind the last section; closed flat just before it
                f = lambda e: ((1 - s_) ** 2 * e + 2 * s_ * (1 - s_) * az + s_ * s_ * (lo if e == up else up) - c[2]) / (e - c[2])
                rr.append(np.stack([np.full(len(r), x1 + 2 * s_ * (1 - s_) * dx), r[:, 1] * (1 - 0.02 * s_), c[2] + (r[:, 2] - c[2]) * np.where(r[:, 2] > c[2], f(up), f(lo))], 1))
        b.add(surface(A(rr), True, (1, 0, 0)), material).add(fan(rr[-1], (1, 0, 0)), material)
    if split_z is not None:
        xs = np.linspace(x0, x1 if not lines else min([x1, *(v for n_ in ('crown', 'keel') for v in cr.get(n_, ()) if v > X[0])]), 4000)          # not round a chamfered tail
        on = xs[B.side_y(xs, np.full(4000, split_z)) > 1e-4]
        xs = on[0] + 2e-4 + (on[-1] - on[0] - 4e-4) * np.linspace(0, 1, 160) ** 2 if len(on) else on
        for sg in (-1, 1) if len(on) else ():
            b.take(seam(B, np.stack([xs, B.t_of(xs, np.full(160, split_z), sg)], 1)))
    M = np.eye(4)
    M[1, 3] = y0
    return b.moved(M), B


# ------------------------------------------------------------------------------------------------ retractable gear
def main_leg(kind, trunnion, p_axle, tyre_d, tyre_w, rim_d, twin=0.0, knee=None, r=0.032, lamp=None, inset=None, stroke_shown=0.10, links="aft", r_piston=None, style="slotted", span=0.10,
             material="gear_leg", **kw):
    """Main leg of a jet without its pivot.  kind 'trailing' (leg to `knee`, trailing arm to the axle, shock absorber between) | 'oleo' (straight strut, torque links); wheels as wheel_set() (kw).
      r       radius of the leg (m);  span = half length of its retraction bearing (m);  inset = distance of the leg's plane inboard of the wheel (None: clear of tyre and brake; twin 0)
      lamp    as oleo_nose()
    -> Bag"""
    T = A(trunnion)
    X = A([p_axle[0], p_axle[1], tyre_d / 2 - SQUAT if p_axle[2] is None else p_axle[2]])
    if inset is None:
        inset = 0.0 if twin else 0.5 * tyre_w + 0.6 * r + 0.012
    b = Bag()
    b.add(rod(T - [span, 0, 0], T + [span, 0, 0], 0.80 * r), material)
    for s in (-1, 1):
        b.add(rod(T + [s * span * 0.86 - 0.014, 0, 0], T + [s * span * 0.86 + 0.014, 0, 0], 1.10 * r), material)
    if kind == "trailing":
        K = A(knee)
        E = X - [0, inset, 0]
        Kp = A([K[0], E[1], K[2]])                                                      # the knee lies in the plane of the arm
        path = smooth_path([T, T + 0.25 * (Kp - T) + [0, 0.15 * (T[1] - Kp[1]), 0], T + 0.70 * (Kp - T), Kp + 0.02 * u1(T - Kp)], 4 if fast() else 7)
        b.add(arm(path, A([[1.45, 1.20], [1.15, 1.08], [1.02, 0.94], [1.02, 0.92], [1.15, 0.95], [1.15, 0.90]]) * r), material)
        for f in (0.30, 0.72):
            c = A([np.interp(f, np.linspace(0, 1, len(path)), path[:, i]) for i in range(3)])
            b.add(*_collar(c, u1(Kp - T), 1.32 * r, 0.016, material))
        v = u1(E - Kp)
        up = u1(np.cross(v, [0, 1.0, 0]))
        up = up if up[2] > 0 else -up
        m1, m2 = Kp + 0.42 * (E - Kp) + 0.10 * np.linalg.norm(E - Kp) * up * 0.6, Kp + 0.80 * (E - Kp) + 0.02 * up
        b.add(arm(smooth_path([Kp - 0.35 * r * v, m1, m2, E + 0.25 * r * v], 4 if fast() else 7), A([[1.05, 0.60], [1.02, 0.58], [0.88, 0.54], [0.90, 0.54], [0.75, 0.52]]) * r, fore=(0, 0, 1.0)), material)
        for s in (-1, 1):                                                               # clevis cheeks and the pivot bolt
            c = Kp + [0, s * 0.80 * r, 0]
            b.add(arm([c + 1.5 * r * u1(T - Kp), c, c - 1.15 * r * u1(T - Kp)], A([[0.85, 0.20], [1.12, 0.20], [0.55, 0.20]]) * r, n=16), material)
        b.add(rod(Kp - [0, 1.25 * r, 0], Kp + [0, 1.25 * r, 0], 0.45 * r), "steel").add(hex_nut(Kp - [0, 1.25 * r, 0], (0, -1, 0), 0.55 * r, 0.005), "steel_dark")
        b.add(rod(E - [0, 0.55 * r, 0], E + [0, 0.90 * r, 0], 0.98 * r), material)
        s1 = T + 0.12 * (Kp - T) + [1.9 * r, 0.5 * (Kp[1] - T[1]) * 0.2, 0]              # shock absorber from the leg's head to the arm just ahead of the axle
        s2 = Kp + 0.86 * (E - Kp) + 0.95 * r * up
        d = u1(s2 - s1)
        LL = float(np.linalg.norm(s2 - s1))
        b.add(rev([(0.35 * r, 0), (0.35 * r, 0.80 * r), (0.58 * LL, 0.80 * r), (0.585 * LL, 0.92 * r), (0.625 * LL, 0.92 * r), (0.63 * LL, 0.80 * r), (0.63 * LL, 0.4 * r)], s1, d), material)
        b.add(rod(s1 + 0.62 * LL * d, s2 - 0.4 * r * d, 0.48 * r, cap=False), "chrome")
        for q in (s1, s2):
            b.add(rod(q - [0, 0.55 * r, 0], q + [0, 0.55 * r, 0], 0.62 * r), material)
        b.add(arm([T + 0.10 * (Kp - T), s1], [[0.80 * r, 0.40 * r], [0.60 * r, 0.38 * r]], fore=(0, 0, 1)), material)
        hose = smooth_path([T + [0.9 * r, 0, -0.05], T + 0.55 * (Kp - T) + [1.25 * r, 0, 0], Kp + [1.2 * r, -0.9 * r, 0.10 * (T[2] - K[2])], 0.5 * (Kp + E) + 0.035 * up - [0, 0.7 * r, 0], E + [0.01, 0, 1.2 * r]], 5)
        b.add(tube(hose, 0.0042, 8), "black")
    elif kind == "oleo":
        F = X - [0, inset, 0]
        d = u1(F - T)
        rp = r_piston or 0.72 * r
        L = float(np.linalg.norm(F - T)) - 1.1 * rp
        s1 = L - stroke_shown
        P = lambda s: T + s * d
        b.add(rev([(0.0, 0), (0.0, 1.15 * r), (0.10 * L, 1.18 * r), (0.16 * L, r), (s1 - 0.045, r), (s1 - 0.040, 1.13 * r), (s1 - 0.004, 1.13 * r), (s1, 1.05 * r), (s1, rp)], T, d, crease=25), material)
        b.add(rod(P(s1 - 0.01), P(L), rp, cap=False), "chrome")
        b.add(arm([P(L - 0.02), P(L + 0.4 * rp), F - [0, 0, 1.0 * rp]], [[1.30 * rp, 1.30 * rp], [1.35 * rp, 1.25 * rp], [1.05 * rp, 1.05 * rp]], e=2.3), material)
        b.add(rod(F - [0, 1.5 * rp, 0], F + [0, 1.5 * rp, 0], 1.12 * rp), material)
        x = A(1.0 if links != "fwd" else -1.0, 0, 0)
        if links:
            p0, p1 = P(s1 - 0.022) + 1.05 * r * x, P(L - 0.005) + 1.15 * rp * x
            b.take(torque_links(p0, p1, 0.55 * np.linalg.norm(p1 - p0) + 0.015, x, 0.80 * r, material))
        b.add(tube(smooth_path([P(0.12 * L) - 1.1 * r * x, P(0.6 * s1) - 1.1 * r * x, P(s1 - 0.01) - 1.25 * r * x, 0.5 * (P(s1) + F) - (r + 0.05) * x, F - 1.4 * rp * x + [0, 0, 0.6 * rp]], 5), 0.0045, 8), "black")
    else:
        raise ValueError(f"main_leg: kind {kind!r}")
    for i, la in enumerate([lamp] if isinstance(lamp, dict) else lamp or ()):
        g = landing_lamp(la["p"], la.get("d", (-1.0, 0.0, 0.0)), la.get("kind", "landR"), la.get("r", 0.04), la.get("housing", "pod"), src=la.get("src", "[inf] on the main leg"))
        b.take(g if not i else Bag(g.meshes))
    kw.setdefault("axle_r", 0.55 * r)
    kw.setdefault("axle_in", inset + 0.3 * r)
    return b.take(wheel_set(X, tyre_d, tyre_w, rim_d, twin=twin, style=style, **kw))


def retract_leg(name, trunnion, axis, angle, leg, doors=(), braces=()):
    """Make a leg move.
      name       'gear_main_R' | 'gear_nose';  trunnion = point on the retraction axis;  axis, angle: right-handed `angle` degrees about `axis` = retracted
      leg        Bag (main_leg, with leg-mounted doors taken into it) or the [gear_nose, nose_steer] list of oleo_nose()
      doors      Parts of gear_door();  braces = [Part] lists of brace()
    -> [Part <name> (kind 'gear'), its children, doors, braces]"""
    pv = pivot("gear", trunnion, axis, retract=float(angle))
    if isinstance(leg, (list, tuple)):
        top, kids = leg[0], list(leg[1:])
        b = Bag(top.meshes)
        b.anchors = dict(top.info.get("light_anchors", {}))
        out = [new_part(name, pv, info={k: v for k, v in top.info.items() if k != "light_anchors"}).take(b)] + kids
    else:
        out = [new_part(name, pv).take(leg)]
    out += [d for d in doors if d is not None]
    for q in braces:
        out += list(q) if isinstance(q, (list, tuple)) else [q]
    return out


def stowed(leg_parts, angle=None):
    """Vertices (n, 3) of a retract_leg() result with the gear up (its doors and braces left out): to check a well.  angle overrides the pivot's."""
    g = leg_parts[0]
    pv = g.pivot
    M = rotation_about(pv["axis"], np.radians(pv["retract"] if angle is None else angle), pv["origin"])
    V = np.vstack([m.V for p in leg_parts if p is g or p.id == "nose_steer" for m, _ in p.meshes])
    return V @ M[:3, :3].T + M[:3, 3]


def _patch(surface_, outline, h=0.022, lower=True):
    """The piece of a skin inside an outline (plan view, lower or upper face) as a Mesh with UV."""
    from .details import _domain, _grid_uv
    s = _surf(surface_)
    uv, P, N = _grid_uv(surface_)
    sg = -1.0 if lower else 1.0
    m = (N[:, 2] * sg > 0.02) & (P[:, 0] > outline.lo[0] - 0.05) & (P[:, 0] < outline.hi[0] + 0.05) & (P[:, 1] > outline.lo[1] - 0.05) & (P[:, 1] < outline.hi[1] + 0.05)
    if not m.any():
        raise ValueError("gear door: the outline lies off the skin")
    (u0, u1_), (v0, v1) = _domain(surface_)
    du, dv = (u1_ - u0) / 139, (v1 - v0) / 139
    a, b = uv[m].min(0) - [du, dv], uv[m].max(0) + [du, dv]
    a[0], b[0] = max(a[0], u0), min(b[0], u1_)
    if s.vlim is not None or hasattr(surface_, "pf"):
        a[1], b[1] = max(a[1], v0), min(b[1], v1)
    k = np.clip((outline.hi - outline.lo) / 0.07, 4, 40).astype(int) + 1
    q = np.abs(s.frame(0.5 * (a + b)[None])[0][0])                                       # does u run along x or along y?
    ku, kv = (k[0], k[1]) if q[0] >= q[1] else (k[1], k[0])
    g = s.grid(np.linspace(a[0], b[0], ku), np.linspace(a[1], b[1], kv))
    fld = s.metric(lambda Q: outline.sdf(Q[:, 0], Q[:, 1]))
    fn = lambda Q, uv_: np.where(s.N(uv_)[:, 2] * sg > 0, fld(Q, uv_), 1.0)
    g = refine(s, g, [(fn, h * (2 if fast() else 1))], levels=5, sag=0.0006)
    return s, cut(s, g, fn)[0]


def gear_door(name, surface, outline, hinge, open, seq="transit", rest=0.0, t=0.006, material="livery_side", lower=True, inner="gear_bay"):
    """Door cut from a skin: surface = Surf or Body / Wing it closes, outline = Outline in plan view (x, y), hinge = (p0, p1) of the hinge line, open (deg, signed, right-handed about
    p0 -> p1), seq 'transit' (open only while the gear travels) | 'down' (open whenever the leg is down), rest = share of the opening the geometry is built at (1 = built open).
    -> Part gear_door_<name> (kind 'gear_door')"""
    s, m = _patch(surface, outline, lower=lower)
    skin_ = Mesh(m.V, m.F, m.N)
    ins = s.finish(Mesh(m.V, m.F, m.N, m.UV), -t).flipped()
    b = Bag([(skin_, material), (rim(m, t, lead=min(0.0018, 0.3 * t)), material), (Mesh(ins.V, ins.F, ins.N), inner)])
    g2 = lambda P, uv: outline.sdf(P[:, 0], P[:, 1]) + 0.22 * float(min(outline.hi - outline.lo))          # stiffening pan on the inner face
    pan = cut(s, refine(s, m, [(g2, 0.03)], levels=2), g2)[0]
    if pan is not None:
        q = s.finish(Mesh(pan.V, pan.F, pan.N, pan.UV), -t - 0.010).flipped()
        b.add(Mesh(q.V, q.F, q.N), inner).add(rim(s.finish(Mesh(pan.V, pan.F, pan.N, pan.UV), -t), 0.010), inner)
    p0, p1 = A(hinge[0]), A(hinge[1])
    ax = p1 - p0
    if open and (skin_.V @ rotation_about(ax, np.radians(open), p0)[2, :3]).mean() + rotation_about(ax, np.radians(open), p0)[2, 3] > skin_.V[:, 2].mean() and lower:
        raise ValueError(f"gear_door {name}: open = {open} deg about {np.round(u1(ax), 2).tolist()} turns the door up into the airframe: change its sign")
    if rest:
        b = b.moved(rotation_about(ax, np.radians(open * rest), p0))
    return new_part(f"gear_door_{name}", pivot("gear_door", p0, ax, open=float(open), seq=seq, rest=float(rest))).take(b)


def leg_door(surface, outline, trunnion, axis, angle, t=0.012, material="livery_side", lower=True, inner="gear_bay"):
    """Door that rides on the leg: the piece of the skin inside `outline` (plan view) where the leg lies when it is up, swung down with the gear.  trunnion, axis, angle as retract_leg().
    Add the Bag to the leg's.  -> Bag"""
    d = gear_door("leg", surface, outline, (trunnion, A(trunnion) + A(axis)), 0.0, t=t, material=material, lower=lower, inner=inner)
    return Bag(d.meshes).moved(rotation_about(axis, -np.radians(angle), trunnion))


def solve_knee(A_, B, L1, L2, axis, bend):
    """Knee of the chain A-K-B in the plane normal to axis, on the side of bend (js/aircraft/kinematics.js solveKnee)."""
    ax = u1(axis)
    d = A(B) - A(A_)
    d = d - ax * (d @ ax)
    D = min(float(np.linalg.norm(d)), L1 + L2 - 1e-9)
    u = d / np.linalg.norm(d)
    a = (L1 ** 2 - L2 ** 2 + D ** 2) / (2 * D)
    p = np.cross(ax, u)
    return A(A_) + a * u + np.sqrt(max(L1 ** 2 - a ** 2, 0.0)) * (p if p @ A(bend) > 0 else -p)


def brace(name, gear_id, A, B, L1, L2, axis, bend, r=0.012, material="gear_leg"):
    """Two-link folding brace from A (airframe) to B (on the leg), link lengths L1, L2 (m), folding in the plane normal to `axis`, knee on the side of `bend`
    (js/aircraft/kinematics.js solveKnee).  L1 + L2 must reach from A to B with the gear down and with it up.  -> [Part brace_<name>_up, Part brace_<name>_lo]"""
    P0, P1, x = np.asarray(A, float), np.asarray(B, float), u1(axis)
    D = np.linalg.norm((P1 - P0) - ((P1 - P0) @ x) * x)
    if D > L1 + L2 + 1e-4 or D < abs(L1 - L2):
        raise ValueError(f"brace {name}: links {L1} + {L2} m do not reach over {D:.3f} m")
    K = solve_knee(P0, P1, L1, L2, x, bend)
    e = 1.05 * r * x
    lk = lambda a, b, w: arm([a, a + 0.5 * (b - a), b], [[0.42 * r, w], [0.36 * r, 0.82 * w], [0.42 * r, w]], fore=x, n=14)
    up = new_part(f"brace_{name}_up", pivot("brace", P0, x, role="upper", gear=gear_id, A=P0, B0=P1, K0=K, L1=float(L1), L2=float(L2), bend=bend))
    up.take(Bag([(Mesh.merge([lk(P0 - e, K - e, 1.25 * r), lk(P0 + e, K + e, 1.25 * r), rod(P0 - 1.7 * e, P0 + 1.7 * e, 1.15 * r), rod(K - 1.7 * e, K + 1.7 * e, 1.05 * r)]), material),
                 (Mesh.merge([hex_nut(K + 1.7 * e, x, 0.85 * r, 0.004), hex_nut(K - 1.7 * e, -x, 0.85 * r, 0.004)]), "steel_dark")]))
    lo = new_part(f"brace_{name}_lo", pivot("brace", K, x, role="lower", gear=gear_id))
    lo.take(Bag([(Mesh.merge([lk(K, P1, 1.30 * r), rod(P1 - 1.4 * e, P1 + 1.4 * e, 1.15 * r)]), material)]))
    return [up, lo]


def well(surface, outline, depth, liner="gear_bay", lower=True):
    """Liner of a wheel well above its opening in a skin: walls down to the outline and a roof `depth` metres in (`lower` False: a well below an upper skin).  outline as cut into the skin,
    plan view.  -> Bag"""
    m = _patch(surface, outline, 0.03, lower)[1]
    from .kernel import boundary_loops
    dz = A(0, 0, depth if lower else -depth)
    loops = [q for q in boundary_loops(m) if len(q) > 5]
    q = m.V[max(loops, key=len)] - 0.001 * m.N[max(loops, key=len)]
    c = q.mean(0)
    roof = np.array(q)
    roof[:, 2] = float(np.max(q[:, 2]) if lower else np.min(q[:, 2])) + dz[2]
    d = np.roll(q, -1, 0) - np.roll(q, 1, 0)
    nn = unit(np.cross(d, [0, 0, 1.0]))
    if np.sum(nn * (q - c)) > 0:
        nn = -nn                                                                        # walls face into the well
    b = Bag([(_grid(A([q, 0.5 * (q + roof), roof]), A([nn, nn, nn])), liner), (planar_cap(roof, -dz), liner)])
    for i in range(1, 3):                                                               # two frames across the roof
        x = outline.lo[0] + (outline.hi[0] - outline.lo[0]) * i / 3
        on = np.abs(q[:, 0] - x) < 0.03
        if on.sum() >= 2:
            y0, y1 = q[on, 1].min(), q[on, 1].max()
            b.add(rbox([x, 0.5 * (y0 + y1), roof[0, 2] - 0.5 * 0.03 * np.sign(dz[2])], (0.012, y1 - y0, 0.03), 0.002, None, 1), liner)
    return b
