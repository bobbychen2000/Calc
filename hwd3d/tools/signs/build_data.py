#!/usr/bin/env python3
"""Signs, lights and paint of the field -> data/signs/{signs,lights,marks}.js (docs/phase4_design.md section 6).

    python3 -I -B tools/signs/build_data.py            reads data/signs/facts.json (committed), writes the three files
    python3 -I -B tools/signs/build_data.py --take     first makes data/signs/facts.json again from the fact reports in out/phase4/ (local)

facts.json is the trimmed copy of three reports of 2026-12-25: C signs_lights.json, D paint_parking.json, A heights/objects_lidar.json, and of what
builder W3 measured himself on the laser picture (MEASURED below). Rules of this script:
- frame: places of C and A that come from the laser get +0.205 m in x and -0.055 m in z (design, decision 3); places read on the
  photographs, and everything of D and of MEASURED, are on the FAA survey already.
- lines are thinned to 3 cm (Douglas-Peucker), stored in whole centimetres as differences from point to point.
- painted lines end at the runway edges and at the hold bars, as the paint does; paint under the two hangars built since the survey is left out.
- `src` obs = measured or read, inf = worked out; inf has a `why`.
No clock, no chance: two runs give the same bytes.
"""
import json, math, os, re, sys
import numpy as np
from shapely.geometry import LineString, Polygon, MultiLineString, Point
from shapely.ops import unary_union, substring
from shapely.strtree import STRtree

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); sys.path.insert(0, ROOT + '/tools/common')
import hwd_frame as F
FT = 0.3048; AX = 29.857; C, S = math.cos(math.radians(AX)), math.sin(math.radians(AX))      # field axes: s along 10 to 28, t to its right
DX, DZ = 0.205, -0.055
OUT = ROOT + '/data/signs/'

# ------------------------------------------------------------------------------------------------ measured by W3 on the laser picture of 2019 (0.2 m), looked up on NAIP 2024
O_HELI = (-190.0, -425.0, 29.86)            # the Helicopter Ramp was read in its own axes: u right (along s), v down (along t), origin at this world point
def heli():
    L = []; line = lambda c, w, *p: L.append(dict(c=c, w=w, uv=[list(q) for q in p]))
    Y, W = 'yellow', 'white'
    line(Y, .3, (-8.25, -30.2), (-7.25, -35), (-6, -39.5), (-4.2, -44), (-2.6, -48)); line(Y, .3, (-1.4, -51), (2.5, -56.7), (7.8, -62.7), (13.05, -67.2), (18.8, -70.6), (25.7, -73.3), (33.6, -75.8))
    line(Y, .3, (-9.4, -25.5), (-9.4, 61), (33.7, 61), (33.7, 19.9)); line(Y, .3, (33.8, 13.9), (33.8, -26.9))
    line(Y, .3, (33.65, -75.8), (33.65, -65.65), (46.4, -65.65)); line(Y, .3, (46.4, -60), (33.65, -60), (33.65, -47.65))
    line(W, .3, (33.65, -47.65), (15.1, -47.65), (15.15, -26.85)); line(W, .3, (15.15, -26.85), (33.8, -26.85))
    line(Y, .15, (30.4, -62.75), (46.4, -62.75))
    line(Y, .3, (-2.5, -31.1), (-4.5, -17.6)); line(Y, .3, (3.2, -30.2), (1.2, -16.7)); line(Y, .15, (0.3, -30.3), (-1.6, -17.8))
    # cross lines over the pads: along the way in and across it, 1.9 m beyond the middle
    for u, v, sg in ((-2.65, -10.7, -1), (23.5, -10.7, -1), (-2.7, 43.9, 1), (23.45, 43.9, 1)):
        line(W, .15, (u, v - 6.9), (u, v - 1.2)); line(W, .15, (u, v + 1.2), (u, v + 6.9)); line(W, .12, (u - 6.6, v + sg * 2), (u + 6.6, v + sg * 2)); L.append(dict(c=W, w=.2, dash=[1.3, .8], uv=[[u, v + sg * 6.9], [u, v + sg * 13.4]]))
    line(W, .15, (16.7, -62.75), (22.2, -62.75)); line(W, .15, (24.8, -62.75), (30.3, -62.75)); line(W, .12, (21.6, -69.4), (21.6, -56.2)); L.append(dict(c=W, w=.2, dash=[1.3, .8], uv=[[16.4, -62.75], [10, -62.75]]))
    line(W, .15, (2.2, -43.8), (1.4, -38.4)); line(W, .15, (1.0, -35.9), (0.3, -30.4)); line(W, .12, (-4.75, -39.9), (8, -38)); L.append(dict(c=W, w=.2, dash=[1.3, .8], uv=[[2.4, -44.5], [2.9, -49]]))
    ladder = [[[-1.3, -10.75], [21.9, -10.75]], [[10.4, -26], [10.4, 13.6]], [[9.7, -26], [31.8, -26]], [[10.4, 19.7], [10.4, 43.3]], [[-1.15, 44], [22, 44]], [[2.9, -37.1], [14.25, -37.1]], [[13.6, -36.4], [13.6, -26.7]], [[23.5, -61.2], [23.5, -47.8]], [[21.6, -48.5], [22.8, -48.5]]]
    lot = [[[u, -47.6], [u, -41.6]] for u in (25.7, 28.45, 31.15, 33.9)] + [[[u, -33], [u, -26.8]] for u in (25.7, 28.45, 31.15)] + [[[16.6, v], [22.4, v]] for v in (-41.4, -38.65, -35.85)] + [[[15.5, -41.4], [22.9, -41.4], [22.9, -47.4]], [[16.6, -33.1], [22.6, -33.1], [22.6, -27], [17.7, -27], [17.7, -30.6], [16.6, -30.6], [16.6, -33.1]], [[16.6, -30.6], [22.6, -30.6]]]
    hatch = [[[16.6 + k, -33.1], [min(22.6, 16.6 + k + 2.5), -30.6]] for k in (0, 1.2, 2.4, 3.6, 4.8)] + [[[17.7 + k, -30.6], [min(22.6, 17.7 + k + 3.6), -27]] for k in (0, 1.25, 2.5)]
    return dict(origin=O_HELI, lines=L, ladders=ladder, ladder=dict(width=1.45, rung=.61), car_park=lot, hatch=hatch, crossed_circles=[[-2.65, 2.1], [23.4, 2.1], [-2.65, 31.1], [23.5, 31.1], [-.8, -23.8], [36.85, -62.75]], crossed_circle_d=2.85,
                pads=[[-2.65, -10.7], [23.5, -10.7], [-2.7, 43.9], [23.45, 43.9], [1.2, -37.1], [23.5, -62.9]], pad_circle_d=13.8, pad_square=13.9)

UP, LO = -199.6, -196.1                     # middle of the two lanes of the road along A (t); traffic keeps to the right: the upper lane runs toward -s, the lower toward +s
def road():
    """Marks on the vehicle roads, in the field axes (s, t): dashes of the middle line, stop bars [s, t from, t to, width], words [text, s, t, reader moves toward ('-s', '+s', '-t', '+t' or an angle in the axes), share of paint left]"""
    D, B, W = [], [], []; up = lambda s, w=.5: B.append([s, -201.0, -197.8, w]); lo = lambda s, w=.5: B.append([s, -197.8, -194.4, w])
    yu = lambda s, k=.7, t=UP: W.append(['YIELD', s, t, '-s', k]); yl = lambda s, k=.7, t=LO: W.append(['YIELD', s, t, '+s', k])
    def ten(s, k, tu=UP, tl=LO, upper=True, lower=True):      # "10" first, then "MPH", 4.8 m on, as the reader comes to them
        if upper: W.append(['10', s + 2.4, tu, '-s', k]); W.append(['MPH', s - 2.4, tu, '-s', k])
        if lower: W.append(['10', s - 2.4, tl, '+s', k]); W.append(['MPH', s + 2.4, tl, '+s', k])
    rhythm = lambda a, b, per, on: [D.append([round(q, 1), round(min(q + on, b), 1), -197.8]) for q in [a + i * per for i in range(int((b - a) / per) + 1)] if b - q > 1]
    D += [[a, b, -197.8] for a, b in ((-567.6, -562.1), (-555.9, -550), (-543.6, -538.4), (-532, -526.3), (-519.6, -511.8), (-457.6, -452.5), (-450, -445), (-441.8, -437.3))] + [[a, b, -198.4] for a, b in ((-385.7, -378.6), (-371.1, -366.6), (-359, -354.3), (-346.8, -342.1))]
    up(-567.6); lo(-511.9); yu(-564.4); yl(-515.3); ten(-554.9, .4, upper=False); ten(-528.5, .4, lower=False)
    up(-457.6); lo(-437.3); yu(-454.4); yl(-442.0)
    B.append([-385.7, -201.9, -198.4, .6]); B.append([-342.3, -198.4, -194.3, .5]); yu(-383.6, .85, -200.2); yl(-344.4, .85, -196.3); ten(-375.1, .85, -200.2, -196.4); ten(-352.8, .85, -200.2, -196.4)
    rhythm(-300, -138.6, 12.2, 4.6); up(-300, .35); lo(-138.2); ten(-273.8, .35); yl(-142.0, .4)
    rhythm(-98.4, 38, 12.2, 4.6); lo(38.4); yl(34.8); ten(-71.2, .4)
    rhythm(78.4, 154.1, 12.1, 4.6); up(78.4); lo(154.1); yu(82.5); yl(150.3); ten(119, .4)
    rhythm(194.9, 357.6, 12.25, 4.6); up(194.9); lo(357.6); yu(198.4); yl(353.6); ten(221.4, .4); ten(297.3, .4)
    # across the Green Ramp: one lane, both ways
    for k, w in ((1.7, .5), (21, .5), (34, .5), (50.3, .5), (63, .5), (79.1, .5), (92.2, .5), (108.5, .5), (119.7, .5), (135.7, .5)): B.append(['t', -204 - k, -132.1, -128.4, w] if k < 130 else ['line', -130.0, -339.0, -126.2, -340.4, w])
    W += [['YIELD', -130.2, -204 - k, '+t', .7] for k in (4.2, 23.5, 52.7, 81.6, 110.7)] + [['YIELD', -127.3, -342.1, 108.0, .7]] + [['YIELD', -130.2, -204 - k, '-t', .7] for k in (31.8, 60.8, 89.8, 117.3)]
    # past the hangars south of A (roads RD16, RD17) and the road from there to A (RD14, RD15)
    for q, w in ((558.6, .5), (573.2, .3), (597.8, .3), (612.5, .3), (637.3, .3), (652.1, .4), (677.2, .55), (686.0, .55), (710.7, .55)): B.append([q, -124.1, -121.0, w])
    W += [['YIELD', q, -122.6, d, .6] for q, d in ((560.8, '-s'), (649.9, '+s'), (679.5, '-s'), (683.6, '+s'), (713.1, '-s'))]
    B.append(['line', 497.2, -138.4, 496.0, -135.2, .3]); B.append(['line', 533.75, -127.8, 533.25, -124.4, .5]); B.append(['line', -495.1, -390.2, -496.8, -386.4, .5]); W += [['YIELD', 407.6, -194.7, 212.4, .6], ['YIELD', 493.2, -138.3 - .3, 32.4, .5]]
    B.append(['t', -211.8, -403.3, -399.1, .4]); B.append(['line', -498.0, -391.5, -494.7, -390.3, .4])
    return dict(dashes=D, bars=B, words=W, word_size={'YIELD': [2.9, 2.5], '10': [1.0, 2.2], 'MPH': [1.9, 2.2]}, line=.15, colour='white',
                how='seen on the laser picture; the words by likeness with the letters of AC 150/5340-1M at the four cleanest places ("10" best of nine numbers at 4 of 4, "MPH" 0.81, "YIELD" 0.82, "STOP" 0.35); at the worn places the pair of blocks has the same size and distance (words there inf)',
                left_out='four worn blocks at s 536 to 546 on the road past the hangars: nobody can read them')

