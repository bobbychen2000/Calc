#!/usr/bin/env python3
"""The close-range skin of an airliner: joints, doors, windows, lettering, stains, as distance fields (docs/phase4/skin.md).

Usage: python3 tools/liveries/skin.py CES b77w [--check] [--preview DIR]      -> data/liveries/CES/b77w-skin.webp (lossless), data/liveries/CES/b77w-skin.js (its paints and places, read by js/live/skin.js)

A livery picture (bake.py) has 22 texels per metre on a 777: right from 100 m, soft from 15 m. This file adds what the eye wants when it comes near. It holds no colours but
distances to edges, so the shader (js/shaders/aircraft_real.js, 'skin') draws every edge sharp at any size. What is where comes from tools/liveries/skins/<CODE>_<model>.py.

The picture is 4096 x 2048, in charts that the shader finds from the position on the aircraft (no texture coordinates):
  fus   0..4095 x 0..1023     x = station, S_M metres over the width; y = angle from the crown to the keel, port in the upper half, starboard below
  wing  0..4095 x 1024..1535  x = distance from the plane of symmetry (Z0..Z1), upper face left, lower face right; y = part of the chord, 0 = leading edge
  deck  0..2815 x 1536..1919  titles, side view (station x height), port above, starboard below
  sign  2816..3327 x 1536..1951  the symbol of the fin
  eng   3328..4095 x 1536..1791  the cowls: x = station from the lip, y = angle from the top to the bottom (both halves alike)
  fin   3328..3711 x 1792..2047, stab 3712..4095 x 1792..2047   x = part of the chord, y = part of the span
  occ   0..1023 x 1920..2047  how much of the surroundings the body itself hides (fus layout, one half = both sides), 512 x 128 each: from above, from below
Channels of the charts:
  R  joints: 0.5 = none within D_R; below 0.5 a joint of two skins (0 = on it), above 0.5 a gap (1 = on it): |distance| = D_R (1 - |2 R - 1|)
  G  fus: cabin windows, others: a second material (wing: the grey protective coat; cowl: polished lip; fin and tailplane: bare leading edge). 0.5 = its edge, < 0.5 inside, +-D_G
  B  stains, 0 .. 1
  A  dark paint: door frames, small letters. 0.5 = its edge, < 0.5 inside, +-D_A
Channels of deck and sign: R, G, B = the first three paints of the livery (red, blue, grey for China Eastern), +-D_T.
"""
import argparse, importlib, io, json, math, os, sys
import numpy as np
from PIL import Image

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, 'brands'), os.path.join(HERE, 'skins')]
import common, sfom

W, H = 4096, 2048
S_M, Z0, Z1 = 75.0, 3.0, 33.0
D_R, D_G, D_GW, D_A, D_T = 0.10, 0.10, 0.20, 0.05, 0.04
DECK = dict(x=0, y=1536, w=2816, h=192, s0=4.2, k=110.0)             # k texels per metre; the lowest edge y0 comes from the layout
SIGN = dict(x=2816, y=1536, w=512, h=416, k=84.0)
ENG = dict(x=3328, y=1536, w=768, h=256, len=9.0)
FIN = dict(x=3328, y=1792, w=384, h=256); STAB = dict(x=3712, y=1792, w=384, h=256)
OCC = dict(x=0, y=1920, w=512, h=128)


