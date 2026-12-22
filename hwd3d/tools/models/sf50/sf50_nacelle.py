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
from sf50_surf import Surf, refine, cut, imprint, regions, rim, unit, ribbon, boundary_loops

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


# ------------------------------------------------------------------------------------------------ recesses in the pylon shoulders
# AFM walk-around 'Pylon NACA Inlet' and 'Pylon Louver'; the photographs (SF50_FACTS S14, lifestyle-20) show two flush inlets on the starboard shoulder,
# one inlet and a framed louver on the port one, and a small three-slot louver on each side ahead of the aft pylon joint [obs: which; inf: stations, sizes].
# Every one is a real recess: the outline is cut out of the cowl, a floor hangs below it at depth(a, b), rolled edges and walls join the two.
class Recess:
    """An opening in the cowl.  (x, deg): centre, deg = angle below the side point; side: +1 starboard, -1 port.
    a = metres aft along the skin, b = metres outboard-down along the skin (both sides alike)."""
    EDGE = 0.0028                     # radius of the rolled edge [inf]

    def __init__(self, x, deg, side, sdf, depth, reach):
        phi = np.radians(deg) if side > 0 else np.radians(180.0 - deg)
        uv0 = np.array([[x, np.mod(phi, 2 * np.pi)]])
        self.C, self.N = COWL.P(uv0)[0], COWL.N(uv0)[0]
        ex = np.array([1.0, 0, 0]) - self.N[0] * self.N
        self.ex = ex / np.linalg.norm(ex)
        self.ey = np.cross(self.N, self.ex) * (-1.0 if side > 0 else 1.0)
        if self.ey[2] > 0:
            self.ey = -self.ey
        self.sdf, self.dep, self.reach, self.side = sdf, depth, reach, side
        self.surf = Surf(lambda uv: COWL.P(uv) - self.depth(COWL.P(uv))[:, None] * COWL.N(uv), sign=COWL.sign, du=5e-4, dv=1.5e-3, ulim=(X_OUT, G.NAC_X1))

    def ab(self, P):
        d = P - self.C
        return d @ self.ex, d @ self.ey, d @ self.N

    def depth(self, P):
        a, b, _ = self.ab(P)
        return self.dep(a, b)

    def g(self, P, uv=None):
        a, b, h = self.ab(P)
        r = np.hypot(a, b)
        return np.where((np.abs(h) < 0.07) & (r < self.reach), self.sdf(a, b), np.maximum(r - self.reach, 0) + 0.05)


NACA_L, NACA_W, NACA_D = 0.160, 0.034, 0.036      # length, half width at the lip, depth at the throat [inf]


def naca_sdf(a, b, L=NACA_L, W=NACA_W):
    """Flush NACA inlet outline: a narrow start opening aft to a straight lip."""
    u = np.clip((a + L / 2) / L, 0, 1)
    half = 0.005 + (W - 0.005) * (0.5 - 0.5 * np.cos(np.pi * u ** 0.85))
    return np.maximum(np.abs(b) - half, np.abs(a) - L / 2)


def naca_depth(a, b, L=NACA_L):
    t = np.clip((a + L / 2) / L, 0, 1)
    return 0.0006 + NACA_D * (0.72 * t + 0.28 * t * t * (3 - 2 * t))


def louver(n, pitch, hb, d=0.017, r=0.007):
    """-> (outline sdf, depth, half length along the flow): a framed panel of n slots across the flow."""
    ha = 0.5 * n * pitch + 0.003
    return (lambda a, b: sdf2d.rrect(a, b, 0.0, 0.0, ha, hb, r)), (lambda a, b: np.full_like(a, d)), ha


LV_BIG, LV_SMALL = dict(n=6, pitch=0.0165, hb=0.046), dict(n=3, pitch=0.0140, hb=0.021)
RECESSES = [("naca", Recess(6.835, -49.0, 1, naca_sdf, naca_depth, 0.13)), ("naca", Recess(7.095, -51.5, 1, naca_sdf, naca_depth, 0.13)),
            ("naca", Recess(6.835, -49.0, -1, naca_sdf, naca_depth, 0.13)),
            (LV_BIG, Recess(7.090, -52.0, -1, *louver(**LV_BIG)[:2], 0.10)),
            (LV_SMALL, Recess(7.400, -51.0, 1, *louver(**LV_SMALL)[:2], 0.06)), (LV_SMALL, Recess(7.400, -51.0, -1, *louver(**LV_SMALL)[:2], 0.06))]


def recess_cuts():
    """The same openings in the fuselage skin a few millimetres under the shoulders (the floors hang below it): fields of P."""
    return [lambda P, r=r: r.g(P) + 0.0015 for _, r in RECESSES]


