"""Zone 'pool' of house 2: the 20 x 40 ft pool with its coping, the retracted automatic cover's web and leading-edge bar
at the NW end, two flights of entry steps, the deep-end ledge, the square spa in its east corner, lights, drains, skimmer lids and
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
the water rectangle and the dam's outer and inner edges within ~1 px (3 cm) of this layout, the steps' ends within ~3
px (r6: the S flight's 2nd / 3rd nosings moved 0.23 / 0.27 m out, STEPS_S).  The ground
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
               frame 154700 rays at refracted depths; outer corners 1.3 / 0.35, 2.2 / 1.33, 2.6 / 1.72 -- r6: the
               nosings' light lines in p29 / 021500-022700 and both riser edges through the water in p21; round 3's
               1.1 / 1.45 had read the treads' shading for their edges)
    steps W    a long top tread (swim-out bench) along the SW wall from the end wall to 1.55 m, then two 12 in treads
               to 1.86 and 2.17 m, 0.40 m out from the wall (frame 022700 drawn through the water with Snell's law: the
               dark bars between them are the risers; the aerial agrees within 0.1 m; frame 154700 shows the flight
               from the side)
    ledge N    a ledge on the NE wall from the end wall to 1.50 m from the NW end, 0.40 m wide, ~0.45 m deep (frame
               022700: its sunlit outer strip; p26: the slab under the water beside the cover bar), then two treads on
               down to 1.86 / 2.17 m like the W flight (r6: p22's two sunlit slabs beyond it, p26, p29; STEPS_N)
    cover      NO lid strip in the water and no fat roll: the drum sits in its housing under the lid stones; what shows
               is the retracted cover's white web lying on the end beam's top and its slim white LEADING-EDGE BAR
               (round r3b).  Top-down frames 021500-022700 and 140500 (33-39 px / m) read along the whole end, the same
               at every y: lid stone | a dark slit ~2.5 cm (the housing's opening) | a white band from 2.5 cm past the
               slit to 0.10 + 0.0235 y past it (0.10 m at the SW wall, 0.24 m at the NE end: the bar runs SKEWED to the
               lid edge) | a dark crevice line under the bar | the beam's mottled tiled top, tapering the other way |
               the water at 0.32-0.34 m past the slit (the slit at x -0.007 .. -0.036).  p26's close look at the NE end
               shows the bar's end cap as a full semicircle 15 px across at 224 px / m (0.067 m), and the part of it
               standing over the stone's edge falls from 15 px at y 5.6 to 9 px at y 2.9 as the bar moves away from
               the lid (its crown at z -0.005); p23 sees 0.045-0.06 m of it, frame 133400 a slim line.  So the lid
               edge is at x -0.02, the bar 68 mm thick lying on the beam top (z -0.073, 0.07 m over the water), its
               axis at x 0.048 + 0.0235 y; it runs from the SW wall line to 0.135 m short of the NE wall line (p26
               0.13, p23 0.14).  The lid band ends 0.24 m short of the NE wall against the NE course's corner stone,
               and its joint runs on across the SW coping as a dark line (p23, p26).  (The pairs that tie p26 / p23
               at this end were picked on the lid edge.)
    coping     4 ft stones (frame 022700: joints every 48 px = 1.24 m; SW side at 0.62 + 1.235 k from the NW end, NE
               side at 0.05 + 1.24 k), five across the SE end; the NW end = the cover vault's lid stones (p26: joints at
               y 0.87 / 2.14 / 3.17 / 4.58, ending at 5.80)
    light      one on the SW wall 8.15 m from the NW end, its centre 0.63 m under the coping top (0.49 under the water):
               p21 and frame 154700 measured against the coping / waterline beside it (whose offset in each camera is
               taken out) and drawn through the water with Snell's law give 0.62 / 0.67; a ring ~0.29 m across (p21)
    drains     two on the deep floor, x 2.42, y 2.5 / 3.45, ~0.2 m across: their bright dots in frames 021500, 022100,
               022700, 139600 and 140500 drawn back through the water with Snell's law (x 2.40-2.45 at 2.4-2.6 m)
    floor      2.4 m deep to 0.30 L, then ONE slope to 1.1 m at 0.80 L (x 10.1, the steps' foot), 1.0 m at the SE end:
               the NE wall's shadow band in frame 022700 keeps narrowing at a constant rate from x 4 to x 9.8 (1.25 ->
               0.71 m: band = const + k depth for any sun, so the floor still falls there), where round 2's break at
               0.62 L (x 7.8) left the render's band flat (0.61 -> 0.57)
    deck lids  four round lids (frame 022700, p29, p21: 0.6-1.0 m outside the long walls; round 2's fifth lid on the SW
               side at x 7.4 is bare stone in all of them), a small white one on the SE coping beside the spa (p21);
               under two of the NE lids the skimmer mouths, dark slots 0.44 m wide in the NE wall from the coping down
               to the water (p22, p23, p26)
    tile       the waterline band is the dam's own 2 in mosaic (p22's sunlit SE wall, p21's dam faces), dark in shade;
               below the water every mosaic face is drawn in the plaster (UNDER), which the viewer draws refracted and
               absorbed like the rest of the shell
    water      0.145 m under the coping top (p22: SE and NE walls, 0.135-0.15)
Typical values (not measurable): the absolute depths 2.4 m (NW) / 1.0 m (SE), tread depths, spa bench 0.45 m / well 0.80 m under
its water, coping 50 mm thick, tile band to 0.30 m.

Coping UVs: every stone carries u along its course starting just past the photo patch's own joint (model/swatch.py
'coping': a 1.414 m strip with one joint at u 0.29-0.32), alternate stones mirrored, so the patch's joint never shows
inside a stone (COPING_PATCH; the one 1.41 m lid stone carries it 3 cm from its end).

WHITE-MODEL LINES: the white model draws water as a plain opaque sheet, which hid the steps.  The water sheets carry
8 cm strips over the edges of the entry steps, the ledge and the spa's foot well whose NORMAL points straight down:
plain shading draws them as darker lines (sky-lit from below only), while the finished look's water takes its normal
from the ripple field and shows no trace of them (LINE_W, LINE_NORMAL).

SHADOW LIDS: hidden downward-facing sheets under the deck, over the cover housing and inside the end beam make the
pool's walls cast their shadows onto the floor (build(): the water look tests the shadow where the light entered the
water plane, and single upward faces cast nothing)."""
from __future__ import annotations

