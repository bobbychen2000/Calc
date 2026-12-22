"""
SF50 fuselage: analytic OML skin cut and painted in parameter space (sf50_surf), flush glazing with gloss-black borders,
clam-shell cabin door and baggage door as separate panels with real 5 mm gaps and rolled edges, panel lines, radome lightning
strips, nose-gear bay with curved doors, cabin lining.
"""
from __future__ import annotations
import numpy as np

from sf50_kernel import (Mesh, boundary_loops, box, planar_cap, sdf2d, rounded_polygon_pts, poly_sdf, Part, cylinder,
                         sweep_tube, superellipsoid)
import sf50_geom as G
import sf50_livery as LV
from sf50_surf import Surf, refine, cut, regions, imprint, rounded_and, rim, BIG, plain, unit

N_AROUND = 152
GAP = 0.0025             # half of a door gap (5 mm) [inf]
SEAM_W = 0.0034          # drawn width of a flush panel line [inf: ~3 mm sealed joints]


def _oml(uv):
    return G.section(np.clip(uv[:, 0], G.X_NOSE, G.X_TAIL), uv[:, 1])


OML = Surf(_oml, sign=1.0, du=1.5e-4, dv=1.5e-4, ulim=(G.X_NOSE, G.X_TAIL))
if OML.N(np.array([[4.4, 0.25]]))[0, 1] < 0:
    OML.sign = -1.0


def skin_patch(x0, x1, t0, t1, d=0.012):
    xs = np.linspace(x0, x1, max(4, int(np.ceil((x1 - x0) / d)) + 1))
    nt = max(4, int(np.ceil(abs(t1 - t0) * 2 * np.pi * 0.85 / d)) + 1)
    return OML.grid(xs, np.linspace(t0, t1, nt))


def side_patch(x0, x1, z0, z1, side, pad=0.03, d=0.03):
    xs = np.linspace(x0 - pad, x1 + pad, 7)
    z = np.array([z0 - pad, z1 + pad])
    ts = np.concatenate([G.t_of(xs, np.clip(q, G.z_bot(xs) + 1e-3, G.z_top(xs) - 1e-3), side) for q in z])
    lo, hi = (0.5, 1.0) if side < 0 else (0.0, 0.5)
    return skin_patch(x0 - pad, x1 + pad, max(ts.min() - 0.005, lo), min(ts.max() + 0.005, hi), d)


# ------------------------------------------------------------------------------------------------ opening fields (of P)
def window_f(P, key, grow=0.0):
    cx, cz, a, b, nb = G.WINDOWS[key]
    a, b = a + grow, b + grow
    x, z = P[:, 0], P[:, 2]
    u = np.abs(x - cx - G.WINDOW_LEAN * (z - cz)) / a
    v = np.abs(z - cz) / b
    n = np.where(z >= cz, G.WINDOW_N_TOP, nb)
    # the two halves meet at the widest line with vertical tangents, whatever their exponents
    r = (u ** n + v ** n) ** (1.0 / n)
    return (r - 1.0) * min(a, b)


def window_sdf_side(key, side, grow=0.0):
    return lambda P: np.where(P[:, 1] * side > 0.25, window_f(P, key, grow), BIG)


DOOR_PTS = rounded_polygon_pts([G.DOOR["bf"], G.DOOR["ba"], G.DOOR["ta"], G.DOOR["tf"]], G.DOOR["r"], n=16)


def door_f(P):
    return np.where(P[:, 1] < -0.25, poly_sdf(P[:, 0], P[:, 2], DOOR_PTS), BIG)


def bag_f(P):
    o = G.BAG_DOOR
    return np.where(P[:, 1] < -0.15, sdf2d.rrect(P[:, 0], P[:, 2], o["cx"], o["cz"], o["hx"], o["hz"], o["r"]), BIG)


