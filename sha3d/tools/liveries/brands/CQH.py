"""Spring Airlines (CQH): white aircraft, green fin with the yellow triple-S mark, large script "Ch.com" on the forward fuselage, small brush characters aft.

Looked at 4 photos of 2024 to 2026 (A321neo from both sides, A320neo from the right, A320 from the left). Port side: Ch.com forward, characters aft; starboard side the other way round, both read
from left to right.
"""
from kit import *

C = dict(white='#F6F7F7', green='#04754F', yellow='#FADB2C')


def outline(pts, n=10, tilt=0.0):
    """an outline through points; None between two points = a corner there (the curve is broken). tilt: the slope of the window line in the measured picture"""
    pts = [p and (p[0], p[1] + tilt * p[0]) for p in pts]
    runs = [[]]
    for p in pts:
        if p is None: runs.append([runs[-1][-1]])
        else: runs[-1].append(p)
    out = []
    for r in runs: out += spline(r, n) if len(r) > 2 else r
    return 'M' + ' L'.join(f'{x:.2f} {y:.2f}' for x, y in out) + ' Z'


def art_image(paths, box, color, px=900):
    x0, y0, x1, y1 = box
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} {y0} {x1 - x0} {y1 - y0}"><path fill="{color}" fill-rule="evenodd" d="{" ".join(paths)}"/></svg>', px)


def fit(c, img, h, w=None):
    """the image brought down to the density of the texture first (thin strokes would drop out otherwise); h, w: its size on the aircraft (m)"""
    t = float(np.median(c.tex[c.fuselage()])); n = max(8, int(round(1.2 * h / t))); w = w or h * img.size[0] / img.size[1]
    m = max(6, int(round(1.2 * w / t))); out = Image.new('RGBa', (m, n), (0, 0, 0, 0)); out.paste(img.convert('RGBa').resize((m - 2, n), Image.BOX), (1, 0))      # (a clear column at both ends: decal() repeats the last one)
    return out.convert('RGBA')


