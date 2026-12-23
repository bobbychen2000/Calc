"""
Cessna 182T: the calls that turn params.py into parts (package T1B).  Wing, legs, fillets and small tools are the functions of types/c172/build_type.py; what makes the aeroplane a 182 is built here: the longer
cowl with its rib, cowl flaps and two tailpipes, the three-blade constant-speed propeller, the rear window set into the deck, the fin and rudder that stand on a tail cone running past them, the swept fin
cap, the tapered wheel fairings.

  airframe in level axes: make_body, make_wing (172), make_tail, make_nose, make_interior, make_details, make_far    ->    ctx.att.pose()
  gear in parked axes: make_gear (the tyres stand on z = 0)
"""
from __future__ import annotations
import numpy as np

from lib import coarse, details, gear, glazing, interior, prop, tail, verify, wing
from lib.assemble import both, new_part
from lib.body import Body, sound
from lib.kernel import Bag, Mesh, Outline, grid_normals, grid_surface, naca4c, planar_cap, res, revolve, smin
from lib.params import type_module
from lib.surf import Surf

C172, S22 = type_module("c172", "build_type"), type_module("sr22", "build_type")
A = np.array
AROUND = C172.AROUND
split_small, bead, both_sides = C172.split_small, C172.bead, lambda bag: Bag().take(bag, bag.mirrored())


# ------------------------------------------------------------------------------------------------ fuselage and glazing, level axes
class Ridged(Body):
    """A Body with a low rib along its crown: .ridge = (height, half width at the front, x where it starts to run out, x where it is gone)."""
    ridge = None

    def section(self, x, t):
        P = Body.section(self, x, t)
        if self.ridge is not None:
            h, w, a, b = self.ridge
            k = 1 - np.clip((P[..., 0] - a) / (b - a), 0, 1)
            s = np.clip(np.abs(P[..., 1]) / (w * (0.6 + 0.4 * k)), 0, 1)                      # it sinks into the skin rather than ending in a point: a point is finer than any mesh
            P[..., 2] += np.where(P[..., 2] > self.z_mw(P[..., 0]), h * k * k * (3 - 2 * k) * (1 - s * s) ** 2, 0.0)
        return P


def openings(P, b):
    """Every window of the fuselage: ([windshield], [cabin windows])."""
    q = P.glazing
    x0, y0, z0 = (float(v) for v in q.ws_corner)
    corner = lambda R: smin(np.minimum(np.abs(R[:, 1]) - y0, R[:, 2] - z0), R[:, 0] - x0, 0.05)      # the upper corners stop at the wing roots
    ws = glazing.windshield(b, [glazing.limit_side(q.ws_sill, "above"), glazing.limit_lean(*q.ws_post, "fwd"), glazing.limit_plan([(0.0, q.ws_top), (0.6, q.ws_top)], "fwd"), corner],
                            radii=[*q.ws_r], frame=q.frame, reveal=0.023)
    n = len(q.rear)
    top = int(np.argmax([p[0] for p in q.rear]))                                              # the corners of the rear side window: front edge and tail, the rest are points of its two arcs
    r = np.zeros(n)
    r[0], r[-1], r[top], r[top + 1] = q.rear_front_r[0], q.rear_front_r[1], q.rear_tip_r[0], q.rear_tip_r[1]
    win = [*glazing.side_window(b, "door", q.door, 0, r=q.door_r, frame=q.frame, reveal=0.023), *glazing.side_window(b, "rear", q.rear, 0, r=r, frame=q.frame, reveal=0.023)]
    (xa, ya), (xb, yb) = q.back_side
    side = lambda R: (np.abs(R[:, 1]) - ya - (yb - ya) / (xb - xa) * (R[:, 0] - xa)) / np.hypot(1.0, (yb - ya) / (xb - xa))
    # the front and the rear edge turn into the two side edges with the radii back_r: the limits go round the window in this order
    front, aft = glazing.limit_plan(q.back_front, "aft"), glazing.limit_plan(q.back_aft, "fwd")
    up = lambda R: 0.05 + b.z_mw(R[:, 0]) - R[:, 2]                                            # the deck only, not the belly below it
    win.append(glazing.rear_window(b, [front, side, aft, up], radii=(*q.back_r, 0.002), frame=q.frame, reveal=0.023))
    return ws, win


