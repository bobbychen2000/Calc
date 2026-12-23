"""
Cessna 152: the calls that turn params.py into parts (package T1B).  Shared with types/c172 and types/c182: small tools, fuselage lines, pods.  Its own: the two-seat cabin with a rear window that wraps round
it and two windows in the roof, one side window a side, the smaller wing whose inner end stands over the narrowing cabin, the lamps and the air filter in the cowl's nose, bare wheels on tubular legs, the angular
dorsal strip.

  airframe in level axes: make_body, make_wing, make_tail, make_nose, make_interior, make_details, make_far    ->    ctx.att.pose()
  gear in parked axes: make_gear (the tyres stand on z = 0)
"""
from __future__ import annotations
from contextlib import contextmanager
import numpy as np

from lib import coarse, details, gear, glazing, interior, prop, tail, verify, wing
from lib.assemble import both, new_part
from lib.body import Body, sound
from lib.kernel import Bag, Mesh, Outline, naca4c, planar_cap, revolve, smin
from lib.params import type_module

C172, C182, S22 = type_module("c172", "build_type"), type_module("c182", "build_type"), type_module("sr22", "build_type")
A = np.array
AROUND = C172.AROUND
split_small, bead, both_sides = C172.split_small, C172.bead, C182.both_sides


# ------------------------------------------------------------------------------------------------ fuselage and glazing, level axes
def openings(P, b):
    """Every window of the fuselage: ([windshield], [cabin windows])."""
    q = P.glazing
    x0, y0, z0 = (float(v) for v in q.ws_corner)
    corner = lambda R: smin(np.minimum(np.abs(R[:, 1]) - y0, R[:, 2] - z0), R[:, 0] - x0, 0.05)      # the upper corners stop at the wing roots
    ws = glazing.windshield(b, [glazing.limit_side(q.ws_sill, "above"), glazing.limit_lean(*q.ws_post, "fwd"), glazing.limit_plan([(0.0, q.ws_top), (0.6, q.ws_top)], "fwd"), corner],
                            radii=q.ws_r, frame=q.frame, reveal=0.023)
    win = [*glazing.side_window(b, "door", q.door, 0, r=q.door_r, frame=q.frame, reveal=0.023)]
    y1, z1 = (float(v) for v in q.back_corner)
    under = lambda R: np.minimum(np.abs(R[:, 1]) - y1, R[:, 2] - z1)                           # at the sides the glass stops below the wing root
    win.append(glazing.rear_window(b, [glazing.limit_lean(*q.back_front, "aft"), glazing.limit_side(q.back_sill, "above"), glazing.limit_plan(q.back_aft, "fwd"), under], radii=q.back_r, post=q.back_post, frame=q.frame, reveal=0.023))
    x, y, hx, hy, r = (float(v) for v in q.roof)
    o = Outline.rrect(x, y, hx, hy, r)
    for side, t in ((1, "R"), (-1, "L")):                                                     # the two fixed windows in the cabin top
        f = lambda R, side=side: np.maximum(np.maximum(o.sdf(R[:, 0], side * R[:, 1]), b.z_mw(R[:, 0]) - R[:, 2]), 0.01 - side * R[:, 1])
        win.append(glazing._opening(b, f"roof_{t}", b.metric(f), None, q.frame, 0.0, 0.023, "glass_cabin", "seal_cabin", (), "livery_side", 0.0, side))
    return ws, win


def make_body(P, ctx):
    b = Body(**P.body)
    ctx.body = b
    ws, win = openings(P, b)
    cut = b.skin([ws, *win], x0=P.power.cowl_end, around=AROUND)
    fus = new_part("fuselage", info={"length": f"{P.dims.length:.2f} m as it stands"}).add(cut["skin"], "livery_side").add(cone_end(b), "livery_side")
    shield = new_part("windshield").take(glazing.glaze(b, ws, cut["windshield"]))
    panes = new_part("cabin_windows").take(*(glazing.glaze(b, o, cut[o.name]).repainted(**({"lining": "strip_grey"} if i > 1 else {})) for i, o in enumerate(win)))
    rim = new_part("details_reveals", detail=True)                                           # all but the door windows: their reveals follow tight curves
    split_small(panes, rim, ("strip_grey",))
    small = new_part("details_doors", detail=True).take(skin_lines(P, b, [ws, *win]))
    split_small(small, fus, ("seam", "rivet_row_x", "rivet_row_z"))
    q = P.glazing
    w, x1 = float(q.back_post), float(q.back_aft[0][1])                                        # the painted strip over the middle post of the rear window, from the roof's edge to the deck
    (xa, za), (xb, zb) = q.back_front
    x = np.linspace(2.5, 3.2, 400)
    x0 = float(x[np.argmax(x > xa + (b.z_top(x) - za) / (zb - za) * (xb - xa))])
    fus.add(details.strip_on(b, np.stack([np.linspace(x0 + 0.002, x1 - 0.002, 30), np.zeros(30)], 1), 2.3 * w, 0.0016), "livery_side")
    return b, [ws, *win], [fus, shield, panes, rim, small]


