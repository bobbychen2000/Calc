"""Zone 'roof_details' of house 2: everything that sits ON the roofs.

Source: survey/roof.json (aerial p29 pixels) + survey/roof_3d.json (every roof plane z = a X + b Y + c).  An aerial
pixel becomes a world point by meeting its camera ray with the plane the survey names ('on'), lifted by the height of
the thing above the shingles -- so panels, vents and skylights land where the aerial shows them whatever the height.

  * solar arrays a1-a6 = 50 panels (6 + 10 + 19 + 5 + 7 + 3): real 0.798 x 1.559 m modules, square to their roof
    plane, in the survey's counts / rows / orientation and centred on the survey's rectangles; each a framed slab
    5 cm over its plane (test: every module corner has the house's roof 5 cm under it, except a2's east end -- see
    the note at ARRAYS);
  * 2 curb skylights, 23 roof vents by kind (box / pipe / dome / turbine / riser), the 2 PV conduits;
  * 2 stacked-stone chimneys with cream metal shrouds: an OPEN-topped box (drip band, sides leaning in to a thin rim)
    with the round flue cap inside, below the rim (p29 looks straight into them).  Rims = the aerial's top frames at
    the heights tools/epi.py gave in p28: north rim ~5.6 m (it stands from the ground at the north wing's wall and
    ends BELOW the two-storey eave), south ~9.1 m (through the east eave of the south block);
  * the satellite dish on the north porch roof beside the north chimney (p28 only: the chimney's shadow hides it in
    the aerial);
  * gutters on every eave edge (cream K-style box under the roof edge) -- round 4: hung on the house zone's BUILT
    fascia (house._planes / swp_pieces / entry_gable: its least-squares planes, the one-storey roofs grown under the
    upper eaves), clipped where another built roof covers or crosses them or a wall stands, level under the low end of
    a sloping eave; downspouts (round 5) only where a photograph shows one (SPOUTS: the front pipe in the inner
    corner left of the front gable, the garage's two north pipes), each tested against the house zone's built
    triangles down to the roof or ground it lands on; shingle caps on ridges and hips (folded light-grey bands, p28),
    a pale metal flashing band round the deck; round 6: the open valleys' light metal flashing (VALLEY_*: a 0.15 m band
    on the built planes along every valley, the brightest lines on the roofs in every roof photo).
"""
import json
import os

import numpy as np

from model import frame, plan, roof_solve
from shapely import contains_xy
from shapely.geometry import Point, Polygon
from shapely.ops import nearest_points

from model.kit import Geo, Part

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SURVEY = {e['id']: e for e in json.load(open(os.path.join(HERE, 'survey', 'roof.json')))['elements']}
ROOF = json.load(open(os.path.join(HERE, 'survey', 'roof_3d.json')))
PLANES = {p['id']: p for p in ROOF['planes']}
AERIAL = 'photos/p29_ddf5dc.jpg'
UP = np.array([0.0, 0.0, 1.0])

MATERIALS = {
    'solar_frame': dict(color=(0.55, 0.56, 0.58), roughness=0.4, metallic=0.8),
    'gutter_cream': dict(color=(0.86, 0.84, 0.78), roughness=0.55),
    # round 5: the front downspout is painted the siding's colour (hero / p01: the pipe reads as the shingle beside it)
    'downspout_grey': dict(color=(0.18, 0.21, 0.26), roughness=0.55),
    # round 4: p28 draws the hip / ridge caps as light-grey bands ~0.2 m wide, well above the field's tone
    'ridge_cap': dict(color=(0.50, 0.50, 0.51), roughness=0.85),
    'deck_flashing': dict(color=(0.62, 0.63, 0.64), roughness=0.45, metallic=0.5),
    'dish_white': dict(color=(0.80, 0.80, 0.78), roughness=0.5),
    'vent_metal': dict(color=(0.20, 0.20, 0.21), roughness=0.6, metallic=0.4),
    'vent_white': dict(color=(0.82, 0.82, 0.80), roughness=0.5),
    'chimney_shroud': dict(color=(0.37, 0.37, 0.36), roughness=0.45, metallic=0.5),   # p28 / 154700 sunlit: ~2.5x the shingle
    'conduit': dict(color=(0.42, 0.43, 0.44), roughness=0.5, metallic=0.6),
    # round 6: the open valleys' light metal flashing -- the brightest lines on every roof photo (p29 peak ~240 against
    # shingles 130-160)
    'valley_metal': dict(color=(0.66, 0.71, 0.78), roughness=0.5, metallic=0.1),     # cool: p29's valleys B - R +8
}

PANEL_LIFT = 0.05          # panel underside above the shingles
PANEL_T = 0.04
MODULE = (0.798, 1.559)    # m: the SunPower 225 W module (the surveyed rectangles read ~10 % large: blooming)
MODULE_JOINT = 0.02        # m between neighbouring modules
ROW_JOINT = {'a1': 0.09, 'a2': 0.09}   # the two garage-side arrays stand apart on their rails (p29: pale strips)
FILL_MAX = 1.08            # a block's modules fill its rectangle, each between MODULE and FILL_MAX x MODULE
# survey rectangles (p29 px: x0, y0, x1, y1) -> (n along image x, n along image y) modules: they give each block's
# centre, extent, counts and orientation (round 4: every block on its own rectangle -- p29 measures a3's columns
# 642-696 / 696-750 / 752-781 and a4's rows on the arrays exactly as surveyed, while round 3's real-size blocks
# re-centred as one array put a3's east column 5-7 px west and a4 3-5 px north of them), square to the roof plane
# a2's east end (2 modules of the north row, 1 of the south row) runs in under the two-storey eave, as p29 / p28 show;
# the house zone's cw_n mesh stops at the aerial's visible edge there, 0.3-1.3 m short of these modules.
ARRAYS = {
    'a1': ('g_n', [((348, 304, 507, 355), 5, 1), ((390, 357, 453, 384), 1, 1)]),
    'a2': ('cw_n', [((523, 368, 681, 418), 5, 1), ((485, 420, 642, 472), 5, 1)]),
    'a3': ('cc_w', [((643, 517, 693, 744), 1, 7), ((695, 512, 749, 775), 1, 8), ((751, 548, 782, 804), 1, 4)]),
    'a4': ('bg_n', [((943, 568, 1073, 621), 4, 1), ((1012, 540, 1076, 567), 1, 1)]),
    'a5': ('e', [((848, 715, 912, 845), 1, 4), ((915, 750, 977, 845), 1, 3)]),
}
A6 = ('ne', [(952, 899), (995, 857), (1063, 923), (1019, 965)], 3)       # quad, 3 modules along its long side

