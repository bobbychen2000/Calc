"""
Bell 206B-3 JetRanger III: the calls that turn params.py into parts (package T4).  General helpers (fins, swellings, seams, belts) come from types/r44/build_type.py.

Lofted in parked axes (params.py: no attitude): z = 0 is the ground.
  make_body   cabin pod: windshield, chin, roof and door windows, doors      make_cowl   shelf, pylon, engine cowl, exhaust stacks        make_boom   tail boom, shaft cover, gearbox cone, fins, stabiliser, skid
  make_rotor  mast, head, blades, tail rotor        make_skids  bowed cross tubes on low skids        make_cabin        make_far
"""
from __future__ import annotations
import numpy as np

from lib import coarse, details, glazing, interior, skids, tail, verify
from lib.assemble import new_part, pivot
from lib.body import Body, cut, refine, tidy, wall
from lib.details import arm, bolt_circle, fan, hex_nut, plate, rbox, rev, rod, surface, tube, u1
from lib.kernel import Bag, Mesh, Opening, Outline, box, grid_count, naca4c, planar_cap, rotation_about
from lib.params import type_module
from lib.surf import Surf

R44 = type_module("r44", "build_type")
A, F, poly = np.array, R44.F, R44.poly
AROUND = 132


# ------------------------------------------------------------------------------------------------ the bodies
def bodies(P):
    """Cabin pod, shelf, engine cowl, boom tube, shaft cover, gearbox cone."""
    n, t = P.nacelle, P.tail
    b = Body(**P.body)
    k = float(n.shelf_keel)
    S = Body(n.shelf_crown, [(1.53, 1.60), (1.58, 1.52), (1.70, k), (3.35, k)], n.shelf_half, n.shelf_zmw, n_top=n.shelf_n, n_bot=2.5, ends=("tip", "open"))
    C = Body(n.cowl_crown, [(3.0, k), (5.42, k)], n.cowl_half, n.cowl_zmw, n_top=n.cowl_n, n_bot=2.5, ends=("open", "open"))
    mid = lambda up, lo: [(x, 0.5 * (z + float(np.interp(x, *A(lo, float).T)))) for x, z in up]
    B = Body(t.crown, t.keel, t.half, mid(t.crown, t.keel), n_top=2.5, n_bot=2.5, ends=("open", "open"))
    x0, x1, h0, h1 = F(t.cover)
    x, z, deg = F(t.cover_top)
    top = lambda q: z + (q - x) * np.tan(np.radians(deg))
    xs = (x0, 0.5 * (x0 + x1), x1 - 0.10)
    K = Body([*((q, top(q)) for q in xs), (x1 - 0.04, top(x1) - 0.012), (x1, top(x1) - 0.055)], [*((q, 1.46) for q in xs), (x1 - 0.04, 1.465), (x1, 1.52)],
             [*((q, float(np.interp(q, (x0, x1), (h0, h1)))) for q in xs), (x1 - 0.04, 0.85 * h1), (x1, 0.0)], [(x0, 1.54), (x1, 1.535)], n_top=3.0, n_bot=2.0, ends=("open", "tip"))
    G = Body(t.cone_crown, t.cone_low, t.cone_half, mid(t.cone_crown, t.cone_low), n_top=2.5, n_bot=2.5, ends=("open", "tip"))
    return b, S, C, B, K, G


def pylon(P, C):
    """The transmission pylon on the shelf: a horseshoe in plan whose upper rim curls outward over the air inlets; behind the mast its deck runs level into the top of the engine cowl C.  -> (Surf over (profile row s, position round the plan v), closed deck Mesh)"""
    q = P.nacelle
    x0, xc, x1, x2, w, w2 = F(q.island)
    rim, k = A(q.rim, float), float(q.rake)
    n = len(rim) - 1
    s_ = np.arange(n + 1)
    from scipy.interpolate import PchipInterpolator
    d_, z_ = PchipInterpolator(s_, rim[:, 0]), PchipInterpolator(s_, rim[:, 1])

    def near(x):
        f = np.clip((x - (x1 - 0.26)) / 0.225, 0, 1)
        return f * f * (3 - 2 * f)

    def settle(p, share):
        """The deck and its lip come down (or up) to 3 mm under the top of the engine cowl where they reach it."""
        top = C.on_top(np.clip(p[:, 0], C.x0 + 1e-3, None), np.minimum(np.abs(p[:, 1]), 0.355))[0][:, 2] - 0.003
        return p + np.stack([0 * top, 0 * top, share * near(p[:, 0]) * (top - (rim[-1, 1] - 0.036 * (p[:, 0] - 2.5)))], 1)

    def fn(uv):
        s, v = np.clip(uv[:, 0], 0, n), np.clip(uv[:, 1], -1, 1)
        d, z = d_(s), z_(s)
        a = np.abs(v)
        xf = x0 + 0.09 + k * (np.minimum(z, 2.10) - 1.90)                                    # the front leans aft going up
        t = np.clip(a / 0.62, 0, 1) * np.pi / 2                                              # 0 .. 0.62: the round front; then the side, drawn in behind x1 to make the wall of the inlet
        e = 2 / 2.35
        x = xc - (xc - xf + d) * np.cos(t) ** e
        y = (w + d * (1 - 0.8 * near(x))) * np.sin(t) ** e
        u = np.clip((a - 0.62) / 0.38, 0, 1)
        xs = xc + (x2 - xc) * u
        f = np.clip((xs - x1) / (x2 - x1 - 0.06), 0, 1)
        f = f * f * (3 - 2 * f)
        ys = (w + d * (1 - 0.8 * near(xs))) * (1 - f) + w2 * f
        x, y = np.where(a > 0.62, xs, x), np.where(a > 0.62, ys, y)
        return settle(np.stack([x, np.where(v >= 0, y, -y), z - 0.036 * (x - 2.5)], 1), np.clip((z - 2.04) / 0.10, 0, 1))
    S = Surf(fn, du=1e-3, dv=1e-3, ulim=(0, n), vlim=(-1, 1))
    if S.N(A([[4.0, 0.62]]))[0, 1] < 0:
        S.sign = -1.0
    v = np.unique(np.r_[np.linspace(-1, -0.62, grid_count(17, 9)), np.linspace(-0.62, 0.62, grid_count(57, 29)), np.linspace(0.62, 1, grid_count(17, 9))])
    m = S.grid(np.linspace(0, n, grid_count(45, 23)), v)
    ring = S.P(np.stack([np.full(len(v), float(n)), v], 1))
    half = len(v) // 2                                                                       # the deck between both halves of the rim, in strips across
    f = np.linspace(0, 1, 9)[None, :, None]
    rows = (ring[half::-1, None] * (1 - f) + ring[half:, None] * f).reshape(-1, 3)
    rows[:, 2] = np.where(np.abs(rows[:, 1]) < np.repeat(np.abs(ring[half:, 1]), 9) - 1e-6, rim[-1, 1] - 0.036 * (rows[:, 0] - 2.5), rows[:, 2])
    inner = np.abs(rows[:, 1]) < np.repeat(np.abs(ring[half:, 1]), 9) - 1e-6
    rows = np.where(inner[:, None], settle(rows, 1.0), rows).reshape(half + 1, 9, 3)
    deck = surface(rows, False, (0, 0, 1.0))
    return S, Mesh.merge([m, deck])


