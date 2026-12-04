"""Zone 'pool' of house 2: the 20 x 40 ft pool with its coping, the automatic cover's roll in its open trough at the NW
end, two flights of entry steps, the deep-end ledge, the square spa in its east corner, lights, drains, skimmer lids and
the water surfaces.

Plan: survey/site.json through model/plan.py.  The water outline (site.pool_water at z 0) is fitted by a true
rectangle (12.63 x 6.05 m; the four surveyed corners lie within 3 cm of it); the coping's OUTER outline is the surveyed
ring itself, vertex for vertex, because zone 'ground' cuts exactly that hole into the flagstone.

LOCAL FRAME (metres; `_frame()`):
    origin  the water rectangle's WEST corner (the cover end, on the SW long wall), at the coping top = the deck, z 0
    x       along the length, NW (cover / deep end, toward the house) -> SE (shallow end, spa)
    y       across, SW wall (y 0) -> NE wall (y W)
    The spa fills the EAST corner: x in [L - SPA, L], y in [W - SPA, W].

PLAN REFERENCE (round 3): the aerial p29 (33 px / m) and the SfM top-down video frames 021500-022700 (39 px / m) both put
the water rectangle, the dam's outer and inner edges and the steps within ~1 px (3 cm) of this layout.  The ground
photographs' cameras fitted on the model (p22, p26, p20: 2-4 px rms) and p21's near field (its camera is tied to the
house, 20 m away: the NE coping line beside the spa is 30 px out) show 0.1-0.2 m residuals round the spa and the east
corner that are theirs, not the pool's: nothing is moved for them.

Read from the images:
    spa        2.42 m square outside; its mosaic-topped dam (0.34 m wide, six 2 in tiles) on the two pool sides lies a
               step BELOW the coping, just above the water -- not raised above the deck.  p22 (side-on from the SW, 11-13
               m): at the dam's S end, its W corner and its N end the top edge sits 0.105-0.11 m under the coping's top
               edge above it and 0.04 m over the waterline (the outer face and its mirror image in the water are ONE
               tile row each: together they read as a 0.08-0.10 m kerb); p21's meniscus glints put the spa water 0.05
               under the dam top; frame 154700 and p26 agree (DAM_Z -0.11).  p20 looks down on it from 13 m: the ray
               through the dam's W corner meets the model's corner within 0.16 m at z -0.11, 0.66 m toward the SE at
               z 0 and 2.45 m at z +0.40 -- the "0.5 m nearer the SE edge" of round 2 was the corner taken at deck
               height.  Inside a bench ring 0.42-0.45 m wide round
               a foot well (frame 022700 with refraction: benches SW 0.45, NW 0.45, SE 0.44), four floor fittings 0.83 x
               0.43 m apart, a step block 0.42 m square in the east corner
    steps S    3 treads in the south corner, edges parallel to the SW wall, nested; the top one narrow (p21 and
               frame 154700 rays at refracted depths; frame 022700: outer corners 1.3 / 0.35, 2.2 / 1.1, 2.6 / 1.45)
    steps W    a long top tread (swim-out bench) along the SW wall from the end wall to 1.55 m, then two 12 in treads
               to 1.86 and 2.17 m, 0.40 m out from the wall (frame 022700 drawn through the water with Snell's law: the
               dark bars between them are the risers; the aerial agrees within 0.1 m; frame 154700 shows the flight
               from the side)
    ledge N    a ledge on the NE wall from the end wall to 1.50 m from the NW end, 0.40 m wide, ~0.45 m deep (frame
               022700: its sunlit outer strip; p26: the slab under the water beside the roll)
    cover      NO lid strip in the water: at the NW end the automatic cover's white ROLL lies in an open trough between
               the lid stones' edge (x -0.03) and the pool's end wall.  From above (aerial, frame 022700: stone | dark
               gap | white band 0.17-0.20 m | dark line | mottled tile strip | water) it is the chord of a ~0.22 m roll
               at deck level; p26 and p23 see its top 0.035-0.06 m over the stone (a little higher at the NE end) with
               litter against its foot.  It runs from the SW wall line to 0.135 m short of the NE wall line (p26 0.13,
               p23 0.14).  The end wall is a beam with a tiled top ~0.12 m wide just above the water (the mottled
               strip; shaded in the winter aerial); the lid band ends 0.24 m short of the NE wall against the NE
               course's corner stone, and its joint runs on across the SW coping as a dark line (p23, p26)
    coping     4 ft stones (frame 022700: joints every 48 px = 1.24 m; SW side at 0.62 + 1.235 k from the NW end, NE
               side at 0.05 + 1.24 k), five across the SE end; the NW end = the cover vault's lid stones (p26: joints at
               y 0.87 / 2.14 / 3.17 / 4.58, ending at 5.80)
    light      one on the SW wall 8.15 m from the NW end (p21 ray onto the wall plane; apparent depth 0.37)
    drains     two on the deep floor (frame 022700's bright dots at refracted depth: x 2.3, y 2.5 / 3.45)
    deck lids  three round lids read in the aerial (0.6-1.0 m outside the long walls), two more from p21's rays at z 0,
               a small white one on the SE coping beside the spa (p21); under two of the NE lids the skimmer mouths,
               dark slots 0.44 m wide in the NE wall from the coping down to the water (p22, p23, p26)
    tile       the waterline band is the dam's own 2 in mosaic (p22's sunlit SE wall, p21's dam faces), dark in shade
    water      0.145 m under the coping top (p22: SE and NE walls, 0.135-0.15)
Typical values (not measurable): depths 2.4 m (NW) -> 1.0 m (SE), tread depths, spa bench 0.45 m / well 0.80 m under
its water, coping 50 mm thick, tile band to 0.30 m.

Coping UVs: every stone carries u along its course starting just past the photo patch's own joint (model/swatch.py
'coping': a 1.414 m strip with one joint at u 0.29-0.32), alternate stones mirrored, so the patch's joint never shows
inside a stone (COPING_PATCH; the one 1.41 m lid stone carries it 3 cm from its end).

WHITE-MODEL LINES: the white model draws water as a plain opaque sheet, which hid the steps.  The water sheets carry
5 cm strips over the edges of the entry steps, the ledge and the spa's foot well whose NORMAL points straight down:
plain shading draws them as darker lines (sky-lit from below only), while the finished look's water takes its normal
from the ripple field and shows no trace of them (LINE_W, LINE_NORMAL).

SHADOW LIDS: hidden downward-facing sheets under the deck, through the cover roll and inside the end beam make the
pool's walls cast their shadows onto the floor (build(): the water look tests the shadow where the light entered the
water plane, and single upward faces cast nothing)."""
from __future__ import annotations

