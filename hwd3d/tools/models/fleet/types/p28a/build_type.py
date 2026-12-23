"""
Piper PA-28-181 Archer III: the calls that turn params.py into parts (package T2).  Riveted sheet: slab-sided cabin with three windows a side and one door, a two-piece windshield, a tapered wing with a
glove at the root, an all-moving tailplane with its tab, exposed oleo legs in wheel fairings.

  airframe in level axes: make_body, make_wing, make_tail, make_nose, make_interior, make_details, make_far    ->    ctx.att.pose()
  gear in parked axes: make_gear (the tyres stand on z = 0)
The cowl's cheeks, the hull of deck and windshield, the door that reaches over the roof and the moulded wing tip are those of types/sr22.
"""
from __future__ import annotations
from types import SimpleNamespace

import numpy as np
from scipy.interpolate import CubicSpline

from lib import coarse, details, gear, glazing, interior, prop, tail, verify, wing
from lib.assemble import both, new_part
from lib.body import cut, refine
from lib.kernel import Airfoil, Bag, Mesh, Outline, fast, naca4c, planar_cap, revolve
from lib.params import type_module

S22 = type_module("sr22", "build_type")
A = np.array
AROUND = 132
smooth01, split_small = S22.smooth01, S22.split_small


def bead(q):
    return dict(zip(("pitch", "depth", "width"), q))


# ------------------------------------------------------------------------------------------------ fuselage and glazing, level axes
class Hull(S22.CowlBody):
    """CowlBody whose upper sections turn, behind the windshield, into slab sides under a flat arched roof; the deck ahead of the windshield is such an arch as well (dome)."""

    def __init__(self, arch, arch_from, dome, *a, **kw):
        self.arch, self.arch_from, self.dome = A(arch, float), [float(v) for v in arch_from], [float(v) for v in dome]
        super().__init__(*a, **kw)

    def _rho(self, x, s, c, up, w, h):
        r = super()._rho(x, s, c, up, w, h)
        k = smooth01((x - self.arch_from[0]) / (self.arch_from[1] - self.arch_from[0]))
        if not np.any(k > 0):
            return r
        a, m = (np.interp(x, self.arch[:, 0], self.arch[:, i]) for i in (1, 2))
        with np.errstate(divide="ignore", under="ignore"):
            roof, side = np.sqrt((s / a) ** 2 + c * c), s                                          # 1 / radius of the arch and of the wall
            q = (roof ** m + (1 - a ** -m) * side ** m) ** (-1.0 / m)                             # (the factor: full breadth at the widest line)
        return np.where(up, (1 - k) * r + k * q, r)


def windshield(P, b):
    q = P.glazing
    return glazing.windshield(b, [glazing.limit_plan(q.ws_front, "aft"), glazing.limit_side([(1.0, q.ws_sill), (2.5, q.ws_sill)], "above"), glazing.limit_lean(*q.ws_post, "fwd"), glazing.limit_plan(q.ws_top, "fwd")],
                              radii=q.ws_r, post=q.ws_center, frame=q.ws_frame, reveal=0.023)


def cabin_panes(P, b):
    q, out = P.glazing, []
    for n in ("w1", "w2", "w3"):
        out += glazing.side_window(b, n, q[n], 0, r=q[f"{n}_r"], frame=q.frame, reveal=0.023)
    return out


def make_body(P, ctx):
    w = P.power
    b = Hull(w.arch, w.arch_from, w.dome, w.cheek, w.deck, w.bubble, P.body.creases["crown"][0], **P.body)
    ctx.body = b
    ws, win = windshield(P, b), cabin_panes(P, b)
    cut_ = b.skin([ws, *win], x0=w.cowl_end, around=AROUND)
    fus = new_part("fuselage", info={"length": f"{P.dims.length:.2f} m as it stands [obs]"})
    fus.add(cut_["skin"], "livery_side")
    shield = new_part("windshield").take(glazing.glaze(b, ws, cut_["windshield"]))
    panes = new_part("cabin_windows").take(*(glazing.glaze(b, o, cut_[o.name]) for o in win))
    g = P.glazing                                                                                  # the pilot's storm window: a small framed pane in the lower front corner, port only
    panes.take(details.outline_seam(b, Outline.poly(g.storm, g.storm_r), "side", -1, w=0.012, lift=0.0012, material="seal_cabin"))
    x0, x1, half = float(P.glazing.ws_front[0][1]), float(P.glazing.ws_top[0][1]), float(P.glazing.ws_center)      # the painted strip over the centre post
    fus.add(details.strip_on(b, np.stack([np.linspace(x0 + 0.003, x1 - 0.002, 40), np.zeros(40)], 1), 1.75 * half, 0.0016), "livery_side")
    small = new_part("details_doors", detail=True).take(skin_lines(P, b, [ws, *win]))
    split_small(small, fus, ("seam", "rivet_row_x", "rivet_row_z"))
    return b, [ws, *win], [fus, shield, panes, small]


