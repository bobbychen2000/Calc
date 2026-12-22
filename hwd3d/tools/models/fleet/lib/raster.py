"""
Small numpy z-buffer rasteriser for model checks (no GPU, no GL): orthographic or perspective camera, deferred
Phong shading with interpolated vertex normals, one alpha-blended glass layer, depth-edge outlines.

    cam = Camera.ortho(eye_dir, up, centre, half_height, W, H)  /  Camera.persp(eye, target, up, fov_deg, W, H)
    img = render(items, cam, ...) -> (H, W, 3) float [0, 1]
    items: [(V (n,3), F (m,3), N (n,3), rgba (4,), metallic, roughness)]   (any coordinates; z up is assumed for the sky)
"""
from __future__ import annotations
import numpy as np


class Camera:
    def __init__(self, R, eye, ortho, W, H, half_h=None, fov=None):
        self.R, self.eye, self.ortho, self.W, self.H = R, np.asarray(eye, float), ortho, W, H
        self.half_h, self.fov = half_h, fov

    @staticmethod
    def _basis(fwd, up):
        f = np.asarray(fwd, float)
        f = f / np.linalg.norm(f)
        r = np.cross(f, up)
        r = r / np.linalg.norm(r)
        u = np.cross(r, f)
        return np.stack([r, u, -f])          # rows: camera x, y, z (looking down -z)

    @classmethod
    def ortho(cls, view_dir, up, centre, half_h, W, H):
        R = cls._basis(view_dir, up)
        eye = np.asarray(centre, float) - 50.0 * np.asarray(view_dir, float) / np.linalg.norm(view_dir)
        return cls(R, eye, True, W, H, half_h=half_h)

    @classmethod
    def persp(cls, eye, target, up, fov_deg, W, H):
        R = cls._basis(np.asarray(target, float) - np.asarray(eye, float), up)
        return cls(R, eye, False, W, H, fov=np.radians(fov_deg))

    def project(self, P):
        """-> (px, py, depth) with depth > 0 in front of the camera."""
        q = (np.asarray(P, float) - self.eye) @ self.R.T
        d = -q[..., 2]
        if self.ortho:
            s = self.H / (2 * self.half_h)
            px = self.W / 2 + q[..., 0] * s
            py = self.H / 2 - q[..., 1] * s
        else:
            f = self.H / (2 * np.tan(self.fov / 2))
            dd = np.maximum(d, 1e-6)
            px = self.W / 2 + q[..., 0] * f / dd
            py = self.H / 2 - q[..., 1] * f / dd
        return px, py, d

    def view_dir_at(self, P):
        if self.ortho:
            return np.broadcast_to(-self.R[2], np.shape(P))
        v = np.asarray(P, float) - self.eye
        return v / np.linalg.norm(v, axis=-1, keepdims=True)


