"""
SF50 cabin interior seen through the glazing: instrument panel with two large displays and touch controllers (Cirrus:
'Perspective Touch+ by Garmin', 'two Garmin Touchscreen Controllers'), glareshield, side sticks, two crew seats, a middle row
(2) and an aft bench (3) at the AFM Fig 1-2 stations.  [inf: shapes]
Also the systems details: antennas, AOA vane (AFM 'Nose, Right Side ... AOA Vane'), EVS camera under the nose (AOPA),
windshield TKS spray bar (AOPA / AFM), ice-inspection light, tail lights, static ports, belly scoops.  Positions and shapes
from the Cirrus product-page photographs, looked at only (SF50_FACTS S14) [inf].
"""
from __future__ import annotations
import numpy as np

from sf50_kernel import (Mesh, superellipsoid, box, cylinder, disk, planar_cap, sweep_tube, rotation_matrix, grid_surface, Part)
import sf50_geom as G
import sf50_livery as LV
from sf50_surf import unit

IN = G.IN


def lens_bump(c, n_dir, r, h, e=(0.9, 1.0)):
    """Small lens / lamp body: a flattened dome along n_dir."""
    n_dir = np.asarray(n_dir, float) / np.linalg.norm(n_dir)
    a = np.cross(n_dir, [0, 0, 1.0]) if abs(n_dir[2]) < 0.9 else np.cross(n_dir, [1.0, 0, 0])
    a /= np.linalg.norm(a)
    b = np.cross(n_dir, a)
    return superellipsoid(c, (r, r, h), e=e, nu=12, nv=24, R=np.stack([a, b, n_dir], 1))


def seat(x_front, y, z_floor, w=0.50, back_h=0.58, recline=16.0, crew=False):
    """Seat -> (leather, dark shell): cushion with bolsters, tapered back with side wings, headrest, rear shell, base."""
    cz = z_floor + 0.33
    S = lambda c, r, e=(0.45, 0.45), R=None: superellipsoid(c, r, e=e, nu=16, nv=26, R=R)
    R = rotation_matrix((0, 1, 0), np.radians(-recline))
    up = R @ np.array([0, 0, 1.0])
    bx = np.array([x_front + 0.50, y, cz + 0.02])
    lea = [S([x_front + 0.24, y, cz], (0.255, 0.36 * w, 0.075))]
    she = []
    for sg in (-1, 1):
        lea.append(S([x_front + 0.25, y + sg * 0.41 * w, cz + 0.022], (0.245, 0.09 * w, 0.080), (0.6, 0.6)))
        lea.append(S(bx + up * (0.46 * back_h) + [-0.028, sg * 0.40 * w, 0], (0.066, 0.085 * w, 0.46 * back_h), (0.6, 0.6), R))
    lea.append(S(bx + up * (0.50 * back_h), (0.060, 0.36 * w, 0.52 * back_h), (0.4, 0.5), R))
    lea.append(S(bx + up * (back_h + 0.105) + [-0.022, 0, 0], (0.042, 0.21 * w, 0.075), (0.7, 0.75), R))
    she.append(S(bx + up * (0.47 * back_h) + [0.046, 0, 0], (0.042, 0.44 * w, 0.52 * back_h), (0.4, 0.5), R))
    she.append(cylinder(bx + up * (back_h - 0.03) - [0.01, 0.06, 0], bx + up * (back_h + 0.10) - [0.02, 0.06, 0], 0.008, n=10))
    she.append(cylinder(bx + up * (back_h - 0.03) + [-0.01, 0.06, 0], bx + up * (back_h + 0.10) + [-0.02, 0.06, 0], 0.008, n=10))
    she.append(box([x_front + 0.27, y, z_floor + 0.13], (0.34, w * 0.66, 0.25)))
    return Mesh.merge(lea), Mesh.merge(she)