import math

import numpy as np

from model import plan
from model.kit import Geo, Part, UP

# the deep end needs no material of its own: the viewer's water look (looks/water.js) absorbs light with the real depth
PLASTER, PLASTER_DEEP, MOSAIC, ROLL = 'pool_plaster', 'pool_plaster', 'spa_mosaic', 'pool_cover_roll'
# the waterline band is the dam's own 2 in mosaic (p22: 5-6 cm joints on the NE and SE walls, light where the sun is on
# it, as on the dam; frame 022700: the end beam's mottled top) -- not a separate 6 in tile
TILE = MOSAIC
MATERIALS = {
    PLASTER: dict(color=(0.42, 0.62, 0.66), roughness=0.9),            # grey-turquoise plaster, treads, benches
    MOSAIC: dict(color=(0.45, 0.43, 0.44), roughness=0.25, metallic=0.2),   # iridescent glass mosaic of the spa dam
    ROLL: dict(color=(0.86, 0.87, 0.88), roughness=0.45),             # the automatic cover's white roll (p23, p26)
    'pool_light': dict(color=(0.85, 0.92, 0.95), roughness=0.3, emissive=(0.25, 0.4, 0.45)),
    'pool_fitting': dict(color=(0.82, 0.83, 0.82), roughness=0.5),
    'pool_gap': dict(color=(0.012, 0.013, 0.015), roughness=0.9),
    'coping_joint': dict(color=(0.42, 0.40, 0.36), roughness=0.95),
    'skimmer_lid': dict(color=(0.62, 0.60, 0.54), roughness=0.7),
    'spa_water': dict(color=(0.041, 0.42, 0.60), roughness=0.05, alpha=0.86),
}