import math

import numpy as np

from model import plan
from model.kit import Geo, Part, UP

# the deep end needs no material of its own: the viewer's water look (looks/water.js) absorbs light with the real depth
PLASTER, PLASTER_DEEP, MOSAIC, ROLL, BAR = 'pool_plaster', 'pool_plaster', 'spa_mosaic', 'pool_cover_roll', 'pool_cover_bar'
# under the water the mosaic is drawn in the plaster: only the plaster, lights and fittings take the viewer's underwater
# shader (refraction, absorption, the shadow where the light entered the water); a plain mosaic face there rendered dry,
# light and in its unrefracted place (the light dam faces / waterline band of round 3)
UNDER = PLASTER
# the waterline band is the dam's own 2 in mosaic (p22: 5-6 cm joints on the NE and SE walls, light where the sun is on
# it, as on the dam; frame 022700: the end beam's mottled top) -- not a separate 6 in tile
TILE = MOSAIC
MATERIALS = {
    PLASTER: dict(color=(0.42, 0.62, 0.66), roughness=0.9),            # grey-turquoise plaster, treads, benches
    MOSAIC: dict(color=(0.45, 0.43, 0.44), roughness=0.25, metallic=0.2),   # iridescent glass mosaic of the spa dam
    ROLL: dict(color=(0.86, 0.87, 0.88), roughness=0.45),             # the cover's white vinyl web over the beam
    BAR: dict(color=(0.86, 0.87, 0.88), roughness=0.45),              # its white leading-edge bar (p23, p26, 022700)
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
# r6: the shallow end 0.88 (was 1.0) and 0.98 at 0.8 L (was 1.1): p21's riser from the S flight's last tread down to
# the floor (in shade, the floor sunlit) ends 0.80-0.94 under the water at x 10.5-12.0, frame 154700's 0.71-0.84
# (both drawn with Snell's law onto the corrected tread outlines below)
DEPTH = ((0.0, 2.4), (0.30, 2.4), (0.80, 0.98), (1.0, 0.88))     # (fraction of the length from the NW end, water depth)
DEEP_UNTIL = 0.46            # floor strips whose middle lies before this fraction take the darker plaster
SPA, DAM = 2.42, 0.34
SPA_BENCH = dict(sw=0.45, nw=0.45, ne=0.42, se=0.44)      # bench widths; the foot well is what they leave
SPA_BENCH_D, SPA_WELL_D = 0.45, 0.80
SPA_STEP = (0.42, 0.22)      # east-corner step block: (side, depth under the spa water)
SPA_FIT = (0.83, 0.43)       # spacing of the four floor fittings along x, y (frame 022700; p21 shows the NW pair)
# the cover end (NW): the lid stones end at x LID_EDGE over the housing's narrow dark opening (to BEAM[0]); the pool's
# end wall is a beam (x BEAM[0] .. BEAM[1], top BEAM[2]) between it and the water.  The retracted cover's white web spans
# the housing from that opening to its leading-edge BAR (radius r, from y0 to W - y1, its ends on the beam), which runs
# SKEWED to the lid edge -- its axis at x = x0 + skew * y -- with the housing's dark slot `crev` wide along its far side
LID_EDGE, TROUGH_Z = -0.02, -0.19
# r6: the housing's opening 18 mm (was 25) and the slot along the bar 25 mm (was 35): in the top-down frames 021500-022700
# both read as ~1 px lines of contrast 0.65 / 0.8 against the render's 0.94 / 0.9 (out/tmp/r6/pool/xprof.py)
BEAM = (LID_EDGE + 0.018, 0.32, -0.073)
# the bar's ends are DOMES (p26: both tips round); its body from y0 to W - y1, the tips r further: p26 puts the SW tip at
# y -0.02 (under the coping's edge, the body end 0.015 as before), the NE tip at W - 0.055 (p26), W - 0.06 (frame 133400),
# W - 0.04 .. 0.045 (frames 021500 / 022700): r6, y1 0.135 -> 0.09 (round 3's 0.135 came from p26's older camera)
COVER_BAR = dict(x0=0.066, skew=0.0245, r=0.034, y0=0.015, y1=0.09, crev=0.025, end=0.03)
WALL_NW = BEAM[1]
# r6: the 2nd / 3rd treads' nosings lie 1.33 / 1.72 m out from the SW wall (were 1.10 / 1.45): the aerial p29 and the
# top-down frames 021500-022700 show each nosing as a light line ending at 1.30-1.35 / 1.72-1.80 (the top tread's at
# 0.35, as modelled); through the water p21 puts the top AND the foot of the riser below the 2nd tread on one vertical
# at 1.32-1.37 (with depths 0.45 / 0.70: p21 1.32-1.37, frame 154700 1.34), the 3rd tread's nosing at 1.67-1.74; the
# old outlines would put them 0.27-0.33 m deeper than the tabled depths (out/tmp/r6/pool2, dfit / outprof)
STEPS_S = ((1.3, 0.35, 0.20), (2.2, 1.33, 0.45), (2.6, 1.72, 0.70))    # (along the SW wall, out from it, depth)
STEPS_W = ((1.55, 0.30), (1.86, 0.60), (2.17, 0.90))     # treads along the SW wall from the NW wall: (SE edge x, depth)
STEPS_W_OUT = 0.40
LEDGE_N = dict(x0=WALL_NW, x1=1.50, out=0.40, depth=0.45)
# r6: the NE side mirrors the W one -- two treads go on down from the ledge's SE end, as wide as it (STEPS_W's 12 in
# treads, ending at the same 1.86 / 2.17): p22 shows their sunlit SE parts as two separate slabs beyond the ledge, ending
# at x 1.87 / 2.15, their NW parts in the risers' shade (sun from the NW end: 0.10-0.17 / 0.13 m of shade = risers of
# ~0.2-0.25 m), the second lower in the image (deeper); p26 a strip from the ledge's end to ~2.15; p29 a darker block
# x 1.5-2.2; frames 021500 / 022700 a 2-3 px sunlit outer strip at x 1.6-1.9 (the NE wall shades the rest)
# (frame 022700, sun from over the NE wall: the first tread's sunlit outer strip lies on the model's within 1 px, the
# second shows none -- at 0.95 a 1-2 px strip stayed lit: 1.00)
STEPS_N = ((1.86, 0.70), (2.17, 1.00))     # (SE edge x, depth), out LEDGE_N['out']
LIGHTS = ((8.15, 0.63),)     # on the SW wall: (x, depth of its centre under the coping top)
LIGHT_R = (0.145, 0.11)      # its ring and lens radii (p21: 0.28-0.30 m across)
DRAINS = ((2.42, 2.5), (2.42, 3.45))
DRAIN_R = 0.10               # frame 022700 / p29: bright spots ~0.18-0.20 m across
DECK_FITTINGS = ((12.75, 4.98, 0.055),)      # small white round lid on the SE coping beside the spa (p21 ray): x, y, r
SKIMMERS = ((10.72, -0.62), (2.29, 6.60), (4.21, 6.78), (8.69, 6.50))    # deck lids (local x, y)
# skimmer mouths in the NE wall under two of those lids (p22: dark slots 0.44 m wide from the coping to the water at x
# 2.07-2.49 and 8.49-8.92; p23 2.16-2.60); no slot under the lid at x 4.21; the SW wall's face is not seen closely
SKIMMER = dict(x=(2.33, 8.71), w=0.44, bot=-0.21, deep=0.16)
# coping stones: joints along each course (frame 022700 at 39 px / m; the lid stones from p26's rays)
STONE = 1.235
SW_JOINTS = tuple(0.62 + STONE * k for k in range(10))           # local x, from the lid band's edge
NE_JOINTS = tuple(0.05 + 1.24 * k for k in range(11))            # local x; the first closes the north corner stone
LID_JOINTS = (0.87, 2.14, 3.17, 4.58)                            # local y along the NW lid band
LID_END = 0.24                                                   # ... which ends this far short of the NE wall line
SE_STONES = 5
# how far the hidden shadow sheet runs under the deck round the pool (see build()): r6 1.2 -> 2.5 m.  The refracted sun
# ray from the 2.4 m deep floor meets the water plane up to 1.4 m (sun el 48, the 'pool' view) / 1.6-1.8 m (p22, el 42)
# / 2.3 m (el 30, the front / aerial views) outside the wall; past the sheet's edge it found nothing in the shadow map
# and lit the floor (p22: a lit wedge on the deep floor at x 0.35-1.3, y 2.7-3.6 where the photo is in shade).  The sheet
# follows the LOWEST surface zone 'ground' meshes there (`_lid_floor`: the patio less its PAVE_FALL -- up to 0.05 on the
# NW / N side --, any soft surface less ground.DIP, its ease beside paving) by SHADOW_LID_DZ, never above -0.01, but
# stays SHADOW_LID_MIN over the water plane (the shadow map's depth bias, 5.5 cm along the ray: 5.7 cm clears it at any
# sun height); a cell where that leaves the sheet within SHADOW_LID_CLEAR of the surface (or above it) is left out (it
# would shade the ground under it).  r6 fix 2: at plan.ground_z - 0.01 it stood up to 3 mm OVER the lawn north of the
# pool (eased 0.04 down beside the patio) and up to 4 cm over the falling patio (ground lane, frame 134000 pick)
SHADOW_LID, SHADOW_LID_STEP = 2.5, 0.35
SHADOW_LID_DZ, SHADOW_LID_MIN, SHADOW_LID_CLEAR = 0.025, 0.057, 0.005
# the water sheets: the border whose UV carries the distance to the wall (the look's meniscus line), and the WHITE-MODEL
# LINES: LINE_W-wide strips of the sheet along the underwater step / ledge / bench edges whose normal (world) points
# down, so the white model's opaque water shows them as darker lines; the finished look's water takes its normal from
# the ripple field and draws them like the water round them
WATER_EDGE, LINE_W = 0.06, 0.08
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


def _fan(g, mat, pts, toward):
    """A convex planar polygon as a fan of triangles from its FIRST point, which must not lie on a run of collinear
    points: unlike g.poly (earcut drops collinear points) every point stays a corner, so faces meeting along that run
    share its vertices (no T-junction)."""
    for i in range(1, len(pts) - 1):
        _face(g, mat, [pts[0], pts[i], pts[i + 1]], toward)


def _top(g, mat, x0, y0, x1, y1, z):
    _face(g, mat, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], (0, 0, 1))


