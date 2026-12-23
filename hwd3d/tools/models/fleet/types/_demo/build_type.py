"""
Smoke test of the library: a small invented high-wing single, built with one call per part (the example of the API: copy what you need).  A kit of lib/ that is still a stub is drawn by a simple
stand-in (ctx.use), so the chain params -> parts -> .glb + meta -> packer -> renderer always runs.

    build.py _demo                 strut-braced single: propeller, flaps, ailerons, tabs, spoilers, elevators, rudder, fixed main legs, steered nose wheel that folds away behind two doors
    build.py _demo --opt=rotor     the same with a main and a tail rotor -> demo_rotor.glb
"""
from __future__ import annotations
import numpy as np

from lib import coarse, details, gear, glazing, interior, prop, rotor, tail, verify, wing
from lib.assemble import both, new_part, pivot
from lib.body import Body
from lib.kernel import Bag, Mesh, Outline, box, cylinder, grid_count, grid_surface, naca4c, planar_cap, revolve, rotation_about, superellipsoid

A = np.array
SRC = "[inf] smoke test"


# ------------------------------------------------------------------------------------------------ airframe, level axes
def make_body(P, ctx):
    q, d = P.glazing, P.doors
    b = Body(**P.body)
    ws = glazing.windshield(b, [glazing.limit_plan(q.ws_front, "aft"), glazing.limit_lean(*q.ws_post, "fwd"), glazing.limit_plan(q.ws_top, "fwd")], radii=q.ws_r, frame=q.frame, frame_out=q.strip, reveal=0.023)
    cabin = [*glazing.side_window(b, "door", q.door, 0, r=q.door_r, bars=[(*q.door_bar, 0.008)], reveal=0.023), *glazing.side_window(b, "rear", q.rear, 0, r=q.r, reveal=0.023),
             glazing.rear_window(b, [glazing.limit_lean(*q.back_front, "aft"), glazing.limit_side(q.back_sill, "above"), glazing.limit_plan(q.back_aft, "fwd")], radii=0.05, reveal=0.023)]
    x0, x1, h = P.gear.bay
    bay = Outline.rrect(0.5 * (x0 + x1), 0.0, 0.5 * (x1 - x0), float(h), 0.03)
    well = b.opening("bay", bay, "plan", -1)
    cut = b.skin([ws, *cabin, well], x0=P.power.cowl_end, around=120)                 # the cowling makes the skin ahead of it, with the same number of points round the section
    fus = new_part("fuselage", info={"length": f"{P.dims.length:.2f} m [inf]"})
    fus.add(cut["skin"], "livery_side").add(b.cap(1), "livery_side").add(b.reveal(cut["bay"], 0.02), "gear_bay")
    shield = new_part("windshield").take(glazing.glaze(b, ws, cut["windshield"], bulge=float(q.bulge)))
    panes = new_part("cabin_windows").take(*(glazing.glaze(b, o, cut[o.name]) for o in cabin))
    # what lies on the skin: doors, frames, rivet rows
    door, bag_ = Outline.poly(d.outline, d.r), Outline.poly(d.baggage, 0.05)
    lines = Bag()
    for side in (1, -1):
        lines.take(details.outline_seam(b, door, "side", side))
        for x, z in d.hinges:
            lines.take(details.hinge(*b.on_side(x, z, side)))
        lines.take(details.handle(*b.on_side(*d.handle, side)))
    lines.take(details.outline_seam(b, bag_, "side", -1), details.handle(*b.on_side(3.64, 1.27, -1), size=(0.06, 0.02), kind="ring"))
    t = np.linspace(0, 1, 160)
    for x in (4.10, 5.05, 6.05):
        lines.take(details.seam(b, np.stack([np.full_like(t, x), t], 1)), details.rivets(b, np.stack([np.full_like(t, x + 0.012), t], 1), axis="z"))
    for tt in (0.14, 0.25, 0.36, 0.64, 0.75, 0.86):
        lines.take(details.rivets(b, np.stack([np.linspace(4.15, 6.40, 80), np.full(80, tt)], 1), axis="x"))
    fus.take(lines)
    return b, [ws, *cabin], bay, [fus, shield, panes]


