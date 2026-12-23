#!/usr/bin/env python3
"""Surroundings of the airport inside the 23.5 km2 extent: generic buildings, trees and the service road -> data/sha_surroundings.js / .json (+ data/SOURCES_surroundings.json).

Nothing here is surveyed. What steers it (both already in the repository):
  data/sha_airport.json     OpenStreetMap context (roads, rail, water, 401 building outlines), aerodrome, extent, runways (ODbL)
  data/sha_ground_s2.js     Sentinel-2 colour hint, 10 m
and the rule: where the 10 m colour shows the stripes of housing rows, bright or blue roofs, or green, a GENERIC slab, hall, small house or tree is put
there (src inf); size, height, roof and facade are chosen by rule and seed. Every object stays off roads, rail, water, mapped buildings and the
aerodrome, and below the obstacle limitation surfaces of both runways (Annex 14 / MH 5001 code 4 values: approach 2 % from 60 m before the threshold,
transitional 1:7, inner horizontal 45 m to 4 km, conical 5 %).
The service road inside the fence follows the bright ridge of the 10 m picture where there is one within 45 m of the aerodrome boundary, else it runs 15 m
inside it (inf).
Areas without mapped buildings get the same generic fill whatever they are: the file does not know and does not say what stands there.

  python3 -I tools/terrain/build_surroundings.py [--check] [--picture out/film/surroundings/plan.png]
"""
import argparse, base64, io, json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

HERE = os.path.dirname(os.path.abspath(__file__)); APP = os.path.normpath(os.path.join(HERE, '../..')); DATA = os.path.join(APP, 'data')
RES = 2.5; SEED = 20261110
ROAD_W = dict(motorway=24, trunk=21, primary=17, secondary=13, tertiary=9, motorway_link=8, trunk_link=8, primary_link=7, secondary_link=7, tertiary_link=6)   # (js/world/ground.js)
WATER_W = dict(river=16, canal=10, stream=5, ditch=3, drain=3)


def js_global(name):
    s = open(os.path.join(DATA, name), encoding='utf8').read(); i = s.index('{', s.index('=')); return json.loads(s[i:s.rindex('}') + 1])


def road_width(r):
    try: n = int(r.get('lanes') or 0)
    except ValueError: n = 0
    return max(6, n * 3.5 + (3 if r['class'] in ('motorway', 'trunk') else 1)) if n > 0 else ROAD_W.get(r['class'], 8)


drawn = lambda r: not (r.get('tunnel') and r['tunnel'] != 'no') and not (r.get('layer') is not None and float(r['layer']) < 0)


class Field:
    """a raster over the hint's rectangle, RES metres"""
    def __init__(self, rect): self.x0, self.z0 = rect[0], rect[1]; self.W, self.H = int(round(rect[2] / RES)), int(round(rect[3] / RES))
    def px(self, p): return ((p[0] - self.x0) / RES, (p[1] - self.z0) / RES)
    def mask(self, polys=(), lines=()):
        im = Image.new('L', (self.W, self.H), 0); d = ImageDraw.Draw(im)
        for p in polys:
            if len(p) > 2: d.polygon([self.px(q) for q in p], fill=255)
        for pts, w in lines:
            if len(pts) > 1:
                d.line([self.px(q) for q in pts], fill=255, width=max(1, int(round(w / RES))), joint='curve')
                r = w / RES / 2
                for q in pts: x, y = self.px(q); d.ellipse([x - r, y - r, x + r, y + r], fill=255)
        return np.asarray(im) > 0
    def grow(self, m, metres): return nd.distance_transform_edt(~m) * RES <= metres
    def at(self, a, x, z):
        i = np.clip(((np.asarray(x) - self.x0) / RES).astype(int), 0, self.W - 1); j = np.clip(((np.asarray(z) - self.z0) / RES).astype(int), 0, self.H - 1); return a[j, i]


def runway_ends(A):
    """[(threshold xz, unit vector outwards)] of all four ends"""
    out = []
    for r in A['runways']:
        E = r['ends']; a, b = np.array(E[0]['end']['xz'], float), np.array(E[1]['end']['xz'], float); u = (b - a) / np.linalg.norm(b - a); out += [(a, -u, b), (b, u, a)]
    return out