def reg_f(side):
    o = G.REG_PANEL
    return lambda P: np.where(P[:, 1] * side > 0.1, sdf2d.rrect(P[:, 0], P[:, 2], 0.5 * (o["x0"] + o["x1"]), o["zc"],
                                                                 0.5 * (o["x1"] - o["x0"]), 0.5 * o["h"], 0.03), BIG)


_FRONT = G.pchip([(y, x) for x, y in G.WS_FRONT])
_A, _B = np.array(G.DOOR["bf"]), np.array(G.DOOR["tf"])
_SL = (_B[0] - _A[0]) / (_B[1] - _A[1])


def _ws_front(P):
    return _FRONT(np.clip(np.abs(P[:, 1]), 0, 0.83)) - P[:, 0]


def _ws_sill(P):
    return G.z_sill(np.clip(P[:, 0], 2.25, 3.60)) - P[:, 2]


def _ws_top(P):
    return P[:, 2] - G.z_ws_top(np.clip(P[:, 0], 2.9, 3.6))


def _ws_aft(P):
    return (P[:, 0] - (_A[0] + _SL * (P[:, 2] - _A[1]) - G.WS_AFT_GAP)) / np.sqrt(1 + _SL * _SL)


_mf, _ms, _mt, _ma = (OML.metric(f) for f in (_ws_front, _ws_sill, _ws_top, _ws_aft))


def windshield_g(P, uv):
    """Signed surface distance (m) to the windshield outline; negative inside."""
    f, s, t, a = _mf(P, uv), _ms(P, uv), _mt(P, uv), _ma(P, uv)
    d = rounded_and(a, t, G.WS_R_TOP)
    d = rounded_and(d, s, G.WS_R_SILL)
    d = np.maximum(d, f)
    return np.where((P[:, 0] > 2.2) & (P[:, 0] < 3.8) & (P[:, 2] > 1.6), d, BIG)


def nose_bay_f(P):
    o = G.NOSE_BAY
    d = sdf2d.rrect(P[:, 0], P[:, 1], 0.5 * (o["x0"] + o["x1"]), 0.0, 0.5 * (o["x1"] - o["x0"]), o["hw"], o["r"])
    return np.where(P[:, 2] < 1.0, d, BIG)


# ------------------------------------------------------------------------------------------------ panel lines [inf: photos]
RINGS = (1.215, 1.615)          # radome joint and the nose-bay former [inf: photos]
RING3 = 2.075
CAPS_PTS = rounded_polygon_pts([(1.262, -0.170), (1.262, 0.170), (2.275, 0.415), (2.275, -0.415)], 0.03, n=8)


def caps_f(P):
    d = poly_sdf(P[:, 0], P[:, 1], CAPS_PTS)
    return np.where(P[:, 2] > G.z_mw(P[:, 0]) + 0.05, d, BIG)


def seam_lines():
    """[(centre-line field, limit field | None)]: a seam is |line| < w / 2 where limit < 0."""
    L = [(lambda P, x=x: P[:, 0] - x, None) for x in RINGS]
    L.append((lambda P: P[:, 0] - RING3, lambda P: -caps_f(P)))            # stops at the parachute cover
    L.append((caps_f, None))
    L.append((window_sdf_side("w1", 1, 0.050), None))                      # emergency egress window panel, starboard
    return L


# ------------------------------------------------------------------------------------------------ build
def paint(m, extra=(), surf=OML, belly=None):
    """Livery regions of an OML mesh.  extra: [(material, g)] cut before the paint; belly: sf50_livery Livery.rules."""
    rules, base, _, _ = LV.LIVERY.rules(surf, belly)
    return regions(surf, m, list(extra) + rules, base)


def paint_fields(surf=OML, belly=None):
    return LV.LIVERY.rules(surf, belly)[3]


def imprint_paint(m, surf=OML):
    for g in LV.LIVERY.rules(surf)[2]:
        m = imprint(surf, m, g)
    return m


