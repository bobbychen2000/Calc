"""Tail art and symbols, re-drawn by us for the livery painter (tools/liveries/paint.py).

Nothing here is copied from an airline file: each mark is constructed geometrically (numpy on a supersampled grid, or an
SVG path we wrote, rasterised with cairosvg) to match the shape seen on the airline's official reference images, at the
level of detail visible on an aircraft at airport distances. Trademarks belong to their owners; the app renders them
as a non-commercial depiction (notice in the app's About box, docs/ATTRIBUTION_models.md).

Every function returns a PIL RGBA image (sRGB, transparent background).
"""
import math
import numpy as np
from PIL import Image, ImageDraw

from common import hex_rgb


def _rgba(mask_colors, H, W):
    """compose [(alpha (H, W) float, hex colour), ...] back to front into an RGBA image"""
    out = np.zeros((H, W, 4), np.float32)
    for a, c in mask_colors:
        a = np.clip(a, 0, 1)[..., None]
        col = np.concatenate([hex_rgb(c), [1.0]]).astype(np.float32)
        out = out * (1 - a) + col * a
    return Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


def _grid(n, ss=1):
    y, x = np.mgrid[0:n * ss, 0:n * ss].astype(np.float32)
    return (x + 0.5) / (n * ss) * 2 - 1, 1 - (y + 0.5) / (n * ss) * 2   # x right, y up in [-1, 1]


def _down(a, ss):
    if ss == 1: return a
    H, W = a.shape; return a.reshape(H // ss, ss, W // ss, ss).mean((1, 3))


def _aa(d, px):
    return np.clip(0.5 - d / px, 0, 1)


# ---------------------------------------------------------------------------------------------- United
# (the globe on the tail, both liveries: united_globe.py)
def united_title(px=320, color='#0F2C66'):
    """UNITED as on the 2010 "Globe" livery, wide sans-serif capitals with wide spaces, drawn from the letters' own places measured on
    N2639U (777-300ER, 24 May 2026, camera fitted on the doors; +-0.04 m): (from, to) along the fuselage in m from the front of the U;
    1.50 m tall along the skin; upright strokes 0.42 m (N 0.36), level ones 0.31 m. The middle arm of the E is hidden by the wing on the photograph [inf]"""
    at = dict(U=(0.0, 1.57), N=(2.31, 3.87), I=(4.81, 5.23), T=(6.00, 7.47), E=(8.14, 9.47), D=(10.35, 11.95))
    W, H = 11.95, 1.50; ss = 2; k = px * ss; im = Image.new('L', (int(W * k), int(H * k)), 0); d = ImageDraw.Draw(im); v, h = 0.42, 0.31
    R = lambda x0, y0, x1, y1, f=255: d.rectangle([x0 * k, y0 * k, x1 * k - 1, y1 * k - 1], fill=f)
    P = lambda pts, f=255: d.polygon([(x * k, y * k) for x, y in pts], fill=f)
    a, b = at['U']; r = (b - a) / 2; q = 0.70                                            # (elliptic bottom)
    R(a, 0, b, H - q + .01); d.pieslice([a * k, (H - 2 * q) * k, b * k - 1, H * k - 1], 0, 180, fill=255); R(a + v, 0, b - v, H - q + .01, 0); d.pieslice([(a + v) * k, (H - 2 * q + h) * k, (b - v) * k, (H - h) * k], 0, 180, fill=0)
    a, b = at['N']; n = 0.36; R(a, 0, a + n, H); R(b - n, 0, b, H); P([(a, 0), (a + 0.44, 0), (b, H), (b - 0.44, H)])
    a, b = at['I']; R(a, 0, b, H)
    a, b = at['T']; m = (a + b) / 2; R(a, 0, b, h); R(m - v / 2, 0, m + v / 2, H)
    a, b = at['E']; R(a, 0, a + v, H); R(a, 0, b, h); R(a, H - h, b, H); R(a, (H - h) / 2, b - 0.08, (H + h) / 2)
    a, b = at['D']; w = b - a; R(a, 0, a + v, H); rx = min(0.80, w - v); R(a, 0, b - rx + .01, H); d.pieslice([(b - 2 * rx) * k, 0, b * k - 1, H * k - 1], -90, 90, fill=255); R(a + v, h, b - rx + .01, H - h, 0); d.pieslice([(b - 2 * rx + v) * k, h * k, (b - v) * k, (H - h) * k], -90, 90, fill=0); R(a, 0, a + v, H)
    A = np.asarray(im).astype(np.float32) / 255; A = _down(A[:A.shape[0] // ss * ss, :A.shape[1] // ss * ss], ss)
    return _rgba([(A, color)], *A.shape)


DREAM_H = 0.65 / 3.48      # height of the mark / its length


def dreamliner(px=300, color='#4A4C50'):
    """the 787's name mark: light wide capitals, a crescent between DREAM and LINER; places in m measured on N22995 (letters 0.29 m tall)"""
    from fonts import font
    from paint import text_image
    im = Image.new('RGBA', (int(3.48 * px), int(0.65 * px)))
    for t, a, b in (('DREAM', 0.0, 1.75), ('LINER', 2.13, 3.48)): im.alpha_composite(text_image(t, font('Montserrat', 400), 400, color, spacing=0.10, pad=0).resize((int((b - a) * px), int(0.29 * px)), Image.LANCZOS), (int(a * px), int(0.18 * px)))
    H, W = im.size[1], im.size[0]; y, x = np.mgrid[0:H, 0:W].astype(np.float32) / px; tip, half = 1.65, 0.325      # crescent between two arcs through the same tips
    arc = lambda depth: (lambda r: np.hypot(x - (tip + depth - r), y - half) - r)((half ** 2 + depth ** 2) / (2 * depth))
    im.alpha_composite(_rgba([(_aa(np.maximum(arc(0.38), -arc(0.26)), 1 / px), color)], H, W)); return im


def star_alliance(n=256, color='#3A3D42'):
    """the Star Alliance mark at the size it has on a fuselage: five pointed pieces round an empty star"""
    x, y = _grid(n, 4); a = np.zeros_like(x)
    for i in range(5):
        t = np.radians(90 + 72 * i); u = x * np.cos(t) + y * np.sin(t); w = -x * np.sin(t) + y * np.cos(t)
        a = np.maximum(a, ((u > 0.30) & (np.abs(w) < (1 - u) * 0.50) & (np.abs(w) < (u - 0.18) * 0.95)).astype(np.float32))
    a = _down(a, 4); return _rgba([(a, color)], n, n)


def us_flag(n=512):
    """flag of the United States, 19 : 10, canton at the left"""
    h = n * 10 // 19 // 13 * 13; w = h * 19 // 10; im = Image.new('RGBA', (w, h), '#FFFFFF'); d = ImageDraw.Draw(im); s = h // 13
    for i in range(0, 13, 2): d.rectangle([0, i * s, w, (i + 1) * s - 1], fill='#B22234')
    cw = int(w * 0.4); d.rectangle([0, 0, cw, 7 * s - 1], fill='#3C3B6E'); r = h * 0.022
    for i in range(5):
        for j in range(6): cx, cy = cw * (j + .5) / 6, 7 * s * (i + .5) / 5; d.ellipse([cx - r, cy - r, cx + r, cy + r], fill='#FFFFFF')
    return im


# ---------------------------------------------------------------------------------------------- generic helpers
def svg(path_svg, n=1024):
    import cairosvg, io
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=path_svg.encode(), output_height=n))).convert('RGBA')


