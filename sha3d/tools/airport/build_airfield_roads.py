"""Service roads and open drains inside the airfield -> data/sha_airfield_roads.json / .js (window.SHA_AIRFIELD_ROADS).

    python3 -I tools/airport/build_airfield_roads.py [--check]

The roads are ways of OpenStreetMap (highway=service, no tunnels) inside the aerodrome boundary, from the pinned extract refs/cache/osm_pinned (ODbL; local). data/sha_airport.json has
the streets of the city only. That they exist and are light (concrete or old asphalt) shows in photograph 22 of docs/phase1/photos_credits.md (2026-05): the loop round the south ends of the runways,
the winding road east of the 36R approach, straight light lines in the lawns. Those lines lie where the map has its ditches: open drains lined with concrete, so they are listed here again, as lines
of their own. Widths are assumed (inf). Where a road follows the one inside the fence that data/sha_surroundings.json draws already (within NEAR metres) it is left out.
Used by js/live/markings.js (airfield map, channel A) and js/live/caac_apron.js (white lines where a road crosses an apron or a taxiway; drains).
"""
import hashlib, importlib.util, json, math, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, '..', '..')); P = lambda *a: os.path.join(ROOT, *a)
NEAR, MIN_LEN, TOL, STEP = 25.0, 25.0, 0.25, 4.0
WIDTH = {'grass': 6.0, 'apron': 8.0}      # metres [inf]: one lane each way for a car on the grass, for tugs on the aprons
T1_LAND = (478.0, -560.0, 760.0)          # the town side of Terminal 1 (east of x, between z and z): streets and car parks, not airfield
DRAIN_W = 2.6                             # metres over the concrete lips of a drain [inf: photograph 22, thinner than a road beside it]

def frame():
    sp = importlib.util.spec_from_file_location('frame', P('tools', 'common', 'frame.py')); m = importlib.util.module_from_spec(sp); sp.loader.exec_module(m); return m
def inside(rings, x, z):
    r = False
    for ring in rings:
        j = len(ring) - 1
        for i in range(len(ring)):
            a, b = ring[i], ring[j]
            if (a[1] > z) != (b[1] > z) and x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]: r = not r
            j = i
    return r
def seg(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]; k = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz or 1e-9))); return math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dz)
def dist(p, lines): return min((seg(p, l[i - 1], l[i]) for l in lines for i in range(1, len(l))), default=1e9)
def length(l): return sum(math.dist(l[i - 1], l[i]) for i in range(1, len(l)))
def dense(l, step):
    out = [l[0]]
    for a, b in zip(l, l[1:]):
        n = max(1, math.ceil(math.dist(a, b) / step)); out += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(1, n + 1)]
    return out
def thin(l, tol):
    if len(l) < 3: return l
    k, d = max(((i, seg(l[i], l[0], l[-1])) for i in range(1, len(l) - 1)), key=lambda q: q[1]); return thin(l[:k + 1], tol)[:-1] + thin(l[k:], tol) if d > tol else [l[0], l[-1]]
def runs(l, keep):
    out, cur = [], []
    for p in l:
        if keep(p): cur.append(p)
        else:
            if len(cur) > 1: out.append(cur)
            cur = []
    return out + ([cur] if len(cur) > 1 else [])

def build():
    fr = frame(); A = json.load(open(P('data', 'sha_airport.json'), encoding='utf-8')); S = json.load(open(P('data', 'sha_surroundings.json'), encoding='utf-8')); src = P('refs', 'cache', 'osm_pinned', 'zsss_osm_pinned.geojson')
    G = json.load(open(src, encoding='utf-8')); aero = A['aerodrome']['rings']; aprons = [[a['ring'], *(a.get('holes') or [])] for a in A['aprons']]; fence = S.get('service_road') or []; roads, dropped = [], 0
    for f in G['features']:
        t, g = f['properties'].get('tags') or {}, f['geometry']
        if t.get('highway') != 'service' or g['type'] != 'LineString' or t.get('tunnel', 'no') != 'no' or str(t.get('layer', '0')).startswith('-'): continue
        pts = [tuple(fr.ll_to_world(q[1], q[0])) for q in g['coordinates']]; pts = [(p[0], p[-1]) for p in pts]; full = 0
        for r in runs(dense(pts, STEP), lambda p: inside(aero, *p) and dist(p, fence) > NEAR and not (p[0] > T1_LAND[0] and T1_LAND[1] < p[1] < T1_LAND[2])):
            if length(r) < MIN_LEN: continue
            on = sum(any(inside(a, *p) for a in aprons) for p in r) / len(r); kind = 'apron' if on > 0.5 else 'grass'; full += length(r)
            roads.append({'id': 'osm:way/%d' % f['properties']['@id'], 'kind': kind, 'w': WIDTH[kind], 'pts': [[round(v, 2) for v in p] for p in thin(r, TOL)]})
        dropped += sum(1 for p in dense(pts, STEP) if inside(aero, *p)) * STEP - full
    drains = [{'id': w['id'], 'w': DRAIN_W, 'pts': [[round(v, 2) for v in p] for p in l]} for w in A['context']['water_lines'] if w['waterway'] in ('ditch', 'drain') and (w.get('tunnel') or 'no') == 'no'
              for l in w['lines'] if sum(inside(aero, *p) for p in l) > len(l) / 2]
    return {'what': 'Service roads and open drains inside the airfield of Shanghai Hongqiao (ZSSS), for SHA Live 3D. Lines: OpenStreetMap (obs). Widths and surfaces: inferred, looks after photograph 22 (2026-05) of docs/phase1/photos_credits.md.',
            'licence': 'ODbL 1.0 (contains information from OpenStreetMap, made available under the Open Database License)', 'attribution': '\u00a9 OpenStreetMap contributors', 'generator': 'tools/airport/build_airfield_roads.py', 'frame': 'ltp-wgs84-zsss',
            'src': {'lines': 'obs', 'w': 'inf', 'kind': 'inf'}, 'inputs': {'osm_pinned': hashlib.sha256(open(src, 'rb').read()).hexdigest()[:16]},
            'counts': {'roads': len(roads), 'road_m': round(sum(length(r['pts']) for r in roads)), 'drains': len(drains), 'drain_m': round(sum(length(r['pts']) for r in drains)), 'left_out_beside_the_fence_road_m': round(dropped)}, 'roads': roads, 'drains': drains}

if __name__ == '__main__':
    D = build(); body = json.dumps(D, ensure_ascii=False, separators=(',', ':')); files = {'data/sha_airfield_roads.json': body + '\n',
        'data/sha_airfield_roads.js': '// generated by tools/airport/build_airfield_roads.py - do not edit. Lines (c) OpenStreetMap contributors, ODbL 1.0; widths inferred.\nwindow.SHA_AIRFIELD_ROADS = ' + body + ';\n'}
    if '--check' in sys.argv:
        bad = [f for f, t in files.items() if not os.path.exists(P(f)) or open(P(f), encoding='utf-8').read() != t]; print('stale: ' + ', '.join(bad) if bad else 'airfield roads: up to date'); sys.exit(1 if bad else 0)
    for f, t in files.items(): open(P(f), 'w', encoding='utf-8').write(t)
    print(D['counts'], len(body))