MEASURED = {
    'by': 'builder W3, 2026-12-25, on the laser picture of 2019 (0.2 m a pixel) turned into the axes of each mark; +-0.1 m; colours from NAIP 2024',
    'hold_bars_how': 'pattern A of AC 150/5340-1M 3.3.4.1 laid on the picture: place, direction, both ends of the solid lines and the phase of the dashes fitted for each of the 23 bars, then looked at one by one',
    'heli_ramp': heli(),
    'surface_signs': [       # centre, size along the reader's right x along his way, reader's heading
        dict(id='ss01', x=-162.04, z=-297.71, w=2.1, d=4.2, read=119.9, kind='location', text='A', h=3.0, text_src='obs'), dict(id='ss02', x=-47.35, z=-227.23, w=2.1, d=4.2, read=299.9, kind='location', text='A', h=3.0, text_src='obs'),
        dict(id='ss03', x=12.56, z=-197.45, w=2.1, d=4.2, read=119.9, kind='location', text='A', h=3.0, text_src='obs'), dict(id='ss04', x=531.16, z=215.28, w=2.05, d=4.1, read=151.9, kind='location', text='A', h=3.0, text_src='obs', note='report D could not read it; turned into its own axes the picture shows the same letter as the other three'),
        dict(id='ss05', x=-170.54, z=-334.0, w=6.2, d=4.6, read=209.9, kind='direction', text='\u2190A\u2192', h=3.7, text_src='obs'), dict(id='ss06', x=2.98, z=-229.0, w=6.8, d=5.0, read=209.9, kind='direction', text='\u2190A\u2192', h=2.75, text_src='obs'),
        dict(id='ss07', x=492.93, z=150.28, w=2.9, d=4.1, read=151.9, kind='direction', text=None, text_src='unknown', note='yellow field with several small dark characters that nobody can read at 0.2 m; report D took it for a black sign')],
    'boundary': dict(how='rows of dashes 1.8 m apart found by their rhythm on the laser picture; side = where the dashes lie seen along the line, 1 right, -1 left; straight = line laid anew where report D had followed the row of text beside it',
        side=dict(NM02=-1, NM03=-1, NM04=-1, NM05=-1, NM06=-1, NM07=1, NM08=1, NM09=1, NM10=-1, NM12=-1), shift=dict(NM12=.1), straight={"NM02": [[-286.36, 60.98], [-216.89, 100.86]], "NM03": [[-385.62, 4.29], [-374.84, 10.66]], "NM04": [[-149.95, 135.88], [-146.24, 136.05], [-144.54, 136.11], [-142.53, 136.22], [-140.9, 136.18], [-139.0, 135.89], [-137.1, 135.59], [-135.38, 135.2], [-131.95, 134.46]], "NM09": [[430.39, 23.89], [435.44, 27.12], [437.09, 28.29], [438.67, 29.55], [440.14, 30.92], [442.94, 33.81], [444.22, 35.37], [444.77, 36.23], [446.71, 39.73], [450.76, 46.64], [454.04, 52.83], [475.97, 95.52], [480.45, 104.46], [493.27, 129.36], [496.17, 134.61], [496.64, 135.51], [498.12, 139.22], [500.59, 143.55], [502.92, 147.98], [504.26, 150.67], [505.94, 154.29], [506.94, 155.98], [507.55, 156.74], [509.58, 158.93], [511.69, 161.04], [513.19, 162.35], [516.3, 164.84], [517.93, 165.96], [521.34, 168.05], [534.34, 175.52], [542.1, 180.09], [629.68, 230.39], [638.4, 235.28], [683.47, 261.16]], "NM05": [[472.72, 451.27], [513.14, 474.31]], "NM06": [[545.69, 503.73], [559.74, 511.85]]}),
    'ramp_edges': dict(how='the two long sides of the Green Ramp are lane edge lines, not boundaries: solid, and dashed (0.95 m in 1.83 m) where taxi lines enter; [from, to] in metres along the line', NM01=[[9.0, 29.6], [40.0, 57.0], [67.0, 86.0], [96.4, 115.6]], NM11=[[0, 18.0], [29.4, 47.6], [61.0, 69.6], [92.4, 108.0], [120.4, 138.5]]),
    'vor_check_point': dict(x=593.08, z=241.97, arrow_heading=205.0, d=3.05, note='arrow points to the VOR OSI (bearing 205.6 deg)'),
    'compass_rose': dict(x=614.09, z=541.1, turn_deg=15.0, ring=[6.25, 7.7], long_points=11.4, short_points=9.0, hub=3.0, n_at=13.9, note='its N points 15 deg east of true north: magnetic north when it was painted'),
    'closed_x': [dict(x=-137.78, z=155.96, size=8.0, arm=1.5, turn=34.0), dict(x=472.17, z=458.99, size=9.5, arm=1.9, turn=53.5)],
    'field_name': dict(text='HAYWARD', heading_of_baseline=60.0, h=19.0, view=[-636.0, -426.0, -9.0], base_q=42.45, moved=[1.2, 1.3], centres=[-0.6, 18.5, 32.5, 53.5, 73.8, 92.8, 110.0]),
    'road_marks': road(),
    'added': dict(how='lines that report D has not, and its lines on the north-east pads laid anew; field axes (s, t); laser = picture of 2019, naip = photograph of 2024 (0.6 m, +-0.4 m)', copies=[['AP047b', 'AP047', 0, -29.1], ['AP046b', 'AP046', 0, 29.4]],
        drop=['w58169877', 'AP085'] + [f'AP{i}' for i in range(112, 125)] + ['AP133', 'AP134', 'AP135', 'AP136', 'AP137', 'AP138'],
        taxi=[['TA1', [[202, 104], [202, 126]]], ['TA2', [[202, 125], [202.7, 128.2], [203.8, 130.9], [205.7, 134.1], [207.9, 136.8], [210.9, 139.5], [215, 141.8], [219.5, 143.8], [225.5, 145.3]]], ['TA3', [[202, 125], [201.4, 128.2], [200.3, 130.9], [198.5, 133.9], [196.4, 136.4], [193.9, 138.6], [190.5, 140.7], [186.5, 143]]],
              ['TA4', [[-455.6, -458], [-451.7, -458.3], [-449.4, -457.4], [-446, -455.5]]],
              ['TA5', [[-434.0, -472.2], [-426.09, -467.37], [-422.61, -465.4], [-403.65, -454.23], [-398.56, -451.07], [-388.14, -445.19], [-374.29, -437.19], [-355.15, -426.28], [-353.51, -425.05], [-352.13, -423.5], [-348.61, -418.62], [-344.06, -412.03], [-340.72, -407.04], [-335.49, -398.52], [-333.53, -395.04], [-331.4, -391.66], [-330.26, -390.01], [-329.03, -388.43], [-326.46, -385.37], [-325.26, -383.82], [-323.01, -380.52], [-320.87, -377.14], [-319.6, -373.6]]]],
        apron=[['AN9', 'white border at the end of the planted strip (naip)', 'white', .3, [[-398.6, -216.4], [-390.5, -216.3], [-388.2, -216.9], [-386.6, -218.2]]], ['AX1', 'other yellow line', 'yellow', .15, [[-294, -275.4], [-291.5, -276.5], [-289.5, -279], [-288.3, -282], [-288, -297]]],
               ['AX2', 'hangar bay mark', 'yellow', .15, [[-48.5, -335.2], [-42.4, -335.2]]], ['AX3', 'hangar bay mark', 'yellow', .15, [[-48.5, -318.2], [-42.4, -318.2]]], ['AX4', 'hangar bay mark', 'yellow', .15, [[-48.5, -301.0], [-42.4, -301.0]]],
               ['AX5', 'square on the apron', 'yellow', .2, [[322.6, -213.3], [328.8, -213.3], [328.8, -207.3], [322.6, -207.3], [322.6, -213.3]]], ['AX6', 'square on the apron', 'yellow', .2, [[343.3, -213.3], [349.4, -213.3], [349.4, -207.3], [343.3, -207.3], [343.3, -213.3]]],
               ['AX7', 'worn white line beside the parked cars', 'white', .15, [[156, -281], [156, -262]]], ['AX8', 'worn white line beside the parked cars', 'white', .15, [[156, -259.5], [156, -252]]], ['AX9', 'worn white line beside the parked cars', 'white', .15, [[152.4, -224.7], [155.6, -224.7]]], ['AX10', 'worn white line beside the parked cars', 'white', .15, [[152.4, -221.8], [155.6, -221.8]]],
               ['AN1', 'new stand line in front of the FBO hangar (naip)', 'yellow', .3, [[316.7, -285.3], [320, -288.6], [325, -292.1], [328.6, -294.1], [331.4, -294.8], [335, -294.3], [337.9, -293.2], [339.1, -292.5], [338.9, -291.1], [338.2, -290], [336.8, -287.9], [334.6, -285.1]]], ['AN2', 'new stand line in front of the FBO hangar (naip)', 'yellow', .15, [[321.4, -288.2], [324.3, -285.4], [327.1, -282.5], [330.4, -279.6]]], ['AN3', 'new stand line in front of the FBO hangar (naip)', 'white', .3, [[316.8, -285], [329.3, -276.8]]],
               ['AP112', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .3, [[196.8, -413.6], [201.2, -411.4], [203.6, -414.5], [207.7, -417.3], [212.3, -419.8], [216.4, -421.6], [219.4, -422.2], [224.1, -422], [228.6, -421.2], [233.2, -419.1], [239.5, -415], [248.6, -408.6], [257.7, -402.9], [265, -398.2], [271.5, -394.2]]],
               ['AP113', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .3, [[195.9, -394.2], [200, -401.8], [203.6, -407.1], [206.8, -409.8], [211.4, -412.7], [215.9, -415], [220.5, -416.1], [224.1, -415.7], [227.7, -414.7], [232.3, -412], [238.6, -408.2], [247.7, -402.3], [257.7, -395.9], [267.3, -389.7]]],
               ['AP124', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .3, [[195.9, -394.2], [198.2, -396.5], [201.4, -397.5], [205, -397.9], [209.1, -397.3], [213.2, -395.6], [217.7, -393.2], [224.1, -388.6], [230.5, -384.1], [235.9, -380.5], [241.4, -377.3], [248.6, -371.8], [254.5, -368.2]]],
               ['AP114', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .2, [[227.7, -414.5], [229, -411.8], [229.2, -409.5], [228.2, -406.8], [226.4, -403.2], [223.6, -398.6]]], ['AP115', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .2, [[238.5, -408.2], [239.4, -405.5], [239.3, -402.7], [238.2, -399.5], [235.9, -396.4], [234.1, -393.6]]],
               ['AP116', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .2, [[247.7, -402.3], [249, -399.5], [249.2, -396.8], [248.5, -394.1], [247.7, -392.3]]], ['AP117', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .2, [[257.7, -395.9], [259.4, -393.6], [259.5, -390.9], [258.8, -387.7], [257.7, -385.5]]],
               ['AP118', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .2, [[259.5, -386.4], [260.9, -384.5], [261.4, -381.8], [260.9, -379.5], [259.5, -377.7]]], ['AP120', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .2, [[219.1, -403.2], [220.9, -405.9], [223.2, -407.3], [226.4, -407.7]]],
               ['AP119', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .3, [[217.5, -400.7], [223.2, -397.3], [228.6, -394.1], [235.9, -389.5], [241.4, -385.9], [248.6, -381.4], [255, -376.8], [257.7, -375.5]]],
               ['AP121', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .2, [[228.6, -405.9], [237.1, -400.6]]], ['AP122', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .2, [[239.5, -399.3], [247.3, -394.1]]], ['AP123', 'stand and guide lines, NE pad 1 (laid 2022-2024)', 'yellow', .2, [[250, -392.7], [257.3, -388]]],
               ['AP133', 'stand and guide lines, NE pad 2 (laid 2020-2022)', 'yellow', .3, [[82, -399.3], [90, -393.9], [97.1, -389.3], [104.3, -384.6], [111.4, -379.6], [118.6, -374.6], [125.7, -369.4], [132.9, -364.6], [140, -359.6], [150, -355.7], [158.5, -350]]], ['AP134', 'stand and guide lines, NE pad 2 (laid 2020-2022)', 'yellow', .3, [[82, -402.9], [90, -397.9], [100.7, -392.1], [107.9, -387.1], [115, -382.1], [125.7, -375], [132.9, -370], [140, -365], [147.1, -360.4]]],
               ['AP135', 'stand and guide lines, NE pad 2 (laid 2020-2022)', 'yellow', .2, [[94.6, -385.4], [86.8, -372.3]]], ['AP136', 'stand and guide lines, NE pad 2 (laid 2020-2022)', 'yellow', .2, [[108.2, -376.4], [100.7, -364.3]]], ['AP137', 'stand and guide lines, NE pad 2 (laid 2020-2022)', 'yellow', .2, [[121.8, -367.5], [113.9, -355]]], ['AP138', 'stand and guide lines, NE pad 2 (laid 2020-2022)', 'yellow', .2, [[135.7, -358.9], [127.9, -346.8]]],
               ['AN4', 'bar across the end of NE pad 2 (naip)', 'yellow', .5, [[142.9, -354], [147.1, -360.7]]], ['AN5', 'stand lines, NE pad 2 (laid 2020-2022)', 'white', .15, [[107.1, -363.2], [110.7, -369.0]]], ['AN6', 'stand lines, NE pad 2 (laid 2020-2022)', 'white', .15, [[134.4, -346.2], [138.4, -351.5]]], ['AN7', 'stand lines, NE pad 2 (laid 2020-2022)', 'white', .15, [[100.8, -376.0], [97.9, -371.0]]], ['AN8', 'stand lines, NE pad 2 (laid 2020-2022)', 'white', .15, [[127.8, -357.8], [124.4, -353.6]]]],
        tees=[[-373.1, -395.0, 'west apron, row G', 330, 'obs'], [-379.7, -384.8, 'west apron, row G', 330, 'obs'], [-452.9, -448.9, 'west apron, new ends of rows A, C, E', 330, 'obs'], [-426.3, -433.6, 'west apron, new ends of rows A, C, E', 330, 'obs'], [-399.9, -418.5, 'west apron, new ends of rows A, C, E', 330, 'obs'],
            [-441.2, -449.1, 'west apron, new ends of rows B, D, F', 150, 'inf'], [-414.9, -433.9, 'west apron, new ends of rows B, D, F', 150, 'inf'], [-388.1, -418.8, 'west apron, new ends of rows B, D, F', 150, 'inf']], cover=[-334.3, -379.4]),          # inf: an aircraft stood there in 2022 and 2024, in line with the row
    'blacked_out': dict(how='old edge and centre lines painted over in black: the darkest lines of the laser picture; field axes (s, t)', w=.45, lines=[
        [[733.43, 122.4], [733.52, 124.4], [733.47, 135.4], [733.41, 139.4], [733.4, 148.4], [733.44, 153.4], [733.38, 159.4], [733.4, 164.4]],
        [[710.9, 145.5], [713.92, 145.55], [715.89, 145.96], [718.81, 146.77], [721.61, 147.96], [724.18, 149.54], [725.86, 150.71], [726.98, 152.43], [727.57, 153.24], [730.63, 158.39], [732.7, 162.95], [733.06, 163.88]],
        [[757.4, 145.51], [754.4, 145.57], [753.4, 145.65], [751.42, 145.88], [750.45, 146.16], [748.56, 146.77], [745.82, 147.91], [744.06, 148.82], [742.43, 149.96], [740.91, 151.23], [740.21, 151.92], [739.63, 152.71], [738.27, 154.17], [737.72, 155.01], [736.78, 156.77], [735.91, 158.57], [734.87, 161.38], [734.26, 163.29]],
        [[711.3, 151.67], [714.29, 151.74], [716.26, 152.11], [717.24, 152.39], [719.82, 153.95], [721.44, 155.12], [722.12, 155.84], [723.35, 157.4], [724.36, 159.1], [724.81, 159.96], [725.62, 161.77], [725.97, 162.69], [726.52, 164.61], [727.19, 167.53], [727.43, 169.52]],
        [[759.5, 151.63], [756.49, 151.77], [753.47, 152], [752.47, 152.21], [750.51, 152.77], [749.55, 153.15], [747.71, 154.05], [746.83, 154.62], [745.19, 155.85], [744.46, 156.59], [743.86, 157.42], [743.4, 158.38], [742.9, 159.26], [741.72, 160.87], [741.07, 161.67], [740.61, 162.58], [739.92, 164.48], [739.43, 166.45], [739.28, 167.46], [739.2, 169.48]],
        [[-87.28, 176.27], [-82.31, 176.89], [-81.33, 177.1], [-79.4, 177.63], [-76.43, 178.15], [-69.78, 180.38], [-65.2, 182.41], [-64.29, 182.84], [-62.54, 183.8], [-60.8, 184.79], [-56.68, 187.64], [-54.44, 189.68], [-52.09, 191.43], [-50.04, 193.58], [-48.77, 195.13], [-46.15, 198.15], [-43.64, 201.27]],
        [[-98.01, 182.52], [-91.02, 182.68], [-89.03, 182.83], [-86.06, 183.26], [-78.2, 184.81], [-76.28, 185.4], [-71.54, 187.01], [-67.92, 188.75], [-66.13, 189.65], [-63.5, 191.11], [-61.81, 192.21], [-60.26, 193.49], [-58.05, 195.53], [-53.89, 199.86], [-52.57, 201.37], [-50.66, 203.69]],
        [[-58.66, 160.7], [-58.85, 164.7], [-58.85, 165.7], [-58.72, 167.7], [-58.67, 169.7], [-58.72, 172.7], [-58.67, 173.7], [-57.84, 178.63], [-57.03, 181.52], [-56.69, 182.47], [-55.91, 184.31]],
        [[-51.7, 167.7], [-51.59, 168.7], [-51.57, 169.72], [-51.46, 170.72], [-50.94, 172.67], [-50.06, 175.56], [-47.56, 181.05], [-46.61, 182.82]],
        [[361.1, -186.92], [370.1, -186.97], [375.1, -186.92], [398.1, -186.93], [402.1, -186.77], [405.11, -186.54], [406.13, -186.39], [408.11, -186.01], [410.06, -185.56], [411.01, -185.26], [411.97, -184.87], [412.9, -184.42], [414.77, -183.71], [415.74, -183.39], [417.59, -182.57], [418.42, -182], [419.19, -181.31], [420.02, -180.74]],
        [[366.75, -194.1], [385.75, -194.07], [388.74, -194.01], [391.7, -193.75], [392.71, -193.71], [393.73, -193.75], [394.73, -193.69], [396.71, -193.36]],
        [[337.12, -162.37], [337.94, -163.02], [338.77, -163.61], [340.75, -164.24]], [[348, -164.31], [352.75, -164.31]], [[360.3, -164.3], [365.2, -164.3]], [[372.4, -164.27], [377.4, -164.27]],
        [[384.24, -164.23], [386.1, -163.38], [387.58, -161.98]], [[335.9, -156], [335.91, -151]], [[335.87, -143.6], [335.87, -139]], [[388.11, -155.5], [388.1, -152.8]],]),
    'moved_marks': dict(how='best place of the drawn mark on the laser picture', covers={1: [-75.69, -448.05], 3: [81.06, -372.6], 4: [97.4, -361.72]}, south_pads=[.15, .25]),
    'disc_z': dict(x=-582.34, z=-131.98, d=8.7, ring=9.6, inner_circle_d=2.8),
}
FIT = 'out/phase4/work_w3/holds_fit.json'