class Chart:
    """a part of the picture with the place (a, b) of every texel in metres, so that distances are true"""
    def __init__(self, x, y, w, h):
        self.box = (x, y, w, h); self.seam = np.full((h, w), D_R, np.float32); self.gap = np.full((h, w), D_R, np.float32); self.g = np.full((h, w), 1.0, np.float32)
        self.a = np.full((h, w), 1.0, np.float32); self.dirt = np.zeros((h, w), np.float32); self.X, self.Y = np.meshgrid(np.arange(w) + 0.5, np.arange(h) + 0.5); self.tx = 0.018        # (tx: a texel in metres, about)

    def place(self, A, B): self.A, self.B = A.astype(np.float32), B.astype(np.float32); self.col = self.A[0] if np.ptp(self.A, 0).max() < 1e-6 else None; self.row = self.B[:, 0] if np.ptp(self.B, 1).max() < 1e-6 else None
    def snap(self, a, b):
        """the nearest middle of a texel: a line that runs along the texels has its true place in the picture only there"""
        f = lambda v, L: float(L[np.abs(L - v).argmin()]) if L is not None and L[0] - 0.1 < v < L[-1] + 0.1 else v; return f(a, self.col), f(b, self.row)

    def _near(self, a0, a1, b0, b1, m):
        if self.col is not None:                                         # (quick: a does not change down a column, and b grows down every column)
            i, j = np.searchsorted(self.col, (a0 - m, a1 + m)); j = min(j + 1, len(self.col)); i = max(i - 1, 0)
            if j <= i: return None
            r = np.flatnonzero((self.B[:, (i, j - 1)].max(1) > b0 - m) & (self.B[:, (i, j - 1)].min(1) < b1 + m)); return (slice(r[0], r[-1] + 1), slice(i, j)) if len(r) else None
        q = (self.A > a0 - m) & (self.A < a1 + m) & (self.B > b0 - m) & (self.B < b1 + m)
        if not q.any(): return None
        r = np.flatnonzero(q.any(1)); c = np.flatnonzero(q.any(0)); return slice(r[0], r[-1] + 1), slice(c[0], c[-1] + 1)

    def line(self, pts, gap=False, w=0.0):
        """a joint (or a gap) along the points [(a, b), ...]; w: half width that counts as 'on it'"""
        F = self.gap if gap else self.seam
        for (a0, b0), (a1, b1) in zip(pts[:-1], pts[1:]):
            ax = abs(a0 - a1) < 1e-6 and self.col is not None; bx = abs(b0 - b1) < 1e-6 and self.row is not None; extra = 0.0
            if ax: a0 = a1 = self.snap(a0, b0)[0]
            elif bx: b0 = b1 = self.snap(a0, b0)[1]
            else: extra = 0.45 * self.tx               # (a line across the texels: between two of them the picture never says 0; a little width closes the gaps)
            w_ = w; w = w + extra
            n = self._near(min(a0, a1), max(a0, a1), min(b0, b1), max(b0, b1), D_R + w)
            if n is None: w = w_; continue
            A, B = self.A[n] - a0, self.B[n] - b0; dx, dy = a1 - a0, b1 - b0; L = dx * dx + dy * dy
            t = np.clip((A * dx + B * dy) / L, 0, 1) if L > 0 else 0.0; F[n] = np.minimum(F[n], np.maximum(np.hypot(A - t * dx, B - t * dy) - w, 0)); w = w_

    def _rr(self, n, a, b, w, h, r, rot=0.0, corner=False):
        A, B = self.A[n] - a, self.B[n] - b
        if rot: c, s = math.cos(rot), math.sin(rot); A, B = c * A + s * B, -s * A + c * B
        qx, qy = np.abs(A) - w / 2 + r, np.abs(B) - h / 2 + r
        if corner: return (qx > 0) & (qy > 0)
        return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r

    def ring(self, a, b, w, h, r, gap=True, rot=0.0):
        """the outline of a door or a panel (a rounded rectangle)"""
        if not rot: (a0, b0), (a1, b1) = self.snap(a - w / 2, b - h / 2), self.snap(a + w / 2, b + h / 2); a, b, w, h = (a0 + a1) / 2, (b0 + b1) / 2, max(a1 - a0, 2 * r), max(b1 - b0, 2 * r)
        m = max(w, h) if rot else 0; n = self._near(a - w / 2 - m, a + w / 2 + m, b - h / 2 - m, b + h / 2 + m, D_R)
        if n is not None: F = self.gap if gap else self.seam; F[n] = np.minimum(F[n], np.maximum(np.abs(self._rr(n, a, b, w, h, r, rot)) - 0.45 * self.tx * (1 if self.col is None or self.row is None else self._rr(n, a, b, w, h, r, rot, corner=True)), 0))      # (round corners run across the texels, see line())

    def window(self, a, b, w, h, r):
        n = self._near(a - w / 2, a + w / 2, b - h / 2, b + h / 2, D_G)
        if n is not None: self.g[n] = np.minimum(self.g[n], np.clip(0.5 + self._rr(n, a, b, w, h, r) / (2 * D_G), 0, 1))

    def field(self, d, D=D_GW): self.g = np.minimum(self.g, np.clip(0.5 + d / (2 * D), 0, 1))

    def mark(self, a, b, w, h, r=0.0, frame=0.0, rot=0.0):
        """dark paint: a filled (rounded) rectangle, or its frame of the given width measured inwards"""
        m = max(w, h) if rot else 0; n = self._near(a - w / 2 - m, a + w / 2 + m, b - h / 2 - m, b + h / 2 + m, D_A)
        if n is None: return
        d = self._rr(n, a, b, w, h, r, rot)
        if frame: d = np.abs(d + frame / 2) - frame / 2
        self.a[n] = np.minimum(self.a[n], np.clip(0.5 + d / (2 * D_A), 0, 1))

    def stroke(self, pts, w):
        """dark paint along the points, w wide"""
        for (a0, b0), (a1, b1) in zip(pts[:-1], pts[1:]):
            n = self._near(min(a0, a1), max(a0, a1), min(b0, b1), max(b0, b1), D_A + w)
            if n is None: continue
            A, B = self.A[n] - a0, self.B[n] - b0; dx, dy = a1 - a0, b1 - b0; L = max(dx * dx + dy * dy, 1e-9); t = np.clip((A * dx + B * dy) / L, 0, 1)
            self.a[n] = np.minimum(self.a[n], np.clip(0.5 + (np.hypot(A - t * dx, B - t * dy) - w / 2) / (2 * D_A), 0, 1))

    def letters(self, rnd, a, b, w, h, rows, fill=0.7):
        """rows of tiny strokes the size of letters: small print that says nothing (nobody can read it on the photographs either)"""
        rh = h / rows
        for i in range(rows):
            x = a - w / 2 + rnd.uniform(0, 0.25) * w * (1 - fill); e = a + w / 2 - rnd.uniform(0, 0.5) * w * (1 - fill); y = b - h / 2 + (i + 0.5) * rh
            while x < e:
                l = rh * rnd.uniform(0.25, 0.5); self.mark(x + l / 2, y, l, rh * rnd.uniform(0.4, 0.62)); x += l + rh * (0.75 if rnd.random() < 0.16 else 0.2)

    def stain(self, f): self.dirt = np.maximum(self.dirt, np.clip(f, 0, 1).astype(np.float32))
    def add(self, f): self.dirt = np.clip(self.dirt + f, 0, 1).astype(np.float32)

    def rgba(self):
        s, g = 1 - self.seam / D_R, 1 - self.gap / D_R; R = np.where(g > 0, 0.5 + 0.5 * g, 0.5 - 0.5 * s); return np.stack([R, self.g, self.dirt, self.a], -1)


