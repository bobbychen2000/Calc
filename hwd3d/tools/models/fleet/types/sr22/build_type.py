"""
Cirrus SR22: the calls that turn params.py into parts (package T2).  Composite airframe: smooth skins without rivets, one-piece windshield, doors that reach over the roof, cuffed wing, sprung legs.

  airframe in level axes: make_body, make_wing, make_tail, make_nose, make_interior, make_details, make_far    ->    ctx.att.pose()
  gear in parked axes: make_gear (the tyres stand on z = 0)
limb() and boss() are used by types/p28a too (type_module('sr22', 'build_type')).
"""
from __future__ import annotations
from copy import copy
from types import SimpleNamespace

import numpy as np
from scipy.interpolate import PchipInterpolator, RegularGridInterpolator

from lib import coarse, details, gear, glazing, interior, prop, tail, verify, wing
from lib.assemble import both, new_part, pivot
from lib.body import Body, cut, refine, wall
from lib.kernel import Airfoil, Bag, Mesh, Opening, Outline, fast, naca4c, planar_cap, revolve, soap_film
from lib.surf import Surf, unit
from lib.wing import law

A = np.array
AROUND = 132                     # points round the fuselage and the cowl: the same number, so that both skins meet vertex for vertex


def smooth01(u):
    u = np.clip(u, 0, 1)
    return u * u * (3 - 2 * u)


def split_small(part, small, materials):
    """Moves a part's meshes in these materials to a part marked `detail` (left out of L2, L3 and the shadow level)."""
    small.take(Bag([(m, mt) for m, mt in part.meshes if mt in materials]))
    part.meshes[:] = [(m, mt) for m, mt in part.meshes if mt not in materials]


# ------------------------------------------------------------------------------------------------ fuselage and glazing, level axes
class CowlBody(Body):
    """A Body whose upper sections swell over the engine inlets (cheeks) with a hollow between them and the ridge behind the spinner; both fade out toward the firewall.  Behind the crease at the
    windshield's base the upper section is the outer hull of two: the deck, which runs on from the cowl and sinks away, and the bubble of the cabin; they meet in a rounded valley."""

    def __init__(self, cheek, deck, bubble, crease, **kw):
        self.cheek, self.deck = [float(v) for v in cheek], [float(v) for v in deck]
        self.dome = getattr(self, "dome", None)
        T = A(bubble, float)
        self.bubble, self.crease = PchipInterpolator(T[:, 0], T[:, 1]), float(crease)
        super().__init__(**kw)

    def _hull(self, x, s, c, up, h, r):
        zd, nd, xa, xb, k = self.deck
        n = self.bubble(np.clip(x, self.bubble.x[0], self.bubble.x[-1]))
        with np.errstate(divide="ignore", under="ignore"):
            cabin = (s ** n + c ** n) ** (-1.0 / n)
            zc, z1 = (float(self.z_top(self.crease - v)) for v in (1e-6, 0.01))
            n0, slope = float(self.n_top(self.crease - 1e-6)), (zc - z1) / 0.01                         # the deck leaves the cowl with its exponent and its slope
            nd = n0 + (nd - n0) * smooth01((x - self.crease) / 0.15)
            zd = zc + (zd - zc) * (1 - np.exp(-np.maximum(x - self.crease, 0.0) * slope / max(zd - zc, 1e-4)))
            hd = np.maximum((zd - self.z_mw(x)) * (1 - 0.5 * smooth01((x - xa) / (xb - xa))) / h, 1e-3)
            cd = c / np.minimum(hd, 1.0)
            deck = self._domed(x, s, cd, (s ** nd + cd ** nd) ** (-1.0 / nd))
        k = np.maximum(k * smooth01((x - self.crease) / 0.15), 1e-5)
        q = np.maximum(k - np.abs(cabin - deck), 0.0) / k
        out = np.maximum(cabin, deck) + 0.25 * k * q * q * smooth01((np.degrees(np.arctan2(s, c)) - 4.0) / 12.0) * smooth01((86 - np.degrees(np.arctan2(s, c))) / 10.0)
        return np.where(up & (x > self.crease), out, r)

    def _domed(self, x, s, c, r):
        """The radius r of a section turned into that of a flat arch over upright sides: dome = (half axis of the arch in half breadths, sharpness of its joint with the sides, stations between which it takes
        over); None = as it is."""
        if self.dome is None:
            return r
        a, m, xa, xb = self.dome
        k = smooth01((x - xa) / (xb - xa))
        with np.errstate(divide="ignore", under="ignore"):
            return (1 - k) * r + k * (((s / a) ** 2 + c * c) ** (0.5 * m) + (1 - a ** -m) * s ** m) ** (-1.0 / m)

    def _rho(self, x, s, c, up, w, h):
        r = super()._rho(x, s, c, up, w, h)
        if self.dome is not None:
            r = np.where(up & (x <= self.crease), self._domed(x, s, c, r), r)
        if np.any(x > self.crease):
            r = self._hull(x, s, c, up, h, r)
        hi, a0, aw, lo, v0, vw, xa, xb = self.cheek
        k = 1 - smooth01((x - xa) / (xb - xa))
        if not np.any(k > 0):
            return r
        a = np.degrees(np.arctan2(s, c))
        bump = hi * np.exp(-((a - a0) / aw) ** 2) - lo * np.exp(-((a - v0) / vw) ** 2)
        return r * (1 + np.where(up, k * bump * smooth01((90 - a) / 30), 0.0))


def uv_of(b, P):
    """(x, t) of points on the skin of a Body (they are its section's own direction angles)."""
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    zm = b.z_mw(x)
    up = z >= zm
    h = np.maximum(np.where(up, b.z_top(x) - zm, zm - b.z_bot(x)), 1e-9)
    a = np.arctan2(np.abs(y) / np.maximum(b.half_w(x), 1e-9), np.abs(z - zm) / h)
    t = np.where(up, a, np.pi - a) / (2 * np.pi)
    return np.stack([x, np.where(y >= 0, t, 1 - t)], 1)


def with_uv(b, m):
    """A mesh that lies on the skin of a Body, with the skin's parameters; faces at the crown get end points of their own there, because the parameter jumps from 1 to 0."""
    uv, F = uv_of(b, m.V), m.F.copy()
    t = uv[F, 1]
    low = (np.ptp(t, axis=1) > 0.5)[:, None] & (t < 0.5)
    k, i = np.unique(F[low], return_inverse=True)
    F[low] = len(m.V) + i.ravel()
    return Mesh(np.vstack([m.V, m.V[k]]), F, np.vstack([m.N, m.N[k]]), np.vstack([uv, uv[k] + [0.0, 1.0]]))


def windshield(P, b):
    q = P.glazing
    return glazing.windshield(b, [glazing.limit_plan(q.ws_front, "aft"), glazing.limit_side([(2.5, q.ws_sill), (3.6, q.ws_sill)], "above"), glazing.limit_lean(*q.ws_post, "fwd"), glazing.limit_plan(q.ws_top, "fwd")], radii=q.ws_r, frame=q.ws_frame, reveal=0.025)


def cabin_panes(P, b):
    q = P.glazing
    return [*glazing.side_window(b, "door", q.door, 0, r=q.door_r, frame=q.frame, reveal=0.025, frame_material="gloss_black"), *glazing.side_window(b, "rear", q.rear, 0, r=q.rear_r, frame=q.frame, reveal=0.025, frame_material="gloss_black")]


def hinge_x(P, z):
    x, z0, d = (float(v) for v in P.tail.hinge)
    return x + (z - z0) / np.tan(np.radians(d))


def evened(m, radius, share):
    """Surface directions (for the light only, the shape stays) averaged over `radius` metres among those that differ by less than about 50 degrees: a bend tighter than the triangles would break the
    reflection up into teeth.  share (n,): 0 keeps a vertex as it is, 1 takes the mean.  -> Mesh"""
    from scipy.spatial import cKDTree
    k = np.nonzero(share > 0)[0]
    N = m.N.copy()
    for i, near in zip(k, cKDTree(m.V).query_ball_point(m.V[k], 2 * radius)):
        d2 = np.sum((m.V[near] - m.V[i]) ** 2, 1)
        w = np.exp(-2 * d2 / radius ** 2) * np.clip((m.N[near] @ m.N[i] - 0.4) / 0.3, 0, 1)
        N[i] = (1 - share[i]) * m.N[i] + share[i] * unit(w @ m.N[near])
    return Mesh(m.V, m.F, unit(N), m.UV)


def make_body(P, ctx):
    b = CowlBody(P.power.cheek, P.power.deck, P.power.bubble, P.body.creases["crown"][0], **P.body)
    ctx.body = b
    ws, win = windshield(P, b), cabin_panes(P, b)
    lip = float(P.tail.lip)
    end = ("end", lambda R: hinge_x(P, R[:, 2]) + lip - R[:, 0])                                        # the tail cone ends on a line beside the slanted hinge line of the rudder, as the skin of the fin above it does
    pocket = lambda R, grow=0.0: np.maximum.reduce([hinge_x(P, R[:, 2]) - 0.064 - R[:, 0], np.abs(R[:, 1]) - 0.060 - grow, 2.62 - R[:, 2]])        # the crown of the cone inside the fin: the round nose of the rudder's foot goes up through it
    cut_ = b.skin([ws, *win, ("top", pocket), end], x0=P.power.cowl_end, around=AROUND)
    fus = new_part("fuselage", info={"length": f"{P.details.length_level:.2f} m level [obs]"})
    fus.add(cut_["skin"], "livery_side")
    n = 64 if fast() else 120
    t, x = np.arange(n) / n, np.full(n, b.x1 - 0.01)
    for _ in range(20):
        x = np.minimum(hinge_x(P, b.section(x, t)[:, 2]) + lip, b.x1)
    d = np.radians(float(P.tail.hinge[2]))
    rim_, deep = b.section(x, t), b.section(x - 0.078, t)                                               # the shell is open behind for 8 cm: the round nose of the rudder's foot turns inside it
    m = 0.5 * (deep.max(0) + deep.min(0))
    deep = m + (deep - m) * [1.0, 0.95, 0.985]
    near = b.section(x - 0.015, t)                                                                      # 2.5 mm inside the skin from 15 mm on, so that it stays there in the coarser levels
    c = 0.5 * (near.max(0) + near.min(0))
    near = c + (near - c) * (1 - 0.0025 / np.maximum(0.5 * np.ptp(near, axis=0), 0.01) * [0, 1, 1])
    wall_ = details.surface(np.stack([np.vstack([q_, q_[:1]]) for q_ in (rim_, near, deep)]))
    wall_ = wall_ if np.sum(wall_.N * (m - wall_.V)) > 0 else wall_.flipped()
    mid = wall_.V[wall_.F].mean(1)
    wall_ = Mesh(wall_.V, wall_.F[np.maximum(np.abs(mid[:, 1]) - 0.064, 2.62 - mid[:, 2]) > 0], wall_.N)
    fus.add(wall_, "black").add(planar_cap(deep, (np.sin(d), 0.0, -np.cos(d))), "black")
    pane = Bag()
    for m, mt in glazing.glaze(b, ws, cut_["windshield"]).meshes:                                          # the valley between deck and dome turns under the black border
        pane.add(evened(m, 0.045, 1 - smooth01((m.V[:, 0] - 3.05) / 0.25)) if mt == "gloss_black" else m, mt)
    shield = new_part("windshield").take(pane)
    panes = new_part("cabin_windows").take(*(glazing.glaze(b, o, cut_[o.name]) for o in win))
    small = new_part("details_doors", detail=True).take(skin_lines(P, b))
    return b, [ws, *win], [fus, shield, panes, small]