def skin_lines(P, b, panes):
    """Doors, frames and rivet rows on the fuselage skin."""
    d, s, out = P.doors, P.details, Bag()
    door = Outline.poly(d.outline, d.r)
    for side in (1, -1):
        out.take(details.outline_seam(b, door, "side", side, w=0.0042))
        for x, z, long in d.hinges:
            p, n = b.on_side(x, z, side)
            out.take(details.hinge_cover(p, n, b.on_side(x + float(long), z, side)[0] - p, size=(float(long), *(float(v) for v in d.hinge_size))))
        out.take(details.handle(*b.on_side(*d.handle, side), size=(0.11, 0.028), kind="flush"))
    t = np.linspace(0, 1, 161)
    keep = clear_of(P, b, panes)
    for i, x in enumerate(float(v) for v in s.frames):
        for run in keep(np.stack([np.full_like(t, x), t], 1)):
            if i in (2, 4, 7):                                                               # joints of the tail cone's skins
                out.take(details.seam(b, run))
            out.take(details.rivets(b, run + [0.012, 0], axis="z"))
    x = np.linspace(P.power.cowl_end + 0.02, float(s.stringers_from), 160)                      # lengthwise rows: one at a constant distance from the middle under the belly, ...
    t = np.linspace(0.30, 0.5, 300)
    under = A([np.interp(-float(s.belly_row), -b.surf.P(np.stack([np.full_like(t, v), t], 1))[:, 1], t) for v in x])
    for side in (1, -1):
        for run in keep(np.stack([x, under if side > 0 else 1 - under], 1)):
            out.take(details.rivets(b, run, axis="x"))
    x = np.linspace(float(s.stringers_from), b.x1 - 0.02, 160)                                  # ... the stringers of the tail cone behind the rear window
    for tt in (float(v) for v in s.stringers):
        for side in (1, -1):
            for run in keep(np.stack([x, np.full_like(x, tt if side > 0 else 1 - tt)], 1)):
                out.take(details.rivets(b, run, axis="x"))
    return out


def clear_of(P, b, panes, margin=0.022):
    """-> f(uv (n, 2)) -> the runs of a skin line that keep clear of windows, doors and the wing root."""
    door = Outline.poly(P.doors.outline, P.doors.r)
    x0, _, z0 = (float(v) for v in P.glazing.ws_corner)
    st = P.wing.stations[3]

    def f(uv):
        R = b.surf.P(uv)
        ok = np.ones(len(uv), bool)
        for o in panes:
            ok &= o.g(R, uv) > margin
        ok &= np.abs(door.sdf(R[:, 0], R[:, 2])) > margin
        ok &= ~((R[:, 2] > z0 - 0.08) & (R[:, 0] > x0 - 0.05) & (R[:, 0] < float(st[1]) + float(st[2]) + 0.08))
        idx = np.nonzero(ok)[0]
        return [uv[run] for run in np.split(idx, np.nonzero(np.diff(idx) > 1)[0] + 1) if len(run) > 2]
    return f


# ------------------------------------------------------------------------------------------------ wing, strut
def fair_tip(W, x1):
    """The edge of the drooped tip leaves the wing's leading edge level and falls gently to the lower skin over the chord share x1.  (As built by Wing.tip it drops there at once, as steeply as the wing's
    nose is round: a notch in the outline, which a lamp cover hides on other types.)  The whole tip follows, by the share with which each skin runs into the edge.  Changes W's tip in place."""
    T, _, _ = W._tipsurf
    old, (m, mat) = T.fn, W._tip.meshes[0]
    q = np.linspace(0, 1, 400)
    e = old(np.stack([np.full(400, np.pi / 2), q], 1))[:, 2]
    x = np.clip(q * q / x1, 0, 1)
    drop = (e[0] - e) * (1 - x * x * (3 - 2 * x))                                            # what the edge rises by at the root q of the chord share

    def fn(uv):
        a, w = np.sin(np.clip(uv[:, 0], 0, np.pi / 2)), np.clip(uv[:, 1], -1, 1)
        far = 1 - np.sqrt(np.maximum(1 - a ** 2.2, 0.0))                                      # the two laws of Wing.tip
        P = np.array(old(uv), float)
        P[:, 2] += np.interp(np.abs(w), q, drop) * np.where(w >= 0, far, 0.78 * a ** 2.4 + 0.22 * far)
        return P
    T.fn = fn
    W._tip.meshes[0] = (Mesh(T.P(m.UV), m.F, T.N(m.UV), m.UV), mat)


