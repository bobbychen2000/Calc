"""Pictures of the ground (phase 4, W1): called by build_ground.py asphalt | photos. Everything is measured on public-domain pictures (USDA NAIP, USGS 3DEP).

asphalt_a.webp, asphalt_b.webp   grey, 0.255 m a pixel, west and east half in the HWD grid (s along 10 -> 28, t across): cracks, patches and joints of the pavement = laser
                                 intensity of 2019 over its own local mean; the paint is taken out (it is drawn as geometry), holes under aircraft are filled from around them;
                                 weaker where the asphalt was laid or sealed again since 2019. 128 = no difference, +-127 = +-25 %.
pavement_tone.webp               colour, 0.6 m a pixel, same rectangle: NAIP 2024 on the pavement without paint, aircraft, vehicles and shadows
naip_in06.webp                   NAIP 2024 at its full 0.6 m around the field; the pavement (drawn from the two pictures above) is filled with the colour of the ground beside it
naip_out12.webp                  NAIP 2024 at 1.2 m, 3.8 x 3.3 km, the middle left plain
naip_town.webp                   NAIP 2024 round the airport, 13.8 x 8.1 km along the runways, 2.2 m a pixel under the final of 28L and 28R
naip_region8.webp                NAIP image service, 24 x 24 km at 8 m, as fetched by js/world/tex/fetch_region.py
pictures.json                    all of them with size, place, source and use; the page builder packs what is named there
"""
import json, os, re, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from build_ground import F, ROOT, P4, DATA, TEX, SHIFT, grid_axes, sha
Image.MAX_IMAGE_PIXELS = None
NAIP = os.path.join(ROOT, 'refs', 'cache', 'naip', 'naip_2024_hwd_rgb')
LASER = os.path.join(P4, 'paint_img', 'lidar_intensity_020m.png')   # 0.2 m, x from -900, z from -840 in the laser frame (tools/world/heights/ and report D)
WORK = os.path.join(P4, 'work_ground')
D_, N_ = grid_axes()
to_st = lambda x, z: (np.asarray(x) * D_[0] + np.asarray(z) * D_[1], np.asarray(x) * N_[0] + np.asarray(z) * N_[1])
to_xz = lambda s, t: (s * D_[0] + t * N_[0], s * D_[1] + t * N_[1])
lin = lambda a: np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - 0.055)


def pavement(): return json.loads(re.search(r'export const PAVEMENT = (.*);\n', open(os.path.join(DATA, 'pavement.js')).read()).group(1))


def rect_of(P, margin=4.0):
    pts = np.array([p for k in ('airside', 'closed') for q in P[k] for p in q[0]]); s, t = to_st(pts[:, 0], pts[:, 1])
    s0, t0 = np.floor(s.min() - margin), np.floor(t.min() - margin); return dict(s0=float(s0), t0=float(t0), w=float(np.ceil(s.max() + margin) - s0), h=float(np.ceil(t.max() + margin) - t0))


# the rectangle of the pavement pictures and of the painted map: js/live/world.js PAVE_RECT has the same numbers
RECT = dict(s0=-924.0, t0=-664.0, w=1937.0, h=1047.0)


def the_rect(P):
    r = rect_of(P, 1.0); assert r['s0'] >= RECT['s0'] and r['t0'] >= RECT['t0'] and r['s0'] + r['w'] <= RECT['s0'] + RECT['w'] and r['t0'] + r['h'] <= RECT['t0'] + RECT['h'], ('the pavement leaves the rectangle', r); return dict(RECT)


def mask_of(polys, R, res, W, H, ss=2):
    im = Image.new('L', (W * ss, H * ss), 0); d = ImageDraw.Draw(im)
    for p in polys:
        for k, r in enumerate(p):
            a = np.array(r); s, t = to_st(a[:, 0], a[:, 1]); d.polygon(list(zip((s - R['s0']) / res * ss, (t - R['t0']) / res * ss)), fill=0 if k else 255)
    return np.asarray(im.resize((W, H), Image.BOX)).astype(np.float32) / 255


def gauss(a, m, sig):
    w = ndi.gaussian_filter(m.astype(np.float32), sig); return (ndi.gaussian_filter((a * m).astype(np.float32), sig)) / np.maximum(w, 1e-6), w


def fill(a, m, sig0=2.0, levels=7):
    """holes of a (m false) from their surroundings: the finest blur that reaches"""
    out = np.where(m, a, 0).astype(np.float32); have = m.copy()
    for k in range(levels):
        b, w = gauss(a, m, sig0 * 2 ** k); take = ~have & (w > 0.02); out[take] = b[take]; have |= take
    return out


def naip_affine(year=2024):
    m = json.load(open(NAIP.replace('2024', str(year)) + '.json')); g = np.arange(-1500, 1501, 250.); X, Z = np.meshgrid(g, g); E, N = F.world_to_utm10_np(X.ravel(), Z.ravel())
    A = np.stack([X.ravel(), Z.ravel(), np.ones(X.size)], 1); ce = np.linalg.lstsq(A, (E - m['origin_E']) / m['pixel_size_m'], rcond=None)[0]; cn = np.linalg.lstsq(A, (m['origin_N'] - N) / m['pixel_size_m'], rcond=None)[0]; return m, ce, cn


