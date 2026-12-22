"""
SF50 landing gear: retractable tricycle, single wheel at each location (EASA TCDS), trailing-link mains (AOPA) that
retract inward into the wing with one leg-mounted door each (AFM walk-around 'MLG Door') and a folding side brace, air/oil
oleo struts (AFM 8-25), castering nose gear (AFM) retracting forward into the keel bay [inf: bay ahead of the leg in AFM Fig 1-1]
with a landing light on the strut (Cirrus: 'nose gear landing light').
Tyres: mains 18 x 5.5, nose 5.00-5 (AFM 8-26).  Track 11.2 ft (AFM Fig 1-1); wheelbase 3.305 m [inf: AFM Fig 1-1].
Shapes of legs, wheels, brakes and doors: Cirrus product-page photographs, looked at only (SF50_FACTS S14) [inf].
"""
from __future__ import annotations
import numpy as np

from sf50_kernel import (Mesh, cylinder, box, superellipsoid, sweep_tube, disk, planar_cap, rotation_about, grid_surface, Part,
                         sdf2d)
import sf50_geom as G
import sf50_livery as LV
from sf50_surf import Surf, refine, cut, rim, unit
from sf50_fuselage import between, seal
from sf50_wing import WELL_C, WELL_R, TRUNNION, wing_surface_z, door_plan_sdf, DOOR_OUT

SQUAT = 0.006            # static flattening of the tyres at the ground (the free radius is that much larger) [inf]


# ------------------------------------------------------------------------------------------------ revolved profiles
def rev(prof, c, axis, n, ref=(0.0, 0.0), up=(0.0, 0.0, 1.0)):
    """Revolve the open profile [(s along the axis, r)] about axis through c; normals point away from the point ref (s, r) of
    the profile plane."""
    a = unit(np.asarray(axis, float)[None])[0]
    e1 = unit(np.cross(a, np.asarray(up, float))[None])[0]
    e2 = np.cross(a, e1)
    prof = np.asarray(prof, float)
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    R = np.cos(th)[:, None] * e1 + np.sin(th)[:, None] * e2
    P = np.asarray(c, float) + prof[:, 0][:, None, None] * a + prof[:, 1][:, None, None] * R[None]
    m = grid_surface(P, close_v=True)
    q = m.V - np.asarray(c, float)
    s = q @ a
    rad = q - s[:, None] * a
    r = np.linalg.norm(rad, axis=1)
    out = (s - ref[0])[:, None] * a + (r - ref[1])[:, None] * unit(rad)
    return m if np.sum(np.sum(out * m.N, 1)) > 0 else m.flipped()


def revs(profs, c, axis, n, ref=(0.0, 0.0)):
    return Mesh.merge([rev(p, c, axis, n, ref) for p in profs])


def tyre(c, axis, R, W, r_rim, n=88, grooves=(-0.29, 0.0, 0.29), gw=0.0052, gd=0.0045, squat=SQUAT):
    """Tyre: (sidewalls, tread ribs with rounded shoulders, groove walls) flattened where it stands on the ground (z = 0)."""
    R = R + squat
    h = R - r_rim
    rm = r_rim + 0.46 * h                                      # widest point
    hw = 0.5 * W

    def crown(s):                                              # outer contour radius over |s|
        u = np.clip(np.abs(s) / hw, 0, 1)
        return rm + (R - rm) * (1 - u ** 2.9) ** (1 / 2.35)
    s_sh = 0.80 * hw                                           # tread / sidewall boundary
    side = []
    for sg in (-1, 1):
        a = np.linspace(0, 1, 13)
        s1 = s_sh + (hw - s_sh) * np.sin(a * np.pi / 2)
        up = [(sg * s, crown(s)) for s in s1]
        b = np.linspace(0, 1, 12)[1:]
        lo = [(sg * (hw - 0.19 * hw * t ** 1.9), rm - (rm - r_rim) * t) for t in b]
        side.append(up + lo)
    edges = [-s_sh] + [v for g in grooves for v in (g * W - gw / 2, g * W + gw / 2)] + [s_sh]
    ribs = []
    for k in range(0, len(edges), 2):
        s = np.linspace(edges[k], edges[k + 1], 9)
        r = crown(s)
        r = r - 0.0012 * (np.exp(-(s - s[0]) / 0.0012) * (k > 0) + np.exp(-(s[-1] - s) / 0.0012) * (k < len(edges) - 2))
        ribs.append(list(zip(s, r)))
    grv = []
    for g in grooves:
        a, b = g * W - gw / 2, g * W + gw / 2
        grv += [[(a, crown(a) - 0.001), (a + 0.0006, crown(a) - gd)], [(a + 0.0006, crown(a) - gd), (b - 0.0006, crown(b) - gd)],
                [(b - 0.0006, crown(b) - gd), (b, crown(b) - 0.001)]]
    ref = (0.0, rm)
    out = [revs(side, c, axis, n, ref), revs(ribs, c, axis, n, ref), revs(grv, c, axis, n, ref)]
    z0 = float(np.asarray(c)[2]) - (R - squat)
    for m in out:                                              # contact patch with a slight sidewall bulge above it
        a = unit(np.asarray(axis, float)[None])[0]
        low = np.clip((z0 + 0.055 - m.V[:, 2]) / 0.055, 0, 1)
        s = (m.V - np.asarray(c, float)) @ a
        m.V += (0.0045 * low ** 1.5 * np.clip(np.abs(s) / hw, 0, 1) * np.sign(s))[:, None] * a
        m.V[:, 2] = np.maximum(m.V[:, 2], z0)
    return out


