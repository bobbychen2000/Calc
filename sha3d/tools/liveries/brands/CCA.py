"""Air China (CCA): white body, two blue lines straight along the body below the windows, light grey belly, red phoenix on a white fin.

Looked at 7 photos of 2024 and 2026 (A350, A330-300, 737-800, 777-300ER and C919 from starboard, A321neo from port). From the nose: flag, AIR CHINA, Chinese title; the places and the
space between the two blue lines differ from type to type (PLAN).
"""
from kit import *

C = dict(white='#F6F7F7', blue='#0F3F8C', belly='#BCC0C4', red='#D2200F', ink='#15161A', flag='#DE2910', star='#FFDE00', grey='#8A8F96', metal='#B4B9BF')

BRAND = dict(
    code='CCA', name='Air China', livery='white body with two blue lines, red phoenix on a white fin', since=None,
    colors=dict(white=(C['white'], 'approx'), blue=(C['blue'], 'measured on photo 188757638'), belly=(C['belly'], 'measured on photo 193051794 and 189689256'), red=(C['red'], 'measured on photo 188757638'), ink=(C['ink'], 'measured on photo 188757638'),
                metal=(C['metal'], 'approx')),
    refs=[photo(188757638, 'Mitchul Hope', 'CC BY-SA 4.0', 2026, 'A350-900, starboard side'), photo(151782793, 'Bahnfrend', 'CC BY-SA 4.0', 2024, 'A350-900, starboard side'), photo(193047066, '4300streetcar', 'CC BY 4.0', 2026, '737-800, starboard side'),
          photo(193051794, '4300streetcar', 'CC BY 4.0', 2026, 'A330-300, starboard side'), photo(189689256, 'Sg1959', 'CC BY-SA 4.0', 2026, '777-300ER, starboard side'),
          photo(202587391, 'Benlisquare', 'CC BY-SA 4.0', 2026, 'A321neo, port side'), photo(196276158, 'Windmemories', 'CC BY-SA 4.0', 2026, 'C919, starboard side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='AIR CHINA and the phoenix are our own paths. Chinese title (the handwritten one, with the traditional forms of the second to fourth character): Liu Jian Mao Cao, Zhi Mang Xing and Long Cang (all OFL), '
              'per character the nearest free face',
    transferred=dict(A332='A330-300'), unknown=['the A330-200: places taken from the A330-300'],
    note='the name on the underside of the wings and the aircraft type on the tail are left out',
    runtime=dict(top=C['white'], belly=C['belly'], tail=C['white'], tail2=C['red'], eng=C['white'], tip=C['white'], stripe=C['blue'], bellyLine=-0.35),
)

# the phoenix, drawn facing right (326 x 366) and turned to face forward: long upper feather with neck, head and crest; middle feather; curled lower feather
PHOENIX = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 334 376"><g transform="translate(326 0) scale(-1 1)" fill="G">
<path d="M0 0 C22 20 50 22 84 20 C120 14 152 16 178 38 C206 62 218 92 222 130 C226 176 224 212 232 232 C238 250 252 248 254 228 C255 190 253 150 253 112 C262 102 282 100 318 101 C304 106 296 112 292 122
 C290 160 292 200 291 242 C288 270 272 294 246 299 C214 304 194 284 188 250 C184 210 186 170 178 130 C170 92 146 62 106 57 C74 54 44 60 22 36 C10 24 4 12 0 0 Z"/>
<path d="M218 74 C232 84 246 80 258 84 C268 88 276 94 278 104 L256 108 C250 98 236 104 226 92 C220 86 218 80 218 74 Z"/>
<path d="M14 50 C32 72 60 74 92 76 C128 80 156 104 166 146 C174 186 172 228 180 264 C188 298 206 316 236 316 C256 315 272 304 284 290 C276 318 256 340 224 343 C180 346 150 316 144 268 C140 228 142 190 134 156
 C126 122 104 114 74 112 C44 110 20 92 14 50 Z"/>
<path d="M89 205 C76 216 72 196 80 188 C90 180 104 192 105 220 C106 262 104 300 122 334 C140 362 186 370 238 350 C196 352 160 336 146 298 C136 262 138 226 132 190 C128 162 110 148 86 148
 C56 148 38 170 39 200 C40 224 58 240 76 238 C90 234 94 218 89 205 Z"/></g></svg>'''
STAR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-104 -104 208 208"><g fill="G">' + ''.join(f'<path d="M0 -100 L24 -34 L-22 -32 Z" transform="rotate({72 * k})"/>' for k in range(5)) + '</g></svg>'


def mark(svg, col): return svg_image(svg.replace('"G"', f'"{col}"'))


def air_china(col):
    """the English title: letters of straight strokes with a flat-topped A, slanted; cap height 100"""
    G = {'A': (78, 'M0 100 V26 L20 0 H78 V100 H50 V68 H28 V100 Z M28 47 H50 V22 H34 L28 30 Z'), 'I': (28, 'M0 0 H28 V100 H0 Z'), 'R': (76, 'M0 0 H62 L76 13 V44 L63 56 L76 68 V100 H48 V67 H28 V100 H0 Z M28 22 V45 H48 V22 Z'),
         'C': (72, 'M14 0 H72 V32 H45 V22 H28 V78 H45 V62 H72 V86 L58 100 H12 L0 88 V14 Z'), 'H': (76, 'M0 0 H28 V38 H48 V0 H76 V100 H48 V62 H28 V100 H0 Z'), 'N': (78, 'M0 0 H26 L50 50 V0 H78 V100 H52 L28 50 V100 H0 Z')}
    x = 0; out = []
    for ch in 'AIR CHINA':
        if ch == ' ': x += 30; continue
        w, p = G[ch]; out.append(f'<path transform="translate({x} 0)" d="{p}"/>'); x += w + 11
    x -= 11; W = x + 33
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 {W + 4} 104"><g transform="translate(33 0) skewX(-18.3)" fill="{col}" fill-rule="evenodd">{"".join(out)}</g></svg>', 420)


def zh_title(col, px=420, pitch=1.26):
    """the eight characters on one line, each centred in a cell; per character the free hand nearest to the photo (Liu Jian Mao Cao draws the simplified code points in their traditional forms)"""
    L, Z, K = 'Liu Jian Mao Cao', 'Zhi Mang Xing', 'Long Cang'; cells = []
    for ch, f, k in (('中', L, 1.05), ('国', L, 1.0), ('国', L, 0.98), ('际', L, 1.0), ('航', Z, 0.95), ('空', K, 0.86), ('公', K, 0.74), ('司', Z, 0.98)):
        im = text_image(ch, font(f, 400), px, col, stroke=int(px * (0.019 if ch in '国际' else 0.017))); h = int(px * k); cells.append(im.resize((int(im.size[0] * h / im.size[1]), h), Image.LANCZOS))
    P = int(px * pitch); out = Image.new('RGBA', (P * 7 + (cells[0].size[0] + cells[-1].size[0]) // 2, int(px * 1.06)), tuple(int(v * 255) for v in hex_rgb(col)) + (0,)); x0 = cells[0].size[0] // 2
    for i, im in enumerate(cells): out.alpha_composite(im, (max(0, x0 + i * P - im.size[0] // 2), (out.size[1] - im.size[1]) // 2))
    return out


def flag():
    """the national flag as on the fuselage (the stars at the end nearest the nose, on both sides)"""
    st = lambda cx, cy, r, a: 'M' + ' L'.join(f'{cx + (r if i % 2 == 0 else 0.382 * r) * math.sin(math.radians(a + 36 * i)):.2f} {cy - (r if i % 2 == 0 else 0.382 * r) * math.cos(math.radians(a + 36 * i)):.2f}' for i in range(10)) + ' Z'
    p = st(5, 5, 3, 0) + ' '.join(st(x, y, 1, math.degrees(math.atan2(x - 5, y - 5)) + 180) for x, y in ((10, 2), (12, 4), (12, 7), (10, 9)))
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20"><rect width="30" height="20" fill="{C["flag"]}"/><path d="{p}" fill="{C["star"]}"/></svg>', 300)


# per type: metres aft of door 1 (flag from .. to, AIR CHINA from .. to, Chinese from .. to), heights and places above the window line in cabin heights; the lines: four edges below the window line in cabin heights
A350 = dict(flag=(1.52, 2.66), air=(3.6, 8.3), zh=(17.05, 24.65), hf=0.108, ha=0.103, hz=0.125, fy=0.103, ay=0.107, zy=0.135, lines=(0.066, 0.094, 0.122, 0.22), star=(2.05, 0.02, 0.95), fin=(0.653, 0.323, 0.581))
B738 = dict(flag=(1.30, 2.10), air=(2.6, 5.98), zh=(6.58, 13.82), hf=0.104, ha=0.111, hz=0.155, fy=0.165, ay=0.172, zy=0.20, lines=(0.068, 0.086, 0.149, 0.232), star=(0.99, 0.04, 0.55), fin=(0.64, 0.299, 0.468))
A330 = dict(flag=(1.30, 2.45), air=(3.42, 7.83), zh=(16.2, 24.2), hf=0.106, ha=0.122, hz=0.14, fy=0.113, ay=0.115, zy=0.127, lines=(0.050, 0.082, 0.126, 0.235), star=(1.45, 0.03, 0.75), fin=(0.68, 0.415, 0.53))
B777 = dict(flag=(1.21, 2.32), air=(3.07, 8.23), zh=(12.04, 23.55), hf=0.10, ha=0.115, hz=0.205, fy=0.11, ay=0.112, zy=0.176, lines=(0.058, 0.076, 0.122, 0.178), star=(1.95, 0.02, 0.8), fin=(0.634, 0.35, 0.50))
A321 = dict(flag=(1.07, 2.02), air=(2.40, 5.95), zh=(6.5, 13.8), hf=0.105, ha=0.112, hz=0.15, fy=0.165, ay=0.168, zy=0.19, lines=(0.064, 0.091, 0.183, 0.282), star=(1.05, 0.03, 0.55), fin=(0.593, 0.40, 0.55))
C919 = dict(A321, flag=(0.9, 1.88), air=(2.66, 6.1), zh=(10.3, 16.7), lines=(0.070, 0.090, 0.160, 0.235), fin=(0.66, 0.38, 0.52))                # (the C919 is drawn on the A320 model)
PLAN = dict(a21n=A321, a320=C919,  a359=A350, b738=B738, a333=A330, a332=dict(A330, zh=(13.1, 21.1)), b77w=B777)
WINGLET = dict(a359=(1.1, 0.95, 0.0), b738=(1.6, 0.68, -0.05), a333=(1.0, 0.80, 0.0))           # the phoenix on both faces of the winglet: metres below its top, height, shift aft
GLARE = [(2.80, -0.03), (2.74, 0.30), (2.45, 0.42), (1.2, 0.42), (0.30, 0.10), (0.50, -0.20), (1.14, -0.13), (1.60, -0.08)]           # the black panel ahead of the windshield (737): station, metres above the middle of the body


def fine(c, img, h):
    """an image that will be h metres tall, reduced to twice the resolution of the texture there: the painter takes single points of it, so a larger one would come out ragged"""
    n = max(8, int(round(2 * h * c.A['kpm'] * c.S / c.A['size'])))
    return img if img.size[1] <= n else img.resize((max(1, round(img.size[0] * n / img.size[1])), n), Image.LANCZOS)


def skin(c):
    """the body itself, without the wing roots and the belly fairing (the atlas counts them as fuselage)"""
    top, bot, hw = c.env.at(c.s); q = (c.y - (top + bot) / 2) / np.maximum((top - bot) / 2, 0.05); out = np.abs(c.z) - hw * np.sqrt(np.clip(1 - q * q, 0, 1))
    return c.fuselage() & ((out < 0.3) | (c.s < 0.2 * c.L) | (c.s > 0.58 * c.L))


def paint(c):
    base(c, C['white'])
    fus = skin(c); H = c.H; w = c.winY; d = c.doors[0]; T = PLAN.get(c.type, A350)
    y = [w - k * H for k in T['lines']]
    c.below(y[3], C['belly'], where=c.fuselage())
    c.band((y[0] + y[1]) / 2, y[0] - y[1], C['blue'], where=fus); c.band((y[2] + y[3]) / 2, y[2] - y[3], C['blue'], where=fus)
    c.decal(fine(c, flag(), T['hf'] * H), d + T['flag'][0], w + T['fy'] * H, T['hf'] * H, mode='mirror', width=T['flag'][1] - T['flag'][0], where=fus)
    c.decal(fine(c, air_china(C['ink']), T['ha'] * H), d + T['air'][0], w + T['ay'] * H, T['ha'] * H, width=T['air'][1] - T['air'][0], where=fus)
    c.decal(fine(c, zh_title(C['ink']), T['hz'] * H), d + T['zh'][0], w + T['zy'] * H, T['hz'] * H, width=T['zh'][1] - T['zh'][0], where=fus)
    c.decal(fine(c, mark(STAR, C['grey']), T['star'][2]), d - T['star'][0], w + T['star'][1] * H, T['star'][2], mode='mirror', where=fus, s_anchor='center')
    fin_all(c, C['white'])
    c.fin_decal(mark(PHOENIX, C['red']), *T['fin'], where=c.part == 'fin')
    c.engines(C['white']); c.tips(C['white']); c.hstab('#C6CACE'); c.pylons('#DADDE0')
    if c.key in WINGLET:
        dn, h, ds = WINGLET[c.key]; t = (c.part == 'tip') & (np.abs(c.z) > 0.75 * np.abs(c.z).max()); y1 = np.percentile(c.y[t], 99.5); q = t & (np.abs(c.y - (y1 - dn)) < 0.2)
        c.decal(fine(c, mark(PHOENIX, C['red']), h), float(np.median(c.s[q])) + ds, y1 - dn, h, mode='mirror', where=t, s_anchor='center')
    if c.key == 'b738': c.poly([(a, c.ycM + b) for a, b in GLARE], C['ink'], 'abs', where=fus)
