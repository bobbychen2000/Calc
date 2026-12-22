"""China Eastern Airlines (CES): white all over, the red and blue swallow on a white fin, red Chinese title and blue English title above the windows (since 2014).

The Chinese characters run from the nose aft on both sides, so the starboard side shows them from right to left; the English title reads left to right on both sides.
Station of the titles and size of the swallow were measured per type with a camera fitted to the photo on our own model.
"""
from kit import *

C = dict(white='#F6F7F8', red='#CC1C29', blue='#1B2C7B', grey='#7F8790', cowl='#CDD2D5', lip='#BFC4C9')

BRAND = dict(
    code='CES', name='China Eastern Airlines', livery='white, red and blue swallow on the fin', since=2014,
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo: mean of six aircraft in sun and under cloud'), blue=(C['blue'], 'measured on photo: mean of six aircraft in sun and under cloud'),
                cowl=(C['cowl'], 'approx: the engines of the Airbus types and the 777 are light grey, those of the 737 white'), grey=(C['grey'], 'approx')),
    refs=[photo(180540806, 'S5A-0043', 'CC BY 4.0', 2025, 'A321, port side'), photo(193047785, '4300streetcar', 'CC BY 4.0', 2026, 'A321, starboard side'),
          photo(202591273, 'Benlisquare', 'CC BY-SA 4.0', 2026, 'A321neo, port side'), photo(198778401, 'S5A-0043', 'CC BY 4.0', 2026, 'A320neo, starboard side'),
          photo(155070340, 'S5A-0043', 'CC BY 4.0', 2024, 'A319, starboard side'), photo(191285791, '4300streetcar', 'CC BY 4.0', 2026, 'C919, starboard side'), photo(164694805, 'Windmemories', 'CC BY-SA 4.0', 2025, '737-800, starboard side'),
          photo(163606019, 'kitmasterbloke', 'CC BY 2.0', 2025, '737-800, port side from behind'), photo(185903927, 'S5A-0043', 'CC BY 4.0', 2026, '737-800, starboard side and underside'),
          photo(203977057, 'S5A-0043', 'CC BY 4.0', 2026, 'A330-300, port side'), photo(193586416, 'S5A-0043', 'CC BY 4.0', 2026, 'A330-200, starboard side'),
          photo(180545047, 'S5A-0043', 'CC BY 4.0', 2025, 'A350-900, port side'), photo(193608724, 'S5A-0043', 'CC BY 4.0', 2026, '777-300ER, starboard side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title (upright characters with round stroke ends): M PLUS Rounded 1c extra bold (OFL); English title: Arimo bold with rounded corners (OFL), drawn a little heavier than on the aircraft because the texture blurs it; both nearest free faces; the swallow is our own drawing',
    transferred=dict(B737='737-800', A320='A320neo'), unknown=['the 737-700 (its titles are placed as on the 737-800)', 'the A320 with the older engines (the A320neo and the C919 were seen; same length as the A320neo)', 'the port side of the 777 and the starboard side of the A350'],
    note='the swallow on the small wing-tip fences of the A319, A320 and A321 and on the sharklets of the neo types is missing (not in the texture); the A320 texture is also worn by the C919 (drawn as an A320): on the real C919 both titles sit about 1.2 m farther aft; the names of branch companies that some aircraft carry aft of the title are left out',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['white'], tail2=C['red'], eng=C['cowl'], tip=C['white']),
)

# the swallow, drawn by us as Bezier curves; box 388 x 298, then set to its proportions
SWALLOW = (f'<path fill="{C["red"]}" d="M362 0 L168 0 C152 0 144 3 136 15 L64 121 C57 131 53 135 45 135 L0 136 C14 182 44 236 80 267 C104 288 116 298 140 298 L236 298 '
           'C188 281 150 260 130 238 C112 217 108 190 122 158 C150 98 236 34 362 0 Z"/>'
           f'<path fill="{C["blue"]}" d="M388 107 C300 105 205 122 150 149 C126 161 113 175 115 190 C117 213 150 232 221 242 C245 246 268 249 291 250 '
           'C290 246 287 243 282 241 C240 227 201 212 187 199 C178 190 184 179 208 166 C255 141 316 125 364 119 C375 117 383 114 388 107 Z"/>')


def swallow(px=1200):
    im = svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 388 298">{SWALLOW}</svg>', px); return im.resize((int(1.245 * px), px), Image.LANCZOS)      # (1.245 wide to 1 high: mean of six types)


def alliance(px=400, color=C['grey']):
    """the small grey alliance mark behind the cockpit: three waves in a ring whose upper left half is lettering (much simplified)"""
    a = [math.radians(v) for v in (196, 173, 150, 127, 104, 81, 58)]
    let = ''.join(f'<text x="0" y="0" font-family="DejaVu Sans" font-weight="bold" font-size="15" text-anchor="middle" transform="translate({50 + 41 * math.cos(t):.1f} {50 - 41 * math.sin(t):.1f}) '
                  f'rotate({90 - math.degrees(t):.0f})">{ch}</text>' for t, ch in zip(a, 'SKYTEAM'))
    wave = ''.join(f'<path d="M{24 + d} {58 - d * 0.1:.0f} C{38 + d} {58} {44 + d} {36} {64 + d} {38}" fill="none" stroke-width="6.5" stroke="{color}"/>' for d in (0, 7, 14))
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g fill="{color}">{let}</g>{wave}'
                     f'<path d="M86 34 C96 62 74 92 38 86" fill="none" stroke-width="4.5" stroke="{color}"/></svg>', px)


