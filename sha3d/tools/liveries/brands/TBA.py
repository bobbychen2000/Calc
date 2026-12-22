"""Tibet Airlines, also named Xizang Airlines (TBA): white body with a four-colour ribbon (red, yellow, green, blue) along the body, the same ribbon as a curl on the white fin.

Looked at 4 photos of 2018, 2025 and 2026 (A330-200, all from port).
"""
from kit import *

C = dict(white='#F6F7F7', red='#CC333F', yellow='#EBB41C', green='#529E46', blue='#165AAB', ink='#1B1D26')
BANDS = ('red', 'yellow', 'green', 'blue')

BRAND = dict(
    code='TBA', name='Tibet Airlines', livery='white body, ribbon in red, yellow, green and blue', since=None,
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo 186353807 and 202591513, mean of the two'), yellow=(C['yellow'], 'measured on photo 186353807 and 202591513, mean of the two'), green=(C['green'], 'measured on photo 186353807 and 202591513, mean of the two'),
                blue=(C['blue'], 'measured on photo 186353807 and 202591513, mean of the two'), ink=(C['ink'], 'measured on photo 186353807 and 202591513, mean of the two')),
    refs=[photo(186353807, '4300streetcar', 'CC BY 4.0', 2025, 'A330-200, port side'), photo(202591513, 'Benlisquare', 'CC BY-SA 4.0', 2026, 'A330-200, port side'), photo(69305865, 'MNXANL', 'CC BY-SA 4.0', 2018, 'A330-200, port side, from far away'), photo(73497289, 'emperornie', 'CC BY-SA 2.0', 2018, 'A330-200, port side, three-quarter front: the whole Tibetan title')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: LXGW WenKai TC Bold (OFL), slanted, nearest free face; English title: Asul Bold (OFL), slanted, nearest free face; Tibetan title: Jomolhari (OFL)',
    unknown=['the starboard side: same places, titles reading from left to right', 'the ribbon behind the wing, drawn on smoothly'],
    note='in May 2026 the aircraft still read TIBET AIRLINES, not XIZANG AIRLINES',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['white'], tail2=C['red'], eng=C['white'], tip=C['red'], stripe=C['red'], bellyLine=-1.0),
)

# the ribbon on the body (A330-200): station -> metres above the middle of the body; five edges from the top of the red to the foot of the blue
EDGES = [
    [(2.60, -0.10), (3.71, 0.11), (5.15, 0.26), (6.58, 0.40), (8.01, 0.49), (9.45, 0.55), (10.87, 0.59), (12.31, 0.61), (13.75, 0.61), (15.11, 0.59), (16.38, 0.57), (17.66, 0.53), (19.01, 0.47), (21.5, 0.32), (24.2, 0.10), (26.82, -0.10), (28.92, -0.23), (31.54, -0.33),
     (33.25, -0.32), (34.93, -0.28), (36.61, -0.23), (38.29, -0.16), (39.96, -0.07), (41.64, 0.04), (43.31, 0.17), (44.98, 0.35), (46.65, 0.67), (48.13, 1.21)],
    [(2.60, -0.10), (4.42, 0.04), (5.86, 0.13), (7.3, 0.18), (8.73, 0.20), (10.16, 0.20), (11.6, 0.18), (13.03, 0.14), (14.46, 0.08), (16.5, -0.02), (19.0, -0.17), (22, -0.38), (25, -0.60), (27.6, -0.71), (29.71, -0.74), (31.46, -0.74), (33.2, -0.68),
     (34.87, -0.61), (36.56, -0.53), (38.25, -0.41), (39.94, -0.29), (41.63, -0.13), (43.3, 0.06), (44.98, 0.27), (46.65, 0.62), (48.13, 1.21)],
    [(2.60, -0.10), (4.41, -0.03), (5.85, -0.02), (7.27, -0.03), (8.71, -0.08), (10.14, -0.14), (11.56, -0.20), (12.99, -0.27), (14.5, -0.35), (17, -0.50), (20, -0.72), (24, -0.98), (28.01, -1.12), (29.59, -1.13), (31.36, -1.10), (33.1, -1.03),
     (34.8, -0.92), (36.51, -0.78), (38.21, -0.64), (39.91, -0.46), (41.61, -0.25), (43.3, -0.02), (44.98, 0.21), (46.65, 0.58), (48.13, 1.21)],
    [(2.60, -0.10), (4.41, -0.08), (5.84, -0.10), (7.26, -0.16), (8.69, -0.24), (10.1, -0.33), (11.52, -0.43), (12.93, -0.55), (15, -0.72), (18, -0.97), (22, -1.24), (26, -1.42), (29.45, -1.48), (31.21, -1.46), (32.98, -1.37), (34.7, -1.24),
     (36.43, -1.06), (38.16, -0.86), (39.87, -0.65), (41.59, -0.40), (43.3, -0.13), (44.98, 0.14), (46.65, 0.54), (48.13, 1.21)],
    [(2.60, -0.10), (4.4, -0.11), (5.83, -0.17), (7.25, -0.28), (8.67, -0.40), (10.07, -0.54), (11.46, -0.69), (12.99, -0.87), (15, -1.08), (18, -1.35), (22, -1.60), (26, -1.74), (30.19, -1.79), (31.92, -1.79), (33.67, -1.71), (35.4, -1.56),
     (37.16, -1.38), (38.9, -1.15), (40.65, -0.89), (42.39, -0.60), (44.12, -0.25), (45.82, 0.19), (46.98, 0.62), (48.13, 1.21)]]

