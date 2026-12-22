"""Hainan Airlines (CHH): white body, red and yellow wave along the body that fills the tail, red fin with yellow curls.

Looked at 4 photos of 2024 to 2026 (787-9 from both sides, A330-300 from starboard, 737-800 from port) and the 787 picture on the airline's fleet page. On the starboard side the emblem and the Chinese characters run from the nose
aft (read from right to left), while the English title reads normally: painted so here.
"""
from kit import *

C = dict(white='#F6F7F7', red='#AC0A1E', yellow='#E6C21E', shade='#7C0A16', title='#B3142B', metal='#A9AFB6')

BRAND = dict(
    code='CHH', name='Hainan Airlines', livery='white body, red and yellow wave, red fin with yellow curls', since=None,
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo 189114566 and 184418091, mean of the two'), yellow=(C['yellow'], 'measured on photo 189114566 and 184418091, mean of the two'),
                shade=(C['shade'], 'approx'), title=(C['title'], 'measured on photo 189114566'), metal=(C['metal'], 'approx')),
    refs=[photo(184418091, '4300streetcar', 'CC BY 4.0', 2025, '787-9, port side'), photo(189114566, 'André Gerwing', 'CC BY-SA 4.0', 2026, '787-9, starboard side'), photo(193051841, '4300streetcar', 'CC BY 4.0', 2026, 'A330-300, starboard side'), photo(146169498, 'Windmemories', 'CC BY-SA 4.0', 2024, '737-800, port side'),
          document('https://www.hnair.com/dachenghaihang/hhjd/jdxx/', 'fleet page of the airline, picture of the 787')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo', starboard_order='seen on photos 189114566 and 193051841: emblem and Chinese characters from the nose aft'),
    lettering='Chinese title: Noto Sans SC ExtraBold (OFL), nearest free face; English title: Archivo Bold (OFL), nearest free face; emblem and curls are our own paths',
    unknown=['the starboard side of the 737-800: order of the characters taken from the 787 and A330'],
    note='the words Dreamliner and Boeing 787-9 on the tail and the frames of the doors are left out',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['red'], tail2=C['yellow'], eng=C['white'], tip=C['white'], stripe=C['red'], bellyLine=-1.0),
)

