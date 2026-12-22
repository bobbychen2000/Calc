"""
Helicopter rotors (package A2).  LEVEL axes; hub points and the mast direction are the caller's.

Sense (design 2.3, HELIS_FACTS section 5): kind 'rotor' turns right-handed about its axis: main axis up = counter-clockwise seen from above; the port-side tail rotors that turn
clockwise seen from port take the axis to STARBOARD (0, 1, 0).  Rest pose: a two-blade rotor stands fore and aft, blade 1 forward, drooping by `droop` (the geometry is built drooping).

BLADE AXES of the helpers: x outward along the blade, y toward the leading edge (the way it moves), z along the rotor axis.
"""
from __future__ import annotations
import numpy as np
from scipy.interpolate import PchipInterpolator

from .kernel import Bag, Mesh, grid_count, grid_normals, naca4c, rotation_about
from .assemble import new_part, pivot
from .body import Body
from .surf import cut
from . import details as D
from .details import A, _grid, arm, bent_path, bolt_circle, fan, hex_nut, mound, plate, rbox, rev, ring_axes, rod, tube, u1


# ------------------------------------------------------------------------------------------------ blades
def _law(v, x0=0.0):
    """Number or [(r / R, value)] -> function of r / R."""
    if np.ndim(v) == 0:
        return lambda x: np.full(np.shape(x), float(v))
    T = A(v)
    if len(T) == 1:
        return lambda x: np.full(np.shape(x), T[0, 1])
    f = PchipInterpolator(T[:, 0], T[:, 1])
    return lambda x: f(np.clip(x, T[0, 0], T[-1, 0]))


