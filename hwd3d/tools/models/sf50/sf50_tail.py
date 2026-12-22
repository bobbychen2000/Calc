"""
SF50 empennage: V-tail (38 deg dihedral, 4.48 m tip to tip) with ruddervators, their balance horns and pitch servo / trim
tabs, glossy boots, root fairings into the tail cone, static wicks; two ventral fins (strakes) with the yaw-SAS surfaces at
their aft end (AOPA: "Two small surfaces located on the aft end of the strakes below the ruddervators are moved
automatically").  The right side is built and mirrored; fixed and moving skins are cut out of ONE analytic surface, so the paint
runs across the gaps.
"""
from __future__ import annotations
import numpy as np

from sf50_kernel import Mesh, planar_cap, grid_surface, Section, curve_patch, naca00, Part, box, sdf2d
import sf50_geom as G
import sf50_livery as LV
from sf50_surf import Surf, Fillet, refine, cut, imprint, regions, rounded_and, rim, march_to, unit
from sf50_fuselage import seal
from sf50_wing import plain_cove, x_end_of_plain, cut_rib, span_stations, wick

VT_AF = naca00(0.10, closed_te=True)
GAP = 0.0055
S_END = (G.VTAIL_SPAN / 2 - G.VT_ROOT_Y) / np.cos(G.VT_DIHEDRAL)     # outermost point at half the 14.7 ft tail span [obs]
TIP_CAP = 0.034           # rounded tip edge, m [inf]
TIP_R_LE = 0.150          # leading-edge corner radius of the tip, m [inf: photos: a nearly square tip]


def vt_frame(sgn=1):
    d = G.VT_DIHEDRAL
    e_s = np.array([0.0, sgn * np.cos(d), np.sin(d)])
    e_t = np.array([0.0, -sgn * np.sin(d), np.cos(d)])     # "upper" side = up / inboard
    return e_s, e_t


E_S, E_T = vt_frame(1)
ROOT = np.array([0.0, G.VT_ROOT_Y, G.VT_ROOT_Z])


def vt_x(s):
    f = np.asarray(s, float) / G.VT_S_TIP
    a = np.clip((s - (S_END - TIP_R_LE)) / TIP_R_LE, 0, 1)
    b = np.clip((s - (S_END - 0.05)) / 0.05, 0, 1)
    le = G.VT_LE_ROOT + (G.VT_LE_TIP - G.VT_LE_ROOT) * f + TIP_R_LE * (1 - np.sqrt(np.maximum(1 - a ** 2, 0.0)))
    te = G.VT_TE_ROOT + (G.VT_TE_TIP - G.VT_TE_ROOT) * f - 0.030 * (1 - np.sqrt(np.maximum(1 - b ** 2, 0.0)))
    return le, te


def _tail(uv):
    s, w = np.clip(uv[:, 0], -0.4, S_END), np.clip(uv[:, 1], -1, 1)
    le, te = vt_x(s)
    c = te - le
    x = w * w
    cap = np.clip((s - (S_END - TIP_CAP)) / TIP_CAP, 0, 1)
    k = np.sqrt(np.maximum(1 - cap ** 2, 0.0))
    t = VT_AF._t(x) * np.where(w >= 0, 1.0, -1.0) * c * k
    return ROOT + np.stack([le + x * c, 0 * s, 0 * s], 1) + s[:, None] * E_S + t[:, None] * E_T


TAIL = Surf(_tail, sign=1.0, du=2e-4, dv=2e-4, ulim=(-0.4, S_END), vlim=(-1, 1))
if np.dot(TAIL.N(np.array([[1.2, 0.6]]))[0], E_T) < 0:
    TAIL.sign = -1.0


def vt_section(s, sgn=1):
    """V-tail section at span s (m along the surface from the root reference point)."""
    e_s, e_t = vt_frame(sgn)
    le, te = vt_x(s)
    p = np.array([float(le), sgn * G.VT_ROOT_Y, G.VT_ROOT_Z]) + s * e_s
    return Section(le=p, chord=float(te - le), e_c=np.array([1.0, 0, 0]), e_t=e_t, twist=0.0, airfoil=VT_AF, pivot_frac=0.0)