def height_limit(A, x, z):
    """the lowest obstacle limitation surface above the aerodrome at (x, z), metres above the ground (arrays)"""
    x = np.asarray(x, float); z = np.asarray(z, float); lim = np.full(x.shape, 145.0); inner = np.full(x.shape, 1e9)
    for thr, u, other in runway_ends(A):
        q = np.stack([x - thr[0], z - thr[1]], -1); s = q @ u; t = np.abs(q @ np.array([-u[1], u[0]])); L = np.linalg.norm(other - thr)
        beyond = s - 60; half = 150 + 0.15 * np.maximum(beyond, 0); h = np.where(beyond < 3000, 0.02 * beyond, 60 + 0.025 * (beyond - 3000))
        side = np.maximum(t - half, 0) / 7.0
        ap = np.where(beyond > 0, h + side, 1e9); lim = np.minimum(lim, np.where(beyond > 0, ap, 1e9))
        along = (s <= 60) & (s > -L - 60); lim = np.minimum(lim, np.where(along, np.maximum(t - 150, 0) / 7.0, 1e9))
        inner = np.minimum(inner, np.hypot(np.maximum(np.maximum(s, -L - s), 0), t))
    return np.minimum(lim, np.where(inner < 4000, 45.0, 45 + 0.05 * (inner - 4000)))