# line -> (which of its points stay, straight piece put into the gap), field axes
# the two lead lines that cross the threshold bar of 28L: read between the stripes (+-0.3 m)
_a = [(733.4, 81.8), (733.3, 78), (732.6, 73.2), (731, 69), (729, 65.2), (726.6, 62.3), (724, 60), (722, 58.7), (719.5, 57.4), (715, 56.0), (711, 55.5), (706, 55.3), (649.6, 55.3)]
LEADS = {'LL18': _a, 'LL17': [(a, 107.7 - b) for a, b in _a]}
# the straight part of a lead line beside the centre line, where the walk along the picture was led away: dark old asphalt under LL27, the last metres after the paint of LL14 and LL15 ends (report D ran on to
# the next stripe). Read on the laser picture of 2019, +-0.1 m: runway, metres along it where the straight part begins and where the paint ends, metres to the right of its centre line
LEAD_BESIDE = {'LL27': ('10L', 472.0, 411.7, -1.15), 'LL14': ('10R', 1140.4, 1171.6, -1.42), 'LL15': ('10R', 1544.5, 1605.4, -1.42)}
def beside(t):
    if t['id'] not in LEAD_BESIDE: return t['pts']
    end, a, b, off = LEAD_BESIDE[t['id']]; A = F.rwy_axis(end); o, u, n = A['origin'], A['dir'], A['right']; al = lambda p: (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1]; W = lambda k: [o[0] + u[0] * k + n[0] * off, o[1] + u[1] * k + n[1] * off]
    P = t['pts'] if (al(t['pts'][0]) - al(t['pts'][-1])) * (a - b) > 0 else t['pts'][::-1]      # from the taxiway toward the runway
    return [p for p in P if (al(p) - a) * (b - a) < 0] + [W(a), W(b)]
V_LINES = {'w204801043': (lambda a, b: not (301.5 < a < 345 and -176.5 < b < -171), [(302, -175.5), (344, -175.5)]), 'w58169875': (lambda a, b: b > -160.5, None),
           'w58170922': (lambda a, b: not (a < 988 and a > 955 and b < 60), None), 'w490634600': (lambda a, b: not (a > 955 and b > 46), None),
           'w1372203780': (lambda a, b: a < -126.5, None), 'w1372203781': (lambda a, b: a < -126.5, None), 'w1372203782': (lambda a, b: a < -126.5, None), 'w1372203783': (lambda a, b: a < -125.5, None)}
# the two north-east pads were painted after the laser survey: read on NAIP 2024 (stand lines of pad 2 and the road also on NAIP 2022, when no aircraft stood on them), the long lines then laid on the middle of the
# paint by its brightness across, and all moved by what the photographs stand off the survey there (2024: +0.18, +0.18 m; 2022: +0.11, +0.21 m in x and z, measured on 485 points of lines the laser saw); field axes, +-0.2 m
PADS = {
    'AN13': [(86.9, -368.9), (88.6, -370), (93.6, -371.5), (95.8, -369.8), (96.6, -368.9), (96.95, -368.13)], 'AN14': [(93.6, -371.5), (98, -378.2)],
   
    'AP112': [(197.55, -413.84), (199.21, -412.73), (200.8, -411.56), (205.35, -415.41), (208.64, -417.68), (212.17, -419.56), (215.77, -421.26), (217.66, -421.81), (219.57, -422.22), (221.56, -422.22), (223.53, -422.15), (225.5, -421.87), (229.41, -421.07), (231.22, -420.27), (232.99, -419.37), (234.63, -418.23), (264.92, -398.79), (269.95, -395.52), (271.4, -394.17), (271.71, -393.81)],
    'AP113': [(196.36, -393.88), (198.46, -397.29), (200.45, -400.76), (202.76, -403.92), (204.05, -405.42), (206.81, -408.31), (209.82, -410.96), (211.47, -412.1), (213.16, -413.16), (214.98, -414.01), (218.65, -415.52), (220.59, -415.85), (222.55, -415.85), (224.53, -415.69), (226.47, -415.22), (228.35, -414.59), (231.8, -412.59), (233.49, -411.53), (238.49, -408.2), (256.99, -396.3), (263.75, -392.02), (267.59, -389.44)],
    'AP114': [(227.98, -415.08), (228.73, -413.21), (229.17, -411.23), (229.06, -409.2), (228.43, -407.28), (227.43, -405.53), (225.25, -402.18), (223.42, -399.13)],
    'AP115': [(238.58, -408.13), (239.28, -406.25), (239.41, -404.28), (238.98, -402.33), (238.2, -400.48), (237.24, -398.72), (236.22, -396.99), (234.24, -394.1)],
    'AP116': [(248.23, -401.91), (249, -400.07), (249.3, -398.09), (249.2, -396.09), (248.6, -394.16), (247.17, -391.6)],
    'AP117': [(258.12, -395.71), (259.04, -393.94), (259.54, -392.01), (259.54, -390.01), (259.14, -388.02), (258.35, -386.16), (257.7, -385.16)],
    'AP118': [(260.15, -386.33), (261.35, -384.33), (261.75, -382.23), (261.35, -380.03), (260.35, -378.43)],
    'AP119': [(217.76, -400.51), (221.18, -398.43), (227.88, -394.05), (231.19, -391.81), (239.62, -386.44), (242.91, -384.16), (248.05, -381.06), (252.94, -377.57), (256.43, -375.31)],
    'AP120': [(220.45, -405.03), (222.45, -406.53), (224.65, -407.43), (226.55, -407.83)], 'AP121': [(228.85, -405.93), (232.85, -403.53), (237.15, -400.73)],
    'AP122': [(239.65, -399.03), (243.35, -396.63), (247.05, -394.13)], 'AP123': [(250.15, -392.43), (254.05, -389.93), (257.45, -387.53)],
    'AP125': [(217.95, -400.33), (217.55, -401.43), (220.05, -404.63), (223.55, -403.03), (225.35, -405.13), (226.55, -407.83)], 'AP126': [(257.25, -384.33), (259.95, -385.93)],
    'AN15': [(256.45, -374.93), (258.15, -375.03), (260.35, -378.43)], 'AP127': [(228.85, -405.93), (226.55, -401.53), (229.45, -398.33), (233.55, -396.33), (235.65, -398.93), (237.15, -400.73)],
    'AP128': [(229.45, -398.33), (227.45, -394.63)], 'AP129': [(239.65, -399.03), (236.55, -394.73), (239.25, -391.63), (243.55, -389.73), (245.65, -392.23), (247.05, -394.13)],
    'AP130': [(239.25, -391.63), (237.45, -388.13)], 'AP131': [(249.65, -392.63), (246.85, -388.33), (249.65, -385.03), (253.55, -383.03), (255.65, -385.63), (257.25, -387.53)],
    'AP132': [(249.65, -385.03), (247.65, -381.53)], 'AP137': [(114.25, -355.13), (122.15, -367.53)], 'AP138': [(128.05, -346.53), (135.75, -358.83)],
    'AP142': [(96.95, -368.13), (97.85, -364.13), (98.65, -361.93), (99.45, -360.83)],
    'AN10': [(99.45, -360.83), (100.15, -361.33), (103.55, -362.03), (107.15, -363.03), (109.75, -360.73), (110.65, -359.83), (111.25, -356.63), (112.25, -353.83), (113.05, -352.33)],
    'AN11': [(113.05, -352.33), (113.95, -352.23), (117.15, -353.03), (120.55, -354.03), (123.55, -352.43), (124.25, -350.43), (125.15, -347.23), (126.05, -344.83), (126.65, -343.63)],
    'AN12': [(126.65, -343.63), (127.45, -343.83), (131.45, -344.93), (134.55, -345.83)], 'AN5': [(107.15, -363.03), (111.15, -368.83)], 'AN8': [(123.55, -352.43), (127.95, -358.13)],
    'AN6': [(134.55, -345.83), (138.65, -351.53)],
    'RD29': [(80.38, -386.57), (82.82, -374.96), (83.4, -373.12), (84.38, -371.47), (85.67, -370.02), (87.09, -368.69), (88.7, -367.58), (112.2, -352.37), (118.96, -348.08), (127.49, -342.87), (134.95, -337.93)],
    'RD30': [(74.32, -396.09), (77.58, -380.42), (78.72, -374.52), (79.23, -372.55), (80.04, -370.66), (80.99, -368.88), (82.2, -367.24), (83.68, -365.85), (85.33, -364.71), (93.7, -359.24), (110.56, -348.47), (122.28, -340.84), (125.75, -338.88), (127.72, -337.61), (132.6, -334.4)],
}
# tips of the Ys on the laser picture (field axes), what the map drew round them is taken out within r; True: the legs end in the tip, False: other lines go on from there
Y_TIPS = {'w204801039': ((-123.1, -117.4), 1.6, False), 'w204801040': ((-322.0, -117.8), 1.6, False), 'w204798823': ((322.3, -159.3), 3.2, True), 'w204798824': ((733.45, 122.5), 4.5, True), 'w204798828': ((733.25, -17.7), 3.4, True),
          'w204801019': ((-123.2, -163.3), 2.2, True), 'w204801021': ((210.25, -163.1), 2.6, True), 'w204801030': ((-115.6, -193.8), 7.0, True), 'w1366756202': ((733.45, -57.4), 3.2, True)}