# ------------------------------------------------------------------------------------------------ cabin pod
def openings(P, b, S, C):
    q = P.glazing
    post = lambda R: float(q.mid_post) - np.abs(R[:, 1])
    ws = glazing.windshield(b, [post, glazing.limit_side(q.sill, "above"), glazing.limit_lean(*q.post, "fwd"), glazing.limit_plan([(0.0, q.top), (0.7, q.top)], "fwd")], radii=F(q.corner), frame=q.frame, frame_out=q.strip, reveal=float(P.interior.roof) + 0.003)
    mid = lambda R: float(q.chin_mid) - np.abs(R[:, 1])
    chin = glazing.windshield(b, [mid, glazing.limit_side(q.chin_top, "below"), glazing.limit_lean(*q.chin_rear, "fwd")], radii=F(q.chin_r), frame=q.frame, frame_out=0.012, reveal=float(P.interior.roof) + 0.003, name="chin")
    ro = Outline.poly(q.roof, float(q.roof_r))
    roof = glazing.windshield(b, [lambda R: np.maximum(ro.sdf(R[:, 0], np.abs(R[:, 1])), 1.2 - R[:, 2])], radii=(), frame=q.frame, reveal=float(P.interior.roof) + 0.008, name="roof", glass="glass_cabin", frame_material="seal_cabin")
    w, z1, z2 = float(q.bar), float(q.front_bar), float(q.rear_bar)
    win = [*glazing.side_window(b, "front", q.front, 0, r=F(q.front_r), frame=q.frame, reveal=float(P.interior.roof) + 0.008, bars=[((1.3, z1 + 0.03), (2.1, z1 - 0.03), w)]),
           *glazing.side_window(b, "rear", q.rear, 0, r=float(q.rear_r), frame=q.frame, reveal=float(P.interior.roof) + 0.008, bars=[((2.0, z2 + 0.035), (3.0, z2 - 0.035), w)])]
    y, z, a, c = F(P.lamps.landing)
    th = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    lamp = b.opening("lamp", Outline(np.stack([y + a * np.cos(th), z + c * np.sin(th)], 1)), "front", -1, h=0.010)
    f = lambda R: np.minimum(S.implicit(R), C.implicit(R)) + 0.005
    return ws, [chin, roof], win, [Opening("under", b.metric(f), 0.02), lamp]


def make_body(P, ctx, b, S, C):
    d = P.doors
    ctx.body = b
    ws, more, win, holes = openings(P, b, S, C)
    ops = [ws, *more, *win]
    c = {k: tidy(m) for k, m in b.skin([*ops, *holes], around=AROUND).items()}
    fus = new_part("fuselage", info={"width": "1.32 m [obs]"})
    rims, own = R44.window_rims(wall(c["skin"], 0.008), [c[o.name] for o in ops])
    own = R44.window_rims(own, [c["lamp"]])[1]                                               # (the lamps' recess has walls of its own)
    fus.add(c["skin"], "livery_side").add(own, "livery_side")
    shield = new_part("windshield").take(*(R44.swept(R44.glazed(b, o, c[o.name], "gloss_black")) for o in (ws, more[0])))
    panes = new_part("cabin_windows").take(*(R44.glazed(b, o, c[o.name], "seal_cabin") for o in (more[1], *win)))
    small = new_part("details_doors", detail=True)
    # the two landing lamps side by side behind one oval cover in the panel between the chin windows
    y, z, aa, cc = F(P.lamps.landing)
    piece = c["lamp"]
    small.add(b.reveal(piece, 0.050), "metal_dark").add(b.surf.finish(piece, -0.050), "metal_dark")
    fus.add(b.surf.finish(piece, -0.0006), "lens")
    p, n = b._at(*(float(v) for v in details.drop(b, A([[0.0, z]]), "front", -1)[0]))
    out, low = u1(0.6 * n + 0.4 * A([-1.0, 0, 0])), u1(A([0, 0, -1.0]) + n[2] * n)          # both look ahead and down; a little lower in the opening, so that its upper edge covers neither from ahead
    for k, kind in ((1, "landR"), (-1, "landL")):
        q = p + A([0, k * 0.036, 0]) - 0.022 * n + 0.012 * low
        small.add(rev([(-0.012, 0), (-0.012, 0.020), (0.006, 0.031), (0.010, 0.033)], q, out, 28), "chrome")
        fus.add(rev([(0.004, 0.026), (0.010, 0.018), (0.012, 0)], q, out, 24), "light_white")
        fus.take(Bag().lamp(kind, q + 0.012 * out, "white", "[obs] two lamps; [inf] in the panel between the chin windows"))
    small.take(skin_lines(P, b, S, C, ws, more, win, holes))
    R44.split_small(small, fus, ("rivet_row_x", "rivet_row_z", "seam"))
    seals = new_part("details_seals", name="Window seals", detail=True)                       # a centimetre of black rubber: thousands of triangles that the far levels do not need
    seals.add(rims, "livery_side")                                                           # (and the edges of the skin that they cover)
    R44.split_small(shield, seals, ("gloss_black",))
    R44.split_small(panes, seals, ("seal_cabin",))
    return ops, [fus, shield, panes, small, seals]


def skin_lines(P, b, S, C, ws, more, win, holes):
    d, q, out = P.doors, P.glazing, Bag()
    doors = [poly(d.front, d.front_r), poly(d.rear, d.rear_r)]
    bag_ = poly(d.baggage, d.baggage_r)
    side_field = lambda o: b.metric(lambda R: o.sdf(R[:, 0], R[:, 2]))
    for sd in (1, -1):
        for o in doors:
            out.take(details.outline_seam(b, o, "side", sd, w=0.0044))
        for i, (x, z) in enumerate(d.hinges):                                                # each hinge under a small streamlined cover
            p, n = b.on_side(x, z, sd)
            out.add(details.mound(p, details.axes_of(n, (1.0, 0, 0)), 0.052, 0.013, 0.011, 2.0, 24, 5, 0.003), "livery_side")
        for x, z in d.handles:
            p, n = b.on_side(x, z, sd)
            out.take(details.handle(p, n, size=(0.115, 0.036), kind="flush", material="metal"))
        x0, x1 = F(d.gutter)                                                                 # the rain gutter along the roof edge, the lower divider of the sliding panes
        xs = np.linspace(x0, x1, 40)
        zz = 1.596 - 0.0610 * (xs - 1.90)
        e = [b.on_side(x, z, sd) for x, z in zip(xs, zz)]
        up = lambda n: u1(A([0, 0, 1.0]) - n[2] * n)
        G = A([[p - 0.004 * n, p + 0.010 * n + 0.001 * up(n), p + 0.012 * n + 0.006 * up(n), p - 0.004 * n + 0.013 * up(n)] for p, n in e])
        out.add(surface(G, False, A([0, sd, 0.4])), "livery_side").add(fan(G[0], (-1.0, 0, 0)), "livery_side").add(fan(G[-1], (1.0, 0, 0)), "livery_side")
        for x, z0, z1, k in ((1.725, 0.955, 1.235, -4.0), (2.530, 0.880, 1.170, -4.0)):
            t = np.linspace(0, 1, 12)
            uv = np.stack([x + 0.24 * (z1 - z0) * t, b.t_of(x + 0.24 * (z1 - z0) * t, z0 + (z1 - z0) * t, sd)], 1)
            out.add(details.strip_on(b, uv, 0.012, 0.0015), "metal")
    out.take(details.outline_seam(b, bag_, "side", -1, w=0.0044))
    lo, hi = bag_.lo, bag_.hi
    for x in (lo[0] + 0.028, hi[0] - 0.045):
        for z in (lo[1] + 0.10, hi[1] - 0.11):
            out.take(details.handle(*b.on_side(x, z, -1), size=(0.052, 0.026), kind="ring"))
    fields = [ws.g, *(o.g for o in (*more, *win)), *(side_field(o) for o in doors), *(o.g for o in holes)]
    bf = side_field(bag_)
    keep = R44.clear(b, [*fields, lambda R, uv: np.where(R[:, 1] < 0, bf(R, uv), 1.0)])
    x0, x1 = F(P.details.rows)
    out.take(R44.lines(b, x0, "seam", keep), R44.lines(b, x1, "seam", keep), R44.lines(b, b.x1 - 0.020, "seam", keep, seam=False))
    xs = np.linspace(1.0, 5.20, 320)
    for t, a, c in ((0.395, 1.05, 4.60), (0.445, 1.05, 4.60), (0.27, 3.12, 5.20), (0.20, 3.12, 5.20)):
        for sd in (1, -1):
            w = np.stack([xs, np.full_like(xs, t if sd > 0 else 1 - t)], 1)
            for run in keep(w[(xs > a) & (xs < c)]):
                out.take(details.rivets(b, run, axis="x"))
    # the painted post of the windshield carries a flat rib
    s = np.linspace(P.body.creases["crown"][0] + 0.012, float(q.top) - 0.01, 60)
    out.add(details.strip_on(b, np.stack([s, 0 * s], 1), 0.020, 0.004), "livery_side")
    # nose: the hinge line of the glareshield skin, fuel filler, battery vent, static ports
    x, z, r = F(d.fuel)
    out.take(details.fuel_cap(*b.on_side(x, z, 1), r=r, recess=0.010))
    x, z, w, h = F(d.vent)
    o = Outline.rrect(x + 0.02, z, 0.5 * w, 0.5 * h, 0.010)
    out.take(details.outline_seam(b, o, "side", -1))
    out.take(details.louvre(*b.on_side(x + 0.02, z, -1), (0, 0, 1.0), 4, (0.050, 0.006), 0.015, "vent_dark"))
    for sd in (1, -1):
        p, n = b.on_side(0.60, 0.905, sd)
        out.add(rev([(-0.002, 0.014), (0.0009, 0.014), (0.0014, 0.012), (0.0014, 0.0025), (0.0004, 0.0)], p, n, 24), "metal")
    return out