def skin_lines(P, b, panes):
    """Door, hatches, frames and rivet rows on the fuselage skin."""
    d, s, out = P.doors, P.details, Bag()
    loop = S22.door_loop(P, b)
    bag_ = Outline.poly(d.baggage, d.baggage_r)
    out.take(details.seam(b, loop, w=0.0045, closed=True), details.outline_seam(b, bag_, "side", 1, w=0.0042))
    for x, z in d.hinges:
        p, n = b.on_side(x, z, 1)
        out.take(details.hinge(p, n, along=(0, 0, 1), size=(0.085, 0.016), material="livery_side"))
    out.take(details.handle(*b.on_side(*d.handle, 1), size=(0.120, 0.045), kind="flush", material="metal"), details.handle(*b.on_top(*d.latch), size=(0.090, 0.024), kind="flush", material="metal"),
             details.handle(*b.on_side(*d.baggage_latch, 1), size=(0.045, 0.022), kind="ring"))
    door = Outline(loop[np.linspace(0, len(loop) - 1, 90).astype(int)] * [1.0, 4.0])                # in (station, 4 x section parameter): about even metres
    margin = 0.022

    def keep(uv):
        """Runs of a skin line that keep clear of windows, door and hatch."""
        R = b.surf.P(uv)
        ok = np.ones(len(uv), bool)
        for o in panes:
            ok &= o.g(R, uv) > margin
        star = uv[:, 1] < 0.5
        ok &= ~star | (np.abs(door.sdf(uv[:, 0], 4.0 * uv[:, 1])) > margin)
        ok &= ~star | (np.abs(bag_.sdf(R[:, 0], R[:, 2])) > margin)
        idx = np.nonzero(ok)[0]
        return [uv[r] for r in np.split(idx, np.nonzero(np.diff(idx) > 1)[0] + 1) if len(r) > 2]
    t = np.linspace(0, 1, 181)
    for i, x in enumerate(float(v) for v in s.frames):
        for run in keep(np.stack([np.full_like(t, x), t], 1)):
            if i in (2, 4, 6):
                out.take(details.seam(b, run))
            out.take(details.rivets(b, run + [0.013, 0], axis="z"))
    x = np.linspace(P.power.cowl_end + 0.03, b.x1 - 0.12, 300)
    for tt in (float(v) for v in s.stringers):
        for side in (1, -1):
            for run in keep(np.stack([x, np.full_like(x, tt if side > 0 else 1 - tt)], 1)):
                out.take(details.rivets(b, run, axis="x"))
    return out


# ------------------------------------------------------------------------------------------------ wing
def sections(q):
    """The four printed sections as Airfoils: cubic splines of the ordinates over the root of the chord share."""
    U, L_ = A(q.upper, float) / 100.0, A(q.lower, float) / 100.0
    out = []
    for i, y in enumerate(float(v) for v in q.section_at):
        fu, fl = (CubicSpline(np.sqrt(T[:, 0]), T[:, i + 1]) for T in (U, L_))
        s = lambda x: np.sqrt(np.clip(np.asarray(x, float), 0.0, 1.0))
        out.append((y, Airfoil(f"wing station {y:.2f}", lambda x, fu=fu, fl=fl: 0.5 * (fu(s(x)) - fl(s(x))), lambda x, fu=fu, fl=fl: 0.5 * (fu(s(x)) + fl(s(x))))))
    return out


