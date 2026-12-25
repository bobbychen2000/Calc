"""Checks of the height data against other sources -> heights/checks.json.

1 runway paint in the laser picture against the NASR axis and thresholds (place); 2 roof edges against NAIP 2024 (place); 3 heights from
the shadows of NAIP 2024 against the laser (height, and that a building is still there); 4 the ground the app draws today
(site.groundY: a blend of straight lines between the NASR points) against the measured ground. The level check against the NASR runway
points is in field_ground.json. usage: python3 -I checks.py"""
import os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
import bld_lib as BL
import sun_naip as SN
from ground import bil, Y_OFF
from PIL import Image
from scipy import ndimage
from shapely.geometry import Polygon
from shapely import contains_xy
Image.MAX_IMAGE_PIXELS = None


def strip(a, s0, s1, c0, c1):
    C = [F.rwy_to_world(a, s, c) for s in (s0, s1) for c in (c0, c1)]; X = [p[0] for p in C]; Z = [p[1] for p in C]; P = load_points(min(X), min(Z), max(X), max(Z)); A = F.rwy_axis(a); px = P['x'] - A['origin'][0]; pz = P['z'] - A['origin'][1]; s = px * A['dir'][0] + pz * A['dir'][1]; c = px * A['right'][0] + pz * A['right'][1]; m = (s >= s0) & (s < s1) & (c >= c0) & (c < c1) & (P['ret'] == 1); return s[m], c[m], P['inten'][m].astype(float)


def white(v, i, lo, hi, a, b):
    """inner and outer rim of a painted stripe between a and b, half brightness"""
    k = ((v - lo) / 0.1).astype(int); n = int((hi - lo) / 0.1) + 1; y = np.bincount(k, i, n) / np.maximum(np.bincount(k, minlength=n), 1); x = lo + (np.arange(n) + 0.5) * 0.1; m = (x >= a) & (x <= b); x, y = x[m], y[m]; t = (np.percentile(y, 30) + np.percentile(y, 98)) / 2; return x[y > t].min(), x[y > t].max()


def paint():
    out = {}
    for a, hw, s_ in (('10R', 22.86, range(280, 1500, 160)), ('10L', 11.43, range(60, 860, 160))):
        r = []
        for s0 in s_: s, c, i = strip(a, s0, s0 + 100, -hw - 3, hw + 3); q = [white(c, i, -hw - 3, hw + 3, g * (hw - 0.6) - 1.5, g * (hw - 0.6) + 1.5) for g in (-1, 1)]; r.append(float((sum(q[0]) + sum(q[1])) / 4))
        out[f'edge_stripes_{a}_middle_right_of_nasr_axis_m'] = [round(v, 2) for v in r]
    for e in ('10R', '28L'): t = F.thr_disp_m(e); s, c, i = strip(e, t - 8, t + 14, -18, 18); q = white(s, i, t - 8, t + 14, t - 4, t + 4); out[f'threshold_bar_{e}_outer_edge_minus_nasr_threshold_m'] = round(float(q[0] - t), 2)
    ax = F.rwy_axis('10R'); r = float(np.median(out['edge_stripes_10R_middle_right_of_nasr_axis_m'] + out['edge_stripes_10L_middle_right_of_nasr_axis_m'])); al = (out['threshold_bar_10R_outer_edge_minus_nasr_threshold_m'] - out['threshold_bar_28L_outer_edge_minus_nasr_threshold_m']) / 2; out['laser_minus_nasr_world_m'] = {'x_east': round(r * ax['right'][0] + al * ax['dir'][0], 2), 'z_south': round(r * ax['right'][1] + al * ax['dir'][1], 2)}; return out