def add_regions(part, reg, lift=0.0):
    for mat in sorted(reg):
        if reg[mat] is not None and reg[mat].nf:
            part.add(reg[mat], mat)


SEAL_IN = 0.0012          # the seal of a door gap lies this far under the skin, between the doors' rolled edges [inf]


def seal(surf, strip, painter, lift=-SEAL_IN):
    """The seal in the gap round a door: the strip of skin between the two edges, sunk by SEAL_IN.  -> [(mesh, material)]: in the paint of the skin, and as a
    dark line on it ('seam#line').  A renderer draws a line narrower than a pixel as a faint continuous one; the bare gap broke into dots."""
    if strip is None or not strip.nf:
        return []
    out = [(surf.finish(m, lift), mat) for mat, m in painter(strip).items()]
    return out + [(surf.finish(Mesh(strip.V, strip.F, strip.N, strip.UV), lift + 0.0003), "seam#line")]


def between(surf, m, g, a, b):
    """The part of m with a < g < b."""
    m, _ = cut(surf, m, lambda P, uv: g(P, uv) - b)
    return cut(surf, m, lambda P, uv: g(P, uv) - a)[1]


def build(parts):
    import sf50_nacelle as NA                         # (imports this module: the openings under the pylon shoulders and the trough behind the nozzle)
    sk = OML.grid(G.station_grid(), np.linspace(0, 1, N_AROUND + 1))
    m = OML.metric
    wins = {(side, k): m(window_sdf_side(k, side)) for side in (-1, 1) for k in ("w1", "w2", "w3") if not (side < 0 and k == "w1")}
    g_door, g_bag, g_bay = m(door_f), m(bag_f), m(nose_bay_f)
    slines = [(m(f), None if q is None else m(q)) for f, q in seam_lines()]
    w = 0.5 * SEAM_W
    seams = [(lambda P, uv, g=g: np.abs(g(P, uv)) - w) if q is None else
             (lambda P, uv, g=g, q=q: np.maximum(np.abs(g(P, uv)) - w, q(P, uv))) for g, q in slines]
    F = [(g, 0.018) for g in wins.values()] + [(windshield_g, 0.022), (g_door, 0.022), (g_bag, 0.018), (g_bay, 0.018)]
    F += [(g, 0.024) for g, _ in slines] + paint_fields()
    under = [plain(f) for f in NA.recess_cuts()]
    F += [(g, 0.010) for g in under] + [(plain(NA.trough_f), 0.014)]
    sk = refine(OML, sk, F, levels=4)
    for g, _ in slines:
        sk = imprint(OML, sk, g)
    sk = imprint_paint(sk)
    # ---- openings
    _, body = cut(OML, sk, lambda P, uv: g_door(P, uv) - GAP)
    _, body = cut(OML, body, lambda P, uv: g_bag(P, uv) - GAP)
    _, body = cut(OML, body, lambda P, uv: g_bay(P, uv) - GAP)
    for g in under + [plain(NA.trough_f)]:
        _, body = cut(OML, body, g)
    # ---- glazing out of the same mesh: panes, borders, centre post (flush, crack-free)
    ws, body = cut(OML, body, windshield_g)
    build_glazing(parts, ws, body, wins)
    body = parts.pop("_body")
    # ---- registration panels: blank areas in the paint of the livery (D1); own parts so that a runtime can place a decal
    reg = {}
    for side, tag in ((-1, "L"), (1, "R")):
        reg[tag], body = cut(OML, body, m(reg_f(side)))
    fus = Part("fuselage", "Fuselage shell (one-piece carbon composite)", "fuselage", group="Fuselage",
               material_note="Carbon-fibre / honeycomb sandwich, one-piece pressure shell",
               info={"length": f"{G.LENGTH:.3f} m (TCDS / FAA ACD 30.7 ft)",
                     "max width": f"{2 * float(G.half_w(4.4)):.3f} m [inf: AFM Fig 1-2 outline]",
                     "cabin": "137.8 x 61 x 48.8 in (AFM Fig 1-2)"})
    add_regions(fus, paint(body, extra=[("seam", g) for g in seams]))
    # reveals of the door openings (dark, 30 mm)
    edge = Mesh.merge([p for p in (rim_of(sk, g_door, GAP), rim_of(sk, g_bag, GAP), rim_of(sk, g_bay, GAP)) if p is not None])
    fus.add(edge, "seal")                             # (a name of its own: the 'seam' strips become drawn lines, tools/models/pc12/glbpack.mjs)
    for g in (g_door, g_bag):
        for me, mat in seal(OML, between(OML, sk, g, -GAP, GAP), paint):
            fus.add(me, mat)
    fus.add(radome_strips(), "strip_grey")
    parts[fus.id] = fus
    for tag, me in reg.items():
        side = -1 if tag == "L" else 1
        o = G.REG_PANEL
        xc = 0.5 * (o["x0"] + o["x1"])
        yc = side * float(G.side_y(xc, o["zc"]))
        p = Part(f"reg_panel_{tag}", f"Registration panel, {'left' if side < 0 else 'right'} (blank)", "fuselage",
                 group="Fuselage", material_note="Blank, in the paint of the livery: the runtime draws the registration only for "
                 "aircraft not flagged LADD/PIA (D1); never baked into the model",
                 info={"reg_panel": {"centre": [xc, yc, o["zc"]], "normal": [0.0, float(side), 0.0], "up": [0, 0, 1.0],
                                     "length": round(o["x1"] - o["x0"], 4), "height": o["h"],
                                     "text_dir": [1.0 if side < 0 else -1.0, 0.0, 0.0],
                                     "note": "model axes; text reads left-to-right seen from outside (text_dir), "
                                             "panel follows the curved skin (centre is on the OML)"}})
        add_regions(p, paint(me))
        parts[p.id] = p
    build_doors(parts, wins)
    build_lining(parts)
    build_nose_bay(parts)


