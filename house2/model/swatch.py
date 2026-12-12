"""Material swatches cut from the reference photographs: a small clean patch of a real surface, straightened to
true scale on its plane, evened out (the photograph's light gradient divided away), made to tile, and given the
mean colour the material should have under the viewer's light.  The viewer lays them over the model with the
model's own UVs (metres), so they repeat without gaps and take the scene's light and shadows.

    make(cams, parts) -> {material: {image, size: [u metres, v metres]}}   (files written into out/, never committed)

House 2: every patch is named by a pixel of a registered photograph (SWATCHES).  The pixel's ray is cast into the
built model (Scene), which gives the surface's plane; the rectangle is laid in that plane along the kit's UV axes
(u horizontal, v up / up-slope; on the ground u = world X), so the rectified patch is at true scale and the right way
round for the model's metre UVs.  A photograph that is not registered can still give a patch from four hand-picked
corners of a flat rectangle of known size (`quad`: the fireplace's stone).  The patch is evened out (delight), made to
tile by a minimum-error cut through the overlap of its two ends (the period is searched so that courses meet), and
given its material's mean albedo (ALBEDO values tuned by rendering through the source cameras under the viewer's
light).  The terrace flagstone lies at 45 deg to the terrain's world-axis UVs: its square tile is re-sampled into the
world-aligned tile of sqrt(2) times its side, which the same pattern fills periodically (`diag`).
Albedos: measured against the viewer's light (sun el 50) through the registered cameras -- the flagstone (0.50)
matches p21 / p01 (photo / render 1.0), p22 0.8, p26 1.2; the ground materials by their ratio to the flagstone in the
same image (the spring video's top-down frames, the aerial -- exposed ~1.45x brighter than the viewer's light and in
winter: its lawn and chips are not the spring photographs' colours, which win), the walls / siding / lawn by boxes in
the front photographs.  Dark saturated colours come out more saturated than their albedo (the viewer's tone curve: a
linear 0.03 renders ~0.01), so the greens' blue is set by rendering, not by the photo's ratio.
The looks draw the near detail and take the patch's mean (house2.js swatchFade), so a patch's job is its tone
everywhere and its pattern beyond 10-25 m: no object that marks the tile's period (a rust slab, a weed, a shadow), the
slow variation of a real field where the material has one (macro), whole pieces where it is made of pieces (the
shingles' course grid, the flagstone's and the stone's columns).
"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PPM = 96                                             # texels per metre of the swatches


class Scene:
    """The built model's solid surfaces (no plants) for ray casts: which surface, plane and material a pixel shows."""

    def __init__(self, parts):
        T, N, M = [], [], []
        self.mats, self.parts = [], []
        for p in parts:
            if p.name.startswith('plant'):
                continue
            for m in p.geo.meshes():
                if not len(m.F):
                    continue
                V = np.asarray(m.V, float)
                tri = V[np.asarray(m.F, int)]
                T.append(tri)
                M.append(np.full(len(tri), len(self.mats)))
                self.mats.append(m.mat)
                self.parts.append(p.name)
        self.T = np.vstack(T)
        self.M = np.concatenate(M)
        self.e1, self.e2 = self.T[:, 1] - self.T[:, 0], self.T[:, 2] - self.T[:, 0]

    @classmethod
    def cached(cls):
        """For the scratch tools: build the zones once per process."""
        import importlib
        parts = []
        for z in ('ground', 'pool', 'yard', 'house', 'roof_details'):
            parts += importlib.import_module('model.zones.' + z).build()
        return cls(parts)

    def ray(self, C, d):
        """First hit of the ray C + t d: dict(p, n (toward the ray's origin), mat, part, t) or None."""
        C, d = np.asarray(C, float), np.asarray(d, float)
        h = np.cross(d, self.e2)
        a = (self.e1 * h).sum(1)
        ok = np.abs(a) > 1e-12
        f = 1.0 / np.where(ok, a, 1.0)
        s = C - self.T[:, 0]
        u = f * (s * h).sum(1)
        q = np.cross(s, self.e1)
        v = f * (q @ d)
        t = f * (self.e2 * q).sum(1)
        ok &= (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-6)
        if not ok.any():
            return None
        i = np.flatnonzero(ok)[np.argmin(t[ok])]
        n = np.cross(self.e1[i], self.e2[i])
        n /= np.linalg.norm(n)
        if n @ d > 0:
            n = -n
        return dict(p=C + t[i] * d, n=n, mat=self.mats[self.M[i]], part=self.parts[self.M[i]], t=float(t[i]))

    def cast(self, cam, uv):
        sys.path.insert(0, os.path.join(HERE, 'tools'))
        import cams as CAMS
        d = np.asarray(CAMS.ray(cam, [uv])[1], float).reshape(-1, 3)[0]
        return self.ray(cam['C'], d)


def rect_axes(hit, w_m, h_m, rot=0.0):
    """The rectangle w_m x h_m centred on a hit, in its surface's plane: (origin, eu, ev).  eu is horizontal and ev
    up / up-slope as the kit's UVs run (on level ground: eu = world X); rot (deg) turns both in the plane."""
    n = np.asarray(hit['n'], float)
    if abs(n[2]) > 0.985:                      # ground: UVs are world x, y
        n = np.array([0.0, 0.0, 1.0])
        eu = np.array([1.0, 0.0, 0.0])
    else:
        eu = np.cross([0.0, 0.0, 1.0], n)
        eu /= np.linalg.norm(eu)
    ev = np.cross(n, eu)
    a = np.radians(rot)
    eu, ev = np.cos(a) * eu + np.sin(a) * ev, -np.sin(a) * eu + np.cos(a) * ev
    return np.asarray(hit['p'], float) - eu * w_m / 2 - ev * h_m / 2, eu, ev


def rectify(src, cam, origin, eu, ev, w_m, h_m, ppm=PPM):
    """Sample the photograph on the world rectangle origin + u eu + v ev (u in [0, w_m], v in [0, h_m]).
    Row 0 of the result is v = h_m (so that v runs up the image, as texture coordinates do)."""
    import cv2
    sys.path.insert(0, os.path.join(HERE, 'tools'))
    import cams as CAMS
    W, H = int(round(w_m * ppm)), int(round(h_m * ppm))
    u, v = np.meshgrid((np.arange(W) + 0.5) / ppm, h_m - (np.arange(H) + 0.5) / ppm)
    P = np.asarray(origin, float) + u[..., None] * np.asarray(eu, float) + v[..., None] * np.asarray(ev, float)
    uv = CAMS.project(cam, P.reshape(-1, 3)).reshape(H, W, 2).astype(np.float32)
    return cv2.remap(src, uv[..., 0], uv[..., 1], cv2.INTER_CUBIC).astype(float)


def delight(a, sigma_px):
    """Divide the slow light gradient away (shade toward one side, a soft shadow), keep the pattern."""
    import cv2
    low = cv2.GaussianBlur(a, (0, 0), sigma_px, borderType=cv2.BORDER_REFLECT)
    return a / np.maximum(low, 1.0) * a.reshape(-1, 3).mean(0)