def make_wing(P, ctx, b):
    q = P.wing
    pf = wing.Planform(q.stations, [(0, naca4c(*q.section))])
    W = wing.Wing(pf, body=b)
    W.flap = W.slotted_flap(*q.y_flap, x_lo=q.flap_lo, x_lip=q.flap_lip, max=q.flap_max, settings=q.flap_settings, hinge=q.flap_hinge, travel=q.travel, corrugated=dict(zip(("pitch", "depth"), q.bead_flap)), tracks=(1.0, 2.2))
    ail = W.plain(*q.y_aileron, q.xh_aileron, "aileron", q.aileron_range, corrugated=dict(zip(("pitch", "depth"), q.bead_aileron)))
    W.tab(ail, *q.aileron_tab, gearing=q.tab_gearing, range=(-12, 12))
    W.spoiler(*q.spoiler, open=q.spoiler_open)
    length, droop = q.tip
    W.tip("drooped", length=float(length), droop=float(droop), lens=dict(x=(0.0, 0.16), up=0.09, lo=0.05, lamps=[(0.03, "navR", "green", 0.011, "out"), (0.10, "strobeR", "white", 0.010, "out")]))
    foot, height, aft = q.root
    W.root_fairing(foot, height, tail=float(aft))
    W.take(W.lamp_bay(*q.lamp_bay, lamps=[(3.38, "landR", "white", 0.028, "fwd"), (3.53, None, "white", 0.028, "fwd")]))
    W.take(W.seams(ribs=q.ribs, spars=q.spars, rivets=True))
    W.take(details.fuel_cap(*W.on_chord(1.55, 0.30)), details.tie_ring(*W.on_chord(2.45, 0.27, upper=False)))
    c = dict(zip(("length", "height"), q.strut_cuff))
    strut = W.strut(*q.strut, chord=q.strut_chord, t=float(q.strut_t), cuffs=c)
    parts = both(W.build() + [strut])
    small = Bag([])
    small.take(details.pitot(*W.on_chord(3.9, 0.30, upper=False)))                                     # one side only
    return W, parts, small


def make_tail(P, ctx, b):
    q = P.tail
    bead = dict(zip(("pitch", "depth"), q.bead))
    F = tail.fin(wing.Planform(q.fin, [(0, naca4c(0, 0, float(q.t_fin)))], axis="z"), body=b, fairing=dict(foot=0.03, height=0.03))
    tail.rudder(F, *q.z_rudder, q.xh_rudder, q.rudder_range, horn=dict(zip(("s", "x"), q.horn_rudder)), corrugated=bead, foot=q.foot)
    H = tail.stabiliser(wing.Planform(q.stab, [(0, naca4c(0, 0, float(q.t_stab)))]), body=b, fairing=dict(foot=q.root[0], height=q.root[1]))
    y0, y1, xt = q.elevator_tab
    el = tail.elevator(H, *q.y_elevator, q.xh_elevator, q.elevator_range, horn=dict(zip(("s", "x"), q.horn_elevator)), corrugated=bead, tab=dict(y0=y0, y1=y1, xt=xt, gearing=0.0, range=q.tab_range), inner=q.elevator_inner)
    parts = F.build() + H.build()[:1] + el + [tail.dorsal(b, F, q.dorsal)]
    by = {p.id: p for p in parts}
    top = F.pf.point(F.pf.s1, 0.30, 0.0)
    by["fin"].take(details.beacon(top + [-0.02, 0, 0.028], (0, 0, 1), "beaconTop", src=SRC))
    by["rudder"].take(details.nav_lamp(F.pf.point(1.72, 1.0, 0.0), (1, 0, 0), "tail", src=SRC))
    for k in (0.55, 0.8):                                                                              # on the surface that moves, not on the airframe
        w = details.wick(H.pf.point(1.60 * k, 1.0, 0.0))
        by["elevator_R"].take(w)
        by["elevator_L"].take(w.mirrored())
    return parts, F, H