# ---- sizes (metres) -------------------------------------------------------------------------------------------------
WATER_DROP = 0.145           # water surface under the coping top (p22: 0.135-0.15 on the NE and SE walls)
SPA_DROP = 0.16              # spa water under the coping top (p21: the meniscus glints 0.05 under the dam top)
DAM_Z = -0.11                # top of the spa's mosaic dam: a step below the coping, 0.04 above the water (p22, r3)
COPING_T, OVERHANG, GAP = 0.05, 0.02, 0.01
TILE_BOT = -0.30             # bottom of the waterline tile band
JOINT = 0.004                # half a coping joint
DEPTH = ((0.0, 2.4), (0.30, 2.4), (0.62, 1.1), (1.0, 1.0))     # (fraction of the length from the NW end, water depth)
DEEP_UNTIL = 0.46            # floor strips whose middle lies before this fraction take the darker plaster
SPA, DAM = 2.42, 0.34
SPA_BENCH = dict(sw=0.45, nw=0.45, ne=0.42, se=0.44)      # bench widths; the foot well is what they leave
SPA_BENCH_D, SPA_WELL_D = 0.45, 0.80
SPA_STEP = (0.42, 0.22)      # east-corner step block: (side, depth under the spa water)
SPA_FIT = (0.83, 0.43)       # spacing of the four floor fittings along x, y (frame 022700; p21 shows the NW pair)
# the cover end (NW): the lid stones end at x LID_EDGE; beyond them an open trough holds the cover's roll (axis x, z;
# radius; from y0 to W - y1), whose top stands a few cm over the deck; the pool's end wall is a beam (x BEAM[0] .. BEAM[1],
# top BEAM[2]) between the trough and the water
LID_EDGE, TROUGH_Z = -0.03, -0.19
COVER_ROLL = dict(x=0.085, z=(-0.088, -0.072), r=0.11, y0=0.015, y1=0.135)     # z: at the SW end, at the NE end
BEAM = (0.18, 0.30, -0.06)
WALL_NW = BEAM[1]
STEPS_S = ((1.3, 0.35, 0.20), (2.2, 1.10, 0.45), (2.6, 1.45, 0.70))    # (along the SW wall, out from it, depth)
STEPS_W = ((1.55, 0.30), (1.86, 0.60), (2.17, 0.90))     # treads along the SW wall from the NW wall: (SE edge x, depth)
STEPS_W_OUT = 0.40
LEDGE_N = dict(x0=WALL_NW, x1=1.50, out=0.40, depth=0.45)
LIGHTS = ((8.15, 0.42),)     # on the SW wall: (x, depth under the coping top)
DRAINS = ((2.3, 2.5), (2.3, 3.45))
DECK_FITTINGS = ((12.75, 4.98, 0.055),)      # small white round lid on the SE coping beside the spa (p21 ray): x, y, r
SKIMMERS = ((10.72, -0.62), (2.29, 6.60), (4.34, 7.07), (7.43, -1.05), (8.69, 6.50))    # deck lids (local x, y)
# skimmer mouths in the NE wall under two of those lids (p22: dark slots 0.44 m wide from the coping to the water at x
# 2.07-2.49 and 8.49-8.92; p23 2.16-2.60); no slot under the lid at x 4.34; the SW wall's face is not seen closely
SKIMMER = dict(x=(2.33, 8.71), w=0.44, bot=-0.21, deep=0.16)
# coping stones: joints along each course (frame 022700 at 39 px / m; the lid stones from p26's rays)
STONE = 1.235
SW_JOINTS = tuple(0.62 + STONE * k for k in range(10))           # local x, from the lid band's edge
NE_JOINTS = tuple(0.05 + 1.24 * k for k in range(11))            # local x; the first closes the north corner stone
LID_JOINTS = (0.87, 2.14, 3.17, 4.58)                            # local y along the NW lid band
LID_END = 0.24                                                   # ... which ends this far short of the NE wall line
SE_STONES = 5
SHADOW_LID = 1.2             # how far the hidden shadow sheet runs under the deck round the pool (see build());
                             # the patio is level that far (it dips beyond 1.5 m at the north corner)
# the water sheets: the border whose UV carries the distance to the wall (the look's meniscus line), and the WHITE-MODEL
# LINES: LINE_W-wide strips of the sheet along the underwater step / ledge / bench edges whose normal (world) points
# down, so the white model's opaque water shows them as darker lines; the finished look's water takes its normal from
# the ripple field and draws them like the water round them
WATER_EDGE, LINE_W = 0.06, 0.05
LINE_NORMAL = (0.0, 0.0, -1.0)
# model/swatch.py's 'coping' patch: (period along u, where its joint-free run starts, the run's length)
COPING_PATCH = (1.4141, 0.33, 1.36)


def _frame():
    """Origin (world x, y), unit axes ex / ey, L, W of the rectangle fitted to the surveyed water corners (W N E S)."""
    r = plan.aerial_ring(plan.site('site.pool_water')['poly'], 0.0)
    w, n, e, s = r
    ex = (s - w) + (e - n)
    ex /= np.linalg.norm(ex)
    ey = np.array([-ex[1], ex[0]])
    if ey @ (n - w) < 0:
        ey = -ey
    c = r.mean(0)
    L = 0.5 * ((s - w) @ ex + (e - n) @ ex)
    W = 0.5 * ((n - w) @ ey + (e - s) @ ey)
    o = c - ex * L / 2 - ey * W / 2
    return o, ex, ey, float(L), float(W)


def spa_well(L, W):
    """The spa's foot well (x0, y0, x1, y1) in the local frame."""
    b = SPA_BENCH
    return L - SPA + DAM + b['nw'], W - SPA + DAM + b['sw'], L - b['se'], W - b['ne']


def _face(g, mat, pts, toward, **kw):
    """Planar polygon whose normal points toward `toward`."""
    pts = np.asarray(pts, float)
    q = np.roll(pts, -1, 0)
    n = np.array([((pts[:, 1] - q[:, 1]) * (pts[:, 2] + q[:, 2])).sum(),
                  ((pts[:, 2] - q[:, 2]) * (pts[:, 0] + q[:, 0])).sum(),
                  ((pts[:, 0] - q[:, 0]) * (pts[:, 1] + q[:, 1])).sum()])
    if n @ np.asarray(toward, float) < 0:
        pts = pts[::-1]
    g.poly(mat, pts, **kw)


def _top(g, mat, x0, y0, x1, y1, z):
    _face(g, mat, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], (0, 0, 1))


def _vwall(g, mat, a, b, z0, z1, toward):
    """Vertical rectangle over the plan segment a -> b between heights z0 and z1."""
    if abs(z1 - z0) < 1e-6:
        return
    _face(g, mat, [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], toward)


def _disc(g, mat, c, n, r, seg=14):
    c, n = np.asarray(c, float), np.asarray(n, float)
    u = np.cross(n, UP)
    u = u / np.linalg.norm(u) if np.linalg.norm(u) > 1e-6 else np.array([1.0, 0, 0])
    v = np.cross(n, u)
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    _face(g, mat, [c + r * (math.cos(t) * u + math.sin(t) * v) for t in a], n)


