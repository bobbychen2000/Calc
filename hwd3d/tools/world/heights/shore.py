"""Water around the field -> heights/water.json: the Bay out to 12.8 km (fine) and to 51 km (coarse), ponds, creeks and lakes with their levels.

Bay, fine: the cells of the 1/3 arc-second DEM below mean sea level that hang together with the open Bay; their rim is the shore line at
mean sea level. Level: NOAA tide station 9414688 San Leandro Marina (6 km from the field): MSL 2.634 m and NAVD88 1.627 m above the same
station zero, so MSL = 1.007 m NAVD 88 (MHW 1.882, MHHW 2.077, MLLW -0.187). Ponds: water polygons (breaklines) of the 2021 lidar project
with the water level at the time of the flight. Lakes behind the hills and the coarse Bay: Census TIGER 2025 area water (public domain).
The lake of the golf course beside the airport: from the laser picture (water sends nothing back).
usage: python3 -I shore.py"""
import glob, os, sys, warnings, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
warnings.filterwarnings('ignore')
from ground import Y_OFF, bil
import pyogrio, shapely
from scipy import ndimage
from shapely import from_wkb, transform, get_coordinates
from shapely.geometry import Polygon, box
from shapely.ops import unary_union
from pyproj import Transformer
BL = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/metadata/CA_AlamedaCounty_2021_B21/CA_AlamedaCo_2_2021/breaklines.zip'
TIGER = 'https://www2.census.gov/geo/tiger/TIGER2025/AREAWATER/tl_2025_{}_areawater.zip'; COUNTIES = ['06001', '06081', '06075', '06013', '06085', '06041']
MSL, MHW, MHHW, MLLW = 2.634 - 1.627, 3.509 - 1.627, 3.704 - 1.627, 1.440 - 1.627


def rings(mask, f, tol, amin):
    """polygons of a boolean grid; f maps (row, col) edges to world x, z"""
    out = []; runs = []
    for j in range(mask.shape[0]):
        d = np.diff(np.concatenate([[0], mask[j].astype(np.int8), [0]])); runs += [box(a, j, b, j + 1) for a, b in zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0])]
    U = unary_union(runs)
    for g in getattr(U, 'geoms', [U]):
        w = transform(g, lambda q: np.column_stack(f(q[:, 1], q[:, 0]))).buffer(0)
        for p in getattr(w, 'geoms', [w]):
            if p.area < amin: continue
            s = p.buffer(6).buffer(-12).buffer(6) if tol > 3 else p; s = s.simplify(tol)
            out += [v for v in getattr(s, 'geoms', [s]) if v.area >= amin]
    return out


def dump_poly(p, dec=0, amin_hole=2000):
    r = lambda c: [[round(float(a), dec), round(float(b), dec)] if dec else [int(round(a)), int(round(b))] for a, b in list(c.coords)[:-1]]; d = {'ring': r(p.exterior)}; h = [r(i) for i in p.interiors if Polygon(i).area > amin_hole]
    return d | ({'holes': h} if h else {})


