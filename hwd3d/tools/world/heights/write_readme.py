"""Puts the results together for the builders -> heights/buildings_lidar.json, objects_lidar.json, laser_picture.{png,json}, README.md.

Adds to the raw measurements: rims without the walls of higher neighbours, door evidence, entrance arches, the height the app draws today,
and the fire-station corner that was rebuilt after the survey (heights from shadows). usage: python3 -I write_readme.py"""
import os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *   # noqa: F403
import bld_lib as BL
from ground import bil, Y_OFF
from PIL import Image
from shapely.geometry import Polygon, Point
from shapely.ops import unary_union

r2 = lambda v: round(float(v), 2)
RAW = {k: json.load(open(os.path.join(WORK, k + '.json'))) for k in ('buildings_raw', 'objects_raw', 'doors_raw', 'sun_naip', 'lidar_source')}
G = np.load(os.path.join(WORK, 'ground1m.npz'))['g']
LEAN = 0.12                                    # m east per m of height, eastern sheet of NAIP 2024 (checks.json, roofs)
SUN = RAW['sun_naip']['2024']; SHX = SUN['shadow_m_per_m'] * math.sin(math.radians(SUN['sun_az_deg'])); PER = SHX + LEAN   # west-east metres between the picture of a west roof edge and its shadow edge, per metre of height


def app_heights():
    js = "import fs from 'fs';const {buildSite}=await import('file://%s/js/world/site.js');const s=buildSite(JSON.parse(fs.readFileSync('%s/data/hwd_airport.json')));console.log(JSON.stringify(s.buildings.map(b=>[b.id,b.height_m,b.height_src])))" % (HWD, HWD); return {a: (b, c) for a, b, c in json.loads(subprocess.run(['node', '--input-type=module', '-e', js], capture_output=True, text=True, check=True).stdout)}


def roofmodel(p): K = p['roof']; return {'c': K['centre'], 'u': K['ridge_axis'], 'n': [-K['ridge_axis'][1], K['ridge_axis'][0]], 'knots': K['profile'], 'e': K['slope_along_ridge']}


def rims(p, higher):
    """edges with a rim over the roof surface, without edges that lean against something higher"""
    r = np.array(p['ring']); cen = Polygon(r).representative_point(); E = []; tot = 0
    for q in p['parapet']:
        a, c = r[q['edge']], r[(q['edge'] + 1) % len(r)]; L = q['len']; u = (c - a) / np.hypot(*(c - a)); n = np.array([-u[1], u[0]]); m = (a + c) / 2; out = [m + n * s for s in (0.9, -0.9)]; o = [Point(*v) for v in out if not Polygon(r).buffer(0).contains(Point(*v))]; tot += L; eave = float(BL.roof_at(roofmodel(p), m[0], m[1]))
        if q.get('h') and q['cover'] >= 0.5 and 0.2 <= q['h'] - eave <= 1.9 and not any(g.contains(v) for g in higher for v in o): E.append((q['edge'], L, q['h'], q['cover']))
    if not E or sum(e[1] for e in E) < 0.25 * tot: return None
    return {'h': r2(np.average([e[2] for e in E], weights=[e[1] for e in E])), 'edges': [e[0] for e in E], 'share_of_outline': r2(sum(e[1] for e in E) / tot), 'what': 'the wall or its trim stands above the roof surface at these edges'}