def _vwall(g, mat, a, b, z0, z1, toward):
    """Vertical rectangle over the plan segment a -> b between heights z0 and z1."""
    if abs(z1 - z0) < 1e-6:
        return
    _face(g, mat, [(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], z1), (a[0], a[1], z1)], toward)


def _band(g, mat, a, b, z0, z1, toward, cuts=(), splits=(), levels=()):
    """Vertical band over the plan segment a -> b between z0 and z1, with rectangular openings cuts = ((s0, s1, zlo,
    zhi), ...) where s is the distance along a -> b: drawn as columns, so an opening may run through the band's edge.
    splits / levels: more column edges (distances along a -> b) / rows (heights), so the band shares its corners with
    the faces round it (an opening's levels split every column)
    (no T-junction: a vertex lying inside another face's edge left 1 px cracks through the shell, round 6)."""
    if z1 - z0 < 1e-6:
        return
    a, b = np.asarray(a, float), np.asarray(b, float)
    ln = np.linalg.norm(b - a)
    d = (b - a) / ln
    ss = sorted(set([0.0, ln] + [min(max(v, 0.0), ln) for c in cuts for v in c[:2]]
                    + [v for v in splits if 1e-6 < v < ln - 1e-6]))
    zz = sorted(set([z0, z1] + [v for v in [v for c in cuts for v in c[2:]] + list(levels) if z0 + 1e-6 < v < z1 - 1e-6]))
    for s0, s1 in zip(ss[:-1], ss[1:]):
        if s1 - s0 < 1e-6:
            continue
        p0, p1 = a + d * s0, a + d * s1
        for q0, q1 in zip(zz[:-1], zz[1:]):          # every column split at every opening's levels: shared corners
            if any(c0 <= s0 + 1e-9 and s1 <= c1 + 1e-9 and lo <= q0 + 1e-9 and q1 <= hi + 1e-9
                   for c0, c1, lo, hi in cuts):
                continue
            _vwall(g, mat, p0, p1, q0, q1, toward)


