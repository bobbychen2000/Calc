"""Merge the measurements of phase 4 into the airport data: data/hwd_airport.json and its ES-module twin data/hwd_airport.js.

The data of phase 1 (tools/build_airport.py) stay as they are, byte for byte, in refs/cache/airport/hwd_airport_base.json. This script
puts the measured lines, places, outlines and doors over them (docs/phase4_design.md section 7):

  taxi lines      124 of 143 on their paint (laser picture 2019, looked up on NAIP 2024), 19 keep the OpenStreetMap line; widths. The paint is the one the app draws
                  (data/signs/marks.js), so an aircraft runs on the drawn line; twelve lines have a piece laid by eye (STRAIGHT, END_BY)
  holds           the bar on taxiway F protects 10L/28R (F-090)
  helipads        11 measured pads and circles; three circles of the map are gone
  aprons          cut back to the measured airside pavement; the yards behind the fence come off
  hangars         outlines, kinds and doors from data/buildings/buildings.js (laser survey; doors from roof marks, tracks, photographs)
  parking places  position, direction, size and stand point of 289 places; an old place that is gone is listed with its reason
  hangar doors    hangar_doors[]: data only, no parking places (an aircraft in front of a door blocks the lane)
  hot spots       set on measured marks

Inputs (all committed): refs/cache/airport/hwd_airport_base.json, refs/cache/airport/phase4_lines_places.json (made by --extract from the
fact files of phase 4), data/signs/marks.js, data/ground/pavement.js, data/buildings/buildings.js. No clock, no chance: two runs give the same bytes.

usage: python3 -I -B tools/airport/merge_phase4.py [--out DIR]       default out/phase4/next/; --out data puts them in place
       python3 -I -B tools/airport/merge_phase4.py --extract         out/phase4/*.json -> refs/cache/airport/ (once; the fact files are local)
Check: tools/check_airport.py section 10.
"""
import argparse, hashlib, json, math, os, re, sys

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__)); HWD = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(HWD, 'tools', 'common'))
import hwd_frame as F  # noqa: E402

CACHE = os.path.join(HWD, 'refs', 'cache', 'airport')
BASE = os.path.join(CACHE, 'hwd_airport_base.json')
MEAS = os.path.join(CACHE, 'phase4_lines_places.json')
PAVEMENT = os.path.join(HWD, 'data', 'ground', 'pavement.js')
BUILDINGS = os.path.join(HWD, 'data', 'buildings', 'buildings.js')
MARKS = os.path.join(HWD, 'data', 'signs', 'marks.js')
FT = 0.3048
DOOR_OUT = 8.0        # m from the wall to the wing line of an aircraft in front of its hangar (as tools/build_airport.py HGR_SPOT_M)
ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/'


def r2(v): return None if v is None else round(float(v) + 0.0, 2)
def r1(v): return None if v is None else round(float(v) + 0.0, 1)
def load(p): return json.load(open(p, encoding='utf-8'))
def sha(p): return hashlib.sha256(open(p, 'rb').read()).hexdigest()


def load_js(path):
    """the one object of a data module (a head comment, then `export const NAME = {...};` as strict JSON)"""
    s = open(path, encoding='utf-8').read(); i = s.index('{', s.index('export const')); return json.JSONDecoder().raw_decode(s[i:])[0]