# ------------------------------------------------------------------------------------------------ shelf, pylon, engine cowl
def make_cowl(P, ctx, b, S, C):
    q = P.nacelle
    out, small = new_part("cowling"), new_part("details_cowl", detail=True)
    I, isl = pylon(P, C)
    xf, zf, deg = F(q.cowl_front)
    lap, ledge = float(q.lap), float(q.ledge)
    # the front edge of the engine cowl: raked beside the pylon, below the shelf's top a plain joint in one plane with the shelf's side
    edge = lambda R: np.maximum((R[:, 0] - xf - (R[:, 2] - zf) / np.tan(np.radians(deg))) * np.sin(np.radians(deg)), np.minimum(R[:, 0] - lap, ledge - R[:, 2]))
    # shelf: on the roof, under pylon and engine cowl
    m = S.skin(step=0.07, around=96)["skin"]
    f = S.metric(lambda R: np.minimum(b.implicit(R), np.maximum(C.implicit(R), 0.03 - edge(R))))
    m = cut(S.surf, refine(S.surf, m, [(f, 0.02)], levels=4), lambda R, uv: -(f(R, uv) + 0.005))[0]
    out.add(Mesh(m.V, m.F, m.N), "livery_side").add(Mesh(isl.V, isl.F, isl.N), "livery_side")
    # engine cowl: open in front (the air inlets beside the pylon), screened windows and louvres in its sides
    z0, z1 = F(q.window_z)
    path = details.smooth_path(A(q.stack, float), 7)
    r0, r1 = F(q.stack_r)
    r = np.interp(np.linspace(0, 1, len(path)), (0, 0.55, 1), (r0, r0, r1))
    fine = A([np.interp(np.linspace(0, len(path) - 1, 90), np.arange(len(path)), v) for v in path.T]).T
    wide = np.interp(np.linspace(0, len(path) - 1, 90), np.arange(len(path)), r)
    pipe = lambda R: (np.linalg.norm(np.stack([R[:, 0], np.abs(R[:, 1]), R[:, 2]], 1)[:, None] - fine[None], axis=2) - wide).min(1) - 0.0012        # > 0 outside the exhaust stacks, which widen toward their mouths
    ops = [Opening("front", C.metric(edge), 0.010), Opening("stack", C.metric(pipe), 0.010)]
    px, pz, pa, pc = F(q.port)
    dark = [o for s, k in (("R", 1), ("L", -1)) for o in (C.opening("slot_" + s, poly(q.slot, float(q.slot_r)), "side", k, h=0.010), C.opening("port_" + s, Outline.rrect(px, pz, pa, pc, 0.9 * pa), "side", k, h=0.008))]
    for i, (a, c) in enumerate(q.windows):
        dz = -0.018 * i
        ops += [C.opening(f"w{i}_{s}", Outline.rrect(0.5 * (a + c), 0.5 * (z0 + z1) + dz, 0.5 * (c - a), 0.5 * (z1 - z0), 0.022), "side", k, h=0.012) for s, k in (("R", 1), ("L", -1))]
    pcs = C.skin([*ops, *dark], step=0.08, around=112)
    g = C.metric(b.implicit)
    keep = lambda m: cut(C.surf, refine(C.surf, m, [(g, 0.02)], levels=4), lambda R, uv: -(g(R, uv) + 0.005))[0] if m is not None else None
    m = keep(pcs["skin"])
    holes = [pcs[o.name] for o in (*ops[2:], *dark)]                                          # shallow round the windows and slots, deeper at the lips of the inlets: nothing stands through their dark lining
    rims, edge_ = R44.window_rims(wall(m, 0.0085), holes)[0], R44.window_rims(wall(m, 0.013), holes)[1]
    out.add(Mesh(m.V, m.F, m.N), "livery_side").add(rims, "livery_side").add(edge_, "livery_side").add(C.cap(1), "livery_side")
    for o in ops[2:]:
        w = keep(pcs[o.name])
        if w is not None:
            out.add(C.surf.finish(w, -0.007), "composite")                                       # the screen as one quiet field: its wires are finer than a pixel at every distance (the skin's own edge is the wall of the hole)
    for o in dark:                                                                           # the slot behind the lip and the small port behind it
        w = keep(pcs[o.name])
        out.add(C.surf.finish(w, -0.0070), "inlet_dark")
    n = 40                                                                                   # a dark wall across the inlets, 17 cm in
    uv = np.stack([np.full(n, 3.062), np.linspace(-0.25, 0.25, n)], 1)
    ring = C.surf.P(uv) - 0.011 * C.surf.N(uv)
    out.add(planar_cap(ring, (-1.0, 0, 0)), "inlet_dark")
    t = np.linspace(-0.25, 0.25, 121)                                                        # and the dark inside of the lip, as finely divided as the lip's edge: a coarser arch leaves slits beside it
    xr = np.full(121, xf)
    for _ in range(4):
        xr = xf + 0.012 + (zf - C.section(xr, t)[:, 2]) / np.tan(np.radians(180 - deg))
    G = A([C.section(x, t) - 0.011 * C.surf.N(np.stack([x, t], 1)) for x in (xr, 0.5 * (xr + 3.066), np.full(121, 3.066))])
    out.add(inward(G), "inlet_dark")
    # seams of the cowl doors
    keepS, keepC = R44.clear(S, [f], 0.004), R44.clear(C, [g, *((lambda R, uv, h=o.g: h(R, uv)) for o in [*ops, *dark])], 0.012)
    for x in (3.214, 4.300):
        out.take(R44.lines(C, x, "seam", keepC, rivet=x > 4))
    xs = np.linspace(3.219, 4.295, 120)
    for sd in (1, -1):
        w = np.stack([xs, C.t_of(xs, 1.985 - 0.115 * (xs - 3.22), sd)], 1)
        for run in keepC(w):
            out.take(details.seam(C, run))
        w = np.stack([np.linspace(1.75, 2.74, 60), np.full(60, 0.17 if sd > 0 else 0.83)], 1)
        for run in keepS(w):
            out.take(details.rivets(S, run, axis="x"))
        x, z = F(q.louvre)
        p, nn = C.on_side(x, z, sd)
        out.take(details.louvre(p, nn, (1.0, 0, 0), 3, (0.150, 0.022), 0.045, "vent_dark", None))
    t = np.linspace(-0.5, 0.5, 161)
    w = np.stack([np.full(161, lap - 0.003), t], 1)
    w = w[S.surf.P(w)[:, 2] < ledge - 0.004]
    for run in keepS(w):
        out.take(details.seam(S, run))
    for x in (2.56, 2.74):                                                                   # latches of the pylon doors
        for sd in (1, -1):
            uv = details.drop(I, A([[x, sd * 0.33, 1.99]]))
            small.take(details.handle(I.P(uv)[0], I.N(uv)[0], size=(0.045, 0.020), kind="ring"))
    # exhaust stacks: elbows that lean out and aft, dark inside, on collars
    ex = new_part("exhaust")
    T, f = details._transport(path)
    t = np.linspace(0, 2 * np.pi, 32, endpoint=False)
    er = np.cos(t)[None, :, None] * f[:, None] + np.sin(t)[None, :, None] * np.cross(T, f)[:, None]
    O, I_ = path[:, None] + r[:, None, None] * er, path[3:, None] + (r[3:, None, None] - 0.004) * er[3:]
    E = Bag([(details._grid(O, er), "exhaust"), (details._grid(I_[::-1], -er[3:][::-1]), "exhaust_soot"),
             (details._grid(A([O[-1], 0.5 * (O[-1] + I_[-1]) + 0.002 * T[-1], I_[-1]]), np.broadcast_to(T[-1], (3, 32, 3))), "exhaust")])        # pipe, its inside, its rim
    i = 7                                                                                    # closed inside, clear of the skin of the cowl
    d = u1(path[i + 1] - path[i - 1])
    E.add(fan(path[i] + (r[i] - 0.003) * circle(d, 28), d), "exhaust_soot")
    ex.take(E, E.mirrored())
    k = int(np.argmin(np.abs([float(C.implicit(p[None])[0]) for p in path])))                # it comes out of a smooth swelling of the cowl
    x, t = details.drop(C, path[k][None])[0]
    for m in R44.Swelling(C, [(x, 0.115, 0.150, t, 0.037, 0.036)]).skins(cut_out=pipe):
        ex.add(m, "livery_side")
    return [out, ex, small], I