def wheel_face(c, axis, side, r0, r1, dish, slots, n_slot, r_slot, depth=0.016, n=96):
    """One face of a wheel: a dished disc between radii r0 and r1 with n_slot rounded openings (radial half length, half width)
    centred at r_slot.  dish(r) = axial position.  -> (face, reveals)."""
    a = unit(np.asarray(axis, float)[None])[0] * side
    e1 = unit(np.cross(a, [0.0, 0, 1.0])[None])[0]
    e2 = np.cross(a, e1)
    c = np.asarray(c, float)

    def fn(uv):
        r, t = uv[:, 0], uv[:, 1]
        return c + dish(r)[:, None] * a + (r * np.cos(t))[:, None] * e1 + (r * np.sin(t))[:, None] * e2
    s = Surf(fn, ulim=(r0, r1), du=1e-4, dv=1e-3)
    if np.dot(s.N(np.array([[0.5 * (r0 + r1), 0.3]]))[0], a) < 0:
        s.sign = -1.0
    m = s.grid(np.linspace(r0, r1, 9), np.linspace(0, 2 * np.pi, n + 1))
    per = 2 * np.pi / n_slot

    def g(P, uv):
        t = (uv[:, 1] + per / 2) % per - per / 2
        x, y = uv[:, 0] * np.cos(t) - r_slot, uv[:, 0] * np.sin(t)
        w = slots[1] * (1 + 0.55 * np.clip(x / slots[0], -1, 1))       # openings widen outward
        return sdf2d.rrect(x, y, 0.0, 0.0, slots[0], w, 0.75 * np.minimum(w, slots[0]).min())
    m = refine(s, m, [(g, 0.0045)], levels=4)
    hole, face = cut(s, m, g)
    return Mesh(face.V, face.F, face.N), rim(hole, depth).flipped()


def bolts(c, axis, side, s, r, n, rad=0.0042, h=0.006):
    a = unit(np.asarray(axis, float)[None])[0] * side
    e1 = unit(np.cross(a, [0.0, 0, 1.0])[None])[0]
    e2 = np.cross(a, e1)
    out = []
    for k in range(n):
        t = 2 * np.pi * (k + 0.5) / n
        p = np.asarray(c, float) + s * a + r * (np.cos(t) * e1 + np.sin(t) * e2)
        out.append(cylinder(p, p + h * a, rad, n=6))
    return Mesh.merge(out)


