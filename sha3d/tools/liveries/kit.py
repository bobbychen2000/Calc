# forked from sfo3d@e3218d6 tools/liveries/liveries.py (the shared helpers; the designs are in tools/liveries/brands/<CODE>.py, one file per airline)
"""What a livery is drawn with. A brand file (tools/liveries/brands/<CODE>.py) starts with `from kit import *` and defines BRAND and paint(c).
docs/phase4/liveries.md says how to add an airline.

Canvas coordinates (paint.py): s = metres aft of the nose, sn = s / L; y = metres up; 'cabin' eta = (y - cabin centre) / half height (-1 keel, 0 middle,
+1 crown); c.winY = centre line of the cabin windows; c.H = cabin height; c.doors = passenger door centres (m); fin: fu 0 leading .. 1 trailing edge,
fv 0 root .. 1 tip; c.type = the type key being painted ('a21n'), c.key = the model ('a321').
Sizes are fractions of c.H and c.L, so one paint function fits every type.

This file, paint.py and art.py are shared by every airline: an airline's own shapes belong in its brand file.
"""
import math
import numpy as np
from PIL import Image, ImageDraw
import art
from common import hex_rgb, srgb_to_lin
from fonts import font, need_glyphs
from paint import Canvas, spline, svg_image, text_image as _text_image, text_shaped as _text_shaped


def text_image(text, font_path, *a, **k):
    """paint.text_image, after checking that the font has every character (a missing one would be painted as an empty box)"""
    need_glyphs(text, font_path); return _text_image(text, font_path, *a, **k)


def text_shaped(text, font_path, *a, **k):
    need_glyphs(text, font_path); return _text_shaped(text, font_path, *a, **k)


# ------------------------------------------------------------------------------------------------ facts of a brand
EVIDENCE = ('measured on photo', 'official document', 'approx')      # how a colour is known; anything after it is free text


def photo(curid, by, licence, year, shows):
    """a reference photograph (looked at and measured, never copied): its Commons page id, the photographer, the licence, the year it was taken and
    what it shows ('A321, port side'). No file name and no registration. `python3 tools/liveries/refs.py cite <page id>` prints the line."""
    return dict(curid=int(curid), by=by, licence=licence, year=int(year), shows=shows)


def document(url, title, year=None):
    """an official document of the airline (a published brand page)"""
    return dict(url=url, title=title, year=year)


# ------------------------------------------------------------------------------------------------ fuselage, fin, titles
def base(c, color):
    c.paint(1.0, color)


def belly(c, pts, color, key='cabin', line=None, line_w=0.0):
    """colour below a smooth curve (control points (sn, eta)) on the body, optional line along the boundary"""
    y = c.curve(pts, key)
    c.below(y, color, where=c.fuselage())
    if line: c.band(y, line_w * c.H / 3.9, line, where=c.fuselage())
    return y


def fin_all(c, color, dorsal=True):
    c.paint((c.finzone() if dorsal else c.fin_proper()).astype(float), color)


def title_box(c, text_img, height, s0, yc, mode='text', where=None):
    c.decal(text_img, s0, yc, height, mode=mode, where=c.fuselage() if where is None else where)


def lockup(c, items, s0, where=None):
    """a title lock-up that keeps its reading order on both sides (photos: Delta widget + DELTA + CONNECTION, UNITED
    EXPRESS): items [(img, height (m), y centre (m), station offset from s0 (m) or None = right after the previous item
    + gap, gap (m))]; laid out on the port side from s0 aft, mirrored as a block on the starboard side. Returns the
    block's station range."""
    placed = []; x = s0
    for img, h, yc, off, gap in items:
        w = h * img.size[0] / img.size[1]
        st = s0 + off if off is not None else x + gap
        placed.append((img, h, yc, st, w)); x = max(x, st + w)
    b0 = min(p[3] for p in placed); b1 = max(p[3] + p[4] for p in placed)
    for img, h, yc, st, w in placed:
        c.decal(img, st, yc, h, where=c.fuselage() if where is None else where, block=(b0, b1))
    return b0, b1


def d1(c, k=0.0):
    """station of door 1 + k cabin heights"""
    return c.doors[0] + k * c.H


def title(c, text, fam, weight, color, h_frac, s0, dy=0.0, spacing=0.05, stretch=1.0, italic=False, shear=0.0, anchor='start', where=None):
    """title `h_frac` x cabin height tall (cap height box), starting at station s0 (m), centred dy x H above the windows"""
    img = text_image(text, font(fam, weight, italic), 420, color, spacing=spacing, stretch=stretch, italic_shear=shear)
    h = h_frac * c.H
    c.decal(img, s0, c.winY + dy * c.H, h, mode='text', where=c.fuselage() if where is None else where, s_anchor=anchor)
    return h * img.size[0] / img.size[1]


