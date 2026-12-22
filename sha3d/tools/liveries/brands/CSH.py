"""Shanghai Airlines (CSH): white with a red sweep that rises from under the nose, runs below the windows and becomes the red tail; white crane on the fin.

The characters of the Chinese title run from the nose aft on both sides (from right to left on the starboard side); the English title reads left to right on both.
"""
from kit import *

C = dict(white='#F6F7F8', red='#D0342B', black='#1B1A1C', line='#4A1512', grey='#BEC3C8', cowl='#E3E6E8', lip='#BFC4C9', mark='#7F8790')

BRAND = dict(
    code='CSH', name='Shanghai Airlines', livery='red sweep and tail, white crane', since=None, uses=['CES'],
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo: mean of four aircraft'), line=(C['line'], 'measured on photo'), black=(C['black'], 'measured on photo'),
                grey=(C['grey'], 'approx: the belly is light grey, its exact tone lies in the shade on every photo'), cowl=(C['cowl'], 'approx'), mark=(C['mark'], 'approx')),
    refs=[photo(204090548, 'S5A-0043', 'CC BY 4.0', 2026, '737-800, starboard side'), photo(204090549, 'S5A-0043', 'CC BY 4.0', 2026, '737-800, port side'),
          photo(180545143, 'S5A-0043', 'CC BY 4.0', 2025, '787-9, port side'), photo(193852818, 'BWard 1997', 'CC BY 4.0', 2026, '787-9, port side from ahead')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: our own brush strokes after the lettering on the aircraft; English title: our own square capitals after the lettering on the aircraft, about a tenth taller than there because the texture blurs them; the crane is our own drawing',
    wears=dict(A321='CES', A333='CES'),
    card=dict.fromkeys(('A321', 'A333'), 'Livery: China Eastern colours, as photographed on A321 and A330 that Wikimedia Commons lists under this airline (inferred)'),
    unknown=['the starboard side of the 787', 'how the red band runs under the wing', 'the titles of the 737 MAX (placed as on the 737-800; seen on a small picture only)'],
    note='the A321 and A330 of the airline are painted in the colours of China Eastern, after three aircraft photographed from 2024 to 2026 (Commons pages 143663904, 191959255 and 202588228). The photos name China Eastern or no airline; that these aircraft belong to Shanghai Airlines comes from the Commons categories Airbus A330-300, Airbus A330-200 and Airbus A321 of Shanghai Airlines, which hold them (Commons lists them as current China Eastern aircraft as well)',
    runtime=dict(top=C['white'], belly=C['grey'], tail=C['red'], tail2=C['white'], eng=C['cowl'], tip=C['red'], stripe=C['red'], bellyLine=-0.3),
)

# the crane, drawn by us; box 417 x 211 (centimetres on the 737-800), beak forward
CRANE = (f'<path fill="{C["white"]}" d="M0 209 L366 211 C388 211 398 203 395 195 C392 191 387 193 380 196 C350 204 300 198 260 187 L313 116 C335 84 354 56 370 33 C381 19 393 12 404 7 '
         'L417 0 C370 -1 330 -1 300 6 C267 14 250 30 236 54 L175 146 C156 176 130 199 96 200 L55 201 C36 202 18 206 0 209 Z"/>'
         f'<circle cx="39" cy="193" r="8.5" fill="{C["white"]}"/><path fill="none" stroke="{C["red"]}" stroke-width="6" d="M396 5 C358 15 339 32 322 57 L221 183"/>')


def crane(px=900):
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -1 417 213">{CRANE}</svg>', px)