def make_wing(P, ctx, b):
    q = P.wing
    st = q.stations
    pf = S22.TipPlanform(st, sections(q), q.tip)
    W = wing.Wing(pf, body=b)
    at = lambda X: (lambda s, X=float(X): (X - pf.x_le(s)) / pf.chord(s))                           # chord share of a line of constant station
    W.flap = W.slotted_flap(*q.y_flap, x_lo=at(q.x_lo), x_lip=at(q.x_lip), max=q.flap_max, settings=q.flap_settings, hinge=(at(q.flap_hinge[0]), float(q.flap_hinge[1])), gap=float(q.gap[0]), corrugated=bead(q.bead_flap))
    ya, yb = (float(v) for v in q.y_aileron)
    W.aileron = W.plain(ya, yb, tuple(float(at(X)(y)) for X, y in zip(q.x_aileron, (ya, yb))), "aileron", q.aileron_range, gap=(float(q.gap[1]), float(q.gap[2])), corrugated=bead(q.bead_aileron))
    W.tip("round", length=0.012)
    y0, y1, u0, l0, u1, l1 = (float(v) for v in q.tip_lens)
    a, c, r = (float(v) for v in q.tip_lamps)
    W.take(S22.two_sided(W.lamp_bay(y0, y1, (u0, u1), (l0, l1), lamps=[(a, "landR", "white", r, "fwd"), (c, None, "white", r, "fwd")], r=0.022)))
    W.root_fairing([tuple(v) for v in q.root], [tuple(v) for v in q.root_height], tail=float(q.root_tail))
    W.boots(*(float(v) for v in P.details.air), material="vent_dark", r=0.006)                     # cabin air inlet
    laps = tuple(float(v) for v in q.laps)
    joint = float(st[-2][0])
    W.take(W.seams(ribs=(*laps, joint), spars=()), W.seams(ribs=(*(float(v) for v in q.ribs), laps[0] + 0.012, joint - 0.014), spars=q.spars, rivets="only"))
    s = np.linspace(laps[0] + 0.004, laps[1] - 0.004, 40)                                            # rear edge of the tank's panel
    x = np.sqrt((float(q.tank) - pf.x_le(s)) / pf.chord(s))
    W.take(*(details.seam(W.surf, np.stack([s, sg * x], 1)) for sg in (1, -1)))
    ctx.root = [(float(st[1][1]), float(st[1][3]) + 0.06), (float(st[1][1] + st[1][2]), float(st[1][3]) + 0.04)]
    own = W.build()
    S22.step_walls(W, own, W.flap, W.aileron, ya)
    parts = both(own + S22.brackets(W, own, q.flap_tracks, at(q.flap_hinge[0]), q.flap_hinge[1]))
    y0, y1, xa, xb = (float(v) for v in q.walk)                                                    # the walkway on the starboard root: dark non-skid paint
    walk = W.patch(np.linspace(y0, y1, 9), xa, xb, upper=True, n=25, lift=0.0007)
    right = next(p for p in parts if p.id == "wing_R")
    for i, (m, mt) in enumerate(right.meshes):                                                     # no rivet strips in the wing's paint across it
        if mt.startswith("rivet"):
            C, N = m.V[m.F].mean(1), m.N[m.F].mean(1)
            k = (C[:, 1] > y0 - 0.012) & (C[:, 1] < y1 + 0.012) & (N[:, 2] > 0)
            right.meshes[i] = (Mesh(m.V, m.F[~k], m.N, m.UV), mt)
    right.add(walk, "black")
    return W, parts


# ------------------------------------------------------------------------------------------------ tail
def ridge(surf, uv, w, h):
    """A pressed bead on a skin along the parameters uv (n, 2): w wide, h high, its ends run out.  -> Mesh"""
    P, N = surf.P(uv), surf.N(uv)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    X = np.cross(N, T)
    e = np.minimum(np.arange(len(uv)), np.arange(len(uv))[::-1]) / 1.5
    k = np.clip(e, 0.0, 1.0)[:, None]
    v = A([-0.5, -0.27, 0.0, 0.27, 0.5])
    up = A([-0.0004, 0.52 * h, h, 0.52 * h, -0.0004])
    rows = np.stack([P + v[j] * w * X * (0.5 + 0.5 * k) + (np.where(k > 0, up[j] * k, -0.0004)) * N for j in range(5)], 1)
    m = details.surface(rows)
    return m if np.sum(m.N * np.repeat(N, 5, 0)) > 0 else m.flipped()


