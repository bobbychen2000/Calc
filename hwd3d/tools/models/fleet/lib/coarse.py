"""
The far shape, level L3 (package A1; design 1.4 (4)): sampled straight from the same analytic surfaces, without cut-outs, coves or ribs.  Its error is 40 mm, its budget 1,200
triangles (single), 1,400 (jet), 1,600 (helicopter).  Parts 'l3_*' with lod 'L3'; parent = the mover the piece rides on at L3, else None:

    l3_body  (static)     l3_gear_main_R under gear_main_R (retractable types)     l3_flap_R under flap_R (jets)     l3_rotor_main under rotor_main     l3_rblade_1 under rblade_1
Geometry is given at rest, in the axes of the other parts; the caller poses it with them.  Glass = opaque 'glass_far' patches 20 mm outside the skin (glazing.far_panes).

Parts 'l3_mid_<part>' are something else: plain shapes of a retractable leg for L2 and the shadow level (mid_wheel, mid_rod, mid_plate, mid_parts), within 8 mm of the real one; no part of the far shape.

A body of nx x nt points costs 2 (nx - 1) nt triangles, a wing half 4 (nw - 1) per span: 12 x 16 and 7 points are plenty for a single.
"""
from __future__ import annotations

import numpy as np

from .kernel import Bag, Mesh, box, cylinder, grid_surface, planar_cap, res

A = np.array


def _swelled(surf, m, nu, nv, share=0.5):
    """Vertices of a coarse grid moved out by `share` of the sag of the edges next to them, so that the polygon lies half inside, half outside the true surface and its outline keeps its area."""
    uv = m.UV.reshape(nu, nv, 2)
    P, N = m.V.reshape(nu, nv, 3), m.N.reshape(nu, nv, 3)
    out = np.zeros((nu, nv))
    for ax in (0, 1):
        a, b = (uv[:-1], uv[1:]) if ax == 0 else (uv[:, :-1], uv[:, 1:])
        q, r = (P[:-1], P[1:]) if ax == 0 else (P[:, :-1], P[:, 1:])
        mid = surf.P((0.5 * (a + b)).reshape(-1, 2)).reshape(q.shape)
        n = (N[:-1] + N[1:]) if ax == 0 else (N[:, :-1] + N[:, 1:])
        bow = np.sum((mid - 0.5 * (q + r)) * n, -1) / np.maximum(np.linalg.norm(n, axis=-1), 1e-9)
        s, c = np.zeros((nu, nv)), np.zeros((nu, nv))
        for sl in ((slice(None, -1), slice(1, None)) if ax == 0 else ((slice(None), slice(None, -1)), (slice(None), slice(1, None)))):
            s[sl] += bow
            c[sl] += 1
        out += s / np.maximum(c, 1)
    if np.allclose(P[:, 0], P[:, -1], atol=1e-6):                                 # the seam of a closed ring stays closed
        out[:, 0] = out[:, -1] = 0.5 * (out[:, 0] + out[:, -1])
    return Mesh(m.V + (share * np.clip(out, 0.0, 0.03)).reshape(-1, 1) * m.N, m.F, m.N, m.UV)


def far_surf(surf, us, vs, material="livery_side"):
    """Any analytic surface (a dorsal fin's or a plate's .surf) at the parameters us x vs.  -> Bag"""
    from .body import full_grid, sound
    m = full_grid(surf, us, vs)
    return Bag([(sound(_swelled(surf, m, len(us), len(vs))), material)])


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
    from .body import full_grid, sound
    g = _swelled(body.surf, full_grid(body.surf, xs, np.linspace(0, 1, nt + 1)), nx, nt + 1)
    ring = g.V.reshape(nx, nt + 1, 3)
    out = Bag([(sound(g), material)])
    if cap:
        for i, x, sg, end in ((0, a, -1.0, body.ends[0] if x0 is None else "open"), (-1, b, 1.0, body.ends[1] if x1 is None else "open")):
            if end == "open" and float(body.half_w(x)) > 0.004:
                out.add(planar_cap(ring[i, :-1], (sg, 0, 0)), material)
    return out