def buildings():
    """[(outline, height above the ground)] of every part, and the two hangars built since"""
    B = json.load(open(os.path.join(ROOT, 'data', 'buildings', 'facts_laser.json'))); out = []; hs = []
    def walk(o, h=6.0):
        if isinstance(o, dict):
            h = max([h] + [float(o[k]) for k in ('top_h', 'h', 'ridge_h', 'roof_h', 'high', 'height_m') if isinstance(o.get(k), (int, float))] + ([float(o['roof'].get('ridge_h') or 0)] if isinstance(o.get('roof'), dict) else []))
            r = o.get('ring')
            if isinstance(r, list) and len(r) > 2 and isinstance(r[0], (list, tuple)) and len(r[0]) == 2: out.append((np.array(r, float) + SHIFT, h)); hs.append(h)
            for v in o.values(): walk(v, h)
        elif isinstance(o, list):
            for v in o: walk(v, h)
    for b in B['buildings']: walk(b)
    walk(B['tower'], 20.4); return out


def since_the_survey():
    """the same for what was built after the laser flight and stood on the day of the photograph: fire station and training centre (data/buildings/buildings.js)"""
    t = open(os.path.join(ROOT, 'data', 'buildings', 'buildings.js')).read(); D = json.JSONDecoder().raw_decode(t[t.index('{', t.index('export const')):])[0]
    return [(np.array(p['ring'], float), max([p.get('rim_h') or 0] + [h for _, h in p['roof'].get('profile', [])])) for b in D['buildings'] if b['id'].startswith('naip2024:') for p in b['parts']]


def painted_lines():
    """every thin painted line of report D, in the FAA frame: [(points, half width m)]"""
    D = json.load(open(os.path.join(P4, 'paint_parking.json'))); out = []
    def walk(o, w=0.35):
        if isinstance(o, dict):
            if isinstance(o.get('pts'), list) and len(o['pts']) > 1 and isinstance(o['pts'][0], list): out.append((np.array(o['pts'], float), w))
            for k, v in o.items():
                if k not in ('pavement', 'parking'): walk(v, 0.6 if k in ('edge_lines', 'non_movement_boundary', 'vehicle_roads') else w)
        elif isinstance(o, list):
            for v in o: walk(v, w)
    walk(D); return out


def ridges(I, lo, res):
    """thin bright lines: mean along 3 m against the mean of the strips 0.8 m beside it, 12 directions"""
    from scipy.signal import oaconvolve
    h = (I / np.maximum(lo, 1) - 1).astype(np.float32); h = np.clip(h, -.06, .12); r = int(np.ceil(1.9 / res)); y, x = np.mgrid[-r:r + 1, -r:r + 1] * res; best = np.zeros_like(h)
    for k in range(12):
        a = np.pi * k / 12; u, v = x * np.cos(a) + y * np.sin(a), -x * np.sin(a) + y * np.cos(a); on = (abs(u) < 1.5) & (abs(v) < .16); off = (abs(u) < 1.5) & (abs(abs(v) - .8) < .22)
        best = np.maximum(best, oaconvolve(h, (on / on.sum() - off / off.sum()).astype(np.float32), mode='same'))
    return best


# laid or sealed again after the laser flight (report D 2.7; s, t of the HWD grid, m) -> share of the old cracks that is still shown [inf]
AGAIN = [((195, -440, 275, -370), .3), ((72, -403, 160, -335), .3), ((-484, -494, -324, -360), .6)]
# bright or dark things that stand on the pavement in several years and are no pavement (by eye on NAIP 2022 and 2024): parked cars, door plates in front of a wall
THINGS = [(-149, -452, 11), (-155, -441, 9), (38, -499.5, 9), (1, -517.5, 9), (20, -527, 9)]


# patches seen on NAIP 2024 (by eye, corners s, t of the HWD grid, m): concrete in front of hangar doors, pads for fuel, patches of new asphalt. Inside them the photograph is taken as it is
SEEN = [[(80.6, -313.4), (90, -300.3), (116.6, -314), (109.4, -324.9)], [(200.6, -359.1), (220, -351.1), (214.9, -344), (195.1, -354.3)], [(198.9, -287.1), (219.1, -287.1), (219.1, -262), (198.9, -262)],
        [(200, -261.4), (217.1, -261.4), (217.1, -244.3), (200, -244.3)], [(485.1, -176.6), (496.6, -172.6), (489.7, -155.4), (493.1, -145.7), (478.9, -152.6)], [(430, -198.6), (460, -181.4), (455.7, -175.7), (426.6, -192.9)],
        [(385, 238), (399.5, 238), (399.5, 263), (385, 263)],
        [(-75.7, -265.1), (-56.9, -265.1), (-56.9, -255.4), (-75.7, -255.4)], [(-34.9, -266), (-15.4, -266), (-15.4, -256), (-34.9, -256)], [(186.3, -227.7), (206.6, -227.7), (206.6, -216.6), (186.3, -216.6)],
        [(198.6, -293.7), (206.6, -293.7), (206.6, -288), (198.6, -288)], [(257.1, -320.9), (268, -315.7), (262.3, -310.6), (253.7, -315.7)], [(-368, -617.7), (-360, -617.7), (-377.1, -578.6), (-387.1, -576.6)]]
LAID = [(195, -440, 275, -370)]   # the pad laid between the two flights (s0, t0, s1, t1)


