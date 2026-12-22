"""
Glazing (package A1; seed: sf50_fuselage.py window and windshield fields).  Three steps, so that pane, frame and skin share their vertices:

    ws  = windshield(body, [limit_plan(front, 'aft'), limit_side(sill, 'above'), limit_side(top, 'below'), limit_lean(p0, p1, 'fwd')], radii=[.05, .18, .12])
    w1  = side_window(body, 'w1_R', Outline.poly(corners, .06), side=1)
    cut = body.skin(openings=[ws, w1])                      # {'skin': ..., 'windshield': ..., 'w1_R': ...}
    parts: new_part('windshield').take(glaze(body, ws, cut['windshield']));  new_part('cabin_windows').take(glaze(body, w1, cut['w1_R']))

Part ids and materials decide how the app lights a pane (design 2.1, 3.4):
  part windshield     glass_windshield (windshield), glass_cabin (crew side windows): the flight deck's glass
  part cabin_windows  glass_cabin: everything behind the crew
  frame               'gloss_black' | 'seal_cabin' | 'livery_side' (a painted strip) | 'metal' (a bare riveted frame); reveal and back of the frame 'lining'

An Opening's field is negative inside; its info holds `g`, the same field measured from the visible edge of the window (the hole in the skin lies frame_out further out).
"""
from __future__ import annotations

import numpy as np
from scipy.interpolate import PchipInterpolator

from .body import refine, wall, welded
from .kernel import Bag, Mesh, Opening, Outline, raised
from .surf import cut, rounded_and

SIDE_MARGIN = 0.02                   # a side window's field ends this far from the centre line (m)


# ------------------------------------------------------------------------------------------------ limits: f(P (n, 3)) -> (n,), negative on the glass side
def _graph(line):
    """[(u, v)] -> v(u): fair through the points, straight on beyond both ends."""
    a = np.asarray(line, float)
    a = a[np.argsort(a[:, 0])]
    if len(a) < 2:
        return lambda u: np.full(np.shape(u), a[0, 1])
    f = PchipInterpolator(a[:, 0], a[:, 1])
    lo, hi = a[0, 0], a[-1, 0]
    d0, d1 = float(f.derivative()(lo)), float(f.derivative()(hi))
    return lambda u: f(np.clip(u, lo, hi)) + d0 * np.minimum(u - lo, 0) + d1 * np.maximum(u - hi, 0)


def limit_side(line, inside):
    """Limit z = f(x) in side view, line = [(x, z)]; inside = 'above' | 'below' (where the glass is)."""
    f, s = _graph(line), {"above": -1.0, "below": 1.0}[inside]
    return lambda P: s * (P[:, 2] - f(P[:, 0]))


def limit_plan(line, inside):
    """Limit x = f(|y|) in plan view, line = [(|y|, x)]; inside = 'aft' | 'fwd'."""
    f, s = _graph(line), {"aft": -1.0, "fwd": 1.0}[inside]
    return lambda P: s * (P[:, 0] - f(np.abs(P[:, 1])))


def limit_lean(p0, p1, inside):
    """Straight limit through two side-view points (x, z), any lean (a door post); inside = 'fwd' | 'aft'."""
    (x0, z0), (x1, z1) = p0, p1
    m, s = (x1 - x0) / (z1 - z0), {"aft": -1.0, "fwd": 1.0}[inside]
    k = s / np.hypot(1.0, m)
    return lambda P: k * (P[:, 0] - x0 - m * (P[:, 2] - z0))


# ------------------------------------------------------------------------------------------------ openings
def windshield(body, outline_fields, radii=0.05, post=None, frame=0.04, frame_out=0.0, reveal=0.02, name="windshield", glass="glass_windshield",
               frame_material="gloss_black", wrap=True, strip_material="livery_side", strip_lift=0.0012):
    """Opening of a windshield that lies in the body's own skin.
      outline_fields   limits (above), combined in order, each corner rounded with radii (m; one number or one per joint)
      post             half width (m) of a centre post, or None for a one-piece windshield; the post is frame material
      frame            width (m) of the frame inside the glass edge; frame_out = width of a strip outside it, on the skin (a screwed-on retainer) in strip_material, standing strip_lift proud
      reveal           depth (m) of the inner wall; wrap = the field holds on both sides of the centre line (False: starboard only)
    -> Opening for Body.skin"""
    fs = [body.metric(f) for f in outline_fields]
    r = [float(q) for q in radii] if np.ndim(radii) else [float(radii)] * max(len(fs) - 1, 0)
    if len(r) < len(fs) - 1:
        raise ValueError(f"{name}: {len(fs)} limits need {len(fs) - 1} radii")
    half = body.metric(lambda P: 0.004 - P[:, 1])

    def g(P, uv):
        d = fs[0](P, uv)
        for f, q in zip(fs[1:], r):
            d = rounded_and(d, f(P, uv), q)
        return d if wrap else np.maximum(d, half(P, uv))
    return _opening(body, name, g, post, frame, frame_out, reveal, glass, frame_material, (), strip_material, strip_lift)


