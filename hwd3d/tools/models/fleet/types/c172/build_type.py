"""
Cessna 172S: the calls that turn params.py into parts (package T1).  The other Cessna high-wing types import the functions of this file (type_module('c172', 'build_type')) and bring their own numbers.

  airframe in level axes: make_body, make_wing, make_tail, make_nose, make_interior, make_far    ->    ctx.att.pose()
  gear in parked axes: make_gear (the tyres stand on z = 0)
"""
from __future__ import annotations
import numpy as np

from lib import coarse, details, gear, glazing, interior, prop, tail, verify, wing
from lib.assemble import both, mirrored, new_part
from lib.body import Body, unpinched
from lib.kernel import Bag, Mesh, Outline, naca4c, res, revolve, smin
from lib.wing import law

A = np.array
AROUND = 132                     # points round the fuselage and the cowl: the same number, so that both skins meet vertex for vertex


def split_small(part, small, materials):
    """Moves a part's meshes in these materials to a part marked `detail` (left out of L2, L3 and the shadow level)."""
    small.take(Bag([(m, mt) for m, mt in part.meshes if mt in materials]))
    part.meshes[:] = [(m, mt) for m, mt in part.meshes if mt not in materials]


def bead(q):
    return dict(zip(("pitch", "depth", "width"), q))


# ------------------------------------------------------------------------------------------------ fuselage and glazing, level axes
def openings(P, b):
    """Every window of the fuselage: ([windshield], [cabin windows])."""
    q = P.glazing
    x0, y0, z0 = (float(v) for v in q.ws_corner)
    # the windshield wraps round to the door posts; its upper corners stop at the wing roots: there neither above z0 nor outboard of y0
    corner = lambda R: smin(np.minimum(np.abs(R[:, 1]) - y0, R[:, 2] - z0), R[:, 0] - x0, 0.05)
    ws = glazing.windshield(b, [glazing.limit_plan(q.ws_front, "aft"), glazing.limit_side(q.ws_sill, "above"), glazing.limit_lean(*q.ws_post, "fwd"), glazing.limit_plan([(0.0, q.ws_top), (0.6, q.ws_top)], "fwd"), corner],
                            radii=[*q.ws_r, 0.03], frame=q.frame, reveal=0.023)
    win = [*glazing.side_window(b, "door", q.door, 0, r=q.door_r, frame=q.frame, reveal=0.023), *glazing.side_window(b, "rear", q.rear, 0, r=q.rear_r, frame=q.frame, reveal=0.023)]
    win.append(glazing.rear_window(b, [glazing.limit_lean(*q.back_front, "aft"), glazing.limit_side(q.back_sill, "above"), glazing.limit_plan(q.back_aft, "fwd")], radii=q.back_r, post=q.back_post, frame=q.frame, reveal=0.023))
    return ws, win


def make_body(P, ctx):
    b = Body(**P.body)
    ctx.body = b
    ws, win = openings(P, b)
    cut = b.skin([ws, *win], x0=P.power.cowl_end, around=AROUND)
    fus = new_part("fuselage", info={"length": f"{P.dims.length:.2f} m as it stands [inf]"})
    fus.add(cut["skin"], "livery_side").add(end_wall(b), "vent_dark")
    shield = new_part("windshield").take(glazing.glaze(b, ws, cut["windshield"]))
    panes = new_part("cabin_windows").take(*(glazing.glaze(b, o, cut[o.name]) for o in win))
    small = new_part("details_doors", detail=True).take(skin_lines(P, b))
    split_small(small, fus, ("seam", "rivet_row_x", "rivet_row_z"))
    w, x0, x1 = float(P.glazing.back_post), float(P.glazing.back_front[0][0]), float(P.glazing.back_aft[0][1])      # the painted strip over the middle post of the rear window
    fus.add(details.strip_on(b, np.stack([np.linspace(x0 + 0.004, x1 - 0.002, 30), np.zeros(30)], 1), 2.3 * w, 0.0016), "livery_side")
    return b, [ws, *win], [fus, shield, panes, small]


def end_wall(b):
    """The rear end of the tail cone behind the rudder's foot: one flat wall with one normal, a fan from its middle.  -> Mesh"""
    m = b.cap(1)
    return Mesh(m.V, m.F, np.tile(A([1.0, 0, 0]), (m.nv, 1)))


