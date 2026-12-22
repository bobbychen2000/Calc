"""
SF50 wing: tapered low wing, NACA 23015 -> 23012, single-slotted flaps, ailerons with the left trim tab and the right
servo tab, glossy de-ice boots, a concave root fairing into the fuselage, upswept wing tips with a clear lens over the leading
edge (landing and position lamps), a flush strobe lens on the outboard face, main-gear wells, heated pitot probes, flap-track canoes, fuel caps, root vortex
generators, aileron fences, static wicks.  Skins are analytic surfaces cut in parameter space (sf50_surf).
"""
from __future__ import annotations
import numpy as np
from scipy.interpolate import PchipInterpolator

from sf50_kernel import (Mesh, planar_cap, grid_surface, box, trim, cylinder, sdf2d, poly_sdf,
                         sweep_tube, Section, curve_patch, closed_body, bezier, cos_pts, naca230xx,
                         Part, rotation_matrix, disk, boundary_loops)
import sf50_geom as G
import sf50_livery as LV
from sf50_surf import Surf, Fillet, refine, cut, imprint, regions, rounded_and, rim, unit, BIG

ROOT_AF, TIP_AF = naca230xx(0.15), naca230xx(0.12)
GAP = 0.006              # half gap at the ends of a control surface [inf]


def _blend(y):
    return np.clip((np.abs(y) - 0.85) / (G.Y_TIPCAP - 0.85), 0, 1)


def airfoil_at(y):
    return ROOT_AF.blend(TIP_AF, float(_blend(y)))


def twist_at(y):
    return G.INC_ROOT + (G.INC_TIP - G.INC_ROOT) * np.clip(y, 0, G.Y_TIPCAP) / G.Y_TIPCAP


def section_at(y):
    """Right-wing section at butt line y >= 0."""
    c = float(G.wing_chord(y) + G.te_fillet(y))
    return Section(le=np.array([float(G.wing_x_le(y)), y, float(G.wing_z_le(y))]), chord=c,
                   e_c=np.array([1.0, 0, 0]), e_t=np.array([0, 0, 1.0]), twist=float(twist_at(y)), airfoil=airfoil_at(y),
                   pivot_frac=0.0)


def wing_point(y, x, z):
    """Vectorised Section.point of the right wing: chord fractions x, z at butt lines y."""
    c = G.wing_chord(y) + G.te_fillet(y)
    tw = twist_at(y)
    cs, sn = np.cos(tw), np.sin(tw)
    z = z * (1 + G.root_thick(y))
    return np.stack([G.wing_x_le(y) + (x * cs + z * sn) * c, y, G.wing_z_le(y) + (-x * sn + z * cs) * c + G.te_lift(y) * np.clip(x, 0, 1) ** 5], -1)


def af_z(y, w):
    """Section ordinate at the leading-edge-regular parameter w in [-1, 1]: x = w^2, upper surface for w > 0."""
    x = np.clip(w * w, 0, 1)
    q = _blend(y)
    cam = (1 - q) * ROOT_AF._c(x) + q * TIP_AF._c(x)
    th = (1 - q) * ROOT_AF._t(x) + q * TIP_AF._t(x)
    return cam + np.where(w >= 0, 1.0, -1.0) * th


def _wing(uv):
    y, w = uv[:, 0], np.clip(uv[:, 1], -1, 1)
    return wing_point(y, w * w, af_z(y, w))


WING = Surf(_wing, sign=1.0, du=2e-4, dv=2e-4, vlim=(-1, 1))
if WING.N(np.array([[2.5, 0.6]]))[0, 2] < 0:
    WING.sign = -1.0


def span_stations(a, b, step=0.2):
    n = max(2, int(np.ceil((b - a) / step)) + 1)
    return np.linspace(a, b, n)


# ------------------------------------------------------------------------------------------------ control-surface sections
def flap_cove(sec, n=14):
    af = sec.airfoil
    xlo, xlip = G.FLAP_X_LO, G.FLAP_X_LIP
    lo = np.array([xlo, float(af.lower(xlo))])
    zu = float(af.upper(xlip))
    lip_b = np.array([xlip, zu - 0.0050])
    c = bezier(lo, lo + [-0.040, 0.006], [xlip - 0.10, zu - 0.026], lip_b, n=n)
    return np.vstack([c, [[xlip, zu]]])


def flap_loop(sec, n=26):
    af = sec.airfoil
    xlo, xlip = G.FLAP_X_LO, G.FLAP_X_LIP
    x0u = xlip - 0.010
    xu = cos_pts(n, 0.0, 1.0) * (1 - x0u) + x0u
    zu = af.upper(xu) - 0.0065 * np.clip((x0u + 0.022 - xu) / 0.022, 0, 1)
    x0l = xlo + 0.012
    xl = (cos_pts(n, 0.0, 1.0) * (1 - x0l) + x0l)[::-1]
    zl = af.lower(xl)
    nose_top = np.array([xu[0], zu[0]])
    nose_bot = np.array([x0l, float(af.lower(x0l))])
    nose = bezier(nose_bot, nose_bot + [-0.032, 0.008], [x0u - 0.075, nose_top[1] - 0.026], nose_top, n=12)
    upper = np.stack([xu, zu], 1)
    lower = np.stack([xl, zl], 1)
    return np.vstack([upper[:-1], [[1.0, float(af.upper(1.0))]], lower[1:-1], nose[:-1]])


def hinge_arc_ends(af, xh, R):
    zh = float(af.camber(xh))

    def f(th, surf):
        return zh + R * np.sin(th) - float(surf(xh + R * np.cos(th)))
    a, b = np.pi / 2, np.pi
    for _ in range(50):
        m = 0.5 * (a + b)
        a, b = (m, b) if f(m, af.upper) > 0 else (a, m)
    tu = 0.5 * (a + b)
    a, b = np.pi, 1.5 * np.pi
    for _ in range(50):
        m = 0.5 * (a + b)
        a, b = (a, m) if f(m, af.lower) < 0 else (m, b)
    return zh, tu, 0.5 * (a + b)


def plain_cove(sec, xh, gap=0.010, n=16):
    af = sec.airfoil
    R = 0.5 * float(af.upper(xh) - af.lower(xh)) + gap
    zh, tu, tl = hinge_arc_ends(af, xh, R)
    th = np.linspace(tu, tl, n)
    return np.stack([xh + R * np.cos(th), zh + R * np.sin(th)], 1), (tu, tl, R)


def plain_surface_loop(sec, xh, n=20, x_end=1.0):
    af = sec.airfoil
    r = 0.5 * float(af.upper(xh) - af.lower(xh))
    zh = float(af.camber(xh))
    xu = cos_pts(n, 0, 1) * (x_end - xh) + xh
    upper = np.stack([xu, af.upper(xu)], 1)
    lower = np.stack([xu, af.lower(xu)], 1)[::-1]
    th = np.linspace(1.5 * np.pi, 0.5 * np.pi, 13)[1:-1]
    nose = np.stack([xh + r * np.cos(th), zh + r * np.sin(th)], 1)
    return np.vstack([upper, lower, nose])


