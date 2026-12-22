"""Juneyao Air (DKH): white fuselage, dark red fin and engines with the round gold phoenix emblem, dark red titles in English and Chinese.

Looked at 8 photos of 2024 to 2026 (A321 from both sides, A321neo from the left, 787-9 from both sides). The A321neo carries the Chinese title farther forward (no door there); here it stays aft of door 2.
"""
from kit import *

C = dict(white='#F6F7F7', red='#760F2C', gold='#D6AB72', line='#A07C44', title='#84102F', ribbon='#C49A66')


def fit(c, img, h, w=None):
    """the image brought down to the density of the texture first (thin strokes would drop out otherwise); h, w: its size on the aircraft (m)"""
    t = float(np.median(c.tex[c.fuselage()])); n = max(8, int(round(1.2 * h / t))); w = w or h * img.size[0] / img.size[1]
    m = max(6, int(round(1.2 * w / t))); out = Image.new('RGBa', (m, n), (0, 0, 0, 0)); out.paste(img.convert('RGBa').resize((m - 2, n), Image.BOX), (1, 0))      # (a clear column at both ends: decal() repeats the last one)
    return out.convert('RGBA')


def path(pts, n=8, closed=False):
    """a smooth path through points; None between two points = a corner there"""
    runs = [[]]
    for p in pts:
        if p is None: runs.append([runs[-1][-1]])
        else: runs[-1].append(p)
    out = []
    for r in runs: out += spline(r, n) if len(r) > 2 else r
    return 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in out) + (' Z' if closed else '')


# the emblem in its ring, own shapes measured on the fin (starboard photo); 1010 units = its diameter; the head looks to the right here
_BODY = [(890, 670), (640, 680), (440, 684), (370, 656), (318, 592), (298, 520), (306, 440), (328, 388), (350, 330), (440, 292), (500, 270), (560, 215), (620, 186), (680, 176), (722, 200), (744, 256), None, (800, 258), (850, 280), (879, 322), (880, 370), (850, 402), None,
         (812, 384), None, (832, 366), (826, 348), (790, 338), (752, 338), None, (766, 372), (755, 415), (715, 430), (680, 412), None, (704, 396), (706, 380), (660, 374), (610, 394), (572, 430), (545, 448), (518, 446), (490, 424), (455, 446), (432, 486), (436, 540), (480, 566), (530, 560), (600, 560), None,
         (622, 512), (680, 486), (760, 482), (850, 484), (905, 458), (960, 440), (985, 455), (960, 512), (900, 562), None, (945, 568), (990, 610), (1015, 662), (1006, 724), (960, 774), (880, 796), (700, 800), (500, 800), (250, 798), (190, 755), (176, 700), (240, 712), (500, 716), (750, 708), (890, 698)]
_CURLS = [([(470, 282), (410, 300), (368, 288), (358, 252), (386, 228), (412, 222)], 44), ([(370, 345), (285, 356), (222, 400), (190, 470), (204, 522), (244, 528), (262, 496), (262, 470)], 42), ([(452, 598), (500, 588), (520, 545), (504, 505), (472, 496)], 36),
          ([(215, 745), (190, 700), (200, 655), (240, 640), (280, 674)], 44), ([(930, 470), (962, 440), (950, 404), (912, 398), (900, 420), (916, 436)], 34),
          ([(420, 790), (320, 790), (268, 826), (276, 880), (320, 890), (344, 854)], 42), ([(262, 850), (300, 915), (375, 968), (470, 996), (570, 982), (640, 930), (700, 862), (768, 812), (836, 808), (876, 850), (866, 902), (832, 914), (812, 888)], 48),
          ([(612, 944), (628, 885), (600, 832), (552, 828), (522, 862), (530, 906), (560, 904)], 40)]
_LINES = [[(360, 340), (420, 360), (350, 420), (328, 510), (350, 600), (440, 660), (640, 652), (880, 656)], [(440, 325), (520, 296), (585, 232), (640, 212), (690, 236)], [(640, 540), (616, 580), (640, 624), (710, 630)], [(700, 486), (640, 520)], [(730, 560), (760, 606), (800, 560), (826, 604)], [(850, 548), (920, 506), (950, 460)],
          [(270, 772), (500, 766), (760, 752), (940, 736)], [(340, 940), (470, 962), (560, 950)]]


def emblem(gold, line=None, px=900):
    s = ''.join(f'<path d="{path(p)}" fill="none" stroke="{gold}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>' for p, w in _CURLS)
    l = ''.join(f'<path d="{path(p)}" fill="none" stroke="{line}" stroke-width="11" stroke-linecap="round"/>' for p in _LINES) if line else ''
    eye = f'<path d="M598 280 L640 246 L634 268 L660 292 Z" fill="{C["red"]}"/>' if line else ''
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="68 93 1024 1024"><g transform="translate(1160 0) scale(-1 1)"><circle cx="580" cy="605" r="478" fill="none" stroke="{gold}" stroke-width="58"/>'
                     f'<path d="{path(_BODY, closed=True)}" fill="{gold}"/>{s}{l}{eye}</g></svg>', px)