def main_wheel(p, A):
    """Right main wheel at A (axle along y, outboard = +y): tyre, split hub, brake pack on the inboard side."""
    ax = np.array([0.0, 1.0, 0.0])
    R, W = G.MAIN_TIRE_D / 2, G.MAIN_TIRE_W
    rr = 0.1165
    sd, tr, gv = tyre(A, ax, R, W, rr)
    p.add(sd, "tire").add(tr, "tire_tread").add(gv, "tire_groove")
    # rim flanges and barrel
    fl = [[(0.053, 0.090), (0.056, 0.100), (0.0585, 0.112), (0.0610, 0.1195), (0.0575, 0.1215), (0.0535, 0.1185)],
          [(-0.053, 0.086), (-0.056, 0.100), (-0.0585, 0.112), (-0.0610, 0.1195), (-0.0575, 0.1215), (-0.0535, 0.1185)]]
    p.add(rev(fl[0], A, ax, 72, (0.03, 0.105)), "wheel").add(rev(fl[1], A, ax, 72, (-0.03, 0.105)), "wheel")
    p.add(rev([(-0.050, 0.093), (0.045, 0.093)], A, ax, 60, (0.0, 0.2)), "wheel_main")
    dish = lambda r: 0.043 + 0.010 * np.clip((r - 0.045) / 0.045, 0, 1) ** 1.5 + 0.004 * np.exp(-((r - 0.045) / 0.006) ** 2)
    face, rev_ = wheel_face(A, ax, 1, 0.036, 0.0905, dish, (0.0135, 0.0060), 10, 0.0710)
    p.add(face, "wheel").add(rev_, "wheel_main")
    p.add(disk(A + [0, 0.020, 0], (0, 1, 0), 0.092, n=48), "black")
    p.add(rev([(0.043, 0.038), (0.050, 0.036), (0.062, 0.033), (0.066, 0.029), (0.0675, 0.018), (0.068, 0.0)], A, ax, 40, (0.03, 0.0)), "metal")
    p.add(bolts(A, ax, 1, 0.047, 0.0505, 10), "cadmium")
    # brake: disc, torque plate, caliper housing with two piston bosses (inboard, aft-upper quadrant)
    p.add(revs([[(-0.066, 0.045), (-0.066, 0.098)], [(-0.066, 0.098), (-0.073, 0.098)], [(-0.073, 0.098), (-0.073, 0.045)]], A, ax, 60,
               (-0.0695, 0.07)), "brake_disc")
    t = np.radians(np.linspace(8, 98, 22))
    ring = lambda s, r: np.stack([A[0] + r * np.cos(t), np.full_like(t, A[1] + s), A[2] + r * np.sin(t)], 1)
    prof = [(-0.058, 0.070), (-0.058, 0.108), (-0.066, 0.112), (-0.083, 0.111), (-0.088, 0.104), (-0.088, 0.072), (-0.083, 0.067), (-0.058, 0.070)]
    P = np.array([ring(s, r) for s, r in prof])
    cal = grid_surface(P)
    cen = np.array([A[0] + 0.09 * np.cos(t.mean()), A[1] - 0.073, A[2] + 0.09 * np.sin(t.mean())])
    if np.mean(np.sum((cal.V - cen) * cal.N, 1)) < 0:
        cal = cal.flipped()
    caps = [planar_cap(P[:-1, k], v) for k, v in ((0, (np.sin(t[0]), 0, -np.cos(t[0]))), (-1, (-np.sin(t[-1]), 0, np.cos(t[-1]))))]
    p.add(Mesh.merge([cal] + caps), "brake_housing")
    for d in (30, 74):
        q = A + [0.090 * np.cos(np.radians(d)), 0, 0.090 * np.sin(np.radians(d))]
        p.add(cylinder(q - [0, 0.086, 0], q - [0, 0.094, 0], 0.0165, n=20), "brake_housing")
        p.add(cylinder(q - [0, 0.093, 0], q - [0, 0.0965, 0], 0.009, n=6), "steel_dark")


def loft(path, secs, fore=(1.0, 0.0, 0.0), n=28, e=2.6):
    """Forged arm: super-elliptic sections (half fore-aft, half lateral) along a path, rounded ends."""
    path = np.asarray(path, float)
    T = unit(np.gradient(path, axis=0))
    f = unit(np.asarray(fore, float) - np.sum(np.asarray(fore, float) * T, 1)[:, None] * T)
    l = np.cross(T, f)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    r = (np.abs(c) ** e + np.abs(s) ** e) ** (-1 / e)
    secs = np.asarray(secs, float)
    rows = [path[k] + secs[k, 0] * (c * r)[:, None] * f[k] + secs[k, 1] * (s * r)[:, None] * l[k] for k in range(len(path))]
    m = grid_surface(np.array(rows), close_v=True)
    k = len(path) // 2
    q = np.argmin(np.linalg.norm(m.V - rows[k][0], axis=1))
    if np.dot(m.N[q], rows[k][0] - path[k]) < 0:
        m = m.flipped()
    return Mesh.merge([m, planar_cap(rows[0], -T[0]), planar_cap(rows[-1], T[-1])])


def bez3(P, n=14):
    """Catmull-Rom path through P."""
    P = np.asarray(P, float)
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for i in range(1, len(Q) - 2):
        t = np.linspace(0, 1, n, endpoint=i == len(Q) - 3)[:, None]
        a, b, c, d = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack(out)


# ------------------------------------------------------------------------------------------------ main gear
LINK_DY = 0.092                                    # trailing link inboard of the wheel centre [inf]
T0 = TRUNNION                                      # retraction pivot, inside the wing; rides with the wing
L0 = np.array([5.095, G.GEAR_BL - LINK_DY + 0.004, 0.385])                 # trailing-link pivot [inf]
A0 = np.array([G.X_MAIN_AXLE, G.GEAR_BL, G.MAIN_TIRE_D / 2])
BR_A = np.array([5.012, 1.428, 0.905])             # side brace: wing fitting, leg lug [inf: photos]
BR_B = np.array([5.012, 1.668, 0.690])
BR_L = (0.170, 0.158)


