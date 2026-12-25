"""Sun position in the NAIP photographs, from the shadows of buildings whose heights the laser measured -> work_heights/sun_naip.json.

For every minute of the flight day the shadow map of the 2019 laser heights is worked out for the airport's hangars and compared with the
brightness of the photograph on the pavement around them. The best sun position gives the metres of shadow per metre of height; it is
inferred from the fit, not read in a source. checks.py then tests it on single facades against the laser heights.
usage: python3 -I sun_naip.py"""
import datetime, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
from PIL import Image
from scipy import ndimage
from shapely.geometry import Polygon
from shapely import contains_xy
Image.MAX_IMAGE_PIXELS = None
LAT, LON = 37.6589317, -122.1217389
AREAS = {'north': (-520, -780, 170, -400), 'east': (170, -360, 720, 240), 'south': (60, 330, 240, 470)}


def sun(t):
    """sun azimuth (deg from true north, clockwise) and elevation, low-precision formula of the Astronomical Almanac (0.01 deg)"""
    n = (t - datetime.datetime(2000, 1, 1, 12)).total_seconds() / 86400; g = math.radians((357.528 + 0.9856003 * n) % 360); L = (280.460 + 0.9856474 * n) % 360; lam = math.radians(L + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g)); eps = math.radians(23.439 - 4e-7 * n); ra = math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam)); de = math.asin(math.sin(eps) * math.sin(lam)); th = math.radians((280.46061837 + 360.98564736629 * n + LON) % 360); H = th - ra; la = math.radians(LAT)
    el = math.asin(math.sin(la) * math.sin(de) + math.cos(la) * math.cos(de) * math.cos(H)); az = math.atan2(-math.sin(H), math.tan(de) * math.cos(la) - math.sin(la) * math.cos(H)); return math.degrees(az) % 360, math.degrees(el)


def photo(year, x0, z0, x1, z1, q):
    G = json.load(open(os.path.join(HWD, 'refs/cache/naip', f'naip_{year}_hwd_rgb.json'))); a = np.asarray(Image.open(os.path.join(HWD, 'refs/cache/naip', f'naip_{year}_hwd_rgb.jpg')).convert('L')); X, Z = np.meshgrid(np.arange(x0 + q / 2, x1, q), np.arange(z0 + q / 2, z1, q)); E, N = F.world_to_utm10_np(X.ravel(), Z.ravel()); return ndimage.map_coordinates(a, [(G['origin_N'] - N) / 0.6 - 0.5, (E - G['origin_E']) / 0.6 - 0.5], order=1).reshape(X.shape).astype(float), X, Z


def shade(T, q, az, el):
    """cells in the shadow of the height map T (m above ground): walk toward the sun"""
    dx, dz = math.sin(math.radians(az)), -math.cos(math.radians(az)); t = math.tan(math.radians(el)); s = np.zeros(T.shape, bool); hm = min(24, T.max())
    for k in np.arange(q, hm / t, q):
        s |= ndimage.shift(T, (-dz * k / q, -dx * k / q), order=0, cval=0) > k * t + 0.2
    return s & (T < 0.6)


def main():
    R = np.load(os.path.join(WORK, 'rasters.npz')); G = np.load(os.path.join(WORK, 'ground1m.npz'))['g']; T0 = np.nan_to_num(R['top'] - np.repeat(np.repeat(G, 2, 0), 2, 1), nan=0); B = json.load(open(os.path.join(WORK, 'buildings_raw.json'))); q = 0.5; out = {}
    for year in ('2024', '2022'):
        meta = json.load(open(os.path.join(HWD, 'refs/cache/naip', f'naip_{year}_hwd_rgb.json'))); day = sorted({t['flight_date'] for t in meta['tiles']})[0]; D = datetime.datetime.strptime(day, '%Y-%m-%d'); parts = []
        for nm, (x0, z0, x1, z1) in AREAS.items():
            I, X, Z = photo(year, x0, z0, x1, z1, q); i, j = int((x0 - WIN[0]) / q), int((z0 - WIN[1]) / q); T = T0[j:j + I.shape[0], i:i + I.shape[1]]; keep = np.zeros(I.shape, bool); mask = np.zeros(I.shape, bool)
            for b in B:
                if not b.get('parts') or 'hangar' not in b['kind']: continue
                for p in b['parts']: g = Polygon(p['ring']).buffer(0); keep |= contains_xy(g.buffer(11), X, Z); mask |= contains_xy(g.buffer(1.6), X, Z)
            H = np.where(mask, T, 0); parts.append((I, H, keep & ~mask))
        best = []
        for step, span in ((10, None), (1, 12)):
            ts = [D + datetime.timedelta(minutes=m) for m in range(15 * 60, 26 * 60, step)] if span is None else [max(best)[1] + datetime.timedelta(minutes=k) for k in range(-span, span + 1)]
            for t in ts:
                az, el = sun(t)
                if el < 20: continue
                a = b = c = d = e = n = 0.0
                for I, H, k in parts:
                    s = shade(H, q, az, el)[k].astype(float); v = I[k]; v = (v - np.median(v)) / 40; a += (s * v).sum(); b += s.sum(); c += v.sum(); d += (s * s).sum(); e += (v * v).sum(); n += len(v)
                r = (a - b * c / n) / math.sqrt((d - b * b / n) * (e - c * c / n)); best.append((-r, t, az, el))
        r, t, az, el = max(best); print(year, day, 'correlation', round(r, 3), 'sun az', round(az, 1), 'el', round(el, 1), flush=True); top = sorted(best, reverse=True)[:12]; out[year] = {'flight_date': day, 'correlation_dark_vs_shadow': round(float(r), 3), 'sun_az_deg': round(az, 1), 'sun_el_deg': round(el, 1), 'el_range_of_best_minutes': [round(min(v[3] for v in top[:7]), 1), round(max(v[3] for v in top[:7]), 1)], 'shadow_m_per_m': round(1 / math.tan(math.radians(el)), 3), 'src': 'inf (fit of shadows)'}
    dump(os.path.join(WORK, 'sun_naip.json'), out); print(out)


if __name__ == '__main__': main()
