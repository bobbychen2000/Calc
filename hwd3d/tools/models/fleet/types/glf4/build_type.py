"""
Gulfstream G-IV-SP: the calls that turn params.py into parts (package T3).  What suits both jets comes from the Phenom's builder (J): the hull with its wing fairing, spoiler panels, screws, far shapes.

  airframe in level axes: make_body, make_wing, make_tail, make_engines, make_interior, make_details, make_far    ->    ctx.att.pose()
  gear in parked axes: make_gear (the tyres stand on z = 0)
"""
from __future__ import annotations
import numpy as np
from scipy.interpolate import PchipInterpolator, RectBivariateSpline
from scipy.spatial import cKDTree

from lib import coarse, details, gear, glazing, interior, nacelle, tail, verify, wing
from lib.assemble import both, new_part
from lib.body import Body, SmoothLine, cut, refine, tidy, unpinched, wall, welded
from lib.kernel import Airfoil, Bag, Mesh, Opening, Outline, boundary_loops, fast, grid_count, naca4c, planar_cap
from lib.params import type_module
from lib.surf import Surf, rounded_and
from parts.fan import Engine

J = type_module("e55p", "build_type")
A, shape = np.array, J.shape


# ------------------------------------------------------------------------------------------------ fuselage, level axes
class Hull(J.FairedBody):
    """The pressure hull with the fairing under it (types/e55p), whose floor here rises from the middle line to the sides, straight on into the lower skin of the wing, and whose lower edge is as square as the
    station asks for: flat under the wing, one round shape with the hull behind it.  fairing = the lines of the parent and `vee` (rise of the floor per metre to the side), `corner` (exponent), `spread` (how much
    wider it is at the floor than at the height `mid`: inside the wing its side leans outward)."""

    def __init__(self, fairing, **kw):
        super().__init__(fairing, **kw)
        self._fv, self._fc, self._fs = (SmoothLine(A(fairing[n], float), fairing[n][0][0], fairing[n][-1][0], ("open", "open")) for n in ("vee", "corner", "spread"))

    def _reach(self, x, dy, dz):
        """As the parent's: distance from the hull's middle to the fairing's outline in the direction (dy, dz <= 0); 0 outside its stations."""
        x, dy, dz = np.broadcast_arrays(np.asarray(x, float), np.abs(dy), dz)
        zc, zb, m, v, out = self.z_mw(x), self._fz(x), self._fc(x), self._fv(x), np.maximum(self._fs(x), 0.0)
        wb, deep, zt = np.maximum(self._fh(x), 0.02), np.maximum(zb - self._fk(x), 0.02), np.minimum(zb + self._ft, zc)
        n = self.n_bot(x)
        yh = 0.970 * self.half_w(x) * np.maximum(1 - np.clip((zc - zt) / np.maximum(zc - self.hull_bot(x), 1e-6), 0, 1) ** n, 0.0) ** (1 / n)

        def side(z):
            t, d = np.clip((z - zb) / np.maximum(zt - zb, 1e-6), 0, 1), np.maximum(z - zt, 0.0)
            return wb + (yh - wb) * t * t * (3 - 2 * t) - 0.8 * d * d / (d + 0.15)
        far = 4 * (wb + deep)
        rb = np.where(dz < -1e-6, np.minimum(np.maximum(zc - zb, 0.0) / np.maximum(-dz, 1e-6), far), far)          # where the ray passes the height from which the side runs up
        below = dy * rb < wb
        lo, hi = np.where(below, rb, 0.0), np.where(below, rb + far, rb)
        for _ in range(34):
            r = 0.5 * (lo + hi)
            y, z = dy * r, zc + dz * r
            h = np.maximum(deep - v * (np.sqrt(y * y + 0.0225) - 0.15), 0.02)
            t = np.clip((zb - z) / (0.75 * deep), 0, 1)
            q = np.where(below, (y / (wb + out * t)) ** m + (np.maximum(zb - z, 0.0) / h) ** m < 1, y < side(z))
            lo, hi = np.where(q, r, lo), np.where(q, hi, r)
        return np.where((x > self.f0) & (x < self.f1), 0.5 * (lo + hi), 0.0)


def hull(P):
    q = P.wing
    return Hull(dict(keel=q.fairing_keel, half=q.fairing_half, mid=q.fairing_mid, top=q.fairing_top, blend=q.fairing_blend, clean=1, vee=q.fairing_vee, corner=q.fairing_corner, spread=q.fairing_spread), **P.body)


def planform(P):
    """The wing: four-digit sections whose lower side is `full` chords deeper, most at two thirds of the chord."""
    peak = lambda x: np.clip(x, 0, 1) ** 2.5 * np.clip(1 - np.asarray(x, float), 0, 1) ** 1.1
    top = float(peak(np.linspace(0, 1, 2001)).max())

    def section(m, t, full):
        a, k = naca4c(m, 0.45, t), 0.5 * full / top
        return Airfoil(a.name + "f", lambda x: a._t(x) + k * peak(x), lambda x: a._c(x) - k * peak(x))
    return wing.Planform(P.wing.stations, [(y, section(m, t, full)) for y, m, t, full in P.wing.sections])


def under_skin(b, W, box):
    """The lower side of hull, wing and the fairing in their corner as one height over the plan (x, y) of a box: the doors are cut from it and lie in the skins round them.  -> Surf"""
    S = J.lower_skin(b, W, box, k=0.02)
    xs, ys = (np.linspace(u, v, int((v - u) / 0.012) + 2) for u, v in (box[:2], box[2:]))
    X, Y = np.meshgrid(xs, ys, indexing="ij")
    Z = S.P(np.stack([X.ravel(), Y.ravel()], 1))[:, 2].reshape(X.shape)
    for m, _ in W._fair_bag.meshes:                                                              # its triangles seen from below
        for t in m.V[m.F]:
            (x0, y0), (x1, y1) = t[:, :2].min(0), t[:, :2].max(0)
            i, j = np.searchsorted(xs, [x0, x1]), np.searchsorted(ys, [y0, y1])
            D = (t[1, 0] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * (t[1, 1] - t[0, 1])
            if i[0] == i[1] or j[0] == j[1] or abs(D) < 1e-12:
                continue
            k = np.s_[i[0]:i[1], j[0]:j[1]]
            u = ((X[k] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[2, 0] - t[0, 0]) * (Y[k] - t[0, 1])) / D
            v = ((t[1, 0] - t[0, 0]) * (Y[k] - t[0, 1]) - (X[k] - t[0, 0]) * (t[1, 1] - t[0, 1])) / D
            z = t[0, 2] + u * (t[1, 2] - t[0, 2]) + v * (t[2, 2] - t[0, 2])
            Z[k] = np.where((u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9), np.minimum(Z[k], z), Z[k])
    f = RectBivariateSpline(xs, ys, Z)
    return Surf(lambda uv: np.stack([uv[:, 0], uv[:, 1], f.ev(uv[:, 0], uv[:, 1])], 1), sign=-1.0, du=1e-3, dv=1e-3, ulim=box[:2], vlim=box[2:])


def oval(x, z, w, h, n=40):
    """A cabin window: an ellipse w wide and h high."""
    return J.ellipse(float(x), float(z), 0.5 * float(w), 0.5 * float(h), n)


def openings(P, b):
    """[four panes of the flight deck], [cabin windows], [painted or bare bands in the skin: round the windshield, the entrance door, the exits]"""
    g, d = P.glazing, P.doors
    o = shape(g.shield, g.shield_r)
    w, r, f = float(g.post), float(g.post_r), float(g.frame)
    pane = glazing.windshield(b, [lambda R: rounded_and(o.sdf(R[:, 0], R[:, 2]), w - np.abs(R[:, 1]), r)], frame=g.seal, reveal=0.030)
    crew = glazing.side_window(b, "crew", shape(g.crew, g.crew_r), 0, frame=g.seal, reveal=0.030, frame_material="gloss_black", glass="glass_windshield")
    cabin = [v for i, x in enumerate(g.cabin_x) for v in glazing.side_window(b, f"cabin{i}", oval(x, g.cabin_z, *g.window), 0, frame=g.ring, reveal=0.045, frame_material="window_ring")]
    ring = lambda q, s: b.metric(lambda R: np.maximum(np.abs(q.sdf(R[:, 0], R[:, 2]) + 0.5 * float(d.band)) - 0.5 * float(d.band), 0.3 - s * R[:, 1]))        # inside the outline
    hx, hz, rr = (float(v) for v in d.exit_size)
    bands = [Opening("frame", b.metric(lambda R: o.sdf(R[:, 0], R[:, 2]) - f), 0.02), Opening("band_door", ring(shape(d.outline, d.r), -1), 0.03)]
    bands += [Opening(f"band_exit{i}{s}", ring(Outline.rrect(float(x), float(g.cabin_z), hx, hz, rr), s), 0.03) for i, x in enumerate(d.exits) for s in (1, -1)]
    return [pane, *crew], cabin, bands


def bays(P):
    """(nose bay (x, y), wheel bay beside the centre line (x, |y|), the leg's trough in the wing (x, |y|))"""
    q = P.gear
    half = [tuple(float(v) for v in r) for r in q.nose_bay]                                      # starboard half: from the centre line round to the centre line
    return Outline.poly(half[1:-1] + [(x, -y) for x, y in half[-2:0:-1]], 0.020), shape(q.bay, q.bay_r), shape(q.trough, q.trough_r)


def within(pts, lo=(-99.0, -99.0), hi=(99.0, 99.0)):
    """An outline cut off square at the sides of a box: its points moved to the nearest place in the box, what falls together taken once.  -> Outline"""
    p = np.clip(pts, lo, hi)
    return Outline(p[np.linalg.norm(p - np.roll(p, 1, 0), axis=1) > 1e-5])


def flat(bag, axis, at, frames=True):
    """The points of a well within 3 mm of the plane `at`, which it has in common with its neighbour, put exactly on it; frames=False: without the two frames under its roof, for a well that is open only while the
    gear moves.  -> the Bag"""
    bag.meshes[:] = bag.meshes if frames else bag.meshes[:2]
    walls = bag.meshes[0][0]
    walls.V[:len(walls.V) // 3, 2] += 0.0015                                                       # their foot 2.5 mm above the skin: at 1 mm level L1 let it come out below
    for m, _ in bag.meshes:
        v = m.V[:, axis]
        m.V[:, axis] = np.where(np.abs(v - at) < 0.003, at, v)
    return bag


def inside(bag, b, belly, by=0.035):
    """The upper part of a well that reaches past the side of the hull b drawn in to `by` metres inside it: over the wing it stood out of the skin.  -> the Bag"""
    low = bag.meshes[0][0].V[:, 2].min() + 0.10
    for m, _ in bag.meshes:
        up = m.V[:, 2] > low
        x, z = m.V[up, 0], m.V[up, 2]
        off = z > belly.P(m.V[up][:, :2])[:, 2] + 0.03                                              # not the foot, which stays on the edge of the opening
        m.V[up, 1] = np.minimum(np.minimum(m.V[up, 1], b.side_y(x, z) - by), np.where(off, b.side_y(x, z + 0.10) - 0.012, 9.0))        # (and 10 cm farther up: between two rows the wall leaned out through the skin, 2 mm in the corner over the wing)
    return bag


def stepped_well(bag, at, deep):
    """A well of gear.well() whose roof lies only `deep` metres above its line behind station `at`: deep where the wheels lie, low under the floor of the flight deck where the leg stands.  One cavity, so that nothing
    stands twice where the two depths meet; without the frames under the roof.  -> Bag"""
    W_ = bag.meshes[0][0]
    n = len(W_.V) // 3
    foot, top = W_.V[:n], float(W_.V[2 * n:, 2].max())
    drop = top - deep - float(foot[foot[:, 0] > at, 2].max())
    cols = []                                                                                    # (foot point, height of the roof above it), round the opening; two columns where the line crosses the step
    for a, c in zip(foot, np.roll(foot, -1, 0)):
        cols.append((a, top if a[0] <= at else top - drop))
        if (a[0] - at) * (c[0] - at) < 0:
            m = a + (at - a[0]) / (c[0] - a[0]) * (c - a)
            cols += [(m, top if q[0] <= at else top - drop) for q in (a, c)]
    q, h = A([c[0] for c in cols]), A([c[1] for c in cols])
    roof = np.c_[q[:, :2], h]
    mid = q.mean(0)
    d = np.roll(q, -1, 0) - np.roll(q, 1, 0)
    nn = details.unit(np.cross(d, [0, 0, 1.0]))
    nn = nn if np.sum(nn * (q - mid)) < 0 else -nn                                                # walls face into the well
    out = Bag([(details._grid(A([q, 0.5 * (q + roof), roof]), A([nn, nn, nn])), "gear_bay")])
    down = A([0, 0, -1.0])
    for k in (h > top - 1e-6, h < top - 1e-6):
        i = int(np.argmax(k & ~np.roll(k, 1)))                                                   # its part of the line begins and ends on the step
        ring = np.roll(roof, -i, 0)[np.roll(k, -i)]
        out.add(planar_cap(ring, down), "gear_bay")
    e = roof[(h > top - 1e-6) & (np.abs(q[:, 0] - at) < 1e-6)]
    low = e - [0, 0, drop]
    return out.add(planar_cap(A([low[0], low[1], e[1], e[0]]), A([-1.0, 0, 0])), "gear_bay")


def make_body(P, ctx, b, W):
    deck, cabin, bands = openings(P, b)
    nose, wheel, trough = bays(P)
    lower = lambda R: R[:, 2] - b._fz(R[:, 0])                                          # below the fairing's middle: the hull above it lies over the same plan
    near = lambda R: np.minimum(wheel.sdf(R[:, 0], np.abs(R[:, 1])), trough.sdf(R[:, 0], np.abs(R[:, 1])))
    xl = float(P.lamps.tail_lens)
    holes = [b.opening("nose_bay", nose, "plan", -1), Opening("tail_lens", b.metric(lambda R: xl - R[:, 0]), 0.02),
             Opening("main_bay", b.metric(lambda R: np.maximum(near(R), lower(R))), 0.02)]
    cover = Outline(np.asarray(W._fair["top"])[:-1, [0, 2]])                                     # nor is there any skin under the wing's root fairing (make_wing: under_fairing)
    holes.append(Opening("under_fairing", b.metric(lambda R: np.where(np.abs(R[:, 1]) > 0.3, np.maximum(cover.sdf(R[:, 0], R[:, 2]) + 0.012, np.where(lower(R) < 0, 0.04 - near(R), -1.0)), 1.0)), 0.02))
    pc = b.skin([*deck, *cabin, *bands, *holes], step=0.26, sag=0.0016)
    fus = new_part("fuselage", info={"length": f"{P.dims.length:.2f} m over the tailplane [obs]"})
    fus.add(tidy(pc["skin"], 0.005), "livery_side").add(b.reveal(pc["nose_bay"], 0.025), "gear_bay").add(J.rim_only(b.reveal(pc["main_bay"], 0.025), lambda x, y: np.minimum(wheel.sdf(x, y), trough.sdf(x, y))), "gear_bay")
    fus.add(pc["frame"], "frame_metal")
    for o in bands[1:]:
        fus.add(pc[o.name], "exit_band")
    shield = new_part("windshield").take(*(glazing.glaze(b, o, pc[o.name]) for o in deck))
    panes = new_part("cabin_windows").take(*(glazing.glaze(b, o, pc[o.name]) for o in cabin))
    fus.take(stepped_well(gear.well(b, J.grow(nose, 0.004), float(P.gear.nose_deep[0])), float(P.gear.nose_split) + 0.012, float(P.gear.nose_deep[1])), tail_lens(b, pc["tail_lens"], xl))
    lines = new_part("details_lines", detail=True).take(skin_lines(P, b))
    return b, [*deck, *cabin], [fus, shield, panes, lines]


def tail_lens(b, piece, x):
    """The end of the tail cone: a clear cap over a bright plate with the white position lamp above and the strobe below.  -> Bag"""
    n = grid_count(48, 24)
    ring, c = b.section(np.full(n, x), np.arange(n) / n), A([x, 0.0, 0.5 * float(b.z_top(x) + b.z_bot(x))])
    h = 0.25 * float(b.z_top(x) - b.z_bot(x))
    out = Bag([(piece, "lens"), (planar_cap(ring, (1.0, 0, 0)), "metal")])
    out.take(details.nav_lamp(c + [0.0, 0.0, h], (1.0, 0, 0), "tail", r=0.024, h=0.030, src="[obs] behind the clear end of the tail cone"),
             details.strobe(c - [0.0, 0.0, h], (1.0, 0, 0), "strobeTail", r=0.024, h=0.030, src="[obs] behind the clear end of the tail cone"))
    return out


def skin_lines(P, b):
    """Panel lines, doors, handles, screws of the windshield frame."""
    d, g, q, out = P.doors, P.glazing, P.details, Bag()
    f = float(g.frame)
    out.take(J.frame_line(b, float(d.radome[0]), float(d.radome[1])), *(J.frame_line(b, float(x)) for x in q.joints[1:]))
    out.take(details.outline_seam(b, shape(d.outline, d.r), "side", -1, w=0.006), *(details.handle(*b.on_side(x, z, -1), size=(L, 0.045)) for x, z, L in d.handle))
    out.take(details.outline_seam(b, shape(d.baggage, d.baggage_r), "side", -1, w=0.005))
    hx, hz, r = (float(v) for v in d.exit_size)
    glass = shape(g.shield, g.shield_r)
    for s in (1, -1):
        for gap in (-0.013, -(f - 0.011)):                                                       # two rows of rivets in the metal frame, along its inner and its outer edge
            out.take(rivet_dots(b, glass, s, gap, 0.040, float(g.post)))
        for x in d.exits:                                                                       # over-wing exits: the edge of the panel round two of the windows
            out.take(details.outline_seam(b, Outline.rrect(float(x), float(g.cabin_z), hx, hz, r), "side", s, w=0.005))
    return out


def rivet_dots(b, o, side, gap, pitch, post, r=0.0036):
    """Heads along the outline of a windshield pane in side view, `gap` outside it (negative as in J.skin_path), and up the centre post.  -> Bag (seam)"""
    p, n = J.skin_path(b, o, side, gap)
    k = np.abs(p[:, 1]) > 0.02
    p, n = p[k], n[k]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    k = np.unique(np.searchsorted(s, np.arange(0.5 * pitch, s[-1], pitch)))
    P, N = p[k], n[k]
    x = np.linspace(float(p[:, 0].min()) + 0.03, float(p[:, 0].max()), 400)                        # the post: beside the panes, from the base to the roof
    z = b.top_z(x, np.full(len(x), post + gap))
    m = o.sdf(x, z) < 0
    if m.any():
        x = x[m]
        l_ = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(z[m])))]
        q, nn = b.on_top(np.interp(np.arange(0.5 * pitch, l_[-1], pitch), l_, x), side * (post + gap))
        P, N = np.vstack([P, q]), np.vstack([N, nn])
    out = []
    for c, m in zip(P, N):
        a, l_, m = details.axes_of(m)
        t = 2 * np.pi * np.arange(6) / 6
        out.append(details.fan(c + 0.0005 * m + r * (np.cos(t)[:, None] * a + np.sin(t)[:, None] * l_), m))
    return Bag([(Mesh.merge(out), "seam")])