def main():
    J = {'what': 'water around the field', 'levels_navd88_m': {'station': 'NOAA 9414688 San Leandro Marina, 37.695 N 122.192 W, epoch 1983-2001', 'MSL': round(MSL, 3), 'MHW': round(MHW, 3), 'MHHW': round(MHHW, 3), 'MLLW': round(MLLW, 3), 'src': 'obs (https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/9414688/datums.json?units=metric)', 'advice': 'draw the Bay at y = 1.01 m; the DEM itself is flat at about 0 m under the open water'}, 'retrieved': time.strftime('%Y-%m-%d', time.gmtime()), 'sources': []}
    D = np.load(os.path.join(WORK, 'dem_mid.npy')); M = json.load(open(os.path.join(WORK, 'dem_mid.json'))); px = M['px']; low = ndimage.binary_opening(D < MSL, np.ones((3, 3), bool)); lab, n = ndimage.label(low); la, lo = F.world_to_ll(-9000, 3000); k = lab[int((M['lat1'] - la) / px), int((lo - M['lon0']) / px)]; bay = lab == k; print('bay cells', int(bay.sum()), 'label', k)
    f = lambda j, i: F.ll_to_world_np(M['lat1'] - np.asarray(j) * px, M['lon0'] + np.asarray(i) * px); win = box(-12800, -12800, 12800, 12800); B = [p.intersection(win) for p in rings(bay, f, 9.0, 40000)]; B = [q for p in B for q in getattr(p, 'geoms', [p]) if q.area > 40000]; J['bay'] = {'src': 'obs (rim of the 10 m DEM at mean sea level)', 'y': round(MSL, 2), 'extent': 'inside +-12.8 km, cut at that square', 'accuracy': 'about one DEM cell (10 m); mud flats and marsh edges move with the tide', 'polygons': [dump_poly(p) for p in B]}
    zp = os.path.join(DL, 'breaklines.zip'); gd = os.path.join(DL, 'bl')
    if not os.path.exists(zp): download(BL, zp)
    if not os.path.exists(gd): zipfile.ZipFile(zp).extractall(gd)
    J['sources'].append({'url': BL, 'sha256': sha256(zp), 'licence': 'US public domain (USGS 3DEP)'})
    tr = Transformer.from_crs(6420, 6318, always_xy=True); _, _, geo, _ = pyogrio.raw.read(glob.glob(gd + '/*.gdb')[0], layer='CA_AlamedaCo_2021_QL1_Upgrade_Waters_Edge_Breaklines'); P = []; UB = unary_union(B)
    for g in from_wkb(geo):
        y = float(np.median(get_coordinates(g, include_z=True)[:, 2])) * FTUS + Y_OFF; w = transform(shapely.force_2d(g), lambda q: np.column_stack(F.ll_to_world_np(*tr.transform(q[:, 0], q[:, 1])[::-1]))).buffer(0)
        for p in getattr(w, 'geoms', [w]):
            if p.area < 3000 or not p.intersects(win): continue
            q = p.intersection(win).difference(UB).buffer(-2).buffer(2)
            for v in getattr(q, 'geoms', [q]):
                if v.area > 3000 and v.area > 0.3 * p.area: P.append(dump_poly(v.simplify(3.0)) | {'y': round(y, 2), 'area_m2': round(v.area)})
    J['ponds'] = {'src': 'obs (water edge breaklines of the lidar project, flown 2019)', 'polygons': sorted(P, key=lambda p: -p['area_m2'])}
    Z = np.load(os.path.join(WORK, 'rasters.npz')); i0, i1, j0, j1 = [int(round(v)) for v in ((-500 - WIN[0]) / .5, (-250 - WIN[0]) / .5, 0, (-660 - WIN[1]) / .5)]; it = Z['inten'][j0:j1, i0:i1]; w = ndimage.binary_opening(it < 40, np.ones((3, 3), bool)); w = ndimage.binary_closing(w, iterations=3); lab, n = ndimage.label(w); s = np.bincount(lab.ravel()); s[0] = 0; w = ndimage.binary_fill_holes(lab == s.argmax()); L = rings(w, lambda j, i: (-500 + np.asarray(i) * .5, WIN[1] + np.asarray(j) * .5), 0.8, 500); jj, ii = np.nonzero(w); g = Z['low'][j0:j1, i0:i1][jj, ii]; J['golf_lake'] = {'src': 'obs (no laser echo from the water; outline from the 0.5 m laser picture)', 'y': round(float(np.nanpercentile(g, 25)) + Y_OFF, 2), 'polygons': [dump_poly(p, 1, 50) for p in L], 'area_m2': round(sum(p.area for p in L))}
    far = []; lakes = []; os.makedirs(os.path.join(DL, 'tiger'), exist_ok=True); DF = np.fromfile(os.path.join(OUT, 'terrain_mid.bin'), '<i2').reshape(1025, 1025) / 10
    for c in COUNTIES:
        z = os.path.join(DL, 'tiger', f'tl_2025_{c}_areawater.zip')
        if not os.path.exists(z): download(TIGER.format(c), z)
        J['sources'].append({'url': TIGER.format(c), 'sha256': sha256(z), 'licence': 'US public domain (US Census Bureau, TIGER/Line 2025)'}); m, _, geo, fl = pyogrio.raw.read(z); T = dict(zip(m['fields'], fl))
        for g, nm, a in zip(from_wkb(geo), T['FULLNAME'], T['AWATER']):
            if a < 3e5: continue
            w = transform(g, lambda q: np.column_stack(F.ll_to_world_np(q[:, 1], q[:, 0]))).buffer(0); nm = nm or ''
            if any(s in nm for s in ('Bay', 'Ocean', 'Strait', 'Hbr', 'Cove', 'Lagoon', 'Slough', 'Gate')) or 'Carquinez' in nm: far.append(w)
            elif w.intersects(win) and w.representative_point().within(win): c0 = w.representative_point(); y = float(DF[int((c0.y + 12800) / 25), int((c0.x + 12800) / 25)]); lakes.append(dump_poly(w.buffer(0).simplify(5) if w.geom_type == 'Polygon' else max(w.geoms, key=lambda v: v.area).simplify(5)) | {'name': nm, 'y': round(y, 1), 'area_m2': round(w.area)})
    W = unary_union(far).buffer(30).buffer(-30).intersection(box(-51200, -51200, 51200, 51200)).simplify(60); J['lakes'] = {'src': 'obs (Census TIGER outline; level from the DEM at a point inside)', 'polygons': lakes}; J['bay_far'] = {'src': 'obs (Census TIGER 2025 area water, simplified to 60 m)', 'y': round(MSL, 2), 'extent': 'inside +-51.2 km; use it outside +-12.8 km only', 'polygons': [dump_poly(p, 0, 2e6) for p in getattr(W, 'geoms', [W]) if p.area > 1e6]}
    dump(os.path.join(OUT, 'water.json'), J, indent=None, separators=(',', ':')); import gzip; b = open(os.path.join(OUT, 'water.json'), 'rb').read(); n = lambda L: (len(L), sum(len(p['ring']) + sum(len(h) for h in p.get('holes', [])) for p in L)); print({k: n(J[k]['polygons']) for k in ('bay', 'ponds', 'golf_lake', 'lakes', 'bay_far')}, len(b), 'gzip', len(gzip.compress(b, 9)), J['golf_lake']['y'], J['golf_lake']['area_m2'], [(l['name'], l['y']) for l in lakes]); t = [(round(float(Polygon(p['ring']).distance(shapely.Point(0, 0)))), p['y'], p['area_m2']) for p in P]; print('nearest ponds', sorted(t)[:5]); print('Bay to ARP', round(min(p.distance(shapely.Point(0, 0)) for p in B)))


if __name__ == '__main__': main()
