"""
Robinson R44 II: the calls that turn params.py into parts (package T4).  The Bell 206 imports the general functions of this file (type_module('r44', 'build_type')).

Everything is lofted in parked axes (params.py: no attitude): z = 0 is the ground, the skids stand on it.
  make_body    cabin and engine cowl: windshield, windows, louvres, raked rear end, doors, rivet rows      make_boom   tail cone, fins, stabiliser, guard
  make_mast    mast fairing and the controls that do not turn                                             make_rotor  head, blades, tail rotor
  make_skids   skid tubes and faired struts        make_cabin   seats, console, controls, lining            make_far    level L3
"""
from __future__ import annotations
import copy

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

from lib import coarse, details, glazing, interior, prop, rotor, tail, verify, wing
from lib.assemble import new_part, pivot
from lib.body import Body, cut, refine, tidy, wall, welded
from lib.details import arm, bolt_circle, fan, hex_nut, plate, rbox, rev, rod, surface, tube, u1
from lib.kernel import Bag, Mesh, Outline, box, grid_count, naca4c, planar_cap, raised, rotation_about, soap_film
from lib.surf import Surf, unit

A = np.array
F = lambda q: [float(v) for v in q]
AROUND = 132


# ------------------------------------------------------------------------------------------------ general helpers
def poly(corners, radii):
    """Outline from corners and one radius or one per corner."""
    return Outline.poly(corners, F(radii) if np.ndim(radii) else float(radii))


def swept(bag, h=6e-4):
    """A Bag whose meshes went through tidy(), lamps kept.  -> Bag"""
    bag.meshes[:] = [(tidy(m, h), mt) for m, mt in bag.meshes]
    return bag


def glazed(body, o, piece, inner=None):
    """glazing.glaze(), but the pane goes on under its frame and dividers to the edge of the skin (1.5 mm down, above their inner faces): a level without the rubber has no slits round its windows.
    inner = material of the frame's inner face (None: lining); the frame's own keeps both faces in one part.  -> Bag"""
    bag = glazing.glaze(body, o, piece)
    near = welded(next(m for m, mt in bag.meshes if mt == o.info["glass"]))
    tree, out = cKDTree(near.V), []
    if inner:
        bag.add(wall(near, 0.0025, hole=True), inner)                                        # the frame's inner edge, down past the pane
        k = next(i for i, (_, mt) in enumerate(bag.meshes) if mt == "lining")                # (glaze() adds the inner face before the walls)
        bag.meshes[k] = (bag.meshes[k][0], inner)
    for m, mt in bag.meshes:
        if mt == o.info["glass"]:
            m = body.surf.finish(piece, -0.0015)
        elif mt == "lining":                                                                 # the walls of the hole begin under the pane, not beside it
            d, k = tree.query(m.V)
            m = Mesh(m.V - np.where(d < 1e-5, 0.0022, 0.0)[:, None] * near.N[k], m.F, m.N)
        out.append((m, mt))
    bag.meshes[:] = out
    return bag


def window_rims(m, panes):
    """The walls round the openings of a skin in two: (those round these panes, the others).  -> (Mesh, Mesh)"""
    i, j = m.F[:, [0, 1, 2]].ravel(), m.F[:, [1, 2, 0]].ravel()
    _, own = connected_components(coo_matrix((np.ones(len(i)), (i, j)), shape=(m.nv, m.nv)), directed=False)
    d = cKDTree(np.vstack([q.V for q in panes])).query(m.V)[0]
    near = np.array([np.median(d[own == k]) < 0.009 for k in range(own.max() + 1)])
    k = near[own][m.F[:, 0]]
    return Mesh(m.V, m.F[k], m.N), Mesh(m.V, m.F[~k], m.N)


def capped(surf, m, vs, u, out):
    """m with a flat cap over the ring surf(u, vs), looking along `out`.  -> Mesh"""
    ring = surf.P(np.stack([np.full(len(vs), u), vs], 1))
    return Mesh.merge([m, planar_cap(ring[:-1] if np.linalg.norm(ring[0] - ring[-1]) < 1e-6 else ring, out)])


def loft(rows, material_t, te=0.2):
    """Upright streamlined body: rows = [(leading edge point, trailing edge point, thickness share)] from the foot up; section wing.faired.  -> Surf over (s = row number, w)"""
    R = [(A(a, float), A(b, float), float(t)) for a, b, t in rows]
    n = len(R) - 1
    af = [wing.faired(t, te) for _, _, t in R]

    def fn(uv):
        s, w = np.clip(uv[:, 0], 0, n), np.clip(uv[:, 1], -1, 1)
        k = np.clip(s.astype(int), 0, n - 1)
        f = (s - k)[:, None]
        out = np.zeros((len(s), 3))
        for i in range(n):
            q = k == i
            if q.any():
                a, b = (R[i][j] + f[q] * (R[i + 1][j] - R[i][j]) for j in (0, 1))
                x = w[q] ** 2
                c = np.linalg.norm(b - a, axis=1)
                y = c * ((1 - f[q, 0]) * af[i]._t(x) + f[q, 0] * af[i + 1]._t(x))
                p = a + x[:, None] * (b - a)
                p[:, 1] += np.where(w[q] >= 0, y, -y)
                out[q] = p
        return out
    S = Surf(fn, du=1e-3, dv=2e-4, ulim=(0, n), vlim=(-1, 1))
    if S.N(A([[0.5, 0.6]]))[0, 1] < 0:
        S.sign = -1.0
    return S


def faired_strut(body, p0, p1, chord, t, cuff, material="livery_side"):
    """Streamlined strut from p0 inside the body to p1, chord = (at p0, at p1), trimmed on the body with a fillet.  body = field of points.  -> Bag"""
    p0, p1 = A(p0, float), A(p1, float)
    L = float(np.linalg.norm(p1 - p0))
    a = (p1 - p0) / L
    ec = unit((A([1.0, 0, 0]) - a[0] * a)[None])[0]
    et = np.cross(ec, a)
    et = et if et[2] > 0 else -et
    ch, af = wing.law(tuple(chord), 0.0, L), wing.faired(t)

    def fn(uv):
        s, w = uv[:, 0], np.clip(uv[:, 1], -1, 1)
        x, c = w * w, ch(np.clip(s, 0, L))
        return p0 + s[:, None] * a + ((x - 0.42) * c)[:, None] * ec + (np.where(w >= 0, 1.0, -1.0) * af._t(x) * c)[:, None] * et
    S = Surf(fn, du=5e-4, dv=2e-4, vlim=(-1, 1))
    if S.N(A([[0.5 * L, 0.6]]))[0] @ et < 0:
        S.sign = -1.0
    e, hit = wing.pierce(S, np.linspace(-1, 1, 41), body, 0.85 * L, 0.0)
    m = S.grid(np.linspace(max(e[hit].min() - 0.03, 0.0), L, 7), wing.round_w(41))
    g = S.metric(body)
    _, m = cut(S, refine(S, m, [(g, 0.02)], levels=4), lambda P, uv: g(P, uv) + 0.004)
    foot, height, tail_ = F(cuff)
    j, _ = wing.junction(S, body, 0.85 * L, 0.0, foot, height, tail=tail_, w=wing.round_w(161), steps=11, k=(0.62, 0.55))
    return Bag([(capped(S, m, wing.round_w(41), L, a), material), (j, material)])


def cut_tube(path, r, z, n=28, heel=None):
    """Tube whose first end is cut off level at height z (the toe of a skid); heel = (length, rise): behind its last point it is pressed flat into a blade that widens.  -> Mesh"""
    T, f = details._transport(path)
    g = np.cross(T, f)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    er = np.cos(a)[None, :, None] * f[:, None] + np.sin(a)[None, :, None] * g[:, None]
    G = path[:, None] + r * er
    G[0] = G[0] + ((z - G[0][:, 2]) / T[0][2])[:, None] * T[0]
    if heel is not None:
        f = np.linspace(0, 1, grid_count(9, 5))[1:, None, None]
        c = path[-1] + np.concatenate([heel[0] * f, 0 * f, heel[1] * f ** 1.5], 2)
        G = np.concatenate([G, c + r * er[-1][None] * np.concatenate([1 + 0 * f, 1 + 0.45 * f, 1 - 0.86 * f ** 0.8], 2)])
        er = np.concatenate([er, unit(er[-1][None] * np.concatenate([1 + 0 * f, 1 - 0.60 * f, 1 + 0 * f], 2))])
    return Mesh.merge([details._grid(G, er), fan(G[0], (0, 0, 1.0)), fan(G[-1], (1.0, 0, 0))])


def lines(b, x, material, keep=None, sides=(1, -1), z=None, seam=True, rivet=True, dx=0.012):
    """Seam and rivet row round a body at station x.  keep = f(uv) -> runs.  -> Bag"""
    t = np.linspace(0, 1, 181)
    out = Bag()
    uv = np.stack([np.full_like(t, x), t], 1)
    for run in (keep(uv) if keep else [uv]):
        if seam:
            out.take(details.seam(b, run))
        if rivet:
            for d in (-dx, dx) if seam else (0.0,):
                out.take(details.rivets(b, run + [d, 0], axis="z"))
    return out


def clear(b, fields, margin=0.020):
    """-> f(uv) -> the runs of a skin line that keep `margin` metres clear of the fields g(P, uv) (negative inside)."""
    def f(uv):
        R = b.surf.P(uv)
        ok = np.ones(len(uv), bool)
        for g in fields:
            ok &= g(R, uv) > margin
        idx = np.nonzero(ok)[0]
        return [uv[r] for r in np.split(idx, np.nonzero(np.diff(idx) > 1)[0] + 1) if len(r) > 2]
    return f


def loose(bag, materials=("steel", "steel_dark")):
    """A Bag in two: (what stays, the small bright fittings that only the near levels need)."""
    keep, small = Bag(), Bag()
    for m, mt in bag.meshes:
        (small if mt in materials else keep).add(m, mt)
    return keep, small


def split_small(part, small, materials):
    """Moves a part's meshes in these materials to a part marked `detail` (left out of L2, L3 and the shadow level)."""
    small.take(Bag([(m, mt) for m, mt in part.meshes if mt in materials]))
    part.meshes[:] = [(m, mt) for m, mt in part.meshes if mt not in materials]