def tab_loop(sec, x0, n=10):
    af = sec.airfoil
    r = 0.5 * float(af.upper(x0) - af.lower(x0))
    zh = float(af.camber(x0))
    xu = cos_pts(n, 0, 1) * (1 - x0 - r) + x0 + r
    upper = np.stack([xu, af.upper(xu)], 1)
    lower = np.stack([xu[::-1], af.lower(xu[::-1])], 1)
    th = np.linspace(1.5 * np.pi, 0.5 * np.pi, 9)[1:-1]
    nose = np.stack([x0 + r + r * np.cos(th), zh + r * np.sin(th)], 1)
    return np.vstack([upper, lower, nose])


def x_end_of_plain(sec, xh, gap=0.010):
    _, (tu, tl, R) = plain_cove(sec, xh, gap)
    return xh + R * np.cos(tu), xh + R * np.cos(tl)


def cut_rib(sec, cove2d, x_lo, x_up):
    af = sec.airfoil
    xs_u = cos_pts(14, 0, 1) * (1 - x_up) + x_up
    xs_l = (cos_pts(14, 0, 1) * (1 - x_lo) + x_lo)[::-1]
    poly = np.vstack([cove2d[:-1] if len(cove2d) > 2 else cove2d, np.stack([xs_u, af.upper(xs_u)], 1),
                      np.stack([xs_l, af.lower(xs_l)], 1)[:-1]])
    return sec.point(poly[:, 0], poly[:, 1])


def segmented_surface(section_fn, s0, s1, xh, tab, step=0.15, gap=0.008):
    t0, t1, xt = tab
    bodies = []
    if t0 - s0 > 0.02:
        bodies.append(closed_body(section_fn, span_stations(s0, t0, step), lambda s: plain_surface_loop(s, xh)))
    bodies.append(closed_body(section_fn, span_stations(t0, t1, step), lambda s: plain_surface_loop(s, xh, x_end=xt)))
    if s1 - t1 > 0.02:
        bodies.append(closed_body(section_fn, span_stations(t1, s1, step), lambda s: plain_surface_loop(s, xh)))
    tb = closed_body(section_fn, span_stations(t0 + gap, t1 - gap, step), lambda s: tab_loop(s, xt + 0.004))
    a, b = section_fn(t0), section_fn(t1)
    ha = a.point(np.array(xt + 0.004), np.array(float(a.airfoil.camber(xt))))
    hb = b.point(np.array(xt + 0.004), np.array(float(b.airfoil.camber(xt))))
    return Mesh.merge(bodies), tb, (ha, hb)


# ------------------------------------------------------------------------------------------------ main-gear well
# Stowed geometry [inf: inward retraction about the trunnion, sf50_gear]: the retraction maps an offset (dy, dz) from the
# trunnion to (BL = T_y + dz, z = T_z - dy), so the leg door is the piece of the lower skin it closes (sf50_gear.door_*).
TRUNNION = np.array([5.085, G.GEAR_BL, 0.820 + G.WING_DZ])
WELL_C = (G.X_MAIN_AXLE, G.GEAR_BL + G.MAIN_TIRE_D / 2 - TRUNNION[2])     # stowed tyre centre in plan
WELL_R = G.MAIN_TIRE_D / 2 + 0.013
# leg-door outline in plan when stowed (FS, BL): wide at the trunnion, sweeping aft and narrowing toward the wheel
# [inf: photos -- deployed, the door leans aft from the leg to the lower half of the wheel]
DOOR_PLAN = [(4.928, 1.660), (5.307, 1.660), (5.345, 1.580), (5.395, 1.420), (5.480, 1.230), (5.560, 1.062), (5.352, 1.052),
             (5.262, 1.200), (5.160, 1.370), (5.020, 1.500), (4.940, 1.580)]


