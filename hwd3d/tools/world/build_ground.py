#!/usr/bin/env python3
"""Ground of the field: vectors and pictures (phase 4, W1; docs/phase4_design.md 4).

  python3 -B tools/world/build_ground.py facts     out/phase4/{paint_parking,heights/water}.json -> data/ground/facts_ground.json (trimmed copy, committed)
  python3 -B tools/world/build_ground.py vectors   facts_ground.json -> data/ground/pavement.js, data/ground/water.js
  python3 -B tools/world/build_ground.py asphalt   laser picture + NAIP 2024 -> js/world/tex/asphalt_*.webp, pavement_tone.webp (or one of them: tone, detail)
  python3 -B tools/world/build_ground.py photos    NAIP 2024 -> js/world/tex/naip_*.webp, and js/world/tex/pictures.json for all pictures
  python3 -B tools/world/build_ground.py town      the tiles of tools/world/fetch_town_picture.py -> js/world/tex/naip_town.webp

Heights are packed by tools/world/pack_heights.mjs. The laser picture itself (17 MB) is not committed: tools/world/heights/ makes it again from the public survey
(CA_AlamedaCo_2_2021). Frame: ltp-nad83-2011-hwd, x east, z south, metres. Laser places are moved by +0.205 m in x and -0.055 m in z onto the FAA survey.
"""
import hashlib, json, math, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path[:0] = [os.path.join(ROOT, 'tools', 'common')]
import hwd_frame as F
P4 = os.path.join(ROOT, 'out', 'phase4'); DATA = os.path.join(ROOT, 'data', 'ground'); TEX = os.path.join(ROOT, 'js', 'world', 'tex')
SHIFT = (0.205, -0.055)
r2 = lambda ring: [[round(float(p[0]), 2), round(float(p[1]), 2)] for p in ring]
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()


# ------------------------------------------------------------------------------------------------------------------ grid (js/world/grid.js)
def grid_axes():
    a, b = F.end_world('10L'), F.end_world('28R'); d = np.array([b[0] - a[0], b[-1] - a[-1]]); d /= np.hypot(*d); return d, np.array([-d[1], d[0]])


# ------------------------------------------------------------------------------------------------------------------ facts
def facts():
    src = os.path.join(P4, 'paint_parking.json'); D = json.load(open(src)); P = D['pavement']; W = json.load(open(os.path.join(P4, 'heights', 'water.json')))
    H = D['helicopter_marks']; pads = [dict(x=p['x'], z=p['z'], size=p['square_m'], what='helicopter ramp ' + p['name']) for p in H['helicopter_ramp']['pads']]
    S = H['south_area']; pads += [dict(x=p['x'], z=p['z'], size=p['size_m'], what='small helicopter pad south of Z') for p in S['small_pads']] + [dict(x=S['large_pad']['x'], z=S['large_pad']['z'], size=S['large_pad']['size_m'], what='large helicopter pad south of Z')]
    out = dict(what='Trimmed copy of the measurements the ground of the field is built from: pavement polygons of facts report D, water of facts report A (phase 4, 2026-12-25)',
               made_by='hwd3d/tools/world/build_ground.py facts', from_sha256=dict(paint_parking=sha(src)),
               licence='Own measurements on public-domain pictures and surveys (USGS 3DEP, USDA NAIP, NOAA, U.S. Census). Parts of the pavement that keep OpenStreetMap outlines: (c) OpenStreetMap contributors, ODbL 1.0 (https://opendatacommons.org/licenses/odbl/1-0/)',
               frame='ltp-nad83-2011-hwd, x east, z south, metres; pavement on the FAA survey, water in the frame of the laser survey (shift +0.205, -0.055 not applied)',
               pavement=dict(src=P['src'], method=P['method'], airside=P['airside'], landside=P['landside'], plot_of_building_A=P['changed_since_the_pictures']['plot_of_building_A'], new_hangar=P['changed_since_the_pictures']['rings']['new:app_hangar_2026']),
               boundary=[dict(id=L['id'], pts=L['pts']) for L in D['non_movement_boundary']['lines'] if L['id'] in ('NM03', 'NM04', 'NM05', 'NM06')],
               pads=pads, closed_marks=D['other_marks']['closed_X'],
               water={k: W[k] for k in ('levels_navd88_m', 'bay', 'ponds', 'golf_lake', 'lakes', 'bay_far')}, water_sources=W['sources'])
    json.dump(out, open(os.path.join(DATA, 'facts_ground.json'), 'w'), separators=(',', ':')); print('facts_ground.json', os.path.getsize(os.path.join(DATA, 'facts_ground.json')))