def circle(n, k):
    """k unit vectors round n."""
    a, b = details.ring_axes(n)
    t = np.linspace(0, 2 * np.pi, k, endpoint=False)
    return np.cos(t)[:, None] * a + np.sin(t)[:, None] * b


def inward(G):
    """A grid of points round a duct as a surface seen from inside."""
    c = G.reshape(-1, 3).mean(0) - [0, 0, 0.3]
    m = surface(G, False, ("from", c))
    return m.flipped()


# ------------------------------------------------------------------------------------------------ boom, fins, stabiliser
def sheet_fin(outline, y, up, t, tip, spar=(0.30, 0.72), apart=0.004):
    """types/r44 sheet_fin for outlines with round corners: rows of points at least `apart` metres from each other (closer ones fold when the packer welds them).  -> (Bag, Sheet)"""
    Q = A(outline, float)
    S = tail.Sheet(np.stack([Q[:, 0], up * Q[:, 1]], 1), (0.0, y, 0.0), (0, 0, float(up)), (0, 1.0, 0), t, tip=tip)
    want = np.unique(np.clip(np.r_[np.linspace(S.s0, S.s1 - S.tip, grid_count(11, 6)), S.s1 - S.tip * (1 - np.sin(np.linspace(0, np.pi / 2, grid_count(7, 4)))), up * Q[:, 1]], S.s0, S.s1))
    rows = [S.s1]
    for v in want[::-1]:
        if rows[-1] - v > (apart if S.s1 - v > 0.004 else 0.0015):
            rows.append(v)
    rows[-1] = S.s0
    w = np.linspace(-1, 1, 41)
    b = Bag([(R44.capped(S.surf, S.surf.grid(A(rows[::-1]), w), w, S.s0, (0, 0, -float(up))), "livery_side")])
    for x in spar:
        for sg in (1, -1):
            s = np.linspace(S.s0 + 0.03, S.s1 - 0.03, 40)
            b.take(details.rivets(S, np.stack([s, np.full(40, sg * np.sqrt(x))], 1), axis="z"))
    return b, S


def make_boom(P, ctx, b, C, B, K, G):
    q = P.tail
    out, small = new_part("boom"), new_part("details_boom", detail=True)
    m = B.skin(step=0.20, around=64, x0=b.x1 - 0.012)["skin"]                                 # it starts just inside the end of the pod: farther in it would stand through the pod's skin
    out.add(m, "livery_side").add(B.cap(1), "livery_side")
    t = np.arange(96) / 96                                                                   # the pod's end is closed round the boom: no slit to look into; the plate stands 1 mm out over the edge of the skin
    uv = np.stack([np.full(96, b.x1 - 1e-4), t], 1)
    rim = (b.surf.P(uv) + 0.001 * b.surf.N(uv)) * [0, 1, 1] + [b.x1 + 0.0003, 0, 0]
    under = b.surf.P(uv - [0.006, 0]) - 0.0015 * b.surf.N(uv - [0.006, 0])                    # its edge is bevelled forward, down under the skin
    ring = np.stack([np.vstack([under, under[:1]]), np.vstack([rim, rim[:1]])])
    out.add(planar_cap(rim, (1.0, 0, 0)), "livery_side").add(surface(ring, False, ("from", A([b.x1, 0, 1.40]))), "livery_side")
    k = K.metric(lambda R: np.minimum(np.minimum(B.implicit(R), C.implicit(R + [0.10, 0, 0])), b.implicit(R)))
    m = K.skin(step=0.20, around=40)["skin"]                                                 # (it runs on 10 cm under the end of the cowl: cut off at the end itself it left a slit)
    m = cut(K.surf, refine(K.surf, m, [(k, 0.02)], levels=3), lambda R, uv: -(k(R, uv) + 0.004))[0]
    out.add(Mesh(m.V, m.F, m.N), "livery_side")
    m = G.skin(step=0.05, around=56)["skin"]
    f = G.metric(lambda R: np.minimum(B.implicit(R), K.implicit(R)))
    m = cut(G.surf, refine(G.surf, m, [(f, 0.02)], levels=3), lambda R, uv: -(f(R, uv) + 0.004))[0]
    out.add(Mesh(m.V, m.F, m.N), "livery_side")
    keep = R44.clear(B, [lambda R, uv: B.metric(K.implicit)(R, uv), B.metric(b.implicit)], 0.008)
    for x in F(q.frames):
        out.take(R44.lines(B, x, "seam", keep))
        t = np.linspace(-0.22, 0.22, 25)
        out.take(details.seam(K, np.stack([np.full(25, x), t], 1)))
    xs = np.linspace(5.30, 8.42, 200)
    for t in (0.17, 0.33, 0.67, 0.83):
        for run in keep(np.stack([xs, np.full_like(xs, t)], 1)):
            out.take(details.rivets(B, run, axis="x"))
    # fins on the starboard side of the cone, one above, one below
    y, t = float(q.y_fin), float(q.t_fin)
    up, U = sheet_fin(poly(q.upper, F(q.upper_r)).pts, y, 1, t, float(q.fin_tip))
    lo, L_ = sheet_fin(poly(q.lower, F(q.lower_r)).pts, y, -1, t, float(q.fin_tip))
    turn = rotation_about((0, 0, 1.0), -np.radians(float(q.fin_cant)), (8.80, y, 0))         # the printed 4 deg: the leading edge toward starboard, so that the lift in cruise pulls the tail as the tail rotor does
    fin, low = new_part("fin").take(up.moved(turn)), new_part("ventral_fin").take(lo.moved(turn))
    fin.add(rbox([8.69, 0.5 * y, 1.50], (0.32, y, 0.08), 0.03, None, 1), "livery_side")          # their fitting, hidden between cone and fin
    # stabiliser through the boom, an inverted section, lens-shaped plates on its tips
    x, half, c = F(q.stab)
    z = float(q.stab_z)
    H = tail.Sheet([(x, 0.02), (x + c, 0.02), (x + c, half), (x, half)], (0, 0, z), (0, 1.0, 0), (0, 0, 1.0), float(q.stab_t) * c, tip=0.012)
    m = H.grid(0.25, 49)
    s = Bag([(m, "livery_plan")])
    s.add(plate(lens(*F(q.end_plate)), (x + 0.5 * c, half + 0.002, z), (1.0, 0, 0), (0, 0, 1.0), 0.005, edge=0.001), "livery_plan")
    for xx in (0.25, 0.65):
        for sg in (1, -1):
            v = np.linspace(0.18, half - 0.03, 40)
            s.take(details.rivets(H, np.stack([v, np.full(40, sg * np.sqrt(xx))], 1), axis="y"))
    s.take(details.nav_lamp((x + 0.10, half + 0.006, z), (0, 1.0, 0), "navR", r=0.016, h=0.026, src="[obs] position lamps are fitted; [inf] on the tips of the stabiliser"))
    stab = new_part("stabilizer").take(s, s.mirrored())
    # tail skid: a thin tube off the lower fin, its end turned up
    skid = new_part("details_guard")
    pts = [turn_point(turn, (px, y, pz)) for px, pz in q.stinger]
    skid.add(tube(details.bent_path(pts, 0.10, 5), float(q.stinger_r), None, "round"), "metal_dark")
    skid.add(rbox(turn_point(turn, (9.05, y, 0.560)), (0.12, 0.044, 0.030), 0.010, None, 1), "livery_side")
    x, z = F(P.lamps.beacon)
    p = turn_point(turn, (x, y, z - 0.012))
    fin.add(rev([(-0.02, 0.020), (0.020, 0.020), (0.026, 0.017)], p, (0, 0, 1.0), 24), "livery_side")
    fin.take(details.beacon(p + [0, 0, 0.022], (0, 0, 1.0), "beaconTop", r=0.020, h=0.060, src="[obs] on the fin tip; [inf] place, colour"))
    x, z = F(P.lamps.tail)
    fin.take(details.nav_lamp((x - 0.012, 0.0, z), (1.0, 0, 0), "tail", r=0.015, h=0.024, src="[obs] a white tail lamp is fitted; [inf] at the end of the gearbox cone"))
    p, n = B.on_belly(F(P.details.belly)[0], 0.0)
    small.take(details.antenna_whip(p, n, L=float(P.details.belly[1]), rake=38.0, r=0.0030, material="black"))
    P.__dict__["_fins"] = (U, L_, H)
    return [out, fin, low, stab, skid, small]