class Swelling:
    """Smooth bumps on the skin of a Body (fairings over the roots of the skid struts): rows (x of the peak, length ahead, length behind, t of the peak, half width in t, height); both sides.
    Two optional numbers more: the length of a level ridge behind the peak (`behind` then counts from its end), the half width in t toward the keel.
    .field(R): the body's implicit with the bumps on it;   .skins(): one patch a bump and side, a little under the skin at its rim (cut_out: a field, nothing where it is < 0).  -> meshes"""

    def __init__(self, body, rows):
        self.b, self.rows = body, [tuple(float(v) for v in q) for q in rows]
        self.rows = [(*q, 0.0)[:7] + (q[7] if len(q) > 7 else q[4],) for q in self.rows]              # x, ahead, behind, t, width up, height, level length, width toward the keel

    @staticmethod
    def _bump(u):
        u = np.clip(np.abs(u), 0, 1)
        return (1 - u * u) ** 2

    def h(self, x, t):
        t = np.mod(t, 1.0)
        t = np.where(t > 0.5, 1 - t, t)
        out = np.zeros(np.broadcast(x, t).shape)
        for q in self.rows:
            out = np.maximum(out, self._one(x, t, q))
        return out

    def _one(self, x, t, q):
        xp, a, b_, tp, dt, h, flat, dk = q
        return h * self._bump(np.where(x < xp, (x - xp) / a, np.maximum(x - xp - flat, 0.0) / b_)) * self._bump((t - tp) / np.where(t > tp, dk, dt))

    def body(self):
        """The Body with the bumps in its skin: openings, seams, rivets and fittings asked from it stand on them.  -> Body"""
        s, out = self.b, copy.copy(self.b)

        def on(f):
            q = copy.copy(f)
            q.fn = lambda uv: f.fn(uv) + self.h(uv[:, 0], uv[:, 1])[:, None] * s.surf.N(uv)
            return q
        out.surf = on(s.surf)
        out._segments = [(a, b, on(f)) for a, b, f in s._segments]
        out.implicit = self.field
        return out

    def field(self, R):
        b, R = self.b, np.asarray(R, float)
        out = np.asarray(b.implicit(R), float)
        near = (out > -0.05) & (out < 0.16) & np.logical_or.reduce([(R[..., 0] > xp - a) & (R[..., 0] < xp + flat + b_) for xp, a, b_, *_, flat, _ in self.rows])
        if near.any():
            Q = P = R[near]
            for _ in range(5):                                                               # foot of the normal through each point: the bumps stand on the skin's normals
                x = np.clip(Q[:, 0], b.x0 + 1e-3, b.x1 - 1e-3)
                zm = b.z_mw(x)
                H = np.maximum(np.where(Q[:, 2] >= zm, b.z_top(x) - zm, zm - b.z_bot(x)), 1e-4)
                uv = np.stack([x, np.mod(np.arctan2(Q[:, 1] / np.maximum(b.half_w(x), 1e-4), (Q[:, 2] - zm) / H) / (2 * np.pi), 1.0)], 1)
                n = b.surf.N(uv)
                d = np.sum((P - b.surf.P(uv)) * n, 1)
                Q = P - d[:, None] * n
            out[near] = d - self.h(uv[:, 0], uv[:, 1])
        return out

    def raise_lines(self, part):
        """Seams and rivet rows of a part that run over a swelling go from the body's skin onto it, with its normals."""
        b = self.b
        S = Surf(lambda uv: b.surf.P(uv) + np.maximum(self.h(uv[:, 0], uv[:, 1]) - 0.0012, 0.0)[:, None] * b.surf.N(uv), sign=b.surf.sign, du=2e-3, dv=1e-3)
        for m, mt in part.meshes:
            if mt == "seam" or mt.startswith("rivet_row"):
                x, y, z = m.V.T
                near = np.nonzero(np.logical_or.reduce([(x > xp - a) & (x < xp + flat + b_) for xp, a, b_, *_, flat, _ in self.rows]))[0]
                if len(near):
                    t = b.t_of(x[near], z[near], 1)
                    uv = np.stack([x[near], np.where(y[near] < 0, 1 - t, t)], 1)
                    on = self.h(uv[:, 0], uv[:, 1]) > 0.0012
                    near, uv = near[on], uv[on]
                    n = S.N(uv)
                    m.V[near], m.N[near] = S.P(uv) + (0.0009 if mt == "seam" else 0.0006) * n, n

    def skins(self, nu=None, nv=None, cut_out=None):
        b, out = self.b, []
        for sd in (1, -1):
            for q in self.rows:
                xp, a, b_, tp, dt, h, flat, dk = q

                def fn(uv, q=q):
                    x, t = uv[:, 0], uv[:, 1]
                    k = self._one(x, t if sd > 0 else 1 - t, q)
                    return b.surf.P(uv) + (k - 0.0012)[:, None] * b.surf.N(uv)
                S = Surf(fn, sign=b.surf.sign, du=2e-3, dv=1e-3)
                tv = np.linspace(tp - dt, tp + dk, nv or grid_count(23, 13))
                m = S.grid(np.linspace(xp - a, xp + flat + b_, nu or grid_count(37, 19)), tv if sd > 0 else (1 - tv)[::-1])
                if cut_out is not None:
                    g = S.metric(cut_out)
                    m = cut(S, refine(S, m, [(g, 0.01)], levels=3), lambda R, uv, g=g: -g(R, uv))[0]
                if nu is None:                                                               # it ends just under the skin, with a row of points where it comes out: points farther down would carry their dark light out of the skin
                    def up(R, uv, k0, q=q, a=a, h=h):
                        x, tt = uv[:, 0], (uv[:, 1] if sd > 0 else 1 - uv[:, 1])
                        return (self._one(x, tt, q) - k0) * a / (0.52 * h)
                    m = cut(S, refine(S, m, [(lambda R, uv: up(R, uv, 0.0012), 0.02)], levels=3), lambda R, uv: up(R, uv, 0.0003))[1]
                    m = Mesh.merge([q for q in cut(S, m, lambda R, uv: up(R, uv, 0.0013)) if q is not None])
                out.append(m)
        return out


# ------------------------------------------------------------------------------------------------ cabin and engine cowl
def tail_body(P):
    t = P.tail
    mid = [(x, 0.5 * (z + float(np.interp(x, *A(t.keel, float).T)))) for x, z in t.crown]
    return Body(t.crown, t.keel, t.half, mid, n_top=2.0, n_bot=2.0, ends=("tip", "open"))


def rake(P):
    """Station of the raked rear edge of the cowl as a function of (y, z): straight in side view, curved forward toward the sides."""
    x0, z0, deg = F(P.power.rake)
    y0, k = F(P.power.rake_round)
    return lambda y, z: x0 + (z - z0) / np.tan(np.radians(deg)) - k * np.maximum(np.abs(y) - y0, 0.0) ** 2


def openings(P, b, B):
    """Everything cut out of the cabin and cowl skin -> (windshield, windows, others)."""
    q, w = P.glazing, P.power
    h0, z1, z0, h1 = F(q.foot)                                                               # the post splays into a triangle over the landing lamps
    post = lambda R: np.interp(R[:, 2], [z0 - 0.3, z0, z1, 9.0], [h1 + 0.3 * (h1 - h0) / (z1 - z0), h1, h0, h0]) - np.abs(R[:, 1])
    post.plain = True
    ws = glazing.windshield(_plain_metric(b), [post, glazing.limit_side(q.sill, "above"), glazing.limit_lean(*q.post, "fwd"), glazing.limit_plan([(0.0, q.top), (0.7, q.top)], "fwd")], radii=F(q.corner)[:3],
                            frame=q.frame, frame_out=q.strip, reveal=float(P.interior.roof) + 0.003)
    win = [*glazing.side_window(b, "front", q.front, 0, r=F(q.front_r), frame=q.frame, reveal=float(P.interior.roof) + 0.003), *glazing.side_window(b, "rear", q.rear, 0, r=F(q.rear_r), frame=q.frame, reveal=float(P.interior.roof) + 0.003)]
    f, rx = b.metric(lambda R: B.implicit(R) + 0.004), rake(P)
    under, aft = ("under", f), ("aft", b.metric(lambda R: (rx(R[:, 1], R[:, 2]) - R[:, 0]) * np.sin(np.radians(float(w.rake[2])))))
    lv = poly(w.louvre, w.louvre_r)
    louvres = [b.opening(f"louvre_{s}", lv, "side", 1 if s == "R" else -1) for s in "RL"]
    y, z, r = F(P.lamps.landing)
    th = np.linspace(0, 2 * np.pi, 40, endpoint=False)
    lamp = [b.opening(f"lamp_{s}", Outline(np.stack([k * y + r * np.cos(th), z + r * np.sin(th)], 1)), "front", -1, h=0.010) for s, k in (("R", 1), ("L", -1))]
    x, z, r = F(w.intake)
    inlet = b.opening("intake", Outline(np.stack([x + r * np.cos(th), z + r * np.sin(th)], 1)), "side", 1, h=0.012)
    from lib.kernel import Opening
    panel = b.opening("roof_panel", Outline.poly(q.panel, 0.03), "plan", 1)
    return ws, win, [Opening(*under, 0.02), Opening(*aft, 0.02), *louvres, *lamp, inlet, panel]


def _plain_metric(b):
    """b, but a field marked .plain is a distance already.  (The post's field has a ridge on the centre line; divided by its slope there it tore the retainer that covers the post.)"""
    out = copy.copy(b)
    out.metric = lambda f, near=0.35: (lambda R, uv: f(R)) if getattr(f, "plain", False) else b.metric(f, near)
    return out


def rear_face(P, b, n=120, rows=12):
    """The skin that closes the cowl behind the rake: a slightly domed panel 3 mm inside the edge of the cowl.  -> Mesh"""
    rx = rake(P)
    t = np.arange(n) / n
    lo, hi = np.full(n, 3.3), np.full(n, b.x1)
    for _ in range(40):
        m = 0.5 * (lo + hi)
        R = b.section(m, t)
        fwd = m < rx(R[:, 1], R[:, 2])
        lo, hi = np.where(fwd, m, lo), np.where(fwd, hi, m)
    edge, N = b._at(lo, t)
    a = np.radians(float(P.power.rake[2]))
    nr = A([np.sin(a), 0, -np.cos(a)])
    ring = edge
    ring = ring - 0.003 * N - 0.003 * nr
    c = ring.mean(0)
    r = np.r_[1.0, 0.985, np.linspace(0.93, 0.10, grid_count(rows, 6))]
    G = surface(A([c + q * (ring - c) for q in r]), True, nr)
    m = soap_film(Mesh.merge([G, fan(G.V[-n:], nr)]))                                        # an even skin over the bent rim, then blown out a little
    m = welded(m)
    m = Mesh(m.V, m.F)
    if m.N @ nr @ np.ones(m.nv) < 0:
        m = m.flipped()
    return raised(m, float(P.power.rake_bulge))


def rear_rim(P, B, skin):
    """The edge of the cowl at the rake, turned in over the rim of the rear panel: it shares its outer edge with the skin, so no level can open a slit there.  -> Mesh"""
    a, rx = np.radians(float(P.power.rake[2])), rake(P)
    m = wall(skin, 0.0045)
    V = m.V.copy()
    off = V[:, 0] - rx(V[:, 1], V[:, 2])
    V[cKDTree(skin.V).query(V)[0] > 0.002] -= 0.003 * A([np.sin(a), 0, -np.cos(a)])          # the inner edge lies in the plane of the panel
    on = (np.abs(off) < 0.012) & (B.implicit(m.V) > -0.008)
    return Mesh(V, m.F[on[m.F].all(1)])