# ------------------------------------------------------------------------------------------------------------------ vectors
# The disused ways end at the painted boundary lines (NM03 to NM06 of report D, obs); the other sides of these shapes only have to lie outside the asphalt,
# except the two throats at the helicopter pads (by eye on NAIP 2024, +-1 m).
def closed_shapes(FG):
    L = {b['id']: b['pts'] for b in FG['boundary']}
    return [('stub south of Z, west', L['NM03'] + [[-370, 8], [-380, 40], [-412, 26]]),
            ('way to the old Guard ramp', L['NM04'] + [[-132.5, 160], [-131.6, 196], [-126, 312], [-100, 335], [-162, 335], [-165, 137]]),
            ('road round the helicopter pads', [[-114, 227], [-102, 227], [-84, 330], [-116, 330]]),
            ('way from the south ramp to Z', [[222, 398], [240, 394], [300, 394]] + L['NM05'] + [[506, 492], [225, 425]]),
            ('stub south of Z at the 28L end', L['NM06'] + [[574, 545], [562, 578], [530, 590], [486, 575], [486, 540], [538, 502]])]


# Asphalt that the classifier had taken for grass or left ragged (reviews of phase 4); corners read on the laser picture and on NAIP 2024, +-0.5 m [obs]. The last corners of each
# shape lie inside the pavement it joins.
MISSED = [('stub south of Z, west; it ends at the fence', [[-392.5, -14.5], [-390, -11.5], [-388, -8.1], [-387, -4.3], [-386.7, -0.2], [-387.3, 3.5], [-389.4, 8], [-393, 14.4], [-397.1, 21.2], [-400.2, 25.4],
                                                       [-385.3, 32.3], [-384.5, 28.9], [-381.6, 22.5], [-378.5, 16.6], [-376.2, 12.1], [-373.6, 9.4], [-370.7, 7.5], [-367.1, 6.5], [-362.5, 6], [-358.5, 6.2], [-355, 7.2], [-357, 3], [-389.8, -16.1]]),
          ('edge of Z at the closed way from the south ramp', [[470, 465.9], [484, 468], [496, 470.4], [504, 471.9], [513, 474.4], [520, 475.9], [526, 478.4], [533, 483], [534, 479], [512, 465], [488, 456], [470, 461]]),
          ('pad beside the round helicopter pad south of Z', [[491.6, 562.6], [495, 557], [498, 549.8], [503.6, 544.2], [509, 542.6], [517, 545], [524, 545.8], [530, 543], [536, 548], [535.6, 556], [533.4, 563], [527.6, 575.4], [523.8, 580.6]]),
          ('pad of the compass rose', [[582.7, 508.7], [587.3, 514], [594.7, 543.7], [621.3, 559.1], [652, 551.1], [651.3, 545.5], [619.3, 522.7], [592.7, 508.5]])]


def drawn_lines(*kinds):
    """painted lines as they are drawn: data/signs/marks.js, which holds the lines of report D laid once more on the laser picture (tools/signs/refine_lines.py)"""
    t = open(os.path.join(ROOT, 'data', 'signs', 'marks.js')).read(); D = json.JSONDecoder().raw_decode(t[t.index('{', t.index('export const')):])[0]
    return [np.cumsum(np.array(l[1], float).reshape(-1, 2), 0) / 100 for g in D['groups'] if g['kind'].startswith(kinds) for l in g['lines']]


EDGE = 0.675   # m from the middle of a double line (0.45 m wide) to the least border of the asphalt: 0.45 m outside of the paint [inf]