# ---- the ribbon of the 787-9 (station / length, cabin eta), measured on a port photo, the loop on a starboard photo of the same scheme; the same on both sides
_LOOP_OUT = [(0.091, -0.84), (0.129, -0.81), (0.149, -0.745), (0.170, -0.65), (0.190, -0.525), (0.211, -0.36), (0.231, -0.21), (0.252, -0.056), (0.2725, 0.10), (0.293, 0.235), (0.3195, 0.307), (0.340, 0.25), (0.3557, 0.10), (0.352, -0.05), (0.342, -0.226), (0.323, -0.40), (0.297, -0.605), (0.276, -0.81), (0.257, -1.0), (0.250, -1.1)]
_LOOP_IN = [(0.236, -1.1), (0.247, -1.0), (0.264, -0.824), (0.286, -0.605), (0.311, -0.386), (0.330, -0.196), (0.3367, -0.05), (0.335, 0.066), (0.3247, 0.154), (0.3075, 0.198), (0.2905, 0.150), (0.2725, 0.0), (0.252, -0.18), (0.231, -0.37), (0.211, -0.54), (0.190, -0.70), (0.170, -0.79), (0.149, -0.845), (0.129, -0.86)]
_ROOT = [(0.345, -1.05), (0.366, -0.95), (0.390, -0.60), (0.4075, -0.33), (0.4235, -0.09), None, (0.454, -0.18), (0.435, -0.45), (0.410, -0.80), (0.395, -1.05)]
_DOME = [(0.440, 0.30), (0.4515, 0.416), (0.4655, 0.508), (0.4795, 0.538), (0.4935, 0.515), (0.5075, 0.44), (0.5215, 0.31), (0.532, 0.17), None, (0.517, 0.24), (0.5028, 0.27), (0.489, 0.225), (0.4785, 0.13), None, (0.473, 0.21), (0.4655, 0.285), (0.4515, 0.305), (0.440, 0.29)]
_HUMP1 = [(0.408, -0.33), (0.4235, -0.087), (0.4326, 0.172), (0.440, 0.300), (0.4515, 0.322), (0.4655, 0.300), (0.473, 0.225), (0.4785, 0.126), None, (0.470, 0.035), (0.461, -0.07), (0.454, -0.18), (0.440, -0.42)]
_HUMP2 = [(0.4785, 0.13), (0.489, 0.24), (0.5028, 0.285), (0.517, 0.26), (0.529, 0.19), (0.540, 0.035), (0.5513, -0.10), (0.5634, -0.225), (0.5765, -0.35), None, (0.5635, -0.45), (0.545, -0.52), (0.520, -0.48), (0.5056, -0.38), (0.4963, -0.18), (0.487, 0.03), (0.4785, 0.13)]
_EDGE = [(0.637, -0.863), (0.6535, -0.726), (0.6625, -0.573), (0.6715, -0.405), (0.6805, -0.22), (0.6895, -0.054), (0.703, 0.145), (0.7165, 0.297), (0.730, 0.41), (0.7435, 0.51), (0.7615, 0.618), (0.7795, 0.687), (0.7975, 0.74), (0.8155, 0.747), (0.8335, 0.725), (0.847, 0.663), (0.8605, 0.57), (0.8785, 0.48), (0.910, 0.47), (0.9415, 0.56), (0.9595, 0.70)]
_GOLD = [(0.985, 0.62), (0.9685, 0.37), (0.94, 0.30), (0.879, 0.30), (0.865, 0.32), (0.8535, 0.465), (0.8425, 0.54), (0.8245, 0.564), (0.8065, 0.572), (0.7885, 0.55), (0.7705, 0.496), (0.7525, 0.42), (0.7345, 0.312), (0.721, 0.19), (0.7075, 0.022), (0.694, -0.19), (0.6805, -0.45), (0.6625, -0.68), (0.6445, -0.833), (0.626, -0.915)]
_FRONT = [(0.626, -0.91), (0.6175, -0.91), (0.590, -0.894), (0.572, -0.847), (0.554, -0.756), (0.5355, -0.63), None, (0.5494, -0.57), (0.5635, -0.466), (0.576, -0.35), (0.590, -0.115), (0.604, 0.13), (0.6175, 0.374), (0.631, 0.60), (0.6445, 0.763), (0.6625, 0.91), (0.676, 0.98), (0.690, 1.2)]