def _rows(wing, s, w):
    """The coarse section polygons at the spans s (not swelled: the points at 30 % chord already give the thickness seen from ahead), sharp at the trailing edge -> Mesh of len(s) x len(w) points in grid order."""
    uv = np.stack([np.repeat(s, len(w)), np.tile(w, len(s))], 1)
    g = wing._quads(uv, len(s), len(w), wing.surf)
    _sharp(g.V.reshape(len(s), len(w), 3))
    return g


def _sharp(R):
    """The two ends of section polygons R (rows, points, 3) brought together, in place: a trailing edge a few mm thick is a line at 40 mm."""
    R[:, 0] = R[:, -1] = 0.5 * (R[:, 0] + R[:, -1])


def _at_share(V, w, x):
    """Point of a section polygon V (len(w), 3) at chord share x: (upper, lower)."""
    out = []
    for g in (1, -1):
        k = np.nonzero(g * w >= 0)[0][::g]                                        # from the leading edge back
        q = w[k] ** 2
        i = int(np.clip(np.searchsorted(q, x), 1, len(q) - 1))
        t = (x - q[i - 1]) / (q[i] - q[i - 1])
        out.append((1 - t) * V[k[i - 1]] + t * V[k[i]])
    return out


def _w_samples(nw):
    k = (nw - 1) // 2
    w = np.sqrt(A([0.03, 0.30, 1.0]) if k == 3 else np.linspace(0, 1, k + 1)[1:] ** 1.6)
    return np.r_[-w[::-1], 0.0, w]


