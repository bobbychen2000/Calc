"""Xiamen Airlines (CXA, painted name XIAMENAIR): white upper body, blue fin with the white egret, belly in three blues with white lines, light blue towards the nose.

Looked at 4 photos of 2024 and 2025 (737-800 from both sides) and one of a special scheme with the same titles. On both sides egret, characters and XIAMENAIR follow each other from the nose aft, so the
characters are read from right to left on the starboard side.
"""
from kit import *

C = dict(white='#F6F7F7', blue='#015B98', deep='#0462A0', light='#62B4E0', navy='#17295C', title='#232A5C')

# the egret, own outline measured on the fin (starboard photo; x runs aft here so that it faces forward on both sides); units: about 1/39 m
_EGRET = [(680, 717), None, (640, 722), (597, 729), (562, 758), (522, 789), (490, 805), (462, 808), (437, 796), (420, 768), (410, 741), (396, 727), None, (350, 731), (300, 734), (232, 732), None,
          (276, 754), (322, 781), (356, 811), (369, 840), (368, 862), (351, 880), (320, 888), (282, 885), (245, 874), None, (280, 895), (330, 912), (380, 914), (430, 901), (482, 872), (530, 836), (570, 796), (611, 756), (652, 733), (680, 717)]


def outline(pts, n=10):
    """an outline through points; None between two points = a corner there (the curve is broken)"""
    runs = [[]]
    for p in pts:
        if p is None: runs.append([runs[-1][-1]])
        else: runs[-1].append(p)
    out = []
    for r in runs: out += spline(r, n) if len(r) > 2 else r
    return 'M' + ' L'.join(f'{x:.2f} {y:.2f}' for x, y in out) + ' Z'


def fit(c, img, h, w=None, ink=1.0):
    """the image brought down to the density of the texture first (thin strokes would drop out otherwise); h, w: its size on the aircraft (m);
    ink > 1 strengthens strokes narrower than a pixel, which would come out pale"""
    t = float(np.median(c.tex[c.fuselage()])); n = max(8, int(round(1.2 * h / t))); w = w or h * img.size[0] / img.size[1]
    m = max(6, int(round(1.2 * w / t))); out = Image.new('RGBa', (m, n), (0, 0, 0, 0)); out.paste(img.convert('RGBa').resize((m - 2, n), Image.BOX), (1, 0))      # (a clear column at both ends: decal() repeats the last one)
    out = out.convert('RGBA')
    if ink != 1.0: out.putalpha(out.getchannel('A').point(lambda v: min(255, int(round(v * ink)))))
    return out