def circle(n=512, color='#FFFFFF', ring=None, ring_w=0.08):
    x, y = _grid(n); px = 2.0 / n; r = np.hypot(x, y)
    layers = [(_aa(r - 1, px), ring or color)]
    if ring: layers.append((_aa(r - 1 + ring_w, px), color))
    return _rgba(layers, n, n)


def maple_leaf(n=1024, color='#F01428', bg=None, bg_shape='circle', margin=0.1):
    """11-point maple leaf as on the flag of Canada (construction after the Canadian flag specification, 1964/65:
    the leaf is a public symbol; this is our own polygon approximation)."""
    # half outline (right side) of the flag leaf, in a unit box: x 0..1 (centre 0), y -1..1 (stem at bottom)
    pts = [(0.0, 1.0), (0.13, 0.72), (0.27, 0.80), (0.21, 0.35), (0.40, 0.55), (0.46, 0.42), (0.66, 0.46),
           (0.60, 0.25), (0.68, 0.20), (0.40, -0.02), (0.46, -0.16), (0.04, -0.10), (0.05, -0.56), (0.0, -0.56)]
    poly = [(x, y) for x, y in pts] + [(-x, y) for x, y in reversed(pts[:-1])]
    S = 4 * n; im = Image.new('L', (S, S), 0); d = ImageDraw.Draw(im)
    sc = (1 - margin) * S / 2
    d.polygon([(S / 2 + x * sc, S / 2 - y * sc * 0.97 + 0.05 * sc) for x, y in poly], fill=255)
    a = np.asarray(im.resize((n, n), Image.LANCZOS)).astype(np.float32) / 255
    layers = []
    if bg:
        x, y = _grid(n); px = 2.0 / n
        layers.append((_aa(np.hypot(x, y) - 1, px) if bg_shape == 'circle' else np.ones_like(x), bg))
    layers.append((a, color))
    return _rgba(layers, n, n)


def poly_image(polys, n=1024, aspect=1.0):
    """[(points in [0,1]^2 (x right, y down), hex), ...] -> RGBA image of width n*aspect, height n (4x supersampled)"""
    W = int(n * aspect); ss = 4
    out = np.zeros((n, W, 4), np.float32)
    for pts, c in polys:
        im = Image.new('L', (W * ss, n * ss), 0)
        ImageDraw.Draw(im).polygon([(x * W * ss, y * n * ss) for x, y in pts], fill=255)
        a = np.asarray(im.resize((W, n), Image.LANCZOS)).astype(np.float32)[..., None] / 255
        col = np.concatenate([hex_rgb(c), [1.0]]).astype(np.float32)
        out = out * (1 - a) + col * a
    return Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
