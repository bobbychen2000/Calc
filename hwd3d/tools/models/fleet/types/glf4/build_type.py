"""
Gulfstream G-IV-SP: the calls that turn params.py into parts (package T3).  What suits both jets comes from the Phenom's builder (J): the hull with its wing fairing, winglets, engines, screws.

  airframe in level axes: make_body, make_wing, make_tail, J.make_engines, make_interior, make_details, make_far    ->    ctx.att.pose()
  gear in parked axes: make_gear (the tyres stand on z = 0)
"""
from __future__ import annotations
import numpy as np

from lib import coarse, details, gear, glazing, interior, tail, verify, wing
from lib.assemble import both, new_part
from lib.body import Body, tidy, unpinched
from lib.kernel import Bag, Mesh, Opening, Outline, grid_count, naca4c, planar_cap
from lib.params import type_module
from lib.surf import rounded_and

J = type_module("e55p", "build_type")
A, shape, quad = np.array, J.shape, J.quad


# ------------------------------------------------------------------------------------------------ fuselage, level axes
def oval(x, z, w, h, n=42):
    """A cabin window: an ellipse w wide and h high."""
    return J.ellipse(float(x), float(z), 0.5 * float(w), 0.5 * float(h), n)


def openings(P, b):
    """[four panes of the flight deck], [cabin windows]"""
    g = P.glazing
    o = shape(g.shield, g.shield_r)
    w, r = float(g.post), float(g.post_r)
    pane = glazing.windshield(b, [lambda R: rounded_and(o.sdf(R[:, 0], R[:, 2]), w - np.abs(R[:, 1]), r)], frame=g.seal, reveal=0.030)
    crew = glazing.side_window(b, "crew", shape(g.crew, g.crew_r), 0, frame=g.seal, reveal=0.030, frame_material="gloss_black", glass="glass_windshield")
    cabin = [v for i, x in enumerate(g.cabin_x) for v in glazing.side_window(b, f"cabin{i}", oval(x, g.cabin_z, *g.window), 0, frame=g.ring, reveal=0.045, frame_material="metal")]
    return [pane, *crew], cabin


def bays(P):
    """(nose bay (x, y), wheel bay beside the centre line (x, |y|), the leg's trough in the wing (x, |y|))"""
    q = P.gear
    x0, x1, h, r = (float(v) for v in q.nose_bay)
    return Outline.rrect(0.5 * (x0 + x1), 0.0, 0.5 * (x1 - x0), h, r), shape(q.bay, q.bay_r), shape(q.trough, q.leg_door_r)


def make_body(P, ctx):
    b = J.hull(P)
    ctx.body = b
    deck, cabin = openings(P, b)
    nose, wheel, trough = bays(P)
    lower = lambda R: R[:, 2] - b._fz(R[:, 0])                                          # below the fairing's middle: the hull above it lies over the same plan
    holes = [b.opening("nose_bay", nose, "plan", -1),
             Opening("main_bay", b.metric(lambda R: np.maximum(np.minimum(wheel.sdf(R[:, 0], np.abs(R[:, 1])), trough.sdf(R[:, 0], np.abs(R[:, 1]))), lower(R))), 0.02)]
    pc = b.skin([*deck, *cabin, *holes], step=0.26, sag=0.0016)
    fus = new_part("fuselage", info={"length": f"{P.dims.length:.2f} m over the tailplane [obs]"})
    fus.add(tidy(pc["skin"], 0.005), "livery_side").add(b.reveal(pc["nose_bay"], 0.025), "gear_bay").add(J.rim_only(b.reveal(pc["main_bay"], 0.025), lambda x, y: np.minimum(wheel.sdf(x, y), trough.sdf(x, y))), "gear_bay")
    shield = new_part("windshield").take(*(glazing.glaze(b, o, pc[o.name]) for o in deck))
    panes = new_part("cabin_windows").take(*(glazing.glaze(b, o, pc[o.name]) for o in cabin))
    q = P.gear
    fus.take(gear.well(b, nose, float(q.nose_deep)))
    lines = new_part("details_lines", detail=True).take(skin_lines(P, b))
    return b, [*deck, *cabin], [fus, shield, panes, lines]


