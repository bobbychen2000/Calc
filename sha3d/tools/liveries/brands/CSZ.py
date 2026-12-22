"""Shenzhen Airlines (CSZ): white body, red tail cut off by two curved gold stripes, gold bird on the red fin and on the engines.

Looked at 4 photos of the standard scheme of 2025 and 2026 (A320, A321neo from both sides, A350). One A350 wears a special scheme; not painted. The A320 has larger titles than the
A321neo; on the A350 the English title stands aft of door 2 and the stripes start farther forward."""
from kit import *

C = dict(white='#F6F7F7', red='#BC0F2C', gold='#CFA568', maroon='#6E0A1C', ink='#262B3F', grey='#8A8F96', metal='#C4C9CE')

PAGES = '168360426 and 199939483 (photographer: see the Commons page)'

BRAND = dict(
    code='CSZ', name='Shenzhen Airlines', livery='white body, red tail behind two curved gold stripes, gold bird on the fin', since=None,
    colors=dict(white=(C['white'], 'approx'), red=(C['red'], f'measured on photo {PAGES}, 193048041 and 194436890, mean of lit and shaded parts'), gold=(C['gold'], f'measured on photo {PAGES} and 193048041'),
                maroon=(C['maroon'], f'measured on photo {PAGES} and 193048041'), ink=(C['ink'], f'measured on photo {PAGES} and 193048041'), metal=(C['metal'], 'approx')),
    refs=[photo(194436890, 'Bahnfrend', 'CC BY-SA 4.0', 2026, 'A321neo, port side'), photo(193048041, '4300streetcar', 'CC BY 4.0', 2026, 'A320, starboard side')],
    evidence=dict(layout='measured on photo: A321neo 168360426 and 194436890, A320 193048041, A350 199939483', titles='measured on photo', tail='measured on photo',
                  pages='https://commons.wikimedia.org/?curid=168360426 (A321neo, starboard side, 2025) and https://commons.wikimedia.org/?curid=199939483 (A350-900, starboard side, 2026), both CC BY-SA 4.0; photographer: see the Commons page'),
    lettering='Chinese title: LXGW WenKai TC Bold (OFL), widened, nearest free face; English title: PT Sans Caption Bold (OFL), nearest free face; the bird is our own path',
    transferred=dict(A20N='A321neo'), unknown=['the course of the stripes over the wing of the A350 (hidden by the wing and the engine in the photo): drawn on as on the A321neo',
             'the A320neo: places taken from the A321neo', 'the port side of the A320 and the A350: same places as on the starboard side, titles reading from left to right as on the A321neo'],
    note='the photographer of the two pages under evidence.pages is not named here: the user name has the form of an aircraft registration, and none is written in these files',
    runtime=dict(top=C['white'], belly=C['white'], tail=C['red'], tail2=C['gold'], eng=C['white'], tip=C['red'], bellyLine=-1.0),
)

# the bird, drawn facing right in its own units (442 x 470) and turned to face forward: crest and neck with the curled wing; tail of three feathers
BIRD = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 454 482"><g transform="translate(442 0) scale(-1 1)" fill="G">
<path d="M157 20 C170 36 206 38 248 20 C290 4 330 -4 350 4 C364 10 366 24 354 31 C392 24 432 42 436 94 C398 86 366 92 330 106 C300 120 280 136 262 158 C306 138 354 134 392 152
 C426 170 442 206 441 246 C438 284 408 302 372 303 C344 302 320 290 309 265 C330 268 352 270 374 264 C398 256 402 232 392 212 C380 190 350 178 318 181 C280 184 226 204 188 224
 C164 236 146 242 134 243 C150 214 172 190 196 170 C230 138 276 98 330 72 C360 62 380 60 392 60 C360 64 336 74 320 74 C296 72 282 62 290 52 C300 46 318 54 336 45 C330 34 300 40 284 50 C262 62 236 68 214 66 C186 62 164 46 157 20 Z"/>
<path d="M119 268 C150 250 200 224 250 208 C290 196 330 192 360 198 C384 206 392 226 382 240 C374 250 358 250 346 246 C340 232 322 228 308 236 C292 250 284 266 270 290 C240 344 216 390 190 430 C174 456 150 470 104 469 C126 462 138 450 150 432
 C182 380 212 320 252 246 C222 280 190 334 160 384 C140 418 118 446 48 442 C74 434 88 424 102 402 C126 360 150 320 170 280 C146 302 126 338 104 372 C80 406 56 418 0 393 C30 396 46 384 60 362 C80 328 92 296 119 268 Z"/>