def skin_lines(P, b):
    """Doors, hatches, frames and rivet rows on the fuselage skin."""
    d, s, out = P.doors, P.details, Bag()
    door, bag_ = Outline.poly(d.outline, d.r), Outline.poly(d.baggage, d.baggage_r)
    for side in (1, -1):
        out.take(details.outline_seam(b, door, "side", side, w=0.0042))
        for x, z, long in d.hinges:                                                          # streamlined covers over the door hinges
            p, n = b.on_side(x, z, side)
            q = b.on_side(x + float(long), z, side)[0] - p                                   # along the skin, which spreads a little here
            out.take(details.hinge_cover(p, n, q, size=(float(long), *(float(v) for v in d.hinge_size))))
        out.take(details.handle(*b.on_side(*d.handle, side), size=(0.17, 0.028), kind="flush"))
    out.take(details.outline_seam(b, bag_, "side", -1, w=0.0042), details.handle(*b.on_side(*d.baggage_latch, -1), size=(0.05, 0.022), kind="ring"))
    out.take(*(details.hinge(*b.on_side(float(d.baggage[0][0]) + 0.004, z, -1), along=(0, 0, 1), size=(0.05, 0.010), material="livery_side") for z in (0.80, 1.18)))
    t = np.linspace(0, 1, 161)
    keep = clear_of(P, b)
    for i, x in enumerate(float(v) for v in s.frames):
        for run in keep(np.stack([np.full_like(t, x), t], 1)):
            if i in (5, 7):                                                                  # the two joints of the tail cone's skins
                out.take(details.seam(b, run))
            out.take(details.rivets(b, run + [0.012, 0], axis="z"))
    post = max(q[0] for q in d.outline) + 0.03                                               # the long rows on the sides begin behind the rear door post, those of the belly at the firewall
    for tt in (0.13, 0.215, 0.29, 0.37, 0.44):
        x = np.linspace(P.power.cowl_end + 0.02 if tt > 0.40 else post, b.x1 - 0.02, 260)
        for side in (1, -1):
            for run in keep(np.stack([x, np.full_like(x, tt if side > 0 else 1 - tt)], 1)):
                out.take(details.rivets(b, run, axis="x"))
    return out


def clear_of(P, b, margin=0.022):
    """-> f(uv (n, 2)) -> the runs of a skin line that keep clear of windows, doors and the wing root."""
    d, g = P.doors, P.glazing
    ws, win = openings(P, b)
    door, bag_ = Outline.poly(d.outline, d.r), Outline.poly(d.baggage, d.baggage_r)
    x0, y0, z0 = (float(v) for v in g.ws_corner)

    def f(uv):
        R = b.surf.P(uv)
        ok = np.ones(len(uv), bool)
        for o in (ws, *win):
            ok &= o.g(R, uv) > margin
        ok &= door.sdf(R[:, 0], R[:, 2]) > margin                                            # a door is one smooth skin: no row on it
        ok &= (np.abs(bag_.sdf(R[:, 0], R[:, 2])) > margin) | (R[:, 1] > 0)
        ok &= ~((R[:, 2] > z0 - 0.03) & (R[:, 0] > x0 - 0.05) & (R[:, 0] < float(P.wing.stations[0][1]) + float(P.wing.stations[0][2]) + 0.08))
        out, i = [], 0
        idx = np.nonzero(ok)[0]
        for run in np.split(idx, np.nonzero(np.diff(idx) > 1)[0] + 1):
            if len(run) > 2:
                out.append(uv[run])
        return out
    return f


