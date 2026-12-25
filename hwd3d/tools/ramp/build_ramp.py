"""Things that stand on the ramps: fuel trucks, carts, tugs, ground power units, cones, extinguishers, bins, fences and gates -> data/ramp/ramp.js
(phase 4, builder W4; docs/phase4_design.md section 8).

  fuel trucks   standing at the three fuel places where the photographs show vehicles (refs/cache/airport/phase4_ramp.json) [obs place, inf look]. They do not drive.
  carts ...     few, by a fixed seed, beside a wall or a pad [inf]: on pavement, at least CLEAR m outside every lane's object width, every place at its capacity
                and every door's opening. What finds no such place is left out and counted.
  fences        the five lines of OpenStreetMap inside the field with their heights from the laser survey, gates where the map has a gate [obs; look inf]

Inputs (committed): data/hwd_airport.json (merged), data/ground/pavement.js, data/buildings/buildings.js, refs/cache/airport/phase4_ramp.json,
refs/cache/osm/overpass_khwd_at_20261112T000000Z.json. Two runs give the same bytes.
usage: python3 -I -B tools/ramp/build_ramp.py [--airport F --pavement F --buildings F --out F]
"""
import argparse, json, math, os, sys, zlib

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__)); HWD = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(HWD, 'tools', 'common'))
import hwd_frame as F  # noqa: E402

READ = os.path.join(HWD, 'refs', 'cache', 'airport', 'phase4_ramp.json')
OSM = os.path.join(HWD, 'refs', 'cache', 'osm', 'overpass_khwd_at_20261112T000000Z.json')
FT = 0.3048
CLEAR = 1.5                                  # m, design section 8
LANE = {'taxilane': 39.5 * FT, 'taxiway': 44.5 * FT}    # AC 150/5300-13B Table 4-1, ADG I: centre line to a fixed or movable object
# length, width of the shapes in js/world/ramp_models.js (SIZE); tools/ramp/test_ramp.mjs compares them
SIZE = {'fuel_jet': (10.0, 3.1), 'fuel_avgas': (6.3, 2.64), 'tug': (2.8, 1.24), 'golf_cart': (2.42, 1.2), 'gpu': (2.75, 1.05), 'cone': (0.37, 0.37), 'ext_cart': (0.75, 0.62), 'ext_box': (0.24, 0.36), 'bin': (0.8, 0.62)}


def r2(v): return round(float(v) + 0.0, 2)
def hv(h): a = math.radians(h); return math.sin(a), -math.cos(a)
def load_js(p): s = open(p, encoding='utf-8').read(); return json.JSONDecoder().raw_decode(s[s.index('{', s.index('export const')):])[0]
def U(P): return unary_union([Polygon(p[0], p[1:]).buffer(0) for p in P or []])


def box(x, z, h, L, W):
    f = hv(h); r = (-f[1], f[0]); return Polygon([(x + a * L / 2 * f[0] + b * W / 2 * r[0], z + a * L / 2 * f[1] + b * W / 2 * r[1]) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])


def body(p):
    """the ground an aircraft of the place's capacity covers: wing strip and fuselage strip on its stand point, or a disc without a heading"""
    s = p['size']; w = s.get('capacity_span_m') or s.get('max_rotor_m') or 11.0; x, z = p.get('stand_x', p['x']), p.get('stand_z', p['z'])
    if p.get('heading') is None: return Point(x, z).buffer(w * (0.5 if p['kind'] == 'helipad' else 0.576))
    L = 0.75 * w; f = hv(p['heading']); c = (x + f[0] * (-0.13) * L, z + f[1] * (-0.13) * L); return unary_union([box(x, z, p['heading'], 0.22 * w, w), box(c[0], c[1], p['heading'], L, 0.16 * w)])


