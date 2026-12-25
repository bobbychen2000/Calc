"""Bare earth of the field -> heights/field_ground.{json,bin} (compact grid), work_heights/ground1m.npy (1 m working grid).

1 m grid: mean of the ground-class returns (class 2, set by the survey's maker and accepted by USGS); cells without ground returns (under
buildings, aircraft, trees) are filled by linear interpolation over the triangulated rim of the hole [inf], mask in the file.
y = lidar NAVD 88 height + Y_OFF. Y_OFF is the median difference NASR survey (2023) minus lidar (2019) at the surveyed runway points
[measured here]; with it the ground agrees with the runway ends and thresholds the app already uses.
usage: python3 -I ground.py"""
import gzip, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
from scipy import ndimage
from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator

Y_OFF = 0.05     # m, NASR survey minus lidar: median of the ten comparisons of checks.py [measured]


def bil(g, x0, z0, r, x, z):
    """bilinear sample of a grid whose value (j, i) stands at the cell centre"""
    return ndimage.map_coordinates(g, [(np.asarray(z) - z0) / r - 0.5, (np.asarray(x) - x0) / r - 0.5], order=1, mode='nearest')


def model():
    Z = np.load(os.path.join(WORK, 'rasters.npz')); g, n = Z['ground'], Z['gn'].astype(float); h, w = g.shape
    s = np.nan_to_num(g) * n; S = s.reshape(h // 2, 2, w // 2, 2).sum((1, 3)); N = n.reshape(h // 2, 2, w // 2, 2).sum((1, 3))
    G = np.where(N > 0, S / np.maximum(N, 1), np.nan)
    hole = np.isnan(G); rim = ndimage.binary_dilation(hole, iterations=2) & ~hole; jj, ii = np.nonzero(rim); pj, pi = np.nonzero(hole)
    v = LinearNDInterpolator(np.column_stack([ii, jj]), G[rim])(np.column_stack([pi, pj])); bad = np.isnan(v)
    if bad.any(): v[bad] = NearestNDInterpolator(np.column_stack([ii, jj]), G[rim])(np.column_stack([pi, pj])[bad])
    G[hole] = v
    return G.astype(np.float32), hole


# ---------------------------------------------------------------- products
FIELD = (-900.0, -840.0, 920.0, 700.0)     # x0, z0, x1, z1 of the compact grid: site.rect of js/world/site.js and 10 to 20 m more
STEP = 4.0                                 # m between nodes (see the table of steps in field_ground.json)


def runway(a, G, step=10.0):
    """lidar surface of a runway: every `step` m along the axis the heights at -hw, -hw/2, 0, hw/2, hw across (right of the axis positive)"""
    A = F.rwy_axis(a); L = A['length']; hw = F.RWY_DATA[f'{a}/{A["opp"]}']['widthFt'] * F.FT / 2; o, d, r = (np.array(A[k]) for k in ('origin', 'dir', 'right')); al = np.append(np.arange(0, L, step), L); ac = np.array([-hw + 0.5, -hw / 2, 0, hw / 2, hw - 0.5]); T = np.zeros((len(al), 5)); fit = []
    for i, s0 in enumerate(al):
        lo, hi = max(0, s0 - 7.5), min(L, s0 + 7.5); C = np.array([o + d * s + r * c for s in (lo, hi) for c in (-hw, hw)]); P = load_points(C[:, 0].min(), C[:, 1].min(), C[:, 0].max(), C[:, 1].max()); q = np.column_stack([P['x'], P['z']]) - o; s, c = q @ d, q @ r; m = (P['cls'] == 2) & (s >= lo) & (s <= hi) & (np.abs(c) <= hw); s, c, y = s[m] - s0, c[m], P['y'][m]
        B = np.column_stack([np.ones(len(s)), s, c, np.abs(c), c * c]); k = np.ones(len(s), bool)
        for _ in range(3): w = np.linalg.lstsq(B[k], y[k], rcond=None)[0]; e = y - B @ w; k = np.abs(e) < 0.08
        fit.append(float(np.sqrt(np.mean(e[k] ** 2)))); T[i] = np.column_stack([np.ones(5), np.zeros(5), ac, np.abs(ac), ac * ac]) @ w
    return al, ac, T + Y_OFF, float(np.median(fit))


def products():
    Z = np.load(os.path.join(WORK, 'ground1m.npz')); G, hole = Z['g'], Z['hole']; from shapely.geometry import Polygon; from shapely import contains_xy
    f = json.load(open(os.path.join(HWD, 'refs', 'cache', 'osm', 'khwd_features.json')))['features']; AP = Polygon([F.wgs84_to_world(*p) for p in f['aerodrome'][0]['ll']]).buffer(0); x0, z0, x1, z1 = FIELD; rows = []; best = None
    X, Zz = np.meshgrid(np.arange(x0 + 0.5, x1, 1.0), np.arange(z0 + 0.5, z1, 1.0)); ref = bil(G, WIN[0], WIN[1], 1.0, X, Zz) + Y_OFF; inside = contains_xy(AP, X, Zz) & ~(bil(hole.astype(np.float32), WIN[0], WIN[1], 1.0, X, Zz) > 0.01)
    for step in (2.0, 4.0, 5.0, 8.0, 10.0):
        nx, nz = int(round((x1 - x0) / step)) + 1, int(round((z1 - z0) / step)) + 1; Gs = ndimage.uniform_filter(G, max(1, int(step * 0.75) | 1)); xn, zn = np.meshgrid(x0 + np.arange(nx) * step, z0 + np.arange(nz) * step); N = bil(Gs, WIN[0], WIN[1], 1.0, xn, zn) + Y_OFF; q = np.round(N * 100).astype(np.int16)
        back = ndimage.map_coordinates(q / 100.0, [(Zz - z0) / step, (X - x0) / step], order=1, mode='nearest'); e = (back - ref)[inside]; dlt = np.diff(q, axis=1, prepend=0).astype(np.int16); gz = len(gzip.compress(dlt.tobytes(), 9)); rows.append({'step_m': step, 'nodes': nx * nz, 'gzip_bytes': gz, 'rms_m': round(float(np.sqrt(np.mean(e ** 2))), 3), 'p95_abs_m': round(float(np.percentile(np.abs(e), 95)), 3), 'p99_abs_m': round(float(np.percentile(np.abs(e), 99)), 3), 'max_abs_m': round(float(np.abs(e).max()), 2)})
        if step == STEP: best = (nx, nz, q, dlt)
    nx, nz, q, dlt = best; open(os.path.join(OUT, 'field_ground.bin'), 'wb').write(q.astype('<i2').tobytes()); R = []
    for a in ('10L', '10R'):
        al, ac, T, res = runway(a, G); L = F.rwy_axis(a)['length']; sur = [{'along_m': round(s, 2), 'nasr_y': round(y, 3), 'lidar_y': round(float(np.interp(s, al, T[:, 2])) - Y_OFF, 3)} for s, y in F.rwy_profile(a)]
        for e_, end in (('10L' if a == '10L' else '10R', 'first'), ('28R' if a == '10L' else '28L', 'last')):   # touch-down-zone elevation: the highest point of the first 3000 ft from the threshold
            thr = F.thr_disp_m(e_); m = (al >= thr) & (al <= thr + 914.4) if end == 'first' else (al <= L - thr) & (al >= L - thr - 914.4); sur.append({'tdz_of': e_, 'nasr_y': round(F.RWY_ENDS[e_]['tdzElev'] * F.FT, 3), 'lidar_y': round(float(T[m, 2].max()) - Y_OFF, 3)})
        lin = np.array([F.rwy_surface_y(a, s) for s in al]); dev = T[:, 2] - lin; R.append({'runway': f"{a}/{F.rwy_axis(a)['opp']}", 'along_from': a, 'along_m': [round(float(v), 2) for v in al], 'across_m': [round(float(v), 2) for v in ac], 'y': [[round(float(v), 3) for v in t] for t in T], 'fit_residual_rms_m': round(res, 3), 'nasr_points': sur, 'straight_line_between_nasr_points_minus_lidar': {'max_m': round(float((-dev).max()), 2), 'at_along_m': round(float(al[(-dev).argmax()]), 0), 'min_m': round(float((-dev).min()), 2)}, 'cross_fall_percent_median': round(float(np.median((T[:, 4] - T[:, 0]) / (ac[4] - ac[0]))) * 100, 2), 'crown_m_median': round(float(np.median(T[:, 2] - (T[:, 0] + T[:, 4]) / 2)), 3)})
    d = [s['nasr_y'] - s['lidar_y'] for r in R for s in r['nasr_points']]
    back = lambda x, z: ndimage.map_coordinates(q / 100.0, [(np.asarray(z) - z0) / STEP, (np.asarray(x) - x0) / STEP], order=1, mode='nearest'); ge = []
    for a, r in zip(('10L', '10R'), R):
        for s, t in zip(r['along_m'], r['y']):
            for c, y in zip(r['across_m'], t): p = F.rwy_to_world(a, s, c); ge.append(float(back([p[0]], [p[1]])[0]) - y)
    J = {'what': 'bare earth of the field, NAVD 88 metres on the level of the FAA NASR survey (lidar + y_offset)', 'src': 'obs (lidar ground class); inf under buildings, aircraft and dense trees (linear fill)', 'survey_flown': ['2019-08-14', '2019-08-15'], 'grid': {'file': 'field_ground.bin', 'type': 'int16 little endian, centimetres', 'nx': nx, 'nz': nz, 'x0': x0, 'z0': z0, 'step_m': STEP, 'order': 'row by row, z (south) grows with the row, x (east) with the column; value = height at the node', 'min_y': round(float(q.min()) / 100, 2), 'max_y': round(float(q.max()) / 100, 2), 'filled_share_in_aerodrome': round(float((bil(hole.astype(np.float32), WIN[0], WIN[1], 1.0, X, Zz) > 0.01)[contains_xy(AP, X, Zz)].mean()), 3)}, 'steps_compared_with_1m_model_inside_aerodrome': rows,
         'y_offset_m': Y_OFF, 'y_offset_why': 'median of NASR survey (2023) minus lidar (2019) at the runway points below', 'nasr_minus_lidar': {'n': len(d), 'median_m': round(float(np.median(d)), 3), 'min_m': round(min(d), 3), 'max_m': round(max(d), 3)}, 'grid_minus_runway_surface': {'rms_m': round(float(np.sqrt(np.mean(np.square(ge)))), 3), 'max_abs_m': round(float(np.abs(ge).max()), 3)}, 'runways': R}
    dump(os.path.join(OUT, 'field_ground.json'), J, indent=None); print(json.dumps({k: v for k, v in J.items() if k != 'runways'}, indent=1)); [print({k: v for k, v in r.items() if k not in ('along_m', 'y')}) for r in R]


if __name__ == '__main__':
    if 'products' not in sys.argv: G, hole = model(); np.savez_compressed(os.path.join(WORK, 'ground1m.npz'), g=G, hole=hole); print(G.shape, 'filled', hole.mean())
    products()