# the four characters of the brush title as strokes [(x, y, width), ...] in boxes 100 high, put down by us after the look of the lettering on the photos
STROKES = {
    '上': [[(17, 26, 13), (30, 47, 15), (43, 71, 15)], [(24, 25, 7), (42, 24, 8), (58, 27, 9)], [(0, 88, 10), (30, 84, 14), (68, 73, 15), (92, 67, 10)]],
    '海': [[(2, 22, 5), (16, 27, 10), (25, 33, 7)], [(2, 49, 6), (14, 56, 10), (24, 62, 5)], [(33, 110, 10), (35, 97, 10), (41, 74, 3)], [(58, 3, 9), (57, 18, 8), (53, 42, 5)],
           [(53, 41, 4), (74, 35, 7), (98, 27, 8)], [(83, 43, 6), (74, 66, 6), (61, 107, 5)], [(81, 47, 7), (103, 47, 8), (106, 72, 9), (103, 114, 10), (102, 122, 4)],
           [(50, 80, 6), (83, 73, 6), (131, 65, 7)], [(61, 104, 5), (98, 98, 6)], [(86, 57, 7), (91, 65, 5)], [(91, 78, 6), (96, 88, 6)]],
    '航': [[(40, 7, 11), (34, 20, 9), (19, 42, 4)], [(47, 17, 7), (52, 52, 9), (66, 94, 7)], [(32, 45, 6), (39, 94, 5)], [(40, 37, 7), (45, 45, 7)], [(47, 62, 7), (50, 70, 6)],
           [(2, 70, 7), (30, 61, 6), (62, 48, 7)], [(73, 3, 5), (90, 8, 8), (102, 16, 6)], [(73, 27, 5), (90, 21, 7), (105, 16, 5)], [(96, 27, 5), (88, 52, 5), (76, 76, 4)],
           [(94, 28, 5), (105, 37, 6), (107, 62, 6), (112, 82, 7), (132, 87, 6), (152, 81, 8), (147, 57, 3)]],
    '空': [[(40, 6, 10), (67, 15, 7)], [(5, 33, 7), (13, 54, 5)], [(5, 32, 6), (40, 25, 6), (75, 16, 5), (102, 11, 8), (115, 14, 9), (106, 21, 5)], [(40, 28, 6), (47, 43, 6), (40, 55, 4)],
           [(82, 22, 5), (86, 35, 7), (102, 45, 9)], [(61, 67, 4), (77, 63, 7), (94, 60, 5)], [(80, 65, 7), (82, 86, 8)], [(49, 93, 7), (77, 88, 7), (110, 81, 6)]],
}


def alliance(px=400, color=C['mark']):
    """the small grey alliance mark behind the cockpit: three waves in a ring whose upper left half is lettering (much simplified)"""
    a = [math.radians(v) for v in (196, 173, 150, 127, 104, 81, 58)]
    let = ''.join(f'<text x="0" y="0" font-family="DejaVu Sans" font-weight="bold" font-size="15" text-anchor="middle" transform="translate({50 + 41 * math.cos(t):.1f} {50 - 41 * math.sin(t):.1f}) '
                  f'rotate({90 - math.degrees(t):.0f})">{ch}</text>' for t, ch in zip(a, 'SKYTEAM'))
    wave = ''.join(f'<path d="M{24 + d} {58 - d * 0.1:.0f} C{38 + d} {58} {44 + d} {36} {64 + d} {38}" fill="none" stroke-width="6.5" stroke="{color}"/>' for d in (0, 7, 14))
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="{color}">{let}</g>{wave}'
                     f'<path d="M86 34 C96 62 74 92 38 86" fill="none" stroke-width="4.5" stroke="{color}"/></svg>', px)


def brush_title(order=1, px=4):
    """the Chinese title in brush strokes; the characters 180 cm apart, as on the 737"""
    from scipy.interpolate import PchipInterpolator
    off = {'上': 0, '海': 180, '航': 360, '空': 540}; wid = {'上': 92, '海': 131, '航': 155, '空': 115}
    W = 660; im = Image.new('L', (W * px * 2, 132 * px * 2), 0); d = ImageDraw.Draw(im); q = px * 2
    for ch, st in STROKES.items():
        x0 = off[ch] + 8 if order == 1 else W - 8 - off[ch] - wid[ch]
        for s in st:
            a = np.array(s, float); t = np.r_[0, np.cumsum(np.hypot(*np.diff(a[:, :2], axis=0).T))]; f = PchipInterpolator(t, a)
            for x, y, w in f(np.linspace(0, t[-1], int(t[-1] * 2) + 2)):
                r = w * 0.68 * q; d.ellipse([(x0 + x) * q - r, (4 + y) * q - r, (x0 + x) * q + r, (4 + y) * q + r], fill=255)
    im = im.resize((W * px, 132 * px), Image.LANCZOS); bb = im.getbbox(); im = im.crop(bb)
    out = Image.new('RGBA', im.size, tuple(int(v * 255) for v in hex_rgb(C['black'])) + (0,)); out.putalpha(im); return out


