"""Terrain around the field out to the hills -> heights/terrain_{mid,far}.bin + terrain.json.

Source: USGS 3DEP seamless DEM, 1/3 arc-second (about 10 m), NAD83 / NAVD 88 metres, public domain; only the needed windows are read from
the cloud-optimised files. Every node is the mean of the DEM over one node spacing. Two square grids centred on the ARP, each 2^n + 1
nodes wide (that suits a right-triangulated mesh with an error bound, counts in terrain.json):
mid 25.6 km / 25 m, far 102.4 km / 200 m. Inside the airport field_ground (4 m) takes over. The DEM also tells how well it fits the field (field_ground).
usage: python3 -I terrain.py"""
import gzip, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
from ground import Y_OFF
from scipy import ndimage
import rasterio
from rasterio.windows import Window
from rasterio.env import Env

B13 = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/historical/{0}/USGS_13_{0}_{1}.tif'
DEM = {'n38w122': '20250826', 'n38w123': '20250826', 'n39w122': None, 'n39w123': None}     # None: newest file is looked up
GRIDS = [('mid', 25.0, 1025), ('far', 200.0, 513)]


def newest(t):
    import re
    x = urllib.request.urlopen(urllib.request.Request(f'https://prd-tnm.s3.amazonaws.com/?list-type=2&prefix=StagedProducts/Elevation/13/TIFF/historical/{t}/', headers=UA), timeout=60).read().decode(); return sorted(set(re.findall(r'USGS_13_\w+?_(\d{8})\.tif', x)))[-1]


class Dem:
    """mosaic of the 1 x 1 degree tiles at one overview level, read by window"""
    def __init__(self, lat0, lat1, lon0, lon1, level):
        self.px = 9.25925926922e-05 * level; self.lat1, self.lon0 = lat1, lon0; self.nx = int((lon1 - lon0) / self.px) + 2; self.ny = int((lat1 - lat0) / self.px) + 2; self.a = np.full((self.ny, self.nx), np.nan, np.float32); self.used = []
        with Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_MAX_RETRY=5, GDAL_HTTP_RETRY_DELAY=3, CURL_CA_BUNDLE=os.environ.get('CURL_CA_BUNDLE', '/etc/ssl/certs/ca-certificates.crt')):
            for t, v in DEM.items():
                la1, lo0 = float(t[1:3]), -float(t[4:7])
                if la1 - 1 > lat1 or la1 < lat0 or lo0 > lon1 or lo0 + 1 < lon0: continue
                v = v or newest(t); u = B13.format(t, v); self.used.append(u)
                with rasterio.open('/vsicurl/' + u, **({'OVERVIEW_LEVEL': int(math.log2(level)) - 1} if level > 1 else {})) as d:
                    T = d.transform; c0 = max(0, int((lon0 - T.c) / T.a)); c1 = min(d.width, int((lon1 - T.c) / T.a) + 2); r0 = max(0, int((T.f - lat1) / -T.e)); r1 = min(d.height, int((T.f - lat0) / -T.e) + 2)
                    if c1 <= c0 or r1 <= r0: continue
                    q = d.read(1, window=Window(c0, r0, c1 - c0, r1 - r0)); q = np.where(q < -1000, np.nan, q); lon = T.c + (np.arange(c0, c1) + 0.5) * T.a; lat = T.f + (np.arange(r0, r1) + 0.5) * T.e
                    i = np.floor((lon - self.lon0) / self.px).astype(int); j = np.floor((self.lat1 - lat) / self.px).astype(int); oi = (i >= 0) & (i < self.nx); oj = (j >= 0) & (j < self.ny); sub = self.a[np.ix_(j[oj], i[oi])]; qq = q[np.ix_(oj, oi)]; self.a[np.ix_(j[oj], i[oi])] = np.where(np.isnan(sub), qq, sub)
        n = np.isnan(self.a); self.missing = float(n.mean())
        if n.any(): idx = ndimage.distance_transform_edt(n, return_distances=False, return_indices=True); self.a = self.a[tuple(idx)]

    def sample(self, x, z, a=None):
        la, lo = F.world_to_ll_np(np.asarray(x, float).ravel(), np.asarray(z, float).ravel()); return ndimage.map_coordinates(self.a if a is None else a, [(self.lat1 - la) / self.px - 0.5, (lo - self.lon0) / self.px - 0.5], order=1, mode='nearest').reshape(np.shape(x))


