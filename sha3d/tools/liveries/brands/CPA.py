"""Cathay Pacific (CPA), A330: white above, light grey-blue below the windows, green fin with the white brushwing, green CATHAY PACIFIC, small brushwing behind the nose.

Looked at 2 photos of 2026 (A330-300 from the right, from below). The A330 wears the same scheme as the inherited A350.
"""
from kit import *

C = dict(white='#F6F7F7', green='#00585C', grey='#96A5AE', title='#00474C', eng='#B4BEC4')


def fit(c, img, h, w=None):
    """the image brought down to the density of the texture first (thin strokes would drop out otherwise); h, w: its size on the aircraft (m)"""
    t = float(np.median(c.tex[c.fuselage()])); n = max(8, int(round(1.2 * h / t))); w = w or h * img.size[0] / img.size[1]
    m = max(6, int(round(1.2 * w / t))); out = Image.new('RGBa', (m, n), (0, 0, 0, 0)); out.paste(img.convert('RGBa').resize((m - 2, n), Image.BOX), (1, 0))      # (a clear column at both ends: decal() repeats the last one)
    return out.convert('RGBA')


# the brushwing, own shape measured on a photo of the starboard fin taken from below (units: 1/5 pixel); QUAD = the corners of the fin there:
# leading edge at the root, trailing edge at the root, trailing edge at the tip, leading edge at the tip (the root is hidden: from the proportions of the A330 fin)
QUAD = [(1122, 460), (447.5, 684.6), (15, 150), (300, 55)]
_BODY = [(350, 402), (365, 368), (400, 358), (445, 366), (500, 374), (560, 385), (620, 392), (690, 395), (760, 388), (822, 374), (852, 364), (858, 376), (845, 396), None, (700, 550), (585, 658), None, (540, 652), None, (610, 549), None, (560, 540), (500, 521), (440, 486), (390, 445), (350, 402)]
_STROKES = [[(205, 155), (228, 225), (262, 285), (305, 340), (358, 408)], [(214, 148), (245, 212), (285, 272), (330, 327), (375, 378)], [(236, 168), (270, 225), (312, 280), (355, 327), (400, 368)], [(262, 203), (298, 248), (340, 293), (385, 336), (425, 370)],
            [(287, 222), (325, 262), (368, 302), (415, 341), (452, 370)], [(310, 243), (350, 281), (395, 318), (440, 350), (485, 376)], [(357, 286), (397, 317), (443, 345), (500, 374)], [(400, 314), (443, 339), (492, 360), (545, 382)], [(456, 344), (505, 361), (570, 384)]]


def runs(pts, n=8):
    """spline points of a run list (None = corner)"""
    r = [[]]
    for p in pts:
        if p is None: r.append([r[-1][-1]])
        else: r[-1].append(p)
    out = []
    for q in r: out += spline(q, n) if len(q) > 2 else q
    return out


def taper(pts, w0, w1):
    """the outline of a stroke that widens from w0 to w1"""
    P = np.array(spline(pts, 8)); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); N = np.stack([-T[:, 1], T[:, 0]], 1); w = np.linspace(w0, w1, len(P))[:, None] / 2
    return [tuple(q) for q in np.vstack([P + N * w, (P - N * w)[::-1]])]


ROOT, TIP, HIGH, SWEEP = 7.5, 3.18, 9.1, 7.55                             # the A330 fin in metres: chord at root and tip, height, how far the leading edge at the tip lies aft of the root


def metres(pts):
    """photo -> metres aft of the leading edge at the root and up (the projective map that takes QUAD to the fin)"""
    A = []; b = []
    for (x, y), (u, v) in zip(QUAD, [(0, 0), (ROOT, 0), (SWEEP + TIP, HIGH), (SWEEP, HIGH)]): A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; b += [u, v]
    h = np.append(np.linalg.solve(np.array(A, float), np.array(b, float)), 1).reshape(3, 3); q = np.c_[np.array(pts, float), np.ones(len(pts))] @ h.T; return q[:, :2] / q[:, 2:]