def louvre_bank(P, b, o, piece, s):
    """Slats of the cooling louvres in one side opening: painted blades that follow the skin, dark behind.  -> (Bag of the recess, Bag of the slats)"""
    q = o.info["outline"]
    out, slats = Bag([(b.surf.finish(piece, -0.055), "inlet_dark"), (b.reveal(piece, 0.055), "inlet_dark")]), Bag()
    n = int(P.power.slats)
    z0, z1 = q.lo[1] + 0.012, 1.475
    for k in range(n + 1):
        zc = z0 + (z1 - z0) * (k + 0.15) / n
        x = np.linspace(q.lo[0], q.hi[0], 60)
        zz = zc - 0.17 * (x - q.lo[0])                                                       # the slats fall aft with the lower edge
        ok = q.sdf(x, zz) < -0.003                                                             # inside the opening, ends and lower edge
        if ok.sum() < 4:
            continue
        x, zz = x[ok][::max(1, ok.sum() // 9)], zz[ok][::max(1, ok.sum() // 9)]
        lo, n0 = b.on_side(x, zz, s)
        up, n1 = b.on_side(x, zz + 0.034, s)
        if np.abs(up[:, 1]).min() < 0.06:                                                    # it would lie under the boom
            continue
        r0 = lo - 0.003 * n0                                                                 # lower edge flush, upper edge set in: rain runs off
        r1 = up - 0.030 * n1
        nn = unit(np.cross(r1 - r0, np.gradient(r0, axis=0)))
        nn = nn * np.where(np.sum(nn * n0, 1) < 0, -1, 1)[:, None]
        G = A([r0 - 0.0016 * nn, r0 + 0.0016 * nn, r1 + 0.0016 * nn, r1 - 0.0016 * nn, r0 - 0.0016 * nn])
        for i, e in ((0, -1.0), (-1, 1.0)):
            slats.add(fan(G[:4, i], (e, 0, 0)), "livery_side")
        for i in range(4):
            nrm = [-(r1 - r0), nn, r1 - r0, -nn][i]
            slats.add(details._grid(G[i:i + 2], A([unit(nrm)] * 2), False), "livery_side")
    return out, slats


def screw_line(b, uv, pitch, r=0.0035, skip=0.02, lift=0.0012):
    """Screw heads every `pitch` metres along a skin line.  -> Bag"""
    R = b.surf.P(uv)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=1))]
    if s[-1] < 2 * skip + pitch:
        return Bag()
    q = np.linspace(skip, s[-1] - skip, max(2, int((s[-1] - 2 * skip) / pitch) + 1))
    w = np.stack([np.interp(q, s, uv[:, 0]), np.interp(q, s, uv[:, 1])], 1)
    w = w[w[:, 0] > b.x0 + 0.004]                                                            # none on the very tip of the nose, where the skin has no direction round it
    n = b.surf.N(w)
    return details.screws(b.surf.P(w) + lift * n, n, r)


def make_body(P, ctx):
    plain, B = Body(**P.body), tail_body(P)
    ctx.body = plain
    ctx.swell = Swelling(plain, P.gear.blisters)                                             # the ridge over the roots of the struts, part of the skin
    b = ctx.skin = ctx.swell.body()
    q, d, w = P.glazing, P.doors, P.power
    ws, win, more = openings(P, b, B)
    cut_ = {k: tidy(m) for k, m in b.skin([ws, *win, *more], around=AROUND).items()}
    face = rear_face(P, b)
    fus = new_part("fuselage", info={"width": "50.5 in [obs]"})
    fus.add(cut_["skin"], "livery_side").add(face, "livery_side").add(rear_rim(P, B, cut_["skin"]), "exit_band")
    shield = new_part("windshield").take(swept(glazed(b, ws, cut_["windshield"])))
    pc = cut_["windshield"]                                                                  # both edges of the retainers go 4 mm into the skin: the far levels move strip and skin apart
    inner = cut(b.surf, refine(b.surf, pc, [(ws.info["g"], 0.016)], levels=4), ws.info["g"])[0]
    shield.add(wall(b.surf.finish(pc, -0.0003), 0.0035), "livery_side").add(wall(b.surf.finish(inner, -0.0003), 0.0035, hole=True), "livery_side")
    panes = new_part("cabin_windows").take(*(glazed(b, o, cut_[o.name]) for o in win))
    small = new_part("details_doors", detail=True)
    for o in more[2:4]:
        r, slats = louvre_bank(P, b, o, cut_[o.name], 1 if o.name[-1] == "R" else -1)
        fus.take(r)
        small.take(slats)
    fus.add(cut_["roof_panel"], "gloss_black")                                               # cut out of the skin itself: the two share their rim
    # landing lamps behind the holes of the nose plate
    y, z, r = F(P.lamps.landing)
    for o, k, kind in zip(more[4:6], (1, -1), ("landR", "landL")):
        uv = details.drop(b, A([[k * y, z]]), "front", -1)
        p, n = b.surf.P(uv)[0], b.surf.N(uv)[0]
        fus.add(b.reveal(cut_[o.name], 0.030), "metal_dark")
        k_ = u1(0.55 * u1(n) + 0.45 * A([-1.0, 0, 0]))
        fus.take(details.landing_lamp(p + 0.002 * n, k_, kind, r=r - 0.002, depth=0.045, src="[obs] two lamps in the nose; [inf] place"))
        fus.add(rev([(-0.026, 1.068 * (r - 0.002)), (0.0002, 1.068 * (r - 0.002))], p + 0.002 * n, k_), "metal")                  # the bezel's skirt, which goes into the hole
    # engine air inlet on the starboard side: a screen a little inside the hole
    o = more[6]
    fus.add(b.surf.finish(cut_[o.name], -0.022), "inlet_dark").add(b.reveal(cut_[o.name], 0.022), "vent_dark")
    x, z, r = F(w.intake)
    small.take(screen(b, x, z, r - 0.003, 1, -0.012))
    x, y, z, r, L_ = F(w.tailpipe)
    k = u1([1.0, 0, 0.10])
    i = int(np.argmin(np.hypot(face.V[:, 1] - y, face.V[:, 2] - z - 0.1 * (face.V[:, 0] - x))))   # where it leaves the rear panel: the flange lies on the sheet
    seat, up = face.V[i], face.N[i]
    seat = A([x, y, z]) + k * (((seat - A([x, y, z])) @ up) / (k @ up))
    pipe = new_part("exhaust").take(prop.exhaust_stub(A([x, y, z]) - 0.07 * k, k, r, L_ + 0.07, cut=20.0))        # it begins inside the cowl
    pipe.add(rev([(0.0, 0.0), (0.0, r)], A([x, y, z]) - 0.07 * k, k), "exhaust")
    pipe.add(rev([(-0.008, r - 0.001), (-0.008, r + 0.013), (0.003, r + 0.013), (0.006, r + 0.010), (0.006, r - 0.001)], seat, up, crease=40), "metal_dark")
    small.take(skin_lines(P, b, B, ws, win, more))
    split_small(small, fus, ("rivet_row_x", "rivet_row_z", "seam"))
    seals = new_part("details_seals", name="Edges of the skin round the windows", detail=True).add(window_rims(wall(cut_["skin"], 0.008), [cut_[o.name] for o in (ws, *win)])[0], "livery_side")
    return plain, B, [ws, *win], [fus, shield, panes, pipe, small, seals]


def screen(b, x, z, r, side, lift, pitch=0.018, wire=0.0013):
    """Wire screen across a round side opening.  -> Bag"""
    out = Bag()
    p, n = b.on_side(x, z, side)
    a, l, _ = details.axes_of(n)
    for k in np.arange(-r + 0.5 * pitch, r, pitch):
        h = float(np.sqrt(r * r - k * k))
        for u, v in ((a, l), (l, a)):
            c = p + k * v + lift * n
            out.add(tube([c - h * u, c + h * u], wire, 5, None), "metal_dark")
    return out


def skin_lines(P, b, B, ws, win, more):
    """Doors with hinges, locks and vent doors, frames, rivet rows, the retainers' screws, fuel caps, roof panel, nose plate."""
    d, q, s, out = P.doors, P.glazing, P.details, Bag()
    doors = [poly(d.front, d.front_r), poly(d.rear, d.rear_r)]
    vents = [poly(d.vent_front, d.vent_r), poly(d.vent_rear, d.vent_r)]
    side_field = lambda o: b.metric(lambda R: o.sdf(R[:, 0], R[:, 2]))
    for sd in (1, -1):
        for o in (*doors, *vents):
            out.take(details.outline_seam(b, o, "side", sd, w=0.0042 if o in doors else 0.0030))
        for x, z in d.hinges:
            p, n = b.on_side(x, z, sd)
            up = b.on_side(x + 0.02, z + 0.02 * np.tan(np.radians(66)), sd)[0] - p
            out.take(details.hinge(p, n, up, size=(0.050, 0.016), material="livery_side"))
            out.add(rod(p - 0.30 * 0.05 * u1(up) + 0.006 * n, p + 0.30 * 0.05 * u1(up) + 0.006 * n, 0.0045), "steel")
        for x, z in d.locks:
            p, n = b.on_side(x, z, sd)
            out.add(rev([(-0.002, 0.017), (0.004, 0.017), (0.0065, 0.0145), (0.0065, 0.0)], p, n, 28), "antenna_white").add(rev([(0.0066, 0.006), (0.0085, 0.005), (0.0085, 0)], p, n, 16), "steel")
        for v in vents:                                                                      # a small knob on the rear edge of each vent door
            c = 0.5 * (v.pts.min(0) + v.pts.max(0))
            p, n = b.on_side(c[0] + 0.045, c[1], sd)
            out.add(rev([(0, 0.006), (0.006, 0.006), (0.008, 0.004), (0.008, 0)], p, n, 14), "steel_dark")
        out.take(details.outline_seam(b, poly(d.cowl, d.cowl_r), "side", sd))
    fields = [ws.g, *(o.g for o in win), *(side_field(o) for o in doors), more[0].g, more[1].g, *(o.g for o in more[2:])]
    keep = clear(b, fields)
    x0, x1 = F(s.rows)
    fuse = clear(b, [ws.g, *(o.g for o in win), more[0].g, more[1].g, *(o.g for o in more[2:])])
    out.take(lines(b, x0, "seam", fuse), lines(b, x1, "seam", fuse))
    # the edge of the cowl beside louvres and rake, the belly's lap joints, rivets under the doors
    xs = np.linspace(0.30, 3.70, 300)
    for t, u0, u1_ in ((0.36, 0.30, 3.60), (0.43, 0.55, 3.55)):
        for sd in (1, -1):
            w = np.stack([xs, np.full_like(xs, t if sd > 0 else 1 - t)], 1)
            for run in keep(w[(xs > u0) & (xs < u1_)]):
                out.take(details.rivets(b, run, axis="x"))
    for sd in (1, -1):
        w = np.stack([xs, b.t_of(xs, 1.235 + 0.0 * xs, sd)], 1)
        for run in keep(w[(xs > x0 + 0.01) & (xs < 3.63)]):
            out.take(details.rivets(b, run, axis="x"))
        for xa, za, xe, ze in s.side_rows:                                                   # straight rows in side view
            q_ = np.linspace(0, 1, 80)
            xr, zr = xa + (xe - xa) * q_, za + (ze - za) * q_
            for run in keep(np.stack([xr, b.t_of(xr, zr, sd)], 1)):
                out.take(details.rivets(b, run, axis="z" if abs(ze - za) > abs(xe - xa) else "x"))
    # screws of the windshield retainers: along the sill, the door side and both sides of the post
    w = float(q.strip)
    for sd in (1, -1):
        for path in retainer_paths(P, b, ws, sd):
            R = b.surf.P(path)
            off = np.nonzero((np.abs(R[:, 1]) < 0.030) & (R[:, 2] > float(q.foot[1])))[0]    # the post has one row of its own
            if len(off):
                path = np.vstack([path[off[-1] + 1:], path[:off[0]]])
            out.take(screw_line(b, path, 0.060, lift=0.0022).repainted(steel_dark="livery_side"))
    x = np.linspace(0.02, float(q.top), 400)
    x = x[b.z_top(x) > float(q.foot[1]) + 0.02]
    out.take(screw_line(b, np.stack([x, 0 * x], 1), 0.060, lift=0.0022).repainted(steel_dark="livery_side"))
    for c in (1, -1):
        x, y, r = F(s.caps)
        out.take(cap_on_roof(*b.on_top(x, c * y), r))
    out.take(details.outline_seam(b, Outline.poly(q.panel, 0.03), "plan", 1))
    plate_ = Outline.poly(P.lamps.plate, 0.012)
    out.take(details.outline_seam(b, plate_, "front", lift=0.0019))                          # (its upper corners lie on the retainers)
    uv = details.drop(b, A([(y, z) for y, z in 0.90 * (plate_.pts - plate_.mid) + plate_.mid][::6]), "front", -1)
    uv = uv[uv[:, 0] > b.x0 + 0.006]                                                         # none on the very tip, where the skin has no direction round it
    out.take(details.screws(b.surf.P(uv), b.surf.N(uv), 0.0033))
    return out


