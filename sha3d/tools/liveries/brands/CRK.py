"""Hong Kong Airlines (CRK): white front, red tail and aft fuselage, red and yellow ribbons that run from under the nose over the wing into the red, yellow swirls on the fin.

Looked at 3 photos of 2024 and 2026 (A320 from both sides). On the starboard side the characters run from the nose aft.
"""
from kit import *
from PIL import ImageFilter

C = dict(white='#F6F7F7', red='#B8181B', yellow='#F0B928', title='#B01A20')


def fit(c, img, h, w=None, ink=1.0):
    """the image brought down to the density of the texture first (thin strokes would drop out otherwise); h, w: its size on the aircraft (m);
    ink > 1 strengthens strokes narrower than a pixel, which would come out pale"""
    t = float(np.median(c.tex[c.fuselage()])); n = max(8, int(round(1.2 * h / t))); w = w or h * img.size[0] / img.size[1]
    m = max(6, int(round(1.2 * w / t))); out = Image.new('RGBa', (m, n), (0, 0, 0, 0)); out.paste(img.convert('RGBa').resize((m - 2, n), Image.BOX), (1, 0))      # (a clear column at both ends: decal() repeats the last one)
    out = out.convert('RGBA')
    if ink != 1.0: out.putalpha(out.getchannel('A').point(lambda v: min(255, int(round(v * ink)))))
    return out


# ribbons on the body (station / length, cabin eta), measured on a starboard and a port photo (they agree within 0.05 of eta); the same on both sides
TOP = [(0.100, -1.05), (0.136, -0.99), (0.163, -0.935), (0.190, -0.87), (0.2164, -0.725), (0.2431, -0.55), (0.2693, -0.345), (0.2903, -0.20), (0.3114, -0.05), (0.3325, 0.065), (0.3538, 0.155), (0.3751, 0.225), (0.405, 0.285), (0.4442, 0.265), (0.4789, 0.24), (0.5136, 0.232), (0.5481, 0.25),
       (0.5825, 0.31), (0.5996, 0.37), (0.6166, 0.45), (0.6335, 0.555), (0.6504, 0.67), (0.6672, 0.80), (0.681, 0.94), (0.690, 1.08), (0.698, 1.3)]                             # upper edge of the red
MID = [(0.100, -1.08), (0.1365, -1.0), (0.163, -0.955), (0.190, -0.885), (0.2166, -0.79), (0.2433, -0.63), (0.2695, -0.445), (0.2906, -0.30), (0.3117, -0.155), (0.3328, -0.045), (0.3542, 0.035), (0.3756, 0.09), (0.4162, 0.125), (0.4447, 0.12), (0.4683, 0.075), (0.4972, 0.0), (0.5256, -0.085),
       (0.5497, -0.18), (0.591, -0.35), (0.615, -0.43), (0.650, -0.52), (0.6837, -0.585), (0.7071, -0.62), (0.7394, -0.66), (0.7682, -0.71), (0.80, -0.80), (0.83, -0.95), (0.85, -1.1)]                              # red above, yellow below
LOW = [(0.70, -1.1), (0.683, -1.0), (0.655, -0.92), (0.617, -0.80), (0.5822, -0.60), (0.5506, -0.39), (0.5225, -0.25), (0.4978, -0.16), (0.4567, -0.07), (0.428, -0.04), (0.400, -0.04), (0.3764, -0.055), (0.3549, -0.095), (0.3336, -0.18), (0.3124, -0.32), (0.2912, -0.45), (0.270, -0.58), (0.2437, -0.735), (0.2168, -0.85), (0.190, -0.905), (0.163, -0.965), (0.1365, -1.01), (0.100, -1.1)]
UP = [(0.728, 1.25), (0.7195, 1.0), (0.7035, 0.72), (0.687, 0.555), (0.670, 0.43), (0.650, 0.355), (0.6245, 0.28), (0.594, 0.235), (0.5625, 0.20), (0.533, 0.21), (0.500, 0.24)]                                   # the second yellow ribbon, upper edge
UPL = [(0.500, 0.23), (0.533, 0.18), (0.5625, 0.135), (0.594, 0.115), (0.622, 0.115), (0.6485, 0.165), (0.6735, 0.255), (0.6955, 0.36), (0.7175, 0.505), (0.7365, 0.70), (0.7535, 0.96), (0.766, 1.25)]