def rim_of(sk, g, gap, depth=0.030):
    """Reveal of an opening: the boundary of the skin along g = gap, walled inward."""
    a, _ = cut(OML, sk, lambda P, uv: g(P, uv) - gap)
    if a is None:
        return None
    w = rim(a, depth)
    return w.flipped() if w is not None else None


def radome_strips():
    """Lightning-diverter strips on the radome: four light-grey 9 mm strips, two above and two below [inf: photos]."""
    out = []
    for t0, x0, x1 in ((0.085, 0.965, 1.195), (0.915, 0.965, 1.195), (0.395, 0.985, 1.195), (0.605, 0.985, 1.195)):
        w = 0.0045
        f = lambda P, uv, t0=t0: np.maximum(np.maximum(x0 - uv[:, 0], uv[:, 0] - x1),
                                            np.abs(uv[:, 1] - t0) * 2 * np.pi * np.maximum(G.half_w(uv[:, 0]), 0.02) - w)
        p = OML.grid(np.linspace(x0 - 0.01, x1 + 0.01, 24), np.linspace(t0 - 0.012, t0 + 0.0125, 5))
        p = imprint(OML, p, lambda P, uv, t0=t0: (uv[:, 1] - t0))
        a, _ = cut(OML, p, f)
        out.append(OML.finish(a, 0.0012))
    return Mesh.merge(out)