def cap_on_roof(p, n, r):
    """Raised filler cap of a roof tank.  -> Bag"""
    return Bag([(rev([(-0.004, 1.25 * r), (0.004, 1.22 * r), (0.010, 1.02 * r), (0.024, 1.00 * r), (0.030, 0.92 * r), (0.031, 0.0)], p, n, 36), "livery_side"), (rbox(p + 0.033 * n, (1.2 * r, 0.24 * r, 0.006), 0.002, np.stack(details.axes_of(n), 1), 1), "steel_dark")])


def retainer_paths(P, b, ws, sd):
    """The middle line of the painted retainers round one pane, as skin lines (x, t): walked along the level set g = half the strip width.  -> [uv]"""
    w = 0.5 * float(P.glazing.strip)
    n = 220
    m = b.surf.grid(np.linspace(0.004, 1.25, 90), np.linspace(0.001, 0.5, 90) if sd > 0 else np.linspace(0.5, 0.999, 90))
    c = 0.5 * (m.UV[ws.g(m.V, m.UV) < -0.05].min(0) + m.UV[ws.g(m.V, m.UV) < -0.05].max(0))
    R = b.surf.P(c[None])[0]
    out = []
    a = np.linspace(0, 2 * np.pi, n)
    d = np.stack([np.cos(a) * 1.0, np.sin(a) * 0.42], 1)
    lo, hi = np.zeros(n), np.full(n, 1.3)
    s = np.linspace(0, 1.3, 260)
    G = []
    for q in s:
        uv = c + q * d
        uv = np.stack([np.clip(uv[:, 0], 1e-3, b.x1), uv[:, 1]], 1)
        G.append(ws.info["g"](b.surf.P(uv), uv) - w)
    G = A(G)
    k = np.clip(np.argmax(G > 0, 0), 1, len(s) - 1)
    g0, g1 = G[k - 1, np.arange(n)], G[k, np.arange(n)]
    r = s[k - 1] + (s[k] - s[k - 1]) * np.clip(-g0 / np.where(np.abs(g1 - g0) < 1e-9, 1.0, g1 - g0), 0, 1)
    uv = c + r[:, None] * d
    uv[:, 0] = np.clip(uv[:, 0], 2e-3, b.x1)
    return [uv]


# ------------------------------------------------------------------------------------------------ tail cone, fins, stabiliser, guard
def make_boom(P, ctx, b, B):
    q, la = P.tail, P.lamps
    m = B.skin(step=0.10, around=72)["skin"]
    rx = rake(P)
    g = B.metric(lambda R: np.maximum(b.implicit(R), R[:, 0] - rx(R[:, 1], R[:, 2]) + 0.05))    # behind the rake there is no cowl to hide in
    m = refine(B.surf, m, [(g, 0.02)], levels=4)
    m = cut(B.surf, m, lambda R, uv: -(g(R, uv) + 0.004))[0]
    out = new_part("boom").add(Mesh(m.V, m.F, m.N), "livery_side").add(B.cap(1), "livery_side")
    keep = clear(B, [lambda R, uv: g(R, uv)], 0.012)
    for x in F(q.frames):
        out.take(lines(B, x, "seam", keep))
    for t in (0.055, 0.30, 0.70):
        x = np.linspace(2.9, B.x1 - 0.02, 200)
        for run in keep(np.stack([x, np.full_like(x, t)], 1)):
            out.take(details.rivets(B, run, axis="x"))
    small = new_part("details_boom", detail=True)
    # outlets on both shoulders of the forward fairing: a hood that opens aft
    x0, x1, z, h = F(P.power.scoop)
    for s in (1, -1):
        out.take(hood(B, x0, x1, z, h, s))
    # beacon, antennas
    p, n = B.on_top(la.beacon, 0.0)
    small.add(rev([(-0.01, 0.026), (0.030, 0.026), (0.034, 0.022)], p, n, 28), "livery_side")
    out.take(details.beacon(p + 0.030 * n, (0, 0, 1), "beaconTop", r=0.024, h=0.070, src="[obs] on the tail cone, red; [inf] place"))
    L_, c, taper, sweep = F(P.details.whip)
    for x in F(P.details.whips):
        p, n = B.on_top(x, 0.0)
        small.add(details.fin_plate(p - 0.5 * c * A([1.0, 0, 0]) - 0.004 * n, n, (1.0, 0, 0), L_ * np.cos(np.radians(sweep)), c, taper, sweep, 0.20, n=12, round_tip=0.05, rows=8), "antenna_white")
        small.add(details.mound(p, details.axes_of(n), 0.085, 0.022, 0.010, 2.2, 28, 4, 0.004), "antenna_white")
    x0, x1 = F(P.details.nav_loop)
    for s in (1, -1):
        e = [B.on_side(x, float(B.z_mw(x)) - 0.012, s) for x in (x0, x1)]
        for p, n in e:
            small.add(rev([(-0.004, 0.026), (0.010, 0.026), (0.020, 0.019), (0.024, 0.0)], p, n, 24), "antenna_white")
        small.add(tube([p + 0.013 * n for p, n in e], 0.0075, 10, None), "antenna_white")
    fins, sm = make_fins(P, B)
    small.take(sm)
    return [out, small] + fins


def hood(B, x0, x1, z, h, side, height=0.020):
    """Blister on the skin from a point at x0 to an open mouth at x1, h high, standing `height` proud.  -> Bag"""
    n, k = 13, 15
    xs, v = np.linspace(x0, x1, n), np.linspace(-1, 1, k)
    rows, base = [], []
    for x in xs:
        f = (x - x0) / (x1 - x0)
        zz = z + 0.0625 * (x - x1) + v * 0.5 * h * (0.35 + 0.65 * np.sqrt(f + 1e-6))
        p, nn = B.on_side(np.full(k, x), zz, side)
        rows.append(p + ((height * f ** 1.5) * np.sqrt(np.maximum(1 - v ** 4, 0)) - 0.0012 * (np.abs(v) > 0.99))[:, None] * nn)
        base.append(p)
    G = A(rows)
    out = Bag([(surface(G, False, A([0, side, 0.0])), "livery_side")])
    c = 0.5 * (base[-1][0] + base[-1][-1])                                                   # the dark mouth: a floor 12 mm in, the inside of the lip tapers toward it
    P2 = c + 0.90 * (G[-1] - c) - [0.012, 0, 0]
    return out.add(fan(np.vstack([P2, (c + 0.90 * (base[-1] - c) - [0.012, 0, 0])[::-1]]), (1.0, 0, 0)), "inlet_dark").add(details._grid(A([G[-1], P2]), A([-unit(G[-1] - c)] * 2), False), "inlet_dark")


def sheet_fin(outline, y, up, t, tip, rib=(), spar=(0.30, 0.72), sect=None):
    """Upright fin: a flat streamlined plate from its outline [(x, z)] at butt line y; up = +1: root below.  -> (Bag, Sheet)"""
    P = A(outline, float)
    S = tail.Sheet(np.stack([P[:, 0], up * P[:, 1]], 1), (0.0, y, 0.0), (0, 0, float(up)), (0, 1.0, 0), t, tip=tip, section=sect)
    s = np.unique(np.round(np.r_[np.linspace(S.s0, S.s1 - S.tip, grid_count(9, 5)), S.s1 - S.tip * (1 - np.sin(np.linspace(0, np.pi / 2, grid_count(7, 4)))), up * P[:, 1], up * P[:, 1] - 0.004], 5))
    s = np.unique(np.clip(s, S.s0, S.s1))                                                         # the corners of the outline get rows of their own
    m = S.surf.grid(s, np.linspace(-1, 1, 41))
    b = Bag([(capped(S.surf, m, np.linspace(-1, 1, 41), S.s0, (0, 0, -float(up))), "livery_side")])
    for x in spar:
        for sg in (1, -1):
            s = np.linspace(S.s0 + 0.03, S.s1 - 0.03, 40)
            b.take(details.rivets(S, np.stack([s, np.full(40, sg * np.sqrt(x))], 1), axis="z"))
    return b, S


def make_fins(P, B):
    """Upper and lower fin on their plate at the starboard side of the gearbox, stabiliser, guard and tail skid, tail lamp."""
    q = P.tail
    y, t = float(q.y_fin), float(q.t_fin)
    up, U = sheet_fin(q.upper, y, 1, t, float(q.fin_tip))
    lo, Lw = sheet_fin(q.lower, y, -1, 0.92 * t, float(q.fin_tip))
    fin, low = new_part("fin").take(up), new_part("ventral_fin").take(lo)
    small = Bag()
    # the joint: a plate that carries the fins out from the gearbox casting, a cast bracket below it
    x1 = float(P.tail.crown[-1][0])
    z0 = float(q.stab_z)
    pts = [(x1 - 0.035, -0.055), (x1 + 0.10, -0.060), (x1 + 0.255, y + 0.005), (x1 + 0.235, y + 0.045), (x1 - 0.13, y + 0.035), (x1 - 0.09, y - 0.03)]
    fin.add(plate(details.A(pts), (0, 0, z0), (1.0, 0, 0), (0, 1.0, 0), 0.012, edge=0.003), "livery_side")
    # the stabiliser on the starboard side
    (y0, xl0, c0), (y1, xl1, c1) = (F(r) for r in q.stab)
    H = tail.Sheet([(xl0, y0), (xl0 + c0, y0), (xl1 + c1, y1), (xl1, y1)], (0, 0, z0), (0, 1.0, 0), (0, 0, 1.0), float(q.stab_t) * c0, tip=0.018)
    s = Bag([(H.grid(0.10, 49), "livery_plan"), (planar_cap(H.surf.P(np.stack([np.full(48, H.s0), np.linspace(-1, 1, 49)[:-1]], 1)), (0, -1.0, 0)), "livery_plan")])
    for x in (0.30, 0.72):
        for sg in (1, -1):
            v = np.linspace(y0 + 0.05, y1 - 0.03, 40)
            s.take(details.rivets(H, np.stack([v, np.full(40, sg * np.sqrt(x))], 1), axis="y"))
    stab = new_part("stabilizer").take(s)
    # guard and tail skid
    G = [(x, yy, z) for (x, z), yy in zip(q.guard, F(q.guard_y))]
    L_ = float(np.linalg.norm(np.diff(details.bent_path(G, float(q.guard_bend), 6), axis=0), axis=1).sum())
    n = int(round(L_ / float(q.guard_band)))
    guard = new_part("details_guard").take(rotor.tail_guard(G, float(q.guard_r), bend=float(q.guard_bend), bands=[(k / n, (k + 1) / n, "blade_red" if k % 2 == 0 else "blade_white") for k in range(n)]))
    p0 = A(G[0])
    x = np.array([p0[0] - 0.03, p0[0] + 0.03])                                               # its front bracket lies along the cone's lower side
    zc = B.z_bot(x)
    e = u1([x[1] - x[0], 0, zc[1] - zc[0]])
    guard.add(rbox([p0[0], 0, float(zc.mean()) - 0.010], (0.075, 0.050, 0.034), 0.010, np.stack([e, [0, 1.0, 0], [-e[2], 0, e[0]]], 1), 1), "livery_side")
    S = [(x, y - 0.5 * t - 0.012, z) for x, z in q.skid]
    guard.add(tube(details.bent_path(S, 0.10, 5), 0.0127, None, "round"), "livery_side")
    guard.add(rbox((S[0][0], S[0][1] - 0.002, S[0][2] + 0.008), (0.055, 0.050, 0.060), 0.012, None, 1), "metal_dark")
    x, z = F(P.lamps.tail)
    lamp = Bag([(rev([(-0.10, 0.012), (-0.02, 0.020), (0.035, 0.021), (0.040, 0.018)], (x + 0.05, y, z), (1.0, 0, 0), 28), "livery_side")])
    lamp.take(details.nav_lamp((x + 0.090, y, z), (1, 0, 0), "tail", r=0.0165, h=0.026, src="[obs] at the rear of the fin joint; [inf] place"))
    fin.take(lamp)
    P.__dict__["_fins"] = (U, Lw, H)
    return [fin, low, stab, guard], small


