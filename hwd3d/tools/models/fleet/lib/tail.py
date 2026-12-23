"""
Tail surfaces (package A1; seed: sf50_tail.py:88-132).  Thin wrappers over wing.Planform / wing.Wing with the ids, groups and senses of the tail.  LEVEL axes.

    V = fin(Planform([(z, x_le, chord, 0, 0), ...], [(0, naca4c(0, 0, .09))], axis='z'), body=B)
    rudder(V, z0, z1, xh=.62, range=(-16.17, 16.17), horn=dict(s=..., x=...));   dorsal(B, V, [(x, z), ...])
    H = stabiliser(Planform([...]), body=B);   el = elevator(H, y0, y1, xh=.55, range=(-28, 23), corrugated=...)
    parts += att.pose(V.build() + H.build()[:1] + el)            # el holds the elevators of both sides and their tabs, filled by H.build()

(H.build() lists the stabiliser and the right-hand surfaces; both(H.build()) works too when the two elevators are alike.)
"""
from __future__ import annotations

import numpy as np

from .body import Body, cut, refine
from .kernel import Bag, Part, grid_count, grid_normals, grid_surface, naca00, planar_cap
from .surf import Surf
from .wing import Planform, Wing, junction, law                                     # noqa: F401  (Planform: re-exported)

A = np.array


# ------------------------------------------------------------------------------------------------ fin, rudder
def fin(pf, body=None, tip="round", tip_kw=None, fairing=None):
    """The fixed fin: pf with axis 'z'; tip as Wing.tip (None = open: closed by a bullet or a stabiliser); fairing = Wing.root_fairing keywords or None.  -> Wing whose build() gives Part 'fin'
    (livery_side)."""
    if pf.axis != "z":
        raise ValueError("fin: the planform needs axis='z'")
    F = Wing(pf, body=body, name="fin", material="livery_side")
    if tip:
        F.tip(tip, **(tip_kw or {}))
    if fairing:
        F.root_fairing(**dict({"material": "livery_side"}, **fairing))
    return F


def rudder(fin_, z0, z1, xh, range, horn=None, corrugated=None, foot=None, gap=0.006, foot_half=None):
    """Rudder of a fin between heights z0 and z1, hinge at chord share xh (one number or (at z0, at z1)); range = (-port, +starboard) deg; horn = dict(s, x[, slant]) mass-balance
    horn above s; foot = [(x, z)] outline of a foot that runs down behind the tail cone (listed any way round), or None: what of it lies above z0 matters only
    for the rear edge, which may start on the trailing edge of the rudder higher up; carry it to where the two meet.  Registered in the fin.
    With a foot the fixed fin ends at the hinge line down to its first station: nothing of it is left inside the foot.
    foot_half: half width of the foot at its front edge (m), a number or [(z, half width)]: it continues the tail cone flush and tapers straight to its rear edge.  None: the rudder's own half
    width at the hinge.  Its front corners are rounded so far that they stay behind the front edge with the rudder at its stop.  Give rows that come back to that width at z0, or the foot ends in a
    shelf there; it has to clear the elevators at full rudder (verify.movers_clear).
    -> Part 'rudder' (tab: fin.tab(rudder, ...))"""
    p = fin_.plain(z0, z1, xh, kind="rudder", range=range, horn=horn, corrugated=corrugated, gap=gap, root_open=foot is not None)
    if foot is not None:
        fin_._late.append(lambda: p.take(_foot(fin_, z0, law(xh, z0, z1), foot, gap, foot_half, p.pivot)))
    return p


def _edges(outline, lo, hi, n=160):
    """Front and rear x of a closed side-view outline at n heights lo..hi -> (z, x_front, x_rear)."""
    P = np.asarray(outline, float)
    Q = np.vstack([P, P[:1]])
    z = np.linspace(lo, hi, n)
    xf, xr = np.full(n, np.inf), np.full(n, -np.inf)
    for (x0, z0), (x1, z1) in zip(Q[:-1], Q[1:]):
        if abs(z1 - z0) < 1e-9:
            m = np.abs(z - z0) < 1e-6
            xf[m], xr[m] = np.minimum(xf[m], min(x0, x1)), np.maximum(xr[m], max(x0, x1))
            continue
        t = (z - z0) / (z1 - z0)
        m = (t >= -1e-9) & (t <= 1 + 1e-9)
        x = x0 + t * (x1 - x0)
        xf[m], xr[m] = np.minimum(xf[m], x[m]), np.maximum(xr[m], x[m])
    ok = np.isfinite(xf)
    z, xf, xr = z[ok], xf[ok], xr[ok]
    w = np.maximum(xr - xf, min(0.03, 0.12 * float(np.max(xr - xf))))                       # a pointed end keeps a short edge instead of running to a point
    return z, 0.5 * (xf + xr) - 0.5 * w, 0.5 * (xf + xr) + 0.5 * w