def _opening(body, name, g, post, frame, frame_out, reveal, glass, frame_material, bars, strip_material, strip_lift, side=0):
    hole = (lambda P, uv: g(P, uv) - frame_out) if frame_out else g
    return Opening(name, hole, 0.018, dict(g=g, post=post, frame=float(frame), frame_out=float(frame_out), reveal=float(reveal), glass=glass, frame_material=frame_material,
                                           bars=tuple(bars), strip_material=strip_material, strip_lift=float(strip_lift), side=side))


def side_window(body, name, polygon, side, r=0.05, lean=0.0, frame=0.02, frame_out=0.0, reveal=0.02, glass="glass_cabin", frame_material="seal_cabin", bars=(), strip_material="livery_side",
                strip_lift=0.0012):
    """Opening of a window in the side of the body.
      polygon   corners [(x, z)] in side view, rounded with r (m; one number or one per corner), or an Outline (r ignored)
      side      +1 starboard, -1 port, 0 both (then the name gets _R / _L and a list of two Openings is returned)
      lean      dx/dz added to the outline about its middle (windows drawn upright that follow a leaning post)
      frame, frame_out, strip_*, reveal   as windshield();  bars = [((x, z), (x, z), half width)] dividing bars of frame material (a sliding pane, a centre strip)
    -> Opening"""
    if side == 0:
        return [side_window(body, f"{name}_{t}", polygon, s, r, lean, frame, frame_out, reveal, glass, frame_material, bars, strip_material, strip_lift) for t, s in (("R", 1), ("L", -1))]
    o = polygon if isinstance(polygon, Outline) else Outline.poly(polygon, r)
    zc = float(o.mid[1])
    f = lambda P: np.maximum(o.sdf(P[:, 0] - lean * (P[:, 2] - zc), P[:, 2]), SIDE_MARGIN - side * P[:, 1])
    return _opening(body, name, body.metric(f), None, frame, frame_out, reveal, glass, frame_material, bars, strip_material, strip_lift, side)


def rear_window(body, outline_fields, radii=0.05, post=None, frame=0.03, name="rear_window", **kw):
    """Wrap-round rear window behind a cabin roof (or a roof window): windshield() with glass_cabin.  -> Opening"""
    return windshield(body, outline_fields, radii, post, frame, name=name, **dict(dict(glass="glass_cabin", frame_material="seal_cabin"), **kw))


# ------------------------------------------------------------------------------------------------ filling
def _merge(ms):
    ms = [m for m in ms if m is not None and m.nf]
    return Mesh.merge(ms) if ms else None


def _strip(surf, m, lift):
    """A flat strip raised by lift, with its edge walls."""
    if m is None:
        return None
    if lift <= 0:
        return m
    up = surf.finish(m, lift)
    return _merge([up, wall(up, 1.4 * lift)])


def glaze(body, opening, mesh, bulge=0.0):
    """Fill an opening with its pane: mesh = its piece from Body.skin.  bulge (m) = blown pane: raised at its middle, tangent to the frame.
    -> Bag: pane (opening's glass material), frame and post, outer strip, bars; reveal wall and the frame's inner face in 'lining'."""
    q, S, b = opening.info, body.surf, Bag()
    if mesh is None or mesh.nf == 0:
        raise ValueError(f"glaze: the opening {opening.name!r} is empty: its outline does not meet the skin")
    g, fr = q["g"], q["frame"]
    N0 = _one_sided(body)
    fields = [(lambda P, uv: g(P, uv) + fr, 0.016)]
    if q["frame_out"]:
        fields.append((g, 0.016))
    lines = []
    if q["post"]:
        lines.append(body.metric(lambda P: np.abs(P[:, 1]) - q["post"], 0.1))
    for p0, p1, w in q["bars"]:
        a, d = np.asarray(p0, float), np.asarray(p1, float) - np.asarray(p0, float)
        n = np.array([-d[1], d[0]]) / np.linalg.norm(d)
        lines.append(body.metric(lambda P, a=a, n=n, w=w: np.abs((P[:, [0, 2]] - a) @ n) - w, 0.1))
    m = refine(S, mesh, fields + [(l, 0.02) for l in lines], levels=4)
    if q["frame_out"]:
        m, strip = cut(S, m, g)
        b.add(_strip(S, strip, q["strip_lift"]) if q["strip_lift"] else N0(strip), q["strip_material"])
    pane, frame = cut(S, m, lambda P, uv: g(P, uv) + fr) if fr > 0 else (m, None)
    solid = [frame]
    for l in lines:
        bar, pane = cut(S, pane, l)
        solid.append(bar)
    solid = N0(_merge(solid))
    pane = N0(pane)
    b.add(solid, q["frame_material"])
    if solid is not None:                                                     # the inner face: what shows through the other windows
        b.add(Mesh(solid.V - 0.0025 * solid.N, solid.F, solid.N).flipped(), "lining")
    if pane is None:
        raise ValueError(f"glaze: {opening.name!r}: the frame ({fr} m) covers the whole pane")
    if q["reveal"] > 0:
        b.add(wall(pane, q["reveal"], hole=True), "lining")
    if bulge:
        pane = _raise(pane, bulge)
    b.add(pane, q["glass"])
    return b


