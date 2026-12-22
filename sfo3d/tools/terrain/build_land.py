#!/usr/bin/env python3
"""Stage 7: ground albedo of the land around the airport -> data/terrain/land_<k>.webp + land.json (nested windows, finest first, 4096^2 each)

USDA NAIP 2024 (public domain, flown 20 May 2024, 0.6 m) turned into an albedo map for early November:
  1 radiometry   albedo = 0.52 ((DN - DARK) / (255 - DARK))^2.45. DARK (R 8, G 15.5, B 25: haze) makes the asphalt of US-101 / I-380 grey (median DN 127, 131, 136);
                 scale and exponent put it at 0.09, airport PCC (DN 203) at 0.28, freeway PCC decks (DN 230) at 0.40, clipped white roofs at 0.52
                 (typical albedos of these surfaces; inferred, no field measurement; docs/research/terrain.md)
  2 relief       the shading of the slopes is divided out (sun of the flight fitted on 4.3 M slope pixels: azimuth 127, elevation 63)
  3 shadows      house and tree shadows are lifted to 60 % of the open ground's level in the town (the scene has its own sun)
  4 season       annual grassland is green in May and dead in November: the tone of herbaceous pixels outside watered land (golf, cemeteries, pitches; OSM) moves
                 to dry grass, keeping the measured light / dark pattern; evergreen scrub and trees keep their colour, slightly duller; watered lawn a little greener (inferred)
  5 water        flat (the water surface is drawn above it)
Stored as sqrt(albedo) in 8 bits. usage: build_land.py [preview dir]"""
import sys, time
from naip import *   # noqa: F403
from build_cover import CLASSES
C = {n: i for i, n in enumerate(CLASSES)}
W = [('near', 'naip06', [-5000.0, -3450.0, 0.8]), ('airport', 'naip12', [-2650.0, -2350.0, 1.2]), ('corridor', 'naip12', [-8200.0, -5900.0, 1.6]), ('north-west', 'naip12', [-13560.0, -9600.0, 3.0]), ('south-east', 'naip12', [-2000.0, 1300.0, 3.0]), ('all', 'naip12', [-13580.0, -11780.0, 6.68])]
DARK = np.array([8, 15.5, 25], np.float32)
def albedo(dn): return 0.52 * np.clip((np.asarray(dn, np.float32) - DARK) / (255 - DARK), 0, 1) ** 2.45