WEDGE = 0.060                     # what of the rudder's own trailing edge a foot that reaches further aft takes over (m)


def _foot(fin_, z0, xh, outline, gap, wide=None, hinge=None):
    """Foot of a rudder below z0: the section of its lower end carried down inside the outline, rounded at the bottom.  Where the outline's rear edge goes on above z0 (it starts on the trailing edge
    of the rudder and leaves it gradually) a thin wedge behind the trailing edge follows it up to the point where the two meet."""
    P = np.asarray(outline, float)
    zl = float(P[:, 1].min())
    z, xf, xr = _edges(P, zl + 1e-4, z0)
    af, c = fin_.pf.airfoil(z0), float(fin_.pf.chord(z0))
    x0 = float(xh(z0))
    H = 0.5 * float(af.thickness(x0)) * c                                    # half thickness at the hinge
    k = grid_count(33, 15)
    q = np.linspace(0, 1, 200)
    # half thickness over the share u from the front edge to the rear one, as it is at z0: a round nose, the skin of the rudder, straight on to the rear edge
    le = lambda v: np.asarray(fin_.pf.point(v, 0.0, 0.0), float)[..., 0]
    te = lambda v: np.asarray(fin_.pf.point(v, 1.0, 0.0), float)[..., 0]
    skin = lambda v, x: np.asarray(fin_.pf.airfoil(v)._t(np.clip((x - le(v)) / float(fin_.pf.chord(v)), 0, 1))) * float(fin_.pf.chord(v))       # half thickness of the rudder at (x, height v)
    x_ = xf[-1] + q * (xr[-1] - xf[-1])
    xa = te(z0) - WEDGE
    further = xr[-1] > te(z0) + 1e-3
    prof = np.asarray(af._t(np.clip((x_ - le(z0)) / c, x0, 1))) / float(af._t(np.array(x0)))
    if further:
        ta = float(skin(z0, xa)) / float(af._t(np.array(x0))) / c
        prof = np.where(x_ < xa, prof, ta * np.clip((xr[-1] - x_) / (xr[-1] - xa), 0, 1))
    r = min(0.5 * H / max((1 - x0) * c, 1e-3) * 2.0, 0.25)
    nose = np.sqrt(np.clip(1 - (1 - np.clip(q / r, 0, 1)) ** 2, 0, 1))
    prof = prof * nose
    R = min(0.9 * H, 0.4 * (z0 - zl))
    sx = float(fin_.pf.h(z0))
    if wide is not None:                                                                    # its own width in front: a straight taper on top of the rudder's section
        turn, o, ax = np.radians(max(abs(float(v)) for v in hinge["range"])), hinge["origin"], hinge["axis"]
        rows = A([(z0, float(wide))]) if np.ndim(wide) == 0 else A(sorted((float(a), float(b)) for a, b in wide))
        flat = prof / np.maximum(nose, 1e-9)
        flat[0] = flat[1]

    def fn(uv):
        zz, w = np.clip(uv[:, 0], zl, z0 + gap), np.clip(uv[:, 1], -1, 1)
        a, b = np.interp(zz, z, xf), np.interp(zz, z, xr)
        u = w * w
        e = np.clip((zl + R - zz) / R, 0, 1)
        if wide is None:
            t = H * np.interp(u, q, prof) * np.sqrt(np.maximum(1 - e * e, 0.0))
        else:
            t = np.maximum(H * np.interp(u, q, flat) + (np.interp(zz, rows[:, 0], rows[:, 1]) - H * flat[0]) * (1 - u), 0.0)
            d, ahead = u * (b - a), a - (o[0] + (zz - o[2]) * ax[0] / ax[2])                    # metres behind the front edge; the edge behind the hinge line
            room = np.maximum((d * np.cos(turn) - ahead * (1 - np.cos(turn)) + 0.002) / np.sin(turn), 0.0)       # no wider than what stays behind the front edge with the rudder at its stop
            k = np.clip(0.5 + (room - t) / 0.016, 0, 1)
            t = np.maximum(room * (1 - k) + t * k - 0.008 * k * (1 - k), 0.0) * np.sqrt(1 - (1 - np.clip(d / 0.004, 0, 1)) ** 2) * np.sqrt(np.maximum(1 - e * e, 0.0))
        return np.stack([a + u * (b - a), sx + np.where(w >= 0, t, -t), zz], 1)
    S = Surf(fn, du=6e-4, dv=6e-4, ulim=(zl, z0 + gap), vlim=(-1, 1))
    if S.N(A([[0.5 * (zl + z0), 0.6]]))[0, 1] < 0:
        S.sign = -1.0
    zs = np.unique(np.r_[zl + R * (1 - np.cos(np.linspace(0, np.pi / 2, 9))), np.linspace(zl + R, z0 + gap, max(4, int((z0 - zl) / 0.05)))])
    zs = np.unique(np.r_[zs, z[np.r_[False, np.abs(np.diff(xr, 2)) > 2e-4, False]][::3]])                   # rows where the rear edge turns
    zs = zs[np.r_[True, np.diff(zs) > 4e-4]]
    ring = S.P(np.stack([np.full(2 * k - 1, zs[-1]), np.linspace(-1, 1, 2 * k - 1)], 1))                 # closed on top: a foot may reach further aft than the rudder above it
    out = Bag([(S.grid(zs, np.linspace(-1, 1, 2 * k - 1)), "livery_side"), (planar_cap(ring[:-1] if np.linalg.norm(ring[0] - ring[-1]) < 1e-6 else ring, (0, 0, 1.0)), "livery_side")])
    if further and P[:, 1].max() > z0 + 0.02:
        out.take(_wedge(fin_, P, z0, gap, te, skin, sx))
    return out