def _block(g, mat, x0, y0, x1, y1, z_top, z_bot, faces='xXyY'):
    """Underwater block (tread, bench): top + the listed side faces down to z_bot (scalar or f(x))."""
    zb = z_bot if callable(z_bot) else (lambda x: z_bot)
    _top(g, mat, x0, y0, x1, y1, z_top)
    if 'x' in faces:
        _vwall(g, mat, (x0, y0), (x0, y1), zb(x0), z_top, (-1, 0, 0))
    if 'X' in faces:
        _vwall(g, mat, (x1, y0), (x1, y1), zb(x1), z_top, (1, 0, 0))
    for f, y, nrm in (('y', y0, (0, -1, 0)), ('Y', y1, (0, 1, 0))):
        if f in faces:
            _face(g, mat, [(x0, y, zb(x0)), (x1, y, zb(x1)), (x1, y, z_top), (x0, y, z_top)], nrm)


def _on(P, Q, axis, v):
    """The point of the line P-Q whose coordinate `axis` is v."""
    return P + (Q - P) * ((v - P[axis]) / (Q[axis] - P[axis]))


def coping_courses(L, W, outer):
    """The coping as four courses of stones in the local plan: [(axis the course runs along, [stone polygon, ...])].

    The NW lid band runs through the west corner and stops LID_END short of the NE wall line; the NE course's corner
    stone closes the north corner; both long courses run through to the SE end's outer corners and the SE end's five
    stones lie between them (frame 022700, p26).  outer = the surveyed ring's corners W N E S (local x, y)."""
    OW, ON, OE, OS = (np.asarray(p, float) for p in outer)
    ov, xl = OVERHANG, LID_EDGE
    y_lid = W - LID_END
    p_w = np.array([xl, _on(OS, OW, 0, xl)[1]])              # the lid edge's line on the SW outer edge
    q_s = _on(OE, OS, 1, ov)                                 # the SE outer edge at the long courses' inner lines
    q_n = _on(OE, OS, 1, W - ov)

    def run(axis, lines):
        """Stones between consecutive joint lines (inner point, outer point), each drawn back JOINT from its joints."""
        d = np.eye(2)[axis] * (1.0 if lines[-1][0][axis] > lines[0][0][axis] else -1.0)
        return [np.array([i0 + d * JOINT, i1 - d * JOINT, o1 - d * JOINT, o0 + d * JOINT])
                for (i0, o0), (i1, o1) in zip(lines[:-1], lines[1:])]

    lid = run(1, [(p_w, OW)] + [(np.array([xl, y]), _on(OW, ON, 1, y)) for y in LID_JOINTS + (y_lid,)])
    x0 = NE_JOINTS[0]
    corner = np.array([_on(OW, ON, 1, y_lid) + (0, JOINT), (xl, y_lid + JOINT), (xl, W - ov), (x0 - JOINT, W - ov),
                       _on(ON, OE, 0, x0) - (JOINT, 0), ON])                    # the north corner stone (an L)
    ne = [corner] + run(0, [(np.array([x, W - ov]), _on(ON, OE, 0, x)) for x in NE_JOINTS if x < q_n[0] - 0.3]
                        + [(q_n, OE)])
    sw = run(0, [(np.array([xl, ov]), p_w)] + [(np.array([x, ov]), _on(OS, OW, 0, x)) for x in SW_JOINTS
                                                if x < q_s[0] - 0.3] + [(q_s, OS)])
    ys = np.linspace(ov, W - ov, SE_STONES + 1)
    se = run(1, [(np.array([L - ov, y]), _on(OE, OS, 1, y)) for y in ys])
    return [(1, lid), (0, ne), (0, sw), (1, se)]


def _strip(pts, w):
    """A thin polygon of width w along an open polyline of axis-parallel segments (mitred at its corners)."""
    pts = np.asarray(pts, float)
    d = [(b - a) / np.linalg.norm(b - a) for a, b in zip(pts[:-1], pts[1:])]
    nl = [np.array([-v[1], v[0]]) for v in d]
    left = [pts[0] + nl[0] * w / 2] + [p + (n0 + n1) * w / 2 for p, n0, n1 in zip(pts[1:-1], nl[:-1], nl[1:])] \
        + [pts[-1] + nl[-1] * w / 2]
    right = [pts[0] - nl[0] * w / 2] + [p - (n0 + n1) * w / 2 for p, n0, n1 in zip(pts[1:-1], nl[:-1], nl[1:])] \
        + [pts[-1] - nl[-1] * w / 2]
    return np.array(left + right[::-1])