# chimneys (round 3): a stone stack under a metal cap -- a light collar band with louvre slits on the stone's top, a
# dark drip skirt wider than the stack, steep hip faces up to a rounded shoulder and a thin top rim round an OPEN top
# (p29 looks into both: a recessed deck with the round flue cap inside).  Offsets are metres outside the stack's faces.
#   south (on the south wing's east wall): the stack's four vertical edges as plan lines from p18, frame 154700, frame
#     158300 and p28 (least squares, 0.03-0.14 m): x -8.95 .. -7.98, y -18.89 .. -18.05 (0.97 x 0.84); its east face
#     0.33 m proud of the upper wall (x -8.31), the same face below the two-storey eave (p28 / 158300: one straight edge)
#     down to the porch roof ep (p18 / p28: the stone stops on that roof, 4.24 / 4.28); heights on the known corners:
#     stone top 7.97 / 8.12 (p18 / 154700), skirt bottom 8.19 / 8.10 / 8.19, rim 8.89 / 8.91 (p18 / 154700); the skirt
#     0.15 m out (p28 / 154700 / 158300: 3-6 px past the stone), the rim ~0.09 m inside the stack (p18 / 158300)
#   north (at the north wing's wall, from the ground): the rim from p29 (714-742.5 x 291-320, its outer square), its
#     height 5.72 from the rim corners in p28 + frame 158300 (5.80 / 5.61; round 2's 5.60 read ~5 px low in p28), the
#     stack 0.085 m outside the rim (p28: 0.93 x 0.97 against the rim's 0.76 x 0.79); below the porch eaves it fills the
#     gap to the ground wall's corner at x -18.5 (p28: the stone 7 px wider there); its skirt 0.09 m out (p28 / p29:
#     the 0.13 of the first rebuild stood 3-5 px past the cap's edge on one side)
#   the round flue caps in the open tops, from p29: 0.36 m across (south), 0.45 m (north)
#   the cap's shape from p18 (8x crop, the overlay of this builder on it): a bell-cast hip -- steeper under the top
#   edge, flaring out to the eave -- on a dark eave band with two bright vents a face (p18: specks 0.15 m wide), right
#   over the light collar on the stone; the top ~0.04 m inside the stack (its silhouette 0.73 of the eave's), the eave
#   0.11 m out; heights on p18's corners: stone top 8.02, collar 8.17, eave band to 8.25, top 8.87 (frame 154700 reads
#   the eave ~0.1 m higher); north from p28 (8x): stone top 5.14, collar 5.25, eave band to 5.31, top 5.72
CHIMNEYS = {
    'chimney_s': dict(stack=(-8.95, -7.98, -18.89, -18.05), foot=('ep', -0.18), z_stone=8.02,
                      collar=(8.17, 0.025), eave=(0.11, 0.08), top=(8.87, -0.04), flue_r=0.18),
    'chimney_n': dict(rim_px=(714.2, 290.8, 742.5, 320.0), stack_out=0.085, foot=('ground', -0.30), z_stone=5.19,
                      base=(-18.50, 3.45), collar=(5.30, 0.025), eave=(0.09, 0.06), top=(5.77, -0.05), flue_r=0.22,
                      flue=('deck_flashing', 0.13, 0.075)),
}
# round 5 (north): the cap's skirt and the stone's top 0.05 m higher (z_stone 5.14 -> 5.19, collar 5.25 -> 5.30): the
# orbit frames 157500 / 158300 / 160500 put the skirt's foot 1.5-2.5 px (~19 px/m) above the model's, p28 within 1 px
# (25 px/m) -- 0.05 m splits them (the checker: 2-3 px low in 158300); the rim (5.77) stays on all four
# round 4 (north): the checker's p28 pair reads the top 0.05 m higher and its rim 0.04-0.05 inside the stack (not
# 0.085), the flue cap grey under the rim (p28: no white puck; p29's white disc is that metal cap in the sun) --
# flue = (material, its cap's foot / top under the rim); the south chimney keeps round 3's white cap 0.10 / 0.035 down
CAP_FLARE = 1.5      # the cap's hip profile: out(t) = top + (eave - top) (1 - t)^CAP_FLARE, t 0 at the eave .. 1 at the top
# large skylight: its four outer corners re-read in p29 (the survey's first edge was 14 deg off the shingle courses)
SKYLIGHT_BCN = [(898.7, 1102.0), (918.7, 1086.0), (953.3, 1122.0), (934.7, 1140.7)]
# small skylight on bc_e (round 5): the survey's p29 box made its curb 0.74 m up the slope; p28 reads 0.59 (its outline,
# shadow line included: 0.80 of the model's projected up-slope edges, 1.08 across), p29's white frame 0.67 x 0.66 m
# (1011-1037 x 1189-1214 px against the box's 1012-1040 x 1185-1213), the checker 0.92 in frame 158300; its downslope
# (east) edge sits on the model's in 158300 (753.2, 190.9) - (765.0, 195.1) within 1 px -- so the curb is cut back
# SKYLIGHT_BCE_TRIM off its UP-SLOPE end, its east edge and its width kept
SKYLIGHT_BCE_TRIM = 0.10
# satellite dish (round 3): the disc's centre triangulated from p28 (1796, 1254) and the orbit frames 157500 (1260, 316),
# 158300 (1241, 322), 160500 (1196, 337) -- 0.4-1.9 px -- at (-16.46, 6.15, 4.84): 0.4 m north of the upper wall's NW
# corner, ~1.0 m over the north porch roof ncp_n (round 2 had stood it on that roof from p28 alone, 0.3 m low).  A pale
# J-mast from that roof up behind the disc (p28: a light pole under it, ~0.7 m to the roof); the aerial cannot see it
# (the two-storey eave hides it; the white disc in p29's north chimney is that chimney's round flue cap).
DISH = dict(plane='ncp_n', ctr=(-16.46, 6.15, 4.84), r=0.24, aim=(0.85, 0.15, 0.50))
# (aim: p28 from the NE looks almost square into the disc: a broad ellipse, ~0.47 m across)
# the tall flue on plane e (survey: its cap's pixel in p29): its cap triangulated from p28 (1499, 1100), frames 158300
# (1007, 180) / 130000 (516, 139) and p29 (812, 781) at (-14.43, -5.63, 9.02) (2-10 px), 0.76-0.79 m over the roof
# (round 2's 0.96 m mast read 8-13 px tall in p28 / 130000)
TALL_FLUE = (0.78,)
# round 4: two vents placed by their tops, triangulated through the registered cameras (tools/cams.triangulate):
#   vent_07, the turbine on e: p21 (1517, 638), frames 130000 (824, 193) / 137200 (1077, 98), p28 (1621, 1207) ->
#     (-11.15, 1.52, 7.42), 1.3-3.7 px: 0.57 m over e (round 3: 0.34, its foot 0.1 m east).  Frame 137200 sees it
#     against the sky: a light flared base, a short dark neck, a dark ribbed drum ~0.27 m across under a 0.31 m
#     mid-grey cap (p28 / p29: its top light in the sun)
#   vent_15, the pipe on bc_e: p18 (778, 622), frame 158300 (760.3, 171.0), p28 (1197.3, 1094.5) -> (-10.12, -17.28,
#     7.74), 0.7-2.2 px: 0.15 m SOUTH of round 3's (p18 read it 6 px east), 0.27 m over the roof (round 3: 0.36)
#   vent_23, the 'round dome' the survey saw on PB's SE hip (p29: a light disc with a shadow down to the eave), is a
#     capped STACK (round 5: the camera lane's 'dark mast with a whitish cap' near the SE hip in frame 15000): a dark
#     pipe under a rain cap, its top lit (p29 / 15000), ~0.65 m over the hip -- the tallest
#     thing on that roof (frame 158300: ~10 px against vent_17's ~6 px).  Its top from frames 137200 (251.8, 283.6) /
#     158300 (635.3, 292.2) / 15000 (1027.5, 533.0), p28 (1029.4, 1246.0), p29 (1361.7, 1217.9): (-0.46, -17.55..-17.68,
#     4.46-4.53), 1.4-5.4 px (p18's stale camera draws the same pipe 34 px = 0.69 m tall at 27 m).  Its body reads
#     ~0.20 m across in 137200 (7.8 px at ~37 px/m) and its cap ~0.24 m in p28 (5.6 px at ~24 px/m): a near-straight
#     capped column, not a mushroom
#   vent_06, the pipe on e behind the north wing's ridge (round 5): its top from frames 137200 (1139.0, 101.4) / 136000
#     (1153.4, 101.6) / 130000 (849.4, 198.9) / 158300 (1142, 280.5), p28 (1654.3, 1208.3), p21 (1556.8, 646.4) ->
#     (-12.14, 2.42, 7.40), 0.8-5 px: 0.15 m over the built roof (round 4's survey pipe stood 0.36: 0.2 m too tall).
#     It reads ~2.7 px across a ~14 px pipe in 137200 against the sky: ~5 cm, r 0.03 (PIPE_R).  The photos' pipe is
#     0.27 m long -- its foot (frame 130000 against the roof, p28) at 7.13, 0.13 m under the built plane e there
VENT_TOP = {'roof.vent_07': (-11.154, 1.523, 7.42), 'roof.vent_15': (-10.116, -17.280, 7.739),
            'roof.vent_23': (-0.47, -17.62, 4.49), 'roof.vent_06': (-12.14, 2.42, 7.40)}