def noise(w, h, cx, cy, seed, octaves=4):
    """smooth noise 0..1 (mean 0.5), cells of cx x cy texels, finer octaves added"""
    from scipy.ndimage import zoom
    rnd = np.random.default_rng(seed); out = np.zeros((h, w), np.float32); amp = 1.0; tot = 0.0
    for o in range(octaves):
        nx, ny = max(2, int(w / cx * 2 ** o) + 3), max(2, int(h / cy * 2 ** o) + 3); z = rnd.random((ny, nx)).astype(np.float32); k = (h / (ny - 3) if ny > 3 else h, w / (nx - 3) if nx > 3 else w)
        y = np.arange(h) / k[0]; x = np.arange(w) / k[1]; from scipy.ndimage import map_coordinates
        out += amp * map_coordinates(z, np.meshgrid(y, x, indexing='ij'), order=3, mode='nearest'); tot += amp; amp *= 0.5
    return np.clip(out / tot, 0, 1)


def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def field_of(img, colour, w, h, S=8):
    """the distance field of the parts of a picture (RGBA) that have the colour: (h, w), 0.5 = the edge, < 0.5 inside; k: texels per metre is the caller's business (distance in texels)"""
    from scipy.ndimage import distance_transform_edt as edt
    im = img.resize((w * S, h * S), Image.LANCZOS); a = np.asarray(im).astype(np.float32); c = np.array([int(colour[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    q = (a[..., 3] > 127) & (np.abs(a[..., :3] - c).sum(-1) < 150); d = edt(~q) - edt(q); d = d.reshape(h, S, w, S).mean((1, 3)) / S; return d - 0.5 / S


class Deck:
    """titles and signs in the side view, one distance field per paint"""
    def __init__(self, box, k): self.w, self.h, self.k = box['w'], box['h'], k; self.f = np.ones((self.h, self.w, 4), np.float32)
    def put(self, img, x0, y0, w, h, paints):
        """picture `img` with its upper left corner at (x0, y0) texels, w x h texels; paints: {channel: '#rrggbb'}"""
        P = 6; W2, H2 = int(math.ceil(w)) + 2 * P, int(math.ceil(h)) + 2 * P; S = 8; fx, fy = x0 - math.floor(x0), y0 - math.floor(y0); big = Image.new('RGBA', (W2 * S, H2 * S), (0, 0, 0, 0))
        big.paste(img.resize((max(1, round(w * S)), max(1, round(h * S))), Image.LANCZOS), (round((P + fx) * S), round((P + fy) * S)))
        X, Y = int(math.floor(x0)) - P, int(math.floor(y0)) - P
        for ch, col in paints.items():
            d = field_of(big, col, W2, H2, S); v = np.clip(0.5 + d / self.k / (2 * D_T), 0, 1); y0_, y1_, x0_, x1_ = max(Y, 0), min(Y + H2, self.h), max(X, 0), min(X + W2, self.w)
            if y1_ > y0_ and x1_ > x0_: t = self.f[y0_:y1_, x0_:x1_, ch]; np.minimum(t, v[y0_ - Y:y1_ - Y, x0_ - X:x1_ - X], out=t)


def occlusion(model, P, env, axis_y, n_dir=96, res=700):
    """part of the upper and of the lower half of the surroundings that the aircraft itself hides from its fuselage, wheels left out: a depth picture from n_dir directions -> (2, OCC.h, OCC.w)"""
    I = model['idx']; Z = model['zone'][I[:, 0]]; T = P[I[~np.isin(Z, (3, 5, 6, 8))]]
    w, h = OCC['w'], OCC['h']; s = (np.arange(w) + 0.5) / w * S_M; th = (np.arange(h) + 0.5) / h * math.pi; S, TH = np.meshgrid(s, th)
    top, bot, hw = env.at(np.clip(S, 0.05, env.L - 0.3)); ax = np.vectorize(axis_y)(S); y0, hh = (top + bot) / 2, (top - bot) / 2; c_, s_ = np.cos(TH), np.sin(TH)
    # how far out the skin is in this direction from the axis: the outermost point of the model's body there (the wing-body fairing is not round), else the ellipse of the section
    e = (ax - y0) / hh; A2 = (c_ / hh) ** 2 + (s_ / hw) ** 2; B2 = e * c_ / hh; rad = (-B2 + np.sqrt(np.maximum(B2 * B2 - A2 * (e * e - 1), 0))) / A2; B = T[(np.abs(T[..., 2]).max(1) < 3.4) & (np.hypot(T[..., 1], T[..., 2]).max(1) < 4.5)]; far = np.zeros((h, w))
    n = 24; a, b = np.meshgrid(np.arange(n + 1) / n, np.arange(n + 1) / n); q = a + b <= 1 + 1e-9; a, b = a[q], b[q]; pt = B[:, None, 0] * (1 - a - b)[..., None] + B[:, None, 1] * a[..., None] + B[:, None, 2] * b[..., None]; pt = pt.reshape(-1, 3)
    pa = np.vectorize(axis_y)(np.round(-pt[:, 0], 2)); pr = np.hypot(pt[:, 1] - pa, pt[:, 2]); pt_ = np.arctan2(np.abs(pt[:, 2]), pt[:, 1] - pa); np.maximum.at(far, (np.clip((pt_ / math.pi * h).astype(int), 0, h - 1), np.clip((-pt[:, 0] / S_M * w).astype(int), 0, w - 1)), pr)
    from scipy.ndimage import gaussian_filter, median_filter, maximum_filter; far = median_filter(maximum_filter(far, (5, 5)), (5, 5)); rad = np.where((far > rad) & (S > 24) & (S < 47), np.minimum(far, rad * 1.42), rad)
    N = np.stack([0 * S, c_, s_], -1); Q = np.stack([-S, ax + rad * c_, rad * s_], -1); acc = np.zeros((2, h, w)); tot = np.zeros((2, h, w)); g = math.pi * (3 - math.sqrt(5)); c0 = np.array([-37.0, 1.0, 0.0]); R = 45.0
    for i in range(n_dir):
        y = 1 - 2 * (i + 0.5) / n_dir; r = math.sqrt(1 - y * y); d = np.array([r * math.cos(i * g), y, r * math.sin(i * g)]); u = np.cross(d, [0, 0, 1.0] if abs(d[2]) < 0.9 else [1.0, 0, 0]); u /= np.linalg.norm(u); v = np.cross(d, u)
        px = lambda p: ((p - c0) @ u / R * res / 2 + res / 2, (p - c0) @ v / R * res / 2 + res / 2, (p - c0) @ d); X, Y, D = px(T); zb = np.full((res, res), -1e9, np.float32)
        # (triangles as clouds of points about one pixel apart: enough for soft shade)
        e = np.maximum(np.hypot(X[:, 1] - X[:, 0], Y[:, 1] - Y[:, 0]), np.maximum(np.hypot(X[:, 2] - X[:, 0], Y[:, 2] - Y[:, 0]), np.hypot(X[:, 2] - X[:, 1], Y[:, 2] - Y[:, 1])))
        for lv in range(0, 9):
            k = 2 ** lv; q = (e > k / 2) & (e <= k) if lv else e <= 1
            if lv == 8: q = e > 128
            if not q.any(): continue
            a, b = np.meshgrid((np.arange(k + 1)) / k, (np.arange(k + 1)) / k); m = a + b <= 1 + 1e-9; a, b = a[m], b[m]; f = lambda V: V[q][:, :1] * (1 - a - b) + V[q][:, 1:2] * a + V[q][:, 2:] * b
            xi, yi = np.clip(f(X).astype(int), 0, res - 1).ravel(), np.clip(f(Y).astype(int), 0, res - 1).ravel(); np.maximum.at(zb, (yi, xi), f(D).astype(np.float32).ravel())
        wgt = np.maximum(N @ d, 0); j = 0 if y > 0 else 1; tot[j] += wgt
        x, y_, dq = px(Q + N * 0.15); acc[j] += wgt * (zb[np.clip(y_.astype(int), 0, res - 1), np.clip(x.astype(int), 0, res - 1)] > dq + 0.25)
    f = acc / np.maximum(tot, 1e-3); f = np.minimum(f, np.where(S > 57, 0.22, 0.72))      # (the root of the tailplane lies inside the body of the model: its deepest shade is an artefact)
    return np.stack([gaussian_filter(np.clip(median_filter(f[j], (7, 5)), 0, 0.9), (2.0, 2.0)) for j in (0, 1)])


def bake(code, key, preview=None):
    L = importlib.import_module(f'{code}_{key}'); app = common.app(); T = app['types'][L.TYPE]; m = sfom.load(os.path.join(common.MD, key + '.sfom'), textures=False); fit = T['fit']; k = 1 / fit['s']      # (k: model units per metre of the real aircraft)
    P = np.full((H, W, 4), 0.5, np.float32); P[..., 1] = 1; P[..., 2] = 0; P[..., 3] = 1; put = lambda c: P.__setitem__((slice(c.box[1], c.box[1] + c.box[3]), slice(c.box[0], c.box[0] + c.box[2])), c.rgba())
    M_ = common.apply_stretch(m['pos'], m['zone'], fit['stretch'] if fit['stretch'] else None); env = common.Envelope(M_, m['idx'], m['zone'], float(-M_[m['zone'] != 3][:, 0].min())); G = dict(k=k, T=T, L=L, env=env); C = {}
    for side in (0, 1):
        c = C['fus', side] = Chart(0, 512 * side, W, 512); s = c.X / W * S_M; th = c.Y / 512 * math.pi; c.place(s, th * L.R); c.th = th; c.s = s
    for face in (0, 1):
        c = C['wing', face] = Chart(2048 * face, 1024, 2048, 512); z = Z0 + c.X / 2048 * (Z1 - Z0); u = c.Y / 512; c.z, c.u = z, u; c.place(z, L.le(z) + u * (L.te(z) - L.le(z)))
    c = C['eng'] = Chart(ENG['x'], ENG['y'], ENG['w'], ENG['h']); c.s = c.X / ENG['w'] * ENG['len']; c.th = c.Y / ENG['h'] * math.pi; c.place(c.s, c.th * L.ENG_R)
    for n, B in (('fin', FIN), ('stab', STAB)): c = C[n] = Chart(B['x'], B['y'], B['w'], B['h']); c.u, c.v = c.X / B['w'], c.Y / B['h']; a, b = L.surface(n, c.u, c.v); c.place(a, b)
    L.draw(C, G)
    for c in C.values(): put(c)
    for side in (0, 1):
        d = Deck(DECK, DECK['k']); L.deck(d, side, G); P[DECK['y'] + side * DECK['h']:DECK['y'] + (side + 1) * DECK['h'], DECK['x']:DECK['x'] + DECK['w']] = d.f
    d = Deck(SIGN, SIGN['k']); L.sign(d, G); P[SIGN['y']:SIGN['y'] + SIGN['h'], SIGN['x']:SIGN['x'] + SIGN['w']] = d.f
    o = occlusion(m, M_, env, L.axis_y)
    for j in (0, 1): P[OCC['y']:OCC['y'] + OCC['h'], OCC['x'] + j * OCC['w']:OCC['x'] + (j + 1) * OCC['w'], :3] = o[j][..., None]; P[OCC['y']:OCC['y'] + OCC['h'], OCC['x'] + j * OCC['w']:OCC['x'] + (j + 1) * OCC['w'], 3] = 1
    A = np.clip(np.round(P * 255), 0, 255).astype(np.uint8)
    q = np.zeros((H, W), bool); q[:1536] = q[1536:, ENG['x']:] = True; A[..., 2] = np.where(q, A[..., 2] // 4 * 4, A[..., 2])      # (64 steps of stain are enough and save a third of the file)
    im = Image.fromarray(A, 'RGBA'); b = io.BytesIO(); im.save(b, 'WEBP', lossless=True, quality=100, method=6, exact=True)
    if preview: os.makedirs(preview, exist_ok=True); [Image.fromarray(A[..., i]).save(os.path.join(preview, f'{code}_{key}_{"RGBA"[i]}.png')) for i in range(4)]
    return b.getvalue(), L.data(G)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('code'); ap.add_argument('model'); ap.add_argument('--check', action='store_true'); ap.add_argument('--preview'); a = ap.parse_args()
    b, d = bake(a.code, a.model, a.preview); fn = os.path.join(common.LIV, a.code, a.model + '-skin'); j = f'// generated by tools/liveries/skin.py {a.code} {a.model}: do not edit\nexport const SKIN = {json.dumps(d, sort_keys=True)};\n'
    if a.check:
        ok = open(fn + '.webp', 'rb').read() == b and open(fn + '.js').read() == j; print('the same bytes' if ok else 'DIFFERENT from what this tool makes now'); sys.exit(0 if ok else 1)
    for e, v in (('.webp', b), ('.js', j.encode())):
        with open(fn + e + '.tmp', 'wb') as f: f.write(v)
        os.replace(fn + e + '.tmp', fn + e)
    print(fn + '.webp', len(b) // 1024, 'kB')