def paint_names(P):
    """Livery material at points of the body."""
    rules, base, _, _ = LV.LIVERY.rules(COWL)
    out = np.full(len(P), base, dtype=object)
    todo = np.ones(len(P), bool)
    for name, g in rules:
        hit = todo & (g(P, None) < 0)
        out[hit] = name
        todo &= ~hit
    return out


def add_painted(reg, m, P=None):
    """Faces of m join the livery regions by the colour at their centres (P: other points to look the colour up at)."""
    names = paint_names((m.V if P is None else P)[m.F].mean(1))
    for nm in np.unique(names):
        reg.setdefault(nm, []).append(Mesh(m.V, m.F[names == nm], m.N))


def recess_parts(kind, rec, hole, reg, dark):
    """Floor, rolled edge, walls and slats of one recess; painted faces go to reg, the dark ones to dark[material].  The ramp and the walls of an inlet are bare
    dark composite [inf: on the photograph the insides are far darker than the paint round them], the duct under its lip and the louvers' inside darker still."""
    f = refine(rec.surf, Mesh(rec.surf.P(hole.UV), hole.F, hole.N, hole.UV), [], levels=4, sag=0.0003, sag_levels=4)
    floor = Mesh(f.V, f.F, f.N)
    naca = kind == "naca"
    inner = "vent_dark" if naca else "inlet_dark"
    dark[inner].append(floor)
    for loop in boundary_loops(hole):
        V, N = hole.V[loop], hole.N[loop]
        a, b, _ = rec.ab(V)
        d = rec.depth(V)
        side = unit(np.cross(np.roll(V, -1, 0) - np.roll(V, 1, 0), N))
        if np.mean(np.sum(side * (V.mean(0) - V), 1)) < 0:
            side = -side                                            # into the opening
        r = np.minimum(rec.EDGE, 0.7 * d)[:, None]
        rows, nrm = [], []
        for t in np.linspace(0, np.pi / 2, 6):
            rows.append(V + side * r * np.sin(t) - N * r * (1 - np.cos(t)))
            nrm.append(N * np.cos(t) + side * np.sin(t))
        lip = V + side * r - N * (r + np.minimum(0.003, 0.3 * d)[:, None])      # the skin's own thickness under the roll
        low = V + side * r - N * (d + 0.0015)[:, None]
        n = len(V)
        nxt = np.r_[np.arange(1, n), 0]
        throat = naca & (a > NACA_L / 2 - 0.0025) & (a[nxt] > NACA_L / 2 - 0.0025) if naca else np.ones(n, bool)

        def quads(R0, R1, N0, N1, keep=None):
            W, NN = np.vstack([R0, R1]), np.vstack([N0, N1])
            i = np.arange(n) if keep is None else np.nonzero(keep)[0]
            F = np.vstack([np.stack([i, nxt[i], nxt[i] + n], 1), np.stack([i, nxt[i] + n, i + n], 1)])
            fn = np.cross(W[F[:, 1]] - W[F[:, 0]], W[F[:, 2]] - W[F[:, 0]])
            if np.sum(fn * NN[F[:, 0]]) < 0:
                F = F[:, ::-1]
            return Mesh(W, F, NN)
        look = np.vstack([V, V])
        for k in range(5):
            add_painted(reg, quads(rows[k], rows[k + 1], nrm[k], nrm[k + 1]), look)
        add_painted(reg, quads(rows[-1], lip, side, side), look)
        if (~throat).any():
            dark[inner].append(quads(lip, low, side, side, ~throat))
        if throat.any():                                            # under the lip the duct goes on aft: dark
            dark["inlet_dark"].append(quads(lip, low, side, side, throat))
    if not naca:                                                    # slats across the flow, tilted into the slots
        ha = 0.5 * kind["n"] * kind["pitch"]
        for k in range(kind["n"] + 1):
            a0 = -ha + k * kind["pitch"]
            hb = kind["hb"] - 0.001
            t = np.linspace(-hb, hb, 9)
            uvs = _uv_at(rec, np.full_like(t, a0), t)
            top, Nt = COWL.P(uvs), COWL.N(uvs)
            tilt = -0.60 * rec.ex[None] - 0.80 * Nt                 # down and forward: the slots open aft
            tilt = unit(tilt)
            th = unit(np.cross(tilt, rec.ey[None])) * 0.0011
            p0, p1 = top - 0.0010 * Nt, top - 0.0010 * Nt + tilt * 0.0125
            for sg in (1.0, -1.0):
                q = grid_surface(np.array([p0 + sg * th, p1 + sg * th]))
                add_painted(reg, q if np.sum(q.N * (sg * np.vstack([th, th]))) > 0 else q.flipped(), np.vstack([top, top]))
            e = grid_surface(np.array([p0 + th, p0 - th]))
            add_painted(reg, e if np.sum(e.N * np.vstack([Nt, Nt])) > 0 else e.flipped(), np.vstack([top, top]))


