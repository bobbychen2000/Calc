"""
SF50 powerplant installation: Williams FJ33-5A in a dorsal nacelle "nestled in the V" (AOPA), bleed-air heated inlet
lip (AOPA: "Bleed air warms the engine inlet"), fan (spin pivot), round exhaust nozzle, inlet diverter, pylon NACA inlets and
louver (AFM walk-around 'Pylon NACA Inlet', 'Pylon Louver'), side strakes, stainless heat-shield tray on the tail cone.
Engine envelope: FAA TCDS E3GL (length 42.7 in, height 25.1 in, forward flange OD 18.4 in).
Cowl, lip and duct are analytic surfaces (sf50_surf): the livery is cut into them in parameter space.
"""
from __future__ import annotations
import numpy as np

from sf50_kernel import Mesh, grid_surface, trim, revolve, disk, superellipsoid, cylinder, planar_cap, sweep_tube, Part, sdf2d
import sf50_geom as G
import sf50_livery as LV
import sf50_fuselage as FU
from sf50_surf import Surf, refine, cut, imprint, regions, rim, unit, ribbon

FAN_X = 6.205
FAN_ZC = 2.362
FAN_R = 0.205          # [inf: inside the 18.4 in (0.467 m) fan-case flange of TCDS E3GL]
INNER_LIP = (0.272, 0.128)
ENG_AXIS = np.array([np.cos(np.radians(4.0)), 0.0, -np.sin(np.radians(4.0))])   # [inf: follows the nacelle centre line]

# Cowl cross-section.  Upper half: super-ellipse on the AFM Fig 1-1 side top line and plan width (G.nac_*).  Lower half: a flatter
# D at the inlet that turns into concave shoulders which leave the cowl side with a slight undercut and meet the fuselage crown
# tangentially FILLET_W outboard; aft of FS 7.55 the shoulders let go and the cowl closes into the round nozzle [inf: photos].
# A WAIST just behind the inlet highlight leaves the polished lip ring proud of the cowl.
NAC_N_BOT = 3.6
INNER_N_BOT = 5.0
FILLET = G.pchip([(5.98, 0.0), (6.08, 0.0), (6.22, 0.075), (6.42, 0.135), (7.00, 0.150), (7.40, 0.135), (7.62, 0.085), (7.80, 0.0), (8.01, 0.0)])
WAIST = dict(x=6.03, w=0.07, depth=0.085)    # relative dip of the outer contour behind the highlight [inf]
X_OUT = 5.905                                # outer / inner end of the lip roll


def waist(x):
    return 1.0 - WAIST["depth"] * np.exp(-((x - WAIST["x"]) / WAIST["w"]) ** 2) * np.clip((x - G.NAC_X0 - 0.03) / 0.03, 0, 1)


def _se(phi, n):
    """Unit super-ellipse point in the direction angle phi (polar parameter)."""
    c, s = np.cos(phi), np.sin(phi)
    r = (np.abs(c) ** n + np.abs(s) ** n) ** (-1.0 / n)
    return c * r, s * r


def _bez(p0, p1, p2, p3, u):
    w = 1 - u
    return w ** 3 * p0 + 3 * w * w * u * p1 + 3 * w * u * u * p2 + u ** 3 * p3


def crown_z(x, y):
    zm, hz, hw, n = G.z_mw(x), G.z_top(x) - G.z_mw(x), G.half_w(x), G.n_top(x)
    return zm + hz * np.maximum(1 - np.clip(np.abs(y) / hw, 0, 0.999) ** n, 1e-9) ** (1 / n)