def make_body(P, ctx):
    b = Ridged(**P.body)
    b.ridge = tuple(float(v) for v in P.glazing.ridge)
    ctx.body = b
    ws, win = openings(P, b)
    cut = b.skin([ws, *win], x0=P.power.cowl_end, around=AROUND)
    fus = new_part("fuselage", info={"length": f"{P.dims.length:.2f} m as it stands [inf]"}).add(cut["skin"], "livery_side").add(b.cap(1), "livery_side")
    shield = new_part("windshield").take(glazing.glaze(b, ws, cut["windshield"]))
    panes = new_part("cabin_windows").take(*(glazing.glaze(b, o, cut[o.name]) for o in win[:-1]), glazing.glaze(b, win[-1], cut[win[-1].name]).repainted(lining="strip_grey"))
    rim = new_part("details_reveals", detail=True)                                           # the rear window's reveal follows a tight curve: not with the coarser tolerance of the cabin's lining
    split_small(panes, rim, ("strip_grey",))
    small = new_part("details_doors", detail=True).take(skin_lines(P, b, [ws, *win]))
    split_small(small, fus, ("seam", "rivet_row_x", "rivet_row_z"))
    fus.take(blister(b, *P.gear.blister))
    return b, [ws, *win], [fus, shield, panes, rim, small]


def blister(b, x0, x1, half, depth):
    """The long shallow bulge under the belly behind the nose leg: flush at its rim, 2 mm under the skin there.  -> Bag"""
    r, th = np.linspace(0, 1, 9), np.linspace(0, 2 * np.pi, 33)
    R, T = np.meshgrid(r, th, indexing="ij")
    x = 0.5 * (x0 + x1) + 0.5 * (x1 - x0) * R * np.cos(T)
    y = half * R * np.sin(T)
    p, n = b.on_belly(x.ravel(), y.ravel())
    p = (p + ((depth + 0.002) * (1 - R ** 2) ** 1.5 - 0.002).ravel()[:, None] * n).reshape(R.shape + (3,))
    N = grid_normals(p, False, True)
    N[0] = np.sum(N[1], 0) / np.linalg.norm(np.sum(N[1], 0))
    m = grid_surface(p, N=N)
    m = m if m.N[:, 2].mean() < 0 else m.flipped()

    return Bag([(sound(Mesh(m.V, m.F, m.N, np.zeros((m.nv, 2)))), "livery_side")])


def skin_lines(P, b, panes):
    """Doors, hatch, frames and rivet rows on the fuselage skin."""
    d, s, out = P.doors, P.details, Bag()
    door, bag_ = Outline.poly(d.outline, d.r), Outline.poly(d.baggage, d.baggage_r)
    for side in (1, -1):
        out.take(details.outline_seam(b, door, "side", side, w=0.0042))
        for x, z, long in d.hinges:                                                          # streamlined covers over the door hinges
            p, n = b.on_side(x, z, side)
            out.take(details.hinge_cover(p, n, b.on_side(x + float(long), z, side)[0] - p, size=(float(long), *(float(v) for v in d.hinge_size))))
        out.take(details.handle(*b.on_side(*d.handle, side), size=(0.17, 0.028), kind="flush"))
    out.take(details.outline_seam(b, bag_, "side", -1, w=0.0042), details.handle(*b.on_side(*d.baggage_latch, -1), size=(0.05, 0.022), kind="ring"))
    out.take(*(details.hinge(*b.on_side(float(d.baggage[0][0]) + 0.004, z, -1), along=(0, 0, 1), size=(0.05, 0.010), material="livery_side") for z in (0.88, 1.22)))
    t = np.linspace(0, 1, 161)
    keep = clear_of(P, b, panes)
    for i, x in enumerate(float(v) for v in s.frames):
        for run in keep(np.stack([np.full_like(t, x), t], 1)):
            if i in (2, 4, 8):                                                               # joints of the tail cone's skins
                out.take(details.seam(b, run))
            out.take(details.rivets(b, run + [0.012, 0], axis="z"))
    x = np.linspace(P.power.cowl_end + 0.02, b.x1 - 0.45, 260)
    for tt in (0.13, 0.215, 0.29, 0.37, 0.44):
        for side in (1, -1):
            for run in keep(np.stack([x, np.full_like(x, tt if side > 0 else 1 - tt)], 1)):
                out.take(details.rivets(b, run, axis="x"))
    return out