def _sheet(geo, mat, ring, z, lines=(), rings=(), line_n=UP):
    """A water surface over the plan polygon `ring` (counter-clockwise, axis-parallel edges, every edge a tiled wall).

    UV = (0, distance to the wall in metres) on a WATER_EDGE-wide border and (0, 1) inside: the water look draws the
    meniscus from it.  lines (thin polygons) and rings ((x0, y0, x1, y1) rectangles drawn as LINE_W-wide frames) are
    cut out of the sheet and laid back in with the normal line_n: the finished look's water takes its normal from
    the ripple field, so they cannot be seen there, while the white model's plain water shades them darker -- the
    outlines of the steps, ledges and benches under the water (WHITE-MODEL LINES in the module docstring)."""
    ring = np.asarray(ring, float)
    n = len(ring)
    e = WATER_EDGE
    q = []
    for i in range(n):                                   # the ring moved e inward
        d0, d1 = ring[i] - ring[i - 1], ring[(i + 1) % n] - ring[i]
        d0, d1 = d0 / np.linalg.norm(d0), d1 / np.linalg.norm(d1)
        q.append(ring[i] + e * (np.array([-d0[1], d0[0]]) + np.array([-d1[1], d1[0]])))
    q = np.array(q)
    m = geo.mesh(mat)

    def add(poly, nrm, v, holes=()):
        tmp = Geo().poly(mat, [(p[0], p[1], z) for p in poly], holes=[[(p[0], p[1], z) for p in h] for h in holes])
        t = tmp.mesh(mat)
        a_, b_, c_ = t.V[t.F[:, 0]], t.V[t.F[:, 1]], t.V[t.F[:, 2]]
        F = np.where((np.cross(b_ - a_, c_ - a_)[:, 2] < 0)[:, None], t.F[:, ::-1], t.F)     # every triangle faces up
        uv = np.c_[np.zeros(len(t.V)), np.full(len(t.V), 1.0) if v is None else v]
        m.add(t.V, np.tile(nrm, (len(t.V), 1)), uv, F)

    for i in range(n):
        j = (i + 1) % n
        add([ring[i], ring[j], q[j], q[i]], UP, [0.0, 0.0, e, e])
    h = LINE_W / 2
    frames = [(r[0] - h, r[1] - h, r[2] + h, r[3] + h) for r in rings]
    rect = lambda x0, y0, x1, y1: [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    add(q, UP, None, holes=[list(l) for l in lines] + [rect(*f) for f in frames])
    for l in lines:
        add(l, line_n, None)
    for (x0, y0, x1, y1), f in zip(rings, frames):
        o_, i_ = rect(*f), rect(x0 + h, y0 + h, x1 - h, y1 - h)
        for k in range(4):
            add([o_[k], o_[(k + 1) % 4], i_[(k + 1) % 4], i_[k]], line_n, None)
        add(i_, UP, None)


def build():
    o, ex, ey, L, W = _frame()
    g = Geo()                                    # local coordinates
    wl = -WATER_DROP
    xw = WALL_NW                                 # the NW wall's face (the trough and the beam lie outside it)
    xs, ys = L - SPA, W - SPA                    # the spa's outer faces toward the pool
    xi, yi = xs + DAM, ys + DAM                  # its inner faces
    prof = [(f * L, d) for f, d in DEPTH]

    def fz(x):
        return wl - float(np.interp(x, [p[0] for p in prof], [p[1] for p in prof]))

    # ---- floor (strips along the length; the deep ones darker) and the plaster walls ------------------------------
    xk = sorted(set([xw, L, xs] + [p[0] for p in prof if p[0] > xw]))
    cuts = []
    for a, b in zip(xk[:-1], xk[1:]):
        n = max(1, int(math.ceil((b - a) / 1.0)))
        cuts += list(np.linspace(a, b, n + 1)[:-1])
    cuts.append(L)
    for x0, x1 in zip(cuts[:-1], cuts[1:]):
        mat = PLASTER_DEEP if (x0 + x1) / 2 < DEEP_UNTIL * L else PLASTER
        y1 = ys if x0 >= xs - 1e-9 else W
        _face(g, mat, [(x0, 0, fz(x0)), (x1, 0, fz(x1)), (x1, y1, fz(x1)), (x0, y1, fz(x0))], (0, 0, 1))
        for y, nrm, on in ((0.0, (0, 1, 0), True), (W, (0, -1, 0), x0 < xs - 1e-9)):
            if on:
                _face(g, mat, [(x0, y, fz(x0)), (x1, y, fz(x1)), (x1, y, TILE_BOT), (x0, y, TILE_BOT)], nrm)
        if x0 >= xs - 1e-9:                      # the spa's outer wall along the pool (below its mosaic band)
            _face(g, mat, [(x0, ys, fz(x0)), (x1, ys, fz(x1)), (x1, ys, TILE_BOT), (x0, ys, TILE_BOT)], (0, -1, 0))
    _vwall(g, PLASTER_DEEP, (xw, 0), (xw, W), fz(xw), TILE_BOT, (1, 0, 0))          # NW end
    _vwall(g, PLASTER, (L, 0), (L, ys), fz(L), TILE_BOT, (-1, 0, 0))                # SE end
    _vwall(g, PLASTER, (xs, ys), (xs, W), fz(xs), TILE_BOT, (-1, 0, 0))             # spa wall toward the NW

    # ---- waterline tile, shadow gap, coping -----------------------------------------------------------------------
    zt = -(COPING_T + GAP)
    sk = SKIMMER
    mouths = [[(x - sk['w'] / 2, W, sk['bot']), (x + sk['w'] / 2, W, sk['bot']), (x + sk['w'] / 2, W, zt - 0.004),
               (x - sk['w'] / 2, W, zt - 0.004)] for x in sk['x']]
    for a, b, nrm, holes in (((LID_EDGE, 0), (L, 0), (0, 1, 0), ()), ((L, 0), (L, ys), (-1, 0, 0), ()),
                             ((LID_EDGE, W), (xs, W), (0, -1, 0), mouths)):
        _face(g, TILE, [(a[0], a[1], TILE_BOT), (b[0], b[1], TILE_BOT), (b[0], b[1], zt), (a[0], a[1], zt)], nrm,
              holes=holes)
        _vwall(g, 'pool_gap', a, b, zt, -COPING_T, nrm)
    for m in mouths:                                 # the skimmer mouths in the NE wall: dark throats, a white weir float
        (x0, _, z0), (x1, _, z1) = m[0], m[2]
        y1 = W + sk['deep']
        _vwall(g, 'pool_gap', (x0, y1), (x1, y1), z0, z1, (0, -1, 0))
        _vwall(g, 'pool_gap', (x0, W), (x0, y1), z0, z1, (1, 0, 0))
        _vwall(g, 'pool_gap', (x1, W), (x1, y1), z0, z1, (-1, 0, 0))
        _face(g, 'pool_gap', [(x0, W, z1), (x1, W, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, -1))
        _face(g, 'pool_gap', [(x0, W, z0), (x1, W, z0), (x1, y1, z0), (x0, y1, z0)], (0, 0, 1))
        _disc(g, 'pool_fitting', ((x0 + x1) / 2, y1 - 0.004, wl + 0.035), (0, -1, 0), 0.022, seg=8)
    # coping: four courses of stones between the surveyed outer ring and the inner edge (the water rectangle moved
    # OVERHANG into the pool on three sides; the lid stones' edge at the cover end)
    cop = plan.aerial_ring(plan.site('site.pool_coping')['poly'], 0.0)
    outer = np.stack([(cop - o) @ ex, (cop - o) @ ey], 1)                 # local; order W N E S like the water
    inner = np.array([(LID_EDGE, OVERHANG), (LID_EDGE, W - OVERHANG), (L - OVERHANG, W - OVERHANG),
                      (L - OVERHANG, OVERHANG)])
    g.poly('coping_joint', [(p[0], p[1], -JOINT) for p in outer[::-1]],
           holes=[[(p[0], p[1], -JOINT) for p in inner[::-1]]])
    period, u0, free = COPING_PATCH
    k = 0
    for axis, stones in coping_courses(L, W, outer):
        d = np.eye(2)[axis]
        for q in stones:
            sa = q @ d
            if k % 2 == 0 or sa.max() - sa.min() > free:      # u from the start of the patch's joint-free run ...
                uu, org = d, d * (sa.min() - u0)
            else:                                             # ... or mirrored, ending where that run ends
                uu, org = -d, d * (sa.min() + u0 + free)
            org = org + np.eye(2)[1 - axis] * (q @ np.eye(2)[1 - axis]).min() + 0.37 * k * np.eye(2)[1 - axis]
            _face(g, 'coping', [(p[0], p[1], 0.0) for p in q], (0, 0, 1), uv_u=(uu[0], uu[1], 0.0),
                  uv_o=(org[0], org[1], 0.0))
            k += 1
    for i in range(4):                                                    # the inner faces, looking into the pool
        a, b = inner[i], inner[(i + 1) % 4]
        nrm = np.array([L / 2, W / 2]) - (a + b) / 2
        _vwall(g, 'coping', a, b, -COPING_T, 0.0, (nrm[0], nrm[1], 0))
    # the underside of the overhang (seen from low across the water)
    for x0, y0, x1, y1 in ((LID_EDGE, 0.0, L, OVERHANG), (LID_EDGE, W - OVERHANG, L, W), (L - OVERHANG, 0.0, L, W)):
        _face(g, 'pool_gap', [(x0, y0, -COPING_T), (x1, y0, -COPING_T), (x1, y1, -COPING_T), (x0, y1, -COPING_T)],
              (0, 0, -1))

    # ---- automatic cover: the open trough at the NW end with the cover's roll, the beam between it and the water ----
    b0, b1, bz = BEAM
    _top(g, 'pool_gap', LID_EDGE, 0.0, b0, W, TROUGH_Z)                               # the trough: floor and walls
    _vwall(g, 'pool_gap', (LID_EDGE, 0), (LID_EDGE, W), TROUGH_Z, -COPING_T, (1, 0, 0))
    _vwall(g, 'pool_gap', (b0, 0), (b0, W), TROUGH_Z, bz, (-1, 0, 0))
    _top(g, TILE, b0, 0.0, b1, W, bz)                                          # the beam's tiled top and face
    _vwall(g, TILE, (b1, 0), (b1, W), TILE_BOT, bz, (1, 0, 0))
    cr = COVER_ROLL
    g.cylinder(ROLL, (cr['x'], cr['y0'], cr['z'][0]), (cr['x'], W - cr['y1'], cr['z'][1]), cr['r'], n=20)
    # the lid's joint runs on across the SW coping (a dark line in p23 and p26)
    _top(g, 'pool_gap', LID_EDGE - 0.006, outer[0][1] + 0.01, LID_EDGE + 0.006, OVERHANG, 0.003)

    # ---- steps and ledges ------------------------------------------------------------------------------------------
    for along, out, dep in reversed(STEPS_S):                             # south corner, nested from the corner
        _block(g, PLASTER, L - along, 0.0, L, out, wl - dep, fz, faces='xY')
    x0 = xw
    for x1, dep in STEPS_W:                                               # west corner: bench + two treads along the SW wall
        _block(g, PLASTER, x0, 0.0, x1, STEPS_W_OUT, wl - dep, fz(0), faces='XY')
        x0 = x1
    e = LEDGE_N
    _block(g, PLASTER, e['x0'], W - e['out'], e['x1'], W, wl - e['depth'], fz(0), faces='xXy')

    # ---- spa -------------------------------------------------------------------------------------------------------
    # dam top (mosaic, a step below the coping): an L along the two pool sides
    zd = DAM_Z
    _top(g, MOSAIC, xs, ys, L, yi, zd)
    _top(g, MOSAIC, xs, yi, xi, W, zd)
    _vwall(g, MOSAIC, (xs, ys), (L, ys), TILE_BOT, zd, (0, -1, 0))        # outer faces, mosaic to under the water
    _vwall(g, MOSAIC, (xs, ys), (xs, W), TILE_BOT, zd, (-1, 0, 0))
    for a, b, nrm in (((L, ys), (L, yi), (-1, 0, 0)), ((xs, W), (xi, W), (0, -1, 0))):     # the pool walls' tile over
        _vwall(g, TILE, a, b, zd, zt, nrm)                                               # the dam's two ends (p22)
        _vwall(g, 'pool_gap', a, b, zt, -COPING_T, nrm)
    sw = -SPA_DROP
    zb, zw = sw - SPA_BENCH_D, sw - SPA_WELL_D
    for a, b, nrm, dam in (((xi, yi), (L, yi), (0, 1, 0), True), ((xi, yi), (xi, W), (1, 0, 0), True),
                           ((xi, W), (L, W), (0, -1, 0), False), ((L, yi), (L, W), (-1, 0, 0), False)):
        top = zd if dam else zt
        _vwall(g, MOSAIC if dam else TILE, a, b, TILE_BOT, top, nrm)
        if not dam:
            _vwall(g, 'pool_gap', a, b, zt, -COPING_T, nrm)
        _vwall(g, PLASTER, a, b, zb, TILE_BOT, nrm)
    wx0, wy0, wx1, wy1 = spa_well(L, W)                                   # the central foot well
    g.poly(PLASTER, [(xi, yi, zb), (L, yi, zb), (L, W, zb), (xi, W, zb)],  # the bench ring round it
           holes=[[(wx0, wy0, zb), (wx0, wy1, zb), (wx1, wy1, zb), (wx1, wy0, zb)]])
    for a, b, nrm in (((wx0, wy0), (wx1, wy0), (0, 1, 0)), ((wx0, wy1), (wx1, wy1), (0, -1, 0)),
                      ((wx0, wy0), (wx0, wy1), (1, 0, 0)), ((wx1, wy0), (wx1, wy1), (-1, 0, 0))):
        _vwall(g, PLASTER, a, b, zw, zb, nrm)
    _top(g, PLASTER, wx0, wy0, wx1, wy1, zw)
    st = SPA_STEP                                                         # entry step block in the east corner
    _block(g, PLASTER, L - st[0], W - st[0], L, W, sw - st[1], zb, faces='xy')
    cx, cy, hx, hy = (wx0 + wx1) / 2, (wy0 + wy1) / 2, SPA_FIT[0] / 2, SPA_FIT[1] / 2
    for dx, dy in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)):                   # four round floor fittings (aerial, 022700)
        _disc(g, 'pool_light', (cx + dx, cy + dy, zw + 0.004), (0, 0, 1), 0.10)
    for fx in (0.3, 0.7):                                                 # jets in the SW bench's back wall
        _disc(g, 'pool_fitting', (xi + (L - xi) * fx, yi + 0.004, sw - 0.25), (0, 1, 0), 0.035, seg=8)

    # ---- fittings --------------------------------------------------------------------------------------------------
    for x, dep in LIGHTS:
        _disc(g, 'pool_fitting', (x, 0.004, -dep), (0, 1, 0), 0.13)
        _disc(g, 'pool_light', (x, 0.008, -dep), (0, 1, 0), 0.10)
    for x, y in DRAINS:
        _disc(g, 'pool_fitting', (x, y, fz(x) + 0.006), (0, 0, 1), 0.16)
    for x, y in SKIMMERS:                                                 # round lids in the deck
        _disc(g, 'skimmer_lid', (x, y, 0.006), (0, 0, 1), 0.14)
        _disc(g, 'pool_gap', (x, y, 0.004), (0, 0, 1), 0.155)
    for x, y, r in DECK_FITTINGS:
        _disc(g, 'pool_fitting', (x, y, 0.005), (0, 0, 1), r, seg=10)

    # ---- shadow lids -----------------------------------------------------------------------------------------------
    # The water look decides an underwater point's sun shadow where its light ENTERED the water plane (refraction), and
    # the viewer's shadow map holds back faces only: the deck, the coping, the cover roll and the end beam are seen
    # from their lit side and cast nothing there, so light "entered" through them and the walls' shadows on the floor
    # were hollow (a thin line 0.3-0.7 m from the wall with lit plaster behind it: round 2's aerial render; the
    # photographs show a solid dark band along the sunward walls).  Downward-facing sheets close those bodies for the
    # shadow map: under the deck and the coping, through the roll over its trough, inside the beam.  They face down
    # (culled from every view above them, hidden inside their bodies from the water's mirror) and stand more than the
    # shadow map's depth bias (5.5 cm along the ray) above the water plane.  The spa's dam stands only 3.5 cm over
    # the water: no hidden sheet can do the same for it (open issue).
    m_, ov = SHADOW_LID, OVERHANG
    _face(g, 'pool_gap', [(LID_EDGE - m_, -m_, -0.01), (L + m_, -m_, -0.01), (L + m_, W + m_, -0.01),
                          (LID_EDGE - m_, W + m_, -0.01)], (0, 0, -1),
          holes=[[(LID_EDGE, ov, -0.01), (L - ov, ov, -0.01), (L - ov, W - ov, -0.01), (LID_EDGE, W - ov, -0.01)]])
    _face(g, 'pool_gap', [(LID_EDGE, ov, -0.03), (b0, ov, -0.03), (b0, W - ov, -0.03), (LID_EDGE, W - ov, -0.03)],
          (0, 0, -1))
    _face(g, 'pool_gap', [(b0, ov, bz - 0.004), (b1, ov, bz - 0.004), (b1, W - ov, bz - 0.004), (b0, W - ov, bz - 0.004)],
          (0, 0, -1))

    # ---- water -----------------------------------------------------------------------------------------------------
    R = np.array([[ex[0], ey[0], 0.0], [ex[1], ey[1], 0.0], [0.0, 0.0, 1.0]])
    t = np.array([o[0], o[1], 0.0])
    water = Geo()
    line_n = R.T @ np.asarray(LINE_NORMAL, float)                         # the white-model lines' normal, local
    line_n = line_n / np.linalg.norm(line_n)
    e0, h = WATER_EDGE + 0.01, LINE_W / 2
    lines = [_strip([(L - al, e0), (L - al, out), (L - e0, out)], LINE_W) for al, out, dep in STEPS_S]
    x0 = xw + e0
    for x1, dep in STEPS_W:                                               # each tread: its outer edge and its nosing
        lines.append(_strip([(x0, STEPS_W_OUT), (x1, STEPS_W_OUT), (x1, e0)], LINE_W))
        x0 = x1 + h + 0.01
    lines.append(_strip([(xw + e0, W - e['out']), (e['x1'], W - e['out']), (e['x1'], W - e0)], LINE_W))
    pool_ring = [(xw, 0.0), (L, 0.0), (L, ys), (xs, ys), (xs, W), (xw, W)]
    _sheet(water, 'pool_water', pool_ring, wl, lines=lines, line_n=line_n)
    spa_rect = (xi, yi, L, W)
    _sheet(water, 'spa_water', [(xi, yi), (L, yi), (L, W), (xi, W)], sw, rings=[(wx0, wy0, wx1, wy1)], line_n=line_n)
    pool_rects = [(xw, 0.0, xs, W), (xs, 0.0, L, ys)]

    shell, wat = Geo().merge(g, R=R, t=t), Geo().merge(water, R=R, t=t)

    def world(x, y, z=0.0):
        return [round(float(v), 3) for v in (t + R @ np.array([x, y, z]))]

    info = dict(origin=world(0, 0), ex=[round(float(v), 4) for v in ex], ey=[round(float(v), 4) for v in ey],
                length=round(L, 3), width=round(W, 3), water_z=wl, spa_water_z=sw, coping_z=0.0, dam_z=zd,
                depth=[[round(a, 2), d] for a, d in prof],
                pool_water=[[world(r[0], r[1], wl), world(r[2], r[1], wl), world(r[2], r[3], wl),
                             world(r[0], r[3], wl)] for r in pool_rects],
                spa_water=[world(spa_rect[0], spa_rect[1], sw), world(spa_rect[2], spa_rect[1], sw),
                           world(spa_rect[2], spa_rect[3], sw), world(spa_rect[0], spa_rect[3], sw)],
                lights=[world(x, 0, -d) for x, d in LIGHTS], spa=[world(xs, ys), world(L, ys), world(L, W), world(xs, W)],
                cover_roll=[world(cr['x'], cr['y0'], cr['z'][0]), world(cr['x'], W - cr['y1'], cr['z'][1])])
    return [Part('pool_shell', shell, group='site', extras=info),
            Part('pool_water', wat, group='site', extras=dict(kind='water', water_z=wl))]


if __name__ == '__main__':
    o, ex, ey, L, W = _frame()
    print('pool: origin %s  ex %s  L %.2f  W %.2f' % (np.round(o, 2), np.round(ex, 3), L, W))
    r = plan.aerial_ring(plan.site('site.pool_water')['poly'], 0.0)
    for name, p, q in zip('WNES', r, [(0, 0), (0, W), (L, W), (L, 0)]):
        print('  corner %s: survey %s  fitted %s' % (name, np.round(p, 2), np.round(o + ex * q[0] + ey * q[1], 2)))
    print('triangles', sum(p.ntri for p in build()))