def make_wing(P, ctx, b):
    q = P.wing
    n4 = lambda v: naca4c(int(v) // 1000 / 100, int(v) // 100 % 10 / 10, int(v) % 100 / 100)
    pf = wing.Planform(q.stations, [(0, n4(q.section)), (float(q.stations[4][0]), n4(q.section)), (float(q.stations[5][0]), n4(q.section_tip))], smooth=float(q.smooth))
    W = wing.Wing(pf, body=b)
    W.flap = W.slotted_flap(*q.y_flap, x_lo=q.flap_lo, x_lip=q.flap_lip, max=q.flap_max, settings=q.flap_settings, hinge=q.flap_hinge, travel=q.travel, gap=float(q.gap[0]), corrugated=bead(q.bead_flap), tracks=[dict(y=float(y)) for y in q.flap_tracks])
    W.plain(*q.y_aileron, q.xh_aileron, "aileron", q.aileron_range, gap=(float(q.gap[1]), float(q.gap[2])), corrugated=bead(q.bead_aileron))
    length, droop, rake = (float(v) for v in q.tip)
    W.tip("drooped", length=length, droop=droop, rake=rake)
    fair_tip(W, float(q.tip_fair))
    W.root_fairing([tuple(r) for r in q.root], [tuple(r) for r in q.root_height], tail=float(q.root_tail))
    W.boots(*(float(v) for v in P.details.air_inlet), material="vent_dark", r=0.006)              # cabin air inlets
    W.take(W.seams(ribs=(float(q.stations[3][0]) + 0.12, float(q.ribs[1]), float(q.ribs[3])), spars=q.spars), W.seams(ribs=q.ribs, spars=q.spars, rivets="only"))
    strut = W.strut(*q.strut, chord=tuple(q.strut_chord), t=float(q.strut_t), cuffs=dict(body=dict(zip(("length", "height"), q.cuff_body), material="livery_side"), wing=dict(zip(("length", "height"), q.cuff_wing))))
    ctx.root = [(float(q.stations[0][1]) + 0.02, float(q.stations[2][3]) - 0.10), (float(q.stations[3][1] + q.stations[3][2]), float(q.stations[2][3]) - 0.06)]
    return W, both(W.build() + [strut])


# ------------------------------------------------------------------------------------------------ tail
def make_tail(P, ctx, b):
    q = P.tail
    sec = lambda s1: [(0, naca4c(0, 0, float(q.t_stab[0]))), (float(s1), naca4c(0, 0, float(q.t_stab[1])))]
    length, rake, te, fall = (float(v) for v in q.fin_tip)
    F = tail.fin(wing.Planform(q.fin, sec(q.fin[-1][0]), axis="z"), body=b, tip_kw=dict(length=length, rake=rake, te=te, fall=fall), fairing=dict(foot=0.026, height=0.026))
    tail.rudder(F, *q.z_rudder, q.xh_rudder, q.rudder_range, horn=dict(zip(("s", "x", "slant"), q.horn_rudder)), foot=Outline.poly(q.foot, q.foot_r).pts, foot_half=foot_width(P, F, b))
    H = tail.stabiliser(wing.Planform(q.stab, sec(q.stab[-1][0])), body=b, tip_kw=dict(length=float(q.stab_tip)), fairing=dict(foot=float(q.root[0]), height=float(q.root[1])))
    y0, y1, x0, x1 = q.elevator_tab
    el = tail.elevator(H, *q.y_elevator, q.xh_elevator, q.elevator_range, horn=dict(zip(("s", "x"), q.horn_elevator)), tab=dict(y0=y0, y1=y1, xt=(x0, x1), gearing=0.0, range=q.tab_range), inner=q.elevator_inner)
    F.take(F.seams(ribs=(float(q.fin[-1][0]) - 0.004,), spars=()), F.seams(ribs=q.fin_ribs, spars=(0.30, 0.58), rivets="only"))
    H.take(H.seams(ribs=q.stab_ribs, spars=(0.16, 0.50), rivets="only"), H.seams(ribs=(float(q.stab[-1][0]) - 0.004,), spars=(0.16,)))
    F.take(C182.horn_ledge(F, float(q.horn_rudder[1])))
    with fine_foot():
        fixed = F.build()
    rud = next(p for p in fixed if p.id == "rudder")                                          # the foot runs out to a rim without thickness: triangles that lie wholly in the plane of symmetry go
    for m, _ in rud.meshes:                                                                  # the lid of the foot as well keeps clear of the rudder's rim
        if m.nf and np.ptp(m.V[:, 2]) < 1e-6 and m.N[:, 2].min() > 0.9 and abs(m.V[0, 2] - float(q.z_rudder[0])) < 0.02:
            m.V[:, 1] *= 0.99
    rud.meshes[:] = [(Mesh(m.V, m.F[np.abs(m.V[m.F][:, :, 1]).max(1) > 5e-5], m.N, m.UV), mat) for m, mat in rud.meshes]
    fixed += H.build()[:1]
    rows = Bag()                                                                            # smooth skins with a rivet row along each rib, ahead of the tab
    for y in (float(v) for v in q.elevator_ribs):
        w = np.sqrt(np.linspace(float(q.xh_elevator[1]) + 0.045, float(x1) - 0.03, 30))
        for g in (1, -1):
            rows.take(details.rivets(H.surf, np.stack([np.full(30, y), g * w], 1), axis="x"))
    for p in el:
        if p.id in ("elevator_R", "elevator_L"):
            p.take(rows if p.id.endswith("R") else rows.mirrored())
    lean_tip_gap(fixed + el, H, float(q.horn_elevator[1]))
    rung_wall(next(p for p in fixed if p.id == "rudder"))
    smooth_skin(next(p for p in fixed if p.id == "fin"), F.pf, 1.75, float(q.fin[-1][0]) - 0.002)
    fillet = tail.dorsal(b, F, q.dorsal, half=float(q.dorsal_half), foot=float(q.dorsal_foot))
    for m, _ in fillet.meshes:                                                              # its foot 2.5 mm under the crown, so that no slit opens in the coarser levels
        if m.UV is not None:
            m.V[np.abs(m.UV[:, 1]) > 0.999, 2] -= 0.0025
    return fixed + el + [fillet], F, H


@contextmanager
def fine_foot(front=0.055, step=0.0025, rows=0.008):
    """The rudder's foot is sampled in rows 50 mm apart, so that its rounded front edge comes out ragged.  While this is open, the library samples it every `step` over the first `front` metres and in rows
    `rows` apart.  (The library has no argument for it.)"""
    class Fine(tail.Surf):
        def grid(self, us, vs):
            us = np.asarray(us, float)
            z = np.unique(np.r_[us, np.linspace(us[0], us[-1], int(np.ptp(us) / rows) + 1)])
            a, b = self.P(np.array([[us.mean(), 0.0], [us.mean(), 1.0]]))[:, 0]
            v = np.sqrt(np.arange(step, front, step) / (b - a))
            v = np.unique(np.r_[0.0, v, np.abs(vs)[np.abs(vs) > v[-1] + 0.01]])
            z = np.r_[z[np.r_[True, np.diff(z) > 1e-3] & (z < us[-1] - 1e-3)], us[-1]]
            m = super().grid(z, np.r_[-v[:0:-1], v])
            m.V[m.V[:, 2] > us[-1] - 1e-6, 1] *= 0.99                                        # its upper rim lies on the lower rim of the rudder: 0.3 mm inside, so that the packer does not join the two
            return m
    old = tail.Surf
    tail.Surf = Fine
    try:
        yield
    finally:
        tail.Surf = old


def cone_end(b, bulge=0.0035):
    """The rear end of the tail cone ahead of the rudder's foot, in the colour of the cone: a flat wall whose middle stands out by `bulge`, so that the slot there is narrower than at its edges.  -> Mesh"""
    m = b.cap(1)
    V, N = m.V.copy(), np.tile(A([1.0, 0, 0]), (m.nv, 1))
    keep = Mesh(V, m.F, N)
    z0, z1 = V[:, 2].min() + 0.012, V[:, 2].max() - 0.012
    y, z = np.array([-0.022, -0.012, 0.012, 0.022]), np.array([z0, z0 + 0.01, z1 - 0.01, z1])
    x = V[:, 0].max() + bulge * np.outer([0, 1, 1, 0], [0, 1, 1, 0]) - 0.0005
    P = np.stack([x, *np.broadcast_arrays(y[None, :], z[:, None])], -1).reshape(-1, 3)
    F = [(4 * i + j, 4 * i + j + 1, 4 * i + j + 5) for i in range(3) for j in range(3)] + [(4 * i + j, 4 * i + j + 5, 4 * i + j + 4) for i in range(3) for j in range(3)]
    pad = Mesh(P, A(F).astype(int), np.tile(A([1.0, 0, 0]), (16, 1)))
    n = keep.nv
    return Mesh(np.vstack([keep.V, pad.V]), np.vstack([keep.F, pad.F + n]), np.vstack([keep.N, pad.N]))


def smooth_skin(part, pf, s0, s1, tol=0.0003, passes=6):
    """Long triangles that start at a corner of a cut-out run across the round nose of the fin and show as a crease.  Their edges are halved, new points on the surface, until none leaves it by more than
    tol; every point of the skin takes the normal of the surface.  Only between the spans s0 and s1 and where both ends lie on the skin.  Changes the part in place."""
    def on(V):                                                                               # nearest point of the surface at the same chord share and span, and its normal
        s, sg = V[:, 2], np.where(V[:, 1] >= 0, 1.0, -1.0)
        xc = np.clip((V[:, 0] - pf.x_le(s)) / pf.chord(s), 0, 1)

        def at(w, q):
            t = np.empty(len(q))
            for i, (a, v) in enumerate(zip(np.clip(w, 0, 1) ** 2, q)):
                t[i] = float(pf.airfoil(float(v))._t(np.array(a)))
            return pf.point(q, w * w, sg * t)
        w, e = np.sqrt(xc), 1e-3
        P = at(w, s)
        du, ds = at(np.minimum(w + e, 1), s) - at(np.maximum(w - e, 0), s), at(w, s + e) - at(w, s - e)
        N = np.cross(ds, du)
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
        flip = (N[:, 1] * sg < 0) & (np.abs(N[:, 1]) > 1e-6)
        return P, np.where(flip[:, None], -N, N)
    for i, (m, mat) in enumerate(part.meshes):
        if mat != "livery_side" or m.N is None:
            continue
        V, F, N = m.V.copy(), m.F.copy(), m.N.copy()
        zone = lambda Q: (Q[:, 2] > s0) & (Q[:, 2] < s1) & (Q[:, 0] - pf.x_le(Q[:, 2]) > 0.012)
        z = np.nonzero(zone(V))[0]
        if not len(z):
            continue
        P, n = on(V[z])
        hit = z[(np.linalg.norm(P - V[z], axis=1) < 2.5e-4) & (np.sum(n * N[z], 1) > 0.5)]
        skin = np.zeros(len(V), bool)
        skin[hit] = True
        N[hit] = on(V[hit])[1]
        for _ in range(passes):
            E = np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1)
            U, inv = np.unique(E, axis=0, return_inverse=True)
            inv = inv.reshape(-1)
            cand = np.nonzero(skin[U].all(1))[0]
            M = 0.5 * (V[U[cand, 0]] + V[U[cand, 1]])
            Pm, Nm = on(M)
            bad = (np.linalg.norm(Pm - M, axis=1) > tol) & (np.linalg.norm(V[U[cand, 0]] - V[U[cand, 1]], axis=1) > 0.012)
            if not bad.any():
                break
            new = -np.ones(len(U), int)
            new[cand[bad]] = len(V) + np.arange(int(bad.sum()))
            V, N, skin = np.vstack([V, Pm[bad]]), np.vstack([N, Nm[bad]]), np.r_[skin, np.ones(int(bad.sum()), bool)]
            k, out = inv.reshape(3, -1).T, []
            for f, e in zip(F, new[k]):
                a, b, c = f
                n_ = int((e >= 0).sum())
                if n_ == 0:
                    out.append((a, b, c))
                elif n_ == 3:
                    out += [(a, e[0], e[2]), (e[0], b, e[1]), (e[2], e[1], c), (e[0], e[1], e[2])]
                else:
                    j = int(np.argmax(e >= 0)) if n_ == 1 else int(np.argmin(e >= 0))
                    a, b, c = np.roll(f, -j)
                    p, q, r_ = np.roll(e, -j)
                    out += [(a, p, c), (p, b, c)] if n_ == 1 else [(q, c, r_), (a, b, q), (a, q, r_)]
            F = A(out).astype(int)
        part.meshes[i] = (Mesh(V, F, N), mat)