def _seam(A, B):
    """A and B cover the same strip (h, ov, 3): the minimum-error top-to-bottom path through it (image quilting);
    returns a mask (h, ov) that is 1 where A is kept (left of the path).  The path starts and ends mid-strip, so a
    tile wrapped the other way afterwards still meets itself."""
    e = ((A - B) ** 2).sum(-1)
    h, ov = e.shape
    big = e.max() * h + 1.0
    e = e.copy()
    lock = np.ones(ov, bool)
    lock[ov // 2] = False
    e[0, lock] += big
    e[-1, lock] += big
    c = e.copy()
    for y in range(1, h):
        p = c[y - 1]
        c[y] += np.minimum(p, np.minimum(np.r_[p[1:], np.inf], np.r_[np.inf, p[:-1]]))
    path = np.zeros(h, int)
    path[-1] = int(np.argmin(c[-1]))
    for y in range(h - 2, -1, -1):
        x = path[y + 1]
        lo, hi = max(0, x - 1), min(ov, x + 2)
        path[y] = lo + int(np.argmin(c[y, lo:hi]))
    m = (np.arange(ov)[None, :] < path[:, None]).astype(float)
    import cv2
    return cv2.GaussianBlur(m, (0, 0), 1.2, borderType=cv2.BORDER_REPLICATE)


def join(A, B, ov):
    """A | B side by side, A's last ov columns and B's first ov columns sharing a strip cut along its best seam."""
    m = _seam(A[:, -ov:], B[:, :ov])[..., None]
    return np.concatenate([A[:, :-ov], A[:, -ov:] * m + B[:, :ov] * (1 - m), B[:, ov:]], 1)


def wrap(a, ov_min, ov_max, period=None):
    """A horizontally periodic tile cut from a: the period P (W - ov_max .. W - ov_min) is the shift at which the
    patch best continues itself (courses and joints meet), the two ends are cut along the best seam of the overlap."""
    W = a.shape[1]
    if period is None:
        g = a.mean(-1)
        g = g - g.mean()
        best = None
        for P in range(W - ov_max, W - ov_min + 1):
            d = ((g[:, P:] - g[:, :W - P]) ** 2).mean()
            if best is None or d < best[0]:
                best = (d, P)
        period = best[1]
    P = period
    ov = W - P
    J = join(a, a, ov)                    # period P from column ov on
    s = min(max(ov, W // 2), J.shape[1] - P)
    return J[:, s:s + P]


def vjoin(A, B, ov):
    """A above B, sharing ov rows cut along their best seam."""
    T = (1, 0, 2)
    return np.transpose(join(np.transpose(A, T), np.transpose(B, T), ov), T)


def _cut(e):
    """The minimum-error top-to-bottom path through an error strip e (h, ov): a soft mask, 1 left of the path."""
    h, ov = e.shape
    c = e.copy()
    for y in range(1, h):
        p = c[y - 1]
        c[y] += np.minimum(p, np.minimum(np.r_[p[1:], np.inf], np.r_[np.inf, p[:-1]]))
    path = np.zeros(h, int)
    path[-1] = int(np.argmin(c[-1]))
    for y in range(h - 2, -1, -1):
        x = path[y + 1]
        lo, hi = max(0, x - 1), min(ov, x + 2)
        path[y] = lo + int(np.argmin(c[y, lo:hi]))
    return (np.arange(ov)[None, :] < path[:, None]).astype(float)


def quilt(src, W, H, B, ov, seed=1, aug=False, cands=1500, best=6, rows=None):
    """Image quilting (Efros & Freeman): a W x H texture laid from B x B blocks of the source(s), each block chosen at
    random among the `best` that continue their neighbours (overlap ov) and cut in along the minimum-error seam.  A
    larger texture than the photo gives: the tile's period grows, so a distinct stone or leaf no longer marks a lattice.
    src: one array or a list; aug: also the sources turned 90 / 180 / 270 deg and mirrored (patterns without a grain).
    rows = (P, n, k): coursed material (shingles): blocks n courses of P px high, overlapping k courses, taken from the
    sources only at whole courses (the sources' course lines stand at the same phase: course_align)."""
    import cv2
    rng = np.random.default_rng(seed)
    S = list(src) if isinstance(src, (list, tuple)) else [src]
    if aug:
        S = [np.rot90(a, k) for a in S for k in range(4)] + [np.rot90(a[:, ::-1], k) for a in S for k in range(4)]
    Bh, ovh = (rows[0] * rows[1], rows[0] * rows[2]) if rows else (B, ov)
    S = [np.ascontiguousarray(a, np.float32) for a in S if a.shape[0] >= Bh + (0 if rows else 1) and a.shape[1] > B]
    step, steph = B - ov, Bh - ovh
    nx, ny = int(np.ceil((W - ov) / step)), int(np.ceil((H - ovh) / steph))
    out = np.zeros((ny * steph + ovh, nx * step + ov, 3), np.float32)
    for by in range(ny):
        for bx in range(nx):
            y0, x0 = by * steph, bx * step
            si = rng.integers(len(S), size=cands)
            err = np.zeros(cands)
            blocks = []
            for j in range(cands):
                a = S[si[j]]
                if rows:
                    yy = rows[0] * rng.integers((a.shape[0] - Bh) // rows[0] + 1)
                else:
                    yy = rng.integers(a.shape[0] - Bh)
                xx = rng.integers(a.shape[1] - B)
                blk = a[yy:yy + Bh, xx:xx + B]
                if bx:
                    err[j] += ((blk[:, :ov] - out[y0:y0 + Bh, x0:x0 + ov]) ** 2).sum()
                if by:
                    err[j] += ((blk[:ovh, :] - out[y0:y0 + ovh, x0:x0 + B]) ** 2).sum()
                blocks.append(blk)
            blk = blocks[int(rng.choice(np.argsort(err)[:best]))]
            m = np.ones((Bh, B))
            if bx:
                m[:, :ov] = np.minimum(m[:, :ov], 1 - _cut(((blk[:, :ov] - out[y0:y0 + Bh, x0:x0 + ov]) ** 2).sum(-1)))
            if by:
                m[:ovh, :] = np.minimum(m[:ovh, :], (1 - _cut(((blk[:ovh, :] - out[y0:y0 + ovh, x0:x0 + B]) ** 2).sum(-1).T)).T)
            if bx or by:
                m = cv2.GaussianBlur(m, (0, 0), 1.0)
            out[y0:y0 + Bh, x0:x0 + B] = blk * m[..., None] + out[y0:y0 + Bh, x0:x0 + B] * (1 - m[..., None])
    return out[:H, :W].astype(float)


def course_align(a, P, tol=0.25):
    """A coursed patch (shingles) brought onto the course grid: its own course height is measured (the peak of the row
    profile's autocorrelation within +-tol of P px) and the patch scaled so that a course is exactly P px, then cut at
    the top so that the dark course lines stand at rows = P // 2 (mod P) -- a row of blocks then starts and ends
    mid-shingle.  Returns (patch, measured course px, the peak's correlation)."""
    import cv2
    g = a.mean(-1).mean(1)
    g = g - cv2.GaussianBlur(g.reshape(-1, 1), (0, 0), 2.0 * P).ravel()
    n = len(g)
    lags = np.arange(P * (1 - tol), P * (1 + tol) + 1e-6, 0.05)
    c = np.zeros(len(lags))
    for i, p in enumerate(lags):
        x = np.arange(n - int(np.ceil(p)) - 1)
        s = np.interp(x + p, np.arange(n), g)
        c[i] = (g[x] * s).sum() / max(1e-9, np.sqrt((g[x] ** 2).sum() * (s ** 2).sum()))
    peaks = [i for i in range(1, len(c) - 1) if c[i] > c[i - 1] and c[i] >= c[i + 1]]      # not the range's ends: the
    i = max(peaks, key=lambda j: c[j]) if peaks else None                                    # profile is smooth at short lags
    pm, cc = (float(lags[i]), float(c[i])) if i is not None else (float(P), 0.0)
    k = P / pm
    a = cv2.resize(np.ascontiguousarray(a, np.float32), (int(round(a.shape[1] * k)), int(round(a.shape[0] * k))),
                   interpolation=cv2.INTER_CUBIC).astype(float)
    g = a.mean(-1).mean(1)
    ph = int(np.argmin([g[f::P].mean() for f in range(P)]))
    top = (ph - P // 2) % P
    a = a[top:]
    return a[:(a.shape[0] // P) * P], pm, cc


def diag_tile(t):
    """A square tile (period P both ways) whose pattern lies at 45 deg -> the world-aligned tile of side P sqrt(2)."""
    import cv2
    P = t.shape[0]
    N = int(round(P * np.sqrt(2)))
    k = P * np.sqrt(2) / N
    x, y = np.meshgrid((np.arange(N) + 0.5) * k, (N - np.arange(N) - 0.5) * k)
    c = np.sqrt(0.5)
    u, v = (x * c + y * c) % P, (-x * c + y * c) % P
    pad = cv2.copyMakeBorder(t.astype(np.float32), 1, 1, 1, 1, cv2.BORDER_WRAP)
    return cv2.remap(pad, (u + 0.5).astype(np.float32), (P - v + 0.5).astype(np.float32), cv2.INTER_LINEAR).astype(float)


def finish(a, mean_linear, contrast=1.0, sat=1.0, clip=None, chroma=None):
    """Give the patch the wanted mean colour (linear albedo), keeping its pattern (contrast: its strength, sat: the
    strength of its colour differences alone; clip (lo, hi): the brightness relative to the mean is bent softly into
    that range -- glints, pale lichen, deep joints; chroma: the colour differences (relative to the mean colour) bent
    softly under that size, so one vivid stone does not mark the tile's period); returns 8-bit sRGB."""
    lin = (np.clip(a, 0, 255) / 255.0) ** 2.2
    m = lin.reshape(-1, 3).mean(0)
    if clip:
        L = np.maximum((lin / m).mean(-1, keepdims=True), 1e-4)
        lo, hi = clip
        g = np.log(L)
        Lc = np.exp(np.where(g > 0, np.log(hi) * np.tanh(g / np.log(hi)), np.log(lo) * np.tanh(g / np.log(lo))))
        lin = lin * Lc / L
        m = lin.reshape(-1, 3).mean(0)
    if sat != 1.0:
        r = lin / m
        g = r.mean(-1, keepdims=True)
        lin = np.maximum(g + sat * (r - g), 0.02) * m
    if chroma:
        r = lin / m
        g = r.mean(-1, keepdims=True)
        c = r / np.maximum(g, 1e-4) - 1
        n = np.maximum(np.sqrt((c ** 2).sum(-1, keepdims=True)), 1e-6)
        c = c * chroma * np.tanh(n / chroma) / n
        lin = np.maximum(g * (1 + c), 0.002) * m
        lin = lin / lin.reshape(-1, 3).mean(0) * m
    lin = np.asarray(mean_linear, float) * (1 + contrast * (lin / m - 1))
    return (np.clip(lin, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)


def quad_rectify(src, quad, w_m, h_m, ppm):
    """A flat rectangle w_m x h_m seen in an unregistered photograph: its corners (TL, TR, BR, BL pixels) -> patch."""
    import cv2
    W, H = int(round(w_m * ppm)), int(round(h_m * ppm))
    M = cv2.getPerspectiveTransform(np.float32(quad), np.float32([[0, 0], [W, 0], [W, H], [0, H]]))
    return cv2.warpPerspective(src, M, (W, H), flags=cv2.INTER_CUBIC).astype(float)


# the terrace flagstone's fields: level rectangles in the pool's frame (rot 45.84 deg about +Z; metres; u across the
# pool, v along it).  Crisp: p22's near band west of the pool, p26's band beyond the pool's north end and its strip
# east of the pool; softer (the camera stands 8 - 12 m off): p21's west terrace south of p22's band and the band
# south of the pool
FLAG22 = dict(z=0.0, rot=45.84, u=(-5.75, -3.45), v=(-2.8, 1.3))
FLAG26N = dict(z=0.0, rot=45.84, u=(-2.2, 3.4), v=(6.6, 8.0))
FLAG26E = dict(z=0.0, rot=45.84, u=(3.45, 5.2), v=(1.7, 6.4))
FLAG21S = dict(z=0.0, rot=45.84, u=(-7.0, -2.3), v=(-8.7, -6.7))
# p24 (close-up of the fire terrace, open shade): the fireplace body's side face from the shoulder line (2.45 m)
# down to ~0.27 m (TL, TR, BR, BL pixels), the seat wall's front face under its cap down to the paving, the cap's top
CAP_TOP = [(1720, 1270), (1930, 1272), (1930, 1338), (1720, 1300)]      # the seat wall's cap top, behind its front edge
FP_SIDE = [(1782, 420), (2235, 438), (2235, 1168), (1782, 1150)]
SEAT = [(1361, 1239), (1974, 1386), (1974, 1611), (1361, 1367)]
# the grey split-face block: p24's wall behind the fire terrace (open shade), p23's wall west of the lawn (overcast;
# its cap line and its foot meet on the horizon far to the right: the quad follows them)
BLOCK24 = [(0, 748), (245, 748), (245, 875), (0, 875)]
BLOCK23 = [(262, 845.4), (462, 833.2), (462, 977.9), (262, 997.1)]
# the cedar shingles (TL, TR, BR, BL pixels of upright wall rectangles: A, D, the porch wall and p21's laid out
# through the fitted cameras on the model's walls and then frozen here, so a moved wall does not move the patch;
# B, C picked in the photo, where that recessed wall's courses run level; the sizes are those at which a course
# comes out 0.140 m, the looks' drawn exposure): the hero's upper storey left of the big window (A), either side
# of the downspout under the eave's shade (B, C), the diagonal entry wing under its gable (D), the taupe wall under
# the porch roof; p21's sunlit rear wall right of the balcony
SIDING_A = [(125.4, 259.0), (203.8, 279.5), (194.3, 639.3), (114.6, 626.4)]
SIDING_B = [(698, 470), (758, 470), (758, 722), (698, 722)]
SIDING_C = [(772, 470), (862, 470), (862, 722), (772, 722)]
SIDING_D = [(875.1, 448.9), (982.1, 450.2), (982.3, 631.5), (874.6, 630.7)]
SIDING_PORCH = [(87.9, 873.4), (215.6, 885.6), (206.5, 1244.2), (76.8, 1244.7)]
SIDING_REAR = [(1507.4, 729.8), (1619.3, 728.6), (1621.2, 851.5), (1509.1, 852.7)]

PHOTOS = dict(p18='photos/p18_150f57.jpg', p22='photos/p22_50e8b3.jpg', p26='photos/p26_cacb52.jpg', p19='photos/p19_1e145e.jpg',
              p23='photos/p23_e4717a.jpg', p20='photos/p20_f249da.jpg', p27='photos/p27_8c90d5.jpg', p29='photos/p29_ddf5dc.jpg', p28='photos/p28_7ae0dd.jpg', p21='photos/p21_160d78.jpg',
              p01='photos/p01_768294.jpg', hero='photos/hero_721b4a.jpg', p24='photos/p24_5e2477.jpg')

# The porch walls' own patch (the hero's taupe shingles under the porch roof) for the taupe names -- OFF: the looks
# lane tints those names taupe itself (house2.js TAUPE_K over the blue-grey patch); with both the walls go chocolate.
# Switch on together with TAUPE_K = [1, 1, 1].
TAUPE_PATCH = False
TAUPE_NAMES = ['siding_lap', 'siding_taupe', 'siding_lap_taupe', 'siding_shingle_taupe']

# name, materials that wear it, pieces (joined side by side), texels per metre, light-gradient scale (m), contrast,
# mean albedo (linear; tuned under the viewer's light through the source camera).
# blur: px, for a source in deep shade; vblur: px along v only (courses finer than the patch can carry); clip (lo, hi),
# chroma: see finish(); sat: colour differences' strength; quilt: dict(size (m), block (m), overlap (m), aug, seed) lays
# a larger texture from blocks of all the pieces (quilt()); overlap: the wrap's overlap fraction (default 0.16).
# cols: columns of pieces (each stacked top to bottom, the columns side by side) instead of pieces in one row.
# course (m) + quilt courses (n, k): shingles -- the pieces brought onto one course grid, blocks of n courses
#        overlapping k, so every course line runs through; macro: dict(piece, sigma, gain, delight, clip): the slow
#        mottle of a wide field under the fine grain (make()).
# piece: photo + px (a pixel on the surface: its ray finds the plane) + off (metres along u, v from that point to the
#        patch centre) + size (w, h metres) + rot (deg, turns u / v in the plane);  or photo + quad + size;  or photo +
#        plane=dict(z, rot, u=(u0, u1), v=(v0, v1)): a level world rectangle in the frame turned by rot about +Z;
#        flip: mirrored left-right; turn: quarter turns; crop (x0, x1, y0, y1 m from the top-left); heal: boxes
#        (the same units) painted over from around them; gain: the piece's own contrast; delight: its own scale.
# expect: the material the ray must hit (a moved wall or roof is reported, the swatch skipped).
SWATCHES = [
    # terrace flagstone, laid square to the pool: the looks lane samples it in plan turned by worldUV 0.80 rad (45.84
    # deg), so the tile is cut in that frame.  r3b: five DIFFERENT fields in three columns (p22's near band | p26's
    # north band over its east strip | p21's south band, a second piece of p26's north band, the rest of the south
    # band) -- the r3 tile repeated its two fields turned by 180 deg, and from the drone the same rust square drew a
    # lattice (the tile correlated 0.42 with its own turned copy).  5.9 x 3.75 m, every slab once.  p21's band is
    # paler and softer (sunlit, 8 - 12 m off): a little more of its own contrast and an unsharp mask; p21's west
    # terrace is washed out (near white, no joints) and stays out.  The slabs' own colours kept (rust, blue-grey,
    # buff), the most vivid rust bent back (chroma).  The front walks' names wear it too
    dict(name='flagstone', mats=['bluestone', 'bluestone_walk', 'flagstone_walk', 'walk_flagstone'], ppm=64,
         delight=1.2, contrast=1.15, sat=0.8, clip=(0.5, 1.5), chroma=0.2,      # (r6: slab spread 0.6 of the photos': 1.0 -> 1.15)
         albedo=(0.372, 0.372, 0.375), expect='bluestone', overlap=0.08,
         cols=[[dict(photo='p22', plane=FLAG22)],
               [dict(photo='p26', plane=FLAG26N, crop=(2.95, 4.7, 0.12, 1.4)),
                dict(photo='p26', plane=FLAG26E, crop=(0.0, 1.75, 0.95, 4.0))],
               [dict(photo='p21', plane=FLAG21S, crop=(0.0, 2.3, 0.0, 1.45), gain=1.2, sharpen=(0.8, 1.2)),
                dict(photo='p26', plane=FLAG26N, crop=(0.6, 2.9, 0.12, 1.4)),
                dict(photo='p21', plane=FLAG21S, crop=(2.4, 4.7, 0.0, 1.45), gain=1.2, sharpen=(0.8, 1.2))]]),
    # pool coping: the pale stones of the near pool edge in p21 (u along the edge); near-white and neutral there (211
    # 212 213 against the render's 192 189 187)
    # r6 (pool fix r1 / looks judge r1: a cream band, coping / deck 1.15 - 1.27 against the photos' ~1.0 - 1.1, the
    # bluestone neutral-cool): 0.77 x and neutral; pool fix r2 (the render's B-R -8 .. -10 against 0 .. +3): cooler
    dict(name='coping', mats=['coping'], ppm=128, delight=0.8, contrast=0.9, albedo=(0.475, 0.50, 0.54),
         pieces=[dict(photo='p21', px=(700, 1300), off=(1.88, -1.227), size=(1.6, 0.26), rot=135)]),
    # roof: a south-facing plane of the entry wing in the aerial, between the vents.  The courses are 4 px apart in
    # the source and turned into bands and combs at a distance: they are blurred away along the slope (vblur), the
    # patch keeps the weathering's mottle; the drawn shingles of the looks carry the courses up close
    dict(name='shingle', mats=['roof_shingle', 'ridge_cap'], ppm=80, delight=0.5, contrast=0.8, clip=(0.65, 1.4),
         vblur=4.0,
         # r6 (multi-camera: render / photo p28 1.6 / 1.6, v153500 2.2 on the sunlit planes; p01's porch roofs 0.5 are
         # sunlit in the photo, shaded in the render -- the light's): 0.70 x, the slate's slight blue kept (p28 B-R +6 .. +10)
         albedo=(0.165, 0.178, 0.202), expect='roof_shingle',
         pieces=[dict(photo='p29', px=(1240, 1160), off=(-1.25, -0.875), size=(3.0, 4.0))]),
    # cedar shingle siding.  r3b: cut from the hero at full size (150 px/m: every shingle, the dark butt lines and
    # the gaps; the r3 patch from p21's rear wall was a blur of sd 5 -- "painted vinyl" beyond the looks' fade): four
    # strips of the upper storey between its windows, corners and the downspout, each 0.5 - 0.7 m wide, brought onto
    # one 0.140 m course grid (the looks lane's drawn shingle has the same exposure) and quilted in blocks of four
    # courses, so every course line runs through.  The hero's wall stands in open shade and is even; p21's sunlit
    # rear wall shows what the shade hides -- every shingle its own grey (sd 14 at the render's resolution against
    # the r3 render's 2): its tones, averaged over each shingle face of the quilt (macro cells), go under the hero's
    # lines.  Tone: the hero's shaded upper wall 96 109 125 = the r3 render; p21's sunlit rear wall 84 92 103 against
    # 83 97 115 -- the sky's blue is in the light, not the stain: blue down 9 %, red up 5 % (hero 0.97 1.03 1.07,
    # p21 1.06 1.02 0.96 after).  The taupe names (the walls under the front porch roof) wear the same patch: the
    # looks lane tints them.  r4 (judge: blue and dark): neutral-warm and 1.5x -- B / R 0.94 (p01's open-shade upper
    # wall 138 137 135, v153500's sunlit rear 127 124 118: the blue of the shaded walls is the sky's, not the stain's)
    dict(name='siding', mats=['siding_shingle'] + ([] if TAUPE_PATCH else TAUPE_NAMES), ppm=150, course=0.14,
         delight=0.5, contrast=1.1, clip=(0.5, 1.4), albedo=(0.33, 0.325, 0.31),
         quilt=dict(size=(2.3, 2.1), block=0.36, overlap=0.1, courses=(4, 1), seed=4),
         macro=dict(piece=dict(photo='p21', quad=SIDING_REAR, size=(2.16, 2.38)), sigma=0.035, gain=2.4, delight=1.0, sat=0.2,
                    level_rows=True, cells=0.93),
         pieces=[dict(photo='hero', quad=SIDING_A, size=(0.49, 2.11)), dict(photo='hero', quad=SIDING_B, size=(0.40, 1.68)),
                 dict(photo='hero', quad=SIDING_C, size=(0.60, 1.68)), dict(photo='hero', quad=SIDING_D, size=(0.65, 1.13))]),
    dict(name='sidingtaupe', mats=TAUPE_NAMES if TAUPE_PATCH else [], ppm=150, course=0.14,
         delight=0.5, contrast=1.0, clip=(0.4, 1.4), albedo=(0.115, 0.095, 0.062),
         quilt=dict(size=(1.8, 2.1), block=0.36, overlap=0.1, courses=(4, 1), seed=6),
         pieces=[dict(photo='hero', quad=SIDING_PORCH, size=(0.80, 2.10))]),
    # driveway pavers: the sunlit field in front of the garage (aerial), clear of the bare trees' shadows
    dict(name='pavers', mats=['paver_drive'], ppm=64, delight=0.8, contrast=1.2, clip=(0.7, 1.35), albedo=(0.43, 0.36, 0.295),
         expect='paver_drive',
         pieces=[dict(photo='p29', px=(276, 900), off=(0.0, 0.0), size=(3.4, 3.6))]),
    # grass: the pattern from the winter aerial, the colour of the spring photographs.  r3b: a 5.8 x 7.6 m field of
    # the south lawn (its own yellower and greener patches at 1 - 3 m; the r3 patch, 4.6 m and evened out at 0.6 m,
    # was a camouflage of blotches).  Tone under the el-50 sun: p01's lawn 119 143 46 against the render's 143 169 73
    # (x 0.76), the aerial's green 2x over the image's hardscape level -> x (0.76, 0.70, 0.9)
    # r6 (light / looks judges: too saturated, flat): a little cooler and less saturated at the same luminance, the
    # aerial's own patches at 1.3 x their contrast (the photos' hp 2x the render's)
    # r6 pass 2 (looks judge 2: a little bright and yellow in the sunlit frames -- v153500 1.26, v25000 1.39, p28 1.32;
    # B-R -56 against the photo's -31 at v153500): 0.88 x; the hue only a little bluer (B / G 0.20 -> 0.25: at B / G 0.32
    # the whole-lawn masks read B-R -34 .. -38 against the photos' -56 / -70 / -58 / -37 in hero / p01 / v25000 / p23)
    dict(name='lawn', mats=['lawn'], ppm=32, delight=2.5, contrast=1.2, clip=(0.65, 1.4), albedo=(0.110, 0.183, 0.046),
         expect='lawn', pieces=[dict(photo='p29', px=(400, 1455), off=(0.0, 0.0), size=(5.8, 7.6))]),
    # synthetic turf: an 11 x 6.2 m field of the aerial clear of the trees' shadows (its two seams are the turf's).
    # r3b: a fresh mid green -- the aerial 107 119 53, p28 109 111 55, the video's top-down 99 114 56 against the r3
    # render's khaki 117 119 29; p18's vivid yellow-green (128 130 31: low sun through the blades, seen at a grazing
    # angle) wants less blue than those -- the viewer adds the sky's sheen there whatever the albedo (render blue 56
    # at 0.028, 75 at 0.064): 0.048 between them
    dict(name='turf', mats=['turf_synthetic'], ppm=32, delight=1.5, contrast=0.9, clip=(0.8, 1.25), albedo=(0.16, 0.185, 0.012),
         expect='turf_synthetic', pieces=[dict(photo='p29', px=(1975, 1485), off=(0.0, 0.0), size=(11.0, 6.2))]),
    # bark mulch: sunlit beds read (140-157, 98-108, 75-81) in the hero / p27: orange-brown, not chocolate.  r3b: under
    # the el-50 sun the aerial's sunlit beds 147 98 69 against 126 81 52 (red right, green and blue low: too red a
    # brown), p24's / p26's shaded beds neutral dark brown
    # r6 (judge: an orange-tan carpet, p01 1.81 -- photo 92 67 51 against 155 120 91 -- hp 16 against 30; hero 0.73):
    # 0.76 x, redder and less yellow (the photos' dark red-brown bark), more of its own contrast
    # r6 pass 2 (judge 2: a uniform red-brown carpet -- B-R -53 against -35, hp 0.35): less red at the same luminance,
    # more of its own contrast; then (render B-R -40 .. -48 against the photos' -5 .. -27 in v153500 / v25000 / p23) a
    # brown nearer grey-brown, the same luminance
    dict(name='mulch', mats=['mulch'], ppm=64, delight=0.5, contrast=1.8, albedo=(0.15, 0.108, 0.086),
         expect='mulch', pieces=[dict(photo='p29', px=(1400, 1480), off=(1.47, -1.69), size=(1.8, 2.0))]),
    # wood chips: the grain from the play yard in p19 at 160-330 px/m (two sunlit fields between the swing frame's
    # legs and chains), quilted (chips have no grain direction); r3b: under it the aerial's own mottle of a clear
    # 4 m field (trodden darker patches, fresh golden ones, twigs: the photos' sd 42-46 against the r3 sheet's 14-19)
    # r4b (checker: the sunlit chips too orange, R-B 91 against p19's 63): less red, more blue
    dict(name='chips', mats=['wood_chips'], ppm=64, delight=0.4, contrast=1.1, sat=1.1, clip=(0.6, 1.4), chroma=0.2,
         # r6 (judge: pale pink-sand from the air -- p28 221 188 149 against 217 172 120, B-R -72 vs -97): more golden
         # r6 pass 2 (judge 2: sandy golden -- p28 1.17, p19 0.89): 0.95 x, greyer
         albedo=(0.565, 0.42, 0.275), expect='wood_chips',
         quilt=dict(size=(4.0, 4.0), block=0.7, overlap=0.18, aug=True, seed=3),
         macro=dict(pieces=[dict(photo='p29', px=(2130, 700), off=(0.0, 0.0), size=(1.6, 5.4), turn=1),
                             dict(photo='p29', px=(2132, 842), off=(0.0, 0.0), size=(3.7, 2.2))], sigma=0.12, gain=1.8, delight=2.5, sat=0.6,
                    clip=(0.04, 0.995)),
         cols=[[dict(photo='p19', plane=dict(z=1.88, u=(14.95, 16.25), v=(-5.6, -2.35)))],
               [dict(photo='p19', plane=dict(z=1.88, u=(13.05, 13.7), v=(-6.5, -1.9)))]]),
    # the path round the play yard: blue-grey crushed rock (p19's sunlit path 171 181 181 against the r3 render's
    # 156 153 150 beside chips that match)
    # r4b (checker: now a little light and cool -- p19 153 158 150 against 172 174 174): 0.87 x, B ~0.95 G
    # r4c (p19's sunlit path 138 134 125 against r4b's 162 164 155): a further 0.85 x, R ~ G > B
    dict(name='gravel', mats=['gravel_path'], ppm=64, delight=0.25, contrast=0.9, sat=0.4, clip=(0.9, 1.15),
         albedo=(0.295, 0.293, 0.272),
         quilt=dict(size=(2.0, 2.0), block=0.4, overlap=0.1, aug=True, seed=9),
         expect='gravel_path', pieces=[dict(photo='p29', px=(1810, 800), off=(-0.55, -1.0), size=(0.8, 3.4))]),
    # the vegetable garden's crushed stone: the two aisles between the beds, quilted to a 3 m tile.  The whole garden
    # lies in the trees' shade in every photograph (48 58 71 in the aerial), which the model's trees do not cast in
    # full: a cool dark grey
    dict(name='crushed', mats=['crushed_stone'], ppm=64, delight=0.4, contrast=1.0, sat=0.25, clip=(0.75, 1.22),
         albedo=(0.10, 0.125, 0.15), expect='crushed_stone',
         quilt=dict(size=(3.0, 3.0), block=0.5, overlap=0.14, aug=True, seed=5),
         pieces=[dict(photo='p29', px=(2245, 287), off=(-1.2, 0.0), size=(2.0, 1.3)),
                 dict(photo='p29', px=(2109, 232), off=(0.0, -0.6), size=(1.2, 2.4))]),
    # the raised beds' soil (aerial: the south-west bed, which has no plant in it): dark and neutral (27 28 26 there,
    # in the trees' shade), quilted to 2.5 m at low contrast (the r3 tile, 1.8 m, drew cloud blotches on a diagonal)
    dict(name='soil', mats=['yard_soil'], ppm=64, blur=0.8, delight=0.5, contrast=0.45, sat=0.5, clip=(0.7, 1.35),
         albedo=(0.055, 0.047, 0.04), expect='yard_soil',
         quilt=dict(size=(3.0, 3.0), block=0.5, overlap=0.14, aug=True, seed=7),
         pieces=[dict(photo='p29', px=(2043, 352), off=(0.0, 0.0), size=(1.5, 1.5))]),
    # the planted strip between the play yard and the garden ('soil'): the same patch, the tone of open ground
    # (the video's top-down 111 100 94 in the sun); at the beds' albedo it sank to a navy-black hole in the trees'
    # shade (the viewer's tone curve crushes a linear 0.02)
    dict(name='soilbed', mats=['soil'], ppm=64, blur=0.8, delight=0.5, contrast=0.5, sat=0.5, clip=(0.7, 1.35),
         albedo=(0.115, 0.095, 0.078), expect='yard_soil',
         quilt=dict(size=(3.0, 3.0), block=0.5, overlap=0.14, aug=True, seed=11),
         pieces=[dict(photo='p29', px=(2043, 352), off=(0.0, 0.0), size=(1.5, 1.5))]),
    # the orchard bank's bare soil (aerial): the grain quilted from two clear pieces, under it the bank's own 6 m
    # field -- moss and grass patches, leaf drifts, what is left of the bare trees a soft shade.  Greyer and darker
    # than the aerial's winter tone (p18's bank 125 106 101 against the r3 render's 155 140 112)
    # r4b (checker: p18's bank a smooth grey-mauve, 141 124 118 against the photo's olive-tan 124 122 105): G ~ R
    # r4c (re-measured on the sunlit bank, 1100 px, x 700-1000 / y 355-395: photo 117 104 92, the judge's / checker's /
    # r4b renders 173 / 194 / 182 -- every round 2.2-2.6x too light in linear): 0.57 x, warm brown (R / B 1.57)
    dict(name='orchard', mats=['orchard_soil'], ppm=48, delight=0.7, contrast=1.85,      # (r6: p18's bank flat, hp 0.2 of the photo's: 1.2 -> 1.5; pass 2: 0.35 -> 1.85)
         albedo=(0.165, 0.125, 0.115), expect='orchard_soil', clip=(0.55, 1.55),     # (r6: p18 150 131 125 against 155 144 122: less yellow)
         quilt=dict(size=(6.0, 6.0), block=0.8, overlap=0.2, aug=True, seed=17),
         macro=dict(piece=dict(photo='p29', px=(2190, 1075), off=(0.0, 0.0)), sigma=0.3, gain=0.9, delight=3.0, clip=(0.25, 0.97), sat=0.35),
         pieces=[dict(photo='p29', px=(2220, 1060), off=(-0.45, 0.5), size=(2.0, 2.0)),
                 dict(photo='p29', px=(2215, 1175), off=(0.0, 0.0), size=(1.8, 1.0))]),
    # leaf litter under the tree belts: the same grain and field (turned), darker and olive -- the aerial's borders
    # read 64 64 42 (129 131 75 in the sun) against the r3 render's 119 109 75
    dict(name='litter', mats=['leaf_litter'], ppm=48, delight=0.7, contrast=1.6,      # (r6: p18 hp 5 against 25: 1.2 -> 1.6)
         albedo=(0.20, 0.198, 0.145), expect='orchard_soil', clip=(0.55, 1.55),
         quilt=dict(size=(6.0, 6.0), block=0.8, overlap=0.2, aug=True, seed=23),
         macro=dict(piece=dict(photo='p29', px=(2190, 1075), off=(0.0, 0.0), turn=1), sigma=0.3, gain=1.0, delight=3.0, clip=(0.25, 0.97), sat=0.35),
         pieces=[dict(photo='p29', px=(2220, 1060), off=(-0.45, 0.5), size=(2.0, 2.0)),
                 dict(photo='p29', px=(2215, 1175), off=(0.0, 0.0), size=(1.8, 1.0))]),
    # the retaining walls' grey split-face block: two different walls side by side -- the one behind the fire terrace
    # in p24 (open shade, ~170 px/m) and the one west of the lawn in p23 (overcast, ~205 px/m).  r3b: the r3 tile was
    # p24's piece and its own mirror image (a kaleidoscope: it correlated 0.97 with its mirror, a weed tuft every
    # 1.27 m -- covered now with the next block's face).  The blocks' own tones kept (charcoal to tan-grey), the
    # black damp stains bent in (clip).  Warm grey in the sun (p22: 122 110 96), neutral in the shade; 15 % darker
    # than r3: every photo has the walls darker than the render (p24's open shade the least: 0.87).
    # The walls the ground lane names 'fieldstone' are grey block unless the build also has 'wall_block' -- then
    # 'fieldstone' is the stacked stone (p22: the low terrace wall, the stair cheeks) and wears the stone patch below
    dict(name='wallblock', mats=['fieldstone', 'wall_block'], unless=dict(fieldstone='wall_block'), ppm=128,
         # r6 (multi-camera median render / photo 0.73: p23 0.86, p22 0.73, p24 0.21 / 0.59 overcast; the photos neutral --
         # p24 92 92 96 against 46 44 40): 1.35 x and neutral
         delight=0.6, contrast=1.0, sat=0.6, clip=(0.62, 1.5), albedo=(0.178, 0.170, 0.152), overlap=0.12,
         pieces=[dict(photo='p24', quad=BLOCK24, size=(1.43, 0.74), heal=[(0.78, 0.99, 0.08, 0.26, -0.5, 0.0)], crop=(0.0, 1.43, 0.04, 0.70)),
                 dict(photo='p23', quad=BLOCK23, size=(0.985, 0.73), crop=(0.06, 0.84, 0.0, 0.66))]),
    # caps: the seat wall's bluestone cap top in p24 (open shade: a smooth grey stone, faint mottle).  yard_stone_cap
    # (the fireplace's hearth / mantel / crown, the seat walls): a darker blue-grey than the terrace (p24 102 109 104
    # against the render's 112 116 119 at 0.235; p21 level).  wall_cap / block_cap (the block walls' capstones, the
    # block stairs' treads): the block's own grey (p24: no light band along the walls; p22's stair treads dark grey).
    # The thermal treads (stone_tread, bluestone_thermal, porch_stone) keep the looks' drawn dark slabs: no patch
    dict(name='cap', mats=['yard_stone_cap'], ppm=128, blur=0.7, delight=0.25, contrast=0.55, sat=0.6, clip=(0.75, 1.3),
         albedo=(0.25, 0.26, 0.265),
         pieces=[dict(photo='p24', quad=CAP_TOP, size=(0.52, 0.42))]),
    dict(name='wallcap', mats=['wall_cap', 'block_cap'], ppm=128, blur=0.7, delight=0.25, contrast=0.55, sat=0.6, clip=(0.75, 1.3),
         albedo=(0.18, 0.175, 0.165),
         pieces=[dict(photo='p24', quad=CAP_TOP, size=(0.52, 0.42))]),
    # fieldstone: the fireplace and its seat walls in the close-up p24, in open shade: the body's side face (near
    # frontal, 1.25 m deep; the shoulder line = 2.45 m) and the seat wall's front face (0.46 m under its cap), laid as
    # three columns of whole stones.  Rust, buff, cream and slate stones in dark joints.  r4: less orange, lighter (p24's lit side
    # 169 158 143 against 147 128 105, p22's front in shade 52 52 51 against 44 42 40)
    dict(name='fieldstone', mats=['yard_fieldstone'], ppm=160, delight=0.5,
         # r6 (multi-camera: sun p26 0.78, shade / overcast p22 0.70, p23 0.52, p24 0.25 - 0.50; the photos warm buff /
         # rust, B-R -40 .. -59 against the render's -16): 1.4 x and warmer
         # r6 pass 2 (judge 2: shade 0.81 -- p22 0.81, p24 0.80 --, sun p26 1.01, hp 0.55): 1.07 x, a shade less saturated
         # (the BBQ bar's base, the same stone, 1.43 x / B-R -59 against -18 in p26: it stands in the vine canopy's shade
         # there), more of its own contrast; the low garden walls ('fieldstone') have their own patch ('ledge', below)
         contrast=1.3, sat=1.05, clip=(0.3, 1.75), albedo=(0.49, 0.405, 0.315), overlap=0.1,
         cols=[[dict(photo='p24', quad=FP_SIDE, size=(1.25, 2.18), crop=(0.0, 1.25, 0.0, 0.82)),
                dict(photo='p24', quad=SEAT, size=(3.0, 0.46), crop=(0.35, 1.6, 0.0, 0.46))],
               [dict(photo='p24', quad=FP_SIDE, size=(1.25, 2.18), crop=(0.0, 0.74, 0.82, 2.10))],
               [dict(photo='p24', quad=SEAT, size=(3.0, 0.46), crop=(1.6, 2.85, 0.0, 0.46), flip=True),
                dict(photo='p24', quad=FP_SIDE, size=(1.25, 2.18), crop=(0.0, 1.25, 0.0, 0.82), flip=True)]]),
    # r6 pass 2 (judge 2: the low garden walls a light buff-orange band -- p23 1.81, p22 1.88, B-R 34 too warm; the
    # photos a darker grey / tan / buff mix): the same pieces as the fireplace, 0.6 x, near neutral, less saturated
    dict(name='ledge', mats=[], when=dict(fieldstone='wall_block'), ppm=160, delight=0.5,
         contrast=1.1, sat=0.55, clip=(0.35, 1.7), albedo=(0.25, 0.235, 0.21), overlap=0.1,
         cols=[[dict(photo='p24', quad=FP_SIDE, size=(1.25, 2.18), crop=(0.0, 1.25, 0.0, 0.82), flip=True),
                dict(photo='p24', quad=SEAT, size=(3.0, 0.46), crop=(0.35, 1.6, 0.0, 0.46))],
               [dict(photo='p24', quad=FP_SIDE, size=(1.25, 2.18), crop=(0.0, 0.74, 0.82, 2.10))],
               [dict(photo='p24', quad=SEAT, size=(3.0, 0.46), crop=(1.6, 2.85, 0.0, 0.46), flip=True)]]),
    # the piers, the chimneys and the house's stone base: the same quarry mix (hero / p01: warm brown-grey in the
    # porch's shade, muted), a shade darker and less colourful than the fireplace; r3b: more neutral (the hero's
    # shaded piers 56 54 53 / 73 70 66 against the render's tan 95 85 74; p01's sunlit ones are tan)
    # r6 (judge: the hero's piers 0.60, p01's garage wainscot dark; the photos a buff / grey stone): 1.4 x, more contrast
    dict(name='veneer', mats=['stone_veneer'], ppm=160, delight=0.5, contrast=1.0, sat=0.9, clip=(0.4, 1.6),
         albedo=(0.26, 0.222, 0.18), overlap=0.1,
         cols=[[dict(photo='p24', quad=SEAT, size=(3.0, 0.46), crop=(1.6, 2.85, 0.0, 0.46)),
                dict(photo='p24', quad=FP_SIDE, size=(1.25, 2.18), crop=(0.0, 1.25, 0.0, 0.82), flip=True)],
               [dict(photo='p24', quad=FP_SIDE, size=(1.25, 2.18), crop=(0.0, 0.74, 0.82, 2.10), flip=True)],
               [dict(photo='p24', quad=FP_SIDE, size=(1.25, 2.18), crop=(0.0, 1.25, 0.0, 0.82)),
                dict(photo='p24', quad=SEAT, size=(3.0, 0.46), crop=(0.35, 1.6, 0.0, 0.46), flip=True)]]),
]


def make(cams, parts=None, debug=None, prefix='swatch_', only=None):
    """Cut every swatch: returns {material: {image, size}}.  debug: a folder that also receives the raw patches;
    prefix: the files' name prefix in out/ (a scratch run writes its own, the shared files stay as built);
    only: the names of the swatches to cut (all by default)."""
    from PIL import Image
    import cv2
    scene = Scene(parts) if parts is not None else Scene.cached()
    used = set(scene.mats)                    # the material names of this build (`when` / `unless` below)
    srcs, out = {}, {}

    def photo(k):
        if k not in srcs:
            p = os.path.join(HERE, 'refs', 'cache', PHOTOS[k])
            srcs[k] = np.asarray(Image.open(p).convert('RGB')) if os.path.exists(p) else None
        return srcs[k]

    def piece(S, pc, n, raw=False):
        """One rectified, evened-out piece (mean 128), or None (photo missing, the surface not where it should be).
        raw: as rectified (no light gradient taken out, no mean set)."""
        ppm, src = S['ppm'], photo(pc['photo'])
        if src is None:
            return None
        cam = cams.get(PHOTOS[pc['photo']])
        if 'quad' in pc:
            w, h = pc['size']
            a = quad_rectify(src, pc['quad'], w, h, ppm)
        elif 'plane' in pc:                     # a level rectangle in the frame turned by rot (deg) about +Z
            P = pc['plane']
            r = np.radians(P.get('rot', 0.0))
            eu, ev = np.array([np.cos(r), np.sin(r), 0.0]), np.array([-np.sin(r), np.cos(r), 0.0])
            (u0, u1), (v0, v1) = P['u'], P['v']
            o = u0 * eu + v0 * ev + [0.0, 0.0, P['z']]
            c = o + eu * (u1 - u0) / 2 + ev * (v1 - v0) / 2
            hit = scene.ray(cam['C'], c - np.asarray(cam['C'], float)) if cam is not None else None
            if hit is None or (S.get('expect') and hit['mat'] != S['expect']) or abs(hit['p'][2] - P['z']) > 0.15:
                print('swatch %s: the plane piece %d of %s shows %s' % (S['name'], n, pc['photo'], hit and (hit['mat'], round(float(hit['p'][2]), 2))))
                return None
            a = rectify(src, cam, o, eu, ev, u1 - u0, v1 - v0, ppm)
        else:
            w, h = pc['size']
            hit = scene.cast(cam, pc['px']) if cam is not None else None
            if hit is None or (S.get('expect') and hit['mat'] != S['expect']):
                print('swatch %s: the pixel %s of %s shows %s' % (S['name'], pc['px'], pc['photo'], hit and hit['mat']))
                return None
            o, eu, ev = rect_axes(hit, 1.0, 1.0, pc.get('rot', 0.0))
            c = np.asarray(hit['p'], float) + pc['off'][0] * eu + pc['off'][1] * ev
            a = rectify(src, cam, c - eu * w / 2 - ev * h / 2, eu, ev, w, h, ppm)
        for hb in pc.get('heal', []):      # a weed, a stain: (x0, x1, y0, y1[, dx, dy]) m -- covered by the same
            x0, x1, y0, y1 = [int(round(v * ppm)) for v in hb[:4]]      # surface dx, dy away, or painted in from around
            if len(hb) > 4:
                dx, dy = int(round(hb[4] * ppm)), int(round(hb[5] * ppm))
                m = np.zeros(a.shape[:2], np.float32)
                m[y0:y1, x0:x1] = 1.0
                m = cv2.GaussianBlur(m, (0, 0), 2.0)[y0 - 6:y1 + 6, x0 - 6:x1 + 6, None]
                a[y0 - 6:y1 + 6, x0 - 6:x1 + 6] = (a[y0 - 6 + dy:y1 + 6 + dy, x0 - 6 + dx:x1 + 6 + dx] * m
                                                   + a[y0 - 6:y1 + 6, x0 - 6:x1 + 6] * (1 - m))
            else:
                m = np.zeros(a.shape[:2], np.uint8)
                m[y0:y1, x0:x1] = 255
                a = cv2.inpaint(np.clip(a, 0, 255).astype(np.uint8), m, 3, cv2.INPAINT_TELEA).astype(float)
        if pc.get('crop'):                     # (x0, x1, y0, y1) metres from the patch's top-left corner
            x0, x1, y0, y1 = pc['crop']
            a = a[int(round(y0 * ppm)):int(round(y1 * ppm)), int(round(x0 * ppm)):int(round(x1 * ppm))]
        dark = (a.max(-1) < 1).mean()
        if dark > 0.003:
            print('swatch %s: piece %d of %s is %.1f %% outside the photograph' % (S['name'], n, pc['photo'], 100 * dark))
        if pc.get('turn'):
            a = np.rot90(a, pc['turn'])
        if pc.get('flip'):
            a = a[:, ::-1]
        if debug:
            Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(
                os.path.join(debug, 'raw_%s_%d.jpg' % (S['name'], n)), quality=92)
        if raw:
            return np.ascontiguousarray(a)
        if S.get('blur') or pc.get('blur'):    # a very dark source: its 8-bit steps; or a sharper piece among soft ones
            a = cv2.GaussianBlur(np.ascontiguousarray(a), (0, 0), pc.get('blur') or S['blur'])
        if pc.get('sharpen'):                  # a softer piece among sharper ones: unsharp mask (amount, sigma px)
            k, sg = pc['sharpen']
            a = np.ascontiguousarray(a)
            a = np.clip(a + k * (a - cv2.GaussianBlur(a, (0, 0), sg)), 0, 255)
        if S.get('vblur'):                     # courses finer than the patch can carry: blurred along v only
            a = cv2.GaussianBlur(a, (0, 0), sigmaX=0.01, sigmaY=S['vblur'])
        a = delight(np.ascontiguousarray(a), pc.get('delight', S['delight']) * ppm)
        a = a / a.reshape(-1, 3).mean(0) * 128.0
        if pc.get('gain'):                     # a washed-out piece among contrasty ones (or the reverse)
            a = 128.0 + pc['gain'] * (a - 128.0)
        return a

    for S in SWATCHES:
        if only and S['name'] not in only:
            continue
        mats = [m for m in S['mats'] if not (m in S.get('unless', {}) and S['unless'][m] in used)]
        mats += [m for m, k in S.get('when', {}).items() if k in used]
        if not mats:
            continue
        ppm = S['ppm']
        cols = S.get('cols') or [[pc] for pc in S['pieces']]       # columns of pieces, each stacked top to bottom
        n, ok, C = 0, True, []
        for col in cols:
            ps = []
            for pc in col:
                a = piece(S, pc, n)
                n += 1
                if a is None:
                    ok = False
                    break
                ps.append(a)
            if not ok:
                break
            C.append(ps)
        if not ok:
            continue
        Pc = None
        if S.get('course'):                        # shingles: every piece onto the course grid
            Pc = int(round(S['course'] * ppm))
            for ps in C:
                for i, a in enumerate(ps):
                    ps[i], pm, cc = course_align(a, Pc)
                    if cc < 0.3 or abs(pm / Pc - 1) > 0.12:      # no courses found, or the piece's size is off
                        print('swatch %s: a course of %.1f px against %d (corr %.2f)' % (S['name'], pm, Pc, cc))
                    if debug:
                        print('   %s piece: course %.1f px (corr %.2f) -> %d' % (S['name'], pm, cc, Pc))
        ov = max(8, int(0.1 * ppm))
        if S.get('quilt'):                         # a larger texture laid from blocks of every piece
            Q = S['quilt']
            W, H = int(Q['size'][0] * ppm), int(Q['size'][1] * ppm)
            rows = None
            if Pc:
                rows, H = (Pc, Q['courses'][0], Q['courses'][1]), (H // Pc) * Pc
            a = quilt([p for ps in C for p in ps], W, H, int(Q['block'] * ppm),
                      int(Q.get('overlap', 0.25 * Q['block']) * ppm), Q.get('seed', 1), Q.get('aug', False), rows=rows)
        else:
            cc = []
            for ps in C:
                a = ps[0]
                for b in ps[1:]:
                    ww = min(a.shape[1], b.shape[1])
                    a = vjoin(a[:, :ww], b[:, :ww], ov)
                cc.append(a)
            a = cc[0]
            for b in cc[1:]:
                hh = min(a.shape[0], b.shape[0])
                a = join(a[:hh], b[:hh], ov)
        H, W = a.shape[:2]
        if S.get('macro'):
            # the large-scale mottle of a wide field (the aerial: trodden and fresh patches, drifts of leaves, moss)
            # under the fine grain of the close patch: the field, cut to the tile's size, replaces the tile's own
            # slow variation (both split at `sigma` metres)
            M = S['macro']
            mps = [piece(S, dict(pc, size=pc.get('size', (W / ppm, H / ppm))), 90 + i, raw=True)
                   for i, pc in enumerate(M.get('pieces') or [M['piece']])]
            mp = None
            if Pc and mps[0] is not None:             # shingles: the field on the tile's course grid, wrapped to its size
                m = course_align(mps[0], Pc)[0]
                mp = m[np.arange(H) % m.shape[0]][:, np.arange(W) % m.shape[1]]
            elif all(m is not None for m in mps):     # several fields: bands one above the other, cross-faded
                hb, of = int(np.ceil(H / len(mps))), int(0.12 * H / len(mps))
                mp = np.zeros((H, W, 3))
                wsum = np.zeros((H, W, 1))
                for i, m in enumerate(mps):
                    y0, y1 = max(0, i * hb - of), min(H, (i + 1) * hb + of)
                    m = cv2.resize(m, (W, y1 - y0)).astype(float)
                    m = m / m.reshape(-1, 3).mean(0) * 128.0
                    w = np.minimum(1.0, np.minimum(np.arange(y1 - y0) + 1.0, (y1 - y0) - np.arange(y1 - y0)) / (2.0 * of + 1))
                    w = np.where((y0 == 0) & (np.arange(y1 - y0) < hb // 2) | (y1 == H) & (np.arange(y1 - y0) > (y1 - y0) - hb // 2), 1.0, w)
                    mp[y0:y1] += m * w[:, None, None]
                    wsum[y0:y1] += w[:, None, None]
                mp = mp / np.maximum(wsum, 1e-6)
            if mp is not None:
                if M.get('clip'):                  # what is left of shadows / pale twigs in the field: bent in
                    L = mp.mean(-1, keepdims=True)
                    lo, hi = np.quantile(L, M['clip'][0]), np.quantile(L, M['clip'][1])
                    mp = mp * np.clip(L, lo, hi) / np.maximum(L, 1.0)
                mp = delight(mp, M.get('delight', 3.0) * ppm)
                sg = M.get('sigma', 0.15) * ppm
                lo = cv2.GaussianBlur(mp, (0, 0), sg)
                lo = lo / lo.reshape(-1, 3).mean(0)
                g = lo.mean(-1, keepdims=True)
                lo = g + M.get('sat', 1.0) * (lo - g)      # the field's colour differences (moss, fresh chips)
                if M.get('level_rows'):            # shingles: no darker or lighter course or strip of wall (an eave's
                    lo = lo / lo.mean(axis=(1, 2), keepdims=True)      # shade, a post's), only shingle against shingle
                    lo = lo / lo.mean(axis=(0, 2), keepdims=True)
                if M.get('cells'):                 # shingles: one tone a shingle -- the field averaged over each face
                    g = a.mean(-1).astype(np.float32)      # between the dark butt lines and gaps of the fine patch
                    face = (g > M['cells'] * cv2.GaussianBlur(g, (0, 0), 0.6 * Pc)).astype(np.uint8)
                    n, lab = cv2.connectedComponents(face, connectivity=4)
                    cnt = np.maximum(np.bincount(lab.ravel(), minlength=n), 1)
                    cell = np.stack([(np.bincount(lab.ravel(), weights=lo[..., c].ravel(), minlength=n) / cnt)[lab]
                                     for c in range(3)], -1)
                    big = (cnt > 0.36 * ppm * Pc)[lab] | (lab == 0)      # faces run together (faint gaps), the lines
                    lo = np.where(big[..., None], 1.0 + 0.5 * (lo - 1.0), cell)
                    lo = cv2.GaussianBlur(lo, (0, 0), 0.7)
                    lo = lo / lo.reshape(-1, 3).mean(0)
                fine = a / np.maximum(cv2.GaussianBlur(a, (0, 0), sg), 1.0)
                a = fine * (1.0 + M.get('gain', 1.0) * (lo - 1.0)) * 128.0
        fo = S.get('overlap', 0.16)
        t = wrap(a, max(6, int(0.5 * fo * W)), max(8, int(fo * W)))
        if S.get('diag'):                       # square: the second period forced to the first
            P = t.shape[1]
            if H - P < 6:
                print('swatch %s: too short for a square tile' % S['name'])
                continue
            t = wrap(np.transpose(t[:min(H, int(P * 1.25))], (1, 0, 2)), 0, 0, period=P).transpose(1, 0, 2)
            t = diag_tile(t)
        elif Pc:                                # whole courses: the tile ends where it began
            t = wrap(np.transpose(t, (1, 0, 2)), 0, 0, period=(H // Pc - S['quilt']['courses'][1]) * Pc).transpose(1, 0, 2)
        else:
            t = wrap(np.transpose(t, (1, 0, 2)), max(6, int(0.5 * fo * H)), max(8, int(fo * H))).transpose(1, 0, 2)
        img = finish(t, S['albedo'], S.get('contrast', 1.0), S.get('sat', 1.0), S.get('clip'), S.get('chroma'))
        name = '%s%s.jpg' % (prefix, S['name'])
        Image.fromarray(img).save(os.path.join(HERE, 'out', name), quality=90)
        size = [round(img.shape[1] / ppm, 4), round(img.shape[0] / ppm, 4)]
        for m in mats:
            out[m] = dict(image=name, size=size)
        print('swatch %-11s %4d x %4d px  %.2f x %.2f m  -> %s' % (S['name'], img.shape[1], img.shape[0], size[0], size[1], ', '.join(mats)))
    return out