def _wedge(fin_, P, z0, gap, te, skin, sx):
    """The part of a foot above z0: from WEDGE ahead of the rudder's trailing edge, on its skin, to the outline's rear edge; it sinks into the rudder where the two edges meet.  -> Bag"""
    z, _, xr = _edges(P, z0 - 0.012, float(P[:, 1].max()) - 1e-4, 300)
    d = xr - te(z)
    k = np.nonzero(d <= 0)[0]
    if not len(k):
        raise ValueError(f"rudder: the rear edge of the foot stays {1000 * d.min():.0f} mm behind the trailing edge at the outline's top; carry the outline up to where the two meet")
    z1 = float(np.interp(0.0, -d[k[0] - 1:k[0] + 1], z[k[0] - 1:k[0] + 1]))
    u = np.r_[0.0, 0.02, np.linspace(0.04, 1.0, 9)]                                      # from the front edge to the rear one
    rows = []
    for v in np.linspace(z0 + gap - 0.012, z1, grid_count(9, 5)):
        xa, xb = float(te(v)) - WEDGE, max(float(np.interp(v, z, xr)), float(te(v)))
        out_ = np.clip((xb - float(te(v))) / 0.006, 0, 1)                                 # 0 at the meeting point: there all of it lies inside the skin
        lift = np.where(u < 0.01, -0.0008, 0.0003 * out_ - 0.0003 * (1 - out_))
        t = np.maximum(float(skin(v, xa)) * (1 - u) + 0.0006 * out_ * u + lift, 0.0)
        rows.append(np.stack([np.stack([xa + u * (xb - xa), sx + s * t, np.full(len(u), v)], 1) for s in (1.0, -1.0)]))
    V = np.array(rows)                                                                     # (heights, side, u, 3)
    b = Bag()
    for i in (0, 1):
        N = grid_normals(V[:, i, 1:], False, False)                                        # the tucked-in front row takes the normals of the row behind it
        m = grid_surface(V[:, i], N=np.concatenate([N[:, 1:2], N[:, 1:2], N[:, 1:]], 1))
        b.add(m if (m.N[:, 1].mean() > 0) == (i == 0) else m.flipped(), "livery_side")
    m = grid_surface(np.stack([V[:, 0, -1], V[:, 1, -1]], 1))                               # the rear edge, 1.2 mm thick
    return b.add(m if m.N[:, 0].mean() > 0 else m.flipped(), "livery_side")