def skin_lines(P, b):
    """Panel lines, doors, handles, screws of the windshield frame."""
    d, g, q, out = P.doors, P.glazing, P.details, Bag()
    f = shape(g.frame, g.frame_r)
    out.take(J.frame_line(b, float(d.radome[0]), float(d.radome[1])), *(J.frame_line(b, float(x)) for x in q.joints[1:]))
    out.take(details.outline_seam(b, shape(d.outline, d.r), "side", -1, w=0.009, material="seal"), *(details.handle(*b.on_side(x, z, -1), size=(L, 0.045)) for x, z, L in d.handle))
    out.take(details.outline_seam(b, shape(d.baggage, d.baggage_r), "side", -1, w=0.006))
    hx, hz, r = (float(v) for v in d.exit_size)
    for s in (1, -1):
        out.take(details.seam(b, J.to_crown(b, J.skin_path(b, f, s)[0], float(g.frame_front)), w=0.005, lift=0.0022))                  # (over the facets of the skin, which lie up to 1.6 mm over the hollow ahead of the windshield)
        for o, gap, front in ((f, 0.024, float(g.frame_front)), (shape(g.crew, g.crew_r), -0.026, None), (shape(g.shield, g.shield_r), -0.026, None)):
            out.take(J.skin_dots(b, o, s, gap, 0.060, r=0.0050, front=front, lift=0.0018))
        for x in d.exits:                                                                       # over-wing exits: the frame round two of the windows
            out.take(details.outline_seam(b, Outline.rrect(float(x), float(g.cabin_z), hx, hz, r), "side", s, w=0.005))
    return out


# ------------------------------------------------------------------------------------------------ wing
def make_wing(P, ctx, b):
    q = P.wing
    W = wing.Wing(J.planform(P), body=b)
    W.flap = W.fowler_flap(*q.flap, x_lo=tuple(q.flap_lo), x_lip=tuple(q.flap_lip), max=q.flap_max, settings=q.flap_set, travel=(float(q.travel), 0.0), gap=float(q.gap), aft_first=2.0)
    ail = W.plain(*q.y_aileron, float(q.xh_aileron), "aileron", q.aileron_range, gap=float(q.gap))
    y0, y1, xt = q.aileron_tab
    W.tab(ail, y0, y1, xt, gearing=0.0, range=q.aileron_tab_range)
    lid, = W.spoiler(*q.spoiler, open=q.spoiler_open)
    nose, wheel, trough = bays(P)
    W.opening("trough", trough, upper=False, depth=0.02)
    W._tip = J.winglet(W.pf, *(float(v) for v in q.winglet), q.winglet_rows, around=41)
    y0, y1, up, low = q.edge
    W.boots(float(y0), float(y1), float(up), float(low), material="inlet_lip", r=0.006)
    y0, y1, up, low = q.light
    W.take(W.lamp_bay(y0, y1, up, low, lamps=[(float(q.light_r[0]), "landR", "white", float(q.light_r[1]), "fwd")], r=0.06))
    y0, y1, up, low = q.lens
    s0, s1, s2 = q.lamps
    W.take(W.lamp_bay(y0, y1, up, low, lamps=[(s0, "strobeR", "white", 0.030, "fwd"), (s1, "navR", "green", 0.020, "fwd"), (s2, None, "green", 0.018, "fwd")], r=0.03))
    W.root_fairing([tuple(r) for r in q.root], [tuple(r) for r in q.root_height], tail=float(q.root_tail), steps=9)
    out = lambda R: np.minimum(trough.sdf(R[:, 0], R[:, 1]), wheel.sdf(R[:, 0], R[:, 1]))
    f = lambda m: np.where(m.V[:, 2] < W.pf.h(np.abs(m.V[:, 1])) + 0.02, out(m.V), 1.0)
    W._fair_bag.meshes[:] = [(J.trimmed(m, f), mt) for m, mt in W._fair_bag.meshes]
    W.belly = J.lower_skin(b, W, (wheel.lo[0] - 0.1, wheel.hi[0] + 0.1, max(wheel.lo[1] - 0.1, 0.02), trough.hi[1] + 0.1))
    W.take(gear.well(W.belly, J.grow(trough, 0.004), float(P.gear.bay_deep[1])), gear.well(W.belly, J.grow(wheel, 0.004), float(P.gear.bay_deep[0])))
    W.take(W.seams(ribs=q.ribs, spars=q.spars))
    # vortex generators on the outer wing, NACA vent under it
    y0, y1, xc, n = (float(v) for v in q.generators)
    p, nn = W.on_chord(np.linspace(y0, y1, int(n)), xc)
    W.generators = details.vortex_generators(p, nn, size=(0.050, 0.022), angle=18.0, alternate=False, material="livery_plan")
    p, nn = W.on_skin(*q.vent, upper=False)
    W.generators.take(details.louvre(p, nn, n_slots=0, size=(0.22, 0.09)))
    ctx.root = [(9.7, 0.35), (14.6, 0.30)]
    ride = J.track_fairings(W, q.tracks, lambda y: np.interp(y, q.flap, q.flap_lo), ahead=0.025, behind=0.060, under=0.009)
    parts = W.build(step=0.32, around=73)
    J.spoiler_panels(W, lid, q.spoiler, 3)
    next(p for p in parts if p.id == "wing_R").add(J.shroud_end(W, W.flap, float(q.xh_aileron) - 0.05), "livery_plan")
    J.bay_rims(W, next(p for p in parts if p.id == "wing_R"), lambda x, y: np.minimum(wheel.sdf(x, y), trough.sdf(x, y)))
    W.flap.take(ride)
    W.flap.meshes[:] = [(Mesh(m.V + [0.002, 0.0, -0.0012], m.F, m.N), mt) for m, mt in W.flap.meshes]          # 1 mm of air between its nose and the shroud's lip: a flap of 6 m lies closer than L0 is exact
    J.ease(W.flap)
    parts = J.fixed_tab(parts, "aileron_tab_R", "aileron_R")
    return W, both([q for p in parts for q in (J.fine(p, 0.170, ("gloss_black",)) if p.id == "wing_R" else [p])])


