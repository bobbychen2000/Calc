"""Air Macau (AMU): white aircraft, purple fin with the white dove over red petals, purple engines, dark purple titles AIR MACAU, 澳門航空 and airmacau.com.mo.

Looked at 3 photos of 2019 and 2023 (A321 from both sides). All titles read from left to right on both sides. No photo of an A330.
"""
from kit import *
from PIL import ImageFilter

C = dict(white='#F6F7F7', purple='#30245C', red='#C62636', title='#2A2150')


def fit(c, img, h, w=None, ink=1.0):
    """the image brought down to the density of the texture first (thin strokes would drop out otherwise); h, w: its size on the aircraft (m);
    ink > 1 strengthens strokes narrower than a pixel, which would come out pale"""
    t = float(np.median(c.tex[c.fuselage()])); n = max(8, int(round(1.2 * h / t))); w = w or h * img.size[0] / img.size[1]
    m = max(6, int(round(1.2 * w / t))); out = Image.new('RGBa', (m, n), (0, 0, 0, 0)); out.paste(img.convert('RGBa').resize((m - 2, n), Image.BOX), (1, 0))      # (a clear column at both ends: decal() repeats the last one)
    out = out.convert('RGBA')
    if ink != 1.0: out.putalpha(out.getchannel('A').point(lambda v: min(255, int(round(v * ink)))))
    return out


def runs(pts, n=8):
    """spline points of a run list (None = corner)"""
    r = [[]]
    for p in pts:
        if p is None: r.append([r[-1][-1]])
        else: r[-1].append(p)
    out = []
    for q in r: out += spline(q, n) if len(q) > 2 else q
    return out


# the dove (white) and the petals behind it (red), own shapes measured on the fin of a starboard photo (in units of 1/6 pixel); both run out at the trailing edge
_FIN = (((350, 120), (905, 860)), ((50, 60), (295, 1085)), 1080, 60)
_DOVE = [(0, 178), (80, 182), (150, 188), (220, 210), (290, 252), (345, 305), (390, 375), (425, 455), (443, 525), (448, 580), None, (460, 554), (490, 527), (530, 515), (566, 526), (588, 555), (597, 593), None, (572, 591), (550, 601), (538, 626), (535, 680), (525, 750), (500, 820), (460, 890), (410, 954), (350, 1000), (280, 1028), (180, 1060)]
_RED = [(0, 170), (80, 190), (150, 215), (215, 256), (265, 320), (300, 395), (318, 470), (318, 545), (306, 615), (290, 668), None, (340, 655), (390, 652), (440, 660), None, (426, 738), (396, 810), (356, 875), (310, 928), (262, 962), (160, 1010)]


def wordmark(color, px=400):
    """AIR MACAU in capitals with slightly larger initials, made bolder and slanted"""
    im = smallcaps_image([('A', 1.15), ('IR ', 1.0), ('M', 1.15), ('ACAU', 1.0)], 'Marcellus', 400, px, color, spacing=0.02); k = 0.16; b = 40
    a = Image.new('L', (im.size[0] + int(k * im.size[1]) + 2 * b, im.size[1] + 2 * b), 0); a.paste(im.getchannel('A'), (b, b)); a = a.filter(ImageFilter.MaxFilter(31))
    a = a.transform(a.size, Image.AFFINE, (1, k, -k * a.size[1], 0, 1, 0), Image.BICUBIC); a = a.crop(a.getbbox())
    out = Image.new('RGBA', a.size, tuple(int(round(v * 255)) for v in hex_rgb(color)) + (0,)); out.putalpha(a); return out


BRAND = dict(
    code='AMU', name='Air Macau', livery='white, dark purple fin with the white dove and red petals, purple engines', since=None,
    colors=dict(white=(C['white'], 'approx'), purple=(C['purple'], 'approx (between #211B3C on photo 81422420 in dull light and #5F4B5F on photo 84785817 in the sun, through a pane)'), red=(C['red'], 'approx (between #9A2E37 on photo 81422420 in dull light and #EC593D on photo 84785817 in the sun, through a pane)'), title=(C['title'], 'measured on photo 81422420')),
    refs=[photo(81422420, 'Melv_L - MACASR', 'CC BY-SA 2.0', 2019, 'A321 with sharklets, starboard side'), photo(146205965, 'Bahnfrend', 'CC BY-SA 4.0', 2023, 'A321 with sharklets, starboard side, at night'),
          photo(84785817, 'LN9267', 'CC BY-SA 4.0', 2019, 'A321 with sharklets, port side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: Noto Serif TC (OFL), slanted, nearest free face; AIR MACAU: Marcellus (OFL) made bolder and slanted; airmacau.com.mo: Open Sans Italic (OFL); the dove: own shape',
    transferred=dict(A333='A321'), unknown=['an A330 of this airline (no photo found; the A321 scheme is used)', 'whether airmacau.com.mo is also on the port side', 'whether the scheme changed after 2023', 'the belly from below', 'the inboard side of the engines'],
    runtime=dict(top=C['white'], belly=C['white'], tail=C['purple'], tail2=C['red'], eng=C['purple'], tip=C['purple']),
)


def paint(c):
    base(c, C['white'])
    fus = c.fuselage(); a321 = c.key == 'a321'; d1_, d2_, d4_ = c.doors[0], c.doors[1], c.doors[-1]; k = 1.0 if a321 else c.H / 4.14       # distances from the doors as on the A321
    def put(im, a, b, h, up, ink=1.7): c.decal(fit(c, im, h, b - a, ink=ink), a, c.winY + up * c.H, h, width=b - a, mode='text', where=fus)
    put(wordmark(C['title']), d1_ + 2.15 * k, d1_ + 6.85 * k, 0.15 * c.H, 0.15)                                                           # from the nose aft on both sides; everything reads from left to right
    put(zh_image('澳門航空', 'Noto Serif TC', 900, C['title'], spacing=0.32, shear=0.16), d2_ + 0.70 * k, d2_ + 4.95 * k, 0.165 * c.H, 0.165)
    put(text_image('airmacau.com.mo', font('Open Sans', 800, True), 420, C['title']), d4_ - 6.9 * k, d4_ - 1.75 * k, 0.12 * c.H, 0.125, ink=2.2)
    fin_all(c, C['purple'])
    for pts, col in ((_DOVE, C['white']), (_RED, C['red'])): c.poly(photo_fin(runs(pts), *_FIN), col, 'fin', where=c.fin_proper(0.02))
    c.poly([(-0.03, 0.22), (0.012, 0.22), (0.03, 0.93), (-0.03, 0.93)], '#E8E9EA', 'fin', where=c.fin_proper(0.01))                       # bare leading edge
    c.engines(C['purple'], lip_len=0.05); c.tips(C['purple']); c.hstab('#DADCDE'); c.pylons('#E4E6E8')