# ------------------------------------------------------------------------------------------------ wing
def winglet(pf, spec, rows, edge, cap=0.030, around=41):
    """The wing tip and the winglet as one surface: a flat part in which the leading edge turns aft, a tight bend, a plate with straight edges.  spec = (flat length, bend radius, lean outward (deg), height of
    the plate's end above the wing tip); rows = [(length along the tip, how far its leading edge lies aft of the wing tip's, chord)], monotone curves through them; edge = width of the bare metal along the
    plate's leading edge and top.  -> Bag with .surf"""
    flat, R, cant, height = (float(v) for v in spec)
    s1, d = pf.s1, 0.05
    f0, f1 = np.arctan2(float(pf.h(s1) - pf.h(s1 - d)), d), np.radians(90.0 - cant)
    La = R * (f1 - f0)
    L = flat + La + (height - flat * np.sin(f0) - R * (np.cos(f0) - np.cos(f1))) / np.sin(f1)
    q = np.linspace(0, L, 1600)
    st = lambda u: u * u * (3 - 2 * u)
    phi = f0 + (f1 - f0) * np.clip((q - flat) / La, 0, 1)
    r = A(rows, float)
    k = np.where(r[:, 0] > 0.5, L / r[-1, 0], 1.0)
    X, C = (PchipInterpolator(k * r[:, 0], v)(q) for v in (float(pf.x_le(s1)) + r[:, 1], r[:, 2] * float(pf.chord(s1)) / r[0, 2]))
    dq = q[1] - q[0]
    thin = 1 / (1 + (np.maximum(np.gradient(X, q) - np.gradient(X, q)[0], 0) * np.cos(np.radians(30))) ** 2) ** 0.25
    thin = np.convolve(np.pad(thin, 30, mode="edge"), np.ones(61) / 61, "valid")
    thin = 1 + (thin - 1) * np.clip((q - 0.02) / 0.10, 0, 1)                                       # the wing's own section where the tip begins
    integ = lambda f: np.r_[0, np.cumsum(0.5 * (f[1:] + f[:-1]) * dq)]
    Y, Z = s1 + integ(np.cos(phi)), float(pf.h(s1)) + integ(np.sin(phi))
    af, tw0, ct = pf.airfoil(s1), np.radians(float(pf.twist(s1))), C[-1]
    rl = 0.07                                                                                   # the corner at the top of the leading edge

    def fn(uv):
        l_, w = np.clip(uv[:, 0], 0, L), np.clip(uv[:, 1], -1, 1)
        x, u = w * w, np.clip((l_ - flat) / (L - flat), 0, 1)
        e = np.clip((l_ - (L - cap)) / cap, 0, 1)
        le = np.interp(l_, q, X) + 0.24 * ct * (1 - np.sqrt(np.maximum(1 - np.clip((l_ - (L - rl)) / rl, 0, 1) ** 2.6, 0.0)))
        c = np.interp(l_, q, C) - (le - np.interp(l_, q, X))
        lean = np.interp(l_, q, thin) + (1 - np.interp(l_, q, thin)) * np.clip(x / 0.45, 0, 1) ** 0.7      # where the edge runs aft the nose is as blunt square to the edge as elsewhere, so flatter in the sections
        z = (af._c(x) * (1 - 0.6 * u) + np.where(w >= 0, 1.0, -1.0) * af._t(x) * lean * (1 - 0.10 * u) * np.sqrt(np.maximum(1 - e * e, 0.0))) * c
        ph = np.interp(l_, q, phi) - f0 * (1 - st(np.clip(l_ / (flat + La), 0, 1)))
        tw = tw0 * (1 - u)
        a = x * c - pf.ref * c
        dx, dz = pf.ref * c + a * np.cos(tw) + z * np.sin(tw), z * np.cos(tw) - a * np.sin(tw)
        return np.stack([le + dx, np.interp(l_, q, Y) - dz * np.sin(ph), np.interp(l_, q, Z) + dz * np.cos(ph)], -1)
    S = Surf(fn, du=6e-4, dv=2e-4, ulim=(0, L), vlim=(-1, 1))
    if S.N(A([[0.01, 0.6]]))[0, 2] < 0:
        S.sign = -1.0
    # rows along the tip and three strips of columns: paint below, bare metal round the leading edge, paint above; the last rows, within `edge` of the top of the plate, are bare all across
    split, top = flat + 0.75 * La, L - edge
    ls = np.unique(np.r_[np.linspace(0, flat, 7), np.linspace(flat, flat + La, 13), np.linspace(flat + La, top, 9), split])
    up = np.r_[top, np.linspace(L - rl, L - cap, 7), L - cap * (1 - np.sin(np.linspace(0, np.pi / 2, 5)[1:]))]
    p_ = fn(np.stack([np.linspace(0, L - rl, 700), np.zeros(700)], 1))
    line, w = cKDTree(np.vstack([p_, p_[-1] + np.linspace(0, 100, 400)[1:, None] * (p_[-1] - p_[-2])])), np.linspace(0, 1, 801)      # (straight on past the corner)

    def width(l_, sg):
        """Where the metal ends in the row l_ on the side sg of the leading edge (parameter w)."""
        d_ = line.query(fn(np.stack([np.full(801, l_), sg * w], 1)))[0] - np.interp(l_, [0.0, flat], [1.75 * edge, edge])
        k_ = max(int(np.argmax(d_ > 0)), 1)
        return sg * (w[k_] - d_[k_] / (d_[k_] - d_[k_ - 1]) * (w[1] - w[0]))
    ends = A([[width(l_, -1.0), width(l_, 1.0)] for l_ in ls])
    col = np.concatenate([-1 + (ends[:, :1] + 1) * np.linspace(0, 1, 12), ends[:, :1] + np.ptp(ends, 1)[:, None] * np.linspace(0, 1, 11), ends[:, 1:] + (1 - ends[:, 1:]) * np.linspace(0, 1, 12)], 1)      # (rows, 35)

    def strip(l_, c_):
        uv = np.stack([np.repeat(l_, c_.shape[1]), c_.ravel()], 1)
        return details._grid(S.P(uv).reshape(*c_.shape, 3), S.N(uv).reshape(*c_.shape, 3), False)
    k = int(np.argmin(np.abs(ls - split))) + 1
    out = Bag([(strip(ls[a], col[a][:, c]), mt) for a, c, mt in ((slice(0, k), slice(0, 12), "livery_plan"), (slice(0, k), slice(23, 35), "livery_plan"), (slice(k - 1, None), slice(0, 12), "livery_plan"),
                                                                 (slice(k - 1, None), slice(23, 35), "livery_plan"), (slice(None), slice(12, 23), "inlet_lip"))])      # all of it wears the colour of the wing tip
    out.add(strip(up, np.repeat(col[-1:, [*range(12), *range(13, 22), *range(23, 35)]], len(up), 0)), "inlet_lip")
    uv = np.stack([np.zeros(35), col[0]], 1)                                                        # a collar inside the end of the wing: no slit where two rows of points meet
    p0, n0 = S.P(uv), S.N(uv)
    inn = p0 - 0.0015 * n0 - 0.010 * details.u1(A([0.0, np.cos(f0), np.sin(f0)]))
    for c, mt in ((slice(0, 12), "livery_plan"), (slice(12, 23), "inlet_lip"), (slice(23, 35), "livery_plan")):
        out.add(details._grid(A([inn[c], p0[c]]), A([n0[c], n0[c]]), False), mt)
    out.surf, out.far_material, out.far_rows = S, "livery_plan", A([0, 0.17, 0.32, L - 0.22, L])                                      # the rows of the far shape: close together where the leading edge turns
    return out


def lamp_recess(bay, r, W):
    """The back wall of the landing lamp's bay lies along the swept leading edge, the lamp looks forward: its inboard half stood behind the wall.  Here the wall has a round hole in front of the lamp and a tube
    leads from it to the lamp's rim.  bay = Bag of Wing.lamp_bay() with one lamp of radius r; the tube stays inside the skin of the wing W.  -> the Bag"""
    c = next(m.V.mean(0) for m, mt in bay.meshes if mt.startswith("light"))
    i = next(k for k, (_, mt) in enumerate(bay.meshes) if mt == "gloss_black")
    m = bay.meshes[i][0]
    R = 1.28 * r + 0.006
    away = lambda V: np.linalg.norm(V[:, 1:] - c[1:], axis=1)
    V, F, N = m.V, m.F, m.N
    E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1)                      # every edge halved, for a round hole
    e, k = np.unique(E, axis=0, return_inverse=True)
    a, b_, c_ = len(V) + k.ravel().reshape(3, -1)
    V, N = np.vstack([V, V[e].mean(1)]), np.vstack([N, details.unit(N[e].mean(1))])
    m = Mesh(V, np.concatenate([np.stack(t, 1) for t in ((F[:, 0], a, c_), (a, F[:, 1], b_), (c_, b_, F[:, 2]), (a, b_, c_))]), N)
    wall_ = J.trimmed(m, lambda q: away(q.V) - R)
    ring = min((wall_.V[q] for q in boundary_loops(wall_)), key=lambda q: np.abs(away(q) - R).max())
    t = np.arctan2(ring[:, 2] - c[2], ring[:, 1] - c[1])
    q = np.linspace(-np.pi, np.pi, 33)[:-1]
    o = np.argsort(t)
    x = np.interp(q, t[o], ring[o, 0], period=2 * np.pi)
    d = np.stack([0 * q, np.cos(q), np.sin(q)], 1)
    front = np.stack([x, c[1] + R * np.cos(q), c[2] + R * np.sin(q)], 1)
    deep, inner = front.copy(), front - 0.14 * R * d
    k = np.linalg.lstsq(np.stack([np.cos(q), np.sin(q), np.ones(32)], 1), x, rcond=None)[0]       # the wall leans: its edge lies 4 mm outside the edge of the hole and half a millimetre behind the wall
    front = front + 0.004 * d + np.stack([0.004 / R * (k[0] * np.cos(q) + k[1] * np.sin(q)) + 0.0005, 0 * q, 0 * q], 1)
    deep[:, 0], inner[:, 0] = c[0] + 0.008, c[0] + 0.008
    for V in (front, deep, inner):
        V[:, 2] = np.clip(V[:, 2], W.on_skin(V[:, 0], V[:, 1], upper=False)[0][:, 2] + 0.0006, W.on_skin(V[:, 0], V[:, 1])[0][:, 2] - 0.0006)
    bay.meshes[i] = (wall_, "gloss_black")
    fore = np.broadcast_to([-1.0, 0, 0], (2, 32, 3))
    for sg in (1.0, -1.0):                                                                        # both sides show: inboard one looks into the tube, outboard it stands in front of the wall
        bay.add(details._grid(A([front, deep]) - 0.0006 * sg * A([d, d]), sg * A([d, d])), "gloss_black")      # (1.2 mm apart: lib.body.unpinched() takes out sheets that lie back to back)
    return bay.add(details._grid(A([deep, inner]), fore), "gloss_black")