# ------------------------------------------------------------------------------------------------ tail
def make_tail(P, ctx, b):
    q = P.tail
    F = tail.fin(wing.Planform(q.fin, [(z, naca4c(0, 0, t)) for z, t in q.t_fin], axis="z"), body=b, tip=None, fairing=dict(foot=float(q.root[0]), height=float(q.root[1])))
    J.rudder(F, q)
    F.take(J.fin_lid(F))                                                                      # the fin is as wide as the bullet that sits on it
    B = J.bullet_body(q)
    H = tail.stabiliser(wing.Planform(q.stab, [(y, naca4c(0, 0, float(t))) for y, t in zip((0.0, 4.45), q.t_stab)]), body=B, tip_kw=dict(zip(("length", "rake", "te"), (float(v) for v in q.stab_tip))), fairing=dict(foot=0.040, height=0.040, steps=9))
    y0, y1, xt = q.elevator_tab
    el = tail.elevator(H, *q.y_elevator, tuple(q.xh_elevator), q.elevator_range, horn=dict(zip(("s", "x"), q.horn)), tab=dict(y0=y0, y1=y1, xt=xt, gearing=0.0, range=q.elevator_tab_range), tab_side="both", gap=float(q.gap))
    y0, y1, up, low = q.edge
    H.boots(float(y0), float(y1), float(up), float(low), material="inlet_lip", r=0.006)
    H.take(H.seams(ribs=(1.2, 2.6), spars=(0.22,)))
    F.take(F.seams(ribs=(2.55, 3.75), spars=(0.20,)))
    parts = F.build(step=0.32, around=73) + H.build(step=0.32, around=73)[:1] + el
    parts += [J.split_bullet(B, q, F, H, parts), tail.dorsal(b, F, q.dorsal, half=[tuple(r) for r in q.dorsal_half], foot=0.12)]
    return parts, F, H, B