# ---- "Ch.com": own outlines of the brush script; units: 1 = 1/24.1 m along, 1/31.4 m up (as measured), the origin at the start of the C on the window line
def _script():
    C_ = [(225, 385.8), (220.5, 385), (213.9, 386.7), (207.2, 389.4), (198.3, 395.2), (190, 402.2), (183.6, 409.4), (177.2, 418.9), (172.8, 427.8), (170.3, 437.2), (170, 445), (171.7, 452.8), (175.2, 459.4), (180.6, 464.1), (187.2, 465.9), (193.9, 464.8), (199.8, 460.4), (205.2, 452.8), (210, 443.2), (213.4, 435.5), (214.8, 430.4), None,
          (213.7, 429), None, (211.4, 433), (207.2, 440.4), (201.7, 448), (195.4, 453.7), (188.9, 456), (184, 453.4), (181.1, 447.8), (179.9, 440.6), (180.1, 432.8), (181.7, 425), (185, 417.2), (190, 409.4), (197.2, 401.7), (205, 394.8), (211.7, 391.1), (216.5, 389.9), (217.8, 391.9), (216.7, 396.1), (213.9, 401.4), (210, 405.6), (205.9, 408.6), (203.2, 412.8), (203.5, 417.2), (206.1, 419.1), (209.4, 417.4), (214, 411.7), (218.6, 403.7), (222.4, 395), (225.3, 388.3)]
    h = [(257.8, 382.4), (255, 381.9), (249.4, 385), (242.8, 390.8), (236.1, 398.2), (230.6, 406.1), (226.4, 413.9), (222.8, 422.8), (220.7, 430.6), (220.2, 437.4), (221.4, 445), (223.7, 451.4), (225.6, 454.1), (227.2, 452.6), (228.9, 446.1), (231.7, 438.3), (234.8, 431), (236.6, 427.6), (237, 429.4), (235.4, 437.2), (234.5, 443.9), (235.7, 450), (238.9, 453), (242.2, 451.7), (245.6, 446.1), (248.3, 438.6), (250.5, 431.7), None,
         (250.2, 428.7), None, (248.4, 432.6), (245.6, 438), (242.8, 441.5), (240.6, 441.7), (239.8, 438.9), (240.6, 431.7), (242.8, 423.9), (244.8, 417.8), (244.2, 415), (241.7, 415), (237.8, 418.9), (232.8, 425.8), (228.3, 434), (225.7, 440.4), (225, 437.2), (225.9, 429.4), (228.3, 421.7), (232.8, 413.6), (238.3, 405.8), (245, 397.4), (251.7, 389.2), (256.9, 384.4)]
    dot = [(264.7, 432.4), (267.3, 435.4), (268.1, 438.9), (266.7, 443.3), (263.7, 445.8), (261.4, 442.8), (260.8, 438.9), (262.2, 435)]
    c = [(295.6, 404), (293.4, 403.6), (289.2, 406.6), (284.4, 412.6), (280, 419.6), (277, 426.4), (276.1, 431.9), (277.2, 436.9), (280.6, 440), (285.6, 439.8), (290, 436.1), (293.9, 429.4), (296.1, 424.2), None, (295.8, 422), None, (294, 424.4), (291.4, 428.7), (288.3, 432.2), (285.6, 432.8), (284.2, 430.4), (285, 425), (287.6, 418.6), (291, 413.2), (294.4, 409), (296.4, 406)]
    o = [(319.8, 397.8), (313.9, 401.7), (308.3, 408.3), (304.4, 416.4), (302.2, 425), (302.7, 430.6), (305.6, 433.9), (309.4, 433.7), (314.4, 429.4), (319.4, 421.4), (322.8, 412.8), (324.5, 405), (323.3, 399.6)]
    oi = [(317.4, 405.8), (313.4, 411.2), (310.8, 418.3), (309.9, 424.6), (312, 427.8), (316.1, 424), (318.7, 417.4), (319.3, 410.6)]
    # the m, hidden by the wing on the port photo: measured on the starboard photo (24.7 and 38.6 px / m, o at 575, window line at 427.5) and brought to the same units
    m_ = [(620.4, 406), (615.7, 407.9), (610.7, 415), (608.6, 422.9), (605, 431.4), (603.1, 440), (602.9, 447.1), (604, 451), (607.1, 448.6), (610.7, 442.9), (614.3, 434.3), (617.4, 428), (618.3, 435.7), (617.4, 441.4), (620, 445.4), (622.9, 442.9), (626.4, 437.1), (628.8, 430.6), (631.4, 434.3), (630.7, 441.4), (633.6, 444.6), (637.1, 439.3), (641.1, 435.7), None,
          (641.1, 434.6), None, (641.4, 428.6), (643.6, 421.4), (647.1, 411.4), (649.1, 405), (648.6, 402.9), (642.9, 405.7), (637.1, 412.9), (632.6, 419.6), (633.6, 411.4), (635, 406.4), (634.6, 404.6), (630, 406.4), (625.7, 411.4), (620.8, 418), (621.1, 411.4), (621, 408)]
    m = [p and (170 + 24.1 * (5.49 + (p[0] - 575) / 24.7), 413.3 + 31.4 * (p[1] - 427.5) / 38.6 - 0.031 * 24.1 * (5.49 + (p[0] - 575) / 24.7)) for p in m_]
    return [outline([p and (p[0] - 170, p[1] - 413.3) for p in g], tilt=0.031) for g in (C_, h, dot, c, o, oi, m)]


SCRIPT_BOX = (-1, -30, 208, 55)


def script(color): return art_image(_script(), SCRIPT_BOX, color).resize((int(900 * (209 / 24.1) / (85 / 31.4)), 900), Image.LANCZOS)