def build(picture=None):
    A = json.load(open(os.path.join(DATA, 'sha_airport.json'), encoding='utf8')); S = js_global('sha_ground_s2.js'); C = A['context']; F = Field(S['rect']); rng = np.random.default_rng(SEED)
    raw = np.asarray(Image.open(io.BytesIO(base64.b64decode(S['png']))).convert('RGBA')).astype(float) / 255; valid10 = raw[..., 3] > 0.5
    lin = np.where(raw[..., :3] <= 0.04045, raw[..., :3] / 12.92, ((raw[..., :3] + 0.055) / 1.055) ** 2.4) * 0.5
    fill = nd.distance_transform_edt(~valid10, return_distances=False, return_indices=True); lin = lin[fill[0], fill[1]]
    up = lambda a, o=1: np.clip(nd.zoom(a, 4, order=o, grid_mode=True, mode='nearest'), 0, None)[:F.H, :F.W]
    rho = np.stack([up(lin[..., k], 3) for k in range(3)], -1); L = rho.mean(-1); r, g, b = rho[..., 0], rho[..., 1], rho[..., 2]
    # ---- masks
    ext = F.mask([A['extent']['ring']]); aero = F.mask(A['aerodrome']['rings'])
    road = F.mask(lines=[(l, road_width(w)) for w in C['roads'] if drawn(w) for l in w['lines']])
    wide = F.mask(lines=[(l, road_width(w)) for w in C['roads'] if drawn(w) and w['class'] in ('motorway', 'trunk', 'motorway_link', 'trunk_link') for l in w['lines']]); wide = ~F.grow(~F.grow(wide, 24), 24 - 6)   # the whole corridor of a trunk road: its lanes, verges and what lies between them
    rail = F.mask(lines=[(l, 5) for w in C['rail'] if w['railway'] == 'rail' and drawn(w) for l in w['lines']])
    water = F.mask([w['ring'] for w in C['water_areas']], [(l, WATER_W.get(w['waterway'], 4)) for w in C['water_lines'] if not (w.get('tunnel') and w['tunnel'] != 'no') for l in w['lines']])
    ditch = F.mask(lines=[(l, 4) for w in C['water_lines'] if w['waterway'] in ('ditch', 'drain') for l in w['lines']])
    mapped = F.mask([x['ring'] for x in C['buildings']] + [x['ring'] for x in A['buildings']])
    B3 = json.load(open(os.path.join(DATA, 'sha_buildings3d.json'), encoding='utf8')); extra = []
    for k in ('parts', 'hangars'):
        for q in B3.get(k, []):
            for pl in (q.get('polys') or [[q['ring']]] if q.get('ring') or q.get('polys') else []): extra.append(pl[0] if isinstance(pl[0][0], (list, tuple)) else pl)
    mapped |= F.mask(extra)
    pave = F.mask([p['ring'] for k in ('runway', 'taxiway', 'taxiway_shoulders', 'runway_shoulders_blast_pads') for p in A['surfaces'].get(k, [])] + [a['ring'] for a in A['aprons']])
    d_aero = nd.distance_transform_edt(~aero) * RES
    J, I = np.mgrid[0:F.H, 0:F.W]; X = F.x0 + (I + 0.5) * RES; Z = F.z0 + (J + 0.5) * RES; lim = height_limit(A, X, Z)
    no = ~ext | aero | wide | F.grow(road, 5) | F.grow(rail, 7) | F.grow(water, 7) | F.grow(mapped, 6) | F.grow(pave, 25) | (d_aero < 10)
    occ = no.copy(); BLD = []
    green = (g - 0.5 * (r + b)) / (L + 0.01); woods = np.clip((green - 0.10) / 0.16, 0, 1) * np.clip((0.115 - L) / 0.05, 0, 1)
    # ---- one template placed greedily: score(x, z, yaw) from sample points, best first, never overlapping
    def place(kind, field_in, field_out, w, d, yaws, thr, step, gap, mk, gate=None, extend=0, half=False):
        """yaws: angles (deg) of the long axis against x; field_in is averaged over the rectangle, field_out over the strip north of it"""
        cand = []
        zz, xx = np.mgrid[F.z0 + 10:F.z0 + F.H * RES - 10:step, F.x0 + 10:F.x0 + F.W * RES - 10:step]; xx = xx.ravel(); zz = zz.ravel(); ok = ~F.at(occ, xx, zz) & (F.at(gate, xx, zz) if gate is not None else True); xx, zz = xx[ok], zz[ok]
        for yaw in yaws:
            if not len(xx): break
            c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw)); U = np.linspace(-w / 2 + 2, w / 2 - 2, max(3, int(w / 8))); V = np.linspace(-d / 2 + 1.5, d / 2 - 1.5, max(2, int(d / 6))); sc = np.zeros(len(xx)); n = 0
            for u in U:
                for v in V: sc += nd.map_coordinates(field_in, [(zz + u * s + v * c - F.z0) / RES - .5, (xx + u * c - v * s - F.x0) / RES - .5], order=1); n += 1
            sc /= n
            if field_out is not None:
                so = np.zeros(len(xx)); vn = -(d / 2 + 9) if c > 0 else d / 2 + 9
                for u in U: so += nd.map_coordinates(field_out, [(zz + u * s + vn * c - F.z0) / RES - .5, (xx + u * c - vn * s - F.x0) / RES - .5], order=1)
                sc -= so / len(U)
            k = sc > thr; cand += list(zip(sc[k], xx[k], zz[k], [yaw] * int(k.sum())))
        cand.sort(reverse=True); placed = 0
        for sc, x, z, yaw in cand:
            c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw)); W = w
            def free(x, z, W, g=0.0):
                uu, vv = np.meshgrid(np.linspace(-W / 2 - g, W / 2 + g, max(3, int(W / 3))), np.linspace(-d / 2 - g, d / 2 + g, max(3, int(d / 3)))); return not F.at(occ, x + uu * c - vv * s, z + uu * s + vv * c).any()
            if F.at(occ, x, z) or not free(x, z, W): continue
            b0 = mk(x, z, yaw, W, d, sc)
            if b0 is None: continue
            BLD.append(b0); placed += 1; W, D = b0['w'] + 2 * gap[0], b0['d'] + 2 * gap[1]
            n = int(max(W, D) / RES) // 2 + 3; ci, cj = int((x - F.x0) / RES), int((z - F.z0) / RES); sl = (slice(max(cj - n, 0), cj + n), slice(max(ci - n, 0), ci + n)); dx, dz = X[sl] - x, Z[sl] - z
            occ[sl] |= (np.abs(dx * c + dz * s) < W / 2) & (np.abs(-dx * s + dz * c) < D / 2)
        return placed
    stat = {}
    col = lambda x, z: F.at(rho, x, z)
    hmax = lambda x, z, w: float(F.at(lim, np.array([x, x - w / 2, x + w / 2, x, x]), np.array([z, z, z, z - w / 2, z + w / 2])).min()) - 2
    # 1. halls: bright neutral or blue roofs
    bright = ((L > 0.20) & (b > 0.90 * r)) | ((b > 1.22 * r) & (L > 0.085)); bright = nd.binary_opening(bright, iterations=2).astype(float) - (~bright & (L > 0)) * 0.0
    def hall(x, z, yaw, w, d, sc):
        c = col(x, z); h = min(7.5 + 0.045 * d + 3.5 * rng.random(), hmax(x, z, w)); blue = c[2] > 1.18 * c[0]; return None if h < 5 else dict(x=x, z=z, yaw=yaw, w=w * 0.97, d=d * 0.97, h=h, t='hall', roof=1 if blue else 0, tone=float(np.clip(c.mean() / 0.30, 0.45, 1.0)))
    YA = range(0, 180, 9)
    for w, d in ((110, 60), (80, 42), (60, 30), (44, 24), (30, 18)): stat[f'hall {w}x{d}'] = place('hall', bright, None, w, d, YA, 0.86 if w > 50 else 0.9, 7.5 if w > 50 else 5, (3, 3), hall)
    # 2. housing rows: a roof line and its shadow north of it, along the local direction of the stripes
    Lh = L - nd.gaussian_filter(L, 26 / RES); Lh = np.clip(Lh, -0.05, 0.05); red = np.clip((r - 1.12 * g) * 20, 0, 1)
    f = nd.gaussian_filter(L, 4 / RES); gx, gz = nd.sobel(f, 1), nd.sobel(f, 0); sg = 45 / RES; Jxx, Jzz, Jxz = (nd.gaussian_filter(q, sg) for q in (gx * gx, gz * gz, gx * gz))
    ori = np.degrees(0.5 * np.arctan2(2 * Jxz, Jxx - Jzz)) + 90; coh = np.hypot(Jxx - Jzz, 2 * Jxz) / (Jxx + Jzz + 1e-12); ori = (ori + 90) % 180 - 90      # direction of the stripes against x, -90..90
    stripes = (coh > 0.22) & (np.abs(ori) < 48) & (woods < 0.6) & (L < 0.21)
    def slab(x, z, yaw, w, d, sc):
        c = col(x, z); lm = hmax(x, z, w); isred = F.at(nd_red, x, z) > 0.25; dark = F.at(dk, x, z)
        n = 6 if isred else int(rng.choice([5, 6, 6, 7, 11, 11, 12, 14], p=[.1, .2, .2, .15, .12, .1, .08, .05])) if dark < 0.55 else int(rng.choice([7, 9, 11, 12, 14]))
        if isred and rng.random() < 0.25: n = 5
        h = n * 2.9 + 0.8
        if h > lm: n = int((lm - 0.8) / 2.9); h = n * 2.9 + 0.8
        if n < 3: return None
        return dict(x=x, z=z, yaw=yaw, w=w * (0.9 + 0.12 * rng.random()), d=11.5 + 1.5 * rng.random() + (2 if n > 8 else 0), h=h, t='slab', roof=(2 if isred else 3) if n < 8 and (isred or rng.random() < 0.35) else 4, tone=float(np.clip(c.mean() / 0.11, 0.5, 1.3)))
    nd_red = nd.gaussian_filter(red, 20 / RES); dk = np.clip(1 - nd.minimum_filter(nd.gaussian_filter(L, 1.5), 12) / 0.045, 0, 1)
    for wS, thr in ((62, 0.013), (44, 0.013), (62, 0.008), (44, 0.008), (28, 0.012)):
        for q0 in range(-48, 48, 6):
            gate = stripes & (np.abs(ori - q0 - 3) < 5); key = f'slab {wS}'
            if gate.sum() > 200: stat[key] = stat.get(key, 0) + place('slab', Lh, Lh, wS, 11, (q0, q0 + 3, q0 + 6), thr, 3.75, (3, 4.5), slab, gate)
    # 3. everything else that is neither green nor bare: small buildings and offices, thinly
    grain = nd.gaussian_filter(np.abs(Lh), 25 / RES); town = (woods < 0.35) & (grain > 0.008) & ext & ~aero & (green < 0.16)
    # (they stand along the nearest road)
    im = Image.new('F', (F.W, F.H), -1.0); dr = ImageDraw.Draw(im)
    for w in C['roads']:
        if drawn(w):
            for l in w['lines']:
                for a, c in zip(l, l[1:]): dr.line([F.px(a), F.px(c)], fill=math.degrees(math.atan2(c[1] - a[1], c[0] - a[0])) % 90, width=3)
    ra = np.asarray(im); ix = nd.distance_transform_edt(ra < 0, return_distances=False, return_indices=True); ra = ra[ix[0], ix[1]]; ra = np.where(stripes, ori % 90, ra)
    def small(x, z, yaw, w, d, sc):
        lm = hmax(x, z, w); q = rng.random()
        if w > 20 and F.at(dk, x, z) > 0.62 and lm > 26 and q < 0.8: n = int(rng.choice([9, 11, 11, 12, 14])); return dict(x=x, z=z, yaw=yaw if yaw < 45 else yaw - 90, w=24 + 6 * rng.random(), d=17 + 4 * rng.random(), h=min(n * 2.95 + 1, lm), t='tower', roof=4, tone=0.8 + 0.4 * rng.random())
        n = 0; n = int(rng.choice([2, 3, 3, 4, 5, 6])) if q < 0.82 or w < 28 else int(rng.choice([8, 9, 10, 12])); h = min(n * 3.4 + 0.6, lm); return None if h < 5 else dict(x=x, z=z, yaw=yaw, w=w * (0.85 + 0.2 * rng.random()), d=d * (0.85 + 0.2 * rng.random()), h=h, t='office' if n > 6 else 'low', roof=4 if n > 3 or q < 0.5 else (2 if q < 0.65 else 3), tone=0.8 + 0.4 * rng.random())
    noise = nd.gaussian_filter(rng.random((F.H, F.W)), 2); noise = (noise - noise.mean()) / noise.std() * 0.012
    for w, d in ((36, 18), (24, 14), (15, 11)):
        for q0 in range(0, 90, 15):
            stat[f'small {w}'] = stat.get(f'small {w}', 0) + place('small', Lh + noise, None, w, d, (q0 + 7.5, q0 + 97.5), 0.010, 7.5, (5, 6), small, town & (np.abs(ra - q0 - 7.5) <= 7.5))
    # ---- trees: probability from the green of the picture, on a jittered grid; belts along the fence, roads and banks
    hard = ~ext | F.grow(road, 1.5) | (wide & (L > 0.075)) | F.grow(rail, 5) | water | mapped | F.grow(pave, 12) | (aero & (F.at(d_aero, X, Z) >= 0))
    blk = np.zeros((F.H, F.W), bool)
    for q in BLD:
        c, s = math.cos(math.radians(q['yaw'])), math.sin(math.radians(q['yaw'])); n = int(max(q['w'], q['d']) / RES) // 2 + 3; ci, cj = int((q['x'] - F.x0) / RES), int((q['z'] - F.z0) / RES); sl = (slice(max(cj - n, 0), cj + n), slice(max(ci - n, 0), ci + n)); dx, dz = X[sl] - q['x'], Z[sl] - q['z']
        blk[sl] |= (np.abs(dx * c + dz * s) < q['w'] / 2 + 2.2) & (np.abs(-dx * s + dz * c) < q['d'] / 2 + 2.2)
    hard |= blk; d_road = nd.distance_transform_edt(~road) * RES; d_wat = nd.distance_transform_edt(~(water & ~ditch)) * RES; soil = (L > 0.17)
    # (the picture's green is also grass: lawns are lighter than tree crowns, S2 class medians 0.033 against about 0.07)
    crown = np.clip((green - 0.08) / 0.14, 0, 1) * np.clip((0.085 - nd.gaussian_filter(L, 1.2)) / 0.030, 0, 1)
    belt = np.maximum(np.where((d_road > 2) & (d_road < 8), 0.75, 0), np.maximum(np.where((d_wat > 1.5) & (d_wat < 13), 0.8, 0), np.where((d_aero > 9) & (d_aero < 26), 0.9, 0))) * np.where(soil, 0.45, 1) * np.where(green > 0.02, 1, 0.6)
    yard = np.where(town | stripes, 0.30, 0) + np.where(nd_red > 0.2, 0.14, 0) + np.where((town | stripes) & (green > 0.03), 0.16, 0)
    prob = np.where(hard, 0, np.maximum(np.maximum(crown * 0.97, belt), yard)); g0 = 7.9
    nx, nz = int(F.W * RES / g0), int(F.H * RES / g0); jj, ii = np.mgrid[0:nz, 0:nx]; tx = F.x0 + (ii + 0.5 * (jj % 2) + 0.5 + 0.72 * (rng.random(ii.shape) - 0.5)) * g0; tz = F.z0 + (jj + 0.5 + 0.72 * (rng.random(ii.shape) - 0.5)) * g0
    tx, tz = tx.ravel(), tz.ravel(); p = F.at(prob, tx, tz) * ((tx > F.x0) & (tx < F.x0 + F.W * RES) & (tz < F.z0 + F.H * RES)); k = rng.random(len(tx)) < p; tx, tz = tx[k], tz[k]; wood = F.at(nd.gaussian_filter(crown, 5), tx, tz)
    th = np.clip(rng.normal(8.8, 2.2, len(tx)) + 2.6 * wood, 3.6, 14.2); th = np.minimum(th, F.at(lim, tx, tz) - 1.0); k = th > 3.0; tx, tz, th, wood = tx[k], tz[k], th[k], wood[k]
    # bushes between them along the fence and the banks
    g1 = 6.1; sx = F.x0 + (rng.random(int(F.W * RES / g1) * int(F.H * RES / g1))) * F.W * RES; sz = F.z0 + rng.random(len(sx)) * F.H * RES; p = F.at(np.where(hard, 0, np.where(((d_wat > 1.5) & (d_wat < 9)) | ((d_aero > 9) & (d_aero < 24)), 0.7, 0)), sx, sz); k = rng.random(len(sx)) < p; sx, sz = sx[k], sz[k]; sh = np.minimum(3.0 + 1.6 * rng.random(len(sx)) ** 2, F.at(lim, sx, sz) - 1.0); k = sh >= 3.0; tx, tz, th, wood = np.r_[tx, sx[k]], np.r_[tz, sz[k]], np.r_[th, sh[k]], np.r_[wood, np.zeros(int(k.sum()))]
    ring = max(A['aerodrome']['rings'], key=len); svc = service_road(F, ring, L, pave, water, mapped)
    picture and draw(picture, F, rho, BLD, tx, tz, svc, A)
    return A, S, BLD, (tx, tz, th, wood), svc, stat, lim, F