def bifold():
    """door bays of the 180 m hangar (osm:way/204801541) from the ledge at its south-east facade"""
    d = max((o for o in RAW['doors_raw'] if o['building'] == 'osm:way/204801541' and o['faces_hdg'] == 150), key=lambda o: o['facade_len']); a, u = np.array(d['from_corner']), np.array(d['along']); t = math.radians(d['faces_hdg']); n = np.array([math.sin(t), -math.cos(t)]); L = d['facade_len']; C = np.array([a + u * s + n * k for s in (0, L) for k in (0, 3)]); P = load_points(C[:, 0].min() - 1, C[:, 1].min() - 1, C[:, 0].max() + 1, C[:, 1].max() + 1); h = P['y'] - bil(G, WIN[0], WIN[1], 1.0, P['x'], P['z']); s = (P['x'] - a[0]) * u[0] + (P['z'] - a[1]) * u[1]; k = (P['x'] - a[0]) * n[0] + (P['z'] - a[1]) * n[1]; m = (h > 4.7) & (h < 5.6) & (k > 1.0) & (k < 2.6) & (s > 0) & (s < L); b = np.zeros(int(L / 0.25) + 1, bool); b[(s[m] / 0.25).astype(int)] = True; edge = np.diff(np.concatenate([[0], b.astype(int), [0]])); R = [(i * 0.25, j * 0.25) for i, j in zip(np.nonzero(edge == 1)[0], np.nonzero(edge == -1)[0])]; J = []
    for x in R:
        if J and x[0] - J[-1][1] < 0.45: J[-1] = (J[-1][0], x[1])
        else: J.append(x)
    J = [x for x in J if x[1] - x[0] > 10]; return {'facade_from': [r2(v) for v in a], 'along': [round(float(v), 4) for v in u], 'faces_hdg': d['faces_hdg'], 'bays': [{'from_m': r2(x0), 'to_m': r2(x1), 'width': r2(x1 - x0), 'fold_h': r2(np.median(h[m & (s > x0) & (s < x1)])), 'ledge_reach': r2(np.percentile(k[m & (s > x0) & (s < x1)], 95))} for x0, x1 in J]}


# readings on NAIP 2024, enlarged to 0.045 to 0.07 m a pixel: picture of the roof (x0, z0, x1, z1) and the west-east distance from its west edge to the shadow edge
NEW = [('main', 'fire station, main hall: two single-pitch roofs side by side, solar panels on both', [272.0, 579.3, 327.2, 588.0], 11.3, 9.3, 'shed, high side north'), ('main2', 'fire station, main hall, southern half', [271.8, 588.0, 327.2, 597.9], 11.1, 9.2, 'shed, high side north'), ('north', 'fire station, lower flat part on the north side', [274.8, 573.2, 324.5, 579.3], 6.0, None, 'flat'), ('garage', 'long garage north of the station, solar panels', [292.3, 498.6, 327.4, 523.8], 6.8, 5.6, 'shed, high side north'), ('shed_north', 'smaller building with solar panels', [309.9, 481.8, 327.4, 491.3], 6.7, 5.5, 'shed, high side north'), ('tower_high', 'training building, higher part (stairs) in the north-west', [347.0, 514.6, 353.0, 520.6], 13.7, None, 'flat'), ('tower', 'training building with an open top floor', [347.0, 514.6, 374.0, 526.5], 10.9, None, 'flat'), ('house_grey', 'training house with a dark roof', [363.8, 482.8, 378.4, 500.0], 9.5, None, 'gable'), ('house_tan', 'training house with a tan hip roof, eave', [349.5, 488.0, 359.8, 501.5], 2.8, None, 'hip'), ('white', 'white building', [391.0, 493.3, 404.3, 502.2], 5.7, 4.3, 'shed, high side north'), ('white_low', 'white building, lower part', [391.0, 489.2, 403.0, 493.3], 3.5, None, 'flat'), ('blocks', 'concrete training blocks, walls', [394.3, 515.4, 413.0, 540.0], 2.8, None, 'flat'), ('deck', 'raised deck 3.5 m wide on posts, upper edge; its lower edge is at 8.2 m', [420.5, 505.0, 424.0, 526.0], 9.5, None, 'flat')]


def rebuilt():
    f = json.load(open(os.path.join(HWD, 'refs', 'cache', 'osm', 'khwd_features.json')))['features']; AP = Polygon([F.wgs84_to_world(*p) for p in f['aerodrome'][0]['ll']]).buffer(0); out = []
    for i, what, (x0, z0, x1, z1), d1, d2, roof in NEW:
        h1 = d1 / PER; h2 = d2 / PER if d2 else None; s = LEAN * (h1 + (h2 or h1)) / 2; b = [[r2(x0 - s), r2(z0 + 0.3)], [r2(x1 - s), r2(z0 + 0.3)], [r2(x1 - s), r2(z1 + 0.3)], [r2(x0 - s), r2(z1 + 0.3)]]; c = np.mean(b, 0); out.append({'id': 'naip2024:fire_' + i, 'what': what, 'ring': b, 'roof': roof, 'h_high': r2(h1), 'h_low': r2(h2) if h2 else None, 'ground_y': r2(float(bil(G, WIN[0], WIN[1], 1.0, [c[0]], [c[1]])[0]) + Y_OFF), 'inside_osm_aerodrome': bool(AP.contains(Point(*c)))})
    return {'src': 'inf (shadow lengths on NAIP 2024, sun and lean of the picture from checks.json)', 'error_m': 1.0, 'why_not_laser': 'the laser flew in August 2019 and saw the old buildings; NAIP 2022 shows the site under construction, NAIP 2024 finished', 'formula': f'height = distance / {PER:.3f}: shadow {SHX:.3f} m to the west plus {LEAN} m lean of the picture to the east per metre of height', 'parts': out}