# ------------------------------------------------------------------------------------------------ wing, strut
def make_wing(P, ctx, b):
    q = P.wing
    m, p, t = int(q.section) // 1000, int(q.section) // 100 % 10, int(q.section) % 100
    pf = wing.Planform(q.stations, [(0, naca4c(m / 100, p / 10, t / 100))], smooth=float(q.smooth))
    W = wing.Wing(pf, body=b)
    gap = tuple(float(v) for v in q.gap) if np.ndim(q.gap) else (float(q.gap),) * 3             # end clearance of the flap (beside the room its sideways way needs), of the aileron inboard, outboard
    W.flap = W.slotted_flap(*q.y_flap, x_lo=q.flap_lo, x_lip=q.flap_lip, max=q.flap_max, settings=q.flap_settings, hinge=q.flap_hinge, travel=q.travel, gap=gap[0], corrugated=bead(q.bead_flap),
                            tracks=[dict(y=float(y)) for y in q.flap_tracks])
    W.plain(*q.y_aileron, q.xh_aileron, "aileron", q.aileron_range, gap=gap[1:], corrugated=bead(q.bead_aileron))
    length, droop, rake = (float(v) for v in q.tip)
    x0, x1, up, lo = (float(v) for v in q.tip_lens)
    W.tip("drooped", length=length, droop=droop, rake=rake, lens=dict(x=(x0, x1), up=up, lo=lo, lamps=[(0.05, "navR", "green", 0.012, "out")]))
    W.root_fairing([tuple(r) for r in q.root], [tuple(r) for r in q.root_height], tail=float(q.root_tail))
    y0, y1, up, lo = q.lamp_bay
    s0, s1, r = q.lamps
    W.take(W.lamp_bay(y0, y1, up, lo, lamps=[(s0, "landR", "white", r, "fwd"), (s1, None, "white", r, "fwd")]))
    W.boots(*(float(v) for v in P.details.air_inlet), material="vent_dark", r=0.006)              # cabin air inlets
    W.take(W.seams(ribs=(float(q.stations[3][0]), float(q.ribs[2]), float(q.ribs[4])), spars=q.spars), W.seams(ribs=q.ribs, spars=q.spars, rivets="only"))
    strut = W.strut(*q.strut, chord=tuple(q.strut_chord), t=float(q.strut_t), cuffs=dict(body=dict(zip(("length", "height"), q.cuff_body), material="livery_side"), wing=dict(zip(("length", "height"), q.cuff_wing))))
    ctx.root = [(float(q.stations[0][1]) + 0.02, float(q.stations[2][3]) - 0.10), (float(q.stations[0][1] + q.stations[0][2]), float(q.stations[2][3]) - 0.06)]
    return W, both(W.build() + [strut])


# ------------------------------------------------------------------------------------------------ tail
def make_tail(P, ctx, b):
    q = P.tail
    F = tail.fin(wing.Planform(q.fin, [(0, naca4c(0, 0, float(q.t_stab[0]))), (float(q.fin[-1][0]), naca4c(0, 0, float(q.t_stab[1])))], axis="z"), body=b,
                 tip_kw=dict(length=float(q.fin_tip[0]), rake=float(q.fin_tip[1]), te=0.012), fairing=dict(foot=0.03, height=0.03))
    tail.rudder(F, *q.z_rudder, q.xh_rudder, q.rudder_range, horn=dict(zip(("s", "x"), q.horn_rudder), lid=True), foot=Outline.poly(q.foot, q.foot_r).pts)
    H = tail.stabiliser(wing.Planform(q.stab, [(0, naca4c(0, 0, float(q.t_stab[0]))), (float(q.stab[-1][0]), naca4c(0, 0, float(q.t_stab[1])))]), body=b,
                        tip_kw=dict(length=float(q.stab_tip)), fairing=dict(foot=float(q.root[0]), height=float(q.root[1])))
    y0, y1, x0, x1 = q.elevator_tab
    el = tail.elevator(H, *q.y_elevator, q.xh_elevator, q.elevator_range, horn=dict(zip(("s", "x"), q.horn_elevator), lid=True), corrugated=bead(q.bead), tab=dict(y0=y0, y1=y1, xt=(x0, x1), gearing=0.0, range=q.tab_range), inner=q.elevator_inner)
    F.take(F.seams(ribs=(float(q.fin[-1][0]) - 0.004,), spars=()), F.seams(ribs=(1.72, 2.08, 2.44), spars=(0.30, 0.60), rivets="only"))
    H.take(H.seams(ribs=(0.45, 0.80, 1.15, 1.50), spars=(0.16, 0.50), rivets="only"), H.seams(ribs=(float(q.stab[-1][0]) - 0.004,), spars=(0.16,)))
    parts = F.build() + H.build()[:1] + el + [tail.dorsal(b, F, q.dorsal, half=float(q.dorsal_half))]
    return parts, F, H