# ------------------------------------------------------------------------------------------------ stabiliser, elevators
def stabiliser(pf, body=None, trim=None, tip="round", tip_kw=None, fairing=None):
    """Fixed (or trimming) tailplane, right half; trim = dict(origin=(x, y, z), range=(-up, +down)) makes Part 'stabilizer' a mover (kind 'trim'), its elevators hang below
    it.  -> Wing whose build() gives Part 'stabilizer' (BOTH halves, livery_plan) and the elevators of the right side."""
    from .assemble import pivot
    H = Wing(pf, body=body, name="stabilizer", material="livery_plan")
    H._whole = True
    if trim:
        H._trim = pivot("trim", trim["origin"], (0, 1, 0), range=[float(q) for q in trim["range"]])
    if tip:
        H.tip(tip, **(tip_kw or {}))
    if fairing:
        H.root_fairing(**dict({"material": "livery_side"}, **fairing))
    return H


def elevator(stab, y0, y1, xh, range, horn=None, corrugated=None, tab=None, tab_side="R", gap=0.006, inner=None):
    """Elevator halves of a stabiliser: hinge at chord share xh; range = (-up, +down) deg; tab = dict(y0, y1, xt, gearing, range) on tab_side 'R' | 'L' | 'both'.
      inner   (span at the trailing edge, metres behind the hinge) chamfered inner ends, the V-shaped cut-out in which a rudder below or between them swings: y0 is then the inner end at the hinge, just
              outside the fuselage, and the fixed tailplane ends at the hinge line over the whole span.  Without it the fixed tailplane runs back to the trailing edge inboard of y0: right only where
              no rudder swings there (under the bullet of a T-tail)
    -> [Part elevator_R, elevator_L, elevator_tab_...] (both sides at once, because the tab is on one side only); they get their geometry when the stabiliser is built"""
    from .assemble import mirrored
    if tab_side not in ("R", "L", "both"):
        raise ValueError("elevator: tab_side 'R' | 'L' | 'both'")
    R = stab.plain(y0, y1, xh, kind="elevator", range=range, horn=horn, corrugated=corrugated, gap=gap, inner=inner)
    if stab._trim:
        R.parent = "stabilizer"
    out, m = [R], stab._record(R)
    L = mirrored(R)
    out.append(L)
    tr = None
    if tab:
        q = dict(tab)
        tr = stab.tab(R, q.pop("y0"), q.pop("y1"), q.pop("xt"), q.pop("gearing"), **q)
        if tab_side in ("L", "both"):
            tl = mirrored(tr)
        if tab_side != "L":
            out.append(tr)
        if tab_side != "R":
            out.append(tl)
    if tab and tab_side != "both":
        # the side without the tab is built from the same record with its tabs left out
        rec, whole = dict(m, tabs=list(m["tabs"])), new_like(R)

        def late():
            stab._fill(dict(rec, part=whole, tabs=[]))
            whole.take(Bag(stab._tip_aft))
            if tab_side == "R":
                L.take(mirrored(whole))
            else:
                L.take(mirrored(R))
                tl.take(mirrored(tr))
                R.meshes[:] = list(whole.meshes)
        if tab_side == "L":
            stab.parts.remove(tr)
            stab._late.append(lambda: m["tabs"].clear())
        stab._late.insert(0, late)
    else:
        def late():
            L.take(mirrored(R))
            if tab:
                tl.take(mirrored(tr))
        stab._late.append(late)
    return out


def new_like(p: Part) -> Part:
    """An empty Part with the id, pivot and fields of p."""
    return Part(p.id, p.name, p.step, parent=p.parent, pivot=p.pivot, group=p.group, qty=p.qty, material_note=p.material_note, info={}, detail=p.detail, lod=p.lod, show=p.show)


def stabilator(pf, hinge, range, tab_gearing, tab_xt=0.8, tab_y=None, tab_range=None, body=None, tip="square", tip_kw=None):
    """All-moving tailplane, both halves in one: hinge = (x, z) of the pivot line, range = (-up, +down) deg; anti-servo tab over the span tab_y (None = full) from chord share
    tab_xt with tab_gearing > 0 (it moves the same way, more), tab_range in deg.  -> [Part stabilator (kind 'elevator'), Part stabilator_tab (kind 'tab')]"""
    from .assemble import new_part, pivot
    S = Wing(pf, body=body, name="stabilizer", material="livery_plan")
    if tip:
        S.tip(tip, **(tip_kw or {}))
    y0, y1 = tab_y or (pf.s0 + 0.03, pf.s1 - 0.02)
    xt = law(tab_xt, y0, y1)
    T = S.plain(y0, y1, xt, kind="elevator", range=tab_range or (-30, 30), gap=0.004, slot=0.004)          # geometry only
    root = S.build()[0]
    main = new_part("stabilator", pivot("elevator", (hinge[0], 0.0, hinge[1]), (0, 1, 0), range=[float(q) for q in range]))
    main.take(_two(root))
    a, b = S._hinge_line(y0, y1, xt)
    o = 0.5 * (a + b) * [1, 0, 1]
    extra = {} if tab_range is None else {"range": [float(q) for q in tab_range]}
    tab = new_part("stabilator_tab", pivot("tab", o, (0, 1, 0), gearing=float(tab_gearing), **extra))
    tab.take(_two(T))
    return [main, tab]