def _door(uv):
    """Leg door, outer face: the piece of the wing's lower skin over the stowed leg, swung down with the gear.  uv = (FS, stowed
    butt line); the retraction maps an offset (dy, dz) from the trunnion to (BL = T_y + dz, z = T_z - dy)."""
    x, b = uv[:, 0], uv[:, 1]
    zs = wing_surface_z(x, b)
    return np.stack([x, T0[1] + T0[2] - zs - 0.0006, T0[2] + b - T0[1]], 1)


def leg_door():
    s = Surf(_door, du=5e-4, dv=5e-4)
    if s.N(np.array([[5.2, 1.4]]))[0, 1] < 0:
        s.sign = -1.0
    lo, hi = DOOR_OUT.min(0) - 0.01, DOOR_OUT.max(0) + 0.01
    m = s.grid(np.linspace(lo[0], hi[0], 22), np.linspace(lo[1], hi[1], 22))
    g = lambda P, uv: door_plan_sdf(uv[:, 0], uv[:, 1])
    m = refine(s, m, [(g, 0.008)], levels=4)
    # the seal round the door, in the 4.5 mm gap to the wing skin when stowed (not along the open wheel well)
    well = lambda P, uv: WELL_R - np.hypot(uv[:, 0] - WELL_C[0], uv[:, 1] - WELL_C[1])
    ring = between(s, m, g, 0.0, 0.0045)
    ring, _ = cut(s, ring, well)
    seals = seal(s, ring, lambda q: {LV.LIVERY.under_material(): q})
    m, _ = cut(s, m, g)
    inner = s.finish(Mesh(m.V, m.F, m.N, m.UV), -0.012).flipped()
    g2 = lambda P, uv: door_plan_sdf(uv[:, 0], uv[:, 1]) + 0.045       # stiffened centre of the inner face
    bead, _ = cut(s, refine(s, m, [(g2, 0.012)], levels=2), g2)
    hat = s.finish(Mesh(bead.V, bead.F, bead.N, bead.UV), -0.019).flipped()
    hr = rim(s.finish(Mesh(bead.V, bead.F, bead.N, bead.UV), -0.012), 0.007)
    return Mesh(m.V, m.F, m.N), rim(m, 0.0095, lead=0.0025), Mesh.merge([inner, hat, hr]), seals