def clear_of(P, b, panes, margin=0.022):
    """-> f(uv (n, 2)) -> the runs of a skin line that keep clear of windows, doors, the wing root, the tailplane and the belly's bulge."""
    d = P.doors
    door, bag_ = Outline.poly(d.outline, d.r), Outline.poly(d.baggage, d.baggage_r)
    x0, _, z0 = (float(v) for v in P.glazing.ws_corner)
    st, tl = P.wing.stations[0], P.tail.stab[0]
    bx = P.gear.blister

    def f(uv):
        R = b.surf.P(uv)
        ok = np.ones(len(uv), bool)
        for o in panes:
            ok &= o.g(R, uv) > margin
        ok &= np.abs(door.sdf(R[:, 0], R[:, 2])) > margin
        ok &= (np.abs(bag_.sdf(R[:, 0], R[:, 2])) > margin) | (R[:, 1] > 0)
        ok &= ~((R[:, 2] > z0 - 0.03) & (R[:, 0] > x0 - 0.05) & (R[:, 0] < float(st[1]) + float(st[2]) + 0.08))
        ok &= ~((R[:, 0] > float(tl[1]) - 0.03) & (np.abs(R[:, 2] - float(tl[3])) < 0.10))
        ok &= ~((R[:, 0] > bx[0]) & (R[:, 0] < bx[1]) & (np.abs(R[:, 1]) < bx[2]) & (R[:, 2] < 0.6))
        out = []
        idx = np.nonzero(ok)[0]
        for run in np.split(idx, np.nonzero(np.diff(idx) > 1)[0] + 1):
            if len(run) > 2:
                out.append(uv[run])
        return out
    return f


# ------------------------------------------------------------------------------------------------ tail
def make_tail(P, ctx, b):
    q = P.tail
    sec = lambda s1: [(0, naca4c(0, 0, float(q.t_stab[0]))), (float(s1), naca4c(0, 0, float(q.t_stab[1])))]
    length, rake, te, fall = (float(v) for v in q.fin_tip)
    F = tail.fin(wing.Planform(q.fin, sec(q.fin[-1][0]), axis="z"), body=b, tip_kw=dict(length=length, rake=rake, te=te, fall=fall), fairing=dict(foot=[(0.0, 0.020, 0.020), (0.44, 0.020, 0.020), (0.54, 0.011, 0.011), (1.0, 0.011, 0.011)], height=0.006))      # behind the cove the foot stays below the top of the low strip of fin
    tail.rudder(F, *q.z_rudder, q.xh_rudder, q.rudder_range, horn=dict(zip(("s", "x"), q.horn_rudder)), gap=(0.017, 0.007))                # the wide one below, where the rudder swings over the cone
    H = tail.stabiliser(wing.Planform(q.stab, sec(q.stab[-1][0])), body=b, tip_kw=dict(length=float(q.stab_tip)), fairing=dict(foot=float(q.root[0]), height=float(q.root[1])))
    y0, y1, x0, x1 = q.elevator_tab
    el = tail.elevator(H, *q.y_elevator, q.xh_elevator, q.elevator_range, horn=dict(zip(("s", "x"), q.horn_elevator)), corrugated=bead(q.bead), tab=dict(y0=y0, y1=y1, xt=(x0, x1), gearing=0.0, range=q.tab_range), inner=q.elevator_inner)
    F.take(horn_ledge(F, float(q.horn_rudder[1])))
    F.take(F.seams(ribs=(float(q.fin[-1][0]) - 0.004,), spars=()), F.seams(ribs=(1.90, 2.25, 2.60), spars=(0.30, 0.58), rivets="only"))
    H.take(H.seams(ribs=(0.45, 0.80, 1.15, 1.50), spars=(0.16, 0.48), rivets="only"), H.seams(ribs=(float(q.stab[-1][0]) - 0.004,), spars=(0.16,)))
    z, x = float(q.z_rudder[0]) - 0.0015, np.linspace(0.40, 1.0, 40)                       # the top of the low strip of fin below the rudder: a lid over all of it, the rudder's nose included
    af = F.pf.airfoil(z)
    F.take(Bag([(planar_cap([*(F.pf.point(z, v, float(af.upper(v))) for v in x), *(F.pf.point(z, v, float(af.lower(v))) for v in x[::-1])], (0, 0, 1)), "livery_side")]))
    parts = F.build() + H.build()[:1] + el + [tail.dorsal(b, F, q.dorsal, half=[tuple(r) for r in q.dorsal_half], foot=float(q.dorsal_foot))]
    return parts, F, H


def horn_ledge(F, xn, up=0.004):
    """The front face of the slot ahead of the horn balance goes `up` metres past the joint of the fin cap and, being swept, stands 3 mm aft of the cap's end wall there: seen from above its back would show.
    A lid and two cheeks make a small solid ledge of it.  xn = chord share of the horn's nose.  -> Bag"""
    z0 = F.pf.s1
    z1, af = z0 + up, F.pf.airfoil(z0)
    x0, x1 = (float(F.pf.point(z, xn, 0.0)[0]) for z in (z0, z1))
    t = float(af.upper(xn) - af.lower(xn)) * 0.5 * float(F.pf.chord(z0)) - 0.0004
    b = Bag([(Mesh(A([[x0 - 0.001, -t, z1], [x1, -t, z1], [x1, t, z1], [x0 - 0.001, t, z1]]), A([[0, 1, 2], [0, 2, 3]]), np.tile([0.0, 0, 1], (4, 1))), "livery_side")])
    for s in (1, -1):
        V = A([[x0 - 0.001, s * t, z0], [x1, s * t, z1], [x0 - 0.001, s * t, z1]])
        b.add(Mesh(V, A([[0, 2, 1]] if s > 0 else [[0, 1, 2]]), np.tile([0.0, s, 0], (3, 1))), "livery_side")
    return b


