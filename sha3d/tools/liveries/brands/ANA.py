"""All Nippon Airways (ANA): white body, dark and light blue band that rises from the nose to the tail, dark blue fin with a light blue trailing edge and the letters ANA along the leading edge."""
from kit import *

C = dict(white='#F6F7F7', dark='#173A96', light='#25A3E0', grey='#B7BCC0', ink='#2A3050', sun='#D43A35', star='#8A8F96')

BRAND = dict(
    code='ANA', name='All Nippon Airways', livery='"Triton Blue": white body, dark and light blue band, dark blue fin', since=1982,
    colors=dict(white=(C['white'], 'approx'), dark=(C['dark'], 'measured on photo 153319214, agrees with 193586895'), light=(C['light'], 'measured on photo 153319214, agrees with 193586895'), grey=(C['grey'], 'measured on photo 153319214, agrees with 193586895'),
                sun=(C['sun'], 'measured on photo 153319214, agrees with 193586895'), ink=(C['ink'], 'approx')),
    refs=[photo(153319214, 'BWard 1997', 'CC BY 4.0', 2024, '787-10, starboard side'), photo(193586895, 'S5A-0043', 'CC BY 4.0', 2026, '787-10, starboard side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='ANA on the body and on the fin: our own paths; "Inspiration of JAPAN": PT Sans Italic (OFL), nearest free face',
    unknown=['the port side was not seen: taken as the same places, with all letters reading from left to right', 'the small marks under the aft windows are left out'],
    runtime=dict(top=C['white'], belly=C['grey'], tail=C['dark'], tail2=C['light'], eng=C['white'], tip=C['white'], stripe=C['dark'], bellyLine=-0.5),
)

DOORS = (6.28, 21.37, 38.43, 55.09)
# the band (787-10): station -> metres above the middle of the body. Dark between TOP and MID, light between MID and LOW
TOP = [(3.6, -1.46), (4.84, -1.39), (7.75, -1.19), (10.67, -0.99), (13.57, -0.74), (16.49, -0.50), (19.4, -0.29), (22.35, -0.08), (25.36, 0.13), (28.37, 0.34), (32.89, 0.70), (35.9, 0.92), (38.94, 1.13), (42.05, 1.35), (45.17, 1.60),
       (48.29, 1.82), (51.4, 2.02), (54.52, 2.25), (56.1, 2.52), (57.4, 3.2)]
MID = [(3.6, -1.46), (12.12, -1.46), (13.56, -1.42), (16.48, -1.28), (19.39, -1.10), (22.34, -0.88), (25.35, -0.62), (28.37, -0.40), (32.87, -0.16), (35.89, 0.0), (38.92, 0.16), (42.04, 0.31), (46.71, 0.50), (49.83, 0.63), (53.25, 0.80), (55.75, 1.04),
       (57.62, 1.32), (59.5, 1.70), (61.21, 2.10), (63.0, 2.8)]
LOW = [(3.6, -1.48), (12.12, -1.47), (16.48, -1.44), (19.39, -1.41), (22.33, -1.36), (24.74, -1.20), (28.5, -0.75), (32.87, -0.42), (35.89, -0.24), (38.92, -0.07), (42.03, 0.08), (46.7, 0.28), (49.83, 0.44), (53.25, 0.58), (55.74, 0.68), (58.39, 0.80),
       (60.26, 0.97), (64.94, 1.39), (67, 1.6)]

STAR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-104 -104 208 208"><g fill="G">' + ''.join(f'<path d="M0 -100 L24 -34 L-22 -32 Z" transform="rotate({72 * k})"/>' for k in range(5)) + '</g></svg>'


def poly(points, color, holes=()):
    ring = lambda q: 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in q) + ' Z'
    return f'<path d="{ring(points)} {" ".join(ring(h) for h in holes)}" fill="{color}" fill-rule="evenodd"/>'


def ana_title():
    """the title on the body: the slanted letters ANA and the slanted field in the two blues"""
    A = lambda x: poly([(x, 99), (x + 74, 1), (x + 111, 1), (x + 101, 101), (x + 77, 101), (x + 79, 83), (x + 30, 83), (x + 39, 71), (x + 80, 71), (x + 86, 15), (x + 12, 99)], C['dark'])
    N = poly([(107, 101), (143, 1), (182, 1), (195, 80), (229, 1), (242, 1), (201, 101), (168, 101), (155, 17), (121, 101)], C['dark'])
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -12 516 118">{A(0)}{N}{A(212)}{poly([(323, 104), (411, -9), (492, -9), (400, 104)], C["dark"])}{poly([(400, 104), (492, -9), (511, -9), (418, 104)], C["light"])}</svg>', 420)


def ana_fin():
    """the letters of the fin, in the frame of their base line (100 = cap height)"""
    A = lambda x: poly([(x, 100), (x + 40, 0), (x + 76, 0), (x + 100, 100), (x + 74, 100), (x + 66, 88), (x + 25, 87), (x + 18, 100)], C['white'], [[(x + 32, 73), (x + 63.5, 72), (x + 50, 21)]])
    N = poly([(100.5, 100), (104.5, 0), (139, 0), (177, 80), (183.5, 0), (199, 0), (196, 100), (157, 100), (121, 25), (120, 100)], C['white'])
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 298.5 100">{A(0)}{N}{A(198.5)}</svg>', 420)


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
    fus = c.fuselage(); on = skin(c); D = c.doors; H = c.H; k = c.hhM / 2.97; w0 = 0.75
    gap = lambda s: np.interp(s, (0, *DOORS, 68.3), (0, *D, c.L)); dw = c.winY - c.ycM - w0 * k
    Y = lambda pts: c.curve([(gap(s) / c.L, c.ycM + y * k + dw * max(0.0, 1 - abs(y - w0) / 2.5)) for s, y in pts], 'abs')
    c.below(np.full(len(c.y), c.ycM - 1.42 * k), C['grey'], where=fus)
    top, mid, low = Y(TOP), Y(MID), Y(LOW); cover = lambda hi, lw: np.minimum(c.aa(c.y - hi), c.aa(lw - c.y))
    c.paint(cover(mid, low), C['light'], where=on & (c.s > gap(12.0)))
    c.paint(cover(top, mid), C['dark'], where=on & (c.s > gap(3.7)))
    t = lambda im, a, b, y, h, m='text': c.decal(fine(c, im, h), D[0] + a, c.winY + y, h, width=b - a, mode=m, where=fus)
    t(ana_title(), 4.95, 9.47, 0.70, 1.06)
    t(svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 18"><rect width="30" height="18" fill="#B9BDC1"/><rect x="0.7" y="0.7" width="28.6" height="16.6" fill="#FFFFFF"/><circle cx="15" cy="9" r="5.4" fill="{C["sun"]}"/></svg>', 200), 3.32, 4.66, 0.70, 0.80, 'mirror')
    t(text_image('Inspiration of JAPAN', font('PT Sans', 400, True), 420, C['ink'], spacing=0.01, stroke=6), 16.95, 24.6, 0.86, 0.66)
    c.decal(fine(c, svg_image(STAR.replace('"G"', f'"{C["star"]}"')), 0.7), D[0] - 1.95, c.winY + 0.02, 0.7, mode='mirror', where=fus, s_anchor='center')
    # fin: white leading edge and tip, dark field, light trailing edge
    F = c.part == 'fin'
    c.poly([(0.164, -0.30), (0.164, 0.134), (0.166, 0.525), (0.21, 0.90), (0.26, 0.965), (1.2, 0.985), (1.2, -0.30)], C['dark'], 'fin', where=F)
    c.poly([(0.55, -0.30), (0.78, -0.10), (0.90, -0.02), (0.925, 0.10), (0.918, 0.30), (0.90, 0.50), (0.893, 0.70), (0.87, 0.985), (1.2, 0.985), (1.2, -0.30)], C['light'], 'fin', where=F)
    h = 0.218; c.fin_decal(fine(c, ana_fin(), h * (c.fin['yT'] - c.fin['yR'])), 0.47, 0.42, h, mode='text', rotate=51.8, where=F)
    c.engines(C['white']); c.tips(C['white']); c.hstab('#B4B9BE'); c.pylons('#DADDE0')