def runs(pts, n=6):
    """spline points of a run list (None = corner)"""
    r = [[]]
    for p in pts:
        if p is None: r.append([r[-1][-1]])
        else: r[-1].append(p)
    out = []
    for q in r: out += spline(q, n) if len(q) > 2 else q
    return out


def ribbon(c):
    fus = c.fuselage(); P = lambda pts, col: c.poly(pts, col, 'cabin', where=fus)
    P(runs(_LOOP_OUT) + runs(_LOOP_IN), C['ribbon']); P(runs(_ROOT), C['red'])
    P(runs(_HUMP1), C['ribbon']); P(runs(_HUMP2), C['ribbon']); P(runs(_DOME), C['red'])
    P(runs(_EDGE) + [(0.965, 1.3), (0.690, 1.3)] + runs(_FRONT)[::-1], C['red']); P(runs(_EDGE) + runs(_GOLD), C['ribbon'])


BRAND = dict(
    code='DKH', name='Juneyao Air', livery='white, dark red fin and engines with the round gold phoenix emblem', since=2018,
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo 192850715 (#A3344F, in haze), set darker because the renderer lightens it'), gold=(C['gold'], 'measured on photo 192850715'), title=(C['title'], 'measured on photo 192850715, set darker as the fin'),
                ribbon=(C['ribbon'], 'approx (metallic gold: from brown in the shade to #D2B38E in the sun on photo 147587668)')),
    refs=[photo(192850715, '4300streetcar', 'CC BY 4.0', 2026, 'A321, starboard side'), photo(143661471, 'Windmemories', 'CC BY-SA 4.0', 2024, 'A321, port side'), photo(164028137, 'kitmasterbloke', 'CC BY 2.0', 2025, 'A321neo, port side'),
          photo(147587668, 'Windmemories', 'CC BY-SA 4.0', 2024, '787-9 with the ribbon, port side'), photo(147587669, 'Windmemories', 'CC BY-SA 4.0', 2024, '787-9 with the ribbon, starboard side'),
          photo(202582615, 'Benlisquare', 'CC BY-SA 4.0', 2026, '787-9 with the ribbon, port side'), photo(193048471, '4300streetcar', 'CC BY 4.0', 2026, '787-9 with another design aft, starboard side'),
          photo(143670184, 'Windmemories', 'CC BY-SA 4.0', 2024, '787-9 with a third design aft, port side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: ZCOOL XiaoWei (OFL) made bolder and wider, nearest free face; JUNEYAO AIR: Marcellus (OFL) made bolder; the emblem: own shapes, simplified',
    unknown=['the belly from below'],
    note='The 787-9s wear different pictures on the aft fuselage (ribbon, flowers and others); the ribbon is drawn for all of them.',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['red'], tail2=C['gold'], eng=C['red'], tip=C['red']),
)


def paint(c):
    base(c, C['white'])
    if c.key == 'b788': ribbon(c)
    fus = c.fuselage(); S = lambda x: x * c.L
    # from the nose aft on both sides: emblem, JUNEYAO AIR, (door 2,) the Chinese title; every title reads from left to right
    b787 = c.key == 'b788'; y = c.winY + (0.145 if b787 else 0.155) * c.H
    e, en, zh = ((0.1305, 0.1475), (0.1515, 0.271), (0.316, 0.437)) if b787 else ((0.140, 0.1555), (0.1615, 0.2875), (0.328, 0.4415))
    w = S(e[1] - e[0]); c.decal(fit(c, emblem('#94744A'), 0.125 * c.H, w), S(e[0]), y, 0.125 * c.H, width=w, mode='mirror', where=fus)
    im = text_image('JUNEYAO AIR', font('Marcellus', 400), 420, C['title'], spacing=0.05, stroke=20); w, h = S(en[1] - en[0]), 0.137 * c.H; c.decal(fit(c, im, h, w), S(en[0]), y, h, width=w, mode='text', where=fus)
    im = text_image('吉祥航空', font('ZCOOL XiaoWei', 400), 420, C['title'], spacing=0.05, stroke=11); w, h = S(zh[1] - zh[0]), 0.145 * c.H; c.decal(fit(c, im, h, w), S(zh[0]), y, h, width=w, mode='text', where=fus)
    fin_all(c, C['red'])
    k, u, v = (0.44, 0.535, 0.33) if b787 else (0.53, 0.545, 0.41); c.fin_decal(fit(c, emblem(C['gold'], C['line']), k * (c.fin['yT'] - c.fin['yR'])), u, v, k)
    c.engines(C['red'], lip='#C4C8CC', lip_len=0.045); c.nacelle_decal(fit(c, emblem(C['gold']), 0.85), 0.62, 0.45, 0.38)
    c.tips(C['red']); c.hstab('#DADCDE'); c.pylons('#E4E6E8')