# ------------------------------------------------------------------------------------------------ cowl, propeller
def make_nose(P, ctx, b):
    q = P.power
    hub, n, R = A(q.hub, float), int(q.blades), 0.5 * float(q.dia)
    Rs, Ls, back = (float(v) for v in q.spinner)
    inlet = [Outline.poly([(s * y, z) for y, z in q.inlet], q.inlet_r) for s in (-1, 1)]
    yc, zc, hy, hz, r = (float(v) for v in q.screen)
    x, y, z, re, L = (float(v) for v in q.exhaust)
    x0, x1, y0, y1, deg = (float(v) for v in q.cowl_exit)
    cowl = prop.cowling(b, inlets=inlet, chin=dict(outline=Outline.rrect(yc, zc, hy, hz, r)), exhaust=[dict(p=(x, s * y, z), d=(0.24, s * 0.06, -1.0), r=re, L=L, cut=-10.0) for s in (1, -1)], bowl=float(q.bowl), spinner_r=Rs + 0.006,
                        flaps=[(x0, x1, *sorted((s * y0, s * y1)), deg) for s in (-1, 1)], spinner_x=float(hub[0]) + back + 0.012, spinner_z=float(hub[2]), split_z=[tuple(r) for r in q.split_z], x_back=float(q.cowl_end), step=0.05, around=AROUND,
                        front_line=q.bowl_edge, lip=0.017)
    d = P.doors
    cowl[0].take(details.outline_seam(b, Outline.poly(d.oil, d.oil_r), "side", -1))               # oil door on the port side
    cowl[0].take(*(outlet_floor(b, x0, x1, *sorted((s * y0, s * y1))) for s in (-1, 1)))
    fit = new_part("details_engine", detail=True)
    split_small(cowl[0], fit, ("steel_dark", "vent_dark"))
    cowl.append(fit)
    s = prop.spinner(Rs, Ls, n, back=back, nose=0.03, blade_r=0.056)
    for m, mt in S22.blade_wells(n, Rs, Ls, back, 0.03, 0.056).meshes:                           # dark wells: nobody looks past a blade into the hollow spinner; these cut-outs reach back to the plate, the wells end there
        s.add(Mesh(np.maximum(m.V, [0.0012 - back, -9.0, -9.0]), m.F, m.N), mt)
    bl = prop.blade(R, q.chord, q.twist, section="clark", tip="q", bands=[(0.958, 1.0, "blade_white"), (0.932, 0.958, "blade_red"), (0.918, 0.932, "blade_white"), (0.892, 0.918, "blade_red"), (0.862, 0.892, "blade_white")], r0=0.12)
    return cowl + prop.propeller(n, hub, spinner=s, blade=bl, pitch="constant", feather=float(q.feather), rpm=float(q.rpm_run), azimuth=180.0)


def outlet_floor(b, x0, x1, y0, y1, deep=0.045, lap=0.020):
    """The dark behind a cooling outlet of the belly: the skin itself, `deep` metres further in, a little larger than the opening, so that it cuts the opening's walls all round.  -> Bag"""
    x, y = np.meshgrid(np.linspace(x0 - lap, x1 + lap, 7), np.linspace(y0 - lap, y1 + lap, 9), indexing="ij")
    p, n = b.on_belly(x.ravel(), y.ravel())
    return Bag([(facing(p - deep * n, n, x.shape), "inlet_dark")])


def facing(p, n, shape):
    """The grid of points p with normals n as a mesh whose triangles face the way of the normals."""
    m = grid_surface(p.reshape(shape + (3,)), N=n.reshape(shape + (3,)))
    f = np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]])
    return m if np.sum(f * m.N[m.F[:, 0]]) > 0 else Mesh(m.V, m.F[:, ::-1], m.N)


