"""
Liveries (package A1; design 3): paint is DATA.  A type's layouts.py draws up to four curves and six layers per zone; the app's shader and the check pictures evaluate the same formulas at
the rest position of every point, so the mesh carries no paint edge.

    LAYOUTS = {
      'sweep': Layout(
          side=Zone([Curve.line([(x, z), ...]), Curve.line([...])], base='upper', layers=[
              Layer('lower', 0, hi=0), Layer('ribbon', 0, lo=0, hi=.09), Layer('pin', 0, lo=.115, hi=.123), Layer('tip', 1, lo=0)]),
          plan=Zone([Curve.line([(x_front, y), (x_rear, y)])], base='upper', layers=[Layer('tip', 0, lo=0)])), ... }       # tips outboard of y

ZONES.  side: painted on 'livery_side' (and rivet rows on it), seen from the side: (a, b) = (x, z), the same on both sides.  plan: 'livery_plan', seen from above: (a, b) = (x, |y|).
All curves in LEVEL axes, metres; export_layouts() turns them into the app's rest frame (the perpendicular distance does not change).
SIGN of the distance d.  Curve.line: + on the LEFT of the direction in which its points are listed, drawn with x to the right and z (or |y|) up.  So: listed nose to tail,
+ is ABOVE the line (side) or OUTBOARD of it (plan); listed tip to root, + is AFT; root to tip, + is FORWARD.  Curve.area: NEGATIVE inside.  A line goes on straight
beyond both its ends.
LAYER = the band lo < d_i < hi, optionally cut with a second band lo2 < d_j < hi2, painted with a slot over what is there; later layers cover earlier ones.
A ribbon of varying width lies between two curves: Layer('ribbon', 0, lo=0, j=1, hi2=0).
Rules (design 3.2): no curve within 20 deg of the crown or keel unless it crosses it steeply; at the wing-root fairing the side slot equals the wing's base slot.
Everything here is this project's own design: no factory scheme, operator livery, lettering or number.
"""
from __future__ import annotations
from dataclasses import dataclass
from typing import Optional

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree

from .kernel import MATERIALS, SLOTS

FAR = 1e3                 # "no limit" of a band, m
MAX_CURVES, MAX_LAYERS = 4, 6
LAYOUT_NAMES = {"single": ("cheatline", "sweep", "split"), "jet": ("waterline", "crest", "arc"), "heli": ("wave", "split", "band")}