def make_nose(P, ctx, b):
    """Cowl, exhaust, propeller."""
    q = P.power
    hub, n = A(q.hub, float), int(q.blades)
    R = 0.5 * float(q.dia)

    def cowl():
        y, z, hy, hz, r = q.inlets[0]
        x, ye, ze, re, L = q.exhaust
        return prop.cowling(b, inlets=[Outline.rrect(s * y, z, hy, hz, r) for s in (-1, 1)], exhaust=[dict(p=(x, ye, ze), d=(0.35, 0.0, -1.0), r=re, L=L)], louvres=[dict(x=1.35, z=1.0, side=s, n=6, size=(0.08, 0.006),
                            pitch=0.02) for s in (-1, 1)], spinner_r=float(q.spinner[0]) + 0.01, spinner_x=float(hub[0] + q.spinner[2]) + 0.006, spinner_z=float(hub[2]), split_z=float(q.split_z), x_back=float(q.cowl_end), step=0.06, around=120)

    def flat_front():
        return [new_part("cowling").add(b.cap(0), "livery_side").add(b.skin(x1=q.cowl_end, around=120)["skin"], "livery_side")]

    def screw():
        s = prop.spinner(q.spinner[0], q.spinner[1], n, back=float(q.spinner[2]))
        bl = prop.blade(R, [(0.2, 0.11), (0.6, 0.15), (1.0, 0.10)], [(0.2, 42.0), (0.75, 21.0), (1.0, 16.0)], bands=[(0.93, 1.0, "prop_tip")])
        return prop.propeller(n, hub, spinner=s, blade=bl, pitch=q.pitch, feather=float(q.feather), reverse=float(q.reverse), rpm=float(q.rpm_run))
    return ctx.use(cowl, flat_front) + ctx.use(screw, lambda: simple_propeller(q, hub, n, R))


def make_interior(P, ctx, b, panes):
    q = P.interior
    z = float(q.floor)
    ck, st, lin = new_part("cockpit_interior"), new_part("cabin_seats", qty=4), new_part("cabin_lining")
    for s in (-1, 1):
        for part, (x, y), back in zip((ck, st), q.seats, (0.56, 0.44)):
            part.take(ctx.use(lambda: interior.seat((x, s * y, z), w=0.44, back_h=back), lambda: simple_seat((x, s * y, z))))
    x, z0, z1 = q.panel
    ck.take(ctx.use(lambda: interior.panel(b, x, z0, z1, displays=[(-0.22, 1.36, 0.28, 0.19), (0.18, 1.36, 0.28, 0.19)]), lambda: Bag([(box([x, 0, 0.5 * (z0 + z1)], (0.03, 0.86, z1 - z0)), "panel_dark"),
                                                                                                                            (box([x + 0.02, -0.22, 1.36], (0.01, 0.28, 0.19)), "screen")])))
    ck.take(ctx.use(lambda: interior.glareshield(b, 1.76, x, z1), lambda: Bag([(box([1.88, 0, z1], (0.26, 0.86, 0.03)), "leather_glareshield")])))
    ck.take(*(ctx.use(lambda: interior.yoke((x + 0.16, s * 0.27, 1.27)), lambda: Bag([(cylinder((x, s * 0.27, 1.27), (x + 0.16, s * 0.27, 1.27), 0.012, n=10), "black")])) for s in (-1, 1)))
    lin.take(ctx.use(lambda: interior.cabin_lining(b, 1.80, 4.50, z, offset=0.02, openings=panes, grow=-0.003), lambda: Bag([(planar_cap([(1.8, -0.4, z), (4.3, -0.3, z), (4.3, 0.3, z), (1.8, 0.4, z)], (0, 0, 1)), "carpet")])))
    return [p for p in (ck, st, lin) if p.meshes]


