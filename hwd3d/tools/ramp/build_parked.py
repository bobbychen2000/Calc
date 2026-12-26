"""Parked aircraft where the aerial photograph of 2024 shows them (docs/PLAN.md OD20) -> data/ramp/parked.js

Observed on the photograph: that one stood at the place, its direction, its size and kind (tools/ramp/parked_seen.json).
Inferred: that one stands there now, its type and its paint. The type is chosen by a fixed seed among those that are common at
Hayward (data/ga_types.json) and fit the span and the length read; a type with a model of its own goes first, for a single
even one whose span is up to NEARLY m off; a stand-in is taken where no model has the kind or comes near the size.

A plane stands on the stand point of its place (stand_x, stand_z of parking[]) and looks where the one on the photograph looks.
Left out: what parked_seen.json marks; what stands on or beside a taxi line, off the pavement, at a wall or in another
aircraft; what no type fits. Two planes keep 1.0 m of free ground, or, where the place itself is narrower or the photograph
shows less than that, at least TIGHT m.

Inputs (committed): tools/ramp/parked_seen.json, tools/ramp/plans.json (outlines of the drawn aircraft), data/hwd_airport.json,
data/ga_types.json, data/ground/pavement.js, data/buildings/buildings.js, data/ramp/ramp.js. Two runs give the same bytes.
usage: python3 -I -B tools/ramp/build_parked.py [--out F]
"""
import argparse, collections, json, math, os, random, sys, zlib

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__)); HWD = os.path.abspath(os.path.join(HERE, '..', '..')); sys.path.insert(0, HERE)
from build_ramp import SIZE, box, load_js as _js  # noqa: E402

SEED = 'hayward parked 1'
GAP, TIGHT, WALL, LINE = 1.0, 0.6, 0.6, 4.5     # m: between two planes; the least; to a wall; from the outline to a taxi line
SPAN_TOL = 0.5                                  # m: a span may exceed the capacity of a place by this (js/live/parking.js)
FIT = {'single': 0.9, 'twin': 0.9, 'turboprop': 0.9, 'jet': 1.0}   # m: greatest difference between the span read and the type's
NEARLY = 1.5                                    # m: a single that no type fits is still drawn with a model that comes this near: the kind counts more than the size
SHORT = 0.3                                     # m: a drawn shape without its propeller reads this much shorter on the photograph
# types that count together: the model stands for all of them (js/aircraft/fleet_index.js ALIASES, one model for every version)
SAME = {'C172': ['C172', 'C72R'], 'C182': ['C182', 'C82R', 'C82T'], 'C152': ['C152', 'C150'], 'P28A': ['P28A', 'P28R'], 'SR22': ['SR22', 'S22T', 'SR20']}
MODELS = {('single', 'high'): ['C152', 'C172', 'C182'], ('single', 'low'): ['P28A', 'SR22'], ('jet', 'low'): ['E55P', 'GLF4']}
STAND_INS = {('single', 'high'): ['PA22', 'DHC2'], ('single', 'low'): ['AA1', 'PA46'], ('twin', 'low'): ['BE55', 'BE95', 'PA30', 'DA42', 'BE50', 'BE58', 'BE60'],
             ('turboprop', 'low'): ['TBM7', 'P46T'], ('turboprop', 'high'): ['C208'], ('jet', 'low'): ['E50P', 'C510', 'C25M', 'HDJT', 'GLEX']}
# the P28A of before 1974 has a wing of 30 ft (tools/models/fleet/types/p28a/FACTS.md); it is drawn with the later one, as in the whole app
OTHER_SPAN = {'P28A': [9.14]}


def hv(h): a = math.radians(h); return math.sin(a), -math.cos(a)
def load_js(p): return _js(os.path.join(HWD, p))
def polys(P): return unary_union([Polygon(p[0], p[1:]).buffer(0) for p in P or []])