def make_tail(P, ctx, b):
    q = P.tail
    F = tail.fin(wing.Planform(q.fin, [(float(q.fin[0][0]), naca4c(0, 0, float(q.t_fin[0]))), (float(q.fin[-1][0]), naca4c(0, 0, float(q.t_fin[1])))], axis="z"), body=b,
                 tip_kw=dict(zip(("length", "rake", "te", "fall"), (float(v) for v in q.fin_tip))), fairing=dict(foot=0.025, height=0.028))
    F.plain(*q.z_rudder, tuple(q.xh_rudder), "rudder", q.rudder_range, corrugated=bead(q.bead), root_open=True)
    m, z1 = F._record(F.parts[-1]), float(q.z_rudder[1])                                           # in the rounded cap the fixed skin ends a little further forward: the nose of the turned rudder needs it there
    for k in ("up", "lo"):                                                                       # a straight line in space from the tail cone to the cap: the cove behind it is one, too
        z0, at_ = float(q.z_rudder[0]), lambda s, f=m[k]: float(F.pf.x_le(s) + f(s) * F.pf.chord(s))
        x0, x1 = at_(z0), at_(z1) - float(q.cap_room)
        m[k] = lambda s, a=x0, t=(x1 - x0) / (z1 - z0), z=z0: (a + t * (np.asarray(s, float) - z) - F.pf.x_le(s)) / F.pf.chord(s)
    m["tip_room"] = float(q.cap_room)
    F.take(F.seams(ribs=(float(q.fin[-1][0]) - 0.004,), spars=()), F.seams(ribs=(1.72, 2.12, 2.50), spars=(0.28,), rivets="only"))
    z0, z_end, step, xa, room = (float(v) for v in q.fin_beads)
    n = 5 if fast() else 9
    for z in np.arange(z0, z_end, step):
        xb = float(np.interp(z, A(q.z_rudder, float), A(q.xh_rudder, float))) - room / float(F.pf.chord(z))      # they end ahead of the rudder's gap
        for sg in (1, -1):
            F.take(Bag([(ridge(F.surf, np.stack([np.full(n, z), sg * np.sqrt(np.linspace(xa, xb, n))], 1), float(q.bead[2]), float(q.bead[1])), "livery_side")]))
    # ---- stabilator: the two halves end a few mm off the tail cone, each closed by a rib that follows it
    gap = float(q.stab_gap)
    room = lambda R: gap + 0.014 * smooth01((R[..., 0] - b.x1 + 0.12) / 0.08)                       # more of it round the end of the tail cone
    near = SimpleNamespace(implicit=lambda R: b.implicit(R) - room(R) - 0.006)                          # (a Wing's skin ends 6 mm inside its body's field)
    L, rake, te = (float(v) for v in q.stab_tip)
    naca = naca4c(0, 0, float(q.stab_t))
    pf = wing.Planform(q.stab, [(0, naca)])
    main, tab = tail.stabilator(pf, q.stab_hinge, q.stab_range, float(q.tab_gearing), tab_xt=float(q.tab_x), tab_y=tuple(float(v) for v in q.tab_y), tab_range=q.tab_range, body=near, tip="round", tip_kw=dict(length=L, rake=rake, te=te))
    H = wing.Wing(pf, body=near, name="stabilizer")
    x = np.r_[0.0, 0.0004, 0.002, 0.006, np.linspace(0.015, 0.80, 64)]
    f = lambda R: near.implicit(R) + 0.0055
    e = [wing.pierce(H.surf, sg * np.sqrt(x), f, 0.6, 0.0) for sg in (1, -1)]
    ok = e[0][1] & e[1][1]
    up, lo = (H.surf.P(np.stack([e[i][0][ok], sg * np.sqrt(x[ok])], 1)) for i, sg in enumerate((1, -1)))
    rib = details.surface(np.stack([up, 0.5 * (up + lo), lo], 1))
    rib = rib if rib.N[:, 1].mean() < 0 else rib.flipped()
    extra = Bag([(rib, "livery_plan")])
    y0, y1, step, xa, xb = (float(v) for v in q.stab_beads)
    for y in np.arange(y0 + step, y1, step):
        for sg in (1, -1):
            extra.add(ridge(H.surf, np.stack([np.full(n, y), sg * np.sqrt(np.linspace(xa, xb, n))], 1), float(q.bead[2]), float(q.bead[1])), "livery_plan")
    extra.take(H.seams(ribs=(1.392, 1.796), spars=()), H.seams(ribs=(0.42, 0.90, 1.38), spars=(0.27,), rivets="only"))
    main.take(extra, extra.mirrored())
    main.add(details.rbox((b.x1 + 0.048, 0.0, pf.point(0.0, 0.5, 0.0)[2]), (0.080, 0.060, 0.024), 0.004, None, 1), "livery_plan")        # the two halves are one behind the end of the tail cone
    dors = tail.dorsal(b, F, q.dorsal, half=float(q.dorsal_half), foot=float(q.dorsal_foot))
    fixed = F.build()
    rud = next(p for p in fixed if p.id == "rudder")                                                 # the nose of the rudder reaches under the fixed cap: it is closed on top
    sec, s1 = F._section(z1 - 4e-4), z1 - 4e-4
    rud.add(planar_cap(F._pt(s1, wing._Hinge(sec.airfoil, float(m["xh"](s1))).nose(25)), F.e_span), "livery_side")
    lip, lift = float(F.pf.x_le(z1) + m["up"](z1) * F.pf.chord(z1)), float(q.cap_lift)            # the hinge line leans: the top of the turned rudder's nose rises, so the fixed cap ends a little higher behind the lip
    for p in fixed:
        if p.id == "fin":
            for me, _ in p.meshes:
                k = (me.V[:, 0] > lip + 1e-4) & (me.V[:, 2] > z1 - 1e-4) & (me.V[:, 2] < z1 + lift)
                me.V[k, 2] = z1 + lift
    return fixed + [main, tab, dors], F, H


# ------------------------------------------------------------------------------------------------ cowl, propeller
def cowl_piece(b, part, g):
    """Cuts the hole g < 0 out of the cowl's skin behind the nose bowl (the first mesh of prop.cowling).  -> the piece, with its parameters"""
    m, mt = part.meshes[0]
    m = refine(b.surf, S22.with_uv(b, m), [(g, 0.012)], levels=4)
    piece, m = cut(b.surf, m, g)
    part.meshes[0] = (Mesh(m.V, m.F, m.N), mt)
    return piece