# ------------------------------------------------------------------------------------------------ cowl, propeller
def make_nose(P, ctx, b):
    q = P.power
    hub, n, R = A(q.hub, float), int(q.blades), 0.5 * float(q.dia)
    Rs, Ls, back = (float(v) for v in q.spinner)
    inlet = [Outline.poly([(s * y, z) for y, z in q.inlet], q.inlet_r) for s in (-1, 1)]
    yc, zc, hy, hz, r = (float(v) for v in q.chin)
    x, y, z, re, L = (float(v) for v in q.exhaust)
    cowl = prop.cowling(b, inlets=inlet, chin=dict(outline=Outline.rrect(yc, zc, hy, hz, r)), exhaust=[dict(p=(x, y, z), d=(-0.12, 0.10, -1.0), r=re, L=L)], bowl=float(q.bowl), spinner_r=Rs + 0.006,
                        flaps=[(float(q.cowl_exit[0]), float(q.cowl_exit[1]), s * float(q.cowl_exit[2 if s > 0 else 3]), s * float(q.cowl_exit[3 if s > 0 else 2]), float(q.cowl_exit[4])) for s in (-1, 1)], spinner_x=float(hub[0]) + back + 0.010, spinner_z=float(hub[2]), split_z=float(q.split_z), x_back=float(q.cowl_end), step=0.05, around=AROUND, back_line=q.cowl_edge, front_line=q.bowl_edge, lip=0.017)
    d = P.doors
    cowl[0].take(details.outline_seam(b, Outline.poly(d.oil, d.oil_r), "side", 1), details.outline_seam(b, Outline.poly(d.hatch, 0.008), "plan", 1))                # oil door on the starboard shoulder, hatch on port
    fit = new_part("details_engine", detail=True)                                            # cylinder fins, screens and fasteners: too small for the far levels
    split_small(cowl[0], fit, ("steel_dark", "vent_dark"))
    cowl.append(fit)
    s = prop.spinner(Rs, Ls, n, back=back, nose=0.03, blade_r=0.050)
    bl = prop.blade(R, q.chord, q.twist, section="clark", tip="q", bands=[(0.972, 1.0, "blade_white"), (0.950, 0.972, "blade_red"), (0.932, 0.950, "blade_white"), (0.910, 0.932, "blade_red")], r0=0.10)
    return cowl + prop.propeller(n, hub, spinner=s, blade=bl, pitch="fixed", rpm=float(q.rpm_run))


# ------------------------------------------------------------------------------------------------ cabin
def make_interior(P, ctx, b, panes):
    q = P.interior
    z = float(q.floor)
    ck, st, lin = new_part("cockpit_interior"), new_part("cabin_seats", qty=3), new_part("cabin_lining")
    for s in (-1, 1):
        ck.take(interior.seat((q.front[0], s * q.front[1], z), w=0.46, back_h=0.60, recline=12.0))
    st.take(interior.bench((q.rear[0], 0.0, q.rear[1]), w=float(q.rear[2]), back_h=0.50, places=2, recline=16.0, base=0.17))
    x, z0, z1 = (float(v) for v in q.panel)
    ck.take(interior.panel(b, x, z0, z1, displays=[(-0.26, z1 - 0.125, 0.27, 0.18), (0.06, z1 - 0.125, 0.27, 0.18)]), interior.glareshield(b, q.shield[0], q.shield[1], z1 + 0.012))
    for s in (-1, 1):
        ck.take(interior.yoke((x + 0.20, s * q.front[1], z1 - 0.215), w=0.29))
    x1, z1 = (float(v) for v in q.shelf)                                                  # behind the rear seat the floor steps up over the rising belly
    x2 = float(P.glazing.back_aft[0][1]) + 0.032                                            # the rear wall stands behind the lower edge of the rear window, out of sight
    lin.take(interior.cabin_lining(b, float(P.glazing.ws_front[0][1]) + 0.12, x2, [(0.0, z), (x1, z1)], offset=float(q.roof), openings=panes, bulkheads=(x2 - 0.012,), step=0.05, around=72, grow=-0.003))      # laps 3 mm over the reveals: nothing of the hull skin shows between
    return [ck, st, lin]