Y_LEGS = {'w204801030': ([(-112.8, -186.2), (-113.9, -188.4), (-114.8, -190.7), (-115.3, -192.2)], [(-116.1, -191.9), (-116.7, -189.7), (-117.7, -187.4)])}
CROSS_A = [(-123.1, -164.5), (-122.5, -168), (-121.5, -172), (-120.5, -175.5), (-119, -179.5), (-117.75, -183), (-117, -185.4), (-116.5, -189), (-116.1, -191.6), (-115.6, -193.9)]          # the way across A at the Green Ramp, white between black borders
PADS_GONE = ('AP035', 'AP082', 'AP139', 'AP140', 'AP141')          # AP035: the edge of a patch, AP082: the edge of the yellow field; the others: second tracings of AN5, AN8, AN6
# The aprons looked at once more tile by tile (14 pixels a metre, laser picture beside the drawn lines, NAIP 2024 where it is newer); field axes
GONE = {'d_apron': ('AP055 AP124 AP014 AP016 AP017 AP018 AP019 AP020 AP026 AP028 AP029 AP030 AP031 AP052 AP057 AP058 AP067 AP069 AP071 AP074 AP075 AP078 AP081 AP083 AP087 AP088 AP089 AP096 AP099').split(),       # stalls traced by hand (drawn anew below), edges of patches, of a planter, of the yellow fields, second tracings
        'd_edge': ('EL011', 'EL010_1', 'EL014', 'EL029', 'EL159')}                                              # a joint of the paving blocks, a stray end, the edge of a patch, the wall round the planted island
ANEW = {'AP015': [(-224.4, -346.3), (-224.6, -344.6), (-225.0, -342.6), (-225.3, -339.9)], 'w204801033': [(-338.2, -175.6), (-303, -175.6)], 
        'w490634609': [(-390.3, -592.9), (-520.2, -367.8), (-577.1, -269.2), (-578.1, -267.4), (-578.5, -266.5), (-579, -265.1), (-579.8, -263.3), (-581.2, -260.7), (-582.2, -258.4), (-582.9, -256.5), (-583.4, -255.1), (-583.9, -253.2), (-585.3, -247.3), (-585.5, -246.3), (-585.6, -244.4), (-585.6, -199.3)]}
KEEP = {'w204798825': lambda a, b: b > -393.6 and not (a > 198 and b < -355), 'AP098': lambda a, b: b < -455.2, 'AP092': lambda a, b: a > 320 and b > -228.5, 'AP095': lambda a, b: 321 < a < 412, 'w204802920': lambda a, b: a > -303.5, 'w1366756210': lambda a, b: b > 160, 'EL151': lambda a, b: not -314.5 < b < -285,
        'w58170416': lambda a, b: not -641 < a < -619, 'EL049': lambda a, b: b < 118.5, 'EL047': lambda a, b: not (a < -800 and b < 147.6)}
ENDS = {'w204798825': [(196.3, -394.4), (197.71, -395.76), (199.34, -396.7), (201.22, -397.34), (203.19, -397.64), (205.16, -397.83), (209.12, -397.28), (212.86, -395.87), (214.67, -394.98), (218.19, -393.06), (226.44, -387.4), (234.82, -381.96), (238.22, -379.93), (241.52, -377.61), (248, -372.9), (254.4, -368.3)],
        'TA3': [(183.2, 144.4), (179.5, 145.15), (176, 145.35)], 'EL049': [(-831.6, 125), (-834.8, 130), (-838, 135), (-840, 138.1)], 'EL047': [(-843.1, 143.2), (-841.3, 140.1), (-840, 138.1)], 'w1366756210': [(336.6, 154.9), (335.2, 152.6), (333.9, 151.0), (333.3, 150.4)], 'AP108': [(-451.9, -460.3), (-453.3, -461.8)]}      # added at the end that lies nearer
GUTTER = [[(-269.4, -394.2), (-187.1, -537.2), (-186, -540.6)], [(-184.2, -501.3), (-103.9, -454.8)]]          # concrete gutters in the lanes between the FBO hangars: bright band 1.2 to 1.5 m wide, measured on the laser picture
W_ = lambda a, b: (a * C - b * S, a * S + b * C)
PALE = 'pale line along the border of the lane (worn edge line or joint, not decided)'
MORE = [  # id, kind, colour, width, obs or inf, points
    *[(f'ST{i:02d}', 'car stall', 'white', .12, 'obs', [(a, -351.9), (a, -346.5)]) for i, a in enumerate((-227.2, -224.4, -214.9, -212.2, -209.4, -162.7, -149.3, -146.4, -143.6, -140.8, -138.0, -135.1, -132.3))],
    *[(f'SU{i:02d}', 'car stall', 'white', .12, 'obs', [(a, -351.9), (a, -346.85), (a + .72, -346.85), (a + .72, -351.9)]) for i, a in enumerate((-159.9, -156.3, -152.8))],
    ('ST13', 'car stall', 'white', .12, 'obs', [(-342.45, -307.1), (-342.45, -301.6)]),
    ('SX0', 'hatched field at the foot of the stairs', 'yellow', .2, 'obs', [(-221.65, -352), (-221.65, -346.4), (-217.7, -346.4), (-217.7, -352)]),
    *[(f'SX{i + 1}', 'hatched field at the foot of the stairs', 'yellow', .2, 'obs', p) for i, p in enumerate(([(-221.5, -347.9), (-220.2, -346.5)], [(-221.5, -349.3), (-218.9, -346.5)], [(-221.2, -350.4), (-217.8, -346.8)], [(-219.7, -350.3), (-217.8, -348.3)], [(-218.6, -350.7), (-217.8, -349.9)]))],
    ('SX6', 'stop mark of a stand', 'yellow', .35, 'obs', [(-220.4, -345.8), (-219, -345.8)]),
    *[(f'SM{i:02d}', 'stop mark of a stand', 'yellow', .35, 'obs', [(a - .62, b), (a + .62, b)]) for i, (a, b) in enumerate(((-251.1, -312.3), (-220.2, -312.2), (-205, -312.2), (-189.7, -312.2), (-174.5, -312.2), (-159.3, -312.2), (-144.1, -312.2), (-271.9, -339.9), (-241.4, -339.85), (-179.7, -340.1), (-195.5, -339.7)))],
    ('AX19', 'taxi-through stand, Green Ramp north', 'yellow', .15, 'obs', [(-195.5, -344), (-195.5, -339.7)]),
    ('AX11', 'lead-in to a hangar door', 'yellow', .15, 'obs', [(-109.9, -459.2), (-108.35, -459.35), (-106.85, -459.97), (-105.45, -461.08), (-104.25, -462.7), (-103.2, -464.6), (-102.2, -466.55)]),
    ('AX12', 'old line', 'yellow', .15, 'obs', [(-438, -450.5), (-424.5, -443.2)]),
    ('AX13', 'bar across the lane', 'pale', .45, 'obs', [(359.95, -207.43), (362.75, -211.53)]),
    ('AX14', PALE, 'pale yellow', .15, 'inf', [(162, -344.5), (161.8, -336), (162.1, -328)]), ('AX15', PALE, 'pale yellow', .15, 'inf', [(163.85, -310.6), (163.75, -302), (163.75, -290), (163.65, -262)]),
    ('AX17', 'lane end curve, Green Ramp', 'yellow', .15, 'obs', [(-306.2, -244.7), (-303.65, -245.5), (-301.35, -246.05), (-299, -246.45)]), ('AX18', 'lane end curve, Green Ramp', 'yellow', .15, 'obs', [(-302.3, -216.4), (-300, -216.8), (-297.5, -217.15)]),
    ('BX0', 'side of the box with a cross', 'pale', .15, 'obs', [(-340.4, -435.4), (-347.9, -422.5)]),
    ('BX1', 'box with a cross (laser 2019, hardly seen in 2024)', 'white', .15, 'obs', [(-347.9, -422.5), (-353.1, -425.6), (-346.1, -438.4)]), ('BX2', 'box with a cross (laser 2019, hardly seen in 2024)', 'white', .12, 'obs', [(-340.5, -434.9), (-352.7, -426)]),
    ('BX3', 'box with a cross (laser 2019, hardly seen in 2024)', 'white', .12, 'obs', [(-346.2, -437.7), (-347.7, -422.8)]),
    ('WL1', 'border line of the hangar lane', 'white', .15, 'obs', [(518.3, -219.4), (506.3, -219.4), (503.1, -214.4), (503.0, -146.3), (497.2, -137.0)]),
    *[(f'HD{i:02d}', 'short lines at a hangar wall', 'white', .12, 'obs', [(a, t), (b, t)]) for i, (a, b, t) in enumerate(((122.1, 124.7, -288.7), (122.3, 124.7, -287.3), (122.1, 124.7, -285.9), (120.8, 125.2, -250.2), (120.9, 125.2, -248.9), (120.6, 125.2, -247.5),
        (533.2, 536.9, -159.8), (533.2, 537.0, -158.45), (533.6, 536.7, -157.0), (670.4, 676.2, -136.3), (670.6, 676.2, -134.9), (670.4, 676.2, -133.4), (613.4, 618.1, -179.6)))],
]
# West apron: NAIP 2022 and 2024 show its old taxi lines painted over in black (the laser of 2019 still sees them yellow); what stays yellow is split off
def west_apron(f, st, W):
    black = []
    for k, i, yellow in (('d_taxi', 'w58169733', lambda a, b: a > -321 and b > -373.6), ('d_taxi', 'w1366756194', lambda a, b: b > -401), ('d_apron', 'AP072', lambda a, b: b > -403.8)):
        t = [t for t in f[k] if t['id'] == i][0]; q = [st(*p) for p in t['pts']]; y = [yellow(*p) for p in q]; n = y.index(True) if not y[0] else y.index(False); a, b = q[:n + (1 if not y[0] else 0)], q[n - (1 if y[0] else 0):]
        if y[0]: a, b = b, a
        t['pts'] = [W(*p) for p in b]
        if i != 'w1366756194': black.append((i + 'k', [W(*p) for p in a]))          # that end stands on the map alone
    for k in ('d_taxi', 'd_apron'):
        for t in f[k]:
            if t['id'] in ('w204801048', 'TA4', 'AP108', 'AP109', 'AP110', 'AX12'): black.append((t['id'] + 'k', t['pts']))
        f[k] = [t for t in f[k] if t['id'] not in ('w204801048', 'w289829585', 'w289829586', 'TA4', 'AP108', 'AP109', 'AP110', 'AX12')]
    over = {'AP109k': -435.3, 'AP110k': -420.0}                                       # traced past the line they start from
    f['w3_west_black'] = [dict(id=i, pts=[q for q in p if st(*q)[1] > over.get(i, -1e9) and (i != 'w58169733k' or st(*q)[0] < -325)]) for i, p in black]