def make_nose(P, ctx, b):
    q = P.power
    hub, n, R = A(q.hub, float), int(q.blades), 0.5 * float(q.dia)
    Rs, Ls, back = (float(v) for v in q.spinner)
    yc, zc, r = (float(v) for v in q.inlet)
    a = np.linspace(0, 2 * np.pi, 64, endpoint=False)
    inlet = [Outline(np.stack([s * yc + r * np.cos(a), zc + r * np.sin(a)], 1)) for s in (-1, 1)]
    x0, x1, w, deg = (float(v) for v in q.outlet)
    x, y, z, re, L = (float(v) for v in q.exhaust)
    cowl = prop.cowling(b, inlets=inlet, bowl=float(q.bowl), spinner_r=Rs + 0.007, spinner_x=float(hub[0]) + back + 0.010, spinner_z=float(hub[2]), split_z=float(q.split_z), x_back=float(q.cowl_end), step=0.05, around=AROUND, fasteners=False, lip=0.018,
                        flaps=[(x0, x1, -w, w, deg)], exhaust=[dict(p=(x, y, z), d=(0.25, 0.0, -1.0), r=re, L=L)])
    c = cowl[0]
    c.meshes[:] = [(m, mt) for m, mt in c.meshes if mt != "seam"]
    axis, gap_x = hub * [0, 1, 1], float(hub[0]) + back + 0.010                                    # the ring behind the gap round the spinner runs inward: upright, it would stand over the low middle of the cowl
    for m, mt in c.meshes:
        if mt == "black":
            r = np.linalg.norm((m.V - axis)[:, 1:], axis=1)
            k = (m.V[:, 0] > gap_x + 0.015) & (m.V[:, 0] < gap_x + 0.045) & (np.abs(r - Rs - 0.007) < 0.012)
            m.V[k, 1:] = axis[1:] + 0.80 * (m.V[k, 1:] - axis[1:])
    c.take(S22.cowl_joints(P, b, inlet[1]))
    d = P.doors
    o = Outline.poly(d.louvre, d.louvre_r)                                                          # the wedge-shaped air inlet low on the port side: a ramp that sinks in aft
    piece = cowl_piece(b, c, b.surf.metric(lambda R_: np.where(R_[:, 1] < 0, o.sdf(R_[:, 0], R_[:, 2]), 1.0)))
    from lib.body import wall
    x_a, x_b = o.lo[0], o.hi[0]
    sink = lambda V: 0.055 * np.clip((V[:, 0] - x_a) / (x_b - x_a), 0, 1)
    floor = Mesh(piece.V - sink(piece.V)[:, None] * piece.N, piece.F, piece.N)
    side = wall(piece, 0.060, hole=True)                                                             # painted cheeks; only the mouth at the rear edge is dark
    mouth = side.V[side.F][:, :, 0].min(1) > x_b - 0.012
    c.add(floor, "livery_side").add(Mesh(side.V, side.F[~mouth], side.N), "livery_side").add(Mesh(side.V, side.F[mouth], side.N), "inlet_dark")
    c.take(details.outline_seam(b, Outline.poly(d.oil, d.oil_r), "plan", 1))
    fit = new_part("details_engine", detail=True)
    split_small(c, fit, ("steel_dark", "vent_dark"))
    sp = prop.spinner(Rs, Ls, n, back=back, nose=0.10, blade_r=0.048, material="chrome").take(S22.blade_wells(n, Rs, Ls, back, 0.10, 0.048))
    bl = prop.blade(R, q.chord, q.twist, section="clark", tip="q", bands=[(0.970, 1.0, "blade_white"), (0.930, 0.950, "blade_white")], r0=0.105)
    return cowl + [fit] + prop.propeller(n, hub, spinner=sp, blade=bl, pitch="fixed", rpm=float(q.rpm_run))


# ------------------------------------------------------------------------------------------------ cabin
def make_interior(P, ctx, b, panes):
    q = P.interior
    z = float(q.floor)
    ck, st, lin = new_part("cockpit_interior"), new_part("cabin_seats", qty=3), new_part("cabin_lining")
    for s in (-1, 1):
        ck.take(interior.seat((q.front[0], s * q.front[1], z), w=0.47, back_h=0.60, recline=12.0, base=0.22))
    st.take(interior.bench((q.rear[0], 0.0, z), w=float(q.rear[1]), back_h=0.50, places=2, recline=15.0, base=0.18))
    x, z0, z1 = (float(v) for v in q.panel)
    ck.take(interior.panel(b, x, z0, z1, displays=[(-0.250, z1 - 0.135, 0.27, 0.18), (0.060, z1 - 0.135, 0.27, 0.18)], gauges=[(0.330, z1 - 0.09, 0.036), (0.330, z1 - 0.18, 0.036)]), interior.glareshield(b, q.shield[0], q.shield[1], z1 + 0.010))
    for s in (-1, 1):
        ck.take(interior.yoke((x + 0.19, s * q.front[1], z1 - 0.215), w=0.29))
    lin.take(interior.cabin_lining(b, 1.42, q.back, z, offset=float(q.roof), openings=panes, step=0.05, around=72, bulkheads=(float(q.back) - 0.01,), grow=-0.003))
    return [ck, st, lin]