# ------------------------------------------------------------------------------------------------ cabin
def make_interior(P, ctx, b, panes):
    q, b = P.interior, Body(**P.body)                                                             # the pressure hull without the fairing under it
    z = float(q.floor)
    ck, st, lin = new_part("cockpit_interior"), new_part("cabin_seats", qty=6), new_part("cabin_lining")
    x, y = q.crew
    for s in (-1, 1):
        ck.take(interior.seat((x, s * y, z), w=0.50, back_h=0.68, recline=12.0, base=0.30))
    for x, y, sg in q.seats:
        for s in (-1, 1):
            g = interior.seat((float(x), s * float(y), z), w=0.54, back_h=0.68, recline=16.0, base=0.26, harness=False)
            st.take(g if sg < 0 else g.moved(J.turn_round(float(x), s * float(y))))
    x, z0, z1 = (float(v) for v in q.panel)
    ck.take(interior.panel(b, x, z0, z1, displays=[(v, z1 - 0.20, 0.20, 0.20) for v in (-0.65, -0.40, -0.13, 0.13, 0.40, 0.65)]), interior.glareshield(b, *(float(v) for v in q.shield)))
    for s in (-1, 1):
        ck.take(interior.yoke((x + 0.27, s * float(q.crew[1]), z1 - 0.34), w=0.33))
    ck.take(J.deck_fittings(P, b, z))
    wall = Outline.rrect(0.0, z + 0.90, 0.32, 0.90, 0.10)                                         # the bulkhead behind the flight deck, with a doorway
    lin.take(interior.cabin_lining(b, 2.02, float(q.rear), [(2.02, float(q.nose_floor)), (float(q.step), z)], offset=0.038, openings=panes, step=0.20, around=52, bulkheads=(float(q.rear) - 0.01,), grow=-0.003), interior.bulkhead(b, float(q.divider), z0=z, door=wall, gap=0.042))
    return [ck, st, lin]


# ------------------------------------------------------------------------------------------------ gear, parked axes
def twin_tyres(part, axle, twin, d, w, rim, n):
    """The tyres of a twin axle drawn anew with two grooves each, n segments round: six of them, each also in a round copy for the air, are the largest share of the coarser levels."""
    part.meshes[:] = [(m, mt) for m, mt in part.meshes if not mt.startswith("tire")]
    for s in (-1, 1):
        for m, mt in gear.tyre(axle + [0, 0.5 * s * float(twin), 0], axle[2], w, 0.5 * float(rim), grooves=(-0.20, 0.20), squat=0.5 * d - axle[2], n=n).meshes:
            part.add(m, mt)