def _uv_at(rec, a, b):
    """(u, v) of the cowl points at the local coordinates (a, b) of a recess (Newton)."""
    uv = np.stack([rec.C[0] + a * rec.ex[0], np.full_like(a, 0.0)], 1)
    phi = np.radians(np.linspace(-75, -25, 200)) if rec.side > 0 else np.radians(180.0 - np.linspace(-75, -25, 200))
    phi = np.mod(phi, 2 * np.pi)
    for i in range(len(a)):
        for _ in range(2):
            P = COWL.P(np.stack([np.full(200, uv[i, 0]), phi], 1))
            la, lb, _ = rec.ab(P)
            k = np.argmin(np.abs(lb - b[i]))
            uv[i] = [uv[i, 0] + (a[i] - la[k]) / rec.ex[0], phi[k]]
    return uv


# ------------------------------------------------------------------------------------------------ the trough behind the nozzle
# A V-shaped stainless trough let into the tail-cone spine, open under the nozzle and closing to a point between the tail roots, so the nozzle stands clear
# of it as a complete ring [obs: photo lifestyle-20; inf: size, depth].
TROUGH = dict(x0=7.840, x1=8.560, h0=0.146, d0=0.046, xd=8.05)


def trough_half(x):
    return TROUGH["h0"] * np.clip((TROUGH["x1"] - x) / (TROUGH["x1"] - 7.900), 0, 1) ** 0.85


def trough_depth(x, s):
    """Depth below the skin at the share s of the half width (|s| = 1 at the edge)."""
    q = np.clip((TROUGH["x1"] - x) / (TROUGH["x1"] - TROUGH["xd"]), 0, 1) ** 0.75
    t = np.clip((np.abs(s) - 0.74) / 0.26, 0, 1)
    return TROUGH["d0"] * q * (1 - t)


def trough_f(P):
    """Plan outline of the trough (negative inside), on the spine only."""
    f = np.maximum(np.maximum(TROUGH["x0"] - P[:, 0], P[:, 0] - (TROUGH["x1"] - 0.012)), np.abs(P[:, 1]) - trough_half(P[:, 0]))
    return np.where(P[:, 2] > G.z_mw(P[:, 0]) + 0.10, f, 0.5)


def _trough(uv):
    x, s = uv[:, 0], uv[:, 1]
    y = s * (trough_half(x) + 0.0015)
    return np.stack([x, y, crown_z(x, np.abs(y)) - 0.0012 - trough_depth(x, s)], 1)


def solid_f(P):
    """The fuselage as the cowl meets it: the skin less the trough (negative inside)."""
    return np.maximum(G.fus_implicit(P), -trough_f(P))