def chord(uv):
    le, te = vt_x(uv[:, 0])
    return te - le


def side_station(surf_fn, w, s0=0.9, s1=-0.35, n=90):
    """Span station where the lifting surface at parameter w pierces the fuselage skin."""
    s = np.linspace(s0, s1, n)
    F = np.array([G.fus_implicit(surf_fn(np.stack([np.full_like(w, q), w], 1))) for q in s])
    k = np.argmax(F < 0, 0)
    hit = (F < 0).any(0)
    k = np.where(hit, np.maximum(k, 1), n - 1)
    a, b = s[k - 1].copy(), s[k].copy()
    for _ in range(40):
        mid = 0.5 * (a + b)
        ins = G.fus_implicit(surf_fn(np.stack([mid, w], 1))) < 0
        a, b = np.where(ins, a, mid), np.where(ins, mid, b)
    return 0.5 * (a + b)


def fairing(surf_fn, e_s, e_t, w, ss, foot_w, dist, tail_fan=24, fan=0.02, xmax=10.235):
    """Fillet round a tail surface's root.  w: contour parameter lower TE -> LE -> upper TE; ss: skin intersection; foot_w: foot
    width along the span; dist: distance of the top line from the contour."""
    S = surf_fn(np.stack([ss, w], 1))
    sf = ss + foot_w
    foot = surf_fn(np.stack([sf, w], 1))
    tf = -unit(surf_fn(np.stack([sf + 1e-3, w], 1)) - surf_fn(np.stack([sf - 1e-3, w], 1)))
    a, b = S[:, 0], S @ e_t
    T2 = np.gradient(np.stack([a, b], 1), axis=0)
    N2 = unit(np.stack([-T2[:, 1], T2[:, 0]], 1))
    if N2[int(0.8 * len(w)), 1] < 0:
        N2 = -N2
    m = tail_fan
    au, al = np.arctan2(N2[-1, 1], N2[-1, 0]), np.arctan2(N2[0, 1], N2[0, 0])
    q = np.linspace(0, 1, m + 2)[1:-1]
    ang = au + (al - au) * q
    dd = (1 - q) * dist[-1] + q * dist[0] + fan * np.sin(np.pi * q)
    st = (1 - q) * sf[-1] + q * sf[0]
    one = np.ones(m)
    fe = surf_fn(np.stack([st, one], 1))
    te = -unit(surf_fn(np.stack([st + 1e-3, one], 1)) - surf_fn(np.stack([st - 1e-3, one], 1)))
    Se = (1 - q)[:, None] * S[-1] + q[:, None] * S[0]
    S = np.vstack([S, Se, S[:1]])
    foot, tf = np.vstack([foot, fe, foot[:1]]), np.vstack([tf, te, tf[:1]])
    N2 = np.vstack([N2, np.stack([np.cos(ang), np.sin(ang)], 1), N2[:1]])
    d = np.r_[dist, dd, dist[:1]]
    for _ in range(3):
        d[1:-1] = (d[:-2] + 2 * d[1:-1] + d[2:]) / 4
    e_x = np.array([1.0, 0, 0])
    Q = S + d[:, None] * (N2[:, :1] * e_x + N2[:, 1:] * e_t)
    Q[:, 0] = np.minimum(Q[:, 0], xmax)
    top, hit = march_to(G.fus_implicit, Q, np.broadcast_to(-e_s, Q.shape), -0.30, 0.45, n=160)
    if not hit.all():
        bad = np.nonzero(~hit)[0]
        good = np.nonzero(hit)[0]
        for k in range(3):
            top[bad, k] = np.interp(bad, good, top[good, k])
    e = 1e-3
    g = np.stack([(G.fus_implicit(top + e * v) - G.fus_implicit(top - e * v)) / (2 * e) for v in np.eye(3)], 1)
    nf = unit(g)
    v = S - top
    tt = unit(v - np.sum(v * nf, 1)[:, None] * nf)
    fl = Fillet(foot, tf, top, tt, 0.55, 0.50)
    n = len(w)
    return fl.orient((0.75 * n / (n + m), 0.5), e_t + 0.5 * e_s), sf