def _raster(px, py, pd, F, W, H, chunk=3_000_000):
    """Rasterise triangles; returns per-pixel (depth, tri, b1, b2) with depth=inf where empty."""
    zb = np.full(W * H, np.inf)
    tid = np.full(W * H, -1, np.int64)
    B1 = np.zeros(W * H)
    B2 = np.zeros(W * H)
    x0, x1, x2 = px[F[:, 0]], px[F[:, 1]], px[F[:, 2]]
    y0, y1, y2 = py[F[:, 0]], py[F[:, 1]], py[F[:, 2]]
    d0, d1, d2 = pd[F[:, 0]], pd[F[:, 1]], pd[F[:, 2]]
    ok = (d0 > 0) & (d1 > 0) & (d2 > 0)
    bx0 = np.floor(np.minimum(np.minimum(x0, x1), x2)).astype(np.int64)
    bx1 = np.ceil(np.maximum(np.maximum(x0, x1), x2)).astype(np.int64)
    by0 = np.floor(np.minimum(np.minimum(y0, y1), y2)).astype(np.int64)
    by1 = np.ceil(np.maximum(np.maximum(y0, y1), y2)).astype(np.int64)
    ok &= (bx1 >= 0) & (bx0 < W) & (by1 >= 0) & (by0 < H)
    bx0, by0 = np.maximum(bx0, 0), np.maximum(by0, 0)          # clip the boxes to the screen
    bx1, by1 = np.minimum(bx1, W - 1), np.minimum(by1, H - 1)
    area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
    ok &= np.abs(area) > 1e-12
    size = np.maximum(bx1 - bx0, by1 - by0) + 1
    idx_all = np.nonzero(ok)[0]
    cls_edges = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 4096]
    for lo, hi in zip([0] + cls_edges[:-1], cls_edges):
        sel = idx_all[(size[idx_all] > lo) & (size[idx_all] <= hi)]
        if len(sel) == 0:
            continue
        s = hi
        oy, ox = np.meshgrid(np.arange(s), np.arange(s), indexing="ij")
        ox, oy = ox.ravel(), oy.ravel()
        per = max(1, chunk // (s * s))
        for k in range(0, len(sel), per):
            t = sel[k:k + per]
            X = bx0[t][:, None] + ox[None, :] + 0.5
            Y = by0[t][:, None] + oy[None, :] + 0.5
            ax, ay, bxx, byy, cx, cy = x0[t][:, None], y0[t][:, None], x1[t][:, None], y1[t][:, None], x2[t][:, None], y2[t][:, None]
            A = area[t][:, None]
            w1 = ((X - ax) * (cy - ay) - (cx - ax) * (Y - ay)) / A
            w2 = ((bxx - ax) * (Y - ay) - (X - ax) * (byy - ay)) / A
            w0 = 1 - w1 - w2
            m = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
            Xi = X.astype(np.int64)
            Yi = Y.astype(np.int64)
            m &= (Xi >= 0) & (Xi < W) & (Yi >= 0) & (Yi < H)
            if not m.any():
                continue
            # perspective-correct depth: interpolate 1/d in screen space
            inv = w0 / d0[t][:, None] + w1 / d1[t][:, None] + w2 / d2[t][:, None]
            D = 1.0 / np.maximum(inv, 1e-12)
            pix = (Yi * W + Xi)[m]
            dep = D[m]
            tt = np.broadcast_to(t[:, None], m.shape)[m]
            b1 = (w1 / d1[t][:, None] * D)[m]
            b2 = (w2 / d2[t][:, None] * D)[m]
            order = np.lexsort((dep, pix))
            pix, dep, tt, b1, b2 = pix[order], dep[order], tt[order], b1[order], b2[order]
            first = np.r_[True, pix[1:] != pix[:-1]]
            pix, dep, tt, b1, b2 = pix[first], dep[first], tt[first], b1[first], b2[first]
            better = dep < zb[pix]
            pix, dep, tt, b1, b2 = pix[better], dep[better], tt[better], b1[better], b2[better]
            zb[pix] = dep
            tid[pix] = tt
            B1[pix] = b1
            B2[pix] = b2
    return zb, tid, B1, B2


def _shade(cam, V, N, F, mat_of_tri, mats, zb, tid, B1, B2, light_dir, W, H, bg):
    out = np.tile(np.asarray(bg, float), (W * H, 1))
    hit = tid >= 0
    t = tid[hit]
    b1, b2 = B1[hit], B2[hit]
    b0 = 1 - b1 - b2
    f = F[t]
    n = b0[:, None] * N[f[:, 0]] + b1[:, None] * N[f[:, 1]] + b2[:, None] * N[f[:, 2]]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    p = b0[:, None] * V[f[:, 0]] + b1[:, None] * V[f[:, 1]] + b2[:, None] * V[f[:, 2]]
    vdir = cam.view_dir_at(p)
    if vdir.ndim == 1:
        vdir = np.broadcast_to(vdir, p.shape)
    back = np.sum(n * vdir, 1) > 0
    n[back] *= -1
    mi = mat_of_tri[t]
    base = mats[mi, :3]
    metal = mats[mi, 4]
    rough = mats[mi, 5]
    L = np.asarray(light_dir, float)
    L = L / np.linalg.norm(L)
    L2 = np.array([-L[0], -L[1] * 0.6, 0.35])
    L2 /= np.linalg.norm(L2)
    ndl = np.clip(n @ L, 0, 1)
    ndl2 = np.clip(n @ L2, 0, 1)
    sky = 0.5 + 0.5 * n[:, 2]
    amb = 0.22 * sky + 0.16
    diff = (1 - metal)[:, None] * base * (amb + 0.75 * ndl + 0.22 * ndl2)[:, None]
    h = L - vdir
    h /= np.linalg.norm(h, axis=1, keepdims=True)
    shin = 2.0 / np.maximum(rough ** 2, 0.002)
    spec = np.clip(n * h, -1, 1).sum(1)
    spec = np.clip(spec, 0, 1) ** np.minimum(shin, 2000) * (0.04 + 0.5 * (1 - rough))
    spec_col = (metal[:, None] * base + (1 - metal)[:, None] * 0.6) * spec[:, None]
    # crude environment for metals: sky above, ground below
    env = np.where(n[:, 2:3] > 0, np.array([0.45, 0.52, 0.62]), np.array([0.10, 0.09, 0.08]))
    menv = metal[:, None] * base * env * (0.55 + 0.45 * np.abs(n[:, 2:3]))
    out[hit] = np.clip(diff + spec_col + menv, 0, 1)
    return out


def render(items, cam, bg=(1, 1, 1), light_dir=(-0.45, -0.35, 0.82), outline=True, glass_items=None, ssaa=1, srgb=True):
    """Materials are linear (glTF baseColorFactor); the image is sRGB-encoded at the end."""
    W, H = cam.W * ssaa, cam.H * ssaa
    cam2 = Camera(cam.R, cam.eye, cam.ortho, W, H, cam.half_h, cam.fov)

    def gather(its):
        Vs, Ns, Fs, mt, mats = [], [], [], [], []
        off = 0
        for k, (V, F, N, rgba, met, rough) in enumerate(its):
            Vs.append(V)
            Ns.append(N)
            Fs.append(F + off)
            mt.append(np.full(len(F), k))
            rgba = list(rgba) + [1.0] * (4 - len(rgba))
            mats.append(list(rgba) + [met, rough])
            off += len(V)
        if not Vs:
            return None
        return np.vstack(Vs), np.vstack(Ns), np.vstack(Fs), np.concatenate(mt), np.array(mats)

    V, N, F, mt, mats = gather(items)
    px, py, pd = cam2.project(V)
    zb, tid, B1, B2 = _raster(px, py, pd, F, W, H)
    col = _shade(cam2, V, N, F, mt, mats, zb, tid, B1, B2, light_dir, W, H, bg)
    if glass_items:
        g = gather(glass_items)
        if g is not None:
            gV, gN, gF, gmt, gmats = g
            gx, gy, gd = cam2.project(gV)
            gz, gt, gb1, gb2 = _raster(gx, gy, gd, gF, W, H)
            vis = (gt >= 0) & (gz < zb - 1e-4)
            gc = _shade(cam2, gV, gN, gF, gmt, gmats, gz, gt, gb1, gb2, light_dir, W, H, bg)
            a = gmats[gmt[np.maximum(gt, 0)], 3]
            a = np.where(vis, a, 0.0)[:, None]
            col = col * (1 - a) + gc * a
            zb = np.where(vis, gz, zb)
    img = col.reshape(H, W, 3)
    if srgb:
        img = np.where(img <= 0.0031308, 12.92 * img, 1.055 * np.clip(img, 0, None) ** (1 / 2.4) - 0.055)
    if outline:
        z = zb.reshape(H, W)
        zf = np.where(np.isinf(z), 1e6, z)
        scale = np.nanmedian(zf[zf < 1e5]) if (zf < 1e5).any() else 1.0
        dzx = np.abs(np.diff(zf, axis=1, prepend=zf[:, :1]))
        dzy = np.abs(np.diff(zf, axis=0, prepend=zf[:1, :]))
        thr = 0.012 * scale if not cam.ortho else 0.03
        edge = (dzx > thr) | (dzy > thr)
        img[edge] *= 0.35
    if ssaa > 1:
        img = img.reshape(cam.H, ssaa, cam.W, ssaa, 3).mean((1, 3))
    return img


def items_from_parts(parts, materials, skip=(), only=None):
    """Turn {id: Part} (pc12 Part records) into raster items; glass (alpha < 1) goes to a second list."""
    opaque, glass = [], []
    for pid, p in parts.items():
        if pid in skip or (only and not any(pid.startswith(o) for o in only)):
            continue
        for m, mat in p.meshes:
            rgba, met, rough = materials[mat][:3]
            rgba = list(rgba) + [1.0] * (4 - len(rgba))
            it = (m.V, m.F, m.N, rgba, met, rough)
            (glass if rgba[3] < 1 else opaque).append(it)
    return opaque, glass


# ------------------------------------------------------------------------------------------------ fleet additions (everything above: byte-for-byte sf50/raster.py)
VIEWS = {   # name -> (direction from the target to the eye (x aft, y starboard, z up), up)
    "front34": ((-1.0, -0.80, 0.33), (0, 0, 1)), "rear34": ((1.0, 0.85, 0.42), (0, 0, 1)), "side": ((0.0, -1.0, 0.04), (0, 0, 1)),
    "front": ((-1.0, 0.0, 0.05), (0, 0, 1)), "plan": ((0.0, 0.0, 1.0), (-1, 0, 0)), "belly": ((-0.55, 0.65, -0.60), (0, 0, 1)),
    "rear": ((1.0, 0.0, 0.10), (0, 0, 1)), "low34": ((-1.0, -0.65, 0.03), (0, 0, 1)),
}
SUN = (-0.42, -0.52, 0.74)                       # direction to the sun of the check pictures (from ahead, port, high)


def view_camera(parts, view, W, H, fov=26.0, zoom=1.0, target=None):
    """Perspective camera of a named view (VIEWS) or of a direction (x, y, z) that frames the parts; target = point looked at (default the middle), zoom > 1 = closer."""
    V = np.vstack([m.V for p in parts for m, _ in p.meshes])
    lo, hi = V.min(0), V.max(0)
    d, up = VIEWS[view] if isinstance(view, str) else (view, (0, 0, 1))
    d = np.asarray(d, float) / np.linalg.norm(d)
    c = 0.5 * (lo + hi) if target is None else np.asarray(target, float)
    R = Camera._basis(-d, up)
    q = (V - 0.5 * (lo + hi)) @ R.T
    t = np.tan(np.radians(fov) / 2)
    dist = max(np.max(np.abs(q[:, 0]) / (t * W / H) + q[:, 2]), np.max(np.abs(q[:, 1]) / t + q[:, 2])) * 1.04 / zoom
    return Camera.persp(c + d * dist, c, up, fov, W, H)


def _scan(px, py, pd, F, W, H, chunk=4_000_000):
    """Same result as _raster, by rows: every triangle is cut into its pixel rows, every row into its pixels, so large triangles (a close view) cost only what they cover."""
    zb, tid = np.full(W * H, np.inf), np.full(W * H, -1, np.int64)
    B1, B2 = np.zeros(W * H), np.zeros(W * H)
    x, y, d = px[F], py[F], pd[F]
    area = (x[:, 1] - x[:, 0]) * (y[:, 2] - y[:, 0]) - (x[:, 2] - x[:, 0]) * (y[:, 1] - y[:, 0])
    y0, y1 = np.maximum(np.ceil(y.min(1) - 0.5), 0), np.minimum(np.floor(y.max(1) - 0.5), H - 1)
    ok = (d > 0).all(1) & (np.abs(area) > 1e-12) & (x.max(1) >= 0) & (x.min(1) < W) & (y1 >= y0)
    T = np.nonzero(ok)[0]
    if not len(T):
        return zb, tid, B1, B2
    n = (y1[T] - y0[T]).astype(np.int64) + 1
    width = np.minimum(x[T].max(1), W) - np.maximum(x[T].min(1), 0) + 2
    load = np.cumsum(n * width)
    a = 0
    while a < len(T):
        b = max(int(np.searchsorted(load, (load[a - 1] if a else 0.0) + chunk)), a + 1)
        t, m = T[a:b], n[a:b]
        a = b
        k = np.repeat(np.arange(len(t)), m)
        row_ = np.arange(len(k)) - np.repeat(np.cumsum(m) - m, m) + np.repeat(y0[t].astype(np.int64), m)
        Y = row_ + 0.5
        X_, Y_, A_ = x[t], y[t], area[t]
        lo, hi = np.maximum(X_.min(1), 0.0)[k], np.minimum(X_.max(1), float(W))[k]
        ed = []
        for i, j in ((0, 1), (2, 0)):                                            # w2 and w1 as (value at x = 0 of the row, slope in x)
            s = (Y_[:, j] - Y_[:, i]) / A_
            c = ((X_[:, j] - X_[:, i]) / A_)[k] * (Y - Y_[:, i][k]) + (s * X_[:, i])[k]
            ed.append((c, -s[k]))
        (c2, s2), (c1, s1) = ed
        for c, s in ((c2, s2), (c1, s1), (1 - c1 - c2, -s1 - s2)):
            with np.errstate(divide="ignore", invalid="ignore"):
                r = -c / s
            flat = np.abs(s) < 1e-15
            lo = np.where(~flat & (s > 0), np.maximum(lo, r), lo)
            hi = np.where(~flat & (s < 0), np.minimum(hi, r), hi)
            hi = np.where(flat & (c < 0), -1.0, hi)
        i0, i1 = np.maximum(np.ceil(lo - 0.5 - 1e-7), 0).astype(np.int64), np.minimum(np.floor(hi - 0.5 + 1e-7), W - 1).astype(np.int64)
        q = np.maximum(i1 - i0 + 1, 0)
        r = np.repeat(np.arange(len(k)), q)
        if not len(r):
            continue
        ix = np.arange(len(r)) - np.repeat(np.cumsum(q) - q, q) + i0[r]
        w1, w2 = c1[r] + s1[r] * (ix + 0.5), c2[r] + s2[r] * (ix + 0.5)
        tt = t[k[r]]
        D = d[tt]
        dep = 1.0 / np.maximum((1 - w1 - w2) / D[:, 0] + w1 / D[:, 1] + w2 / D[:, 2], 1e-12)
        pix = row_[r] * W + ix
        np.minimum.at(zb, pix, dep)
        win = dep <= zb[pix]
        pw, tw = pix[win], tt[win]
        tid[pw], B1[pw], B2[pw] = tw, w1[win] / D[win, 1] * dep[win], w2[win] / D[win, 2] * dep[win]
    return zb, tid, B1, B2


def _encode(img):
    img = np.clip(img, 0, None)
    return np.clip(np.where(img <= 0.0031308, 12.92 * img, 1.055 * img ** (1 / 2.4) - 0.055), 0, 1)


class Shot:
    """One camera over a set of parts, rasterised once and shaded as often as wanted (other liveries, other looks).

        s = Shot(parts, cam, P, ssaa=2);   img = s.image(layout, palette, att)      # (H, W, 3) float, sRGB
    Lighting: sun with a shadow map, sky and ground as ambient light and as a reflection with a sharp horizon under a clear coat, so that a facet, a break in the normals or a
    dent shows as it would in the app.  share = another Shot of the same parts from about as far away: its joined meshes and shadow map are used again.  zebra=True: parallel stripes instead of the sky (the classic check of surface continuity).  ground = height of the ground plane or None."""

    def __init__(self, parts, cam, P=None, ssaa=2, ground=0.0, sun=SUN, shadow=True, share=None):
        from .kernel import MATERIALS
        self.mats = dict(MATERIALS, **(P.materials if P is not None else {}))
        self.cam, self.ssaa = cam, ssaa
        W, H = cam.W * ssaa, cam.H * ssaa
        self.W, self.H = W, H
        self.c2 = Camera(cam.R, cam.eye, cam.ortho, W, H, cam.half_h, cam.fov)
        self.sun = np.asarray(sun, float) / np.linalg.norm(sun)
        if share is not None:
            self.names, self.stacks = share.names, share.stacks
        else:
            groups = {False: [], True: []}
            self.names = []
            c = np.mean([m.V.mean(0) for p in parts for m, _ in p.meshes], 0)
            pixel = 2 * cam.half_h / H if cam.ortho else 2 * np.tan(cam.fov / 2) * np.linalg.norm(c - cam.eye) / H
            for p in parts:
                for m, mat in p.meshes:
                    if mat.startswith("rivet_row") or (mat == "seam" and pixel > 0.0075):      # as the app: domes only in its shader, panel lines faded out before they break into dots
                        continue
                    rgba = self.mats[mat][0]
                    self.names.append(mat)
                    groups[len(rgba) > 3 and rgba[3] < 1].append((m, len(self.names) - 1))
            self.stacks = {k: self._stack(v) if v else None for k, v in groups.items()}
        self.solid = self._buffer(self.stacks[False])
        self.glass = self._buffer(self.stacks[True])
        if self.glass is not None and self.solid is not None:
            k = self.glass["z"] < self.solid["zb"][self.glass["pix"]] - 1e-4
            self.glass = {n: (v[k] if n != "zb" else v) for n, v in self.glass.items()}
        self.ground = None
        if ground is not None:
            free = np.nonzero(np.isinf(self.solid["zb"]))[0]
            d = self._rays(free)
            o = self.cam.eye if not cam.ortho else self._origins(free)
            t = (ground - o[..., 2]) / np.where(np.abs(d[:, 2]) < 1e-6, 1e-6, d[:, 2])
            k = (t > 0) & (d[:, 2] < -1e-3)
            self.ground = {"pix": free[k], "P": (o if not cam.ortho else o[k]) + t[k, None] * d[k], "V": d[k]}
        self.shade_map = (share.shade_map if share is not None else self._shadow_map(self.stacks[False])) if shadow else None

    def _rays(self, pix):
        x, y = pix % self.W + 0.5, pix // self.W + 0.5
        if self.cam.ortho:
            return np.broadcast_to(-self.cam.R[2], (len(pix), 3))
        f = self.H / (2 * np.tan(self.cam.fov / 2))
        q = np.stack([(x - self.W / 2) / f, -(y - self.H / 2) / f, -np.ones(len(pix))], 1)
        q = q @ self.cam.R
        return q / np.linalg.norm(q, axis=1, keepdims=True)

    def _origins(self, pix):
        x, y = pix % self.W + 0.5, pix // self.W + 0.5
        s = 2 * self.cam.half_h / self.H
        return self.cam.eye + ((x - self.W / 2) * s)[:, None] * self.cam.R[0] - ((y - self.H / 2) * s)[:, None] * self.cam.R[1]

    @staticmethod
    def _stack(ms):
        off, V, N, F, T = 0, [], [], [], []
        for m, k in ms:
            V.append(m.V)
            N.append(m.N)
            F.append(m.F + off)
            T.append(np.full(m.nf, k))
            off += m.nv
        return np.vstack(V), np.vstack(N), np.vstack(F), np.concatenate(T)

    def _buffer(self, ms):
        if ms is None:
            return None
        V, N, F, T = ms
        px, py, pd = self.c2.project(V)
        zb, tid, b1, b2 = _scan(px, py, pd, F, self.W, self.H)
        pix = np.nonzero(tid >= 0)[0]
        t, b1, b2 = tid[pix], b1[pix], b2[pix]
        b0 = 1 - b1 - b2
        f = F[t]
        mix = lambda A: b0[:, None] * A[f[:, 0]] + b1[:, None] * A[f[:, 1]] + b2[:, None] * A[f[:, 2]]
        n = mix(N)
        return {"pix": pix, "P": mix(V), "N": n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9), "mat": T[t], "z": zb[pix], "zb": zb}

    def _shadow_map(self, ms, n=1600):
        V, _, F, _ = ms
        c = 0.5 * (V.min(0) + V.max(0))
        up = (0, 0, 1) if abs(self.sun[2]) < 0.95 else (1, 0, 0)
        cam = Camera.ortho(-self.sun, up, c, 0.52 * np.linalg.norm(np.ptp(V, 0)), n, n)
        px, py, pd = cam.project(V)
        return cam, _scan(px, py, pd, F, n, n)[0].reshape(n, n)

    def lit(self, P, N=None):
        """Share of the sun's disc seen from P (soft over a few texels)."""
        if self.shade_map is None:
            return np.ones(len(P))
        cam, z = self.shade_map
        n = z.shape[0]
        tex = 2 * cam.half_h / n
        Q = P + (N * 3.0 * tex if N is not None else 0.0)
        px, py, d = cam.project(Q)
        out = np.zeros(len(P))
        for dx in (-1.0, 0.0, 1.0):
            for dy in (-1.0, 0.0, 1.0):
                i, j = np.clip((py + dy).astype(int), 0, n - 1), np.clip((px + dx).astype(int), 0, n - 1)
                out += z[i, j] > d - 1.5 * tex
        return out / 9.0

    def sky(self, r, rough=0.0, zebra=False):
        """Light from direction r (n, 3), blurred by roughness."""
        e = r[:, 2]
        if zebra:
            s = 0.5 + 0.5 * np.sin(38.0 * np.arcsin(np.clip(0.75 * e + 0.45 * r[:, 1] + 0.25 * r[:, 0], -1, 1)))
            return np.repeat((np.clip((s - 0.42) / 0.16, 0, 1) * 1.1)[:, None], 3, 1)
        w = 0.012 + 0.9 * np.asarray(rough) ** 2
        k = np.clip(0.5 + e / (2 * w), 0, 1)
        k = (k * k * (3 - 2 * k))[:, None]
        up = np.clip(e, 0, 1)[:, None] ** 0.6
        a = np.array([0.80, 0.88, 0.97]) * (1 - up) + np.array([0.20, 0.36, 0.66]) * up
        g = np.array([0.30, 0.285, 0.26]) * (0.75 + 0.25 * np.clip(-e, 0, 1)[:, None])
        return k * a + (1 - k) * g

    def _light(self, b, V, base, metal, rough, coat, zebra):
        """Colour leaving the surface points of a buffer toward the eye."""
        N = b["N"].copy()
        back = np.sum(N * V, 1) > 0
        N[back] *= -1
        ndv = np.clip(-np.sum(N * V, 1), 1e-3, 1)
        ndl = np.clip(N @ self.sun, 0, 1)
        sh = np.where(ndl > 0, self.lit(b["P"], N), 0.0) if not zebra else np.ones(len(N))
        up = 0.5 + 0.5 * N[:, 2:3]
        amb = up * np.array([0.40, 0.48, 0.62]) + (1 - up) * np.array([0.20, 0.19, 0.17])
        near = np.clip(b["P"][:, 2] / 0.9, 0.0, 1.0)[:, None]                                   # the ground under the aircraft is in shade
        amb = amb * np.where(N[:, 2:3] < 0, 0.55 + 0.45 * near, 1.0)
        R = V - 2 * np.sum(V * N, 1)[:, None] * N
        h = self.sun - V
        h /= np.maximum(np.linalg.norm(h, axis=1, keepdims=True), 1e-9)
        ndh, vdh = np.clip(np.sum(N * h, 1), 0, 1), np.clip(-np.sum(V * h, 1), 0, 1)

        def ggx(r):
            a2 = np.maximum(r, 0.04) ** 4
            return np.minimum(a2 / (np.pi * (ndh ** 2 * (a2 - 1) + 1) ** 2) / np.maximum(4 * np.maximum(ndl, ndv), 0.05), 60.0)
        F0 = 0.04 * (1 - metal)[:, None] + metal[:, None] * base
        F = F0 + (1 - F0) * ((1 - vdh) ** 5)[:, None]
        Fe = F0 + (np.maximum(1 - rough, 0.04)[:, None] - F0).clip(0) * ((1 - ndv) ** 5)[:, None]
        out = (1 - metal)[:, None] * base * (amb + 2.3 * (ndl * sh)[:, None] / np.pi * np.array([1.0, 0.96, 0.88]) * 1.35)
        out += F * (ggx(rough) * ndl * sh)[:, None] * 2.3 + Fe * self.sky(R, rough, zebra) * (1 - 0.35 * rough)[:, None]
        Fc = coat * (0.04 + 0.96 * (1 - ndv) ** 5)
        out = out * (1 - Fc)[:, None] + Fc[:, None] * self.sky(R, 0.03, zebra) * (0.75 + 0.25 * near)
        out += (coat * 0.05 * ggx(np.full(len(N), 0.10)) * ndl * sh)[:, None] * 2.0
        if zebra:
            out = 0.12 * base + 0.75 * self.sky(R, 0.0, True)
        return out

    def _paint(self, b, layout, palette, att, V):
        """Base colour, metallic, roughness, clear coat of a buffer's pixels."""
        from . import livery
        n = len(b["pix"])
        base, metal, rough, coat, alpha = np.zeros((n, 3)), np.zeros(n), np.zeros(n), np.zeros(n), np.ones(n)
        table = dict(self.mats, **(livery.materials_of(palette) if palette else {}))
        for k in np.unique(b["mat"]):
            s = b["mat"] == k
            name = self.names[k]
            rgba, met, rgh, *ext = table[name]
            ext = ext[0] if ext else {}
            base[s], metal[s], rough[s], coat[s] = rgba[:3], met, rgh, ext.get("clearcoat", 0.0)
            alpha[s] = rgba[3] if len(rgba) > 3 else 1.0
            if layout is not None and palette and name.startswith(("livery_", "rivet_row")):
                P = att.level(b["P"][s]) if att is not None else b["P"][s]
                h = 0.5 * (2 * self.cam.half_h / self.H if self.cam.ortho else b["z"][s] * 2 * np.tan(self.cam.fov / 2) / self.H)
                base[s], metal[s], rough[s] = livery.shade(layout, palette, P, "plan" if name == "livery_plan" else "side", h)
        return base, metal, rough, coat, alpha

    def image(self, layout=None, palette=None, att=None, zebra=False, exposure=0.60):
        """Shade -> (H, W, 3) float in 0..1, sRGB.  Without a layout the livery_* skins are in the palette's upper slot (no palette: their plain factor)."""
        n = self.W * self.H
        col = np.zeros((n, 3))
        out = np.isinf(self.solid["zb"]) if self.solid is not None else np.ones(n, bool)
        k = np.nonzero(out)[0]
        d = self._rays(k)
        e = np.clip(d[:, 2:3], 0, 1) ** 0.6
        col[k] = np.array([0.98, 1.10, 1.22]) * (1 - e) + np.array([0.40, 0.62, 1.00]) * e
        if self.ground is not None and len(self.ground["pix"]):
            g = self.ground
            fade = np.exp(-np.linalg.norm(g["P"] - self.cam.eye, axis=1) / 260.0)[:, None] if not self.cam.ortho else 1.0
            c = np.array([0.42, 0.40, 0.365]) * (0.36 + 0.90 * self.lit(g["P"])[:, None])
            col[g["pix"]] = fade * c + (1 - fade) * np.array([0.94, 1.02, 1.10])
        if self.solid is not None:
            b = self.solid
            V = self._rays(b["pix"])
            base, metal, rough, coat, _ = self._paint(b, layout, palette, att, V)
            col[b["pix"]] = self._light(b, V, base, metal, rough, coat, zebra)
        if self.glass is not None and len(self.glass["pix"]):
            b = self.glass
            V = self._rays(b["pix"])
            base, metal, rough, coat, alpha = self._paint(b, None, palette, att, V)
            c = self._light(b, V, base, metal, rough, np.ones(len(base)), zebra)
            col[b["pix"]] = col[b["pix"]] * (1 - alpha)[:, None] + c * np.maximum(alpha, 0.0)[:, None] + (1 - alpha)[:, None] * c * 0.55
        col = col * exposure
        col = np.where(col > 0.75, 0.75 + 0.25 * np.tanh((col - 0.75) / 0.25), col)          # soft shoulder: a white wing keeps its shading
        img = _encode(col).reshape(self.H, self.W, 3)
        if self.ssaa > 1:
            img = img.reshape(self.cam.H, self.ssaa, self.cam.W, self.ssaa, 3).mean((1, 3))
        return img