def lean_tip_gap(parts, H, xn, k=0.02):
    """The two walls of the gap in the tailplane's tip ahead of the elevator's horn stand square to the span: seen along the span, the packer's rounding shows a hair of the back of one or the other.
    They lean apart toward the tip by k, so that each shows its face there.  Changes the parts in place."""
    s1 = H.pf.s1
    x0 = float(H.pf.point(s1, xn, 0.0)[0])
    n = 0
    for p in parts:
        if p.id not in ("stabilizer", "elevator_R", "elevator_L"):
            continue
        for m, _ in p.meshes:
            y = np.abs(m.V[:, 1]) - s1
            x = x0 if p.id == "stabilizer" else x0 + float(H._moving[0]["gap"])
            hit = (y > 1e-5) & (np.abs(m.V[:, 0] - x) < 2.5e-4)
            m.V[hit, 0] += (-k if p.id == "stabilizer" else k) * y[hit]
            n += int(hit.sum())
    if n < 40:
        raise ValueError("lean_tip_gap: walls of the gap not found")
    for p in parts:                                                                          # the longer walls inboard end 4 mm beyond the joint of the tip: a small lid between each and the wall of the tip
        if p.id in ("stabilizer", "elevator_R", "elevator_L"):
            sg = 1.0 if p.id == "stabilizer" else -1.0
            for side in (1, -1):
                V = np.vstack([m.V for m, mt in p.meshes if mt == "livery_plan"] or [np.zeros((0, 3))])
                V = V[(np.abs(side * V[:, 1] - s1 - 0.004) < 2e-4) & (np.abs(V[:, 0] - x0 - 0.003) < 0.007)]
                if len(V) < 2:
                    continue
                a, c = V[np.argmin(V[:, 2])], V[np.argmax(V[:, 2])]
                back = A([0.004 * sg, 0.0, 0.0])
                p.add(planar_cap(A([a, c, c - back, a - back]), (0, side, 0)), "livery_plan")