# paints: linear base, metallic, roughness (clear coat 1.0 / 0.03 for all).  First ten: sf50_livery.py:21-33; the others design 3.3 [inf: own design values]
PAINTS = {
    "pearl_white": (MATERIALS["livery_side"][0], 0.0, 0.30), "midnight": ((0.0065, 0.0150, 0.0520), 0.35, 0.44), "sky_metal": ((0.0550, 0.1850, 0.4300), 0.45, 0.38),
    "graphite": ((0.0200, 0.0220, 0.0270), 0.40, 0.44), "silver": ((0.42, 0.42, 0.43), 0.55, 0.36), "ice_silver": ((0.66, 0.69, 0.72), 0.25, 0.32),
    "copper": ((0.470, 0.165, 0.058), 0.60, 0.34), "candy_red": ((0.330, 0.0060, 0.0130), 0.35, 0.40), "teal": ((0.0060, 0.0750, 0.0920), 0.35, 0.42),
    "champagne": ((0.52, 0.42, 0.27), 0.45, 0.36),
    "cream": ((.863, .791, .631), 0.0, .30), "sand": ((.694, .611, .456), 0.0, .32), "forest": ((.006, .051, .024), .30, .42), "burgundy": ((.102, .005, .014), .30, .42),
    "sunflower": ((.807, .381, .007), 0.0, .30), "tangerine": ((.694, .089, .013), 0.0, .30), "steel": ((.107, .171, .242), .45, .38), "royal": ((.006, .050, .305), .10, .36),
    "scarlet": ((.451, .006, .012), 0.0, .30), "bronze": ((.195, .102, .034), .55, .36), "charcoal": ((.024, .027, .033), .25, .42), "ice": ((.624, .745, .823), 0.0, .30),
    "sage": ((.159, .254, .188), .20, .40),
}
_P = lambda *names, w: dict(zip(SLOTS, names), weight=dict(zip(("single", "jet", "heli"), w)))
# palette -> {slot: paint}, weight per livery class (design 3.3; Copperline tip, Poppy pin and Nightfall tip as package L changed them on its sheets).  The app reads js/aircraft/livery_tables.js (package L); test_fleet.mjs compares the two
PALETTES = {
    "Harbor":     _P("pearl_white", "midnight", "sky_metal", "ice_silver", "midnight", "sky_metal", w=(3, 3, 2)),
    "Skyway":     _P("pearl_white", "pearl_white", "royal", "sky_metal", "royal", "royal", w=(4, 1, 1)),
    "Foothill":   _P("pearl_white", "pearl_white", "scarlet", "graphite", "scarlet", "scarlet", w=(4, 1, 2)),
    "Goldfield":  _P("pearl_white", "pearl_white", "sunflower", "royal", "royal", "sunflower", w=(2, 0, 1)),
    "Baywater":   _P("pearl_white", "ice", "teal", "champagne", "teal", "teal", w=(2, 1, 1)),
    "Vineyard":   _P("pearl_white", "burgundy", "champagne", "pearl_white", "burgundy", "champagne", w=(2, 2, 1)),
    "Copperline": _P("pearl_white", "graphite", "copper", "ice_silver", "graphite", "copper", w=(2, 3, 1)),
    "Fogbank":    _P("pearl_white", "silver", "steel", "graphite", "steel", "steel", w=(3, 4, 1)),
    "Granite":    _P("ice_silver", "charcoal", "scarlet", "silver", "charcoal", "scarlet", w=(2, 2, 3)),
    "Meadow":     _P("pearl_white", "sage", "forest", "pearl_white", "forest", "forest", w=(2, 0, 1)),
    "Redwood":    _P("cream", "forest", "bronze", "cream", "forest", "bronze", w=(1, 1, 2)),
    "Sandbar":    _P("sand", "pearl_white", "bronze", "graphite", "bronze", "bronze", w=(1, 1, 1)),
    "Linen":      _P("cream", "cream", "midnight", "bronze", "midnight", "midnight", w=(1, 3, 1)),
    "Dusk":       _P("midnight", "midnight", "tangerine", "ice_silver", "tangerine", "tangerine", w=(1, 1, 3)),
    "Poppy":      _P("tangerine", "pearl_white", "charcoal", "tangerine", "charcoal", "charcoal", w=(1, 0, 2)),
    "Nightfall":  _P("graphite", "charcoal", "copper", "silver", "copper", "copper", w=(0, 2, 2)),
}


# ------------------------------------------------------------------------------------------------ the data of a layout
@dataclass(frozen=True)
class Curve:
    """One curve of a zone.  Curve.line(pts): open, pts = [(a, b)] in order along the line, drawn through them as a fair curve (smooth=True) or straight pieces;
    Curve.area(pts): closed polygon.  a = x; b = z (side zone) or |y| (plan zone)."""
    kind: str
    pts: tuple
    smooth: bool = True

    def __post_init__(self):
        p = np.asarray(self.pts, float)
        if self.kind not in ("line", "area") or p.ndim != 2 or p.shape[1] != 2 or len(p) < (2 if self.kind == "line" else 3) or not np.isfinite(p).all():
            raise ValueError("Curve: kind 'line' (2 or more points) or 'area' (3 or more), points (a, b)")
        if (np.linalg.norm(np.diff(p, axis=0), axis=1) < 1e-6).any():
            raise ValueError("Curve: repeated point")
        object.__setattr__(self, "pts", tuple(map(tuple, p.tolist())))

    @classmethod
    def line(cls, pts, smooth=True):
        return cls("line", tuple(map(tuple, pts)), smooth)

    @classmethod
    def area(cls, pts, smooth=False):
        return cls("area", tuple(map(tuple, pts)), smooth)


