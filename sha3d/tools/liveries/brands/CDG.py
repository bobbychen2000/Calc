"""Shandong Airlines (CDG): white body, dark blue SDA over a red ribbon, dark blue fin with the white disc of flying geese.

Looked at 2 photos of 2024 and 2025 (737-800, both sides). On the starboard side the Chinese characters run from the nose aft (read from right to left),
while SDA and the English title read normally: painted so here.
"""
from kit import *

C = dict(white='#F6F7F7', fin='#273A5E', ink='#1E2742', red='#E8452F', metal='#C4C9CE')

BRAND = dict(
    code='CDG', name='Shandong Airlines', livery='white body, SDA over a red ribbon, dark blue fin with the disc of flying geese', since=None,
    colors=dict(white=(C['white'], 'approx'), fin=(C['fin'], 'measured on photo 143669017 and 167612166, haze and shine taken out by eye'),
                ink=(C['ink'], 'measured on photo 143669017 and 167612166, haze taken out by eye'), red=(C['red'], 'measured on photo 143669017 and 167612166, mean of the two'),
                metal=(C['metal'], 'approx')),
    refs=[photo(143669017, 'Windmemories', 'CC BY-SA 4.0', 2024, '737-800, port side'), photo(167612166, 'JULIANISME', 'CC BY-SA 4.0', 2025, '737-800, starboard side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo', starboard_order='seen on photo 167612166: Chinese characters from the nose aft'),
    lettering='SDA: Vollkorn SC (OFL), nearest free face; Chinese title: BIZ UDGothic Bold (OFL), nearest free face; English title: Belleza (OFL), near to the Optima of the original',
    unknown=['the underside of the wings and the inboard side of the engines'],
    note='aircraft type written under the aft windows, and the small marks on the doors, are left out',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['fin'], tail2=C['white'], eng=C['white'], tip=C['fin'], stripe=C['red'], bellyLine=-1.0),
)

# the disc of geese (radius 100 round 0,0; forward = left): a white body, two thin white wings and the lower rim; between them the fin shows through
GEESE = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-103 -103 206 206"><g fill="W">
<path d="M16 -99 C2 -92 -13 -76 -18 -62 C-24 -46 -23 -32 -20 -17 C-17 -4 -15 8 -18 26 C-22 42 -42 58 -70 71 A100 100 0 0 1 16 -99 Z"/>
<path d="M-68 73 L42 70 C54 65 66 52 73 37 C79 22 76 6 77 -8 C81 -18 86 -26 95 -31 A100 100 0 0 1 -68 73 Z"/>
<path d="M45 -88 C32 -76 18 -61 11 -47 C6 -34 7 -20 10 -8 C13 6 10 18 8 28 C4 42 0 50 -8 60 C2 52 10 40 14 28 C18 14 20 4 17 -8 C13 -20 12 -32 17 -46 C24 -58 36 -68 52 -80 Z"/>
<path d="M74 -64 C62 -56 50 -44 44 -31 C40 -20 42 -10 45 2 C48 14 45 22 42 30 C38 42 34 50 28 60 C36 52 46 40 50 28 C54 14 52 6 49 -6 C46 -16 46 -24 50 -31 C56 -42 66 -48 80 -56 Z"/>
</g></svg>'''


def keyline(img, px, color):
    """the same image with a thin line of `color` round every letter (the SDA has one where it crosses the ribbon)"""
    from PIL import ImageFilter
    im = Image.new('RGBA', (img.size[0] + 4 * px, img.size[1] + 4 * px), (0, 0, 0, 0)); im.paste(img, (2 * px, 2 * px)); a = im.getchannel('A').filter(ImageFilter.MaxFilter(2 * px + 1))
    out = Image.new('RGBA', im.size, tuple(int(v * 255) for v in hex_rgb(color)) + (0,)); out.putalpha(a); out.alpha_composite(im); return out


def geese(col): return svg_image(GEESE.replace('"W"', f'"{col}"'))


def fine(c, img, h):
    """an image that will be h metres tall, reduced to twice the resolution of the texture there: the painter takes single points of it, so a larger one would come out ragged"""
    n = max(8, int(round(2 * h * c.A['kpm'] * c.S / c.A['size'])))
    return img if img.size[1] <= n else img.resize((max(1, round(img.size[0] * n / img.size[1])), n), Image.LANCZOS)


def paint(c):
    base(c, C['white'])
    d = c.doors[0]; w = c.winY; fus = c.fuselage()
    # the red ribbon: from in front of door 1 down through the door, up behind A and D, down again inside the D (metres aft of door 1, metres above the window line)
    top = [(-0.54, 0.36), (-0.32, -0.05), (0.0, -0.22), (0.48, -0.24), (0.95, -0.02), (1.35, 0.26), (1.87, 0.55), (2.5, 0.64), (3.0, 0.50), (3.41, 0.18), (3.61, -0.2), (3.67, -0.55)]
    bot = [(3.42, -0.56), (3.2, -0.27), (2.86, -0.01), (2.45, 0.14), (1.87, 0.12), (1.27, -0.2), (0.87, -0.5), (0.48, -0.71), (0.0, -0.79), (-0.44, -0.62), (-0.75, -0.31), (-0.95, 0.07)]
    c.poly([(d + a, w + b) for a, b in spline(top, 10) + spline(bot, 10)], C['red'], 'abs', where=fus)
    put_title(c, fine(c, keyline(text_image('SDA', font('Vollkorn SC', 700), 420, C['ink'], spacing=-0.06), 9, C['white']), 0.39 * c.H), 0.39, d + 1.03, dy=0.01, s1=d + 5.32)
    put_title_from_nose(c, lambda k: fine(c, zh_image('山東航空公司'[::k], 'BIZ UDGothic', 700, C['ink'], spacing=0.45), 0.158 * c.H), 0.158, d + 6.7, d + 12.7, dy=0.165)
    put_title(c, fine(c, text_image('SHANDONG  AIRLINES', font('Belleza', 400), 420, C['ink'], spacing=0.03, stretch=1.1, stroke=6), 0.112 * c.H), 0.112, d + 13.5, dy=0.16, s1=d + 21.2)
    fin_all(c, C['fin'])
    c.poly([(-0.2, 0.28), (0.035, 0.28), (0.05, 1.05), (-0.2, 1.05)], C['metal'], 'fin', where=c.fin_proper(0.2))          # bare metal leading edge
    c.fin_decal(geese(C['white']), 0.55, 0.39, 0.43, where=c.fin_proper())
    c.engines(C['white']); c.tips(C['fin']); c.hstab('#A9AFB5'); c.pylons('#DADDE0')
    t = c.part == 'tip'                                                    # the same disc, small, on both faces of the winglet
    if t.any():
        y1 = np.percentile(c.y[t], 99.5); q = t & (np.abs(c.y - (y1 - 1.6)) < 0.15); c.decal(fine(c, geese(C['white']), 0.55), float(np.median(c.s[q])) - 0.08, y1 - 1.6, 0.55, mode='mirror', where=t, s_anchor='center')