def zh(order=1):
    return text_image('中國東方航空'[::order], font('M PLUS Rounded 1c', 800), 420, C['red'], spacing=0.10)


def en():
    return text_image('CHINA EASTERN', font('Arimo', 700), 420, C['blue'], spacing=0.04, stroke=14)


# type: Chinese title (s0, s1, bottom above the window row, height), English title (the same), all in metres
TITLES = dict(a321=((6.09, 10.26, 0.38, 0.42), (14.61, 20.06, 0.38, 0.39)), b738=((6.51, 11.33, 0.42, 0.50), (12.54, 18.87, 0.44, 0.40)),
              a320=((6.23, 10.54, 0.38, 0.43), (10.90, 16.45, 0.38, 0.40)), a319=((6.02, 10.18, 0.37, 0.43), (10.82, 16.24, 0.38, 0.39)), a21n=((6.05, 10.22, 0.38, 0.42), (12.28, 17.70, 0.38, 0.39)),
              a333=((7.27, 13.43, 0.33, 0.75), (18.85, 26.78, 0.32, 0.65)), a332=((7.23, 13.27, 0.33, 0.74), (15.51, 23.45, 0.34, 0.65)),
              a359=((8.35, 15.00, 0.40, 0.79), (20.52, 28.94, 0.38, 0.68)),
              b77w=((7.78, 16.12, 0.50, 0.97), (18.43, 29.20, 0.68, 0.76)))
# type: swallow on the fin: centre (fu, fv), height as a part of the fin
FIN = dict(a321=(0.535, 0.36, 0.508), a21n=(0.535, 0.36, 0.508), a320=(0.535, 0.345, 0.475), a319=(0.535, 0.36, 0.50), b738=(0.655, 0.357, 0.455), a333=(0.55, 0.39, 0.46), a332=(0.54, 0.40, 0.455), b77w=(0.575, 0.353, 0.48), a359=(0.595, 0.355, 0.50))
LIKE = dict(a20n='a320', b737='b738')


def on_winglet(c, img, fy, h, fs=0.5):
    """the swallow on both faces of the winglets, facing forward: centre at fy of the winglet's height and fs of its chord, h of its height tall"""
    t = c.part == 'tip'; y0, y1 = c.y[t].min(), c.y[t].max(); yc = y0 + fy * (y1 - y0); q = t & (np.abs(c.y - yc) < 0.05 * (y1 - y0)); a, b = c.s[q].min(), c.s[q].max()
    if b - a < 0.6: return                                                # (the 737-700 model squeezes its winglet to 0.2 m; bake again once that is repaired)
    c.decal(img, a + fs * (b - a), yc, h * (y1 - y0), mode='mirror', where=t, s_anchor='center')


def no_door(c, s, half=1.0):
    """takes the painted outline of a door out of the skin (the A321neo of this airline has no door ahead of the wing, the model shows the A321's)"""
    q = c.fuselage() & (np.abs(c.s - s) < half) & (np.abs(c.y - c.winY) < 0.45 * c.H); c.detail[q] = 1.0; c.keep[q] = 0.0


def paint(c):
    base(c, C['white']); fus = c.fuselage()
    if c.type == 'a21n': no_door(c, c.doors[1])
    if c.type == 'a332':                                                  # (the skin of the A330-300 has its second door 2 m farther aft)
        no_door(c, 16.4, 0.9)
        for a, b in (((-0.55, -1.0), (0.55, -1.0)), ((-0.55, 0.95), (0.55, 0.95)), ((-0.55, -1.0), (-0.55, 0.95)), ((0.55, -1.0), (0.55, 0.95))):
            s0, y0 = c.doors[1] + a[0], c.winY - 0.05 + a[1]; s1, y1 = c.doors[1] + b[0], c.winY - 0.05 + b[1]; c.poly([(s0 - 0.02, y0 - 0.02), (s1 + 0.02, y0 - 0.02), (s1 + 0.02, y1 + 0.02), (s0 - 0.02, y1 + 0.02)], '#B4BABF', 'abs', where=fus)
    k = lambda T: T.get(c.type) or T[LIKE[c.type]]
    (s0, s1, y, h), e = k(TITLES); chars = {o: zh(o) for o in (1, -1)}
    def put(img, s0, s1, y, h, where): put_title(c, img, h / c.H, s0, (y + h / 2) / c.H, s1, where=where)
    c.per_side(lambda w: put(chars[1], s0, s1, y, h, fus & w), lambda w: put(chars[-1], s0, s1, y, h, fus & w)); put(en(), *e, fus)
    c.decal(alliance(), d1(c, -0.29), c.winY + (-0.02 if c.key in ('a333', 'a359') else 0.06) * c.H, (0.15 if c.H > 5 else 0.19) * c.H, where=fus, s_anchor='center')
    c.fin_decal(swallow(), *k(FIN), where=c.fin_proper(-0.05))
    c.engines(C['white'] if c.key == 'b738' else C['cowl'], lip=C['lip']); c.tips(C['white']); c.hstab('#DADCDE'); c.pylons(C['cowl'])
    if c.key == 'b738': on_winglet(c, swallow(300), 0.36, 0.22)
    if c.key == 'a333': on_winglet(c, swallow(400), 0.55, 0.42)
    if c.key == 'a359': on_winglet(c, swallow(400), 0.40, 0.32)