def build_main(parts, side, sgn):
    mir = (lambda q: q) if sgn > 0 else (lambda q: q.mirrored_y())
    s = np.array([1, sgn, 1])
    gp = Part(f"gear_main_{side}", f"{'Right' if sgn > 0 else 'Left'} main gear (trailing link)", "gear",
              pivot=dict(origin=(T0 * s).tolist(), axis=[1.0, 0.0, 0.0], kind="gear", retract=float(-sgn * 90.0)),
              group="Landing gear", material_note="Trailing link, air/oil oleo (AFM 8-25), retracts inward into the wing",
              info={"tyre": "18 x 5.5, 8-ply, 105 psi (AFM 8-26)", "track": f"{G.TRACK:.3f} m (AFM Fig 1-1, 11.2 ft)",
                    "door": "one leg-mounted door (AFM walk-around 'MLG Door'), cut out of the wing's lower skin",
                    "retraction": "inward, tyre stowed flat in the wing [inf]"})
    q = Part("tmp", "", "")
    y0 = G.GEAR_BL
    # leg: forged tube from the trunnion to the knuckle, moving inboard to the link plane
    leg = bez3([[5.085, y0, 0.900], [5.084, y0 - 0.006, 0.760], [5.086, y0 - 0.026, 0.600], [5.090, y0 - 0.044, 0.480], [5.094, y0 - 0.050, 0.405]], 8)
    u = np.linspace(0, 1, len(leg))
    fa = np.interp(u, [0, 0.12, 0.35, 0.70, 0.88, 1.0], [0.046, 0.040, 0.034, 0.032, 0.040, 0.034])
    la = np.interp(u, [0, 0.12, 0.35, 0.70, 0.88, 1.0], [0.038, 0.036, 0.031, 0.029, 0.030, 0.026])
    st = [loft(leg, np.stack([fa, la], 1))]
    st.append(cylinder(T0 - [0.115, 0, 0], T0 + [0.115, 0, 0], 0.026, n=24))
    for dx in (-0.100, 0.100):
        st.append(cylinder(T0 + [dx - 0.014, 0, 0], T0 + [dx + 0.014, 0, 0], 0.036, n=28))
    for zc in (0.735, 0.515):                                             # collars
        c = np.array([np.interp(zc, leg[::-1, 2], leg[::-1, k]) for k in range(3)])
        st.append(cylinder(c - [0, 0, 0.009], c + [0, 0, 0.009], 0.043, n=28))
    # knuckle: clevis plates and pivot bolt
    for dy in (0.026, -0.026):
        st.append(loft([[5.092, L0[1] + dy, 0.455], [5.094, L0[1] + dy, 0.415], [5.095, L0[1] + dy, 0.385], [5.095, L0[1] + dy, 0.352]],
                       [[0.026, 0.0065], [0.033, 0.0065], [0.036, 0.0065], [0.020, 0.0065]], n=24))
    # trailing arm with its axle boss
    ye = y0 - LINK_DY
    arm = bez3([[L0[0] - 0.012, L0[1], L0[2] + 0.002], [5.165, ye + 0.002, 0.350], [5.260, ye, 0.292], [A0[0], ye, A0[2]]], 8)
    u = np.linspace(0, 1, len(arm))
    hb = np.interp(u, [0, 0.10, 0.45, 0.85, 1.0], [0.030, 0.034, 0.027, 0.029, 0.020])
    st.append(loft(arm, np.stack([hb, np.interp(u, [0, 0.5, 1], [0.018, 0.0165, 0.0165])], 1), fore=(0.0, 0.0, 1.0)))
    st.append(cylinder(A0 - [0, LINK_DY + 0.0160, 0], A0 - [0, LINK_DY - 0.022, 0], 0.031, n=30))
    q.add(Mesh.merge(st), "gear_leg")
    q.add(cylinder(L0 - [0, 0.036, 0], L0 + [0, 0.036, 0], 0.014, n=18), "steel")
    q.add(cylinder(L0 + [0, 0.0355, 0], L0 + [0, 0.041, 0], 0.019, n=6), "steel_dark")
    q.add(cylinder(A0 - [0, LINK_DY, 0], A0 + [0, 0.040, 0], 0.017, n=20), "steel")
    q.add(cylinder(A0 - [0, LINK_DY + 0.0185, 0], A0 - [0, LINK_DY + 0.015, 0], 0.020, n=6), "steel_dark")
    # shock absorber: upper lug on the leg head, lower lug on the arm just ahead of the axle
    s1, s2 = np.array([5.185, y0 - 0.052, 0.800]), np.array([5.302, ye, 0.282])
    d = unit((s2 - s1)[None])[0]
    LL = float(np.linalg.norm(s2 - s1))
    q.add(Mesh.merge([cylinder(s1 + d * 0.02, s1 + d * 0.60 * LL, 0.0235, n=26), cylinder(s1 + d * 0.575 * LL, s1 + d * 0.62 * LL, 0.0275, n=26),
                      cylinder(s1 + d * 0.02, s1 + d * 0.05, 0.027, n=26)]), "gear_leg")
    q.add(cylinder(s1 + d * 0.60 * LL, s2 - d * 0.018, 0.0140, n=22), "chrome")
    q.add(Mesh.merge([cylinder(s2 - [0, 0.017, 0], s2 + [0, 0.017, 0], 0.0195, n=22), cylinder(s1 - [0, 0.018, 0], s1 + [0, 0.018, 0], 0.021, n=22)]), "gear_leg")
    q.add(Mesh.merge([loft([[5.090, y0 - 0.020, 0.835], [5.140, y0 - 0.038, 0.822], [5.188, y0 - 0.052, 0.800]], [[0.026, 0.014], [0.021, 0.012], [0.018, 0.012]], fore=(0, 0, 1.0))]), "gear_leg")
    # brake hose down the back of the leg to the caliper, downlock lug of the side brace
    hose = bez3([[5.130, y0 - 0.020, 0.840], [5.133, y0 - 0.048, 0.660], [5.140, y0 - 0.076, 0.500], [5.185, y0 - 0.112, 0.408], [5.290, y0 - 0.110, 0.360], [5.372, y0 - 0.100, 0.330]], 9)
    q.add(sweep_tube(hose, 0.0046, n=10), "black")
    q.add(Mesh.merge([cylinder([5.075, y0 - 0.012, BR_B[2]], BR_B, 0.013, n=14), cylinder(BR_B - [0.016, 0, 0], BR_B + [0.016, 0, 0], 0.016, n=16)]), "gear_leg")
    main_wheel(q, A0)
    # leg door and its two brackets
    face, edge, inner, seals = leg_door()
    for me, mat in seals:
        q.add(me, mat)
    q.add(face, LV.LIVERY.under_material()).add(edge, LV.LIVERY.under_material()).add(inner, "gear_bay")
    for zc in (0.735, 0.515):
        c = np.array([np.interp(zc, leg[::-1, 2], leg[::-1, k]) for k in range(3)])
        yd = float(_door(np.array([[c[0] + 0.05, zc - T0[2] + T0[1]]]))[0, 1]) - 0.018
        q.add(box([c[0] + 0.025, 0.5 * (c[1] + yd), zc], (0.022, yd - c[1], 0.016)), "gear_leg")
    for m, mat in q.meshes:
        gp.add(mir(Mesh(m.V, m.F, m.N)), mat)
    parts[gp.id] = gp
    build_brace(parts, side, sgn, gp.id)