def marks_mask(R, q, W, H, grow=0.75):
    """every painted line of the app (data/signs/marks.js), widened by what a white line spreads in a photograph of 0.6 m a pixel [inf]"""
    t = open(os.path.join(ROOT, 'data', 'signs', 'marks.js')).read(); D = json.JSONDecoder().raw_decode(t[t.index('{'):])[0]; im = Image.new('L', (W * 2, H * 2), 0); d = ImageDraw.Draw(im)
    for g in D['groups']:
        if g['colour'] == 'black': continue
        for l in g['lines']:
            a = np.cumsum(np.array(l[1], float).reshape(-1, 2), 0) / 100; s, t_ = to_st(a[:, 0], a[:, 1]); d.line(list(zip((s - R['s0']) / q * 2, (t_ - R['t0']) / q * 2)), fill=255, width=int(round((g['w'] + 2 * grow) / q * 2)), joint='curve')
    return np.asarray(im.resize((W, H), Image.BOX)) > 90


def asphalt(): tone(); detail()


def tone():
    P = pavement(); R = the_rect(P); polys = P['airside'] + P['closed']; B = buildings(); print('rectangle', R); print(len(B), 'building outlines')
    # ---- tone, worked at 0.5 m
    q = 0.5; W, H = int(R['w'] / q), int(R['h'] / q); M = mask_of(polys, R, q, W, H) > 0.98; m, ce, cn = naip_affine(); im = np.asarray(Image.open(NAIP + '.jpg').convert('RGB')).astype(np.float32) / 255
    S, T = np.meshgrid(R['s0'] + (np.arange(W) + .5) * q, R['t0'] + (np.arange(H) + .5) * q); X, Z = to_xz(S, T); c = ce[0] * X + ce[1] * Z + ce[2] - .5; r = cn[0] * X + cn[1] * Z + cn[2] - .5
    A = np.stack([ndi.map_coordinates(im[..., k], [r, c], order=1, mode='nearest') for k in range(3)], -1); A = lin(A); Y = A @ np.array([.2126, .7152, .0722])
    # what is no bare pavement: buildings and their shadows (sun of the flight 102.7 deg, 48.7 deg high: 0.856 m to the west for a metre of height, report A), then everything that
    # stands out from the median of the pavement around it: paint and aircraft brighter, their shadows darker
    bad = Image.new('L', (W, H), 0); d = ImageDraw.Draw(bad); az = np.radians(102.7 + 180); v = np.array([np.sin(az), -np.cos(az)]) * 0.856
    for ring, h in B:
        for k in np.linspace(0, 1, 7):
            s, t = to_st(*(ring + v * (h + 1) * k).T); d.polygon(list(zip((s - R['s0']) / q, (t - R['t0']) / q)), fill=255)
    bad = ndi.binary_dilation(np.asarray(bad) > 0, iterations=3); ok = M & ~bad
    sat = (A.max(-1) - A.min(-1)) / np.maximum(A.max(-1), 1e-3)
    for sig, lo, hi in ((40, .60, 1.35), (24, .66, 1.25), (12, .74, 1.16), (8, .80, 1.12)):
        b, w = gauss(Y, ok, sig / q / 2); ok = M & ~bad & (Y > b * lo) & (Y < b * hi) & (w > 1e-4); ok = ndi.binary_erosion(ok, iterations=1) if sig == 8 else ok
    # concrete pads and patches of new asphalt are no paint: what stands out over more than 4.4 m in every direction, away from runways, aircraft and the shadows above, is pavement
    rw = np.zeros((H, W), bool); gap = np.zeros((H, W), bool)
    for a_, b_, wid in (('10L', '28R', 75), ('10R', '28L', 150)):
        p0, p1 = F.end_world(a_), F.end_world(b_); s0_, t0_ = to_st(p0[0], p0[-1]); s1_, t1_ = to_st(p1[0], p1[-1]); h_ = wid * .3048 / 2 + 3; rw |= (S > s0_ - 70) & (S < s1_ + 70) & (abs(T - (t0_ + (t1_ - t0_) * (S - s0_) / (s1_ - s0_))) < h_)
    ii = Image.new('L', (W, H), 0); d = ImageDraw.Draw(ii)
    for x, z, rr in aircraft(): s_, t_ = to_st(x, z); u, v, rq = float(s_ - R['s0']) / q, float(t_ - R['t0']) / q, rr / q; d.ellipse([u - rq, v - rq, u + rq, v + rq], fill=255)
    free = M & ~bad & ~rw & (np.asarray(ii) == 0); b, w = gauss(Y, ok, 8 / q); yy, xx = np.mgrid[-4:5, -4:5]; disk = xx ** 2 + yy ** 2 <= 4.4 ** 2; fine = ndi.gaussian_filter(Y, 1.0); add = np.zeros_like(ok)
    for m_ in (free & (fine > b * 1.09), free & (fine < b * .84)): add |= ndi.binary_opening(m_, disk)
    # and it was there in 2022 as well (an aircraft, a truck, a shadow of another hour was not); the pad laid between the two flights is the one exception
    m2, c2, n2 = naip_affine(2022); im2 = np.asarray(Image.open(NAIP.replace('2024', '2022') + '.jpg').convert('RGB')).astype(np.float32) / 255; Y2 = lin(np.stack([ndi.map_coordinates(im2[..., k], [n2[0] * X + n2[1] * Z + n2[2] - .5, c2[0] * X + c2[1] * Z + c2[2] - .5], order=1, mode='nearest') for k in range(3)], -1)) @ np.array([.2126, .7152, .0722]); del im2
    Y2 = ndi.gaussian_filter(Y2, 1.5); b2, _ = gauss(Y2, ok, 8 / q); new = np.zeros_like(ok)
    for a0, b0, a1, b1 in LAID: new |= (S > a0) & (S < a1) & (T > b0) & (T < b1)
    add &= ((fine > b) & (Y2 > b2 * 1.05)) | ((fine < b) & (Y2 < b2 * .93)) | new; add = ndi.binary_opening(add, disk) | (add & new)
    # bright ones have to be 7 m wide somewhere: a pair of white lines with words between them (vehicle road), a truck or an aircraft is not
    yy, xx = np.mgrid[-7:8, -7:8]; light = add & (fine > b); lab, n = ndi.label(light); keep = np.zeros(n + 1, bool); keep[np.unique(lab[ndi.binary_opening(light, yy ** 2 + xx ** 2 <= 49)])] = True; keep[0] = False; add &= ~light | keep[lab] | new
    print('pads and patches kept: %d m2' % (add.sum() * q * q)); ok |= add
    # the known lines go out by their place, and the plot of the hangar built since: it was dry grass on the day of the flight
    marks = marks_mask(R, q, W, H); plot = mask_of([[P['built_since']['ring']]], R, q, W, H, 1) > 0; seen = np.zeros_like(ok)
    im_b = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im_b)
    for ring, _ in B: s_, t_ = to_st(*np.asarray(ring).T); d.polygon(list(zip((s_ - R['s0']) / q, (t_ - R['t0']) / q)), fill=255)
    out_b = ndi.binary_dilation(np.asarray(im_b) > 0, iterations=2)
    for c_ in SEEN:
        k_ = Image.new('L', (W, H), 0); ImageDraw.Draw(k_).polygon([((a - R['s0']) / q, (b_ - R['t0']) / q) for a, b_ in c_], fill=255); k_ = (np.asarray(k_) > 0) & M & ~out_b; med = np.percentile(Y[k_], 25); seen |= ndi.binary_erosion(k_ & (fine > med * .86) & (fine < med * 1.09))
    green = ndi.binary_dilation(ndi.gaussian_filter((2 * A[..., 1] - A[..., 0] - A[..., 2]) / np.maximum(A.sum(-1), 1e-3), 1.0) > 0.10, iterations=4)   # crowns of trees over the edge
    print('seen patches %d m2, under trees %d m2' % (seen.sum() * q * q, (green & M).sum() * q * q)); ok = (ok | seen) & (sat < 0.42) & ~marks & ~green & ~ndi.binary_dilation(plot, iterations=4)
    print('pavement used for the tone: %.1f %%' % (100 * ok.sum() / M.sum()))
    keep = np.clip(ndi.gaussian_filter(ok.astype(np.float32), .4 / q) * 2 - 1, 0, 1)   # untouched where the photograph shows bare pavement, softer where it is filled in
    tone = np.stack([(lambda f: gauss(f, np.ones_like(M), 0.6 / q)[0] * (1 - keep) + ndi.gaussian_filter(f, 0.5) * keep)(fill(A[..., k], ok, 0.7 / q)) for k in range(3)], -1)
    # a border between two surfaces is a line on the ground; the photograph and the filling spread it over 2 to 3 m, and white paint beside it then seems to glow. Where the lightest and the
    # darkest place within 1.5 m differ clearly, the step is made three times as steep, at its place
    yy, xx = np.mgrid[-3:4, -3:4]; near = yy ** 2 + xx ** 2 <= 9.5; Yt = tone @ np.array([.2126, .7152, .0722]); Ys = ndi.gaussian_filter(Yt, .6); lo, hi = (ndi.gaussian_filter(f(Ys, footprint=near), 1.0) for f in (ndi.minimum_filter, ndi.maximum_filter))
    c = (hi - lo) / np.maximum((hi + lo) / 2, 1e-3); w = np.clip((c - .15) / .20, 0, 1); w = w * w * (3 - 2 * w); st = lo + (hi - lo) * np.clip(((Ys - lo) / np.maximum(hi - lo, 1e-4) - .5) * 3 + .5, 0, 1); tone = tone * (1 + w * (st / np.maximum(Yt, 1e-3) - 1))[..., None]
    np.save(os.path.join(WORK, 'tone.npy'), tone.astype(np.float32)); np.save(os.path.join(WORK, 'tone_ok.npy'), ok)
    t1 = Image.fromarray(np.uint8(np.clip(srgb(tone), 0, 1) * 255 + .5)).resize((int(round(R['w'] / 0.6)), int(round(R['h'] / 0.6))), Image.LANCZOS); t1.save(os.path.join(TEX, 'pavement_tone.webp'), quality=82, method=6)
    Yt = tone @ np.array([.2126, .7152, .0722]); print('tone', t1.size, os.path.getsize(os.path.join(TEX, 'pavement_tone.webp')), 'median linear', np.round(np.median(tone[ok], 0), 4), 'median Y', round(float(np.median(Yt[ok])), 4))