VENT_KIND = {'roof.vent_23': 'stack'}          # the survey's description is wrong (see above)
PIPE_R = {'roof.vent_06': 0.03}                # m: a pipe's radius where measured (else 0.04) -- its flashing 3.5 r
# round 6: vent_21 (the white-capped pipe on nc_n NW of box vent vent_04) is a SHORT pipe: frame 137200 looks up at the
# north wing's eave and shows only sky over it where the default 0.36 m pipe + 0.07 m cap stood ~10 px up (its top must
# stay under the eave's sight line: <= 0.27 m over the roof); 158300's dark stroke (foot (1201, 312), top (1205.5,
# 303.5)) and p28's (top ~(1728, 1228)) fit 0.27 m within 1-3 px.  VENT_LEN = the pipe's length under its cap; the
# aerial pixel is read as the cap's top (pipe + 0.07 m)
VENT_LEN = {'roof.vent_21': 0.20}
# round 5: p18 (the sharpest view, from the SE) reads the stack 7.3 px across its body and 11.4 px across its cap
# against 30.7 px from the flashing to the top (0.66 m), ~1.5 px of that blur: body 0.125 m (r 0.063), cap 0.21 m
# (r 0.10); round 4's 0.20 m body came from 137200's / p28's 6-8 px blurs at 25-37 px/m (the checker: too fat)
STACK = dict(r=0.063, cap_r=0.10, cap_h=0.07)    # m: the capped stack's pipe radius, rain cap radius and depth
GUTTER_KINDS = ('eave', 'eave_over_lower_roof', 'eave_end')
GUTTER = [(0.0, -0.035), (0.0, -0.145), (0.075, -0.145), (0.115, -0.10), (0.115, -0.06), (0.13, -0.035)]
# downspouts (round 5): ONLY the ones a photograph shows, plus one typical pipe where no camera sees the wall -- round
# 4's rule (a pipe at the end of every long eave run that has a wall 0.25-1.0 m behind it) drew pipes on walls the
# photos show plain (the PB south wall in p18, beside the north chimney in p28 / 158300) and one through the west
# porch's ceiling and floor.  Each entry: the pipe's plan point on the wall face (snapped to the house zone's wall,
# SPOUT_OFF out of it), the outlet's plan point (snapped to the nearest gutter run), its material, the evidence.  The
# path: a stub down from the gutter's bottom, an elbow back to the wall (SPOUT_ELBOW drop per m), the pipe straight
# down to the FIRST house surface under it (house.build()'s triangles, vertical cast) -- the ground, or a lower roof
# (a shoe on it) -- and the entry is left out, with a message, if that surface is anything else (a ceiling, a floor)
# or the elbow crosses the house.
#   front: the rectangular pipe in the acute inner corner left of the front gable, painted the siding's colour (hero
#     (756, 389) outlet / (763-770, 455-757) pipe, p01 (1128, 716) / (1133-1139, 745-880); the outlet's two rays meet
#     the gutter's height at (-17.42, -14.26), 2-5 px, on the short corner run's east half): it drains the upper eave's
#     corner gutter onto the lower porch roof; hero / p01 rays through the pipe meet the upper wall y -13.49 at x -16.70
#     / -16.75 (both cameras look along the elbow, NE: it runs ~1 m back from the gutter's corner to the wall); the
#     vertical starts at hero y 455 / p01 y 745, which the pipe's ray meets 0.05-0.10 m under the gutter's bottom: the
#     elbow runs back under the soffit nearly level, just under the built fascia's bottom (6.24: 'stub' 0.15 /
#     'elbow' 0.02 m per m over SPOUT_STUB / SPOUT_ELBOW; at 0.45 m / m it started 80 px low in hero, at a 0.05 m stub
#     it ran through the fascia)
#   garage_nw / garage_ne: p28 (1961, 1227-1247) / (1899-1904, 1255-1304) and the orbit frames 157500-160500 -- light
#     verticals 0.9 m in from the garage's north eave ends (white, as the gutters)
#   (not built: a typical pipe at the garage's SW corner -- frame 15000 is the only camera that sees that wall, through
#   trees and the video's title, and shows none; the garage's west gutter keeps no outlet until a view shows one)
# 'onto': the built roof the photo shows the pipe landing on, where the house zone does not (yet) carry it under the
# pipe: the front pipe's foot lies 0.19 m outside the porch roof sp as built -- the house zone leaves a triangular hole
# (1.1 m wide at y -13.6, closing at y -14.3) in the acute corner between the upper wall and the front gable's NW wall,
# the porch ceiling (3.37) under it -- so the pipe stops on sp's plane carried on (<= SPOUT_ONTO m beyond its edge)
SPOUTS = [
    dict(name='front', at=(-16.72, -13.49), outlet=(-17.42, -14.30), mat='downspout_grey', onto='sp', stub=0.15,
         elbow=0.02),
    dict(name='garage_nw', at=(-30.04, 7.74), outlet=(-30.04, 8.22), mat='gutter_cream'),
    dict(name='garage_ne', at=(-23.30, 7.71), outlet=(-23.30, 8.19), mat='gutter_cream'),
    dict(name='core_ne', at=(-10.95, 5.50), outlet=(-10.36, 5.40), mat='downspout_grey', stub=0.15, elbow=0.02),
]
# round 6 (core_ne): p21 shows a grey pipe from the east end of plane e's two-storey gutter over the north-east corner --
# the outlet under the gutter at (1752, 686-695), the pipe down the upper storey's east wall (x -10.95) at (1738-1745,
# 695-760) until the trees hide it; the outlet's ray meets the eave line at y 5.38, the pipe's the wall 0.045 m out at
# x -10.90.  The elbow runs back under the soffit nearly level (p21: the vertical starts ~0.1 m under the gutter, as the
# front pipe); it lands on the east porch roof ncp_e.  The pipe stands at y 5.50, 0.1 m north of the photo's: the house
# zone's window casing below the eave reaches y 5.44 (p21: the photo's casing ends ~13 px = ~0.23 m further south,
# reported to the house lane) and the pipe has to clear it
SPOUT_OFF = 0.045          # m: the pipe's centre in front of the wall face (an 80 x 60 mm rectangular pipe)
SPOUT_SEC = [(-0.04, -0.03), (0.04, -0.03), (0.04, 0.03), (-0.04, 0.03)]
SPOUT_STUB = 0.10          # m: the outlet's drop below the gutter's bottom before the elbow turns back to the wall
SPOUT_ELBOW = 0.45         # m of drop per m of the elbow's run (hero: ~0.45 m down over the ~1 m back to the wall)
SPOUT_ONTO = 0.35          # m: how far beyond a built roof's edge a SPOUTS 'onto' plane is carried on under the pipe
# gutters on the BUILT fascia (round 4)
GUTTER_TOP = 0.035         # m: the gutter's top under the built roof edge (GUTTER's top row)
LEVEL_SLOPE, LEVEL_DZ = 3.0, 0.06    # an eave edge steeper than 3 deg rising > 0.06 m: a level gutter at its low end,
LEVEL_RISE = 0.15          # ... as far as the edge rises 0.15 m over it (the gutter still on the 0.22 m fascia)
RAKE_SLOPE = 15.0          # deg: a built edge this steep is a rake (the entry gable's foot): no gutter
COVER_DZ = (-0.13, 0.60)   # another built roof this far over the gutter's top (below it: through its box) covers it
MIN_RUN = 0.60             # m: a gutter run this short is left out unless it turns a corner with another run
JOIN = 0.15                # m: run ends this close meet at a corner (both run on 0.07 m to close it)
# ridge / hip caps (round 4: p28 shows light-grey bands, round 3's 6 cm trapezoid read as a thin dark line): folded
# cap shingles CAP_W either side of the edge line, CAP_T thick over the two planes, crowned CAP_CROWN more on the line
CAP_W, CAP_T, CAP_CROWN = 0.11, 0.022, 0.010
# open valleys (round 6): every roof photo draws the valleys as the brightest lines on the roofs -- near-white bands
# ~5 px = 0.13-0.15 m wide in p29 (37.6 px/m).  Line-brightness test (photo grey on the line minus the shingles 8-10 px
# beside it; out/tmp/r6/roof_details/vtest.py): p29 +30..+118 on the valleys (g_s/gb_e +118, cw_s/ge_s +114, cw_n/ge_n
# +102, nc_w/pa +102, fg_se/swf_b +102, fg_nw/swf_a +99, e/ne +96, wg_n/ww_wn +94, cc_w/ww_n +88, g_s/gb_w +80,
# bc_s/bcb_e +78, bc_w/swf_b +64, swf_a/ww_s +57, bc_n/se +56, bc_s/bcb_w +57, sp/swp +52, wg_s/ww_ws +41, e/bg_n +32,
# ep/pb_s +30) against -19..+26 on the hips / ridges; e/bg_s reads -4 in p29 (in shade) but +97 in p28.  So every
# valley carries one: a flat metal band VALLEY_W either side of the valley line on the BUILT planes (house._planes:
# centred on their intersection), VALLEY_LIFT over the shingles (a strip 3 mm proud z-fights from the named views'
# 40-90 m with the viewer's 0.1 m near plane), cut at the eaves and where another built roof buries it.  The roof_3d
# 'hip' ww_s / swf_a is geometrically a shallow valley (both planes rise from it): a valley band, no cap.
VALLEY_W = 0.075           # m either side of the valley line (a 0.15 m band)
VALLEY_LIFT = 0.010        # m: the band's top over the built roof surface (its edges run down 4 mm under it)
VALLEY_MIN = 0.30          # m: shorter valley edges are left out
# the share of a valley (from its low end) that is flashed where the photos show less than all of it: ep / pb_s is white
# only over its lower 0.40 in p29 ((1143, 1225) - (1178, 1255)) and in p28 ((1090-1132, ~1200)), a dark line above
VALLEY_SPAN = {frozenset(('ep', 'pb_s')): 0.42}
VALLEY_TOP_TRIM = 0.10     # m off a valley's high end: there a third plane (hip / ridge) cuts the two planes lower, and
#                            the band's tip stood 4-7 cm over it (it ends under the ridge caps on the roofs anyway)


# ---------------------------------------------------------------------------------------------------------------
def _cam():
    return frame.world_cams()[AERIAL]


def on_plane(pid, uv, lift=0.0):
    """World points where the aerial rays of pixels uv meet plane pid lifted by `lift` along its normal.  The rays are
    roof_solve's: for a two-storey plane corrected for the aerial's shear with height (AERIAL_SHIFT), as the solve
    placed that plane's own vertices -- so a panel / vent keeps its place on the roof the survey drew it on."""
    a, b, c = PLANES[pid]['plane']
    c = c + lift * np.sqrt(1 + a * a + b * b)
    uv = np.atleast_2d(np.asarray(uv, float))
    o, d = roof_solve.aerial_rays(uv, cam=_cam(), storey=PLANES[pid]['storey'])
    t = (a * o[:, 0] + b * o[:, 1] + c - o[:, 2]) / (d[:, 2] - a * d[:, 0] - b * d[:, 1])
    return o + t[:, None] * d


def plane_frame(pid):
    """(normal, along-eave unit, up-slope unit) of a plane."""
    a, b, _ = PLANES[pid]['plane']
    n = np.array([-a, -b, 1.0])
    n /= np.linalg.norm(n)
    g = np.array([a, b, 0.0])
    if np.linalg.norm(g) < 1e-6:
        return n, np.array([1.0, 0, 0]), np.array([0, 1.0, 0])
    ex = np.cross(n, g)
    ex /= np.linalg.norm(ex)
    ey = np.cross(n, ex)
    return n, ex, ey if ey[2] > 0 else -ey


def _slab(geo, corners, n, t, mat, mat_top=None, inset=0.0):
    """A thin slab over a planar quad (corners counter-clockwise seen from above), thickness t along n."""
    q = np.asarray(corners, float)
    if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), n) < 0:
        q = q[::-1]
    top = q + n * t
    for i in range(4):
        j = (i + 1) % 4
        geo.poly(mat, [q[i], q[j], top[j], top[i]])
    if mat_top and inset:
        c = top.mean(0)
        inn = np.array([p + (c - p) / np.linalg.norm(c - p) * inset * 1.414 for p in top])
        geo.poly(mat, top, holes=[inn])                          # the frame is a ring: nothing lies under the glass
        geo.poly(mat_top, inn)
    else:
        geo.poly(mat_top or mat, top)


def _block(pid, O, ex, ey, px, n_img, joint=MODULE_JOINT):
    """A survey rectangle (aerial px corners) as a block of whole modules in the plane frame (s along the eave, t up
    the slope): its own corners ray-cast onto the plane (on_plane: with AERIAL_SHIFT on a two-storey plane), its centre
    their mean, its extent the midlines' (the mean of the two far minus the two near corners per axis), the module
    counts along s / t, and the modules filling it: each (extent - joints) / count, kept between the real MODULE and
    FILL_MAX x it."""
    q = on_plane(pid, px, 0.0)
    st = np.c_[(q - O) @ ex, (q - O) @ ey]
    srt = np.sort(st, 0)
    ext = srt[2:].mean(0) - srt[:2].mean(0)
    u = q[1] - q[0]
    cnt = np.array(n_img if abs(u @ ex) >= abs(u @ ey) else n_img[::-1])
    pitch = ext / cnt
    mod0 = np.array(MODULE if pitch[0] <= pitch[1] else MODULE[::-1])
    mod = np.clip((ext - (cnt - 1) * joint) / cnt, mod0, mod0 * FILL_MAX)
    return dict(c=st.mean(0), ext=ext, cnt=cnt, mod=mod, joint=joint, size=cnt * mod + (cnt - 1) * joint)


def _layout(blocks):
    """Centres of an array's blocks: each on its own surveyed rectangle; where the module sizes make two blocks overlap
    (or stand closer than a joint) they are pushed apart, half each, along the axis they are stacked on."""
    C = [b['c'].copy() for b in blocks]
    for _ in range(4):
        for i in range(len(blocks)):
            for j in range(i):
                bi, bj = blocks[i], blocks[j]
                d = C[i] - C[j]
                over = (bi['size'] + bj['size']) / 2 + min(bi['joint'], bj['joint']) - np.abs(d)
                if (over > 1e-4).all():
                    k = int(np.argmin(over))
                    sh = 0.5 * over[k] * (1.0 if d[k] >= 0 else -1.0)
                    C[i][k] += sh
                    C[j][k] -= sh
    return C