def rung_wall(rudder):
    """The lower wall of the rudder's horn is bent, and as built it is a fan of triangles from one corner, which cuts through the hollow side of the bend: rungs from skin to skin follow it."""
    done = 0
    for i, (m, mat) in enumerate(rudder.meshes):
        V = m.V
        if m.nf < 12 or m.nf > len(V) or np.ptp(V[:, 2]) < 0.03 or np.ptp(V[:, 2]) > 0.12 or np.median(m.N[:, 2]) > -0.7:
            continue
        side = [V[V[:, 1] * g > 1e-4] for g in (1, -1)]
        side = [q[np.argsort(q[:, 0])] for q in side]
        n = min(len(q) for q in side)
        if n < 6 or len(side[0]) != len(side[1]) or np.abs(side[0][:, 0] - side[1][:, 0]).max() > 1e-3:
            continue
        P = np.vstack(side)
        k = np.arange(n - 1)
        F = np.vstack([np.stack([k, n + k, k + 1], 1), np.stack([k + 1, n + k, n + k + 1], 1)])
        t = np.gradient(side[0], axis=0)
        N = np.stack([t[:, 2], 0 * t[:, 0], -t[:, 0]], 1)
        N /= np.linalg.norm(N, axis=1, keepdims=True)
        w = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        if np.median(w[:, 2]) > 0:
            F = F[:, ::-1]
        rudder.meshes[i] = (Mesh(P, F, np.vstack([N, N])), mat)
        for g, q in ((1, side[0]), (-1, side[1])):                                           # a lip 4 mm up inside each skin, against a slit between the two in the coarser levels
            U = np.vstack([q - [0, 0.0002 * g, 0.0005], q + [0, -0.0006 * g, 0.004]])
            L = np.vstack([np.stack([k, k + 1, n + k], 1), np.stack([k + 1, n + k + 1, n + k], 1)])
            w = np.cross(U[L[:, 1]] - U[L[:, 0]], U[L[:, 2]] - U[L[:, 0]])
            rudder.add(Mesh(U, L if np.median(w[:, 1]) * g > 0 else L[:, ::-1], np.tile([0.0, g, 0.0], (2 * n, 1))), mat)
        done += 1
    if done != 1:
        raise ValueError(f"rung_wall: {done} walls found, 1 expected")


def stall_inlet(W, y0, y1, u, lo):
    """The black inlet of the stall horn on the leading edge, 0.25 mm above the skin.  -> Bag"""
    b = C172.patch_band(W, y0, y1, u, lo, "black", 0.003)
    return Bag([(Mesh(m.V - 0.00025 * m.N, m.F, m.N, m.UV), mat) for m, mat in b.meshes])


def foot_width(P, F, b):
    """Half width of the rudder's foot at its front edge: that of the tail cone's end just ahead of it, less a hair, and above the cone the rudder's own.  -> [(z, half width)]"""
    q = P.tail
    x = b.x1 - 0.003
    z0, z1, zr = float(b.z_bot(x)), float(b.z_top(x)), float(q.z_rudder[0])
    own = 0.5 * float(F.pf.airfoil(zr).thickness(float(q.xh_rudder[0]))) * float(F.pf.chord(zr))
    z = np.linspace(z0 + 0.02, z1 - 0.004, 24)
    h = np.maximum(np.asarray(b.side_y(np.full(24, x), z), float) - float(q.foot_lap), own)
    return [(z[0] - 0.2, float(h[0])), *zip(z.tolist(), h.tolist()), (max(z1 + 0.01, zr - 0.02), own), (zr + 0.05, own)]


# ------------------------------------------------------------------------------------------------ cowl, propeller
def make_nose(P, ctx, b):
    q = P.power
    hub, n, R = A(q.hub, float), int(q.blades), 0.5 * float(q.dia)
    Rs, Ls, back = (float(v) for v in q.spinner)
    inlet = [Outline.poly([(s * y, z) for y, z in q.inlet], q.inlet_r) for s in (-1, 1)]
    yc, zc, hy, hz, r = (float(v) for v in q.screen)
    x, y, z, re, L = (float(v) for v in q.exhaust)
    yl, zl, rl = (float(v) for v in q.nose_lamps)
    x0, x1, y0, y1, deg = (float(v) for v in q.cowl_exit)
    lamps = [dict(y=yl, z=zl, r=rl, kind="landR", src="[obs] in the cowling nose cap; [inf] place"), dict(y=-yl, z=zl, r=rl, kind="landL", src="[obs] in the cowling nose cap; [inf] place")]
    cowl = prop.cowling(b, inlets=inlet, chin=dict(outline=Outline.rrect(yc, zc, hy, hz, r)), exhaust=[dict(p=(x, y, z), d=(0.03, 0.03, -1.0), r=re, L=L, cut=-14.0)], lamps=lamps, bowl=float(q.bowl), spinner_r=Rs + 0.006,
                        flaps=[(x0, x1, y0, y1, deg)], spinner_x=float(hub[0]) + back + 0.010, spinner_z=float(hub[2]), split_z=[tuple(r) for r in q.split_z], x_back=float(q.cowl_end), step=0.05, around=AROUND,
                        front_line=q.bowl_edge, lip=0.015)
    cowl[0].take(details.outline_seam(b, Outline.poly(P.doors.oil, P.doors.oil_r), "side", 1))     # oil door on the starboard side of the upper cowl
    cowl[0].take(bezel_walls(cowl[0], rl))
    fit = new_part("details_engine", detail=True)
    split_small(cowl[0], fit, ("steel_dark", "vent_dark", "chrome", "metal"))
    cowl[0].take(C182.outlet_floor(b, x0, x1, y0, y1))
    cowl[0].take(dark_oval(b, 0.992, 1.196, 0.135))                                             # behind the outlet lip the lower cowl is open round the strut
    cowl.append(fit)
    s = prop.spinner(Rs, Ls, n, back=back, nose=0.05, blade_r=0.048).take(S22.blade_wells(n, Rs, Ls, back, 0.05, 0.048))
    bl = prop.blade(R, q.chord, q.twist, section="clark", tip="round", bands=[(0.955, 1.0, "blade_white"), (0.915, 0.955, "blade_red")], r0=0.10)
    return cowl + prop.propeller(n, hub, spinner=s, blade=bl, pitch="fixed", rpm=float(q.rpm_run))