# the curl on the fin, in units of the photo (forward = left); fin() turns them into fin coordinates. Colours from the front: red, yellow, green, blue
CURL = dict(
    red=[(708, 170), (660, 220), (600, 262), (530, 308), (450, 350), (380, 392), (310, 440), (250, 495), (205, 555), (182, 610), (176, 660), (185, 700), (205, 735), (235, 762), (290, 785), (360, 797), (440, 799),
         (360, 796), (290, 784), (238, 758), (215, 740), (198, 700), (194, 665), (210, 620), (245, 565), (300, 515), (360, 475), (430, 440), (500, 410), (548, 385), (595, 345), (640, 305), (675, 260), (700, 210)],
    yellow=[(548, 385), (500, 410), (430, 440), (360, 475), (300, 515), (245, 565), (210, 620), (194, 665), (198, 700), (215, 740), (238, 758), (290, 784), (360, 796), (440, 799),
            (365, 794), (300, 780), (250, 752), (220, 720), (212, 685), (225, 645), (255, 605), (300, 565), (350, 535), (410, 512), (460, 500), (475, 470), (495, 440), (520, 410)],
    green=[(460, 500), (410, 512), (350, 535), (300, 565), (255, 605), (225, 645), (212, 685), (220, 720), (250, 752), (300, 780), (365, 794), (440, 799),
           (370, 791), (310, 774), (264, 748), (243, 715), (245, 680), (270, 640), (310, 605), (360, 575), (420, 555), (472, 545), (460, 525)],
    blue=[(502, 553), (472, 545), (420, 555), (360, 575), (310, 605), (270, 640), (245, 680), (243, 715), (264, 748), (310, 774), (370, 791), (440, 799),
          (385, 788), (340, 771), (300, 745), (282, 712), (281, 680), (300, 640), (340, 605), (390, 580), (450, 564)])
DOORS = (5.77, 14.45, 32.45, 45.2)
ENGLISH = 'TIBET AIRLINES'


def fin(p):
    x, y = p; q = y + 0.072 * x                                                # lines along the body rise 0.072 per unit in the photo
    le = 565 - (y - 65) * 0.856; te = 805 - (y - 45) * 0.3054
    return (x - le) / (te - le), (876 - q) / 772


def smooth_outline(p):
    """a spline through the points, with a sharp corner at every place where the outline turns back"""
    P = np.array(p, float); n = len(P); v0 = P - np.roll(P, 1, 0); v1 = np.roll(P, -1, 0) - P
    cos = (v0 * v1).sum(1) / np.maximum(np.linalg.norm(v0, axis=1) * np.linalg.norm(v1, axis=1), 1e-9); k = np.flatnonzero(cos < 0.45); out = []
    if len(k) < 2: return spline(p, 6, closed=True)
    for a, b in zip(k, np.roll(k, -1)):
        seg = [P[i % n] for i in range(a, b + 1 if b > a else b + n + 1)]; out += [tuple(q) for q in spline(seg, 6)][:-1]
    return out