def _smooth_closed(P, n=160, r=3):
    """Closed outline with rounded corners: a dense polygon averaged along its length."""
    P = np.asarray(P, float)
    Q = np.vstack([P, P[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n, endpoint=False)
    R = np.stack([np.interp(t, s, Q[:, 0]), np.interp(t, s, Q[:, 1])], 1)
    for _ in range(r):
        R = (np.roll(R, 1, 0) + 2 * R + np.roll(R, -1, 0)) / 4
    return R


DOOR_OUT = _smooth_closed(DOOR_PLAN)


def door_plan_sdf(x, y):
    return poly_sdf(x, np.abs(y), DOOR_OUT)


def main_opening_sdf(x, y):
    d1 = np.hypot(x - WELL_C[0], np.abs(y) - WELL_C[1]) - WELL_R
    return np.minimum(d1, door_plan_sdf(x, y) - 0.0045)


# ------------------------------------------------------------------------------------------------ wing tip
# OD5 round (2026-12-22): one analytic surface from the tip rib (BL 5.50) to the 38.7 ft span.  Photographs (SF50_FACTS S11 /
# S14): the leading edge rounds aft under a large clear lens, the lower surface sweeps up to a thin top edge that runs
# straight from the lens to a pointed aft corner behind the trailing edge, and the trailing edge curls up into that corner.
# The height (corner 0.058 m above the extrapolated upper-surface line) stays the one fitted to the AFM Fig 1-1 front view.
TIP = dict(
    k_le=0.40,          # leading edge raked aft by this share of the chord at the tip edge [inf: AFM plan, photos]
    te_ext=0.120,       # aft corner behind the extended trailing edge, m [inf: photos]
    top_rise=0.058,     # aft corner above the extrapolated upper-surface line, m [inf: AFM Fig 1-1 front view]
    t_edge=0.009,       # thickness of the top edge, m [inf]
    flat=0.70,          # share of the upper-surface camber that fades toward the edge [inf: photos: a straight top edge]
)
Y_TIP = G.SPAN / 2 - 0.0015          # (the rounded top edge adds 1.5 mm)


def _tip_raw(uv, R):
    s, w = np.clip(uv[:, 0], 0, np.pi / 2), np.clip(uv[:, 1], -1, 1)
    a = np.sin(s)                                 # spanwise fraction (dense at the edge)
    y = G.Y_TIPCAP + (Y_TIP - G.Y_TIPCAP) * a
    c0 = G.wing_chord(y)
    k = TIP["k_le"] * (1 - np.sqrt(np.maximum(1 - a ** 2.6, 0.0)))
    ext = TIP["te_ext"] * a ** 3.0
    x_le = k * c0
    c = c0 - x_le + ext
    x = np.clip(w * w, 0, 1)
    cam, th = TIP_AF._c(x), TIP_AF._t(x)
    up = (cam + th) * c * (1 - TIP["flat"] * a ** 2)
    h = 2 * th * c * np.sqrt(np.maximum(1 - a ** 2.2, 0.0)) + TIP["t_edge"] * a ** 4 * np.sqrt(np.clip(np.sin(np.pi * x), 0, 1))
    lift = R * a ** 2.6 * np.clip(x, 0, 1) ** 2.2
    z = np.where(w >= 0, up, up - h) + lift
    X = x_le + x * c
    tw = twist_at(y)
    cs, sn = np.cos(tw), np.sin(tw)
    return np.stack([G.wing_x_le(y) + X * cs + z * sn, y, G.wing_z_le(y) - X * sn + z * cs], -1)


def _upper_line(bl):
    """The front-view upper outline (highest point of each section) extrapolated to butt line bl."""
    ys = np.linspace(3.5, 5.4, 12)
    w = np.linspace(0.3, 0.85, 60)
    top = [float(_wing(np.stack([np.full_like(w, y), w], 1))[:, 2].max()) for y in ys]
    k = np.polyfit(ys, top, 1)
    return float(np.polyval(k, bl))


def _solve_rise():
    lo, hi = 0.0, 0.30
    target = _upper_line(Y_TIP) + TIP["top_rise"]
    for _ in range(40):
        R = 0.5 * (lo + hi)
        z = _tip_raw(np.array([[np.pi / 2, 1.0]]), R)[0, 2]
        lo, hi = (R, hi) if z < target else (lo, R)
    return 0.5 * (lo + hi)


TIP_R = _solve_rise()
TIPS = Surf(lambda uv: _tip_raw(uv, TIP_R), sign=1.0, du=5e-4, dv=2e-4, ulim=(0, np.pi / 2), vlim=(-1, 1))
if TIPS.N(np.array([[0.4, 0.6]]))[0, 2] < 0:
    TIPS.sign = -1.0


def lens_half(y):
    """Lens width behind the leading edge on the upper / lower surface (m) at butt line y."""
    t = np.clip((y - 5.525) / (5.845 - 5.525), 0, 1)
    return 0.036 + 0.079 * t ** 0.8, 0.032 + 0.066 * t ** 0.8


def lens_g(P, uv):
    """Clear lens over the tip leading edge: a teardrop whose blunt end wraps the rounded corner [inf: photos]."""
    a, w = np.sin(np.clip(uv[:, 0], 0, np.pi / 2)), uv[:, 1]
    y = P[:, 1]
    c = G.wing_chord(y)
    d = w * w * c                                     # distance behind the leading edge (chordwise)
    up, lo = lens_half(y)
    half = np.where(w >= 0, up, lo)
    f1 = d - half
    f2 = np.maximum(5.525 - y, y - 5.862)
    return rounded_and(f1, f2, 0.022) + 0 * a


def strobe_g(P, uv):
    """Flush strobe lens on the outboard face of the tip, ahead of the aft corner (seen from abeam and behind) [inf]."""
    x, y = uv[:, 1] ** 2, P[:, 1]
    fx = np.abs(x - 0.72) * G.wing_chord(y) - 0.055
    s = np.clip(uv[:, 0], 0, np.pi / 2)
    fs = np.abs(s - 1.19) * 0.060 - 0.0125             # along the girth of the outboard face (~ 60 mm per radian there)
    return np.where(uv[:, 1] < 0, rounded_and(fx, fs, 0.010), BIG)


def tip_parts():
    """-> dict of meshes of the right tip and its lamp anchors."""
    m = TIPS.grid(np.linspace(0, np.pi / 2, 34), np.linspace(-1, 1, 81))
    m = refine(TIPS, m, [(lens_g, 0.010), (strobe_g, 0.006)], levels=4)
    lens, skin = cut(TIPS, m, lens_g)
    st_lens, skin = cut(TIPS, skin, strobe_g)
    strobe = TIPS.finish(cut(TIPS, st_lens, lambda P, uv: strobe_g(P, uv) + 0.003)[0], -0.006)
    pin = TIPS.metric(lambda P: P[:, 1] - 5.520)
    skin = imprint(TIPS, skin, pin)
    band, skin = cut(TIPS, skin, lambda P, uv: np.abs(pin(P, uv)) - 0.005)
    # the thin top edge closes the surface at s = pi / 2
    ws = np.linspace(0, 1, 60)
    e = np.full_like(ws, np.pi / 2)
    U, L = TIPS.P(np.stack([e, ws], 1)), TIPS.P(np.stack([e, -ws], 1))
    rows = np.array([U, 0.5 * (U + L) + [0, 0.0015, 0], L])
    edge = grid_surface(rows)
    if edge.N[:, 1].mean() < 0:
        edge = edge.flipped()
    # lamp unit: LED heads standing in the lens volume, facing forward (landing) or square to the raked leading edge (position),
    # in front of a gloss-black back wall that joins the upper and lower lens edges [inf: layout]
    sg = np.linspace(np.arcsin((5.530 - G.Y_TIPCAP) / (Y_TIP - G.Y_TIPCAP)), np.arcsin((5.857 - G.Y_TIPCAP) / (Y_TIP - G.Y_TIPCAP)), 30)
    y_ = TIPS.P(np.stack([sg, 0 * sg], 1))[:, 1]
    c_ = G.wing_chord(y_)
    up_, lo_ = lens_half(y_)
    house = grid_surface(np.linspace(TIPS.P(np.stack([sg, np.sqrt(up_ / c_)], 1)), TIPS.P(np.stack([sg, -np.sqrt(lo_ / c_)], 1)), 5) + [0.024, 0, 0])
    if house.N[:, 0].mean() > 0:
        house = house.flipped()
    wq = np.linspace(-np.sqrt((lo_[0] + 0.024) / c_[0]), np.sqrt((up_[0] + 0.024) / c_[0]), 40)      # inboard end wall of the lamp bay
    house = Mesh.merge([Mesh(house.V, house.F, house.N), planar_cap(TIPS.P(np.stack([np.full(40, sg[0] - 0.004), wq], 1)), (0, 1, 0))])

    def head(y0, back, r, square):
        """Round LED head at butt line y0, `back` metres inside the leading edge -> (lamp face, bezel)."""
        s0 = float(np.arcsin((y0 - G.Y_TIPCAP) / (Y_TIP - G.Y_TIPCAP)))
        q = TIPS.P(np.array([[s0 - 0.01, 0.0], [s0, 0.0], [s0 + 0.01, 0.0]]))
        t = unit((q[2] - q[0])[None])[0]
        out = unit((np.array([-1.0, 0, 0]) - np.array([-1.0, 0, 0]) @ t * t)[None])[0]        # square to the edge
        c0 = q[1] - back * out
        d = out if square else np.array([-1.0, 0.0, 0.0])
        ring = [disk(c0 - 0.0008 * d, d, r * 1.30, n=26), cylinder(c0 - 0.012 * d, c0 - 0.001 * d, r * 1.30, n=26)]
        return disk(c0, d, r, n=24), Mesh.merge(ring)
    land = [head(yy, 0.029, 0.0105, False) for yy in (5.590, 5.625, 5.660)]
    navs = [head(yy, 0.033, 0.0095, True) for yy in (5.712, 5.746)]
    bezels = Mesh.merge([b_ for _, b_ in land + navs])
    nav = Mesh.merge([a_ for a_, _ in navs])
    land = [a_ for a_, _ in land]

    def centre(mm, out):
        n = unit(mm.N.mean(0)[None])[0]
        return mm.V.mean(0) + out * n

    anchors = dict(nav=centre(nav, 0.012), land=centre(Mesh.merge(land), 0.012), strobe=centre(strobe, 0.012))
    return dict(skin=skin, band=band, edge=edge, lens=Mesh.merge([TIPS.finish(lens, 0.0004), TIPS.finish(st_lens, 0.0004)]), house=house, lamp_white=Mesh.merge(land),
                lamp_nav=nav, strobe_lamp=strobe, bezels=bezels, rims=Mesh.merge([rim(lens, 0.010), rim(st_lens, 0.010)]), anchors=anchors)


# ------------------------------------------------------------------------------------------------ root fairing
def root_lines():
    """Where the wing contour meets the fuselage: w -> butt line of the bare intersection and of the fairing's foot."""
    w = np.linspace(-1, 1, 161)
    y = np.linspace(1.5, 0.25, 120)
    F = np.array([G.fus_implicit(_wing(np.stack([np.full_like(w, yy), w], 1))) for yy in y])
    k = np.argmax(F < 0, 0)
    a, b = y[np.maximum(k - 1, 0)].copy(), y[k].copy()
    for _ in range(40):
        mid = 0.5 * (a + b)
        ins = G.fus_implicit(_wing(np.stack([mid, w], 1))) < 0
        a, b = np.where(ins, a, mid), np.where(ins, mid, b)
    ys = 0.5 * (a + b)
    x = w * w
    up = np.interp(x, [0, 0.08, 0.35, 0.65, 0.85, 1.0], [0.105, 0.135, 0.170, 0.195, 0.165, 0.105])
    lo = np.interp(x, [0, 0.10, 0.30, 0.75, 1.0], [0.105, 0.070, 0.045, 0.050, 0.070])
    return w, ys, ys + np.where(w >= 0, up, lo)


W_R, Y_SIDE, Y_FOOT = root_lines()


def foot_y(w):
    return np.interp(w, W_R, Y_FOOT)


def _inboard(y, w):
    """Unit direction inboard along the dihedral, in the wing's tangent plane at (y, w)."""
    n = WING.N(np.stack([y, w], 1))
    d = np.array([0.0, -np.cos(G.DIHEDRAL), -np.sin(G.DIHEDRAL)])
    return unit(d - (n @ d)[:, None] * n)


def root_fillet():
    """Fairing right: a Fillet round the whole wing contour, closed behind the trailing edge [inf: shape from photos]."""
    n = 200
    w = np.linspace(-1, 1, n)
    ys, yf = np.interp(w, W_R, Y_SIDE), foot_y(w)
    S = _wing(np.stack([ys, w], 1))
    foot = _wing(np.stack([yf, w], 1))
    tf = _inboard(yf, w)
    T2 = np.gradient(S[:, [0, 2]], axis=0)
    N2 = unit(np.stack([-T2[:, 1], T2[:, 0]], 1))                    # contour lower TE -> LE -> upper TE: outward = left
    if N2[int(0.8 * n), 1] < 0:
        N2 = -N2
    # smooth the normal round the leading edge and add the fan behind the trailing edge
    x = w * w
    d = np.where(w >= 0, np.interp(x, [0, 0.05, 0.3, 0.7, 1.0], [0.215, 0.200, 0.180, 0.170, 0.095]),
                 np.interp(x, [0, 0.05, 0.25, 0.7, 1.0], [0.215, 0.150, 0.060, 0.050, 0.060]))
    m = 40
    au, al = np.arctan2(N2[-1, 1], N2[-1, 0]), np.arctan2(N2[0, 1], N2[0, 0])
    ang = np.linspace(au, al, m + 2)[1:-1]
    q = np.linspace(0, 1, m + 2)[1:-1]
    dd = (1 - q) * d[-1] + q * d[0] + 0.10 * np.sin(np.pi * q) ** 2
    yt = (1 - q) * yf[-1] + q * yf[0]
    Se = (1 - q)[:, None] * S[-1] + q[:, None] * S[0]
    fe = _wing(np.stack([yt, np.ones(m)], 1))
    te = _inboard(yt, np.full(m, 0.999))
    # behind the trailing edge the fairing leaves the wing aft, not inboard: a tail cone instead of a pinched fan
    th = np.radians(45.0) * np.sin(np.pi * q) ** 1.5
    te = unit(np.cos(th)[:, None] * te + np.sin(th)[:, None] * np.array([1.0, 0, 0.10]))
    # one closed line: contour (n points), then the fan behind the trailing edge (m); what is smoothed runs on over the join under the trailing edge
    S = np.vstack([S, Se])
    foot, tf, N2 = np.vstack([foot, fe]), np.vstack([tf, te]), np.vstack([N2, np.stack([np.cos(ang), np.sin(ang)], 1)])
    d = np.r_[d, dd]
    ring = lambda A: (np.roll(A, 1, 0) + 2 * A + np.roll(A, -1, 0)) / 4
    for _ in range(3):
        d = ring(d)
    X, Z = S[:, 0] + d * N2[:, 0], S[:, 2] + d * N2[:, 1]
    Z = np.maximum(Z, G.z_bot(X) + 0.03)
    j = np.arange(n + m, dtype=float)                                # run the top line smoothly round the tail, more and more so from 0.83 to 0.93 of the contour
    tail = np.where(j < 40, np.clip((20 - j) / 16, 0, 1), np.clip((j - 0.83 * n) / (0.10 * n), 0, 1))
    tail = tail * tail * (3 - 2 * tail)
    nw = np.vstack([WING.N(np.stack([yf, w], 1)), np.zeros((m, 3))])  # the wing's normal along the foot line: there the fairing starts in the wing's own skin
    for _ in range(60):
        X, Z = X + tail * (ring(X) - X), Z + tail * (ring(Z) - Z)
        tf = tf + (tail * (j > 40))[:, None] * (ring(tf) - tf)
        tf = unit(tf - np.sum(tf * nw, 1)[:, None] * nw)
    top = np.stack([X, G.side_y(X, Z), Z], 1)
    # skin normal of the fuselage there, and the in-skin direction back toward the wing contour
    e = 1e-3
    g = np.stack([(G.fus_implicit(top + e * v) - G.fus_implicit(top - e * v)) / (2 * e) for v in np.eye(3)], 1)
    nf = unit(g)
    v = S - top
    tt = unit(v - np.sum(v * nf, 1)[:, None] * nf)
    again = lambda A: np.vstack([A, A[:1]])
    fl = Fillet(again(foot), again(tf), again(top), again(tt), 0.60, 0.50, closed=True)
    # the surface must stay outside the skin it runs onto: behind the trailing edge it dipped under it for part of its way (15 mm) and came out again, a crumpled end.
    # Where it would, its tangent at the wing turns away from the body (along the wing's skin; behind the trailing edge straight away)
    P1 = fl.ctrl[1](fl.c)[:-1]
    v = np.linspace(0.08, 0.94, 22)
    away = unit(nf - np.sum(nf * nw, 1)[:, None] * nw)
    move = np.zeros((n + m, 3))
    for _ in range(20):
        F = np.array([G.fus_implicit(fl._fn(np.stack([fl.c[:-1], np.full(n + m, a)], 1))) - 0.002 * np.sin(np.pi * a) for a in v])
        h = np.maximum(0, -F.min(0))
        if h.max() < 2e-4:
            break
        h = np.max([np.roll(h, i) for i in range(-3, 4)], 0)
        for _ in range(8):
            h = ring(h)
        move += away * (1.6 * h)[:, None]
        q_ = move
        for _ in range(6):
            q_ = ring(q_)
            q_ = q_ - np.sum(q_ * nw, 1)[:, None] * nw
        fl.ctrl[1] = fl.curve(again(P1 + q_))
    fl.orient((0.75 * n / (n + m), 0.5), np.array([0.0, 0.6, 0.8]))
    return calm_tail(fl, fl.c[n - 1], foot[n + m // 2])


def calm_tail(fl, u_te, at, sigma=0.022, near=0.12, far=0.26):
    """Where the wing's trailing edge ends in the fairing's tail the surface turns through half a circle on a few centimetres, and its exact normals drew a small crumple of
    highlights there.  Within `far` metres of the point `at` the shading takes them averaged over `sigma` metres of the surface; at the edges they stay those of the
    skins the fairing runs onto."""
    from scipy.spatial import cKDTree
    exact, S = fl.surf.N, fl.surf
    g = S.grid(np.unique(np.r_[np.linspace(0, 0.10, 90), np.linspace(0.84, 0.93, 60), np.linspace(0.93, 1, 141)]), np.linspace(0, 1, 97))
    P0, P1, P2 = (g.V[g.F[:, k]] for k in range(3))
    area = 0.5 * np.linalg.norm(np.cross(P1 - P0, P2 - P0), axis=1)
    c = (P0 + P1 + P2) / 3
    q = (np.linalg.norm(c - at, axis=1) < far + 3 * sigma) & (area > 0)
    c, nc = c[q], unit(g.N[g.F[q]].sum(1)) * area[q][:, None]
    tree = cKDTree(c)
    ramp = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))

    def N(uv):
        uv = np.asarray(uv, float)
        n, P = exact(uv), S.P(uv)
        k = 1 - ramp((np.linalg.norm(P - at, axis=1) - near) / (far - near))
        k = k * ramp((1 - uv[:, 1]) / 0.12) * np.where(uv[:, 0] < u_te, ramp(uv[:, 1] / 0.10), 1.0)
        i = np.nonzero(k > 1e-3)[0]
        for a, near_ in zip(i, tree.query_ball_point(P[i], 3 * sigma)):
            d2 = np.sum((c[near_] - P[a]) ** 2, 1)
            w = np.sum(nc[near_] * np.exp(-0.5 * d2 / sigma ** 2)[:, None], 0)
            n[a] = (1 - k[a]) * n[a] + k[a] * w / np.linalg.norm(w)
        return unit(n)
    S.N = N
    return fl


# ------------------------------------------------------------------------------------------------ build
def boot_g(P, uv):
    """De-ice boot: a leading-edge band with rounded ends [obs: AFM, AOPA; inf: extent]."""
    y, w = P[:, 1], uv[:, 1]
    d = w * w * (G.wing_chord(y) + G.te_fillet(y))
    f1 = d - np.where(w >= 0, 0.105, 0.085)
    f2 = np.maximum(foot_y(w) + 0.030 - y, y - 5.455)
    return rounded_and(f1, f2, 0.018)


def build_right():
    # (the skin starts well inside the fairing's foot everywhere, also at the trailing edge where the fuselage has narrowed: started at BL 0.62 it left a
    # wedge-shaped hole, 0.16 m wide at the trailing edge, open to the fuselage side between lower skin and fairing)
    ys = np.unique(np.r_[np.linspace(0.30, 0.62, 8), np.linspace(0.62, 1.10, 11), G.Y_FLAP[0], span_stations(1.30, 3.38, 0.14), G.Y_FLAP[1], G.Y_AIL[0], span_stations(3.70, 5.20, 0.14),
                         G.Y_AIL[1], 5.40, G.Y_TIPCAP])
    m = WING.grid(ys, np.linspace(-1, 1, 97))
    ax = lambda uv: uv[:, 1] ** 2
    xl_a, xu_a = x_end_of_plain(section_at(0.5 * sum(G.Y_AIL)), G.AIL_XH)
    chord = lambda P: G.wing_chord(P[:, 1]) + G.te_fillet(P[:, 1])

    def cut_g(y0, y1, x_lo, x_up):
        return lambda P, uv: np.maximum(np.maximum(y0 - P[:, 1], P[:, 1] - y1),
                                        (np.where(uv[:, 1] >= 0, x_up, x_lo) - ax(uv)) * chord(P))
    g_flap = cut_g(*G.Y_FLAP, G.FLAP_X_LO, G.FLAP_X_LIP)
    g_ail = cut_g(*G.Y_AIL, xl_a, xu_a)
    # (4 mm of overlap under the fairing's foot: both lie in one plane there, and with 15 mm of it the wing showed through the fairing in dashes. Measured on the skin: at
    # the trailing edge, which runs aft along the body, 4 mm of butt line were 20 mm of wing, and they stood out of the fairing's tail as bright slivers)
    def g_foot(P, uv):
        Pu, Pv = WING.frame(uv)
        s_ = -(foot_y(uv[:, 1] + 2e-3) - foot_y(uv[:, 1] - 2e-3)) / (np.minimum(uv[:, 1] + 2e-3, 1) - np.maximum(uv[:, 1] - 2e-3, -1))
        E, F_, G_ = np.sum(Pu * Pu, 1), np.sum(Pu * Pv, 1), np.sum(Pv * Pv, 1)
        k = np.sqrt(np.maximum((G_ - 2 * F_ * s_ + E * s_ * s_) / np.maximum(E * G_ - F_ * F_, 1e-18), 1.0))
        return (P[:, 1] - foot_y(uv[:, 1])) + 0.004 / k
    g_well = lambda P, uv: np.where(uv[:, 1] < 0, main_opening_sdf(P[:, 0], P[:, 1]), BIG)
    cap = (4.02, 0.30)                               # fuel filler cap (BL, chord share) [inf: photos]
    pc = wing_point(np.array([cap[0]]), np.array([cap[1]]), af_z(np.array([cap[0]]), np.sqrt(np.array([cap[1]]))))[0]
    g_cap = lambda P, uv: np.where(uv[:, 1] > 0, np.hypot(P[:, 0] - pc[0], P[:, 1] - pc[1]) - 0.046, BIG)
    m = refine(WING, m, [(g_flap, 0.03), (g_ail, 0.03), (g_foot, 0.03), (g_well, 0.010), (boot_g, 0.030), (g_cap, 0.008)],
               levels=5, sag=0.0006, sag_levels=2)
    _, m = cut(WING, m, g_flap)
    _, m = cut(WING, m, g_ail)
    _, m = cut(WING, m, g_foot)
    hole, m = cut(WING, m, g_well)
    reg = regions(WING, m, [("deice_boot", boot_g), ("strip_grey", lambda P, uv: np.maximum(g_cap(P, uv), -g_cap(P, uv) - 0.012)),
                            ("metal", g_cap), ("under", lambda P, uv: uv[:, 1])], "paint")
    out = {"reg": reg, "ribs": [], "cove": [], "well_edge": rim(hole, 0.020)}
    yf = span_stations(*G.Y_FLAP, 0.12)
    out["cove"].append(curve_patch(section_at, yf, flap_cove, outward_hint=lambda s: s.e_c))
    ya = span_stations(*G.Y_AIL, 0.12)
    out["cove"].append(curve_patch(section_at, ya, lambda s: plain_cove(s, G.AIL_XH)[0], outward_hint=lambda s: s.e_c))
    for y, sgn in ((G.Y_FLAP[0], +1), (G.Y_FLAP[1], -1)):
        sec = section_at(y)
        out["ribs"].append(planar_cap(cut_rib(sec, flap_cove(sec), G.FLAP_X_LO, G.FLAP_X_LIP), (0, sgn, 0)))
    for y, sgn in ((G.Y_AIL[0], +1), (G.Y_AIL[1], -1)):
        sec = section_at(y)
        cove, _ = plain_cove(sec, G.AIL_XH)
        xl_e, xu_e = x_end_of_plain(sec, G.AIL_XH)
        out["ribs"].append(planar_cap(cut_rib(sec, cove[::-1], xl_e, xu_e), (0, sgn, 0)))
    out["flap"] = closed_body(section_at, span_stations(G.Y_FLAP[0] + GAP, G.Y_FLAP[1] - GAP, 0.12), flap_loop)
    return out


def wing_surface_z(x, y, upper=False):
    """Wing surface height at plan points (x, |y|) (vectorised)."""
    x, y = np.broadcast_arrays(np.asarray(x, float), np.abs(np.asarray(y, float)))
    c = G.wing_chord(y) + G.te_fillet(y)
    u = np.clip((x - G.wing_x_le(y)) / c, 0, 1)
    w = np.sqrt(u) * (1 if upper else -1)
    for _ in range(3):                                 # the section ordinate shifts x by z sin(twist)
        P = wing_point(y, w * w, af_z(y, w))
        u = np.clip(u + (x - P[..., 0]) / c, 0, 1)
        w = np.sqrt(u) * (1 if upper else -1)
    return wing_point(y, w * w, af_z(y, w))[..., 2]


def add_split(p, m, top, under):
    """A closed control surface or fairing: faces that look down in the paint of the undersides."""
    if top == under:
        return p.add(m, top)
    lo = m.face_normals()[:, 2] < 0
    for k, mat in ((~lo, top), (lo, under)):
        if k.any():
            p.add(Mesh(m.V, m.F[k], m.N), mat)
    return p


def build(parts):
    R = build_right()
    TX = tip_parts()
    FL = root_fillet()
    # (15 mm: the clear coat mirrors straight shadow edges here, and 30 mm drew them wavy; closer round the tail, which turns through half a circle on 6 % of the length)
    fm = FL.surf.grid(np.unique(np.r_[np.linspace(0, 0.93, 281), np.linspace(0.93, 1, 91)]), np.linspace(0, 1, 33))
    # well liner: a shallow dish above the lower-skin opening (right side)
    xs = np.linspace(4.90, 5.62, 40)
    ysl = np.linspace(WELL_C[1] - WELL_R - 0.02, 1.70, 44)
    X, Y = np.meshgrid(xs, ysl, indexing="ij")
    zl, zu = wing_surface_z(X, Y), wing_surface_z(X, Y, upper=True)
    dish = grid_surface(np.stack([X, Y, zl + 0.80 * (zu - zl)], -1))
    if dish.N[:, 2].mean() > 0:
        dish = dish.flipped()
    dish = trim(dish, main_opening_sdf(dish.V[:, 0], dish.V[:, 1]) - 0.02, "negative")
    from sf50_fuselage import paint, paint_fields, imprint_paint
    surf = FL.surf
    # the fairing's lower half, from the leading edge round to the point of its tail, is belly; the edge of the light belly runs on from there (sf50_livery.py `belly`)
    u_le, u_te = float(FL.c[100]) - 0.0015, float(FL.c[200 + np.argmax(FL.ctrl[3](FL.c)[200:, 0])])
    under = lambda P, uv: np.minimum(uv[:, 0] - u_le, u_te - uv[:, 0]) * FL.length
    if LV.LIVERY.L["belly"]:                         # ahead of the wing and behind it the edge on the body runs on across the fairing
        side = under
        under = lambda P, uv: np.where((P[:, 0] < 4.60) | ((uv[:, 0] > FL.c[200]) & (P[:, 0] > 6.70)), LV.LIVERY.belly(P), side(P, uv))
    fm = imprint_paint(refine(surf, fm, paint_fields(surf, under), levels=2), surf)
    fil = paint(fm, surf=surf, belly=under)
    wm, um = LV.LIVERY.wing_material(), LV.LIVERY.under_material()
    for side, sgn in (("R", 1), ("L", -1)):
        mir = (lambda m: m) if sgn > 0 else (lambda m: m.mirrored_y())
        p = Part(f"wing_{side}", f"{'Right' if sgn > 0 else 'Left'} wing", "wing", group="Wing",
                 material_note="Carbon spar, carbon sandwich skins, integral fuel tank (296 US gal usable total, TCDS)",
                 info={"airfoil": "NACA 23015 root -> NACA 23012 tip [inf: SF50 section unpublished]",
                       "root chord (BL 0)": f"{G.C0:.3f} m", "tip chord (span/2)": f"{G.wing_chord(G.WING_SEMI_REF):.3f} m",
                       "LE sweep": f"{np.degrees(G.LE_SWEEP):.2f} deg [inf]", "dihedral": f"{np.degrees(G.DIHEDRAL):.1f} deg [inf]",
                       "area": f"{G.WING_AREA} m2 (TCDS)"})
        for mat, me in R["reg"].items():
            p.add(mir(me), {"paint": wm, "under": um}.get(mat, mat))
        for mat, me in fil.items():
            p.add(mir(me), mat)
        p.add(mir(Mesh.merge(R["ribs"] + R["cove"])), wm).add(mir(dish), "gear_bay").add(mir(R["well_edge"]), um)
        tm = LV.LIVERY.tip_material()
        p.add(mir(TX["skin"]), tm).add(mir(TX["edge"]), tm).add(mir(TX["band"]), LV.SLOT_MATERIAL["pin"]).add(mir(TX["rims"]), "black")
        p.info["tip"] = ("upswept tip: leading edge raked aft %.0f %% of the chord under the lens, lower surface swept up to a thin top edge, "
                         "aft corner %.2f m behind the trailing edge and %.3f m above the extrapolated upper-surface line [inf: AFM Fig 1-1 "
                         "plan / front, photographs]; outermost point at the 38.7 ft span [obs]" % (100 * TIP["k_le"], TIP["te_ext"], TIP["top_rise"]))
        parts[p.id] = p
        build_controls(parts, R, side, sgn, mir)
        build_tip_lights(p, TX, side, sgn, mir)
        build_wing_details(p, parts[f"flap_fairings_{side}"], sgn, mir)


def hinge_line(y0, y1, xc, zc_fn=None):
    a, b = section_at(y0), section_at(y1)
    ha = a.point(np.array(xc), np.array(float(a.airfoil.camber(xc)) if zc_fn is None else zc_fn(a)))
    hb = b.point(np.array(xc), np.array(float(b.airfoil.camber(xc)) if zc_fn is None else zc_fn(b)))
    return ha, hb


CANOE = dict(at=0.795, length=0.430, depth=0.122, half=0.043)   # centre (chord share), metres [inf: photographs]


def canoe(y):
    """Flap-track fairing: a short, deep half-moon under the flap, flat against the lower surface, its lower edge rounded [obs: photographs west-coast-jet
    0179 and air-to-air 08, looked at only; inf: size]."""
    sec = section_at(y)
    o = CANOE
    k_ = float(sec.chord) / 1.60                       # a little smaller outboard
    L, D, H = o["length"] * k_ ** 0.5, o["depth"] * k_ ** 0.5, o["half"] * k_ ** 0.3
    n, k = 44, 36
    t = 0.5 * (1 - np.cos(np.linspace(0, np.pi, n)))
    a = np.linspace(0, 2 * np.pi, k, endpoint=False)
    rows = []
    for ti in t:
        x = o["at"] + (ti - 0.5) * L / sec.chord
        p = sec.point(np.array(x), np.array(float(sec.airfoil.lower(min(x, 1.0)))))
        q = max(4 * ti * (1 - ti), 0.0)
        deep = D * q ** 0.60 * (0.94 + 0.12 * ti)      # the deepest point a little behind the middle
        wide = H * q ** 0.52
        cs, sn = np.cos(a), np.sin(a)
        r = (np.abs(cs) ** 2.3 + np.abs(sn) ** 2.3) ** (-1 / 2.3)
        rows.append(np.stack([np.full(k, p[0]), y + wide * r * cs, p[2] + 0.004 + np.where(sn < 0, deep + 0.004, 0.012 * q) * r * sn], 1))
    m = grid_surface(np.array(rows), close_v=True)
    low = np.argmin(m.V[:, 2])
    if m.N[low, 2] > 0:
        m = m.flipped()
    return m


def build_controls(parts, R, side, sgn, mir):
    m = lambda v: np.asarray(v) * [1, sgn, 1]
    wm, um = LV.LIVERY.wing_material(), LV.LIVERY.under_material()
    # single-slotted flap on a drop hinge below the lower surface [inf: hinge position]; TCDS: 15 deg (50 %), 39 deg (100 %)
    ha, hb = hinge_line(G.Y_FLAP[0], G.Y_FLAP[1], 0.80, lambda s: float(s.airfoil.lower(0.80)) - 0.065)
    ha, hb = m(ha), m(hb)
    axis = (hb - ha) / np.linalg.norm(hb - ha) * sgn
    f = Part(f"flap_{side}", f"{'Right' if sgn > 0 else 'Left'} flap (single-slotted)", "controls_wing",
             pivot=dict(origin=ha.tolist(), axis=axis.tolist(), kind="flap", travel=[0.0, 0.0, 0.0], max=39.0,
                        settings=[0, 15, 39]),
             group="Flight controls", material_note="Aluminium (Wikipedia: 'primary flight control surfaces and wing flaps are aluminum')",
             info={"deflection": "UP 0, 50 % 15.0 deg, 100 % 39.0 deg (FAA TCDS A00018CH)", "span": f"BL {G.Y_FLAP[0]}-{G.Y_FLAP[1]} [inf]"})
    add_split(f, mir(R["flap"]), wm, um)
    # flap-track canoes: the nose is fixed to the wing, the tail rides on the flap (split at the shroud, closed by bulkheads)
    # the bulkheads are dark, as every gap: in the paint of the undersides they flashed white through the slit for single frames when seen from abeam
    fore, aft, dark = [], [], ([], [])
    for y in (1.42, 2.46, 3.40):
        c = canoe(y)
        xs = float(section_at(y).point(np.array(0.735), np.array(0.0))[0])
        a, b = trim(c, xs - 0.002 - c.V[:, 0], "positive"), trim(c, c.V[:, 0] - xs - 0.002, "positive")
        for m_, lst, dk, sg in ((a, fore, dark[0], 1.0), (b, aft, dark[1], -1.0)):
            lst.append(m_)
            for loop in boundary_loops(m_):
                if len(loop) > 8 and np.ptp(m_.V[loop, 0]) < 1e-3:
                    dk.append(planar_cap(m_.V[loop], (sg, 0, 0)))
                    if sg > 0:                         # a tongue 1 mm inside the outline bridges the 4 mm slit
                        L = m_.V[loop]
                        c0 = 0.5 * (L.min(0) + L.max(0))
                        T = c0 + (L - c0) * (1 - 0.002 / np.maximum(np.ptp(L, 0), 0.02)) + [0.0002, 0, 0]
                        t_ = grid_surface(np.array([T, T + [0.0034, 0, 0]]), close_v=True)
                        lst.append(t_ if np.sum(t_.N * (t_.V - c0) * [0, 1, 1]) > 0 else t_.flipped())
                        dk.append(planar_cap(T + [0.0034, 0, 0], (1, 0, 0)))
    f.add(mir(Mesh.merge(dark[1])), "seal")
    f.add(mir(Mesh.merge(aft)), um)
    fx = Part(f"flap_fairings_{side}", f"{'Right' if sgn > 0 else 'Left'} flap-track fairings, aileron fence", "controls_wing",
              group="Wing", material_note="Three short half-moon fairings per side, their aft halves on the flap [obs: photos; inf: stations, size]")
    fx.add(mir(Mesh.merge(fore)), um).add(mir(Mesh.merge(dark[0])), "seal")
    parts[fx.id] = fx
    parts[f.id] = f
    # aileron + tab: left = roll trim tab (TCDS 'LH Aileron Trim' +-10 deg, AFM 'LH Aileron, Roll Trim Tab'),
    # right = roll servo tab (AFM 'RH Aileron, Roll Servo Tab')
    body, tabm, (ta, tb) = segmented_surface(section_at, G.Y_AIL[0] + GAP, G.Y_AIL[1] - GAP, G.AIL_XH,
                                             (G.Y_AIL[0] + 0.10, G.Y_AIL[0] + 0.62, 0.90), step=0.12)
    ha, hb = hinge_line(G.Y_AIL[0], G.Y_AIL[1], G.AIL_XH)
    ha, hb = m(ha), m(hb)
    axis = (hb - ha) / np.linalg.norm(hb - ha) * sgn
    ai = Part(f"aileron_{side}", f"{'Right' if sgn > 0 else 'Left'} aileron", "controls_wing",
              pivot=dict(origin=ha.tolist(), axis=axis.tolist(), kind="aileron", range=[-15.0, 11.5], sign=sgn),
              group="Flight controls", material_note="Aluminium, sealed gap",
              info={"deflection": "UP 15.0, DOWN 11.5 deg (FAA TCDS A00018CH)", "span": f"BL {G.Y_AIL[0]}-{G.Y_AIL[1]} [inf]"})
    add_split(ai, mir(body), wm, um)
    parts[ai.id] = ai
    ta, tb = m(ta), m(tb)
    tax = (tb - ta) / np.linalg.norm(tb - ta) * sgn
    if sgn < 0:
        tp = Part(f"ail_tab_{side}", "Left aileron roll trim tab", "controls_wing", parent=ai.id,
                  pivot=dict(origin=ta.tolist(), axis=tax.tolist(), kind="tab", gearing=0.0, range=[-10.0, 10.0]),
                  group="Flight controls", material_note="Electric roll trim, +-10 deg (TCDS)")
    else:
        tp = Part(f"ail_tab_{side}", "Right aileron roll servo tab", "controls_wing", parent=ai.id,
                  pivot=dict(origin=ta.tolist(), axis=tax.tolist(), kind="tab", gearing=-0.5, range=[-12.0, 12.0]),
                  group="Flight controls", material_note="Servo tab (AFM walk-around) [inf: gearing]")
    add_split(tp, mir(tabm), wm, um)
    parts[tp.id] = tp
    wicks = []
    for yy in (G.Y_AIL[0] + 0.85, G.Y_AIL[0] + 1.25, G.Y_AIL[1] - 0.10):     # static wicks (AFM 'Static Wicks')
        sec = section_at(yy)
        te = sec.point(np.array(0.985), np.array(float(sec.airfoil.camber(0.985))))
        wicks.append(wick(te, (1, 0, -0.03)))
    ai.add(mir(Mesh.merge(wicks)), "black")


def wick(p, d, L=0.125):
    """Static wick: a thin rod on a small base."""
    d = np.asarray(d, float) / np.linalg.norm(d)
    p = np.asarray(p, float)
    return Mesh.merge([cylinder(p, p + d * 0.030, 0.0042, n=8), cylinder(p + d * 0.028, p + d * L, 0.0017, n=6)])


def build_tip_lights(wing_part, TX, side, sgn, mir):
    """Lamps behind the clear leading-edge lens and the strobe lens. Anchors -> wing part info 'light_anchors' and light:<kind> nodes."""
    m = lambda v: np.asarray(v, float) * [1, sgn, 1]
    col = "light_red" if sgn < 0 else "light_green"
    wing_part.add(mir(TX["lens"]), "lens").add(mir(TX["house"]), "gloss_black").add(mir(TX["bezels"]), "metal")
    wing_part.add(mir(TX["lamp_white"]), "light_white").add(mir(TX["lamp_nav"]), col).add(mir(TX["strobe_lamp"]), "light_white")
    A = TX["anchors"]
    tag = "L" if sgn < 0 else "R"
    wing_part.info["light_anchors"] = {
        f"nav{tag}": {"p": m(A["nav"]).tolist(), "colour": "red" if sgn < 0 else "green",
                      "src": "AFM walk-around 'Wing Tip, Strobe/Nav Lights'; lens at the tip leading edge (Cirrus photos) [inf: position]"},
        f"strobe{tag}": {"p": m(A["strobe"]).tolist(), "colour": "white",
                         "src": "AFM Kinds of Operation: anti-collision lights 3 installed [inf: position on the tip]"},
        f"land{tag}": {"p": m(A["land"]).tolist(), "colour": "white",
                       "src": "AFM Kinds of Operation 'Landing Lights 4/0 ... at least one wingtip landing light is operative' "
                              "(wing-tip landing lights exist) [obs]; their number per tip and position [inf]"},
    }


def build_wing_details(p, fair, sgn, mir):
    wm, um = LV.LIVERY.wing_material(), LV.LIVERY.under_material()
    # heated pitot probe: a painted streamlined mast, a metal elbow and a forward tube (AFM 'Wing Tip ... Pitot Probe') [photos]
    y = 5.30
    sec = section_at(y)
    base = sec.point(np.array(0.16), np.array(float(sec.airfoil.lower(0.16))))
    loop = []
    for u in np.linspace(0, 2 * np.pi, 28, endpoint=False):
        loop.append([0.036 * np.cos(u) + 0.006 * np.cos(2 * u), 0.0105 * np.sin(u) * (1 - 0.35 * np.cos(u))])
    loop = np.array(loop)
    rows = [np.stack([base[0] + loop[:, 0] * k, base[1] + loop[:, 1] * k, np.full(28, base[2] + z)], 1)
            for z, k in ((0.015, 1.25), (-0.004, 1.12), (-0.030, 1.0), (-0.115, 0.95))]
    mast = grid_surface(np.array(rows), close_v=True)
    if np.mean(np.sum((mast.V - [base[0], base[1], 0]) * mast.N * [1, 1, 0], 1)) < 0:
        mast = mast.flipped()
    z1 = base[2] - 0.110
    path = np.array([[base[0] + 0.004, y, z1], [base[0] + 0.004, y, z1 - 0.030], [base[0] - 0.006, y, z1 - 0.050],
                     [base[0] - 0.030, y, z1 - 0.060], [base[0] - 0.110, y, z1 - 0.060]])
    tube = sweep_tube(path, 0.0165, n=16, scale=np.array([1.0, 1.0, 0.85, 0.58, 0.45]))
    p.add(mir(mast), um).add(mir(tube), "steel")
    p.add(mir(disk(path[-1] + [-0.0005, 0, 0], (-1, 0, 0), 0.0045, n=12)), "black")
    # wing-root vortex generator: a half-moon plate in the body colour on the lower fuselage ahead of the wing root (AFM 'Wing Root Vortex
    # Generator') [obs: photos; inf: station, size]
    t = np.linspace(0, np.pi, 22)
    x0, L, H = 3.955, 0.250, 0.062
    xx = x0 + L * 0.5 * (1 - np.cos(t))
    zz = 0.872 + 0.030 * (xx - x0) / L
    yb = G.side_y(xx, zz)
    inn = np.stack([xx, yb - 0.006, zz], 1)
    out = np.stack([xx, yb + H * np.sin(t) ** 0.8, zz - 0.010 * np.sin(t)], 1)
    top = grid_surface(np.array([inn + [0, 0, 0.004], out + [0, 0, 0.001]]))
    bot = grid_surface(np.array([inn - [0, 0, 0.004], out - [0, 0, 0.001]]))
    top = top if top.N[:, 2].mean() > 0 else top.flipped()
    bot = bot if bot.N[:, 2].mean() < 0 else bot.flipped()
    edge = grid_surface(np.array([out + [0, 0, 0.001], out - [0, 0, 0.001]]))
    p.add(mir(Mesh.merge([top, bot, edge])), um)
    # small vanes on the upper surface behind the boot at the root, aileron fence (AFM 'Aileron Fence (if installed)') [inf]
    vg = []
    for k, yy in enumerate((1.16, 1.22, 1.28, 1.34)):
        sec = section_at(yy)
        q = sec.point(np.array(0.115), np.array(float(sec.airfoil.upper(0.115))))
        vg.append(box(q + [0, 0, 0.008], (0.030, 0.0016, 0.017), R=rotation_matrix((0, 0, 1), np.radians(16 * (-1) ** k))))
    p.add(mir(Mesh.merge(vg)), wm)
    yf = 0.5 * (G.Y_FLAP[1] + G.Y_AIL[0])
    sec = section_at(yf)
    xs = np.linspace(0.60, 0.985, 22)
    up = sec.upper(xs)
    h = 0.030 * np.sin(np.pi * np.linspace(0.04, 0.93, 22)) ** 0.6
    a, b = up + [0, 0, -0.003], up + np.stack([0 * h, 0 * h, h], 1)
    f1 = grid_surface(np.array([a + [0, 0.0012, 0], b + [0, 0.0009, 0]]))
    f1 = f1 if f1.N[:, 1].mean() > 0 else f1.flipped()
    f2 = grid_surface(np.array([a - [0, 0.0012, 0], b - [0, 0.0009, 0]]))
    f2 = f2 if f2.N[:, 1].mean() < 0 else f2.flipped()
    fair.add(mir(Mesh.merge([f1, f2])), wm)
    # static wick at the aft tip corner; tie-down ring under the wing [inf]
    q = TIPS.P(np.array([[1.12, 0.995]]))[0]
    p.add(mir(wick(q - [0.012, 0, 0], (1, 0, 0), 0.11)), "black")
    sec = section_at(3.95)
    q = sec.point(np.array(0.42), np.array(float(sec.airfoil.lower(0.42))))
    a = np.linspace(0, np.pi, 11)
    p.add(mir(sweep_tube(np.stack([q[0] + 0.016 * np.cos(a), np.full(11, q[1]), q[2] - 0.022 * np.sin(a) + 0.002], 1), 0.003, n=8)), "steel")