def solve_knee(A, B, L1, L2, axis, bend):
    """Knee of the chain A-K-B in the plane normal to axis, on the side of bend (as js/aircraft/kinematics.js solveKnee)."""
    ax = unit(np.asarray(axis, float)[None])[0]
    d = B - A
    d = d - ax * (d @ ax)
    D = min(float(np.linalg.norm(d)), L1 + L2 - 1e-9)
    u = d / D
    a = (L1 ** 2 - L2 ** 2 + D ** 2) / (2 * D)
    h = np.sqrt(max(L1 ** 2 - a ** 2, 0.0))
    p = np.cross(ax, u)
    return A + a * u + h * (p if p @ bend > 0 else -p)


def build_brace(parts, side, sgn, gear_id):
    """Folding side brace (two links, over-centre) between the wing and the leg [obs: photos; inf: points]."""
    s = np.array([1.0, sgn, 1.0])
    A, B = BR_A * s, BR_B * s
    ax = np.array([1.0, 0, 0])
    bend = np.array([0.0, 0.0, 1.0])                   # the knee breaks upward and folds inboard into the wing
    K = solve_knee(A, B, *BR_L, ax, bend)
    e = np.array([0.012, 0, 0])
    up = Part(f"brace_main_{side}_up", f"{'Right' if sgn > 0 else 'Left'} main-gear side brace (upper link)", "gear",
              pivot=dict(origin=A.tolist(), axis=ax.tolist(), kind="brace", role="upper", gear=gear_id, A=A.tolist(), B0=B.tolist(),
                         K0=K.tolist(), L1=BR_L[0], L2=BR_L[1], bend=bend.tolist()),
              group="Landing gear", material_note="Folding side brace [inf: geometry]")
    lk = lambda a, b, w: loft([a, a + 0.5 * (b - a), b], [[0.008, w], [0.007, 0.8 * w], [0.008, w]], fore=ax, n=18)
    up.add(Mesh.merge([lk(A - e, K - e, 0.016), lk(A + e, K + e, 0.016), cylinder(K - 1.8 * e, K + 1.8 * e, 0.0135, n=16),
                       cylinder(A - 1.8 * e, A + 1.8 * e, 0.0150, n=16)]), "gear_leg")
    lo = Part(f"brace_main_{side}_lo", f"{'Right' if sgn > 0 else 'Left'} main-gear side brace (lower link)", "gear", parent=up.id,
              pivot=dict(origin=K.tolist(), axis=ax.tolist(), kind="brace", role="lower", gear=gear_id),
              group="Landing gear", material_note="Folding side brace [inf: geometry]")
    lo.add(lk(K, B, 0.017), "gear_leg")
    parts[up.id] = up
    parts[lo.id] = lo


# ------------------------------------------------------------------------------------------------ nose gear
NOSE_P = np.array([2.165, 0.0, 0.790])        # retraction pivot (top of the strut, in the bay)
NOSE_A = np.array([G.X_NOSE_AXLE, 0.0, G.NOSE_TIRE_D / 2])