# ------------------------------------------------------------------------------------------------ mast fairing and the controls that do not turn
def make_mast(P, ctx, b, B):
    q = P.details
    (x0, z0), (x1, z1) = q.fairing_foot
    (x2, z2), (x3, z3) = q.fairing_top
    t0, t1 = F(q.fairing_t)
    k = 0.16                                                                                 # carried on below the roof
    low = lambda a, c: (a[0] - k * (c[0] - a[0]), 0.0, a[1] - k * (c[1] - a[1]))
    S = loft([(low((x0, z0), (x2, z2)), low((x1, z1), (x3, z3)), t0), ((x2, 0, z2), (x3, 0, z3), t1)], "livery_side", te=0.24)
    f = lambda R: np.minimum(b.implicit(R), B.implicit(R))
    w = wing.round_w(57)
    m = S.grid(np.linspace(0, 1, 9), w)
    g = S.metric(f)
    _, m = cut(S, refine(S, m, [(g, 0.02)], levels=4), lambda R, uv: g(R, uv) + 0.003)
    fair = new_part("mast_fairing").add(m, "livery_side")
    j, _ = wing.junction(S, f, 0.95, 0.0, 0.012, 0.016, tail=0.01, w=wing.round_w(161), steps=8)
    fair.add(j, "livery_side")
    ring = S.P(np.stack([np.ones(56), w[:-1]], 1))                                           # the top: a rounded edge and a flat lid
    c = ring.mean(0)
    n = A([0.0, 0, 1.0])
    G = A([ring, c + 0.985 * (ring - c) + 0.005 * n, c + 0.95 * (ring - c) + 0.008 * n, c + 0.5 * (ring - c) + 0.010 * n])
    fair.add(surface(G, True, n), "livery_side").add(fan(G[-1], n), "livery_side")
    small = new_part("details_mast", detail=True)
    ns, pitch, L_ = int(q.slots[0]), float(q.slots[1]), float(q.slots[2])
    for sd in (1, -1):                                                                       # five vent slots high on each side at the back
        uv = A([[0.925, sd * np.sqrt(0.72)]])
        p, nn = S.P(uv)[0], S.N(uv)[0]
        small.take(details.louvre(p, nn, (1.0, 0, 0), ns, (L_, 0.0075), pitch, "vent_dark"))
        for x in (0.30, 0.90):
            s = np.linspace(0.18, 0.985, 60)
            fair.take(details.rivets(S, np.stack([s, np.full(60, sd * np.sqrt(x))], 1), axis="z"))
    x, z, L_ = F(q.pitot)
    p = A([x, 0.0, z])
    small.add(tube(details.bent_path([p + [0.03, 0, -0.012], p + [-0.02, 0, 0], p + [-L_, 0, 0.006]], 0.02, 4), 0.0065, 12, None), "livery_side")
    small.add(rev([(0, 0.0065), (0.002, 0.0052), (0.0, 0.0040), (-0.02, 0.0036), (-0.02, 0)], p + [-L_, 0, 0.006], (-1.0, 0, 0.07), 12), "steel_dark")
    # the fixed ring of the swashplate on its three push rods, the mast tube
    H = A(P.rotor.hub, float)
    zt = z2 + 0.010
    mast = new_part("mast")
    zs = zt + 0.050
    mast.add(rod((H[0], 0, zt - 0.03), (H[0], 0, zs + 0.02), float(q.mast[1])), "steel")
    mast.add(rev([(-0.016, 0.052), (-0.016, 0.088), (-0.008, 0.098), (0.008, 0.098), (0.012, 0.090), (0.012, 0.052), (-0.016, 0.052)], (H[0], 0, zs), (0, 0, 1)), "metal")
    for a in (0.0, 120.0, 240.0):
        o = A([np.cos(np.radians(a)), np.sin(np.radians(a)), 0])
        p = A([H[0], 0, 0]) + 0.068 * o
        small.add(rod(p + [0, 0, zt - 0.02], p + [0, 0, zs - 0.012], 0.0075), "steel").add(rbox(p + [0, 0, zs - 0.012], (0.026, 0.026, 0.024), 0.006, None, 1), "metal_dark")
    return [fair, mast, small]


# ------------------------------------------------------------------------------------------------ rotors
def make_rotor(P, ctx):
    """Hub on its teeter bolt, a coning bolt a side, the pitch bearings with their flanges and boots, links, swashplate; blades; tail rotor with gearbox."""
    q, d = P.rotor, P.details
    H, R = A(q.hub, float), 0.5 * float(q.dia)
    X, Y, Z = np.eye(3)
    zt, top = float(q.teeter), float(q.hub_top)
    head = new_part("rotor_main", pivot("rotor", H, Z, role="main", ratio=1.0, rpm=q.rpm, blades=q.blades), info={"diameter": "33 ft [obs]"})
    # two cheeks and the bridge between them; seen from the side the hub is a saddle: teeter bolt on top, coning bolts lower on both sides
    cheek = Outline.poly([(-0.050, top), (0.050, top), (0.108, 0.030), (0.108, -0.040), (0.048, -0.040), (0.036, 0.005), (-0.036, 0.005), (-0.048, -0.040), (-0.108, -0.040), (-0.108, 0.030)],
                         (0.018, 0.018, 0.025, 0.022, 0.012, 0.010, 0.010, 0.012, 0.022, 0.025), 5).pts
    for s in (1, -1):
        head.add(plate(cheek, H + 0.068 * s * Y, X, Z if s < 0 else Z, 0.030, edge=0.003), "blade_grey")
    head.add(rbox(H + (top - 0.017) * Z, (0.092, 0.120, 0.030), 0.008, None, 1), "blade_grey")
    for x, z, r, y in ((0.0, zt, 0.0165, 0.108), (0.072, 0.0, 0.0150, 0.104), (-0.072, 0.0, 0.0150, 0.104)):
        c = H + A([x, 0, z])
        head.add(rod(c - y * Y, c + y * Y, r), "steel_dark").add(rod(c - 0.090 * Y, c + 0.090 * Y, 1.55 * r), "blade_grey")
        for s in (1, -1):
            head.add(hex_nut(c + s * 0.0895 * Y, s * Y, 1.35 * r, 0.013), "steel")
    # shaft, boot, rotating ring of the swashplate with its driver
    zs = float(d.fairing_top[0][1]) + 0.010 + 0.050 - H[2]
    sh = float(d.mast[0])
    head.add(rod(H + (zs + 0.012) * Z, H + 0.030 * Z, sh), "metal").add(rbox(H - 0.075 * Z, (0.080, 0.110, 0.060), 0.012, None, 1), "blade_grey")
    boot = [(zs + 0.034, 0.060), (zs + 0.034, 0.100), (zs + 0.040, 0.112), (zs + 0.048, 0.112), (zs + 0.054, 0.080), (zs + 0.060, 0.080), (zs + 0.066, 0.106), (zs + 0.074, 0.106), (zs + 0.080, 0.070), (zs + 0.092, 0.050), (zs + 0.092, sh)]
    head.add(rev(boot, H, Z, crease=50), "black")
    head.add(rev([(zs + 0.013, 0.050), (zs + 0.013, 0.100), (zs + 0.018, 0.106), (zs + 0.028, 0.106), (zs + 0.033, 0.098), (zs + 0.033, 0.050)], H, Z), "metal")
    for s in (1, -1):                                                                        # driver scissors
        a0, k, a1 = H + (zs + 0.024) * Z + s * 0.100 * Y, H + (zs + 0.075) * Z + s * 0.150 * Y, H + (-0.080) * Z + s * 0.060 * Y
        head.add(arm([a0, k], [[0.013, 0.006], [0.011, 0.006]], fore=X, n=10), "blade_grey").add(arm([k, a1], [[0.011, 0.006], [0.013, 0.006]], fore=X, n=10), "blade_grey").add(rod(k - 0.016 * X, k + 0.016 * X, 0.008), "steel_dark")
    # ---- one blade in blade axes (x out, y to the leading edge, z up), its flap axis at the coning bolt
    from lib.rotor import _blade, _frame, _tilt, _law
    hg = 0.072
    b1 = [v / 0.0254 for v in F(q.bands)]                                                  # in, from the root bay out to the tip
    e = np.r_[0.0, 198.0 - np.cumsum(b1[::-1])[::-1], 198.0] / 198.0
    bare = 0.36 / R                                                                          # bare metal round the root fitting
    bands = [(0.0, bare, "metal")] + [(max(e[i], bare), e[i + 1], ("blade_yellow", "blade_white")[i % 2]) for i in range(5)]
    under = [(0.0, bare, "metal"), (e[4], 1.0, "blade_yellow")]
    ch, tw = _law([tuple(r) for r in q.chord]), float(q.twist)
    root = float(q.root)
    ang = lambda x: 3.0 + tw * (np.asarray(x) - 0.75)
    droop = float(q.droop)
    sag = 0.5 * np.tan(np.radians(droop)) * (R - hg)
    x, L_, dp = F(q.tab)
    bl = _blade(R, root, ch, ang, naca4c(0, 0, float(q.section)), "square", bands, under, "blade_black", "steel_dark", sag=sag, tab=(x, L_, dp), rows=22, taper=F(q.taper))
    a0 = np.radians(float(ang(root / R)))
    grip = Bag([(rev([(0.150, 0.0), (0.150, 0.040), (0.158, 0.052), (0.166, 0.079), (0.172, 0.083), (0.184, 0.083), (0.187, 0.079), (0.187, 0.076), (0.197, 0.076), (0.199, 0.073), (0.199, 0.052), (0.225, 0.046), (0.225, 0.0)], (0, 0, 0), (1, 0, 0), crease=28), "metal")])
    grip.add(bolt_circle((0, 0, 0), (1, 0, 0), 0.199, 0.064, 14, 0.0062, 0.007), "steel").add(bolt_circle((0.166, 0, 0), (-1, 0, 0), 0.0, 0.070, 14, 0.0055, 0.006), "steel_dark")
    grip.add(rev([(0.112, 0.036), (0.112, 0.058), (0.118, 0.064), (0.124, 0.058), (0.130, 0.066), (0.136, 0.058), (0.142, 0.064), (0.150, 0.050), (0.150, 0.036)], (0, 0, 0), (1, 0, 0), crease=70), "black")
    grip.add(arm([[0.045, 0, 0], [0.085, 0, 0], [0.120, 0, 0]], [[0.040, 0.026], [0.040, 0.030], [0.036, 0.036]], fore=(0, 1, 0), e=3.0), "blade_grey")
    hx, hy = 0.075, 0.128                                                                    # pitch horn ahead of the blade and its link down to the swashplate
    grip.add(arm([[0.176, 0.060, 0.006], [0.150, 0.100, 0.004], [hx, hy, 0.0]], [[0.026, 0.013], [0.020, 0.011], [0.013, 0.010]], fore=(1, 0, 0), n=14), "metal")
    zl = zs + 0.022
    link = Bag([(rod([hx, hy, 0.004], [hx, hy - 0.022, zl], 0.0068, n=12), "steel"), (rod([hx, hy, -0.030], [hx, hy, 0.016], 0.0125, n=12), "steel_dark"), (rod([hx, hy - 0.022, zl - 0.012], [hx, hy - 0.022, zl + 0.030], 0.012, n=12), "steel_dark"),
                (arm([[0.070, 0.070, zl], [hx, hy - 0.022, zl]], [[0.016, 0.008], [0.011, 0.007]], fore=(1, 0, 0), n=10), "metal")])
    grip, bolts = loose(grip)
    out = [head]
    lin = _tilt(np.degrees(np.arctan(0.5 * np.tan(np.radians(droop)))), hg)
    for k in range(int(q.blades)):
        r = [-X, X][k]
        M = _frame(H, r, Z)
        head.take(link.moved(M))
        o = H + hg * r
        out.append(new_part(f"rblade_{k + 1}", pivot("blade_flap", o, np.cross(Z, r), droop=q.droop, cone=q.cone)).take(Bag().take(bl.moved(lin), grip.moved(lin)).moved(M)))
        out.append(new_part(f"details_grip_{k + 1}", parent=f"rblade_{k + 1}", detail=True).take(bolts.moved(lin).moved(M)))
    nuts = new_part("details_head", parent="rotor_main", detail=True)
    split_small(head, nuts, ("steel", "steel_dark"))
    return out + [nuts] + make_tail_rotor(P)


