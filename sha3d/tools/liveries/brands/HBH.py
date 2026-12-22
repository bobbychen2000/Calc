"""Hebei Airlines (HBH), 737-800: white, a dark blue band that grows along the top of the body and fills the tail, light blue fin with the red and blue disc and the white wing.

The characters of the Chinese title run from the nose aft on both sides (from right to left on the starboard side); the wing on the disc sweeps aft on both sides.
Places measured on two photos (one per side) that were laid flat with a camera fitted to our own model.
"""
from kit import *

C = dict(white='#F5F6F8', sky='#3C9FDD', blue='#1B56B5', red='#D4141C', navy='#103F9A', ink='#202127', lip='#BFC4C9')

BRAND = dict(
    code='HBH', name='Hebei Airlines', livery='white, blue band into the tail, light blue fin with the wing on a disc', since=None,
    colors=dict(white=(C['white'], 'approx'), sky=(C['sky'], 'measured on photo: between the two aircraft, haze taken out by eye'), blue=(C['blue'], 'measured on photo: between the two aircraft'),
                red=(C['red'], 'measured on photo, shade taken out by eye'), navy=(C['navy'], 'measured on photo'), ink=(C['ink'], 'measured on photo')),
    refs=[photo(162557608, 'S5A-0043', 'CC BY 4.0', 2025, '737-800, starboard side from below'), photo(196736697, '4084470 0.smil', 'CC BY 4.0', 2026, '737-800, port side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: Zhi Mang Xing, thickened (OFL), a running hand near the lettering on the aircraft; English title: Montserrat bold, widely spaced (OFL), nearest free face; disc and wing are our own drawing',
    unknown=['which of the two English words stands where is seen on one side each; their place on the other side follows from it'],
    note='the slogan of the province that one aircraft carries below the title is left out',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['sky'], tail2=C['red'], eng=C['white'], tip=C['white']),
)

# the blue band, (station, height) in metres on the 737-800: upper and lower edge; behind 32.6 m the blue fills the tail
UP = [(16.0, 1.97), (20.0, 1.90), (23.5, 1.80), (27.0, 1.65), (30.0, 1.54), (33.0, 1.45), (36.0, 1.32), (38.0, 1.08), (39.5, 0.9)]
LOW = [(16.0, 1.96), (18.0, 1.88), (20.0, 1.78), (22.8, 1.54), (25.7, 1.19), (28.5, 0.80), (30.5, 0.45), (31.8, 0.10), (32.3, -0.25)]
END = [(-2.2, 32.2), (-1.6, 32.3), (-1.1, 32.5), (-0.6, 32.6), (-0.3, 32.4), (0.1, 31.8)]            # (height, station): the round front of the blue tail below the band
# the white wing on the disc of radius 100, curl ahead (left), feathers aft
WING = ('M64 -73 C44 -56 22 -46 -2 -40 C-36 -31 -60 -14 -60 6 C-60 20 -54 29 -45 31 C-48 19 -42 9 -33 10 C-22 11 -18 24 -26 36 C-36 51 -62 56 -88 44 C-76 62 -54 74 -30 75 C-14 74 0 70 10 62 C2 62 -4 61 -8 58 C6 58 18 53 26 45 '
        'C16 47 8 46 4 43 C20 41 32 33 39 25 C28 29 20 29 14 27 C30 23 43 12 49 3 C38 9 30 10 23 9 C38 2 51 -11 56 -21 C46 -13 36 -10 28 -10 C44 -20 56 -34 60 -46 C50 -36 40 -30 30 -28 C46 -40 58 -56 64 -73 Z')


def disc(px=900):
    red = 'M66 -75 A100 100 0 0 0 -88 47 C-62 58 -36 51 -26 36 C-18 24 -22 11 -10 0 C10 -16 50 -50 66 -75 Z'
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-103 -103 206 206"><circle r="102" fill="{C["white"]}"/><circle r="99" fill="{C["navy"]}"/><path d="{red}" fill="{C["red"]}"/><path d="{WING}" fill="{C["white"]}"/></svg>', px)


def paint(c):
    base(c, C['white']); fus = c.fuselage(); f = lambda P: np.interp(c.s, *zip(*spline(P, 8))); e = np.array(END)
    band = c.aa(c.y - f(UP)) * np.maximum(c.aa(f(LOW) - c.y), c.aa(np.interp(c.y, e[:, 0], e[:, 1]) - c.s) * (c.y < 0.10)) * (c.s > 16.0); c.paint(np.maximum(band, c.aa(c.y - f(UP)) * (c.s > 32.7)), C['blue'], where=fus)
    c.paint(c.finzone().astype(float) * (~fus | (c.y > c.top + 0.03)), C['sky']); c.decal(disc(), 36.2, 4.72, 2.9, mode='mirror', where=c.fin_proper(), s_anchor='center')
    im = {o: text_image('河北航空'[::o], font('Zhi Mang Xing', 400), 420, C['ink'], spacing=0.05, stroke=9) for o in (1, -1)}
    c.per_side(lambda w: put_title(c, im[1], 0.60 / c.H, 7.88, (1.11 - c.winY) / c.H, 10.88, where=fus & w), lambda w: put_title(c, im[-1], 0.60 / c.H, 7.88, (1.11 - c.winY) / c.H, 10.88, where=fus & w))
    put_title(c, text_image('HEBEI  AIRLINES', font('Montserrat', 700), 420, C['ink'], spacing=0.20), 0.33 / c.H, 14.2, (1.08 - c.winY) / c.H, 19.4)
    c.engines(C['white'], lip=C['lip']); c.tips(C['white']); c.hstab('#DADCDE'); c.pylons(C['white'])
    t = c.part == 'tip'; y0, y1 = c.y[t].min(), c.y[t].max(); yc = y0 + 0.45 * (y1 - y0); q = t & (np.abs(c.y - yc) < 0.05 * (y1 - y0))              # winglets: the disc on both faces
    c.decal(disc(300), (c.s[q].min() + c.s[q].max()) / 2, yc, 0.20 * (y1 - y0), mode='mirror', where=t, s_anchor='center')