def far_wing(wing, ns=2, nw=9, s0=None, s1=None, both=True, without=()):
    """A Wing: ns spans per panel between planform breaks, nw points round the section, closed tip; both = also the port side; without = flap Parts of this wing that are far shapes of their own
    (far_flap): their room is left out.  A cut-out between two chamfered elevators (tail.elevator inner=) is cut out here too.  -> Bag (the wing's material)"""
    from .body import sound
    pf = wing.pf
    a, b = pf.s0 if s0 is None else float(s0), pf.s1 if s1 is None else float(s1)
    if wing.body is not None and s0 is None and pf.axis == "y":                    # start just inside the skin
        q, w = np.linspace(a, b, 120), np.linspace(-1, 1, 21)
        f = wing.body.implicit(wing.surf.P(np.stack([np.repeat(q, 21), np.tile(w, 120)], 1))).reshape(120, 21).max(1)
        a = max(a, float(q[f < -0.02].max(initial=a)))                             # the last span whose whole section is inside; a wing over the cabin goes through
    gone = [wing._record(p) for p in without]
    notch = next((r for r in wing._moving if r.get("inner")), None)
    marks = sorted({q for q in pf.rows[1:-1, 0] if a + 0.02 < q < b - 0.02} | {m[k] for m in gone for k in ("y0", "y1") if a + 1e-6 < m[k] < b - 1e-6} | ({notch["inner"][0]} if notch else set()))
    w, out = _w_samples(nw), Bag()
    for p, q in zip([a, *marks], [*marks, b]):
        s = np.linspace(p, q, ns + 1)
        m = next((r for r in gone if r["y0"] < 0.5 * (p + q) < r["y1"]), None)
        g = _rows(wing, s, w)
        edge = (lambda y: _slot_share(m, y)) if m is not None else None
        if notch and q <= notch["inner"][0] + 1e-9:                                      # from the hinge at the root straight out to the trailing edge
            f = wing._chamfer(notch, a)
            edge = lambda y: min(float(f(y)), 0.9999)
        if edge is not None:                                                           # cut off along the slot: the points behind it move onto the cut
            V = g.V.reshape(len(s), len(w), 3).copy()
            faces = []
            for i, y in enumerate(s):
                x = edge(y)
                up, lo = _at_share(V[i].copy(), w, x)
                V[i][(w > 0) & (w * w >= x)], V[i][(w < 0) & (w * w >= x)] = up, lo
                faces.append([lo, up])
            g = Mesh(V.reshape(-1, 3), g.F, g.N)
            a_, b_, c_ = (g.V[g.F[:, k]] for k in range(3))
            g.F = g.F[np.linalg.norm(np.cross(b_ - a_, c_ - a_), axis=1) > 1e-9]
            back = grid_surface(A(faces))
            out.add(back if back.N[:, 0].mean() > 0 else back.flipped(), wing.material)
        out.add(g, wing.material)
        for i, sg in ((0, -1.0), (-1, 1.0)):                                            # the section shows beside a flap that has gone down
            if m is None and any(abs(r[k] - s[i]) < 1e-9 for r in gone for k in ("y0", "y1")):
                R = g.V.reshape(len(s), len(w), 3)[i]
                out.add(planar_cap(R[:-1], sg * wing.e_span), wing.material)
    rim = g.V.reshape(-1, len(w), 3)[-1]                                                 # the last section drawn: what closes the end starts on it
    tip = (wing._tipsurf[0], A([0.0, 0.75, np.pi / 2]), wing.material) if s1 is None and wing._tipsurf is not None else \
        (wing._tip.surf, getattr(wing._tip, "far_rows", np.linspace(0, wing._tip.surf.ulim[1], 5)), getattr(wing._tip, "far_material", "livery_side")) if s1 is None and hasattr(wing._tip, "surf") else None
    if tip:
        T, u, mat = tip
        g = wing._quads(np.stack([np.repeat(u, len(w)), np.tile(w, len(u))], 1), len(u), len(w), T)
        R = g.V.reshape(len(u), len(w), 3)
        _sharp(R)
        R[0] = rim
        if np.max(np.linalg.norm(R[-1] - R[-1, ::-1], axis=1)) < 0.02:                         # the two sides meet at the tip
            R[-1] = 0.5 * (R[-1] + R[-1, ::-1])
            n, i0 = len(w), (len(u) - 2) * len(w)
            for a_, b_ in ((i0, i0 + 1), (i0 + n - 1, i0 + n - 2)):                                  # the corner quads: cut from the tip corner, or the two sides share a triangle
                q = np.isin(g.F, (a_, b_, a_ + n, b_ + n)).all(1)
                turn = np.sum(np.cross(g.V[g.F[q, 1]] - g.V[g.F[q, 0]], g.V[g.F[q, 2]] - g.V[g.F[q, 0]]), axis=0)
                T2 = A([[a_, b_, a_ + n], [b_, b_ + n, a_ + n]])
                if np.sum(np.cross(g.V[T2[:, 1]] - g.V[T2[:, 0]], g.V[T2[:, 2]] - g.V[T2[:, 0]]), axis=0) @ turn < 0:
                    T2 = T2[:, ::-1]
                g.F = np.vstack([g.F[~q], T2])
        out.add(sound(g), mat)
    else:
        out.add(planar_cap(rim[:-1], wing.e_span), wing.material)
    return Bag().take(out, out.mirrored()) if both and pf.axis == "y" else out


def _slot_share(m, y):
    """Chord share where the far shape divides wing and flap at span y."""
    return 0.5 * (float(m["lo"](y)) + float(m["up"](y)))


def far_flap(wing, part, ns=2, nw=9):
    """The far shape of a flap Part of the wing, right side: a closed wedge from the slot to the trailing edge, cut from the polygons far_wing(..., nw=nw) uses.  For a mover ('flap_R',
    far_flap(W, flap)) and, mirrored, for 'flap_L'.  -> Bag"""
    m, w = wing._record(part), _w_samples(nw)
    ends = [m["y0"], *(q for q in wing.pf.rows[1:-1, 0] if m["y0"] < q < m["y1"]), m["y1"]]                  # the breaks far_wing has
    s = np.concatenate([np.linspace(p, q, ns + 1)[int(p > m["y0"]):] for p, q in zip(ends[:-1], ends[1:])])
    V = _rows(wing, s, w).V.reshape(len(s), len(w), 3)
    P = []
    for i, y in enumerate(s):
        up, lo = _at_share(V[i], w, _slot_share(m, y))
        P.append([up, V[i][-1], V[i][0], lo])
    R, out = A(P), Bag()
    cen = R.mean(1)[:, None]
    for i, j in ((0, 1), (2, 3), (3, 0)):                                              # upper, lower, front face; the trailing edge is a line
        g = grid_surface(R[:, [i, j]])
        out.add(g if np.sum((R[:, [i, j]] - cen).reshape(-1, 3) * g.N) > 0 else g.flipped(), wing.material)
    for k, sg in ((0, -1.0), (-1, 1.0)):
        out.add(planar_cap(R[k], sg * wing.e_span), wing.material)
    return out