# ------------------------------------------------------------------------------------------------ gear, parked axes
def make_gear(P, ctx, b, W):
    q, att = P.gear, ctx.att
    ax = A([q.main[0], q.main[1], q.axle_main], float)
    dm, wm = float(q.tyre_main), float(q.width_main)
    inset = float(q.strut_inset)
    lines, _ = S22.pant_lines(q, "main")
    pm, bm = gear.pant(ax, 0.9, 0.0, 0.38, float(np.interp(0.0, *A(q.main_keel).T)), split_z=float(ax[2]) + 0.07, tyre_size=(dm, wm), n_top=2.9, lines=lines(ax[2]))
    top = att.point(A([q.main[0] + 0.012, q.main[1] - inset, q.strut_top], float))
    main = new_part("gear_main_R").take(gear.oleo_main(top, ax, float(q.strut[0]), float(q.strut[1]), float(q.strut_shown), links=None, inset=inset, material="livery_side"),
                                        gear.wheel_set(ax, dm, wm, float(q.rim_main), n=56, holes=0, bolts=0, axle_in=inset, material="steel_dark", brake_side=0))
    # the collar of the fairing round the leg
    ch, th, zt = (float(v) for v in q.neck)
    foot = ax - [0, inset, 0]
    d = (foot - top) / np.linalg.norm(foot - top)
    on = lambda z: top + (z - top[2]) / d[2] * d
    zs = np.linspace(zt, 0.30, 7)                                                                   # its lower end leans into the fairing, so that it ends inside
    path = np.stack([on(z) + [0, float(q.neck_lean) * np.clip((0.46 - z) / 0.16, 0, 1) ** 1.5, 0] for z in zs])
    leg, S = S22.limb(path, (ch, 1.12 * ch), (th, th), tip=lambda R: bm.implicit(R - [0, ax[1], 0]), tip_fillet=(*q.neck_fillet, 0.0))
    leg.add(details.fan(S.P(np.stack([np.full(60, 0.0), wing.round_w(61)[:-1]], 1)), -d), "black")
    pm.take(leg)
    na = A([q.nose, 0.0, q.axle_nose], float)
    dn, wn = float(q.tyre_nose), float(q.width_nose)
    lines, _ = S22.pant_lines(q, "nose")
    tp = att.point(A([*q.nose_top], float))
    nose = gear.oleo_nose(tp, na, "two", tyre_d=dn, tyre_w=wn, rim_d=float(q.rim_nose), pedal_deg=float(q.steer), r_cyl=float(q.nose_strut[0]), r_piston=float(q.nose_strut[1]), stroke_shown=float(q.nose_shown), n=52, holes=0, bolts=0, crown=0.004,
                          link_lift=0.052, tuck=0.026)
    nose[1].meshes[:] = Bag(nose[1].meshes).repainted(wheel="steel_dark").meshes
    pn, bn = gear.pant(na, 0.8, 0.0, 0.36, float(np.interp(0.0, *A(q.nose_keel).T)), split_z=float(na[2]) + 0.07, tyre_size=(dn, wn), n_top=2.8, leg=tuple(float(v) for v in q.nose_hole), lines=lines(na[2]))
    pants = both([new_part("pant_main_R").take(pm)]) + [new_part("pant_nose").take(pn)]
    hid = new_part("details_wheels_R", detail=True)
    split_small(main, hid, ("steel_dark", "steel", "wheel", "metal", "chrome", "black", "cadmium"))
    inner = new_part("details_wheel_nose", parent="nose_steer", detail=True)
    split_small(nose[1], inner, ("steel_dark", "steel"))
    return both([main, hid]) + nose + [inner] + pants, dict(main=bm, nose=bn, ax=ax, na=na, top=top, tp=tp)