def solar_modules():
    """Every module: (array id, plane id, its 4 corners on the plane surface, counter-clockwise from above)."""
    out, rails = [], []
    arrays = [(aid, pid, [([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], (nu, nv)) for (x0, y0, x1, y1), nu, nv in rects])
              for aid, (pid, rects) in ARRAYS.items()]
    pid, poly, k = A6
    arrays.append(('a6', pid, [([poly[1], poly[2], poly[3], poly[0]], (k, 1))]))
    for aid, pid, rects in arrays:
        n, ex, ey = plane_frame(pid)
        O = on_plane(pid, rects[0][0][0], 0.0)[0]
        blocks = [_block(pid, O, ex, ey, px, cnt, ROW_JOINT.get(aid, MODULE_JOINT)) for px, cnt in rects]
        for b, c in zip(blocks, _layout(blocks)):
            lo = c - b['size'] / 2
            P = lambda s, t: O + ex * s + ey * t                                               # noqa: E731
            for i in range(b['cnt'][0]):
                for j in range(b['cnt'][1]):
                    s0 = lo[0] + i * (b['mod'][0] + b['joint'])
                    t0 = lo[1] + j * (b['mod'][1] + b['joint'])
                    s1, t1 = s0 + b['mod'][0], t0 + b['mod'][1]
                    out.append((aid, pid, np.array([P(s0, t0), P(s1, t0), P(s1, t1), P(s0, t1)])))
            k = int(np.argmax(b['size']))                         # two rails under each block, along its longer side
            for f in (0.25, 0.75):
                e = [lo.copy(), lo.copy()]
                e[0][1 - k] = e[1][1 - k] = lo[1 - k] + b['size'][1 - k] * f
                e[1][k] += b['size'][k]
                rails.append((pid, P(*e[0]), P(*e[1])))
    return out, rails


def solar(geo):
    count = {}
    mods, rails = solar_modules()
    for aid, pid, q in mods:
        n = plane_frame(pid)[0]
        _slab(geo, q + n * PANEL_LIFT, n, PANEL_T, 'solar_frame', 'solar', inset=0.02)
        count[aid] = count.get(aid, 0) + 1
    for pid, a0, a1 in rails:
        n = plane_frame(pid)[0]
        geo.prism('solar_frame', [(-0.02, -0.025), (0.02, -0.025), (0.02, 0.025), (-0.02, 0.025)],
                  a0 + n * PANEL_LIFT * 0.5, a1 + n * PANEL_LIFT * 0.5, up=n, cap=False)
    return count


def skylights(geo):
    x0, y0, x1, y1 = SURVEY['roof.skylight_bce']['bbox']
    for pid, px in (('bc_n', SKYLIGHT_BCN), ('bc_e', [(x0, y0), (x1, y0), (x1, y1), (x0, y1)])):
        n, ex, ey = plane_frame(pid)
        q = on_plane(pid, px, 0.0)
        # a rectangle square to the plane (along the courses / up the slope) about the surveyed centre, its long and
        # short sides the surveyed quad's mean edge lengths
        c = q.mean(0)
        l1 = 0.5 * (np.linalg.norm(q[1] - q[0]) + np.linalg.norm(q[2] - q[3]))
        l2 = 0.5 * (np.linalg.norm(q[2] - q[1]) + np.linalg.norm(q[3] - q[0]))
        d_long = (q[1] - q[0]) if l1 >= l2 else (q[2] - q[1])
        e_u, e_v = (ex, ey) if abs(d_long @ ex) >= abs(d_long @ ey) else (ey, ex)
        hu, hv = 0.5 * max(l1, l2), 0.5 * min(l1, l2)
        if pid == 'bc_e':                                        # cut back off its up-slope end (SKYLIGHT_BCE_TRIM)
            if abs(e_v @ UP) > abs(e_u @ UP):                    # the up-slope axis is e_v: trim along it instead
                e_u, e_v, hu, hv = e_v, e_u, hv, hu
            s = 1.0 if e_u @ UP > 0 else -1.0
            c = c - e_u * s * 0.5 * SKYLIGHT_BCE_TRIM
            hu -= 0.5 * SKYLIGHT_BCE_TRIM
        r = [c - e_u * hu - e_v * hv, c + e_u * hu - e_v * hv, c + e_u * hu + e_v * hv, c - e_u * hu + e_v * hv]
        _slab(geo, [p - n * 0.02 for p in r], n, 0.16, 'trim_white', 'skylight_glass', inset=0.05)


def _vent_kind(desc):
    d = desc.lower()
    if 'conduit' in d:
        return 'riser'
    if 'turbine' in d or 'white dome' in d:
        return 'turbine'
    if 'dome' in d or 'round' in d:
        return 'dome'
    if 'tall pipe' in d:
        return 'tall'
    if 'pipe' in d:
        return 'pipe_white' if 'white cap' in d else 'pipe'
    return 'box'


def vents(geo):
    kinds = {}
    for eid, e in SURVEY.items():
        if e['type'] != 'roof_vent':
            continue
        pid = e['attrs']['on'].split('/')[0].strip().replace('roof.', '')
        k = VENT_KIND.get(eid) or _vent_kind(e['desc'])
        kinds[k] = kinds.get(k, 0) + 1
        n, ex, ey = plane_frame(pid)
        a, b, c = PLANES[pid]['plane']
        H = None
        if eid in VENT_TOP:                                      # its top triangulated: straight down to the roof
            top = np.asarray(VENT_TOP[eid], float)
            # on a hip ('pb_e / pb_s hip') the roof is the lower of the two planes there
            zs = [PLANES[q.strip().replace('roof.', '').split()[0]]['plane'] for q in e['attrs']['on'].split('/')]
            p = np.array([top[0], top[1], min(A * top[0] + B * top[1] + Cc for A, B, Cc in zs)])
            H = float(top[2] - p[2])
        else:
            # the pixel shows the vent's top h above its foot: the ray's point h above the plane, straight down to
            # the roof (round 2 stepped back along the roof's normal: the tall flue's top then stood 0.3 m off its ray)
            h = {'box': 0.07, 'dome': 0.08, 'turbine': 0.15, 'tall': TALL_FLUE[0], 'riser': 0.12}.get(k, 0.18)
            if eid in VENT_LEN:
                h = VENT_LEN[eid] + (0.07 if k == 'pipe_white' else 0.0)
            p = on_plane(pid, e['point'], h / np.sqrt(1 + a * a + b * b))[0] - UP * h
        if k == 'box':                                           # low slant-back box vent
            geo.obox('vent_metal', p, ex, ey, n, (-0.15, -0.15, -0.01), (0.15, 0.15, 0.02))       # ~0.30 m square in p29
            geo.obox('vent_metal', p, ex, ey, n, (-0.11, -0.10, 0.02), (0.11, 0.11, 0.12))
        elif k == 'tall':                                        # the capped flue beside the ridge
            H = TALL_FLUE[0]
            geo.obox('vent_metal', p, ex, ey, n, (-0.20, -0.20, -0.01), (0.20, 0.20, 0.015))
            geo.cylinder('vent_metal', p - UP * 0.05, p + UP * (H - 0.15), 0.075, n=10)
            geo.cylinder('vent_metal', p + UP * (H - 0.15), p + UP * (H - 0.11), 0.11, n=10)
            geo.cylinder('vent_metal', p + UP * (H - 0.11), p + UP * (H - 0.03), 0.095, n=10)
            geo.cylinder('vent_metal', p + UP * (H - 0.03), p + UP * H, 0.13, n=10)
        elif k in ('pipe', 'pipe_white'):
            L = H if H else VENT_LEN.get(eid, 0.36)
            pr = PIPE_R.get(eid, 0.04)
            f = 3.5 * pr
            geo.obox('vent_metal', p, ex, ey, n, (-f, -f, -0.01), (f, f, 0.015))                    # flashing
            geo.cylinder('vent_metal', p - UP * 0.03, p + UP * L, pr, n=8)
            if k == 'pipe_white':
                geo.cylinder('vent_white', p + UP * L, p + UP * (L + 0.07), 0.065, n=8)
        elif k == 'stack':                                       # the capped stack on PB's SE hip
            r, cr, ch = STACK['r'], STACK['cap_r'], STACK['cap_h']
            geo.cylinder('vent_metal', p - UP * 0.06, p + UP * 0.03, r * 1.6, n=12)               # boot on the hip
            geo.cylinder('vent_metal', p, p + UP * (H - ch - 0.04), r, n=12)
            geo.cylinder('vent_metal', p + UP * (H - ch - 0.04), p + UP * (H - ch), r * 0.7, n=10)  # cap's legs
            geo.cylinder('vent_metal', p + UP * (H - ch), p + UP * (H - 0.02), cr, n=16)          # rain cap
            geo.cylinder('chimney_shroud', p + UP * (H - 0.02), p + UP * H, cr * 0.8, n=16)       # its lit top
        elif k == 'dome':
            geo.cylinder('vent_metal', p - UP * 0.05, p + UP * 0.13, 0.09, n=10)
            geo.cylinder('vent_metal', p + UP * 0.13, p + UP * 0.17, 0.17, n=12)
        elif k == 'turbine' and H:                               # the measured turbine (frame 137200 against the sky)
            f = H / 0.57
            geo.cylinder('deck_flashing', p - UP * 0.05, p + UP * 0.05 * f, 0.15, n=12)             # flared light base
            geo.cylinder('deck_flashing', p + UP * 0.05 * f, p + UP * 0.10 * f, 0.115, n=12)
            geo.cylinder('vent_metal', p + UP * 0.10 * f, p + UP * 0.16 * f, 0.09, n=10)            # dark neck
            ang = np.linspace(0.0, 2 * np.pi, 24, endpoint=False)                                  # ribbed drum
            rib = [(r * np.cos(t), r * np.sin(t)) for t, r in zip(ang, [0.135, 0.122] * 12)]
            geo.prism('vent_metal', rib, p + UP * 0.16 * f, p + UP * 0.40 * f, up=np.array([1.0, 0.0, 0.0]))
            geo.cylinder('chimney_shroud', p + UP * 0.40 * f, p + UP * 0.53 * f, 0.155, n=16)       # mid-grey cap
            geo.cylinder('chimney_shroud', p + UP * 0.53 * f, p + UP * H, 0.10, n=12)
        elif k == 'turbine':
            geo.cylinder('vent_white', p - UP * 0.05, p + UP * 0.12, 0.11, n=10)
            geo.cylinder('vent_white', p + UP * 0.12, p + UP * 0.30, 0.17, n=12)
            geo.cylinder('vent_white', p + UP * 0.30, p + UP * 0.34, 0.10, n=10)
        else:                                                    # conduit riser / junction box
            geo.obox('conduit', p, ex, ey, n, (-0.08, -0.08, 0.0), (0.08, 0.08, 0.24))
    return kinds