# yellow swirls, measured on the fin of the starboard photo (in units of 1/5.4 pixel)
_LE, _TE, _ROOT, _TIP = ((400, 88), (1120, 840)), ((45, 65), (368, 1100)), 1042, 50
_SW = [[(455, 200), (400, 212), (330, 245), (250, 300), (210, 350), (198, 405), (210, 460), (250, 530), (330, 590), (430, 635), (540, 665), (650, 685), (750, 705), (850, 740), (950, 775), (1050, 815), (1118, 846), None, (1165, 850), (930, 600), None, (880, 608), (800, 592), (700, 578), (600, 565), (500, 540), (400, 490), (320, 430), (285, 380), (275, 340), (290, 295), (330, 250), (400, 215), (455, 202)],
       [(460, 204), (400, 225), (340, 262), (308, 300), (302, 350), (320, 400), (370, 455), (450, 505), (550, 540), (650, 553), (750, 557), (822, 560), None, (900, 560), (830, 505), None, (775, 508), (700, 500), (620, 495), (540, 478), (450, 440), (380, 390), (345, 350), (335, 315), (350, 275), (390, 240), (460, 208)],
       [(466, 209), (420, 228), (380, 262), (362, 300), (370, 345), (410, 395), (470, 435), (540, 460), (620, 472), (700, 473), (745, 471), None, (810, 470), (770, 435), None, (715, 437), (650, 437), (580, 430), (510, 408), (450, 375), (410, 335), (396, 300), (405, 265), (430, 235), (468, 212)],
       [(545, 247), (505, 262), (492, 295), (505, 325), (540, 350), (590, 370), (640, 375), (660, 362), None, (720, 362), (600, 235)],
       [(1142, 880), (1050, 838), (950, 795), (850, 755), (760, 730), (680, 720), (600, 727), (540, 755), (508, 800), (510, 850), (540, 900), (600, 940), (680, 960), (750, 955), (810, 930), (850, 890), (855, 860), (840, 835), (800, 810), (760, 803), (738, 806), None, (770, 820), (785, 845), (775, 865), (740, 875), (700, 865), (668, 840), (662, 815), (690, 793), (750, 785), (830, 793), (900, 805), (1000, 836), (1142, 880)]]


def runs(pts, n=6):
    """spline points of a run list (None = corner)"""
    r = [[]]
    for p in pts:
        if p is None: r.append([r[-1][-1]])
        else: r[-1].append(p)
    out = []
    for q in r: out += spline(q, n) if len(q) > 2 else q
    return out


def flower(color, px=600):
    """the five-petal flower ahead of the Chinese title, own shape"""
    p = f'<path d="M0 -26 C-34 -40 -40 -78 12 -132 C13 -108 42 -88 36 -56 C32 -38 18 -30 0 -26 Z" fill="{color}"/><path d="M-3 -30 C-10 -44 -4 -56 8 -62 C6 -50 12 -42 16 -36 Z" fill="{C["white"]}"/>'
    return svg_image('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-135 -135 270 252">' + ''.join(f'<g transform="rotate({72 * k})">{p}</g>' for k in range(5)) + '</svg>', px)


def wordmark(color, px=400):
    """HONGKONG AIRLINES in capitals with slightly larger initials, made bolder (stems about a fifth of the height, as on photo 203968332) and slanted"""
    im = smallcaps_image([('H', 1.07), ('ONGKONG ', 1.0), ('A', 1.09), ('IRLINES', 1.0)], 'Marcellus', 400, px, color, spacing=0.03); k = 0.18; b = 40
    a = Image.new('L', (im.size[0] + int(k * im.size[1]) + 2 * b, im.size[1] + 2 * b), 0); a.paste(im.getchannel('A'), (b, b)); a = a.filter(ImageFilter.MaxFilter(35))
    a = a.transform(a.size, Image.AFFINE, (1, k, -k * a.size[1], 0, 1, 0), Image.BICUBIC); bb = a.getbbox(); a = a.crop(bb)
    out = Image.new('RGBA', a.size, tuple(int(round(v * 255)) for v in hex_rgb(color)) + (0,)); out.putalpha(a); return out


