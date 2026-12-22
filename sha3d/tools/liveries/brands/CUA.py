"""China United Airlines (CUA): the scheme of January 2024: white, a dark blue tail that runs down to the belly in a slant, a red ring open to the right (a C) on the fin, dark blue titles.

The older scheme (red, black and red band, red tail with the letters CUA) was still seen in 2025; every aircraft on photos of 2026 had the new one. Both titles and the ring read from left to
right on both sides (they are not mirrored); the Chinese title is the forward one on both sides.
"""
from kit import *

C = dict(white='#F6F7F8', navy='#17245C', red='#C4124E', cowl='#EAECEE', lip='#C3C7CB')

BRAND = dict(
    code='CUA', name='China United Airlines', livery='dark blue tail with a red ring (2024)', since=2024,
    colors=dict(white=(C['white'], 'approx'), navy=(C['navy'], 'measured on photo 189441362, haze and reflections taken out by eye'), red=(C['red'], 'measured on photo 189441362')),
    refs=[photo(189441362, '4084470 0.smil', 'CC BY 4.0', 2026, '737-700, starboard side'), photo(196523393, '4084470 0.smil', 'CC BY 4.0', 2026, '737-800, port side'),
          photo(202504454, 'TNLHK', 'CC BY-SA 4.0', 2026, '737-800 with a special body, port side: titles and fin mark')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='Chinese title: Noto Sans SC semi-bold (OFL); English title: Red Hat Display bold (OFL), both nearest free faces; the ring is drawn as our own shape',
    unknown=['what the small red mark aft of the English title shows (drawn as two red ovals)', 'the finest lines of the ring (simplified)', 'the underside'],
    runtime=dict(top=C['white'], belly=C['white'], tail=C['navy'], tail2=C['red'], eng=C['cowl'], tip=C['red']),
)


def _arc(a0, a1, rad, wid, n=60):
    """a crescent about the origin: angles in degrees (0 right, 90 up), radius and width as [(angle, value), ...]"""
    t = np.linspace(a0, a1, n); f = lambda T: np.interp(t, *zip(*sorted(T))); r, w = f(rad), f(wid); c, s = np.cos(np.radians(t)), np.sin(np.radians(t))
    P = np.r_[np.c_[(r + w / 2) * c, (r + w / 2) * s], np.c_[(r - w / 2) * c, (r - w / 2) * s][::-1]]
    return 'M' + ' L'.join(f'{x:.4f} {-y:.4f}' for x, y in P) + ' Z'


def ring(px=900):
    """the ring: a solid bow from the right through the bottom to the left, which parts into three thin bows over the top (two more fade out)"""
    faint = '#6E1B56'
    d = [(faint, _arc(172, 78, [(78, 1.03), (172, 0.975)], [(78, 0.012), (120, 0.05), (172, 0.06)])), (faint, _arc(165, 56, [(56, 1.02), (110, 0.955), (165, 0.93)], [(56, 0.01), (110, 0.035), (165, 0.06)])),
         (C['red'], _arc(357, 150, [(150, 0.80), (357, 0.80)], [(150, 0.40), (357, 0.40)])),
         (C['red'], _arc(156, 12, [(12, 0.955), (45, 0.90), (90, 0.875), (135, 0.885), (156, 0.89)], [(12, 0.075), (45, 0.085), (90, 0.085), (135, 0.15), (156, 0.21)])),
         (C['red'], _arc(156, 14, [(14, 0.795), (45, 0.77), (90, 0.745), (135, 0.75), (156, 0.75)], [(14, 0.068), (45, 0.075), (90, 0.062), (135, 0.085), (156, 0.14)])),
         (C['red'], _arc(156, 18, [(18, 0.63), (45, 0.625), (90, 0.615), (135, 0.63), (156, 0.645)], [(18, 0.055), (45, 0.047), (90, 0.028), (135, 0.035), (156, 0.09)]))]
    return svg_image('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.06 -1.06 2.12 2.12">' + ''.join(f'<path fill="{f}" d="{p}"/>' for f, p in d) + '</svg>', px)


def paint(c):
    base(c, C['white']); fus = c.fuselage(); L, q = c.L, c.H
    # the slant between white and blue on the aft body: station from the tail end (m) at cabin eta
    eta = (c.y - c.ycM) / c.hhM; cut = L - np.interp(eta, [-1.0, -0.94, -0.725, -0.39, -0.04, 0.285, 0.55, 0.81, 0.96, 1.2], [12.75, 12.54, 11.68, 10.71, 9.85, 9.06, 8.54, 8.11, 7.89, 7.55])
    c.paint(c.aa(cut - c.s), C['navy'], where=fus); c.paint(c.fin_proper().astype(float), C['navy'])
    c.fin_decal(ring(), 0.605, 0.355, 0.462, mode='text', where=c.fin_proper())
    put_title(c, text_image('中国联合航空', font('Noto Sans SC', 600), 420, C['navy'], spacing=0.20), 0.50 / q, 6.60, 0.64 / q, 11.40)
    put_title(c, text_image('CHINA UNITED', font('Red Hat Display', 700), 420, C['navy'], spacing=0.12, stroke=4), 0.40 / q, 12.20, 0.64 / q, 17.95)
    c.decal(svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 46"><g fill="{C["red"]}"><ellipse cx="14" cy="13" rx="9" ry="12"/><ellipse cx="14" cy="32" rx="13" ry="13"/></g></svg>', 200), 18.25, c.winY + 0.64, 0.46, where=fus)
    c.engines(C['cowl'], lip=C['lip']); c.hstab('#DADCDE'); c.pylons(C['cowl'])
    # winglets: dark blue inside; red outside with the bows of the ring in dark blue, about a point ahead of the leading edge
    t = c.part == 'tip'; c.tips(C['navy']); out = t & (np.sign(c.nrm[:, 2]) == np.sign(c.pos[:, 2])); y1 = c.y[t].max(); s1 = c.s[t & (c.y > y1 - 0.15)].max(); d = np.hypot(c.s - (s1 - 2.05), c.y - (y1 - 1.28))
    c.paint(1.0, C['red'], where=out)
    for r0, r1 in ((1.47, 1.60), (1.10, 1.25), (0.0, 0.94)): c.paint(c.aa(r0 - d) * c.aa(d - r1), C['navy'], where=out)