def make_tail_rotor(P):
    q = P.rotor
    H, R = A(q.tail_hub, float), float(np.sqrt((0.5 * float(q.tail_dia)) ** 2 - (0.70 * float(q.tail_chord)) ** 2))       # (the diameter is that of the corner of the square tip)
    w = float(q.tail_band) / R
    t = 4.1 * 0.0254 / R
    e = [1.0, 1.0 - t, *(1.0 - t - k * w for k in (1, 2, 3, 4))]
    bands = [(e[i + 1], e[i], ("blade_white", "blade_black")[i % 2]) for i in range(5)]
    g = new_part("rotor_tail", pivot("rotor", H, (0, 1.0, 0), role="tail", ratio=q.ratio, rpm=float(q.rpm * q.ratio), blades=q.blades))
    from lib.rotor import _blade, _frame
    a = np.radians(float(q.tail_azimuth))
    q0, ax, root, c = A([np.sin(a), 0, np.cos(a)]), A([0, 1.0, 0]), float(q.tail_root), float(q.tail_chord)
    b = _blade(R, root, lambda x: np.full(np.shape(x), c), lambda x: 5.0 + 0.0 * np.asarray(x), naca4c(0, 0, 0.15), "square", bands, bands, "blade_black", axis_at=0.30, n=18, rows=9, root_t=1.0, taper=(0.075, 0.44, 0.030))
    b.add(rod([0.085, 0, 0], [root + 0.02, 0, 0], 0.0145), "metal").add(rbox([0.115, 0, 0], (0.060, 0.044, 0.026), 0.008, None, 1), "metal")
    b.add(arm([[0.125, 0.012, 0.0], [0.105, 0.052, 0.004], [0.070, 0.062, 0.010]], [[0.014, 0.008], [0.010, 0.007], [0.009, 0.007]], fore=(1, 0, 0), n=12), "metal")
    b.add(rod([0.070, 0.062, 0.010], [0.034, 0.044, 0.070], 0.0052, n=10), "steel").add(rod([0.070, 0.062, 0.000], [0.070, 0.062, 0.022], 0.009, n=10), "steel_dark")
    for k in (0, 1):
        g.take(b.moved(_frame(H, q0 * (1 - 2 * k), ax)))
    e2 = np.cross(ax, q0)                                                                    # two hub plates on either side of the blade roots, bolted together, on their teeter bolt
    bone = Outline.poly([(-0.145, -0.020), (-0.05, -0.031), (0.05, -0.031), (0.145, -0.020), (0.145, 0.020), (0.05, 0.031), (-0.05, 0.031), (-0.145, 0.020)], (0.016, 0.03, 0.03, 0.016, 0.016, 0.03, 0.03, 0.016), 4).pts
    for sg in (1, -1):
        g.add(plate(bone, H + sg * 0.019 * ax, q0, e2, 0.006, edge=0.0015), "blade_grey")
        for x in (-0.118, -0.045, 0.045, 0.118):
            g.add(hex_nut(H + x * q0 + sg * 0.022 * ax, sg * ax, 0.0085, 0.007), "steel_dark")
    g.add(rod(H - 0.052 * e2, H + 0.052 * e2, 0.012), "steel_dark").add(rod(H - 0.050 * ax, H + 0.115 * ax, 0.0165), "steel").add(hex_nut(H - 0.050 * ax, -ax, 0.020, 0.012), "steel_dark").add(rev([(-0.0015, 0.0), (-0.0015, 0.0235), (0.0, 0.0235), (0.0, 0.0)], H - 0.050 * ax, -ax, 18), "steel_dark")
    g.add(rev([(0.0, 0.0), (0.0, 0.036), (0.010, 0.046), (0.022, 0.046), (0.030, 0.022), (0.030, 0.0)], H + 0.058 * ax, ax), "metal_dark").add(arm([H + 0.070 * ax - 0.050 * q0 - 0.040 * e2, H + 0.070 * ax + 0.050 * q0 + 0.040 * e2], [[0.012, 0.007]] * 2, fore=ax, n=12), "metal_dark")
    nuts = new_part("details_tail_rotor", parent="rotor_tail", detail=True)
    split_small(g, nuts, ("steel", "steel_dark"))
    mast = new_part("details_gearbox")
    c = A([H[0], 0.0, H[2]])
    mast.take(rotor.gearbox(c + [0.0, -0.030, 0], (0.150, 0.062), axis=(0, -1.0, 0)))
    mast.add(rod(c + [0, -0.09, 0], [H[0], H[1] + 0.115, H[2]], 0.022), "metal_dark")
    fins = new_part("details_gearbox_fins", detail=True)
    for k in range(7):                                                                       # cooling fins round the casting
        fins.add(details.ring_plate(c + [0, -0.075 + 0.013 * k, 0], (0, 1, 0), 0.050, 0.070, 0.004), "metal_dark")
    mast.add(rod(c + [0, -0.075, 0], c + [0, 0.003, 0], 0.0665, n=20), "metal_dark")          # (between them; farther away it is all one sees)
    x1 = float(P.tail.crown[-1][0])
    zc = 0.5 * float(P.tail.crown[-1][1] + P.tail.keel[-1][1])                                # the flange sits in the middle of the cone's end; its neck rises into the lower half of the casting
    neck = rev([(0.0, 0.074), (0.012, 0.074), (0.030, 0.050), (0.060, 0.044)], (x1, 0, zc), (1.0, 0, 0.06))
    mast.add(Mesh(neck.V + np.clip((neck.V[:, :1] - x1 - 0.012) / 0.048, 0, 1) * [0, 0, c[2] - 0.022 - zc], neck.F, neck.N), "metal_dark")
    z0, z1 = float(P.tail.stab_z) - 0.004, c[2] - 0.052                                      # the foot of the casting on the plate that carries the fins
    mast.add(rbox([c[0], -0.030, 0.5 * (z0 + z1)], (0.070, 0.090, z1 - z0), 0.008, None, 1), "metal_dark")
    return [g, nuts, mast, fins]


# ------------------------------------------------------------------------------------------------ skids
def make_skids(P, ctx, b):
    q = P.gear
    out = new_part("skids")
    r, yt = float(q.tube), 0.5 * float(q.track)
    from lib.skids import SHOE
    zt = r + SHOE
    x0, x1 = F(q.flat)
    (tl, th), (hl, hh) = F(q.toe), F(q.heel)
    x2 = max(x1, float(q.rear[0]) + 0.100)                                                   # the saddle of the rear strut sits on the round tube
    hl -= x2 - x1
    s = np.linspace(0, 1, 9)
    nose = np.stack([x0 - tl * s, 0 * s, zt + th * (0.30 * s ** 2 + 0.70 * s ** 2.6)], 1)[::-1]
    path = np.vstack([nose, [[x, 0, zt] for x in np.linspace(x0, x2, 5)[1:]]])
    small = new_part("details_skids", detail=True)
    for sg in (-1, 1):
        off = A([0, sg * yt, 0])
        out.add(cut_tube(path + off, r, zt + th + 0.012, heel=(hl, hh)), "skid_black")
        n, L_ = 3, x1 - x0
        for i in range(n):
            hs = SHOE + 0.20 * r + 0.0015                                                          # its upper edges reach into the tube
            out.add(rbox([x0 + L_ * (i + 0.5) / n, sg * yt, 0.5 * hs], (L_ / n + 0.004, 1.15 * r, hs), 0.0015, None, 1), "steel_dark")
        x = float(q.lug)                                                                    # bracket for the ground-handling wheels
        for dx in (-0.05, 0.05):
            small.add(plate([(-0.012, 0), (0.012, 0), (0.012, 0.045), (0.0, 0.056), (-0.012, 0.045)], [x + dx, sg * yt, zt + r - 0.004], (0, 1.0, 0), (0, 0, 1.0), 0.006), "metal_dark")
        small.add(rod([x - 0.07, sg * yt, zt + r + 0.034], [x + 0.07, sg * yt, zt + r + 0.034], 0.007), "steel")
        for (xb, xt), zb in ((q.front, q.z_body[0]), (q.rear, q.z_body[1])):
            foot, top = A([xb, sg * yt, zt + 0.55 * r]), A([xt, sg * float(q.y_body), float(zb)])
            u = u1(top - foot)
            p1 = foot + 0.028 / u[2] * u
            out.take(faired_strut(ctx.swell.field, top + 0.13 * u, p1, F(q.chord), float(q.t), F(q.cuff)))
            c = A([xb, sg * yt, zt])
            out.add(rev([(-0.095, r - 0.001), (-0.095, r + 0.0017), (0.095, r + 0.0017), (0.095, r - 0.001)], c, (1, 0, 0)), "skid_black")
            out.add(tube([foot - 0.01 * u, p1 + 0.03 * u], 0.020, 18, None), "skid_black")
            for dx in (-0.075, 0.075):
                small.add(hex_nut(c + [dx, 0, r + 0.004], (0, 0, 1), 0.008, 0.006), "steel_dark")
    return [out, small]


