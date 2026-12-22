"""Tianjin Airlines (GCR), A321: white, a yellow and red line that swings from the nose under the cockpit, red aft body and fin edged in orange and yellow, yellow bird on the fin.

The characters of the Chinese title run from the nose aft on both sides (from right to left on the starboard side); the birds fly forward on both sides.
Places measured on a starboard photo that was laid flat with a camera fitted to our own model.
"""
from kit import *

C = dict(white='#F6F5F4', red='#E32636', yellow='#FBDD2F', orange='#F29A1F', ink='#C4203C', lip='#C4C8CB')

BRAND = dict(
    code='GCR', name='Tianjin Airlines', livery='white, red aft body and fin with the yellow bird', since=None,
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], 'measured on photo, overexposure taken out by eye'), yellow=(C['yellow'], 'measured on photo'), orange=(C['orange'], 'approx'),
                ink=(C['ink'], 'measured on photo, overexposure taken out by eye')),
    refs=[photo(143149523, 'Windmemories', 'CC BY-SA 4.0', 2023, 'A321, starboard side'), photo(143149522, 'Windmemories', 'CC BY-SA 4.0', 2023, 'A321, port side'),
          photo(187602140, 'Windmemories', 'CC BY-SA 4.0', 2026, 'A320, starboard side, with an advertisement')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: Zhi Mang Xing (OFL), a running hand near the lettering on the aircraft; English title: Courgette (OFL), nearest free face; the bird is our own outline',
    unknown=['an A321 without extra pictures: the one seen carries drawings of the city and an anniversary mark, the A320 of 2026 an advertisement; what both have in common is painted'],
    runtime=dict(top=C['white'], belly=C['white'], tail=C['red'], tail2=C['yellow'], eng=C['white'], tip=C['red']),
)

# the bird, beak to the right as on the starboard side; 110 = 1 m on the fin
BIRD = ('M195 470 C197 420 222 380 262 353 C300 328 350 322 385 340 C415 356 424 380 424 408 C425 436 446 444 474 443 C505 441 532 420 562 420 C578 421 590 430 598 439 C560 450 535 468 512 488 '
        'C480 520 455 562 408 590 C385 602 360 600 334 612 C300 618 270 600 240 574 C222 558 210 540 207 522 C218 542 240 562 272 563 C312 562 336 530 335 487 C334 445 306 412 265 412 C225 412 200 438 195 470 Z')
# the line at the nose (station, height): upper edge of the yellow, edge to the red, lower edge of the red
YEL = [(0.45, 0.62), (1.37, 0.42), (2.1, 0.29), (2.95, 0.17), (4.0, 0.06), (5.05, 0.01), (6.42, 0.03), (7.26, 0.12), (8.1, 0.29)]
MID = [(0.45, 0.42), (1.16, 0.33), (2.1, 0.13), (2.95, -0.02), (4.0, -0.15), (5.05, -0.20), (6.42, -0.15), (7.26, -0.01), (8.1, 0.27)]
RED = [(0.45, 0.03), (1.37, -0.15), (2.42, -0.31), (3.47, -0.42), (4.53, -0.47), (5.79, -0.43), (6.63, -0.28), (7.47, -0.02), (8.1, 0.25)]
# the red aft body: its lower and forward edge, and its end ahead of the white tail cone (height, station)
EDGE = [(30.7, 2.05), (31.7, 1.90), (33.4, 1.54), (34.7, 1.10), (36.06, 0.66), (37.3, 0.16), (38.3, -0.12), (39.2, -0.29), (40.3, -0.23), (41.7, 0.10), (42.7, 0.43), (44.6, 0.9)]
CONE = [(-1.0, 42.9), (0.43, 43.0), (1.0, 43.2), (1.5, 43.75), (2.3, 44.3)]


def bird(color, flip=False, px=800):
    s = f'<g transform="translate(790 0) scale(-1 1)"><path fill="{color}" d="{BIRD}"/></g>' if flip else f'<path fill="{color}" d="{BIRD}"/>'
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="192 325 409 290">{s}</svg>', px)


def emblem(px=600):
    """the red oval with the yellow bird ahead of the Chinese title (beak to the left, as on the port side)"""
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 100"><ellipse cx="64" cy="50" rx="64" ry="50" fill="{C["red"]}"/><g transform="translate(0 0)"><path fill="{C["yellow"]}" '
                     f'd="{BIRD}" transform="translate(170 -83) scale(-0.283 0.283)"/></g></svg>', px)


def paint(c):
    base(c, C['white']); fus = c.fuselage(); f = lambda P: np.interp(c.s, *zip(*spline(P, 8))); on = (c.s > 0.45) & (c.s < 8.1)
    c.paint(c.aa(c.y - f(YEL)) * c.aa(f(MID) - c.y) * on, C['yellow'], where=fus); c.paint(c.aa(c.y - f(MID)) * c.aa(f(RED) - c.y) * on, C['red'], where=fus)
    p = np.array(CONE); d = np.minimum((c.y - f(EDGE)) * 0.93, np.interp(c.y, p[:, 0], p[:, 1]) - c.s) * (c.s > 30.5) - 9 * (c.s <= 30.5); w = np.interp(c.s, [31, 36, 39, 42.5], [0.10, 0.14, 0.27, 0.22])
    for k, col in ((0, 'yellow'), (1, 'orange'), (2, 'red')): c.paint(c.aa(k * w - d), C[col], where=fus)
    c.paint(c.finzone() & ~fus, C['red']); c.decal(bird(C['yellow'], True), 41.02, 3.95, 2.64, mode='mirror', where=c.fin_proper(), s_anchor='center')
    c.decal(emblem(), 7.62, 1.32, 0.78, mode='mirror', where=fus, s_anchor='center')
    im = {o: text_image('天津航空'[::o], font('Zhi Mang Xing', 400), 420, C['ink'], spacing=0.26, stroke=4) for o in (1, -1)}
    c.per_side(lambda w: put_title(c, im[1], 0.82 / c.H, 8.45, (1.27 - c.winY) / c.H, 12.2, where=fus & w), lambda w: put_title(c, im[-1], 0.82 / c.H, 8.45, (1.27 - c.winY) / c.H, 12.2, where=fus & w))
    put_title(c, text_image('Tianjin Airlines', font('Courgette', 400), 420, C['ink'], spacing=0.05, stroke=5), 0.56 / c.H, 14.56, (1.27 - c.winY) / c.H, 19.44)
    im = Image.new('RGBA', (330, 100), (0, 0, 0, 0)); ImageDraw.Draw(im).polygon([(22, 0), (329, 0), (307, 99), (0, 99)], fill=tuple(int(v * 255) for v in hex_rgb(C['red'])) + (255,))
    t = text_image('HNA', font('Montserrat', 800, True), 200, C['yellow']).resize((220, 66), Image.LANCZOS); im.alpha_composite(t, (55, 17)); c.decal(im, 3.93, 0.93, 0.21, where=fus, s_anchor='center')
    c.engines(C['white'], lip=C['lip']); c.tips(C['white']); c.hstab('#DADCDE'); c.pylons(C['white'])