TAXI2 = {'TA6': [(-467.2, -469.6), (-464.5, -470.4), (-461.6, -471.85), (-460.2, -473.35), (-458.4, -477.4), (-453.2, -486.5), (-450.4, -491.3)]}          # a second line beside the centre line, from the west hangars
def jl(p): return json.load(open(p))
def rnd2(v): return round(v, 2)
def dense(pts, step=.25):          # a straight line has two points only: a cut by points would throw the whole piece away
    out = [pts[0]]
    for a, b in zip(pts, pts[1:]): n = max(1, math.ceil(math.dist(a, b) / step)); out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(1, n + 1)]
    return out
def plain(o):          # src and *_src hold obs, inf or null and nothing else; the words of the report that say how go beside them as <key>_how
    if isinstance(o, list): [plain(v) for v in o]
    if isinstance(o, dict):
        for k in list(o):
            v = o[k]
            if isinstance(k, str) and (k == 'src' or k.endswith('_src')) and isinstance(v, str) and v not in ('obs', 'inf'): o[k] = v[:3] if v[:3] in ('obs', 'inf') else None; o[k + '_how'] = v
            else: plain(v)
def take():
    P = ROOT + '/out/phase4/'; c, d, a = jl(P + 'signs_lights.json'), jl(P + 'paint_parking.json'), jl(P + 'heights/objects_lidar.json')
    keep = lambda o, ks: {k: o[k] for k in ks if k in o and o[k] is not None}
    f = {'what': 'trimmed copy of the fact reports A, C and D of phase 4 and of the measurements of builder W3; made by tools/signs/build_data.py --take', 'frames': 'c_* and a_* as in the reports (laser frame); d_* and w3_* on the FAA survey'}
    f['c_signs'] = [keep(s, ('id', 'kind', 'x', 'z', 'read_heading_deg', 'len_m', 'top_m', 'modules', 'side', 'size_class', 'lit', 'hold', 'text_src', 'pos_src', 'for_landing', 'panel_h_m')) | {'panels': [[p['type'], p['show']] for p in s['panels']] if s['panels'] else None, 'laser': s.get('lidar_object') is not None or 'lidar' in s['evidence']} for s in c['signs']]
    f['c_painted_hold_signs'] = [keep(s, ('id', 'hold', 'taxiway', 'x', 'z', 'width_m', 'depth_m', 'read_heading_deg', 'text')) for s in c['painted_hold_signs']]
    lk = ('id', 'runway', 'x', 'z', 'role', 'group', 'src'); f['c_runway_edge_lights'] = [keep(l, lk) | {'c': [l['colour'][k] for k in l['colour']], 'seen': [k[13:] for k in l['colour']]} for l in c['runway_edge_lights']]
    f['c_threshold_end_lights'] = [keep(l, lk) | {'c': [l['colour'][k] for k in l['colour']], 'seen': [k[13:] for k in l['colour']]} for l in c['threshold_end_lights']]
    f['c_taxiway_lights'] = [keep(l, ('id', 'way', 'x', 'z', 'kind', 'src')) for l in c['taxiway_lights']]
    f['c_reil'] = [keep(l, ('end', 'beam_heading_deg', 'tilt_up_deg', 'x', 'z', 'top_m', 'size_along_m', 'size_across_m')) for l in c['reil']]
    f['c_vasi_papi'] = [keep(l, ('system', 'end', 'bar', 'unit', 'aim_deg', 'glide_deg', 'x', 'z', 'top_m', 'size_along_m', 'size_across_m')) for l in c['vasi_papi']]
    f['c_cabinets'] = c['cabinets']; f['c_wind'] = [keep(l, ('id', 'x', 'z', 'lit', 'mast_top_m', 'sock_len_m', 'throat_d_m', 'size', 'src')) for l in c['wind_indicators']]
    sc = c['segmented_circles']; f['c_circle'] = keep(sc['main'], ('x', 'z', 'disc_radius_m', 'centreline_radius_m', 'segment_len_m', 'segment_width_m')) | {'bars': [[i['strip_bar_world'], i['arm_world']] for i in sc['main']['indicators']]}
    f['c_circle2'] = keep(sc['second'], ('x', 'z', 'disc_radius_m')) | {'bars': [[i['strip_bar_world'], i['arm_world']] for i in sc['second']['indicators']]}
    f['c_beacon'] = keep(c['beacon'], ('fpm', 'candela_white', 'green_factor', 'beam_centre_deg'))
    f['a_poles'] = [keep(n, ('x', 'z', 'top_h', 'head_dx_dz', 'what', 'kind')) for n in a['named'] if n['kind'] == 'pole']
    f['a_station'] = [keep(n, ('x', 'z', 'top_h', 'parts')) for n in a['named'] if n['kind'] == 'weather_station'][0]; f['a_mast'] = [n for n in a['named'] if n['kind'] == 'instrument_mast'][0]
    f['a_circle'] = keep(a['segmented_circle'], ('centre', 'segments', 'radius_to_segment_middle', 'segment_length', 'segment_width', 'segment_middle_hdg')); f['a_beacon'] = keep(a['tower']['beacon'], ('x', 'z', 'top_h', 'low_h', 'diameter'))
    f['a_papi_cabinet'] = [keep(n, ('x', 'z', 'top_h', 'length', 'width', 'axis_hdg')) for n in a['infield'] if n['kind'] == 'papi_cabinet']
    r = lambda pts: [[round(x, 2), round(z, 2)] for x, z in pts]
    f['d_taxi'] = [dict(id=t['id'].replace('osm:way/', 'w'), pts=r(t['pts']), src=t['src'], status=t['status'], share=t['painted_share']) for t in d['taxi_lines']]
    f['d_lead'] = [dict(id=t['id'], pts=r(t['pts']), src=t['src']) for t in d['lead_lines']]
    f['d_edge'] = [dict(id=t['id'], pts=r(t['pts']), style=t['style'], src=t['src']) for t in d['edge_lines']['lines']]
    f['d_boundary'] = [dict(id=t['id'], pts=r(t['pts']), src=t['src']) for t in d['non_movement_boundary']['lines']]; f['d_boundary_texts'] = [[p['x'], p['z']] for p in d['non_movement_boundary']['small_texts']['at']]
    f['d_roads'] = [dict(id=t['id'], pts=r(t['pts']), src=t['src']) for t in d['vehicle_roads']['lines']]
    f['d_heli_lanes'] = [dict(id='HL%02d' % i, pts=r(t['pts'])) for i, t in enumerate(d['helicopter_marks']['helicopter_ramp']['lines']) if t['colour'] == 'yellow']
    f['d_apron'] = [dict(id=t['id'], kind=t['kind'], colour=t['colour'], pts=r(t['pts']), src=t['src'], dashed=bool(t.get('dashed')) or t['id'] == 'AP094') for t in d['apron_lines']['lines']]; f['d_apron_discs'] = [[p['x'], p['z']] for p in d['apron_lines']['small_discs']['at']]
    o = d['other_marks']; f['d_other'] = {k: o[k] for k in ('enhanced_centreline', 'a1_painted_hold_sign', 'run_up_bars_28L', 'circled_covers')}; h = d['helicopter_marks']; f['d_heli_other'] = {k: h[k] for k in ('green_ramp_circle', 'south_area', 'disc_ne_pad')}
    f['d_new_buildings'] = d['pavement']['changed_since_the_pictures']['rings']
    f['d_tees'] = [dict(id=p['id'], x=p['x'], z=p['z'], hdg=p['heading'], row=p['tee']['row'], fam=p['tee']['family']) for p in d['parking']['places'] if p.get('tee')]; f['d_tee_families'] = {k: keep(v, ('half_bar_m', 'stem_m', 'nub_ahead_m', 'line_width_m')) for k, v in d['parking']['tee_templates'].items()}
    f['d_runway_figures'] = d['runway_figures']
    H = jl(ROOT + '/' + FIT)
    for b in H:
        if b['i'] == 5: b['u1'] = 22.9            # by eye: the right end lies beyond the window of the fit
    f['w3_measured'] = MEASURED; f['w3_hold_bars'] = [dict(id=b['id'], twy=b['twy'], rwy='10L/28R' if b['id'] == 'osm:node/12658043097' else b['rwy'], x=b['x'], z=b['z'], dir=b['dir_deg'], u0=b['u0'], u1=b['u1'], dash=b['dash']) for b in H]
    if os.path.exists(P + 'work_w3/refined.json'):                                   # tools/signs/refine_lines.py: the same lines, laid smoothly
        R = jl(P + 'work_w3/refined.json'); f['w3_dash'] = R.pop('_dash', {}); E = R.pop('_edges', []); r2 = lambda pts: [[round(a, 2), round(b, 2)] for a, b in pts]; n = 0
        for k in ('d_taxi', 'd_lead', 'd_edge', 'd_boundary', 'd_roads', 'd_heli_lanes', 'd_apron'):
            for t in f[k]:
                if t['id'] in R: t['pts'] = r2(R[t['id']]); n += 1
                if t['id'] in ('RD11', 'RD26'): t['src'] = 'obs'
            if k == 'd_roads': f[k] += [dict(id=i, pts=r2(R[i]), src='obs') for i in ('RD04b', 'RD12b')]
            if k == 'd_roads': f[k] = [t for t in f[k] if t['id'] not in ('RD24', 'RD25', 'RD28')]         # now the south ends of RD12 and RD13
        A, W = MEASURED['added'], lambda a, b: [rnd2(a * C - b * S), rnd2(a * S + b * C)]
        for new, old, ds, dt in A['copies']: q = [t for t in f['d_apron'] if t['id'] == old][0]; o = W(ds, dt); f['d_apron'].append(dict(q, id=new, pts=[[rnd2(x + o[0]), rnd2(z + o[1])] for x, z in q['pts']]))
        for i, pts in A['taxi']: f['d_taxi'].append(dict(id=i, pts=[W(*p) for p in pts], src='obs', status='open', share=1.0))
        drop = set(A['drop']); f['d_apron'] = [t for t in f['d_apron'] if t['id'] not in drop] + [dict(id=i, kind=k, colour=c, w=w, pts=[W(*p) for p in pts], src='obs', dashed=False) for i, k, c, w, pts in A['apron']]; f['d_taxi'] = [t for t in f['d_taxi'] if t['id'] not in drop]
        for s_, t_, row_, h_, o_ in A['tees']: p = W(s_, t_); f['d_tees'].append(dict(id=f'W3_{s_}', x=p[0], z=p[1], hdg=h_, row=row_, fam='west', src=o_))
        p = W(*A['cover']); f['d_other']['circled_covers']['at'].append(dict(x=p[0], z=p[1]))
        if E: f['d_edge'] = [t for t in f['d_edge'] if t['style'] != 'solid'] + [dict(id=t['id'], pts=r2(t['pts']), style='solid', src='obs') for t in E]
        V = MEASURED['moved_marks']
        for i, p in V['covers'].items(): q = f['d_other']['circled_covers']['at'][i]; q['x'], q['z'] = p
        for q in f['d_heli_other']['south_area']['small_pads'] + [f['d_heli_other']['south_area']['large_pad']]: q['x'] = rnd2(q['x'] + V['south_pads'][0]); q['z'] = rnd2(q['z'] + V['south_pads'][1])
        for t in f['d_lead']:
            if t['id'] in LEADS: t['pts'] = [W(*p) for p in LEADS[t['id']]]; t['src'] = 'obs'
            if t['id'] == 'LL28': t['pts'].append(W(-43.2, -99.9))                             # faint, but it runs on as far as its neighbour across the centre line
        for i, (cond, new) in V_LINES.items():                                          # stretches where the report's line leaves the paint
            t = [t for t in f['d_taxi'] if t['id'] == i][0]; q = [[rnd2(v) for v in p] for p in dense(t['pts']) if cond(*st(*p))]
            if new: a0, a1 = new[0][0], new[1][0]; k = next(j for j in range(1, len(q)) if st(*q[j - 1])[0] < a0 and st(*q[j])[0] > a1 and abs(st(*q[j])[1] - new[0][1]) < 1); q = q[:k] + [W(*p) for p in new] + q[k:]
            t['pts'] = q
        f['d_apron'] = [t for t in f['d_apron'] if t['id'] not in PADS_GONE]; box = [t for t in f['d_apron'] if t['id'] == 'AP142'][0]
        for i, pts in PADS.items():
            t = [t for t in f['d_apron'] + f['d_roads'] if t['id'] == i] or [dict(box, id=i)]; t[0]['pts'] = [W(*p) for p in pts]
            if t[0]['id'] not in {t['id'] for t in f['d_apron'] + f['d_roads']}: f['d_apron'].append(t[0])
        f['d_edge'] = [t for t in f['d_edge'] if t['id'] not in ('EL011', 'EL010_1')]; t = [t for t in f['d_edge'] if t['id'] == 'EL010'][0]; t['pts'] = [p for p in t['pts'] if st(*p)[0] > 752]       # a joint of the paving blocks; the end that bent away from the paint
        for t in f['d_roads']:                                      # the ends of three roads, on the laser picture
            e = {'RD12': (-494.6, -388.9), 'RD13': (-496.3, -386.0), 'RD14': (497.2, -138.3), 'RD15': (496.0, -135.3)}.get(t['id'])
            if e: q = [st(*p) for p in t['pts']]; t['pts'] = [W(*e)] + t['pts'] if math.dist(q[0], e) < math.dist(q[-1], e) else t['pts'] + [W(*e)]
        for k, ids in GONE.items(): f[k] = [t for t in f[k] if t['id'] not in ids]
        for t in f['d_taxi'] + f['d_apron'] + f['d_edge']:
            q = [st(*p) for p in t['pts']]; i = t['id']
            if i in ANEW: q = ANEW[i]
            if i in KEEP:
                cut_ = KEEP[i]; q = dense(q); new = {'EL151': [(186.6, -314.4), (186.55, -285.2)], 'w58170416': [(-641, -98.8), (-619, -98.8)]}.get(i, []); k0 = next((k for k, p in enumerate(q) if not cut_(*p)), 0) if new else 0
                if new and math.dist(q[max(0, k0 - 1)], new[0]) > math.dist(q[max(0, k0 - 1)], new[-1]): new = new[::-1]
                q = [p for p in q[:k0] if cut_(*p)] + new + [p for p in q[k0:] if cut_(*p)] if new else [p for p in q if cut_(*p)]
            if i in ENDS: e = ENDS[i]; q = q + e if math.dist(q[-1], e[0]) < math.dist(q[0], e[0]) else e[::-1] + q
            if i in ANEW or i in KEEP or i in ENDS: t['pts'] = [W(*p) for p in q]
        f['d_apron'] += [dict(id=i, kind=k, colour=c, w=w, pts=[W(*p) for p in q], src=o, dashed=False) for i, k, c, w, o, q in MORE]; f['d_taxi'] += [dict(id=i, pts=[W(*p) for p in q], src='obs', status='open', share=1.0) for i, q in TAXI2.items()]
        west_apron(f, st, W)
        # the map rounds the tip of every Y; the paint runs up both legs and ends there: cut at the tip, both legs led to it
        for i, (tip, r, end) in Y_TIPS.items():
            t = [t for t in f['d_taxi'] if t['id'] == i][0]; near = [k for k, p in enumerate(t['pts']) if math.dist(st(*p), tip) < r]; e = [W(*tip)] if end else []; legs = [t['pts'][:near[0]], t['pts'][near[-1] + 1:]]
            for k in (0, 1): q = [W(*p) for p in Y_LEGS.get(i, ((), ()))[k]]; legs[k] = legs[k] + q + e if k == 0 else e + q + legs[k]
            t['pts'] = legs[0]; f['d_taxi'].append(dict(t, id=i + 'b', pts=legs[1]))
        t = [t for t in f['d_taxi'] if t['id'] == 'w204801016'][0]; q = [st(*p) for p in t['pts']]; t['pts'] = [W(*p) for p in [p for p in q if p[1] > -164] + CROSS_A + [p for p in q if p[1] < -196]]
        w = [t for t in f['d_taxi'] if t['id'] == 'w1366760486'][0]; w['pts'] = [p for p in w['pts'] if st(*p)[0] > -201] + [W(*p) for p in ((-201.3, -508.8), (-202.2, -508.45), (-202.9, -508.0), (-203.7, -507.15), (-204.05, -506.4))]
        f['refined'] = f'{n} lines laid once more on the laser picture by tools/signs/refine_lines.py'
    f['licence'] = 'Sources: data/signs/SOURCES.json. Lines named w<number> and marks named osm:... were first found with the map of OpenStreetMap: (c) OpenStreetMap contributors, ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/'
    plain(f)
    json.dump(f, open(OUT + 'facts.json', 'w'), separators=(',', ':'), ensure_ascii=False); print('facts.json', os.path.getsize(OUT + 'facts.json'))