def lens(length, height, n=9):
    """Outline of a plate between two flat arcs, its ends a little blunt."""
    u = np.linspace(-1, 1, n)
    a = np.stack([0.5 * length * u, 0.5 * height * (0.10 + 0.90 * (1 - u * u))], 1)
    return np.vstack([a, -a])


def turn_point(M, p):
    return M[:3, :3] @ A(p, float) + M[:3, 3]


# ------------------------------------------------------------------------------------------------ rotor
def make_rotor(P, ctx):
    from lib.rotor import _blade, _frame, _tilt
    q = P.rotor
    H, R = A(q.hub, float), 0.5 * float(q.dia)
    X, Y, Z = np.eye(3)
    r_, zd = float(q.mast_r), 2.158 - float(q.hub[2])                                         # mast radius, the pylon's deck seen from the hub
    head = new_part("rotor_main", pivot("rotor", H, Z, role="main", ratio=1.0, rpm=q.rpm, blades=q.blades), info={"diameter": "10.16 m [obs]"})
    top = float(q.hub_top)
    head.add(rod(H + (zd + 0.02) * Z, H + 0.02 * Z, r_), "metal")
    # trunnion and yoke: the block round the mast with its teeter bearings, the flat yoke that runs out into the grips
    head.add(rbox(H + 0.004 * Z, (0.150, 0.150, 0.090), 0.022, None, 2), "blade_white")
    head.add(rod(H - 0.122 * Y, H + 0.122 * Y, 0.034), "blade_white").add(rod(H - 0.130 * Y, H + 0.130 * Y, 0.022), "steel_dark")
    head.add(rev([(0.045, 0.0), (0.045, 0.052), (0.052, 0.054), (top - 0.010, 0.040), (top, 0.034), (top, 0.0)][1:], H, Z, 28), "steel_dark")
    for a in (0.0, 90.0):                                                                    # the lobes of the mast nut
        d = A([np.cos(np.radians(45 + a)), np.sin(np.radians(45 + a)), 0])
        head.add(rod(H + (top - 0.014) * Z - 0.058 * d, H + (top - 0.014) * Z + 0.058 * d, 0.0105), "steel_dark")
    # at the deck: the rotating ring of the swashplate, its drive collar and scissors
    head.add(rev([(zd + 0.012, r_), (zd + 0.012, 0.100), (zd + 0.020, 0.108), (zd + 0.034, 0.108), (zd + 0.042, 0.098), (zd + 0.042, r_)], H, Z, 40), "metal_dark")
    head.add(rev([(zd + 0.060, r_), (zd + 0.060, 0.062), (zd + 0.100, 0.062), (zd + 0.108, 0.054), (zd + 0.108, r_)], H, Z, 32), "steel_dark")
    for s in (1, -1):
        a0, k, a1 = H + (zd + 0.034) * Z + s * 0.090 * X, H + (zd + 0.075) * Z + s * 0.128 * X, H + (zd + 0.088) * Z + s * 0.055 * X
        head.add(arm([a0, k], [[0.014, 0.007]] * 2, fore=Y, n=10), "steel_dark").add(arm([k, a1], [[0.014, 0.007]] * 2, fore=Y, n=10), "steel_dark").add(rod(k - 0.020 * Y, k + 0.020 * Y, 0.009), "steel")
    # one arm in blade axes: x out, y to the leading edge, z up
    g0, g1, g2, bolt = F(q.grip)
    w = 0.054
    grip = Bag([(rev([(g0 - 0.02, 0.0), (g0 - 0.02, 0.050), (g0, 0.050), (g0 + 0.004, w + 0.012), (g0 + 0.024, w + 0.012), (g0 + 0.028, w), (g1 - 0.06, w), (g1, 0.9 * w), (g1, 0.0)], (0, 0, 0), (1, 0, 0), 36), "blade_white")])
    grip.add(arm([[0.02, 0, 0], [g0 + 0.01, 0, 0]], [[0.060, 0.030], [0.044, 0.030]], fore=(0, 1, 0), e=3.0), "blade_white")
    for s in (1, -1):                                                                        # the two tongues of the fork
        o = Outline.poly([(g1 - 0.05, -0.052), (g2 - 0.10, -0.066), (g2, -0.050), (g2, 0.050), (g2 - 0.10, 0.066), (g1 - 0.05, 0.052)], (0.01, 0.05, 0.045, 0.045, 0.05, 0.01), 5).pts
        grip.add(plate(o, (0, 0, s * 0.036), (1, 0, 0), (0, 1, 0), 0.017, edge=0.003), "blade_white")
        grip.add(rev([(0, 0.036), (0.016, 0.034), (0.024, 0.022), (0.030, 0.014), (0.030, 0)], (bolt, 0, s * 0.0445), (0, 0, s), 24), "steel_dark" if s < 0 else "blade_grey")
    grip.add(arm([[g1 - 0.075, 0, 0], [g1 - 0.02, 0, 0]], [[0.050, 0.044], [0.054, 0.044]], fore=(0, 1, 0), e=4.0), "blade_white")
    grip.add(rod([g1 + 0.055, -0.046, 0.0], [bolt + 0.115, -0.108, 0.0], 0.0125), "metal").add(rod([g1 + 0.055, -0.046, -0.030], [g1 + 0.055, -0.046, 0.030], 0.013), "steel_dark")             # drag brace
    grip.add(rbox([0.185, 0, w + 0.004], (0.060, 0.030, 0.012), 0.005, None, 1), "blade_grey")
    hx, hy, zl = 0.010, float(q.link), zd + 0.028                                            # pitch horn and link, square to the blade beside the mast
    grip.add(arm([[g0 + 0.055, w - 0.010, -0.006], [0.105, 0.120, -0.010], [hx, hy, -0.014]], [[0.030, 0.014], [0.022, 0.013], [0.017, 0.014]], fore=(1, 0, 0), n=16), "blade_white")
    link = Bag([(rod([hx, hy, -0.055], [hx, hy - 0.012, zl + 0.075], 0.0115, n=16), "blade_white"), (rod([hx, hy, -0.060], [hx, hy, -0.020], 0.0075, n=12), "steel"), (rod([hx, hy - 0.012, zl + 0.02], [hx, hy - 0.012, zl + 0.085], 0.0075, n=12), "steel"),
                (rod([hx - 0.016, hy, -0.018], [hx + 0.016, hy, -0.018], 0.014, n=14), "steel_dark"), (rod([hx - 0.014, hy - 0.012, zl + 0.012], [hx + 0.014, hy - 0.012, zl + 0.012], 0.013, n=14), "steel_dark"),
                (arm([[0.0, 0.080, zl], [hx, hy - 0.012, zl]], [[0.018, 0.010], [0.013, 0.009]], fore=(1, 0, 0), n=12), "metal_dark")])
    ch, tw, root = float(q.chord_built), float(q.twist), float(q.root)
    ang = lambda x: 4.0 + tw * (np.asarray(x) - 0.75)
    droop = float(q.droop)
    sag = 0.5 * np.tan(np.radians(droop)) * R
    bl = _blade(R, root, lambda x: np.full(np.shape(x), ch), ang, naca4c(0, 0, float(q.section)), "square", (), "blade_white", "blade_black", None, sag=sag, tab=(0.80, 0.36, 0.030), n=14, rows=22, taper=F(q.taper), root_t=1.2)
    a0, plates = np.radians(float(ang(root / R))), Bag()
    for s in (1, -1):                                                                        # doubler plates bonded on the root, a hole for the blade bolt
        o = [(0.0, -0.045), (0.26, -0.050), (0.42, -0.030), (0.52, -0.008), (0.42, 0.014), (0.26, 0.028), (0.0, 0.035)]
        plates.add(plate(Outline.poly(o, 0.02, 4).pts, (root + 0.01, 0.0, s * 0.0188), (1, 0, 0), (0, np.cos(a0), np.sin(a0)), 0.005), "blade_grey" if s > 0 else "blade_white")
    inner = Bag([(m, mt) for m, mt in grip.meshes if mt == "blade_white" and m.V[:, 0].max() < g1 + 0.001])          # the cuffs and pitch horns belong to the hub, which stays drawn when the blades blur
    grip.meshes[:] = [(m, mt) for m, mt in grip.meshes if not (mt == "blade_white" and m.V[:, 0].max() < g1 + 0.001)]
    grip, bolts = R44.loose(grip, ("steel", "steel_dark", "metal"))
    bolts.take(plates)
    out = [head]
    lin = _tilt(np.degrees(np.arctan(0.5 * np.tan(np.radians(droop)))), 0.0)
    for k in range(int(q.blades)):
        r = [-X, X][k]
        M = _frame(H, r, Z)
        head.take(link.moved(M), inner.moved(lin).moved(M))
        out.append(new_part(f"rblade_{k + 1}", pivot("blade_flap", H, np.cross(Z, r), droop=q.droop, cone=q.cone)).take(Bag().take(bl.moved(lin), grip.moved(lin)).moved(M)))
        out.append(new_part(f"details_grip_{k + 1}", parent=f"rblade_{k + 1}", detail=True).take(bolts.moved(lin).moved(M)))
    nuts = new_part("details_head", parent="rotor_main", detail=True)
    R44.split_small(head, nuts, ("steel", "steel_dark", "metal_dark"))
    # what does not turn: collar on the deck, two control levers beside the mast
    mast, levers = new_part("mast"), new_part("details_mast", detail=True)
    d = A([H[0], 0, 2.153])
    mast.add(rev([(-0.02, 0.150), (0.004, 0.150), (0.010, 0.142), (0.010, 0.120), (0.022, 0.112), (0.024, r_ + 0.004), (0.0, r_ + 0.004)], d, Z, 44), "metal_dark")
    for a in (35.0, 145.0, 270.0):
        e = A([np.cos(np.radians(a)), np.sin(np.radians(a)), 0])
        levers.add(rod(d + 0.128 * e - [0, 0, 0.02], d + 0.105 * e + [0, 0, 0.040], 0.010), "steel_dark").add(rbox(d + 0.128 * e + [0, 0, 0.012], (0.034, 0.034, 0.022), 0.006, None, 1), "metal_dark")
    return out + [nuts, mast, levers] + make_tail_rotor(P)