def nose_wheel(p, A):
    ax = np.array([0.0, 1.0, 0.0])
    R, W = G.NOSE_TIRE_D / 2, G.NOSE_TIRE_W
    rr = 0.0790
    sd, tr, gv = tyre(A, ax, R, W, rr, n=72, grooves=(-0.27, 0.0, 0.27), gw=0.0048)
    p.add(sd, "tire").add(tr, "tire_tread").add(gv, "tire_groove")
    for sg in (-1, 1):
        fl = [(sg * 0.044, 0.056), (sg * 0.047, 0.068), (sg * 0.0495, 0.0765), (sg * 0.0515, 0.0820), (sg * 0.0480, 0.0835), (sg * 0.0445, 0.0810)]
        p.add(rev(fl, A, ax, 60, (sg * 0.02, 0.07)), "wheel")
        dish = lambda r: 0.036 + 0.008 * np.clip((r - 0.026) / 0.03, 0, 1) ** 1.6
        face, rv = wheel_face(A, ax, sg, 0.022, 0.0565, dish, (0.0090, 0.0044), 8, 0.0440, depth=0.012, n=72)
        p.add(face, "wheel").add(rv, "wheel_main")
        p.add(disk(A + [0, sg * 0.018, 0], (0, sg, 0), 0.057, n=36), "black")
        p.add(rev([(sg * 0.036, 0.024), (sg * 0.046, 0.022), (sg * 0.050, 0.019), (sg * 0.051, 0.0)], A, ax, 28, (sg * 0.02, 0.0)), "metal")
        p.add(bolts(A, ax, sg, 0.0385, 0.0300, 8, 0.0030, 0.004), "cadmium")
    p.add(rev([(-0.042, 0.058), (0.042, 0.058)], A, ax, 48, (0.0, 0.2)), "wheel_main")


def build_nose(parts):
    P, A = NOSE_P, NOSE_A
    crown = np.array([2.081, 0.0, 0.418])                  # fork crown on the strut axis; the axle trails it slightly
    d = unit((crown - P)[None])[0]
    at = lambda z: P + d * (z - P[2]) / d[2]
    gp = Part("gear_nose", "Nose gear (castering, retracts forward)", "gear",
              pivot=dict(origin=P.tolist(), axis=[0.0, 1.0, 0.0], kind="gear", retract=100.0),
              group="Landing gear", material_note="Castering nose wheel (AFM 8-26), air/oil oleo, landing light on the strut",
              info={"tyre": "5.00-5, 10-ply, 88 psi (AFM 8-26)", "retraction": "forward into the keel bay [inf]",
                    "wheelbase": f"{G.WHEELBASE:.3f} m [inf: AFM Fig 1-1 side view]"})
    st = [cylinder(at(0.815), at(0.575), 0.0320, n=30), cylinder(at(0.600), at(0.572), 0.0370, n=30), cylinder(at(0.735), at(0.710), 0.0375, n=30),
          cylinder(P - [0, 0.130, 0], P + [0, 0.130, 0], 0.0235, n=22)]
    gp.add(cylinder(at(0.580), at(0.440), 0.0215, n=26), "chrome")
    # fork: one arch over the tyre, elliptic legs down to the axle
    tyre_top = 2 * A[2]
    for sg in (-1, 1):
        path = bez3([crown + [0, 0, 0.006], crown + [0.000, sg * 0.040, -0.004], [2.074, sg * 0.0775, tyre_top - 0.004],
                     [2.063, sg * 0.0860, tyre_top - 0.075], [A[0] + 0.004, sg * 0.0860, A[2] + 0.028], [A[0], sg * 0.0860, A[2] - 0.022]], 9)
        u = np.linspace(0, 1, len(path))
        st.append(loft(path, np.stack([np.interp(u, [0, 0.25, 0.5, 0.8, 1], [0.034, 0.031, 0.024, 0.021, 0.017]),
                                       np.interp(u, [0, 0.25, 0.5, 1], [0.016, 0.0145, 0.0105, 0.0085])], 1), n=26))
        gp.add(cylinder(A + [0, sg * 0.092, 0], A + [0, sg * 0.101, 0], 0.0135, n=6), "steel_dark")
    st.append(cylinder(at(0.455), at(0.405), 0.0300, n=30))
    gp.add(Mesh.merge(st), "gear_leg")
    gp.add(cylinder(A - [0, 0.094, 0], A + [0, 0.094, 0], 0.0105, n=18), "steel")
    # torque links behind the strut (two A-frames), shimmy damper
    k0, k1, k2 = at(0.588) + [0.034, 0, 0], at(0.505) + [0.074, 0, 0], at(0.432) + [0.030, 0, 0]
    tl = []
    for a, b in ((k0, k1), (k2, k1)):
        for sg in (-1, 1):
            tl.append(loft([a + [0, sg * 0.026, 0], 0.5 * (a + b) + [0, sg * 0.018, 0], b + [0, sg * 0.007, 0]],
                           [[0.0085, 0.0050], [0.0065, 0.0042], [0.0080, 0.0045]], n=16))
        tl.append(cylinder(a - [0, 0.032, 0], a + [0, 0.032, 0], 0.0080, n=14))
    tl.append(cylinder(k1 - [0, 0.017, 0], k1 + [0, 0.017, 0], 0.0095, n=16))
    gp.add(Mesh.merge(tl), "gear_leg")
    gp.add(cylinder(k1 + [0, 0.016, 0], k1 + [0, 0.021, 0], 0.0075, n=6), "steel_dark")
    c = at(0.640)
    gp.add(Mesh.merge([cylinder(c + [0.010, -0.075, 0], c + [0.010, 0.035, 0], 0.0125, n=18), cylinder(c + [0.010, 0.034, 0], c + [0.010, 0.078, 0], 0.0055, n=12)]), "steel")
    nose_wheel(gp, A)
    # landing light on the strut, facing forward (Cirrus: 'nose gear landing light'): LED head in a finned housing
    lc = np.array([2.030, 0.0, 0.620])
    ax = np.array([-1.0, 0, 0])
    gp.add(rev([(-0.052, 0.018), (-0.045, 0.034), (-0.020, 0.0405), (0.000, 0.0430), (0.004, 0.0430), (0.004, 0.0385)], lc, ax, 36, (-0.02, 0.0)), "metal_dark")
    gp.add(rev([(0.003, 0.0385), (-0.004, 0.034), (-0.006, 0.0)], lc, ax, 32, (-0.05, 0.0)), "steel")
    leds = [disk(lc + [0.0035, 0.0205 * np.cos(a), 0.0205 * np.sin(a)], (-1, 0, 0), 0.0085, n=16) for a in np.arange(6) * np.pi / 3] + \
        [disk(lc + [0.0035, 0, 0], (-1, 0, 0), 0.0095, n=16)]
    gp.add(Mesh.merge(leds), "light_white")
    gp.add(rev([(0.003, 0.0385), (0.0065, 0.030), (0.0085, 0.015), (0.009, 0.0)], lc, ax, 32, (-0.05, 0.0)), "lens")
    gp.add(box(0.5 * (lc + [0.045, 0, 0] + at(0.620)), (0.040, 0.020, 0.020)), "gear_leg")
    gp.info["light_anchors"] = {"taxi": {"p": (lc + [-0.013, 0, 0]).tolist(), "colour": "white",
                                         "src": "Cirrus Vision Jet page: 'new nose gear landing light'; AFM 'NOSE LAND LIGHT' [inf: position]"}}
    parts[gp.id] = gp