def make_gear(P, ctx, b, W):
    q, att = P.gear, ctx.att
    nose_o, wheel, trough = bays(P)
    dm, wm = float(q.tyre_main), float(q.width_main)
    ax = A([q.main[0], q.main[1], q.axle_main], float)
    T = att.point(A([*q.trunnion], float))
    ang, axis = float(q.main_angle), (1.0, 0, 0)
    leg = gear.main_leg("oleo", T, ax, dm, wm, float(q.rim_main), twin=float(q.twin), r=float(q.leg_r), r_piston=0.050, stroke_shown=0.17, span=0.14, n=36, holes=8, bolts=6)
    twin_tyres(leg, ax, q.twin, dm, wm, q.rim_main, 32)
    door = gear.leg_door(W.belly, shape(q.leg_door, q.leg_door_r), A(q.trunnion, float), axis, ang, t=0.020)
    door.add(*J.shut_edges(door.meshes, 0.020))
    x, y, z, down, l1, l2 = (float(v) for v in q.brace)
    d = (ax - T) / np.linalg.norm(ax - T)
    br = gear.brace("main_R", "gear_main_R", att.point(A([x, y, z])), T + down * d, l1, l2, axis, (0, 0, 1.0), r=0.026)
    main = gear.retract_leg("gear_main_R", T, axis, ang, leg, braces=[br])
    main[0].take(door.moved(att.M))
    dn, wn = float(q.tyre_nose), float(q.width_nose)
    na = A([q.nose, 0.0, q.axle_nose], float)
    top = att.point(A([*q.nose_top], float))
    y, r, up = (float(v) for v in P.lamps.taxi)
    k = top + (na[2] + up - top[2]) / (na[2] - top[2]) * (na - top)
    legn = gear.oleo_nose(top, na, "twin", twin=float(q.nose_twin), tyre_d=dn, tyre_w=wn, rim_d=float(q.rim_nose), r_cyl=0.072, r_piston=0.045, stroke_shown=0.24, pedal_deg=float(q.pedal), n=32, holes=8, bolts=0,
                          lamp=[dict(p=k + [-0.115, s * y, 0.0], r=r, src="[obs] two round lamps on the nose leg; [inf] place") for s in (-1, 1)])
    nose = gear.retract_leg("gear_nose", top, (0, 1.0, 0), float(q.nose_angle), legn)
    twin_tyres(next(p for p in nose if p.id == "nose_steer"), na, q.nose_twin, dn, wn, q.rim_nose, 28)
    for s in (-1.0, 1.0):                                                                          # the inner side of a nose wheel is closed: no brake hides it
        next(p for p in nose if p.id == "nose_steer").add(details.rev([(0.012, 0.475 * float(q.rim_nose) - 0.002), (0.020, 0.030)], na + [0, 0.5 * s * float(q.nose_twin), 0], (0, -s, 0), 32), "wheel_main")
    x0, x1, h, _ = (float(v) for v in q.nose_bay)
    xs = float(q.nose_split)
    doors = []
    for name, a, c, seq in (("nose_R", xs + 0.004, x1 - 0.006, "down"), ("nose_front_R", x0 + 0.006, xs - 0.004, "transit")):
        o = Outline.poly([(a, 0.005), (c, 0.005), (c, h - 0.006), (a, h - 0.006)], (0.0, 0.0, 0.05 if c > xs else 0.0, 0.0 if c > xs else 0.05))
        doors.append(gear.gear_door(name, b, o, [A([*b.on_belly(v, h - 0.004)[0]]) for v in (a + 0.05, c - 0.05)], float(q.nose_door_open), seq=seq, t=0.012))
        doors[-1].add(*J.shut_edges(doors[-1].meshes, 0.012))
    o = Outline(wheel.mid + (wheel.pts - wheel.mid) * [0.990, 0.990])                             # inner main door: hinged beside the centre line, shut while the leg is down
    doors.append(gear.gear_door("main_R", W.belly, o, [W.belly.P(A([[v, 0.060]]))[0] for v in (13.62, 14.30)], -float(q.door_open), seq="transit", t=0.018))
    doors[-1].add(*J.shut_edges(doors[-1].meshes, 0.018))
    parts = J.fine_gear(gear.turning(main + nose))
    return both(parts), both(att.pose(doors)), dict(ax=ax, na=na, T=T, top=top, doors=doors, leg_door=door)