def title_span(c, text, fam, weight, color, h_frac, s0, s1, dy=0.0, spacing=0.05, where=None, italic=False, shear=0.0, eta=None):
    """a title h_frac x H tall, stretched to span stations [s0, s1] (m), centred dy x H above the window centre line (or at
    cabin eta `eta`: (y - cabin centre) / cabin half height, for the double-deck types)"""
    img = text_image(text, font(fam, weight, italic), 420, color, spacing=spacing, italic_shear=shear)
    h = h_frac * c.H; w = s1 - s0
    img = img.resize((max(1, int(img.size[1] * w / h)), img.size[1]))
    yc = c.winY + dy * c.H if eta is None else c.ycM + eta * c.hhM
    c.decal(img, s0, yc, h, mode='text', where=c.fuselage() if where is None else where)


def smallcaps_image(parts, fam, weight, px=420, color='#000000', spacing=0.04):
    """a wordmark in small caps: parts [(text, scale)], each run drawn on a common baseline (RGBA, sRGB)"""
    from PIL import Image, ImageDraw, ImageFont
    runs = [(t, ImageFont.truetype(font(fam, weight), int(px * k))) for t, k in parts]
    asc = max(f.getmetrics()[0] for _, f in runs); desc = max(f.getmetrics()[1] for _, f in runs)
    W = int(sum(f.getlength(t) + spacing * px * len(t) for t, f in runs) + 0.2 * px); H = asc + desc + 8
    im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im); x = 0.05 * px
    for t, f in runs:
        for ch in t:
            d.text((x, asc - f.getmetrics()[0] + 4), ch, font=f, fill=255); x += f.getlength(ch) + spacing * px
    bb = im.getbbox(); im = im.crop((bb[0] - 3, bb[1] - 3, bb[2] + 3, bb[3] + 3))
    out = Image.new('RGBA', im.size, tuple(int(v * 255) for v in __import__('common').hex_rgb(color)) + (0,)); out.putalpha(im)
    return out


def std(c, spec):
    base(c, spec.get('body', '#F7F8F8'))
    fus = c.fuselage()
    if spec.get('belly'):
        col, pts = spec['belly']; y = belly(c, pts, col)
        if spec.get('belly_line'): c.band(y, spec['belly_line'][1] * c.H, spec['belly_line'][0], where=fus)
    for col, pts, w in spec.get('cheat', []):
        c.band(c.curve(pts, 'cabin'), w * c.H, col, where=fus)
    for col, pts in spec.get('side_polys', []):
        c.poly(pts, col, 'cabin', where=fus)
    t = spec.get('title')
    if t:
        text, fam, wt, col, h = t[:5]; o = t[5] if len(t) > 5 else {}
        title(c, text, fam, wt, col, h, d1(c, o.get('k', 0.5)), dy=o.get('dy', 0.2), spacing=o.get('sp', 0.05), italic=o.get('it', False), stretch=o.get('st', 1.0))
    fin = c.finzone() if spec.get('dorsal', True) else c.fin_proper()
    if spec.get('tail'): fin_all(c, spec['tail'], dorsal=spec.get('dorsal', True))
    if spec.get('tail_grad') and c.fin is not None: c.gradient(spec['tail_grad'], c.fv, where=fin)
    if spec.get('aft') and c.fin is not None:
        col, k0, slope, ymin = spec['aft']
        sle0 = np.polyval(c.fin['le'], c.fin['yR'])
        aft = fus & (c.s > sle0 - k0 * c.H + (c.ycM + c.hhM - c.y) * slope) & (c.y > c.ycM + ymin * c.hhM)
        c.paint(aft.astype(float), col)
    for col, pts in spec.get('fin_polys', []):
        if c.fin is not None: c.poly(pts, col, 'fin', where=fin)
    if spec.get('fin_art') and c.fin is not None:
        img, fu, fv, h = spec['fin_art'][:4]; mode = spec['fin_art'][4] if len(spec['fin_art']) > 4 else 'mirror'   # 'text' for lettering
        c.fin_decal(img() if callable(img) else img, fu, fv, h, where=c.fin_proper(), mode=mode)
    if spec.get('extra'): spec['extra'](c)
    c.engines(spec.get('eng', '#F2F3F4'), lip=spec.get('lip', '#B9BDC2')); c.tips(spec.get('tips', spec.get('tail', '#DADCDE')))
    c.hstab(spec.get('hstab', '#DADCDE')); c.pylons(spec.get('pylon', '#E4E6E8'))