NP = 4096; SUN = (127.0, 63.0); TAN = np.array([1.23, 0.955, 0.56], np.float32); LUM = np.array([.2126, .7152, .0722], np.float32)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def main():
    t0 = time.time(); c = np.load(os.path.join(WORK, 'cover.npz')); near = np.asarray(np.load(os.path.join(WORK, 'near_game.npy'), mmap_mode='r')[::2, ::2], np.float32); mid = np.load(os.path.join(WORK, 'mid.npy')); meta = []; prev = sys.argv[1] if len(sys.argv) > 1 else None
    sea_near = np.asarray(np.load(os.path.join(WORK, 'near_final.npy'), mmap_mode='r')[::2, ::2], np.float32)
    a, e = map(math.radians, SUN); S = np.array([math.sin(a) * math.cos(e), math.sin(e), -math.cos(a) * math.cos(e)], np.float32)
    LU = polys('landuse'); wet_use = [g for t, g, i in LU if t.get('leisure') in ('golf_course', 'pitch', 'garden') or t.get('landuse') in ('cemetery', 'recreation_ground', 'village_green') or t.get('amenity') == 'grave_yard']
    land = airport_land()
    for k, (name, src, (x0, z0, s)) in enumerate(W):
        w = [x0, z0, x0 + NP * s, z0 + NP * s]; I = window(w, s, src); print(name, w, f'{time.time() - t0:.0f} s', flush=True)
        x, z = x0 + s * (np.arange(NP) + .5), z0 + s * (np.arange(NP) + .5); X, Z = np.meshgrid(x.astype(np.float32), z.astype(np.float32)); seen = I[..., :3].max(2) > 0
        def look(arr, win, sx, sz, how): return cv2.remap(arr, (X - win[0]) / sx - .5, (Z - win[1]) / sz - .5, how, borderMode=cv2.BORDER_REPLICATE)
        inN = (X > NEAR[0]) & (X < NEAR[2]) & (Z > NEAR[1]) & (Z < NEAR[3])
        cls = np.where(inN, look(c['c0'], NEAR, (NEAR[2] - NEAR[0]) / 4096, (NEAR[3] - NEAR[1]) / 4096, cv2.INTER_NEAREST), look(c['c1'], MID, 20, 20, cv2.INTER_NEAREST))
        h = np.where(inN, look(near, NEAR, 5, 5, cv2.INTER_LINEAR), look(mid, MID, 10, 10, cv2.INTER_LINEAR))
        A = albedo(I[..., :3]); nd = (I[..., 3].astype(np.float32) - I[..., 0]) / (I[..., 3].astype(np.float32) + I[..., 0] + 1); del I
        g = lambda q, m: cv2.GaussianBlur(q, (0, 0), max(.4, m / s))
        # relief
        hs = g(h, 8.0); gz, gx = np.gradient(hs, s); nl = (S[1] - gx * S[0] - gz * S[2]) / np.sqrt(1 + gx * gx + gz * gz); A /= np.clip(nl / S[1] * .82 + .18, .55, 1.25)[..., None]; del gz, gx, nl, hs
        # masks (soft: 5 m)
        f = lambda *n: g(np.isin(cls, [C[q] for q in n]).astype(np.float32), 5.0)
        hill = f('grass', 'shrub', 'tree', 'bare', 'crop', 'wetland'); town = f('residential', 'commercial', 'paved', 'urban_tree', 'urban_grass', 'school', 'turf', 'airfield')
        M = np.zeros((NP, NP), np.uint8); B = box(*w).buffer(50); q = lambda r: np.round(((np.asarray(r)[:, :2] - [x0, z0]) / s - .5) * 16).astype(np.int32)
        for p in wet_use:
            if p.intersects(B):
                for r in rings(p): T_ = np.zeros_like(M); cv2.fillPoly(T_, [q(r.exterior.coords)] + [q(c_.coords) for c_ in r.interiors], 1, shift=4); M |= T_
        watered = g(M.astype(np.float32), 3.0)
        Y = A @ LUM
        # shadows in the town: compare with the bright side of the neighbourhood
        ref = g(cv2.resize(cv2.dilate(cv2.resize(np.minimum(Y, .22), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA), np.ones((max(3, int(5 / s) | 1),) * 2, np.uint8)), (NP, NP)), 6.0); woody = smooth(.08, .2, nd)
        lift = town * (1 - woody) * smooth(.45, .15, Y / np.maximum(ref, .02)); Yn = Y + lift * np.maximum(0, .6 * ref - Y); grey = Yn[..., None] * np.array([1.02, 1.0, .95], np.float32); t = np.clip(lift, 0, 1)[..., None]; A = A * (1 - t) + grey * t; Y = A @ LUM; del grey, ref
        # season: herbaceous = bright for a plant, or in a grass class; not watered
        herb = hill * smooth(.06, .115, Y) * (1 - watered); herb = np.maximum(herb, f('urban_grass', 'turf', 'airfield') * smooth(.02, .14, nd) * smooth(.08, .13, Y) * (1 - watered) * .75)
        soil = smooth(.02, -.12, nd)                       # bare ground, trails and rock keep their own colour
        dry = Y * (1.65 - .60 * smooth(.12, .3, Y)); dry = np.where(dry > .15, .15 + (dry - .15) * .55, dry); t = (herb * (1 - .7 * soil))[..., None]; A = A * (1 - t) + (dry[..., None] * TAN) * t
        t = (np.maximum(hill, .6 * town * woody) * (1 - herb) * woody)[..., None]; Yv = (A @ LUM)[..., None]; A = A * (1 - t) + (A * .72 + Yv * np.array([.30, .27, .17], np.float32)) * .93 * t
        t = (watered * smooth(.04, .22, nd))[..., None]; A *= 1 - t * np.array([.10, -.04, .14], np.float32)      # watered lawn: the haze of the flight took part of its green (inferred)
        A[..., :] = np.clip(A, .006, .62)
        # water
        sea = np.where(inN, look(sea_near, NEAR, 5, 5, cv2.INTER_LINEAR), look(mid, MID, 10, 10, cv2.INTER_LINEAR)) < -.35; sea |= np.isin(cls, (C['sea'], C['lake'])); sea = cv2.erode(sea.astype(np.uint8), np.ones((max(1, int(16 / s)) | 1,) * 2, np.uint8)); t = g(sea.astype(np.float32), 4.0)[..., None]
        A = A * (1 - t) + np.array([.075, .080, .062], np.float32) * t; A[~seen] = [.075, .080, .062]
        out = np.round(np.sqrt(A) * 255).astype(np.uint8); fn = f'land_{k}.webp'; cv2.imwrite(os.path.join(OUT, fn), out[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, 72]); sz = os.path.getsize(os.path.join(OUT, fn))
        meta.append({'file': fn, 'name': name, 'window': [round(v, 2) for v in w], 'bytes': sz}); print(f'  {fn} {sz / 1e6:.2f} MB, mean albedo by class:', {n: round(float(Y2), 3) for n, Y2 in ((n, (A @ LUM)[cls == C[n]].mean() if (cls == C[n]).any() else 0) for n in ('tree', 'shrub', 'grass', 'residential', 'commercial', 'golf', 'cemetery', 'airfield'))}, flush=True)
        if prev: cv2.imwrite(os.path.join(prev, f'land_{k}.jpg'), (np.clip(np.where(A * 2.2 <= .0031308, A * 2.2 * 12.92, 1.055 * np.maximum(A * 2.2, 1e-6) ** (1 / 2.4) - .055), 0, 1) * 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 88])
    # mean colours at the rim: the ground material continues with them outside the last window
    json.dump({'n': NP, 'code': 'sqrt(albedo) * 255, linear sRGB primaries', 'layers': meta, 'src': 'USDA NAIP 2024 (public domain; USDA Farm Production and Conservation - Business Center, Geospatial Enterprise Operations), processed: radiometry, relief, shadows, season (tools/terrain/build_land.py)'}, open(os.path.join(OUT, 'land.json'), 'w'), indent=1); print(f'{time.time() - t0:.0f} s')


if __name__ == '__main__': main()