OPEN = [{'building': 'osm:way/204801541', 'bay': 2, 'seen': 'NAIP 2024', 'plate_m': [29, 4.6], 'centre': [1.0, -517.5]}, {'building': 'osm:way/204802919', 'facade_faces_hdg': 330, 'seen': 'NAIP 2022 and 2024', 'plate_m': [25.5, 4.0], 'centre': [38.0, -499.5]}, {'building': 'osm:way/204801541', 'bay': 3, 'seen': 'NAIP 2022', 'plate_m': [None, None], 'centre': [20.0, -527.0]}]
ARCH = [('osm:way/204801541', 330, [25, 77, 139], [28, 27, 31], 2.8, 8.4), ('osm:way/204802919', 150, [13], [27], 3.3, 8.2)]


def picture(q=0.25):
    """laser intensity of first returns as a grey picture: paint, signs and pavement of August 2019, without lean or shadows"""
    x0, z0, x1, z1 = -900.0, -840.0, 920.0, 700.0; nx, nz = int((x1 - x0) / q), int((z1 - z0) / q); S = np.zeros(nx * nz, np.float32); N = np.zeros(nx * nz, np.uint16)
    for i in range(int(np.floor(x0 / CELL)), int(np.ceil(x1 / CELL))):
        for j in range(int(np.floor(z0 / CELL)), int(np.ceil(z1 / CELL))):
            P = load_points(max(x0, i * CELL), max(z0, j * CELL), min(x1, (i + 1) * CELL), min(z1, (j + 1) * CELL)); m = P['ret'] == 1; k = np.clip(((P['z'][m] - z0) / q).astype(int), 0, nz - 1) * nx + np.clip(((P['x'][m] - x0) / q).astype(int), 0, nx - 1); np.add.at(S, k, P['inten'][m].astype(np.float32)); np.add.at(N, k, 1)
    T = np.where(N > 0, S / np.maximum(N, 1), 0).reshape(nz, nx); from scipy import ndimage; T = np.where(N.reshape(nz, nx) > 0, T, ndimage.uniform_filter(T, 3) * 9 / np.maximum(ndimage.uniform_filter((N.reshape(nz, nx) > 0).astype(np.float32), 3) * 9, 1)); Image.fromarray(np.clip(T * 1.25, 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'laser_picture.jpg'), quality=90); dump(os.path.join(OUT, 'laser_picture.json'), {'what': 'laser intensity (1550 or 1064 nm, no unit) of the USGS survey flown 2019-08-14/15, 0.25 m a pixel, true to place within 0.2 m, no shadows, no lean', 'licence': 'US public domain (USGS 3DEP)', 'width': nx, 'height': nz, 'pixel_m': q, 'x0': x0, 'z0': z0, 'pixel_centre': 'x = x0 + (col + 0.5) * pixel_m, z = z0 + (row + 0.5) * pixel_m', 'use': 'runway and taxiway paint, lead-on curves, tie-down lines as painted in 2019; compare with NAIP 2024 before use'})