def build(parts):
    build_main(parts, "L", -1)
    build_main(parts, "R", 1)
    build_nose(parts)


def retracted(parts, pid):
    """All vertices of a gear part when stowed (model axes)."""
    p = parts[pid]
    pv = p.pivot
    M = rotation_about(pv["axis"], np.radians(pv["retract"]), pv["origin"])
    V = np.vstack([m.V for m, _ in p.meshes])
    return V @ M[:3, :3].T + M[:3, 3]


def check_stowed(parts):
    """Stowed clearances (m): > 0 = inside.  mains: below the wing's upper skin, above / flush with the lower skin inside the
    opening; nose: above the keel."""
    out = {}
    for side in "RL":
        V = retracted(parts, f"gear_main_{side}")
        ok = np.abs(V[:, 1]) > 0.78
        zu, zl = wing_surface_z(V[:, 0], V[:, 1], upper=True), wing_surface_z(V[:, 0], V[:, 1])
        out[f"main_{side}_below_upper"] = float((zu - V[:, 2])[ok].min())
        out[f"main_{side}_above_lower"] = float((V[:, 2] - zl)[ok].min())
        s = 1 if side == "R" else -1
        M = rotation_about((1, 0, 0), np.radians(-s * 90.0), T0 * [1, s, 1])
        B = M[:3, :3] @ (BR_B * [1, s, 1]) + M[:3, 3]
        K = solve_knee(BR_A * [1, s, 1], B, *BR_L, np.array([1.0, 0, 0]), np.array([0, 0, 1.0]))
        out[f"brace_{side}_knee"] = [float(wing_surface_z(K[0], K[1], upper=True) - K[2] - 0.016), float(K[2] - 0.016 - wing_surface_z(K[0], K[1]))]
    V = retracted(parts, "gear_nose")
    z = np.interp(V[:, 0], *(lambda x: (x, G.z_bot(x)))(np.linspace(1.0, 2.6, 200)))
    out["nose_above_keel"] = float((V[:, 2] - z).min())
    out["nose_below_bay_top"] = float((G.NOSE_BAY_TOP - V[:, 2]).min())
    out["nose_fs"] = [float(V[:, 0].min()), float(V[:, 0].max())]
    out["nose_half_width"] = float(np.abs(V[:, 1]).max())
    return out


del superellipsoid