def _blade(R, root, chord, angle, section, tip="square", bands=(), under=None, material="blade_black", le_strip=None, axis_at=0.25, sag=0.0, n=22, rows=14, tab=None, root_t=1.35, taper=None):
    """Rotor blade in blade axes, from radius `root` to R.  chord, angle = functions of r / R (angle deg, + = leading edge up); sag = extra drop of the tip (m) as a bend that starts
    level; bands (upper side) and under = [(r0 / R, r1 / R, material)] or one material for the lower side; tab = (r / R, length, depth) trim tab;
    taper = (length m, chord share, thickness m) the root grows out of a cuff.  -> Bag"""
    un = [(0.0, 1.0, under)] if isinstance(under, str) else list(under or ())
    te = {"square": 0.0, "swept": 0.055, "round": 0.5 * float(chord(1.0)) / R}[tip]
    x0 = root / R
    k = grid_count(rows, 8)
    x = np.unique(np.round(np.r_[x0, x0 + 0.012, np.linspace(x0 + 0.05, 1 - te, k), 1 - te + te * np.sin(np.linspace(0, 1, 6) * np.pi / 2) if te else 1.0,
                                 [v for b in (*bands, *un) for v in b[:2] if x0 < v < 1]], 5))
    m = grid_count(n, 14) // 2
    u = 0.5 * (1 - np.cos(np.linspace(0, np.pi, m + 1)))
    if le_strip:
        u = np.unique(np.r_[u, 0.09])
        m = len(u) - 1
    up, lo = section.upper(u), section.lower(u)
    P = []
    for q in x:
        c, a = float(chord(q)), np.radians(float(angle(q)))
        f = np.clip((q - 1 + te) / te, 0, 1) if te else 0.0
        kc, back, kt = 1.0, 0.0, 1.0
        if tip == "round":
            kc = max(np.sqrt(max(1 - f * f, 0)), 0.06)
            kt = max(kc, 0.2)
        elif tip == "swept":
            back, kc = 0.42 * c * f ** 1.6, 1 - 0.45 * f ** 1.6
            kt = 1 - 0.3 * f
        thick = kt * (1 + (root_t - 1) * np.clip(1 - (q - x0) / 0.05, 0, 1))              # doublers at the root
        if taper:
            v = np.clip((q - x0) * R / taper[0], 0, 1)
            v = v * v * (3 - 2 * v)
            kc *= taper[1] + (1 - taper[1]) * v
            thick = kt * (v + (1 - v) * taper[2] / (float(np.max(up - lo)) * c))
        s = np.r_[axis_at - u[::-1] * kc, axis_at - u[1:] * kc] * c - back - (axis_at * (1 - kc) * c if tip == "round" else 0)
        w = np.r_[lo[::-1], up[1:]] * c * thick
        z = -sag * ((q - x0) / (1 - x0)) ** 2
        P.append(np.stack([np.full(2 * m + 1, q * R), s * np.cos(a) - w * np.sin(a), z + s * np.sin(a) + w * np.cos(a)], 1))
    P = A(P)
    N = grid_normals(P)
    if N[len(x) // 2, m + m // 2, 2] < 0:
        N = -N
    b = Bag()
    e = np.unique(np.round(np.r_[x0, [v for q in (*bands, *un) for v in np.clip(q[:2], x0, 1)], 1.0], 5))
    pick = lambda T, v: next((q[2] for q in T if min(q[:2]) < v < max(q[:2])), None)
    js = int(np.argmin(np.abs(u - 0.09))) if le_strip else 0
    for a_, b_ in zip(e[:-1], e[1:]):
        i = np.nonzero((x >= a_ - 1e-9) & (x <= b_ + 1e-9))[0]
        if len(i) < 2:
            continue
        mid = 0.5 * (a_ + b_)
        mu, ml = pick(bands, mid) or material, pick(un, mid) or material
        b.add(_grid(P[i][:, :m + 1 - js], N[i][:, :m + 1 - js], False), ml).add(_grid(P[i][:, m + js:], N[i][:, m + js:], False), mu)
        if js:
            b.add(_grid(P[i][:, m - js:m + js + 1], N[i][:, m - js:m + js + 1], False), le_strip)
    end = lambda Q, d: _grid(A([Q[m::-1], Q[m:]]), np.broadcast_to(A(d, 0, 0), (2, m + 1, 3)), False)      # lower against upper side
    b.add(end(P[0], -1.0), material).add(end(P[-1], 1.0), pick(bands, 0.9999) or material)
    if tab:
        q, L, dp = tab
        c, a = float(chord(q)), np.radians(float(angle(q)))
        z = -sag * ((q - x0) / (1 - x0)) ** 2
        y = -(1 - axis_at) * c
        b.add(plate([(-L / 2, -dp), (L / 2, -dp), (L / 2, 0.006), (-L / 2, 0.006)], [q * R, y * np.cos(a), z + y * np.sin(a)], (1, 0, 0), (0, np.cos(a), np.sin(a)), 0.0012), pick(bands, q) or material)
    return b


def _frame(o, r, z):
    """4 x 4 matrix of blade axes: origin o, x = r, z = the rotor axis."""
    r, z = u1(r), u1(z)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = r, np.cross(z, r), z, o
    return M


def _tilt(deg, hinge):
    """Rotation of blade axes that lowers the tip by deg about a flap axis at radius `hinge`."""
    return rotation_about((0, 1, 0), np.radians(deg), (hinge, 0, 0))


# ------------------------------------------------------------------------------------------------ main rotor
def main_rotor(kind, n, R, chord, twist, tip="square", droop=3.0, cone=3.0, hub=(0.0, 0.0, 0.0), axis=(0.0, 0.0, 1.0), root=0.12, rpm=400.0, section=None, bands=(), under=None,
               azimuth=0.0, hinge=None, hub_kw=None, material="blade_black", le_strip=None, tab=None, pitch75=2.0):
    """Main rotor.
      kind      'teeter' (two blades on a seesaw hub, pitch horns and links) | 'articulated' | 'bearingless' (flexible beam and cuffs)
      n, R      blades, radius (m);  chord = m or [(r / R, m)];  twist = deg root to tip (washout < 0) or [(r / R, deg)]
      tip       'square' | 'swept' | 'round';  root = radius where the aerofoil starts (m);  section = kernel.Airfoil (None: symmetric 12-15 %)
      droop     deg below the disc plane at rest;  cone = deg above it at running speed (both positive numbers)
      hub, axis hub centre and mast direction (up);  hinge = radius (m) of the flap axis (None: the kind's: 0 teeter, else root)
      bands     [(r0 / R, r1 / R, material)] on the upper side;  under = the same for the lower side, or one material;  material = the rest;  le_strip = material of an abrasion strip or None
      azimuth   deg of blade 1 from straight ahead, counter-clockwise from above;  rpm at 100 %
      hub_kw    dict: material ('blade_grey'), grip (radius where the grips end, None: root), t (half height of the hub, 0.045), w (half width of the grips, 0.055), link (length of the
                pitch links, 0.42), horn (their distance ahead of the blade axis, 0.16), swash (radius of the rotating swashplate, 0.15; 0 = none), cap (radius, height) or None
      tab       (r / R, length, depth) trim tab;  pitch75 = blade angle drawn at three quarters of the radius (deg)
    -> [Part rotor_main (kind 'rotor', role 'main', ratio 1: hub, links, swashplate above the mast), Part rblade_1..n (kind 'blade_flap')]"""
    if kind not in ("teeter", "articulated", "bearingless"):
        raise ValueError(f"main_rotor: kind {kind!r}")
    H, a = A(hub), u1(axis)
    n = int(n)
    kw = {**dict(material="blade_grey", grip=None, t=0.045, w=0.055, link=0.42, horn=0.16, swash=0.15, cap=None), **(hub_kw or {})}
    mt, t, w = kw["material"], kw["t"], kw["w"]
    grip = kw["grip"] or max(root, 0.16)
    hg = float(hinge) if hinge is not None else (0.0 if kind == "teeter" else root)
    ch = _law(chord)
    if np.ndim(twist) == 0:
        ang = lambda x: pitch75 + float(twist) * (np.asarray(x) - 0.75)
    else:
        T = _law(twist)
        ang = lambda x: pitch75 + T(x) - float(T(np.array(0.75)))
    sec = section or naca4c(0, 0, 0.13)
    fwd = u1(A(-1.0, 0, 0) + a[0] * a)
    head = new_part("rotor_main", pivot("rotor", H, a, role="main", ratio=1.0, rpm=float(rpm), blades=n))
    # half the droop is the blade's own bend: it leaves the hub level, as a parked blade does
    sag = 0.5 * np.tan(np.radians(droop)) * (R - hg)
    bl = kind == "bearingless"
    blade = _blade(R, max(root, 0.02), ch, ang, sec, tip, bands, under, material, le_strip, sag=sag, tab=tab, rows=20 if bl else 14, taper=(0.10 * R, 0.34, 1.05 * t) if bl else None)
    c0, a0 = float(ch(root / R)), np.radians(float(ang(root / R)))
    out = []
    # ---- one arm of the hub in blade axes, and the fittings that flap with the blade
    fixed, moving = Bag(), Bag()
    ra = min(grip, root + 0.05)
    tw = rotation_about((1, 0, 0), a0, (0, 0, 0))                                          # grips turn with the blade's pitch
    if kind == "teeter":
        fixed.add(arm([[0.0, 0, 0], [0.35 * ra, 0, 0], [0.62 * ra, 0, 0]], [[1.25 * w, 0.95 * t], [1.0 * w, 0.80 * t], [0.72 * w, 0.62 * t]], fore=(0, 1, 0), e=3.2), mt)
        moving.add(rev([(0.52 * ra, 0), (0.52 * ra, 0.92 * t), (0.56 * ra, 1.0 * t), (0.80 * ra, 1.0 * t), (0.84 * ra, 0.86 * t), (ra, 0.80 * t)], (0, 0, 0), (1, 0, 0), crease=25), mt)
    elif kind == "articulated":
        fixed.add(arm([[0, 0, 0], [0.6 * hg, 0, 0], [hg + 0.02, 0, 0]], [[1.3 * w, 0.55 * t], [0.95 * w, 0.50 * t], [0.85 * w, 0.48 * t]], fore=(0, 1, 0), e=3.5), mt)
        for z in (-1, 1):
            fixed.add(rod([hg, 0, z * 0.2 * t], [hg, 0, z * 1.25 * t], 0.42 * w), "steel_dark")
        fixed.add(rod([0.35 * hg, -1.3 * w, 0.2 * t], [hg + 0.10, -1.0 * w, 0.2 * t], 0.30 * w), "metal_dark")                 # lag damper
        moving.add(arm([[hg - 0.01, 0, 0], [hg + 0.35 * (ra - hg) + 0.02, 0, 0], [ra + 0.02, 0, 0]], [[0.7 * w, 0.62 * t], [0.75 * w, 0.62 * t], [0.95 * w, 0.40 * t]], fore=(0, 1, 0), e=3.0), mt)
    else:
        fixed.add(arm([[0, 0, 0], [0.5 * ra, 0, 0], [ra, 0, 0]], [[1.7 * w, 0.42 * t], [1.05 * w, 0.30 * t], [0.80 * w, 0.24 * t]], fore=(0, 1, 0), e=4.5), mt)
        for s in (-1, 1):
            fixed.add(rod([0.60 * ra, s * 0.45 * w, -0.55 * t], [0.60 * ra, s * 0.45 * w, 0.60 * t], 0.20 * w), "steel_dark")
    # root of the blade: doubler plates with their bolts (teeter, articulated) or the long control cuff (bearingless)
    yc = -0.10 * c0
    if kind == "bearingless":
        cu = Bag([(arm([[0.60 * ra, 0, 0], [0.68 * ra, -0.004, 0], [0.5 * (0.70 * ra + root), -0.080 * c0, 0], [root + 0.012, -0.085 * c0, 0]],
                       [[0.62 * w, 0.42 * t], [0.90 * w, 0.62 * t], [0.17 * c0, 0.60 * t], [0.175 * c0, 0.56 * t]], fore=(0, 1, 0), e=2.3), material)])
        moving.take(cu.moved(tw))
    else:
        g = Bag([(rbox([ra + 0.02, 0.4 * yc, 0], (0.16, min(2.1 * w, 0.75 * c0), 1.25 * t), 0.010, None, 1), mt)])
        for s in (-1, 1):
            g.add(plate([(-0.06, -0.30 * c0), (0.10, -0.36 * c0), (0.20, -0.10 * c0), (0.20, 0.05 * c0), (0.10, 0.22 * c0), (-0.06, 0.18 * c0)], [ra + 0.07, 0.0, s * 0.072 * c0], (1, 0, 0), (0, 1, 0), 0.006), mt)
            for bx, by in ((0.03, 0.10), (0.03, -0.22), (0.11, -0.05)):
                g.add(hex_nut([ra + 0.07 + bx, by * c0, s * (0.072 * c0 + 0.003)], (0, 0, s), 0.011, 0.010), "steel_dark")
        moving.take(g.moved(tw))
    # pitch horn ahead of (or behind) the grip and its link down to the swashplate
    hr, hy = 0.62 * ra, kw["horn"]
    moving.add(arm([[0.72 * ra, 0.35 * w, 0], [0.68 * ra, 0.6 * hy, 0.002], [hr, hy, 0.0]], [[0.026, 0.017], [0.020, 0.013], [0.015, 0.012]], fore=(1, 0, 0), n=14), mt)
    rs = kw["swash"]
    zl = -kw["link"]
    if rs:
        p1 = u1([hr, hy, 0]) * rs
        fixed.add(rod([hr, hy, -0.004], [p1[0], p1[1], zl + 0.012], 0.0095, n=12), "steel").add(rod([hr, hy, -0.022], [hr, hy, 0.018], 0.016, n=12), "steel_dark")
        fixed.add(rod([p1[0], p1[1], zl - 0.010], [p1[0], p1[1], zl + 0.030], 0.017, n=12), "steel_dark")
    for k in range(n):
        q = np.radians(azimuth + 360.0 * k / n)
        r = np.cos(q) * fwd + np.sin(q) * np.cross(a, fwd)
        M = _frame(H, r, a)
        head.take(fixed.moved(M))
        lin = _tilt(np.degrees(np.arctan(0.5 * np.tan(np.radians(droop)))), hg)            # the bend already gives half the drop, the rigid part is the other half
        b = Bag().take(blade.moved(lin), moving.moved(lin))
        o = H + hg * r
        out.append(new_part(f"rblade_{k + 1}", pivot("blade_flap", o, np.cross(a, r), droop=float(droop), cone=float(cone))).take(b.moved(M)))
    # ---- middle of the hub
    up = lambda z: H + z * a
    if kind == "teeter":
        s = np.cross(a, u1(np.cos(np.radians(azimuth)) * fwd + np.sin(np.radians(azimuth)) * np.cross(a, fwd)))
        head.add(rod(H - 1.55 * w * s, H + 1.55 * w * s, 0.55 * t), "steel_dark")          # teeter bolt
        for q in (-1, 1):
            head.add(rod(H + q * 1.05 * w * s, H + q * 1.32 * w * s, 0.95 * t), mt)
        head.add(rev([(-2.6 * t, 0.62 * w), (-1.4 * t, 0.66 * w), (-1.1 * t, 0.95 * w), (1.0 * t, 0.95 * w), (1.25 * t, 0.70 * w), (1.6 * t, 0.62 * w), (1.6 * t, 0)], H, a), mt)
        head.add(hex_nut(up(1.6 * t), a, 0.55 * w, 0.35 * t), "steel_dark")
    else:
        rc = max(1.8 * w, 0.10) if kind == "articulated" else max(1.9 * w, 0.11)
        head.add(rev([(-2.2 * t, 0.60 * w), (-0.75 * t, 0.70 * w), (-0.60 * t, rc), (0.60 * t, rc), (0.72 * t, 0.9 * rc), (0.72 * t, 0)], H, a), mt)
        head.add(bolt_circle(H, a, 0.72 * t, 0.72 * rc, max(6, 2 * n), 0.010, 0.010), "steel_dark")
    if kw["cap"]:
        r, h = kw["cap"]
        v = np.linspace(0, np.pi / 2, 8)
        head.add(rev(np.r_[[(0.4 * t, 0.96 * r)], np.stack([0.75 * t + h * np.sin(v), r * np.cos(v) ** 0.8], 1)], H, a, crease=70), "slot_accent")
    if rs:
        z = -kw["link"]
        head.add(rev([(z - 0.014, 0.5 * rs), (z - 0.014, 0.93 * rs), (z - 0.008, rs), (z + 0.008, rs), (z + 0.014, 0.93 * rs), (z + 0.014, 0.42 * rs), (z - 0.014, 0.42 * rs)], H, a), "metal_dark")
        j = u1(np.cos(np.radians(azimuth + 180.0 / n)) * fwd + np.sin(np.radians(azimuth + 180.0 / n)) * np.cross(a, fwd))
        p0, p1 = up(z + 0.014) + 0.55 * rs * j, up(-2.4 * t) + 0.62 * w * j               # scissor link that drives it
        if np.linalg.norm(p1 - p0) > 0.1:
            km = 0.5 * (p0 + p1) + 0.10 * j
            head.add(arm([p0, km], [[0.020, 0.008], [0.016, 0.007]], fore=np.cross(a, j), n=10), mt).add(arm([km, p1], [[0.016, 0.007], [0.020, 0.008]], fore=np.cross(a, j), n=10), mt)
    return [head] + out


# ------------------------------------------------------------------------------------------------ tail rotor
def tail_rotor(n, R, chord, hub, axis=(0.0, 1.0, 0.0), ratio=6.0, rpm=None, twist=0.0, root=0.10, bands=(), kind="teeter", azimuth=90.0, pusher=True, shroud=None, material="blade_black",
               pitch75=6.0, shaft=0.10, section=None, tip="square", hub_material="blade_grey"):
    """Tail rotor: hub centre, axis along +y or -y (header), ratio = its speed / main rotor speed, azimuth = deg of blade 1 from straight up, right-handed about the axis; rpm = its own at 100 %
    (None: only the ratio counts; written as 0); shaft = length of the drive shaft from the hub toward the boom (m).
      pusher    True: the gearbox is on the side the axis points to (port rotor, axis to starboard); False: on the other side
      shroud    dict(r, width) for a rotor inside a fin (duct wall, hub disc) or None
    -> Part rotor_tail (kind 'rotor', role 'tail'; blades included)"""
    H, a = A(hub), u1(axis)
    n = int(n)
    g = new_part("rotor_tail", pivot("rotor", H, a, role="tail", ratio=float(ratio), rpm=float(rpm or 0.0), blades=n))
    up = u1(A(0, 0, 1.0) - a[2] * a)
    ch = _law(chord)
    T = _law(twist) if np.ndim(twist) else None
    ang = (lambda x: pitch75 + float(twist) * (np.asarray(x) - 0.75)) if T is None else (lambda x: pitch75 + T(x) - float(T(np.array(0.75))))
    b = _blade(R, root, ch, ang, section or naca4c(0, 0, 0.12), tip, bands, bands, material, axis_at=0.30, n=16, rows=7, root_t=1.25)
    c0 = float(ch(root / R))
    d = a if pusher else -a
    q0 = u1(np.cos(np.radians(azimuth)) * up + np.sin(np.radians(azimuth)) * np.cross(a, up))
    hr = 0.30 * R if shroud else None
    for k in range(n):
        q = 2 * np.pi * k / n
        r = np.cos(q) * q0 + np.sin(q) * np.cross(a, q0)
        M = _frame(H, r, a)
        g.take(b.moved(M))
        if shroud:
            continue
        s = 1.0 if (a @ d) > 0 else -1.0                                                 # the links run on the side of the gearbox
        f = Bag([(rbox([root - 0.005, -0.12 * c0, 0], (0.10, 0.62 * c0, 0.024), 0.006, None, 1), hub_material), (rod([0.0, 0, 0], [root - 0.03, 0, 0], 0.0135), hub_material)])
        for bx in (-0.02, 0.022):
            for z in (-1, 1):
                f.add(hex_nut([root - 0.005 + bx, -0.12 * c0, z * 0.012], (0, 0, z), 0.0075, 0.006), "steel_dark")
        f.add(arm([[root - 0.04, 0.2 * c0, 0], [root - 0.045, 0.52 * c0, 0]], [[0.012, 0.007], [0.009, 0.006]], fore=(1, 0, 0), n=10), hub_material)
        f.add(rod([root - 0.045, 0.52 * c0, 0], [0.030, 0.30 * c0, s * 0.55 * shaft], 0.0048, n=8), "steel")
        g.take(f.moved(M))
    if shroud:
        rr, wd = shroud["r"], shroud["width"]
        g.add(rev([(-0.12 * wd, 0), (-0.12 * wd, 0.7 * hr), (-0.05 * wd, 0.98 * hr), (0.05 * wd, hr), (0.30 * wd, hr)], H, a, crease=40), "metal_dark")
        g.add(rev([(0.5 * wd, rr), (0.0, rr - 0.004), (-0.5 * wd, rr)], H, a, 64), "inlet_dark")
    else:
        g.add(rod(H - 0.024 * a, H + 0.024 * a, 0.030), hub_material).add(rod(H - 0.045 * d, H + shaft * d, 0.0165), "steel")
        g.add(hex_nut(H - 0.045 * d, -d, 0.020, 0.012), "steel_dark")
        g.add(rev([(0.0, 0.032), (0.010, 0.036), (0.020, 0.036), (0.026, 0.018)], H + 0.52 * shaft * d, d), "metal_dark")          # pitch-change slider
        if n == 2:
            s = np.cross(a, q0)
            g.add(rod(H - 0.045 * s, H + 0.045 * s, 0.011), "steel_dark")
    return g


# ------------------------------------------------------------------------------------------------ mast, boom, small parts
def mast(p0, p1, r, links=2, swashplate=None, boot=None, material="steel", reach=0.15):
    """Static mast from the pylon p0 to the hub p1: tube radius r, swashplate = height share or None (its fixed ring, `links` push rods up from the pylon at radius `reach`),
    boot = dict(r, h) a folded rubber sleeve on the pylon.  -> Bag (goes to part 'mast')"""
    p0, p1 = A(p0), A(p1)
    d = u1(p1 - p0)
    L = float(np.linalg.norm(p1 - p0))
    b = Bag([(rod(p0, p1, r, cap=False), material)])
    b.add(rev([(-0.01, 2.1 * r), (0.012, 2.1 * r), (0.018, 1.9 * r), (0.018, r)], p0, d), "metal_dark")
    if swashplate is not None:
        s = float(swashplate) * L
        b.add(rev([(s - 0.034, r), (s - 0.034, 1.5 * r), (s - 0.026, 0.80 * reach), (s - 0.018, 0.90 * reach), (s - 0.004, 0.90 * reach), (s - 0.002, 1.3 * r), (s + 0.040, 1.25 * r), (s + 0.040, r)], p0, d), "metal_dark")
        e1, e2 = ring_axes(d, (1.0, 0, 0))
        for k in range(max(int(links), 0)):
            q = 2 * np.pi * (k + 0.25) / links
            o = np.cos(q) * e1 + np.sin(q) * e2
            a0, a1 = p0 + 0.92 * reach * o - 0.02 * d, p0 + 0.86 * reach * o + (s - 0.022) * d
            b.add(rod(a0, a1, 0.0085, n=12), "steel").add(rod(a1 - 0.014 * d, a1 + 0.010 * d, 0.015, n=12), "steel_dark")
    if boot:
        R, h = boot["r"], boot["h"]
        k = 6
        pr = [(0, R)]
        for i in range(k):
            f = i / k
            q = R + (1.25 * r - R) * f
            pr += [(h * (f + 0.35 / k), q * 1.0 + 0.004), (h * (f + 0.7 / k), q * 0.86)]
        b.add(rev(pr + [(h, 1.2 * r), (h, r)], p0, d, crease=60), "black")
    return b


def boom(crown, keel, half, x_root, body=None, n=2.2, frames=(), rivets=False, zmw=None, end="open", step=0.06, around=72, openings=(), overlap=0.10):
    """Tail boom as a Body with an open front end, trimmed into `body` at x_root (its skin starts `overlap` metres ahead of it; what lies inside the body is dropped); frames = stations of skin
    joints (seams), rivets = True: a rivet row beside each.  zmw = widest line (None: half way up); end = 'tip' | 'open' (closed by a cap) at the rear.
    -> (Part boom (livery_side), Body)"""
    c, k = A(crown), A(keel)
    if zmw is None:
        x = np.unique(np.r_[c[:, 0], k[:, 0]])
        zmw = list(zip(x, 0.5 * (np.interp(x, *c.T) + np.interp(x, *k.T))))
    B = Body(crown, keel, half, zmw, n_top=n, n_bot=n, ends=("open", end))
    x0 = max(B.x0, float(x_root) - (overlap if body is not None else 0.0))
    pcs = B.skin(openings, step=step, around=around, x0=x0)
    m = pcs["skin"]
    if body is not None:
        m = cut(B.surf, m, lambda P, uv: -(body.implicit(P) + 0.004))[0]
    out = new_part("boom").add(Mesh(m.V, m.F, m.N), "livery_side")
    if end == "open":
        out.add(B.cap(1), "livery_side")
    t = np.linspace(0, 1, 49)
    for x in frames:
        if body is not None and float(np.min(body.implicit(B.section(np.full(8, x), np.arange(8) / 8)))) < 0:
            continue
        out.take(D.seam(B, np.stack([np.full(49, x), t], 1)))
        if rivets:
            for dx in (-0.014, 0.014):
                out.take(D.rivets(B, np.stack([np.full(49, x + dx), t], 1), axis="z"))
    return out, B


def tail_guard(points, r, bands=(), brackets=(), bend=0.12, material="blade_white"):
    """Tail-rotor guard or tail skid: a bent tube through points (corners rounded to `bend` metres), bands = [(share0, share1, material)], brackets = [(p0, p1, r)].  -> Bag"""
    P = bent_path(points, bend, 6)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    s = s / s[-1]
    e = np.unique(np.r_[0, [v for q in bands for v in q[:2]], 1.0])
    b = Bag()
    for i, (u, v) in enumerate(zip(e[:-1], e[1:])):
        q = np.unique(np.r_[u, s[(s > u + 1e-4) & (s < v - 1e-4)], v])
        Q = np.stack([np.interp(q, s, P[:, j]) for j in range(3)], 1)
        mt = next((w[2] for w in bands if w[0] < 0.5 * (u + v) < w[1]), material)
        m = tube(Q if len(Q) > 1 else np.vstack([Q, Q]), r, None, None)
        b.add(m, mt)
        for k, on in ((0, i == 0), (-1, i == len(e) - 2)):
            if on:
                d = u1(Q[k] - Q[1 if k == 0 else -2])
                w = np.linspace(0, np.pi / 2, 5)
                b.add(rev(np.stack([r * np.sin(w), r * np.cos(w)], 1), Q[k], d, crease=80), mt)
    for p0, p1, q in brackets:
        b.add(rod(p0, p1, q), "metal_dark")
    return b


def gearbox(p, size, axis=(0.0, 1.0, 0.0), fairing=None, material="metal_dark"):
    """Tail gearbox with output shaft at p along `axis`, size = (length along the axis, radius) or one number (m), fairing = (length, r) of an end cone (pointing aft) or None.  -> Bag"""
    p, a = A(p), u1(axis)
    L, r = (size, 0.42 * size) if np.ndim(size) == 0 else size
    b = Bag([(rev([(-0.5 * L, 0), (-0.5 * L, 0.55 * r), (-0.42 * L, 0.80 * r), (-0.12 * L, r), (0.12 * L, r), (0.30 * L, 0.72 * r), (0.5 * L, 0.45 * r), (0.5 * L, 0)], p, a, crease=28), material)])
    f = u1(A(-1.0, 0, 0) + a[0] * a)
    b.add(rev([(0, 0.78 * r), (0.9 * r, 0.70 * r), (1.0 * r, 0.62 * r), (1.0 * r, 0)], p, f), material).add(bolt_circle(p, f, 0.92 * r, 0.52 * r, 6, 0.09 * r, 0.10 * r), "steel_dark")
    b.add(bolt_circle(p, a, -0.44 * L, 0.68 * r, 6, 0.09 * r, 0.10 * r), "steel_dark").add(mound(p - [0, 0, 0.90 * r], ((1.0, 0, 0), (0, -1.0, 0), (0, 0, -1.0)), 0.4 * r, 0.3 * r, 0.3 * r, 2.4, 16, 4), material)
    if fairing:
        l_, q = fairing
        v = np.linspace(0, 1, 9)
        b.add(rev([(l_ * x, q * np.sqrt(max(1 - x ** 2.2, 0))) for x in v], p, -f, crease=80), "livery_side")
    return b