# ------------------------------------------------------------------------------------------------ gear, parked axes
def faired_leg(b, att, p0, p1, chord, t, cuff, material="livery_side", step=0.78):
    """The tubular spring leg in its streamlined fairing, from p0 inside the fuselage to p1 at the wheel, with a fillet on the fuselage and a black step pad.  Parked axes.  -> Bag"""
    from lib.body import cut, refine
    from lib.surf import Surf, unit
    p0, p1 = A(p0, float), A(p1, float)
    D = float(np.linalg.norm(p1 - p0))
    a = (p1 - p0) / D
    ec = unit((A([1.0, 0, 0]) - a[0] * a)[None])[0]
    et = np.cross(ec, a)
    et = et if et[2] > 0 else -et
    ch, af = law(tuple(chord), 0.0, D), wing.faired(t)                                         # a round trailing edge: the fillet runs round it without a tear

    def fn(uv):
        s, w = uv[:, 0], np.clip(uv[:, 1], -1, 1)
        x, c = w * w, ch(np.clip(s, 0, D))
        return p0 + s[:, None] * a + ((x - 0.38) * c)[:, None] * ec + (np.where(w >= 0, 1.0, -1.0) * af._t(x) * c)[:, None] * et
    S = Surf(fn, du=5e-4, dv=2e-4, vlim=(-1, 1))
    if S.N(A([[0.5 * D, 0.6]]))[0] @ et < 0:
        S.sign = -1.0
    f = lambda R: b.implicit(att.level(R))
    e, hit = wing.pierce(S, np.linspace(-1, 1, 41), f, 0.8 * D, 0.0)
    m = S.grid(np.linspace(max(e[hit].min() - 0.03, 0.0), D, 12), wing.round_w(41))
    g = S.metric(f)
    _, m = cut(S, refine(S, m, [(g, 0.02)], levels=4), lambda P, uv: g(P, uv) + 0.004)
    foot, height, tail_ = (float(v) for v in cuff)
    j, _ = wing.junction(S, f, 0.8 * D, 0.0, foot, height, tail=tail_, w=wing.round_w(161), steps=11, k=(0.62, 0.55))
    out = Bag([(m, material), (j, material)])
    c = p0 + step * D * a
    top = c + (0.5 * t * float(ch(step * D)) + 0.012) * et
    lx, ly = 0.115, 0.075
    flat = np.stack([[1.0, 0, 0], [0, 1.0, 0], [0, 0, 1.0]], 1)
    out.add(details.rbox(top + [0, 0, 0.018], (lx, ly, 0.010), 0.004, flat, 1), "black").add(details.rod(c, top + [0, 0, 0.016], 0.011, cap=False), "black")
    for k in range(6):
        out.add(details.rbox(top + [lx * (k / 5 - 0.5) * 0.84, 0, 0.0238], (0.006, 0.90 * ly, 0.003), 0.001, flat, 1), "black")
    return out


def fairing(q, which):
    """lines= of gear.pant() from the side view <which>_side, <which>_r and the half widths <which>_half."""
    return gear.fairing_lines(q[f"{which}_side"], q[f"{which}_r"], q[f"{which}_half"], tail_r=float(q.tail_r))


def make_gear(P, ctx, b):
    q, att = P.gear, ctx.att
    dm, wm, dn, wn = float(q.tyre_main), float(q.width_main), float(q.tyre_nose), float(q.width_nose)
    ax = A([q.main[0], q.main[1], q.axle_main], float)
    root = att.point(A([*q.main_root], float))
    main = new_part("gear_main_R").take(faired_leg(b, att, root, ax - [0, 0.105, 0], q.leg_chord, float(q.leg_t), q.leg_cuff), gear.wheel_set(ax, dm, wm, float(q.rim_main), n=56, holes=0, bolts=0, axle_in=0.11, material="steel_dark", brake_side=0))
    pm, bm = gear.pant(ax, 0.9, 0.0, 0.33, float(q.main_cut), split_z=float(ax[2]) + 0.02, tyre_size=(dm, wm), n_top=3.2, lines=fairing(q, "main"))
    top = att.point(A([*q.nose_top], float))
    na = A([q.nose, 0.0, q.axle_nose], float)
    leg = gear.oleo_nose(top, na, "two", tyre_d=dn, tyre_w=wn, rim_d=float(q.rim_nose), pedal_deg=float(q.pedal), r_cyl=0.029, r_piston=0.022, stroke_shown=0.075, n=52, holes=0, bolts=0, crown=0.004, link_lift=0.060, tuck=0.026)
    leg[1].meshes[:] = Bag(leg[1].meshes).repainted(wheel="steel_dark").meshes                  # inside the fairing nothing is bright
    pn, bn = gear.pant(na, 0.8, 0.0, 0.30, float(q.nose_cut), split_z=float(na[2]) + 0.03, tyre_size=(dn, wn), n_top=3.3, leg=(0.036, 0.034, 0.030, 0.0), lines=fairing(q, "nose"))
    d = (top - na) / np.linalg.norm(top - na)                                               # the collar of the fairing round the strut
    zc = float(bn.z_top(na[0] + 0.030)) - 0.030
    c = na + (zc - na[2]) / d[2] * d
    pn.add(details.rev([(0.0, 0.064), (0.018, 0.056), (0.036, 0.046), (0.058, 0.0385), (0.066, 0.0355), (0.068, 0.030), (0.060, 0.0265)], c, d, 32), "livery_side")
    pants = both([new_part("pant_main_R").take(pm)]) + [new_part("pant_nose").take(pn)]
    hid = new_part("details_wheels_R", detail=True)                                         # wheels and fork inside their fairings: nothing of them shows from afar
    split_small(main, hid, ("steel_dark", "steel", "wheel", "metal", "chrome", "black"))
    inner = new_part("details_wheel_nose", parent="nose_steer", detail=True)
    split_small(leg[1], inner, ("steel_dark", "steel"))
    return both([main, hid]) + leg + [inner] + pants, dict(main=bm, nose=bn, ax=ax, na=na, root=root, top=top)