def build_glazing(parts, ws, body, wins):
    m = OML.metric
    # ---- windshield: border (gloss black), centre post, two panes
    frit, rest = cut(OML, ws, lambda P, uv: -(windshield_g(P, uv) + G.WS_FRIT))
    post, pane = cut(OML, refine(OML, rest, [(m(lambda P: np.abs(P[:, 1]) - G.WS_POST), 0.02)], levels=3),
                     m(lambda P: np.abs(P[:, 1]) - G.WS_POST))
    w = Part("windshield", "Windshield: two wrap-around heated panes with centre post", "glazing", group="Glazing",
             qty=2, material_note="Heated laminated windshield, TKS spray bar ahead of it (AOPA); flush, gloss-black border",
             info={"outline": "front edge and sill fitted to AFM Fig 1-1; top, aft edge and corner radii from photographs [inf]"})
    w.add(pane, "glass_windshield").add(Mesh.merge([frit, post]), "gloss_black")
    # the reveal behind the glass edge down to the lining
    r = rim(rest, 0.040)
    if r is not None:
        w.add(r, "lining_flightdeck")
    parts[w.id] = w
    glass, edges, reveal = [], [], []
    for (side, k), g in wins.items():
        a, body = cut(OML, body, g)
        fr, pn = cut(OML, a, lambda P, uv, g=g: -(g(P, uv) + G.WINDOW_FRIT))
        glass.append(pn)
        edges.append(fr)
        reveal.append(rim(pn, 0.045))
    g = Part("cabin_windows", "Cabin windows (port 2 + door window, starboard 3 incl. egress window)", "glazing",
             group="Glazing", qty=5, material_note="Stretched acrylic, flush, dark edge band",
             info={"positions": "AFM Fig 1-1 / 1-2 [inf]", "starboard w1": "emergency egress window (AFM)"})
    g.add(Mesh.merge(glass), "glass_cabin").add(Mesh.merge(edges), "seal_cabin").add(Mesh.merge(reveal), "lining")
    parts[g.id] = g
    parts["_body"] = body