def door_loop(P, b):
    """The door's outline as (x, t) of the starboard skin: a rounded polygon in the unrolled skin (station, girth from the crown), because the door runs from the sill up over the roof."""
    d = P.doors
    tt = np.linspace(0, 0.5, 400)

    def girth(x):
        S = b.section(np.full(400, x), tt)
        return np.r_[0, np.cumsum(np.linalg.norm(np.diff(S, axis=0), axis=1))]
    at = lambda x, t: (x, float(np.interp(t, tt, girth(x))))
    C = [at(x, float(b.t_of(x, z, 1))) for x, z in d.side_front] + [at(x, float(b._z_at(x, y, True)[1])) for x, y in d.top] + [at(x, float(b.t_of(x, z, 1))) for x, z in d.side_rear]
    p = Outline.poly(C, d.r).pts
    q = np.vstack([p, p[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    p = np.stack([np.interp(np.linspace(0, s[-1], 260)[:-1], s, q[:, i]) for i in (0, 1)], 1)
    uv = A([(x, np.interp(g, girth(x), tt)) for x, g in p])
    z = b.surf.P(uv)[:, 2]                                                                       # the sill is level: a straight line in the unrolled skin is not, quite
    low = min(float(v[1]) for v in (*d.side_front, *d.side_rear))
    k = z < low + 0.018                                                                          # it is drawn level; the round corners run into it without a kink
    u = np.maximum(z[k] - low, 0.0)
    uv[k, 1] = b.t_of(uv[k, 0], low + u * smooth01(u / 0.018), 1)
    return uv


def door_outline(P, b, step=0.02):
    """The door's outline as (x, t) of the starboard skin, drawn in the skin unrolled from the sill upward (station, girth above the sill): there the level sill is a straight line and the corners beside it
    are true arcs, a point every 5 degrees.  door_loop() measures the girth from the crown."""
    d = P.doors
    tt, sill = np.linspace(0, 0.5, 600), min(float(v[1]) for v in (*d.side_front, *d.side_rear))

    def girth(x):
        """Girth above the sill at the parameters tt."""
        S = b.section(np.full(600, x), tt)
        g = np.r_[0, np.cumsum(np.linalg.norm(np.diff(S, axis=0), axis=1))]
        return np.interp(float(b.t_of(x, sill, 1)), tt, g) - g
    at = lambda x, t: (x, float(np.interp(t, tt, girth(x))))
    C = [at(x, float(b.t_of(x, z, 1))) for x, z in d.side_front] + [at(x, float(b._z_at(x, y, True)[1])) for x, y in d.top] + [at(x, float(b.t_of(x, z, 1))) for x, z in d.side_rear]
    p = Outline.poly(C, d.r, 18).pts
    q = np.vstack([p, p[:1]])
    p = np.vstack([a + (c - a) * (np.arange(n) / n)[:, None] for a, c in zip(q[:-1], q[1:]) for n in [max(1, int(np.ceil(np.linalg.norm(c - a) / step)))]])
    return A([(x, np.interp(-g, -girth(x), tt)) for x, g in p])


def skin_lines(P, b):
    """Doors, hatches and covers: outline seams, hinges, handles.  No rivets: the shell is composite."""
    d, out = P.doors, Bag()
    loop = door_outline(P, b)
    for side in (1, -1):
        uv = loop if side > 0 else np.stack([loop[:, 0], 1 - loop[:, 1]], 1)
        out.take(details.seam(b, np.vstack([uv, uv[:1]]), w=0.0042, closed=True, own=True))
        for x, z in d.hinges:
            p, n = b.on_side(x, z, side)
            out.take(details.hinge_cover(p, n, size=(0.105, 0.034, 0.013)))
        out.take(details.handle(*b.on_side(*d.handle, side), size=(0.170, 0.046), kind="flush", material="black"))
        for dx, r in ((-0.062, 0.0070), (0.060, 0.0095)):                                       # the lock and the release button at the ends of the paddle
            p, n = b.on_side(d.handle[0] + dx, d.handle[1], side)
            out.add(details.rev([(0.0030, r), (0.0048, r), (0.0054, 0.85 * r), (0.0054, 0.35 * r), (0.0042, 0.30 * r), (0.0042, 0.0)], p, n, 20), "steel")
    out.take(details.outline_seam(b, Outline.poly(d.baggage, d.baggage_r), "side", -1, w=0.0042), details.handle(*b.on_side(*d.baggage_latch, -1), size=(0.045, 0.022), kind="ring"))
    out.take(*(details.hinge(*b.on_side(float(d.baggage[0][0]) + 0.004, z, -1), along=(0, 0, 1), size=(0.05, 0.010), material="livery_side") for z in (2.32, 2.58)))
    out.take(details.outline_seam(b, Outline.poly(d.chute, d.chute_r), "plan", 1, w=0.0042))
    return out


# ------------------------------------------------------------------------------------------------ wing
class TipPlanform(wing.Planform):
    """Planform whose outer end is a moulded tip: tip = (span where the leading edge begins to curve, m it runs aft, two exponents, span where the trailing edge turns aft, m, exponent, span where it
    begins to turn up, m, exponent)."""

    def __init__(self, stations, airfoils, tip):
        ya, back, p, q, yt, aft, r, yu, up, e = (float(v) for v in tip)
        end = float(stations[-1][0])
        rows = [tuple(float(v) for v in s) for s in stations]
        a, b_ = rows[-2], rows[-1]
        between = [tuple(a[i] + (y - a[0]) / (b_[0] - a[0]) * (b_[i] - a[i]) for i in range(5)) for y in a[0] + (b_[0] - a[0]) * A([0.15, 0.36, 0.50, 0.625, 0.725, 0.80, 0.86, 0.91, 0.945, 0.975])]        # grid lines
        super().__init__([(y, x, c, h, t) for y, x, c, h, t in rows[:-1] + between + rows[-1:]], airfoils)
        x0, c0, h0 = self.x_le, self.chord, self.h
        u = lambda s, k: np.clip((np.asarray(s, float) - k) / (end - k), 0.0, 1.0)
        le = lambda s: back * (1 - np.maximum(1 - u(s, ya) ** p, 0.0) ** q)
        self.x_le = lambda s: x0(s) + le(s)
        self.chord = lambda s: np.maximum(c0(s) - le(s) + aft * u(s, yt) ** r, 0.03)
        self.h = lambda s: h0(s) + up * u(s, yu) ** e

    def sparse(self):
        """The same planform with three of the tip's ten extra grid lines and no step at the cuff: for the far shape."""
        q, n = copy(self), len(self.rows)
        r = self.rows[[*range(n - 11), n - 9, n - 6, n - 3, n - 1]]
        q.rows = r[np.r_[np.diff(r[:, 0]) > 0.010, True]]
        return q


def sparse(W):
    """A Wing on TipPlanform.sparse(), for coarse.far_wing and far_flap."""
    q = copy(W)
    q.pf = W.pf.sparse()
    return q


def brackets(W, parts, spans, hinge_x, hinge_z):
    """Drop hinges of the flap: two flat plates a span, one on the wing (a part of its own) and one on the flap, joined by the bolt on the hinge line (chord share or law of the span, metres below the lower
    skin).  -> [Part details_tracks_R, details_flap_R]"""
    m = W._record(W.flap)
    fixed = new_part("details_tracks_R", detail=True, info={"carries": "flap_R"})
    flap = new_part("details_flap_R", parent="flap_R", detail=True)
    for y in (float(v) for v in spans):
        lo, xh = float(m["lo"](y)), float(hinge_x(y)) if callable(hinge_x) else float(hinge_x)
        fixed.take(wing.hinge_bracket(W, y, lo - 0.100, lo - 0.004, -float(hinge_z), xm=xh, bolt=False))
        flap.take(wing.hinge_bracket(W, y + 0.007, lo + 0.008, min(lo + 0.13, 0.97), -float(hinge_z), xm=xh))
    return [fixed, flap]


def two_sided(bay, t=6e-4):
    """The back wall of a lamp bay that runs round a swept tip is seen from behind in places: it gets a second face, and a dark collar goes in from the edge of the lens, so that no slit is left beside it."""
    bay.take(Bag([(Mesh(m.V - t * m.N, m.F, m.N).flipped(), mt) for m, mt in bay.meshes if mt == "gloss_black"]))
    collars = [wall(m, 0.014, hole=True) for m, mt in bay.meshes if mt == "lens"]
    return bay.take(Bag([(m, "gloss_black") for m in collars if m is not None]))


def lamp_tray(W, lens, lamps, wall_at):
    """Lamps behind the clear cover `lens` (the piece of the wing's own skin that was cut out) round the leading edge of a swept tip: a closed tray of bright metal that hangs on the rim of the
    cover itself, 2 to 3 cm behind it, so that cover, tray and skin share one edge; a wall across it at the span wall_at parts the position lamp from the row of white lamps.
      lamps   [(span, radius, colour, kind or None)]; each is a shallow bowl in a raised ring, a small bulb in it
    -> Bag"""
    from scipy.interpolate import LinearNDInterpolator
    film = soap_film(lens)
    q = 0.64 * (film.V - lens.V)
    tray = Mesh(lens.V + q, lens.F, lens.N)
    tray = Mesh(tray.V, tray.F, tray.compute_normals().N, lens.UV)
    n0 = np.sum(tray.N * lens.N)
    out = Bag([(tray if n0 > 0 else tray.flipped(), "metal")])
    back = LinearNDInterpolator(lens.UV, q)
    at = lambda s, w: W.surf.P(np.stack([s, w], 1)) + np.nan_to_num(back(np.stack([s, w], 1)))
    # ---- the wall between the two rooms: from the tray up to just under the cover
    w = np.linspace(-0.6, 0.6, 241)
    ok = np.isfinite(back(np.stack([np.full(241, wall_at), w], 1))[:, 0])
    w = np.linspace(w[ok].min() + 0.004, w[ok].max() - 0.004, 25)
    for sg in (1.0, -1.0):
        s = np.full(25, wall_at + 0.0006 * sg)
        foot, top = at(s, w), W.surf.P(np.stack([s, w], 1)) - 0.0008 * W.surf.N(np.stack([s, w], 1))
        out.add(details.surface(A([foot, top]), out=(0.0, sg, 0.0)), "metal")
    s = np.linspace(lens.UV[:, 0].min() + 0.03, lens.UV[:, 0].max() - 0.03, 200)                     # the front edge of the tray, evened out: the film slides a little along the span
    edge = at(s, np.zeros(200))
    k = np.polynomial.Polynomial.fit(edge[:, 1], edge[:, 0], 7), np.polynomial.Polynomial.fit(edge[:, 1], edge[:, 2], 7)
    front = lambda y: np.stack([k[0](y), y, k[1](y)], 1)
    for y, r, colour, kind in lamps:
        c = front(A([y]))[0]
        e = front(A([y - 0.01, y + 0.01]))
        along = unit((e[1] - e[0])[None])[0]
        n = A([-1.0, 0, 0]) + along[0] * along
        n = unit((unit(n[None])[0] + [-1.0, 0, 0])[None])[0]                                        # between straight ahead and square to the edge
        ring = [(-0.012, 1.34 * r), (0.0062, 1.34 * r), (0.0075, 1.24 * r), (0.0075, 1.14 * r)]
        out.add(details.rev(ring, c, n, 26), "metal_dark" if kind and kind.startswith("nav") else "chrome")
        out.add(details.rev([(0.0075, 1.14 * r), (0.0045, 0.95 * r), (0.0025, 0.62 * r), (0.0016, 0.0)], c, n, 26), "chrome")
        if kind and kind.startswith("nav"):                                                       # the coloured one: a dome that fills its ring
            a = np.linspace(0, np.pi / 2, 7)
            bulb = [(0.0030 + 0.95 * r * np.sin(v), r * np.cos(v)) for v in a]
        else:
            a = np.linspace(0, np.pi / 2, 5)
            bulb = [(0.0016 + 0.40 * r * np.sin(v), 0.60 * r * np.cos(v)) for v in a]
        out.add(details.rev(bulb, c, n, 18), {"white": "light_white", "green": "light_green"}[colour])
        if kind:
            out.lamp(kind, c + 0.016 * n, colour, "[obs] position and strobe lights in each wing tip; [inf] shape and place")
    return out


def step_walls(W, parts, a, b, y):
    """End walls of the fixed skin at the span y where the flap a gives way to the aileron b and neither cut-out holds the other (the flap reaches further forward below, the aileron above): the section of
    the wing ahead of each one's cove, seen through the other's."""
    s, own = W._section(y), next(p for p in parts if p.id == "wing_R")
    ma, mb = W._record(a), W._record(b)
    coves = [W._cove_curve(m)(s) for m in (ma, mb)]
    x0 = min(float(c[:, 0].min()) for c in coves) - 0.004
    for c, m, sg in ((coves[0], ma, 1.0), (coves[1], mb, -1.0)):
        xu, xl = np.linspace(float(m["up"](y)), x0, 14), np.linspace(x0, float(m["lo"](y)), 14)
        P = np.vstack([c, np.stack([xu, s.airfoil.upper(xu)], 1)[1:], np.stack([xl, s.airfoil.lower(xl)], 1)[:-1]])
        own.add(planar_cap(W._pt(y - 4e-4 * sg, P), sg * W.e_span), "livery_plan")                      # 0.4 mm inside: on the edge of the skin itself the packer would sew it on, folded


def _merged(m, tol):
    """Vertex -> representative: the first vertex within `tol` (m) that stands for itself, as the packer's weld joins them."""
    from scipy.spatial import cKDTree
    q = cKDTree(m.V).query_pairs(tol, output_type="ndarray")
    k = np.arange(m.nv)
    for i, j in q[np.lexsort((q[:, 0], q[:, 1]))]:                                                      # q[:, 0] < q[:, 1]
        if k[j] == j and k[i] == i:
            k[j] = i
    return k


def _folds(T):
    """T = corners of the triangles after the weld -> (triangles beside an edge that two of them run through in the same direction, those that the weld has left without area)."""
    flat = (T[:, 0] == T[:, 1]) | (T[:, 1] == T[:, 2]) | (T[:, 2] == T[:, 0])
    f = np.nonzero(~flat)[0]
    E = np.concatenate([T[f][:, [i, (i + 1) % 3]] for i in range(3)])
    _, g, n = np.unique(E, axis=0, return_inverse=True, return_counts=True)
    return np.unique(np.tile(f, 3)[n[g.ravel()] > 1]), np.nonzero(flat)[0]


def unpinched(parts, tol=3.2e-4, weld=1.2e-4, thin=6e-4):
    """The outermost ring of a rounded tip and the thin end of a gap that runs into it: where two skins have come together within `tol` (m) they are joined, triangles that then lie back to back are taken
    out, and slivers (lower than `thin`) that the packer's weld would leave folded as well.  -> parts"""
    for p in parts:
        if p.lod == "L3" or p.group == "Interior":
            continue
        for mt in sorted({mt for _, mt in p.meshes}):
            if mt == "seam" or mt.startswith("rivet"):
                continue
            i = next(i for i, q in enumerate(p.meshes) if q[1] == mt)                                   # all of a part's skins in one material: the packer welds them as one, too
            m = Mesh.merge([Mesh(q.V, q.F, q.N) for q, a in p.meshes if a == mt])
            if not any(map(len, _folds(_merged(m, weld)[m.F]))):
                continue
            p.meshes[:] = [q for n, q in enumerate(p.meshes) if q[1] != mt or n == i]
            k, V, F = _merged(m, tol), m.V.copy(), m.F
            away = np.zeros(m.nv, bool)                                                                 # joined with a vertex of the other skin: its normal points the other way
            j = np.nonzero(k != np.arange(m.nv))[0]
            away[j] = np.sum(m.N[j] * m.N[k[j]], axis=1) < -0.2
            away[k[j[away[j]]]] = True
            on = away | away[k]
            V[on] = V[k[on]]
            T = np.where(on, k, np.arange(m.nv))[F]
            ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])
            r = np.argmin(T, 1)
            T = np.stack([T[np.arange(len(T)), (r + c) % 3] for c in range(3)], 1)                      # smallest corner first, the turn kept
            turn = T[:, 1] < T[:, 2]
            _, g = np.unique(np.stack([T[:, 0], T[:, 1:].min(1), T[:, 1:].max(1)], 1), axis=0, return_inverse=True)
            g = g.ravel()
            pair = (np.bincount(g, turn & ok) > 0) & (np.bincount(g, ~turn & ok) > 0)
            F = F[ok & ~pair[g]]
            for _ in range(12):
                bad, flat = _folds(_merged(Mesh(V, F, m.N), weld)[F])
                e = V[F[bad]]
                side = np.stack([np.linalg.norm(e[:, (c + 1) % 3] - e[:, c], axis=1) for c in range(3)], 1).max(1)
                low = np.linalg.norm(np.cross(e[:, 1] - e[:, 0], e[:, 2] - e[:, 0]), axis=1) / np.maximum(side, 1e-12)
                bad = np.union1d(bad[low < thin], flat)
                if not len(bad):
                    break
                F = np.delete(F, bad, axis=0)
            p.meshes[i] = (Mesh(V, F, m.N), mt)
    return parts


def level_length(parts, want, tol, source):
    """Length of the level airframe (parts in level axes) without wicks and loose fittings against the printed one: the frame of the file is measured as the aeroplane stands."""
    x = np.concatenate([m.V[:, 0] for p in parts if p.lod != "L3" and not p.detail for m, mt in p.meshes if mt != "strip_grey"])
    return verify.row("length of the level airframe", want, float(np.ptp(x)), tol, "m", source)


def make_wing(P, ctx, b):
    q = P.wing
    m, p, *t = (float(v) for v in q.section)
    d, xd = (float(v) for v in q.droop)
    af = [naca4c(m, p, v) for v in t]

    def cuffed(a):                                                                               # the same section with its nose bent down
        return Airfoil(a.name + " cuffed", a._t, lambda x: a._c(x) - d * (1 - np.clip(np.asarray(x, float) / xd, 0, 1)) ** 2)
    st = q.stations
    pf = TipPlanform(st, [(st[1][0], af[0]), (st[2][0], af[1]), (st[3][0], cuffed(af[2])), (st[4][0], cuffed(af[3])), *((y, naca4c(m, p, float(v))) for y, v in q.tip_t)], q.tip)
    W = wing.Wing(pf, body=b)
    W.flap = W.slotted_flap(*q.y_flap, x_lo=q.flap_lo, x_lip=q.flap_lip, max=q.flap_max, settings=q.flap_settings, hinge=q.flap_hinge, gap=float(q.gap[0]))
    W.aileron = W.plain(*q.y_aileron, q.xh_aileron, "aileron", q.aileron_range, gap=float(q.gap[1]))
    W.tip("round", length=0.009)
    y0, y1, u0, l0, u1, l1 = (float(v) for v in q.tip_lens)                                    # one long clear lens round the leading edge of the tip: a row of white lamps inboard, the position lamp and the strobe outboard
    la, (rw, rn, rs) = [float(v) for v in q.tip_lamps], (float(v) for v in q.tip_r)
    W._holes.append((Opening("tip_lens", W._band(y0, y1, (u0, u1), (l0, l1), 0.018), 0.012), "lens", 0.0))          # the cover is the very piece of skin that is cut out
    W.root_fairing([tuple(r) for r in q.root], [tuple(r) for r in q.root_height], tail=float(q.root_tail))
    for y0, y1, u, l_ in (q.ice_in, q.ice_out):
        W.boots(y0, y1, u, l_, material="titanium", r=0.012)
    W.take(W.seams(ribs=(float(q.joint),), spars=()))
    ctx.root = [(float(st[1][1]), float(st[1][3]) + 0.12), (float(st[1][1] + st[1][2]), float(st[1][3]) + 0.06)]
    own = W.build()
    lens = next(m for m, mt in own[0].meshes if mt == "lens")
    own[0].take(lamp_tray(W, lens, [(y, rw, "white", None) for y in la[:-2]] + [(la[-2], rn, "green", "navR"), (la[-1], rs, "white", "strobeR")], float(q.tip_wall)))
    step_walls(W, own, W.flap, W.aileron, float(q.y_aileron[0]))
    return W, both(own + brackets(W, own, q.flap_tracks, *q.flap_hinge))


# ------------------------------------------------------------------------------------------------ tail
def dorsal_grown(b, F, line, thin, foot, into):
    """Dorsal fin moulded in one with the fin.  Its top edge `line` leaves the crown tangentially and runs into the fin's leading edge; at every height its side is the nose of the fin's own section, drawn out
    forward to that edge: half thickness t(share of the chord reached by u ** k), u from the edge (0) to the share `into` of the chord (1), k = drawn-out length over the true one, so that both skins meet there
    with one slope.  In front, where the fin is far, a blade of the half thickness `thin` (m) remains; foot = radius of the flare onto the crown (m), in front and at the fin.  -> Part dorsal"""
    from lib.body import SmoothLine
    L = A(line, float)
    xa, xb = float(L[0, 0]), float(L[-1, 0])
    ridge = SmoothLine(L, xa, xb, ("open", "open"), tol=0.002)
    le = lambda z: np.asarray(F.pf.point(np.clip(z, F.pf.s0, F.pf.s1), 0.0, 0.0), float)[..., 0]
    chord = lambda z: np.asarray(F.pf.chord(np.clip(z, F.pf.s0, F.pf.s1)), float)
    xs = np.linspace(xa, xb, 1500)
    zr = ridge(xs)
    i0 = int(np.nonzero(np.gradient(zr, xs) < np.tan(np.radians(20.0)))[0].max()) + 1                 # from the point where the edge rises by 20 degrees on, the drawn-out sections begin on it, below that on its tangent
    zs = np.linspace(2.55, float(zr[-1]), 500)
    front = np.where(zs >= zr[i0], np.interp(zs, zr[i0:], xs[i0:]), xs[i0] - (zr[i0] - zs) / np.tan(np.radians(20.0)))
    x_end = float(le(np.max(zs)) + into * chord(np.max(zs)))
    smooth_le = lambda x: np.interp(x, le(zs), zs)

    zt_, xt_ = np.linspace(F.pf.s0, F.pf.s1, 25), np.linspace(0, 1, 400)
    share = RegularGridInterpolator((zt_, xt_), A([F.pf.airfoil(a)._t(xt_ ** 2) for a in zt_]))          # half thickness over the chord at (height, root of the chord share)

    def side(x, z):
        """Half thickness at (x, z) and the share u."""
        z = np.asarray(z, float)
        x0, xl, c = np.interp(z, zs, front), le(z), chord(z)
        x0 = np.minimum(x0, xl)
        long_ = xl + into * c - x0
        u, k = np.clip((x - x0) / long_, 0, None), long_ / (into * c)
        v = np.where(u < 1, np.clip(u, 1e-9, 1) ** k, 1 + (u - 1) * k)
        t = share(np.stack([np.clip(z, zt_[0], zt_[-1]), np.sqrt(np.clip(into * v, 0, 1))], -1)) * c
        tuck = 0.0010 * smooth01((k - 1.0) / 0.06) - 0.0020 * (1 - smooth01((k - 1.0) / 0.06))                  # a millimetre outside the fin up to its border: two skins that cross at a flat angle show a ragged line
        return np.maximum(t + tuck * smooth01(u / 0.05), 0.0), u

    def fn(uv):
        x, v = np.clip(uv[:, 0], xa, x_end), np.clip(uv[:, 1], -1, 1)
        zc = b.z_top(x)
        zt = np.maximum(np.where(x < xb, ridge(np.minimum(x, xb)), smooth_le(np.minimum(x, le(zs[-1])))), zc + 2e-4)
        H, a = zt - zc, np.abs(v)
        q = smooth01((x - xa) / (xb - xa))
        r = np.minimum((1 - q) * float(foot[0]) + q * float(foot[1]), 0.55 * H + 0.002)
        t0 = np.minimum(thin * (1 - smooth01((x - xb + 0.30) / 0.22)), 0.5 * H) + 1e-6                # the blade is gone before the edge meets the fin's own nose
        high = smooth01((x - xa) / (0.45 * (xb - xa)))
        zw = np.minimum(zc + (1 + 1.2 * high) * r, zt - 0.40 * H)                                               # the flare is higher than wide: the narrow hull falls away steeply beside it
        cap = lambda z: t0 * np.sqrt(np.clip(1 - np.clip(1 - (zt - z) / np.minimum(0.030, 0.4 * H), 0, 1) ** 2, 0, 1))
        half = lambda z: (cap(z) ** 4 + side(x, z)[0] ** 4) ** 0.25
        t, e = half(zw), 2e-3
        dt = np.clip((half(zw + e) - half(zw - e)) / (2 * e), -1.0, 0.0)
        wide, most = t + 1.6 * r, 0.92 * b.half_w(x)                                                   # the foot comes smoothly to the limit the narrow hull sets
        yf = 0.5 * (wide + most - np.sqrt((wide - most) ** 2 + (0.6 * most * high) ** 2 * 0.25))
        yf = np.maximum(yf, t)
        zf = b.top_z(x, yf)
        u = np.clip((1 - a) / 0.45, 0, 1)
        sl = (b.top_z(x, yf + e) - b.top_z(x, np.maximum(yf - e, 0))) / (2 * e)
        l0, l1 = 0.45 * (yf - t), (0.60 - 0.15 * high) * np.maximum(zw - zf, 0)
        w = 1 - u
        y1 = w ** 3 * yf + 3 * w * w * u * (yf - l0) + 3 * w * u * u * (t - l1 * dt) + u ** 3 * t
        z1 = w ** 3 * zf + 3 * w * w * u * (zf - l0 * sl) + 3 * w * u * u * (zw - l1) + u ** 3 * zw
        hull, soft = b.top_z(x, np.clip(y1, 0, 0.985 * b.half_w(x))), np.minimum(0.030, 0.4 * H) * smooth01(u / 0.5) * smooth01((1 - u) / 0.4)       # on the narrow end of the hull the flare would cut through its shoulder: it stays outside
        z1 = np.where(u > 0, 0.5 * (z1 + hull + np.sqrt((z1 - hull) ** 2 + soft ** 2)), z1)
        g = np.clip(a / 0.55, 0, 1)
        z2 = zt - (zt - zw) * g ** 2
        y2 = half(z2)
        y = np.where(a > 0.55, y1, y2)
        return np.stack([x, np.where(v >= 0, y, -y), np.where(a > 0.55, z1, z2)], 1)
    S = Surf(fn, du=1e-3, dv=1e-3, ulim=(xa, x_end), vlim=(-1, 1))
    if S.N(A([[0.5 * (xa + xb), 0.2]]))[0, 1] < 0:
        S.sign = -1.0
    n = 24 if fast() else 64
    xs_ = xa + (x_end - xa) * np.linspace(0, 1, n) ** 0.85
    m = S.grid(xs_, np.linspace(-1, 1, 37 if fast() else 73))
    g = lambda P_, uv: (0.985 - side(P_[:, 0], P_[:, 2])[1]) * into
    m = refine(S, m, [(g, 0.012)], levels=4)
    _, m = cut(S, m, g)
    x, z, u = m.V[:, 0], m.V[:, 2], side(m.V[:, 0], m.V[:, 2])[1]
    xl, d = le(z), into * chord(z)
    k = (xl + d - np.minimum(np.interp(z, zs, front), xl)) / d
    m = evened(m, 0.060, smooth01(np.clip(np.minimum.reduce([(1 - np.abs(m.UV[:, 1])) / 0.12, (0.90 - u) / 0.40, (k - 1.1) / 0.4]), 0, 1)))

    def fin_y(x, z):
        return share(np.stack([np.clip(z, zt_[0], zt_[-1]), np.sqrt(np.clip((x - le(z)) / chord(z), 0, 1))], -1)) * chord(z)
    e = 1e-3                                                                                       # towards its border it takes the directions of the fin's own skin: the light runs through
    flat = unit(np.stack([-(fin_y(x + e, z) - fin_y(x - e, z)) / (2 * e), np.ones(len(x)), -(fin_y(x, z + e) - fin_y(x, z - e)) / (2 * e)], 1)) * np.stack([np.ones(len(x)), np.sign(m.V[:, 1]), np.ones(len(x))], 1)
    u0 = 1 - 0.7 / k
    w = smooth01(np.clip((u - u0) / (0.9 - u0), 0, 1)) * smooth01(np.clip((x - xl) / (0.10 * d) - 0.2, 0, 1)) * (np.abs(m.V[:, 1]) > 0.002)
    w = np.where(np.sum(flat * m.N, 1) > 0.8, w, 0.0)[:, None]
    p = new_part("dorsal").add(Mesh(m.V, m.F, unit((1 - w) * m.N + w * flat), m.UV), "livery_side")
    p.surf = S
    return p


def cone_half(P, b, z):
    """Half breadth of the tail cone at the line on which it ends, at the heights z (0 below its keel)."""
    z = np.asarray(z, float)
    x = np.minimum(hinge_x(P, z) + float(P.tail.lip), b.x1)
    zq = np.clip(z, b.z_bot(x) + 1e-4, b.z_mw(x))
    return np.where(z > b.z_bot(x), b.side_y(x, zq), 0.0)


def slimmed(bag, half, hinge):
    """The foot of a rudder made to turn in the open end of the tail cone: at every height no thicker than the cone ahead of it, half(z), so the two run on flush, and in front of the hinge line hinge(z)
    a half circle about that line, which keeps its place however far the rudder turns."""
    out = Bag()
    for m, mt in bag.meshes:
        V = m.V.copy()
        zs, k = np.unique(np.round(V[:, 2], 6), return_inverse=True)
        k = k.ravel()
        wide, front = np.zeros(len(zs)), np.zeros(len(zs))
        np.maximum.at(wide, k, np.abs(V[:, 1]))
        dx = V[:, 0] - hinge(V[:, 2])
        np.maximum.at(front, k, -dx)
        r = np.minimum(np.maximum(half(zs), 0.0), wide)
        V[:, 1] *= (r / np.maximum(wide, 1e-6))[k]
        ahead = dx < 0
        dx = np.where(ahead, dx * np.minimum(1.0, r / np.maximum(front, 1e-6))[k], dx)
        V[:, 0] = hinge(V[:, 2]) + dx
        V[:, 1] = np.where(ahead, np.sign(V[:, 1]) * np.minimum(np.abs(V[:, 1]), np.sqrt(np.maximum(r[k] ** 2 - dx ** 2, 0.0))), V[:, 1])
        n = Mesh(V, m.F, m.N).compute_normals()
        out.add(Mesh(V, m.F, np.where(np.abs(m.N[:, 2:]) > 0.999, m.N, n.N)), mt)
    return out


def make_tail(P, ctx, b):
    q = P.tail
    slim = [(c, r, r) for c, r in ((0.0, 0.012), (0.10, 0.020), (0.22, 0.035), (0.40, 0.060), (1.0, 0.060))]                                  # in front the fillet of the fin stays inside that of the dorsal fin
    F = tail.fin(wing.Planform(q.fin, [(float(q.fin[0][0]), naca4c(0, 0, float(q.t_fin[0]))), (float(q.fin[-1][0]), naca4c(0, 0, float(q.t_fin[1])))], axis="z"), body=b,
                 tip_kw=dict(length=float(q.fin_tip[0]), rake=float(q.fin_tip[1]), te=float(q.fin_tip[2])), fairing=dict(foot=slim, height=slim))
    F.plain(*q.z_rudder, q.xh_rudder, "rudder", q.rudder_range, horn=dict(zip(("s", "x"), q.horn_rudder)), with_tip=False, root_open=True)
    rud = F.parts[-1]
    F._late.append(lambda: rud.take(slimmed(tail._foot(F, float(q.z_rudder[0]), F._straight(tuple(q.xh_rudder), *q.z_rudder), Outline.poly(q.foot, q.foot_r).pts, 0.006), lambda z: cone_half(P, b, z - 0.008) - 0.002, lambda z: hinge_x(P, z))))
    naca = naca4c(0, 0, float(q.t_stab))
    H = tail.stabiliser(wing.Planform(q.stab, [(0, naca)]), body=b, tip_kw=dict(length=float(q.stab_tip[0]), rake=float(q.stab_tip[1])), fairing=dict(foot=float(q.root[0]), height=float(q.root[1])))
    el = tail.elevator(H, *q.y_elevator, tuple(q.xh_elevator), q.elevator_range, horn=dict(zip(("s", "x"), q.horn_elevator)), inner=q.elevator_inner)
    H.boots(*(float(v) for v in q.ice_stab), material="titanium", r=0.010)
    F.boots(*(float(v) for v in q.ice_fin), material="titanium", r=0.010)
    F.take(F.seams(ribs=(float(q.fin[-1][0]) - 0.003,), spars=()))
    H.take(H.seams(ribs=(float(q.stab[-1][0]) - 0.003,), spars=()))
    dors = dorsal_grown(b, F, q.dorsal, float(q.dorsal_half), q.dorsal_foot, float(q.dorsal_into))
    return F.build() + H.build()[:1] + el + [dors], F, H


# ------------------------------------------------------------------------------------------------ cowl, propeller
def blister(P, b, side):
    """Bulge under the cowl over the end of an exhaust: a height field on the skin that grows aft and ends in an open, dark mouth.  -> Bag"""
    x0, xt, xl, yc, half, H = (float(v) for v in P.power.blister)

    def fn(uv):
        u, v = np.clip(uv[:, 0], 0, 1), np.clip(uv[:, 1], -1, 1)
        q = (0.5 + 0.5 * np.cos(np.pi * v)) ** 0.80
        f = u * u * (2.3 - 1.3 * u)
        x = x0 + u * (xt - (xt - xl) * q - x0)
        y = yc + v * half * (0.55 + 0.45 * smooth01(1.4 * u))
        d = H * f * q - 0.0012
        return np.stack([x, side * y, b.bot_z(x, y) - d], 1)
    S = Surf(fn, ulim=(0, 1), vlim=(-1, 1), du=1e-3, dv=1e-3)
    if S.N(A([[0.8, 0.0]]))[0, 2] > 0:
        S.sign = -1.0
    n = 15 if fast() else 27
    v = np.linspace(-1, 1, n)
    m = S.grid(np.linspace(0, 1, 12 if fast() else 22), v)
    out = Bag([(m, "livery_side")])
    lip = S.P(np.stack([np.ones(n), v], 1))
    skin = lip.copy()
    skin[:, 2] = b.bot_z(lip[:, 0], np.abs(lip[:, 1])) + 0.004
    # the inside of the lip, which follows the bulge forward, and a dark wall behind it
    k = 0.0035 * unit(skin - lip + [0, 0, 1e-6])
    deep = [S.P(np.stack([np.full(n, u), v], 1)) for u in (0.93, 0.86, 0.79)]
    inner = details.surface(A([lip, lip + k, *(q + (0.004 + 0.002 * i) * unit(np.maximum(skin - lip, 0) + [0, 0, 1e-6]) for i, q in enumerate(deep))]))
    c = 0.5 * (lip + skin).mean(0) + 0.5 * skin.mean(0)
    f = np.sum(inner.N * (c - inner.V), 1).mean()
    out.add(inner if f > 0 else inner.flipped(), "inlet_dark")
    top = deep[2].copy()
    top[:, 2] = b.bot_z(top[:, 0], np.abs(top[:, 1])) + 0.004
    back = details.surface(A([deep[2], top + [0, 0, 0.004]]) + [0.006, 0, 0.006])                           # 6 mm inside the skin, so that it stays there in the coarser levels
    return out.add(back if back.N[:, 0].mean() > 0 else back.flipped(), "inlet_dark")


def cowl_joints(P, b, inlet, belly=False):
    """Joint of the two halves of the cowl from the inlets to the firewall, the firewall joint, stepped aft along the belly, and their fasteners.  -> Bag"""
    q, out = P.power, Bag()
    hub, zs = A(q.hub, float), float(q.split_z)
    S, xj, _ = prop._bowl(b, float(q.bowl), float(q.spinner[0]) + 0.007, float(hub[0]) + float(q.spinner[2]) + 0.012, float(hub[2]), None)
    (x0, z0), (x1, z1) = ((float(v) for v in r) for r in q.cowl_back)
    y_in = float(inlet.hi[0]) + 0.021
    P_, N_ = [], []
    for sg in (1, -1):
        x = np.linspace(xj, x0, 50)
        out.take(details.seam(b, np.stack([x, b.t_of(x, np.full(50, zs), sg)], 1)))
        k, tt = np.linspace(0, 1, 60), np.linspace(0.05, 0.45, 300) if sg > 0 else 1 - np.linspace(0.05, 0.45, 300)
        t = []
        for v in k:
            z = S.P(np.stack([np.full(300, v), tt], 1))[:, 2]
            t.append(np.interp(-zs, -z, tt))
        uv = np.stack([k, t], 1)
        out.take(details.seam(S, uv[np.abs(S.P(uv)[:, 1]) > y_in]))
        z = np.linspace(z0, z1, 24)
        out.take(details.seam(b, np.stack([x0 + (z0 - z) / (z0 - z1) * (x1 - x0), b.t_of(x0 + (z0 - z) / (z0 - z1) * (x1 - x0), z, sg)], 1)))
        xf = np.arange(xj + 0.05, x0 - 0.04, 0.155)
        for a, n in (b.on_side(xf, np.full(len(xf), zs + 0.017), sg),):
            P_.append(a)
            N_.append(n)
    if belly:                                                                                      # and across the belly, behind the outlet, from side to side
        t2 = float(b.t_of(x1, z1, 1))
        out.take(details.seam(b, np.stack([np.full(40, x1), np.linspace(t2, 1 - t2, 40)], 1)))
    t1 = float(b.t_of(x0, z0, 1))
    t = np.linspace(-t1, t1, 160)
    out.take(details.seam(b, np.stack([np.full(160, x0), np.mod(t, 1.0)], 1)[80:]), details.seam(b, np.stack([np.full(80, x0), 1 - np.linspace(0, t1, 80)], 1)))
    t = np.r_[np.linspace(0.02, t1 - 0.02, 7), 1 - np.linspace(0.02, t1 - 0.02, 7)]
    uv = np.stack([np.full(len(t), x0 - 0.018), t], 1)
    return out.take(details.screws(np.vstack([*P_, b.surf.P(uv)]), np.vstack([*N_, b.surf.N(uv)]), 0.0042))


def blade_wells(n, R, L, back, nose, blade_r, deep=0.40):
    """Dark tubes under the cut-outs of prop.spinner(R, L, n, back=, nose=, blade_r=), from 8 mm under its skin down to the hub: nobody looks past the blade into the hollow spinner.  -> Bag"""
    a, b, out = 1.0 + nose ** 0.6, 1.0 + nose ** 0.75, Bag()
    v = np.linspace(0, 2 * np.pi, 37)
    r = blade_r + 0.0006
    x, y = r * np.cos(v), r * np.sin(v)
    skin = R * (1 - (1 - np.clip((L - back - x) / L, 0, 1)) ** a) ** (1 / b)
    ring = np.stack([x, y, np.sqrt(skin ** 2 - y ** 2) - 0.008], 1)
    tube = details.surface(A([ring, np.stack([x, y, np.full(37, deep * R)], 1)]))
    tube = tube if np.sum(tube.N[:, :2] * tube.V[:, :2]) < 0 else tube.flipped()
    for q in 2 * np.pi * np.arange(n) / n:
        c, s_ = np.cos(q), np.sin(q)
        out.add(tube.transformed(A([[1, 0, 0, 0], [0, c, -s_, 0], [0, s_, c, 0], [0, 0, 0, 1.0]])), "black")
    return out


def make_nose(P, ctx, b):
    q = P.power
    hub, n, R = A(q.hub, float), int(q.blades), 0.5 * float(q.dia)
    Rs, Ls, back = (float(v) for v in q.spinner)
    yc, zc, hy, hz = (float(v) for v in q.inlet)
    a = np.linspace(0, 2 * np.pi, 64, endpoint=False)
    inlet = [Outline(np.stack([s * yc + hy * np.cos(a), zc + hz * np.sin(a)], 1)) for s in (-1, 1)]
    cowl = prop.cowling(b, inlets=inlet, bowl=float(q.bowl), spinner_r=Rs + 0.007, spinner_x=float(hub[0]) + back + 0.012, spinner_z=float(hub[2]), split_z=float(q.split_z), x_back=float(q.cowl_end), step=0.05, around=AROUND, fasteners=False, lip=0.020)
    c = cowl[0]
    c.meshes[:] = [(m, mt) for m, mt in c.meshes if mt != "seam"]                               # the library's joint of a nose bowl: this cowl is split along the propeller axis only
    c.take(cowl_joints(P, b, inlet[1], belly=True))
    # ---- landing light behind a clear cover in the chin
    o = Outline.poly(q.lens, q.lens_r)
    g = b.surf.metric(lambda R_: np.where(R_[:, 0] < 2.3, o.sdf(R_[:, 1], R_[:, 2]), 1.0))
    m, mt = c.meshes[0]
    m = refine(b.surf, with_uv(b, m), [(g, 0.012)], levels=4)
    piece, m = cut(b.surf, m, g)
    c.meshes[0] = (Mesh(m.V, m.F, m.N), mt)
    P0, N0 = b.on_belly(float(np.mean(piece.V[:, 0])), 0.0)
    dy, dz, r_led, half = (float(v) for v in q.leds)                                              # two upright panels of eight small lamps each behind the cover, shining ahead
    c0 = P0 + [0.035, 0.0, 0.024]
    own = [c0 + [0.0, s * (half + 0.5 * dy), 0.5 * dz] for s in (1, -1)]                          # one lamp of each panel carries the app's landing light
    c.take(wing.Wing._lamp_unit(None, b.surf, piece, 0.070, [(P0, A([0, 1.0, 0]), k, "white", r_led, "fwd", o_) for k, o_ in zip(("landR", "landL"), own)]).repainted(gloss_black="black"))
    for s in (-1, 1):
        m0 = c0 + [0.006, s * half, 0.0]
        c.add(details.rbox(m0, (0.010, 2.0 * dy, 4.1 * dz), 0.003, None, 1), "metal_dark")
        for i in (-0.5, 0.5):
            for k in (-1.5, -0.5, 0.5, 1.5):
                p = m0 + [-0.0054, i * dy, k * dz]
                if min(np.linalg.norm(p - o_) for o_ in own) > 0.008:
                    c.add(details.rev([(0.0, r_led), (0.003, 0.8 * r_led), (0.004, 0.0)], p, (-1.0, 0, 0), 14), "light_white")
    rim_o = Outline(o.mid + (o.pts - o.mid) * (1 + 0.030 / (o.hi - o.mid)))
    c.take(details.outline_seam(b, rim_o, "front", 1))
    t_ = np.linspace(0, len(o.pts) - 1, 13)[:-1].astype(int)
    q_ = o.mid + (o.pts[t_] - o.mid) * (1 + 0.015 / (o.hi - o.mid))
    uv = details.drop(b.surf, q_, "front", -1)
    c.take(details.screws(b.surf.P(uv), b.surf.N(uv), 0.0036))
    ex = new_part("exhaust")
    for s in (1, -1):
        c.take(blister(P, b, s))
        x, y, z, r, L = (float(v) for v in q.exhaust)
        ex.take(prop.exhaust_stub((x, s * y, z), (1.0, 0.0, -0.42), r, L, cut=0.0))
    d = P.doors
    c.take(details.outline_seam(b, Outline.poly([(x, -y) for x, y in d.oil], d.oil_r), "plan", 1), details.outline_seam(b, Outline.poly(d.power, 0.012), "side", -1))
    fit = new_part("details_engine", detail=True)
    split_small(c, fit, ("steel_dark", "vent_dark"))
    sp = prop.spinner(Rs, Ls, n, back=back, nose=0.12, blade_r=0.048).take(blade_wells(n, Rs, Ls, back, 0.12, 0.048))
    bl = prop.blade(R, q.chord, q.twist, section="naca16", tip="q", sweep=q.sweep, bands=[(0.950, 1.0, "blade_white"), (0.870, 0.910, "blade_white")], r0=0.105)
    return cowl + [ex, fit] + prop.propeller(n, hub, spinner=sp, blade=bl, pitch="fixed", rpm=float(q.rpm_run))


# ------------------------------------------------------------------------------------------------ cabin
def block(c, size):
    """Plain box of twelve triangles for the smallest fittings: rounded edges of a millimetre fall together on the lattice of the packed file.  -> Mesh"""
    V, F, N = [], [], []
    for ax in range(3):
        for sg in (-1.0, 1.0):
            n, a, b = np.zeros(3), np.zeros(3), np.zeros(3)
            n[ax], a[(ax + 1) % 3], b[(ax + 2) % 3] = sg, sg, 1.0
            F += [[len(V) + i for i in f] for f in ((0, 1, 2), (0, 2, 3))]
            V += [n - a - b, n + a - b, n + a + b, n - a + b]
            N += [n] * 4
    return Mesh(A(V) * A(size) / 2 + A(c), np.array(F), A(N))


def welded(bag):
    """The same meshes without the triangles whose corners fall together (the poles of a round headrest).  -> Bag"""
    out = Bag()
    for m, mt in bag.meshes:
        k = np.unique(np.round(m.V, 5), axis=0, return_inverse=True)[1].ravel()[m.F]
        out.add(Mesh(m.V, m.F[(k[:, 0] != k[:, 1]) & (k[:, 1] != k[:, 2]) & (k[:, 2] != k[:, 0])], m.N), mt)
    return out


def panel_fittings(x, displays, keys=12, knobs=3):
    """What makes a panel readable from outside: a thin pale frame round every display (y, z, width, height), a row of keys under it and knobs down its outer side; nothing is written on them.
    x = station of the panel's face, which stands upright.  -> Bag"""
    out = Bag()
    for y, z, w, h in displays:
        W, H, t = w + 0.034, h + 0.034, 0.004
        for s in (-1, 1):
            out.add(block((x + 0.007, y, z + s * H / 2), (0.016, W + t, t)), "metal_dark")
            out.add(block((x + 0.007, y + s * W / 2, z), (0.016, t, H - t)), "metal_dark")
        for v in (np.arange(keys) - 0.5 * (keys - 1)) * w / keys:
            out.add(block((x + 0.006, y + v, z - H / 2 - 0.018), (0.012, 0.6 * w / keys, 0.010)), "strip_grey")
        for v in (np.arange(knobs) - 0.5 * (knobs - 1)) * h / knobs:
            out.add(details.rev([(0.0, 0.0095), (0.014, 0.0085), (0.016, 0.0070), (0.016, 0.0)], (x, y + (1 if y >= 0 else -1) * (W / 2 + 0.018), z + v), (1.0, 0, 0), 12), "metal_dark")
    return out


def make_interior(P, ctx, b, panes):
    q = P.interior
    z = float(q.floor)
    ck, st, lin = new_part("cockpit_interior"), new_part("cabin_seats", qty=3), new_part("cabin_lining")
    for s in (-1, 1):
        ck.take(welded(interior.seat((q.front[0], s * q.front[1], z), w=0.48, back_h=0.62, recline=14.0, base=0.23, headrest="round")))
    st.take(welded(interior.bench((q.rear[0], 0.0, z), w=float(q.rear[1]), back_h=0.54, places=2, recline=16.0, base=0.20, headrests="round")))
    x, z0, z1 = (float(v) for v in q.panel)
    screens, small = [(-0.225, z1 - 0.135, 0.30, 0.19), (0.150, z1 - 0.135, 0.30, 0.19)], [(-0.03, z0 - 0.03, 0.16, 0.10)]
    ck.take(interior.panel(b, x, z0, z1, displays=screens, material="lining_flightdeck"), panel_fittings(x, screens), interior.glareshield(b, q.shield[0], q.shield[1], z1 + 0.012))
    ck.take(interior.panel(b, x + 0.02, z0 - 0.20, z0 + 0.06, displays=small, width=0.34, material="lining_flightdeck"), panel_fittings(x + 0.02, small, keys=6, knobs=2))
    for s in (-1, 1):
        ck.take(interior.stick((x + 0.045, s * 0.50, z1 - 0.29), h=0.20, side=0.0, material="lining_flightdeck"))
    lin.take(interior.cabin_lining(b, 2.73, q.back, z, offset=float(q.roof), openings=panes, step=0.05, around=72, bulkheads=(float(q.back) - 0.01,), grow=-0.003))
    ring = b.section(np.full(72, 2.76), np.arange(72) / 72)                                              # the wall between cabin and engine, behind which one would look out through the cowl
    ring[:, 2] = np.minimum(ring[:, 2], z1 - 0.03)
    m = 0.5 * (ring.max(0) + ring.min(0))
    lin.add(planar_cap(m + (ring - m) * 0.90, (1.0, 0.0, 0.0)), "lining_flightdeck")
    return [ck, st, lin]


# ------------------------------------------------------------------------------------------------ gear, parked axes
def limb(path, chord, t, root=None, tip=None, material="livery_side", root_fillet=None, tip_fillet=None, tip_gap=None, n=None):
    """A streamlined leg along a path (k, 3) with a round trailing edge, chord and thickness share (at the root, at the tip), trimmed on two fields (< 0 inside): root = that of the airframe, tip = that
    of the wheel fairing; root_fillet, tip_fillet = (foot, height, tail) of wing.junction; tip_gap = the leg ends this far (m) off the tip's field in a flat, dark sole.  -> (Bag, Surf)"""
    from scipy.interpolate import CubicSpline
    path = A(path, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    D = float(s[-1])
    C = CubicSpline(s, path)
    dC = C.derivative()
    ch, th = law(tuple(chord), 0.0, D), law(tuple(t), 0.0, D)
    af = wing.faired(1.0)

    def fn(uv):
        q, w = np.clip(uv[:, 0], 0, D), np.clip(uv[:, 1], -1, 1)
        a = unit(dC(q))
        ec = unit(A([[1.0, 0, 0]]) - a[:, :1] * a)
        et = np.cross(ec, a)
        x, c = w * w, ch(q)
        return C(q) + ((x - 0.38) * c)[:, None] * ec + (np.where(w >= 0, 1.0, -1.0) * af._t(x) * th(q) * c)[:, None] * et
    S = Surf(fn, du=5e-4, dv=2e-4, vlim=(-1, 1))
    q = A([[0.5 * D, 0.6]])
    if S.N(q)[0] @ (S.P(q)[0] - C(0.5 * D)) < 0:
        S.sign = -1.0
    m = S.grid(np.linspace(0, D, n or (10 if fast() else 20)), wing.round_w(25 if fast() else 45))
    out, mid = Bag(), 0.5 * D
    for f, si, fil in ((root, 0.0, root_fillet), (tip, D, tip_fillet)):
        if f is None:
            continue
        off = float(tip_gap or 0.0) if si else 0.0
        fo = lambda R, f=f, off=off: f(R) - off
        g = S.metric(fo)
        m = refine(S, m, [(g, 0.02)], levels=4)
        lift = 0.004 if fil else 0.0
        _, m = cut(S, m, lambda R, uv, g=g: g(R, uv) + lift)
        if fil:
            j, _ = wing.junction(S, fo, mid, si, *fil[:2], tail=float(fil[2]) if len(fil) > 2 else 0.0, w=wing.round_w(81 if fast() else 161), steps=11, k=(0.62, 0.55))
            out.add(j, material)
        elif si and tip_gap:
            w = wing.round_w(61)[:-1]
            e, _ = wing.pierce(S, w, fo, mid, si)
            out.add(details.fan(S.P(np.stack([e, w], 1)), dC(D) / np.linalg.norm(dC(D))), "black")
    out.add(m, material)
    return out, S


def pant_lines(q, which):
    k, l_ = A(q[f"{which}_crown"]), A(q[f"{which}_keel"])
    h = A(q[f"{which}_half"])
    x0, x1 = k[0, 0], min(k[-1, 0], l_[-1, 0])
    zc = float(k[0, 1])                                                                      # heights above the ground -> from the axle
    cut_ = lambda T: np.vstack([T[T[:, 0] < x1 - 1e-6], [[x1, np.interp(x1, *T.T)]]])
    return lambda axle: dict(crown=cut_(k) - [0, axle], keel=cut_(l_) - [0, axle], half=np.stack([x0 + h[:, 0] * (x1 - x0), h[:, 1]], 1), corners={}), zc


def pant_door(body, at, y0, joint=None):
    """Small oval cover of the tyre valve on the outer side of a wheel fairing (at = metres aft of the axle, height, half axes), its two screws and, at the station `joint`, the joint of nose and rear half.
    body = the fairing's Body, y0 = its centre plane.  -> Bag"""
    x, z, rx, rz = (float(v) for v in at)
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    out = Bag().take(details.outline_seam(body, Outline(np.stack([x + rx * np.cos(a), z + rz * np.sin(a)], 1)), "side", 1, w=0.0026))
    p, n = body.on_side(np.full(2, x), A([z - 0.80 * rz, z + 0.80 * rz]), 1)
    out.take(details.screws(p, n, 0.0030))
    if joint is not None:
        t = np.r_[np.linspace(0.0, 0.40, 60)]
        for side in (0, 1):
            out.take(details.seam(body, np.stack([np.full(60, joint), t if side == 0 else 1 - t], 1), w=0.0026))
        t = A([0.05, 0.14, 0.24, 0.34, 0.66, 0.76, 0.86, 0.95])
        uv = np.stack([np.full(8, joint + 0.014), t], 1)
        out.take(details.screws(body.surf.P(uv), body.surf.N(uv), 0.0028))
    return out.moved(A([[1, 0, 0, 0], [0, 1, 0, y0], [0, 0, 1, 0], [0, 0, 0, 1.0]]))


def make_gear(P, ctx, b, W):
    q, att = P.gear, ctx.att
    ax = A([q.main[0], q.main[1], q.axle_main], float)
    dm, wm = float(q.tyre_main), float(q.width_main)
    # ---- main: wheel, fairing, sprung composite leg from the wing's underside into the shoulder of the fairing
    lines, _ = pant_lines(q, "main")
    pm, bm = gear.pant(ax, 0.9, 0.0, 0.33, float(np.interp(0.0, *A(q.main_keel).T)), split_z=None, tyre_size=(dm, wm), n_top=float(q.pant_n[0]), lines=lines(ax[2]))
    main = new_part("gear_main_R").take(gear.wheel_set(ax, dm, wm, float(q.rim_main), n=56, holes=0, bolts=0, axle_in=0.05, material="steel_dark", brake_side=0))
    p0, p1 = att.point(A(q.main_root, float)), A(q.main_foot, float)
    k = np.linspace(0, 1, 7)[:, None]
    side = unit(np.cross([[1.0, 0, 0]], [p1 - p0]))[0]
    side = side if side[2] > 0 else -side
    path = p0 + k * (p1 - p0) + 4 * float(q.main_bend) * k * (1 - k) * side
    in_pant = lambda R: bm.implicit(R - [0, ax[1], 0])
    leg, S = limb(path, q.leg_chord, q.leg_t, root=lambda R: W.implicit(att.level(R)), tip=in_pant, root_fillet=([tuple(r) for r in q.leg_wing], [tuple(r) for r in q.leg_pad], 0.01), tip_fillet=(*q.leg_pant, 0.0))
    main.take(leg)
    # ---- nose: tube fairing from the cowl down to the pivot on the front of the fairing; wheel and fairing castor about it
    na = A([q.nose, 0.0, q.axle_nose], float)
    dn, wn = float(q.tyre_nose), float(q.width_nose)
    lines, _ = pant_lines(q, "nose")
    pn, bn = gear.pant(na, 0.9, 0.0, 0.30, float(np.interp(0.0, *A(q.nose_keel).T)), split_z=None, tyre_size=(dn, wn), n_top=float(q.pant_n[1]), lines=lines(na[2]))
    r0, r1 = att.point(A(q.nose_root, float)), A([q.nose + q.nose_foot[0], 0.0, q.nose_foot[1]], float)
    leg, Sn = limb(r0 + np.linspace(0, 1, 5)[:, None] * (r1 - r0), q.nose_chord, q.nose_t, root=lambda R: b.implicit(att.level(R)), tip=bn.implicit, root_fillet=(0.022, 0.026, 0.02), tip_gap=float(q.nose_gap))
    nose = new_part("gear_nose").take(leg)
    k = np.linspace(0, 1, 400)                                                                    # the castor pivot: where the leg's axis meets the fairing
    c = r0 + k[:, None] * (r1 - r0)
    c = c[int(np.argmax(c[:, 2] < bn.z_top(np.maximum(c[:, 0], bn.x0 + 1e-3))))]
    steer = new_part("nose_steer", pivot("steer", (c[0], 0.0, c[2]), (0, 0, -1), pedal_deg=float(q.trail), note="castering"))
    steer.add(details.rod(c - [0, 0, 0.03], c + [0, 0, float(q.nose_gap) - 0.005], 0.016, n=20), "steel_dark")
    steer.take(gear.wheel_set(na, dn, wn, float(q.rim_nose), n=52, holes=0, bolts=0, axle_in=0.05, material="steel_dark", brake_side=0))
    pants = both([new_part("pant_main_R").take(pm)]) + [new_part("pant_nose").take(pn)]
    hid = new_part("details_wheels_R", detail=True)                                         # wheels inside their fairings: nothing of them shows from afar
    split_small(main, hid, ("steel_dark", "steel", "wheel", "metal", "chrome"))
    hid.take(pant_door(bm, q.pant_door + A([ax[0], 0, 0, 0]), ax[1], ax[0] + float(q.pant_joint)))
    inner = new_part("details_wheel_nose", parent="nose_steer", detail=True)
    split_small(steer, inner, ("steel_dark", "steel"))
    inner.take(pant_door(bn, q.pant_door + A([na[0], 0, 0, 0]), 0.0, na[0] + float(q.pant_joint)))
    return both([main, hid]) + [nose, steer, inner] + pants, dict(main=bm, nose=bn, ax=ax, na=na, leg=S, noseleg=(r0, c))


# ------------------------------------------------------------------------------------------------ fittings, level axes
def make_details(P, ctx, b, W, F, H, parts):
    q = P.details
    by = {p.id: p for p in parts}
    fit, big = new_part("details_small", detail=True), new_part("details", detail=True)
    pair = lambda bag: Bag().take(bag, bag.mirrored())
    x, y, L, rake = (float(v) for v in q.com)
    fit.take(details.antenna_whip(*b.on_top(x, y), L=L, rake=rake, r=0.0028))
    for i, (x, l_, w, h) in enumerate(q.pucks):
        big.take(details.puck(*b.on_top(x, 0.0), size=(l_, w, h)))
    x, y, h, c = (float(v) for v in q.fins)                                                      # a pair of small upright antennas on the roof
    p, n = b.on_top(x, y)
    big.take(pair(Bag([(details.plate([(-0.5 * c, -0.006), (0.5 * c, -0.006), (0.5 * c, h), (-0.36 * c, h)], p, (1.0, 0, 0), n, 0.008, edge=0.002), "antenna_white")])))
    x, y, h = (float(v) for v in q.grab)                                                        # grab handles over the rear windows
    e = [b.on_top(x + dx, y) for dx in (-0.055, 0.055)]
    loop = [e[0][0] - 0.004 * e[0][1], e[0][0] + h * e[0][1], e[1][0] + h * e[1][1], e[1][0] - 0.004 * e[1][1]]
    big.take(pair(Bag([(details.tube(details.bent_path(loop, 0.018, 5), 0.0055, 12), "black")])))
    for i, (x, h, c) in enumerate(q.belly):
        (big if i else fit).take(details.antenna_blade(*b.on_belly(x, 0.0), h=h, chord=c, taper=0.55, sweep=26.0))
    x, z, L, sw = q.vee
    fit.take(details.antenna_vee((x, 0.0, z), L=float(L), sweep=float(sw), rise=0.0, r=0.0032))
    x, y = (float(v) for v in q.nozzles)                                                         # spray nozzles of the ice protection ahead of the windshield
    for s in (1, -1):
        fit.add(details.mound(b.on_top(x, s * y)[0], details.axes_of(b.on_top(x, s * y)[1]), 0.016, 0.010, 0.012, 2.2, n=16, skirt=0.003), "black")
    # ---- wing
    up = Bag().take(details.fuel_cap(*W.on_skin(*q.cap), r=0.048), details.tie_ring(*W.on_skin(*q.tie, upper=False)))
    p, n = W.on_skin(*q.vent, upper=False)
    up.add(details.tube([p - 0.01 * n, p + 0.030 * n, p + 0.045 * n + [0.012, 0, 0]], 0.0055, 10), "metal")
    big.take(pair(up))
    y, L = (float(v) for v in P.wing.stall)                                                    # stall strip on the inner leading edge: a small sharp wedge
    e, N = W._pn(A([y, y + L]), A([0.0, 0.0]))
    vup = A([0, 0, 1.0])
    tri = lambda i: A([e[i] - 0.002 * N[i] + 0.012 * vup, e[i] + 0.009 * N[i], e[i] - 0.002 * N[i] - 0.012 * vup])
    a0, a1 = tri(0), tri(1)
    ring = details.surface(A([np.vstack([a0, a0[:1]]), np.vstack([a1, a1[:1]])]), out=("from", 0.5 * (a0.mean(0) + a1.mean(0))))
    fit.take(pair(Bag([(ring, "metal_dark"), (details.fan(a0, (0, -1.0, 0)), "metal_dark"), (details.fan(a1, (0, 1.0, 0)), "metal_dark")])))
    p, n = W.on_skin(*q.pitot, upper=False)
    fit.take(details.pitot(p, n, size=(0.125, 0.17), material="metal").mirrored())
    fit.take(details.tie_ring(*b.on_belly(q.tail_ring, 0.0), r=0.020, wire=0.004))
    # ---- fuselage sides: half-moon strakes ahead of the wing, boarding steps behind it, ice lamps, static ports
    x0, x1, z, w = (float(v) for v in q.strake)
    u = np.linspace(0, 1, 13)
    ys = float(b.side_y(np.array(0.5 * (x0 + x1)), np.array(z)))
    pts = [(x1, ys - 0.03), (x0, ys - 0.03)] + [(x0 + v * (x1 - x0), ys + w * np.sqrt(max(1 - (1 - v) ** 2, 0.0))) for v in u]
    big.take(pair(Bag([(details.plate(pts, (0.0, 0.0, z), (1.0, 0, 0), (0, 1.0, 0), 0.005, edge=0.0012), "livery_side")])))
    s0, s1, s2 = (A(v, float) for v in q.step)
    st = Bag([(details.tube(details.bent_path([s0, s1, s2], 0.045, 5), 0.0135, 14), "black"), (details.rod(s1 + 0.35 * (s2 - s1), s2 + 0.02 * unit((s2 - s1)[None])[0], 0.0185, edge=0.003, n=18), "tire")])
    fit.take(pair(st))
    p, n = b.on_side(*q.ice_lamp, 1)
    big.take(pair(Bag([(details.rev([(-0.002, 0.026), (0.0015, 0.026), (0.0022, 0.021)], p, n, 28), "metal"), (details.rev([(0.0018, 0.021), (0.0024, 0.0)], p, n, 28), "lens"), (details.rev([(0.0008, 0.021), (0.0008, 0.0)], p, n, 28), "strip_grey")])))
    p, n = b.on_side(*q.static, 1)
    big.take(pair(Bag([(details.rev([(-0.002, 0.018), (0.0008, 0.018), (0.0012, 0.016), (0.0012, 0.003), (0.0004, 0.0)], p, n, 24), "metal")])))
    # ---- fixed tabs on rudder and starboard elevator, tail lamp, wicks
    z0, z1, w = (float(v) for v in P.tail.tab_rudder)
    te = lambda S, s: S.pf.point(s, 1.0, 0.0)
    pl = details.plate([(-0.012, 0.0), (w, 0.0), (w + (z1 - z0) * 0.0, z1 - z0), (-0.012, z1 - z0)], te(F, z0), (1.0, 0, 0), unit((te(F, z1) - te(F, z0))[None])[0], 0.0016, edge=0.0004)
    by["rudder"].add(pl, "livery_side")
    y0, y1, w = (float(v) for v in P.tail.tab_elevator)
    pl = details.plate([(-0.012, 0.0), (w, 0.0), (w, y1 - y0), (-0.012, y1 - y0)], te(H, y0), (1.0, 0, 0), unit((te(H, y1) - te(H, y0))[None])[0], 0.0016, edge=0.0004)
    by["elevator_R"].add(pl, "livery_plan")
    y0, y1, y2, y3 = (float(v) for v in q.wicks)
    for S, pid, ys_ in ((W, "aileron", (y0, y1)), (H, "elevator", (y2, y3))):
        for y in ys_:
            wk = details.wick(S.pf.point(y, 0.998, 0.0) - [0.01, 0, 0], L=0.13, material="strip_grey")
            by[pid + "_R"].take(wk)
            by[pid + "_L"].take(wk.mirrored())
    wk = details.wick(W.pf.point(float(q.wick_tip), 0.998, 0.0) - [0.01, 0, 0], L=0.13, material="strip_grey")
    by["wing_R"].take(wk)
    by["wing_L"].take(wk.mirrored())
    by["rudder"].take(details.wick(te(F, 3.30) - [0.012, 0, 0], L=0.13, material="strip_grey"))
    # a small white lamp at the rear end of each wing tip, in a slim housing on the trailing edge (the app draws both: tailR, tailL)
    p = W.pf.point(float(q.aft_lens), 1.0, 0.0)
    lens = Bag([(details.rev([(-0.080, 0.0), (-0.055, 0.0034), (-0.025, 0.0058), (0.0, 0.0064)], p, (1.0, 0, 0), 24), "livery_plan"),
                (details.rev([(0.0, 0.0064), (0.004, 0.0060), (0.0075, 0.0042), (0.0090, 0.0)], p, (1.0, 0, 0), 24), "light_white")])
    lens.lamp("tailR", p + [0.012, 0, 0], "white", "[obs] the handbook names wing tip navigation lights and none at the tail; [inf] place and shape")
    by["wing_R"].take(lens)
    port = lens.mirrored()
    port.anchors = {"tailL": next(iter(port.anchors.values()))}
    by["wing_L"].take(port)
    return [fit, big]


# ------------------------------------------------------------------------------------------------ far shape, level axes
def make_far(P, ctx, b, W, F, H, panes, dorsal, info):
    """Level L3: the same surfaces sampled coarsely."""
    q, at, body = P.gear, ctx.att, Bag([])
    rec = W._record(W.flap)                                                                       # wing and flap part nearer to the lip of the shroud here: cut half way to the cove, the slit above the lowered flap would be too wide
    keep, k = rec["lo"], float(P.wing.far_split)
    rec["lo"] = lambda y: (1 - k) * keep(y) + k * rec["up"](y)
    body.take(coarse.far_body(b, 13, 14, x0=b.x0 + 0.06), glazing.far_panes(b, panes, step=0.50), coarse.far_wing(sparse(W), ns=1, nw=7, without=[W.flap]), coarse.far_surf(dorsal.surf, dorsal.surf.ulim[0] + np.ptp(dorsal.surf.ulim) * A([0, 0.45, 0.80, 1.0]), (-1.0, -0.42, 0.0, 0.42, 1.0)),
              coarse.far_plate(P.tail.foot[:4], 0.06), coarse.far_wing(F, ns=1, nw=7), coarse.far_wing(H, ns=1, nw=7))
    Rs, Ls, back = (float(v) for v in P.power.spinner)
    hub = A(P.power.hub, float)
    body.add(revolve([(back - Ls, 0.0), (back - 0.45 * Ls, 0.66 * Rs), (back, Rs)], n=6, axis_origin=hub, axis_dir=(1, 0, 0)), "slot_accent")
    lev = lambda bag: bag.moved(at.Mi)
    for s in (1, -1):
        w = Bag().take(coarse.far_wheel(info["ax"], info["ax"][2], float(q.width_main), n=6), coarse.far_body(info["main"], 5, 6).moved(np.array([[1, 0, 0, 0], [0, 1, 0, info["ax"][1]], [0, 0, 1, 0], [0, 0, 0, 1.0]])),
                       coarse.far_surf(info["leg"], np.linspace(*A([0.0, 0.92]) * np.linalg.norm(A(q.main_foot, float) - at.point(A(q.main_root, float))), 3), (-1.0, -0.5, 0.0, 0.5, 1.0)))
        body.take(lev(w if s > 0 else w.mirrored()))
    r0, r1 = info["noseleg"]
    body.take(lev(Bag().take(coarse.far_wheel(info["na"], info["na"][2], float(q.width_nose), n=6), coarse.far_body(info["nose"], 5, 6), coarse.far_tube(r0, r1, 0.042, 4, "livery_side"))))
    flap = coarse.far_flap(sparse(W), W.flap, ns=1, nw=7)
    rec["lo"] = keep
    c = A([float(W.pf.point(0.5 * sum(float(v) for v in P.wing.y_flap), 1.0, 0.0)[0]), 0.0, 0.0])     # its front edge reaches a little under the wing
    flap = Bag([(Mesh(c + (m.V - c) * [1.06, 1.0, 1.0], m.F, m.N), mt) for m, mt in flap.meshes])
    return coarse.far_parts([body], [("flap_R", flap), ("flap_L", flap.mirrored())])


def wing_area(P, W):
    """Area of both sides, the straight edges carried to the centre line."""
    return W.pf.area()


def build(P, ctx):
    b, panes, parts = make_body(P, ctx)
    W, wings = make_wing(P, ctx, b)
    tails, F, H = make_tail(P, ctx, b)
    parts += wings + tails + make_nose(P, ctx, b) + make_interior(P, ctx, b, panes)
    legs, info = make_gear(P, ctx, b, W)
    parts += make_details(P, ctx, b, W, F, H, parts)
    parts += make_far(P, ctx, b, W, F, H, panes, next(p for p in tails if p.id == "dorsal"), info)
    long = level_length(parts, P.details.length_level, 0.04, "TCDS UK.TC.A.00125, p. 13")
    out = unpinched(ctx.att.pose(parts) + legs)
    ctx.checks += [long] + verify.movers_clear(out, P) + verify.surface_travel(out, P, SimpleNamespace(implicit=lambda R: np.maximum(b.implicit(R), R[..., 0] - hinge_x(P, R[..., 2]) + 0.064)), ctx.att) + verify.interior_inside(out, b, ctx.att) + verify.lining_closed(out, ctx.att) + verify.pane_bulges(b, panes[0]) + [verify.row("wing area", P.dims.wing_area, wing_area(P, W), 0.01 * float(P.dims.wing_area), "m2", "TCDS UK.TC.A.00125, p. 13")]
    return out