# ------------------------------------------------------------------------------------------------ cabin
def make_interior(P, ctx, b, panes):
    q = P.interior
    z = float(q.floor)
    ck, st, lin = new_part("cockpit_interior"), new_part("cabin_seats", qty=3), new_part("cabin_lining")
    for s in (-1, 1):
        ck.take(interior.seat((q.front[0], s * q.front[1], z), w=0.48, back_h=0.62, recline=12.0))
    st.take(interior.bench((q.rear[0], 0.0, q.rear[1]), w=float(q.rear[2]), back_h=0.52, places=2, recline=16.0, base=0.17))
    x, z0, z1 = (float(v) for v in q.panel)
    ck.take(interior.panel(b, x, z0, z1, displays=[(-0.29, z1 - 0.125, 0.27, 0.18), (0.05, z1 - 0.125, 0.27, 0.18)]), interior.glareshield(b, q.shield[0], q.shield[1], z1 + 0.012))
    for s in (-1, 1):
        ck.take(interior.yoke((x + 0.20, s * q.front[1], z1 - 0.215), w=0.29))
    x1, z1 = (float(v) for v in q.shelf)                                                     # behind the rear seat the floor steps up over the rising belly
    lin.take(interior.cabin_lining(b, float(P.glazing.ws_base) + 0.12, float(q.end), [(0.0, z), (x1, z1), (x1 + 0.62, z1 + 0.10)], offset=float(q.roof), openings=panes, bulkheads=(float(q.end) - 0.01,), step=0.05, around=72, grow=-0.003))
    return [ck, st, lin]


# ------------------------------------------------------------------------------------------------ gear, parked axes
def lines(q, which):
    """lines= of gear.pant() from the crown, keel and half-width tables of params.py."""
    c = q[f"{which}_crown"]
    x0, x1 = float(c[0][0]), float(c[-1][0])
    return dict(crown=c, keel=q[f"{which}_keel"], half=[(x0 + a * (x1 - x0), w) for a, w in q[f"{which}_half"]])


def make_gear(P, ctx, b):
    q, att = P.gear, ctx.att
    dm, wm, dn, wn = float(q.tyre_main), float(q.width_main), float(q.tyre_nose), float(q.width_nose)
    ax = A([q.main[0], q.main[1], q.axle_main], float)
    root = att.point(A([*q.main_root], float))
    main = new_part("gear_main_R").take(C172.faired_leg(b, att, root, ax + A(q.leg_end, float), q.leg_chord, float(q.leg_t), q.leg_cuff, step=float(q.leg_step)).repainted(tire_groove="black"),
                                        gear.wheel_set(ax, dm, wm, float(q.rim_main), n=56, holes=0, bolts=0, axle_in=0.11, material="steel_dark", brake_side=0))
    hx, hz, hw, hh, hr = (float(v) for v in q.hatch)
    pm, bm = gear.pant(ax, 0.9, 0.0, 0.33, float(q.main_cut), split_z=None, tyre_size=(dm, wm), n_top=2.5, lines=lines(q, "main"))
    door = Outline.rrect(ax[0] + 0.5 * (hx + hx + hw), ax[2] + 0.5 * (hz + hz + hh), 0.5 * hw, 0.5 * hh, hr)
    M = np.eye(4)
    M[1, 3] = ax[1]
    pm.take(details.outline_seam(bm, door, "side", 1).moved(M))                                 # access door over the valve and the brake
    top = att.point(A([*q.nose_top], float))
    na = A([q.nose, 0.0, q.axle_nose], float)
    leg = gear.oleo_nose(top, na, "two", tyre_d=dn, tyre_w=wn, rim_d=float(q.rim_nose), pedal_deg=float(q.pedal), max_deg=float(q.max_steer), r_cyl=0.034, r_piston=0.026, stroke_shown=float(q.strut_shown) + 0.026, n=52, holes=0, bolts=0,
                         crown=0.070, links=None, tuck=0.12, trail=float(q.nose_trail))
    leg[1].take(short_links(leg[1].pivot, na[2] + 0.5 * dn + 0.070, float(q.strut_shown)))
    leg[1].meshes[:] = Bag(leg[1].meshes).repainted(wheel="steel_dark").meshes                  # inside the fairing nothing is bright
    pn, bn = gear.pant(na, 0.8, 0.0, 0.30, float(q.nose_cut), split_z=None, tyre_size=(dn, wn), n_top=2.5, lines=lines(q, "nose"))
    for s in (-1, 1):
        pn.take(details.outline_seam(bn, Outline.rrect(na[0] - 0.035, na[2] + 0.012, 0.5 * hw, 0.5 * hh, hr), "side", s))
    pn.take(pedestal(bn, na, top, leg[1].pivot))
    pants = both([new_part("pant_main_R").take(pm)]) + [new_part("pant_nose").take(pn)]
    hid = new_part("details_wheels_R", detail=True)                                         # wheels and fork inside their fairings: nothing of them shows from afar
    split_small(main, hid, ("steel_dark", "steel", "wheel", "metal", "chrome", "black"))
    inner = new_part("details_wheel_nose", parent="nose_steer", detail=True)
    split_small(leg[1], inner, ("steel_dark", "steel"))
    return both([main, hid]) + leg + [inner] + pants, dict(main=bm, nose=bn, ax=ax, na=na, root=root, top=top)