def detail():
    """cracks and patches from the brightness of the laser picture"""
    P = pavement(); R = the_rect(P); res = R['h'] / 4096; polys = P['airside'] + P['closed']; lines = painted_lines(); print('detail', round(res, 4), 'm,', len(lines), 'painted lines')
    L = np.asarray(Image.open(LASER)).astype(np.float32); half = int(np.ceil(R['w'] / res / 2)); ov = 64; parts = []
    lw = half + ov
    for name, x0 in (('a', 0), ('b', half - ov)):
        S, T = np.meshgrid(R['s0'] + (x0 + np.arange(lw) + .5) * res, R['t0'] + (np.arange(4096) + .5) * res); X, Z = to_xz(S, T)
        ci = (X - SHIFT[0] + 900) / .2 - .5; ri = (Z - SHIFT[1] + 840) / .2 - .5; I = ndi.map_coordinates(L, [ri, ci], order=1, mode='constant'); near = ndi.map_coordinates((L < 40).astype(np.float32), [ri, ci], order=1, mode='constant', cval=1) > 0.02
        Rm = dict(R, s0=R['s0'] + x0 * res); PM = mask_of(polys, Rm, res, lw, 4096, 1) > .5; holes = ndi.binary_dilation(near, iterations=3); ok = PM & ~holes; lm = Image.new('L', (lw, 4096), 0); ld = ImageDraw.Draw(lm)
        for pts, w in lines: s, t = to_st(pts[:, 0], pts[:, 1]); ld.line(list(zip((s - Rm['s0']) / res, (t - R['t0']) / res)), fill=255, width=int(np.ceil(2 * w / res)))
        lm = np.asarray(lm) > 0
        lo, _ = gauss(I, ok, 10 / res)
        for _ in range(3): ok2 = ok & (I < lo * 1.06) & (I > lo * .55); lo, _ = gauss(I, ok2, 6 / res)
        paint = (ndi.binary_dilation(ndi.uniform_filter(I, 3) > lo * 1.055, iterations=2) | lm | ndi.binary_dilation(ridges(np.where(ok, I, lo), lo, res) > .016, iterations=1)) & PM; good = PM & ~holes & ~paint
        good &= ~ndi.binary_dilation(I < lo * .78, iterations=1)
        lo, w = gauss(I, good, 3.0 / res); lo2, _ = gauss(I, good, 9.0 / res); lo = np.where(w > .05, lo, lo2); h = I / np.maximum(lo, 1) - 1
        # under paint and aircraft: a piece of clean asphalt from elsewhere in the same row, so that no smooth ghost stays
        idx = np.where(good, np.arange(lw)[None, :], -1); prev = np.maximum.accumulate(idx, 1); rr = np.arange(4096)[:, None]; shift = np.clip(2 * prev - np.arange(lw)[None, :], 0, lw - 1); g2 = np.where(good, h, np.where((prev >= 0) & good[rr, shift], h[rr, shift], 0))
        # a crack is a line: single dark specks (legs of things that stood there, echoes at the edge of an aircraft) are held at 5 %
        g2 = np.maximum(g2, -(.05 + 3 * np.maximum(0, ridges(1 - np.clip(g2, -.12, .06), np.ones_like(I), res)))).astype(np.float32)
        SS, TT = R['s0'] + (x0 + np.arange(lw) + .5) * res, R['t0'] + (np.arange(4096) + .5) * res
        for (a0, b0, a1, b1), k in AGAIN: g2[np.ix_((TT > b0) & (TT < b1), (SS > a0) & (SS < a1))] *= k
        parts.append((name, x0, np.clip(g2, -.25, .25) * PM, good)); print(name, lw, 'std on clean asphalt', round(float(h[good].std()), 4), 'paint and holes %.1f %%' % (100 * (1 - good.sum() / PM.sum())))
    np.savez_compressed(os.path.join(WORK, 'detail.npz'), a=parts[0][2].astype(np.float32), b=parts[1][2].astype(np.float32), ga=parts[0][3], gb=parts[1][3])
    meta = dict(rect=R, res=res, half=half, overlap=ov, width=lw, height=4096); json.dump(meta, open(os.path.join(WORK, 'detail.json'), 'w'))
    for name, x0, h, good in parts:
        g = np.uint8(np.clip(128.5 + h / .25 * 127, 1, 255)); f = os.path.join(TEX, f'asphalt_{name}.webp'); Image.fromarray(g).save(f, quality=62, method=6); print(f, os.path.getsize(f))