def build_cowl():
    xs = np.unique(np.r_[np.linspace(X_OUT, 6.12, 14), np.linspace(6.12, 7.60, 38), np.linspace(7.60, G.NAC_X1, 14)])
    m = COWL.grid(xs, np.linspace(0, 2 * np.pi, 121))
    met = COWL.metric
    g_in = lambda P, uv: solid_f(P) + 0.002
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
    # the joint of each louver panel, 6 mm outside its opening
    seams += [lambda P, uv, r=r: np.abs(r.g(P) - 0.006) - 0.0012 for k, r in RECESSES if k is LV_BIG]
    F = [(g_in, 0.02)] + [(g, 0.024) for g in lines] + [(lambda P, uv, r=r: r.g(P), 0.006) for _, r in RECESSES]
    F += [(lambda P, uv, r=r: r.g(P) - 0.006, 0.010) for k, r in RECESSES if k is LV_BIG]
    F += [(lambda P, uv, g=e: g(P, uv) + 0 * P[:, 0], 0.03) for e in edges] + FU.paint_fields(COWL)
    m = refine(COWL, m, F, levels=4)
    for g in lines + edges + [lambda P, uv, r=r: r.g(P) - 0.006 for k, r in RECESSES if k is LV_BIG]:
        m = imprint(COWL, m, g)
    m = FU.imprint_paint(m, COWL)
    _, m = cut(COWL, m, g_in)
    # polished band: the first 40 mm of the cowl behind the lip
    lipband, m = cut(COWL, m, lambda P, uv: P[:, 0] - 5.948)
    dark, rec_reg = {"vent_dark": [], "inlet_dark": []}, {}
    for kind, r in RECESSES:
        hole, m = cut(COWL, m, lambda P, uv, r=r: r.g(P))
        recess_parts(kind, r, hole, rec_reg, dark)
    reg = FU.paint(m, extra=[("seam", s) for s in seams], surf=COWL)
    for nm, L in rec_reg.items():
        reg[nm] = Mesh.merge([Mesh(q.V, q.F, q.N) for q in ([reg[nm]] if nm in reg else []) + L])
    for nm, L in dark.items():
        reg[nm] = Mesh.merge(L)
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
    # the dark end of the duct, with rings of vertices (a plain disc has them only under the plug and outside the wall, where nothing sees them)
    back = revolve([(0.0, r) for r in (0.0, 0.05, 0.085, 0.105, 0.125, 0.145, 0.158, 0.170)], n=48, axis_origin=(G.NAC_X1 - 0.418, 0, zc), axis_dir=(1, 0, 0))
    if back.N[:, 0].mean() < 0:
        back = back.flipped()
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
    # (stations close together at the rounded nose, which is shut: it began with a 6 mm slit)
    for xs, hwf in ((5.975 + 0.625 * (1 - np.cos(np.linspace(0, np.pi / 2, 34))), lambda x: 0.19 * np.sqrt(np.clip((x - 5.975) / 0.22, 0, 1) * (2 - np.clip((x - 5.975) / 0.22, 0, 1)))),
                    (np.linspace(7.25, 7.960, 26), lambda x: np.interp(x, [7.25, 7.6, 7.9, 7.960], [0.17, 0.125, 0.060, 0.008]))):
        rows = []
        for x in xs:
            crown = float(G.z_top(x))
            top = float(G.nac_zc(x) - G.nac_hh(x) * waist(x)) + (0.02 if x < 7 else 0.004)
            bot = crown - 0.06
            cy, cz = _se(phis, 3.0)
            hw = max(float(hwf(x)), 0.0002)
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
    """Stainless trough on the tail-cone spine below and behind the nozzle, its rivets and the two drain pipes in its upper corners [photo; inf: size]."""
    t = TROUGH
    S = Surf(_trough, du=5e-4, dv=2e-3, ulim=(t["x0"] - 0.004, t["x1"]), vlim=(-1, 1))
    if S.N(np.array([[8.2, 0.1]]))[0, 2] < 0:
        S.sign = -1.0
    x = np.r_[np.linspace(t["x0"] - 0.004, 8.06, 12), np.linspace(8.08, t["x1"] - 0.005, 26)]
    y = np.unique(np.r_[np.linspace(-1, -0.74, 7), np.linspace(-0.74, 0.74, 13), np.linspace(0.74, 1, 7)])
    tray = S.grid(x, y)
    # front wall under the cowl
    xf = np.full(41, t["x0"])
    sv = np.linspace(-1, 1, 41)
    lo = _trough(np.stack([xf, sv], 1))
    up = np.stack([xf, lo[:, 1], crown_z(xf, np.abs(lo[:, 1]))], 1)
    wall = grid_surface(np.array([up, lo]))
    wall = wall if wall.N[:, 0].mean() > 0 else wall.flipped()
    riv = []
    for xr in np.linspace(8.045, 8.440, 7):
        for s_ in (-0.60, 0.60):
            q = np.array([[xr, s_]])
            riv.append(disk(S.P(q)[0] + 0.0006 * S.N(q)[0], S.N(q)[0], 0.0036, n=8))
    pipes = []
    for s_ in (-1, 1):
        q0, q1 = (np.array([xx, s_ * yy, float(crown_z(xx, yy)) + dz]) for xx, yy, dz in ((7.90, 0.152, 0.010), (7.985, 0.146, 0.013)))
        pipes.append(sweep_tube(np.array([q0, q1]), 0.0105, n=16))
        d = unit((q1 - q0)[None])[0]
        pipes.append(sweep_tube(np.array([q1, q0 + d * 0.02]), 0.0082, n=16).flipped())        # the bore
    ends = Mesh.merge([disk(np.array([7.93, s_ * 0.1499, float(crown_z(7.93, 0.1499)) + 0.0110]), (1, 0, 0.03), 0.0085, n=16) for s_ in (-1, 1)])
    return Mesh.merge([Mesh(tray.V, tray.F, tray.N), wall]), Mesh.merge(riv), Mesh.merge(pipes), ends


def build(parts):
    reg, lip = build_cowl()
    dlip, duct = build_duct()
    nlip, wall, plug, back = build_nozzle()
    tray, rivets, pipes, bores = heat_shield()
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
    p.add(tray, "exhaust_tray").add(rivets, "steel_dark").add(pipes, "exhaust_polished").add(bores, "exhaust_soot")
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


del cylinder, regions, ribbon