def short_links(pv, z_low, shown, r=0.034, reach=0.050):
    """Torque links of a strut that shows only a hand's breadth between fuselage and fairing: a collar at the foot of the cylinder, two short links behind it.  z_low = height of the fork's crown.  -> Bag"""
    o, d = A(pv["origin"], float), -A(pv["axis"], float)
    at = lambda z: o + (z - o[2]) / d[2] * d
    x = A([1.0, 0, 0]) - d[0] * d
    x /= np.linalg.norm(x)
    z1 = z_low + shown + 0.026                                                                # the foot of the cylinder
    b = Bag([gear._collar(at(z1 + 0.010), -d, 1.18 * r, 0.014)])
    return b.take(gear.torque_links(at(z1 + 0.010) + 1.08 * r * x, at(z_low + 0.050) + 1.0 * r * x, reach, x, 0.80 * r))


def pedestal(bn, na, top, pv):
    """The streamlined shoe on top of the nose fairing through which the strut comes: long ovals low down, a round collar on top, all across the strut's axis.  -> Bag"""
    o, d = A(pv["origin"], float), -A(pv["axis"], float)                                     # a point of the strut's axis, upward
    at = lambda z: o + (z - o[2]) / d[2] * d
    z = na[2] + A([0.090, 0.140, 0.182, 0.214, 0.240, 0.262, 0.284, 0.290])
    fore, side = A([0.225, 0.195, 0.150, 0.108, 0.076, 0.056, 0.046, 0.0435]), A([0.078, 0.082, 0.078, 0.069, 0.058, 0.050, 0.0455, 0.0435])
    shift = A([0.012, 0.010, 0.004, 0.0, 0.0, 0.0, 0.0, 0.0])                                # the ovals reach further aft than forward
    path = A([at(v) for v in z]) + np.stack([shift, 0 * z, 0 * z], 1)
    path = np.vstack([path, [path[-1] - [0, 0, 0.004]]])
    secs = np.vstack([np.stack([fore, side, np.full(len(z), 2.0)], 1), [[0.030, 0.030, 2.0]]])
    th = np.linspace(0, 2 * np.pi, 49)
    V = A([p + np.stack([f * np.cos(th), w * np.sin(th), 0 * th], 1) for p, (f, w, _) in zip(path, secs)])
    N = grid_normals(V, False, True)
    m = grid_surface(V, N=N)
    c = V.mean((0, 1))
    m = m if np.sum(m.N * (m.V - c) * [1, 1, 0]) > 0 else m.flipped()
    return Bag([(m, "livery_side")])