def readme(B):
    C = json.load(open(os.path.join(OUT, 'checks.json'))); FG = json.load(open(os.path.join(OUT, 'field_ground.json'))); TJ = json.load(open(os.path.join(OUT, 'terrain.json'))); size = lambda f: os.path.getsize(os.path.join(OUT, f)); gz = lambda f: len(__import__('gzip').compress(open(os.path.join(OUT, f), 'rb').read(), 9)); L = RAW['lidar_source']; n = C['naip2024_roof_minus_laser_roof']; s = C['shadow_heights_naip2024']; rows = [('field_ground.bin / .json', 'bare earth of the field, 4 m nodes, centimetres; both runway surfaces as profiles with cross fall'), ('buildings_lidar.json', 'every building of data/hwd_airport.json and 14 more: outline, roof profile, rim, things on the roof, door evidence; the fire station rebuilt after the survey'), ('objects_lidar.json', 'signs, REIL, PAPI, VASI, wind cones, weather station, poles, fuel places, tower in detail, fence heights'), ('buildings_around.json', 'houses and halls around the airport inside the laser window, automatic'), ('terrain_mid.bin, terrain_far.bin / terrain.json', '25 m grid over 25.6 km and 200 m grid over 102 km, decimetres'), ('water.json', 'Bay, ponds, lakes with levels'), ('laser_picture.jpg / .json', 'laser intensity, 0.25 m a pixel: paint and signs of 2019'), ('checks.json', 'all checks, building by building')]
    t = ['# Heights of Hayward Executive: data for the builders', '', 'Made by `hwd3d/tools/world/heights/` (order of the scripts: `common.py`). Facts, tables and limits: `../facts_heights.md`.', '', '**Frame**: `ltp-nad83-2011-hwd`, x east, z south, metres. y is the NAVD 88 height on the level of the FAA NASR survey. `h` is always the height above `ground_y` of the thing.', '', f"**Source**: USGS 3DEP laser survey CA_AlamedaCo_2_2021, {L['points_kept'] / 1e6:.0f} million returns in the window, **flown 14 and 15 August 2019**, public domain. What was built later is not in it.", '', '| File | Bytes | gzip | Content |', '|---|---|---|---|']
    for f, w in rows:
        a = [x.strip() for x in f.replace(' / .json', ',' + f.split(' / ')[0].split('.')[0].split(',')[-1].strip() + '.json').replace(' / terrain.json', ', terrain.json').split(',')]; a = [x for x in a if os.path.exists(os.path.join(OUT, x))]; t.append(f"| `{f}` | {sum(size(x) for x in a):,} | {sum(gz(x) for x in a):,} | {w} |")
    t += ['', '## How to read it', '', '- `field_ground.bin`: int16, little endian, centimetres, row by row from north-west; node (i, j) stands at x0 + 4 i, z0 + 4 j. Bilinear between nodes. On the runways use the profiles in `field_ground.json` (`along_m`, `across_m`, `y`), they are smooth.', '- `terrain_*.bin`: int16, decimetres, same order, square grids of 2^n + 1 nodes. For the page store the difference to the plane through the three earlier neighbours and pack it: the sizes are in `terrain.json`.', '- Roof: `profile` is a list of [d, h]. Point (x, z) has s = (p - centre) . u and d = (p - centre) . n with u = `ridge_axis`, n = (-u_z, u_x). Roof height = profile(d) + slope_along_ridge * s.', '- `rim`: the wall or its trim stands above the roof at these edges (edge k goes from ring point k to k + 1). Nearly all hangar rows have it: from the ground they look flat, not gabled.', '- `mapped_outline` compares the old outline of data/hwd_airport.json with the measured one.', '', '## How good it is', '', f"- Level: NASR minus laser at 10 runway points {FG['nasr_minus_lidar']['min_m']} to {FG['nasr_minus_lidar']['max_m']} m, median {FG['nasr_minus_lidar']['median_m']} m; this median is added to every y.", f"- Place: runway paint in the laser picture lies {C['runway_paint']['laser_minus_nasr_world_m']['x_east']} m east and {C['runway_paint']['laser_minus_nasr_world_m']['z_south']} m south of the NASR geometry. No shift was applied.", f"- Roof edges on NAIP 2024 against the laser: median {n['median_dx_east_m']} m east, {n['median_dz_south_m']} m south over {n['buildings']} buildings; 90 % within {n['p90_distance_m']} m. Most of it is the lean of the photograph.", f"- Heights from shadows on NAIP 2024 against the laser: {s['used']} facades, median {s['median_shadow_minus_laser_m']} m, scatter {s['std_m']} m.", f"- Ground grid against the 1 m model: {[r for r in FG['steps_compared_with_1m_model_inside_aerodrome'] if r['step_m'] == 4.0][0]['rms_m']} m RMS; on the runways {FG['grid_minus_runway_surface']['rms_m']} m.", f"- Terrain grid against the 10 m DEM: {TJ['grids'][0]['error_against_10m_dem']['rms_m']} m RMS (25 m grid), {TJ['grids'][1]['error_against_10m_dem']['rms_m']} m (200 m grid).", '']
    open(os.path.join(OUT, 'README.md'), 'w').write('\n'.join(t))