def bezel_walls(cowl, r, depth=0.020):
    """The bezel of a nose lamp is a flat ring on a round bowl: away from its middle it stands clear of the skin.  A wall from its outer edge back into the skin closes it.  -> Bag"""
    b = Bag()
    for m, mat in cowl.meshes:
        if mat != "metal" or np.ptp(m.V, axis=0).max() > 2.4 * r:
            continue
        c = m.V.mean(0)
        k = np.linalg.svd(m.V - c, full_matrices=False)[2][2]
        k = -k if k[0] > 0 else k                                                               # forward
        edge = np.linalg.norm((m.V - c) - ((m.V - c) @ k)[:, None] * k, axis=1)
        p = c + ((m.V - c)[edge > edge.max() - 1e-4] @ k).mean() * k                              # middle of the ring's rear outer edge
        b.add(details.rev([(-depth, edge.max() - 0.003), (0.0, edge.max())], p, k), "metal")
    return b


def dark_oval(b, x0, x1, half):
    """A dark oval on the belly, 1.2 mm outside the skin: the shadow in an opening that is not cut.  -> Bag"""
    r, th = np.meshgrid(np.linspace(0, 1, 5), np.linspace(0, 2 * np.pi, 37), indexing="ij")
    p, n = b.on_belly((0.5 * (x0 + x1) + 0.5 * (x1 - x0) * r * np.cos(th)).ravel(), (half * r * np.sin(th)).ravel())
    return Bag([(sound(C182.facing(p + 0.0012 * n, n, r.shape)), "inlet_dark")])


# ------------------------------------------------------------------------------------------------ cabin
def make_interior(P, ctx, b, panes):
    q = P.interior
    z = float(q.floor)
    ck, lin = new_part("cockpit_interior"), new_part("cabin_lining")
    for s in (-1, 1):
        ck.take(interior.seat((q.front[0], s * q.front[1], z), w=0.42, back_h=0.54, recline=13.0, base=0.20))
    x, z0, z1 = (float(v) for v in q.panel)
    ck.take(interior.panel(b, x, z0, z1, gauges=[(y, z1 - 0.10, 0.040) for y in (-0.36, -0.27, -0.18, -0.09, 0.10, 0.19, 0.28)] + [(y, z1 - 0.20, 0.040) for y in (-0.36, -0.27, -0.18, -0.09)]).repainted(screen="panel_dark"), interior.glareshield(b, q.shield[0], q.shield[1], z1 + 0.012))
    for s in (-1, 1):
        ck.take(interior.yoke((x + 0.20, s * q.front[1], z1 - 0.200), w=0.28))
    x1, z1 = (float(v) for v in q.shelf)                                                     # the baggage floor behind the seats, seen through the rear window
    lin.take(interior.cabin_lining(b, float(P.glazing.ws_sill[1][0]) + 0.12, float(q.end), [(0.0, z), (x1, z1)], offset=float(q.roof), openings=panes, bulkheads=(float(q.end) - 0.01,), step=0.05, around=72, grow=-0.003))
    return [ck, lin]


# ------------------------------------------------------------------------------------------------ gear, parked axes
def hub_floor(ax, w):
    """A dark plate that closes the hub behind the brake disc: from inboard one saw daylight through the wheel beside the axle.  -> Bag"""
    c = A(ax) - [0, 0.425 * w + 0.002, 0]
    th = np.linspace(0, 2 * np.pi, 32, endpoint=False)
    return Bag([(details.fan(c + 0.071 * np.stack([np.cos(th), 0 * th, np.sin(th)], 1), (0, -1.0, 0)), "black")])


def sleeve(path, rows):
    """Sleeve round a leg at the hull, widening toward it: rows = [(distance along the leg's path, half width fore-aft, half thickness)] (m).  -> Bag"""
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    r = A([[float(v) for v in q] for q in rows])
    s = np.linspace(0, r[-1, 0], 13)
    return Bag([(details.arm(np.stack([np.interp(s, L, path[:, i]) for i in range(3)], 1), np.stack([np.interp(s, r[:, 0], r[:, 1]), np.interp(s, r[:, 0], r[:, 2]), np.full(13, 2.2)], 1), n=32), "livery_side")])