def build(parts):
    zf = G.FLOOR_Z
    # ---- panel: curved fascia across the cockpit, hooded glareshield above it
    t = np.linspace(-1, 1, 33)
    xx = 2.66 + 0.10 * t ** 2
    y0 = G.side_y(xx, np.full_like(xx, 1.18)) - 0.06
    y1 = G.side_y(xx - 0.03, np.full_like(xx, 1.66)) - 0.06
    rows = np.array([np.stack([xx, y0 * t, np.full_like(t, 1.18)], 1), np.stack([xx - 0.03, y1 * t, np.full_like(t, 1.66)], 1)])
    fascia = grid_surface(rows)
    hood = []
    for k, (dx, z, s) in enumerate(((0.055, 1.640, 0.93), (0.070, 1.665, 0.95), (0.045, 1.700, 0.96), (-0.050, 1.735, 0.97), (-0.200, 1.742, 0.965), (-0.330, 1.720, 0.95))):
        x = xx + dx - 0.04 * t ** 2
        yy = np.minimum(G.side_y(np.clip(x, 2.32, 3.2), np.full_like(x, z)) - 0.05, 0.80)
        hood.append(np.stack([x, yy * s * t, np.full_like(t, z) - 0.035 * t ** 4], 1))
    hood = grid_surface(np.array(hood))
    if hood.N[:, 2].mean() < 0:
        hood = hood.flipped()
    screens, bez = [], []
    for yc in (-0.235, 0.235):   # two 14-inch class displays [inf: size]
        x = 2.66 + 0.10 * (yc / 0.6) ** 2 - 0.022
        bez.append(box([x + 0.004, yc, 1.485], (0.012, 0.345, 0.225)))
        screens.append(box([x + 0.012, yc, 1.485], (0.008, 0.315, 0.195)))
    gtc = [box([2.715, yc, 1.285], (0.012, 0.150, 0.105), R=rotation_matrix((0, 1, 0), np.radians(-14))) for yc in (-0.24, 0.0, 0.24)]
    pedestal = [box([2.86, 0, 1.10], (0.34, 0.20, 0.20)), box([2.74, 0, 1.22], (0.10, 0.60, 0.16))]
    sticks = []
    for s in (-1, 1):
        sticks.append(sweep_tube(np.array([[2.86, s * 0.60, 1.24], [2.89, s * 0.60, 1.31], [2.88, s * 0.595, 1.40]]), 0.017, n=14))
        sticks.append(superellipsoid([2.88, s * 0.595, 1.42], (0.020, 0.018, 0.028), e=(0.7, 0.7), nu=10, nv=14))
        sticks.append(box([2.98, s * 0.60, 1.20], (0.30, 0.09, 0.06)))
    p = Part("flight_deck", "Flight deck: panel, glareshield, displays, controllers", "interior", group="Interior",
             material_note="Garmin G3000-based Perspective Touch+ (Cirrus) [inf: layout]")
    p.add(fascia, "panel_dark").add(hood, "leather_glareshield").add(Mesh.merge(bez), "gloss_black").add(Mesh.merge(screens + gtc), "screen")
    p.add(Mesh.merge(pedestal), "panel_dark").add(Mesh.merge(sticks), "black")
    parts[p.id] = p
    # ---- seats at the AFM Fig 1-2 stations
    lea, she = [], []
    rows = [(119.0 * IN, (-0.31, 0.31), 0.50, True), (169.0 * IN, (-0.37, 0.37), 0.46, False), (201.5 * IN, (-0.36, 0.0, 0.36), 0.38, False)]
    for x0, ys, w, crew in rows:
        for y in ys:
            a, b = seat(x0, y, zf, w=w, crew=crew)
            lea.append(a)
            she.append(b)
    sp = Part("cabin_seats", "Seats: 2 crew + 2 middle + 3 aft bench (AFM Fig 1-2)", "interior", group="Interior",
              material_note="Leather [inf: colour]", qty=7)
    sp.add(Mesh.merge(lea), "leather").add(Mesh.merge(she), "leather_crew_shell")
    parts[sp.id] = sp


def airfoil_blade(base, h, chord, taper=0.62, sweep=0.35, thick=0.085, up=(0, 0, 1.0), aft=(1.0, 0, 0)):
    """Blade antenna: a swept, tapered streamlined fin with a rounded top on a small oval base."""
    up, aft = unit(np.asarray(up, float)[None])[0], unit(np.asarray(aft, float)[None])[0]
    lat = np.cross(up, aft)
    n = 26
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    x = 0.5 * (1 - np.cos(a))
    th = 5 * (0.2969 * np.sqrt(x) - 0.126 * x - 0.3516 * x ** 2 + 0.2843 * x ** 3 - 0.1036 * x ** 4)
    y = np.where(a < np.pi, 1, -1) * th * thick
    rows = []
    for q in np.r_[np.linspace(0, 0.9, 7), 0.96, 0.99, 1.0]:
        c = chord * (1 - (1 - taper) * q) * np.sqrt(max(1 - max(0, (q - 0.90) / 0.1) ** 2 * 0.65, 0.05))
        k = 1.0 if q < 0.9 else np.sqrt(max(1 - ((q - 0.9) / 0.1) ** 2, 0.02))
        o = np.asarray(base, float) + up * h * q + aft * (sweep * h * q + (chord * (1 - (1 - taper) * q) - c) * 0.6)
        rows.append(o + (x * c)[:, None] * aft + (y * c * k)[:, None] * lat)
    m = grid_surface(np.array(rows), close_v=True)
    if np.mean(np.sum((m.V - m.V.mean(0)) @ lat * (m.N @ lat))) < 0:
        m = m.flipped()
    top = planar_cap(rows[-1], up)
    foot = superellipsoid(np.asarray(base, float) + aft * chord * 0.5, (chord * 0.62, chord * 0.16, 0.006), e=(0.5, 1.0), nu=8, nv=28,
                          R=np.stack([aft, lat, up], 1))
    return Mesh.merge([m, top, foot])