def thin_rings(m, by=2):
    """A surface of details.rev() with every by-th of its columns.  -> Mesh"""
    d = np.linalg.norm(np.diff(m.V, axis=0), axis=1)
    n = int(np.argmax(np.abs(d - d[0]) > 1e-6)) + 1                                               # points of one ring
    rows = sorted({(int(lo), int(hi)) for lo, hi in zip((m.F // n).min(1), (m.F // n).max(1)) if hi > lo})
    V, N = m.V.reshape(-1, n, 3)[:, ::by], m.N.reshape(-1, n, 3)[:, ::by]
    return Mesh.merge([details._grid(V[[i, j]], N[[i, j]]) for i, j in rows])


def hollow(patch, room=0.10):
    """Wing.patch() with three more chord samples at the front of a lower skin that begins far ahead of the upper one: the flap's is hollow there, and one flat step of 0.7 m stood 4 mm above the edge of its end rib."""
    def f(s, x0, x1, upper, **kw):
        xs = kw.get("xs")
        if not upper and xs is not None and len(xs) and callable(x0):
            a = float(np.max(x0(np.asarray(s, float))))
            if xs[0] - a > room:
                kw["xs"] = np.r_[np.linspace(a, xs[0], 5)[1:-1], xs]
        return patch(s, x0, x1, upper, **kw)
    return f


def even_light(W, y0, y1):
    """The skin beside the body is made of straight strips between the stations of the wing: its shape stays, but the light turned by 1 to 2 degrees at every station and showed them as bands.  Between the spans y0
    and y1 the normals run evenly from station to station, at each the mean of its two sides (at the last one that of the straight wing behind it).  The last 8 cm inboard of y0, where the wing climbs into the
    body, keep the normals of y0."""
    raw, k = W.surf.N, np.array([y for y in W.pf.rows[:, 0] if y0 - 1e-9 <= y <= y1 + 1e-9])

    def N(uv):
        uv = np.array(uv, float)
        uv[(uv[:, 0] > k[0] - 0.4) & (uv[:, 0] < k[0]), 0] = k[0]
        out, s = raw(uv), uv[:, 0]
        m = (s >= k[0]) & (s <= k[-1])
        if m.any():
            i = np.clip(np.searchsorted(k, s[m], "right") - 1, 0, len(k) - 2)
            side = lambda y, d: raw(np.stack([y + d, uv[m, 1]], 1))
            at = lambda j: details.unit(np.where((j < len(k) - 1)[:, None], side(k[j], -1e-3), 0.0) * (j > 0)[:, None] + side(k[j], 1e-3))
            t = ((s[m] - k[i]) / (k[i + 1] - k[i]))[:, None]
            out[m] = details.unit((1 - t) * at(i) + t * at(i + 1))
        return out
    W.surf.N = N


def root_fairing(W, q):
    """The fairing between wing and body (Wing.root_fairing), which runs out to a tenth of its size over root_tail[0] metres and ends root_tail[1] metres ahead of the trailing edge: carried on round that edge it
    stood behind it as a few loose slivers, because the floor of the body runs on almost in line with the wing's lower side there."""
    foot, height, (fade, end) = [tuple(float(v) for v in r) for r in q.root], [tuple(float(v) for v in r) for r in q.root_height], (float(v) for v in q.root_tail)
    W.root_fairing(foot, height, steps=9)
    w = np.sqrt(1 - end / float(W.pf.chord(0.9)))
    m, W._fair = wing.junction(W.surf, W.body.implicit, W._root_span() + 1.2 * max(max(r[1:]) for r in foot) + 0.35, W.pf.s0, foot, height, w=np.linspace(-w, w, grid_count(177, 81)), steps=9, cut_off=True, clear=True, fade=fade)
    W._fair_bag.meshes[:] = [(m, "livery_side")]


def under_fairing(W):
    """Round the nose of the wing its skin, bare metal there, sinks under the edge of the root fairing: it lay in it and came through in teeth.  The points under the edge go down by up to 3.5 mm."""
    skin, w, foot = W.skin, W._fair["w"], W._fair["foot_s"]

    def sunk(*a, **k):
        out = skin(*a, **k)
        for m in (out[i] for i in ("skin", "inlet_lip") if out.get(i) is not None):
            s, v = m.UV[:, 0], m.UV[:, 1]
            d = np.clip((np.interp(v, w, foot) - s) / 0.008, 0, 1) * np.clip((0.32 - np.abs(v)) / 0.06, 0, 1)
            m.V = m.V - (0.0035 * d)[:, None] * m.N
        return out
    W.skin = sunk


def make_wing(P, ctx, b):
    q = P.wing
    W = wing.Wing(planform(P), body=b)
    even_light(W, 0.9, 2.10)
    W.patch = hollow(W.patch)
    W.flap = W.fowler_flap(*q.flap, x_lo=tuple(q.flap_lo), x_lip=tuple(q.flap_lip), max=q.flap_max, settings=q.flap_set, travel=(float(q.travel), 0.0), gap=float(q.gap), aft_first=2.0, nose=float(q.flap_nose), tracks=[dict(y=float(y), t=0.012) for y in q.tracks])
    e0, e1, e2 = (float(v) for v in q.flap_ends)
    ail = W.plain(*q.y_aileron, float(q.xh_aileron), "aileron", q.aileron_range, gap=(e2, float(q.gap)))
    y0, y1, xt = q.aileron_tab
    W.tab(ail, y0, y1, xt, gearing=0.0, range=q.aileron_tab_range)
    lid, = W.spoiler(*q.spoiler, open=q.spoiler_open)
    slot, rec, deep = W._cove_curve, W._record(W.flap), wing.SPOILER_PAN
    # room at the two ends of the flap.  Its hinge is swept: going down it swings outboard, by 25 mm where it stands beside the aileron.  Wing takes half of the way of its rear corner back and leaves room for the
    # other half at both ends (86 and 98 mm of daylight with the flap up); but that corner has long left the wing by then.  Here the track carries it `flap_slide` sideways, in step with its angle.
    # flap_ends = air at its inner end, between it and the aileron, between the aileron and the wing ahead of it
    g, t = float(q.gap), W.flap.pivot["travel"]
    W.flap.pivot["travel"], rec["slip"] = (t[0], float(q.flap_slide), t[2]), (e0 - g, e1 - e2 - g)

    def cove(m):
        """The skin between the recess under the spoilers and the bay of the flap up to 3.5 mm thicker, the lip behind it a wedge: they were double sheets 1.3 and 0.8 mm thick, whose two sides level L1 may
        move through each other."""
        f = slot(m)

        def lips(sec):
            """Ahead of the aileron: both lips up to 2.6 mm thick at their root (1 mm at their end); farther out the aileron's nose passes closer."""
            t = np.interp(W._s_of(sec), (7.9, 9.0, 10.0, 10.3), (0.0026, 0.0024, 0.0016, 0.0010)) / sec.chord
            c = np.array(f(sec))
            low, x = np.arange(len(c)) < int(np.argmin(c[:, 0])), c[:, 0]
            a, k = low & (x > 0.7670) & (x < 0.7745), ~low & (x > 0.7690) & (x < 0.7750)
            c[a, 1] = np.maximum(c[a, 1], sec.airfoil.lower(x[a]) + t)
            c[k, 1] = np.minimum(c[k, 1], sec.airfoil.upper(x[k]) - t)
            return c
        if m is not rec:
            return lips if m["type"] == "plain" else f

        def g(sec):
            own, wing.SPOILER_PAN = wing.SPOILER_PAN, deep                                         # the bay stays where Wing lays it under a recess of 9 mm, the recess itself is shallower (below)
            c, s, (y0, y1, x0, x1) = np.array(f(sec)), W._s_of(sec), (float(v) for v in q.spoiler)
            wing.SPOILER_PAN = own
            more = np.interp(s, (2.5, 5.0, 7.0, 7.6), (0.0035, 0.0030, 0.0010, 0.0004))               # (farther out the flap's nose passes closer)
            over = (np.arange(len(c)) > int(np.argmin(c[:, 0]))) & (c[:, 0] > x0 - 0.010 / sec.chord) & (c[:, 0] < x1 + 0.006 / sec.chord)
            if y0 - 0.03 < s < y1 + 0.03:
                c[over, 1] -= more / sec.chord
            root = (np.arange(len(c)) > int(np.argmin(c[:, 0]))) & (c[:, 0] > 0.8730) & (c[:, 0] < 0.8815)      # where the lip begins
            c[root, 1] -= np.interp(s, (2.5, 7.0, 8.5), (0.0022, 0.0016, 0.0012)) / sec.chord
            return c
        return g
    W._cove_curve = cove
    nose, wheel, trough = bays(P)
    W.opening("trough", trough, upper=False, depth=0.02)
    W._tip = winglet(W.pf, q.winglet, q.winglet_rows, float(q.winglet_edge))
    e = A([tuple(float(v) for v in r) for r in q.edge])
    W.boots(e[0, 0], W.pf.s1 + 0.1, e[:, [0, 1]], e[:, [0, 2]], material="inlet_lip", r=0.006)          # from the body to the winglet, round the two lamp windows
    y0, y1, up, low = q.light
    W.take(lamp_recess(W.lamp_bay(y0, y1, up, low, lamps=[(float(q.light_r[0]), "landR", "white", float(q.light_r[1]), "fwd")], r=0.06), float(q.light_r[1]), W))
    y0, y1, up, low = q.lens
    s0, s1, s2 = q.lamps
    W.take(W.lamp_bay(y0, y1, up, low, lamps=[(s0, "strobeR", "white", 0.030, "fwd"), (s1, "navR", "green", 0.020, "fwd"), (s2, None, "green", 0.018, "fwd")], r=0.03))
    root_fairing(W, q)
    under_fairing(W)
    W.belly = under_skin(b, W, (wheel.lo[0] - 0.1, wheel.hi[0] + 0.1, max(wheel.lo[1] - 0.1, 0.02), trough.hi[1] + 0.1))
    out = lambda R: np.minimum(trough.sdf(R[:, 0], R[:, 1]), wheel.sdf(R[:, 0], R[:, 1]))
    mid = lambda V: 0.5 * sum(W.on_skin(V[:, 0], np.abs(V[:, 1]), upper=u)[0][:, 2] for u in (True, False))
    f = lambda m: np.where(m.V[:, 2] < mid(m.V), out(m.V), 1.0)
    W._fair_bag.meshes[:] = [(J.trimmed(m, f), mt) for m, mt in W._fair_bag.meshes]
    # no skin under the root fairing but for its last 12 mm and 5 cm round the wheel bays (4 cm on the hull: where two cuts end in one point the packer takes wing and hull for one piece): what lay deeper was
    # dark and drew dark wedges out over the wing
    w, foot = W._fair["w"], W._fair["foot_s"]
    inner = lambda uv: np.where((uv[:, 1] > w[0]) & (uv[:, 1] < w[-1]), uv[:, 0] - np.interp(uv[:, 1], w, foot) + 0.012, 1.0)
    W._holes.append((Opening("under_fairing", lambda R, uv: np.where(uv[:, 1] < 0, np.maximum(inner(uv), 0.055 - out(R)), inner(uv)), 0.012), "", 0.0))
    edge = 0.5 * (float(wheel.hi[1]) + float(trough.lo[1]))                                          # the two openings are one; the wells have a wall in common
    W.take(flat(gear.well(W.belly, within(J.grow(trough, 0.004).pts, lo=(-9.0, edge)), float(P.gear.bay_deep[1])), 1, edge, False),
           inside(flat(gear.well(W.belly, within(J.grow(wheel, 0.004).pts, hi=(99.0, edge)), float(P.gear.bay_deep[0])), 1, edge, False), b, W.belly))
    W.take(W.seams(ribs=q.ribs, spars=q.spars), tank_panels(W, q.panels))
    # vortex generators on the outer wing, small fins under the leading edge, NACA vent
    y0, y1, xc, n = (float(v) for v in q.generators)
    p, nn = W.on_chord(np.linspace(y0, y1, int(n)), xc)
    W.generators = details.vortex_generators(p, nn, size=(0.055, 0.024), angle=18.0, alternate=False, material="livery_plan")
    for y in (float(v) for v in q.vortilons):
        p, nn = W.on_chord(A([y]), 0.018, upper=False)
        W.generators.add(J.blade(p[0], nn[0], 0.060, 0.170, 55.0, taper=0.30, t=0.08), "livery_plan")
    p, nn = W.on_skin(*q.vent, upper=False)
    W.generators.take(details.louvre(p, nn, n_slots=0, size=(0.22, 0.09)))
    ctx.root = [(9.7, 0.35), (14.6, 0.30)]
    for x, y, k in P.details.wing_louvre:                                                                # two groups of slots behind the leg's door
        p, nn = W.on_skin(float(x), float(y), upper=False)
        W.generators.take(details.louvre(p, nn, n_slots=int(k), size=(0.075, 0.018), pitch=0.036))
    wing.SPOILER_PAN = 0.0068                                                                    # the recess under the spoilers 2 mm shallower: its floor and the bay of the flap below it were a double sheet that
    try:                                                                                         # levels L0 and L1 moved through each other in single places
        parts = W.build(step=0.50, around=73)
    finally:
        wing.SPOILER_PAN = deep
    for m, _ in next(p for p in parts if p.id == "details_tracks_R").meshes:                     # the track plates stay clear of the recess under the spoilers
        P_, _n = W.on_skin(m.V[:, 0], m.V[:, 1])
        m.V[:, 2] = np.minimum(m.V[:, 2], P_[:, 2] - 0.030)
    J.spoiler_panels(W, lid, q.spoiler, 3)
    right = next(p for p in parts if p.id == "wing_R")
    right.add(J.shroud_end(W, W.flap, float(q.xh_aileron) - 0.05), "livery_plan").add(J.bay_end(W, W.flap, ail), "livery_plan")
    J.bay_rims(W, right, lambda x, y: np.minimum(wheel.sdf(x, y), trough.sdf(x, y)))
    W.flap.meshes[:] = [(Mesh(m.V + [0.002, 0.0, -0.0026], m.F, m.N), mt) for m, mt in W.flap.meshes]          # some air between its nose and the shroud's lip: a flap of 6 m lies closer than L0 is exact
    J.ease(W.flap)
    parts = J.fixed_tab(parts, "aileron_tab_R", "aileron_R")
    dark_ends(right, (float(q.flap[0]), float(q.flap[1])))
    dark_ends(next(p for p in parts if p.id == "aileron_R"), (float(q.y_aileron[0]) + e2,))
    return W, both([q for p in parts for q in (J.fine(p, 0.170, ("gloss_black",)) if p.id == "wing_R" else [p])])


def dark_ends(part, spans, material="seal"):
    """The upright walls of a part at the butt lines `spans`, beside the ends of the flap, dark: in the sun they stood in its joints as white lines."""
    for m, mt in list(part.meshes):
        if mt != "livery_plan":
            continue
        k = np.zeros(m.nf, bool)
        for y in spans:
            k |= (np.abs(m.V[m.F][..., 1] - y) < 2e-4).all(1)
        if k.any():
            part.add(Mesh(m.V, m.F[k], m.N, m.UV), material)
            m.F = m.F[~k]


def tank_panels(W, spec):
    """The row of oval access panels of the fuel tanks in the lower side of the wing.  spec = (first span, last span, number, chord share at both, half length along the row, half width).  -> Bag (seam)"""
    y0, y1, n, a, c, hs, hx = (float(v) for v in spec)
    out, t = Bag(), 2 * np.pi * np.arange(28) / 28
    r = (np.abs(np.cos(t)) ** 3 + np.abs(np.sin(t)) ** 3) ** (-1 / 3)
    for y in np.linspace(y0, y1, int(n)):
        xc = a + (c - a) * (y - y0) / (y1 - y0)
        s = y + hs * r * np.cos(t)
        x = W.pf.x_le(s) + (xc + 0.0) * W.pf.chord(s) + hx * r * np.sin(t)
        w = -np.sqrt((x - W.pf.x_le(s)) / W.pf.chord(s))
        out.take(details.seam(W.surf, np.stack([s, w], 1), w=0.0030, closed=True, own=True))
    return out


# ------------------------------------------------------------------------------------------------ tail
def rudder(F, q, b):
    """The rudder of the fin F.  Its section goes on unchanged down to its lower edge q.rudder_foot = [(front corner), (kink), (end on the trailing edge)] (x, z): from the front corner at the lip of the fin to the
    kink that edge is square to the hinge, so that it slides along itself when the rudder turns, and the fixed skin of the fin runs on behind its lip up to 1 cm below it; behind the kink the rudder hangs free
    over the tail cone.  -> Part rudder"""
    pf, (z0, z1), gap, slot = F.pf, (float(v) for v in q.z_rudder), float(q.rudder_gap), 0.008
    p = F.plain(z0, z1, tuple(q.xh_rudder), kind="rudder", range=q.rudder_range, gap=gap, slot=slot, root_open=True)
    m = F._record(p)
    m["lo"], m["up"] = ((lambda s, f=f: f(s) - 0.004 / pf.chord(s)) for f in (m["lo"], m["up"]))      # the lips 4 mm farther ahead: at full rudder its round nose grazed them
    F._refair()                                                                                 # the root fairing ends at the same place
    (xc, zc), (xk, zk), (xe, ze) = (tuple(float(v) for v in r) for r in q.rudder_foot)
    axis = A(p.pivot["axis"], float)
    fall = float(axis[0] / axis[2])                                                             # of the edge ahead of the kink, metres down per metre aft
    zk, zb = zc - (xk - xc) * fall, z0 + gap                                                     # zb: where the rudder that Wing builds ends
    le, ch = (lambda z: np.asarray(pf.x_le(z), float)), (lambda z: np.asarray(pf.chord(z), float))
    te = lambda z: le(z) + ch(z)

    def half(x, z):
        """Half thickness of the rudder at the points (x, z): the skin of the fin, ahead of the tangent point the round nose about the hinge."""
        x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
        t = lambda u: pf.camber_thickness(z, u)[1] * ch(z)
        xh, xu = (le(z) + ch(z) * np.asarray(k(z), float) for k in (m["xh"], m["mu"]))
        r = np.hypot(xu - xh, t((xu - le(z)) / ch(z)))
        return np.where(x < xu, np.sqrt(np.maximum(r * r - (x - xh) ** 2, 0.0)), t(np.clip((x - le(z)) / ch(z), 0, 1)))

    def sides(X, Z):
        """The two sides over a grid of points (x, z).  -> [Mesh]"""
        e = 2e-4
        T = half(X, Z)
        back, up = (half(X - e, Z) - half(X - 2 * e, Z)) / e, (half(X, Z + e) - half(X, Z - e)) / (2 * e)
        N = np.stack([-back, np.ones(X.shape), -up], -1)
        N /= np.linalg.norm(N, axis=-1, keepdims=True)
        return [details._grid(np.stack([X, sg * T, Z], -1), N * [1, sg, 1], False) for sg in (1.0, -1.0)]

    def across(x, z, h, n):
        """A strip from side to side along the line (x, z), h = its half width, facing n."""
        return details._grid(np.stack([np.stack([x, sg * h, z], -1) for sg in (1.0, -1.0)]), np.broadcast_to(A(n, float), (2, len(x), 3)), False)
    # ---- the fixed skin behind the lip, below the edge that is square to the hinge, closed on top; its lid goes on forward under the round nose of the rudder
    lift = 0.010 * np.hypot(1.0, fall)
    lid = lambda x: zc - lift - (x - xc) * fall
    lip = lambda z: le(z) + ch(z) * np.asarray(m["up"](z), float)
    zt = zc
    for _ in range(20):
        zt = float(lid(lip(zt)))
    z = np.linspace(float(b.z_top(xk)) - 0.055, zt, 7)
    u = np.linspace(0, 1, 9)
    X = lip(z)[:, None] + u * (xc + (zc - lift - z) / fall - lip(z))[:, None]
    share, bag = (X - le(z)[:, None]) / ch(z)[:, None], Bag()
    for sg in (1.0, -1.0):
        uv = np.stack([np.repeat(z, len(u)), sg * np.sqrt(share).ravel()], 1)
        bag.add(details._grid(F.surf.P(uv).reshape(*X.shape, 3), F.surf.N(uv).reshape(*X.shape, 3), False), F.material)
    x = X[::-1, -1]                                                                             # along the edge of that skin, from the lip aft
    bag.add(across(x, lid(x), pf.camber_thickness(lid(x), (x - le(lid(x))) / ch(lid(x)))[1] * ch(lid(x)), axis), F.material)
    x = np.linspace(xc - 0.16, x[0], 9)
    skin_ = pf.camber_thickness(lid(x), (x - le(lid(x))) / ch(lid(x)))[1] * ch(lid(x))
    xh, xu = (le(lid(x)) + ch(lid(x)) * np.asarray(k(lid(x)), float) for k in (m["xh"], m["mu"]))
    r = np.hypot(xu - xh, pf.camber_thickness(lid(x), (xu - le(lid(x))) / ch(lid(x)))[1] * ch(lid(x))) + slot + 0.002
    w = np.minimum(np.sqrt(np.maximum(r * r - (x - xh) ** 2, 0.0)), skin_ - 0.0008)
    w[-1] = skin_[-1]
    bag.add(across(x, lid(x), w, axis), F.material)
    F.take(bag)

    def foot():
        """What of the rudder lies below zb: its columns stand on the points of the lower rim of the rest and keep their share of the chord."""
        p.meshes[:] = [(g, mt) for g, mt in p.meshes if np.abs(g.V[:, 2] - zb).max() > 1e-6]     # without its lower lid
        V = np.vstack([g.V for g, _ in p.meshes])
        V = V[(np.abs(V[:, 2] - zb) < 1e-6) & (V[:, 1] >= -1e-9)]
        V = V[np.unique(np.round(V[:, 0], 5), return_index=True)[1]]
        s = (V[:, 0] - le(zb)) / ch(zb)
        zs = np.r_[np.linspace(zb, zk, 9), np.linspace(zk, ze, 14)[1:]]
        edge = np.where(zs >= zk, xc + (zc - zs) / fall, xk + (zk - zs) / (zk - ze) * (xe - xk))
        if edge[0] > V[0, 0] + 1e-3:
            raise ValueError(f"rudder: at the height {zb:.3f} its lower edge ({edge[0]:.4f}) lies behind the front of its nose ({V[0, 0]:.4f}): raise z_rudder")
        X = np.clip(le(zs)[:, None] + s * ch(zs)[:, None], edge[:, None], te(zs)[:, None])
        X[0], X[-1] = V[:, 0], te(ze)
        out = Bag([(g, F.material) for g in sides(X, np.repeat(zs[:, None], len(s), 1))])
        x = np.maximum(edge, V[0, 0])
        x[-1] = te(ze)
        d = details.u1(A([zk - ze, 0.0, xe - xk]))
        k = 9
        return out.add(across(x[:k], zs[:k], half(x[:k], zs[:k]), -axis), F.material).add(across(x[k - 1:], zs[k - 1:], half(x[k - 1:], zs[k - 1:]), -d), F.material)
    F._late.append(lambda: p.take(foot()))
    return p


def make_tail(P, ctx, b):
    q = P.tail
    F = tail.fin(wing.Planform(q.fin, [(z, naca4c(0, 0, t)) for z, t in q.t_fin], axis="z"), body=b, tip=None, fairing=dict(foot=float(q.root[0]), height=float(q.root[1])))
    rudder(F, q, b)
    F.take(J.fin_lid(F))                                                                      # the fin is as wide as the bullet that sits on it
    z0, z1, w = (float(v) for v in q.fin_edge)
    F.boots(z0, z1, 0.085, 0.085, material="inlet_lip", r=w)
    B = J.bullet_body(q)
    H = tail.stabiliser(wing.Planform(q.stab, [(y, naca4c(0, 0, float(t))) for y, t in zip((0.0, 4.45), q.t_stab)]), body=B, tip_kw=dict(zip(("length", "rake", "te"), (float(v) for v in q.stab_tip))), fairing=dict(foot=0.040, height=0.040, steps=9))
    H._tip = Bag([(H._tipsurf[0].grid(np.linspace(0, np.pi / 2, grid_count(15, 7)), np.linspace(-1, 1, grid_count(49, 25))), H.material)])      # a third of the points of Wing.tip(): the tip is 0.43 m long
    y0, y1, xt = q.elevator_tab
    el = tail.elevator(H, *q.y_elevator, tuple(q.xh_elevator), q.elevator_range, tab=dict(y0=y0, y1=y1, xt=xt, gearing=0.0, range=q.elevator_tab_range), tab_side="both", gap=float(q.gap))
    y0, y1, up, low = q.edge
    H.boots(float(y0), float(y1), float(up), float(low), material="inlet_lip", r=0.006)
    H.take(H.seams(ribs=(1.2, 2.6), spars=(0.22,)))
    F.take(F.seams(ribs=(2.55, 3.75), spars=(0.20,)))
    parts = F.build(step=0.60, around=73) + H.build(step=0.80, around=73)[:1] + el               # (straight along the span: few rows, or the hollows ahead of the hinges stay full of them in L2)
    parts += [J.split_bullet(B, q, F, H, parts), tail.dorsal(b, F, q.dorsal, half=[tuple(r) for r in q.dorsal_half], foot=0.06)]
    bare_ridge(parts[-1], q)
    parts[-1].take(ram_intakes(b, q))
    return parts, F, H, B


def bare_ridge(part, q):
    """The bare metal of the fin's leading edge runs on along the ridge of the dorsal fin, from station x to its end, `w` metres deep on both sides."""
    x0, w = (float(v) for v in q.dorsal_edge)
    top, S = A([tuple(float(v) for v in r) for r in q.dorsal]), part.surf
    x = np.linspace(x0 - 0.3, float(top[-1, 0]) + 0.4, 900)
    end = (top[-1, 1] - top[-2, 1]) / (top[-1, 0] - top[-2, 0])                                    # past its end the line runs on along the fin
    z = np.where(x < top[-1, 0], PchipInterpolator(top[:, 0], top[:, 1])(np.minimum(x, top[-1, 0])), top[-1, 1] + (x - top[-1, 0]) * end)
    near = cKDTree(np.stack([x, z], 1))
    f = lambda P, uv: np.maximum(near.query(P[:, [0, 2]])[0] - w, 0.8 * (x0 - P[:, 0]))
    i = next(k for k, (m, mt) in enumerate(part.meshes) if mt == "livery_side" and m.UV is not None)
    metal, paint = cut(S, refine(S, part.meshes[i][0], [(f, 0.03)], levels=3), f)
    part.meshes[i:i + 1] = [(metal, "inlet_lip"), (paint, "livery_side")]


def ram_intakes(b, q):
    """The two fairings that lean against the foot of the fin, one a side; the upper part of their raked front end takes in cooling air.  spec = (first station, last station, height of the top, half width at
    the front, distance of the opening from the middle, its height).  -> Bag"""
    x0, x1, zt, half, w, h = (float(v) for v in q.intakes)
    ridge = A([tuple(float(v) for v in r) for r in q.dorsal])
    u = np.linspace(0, 1, grid_count(17, 9))
    t = np.linspace(0, 0.5 * np.pi, grid_count(17, 11))
    n = 3.6
    c, s = np.cos(t) ** (2 / n), np.sin(t) ** (2 / n)                                             # from the hull (t = 0) up and over to the ridge
    rows = []
    for v in u:
        x, y = x0 + (x1 - x0) * v, half * (1 - 0.80 * v * v)
        low = float(b.top_z(A([x]), A([y]))[0]) - 0.03
        top = min(zt, float(np.interp(x, ridge[:, 0], ridge[:, 1])) - 0.02) - 0.05 * v
        z = low + (top - low) * s
        rows.append(np.stack([x + (1 - v) * 0.55 * (z - low - 0.03), y * c, z], 1))
    R = A(rows)
    m = details.surface(R, False, A([0, 0.6, 0.8]))
    front = A([-1.0, 0, 0.55]) / np.hypot(1.0, 0.55)
    ring = np.vstack([R[0], [R[0][-1][0] - 0.55 * (R[0][-1][2] - R[0][0][2]), 0.0, R[0][0][2]]])
    low, top = float(R[0][0][2]), float(R[0][-1][2])

    def mouth(d):
        """The opening d metres larger all round than its edge: outside and above it follows the fairing, 22 mm inside of it."""
        a, b = half - 0.022 + d, top - low - 0.022 + d
        t0 = np.arcsin(np.clip((top - 0.022 - h - d - low) / b, 0, 1) ** (n / 2))
        t1 = np.arccos(np.clip((w - d) / a, 0, 1) ** (n / 2))
        q = np.linspace(t0, t1, 14)
        y, z = np.r_[a * np.cos(q) ** (2 / n), w - d], low + np.r_[b * np.sin(q) ** (2 / n), top - 0.022 - h - d - low]
        return np.stack([R[0][0][0] + 0.55 * (z - low), y, z], 1)
    hole, big = mouth(0.0), mouth(0.012)
    lip = hole + 0.006 * front
    wide = (2, len(hole), 3)
    g = Bag([(m, "livery_side"), (planar_cap(ring, front), "livery_side"), (details._grid(A([big, lip]), np.broadcast_to(front, wide)), "livery_side"),
             (details._grid(A([lip, hole - 0.004 * front]), -np.broadcast_to(details.unit(hole - hole.mean(0)), wide)), "livery_side"),
             (details.fan(hole + 0.0015 * front, front), "inlet_dark")])
    return Bag().take(g, g.mirrored())


# ------------------------------------------------------------------------------------------------ engines
class Reverser(Engine):
    """Engine with the bare rear end of this type: behind the painted cowl the two shells of the thrust reverser, polished, end in an opening whose sides are cut back; deep inside the lobed mixer and the plug.
    rear = dict(bare=where the metal begins, notch=(length of the cowl, how far its sides are cut back, wall), mixer=(end, radius, plug radius, plug length), beam=..., shield=...)"""

    def __init__(self, *a, rear, **kw):
        self.rear = rear
        super().__init__(*a, **kw)

    def lip_at(self, t):
        """Station of the rear edge over the share of a turn t: aft on top and below, cut back at both sides."""
        s1, deep, _ = self.rear["notch"]
        return s1 - deep * np.abs(np.sin(2 * np.pi * np.asarray(t, float))) ** 1.6

    def build(self, side="R", seams=(), step=0.1, around=72):
        out, fan = super().build(side, seams=[], step=step, around=around)
        S, bare = self._side_surf(side), float(self.rear["bare"])
        wallt = float(self.rear["notch"][2])
        i = next(k for k, (_, mt) in enumerate(out.meshes) if mt == "livery_side")
        ts = np.linspace(0, 1, grid_count(around, 24) + 1)
        fore = S.grid(np.linspace(self.s0, bare, max(8, int((bare - self.s0) / step))), ts)
        out.meshes[i] = (Mesh(fore.V, fore.F, fore.N), "livery_side")
        edge = lambda P, uv: uv[:, 0] - self.lip_at(uv[:, 1])
        g = S.grid(np.linspace(bare, self.s1 - 1e-6, max(6, int((self.s1 - bare) / step))), ts)
        shell, _ = cut(S, refine(S, g, [(edge, 0.02)], levels=4), edge)
        V, N = shell.V, shell.N
        out.add(Mesh(V, shell.F, N), "bucket_metal")
        # the wall's thickness along the rear edge, the inside as far as one sees it
        rim = wall(shell, wallt)
        out.add(rim, "bucket_metal").add(Mesh(V - wallt * N, shell.F, N).flipped(), "nozzle_wall")
        p, e, u, o = self._axes(side)
        n = 40 if fast() else 56
        r1 = float(self.radius(bare)) - wallt
        xm, rm, rp, lp = (float(v) for v in self.rear["mixer"])
        out.add(details.rev([(bare + 0.03, r1), (xm - 0.52, rm * 1.42)], p, e, n), "nozzle_wall").add(details.rev([(xm - 0.52, rm * 1.42), (xm - 0.52, 0.0)], p, e, n), "exhaust_soot")
        for q in seams:
            uv = np.stack([np.full(len(ts), float(q)), ts], 1) if np.ndim(q) == 0 else np.stack([np.linspace(q[0], q[1], 40), np.full(40, q[2] / 360.0)], 1)
            out.add(details.strip_on(S, uv, 0.0040, 0.0006), "seam")
        out.take(self.mixer(side))
        return [out, fan]

    def mixer(self, side, lobes=12):
        """Lobed mixer (a sheet with a thickness) and the plug behind the turbine.  -> Bag"""
        p, e, u, o = self._axes(side)
        xm, rm, rp, lp = (float(v) for v in self.rear["mixer"])
        th = np.linspace(0, 2 * np.pi, 5 * lobes, endpoint=False)
        er = np.cos(th)[:, None] * u + np.sin(th)[:, None] * o
        x = A([0.0, 0.6, 1.0])
        q = 0.5 + 0.5 * np.cos(lobes * th)
        q = q * q * (3 - 2 * q)
        r = rm * (1.0 + (x[:, None] ** 1.6) * (0.30 * q - 0.24 * (1 - q)))
        G = p + (xm - 0.45 * (1 - x))[:, None, None] * e + r[..., None] * er
        mid = ("from", p + (xm - 0.2) * e)
        a, bk = details.surface(G, True, mid), details.surface(G - 0.006 * er, True, mid).flipped()
        ring = details._grid(A([G[-1], G[-1] - 0.006 * er]), np.broadcast_to(e, (2, len(th), 3)))
        plug = details.rev([(xm - 0.50, 0.92 * rp)] + [(xm - 0.10 + lp * k, rp * (1 - k ** 1.8)) for k in np.linspace(0, 1, 6)], p, e, 20)
        return Bag([(a, "mixer_metal"), (bk, "mixer_metal"), (ring, "mixer_metal"), (plug, "mixer_metal")])


def actuator_beam(n, side, spec, bare):
    """The housing of the reverser's linkage along the outboard side of the engine: painted where it rises out of the cowl, bare metal behind.  spec = (start, end, half height, how far it stands out).  -> Bag"""
    s0, s1, h, d = (float(v) for v in spec)
    p, e, u, o = n._axes(side)
    s = np.unique(np.r_[np.linspace(s0, bare, grid_count(9, 5)), np.linspace(bare, s1 - 0.10, grid_count(9, 5)), s1 - 0.10 * (1 - np.sin(np.linspace(0, np.pi / 2, grid_count(7, 4))))])
    t = 2 * np.pi * np.arange(grid_count(32, 24)) / grid_count(32, 24)
    r = (np.abs(np.cos(t)) ** 5 + np.abs(np.sin(t)) ** 5) ** (-1 / 5)
    v = np.clip((s - s0) / (bare - s0), 0, 1)
    rise_ = v * v * (3 - 2 * v)
    end = np.sqrt(np.clip(1 - np.clip((s - (s1 - 0.10)) / 0.10, 0, 1) ** 2, 0.02, 1))
    half, outw = h * (0.04 + 0.96 * rise_ ** 0.8) * end, d * rise_ * (0.55 + 0.45 * end) + 0.002
    R = n.radius(np.minimum(s, n.s1))
    rows = []
    for si, hi, oi, ri in zip(s, half, outw, R):
        z = hi * r * np.cos(t)
        skin = np.sqrt(np.maximum(ri * ri - z * z, 1e-6))                                             # the cowl's own round behind it
        y = np.where(np.sin(t) >= 0, skin + oi * np.minimum(1.0, r * np.sin(t)), skin - 0.030)
        rows.append(p + si * e + z[:, None] * u + y[:, None] * o)
    X = A(rows)
    k = int(np.argmin(np.abs(s - bare)))

    def m(i, j):
        """The rings i .. j as a skin whose normals look away from their middle."""
        g = details.surface(X[i:j + 1], True, o)
        c = X[i:j + 1].mean(1)[np.arange(len(g.V)) // X.shape[1]]
        return g if np.sum((g.V - c) * g.N) > 0 else g.flipped()
    out = Bag([(m(0, k), "livery_side"), (m(k, len(s) - 1), "bucket_metal"), (planar_cap(X[-1], e), "bucket_metal")])
    c = p + (bare + 0.26) * e + (float(n.radius(bare + 0.26)) + d + 0.0015) * o                        # oval cover of its bearing
    w = 2 * np.pi * np.arange(24) / 24
    oval = lambda k: c + 0.230 * np.cos(w)[:, None] * e + 0.042 * np.sin(w)[:, None] * u - k * o
    return out.add(details.fan(oval(0.0), o), "metal_dark").add(details._grid(A([oval(0.0), oval(0.020)]), np.broadcast_to(details.unit(oval(0.0) - c), (2, 24, 3))), "metal_dark")


def heat_shield(n, side, spec):
    """The curved plate between the nozzle and the body that keeps the reversed jet off the hull: spec = (start, end, radius about the engine's axis, half angle (deg)).  -> Bag"""
    s0, s1, r, a = (float(v) for v in spec)
    p, e, u, o = n._axes(side)
    S = Surf(lambda uv: p + uv[:, :1] * e + r * (np.cos(uv[:, 1:]) * -o + np.sin(uv[:, 1:]) * u), du=1e-4, dv=1e-4, ulim=(s0, s1), vlim=(-np.radians(a), np.radians(a)))
    if S.N(A([[0.5 * (s0 + s1), 0.0]]))[0] @ o < 0:                                                   # its face looks at the jet
        S.sign = -1.0
    half = r * np.radians(a)
    o2 = Outline.rrect(0.5 * (s0 + s1), 0.0, 0.5 * (s1 - s0), half, 0.16)
    g = lambda P, uv: o2.sdf(uv[:, 0], r * uv[:, 1])
    m, _ = cut(S, refine(S, S.grid(np.linspace(s0, s1, 9), np.linspace(-np.radians(a), np.radians(a), 9)), [(g, 0.02)], levels=4), g)
    face, back = Mesh(m.V, m.F, m.N), Mesh(m.V - 0.014 * m.N, m.F, m.N).flipped()
    return Bag([(face, "metal_dark"), (back, "bucket_metal"), (wall(m, 0.014), "bucket_metal")])


def behind_shield(pylon, n, side, spec):
    """The rear end of a pylon pressed back behind the heat shield of heat_shield(): it stood through it and showed inside the jet.  The foot that this lifts off the cowl gets a skirt down to
    the cowl again, as far as the shield, and a dark wall across its end there.  -> the Part"""
    s0, r = float(spec[0]), float(spec[2]) + 0.008                                                 # in the middle of the plate: behind it a slit stayed open
    p, e, u, o = n._axes(side)
    at = lambda V: (V - p) @ e

    def press(V):
        s = at(V)
        out = V - p - s[:, None] * e
        d = np.linalg.norm(out, axis=1)
        f = np.clip((s - s0 + 0.25) / 0.20, 0, 1)                                                  # over 20 cm, which end 5 cm ahead of the shield
        return V + ((np.maximum(d, r) - d) * f * f * (3 - 2 * f) / np.maximum(d, 1e-6))[:, None] * out
    q = welded(Mesh.merge([m for m, _ in pylon.meshes]))
    far = lambda V: np.linalg.norm(V - p - at(V)[:, None] * e, axis=1)
    foot = min((q.V[k] for k in boundary_loops(q)), key=lambda V: far(V).mean())
    ends, skirt = [], []
    for a, b in zip(foot, np.roll(foot, -1, 0)):                                                   # along the foot, straight from corner to corner as the skin itself
        (a1, b1), (sa, sb) = press(A([a, b])), at(A([a, b]))
        if min(sa, sb) >= s0 or max(np.linalg.norm(a1 - a), np.linalg.norm(b1 - b)) < 1e-5:
            continue
        if max(sa, sb) > s0:
            k = (s0 - sa) / (sb - sa)
            c, c1 = a + k * (b - a), a1 + k * (b1 - a1)
            ends.append((c, c1))
            a, a1, b, b1 = (c, c1, b, b1) if sa > s0 else (a, a1, c, c1)
        skirt.append((a, b, b1, a1))
    for m, _ in pylon.meshes:
        m.V = press(m.V)
    mid, V, N = float((foot.mean(0) - p) @ u), [], []
    into = lambda x: x - 0.010 * details.unit((x - p - (x - p) @ e * e)[None])[0]                   # 1 cm into the cowl
    for a, b, b1, a1 in skirt:
        c = A([into(a), into(b), b1, a1])
        w = details.unit(np.cross(c[2] - c[0], c[3] - c[1])[None])[0]
        N.append(w if (w @ u) * (0.5 * (a + b - 2 * p) @ u - mid) > 0 else -w)                     # it looks away from the pylon's middle
        V.append(c if N[-1] is w else c[::-1])
    k = 4 * np.arange(len(V))[:, None]
    pylon.add(Mesh(np.concatenate(V), np.vstack([k + [0, 1, 2], k + [0, 2, 3]]), np.repeat(N, 4, 0)), "livery_side")
    ang = sorted(float(np.arctan2((x - p) @ u, -(x - p) @ o)) for x, _ in ends)
    w = np.linspace(ang[0] + 0.0005, ang[-1] - 0.0005, 9)
    ring = lambda k: p + (s0 - 0.001) * e + k * (np.cos(w)[:, None] * -o + np.sin(w)[:, None] * u)
    G = np.stack([ring(float(n.radius(s0)) - 0.02), ring(r)])
    cap = details._grid(G, np.broadcast_to(e, G.shape), closed=False)
    pylon.add(cap, "metal_dark")
    return pylon


def make_engines(P, ctx, b):
    q = P.nacelle
    p0, p1 = A(q.lip_p, float), A(q.exit_p, float)
    rh, rt, xo, xi = (float(v) for v in q.lip)
    dia, bare = float(q.fan_dia), float(q.bare)
    n = Reverser(p0, p0 - p1, q.stations, lip=dict(r=rh, throat=rt, x=(xo, xi)), duct=dict(x=float(q.fan_x), r=0.5 * dia), fan=dict(dia=dia, n=int(q.blades), hub=float(q.hub), nose="coniptical", nose_len=float(q.spinner), spiral=False, detail=1 if ctx.fast else 2, **{k: float(v) if k == "edge" else v for k, v in q.fan_kw.items()}),
                 nozzle=dict(x=(float(q.notch[0]) - 0.3, float(q.notch[0])), r=(0.3, 0.5), plug=(0.1, 0.3), kind="mixed"), rear=dict(bare=bare, notch=tuple(q.notch), mixer=tuple(q.mixer)),
                 scoop=[dict(at=(q.scoop[0], q.scoop[1]), size=tuple(q.scoop[2:])), dict(at=(q.drain[0], q.drain[1]), size=tuple(q.drain[2:]))])
    n._nozzle = lambda *a: None                                                                    # Reverser.build() draws the rear end itself
    js = [float(v) for v in q.joints]
    x, cb, cn, t, zb, zn, sweep, f = (float(v) for v in q.pylon)
    out = []
    for s in "RL":
        cowl, fan = n.build(s, seams=(*js, (js[0], js[-1], 104.0), (js[0], js[-1], 250.0)), step=float(q.step), around=int(q.around))
        fan.detail = True                                                                     # far away the dark end of the inlet stands for it
        cowl.take(actuator_beam(n, s, q.beam, bare), heat_shield(n, s, q.shield))
        inner = new_part(f"details_nozzle_{s}", detail=True).take(Bag([(m, mt) for m, mt in cowl.meshes if mt == "mixer_metal"]))
        cowl.meshes[:] = [(m, mt) for m, mt in cowl.meshes if mt != "mixer_metal"]
        out += [cowl, fan, inner, behind_shield(nacelle.pylon(n, b, (cb, cn), t, x, z=zb, sweep=sweep, side=s, fairing=f, z_nacelle=zn), n, s, q.shield)]
    return out, n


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
    ck.take(interior.panel(b, x, z0, z1, displays=[(v, z1 - 0.19, 0.20, 0.20) for v in (-0.65, -0.40, -0.13, 0.13, 0.40, 0.65)]), interior.glareshield(b, *(float(v) for v in q.shield)))
    for s in (-1, 1):
        ck.take(interior.yoke((x + 0.27, s * float(q.crew[1]), z1 - 0.32), w=0.33))
    ck.take(J.deck_fittings(P, b, z))
    wall_ = Outline.rrect(0.0, z + 0.90, 0.32, 0.90, 0.10)                                        # the bulkhead behind the flight deck, with a doorway
    lin.take(interior.cabin_lining(b, 2.02, float(q.rear), [(2.02, float(q.nose_floor)), (float(q.step), z)], offset=0.038, openings=panes, step=0.20, around=52, bulkheads=(float(q.rear) - 0.01,), grow=-0.003), interior.bulkhead(b, float(q.divider), z0=z, door=wall_, gap=0.042))
    return [ck, st, lin]


# ------------------------------------------------------------------------------------------------ gear, parked axes
def twin_tyres(part, axle, twin, d, w, rim, n, grooves):
    """The tyres of a twin axle drawn anew, n segments round.  Their grooves are strips on a smooth tread, which end with level L0: cut into it they were half of the triangles of the six tyres, each of which
    also has a round copy for the air."""
    part.meshes[:] = [(m, mt) for m, mt in part.meshes if not mt.startswith("tire")]
    for s in (-1, 1):
        for m, mt in gear.tyre(axle + [0, 0.5 * s * float(twin), 0], axle[2], w, 0.5 * float(rim), grooves=grooves, squat=0.5 * d - axle[2], n=n).meshes:
            if mt == "tire":                                                                      # (both walls, the inboard one first; every second row of the round is enough)
                h = m.nv // 2 if hasattr(m, "nv") else len(m.V) // 2
                for V, N in ((m.V[:h], m.N[:h]), (m.V[h:], m.N[h:])):
                    c = 7 if fast() else 11
                    V, N = V.reshape(c, -1, 3), N.reshape(c, -1, 3)
                    k = [0, 2, 3, 6] if fast() else [0, 2, 4, 5, 7, 10]
                    k = k if np.ptp(V[0][:, 2]) < np.ptp(V[-1][:, 2]) else [c - 1 - i for i in k[::-1]]
                    part.add(details._grid(V[k], N[k]), mt)
            if mt == "tire_tread":
                r, k = (3 if fast() else 4), len(grooves) + 1
                V, N = m.V.reshape(k * r, -1, 3), m.N.reshape(k * r, -1, 3)
                rows = [r * i + j for i in range(k) for j in ((0, r - 1) if 0 < i < k - 1 else (0, 1, r - 1) if i else (0, r - 2, r - 1))]
                part.add(details._grid(V[rows], N[rows]), mt)
                for i in range(k - 1):                                                            # from the last row of one rib to the first of the next
                    e = [r * i + r - 1, r * (i + 1)]
                    P_ = V[e] + 0.0004 * N[e]
                    P_[..., 2] = np.maximum(P_[..., 2], 0.0002)
                    part.add(details._grid(P_, N[e]), "seam_tire")


def plain_holes(web):
    """gear._web() with 12 corners a hole instead of 16 (1 mm off the circle): six wheels with 12 holes a face took 7,000 triangles of level L1."""
    if getattr(web, "plain", False):
        return web

    def f(*a, **k):
        was, gear.fast = gear.fast, lambda: True
        try:
            return web(*a, **k)
        finally:
            gear.fast = was
    f.plain = True
    return f


def make_gear(P, ctx, b, W):
    q, att = P.gear, ctx.att
    nose_o, wheel, trough = bays(P)
    dm, wm = float(q.tyre_main), float(q.width_main)
    ax = A([q.main[0], q.main[1], q.axle_main], float)
    T = att.point(A([*q.trunnion], float))
    # the leg turns about an axis above its bearing: the real one grows longer on its way in, and a rigid one comes to the same place (under the inner doors, below the wing's upper skin) about this one
    C = A([*q.main_turn], float)
    C, ang, axis = att.point(C), float(q.main_angle), details.u1(att.point(C + details.u1(q.main_axis)) - att.point(C))
    holes = dict(holes=int(q.wheel_holes), style="split", material="gear_leg")
    gear._web = plain_holes(gear._web)
    leg = gear.main_leg("oleo", T, ax, dm, wm, float(q.rim_main), twin=float(q.twin), r=float(q.leg_r), r_piston=0.045, stroke_shown=0.17, span=0.14, n=48, bolts=0, hub_r=0.085, cap=(0.060, 0.024), **holes)
    twin_tyres(leg, ax, q.twin, dm, wm, q.rim_main, 44, (-0.29, -0.10, 0.10, 0.29))
    # side brace: in a plane ahead of the leg, so that the leg swings past it, from the body to a pin on the leg
    into, up, down, l1, l2, off = (float(v) for v in q.brace)
    d = details.u1(ax - T)
    h = np.cross(d, axis) * (1.0 if np.cross(d, axis)[1] < 0 else -1.0)
    fore = axis if axis[0] < 0 else -axis
    leg.add(gear.rod(T + down * d, T + down * d + (off + 0.045) * fore, 0.017, n=18), "gear_leg").add(gear.rod(T + down * d + 0.05 * fore, T + down * d + (off - 0.042) * fore, 0.032, n=18), "gear_leg")
    arm = (T + down * d + 0.05 * fore, T + down * d + (off + 0.045) * fore)                             # the pin on the leg that the brace holds on to, for the coarse levels
    br = gear.brace("main_R", "gear_main_R", T + into * h - up * d + off * fore, T + down * d + off * fore, l1, l2, axis, (0, 0.93, -0.366), r=0.022)   # its knee swings out and down: folded it lies beside the leg
    main = gear.retract_leg("gear_main_R", C, axis, ang, leg, braces=[br])
    dn, wn = float(q.tyre_nose), float(q.width_nose)
    na = A([q.nose, 0.0, q.axle_nose], float)
    top = att.point(A([*q.nose_top], float))
    y, r, up = (float(v) for v in P.lamps.taxi)
    k = top + (na[2] + up - top[2]) / (na[2] - top[2]) * (na - top)
    legn = gear.oleo_nose(top, na, "twin", twin=float(q.nose_twin), tyre_d=dn, tyre_w=wn, rim_d=float(q.rim_nose), r_cyl=0.072, r_piston=0.045, stroke_shown=0.24, pedal_deg=float(q.pedal), n=48, bolts=0,
                          **dict(holes, holes=8))
    legn[0].take(leg_stays(top, na), nose_panel(top, na, q.nose_panel))
    d_ = details.u1(na - top)
    for s in (-1, 1):                                                                              # the two taxi lamps: a flat bowl (depth 0.3 r), so that its rim hides the bulb only from the side; port has the anchor
        p = k + [-0.115, s * y, 0.0]
        lamp = details.landing_lamp(p, kind="taxi", r=r, housing="pod", depth=0.3 * r, src="[obs] two round lamps on the nose leg; [inf] place")
        if s > 0:
            lamp.anchors = {}
        p = p + [0.8 * r, 0, 0]
        legn[0].take(lamp).add(details.arm([p, top + float((p - top) @ d_) * d_], [[0.010, 0.012]] * 2, fore=(0, 0, 1), n=10), "gear_leg")
    s_ = float((top[2] - na[2] - 2.2 * 0.045) / -d_[2]) - 0.24 - 0.046                              # the collar of the torque links (gear.oleo_nose) is open above
    legn[1].add(details.rev([(-0.0102, 0.95 * 0.072), (-0.0102, 1.22 * 0.072 - 0.002)], top + s_ * d_, d_, 24), "gear_leg")
    nose = gear.retract_leg("gear_nose", top, (0, 1.0, 0), float(q.nose_angle), legn)
    twin_tyres(next(p for p in nose if p.id == "nose_steer"), na, q.nose_twin, dn, wn, q.rim_nose, 40, (-0.20, 0.20))
    for s in (-1.0, 1.0):                                                                          # the inner side of a nose wheel is closed: no brake hides it
        next(p for p in nose if p.id == "nose_steer").add(details.rev([(0.012, 0.475 * float(q.rim_nose) - 0.002), (0.020, 0.030)], na + [0, 0.5 * s * float(q.nose_twin), 0], (0, -s, 0), 32), "wheel_main")
    half = A([tuple(float(v) for v in r) for r in q.nose_bay])

    def dark(d):
        """The walls round a door dark: in the sun they stood as bright lines in the joints of the shut doors."""
        d.meshes[1] = (d.meshes[1][0], "seal")
        return d
    xs, doors = float(q.nose_split), []
    for name, x0, x1, h0, h1, seq, pin in (("nose_front_R", half[1, 0] + 0.006, xs - 0.004, half[1, 1], half[2, 1], "transit", 0.030), ("nose_R", xs + 0.014, half[4, 0] - 0.006, half[3, 1], half[4, 1], "down", 0.012)):
        # the outer edge; the door hangs on a line `pin` inside it (the front pair, over the curve of the belly, came through the skin beside the opening with 12 mm)
        y = lambda x: h0 + (h1 - h0) * (x - x0) / (x1 - x0) - 0.006
        k = 0.012 if seq == "transit" else 0.0
        o = Outline.poly([(x0, 0.005), (x1, 0.005), (x1, y(x1)), (x0, y(x0))], (0.0, 0.0, k, k))
        doors.append(gear.gear_door(name, b, o, [A([*b.on_belly(v, y(v) - pin)[0]]) for v in (x0 + 0.05, x1 - 0.05)], float(q.nose_door_open), seq=seq, t=0.012))
        if seq == "down":                                                                          # it hangs open beside the leg: even rows along its hinge, or the shade up there frays
            doors[-1].meshes[0] = (even_face(b, x0, x1, 0.005, y), doors[-1].meshes[0][1])
        dark(doors[-1]).add(*J.shut_edges(doors[-1].meshes, 0.012))
    o = Outline(wheel.mid + (wheel.pts - wheel.mid) * [0.990, 0.990])                             # inner main door: hinged beside the centre line, shut while the leg is down
    doors.append(gear.gear_door("main_R", W.belly, o, [W.belly.P(A([[v, 0.060]]))[0] for v in (13.45, 14.10)], -float(q.door_open), seq="transit", t=0.018))
    dark(doors[-1]).add(*J.shut_edges(doors[-1].meshes, 0.018))
    o = Outline(trough.mid + (trough.pts - trough.mid) * [0.988, 0.988])                           # the leg's door: hinged along its outer edge, hangs beside the leg while that is down
    y = float(o.hi[1]) - 0.012
    doors.append(gear.gear_door("main_leg_R", W.belly, o, [W.belly.P(A([[v, y]]))[0] for v in (float(o.hi[0]) - 0.50, float(o.hi[0]) - 0.08)], float(q.leg_door_open), seq="down", t=0.018))
    dark(doors[-1]).add(*J.shut_edges(doors[-1].meshes, 0.018))
    parts = J.fine_gear(gear.turning(main + nose), drum=0.104 * wm)
    for p in parts:                                                                               # white wheels; the stack of brake discs, which nobody sees round, with half of its columns
        if p.id == "details_wheel_main_R":
            p.meshes[:] = [(thin_rings(m) if mt == "brake_disc" else m, mt) for m, mt in p.meshes]
        if p.id.startswith("wheel_"):
            p.meshes[:] = [(m, "gear_leg" if mt == "wheel" else mt) for m, mt in p.meshes]
        if p.id.startswith("wheel_main"):                                                         # the drum behind the web of a wheel ends behind it (in front it shone through the rim as a broken ring)
            for m in (m for m, mt in p.meshes if mt == "wheel_main" and np.ptp(m.V[:, 1]) > 0.1 * wm):
                y = ax[1] + 0.5 * float(q.twin) * np.sign(m.V[:, 1].mean() - ax[1])
                m.V[:, 1] = y + np.clip(m.V[:, 1] - y, -0.150 * wm, 0.150 * wm)
    posed = both(att.pose(doors))
    return both(parts) + plain_legs(P, T, ax, top, na, arm) + coarse.mid_parts([(d.id, coarse.mid_door(d)) for d in posed]), posed, dict(ax=ax, na=na, T=T, top=top, arm=arm, doors=doors)


def plain_legs(P, T, ax, top, na, arm):
    """The legs with their wheels as plain shapes for level L2 and the shadow (coarse.mid_parts), parked axes: within 8 mm of make_gear()'s.  -> [Part]"""
    q, rod, plate = P.gear, coarse.mid_rod, coarse.mid_plate
    Y = A([0, 1.0, 0])

    def pair(p, twin, d, w, rim, n, up=0.0):
        """up: so much larger (m); a tyre with a flat crown and few sides lies as far inside the round one as its corners lie outside."""
        return [coarse.mid_wheel(p + sg * 0.5 * float(twin) * Y, 0.5 * float(d) + up, float(w), 0.5 * float(rim), 0.5 * float(d) + up - p[2], n, dish=False) for sg in (-1, 1)]

    def links(p0, p1, reach, d, half):
        """The two scissor links as plates (gear.torque_links)."""
        ax_ = details.u1(p1 - p0)
        d = details.u1(d - (d @ ax_) * ax_)
        k = 0.5 * (p0 + p1) + reach * d
        return [plate(p + 0.10 * reach * d, k, 2.4 * half, 1.3 * half, 0.36 * half, np.cross(ax_, d)) for p in (p0, p1)]
    r, rp, stroke, half = float(q.leg_r), 0.045, 0.17, 0.5 * float(q.twin)
    d = details.u1(ax - T)
    L = float(np.linalg.norm(ax - T)) - 1.1 * rp
    s1, at = L - stroke, lambda s: T + s * d
    aft = A([1.0, 0, 0])
    main = Bag().take(*pair(ax, q.twin, q.tyre_main, q.width_main, q.rim_main, 5, 0.003), rod(T - 0.14 * aft, T + 0.14 * aft, 0.90 * r, n=6), rod(T, at(0.13 * L), 1.17 * r, n=6), rod(at(0.13 * L), at(s1), 1.03 * r, n=6), rod(at(s1), ax, 1.18 * rp, 1.30 * rp, 6),
                      rod(ax - 0.070 * Y, ax + 0.070 * Y, 1.12 * rp, n=6), rod(*arm, 0.032, 0.022, 5), *links(at(s1 - 0.022) + 1.05 * r * aft, at(L - 0.005) + 1.15 * rp * aft, 0.55 * (stroke + 0.017) + 0.015, aft, 0.80 * r))
    r, rp, stroke = 0.072, 0.045, 0.24
    d = details.u1(na - top)
    X = top + (na[2] + 2.2 * rp - top[2]) / d[2] * d
    L = float(np.linalg.norm(X - top))
    s1, at = L - stroke, lambda s: top + s * d
    f = details.u1(aft - d[0] * d)
    nose = Bag().take(*pair(na, q.nose_twin, q.tyre_nose, q.width_nose, q.rim_nose, 5), rod(top, at(s1 - 0.015), 1.02 * r), rod(at(s1 - 0.015), na, 1.08 * rp, 1.35 * rp, 6), rod(na - 0.5 * float(q.nose_twin) * Y, na + 0.5 * float(q.nose_twin) * Y, 0.9 * rp, n=6),
                      *links(at(s1 - 0.046) + 1.10 * r * f, X + 1.35 * rp * f, 0.60 * (stroke + 0.046) + 0.010, f, 0.80 * r))
    c = top + 0.66 * (na - top)
    y, rl, up = (float(v) for v in P.lamps.taxi)
    k = top + (na[2] + up - top[2]) / (na[2] - top[2]) * (na - top)
    for s in (-1.0, 1.0):
        nose.take(rod(top + [0, 0.125 * s, 0] + 0.02 * d, c + [0, 0.060 * s, 0], 0.019, n=4), rod(k + [-0.115, s * y, 0], k + [-0.115 + 1.1 * rl, s * y, 0], rl, 0.68 * rl, 7, "metal"))
    k, dx, dz, w0, w1 = (float(v) for v in q.nose_panel)
    nose.take(plate(top + k * (na - top) + [0.055, 0, 0], top + [dx, 0, dz], 2 * w0, 2 * w1, 0.014, Y))
    nose.take(rod(c - 0.099 * d + 0.073 * f - 0.095 * Y, c - 0.099 * d + 0.073 * f + 0.095 * Y, 0.028, material="metal_dark"))
    q_ = at(max(0.35 * s1, s1 - 0.11)) - (r + 0.018) * f                                              # the shimmy damper across the front (gear.oleo_nose)
    nose.take(rod(q_ - 0.075 * Y, q_ + 0.080 * Y, 0.012, n=4))
    return coarse.mid_parts([("gear_main_R", main), ("gear_main_L", main.mirrored()), ("gear_nose", nose)])


def even_face(b, x0, x1, y0, y):
    """The lower skin of the body between y0 and the outer edge y(x) as an even grid: its rows run along the outer edge, closer together near it.  -> Mesh"""
    d = np.r_[0.0, 0.010, 0.024, 0.044, 0.072, 0.110, np.linspace(0.160, max(y(x0), y(x1)) - y0, 5)]
    X, d = np.meshgrid(np.linspace(x0, x1, 29), d / d[-1])
    p, n = b.on_belly(X.ravel(), ((1 - d) * y(X) + d * y0).ravel())
    return details._grid(p.reshape(*X.shape, 3), n.reshape(*X.shape, 3), closed=False)


def nose_panel(top, axle, spec):
    """The flat panel behind the nose leg that runs from its collar up into the bay.  It rides on the leg and closes the bay while the gear is up: spec = (share of the leg where it meets it, end behind and
    below the leg's bearing, half width below and above).  -> Bag"""
    k, dx, dz, w0, w1 = (float(v) for v in spec)
    c = top + k * (axle - top) + [0.055, 0, 0]
    return Bag([(details.arm([c, top + [dx, 0, dz]], [[w0, 0.007], [w1, 0.007]], fore=(0, 1.0, 0), e=9.0, n=20), "gear_leg"), (details.rod(c - [0, 0.060, 0], c + [0, 0.060, 0], 0.026), "gear_leg")])


def leg_stays(top, axle):
    """The two stays that spread from the nose leg's lower collar up to the ends of its bearing, and the steering unit between them.  -> Bag"""
    d = details.u1(axle - top)
    f = details.u1(A([-1.0, 0, 0]) - (A([-1.0, 0, 0]) @ d) * d)
    c, out = top + 0.66 * (axle - top), Bag()
    for s in (-1.0, 1.0):
        a, e = top + [0, 0.125 * s, 0] + 0.02 * d, c + [0, 0.060 * s, 0]
        out.add(details.rod(a, e, 0.017), "gear_leg").add(details.rod(e - [0, 0.020, 0], e + [0, 0.020, 0], 0.026), "gear_leg")
        out.add(details.tube(details.smooth_path([top + [0, 0.05 * s, 0] - 0.075 * f + 0.10 * d, c - 0.16 * d + [0, 0.05 * s, 0] - 0.085 * f, c + 0.10 * d + [0, 0.03 * s, 0] - 0.080 * f], 5), 0.0050, 8), "black")
    return out.add(details.rod(c - 0.10 * d - 0.085 * f - [0, 0.085, 0], c - 0.10 * d - 0.085 * f + [0, 0.085, 0], 0.028), "metal_dark")


# ------------------------------------------------------------------------------------------------ fittings, level axes
def make_details(P, ctx, b, W, F, H, B, n, parts):
    q, la = P.details, P.lamps
    by = {p.id: p for p in parts}
    fit, big = new_part("details_small", detail=True), new_part("details", detail=True)
    fl = lambda r: tuple(float(v) for v in r)
    fit.take(W.generators, W.generators.mirrored())
    # ---- antennas
    for x, h, c in map(fl, q.vhf):
        big.add(J.blade(*b.on_top(x), h, c, 36.0, taper=0.34), "livery_side")
    for x, h, c in map(fl, q.blades):
        fit.add(J.blade(*b.on_top(x), h, c, 12.0, taper=0.85), "livery_side")
    for x, h, c in map(fl, q.side_blade):                                                        # beside the dorsal fin, one a side
        for s in (1.0, -1.0):
            fit.add(J.blade(*b.on_top(x, 0.24 * s), h, c, 10.0, taper=0.80), "livery_side")
    for x, L, w, h in map(fl, q.pucks):
        (by["fuselage"] if L > 0.5 else fit).take(details.puck(*b.on_top(x), size=(L, w, h), material="livery_side"))      # the long one is seen far away, and the skin under it is left out as hidden
    for x, h, c in map(fl, q.belly_blade):
        big.add(J.blade(*b.on_belly(x), h, c, 28.0), "livery_side")
    disc = lambda p, n, r, mt: fit.add(details.rev([(-0.002, r), (0.0010, r), (0.0016, 0.92 * r), (0.0016, 0.0)], p, n, 30), mt)
    for x in q.belly_discs:                                                                      # flush antennas under the cabin
        disc(*b.on_belly(float(x)), 0.085, "strip_grey")
    # ---- nose: pitot tubes under the windshield, vanes and static plates ahead of the door, wipers, outflow valve and grille
    for s in (1, -1):
        x, y = fl(q.pitots)
        fit.take(details.pitot(*b.on_top(x, s * y), kind="L", size=(0.095, 0.19), material="steel_dark"), details.aoa_vane(*b.on_side(*fl(q.vane), s), L=0.13), wiper(b, P, s))
        disc(*b.on_side(*fl(q.statics), s), 0.050, "metal")
    x, z, w, h = fl(q.outflow)
    p, nn = b.on_side(x, z, 1)
    o = Outline.rrect(0.0, 0.0, 0.5 * w, 0.5 * h, 0.05).pts
    fit.take(details.outline_seam(b, Outline(o + [x, z]), "side", 1, w=0.010, material="seal"), details.louvre(p, nn, n_slots=2, size=(0.8 * h, 0.030), pitch=0.10))
    x, z, r = fl(q.grille)
    fit.take(details.louvre(*b.on_side(x, z, 1), n_slots=8, size=(1.6 * r, 0.014), pitch=0.026))
    # ---- tail cone: exhaust of the auxiliary power unit, round outlets, louvres
    x, z, r = fl(q.apu)
    p, nn = b.on_side(x, z, 1)
    k = details.u1(nn + A([0.9, 0, 0]))
    big.add(details.rev([(-0.10, r), (0.055, r), (0.060, 0.96 * r), (0.055, 0.92 * r), (-0.05, 0.92 * r)], p, k, 40), "exhaust").add(details.rev([(-0.05, 0.92 * r), (-0.05, 0.0)], p, k, 40), "exhaust_soot")
    x, z, hx, hz = fl(q.exchanger)
    for s in (1, -1):
        p, nn = b.on_side(x, z, s)
        a, l_, m = details.axes_of(nn)
        t = 2 * np.pi * np.arange(40) / 40
        ring = lambda f, h: p + (f * hx * np.cos(t))[:, None] * a + (f * hz * np.sin(t))[:, None] * l_ + h * m
        fit.add(details.surface(A([ring(1.06, -0.008), ring(1.04, 0.002), ring(0.98, 0.003)]), True, m), "metal").add(details.fan(ring(0.98, 0.0025), m), "inlet_dark")
        for v in np.linspace(-0.72, 0.72, 6):                                                    # bars across it
            w = np.sqrt(1 - v * v) * 0.95 * hz
            fit.add(details.rod(p + v * hx * a - w * l_ + 0.004 * m, p + v * hx * a + w * l_ + 0.004 * m, 0.0065, cap=False), "metal")
        for x2, z2, k in map(fl, q.louvre):
            fit.take(details.louvre(*b.on_side(x2, z2, s), n_slots=int(k), size=(0.13, 0.016), pitch=0.034))
    # ---- lamps
    big.take(details.beacon(*b.on_top(float(la.beacon[0])), "beaconTop", r=0.050, h=0.060, src="[obs] on the crown ahead of the dorsal fin's front end"))
    big.take(details.beacon(*b.on_belly(float(la.belly[0])), "beaconBot", r=0.050, h=0.065, src="[obs] under the belly between the wheel doors"))
    p, nn = b.on_side(*fl(la.inspection), -1)
    fit.add(details.rev([(-0.003, 0.040), (0.0015, 0.040), (0.0025, 0.034)], p, nn, 28), "metal").add(details.rev([(0.0025, 0.034), (0.0045, 0.018), (0.0050, 0.0)], p, nn, 28), "lens")
    # ---- static wicks
    a, e = q.wicks
    for surf, ys in ((W, a), (H, e)):
        for y in (float(v) for v in ys):
            w = details.wick(surf.pf.point(y, 0.998, 0.0) - [0.01, 0, 0], L=0.16, material="black")
            (fit if surf is W else by["stabilizer"]).take(w, w.mirrored())
    return [fit, big]


def wiper(b, P, s):
    """A windshield wiper parked below the windshield: spindle under the outer corner of the frame, a double arm, the blade on the nose's skin.  -> Bag"""
    y0, y1, low = (float(v) for v in P.details.wipers)                                             # inner and outer end of the blade, how far (m, in height) its inner end lies below the frame
    f, glass = float(P.glazing.frame), shape(P.glazing.shield, P.glazing.shield_r)
    base = float(glass.lo[1]) - f - 0.012

    def at(y, z):
        """Skin point at butt line y and height z on the nose ahead of the windshield."""
        x = np.linspace(1.20, 2.60, 900)
        p, n = b.on_top(float(np.interp(z, b.top_z(x, np.full(len(x), y)), x)), s * y)
        return p, n
    (a, na), (e, ne) = at(y1 + 0.13, base + 0.004), at(0.52 * y0 + 0.48 * y1, base - 0.50 * low)
    out = Bag([(details.rod(a - 0.006 * na, a + 0.034 * na, 0.015), "black")])
    for k in (-0.5, 0.5):                                                                        # the arm is a parallelogram
        d = 0.020 * k * details.u1(np.cross(na, e - a))
        out.add(details.arm([a + 0.030 * na + d, 0.5 * (a + e) + 0.046 * na + d, e + 0.030 * ne + 0.6 * d], [[0.0065, 0.004], [0.0060, 0.004], [0.0050, 0.003]], fore=details.u1(np.cross(na, e - a)), n=8), "black")
    path = A([p + 0.017 * n for p, n in (at(y, base - low * (y1 - y) / (y1 - y0) - 0.004) for y in np.linspace(y0, y1, 7))])
    return out.add(details.tube(details.smooth_path(path, 3), 0.0075, 8), "black")


# ------------------------------------------------------------------------------------------------ far shape, level axes
def far_engines(P, n, at, nt):
    """Both engines for level L3: the cowl with its real lip and the bare rear end as rings of nt points at the stations `at`, the polygon widened to the area of the round cowl.  -> Bag"""
    k = np.sqrt(2 * np.pi / nt / np.sin(2 * np.pi / nt))
    t, out = 2 * np.pi * np.arange(nt) / nt, Bag()
    lip, bare = float(P.nacelle.lip[0]), float(P.nacelle.bare)
    for side in "RL":
        p, e, u, o = n._axes(side)
        rad = lambda s: k * (lip if s < n.s0 else float(n.radius(min(s, n.s1))))
        X = A([p + s * e + rad(s) * (np.cos(t)[:, None] * u + np.sin(t)[:, None] * o) for s in at])
        rear = np.minimum(n.lip_at(t / (2 * np.pi)) - 0.01, at[-1])                               # the last ring follows the rear edge, which is cut back at the sides
        X[-1] = p + rear[:, None] * e + A([rad(v) for v in rear])[:, None] * (np.cos(t)[:, None] * u + np.sin(t)[:, None] * o)
        i = int(np.argmin(np.abs(A(at) - bare)))
        out.add(details.surface(X[:i + 1], True, ("from", X[:i + 1].mean((0, 1)))), "livery_side").add(details.surface(X[i:], True, ("from", X[i:].mean((0, 1)))), "bucket_metal")
        out.add(planar_cap(X[0], -e), "inlet_dark").add(details._grid(A([X[-1], np.tile(p + rear.min() * e, (nt, 1))]), np.broadcast_to(e, (2, nt, 3))), "exhaust_soot")
        s0, s1, h, d = (float(v) for v in P.nacelle.beam)                                       # the linkage's housing outboard and the plate toward the body, one flat piece each
        r = float(n.radius(bare))
        box = [p + a_ * e + q * o + w * u for a_, q, w in ((bare, r + 0.6 * d, h), (s1, float(n.radius(n.s1)) + d, h), (s1, float(n.radius(n.s1)) + d, -h), (bare, r + 0.6 * d, -h))]
        end, rn = p + s1 * e, float(n.radius(n.s1))
        flat_ = [p + bare * e + 0.8 * r * o, end + 0.8 * rn * o, end + (rn + d) * o, p + bare * e + (r + 0.6 * d) * o]                       # seen from above it fills the way from the cowl to that plate
        s0, s1, r, a_ = (float(v) for v in P.nacelle.shield)
        w = 0.92 * r * np.sin(np.radians(a_))
        for q, mt in ((box, "bucket_metal"), ([p + v * e - 0.94 * r * o + z * u for v, z in ((s0, w), (s1, w), (s1, -w), (s0, -w))], "metal_dark")):
            out.add(planar_cap(A(q), o), mt).add(planar_cap(A(q), -o), mt)
        out.add(planar_cap(A(flat_), u), "bucket_metal").add(planar_cap(A(flat_), -u), "bucket_metal")
    return out


def far_ridge(part, at):
    """The dorsal fin with sections at its ends and at the stations `at`: its top line is hollow, a chord too long stands above it.  -> Bag"""
    u = np.linspace(*part.surf.ulim, 400)
    x = part.surf.P(np.stack([u, 0 * u], 1))[:, 0]
    return coarse.far_surf(part.surf, np.r_[u[0], np.interp(at, x, u), u[-1]], (-1.0, 0.0, 1.0))


def far_lip(W, flap):
    """The upper skin that reaches over the flap (coarse.far_wing cuts the wing off ahead of it): one plate, seen when the flap is down.  -> Bag"""
    m = W._record(flap)
    y = A([float(m["y0"]), float(m["y1"])])
    V = [W._pt(v, A([[c, W.pf.airfoil(v).upper(c)] for c in (coarse._slot_share(m, v), float(m["up"](v)))])) for v in y]
    return J.quad(A([V[0][0], V[1][0], V[1][1], V[0][1]]) - [0, 0, 0.012], 0.012, W.material)


def bent_door(door):
    """The door on the leg, which follows the wing and then the fairing, as two plates that meet in its bend.  -> Bag"""
    V = np.vstack([m.V for m, mt in door.meshes if mt == "livery_side"])
    a, b = V[:, 1].min() + 0.004, V[:, 1].max() - 0.004
    q = V[np.abs(V[:, 0] - np.quantile(V[:, 0], 0.6)) < 0.12]
    ends = [q[np.abs(q[:, 1] - y) < 0.05, 2].mean() for y in (a, b)]
    bend = float(q[np.argmax(np.abs(q[:, 2] - np.interp(q[:, 1], (a, b), ends))), 1])

    def row(y):
        r = V[np.abs(V[:, 1] - y) < 0.03]
        return r[[int(np.argmin(r[:, 0])), int(np.argmax(r[:, 0]))]]
    r = [row(y) for y in (a, bend, b)]
    return Bag().take(*(J.quad(A([p[0], p[1], q_[1], q_[0]]), 0.012) for p, q_ in zip(r[:-1], r[1:])))


def far_pylons(P, b):
    """Both pylons as four-sided bars from inside the hull, which grows narrow under their rear end, to inside the cowl.  -> [Bag]"""
    x, cb, cn, t, zb, zn, sweep = (float(v) for v in P.nacelle.pylon[:7])
    p, q = A(P.nacelle.lip_p, float), A(P.nacelle.exit_p, float)
    yb, axis = float(b.side_y(x + 0.5 * cb, zb)), float(np.interp(x + 0.5 * cb, [p[0], q[0]], [p[1], q[1]]))
    ends = [(y, (y - yb) / (axis - yb)) for y in (float(b.side_y(x + cb + 0.25, zb)) - 0.03, p[1] - 0.75 * float(P.nacelle.stations[3][1]))]
    V = A([[x + np.tan(np.radians(sweep)) * (y - yb) + dx * (cb + (cn - cb) * v), y, zb + (zn - zb) * v + dz * t] for y, v in ends for dx, dz in ((0.0, 0.0), (0.4, 0.5), (1.0, 0.0), (0.4, -0.5))])
    out = Bag()
    for i in range(4):
        c = V[[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i]]
        m = np.cross(c[2] - c[0], c[3] - c[1])
        out.add(planar_cap(c, m / np.linalg.norm(m) * (1.0 if m @ (c.mean(0) - V.mean(0)) > 0 else -1.0)), "livery_side")
    return [out, out.mirrored()]


def far_glass(P, b, lift=0.055):
    """The glass of the flight deck for level L3, `lift` metres outside the skin: the windshield as one band of eight triangles across the nose, a side window as one plate.  -> Bag"""
    c = A(P.glazing.shield, float)
    (x0, z0), (x1, z1) = c[0], c[1]                                                              # the lower and the upper rear corner
    x, f = np.linspace(1.2, 3.2, 900), np.linspace(-1, 1, 5)

    def row(xc, z):
        e, _ = b.on_side(xc, z, 1)
        p, n = b.on_top(A([xc if abs(k) == 1 else np.interp(z, b.top_z(x, np.full(len(x), k * e[1])), x) for k in f]), f * e[1])
        return p + lift * n
    out = Bag([(details.surface(A([row(x0, z0), row(x1, z1)]), False, (-0.5, 0, 1.0)), "glass_far")])
    q = A(P.glazing.crew, float)
    for s in (1, -1):
        p, n = b.on_side(q[:, 0], q[:, 1], s)
        out.add(planar_cap(p + lift * n, n.mean(0)), "glass_far")
    return out


def far_hull(b):
    """The hull of the farthest level: 14 stations and 18 points round it, at the places where its flat faces miss the round hull least (searched over all of them at once: at most 5 cm outside; J.far_hull()
    places them one by one and left 18 cm at the rear end of the wing's fairing).  -> Bag"""
    x = b.x0 + (b.x1 - b.x0) / 24.05 * A([0.0, 0.626, 2.138, 3.207, 8.727, 9.153, 10.589, 14.054, 15.514, 15.926, 18.047, 20.603, 23.908, 24.05])
    t = A([0, 15, 30, 45, 59, 65, 66, 67, 73, 90, 107, 113, 114, 115, 121, 135, 150, 165, 180]) / 180
    out = coarse.far_surf(b.surf, x, t)
    for k, sg in ((0, -1.0), (-1, 1.0)):
        V = b.surf.P(np.stack([np.full(len(t) - 1, x[k]), t[:-1]], 1))
        if np.ptp(V, axis=0).max() > 0.004:
            out.add(planar_cap(V, (sg, 0, 0)), "livery_side")
    return out


def make_far(P, ctx, b, W, F, H, B, n, dorsal, info):
    q, at, body = P.gear, ctx.att, Bag([])
    w, h = (0.5 * float(v) for v in P.glazing.window)
    windows = [((x, P.glazing.cabin_z, w, h, np.sqrt(w * h)), s) for x in P.glazing.cabin_x for s in (1, -1)]
    rows = W.pf.rows                                                                              # of the hollow trailing edge beside the body one break is enough here
    W.pf.rows = rows[(rows[:, 0] < 0.1) | (np.abs(rows[:, 0] - 1.30) < 1e-6) | (rows[:, 0] > 2.0)]
    hull = Bag([(Mesh(m.V + 0.007 * m.N, m.F, m.N), mt) for m, mt in far_hull(b).meshes])                          # (its flat faces lie up to 8 cm inside the round hull)
    body.take(hull, far_glass(P, b), J.far_windows(b, windows), J.fuller(coarse.far_wing(W, ns=1, nw=7, without=[W.flap]), 0.008), far_lip(W, W.flap), far_lip(W, W.flap).mirrored(), far_ridge(dorsal, (14.60, 20.10)),
              coarse.far_wing(F, ns=1, nw=5), J.fuller(coarse.far_wing(H, ns=1, nw=5), 0.008), J.far_hull(B, 5, 6, tuned=True), far_engines(P, n, (0.0, 0.60, 1.95, 3.98, 4.97), 8), *far_pylons(P, b))
    W.pf.rows = rows
    lev = lambda g: g.moved(at.Mi)
    ax, na, T, top = info["ax"], info["na"], info["T"], info["top"]
    pair = lambda p, d, wd, n: Bag().take(*(J.far_wheel(p + [0, sg * 0.5 * float(d), 0], wd, n) for sg in (-1, 1)))
    main = lev(Bag().take(pair(ax, q.twin, q.width_main, 8), coarse.far_tube(T, ax, float(q.leg_r), 4, "gear_leg"), coarse.far_tube(*info["arm"], 0.030, 4, "gear_leg")))
    links = na + A([[0.18, 0, 0.36], [0.32, 0, 0.135], [0.05, 0, 0.07]])                                   # the scissor links behind the nose leg: one flat piece
    back = na + A([[0.514, 0.045, 1.21], [0.514, -0.045, 1.21], [0.204, -0.090, 0.58], [0.204, 0.090, 0.58]])      # the broad link over them, across
    y_, r_, u_ = (float(v) for v in P.lamps.taxi)
    k_ = top + (na[2] + u_ - top[2]) / (na[2] - top[2]) * (na - top) - [0.115, 0, 0]                       # the two lamps on the leg: one flat piece
    lamps_ = k_ + A([[0, sy * (y_ + r_), sz * r_] for sy, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    nose = lev(Bag([(planar_cap(links, (0, sg, 0)), "gear_leg") for sg in (1.0, -1.0)] + [(planar_cap(lamps_, (sg, 0, 0)), "gear_leg") for sg in (1.0, -1.0)] + [(planar_cap(back, (0.9 * sg, 0, -0.44 * sg)), "gear_leg") for sg in (1.0, -1.0)]).take(pair(na, q.nose_twin, q.width_nose, 7), coarse.far_tube(top, na, 0.095, 4, "gear_leg")))
    flap = J.far_fowler(W, W.flap, float(P.wing.flap_lo[0]))
    movers = [("gear_main_R", main), ("gear_main_L", main.mirrored()), ("gear_nose", nose), ("flap_R", flap), ("flap_L", flap.mirrored())]
    for d in info["doors"]:
        g = bent_door(d) if "leg" in d.id else J.far_door(d)
        movers += [(d.id, g), (d.id[:-1] + "L", g.mirrored())]
    return coarse.far_parts([body], movers)


def apart(parts, by=0.0008, near=0.0005):
    """Hull and wing are cut along the same line round the wheel bay, where the floor of the one runs on into the lower side of the other: now and then a point of one falls on a point or an edge of the other, and the
    packer, which simplifies pieces that hang together as one, then took the whole hull and one wing or both for one piece (3,000 to 18,000 triangles more in level L1).  Such points go `by` metres up into the bay."""
    box = lambda V: (V[..., 0] > 13.0) & (V[..., 0] < 14.6) & (np.abs(V[..., 1]) > 0.95) & (np.abs(V[..., 1]) < 1.45) & (V[..., 2] < 1.7)      # parked axes, round the ends of the common line
    mesh = lambda ids: [m for p in parts if p.id in ids and p.lod != "L3" for m, mt in p.meshes if mt != "seam"]

    def on(V, others):
        """Which of the points V lie nearer than `near` to an edge of the others."""
        T = np.concatenate([m.V[m.F] for m in others])
        T = T[box(T).any(1)]
        a, d = T.reshape(-1, 3), (np.roll(T, -1, 1) - T).reshape(-1, 3)
        q, hit = np.nonzero(box(V))[0], np.zeros(len(V), bool)
        for k in np.array_split(q, len(q) // 200 + 1):
            w = V[k, None] - a[None]
            t = np.clip(np.sum(w * d, -1) / np.maximum(np.sum(d * d, -1), 1e-18), 0, 1)
            hit[k] = (np.linalg.norm(w - t[..., None] * d, axis=-1) < near).any(1)
        return hit
    hull, wings = mesh(("fuselage",)), mesh(("wing_R", "wing_L"))
    for mine, others in ((wings, hull), (hull, wings)):
        lift = [on(m.V, others) for m in mine]
        for m, k in zip(mine, lift):
            m.V = m.V + k[:, None] * A([0.0, 0.0, by])
    return parts


def build(P, ctx):
    ctx.body = b = hull(P)
    W, wings = make_wing(P, ctx, b)
    b, panes, parts = make_body(P, ctx, b, W)
    tails, F, H, B = make_tail(P, ctx, b)
    engines, n = make_engines(P, ctx, b)
    parts += wings + tails + engines + make_interior(P, ctx, b, panes)
    legs, doors, info = make_gear(P, ctx, b, W)
    parts += make_details(P, ctx, b, W, F, H, B, n, parts)
    parts += make_far(P, ctx, b, W, F, H, B, n, next(p for p in tails if p.id == "dorsal"), info)
    out = apart(unpinched(ctx.att.pose(parts) + legs + doors))
    nose, wheel, trough = bays(P)
    if not ctx.fast or "check" in ctx.options:
        ctx.checks += verify.movers_clear(out, P) + verify.surface_travel(out, P, b, ctx.att) + verify.interior_inside(out, b, ctx.att)
        ctx.checks += verify.gear_sweep(out, P, b, W, ctx.att, wells=[(b, nose), (b, wheel), (b, trough), (W, trough), (W, wheel),
                                                                                      (W, Outline.rrect(float(wheel.mid[0]), 0.5, 0.8, 0.5, 0.01))])        # (inside the hull the wing has no skin)
        ctx.checks += verify.lining_closed(out)
    return out