# ------------------------------------------------------------------------------------------------ fittings, level axes
def make_details(P, ctx, b, W, F, H, parts):
    q, la, w = P.details, P.lamps, P.wing
    by = {p.id: p for p in parts}
    fit, big = new_part("details_small", detail=True), new_part("details", detail=True)
    pair = lambda bag: Bag().take(bag, bag.mirrored())
    x, y, L, rake = (float(v) for v in q.com)
    fit.take(details.antenna_whip(*b.on_top(x, y), L=L, rake=rake, r=0.0028))
    for x, y in q.pucks:
        big.take(details.puck(*b.on_top(x, y), size=tuple(float(v) for v in q.puck_size)))
    for x, h, c in q.belly:
        big.take(details.antenna_blade(*b.on_belly(x, 0.0), h=h, chord=c, taper=0.55, sweep=24.0))
    x, z, L, sw = q.vee
    fit.take(details.antenna_vee((x, 0.0, z), L=float(L), sweep=float(sw), rise=0.0, r=0.0032))
    # ---- wing: caps, rings, fences on the leading edge, lift detector, blade pitot, position lamps
    up = Bag().take(details.fuel_cap(*W.on_skin(*q.cap), r=0.046), details.tie_ring(*W.on_skin(*q.tie, upper=False)))
    ln, hg = (float(v) for v in w.fence)
    for y in w.fences:
        p, n = W.on_chord(float(y), 0.018)
        up.take(Bag([(details.fin_plate(p - 0.004 * n, n, (1.0, 0, 0), hg, ln, taper=0.45, sweep=0.0, t=0.045), "livery_plan")]))
    big.take(pair(up))
    p, n = W._pn(A([float(q.vane[0])]), A([-0.10]))
    fit.take(details.stall_tab(p[0], n[0], w=0.03).mirrored())
    p, n = W.on_skin(*q.pitot, upper=False)
    fit.take(details.pitot(p, n, kind="blade", size=(0.150, 0.09), material="livery_plan").mirrored())
    y, xc = (float(v) for v in w.nav)
    p, n = W.on_chord(y, xc)
    nav = Bag().take(details.nav_lamp(p, n, "navR", r=0.014, h=0.016, teardrop=0.050, src="[obs] on the tip; [inf] place"))
    p, n = W.on_chord(y, xc + 0.16)
    nav.take(details.strobe(p, n, "strobeR", r=0.013, h=0.016, src="[obs] on the tip; [inf] place"))
    by["wing_R"].take(nav)
    by["wing_L"].take(nav.mirrored())
    # ---- fin top and tail: tail lamp on the rudder's trailing edge, wicks, ring
    x, z = la.tail
    e = F.pf.point(z, 1.0, 0.0)
    by["rudder"].add(details.rev([(-0.070, 0.0), (-0.050, 0.0075), (-0.020, 0.0135), (0.0, 0.0150), (0.006, 0.0140)], e, (1.0, 0, 0), 24), "livery_side").take(details.nav_lamp(e + [0.004, 0, 0], (1, 0, 0), "tail", r=0.0120, h=0.018, src="[obs] at the tail; [inf] place"))
    x = float(la.strobe[0])
    top = np.concatenate([m.V for m, mt in by["fin"].meshes if mt == "livery_side"])
    z = float(top[np.abs(top[:, 0] - x) < 0.03, 2].max())
    by["fin"].take(details.strobe((x, 0.0, z - 0.003), (0, 0, 1.0), "strobeTail", r=0.013, h=0.020, src="[obs] on the fin top; [inf] place"))
    fit.take(details.tie_ring(*b.on_belly(q.tail_ring, 0.0), r=0.026, wire=0.0045))
    # ---- fuselage: boarding step, grab handle, starboard only
    s0, s1, s2 = (A(v, float) for v in q.step)
    fit.add(details.tube(details.bent_path([s0, s1, s2], 0.040, 5), 0.0125, 14), "black").add(details.rbox(0.5 * (s1 + s2) + [0, 0.03, 0.010], (0.085, 0.13, 0.010), 0.004, None, 1), "black")
    x, z = (float(v) for v in q.grab)
    e = [b.on_side(x + dx, z, 1) for dx in (-0.060, 0.060)]
    P_ = [e[0][0] - 0.004 * e[0][1], e[0][0] + 0.030 * e[0][1], e[1][0] + 0.030 * e[1][1], e[1][0] - 0.004 * e[1][1]]
    fit.add(details.tube(details.bent_path(P_, 0.015, 4), 0.0060, 12), "metal")
    y0, y1, y2, y3 = (float(v) for v in q.wicks)
    for S, pid, ys_ in ((W, "aileron", (y0, y1)),):
        for y in ys_:
            wk = details.wick(S.pf.point(y, 0.997, 0.0) - [0.01, 0, 0], L=0.13, material="strip_grey")
            by[pid + "_R"].take(wk)
            by[pid + "_L"].take(wk.mirrored())
    for y in (y2, y3):
        by["stabilator"].take(pair(details.wick(H.pf.point(y, 0.997, 0.0) - [0.012, 0, 0], L=0.13, material="strip_grey")))
    by["rudder"].take(*(details.wick(F.pf.point(z, 0.997, 0.0) - [0.012, 0, 0], L=0.13, material="strip_grey") for z in (1.70, 2.00)))
    return [fit, big]