def on_fin(pts):
    """photo -> fin coordinates (fu, fv)"""
    m = metres(pts); v = m[:, 1] / HIGH; return [(float(u), float(w)) for u, w in zip((m[:, 0] - v * SWEEP) / (ROOT + v * (TIP - ROOT)), v)]


def brushwing(color, px=700):
    """the same shape upright as an image for the nose (points forward = to the left)"""
    G = [metres(g) * [1, -1] for g in [runs(_BODY)] + [taper(s, 7, 11.5) for s in _STROKES]]; Q = np.vstack(G); lo, hi = Q.min(0), Q.max(0)
    d = ' '.join('M' + ' L'.join(f'{x:.3f} {y:.3f}' for x, y in g) + ' Z' for g in G)
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{lo[0]:.3f} {lo[1]:.3f} {hi[0] - lo[0]:.3f} {hi[1] - lo[1]:.3f}"><path fill="{color}" d="{d}"/></svg>', px)


BRAND = dict(
    code='CPA', name='Cathay Pacific', livery='white and light grey, green fin with the white brushwing', since=2015, types=['A333'],
    colors=dict(white=(C['white'], 'approx'), green=(C['green'], 'approx (between #234258 in dull light and #16779A in the sun on photos 204417991, 187465829)'), grey=(C['grey'], 'measured on photo 204417991 (#B1C3C8 against the white), set darker because the renderer lightens it'),
                title=(C['title'], 'approx'), eng=(C['eng'], 'approx')),
    refs=[photo(204417991, 'S5A-0043', 'CC BY 4.0', 2026, 'A330-300, starboard side from below'), photo(187465829, '4300streetcar', 'CC BY 4.0', 2026, 'A330-300, starboard side from below'),
          document('https://news.cathaypacific.com/new-era-begins-for-cathay-pacific-as-airline-unveils-changes-to-aircraft-livery-141164', 'Cathay Pacific news of 1 November 2015 (green, grey and white); cited after the inherited A350 livery, not opened again', 2015)],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='CATHAY PACIFIC: Cinzel (OFL), nearest free face; the brushwing: own shape',
    unknown=['the port side of the A330 (no photo looked at; mirrored places)', 'a Chinese title: none is seen on the photos'],
    runtime=dict(top=C['white'], belly=C['grey'], tail=C['green'], tail2='#FFFFFF', eng=C['eng'], tip=C['green'], bellyLine=0.2),
)


def paint(c):
    base(c, C['white'])
    fus = c.fuselage(); S = lambda x: x * c.L
    belly(c, [(0.0, -0.1), (0.015, 0.0), (0.033, 0.07), (0.067, 0.146), (0.10, 0.19), (0.14, 0.205), (0.80, 0.19), (0.90, 0.17), (1.0, 0.30)], C['grey'])
    im = text_image('CATHAY PACIFIC', font('Cinzel', 700), 420, C['title'], spacing=0.02, stroke=4); a, b = S(0.128), S(0.310); h = 0.122 * c.H; c.decal(fit(c, im, h, b - a), a, c.winY + 0.15 * c.H, h, width=b - a, mode='text', where=fus)
    im = brushwing(C['green']); h = 0.26 * c.H; w = h * im.size[0] / im.size[1]; c.decal(fit(c, im, h), S(0.064) - w / 2, c.winY - 0.09 * c.H, h, mode='mirror', where=fus)
    fin_all(c, C['green'])
    for g in [runs(_BODY)] + [taper(s, 7, 11.5) for s in _STROKES]: c.poly(on_fin(g), '#F6F7F7', 'fin', where=c.fin_proper())
    c.engines(C['eng']); c.tips(C['green']); c.hstab('#DADCDE'); c.pylons('#D5DADD')
