"""
The far shape, level L3 (package A1; design 1.4 (4)): sampled straight from the same analytic surfaces, without cut-outs, coves or ribs.  Its error is 40 mm, its budget 1,200
triangles (single), 1,400 (jet), 1,600 (helicopter).  Parts 'l3_*' with lod 'L3'; parent = the mover the piece rides on at L3, else None:

    l3_body  (static)     l3_gear_main_R under gear_main_R (retractable types)     l3_flap_R under flap_R (jets)     l3_rotor_main under rotor_main     l3_rblade_1 under rblade_1
Geometry is given at rest, in the axes of the other parts; the caller poses it with them.  Glass = opaque 'glass_far' patches 20 mm outside the skin (glazing.far_panes).

A body of nx x nt points costs 2 (nx - 1) nt triangles, a wing half 4 (nw - 1) per span: 12 x 16 and 7 points are plenty for a single.
"""
from __future__ import annotations

import numpy as np

from .kernel import Bag, Mesh, box, cylinder, planar_cap, res

A = np.array


def far_body(body, nx=16, nt=24, x0=None, x1=None, cap=True, material="livery_side"):
    """A Body as nx x nt points (open ends capped); the stations are set where the control lines bend.  -> Bag (livery_side)"""
    a, b = body.x0 if x0 is None else float(x0), body.x1 if x1 is None else float(x1)
    q = np.linspace(a, b, 1500)
    bend = sum(np.abs(np.gradient(np.gradient(f(q), q), q)) for f in (body.z_top, body.z_bot, body.half_w))
    d = 0.35 * np.sqrt(np.clip(bend, 0, 60)) + 0.55                       # equal sag: density ~ sqrt(curvature), and never bare
    s = np.r_[0, np.cumsum(0.5 * (d[1:] + d[:-1]) * np.diff(q))]
    xs = np.interp(np.linspace(0, s[-1], nx), s, q)
    for c in body.creases:
        if a + 1e-3 < c < b - 1e-3:
            xs[1 + int(np.argmin(np.abs(xs[1:-1] - c)))] = c
    m = body.surf.grid(xs, np.linspace(0, 1, nt + 1))
    out = Bag([(m, material)])
    if cap:
        for x, sg, end in ((a, -1.0, body.ends[0] if x0 is None else "open"), (b, 1.0, body.ends[1] if x1 is None else "open")):
            if end == "open" and float(body.half_w(x)) > 0.004:
                out.add(planar_cap(body.section(np.full(nt, x), np.arange(nt) / nt), (sg, 0, 0)), material)
    return out


def far_wing(wing, ns=2, nw=9, s0=None, s1=None, both=True):
    """A Wing: ns spans per panel between planform breaks, nw points round the section, closed tip; both = also the port side.  -> Bag (the wing's material)"""
    pf = wing.pf
    a, b = pf.s0 if s0 is None else float(s0), pf.s1 if s1 is None else float(s1)
    if wing.body is not None and s0 is None and pf.axis == "y":                    # start just inside the skin
        q, w = np.linspace(a, b, 120), np.linspace(-1, 1, 21)
        f = wing.body.implicit(wing.surf.P(np.stack([np.repeat(q, 21), np.tile(w, 120)], 1))).reshape(120, 21).max(1)
        a = max(a, float(q[f < -0.02].max(initial=a)))                             # the last span whose whole section is inside; a wing over the cabin goes through
    br = [q for q in pf.rows[1:-1, 0] if a + 0.02 < q < b - 0.02]
    s = [a]
    for q in [*br, b]:
        s += np.linspace(s[-1], q, ns + 1)[1:].tolist()
    k = (nw - 1) // 2
    w = np.sqrt(A([0.03, 0.30, 1.0]) if k == 3 else np.linspace(0, 1, k + 1)[1:] ** 1.6)
    w = np.r_[-w[::-1], 0.0, w]
    uv = np.stack([np.repeat(s, len(w)), np.tile(w, len(s))], 1)
    m = wing._quads(uv, len(s), len(w), wing.surf)
    out = Bag([(m, wing.material)])
    if s1 is None and wing._tipsurf is not None:
        T = wing._tipsurf[0]
        u = A([0.0, 0.75, np.pi / 2])
        out.add(wing._quads(np.stack([np.repeat(u, len(w)), np.tile(w, len(u))], 1), len(u), len(w), T), wing.material)
    elif s1 is None and hasattr(wing._tip, "surf"):                               # a winglet
        T = wing._tip.surf
        u = np.linspace(0, T.ulim[1], 5)
        out.add(wing._quads(np.stack([np.repeat(u, len(w)), np.tile(w, len(u))], 1), len(u), len(w), T), "livery_side")
    else:
        P = wing.surf.P(np.stack([np.full(len(w), b), w], 1))
        out.add(planar_cap(P[:-1] if np.linalg.norm(P[0] - P[-1]) < 1e-6 else P, wing.e_span), wing.material)
    return Bag().take(out, out.mirrored()) if both and pf.axis == "y" else out