@dataclass(frozen=True)
class Layer:
    """Paint `slot` where lo < d_i < hi (and lo2 < d_j < hi2 when j is given); distances in metres, i and j index the zone's curves."""
    slot: str
    i: int
    lo: float = -FAR
    hi: float = FAR
    j: Optional[int] = None
    lo2: float = -FAR
    hi2: float = FAR

    def __post_init__(self):
        if self.slot not in SLOTS:
            raise ValueError(f"Layer: slot {self.slot!r}, one of {SLOTS}")
        if not self.lo < self.hi or not self.lo2 < self.hi2:
            raise ValueError("Layer: lo must be below hi")


@dataclass(frozen=True)
class Zone:
    """Curves (at most 4), the slot of everything no layer covers, layers (at most 6) in painting order."""
    curves: tuple = ()
    layers: tuple = ()
    base: str = "upper"

    def __post_init__(self):
        object.__setattr__(self, "curves", tuple(self.curves))
        object.__setattr__(self, "layers", tuple(self.layers))
        if len(self.curves) > MAX_CURVES or len(self.layers) > MAX_LAYERS or self.base not in SLOTS:
            raise ValueError(f"Zone: at most {MAX_CURVES} curves and {MAX_LAYERS} layers, base one of {SLOTS}")
        for q in self.layers:
            if not 0 <= q.i < len(self.curves) or (q.j is not None and not 0 <= q.j < len(self.curves)):
                raise ValueError(f"Zone: layer {q.slot} names a curve that is not there")


@dataclass(frozen=True)
class Layout:
    """One layout of a type: its two zones and a one-line description for the sheets."""
    side: Zone
    plan: Zone = Zone()
    note: str = ""


# ------------------------------------------------------------------------------------------------ evaluation (the shader's formulas, design 3.1)
_TRACKS = {}


def polyline(curve, step=0.02):
    """The curve as a dense polyline (n, 2) in the order of its points: smooth curves are C2 splines through them (parameter: the square root of the chord lengths' running
    sum, which keeps unevenly spaced points from overshooting), straight ones are divided evenly.  Areas are closed (last point = first)."""
    P = np.asarray(curve.pts, float)
    area = curve.kind == "area"
    if area:
        P = np.vstack([P, P[:1]])
    if curve.smooth and len(P) > 2:
        u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1) ** 0.75)]
        f = CubicSpline(u, P, bc_type="periodic" if area else "natural")
        Q = f(np.unique(np.r_[u, np.linspace(0, u[-1], 1200)]))
    else:
        Q = P
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]
    n = max(2, int(np.ceil(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n)
    if not (curve.smooth and len(P) > 2):                                             # keep the corners of straight pieces
        t = np.unique(np.r_[t, s])
    return np.stack([np.interp(t, s, Q[:, 0]), np.interp(t, s, Q[:, 1])], 1)


def _track(curve):
    if curve not in _TRACKS:
        Q = polyline(curve)
        d = np.diff(Q, axis=0)
        _TRACKS[curve] = (Q, d, np.linalg.norm(d, axis=1), cKDTree(Q))
    return _TRACKS[curve]


def distance(curve, a, b, zone="side"):
    """Signed distance (m) of points (a, b) to a curve, sign as in the header.  Vectorised.  zone is not needed (kept for the callers' reading)."""
    a, b = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float))
    q = np.stack([a.ravel(), b.ravel()], 1)
    Q, D, L, tree = _track(curve)
    n = len(D)
    line = curve.kind == "line"
    _, i = tree.query(q)
    best, sgn = np.full(len(q), np.inf), np.zeros(len(q))
    near = [np.clip(i - 1, 0, n - 1), np.clip(i, 0, n - 1)] + ([np.zeros(len(q), int), np.full(len(q), n - 1)] if line else [np.where(i == 0, n - 1, 0)])
    for k in near:
        d, l = D[k], L[k]
        v = q - Q[k]
        t = np.sum(v * d, 1) / l ** 2
        lo = np.where((k == 0) & line, -np.inf, 0.0)                                 # a line goes on straight beyond both ends
        hi = np.where((k == n - 1) & line, np.inf, 1.0)
        w = v - np.clip(t, lo, hi)[:, None] * d
        r = np.linalg.norm(w, axis=1)
        c = (d[:, 0] * v[:, 1] - d[:, 1] * v[:, 0]) / l                               # + = left of the direction
        take = (r < best - 1e-9) | ((r < best + 1e-9) & (np.abs(c) > np.abs(sgn)))
        best, sgn = np.where(take, r, best), np.where(take, c, sgn)
    if line:
        out = np.where(sgn >= 0, best, -best)
    else:
        inside = np.zeros(len(q), bool)
        box = ((q >= Q.min(0)) & (q <= Q.max(0))).all(1)
        k = np.nonzero(box)[0]
        x, y = q[k, 0], q[k, 1]
        c = np.zeros(len(k), bool)
        for (x0, y0), (x1, y1) in zip(Q[:-1], Q[1:]):
            m = (y0 > y) != (y1 > y)
            c[m] ^= x[m] < (x1 - x0) * (y[m] - y0) / (y1 - y0) + x0
        inside[k] = c
        out = np.where(inside, -best, best)
    return out.reshape(a.shape)