def service_road(F, ring, L, pave, water, mapped):
    P = np.array(ring + [ring[0]], float); d = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; s = np.arange(0, d[-1], 10.0); x, z = np.interp(s, d, P[:, 0]), np.interp(s, d, P[:, 1])
    tx, tz = np.gradient(nd.gaussian_filter1d(x, 3, mode='wrap')), np.gradient(nd.gaussian_filter1d(z, 3, mode='wrap')); l = np.hypot(tx, tz) + 1e-9; nx, nz = -tz / l, tx / l
    area = 0.5 * np.sum(P[:-1, 0] * P[1:, 1] - P[1:, 0] * P[:-1, 1]); sg = 1 if area > 0 else -1; off = np.arange(12, 96, 2.5); base = nd.gaussian_filter(L, 2.0) - nd.gaussian_filter(L, 14.0)
    M = np.stack([np.where(F.at(pave | water, x + sg * nx * o, z + sg * nz * o), -0.03, F.at(base, x + sg * nx * o, z + sg * nz * o)) for o in off], 1)
    n, m = M.shape; best = M[0].copy(); back = np.zeros((n, m), int)      # dynamic programme: the offset changes by at most one step (2.5 m) per 10 m
    for i in range(1, n):
        c = np.stack([np.r_[-9, best[:-1] - 0.002], best, np.r_[best[1:] - 0.002, -9]]); back[i] = c.argmax(0) - 1; best = c.max(0) + M[i]
    k = int(best.argmax()); path = [k]
    for i in range(n - 1, 0, -1): k = int(np.clip(k + back[i, k], 0, m - 1)); path.append(k)
    path = np.array(path[::-1]); v = nd.gaussian_filter1d(M[np.arange(n), path], 4, mode='wrap'); clear = nd.gaussian_filter1d(((v > 0.006) & (off[path] < 45)).astype(float), 4, mode='wrap'); o = nd.gaussian_filter1d(clear * off[path] + (1 - clear) * 15.0, 4, mode='wrap')
    X, Z = nd.gaussian_filter1d(x + sg * nx * o, 1.5, mode='wrap'), nd.gaussian_filter1d(z + sg * nz * o, 1.5, mode='wrap'); good = ~F.at(F.grow(pave | water | mapped, 4), X, Z); runs = []; lab, k = nd.label(good)
    for i in range(1, k + 1):
        q = np.where(lab == i)[0]
        if len(q) >= 12: runs.append([[round(float(X[j]), 1), round(float(Z[j]), 1)] for j in q[::2]])
    return runs