def section_yz(x, zc, hw, hh, n_top, n_bot, fw, phi):
    """Cowl section points at the angles phi (0 = starboard side, pi/2 = top, -pi/2 = bottom), vectorised."""
    n = np.where(np.sin(phi) >= 0, n_top, n_bot)
    cy, cz = _se(phi, n)
    y, z = hw * cy, zc + hh * cz
    wgt = np.clip(fw / 0.075, 0, 1)
    wgt = wgt * wgt * (3 - 2 * wgt)
    yf = hw + np.maximum(fw, 1e-3)
    zf = crown_z(x, yf) - 0.006                               # lands just under the skin: a clean crossing line, no grazing contact
    e = 1e-3
    dzdy = (crown_z(x, yf + e) - crown_z(x, yf - e)) / (2 * e)
    L = np.sqrt(1 + dzdy ** 2)
    ty, tz = 1 / L, dzdy / L                                  # crown tangent, outward and down
    a = np.mod(phi, 2 * np.pi)
    a = np.where(a < 1e-6, 2 * np.pi, a)                      # phi = 0 and 2 pi are the same (side) point
    v = np.where(np.cos(phi) >= 0, (2 * np.pi - a) / (np.pi / 2), (a - np.pi) / (np.pi / 2))      # 0 side .. 1 bottom
    v = np.clip(v, 0, 1)
    u = np.clip(v / 0.8, 0, 1)
    drop = np.maximum(zc - zf, 0.05)
    k2 = 0.55 * fw + 0.22 * drop
    by = _bez(hw, hw - 0.030 * wgt, yf - ty * k2, yf, u)
    bz = _bez(zc, zc - 0.62 * drop, zf - tz * k2, zf, u)
    k = np.clip((v - 0.8) / 0.2, 0, 1)
    by = np.where(v > 0.8, yf * (1 - k), by)                  # back to the centre line under the skin (cut away later)
    bz = np.where(v > 0.8, zf - 0.08 * np.sin(np.pi / 2 * k), bz)
    lo = np.sin(phi) < 0
    sy = np.where(np.cos(phi) >= 0, 1.0, -1.0)
    y = np.where(lo, (1 - wgt) * y + wgt * sy * by, y)
    z = np.where(lo, (1 - wgt) * z + wgt * bz, z)
    return y, z


def _cowl(uv):
    x, phi = np.clip(uv[:, 0], X_OUT, G.NAC_X1), uv[:, 1]
    k = waist(x)
    y, z = section_yz(x, G.nac_zc(x), G.nac_hw(x) * k, G.nac_hh(x) * k, _ntop(x), _nbot(x), FILLET(x), phi)
    return np.stack([x, y, z], 1)


def _ntop(x):
    return np.interp(x, [7.4, 8.0], [G.NAC_N, 2.0])


def _nbot(x):
    return np.interp(x, [6.0, 7.5, 7.95], [NAC_N_BOT, 2.8, 2.0])


COWL = Surf(_cowl, sign=1.0, du=2e-4, dv=5e-4, ulim=(X_OUT, G.NAC_X1))
if COWL.N(np.array([[6.6, np.pi / 2]]))[0, 2] < 0:
    COWL.sign = -1.0
ZI = 2.442


def _lip(uv):
    a, phi = np.clip(uv[:, 0], 0, np.pi), uv[:, 1]               # 0 = outer cowl end, pi = duct
    f = 0.5 * (1 + np.cos(a))
    zo, wo, ho = float(G.nac_zc(X_OUT)), float(G.nac_hw(X_OUT)), float(G.nac_hh(X_OUT))
    n = np.where(np.sin(phi) >= 0, G.NAC_N * f + 2.2 * (1 - f), NAC_N_BOT * f + INNER_N_BOT * (1 - f))
    cy, cz = _se(phi, n)
    return np.stack([X_OUT - 0.040 * np.sin(a), (INNER_LIP[0] + (wo - INNER_LIP[0]) * f) * cy,
                     ZI + (zo - ZI) * f + (INNER_LIP[1] + (ho - INNER_LIP[1]) * f) * cz], 1)


def _duct(uv):
    q, phi = np.clip(uv[:, 0], 0, 1), uv[:, 1]
    s = 0.5 - 0.5 * np.cos(np.pi * q)
    n = np.where(np.sin(phi) >= 0, 2.2 - 0.2 * s, INNER_N_BOT + (2.0 - INNER_N_BOT) * s ** 0.6)
    cy, cz = _se(phi, n)
    return np.stack([X_OUT + (FAN_X - X_OUT) * q, (INNER_LIP[0] + (FAN_R - INNER_LIP[0]) * s) * cy,
                     ZI + (FAN_ZC - ZI) * s + (INNER_LIP[1] + (FAN_R - INNER_LIP[1]) * s) * cz], 1)