# ------------------------------------------------------------------------------------------------ fittings, level axes
def patch_band(W, y0, y1, up, lo, material, r=0.006):
    """A dark patch over the leading edge of a wing between two spans (an air inlet, the stall-warning port), flush on the skin.  -> Bag"""
    from lib.body import cut, refine
    g = W._band(y0, y1, up, lo, r)
    c = float(W.pf.chord(y0))
    m = W.surf.grid(np.linspace(y0 - 0.01, y1 + 0.01, 7), np.linspace(-np.sqrt(1.6 * lo / c), np.sqrt(1.6 * up / c), 15))
    p, _ = cut(W.surf, refine(W.surf, m, [(g, 0.008)], levels=3), g)
    return Bag([(W.surf.finish(p, 0.0005), material)])


def make_details(P, ctx, b, W, F, H, parts):
    """Lamps, antennas, inlets, caps, rings, wicks: on the parts they ride on, the loose ones on details_small."""
    q, la = P.details, P.lamps
    by = {p.id: p for p in parts}
    fit, big = new_part("details_small", detail=True), new_part("details", detail=True)
    both_sides = lambda bag: Bag().take(bag, bag.mirrored())
    # ---- fin top: beacon, tail lamp, navigation antenna
    x, z = la.beacon
    by["fin"].take(details.beacon((x, 0.0, z - 0.004), (0, 0, 1), "beaconTop", r=0.025, h=0.036, src="[obs] on the fin top, station 240.7; [inf] height"))
    x, z = la.tail
    by["rudder"].add(details.rev([(-0.125, 0.0), (-0.09, 0.0085), (-0.05, 0.0155), (-0.01, 0.0195), (0.0, 0.0200), (0.0, 0.0170)], (x - 0.024, 0.0, z), (1.0, 0, 0), 28), "livery_side")
    by["rudder"].take(details.nav_lamp((x - 0.026, 0.0, z), (1, 0, 0), "tail", r=0.0155, h=0.026, src="[obs] at the tip of the vertical tail; [inf] place"))
    x, z, L, sw = q.vee
    fit.take(details.antenna_vee((x, 0.0, z), L=float(L), sweep=float(sw), rise=0.0, r=0.0032))
    # ---- roof, tail cone and belly antennas
    x, y, L, rake = q.com
    for s in (1, -1):
        fit.take(details.antenna_whip(*b.on_top(x, s * y), L=float(L), rake=float(rake), r=0.0026))
    x, y, L, rake = q.elt
    fit.take(details.antenna_whip(*b.on_top(x, y), L=float(L), rake=float(rake)))
    big.take(details.antenna_blade(*b.on_belly(q.transponder, 0.0), h=0.085, chord=0.085, taper=0.55, sweep=24.0), details.puck(*b.on_belly(q.marker, 0.0), size=(0.30, 0.060, 0.050)))
    # ---- wing: caps and tank covers above, vent, pitot, courtesy lamps and rings below
    up = Bag().take(details.fuel_cap(*W.on_skin(*q.cap)))
    hx, hy, r = (float(v) for v in q.cover_size)
    for x, y in q.covers:
        up.take(details.outline_seam(W, Outline.rrect(x, y, hx, hy, r), "plan", 1))
        th = np.arange(12) * np.pi / 6 + 0.13
        e = 4.0
        rr = (np.abs(np.cos(th)) ** e + np.abs(np.sin(th)) ** e) ** (-1 / e)
        up.take(details.screws(*W.on_skin(x + (hx - 0.013) * rr * np.cos(th), y + (hy - 0.013) * rr * np.sin(th)), 0.0034))
    p, n = W.on_skin(*la.courtesy, upper=False)
    up.add(details.rev([(-0.002, 0.040), (0.0012, 0.040), (0.0022, 0.034)], p, n, 28), "metal").add(details.rev([(0.0022, 0.034), (0.0030, 0.020), (0.0034, 0.0)], p, n, 28), "lens")
    up.take(details.tie_ring(*W.on_skin(*q.tie, upper=False)))
    T = W._tipsurf[0]                                                                       # the strobe on the outer edge of the tip
    e = A([[np.pi / 2, np.sqrt(float(la.strobe))]])
    p = T.P(e)[0]
    p = p + [0, -0.004, 0.0205]                                                             # its lower side flush with the lower skin of the tip
    th = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    c, si = np.cos(th), np.sin(th)
    rr = (np.abs(c) ** 2.2 + np.abs(si) ** 2.2) ** (-1 / 2.2)                                # the pod's own outline: closes it inside the tip
    pod = Bag([(details.mound(p, A([[1.0, 0, 0], [0, 0, -1.0], [0, 1.0, 0]]), 0.052, 0.0205, 0.019, 2.2, n=40, skirt=0.030), "livery_plan"),
               (details.fan(p + [0, -0.030, 0] + np.stack([0.052 * c * rr, 0 * c, 0.0205 * si * rr], 1), (0, -1.0, 0)), "livery_plan")])
    pod.take(details.strobe(p + [0, 0.0165, 0], (0, 1.0, 0), "strobeR", r=0.0135, h=0.032, src="[obs] wing tip, station 43.3; [inf] height"))
    by["wing_R"].take(pod)
    by["wing_L"].take(pod.mirrored())
    big.take(both_sides(up))
    y0, y1, u, lo = (float(v) for v in q.stall)
    big.take(patch_band(W, y0, y1, u, lo, "black", 0.003).mirrored())
    p, n = W.on_skin(*q.pitot, upper=False)
    fit.take(details.pitot(p, n, size=(0.115, 0.15), material="slot_upper").mirrored())
    p, n = W.on_skin(*q.vent, upper=False)
    fit.add(details.tube([p - 0.01 * n, p + 0.045 * n, p + 0.065 * n + [0.012, 0, 0]], 0.0055, 10).transformed(np.diag([1.0, -1.0, 1.0, 1.0])), "metal")
    fit.take(details.tie_ring(*b.on_belly(q.tail_ring, 0.0), r=0.022, wire=0.004))
    # ---- fuselage sides: boarding step, grab handle, static port
    for s in (1, -1):
        p, n = b.on_side(*q.foot_step, s)
        fit.add(details.rbox(p + 0.030 * n, (0.10, 0.070, 0.008), 0.003, None, 1), "black").add(details.rod(p - 0.01 * n, p + 0.05 * n - [0, 0, 0.004], 0.007), "black")
        x, z = (float(v) for v in q.grab)
        e = [b.on_side(x + dx, z, s) for dx in (-0.055, 0.055)]
        P_ = [e[0][0] - 0.004 * e[0][1], e[0][0] + 0.030 * e[0][1], e[1][0] + 0.030 * e[1][1], e[1][0] - 0.004 * e[1][1]]
        fit.add(details.tube(details.bent_path(P_, 0.015, 4), 0.0062, 12), "livery_side")
    p, n = b.on_side(*P.doors.static, -1)
    big.add(details.rev([(-0.002, 0.020), (0.0008, 0.020), (0.0014, 0.018), (0.0014, 0.003), (0.0004, 0.0)], p, n, 28), "metal")
    # ---- static wicks: two on each aileron and elevator, two on the rudder
    y0, y1, y2, y3 = (float(v) for v in q.wicks)
    for surf, pid, ys in ((W, "aileron", (y0, y1)), (H, "elevator", (y2, y3))):
        for y in ys:
            w = details.wick(surf.pf.point(y, 0.998, 0.0) - [0.01, 0, 0], L=0.14, material="strip_grey")
            by[pid + "_R"].take(w)
            by[pid + "_L"].take(w.mirrored())
    zt = float(F.pf.s1)
    by["rudder"].take(*(details.wick(F.pf.point(zz, 0.998, 0.0) - [0.01, 0, 0], L=0.14, material="strip_grey") for zz in (0.62 * zt + 0.38 * float(F.pf.s0), 0.86 * zt + 0.14 * float(F.pf.s0))))
    return [fit, big]