def build_doors(parts, wins):
    side = -1
    m = OML.metric
    xs = [p[0] for p in (G.DOOR["bf"], G.DOOR["ba"], G.DOOR["ta"], G.DOOR["tf"])]
    g_door = m(door_f)
    g_split = m(lambda P: P[:, 2] - G.DOOR_SPLIT_Z)
    g_win = m(window_sdf_side("w1", -1))
    g_handle = m(lambda P: sdf2d.rrect(P[:, 0], P[:, 2], 3.985, 1.690, 0.105, 0.024, 0.022))
    g_lock = m(lambda P: np.hypot(P[:, 0] - 3.800, P[:, 2] - 1.700) - 0.017)
    patch = side_patch(min(xs), max(xs), 0.975, 2.27, side, pad=0.03, d=0.032)
    F = [(g_door, 0.020), (g_split, 0.03), (g_win, 0.018), (g_handle, 0.010), (g_lock, 0.006)] + paint_fields()
    patch = imprint_paint(refine(OML, patch, F, levels=6))
    panel, _ = cut(OML, patch, lambda P, uv: g_door(P, uv) + GAP)
    _, up = cut(OML, panel, lambda P, uv: g_split(P, uv) - 0.8 * GAP)
    lo, _ = cut(OML, panel, lambda P, uv: g_split(P, uv) + 0.8 * GAP)
    # upper half (window, hinged at the top, opens up) / lower half (steps inside, hinged at the bottom, opens down)
    for pid, me, hz, ang, nm in (("door_upper", up, 2.255, -np.radians(100.0), "Cabin door, upper half (window)"),
                                 ("door_lower", lo, 0.995, np.radians(100.0), "Cabin door, lower half (steps)")):
        xh = 0.5 * (G.DOOR["tf"][0] + G.DOOR["ta"][0]) if hz > 2 else 0.5 * (G.DOOR["bf"][0] + G.DOOR["ba"][0])
        yh = side * float(G.side_y(xh, hz))
        p = Part(pid, nm, "doors", pivot=dict(origin=[xh, yh, hz], axis=[1.0, 0, 0], kind="door", open=float(ang)),
                 group="Doors", material_note="Clam-shell door: 'pull the bottom half of the door up and the top half "
                 "down' (AOPA); opening 24.6 x 49.4 in (AFM Fig 1-2)",
                 info={"split": f"z {G.DOOR_SPLIT_Z} m [inf]"})
        edge = rim(me, 0.034, lead=0.0022)
        inner, extra = me, []
        if pid == "door_upper":
            pane, me = cut(OML, me, g_win)
            fr, pane = cut(OML, pane, lambda P, uv: -(g_win(P, uv) + G.WINDOW_FRIT))
            _, inner = cut(OML, inner, lambda P, uv: g_win(P, uv) - 0.004)
            p.add(pane, "glass_cabin").add(fr, "seal_cabin").add(rim(pane, 0.036), "lining")
            extra = [("black", g_handle), ("metal", g_lock)]
        add_regions(p, paint(me, extra=extra))
        p.add(edge, LV.SLOT_MATERIAL["upper"] if pid == "door_upper" else LV.SLOT_MATERIAL["lower"])
        inner = OML.finish(Mesh(inner.V, inner.F, inner.N, inner.UV), -0.036).flipped()
        if float(G.fus_implicit(inner.V).max()) > -0.025:
            raise ValueError("the inner skin of the cabin door comes up to the outer one")
        p.add(inner, "lining")
        if pid == "door_upper":     # the flush handle lever in its recess [inf: photos]
            c = np.array([4.010, side * (float(G.side_y(4.010, 1.690)) + 0.001), 1.690])
            p.add(superellipsoid(c, (0.062, 0.004, 0.009), e=(0.4, 0.4), nu=8, nv=14), "metal")
            for me_, mat in seal(OML, between(OML, panel, g_split, -0.8 * GAP, 0.8 * GAP), paint):      # the joint of the two halves
                p.add(me_, mat)
        parts[pid] = p
    # baggage door (port, aft): hinged at the top, opens up [inf: hinge]
    o = G.BAG_DOOR
    g_bag = m(bag_f)
    g_lat = [m(lambda P, x=x: sdf2d.rrect(P[:, 0], P[:, 2], x, o["cz"] - o["hz"] + 0.045, 0.030, 0.016, 0.010)) for x in (6.28, 6.58)]
    bp = side_patch(o["cx"] - o["hx"], o["cx"] + o["hx"], o["cz"] - o["hz"], o["cz"] + o["hz"], side, 0.02, 0.03)
    bp = imprint_paint(refine(OML, bp, [(g_bag, 0.016)] + [(g, 0.008) for g in g_lat] + paint_fields(), levels=6))
    bd, _ = cut(OML, bp, lambda P, uv: g_bag(P, uv) + GAP)
    zh = o["cz"] + o["hz"] - 0.01
    p = Part("door_baggage", "Baggage door (aft, left)", "doors",
             pivot=dict(origin=[o["cx"], side * float(G.side_y(o["cx"], zh)), zh], axis=[1.0, 0, 0], kind="door",
                        open=float(-np.radians(95.0))),
             group="Doors", material_note="External baggage compartment door, opening 23.0-24.9 x 17.6-19.3 in (AFM Fig 1-2)")
    add_regions(p, paint(bd, extra=[("metal_dark", g) for g in g_lat]))
    p.add(rim(bd, 0.025, lead=0.0022), LV.SLOT_MATERIAL["lower"])
    p.add(OML.finish(Mesh(bd.V, bd.F, bd.N, bd.UV), -0.026).flipped(), "lining")
    parts[p.id] = p


