"""Zone 'yard' of house 2: the built things in the garden (white model: massing + correct shapes).

  fireplace      fieldstone outdoor fireplace NE of the pool (cap 4.1 m above the deck: tools/epi.py, aerial cap ->
                 frames 125900 / 158300) with its hearth / seat wall, facing SW over the lounge
  lounge         2 teak loveseats facing each other over a coffee table, 2 armchairs, 2 side tables (aerial + frame
                 140500), the closed umbrella on its base block
  arbor          dark timber pergola SE of the pool (45.5 deg, column grid solved on p20): 4 white 0.46 m columns on
                 plinths with stepped caps, double beams with bevelled ends 0.86 m past the columns, rafters every
                 0.6 m with cut tails, slats on top, a flat irregular rose / vine mat on them; a two-tier bar + 6
                 stools on the pool side, the BBQ counter (rounded-lid grill under the middle of the SE beam) with an L
                 return + sink to the bar, lanterns on the columns' inner faces
  porch_furniture   the NC recess's 12-seat teak dining set, the BG patio's two armchairs + table, the PB patio's
                 table with two benches, pots
  play           the play structure in the chip yard (p19 / aerial / frame 140500; heights absolute): roofed tower
                 (ridge N-S, 48 deg) on a base frame round a sand pit, the raised slat-walled bridge south to the
                 two-level fort (swings under the bridge), monkey-bar swing beam west to a ladder-legged A-frame
                 (tyre swing), the stand with its green bar NW of the tower, green slides east / south-west, ramp
  garden         picket fence + gate round the vegetable garden, 4 raised timber beds; the play area's north fence
                 and timber edging (the guessed board fence on the upper terrace is not built: round 6)
  small          outdoor shower (guess), utility boxes, path lights, lawn bench

Positions: survey/site.json through model/plan.py at the real heights; everything stands on plan.ground_z.
Heights not measurable are typical values (see the constants)."""
from __future__ import annotations

import math

import numpy as np

from model import plan
from model import furniture as F
from model import fixtures as X
from model.kit import Geo, Part, UP

STONE, CAP, TIMBER, PLAYWOOD, SLIDE = 'yard_fieldstone', 'yard_stone_cap', 'yard_timber_dark', 'yard_wood_grey', 'yard_slide_green'
WHITE, TEAK, STEEL, PICKET = 'yard_column_white', 'yard_teak_grey', 'yard_stainless', 'yard_picket_wood'
MATERIALS = {
    STONE: dict(color=(0.42, 0.34, 0.25), roughness=0.9),            # tan / rust / grey fieldstone
    CAP: dict(color=(0.30, 0.32, 0.34), roughness=0.8),              # bluestone caps, mantel, counter tops
    TIMBER: dict(color=(0.040, 0.028, 0.020), roughness=0.8),        # dark-stained arbor timber, corbels
    PLAYWOOD: dict(color=(0.30, 0.285, 0.27), roughness=0.9),        # weathered cedar of the play structure (silver-grey)
    SLIDE: dict(color=(0.03, 0.20, 0.10), roughness=0.5),
    WHITE: dict(color=(0.86, 0.85, 0.80), roughness=0.6),
    TEAK: dict(color=(0.36, 0.33, 0.29), roughness=0.8),             # weathered teak (dining sets, stools, benches)
    STEEL: dict(color=(0.55, 0.56, 0.57), roughness=0.3, metallic=0.9),
    PICKET: dict(color=(0.20, 0.15, 0.11), roughness=0.9),           # garden / play fences, raised beds
    'yard_umbrella': dict(color=(0.42, 0.39, 0.35), roughness=0.95),
    'yard_tire': dict(color=(0.02, 0.02, 0.02), roughness=0.9),
    'yard_rope': dict(color=(0.55, 0.52, 0.42), roughness=0.9),
    'yard_soil': dict(color=(0.068, 0.045, 0.030), roughness=1.0),
    'yard_firebrick': dict(color=(0.45, 0.30, 0.20), roughness=0.9),
    'yard_soot': dict(color=(0.03, 0.028, 0.026), roughness=1.0),
    'yard_pot_grey': dict(color=(0.20, 0.20, 0.21), roughness=0.8),
    'yard_vine': dict(color=(0.07, 0.16, 0.03), roughness=0.95),
    'yard_cushion_white': dict(color=(0.36, 0.355, 0.34), roughness=1.0),    # mid grey in every photo (name kept)
    'yard_sand': dict(color=(0.38, 0.32, 0.24), roughness=1.0),       # the sand pit under the play tower (p19, shade)
    'yard_panel_slate': dict(color=(0.13, 0.14, 0.15), roughness=0.75),   # the dark relief panel over the mantel
    # round 5 (looks r4 names): the dining chairs' oiled brown teak (p23: the chairs ~87 66 50 in the patio's shade, the
    # table beside them weathered grey -- it keeps yard_teak_grey), the play tower's cedar shake roof (silver-grey)
    'yard_teak': dict(color=(0.15, 0.095, 0.06), roughness=0.7),
    'yard_roof_shake': dict(color=(0.27, 0.26, 0.25), roughness=0.95),
    # the wheeled recycling cart on the north service pad (p28: 46 80 129 on its lid, 59 72 114 on its shaded side)
    'yard_bin_blue': dict(color=(0.025, 0.075, 0.30), roughness=0.5),
    # round 6: the BG patio's club chairs -- dark brown resin wicker to the floor, light grey cushions (p21 / 137200)
    'yard_wicker_dark': dict(color=(0.032, 0.026, 0.022), roughness=0.9),
    'yard_cushion_light': dict(color=(0.50, 0.50, 0.50), roughness=1.0),
    # round 6 pass 2: the garden's close-boarded west fence (p22 / p23: dark weathered brown-grey, ~40-60 sRGB in shade)
    'yard_fence_board': dict(color=(0.075, 0.062, 0.052), roughness=0.9),
}
CUSH = 'yard_cushion_white'

# ---- measured positions (world metres) ------------------------------------------------------------------------------
# fireplace: the cap's centre (aerial cap polygon at z 4.1), front normal toward the lounge (SW)
FP_CAP_C = (6.56, 6.28)
FP_ANG = math.degrees(math.atan2(-0.69, 0.72))    # local x along the hearth wall (NW -> SE), local +y = back (NE)
FP_TOP = 4.03                            # round 6: cap top 4.03 (frame 125900's corners 4.033 / 4.032; p22 ~0.08 under 4.10)
FP_SHIFT = -0.07                         # round 6: the body, panel, corbels, crown and cap 0.07 m NW along the hearth
                                         # (p22: the panel / corbels / body's SE edge 6-9 px SE of the photo's, the NW
                                         # edge ~5 px; p24's SE side 5-15 px; 125900's cap corners at local x -0.81 / +0.61)
# lounge (aerial item centres at z 0.4; the pieces stand at 45 deg like the pool)
LOUNGE = dict(sofa_w=(2.77, 4.32), sofa_s=(4.53, 2.62), chair_n=(4.43, 5.78), chair_e=(5.88, 4.30),
              coffee=(3.72, 3.52), side_wood=(3.62, 5.11), side_dark=(5.26, 3.37))
UMBRELLA = (4.93, 1.43)                # the closed canopy's axis (finial: p22 + p23 + p26, three pairs within 0.1 m)
# arbor: the column grid solved on p20 (rms 4.1 px; checked through p26 / frame 133700): origin = the pool-side SW
# column's centre, x along the pool side toward the NE column (45.5 deg), y toward the pool (NW); BBQ row at y -4.066
AR_O, AR_ANG = (3.125, -11.149), 45.5
AR_COLS = ((0.0, 0.0), (4.414, 0.0), (0.0, -4.066), (4.413, -4.067))     # SWp, NEp (on the bar's pier), SWb, NEb
AR_BX = (-0.85, 5.26)                 # beam ends: ~0.6 m past the column faces (p20, p26: 0.86 m past the centre)
AR_RY = (0.55, -4.37)                 # rafter ends: 0.55 m past the pool-side beam (aerial, p26), 0.30 past the SE one (p20)
AR_BEAM_Z, AR_TOP = 2.26, 2.90        # beam underside: p20 2.28, p26 2.20; beam 0.28 + rafters 0.30 + slats 0.06 (p26)
AR_SHAFT, AR_PLINTH, AR_PLINTH_H = 0.46, 0.55, 0.32    # p26 (square on) / p20: shaft 0.46-0.47, plinth 0.55 x 0.32
# play structure (aligned with the lot axes).  Heights ABSOLUTE (p19 rms 2.9 px, p22, aerial): the chips under the tower
# triangulate at ~2.2 (plan.ground_z there is ~1.97); feet and frames stand on plan.ground_z.
PL_TOWER = (17.72, 0.475)             # roof centre: eave corners NW (16.70, 1.42), SW (16.76, -0.50), NE (18.68, 1.45) (p19)
PL_ROOF_S = 1.96                      # roof square (aerial outline at z 4.85 agrees)
PL_DECK_XY = (16.94, 18.80, -0.305, 1.255)    # deck / corner posts (p19: NW post under the roof's NW eave, NE post
                                              # under its NE corner)
Z_DECK, Z_RAIL, Z_EAVE, Z_RIDGE = 3.65, 4.30, 4.85, 5.90      # p19: eave 4.85, ridge 5.85-5.95 (48 deg); deck / rail
Z_BEAM = 3.94                         # swing beam centre: p19 sees its end face over rows 764-797 (top ~4.0)
Z_BRIDGE, Z_BRIDGE_TOP = 4.70, 5.90   # the RAISED bridge: floor under the tower's eave (p22 4.9, p19 swing tops 4.5)
PL_BRIDGE = ((18.10, -0.45), (17.96, -3.80))   # centre line, tower end -> the fort's north edge (aerial + 140500 at 4.6)
# the fort: ONE deck on tall posts, an E-W elongated hexagon (top rails: W, SW, SE, E, NE, NW).  Rail corners
# triangulated on p29 + frame 124400 / 139300 / 140500 (W (17.0, -4.37), SW (17.57, -4.97), SE (18.16, -4.98) at
# 4.9-5.1; E from p29 at 4.95); the north edge = the bridge's end (its walls meet the NW / NE posts).  Floor 4.05, rails
# 4.95: p19 sees the slats over rows 643-768 (model 645 / 767), 124400 the floor 0.9 m under the rails, the slide's hood
# triangulates at (17.25, -4.55, 4.2); a 0.65 m step down from the bridge.  (The old 3.30 deck + an upper landing at
# the bridge's level were a misreading of the top-down frames.)
PL_FORT = [(17.00, -4.37), (17.57, -4.97), (18.16, -4.98), (18.74, -4.39), (18.39, -3.82), (17.53, -3.78)]
Z_FORT, Z_FORT_TOP = 4.05, 4.95
# the monkey bars west of the tower (p29 / frame 140500 at 7-8x: TWO rails 0.47 m apart with rungs every ~0.38 m, their
# ladder-shaped shadow lies 3 m south on the chips; p19 looks along them at their own height and sees one band): centre
# line from the west end (13.78, 0.21) to the tower, rails 3.88-4.00 (p19: end face rows 764-797)
PL_BARS = ((13.78, 0.21), (16.94, 0.472))
# the west support (p29 back-projected; 140500 the same): an inclined ladder in line with the bars, feet (13.43, -0.02 /
# 0.61) on a N-S ground rail (13.50, 1.50) -> (13.53, -0.87), top (14.08, 0.20) under the bars (they run on 0.3 m past
# it); two plain braces from the rail's ends to the ladder ~0.8 m up
PL_AFRAME = ((13.50, 1.50), (13.53, -0.87), (14.08, 0.20))     # ground rail N / S end, ladder top
PL_LADDER_FOOT = (13.43, 0.30)
PL_TIRE = (15.25, 0.35, 2.44)         # tyre: under the swivel at x 15.27 (p19); ring centre 2.25 over six views
# vegetable garden: fence base (aerial, on the ground), beds (aerial boxes at the bed tops)
GARDEN = [(16.76, 7.24), (16.78, 4.67), (24.22, 4.61), (24.18, 12.23), (16.71, 12.32), (16.75, 8.08)]
BEDS = [((17.60, 8.98), (19.49, 10.85)), ((21.04, 9.00), (22.92, 10.98)), ((17.58, 5.49), (19.44, 7.39)),
        ((21.07, 5.54), (22.88, 7.49))]
FENCE_H = 1.05


def gz(x, y):
    return float(plan.ground_z(x, y))


class Fr:
    """Local frame: origin (x, y, z), heading (deg) of the local x axis about Z."""

    def __init__(self, o, deg=0.0):
        a = math.radians(deg)
        self.o = np.array([o[0], o[1], o[2] if len(o) > 2 else 0.0], float)
        self.ex = np.array([math.cos(a), math.sin(a), 0.0])
        self.ey = np.array([-math.sin(a), math.cos(a), 0.0])

    def pt(self, x, y, z=0.0):
        return self.o + x * self.ex + y * self.ey + z * UP

    def box(self, geo, mat, lo, hi, faces='xXyYzZ'):
        lo, hi = np.minimum(lo, hi), np.maximum(lo, hi)
        geo.obox(mat, self.o, self.ex, self.ey, UP, lo, hi, faces)

    def poly(self, geo, mat, pts, holes=()):
        geo.poly(mat, [self.pt(*p) for p in pts], holes=[[self.pt(*p) for p in h] for h in holes])

    def frustum(self, geo, mat, r0, z0, r1, z1):
        """Tapered block between two rectangles (x0, y0, x1, y1) at z0 and z1 (sides only + top)."""
        c0 = [(r0[0], r0[1], z0), (r0[2], r0[1], z0), (r0[2], r0[3], z0), (r0[0], r0[3], z0)]
        c1 = [(r1[0], r1[1], z1), (r1[2], r1[1], z1), (r1[2], r1[3], z1), (r1[0], r1[3], z1)]
        for i in range(4):
            j = (i + 1) % 4
            self.poly(geo, mat, [c0[i], c0[j], c1[j], c1[i]])
        self.poly(geo, mat, c1)