# ------------------------------------------------------------------------------------------------ far shape, level axes
def make_far(P, ctx, b, W, F, H, panes, dorsal, info):
    """Level L3: the same surfaces sampled coarsely."""
    q, at, body = P.gear, ctx.att, Bag([])
    body.take(coarse.far_body(b, 12, 14, x0=b.x0 + 0.04), glazing.far_panes(b, panes, step=0.4), coarse.far_wing(W, ns=1, nw=7, without=[W.flap]), coarse.far_surf(dorsal.surf, dorsal.surf.ulim[0] + np.ptp(dorsal.surf.ulim) * A([0, 0.62, 0.86, 0.95, 1.0]), (-1.0, -0.42, 0.0, 0.42, 1.0)),
              coarse.far_plate(foot_below(P), 0.05), coarse.far_wing(F, ns=1, nw=7), coarse.far_wing(H, ns=1, nw=7))
    Rs, Ls, back = (float(v) for v in P.power.spinner)
    hub = A(P.power.hub, float)
    body.add(revolve([(back - Ls, 0.0), (back - 0.45 * Ls, 0.62 * Rs), (back, Rs)], n=6, axis_origin=hub, axis_dir=(1, 0, 0)), "slot_accent")
    x, y, z, re, L = (float(v) for v in P.power.exhaust)
    body.take(coarse.far_tube((x, y, z), (x - 0.12 * L, y + 0.1 * L, z - 0.98 * L), re, 4, "exhaust"))
    s0, s1 = P.wing.strut
    lev = lambda bag: bag.moved(at.Mi)                                                      # what stands in parked axes, taken back
    for s in (1, -1):
        m = A([1, s, 1])
        body.take(coarse.far_tube(A(s0) * m, A(s1) * m, 0.036, 4, "livery_plan"), lev(coarse.far_tube(info["root"] * m, (info["ax"] - [0, 0.10, 0]) * m, 0.042, 4, "livery_side")))
        w = Bag().take(coarse.far_wheel(info["ax"], info["ax"][2], float(q.width_main), n=6), coarse.far_body(info["main"], 5, 6).moved(np.array([[1, 0, 0, 0], [0, 1, 0, info["ax"][1]], [0, 0, 1, 0], [0, 0, 0, 1.0]])))
        body.take(lev(w if s > 0 else w.mirrored()))
    body.take(lev(Bag().take(coarse.far_wheel(info["na"], info["na"][2], float(q.width_nose), n=6), coarse.far_body(info["nose"], 5, 6), coarse.far_tube(info["top"], info["na"] + [0, 0, 0.15], 0.03, 4, "gear_leg"))))
    flap = coarse.far_flap(W, W.flap, ns=1, nw=7)
    return coarse.far_parts([body], [("flap_R", flap), ("flap_L", flap.mirrored())])