def far_plate(outline, t, material="livery_side", y=0.0, cant=0.0):
    """A flat plate (a rudder foot, a ventral fin, an end plate) from its side-view outline [(x, z)], thickness t, leaning outward by cant degrees about its top edge.  -> Bag"""
    P = np.asarray(outline, float)
    zt, c = float(P[:, 1].max()), np.radians(cant)
    e, n = A([0.0, np.sin(c), -np.cos(c)]), A([0.0, np.cos(c), np.sin(c)])
    R = np.stack([P[:, 0], np.full(len(P), y), np.full(len(P), zt)], 1) + (zt - P[:, 1])[:, None] * e
    a, b = R + 0.5 * t * n, R - 0.5 * t * n
    g = grid_surface(np.stack([np.vstack([a, a[:1]]), np.vstack([b, b[:1]])], 1))
    m = R.mean(0)
    g = g if np.sum((g.V - m) * g.N) > 0 else g.flipped()
    return Bag([(planar_cap(a, n), material), (planar_cap(b, -n), material), (g, material)])


def far_nacelle(nacelle, ns=6, nt=12):
    """A Nacelle with dark ends, both sides.  -> Bag"""
    s = np.asarray(nacelle.stations, float)
    ss = np.interp(np.linspace(0, 1, ns), np.linspace(0, 1, len(s)), s[:, 0])
    th = np.linspace(0, 360, nt, endpoint=False)
    rows = A([[np.asarray(nacelle.on_skin(q, a)[0], float) for a in th] for q in ss])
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
    a = 2 * np.pi * (np.arange(n) + 0.5) / n - 0.5 * np.pi                            # a flat side below
    k = 1.0 / np.cos(np.pi / n) * 0.985
    ring = lambda y: np.stack([p[0] + k * R * np.cos(a), np.full(n, p[1] + y), p[2] + k * R * np.sin(a)], 1)
    lo, hi = ring(-0.46 * W), ring(0.46 * W)                                          # the shoulders are round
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