# ------------------------------------------------------------------------------------------------ helpers
def st(x, z): return x * C + z * S, -x * S + z * C
def cm(pts):
    q = [(round(x * 100), round(z * 100)) for x, z in pts]; o = [q[0][0], q[0][1]]
    for (a, b), (c, d) in zip(q, q[1:]): o += [c - a, d - b]
    return o
def thin(pts, tol=0.03):
    L = LineString(pts); return [list(p) for p in (L.simplify(tol) if L.length > 0 else L).coords]
def pieces(g, least=0.5):
    if g.is_empty: return []
    gs = g.geoms if hasattr(g, 'geoms') else [g]; return [list(x.coords) for x in gs if x.geom_type == 'LineString' and x.length > least]
def runway_poly(a, grow=0.0):
    A = F.rwy_axis(a); o, u, n, L = A['origin'], A['dir'], A['right'], A['length']; h = (150 if a == '10R' else 75) * FT / 2 + grow
    return Polygon([(o[0] + u[0] * l + n[0] * q, o[1] + u[1] * l + n[1] * q) for l, q in ((-grow, -h), (L + grow, -h), (L + grow, h), (-grow, h))])
SRC = lambda s: 'obs' if str(s).startswith('obs') else 'inf'


def main():
    if '--take' in sys.argv: take()
    f = jl(OUT + 'facts.json'); rnd = lambda v: round(v, 2)
    lid = lambda x, z: (rnd(x + DX), rnd(z + DZ))
    head = lambda what: f'''// {what}
// Generated by tools/signs/build_data.py from data/signs/facts.json; do not edit. World frame of js/geo.js, metres (lines: whole centimetres); heights are above the ground at the place.
// Sources and licences: data/signs/SOURCES.json (USGS laser survey of August 2019, USDA NAIP 2016 to 2024, FAA NASR and circulars: U.S. Government works, public domain. Lines named w<number>
// carry the way ids of OpenStreetMap and were first found with its map: (c) OpenStreetMap contributors, ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/).
// obs = measured or read in a source, inf = worked out, with its reason.
'''
    dump = lambda name, var, what, o: (open(OUT + name, 'w').write(head(what) + f'export const {var} = ' + json.dumps(o, separators=(',', ':'), ensure_ascii=False) + ';\n'), print(name, os.path.getsize(OUT + name)))

    # ---------------------------------------------------------------------------------------- signs.js
    T = {'location': 'L', 'mandatory': 'M', 'direction': 'Y', 'destination': 'Y', 'exit': 'Y', 'runway_exit': 'Y', 'distance_remaining': 'B', 'information': 'Y'}
    signs = []
    for s in f['c_signs']:
        x, z = lid(s['x'], s['z']) if s['laser'] else (s['x'], s['z']); guess = str(s.get('text_src_how')).startswith('inf-low'); info = s['kind'] == 'information'
        o = dict(id=s['id'], kind=s['kind'], x=x, z=z, read=s['read_heading_deg'], len=s['len_m'], top=s['top_m'], src='obs', text_src='unknown' if guess or info else 'inf', panels=[[T[p[0]], '' if guess or info else p[1]] for p in s['panels']] if s['panels'] else [['Y', '']])
        if s.get('hold'): o['hold'] = s['hold']
        if s.get('lit'): o['lit'] = 1
        if info: o['bottom'] = (s.get('panel_h_m') or [0.25])[0]
        signs.append(o)
    nobody = [s['id'] for s in signs if s['text_src'] == 'unknown']
    painted = [dict(id=s['id'], x=lid(s['x'], s['z'])[0], z=lid(s['x'], s['z'])[1], w=s['width_m'], d=s['depth_m'], read=s['read_heading_deg'], text=s['text'], hold=s['hold'], src='obs', text_src='inf') for s in f['c_painted_hold_signs']]
    a1 = f['d_other']['a1_painted_hold_sign']; painted.append(dict(id='ps_a1', x=a1['x'], z=a1['z'], w=2.2, d=2.2, read=119.9, text=None, src='obs', text_src='unknown'))
    wind = [dict(id=w['id'], x=lid(w['x'], w['z'])[0] if w['id'] not in ('cone_10L', 'cone_10R') else w['x'], z=lid(w['x'], w['z'])[1] if w['id'] not in ('cone_10L', 'cone_10R') else w['z'], top=w['mast_top_m'], sock=w['sock_len_m'], throat=w['throat_d_m'], lit=bool(w.get('lit')),
                 src='obs' if w['id'] != 'cone_south' else 'inf', **({'why': 'mast and arms measured; that a wind cone hangs on it follows the chart symbol of AL-5015'} if w['id'] == 'cone_south' else {}), **({'top_src': 'inf', 'top_why': 'as the cones at 28R and 28L; it was not there when the laser flew'} if w['id'] in ('cone_10L', 'cone_10R') else {})) for w in f['c_wind']]
    m = f['a_mast']; wind[-1]['x'], wind[-1]['z'] = lid(*m['mast']); wind[-1]['top'] = m['top_h']; wind[-1]['arms_h'] = m['arms_h']; wind[-1]['boxes_h'] = m['boxes_h']
    ci, cj = f['c_circle'], f['a_circle']; quad = lambda q: [list(lid(*p)) for p in q]; mean = lambda a, b: (a + b) / 2
    circles = [dict(id='circle', x=rnd(mean(ci['x'], cj['centre'][0]) + DX), z=rnd(mean(ci['z'], cj['centre'][1]) + DZ), disc=17.0, segments=16, radius=15.85, seg_len=3.4, seg_w=1.3, first=AX, bars=[[quad(a), quad(b)] for a, b in ci['bars']], src='obs'),
               dict(id='old_circle', x=lid(f['c_circle2']['x'], f['c_circle2']['z'])[0], z=lid(f['c_circle2']['x'], f['c_circle2']['z'])[1], disc=16.0, segments=0, bars=[[quad(a), quad(b)] for a, b in f['c_circle2']['bars']], src='obs')]
    vg = [dict(id=f"{u['system']}_{u['end']}_{u.get('bar') or u.get('unit')}_{i}", sys=u['system'], end=u['end'], **({'bar': u['bar']} if u.get('bar') else {}), aim=u['aim_deg'], glide=u['glide_deg'], x=lid(u['x'], u['z'])[0], z=lid(u['x'], u['z'])[1], top=u['top_m'], along=u['size_along_m'], across=u['size_across_m'], src='obs', aim_src='inf', aim_why='FAA Order JO 6850.2C: ' + ('far bar at the glide angle, near bar half a degree lower' if u['system'] == 'VASI' else 'glide angle +30, +10, -10, -30 minutes from the runway outward')) for i, u in enumerate(f['c_vasi_papi'])]
    reil = [dict(end=u['end'], x=lid(u['x'], u['z'])[0], z=lid(u['x'], u['z'])[1], top=u['top_m'], hdg=u['beam_heading_deg'], up=u['tilt_up_deg'], src='obs', aim_src='inf', aim_why='15 deg away from the runway and 10 deg up: AC 150/5340-30J figure A-79') for u in f['c_reil']]
    cab = [dict(what=b['what'], x=lid(b['x'], b['z'])[0], z=lid(b['x'], b['z'])[1], size=b['size_m'], hdg=119.9, src='obs', use_src='inf') for b in f['c_cabinets']] + [dict(what='power cabinet of the PAPI 10L (identity inf)', x=lid(b['x'], b['z'])[0], z=lid(b['x'], b['z'])[1], size=[rnd(b['length']), max(.45, b['width']), b['top_h']], hdg=b['axis_hdg'], src='obs', use_src='inf') for b in f['a_papi_cabinet']]
    sta = dict(x=lid(52.7, 6.9)[0], z=lid(52.7, 6.9)[1], parts=[dict(x=lid(p['x'], p['z'])[0], z=lid(p['x'], p['z'])[1], low=p['low_h'], top=p['top_h'], len=p['length'], wid=p['width']) for p in f['a_station']['parts']], src='obs', use_src='inf', why='NASR lists an ASOS on the field; which instrument is which follows its usual set')
    ls, lt = -821.5, -27.9; lx, lz = ls * C - lt * S, ls * S + lt * C
    loc = dict(x=lid(lx, lz)[0], z=lid(lx, lz)[1], width=15.3, top=2.5, hdg=119.857, src='obs', shelter=dict(x=lid(-839 * C + 28 * S, -839 * S - 28 * C)[0], z=lid(-839 * C + 28 * S, -839 * S - 28 * C)[1], size=[2.4, 3.0, 2.6], aerial=6.1, src='inf', why='report C: shelter beside the aerial row, aerial 6.1 m; its size is a usual one'))
    poles = [dict(x=lid(p['x'], p['z'])[0], z=lid(p['x'], p['z'])[1], top=p['top_h'], head=p.get('head_dx_dz') or [0, 0], use='lamp' if 'lamp' in p['what'] else 'flag' if 'flagpole' in p['what'] else 'pole', src='obs', use_src='inf') for p in f['a_poles']]
    dump('signs.js', 'SIGNS', 'Signs, slope-light boxes, end lights, wind cones, circles, weather station, localiser, cabinets and poles of Hayward.',
         dict(signs=signs, painted=painted, surface=[dict({k: v for k, v in s.items() if k != 'text_src_how'}, src='obs', text_src=s['text_src'] or 'unknown') for s in f['w3_measured']['surface_signs']], wind=wind, circles=circles, slope=vg, reil=reil, cabinets=cab, station=sta, localiser=loc, poles=poles, no_words=nobody,
              why=dict(words='AC 150/5340-18H: rule for order, sides and arrows; each text fits the measured length with the letter widths of AC 150/5345-44L', small_signs='reflective, not lit: only the distance signs are named as lit in NASR, and most small faces throw the laser back as strong sheeting does')))

    # ---------------------------------------------------------------------------------------- lights.js
    K = {'white': 'W', 'yellow': 'Y', 'green': 'G', 'red': 'R', None: '-'}; rl = []
    for grp, ll in (('edge', f['c_runway_edge_lights']), ('end', f['c_threshold_end_lights'])):
        for l in ll:
            first = l['runway'].split('/')[0]; c = l['c'] if l['seen'][0] == first else l['c'][::-1]; x, z = lid(l['x'], l['z']); rl.append([x, z, 0 if l['runway'] == '10R/28L' else 1, K[c[0]] + K[c[1]], 'o' if SRC(l['src']) == 'obs' else 'i', 'E' if grp == 'edge' else 'T'])
    tx = [[*lid(l['x'], l['z']), 'L' if l['kind'] == 'light' else 'M', 'o' if SRC(l['src']) == 'obs' else 'i'] for l in f['c_taxiway_lights']]
    b = f['a_beacon']; dump('lights.js', 'LIGHTS', 'Runway, threshold, end and taxiway lights and the beacon of Hayward.', dict(
        runways=['10R/28L', '10L/28R'], runway_fields='x, z, runway, colours seen when landing on the first and on the second end (W white, Y yellow, G green, R red, - dark), o = seen by the laser | i = inferred, E edge | T threshold or end',
        runway=rl, runway_why='no return of its own: the place of the light opposite, or the equal step between its neighbours; colours: AC 150/5340-30J 2.3.1.1.2, 2.3.2.1, figures A-2, A-5, A-7', taxi_fields='x, z, L lamp | M reflector on a post, o | i', taxi=tx, taxi_why='blue is the rule; lamps without a base of their own follow the measured pattern of E',
        beacon=dict(x=lid(b['x'], b['z'])[0], z=lid(b['x'], b['z'])[1], h=rnd((b['top_h'] + b['low_h']) / 2), d=b['diameter'], src='obs', use_src='inf', why='AL-5015 marks the beacon at the tower and nothing else on the roof has that shape', **f['c_beacon'])))

    # ---------------------------------------------------------------------------------------- marks.js
    rw = unary_union([runway_poly('10R'), runway_poly('10L')]); bars = []
    for b in f['w3_hold_bars']:
        a = math.radians(b['dir']); u = (math.cos(a), math.sin(a)); n = (-u[1], u[0]); bars.append((b, Polygon([(b['x'] + u[0] * p + n[0] * q, b['z'] + u[1] * p + n[1] * q) for p, q in ((b['u0'], -1.25), (b['u1'], -1.25), (b['u1'], 1.25), (b['u0'], 1.25))])))
    barU = unary_union([p for _, p in bars]); newB = unary_union([Polygon(r if len(r) and len(r[0]) == 2 else r[0]).buffer(0.3) for r in f['d_new_buildings'].values()])
    dz = MEASURED['disc_z']; discU = Point(dz['x'], dz['z']).buffer(dz['ring'] / 2)
    G = []; laid = []
    def group(kind, prof, colour, w, items, src='obs', why=None, cut=None, **kw):
        dash_ = 'dash' in kw or colour == 'black'
        out = []; parts = []
        for i, pts in items:                                                                        # the map's ways go out and back on one line at some crossings: cut at the turn, keep each stretch once
            t = [0] + [k for k in range(1, len(pts) - 1) if (lambda a, b: (a[0] * b[0] + a[1] * b[1]) < -.5 * math.hypot(*a) * math.hypot(*b))((pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]), (pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]))] + [len(pts) - 1]
            for n, (a, b) in enumerate(zip(t, t[1:])): parts.append((i if n == 0 else f'{i}_{n}', pts[a:b + 1], [pts[c:d + 1] for c, d in list(zip(t, t[1:]))[:n]]))
        for i, pts, before in parts:
            g = LineString(pts)
            if before: g = g.difference(unary_union([LineString(q).buffer(.12) for q in before]))
            if cut is not None: g = g.difference(cut)
            near = [h for h in laid if h[1] >= w - .01 and h[0].distance(g) < .3]                      # two tracings of one line: the second only where the first has none
            if near:
                q = g.intersection(unary_union([h[0].buffer(.3 if w > .3 else .13) for h in near])); q = [k for k in (q.geoms if hasattr(q, 'geoms') else [q]) if k.length > 1.5]
                if q: g = g.difference(unary_union(q).buffer(1e-3))
            if prof in ('line', 'double') and not dash_ and not g.is_empty: laid.append((g, w))
            g = g.difference(newB)
            for k, p in enumerate(pieces(g)): out.append([i if k == 0 else f'{i}.{k}', p])
        if out: G.append(dict(kind=kind, profile=prof, colour=colour, w=w, src=src, **({'why': why} if why else {}), **kw, lines=out))
    allcut = unary_union([rw, barU, discU]); O = lambda L, **q: [(t['id'], t['pts']) for t in L if all(t.get(k) == v for k, v in q.items())]
    old = lambda t: t['id'] != 'TA5' and all(-460 < st(*p)[0] < -345 and -463 < st(*p)[1] < -345 for p in t['pts'])                      # west tie-down apron: a new line was painted in front of the hangar, the photograph of 2024 hardly shows the ones of 2019
    E0 = f['d_other']['enhanced_centreline']; ecU = LineString([[E0['from_']['x'], E0['from_']['z']], [E0['to']['x'], E0['to']['z']]]).buffer(.35, cap_style=2)
    gut = unary_union([LineString([W_(*p) for p in q]).buffer(.8, cap_style=2) for q in GUTTER]); T0 = [t for t in f['d_taxi'] if not old(t)]
    group('taxi line', 'line', 'yellow', .15, O(T0, src='obs'), cut=unary_union([allcut, ecU, gut]))
    group('taxi line', 'line', 'yellow', .15, [(f"{t['id']}g{n}", [list(q) for q in g.coords]) for t in T0 for n, g in enumerate((lambda x: x.geoms if hasattr(x, 'geoms') else [x])(LineString(t['pts']).intersection(gut))) if g.geom_type == 'LineString' and g.length > 3], src='inf', why='a concrete gutter 1.2 to 1.5 m wide lies there, as bright as paint: the map has the line and the lead-ins of twelve hangar doors start from it'); group('old taxi line', 'line', 'yellow', .15, O([t for t in f['d_taxi'] if old(t)], src='obs'), cut=allcut)
    for t in f['d_lead']: t['pts'] = beside(t)
    group('lead line', 'line', 'yellow', .15, O(f['d_lead'], src='obs'), cut=barU); group('lead line', 'line', 'yellow', .15, O(f['d_lead'], src='inf'), src='inf', why='circle fitted to the pieces seen between the runway marks', cut=barU)
    ed = f['d_edge']; group('taxiway edge', 'double', 'yellow', .45, O(ed, style='solid'), cut=unary_union([rw.buffer(-.4), barU.buffer(-.2)])); 
    for i, pts in O(ed, style='dashed 4.5 m, gap 7.5 m, black between'):
        per, on, a, _ = f.get('w3_dash', {}).get(i, [12.0, 4.5, 0, 0]); group('taxiway edge, dashed', 'double', 'yellow', .45, [(i, pts)], dash=[per, on], s0=round(-a, 2), black=1)
    group('run-up pad outline', 'double', 'yellow', .45, O(ed, style='short dashes, period 2.0 m'), dash=[2.0, 1.0]); group('taxiway edge, one dash', 'double', 'yellow', .45, O(ed, style='single dash'))
    MB, ME = f['w3_measured']['boundary'], f['w3_measured']['ramp_edges']; bl = []
    for t in f['d_boundary']:
        if t['id'] in ME: continue
        p = MB['straight'].get(t['id'], t['pts']); sh = MB['shift'].get(t['id'], 0)
        if sh: p = [list(q) for q in LineString(p).parallel_offset(sh, 'left').coords]                                                # shapely's left is the right-hand side here, z runs down
        bl.append((t['id'], p))
    group('movement area boundary', 'boundary', 'yellow', .45, bl, dash=[1.83, .92], side=MB['side'])
    for i in ('NM01', 'NM11'):
        L = LineString([t['pts'] for t in f['d_boundary'] if t['id'] == i][0]); D = [q for q in ME[i]]; ends = [0] + [v for d in D for v in d] + [L.length]
        sub = lambda a, b: [list(q) for q in substring(L, a, b).coords]
        group('ramp edge', 'double', 'yellow', .45, [(f'{i}s{k}', sub(ends[2 * k], ends[2 * k + 1])) for k in range(len(D) + 1) if ends[2 * k + 1] - ends[2 * k] > 1]); group('ramp edge, dashed', 'double', 'yellow', .45, [(f'{i}d{k}', sub(*d)) for k, d in enumerate(D)], dash=[1.83, .95])
    RD = {t['id']: t for t in f['d_roads']}
    for a, b in (('RD10', 'RD23'), ('RD27', 'RD22')):                                             # two tracings of one row meet with a step of half a metre: one smooth line
        A, B = RD[a]['pts'], RD[b]['pts']; e = A[-1]; far = lambda p, q: math.hypot(p[0] - q[0], p[1] - q[1]); RD[a]['pts'] = [p for p in A if far(p, e) > 4] + [p for p in B if far(p, B[0]) > 5]; f['d_roads'].remove(RD[b])
    group('vehicle road', 'zipper', 'white', .6, O(f['d_roads'], src='obs')); group('vehicle road', 'zipper', 'white', .6, O(f['d_roads'], src='inf'), src='inf', why='worn part between two seen ends')
    R = f['w3_measured']['road_marks']; W = lambda a, b: [a * C - b * S, a * S + b * C]
    group('old line painted black', 'line', 'black', f['w3_measured']['blacked_out']['w'], [(f'BO{i:02d}', [W(*p) for p in l]) for i, l in enumerate(f['w3_measured']['blacked_out']['lines'])])
    group('old line painted black', 'line', 'black', .3, [(t['id'], t['pts']) for t in f['w3_west_black']])
    group('vehicle road, middle line', 'line', 'white', .15, [(f'RM{i:02d}', [W(a, t), W(b, t)]) for i, (a, b, t) in enumerate(R['dashes'])])
    rb = {}
    for i, b in enumerate(R['bars']): p, w = ([W(b[2], b[1]), W(b[3], b[1])], b[4]) if b[0] == 't' else ([W(b[1], b[2]), W(b[3], b[4])], b[5]) if b[0] == 'line' else ([W(b[0], b[1]), W(b[0], b[2])], b[3]); rb.setdefault(w, []).append((f'RS{i:02d}', p))
    for w, L in rb.items(): group('vehicle road, stop bar', 'line', 'white', w, L)
    HD = {'+s': 90 + AX, '-s': 270 + AX, '+t': 180 + AX, '-t': AX}; rwords = [[a, *map(rnd, W(q, t)), rnd(HD[h] if h in HD else (90 + AX + h) % 360), k] for a, q, t, h, k in R['words']]
    H = f['w3_measured']['heli_ramp']; ox, oz, an = H['origin']; ca, sa = math.cos(math.radians(an)), math.sin(math.radians(an)); uv = lambda p: (ox + p[0] * ca - p[1] * sa, oz + p[0] * sa + p[1] * ca)
    for i, l in enumerate(f['d_heli_lanes']): pass
    border = {31, 34}
    group('helicopter lane', 'line', 'yellow', .3, [(t['id'], t['pts']) for t in f['d_heli_lanes'] if int(t['id'][2:]) not in border])
    for c in ('yellow', 'white'):
        for w in (.3, .15, .12):
            group('helicopter ramp', 'line', c, w, [(f'HR{i:02d}', [uv(p) for p in l['uv']]) for i, l in enumerate(H['lines']) if l['c'] == c and l['w'] == w and 'dash' not in l])
    group('helicopter ramp, dashed', 'line', 'white', .2, [(f'HR{i:02d}', [uv(p) for p in l['uv']]) for i, l in enumerate(H['lines']) if 'dash' in l], dash=[1.3, .8])
    group('walkway', 'ladder', 'white', H['ladder']['width'], [(f'WK{i}', [uv(p) for p in l]) for i, l in enumerate(H['ladders'])], dash=[H['ladder']['rung'], .3])
    group('car park line', 'line', 'white', .12, [(f'CP{i:02d}', [uv(p) for p in l]) for i, l in enumerate(H['car_park'] + H['hatch'])])
    AP = {}
    for t in f['d_apron']: AP.setdefault((t['kind'], t['colour'], t['src'], t['dashed'], t.get('w', .15)), []).append((t['id'], t['pts']))
    for (k, c, s, d, w), L in AP.items(): group('apron: ' + k, 'line', c.replace('pale yellow', 'pale'), w, L, src=s, why=None if s == 'obs' else ('worn paint or a joint: the laser picture cannot tell' if 'pale' in k else 'partly hidden by an aircraft: the next stand moved by the pitch'), cut=allcut, **({'dash': [1.75, .9]} if d else {}))
    E = f['d_other']['enhanced_centreline']; group('enhanced centre line A1', 'enhanced', 'yellow', .75, [('EC1', [[E['from_']['x'], E['from_']['z']], [E['to']['x'], E['to']['z']]])], dash=[3.7, 3.1])
    group('run-up bar', 'line', 'pale', .15, [(f'RB{i}', b['pts']) for i, b in enumerate(f['d_other']['run_up_bars_28L']['bars'])])
    # ends of edge lines that meet within 5 m, one a hand's breadth beside the other: both are led to the point between them over their last 8 m
    ED = [l for g in G if g['kind'] == 'taxiway edge' for l in g['lines']]; EN = [(l, k) for l in ED for k in (0, -1)]; done = set(); joined = 0
    for a in range(len(EN)):
        la, ka = EN[a]; best = min(((math.dist(la[1][ka], lb[1][kb]), b) for b, (lb, kb) in enumerate(EN) if lb is not la and b not in done), default=(9, 0))
        if a in done or best[0] > 5 or best[0] < .02: continue
        lb, kb = EN[best[1]]; m = [(p + q) / 2 for p, q in zip(la[1][ka], lb[1][kb])]; done |= {a, best[1]}; joined += 1
        for l, k in ((la, ka), (lb, kb)):
            L = LineString(l[1]); L = L if k == 0 else LineString(l[1][::-1]); n = [q for q in np.arange(0, min(8, L.length), 1.0)]; P = [L.interpolate(q).coords[0] for q in n] + [p for p in L.coords if L.project(Point(p)) > (n[-1] + .5)]; e = L.coords[0]
            # sideways only as far as needed: along the line the end may simply be longer
            P = [[p[0] + (m[0] - e[0]) * max(0, 1 - q / 8), p[1] + (m[1] - e[1]) * max(0, 1 - q / 8)] for p, q in zip(P, n + [99] * len(P))]; l[1] = P if k == 0 else P[::-1]
    # single lines that end on another line: the end is laid on the middle of that line, so no corner of it sticks out and no gap is left (they missed it by up to 0.45 m)
    SL = [(g['colour'], g['w'], l) for g in G if g['profile'] == 'line' and 'dash' not in g and not re.search('stop mark|stop bar|hatched|car stall|short lines|bar across|black', g['kind']) for l in g['lines']]; seated, far, how = 0, 0, [0, 0, 0, 0]
    TR = STRtree([LineString(l[1]) for _, _, l in SL])
    for c, w, l in SL:
        for k in (0, -1):
            e = Point(l[1][k]); best = (9, None, None)
            for j in TR.query(e.buffer(1.6)):
                if SL[j][2] is l or SL[j][0] != c: continue
                o = LineString(SL[j][2][1]); d = o.distance(e)
                if d > 1.6: continue
                a = LineString(l[1]); b = a.interpolate(min(6, a.length) if k == 0 else max(0, a.length - 6))
                if o.distance(b) < d + .15 and (d > .45 or min(e.distance(Point(q)) for q in (o.coords[0], o.coords[-1])) > .5): continue        # it runs beside that line and does not end on it
                if d < best[0]: best = (d, o.interpolate(o.project(e)), o)
            if best[1] is None or best[0] < .012: continue
            L = LineString(l[1]); L = L if k == 0 else LineString(l[1][::-1]); m = best[1].coords[0]; E0, E1 = L.coords[0], L.interpolate(min(.8, L.length)).coords[0]; h = math.dist(E0, E1) or 1; o = best[2]
            X = L.intersection(o); X = [q for q in (X.geoms if hasattr(X, 'geoms') else [X]) if q.geom_type == 'Point' and 0 < L.project(q) < min(3.0 if best[0] > .45 else 1.2, L.length * .4)] if not X.is_empty else []
            ray = LineString([E0, (E0[0] + (E0[0] - E1[0]) / h * 2.5, E0[1] + (E0[1] - E1[1]) / h * 2.5)]).intersection(o)
            # it swings in beside that line: lead it on, ever flatter, until it lies on it (offset d (1 - x/L)^2, L = 2 d / tan of the angle), as the paint does
            at = o.project(Point(E0)); g0, g1 = o.interpolate(max(0, at - .3)).coords[0], o.interpolate(min(o.length, at + .3)).coords[0]; gl = math.dist(g0, g1) or 1; ex, ez = (g1[0] - g0[0]) / gl, (g1[1] - g0[1]) / gl; ux, uz = (E0[0] - E1[0]) / h, (E0[1] - E1[1]) / h
            sg = 1 if ux * ex + uz * ez > 0 else -1; nx, nz = E0[0] - m[0], E0[1] - m[1]; dn = math.hypot(nx, nz) or 1; into = -(ux * nx + uz * nz) / dn; th = math.asin(max(-1, min(1, into))); curve = None
            if best[0] > .03 and math.radians(3) < th < math.radians(70) and not (l[0] in PADS or l[0].startswith('HL')):
                LL = min(14, 2 * best[0] / math.tan(th)); room = (o.length - at) if sg > 0 else at; curve = []
                for x in np.arange(0, LL + .01, max(.25, LL / 12)):
                    if x > room: break
                    b = o.interpolate(at + sg * x).coords[0]; q0, q1 = o.interpolate(max(0, at + sg * x - .3)).coords[0], o.interpolate(min(o.length, at + sg * x + .3)).coords[0]; ql = math.dist(q0, q1) or 1; vx, vz = -(q1[1] - q0[1]) / ql, (q1[0] - q0[0]) / ql; side_ = 1 if vx * nx + vz * nz > 0 else -1; r = best[0] * (1 - x / LL) ** 2
                    curve.append([b[0] + vx * side_ * r, b[1] + vz * side_ * r])
                if len(curve) < 3 or best[0] * (1 - min(room, LL) / LL) ** 2 > .06 or LineString(curve).intersection(allcut).length > .2: curve = None
            if best[0] > .45 and not X and not curve: continue
            if curve: P = curve[::-1] + [list(q) for q in L.coords[1:]]; how[3] += 1
            elif X: P = [list(q) for q in substring(L, L.project(max(X, key=L.project)), L.length).coords]; how[0] += 1                   # it ran a little beyond that line
            elif not ray.is_empty and o.distance(Point(E0)) > .02 and Point(E0).distance(ray) < 2.5: P = [list(min(ray.geoms if hasattr(ray, 'geoms') else [ray], key=lambda q: q.distance(Point(E0))).coords[0])] + [list(q) for q in L.coords]; how[1] += 1       # it stopped short: straight on until it meets it
            else:
                T = min(3.0, L.length); n = [q for q in np.arange(0, T, .5)]; P = [L.interpolate(q).coords[0] for q in n] + [L.interpolate(T).coords[0]] + [p for p in L.coords if L.project(Point(p)) > T + .05]; how[2] += 1
                P = [[p[0] + (m[0] - E0[0]) * max(0, 1 - q / T), p[1] + (m[1] - E0[1]) * max(0, 1 - q / T)] for p, q in zip(P, n + [99] * len(P))]
            l[1] = P if k == 0 else P[::-1]; seated += 1; far = max(far, best[0])
    print('ends of single lines seated on another line:', seated, 'farthest', round(far, 2), 'cut, led on, led sideways, swung in', how)
    print('edge lines led together:', joined)
    for g in G: g['lines'] = [[i, cm(thin(p))] for i, p in g['lines']]
    G.sort(key=lambda g: g['kind'] != 'old line painted black')                                 # under everything else
    fam = f['d_tee_families']; fam['ne'] = dict(half_bar_m=2.9, stem_m=4.6, nub_ahead_m=0, line_width_m=.3, src='inf', why='read on the one empty tee of row Q; the others are worn or stood under aircraft'); rows = {}
    for t in f['d_tees']: rows.setdefault((t['row'], t['fam'], t['hdg'], t.get('src', 'obs')), []).append([rnd(t['x']), rnd(t['z'])])
    hs, od = f['d_heli_other'], f['d_other']; pads = [list(map(rnd, uv(p))) for p in H['pads']]
    M = f['w3_measured']; fn = M['field_name']; vx, vz, va = fn['view']; cv, sv = math.cos(math.radians(va)), math.sin(math.radians(va)); bd = math.radians(-21.0); letters = []
    for ch, p in zip(fn['text'], fn['centres']):
        q = 72.45      # base line, metres down from the corner of the picture the letters were read in (160 x 60 m)
        U, V = p * math.cos(bd) - q * math.sin(bd) - 80, p * math.sin(bd) + q * math.cos(bd) - 30; letters.append([ch, rnd(vx + U * cv - V * sv + fn['moved'][0] * C - fn['moved'][1] * S), rnd(vz + U * sv + V * cv + fn['moved'][0] * S + fn['moved'][1] * C)])
    single = dict(
        heli_pads=dict(at=pads, circle_d=13.8, line=.3, square=13.9, hdg=119.86, src='obs'), crossed_circles=dict(at=[list(map(rnd, uv(p))) for p in H['crossed_circles']], d=2.85, line=.3, hdg=119.86, src='obs'),
        green_circle=dict(x=hs['green_ramp_circle']['x'], z=hs['green_ramp_circle']['z'], d=13.3, line=.35, box=[3.0, 3.9], src='obs', letter='H', letter_src='inf', why='two pale strokes in a box on the photograph; an H is the usual mark'),
        south_pads=[[p['x'], p['z'], 7.8] for p in hs['south_area']['small_pads']] + [[hs['south_area']['large_pad']['x'], hs['south_area']['large_pad']['z'], 15.6]], ne_disc=dict(x=hs['disc_ne_pad']['x'], z=hs['disc_ne_pad']['z'], d=6.6, src='obs'),
        vor=dict(M['vor_check_point'], src='obs'), rose=dict(M['compass_rose'], src='obs'), closed_x=[dict(q, src='obs') for q in M['closed_x']], disc_z=dict(M['disc_z'], src='obs'),
        covers=dict(at=[[q['x'], q['z']] for q in od['circled_covers']['at']], d=3.2, src='obs'), apron_discs=dict(at=f['d_apron_discs'], d=1.5, src='obs'), boundary_texts=dict(at=f['d_boundary_texts'], src='obs', words='unknown'),
        road_words=dict(at=rwords, size=R['word_size'], src='obs', how=R['how'], left_out=R['left_out']),
        field_name=dict(letters=letters, h=19.0, hdg=fn['heading_of_baseline'], src='obs'))
    dump('marks.js', 'MARKS', 'Paint on the pavement of Hayward: every line and mark except those of the runways (js/live/markings.js).', dict(
        unit='lines: [id, [x0, z0, dx, dz, ...]] in centimetres; profile = how the paint lies across the line (js/live/markings.js PROFILE); w = width over all; dash = [period, painted part]',
        groups=G, hold_bars=[[b['id'], b['twy'], b['rwy'], b['x'], b['z'], b['dir'], b['u0'], b['u1'], b['dash']] for b in f['w3_hold_bars']], hold_bar_fields='id, taxiway, runway, centre x, z, direction of the bar (deg, x toward z; the runway lies to its right), from, to along it, place of a dash; obs, ' + M['hold_bars_how'],
        tees=dict(families=fam, rows=[dict(row=r, family=a, hdg=h, src=o, at=v) for (r, a, h, o), v in rows.items()]), single=single, runway_figures={k: f['d_runway_figures'][k] for k in ('glyphs', 'from_threshold_ft', 'other')}))
    print('lines', sum(len(g['lines']) for g in G), 'points', sum(len(l[1]) // 2 for g in G for l in g['lines']), 'tees', len(f['d_tees']), 'signs', len(signs), 'runway lights', len(rl), 'taxi lights', len(tx))


if __name__ == '__main__': main()