BRAND = dict(
    code='CRK', name='Hong Kong Airlines', livery='white front, red aft fuselage and fin, yellow ribbons and swirls', since=None,
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo 193360361 (#BB3224, hazy) and 143660552'), yellow=(C['yellow'], 'measured on photo 143660552'), title=(C['title'], 'measured on photo 193360361')),
    refs=[photo(193360361, 'S5A-0043', 'CC BY 4.0', 2026, 'A320, starboard side'), photo(143660552, 'Windmemories', 'CC BY-SA 4.0', 2024, 'A320 with sharklets, port side'),
          photo(203968332, 'S5A-0043', 'CC BY 4.0', 2026, 'A320 with sharklets, port side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: Noto Sans TC (OFL), slanted, nearest free face; HONGKONG AIRLINES: Marcellus (OFL) made bolder and slanted; flower and swirls: own shapes',
    unknown=['the belly from below', 'the inboard side of the engines'],
    note='The small "Brand Hong Kong" picture below the windows is left out.',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['red'], tail2=C['yellow'], eng=C['white'], tip=C['red']),
)


def paint(c):
    base(c, C['white'])
    fus = c.fuselage(); S = lambda x: x * c.L
    P = lambda pts, col: c.poly(pts, col, 'cabin', where=fus)
    P(runs(MID) + runs(LOW), C['yellow'])
    P(runs(TOP) + [(1.1, 1.3), (1.1, -1.4), (0.87, -1.4)] + runs(MID)[::-1], C['red']); P(runs(UP) + runs(UPL), C['yellow'])
    # white frame around the aft doors
    d, w, h = c.doors[-1], 1.12, 2.12; q = np.maximum(np.abs(c.s - d) - w / 2 + 0.2, 0), np.maximum(np.abs(c.y - c.winY) - h / 2 + 0.2, 0); r = np.hypot(*q) - 0.2; r = np.where((q[0] == 0) & (q[1] == 0), -0.2, r)
    r = np.maximum(r, np.maximum(np.abs(c.s - d) - w / 2, np.abs(c.y - c.winY) - h / 2)); c.paint(c.aa(np.abs(r + 0.05) - 0.05), C['white'], where=fus)
    # from the nose aft on both sides: flower, the characters (no character is mirrored), then the English name, which reads from left to right
    y = c.winY + 0.15 * c.H; w = S(0.0315); c.decal(fit(c, flower(C['title']), 0.93, w, ink=1.3), S(0.1802), y, 0.93, width=w, mode='text', where=fus)
    for order, side in (('香港航空', c.side <= 0), ('空航港香', c.side > 0)):
        im = zh_image(order, 'Noto Sans TC', 900, C['title'], spacing=0.55, shear=0.1); w, h = S(0.0915), 0.135 * c.H; c.decal(fit(c, im, h, w, ink=1.4), S(0.218), y, h, width=w, mode='text', where=fus & side)
    im = wordmark(C['title']); w, h = S(0.2345), 0.14 * c.H; c.decal(fit(c, im, h, w, ink=1.3), S(0.345), y, h, width=w, mode='text', where=fus)
    fin_all(c, C['red'])
    for sw in _SW: c.poly(photo_fin(runs(sw), _LE, _TE, _ROOT, _TIP), C['yellow'], 'fin', where=c.fin_proper(0.02))
    c.poly([(-0.03, 0.12), (0.012, 0.12), (0.03, 0.93), (-0.03, 0.93)], '#E8E9EA', 'fin', where=c.fin_proper(0.01))                                   # bare leading edge
    c.engines(C['white']); c.tips(C['white']); c.hstab('#DADCDE'); c.pylons('#E4E6E8')