def build_lining(parts):
    """Cabin lining (light aft of the crew, dark on the flight deck), floor and bulkheads: what one sees through the glazing."""
    m = OML.metric
    lin = OML.grid(np.linspace(2.40, 5.86, 60), np.linspace(0, 1, 97))
    keep = m(lambda P: (G.FLOOR_Z + 0.02) - P[:, 2])
    grow = 0.004
    ops = [m(window_sdf_side(k, s)) for s in (-1, 1) for k in ("w1", "w2", "w3")]
    F = [(keep, 0.04), (windshield_g, 0.03)] + [(g, 0.02) for g in ops]
    lin = refine(OML, lin, F, levels=3)
    lin, _ = cut(OML, lin, keep)
    _, lin = cut(OML, lin, lambda P, uv: windshield_g(P, uv) + G.WS_FRIT - grow)
    for g in ops:
        _, lin = cut(OML, lin, lambda P, uv, g=g: g(P, uv) + G.WINDOW_FRIT - grow)
    deck, cab = cut(OML, lin, m(lambda P: P[:, 0] - 3.40))
    # floor
    xs = np.linspace(2.45, 5.86, 40)
    hw = np.array([float(G.side_y(x, G.FLOOR_Z + 0.02)) for x in xs]) - 0.05
    V, F = [], []
    for x, h in zip(xs, hw):
        V += [[x, -h, G.FLOOR_Z], [x, h, G.FLOOR_Z]]
    for i in range(len(xs) - 1):
        a = 2 * i
        F += [[a, a + 1, a + 3], [a, a + 3, a + 2]]
    floor = Mesh(np.array(V), np.array(F))
    if floor.face_normals()[:, 2].mean() < 0:
        floor = floor.flipped()
    secs = []
    for xb, nx in ((5.86, -1.0), (2.40, 1.0)):
        t = np.linspace(0, 1, 97)[:-1]
        ring = G.section(np.full_like(t, xb), t)
        ring[:, 1] *= 0.94
        ring[:, 2] = G.z_mw(xb) + (ring[:, 2] - G.z_mw(xb)) * 0.94
        secs.append(planar_cap(ring, (nx, 0, 0)))
    p = Part("cabin_lining", "Cabin lining, floor & bulkheads", "interior", group="Interior",
             material_note="Seen through the glazing")
    p.add(OML.finish(cab, -0.044).flipped(), "lining").add(OML.finish(deck, -0.044).flipped(), "lining_flightdeck")
    p.add(floor, "carpet").add(secs[0], "lining").add(secs[1], "lining_flightdeck")
    parts[p.id] = p