# the emblem: a dish of rings with a dot, below it two curls (100 x 88)
EMBLEM = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -8 112 100"><g fill="none" stroke="G">
<path d="M46 66 C32 54 8 52 7 68 C7 80 22 82 24 72 M54 66 C68 54 92 52 93 68 C93 80 78 82 76 72" stroke-width="7"/>
<ellipse cx="50" cy="15" rx="21" ry="12" stroke-width="3"/><ellipse cx="50" cy="16" rx="32" ry="19" stroke-width="3.5"/></g>
<g fill="G"><ellipse cx="50" cy="14" rx="9" ry="5"/>
<path d="M12 -2 C-14 22 8 44 34 50 C42 52 48 58 50 68 C52 58 58 52 66 50 C92 44 114 22 88 -2 C102 18 84 36 50 38 C16 36 -2 18 12 -2 Z"/></g></svg>'''


def emblem(): return svg_image(EMBLEM.replace('"G"', f'"{C["title"]}"'), 420)


# the wave (787-9): station in metres -> metres above the middle of the body. Red lies between TOP and MID, yellow between MID and LOW
TOP = [(5.4, -3.0), (6.15, -2.93), (7.6, -2.87), (8.77, -2.75), (9.9, -2.49), (11.02, -2.12), (12.17, -1.74), (13.33, -1.36), (14.51, -0.99), (15.7, -0.63), (16.9, -0.28), (18.11, 0.03), (19.33, 0.33), (20.56, 0.57),
       (21.68, 0.75), (25, 0.93), (28.5, 0.98), (32, 0.87), (34.92, 0.72), (37.09, 0.60), (38.37, 0.52), (39.4, 0.46), (40.41, 0.49), (41.41, 0.62), (42.4, 0.82), (43.39, 1.08), (44.62, 1.48), (45.86, 1.93), (47.14, 2.46), (48.6, 3.1)]
MID = [(5.4, -3.0), (6.41, -2.93), (8.79, -2.78), (9.96, -2.61), (11.12, -2.36), (12.28, -2.08), (13.45, -1.77), (14.63, -1.46), (15.82, -1.13), (17.01, -0.8), (18.21, -0.51), (19.43, -0.24), (20.66, -0.03),
       (21.78, 0.14), (25, 0.33), (28.5, 0.38), (32, 0.26), (34.7, 0.07), (36.45, -0.1), (37.61, -0.21), (39.21, -0.56), (41.22, -1.0), (43.23, -1.4), (45.26, -1.81), (46.61, -2.06), (47.97, -2.29), (49.08, -2.5), (49.81, -2.69), (50.4, -3.1)]
LOW = [(5.4, -3.1), (6.93, -2.95), (8.85, -2.86), (10.04, -2.75), (11.22, -2.6), (12.4, -2.39), (13.58, -2.15), (14.76, -1.89), (15.95, -1.62), (17.14, -1.33), (18.34, -1.06), (19.55, -0.81), (20.77, -0.58),
       (21.88, -0.38), (25, -0.16), (28.5, -0.12), (32, -0.28), (34.63, -0.54), (36.6, -0.85), (37.83, -1.18), (39.47, -1.6), (41.55, -2.13), (43.68, -2.62), (45.13, -2.88), (46.4, -3.2)]
AFT_UP = [(40.2, 0.45), (41.43, 0.5), (42.43, 0.62), (43.42, 0.78), (44.66, 1.04), (45.9, 1.37), (47.14, 1.8), (48.15, 2.19), (49.9, 3.1)]       # the second yellow band, from the aft windows up to the fin
AFT_LO = [(40.2, 0.44), (41.46, 0.29), (42.48, 0.3), (43.49, 0.35), (44.74, 0.5), (45.97, 0.75), (47.2, 1.07), (48.43, 1.45), (49.68, 1.89), (50.6, 2.3), (52.2, 3.1)]
DOORS = (6.28, 18.33, 35.4, 49.65)                                             # of the 787-9: on another type the wave is stretched between the doors

# the curls on the fin, points of the 787-9 photo in its own picture units; fin() turns them into fin coordinates
CURLS = [
    [(436, 237), (476, 206), (519, 178), (530, 195), (520, 216), (498, 230), (468, 237)],
    [(552, 157), (590, 180), (610, 215), (603, 246), (575, 271), (530, 286), (470, 291), (372, 289), (392, 268), (470, 268), (530, 261), (572, 244), (595, 215), (588, 188)],
    [(559, 153), (610, 172), (645, 205), (653, 240), (640, 280), (600, 312), (550, 330), (480, 338), (400, 336), (310, 328), (340, 303), (420, 308), (500, 308), (560, 298), (610, 270), (632, 240), (628, 205), (598, 175)],
    [(566, 150), (620, 164), (670, 195), (705, 240), (718, 290), (700, 345), (660, 385), (600, 412), (530, 425), (450, 426), (350, 420), (270, 421), (200, 430), (148, 441), (270, 352), (340, 352), (430, 361), (510, 358), (580, 340), (630, 312), (660, 280), (675, 240), (660, 200), (612, 167)],
    [(48, 498), (120, 470), (200, 450), (290, 444), (370, 450), (430, 470), (470, 500), (480, 530), (468, 562), (430, 590), (370, 598), (310, 590), (265, 568), (240, 535), (246, 508), (268, 494), (296, 490), (325, 497), (300, 502), (292, 517), (305, 535), (330, 541), (355, 535), (375, 515), (372, 492), (345, 476), (290, 468), (210, 470), (130, 482)]]

SHIFT = dict(a333=(-1.5, 1.2), b738=(-1.35, 0.3))                                             # how much farther aft (m) the upper and the lower bands of the tail lie on a type than the stretching gives


def smoothstep(x): x = min(1.0, max(0.0, x)); return x * x * (3 - 2 * x)
def fin(p):
    x, y = p; q = y - 0.2 * x                                                  # lines along the body fall 0.2 per unit in the photo
    le = 40 + (470 - q) * 1.166; te = 898 - (q + 115) * 0.5368
    return (x - le) / (te - le), (526 - q) / 641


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
    fus = c.fuselage(); on = skin(c); D = c.doors; k = c.hhM / 2.91; w0 = 0.72 + 0.02; dw = c.winY - c.ycM - w0 * k
    d = [D[0], D[1], D[-2], D[-1]] if len(D) >= 4 else [D[0], D[0] + (D[-1] - D[0]) * 0.384, D[0] + (D[-1] - D[0]) * 0.671, D[-1]]; h0 = d[0] if len(D) >= 4 else D[0] + 3.0      # (737: the wave starts farther aft)
    gap = lambda s: np.interp(s, (0, *DOORS, 62.8), (0, h0, *d[1:], float(np.percentile(c.s[fus], 99.95))))
    up_, lo_ = SHIFT.get(c.type, (0.0, 0.0)); aft = lambda s, m: gap(s) + m * smoothstep((s - 34.0) / 6.0)
    Y = lambda pts, m=0.0: c.curve([(aft(s, m) / c.L, c.ycM + y * k + dw * max(0.0, 1 - abs(y - w0) / 2.5)) for s, y in pts], 'abs')      # (the wave keeps its place against the windows)
    top, mid, low, up, lo = Y(TOP, up_), Y(MID, lo_), Y(LOW, lo_), Y(AFT_UP, up_), Y(AFT_LO, up_)
    cover = lambda hi, lw: np.minimum(c.aa(c.y - hi), c.aa(lw - c.y))
    c.paint(cover(mid, low), C['yellow'], where=on & (c.s > gap(5.6)))
    c.paint(cover(top, mid), C['red'], where=on & (c.s > gap(5.6)))
    c.paint(cover(up, lo) , C['yellow'], where=on & (c.s > aft(40.2, up_)) & (c.s < aft(52.2, up_)))
    # titles: emblem and Chinese from the nose aft on both sides, English to be read from left to right
    e = emblem(); H = c.H; z = zh_image('海南航空', 'Noto Sans SC', 800, C['title'], spacing=0.18); r = zh_image('空航南海', 'Noto Sans SC', 800, C['title'], spacing=0.18)
    T = TITLES.get(c.type, TITLES['b789']); zy = c.winY + T['zy'] * H
    c.per_side(lambda w: c.decal(fine(c, z, T['hz'] * H), d[0] + T['zh'][0], zy, T['hz'] * H, width=T['zh'][1] - T['zh'][0], where=fus & w), lambda w: c.decal(fine(c, r, T['hz'] * H), d[0] + T['zh'][0], zy, T['hz'] * H, width=T['zh'][1] - T['zh'][0], where=fus & w))
    e0 = d[1] if len(D) >= 4 else d[0]
    c.decal(fine(c, e, 1.1 * T['hz'] * H), d[0] + T['em'], zy, 1.1 * T['hz'] * H, where=fus)
    put_title(c, fine(c, text_image('Hainan  Airlines', font('Archivo', 700), 420, C['title'], spacing=0.03), T['he'] * H), T['he'], e0 + T['en'][0], dy=T['ey'], s1=e0 + T['en'][1])
    plate = svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 28"><rect width="84" height="28" fill="{C["red"]}"/></svg>', 200)
    c.decal(plate, d[0] - T['hna'], c.winY - 0.045 * H, 0.052 * H, where=fus, s_anchor='center')
    c.decal(text_image('HNA', font('Archivo', 800, True), 200, C['yellow'], stretch=1.25), d[0] - T['hna'], c.winY - 0.045 * H, 0.036 * H, where=fus, s_anchor='center')
    # fin
    fin_all(c, C['red'])
    F = [[fin(p) for p in spline(q, 8, closed=True)] for q in CURLS]
    for q in F: c.poly([(a + 0.012, b - 0.010) for a, b in q], C['shade'], 'fin', where=c.fin_proper())
    for q in F: c.poly(q, C['yellow'], 'fin', where=c.fin_proper())
    if c.key == 'b738':                                                    # the upper yellow band runs on over the dorsal fin to the leading edge
        c.poly([(29.3, c.ycM + 1.7), (29.85, c.ycM + 2.0), (30.84, c.ycM + 2.85), (31.4, c.ycM + 3.5), (32.5, c.ycM + 3.6), (32.0, c.ycM + 3.05), (31.5, c.ycM + 2.46), (31.1, c.ycM + 1.98), (30.9, c.ycM + 1.7)], C['yellow'], 'abs', where=c.finzone())
        c.poly([(-0.2, 0.30), (0.03, 0.30), (0.045, 0.98), (-0.2, 0.98)], C['metal'], 'fin', where=c.fin_proper(0.2))
    else: c.poly([(-0.3, 0.09), (0.05, 0.09), (0.09, 0.95), (-0.3, 0.95)], C['metal'], 'fin', where=c.fin_proper(0.3))      # bare metal leading edge
    c.engines(C['white']); c.tips('#D5D8DB' if c.key == 'b788' else C['white']); c.hstab('#C6CACE'); c.pylons('#DADDE0')

    if c.key in ('a333', 'b738'):                                               # winglet: red above a yellow line, with the curls of the fin
        t = (c.part == 'tip') & (np.abs(c.z) > 0.75 * np.abs(c.z).max()); y0, y1 = np.percentile(c.y[t], 3), np.percentile(c.y[t], 99.5); h = y1 - y0; big, at = (0.58, 0.66) if c.key == 'a333' else (0.34, 0.56)
        c.paint(c.aa(y0 + 0.30 * h - c.y), C['red'], where=t); c.band(np.full(len(c.y), y0 + 0.27 * h), 0.07 * h, C['yellow'], where=t)
        q = t & (np.abs(c.y - (y0 + at * h)) < 0.15); S = Image.new('RGBA', (740, 480), (230, 194, 30, 0)); D2 = ImageDraw.Draw(S)
        for p in CURLS: D2.polygon([(x, y - 130) for x, y in spline(p, 8, closed=True)], fill=tuple(int(v * 255) for v in hex_rgb(C['yellow'])) + (255,))
        c.decal(fine(c, S, big * h), float(np.median(c.s[q])), y0 + at * h, big * h, mode='mirror', where=t, s_anchor='center')


# metres aft of door 1 (Chinese, emblem, HNA plate ahead of it) and of door 2 (English; 737: of door 1); heights as parts of the cabin height
TITLES = dict(b789=dict(zh=(4.8, 9.1), em=3.55, zy=0.147, hz=0.14, en=(1.46, 10.3), he=0.137, ey=0.142, hna=1.8),
              a333=dict(zh=(6.6, 10.2), em=5.65, zy=0.143, hz=0.13, en=(1.2, 8.3), he=0.120, ey=0.138, hna=1.6),
              b738=dict(zh=(2.0, 5.04), em=0.93, zy=0.172, hz=0.148, en=(5.38, 11.4), he=0.13, ey=0.172, hna=1.3))