def _two(p):
    """Bag of a right-hand part and its mirror image."""
    b = Bag(p.meshes)
    b.anchors = dict(p.info.get("light_anchors", {}))
    return Bag().take(b, b.mirrored())


# ------------------------------------------------------------------------------------------------ fairings and small fins
def bullet(crown, keel, half, stab=None, fin_=None, movable=False, n=2.0, zmw=None):
    """Fairing at a T-tail's crossing: a small Body from its lines [(x, z)], [(x, z)], [(x, y)], trimmed against fin and stabiliser.  movable = the part rides on 'stabilizer'.
    -> Part bullet (livery_side)"""
    from .assemble import new_part
    c, k = np.asarray(crown, float), np.asarray(keel, float)
    x = np.unique(np.r_[c[:, 0], k[:, 0]])
    mid = zmw or [(v, 0.5 * (np.interp(v, *c.T) + np.interp(v, *k.T))) for v in x]
    B = Body(crown, keel, half, mid, n_top=n, n_bot=n)
    m = B.skin(step=0.05)["skin"]
    for W in (stab, fin_):
        if W is None:
            continue
        f = (lambda P, W=W: np.minimum(W.implicit(P), W.implicit(P * [1, -1, 1]))) if W.pf.axis == "y" else W.implicit
        g = B.metric(f)
        m = refine(B.surf, m, [(g, 0.02)], levels=3)
        _, m = cut(B.surf, m, lambda P, uv: g(P, uv) + 0.004)
    p = new_part("bullet", parent="stabilizer" if movable else None).add(m, "livery_side")
    p.info["body"] = "own lines [inf]"
    p.body = B
    return p


def dorsal(body, fin_, line, half=0.02, foot=0.05):
    """Dorsal fillet ahead of the fin: line = [(x, z)] its top edge from the crown to the fin's leading edge, half = half thickness at the top (m, or [(x, m)]), foot = radius of the
    flare onto the crown (m).  -> Part dorsal (livery_side)"""
    from .assemble import new_part
    from .body import SmoothLine
    L = np.asarray(line, float)
    x0, x1 = float(L[0, 0]), float(L[-1, 0])
    top = SmoothLine(L, x0, x1, ("open", "open"), tol=0.003)
    hw = law(half)
    q = np.linspace(x0, x1, 800)
    up = np.nonzero(top(q) - body.z_top(q) > 0.0015)[0]
    if not len(up):
        raise ValueError("dorsal: its top line nowhere rises above the crown")
    x0 = float(q[up[0]])                                                               # it starts where it stands out of the crown

    def fn(uv):
        x, v = np.clip(uv[:, 0], x0, x1), np.clip(uv[:, 1], -1, 1)
        zc = body.z_top(x)
        zt = np.maximum(top(x), zc + 2e-4)
        H = zt - zc
        t = np.minimum(np.asarray(hw(x), float) * np.ones(len(x)), 0.9 * H)               # half thickness, thinner where the fillet starts
        r = np.minimum(foot, 0.75 * H + 0.004)                                            # flare
        yf = np.minimum(t + r * 1.15, 0.92 * body.half_w(x))
        zf = body.top_z(x, yf)
        a = np.abs(v)
        # one half: the flare from the crown to the wall (a: 1 -> 0.42), a cubic tangent to both, then the round top (0.42 -> 0), an ellipse quarter
        zw = np.minimum(zt - np.minimum(t, 0.6 * H), zc + r * 1.0)
        zw = np.maximum(zw, zf + 0.15 * (zt - zf))
        u = np.clip((1 - a) / 0.58, 0, 1)
        e = 2e-3
        sl = (body.top_z(x, yf + e) - body.top_z(x, yf - e)) / (2 * e)                     # slope of the crown at the foot
        l0, l1 = 0.60 * (yf - t), 0.60 * (zw - zf)
        w = 1 - u
        y1_, z1_ = w ** 3 * yf + 3 * w * w * u * (yf - l0) + 3 * w * u * u * t + u ** 3 * t, w ** 3 * zf + 3 * w * w * u * (zf - l0 * sl) + 3 * w * u * u * (zw - l1) + u ** 3 * zw
        b = np.clip(a / 0.42, 0, 1) * np.pi / 2
        y2, z2 = t * np.sin(b), zw + (zt - zw) * np.cos(b)
        y = np.where(a > 0.42, y1_, y2)
        return np.stack([x, np.where(v >= 0, y, -y), np.where(a > 0.42, z1_, z2)], 1)
    S = Surf(fn, du=1e-3, dv=1e-3, ulim=(x0, x1), vlim=(-1, 1))
    if S.N(A([[x1 - 0.1 * (x1 - x0), 0.2]]))[0, 1] < 0:
        S.sign = -1.0
    n = max(12, int((x1 - x0) / 0.05))
    m = S.grid(np.linspace(x0, x1, grid_count(n, 9)), np.linspace(-1, 1, grid_count(49, 25)))
    g = lambda P, uv: fin_.implicit(P)
    m = refine(S, m, [(g, 0.02)], levels=3)
    _, m = cut(S, m, lambda P, uv: g(P, uv) + 0.004)
    p = new_part("dorsal").add(m, "livery_side")
    end = S.P(np.stack([np.full(25, x1), np.linspace(-1, 1, 25)], 1))
    if (fin_.implicit(end) > 0.002).any():                                                # it ends short of the fin: closed there
        p.add(planar_cap(end, (1.0, 0, 0)), "livery_side")
    p.surf = S
    return p