def fences():
    d = json.load(open(OSM)); H = {f['osm']: f for f in json.load(open(READ))['fence_heights']}; E = d['elements']; W = lambda g: F.wgs84_to_world(g['lat'], g['lon']); out, lines = [], {}
    for e in E:
        if e['type'] == 'way' and e['id'] in H: lines[e['id']] = LineString([W(g) for g in e['geometry']])
    roads = [(e['id'], LineString([W(g) for g in e['geometry']])) for e in E if e['type'] == 'way' and 'highway' in (e.get('tags') or {}) and len(e.get('geometry') or []) > 1]
    nodes = [(e['id'], Point(*W(e))) for e in E if e['type'] == 'node' and (e.get('tags') or {}).get('barrier') == 'gate']; cuts = {k: [] for k in lines}; gates = []
    for i, p in nodes:
        k = min(lines, key=lambda q: lines[q].distance(p))
        if lines[k].distance(p) > 0.5: continue
        s = lines[k].project(p); near = [r for r in roads if r[1].distance(p) < 0.5]; cuts[k].append([s, i, bool(near)])
    for k in sorted(lines):
        L = lines[k]; C = sorted(cuts[k]); G = []; m = 0
        while m < len(C):     # two gate nodes a few metres apart on one line are the two posts of one gate
            if m + 1 < len(C) and C[m + 1][0] - C[m][0] < 6: G.append((C[m][0], C[m + 1][0], [C[m][1], C[m + 1][1]])); m += 2
            else: w = H[k].get('gate_width_m', 6.0); G.append((C[m][0] - w / 2, C[m][0] + w / 2, [C[m][1]])); m += 1
        at = lambda s: L.interpolate(s); prev = 0.0; parts = []
        for a, b, ids in G:
            parts.append((prev, a)); prev = b; pa, pb = at(a), at(b); gates.append({'id': 'gate/%d' % ids[0], 'fence': 'osm:way/%d' % k, 'osm_nodes': ids, 'a': [r2(pa.x), r2(pa.y)], 'b': [r2(pb.x), r2(pb.y)], 'h': H[k]['use_h'], 'src': 'obs', 'look_src': 'inf'})
        parts.append((prev, L.length)); h = H[k]
        for a, b in parts:
            if b - a < 0.5: continue
            P = [at(a)] + [Point(c) for c in L.coords if a + 0.05 < L.project(Point(c)) < b - 0.05] + [at(b)]
            out.append({'id': 'osm:way/%d' % k, 'pts': [[r2(p.x), r2(p.y)] for p in P], 'h': h['use_h'], 'src': 'obs', 'h_src': h['h_src'], **({'why': h['why']} if h.get('why') else {})})
    return out, gates