def rtin_count(Hm, errs):
    """triangles of a right-triangulated irregular network (Evans, Kirkpatrick, Townsend 2001) of a 2^n + 1 grid for several error bounds"""
    n = Hm.shape[0] - 1; E = np.zeros_like(Hm); lv = []; s = n
    # errors bottom up: the midpoint of a hypotenuse against the mean of its ends; parents take the largest error of their children
    while s > 1:
        h = s // 2; lv.append(('sq', s, h)); s = h
    for kind, s, h in reversed(lv):
        for (jj, ii, pts) in ((np.arange(0, n + 1, s), np.arange(h, n, s), 'h'), (np.arange(h, n, s), np.arange(0, n + 1, s), 'v')):   # midpoints of the square sides (short hypotenuses)
            J, I = np.meshgrid(jj, ii, indexing='ij'); e = np.abs(Hm[J, I] - ((Hm[J, I - h] + Hm[J, I + h]) / 2 if pts == 'h' else (Hm[J - h, I] + Hm[J + h, I]) / 2)); q = h // 2
            if q:
                for a, b in ((-q, -q), (-q, q), (q, -q), (q, q)):
                    jj2, ii2 = J + a, I + b; ok = (jj2 >= 0) & (jj2 <= n) & (ii2 >= 0) & (ii2 <= n); e = np.where(ok, np.maximum(e, E[np.clip(jj2, 0, n), np.clip(ii2, 0, n)]), e)
            E[J, I] = np.maximum(E[J, I], e)
        J, I = np.meshgrid(np.arange(h, n, s), np.arange(h, n, s), indexing='ij'); k = (((J // s) + (I // s)) % 2 == 0); d1 = np.abs(Hm[J, I] - (Hm[J - h, I - h] + Hm[J + h, I + h]) / 2); d2 = np.abs(Hm[J, I] - (Hm[J - h, I + h] + Hm[J + h, I - h]) / 2); e = np.where(k, d1, d2)
        for a, b in ((-h, 0), (h, 0), (0, -h), (0, h)): e = np.maximum(e, E[J + a, I + b])
        E[J, I] = e
    out = {}
    for t in errs:
        cnt = 0; st = [(0, 0, n, n, n, 0), (n, n, 0, 0, 0, n)]
        while st:
            ax, ay, bx, by, cx, cy = st.pop(); mx, my = (ax + bx) >> 1, (ay + by) >> 1
            if abs(ax - cx) + abs(ay - cy) > 1 and E[my, mx] > t: st += [(cx, cy, ax, ay, mx, my), (bx, by, cx, cy, mx, my)]
            else: cnt += 1
        out[str(t)] = cnt
    return out


def main():
    J = {'what': 'terrain around the field, bare earth, NAVD 88 metres on the level of field_ground (DEM + y_offset)', 'src': 'obs (USGS 3DEP 1/3 arc-second DEM); water surfaces are flattened by USGS', 'y_offset_m': Y_OFF, 'licence': 'US public domain', 'retrieved': time.strftime('%Y-%m-%d', time.gmtime()), 'grids': [], 'files': []}; seen = set()
    for name, step, n in GRIDS:
        half = step * (n - 1) / 2; m = half + 2 * step; la0, lo0 = F.world_to_ll(-m, m); la1, lo1 = F.world_to_ll(m, -m); level = 4 if step > 100 else 1; D = Dem(la0 - 0.01, la1 + 0.01, lo0 - 0.01, lo1 + 0.01, level); seen |= set(D.used); w = step / (10.3 * level * np.array([1.0, 0.79])); A = ndimage.uniform_filter(D.a, [max(1, int(round(w[0]))), max(1, int(round(w[1])))]) if step > 12 else D.a
        g = np.arange(n) * step - half; X, Z = np.meshgrid(g, g); H = D.sample(X, Z, A) + Y_OFF; unit = 0.1; q = np.round(H / unit).astype(np.int16); q.astype('<i2').tofile(os.path.join(OUT, f'terrain_{name}.bin')); p = q.astype(np.int32); r = p.copy(); r[:, 1:] -= p[:, :-1]; r[1:, :] -= p[:-1, :]; r[1:, 1:] += p[:-1, :-1]; gz = len(gzip.compress(r.astype('<i2').tobytes(), 9))
        rng = np.random.default_rng(2); xs, zs = rng.uniform(-half, half, (2, 300000)); ref = D.sample(xs, zs) + Y_OFF; e = ndimage.map_coordinates(q * unit, [(zs + half) / step, (xs + half) / step], order=1) - ref; hill = ref > 30
        J['grids'].append({'name': name, 'file': f'terrain_{name}.bin', 'type': 'int16 little endian, decimetres', 'n': n, 'step_m': step, 'x0': -half, 'z0': -half, 'order': 'row by row, z (south) grows with the row', 'min_y': round(float(H.min()), 1), 'max_y': round(float(H.max()), 1), 'gzip_bytes_with_plane_predictor': gz, 'error_against_10m_dem': {'rms_m': round(float(np.sqrt(np.mean(e ** 2))), 2), 'rms_hills_m': round(float(np.sqrt(np.mean(e[hill] ** 2))), 2), 'p99_m': round(float(np.percentile(np.abs(e), 99)), 1)}, 'rtin_triangles_for_max_error_m': rtin_count(np.round(H, 1).astype(np.float64), (1, 2, 3, 5, 10) if step < 100 else (3, 5, 10, 20)), 'dem_cells_without_data': round(D.missing, 5)}); print(J['grids'][-1], flush=True)
        if name == 'mid':   # how the DEM sits on the lidar ground at the edge of the airport grid, where the two meet
            Fg = json.load(open(os.path.join(OUT, 'field_ground.json')))['grid']; fq = np.fromfile(os.path.join(OUT, 'field_ground.bin'), '<i2').reshape(Fg['nz'], Fg['nx']) / 100; xe = Fg['x0'] + np.arange(Fg['nx']) * Fg['step_m']; ze = Fg['z0'] + np.arange(Fg['nz']) * Fg['step_m']; XE = np.concatenate([xe, xe, np.full(len(ze), xe[0]), np.full(len(ze), xe[-1])]); ZE = np.concatenate([np.full(len(xe), ze[0]), np.full(len(xe), ze[-1]), ze, ze]); fe = np.concatenate([fq[0], fq[-1], fq[:, 0], fq[:, -1]]); de = ndimage.map_coordinates(q * unit, [(ZE + half) / step, (XE + half) / step], order=1) - fe; XX, ZZ = np.meshgrid(xe, ze); da = ndimage.map_coordinates(q * unit, [(ZZ + half) / step, (XX + half) / step], order=1) - fq
            J['fit_to_field_ground'] = {'whole_field': {'median_m': round(float(np.median(da)), 2), 'rms_m': round(float(np.sqrt(np.mean(da ** 2))), 2)}, 'edge': {'median_m': round(float(np.median(de)), 2), 'rms_m': round(float(np.sqrt(np.mean(de ** 2))), 2), 'max_abs_m': round(float(np.abs(de).max()), 2)}, 'advice': 'blend the last 40 m of field_ground into the 25 m grid; both have the same level'}; print(J['fit_to_field_ground'])
        if name == 'mid': np.save(os.path.join(WORK, 'dem_mid.npy'), D.a); json.dump({'px': D.px, 'lat1': D.lat1, 'lon0': D.lon0}, open(os.path.join(WORK, 'dem_mid.json'), 'w'))
    J['files'] = sorted(seen); J['earth_curvature'] = {'note': 'the world is a flat tangent plane; for the right skyline lower a point at distance d (m) by d^2 / (2 * 7.34e6)', 'why': 'Earth radius 6.371e6 m and standard refraction k = 0.13 [inf, textbook value]', 'examples_m': {'5 km': 1.7, '12.8 km': 11.2, '35 km': 83.4, '51 km': 177.2}}
    dump(os.path.join(OUT, 'terrain.json'), J)


if __name__ == '__main__': main()