# ------------------------------------------------------------------------------------------------ a leg for L2 and the shadow level
# A leg with twin wheels is hundreds of small pieces, which no simplifier thins out (G-IV: 9,000 of the 14,000 triangles of its L2).  The packer (pack/levels.mjs) draws these shapes instead of the leg, its
# wheels and its tyres in L2 and S0; doors and braces stay the real ones.  Polygons are widened to the area of the round shape.
def mid_wheel(p_axle, R, W, r_rim, squat=0.0, n=8, material="gear_leg", hub="wheel", dish=True):
    """Tyre (six strips round, n segments over the upper half, flat where it stands on z = 0) with a dished disc (dish=False: a flat one, two thirds of the triangles less) on both sides.
    R = free radius (m).  -> Bag"""
    c, hw, h0 = A(p_axle, float), 0.5 * W, R - r_rim
    rm, fl = r_rim + 0.46 * h0, 0.006 + 0.075 * r_rim
    crown = lambda s: rm + (R - rm) * (1 - abs(s) ** 2.9) ** (1 / 2.35)               # (the section of gear.tyre)
    prof = [(0.77, r_rim + 0.2 * fl), (1.0, rm), (0.78, crown(0.78))]
    prof = A(prof + [(0.0, R)] + [(-s, r) for s, r in prof[::-1]])
    end = np.arccos(1 - squat / R) if squat > 0.002 else 0.0
    low = np.linspace(end, 0.5 * np.pi, 1 + max(2, int(np.ceil(0.5 * n * (1 - 2 * end / np.pi) - 1e-9))))
    if not end:
        low = low[1:]
    th = np.r_[0.0, low, np.linspace(0.5 * np.pi, 1.5 * np.pi, n + 1)[1:-1], 2 * np.pi - low[::-1]] if end else np.linspace(0, 2 * np.pi, 2 * n, endpoint=False)
    k = np.where(np.cos(th) > np.cos(end + 0.02), 1.0, 1 + 0.07 * (np.pi / n) ** 2) if end else np.full(len(th), 1 + 0.07 * (np.pi / n) ** 2)
    er = np.stack([np.sin(th), 0 * th, -np.cos(th)], 1)
    Y = A([0, 1.0, 0])
    ring = lambda s, r: c + s * hw * Y + (r * k)[:, None] * er
    P = A([ring(s, r) for s, r in prof])
    P[..., 2] = np.maximum(P[..., 2], c[2] - (R - squat))
    from .details import _grid, fan
    from .kernel import grid_normals
    N = grid_normals(P, False, True)
    if np.sum(N[3] * er) < 0:
        N = -N
    out = Bag([(_grid(P, N), "tire")])
    for sg, edge in ((1.0, P[0]), (-1.0, P[-1])):
        if not dish:
            out.add(fan(edge, sg * Y), material)
            continue
        inner = ring(sg * 0.55, 0.90 * r_rim)
        out.add(_grid(A([edge, inner]), np.broadcast_to(0.8 * sg * Y - 0.6 * er, (2,) + er.shape)), material).add(fan(inner, sg * Y), hub)
    return out


def mid_rod(p0, p1, r, r1=None, n=8, material="gear_leg", cap=True):
    """A straight bar as a closed n-sided prism, widened to the area of the round one.  -> Bag"""
    from .details import rev
    p0, p1 = A(p0, float), A(p1, float)
    L, k = float(np.linalg.norm(p1 - p0)), np.sqrt(2 * np.pi / n / np.sin(2 * np.pi / n))
    r1 = r if r1 is None else r1
    prof = [(0.0, k * r), (L, k * r1)]
    return Bag([(rev(([(0.0, 0.0)] + prof + [(L, 0.0)]) if cap else prof, p0, p1 - p0, n), material)])


def mid_plate(p0, p1, w0, w1, t, across, material="gear_leg"):
    """A tapering plate from p0 to p1, w0 and w1 wide along `across`, t thick.  -> Bag"""
    p0, p1 = A(p0, float), A(p1, float)
    d = (p1 - p0) / np.linalg.norm(p1 - p0)
    a = A(across, float) - (A(across, float) @ d) * d
    a /= np.linalg.norm(a)
    u = np.cross(d, a)
    q = lambda p, w: [p + 0.5 * sa * w * a + 0.5 * su * t * u for sa, su in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    V, W = A(q(p0, w0)), A(q(p1, w1))
    out = [planar_cap(V, -d), planar_cap(W, d)]
    for i in range(4):
        j = (i + 1) % 4
        X = A([V[i], V[j], W[j], W[i]])
        nn = np.cross(X[1] - X[0], X[3] - X[0])
        nn = nn if nn @ (X.mean(0) - 0.5 * (p0 + p1)) > 0 else -nn
        out.append(planar_cap(X, nn))
    return Bag([(Mesh.merge(out), material)])


def mid_door(door):
    """A door of gear.gear_door() without the stiffening pan on its inner face, which costs as much as the rest and is 10 mm high.  -> Bag"""
    return Bag(door.meshes[:3])


def mid_parts(movers):
    """movers = [(part id of a leg, Bag)] -> parts l3_mid_<id>, in the axes of the legs."""
    from .assemble import new_part
    return [new_part(f"l3_mid_{pid}", parent=pid).take(b) for pid, b in movers]