def aircraft():
    """places where an aircraft stands on NAIP 2024: the list of the airport data and every place of report D (places only)"""
    A = json.load(open(os.path.join(ROOT, 'refs', 'cache', 'airport', 'hwd_airport_base.json'))); out = [(u['x'], u['z'], 18 if 'jet' in (u.get('note') or '').lower() else 8.5) for u in A.get('unspotted_aircraft', [])]
    out += THINGS
    out += [(p['x'], p['z'], max(8.5, ((p.get('size') or {}).get('capacity_span_m') or 11) / 2 + 3)) for p in A.get('parking', []) if p.get('kind') not in ('helipad', 'heli_pad')]
    return [a for a in out if np.hypot(a[0] - 53, a[1] - 9) > 14]   # (the white cross there is the weather station, not an aircraft)


SUN = np.array([np.sin(np.radians(102.7 + 180)), -np.cos(np.radians(102.7 + 180))]) * 0.856   # metres a shadow reaches for a metre of height, in world x, z: sun of the flight, 48.7 deg high (report A)


def old_shadows(L, hole, to_px, px):
    """The photograph holds the shadows of its own hour at the foot of the halls (and the lower part of their walls, because a roof leans outward in it). The app draws its own sun: what is
    left of the old shadow then reads as a gap under the wall (F-098). -> masks: the ground at the foot of a building with what is dark where its shadow fell; the shadow alone; the glare of a roof beside it"""
    h, w = hole.shape; foot = Image.new('L', (w, h), 0); fd = ImageDraw.Draw(foot); shade = Image.new('L', (w, h), 0); sd = ImageDraw.Draw(shade)
    for ring, high in buildings() + since_the_survey():
        fd.polygon([tuple(p) for p in to_px(ring)], fill=255)
        for k in np.linspace(0, 1, 9): sd.polygon([tuple(p) for p in to_px(ring + SUN * (high + 1) * k)], fill=255)
    foot = ndi.binary_dilation(np.asarray(foot) > 0, iterations=int(round(1.2 / px))); shade = ndi.binary_dilation(np.asarray(shade) > 0, iterations=int(round(2.4 / px))) & ~hole
    Y = L @ np.array([.2126, .7152, .0722]); ref, _ = gauss(Y, ~hole & ~foot & ~shade, 6 / px); far, _ = gauss(Y, ~hole & ~foot & ~shade, 25 / px); ref = np.where(_ > 1e-3, np.maximum(ref, .7 * far), .25)
    dark = shade & (ndi.gaussian_filter(Y, .6) < ref * .66); dark = ndi.binary_dilation(ndi.binary_opening(dark, iterations=1), iterations=2) & (shade | foot); 
    # the rim of a white roof beside its outline is no ground either, nor is a red vehicle beside the wall: they do not colour what is filled in
    red = (L[..., 0] > 2.2 * L[..., 1]) & (L[..., 0] > 2 * L[..., 2]); glare = ndi.binary_dilation(foot, iterations=int(round(1.8 / px))) & ~foot & (Y > .42) | ndi.binary_dilation(red, iterations=2) & ndi.binary_dilation(foot | dark, iterations=8) & ~foot & ~dark; return (foot | dark | glare) & ~hole, dark & ~foot, glare