# ------------------------------------------------------------------------------------------------ fittings, level axes
def make_details(P, ctx, b, W, F, H, B, n, parts):
    q, la = P.details, P.lamps
    by = {p.id: p for p in parts}
    fit, big = new_part("details_small", detail=True), new_part("details", detail=True)
    fl = lambda r: tuple(float(v) for v in r)
    fit.take(W.generators, W.generators.mirrored())
    # ---- antennas
    for x, h, c in map(fl, q.vhf):
        big.add(J.blade(*b.on_top(x), h, c, 30.0), "livery_side")
    for x, h, c in map(fl, q.blades):
        fit.add(J.blade(*b.on_top(x), h, c, 35.0), "livery_side")
    for x, L, w, h in map(fl, q.pucks):
        fit.take(details.puck(*b.on_top(x), size=(L, w, h), material="livery_side"))
    for x, h, c in map(fl, q.belly_blade):
        big.add(J.blade(*b.on_belly(x), h, c, 28.0), "livery_side")
    for x, h, c in map(fl, q.belly_small):
        fit.add(J.blade(*b.on_belly(x), h, c, 30.0), "livery_side")
    # ---- nose: pitot tubes, vanes, static plates, ice detectors, outflow valve and grille
    for s in (1, -1):
        x, y = fl(q.pitots)
        fit.take(details.pitot(*b.on_top(x, s * y), kind="L", size=(0.115, 0.17)))
        fit.take(details.pitot(*b.on_side(*fl(q.standby), s), kind="L", size=(0.095, 0.15)), details.aoa_vane(*b.on_side(*fl(q.vane), s), L=0.11))
        p, nn = b.on_side(*fl(q.statics), s)
        fit.add(details.rev([(-0.002, 0.050), (0.0010, 0.050), (0.0016, 0.046), (0.0016, 0.0)], p, nn, 30), "metal")
        x, y = fl(q.ice)
        p, nn = b.on_top(x, s * y)
        fit.add(details.rod(p - 0.004 * nn, p + 0.040 * nn, 0.010), "steel_dark")
    x, z, w, h = fl(q.outflow)
    p, nn = b.on_side(x, z, 1)
    a, l_, nn = details.axes_of(nn)
    o = Outline.rrect(0.0, 0.0, 0.5 * w, 0.5 * h, 0.05).pts
    fit.take(details.outline_seam(b, Outline(o + [x, z]), "side", 1, w=0.010, material="seal"), details.louvre(p, nn, n_slots=2, size=(0.8 * h, 0.030), pitch=0.10))
    x, z, r = fl(q.grille)
    fit.take(details.louvre(*b.on_side(x, z, 1), n_slots=8, size=(1.6 * r, 0.014), pitch=0.026))
    # ---- tail cone: exhaust of the auxiliary power unit, oval outlets, louvres, stinger
    x, z, r = fl(q.apu)
    p, nn = b.on_side(x, z, 1)
    k = details.u1(nn + A([0.9, 0, 0]))
    big.add(details.rev([(-0.10, r), (0.055, r), (0.060, 0.96 * r), (0.055, 0.92 * r), (-0.05, 0.92 * r)], p, k, 40), "exhaust").add(details.rev([(-0.05, 0.92 * r), (-0.05, 0.0)], p, k, 40), "exhaust_soot")
    x, z, hx, hz = fl(q.exchanger)
    for s in (1, -1):
        p, nn = b.on_side(x, z, s)
        a, l_, m = details.axes_of(nn)
        t = 2 * np.pi * np.arange(56) / 56
        e = (np.abs(np.cos(t)) ** 2.6 + np.abs(np.sin(t)) ** 2.6) ** (-1 / 2.6)
        ring = lambda f, h: p + (f * hx * e * np.cos(t))[:, None] * a + (f * hz * e * np.sin(t))[:, None] * l_ + h * m
        fit.add(details.surface(A([ring(1.10, -0.012), ring(1.06, 0.012), ring(1.0, 0.016), ring(0.94, 0.006), ring(0.90, -0.02)]), True, m), "metal").add(details.fan(ring(0.93, 0.004), m), "inlet_dark")
        x2, z2 = fl(q.louvre)
        fit.take(details.louvre(*b.on_side(x2, z2, s), n_slots=7, size=(0.15, 0.012), pitch=0.030))
    x, z, L, r = fl(q.stinger)
    big.add(details.rev([(-0.05, r), (0.0, r), (0.45 * L, 0.72 * r), (0.90 * L, 0.30 * r), (L, 0.0)], A([x, 0.0, z]), (1.0, 0, 0), 20), "metal")
    # ---- lamps
    big.take(details.nav_lamp(A([x + 0.02, 0.0, z + 0.055]), (1.0, 0, 0.25), "tail", r=0.024, h=0.026, src="[obs] in the tail cone; [inf] place"), details.strobe(A([x + 0.02, 0.0, z - 0.055]), (1.0, 0, -0.25), "strobeTail", r=0.024, h=0.028, src="[obs] in the tail cone; [inf] place"))
    x = float(la.beacon[0])
    big.take(details.beacon(A([x, 0.0, float(B.z_top(x)) - 0.004]), (0, 0, 1.0), "beaconTop", r=0.045, h=0.060, src="[inf] on the bullet"))
    big.take(details.beacon(*b.on_belly(float(la.belly[0])), "beaconBot", r=0.050, h=0.065, src="[obs] under the belly by the wheel doors; [inf] place"))
    p, nn = b.on_side(*fl(la.inspection), -1)
    fit.add(details.rev([(-0.003, 0.050), (0.0015, 0.050), (0.0025, 0.043)], p, nn, 28), "metal").add(details.rev([(0.0025, 0.043), (0.0045, 0.022), (0.0050, 0.0)], p, nn, 28), "lens")
    # ---- static wicks
    a, e = q.wicks
    for surf, pid, ys in ((W, "aileron", a), (H, "elevator", e)):
        for y in (float(v) for v in ys):
            w = details.wick(surf.pf.point(y, 0.998, 0.0) - [0.01, 0, 0], L=0.16, material="black")
            by[pid + "_R"].take(w)
            by[pid + "_L"].take(w.mirrored())
    return [fit, big]