def curl_image():
    """the small curl of the engines"""
    w, h = 545, 640; S = Image.new('RGBA', (w * 2, h * 2), (160, 160, 140, 0)); D = ImageDraw.Draw(S)
    for b in BANDS: D.polygon([((x - 170) * 2, (y - 165) * 2) for x, y in smooth_outline(CURL[b])], fill=tuple(int(v * 255) for v in hex_rgb(C[b])) + (255,))
    return S.resize((w, h), Image.LANCZOS)


def fine(c, img, h):
    """an image that will be h metres tall, reduced to twice the resolution of the texture there: the painter takes single points of it, so a larger one would come out ragged"""
    n = max(8, int(round(2 * h * c.A['kpm'] * c.S / c.A['size'])))
    return img if img.size[1] <= n else img.resize((max(1, round(img.size[0] * n / img.size[1])), n), Image.LANCZOS)


def skin(c):
    """the body itself: without the wing roots, and of the belly fairing only its upright side aft of the wing (the atlas counts all of them as fuselage)"""
    top, bot, hw = c.env.at(c.s); q = (c.y - (top + bot) / 2) / np.maximum((top - bot) / 2, 0.05); out = np.abs(c.z) - hw * np.sqrt(np.clip(1 - q * q, 0, 1))
    return c.fuselage() & ((out < 0.3) | (c.s < 0.2 * c.L) | (c.s > 0.58 * c.L) | ((c.s > 0.47 * c.L) & (np.abs(c.nrm[:, 1]) < 0.55) & (out < 1.2)))


def paint(c):
    base(c, C['white'])
    fus = c.fuselage(); D = c.doors; H = c.H; gap = lambda s: np.interp(s, (0, *DOORS, 58.2), (0, *D, c.L)); dw = c.winY - c.ycM - 0.80; k = c.hhM / 2.82
    E = [c.curve([(gap(s) / c.L, c.ycM + y * k + dw * max(0.0, 1 - abs(y - 0.8) / 2.5)) for s, y in e], 'abs') for e in EDGES]; on = skin(c) & (c.s > gap(2.62)) & (c.s < gap(48.1))
    for b, hi, lo in zip(BANDS, E[:-1], E[1:]): c.paint(np.minimum(c.aa(c.y - hi), c.aa(lo - c.y)), C[b], where=on)
    t = lambda im, a, b, y, h: c.decal(fine(c, im, h), D[0] + a, c.winY + y, h, width=b - a, where=fus)
    t(text_image('西藏航空', font('LXGW WenKai TC', 700), 420, C['ink'], spacing=0.02, italic_shear=0.36, stroke=11), 1.05, 5.56, 0.98, 0.88)
    t(text_image(ENGLISH, font('Asul', 700), 420, C['ink'], italic_shear=0.30, spacing=0.02, stroke=8), 6.12, 13.35, 0.88, 0.58)
    from PIL import ImageFilter
    tib = text_shaped('བོད་ལྗོངས་མཁའ་འགྲུལ།', font('Jomolhari', 400), 420, C['ink']); tib.putalpha(tib.getchannel('A').filter(ImageFilter.MaxFilter(9)))
    t(tib, 13.95, 22.1, 0.78, 1.20)
    for b in BANDS: c.poly([fin(p) for p in smooth_outline(CURL[b])], C[b], 'fin', where=c.part == 'fin')
    c.engines(C['white']); c.nacelle_decal(fine(c, curl_image(), 1.4), 0.58, 0.36, 0.42); c.hstab('#A9AFB5'); c.pylons('#DADDE0'); c.tips(C['white'])
    tip = c.part == 'tip'                                                  # winglet: five bands, rising towards the trailing edge
    if tip.any():
        y0, y1 = np.percentile(c.y[tip], 2), np.percentile(c.y[tip], 99.8); s1 = np.percentile(c.s[tip], 99); u = (y1 - c.y - 0.30 * (s1 - c.s)) / (y1 - y0)
        c.paint(tip.astype(float), C['red'])
        for col, a in (('yellow', 0.06), ('green', 0.31), ('white', 0.50), ('blue', 0.66), ('white', 0.88)): c.paint(c.aa((a - u) * (y1 - y0)), C[col], where=tip)