class Sheet:
    """A thin streamlined plate from an outline [(a, b)] in its own plane: origin + a e_x + b e_s, thickness along e_t (e_s: from the root outward).  Attributes .surf (s = distance along e_s, w), .s0,
    .s1, .chord(s)."""

    def __init__(self, outline, origin, e_s, e_t, t, tip=0.02, e_x=(1.0, 0.0, 0.0), section=None):
        P = np.asarray(outline, float)
        self.s0, self.s1 = float(P[:, 1].min()), float(P[:, 1].max())
        s, a, b = _edges(P, self.s0, self.s1 - 1e-5, 240)
        self.le, self.te = (lambda q: np.interp(q, s, a)), (lambda q: np.interp(q, s, b))
        self.chord = lambda q: np.maximum(self.te(q) - self.le(q), 1e-4)
        o, es, et, ex = (np.asarray(v, float) for v in (origin, e_s, e_t, e_x))
        af = section or naca00(0.10, closed_te=True)
        pk = float(np.max(af._t(np.linspace(0, 1, 200))))
        tip = min(tip, 0.45 * (self.s1 - self.s0))
        full = float(self.chord(self.s0 + 0.25 * (self.s1 - self.s0)))

        def fn(uv):
            q, w = np.clip(uv[:, 0], self.s0, self.s1), np.clip(uv[:, 1], -1, 1)
            x = w * w
            e = np.clip((q - (self.s1 - tip)) / tip, 0, 1)
            h = 0.5 * t * np.sqrt(np.clip(self.chord(q) / full, 0.05, 1.0)) * np.asarray(af._t(x)) / pk * np.sqrt(np.maximum(1 - e * e, 0.0))
            return o + (self.le(q) + x * self.chord(q))[:, None] * ex + q[:, None] * es + np.where(w >= 0, h, -h)[:, None] * et
        self.surf = Surf(fn, du=5e-4, dv=4e-4, ulim=(self.s0, self.s1), vlim=(-1, 1))
        if self.surf.N(A([[0.5 * (self.s0 + self.s1), 0.6]]))[0] @ et < 0:
            self.surf.sign = -1.0
        self.tip = tip

    def grid(self, step=0.05, around=57):
        n = max(5, int(np.ceil((self.s1 - self.s0 - self.tip) / step)))
        s = np.unique(np.r_[np.linspace(self.s0, self.s1 - self.tip, grid_count(n, 5)), self.s1 - self.tip * (1 - np.sin(np.linspace(0, np.pi / 2, grid_count(9, 5))))])
        return self.surf.grid(s, np.linspace(-1, 1, grid_count(around, 25)))