def root_fairing():
    w = np.linspace(-1, 1, 161)
    x = w * w
    ss = side_station(_tail, w)
    foot = np.where(w >= 0, np.interp(x, [0, 0.1, 0.5, 1], [0.070, 0.080, 0.075, 0.055]), np.interp(x, [0, 0.1, 0.5, 1], [0.070, 0.080, 0.085, 0.055]))
    d = np.where(w >= 0, np.interp(x, [0, 0.05, 0.4, 1], [0.130, 0.095, 0.050, 0.040]), np.interp(x, [0, 0.05, 0.4, 1], [0.130, 0.100, 0.075, 0.045]))
    fl, sf = fairing(_tail, E_S, E_T, w, ss, foot, d)
    return fl, w, sf


def with_seam(fl, me, v=0.97, half=0.011):
    """Panel line along the outer edge of a fairing."""
    line = lambda P, uv: uv[:, 1] - v
    me = imprint(fl.surf, me, line)
    a, b = cut(fl.surf, me, lambda P, uv: np.abs(line(P, uv)) - half)
    return a, b


def build(parts):
    fl, W0, SF = root_fairing()
    foot_s = lambda w: np.interp(w, W0, SF)
    s0 = max(G.RV_S[0], float(foot_s(np.linspace(-1, 1, 81))[np.linspace(-1, 1, 81) ** 2 > 0.6].max()) + 0.012)
    sh, xh, xn = G.RV_HORN_S, G.RV_XH, G.RV_HORN_X
    xl, xu = x_end_of_plain(vt_section(1.0), xh)
    ts = np.unique(np.r_[np.linspace(-0.02, 0.30, 9), span_stations(0.30, S_END - 0.16, 0.13),
                         S_END - 0.16 * (1 - np.sin(np.linspace(0, np.pi / 2, 16)))])
    m = TAIL.grid(ts, np.linspace(-1, 1, 81))
    xf = lambda uv: uv[:, 1] ** 2

    def aft(x_lo, x_up):
        return lambda P, uv: (np.where(uv[:, 1] >= 0, x_up, x_lo) - xf(uv)) * chord(uv)
    # moving surface: aft of the hinge between s0 and the horn line, aft of the horn front outboard of it
    def g_mv(g):
        lip = aft(xh, xh) if g > 0 else aft(xl, xu)
        front = aft(xn, xn)

        def f(P, uv):
            s = uv[:, 0]
            inner = np.maximum(np.maximum(lip(P, uv), (s0 + g) - s), s - (sh + g))
            horn = np.maximum(front(P, uv) + g, (sh + g) - s)
            return np.minimum(inner, horn)
        return f
    g_fix, g_rv = g_mv(0.0), g_mv(GAP)
    t0, t1, xt = s0 + 0.10, s0 + 0.85, 0.90
    g_tab = lambda P, uv: np.maximum(np.maximum(t0 - uv[:, 0], uv[:, 0] - t1), aft(xt, xt)(P, uv))
    g_foot = lambda P, uv: uv[:, 0] - (foot_s(uv[:, 1]) - 0.012)

    def g_boot(P, uv):
        d = xf(uv) * chord(uv)
        return rounded_and(d - 0.078, np.maximum(foot_s(uv[:, 1]) + 0.024 - uv[:, 0], uv[:, 0] - (S_END - 0.095)), 0.016)
    rules, base, lines, pf = LV.LIVERY.tail_rules(lambda P, uv: (uv[:, 0], xf(uv)))
    m = refine(TAIL, m, [(g_fix, 0.022), (g_rv, 0.022), (g_tab, 0.022), (g_foot, 0.022), (g_boot, 0.025)] + pf, levels=4,
               sag=0.0005, sag_levels=1)
    for ln in lines:
        m = imprint(TAIL, m, ln)
    _, fixed = cut(TAIL, m, g_fix)
    _, fixed = cut(TAIL, fixed, g_foot)
    mov, _ = cut(TAIL, m, g_rv)
    tab, rv = cut(TAIL, mov, g_tab)
    paint_t = lambda q: regions(TAIL, q, rules, base)
    # seals in the narrow gaps: round the tab, and round the balance horn (sf50_fuselage.seal)
    tab_seal = seal(TAIL, cut(TAIL, tab, lambda P, uv: g_tab(P, uv) + 0.0035)[1], paint_t, -0.0012)
    horn = lambda g: (lambda P, uv: np.maximum(aft(xn, xn)(P, uv) + g, (sh + g) - uv[:, 0]))
    hs = cut(TAIL, cut(TAIL, cut(TAIL, m, horn(0.0))[0], horn(GAP))[1], lambda P, uv: (xf(uv) - xh) * chord(uv) + 0.004)[0]
    horn_seal = seal(TAIL, hs, paint_t, -0.0012)
    tab, _ = cut(TAIL, tab, lambda P, uv: g_tab(P, uv) + 0.0035)
    fr = regions(TAIL, fixed, [("deice_boot", g_boot)] + rules, base)
    rr, tr = regions(TAIL, rv, rules, base), regions(TAIL, tab, rules, base)
    # edges of the moving skins, rolled; cove, nose, ribs and horn faces
    ss = span_stations(s0, sh, 0.12)
    cove = curve_patch(vt_section, ss, lambda sec: plain_cove(sec, xh)[0], outward_hint=lambda sec: sec.e_c)

    def nose(sec, n=17):
        r = 0.5 * float(sec.airfoil.upper(xh) - sec.airfoil.lower(xh))
        th = np.linspace(1.5 * np.pi, 0.5 * np.pi, n)
        return np.stack([xh + r * np.cos(th), r * np.sin(th)], 1)
    nz = curve_patch(vt_section, span_stations(s0 + GAP, sh + GAP, 0.12), nose, outward_hint=lambda sec: -sec.e_c)
    ribs = []
    for s, sg in ((s0, 1), (sh, -1)):
        sec = vt_section(s)
        cv, _ = plain_cove(sec, xh)
        a, b = x_end_of_plain(sec, xh)
        ribs.append(planar_cap(cut_rib(sec, cv[::-1], a, b), sg * E_S))

    def region_cap(s, xa, xb, sg):
        """Flat rib between chord shares xa and xb at span s."""
        sec = vt_section(s)
        xs = np.linspace(xa, xb, 18)
        lo, up = sec.lower(xs), sec.upper(xs)
        return planar_cap(np.vstack([lo, up[::-1]]), sg * E_S)
    st = np.r_[np.linspace(0, 1, 9)]
    s_h = sh + (S_END - 0.004 - sh) * st

    def face(x, sg):
        rows = []
        for s in s_h:
            P = _tail(np.array([[s, -np.sqrt(x)], [s, np.sqrt(x)]]))
            rows.append(np.linspace(P[0], P[1], 3))
        f = grid_surface(np.array(rows))
        return f if f.N[:, 0].mean() * sg > 0 else f.flipped()
    dx = GAP / float(chord(np.array([[sh, 0.0]]))[0])
    fixed_faces = Mesh.merge([cove] + ribs[:1] + [region_cap(sh, xn, xh, 1), face(xn, 1)])
    mov_faces = Mesh.merge([region_cap(s0 + GAP, xh, 0.995, -1), region_cap(sh + GAP, xn + dx, xh, -1), face(xn + dx, -1)])
    rv_edge, tab_edge = rim(rv, 0.006), rim(tab, 0.006)
    # the wall round the ruddervator's edges: dark in the gaps, in the colours of the scheme along the trailing edge (all dark, it drew the tail's rear outline in black)
    c_ = rv_edge.V[rv_edge.F].mean(1)
    s_ = (c_ - np.array([0.0, G.VT_ROOT_Y, G.VT_ROOT_Z])) @ E_S
    le_, te_ = vt_x(s_)
    at_te = (c_[:, 0] - le_) / (te_ - le_) > 0.985
    te_edge = {}
    q_ = np.stack([np.repeat(s_[at_te], 1), np.ones(at_te.sum())], 1)
    left = np.ones(len(q_), bool)
    F_ = rv_edge.F[at_te]
    for nm, g in rules + [(base, lambda P, uv: np.full(len(uv), -1.0))]:
        hit = left & (g(None, q_) < 0)
        if hit.any():
            te_edge[nm] = Mesh(rv_edge.V, F_[hit], rv_edge.N)
        left &= ~hit
    rv_edge = Mesh(rv_edge.V, rv_edge.F[~at_te], rv_edge.N)
    a = vt_section(t0)
    b = vt_section(t1)
    ha = a.point(np.array(xt + 0.004), np.array(0.0))
    hb = b.point(np.array(xt + 0.004), np.array(0.0))
    # root fairing with its panel line
    fm = fl.surf.grid(np.linspace(0, 1, 121), np.linspace(0, 1, 13))
    seam, fm = with_seam(fl, fm)
    wicks = [wick(_tail(np.array([[s, 0.995]]))[0] - [0.012, 0, 0], (1, 0, 0), L) for s, L in ((1.45, 0.115), (1.75, 0.095), (2.05, 0.070))]
    vgs = []                      # small vanes near the tip, outboard face ahead of the ruddervator [obs: photos; inf: count]
    for k, s in enumerate(np.linspace(1.95, 2.32, 6)):
        sec = vt_section(s)
        q = sec.point(np.array(0.52), np.array(float(sec.airfoil.lower(0.52))))
        ang = np.radians(17 * (-1) ** k)
        ex = np.cos(ang) * np.array([1.0, 0, 0]) + np.sin(ang) * E_S
        ez = -E_T
        vgs.append(box(q + ez * 0.005, (0.022, 0.0014, 0.012), R=np.stack([ex, np.cross(ez, ex), ez], 1)))
    act = []                      # tab actuator fairing on the lower face [obs: photos; inf: size]
    sec = vt_section(0.5 * (t0 + t1))
    q = sec.point(np.array(0.80), np.array(float(sec.airfoil.lower(0.80))))
    act.append(box(q - E_T * 0.007, (0.105, 0.012, 0.020), R=np.stack([[1.0, 0, 0], E_S, E_T], 1)))

    for side, sgn in (("L", -1), ("R", 1)):
        mir = (lambda q: q) if sgn > 0 else (lambda q: q.mirrored_y())
        p = Part(f"vtail_{side}", f"V-tail surface, {'left' if sgn < 0 else 'right'}", "empennage", group="Empennage",
                 material_note="Carbon composite stabiliser",
                 info={"dihedral": f"{np.degrees(G.VT_DIHEDRAL):.0f} deg [inf: AFM Fig 1-1 front view]",
                       "span (tip to tip)": f"{G.VTAIL_SPAN:.3f} m (AFM Fig 1-1, 14.7 ft)", "section": "NACA 0010 [inf]"})
        for mat, me in fr.items():
            p.add(mir(me), mat)
        p.add(mir(fm), base).add(mir(seam), "seam").add(mir(fixed_faces), "seal").add(mir(Mesh.merge(vgs)), "strip_grey")
        for me, mat in horn_seal:
            p.add(mir(me), mat)
        parts[p.id] = p
        # ruddervator with pitch servo / trim tab (AFM 'Ruddervators, Pitch Servo Tabs'; TCDS trim UP 7 / DOWN 18)
        a, b = vt_section(G.RV_S[0], sgn), vt_section(G.RV_S[1], sgn)
        pa = a.point(np.array(xh), np.array(0.0))
        pb = b.point(np.array(xh), np.array(0.0))
        axis = (pb - pa) / np.linalg.norm(pb - pa)
        # positive rotation = trailing edge toward the lower (outboard-down) side: about e_s on the right, -e_s on the left
        axis = axis * (1 if sgn > 0 else -1)
        r = Part(f"ruddervator_{side}", f"Ruddervator, {'left' if sgn < 0 else 'right'}", "empennage",
                 pivot=dict(origin=pa.tolist(), axis=axis.tolist(), kind="ruddervator", range=[-20.0, 15.0],
                            pitchRange=[-20.0, 15.0], side=sgn, yawGain=9.0),
                 group="Flight controls", material_note="Aluminium, balance horn at the tip",
                 info={"travel": "pitch UP 20 / DOWN 15 deg, yaw +-9 deg (FAA TCDS A00018CH)",
                       "mixing": "deflection = pitch term + side x yaw term (TE down positive) [inf: mixing law]"})
        for mat, me in rr.items():
            r.add(mir(me), mat)
        r.add(mir(mov_faces), base).add(mir(Mesh.merge([nz, rv_edge])), "seal").add(mir(Mesh.merge(wicks)), "black").add(mir(Mesh.merge(act)), base)
        for mat, me in te_edge.items():
            r.add(mir(me), mat)
        for me, mat in tab_seal:
            r.add(mir(me), mat)
        parts[r.id] = r
        ma, mb = (np.asarray(v) * [1, sgn, 1] for v in (ha, hb))
        tax = (mb - ma) / np.linalg.norm(mb - ma) * (1 if sgn > 0 else -1)
        tp = Part(f"rv_tab_{side}", f"Ruddervator pitch servo / trim tab, {'left' if sgn < 0 else 'right'}", "empennage",
                  parent=r.id, pivot=dict(origin=ma.tolist(), axis=tax.tolist(), kind="tab", gearing=-0.4,
                                          range=[-7.0, 18.0]),
                  group="Flight controls",
                  material_note="Pitch servo tab with trim (TCDS ruddervator trim UP 7 / DOWN 18 deg; + = trailing edge down, "
                                "the convention of every surface here, so range [-7, +18]) [inf: gearing -0.4, opposite to the "
                                "ruddervator as a servo tab moves]")
        for mat, me in tr.items():
            tp.add(mir(me), mat)
        tp.add(mir(tab_edge), base)
        parts[tp.id] = tp
    build_ventral(parts)