def outline(plan, x, z, h):
    """the drawn aircraft seen from above, the middle of its wing on (x, z)"""
    a0, st, H = plan['half']; f = hv(h); r = (-f[1], f[0]); L = [(a0 + i * st - plan['mid'], w) for i, w in enumerate(H)]
    if plan['prop']: L.append((L[-1][0] + st, plan['prop'][1])); L.append((plan['prop'][0] - plan['mid'], plan['prop'][1]))   # the propeller, however it stands
    pts = [(q, w) for a, w in L for q in (a, a + st)]
    return Polygon([(x + a * f[0] + w * r[0], z + a * f[1] + w * r[1]) for a, w in pts] + [(x + a * f[0] - w * r[0], z + a * f[1] - w * r[1]) for a, w in reversed(pts)]).buffer(0)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--out', default=os.path.join(HWD, 'data', 'ramp', 'parked.js')); a = ap.parse_args()
    J = lambda p: json.load(open(os.path.join(HWD, p), encoding='utf-8'))
    seen, plans, A, ga = J('tools/ramp/parked_seen.json')['aircraft'], J('tools/ramp/plans.json')['plans'], J('data/hwd_airport.json'), J('data/ga_types.json')['types']
    place = {p['id']: p for p in A['parking']}; pav = load_js('data/ground/pavement.js'); bld = load_js('data/buildings/buildings.js')
    paved = prep(polys(pav['airside'])); R = load_js('data/ramp/ramp.js')
    walls = unary_union([Polygon(q['ring']).buffer(0) for b in bld['buildings'] for q in b['parts']] + [Polygon(t['ring']).buffer(0) for t in bld.get('things') or [] if t.get('ring')]
                        + [box(t['x'], t['z'], t['hdg'], *SIZE[t['kind']]) for t in R['trucks'] + R['things']] + [LineString(f['pts']) for f in R['fences']])
    lines = [(w['id'], LineString(w['pts'])) for w in A['taxiways'] + A['taxilanes'] if w['status'] == 'open']
    count = lambda t: sum((ga.get(k) or {}).get('onfield_aircraft') or 0 for k in SAME.get(t, [t])) or 0.3
    P, left = [], collections.OrderedDict()

    def drop(s, why): left[s['n']] = why
    for s in seen:
        if s.get('not_drawn'): drop(s, 'marked in parked_seen.json'); continue
        p = place.get(s['place']);
        if not p: drop(s, 'its place is not in parking[] any more'); continue
        x, z = p.get('stand_x', p['x']), p.get('stand_z', p['z']); cap = (p.get('size') or {}).get('capacity_span_m'); C = []
        f = hv(s['heading']); half, back = (s['span_m'] or 10) / 2, s['length_m'] / 2   # as seen: a wing and a hull across it
        if min(l.distance(LineString([(x + f[1] * half, z - f[0] * half), (x - f[1] * half, z + f[0] * half)])) for _, l in lines) < LINE or min(l.distance(Point(x + f[0] * k, z + f[1] * k)) for _, l in lines for k in (back, -back)) < LINE: drop(s, 'stands on or beside a taxi line'); continue
        for group, src, more in ((MODELS, 'model', 0), (MODELS, 'model', NEARLY if s['kind'] == 'single' else 0), (STAND_INS, 'stand-in', 0)):
            for t in group.get((s['kind'], s['wing']), []):
                q = plans[t]; ds = min([abs(q['span'] - s['span_m'])] + [abs(v - s['span_m']) for v in OTHER_SPAN.get(t, [])]); dl = q['L'] - SHORT - s['length_m']
                if ds > max(FIT[s['kind']], more) or abs(dl) > 1.6: continue
                C.append({'t': t, 'w': count(t) * math.exp(-0.5 * (ds / 0.4) ** 2 - 0.5 * (dl / 0.5) ** 2), 'g': outline(q, x, z, s['heading']), 'src': src})
            if C: break   # a stand-in only where no model fits
        if not C: drop(s, 'no type of its kind and size is drawn here'); continue
        # the draw: the candidates in the order in which they will be tried
        dice = random.Random(f"{SEED}|{s['place']}"); order = []
        while C: r = dice.random() * sum(c['w'] for c in C); k = next((i for i, c in enumerate(C) if (r := r - c['w']) < 0), len(C) - 1); order.append(C.pop(k))
        why = None
        for c in list(order):
            g = c['g']; q = plans[c['t']]; f = hv(s['heading']); r = (-f[1], f[0]); w = [(x + (b[0] - q['mid']) * f[0] + b[1] * r[0], z + (b[0] - q['mid']) * f[1] + b[1] * r[1]) for b in q['wheels']]
            bad = 'stands on or beside a taxi line' if min(g.distance(l) for _, l in lines) < LINE else 'a wheel stands off the drawn pavement' if not all(paved.contains(Point(b)) for b in w) else 'less than %.1f m from a wall' % WALL if g.distance(walls) < WALL else None
            if bad: why = why or bad; order.remove(c)
        if not order: drop(s, why); continue
        P.append({'s': s, 'c': order, 'cap': cap, 'x': x, 'z': z})
    # neighbours: where two do not leave the ground they need, the one that has another type to offer takes it; else the less certain one goes
    ok = lambda p, q, d: d >= GAP or (d >= TIGHT and all(plans[v['c'][0]['t']]['span'] <= (v['cap'] or 99) + SPAN_TOL or (v['s']['gap_m'] is not None and v['s']['gap_m'] < GAP) for v in (p, q)))
    while True:
        W = []
        for i, p in enumerate(P):
            for q in P[i + 1:]:
                if math.hypot(p['x'] - q['x'], p['z'] - q['z']) < 60:
                    d = p['c'][0]['g'].distance(q['c'][0]['g'])
                    if not ok(p, q, d): W.append((d, p, q))
        if not W: break
        d, p, q = min(W, key=lambda v: (v[0], v[1]['s']['n'])); more = [v for v in (p, q) if len(v['c']) > 1]
        if more: max(more, key=lambda v: (plans[v['c'][0]['t']]['span'] - plans[v['c'][1]['t']]['span'], v['s']['n']))['c'].pop(0)
        else: v = min((p, q), key=lambda v: ({'low': 0, 'medium': 1, 'high': 2}[v['s']['sure']], v['s']['n'])); P.remove(v); drop(v['s'], 'too near to its neighbour with every type that fits')
    T = collections.Counter(p['c'][0]['t'] for p in P); types = sorted(T); gaps = [p['c'][0]['g'].distance(q['c'][0]['g']) for i, p in enumerate(P) for q in P[i + 1:] if math.hypot(p['x'] - q['x'], p['z'] - q['z']) < 60]
    off = sorted(math.hypot(p['x'] - p['s']['x'], p['z'] - p['s']['z']) for p in P)
    rows = ',\n'.join('  ' + json.dumps([p['s']['place'], p['s']['heading'], p['c'][0]['t']] + (['high'] if p['s']['kind'] == 'turboprop' and p['s']['wing'] == 'high' else []), separators=(',', ':')) for p in P)
    mid = {t: {'mid': round(plans[t]['mid'], 2)} for t in types}
    out = f"""// Parked aircraft where the aerial photograph of 2024 shows them (docs/PLAN.md OD20; docs/phase4_airport.md). Drawn by js/live/parked.js. They are no live aircraft and send no signal.
// generated by tools/ramp/build_parked.py from tools/ramp/parked_seen.json (read on USDA NAIP 2024, public domain). Do not edit.
//   [ place, heading, type ]   place: id in parking[] of data/hwd_airport.json, the middle of the wing stands on its stand point (one stood there on the photograph, {off[len(off) // 2]:.1f} m from it in the
//   middle, {off[-1]:.1f} m at most); heading: degrees true, read on the photograph; type: chosen by a fixed seed among the types of Hayward that fit the size read; 'high': its wing is on top
export const PARKED = {{
 seed: {json.dumps(SEED)}, photograph: 'USDA NAIP 2024',
 src: {{ place: 'obs', heading: 'obs', now: 'inf', type: 'inf', paint: 'inf' }},
 seen: {len(seen)}, id: '{zlib.crc32((rows + json.dumps(mid)).encode()):08x}',   // (id: a list of places to leave empty, written into a recording by tools/ramp/clear_parked.mjs, belongs to these planes)
 types: {json.dumps(mid).replace('"', "'")},   // mid: middle of the wing ahead of the main wheels of the drawn aircraft, m (tools/ramp/measure_plan.mjs)
 planes: [
{rows}
 ] }};
"""
    open(a.out, 'w', encoding='utf-8').write(out)
    print(f"{len(P)} of {len(seen)} -> {os.path.relpath(a.out, HWD)} ({len(out)} bytes); types {dict(T)}; free ground to the next: least {min(gaps):.2f} m, below {GAP} m: {sum(g < GAP for g in gaps)}")
    for why, n in collections.OrderedDict((w, [k for k, v in left.items() if v == w]) for w in left.values()).items(): print(f'  not drawn, {why}: {len(n)} {n}')
    for p in P:
        s = p['s']; q = plans[p['c'][0]['t']]
        if os.environ.get('LIST'): print(s['n'], s['place'], s['kind'], s['wing'], s['span_m'], s['length_m'], '->', p['c'][0]['t'], round(q['span'], 1), round(q['L'], 1))


if __name__ == '__main__': main()