def _disc(g, mat, c, n, r, seg=14):
    c, n = np.asarray(c, float), np.asarray(n, float)
    u = np.cross(n, UP)
    u = u / np.linalg.norm(u) if np.linalg.norm(u) > 1e-6 else np.array([1.0, 0, 0])
    v = np.cross(n, u)
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    _face(g, mat, [c + r * (math.cos(t) * u + math.sin(t) * v) for t in a], n)


def _capsule(g, mat, a, b, r, n=20, rings=4):
    """A tube from a to b (smooth, no flat caps) closed by a hemispherical dome at each end, the domes' rims shared with
    the tube's end rings (the cover's leading-edge bar: p26 shows both tips round)."""
    g.cylinder(mat, a, b, r, n=n, cap=False)
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    up = UP if abs(d @ UP) < 0.99 else np.array([1.0, 0.0, 0.0])
    side = np.cross(d, up)
    side /= np.linalg.norm(side)
    upv = np.cross(side, d)
    ang = np.linspace(0, 2 * np.pi, n, endpoint=False)               # as Geo.cylinder / prism_smooth lay the section
    rad = np.array([math.cos(t) * side + math.sin(t) * upv for t in ang])
    for c, out in ((a, -d), (b, d)):
        phis = np.linspace(0, np.pi / 2, rings + 1)
        V, N, F = [], [], []
        for k, ph in enumerate(phis[:-1]):
            nr = math.cos(ph) * rad + math.sin(ph) * out
            V += list(c + r * nr)
            N += list(nr)
        V.append(c + r * out)
        N.append(out)
        tip = len(V) - 1
        for k in range(rings):
            for i in range(n):
                j = (i + 1) % n
                p0, p1 = k * n + i, k * n + j
                if k < rings - 1:
                    q0, q1 = (k + 1) * n + i, (k + 1) * n + j
                    F += [[p0, p1, q1], [p0, q1, q0]]
                else:
                    F += [[p0, p1, tip]]
        V, N, F = np.array(V), np.array(N), np.array(F)
        A, B_, C = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
        s_ = np.einsum('ij,ij->i', np.cross(B_ - A, C - A), (A + B_ + C) / 3 - c)
        F = np.where((s_ < 0)[:, None], F[:, ::-1], F)                 # every face outward
        g.mesh(mat).add(V, N, np.zeros((len(V), 2)), F)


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