def _in_poly(poly, x, y):
    poly = np.asarray(poly, float)
    q = np.roll(poly, -1, 0)
    c = ((poly[:, 1] > y) != (q[:, 1] > y)) & (x < (q[:, 0] - poly[:, 0]) * (y - poly[:, 1]) /
                                               (q[:, 1] - poly[:, 1] + 1e-12) + poly[:, 0])
    return bool(c.sum() % 2)


def _plane_at(uv, prefer):
    """The roof plane an aerial pixel lies on (survey polygons); `prefer` breaks ties / is the fallback."""
    hits = [p for p in PLANES if 'roof.' + p in SURVEY and 'poly' in SURVEY['roof.' + p]
            and _in_poly(SURVEY['roof.' + p]['poly'], uv[0], uv[1])]
    for p in prefer:
        if p in hits:
            return p
    if hits:                                                     # the one on top
        return max(hits, key=lambda p: on_plane(p, uv)[0][2])
    return prefer[0]


def conduits(geo):
    n_seg = 0
    for eid in ('roof.conduit_1', 'roof.conduit_2'):
        e = SURVEY[eid]
        prefer = [p.replace('roof.', '') for p in e['attrs']['on']]
        for line in [e['polyline']] + e['attrs'].get('branches', []):
            line = np.asarray(line, float)
            pts = []
            for a, b in zip(line[:-1], line[1:]):
                k = max(1, int(np.ceil(np.linalg.norm(b - a) / 12.0)))
                pts += [a + (b - a) * t for t in np.arange(k) / k]
            pts.append(line[-1])
            W = [on_plane(_plane_at(uv, prefer), uv, 0.045)[0] for uv in pts]
            for a, b in zip(W[:-1], W[1:]):
                if 0.02 < np.linalg.norm(b - a) < 3.0:
                    geo.cylinder('conduit', a, b, 0.016, n=5, cap=False)
                    n_seg += 1
    return n_seg


def _rect(st, o, z):
    """The stack's plan rectangle (x0, x1, y0, y1) grown by o, at height z: 4 corners counter-clockwise from above."""
    x0, x1, y0, y1 = st
    return [np.array([x0 - o, y0 - o, z]), np.array([x1 + o, y0 - o, z]), np.array([x1 + o, y1 + o, z]),
            np.array([x0 - o, y1 + o, z])]


def _band(geo, mat, lo, hi):
    """The side faces between two rings of 4 (lo below hi)."""
    for i in range(4):
        j = (i + 1) % 4
        geo.poly(mat, [lo[i], lo[j], hi[j], hi[i]])


def chimney_stack(c):
    """(x0, x1, y0, y1) of a chimney's stone stack (CHIMNEYS entry)."""
    if 'stack' in c:
        return c['stack']
    x0, y0, x1, y1 = c['rim_px']
    zr = c['top'][0]
    q = plan.aerial_ring([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], zr)        # the rim's outer square at its height
    xs, ys = np.sort(q[:, 0]), np.sort(q[:, 1])
    o = c['stack_out']
    return (xs[:2].mean() - o, xs[2:].mean() + o, ys[:2].mean() - o, ys[2:].mean() + o)


def chimneys(geo):
    info = {}
    for name, c in CHIMNEYS.items():
        st = chimney_stack(c)
        x0, x1, y0, y1 = st
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        kind, dz = c['foot']
        if kind == 'ground':
            zf = float(min(plan.ground_z(x, y) for x in (x0, x1) for y in (y0, y1))) + dz
        else:                                                      # on a lower roof: its surface at the outer face
            a, b, cc = PLANES[kind]['plane']
            zf = min(a * x1 + b * y + cc for y in (y0, y1)) + dz
        zs = c['z_stone']
        geo.box('stone_veneer', (x0, y0, zf), (x1, y1, zs), faces='xXyYz')
        if 'base' in c:                                            # the wider breast below the porch eaves
            bx, bz = c['base']
            geo.box('stone_veneer', (bx, y0, zf), (x0 + 0.01, y1, bz), faces='xyYzZ')
        # collar: a light metal band on the stone's top
        zc, co = c['collar']
        _band(geo, 'deck_flashing', _rect(st, co, zs - 0.03), _rect(st, co, zc))
        # the cap: its soffit back to the collar, the eave band with two light vents a face, the bell-cast hip
        eo, lip = c['eave']
        zt, to = c['top']
        e0, e1 = _rect(st, eo, zc), _rect(st, eo, zc + lip)
        geo.poly('chimney_shroud', e0[::-1], holes=[_rect(st, co, zc)[::-1]])
        _band(geo, 'chimney_shroud', e0, e1)
        for i in range(4):
            j = (i + 1) % 4
            e = e0[j] - e0[i]
            L = float(np.linalg.norm(e[:2]))
            nrm = np.array([e[1], -e[0], 0.0]) / L * 0.004               # outward (the rect runs counter-clockwise)
            w = min(0.075, L * 0.1)
            for u in (-0.18, 0.18):
                u *= min(1.0, L)
                a0, a1 = e0[i] + e * (0.5 + (u - w) / L) + nrm, e0[i] + e * (0.5 + (u + w) / L) + nrm
                lo, hi = zc + lip * 0.3, zc + lip * 0.75
                geo.poly('deck_flashing', [np.r_[a0[:2], lo], np.r_[a1[:2], lo], np.r_[a1[:2], hi], np.r_[a0[:2], hi]])
        prev = e1
        for k in range(1, 6):
            t = k / 5
            ring = _rect(st, to + (eo - to) * (1 - t) ** CAP_FLARE, zc + lip + (zt - zc - lip) * t)
            _band(geo, 'chimney_shroud', prev, ring)
            prev = ring
        top = prev
        zr, ro = zt, to
        # the open top: a thin rim round a recessed deck with the round flue cap below the rim (p29)
        t = 0.045
        inn = _rect(st, ro - t, zr)
        zd = zr - 0.17
        geo.poly('chimney_shroud', top, holes=[inn])
        _band(geo, 'chimney_shroud', inn[::-1], _rect(st, ro - t, zd)[::-1])        # inner wall, facing in
        geo.poly('chimney_cap', _rect(st, ro - t, zd))
        r = c['flue_r']
        fm, f0, f1 = c.get('flue', ('vent_white', 0.10, 0.035))
        geo.cylinder('vent_metal', (cx, cy, zd), (cx, cy, zr - f0), r * 0.55, n=12)
        geo.cylinder(fm, (cx, cy, zr - f0), (cx, cy, zr - f1), r, n=16)
        info[name] = dict(xy=(round(float(cx), 2), round(float(cy), 2)),
                          stack=(round(float(x1 - x0), 2), round(float(y1 - y0), 2)), foot=round(float(zf), 2),
                          z_stone=zs, z_top=zr)
    info['dish'] = dish(geo)
    return info


def dish(geo):
    """The satellite dish over the north porch roof: a J-mast from the roof, an arm, a shallow white disc."""
    a, b, c = PLANES[DISH['plane']]['plane']
    aim = np.asarray(DISH['aim'], float)
    aim /= np.linalg.norm(aim)
    ctr = np.asarray(DISH['ctr'], float)
    top = ctr - aim * 0.12                                         # the mast clamp behind the disc
    foot = np.array([top[0], top[1], a * top[0] + b * top[1] + c])
    geo.obox('vent_metal', foot, (1, 0, 0), (0, 1, 0), UP, (-0.10, -0.10, -0.02), (0.10, 0.10, 0.03))
    geo.cylinder('vent_metal', foot - UP * 0.05, top + UP * 0.05, 0.025, n=6)
    geo.cylinder('vent_metal', top, ctr - aim * 0.02, 0.02, n=5, cap=False)
    geo.cylinder('dish_white', ctr - aim * 0.03, ctr + aim * 0.02, DISH['r'], n=16)
    arm = ctr + aim * 0.42 - UP * 0.22
    geo.cylinder('vent_metal', ctr - UP * DISH['r'] * 0.9, arm, 0.012, n=5, cap=False)
    geo.obox('dish_white', arm, (1, 0, 0), (0, 1, 0), UP, (-0.04, -0.04, -0.04), (0.04, 0.04, 0.06))
    return tuple(float(v) for v in np.round(foot, 2))


def _edges(kinds, with_kind=False):
    """All plane edges of the given kinds: (plane, a, b[, kind]) with the plane's interior on the LEFT of a -> b."""
    out = []
    for p in ROOF['planes']:
        P = np.asarray(p['poly'], float)
        n = len(P)
        q = np.roll(P, -1, 0)
        ccw = ((P[:, 0] * q[:, 1] - q[:, 0] * P[:, 1]).sum()) > 0
        for i, k in enumerate(p['edges']):
            if k in kinds:
                a, b = P[i], P[(i + 1) % n]
                e = (p, a, b) if ccw else (p, b, a)
                out.append(e + (k,) if with_kind else e)
    return out


_BUILT = None


def _built():
    """The roof planes as the house zone BUILDS them (massing_kit.RoofPlane, counter-clockwise, top surface at the
    polygon, fascia 0.22 m down): least-squares planes through the solved corners, the one-storey roofs grown on under
    the upper eaves into the walls (house._planes), SWP cut round the entry gable (house.swp_pieces) and the entry
    gable's two planes (house.entry_gable) -- the fascia the gutters hang on and the roofs that may cover them.
    Without the house zone: roof_3d's polygons."""
    global _BUILT
    if _BUILT is None:
        try:
            from model.zones import house
            planes = house._planes()
            house.entry_gable(Geo(), planes)
            _BUILT = [p['rp'] for p in planes if p['src']['id'] != 'swp'] + list(house.swp_pieces(planes))
        except Exception as e:                                     # noqa: BLE001
            print('roof_details: built roof planes unavailable (%s): roof_3d polygons instead' % e)
            from model.massing_kit import RoofPlane
            _BUILT = [RoofPlane(p['id'], p['poly'], storey=p['storey']) for p in ROOF['planes']]
    return _BUILT


def _built_for(pid):
    """The built planes that carry roof_3d plane pid's edges (SWP: its pieces and the entry gable over its leg)."""
    if pid == 'swp':
        return [rp for rp in _built() if rp.name.startswith('swp_') or rp.name.startswith('entry_gable')]
    return [rp for rp in _built() if rp.name == pid]