def draw(path, F, rho, BLD, tx, tz, svc, A):
    im = Image.fromarray((np.clip(rho * 2.6, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).resize((F.W, F.H)); d = ImageDraw.Draw(im); col = dict(hall=(255, 255, 0), slab=(255, 80, 60), low=(255, 160, 255), office=(80, 220, 255), tower=(255, 255, 255))
    for x, z in zip(tx, tz): a, b = F.px((x, z)); d.ellipse([a - 1, b - 1, a + 1, b + 1], fill=(0, 255, 0))
    for q in BLD:
        c, s = math.cos(math.radians(q['yaw'])), math.sin(math.radians(q['yaw'])); d.polygon([F.px((q['x'] + u * q['w'] / 2 * c - v * q['d'] / 2 * s, q['z'] + u * q['w'] / 2 * s + v * q['d'] / 2 * c)) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))], outline=col[q['t']])
    for l in svc: d.line([F.px(p) for p in l], fill=(255, 255, 255), width=2)
    im.save(path)


# ---------------------------------------------------------------------------------------------- packing
KINDS = ['slab', 'hall', 'low', 'office', 'tower']
def pack(BLD, trees, rect):
    """buildings: 10 bytes each: uint16 x, z (0.1 m from the rectangle's corner), uint8 yaw (180 / 256 deg), w (0.5 m), d (0.5 m), h (0.25 m), kind | roof << 3, tone (1/200);
    trees: 4 bytes each: uint16 x, uint8 dz to the one before (0.5 m) after sorting ... written plainly: uint16 x (0.12 m), uint16 z (0.12 m) | uint8 height (0.1 m, 0..255) as planes"""
    b = np.zeros((len(BLD), 10), np.uint8)
    for i, q in enumerate(BLD):
        X, Z = int(round((q['x'] - rect[0]) * 10)), int(round((q['z'] - rect[1]) * 9)); b[i] = [X & 255, X >> 8, Z & 255, Z >> 8, int(round((q['yaw'] % 180) / 180 * 256)) & 255, min(255, round(q['w'] * 2)), min(255, round(q['d'] * 2)), min(255, round(q['h'] * 4)), KINDS.index(q['t']) | q['roof'] << 3, min(255, round(q['tone'] * 180))]
    tx, tz, th, wood = trees; cell = 32.0; ci, cj = ((tx - rect[0]) / cell).astype(int), ((tz - rect[1]) / cell).astype(int); nx = int(math.ceil(rect[2] / cell)); nz = int(math.ceil(rect[3] / cell)); o = np.lexsort((tx, ci + nx * cj)); cnt = np.bincount(ci + nx * cj, minlength=nx * nz); assert cnt.max() < 256
    ax = ((tx - rect[0]) / cell % 1 * 256).astype(np.uint8)[o]; az = ((tz - rect[1]) / cell % 1 * 256).astype(np.uint8)[o]; hh = np.clip(np.round((th - 3) * 5.6), 0, 63).astype(int)[o] | (np.clip(np.round(wood * 3), 0, 3).astype(int)[o] << 6)
    # the counts are mostly 0: runs of zeros are written as 0, n
    z = []; run = 0
    for v in cnt.tolist():
        if v == 0 and run < 255: run += 1; continue
        if run: z += [0, run]; run = 0
        if v == 0: run = 1
        else: z.append(v)
    if run: z += [0, run]
    return b.tobytes(), bytes(z), np.concatenate([ax, az, hh.astype(np.uint8)]).tobytes(), dict(cell=cell, nx=nx, nz=nz, n=int(len(tx)))