def _lid_floor(x, y):
    """The lowest surface zone 'ground' meshes at world points near the pool (for the hidden shadow sheet): on the patio
    and the coping plan.ground_z less the patio's PAVE_FALL, elsewhere plan.ground_z less ground.DIP (soft surfaces are
    eased that far down beside paving; a lawn stands LAWN_UP higher still).  If zone 'ground' cannot be read, 0.05
    under plan.ground_z everywhere."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    z = plan.ground_z(x, y)
    try:
        import shapely
        from shapely.geometry import Polygon
        from model.zones import ground as G
        pf = G.PAVE_FALL['site.patio_pool']
        cop = Polygon(plan.aerial_ring(plan.SITE[pf['from']]['poly'], 0.0)).buffer(0)
        pav = Polygon(plan.aerial_ring(G._poly('site.patio_pool'), 0.0)).buffer(0).union(cop)
        pts = shapely.points(x.ravel(), y.ravel())
        d = shapely.distance(cop, pts).reshape(x.shape)
        on = shapely.contains(pav.buffer(-0.02), pts).reshape(x.shape)
        w = G._sstep((y - pf['y'][0]) / (pf['y'][1] - pf['y'][0])) * G._sstep((x - pf['x'][0]) / (pf['x'][1] - pf['x'][0]))
        fall = np.minimum(pf['cap'], pf['k'] * np.maximum(d - pf['d0'], 0.0)) * w
        return np.where(on, z - fall, z - G.DIP)
    except Exception:                                                     # zone 'ground' mid-edit: stay well under it
        return z - 0.05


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
    xk = sorted(set([xw, L, xs] + [p[0] for p in prof if p[0] > xw]
                    + [x + h * SKIMMER['w'] / 2 for x in SKIMMER['x'] for h in (-1, 1)]))
    cuts = []
    for a, b in zip(xk[:-1], xk[1:]):
        n = max(1, int(math.ceil((b - a) / 1.0)))
        cuts += list(np.linspace(a, b, n + 1)[:-1])
    cuts.append(L)
    BK, BKO = 0.03, 0.04                         # the backing sheet: this far under the floor, this far past the walls
    for x0, x1 in zip(cuts[:-1], cuts[1:]):
        mat = PLASTER_DEEP if (x0 + x1) / 2 < DEEP_UNTIL * L else PLASTER
        y1 = ys if x0 >= xs - 1e-9 else W
        # the strip that ends at the spa's NW wall carries the spa's corner (xs, ys) in that edge: the next strip stops
        # at ys, and a corner lying inside this strip's edge (a T-junction) drew a 1 px crack across the floor there (r6)
        mid = [(x1, ys, fz(x1))] if abs(x1 - xs) < 1e-9 and y1 > ys + 1e-9 else []
        _fan(g, mat, [(x0, 0, fz(x0)), (x1, 0, fz(x1))] + mid + [(x1, y1, fz(x1)), (x0, y1, fz(x0))], (0, 0, 1))
        # a hidden backing of the same plaster BK under it and BKO past the walls: whatever seam is left reads as deep
        # plaster through the water instead of the terrain beneath (the viewer lifts and absorbs it like the floor)
        yb0, yb1 = -BKO, y1 + BKO
        _fan(g, mat, [(x0, yb0, fz(x0) - BK), (x1, yb0, fz(x1) - BK)] + [(p[0], p[1] + BKO, p[2] - BK) for p in mid]
             + [(x1, yb1, fz(x1) - BK), (x0, yb1, fz(x0) - BK)], (0, 0, 1))
        for y, nrm, on in ((0.0, (0, 1, 0), True), (W, (0, -1, 0), x0 < xs - 1e-9)):
            if on:
                _face(g, mat, [(x0, y, fz(x0)), (x1, y, fz(x1)), (x1, y, TILE_BOT), (x0, y, TILE_BOT)], nrm)
        if x0 >= xs - 1e-9:                      # the spa's outer wall along the pool (below its mosaic band)
            _face(g, mat, [(x0, ys, fz(x0)), (x1, ys, fz(x1)), (x1, ys, TILE_BOT), (x0, ys, TILE_BOT)], (0, -1, 0))
    _vwall(g, PLASTER_DEEP, (xw, 0), (xw, W), fz(xw), TILE_BOT, (1, 0, 0))          # NW end
    _vwall(g, PLASTER, (L, 0), (L, ys), fz(L), TILE_BOT, (-1, 0, 0))                # SE end
    _vwall(g, PLASTER, (xs, ys), (xs, W), fz(xs), TILE_BOT, (-1, 0, 0))             # spa wall toward the NW
    # column edges of the bands over those walls: the floor strips' corners at TILE_BOT and the NW wall's line
    fcuts = [c for c in cuts if xw - 1e-9 <= c <= L + 1e-9]

    # ---- waterline tile, shadow gap, coping -----------------------------------------------------------------------
    zt = -(COPING_T + GAP)
    sk = SKIMMER
    mouths = [[(x - sk['w'] / 2, W, sk['bot']), (x + sk['w'] / 2, W, sk['bot']), (x + sk['w'] / 2, W, zt - 0.004),
               (x - sk['w'] / 2, W, zt - 0.004)] for x in sk['x']]
    cuts = [(x - sk['w'] / 2 - LID_EDGE, x + sk['w'] / 2 - LID_EDGE, sk['bot'], zt - 0.004) for x in sk['x']]
    edges = {}                                       # column edges (local x) of each long wall's bands
    for side, a, b, nrm, cc, sp in (('sw', (LID_EDGE, 0), (L, 0), (0, 1, 0), (), fcuts),
                                    ('se', (L, 0), (L, ys), (-1, 0, 0), (), ()),   # (+ the dam top's level)
                                    ('ne', (LID_EDGE, W), (xs, W), (0, -1, 0), cuts, [c for c in fcuts if c < xs])):
        sp = [abs(c - LID_EDGE) for c in sp]
        _band(g, TILE, a, b, wl, zt, nrm, cc, sp, (DAM_Z,) if side != 'sw' else ())   # the mosaic over the water ...
        _band(g, UNDER, a, b, TILE_BOT, wl, nrm, cc, sp)                      # ... and under it
        sp = sp + [v for c in cc for v in c[:2]]
        _band(g, 'pool_gap', a, b, zt, -COPING_T, nrm, (), sp)
        edges[side] = sorted(LID_EDGE + v for v in sp)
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
    # the underside of the overhang (seen from low across the water), its wall-side edge through the gap bands' column
    # corners (no T-junction)
    zc, ov = -COPING_T, OVERHANG
    _fan(g, 'pool_gap', [(LID_EDGE, ov, zc), (LID_EDGE, 0.0, zc)] + [(x, 0.0, zc) for x in edges['sw']
                                                                     if LID_EDGE < x < L] + [(L, 0.0, zc), (L, ov, zc)],
         (0, 0, -1))
    _fan(g, 'pool_gap', [(LID_EDGE, W - ov, zc), (LID_EDGE, W, zc)] + [(x, W, zc) for x in edges['ne']
                                                                       if LID_EDGE < x < xs]
         + [(xs, W, zc), (xi, W, zc), (L, W, zc), (L, W - ov, zc)], (0, 0, -1))
    _fan(g, 'pool_gap', [(L - ov, 0.0, zc), (L, 0.0, zc), (L, ys, zc), (L, yi, zc), (L, W, zc), (L - ov, W, zc)],
         (0, 0, -1))

    # ---- automatic cover: the housing's dark opening under the lid edge, the beam between it and the water, the
    # retracted cover's white web on the beam's top and its leading-edge bar, skewed to the lid edge -----------------
    b0, b1, bz = BEAM
    cb = COVER_BAR
    ya, yb = cb['y0'], W - cb['y1']

    def ax(y):
        return cb['x0'] + cb['skew'] * y

    ha, hb = ya + cb['end'], yb - cb['end']                                    # the housing's open length

    def cx(y):                                                                 # its far edge: the bar's + the slot
        return ax(y) + cb['r'] + cb['crev']

    hole = [(b0, ha), (cx(ha), ha), (cx(hb), hb), (b0, hb)]
    _face(g, 'pool_gap', [(LID_EDGE, 0, TROUGH_Z), (b0, 0, TROUGH_Z)] + [(p[0], p[1], TROUGH_Z) for p in hole]
          + [(b0, W, TROUGH_Z), (LID_EDGE, W, TROUGH_Z)], (0, 0, 1))          # the housing: floor and walls
    _vwall(g, 'pool_gap', (LID_EDGE, 0), (LID_EDGE, W), TROUGH_Z, -COPING_T, (1, 0, 0))
    _vwall(g, 'pool_gap', (b0, 0), (b0, ha), TROUGH_Z, bz, (-1, 0, 0))
    _vwall(g, 'pool_gap', (b0, hb), (b0, W), TROUGH_Z, bz, (-1, 0, 0))
    _vwall(g, 'pool_gap', (b0, ha), (cx(ha), ha), TROUGH_Z, bz, (0, 1, 0))
    _vwall(g, 'pool_gap', (b0, hb), (cx(hb), hb), TROUGH_Z, bz, (0, -1, 0))
    _vwall(g, 'pool_gap', (cx(ha), ha), (cx(hb), hb), TROUGH_Z, bz, (-1, cb['skew'], 0))
    _face(g, TILE, [(b0, 0, bz), (b1, 0, bz), (b1, W, bz), (b0, W, bz)] + [(p[0], p[1], bz) for p in hole[::-1]],
          (0, 0, 1))                                                           # the beam's tiled top round it
    _face(g, ROLL, [(b0, ya, bz + 0.001), (ax(ya), ya, bz + 0.001), (ax(yb), yb, bz + 0.001), (b0, yb, bz + 0.001)],
          (0, 0, 1))                                                           # the web over the housing
    _band(g, TILE, (b1, 0), (b1, W), wl, bz, (1, 0, 0), levels=(DAM_Z,))       # the beam's face
    _band(g, UNDER, (b1, 0), (b1, W), TILE_BOT, wl, (1, 0, 0), levels=(SKIMMER['bot'],))
    _capsule(g, BAR, (ax(ya), ya, bz + cb['r']), (ax(yb), yb, bz + cb['r']), cb['r'], n=20)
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
    x0 = e['x1']
    for x1, dep in STEPS_N:                                               # its two treads on down (r6)
        _block(g, PLASTER, x0, W - e['out'], x1, W, wl - dep, fz(0), faces='Xy')
        x0 = x1

    # ---- spa -------------------------------------------------------------------------------------------------------
    # dam top (mosaic, a step below the coping): an L along the two pool sides
    zd = DAM_Z
    # one L-shaped top, a fan from its inner (reflex) corner through the outer face's column corners (no T-junction)
    fx = [c for c in fcuts if xs < c < L]
    _fan(g, MOSAIC, [(xi, yi, zd), (xi, W, zd), (xs, W, zd), (xs, ys, zd)] + [(c, ys, zd) for c in fx]
         + [(L, ys, zd), (L, yi, zd)], (0, 0, 1))
    for a, b, nrm, sp, lv in (((xs, ys), (L, ys), (0, -1, 0), [c - xs for c in fx], ()),
                              ((xs, ys), (xs, W), (-1, 0, 0), (), (SKIMMER['bot'],))):   # outer faces
        _band(g, MOSAIC, a, b, wl, zd, nrm, (), sp)
        _band(g, UNDER, a, b, TILE_BOT, wl, nrm, (), sp, lv)
    for a, b, nrm in (((L, ys), (L, yi), (-1, 0, 0)), ((xs, W), (xi, W), (0, -1, 0))):     # the pool walls' tile over
        _vwall(g, TILE, a, b, zd, zt, nrm)                                               # the dam's two ends (p22)
        _vwall(g, 'pool_gap', a, b, zt, -COPING_T, nrm)
    sw = -SPA_DROP
    zb, zw = sw - SPA_BENCH_D, sw - SPA_WELL_D
    for a, b, nrm, dam in (((xi, yi), (L, yi), (0, 1, 0), True), ((xi, yi), (xi, W), (1, 0, 0), True),
                           ((xi, W), (L, W), (0, -1, 0), False), ((L, yi), (L, W), (-1, 0, 0), False)):
        top = zd if dam else zt
        _band(g, MOSAIC if dam else TILE, a, b, sw, top, nrm, levels=() if dam else (zd,))
        _vwall(g, UNDER, a, b, TILE_BOT, sw, nrm)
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
    for x, dep in LIGHTS:                                                 # niche ring and lens, standing proud
        _disc(g, 'pool_fitting', (x, 0.012, -dep), (0, 1, 0), LIGHT_R[0], seg=18)
        _disc(g, 'pool_light', (x, 0.018, -dep), (0, 1, 0), LIGHT_R[1], seg=18)
    for x, y in DRAINS:                                                   # grate covers ~2 cm proud of the floor
        _disc(g, 'pool_fitting', (x, y, fz(x) + 0.02), (0, 0, 1), DRAIN_R)
    for x, y in SKIMMERS:                                                 # round lids in the deck
        _disc(g, 'skimmer_lid', (x, y, 0.006), (0, 0, 1), 0.14)
        # r6: its joint a 6 mm grey line (frame 022700: a faint ~1 px outline round a deck-toned disc; the 15 mm black
        # ring of round 5 drew every lid as a dark circle)
        _disc(g, 'coping_joint', (x, y, 0.004), (0, 0, 1), 0.146)
    for x, y, r in DECK_FITTINGS:
        _disc(g, 'pool_fitting', (x, y, 0.005), (0, 0, 1), r, seg=10)

    # ---- shadow lids -----------------------------------------------------------------------------------------------
    # The water look decides an underwater point's sun shadow where its light ENTERED the water plane (refraction), and
    # the viewer's shadow map holds back faces only: the deck, the coping, the cover bar and the end beam are seen
    # from their lit side and cast nothing there, so light "entered" through them and the walls' shadows on the floor
    # were hollow (a thin line 0.3-0.7 m from the wall with lit plaster behind it: round 2's aerial render; the
    # photographs show a solid dark band along the sunward walls).  Downward-facing sheets close those bodies for the
    # shadow map: under the deck and the coping, over the housing's opening and inside the beam.  They face down
    # (culled from every view above them, hidden inside their bodies from the water's mirror) and stand more than the
    # shadow map's depth bias (5.5 cm along the ray) above the water plane.  The spa's dam stands only 3.5 cm over
    # the water: no hidden sheet can do the same for it (open issue).
    m_, ov, st = SHADOW_LID, OVERHANG, SHADOW_LID_STEP

    def gl(a, b):                                                         # grid lines from a to b, about st apart
        return list(np.linspace(a, b, max(1, int(math.ceil((b - a) / st))) + 1))

    gx = gl(LID_EDGE - m_, LID_EDGE)[:-1] + gl(LID_EDGE, L - ov)[:-1] + gl(L - ov, L + m_)
    gy = gl(-m_, ov)[:-1] + gl(ov, W - ov)[:-1] + gl(W - ov, W + m_)
    GX, GY = np.meshgrid(gx, gy, indexing='ij')
    VZ = _lid_floor(o[0] + ex[0] * GX + ey[0] * GY, o[1] + ex[1] * GX + ey[1] * GY)
    LZ = np.maximum(np.minimum(-0.01, VZ - SHADOW_LID_DZ), wl + SHADOW_LID_MIN)   # under the ground, over the water
    for i in range(len(gx) - 1):
        for j in range(len(gy) - 1):
            if LID_EDGE < (gx[i] + gx[i + 1]) / 2 < L - ov and ov < (gy[j] + gy[j + 1]) / 2 < W - ov:
                continue                                                  # the pool's own opening
            if (LZ[i:i + 2, j:j + 2] > VZ[i:i + 2, j:j + 2] - SHADOW_LID_CLEAR).any():
                continue
            q = [(gx[a], gy[b], LZ[a, b]) for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            _face(g, 'pool_gap', [q[0], q[1], q[2]], (0, 0, -1))
            _face(g, 'pool_gap', [q[0], q[2], q[3]], (0, 0, -1))
    zs = bz - 0.004                                                       # over the opening and inside the beam
    _face(g, 'pool_gap', [(LID_EDGE, ov, zs), (b1, ov, zs), (b1, W - ov, zs), (LID_EDGE, W - ov, zs)], (0, 0, -1))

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
    x0 = xw + e0
    for x1 in [e['x1']] + [v for v, dep in STEPS_N]:                     # the NE ledge and its treads, the same way
        lines.append(_strip([(x0, W - e['out']), (x1, W - e['out']), (x1, W - e0)], LINE_W))
        x0 = x1 + h + 0.01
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
                cover_bar=[world(ax(ya), ya, bz + cb['r']), world(ax(yb), yb, bz + cb['r'])], cover_bar_r=cb['r'])
    return [Part('pool_shell', shell, group='site', extras=info),
            Part('pool_water', wat, group='site', extras=dict(kind='water', water_z=wl))]


if __name__ == '__main__':
    o, ex, ey, L, W = _frame()
    print('pool: origin %s  ex %s  L %.2f  W %.2f' % (np.round(o, 2), np.round(ex, 3), L, W))
    r = plan.aerial_ring(plan.site('site.pool_water')['poly'], 0.0)
    for name, p, q in zip('WNES', r, [(0, 0), (0, W), (L, W), (L, 0)]):
        print('  corner %s: survey %s  fitted %s' % (name, np.round(p, 2), np.round(o + ex * q[0] + ey * q[1], 2)))
    print('triangles', sum(p.ntri for p in build()))
