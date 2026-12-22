"""China Southern (CSN): white aircraft, blue fin with the red kapok flower, a band of three stripes (light blue, dark blue, blue) from the nose along the windows, dark characters and capitals above the windows.

Looked at 11 photos of 2024 to 2026 (A330 from both sides; 737-800, 737 MAX, 777, A320, A321, A321neo and A350 from the right). On the starboard side the characters run from the nose aft.
"""
from kit import *

C = dict(white='#F6F7F7', fin='#0570C6', stripe='#2276C0', navy='#10255C', low='#1F72B8', gold='#C9A889', red='#C0141A', title='#0B0D12')


def fit(c, img, h, w=None):
    """the image brought down to the density of the texture first (thin strokes would drop out otherwise); h, w: its size on the aircraft (m)"""
    t = float(np.median(c.tex[c.fuselage()])); n = max(8, int(round(1.2 * h / t))); w = w or h * img.size[0] / img.size[1]
    m = max(6, int(round(1.2 * w / t))); out = Image.new('RGBa', (m, n), (0, 0, 0, 0)); out.paste(img.convert('RGBa').resize((m - 2, n), Image.BOX), (1, 0))      # (a clear column at both ends: decal() repeats the last one)
    return out.convert('RGBA')


def outline(pts, n=10):
    """an outline through points; None between two points = a corner there (the curve is broken)"""
    runs = [[]]
    for p in pts:
        if p is None: runs.append([runs[-1][-1]])
        else: runs[-1].append(p)
    out = []
    for r in runs: out += spline(r, n) if len(r) > 2 else r
    return 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in out) + ' Z'


def kapok(px=1000):
    """the kapok flower, own outlines measured on the fin (right half, mirrored about x = 645); red parts with a white edge"""
    curl = [(750, 772), None, (750, 620), (751, 510), (760, 460), (782, 424), (820, 398), (870, 384), (925, 383), (985, 400), (1030, 435), (1060, 480), (1069, 530), (1056, 570), (1026, 595), (990, 603), (956, 590), (936, 562), (934, 532), (943, 507), (962, 487), None,
            (940, 474), (905, 469), (870, 478), (845, 500), (833, 535), (830, 590), (830, 742), None, (792, 752), (750, 772)]
    inner = [(664, 742), None, (666, 640), (668, 540), (680, 480), (704, 435), (738, 400), (776, 374), (800, 366), (845, 356), (880, 352), None, (842, 372), (800, 392), (757, 428), (732, 478), (722, 545), (720, 660), (719, 786), None, (692, 758), (664, 742)]
    tri = [(645, 444), None, (690, 392), (727, 344), None, (645, 350), (645, 350)]
    cup = [(645, 1016), (694, 1010), (745, 989), (790, 948), (818, 892), (832, 830), (836, 776), None, (806, 788), (778, 818), (752, 862), (736, 890), None, (724, 862), (700, 818), (672, 792), (645, 783), (645, 783)]
    ball = lambda x, y, r: f'M{x - r} {y} a{r} {r} 0 1 0 {2 * r} 0 a{r} {r} 0 1 0 {-2 * r} 0 Z'
    half = [outline(curl), outline(inner), outline(tri), outline(cup), ball(778, 290, 38), 'M768 320 h14 v58 h-14 Z']; mid = [ball(645, 262, 38), 'M638 295 h14 v55 h-14 Z']
    d = ' '.join(half); m = ' '.join(mid)
    g = lambda extra: f'<g {extra}><path d="{d}"/><path transform="translate(1290 0) scale(-1 1)" d="{d}"/><path d="{m}"/></g>'
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="196 192 898 856">{g(chr(34).join(["fill=", "#FFFFFF", " stroke=", "#FFFFFF", " stroke-width=", "50", " stroke-linejoin=", "round", ""]))}'
                     f'{g(chr(34).join(["fill=", C["red"], ""]))}</svg>', px)