def _match(pid, a, b):
    """The built fascia along roof_3d edge a -> b of plane pid: the built edges running with it (<= 8 deg, both ends
    <= 0.12 m off its line, not a rake), clipped to the surveyed edge's extent: [(rp, A, B)], interior left."""
    if pid == 'g_s':                                              # built without its notch: one straight eave
        P = np.asarray(PLANES['g_s']['poly'], float)
        e = (P[0] - P[2]) / np.linalg.norm(P[0] - P[2])
        a, b = P[2] + e * ((a - P[2]) @ e), P[2] + e * ((b - P[2]) @ e)
    d = (b - a)[:2]
    L = float(np.linalg.norm(d))
    d = d / L
    nrm = np.array([-d[1], d[0]])
    out = []
    for rp in _built_for(pid):
        P = rp.pts
        for i in range(len(P)):
            A, B = P[i], P[(i + 1) % len(P)]
            e = (B - A)[:2]
            Le = float(np.linalg.norm(e))
            if Le < 0.05 or (e / Le) @ d < np.cos(np.radians(8.0)):
                continue
            if max(abs((A[:2] - a[:2]) @ nrm), abs((B[:2] - a[:2]) @ nrm)) > 0.12:
                continue
            if abs(B[2] - A[2]) / Le > np.tan(np.radians(RAKE_SLOPE)):
                continue
            sA, sB = float((A[:2] - a[:2]) @ d), float((B[:2] - a[:2]) @ d)
            # the surveyed extent; a built corner up to 0.3 m beyond it (a plane run on into a wall) is followed
            lo = sA if -0.3 <= sA else 0.0
            hi = sB if sB <= L + 0.3 else L
            if hi - lo < 0.15:
                continue
            out.append((rp, A + (B - A) * (lo - sA) / (sB - sA), A + (B - A) * (hi - sA) / (sB - sA)))
    return out


def gutter_runs():
    """Every gutter run on the built fascia: dicts (rp, a, b, za, zb = the gutter's top at a / b, kind, L), a -> b with
    the roof on the left.  Each surveyed eave edge (GUTTER_KINDS) takes the built edge(s) along it; a sloping one
    (> 3 deg, rising > 0.06 m) a LEVEL gutter under its low end, as far as the edge rises LEVEL_RISE.  Sampled every
    5 cm: a sample is dropped where another built roof lies over the gutter box (0.02-0.11 m out) from COVER_DZ[0] to
    [1] over its top, where it stands in a wall (one storey: ground or upper walls; two storeys: upper walls) or along
    a lower run already kept (one gutter per eave line: the gable's level side eave and SWP's rising one).  Runs
    shorter than MIN_RUN are left out unless they turn a corner with another run (then >= 0.2 m)."""
    built = _built()
    shp = [(rp, Polygon(rp.xy).buffer(0)) for rp in built]
    walls = _walls()
    W = None
    if walls is not None:
        from shapely.ops import unary_union
        W = {1: unary_union([walls[1], walls[2]]).buffer(-0.03), 2: walls[2].buffer(-0.03)}
    foot = _entry_foot()
    cand = []
    for p, a, b, kind in _edges(GUTTER_KINDS, with_kind=True):
        if p['id'] == 'swp' and foot is not None and \
                all(min(np.linalg.norm(q[:2] - f) for f in foot) < 0.2 for q in (a, b)):
            continue                                              # the entry gable's foot: rakes, no gutter
        for rp, A, B in _match(p['id'], a, b):
            L = float(np.linalg.norm((B - A)[:2]))
            rise = float(B[2] - A[2])
            if abs(rise) > LEVEL_DZ and abs(rise) / L > np.tan(np.radians(LEVEL_SLOPE)):
                f = min(1.0, LEVEL_RISE / abs(rise))
                zl = min(A[2], B[2]) - GUTTER_TOP
                A, B = (A, A + (B - A) * f) if rise > 0 else (B + (A - B) * f, B)
                cand.append((rp, A, B, zl, zl, kind))
            else:
                cand.append((rp, A, B, A[2] - GUTTER_TOP, B[2] - GUTTER_TOP, kind))
    cand.sort(key=lambda c: min(c[3], c[4]))                      # the lower of two runs on one eave line wins
    pieces = []
    for rp, A, B, za, zb, kind in cand:
        L = float(np.linalg.norm((B - A)[:2]))
        n = max(2, int(np.ceil(L / 0.05)) + 1)
        t = np.linspace(0.0, 1.0, n)
        Q = A[None, :2] + (B - A)[None, :2] * t[:, None]
        zt = za + (zb - za) * t
        d = (B - A)[:2] / L
        out = np.array([d[1], -d[0]])                              # right of a -> b: away from the roof
        free = np.ones(n, bool)
        for s in (0.02, 0.065, 0.11):
            X = Q + out * s
            for rp2, poly in shp:
                if rp2 is rp:
                    continue
                inside = contains_xy(poly, X[:, 0], X[:, 1])
                if inside.any():
                    dz = rp2.z(X[:, 0], X[:, 1]) - zt
                    free &= ~(inside & (dz > COVER_DZ[0]) & (dz < COVER_DZ[1]))
        if W is not None:
            X = Q + out * 0.065
            free &= ~contains_xy(W[2 if rp.storey == 2 else 1], X[:, 0], X[:, 1])
        for P in pieces:                                          # a lower run already hangs on this line
            e = P['b'][:2] - P['a'][:2]
            le = float(np.linalg.norm(e))
            if le < 1e-6 or abs((e / le) @ d) < np.cos(np.radians(10.0)):
                continue
            u = ((Q - P['a'][:2]) @ e) / le ** 2
            lat = np.linalg.norm(Q - (P['a'][:2] + u[:, None] * e), axis=1)
            zp = P['za'] + (P['zb'] - P['za']) * np.clip(u, 0.0, 1.0)
            free &= ~((lat < 0.10) & (u > 0.0) & (u < 1.0) & (np.abs(zp - zt) < 0.25))
        i = 0
        while i < n:
            if not free[i]:
                i += 1
                continue
            j = i
            while j + 1 < n and free[j + 1]:
                j += 1
            if (t[j] - t[i]) * L >= 0.10:
                pa, pb = A + (B - A) * t[i], A + (B - A) * t[j]
                pieces.append(dict(rp=rp, a=pa, b=pb, za=float(zt[i]), zb=float(zt[j]), kind=kind,
                                   L=float((t[j] - t[i]) * L)))
            i = j + 1
    # short runs only where they turn a corner with another run
    keep = pieces
    for _ in range(3):
        ends = [(k, q) for k, P in enumerate(keep) for q in (P['a'], P['b'])]
        joined = lambda k, q: any(m != k and np.linalg.norm(q[:2] - r[:2]) < JOIN for m, r in ends)   # noqa: E731
        keep = [P for k, P in enumerate(keep)
                if P['L'] >= MIN_RUN or (P['L'] >= 0.2 and (joined(k, P['a']) or joined(k, P['b'])))]
    return keep


def gutters(geo):
    """A cream box gutter along every built eave run (gutter_runs); the photographed downspouts (SPOUTS)."""
    runs = gutter_runs()
    for k, P in enumerate(runs):
        a, b = np.r_[P['a'][:2], P['za']], np.r_[P['b'][:2], P['zb']]
        d = (b - a) / np.linalg.norm(b - a)
        ext = []
        for q, sgn in ((P['a'], -1), (P['b'], 1)):               # close a corner with the run it meets
            e = 0.0
            for m, R in enumerate(runs):
                if m == k:
                    continue
                dr = (R['b'] - R['a'])[:2]
                dr = dr / np.linalg.norm(dr)
                if min(np.linalg.norm(q[:2] - R['a'][:2]), np.linalg.norm(q[:2] - R['b'][:2])) < JOIN and \
                        abs(dr @ d[:2]) < np.cos(np.radians(20.0)):
                    e = 0.07
            ext.append(e)
        # the profile hangs from its top row: lift the sweep line by the section's top offset
        geo.prism('gutter_cream', GUTTER, a - d * ext[0] + UP * GUTTER_TOP, b + d * ext[1] + UP * GUTTER_TOP)
    spouts = downspouts(geo, runs)
    return len(runs), spouts