# The picture of the town lies in the HWD grid (s, t), so that its fine part follows the final of 28L and 28R. A pixel is sqrt(a^2 + (b d)^2) metres long, d = distance from the middle c:
# place of a pixel = asinh(b d / a), the same rule in js/shaders/ground.js. [inf: chosen for this use; 4096 x 2048 pixels are what the graphics memory was planned for]
TOWN = dict(width=4096, height=2048, s=dict(c=2900.0, a=2.2, b=0.0008, lo=-5000.0, hi=8800.0), t=dict(c=0.0, a=2.3, b=0.0018, lo=-4550.0, hi=3550.0))


def town():
    """NAIP 2024 round the airport, from the tiles of tools/world/fetch_town_picture.py (local); averaged in linear light over the ground each pixel covers"""
    D = os.path.join(ROOT, 'refs', 'cache', 'local', 'naip', 'town_2024'); J = json.load(open(os.path.join(D, 'index.json'))); W, H = TOWN['width'], TOWN['height']; src = np.zeros((J['height'], J['width'], 3), np.uint8)
    for t in J['tiles']:
        f = os.path.join(D, t['file']); assert sha(f) == t['sha256'], f; src[t['row']:t['row'] + t['h'], t['col']:t['col'] + t['w']] = np.asarray(Image.open(f).convert('RGB'))
    g = np.arange(-9000, 9001, 750.); X, Z = np.meshgrid(g, g); E, N = F.world_to_utm10_np(X.ravel(), Z.ravel()); A = np.stack([X.ravel(), Z.ravel(), np.ones(X.size)], 1); px = J['pixel_size_m']
    ce = np.linalg.lstsq(A, (E - J['origin_E']) / px, rcond=None)[0]; cn = np.linalg.lstsq(A, (J['origin_N'] - N) / px, rcond=None)[0]; print('fit', round(float(np.abs(A @ ce - (E - J['origin_E']) / px).max() * px), 2), 'm')
    def axis(q, n):
        f = lambda v: np.arcsinh(q['b'] * (v - q['c']) / q['a']); e = q['c'] + q['a'] / q['b'] * np.sinh(f(q['lo']) + (f(q['hi']) - f(q['lo'])) * np.arange(n + 1) / n); return e[:-1], np.diff(e)
    s0, ds = axis(TOWN['s'], W); t0, dt = axis(TOWN['t'], H); print('metres a pixel: along', ds.min().round(2), ds[[0, -1]].round(2), 'across', dt.min().round(2), dt[[0, -1]].round(2))
    table = lin(np.arange(256) / 255.).astype(np.float32); out = np.zeros((H, W, 3), np.float32); have = np.zeros((H, W), np.float32); B = 128
    for i in range(0, W, B):
        for j in range(0, H, B):
            a, b = slice(i, min(W, i + B)), slice(j, min(H, j + B)); ka, kb = (int(np.ceil(v.max() / px)) for v in (ds[a], dt[b])); acc = np.zeros((b.stop - j, a.stop - i, 3), np.float32); ok = np.zeros(acc.shape[:2], np.float32)
            for u in range(ka):
                for v in range(kb):
                    S, T = np.meshgrid(s0[a] + ds[a] * (u + .5) / ka, t0[b] + dt[b] * (v + .5) / kb); x, z = to_xz(S, T); c = ce[0] * x + ce[1] * z + ce[2] - .5; r = cn[0] * x + cn[1] * z + cn[2] - .5; c0, r0 = np.floor(c).astype(int), np.floor(r).astype(int); fc, fr = (c - c0)[..., None], (r - r0)[..., None]
                    at = lambda rr, cc: table[src[np.clip(rr, 0, J['height'] - 1), np.clip(cc, 0, J['width'] - 1)]]; acc += ((at(r0, c0) * (1 - fc) + at(r0, c0 + 1) * fc) * (1 - fr) + (at(r0 + 1, c0) * (1 - fc) + at(r0 + 1, c0 + 1) * fc) * fr).astype(np.float32); ok += (c >= 0) & (c < J['width'] - 1) & (r >= 0) & (r < J['height'] - 1)
            out[b, a] = acc / ka / kb; have[b, a] = ok / ka / kb
    del src; void = (out.max(-1) < .002) | (have < .99); void = ndi.binary_dilation(ndi.binary_opening(void, iterations=3), iterations=4)   # (no photograph over the open Bay)
    # under the picture of 1.2 m nothing of this one is seen: a soft copy there costs no bytes
    P = json.load(open(os.path.join(TEX, 'pictures.json')))['photographs']['out12']; S, T = np.meshgrid(s0 + ds / 2, t0 + dt / 2); x, z = to_xz(S, T); m, c1, n1 = naip_affine(); k = m['pixel_size_m']; c = (c1[0] * x + c1[1] * z + c1[2]) * k; r = (n1[0] * x + n1[1] * z + n1[2]) * k; w, h = P['width'] * P['pixel_size_m'], P['height'] * P['pixel_size_m']
    under = np.clip((np.minimum(np.minimum(c, w - c), np.minimum(r, h - r)) - 130) / 60, 0, 1)[..., None]
    out = np.stack([fill(out[..., q], ~void, 2.0, 9) for q in range(3)], -1)
    # the mean over a pixel is a little softer than the ground: roofs and streets get their edge back (unsharp mask of 0.9 pixels, half strength) [inf look]
    out = np.stack([np.maximum(out[..., q] + .5 * (out[..., q] - ndi.gaussian_filter(out[..., q], .9)), out[..., q] * .5) for q in range(3)], -1); soft = np.stack([ndi.gaussian_filter(out[..., q], 24) for q in range(3)], -1); out = out * (1 - under) + soft * under
    f = os.path.join(TEX, 'naip_town.webp'); Image.fromarray(np.uint8(np.clip(srgb(out), 0, 1) * 255 + .5)).save(f, quality=TOWN_Q, method=6); print('naip_town.webp', (W, H), os.path.getsize(f))
    meta = dict(file='naip_town.webp', width=W, height=H, pixel_size_m=round(float(ds.min()), 2), grid=dict(s=TOWN['s'], t=TOWN['t']), quads=J['quads'], service=J['service'], fetched=J['fetched'], use='the town: 13.8 x 8.1 km along the runways, 2.2 m a pixel under the final of 28L and 28R, up to 8 m at its border; the part under naip_out12.webp is left soft')
    f = os.path.join(TEX, 'pictures.json'); J = json.load(open(f)); J['photographs']['town'] = meta; index(J)