def band(d, h, lo, hi):
    """Coverage 0..1 of the band lo..hi inside a pixel of half width h around distance d: clip((min(d + h, hi) - max(d - h, lo)) / 2h, 0, 1).  Vectorised."""
    h = np.maximum(h, 1e-9)
    return np.clip((np.minimum(d + h, hi) - np.maximum(d - h, lo)) / (2.0 * h), 0.0, 1.0)


def shade(layout, palette, P, zone, h=0.0):
    """Paint at LEVEL points P (n, 3) on a surface of `zone` 'side' | 'plan', pixel half width h (m): the layers over the base slot, blended by coverage.
    -> (base colour (n, 3) linear, metallic (n,), roughness (n,))"""
    z = getattr(layout, zone)
    P = np.asarray(P, float)
    a, b = P[:, 0], P[:, 2] if zone == "side" else np.abs(P[:, 1])
    rgb, met, rgh = slot_paint(palette, z.base)
    base = np.tile(np.asarray(rgb[:3], float), (len(P), 1))
    metal, rough = np.full(len(P), float(met)), np.full(len(P), float(rgh))
    need = {q.i for q in z.layers} | {q.j for q in z.layers if q.j is not None}
    d = {i: distance(z.curves[i], a, b, zone) for i in need}
    for q in z.layers:
        c = band(d[q.i], h, q.lo, q.hi)
        if q.j is not None:
            c = c * band(d[q.j], h, q.lo2, q.hi2)
        rgb, met, rgh = slot_paint(palette, q.slot)
        base += (np.asarray(rgb[:3], float) - base) * c[:, None]
        metal += (met - metal) * c
        rough += (rgh - rough) * c
    return base, metal, rough


def slot_paint(palette, slot):
    """(base, metallic, roughness) of a slot in a palette of PALETTES."""
    return PAINTS[PALETTES[palette][slot]]


def materials_of(palette):
    """MATERIALS entries of the slot_* materials in a palette, and livery_side / livery_plan in its upper slot: for pictures without per-pixel paint."""
    ext = MATERIALS["livery_side"][3]
    out = {f"slot_{s}": (*slot_paint(palette, s), ext) for s in SLOTS}
    out.update({k: (*slot_paint(palette, "upper"), ext) for k in ("livery_side", "livery_plan", "rivet_row_x", "rivet_row_y", "rivet_row_z")})
    return out