def make_gear(P, ctx, b):
    """Tubular spring legs with a short sleeve at the fuselage, bare wheels with their brakes, the nose strut with its fork."""
    q, att = P.gear, ctx.att
    dm, wm, dn, wn = float(q.tyre_main), float(q.width_main), float(q.tyre_nose), float(q.width_nose)
    ax = A([q.main[0], q.main[1], q.axle_main], float)
    root = att.point(A([*q.main_root], float))
    at, sx, sy = (float(v) for v in q.leg_step)
    main = new_part("gear_main_R").take(gear.spring_leg(root, ax, [tuple(r) for r in q.leg], bow=float(q.leg_bow), step=dict(at=at, size=(sx, sy)), material="livery_side").repainted(tire_groove="black"), sleeve(np.vstack([att.point(A([q.main_root[0], *q.leg_cuff_top], float)), gear.leg_path(root, ax - [0, 0.10, 0], float(q.leg_bow))]), q.leg_cuff), hub_floor(ax, wm),
                                        gear.wheel_set(ax, dm, wm, float(q.rim_main), n=64, axle_in=0.11, brake_side=-1, flange=float(q.flange[0])))
    top = att.point(A([*q.nose_top], float))
    na = A([q.nose, 0.0, q.axle_nose], float)
    leg = gear.oleo_nose(top, na, "two", tyre_d=dn, tyre_w=wn, rim_d=float(q.rim_nose), pedal_deg=float(q.pedal), max_deg=float(q.max_steer), r_cyl=0.029, r_piston=0.022, stroke_shown=float(q.strut_shown), n=60, trail=float(q.nose_trail), material="livery_side", flange=float(q.flange[1]))
    parts = gear.turning([main, *leg])
    for p in list(parts):                                                                    # bolts, brakes and links are too small for the far levels; the hub gets a floor toward the brake as well
        if p.id.startswith("wheel_main"):
            p.take(Bag([(Mesh(m.V - [0, 0.0006, 0], m.F[:, ::-1], -m.N), mt) for m, mt in p.meshes if mt == "black"]))
        if p.id in ("gear_main_R", "nose_steer", "wheel_main_R", "wheel_nose"):
            parts.append(new_part("details_" + p.id, parent=None if p.id == "gear_main_R" else p.id, detail=True))
            split_small(p, parts[-1], ("steel_dark", "steel", "cadmium", "metal", "brake_housing", "brake_disc", "chrome"))
    right = [p for p in parts if p.id.endswith("_R")]
    return both(right) + [p for p in parts if not p.id.endswith("_R")], dict(ax=ax, na=na, root=root, top=top)


# ------------------------------------------------------------------------------------------------ fittings, level axes
def tip_pod(W, share, lamp, size=(0.042, 0.0190, 0.017)):
    """A lamp on the outer edge of the wing tip at this chord share, on a small streamlined base in the colour of the tip.  size = (half length, half height, how far it stands out).  -> Bag"""
    hx, hz, h = size
    p = W._tipsurf[0].P(A([[np.pi / 2, np.sqrt(share)]]))[0] + [0, -0.004, hz]                  # its lower side flush with the lower skin of the tip
    th = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    c, s = np.cos(th), np.sin(th)
    r = (np.abs(c) ** 2.2 + np.abs(s) ** 2.2) ** (-1 / 2.2)
    return Bag([(details.mound(p, A([[1.0, 0, 0], [0, 0, -1.0], [0, 1.0, 0]]), hx, hz, h, 2.2, n=28, skirt=0.030), "livery_plan"),
                (details.fan(p + [0, -0.030, 0] + np.stack([hx * c * r, 0 * c, hz * s * r], 1), (0, -1.0, 0)), "livery_plan")]).take(lamp(p + [0, h - 0.0025, 0]))


def make_details(P, ctx, b, W, F, H, parts):
    """Lamps, antennas, inlets, caps, rings, wicks: on the parts they ride on, the loose ones on details_small."""
    q, la = P.details, P.lamps
    by = {p.id: p for p in parts}
    fit, big = new_part("details_small", detail=True), new_part("details", detail=True)
    x, z = la.beacon
    by["fin"].take(details.beacon((x, 0.0, z - 0.004), (0, 0, 1), "beaconTop", r=0.028, h=0.046, src="[obs] on top of the vertical fin; [inf] place"))
    x, z = la.tail
    by["rudder"].add(details.rev([(-0.105, 0.0), (-0.08, 0.0080), (-0.045, 0.0145), (-0.01, 0.0180), (0.0, 0.0185), (0.0, 0.0155)], (x - 0.024, 0.0, z), (1.0, 0, 0), 28), "livery_side")
    by["rudder"].take(details.nav_lamp((x - 0.026, 0.0, z), (1, 0, 0), "tail", r=0.0145, h=0.026, src="[obs] on top of the rudder; [inf] place"))
    x, z, L, sw = q.vee
    fit.take(details.antenna_vee((x, 0.0, z), L=float(L), sweep=float(sw), rise=0.0, r=0.0032))
    x, y, L, rake = q.com
    for s in (1, -1):
        fit.take(details.antenna_whip(*b.on_top(x, s * y), L=float(L), rake=float(rake), r=0.0026))
    x, y, L, rake = q.elt
    fit.take(details.antenna_whip(*b.on_top(x, y), L=float(L), rake=float(rake), r=0.0018))
    big.take(details.antenna_blade(*b.on_belly(q.transponder, 0.0), h=0.080, chord=0.080, taper=0.65, sweep=12.0))
    # ---- wing: caps above; vent, pitot, stall inlet and rings below and in front
    up = Bag().take(details.fuel_cap(*W.on_skin(*q.cap)), details.tie_ring(*W.on_skin(*q.tie, upper=False)))
    for share, lamp in ((float(la.nav), lambda p: details.nav_lamp(p, (0, 1.0, 0), "navR", r=0.0135, h=0.024, src="[obs] on the wing tip; [inf] place")),
                        (float(la.strobe), lambda p: details.strobe(p, (0, 1.0, 0), "strobeR", r=0.0125, h=0.034, src="[obs] on the wing tip; [inf] place"))):
        pod = tip_pod(W, share, lamp)
        by["wing_R"].take(pod)
        by["wing_L"].take(pod.mirrored())
    big.take(both_sides(up))
    y0, y1, u, lo = (float(v) for v in q.stall)
    big.take(stall_inlet(W, y0, y1, u, lo).mirrored())
    p, n = W.on_skin(*q.pitot, upper=False)
    fit.take(details.pitot(p, n, size=(0.110, 0.14), material="slot_upper").mirrored())
    p, n = W.on_skin(*q.vent, upper=False)
    fit.take(Bag([(details.tube([p - 0.01 * n, p + 0.045 * n, p + 0.065 * n + [0.012, 0, 0]], 0.0055, 10), "metal")]).mirrored())
    fit.take(details.tie_ring(*b.on_belly(q.tail_ring, 0.0), r=0.020, wire=0.004))
    # ---- fuselage sides: refuelling step, grab handle, static port low on the port side
    for s in (1, -1):
        p, n = b.on_side(*q.foot_step, s)
        o = A([n[0], n[1], 0.0]) / np.hypot(n[0], n[1])
        fit.add(details.rbox(p + 0.030 * o, (0.10, 0.065, 0.008), 0.003, None, 1), "black").add(details.rod(p - 0.015 * n, p + 0.044 * o - [0, 0, 0.004], 0.007), "black")
        x, z = (float(v) for v in q.grab)
        e = [b.on_side(x + dx, z, s) for dx in (-0.050, 0.050)]
        P_ = [e[0][0] - 0.004 * e[0][1], e[0][0] + 0.028 * e[0][1], e[1][0] + 0.028 * e[1][1], e[1][0] - 0.004 * e[1][1]]
        fit.add(details.tube(details.bent_path(P_, 0.015, 4), 0.0060, 12), "livery_side")
    p, n = b.on_side(*P.doors.static, -1)
    big.add(details.rev([(-0.002, 0.018), (0.0008, 0.018), (0.0014, 0.016), (0.0014, 0.003), (0.0004, 0.0)], p, n, 28), "metal")
    # ---- static wicks: two on each aileron and elevator, two on the rudder
    y0, y1, y2, y3 = (float(v) for v in q.wicks)
    for surf, pid, ys in ((W, "aileron", (y0, y1)), (H, "elevator", (y2, y3))):
        for y in ys:
            w = details.wick(surf.pf.point(y, 0.998, 0.0) - [0.01, 0, 0], L=float(q.wick_length), material="strip_grey")
            by[pid + "_R"].take(w)
            by[pid + "_L"].take(w.mirrored())
    s0, s1 = float(P.tail.z_rudder[0]), float(P.tail.z_rudder[1])
    aft = new_part("details_rudder", parent="rudder", detail=True)                           # (no part of the overall length)
    aft.take(*(details.wick(F.pf.point(s0 + k * (s1 - s0), 0.998, 0.0) - [0.01, 0, 0], L=float(q.wick_length), material="strip_grey") for k in (0.55, 0.85)))
    return [fit, big, aft]