# ------------------------------------------------------------------------------------------------ ventral fins
VF_CANT = np.radians(40.0)          # from vertical, outward [inf: AFM Fig 1-1 side view projection]
VF_ROOT = np.array([0.0, 0.0, 1.615])  # span origin, inside the tail cone
VF_END = 0.62
VF_LE = G.pchip([(0.0, 7.90), (0.20, 8.22), (0.32, 8.50), (0.44, 8.86), (0.54, 9.20), (0.60, 9.42), (0.62, 9.52)])
VF_TE = 9.935
SAS_X = 9.66                        # yaw-SAS hinge station [inf]
SAS_S = (0.435, 0.602)              # its inboard end, and the outer point of its hinge; the surface runs out to the tip of the fin
VF_ES = np.array([0.0, np.sin(VF_CANT), -np.cos(VF_CANT)])
VF_ET = np.array([0.0, np.cos(VF_CANT), np.sin(VF_CANT)])
VF_T = 0.024                        # half thickness, m [inf]


def _vfin(uv):
    s, w = np.clip(uv[:, 0], -0.1, VF_END), np.clip(uv[:, 1], -1, 1)
    le = VF_LE(s)
    x = w * w
    c = VF_TE - le
    k = np.sqrt(np.maximum(1 - np.clip((s - (VF_END - 0.020)) / 0.020, 0, 1) ** 2, 0.0))
    shape = VT_AF._t(x) / 0.05                              # unit half thickness
    t = shape * VF_T * (0.75 + 0.25 * (VF_END - s) / VF_END) * k * np.where(w >= 0, 1.0, -1.0)
    return VF_ROOT + np.stack([le + x * c, 0 * s, 0 * s], 1) + s[:, None] * VF_ES + t[:, None] * VF_ET