# ------------------------------------------------------------------------------------------------ far shape, level axes
def make_far(P, ctx, b, W, F, H, panes, dorsal, info):
    """Level L3: the same surfaces sampled coarsely."""
    q, at, body = P.gear, ctx.att, Bag([])
    full = wing.Wing(H.pf, name="stabilizer")
    full._tip, full._tipsurf = None, None
    full.tip("round", length=float(P.tail.stab_tip[0]), rake=float(P.tail.stab_tip[1]), te=float(P.tail.stab_tip[2]))
    fat = lambda far, k, c: Bag([(Mesh((m.V - c) * k + c, m.F, m.N), mt) for m, mt in far.meshes])         # few corners lie inside the round shape: grown by what they lose in area
    body.take(fat(coarse.far_body(b, 11, 18, x0=b.x0 + 0.05), A([1.0, 1.008, 1.008]), A([0.0, 0.0, 1.15])), glazing.far_panes(b, panes, step=0.50), coarse.far_wing(S22.sparse(W), ns=1, nw=7, without=[W.flap]), coarse.far_surf(dorsal.surf, dorsal.surf.ulim[0] + np.ptp(dorsal.surf.ulim) * A([0, 0.5, 0.85, 1.0]), (-1.0, -0.42, 0.0, 0.42, 1.0)),
              coarse.far_wing(F, ns=1, nw=7), fat(coarse.far_wing(full, ns=1, nw=7), A([1.0, 1.0, 1.06]), H.pf.point(0.0, 0.3, 0.0)))
    Rs, Ls, back = (float(v) for v in P.power.spinner)
    hub = A(P.power.hub, float)
    body.add(revolve([(back - Ls, 0.0), (back - 0.45 * Ls, 0.66 * Rs), (back, Rs)], n=6, axis_origin=hub, axis_dir=(1, 0, 0)), "chrome")
    lev = lambda bag: bag.moved(at.Mi)
    foot = info["ax"] - [0, float(q.strut_inset), 0]
    for s in (1, -1):
        w = Bag().take(coarse.far_wheel(info["ax"], info["ax"][2], float(q.width_main), n=6), fat(coarse.far_body(info["main"], 6, 6), A([1.0, 1.08, 1.05]), A([info["ax"][0], 0.0, 0.29])).moved(np.array([[1, 0, 0, 0], [0, 1, 0, info["ax"][1]], [0, 0, 1, 0], [0, 0, 0, 1.0]])), coarse.far_tube(info["top"], foot + [0, 0, 0.2], 0.056, 4, "livery_side"))
        body.take(lev(w if s > 0 else w.mirrored()))
    body.take(lev(Bag().take(coarse.far_wheel(info["na"], info["na"][2], float(q.width_nose), n=6), fat(coarse.far_body(info["nose"], 6, 6), A([1.0, 1.08, 1.05]), A([info["na"][0], 0.0, 0.29])), coarse.far_tube(info["tp"], info["na"] + [0, 0, 0.2], 0.03, 4, "gear_leg"))))
    flap = coarse.far_flap(S22.sparse(W), W.flap, ns=1, nw=7)
    return coarse.far_parts([body], [("flap_R", flap), ("flap_L", flap.mirrored())])


def wing_area(P, W):
    """The printed area counts the straight 63-inch chord to the centre line and the taper out to the last printed station, without the glove."""
    ws, c = P.wing.ws, P.wing.chord
    return float(2 * (ws[2] * W.pf.chord(float(ws[2])) + 0.5 * (ws[3] - ws[2]) * (c[2] + c[3])))


def build(P, ctx):
    b, panes, parts = make_body(P, ctx)
    W, wings = make_wing(P, ctx, b)
    tails, F, H = make_tail(P, ctx, b)
    parts += wings + tails + make_nose(P, ctx, b) + make_interior(P, ctx, b, panes)
    legs, info = make_gear(P, ctx, b, W)
    parts += make_details(P, ctx, b, W, F, H, parts)
    parts += make_far(P, ctx, b, W, F, H, panes, next(p for p in tails if p.id == "dorsal"), info)
    long = S22.level_length(parts, P.details.length_level, 0.03, "TCDS UK.TC.A.00019, p. 5")
    out = S22.unpinched(ctx.att.pose(parts) + legs)
    ctx.checks += [long] + verify.movers_clear(out, P) + verify.surface_travel(out, P, b, ctx.att) + verify.interior_inside(out, b, ctx.att) + verify.lining_closed(out, ctx.att) + verify.pane_bulges(b, panes[0]) + [verify.row("wing area", P.dims.wing_area, wing_area(P, W), 0.01 * float(P.dims.wing_area), "m2", "TCDS UK.TC.A.00019, p. 5")]
    return out