def _plate(sheet, implicit, foot, material="livery_side"):
    """Sheet trimmed on a body, with its fillet.  -> Bag"""
    S = sheet.surf
    m = sheet.grid()
    b = Bag()
    if implicit is not None:
        g = S.metric(implicit)
        m = refine(S, m, [(g, 0.02)], levels=3)
        _, m = cut(S, m, lambda P, uv: g(P, uv) + 0.004)
        if foot:
            j, _ = junction(S, implicit, sheet.s1 - 1.2 * sheet.tip, sheet.s0, foot, foot, tail=0.6 * foot, fan=20, steps=11)
            b.add(j, material)
    return b.add(m, material)


def ventral(body, outline, cant=0.0, t=0.03, side=0, foot=0.03, moving=None):
    """Ventral fin or strake under the tail cone: outline = [(x, z)] in its own plane (unrolled: z measured along the plate from the keel line's height), cant (deg from vertical, outward),
    thickness t (m); side 0 = one on the centre line, 1 = a right-hand one of a pair; moving = [(x, z)] outline of a ventral rudder drawn as its own static Part 'rudder_ventral'.
    -> [Part ventral_fin or ventral_fin_R, ...]"""
    from .assemble import new_part
    P = np.asarray(outline, float)
    c = np.radians(cant) if side else 0.0
    es, et = A([0, np.sin(c), -np.cos(c)]), A([0, np.cos(c), np.sin(c)])
    ztop = float(P[:, 1].max())
    xm = 0.5 * (P[:, 0].min() + P[:, 0].max())
    y0 = 0.45 * float(body.half_w(np.clip(xm, body.x0, body.x1))) if side and cant < 30 else 0.0
    o = A([0.0, y0, ztop])
    flip = lambda Q: np.stack([np.asarray(Q, float)[:, 0], ztop - np.asarray(Q, float)[:, 1]], 1)
    fixed = Sheet(flip(P), o, es, et, t)
    p = new_part("ventral_fin_R" if side else "ventral_fin").take(_plate(fixed, body.implicit, foot))
    out = [p]
    if moving is not None:
        out.append(new_part("rudder_ventral").take(_plate(Sheet(flip(moving), o, es, et, 0.9 * t), None, 0.0)))
    return out


def endplate_fin(boom, outline, at, cant=0.0, t=0.03, side=1):
    """Helicopter tail surface: a flat streamlined plate of the given outline [(x, z)] (or [(x, y)] for a horizontal stabiliser with cant = 90) on a boom Body at station `at`.  cant = lean outward from
    the vertical (deg); side +1 / -1 = the plate springs from the starboard / port face, 0 = from the centre line (an upright fin on top, or one below when its outline lies under the boom).
    -> Bag (livery_side)"""
    P = np.asarray(outline, float)
    zc, yc = float(boom.z_mw(at)), 0.0
    c = np.radians(cant)
    sg = side or 1
    if cant >= 60:                                                                        # horizontal: (x, y), y from the centre line outward
        es, et = A([0, sg * np.sin(c), np.cos(c)]), A([0, -sg * np.cos(c), np.sin(c)])
        Q, o = np.stack([P[:, 0], np.abs(P[:, 1])], 1), A([0.0, 0.0, zc])
    else:
        down = P[:, 1].mean() < zc
        k = -1.0 if down else 1.0
        es, et = A([0, sg * np.sin(c) if side else 0.0, k * np.cos(c)]), A([0, np.cos(c), -k * sg * np.sin(c) if side else 0.0])
        yc = side * 0.6 * float(boom.half_w(at))
        Q, o = np.stack([P[:, 0], np.abs(P[:, 1] - zc) / max(np.cos(c), 0.3)], 1), A([0.0, yc, zc])
    if Q[:, 1].min() > 0.02:                                                              # carry the root into the boom
        lo = Q[:, 1].min()
        a, b = Q[Q[:, 1] < lo + 1e-3, 0].min(), Q[Q[:, 1] < lo + 1e-3, 0].max()
        Q = np.vstack([Q, [[a, 0.0], [b, 0.0]]])
        i = np.argsort(np.arctan2(Q[:, 1] - Q[:, 1].mean(), Q[:, 0] - Q[:, 0].mean()))
        Q = Q[i]
    return _plate(Sheet(Q, o, es, et, t), boom.implicit, 0.02)