# the letters of the English title: our own square capitals after the lettering on the aircraft (width, centre lines of the strokes; 100 high, the strokes 18 wide)
LETTERS = dict(S=(104, 'M106 9 H9 V50 H95 V91 H-2'), H=(104, 'M9 0 V100 M95 0 V100 M9 50 H95'), A=(130, 'M4 115 L56 9 H74 L126 115 M26 72 H104'), N=(108, 'M9 100 V0 M99 100 V0 M3 -9 L105 109'),
               G=(106, 'M106 9 H9 V91 H97 V52 H56'), I=(18, 'M9 0 V100'), R=(108, 'M9 100 V9 H97 V60 H9 M52 58 L104 118'), L=(84, 'M9 0 V91 H86'), E=(88, 'M90 9 H9 V91 H90 M9 50 H84'))


def en(px=600):
    """SHANGHAI AIRLINES. The openings of S and G stay wide enough to survive at 18 pixels per metre (a thickened font closed them: review R7)"""
    x = 0; out = ''; prev = ''
    for ch in 'SHANGHAI AIRLINES':
        if ch == ' ': x += 62; prev = ''; continue
        x += (3 if 'A' in (prev, ch) else 16) if prev else 0; w, d = LETTERS[ch]
        out += f'<svg x="{x}" y="0" width="{w}" height="100" viewBox="0 0 {w} 100"><path d="{d}" fill="none" stroke="{C["black"]}" stroke-width="18" stroke-linejoin="round"/></svg>'; x += w; prev = ch
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {x} 100">{out}</svg>', px)


def on_winglet(c, img, fy, h):
    """the symbol on both faces of the blended winglets, facing forward: centre at fy of the winglet's height, h of its height tall"""
    t = c.part == 'tip'; y0, y1 = c.y[t].min(), c.y[t].max(); yc = y0 + fy * (y1 - y0); q = t & (np.abs(c.y - yc) < 0.05 * (y1 - y0))
    c.decal(img, (c.s[q].min() + c.s[q].max()) / 2, yc, h * (y1 - y0), mode='mirror', where=t, s_anchor='center')