# ------------------------------------------------------------------------------------------------ fittings, level axes
def make_details(P, ctx, b, W, F, H, parts):
    """Lamps, antennas, inlets, caps, rings, wicks: on the parts they ride on, the loose ones on details_small."""
    q, la = P.details, P.lamps
    by = {p.id: p for p in parts}
    fit, big = new_part("details_small", detail=True), new_part("details", detail=True)
    # ---- fin: beacon on its cap, a navigation antenna on either side; tail lamp on the end of the tail cone
    x, z = la.beacon
    by["fin"].take(details.beacon((x, 0.0, z - 0.004), (0, 0, 1), "beaconTop", r=0.025, h=0.036, src="[obs] on top of the vertical tail, station 253.1; [inf] height"))
    x, z, h, c = (float(v) for v in q.nav_blade)
    p, n = F.on_skin(x, z)
    bl = details.antenna_blade(p - 0.007 * n, n, h=h, chord=c, taper=0.42, sweep=14.0, t=0.075, material="antenna_white")
    big.take(both_sides(Bag(bl.meshes[:1])))                                                 # the blade without its flat foot plate: at this chord the rounded fin would cut the plate into a ragged patch
    x, z = la.tail
    by["fuselage"].take(details.nav_lamp((x, 0.0, z), (1, 0, 0), "tail", r=0.013, h=0.022, src="[obs] on the stinger of the tail cone; [inf] height"))
    # ---- roof, tail cone and belly antennas
    x, y, L, rake = q.com
    for s in (1, -1):
        p = W.on_skin(x, s * y if s > 0 else y)
        p, n = p[0] * [1, s, 1], A([0, 0, 1.0])
        fit.take(details.antenna_whip(p, n, L=float(L), rake=float(rake), r=0.0028))
    x, y, L, rake = q.elt
    fit.take(details.antenna_whip(*b.on_top(x, y), L=float(L), rake=float(rake)))
    for x, y in q.pucks:
        big.take(details.puck(*b.on_top(x, y), size=(0.115, 0.075, 0.020)))
    big.take(details.antenna_blade(*b.on_belly(q.transponder, 0.0), h=0.085, chord=0.085, taper=0.55, sweep=24.0), details.puck(*b.on_belly(q.marker, 0.0), size=(0.30, 0.060, 0.050)))
    # ---- wing: filler caps above; vent, pitot, courtesy lamps and rings below
    up = Bag().take(details.fuel_cap(*W.on_skin(*q.cap), r=0.043))
    p, n = W.on_skin(*la.courtesy, upper=False)
    up.add(details.rev([(-0.002, 0.040), (0.0012, 0.040), (0.0022, 0.034)], p, n, 28), "metal").add(details.rev([(0.0022, 0.034), (0.0030, 0.020), (0.0034, 0.0)], p, n, 28), "lens")
    up.take(details.tie_ring(*W.on_skin(*q.tie, upper=False)))
    strobe_pod(P, W, by)
    big.take(both_sides(up))
    y0, y1, u, lo = (float(v) for v in q.stall)
    big.take(C172.patch_band(W, y0, y1, u, lo, "black", 0.003).mirrored())
    p, n = W.on_skin(*q.pitot, upper=False)
    fit.take(details.pitot(p, n, size=(0.115, 0.15), material="slot_upper").mirrored())
    p, n = W.on_skin(*q.vent, upper=False)                                                    # a tank vent behind either strut
    fit.take(both_sides(Bag([(details.tube([p - 0.01 * n, p + 0.045 * n, p + 0.065 * n + [0.012, 0, 0]], 0.0055, 10), "metal")])))
    fit.take(details.tie_ring(*b.on_belly(q.tail_ring, 0.0), r=0.022, wire=0.004))
    # ---- fuselage sides: refuelling step, grab handle, static ports
    for s in (1, -1):
        p, n = b.on_side(*q.foot_step, s)
        o = A([n[0], n[1], 0.0]) / np.hypot(n[0], n[1])                                       # a level tread, whichever way the skin leans here
        fit.add(details.rbox(p + 0.034 * o, (0.13, 0.075, 0.008), 0.003, None, 1), "black").add(details.rod(p - 0.015 * n, p + 0.048 * o - [0, 0, 0.004], 0.007), "black")
        x, z = (float(v) for v in q.grab)
        e = [b.on_side(x + dx, z, s) for dx in (-0.055, 0.055)]
        P_ = [e[0][0] - 0.004 * e[0][1], e[0][0] + 0.030 * e[0][1], e[1][0] + 0.030 * e[1][1], e[1][0] - 0.004 * e[1][1]]
        fit.add(details.tube(details.bent_path(P_, 0.015, 4), 0.0062, 12), "black")
        p, n = b.on_side(*P.doors.static, s)
        big.add(details.rev([(-0.002, 0.020), (0.0008, 0.020), (0.0014, 0.018), (0.0014, 0.003), (0.0004, 0.0)], p, n, 28), "metal")
    # ---- static wicks: two on each aileron and elevator, three on the rudder
    y0, y1, y2, y3 = (float(v) for v in q.wicks)
    for surf, pid, ys in ((W, "aileron", (y0, y1)), (H, "elevator", (y2, y3))):
        for y in ys:
            w = details.wick(surf.pf.point(y, 0.998, 0.0) - [0.01, 0, 0], L=float(q.wick_length), material="strip_grey")
            by[pid + "_R"].take(w)
            by[pid + "_L"].take(w.mirrored())
    s0, s1 = float(P.tail.z_rudder[0]), float(P.tail.z_rudder[1])
    aft = new_part("details_rudder", parent="rudder", detail=True)                           # (no part of the overall length)
    aft.take(*(details.wick(F.pf.point(s0 + k * (s1 - s0), 0.998, 0.0) - [0.01, 0, 0], L=float(q.wick_length), material="strip_grey") for k in (0.02, 0.795, 0.995)))
    return [fit, big, aft]


def strobe_pod(P, W, by, src="[obs] wing tip, station 40.4; [inf] height"):
    """The strobe on the outer edge of the wing tip, in a small streamlined pod."""
    T = W._tipsurf[0]
    p = T.P(A([[np.pi / 2, np.sqrt(float(P.lamps.strobe))]]))[0] + [0, -0.004, 0.0205]          # its lower side flush with the lower skin of the tip
    th = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    c, si = np.cos(th), np.sin(th)
    rr = (np.abs(c) ** 2.2 + np.abs(si) ** 2.2) ** (-1 / 2.2)
    pod = Bag([(details.mound(p, A([[1.0, 0, 0], [0, 0, -1.0], [0, 1.0, 0]]), 0.052, 0.0205, 0.019, 2.2, n=28, skirt=0.030), "livery_plan"),
               (details.fan(p + [0, -0.030, 0] + np.stack([0.052 * c * rr, 0 * c, 0.0205 * si * rr], 1), (0, -1.0, 0)), "livery_plan")])
    pod.take(details.strobe(p + [0, 0.0165, 0], (0, 1.0, 0), "strobeR", r=0.0135, h=0.032, src=src))
    by["wing_R"].take(pod)
    by["wing_L"].take(pod.mirrored())