def downspouts(geo, runs):
    """The photographed downspouts (SPOUTS): a stub down from the gutter's bottom at the outlet, an elbow back to the
    pipe's point on the wall, the pipe down to the first house surface under it -- the ground (a kick-out shoe) or a
    lower roof (a shoe on it) -- each tested against the house zone's built triangles."""
    walls = _walls()
    if walls is None:
        return 0
    from shapely.ops import unary_union
    W = unary_union([walls[1], walls[2]])
    placed, info = [], []
    for sp in SPOUTS:
        at = np.asarray(sp['at'], float)
        # the pipe: on the nearest wall face, SPOUT_OFF out of it (the side the outlet lies on)
        w = np.array(nearest_points(W.boundary, Point(at))[0].coords[0])
        o = np.asarray(sp['outlet'], float)
        out = o - w
        out = out / max(np.linalg.norm(out), 1e-9)
        pipe = w + out * SPOUT_OFF
        # the outlet: on the nearest run, 6 cm out of its line (the gutter's middle)
        best = None
        for P in runs:
            a, b = P['a'][:2], P['b'][:2]
            e = b - a
            u = float(np.clip((o - a) @ e / (e @ e), 0.0, 1.0))
            q = a + e * u
            dq = float(np.linalg.norm(o - q))
            if best is None or dq < best[0]:
                best = (dq, P, q, u)
        dq, P, q, u = best
        e = (P['b'] - P['a'])[:2]
        e = e / np.linalg.norm(e)
        g = q + np.array([e[1], -e[0]]) * 0.06                    # right of a -> b: away from the roof
        z0 = P['za'] + (P['zb'] - P['za']) * u - 0.11              # the gutter's bottom
        z1 = z0 - sp.get('stub', SPOUT_STUB)
        run = float(np.linalg.norm(pipe - g))
        z2 = z1 - sp.get('elbow', SPOUT_ELBOW) * run
        p0, p1, p2 = np.r_[g, z0 + 0.02], np.r_[g, z1], np.r_[pipe, z2]
        bad = [k for k, (s0, s1) in enumerate(((p0, p1), (p1, p2))) if _crosses_house(s0, s1)]
        hits = _down_hits(pipe, z2 - 0.05)
        zg = float(plan.ground_z(pipe[0], pipe[1]))
        if hits and hits[0][0] > zg + 0.10:
            zb, mat_b = hits[0]
            onto = 'roof' if mat_b.startswith('roof') else mat_b
        else:
            zb, onto = zg, 'ground'
        slope_rp = None
        if onto != 'roof' and sp.get('onto'):                      # the photographed roof, carried on under the pipe
            for rp in _built():
                if rp.name == sp['onto'] and Polygon(rp.xy).distance(Point(pipe)) <= SPOUT_ONTO:
                    zr = float(rp.z(np.array([pipe[0]]), np.array([pipe[1]]))[0])
                    if zb < zr < z2 - 0.6:
                        print('roof_details: downspout %s lands on %s carried on %.2f m past its edge (z %.2f; the '
                              'house has %s at %.2f under it)' % (sp['name'], rp.name,
                                                                  Polygon(rp.xy).distance(Point(pipe)), zr, onto, zb))
                        zb, onto, slope_rp = zr, 'roof', rp
        if dq > 0.5 or bad or onto not in ('roof', 'ground') or z2 - zb < 0.6:
            print('roof_details: downspout %s left out (outlet %.2f m off its gutter, elbow crossing %s, ends on %s '
                  'at %.2f)' % (sp['name'], dq, bad, onto, zb))
            continue
        m = sp['mat']
        geo.prism(m, SPOUT_SEC, p0, p1, up=np.r_[out, 0.0] + UP * 0.01)
        if run > 0.02:
            geo.prism(m, SPOUT_SEC, p1 - (p2 - p1) / np.linalg.norm(p2 - p1) * 0.03, p2, up=UP)
        z_end = zb + (0.12 if onto == 'roof' else 0.25)
        geo.prism(m, SPOUT_SEC, np.r_[pipe, z2 + 0.03], np.r_[pipe, z_end], up=np.r_[out, 0.0] + UP * 0.01)
        # the shoe: on the ground a kick-out away from the wall; on a roof a short elbow down its slope
        d = out if onto == 'ground' else _downslope(pipe, out, slope_rp)
        tip = np.r_[pipe + d * 0.18, zb + 0.05]
        if slope_rp is not None:
            # round 6: carried past the built roof's edge, the shoe runs on to rest ON the built roof (0.06 m inside
            # its edge) -- the pipe never ends in the air (the house zone's hole under it: its inbox)
            inner = Polygon(slope_rp.xy).buffer(-0.06)
            t2 = np.array(nearest_points(inner, Point(pipe))[0].coords[0])
            tip = np.r_[t2, float(slope_rp.z(np.array([t2[0]]), np.array([t2[1]]))[0]) + 0.03]
        geo.prism(m, SPOUT_SEC, np.r_[pipe, z_end + 0.04], tip, up=UP)
        placed.append(pipe)
        info.append(dict(name=sp['name'], pipe=tuple(np.round(pipe, 2)), outlet=tuple(np.round(g, 2)),
                         elbow=round(run, 2), z=(round(zb, 2), round(z0, 2)), onto=onto))
    gutters.spouts = placed
    downspouts.info = info
    return len(placed)


def _downslope(xy, fallback, rp_given=None):
    """Plan direction down the built roof under xy (the steepest descent of its plane); fallback where none."""
    for rp in ([rp_given] if rp_given is not None else _built()):
        if rp_given is not None or contains_xy(Polygon(rp.xy).buffer(0.05), xy[0], xy[1]):
            h = 0.05
            gx = float(rp.z(np.array([xy[0] + h]), np.array([xy[1]]))[0] - rp.z(np.array([xy[0] - h]), np.array([xy[1]]))[0])
            gy = float(rp.z(np.array([xy[0]]), np.array([xy[1] + h]))[0] - rp.z(np.array([xy[0]]), np.array([xy[1] - h]))[0])
            gr = np.array([gx, gy])
            if np.linalg.norm(gr) > 1e-6:
                return -gr / np.linalg.norm(gr)
    return np.asarray(fallback, float)


_HOUSE = None


def _house_tris():
    """The house zone's built triangles (n, 3, 3) and their materials, for the downspouts' tests."""
    global _HOUSE
    if _HOUSE is None:
        T, M = [], []
        try:
            from model.zones import house
            for part in house.build():
                for m in part.geo.meshes():
                    T.append(m.V[m.F])
                    M += [m.mat] * len(m.F)
        except Exception as e:                                     # noqa: BLE001
            print('roof_details: house triangles unavailable (%s): downspouts untested' % e)
        _HOUSE = (np.concatenate(T) if T else np.zeros((0, 3, 3)), np.array(M))
    return _HOUSE


def _down_hits(xy, z0, r=0.04):
    """House surfaces under the pipe's section (centre xy, +-r) below z0: [(z, material)], highest first."""
    T, M = _house_tris()
    out = []
    for dx, dy in ((0, 0), (r, r), (r, -r), (-r, r), (-r, -r)):
        p = np.array([xy[0] + dx, xy[1] + dy])
        a = T[:, 0, :2]
        v0, v1, v2 = T[:, 1, :2] - a, T[:, 2, :2] - a, p - a
        d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1)
        d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1)
        den = d00 * d11 - d01 * d01
        ok = np.abs(den) > 1e-10
        den = np.where(ok, den, 1.0)
        v = (d11 * d20 - d01 * d21) / den
        w = (d00 * d21 - d01 * d20) / den
        ins = ok & (v >= -1e-6) & (w >= -1e-6) & (v + w <= 1 + 1e-6)
        z = T[:, 0, 2] + v * (T[:, 1, 2] - T[:, 0, 2]) + w * (T[:, 2, 2] - T[:, 0, 2])
        sel = ins & (z < z0)
        out += list(zip(z[sel].tolist(), M[sel].tolist()))
    return sorted(out, key=lambda h: -h[0])


def _crosses_house(a, b, r=0.035):
    """Does the segment a -> b (or a copy +-r sideways / up-down) pass through a house triangle?"""
    T, _ = _house_tris()
    d = b - a
    L = float(np.linalg.norm(d))
    if L < 1e-6 or not len(T):
        return False
    d = d / L
    side = np.cross(d, UP)
    side = side / np.linalg.norm(side) if np.linalg.norm(side) > 1e-6 else np.array([1.0, 0, 0])
    upv = np.cross(side, d)
    lo, hi = np.minimum(a, b) - 0.1, np.maximum(a, b) + 0.1
    near = ((T.max(1) >= lo) & (T.min(1) <= hi)).all(1)
    Tn = T[near]
    if not len(Tn):
        return False
    e1, e2 = Tn[:, 1] - Tn[:, 0], Tn[:, 2] - Tn[:, 0]
    for off in (np.zeros(3), side * r, -side * r, upv * r, -upv * r):
        o = a + off
        p = np.cross(d, e2)
        det = (e1 * p).sum(1)
        ok = np.abs(det) > 1e-12
        inv = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
        tv = o - Tn[:, 0]
        u = (tv * p).sum(1) * inv
        q = np.cross(tv, e1)
        v = (q * d).sum(1) * inv
        t = (e2 * q).sum(1) * inv
        if (ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0.0) & (t < L)).any():
            return True
    return False


def _entry_foot():
    """Plan corners of the entry gable's foot (the house zone's entry_frame): SWP's outer eave corners."""
    try:
        from model.zones import house
        M, t, n, half, eave = house.entry_frame()
    except Exception as e:
        print('roof_details: entry gable unavailable (%s)' % e)
        return None
    return [M - t * half, M + t * half]


_WALLS = []


def _walls():
    """Closed wall outlines per storey (plan polygons) from the house zone's footprints: {1: ground, 2: upper},
    and its openings (a pipe never crosses a window or door)."""
    if not _WALLS:
        _WALLS.append(_walls_())
    return _WALLS[0]


def _walls_():
    try:
        from model.zones import house
        fp = house.footprints(house._planes())
        ops = [np.array([o[2][0], o[2][1], o[4]]) for o in house.OPENINGS]       # (x, y, width) of every opening
        return {1: fp['G'], 2: fp['U'], 'openings': ops}
    except Exception as e:                                         # no walls known: no downspouts
        print('roof_details: house footprints unavailable (%s): no downspouts' % e)
        return None


_COVER = None


def _uncovered(a, b, pid, step=0.05, above=(0.03, 0.6), min_len=0.25, hw=0.10):
    """Pieces of the edge a -> b that no other roof plane buries (a plane 0.03-0.6 m above it; an upper eave further
    up is an overhang, not a cover).  Round 3: the balcony gable's ridge ends 0.06 m past the core plane e's valley
    apex, 0.21-0.27 m under e there."""
    global _COVER
    if _COVER is None:
        _COVER = [(p['id'], Polygon(np.asarray(p['poly'])[:, :2]).buffer(-0.02), p['plane']) for p in ROOF['planes']]
    L = float(np.linalg.norm(b - a))
    ts = np.linspace(0.0, 1.0, max(2, int(L / step) + 1))
    side = np.array([-(b - a)[1], (b - a)[0], 0.0])
    side *= hw / max(np.linalg.norm(side), 1e-9)                   # the cap's half width across the edge
    # the planes that share the edge (a hip's other face) carry the cap: never a cover
    partner = {i for i, P, pl in _COVER if
               all(P.boundary.distance(Point(*(a + (b - a) * u)[:2])) < 0.06 for u in (0.25, 0.5, 0.75))}
    free = []
    for t in ts:
        q0 = a + (b - a) * t
        free.append(not any(i != pid and i not in partner and P.contains(Point(q[0], q[1])) and
                            above[0] < pl[0] * q[0] + pl[1] * q[1] + pl[2] - q[2] < above[1]
                            for q in (q0, q0 + side, q0 - side) for i, P, pl in _COVER))
    out, i = [], 0
    while i < len(ts):
        if free[i]:
            j = i
            while j + 1 < len(ts) and free[j + 1]:
                j += 1
            if (ts[j] - ts[i]) * L >= min_len:
                out.append((a + (b - a) * ts[i], a + (b - a) * ts[j]))
            i = j + 1
        else:
            i += 1
    return out