def bar(geo, mat, a, b, w=0.09, h=0.09):
    """Rectangular timber from a to b (centre line)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    up = UP if abs((b - a)[2]) < 0.98 * np.linalg.norm(b - a) else np.array([1.0, 0, 0])
    geo.prism(mat, [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], a, b, up=up)


def picket_run(geo, a, b, h=FENCE_H, z_of=gz, mat=PICKET, step=0.14, pw=0.07, rails=(0.25, 0.85), posts=True,
               bay=2.4, end_post=True):
    """Picket fence from a to b (x, y) following the ground: posts, two rails, pickets."""
    a, b = np.asarray(a, float)[:2], np.asarray(b, float)[:2]
    L = float(np.linalg.norm(b - a))
    d = (b - a) / L
    deg = math.degrees(math.atan2(d[1], d[0]))
    nb = max(1, int(math.ceil(L / bay)))
    for k in range(nb):
        s0, s1 = L * k / nb, L * (k + 1) / nb
        p0, p1 = a + d * s0, a + d * s1
        z0, z1 = z_of(*p0), z_of(*p1)
        for r in rails:
            bar(geo, mat, (p0[0], p0[1], z0 + r), (p1[0], p1[1], z1 + r), 0.04, 0.09)
        if posts:
            Fr((p0[0], p0[1], z0), deg).box(geo, mat, (-0.05, -0.05, -0.1), (0.05, 0.05, h + 0.08))
        n = max(1, int((s1 - s0) / step))
        for i in range(n):
            s = s0 + (i + 0.5) * (s1 - s0) / n
            p = a + d * s
            z = z0 + (z1 - z0) * (i + 0.5) / n
            Fr((p[0], p[1], z), deg).box(geo, mat, (-pw / 2, 0.02, 0.06), (pw / 2, 0.04, h), 'xXyYZ')
    if posts and end_post:
        Fr((b[0], b[1], z_of(*b)), deg).box(geo, mat, (-0.05, -0.05, -0.1), (0.05, 0.05, h + 0.08))


# =====================================================================================================================
# fireplace + hearth / seat wall
# =====================================================================================================================
def _fp_frame():
    a = math.radians(FP_ANG)
    n = np.array([-math.sin(a), math.cos(a)])                     # back (NE)
    e = np.array([math.cos(a), math.sin(a)])                      # along the hearth (NW -> SE)
    o = np.array(FP_CAP_C) - 0.47 * n + FP_SHIFT * e              # the front plane under the shaft's centre
    return Fr((o[0], o[1], 0.0), FP_ANG)


def _slate_panel(geo, L, hw, z0, z1, mat='yard_panel_slate'):
    """The dark slate panel over the mantel (p22 / p23 / p24): 25 mm proud of the stone, an X from corner to corner
    and a diamond through the edge midpoints standing 8 mm proud in the paler bluestone, the centre diamond
    recessed 15 mm."""
    yf, yr, yp = -0.025, -0.010, -0.033
    zc = (z0 + z1) / 2
    hz_ = (z1 - z0) / 2
    L.box(geo, mat, (-hw, yf, z0), (hw, 0.0, z1), 'xXzZ')
    k = 0.42                                                        # the recessed centre diamond (of the big one)
    inner = [(0.0, yf, zc - k * hz_), (k * hw, yf, zc), (0.0, yf, zc + k * hz_), (-k * hw, yf, zc)]
    L.poly(geo, mat, [(-hw, yf, z0), (hw, yf, z0), (hw, yf, z1), (-hw, yf, z1)], holes=[inner[::-1]])
    L.poly(geo, mat, [(x, yr, z) for x, _, z in inner])
    for i in range(4):
        a_, b_ = inner[i], inner[(i + 1) % 4]
        L.poly(geo, mat, [(a_[0], yr, a_[2]), (b_[0], yr, b_[2]), (b_[0], yf, b_[2]), (a_[0], yf, a_[2])][::-1])
    # the ridges read as light lines (p22: pale diagonals), in the panel's own material (looks r4: 'yard_panel_slate').
    # Round 5: one raised relief -- the X arms and the diamond as 28 mm strips with mitred joins, clipped to the panel's
    # edge and cut back at the recessed centre diamond -- instead of overlapping square-ended prisms, whose ends stuck
    # out past each other as a '<' kink at every join
    from shapely.geometry import LineString, Polygon, box as sbox
    from shapely.geometry.polygon import orient
    from shapely.ops import unary_union
    rw = 0.028
    lines = [((-hw, z0), (0.0, zc)), ((hw, z0), (0.0, zc)), ((-hw, z1), (0.0, zc)), ((hw, z1), (0.0, zc))]
    strips = [LineString(l).buffer(rw / 2, cap_style=2, join_style=2) for l in lines]
    strips.append(Polygon([(0.0, z0), (hw, zc), (0.0, z1), (-hw, zc)]).exterior.buffer(rw / 2, cap_style=2, join_style=2))
    relief = unary_union(strips).intersection(sbox(-hw, z0, hw, z1)).difference(Polygon([(x, z) for x, _, z in inner]))
    for pg in getattr(relief, 'geoms', [relief]):
        if pg.geom_type != 'Polygon' or pg.area < 1e-6:
            continue
        pg = orient(pg.simplify(1e-5), 1.0)
        rings = [list(pg.exterior.coords)[:-1]] + [list(h.coords)[:-1] for h in pg.interiors]
        L.poly(geo, mat, [(x, yp, z) for x, z in rings[0]], holes=[[(x, yp, z) for x, z in h] for h in rings[1:]])
        for ring in rings:                                   # the strip's sides (outward = right of each edge)
            for i in range(len(ring)):
                (xa, za), (xb, zb_) = ring[i], ring[(i + 1) % len(ring)]
                L.poly(geo, mat, [(xa, yp, za), (xb, yp, zb_), (xb, yf, zb_), (xa, yf, za)][::-1])


def fireplace():
    geo = Geo()
    L = _fp_frame()
    # body: p22 looks square at the front (the NW side edge-on): body 241 px, mantel 207 px, firebox 115 px, all centred
    # on one axis, at ~92.5 px / m = 2.60 / 2.20 / 1.24 m.  (p23's "front as wide as the mantel" is the 0.28 m deep
    # mantel's perspective from the west; the plan position is the aerial cap's, and frame 125900 -- SfM, looking north --
    # puts the body's NW front corner and the cap on the model within 1 px.)
    hw, dp = 1.30, 1.25
    # hearth / seat wall along the front (site.seat_wall_fireplace: 1.9 m left, 2.3 m right of the shaft axis)
    hz = 0.52                                                      # hearth top (p22)
    # round 5: the SE end reaches local x 2.33 (p24: the cap's end over the paving 2.30-2.35; p22: the hearth and ground's
    # low wall run on as one line), so site.wall_fireplace_east -- it starts at (7.73, 4.17) = local (2.30, -0.24) --
    # butts into the hearth's end instead of standing 0.2 m clear of it.  The NW end stays at -2.0: p23 (from the west)
    # sees its end face between the projected back / front corners within 5 px; p24's apparent cap end ~0.4 m further SE
    # lies behind the NW planter's rim and hosta (unresolved, reported)
    h0, h1 = -2.0 - FP_SHIFT, 2.33 - FP_SHIFT                     # the hearth's ends stay where they were measured
    L.box(geo, STONE, (h0, -0.50, -0.3), (h1, 0.0, hz - 0.06), 'xXyY')
    L.box(geo, CAP, (h0 - 0.03, -0.54, hz - 0.06), (h1 + 0.03, 0.02, hz))
    # body, vertical to 2.32 (round 6 pass 2: p24's bundle camera -- rms 0.2 -- puts the SE side's projecting drip
    # course, where the sloped shoulder starts, at 2.31-2.32 along its whole depth, 55-60 px under the old 2.45; p22's
    # NW / SE silhouettes start their coves ~0.1 m lower too), firebox 1.24 wide under a flat segmental arch: springing
    # 1.09, crown 1.25 (p24 rays on the front plane: jambs at springing 1.10 / 1.10, intrados crown 1.247; p22 / p23 put
    # the old 1.31 crown 6-7 px high)
    zb = 2.32
    ow, oz0, oz1, rise = 0.62, hz, 1.09, 0.16
    arch = [(-ow, 0, oz0), (ow, 0, oz0), (ow, 0, oz1)] + [
        (ow * math.cos(t), 0, oz1 + rise * math.sin(t)) for t in np.linspace(0, math.pi, 9)[1:-1]] + [(-ow, 0, oz1)]
    L.poly(geo, STONE, [(-hw, 0, hz), (hw, 0, hz), (hw, 0, zb), (-hw, 0, zb)], holes=[arch])
    L.box(geo, STONE, (-hw, 0, -0.3), (hw, dp, zb), 'xXY')
    # firebox depth: round 6 pass 3, 0.55 -> 0.30 -- p24 (from the SE) sees the left cheek / back corner as a continuous
    # vertical joint at u 1450 (0.30 deep: u 1455; 0.55: 1527), p23 (from the W) the right cheek 14 px wide (0.30: 18;
    # 0.55: 31); both with straight cheeks
    fd = 0.30
    L.poly(geo, 'yard_firebrick', [(-ow, fd, oz0), (ow, fd, oz0), (ow, fd, oz1 + rise), (-ow, fd, oz1 + rise)])
    L.poly(geo, 'yard_firebrick', [(-ow, 0, oz0), (-ow, fd, oz0), (-ow, fd, oz1 + rise), (-ow, 0, oz1 + rise)])
    L.poly(geo, 'yard_firebrick', [(ow, fd, oz0), (ow, 0, oz0), (ow, 0, oz1 + rise), (ow, fd, oz1 + rise)])
    L.poly(geo, 'yard_soot', [(-ow, 0, oz1 + rise), (-ow, fd, oz1 + rise), (ow, fd, oz1 + rise), (ow, 0, oz1 + rise)][::-1])
    L.poly(geo, CAP, [(-ow, 0, oz0 + 0.001), (ow, 0, oz0 + 0.001), (ow, fd, oz0 + 0.001), (-ow, fd, oz0 + 0.001)])
    # mantel shelf (2.2 m, centred, the body's stone showing 0.2 m beyond each end: p22) on two dark corbels (p22:
    # +-0.86 m), bluestone panel above it.  Round 6 pass 2 (three cameras agree): the slab 1.66-1.715 (p24 rays on its
    # front plane 1.665 / 1.718; p22 / p23 had the old 1.72-1.80 8 px high), the corbels shaped brackets 1.30-1.66: 0.22
    # deep under the mantel, an S-curve to 0.10 deep at 1.43, straight down to the foot (p24 traced on the near
    # corbel's side plane: -0.228 / 1.658, -0.200 / 1.562, -0.163 / 1.516, -0.120 / 1.469, -0.103 / 1.423 .. 1.302);
    # the SE one at +0.84 (p22 3 px, p24's wall edge 0.896 => centre 0.82-0.84)
    zm0, zm1 = 1.66, 1.715
    L.box(geo, CAP, (-1.10, -0.28, zm0), (1.10, 0.0, zm1))
    prof = [(0.0, zm0), (0.22, zm0), (0.22, 1.61), (0.20, 1.562), (0.163, 1.516), (0.12, 1.469), (0.103, 1.43),
            (0.10, 1.34), (0.112, 1.325), (0.112, 1.30), (0.0, 1.30)]               # (depth in front of the stone, z)
    for x in (-0.86, 0.84):
        geo.prism(TIMBER, [(s_, z_) for s_, z_ in prof], L.pt(x - 0.075, 0.0, 0.0), L.pt(x + 0.075, 0.0, 0.0))
    _slate_panel(geo, L, 0.40, 1.97, 3.15)                       # round 6: p22 0.81 wide, its foot 6 px lower
    # shoulders into the crown (no separate shaft): the NW one a concave cove (p22's left silhouette: 0.53 then 0.34
    # m / m; p26 sees it lit as a hollow curve), the SE one and the back straight (p22 / p23); crown slab, flue box, cap
    # round 6 (p22 at 5x): the crown slab 0.06 thick, its top at 3.62 (v 756.6 against the model's 752.7), 1.66 wide
    # (u 1181-1337)
    sw, sd, zs, zc = 0.79, 0.98, 3.56, 0.06
    ns = 6
    xl = lambda t: -hw + (hw - sw) * (1 - (1 - t) ** 1.8)
    xr = lambda t: hw - (hw - sw) * (1 - (1 - t) ** 1.3)                # SE: a shallower cove (p22 / p24 lit edge)
    yb = lambda t: dp - (dp - sd) * t
    zt = lambda t: zb + (zs - zb) * t
    # round 5 (looks r4): UVs in metres -- u along the face's horizontal edge, v the slant length up the face from the
    # body's top (+ zb, so the stone courses run on from the body's faces) -- continuous from band to band; each band
    # had restarted its own UV origin, so the stone texture jumped at every band edge
    off = [lambda t: 0.0, xr, yb, xl]                                   # each side's horizontal offset: front, SE, back, NW
    along = [(1, 0), (0, 1), (-1, 0), (0, -1)]                          # its u direction (local x, y)
    ts = [i / ns for i in range(ns + 1)]
    slant = [np.concatenate([[0.0], np.cumsum([math.hypot(zt(b) - zt(a), f(b) - f(a)) for a, b in zip(ts, ts[1:])])])
             for f in off]
    for i in range(ns):
        t0, t1 = ts[i], ts[i + 1]
        r0, r1 = (xl(t0), 0, xr(t0), yb(t0)), (xl(t1), 0, xr(t1), yb(t1))
        z0_, z1_ = zt(t0), zt(t1)
        c0 = [(r0[0], r0[1], z0_), (r0[2], r0[1], z0_), (r0[2], r0[3], z0_), (r0[0], r0[3], z0_)]
        c1 = [(r1[0], r1[1], z1_), (r1[2], r1[1], z1_), (r1[2], r1[3], z1_), (r1[0], r1[3], z1_)]
        for k in range(4):
            j = (k + 1) % 4
            q = [c0[k], c0[j], c1[j], c1[k]]
            P = np.array([L.pt(*v) for v in q])
            pq = np.roll(P, -1, 0)
            n = np.array([((P[:, 1] - pq[:, 1]) * (P[:, 2] + pq[:, 2])).sum(), ((P[:, 2] - pq[:, 2]) * (P[:, 0] + pq[:, 0])).sum(),
                          ((P[:, 0] - pq[:, 0]) * (P[:, 1] + pq[:, 1])).sum()])
            n = n / np.linalg.norm(n)
            ax, ay = along[k]
            uv = [(ax * v[0] + ay * v[1], zb + slant[k][i + (1 if m >= 2 else 0)]) for m, v in enumerate(q)]
            F_ = np.array([[0, 1, 2], [0, 2, 3]])
            a_, b_, c_ = P[F_[:, 0]], P[F_[:, 1]], P[F_[:, 2]]
            F_ = np.where((np.einsum('ij,j->i', np.cross(b_ - a_, c_ - a_), n) < 0)[:, None], F_[:, ::-1], F_)
            geo.mesh(STONE).add(P, np.tile(n, (4, 1)), uv, F_)
    # the drip course at the shoulders' foot (p24: the sloped stones' lower edge projects over the SE side along its whole
    # depth, a dark shadow line under it; it returns round the front corner): 0.03 proud (p22's head-on silhouettes show
    # no more than that), 0.06 tall, on the SE / NW sides and the back; its underside -- the shadow line -- at 2.31 (p24
    # rays at the line meet the SE plane at 2.305 / 2.316 front / back), its top on the shoulder's first course
    dpj, z0d, z1d = 0.03, zb - 0.01, zb + 0.05
    L.box(geo, STONE, (hw, -dpj, z0d), (hw + dpj, dp, z1d), 'XyzZ')
    L.box(geo, STONE, (-hw - dpj, -dpj, z0d), (-hw, dp, z1d), 'xyzZ')
    L.box(geo, STONE, (-hw - dpj, dp, z0d), (hw + dpj, dp + dpj, z1d), 'xXYzZ')
    L.box(geo, CAP, (-sw - 0.04, -0.05, zs), (sw + 0.04, sd + 0.05, zs + zc))
    # flue box: four corner piers under the cap with a 0.75 m opening front and back and ~0.40 m openings at the
    # sides, dark inside (p22 / p23 / p24: daylight-dark gaps under the cap on every visible side)
    # round 6: cap 1.43 x 1.07 (p22 u 1193-1326, 125900's corners, aerial p29: local x -0.71..0.72, front ~0.0..+0.04,
    # back 1.06-1.10), 0.07 thick (p22 v 721-728); the piers 0.05 inside it, 0.29 wide, the opening 0.76 (p22: piers
    # u 1197-1224 / 1294-1321)
    cx0, cx1, cy0, cy1 = -0.71, 0.72, 0.01, 1.08
    fx0, fx1, fy0, fy1, ox, oy = cx0 + 0.05, cx1 - 0.05, cy0 + 0.05, cy1 - 0.05, 0.375, 0.20
    ym = (fy0 + fy1) / 2
    for xa, xb in ((fx0, -ox), (ox, fx1)):
        for ya, yb_ in ((fy0, ym - oy), (ym + oy, fy1)):
            L.box(geo, STONE, (xa, ya, zs + zc), (xb, yb_, FP_TOP - 0.07), 'xXyY')
    L.box(geo, 'yard_soot', (fx0 + 0.14, fy0 + 0.13, zs + zc), (fx1 - 0.14, fy1 - 0.13, FP_TOP - 0.07), 'xXyY')
    L.box(geo, CAP, (cx0, cy0, FP_TOP - 0.07), (cx1, cy1, FP_TOP))
    return Part('yard_fireplace', geo, group='yard')


# =====================================================================================================================
# lounge
# =====================================================================================================================
def side_table(geo, at, deg, s=0.62, h=0.45, mat=TEAK):
    L = Fr(at, deg)
    L.box(geo, mat, (-s / 2, -s / 2, h - 0.05), (s / 2, s / 2, h))
    for sx in (-1, 1):
        for sy in (-1, 1):
            L.box(geo, mat, (sx * (s / 2 - 0.06), sy * (s / 2 - 0.06), 0), (sx * s / 2, sy * s / 2, h - 0.05), 'xXyY')


def umbrella(geo, at, top=3.28, mast=(0.106, 0.106)):
    """Closed cantilever umbrella: the canopy's axis at `at` (its finial triangulated on p22 / p23 / p26 at z ~3.25-3.3),
    the dark mast 0.15 m NE of it (p26: left of the canopy) on a square base slab, a short arm to the canopy."""
    L = Fr(at, 45.0)
    m = np.array(at[:2]) + np.array(mast)
    Fr((m[0], m[1], 0.0), 45.0).box(geo, CAP, (-0.45, -0.45, 0), (0.45, 0.45, 0.20))           # p22: 0.2 m slab
    geo.cylinder(TIMBER, (m[0], m[1], 0.20), (m[0], m[1], top + 0.05), 0.05, n=8)
    bar(geo, TIMBER, (m[0], m[1], top), L.pt(0, 0, top), 0.06, 0.07)
    F._revolve(geo, 'yard_umbrella', [(0.03, 0.95), (0.30, 1.00), (0.33, 1.40), (0.27, 2.05), (0.20, 2.62),
                                      (0.10, top - 0.10), (0.0, top - 0.01)], n=10, centre=tuple(L.pt(0, 0, 0)))


def club_chair(geo, at, deg, seed=0, flare=0.05, top=0.63):
    """The lounge's club chair: furniture.teak_armchair with its teak side frames splayed out to the feet (p22: the
    side frames flare ~0.05 m outward from the arms to the floor; 140500 / 133700 / p22 keep its place).  The frame's
    wood is scaled in local x by 1 + k (1 - z / top) below the arm tops; the cushions stay as built."""
    g = Geo()
    F.teak_armchair(g, (0.0, 0.0, 0.0), 0.0, seed=seed)
    k = flare / 0.52
    for m in g.meshes():
        if m.mat != F.TEAK:
            continue
        sc = 1.0 + k * np.clip(1.0 - m.V[:, 2] / top, 0.0, 1.0)
        m.V = m.V.copy()
        m.V[:, 0] *= sc
    a = math.radians(deg)
    R = np.array([[math.cos(a), -math.sin(a), 0.0], [math.sin(a), math.cos(a), 0.0], [0.0, 0.0, 1.0]])
    geo.merge(g, R=R, t=np.array([at[0], at[1], at[2] if len(at) > 2 else 0.0]))


def _on_patio(p, r):
    """(x, y, z): a piece's place on the lowest terrain under its footprint (radius r).  Round 6 pass 3: the ground
    lane's patio now falls up to 0.05 north / north-west of the pool (ground PAVE_FALL) -- at z 0 the club chair N stood
    0.02-0.05 m off the paving; on the low side nothing floats, the high side sinks <= ~0.03 into the pavers."""
    zs = [_ground_z(p[0] + dx, p[1] + dy) for dx in (-r, 0.0, r) for dy in (-r, 0.0, r)]
    return (p[0], p[1], min(0.0, float(min(zs))))


def lounge():
    geo = Geo()
    F.teak_sofa(geo, _on_patio(LOUNGE['sofa_w'], 0.8), 45.0, length=1.75, pillows=2, seed=1)       # faces SE
    F.teak_sofa(geo, _on_patio(LOUNGE['sofa_s'], 0.8), -135.0, length=1.75, pillows=2, seed=2)     # faces NW
    club_chair(geo, _on_patio(LOUNGE['chair_n'], 0.4), -20.0, seed=3)
    club_chair(geo, _on_patio(LOUNGE['chair_e'], 0.4), -70.0, seed=4)
    # round 6 pass 3: 1.40 x 0.95 (p22 sees it 103 px across, 0.9-1.0 m; frame 140500 0.97 x 1.40)
    F.teak_coffee_table(geo, _on_patio(LOUNGE['coffee'], 0.6), 45.0, length=1.40, width=0.95, height=0.36)
    side_table(geo, _on_patio(LOUNGE['side_wood'], 0.3), 45.0)
    side_table(geo, _on_patio(LOUNGE['side_dark'], 0.3), 45.0, mat='furniture_wood')     # looks r4: silvered teak (p24)
    umbrella(geo, UMBRELLA, top=3.17)                  # finial 3.17 (p22 / p23 / p26 re-triangulated, r3)
    # tapered square charcoal planters beyond the hearth wall's ends (round 5: rims fitted in p24 -- the SE one's four
    # rim corners least-squares, the NW one's right rim corner -- and p23 (the NW one's right edge on the hearth end
    # face's back corner): rim 0.44 square at z 0.45, a little under the cap, foot 0.75 of the rim; the SE one in front
    # of ground's low wall, the NW one beside the hearth's end, the lower terrace wall's cap behind it)
    Lf = _fp_frame()
    for lx, ly in ((-2.45 - FP_SHIFT, -0.40), (2.75 - FP_SHIFT, -0.60)):    # world positions kept (round 6 shift)
        q = Lf.pt(lx, ly)
        z0 = gz(q[0], q[1])
        pot(geo, (q[0], q[1], z0), s=0.33, h=0.45 - z0, top=0.44, deg=FP_ANG)
    return Part('yard_lounge', geo, group='yard')


# =====================================================================================================================
# arbor, bar, BBQ kitchen
# =====================================================================================================================
def stool(geo, L, x, y, back=True, s=0.38):
    h = 0.74
    L.box(geo, TEAK, (x - s / 2, y - s / 2, h - 0.04), (x + s / 2, y + s / 2, h))
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = x + sx * (s / 2 - 0.025), y + sy * (s / 2 - 0.025)
            top = h + 0.36 if (back and sy > 0) else h - 0.04
            L.box(geo, TEAK, (cx - 0.022, cy - 0.022, 0), (cx + 0.022, cy + 0.022, top), 'xXyYZ')
    L.box(geo, TEAK, (x - s / 2, y - s / 2 + 0.01, 0.25), (x + s / 2, y - s / 2 + 0.04, 0.29))
    if not back:                                   # p20: a deep apron under the slatted seat, a stretcher all round
        for sx in (-1, 1):
            L.box(geo, TEAK, (x + sx * s / 2 - (0.02 if sx > 0 else 0.0), y - s / 2, h - 0.11),
                  (x + sx * s / 2 + (0.0 if sx > 0 else 0.02), y + s / 2, h - 0.04), 'xXyYz')
            L.box(geo, TEAK, (x - s / 2, y + sx * s / 2 - (0.02 if sx > 0 else 0.0), h - 0.11),
                  (x + s / 2, y + sx * s / 2 + (0.0 if sx > 0 else 0.02), h - 0.04), 'xXyYz')
        L.box(geo, TEAK, (x - s / 2 + 0.01, y + s / 2 - 0.04, 0.25), (x + s / 2 - 0.01, y + s / 2 - 0.01, 0.29))
    if back:
        for z in (h + 0.14, h + 0.27):
            L.box(geo, TEAK, (x - s / 2, y + s / 2 - 0.04, z), (x + s / 2, y + s / 2 - 0.015, z + 0.07))


def _beam_side(geo, L, mat, x0, x1, y, w, z0, h, cut0=0.15, cut1=0.15):
    """A timber along local x from x0 to x1 (centre line at y, width w, underside z0, depth h) whose ends are cut back
    at the bottom (the arbor's bevelled beam / rafter ends, p26)."""
    sec = [(x0 + cut0, z0), (x1 - cut1, z0), (x1, z0 + h * 0.45), (x1, z0 + h), (x0, z0 + h), (x0, z0 + h * 0.45)]
    a, b = L.pt(0.0, y - w / 2, 0.0), L.pt(0.0, y + w / 2, 0.0)
    # prism(): the section's s runs along cross(d, UP) = +L.ex for d = L.ey, t along UP
    geo.prism(mat, sec, a, b, up=UP)


def _rafter(geo, L, mat, x, y0, y1, w, z0, h, cut=0.12):
    """A timber along local y (rafter) from y0 > y1, bottom cut back at both ends (the rafter tails)."""
    sec = [(y1 + cut, z0), (y0 - cut, z0), (y0, z0 + h * 0.5), (y0, z0 + h), (y1, z0 + h), (y1, z0 + h * 0.5)]
    a, b = L.pt(x - w / 2, 0.0, 0.0), L.pt(x + w / 2, 0.0, 0.0)
    # d = L.ex: cross(d, UP) = -L.ey
    geo.prism(mat, [(-sy, sz) for sy, sz in sec], a, b, up=UP)


def _in_poly(P, ring):
    """Even-odd point-in-polygon for many points (P (n, 2), ring (m, 2))."""
    x, y = P[:, 0], P[:, 1]
    out = np.zeros(len(P), bool)
    for (x1, y1), (x2, y2) in zip(ring, np.roll(ring, -1, 0)):
        c = (y1 > y) != (y2 > y)
        xi = x1 + (y - y1) * (x2 - x1) / np.where(abs(y2 - y1) < 1e-12, 1e-12, y2 - y1)
        out ^= c & (x < xi)
    return out


def vine_mat(geo, L, poly, z0, h_of, seed=5, step=0.22, mat='yard_vine'):
    """The rose / vine mat lying on the arbor: a flat, irregular leaf slab over a plan polygon (local x, y), its top a
    noisy height field h_of(x, y) above z0 that rounds over at the ragged edges, a skirt hanging below the edge."""
    rs = np.random.default_rng(seed)
    poly = np.asarray(poly, float)
    # ragged outline: resample the polygon every ~0.25 m and push each point in / out
    pts = []
    for i in range(len(poly)):
        p, q = poly[i], poly[(i + 1) % len(poly)]
        n = max(2, int(np.linalg.norm(q - p) / 0.25))
        for k in range(n):
            pts.append(p + (q - p) * k / n)
    pts = np.array(pts)
    c = pts.mean(0)
    rad = pts - c
    jit = 1.0 + 0.06 * np.sin(np.arange(len(pts)) * 1.7 + 0.5) + rs.uniform(-0.05, 0.05, len(pts))
    ring = c + rad * jit[:, None]
    x0, y0 = ring.min(0) - step
    x1, y1 = ring.max(0) + step
    xs = np.arange(x0, x1 + step, step)
    ys = np.arange(y0, y1 + step, step)
    X, Y = np.meshgrid(xs, ys, indexing='ij')
    P = np.stack([X.ravel(), Y.ravel()], 1)
    inside = _in_poly(P, ring).reshape(X.shape)
    # distance to the outline (for the rounded edge)
    segs = np.stack([ring, np.roll(ring, -1, 0)], 1)
    d = np.full(len(P), 1e9)
    for a_, b_ in segs:
        ab = b_ - a_
        t = np.clip(((P - a_) @ ab) / max(ab @ ab, 1e-9), 0, 1)
        d = np.minimum(d, np.linalg.norm(P - (a_ + t[:, None] * ab), axis=1))
    d = d.reshape(X.shape)
    noise = sum(A * np.sin(fx * X + fy * Y + ph) for A, fx, fy, ph in
                [(0.06, 2.1, 1.3, 0.3), (0.05, -1.7, 2.6, 1.1), (0.04, 3.9, -2.2, 2.0), (0.03, 5.3, 4.1, 0.7)])
    bumps = np.zeros_like(X)                                       # leafy clumps (p20: rounded masses, not a sheet)
    for _ in range(int(len(ring) * 1.6)):
        bx, by = rs.uniform(x0, x1), rs.uniform(y0, y1)
        br, bh = rs.uniform(0.20, 0.45), rs.uniform(-0.12, 0.12)
        bumps += bh * np.exp(-((X - bx) ** 2 + (Y - by) ** 2) / (2 * br * br))
    H = h_of(X, Y) + np.clip(noise + bumps, -0.25, 0.18) + rs.uniform(-0.03, 0.03, X.shape)
    H *= np.clip(d / 0.45, 0.0, 1.0) ** 0.5 * 0.85 + 0.15
    Z = z0 + np.where(inside, H, 0.0)
    W = np.stack([L.pt(x, y, z) for x, y, z in zip(X.ravel(), Y.ravel(), Z.ravel())]).reshape(X.shape + (3,))
    # top: the grid cells whose four corners are inside
    gx, gy = np.gradient(Z, step, step)
    Nl = np.stack([-gx, -gy, np.ones_like(Z)], -1)
    Nl /= np.linalg.norm(Nl, axis=-1, keepdims=True)
    Nw = Nl[..., 0:1] * L.ex + Nl[..., 1:2] * L.ey + Nl[..., 2:3] * UP
    V, N, UVs, F = [], [], [], []
    idx = -np.ones(X.shape, int)
    nx, ny = X.shape
    for i in range(nx):
        for j in range(ny):
            if inside[max(i - 1, 0):i + 2, max(j - 1, 0):j + 2].any():
                idx[i, j] = len(V)
                V.append(W[i, j]); N.append(Nw[i, j]); UVs.append((X[i, j], Y[i, j]))
    for i in range(nx - 1):
        for j in range(ny - 1):
            q = [idx[i, j], idx[i + 1, j], idx[i + 1, j + 1], idx[i, j + 1]]
            if min(q) < 0 or not inside[i:i + 2, j:j + 2].any():
                continue
            F.append((q[0], q[1], q[2])); F.append((q[0], q[2], q[3]))
    geo.mesh(mat).add(V, N, UVs, F)
    # a ragged skirt hanging below the outline (the leaves draped over the rafter ends)
    hang = rs.uniform(0.05, 0.28, len(ring))
    out = (ring - c) / np.linalg.norm(ring - c, axis=1, keepdims=True) * 0.06
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        p, q = ring[i], ring[j]
        geo.poly(mat, [L.pt(*(p + out[i]), z0 - hang[i]), L.pt(*(q + out[j]), z0 - hang[j]), L.pt(q[0], q[1], z0 + 0.04),
                       L.pt(p[0], p[1], z0 + 0.04)])


def _grill_hood(geo, L, x0, x1, yb, z0):
    """The grill's hood along local x (x0..x1) over z0: a flat back at y = yb rising to a rounded top corner, the top
    rounding over to the front 0.50 m out (p20's NE end plate), flat end plates; smooth normals round the curve."""
    prof = [(0.0, 0.0), (0.0, 0.16), (0.0, 0.27), (0.008, 0.302), (0.03, 0.322), (0.08, 0.332), (0.17, 0.33),
            (0.25, 0.315), (0.32, 0.288), (0.38, 0.248), (0.43, 0.196), (0.465, 0.137), (0.488, 0.07), (0.50, 0.0)]
    P = np.array(prof)
    n = len(P)
    T = np.zeros_like(P)
    T[1:-1] = P[2:] - P[:-2]
    T[0], T[-1] = P[1] - P[0], P[-1] - P[-2]
    T[:3] = (0.0, 1.0)                                      # the flat back
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    Nl = np.stack([-T[:, 1], T[:, 0]], 1)                   # outward (back -> -y, top -> +z)
    V, N, UV, F_ = [], [], [], []
    for x in (x0, x1):
        for (py, pz), (ny, nz) in zip(P, Nl):
            V.append(L.pt(x, yb + py, z0 + pz))
            N.append(ny * L.ey + nz * UP)
            UV.append((x, py + pz))
    for i in range(n - 1):
        a, b, c, d = i, i + 1, n + i + 1, n + i
        F_ += [(a, b, c), (a, c, d)]
    F._add(geo, STEEL, V, N, UV, F_)
    for x, sgn in ((x0, -1.0), (x1, 1.0)):
        ring = [L.pt(x, yb + py, z0 + pz) for py, pz in P]
        if (np.cross(ring[1] - ring[0], ring[-1] - ring[0]) @ (sgn * L.ex)) < 0:
            ring = ring[::-1]
        geo.poly(STEEL, ring)


def arbor():
    geo = Geo()
    L = Fr((AR_O[0], AR_O[1], 0.0), AR_ANG)
    hs, hp = AR_SHAFT / 2, AR_PLINTH / 2
    # square white columns (p20 / p26): a 0.32 m plinth, the 0.46 m shaft, a stepped cap (0.52 / 0.58) under the beams.
    # The pool-side NE one stands on the bar's stone pier (rear.arbor_columns); NE BBQ-row one at a bed edge: its
    # plinth is set on the deck level and runs down past the lowest terrain
    for k, (cx, cy) in enumerate(AR_COLS):
        zs = [gz(*L.pt(cx + sx * hp, cy + sy * hp)[:2]) for sx in (-1, 0, 1) for sy in (-1, 0, 1)]
        z0, zlo = min(zs, key=abs), min(zs) - 0.2
        ph = AR_PLINTH_H
        if k == 1:
            z0, ph = 1.08, 0.10                                    # on the bar's pier: a low base band only (p26)
            zlo = z0 - 0.02
        L.box(geo, WHITE, (cx - hp, cy - hp, zlo), (cx + hp, cy + hp, z0 + ph), 'xXyYZ')
        L.box(geo, WHITE, (cx - hp - 0.012, cy - hp - 0.012, z0 + ph - 0.05),
              (cx + hp + 0.012, cy + hp + 0.012, z0 + ph), 'xXyYZ')                              # plinth cap
        L.box(geo, WHITE, (cx - hs, cy - hs, z0 + ph), (cx + hs, cy + hs, AR_BEAM_Z - 0.18), 'xXyY')
        L.box(geo, WHITE, (cx - 0.26, cy - 0.26, AR_BEAM_Z - 0.18), (cx + 0.26, cy + 0.26, AR_BEAM_Z - 0.06), 'xXyYz')
        L.box(geo, WHITE, (cx - 0.29, cy - 0.29, AR_BEAM_Z - 0.06), (cx + 0.29, cy + 0.29, AR_BEAM_Z))
    # double beams on each column row (0.09 x 0.28 each side of the column line), bevelled ends 0.86 m past the columns
    zb, hb = AR_BEAM_Z, 0.28
    for cy in (0.0, -4.066):
        for dy in (-0.13, 0.13):
            _beam_side(geo, L, TIMBER, AR_BX[0], AR_BX[1], cy + dy, 0.09, zb, hb, cut0=0.18, cut1=0.18)
    # rafters across the beams every ~0.6 m (p20 / p26: tails at 0.64-0.69 m) with cut tails, slats along x on top
    zr, hr = zb + hb, 0.30
    nr = 10
    for i in range(nr + 1):
        x = AR_BX[0] + 0.10 + (AR_BX[1] - AR_BX[0] - 0.20) * i / nr
        _rafter(geo, L, TIMBER, x, AR_RY[0], AR_RY[1], 0.07, zr, hr, cut=0.16)
    ns = int(round((AR_RY[0] - AR_RY[1] - 0.2) / 0.26))
    for j in range(ns + 1):
        y = AR_RY[0] - 0.10 - (AR_RY[0] - AR_RY[1] - 0.20) * j / ns
        L.box(geo, TIMBER, (AR_BX[0] + 0.05, y - 0.025, zr + hr), (AR_BX[1] - 0.05, y + 0.025, AR_TOP))
    # the rose / vine mat: a flat irregular leaf slab on the slats (aerial: it leaves the pool-side rafter tails and the
    # SW end bare, overhangs the SE beam / NE end), lumpy, ~0.6-0.7 m above the slats along both long edges (p20's and
    # p26's silhouettes; i.e. ~1.0 above the rafters' underside), fuller in the middle
    mat_poly = [(-0.35, 0.05), (1.6, 0.18), (3.4, 0.35), (5.05, 0.40), (5.45, -1.2), (5.55, -3.4), (5.40, -4.90),
                (3.0, -4.95), (0.6, -4.90), (-0.70, -4.80), (-0.75, -2.6), (-0.55, -1.0)]
    h_of = lambda x, y: 0.58 + 0.25 * np.exp(-((y + 2.1) / 1.6) ** 2) + 0.06 * np.clip(x / 5.0, 0, 1)
    vine_mat(geo, L, mat_poly, AR_TOP - 0.02, h_of, seed=5)
    # the old twisted trunk(s) climbing beside the NE BBQ-row column (p20: two stems right of that column)
    cx, cy = AR_COLS[3]
    for dx, dy, r in ((0.42, 0.30, 0.07), (0.55, 0.12, 0.05)):
        geo.cylinder('bark', L.pt(cx + dx, cy + dy, gz(*L.pt(cx + dx, cy + dy)[:2]) - 0.1),
                     L.pt(cx + dx - 0.25, cy + dy + 0.15, AR_TOP), r, n=7, cap=False)
    # bar on the pool row (p20 / p26): stone body to the NE column's pier; a raised bar top (1.02-1.08) on the pool
    # side with the stools beyond it, a lower work counter (0.90) on the kitchen side (p20: its edge at y -0.9 .. -1.07)
    # with a dark fridge niche and open shelves under it.  Round 6 pass 3: the stone starts 1.79 m NE of the SW column
    # (p20: the kitchen face's SW pier edge at u 1135 = local x 1.79, paving and the backless stools under the top left
    # of it; p26: paving between the stool legs on the pool side), so the raised top's SW end is a 0.5 m cantilever
    # (knee space for the two backless stools).  p20 on the face y -0.92: pier 1.79-2.00, fridge panel 2.00-2.62,
    # stone 2.62-2.85, open shelves 2.85-3.50
    bt0, bx0, bx1 = 1.28, 1.79, 4.414 + 0.32           # top's SW end, the stone's SW end, the NE end
    L.box(geo, STONE, (bx0, -0.92, -0.45), (bx1, -0.20, 0.90), 'xXyY')
    L.box(geo, STONE, (bx0, -0.20, -0.45), (bx1, 0.15, 1.02), 'xXyY')
    L.box(geo, STONE, (bx0, -0.92, 0.90), (2.10, -0.20, 1.02), 'xXy')                         # SW end: high all through
    L.box(geo, STONE, (2.10, -0.23, 0.90), (bx1, -0.20, 1.02), 'y')
    L.box(geo, STONE, (4.414 - 0.33, -0.33, -0.45), (bx1, 0.33, 1.02), 'xXyY')                 # the column's pier
    # p20 (bar20): the raised top covers the whole depth over the SW end (x < 2.10), the work counter starts there
    L.box(geo, CAP, (2.10, -0.96, 0.90), (bx1 + 0.04, -0.20, 0.95), 'XyYzZ')                 # work counter
    L.box(geo, CAP, (bt0, -0.96, 1.02), (2.10, 0.40, 1.08))                                  # raised top, SW end
    L.box(geo, CAP, (2.10, -0.23, 1.02), (bx1 + 0.05, 0.40, 1.08), 'XyYzZ')                  # raised bar top
    L.box(geo, 'yard_soot', (2.00, -0.925, 0.10), (2.62, -0.92, 0.84), 'y')                  # fridge niche
    L.box(geo, 'furn_black', (2.03, -0.94, 0.12), (2.59, -0.925, 0.82), 'xXyzZ')             # its door
    L.box(geo, 'yard_soot', (2.85, -0.925, 0.10), (3.50, -0.92, 0.84), 'y')                  # open shelves
    for z in (0.10, 0.45, 0.80):
        L.box(geo, CAP, (2.85, -0.92, z - 0.03), (3.50, -0.70, z))
    # two backless stools under the SW end's cantilever (p20: seats 0.44 square at z 0.74, centres (1.24, -0.45) and
    # (1.20, 0.11) -- the far one's back under the top), four backed ones on the pool side (p26: ~0.46 wide)
    for x, y, back in ((1.24, -0.45, False), (1.20, 0.11, False), (1.77, 0.65, True), (2.42, 0.65, True),
                       (3.08, 0.65, True), (3.75, 0.65, True)):
        stool(geo, L, x, y, back=back, s=0.46 if back else 0.44)
    # BBQ counter inside the back row (p20: its back face just NW of the SE columns), the grill under the middle of
    # the SE beam (a ~1.15 m built-in grill with a rounded lid), an L return with the sink from its NE end toward the
    # bar, inside the NE column
    gx0, gx1, gy0, gy1 = 0.30, 3.85, -3.80, -3.15
    L.box(geo, STONE, (gx0, gy0, -0.45), (gx1, gy1, 0.90), 'xXyY')     # down into the ground at the bed edge
    L.box(geo, CAP, (gx0 - 0.03, gy0 - 0.04, 0.90), (gx1 + 0.04, gy1 + 0.04, 0.95))
    # the sink return (p20 bar20: a 0.8 m block from the BBQ row's NE end to y -2.4, the sink in it; from there only a
    # narrow ledge runs on to the bar's work counter inside the NE column -- not a full-depth L)
    lx0, lx1, ly1 = 3.10, 3.90, -2.40
    L.box(geo, STONE, (lx0, gy1, -0.45), (lx1, ly1, 0.90), 'xXY')
    L.box(geo, CAP, (lx0 - 0.04, gy1 + 0.04, 0.90), (lx1 + 0.04, ly1 + 0.04, 0.95))
    L.box(geo, STONE, (3.69, ly1, -0.45), (3.89, -0.96, 0.86), 'xXY')
    L.box(geo, CAP, (3.67, ly1, 0.86), (3.91, -0.96, 0.90), 'xXzZ')
    # the grill under the middle of the SE beam.  Round 6 pass 3 (p20 sees its BACK, from the SE): a flat back rising
    # straight to the top, the hood rounding over to the cook's side (NW), flat end plates -- not a half cylinder.  On
    # p20's rays: the NE end plate (plane x 2.70) back edge y -3.74 from z ~1.10 to 1.39, top (y -3.57, z 1.43), front
    # (-3.35, 1.28) / (-3.24, 1.10); the back's SW / NE edges (plane y -3.73) at x 1.74 / 2.70 (the top line's ends
    # 1.75 / 2.76): 0.96 m long, centre 2.22 (the half cylinder 1.60-2.66 bulged its back 0.13 m past the photo's SW end)
    gxa, gxb, gyb = 1.745, 2.70, -3.74
    xg = (gxa + gxb) / 2
    L.box(geo, STEEL, (gxa - 0.005, gyb - 0.01, 0.95), (gxb + 0.005, -3.22, 1.10))           # the firebox / body
    _grill_hood(geo, L, gxa, gxb, gyb, 1.10)
    for xh in (xg - 0.33, xg + 0.33):                                                        # handle stand-offs
        bar(geo, STEEL, L.pt(xh, -3.235, 1.21), L.pt(xh, -3.17, 1.21), 0.02, 0.02)
    geo.cylinder(STEEL, L.pt(xg - 0.38, -3.16, 1.21), L.pt(xg + 0.38, -3.16, 1.21), 0.012, n=6)
    L.box(geo, STEEL, (xg - 0.45, gy1 - 0.01, 0.30), (xg + 0.45, gy1 + 0.015, 0.84), 'xXYzZ')   # doors
    L.box(geo, STEEL, (lx0 + 0.12, -3.02, 0.951), (lx0 + 0.50, -2.62, 0.956), 'Z')           # sink (p20)
    geo.cylinder(STEEL, L.pt(lx0 + 0.58, -2.82, 0.95), L.pt(lx0 + 0.58, -2.82, 1.25), 0.012, n=6)
    # lanterns (p20 / p26): each hangs from a dark scroll bracket on the column's face toward the bay's middle along
    # its row, ~0.12 m off the face; body ~0.30 m tall centred at ~2.0 (p20: the SWb one 1.95, the NEb one 2.03)
    for k, (cx, cy) in enumerate(AR_COLS):
        sg = 1 if cx < 2 else -1
        x0 = cx + sg * hs
        bar(geo, 'fx_lantern_frame', L.pt(x0, cy, 2.24), L.pt(x0 + sg * 0.22, cy, 2.24), 0.025, 0.03)
        bar(geo, 'fx_lantern_frame', L.pt(x0, cy, 2.14), L.pt(x0 + sg * 0.10, cy, 2.24), 0.015, 0.015)
        bar(geo, 'fx_lantern_frame', L.pt(x0 + sg * 0.19, cy, 2.24), L.pt(x0 + sg * 0.19, cy, 2.17), 0.012, 0.012)
        X.lantern(geo, L.pt(x0 + sg * 0.105, cy, 2.0), L.ey * sg, L.ex * sg, h=0.30, w=0.18, d=0.17)
    return Part('yard_arbor', geo, group='yard')


# =====================================================================================================================
# porch furniture
# =====================================================================================================================
def slat_chair(geo, at, deg, cushion=True, mat='yard_teak'):
    """Armless teak dining chair, front toward local -y (round 6, p23: no arms; tapered back posts raked back, four
    horizontal slats bowed back between them, a cream seat cushion; oiled brown teak)."""
    TEAK = mat
    L = Fr(at, deg)
    w, d, h = 0.48, 0.50, 0.44
    L.box(geo, TEAK, (-w / 2, -d / 2, h - 0.04), (w / 2, d / 2, h))                       # seat frame
    if cushion:
        L.box(geo, CUSH, (-w / 2 + 0.02, -d / 2 + 0.02, h), (w / 2 - 0.02, d / 2 - 0.06, h + 0.05), 'xXyYZ')
    yb0, yb1, zt = d / 2 - 0.03, d / 2 + 0.06, 0.92                   # back post: seat level -> top, raked back
    for sx in (-1, 1):
        x = sx * (w / 2 - 0.025)
        L.box(geo, TEAK, (x - 0.022, -d / 2 + 0.005, 0), (x + 0.022, -d / 2 + 0.05, h - 0.04), 'xXyY')   # front leg
        bar(geo, TEAK, L.pt(x, d / 2 + 0.03, 0.0), L.pt(x, yb0, h - 0.04), 0.045, 0.045)                  # back leg
        bar(geo, TEAK, L.pt(x, yb0, h - 0.04), L.pt(x, yb1, zt), 0.042, 0.036)                           # post
    for i in range(4):                                                  # bowed horizontal slats (p23: broad, narrow gaps)
        z = 0.585 + i * 0.088
        yp = yb0 + (yb1 - yb0) * (z - h + 0.04) / (zt - h + 0.04) - 0.012
        xs = (-w / 2 + 0.03, 0.0, w / 2 - 0.03)
        ys = (yp, yp + 0.022, yp)
        for k in range(2):
            bar(geo, TEAK, L.pt(xs[k], ys[k], z), L.pt(xs[k + 1], ys[k + 1], z), 0.018, 0.068)


def wicker_chair(geo, at, deg, mat='yard_wicker_dark', cush='yard_cushion_light'):
    """Club chair in dark resin wicker, front toward local -y (round 6, BG patio: p21 / frames 137200 / 133400 /
    154700): a solid base to the floor, concave track arms rising from the seat's front (0.49 over the floor) to the
    back's top (0.80), loose light grey seat and back cushions; 0.80 wide, 0.90 deep."""
    L = Fr(at, deg)
    W, y0, y1, ys = 0.40, -0.45, 0.45, 0.33
    L.box(geo, mat, (-W + 0.13, y0 + 0.03, 0.0), (W - 0.13, ys, 0.27), 'yYZ')            # seat deck / base
    L.box(geo, mat, (-W + 0.13, ys, 0.0), (W - 0.13, y1, 0.80), 'yYZ')                    # back
    prof = [(y0, 0.0), (y1, 0.0), (y1, 0.80)]
    prof += [(ys - (ys - y0) * t, 0.49 + 0.31 * (1 - t) ** 2.2) for t in np.linspace(0, 1, 9)]
    for sx in (-1, 1):
        xa, xb = sorted((sx * (W - 0.13), sx * W))
        geo.prism(mat, [(-y, z) for y, z in prof], L.pt(xa, 0, 0), L.pt(xb, 0, 0))     # arm (section: -y, z)
    L.box(geo, cush, (-W + 0.13, y0 + 0.02, 0.27), (W - 0.13, ys, 0.42), 'yYZ')           # seat cushion
    bar(geo, cush, L.pt(0.0, 0.10, 0.42), L.pt(0.0, 0.25, 0.83), 2 * (W - 0.13), 0.14)    # back cushion, leaning


def plank_table(geo, at, deg, length, width, h=0.75, mat=TEAK, inset=(0.14, 0.12)):
    TEAK = mat
    L = Fr(at, deg)
    ix, iy = inset                                        # leg centres in from the top's ends / sides
    L.box(geo, TEAK, (-length / 2, -width / 2, h - 0.05), (length / 2, width / 2, h))
    L.box(geo, TEAK, (-length / 2 + ix - 0.02, -width / 2 + iy - 0.02, h - 0.14),
          (length / 2 - ix + 0.02, width / 2 - iy + 0.02, h - 0.05), 'xXyY')
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * (length / 2 - ix), sy * (width / 2 - iy)
            L.box(geo, TEAK, (x - 0.045, y - 0.045, 0), (x + 0.045, y + 0.045, h - 0.05), 'xXyY')
    return L


def bench(geo, at, deg, length=1.8, back=False, depth=0.38, h=0.45):
    L = Fr(at, deg)
    d = depth / 2
    L.box(geo, TEAK, (-length / 2, -d, h - 0.05), (length / 2, d, h))
    for sx in (-1, 1):
        L.box(geo, TEAK, (sx * (length / 2 - 0.12) - 0.035, -d + 0.02, 0), (sx * (length / 2 - 0.12) + 0.035, d - 0.02, h - 0.05), 'xXyY')
        if back:
            L.box(geo, TEAK, (sx * (length / 2 - 0.03) - 0.03, 0.15, 0), (sx * (length / 2 - 0.03) + 0.03, 0.21, 0.88), 'xXyYZ')
    if back:
        L.box(geo, TEAK, (-length / 2, 0.16, 0.55), (length / 2, 0.20, 0.88))


def adirondack(geo, at, deg):
    """Adirondack chair, front toward local -y: sloped seat, tall raked slat back, wide flat arms."""
    L = Fr(at, deg)
    w = 0.56
    for i in range(5):                                                       # seat slats, falling to the back
        y = -0.36 + i * 0.13
        z = 0.36 - (i + 0.5) * 0.028
        L.box(geo, TEAK, (-w / 2, y, z - 0.02), (w / 2, y + 0.11, z))
    e0, e1 = np.array([0.0, 0.26, 0.20]), np.array([0.0, 0.52, 0.98])        # the back's centre line
    for i in range(5):
        x = (i - 2) * 0.115
        top = e1 - np.array([0, 0, 0.05 * abs(i - 2)])
        bar(geo, TEAK, L.pt(x, e0[1], e0[2]), L.pt(x, top[1], top[2]), 0.10, 0.02)
    for sx in (-1, 1):
        x = sx * (w / 2 + 0.04)
        L.box(geo, TEAK, (x - 0.07, -0.42, 0.54), (x + 0.07, 0.36, 0.565))             # arm
        L.box(geo, TEAK, (x - 0.02, -0.40, 0), (x + 0.02, -0.30, 0.54), 'xXyY')       # front leg
        bar(geo, TEAK, L.pt(sx * w / 2, -0.36, 0.34), L.pt(sx * w / 2, 0.50, 0.02), 0.025, 0.10)   # side rail / back leg


def pot(geo, at, s=0.45, h=0.55, top=None, deg=0.0):
    t = top or s
    L = Fr(at, deg)
    L.frustum(geo, 'yard_pot_grey', (-s / 2, -s / 2, s / 2, s / 2), 0.0, (-t / 2, -t / 2, t / 2, t / 2), h)
    L.poly(geo, 'yard_soil', [(-t / 2 + 0.03, -t / 2 + 0.03, h + 0.002), (t / 2 - 0.03, -t / 2 + 0.03, h + 0.002),
                              (t / 2 - 0.03, t / 2 - 0.03, h + 0.002), (-t / 2 + 0.03, t / 2 - 0.03, h + 0.002)])


DINING_EAST_BACKS = -11.95      # p21 + frame 137200: the east chairs' back legs
DINING_Y = 3.27


def _recess_slab():
    """The house's recess floor north of the balcony gable (read from the house zone, so the set follows it)."""
    try:
        from model.zones import house as H
        return dict(x0=H.REAR_X_GROUND, x1=H.BG_X_WALL + 0.15, y0=H.BG_Y[1], y1=H.NC_Y_N, z=H.PATIO_FLOOR)
    except Exception:
        return dict(x0=-12.4, x1=-10.85, y0=0.35, y1=5.6, z=plan.REAR_PATIO_FLOOR)


def porch_furniture():
    geo = Geo()
    # dining set: it stands IN the recess under NC (the two-storey block north of the balcony gable), in front of the
    # 4-panel doors -- not on the north porch.  Triangulated on p21 + frame 137200 (residuals <= 2 px): the east row's
    # chair backs at x -11.95, y 1.9 .. 4.65 (5 chairs a side, 0.55 m apart, + one at each end), the floor under them
    # at ~0.25.  The set is placed as far in as the house's recess wall allows and every piece stands on the surface
    # under it: the recess slab (house.patio_bg at PATIO_FLOOR) or the terrain.
    slab = _recess_slab()
    tw, off = 1.00, 0.72                                  # table width (p21 / p23 ~1.0); chair centres off its centre line
    half = off + 0.25
    cx = max(DINING_EAST_BACKS - half, slab['x0'] + half + 0.03)
    c = (cx, DINING_Y)

    def zat(x, y, r=0.25):
        return slab['z'] if (slab['x0'] <= x - r and x + r <= slab['x1'] and slab['y0'] <= y - r and y + r <= slab['y1']) \
            else gz(x, y)

    zt = zat(c[0], c[1], 0.0)
    plank_table(geo, (c[0], c[1], zt), 90.0, 3.0, tw)
    for i in range(5):
        y = c[1] - 1.10 + i * 0.55
        slat_chair(geo, (c[0] + off, y, zat(c[0] + off, y)), -90.0)        # east side, facing the house
        slat_chair(geo, (c[0] - off, y, zat(c[0] - off, y)), 90.0)
    for sy, deg in ((-1, 180.0), (1, 0.0)):
        y = c[1] + sy * 1.72
        slat_chair(geo, (c[0], y, zat(c[0], y)), deg)
    Fr((c[0], c[1], zt + 0.75), 90.0).box(geo, 'furn_black', (-0.2, -0.12, 0), (0.2, 0.12, 0.3))     # lantern box
    pot(geo, (-10.0, 5.7, gz(-10.0, 5.7)), 0.5, 0.5)                                   # rear.ncp_pot
    # BG patio: two wicker armchairs with a small table between, facing the pool; on the house's BG floor (house.
    # PATIO_FLOOR 0.28, round 5: they stood on plan.REAR_PATIO_FLOOR's old 0.15, inside the slab)
    try:
        from model.zones import house as H
        zp, zpb = H.PATIO_FLOOR, H.PB_FLOOR
    except Exception:
        zp, zpb = 0.28, 0.44
    # round 6: the chairs' corners triangulated on p21 + frames 154700 / 137200 (residuals <= 2 px; 133400 agrees once
    # its ~9 px vertical bias is taken out): the south chair's seat front, arm front and back top give it centre
    # (-10.15, -2.01) turned 22.7 deg toward its neighbour, the north one its mirror about y -1.15 (p21: its front corner
    # at (-9.93, -0.83)); r3-r5 had sofa-style lounge chairs 1.3 m further west against the wall, square to it
    wicker_chair(geo, (-10.15, -2.01, zp), 112.7)
    wicker_chair(geo, (-10.15, -0.29, zp), 67.3)
    side_table(geo, (-10.27, -1.15, zp), 90.0, s=0.48, h=0.45, mat='furn_black')
    # the two tall tapered planters at the BG posts, the vines in them climbing the posts (round 5: rim centres
    # triangulated on p21 + frame 137200, 1-2 px: (-8.66, -3.84, 1.07) / (-8.52, -0.08, 1.08) -- on the post line,
    # inboard of each post, 4-8 cm clear of the post bases; r3 had them 0.5 m west of the posts)
    for x, y in ((-8.66, -3.84), (-8.52, -0.08)):
        pot(geo, (x, y, zp), 0.36, 1.075 - zp, top=0.46)
    # PB patio (on house.PB_FLOOR 0.44 over the patio_pb slab): plank table with two benches.  Round 5: the table top's
    # NE / NW / SE corners in p21 + frame 154700 (top at 1.19 = the floor + 0.75): x -5.65 .. -3.75, y -12.70 .. -11.70,
    # every corner within 4 px in both views (r3's table stood across the room's north wall at y -13.0, on z 0.15)
    # Round 6: the legs at the top's corners (137200: legs under the NE / NW corners, 5-6 cm in), and the benches pushed
    # in under the top as the photos show them -- the north bench's NW top corner (-5.53, -11.68, 0.84) on p21 + 137200,
    # its east end on 137200 at x ~-4.07; a short END bench across the east end between the legs (p21 + p20 + 137200:
    # its east edge x -3.85, its S end y -12.73 in both p20 / p21, its N end -12.08 (p20) / -12.17 (p21)), which the r5
    # judge found missing.  Both benches' tops at 0.84-0.86 (0.40 over the floor: p21 3 px, p20 ~7 px under 0.45 once
    # p20's 8 px bias is out).  No photo shows the south side; r5's south bench there is left out
    t = (-4.70, -12.20)
    plank_table(geo, (t[0], t[1], zpb), 0.0, 1.9, 1.0, inset=(0.05, 0.06))
    bench(geo, (-4.81, -11.85, zpb), 0.0, length=1.48, depth=0.34, h=0.41)
    bench(geo, (-4.03, -12.425, zpb), 90.0, length=0.61, depth=0.36, h=0.41)
    # the tall tapered planter beside the NE column: rim centre (-0.81, -11.02, 1.23) and foot (-0.79, -11.01, 0.46) on
    # p21 + frame 137200 (1 px; the narrow-baseline 154700 alone had put it 0.25 m off along the ray).  Kept on the
    # slab, 0.25 m south of that (the house's PB floor ends at y -11.10 there: its step tread is at 0.22), clear of the
    # column's base
    # (round 6: it follows the house's PB floor edge -- PB_STEP_Y[1] -- up to the measured y -11.03, x -0.80 as measured)
    try:
        from model.zones import house as H
        y_edge = H.PB_STEP_Y[1]
    except Exception:
        y_edge = -11.10
    yp = min(-11.03, y_edge - 0.16)
    xp = -0.80 if yp > -11.10 else -0.86                 # held back while it stands south of its spot: the column's base
    pot(geo, (xp, yp, zpb), 0.30, 1.23 - zpb, top=0.40)
    return Part('yard_porch_furniture', geo, group='yard')


# =====================================================================================================================
# play structure
# =====================================================================================================================
def slat_wall(geo, a, b, z0, z1, mat=PLAYWOOD, step=0.15, pw=0.09):
    a, b = np.asarray(a, float), np.asarray(b, float)
    Lh = float(np.linalg.norm(b - a))
    if Lh < 0.2:
        return
    d = (b - a) / Lh
    L = Fr((a[0], a[1], 0.0), math.degrees(math.atan2(d[1], d[0])))
    for z in (z0 + 0.08, z1 - 0.12):
        L.box(geo, mat, (0, -0.02, z), (Lh, 0.02, z + 0.09))
    n = max(1, int(Lh / step))
    for i in range(n):
        x = (i + 0.5) * Lh / n
        L.box(geo, mat, (x - pw / 2, 0.02, z0), (x + pw / 2, 0.04, z1), 'xXyYZ')


def slide(geo, top, end, w=0.50, wave=0.0, n=8, rim=0.14):
    """Open green slide from the deck edge `top` (x, y, z) down to `end` (x, y, z on the ground)."""
    top, end = np.asarray(top, float), np.asarray(end, float)
    run = end - top
    side = np.cross(UP, run)
    side /= np.linalg.norm(side)
    hd = np.array([run[0], run[1], 0.0]) / np.linalg.norm(run[:2])
    tip = end + hd * 0.45                                  # the level run-out beyond `end`
    z_end, z_tip = gz(end[0], end[1]) + 0.09, gz(tip[0], tip[1]) + 0.05
    pts = []
    for i in range(n + 1):
        t = i / n
        p = top + run * t
        p[2] = top[2] + (z_end - top[2]) * (t ** 0.85) + wave * math.sin(2 * math.pi * t) * (1 - t)
        p[2] = max(p[2], gz(p[0], p[1]) + 0.05)
        pts.append(p)
    pts.append(np.array([tip[0], tip[1], z_tip]))
    for p, q in zip(pts[:-1], pts[1:]):
        geo.poly(SLIDE, [p - side * w / 2, q - side * w / 2, q + side * w / 2, p + side * w / 2])
        geo.poly(SLIDE, [p + side * w / 2, q + side * w / 2, q - side * w / 2, p - side * w / 2])
        for s in (-1, 1):
            e = side * s * w / 2
            geo.poly(SLIDE, [p + e, q + e, q + e + UP * rim, p + e + UP * rim])
            geo.poly(SLIDE, [q + e, p + e, p + e + UP * rim, q + e + UP * rim])


def ladder(geo, a, b, w=0.30, mat=PLAYWOOD, rung=SLIDE, step=0.30, board=(0.04, 0.14)):
    """A ladder-like leg: two boards from a to b (bottom -> top), `w` apart across, green rungs between them."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = b - a
    side = np.cross(d, UP)
    side = side / np.linalg.norm(side) if np.linalg.norm(side) > 1e-6 else np.array([1.0, 0, 0])
    for sg in (-1, 1):
        bar(geo, mat, a + side * sg * w / 2, b + side * sg * w / 2, board[0], board[1])
    n = int(np.linalg.norm(d) / step)
    for k in range(1, n):
        p = a + d * k / n
        bar(geo, rung, p - side * w / 2, p + side * w / 2, 0.03, 0.03)


def play():
    geo = Geo()
    cx, cy = PL_TOWER
    tx0, tx1, ty0, ty1 = PL_DECK_XY
    g = gz((tx0 + tx1) / 2, (ty0 + ty1) / 2)
    W = PLAYWOOD
    # ---- roofed tower (p19): 4 corner posts + 2 on the north face flanking its opening, deck, slat rails, a heavy
    # base frame (two stacked boards, 0.25 m) round a sand pit, green rungs on the north and west sides, the gabled
    # board roof (ridge N-S, 48 deg)
    for x in (tx0, tx1):
        for y in (ty0, ty1):
            geo.box(W, (x - 0.05, y - 0.05, gz(x, y) - 0.1), (x + 0.05, y + 0.05, Z_EAVE))
    for x in (18.31, 17.62):                                                                   # north face (p19)
        geo.box(W, (x - 0.045, ty1 - 0.045, gz(x, ty1) - 0.1), (x + 0.045, ty1 + 0.045, Z_EAVE + 0.35))
    geo.box(W, (tx0, ty0, Z_DECK - 0.10), (tx1, ty1, Z_DECK))
    b0x, b1x, b0y, b1y = tx0 - 0.06, tx1 + 0.06, ty0 - 0.06, ty1 + 0.06
    for z, t in ((0.0, 0.12), (0.13, 0.12)):                                                   # base frame
        for p, q in (((b0x, b0y), (b1x, b0y)), ((b1x, b0y), (b1x, b1y)), ((b1x, b1y), (b0x, b1y)), ((b0x, b1y), (b0x, b0y))):
            bar(geo, W, (p[0], p[1], gz(*p) + z + t / 2), (q[0], q[1], gz(*q) + z + t / 2), 0.10, t)
    geo.poly('yard_sand', [(b0x + 0.05, b0y + 0.05, g + 0.10), (b1x - 0.05, b0y + 0.05, g + 0.10),
                           (b1x - 0.05, b1y - 0.05, g + 0.10), (b0x + 0.05, b1y - 0.05, g + 0.10)])
    for z in (0.45, 0.75, 1.05, 1.35):                                                         # climbing rungs N, W
        if g + z < Z_DECK - 0.15:
            bar(geo, SLIDE, (tx0, ty1, g + z), (tx1, ty1, g + z), 0.035, 0.035)
            bar(geo, SLIDE, (tx0, ty0, g + z), (tx0, ty1, g + z), 0.035, 0.035)
    z0, z1 = Z_DECK, Z_RAIL
    slat_wall(geo, (tx1, ty1), (17.62, ty1), z0, z1)                                           # north, opening W
    slat_wall(geo, (tx0, ty1), (tx0, ty0), z0, z1)                                             # west
    slat_wall(geo, (tx0, ty0), (tx1, ty0), z0, z1)                                             # south
    slat_wall(geo, (tx1, ty0), (tx1, ty1 - 0.55), z0, z1)                                      # east, up to the slide
    hw = PL_ROOF_S / 2
    rise = Z_RIDGE - Z_EAVE
    t = 0.05
    for s_ in (-1, 1):
        e0 = np.array([cx + s_ * hw, cy - hw, Z_EAVE])
        e1 = np.array([cx + s_ * hw, cy + hw, Z_EAVE])
        r0, r1 = np.array([cx, cy - hw, Z_RIDGE]), np.array([cx, cy + hw, Z_RIDGE])
        quad = [e0, e1, r1, r0] if s_ > 0 else [e1, e0, r0, r1]
        geo.poly('yard_roof_shake', quad)                  # looks r4: the shake top (UVs: u along the ridge, v up-slope)
        geo.poly(W, [q - UP * t for q in quad[::-1]])
        for a_, b_ in ((e0, e1), (e0, r0), (e1, r1)):                                          # board edges
            geo.poly(W, [a_, b_, b_ - UP * t, a_ - UP * t] if s_ > 0 else [b_, a_, a_ - UP * t, b_ - UP * t])
    zroof = lambda x: Z_RIDGE - abs(x - cx) * rise / hw                                         # under side at x
    for y in (ty0, ty1):                                                                       # gable frames
        bar(geo, W, (tx0, y, Z_EAVE - 0.06), (tx1, y, Z_EAVE - 0.06), 0.05, 0.10)
        bar(geo, W, (tx0, y, zroof(tx0) - t), (cx, y, Z_RIDGE - 0.08), 0.05, 0.09)
        bar(geo, W, (tx1, y, zroof(tx1) - t), (cx, y, Z_RIDGE - 0.08), 0.05, 0.09)
    for x in (tx0, tx1):
        bar(geo, W, (x, ty0, Z_EAVE - 0.06), (x, ty1, Z_EAVE - 0.06), 0.05, 0.10)
    bar(geo, W, (tx1, ty1, Z_EAVE - 0.12), (tx1, ty1 + 0.95, Z_EAVE - 0.12), 0.07, 0.12)       # arm north (aerial, p19)
    # ---- the monkey bars west to the ladder support (p29 / 140500: two rails with rungs), the inclined access ladder
    # in line with them, two braces, the ground rail; the tyre swing on three chains from a swivel on a cross block
    (bw, be) = (np.array(PL_BARS[0]), np.array(PL_BARS[1]))
    db = (be - bw) / np.linalg.norm(be - bw)
    nbar = np.array([-db[1], db[0]])
    for sg in (-1, 1):                                                                          # the two rails
        q0, q1 = bw + nbar * sg * 0.235, be + nbar * sg * 0.235
        bar(geo, W, (q0[0], q0[1], Z_BEAM), (q1[0], q1[1], Z_BEAM), 0.05, 0.12)
    Lb = float(np.linalg.norm(be - bw))
    for k in range(1, int(Lb / 0.38) + 1):                                                     # rungs every 0.38 m
        c_ = bw + db * (k * Lb / (int(Lb / 0.38) + 1))
        geo.cylinder(W, (*(c_ - nbar * 0.235), Z_BEAM + 0.02), (*(c_ + nbar * 0.235), Z_BEAM + 0.02), 0.017, n=6)
    (fn, fs, lt) = PL_AFRAME
    top = np.array([lt[0], lt[1], Z_BEAM - 0.07])
    foot = np.array([*PL_LADDER_FOOT, gz(*PL_LADDER_FOOT) - 0.05])
    ladder(geo, foot, top, w=0.58, board=(0.045, 0.14), step=0.30)                             # access ladder
    bar(geo, W, (fn[0], fn[1], gz(*fn) + 0.07), (fs[0], fs[1], gz(*fs) + 0.07), 0.09, 0.14)      # ground rail
    for f, sg in ((fn, 1), (fs, -1)):                                                          # braces
        u_ = 0.42
        q = foot + (top - foot) * u_ + np.r_[nbar * sg * 0.29, 0.0]
        bar(geo, W, (f[0], f[1], gz(*f) + 0.10), q, 0.05, 0.10)
    for sg in (-1, 1):                                                                         # braces to the tower
        q0, q1 = be - db * 0.75 + nbar * sg * 0.235, be + nbar * sg * 0.235
        bar(geo, W, (q0[0], q0[1], Z_BEAM - 0.08), (q1[0], q1[1], Z_DECK - 0.35), 0.04, 0.10)
    tx, ty, ttop = PL_TIRE
    zt = ttop - 0.16
    F._revolve(geo, 'yard_tire', [(0.17, 0.0), (0.26, -0.05), (0.31, 0.03), (0.26, 0.12), (0.17, 0.07)], n=12,
               centre=(tx, ty, zt))                                                            # OD 0.62 (p19 0.61)
    cyb = bw + db * ((tx - bw[0]) / db[0])                                                     # the bars' centre at tx
    bar(geo, W, (*(cyb - nbar * 0.26), Z_BEAM - 0.08), (*(cyb + nbar * 0.26), Z_BEAM - 0.08), 0.09, 0.09)   # cross block
    sw = np.array([tx, ty, Z_BEAM - 0.55])
    bar(geo, 'yard_rope', sw, (cyb[0], cyb[1], Z_BEAM - 0.12), 0.015, 0.015)
    for k in range(3):
        a_ = 2 * math.pi * k / 3
        bar(geo, 'yard_rope', (tx + 0.24 * math.cos(a_), ty + 0.24 * math.sin(a_), zt + 0.09), sw, 0.012, 0.012)
    # ---- the small stand NW of the tower (p19): a base board on the chips, an A-frame with a centre post meeting
    # almost above the board (lean <= 0.15 m, top ~3.7), the legs' feet ~0.25 m in from the board's ends, a green bar
    # from the apex ~1.3 m into the tower's north-west corner
    b0, b1 = np.array([16.20, 2.66]), np.array([17.75, 2.70])
    z0_, z1_ = gz(*b0), gz(*b1)
    bar(geo, W, (b0[0], b0[1], z0_ + 0.06), (b1[0], b1[1], z1_ + 0.06), 0.09, 0.14)
    m = (b0 + b1) / 2
    gs = gz(*m)
    ap2 = np.array([m[0], m[1] - 0.12, 3.70])
    dbb = (b1 - b0) / np.linalg.norm(b1 - b0)
    for p_ in (b0 + dbb * 0.25, b1 - dbb * 0.25, m):
        bar(geo, W, (p_[0], p_[1], gz(*p_) + 0.12), ap2, 0.05, 0.12)
    bar(geo, SLIDE, ap2 + np.array([0.0, 0.0, -0.02]), (tx0 + 0.05, ty1, ap2[2] - 0.02), 0.04, 0.04)
    # ---- the RAISED bridge south to the fort (p22: its floor at the tower's eave level, tall slat walls to the
    # ridge level; p19: the swings hang from its underside): deck, joists, posts at both ends, three swings
    (bx0, by0), (bx1, by1) = PL_BRIDGE
    a2, b2 = np.array([bx0, by0]), np.array([bx1, by1])
    dirb = (b2 - a2) / np.linalg.norm(b2 - a2)
    nb = np.array([-dirb[1], dirb[0]])
    hwb = 0.43
    corners = [a2 + nb * hwb, b2 + nb * hwb, b2 - nb * hwb, a2 - nb * hwb]
    geo.extrude(W, corners, Z_BRIDGE - 0.10, Z_BRIDGE)
    for sg in (-1, 1):
        slat_wall(geo, a2 + nb * sg * hwb, b2 + nb * sg * hwb, Z_BRIDGE, Z_BRIDGE_TOP)
        bar(geo, W, (*(a2 + nb * sg * hwb), Z_BRIDGE - 0.20), (*(b2 + nb * sg * hwb), Z_BRIDGE - 0.20), 0.06, 0.20)
        for e_ in (a2, b2):
            q = e_ + nb * sg * hwb
            geo.box(W, (q[0] - 0.05, q[1] - 0.05, gz(*q) - 0.1), (q[0] + 0.05, q[1] + 0.05, Z_BRIDGE_TOP + 0.05))
    swx = 17.85                                                                                # aerial: the seats
    for y in (-1.43, -2.20, -2.95):
        zb_ = Z_BRIDGE - 0.30
        gs_ = gz(swx, y)
        for dy in (-0.2, 0.2):
            bar(geo, 'yard_rope', (swx, y + dy, zb_), (swx, y + dy, gs_ + 0.55), 0.012, 0.012)
        geo.box(SLIDE, (swx - 0.10, y - 0.21, gs_ + 0.42), (swx + 0.10, y + 0.21, gs_ + 0.58))
    # ---- the fort: ONE hexagonal deck at Z_FORT on six tall posts (corners W, SW, SE, E, NE, NW).  Edges: W-SW the
    # long slide's opening (top rail only), SW-SE / SE-E / E-NE / NW-W slatted to Z_FORT_TOP, NE-NW open to the bridge
    # (a step at 4.38 inside it, the bridge floor 0.65 m above the deck); under the south edge a boarded skirt (124400:
    # dark boards to the chips), up the east side a plain wooden rung ladder from the chips to the deck (124400: light
    # rungs east of the E post; 160500)
    fort = np.array(PL_FORT)
    geo.extrude(W, fort, Z_FORT - 0.10, Z_FORT)
    for i, p_ in enumerate(fort):
        geo.box(W, (p_[0] - 0.05, p_[1] - 0.05, gz(*p_) - 0.1), (p_[0] + 0.05, p_[1] + 0.05, Z_FORT_TOP + 0.06))
        q = fort[(i + 1) % len(fort)]
        if i == 0:                                         # W-SW: the slide opening
            bar(geo, W, (p_[0], p_[1], Z_FORT_TOP - 0.06), (q[0], q[1], Z_FORT_TOP - 0.06), 0.05, 0.09)
        elif i == 4:                                       # NE-NW: the bridge
            continue
        else:
            slat_wall(geo, p_, q, Z_FORT, Z_FORT_TOP)
        bar(geo, W, (p_[0], p_[1], Z_FORT - 0.16), (q[0], q[1], Z_FORT - 0.16), 0.06, 0.14)          # rim joist
    ne, nw = fort[4], fort[5]
    dn = (nw - ne) / np.linalg.norm(nw - ne)
    inn = np.array([dn[1], -dn[0]])                        # into the fort (south)
    if inn @ (fort.mean(0) - ne) < 0:
        inn = -inn
    Ls = Fr((ne[0], ne[1], 0.0), math.degrees(math.atan2(dn[1], dn[0])))
    Lw = float(np.linalg.norm(nw - ne))
    sgn = 1.0 if (np.array([-dn[1], dn[0]]) @ inn) > 0 else -1.0
    y0s, y1s = sorted((0.0, sgn * 0.32))
    Ls.box(geo, W, (0.10, y0s, Z_FORT), (Lw - 0.10, y1s, 4.38))                                 # the step
    Ls.box(geo, W, (0.05, -0.03, 4.38), (Lw - 0.05, 0.01, Z_BRIDGE - 0.10), 'xXyYz')           # riser to the bridge
    sw_, se_ = fort[1], fort[2]                                                                # the south skirt
    ds = (se_ - sw_) / np.linalg.norm(se_ - sw_)
    Lk = Fr((sw_[0], sw_[1], 0.0), math.degrees(math.atan2(ds[1], ds[0])))
    nk = int(np.linalg.norm(se_ - sw_) / 0.13)
    for k in range(nk):
        x0 = 0.06 + k * (np.linalg.norm(se_ - sw_) - 0.12) / nk
        pk = sw_ + ds * (x0 + 0.05)
        Lk.box(geo, W, (x0, 0.04, gz(*pk) - 0.05), (x0 + 0.115, 0.065, Z_FORT - 0.10), 'xXyYZ')
    e_, ne_ = fort[3], fort[4]                                                                 # the east ladder
    dl = (ne_ - e_) / np.linalg.norm(ne_ - e_)
    out = np.array([dl[1], -dl[0]])
    if out @ (e_ - fort.mean(0)) < 0:
        out = -out
    r2 = e_ + dl * 0.46
    geo.box(W, (r2[0] - 0.04, r2[1] - 0.04, gz(*r2) - 0.1), (r2[0] + 0.04, r2[1] + 0.04, Z_FORT_TOP + 0.06))
    for k in range(1, 20):
        zz = gz(*e_) + 0.30 * k
        if zz > Z_FORT - 0.15:
            break
        a_, b_ = e_ + dl * 0.03 + out * 0.07, r2 - dl * 0.03 + out * 0.07
        bar(geo, W, (a_[0], a_[1], zz), (b_[0], b_[1], zz), 0.05, 0.035)
    # ---- slides: short wavy one east off the tower deck (aerial: its tip at (21.58, 1.24)), long one SW off the fort
    # deck (p19 its run-out end at (15.26, -7.07)); climbing ramp east of the tower (aerial: its foot at (21.08, 0.11))
    tip = np.array([21.58, 1.24])
    st = np.array([tx1, ty1 - 0.28])
    e = tip - (tip - st) / np.linalg.norm(tip - st) * 0.45
    slide(geo, (st[0], st[1], Z_DECK), (e[0], e[1], gz(*e)), w=0.62, wave=0.16, rim=0.25)    # p19 / aerial: a wide tub
    m = fort[0] + (fort[1] - fort[0]) * 0.45                       # the W-SW opening (p19, 124400; hood top 4.2)
    m = m + np.array([-0.72, -0.69]) * 0.05
    tip = np.array([15.26, -7.07])
    e = tip - (tip - m) / np.linalg.norm(tip - m) * 0.45
    slide(geo, (m[0], m[1], Z_FORT), (e[0], e[1], gz(*e)), w=0.55, wave=0.08, n=12)
    rx0, rx1, ry = tx1, 21.08, 0.11
    for dy in (-0.3, 0.3):
        bar(geo, W, (rx0, ry + dy, Z_DECK - 0.05), (rx1, ry + dy, gz(rx1, ry + dy)), 0.04, 0.12)
    for k in range(1, 9):
        t_ = k / 9
        x = rx0 + (rx1 - rx0) * t_
        zz = (Z_DECK - 0.05) * (1 - t_) + gz(rx1, ry) * t_ + 0.03
        bar(geo, W, (x, ry - 0.3, zz), (x, ry + 0.3, zz), 0.09, 0.03)
    return Part('yard_play_structure', geo, group='yard')


# =====================================================================================================================
# vegetable garden, fences
# =====================================================================================================================
def garden():
    geo = Geo()
    pts = GARDEN
    # every post / rail / picket bottom from the terrain (plan.ground_z: the ground zone carries the 2.55 level out to
    # the fence line; short bays so the fence follows what is left of the bank)
    # round 6 pass 2: the west side north of the gate is a close-boarded fence of dark vertical boards (p22 u 1438-1498,
    # p23 u 1723-1815: ~0.12 m boards with ~0.02 m gaps, their face to the west, no rails showing), the other sides
    # open pickets (p23's grey fence right of the fireplace, frame 125900 / p28 from above)
    for a, b in zip(pts[:-2], pts[1:-1]):
        picket_run(geo, a, b, bay=1.2, end_post=False)          # (each corner post once: the next run's first post)
    picket_run(geo, pts[-1], pts[-2], bay=1.2, mat='yard_fence_board', step=0.14, pw=0.12)
    # the gate in the west fence where the gravel path arrives: a leaf swung open to the north-west
    a, b = np.array(pts[-1]), np.array(pts[0])
    Lg = Fr((a[0], a[1], 0.0), 100.0 + 55.0)
    w = float(np.linalg.norm(b - a)) - 0.08
    zl = lambda x: gz(*Lg.pt(x, 0.0)[:2])
    for z in (0.22, 0.85):
        bar(geo, PICKET, Lg.pt(0.04, 0.0, zl(0.04) + z + 0.045), Lg.pt(0.04 + w, 0.0, zl(0.04 + w) + z + 0.045), 0.04, 0.09)
    for i in range(int(w / 0.14)):
        x = 0.04 + (i + 0.5) * 0.14
        g = zl(x)
        Lg.box(geo, PICKET, (x - 0.035, 0.02, g + 0.06), (x + 0.035, 0.04, g + FENCE_H), 'xXyYZ')
    # raised beds: timber boxes ~0.35 m high with soil, on the terrain under them
    for (x0, y0), (x1, y1) in BEDS:
        cs = ((x0, y0), (x1, y0), (x1, y1), (x0, y1))
        zc = [gz(*q) for q in cs]
        g = max(zc)
        t, hb = 0.06, 0.38
        geo.extrude(PICKET, list(cs), min(zc) - 0.1, g + hb, cap_bottom=False,
                    holes=[[(x0 + t, y0 + t), (x1 - t, y0 + t), (x1 - t, y1 - t), (x0 + t, y1 - t)]])
        geo.poly('yard_soil', [(x0 + t, y0 + t, g + hb - 0.06), (x1 - t, y0 + t, g + hb - 0.06),
                               (x1 - t, y1 - t, g + hb - 0.06), (x0 + t, y1 - t, g + hb - 0.06)])
        for (px, py), zq in zip(cs, zc):
            geo.box(PICKET, (px - 0.05, py - 0.05, zq - 0.1), (px + 0.05, py + 0.05, g + hb + 0.04))
    return Part('yard_garden', geo, group='yard')


def fences():
    geo = Geo()
    # a low timber edge round the chips.  site.fence_play_north is NOT built: the picket shadows on the chips are the
    # garden's south fence's (they span exactly the garden's width; frame 139300 shows no fence at the play edge)
    # round 5: on ground.PLAY_RING (the ground lane's edging line, its west board re-fitted on p19 and the aerial) and on
    # ground's terrain, in ~1 m pieces so the boards follow the ground between the corners (14 m / 12 m edges)
    try:
        from model.zones import ground as GR
        ring, zf = np.asarray(GR.PLAY_RING, float)[:, :2], lambda x, y: float(GR.gz(x, y))
    except Exception:
        ring, zf = plan.site_ring('site.play_area'), gz
    for a, b in zip(ring, np.roll(ring, -1, 0)):
        n = max(1, int(math.ceil(np.linalg.norm(b - a) / 1.0)))
        for i in range(n):
            p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
            bar(geo, PICKET, (p[0], p[1], zf(*p) + 0.06), (q[0], q[1], zf(*q) + 0.06), 0.10, 0.16)
    # (round 6 pass 2: the 'board fence on the upper terrace' -- site.fence_upper_terrace, conf 0.2, guessed, hidden in
    # the aerial -- is NOT built: the p22 boards it was read from are the vegetable garden's west fence north of its gate
    # (p22: 63 px tall at ~27 m = the garden's 1.05 m, u 1438-1498 where that fence projects to 1432-1643; p23: its foot
    # on the garden's 2.55 level), so it stood twice, a lone 1.5 m panel beside the fireplace in every drone frame)
    return Part('yard_fences', geo, group='yard')


# =====================================================================================================================
# small things
# =====================================================================================================================
def path_light(geo, p, h=0.30, r=0.09, n=8):    # frame 134300: cap ~0.3 m above the bed
    z = gz(*p)
    geo.cylinder('light_fixture', (p[0], p[1], z), (p[0], p[1], z + h), 0.012, n=6, cap=False)
    F._revolve(geo, 'light_fixture', [(0.0, h + 0.9 * r), (r, h), (0.95 * r, h - 0.015), (0.0, h - 0.01)], n=n,
               centre=(p[0], p[1], z))


def small():
    geo = Geo()
    # outdoor shower: not seen in any photo; the survey's guess (side yard against the SE wing): post + head + mat
    sx, sy = plan.ground_ring([plan.site('site.outdoor_shower')['point']])[0]
    z = gz(sx, sy)
    geo.box(PLAYWOOD, (sx - 0.45, sy - 0.45, z), (sx + 0.45, sy + 0.45, z + 0.04))
    geo.cylinder(STEEL, (sx, sy + 0.40, z), (sx, sy + 0.40, z + 2.15), 0.02, n=8)
    bar(geo, STEEL, (sx, sy + 0.40, z + 2.12), (sx, sy + 0.12, z + 2.12), 0.03, 0.03)
    geo.cylinder(STEEL, (sx, sy + 0.12, z + 2.12), (sx, sy + 0.12, z + 2.06), 0.07, n=10)
    # utility boxes
    for eid, size, mat in (('site.box_side_yard', (0.5, 0.5, 0.7), 'condenser_white'),
                           ('site.box_nw', (0.75, 0.75, 0.35), 'utility_grey'),
                           ('site.box_patio_bed', (0.4, 0.3, 0.12), 'foliage_dark')):
        x, y = plan.ground_ring([plan.site(eid)['point']])[0]
        z = gz(x, y)
        geo.box(mat, (x - size[0] / 2, y - size[1] / 2, z), (x + size[0] / 2, y + size[1] / 2, z + size[2]), 'xXyYZ')
    # garden lights: the globe light at the lawn corner (site.light_lawn), low path lights in the lounge beds
    x, y = plan.ground_ring([plan.site('site.light_lawn')['point']])[0]
    z = gz(x, y)
    geo.cylinder('light_fixture', (x, y, z), (x, y, z + 0.45), 0.012, n=6, cap=False)
    F._revolve(geo, 'light_glow', [(0.0, 0.45), (0.07, 0.48), (0.10, 0.55), (0.07, 0.62), (0.0, 0.65)], n=10, centre=(x, y, z))
    # frame 134300: one in the bed at the lounge's north corner; p23: two in the bed in front of the lower terrace wall
    # NW of the fireplace; p22: two in the bed along the wall SE of the umbrella (rays met at the bed level, ~0.05)
    for p in ((-0.42, 8.03), (0.55, 7.80), (3.35, 6.74), (7.95, 3.45), (6.90, 0.46)):
        path_light(geo, p)
    # round 6 pass 3: a taller pagoda light in the rose bed beside the curved walk (p27: square hat 87 px wide, post
    # 145 px, its foot's ray meeting the bed at (0.59, -24.90), 4.9 m out -- 0.70 m off the surveyed walk edge, as the
    # photo's grass strip): hat ~0.28 m, post ~0.47 m
    path_light(geo, (0.59, -24.90), h=0.47, r=0.14, n=4)
    # frame 158300: a backless teak bench on the synthetic lawn's south edge near its SW corner, facing the lawn,
    # and two Adirondack chairs at the corner
    bench(geo, (8.5, -30.95, gz(8.5, -30.95)), 171.0, length=1.5)
    for (x, y), deg in (((5.90, -30.96), 172.0), ((5.18, -30.94), 190.0)):
        adirondack(geo, (x, y, gz(x, y)), deg)
    service(geo)
    return Part('yard_small', geo, group='yard')


# north service pad (ground.SERVICE): two top-discharge AC condensers against the north wall beside the chimney, the blue
# recycling cart and a white bag / can beyond it (p28, the only view: the aerial has them under the eaves).  Each
# placed by its top face through p28's camera at its height (units 0.80, cart lid 1.08, bag 0.75) and drawn back over
# the photo (svc28c): the units 0.3 m off the wall (y 7.06), the cart and bag along it
SERVICE_UNITS = ((-19.08, 7.80), (-20.15, 7.72))
SERVICE_CART = (-21.33, 7.58)                    # round 6: its wheels / handle 0.06 clear of the siding (y 7.06)
SERVICE_BAG = (-22.05, 8.20)


def _ground_z(x, y):
    try:
        from model.zones import ground as GR
        return float(GR.gz(x, y))
    except Exception:
        return gz(x, y)


def service(geo):
    for x, y in SERVICE_UNITS:                            # 0.76 square x 0.80, louvred sides, fan + guard on top
        z = _ground_z(x, y)
        L = Fr((x, y, z), 0.0)
        s, h = 0.38, 0.80
        L.box(geo, 'concrete', (-s - 0.06, -s - 0.06, 0.0), (s + 0.06, s + 0.06, 0.05), 'xXyYZ')
        L.box(geo, 'condenser_fan', (-s + 0.03, -s + 0.03, 0.10), (s - 0.03, s - 0.03, h - 0.08), 'xXyY')   # louvres
        for sx in (-1, 1):
            for sy in (-1, 1):
                L.box(geo, 'condenser_white', (sx * s - (0.06 if sx > 0 else 0), sy * s - (0.06 if sy > 0 else 0), 0.05),
                      (sx * s + (0.0 if sx > 0 else 0.06), sy * s + (0.0 if sy > 0 else 0.06), h - 0.08), 'xXyY')
        L.box(geo, 'condenser_white', (-s, -s, 0.05), (s, s, 0.10), 'xXyY')
        L.box(geo, 'condenser_white', (-s, -s, h - 0.08), (s, s, h), 'xXyYZ')
        ring = [(0.27 * math.cos(t), 0.27 * math.sin(t), h + 0.002) for t in np.linspace(0, 2 * math.pi, 17)[:-1]]
        L.poly(geo, 'condenser_fan', ring)
        geo.cylinder('condenser_white', L.pt(0, 0, h), L.pt(0, 0, h + 0.03), 0.06, n=8)
    x, y = SERVICE_CART                                   # 96-gal cart: tapered body, lid, wheels at the back (wall side)
    z = _ground_z(x, y)
    L = Fr((x, y, z), 180.0)                              # local -y = its front, toward the walk (north)
    L.frustum(geo, 'yard_bin_blue', (-0.29, -0.33, 0.29, 0.33), 0.06, (-0.34, -0.40, 0.34, 0.40), 1.0)
    L.box(geo, 'yard_bin_blue', (-0.36, -0.44, 1.0), (0.36, 0.42, 1.08))
    bar(geo, 'yard_bin_blue', L.pt(-0.30, 0.45, 0.98), L.pt(0.30, 0.45, 0.98), 0.04, 0.04)
    for sx in (-1, 1):
        geo.cylinder('yard_tire', L.pt(sx * 0.30, 0.33, 0.12), L.pt(sx * 0.36, 0.33, 0.12), 0.12, n=10)
    x, y = SERVICE_BAG                                    # a white bag / can (p28)
    z = _ground_z(x, y)
    F._revolve(geo, 'condenser_white', [(0.0, 0.0), (0.20, 0.0), (0.25, 0.30), (0.24, 0.62), (0.15, 0.73), (0.0, 0.76)],
               n=10, centre=(x, y, z))


def build():
    return [fireplace(), lounge(), arbor(), porch_furniture(), play(), garden(), fences(), small()]