def svg_mark(body, vb='0 0 100 100'):
    return lambda n=1024: art.svg(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}">{body}</svg>', n)


def photo_fin(pts, le, te, root, tip):
    """points measured on a reference photo's fin crop (x, y in % of the crop, x from the leading edge side, y down) ->
    fin design coordinates (fu 0 LE .. 1 TE along the local chord, fv 0 root .. 1 tip): le / te = ((x, y), (x, y)) two
    points on the leading / trailing edge lines, root / tip = y of the fin root and tip in the crop"""
    (lx0, ly0), (lx1, ly1) = le; (tx0, ty0), (tx1, ty1) = te
    out = []
    for x, y in pts:
        xl = lx0 + (y - ly0) * (lx1 - lx0) / (ly1 - ly0); xt = tx0 + (y - ty0) * (tx1 - tx0) / (ty1 - ty0)
        out.append(((x - xl) / (xt - xl), (root - y) / (root - tip)))
    return out


def outline_title(text, fam, weight, color, px=420, ring=0.42, stretch=1.0, spacing=0.05):
    """letters drawn as a thick outline with an open (white) core, as Fiji Airways' FIJI (photo): ink where the distance to
    the letter edge is < ring x the half stroke width"""
    from scipy.ndimage import distance_transform_edt
    t = text_image(text, font(fam, weight), px, '#000000', spacing=spacing, stretch=stretch)
    a = np.asarray(t)[..., 3].astype(np.float32) / 255
    d = distance_transform_edt(a > 0.5)
    half = np.percentile(d[d > 0], 97)
    ink = np.clip((ring * half - d + 1.0), 0, 1) * a
    out = np.zeros(a.shape + (4,), np.uint8); out[..., :3] = (np.array(hex_rgb(color)) * 255).astype(np.uint8); out[..., 3] = (ink * 255).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


# ------------------------------------------------------------------------------------------------ Chinese titles
def zh_image(text, family='Noto Sans SC', weight=900, color='#000000', px=420, spacing=0.0, stretch=1.0, shear=0.0):
    """a Chinese title in a free font as an image. Calligraphic faces on Google Fonts (all OFL): 'Ma Shan Zheng' (kaishu, bold brush), 'Zhi Mang Xing'
    (running hand), 'Liu Jian Mao Cao' (cursive), 'Long Cang' (light hand). weight 400 for those four."""
    return text_image(text, font(family, weight), px, color, spacing=spacing, stretch=stretch, italic_shear=shear)


def put_title(c, img, h_frac, s0, dy=0.0, s1=None, where=None, anchor='start'):
    """a title image `h_frac` x cabin height tall, from station s0 (m, port side) on (or stretched to end at s1), centred dy x H above the window centre
    line. It reads left to right on BOTH sides and covers the same stations on both, so it is never mirrored. A lock-up of several titles: lockup()."""
    h = h_frac * c.H
    if s1 is not None: img = img.resize((max(1, int(img.size[1] * (s1 - s0) / h)), img.size[1]), Image.LANCZOS)
    c.decal(img, s0, c.winY + dy * c.H, h, mode='text', where=c.fuselage() if where is None else where, s_anchor=anchor)
    return h * img.size[0] / img.size[1]


def put_title_from_nose(c, chars, h_frac, s0, s1, dy=0.0):
    """for the few airlines whose characters run from the nose aft on both sides (on the starboard side they are read from right to left; the characters
    themselves are not mirrored). `chars`: function(text order) -> image, called with +1 (port) and -1 (starboard, reversed order). Only where a photo shows it."""
    c.per_side(lambda w: put_title(c, chars(1), h_frac, s0, dy, s1, where=c.fuselage() & w), lambda w: put_title(c, chars(-1), h_frac, s0, dy, s1, where=c.fuselage() & w))


def sfo_livery(code):
    """the design sfo3d has for a brand, as dict(paint=..., colors=..., refs=...): to bake an inherited scheme for one more type"""
    import importlib.util, os, sys
    import common
    d = os.path.join(common.SFO, 'tools', 'liveries')
    if d not in sys.path: sys.path.append(d)                    # (at the end: art, fonts and paint stay ours)
    if 'sfo_liveries' not in sys.modules:
        sp = importlib.util.spec_from_file_location('sfo_liveries', os.path.join(d, 'liveries.py')); m = importlib.util.module_from_spec(sp)
        sys.modules['sfo_liveries'] = m; sp.loader.exec_module(m)
    return sys.modules['sfo_liveries'].LIVERIES[code]