BRAND = dict(
    code='CSN', name='China Southern Airlines', livery='white, blue fin with the red kapok flower, three-part blue stripe below the windows', since=None,
    colors=dict(white=(C['white'], 'approx'), fin=(C['fin'], 'measured on photo 147929499 (#016CC5) and 188658675 (#0996E5), between the two'), stripe=(C['stripe'], 'measured on photo 147929499, 188658675'), navy=(C['navy'], 'measured on photo 147929499, 188658675'),
                low=(C['low'], 'measured on photo 147929499, 188658675'), red=(C['red'], 'measured on photo 147929499, 188658675'), title=(C['title'], 'approx (almost black on the photos)')),
    refs=[photo(147929499, 'Windmemories', 'CC BY-SA 4.0', 2024, '737-800, starboard side'), photo(188658675, '4300streetcar', 'CC BY 4.0', 2026, 'A330-300, port side'), photo(193051877, '4300streetcar', 'CC BY 4.0', 2026, 'A330-300, starboard side'),
          photo(164059077, 'Windmemories', 'CC BY-SA 4.0', 2025, 'A330-300, starboard side'),
          photo(151153936, 'Alec Wilson', 'CC BY-SA 2.0', 2024, '737 MAX 8, starboard side'), photo(174411077, 'Inahohara313', 'CC BY-SA 4.0', 2025, '777-300ER, starboard side'),
          photo(196056644, 'Tim Wu', 'CC BY-SA 4.0', 2026, 'A321neo, starboard side'), photo(192911487, '4300streetcar', 'CC BY 4.0', 2026, 'A321, starboard side'),
          photo(192761874, '4300streetcar', 'CC BY 4.0', 2026, 'A350-900, starboard side'), photo(204422103, 'S5A-0043', 'CC BY 4.0', 2026, 'A320, starboard side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: Noto Sans SC (OFL), nearest free face; CHINA SOUTHERN: Marcellus (OFL), a little bolder; the flower: own outlines',
    unknown=['the port side of all types but the A330', 'the winglets of the 737-800 (the aircraft on the photo has none)', 'the inboard side of the engines', 'the belly from below'],
    runtime=dict(top=C['white'], belly=C['white'], tail=C['fin'], tail2=C['red'], eng=C['white'], tip=C['fin']),
)

# the stripe: edges from the top down (station / length, cabin eta), measured on a narrow-body and a wide-body photo
NARROW = dict(win=0.231, edges=([(-0.02, 0.09), (0.05, 0.09), (0.12, 0.075), (0.45, 0.07), (0.8, 0.10)], [(-0.02, -0.03), (0.05, -0.035), (0.12, -0.048), (0.45, -0.05), (0.8, -0.018)],
                     [(-0.02, -0.46), (0.015, -0.44), (0.05, -0.385), (0.095, -0.325), (0.13, -0.28), (0.23, -0.25), (0.45, -0.21), (0.8, -0.205)], [(-0.02, -0.60), (0.015, -0.57), (0.05, -0.51), (0.095, -0.445), (0.13, -0.40), (0.23, -0.355), (0.45, -0.31), (0.8, -0.325)]),
              ends=(1.75, 2.95, 4.4), cut=0.25)
WIDE = dict(win=0.298, edges=([(-0.02, 0.15), (0.06, 0.15), (0.126, 0.125), (0.5, 0.14), (0.8, 0.14)], [(-0.02, 0.045), (0.06, 0.045), (0.126, 0.02), (0.5, 0.04), (0.8, 0.04)],
                   [(-0.02, -0.27), (0.012, -0.245), (0.057, -0.185), (0.126, -0.135), (0.5, -0.105), (0.8, -0.105)], [(-0.02, -0.40), (0.012, -0.37), (0.057, -0.29), (0.126, -0.215), (0.5, -0.19), (0.8, -0.19)]),
            ends=(0.8, 2.2, 4.0), cut=0.35)
# titles: stations of the characters and of the English name (measured on a photo of each; on the A320 the English name stands behind the overwing exits)
TITLES = dict(b738=((0.159, 0.297), (0.3166, 0.4386)), a333=((0.1135, 0.254), (0.300, 0.438)), a321=((0.136, 0.289), (0.333, 0.470)), a320=((0.160, 0.3405), (0.398, 0.566)), b77w=((0.107, 0.212), (0.246, 0.346)), a359=((0.121, 0.2625), (0.3025, 0.440)))

# the flower on the fin: height / fin height, place along the chord, height of its middle
FLOWER = dict(b738=(0.385, 0.575, 0.41), a333=(0.45, 0.60, 0.41), a321=(0.465, 0.60, 0.375), a320=(0.45, 0.60, 0.38), b77w=(0.46, 0.55, 0.36), a359=(0.47, 0.57, 0.37))


def paint(c):
    base(c, C['white'])
    wide = c.key in ('a333', 'a359', 'b77w', 'b788'); G = WIDE if wide else NARROW
    fus = c.fuselage(); y0, y1, y2, y3 = (c.curve([(q, (e - G['win']) / 2) for q, e in p], 'win') for p in G['edges'])        # (the stripe keeps its distance from the window row)
    for hi, lo, col, back in ((y0, y1, C['stripe'], G['ends'][0]), (y1, y2, C['navy'], G['ends'][1]), (y2, y3, C['low'], G['ends'][2])):
        t = np.clip((hi - c.y) / np.maximum(hi - lo, 0.05), 0, 1); end = c.doors[-1] - back - G['cut'] * t                 # slanted cut, stepped from band to band
        c.paint(c.aa(np.maximum(np.maximum(c.y - hi, lo - c.y), c.s - end)) * fus, col)
        if col != C['stripe']: c.band(hi, 0.045, C['gold'], where=fus & (c.s < end))
    # characters, then the English name, from the nose aft on both sides (photos of both sides); no character is mirrored
    (a0, a1), (b0, b1) = TITLES[c.key]; S = lambda x: x * c.L; h, y = 0.135 * c.H, c.winY + 0.155 * c.H
    for order, side in (('中国南方航空', c.side <= 0), ('空航方南国中', c.side > 0)):
        w = S(a1 - a0); c.decal(fit(c, zh_image(order, 'Noto Sans SC', 900, C['title'], spacing=0.8), h, w), S(a0), y, h, width=w, mode='text', where=fus & side)
    en = text_image('CHINA SOUTHERN', font('Marcellus', 400), 420, C['title'], spacing=0.04, stroke=20); w = S(b1 - b0); h = 0.10 * c.H
    c.decal(fit(c, en, h, w), S(b0), y, h, width=w, mode='text', where=fus)
    fin_all(c, C['fin'])
    k, u, v = FLOWER[c.key]; c.fin_decal(fit(c, kapok(), k * (c.fin['yT'] - c.fin['yR'])), u, v, k, mode='text')
    if c.key != 'a359': c.poly([(-0.03, 0.22), (0.018, 0.22), (0.035, 1.02), (-0.03, 1.02)], '#D9DCDF', 'fin', where=c.fin_proper(0.01))           # bare leading edge
    c.engines(C['white']); c.tips(C['white']); c.hstab('#DADCDE'); c.pylons('#E4E6E8')
    tip = (c.part == 'tip') & (c.nrm[:, 2] * np.sign(c.z) > 0)                                                            # winglets: blue with a small flower outside, white inside
    if c.key not in ('b738', 'b77w'): c.paint(tip.astype(float), C['fin'])
    if c.key == 'a333':
        s0, s1 = np.percentile(c.s[tip], [2, 98]); b0, b1 = np.percentile(c.y[tip], [2, 98]); c.decal(fit(c, kapok(), 0.75), s0 + 0.62 * (s1 - s0), b0 + 0.60 * (b1 - b0), 0.75, mode='text', where=tip, s_anchor='center')