# ------------------------------------------------------------------------------------------------ far shape, level axes
def make_far(P, ctx, b, W, F, H, B, n, panes, dorsal, info):
    q, at, body = P.gear, ctx.att, Bag([])
    w, h = (0.5 * float(v) for v in P.glazing.window)
    windows = [((x, P.glazing.cabin_z, w, h, np.sqrt(w * h)), s) for x in P.glazing.cabin_x for s in (1, -1)]
    body.take(J.far_hull(b, 14, 18), glazing.far_panes(b, J.flight_deck(panes), step=0.9), J.far_windows(b, windows), J.fuller(coarse.far_wing(W, ns=1, nw=7, without=[W.flap]), 0.008), J.far_dorsal(dorsal, 4),
              coarse.far_wing(F, ns=1, nw=5), J.fuller(coarse.far_wing(H, ns=1, nw=5), 0.008), J.far_hull(B, 5, 6), J.far_engines(P, n, 5, 10), *J.far_pylons(P, b))
    lev = lambda g: g.moved(at.Mi)
    ax, na, T, top = info["ax"], info["na"], info["T"], info["top"]
    pair = lambda p, d, wd, n: Bag().take(*(J.far_wheel(p + [0, sg * 0.5 * float(d), 0], wd, n) for sg in (-1, 1)))
    main = lev(Bag().take(pair(ax, q.twin, q.width_main, 8), coarse.far_tube(T, ax, float(q.leg_r), 4, "gear_leg"), J.far_plate(info["leg_door"].moved(at.M))))
    nose = lev(Bag().take(pair(na, q.nose_twin, q.width_nose, 6), coarse.far_tube(top, na, 0.065, 4, "gear_leg")))
    flap = coarse.far_flap(W, W.flap, ns=1, nw=7)
    movers = [("gear_main_R", main), ("gear_main_L", main.mirrored()), ("gear_nose", nose), ("flap_R", flap), ("flap_L", flap.mirrored())]
    for d in info["doors"]:
        movers += [(d.id, J.far_door(d)), (d.id[:-1] + "L", J.far_door(d).mirrored())]
    return coarse.far_parts([body], movers)


def build(P, ctx):
    b, panes, parts = make_body(P, ctx)
    W, wings = make_wing(P, ctx, b)
    tails, F, H, B = make_tail(P, ctx, b)
    engines, n = J.make_engines(P, ctx, b, blade_detail=1)
    parts += wings + tails + engines + make_interior(P, ctx, b, panes)
    legs, doors, info = make_gear(P, ctx, b, W)
    parts += make_details(P, ctx, b, W, F, H, B, n, parts)
    parts += make_far(P, ctx, b, W, F, H, B, n, panes, next(p for p in tails if p.id == "dorsal"), info)
    out = unpinched(ctx.att.pose(parts) + legs + doors)
    nose, wheel, trough = bays(P)
    if not ctx.fast or "check" in ctx.options:
        ctx.checks += verify.movers_clear(out, P) + verify.surface_travel(out, P, b, ctx.att) + verify.interior_inside(out, b, ctx.att)
        ctx.checks += verify.gear_sweep(out, P, b, W, ctx.att, wells=[(b, nose), (b, wheel), (b, trough), (W, trough), (W, wheel)])
        ctx.checks += verify.lining_closed(out)
    return out