# ------------------------------------------------------------------------------------------------ parked axes: the tyres stand on z = 0
def make_gear(P, ctx, b, bay):
    q, att = P.gear, ctx.att
    dm, wm = (float(v) for v in q.tyre_main)
    dn, wn = (float(v) for v in q.tyre_nose)
    ax = A([q.main[0], q.main[1], dm / 2 - 0.006])
    main = new_part("gear_main_R").take(gear.spring_leg(att.point(q.main_root), ax, q.leg, bow=0.03, step=dict(at=0.35, size=(0.12, 0.07))), gear.wheel_set(ax, dm, wm, float(q.rim_main)))
    top = att.point(q.nose_top)
    na = A([float(q.nose), 0.0, dn / 2 - 0.006])
    leg = gear.oleo_nose(top, na, "two", tyre_d=dn, tyre_w=wn, rim_d=float(q.rim_nose), pedal_deg=float(q.pedal), lamp=dict(p=top + 0.45 * (na - top) + [-0.05, 0, 0], r=0.03, src=SRC))
    u = (na - top) / np.linalg.norm(na - top)
    br = gear.brace("nose", "gear_nose", top + q.brace_a, top + float(q.brace_b) * u, *(float(v) for v in q.brace_links), (0, 1, 0), (1.0, 0, 0))
    x0, x1, h = (float(v) for v in q.bay)
    hinge = [A([*b.on_belly(x, h)[0]]) for x in (x0 + 0.02, x1 - 0.02)]
    half = Outline.poly([(x0 + 0.004, 0.003), (x1 - 0.004, 0.003), (x1 - 0.004, h - 0.004), (x0 + 0.004, h - 0.004)], (0.0, 0.0, 0.02, 0.02))
    door = gear.gear_door("nose_R", b, half, hinge, float(q.door_open), seq="down")
    lined = Bag([]).take(gear.well(b, bay, 0.345))
    return both([main]) + gear.retract_leg("gear_nose", top, (0, 1, 0), float(q.retract), leg, braces=[br]), both(att.pose([door])), lined


def make_rotor(P, ctx):
    q = P.rotor
    hub, R = A(q.hub, float), float(q.dia) / 2

    def lib():
        t = rotor.tail_rotor(2, float(q.tail_dia) / 2, 0.12, q.tail_hub, axis=(0, 1, 0), ratio=float(q.ratio))
        m = new_part("mast").take(rotor.mast((hub[0], 0, 1.95), hub, 0.04))
        return rotor.main_rotor("teeter", int(q.blades), R, float(q.chord), -6.0, droop=float(q.droop), cone=float(q.cone), hub=hub, rpm=float(q.rpm)) + (t if isinstance(t, list) else [t]) + [m]
    return ctx.use(lib, lambda: simple_rotor(P))