TOWN_Q = 56


def index(J):
    """files and bytes of pictures.json follow from its entries"""
    J['files'] = [p['file'] for p in J['photographs'].values()] + J['asphalt']['files'] + [J['asphalt']['tone']]; J['bytes'] = {f: os.path.getsize(os.path.join(TEX, f)) for f in J['files']}
    # graphics memory with the smaller copies (a third more): four bytes a pixel, the detail of the asphalt one byte in two layers. js/live/app.js counts it on phones (fixedBytes)
    A = J['asphalt']; J['graphics_bytes'] = dict({k: round(p['width'] * p['height'] * 16 / 3) for k, p in J['photographs'].items()}, tone=round(A['tone_size'][0] * A['tone_size'][1] * 16 / 3), detail=round(A['width'] * A['height'] * 8 / 3))
    json.dump(J, open(os.path.join(TEX, 'pictures.json'), 'w'), indent=1); print('all pictures', sum(J['bytes'].values()), 'graphics memory', sum(J['graphics_bytes'].values()))


def photos():
    P = pavement(); m, ce, cn = naip_affine(); im = Image.open(NAIP + '.jpg').convert('RGB'); px = m['pixel_size_m']; pics = {}
    col = lambda x, z: ce[0] * np.asarray(x) + ce[1] * np.asarray(z) + ce[2]; row = lambda x, z: cn[0] * np.asarray(x) + cn[1] * np.asarray(z) + cn[2]
    # ---- 0.6 m round the field
    w, h = 3420, 2934; c0 = int(round(float(col(10, -70)) - w / 2)); r0 = int(round(float(row(10, -70)) - h / 2)); A = np.asarray(im.crop((c0, r0, c0 + w, r0 + h))).astype(np.float32) / 255; L = lin(A)
    pm = Image.new('L', (w * 2, h * 2), 0); d = ImageDraw.Draw(pm)
    for p in P['airside'] + P['closed']:
        for k, r in enumerate(p): a = np.array(r); d.polygon(list(zip((col(a[:, 0], a[:, 1]) - c0) * 2, (row(a[:, 0], a[:, 1]) - r0) * 2)), fill=0 if k else 255)
    M = np.asarray(pm.resize((w, h), Image.BOX)) > 40; hole = ndi.binary_dilation(M, iterations=2); Y = L @ np.array([.2126, .7152, .0722]); med, _ = gauss(Y, ~hole, 7); near = np.zeros((h, w), bool); ii = Image.new('L', (w, h), 0); d = ImageDraw.Draw(ii)
    for x, z, rr in aircraft(): u, v = float(col(x, z)) - c0, float(row(x, z)) - r0; q = rr / px; d.ellipse([u - q, v - q, u + q, v + q], fill=255)
    near = (np.asarray(ii) > 0) & ~hole; odd = ndi.binary_dilation(near & ((Y > med * 1.17) | (Y < med * .72)), iterations=2) & near; print('grass pixels under aircraft wings and shadows:', int(odd.sum())); 
    old, dark, glare = old_shadows(L, hole, lambda q: np.stack([col(q[:, 0], q[:, 1]) - c0, row(q[:, 0], q[:, 1]) - r0], 1), px); print('ground at the foot of buildings and under their old shadows: %d m2' % (old.sum() * px * px)); good = ~hole & ~odd & ~old & ~glare
    F_ = np.stack([fill(L[..., k], good, 1.2) for k in range(3)], -1); out = np.where((hole | odd | old)[..., None], F_, L)
    # what the shadow covered keeps its own small detail: its brightness over its local mean, where the shade is not cut by its own edge
    core = ndi.binary_erosion(dark, iterations=3); mean, _ = gauss(Y, core, 3); out = np.where(core[..., None], F_ * np.clip(Y / np.maximum(mean, 1e-4), .78, 1.22)[..., None] ** .7, out)
    save = lambda im_, name, q: (im_.save(os.path.join(TEX, name), quality=q, method=6), print(name, im_.size, os.path.getsize(os.path.join(TEX, name))))
    save(Image.fromarray(np.uint8(np.clip(srgb(out), 0, 1) * 255 + .5)), 'naip_in06.webp', 78)
    utm = lambda c, r, p: dict(crs=m['crs'], origin_E=m['origin_E'] + c * px, origin_N=m['origin_N'] - r * px, pixel_size_m=p)
    pics['in06'] = dict(file='naip_in06.webp', width=w, height=h, **utm(c0, r0, px), use='ground round the field at the full 0.6 m; pavement filled with the colour beside it')
    # ---- 1.2 m, the middle plain
    W, H = im.size; o = im.crop((0, 0, W // 2 * 2, H // 2 * 2)).resize((W // 2, H // 2), Image.BOX); g = 45; mean = tuple(int(v) for v in np.asarray(o.crop((c0 // 2, r0 // 2, (c0 + w) // 2, (r0 + h) // 2)).resize((1, 1), Image.BOX))[0, 0]); o.paste(mean, (c0 // 2 + g, r0 // 2 + g, (c0 + w) // 2 - g, (r0 + h) // 2 - g)); save(o, 'naip_out12.webp', 76)
    pics['out12'] = dict(file='naip_out12.webp', width=o.size[0], height=o.size[1], **utm(0, 0, 2 * px), use='ground to 1.9 km at 1.2 m, the middle left plain')
    # ---- 8 m
    N = json.load(open(os.path.join(TEX, 'naip2024.json'))); G = N['region']; save(Image.open(os.path.join(TEX, G['file'])).convert('RGB'), 'naip_region8.webp', 76)
    pics['region8'] = dict(file='naip_region8.webp', width=G['width'], height=G['height'], crs=G['crs'], origin_E=G['origin_E'], origin_N=G['origin_N'], pixel_size_m=G['pixel_size_m'], border_linear_rgb=G['border_linear_rgb'], use='ground to 12 km at 8 m')
    D = json.load(open(os.path.join(WORK, 'detail.json'))) if os.path.exists(os.path.join(WORK, 'detail.json')) else json.load(open(os.path.join(TEX, 'pictures.json')))['asphalt']
    t = Image.open(os.path.join(TEX, 'pavement_tone.webp')).size; old = json.load(open(os.path.join(TEX, 'pictures.json')))
    if 'town' in old['photographs']: pics['town'] = old['photographs']['town']   # (made by itself: build_ground.py town)
    out = dict(what='Pictures of the ground, made by tools/world/build_ground.py (phase 4, W1). The page builder packs every file named here. Places: UTM zone 10N (EPSG:26910) for the photographs, the HWD grid (js/world/grid.js: s along 10 -> 28, t across) for the pavement',
               made_by='hwd3d/tools/world/build_ground.py asphalt photos', credit=m['credit'] if 'credit' in m else N['credit'], flight_date=N['flight_date'],
               region=dict(dated=G.get('dated', False), note='image service mosaic, holds undated overviews'), photographs=pics,
               asphalt=dict(files=['asphalt_a.webp', 'asphalt_b.webp'], tone='pavement_tone.webp', tone_size=list(t), **{k: D[k] for k in ('rect', 'res', 'half', 'overlap', 'width', 'height')}, source='USGS 3DEP laser survey CA_AlamedaCo_2_2021 (intensity, flown 2019-08-14 and 15) and USDA NAIP 2024, both public domain'))
    index(out)


def main(what):
    dict(asphalt=asphalt, tone=tone, detail=detail, photos=photos, town=town)[what]()
    f = os.path.join(TEX, 'pictures.json')
    if os.path.exists(f): J = json.load(open(f)); J['asphalt']['tone_size'] = list(Image.open(os.path.join(TEX, 'pavement_tone.webp')).size); index(J)