def roofs():
    G = json.load(open(HWD + '/refs/cache/naip/naip_2024_hwd_rgb.json')); im = np.asarray(Image.open(HWD + '/refs/cache/naip/naip_2024_hwd_rgb.jpg').convert('L')).astype(float); B = [b for b in json.load(open(os.path.join(WORK, 'buildings_raw.json'))) if b.get('parts')]; su = json.load(open(os.path.join(WORK, 'sun_naip.json')))['2024']; az, el = su['sun_az_deg'], su['sun_el_deg']; sd = np.array([-math.sin(math.radians(az)), math.cos(math.radians(az))]); cot = 1 / math.tan(math.radians(el))

    def lum(x, z): E, N = F.world_to_utm10_np(x, z); return ndimage.map_coordinates(im, [(G['origin_N'] - N) / 0.6 - 0.5, (E - G['origin_E']) / 0.6 - 0.5], order=1)
    reg = []; sh = []
    for b in B:
        p = b['parts'][0]; r = np.array(p['ring']); cen = np.array(Polygon(r).centroid.coords[0]); K = p['roof']; M = {'c': K['centre'], 'u': K['ridge_axis'], 'n': [-K['ridge_axis'][1], K['ridge_axis'][0]], 'knots': K['profile'], 'e': K['slope_along_ridge']}; rows = []
        for i in range(len(r)):
            A, C = r[i], r[(i + 1) % len(r)]; L = np.hypot(*(C - A))
            if L < 12: continue
            u = (C - A) / L; n = np.array([-u[1], u[0]]); n = n if (A - cen) @ n > 0 else -n; t = np.arange(-3.5, 3.6, 0.1); q = np.median([lum(A[0] + u[0] * L * w + n[0] * t, A[1] + u[1] * L * w + n[1] * t) for w in np.linspace(0.12, 0.88, 41)], 0); g = np.abs(np.gradient(ndimage.gaussian_filter1d(q, 3))); j = int(g.argmax())
            if g[j] > 2.0 and 8 < j < len(t) - 8: rows.append((n[0], n[1], float(t[j])))
            f = float(sd @ n)
            if L >= 15 and f > 0.75:
                s = np.arange(-3, 20, 0.25); pr = np.median([lum(A[0] + u[0] * L * w + sd[0] * s, A[1] + u[1] * L * w + sd[1] * s) for w in np.linspace(0.3, 0.7, 25)], 0); gr = np.gradient(ndimage.gaussian_filter1d(pr, 1.5)); j = int(np.argmax(np.where(s > 1.0, gr, -9))); rim = [v['h'] for v in p['parapet'] if v['edge'] == i and v.get('h')]; mid = (A + C) / 2; sh.append({'building': b['id'], 'name': b.get('name'), 'faces_hdg': round(math.degrees(math.atan2(n[0], -n[1])) % 360), 'laser_h': round(max(rim) if rim else float(BL.roof_at(M, *mid)), 2), 'shadow_h': round(float(s[j] / cot), 2)})
        if len(rows) >= 3 and np.ptp([v[0] for v in rows]) > 0.8: q = np.array(rows); d = np.linalg.lstsq(q[:, :2], q[:, 2], rcond=None)[0]; reg.append({'building': b['id'], 'name': b.get('name'), 'top_h': b['top_h'], 'dx_east': round(float(d[0]), 2), 'dz_south': round(float(d[1]), 2), 'edges': len(rows), 'rest_rms': round(float(np.sqrt(np.mean((q[:, 2] - q[:, :2] @ d) ** 2))), 2)})
    d = np.array([(v['dx_east'], v['dz_south'], v['top_h']) for v in reg]); e = np.array([(v['laser_h'], v['shadow_h']) for v in sh]); ok = np.abs(e[:, 0] - e[:, 1]) < 2.5
    for v, k in zip(sh, ok): v['used'] = bool(k)
    return {'naip2024_roof_minus_laser_roof': {'buildings': len(reg), 'median_dx_east_m': round(float(np.median(d[:, 0])), 2), 'median_dz_south_m': round(float(np.median(d[:, 1])), 2), 'p90_distance_m': round(float(np.percentile(np.hypot(d[:, 0], d[:, 1]), 90)), 2), 'list': reg}, 'shadow_heights_naip2024': {'sun': su, 'facades': len(sh), 'used': int(ok.sum()), 'median_shadow_minus_laser_m': round(float(np.median(e[ok, 1] - e[ok, 0])), 2), 'std_m': round(float(np.std(e[ok, 1] - e[ok, 0])), 2), 'not_used': 'shadow falls on another roof, a tree or a parked body, or a bright roof hides the edge', 'list': sh}}


def app_ground():
    J = json.load(open(os.path.join(OUT, 'field_ground.json')))['grid']; q = np.fromfile(os.path.join(OUT, 'field_ground.bin'), '<i2').reshape(J['nz'], J['nx']) / 100; js = "import fs from 'fs';const {buildSite}=await import('file://%s/js/world/site.js');const s=buildSite(JSON.parse(fs.readFileSync('%s/data/hwd_airport.json')));const o=[];for(let z=-800;z<=640;z+=20)for(let x=-880;x<=900;x+=20)o.push([x,z,+s.groundY(x,z).toFixed(3),s.surface(x,z)]);console.log(JSON.stringify(o))" % (HWD, HWD)
    o = json.loads(subprocess.run(['node', '--input-type=module', '-e', js], capture_output=True, text=True, check=True).stdout); f = json.load(open(HWD + '/refs/cache/osm/khwd_features.json'))['features']; AP = Polygon([F.wgs84_to_world(*p) for p in f['aerodrome'][0]['ll']]).buffer(0); x, z, y = (np.array([v[k] for v in o], float) for k in range(3)); s = np.array([v[3] for v in o]); m = contains_xy(AP, x, z); d = y - ndimage.map_coordinates(q, [(z - J['z0']) / J['step_m'], (x - J['x0']) / J['step_m']], order=1); out = {}
    for nm, k in (('whole aerodrome', m), ('runway', m & (s == 'runway')), ('taxiway and taxilane', m & np.isin(s, ['taxiway', 'taxilane'])), ('apron', m & (s == 'apron')), ('grass and buildings', m & (s == 'grass'))): out[nm] = {'n': int(k.sum()), 'median_m': round(float(np.median(d[k])), 2), 'rms_m': round(float(np.sqrt(np.mean(d[k] ** 2))), 2), 'min_m': round(float(d[k].min()), 2), 'max_m': round(float(d[k].max()), 2)}
    return {'what': 'site.groundY of the app (straight lines between NASR points, blended) minus the measured ground, 20 m raster', **out}


if __name__ == '__main__':
    R = {'survey': 'CA_AlamedaCo_2_2021, flown 2019-08-14 and 2019-08-15', 'runway_paint': paint(), **roofs(), 'app_ground_today': app_ground(), 'lidar_control': json.load(open(os.path.join(WORK, 'lidar_control.json')))}
    dump(os.path.join(OUT, 'checks.json'), R); print(json.dumps({k: ({a: b for a, b in v.items() if a != 'list'} if isinstance(v, dict) else v) for k, v in R.items()}, indent=1))
    for v in R['naip2024_roof_minus_laser_roof']['list']: print(v)