# the sweep: edges as (station / length, cabin eta), measured on two 737-800 of 2026. Two forms fly: 'low' leaves the keel under the nose, 'nose' starts at the tip of the nose and
# rises into the window row (not used: four of the six 737-800 seen had 'low'). TOP / LOW: upper / lower edge of the red (the dark line lies on TOP), WHITE: upper edge of the white line in the tail, TAIL: white / red on the aft body
SWEEP = dict(
    low=dict(
        TOP=[(0.0, -2.0), (0.052, -1.0), (0.060, -0.85), (0.073, -0.743), (0.102, -0.527), (0.127, -0.38), (0.150, -0.236), (0.172, -0.13), (0.193, -0.06), (0.214, -0.022), (0.245, 0.0), (0.276, -0.018),
             (0.316, -0.06), (0.354, -0.12), (0.41, -0.184), (0.498, -0.264), (0.551, -0.335), (0.63, -0.349), (0.655, -0.337), (0.682, -0.312), (0.719, -0.255), (0.756, -0.167), (0.791, -0.049),
             (0.827, 0.077), (0.861, 0.21), (0.888, 0.344), (1.0, 0.95)],
        LOW=[(0.0, -2.2), (0.06, -1.05), (0.067, -0.86), (0.099, -0.695), (0.124, -0.568), (0.147, -0.469), (0.170, -0.396), (0.191, -0.335), (0.212, -0.286), (0.234, -0.261), (0.254, -0.247),
             (0.274, -0.256), (0.294, -0.277), (0.333, -0.33), (0.348, -0.351), (0.40, -0.46), (0.47, -0.70), (0.55, -0.818), (0.573, -0.857), (0.622, -0.911), (0.672, -0.922), (0.709, -0.90),
             (0.744, -0.842), (0.78, -0.739), (0.814, -0.593), (0.85, -0.55), (1.0, -0.5)],
        WHITE=[(0.0, -2.0), (0.60, -0.35), (0.655, -0.30), (0.682, -0.279), (0.720, -0.211), (0.756, -0.113), (0.792, 0.005), (0.827, 0.162), (0.861, 0.295), (0.888, 0.417), (1.0, 1.05)],
        TAIL=[(0.640, -0.30), (0.664, -0.27), (0.683, -0.203), (0.702, -0.115), (0.720, -0.006), (0.738, 0.112), (0.758, 0.26), (0.778, 0.407), (0.794, 0.573), (0.807, 0.737), (0.816, 0.93), (0.823, 1.068)]),
    b789=dict(                                                                          # 787-9, measured on two photos of its own
        TOP=[(0.0, -1.6), (0.030, -0.86), (0.032, -0.80), (0.042, -0.72), (0.059, -0.56), (0.079, -0.43), (0.099, -0.32), (0.120, -0.23), (0.143, -0.17), (0.166, -0.13), (0.190, -0.115),
             (0.218, -0.12), (0.247, -0.14), (0.275, -0.18), (0.305, -0.23), (0.333, -0.29), (0.346, -0.325), (0.45, -0.54), (0.52, -0.64), (0.557, -0.60), (0.60, -0.50), (0.66, -0.30), (0.72, -0.075),
             (0.778, 0.175), (0.837, 0.39), (0.898, 0.55), (1.0, 0.75)],
        LOW=[(0.0, -1.8), (0.036, -0.95), (0.040, -0.85), (0.062, -0.715), (0.081, -0.59), (0.101, -0.487), (0.122, -0.406), (0.144, -0.369), (0.168, -0.352), (0.191, -0.355), (0.220, -0.376),
             (0.249, -0.416), (0.278, -0.458), (0.308, -0.53), (0.333, -0.59), (0.364, -0.665), (0.45, -0.86), (0.54, -0.96), (0.62, -0.965), (0.70, -0.95), (0.735, -0.93), (0.78, -0.81), (0.85, -0.75), (1.0, -0.7)],
        WHITE=[(0.0, -2.0), (0.58, -0.45), (0.628, -0.30), (0.664, -0.18), (0.72, 0.04), (0.778, 0.265), (0.837, 0.481), (0.899, 0.63), (1.0, 0.82)],
        TAIL=[(0.605, -0.38), (0.628, -0.27), (0.664, -0.10), (0.692, 0.047), (0.731, 0.243), (0.755, 0.404), (0.779, 0.608), (0.797, 0.802), (0.809, 0.969), (0.815, 1.1)]),
    nose=dict(
        TOP=[(0.0, -0.29), (0.014, -0.244), (0.034, -0.17), (0.061, -0.064), (0.087, 0.032), (0.117, 0.108), (0.14, 0.171), (0.165, 0.235), (0.191, 0.274), (0.216, 0.292), (0.243, 0.29), (0.269, 0.257),
             (0.296, 0.205), (0.325, 0.133), (0.367, 0.034), (0.406, -0.04), (0.447, -0.103), (0.486, -0.146), (0.521, -0.172), (0.562, -0.185), (0.6, -0.175), (0.635, -0.135), (0.684, -0.054), (0.734, 0.037),
             (0.76, 0.086), (0.806, 0.162), (0.826, 0.207), (0.887, 0.34), (1.0, 0.62)],
        LOW=[(0.0, -0.50), (0.013, -0.449), (0.035, -0.399), (0.062, -0.319), (0.088, -0.231), (0.117, -0.156), (0.139, -0.103), (0.164, -0.078), (0.19, -0.07), (0.215, -0.08), (0.242, -0.108), (0.269, -0.152),
             (0.298, -0.205), (0.33, -0.278), (0.35, -0.335), (0.369, -0.385), (0.45, -0.60), (0.55, -0.765), (0.621, -0.80), (0.652, -0.80), (0.713, -0.753), (0.787, -0.664), (0.85, -0.60), (1.0, -0.60)],
        WHITE=[(0.0, -2.0), (0.58, -0.14), (0.625, -0.065), (0.651, -0.03), (0.684, 0.023), (0.734, 0.114), (0.76, 0.164), (0.806, 0.269), (0.827, 0.325), (0.889, 0.477), (1.0, 0.78)],
        TAIL=[(0.612, -0.105), (0.626, -0.062), (0.646, -0.018), (0.666, 0.044), (0.693, 0.14), (0.719, 0.238), (0.741, 0.359), (0.765, 0.535), (0.788, 0.741), (0.805, 0.968), (0.812, 1.14)]),
)
FORM = dict(b738='low', b38m='low', b789='b789')