# ------------------------------------------------------------------------------------------------ the facts -> a trimmed committed copy
def extract():
    src = os.path.join(HWD, 'out', 'phase4', 'paint_parking.json'); D = load(src)
    keep_way = ('id', 'list', 'ref', 'status', 'pts', 'len_m', 'src', 'geometry', 'refs', 'why', 'painted_share', 'old_line_off_paint_m', 'pavement_width_m', 'width_between_edge_lines_m', 'between_hangars')
    P = []
    for p in D['parking']['places']:
        q = {k: v for k, v in p.items() if k not in ('listed_aircraft',)}
        s = dict(q['strength']); s.pop('widest_span_class_seen_m', None); q['strength'] = s
        z = {k: v for k, v in q['size'].items() if not k.startswith(('observed_', 'wider_'))}; q['size'] = z; P.append(q)
    listed = {str(k): v for k, v in D['parking']['listed_aircraft_place'].items()}
    out = {
        'what': 'Taxi lines, widths, parking places, tie-down anchors, helicopter pads and hot spots of KHWD as measured for phase 4 on public-domain pictures (trimmed copy of the fact file of 2026-12-25)',
        'made_by': 'hwd3d/tools/airport/merge_phase4.py --extract', 'from_sha256': sha(src),
        'licence': 'Own measurements on public-domain sources (USGS 3DEP lidar, USDA NAIP). Taxi lines and ids that keep OpenStreetMap geometry, and counts of recorded stays: ODbL 1.0 (%s), (c) OpenStreetMap contributors (https://www.openstreetmap.org/copyright); contains information from ADSB.lol (https://adsb.lol)' % ODBL,
        'sources': D['sources'], 'src_legend': D['src_legend'], 'frame': D['frame'], 'accuracy': D['accuracy'],
        'taxi_lines': [{k: w[k] for k in keep_way if k in w} for w in D['taxi_lines']],
        'parking': {'ref_point_def': D['parking']['ref_point_def'], 'place_fields': D['parking']['rules'],
                    # obs: tee, wing line and the bright spots; inf: that the spots are rings for ropes
                    'tee_templates': {k: {**t, 'src': 'obs', 'use_src': 'inf'} for k, t in D['parking']['tee_templates'].items()}, 'stand_anchors': D['parking']['stand_anchors'],
                    'places': P, 'helicopter_places': D['parking']['helicopter_places'], 'removed': D['parking']['removed'],
                    'listed_aircraft_place': listed, 'listed_aircraft_no_place': {str(k): v for k, v in D['parking']['listed_aircraft_no_place'].items()}},
        'helicopter_marks': {'helicopter_ramp_pads': D['helicopter_marks']['helicopter_ramp']['pads'], 'green_ramp_circle': D['helicopter_marks']['green_ramp_circle'],
                             'south_area': D['helicopter_marks']['south_area'], 'osm_helipads_without_paint': D['helicopter_marks']['osm_helipads_without_paint']},
        'hot_spots': D['hot_spots'],
    }
    os.makedirs(CACHE, exist_ok=True)
    def lines(o, ind=1):    # one element a line: readable, and a change shows as a small difference
        if isinstance(o, dict) and ind < 4: return '{\n' + ',\n'.join('%s%s: %s' % (' ' * ind, json.dumps(k), lines(v, ind + 1)) for k, v in o.items()) + '\n' + ' ' * (ind - 1) + '}'
        if isinstance(o, list) and o and isinstance(o[0], dict): return '[\n' + ',\n'.join(' ' * ind + json.dumps(v, ensure_ascii=False, separators=(',', ':')) for v in o) + '\n' + ' ' * (ind - 1) + ']'
        return json.dumps(o, ensure_ascii=False, separators=(',', ':'))
    open(MEAS, 'w', encoding='utf-8').write(lines(out) + '\n')
    if not os.path.exists(BASE):
        open(BASE, 'wb').write(open(os.path.join(HWD, 'data', 'hwd_airport.json'), 'rb').read())
    print('%s: %d kB; %s: %d kB' % (os.path.relpath(MEAS, HWD), os.path.getsize(MEAS) // 1000, os.path.relpath(BASE, HWD), os.path.getsize(BASE) // 1000))


# ------------------------------------------------------------------------------------------------ geometry
def poly(ring): return Polygon(ring).buffer(0)
def xz(ring): return [[r2(x), r2(z)] for x, z in ring]
def hv(h): a = math.radians(h); return (math.sin(a), -math.cos(a))


def outer(g):
    """the outer ring of a (multi) polygon: the largest part, first point not repeated"""
    if g.geom_type != 'Polygon': g = max(g.geoms, key=lambda q: q.area)
    return list(g.exterior.coords)[:-1]


def outline(b):
    """one ring round all parts of a building: joints of up to 1 m between two parts are closed, a part that stands apart is left out"""
    g = unary_union([poly(p['ring']).buffer(0.5, join_style=2) for p in b['parts']]).buffer(-0.5, join_style=2)
    if g.geom_type != 'Polygon': g = max(g.geoms, key=lambda q: q.area)
    return xz(outer(g.simplify(0.02))), g


def part_top(p):
    """the highest point of a part above the ground: its roof profile or its rim"""
    r = p.get('roof') or {}; return max([q[1] for q in r.get('profile') or []] + [v for v in (p.get('h'), p.get('rim_h')) if v])


def circle(x, z, d, n=24): return [[r2(x + d / 2 * math.sin(2 * math.pi * i / n)), r2(z - d / 2 * math.cos(2 * math.pi * i / n))] for i in range(n)]
def square(x, z, s, hdg=119.857): u, v, h = hv(hdg), hv(hdg + 90), s / 2; return [[r2(x + a * h * u[0] + b * h * v[0]), r2(z + a * h * u[1] + b * h * v[1])] for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def along(R, x, z):
    """along (from the first end) and across a runway, m"""
    a, b = R['ends']; dx, dz = b['x'] - a['x'], b['z'] - a['z']; L = math.hypot(dx, dz); ux, uz = dx / L, dz / L
    return (x - a['x']) * ux + (z - a['z']) * uz, -(x - a['x']) * uz + (z - a['z']) * ux, L


# the arc of the lane from the north ramp, painted beside the piece that report D took for its end; it runs into the line of E
END_BY = {'osm:way/204802920': ('AP107', 191.0, 'osm:way/490634605')}


# pieces laid by eye on the laser picture (+-0.2 m): straight from a to b; b None = straight on from a to the line it ends on
STRAIGHT = {
    'osm:way/58170416': [((-504.24, -403.13), (-485.47, -392.45), 'the trace had run along the arrow before the threshold bar; the line itself is seen between the arms of the arrow')],
    'osm:way/58169875': [((357.6, 24.6), None, 'no paint between the two curves and the line of A')],
    'osm:way/204801027': [((-336.06, -61.99), (-358.1, -23.3), 'the paint is worn off here')],
    'osm:way/204798820': [((358.88, -133.0), (391.46, -147.79), 'worn paint')],
    'osm:way/490634609': [((-141.9, -651.3), (-176.4, -631.3), 'two lines lie 1 m apart here; the through line is the fainter one, the bright one belongs to the curve')],
    'osm:way/204801033': [((-192.1, -312.7), (-179.31, -305.75), 'the trace had jumped to the curve that joins here')],
    'osm:way/1366756210': [((214.6, 299.0), None, 'the paint ends at the boundary line; straight on to the taxi line')],
    'osm:way/1372203780': [((-9.07, -255.41), None, 'the lane line forks into two curves; straight on nothing is painted')],
    'osm:way/1372203781': [((9.44, -278.62), None, 'as the lane before')], 'osm:way/1372203782': [((22.7, -304.34), None, 'as the lane before')], 'osm:way/1372203783': [((38.0, -329.14), None, 'as the lane before')],
}


def on_paint(M, marks):
    """The taxi lines on the paint that is drawn. Report D traced each line point by point; where another line leaves it at a flat angle the trace had jumped to that one (taxiway A at
    365, 11: 3.4 m beside its own straight line). tools/signs/refine_lines.py laid every line on the laser picture once more; its pieces (data/signs/marks.js, taxi line w<number>) are the paint
    of the app, and an aircraft follows the paint. Gaps are joined straight. Where nothing is painted (on the runways, the last metres before another line) the first trace stays or the line runs
    straight on to the line it meets. Points that several lines shared are shared again."""
    P = {}
    for g in marks['groups']:
        for i, c in g['lines']:
            m = re.match(r'(w(\d+)[a-z]?|(AP\d+))(\.\d+)?$', i)
            if not m or not (m[3] or g['kind'] == 'taxi line'): continue
            q = [[c[0] / 100, c[1] / 100]]
            for k in range(2, len(c), 2): q.append([q[-1][0] + c[k] / 100, q[-1][1] + c[k + 1] / 100])
            P.setdefault('osm:way/' + m[2] if m[2] else m[3], []).append(q)
    key = lambda p: (round(p[0], 2), round(p[1], 2)); W = {w['id']: w for w in M}; nodes = {}; old = {w['id']: [list(p) for p in w['pts']] for w in M}; free = {}
    for w in M:
        for k, p in enumerate(w['pts']): nodes.setdefault(key(p), []).append((w['id'], k))
    for w in M:
        L = LineString(w['pts']); pc = [q for q in P.get(w['id'], []) if LineString(q).length > 1.0]
        if not pc: continue
        if w['id'] in END_BY:
            a, s1, _ = END_BY[w['id']]; cut = lambda q: [p for p in q if L.project(Point(p)) < s1]
            pc = [q for q in (cut(q) for q in pc) if len(q) > 1] + P[a]
        pc = [q if L.project(Point(q[0])) <= L.project(Point(q[-1])) else q[::-1] for q in pc]; pc.sort(key=lambda q: L.project(Point(q[0]))); S = [L.project(Point(p)) for p in w['pts']]
        out = []; at = 0.0
        for q in pc + [None]:
            s0 = L.project(Point(q[0])) if q else L.length
            part = [p for p, t in zip(w['pts'], S) if at + 1.5 < t < s0 - 1.5]; bow = LineString([L.interpolate(at), L.interpolate(s0)]) if s0 - at > 6 else None
            if bow is not None and (s0 - at > 25 or max([bow.distance(Point(p)) for p in part] or [0]) > 0.6): out += part      # a curve that is not in the paint file: the first trace
            if q: out += q; at = max(at, L.project(Point(q[-1])))
        free[w['id']] = (L.project(Point(pc[0][0])), L.length - L.project(Point(pc[-1][-1])))      # unpainted at the two ends
        if w['id'] in END_BY: free[w['id']] = (free[w['id']][0], 9.0)
        if free[w['id']][0] > 25: out.insert(0, w['pts'][0])
        if free[w['id']][1] > 25: out.append(w['pts'][-1])
        w['pts'] = [[r2(a), r2(b)] for a, b in out]
    for i, F in STRAIGHT.items():
        for a, b, _ in F:
            w = W[i]; L = LineString(w['pts']); S = [L.project(Point(p)) for p in w['pts']]; ta = L.project(Point(a)); f = free.setdefault(i, (0.0, 0.0))
            if L.distance(Point(a)) > 0.6: raise SystemExit('STRAIGHT: %s is not on %s' % (a, i))
            if b is None:
                first = ta < L.length / 2; w['pts'] = [list(a)] + [p for p, t in zip(w['pts'], S) if t > ta + 0.05] if first else [p for p, t in zip(w['pts'], S) if t < ta - 0.05] + [list(a)]; free[i] = (9.0, f[1]) if first else (f[0], 9.0); continue
            tb = L.project(Point(b)); p0, p1 = (a, b) if ta < tb else (b, a); t0, t1 = min(ta, tb), max(ta, tb)
            w['pts'] = [p for p, t in zip(w['pts'], S) if t < t0 - 0.05] + [list(p0), list(p1)] + [p for p, t in zip(w['pts'], S) if t > t1 + 0.05]
    def put(w, x):     # x becomes a vertex of the line w
        A = LineString(w['pts']); t = A.project(Point(x)); acc = 0.0
        for i, (p, q) in enumerate(zip(w['pts'], w['pts'][1:])):
            d = math.hypot(q[0] - p[0], q[1] - p[1])
            if acc + d >= t - 1e-9:
                if min(math.hypot(e[0] - x[0], e[1] - x[1]) for e in (p, q)) > 0.011: w['pts'].insert(i + 1, list(x))
                else:
                    k = i if math.hypot(p[0] - x[0], p[1] - x[1]) <= 0.011 else i + 1; w['pts'][k] = list(x)
                return
            acc += d
    for v, us in sorted(nodes.items(), key=lambda n: (all(0 < k < len(old[i]) - 1 for i, k in n[1]), n[0])):      # line ends first, then the places where two lines cross
        if len({i for i, _ in us}) < 2: continue
        thro = [i for i, k in us if 0 < k < len(old[i]) - 1]; ends = [(i, 0 if k == 0 else -1) for i, k in us if i not in thro]
        ends = [(i, e) for i, e in ends if not (i in END_BY and e == -1)]
        def reach(i, e, H):   # where the end e of the line i meets the line H: straight on when its last metres are not painted
            p = W[i]['pts'] if e == 0 else W[i]['pts'][::-1]
            if free.get(i, (0, 0))[0 if e == 0 else 1] > 1.0:
                A = LineString(p); b = A.interpolate(min(5, A.length)); ux, uz = p[0][0] - b.x, p[0][1] - b.y; l = math.hypot(ux, uz) or 1; ray = LineString([p[0], [p[0][0] + ux / l * 30, p[0][1] + uz / l * 30]]); g = ray.intersection(H)
                c = [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Point' and q.distance(Point(v)) < 4]
                if c: q = min(c, key=lambda q: q.distance(Point(p[0]))); return [r2(q.x), r2(q.y)]
                q = H.interpolate(H.project(Point(v))); return [r2(q.x), r2(q.y)]
            q = H.interpolate(H.project(Point(p[0]))); return [r2(q.x), r2(q.y)]
        if thro:
            h = thro[0]; H = LineString(W[h]['pts'])
            for i in thro[1:]:
                g = H.intersection(LineString(W[i]['pts'])); c = [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Point']
                q = min(c, key=lambda q: q.distance(Point(v))) if c else H.interpolate(H.project(Point(v))); x = [r2(q.x), r2(q.y)]
                if q.distance(LineString(W[i]['pts'])) > 0.6: raise SystemExit('lines no longer meet: %s %s at %s' % (h, i, v))      # (two that run into one another touch without crossing)
                put(W[h], x); put(W[i], x)
            for i, e in ends:
                x = reach(i, e, H); q = W[i]['pts']; far = free.get(i, (0, 0))[0 if e == 0 else 1] > 1.0
                if far: q.insert(0, x) if e == 0 else q.append(x)
                else: q[e] = x
                put(W[h], x)
        elif ends:
            x = min(((free.get(i, (0, 0))[0 if e == 0 else 1], i, e) for i, e in ends)); x = list(W[x[1]]['pts'][x[2]])
            for i, e in ends:
                q = W[i]['pts']
                if math.hypot(q[e][0] - x[0], q[e][1] - x[1]) < 1.0: q[e] = list(x)
                else: q.insert(0, list(x)) if e == 0 else q.append(list(x))
    for i, (_, _, h) in END_BY.items():
        p, q = W[i]['pts'][-2:]; d = math.hypot(q[0] - p[0], q[1] - p[1]); g = LineString([q, [q[0] + (q[0] - p[0]) / d * 12, q[1] + (q[1] - p[1]) / d * 12]]).intersection(LineString(W[h]['pts'])); x = [r2(g.x), r2(g.y)]; W[i]['pts'].append(x); put(W[h], x)
    for w in M: w['pts'] = [p for k, p in enumerate(w['pts']) if k == 0 or key(p) != key(w['pts'][k - 1])]; w['len_m'] = r1(LineString(w['pts']).length)


STUB_M, STUB_OFF = 15.0, 0.7    # m: the last piece of a line is dropped where it runs on another line: at most so long, at most so far beside it


def join_ends(W):
    """Two lines were traced on the same paint near a junction, each with its own noise of a few centimetres, and cross once or twice before they
    meet: small loops in the taxi graph. The line whose end piece is the shorter one ends at the crossing farthest from its end, and the point becomes a
    vertex of the other line. -> list of what was cut"""
    out = []; key = lambda p: (round(p[0], 2), round(p[1], 2))
    def cross(a, b):
        A, B = LineString(a['pts']), LineString(b['pts'])
        if not A.intersects(B): return None
        sh = {key(p) for p in a['pts']} & {key(p) for p in b['pts']}; g = A.intersection(B); P = []; best = None
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type == 'Point': P += [] if key((q.x, q.y)) in sh else [q]
            else: P += [Point(c) for c in q.coords if key(c) not in (key(a['pts'][0]), key(a['pts'][-1]))]        # the same piece twice
        for q in P:
            for w, L, o, M in ((a, A, b, B), (b, B, a, A)):
                sq = L.project(q)
                for end, stub in ((0, sq), (-1, L.length - sq)):
                    if 0.01 < stub <= STUB_M and (best is None or stub < best[0]): best = (stub, w['id'], end)
        if best is None: return None
        w, o = (a, b) if best[1] == a['id'] else (b, a); L, M = LineString(w['pts']), LineString(o['pts']); far = None      # the crossing farthest from that end that is still a stub on the other line
        for q in P:
            sq = L.project(q); stub = sq if best[2] == 0 else L.length - sq
            if stub <= STUB_M and (far is None or stub > far[0]) and max(M.distance(L.interpolate(sq + (stub * i / 8 if best[2] else -stub * i / 8))) for i in range(9)) <= STUB_OFF: far = (stub, q, sq)
        return far and (w, o, best[2], far)
    for _ in range(200):
        hit = None
        for i in range(len(W)):
            for j in range(i + 1, len(W)):
                hit = cross(W[i], W[j])
                if hit: break
            if hit: break
        if not hit: return out
        w, o, end, (stub, q, sq) = hit; x = [r2(q.x), r2(q.y)]; L = LineString(w['pts']); S = [0.0]
        for p, r in zip(w['pts'], w['pts'][1:]): S.append(S[-1] + math.hypot(r[0] - p[0], r[1] - p[1]))
        w['pts'] = [x] + [p for p, t in zip(w['pts'], S) if t > sq + 0.05] if end == 0 else [p for p, t in zip(w['pts'], S) if t < sq - 0.05] + [x]
        w['len_m'] = r1(LineString(w['pts']).length)
        if key(x) not in {key(p) for p in o['pts']}:
            M = LineString(o['pts']); t = M.project(Point(x)); acc = 0.0
            for i, (p, r) in enumerate(zip(o['pts'], o['pts'][1:])):
                d = math.hypot(r[0] - p[0], r[1] - p[1])
                if acc + d >= t - 1e-9:
                    near = [k for k in (i, i + 1) if math.hypot(o['pts'][k][0] - x[0], o['pts'][k][1] - x[1]) < 0.12 and 0 < k < len(o['pts']) - 1]
                    o['pts'].insert(i + 1, x) if not near else None
                    if near: x = o['pts'][near[0]]; w['pts'][0 if end == 0 else -1] = x
                    break
                acc += d
        out.append({'way': w['id'], 'to': o['id'], 'at': x, 'cut_m': r2(stub)})
    raise SystemExit('join_ends does not end')


# ------------------------------------------------------------------------------------------------ the merge
HANGAR_KINDS = ('t_hangar_row', 'box_hangar')


def merge(pavement, buildings):
    B0, M, PV, BL = load(BASE), load(MEAS), load_js(pavement), load_js(buildings)
    on_paint(M['taxi_lines'], load_js(MARKS))
    airside = unary_union([Polygon(p[0], p[1:]).buffer(0) for p in PV['airside']])
    closed = unary_union([Polygon(p[0], p[1:]).buffer(0) for p in PV.get('closed') or []])
    landside = unary_union([Polygon(p[0], p[1:]).buffer(0) for p in PV.get('landside') or []])
    gone = []                                      # every old id that is not kept, with the reason

    # ---- taxi lines
    old = {w['id']: w for k in ('taxiways', 'taxilanes') for w in B0[k]}; ways = {'taxiways': [], 'taxilanes': []}
    for w in M['taxi_lines']:
        o = old.pop(w['id']); traced = w['geometry'].startswith('painted'); pw, lw = w.get('pavement_width_m'), w.get('width_between_edge_lines_m')
        cand = [(q['median'], n) for q, n in ((lw, 'between the edge lines'), (pw, 'pavement between its borders')) if q and q.get('src') == 'obs']
        if cand:   # at dusty borders the pavement comes out up to 1 m too narrow: where the lines give more, the lines hold
            m, n = max(cand); width = {'m': r2(m), 'src': 'obs', 'basis': 'measured %s, median (laser picture 2019, NAIP 2016 to 2024)' % n}
        else: width = {'m': o['width']['default_m'], 'src': 'inf', 'basis': o['width']['default_basis']}
        if pw: width['pavement_m'] = pw['median']; width['pavement_min_m'] = pw['min']
        if lw: width['between_edge_lines_m'] = lw['median']
        if w.get('between_hangars'): width['wall_to_wall_m'] = w['between_hangars']['wall_to_wall_m']; width['wall_to_wall_min_m'] = w['between_hangars']['min_m']
        q = {'id': w['id'], 'kind': o['kind'], 'ref': o['ref'], 'status': o['status'], 'pts': w['pts'], 'len_m': w['len_m'], 'src': 'obs' if traced else 'inf',
             'refs': ['osm'] + w['refs'] if traced else ['osm'], 'geometry': w['geometry'], 'width': width}
        if not traced: q['why'] = w['why']
        if w['id'] in STRAIGHT: q['pieces'] = [{'from': list(a), 'to': list(b) if b else 'straight on to the line it ends on', 'src': 'obs' if b and 'worn' not in y else 'inf', 'why': y} for a, b, y in STRAIGHT[w['id']]]
        if w.get('old_line_off_paint_m') and traced: q['moved_m'] = w['old_line_off_paint_m']
        for k in ('ref_src', 'max_wingspan_ft', 'max_wingspan_m', 'restriction', 'remark', 'status_evidence'):
            if k in o: q[k] = o[k]
        ways[w['list']].append(q)
    if old: raise SystemExit('taxi lines without a measurement: %s' % sorted(old))
    joined = join_ends([w for k in ways for w in ways[k] if w['status'] == 'open'])
    order = {w['id']: i for k in ('taxiways', 'taxilanes') for i, w in enumerate(B0[k])}
    for k in ways: ways[k].sort(key=lambda w: order[w['id']])

    # ---- holds: the bar on F stands before 10L/28R (its dashes lie on that side, about 150 ft from that centre line)
    RW = {r['id']: r for r in B0['runways']}; holds = []
    for h in B0['holds']:
        h = dict(h)
        if h['id'] == 'osm:node/12658043097':
            al, ac, L = along(RW['10L/28R'], h['x'], h['z']); r = RW['10L/28R']; out = max(0, -al, al - L); side = max(0.0, abs(ac) - r['width_ft'] * FT / 2)
            h.update(runway='10L/28R', runway_rule='the dashes of the bar lie on the side of 10L/28R (laser picture 2019, NAIP 2024)', along_m=r1(al), cl_dist_m=r1(abs(ac)), cl_dist_ft=int(round(abs(ac) / FT)),
                     dist_to_runway_m=r1(math.hypot(out, side)), was_runway='10R/28L', refs=sorted(set(h['refs'] + ['lidar2019'])))
        holds.append(h)

    # ---- helicopter pads
    pads, hm = [], M['helicopter_marks']; base_pad = {h['id']: h for h in B0['helipads']}
    for p in hm['helicopter_ramp_pads']:
        o = min(base_pad.values(), key=lambda q: math.hypot(q['x'] - p['x'], q['z'] - p['z'])); d = math.hypot(o['x'] - p['x'], o['z'] - p['z'])
        if d > 6: raise SystemExit('no old helipad near ' + p['name'])
        base_pad.pop(o['id']); s = p['square_m']
        pads.append({'id': o['id'], 'x': p['x'], 'z': p['z'], 'ring': square(p['x'], p['z'], s), 'area_m2': r1(s * s), 'size_m': s, 'zone': 'Helicopter Ramp ' + p['name'], 'src': 'obs', 'refs': ['osm', 'lidar2019'],
                     'evidence': 'concrete square and painted circle measured on the laser picture; the map drew it %.1f m beside' % d, 'remark': o['remark']})
    c = hm['green_ramp_circle']; d = c['diameter_m']
    pads.append({'id': 'lidar:helipad/green_ramp', 'x': c['x'], 'z': c['z'], 'ring': circle(c['x'], c['z'], d), 'area_m2': r1(math.pi * d * d / 4), 'size_m': d, 'zone': 'circle north of the Green Ramp', 'src': 'obs', 'refs': ['lidar2019', 'naip2024'], 'evidence': c['what']})
    for i, p in enumerate(hm['south_area']['small_pads'] + [hm['south_area']['large_pad']]):
        s = p['size_m']; pads.append({'id': 'lidar:helipad/south_%d' % (i + 1), 'x': p['x'], 'z': p['z'], 'ring': square(p['x'], p['z'], s), 'area_m2': r1(s * s), 'size_m': s, 'zone': 'south helicopter area, ' + ('small pad %d' % (i + 1) if i < 3 else 'large pad'),
                     'src': 'obs', 'refs': ['lidar2019', 'naip2024'], 'evidence': 'concrete pad measured on the laser picture; the taxiway to it is closed with a yellow X, helicopters fly there'})
    for i in sorted(base_pad): gone.append({'id': i, 'list': 'helipads', 'why': 'the painted circle is gone (laser picture 2019, NAIP 2020); aeroplanes stand there'})
    if set(base_pad) != set(hm['osm_helipads_without_paint']['ids']): raise SystemExit('helipads: %s' % sorted(base_pad))

    # ---- buildings and hangars: outlines, kinds and doors of data/buildings/
    b_old = {b['id']: b for b in B0['buildings']}; h_old = {h['id']: h for h in B0['hangars']}; hangars, blds, doors, bodies = [], [], [], []
    for b in BL['buildings']:
        ring, g = outline(b); hid = b['id']; o = h_old.pop(hid, None) or b_old.pop(hid, None) or {}; bodies.append((hid, g))
        h = max(part_top(p) for p in b['parts'])
        in_use = b['kind'] in HANGAR_KINDS and g.distance(airside) < 5; kind = b['kind'] if in_use or b['kind'] not in HANGAR_KINDS else 'building'
        rec = {'id': hid, 'name': o['name'] if re.match(r'Hangar [A-Z]', o.get('name') or '') else re.sub(r' \([^)]*\)$', '', b.get('name') or '') or None, 'kind': kind, 'ring': ring, 'area_m2': r1(g.area), 'height_m': r2(h), 'src': b.get('src', 'obs')}
        if o.get('letter'): rec['letter'] = o['letter']
        if o.get('role'): rec['role'] = o['role']; rec['role_src'] = o.get('role_src')
        if b.get('use'): rec['use'] = b['use']
        if b.get('exists_since'): rec['exists_since'] = b['exists_since']
        if o.get('beacon'): rec['beacon'] = o['beacon']
        rec['refs'] = {'osm': ['osm', 'lidar2019'], 'lidar': ['lidar2019'], 'naip2024': ['naip2024'], 'naip': ['naip2024'], 'new': ['sentinel2']}[hid.split(':')[0]]
        if b['kind'] in HANGAR_KINDS and not in_use: rec['why_no_hangar'] = 'its ramp is closed to aircraft: no pavement in use within 5 m'
        (hangars if in_use else blds).append(rec)
        if in_use:
            for q in b.get('doors') or []:
                if q['kind'] in ('man', 'glass', 'overhead') or q['w'] < 8: continue      # doors for people, vehicles and store rooms
                f = hv(q['side_hdg']); doors.append({'id': q['id'], 'hangar': hid, 'kind': q['kind'], 'x': r2(q['c'][0]), 'z': r2(q['c'][1]), 'side_hdg': r1(q['side_hdg']), 'width_m': r2(q['w']), 'height_m': r2(q['h']),
                    'stand': [r2(q['c'][0] + DOOR_OUT * f[0]), r2(q['c'][1] + DOOR_OUT * f[1])], 'src': q.get('src', 'inf'), 'conf': q.get('conf')})
    tw = BL['tower']; o = b_old.pop(tw['id']); g = unary_union([poly(tw['shaft']['ring']), poly(tw['walkway']['ring'])] + [poly(b['ring']) for b in tw['base']]); bodies.append((tw['id'], g))
    blds.insert(0, {'id': tw['id'], 'name': o['name'], 'kind': 'control_tower', 'ring': xz(outer(g.simplify(0.02))), 'area_m2': r1(g.area), 'height_m': tw['cab']['roof_h'], 'deck_m': tw['walkway']['deck_h'], 'cab_sill_m': tw['cab']['sill_h'],
                    'beacon_m': tw['beacon']['lamp_h'], 'highest_m': tw['beacon']['rod_h'], 'height_note': 'above the ground at the tower, laser survey; the 15.85 m of OpenStreetMap are the deck of the walkway', 'addr': o['addr'], 'beacon': o['beacon'], 'src': 'obs', 'refs': ['osm', 'lidar2019', 'nasr']})
    why_gone = {'osm:way/204798809': 'not on NAIP 2022 or 2024: bare concrete', 'osm:way/204798812': 'not on NAIP 2022 or 2024: open ramp', 'osm:way/204803615': 'pulled down in 2025; the new hangar of the jet centre stands there',
                'osm:node/368168603': 'a point without an outline; the building is in the list with its own outline'}
    for i in sorted(list(h_old) + list(b_old)):
        gone.append({'id': i, 'list': 'hangars' if i in h_old else 'buildings', 'why': why_gone.get(i) or 'NO REASON'})

    # ---- aprons: inside the measured airside pavement only (hangars standing on them count as part of the apron, as before)
    under = unary_union([g for _, g in bodies]); aprons = []
    for a in B0['aprons']:
        g0 = poly(a['ring']); g = g0.intersection(unary_union([airside, under])).difference(landside).buffer(-0.4).buffer(0.4)
        ring = xz(outer(g.simplify(0.25))); q = {k: a.get(k) for k in ('id', 'name', 'name_src', 'name_from', 'surface', 'remark') if a.get(k) is not None}
        q.update(name=a.get('name'), ring=ring, area_m2=r1(Polygon(ring).area), area_before_m2=a['area_m2'], src='obs', refs=sorted(set(a['refs'] + ['lidar2019', 'naip2024'])), evidence='OpenStreetMap apron cut back to the measured airside pavement (outer border; grass islands inside stay in data/ground/pavement.js)'); aprons.append(q)

    # ---- hot spots
    at = {h['id']: h for h in M['hot_spots']}; hot = []
    for h in B0['hotspots']:
        m = at[h['id']]; dx, dz = m['at']['x'] - h['centre'][0], m['at']['z'] - h['centre'][1]; hot.append({**h, 'chart_centre': h['centre'], 'centre': [m['at']['x'], m['at']['z']], 'centre_src': m['src'], 'centre_how': m['how'],
             'ring': [[r2(p[0] + dx), r2(p[1] + dz)] for p in h['ring']], 'evidence': 'words and size of the area from the chart, set on the measured mark; ' + (h['evidence'] if isinstance(h['evidence'], str) else 'phase 1 record in the base file')})

    # ---- parking places
    PK, places, repl = M['parking'], [], {}; walls = unary_union([g for _, g in bodies])
    hang = {h['id']: h for h in hangars}; by_h = {}
    for d in doors: by_h.setdefault(d['hangar'], []).append(d)
    seen24 = lambda s: sorted({y[4:] for y in s.get('looks', []) if y.startswith('naip')})
    for p in PK['places']:
        p = json.loads(json.dumps(p)); why = PLACE_VERDICT.get(p['id'])
        if why and why[0] == 'gone':
            gone += [{'id': i, 'list': 'parking', 'why': why[1]} for i in p['replaces']]; continue
        if why and why[0] == 'heading': p['heading'] = why[1]; p['heading_src'] = 'obs' if why[3] else 'inf'; p['evidence'] += '; ' + why[2]
        s = p['strength']; looks = s.pop('looks', []); s = {'looks': looks, 'naip_aircraft_years': seen24({'looks': looks}), 'adsb_sessions': s.get('adsb_sessions', 0)}
        q = {k: p[k] for k in ('id', 'kind', 'x', 'z', 'ref_point', 'stand_x', 'stand_z', 'heading', 'heading_src', 'zone', 'apron')}
        q['size'] = {k: v for k, v in p['size'].items() if not (k == 'flags' and not v)}
        q.update(src=p['src'], strength=s, refs=place_refs(p, looks), evidence=p['evidence'], replaces=p['replaces'])
        if p.get('tee'): q['tee'] = p['tee']
        if p.get('hangar'): q['hangar'] = p['hangar']
        if 'painted stand line' in p['evidence']: q['mark'] = 'stand_line'
        elif p['kind'] == 'tiedown': q['mark'] = 'tee'
        if p.get('door_spot'): q['door_spot'] = True
        a = anchors(q, PK); q.update(anchors=a) if a else None
        if not q.get('door_spot'): fit(q, walls)
        for i in p['replaces']: repl[i] = q['id']
        places.append(q)
    for k in ways:
        for w in ways[k]: lane_band(w, places)
    for p in PK['helicopter_places']:
        q = {**{k: p[k] for k in ('id', 'kind', 'x', 'z', 'heading', 'zone', 'size', 'src')}, 'ref_point': 'helipad_polygon_centroid' if p['size']['src'] == 'obs' else 'gnss_antenna', 'heading_src': None, 'refs': ['lidar2019'] if p['size']['src'] == 'obs' else ['adsb'], 'evidence': p['evidence'], 'replaces': p['replaces']}
        n = min(pads, key=lambda h: math.hypot(h['x'] - p['x'], h['z'] - p['z']))
        if math.hypot(n['x'] - p['x'], n['z'] - p['z']) < 1: q['helipad'] = n['id']
        for i in p['replaces']: repl[i] = q['id']
        places.append(q)
    for r in PK['removed']: gone.append({'id': r['id'], 'list': 'parking', 'why': r['why'].replace(': new:app_hangar_2026', ' (the jet centre\'s hangar of 2026)')})
    for q in places:       # an old zone text names the hangar of the base; the ones that hold no aircraft any more are gone
        q['zone'] = q['zone'].replace('hangar 204797812', 'Hangar G')

    # ---- the 48 listed aircraft: their place, or why there is none (their picture on the photograph is still painted over)
    listed = []
    for i, u in enumerate(B0['unspotted_aircraft']):
        p = PK['listed_aircraft_place'].get(str(i)); q = {'x': u['x'], 'z': u['z'], 'where': u['where'], 'note': u['note'], 'src': u['src'], 'refs': u['refs']}
        if p: q['place'] = p
        else: q['no_place'] = PK['listed_aircraft_no_place'][str(i)].replace(': new:app_hangar_2026', '')
        listed.append(q)

    S = {k: v for k, v in B0['sources'].items()}
    for k in ('lidar2019', 'naip2020', 'naip2018', 'naip2016'): S[k] = {a: b for a, b in M['sources'][k].items() if a in ('what', 'flown', 'url', 'licence', 'retrieved')}
    S['sentinel2'] = {'what': 'Copernicus Sentinel-2 L2A, tile 10SEG, 13 scenes of 2024 to 2026: the two hangars built after the photographs', 'url': 'https://earth-search.aws.element84.com/v1 collection sentinel-2-c1-l2a',
                      'licence': 'free and open; "Contains modified Copernicus Sentinel data 2024 to 2026"', 'retrieved': '2026-12-25'}
    S['doors'] = {'what': 'data/buildings/buildings.js: door sides and sizes with their own sources', 'url': None, 'licence': 'see data/buildings/SOURCES.json', 'retrieved': '2026-12-25'}
    n_door = len(doors)
    D = {
        'what': 'Hayward Executive Airport (FAA HWD, ICAO KHWD) airport data set for Hayward Live 3D, with the measurements of phase 4: runways (FAA NASR), taxi lines on their paint, aprons, holding positions, helicopter pads, hangars with their doors, buildings, hot spots, parking places',
        'licence': B0['licence'], 'attribution': B0['attribution'] + ['Lines, places and outlines measured on the USGS 3DEP lidar survey CA_AlamedaCo_2_2021 (U.S. public domain)', 'Contains modified Copernicus Sentinel data 2024 to 2026'],
        'generator': 'tools/airport/merge_phase4.py (no clock, no chance; run it to rebuild; tools/check_airport.py section 10 checks it)',
        'inputs': {os.path.relpath(p, HWD): sha(p) for p in (BASE, MEAS, MARKS, pavement, buildings)},
        'base': 'refs/cache/airport/hwd_airport_base.json (tools/build_airport.py): the data of phase 1 with their full evidence',
        'sources': S, 'src_legend': B0['src_legend'],
        'parking_fields': {
            'x, z': 'the mark on the ground (ref_point_def)', 'stand_x, stand_z': 'where the middle of the wing of an aircraft stands at this place: 0.1 to 2.2 m behind the bar of a painted tee, measured on 166 aircraft',
            'heading': 'direction of the nose, degrees true; heading_src obs: aircraft seen there or a painted tee or stand line', 'src': PK['place_fields']['src'], 'strength.looks': PK['place_fields']['looks'],
            'size.max_span_m': 'largest span that keeps 10 ft (3.05 m) from its neighbours and from buildings [inf]', 'size.capacity_span_m': 'the same with 1.0 m: the size used to place aircraft [inf]',
            'mark': 'tee or stand_line: painted on the ground, an aircraft stands on it in its direction; none: a place without paint',
            'anchors': 'tie-down rings: two under the wings, one under the tail (places seen as bright spots on the laser picture [obs]; that they are the rings [inf])', 'replaces': 'ids of the phase 1 places that this one stands for'},
        'ref_point_def': PK['ref_point_def'], 'frame': B0['frame'], 'runways': B0['runways'], **ways, 'aprons': aprons, 'holds': holds, 'hotspots': hot, 'helipads': pads, 'hangars': hangars, 'hangar_doors': doors,
        'hangar_door_note': 'Not parking places: an aircraft in front of a door blocks its lane. stand = a point %.0f m in front of the wall. For the traffic engine (ParkingModel.doorNear).' % DOOR_OUT,
        'buildings': blds, 'markers': B0['markers'], 'parking': places, 'gone': sorted(gone, key=lambda g: (g['list'], g['id'])), 'al5015_labels': B0['al5015_labels'],
        'not_placed': [n for n in B0['not_placed'] if 'fuel island' not in n['what'] and 'helicopter area' not in n['what']],
        'unspotted_aircraft': listed,
        'not_yet_sourced': [{'what': 'numbers of the tie-downs', 'known': 'the city leases 116 tie-downs and 206 hangars (its own page, read 2026-12-25); %d painted tees were found, the rest belongs to the companies on their ramps [inf]' % sum(p['kind'] == 'tiedown' for p in places), 'src': 'inf', 'refs': ['lidar2019']},
                            {'what': 'which pads the remark on transient helicopters means', 'known': 'the Helicopter Ramp lies directly west of the Green Ramp and has six marked pads; the tower stands about 200 m away. Only the airport office can say it for sure', 'src': 'inf', 'refs': ['nasr', 'lidar2019']}],
    }
    D['joined_ends'] = {'why': 'two lines traced on the same paint near a junction crossed before they met; the shorter piece ends at the crossing', 'list': joined}
    D['counts'] = {k: len(D[k]) for k in ('runways', 'taxiways', 'taxilanes', 'aprons', 'holds', 'hotspots', 'helipads', 'hangars', 'hangar_doors', 'buildings', 'parking', 'gone')}
    D['counts'].update(aeroplane_places=sum(p['kind'] != 'helipad' for p in places), helicopter_places=sum(p['kind'] == 'helipad' for p in places), tie_downs=sum(p['kind'] == 'tiedown' for p in places),
                       places_with_heading=sum(p['heading'] is not None for p in places), taxi_lines_on_paint=sum(w['src'] == 'obs' for k in ways for w in ways[k]))
    return D


# by-eye and by-door verdicts on places of the phase 1 rule (one in front of a box hangar on the side that faces the apron): report B, section 6
PLACE_VERDICT = {
    'HW413N520': ('gone', 'it stood before the end wall of EX1; the doors are on the two long sides, onto the lanes'),
    'HE394N170': ('gone', 'it stood on the south-east side of the hangar; its sliding door is on the south-west side (rail beam on NAIP 2024)'),
    'HW100N602': ('gone', 'it stood on the north-east side of the hangar; recorded aircraft stand at the north-west wall'),
    'HE623S150': ('heading', 120.0, 'nose out: in a T-hangar the wing stands at the door and the tail in the narrow part [inf]; the door is on this side of Hangar C', False),
}


def fit(p, walls):
    """the sizes were solved with the outlines of the map; the measured walls stand up to 1 m elsewhere: the size shrinks until the planform (wing line and hull line of the sizing rule,
    tools/build_airport.py _shape: length 0.7535 of the span, 23.5 % of it ahead of the wing) keeps its gap"""
    z, x, y = p['size'], p['stand_x'], p['stand_z']
    for key, gap in (('capacity_span_m', 1.03), ('max_span_m', 3.08)):
        s = z[key]
        def body(s):
            if p['heading'] is None: return Point(x, y).buffer(0.576 * s)
            f = hv(p['heading']); r = (-f[1], f[0]); L = 0.7535 * s; return unary_union([LineString([(x - r[0] * s / 2, y - r[1] * s / 2), (x + r[0] * s / 2, y + r[1] * s / 2)]), LineString([(x + f[0] * L * 0.2353, y + f[1] * L * 0.2353), (x - f[0] * L * 0.7647, y - f[1] * L * 0.7647)])])
        n = s
        while n > 0.5 and body(n).distance(walls) < gap - 0.001: n = round(n - 0.02, 2)
        if n < s and not (key == 'max_span_m' and n <= 0.5): z[key] = n; z['limited_by'] = 'a wall of the measured outlines'


def place_refs(p, looks):
    r = [k for k in looks]
    if p['strength'].get('adsb_sessions'): r.append('adsb')
    if p.get('tee'): r.append('lidar2019')
    if p.get('hangar'): r.append('osm')
    return sorted(set(r)) or (['adsb'] if p['ref_point'] == 'gnss_antenna' else ['naip2024'])


def lane_band(w, places):
    """width.default_m: the band of a taxi line in js/world/site.js (surface() says taxiway or taxilane inside it, apron outside). On an apron no edge line says where a lane
    ends: there the band has the width of the standard. It ends 4 m before the nearest parking place, or an aircraft that stands there would stand in a lane [inf]"""
    W, std = w['width'], 7.62 if w['kind'] == 'taxilane' else 10.67
    m, b = (W['between_edge_lines_m'], 'between the edge lines') if 'between_edge_lines_m' in W else (W['m'], 'as measured') if w['kind'] == 'taxiway' else (std, 'AC 150/5300-13B Table 4-2, no edge lines on an apron')
    d = min(LineString(w['pts']).distance(Point(p['stand_x'], p['stand_z'])) for p in places); lim = 2 * (d - 4.0)
    if max(std, lim) < m: m, b = max(std, lim), b + ', cut 4 m before the nearest parking place'
    W['default_m'] = r2(m); W['default_basis'] = b


def anchors(p, PK):
    """the rings of a tie-down in world x, z: [left wing, right wing, tail] seen from the pilot's seat"""
    if p['heading'] is None: return None
    f = hv(p['heading']); r = (-f[1], f[0]); at = lambda x, z, s, a: [r2(x + s * r[0] + a * f[0]), r2(z + s * r[1] + a * f[1])]
    if p.get('tee'):
        t = PK['tee_templates'][p['tee']['family']]; w = t.get('wing_anchor')
        if not w: return None
        return {'wing': [at(p['x'], p['z'], s * w['side_m'], w['ahead_of_bar_m']) for s in (-1, 1)], 'tail': at(p['x'], p['z'], 0, -t['tail_anchor_behind_bar_m']), 'src': 'obs', 'use_src': 'inf'}
    if 'with an anchor pair 3.7 m' in p['evidence']:
        return {'wing': [at(p['stand_x'], p['stand_z'], s * 3.7, 0.0) for s in (-1, 1)], 'tail': None, 'src': 'obs', 'use_src': 'inf'}
    return None


def write(D, out):
    os.makedirs(out, exist_ok=True); txt = json.dumps(D, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    open(os.path.join(out, 'hwd_airport.json'), 'w', encoding='utf-8').write(txt + '\n')
    head = ('// generated by tools/airport/merge_phase4.py from refs/cache/airport/, data/ground/pavement.js and data/buildings/buildings.js. Do not edit.\n'
            '// Data (c) OpenStreetMap contributors, ODbL 1.0 (%s, https://www.openstreetmap.org/copyright), and contains information\n'
            '// from ADSB.lol (https://adsb.lol) made available under the ODbL 1.0; FAA, USDA NAIP and USGS lidar inputs are U.S. public domain.\n'
            '// Contains modified Copernicus Sentinel data 2024 to 2026. This derived database is licensed under the ODbL 1.0 as well.\n') % ODBL
    open(os.path.join(out, 'hwd_airport.js'), 'w', encoding='utf-8').write(head + 'export const HWD_AIRPORT = ' + txt + ';\n')
    print('%s: %d kB; %s' % (os.path.join(out, 'hwd_airport.json'), len(txt) // 1000, json.dumps(D['counts'])))
    bad = [g for g in D['gone'] if g['why'] == 'NO REASON']
    if bad: raise SystemExit('gone without a reason: %s' % bad)


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--extract', action='store_true'); ap.add_argument('--out', default=os.path.join(HWD, 'out', 'phase4', 'next'))
    ap.add_argument('--pavement', default=PAVEMENT); ap.add_argument('--buildings', default=BUILDINGS); a = ap.parse_args()
    if a.extract: extract()
    else: write(merge(a.pavement, a.buildings), os.path.join(HWD, 'data') if a.out == 'data' else a.out)