def build_details(parts):
    white, dark, metal, low, steel = [], [], [], [], []
    ntop = lambda x: float(G.nac_zc(x) + G.nac_hh(x))
    # ---- nacelle top (photos): twin blades on one base, two GPS pucks, whip antenna, a puck and a short stub aft
    for s in (-1, 1):
        white.append(airfoil_blade([6.105, s * 0.050, ntop(6.15) - 0.010], 0.075, 0.095, 0.70, 0.18, 0.075))
        c = np.array([6.545, s * 0.095, ntop(6.545) - 0.006])
        white.append(superellipsoid(c + [0, 0, 0.004], (0.054, 0.040, 0.014), e=(0.55, 0.5), nu=12, nv=28))
    white.append(superellipsoid([6.150, 0, ntop(6.15) - 0.001], (0.068, 0.076, 0.006), e=(0.4, 0.45), nu=8, nv=28))
    xw = 6.790
    w0 = np.array([xw, 0, ntop(xw) - 0.004])
    white.append(superellipsoid(w0 + [0.004, 0, 0.004], (0.045, 0.020, 0.010), e=(0.7, 0.8), nu=10, nv=24))
    white.append(sweep_tube(np.array([w0, w0 + [0.020, 0, 0.032], w0 + [0.190, 0, 0.300], w0 + [0.330, 0, 0.520]]), 0.0085, n=12,
                            scale=np.array([1.0, 0.75, 0.36, 0.24])))
    white.append(superellipsoid([7.440, 0, ntop(7.440) - 0.002], (0.044, 0.040, 0.016), e=(0.6, 0.9), nu=12, nv=28))
    xs = 7.880
    zz = ntop(xs)
    low.append(superellipsoid([xs, 0, zz + 0.002], (0.060, 0.024, 0.026), e=(0.8, 0.8), nu=12, nv=24))
    steel.append(cylinder([xs + 0.004, 0, zz + 0.02], [xs + 0.006, 0, zz + 0.078], 0.0022, n=8))
    steel.append(superellipsoid([xs + 0.006, 0, zz + 0.080], (0.0055, 0.0055, 0.0055), e=(1, 1), nu=8, nv=12))
    # ---- belly (photos): transponder / DME blades, two shallow scoops, drain mast
    zb = lambda x: float(G.z_bot(x))
    white.append(airfoil_blade([4.150, 0.0, zb(4.20) + 0.008], 0.105, 0.130, 0.72, 0.30, 0.080, up=(0, 0, -1.0)))
    white.append(airfoil_blade([5.950, 0.10, zb(5.99) + 0.012], 0.125, 0.105, 0.70, 0.35, 0.080, up=(0, 0, -1.0)))
    white.append(superellipsoid([4.020, 0, zb(4.02) + 0.004], (0.090, 0.050, 0.012), e=(0.5, 0.6), nu=10, nv=24))
    for x, y in ((4.560, -0.21), (4.560, 0.21)):
        low.append(superellipsoid([x, y, zb(x) + 0.002], (0.150, 0.050, 0.034), e=(0.75, 0.6), nu=14, nv=28))
        dark.append(disk([x + 0.118, y, zb(x) - 0.010], (1, 0, -0.35), 0.017, n=20))
    metal.append(sweep_tube(np.array([[6.32, -0.05, zb(6.32) + 0.01], [6.34, -0.05, zb(6.32) - 0.055], [6.38, -0.05, zb(6.32) - 0.085]]), 0.008, n=12))
    # ---- nose: radome spray nozzle at the tip, EVS camera window under it, AOA vane on the right side
    n0 = np.array([G.X_NOSE + 0.0012, 0, float(G.z_mw(G.X_NOSE + 0.001)) + 0.004])
    dark.append(disk(n0 - [0.0016, 0, 0], (-1, 0, 0), 0.0130, n=28))
    xe = 1.030
    ze = zb(xe)
    ang = np.arctan2(zb(xe + 0.03) - zb(xe - 0.03), 0.06)
    R = rotation_matrix((0, 1, 0), -ang)
    low_c = np.array([xe, 0, ze - 0.004])
    metal.append(superellipsoid(low_c, (0.060, 0.030, 0.018), e=(0.45, 0.5), nu=12, nv=28, R=R))
    dark.append(disk(low_c + R @ np.array([-0.052, 0, -0.007]), R @ np.array([-1.0, 0, -0.35]), 0.0095, n=20))
    xa, za = 1.790, 1.300
    ya = float(G.side_y(xa, za))
    e = 1e-3
    q = np.array([xa, ya, za])
    nf = unit(np.array([[(G.fus_implicit(q + e * v) - G.fus_implicit(q - e * v)) / (2 * e) for v in np.eye(3)]]))[0]
    metal.append(cylinder(q - 0.004 * nf, q + 0.0025 * nf, 0.036, n=40))
    steel.append(cylinder(q, q + 0.012 * nf, 0.011, n=24))
    av = unit((np.array([1.0, 0, 0.0]) - nf[0] * nf)[None])[0]
    lat = np.cross(nf, av)
    tip = q + 0.010 * nf
    pts = np.array([tip - 0.004 * lat, tip + 0.060 * av - 0.013 * lat + 0.004 * nf, tip + 0.078 * av + 0.004 * lat + 0.004 * nf, tip + 0.012 * av + 0.004 * lat])
    vane = [planar_cap(pts + 0.0022 * nf, nf), planar_cap(pts - 0.0022 * nf, -nf)]
    steel += vane
    # windshield TKS spray bar on the centre line ahead of the glass (AOPA 'a TKS spray bar protects the windshield')
    yb = np.linspace(-0.150, 0.150, 25)
    xb = 2.292 + 0.55 * yb ** 2
    P = np.stack([xb, yb, np.array([float(G.z_mw(x) + (G.z_top(x) - G.z_mw(x)) * (1 - (abs(y) / G.half_w(x)) ** G.n_top(x)) ** (1 / G.n_top(x))) for x, y in zip(xb, yb)]) + 0.004], 1)
    metal.append(sweep_tube(P, 0.0065, n=12))
    # static ports both sides (AFM) [inf: position]
    for s in (-1, 1):
        x0 = 7.05
        y = float(G.side_y(x0, 1.42))
        metal.append(disk([x0, s * (y + 0.0012), 1.42], (0, s, -0.35), 0.016, n=24))
        dark.append(disk([x0, s * (y + 0.0022), 1.42], (0, s, -0.35), 0.0035, n=10))
    p = Part("details", "Antennas, AOA vane, EVS camera, TKS spray bar, static ports, belly scoops", "details", group="Systems",
             material_note="Positions [inf: photos]; items listed in the AFM walk-around")
    p.add(Mesh.merge(white), "antenna_white").add(Mesh.merge(dark), "black").add(Mesh.merge(metal), "metal").add(Mesh.merge(steel), "steel")
    p.add(Mesh.merge(low), LV.LIVERY.under_material())
    # ice-inspection light (AFM Kinds of Operation: 1 installed) on the left fuselage ahead of the wing [inf]
    xi, zi = 3.62, 1.46
    yi = -float(G.side_y(xi, zi))
    p.add(lens_bump([xi, yi + 0.002, zi], (0.0, -1, -0.12), 0.026, 0.0075), "lens")
    p.add(disk([xi, yi - 0.0012, zi], (0.0, -1, -0.12), 0.027, n=32), "metal")
    p.add(disk([xi, yi - 0.0024, zi], (0.0, -1, -0.12), 0.016, n=24), "light_white")
    # tail light (white position light + strobe) at the tail-cone end (AFM 'Tail Lights')
    xt = G.X_TAIL
    zt = 1.59
    p.add(lens_bump([xt - 0.026, 0, zt], (1, 0, 0), 0.030, 0.022), "lens")
    p.add(lens_bump([xt - 0.028, 0, zt], (1, 0, 0), 0.020, 0.015), "light_white")
    p.info["light_anchors"] = {
        "tail": {"p": [xt + 0.01, 0.0, zt], "colour": "white", "src": "AFM walk-around 'Tail Lights'; position lights 3 installed [inf: position]"},
        "strobeTail": {"p": [xt + 0.005, 0.0, zt + 0.03], "colour": "white", "src": "AFM: anti-collision lights 3 installed (2 tips + tail) [inf]"},
        "iceLight": {"p": [xi, yi - 0.012, zi], "colour": "white", "src": "AFM: ice inspection light 1 installed [inf: position]"},
    }
    parts[p.id] = p
