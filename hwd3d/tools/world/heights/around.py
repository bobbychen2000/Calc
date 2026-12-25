"""Buildings of the town around the field inside the lidar window -> heights/buildings_around.json. Fully automatic, not looked at one by one.

Every connected smooth surface more than 2 m above the ground and at least 25 m2 large that is not one of the airport's buildings
(buildings_raw.json) and does not look like a lorry. Outline and roof as in bld_lib.py, but from the 0.5 m raster.
usage: python3 -I around.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
import bld_lib as BL
from ground import bil, Y_OFF
from shapely.geometry import Polygon
from shapely.ops import unary_union
from shapely import contains_xy
Q5 = 0.5


def main():
    Z = np.load(os.path.join(WORK, 'rasters.npz')); G = np.load(os.path.join(WORK, 'ground1m.npz'))['g']; g2 = np.repeat(np.repeat(G, 2, 0), 2, 1); T = BL.fill_small(np.where(np.isnan(Z['top']), -9, Z['top'] - g2).astype(np.float32)); L = BL.label(T, hmin=2.0, amin=25, q=Q5, step=0.5); B = json.load(open(os.path.join(WORK, 'buildings_raw.json'))); K = unary_union([Polygon(p['ring']).buffer(0.8) for b in B if b.get('parts') for p in b['parts']]); out = []; skip = {'rough': 0, 'airport': 0, 'lorry': 0, 'shape': 0, 'edge': 0}
    for k, sl in enumerate(BL.ndimage.find_objects(L)):
        if sl is None: continue
        j0, i0 = max(0, sl[0].start - 3), max(0, sl[1].start - 3); s2 = np.s_[j0:sl[0].stop + 3, i0:sl[1].stop + 3]; t = T[s2]; m = L[s2] == k + 1; er = BL.ndimage.binary_erosion(m)
        if not er.any() or float(np.median(np.abs(t - BL.ndimage.median_filter(t, 5))[er])) > 0.09: skip['rough'] += 1; continue
        if sl[0].start < 2 or sl[1].start < 2 or sl[0].stop > T.shape[0] - 2 or sl[1].stop > T.shape[1] - 2: skip['edge'] += 1; continue
        m = BL.ndimage.binary_opening(m, np.ones((3, 3), bool))
        if m.sum() * 0.25 < 25: skip['shape'] += 1; continue
        lab, n = BL.ndimage.label(m); m = lab == 1 + int(np.argmax(np.bincount(lab[lab > 0])[1:])); jj, ii = np.nonzero(m); x0, z0 = WIN[0] + i0 * Q5, WIN[1] + j0 * Q5; x, z = x0 + (ii + .5) * Q5, z0 + (jj + .5) * Q5
        if contains_xy(K, x, z).mean() > 0.3: skip['airport'] += 1; continue
        O = BL.outline(m, x0, z0, q=Q5, tol=0.7); p = Polygon(O['ring']).buffer(0)
        if O['iou'] < 0.82 or p.area < 25 or p.geom_type != 'Polygon': skip['shape'] += 1; continue
        mr = np.array(p.minimum_rotated_rectangle.exterior.coords); w, l = sorted([np.hypot(*(mr[1] - mr[0])), np.hypot(*(mr[2] - mr[1]))]); h = t[m]
        if w < 3.4 and l > 2.2 * w and np.percentile(h, 95) < 4.5: skip['lorry'] += 1; continue
        inn = contains_xy(p.buffer(-0.4), x, z); u = inn if inn.sum() > 40 else np.ones(len(x), bool); P = BL.profile(x[u], z[u], h[u], O['ring'], O['deg'], tol=0.15, bin_=1.0); kn = np.array(P['knots']); g = float(np.median(bil(G, WIN[0], WIN[1], 1.0, *np.array(p.exterior.coords).T)))
        top = float(np.percentile(h, 98)); med = float(np.median(h)); bad = P['rmse'] > 0.45 or kn[:, 1].max() > top + 0.4 or kn[:, 1].min() < 1.5
        if bad: P['knots'] = [[P['d0'], med], [P['d1'], med]]; kn = np.array(P['knots'])
        out.append({'ring': [[round(float(a), 1), round(float(b), 1)] for a, b in O['ring']], 'ground_y': round(g + Y_OFF, 2), 'roof': 'complex' if bad else BL.kind_of(P), 'ridge_axis_hdg': round(math.degrees(math.atan2(P['u'][0], -P['u'][1])) % 180), 'eave_h': [round(float(kn[0, 1]), 1), round(float(kn[-1, 1]), 1)], 'ridge_h': round(float(kn[:, 1].max()), 1), 'top_h': round(top, 1), 'rmse': round(P['rmse'], 2)})
    dump(os.path.join(OUT, 'buildings_around.json'), {'what': 'buildings around the airport inside the lidar window, automatic', 'src': 'obs (lidar 2019-08-14/15) for heights and outlines; roof kind is the best fitting profile; complex = no profile fits, eave_h and ridge_h are then the median roof height', 'window_xz': WIN, 'count': len(out), 'left_out': skip, 'limits': 'trees that touch a roof can cut or swell an outline; houses under trees are missing; not checked one by one', 'buildings': out}, indent=None, separators=(',', ':'))
    print(len(out), skip, os.path.getsize(os.path.join(OUT, 'buildings_around.json'))); a = [b['ridge_h'] for b in out]; print(np.percentile(a, [5, 25, 50, 75, 95, 100]))


if __name__ == '__main__': main()