def make_tail_rotor(P):
    from lib.rotor import _blade, _frame
    q = P.rotor
    H, R = A(q.tail_hub, float), float(np.sqrt((0.5 * float(q.tail_dia)) ** 2 - (0.70 * 0.129) ** 2))       # (the diameter is that of the corner of the square tip)
    e = F(q.tail_bands)
    bands = [(e[i], e[i + 1], "blade_black") for i in (0, 2, 4)]
    g = new_part("rotor_tail", pivot("rotor", H, (0, 1.0, 0), role="tail", ratio=q.ratio, rpm=float(q.rpm * q.ratio), blades=q.blades))
    a = np.radians(float(q.tail_azimuth))
    q0, ax, root, c = A([np.sin(a), 0, np.cos(a)]), A([0, 1.0, 0]), float(q.tail_root), 0.129
    b = _blade(R, root, lambda x: np.full(np.shape(x), c), lambda x: 5.0 + 0.0 * np.asarray(x), naca4c(0, 0, 0.12), "square", bands, bands, "blade_white", axis_at=0.30, n=18, rows=9, root_t=1.0, taper=(0.090, 0.55, 0.026), le_strip="blade_black")
    b.add(rev([(0.045, 0.0), (0.045, 0.021), (0.080, 0.024), (0.120, 0.024), (root + 0.01, 0.020), (root + 0.01, 0)], (0, 0, 0), (1, 0, 0), 20), "metal")
    for z in (1, -1):
        b.add(plate(details.rrect_pts(0.050, 0.020, 0.012), (root + 0.030, 0, z * 0.015), (1, 0, 0), (0, 1, 0), 0.005), "steel").add(hex_nut([root + 0.052, 0.0, z * 0.0175], (0, 0, z), 0.009, 0.008), "steel_dark").add(hex_nut([root + 0.014, 0.0, z * 0.0175], (0, 0, z), 0.009, 0.008), "steel_dark")
    b.add(arm([[0.100, 0.015, 0.0], [0.090, 0.055, 0.004], [0.060, 0.066, 0.008]], [[0.014, 0.008], [0.011, 0.007], [0.009, 0.007]], fore=(1, 0, 0), n=12), "steel")
    b.add(rod([0.060, 0.066, 0.008], [0.030, 0.048, 0.075], 0.0052, n=10), "steel").add(rod([0.060, 0.066, -0.004], [0.060, 0.066, 0.020], 0.009, n=10), "steel_dark")
    for k in (0, 1):
        g.take(b.moved(_frame(H, q0 * (1 - 2 * k), ax)))
    e2 = np.cross(ax, q0)
    g.add(rbox(H, (0.110, 0.052, 0.050), 0.014, np.stack([q0, e2, ax], 1), 1), "metal").add(rod(H - 0.050 * e2, H + 0.050 * e2, 0.013), "steel_dark")
    g.add(rod(H - 0.045 * ax, H + 0.20 * ax, 0.017), "steel").add(hex_nut(H - 0.045 * ax, -ax, 0.021, 0.012), "steel_dark").add(rev([(-0.0015, 0.0), (-0.0015, 0.0245), (0.0, 0.0245), (0.0, 0.0)], H - 0.045 * ax, -ax, 18), "steel_dark")
    g.add(rev([(0.0, 0.0), (0.0, 0.034), (0.010, 0.048), (0.022, 0.048), (0.032, 0.022), (0.032, 0.0)], H + 0.060 * ax, ax), "metal_dark").add(arm([H + 0.074 * ax - 0.048 * q0 - 0.036 * e2, H + 0.074 * ax + 0.048 * q0 + 0.036 * e2], [[0.012, 0.007]] * 2, fore=ax, n=12), "metal_dark")
    nuts = new_part("details_tail_rotor", parent="rotor_tail", detail=True)
    R44.split_small(g, nuts, ("steel", "steel_dark", "metal_dark"))
    gb, studs = new_part("details_gearbox"), new_part("details_gearbox_studs", detail=True)
    c = A([H[0], H[1] + 0.115, H[2]])
    gb.add(rev([(0.0, 0.0), (0.0, 0.040), (0.030, 0.046), (0.070, 0.070), (0.085, 0.082), (0.110, 0.082), (0.110, 0.0)], c, ax, 20), "metal")
    studs.add(bolt_circle(c + 0.084 * ax, -ax, 0.0, 0.074, 8, 0.006, 0.006), "steel_dark")
    return [g, nuts, gb, studs]


# ------------------------------------------------------------------------------------------------ skids
def bow_leg(P, b, x, n=15):
    """Starboard half of a cross tube at station x: level through the belly, then a part of an ellipse that stands `steep` degrees from the horizontal on the skid tube -> (n, 3) from the belly down"""
    q = P.skids
    ya, yt, r = float(q.y_body), 0.5 * float(q.track), float(q.tube)
    za, zf = float(b.on_belly(x, ya)[0][2]) + 0.02, 1.75 * r + skids.SHOE
    c = 1.0 / (np.tan(np.radians(float(q.steep))) * (yt - ya) / (za - zf) - 1.0)               # cosine of the ellipse's end angle, from the slope there
    t = np.linspace(0, np.arccos(c), n)
    return np.stack([np.full(n, x), ya + (yt - ya) * np.sin(t) / np.sqrt(1 - c * c), za - (za - zf) * (1 - np.cos(t)) / (1 - c)], 1)