# ------------------------------------------------------------------------------------------------ far shape, level axes
def make_far(P, ctx, b, W, F, H, panes, dorsal, info):
    """Level L3: the same surfaces sampled coarsely."""
    q, at, body = P.gear, ctx.att, Bag([])
    body.take(coarse.far_body(b, 13, 14, x0=b.x0 + 0.04), glazing.far_panes(b, panes, step=0.4), coarse.far_wing(W, ns=1, nw=7, without=[W.flap]), coarse.far_surf(dorsal.surf, dorsal.surf.ulim[0] + np.ptp(dorsal.surf.ulim) * A([0, 0.62, 0.86, 0.95, 1.0]), (-1.0, -0.42, 0.0, 0.42, 1.0)),
              coarse.far_wing(F, ns=1, nw=7), coarse.far_wing(H, ns=1, nw=7))
    Rs, Ls, back = (float(v) for v in P.power.spinner)
    body.add(revolve([(back - Ls, 0.0), (back - 0.45 * Ls, 0.62 * Rs), (back, Rs)], n=6, axis_origin=A(P.power.hub, float), axis_dir=(1, 0, 0)), "slot_accent")
    s0, s1 = P.wing.strut
    lev = lambda bag: bag.moved(at.Mi)                                                      # what stands in parked axes, taken back
    for s in (1, -1):
        m = A([1, s, 1])
        body.take(coarse.far_tube(A(s0) * m, A(s1) * m, 0.036, 4, "livery_plan"), lev(coarse.far_tube(info["root"] * m, (info["ax"] - [0, 0.10, 0]) * m, 0.045, 4, "livery_side")))
        w = Bag().take(coarse.far_wheel(info["ax"], info["ax"][2], float(q.width_main), n=6), coarse.far_body(info["main"], 5, 6).moved(np.array([[1, 0, 0, 0], [0, 1, 0, info["ax"][1]], [0, 0, 1, 0], [0, 0, 0, 1.0]])))
        body.take(lev(w if s > 0 else w.mirrored()))
    body.take(lev(Bag().take(coarse.far_wheel(info["na"], info["na"][2], float(q.width_nose), n=6), coarse.far_body(info["nose"], 5, 6), coarse.far_tube(info["top"], info["na"] + [0, 0, 0.15], 0.036, 4, "gear_leg"))))
    flap = coarse.far_flap(W, W.flap, ns=1, nw=7)
    return coarse.far_parts([body], [("flap_R", flap), ("flap_L", flap.mirrored())])


def whole_windows(parts):
    """The parts for verify.lining_closed(): the cabin windows with the reveals that stand in a part of their own."""
    w = [p for p in parts if p.id in ("cabin_windows", "details_reveals")]
    return [p for p in parts if p not in w] + [new_part("cabin_windows").take(Bag([m for p in w for m in p.meshes]))]


def build(P, ctx):
    b, panes, parts = make_body(P, ctx)
    W, wings = C172.make_wing(P, ctx, b)
    tails, F, H = make_tail(P, ctx, b)
    parts += wings + tails + make_nose(P, ctx, b) + make_interior(P, ctx, b, panes)
    legs, info = make_gear(P, ctx, b)
    parts += make_details(P, ctx, b, W, F, H, parts)
    parts += make_far(P, ctx, b, W, F, H, panes, next(p for p in tails if p.id == "dorsal"), info)
    closed = verify.lining_closed(whole_windows(parts))                                                     # in level axes, where the first station of the lining is upright
    out = S22.unpinched(ctx.att.pose(parts) + legs)                                          # where two skins come together in a tip the packer would fold them
    ctx.checks += verify.movers_clear(out, P) + verify.surface_travel(out, P, b, ctx.att) + verify.interior_inside(out, b, ctx.att) + closed + verify.pane_bulges(b, panes[0]) + C172.glass_and_root(b, W, panes[0])
    ctx.checks += [verify.row("wing area", P.dims.wing_area, C172.wing_area(P, W), 0.01 * float(P.dims.wing_area), "m2", "182T handbook, p. 1-4")]
    return out