def calm(air, lines):
    """The border of the asphalt beside a painted edge line. The classifier follows it in steps of 0.4 m, so it swings by half a metre from place to place; asphalt is laid straight.
    Along every line the distance to the grass is taken every 0.5 m, dents shorter than 15 m are filled, and it is held at EDGE or more; where the grass is farther than 2.4 m (a junction, a ramp)
    nothing changes. Nothing is taken away: beside some lines an old shoulder 1 to 2 m wide lies outside the paint."""
    from shapely import STRtree
    from shapely.geometry import LineString, Point, Polygon
    from shapely.ops import unary_union
    from scipy import ndimage as ndi
    ring = [LineString(r.coords) for q in (air.geoms if hasattr(air, 'geoms') else [air]) for r in [q.exterior, *q.interiors]]
    segs = [LineString(c) for r in ring for c in zip(r.coords[:-1], r.coords[1:])]; tree = STRtree(segs); more, n = [], 0
    for a in lines:
        L = LineString(a); m = max(3, int(L.length / 0.5) + 1); s = np.linspace(0, L.length, m); p = np.array([L.interpolate(v).coords[0] for v in s])
        q = np.stack([ndi.gaussian_filter1d(p[:, k], 2, mode='nearest') for k in (0, 1)], 1); t = np.gradient(q, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; nrm = np.stack([-t[:, 1], t[:, 0]], 1)
        for side in (1, -1):
            d = np.full(m, np.nan)
            for i in range(m):
                o = p[i] + nrm[i] * side * 2.4
                if air.contains(Point(o)): continue
                ray = LineString([p[i] - nrm[i] * side * 1.2, o]); hit = [segs[k].intersection(ray) for k in tree.query(ray)]
                hit = [float((np.array(g.coords[0]) - p[i]) @ nrm[i]) * side for g in hit if g.geom_type == 'Point']
                if hit: d[i] = min(hit)
            ok = ~np.isnan(d); lab, k = ndi.label(ok)
            for j in range(1, k + 1):
                I = np.nonzero(lab == j)[0]
                if len(I) < 12: continue
                v = d[I]; f = ndi.gaussian_filter1d(ndi.grey_closing(v, size=min(31, len(I) | 1), mode='nearest'), 4, mode='nearest')
                w = np.clip(np.minimum(np.arange(len(I)), np.arange(len(I))[::-1]) / 10, 0, 1); f = np.maximum(np.maximum(f, v) * w + v * (1 - w), EDGE); n += len(I)   # (at its ends the smooth border runs into the one that is there)
                P0, N0 = p[I], nrm[I] * side; Q = P0 + N0 * f[:, None]; more += [Polygon([P0[i], P0[i + 1], Q[i + 1], Q[i]]).buffer(1e-3) for i in range(len(I) - 1)]
    return air.union(unary_union(more)), n / 2


OLD_RAMP = [[-175, 296], [-118, 296], [-60, 330], [45, 358], [34, 385], [34, 410], [107, 455], [104, 480], [92, 545], [-110, 545], [-175, 330]]   # by eye on NAIP 2024: without the car park and the road beside it


def vectors():
    from shapely.geometry import Polygon, LineString, Point, box
    from shapely.ops import unary_union
    FG = json.load(open(os.path.join(DATA, 'facts_ground.json'))); P = FG['pavement']
    poly = lambda p: Polygon(p[0], p[1:]).buffer(0)
    parts = lambda g: [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if isinstance(q, Polygon) and q.area > 2]
    rings = lambda g, tol=0: [[r2(r.coords[:-1]) for r in [q.exterior, *[i for i in q.interiors if Polygon(i).area > 2]]] for q in parts(g.simplify(tol) if tol else g)]
    air = unary_union([poly(p) for p in P['airside']]); plot = unary_union([Polygon(r).buffer(0) for r in P['plot_of_building_A']['rings']]); air = air.union(plot.buffer(0.35)).buffer(0)
    m0 = air.area; air = unary_union([air] + [Polygon(r).buffer(0) for _, r in MISSED]); m1 = air.area
    new = Polygon(P['new_hangar']); air = unary_union([air] + [Polygon(i) for q in parts(air) for i in q.interiors if Polygon(i).area < 200 and Polygon(i).distance(new) < 3]); print('asphalt that was missed:', round(m1 - m0), 'm2; holes at the wall of the new hangar:', round(air.area - m1), 'm2')
    # the painted edge lines lie on asphalt to their outer rim; the classifier had lost a hand's breadth to 1 m there: 0.45 m of asphalt outside of every double line (0.45 m wide) [inf]
    lines = drawn_lines('taxiway edge', 'run-up pad outline'); strips = unary_union([LineString(l).buffer(EDGE, cap_style='flat') for l in lines] + [LineString(l).buffer(0.35, cap_style='flat') for l in drawn_lines('old line painted black', 'movement area boundary')]); before = air.area; air = air.union(strips).buffer(0.5).buffer(-0.5); print('asphalt under the edge lines:', round(air.area - before), 'm2 more')
    before = air.area; air, km = calm(air, lines); air = air.union(strips).buffer(0.3).buffer(-0.6).buffer(0.3).union(strips); print('border beside the edge lines drawn smooth:', round(km), 'm,', round(air.area - before), 'm2')
    closed = [(n, air.intersection(Polygon(s).buffer(0))) for n, s in closed_shapes(FG)]; cu = unary_union([g for _, g in closed]); air = air.difference(cu)
    air = unary_union([q for q in parts(air) if q.area > 60 and not any(q.distance(Point(p)) < 1 for p in ((871, 437), (694, 612)))])   # (crumbs at the cuts, and two strips along the road outside the fence)
    ramp = unary_union([poly(p) for p in P['landside']]).intersection(Polygon(OLD_RAMP)).buffer(2).buffer(-4).buffer(2); ramp = unary_union([Polygon(q.exterior) for q in parts(ramp) if q.area > 300])
    d, n = grid_axes(); conc = []
    for p in FG['pads']:
        h = p['size'] / 2; c = np.array([p['x'], p['z']]); conc.append(dict(what=p['what'], src='obs', ring=r2([c + d * a * h + n * b * h for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])))
    out = dict(airside=rings(air, 0.06), closed=rings(cu, 0.06), old_ramp=rings(ramp, 0.4), concrete=conc,
               closed_what=[dict(what=k, m2=round(g.area)) for k, g in closed], built_since=dict(what=P['plot_of_building_A']['what'], src='inf', ring=rings(plot, 0.3)[0][0]))
    head = f"""// One pavement for picture, site model and engine (phase 4, W1; docs/phase4_design.md 4.2). Generated by tools/world/build_ground.py vectors - do not edit.
// airside    measured surface [obs: five years of USDA NAIP photographs, 2016 to 2024, and the laser survey of 2019, both public domain]; ground under hangars and
//            aircraft filled in [inf]; the plot of the hangar built in 2025 filled in [inf]
// closed     disused taxiways: old asphalt to look at, not for wheels [obs: painted boundary lines and yellow crosses]
// old_ramp   the former Air National Guard ramp: closed, too; the photograph shows it as it is
// concrete   helicopter pads, for the look
// Polygons: [outer ring, holes ...], world x (east), z (south), m; even-odd. Parts keep outlines of OpenStreetMap: (c) OpenStreetMap contributors, ODbL 1.0
// (https://opendatacommons.org/licenses/odbl/1-0/).
"""
    open(os.path.join(DATA, 'pavement.js'), 'w').write(head + 'export const PAVEMENT = ' + json.dumps(out, separators=(',', ':')) + ';\n')
    print('pavement: airside', round(air.area), 'closed', out['closed_what'], 'old ramp', round(ramp.area), 'pieces', len(out['airside']), 'bytes', os.path.getsize(os.path.join(DATA, 'pavement.js')))
    # ---- water: near = inside +-12.8 km (Bay from the rim of the 10 m heights, ponds and lakes), far = the Bay outside of it
    W = FG['water']; sx, sz = SHIFT; mv = lambda ring: [(p[0] + sx, p[1] + sz) for p in ring]
    def packed(p, tol): g = Polygon(mv(p['ring']), [mv(h) for h in p.get('holes', [])]).buffer(0); return [[[[round(v) if tol >= 5 else round(v, 1) for v in q] for q in r.coords[:-1]] for r in [s.exterior, *s.interiors]] for s in parts(g.simplify(tol))]
    near = [dict(kind='bay', y=W['bay']['y'], src='obs', polys=[q for p in W['bay']['polygons'] for q in packed(p, 3)])]
    for p in W['ponds']['polygons']: near.append(dict(kind='pond', y=round(p['y'], 2), src='obs', polys=packed(p, 1.5)))
    near.append(dict(kind='pond', name='lake of the golf course', y=W['golf_lake']['y'], src='obs', polys=[q for p in W['golf_lake']['polygons'] for q in packed(p, 0.3)]))
    for p in W['lakes']['polygons']: near.append(dict(kind='lake', name='Lake Chabot', y=p['y'], src='obs', polys=packed(p, 3)))
    far = unary_union([Polygon(p['ring'], p.get('holes', [])).buffer(0) for p in W['bay_far']['polygons']]).intersection(box(-41000, -41000, 41000, 41000))
    o = dict(level=W['levels_navd88_m']['MSL'] and 1.01, half=12800, near=near, far=[[[[round(q[0]), round(q[1])] for q in r.coords[:-1]] for r in [s.exterior, *s.interiors]] for s in parts(far)])
    head = """// Water around the field (phase 4, W1). Generated by tools/world/build_ground.py vectors - do not edit. World x (east), z (south), m; y = NAVD 88, m.
// near: inside +-12.8 km. Bay = rim of the USGS 10 m heights at mean sea level [obs]; its level 1.01 m is the mean sea level of NOAA station 9414688, San Leandro
//       Marina [obs], the tide is not followed [inf]. Ponds and creeks = water edges of the USGS laser survey with their levels [obs]; the lake of the golf
//       course has no laser echo [obs]; Lake Chabot = U.S. Census TIGER 2025 outline, level from the heights [obs].
// far:  the Bay beyond that, U.S. Census TIGER 2025 area water, simplified to 60 m [obs]. All sources are public domain.
"""
    open(os.path.join(DATA, 'water.js'), 'w').write(head + 'export const WATER = ' + json.dumps(o, separators=(',', ':')) + ';\n'); print('water', len(near), 'bodies,', os.path.getsize(os.path.join(DATA, 'water.js')), 'bytes')


if __name__ == '__main__':
    os.makedirs(DATA, exist_ok=True)
    import importlib
    for k in sys.argv[1:] or ['facts', 'vectors']:
        if k in ('asphalt', 'tone', 'detail', 'photos', 'town'):
            sys.path[:0] = [HERE]; importlib.import_module('ground_pictures').main(k)
        else: dict(facts=facts, vectors=vectors)[k]()