</g></svg>'''
# the mark of the Star Alliance: five wedges round a pentagon
STAR = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-104 -104 208 208"><g fill="G">' + ''.join(f'<path d="M0 -100 L24 -34 L-22 -32 Z" transform="rotate({72 * k})"/>' for k in range(5)) + '</g></svg>'


def mark(svg, col): return svg_image(svg.replace('"G"', f'"{col}"'))


# the stripes: metres ahead of the tail end -> metres above the middle of the body, measured on the A321neo; each line is the front edge of the colour behind it
EDGES = [('gold', [(6.9, -2.4), (7.5, -1.53), (8.87, -1.37), (10.33, -0.99), (11.79, -0.5), (13.28, -0.05), (14.78, 0.43), (15.8, 0.8), (16.83, 1.18), (17.86, 1.49), (18.92, 1.77), (19.75, 1.92), (20.8, 2.2)]),
         ('red', [(6.6, -2.4), (7.4, -1.44), (8.86, -1.24), (10.31, -0.82), (11.79, -0.23), (13.28, 0.31), (14.3, 0.73), (15.32, 1.11), (16.36, 1.42), (17.4, 1.69), (18.44, 1.86), (19.16, 1.97), (20.1, 2.2)]),
         ('gold', [(6.1, -2.4), (6.88, -1.40), (8.83, -1.0), (10.3, -0.61), (11.79, -0.04), (13.29, 0.57), (14.31, 0.97), (15.34, 1.3), (16.39, 1.6), (17.43, 1.81), (18.47, 1.98), (19.4, 2.2)]),
         ('maroon', [(5.9, -2.4), (6.67, -1.36), (8.83, -0.91), (10.3, -0.46), (11.79, 0.2), (13.31, 0.81), (14.34, 1.19), (15.37, 1.49), (16.42, 1.74), (17.47, 1.94), (18.6, 2.2)]),
         ('red', [(5.8, -2.4), (6.6, -1.33), (8.82, -0.83), (10.29, -0.32), (11.79, 0.35), (13.01, 0.79), (14.36, 1.33), (15.4, 1.64), (16.45, 1.86), (16.97, 1.95), (18.0, 2.2)])]


TITLES = dict(a21n=(0.98, 4.04, 4.45, 11.9, 0.13, 0.125), a320=(1.0, 4.4, 4.85, 13.0, 0.143, 0.137), a359=(5.65, 10.6, 13.45, 25.65, 0.122, 0.134))
EDGES_A350 = [('gold', [(13.5, -3.4), (15.2, -2.5), (17.7, -2.34), (19.35, -2.18), (21.27, -1.84), (23.22, -1.35), (24.78, -0.86), (26.31, -0.34), (28, 0.25), (30, 0.95), (32, 1.65), (34, 2.3), (36, 2.85), (38, 3.25), (39.5, 3.6)]),
              ('red', [(13.2, -3.4), (14.92, -2.42), (17.44, -2.23), (19.33, -1.93), (21.06, -1.59), (22.61, -1.17), (24.16, -0.67), (25.69, -0.07), (26.9, 0.45), (29, 1.25), (31, 1.9), (33, 2.45), (35, 2.9), (37, 3.25), (38.5, 3.6)]),
              ('gold', [(13.0, -3.4), (14.74, -2.29), (17.09, -1.95), (18.99, -1.61), (20.48, -1.34), (22.02, -0.92), (23.55, -0.4), (25.04, 0.13), (26.5, 0.75), (28.5, 1.5), (30.5, 2.1), (32.5, 2.6), (34.5, 2.98), (36.3, 3.25), (38, 3.6)]),
              ('maroon', [(12.7, -3.4), (14.47, -2.17), (16.86, -1.74), (18.77, -1.35), (20.28, -1.0), (21.81, -0.52), (23.31, 0.04), (24.77, 0.6), (25.75, 1.0), (27.7, 1.75), (29.7, 2.33), (31.7, 2.8), (33.7, 3.1), (35.4, 3.25), (37, 3.6)]),
              ('red', [(12.5, -3.4), (14.3, -2.10), (16.38, -1.69), (18.3, -1.24), (19.82, -0.84), (21.16, -0.37), (22.47, 0.12), (23.74, 0.63), (24.98, 1.14), (27, 1.92), (29, 2.5), (31, 2.92), (33, 3.2), (34.5, 3.4), (36, 3.6)])]


def fine(c, img, h):
    """an image that will be h metres tall, reduced to twice the resolution of the texture there: the painter takes single points of it, so a larger one would come out ragged"""
    n = max(8, int(round(2 * h * c.A['kpm'] * c.S / c.A['size'])))
    return img if img.size[1] <= n else img.resize((max(1, round(img.size[0] * n / img.size[1])), n), Image.LANCZOS)


def nose_shared(c, grow=0):
    """texels of the tail that surfaces at the nose take their colour from too (A350: on one chart; A320 family: 14 texels at the root of the stabiliser, used by the post between
    the cockpit windows): they must not take the colour of the tail. grow: so many texels more all round, for the smaller sizes of the texture"""
    from raster import raster
    from scipy.ndimage import binary_dilation
    T = c.m['idx'][np.array([m.get('atlas', False) for m in c.h['mats']])[c.m['tri_mat']]]; T = T[-c.P[T][..., 0].max(1) < 6.0]
    q = np.zeros(c.S * c.S, bool); q[c.flat] = (raster(c.m['uv'][T] * c.S, c.S, c.S)[0].reshape(-1)[c.flat] >= 0) & (c.s > 0.5 * c.L)
    return (binary_dilation(q.reshape(c.S, c.S), iterations=grow).reshape(-1) if grow else q)[c.flat]


def paint(c):
    base(c, C['white'])
    fus = c.fuselage(); d = c.doors[0]; k = c.H / 4.14; end = float(np.percentile(c.s[fus], 99.95))
    big = c.key == 'a359'
    if big: k = 1.0
    for col, pts in (EDGES_A350 if big else EDGES):
        c.above(c.curve([((end - t * k) / c.L, c.ycM + y * k) for t, y in reversed(pts)], 'abs'), C[col], where=fus)
    fin_all(c, C['red'])
    c.poly([(-0.2, 0.3), (0.03, 0.3), (0.05, 0.96), (-0.2, 0.96)], C['metal'], 'fin', where=c.fin_proper(0.2))          # bare metal leading edge
    c.fin_decal(mark(BIRD, C['gold']), 0.714 if c.key != 'a320' else 0.755, 0.2885, 0.634 if c.key != 'a320' else 0.60, where=c.part == 'fin')
    # titles, metres aft of the centre of door 1: Chinese from .. to, English from .. to, cap heights as a part of the cabin height
    z0, z1, e0, e1, hz, he = TITLES.get(c.type, TITLES['a21n'])
    put_title(c, fine(c, text_image('深圳航空', font('LXGW WenKai TC', 700), 420, C['ink'], spacing=0.12, stroke=10), hz * c.H), hz, d + z0, dy=0.165 if not big else 0.143, s1=d + z1)
    put_title(c, fine(c, text_image('Shenzhen Airlines', font('PT Sans Caption', 700), 420, C['ink'], spacing=0.03, stroke=7), he * c.H), he, d + e0, dy=0.172 if not big else 0.15, s1=d + e1)
    c.decal(fine(c, mark(STAR, C['grey']), 0.75 if big else 0.5), d - (2.3 if big else 1.18), c.winY + (0.1 if big else 0.0), 0.75 if big else 0.5, mode='mirror', where=fus, s_anchor='center')
    c.engines(C['white']); c.nacelle_decal(fine(c, mark(BIRD, C['gold']), 1.4 if big else 0.8), *((0.75, 0.38, 0.34) if big else (0.45, 0.40, 0.30)))
    c.tips('#C9CDD1'); c.hstab('#A9AFB5'); c.pylons('#DADDE0')
    if big: c.paint(((c.part == 'tip') & (np.abs(c.z) > 0.75 * np.abs(c.z).max())).astype(float), C['red'])      # the curved wing tip (part 'tip' also holds small probes on the nose)
    c.paint(nose_shared(c, 0 if big else 4).astype(float), C['white'])