def build_nose_bay(parts):
    """Nose-gear bay liner (box with formers in the keel) and the two bay doors: strips of the keel skin itself, 12 mm thick with
    rolled edges, an inner stiffening bead and goose-neck hinges; open with the gear down (AFM Fig 1-1, photos)."""
    o = G.NOSE_BAY
    x0, x1, hw = o["x0"], o["x1"], o["hw"]
    top = G.NOSE_BAY_TOP
    xs = np.linspace(x0, x1, 18)
    zk = G.z_bot(xs)
    walls = []
    for s in (-1, 1):
        V = np.vstack([np.stack([xs, np.full_like(xs, s * (hw - 0.002)), zk + 0.02], 1),
                       np.stack([xs, np.full_like(xs, s * (hw - 0.002)), np.full_like(xs, top)], 1)])
        n = len(xs)
        F = [[i, i + 1, n + i + 1] for i in range(n - 1)] + [[i, n + i + 1, n + i] for i in range(n - 1)]
        me = Mesh(V, np.array(F))
        if np.sign(me.face_normals()[:, 1].mean()) != -s:
            me = me.flipped()
        walls.append(me)
    walls.append(box([0.5 * (x0 + x1), 0, top], (x1 - x0, 2 * hw, 0.01)))
    for xe in (x0, x1):
        walls.append(box([xe, 0, 0.5 * (G.z_bot(xe) + top) + 0.01], (0.008, 2 * hw, top - G.z_bot(xe) - 0.02)))
    for xe in np.linspace(x0 + 0.16, x1 - 0.16, 4):                    # formers
        for s in (-1, 1):
            zb = float(G.z_bot(xe)) + 0.03
            walls.append(box([xe, s * (hw - 0.014), 0.5 * (zb + top)], (0.012, 0.024, top - zb)))
    bay = Part("nose_bay", "Nose-gear bay", "gear", group="Landing gear", material_note="Bay liner with formers")
    bay.add(Mesh.merge(walls), "gear_bay")
    parts[bay.id] = bay
    m = OML.metric
    g_bay = m(nose_bay_f)
    for side, tag in ((-1, "L"), (1, "R")):
        g_mid = m(lambda P, s=side: 0.0022 - P[:, 1] * s)
        patch = skin_patch(x0 - 0.02, x1 + 0.02, 0.5 - 0.075 if side > 0 else 0.4985, 0.5015 if side > 0 else 0.5 + 0.075, 0.022)
        patch = refine(OML, patch, [(g_bay, 0.014), (g_mid, 0.03)] + paint_fields(), levels=4)
        ring = between(OML, patch, g_bay, -GAP, GAP)              # seals: round the bay, and down the middle on the right door
        ring, _ = cut(OML, ring, lambda P, uv, s=side: 0 * uv[:, 0] - P[:, 1] * s)
        dm, _ = cut(OML, patch, lambda P, uv: g_bay(P, uv) + GAP)
        mid = between(OML, dm, lambda P, uv: P[:, 1], -0.0022, 0.0022) if side > 0 else None
        # the free corners at the centre line are rounded
        g_rr = m(lambda P, s=side: np.where(P[:, 2] < 1.0, sdf2d.rrect(P[:, 0], P[:, 1] * s, 0.5 * (x0 + x1), 0.5 * hw - 0.05, 0.5 * (x1 - x0),
                                                                        0.5 * hw + 0.05 - 0.0022, 0.022) , BIG))
        g_mid2 = lambda P, uv: np.maximum(g_mid(P, uv), 0 * uv[:, 0] - 1.0)
        dm, _ = cut(OML, dm, g_mid2)
        del g_rr
        xh = 0.5 * (x0 + x1)
        zh = float(G.z_bot(xh)) + 0.012
        door = Part(f"nose_door_{tag}", f"Nose-gear door, {'left' if side < 0 else 'right'}", "gear",
                    pivot=dict(origin=[xh, side * hw, zh], axis=[1.0, 0, 0], kind="gear_door",
                               open=float(side * 85.0), seq="down"),
                    group="Landing gear", material_note="Keel-skin panel, open whenever the gear is down (AFM Fig 1-1, photos) [inf: angle]")
        add_regions(door, paint(dm))
        for st in (ring, mid):
            for me, mat in seal(OML, st, paint):
                door.add(me, mat)
        door.add(rim(dm, 0.013, lead=0.0025), LV.LIVERY.under_material())
        # inner skin with a raised stiffener (a second, smaller skin 9 mm further in)
        inner = OML.finish(Mesh(dm.V, dm.F, dm.N, dm.UV), -0.0155).flipped()
        g_in = lambda P, uv, g=g_bay, q=g_mid: np.maximum(g(P, uv) + 0.032, q(P, uv) + 0.030)
        st = refine(OML, dm, [(g_in, 0.012)], levels=2)
        bead, _ = cut(OML, st, g_in)
        hat = OML.finish(Mesh(bead.V, bead.F, bead.N, bead.UV), -0.0255).flipped()
        hat_rim = rim(OML.finish(Mesh(bead.V, bead.F, bead.N, bead.UV), -0.0155), 0.010)
        door.add(Mesh.merge([inner, hat, hat_rim]), "gear_bay")
        arms = []
        for xa in (x0 + 0.14, x1 - 0.14):
            za = float(G.z_bot(xa))
            y1 = side * (hw - 0.055)
            z1 = float(G.section(xa, G.t_of(xa, za + 0.004, side))[2])
            arms.append(sweep_tube(np.array([[xa, y1, z1 + 0.026], [xa, side * (hw - 0.045), z1 + 0.075],
                                             [xa, side * (hw - 0.020), z1 + 0.085], [xa, side * (hw - 0.002), z1 + 0.045]]), 0.007, n=10))
        door.add(Mesh.merge(arms), "metal")
        parts[door.id] = door


del unit, boundary_loops, cylinder