def export_layouts(layouts, att, parts, step=0.05) -> dict:
    """The JSON of <type>_meta.json `layouts` (read by pack/registry.mjs, js/aircraft/liveries.js):
      {<layout>: {note, side: ZONE, plan: ZONE}},  ZONE = {
        box:     [a0, b0, a1, b1]  extent of the painted parts of the zone + 0.10 m: the tile of the distance texture
        base:    slot
        curves:  [{kind: 'line' | 'area', pts: [[a, b], ...]}]  polylines sampled every `step` m, a line continued 2 m past the box at both ends
        layers:  [{slot, i, lo, hi, j | null, lo2, hi2}] }
    in the app's REST frame, origin at the main-gear contact on the ground: side (a, b) = (metres forward, metres up), plan (a, b) = (metres forward, metres from the centre line).
    Points keep the order of the layout.  a now points FORWARD, so the picture is mirrored: a 'line' has d > 0 on the RIGHT of its direction in (a, b); an 'area' has d < 0 inside.
    att = assemble.Attitude (level -> parked), parts = the built parts (for the boxes and the origin)."""
    from .assemble import _round, measure_frame
    f = measure_frame(parts, None)
    if "xMain" not in f:
        raise ValueError("export_layouts: the parts have no tyres or skids, so the app's origin is not known")
    x0 = f["nose_x"] + f["xMain"]
    fwd = lambda P: x0 - P[..., 0]
    ext = {"side": [], "plan": []}
    for p in parts:
        if p.lod == "L3":
            continue
        for m, mat in p.meshes:
            if mat in ("livery_side", "livery_plan"):
                ext["plan" if mat == "livery_plan" else "side"].append(m.V)
    out = {}
    zplan = float(np.median(np.concatenate([att.level(V)[:, 2] for V in ext["plan"]]))) if ext["plan"] else 0.0       # the height a plan-view point is posed at
    boxes = {}
    for zone, Vs in ext.items():
        if not Vs:
            continue
        V = np.vstack(Vs)
        A, B = fwd(V), V[:, 2] if zone == "side" else np.abs(V[:, 1])
        boxes[zone] = [A.min() - 0.10, B.min() - 0.10, A.max() + 0.10, B.max() + 0.10]
    for name, lay in layouts.items():
        out[name] = {"note": lay.note}
        for zone in ("side", "plan"):
            z, box = getattr(lay, zone), boxes.get(zone)
            curves = []
            for c in z.curves:
                Q = polyline(c, step)
                if c.kind == "line":                                                      # straight on, 2 m past the painted parts
                    far = 2.0 + (np.hypot(box[2] - box[0], box[3] - box[1]) if box else 0.0)
                    e0, e1 = (Q[0] - Q[1]) / np.linalg.norm(Q[0] - Q[1]), (Q[-1] - Q[-2]) / np.linalg.norm(Q[-1] - Q[-2])
                    Q = np.vstack([Q[0] + far * e0, Q, Q[-1] + far * e1])
                else:
                    Q = Q[:-1]
                L = np.stack([Q[:, 0], np.zeros(len(Q)), Q[:, 1]], 1) if zone == "side" else np.stack([Q[:, 0], Q[:, 1], np.full(len(Q), zplan)], 1)
                W = att.point(L)
                curves.append({"kind": c.kind, "pts": np.stack([fwd(W), W[:, 2] if zone == "side" else W[:, 1]], 1)})
            out[name][zone] = {"box": box, "base": z.base, "curves": curves,
                               "layers": [{"slot": q.slot, "i": q.i, "lo": q.lo, "hi": q.hi, "j": q.j, "lo2": q.lo2, "hi2": q.hi2} for q in z.layers]}
    return _round(out, 4)