def far_nacelle(nacelle, ns=6, nt=12):
    """A Nacelle with dark ends, both sides.  -> Bag"""
    s = np.asarray(nacelle.stations, float)
    ss = np.interp(np.linspace(0, 1, ns), np.linspace(0, 1, len(s)), s[:, 0])
    th = np.linspace(0, 360, nt, endpoint=False)
    rows = A([[np.asarray(nacelle.on_skin(q, a)[0], float) for a in th] for q in ss])
    from .kernel import grid_surface
    m = grid_surface(rows, close_v=True)
    if np.sum((rows - rows.mean(1)[:, None]).reshape(-1, 3) * m.N) < 0:
        m = m.flipped()
    d = rows[-1].mean(0) - rows[0].mean(0)
    b = Bag([(m, "livery_side"), (planar_cap(rows[0], -d), "inlet_dark"), (planar_cap(rows[-1], d), "exhaust")])
    return Bag().take(b, b.mirrored())


def far_wheel(p_axle, R, W, n=12, pant=None):
    """A wheel as a 12-sided drum, or its pant as a small Body.  -> Bag ('tire' | 'livery_side')"""
    if pant is not None:
        return far_body(pant, 7, 10)
    p = A(p_axle, float)
    a = 2 * np.pi * (np.arange(n) + 0.5) / n
    k = 1.0 / np.cos(np.pi / n) * 0.985
    ring = lambda y: np.stack([p[0] + k * R * np.cos(a), np.full(n, p[1] + y), np.maximum(p[2] + k * R * np.sin(a), 0.0 if p[2] < 1.2 * R else -9.0)], 1)
    lo, hi = ring(-0.5 * W), ring(0.5 * W)
    i, j = np.arange(n), (np.arange(n) + 1) % n
    V = np.vstack([lo, hi])
    F = np.vstack([np.stack([i, j, j + n], 1), np.stack([i, j + n, i + n], 1)])
    m = Mesh(V, F, np.vstack([np.stack([np.cos(a), 0 * a, np.sin(a)], 1)] * 2))
    if np.sum(m.face_normals() * m.N[F[:, 0]]) < 0:
        m.F = F[:, ::-1].copy()
    return Bag([(m, "tire"), (planar_cap(hi, (0, 1, 0)), "tire"), (planar_cap(lo, (0, -1, 0)), "tire")])


def far_tube(p0, p1, r, n=6, material="slot_upper"):
    """A leg, strut, skid tube or boom as an n-sided prism.  -> Bag"""
    with res.coarse():
        return Bag([(cylinder(p0, p1, r, n=n, cap=False), material)])


def far_blade(R, chord, t=0.02, root=0.1, material="blade_black"):
    """A rotor or propeller blade as a flat box along +z from root to R.  -> Bag"""
    return Bag([(box((0.0, 0.0, 0.5 * (root + R)), (t, chord, R - root)), material)])


def far_parts(static, movers=()):
    """Collect: static = [Bag] -> Part l3_body;  movers = [(mover part id, Bag)] -> Part l3_<id> with that parent.  -> [Part]"""
    from .assemble import new_part
    out = [new_part("l3_body").take(*static)]
    for pid, b in movers:
        out.append(new_part(f"l3_{pid}", parent=pid).take(b))
    return out