def make_far(P, ctx, b, W, F, H, panes, dorsal, rotor_on):
    """Far shape L3; the wheels stand level here too, the tilt is small at 40 mm."""
    q, body = P.gear, Bag([])
    body.take(coarse.far_body(b, 13, 16), glazing.far_panes(b, panes, step=0.4), coarse.far_wing(W, ns=1, nw=7, without=[W.flap]), coarse.far_surf(dorsal.surf, np.linspace(*dorsal.surf.ulim, 4), (-1.0, -0.55, 0.0, 0.55, 1.0)),
              coarse.far_plate(P.tail.foot, 0.05), coarse.far_wing(F, ns=1, nw=7), coarse.far_wing(H, ns=1, nw=7))
    s0, s1 = P.wing.strut
    hub = A(P.power.hub, float)
    body.add(revolve([(-0.235, 0.0), (-0.15, 0.085), (-0.02, 0.145), (0.10, 0.158)], n=8, axis_origin=hub, axis_dir=(1, 0, 0)), "slot_accent")
    up = lambda p: A([p[0], p[1], ctx.att.level(p)[2]])
    ax = up((q.main[0], q.main[1], 0.5 * q.tyre_main[0]))
    for s in (1, -1):
        m = A([1, s, 1])
        body.take(coarse.far_tube(A(s0) * m, A(s1) * m, 0.035, 4, "livery_plan"), coarse.far_wheel(ax * m, 0.5 * q.tyre_main[0], q.tyre_main[1], n=9), coarse.far_tube(A(q.main_root) * m, ax * m, 0.025, 4))
    na = up((q.nose, 0.0, 0.5 * q.tyre_nose[0]))
    nose = Bag([]).take(coarse.far_wheel(na, 0.5 * q.tyre_nose[0], q.tyre_nose[1], n=9), coarse.far_tube(q.nose_top, na + [0.05, 0, 0.12], 0.028, 4, "gear_leg"),
                         coarse.far_plate([(na[0] + x, na[2] + z) for x, z in ((0.14, 0.17), (0.27, 0.18), (0.20, 0.33))], 0.03, "gear_leg"))       # the scissors
    x, y, z, r, L = P.power.exhaust
    body.take(coarse.far_tube((x - 0.02, y, z + 0.04), (x + 0.34 * L, y, z - 0.9 * L), r, 4, "exhaust"))
    x0, x1, h = (float(v) for v in q.bay)
    z0, z1 = (float(b.on_belly(x, h)[0][2]) for x in (x0, x1))
    for s in (1, -1):                                                                       # the open doors; under the leg, they leave with it
        nose.take(coarse.far_plate([(x0, z0), (x1, z1), (x1, z1 - h), (x0, z0 - h)], 0.012, y=s * h))
    flap = coarse.far_flap(W, W.flap, ns=1, nw=7)
    movers = [("gear_nose", nose), ("flap_R", flap), ("flap_L", flap.mirrored())]
    if rotor_on:
        r = P.rotor
        H, R = A(r.hub, float), 0.5 * float(r.dia)
        movers.append(("rotor_main", Bag([(box(H, (0.5, 0.12, 0.08)), "blade_grey")])))
        for k, s in ((1, -1.0), (2, 1.0)):
            e = A([s, 0, 0])
            M = rotation_about(np.cross([0, 0, 1.0], e), np.radians(float(r.droop)), H)
            movers.append((f"rblade_{k}", Bag([(box(H + e * 0.5 * R, (R - 0.25, float(r.chord), 0.03)), "blade_black")]).moved(M)))
    return coarse.far_parts([body], movers)


def build(P, ctx):
    rotor_on = "rotor" in ctx.options
    b, panes, bay, parts = make_body(P, ctx)
    ctx.body = b
    W, wings, small = make_wing(P, ctx, b)
    tails, F, H = make_tail(P, ctx, b)
    dorsal = next(p for p in tails if p.id == "dorsal")
    legs, doors, lined = make_gear(P, ctx, b, bay)
    parts[0].take(lined)
    parts += wings + tails + make_nose(P, ctx, b) + make_interior(P, ctx, b, panes)
    if rotor_on:
        parts += make_rotor(P, ctx)
    top = A([P.tail.fin[-1][1] + 0.30 * P.tail.fin[-1][2], 0.0, P.tail.fin[-1][0]])
    fit = new_part("details_small", detail=True).take(small, details.antenna_vee(top + [-0.05, 0, 0.02], L=0.34), details.antenna_whip(*b.on_top(3.95, 0.0)), details.antenna_whip(*b.on_top(4.75, 0.0), L=0.3))
    fit.take(details.antenna_blade(*b.on_belly(3.6, 0.0), h=0.12, chord=0.09))
    parts += [fit] + make_far(P, ctx, b, W, F, H, panes, dorsal, rotor_on)
    out = ctx.att.pose(parts) + legs + doors                          # the airframe is posed, the gear is built where it stands
    ctx.checks += verify.movers_clear(out, P) + verify.surface_travel(out, P, b, ctx.att) + verify.gear_sweep(out, P, b, W, ctx.att, wells=[(b, bay)]) + verify.interior_inside(out, b, ctx.att) + verify.lining_closed(out, ctx.att) + verify.planform_area(W, P)
    return out