def far_fractions():
    """tree / open-land / bare shares of the 50 m cells beyond the extent, recovered from the class colours of data/sha_landcover_far.js (least squares, water and built-up shares are in the file)"""
    F = js_global('sha_landcover_far.js'); rgb = np.asarray(Image.open(io.BytesIO(base64.b64decode(F['png_col']))).convert('RGB')).astype(float) / 255; at = np.asarray(Image.open(io.BytesIO(base64.b64decode(F['png_attr']))).convert('RGB')).astype(float) / 255
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4) * 0.5; K = {v['name']: np.array(v['reflectance_rgb']) for v in F['classes'].values()}
    w, bu = at[..., 0], at[..., 1]; rest = np.clip(1 - w - bu, 0, 1); res = lin - w[..., None] * K['Permanent water bodies'] - bu[..., None] * K['Built-up']
    names = ['Tree cover', 'Cropland', 'Bare / sparse vegetation']; M = np.stack([K[n] for n in names], 1); M = np.vstack([M, 0.25 * np.ones(3)]); y = np.concatenate([res, 0.25 * rest[..., None]], -1); sol = np.clip(np.einsum('ij,hwj->hwi', np.linalg.pinv(M), y), 0, 1); s = sol.sum(-1, keepdims=True); sol = np.where(s > 1e-3, sol / np.maximum(s, 1e-3), 0) * rest[..., None]
    q = np.concatenate([sol[..., :2], bu[..., None], w[..., None]], -1); q = np.pad(q, ((0, q.shape[0] % 2), (0, q.shape[1] % 2), (0, 0)), mode='edge'); q = 0.25 * (q[::2, ::2] + q[1::2, ::2] + q[::2, 1::2] + q[1::2, 1::2]); q = np.round(np.clip(q, 0, 1) * 15).astype(np.uint8)
    raw = np.stack([q[..., 0] << 4 | q[..., 1], q[..., 2] << 4 | q[..., 3]], -1); return dict(rect=F['rect'], res=2 * F['res_m'], w=raw.shape[1], h=raw.shape[0]), raw.tobytes(), dict(tree=float(sol[..., 0].mean()), open=float(sol[..., 1].mean()), bare=float(sol[..., 2].mean()))