def make_skids(P, ctx, b):
    q = P.skids
    x0, x1 = F(q.flat)
    ya, yt, r, cr = float(q.y_body), 0.5 * float(q.track), float(q.tube), float(q.cross_r)
    legs = [bow_leg(P, b, x) for x in F(q.cross)]
    end = [(l_[-4] - l_[-1]) for l_ in legs]
    ye, za = [yt + e[1] / e[2] * 0.40 for e in end], [r + skids.SHOE + 0.75 * r + 0.40] * 2                # the collars of skid_set follow the lower end of the leg, which is the same on both
    ya = ye[0]
    out = skids.skid_set(float(q.track), x1 - x0, F(q.cross), float(q.tube), x0, shoe=0.9, z_attach=za, y_attach=ya, cross_r=float(q.cross_r), toe=F(q.toe), heel=(0.0, 0.0), struts="arch",
                         material="livery_side", cross_material="livery_side", lugs=(2.55,))
    out.meshes[:] = [(m, mt) for m, mt in out.meshes if np.ptp(m.V[:, 1]) < 1.2]               # (its own cross tubes are arcs of 50 degrees; these end steep)
    for l_ in legs:
        dy = np.linspace(0.16, 0.0, 6)[:-1]                                                  # inside its fairing each leg turns up into the hull: a level tube right across would graze the skin of the belly
        into = l_[0] + np.stack([0 * dy, -dy, 2.4 * dy * dy], 1)
        for s in (1, -1):
            out.add(tube(np.vstack([into, l_]) * [1, s, 1], cr, None, None), "livery_side")
    small = new_part("details_skids", detail=True)
    R44.split_small(out, small, ("metal_dark",))
    tiny = lambda m, mt: mt == "livery_side" and np.ptp(m.V, axis=0).max() < 0.25             # saddles and collars
    small.take(Bag([(m, mt) for m, mt in out.meshes if tiny(m, mt)]))
    out.meshes[:] = [(m, mt) for m, mt in out.meshes if not tiny(m, mt)]
    hs = skids.SHOE + 0.20 * r + 0.0015                                                      # the shoes a little thicker, so that their upper edges end in the tube
    out.meshes[:] = [(Mesh(m.V * [1, 1, hs / m.V[:, 2].max()], m.F, m.N), mt) if mt == "steel_dark" and m.V[:, 2].max() < 0.012 else (m, mt) for m, mt in out.meshes]
    for x, z in zip(F(q.cross), za):                                                         # the collars where the cross tubes stand on the skids get a floor
        for s in (1, -1):
            foot = A([x, s * yt, r + skids.SHOE + 0.75 * r])
            u = u1(A([x, s * ya, z]) - foot)
            small.add(fan(foot - 0.03 * u + 1.45 * cr * circle(u, 28), -u), "livery_side").add(rev([(0.0752, 1.03 * cr), (0.0752, 0.96 * cr)], foot - 0.03 * u, u), "livery_side")
    # fairings where the cross tubes leave the belly
    sw = ctx.swell = R44.Swelling(b, [(float(x), 0.16, 0.34, 0.420, 0.046, float(P.details.strut_fairing)) for x in q.cross])
    for m in sw.skins():
        out.add(m, "livery_side")
    return [out, small]


# ------------------------------------------------------------------------------------------------ cabin
def two_tone(bag, z):
    """Headrests (everything of the seat's leather above height z) in the light leather."""
    return Bag([(m, "leather" if mt == "leather_dark" and m.V[:, 2].min() > z - 0.02 else mt) for m, mt in bag.meshes])


def piping(p, w, back_h, base, recline, L):
    """Light piping up both sides and across the shoulders of a seat back (lib/interior.seat with the same numbers).  -> Bag"""
    a = np.radians(recline)
    R = A([[np.cos(a), 0, np.sin(a)], [0, 1.0, 0], [-np.sin(a), 0, np.cos(a)]])
    q = A(p, float) + [L - 0.02, 0, base + 0.065]
    front = lambda h: -0.074 - 0.018 * np.sin(np.pi * np.clip(h / back_h / 0.55, 0, 1)) + 0.020 * (h / back_h) ** 2
    y, h1 = 0.33 * w, 0.84 * back_h
    pts = [(front(h), -y, h) for h in np.linspace(0.10, h1, 8)] + [(front(h1), v, h1) for v in (-0.5 * y, 0.0, 0.5 * y)] + [(front(h), y, h) for h in np.linspace(h1, 0.10, 8)]
    return Bag([(tube(A([q + R @ A(v) for v in pts]), 0.0060, 6, None), "leather")])


def hood(xs, half, top, low):
    """Cover over the instrument panel: one round shell, closed in front, drawn in toward the pedestal below, its rear edge rolled under.  xs = (front, rear edge) -> Mesh"""
    x0, x1 = xs
    e = 2 / 3.2
    phi = np.linspace(0, np.pi, 41)
    cy, sz = np.sign(np.cos(phi)) * np.abs(np.cos(phi)) ** e, np.sin(phi) ** e
    rows = [(x1 - (x1 - x0) * np.cos(u) ** 0.80, np.sin(u) ** 0.80, 0.0) for u in np.linspace(0.0, 0.5 * np.pi, 15)] + [(x1 + 0.004, 1.0, 0.003), (x1 + 0.005, 1.0, 0.008), (x1 + 0.001, 1.0, 0.012), (x1 - 0.045, 1.0, 0.014)]
    G = []
    for x, s, d in rows:
        z = low + (top - low) * (0.55 + 0.45 * s) * (s > 0) * sz * min(1.0, 3 * s) - d * sz
        f = np.clip((z - low) / (0.42 * (top - low)), 0, 1)
        G.append(np.stack([np.full(len(phi), x), (half * s - d) * cy * (0.56 + 0.44 * f * f * (3 - 2 * f)), z], 1))
    return surface(A(G), False, ("from", A([x1, 0, 0.5 * (top + low)])))


def make_cabin(P, ctx, b, panes):
    q = P.interior
    z = float(q.floor)
    ck, st, lin = new_part("cockpit_interior"), new_part("cabin_seats", qty=3), new_part("cabin_lining")
    sticks = new_part("details_controls", name="Flight controls", detail=True)                # (dark sticks behind glass: only in the near levels)
    w, h, base = F(q.seat)
    x, y = F(q.front)
    for s in (-1, 1):
        ck.take(two_tone(interior.seat((x, s * y, z), w=w, back_h=h, recline=8.0, headrest=True, base=base, L=0.47, harness=False, material="leather_dark"), z + base + h), R44.belt((x, s * y, z), s, w, h, base))
        ck.take(piping((x, s * y, z), w, h, base, 8.0, 0.47))
        sticks.take(interior.cyclic((x - 0.12, s * y, z), h=0.50, kind="single"), interior.collective((x + 0.22, s * y - 0.27, z + 0.18), L=0.40, angle=14.0))
        for dy in (-0.085, 0.085):
            p = A([0.640, s * 0.27 + dy, z + 0.12])
            ck.add(rod(p, p + [-0.07, 0, -0.10], 0.008), "metal_dark").add(rbox(p, (0.018, 0.080, 0.070), 0.008, None, 1), "steel_dark")
    xb, zb, wb = F(q.bench)
    st.take(interior.bench((xb, 0.0, zb), w=wb - 0.10, back_h=0.54, places=3, recline=12.0, base=0.13, L=0.46, material="leather_dark"))
    st.meshes[:] = two_tone(Bag(st.meshes), zb + 0.13 + 0.54).meshes
    # instrument panel under its hood on a pedestal that runs back between the seats
    xp, zt, wp, hp = F(q.panel)
    ck.take(interior.panel(b, xp, zt - 0.275, zt - 0.040, width=wp - 0.03, lean=10.0, gauges=[(yy, zz, 0.040) for zz in (zt - 0.105, zt - 0.205) for yy in (-0.205, -0.105, -0.005, 0.095, 0.195)]))
    ck.add(plate([(-0.250, -0.265), (0.250, -0.265), (0.160, -hp), (-0.160, -hp)], (xp + 0.004, 0, zt), (0, 1.0, 0), (0, 0, 1.0), 0.008), "panel_dark")
    ck.add(hood((0.645, xp + 0.045), 0.5 * wp + 0.015, zt, zt - hp), "leather_glareshield")
    x0, x1, hw = F(q.pedestal)
    ck.add(rbox([0.5 * (x0 + x1) + 0.08, 0, z + 0.16], (x1 - x0 + 0.12, 2 * hw, 0.34), 0.03, None, 1), "panel_dark").add(rbox([1.25, 0, z + 0.12], (0.60, 0.17, 0.24), 0.03, None, 1), "panel_dark")
    xc, hx, hy = F(q.column)                                                                 # the control column box between the front seat backs, up to the roof
    top = float(b.on_top(xc + hx, 0.0)[0][2]) - float(q.roof) - 0.004
    lin.add(rbox([xc, 0, 0.5 * (z + top)], (2 * hx, 2 * hy, top - z), 0.022, None, 1), "lining")
    lin.add(rbox([xc, 0, top - 0.032], (2 * hx + 0.030, 2 * hy + 0.030, 0.034), 0.012, None, 1), "lining").add(rbox([xc, 0, 1.130], (2 * hx + 0.005, 2 * hy + 0.005, 0.007), 0.002, None, 1), "metal_dark")       # its collar under the roof, the joint of its two halves
    xk = 1.060                                                                               # compass on the post of the windshield
    zk = float(b.on_top(xk, 0.0)[0][2])
    ck.add(rbox([xk + 0.015, 0, zk - 0.075], (0.060, 0.062, 0.058), 0.014, None, 1), "black").add(rod([xk + 0.010, 0, zk - 0.055], [xk + 0.010, 0, zk - 0.024], 0.007), "metal_dark")
    lin.add(rbox([1.84, 0, z + 0.13], (0.20, 1.14, 0.25), 0.02, None, 1), "lining").add(rbox([2.33, 0, 0.5 * (z + zb)], (0.52, 1.12, zb - z + 0.03), 0.02, None, 1), "lining")
    xw = float(q.wall)
    lin.take(interior.cabin_lining(b, 0.42, xw, z, offset=float(q.roof), openings=panes, step=0.05, around=72, bulkheads=(xw - 0.01,), grow=-0.006))
    return [ck, st, lin, sticks]