# ------------------------------------------------------------------------------------------------ stand-ins for kits that are still stubs
def simple_propeller(q, hub, n, R):
    hp = new_part("propeller", pivot("spin", hub, (-1, 0, 0), rpm=q.rpm_run, blades=n))
    hp.add(revolve([(-0.29, 0.0), (-0.26, 0.035), (-0.16, 0.09), (0.0, 0.142), (0.10, 0.155), (0.125, 0.155), (0.125, 0.0)], n=grid_count(48), axis_origin=hub, axis_dir=(1, 0, 0)), "slot_accent")
    out = [hp]
    for k in range(n):
        M = rotation_about((-1, 0, 0), 2 * np.pi * k / n, hub)
        rr, t = np.linspace(0.13, R, 17), np.linspace(0, 2 * np.pi, 20, endpoint=False)
        rows = []
        for r in rr:
            f = r / R
            c, th, be = np.interp(f, [0.15, 0.6, 0.95, 1.0], [0.09, 0.15, 0.11, 0.03]), 0.010 * (1.25 - f) + 0.002, np.radians(np.interp(f, [0.15, 0.75, 1], [48, 21, 16]))
            u, v = 0.5 * c * np.cos(t), th * np.sin(t)
            rows.append(np.stack([hub[0] - u * np.sin(be) + v * np.cos(be), hub[1] + u * np.cos(be) + v * np.sin(be), np.full_like(t, hub[2] + r)], 1))
        m = grid_surface(A(rows), close_v=True)
        m = m if np.sum((m.V - A([hub[0], hub[1], 0])) * m.N * [1, 1, 0]) > 0 else m.flipped()
        m = Mesh.merge([m, planar_cap(rows[-1], (0, 0, 1))])
        out.append(new_part(f"blade_{k + 1}", pivot("pitch", hub, M[:3, :3] @ A([0, 0, 1.0]), feather=q.feather, reverse=q.reverse)).add(m.transformed(M), "prop_blade"))
    return out


def simple_seat(p):
    s = lambda c, r: superellipsoid(A(p) + c, r, e=(0.4, 0.4), nu=9, nv=14)
    return Bag([(s([0.24, 0, 0.26], (0.25, 0.21, 0.07)), "leather"), (s([0.50, 0, 0.52], (0.06, 0.20, 0.28)), "leather"), (s([0.55, 0, 0.84], (0.04, 0.11, 0.07)), "leather"),
                (box(A(p) + [0.25, 0, 0.10], (0.35, 0.30, 0.18)), "leather_crew_shell")])


def simple_rotor(P):
    q = P.rotor
    hub, R = A(q.hub, float), float(q.dia) / 2
    h = new_part("rotor_main", pivot("rotor", hub, (0, 0, 1), role="main", ratio=1.0, rpm=q.rpm, blades=q.blades))
    h.add(box(hub, (0.50, 0.12, 0.08)), "blade_grey").add(cylinder(hub - [0, 0, 0.10], hub + [0, 0, 0.08], 0.05, n=20), "steel")
    out = [h]
    for k in range(int(q.blades)):
        r = -A([np.cos(2 * np.pi * k / q.blades), np.sin(2 * np.pi * k / q.blades), 0.0])              # blade 1 forward
        a = np.cross([0, 0, 1.0], r)
        m = box(hub + r * (0.25 + 0.5 * (R - 0.25)), (R - 0.25, float(q.chord), 0.03), R=np.stack([r, np.cross([0, 0, 1.0], r), [0, 0, 1.0]], 1))
        out.append(new_part(f"rblade_{k + 1}", pivot("blade_flap", hub, a, droop=q.droop, cone=q.cone)).add(m.transformed(rotation_about(a, np.radians(float(q.droop)), hub)), "blade_black"))
    th = A(q.tail_hub, float)
    t = new_part("rotor_tail", pivot("rotor", th, (0, 1, 0), role="tail", ratio=q.ratio, rpm=float(q.rpm * q.ratio), blades=2))
    t.add(box(th, (0.12, 0.015, float(q.tail_dia))), "blade_white").add(cylinder(th, th + [0, 0.24, 0], 0.03, n=16), "steel")
    return out + [t, new_part("mast").add(cylinder([hub[0], 0, 1.95], hub - [0, 0, 0.08], 0.045, n=20), "steel")]