def check_layouts(layouts, cls, body=None, root=None, wing_slot=None) -> list:
    """Faults against the rules of the header: names not LAYOUT_NAMES[cls]; a curve that runs near the crown or keel of `body` (within 20 deg of the vertical, crossing it at less than
    30 deg); a side slot at the wing root (root = [(x, z)] level points on the edge of the root fairing) that differs from the plan zone's base slot.  -> sentences"""
    out = []
    names = LAYOUT_NAMES[cls]
    if set(layouts) != set(names):
        out.append(f"layouts {sorted(layouts)}: a {cls} has {sorted(names)}")
    for name, lay in layouts.items():
        used = {q.i for q in lay.side.layers} | {q.j for q in lay.side.layers if q.j is not None}
        for i, c in enumerate(lay.side.curves):
            if i not in used:
                out.append(f"{name}: side curve {i} is drawn but no layer uses it")
            if body is None:
                continue
            Q = polyline(c, 0.05)
            k = (Q[:, 0] > body.x0 + 0.05) & (Q[:, 0] < body.x1 - 0.05)
            x, z = Q[k, 0], Q[k, 1]
            if len(x) < 3:
                continue
            for edge, line, up in (("crown", body.z_top, True), ("keel", body.z_bot, False)):
                e, zm = line(x), body.z_mw(x)
                lim = zm + (e - zm) * np.cos(np.radians(20.0))
                near = ((z > lim) & (z < e)) if up else ((z < lim) & (z > e))
                slope = np.degrees(np.abs(np.arctan(np.gradient(z, x)) - np.arctan(np.gradient(e, x)))) if len(x) > 2 else 90.0
                bad = near & (slope < 30.0)
                if bad.sum() * 0.05 > 0.25:
                    out.append(f"{name}: side curve {i} runs along the {edge} from x = {x[bad].min():.2f} to {x[bad].max():.2f} m (rule: keep 20 deg away or cross it steeply)")
        if root is not None and len(root):
            r = np.asarray(root, float)
            want = wing_slot or lay.plan.base
            got = slots_at(lay.side, r[:, 0], r[:, 1])
            odd = sorted(set(got) - {want})
            if odd:
                out.append(f"{name}: at the wing root the side is painted {odd}, the wing {want!r}")
    return out


def slots_at(zone, a, b) -> list:
    """Name of the slot on top at points (a, b) of a zone."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    out = np.full(a.shape, zone.base, dtype=object)
    for q in zone.layers:
        d = distance(zone.curves[q.i], a, b)
        m = (d > q.lo) & (d < q.hi)
        if q.j is not None:
            d = distance(zone.curves[q.j], a, b)
            m &= (d > q.lo2) & (d < q.hi2)
        out[m] = q.slot
    return out.tolist()


def contact_sheet(parts, layouts, cls, path, att, view="side", exclude=(), P=None, size=(420, 236), cols=6, ssaa=2, zoom=1.0, target=None):
    """All layouts x all palettes of a livery class (weight > 0, exclusions left out) as one picture (design 5.4): each camera is rasterised once.  exclude = ['layout:Palette', '*:Palette'].
    -> path"""
    from PIL import Image, ImageDraw
    from .raster import Shot, _pil, shown, view_camera
    use = shown(parts)
    pals = [k for k, v in PALETTES.items() if v["weight"][cls] > 0]
    W, H = size
    cells = [(a, b) for a in layouts for b in pals if f"{a}:{b}" not in exclude and f"*:{b}" not in exclude]
    rows = int(np.ceil(len(cells) / cols))
    img = Image.new("RGB", (cols * W, rows * H), (255, 255, 255))
    s = Shot(use, view_camera(use, view, W, H, zoom=zoom, target=target), P, ssaa)
    for k, (a, b) in enumerate(cells):
        x, y = (k % cols) * W, (k // cols) * H
        img.paste(_pil(s.image(layouts[a], b, att)), (x, y))
        ImageDraw.Draw(img).text((x + 6, y + 4), f"{a}: {b}", fill=(20, 24, 30))
    img.save(path, quality=92)
    return path