# ------------------------------------------------------------------------------------------------ far shape, level axes
def make_far(P, ctx, b, W, F, H, panes, dorsal, info):
    """Level L3: the same surfaces sampled coarsely."""
    q, at, body = P.gear, ctx.att, Bag([])
    body.take(coarse.far_body(b, 12, 14, x0=b.x0 + 0.04), glazing.far_panes(b, panes, step=0.4), coarse.far_wing(W, ns=1, nw=7, without=[W.flap]), coarse.far_surf(dorsal.surf, dorsal.surf.ulim[0] + np.ptp(dorsal.surf.ulim) * A([0, 0.62, 1.0]), (-1.0, -0.42, 0.0, 0.42, 1.0)),
              coarse.far_plate(C172.foot_below(P), 0.05), coarse.far_wing(F, ns=1, nw=7), coarse.far_wing(H, ns=1, nw=7))
    Rs, Ls, back = (float(v) for v in P.power.spinner)
    body.add(revolve([(back - Ls, 0.0), (back - 0.45 * Ls, 0.62 * Rs), (back, Rs)], n=6, axis_origin=A(P.power.hub, float), axis_dir=(1, 0, 0)), "slot_accent")
    s0, s1 = P.wing.strut
    lev = lambda bag: bag.moved(at.Mi)                                                      # what stands in parked axes, taken back
    for s in (1, -1):
        m = A([1, s, 1])
        body.take(coarse.far_tube(A(s0) * m, A(s1) * m, 0.034, 4, "livery_plan"), lev(coarse.far_tube(info["root"] * m, (info["ax"] - [0, 0.10, 0]) * m, 0.024, 5, "livery_side")))
        hip, axle = info["root"] * m, (info["ax"] - [0, 0.10, 0]) * m
        body.take(lev(coarse.far_tube(hip, hip + 0.33 * (axle - hip), 0.042, 4, "livery_side")))   # the sleeve
        w = Bag().take(coarse.far_wheel(info["ax"], info["ax"][2], float(q.width_main), n=10))
        body.take(lev(w if s > 0 else w.mirrored()))
    body.take(lev(Bag().take(coarse.far_wheel(info["na"], info["na"][2], float(q.width_nose), n=10), coarse.far_tube(info["top"], info["na"] + [0, 0, 0.18], 0.028, 4, "livery_side"))))
    flap = coarse.far_flap(W, W.flap, ns=1, nw=7)
    return coarse.far_parts([body], [("flap_R", flap), ("flap_L", flap.mirrored())])


def wing_area(P, W):
    """Area of both sides out to the wing tips; inboard of the root rib the wing counts with the chord it has there, though its skin ends earlier inside the cabin."""
    y, c = np.linspace(float(P.wing.stations[3][0]), W.pf.s1, 400), W.pf.chord
    return 2 * float(np.trapezoid(c(y), y) + y[0] * c(y[0]) + 0.95 * float(P.wing.tip[0]) * c(W.pf.s1))


def build(P, ctx):
    b, panes, parts = make_body(P, ctx)
    W, wings = make_wing(P, ctx, b)
    tails, F, H = make_tail(P, ctx, b)
    parts += wings + tails + make_nose(P, ctx, b) + make_interior(P, ctx, b, panes)
    legs, info = make_gear(P, ctx, b)
    parts += make_details(P, ctx, b, W, F, H, parts)
    parts += make_far(P, ctx, b, W, F, H, panes, next(p for p in tails if p.id == "dorsal"), info)
    closed = verify.lining_closed(C182.whole_windows(parts))                                                     # in level axes, where the first station of the lining is upright
    out = S22.unpinched(ctx.att.pose(parts) + legs)
    ctx.checks += verify.movers_clear(out, P) + verify.surface_travel(out, P, b, ctx.att) + verify.interior_inside(out, b, ctx.att) + closed + verify.pane_bulges(b, panes[0]) + C172.glass_and_root(b, W, panes[0])
    ctx.checks += [verify.row("wing area", P.dims.wing_area, wing_area(P, W), 0.01 * float(P.dims.wing_area), "m2", "152 handbook, p. 1-2")]
    return out