VFIN = Surf(_vfin, sign=1.0, du=2e-4, dv=2e-4, ulim=(-0.1, VF_END), vlim=(-1, 1))
if np.dot(VFIN.N(np.array([[0.45, 0.6]]))[0], VF_ET) < 0:
    VFIN.sign = -1.0


def build_ventral(parts):
    mat = LV.LIVERY.tail_material()
    w = np.linspace(-1, 1, 121)
    ss = side_station(_vfin, w, 0.58, 0.02)
    fl, sf = fairing(_vfin, VF_ES, VF_ET, w, ss, np.full_like(w, 0.030), np.full_like(w, 0.034), fan=0.01)
    foot_s = lambda q: np.interp(q, w, sf)
    ts = np.unique(np.r_[np.linspace(0.14, VF_END - 0.03, 16), VF_END - 0.03 * (1 - np.sin(np.linspace(0, np.pi / 2, 10)))])
    m = VFIN.grid(ts, np.linspace(-1, 1, 57))
    g_foot = lambda P, uv: uv[:, 0] - (foot_s(uv[:, 1]) - 0.008)
    g_sas = lambda P, uv: np.maximum(SAS_X - P[:, 0], SAS_S[0] - uv[:, 0])
    m = refine(VFIN, m, [(g_sas, 0.02), (g_foot, 0.02)], levels=4, sag=0.0006, sag_levels=1)
    sas, fixed = cut(VFIN, m, g_sas)
    _, fixed = cut(VFIN, fixed, g_foot)
    sas, _ = cut(VFIN, sas, lambda P, uv: g_sas(P, uv) + 0.005)
    # walls in the slot: along the hinge line and the inboard end only. A wall round the whole cut-out also followed the trailing edge and the tip, and stayed behind in
    # the air as a black wire frame when the surface moved
    inner = lambda gap: (lambda V: (V[:, 0] < SAS_X + gap + 5e-4) | ((V - VF_ROOT) @ VF_ES < SAS_S[0] + gap + 5e-4))
    sas_edge, fix_edge = rim(sas, 0.008, along=inner(0.005)), rim(cut(VFIN, m, g_sas)[0], 0.012, along=inner(0.0))
    fm = fl.surf.grid(np.linspace(0, 1, 100), np.linspace(0, 1, 9))
    # spar web behind the gap
    q = _vfin(np.stack([np.linspace(*SAS_S, 5), np.zeros(5)], 1))
    q[:, 0] = SAS_X - 0.004
    web = grid_surface(np.array([q - VF_ET * 0.017, q + VF_ET * 0.017]))
    for side, sgn in (("L", -1), ("R", 1)):
        mir = (lambda q: q) if sgn > 0 else (lambda q: q.mirrored_y())
        p = Part(f"ventral_fin_{side}", f"Ventral fin (strake), {'left' if sgn < 0 else 'right'}", "empennage",
                 group="Empennage", material_note="AFM walk-around 'Ventral Fins' [inf: shape, cant]")
        p.add(mir(fixed), mat).add(mir(fm), mat).add(mir(Mesh.merge([fix_edge, web])), "seal")
        parts[p.id] = p
        # yaw-SAS surface (TCDS 'Yaw SAS UP 15 / DOWN 15 deg')
        c1 = VF_ROOT + SAS_S[0] * VF_ES
        c2 = VF_ROOT + SAS_S[1] * VF_ES
        ha, hb = (np.array([SAS_X + 0.006, c[1] * sgn, c[2]]) for c in (c1, c2))
        # TE to starboard for yaw right on both fins: axis points from the tip toward the root
        axis = (ha - hb) / np.linalg.norm(ha - hb)
        sp = Part(f"yaw_sas_{side}", f"Yaw-SAS surface, {'left' if sgn < 0 else 'right'} ventral fin", "empennage",
                  pivot=dict(origin=ha.tolist(), axis=axis.tolist(), kind="rudder", range=[-15.0, 15.0], role="yaw_sas"),
                  group="Flight controls", material_note="Servo-driven yaw stability augmentation surface (AOPA, TCDS)")
        sp.add(mir(sas), mat).add(mir(sas_edge), mat)
        parts[sp.id] = sp


del sdf2d