# ------------------------------------------------------------------------------------------------ cabin
def seat_back(p, w, h, recline):
    """Back of a seat from its pivot p (foot, middle of the thickness): upright sides, a rounded top, soft edges, side bolsters in front.  -> Bag"""
    t = 0.5 * np.pi * np.linspace(0, 1, grid_count(18, 8))
    zs = np.r_[np.linspace(0, 0.62, grid_count(5, 3)), 0.62 + 0.38 * np.sin(t)[1:]]          # share of the height: close steps where the top rounds off
    half = 0.5 * w * (1 - 0.06 * zs) * np.maximum(1 - np.clip((zs - 0.62) / 0.38, 0, 1) ** 2.6, 0) ** (1 / 2.6)
    a = np.linspace(0, 2 * np.pi, grid_count(48, 24), endpoint=False)
    ca, sa = np.cos(a), np.sin(a)
    rr = (np.abs(ca) ** 3.2 + np.abs(sa) ** 3.2) ** (-1 / 3.2)
    G = []
    for z, hw in zip(zs, half):
        u = sa * rr                                                                          # -1 .. 1 across
        thick = (0.052 - 0.014 * z) * min(1.0, (max(hw, 0.0) / (0.5 * w)) ** 0.5 + 0.10)
        k = np.clip((np.abs(u) - 0.50) / 0.40, 0, 1)
        front = np.clip(-ca * rr, 0, 1)
        G.append(np.stack([thick * ca * rr + 0.010 * z - front * (0.026 * k * k * (3 - 2 * k) * np.sin(np.pi * min(z + 0.05, 1.0)) ** 0.5 + 0.012 * np.sin(np.pi * min(z / 0.55, 1.0))), max(hw, 0.004) * u, np.full(len(a), h * z)], 1))
    c, s = np.cos(np.radians(recline)), np.sin(np.radians(recline))
    R = A([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    G = A(G) @ R.T + A(p)
    return Bag([(surface(G, True, ("from", G.reshape(-1, 3).mean(0))), "leather"), (fan(G[-1], R[:, 2]), "leather"), (fan(G[0], -R[:, 2]), "leather")])


def bench_seat(p, w, back_h, base, L):
    """One place of the cabin: cushion and back of their own; the box under the seats carries it.  -> Bag"""
    p = A(p)
    yn = A([-1, -0.97, -0.86, -0.70, -0.52, -0.25, 0.25, 0.52, 0.70, 0.86, 0.97, 1.0])
    b = interior._cushion(p + [0, 0, base], w, L, yn, 1, "leather", "leather_crew_shell")
    return b.take(seat_back(p + [L - 0.02, 0, base + 0.065], 0.98 * w, back_h, 9.0))


def belt(p, s, w, back_h, base):
    """Three-point belt lying on an empty seat: from the outboard shoulder down to the inboard hip, and across the lap.  -> Bag"""
    from lib.interior import _strap
    x, y, z = p
    top, hip, out = [x + 0.625, y + s * 0.42 * w, z + base + back_h + 0.10], [x + 0.36, y - s * 0.40 * w, z + base + 0.14], [x + 0.36, y + s * 0.44 * w, z + base + 0.14]
    P1 = details.smooth_path([top, [x + 0.530, y + s * 0.26 * w, z + base + 0.80 * back_h], [x + 0.445, y - s * 0.04 * w, z + base + 0.42 * back_h], [x + 0.385, y - s * 0.30 * w, z + base + 0.21], hip], 5)
    P2 = details.smooth_path([hip, [x + 0.24, y - s * 0.10 * w, z + base + 0.148], [x + 0.24, y + s * 0.20 * w, z + base + 0.148], out], 5)
    return Bag([(_strap(P1, 0.045, (0.35, s * 0.8, 0.45)), "harness"), (_strap(P2, 0.045, (1.0, 0, 0), (0, 0, 1.0)), "harness"), (rbox(hip, (0.05, 0.035, 0.06), 0.008, None, 1), "steel_dark")])


def wall_belt(b, p, s, w, back_h, base, anchor):
    """Three-point belt lying on an empty seat: from its fitting on the cabin wall, anchor = (x, z), over the outboard shoulder down to the inboard hip, and across the lap.  -> Bag"""
    from lib.interior import _strap
    x, y, z = p
    xa, za = anchor
    top = A([xa, s * (float(b.side_y(xa, za)) - 0.034), za])
    hip, out = [x + 0.36, y - s * 0.40 * w, z + base + 0.14], [x + 0.36, y + s * 0.44 * w, z + base + 0.14]
    P1 = details.smooth_path([top, [x + 0.560, y + s * 0.36 * w, z + base + 0.90 * back_h], [x + 0.480, y + s * 0.16 * w, z + base + 0.66 * back_h], [x + 0.425, y - s * 0.08 * w, z + base + 0.40 * back_h], [x + 0.375, y - s * 0.30 * w, z + base + 0.21], hip], 5)
    P2 = details.smooth_path([hip, [x + 0.24, y - s * 0.10 * w, z + base + 0.148], [x + 0.24, y + s * 0.20 * w, z + base + 0.148], out], 5)
    fit = rbox(top + [0, s * 0.006, 0.010], (0.055, 0.022, 0.070), 0.007, None, 1)
    return Bag([(_strap(P1, 0.045, (0.35, s * 0.8, 0.45)), "harness"), (_strap(P2, 0.045, (1.0, 0, 0), (0, 0, 1.0)), "harness"), (rbox(hip, (0.05, 0.035, 0.06), 0.008, None, 1), "steel_dark"), (fit, "steel_dark")])


def instrument_pod(q, z):
    """The dark shell on the console: a pedestal that tapers upward, a wide face for the instruments and a domed brow that overhangs it toward the crew.  -> Bag"""
    x, y, top, wp, hp = F(q.pod)                                                             # x of the face, middle, top, width and height of the head
    foot, neck = F(q.pedestal)                                                               # widths of the pedestal at the floor console and below the head
    z0, zh = z + 0.11, top - hp
    ease = lambda u: np.clip(u, 0, 1) ** 2 * (3 - 2 * np.clip(u, 0, 1))
    zs = np.unique(np.r_[np.linspace(z0, zh - 0.02, grid_count(6, 4)), np.linspace(zh - 0.02, top - 0.09, grid_count(12, 7)), top - 0.09 * np.cos(np.linspace(0, 0.5 * np.pi, grid_count(11, 6)))])
    dome = np.sqrt(np.maximum(1 - (np.maximum(zs - (top - 0.09), 0) / 0.09) ** 2, 0.0))
    half = 0.5 * (foot + (neck - foot) * ease((zs - z0) / (zh - z0)) + (wp - neck) * ease((zs - zh + 0.06) / 0.14)) * np.maximum(dome, 0.02) ** 0.8
    front = x - 0.17 - 0.03 * ease((zs - zh) / 0.10) + 0.13 * (1 - dome)                     # the shell's nose, rounded over on top
    rear = x + 0.050 * ease((zs - (top - 0.075)) / 0.030)                                    # the brow
    rear = np.where(zs > top - 0.045, rear - 0.05 * (1 - dome) ** 2, rear)
    a = np.linspace(0, 2 * np.pi, grid_count(64, 36), endpoint=False)
    c, si = np.cos(a), np.sin(a)
    n = np.where(c > 0, 7.0, 2.6)                                                            # flat toward the crew, round toward the nose
    rr = (np.abs(c) ** n + np.abs(si) ** n) ** (-1 / n)
    G = A([np.stack([0.45 * f + 0.55 * g + np.where(c > 0, 0.45, 0.55) * (g - f) * c * rr, y + h * si * rr, np.full(len(a), zz)], 1) for zz, h, f, g in zip(zs, half, front, rear)])
    out = Bag([(surface(G, True, ("from", G.reshape(-1, 3).mean(0))), "leather_glareshield"), (fan(G[-1], (0, 0, 1.0)), "leather_glareshield")])
    zc = 0.5 * (zh + 0.02 + top - 0.075)
    out.add(rbox([x, y, zc], (0.012, 0.84 * wp, top - 0.095 - zh), 0.004, None, 1), "panel_dark")
    for yy, zz in ((yy, zz) for yy in (-0.115, 0.0, 0.115) for zz in (-0.043, 0.043)):
        p, r = A([x + 0.006, y + yy, zc + zz]), 0.037
        out.add(rev([(0.0, 1.10 * r), (0.004, 1.08 * r), (0.006, 1.02 * r), (0.003, r)], p, (1.0, 0, 0), 10), "black").add(rev([(0.0025, r), (0.0025, 0)], p, (1.0, 0, 0), 10), "screen")                    # ten corners: the packer works within 2.5 mm and makes a pentagon of a finer circle
    return out.add(rbox([x + 0.002, y, 0.5 * (z0 + zh) + 0.02], (0.012, 0.75 * neck, 0.8 * (zh - z0)), 0.005, None, 1), "panel_dark")                  # (not "screen": the app lights that one up as a display)


def rear_wall(lining, x, z0):
    """Bulkhead that closes the lining at its last station x: it takes the lining's own last ring as its edge, so the two cannot part and have the same corners.  -> Mesh"""
    q = np.vstack([m.V[np.abs(m.V[:, 0] - x) < 0.012] for m, mat in lining.meshes if mat == "lining"])
    q = np.unique(np.round(q, 6), axis=0)
    a = np.arctan2(q[:, 2] - 1.2, q[:, 1])                                                   # round the middle of the cabin
    V = q[np.argsort(a)]
    return fan(V, (-1.0, 0, 0))


def make_cabin(P, ctx, b, panes):
    q = P.interior
    z = float(q.floor)
    ck, st, lin = new_part("cockpit_interior"), new_part("cabin_seats", qty=4), new_part("cabin_lining")
    w, h, base = F(q.seat)
    for s in (-1, 1):
        for part, (x, y), back, at in ((ck, q.front, h, q.belts[0]), (st, q.rear, 0.96 * h, q.belts[1])):
            part.take(bench_seat((x, s * float(y), z), w, back, base, 0.47))
            part.take(wall_belt(b, (x, s * float(y), z), s, w, back, base, F(at)))
    # the console between the front seats with the instrument pod on it: its dark shell is what the windshield shows
    x0, x1, hw = F(q.console)
    ck.add(rbox([0.5 * (x0 + x1), 0, z + 0.07], (x1 - x0, 2 * hw, 0.16), 0.04, None, 2), "panel_dark")
    ck.take(instrument_pod(q, z))
    x, h = F(q.cyclic)
    ck.take(interior.cyclic((x, 0.0, z + 0.05), h=h, kind="T", span=0.72))
    for s in (-1, 1):
        ck.take(interior.collective((1.13, s * 0.05, z + 0.20), L=0.40, angle=12.0))
        for dy in (-0.09, 0.09):                                                             # pedals
            p = A([0.440, s * 0.27 + dy, z + 0.15])
            ck.add(rod(p, p + [-0.06, 0, -0.12], 0.008), "metal_dark").add(rbox(p, (0.020, 0.085, 0.075), 0.008, None, 1), "steel_dark")
    for xh, yh in ((1.330, 0.12), (2.100, -0.30)):
        ck.take(interior.headset_hook((xh, yh, float(b.top_z(xh, yh)) - 0.045)))
    wall_ = float(q.wall)
    lin.take(interior.cabin_lining(b, 0.24, wall_, z, offset=float(q.roof), openings=panes, step=0.05, around=72, grow=-0.007))
    lin.add(rear_wall(lin, wall_, z), "lining")
    # box under the seats, the pillar behind the front seats
    lin.add(rbox([0.98, 0, z + 0.12], (0.46, 1.02, 0.235), 0.02, None, 1), "lining").add(rbox([1.82, 0, z + 0.12], (0.54, 0.96, 0.235), 0.02, None, 1), "lining")
    return [ck, st, lin]


# ------------------------------------------------------------------------------------------------ fittings on the hull
def make_details(P, ctx, b, parts):
    by = {p.id: p for p in parts}
    fit = new_part("details_small", detail=True)
    x, z = F(P.lamps.nav)
    R = Bag().take(details.nav_lamp(*b.on_side(x, z, 1), "navR", r=0.017, h=0.020, teardrop=0.100, src="[obs] on the cabin side; [inf] place"))
    by["fuselage"].take(R.repainted(slot_upper="livery_side"), R.mirrored().repainted(slot_upper="livery_side"))
    x0, x1 = F(P.details.belly)
    for (p, n), h, tp, sw in ((b.on_belly(x0, 0.10), 0.095, 0.60, 18.0), (b.on_belly(x1, 0.0), 0.070, 0.55, 22.0)):
        fit.add(details.fin_plate(p - 0.035 * A([1.0, 0, 0]) - 0.004 * n, n, (1.0, 0, 0), h, 0.070, tp, sw, 0.10, n=12, round_tip=0.08), "antenna_white").add(details.mound(p, details.axes_of(n), 0.043, 0.011, 0.005, 2.3, 24, 4, 0.003), "antenna_white")
    fit.take(details.antenna_whip(*b.on_top(1.93, 0.10), L=0.17, rake=25.0, r=0.0022, material="black"))
    uv = details.drop(b, A([[0.0, 1.08]]), "front", -1)
    p, n = b.surf.P(uv)[0], b.surf.N(uv)[0]                                                  # the yaw string on the post
    notch = Outline.poly(P.lamps.notch, 0.004)      # dark gap above the lamps
    m = b.surf.grid(np.linspace(0.0015, 0.10, 30), np.linspace(0, 1, 121))
    g = b.metric(lambda R: np.maximum(notch.sdf(R[:, 1], R[:, 2]), R[:, 0] - 0.2))
    m = refine(b.surf, m, [(g, 0.008)], levels=4)
    m = b.finish(tidy(cut(b.surf, m, g)[0]), 0.0016)
    fit.add(m, "vent_dark").add(wall(m, 0.0040), "vent_dark")
    fit.add(tube([p + 0.004 * n, p + 0.006 * n + [0.010, 0.004, 0.045], p + 0.007 * n + [0.030, 0.010, 0.095]], 0.0013, 6, None), "blade_red")
    for s in (1, -1):
        p, n = b.on_side(2.36, 1.300, s)                                                     # static port
        fit.add(rev([(-0.002, 0.014), (0.0009, 0.014), (0.0014, 0.012), (0.0014, 0.0025), (0.0004, 0.0)], p, n, 24), "metal")
    return [fit]


# ------------------------------------------------------------------------------------------------ far shape
def make_far(P, ctx, b, B, panes):
    q, r_, body = P.tail, P.rotor, Bag([])
    U, Lw, H = P.__dict__["_fins"]
    rx = rake(P)
    m = coarse.far_body(b, 13, 20, x1=3.93)
    for q_, _ in m.meshes:                                                                   # the raked rear end
        f = np.clip((q_.V[:, 0] - 3.35) / (3.93 - 3.35), 0, 1)
        q_.V[:, 0] += f * (rx(q_.V[:, 1], q_.V[:, 2]) - 3.93)
    body.take(m, coarse.far_body(B, 5, 8, x0=2.72), glazing.far_panes(b, panes, step=0.35))
    (x0, z0), (x1, z1) = P.details.fairing_foot
    (x2, z2), (x3, z3) = P.details.fairing_top
    S = loft([((x0, 0, z0 - 0.05), (x1, 0, z1 - 0.05), P.details.fairing_t[0]), ((x2, 0, z2), (x3, 0, z3), P.details.fairing_t[1])], "livery_side")
    w = A([-1, -0.62, -0.25, 0, 0.25, 0.62, 1.0])
    body.take(coarse.far_surf(S, A([0.0, 1.0]), w)).add(planar_cap(S.P(np.stack([np.ones(6), w[:-1]], 1)), (0, 0, 1.0)), "livery_side")
    y = float(q.y_fin)
    body.take(coarse.far_plate(q.upper, 0.040, y=y), coarse.far_plate(q.lower, 0.040, y=y))
    (y0, xl0, c0), (y1, xl1, c1) = (F(v) for v in q.stab)
    zs = float(q.stab_z)
    body.add(plate([(xl0, y0), (xl0 + c0, y0), (xl1 + c1, y1), (xl1, y1)], (0, 0, zs), (1.0, 0, 0), (0, 1.0, 0), 0.046), "livery_plan")
    for m in ctx.swell.skins(7, 5):
        body.add(m, "livery_side")
    G = [(x, yy, z) for (x, z), yy in zip(q.guard, F(q.guard_y))]
    for a, c in zip(G[:-1], G[1:]):
        body.take(coarse.far_tube(a, c, 0.017, 4, "blade_red"))
    x, z = F(P.lamps.tail)
    body.take(coarse.far_tube((x - 0.04, y, z), (x + 0.10, y, z), 0.020, 4, "livery_side"))
    t = A(r_.tail_hub, float)
    body.add(box((t[0], 0.0, t[2]), (0.13, 0.16, 0.13)), "metal_dark")
    x = float(P.lamps.beacon)
    body.add(box((x, 0, float(B.z_top(x)) + 0.05), (0.045, 0.045, 0.10)), "blade_red")
    K = [(x, y - 0.04, z) for x, z in q.skid]
    for a, c in zip(K[:-1], K[1:]):
        body.take(coarse.far_tube(a, c, 0.0135, 3, "livery_side"))
    g = P.gear
    yt, r = 0.5 * float(g.track), float(g.tube)
    for s in (1, -1):
        a, c = F(g.flat)
        body.take(coarse.far_tube((a, s * yt, r + 0.006), (c + 0.8 * float(g.heel[0]), s * yt, r + 0.01), r, 4, "skid_black"), coarse.far_tube((a - float(g.toe[0]), s * yt, r + float(g.toe[1])), (a, s * yt, r + 0.006), 0.8 * r, 4, "skid_black"))
        for (xb, xt), zb in ((g.front, g.z_body[0]), (g.rear, g.z_body[1])):
            body.take(coarse.far_plate([(xb - 0.062, 0.07), (xb + 0.062, 0.07), (xt + 0.082, float(zb) + 0.02), (xt - 0.062, float(zb) + 0.02)], 0.054, y=s * float(g.y_body), cant=0.0).moved(shear(yt - float(g.y_body), 0.07, float(zb), s)))
    x, yy, z, r, L_ = F(P.power.tailpipe)
    body.take(coarse.far_tube((x - 0.05, yy, z), (x + L_, yy, z + 0.10 * L_), r, 5, "exhaust"))
    h = A(r_.hub, float)
    body.take(coarse.far_tube((h[0], 0, z2), (h[0], 0, h[2]), 0.07, 5, "metal_dark"), coarse.far_tube((h[0], 0, z2 + 0.050), (h[0], 0, z2 + 0.150), 0.105, 6, "black"))
    R = 0.5 * float(r_.dia)
    movers = [("rotor_main", Bag([(box(h + [0, 0, -0.030], (0.34, 0.28, 0.085)), "blade_grey"), (box(h + [0, 0, 0.055], (0.19, 0.19, 0.105)), "blade_grey")]))]
    for k, s in ((1, -1.0), (2, 1.0)):
        e = A([s, 0, 0])
        M = rotation_about(np.cross([0, 0, 1.0], e), np.radians(float(r_.droop)), h)
        movers.append((f"rblade_{k}", far_main_blade(h, e, 0.55, R, 0.254, 0.042, 6.0, "blade_yellow").take(Bag([(box(h + e * 0.37, (0.40, 0.13, 0.09)), "blade_grey")])).moved(M)))
    t = A(r_.tail_hub, float)
    a = np.radians(float(r_.tail_azimuth))
    d = A([np.sin(a), 0, np.cos(a)])
    movers.append(("rotor_tail", far_tail_rotor(t, d, float(r_.tail_chord), 0.5 * float(r_.tail_dia))))
    body.take(coarse.far_tube((t[0], t[1], t[2]), (t[0], 0.0, t[2]), 0.03, 4, "metal_dark"))
    return coarse.far_parts([body], movers)


def far_main_blade(h, e, x0, x1, c, t, pitch, material):
    """A main rotor blade as a prism of four sides (an edge-on look at a box is right, an oblique one too thick): from radius x0 to x1 along e, chord c about its quarter point, thickness t, pitch in deg.  -> Bag"""
    a = np.radians(pitch)
    l, z = np.cross([0, 0, 1.0], e), A([0, 0, 1.0])                                          # the leading edge goes round anticlockwise, seen from above
    l, z = np.cos(a) * l + np.sin(a) * z, np.cos(a) * z - np.sin(a) * l
    q = A([0.25 * c * l, 0.5 * t * z - 0.08 * c * l, -0.75 * c * l, -0.5 * t * z - 0.08 * c * l])
    P0, P1 = h + x0 * e + q, h + x1 * e + q
    m = Mesh.merge([surface(A([P0[[i, (i + 1) % 4]], P1[[i, (i + 1) % 4]]]), False, ("from", 0.25 * (P0.sum(0) + P1.sum(0)) / 2)) for i in range(4)] + [planar_cap(P0, -A(e)), planar_cap(P1, A(e))])
    return Bag([(m, material)])


def far_tail_rotor(t, d, c, R):
    """Two blades as boxes, each with its pitch axis 30 % behind its leading edge.  -> Bag"""
    w = A([d[2], 0, -d[0]])
    return Bag([(box(t + s * (0.5 * R * d - 0.20 * c * w), (c, 0.026, R), R=np.stack([w, [0, 1.0, 0], d], 1)), "blade_white") for s in (1, -1)])


def shear(dy, z0, z1, s):
    """4 x 4: moves the lower end (z0) outboard by dy, the upper end (z1) stays: a plate becomes a splayed leg."""
    M = np.eye(4)
    k = -s * dy / (z1 - z0)
    M[1, 2], M[1, 3] = k, -k * z1
    return M


def build(P, ctx):
    b, B, panes, parts = make_body(P, ctx)
    parts += make_boom(P, ctx, b, B) + make_mast(P, ctx, b, B) + make_rotor(P, ctx) + make_skids(P, ctx, b) + make_cabin(P, ctx, b, panes)
    parts += make_details(P, ctx, ctx.skin, parts)
    parts += make_far(P, ctx, b, B, panes)
    ctx.checks += verify.movers_clear(parts, P) + verify.interior_inside(parts, b, ctx.att) + verify.lining_closed(parts) + verify.pane_bulges(b, panes[0])
    return parts