def egret(color, px=700):
    """faces left (the nose side of a 'mirror' decal)"""
    d = outline([p and ((680 - p[0]) * 1.17, p[1] - 714) for p in _EGRET])
    return svg_image(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {448 * 1.17:.0f} 203"><path fill="{color}" d="{d}"/></svg>', px)


def zh_bars(chars, color, px=400):
    """the four characters with thin upright lines between them"""
    f = font('Noto Sans SC', 700); need_glyphs(chars, f); ims = [text_image(ch, f, px, color) for ch in chars]; cell = int(px * 1.36); h = int(px * 1.02)
    S = Image.new('RGBA', (cell * 4 - int(px * 0.36), h), hex_rgb255(color) + (0,)); D = ImageDraw.Draw(S)
    for i, im in enumerate(ims):
        im = im.resize((int(px * 0.98), int(px * 0.98)), Image.LANCZOS) if min(im.size) > 0.8 * px else im
        S.paste(im, (int(i * cell + (px - im.size[0]) / 2), (h - im.size[1]) // 2), im)
        if i: x = int(i * cell - 0.18 * px); D.rectangle([x - px * 0.024, 0, x + px * 0.024, h], fill=hex_rgb255(color) + (255,))
    return S


def hex_rgb255(color): return tuple(int(round(v * 255)) for v in hex_rgb(color))


BRAND = dict(
    code='CXA', name='Xiamen Airlines', livery='white, blue fin with the white egret, three blues along the belly', since=None,
    colors=dict(white=(C['white'], 'approx'), blue=(C['blue'], 'measured on photo 178715519 (median of the fin #01659F, against the white of the body #016DAA), 176985182 (#165898) and 143669018 (#025E9E); set a little darker because the renderer lightens it'), deep=(C['deep'], 'measured on photo 143669018 (#0573AE to #0267A6 against the white above it) and 178715519 (#0F69A2 aft, #225A88 to #24609B forward)'), light=(C['light'], 'measured on photo 178715519 (#59A5C9 to #67C0EB against the white above it)'), navy=(C['navy'], 'approx (seen in shade)'), title=(C['title'], 'measured on photo 178715519')),
    refs=[photo(178715519, 'S5A-0043', 'CC BY 4.0', 2025, '737-800, starboard side'), photo(176985182, 'Bahnfrend', 'CC BY-SA 4.0', 2025, '737-800, starboard side'),
          photo(143669018, 'Windmemories', 'CC BY-SA 4.0', 2024, '737-800, port side'), photo(143669021, 'Windmemories', 'CC BY-SA 4.0', 2024, '737-800, port side')],
    evidence=dict(layout='measured on photo', titles='measured on photo', tail='measured on photo'),
    lettering='XIAMEN / AIR: Montserrat (OFL), width fitted; Chinese title: Noto Sans SC (OFL), nearest free face, with the thin lines between the characters; the egret: own outline',
    unknown=['the inboard side of the engines and winglets', 'the belly from below'],
    runtime=dict(top=C['white'], belly=C['deep'], tail=C['blue'], tail2='#FFFFFF', eng=C['white'], tip=C['white'], bellyLine=-0.35),
)

# boundaries on the side of the body (station / length, cabin eta), measured on the starboard photo
LIGHT = [(-0.01, -0.32), (0.034, -0.45), (0.078, -0.53), (0.122, -0.56), (0.166, -0.55), (0.209, -0.505), (0.253, -0.44), (0.297, -0.35), (0.341, -0.27), (0.384, -0.19), (0.42, -0.135), (0.459, -0.105), (0.50, -0.09)]
DEEP = [(0.06, -1.0), (0.087, -0.945), (0.122, -0.92), (0.166, -0.874), (0.209, -0.797), (0.253, -0.70), (0.297, -0.574), (0.341, -0.448), (0.384, -0.345), (0.437, -0.213), (0.472, -0.114), (0.524, -0.024), (0.559, 0.002), (0.612, 0.004), (0.664, -0.017), (0.708, -0.075), (0.77, -0.188), (0.805, -0.30), (0.835, -0.47), (0.86, -0.70)]
NAVY = [(0.10, -1.03), (0.166, -0.945), (0.209, -0.909), (0.253, -0.863), (0.297, -0.80), (0.341, -0.754), (0.384, -0.69), (0.48, -0.60), (0.55, -0.59), (0.595, -0.61), (0.647, -0.72), (0.695, -0.885), (0.73, -1.05)]


def paint(c):
    base(c, C['white'])
    fus = c.fuselage(); sn = c.s / c.L
    yl, yd, yn = c.curve(LIGHT, 'cabin'), c.curve(DEEP, 'cabin'), c.curve(NAVY, 'cabin'); lw = 0.07
    fwd = np.clip((0.50 - sn) / 0.004, 0, 1) * fus                                                                       # the light blue runs out over the wing
    c.below(yl, C['light'], where=fwd)
    aft = fus & (sn < 0.86)
    deep = c.aa(c.y - yd) * aft; T = np.array([0.1, 0.36, 0.5, 0.62, 0.85]); K = np.array([srgb_to_lin(np.array(hex_rgb(h))) for h in ('#0E3F78', '#08538F', '#0464A6', '#0462A2', '#07528C')])
    c.paint(deep, np.stack([np.interp(sn, T, K[:, k]) for k in range(3)], -1))
    c.band(yd, lw, C['white'], where=fus & (sn < 0.47) & (sn > 0.075))
    c.below(yn, C['navy'], where=fus & (sn > 0.10) & (sn < 0.73)); c.band(yn, lw * 0.8, '#C9CFD6', where=fus & (sn > 0.13) & (sn < 0.70))
    # lock-up from the nose aft on both sides: egret, the four characters, XIAMENAIR; characters and letters are never mirrored
    y = c.winY + 0.19 * c.H; S = lambda x: x * c.L
    h = 0.62; st = [(0.162, 0.212), (0.217, 0.298), (0.302, 0.4225)]
    w = S(st[0][1] - st[0][0]); eg = fit(c, egret('#0467AC'), 0.70, w); c.decal(eg, S(st[0][0]), y - 0.12, 0.70, width=w, mode='mirror', where=fus)
    for order, side in (('厦门航空', c.side <= 0), ('空航门厦', c.side > 0)):
        w = S(st[1][1] - st[1][0]); c.decal(fit(c, zh_bars(order, C['title']), h, w, ink=1.4), S(st[1][0]), y, h, width=w, mode='text', where=fus & side)
        w = S(st[2][1] - st[2][0]); a = 0.665 * w; g = 0.012 * w; p = side & (c.side <= 0); s0 = S(st[2][0])
        xi, ai = text_image('XIAMEN', font('Montserrat', 800), 420, C['title'], spacing=0.0), text_image('AIR', font('Montserrat', 500), 420, C['title'], spacing=0.02)
        first, second = (s0, s0 + a + g) if order[0] == '厦' else (s0 + w - a, s0)                                       # XIAMEN stands left of AIR on both sides
        c.decal(fit(c, xi, h, a), first, y, h * 0.93, width=a, mode='text', where=fus & side); c.decal(fit(c, ai, h, w - a - g, ink=1.4), second, y, h * 0.93, width=w - a - g, mode='text', where=fus & side)
    fin_all(c, C['blue']); c.gradient([(0.0, '#0262A2'), (0.5, '#015B98'), (1.0, '#01548D')], c.fv, where=c.finzone())
    c.poly([(-0.03, 0.22), (0.022, 0.22), (0.045, 1.02), (-0.03, 1.02)], '#D9DCDF', 'fin', where=c.fin_proper(0.01))        # bare leading edge
    c.fin_decal(fit(c, egret('#F6F7F7'), 1.2), 0.60, 0.335, 0.172)
    c.engines(C['white']); c.tips(C['white']); c.hstab('#DADCDE'); c.pylons('#E4E6E8'); c.gear_doors(C['deep'])