def check(A, BLD, trees, lim, F):
    bad = [q for q in BLD if height_limit(A, np.array([q['x']]), np.array([q['z']]))[0] < q['h']]; tx, tz, th, _ = trees; ring = max(A['aerodrome']['rings'], key=len); aero = F.mask(A['aerodrome']['rings'])
    t_bad = int((height_limit(A, tx, tz) < th).sum()); in_b = sum(bool(F.at(aero, q['x'], q['z'])) for q in BLD); in_t = int(F.at(aero, tx, tz).sum()); print(f'above the obstacle surfaces: {len(bad)} buildings, {t_bad} trees; inside the aerodrome: {in_b} buildings, {in_t} trees'); return not bad and not t_bad and not in_b and not in_t


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--check', action='store_true'); ap.add_argument('--picture'); o = ap.parse_args()
    A, S, BLD, trees, svc, stat, lim, F = build(o.picture); print(json.dumps(stat)); print(len(BLD), 'buildings', len(trees[0]), 'trees', [len(l) for l in svc], 'service road'); ok = check(A, BLD, trees, lim, F)
    b, cnt, t, ti = pack(BLD, trees, S['rect']); FF, png, shares = far_fractions(); e = lambda x: base64.b64encode(x).decode()
    D = dict(what='Generic surroundings inside the detailed extent: buildings, trees and the service road, placed by rule on the 10 m colour of Sentinel-2 and kept off the OpenStreetMap context; and the shares of trees, open land and built-up land of the 50 m cells beyond it, joined to 100 m. Nothing here is surveyed.',
             src='inf', licence='ODbL 1.0 (derived from OpenStreetMap: kept clear of its features); steered by Sentinel-2 (Copernicus, free and open) and ESA WorldCover 2021 (CC BY 4.0)', attribution='(c) OpenStreetMap contributors; contains modified Copernicus Sentinel data 2026; (c) ESA WorldCover project 2021',
             generator='tools/terrain/build_surroundings.py', frame='ltp-wgs84-zsss', rect=S['rect'], seed=SEED, kinds=KINDS, counts=dict(buildings=len(BLD), trees=len(trees[0])), buildings=e(b), trees=dict(ti, counts=e(cnt), data=e(t)), service_road=svc,
             far=dict(rect=FF['rect'], res_m=FF['res'], w=FF['w'], h=FF['h'], what='two bytes a cell: trees, crops and grass | built-up, water; each 0..15', shares=shares, data=e(png)))
    js = json.dumps(D, separators=(',', ':'), ensure_ascii=False); print('json', len(js), 'buildings', len(D['buildings']), 'trees', len(D['trees']['data']), 'far', len(D['far']['data']))
    p = os.path.join(DATA, 'sha_surroundings.json')
    if o.check: same = os.path.exists(p) and open(p, encoding='utf8').read() == js; print('stored file:', 'the same' if same else 'DIFFERENT'); sys.exit(0 if ok and same else 1)
    if not ok: sys.exit('not written')
    open(p, 'w', encoding='utf8').write(js); print('wrote', p)


if __name__ == '__main__': main()