# ---- the triple-S mark: three hooks 120 degrees apart; each outline run goes from one hook round its outside and on into the inside of the next one
def mark(color, px=900):
    Rc, ro, ri = 105.0, 75.0, 28.0; pts = []
    rot = lambda p, a: (p[0] * math.cos(a) - p[1] * math.sin(a), p[0] * math.sin(a) + p[1] * math.cos(a))
    for k in range(3):
        a = 2 * math.pi * k / 3; run = []
        # hook k: centre up; tip on the right side a little below the centre; outside of the ring over the top to the left
        for t in (-22, 0, 25, 50, 75, 100, 125, 150, 172, 186): run.append((ro * math.cos(math.radians(t)), Rc + ro * math.sin(math.radians(t))))
        # on into the inside of the next hook (turned by +120 degrees), clockwise there, until its tip
        nxt = [rot((ri * math.cos(math.radians(t)), Rc + ri * math.sin(math.radians(t))), 2 * math.pi / 3) for t in (228, 200, 170, 140, 110, 80, 50, 20, -8, -22)]
        run += [(-70, 72), (-58, 30), (-55, -8)]                                              # the slightly hollow side between two hooks
        pts += [rot(p, a) for p in spline(run + nxt, 12)]
    P = np.array(pts); lo, hi = P.min(0) - 2, P.max(0) + 2
    d = 'M' + ' L'.join(f'{x:.2f} {-y:.2f}' for x, y in pts) + ' Z'
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{lo[0]:.1f} {-hi[1]:.1f} {hi[0] - lo[0]:.1f} {hi[1] - lo[1]:.1f}"><path fill="{color}" d="{d}"/></svg>', px)


BRAND = dict(
    code='CQH', name='Spring Airlines', livery='white, green fin with the yellow triple-S mark, large script Ch.com and small brush characters', since=None,
    colors=dict(white=(C['white'], 'approx'), green=(C['green'], 'measured on photo 187602152 (#027246), 143663526 (#01715E)'), yellow=(C['yellow'], 'measured on photo 187602152 (#F6DA08), 143663526 (#FCD438)')),
    refs=[photo(143663526, 'Windmemories', 'CC BY-SA 4.0', 2024, 'A321neo, port side'), photo(192826926, '4300streetcar', 'CC BY 4.0', 2026, 'A321neo, starboard side'), photo(187602152, 'Windmemories', 'CC BY-SA 4.0', 2026, 'A320neo, starboard side'),
          photo(177250548, 'LN9267', 'CC BY-SA 4.0', 2025, 'A320 with sharklets, port side from below')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Ch.com: own outlines (measured on the photos); Chinese title: Ma Shan Zheng (OFL), a brush face close to the original, slanted and a little bolder',
    unknown=['the small characters on the port side of the A320 (hidden on the photo)', 'the inboard side of the engines', 'the belly'],
    runtime=dict(top=C['white'], belly=C['white'], tail=C['green'], tail2=C['yellow'], eng=C['white'], tip=C['green']),
)


def paint(c):
    base(c, C['white'])
    fus = c.fuselage(); k = 1.0
    sc = script(C['green']); h = 85 / 31.4 * k; w = h * sc.size[0] / sc.size[1]; yc = c.winY - (55 - 85 / 2) / 31.4 * k                       # (image: 30 units above, 55 below the window line)
    zh = text_image('春秋航空', font('Ma Shan Zheng', 400), 420, '#005F3E', spacing=1.12, stretch=1.25, italic_shear=0.18, stroke=7); zh_h = 0.66; zh_w = zh_h * zh.size[0] / zh.size[1]; zy = c.winY + 0.73
    d_1, d_n = c.doors[0], c.doors[-1]; aft = 2.76 if c.key == 'a321' else 1.86                                                         # (from the last door to the C on the starboard side)
    # port: script from door 1 aft, characters ahead of the last door; starboard the other way round, both read from left to right
    def port(side):
        c.decal(fit(c, sc, h), d_1 + 0.87 - 1 / 24.1, yc, h, mode='text', where=fus & side)
        c.decal(fit(c, zh, zh_h), d_n - 2.4 - zh_w, zy, zh_h, mode='text', where=fus & side)
    def stbd(side):
        c.decal(fit(c, sc, h), d_n - aft - w + 1 / 24.1, yc, h, mode='text', where=fus & side)
        c.decal(fit(c, zh, zh_h), d_1 + 0.98, zy, zh_h, mode='text', where=fus & side)
    c.per_side(port, stbd)
    fin_all(c, C['green'])
    c.fin_decal(fit(c, mark(C['yellow']), 2.4), 0.52, 0.49, 0.39, mode='text')                          # reads the same on both sides
    c.engines(C['white']); c.nacelle_decal(fit(c, mark(C['green']), 0.75), 0.5, 0.45, 0.3, mode='text')
    c.tips(C['green']); c.hstab('#DADCDE'); c.pylons('#E4E6E8')