def _cap_section(p, a, b, partner):
    """The cap's cross-section in geo.prism's frame (s to the right of a -> b, t up): folded over the plane p on the
    left (s < 0) and its partner on the right, CAP_T thick over them at the edges and crowned CAP_CROWN more on the
    line, its underside 6 mm into the roofs."""
    d = (b - a) / np.linalg.norm(b - a)
    side = np.cross(d, UP)
    side /= np.linalg.norm(side)
    upv = np.cross(side, d)

    def k(pl):                                                     # t per s of a plane through the edge line
        gs = pl[0] * side[0] + pl[1] * side[1]
        gu = pl[0] * upv[0] + pl[1] * upv[1]
        return gs / max(upv[2] - gu, 1e-3)
    kl = max(k(p['plane']), 0.0)
    kr = min(k(partner['plane']), 0.0) if partner is not None else -kl
    roof = lambda s: s * (kl if s < 0 else kr)                     # noqa: E731
    ss = np.linspace(-CAP_W, CAP_W, 9)
    top = [(s, roof(s) + CAP_T + CAP_CROWN * (1 - (s / CAP_W) ** 2)) for s in ss]
    return top + [(CAP_W, roof(CAP_W) - 0.006), (0.0, -0.006), (-CAP_W, roof(-CAP_W) - 0.006)]


def caps(geo):
    """Ridge and hip caps (one per shared edge: folded light-grey bands, p28) and the flashing band round the deck."""
    # (not on a 'hip' both of whose planes rise from it: a shallow valley, which valleys() flashes -- ww_s / swf_a)
    edges = [e for e in _edges(('ridge', 'hip')) if np.linalg.norm(e[2] - e[1]) >= 0.3 and not _valley_like(*e)]
    seen = []
    n = 0
    for p, a, b in edges:
        dup = False
        for s, t in seen:
            if (np.linalg.norm(a - s) < 0.2 and np.linalg.norm(b - t) < 0.2) or \
               (np.linalg.norm(a - t) < 0.2 and np.linalg.norm(b - s) < 0.2):
                dup = True
                break
        if dup:
            continue
        seen.append((a, b))
        partner = next((q for q, s, t in edges if q is not p and
                        ((np.linalg.norm(a - s) < 0.2 and np.linalg.norm(b - t) < 0.2) or
                         (np.linalg.norm(a - t) < 0.2 and np.linalg.norm(b - s) < 0.2))), None)
        sec = _cap_section(p, a, b, partner)
        for a2, b2 in _uncovered(a, b, p['id'], hw=CAP_W):     # not where the edge runs on under another roof
            geo.prism('ridge_cap', sec, a2, b2)
            n += 1
    deck = PLANES['deck']
    P = np.asarray(deck['poly'], float)
    band = [(-0.10, -0.03), (0.10, -0.03), (0.10, 0.05), (-0.10, 0.05)]
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        if np.linalg.norm(b - a) > 0.2:
            d = (b - a) / np.linalg.norm(b - a)
            geo.prism('valley_metal', band, a - d * 0.1, b + d * 0.1)    # p28: a light metal rim (as the valleys)
    return n


def _valley_like(p, a, b):
    """Does plane p rise away from its edge a -> b (interior on the left)?  A valley's two planes both do; a hip's or
    ridge's fall."""
    A, B, C = p['plane']
    d = (b - a)[:2]
    d = d / max(np.linalg.norm(d), 1e-9)
    m = (a + b)[:2] / 2 + 0.3 * np.array([-d[1], d[0]])
    return A * m[0] + B * m[1] + C - (a + b)[2] / 2 > 0.02


def valley_pairs():
    """The roof_3d valleys: [(p, q, a, b)] -- plane p on the left of a -> b, its partner q on the right -- every shared
    'valley' edge plus the 'hip' edges both of whose planes rise from them (ww_s / swf_a), VALLEY_MIN long or more."""
    E = _edges(('valley', 'hip'))
    out = []
    for p, a, b in E:
        if np.linalg.norm((b - a)[:2]) < VALLEY_MIN:
            continue
        for q, s, t in E:
            if q is p or not (np.linalg.norm(a - t) < 0.2 and np.linalg.norm(b - s) < 0.2):
                continue
            if not (_valley_like(p, a, b) and _valley_like(q, s, t)):
                continue
            if any({p['id'], q['id']} == {x[0]['id'], x[1]['id']} and np.linalg.norm(a - x[3]) < 0.3 for x in out):
                continue
            out.append((p, q, a, b))
    return out


def _built_side(pid, a, b, sgn):
    """The built plane carrying roof_3d plane pid beside the edge a -> b (sgn +1: its left, -1: its right)."""
    d = (b - a)[:2] / np.linalg.norm((b - a)[:2])
    nrm = np.array([-d[1], d[0]]) * sgn
    cand = _built_for(pid)
    if not cand:
        return None
    best = None
    for f in (0.3, 0.5, 0.7):
        m = a[:2] + (b - a)[:2] * f + nrm * 0.10
        for rp in cand:
            dd = Polygon(rp.xy).buffer(0).distance(Point(m))
            if best is None or dd < best[0]:
                best = (dd, rp)
    return best[1] if best[0] < 0.3 else None


def valleys(geo):
    """Light metal flashing in every open valley (VALLEY_*): a band VALLEY_W either side of the line where the two
    BUILT planes meet, on each plane's own surface, VALLEY_LIFT proud, clipped to the two planes' outline (the eaves)
    and cut where another built roof lies over it (0.02-0.8 m above)."""
    from shapely.geometry import LineString
    from shapely.geometry.polygon import orient
    built = _built()
    shp = [(rp, Polygon(rp.xy).buffer(0)) for rp in built]
    n_band, length, log = 0, 0.0, []
    for p, q, a, b in valley_pairs():
        rp, rq = _built_side(p['id'], a, b, 1), _built_side(q['id'], a, b, -1)
        if rp is None or rq is None or rp is rq:
            log.append('%s/%s: built planes missing' % (p['id'], q['id']))
            continue
        # the built planes' intersection in plan: (ap - aq) x + (bp - bq) y + (cp - cq) = 0; a, b projected onto it
        g = rp.abc - rq.abc
        gn = float(np.hypot(g[0], g[1]))
        A2, B2 = a[:2].copy(), b[:2].copy()
        off = []
        if gn > 1e-6:
            for P in (A2, B2):
                s = (g[0] * P[0] + g[1] * P[1] + g[2]) / gn
                off.append(s)
                P -= np.array([g[0], g[1]]) / gn * s
        if not off or max(abs(o) for o in off) > 0.15:          # ill-conditioned (a shallow valley): roof_3d's line
            A2, B2 = a[:2].copy(), b[:2].copy()
            centre = None
        else:
            centre = True
        span = VALLEY_SPAN.get(frozenset((p['id'], q['id'])))
        if span is not None:                                      # only the lower part (from the low end)
            if a[2] <= b[2]:
                B2 = A2 + (B2 - A2) * span
            else:
                A2 = B2 + (A2 - B2) * span
        e2 = (B2 - A2) / np.linalg.norm(B2 - A2)
        if a[2] <= b[2]:
            B2 = B2 - e2 * VALLEY_TOP_TRIM
        else:
            A2 = A2 + e2 * VALLEY_TOP_TRIM
        d = (B2 - A2) / np.linalg.norm(B2 - A2)
        nl = np.array([-d[1], d[0]])                              # into p (left of a -> b)
        roof = shp[built.index(rp)][1].union(shp[built.index(rq)][1]).buffer(0.002)
        Lv = float(np.linalg.norm(B2 - A2))
        for side, rr, sg in ((p, rp, 1.0), (q, rq, -1.0)):
            # each half runs on 4 mm past the valley line under the other half (no hairline crack along the seam)
            o0 = -nl * sg * 0.004
            quad = Polygon([A2 + o0, B2 + o0, B2 + nl * sg * VALLEY_W, A2 + nl * sg * VALLEY_W]).buffer(0)
            reg = quad.intersection(roof)
            # buried: another built plane over this half (sampled every 0.1 m along it)
            for rp2, poly2 in shp:
                if rp2 is rp or rp2 is rq or not poly2.intersects(reg):
                    continue
                X = poly2.intersection(reg)
                if X.is_empty or X.area < 1e-5:
                    continue
                pts = []
                for gpart in getattr(X, 'geoms', [X]):
                    if gpart.geom_type != 'Polygon':
                        continue
                    xy = np.array(gpart.exterior.coords)[:-1]
                    pts += list(xy) + [np.array(gpart.representative_point().coords[0])]
                if not pts:
                    continue
                pts = np.array(pts)
                dz = rp2.z(pts[:, 0], pts[:, 1]) - rr.z(pts[:, 0], pts[:, 1])
                if np.median(dz) > 0.02 and np.median(dz) < 0.8:
                    reg = reg.difference(poly2)
            for gpart in getattr(reg, 'geoms', [reg]):
                if gpart.geom_type != 'Polygon' or gpart.area < 2e-4:
                    continue
                gpart = orient(gpart.simplify(0.002), 1.0)
                ext = np.array(gpart.exterior.coords)[:-1]
                holes = [np.array(h.coords)[:-1] for h in gpart.interiors]
                lift = lambda xy, dz: np.c_[xy, rr.z(xy[:, 0], xy[:, 1]) + dz]      # noqa: E731
                geo.poly('valley_metal', lift(ext, VALLEY_LIFT), holes=[lift(h, VALLEY_LIFT) for h in holes])
                for ring in [ext] + holes:                        # the band's edges, down under the shingles
                    for i in range(len(ring)):
                        u, v = ring[i], ring[(i + 1) % len(ring)]
                        if LineString([A2, B2]).distance(Point((u + v) / 2)) < 6e-3:
                            continue                              # on the valley line: the other half meets it
                        lo, hi = lift(np.array([u, v]), -0.004), lift(np.array([u, v]), VALLEY_LIFT)
                        geo.poly('valley_metal', [lo[0], lo[1], hi[1], hi[0]])
                n_band += 1
        length += Lv
        log.append('%s/%s %.2f m%s' % (p['id'], q['id'], Lv, '' if centre else ' (roof_3d line)'))
    valleys.log = log
    return dict(bands=n_band, length=round(length, 1))


def build():
    parts, rep = [], {}
    for name, fn in (('solar', solar), ('skylights', skylights), ('roof_vents', vents), ('conduits', conduits),
                     ('chimneys', chimneys), ('gutters', gutters), ('roof_caps', caps), ('valleys', valleys)):
        g = Geo()
        rep[name] = fn(g)
        parts.append(Part(name, g, group='house', extras={'zone': 'roof_details'}))
    build.report = rep
    return parts


if __name__ == '__main__':
    ps = build()
    for p in ps:
        print('%-12s %6d tris  %s' % (p.name, p.ntri, build.report[p.name]))
    print('total', sum(p.ntri for p in ps))