# type: Chinese title (s0, s1, middle above the window row, height), English title (the same; measured heights 0.32 and 0.43), in metres; crane on the fin (fu, fv, height as a part of the fin)
TITLES = dict(b738=((6.12, 11.98, 0.74, 0.88), (12.95, 18.80, 0.70, 0.36)), b789=((8.31, 16.30, 0.87, 1.20), (19.85, 27.35, 0.83, 0.48)))
CRANE_AT = dict(b738=(0.543, 0.459, 0.312), b789=(0.40, 0.39, 0.28))


def eastern():
    """the painter of brands/CES.py"""
    import importlib.util, os
    sp = importlib.util.spec_from_file_location('brand_CES_for_CSH', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'CES.py')); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m.paint


def paint(c):
    if c.key in ('a321', 'a333'): return eastern()(c)                     # the Airbus aircraft that fly for Shanghai Airlines wear the colours of China Eastern (photos of 2024 to 2026)
    base(c, C['white']); fus = c.fuselage(); F = SWEEP[FORM.get(c.type, 'low')]; t = c.type if c.type in TITLES else 'b738'
    top, low, wht = (c.curve(F[k], 'cabin') for k in ('TOP', 'LOW', 'WHITE'))
    ts = np.interp((c.y - c.ycM) / c.hhM, [q[1] for q in F['TAIL']], [q[0] for q in F['TAIL']]) * c.L               # station where the red of the tail begins at this height
    c.below(low, C['grey'], where=fus)
    c.paint(c.aa(ts - c.s) * c.aa(wht - c.y), C['red'], where=fus)                                                  # tail above the white line
    run = np.ones(len(c.s))
    if c.type == 'b789': run = np.maximum(c.aa(c.s - 25.5), c.aa(33.84 + (np.clip((c.y - c.ycM) / c.hhM, -1, -0.5) + 1.0) * 2.44 - c.s))      # (the fairing under the wing is not red)
    c.paint(c.aa(c.y - top) * c.aa(low - c.y) * run, C['red'], where=fus)                                           # the sweep
    sn = c.s / c.L; w = np.interp(sn, [0.05, 0.15, 0.4, 0.62, 0.80, 1.0], [0.02, 0.05, 0.05, 0.08, 0.11, 0.12]) * c.H / 3.96
    c.paint(c.aa(np.abs(c.y - top + w / 2) - w / 2) * run, C['line'], where=fus)
    c.paint(c.fin_proper().astype(float), C['red']); c.fin_decal(crane(), *CRANE_AT[t], where=c.fin_proper())
    im = {k: brush_title(k) for k in (1, -1)}; (z0, z1, zy, zh), (e0, e1, ey, eh) = TITLES[t]; q = c.H
    c.per_side(lambda w: put_title(c, im[1], zh / q, z0, zy / q, z1, where=fus & w), lambda w: put_title(c, im[-1], zh / q, z0, zy / q, z1, where=fus & w))
    put_title(c, en(), eh / q, e0, ey / q, e1)
    c.decal(alliance(), c.doors[0] - 0.26 * c.H, c.winY + 0.085 * c.H, 0.18 * c.H, where=fus, s_anchor='center')
    c.engines(C['cowl'], lip=C['lip']); c.tips(C['red'] if c.key == 'b738' else C['white']); c.hstab('#DADCDE'); c.pylons(C['cowl']); c.paint(((c.part == 'gdoor') & (np.abs(c.z) < 0.9 * c.H / 2)) * 1.0, C['grey'])
    if c.type == 'b738': on_winglet(c, crane(300), 0.64, 0.135)