def main():
    H = app_heights(); B = []; polys = [(b['id'], i, Polygon(p['ring']).buffer(0), p['roof']['ridge_h']) for b in RAW['buildings_raw'] if b.get('parts') for i, p in enumerate(b['parts'])]; fold = bifold()
    for b in RAW['buildings_raw']:
        if not b.get('parts'): B.append(b); continue
        b = {**b, 'exists': True}; top = 0
        for i, p in enumerate(b['parts']):
            hi = [g for bid, j, g, h in polys if (bid, j) != (b['id'], i) and h > p['roof']['ridge_h'] - 0.1]; R = rims(p, hi); p.pop('parapet', None); p.pop('h_correction', None); top = max(top, p['roof']['ridge_h'], R['h'] if R else 0)
            if R: p['rim'] = R
        b['top_h'] = r2(top); b['height_in_app_2026_12'] = H.get(b['id'], (None,))[0]; L = [r for r in RAW['objects_raw']['door_rails'] if r['building'] == b['id'] and (b['id'] == 'osm:way/204798810' or all(e['h'][1] - e['h'][0] < 0.7 and e['h'][0] > 3 and e['points'] >= 20 for e in r['ends']))]; b['door_evidence'] = [{'kind': 'sliding_door_rail', 'faces_hdg': r['faces_hdg'], 'facade_mid': r['facade_mid'], 'facade_len': r['facade_len'], 'rail_h': r2(np.median([e['h'][1] for e in r['ends']])), 'past_corner_m': [e['length'] for e in r['ends']], 'src': 'obs rail, inf that it carries a sliding door'} for r in L]
        if b['id'] == 'osm:way/204801541': b['door_evidence'].append({'kind': 'bifold_doors', **fold, 'src': 'obs ledge (fold line), inf that these are bi-fold doors about twice the fold height high'})
        b['door_evidence'] += [{'kind': 'open_door_on_photograph', **{k: v for k, v in o.items() if k != 'building'}, 'src': 'obs plate in front of the facade'} for o in OPEN if o['building'] == b['id']]
        for bid, hd, cs, ws, sag, h in ARCH:
            if bid != b['id']: continue
            mr = np.array(Polygon(b['parts'][0]['ring']).minimum_rotated_rectangle.exterior.coords)[:-1]; cen = mr.mean(0); A = []
            for k in range(4):
                a, c = mr[k], mr[(k + 1) % 4]; ln = np.hypot(*(c - a)); u = (c - a) / ln; n = np.array([-u[1], u[0]]); n = n if (a - cen) @ n > 0 else -n
                if abs((math.degrees(math.atan2(n[0], -n[1])) - hd + 180) % 360 - 180) < 20: A = [{'middle': [r2(v) for v in a + u * s], 'chord': w, 'depth': sag, 'h': h, 'out_hdg': hd} for s, w in zip(cs, ws)]
            b['entrance_arches'] = {'what': 'curved thin beam in front of the facade with cross members back to the wall (sun shade over an entrance)', 'src': 'obs (chord +-2 m, height +-0.4 m)', 'list': A}
        for p in b['parts']:
            K = [q[1] for q in p['roof'].get('profile', [])] or [0]
            if p['roof']['kind'] in ('butterfly', 'multi_gable') and max(K) - min(K) < 0.35: p['roof']['kind'] = 'flat'
        if b['id'] == 'osm:way/479071719':   # the only roof that is no pushed profile: a sloping rim on all four sides around a lower flat roof
            K = np.array(b['parts'][0]['roof']['profile']); b['parts'][0]['roof'] = {'kind': 'mansard_rim', 'eave_h': [r2(K[0, 1]), r2(K[-1, 1])], 'crest_h': r2(K[:, 1].max()), 'ridge_h': r2(K[:, 1].max()), 'crest_inset': r2(K[1, 0] - K[0, 0]), 'inner_roof_h': b['parts'][1]['roof']['ridge_h'], 'what': 'from the eave the roof rises inward to the crest on all four sides, then drops to the flat roof of the second part'}
        if b['id'] == 'osm:way/204803620': T = RAW['objects_raw']['tower']; b['top_h'] = T['cab']['roof_rail_h']; b['note'] = f"shape of the tower: objects_lidar.json, tower. top_h is the rail on the cab roof; beacon {T['beacon']['top_h']} m, highest antenna {T['antennas'][0]['top_h']} m. The parts here are the cab roof and the low roofs only"
        if b['kind'] in ('t_hangar_row', 'box_hangar'): p = b['parts'][0]; same = unary_union([Polygon(q['ring']).buffer(0.1) for q in b['parts'] if abs(q['roof']['ridge_h'] - p['roof']['ridge_h']) < 0.6]); w = sorted(np.hypot(*np.diff(np.array(same.minimum_rotated_rectangle.exterior.coords)[:3], axis=0).T)); e = min(p['roof']['eave_h']); b['class_by_measure'] = {'width': r2(w[0]), 'length': r2(w[1]), 'eave_h': e, 'class': 'row for small aircraft (T-hangar proportions)' if w[1] / w[0] > 3 and e < 4.8 and w[0] > 14 else 'single-sided low row' if w[1] / w[0] > 3 and w[0] < 12 else 'row of large bays (eave over 6 m, too high for T-hangars)' if w[1] / w[0] > 3 else 'box hangar', 'src': 'obs measures, inf class'}
        B.append(b)
    miss = [(b['id'], b.get('name'), b['mapped_outline']['max_edge_distance_m'], b['mapped_outline']['centre_shift_m'], b['mapped_outline']['iou_with_lidar']) for b in B if b.get('mapped_outline')]
    head = {'frame': 'ltp-nad83-2011-hwd: x east, z south, metres; y NAVD 88 on the level of the FAA NASR survey', 'survey': 'USGS 3DEP CA_AlamedaCo_2_2021, flown 2019-08-14 and 2019-08-15, public domain', 'heights': 'h = metres above ground_y of the building; absolute y = ground_y + h', 'src_rule': 'measured from the laser points = obs unless an item says inf'}
    dump(os.path.join(OUT, 'buildings_lidar.json'), {**head, 'part': 'ring; roof: profile [[d, h], ...] across the ridge axis (d metres from centre, positive to the right of ridge_axis seen from above, i.e. along n = (-u_z, u_x)), pushed along ridge_axis, plus slope_along_ridge * s; rim: height of the wall top where it stands above the roof', 'buildings': B, 'rebuilt_after_survey': rebuilt()}, indent=None, separators=(',', ':'))
    O = RAW['objects_raw']; dump(os.path.join(OUT, 'objects_lidar.json'), {**head, 'segmented_circle': O['segmented_circle'], 'infield': O['infield'], 'named': O['named'], 'terminal': O['terminal'], 'fuel_places': O['fuel_places'], 'tower': O['tower'], 'fences': O['fences'], 'not_found': ['runway and taxiway edge lights: no return and nothing in the noise class (fixtures too small and dark)', 'wind cones near 10L and 10R: nothing stood there in August 2019 (highest return 0.2 m); NAIP 2022 and 2024 show an orange object at both']}, indent=None, separators=(',', ':'))
    picture(); readme(B); print(len(B), 'buildings'); print('outlines off by more than 1 m:', [m for m in miss if m[2] > 1.0]); print(json.dumps(rebuilt()['parts'])); print(json.dumps(fold)); [print(b['name'] or b['id'], b['top_h'], 'app', b['height_in_app_2026_12'], [(p['roof']['kind'], p['roof']['eave_h'], p['roof']['ridge_h'], (p.get('rim') or {}).get('h')) for p in b['parts']], [d['kind'] + ' ' + str(d.get('faces_hdg')) for d in b['door_evidence']], (b.get('class_by_measure') or {}).get('class')) for b in B if b.get('parts')]


if __name__ == '__main__': main()
