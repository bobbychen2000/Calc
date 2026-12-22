"""Chengdu Airlines (UEA), A321neo: white, red and gold bands that swing from the nose under the wing and widen into a gold tail cone, red fin with the golden sun and its four birds.

The characters of the Chinese title run from the nose aft on both sides (from right to left on the starboard side). Places of the tail and the titles measured on a photo of the A321neo, the nose and
the shapes on a sharper one of the A320neo; the parts between are stretched with the fuselage.
"""
from kit import *

C = dict(white='#F6F6F5', red='#DE1B20', gold='#E08F1E', sun='#F5A21F', ink='#A2162C', lip='#C4C8CB')

BRAND = dict(
    code='UEA', name='Chengdu Airlines', livery='white with red and gold bands, red fin with the golden sun', since=None,
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo'), gold=(C['gold'], 'measured on photo'), sun=(C['sun'], 'measured on photo'), ink=(C['ink'], 'measured on photo')),
    refs=[photo(202207867, '4084470 0.smil', 'CC BY 4.0', 2026, 'A321neo, starboard side'), photo(179315958, 'Windmemories', 'CC BY-SA 4.0', 2025, 'A320neo, port side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: Zhi Mang Xing (OFL), a running hand near the lettering on the aircraft; English title: Montserrat semi bold italic (OFL), nearest free face; sun and birds are our own drawing',
    unknown=['the port side of the A321neo (painted after the A320neo)', 'the lower side of the body under the wing'],
    note='the English title has an A without its bar on the aircraft; that cannot be seen at this size and is not drawn',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['red'], tail2=C['sun'], eng=C['white'], tip=C['red']),
)


def _nose(P):
    """edges measured on the A320neo (station, height): aft of 6 m stretched to the longer nose of the A321neo"""
    return [(s if s < 6 else 6 + (s - 6) * 1.53, y) for s, y in P]


# the bands as (upper edge, lower edge) in metres, from the nose aft
GOLD1 = (_nose([(0.0, -0.10), (0.05, -0.20), (0.43, -0.42), (1.0, -0.60), (2.14, -0.76), (3.57, -0.78), (5.0, -0.72), (6.43, -0.60), (7.86, -0.44), (9.29, -0.27), (10.7, -0.05), (12.1, 0.13)]),
         _nose([(0.0, -0.70), (0.11, -0.78), (0.57, -0.90), (1.43, -0.99), (2.86, -1.04), (4.29, -0.99), (5.71, -0.88), (7.14, -0.72), (8.57, -0.50), (10.0, -0.26), (12.1, 0.13)]))
RED1 = (_nose([(0.0, -0.80), (0.11, -0.87), (0.71, -1.02), (1.43, -1.12), (2.86, -1.16), (4.29, -1.12), (5.71, -1.02), (7.14, -0.85), (8.57, -0.62), (10.0, -0.39), (11.4, -0.13), (12.9, 0.11), (13.7, 0.27)]),
        _nose([(0.0, -1.0), (0.21, -1.12), (0.86, -1.50), (1.43, -1.69), (2.57, -1.82), (3.86, -1.77), (5.0, -1.66), (6.43, -1.46), (7.86, -1.20), (9.29, -0.88), (10.7, -0.53), (12.1, -0.13), (13.7, 0.27)]))
RED2 = ([(19.6, 0.62), (20.5, 0.85), (22.08, 1.08), (24.5, 1.23), (26.7, 1.25), (28.7, 1.15), (31.2, 0.93), (33.7, 0.62), (36.2, 0.28), (37.8, 0.12), (40.0, 0.05), (42.0, 0.05), (44.6, 0.0)],
        [(19.6, 0.62), (22.08, 0.75), (24.5, 0.78), (27.8, 0.62), (30.3, 0.32), (32.8, -0.08), (35.3, -0.52), (37.0, -0.75), (38.3, -0.88), (40.0, -1.6), (44.6, -2.0)])
GOLD2 = ([(24.0, 0.71), (24.5, 0.73), (27.8, 0.52), (30.3, 0.20), (32.8, -0.22), (35.3, -0.67), (37.0, -0.92), (38.2, -1.05)], [(24.0, 0.71), (24.5, 0.67), (27.8, 0.32), (30.3, -0.10), (32.8, -0.53), (35.3, -0.98), (36.7, -1.25), (38.2, -1.6)])
GOLD3 = ([(31.3, 0.85), (34.5, 0.98), (37.0, 1.05), (39.5, 1.32), (41.2, 1.57), (42.3, 1.70), (44.6, 2.2)], [(31.3, 0.85), (33.8, 0.67), (36.2, 0.42), (37.8, 0.25), (40.0, 0.18), (42.3, 0.16), (42.8, -0.5), (44.6, -1.0)])
RED3 = ([(31.1, 1.20), (32.8, 1.27), (34.2, 1.45), (35.5, 1.92), (36.2, 2.2), (37.0, 2.8), (44.6, 3.0)], [(31.1, 1.20), (34.5, 1.13), (37.0, 1.22), (39.5, 1.49), (41.2, 1.73), (42.3, 1.86), (43.0, 2.4), (44.6, 2.6)])


def sun(core, bird, px=900):
    """the golden sun of Jinsha, simplified: a disc whose middle has twelve curved flames, and four birds that fly round it. core = colour of the middle (None: open), bird = colour of the birds or None"""
    fl = ''
    for k in range(12):
        a = math.radians(30 * k); P = lambda r, da: f'{r * math.cos(a + math.radians(da)):.1f} {r * math.sin(a + math.radians(da)):.1f}'
        fl += f'<path d="M{P(44, -22)} C{P(56, -14)} {P(64, 0)} {P(70, 22)} C{P(60, 8)} {P(54, 6)} {P(44, 14)} Z"/>'
    b = '' if not bird else ''.join(f'<g transform="rotate({90 * k})" fill="none" stroke="{bird}" stroke-linecap="round"><path d="M-52 -66 C-36 -80 -18 -86 0 -84" stroke-width="4.5"/><path d="M-6 -90 L2 -84 L10 -91 M0 -84 L8 -78 M4 -83 L24 -84 L42 -72 M42 -72 L50 -76 M42 -72 L46 -64" stroke-width="3.4"/></g>' for k in range(4))
    mid = f'<g fill="{core}"><circle r="50"/>{fl}</g>'
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-101 -101 202 202"><circle r="100" fill="{C["sun"]}"/>{mid}{b}</svg>', px)


def zh(order=1):
    return text_image('成都航空'[::order], font('Zhi Mang Xing', 400), 420, C['ink'], spacing=0.22, stroke=4)


def paint(c):
    base(c, C['white']); fus = c.fuselage(); q = fus & (np.abs(c.s - c.doors[1]) < 1.0) & (np.abs(c.y - c.winY) < 0.45 * c.H); c.detail[q] = 1.0; c.keep[q] = 0.0            # (no door ahead of the wing)
    for (up, lo), col in ((GOLD1, 'gold'), (RED1, 'red'), (GOLD2, 'gold'), (RED2, 'red'), (GOLD3, 'gold'), (RED3, 'red')):
        s0, s1 = up[0][0], up[-1][0]; f = lambda P: np.interp(c.s, *zip(*spline(P, 8)))
        c.paint(c.aa(c.y - f(up)) * c.aa(f(lo) - c.y) * (c.s >= s0) * (c.s <= s1 + (1 if s1 > 44 else 0)), C[col], where=fus)
    c.paint(c.fin_proper().astype(float), C['red']); c.decal(sun(C['red'], '#A8201F'), 41.14, 4.55, 2.9, mode='text', where=c.fin_proper(), s_anchor='center')
    c.decal(sun(C['white'], None), 6.45, c.winY + 0.62, 0.95, mode='text', where=fus, s_anchor='center')
    im = {o: zh(o) for o in (1, -1)}
    c.per_side(lambda w: put_title(c, im[1], 0.66 / c.H, 7.35, 0.63 / c.H, 10.65, where=fus & w), lambda w: put_title(c, im[-1], 0.66 / c.H, 7.35, 0.63 / c.H, 10.65, where=fus & w))
    put_title(c, text_image('CHENGDU AIRLINES', font('Montserrat', 600, True), 420, C['ink'], spacing=0.04, stroke=5), 0.37 / c.H, 13.85, 0.71 / c.H, 19.9)
    c.engines(C['white'], lip=C['lip']); c.tips(C['white']); c.hstab('#DADCDE'); c.pylons(C['white'])