def foot_below(P):
    """The rudder's foot without what lies above the lower end of the rudder: its corners for the far shape."""
    a, b, c, _ = (A(v) for v in P.tail.foot)                                                # lower front, lower rear, upper rear
    z = float(P.tail.z_rudder[0]) + 0.01
    return [(a[0], z), a, b, b + (c - b) * (z - b[1]) / (c[1] - b[1])]


def wing_area(P, W):
    """Area of both sides out to the wing tips (the moulded tip counts with 95 % of its box)."""
    return W.pf.area() + 2 * 0.95 * float(P.wing.tip[0]) * float(W.pf.chord(W.pf.s1))


def glass_and_root(b, W, ws):
    """The fairing of the wing root must end short of the windshield's glass: least distance along the skin (m) -> [check row]."""
    q = W._fair["top"]
    q = q[(q[:, 0] > b.x0) & (q[:, 0] < b.x1)]
    return [verify.least("windshield keeps clear of the wing root fairing", 0.006, float(ws.g(q, np.stack([q[:, 0], b.t_of(q[:, 0], q[:, 2])], 1)).min()))]


def build(P, ctx):
    b, panes, parts = make_body(P, ctx)
    W, wings = make_wing(P, ctx, b)
    tails, F, H = make_tail(P, ctx, b)
    parts += wings + tails + make_nose(P, ctx, b) + make_interior(P, ctx, b, panes)
    legs, info = make_gear(P, ctx, b)
    parts += make_details(P, ctx, b, W, F, H, parts)
    parts += make_far(P, ctx, b, W, F, H, panes, next(p for p in tails if p.id == "dorsal"), info)
    out = unpinched(ctx.att.pose(parts) + legs)
    ctx.checks += verify.movers_clear(out, P) + verify.surface_travel(out, P, b, ctx.att) + verify.interior_inside(out, b, ctx.att) + verify.lining_closed(out, ctx.att) + verify.pane_bulges(b, panes[0]) + glass_and_root(b, W, panes[0]) + [verify.row("wing area", P.dims.wing_area, wing_area(P, W), 0.01 * float(P.dims.wing_area), "m2", "172S POH, p. 1-3")]
    return out