def _raise(pane, height):
    """raised() on every connected pane of a mesh by itself (a windshield with a centre post is two)."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    w = welded(pane)
    n = w.nv
    c = connected_components(coo_matrix((np.ones(2 * w.nf), (np.r_[w.F[:, 0], w.F[:, 1]], np.r_[w.F[:, 1], w.F[:, 2]])), shape=(n, n)), directed=False)[1]
    out = []
    for k in np.unique(c[w.F[:, 0]]):
        f = c[w.F[:, 0]] == k
        used = np.unique(pane.F[f])
        to = np.full(pane.nv, -1)
        to[used] = np.arange(len(used))
        out.append(raised(Mesh(pane.V[used], to[pane.F[f]], pane.N[used], pane.UV[used]), height))
    return Mesh.merge(out)


def _one_sided(body):
    """Normals of pieces next to a crease are taken from their own side of it."""
    if not len(body.creases):
        return lambda m: m

    def fix(m):
        if m is None or m.nf == 0:
            return m
        x = m.UV[:, 0]
        near = np.abs(x[:, None] - body.creases[None]).min(1) < 2.5e-4
        if not near.any():
            return m
        N, c = m.N.copy(), x[m.F].mean(1)
        for a, b_, s in body._segments:
            f = (c > a) & (c < b_)
            v = np.unique(m.F[f])
            v = v[near[v]]
            if len(v):
                N[v] = s.N(np.stack([np.clip(m.UV[v, 0], a, b_), m.UV[v, 1]], 1))
        return Mesh(m.V, m.F, N, m.UV)
    return fix


# ------------------------------------------------------------------------------------------------ blown shapes
def bubble(body, field, height, frame=0.03, glass="glass_windshield", post=None, chin=None, name="bubble", frame_material="gloss_black", reveal=0.02, step=0.035, around=152):
    """A canopy or helicopter nose bubble that stands proud of the control lines: the skin inside field (g or f as in Body.skin) replaced by a surface raised by
    up to `height` (m) along the normal, tangent to the skin at its edge.  post as windshield(); chin = [Outline (x, y)] separate chin windows (both sides, cut out of the lower skin).
    -> (Opening that removes the skin there, Bag of the bubble); with chin: (list of Openings, Bag)"""
    try:
        field(np.zeros((1, 3)), np.zeros((1, 2)))
        g = field
    except TypeError:
        g = body.metric(field)
    o = _opening(body, name, g, post, frame, 0.0, reveal, glass, frame_material, (), "livery_side", 0.0)
    ops = [o]
    for k, c in enumerate(chin or ()):
        f = lambda P, c=c: np.maximum(c.sdf(P[:, 0], np.abs(P[:, 1])), P[:, 2] - body.z_mw(P[:, 0]))
        ops.append(_opening(body, f"{name}_chin{k + 1}", body.metric(f), None, 0.6 * frame, 0.0, reveal, glass, frame_material, (), "livery_side", 0.0))
    cuts = body.skin(openings=ops, step=step, around=around)
    b = glaze(body, o, cuts[name], bulge=height)
    for q in ops[1:]:
        b.take(glaze(body, q, cuts[q.name]))
    return (ops if chin else o), b


def far_panes(body, openings, lift=0.02, step=0.12):
    """The same openings as opaque patches of 'glass_far' `lift` metres outside the uncut skin, for the far shape (lib/coarse.py; its coarse body may stand
    up to 40 mm off the true skin).  -> Bag"""
    S, b = body.surf, Bag()
    xs, ts = np.linspace(body.x0, body.x1, 220), np.linspace(0, 1, 121)
    X, T = np.meshgrid(xs, ts, indexing="ij")
    uv = np.stack([X.ravel(), T.ravel()], 1)
    P = S.P(uv)
    for o in openings:
        g = o.info.get("g", o.g)
        k = g(P, uv) < 0.0
        if not k.any():
            continue
        x0, x1 = uv[k, 0].min(), uv[k, 0].max()
        t = uv[k, 1]
        wrap = t.min() < 0.02 and t.max() > 0.98                              # over the crown: count t from the keel instead
        t = np.where(t > 0.5, t - 1.0, t) if wrap else t
        t0, t1 = t.min() - 1 / 120, t.max() + 1 / 120
        girth = np.linalg.norm(np.diff(body.section(np.full(30, 0.5 * (x0 + x1)), np.linspace(t0, t1, 30)), axis=0), axis=1).sum()
        dx = (x1 - x0) / 219
        m = S.grid(np.linspace(max(x0 - dx - 0.01, body.x0), min(x1 + dx + 0.01, body.x1), max(3, int(np.ceil((x1 - x0) / step)) + 1)), np.linspace(t0, t1, max(3, int(np.ceil(girth / step)) + 1)))
        p, _ = cut(S, refine(S, m, [(g, 1.1 * step)], levels=1), g)
        b.add(S.finish(p, lift) if p is not None else None, "glass_far")
    return b