def _pil(img):
    from PIL import Image
    return Image.fromarray(np.uint8(np.clip(img, 0, 1) * 255 + 0.5))


def shown(parts, level="L0"):
    """Parts drawn at a level: the far shape for 'L3', else everything but it."""
    return [p for p in parts if (p.lod == "L3") == (level == "L3") and p.meshes]


def sheet(parts, path, P=None, views=("front34", "rear34", "side", "front", "plan", "belly"), size=(760, 430), cols=2, palette=None, level="L0", ssaa=None, zoom=1.0, target=None,
          layout=None, att=None, zebra=False, fov=26.0, ground=0.0):
    """Check picture of a built type: the named views (or directions, or {view, zoom, target, fov} dicts) in one JPEG.  palette = name in livery.PALETTES, layout = a livery.Layout painted per pixel
    (att = the attitude the parts were posed with); without a layout the skins are one colour.  level 'L0' | 'L3' (the far shape); zebra = stripe reflections; ssaa = samples per pixel side (None: 2,
    in a fast build 1).  About 6 s of one CPU per view at ssaa 2.  -> path"""
    from PIL import Image, ImageDraw
    from .kernel import fast
    use = shown(parts, level)
    W, H = size
    ssaa = ssaa or (1 if fast() else 2)
    rows = int(np.ceil(len(views) / cols))
    img, first = Image.new("RGB", (cols * W, rows * H), (255, 255, 255)), {}
    for k, v in enumerate(views):
        q = dict(v) if isinstance(v, dict) else {"view": v}
        name = q.get("name", q["view"])
        cam = view_camera(use, q["view"], W, H, fov=q.get("fov", fov), zoom=q.get("zoom", zoom), target=q.get("target", target))
        below = cam.eye[2] < (ground or 0.0)
        far = q.get("zoom", zoom) < 2.2
        s = Shot(use, cam, P, ssaa, ground=None if below else ground, share=first.get(far))
        first.setdefault(far, s)
        a = s.image(layout, palette, att, zebra=zebra)
        x, y = (k % cols) * W, (k // cols) * H
        img.paste(_pil(a), (x, y))
        ImageDraw.Draw(img).text((x + 8, y + 6), str(name), fill=(20, 24, 30))
    img.save(path, quality=93)
    return path


def shade_parts(parts, cam, layout, palette, att, P=None, ssaa=2):
    """The parts with the livery evaluated per pixel by livery.shade on livery_side, livery_plan and rivet_row_* (rest position of the pixel, taken back to level axes by att), h = half
    the pixel's footprint.  -> (H, W, 3) float image.  For several liveries from one camera use Shot."""
    return Shot(parts, cam, P, ssaa).image(layout, palette, att)