# ------------------------------------------------------------------------------------------------ fittings
def make_details(P, ctx, b, S, parts):
    fit = new_part("details_small", detail=True)
    L_, z = F(P.details.pitot)
    fit.take(details.pitot((0.040, 0.0, z), (-1.0, 0, -0.03), "nose", (0.0, L_ + 0.040), material="metal"))          # (its open root lies 2 cm and more inside the skin)
    x, y = F(P.details.whip)
    fit.take(details.antenna_whip(*b.on_top(x, y), L=0.30, rake=18.0, r=0.0025, material="black"))
    fit.take(details.antenna_blade(*b.on_belly(2.45, 0.0), h=0.085, chord=0.085, taper=0.55, sweep=24.0), details.puck(*b.on_belly(3.62, 0.0), size=(0.16, 0.10, 0.028)))
    fit.take(details.puck(*S.on_top(1.98, 0.0), size=(0.12, 0.09, 0.020)))
    fit.take(details.tie_ring(*b.on_belly(4.55, 0.0), r=0.016))
    return [fit]


# ------------------------------------------------------------------------------------------------ far shape
def chamfered(o, d):
    """The outline with its first corner cut off by d."""
    o = A(o, float)
    return np.vstack([o[0] + d * u1(o[-1] - o[0]), o[0] + d * u1(o[1] - o[0]), o[1:]])


def make_far(P, ctx, bs, I, panes):
    b, S, C, B, K, G = bs
    q, r_, n, body = P.tail, P.rotor, P.nacelle, Bag([])
    U, L_, H = P.__dict__["_fins"]
    body.take(coarse.far_body(b, 12, 14), coarse.far_body(S, 5, 10, x1=3.05), coarse.far_body(C, 6, 10), coarse.far_body(B, 2, 8), coarse.far_body(K, 2, 6, x0=5.25, x1=8.40), coarse.far_body(G, 5, 6), glazing.far_panes(b, panes, step=0.35))
    x0, xc, x1, x2, w, w2 = F(n.island)
    o = [(x0 + 0.135, -0.17), (x0 + 0.22, -0.33), (x1, -0.36), (x2, -0.24), (x2, 0.24), (x1, 0.36), (x0 + 0.22, 0.33), (x0 + 0.135, 0.17)]
    body.add(plate(o, (0, 0, 2.03), (1.0, 0, 0), (0, 1.0, 0), 0.25), "livery_side")
    y = float(q.y_fin)
    body.take(coarse.far_plate(chamfered(q.upper, 0.075), 0.026, y=y), coarse.far_plate(q.lower, 0.026, y=y))
    x, half, c = F(q.stab)
    z = float(q.stab_z)
    body.add(box((x + 0.5 * c, 0, z), (c - 0.012, 2 * half, 0.038)), "livery_plan")
    k = P.skids
    yt, r = 0.5 * float(k.track), float(k.tube)
    a, e = F(k.flat)
    for s in (1, -1):
        body.take(coarse.far_tube((a, s * yt, r + 0.006), (e, s * yt, r + 0.006), r, 4, "livery_side"), coarse.far_tube((a - float(k.toe[0]), s * yt, r + float(k.toe[1])), (a, s * yt, r + 0.006), 0.85 * r, 4, "livery_side"))
        for xx in F(k.cross):
            j = bow_leg(P, b, xx)[[0, 9, 14]] * [1, s, 1]
            body.take(coarse.far_tube(j[0], j[1], 0.034, 4, "livery_side"), coarse.far_tube(j[1], j[2] - [0, 0, 0.01], 0.034, 4, "livery_side"))
        st = A(n.stack, float) * [1, s, 1]
        body.take(coarse.far_tube(st[0], st[2], 0.078, 6, "exhaust"))
        body.add(planar_cap(st[2] + 0.078 * circle(u1(st[2] - st[0]), 6), u1(st[2] - st[0])), "exhaust_soot")
    g = [(px, y, pz) for px, pz in q.stinger]
    body.take(coarse.far_tube(g[0], g[2], 0.014, 3, "metal_dark"), coarse.far_tube(g[2], g[3], 0.014, 3, "metal_dark"))
    h = A(r_.hub, float)
    body.take(coarse.far_tube((h[0], 0, 2.14), (h[0], 0, h[2]), 0.052, 5, "metal"))
    R = 0.5 * float(r_.dia)
    movers = [("rotor_main", Bag([(box(h, (0.95, 0.13, 0.10)), "blade_white")]).take(*(coarse.far_tube(h + [0, 0.165 * s, -0.64], h + [0, 0.165 * s, -0.01], 0.012, 3, "blade_white") for s in (1, -1))))]
    for i, s in ((1, -1.0), (2, 1.0)):
        e = A([s, 0, 0])
        M = rotation_about(np.cross([0, 0, 1.0], e), np.radians(float(r_.droop)), h)
        movers.append((f"rblade_{i}", R44.far_main_blade(h, e, 0.70, R, 0.330, 0.050, 7.0, "blade_black").take(Bag([(box(h + e * 0.62 - [0, 0.03 * s, 0], (0.40, 0.16, 0.050)), "blade_grey")])).moved(M)))
    t = A(r_.tail_hub, float)
    aa = np.radians(float(r_.tail_azimuth))
    d = A([np.sin(aa), 0, np.cos(aa)])
    movers.append(("rotor_tail", R44.far_tail_rotor(t, d, 0.129, 0.5 * float(r_.tail_dia))))
    body.take(coarse.far_tube(t, (t[0], 0.0, t[2]), 0.05, 4, "metal"))
    x, z = F(P.lamps.beacon)
    body.add(box((x, y, z + 0.02), (0.04, 0.04, 0.12)), "blade_red")
    return coarse.far_parts([body], movers)


def build(P, ctx):
    b, S, C, B, K, G = bs = bodies(P)
    panes, parts = make_body(P, ctx, b, S, C)
    cowl, I = make_cowl(P, ctx, b, S, C)
    parts += cowl + make_boom(P, ctx, b, C, B, K, G) + make_rotor(P, ctx) + make_skids(P, ctx, b) + make_cabin(P, ctx, b, panes)
    ctx.swell.raise_lines(parts[0])
    parts += make_details(P, ctx, b, S, parts)
    parts += make_far(P, ctx, bs, I, panes)
    seals = next(p for p in parts if p.id == "details_seals")                                # (their frames are part of what the lining meets)
    near = [new_part("windshield").take(p, seals) if p.id == "windshield" else p for p in parts]
    zs = {p.id: (min(m.V[:, 2].min() for m, _ in p.meshes), max(m.V[:, 2].max() for m, mt in p.meshes if mt == "livery_side")) for p in parts if p.id in ("fin", "ventral_fin", "details_guard")}
    t = P.tail                                                                               # printed sizes of the tail, to half of the last printed digit
    U, L_ = P.__dict__["_fins"][:2]
    src = "206B-3 Product Specifications, p. 1"
    ctx.checks += [verify.row("tip of the upper fin above the ground", t.fin_top, float(U.surf.P(A([[U.s1, 0.3]]))[0, 2]), 0.016, source=src), verify.row("both fins, tip to tip", t.fin_both, U.s1 + L_.s1, 0.016, source=src),
                   verify.row("tail skid above the ground", t.clearance, zs["details_guard"][0], 0.016, source=src)]
    ctx.checks += verify.movers_clear(parts, P) + verify.interior_inside(parts, b, ctx.att) + verify.lining_closed(near) + verify.pane_bulges(b, panes[0])
    return parts