def _nozzle(uv):
    """Round nozzle lip and inner wall: q 0 (cowl end) -> 1 (inside)."""
    q, phi = np.clip(uv[:, 0], 0, 1), uv[:, 1]
    x = np.interp(q, [0, 0.10, 0.20, 1.0], [G.NAC_X1, G.NAC_X1 + 0.006, G.NAC_X1, G.NAC_X1 - 0.42])
    r = np.interp(q, [0, 0.10, 0.20, 1.0], [1.0, 0.972, 0.945, 0.86])
    zc = float(G.nac_zc(G.NAC_X1)) + (G.NAC_X1 - x) * 0.07
    return np.stack([x, float(G.nac_hw(G.NAC_X1)) * r * np.cos(phi), zc + float(G.nac_hh(G.NAC_X1)) * r * np.sin(phi)], 1)


def surf_grid(fn, us, nphi, outward, du=1e-3):
    s = Surf(fn, sign=1.0, du=du, dv=5e-4, ulim=(us[0], us[-1]))
    q = np.array([[us[len(us) // 2], np.pi / 2]])
    if np.dot(s.N(q)[0], outward) < 0:
        s.sign = -1.0
    return s.grid(us, np.linspace(0, 2 * np.pi, nphi + 1))


def decal(surf, uv0, sdf, flip=1.0):
    """Region of a surface given by a 2-D signed distance in the local frame at uv0: first axis along +x (aft)."""
    uv0 = np.asarray(uv0, float)[None]
    C, N = surf.P(uv0)[0], surf.N(uv0)[0]
    ex = np.array([1.0, 0, 0]) - N[0] * N
    ex /= np.linalg.norm(ex)
    ey = np.cross(N, ex) * flip

    def f(P, uv):
        d = P - C
        near = np.abs(d @ N) < 0.05
        return np.where(near & (np.linalg.norm(d, axis=1) < 0.4), sdf(d @ ex, d @ ey), 1.0)
    return f


def naca_sdf(a, b):
    """Flush NACA inlet outline: a narrow throat opening aft to a straight lip."""
    L = 0.135
    u = np.clip((a + L / 2) / L, 0, 1)
    half = 0.006 + 0.026 * (0.5 - 0.5 * np.cos(np.pi * u ** 0.85))
    return np.maximum(np.abs(b) - half, np.abs(a) - L / 2)


def build_cowl():
    xs = np.unique(np.r_[np.linspace(X_OUT, 6.12, 14), np.linspace(6.12, 7.60, 38), np.linspace(7.60, G.NAC_X1, 14)])
    m = COWL.grid(xs, np.linspace(0, 2 * np.pi, 121))
    met = COWL.metric
    g_in = lambda P, uv: G.fus_implicit(P) + 0.002
    ph = lambda deg: np.radians(deg)
    # panel lines: fan-cowl rings, top split, lower cowl edge along the shoulder [inf: photos]
    lines = [met(lambda P: P[:, 0] - 6.465), met(lambda P: P[:, 0] - 7.520)]
    wl = 0.0017
    span = lambda P: np.maximum(6.465 - P[:, 0], P[:, 0] - 7.520)
    edges = []
    for d in (322.0, 218.0):
        edges.append(lambda P, uv, d=d: (uv[:, 1] - ph(d)) * 0.33)
    seams = [lambda P, uv, g=lines[0]: np.abs(g(P, uv)) - wl, lambda P, uv, g=lines[1]: np.abs(g(P, uv)) - wl]
    seams += [lambda P, uv, g=e: np.maximum(np.abs(g(P, uv)) - wl, span(P)) for e in edges]
    vents = []
    for sg, flip in ((0.0, 1.0), (180.0, -1.0)):
        for x, deg in ((6.86, -52.0), (7.12, -44.0)):
            phi = ph(deg) if sg == 0 else ph(180.0 - deg)
            vents.append(decal(COWL, (x, np.mod(phi, 2 * np.pi)), naca_sdf, flip))
    slots = lambda a, b: np.min([sdf2d.rrect(a, b, -0.030 + 0.015 * k, 0.0, 0.0045, 0.030, 0.004) for k in range(5)], 0)
    vents.append(decal(COWL, (7.33, np.mod(ph(180.0 + 40.0), 2 * np.pi)), slots))
    F = [(g_in, 0.02)] + [(g, 0.024) for g in lines] + [(v, 0.010) for v in vents[:4]] + [(vents[4], 0.006)]
    F += [(lambda P, uv, g=e: g(P, uv) + 0 * P[:, 0], 0.03) for e in edges] + FU.paint_fields(COWL)
    m = refine(COWL, m, F, levels=4)
    for g in lines + edges:
        m = imprint(COWL, m, g)
    m = FU.imprint_paint(m, COWL)
    _, m = cut(COWL, m, g_in)
    # polished band: the first 40 mm of the cowl behind the lip
    lipband, m = cut(COWL, m, lambda P, uv: P[:, 0] - 5.948)
    reg = FU.paint(m, extra=[("vent_dark", v) for v in vents] + [("seam", s) for s in seams], surf=COWL)
    lip = surf_grid(_lip, np.linspace(0, np.pi, 25), 256, np.array([-1.0, 0, 0.2]))
    return reg, Mesh.merge([Mesh(lipband.V, lipband.F, lipband.N), Mesh(lip.V, lip.F, lip.N)])


def build_duct():
    q0 = 0.085                                                     # the polished lip runs this far into the duct
    out = np.array([0, 0, -1.0])
    a = surf_grid(_duct, np.linspace(0, q0, 5), 256, out)
    b = surf_grid(_duct, np.linspace(q0, 1, 16), 120, out)
    return Mesh(a.V, a.F, a.N), Mesh(b.V, b.F, b.N)


def build_nozzle():
    out = np.array([0.3, 0, -1.0])
    lip = surf_grid(_nozzle, np.linspace(0, 0.24, 8), 96, out)
    wall = surf_grid(_nozzle, np.linspace(0.24, 1, 8), 96, out)
    lip, wall = Mesh(lip.V, lip.F, lip.N), Mesh(wall.V, wall.F, wall.N)
    zc = float(G.nac_zc(G.NAC_X1)) + 0.028
    plug = revolve([(0.0, 0.0), (0.0, 0.080), (0.10, 0.074), (0.20, 0.050), (0.28, 0.018), (0.30, 0.0)], n=40,
                   axis_origin=(G.NAC_X1 - 0.41, 0, zc), axis_dir=(1, 0, 0))
    back = disk((G.NAC_X1 - 0.418, 0, zc), (1, 0, 0), 0.17, n=48)
    lobes = []
    for k in range(12):   # mixer lobes [inf: FJ33 'exhaust mixer' (TCDS E3GL)]
        a = 2 * np.pi * k / 12
        lobes.append(superellipsoid(np.array([G.NAC_X1 - 0.36, 0.115 * np.cos(a), zc + 0.115 * np.sin(a)]), (0.07, 0.020, 0.020),
                                    e=(0.7, 0.7), nu=8, nv=10))
    return lip, wall, Mesh.merge([plug] + lobes), back


def build_fan(nb=20):
    ax = (1, 0, 0)
    hub = revolve([(0.0, 0.0), (0.004, 0.012), (0.014, 0.024), (0.035, 0.040), (0.07, 0.057), (0.11, 0.069), (0.15, 0.074), (0.17, 0.074)],
                  n=48, axis_origin=(FAN_X - 0.135, 0, FAN_ZC), axis_dir=ax)
    blades = []
    rr = np.linspace(0.072, FAN_R - 0.003, 9)
    t = np.linspace(-0.5, 0.5, 7)
    for k in range(nb):
        a0 = 2 * np.pi * k / nb
        S1, S2 = [], []
        for r in rr:
            f = (r - rr[0]) / (rr[-1] - rr[0])
            pitch = np.radians(64 - 33 * f)                    # twist [inf]
            ch = 0.058 + 0.022 * f
            camber = 0.09 * ch * (1 - (2 * t) ** 2)
            along, across = t * ch, camber
            xs = FAN_X - 0.010 * f + along * np.sin(pitch) + across * np.cos(pitch)
            ang = a0 + (along * np.cos(pitch) - across * np.sin(pitch)) / r
            th = 0.0022 * (1 - 0.5 * f) * np.sqrt(np.maximum(1 - (2 * t) ** 2, 0)) + 0.0002
            S1.append(np.stack([xs - th, r * np.cos(ang), FAN_ZC + r * np.sin(ang)], 1))
            S2.append(np.stack([xs + th, r * np.cos(ang), FAN_ZC + r * np.sin(ang)], 1))
        a, b = grid_surface(np.array(S1)), grid_surface(np.array(S2))
        blades += [a if a.N[:, 0].mean() < 0 else a.flipped(), b if b.N[:, 0].mean() > 0 else b.flipped()]
    face = disk((FAN_X + 0.05, 0, FAN_ZC), (-1, 0, 0), FAN_R, n=48)
    return hub, Mesh.merge(blades), face


def build_pylon():
    """Pylon between the cowl underside and the spine: closes the gap ahead of and behind the shoulders."""
    k = 48
    phis = np.linspace(0, 2 * np.pi, k, endpoint=False)
    out = []
    for xs, hwf in ((np.linspace(5.975, 6.60, 22), lambda x: 0.19 * np.sqrt(np.clip((x - 5.975) / 0.22, 0, 1) * (2 - np.clip((x - 5.975) / 0.22, 0, 1)))),
                    (np.linspace(7.25, 7.960, 26), lambda x: np.interp(x, [7.25, 7.6, 7.9, 7.960], [0.17, 0.125, 0.060, 0.008]))):
        rows = []
        for x in xs:
            crown = float(G.z_top(x))
            top = float(G.nac_zc(x) - G.nac_hh(x) * waist(x)) + (0.02 if x < 7 else 0.004)
            bot = crown - 0.06
            cy, cz = _se(phis, 3.0)
            hw = max(float(hwf(x)), 0.003)
            rows.append(np.stack([np.full(k, x), hw * cy, 0.5 * (top + bot) + max(0.5 * (top - bot), 0.004) * cz], 1))
        m = grid_surface(np.array(rows), close_v=True)
        i = np.argmax(m.V[:, 1])
        if m.N[i, 1] < 0:
            m = m.flipped()
        out.append(trim(m, G.fus_implicit(m.V) + 0.001, "positive"))
    return Mesh.merge(out)


def strake(sgn):
    """Side strake (small horizontal fin) on the cowl shoulder [obs: photos, one per side, light; inf: station, size]."""
    x0, x1 = 6.130, 6.430
    phi = np.radians(24.0)
    r = lambda x: _cowl(np.array([[x, phi]]))[0]
    a, b = r(x0), r(x1)
    span = 0.112
    out = np.array([0.0, np.cos(np.radians(8.0)), np.sin(np.radians(8.0))])
    pts = np.array([a - [0, 0.012, 0], a + [0.115, 0, 0] + out * (span - 0.012), a + [0.130, 0, 0] + out * span,
                    b + [-0.060, 0, 0] + out * span, b + [-0.045, 0, 0] + out * (span - 0.012), b - [0, 0.012, 0]])
    base = np.interp(pts[:, 0], [a[0], b[0]], [a[2], b[2]])
    pts[:, 2] = base + (pts[:, 1] - a[1]) * np.tan(np.radians(8.0))
    top, bot = planar_cap(pts + [0, 0, 0.0035], (0, 0, 1)), planar_cap(pts - [0, 0, 0.0035], (0, 0, -1))
    n = len(pts)
    e = grid_surface(np.array([np.vstack([pts, pts[:1]]) + [0, 0, 0.0035], np.vstack([pts, pts[:1]]) - [0, 0, 0.0035]]))
    e = Mesh(e.V[e.F].reshape(-1, 3), np.arange(3 * e.nf).reshape(-1, 3))
    c = pts.mean(0)
    if np.mean(np.sum((e.V - c) * e.N * [1, 1, 0], 1)) < 0:
        e = e.flipped()
    del n
    m = Mesh.merge([Mesh(top.V, top.F, top.N), Mesh(bot.V, bot.F, bot.N), e])
    return m if sgn > 0 else m.mirrored_y()


def heat_shield():
    """Stainless tray on the tail-cone spine below and behind the nozzle: a V closing between the tail roots [photos; inf: size]."""
    x0, x1, h0 = 7.900, 8.560, 0.150
    f = lambda P: np.maximum(np.maximum(x0 - P[:, 0], P[:, 0] - x1), (np.abs(P[:, 1]) - h0 * np.clip((x1 - P[:, 0]) / (x1 - x0), 0, 1) ** 0.85 - 0.004))
    g = lambda P, uv: f(P)
    m = FU.skin_patch(x0 - 0.02, x1 + 0.03, -0.11, 0.11, 0.022)
    m = refine(FU.OML, m, [(g, 0.012)], levels=3)
    m, _ = cut(FU.OML, m, g)
    plate = FU.OML.finish(m, 0.0030)
    edge = rim(plate, 0.0035)
    riv = []
    for x in np.linspace(x0 + 0.05, x1 - 0.12, 8):
        for s in (-1, 1):
            y = s * (h0 * ((x1 - x) / (x1 - x0)) ** 0.85 - 0.014)
            c = np.array([x, y, float(crown_z(x, abs(y))) + 0.0032])
            riv.append(disk(c, (0, 0.1 * s, 1), 0.0035, n=8))
    pipes = [sweep_tube(np.array([[7.90, s * 0.158, float(crown_z(7.9, 0.158)) + 0.012], [7.985, s * 0.154, float(crown_z(7.98, 0.154)) + 0.016]]), 0.011, n=14)
             for s in (-1, 1)]
    return Mesh.merge([Mesh(plate.V, plate.F, plate.N), edge]), Mesh.merge(riv), Mesh.merge(pipes)


def build(parts):
    reg, lip = build_cowl()
    dlip, duct = build_duct()
    nlip, wall, plug, back = build_nozzle()
    tray, rivets, pipes = heat_shield()
    up = LV.SLOT_MATERIAL["upper"]
    p = Part("nacelle", "Engine nacelle, inlet & exhaust (FJ33-5A)", "powerplant", group="Powerplant",
             material_note="Composite cowls; bleed-air heated polished inlet lip; round nozzle over a stainless tray",
             info={"engine": "Williams International FJ33-5A, 1,846 lbf take-off (TCDS A00018CH / E3GL)",
                   "engine envelope": "42.7 x 25.1 in, fwd flange OD 18.4 in (TCDS E3GL)",
                   "inlet": f"FS {G.NAC_X0:.3f}, exit FS {G.NAC_X1:.3f} [inf: AFM Fig 1-1]"})
    FU.add_regions(p, reg)
    pyl = build_pylon()
    fore, aft = trim(pyl, 6.9 - pyl.V[:, 0], "positive"), trim(pyl, pyl.V[:, 0] - 6.9, "positive")
    p.add(Mesh.merge([lip, dlip]), "inlet_lip").add(duct, "inlet_dark").add(nlip, "exhaust").add(wall, "exhaust_soot")
    p.add(plug, "exhaust_soot").add(back, "inlet_dark").add(fore, up).add(aft, LV.SLOT_MATERIAL["lower"])
    p.add(Mesh.merge([strake(-1), strake(1)]), "antenna_white")
    p.add(tray, "exhaust_tray").add(rivets, "steel_dark").add(pipes, "exhaust_polished")
    parts[p.id] = p
    hub, blades, face = build_fan()
    f = Part("fan", "FJ33-5A fan & spinner", "powerplant",
             pivot=dict(origin=[FAN_X, 0.0, FAN_ZC], axis=ENG_AXIS.tolist(), kind="spin", rpm=None),
             group="Powerplant", material_note="Fan: 20 blades [inf: count], spins with state.rotorAng",
             info={"fan diameter": f"{2 * FAN_R:.2f} m [inf]"})
    f.add(hub, "metal_dark").add(blades, "fan")
    parts[f.id] = f
    fb = Part("fan_face", "Fan case / engine face (dark)", "powerplant", group="Powerplant")
    fb.add(face, "inlet_dark")
    parts[fb.id] = fb


del cylinder, regions, unit, ribbon