def main():
    ap = argparse.ArgumentParser(); D = os.path.join(HWD, 'data')
    ap.add_argument('--airport', default=os.path.join(D, 'hwd_airport.json')); ap.add_argument('--pavement', default=os.path.join(D, 'ground', 'pavement.js')); ap.add_argument('--buildings', default=os.path.join(D, 'buildings', 'buildings.js')); ap.add_argument('--out', default=os.path.join(D, 'ramp', 'ramp.js')); a = ap.parse_args()
    A = json.load(open(a.airport, encoding='utf-8')); PV, BL, R = load_js(a.pavement), load_js(a.buildings), json.load(open(READ, encoding='utf-8'))
    pave = U(PV['airside']).difference(U(PV.get('closed'))); PP = prep(pave)
    houses = unary_union([Polygon(p['ring']).buffer(0) for b in BL['buildings'] for p in b['parts']] + [Polygon(t['ring']).buffer(0) for t in BL.get('things') or [] if t.get('ring')])
    lanes = {k: unary_union([LineString(w['pts']) for w in A['taxiways'] + A['taxilanes'] if w['status'] == 'open' and w['kind'] == k]) for k in LANE}
    rwy = unary_union([Polygon(r['outline']['ring']) for r in A['runways']]); places = unary_union([body(p) for p in A['parking']])
    doors = unary_union([box(d['x'] + hv(d['side_hdg'])[0] * 4, d['z'] + hv(d['side_hdg'])[1] * 4, d['side_hdg'], 8.0, d['width_m']) for d in A['hangar_doors']])
    fen, gates = fences(); fl = unary_union([LineString(f['pts']) for f in fen] + [LineString([g['a'], g['b']]) for g in gates]); put = []

    def fault(g, wall=False):
        """why a thing with the outline g may not stand here, or None"""
        if not PP.contains(g) and not wall: return 'off the pavement'
        if g.distance(houses) < 0.05: return 'in a building'
        for k, m in LANE.items():
            if g.distance(lanes[k]) < m + CLEAR: return 'in a ' + k
        if g.distance(places) < CLEAR: return 'in a parking place'
        if g.distance(doors) < CLEAR: return 'before a door'
        if g.distance(rwy) < 30: return 'at a runway'
        if g.distance(fl) < 0.4: return 'in a fence'
        if put and min(g.distance(q) for q in put) < 0.5: return 'in another thing'
        return None

    # a vehicle that was seen stays where it was seen: a concrete pad of the fuel station beside the asphalt is no fault, everything else would be one
    def place_note(f): return {} if f is None else {'ground': 'a concrete pad beside the measured pavement, seen on the photographs'} if f == 'off the pavement' else {'fault': f}
    T, C, left = [], [], []
    for t in R['vehicles']:                       # seen on the photographs: where they stood, the engine keeps clear of them
        g = box(t['x'], t['z'], t['hdg'], *SIZE[t['kind']]); T.append({'id': t['id'], 'kind': t['kind'], 'x': t['x'], 'z': t['z'], 'hdg': t['hdg'], 'src': 'obs', 'look_src': 'inf', 'seen': t['seen'], 'why': t['why'], **place_note(fault(g))}); put.append(g)

    B = {b['id']: b for b in BL['buildings']}
    def ring_of(b): g = unary_union([Polygon(p['ring']).buffer(0.05, join_style=2) for p in b['parts']]); g = max(getattr(g, 'geoms', [g]), key=lambda q: q.area); return g
    def beside(bid, kind, n, seed, why, back=False, sides=None, gap=0.35):
        """n things of a kind along the walls of a building: the free spots, taken in an order that the seed fixes"""
        if bid not in B: left.append('%s: no building %s' % (kind, bid)); return
        g0 = ring_of(B[bid]); c = list(g0.exterior.coords); o = 1 if g0.exterior.is_ccw else -1; L, W = SIZE[kind]; S = []
        for p, q in zip(c, c[1:]):
            l = math.hypot(q[0] - p[0], q[1] - p[1])
            if l < max(3.0, L + 1): continue
            u = ((q[0] - p[0]) / l, (q[1] - p[1]) / l); nx, nz = u[1] * o, -u[0] * o; h = math.degrees(math.atan2(nx, -nz)) % 360
            if sides and min(abs((h - s + 180) % 360 - 180) for s in sides) > 20: continue
            along = L if not back else W; d = (W if not back else L) / 2 + gap; k = int((l - along - 0.8) / 0.8)
            for i in range(max(0, k) + 1): t = along / 2 + 0.4 + i * 0.8; S.append((p[0] + u[0] * t + nx * d, p[1] + u[1] * t + nz * d, h if back else (h + 90) % 360))
        S.sort(key=lambda s: zlib.crc32(('%s %s %.1f %.1f' % (seed, kind, s[0], s[1])).encode())); m = 0
        for x, z, h in S:
            if m == n: return
            g = box(x, z, h, L, W)
            if fault(g, wall=kind in ('bin', 'ext_box')) is None: C.append({'id': '%s/%d' % (kind, len([q for q in C if q['kind'] == kind]) + 1), 'kind': kind, 'x': r2(x), 'z': r2(z), 'hdg': r2(h), 'src': 'inf', 'why': why}); put.append(g); m += 1
        if m < n: left.append('%s at %s: %d of %d' % (kind, bid, m, n))

    for w in R['by_rule']: beside(w['building'], w['kind'], w.get('n', 1), w['seed'], w['why'], w.get('back', False), w.get('sides'))
    for b in sorted(BL['buildings'], key=lambda b: b['id']):        # the hangar rows: a bin and an extinguisher box at an end wall
        if b['kind'] != 't_hangar_row': continue
        hs = [d['side_hdg'] for d in b.get('doors') or [] if d['kind'] not in ('man', 'glass')]; ends = [(hs[0] + 90) % 360, (hs[0] + 270) % 360] if hs else None
        beside(b['id'], 'bin', 1, 'row', 'bins stood at the end wall of a row on a photograph of 2008; which rows have them is assumed', False, ends)
        beside(b['id'], 'ext_box', 1, 'row', 'a fire extinguisher at each row of hangars [NFPA 10 practice]; its place is assumed', False, ends, 0.25)
    for g in R['cones']:
        for i, (x, z) in enumerate(g['at']):
            q = box(x, z, 0, 0.37, 0.37); f = fault(q)
            if f: left.append('cone at %.1f, %.1f: %s' % (x, z, f)); continue
            C.append({'id': 'cone/%s%d' % (g['id'], i + 1), 'kind': 'cone', 'x': x, 'z': z, 'hdg': float(zlib.crc32(b'%d' % i) % 90), 'src': 'inf', 'why': g['why']}); put.append(q)
    out = {'frame': 'ltp-nad83-2011-hwd: x east, z south, metres; hdg = nose, degrees true', 'made_by': 'tools/ramp/build_ramp.py', 'trucks': T, 'things': C, 'fences': fen, 'gates': gates + R['gates_alone'], 'left_out': left}
    head = ('// Things that stand on the ramps of KHWD: fuel trucks at the places where the photographs show them [obs place, inf look], small things by rule [inf], fences and gates [obs; look inf].\n'
            '// Sources: USDA NAIP 2022 and 2024, USGS 3DEP lidar 2019 (U.S. public domain); fences, gates and roads (c) OpenStreetMap contributors (https://www.openstreetmap.org/copyright).\n'
            '// Licence: Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/).\n// generated by tools/ramp/build_ramp.py. Do not edit.\n')
    os.makedirs(os.path.dirname(a.out), exist_ok=True); J = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
    body_ = '{\n' + ',\n'.join(' %s: %s' % (json.dumps(k), '[\n  ' + ',\n  '.join(J(q) for q in v) + '\n ]' if isinstance(v, list) and v and isinstance(v[0], dict) else J(v)) for k, v in out.items()) + '\n}'
    open(a.out, 'w', encoding='utf-8').write(head + 'export const RAMP = ' + body_ + ';\n')
    from collections import Counter
    print(a.out, len(T), 'trucks;', dict(Counter(c['kind'] for c in C)), len(fen), 'fence pieces', len(out['gates']), 'gates; left out:', left, '; truck faults:', [(t['id'], t['fault']) for t in T if t.get('fault')])


if __name__ == '__main__': main()
