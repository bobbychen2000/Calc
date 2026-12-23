"""Airfield lights of ZSSS for SHA Live 3D -> data/sha_airfield_lights.json / .js (window.SHA_AIRFIELD_LIGHTS) and data/SOURCES_lights.json.

    python3 -I tools/airport/build_lights.py [SHA3D_DIR] [--check]      (--check: rebuild and compare, write nothing)

What it does: puts every lamp of the runways, the approaches and the taxiways at a place that follows from the airport geometry (data/sha_airport.json:
runway ends, displaced thresholds, taxiway lines and outlines; data/sha_taxigraph.json: inferred holding positions, link use) and from printed rules:
  * CAAC MH 5001-2021 chapter 7, only the values and clause numbers noted in docs/phase1/standards_refs.md s.1.6 (tag "MH <clause>");
  * AIP (mirror) facts noted in docs/phase0/aip.md rows 24 and 26 and in aip_facts of data/sha_airport.json: which systems exist (tag "AIP (mirror)");
  * everything else is inferred (tag "inf"): intensities and beam widths (the order of ICAO Annex 14 Vol I appendix 2, from memory, not checked against the text),
    heights, offsets, counts inside a printed range. No position of a real lamp is known; every lamp is src inf.
No FAA value is used. Deterministic: no clock, no network, committed inputs only.

Rows (flat arrays, one row per lamp): [x, z, h, hdg, front, back, extra]
  x, z    world metres (frame ltp-wgs84-zsss)         h      lens height above the ground (m); 0 = inset lamp
  hdg     true heading (deg) towards which the front beam shines; -1 = all round
  front, back  colour codes of the two beams (COLOURS; 0 = dark)
  extra   per kind: the sequence number of a flasher (0 = outermost), the side (0 / 1) of a guard light pair, the setting angle (deg) of a PAPI unit, else 0
"""
import json
import math
import os
import sys

from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.prepared import prep

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
ROOT = os.path.abspath(ARGS[0] if ARGS else os.path.join(HERE, '..', '..'))
COLOURS = {'white': 1, 'yellow': 2, 'red': 3, 'green': 4, 'blue': 5}
W, Y, R, G, B = 1, 2, 3, 4, 5
P = lambda v, src: [v, src]  # noqa: E731

RULES = {
    'als': {
        'type': P('PALS CAT I with sequenced flashers at all four ends; 900 m (18R: 840 m)', 'AIP (mirror) AD 2.14'),
        'pitch_m': P(30, 'MH 7.2.2'), 'crossbar_at_m': P(300, 'MH 7.2.2'), 'crossbar_len_m': P(30, 'MH 7.2.2'),
        'pattern': P('B: barrettes', 'MH 7.2.2 (pattern B = barrettes with flashers); inf: the AIP does not print the pattern'),
        'barrette_len_m': P(4, 'MH 7.2.2 (at least 4 m)'), 'barrette_lamps': P(5, 'inf'), 'crossbar_lamp_pitch_m': P(2.5, 'inf'),
        'flash_per_s': P(2, 'MH 7.2.2 (two a second, starting at the outer end)'), 'flash_from_m': P(300, 'inf: one flasher at every barrette from the crossbar outwards'),
        'height_m': P([0.6, 300, 150], 'inf: 0.6 m above the ground up to 300 m from the threshold, then 1 m higher every 150 m; inset on pavement'),
        'over_road': P({'rise': 66, 'clear_m': 5.6, 'leg_off_m': 2.5, 'depth_m': 1.5}, 'inf: where rows fall on a street of the map (780 and 810 m before 36R: Huqingping Highway) the rows from 300 m on climb 1 in 66 and those two stand on a steel frame across it, legs beside the street, its underside 5.6 m or more above the road'),
    },
    # not a lamp, but it stands among them and decides how high they are
    'screen': {'ends': P(['36L', '18R'], 'AIP (mirror) AD 2.20 2.3.3: visual screens beyond both ends of 18R/36L, so that a pilot on the runway sees at once that an aircraft on the taxiway round its end is behind it'), 'from_end_m': P(388, 'AIP (mirror) AD 2.20 2.3.3'),
               'len_m': P(220, 'measured on photograph 22 of docs/phase1/photos_credits.md (2026-05) through 14 points of the map: 213 m south, 247 m north, +-20; it puts the screens 362 and 376-404 m beyond the ends'),
               'h_m': P(6.0, 'inf: photograph 22 (4 to 8 m); the lamps of the approach climb 1 in 66 over it'), 'stripe_m': P(6.0, 'photograph 22: slanting red and white stripes, about 40 pairs on 247 m; the back is plain with posts')},
    'thr': {'pitch_m': P(3, 'MH 7.4.2 (at most 3 m, CAT I)'), 'inset': P(True, 'MH 7.4.2 (displaced threshold)'), 'colour': P('green, one direction', 'MH 7.4.2; AIP (mirror) AD 2.14')},
    'wbar': {'lamps': P(5, 'MH 7.4.3 (at least 5)'), 'len_m': P(10, 'MH 7.4.3 (at least 10 m)'), 'present': P(True, 'AIP (mirror) AD 2.14')},
    'redl': {'pitch_m': P(60, 'MH 7.4.1 (at most 60 m); AIP (mirror) AD 2.14: 60 m'), 'yellow_last_m': P(600, 'MH 7.4.1'), 'red_before_dthr': P(True, 'MH 7.4.1'),
             'outside_edge_m': P(1.5, 'inf'), 'height_m': P(0.35, 'inf; inset where taxiway pavement joins')},
    'rend': {'lamps': P({'45': 8, '60': 10}, 'MH 7.4.4 (at least 6); count inf'), 'place': P('at the end of TORA', 'inf: end_displaced_m of the AIP (mirror) facts')},
    'rcll': {'pitch_m': P(30, 'AIP (mirror) AD 2.14'), 'coding': P('white; red and white in turn 900-300 m before the end; red over the last 300 m', 'MH 7.4.5'),
             'offset_m': P(0.6, 'inf: clear of the centreline paint')},
    'swyl': {'length_m': P(150, 'AIP (mirror) AD 2.14 (18R/36L, both ends)'), 'end_lamps': P(8, 'inf')},
    'papi': {'units': P(4, 'MH 7.3'), 'slope_deg': P(3.0, 'AIP (mirror) AD 2.14; MH 7.3'), 'set_deg': P([3.5, 3.1667, 2.8333, 2.5], 'inf: 20 minutes of arc between units, the unit nearest the runway highest'),
             'pitch_m': P(9, 'inf'), 'height_m': P(0.9, 'inf'), 'place': P('aip_facts.papi: side and distance inside the displaced threshold', 'AIP (mirror) AD 2.14; 15 m from the runway edge inf')},
    'tcl': {'present': P(True, 'inf: not in the notes of the AIP (mirror)'), 'pitch_m': P({'straight': 30, 'r900': 15, 'r400': 7.5}, 'MH 7.5.1 (30 m; in curves 7.5 / 15 / 30 m by radius); the radii 400 / 900 m inf'),
            'colour': P('green; green and yellow in turn between the runway centreline and the holding position', 'MH 7.5.1; the holding position as the edge of the ILS area: inf'), 'offset_m': P(0.3, 'inf: beside the paint')},
    'tedge': {'present': P(True, 'inf'), 'pitch_m': P(60, 'MH 7.5.2 (at most 60 m, all round blue)'), 'turn_deg': P(18, 'inf: in curves a lamp at least every 18 deg'), 'outside_edge_m': P(1.5, 'inf'), 'height_m': P(0.35, 'inf')},
    'stop': {'pitch_m': P(3, 'MH 7.5.5 (at most 3 m)'), 'before_hold_m': P(0.3, 'inf'), 'where': P('every runway-holding position; on rapid exits always lit', 'AIP (mirror) AD 2.9: stop bars on rapid exits; at the other positions inf'),
             'lead_m': P(90, 'MH 7.5.5: the centreline lamps of the next 90 m switch with the bar')},
    'rgl': {'config': P('A: a pair of yellow lamps on each side, lit in turn', 'MH 7.5.3; AIP (mirror) AD 2.9: type A'), 'per_min': P(48, 'MH 7.5.3 (30-60 a minute); the value inf'), 'outside_edge_m': P(3.5, 'inf'), 'height_m': P(1.0, 'inf')},
    'rel': {'where': P({'18L/36R': ['H1', 'T1', 'H4', 'H7', 'T6'], '18R/36L': ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'H7']}, 'AIP (mirror) AD 2.20'), 'offset_m': P(0.6, 'MH 7.6.9'), 'lamps': P(7, 'MH 7.6.9 (at least 5, 3.8-15.2 m apart)')},
    'thl': {'where': P('all four ends', 'AIP (mirror) AD 2.20'), 'first_m': P(115, 'MH 7.6.9'), 'pitch_m': P(30, 'MH 7.6.9'), 'len_m': P(450, 'MH 7.6.9 (at least 450 m)'), 'pair_half_m': P(1.8, 'MH 7.6.9 (either side of the centreline lamps)')},
}
# photometry of the kinds [all inf]: cd = main beam at full intensity in white (coloured filters: `colour_cd` factor), half = half widths of the main beam (deg, azimuth and
# elevation), toe = elevation of the beam axis (deg), all = cd shown in every direction, lens = lens diameter (m), step = stage at night (fraction of full intensity);
# sfl: the light of one flash (about 20,000 cd effective, Blondel-Rey) spread over a film frame, so a frame that catches it shows it as a camera would
KINDS = {
    'als':   dict(cd=20000, half=[10, 5.5], toe=5.5, all=60, lens=0.16, step=0.04),
    'sfl':   dict(cd=120000, half=[15, 8], toe=5.5, all=400, lens=0.22, step=0.06),
    'thr':   dict(cd=25000, half=[5.5, 4.5], toe=4.5, all=0, lens=0.16, step=0.05),
    'wbar':  dict(cd=25000, half=[7, 5], toe=4.5, all=120, lens=0.16, step=0.05),
    'redl':  dict(cd=10000, half=[6.5, 3.5], toe=3.5, all=240, lens=0.14, step=0.04),
    'rend':  dict(cd=16000, half=[7, 3], toe=2.5, all=0, lens=0.16, step=0.04),
    'rcll':  dict(cd=5000, half=[5, 3.5], toe=3.5, all=0, lens=0.10, step=0.05),
    'papi':  dict(cd=15000, half=[8, 5], toe=4.0, all=0, lens=0.20, step=0.10),
    'tcl':   dict(cd=200, half=[16, 9], toe=5.0, all=0, lens=0.08, step=0.15),
    'tclc':  dict(cd=100, half=[40, 9], toe=5.0, all=0, lens=0.08, step=0.25),
    'tedge': dict(cd=7, half=[180, 40], toe=8.0, all=3, lens=0.12, step=1.0),
    'stop':  dict(cd=600, half=[26, 9], toe=4.0, all=0, lens=0.10, step=0.25),
    'rgl':   dict(cd=5000, half=[10, 6], toe=5.0, all=30, lens=0.20, step=0.06),
    'rel':   dict(cd=2500, half=[26, 9], toe=4.0, all=0, lens=0.10, step=0.08),
    'thl':   dict(cd=5000, half=[7, 5], toe=3.0, all=0, lens=0.10, step=0.05),
}
COLOUR_CD = {'white': 1.0, 'yellow': 0.4, 'red': 0.15, 'green': 0.4, 'blue': 1.0}   # [inf] a filter passes a part; blue is given directly


def hdg(dx, dz):
    return round(math.degrees(math.atan2(dx, -dz)) % 360, 2)


def load(name):
    with open(os.path.join(ROOT, 'data', name + '.json'), encoding='utf-8') as f:
        return json.load(f)


class End:
    """One runway direction: d = metres from its physical start along the direction of movement, r = metres to the right of it."""
    def __init__(self, rw, i):
        E = rw['ends']; self.id = E[i]['id']; self.other = E[1 - i]['id']; self.rw = rw['id']; a, b = E[i]['end']['xz'], E[1 - i]['end']['xz']
        self.len = math.hypot(b[0] - a[0], b[1] - a[1]); self.a = a; self.f = ((b[0] - a[0]) / self.len, (b[1] - a[1]) / self.len)
        F = rw['aip_facts']; A = F['ends'][self.id]; self.width = F['width_m']; self.dthr = A['thr_displaced_m']; self.tora_end = self.len - A['end_displaced_m']
        self.papi = A['papi']; self.als = A['approach_lights']['length_m']; self.stopway = round(A['declared_m']['ASDA'] - A['declared_m']['TORA']); self.pad = F['blast_pad_m'][0]
        self.back = hdg(-self.f[0], -self.f[1])   # towards a pilot who comes along this direction

    def p(self, d, r=0.0):
        return (self.a[0] + self.f[0] * d - self.f[1] * r, self.a[1] + self.f[1] * d + self.f[0] * r)


def main():
    air, tg = load('sha_airport'), load('sha_taxigraph'); sets = []; groups = []; masts = {}; screens = []
    twy = unary_union([Polygon(q['ring'], q.get('holes') or []).buffer(0) for q in air['surfaces']['taxiway']]); twyP = prep(twy.buffer(2.0))
    rwys = [Polygon(q['ring']) for q in air['surfaces']['runway']]; rwyU = unary_union(rwys); aprons = unary_union([Polygon(a['ring'], a.get('holes') or []).buffer(0) for a in air['aprons']])
    # the streets of the map as wide as js/world/ground.js draws them (roadWidth: lanes x 3.5 m, else by class), without tunnels
    RW = {'motorway': 24, 'trunk': 21, 'primary': 17, 'secondary': 13, 'tertiary': 9, 'motorway_link': 8, 'trunk_link': 8}
    rwidth = lambda r: max(6, int(r['lanes']) * 3.5 + (3 if r['class'] in ('motorway', 'trunk') else 1)) if str(r.get('lanes') or '').isdigit() else RW.get(r['class'], 7)  # noqa: E731
    streets = unary_union([LineString(l).buffer(rwidth(r) / 2, cap_style=2) for r in air['context']['roads'] if (r.get('tunnel') or 'no') == 'no' and int(r.get('layer') or 0) >= 0 for l in r['lines'] if len(l) > 1])

    def group(gid):
        if gid not in groups: groups.append(gid)
        return gid

    def add(sid, kind, grp, rows, refs, nd=2, note=None):
        d = []
        for q in rows:
            x, z, h, hd, cf, cb = q[:6]; ex = q[6] if len(q) > 6 else 0
            d += [round(x, nd), round(z, nd), round(h, 2), round(hd, 1) if hd >= 0 else -1, cf, cb, round(ex, 4)]
        if rows: sets.append({'id': sid, 'kind': kind, 'group': group(grp), 'n': len(rows), 'src': 'inf', 'refs': refs, **({'note': note} if note else {}), 'd': [int(v) if float(v).is_integer() else v for v in d]})

    v = lambda a, b: RULES[a][b][0]  # noqa: E731
    ends = {}
    for rw in air['runways']:
        E = [End(rw, 0), End(rw, 1)]; tag = rw['id']
        for e in E: ends[e.id] = e
        # edge lamps: one row of lamps, two beams; colour of the beam towards a pilot of direction e at distance d
        def edge_col(e, d):
            if d < e.dthr - 0.5: return R                                  # before the displaced threshold, seen on approach (MH 7.4.1)
            if d > e.tora_end + 0.5: return R if e.stopway > 0 else 0      # stopway red (AIP (mirror)); beyond a run end without stopway: dark
            return Y if d > e.tora_end - v('redl', 'yellow_last_m') + 0.5 else W
        e, o = E; n = math.ceil(e.len / v('redl', 'pitch_m')); rows = []
        for sd in (-1, 1):
            for k in range(n + 1):
                d = min(max(e.len * k / n, 1.0), e.len - 1.0); x, z = e.p(d, sd * (e.width / 2 + v('redl', 'outside_edge_m')))
                rows.append((x, z, 0 if twyP.contains(Point(x, z)) else v('redl', 'height_m'), e.back, edge_col(e, d), edge_col(o, e.len - d)))
        add('redl:' + tag, 'redl', 'rwy:' + tag, rows, ['MH 7.4.1', 'AIP (mirror) AD 2.14'])
        # centreline
        def cl_col(e, d, k):
            if d < e.dthr - 0.5 or d > e.tora_end + 0.5: return 0
            q = e.tora_end - d; return R if q <= 300.5 else (R if k % 2 else W) if q <= 900.5 else W
        rows = []; k0 = math.ceil((e.len - o.tora_end) / 30)
        for k in range(k0, int(e.tora_end // 30) + 1):
            d = 30.0 * k; x, z = e.p(d, v('rcll', 'offset_m') * (-1 if e.id.startswith('18') else 1)); cf, cb = cl_col(e, d, k), cl_col(o, e.len - d, k)
            if cf or cb: rows.append((x, z, 0, e.back, cf, cb))
        add('rcll:' + tag, 'rcll', 'rwy:' + tag, rows, ['MH 7.4.5', 'AIP (mirror) AD 2.14'])
        for e in E:
            half = e.width / 2 + v('redl', 'outside_edge_m')
            # threshold and wing bars (green, towards the approach)
            n = math.ceil(2 * half / v('thr', 'pitch_m') - 1e-6); add('thr:' + e.id, 'thr', 'end:' + e.id, [(*e.p(e.dthr, -half + 2 * half * k / n), 0, e.back, G, 0) for k in range(1, n)], ['MH 7.4.2', 'AIP (mirror) AD 2.14'])
            m = v('wbar', 'lamps'); add('wbar:' + e.id, 'wbar', 'end:' + e.id, [(*e.p(e.dthr, sd * (half + v('wbar', 'len_m') * k / (m - 1))), 0.35, e.back, G, 0) for sd in (-1, 1) for k in range(m)], ['MH 7.4.3', 'AIP (mirror) AD 2.14'])
            # runway end (red, towards the runway)
            m = v('rend', 'lamps')[str(e.width)]; add('rend:' + e.id, 'rend', 'end:' + e.id, [(*e.p(e.tora_end - 1.0, (k - (m - 1) / 2) * (e.width - 3) / (m - 1)), 0, e.back, R, 0) for k in range(m)], ['MH 7.4.4', 'AIP (mirror) AD 2.14'],
                note='at the end of the take-off run of direction ' + e.id)
            if e.stopway > 0:
                m = v('swyl', 'end_lamps'); add('swyl:' + e.id, 'rend', 'end:' + e.id, [(*e.p(e.len - 0.6, (k - (m - 1) / 2) * (e.width - 3) / (m - 1)), 0, e.back, R, 0) for k in range(m)], ['AIP (mirror) AD 2.14'], note='far end of the stopway')
            # approach lights
            rin, rout, fl, M = [], [], [], []; pav = prep(unary_union([rwyU.buffer(8), twy.buffer(8)])); n = int(e.als // v('als', 'pitch_m')); h0, h1, h2 = v('als', 'height_m'); nb = v('als', 'barrette_lamps'); bl = v('als', 'barrette_len_m')
            nf = sum(1 for k in range(1, n + 1) if 30 * k >= v('als', 'flash_from_m'))
            # rows that would stand on a street: a frame across it carries them, and the whole outer part climbs to that height
            OR = v('als', 'over_road'); on = [k for k in range(1, n + 1) if e.dthr - 30.0 * k < -e.pad - 1 and streets.intersects(LineString([e.p(e.dthr - 30.0 * k, -bl / 2), e.p(e.dthr - 30.0 * k, bl / 2)]).buffer(0.8))]; frame = None
            if on:
                d0, d1 = e.dthr - 30.0 * on[0], e.dthr - 30.0 * on[-1]
                while streets.distance(Point(e.p(d0))) < OR['leg_off_m']: d0 += 0.5
                while streets.distance(Point(e.p(d1))) < OR['leg_off_m']: d1 -= 0.5
                h1r = h0 + (30.0 * on[0] - h1) / OR['rise']; frame = [[round(c, 2) for c in e.p(d0)], [round(c, 2) for c in e.p(d1)], round(max(OR['clear_m'], h1r - 0.35 - OR['depth_m']), 2), round(h1r - 0.35, 2)]; assert frame[2] >= OR['clear_m'], frame
            for k in range(1, n + 1):
                q = 30.0 * k; d = e.dthr - q; x, z = e.p(d); inset = d > -e.pad - 1 or pav.contains(Point(x, z)); h = 0 if inset else h0 + max(0.0, q - h1) / (OR['rise'] if on or e.id in v('screen', 'ends') else h2)
                offs = [(j - (nb - 1) / 2) * bl / (nb - 1) for j in range(nb)]
                if abs(q - v('als', 'crossbar_at_m')) < 1:
                    r = v('als', 'crossbar_len_m') / 2; pt = v('als', 'crossbar_lamp_pitch_m')
                    while r > bl / 2 + 1: offs += [-r, r]; r -= pt
                (rin if d > 0 else rout).extend((*e.p(d, r), h, e.back, W, 0) for r in sorted(offs))
                if q >= v('als', 'flash_from_m'): fl.append((*e.p(d - 0.6), h, e.back, W, 0, n - k))
                if not inset: M.append([round(x, 2), round(z, 2), round(h, 2), max(offs)] + ([1] if k in on else []))
            if e.id in v('screen', 'ends'):
                d = -v('screen', 'from_end_m'); r = v('screen', 'len_m') / 2; screens.append({'end': e.id, 'a': [round(c, 2) for c in e.p(d, -r)], 'b': [round(c, 2) for c in e.p(d, r)], 'h': v('screen', 'h_m'), 'stripe': v('screen', 'stripe_m'), 'src': 'inf'})
                assert all(q[2] > v('screen', 'h_m') + 0.2 for q in M if abs(math.hypot(q[0] - e.p(d)[0], q[1] - e.p(d)[1])) < 8), 'a row of lamps behind the screen'
            add('als:' + e.id, 'als', 'als:' + e.id, rout, ['MH 7.2.2', 'AIP (mirror) AD 2.14']); add('alsin:' + e.id, 'als', 'alsin:' + e.id, rin, ['MH 7.2.2', 'MH 7.4.5', 'AIP (mirror) AD 2.14'], note='in the displaced portion of the runway: they also guide a take-off that starts there')
            add('sfl:' + e.id, 'sfl', 'sfl:' + e.id, fl, ['MH 7.2.2', 'AIP (mirror) AD 2.14'], note='extra = place in the sequence, 0 = outermost of %d' % nf); masts[e.id] = {'hdg': e.back, 'rows': M, **({'frame': frame} if frame else {})}
            # PAPI: nearest unit 15 m from the runway edge
            sd = -1 if e.papi['side'] == 'left' else 1; S = v('papi', 'set_deg')
            add('papi:' + e.id, 'papi', 'papi:' + e.id, [(*e.p(e.dthr + e.papi['inward_of_dthr_m'], sd * (e.width / 2 + 15 + 9 * k)), v('papi', 'height_m'), e.back, W, 0, S[k]) for k in range(4)], ['MH 7.3', 'AIP (mirror) AD 2.14'], note='extra = setting angle (deg): white above, red below')
            # take-off hold lights (RWSL)
            rows = []; q = v('thl', 'first_m')
            while q <= v('thl', 'first_m') + v('thl', 'len_m') + 0.1:
                rows += [(*e.p(q, sd * v('thl', 'pair_half_m')), 0, e.back, R, 0) for sd in (-1, 1)]; q += v('thl', 'pitch_m')
            add('thl:' + e.id, 'thl', 'thl:' + e.id, rows, ['MH 7.6.9', 'AIP (mirror) AD 2.20'])

    # ------------------------------------------------------------------------------------------------ taxiways
    lines = [t for t in air['taxiways'] + air['taxilanes'] if t['status'] == 'open' and len(t['pts']) >= 2 and LineString(t['pts']).length > 1]
    # main lines first (named, long): a lamp of a joining curve is left out where a lamp already stands
    lines.sort(key=lambda t: (t['ref'] is None, -LineString(t['pts']).length, t['id'])); geom = {t['id']: LineString(t['pts']) for t in lines}
    use = {}
    for k in tg['links']:
        if k['kind'] in ('taxiway', 'taxilane'): use.setdefault(k['evidence'].get('osm_way') if isinstance(k.get('evidence'), dict) else None, set()).add(k['use'])
    cls = []
    for rw in air['runways']:
        e = ends[rw['ends'][0]['id']]; cls.append((rw['id'], e, LineString([e.p(0), e.p(e.len)])))

    def near_cl(p):
        """(runway id, distance from its centreline) of the nearer runway for a point beside it, else (None, inf)"""
        best = (None, 1e9)
        for rid, e, _ in cls:
            dx, dz = p[0] - e.a[0], p[1] - e.a[1]; s = dx * e.f[0] + dz * e.f[1]; t = abs(-dx * e.f[1] + dz * e.f[0])
            if -30 < s < e.len + 30 and t < best[1]: best = (rid, t)
        return best

    # runway-holding positions: those within 120 m of a runway centreline (js/live/caac_markings.js runwayHoldMaxFromCL, the same rule as the paint)
    holds = [dict(x=h['x'], z=h['z'], rwy=h['runway'], ref=h['twy_ref'], way=h['on_way'], src='obs') for h in air['holds'] if abs(h['cl_dist_m']) <= 120] + [dict(x=h['x'], z=h['z'], rwy=h['runway'], ref=h['taxiway'], way='osm:way/%s' % h['osm_way'], src='inf') for h in tg['hold_inf']]
    H = []
    for h in holds:
        if any(math.hypot(h['x'] - q['x'], h['z'] - q['z']) < 15 for q in H): continue
        L = geom.get(h['way']); p = Point(h['x'], h['z'])
        if L is None or L.distance(p) > 8: L = min(geom.values(), key=lambda g: g.distance(p))
        s = L.project(p); a, b = L.interpolate(max(0, s - 4)), L.interpolate(min(L.length, s + 4)); n = math.hypot(b.x - a.x, b.y - a.y); u = ((b.x - a.x) / n, (b.y - a.y) / n)
        if near_cl((h['x'] + 5 * u[0], h['z'] + 5 * u[1]))[1] > near_cl((h['x'] - 5 * u[0], h['z'] - 5 * u[1]))[1]: u = (-u[0], -u[1])
        h.update(line=L, u=u, exit_only=use.get(int(h['way'].split('/')[1])) == {'arrival'}); H.append(h)   # u: towards the runway
    H.sort(key=lambda h: (h['rwy'], h['z'], h['x'])); hold_rows = []
    lead = []                                                             # (line, s0, s1, group): the centreline lamps that switch with a bar
    for i, h in enumerate(H):
        u = h['u']; r = (-u[1], u[0]); gid = 'stop:%d' % i; ext = []
        for sd in (-1, 1):                                                # half width of the pavement along the bar
            k = 0.0
            while k < 22 and twy.contains(Point(h['x'] + sd * r[0] * (k + 0.5), h['z'] + sd * r[1] * (k + 0.5))): k += 0.5
            ext.append(min(max(k, 11.5), 16.0))
        n = math.ceil((ext[0] + ext[1] - 1) / v('stop', 'pitch_m')); back = hdg(-u[0], -u[1]); off = 1.05 + v('stop', 'before_hold_m')
        rows = [(h['x'] - off * u[0] + r[0] * t, h['z'] - off * u[1] + r[1] * t, 0, back, R, 0) for t in (-ext[0] + 0.5 + (ext[0] + ext[1] - 1) * k / n for k in range(n + 1))]
        add(gid, 'stop', gid, rows, ['MH 7.5.5', 'AIP (mirror) AD 2.9'] if h['exit_only'] else ['MH 7.5.5'])
        rows = [(h['x'] - 1.0 * u[0] + r[0] * (sd * (ext[(sd + 1) // 2] + v('rgl', 'outside_edge_m')) + q), h['z'] - 1.0 * u[1] + r[1] * (sd * (ext[(sd + 1) // 2] + v('rgl', 'outside_edge_m')) + q), v('rgl', 'height_m'), back, Y, 0, 0 if q < 0 else 1) for sd in (-1, 1) for q in (-0.22, 0.22)]
        add('rgl:%d' % i, 'rgl', 'rgl', rows, ['MH 7.5.3', 'AIP (mirror) AD 2.9'])
        L = h['line']; s = L.project(Point(h['x'], h['z'])); fw = L.interpolate(min(L.length, s + 4)); fwd = near_cl((fw.x, fw.y))[1] < near_cl((h['x'], h['z']))[1]
        if not h['exit_only']: lead.append((L, s if fwd else s - v('stop', 'lead_m'), s + v('stop', 'lead_m') if fwd else s, 'lead:%d' % i))
        rel = h['ref'] in v('rel', 'where')[h['rwy']] and not h['exit_only']
        if rel:
            n = v('rel', 'lamps'); rows = []; hw = 22.5 if h['rwy'] == '18L/36R' else 30.0; dc = near_cl((h['x'], h['z']))[1]; run = dc - hw + 0.6
            for k in range(n):
                q = s + (1 if fwd else -1) * (-0.6 + run * k / (n - 1)); a, b = L.interpolate(max(0, q - 1)), L.interpolate(min(L.length, q + 1)); c = L.interpolate(min(max(q, 0), L.length)); m = math.hypot(b.x - a.x, b.y - a.y) or 1
                t = ((b.x - a.x) / m, (b.y - a.y) / m); t = t if fwd else (-t[0], -t[1]); rows.append((c.x - t[1] * v('rel', 'offset_m'), c.y + t[0] * v('rel', 'offset_m'), 0, hdg(-t[0], -t[1]), R, 0))
            add('rel:%d' % i, 'rel', 'rel:%d' % i, rows, ['MH 7.6.9', 'AIP (mirror) AD 2.20'])
        hold_rows.append({'x': h['x'], 'z': h['z'], 'hdg': hdg(*u), 'half': [ext[0], ext[1]], 'runway': h['rwy'], 'taxiway': h['ref'], 'exit_only': h['exit_only'], 'rel': rel, 'src': h['src']})

    # centreline lamps
    cell = {}; CL = {}
    def free(x, z, r):
        ix, iz = int(x // 8), int(z // 8)
        return all(math.hypot(x - q[0], z - q[1]) >= r for i in range(ix - 1, ix + 2) for j in range(iz - 1, iz + 2) for q in cell.get((i, j), ()))
    def radius(L, s):
        a, b, c = L.interpolate(max(0, s - 12)), L.interpolate(s), L.interpolate(min(L.length, s + 12)); t = math.atan2(c.y - b.y, c.x - b.x) - math.atan2(b.y - a.y, b.x - a.x)
        t = abs((t + math.pi) % (2 * math.pi) - math.pi); d = (min(L.length, s + 12) - max(0, s - 12)) / 2; return d / t if t > 1e-4 else 1e9
    PT = v('tcl', 'pitch_m'); order = 0
    for t in lines:
        L = geom[t['id']]; s = 3.0 if L.length < 40 else 7.5; last = None
        while s < L.length - 1:
            rad = min(radius(L, s), radius(L, min(L.length, s + 8))); step = PT['r400'] if rad < 400 else PT['r900'] if rad < 900 else PT['straight']
            c, a, b = L.interpolate(s), L.interpolate(max(0, s - 1.5)), L.interpolate(min(L.length, s + 1.5)); m = math.hypot(b.x - a.x, b.y - a.y) or 1; f = ((b.x - a.x) / m, (b.y - a.y) / m)
            x, z = c.x - f[1] * v('tcl', 'offset_m'), c.y + f[0] * v('tcl', 'offset_m'); rid, dcl = near_cl((c.x, c.y))
            if free(x, z, 5.5 if step < 8 else 7) and dcl > 1.5:
                g = next((q[3] for q in lead if q[0] is L and q[1] <= s <= q[2]), 'twy'); col = Y if (dcl <= 90 and order % 2) else G; order += 1; kind = 'tclc' if step < 30 else 'tcl'
                CL.setdefault((kind, g), []).append((x, z, 0, hdg(*f), col, col)); cell.setdefault((int(x // 8), int(z // 8)), []).append((x, z))
            s += step
    for (kind, g), rows in sorted(CL.items()): add('%s:%s' % (kind, g), kind, g, rows, ['MH 7.5.1'] + (['MH 7.5.5'] if g != 'twy' else []), nd=1)

    # edge lamps: along the outline of the taxiway pavement where it borders grass or shoulder
    rows = []; block = prep(unary_union([rwyU.buffer(6), aprons.buffer(3), twy.buffer(0.6)] + [geom[t['id']].buffer(9) for t in air['taxilanes'] if t['id'] in geom])); ecell = []
    for poly in (twy.geoms if hasattr(twy, 'geoms') else [twy]):
        for ring in [poly.exterior, *poly.interiors]:
            L = LineString(ring.coords)
            if L.length < 20: continue
            s, lastS, lastH = 0.0, None, None
            while s < L.length:
                a, b = L.interpolate(max(0, s - 1)), L.interpolate(min(L.length, s + 1)); m = math.hypot(b.x - a.x, b.y - a.y) or 1; f = ((b.x - a.x) / m, (b.y - a.y) / m); hd = math.degrees(math.atan2(f[1], f[0]))
                turn = abs((hd - lastH + 180) % 360 - 180) if lastH is not None else 999
                if lastS is None or s - lastS >= v('tedge', 'pitch_m') or (turn >= v('tedge', 'turn_deg') and s - lastS >= 7):
                    c = L.interpolate(s)
                    for sd in (1, -1):
                        x, z = c.x - sd * f[1] * v('tedge', 'outside_edge_m'), c.y + sd * f[0] * v('tedge', 'outside_edge_m')
                        if not twy.contains(Point(x, z)): break
                    if not block.contains(Point(x, z)) and all(math.hypot(x - q[0], z - q[1]) > 6 for q in ecell): rows.append((x, z, v('tedge', 'height_m'), -1, B, B)); ecell.append((x, z)); lastS, lastH = s, hd
                    elif lastS is None or s - lastS >= v('tedge', 'pitch_m'): lastS, lastH = None, None
                s += 2.0
    add('tedge', 'tedge', 'tedge', rows, ['MH 7.5.2'], nd=1)

    total = sum(s['n'] for s in sets); by = {}
    for s in sets: by[s['kind']] = by.get(s['kind'], 0) + s['n']
    out = {
        'what': 'Airfield lights of Shanghai Hongqiao (ZSSS) for SHA Live 3D: approach, threshold, runway, PAPI, taxiway, stop bar, guard and runway status lamps. Which systems exist: AIP (mirror) as noted in docs/phase0/aip.md; dimensions: CAAC MH 5001-2021 ch. 7 as noted in docs/phase1/standards_refs.md s.1.6; every place, intensity and state is inferred (inf)',
        'licence': air['licence'], 'attribution': air['attribution'], 'generator': 'tools/airport/build_lights.py (deterministic; python3 -I tools/airport/build_lights.py)', 'frame': 'ltp-wgs84-zsss',
        'src_legend': {'inf': 'inferred: placed by a stated rule on the airport geometry', 'MH n': 'CAAC MH 5001-2021 clause n', 'AIP (mirror)': 'short fact from an unofficial copy of AIP China AD 2 ZSSS, EFF 2026-07-08'},
        'row': ['x', 'z', 'h', 'hdg', 'front', 'back', 'extra'], 'colours': COLOURS, 'colour_cd': COLOUR_CD, 'rules': RULES, 'kinds': KINDS, 'groups': groups, 'holds': hold_rows, 'masts': masts, 'screens': screens,
        'counts': {'lamps': total, 'by_kind': by, 'holds': len(H), 'groups': len(groups)}, 'sets': sets,
    }
    head = json.dumps({k: q for k, q in out.items() if k != 'sets'}, ensure_ascii=False, indent=1); body = ',\n  '.join(json.dumps(s, ensure_ascii=False, separators=(',', ':')) for s in sets)
    text = head[:-2] + ',\n "sets": [\n  ' + body + '\n ]\n}\n'; js = ('// generated by tools/airport/build_lights.py - do not edit; licence and sources inside (ODbL 1.0, (c) OpenStreetMap contributors)\nwindow.SHA_AIRFIELD_LIGHTS = '
        + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
    src = json.dumps({
        'what': 'sources of data/sha_airfield_lights.json / .js (airfield lights)', 'generator': 'tools/airport/build_lights.py',
        'inputs': {
            'airport': {'file': 'data/sha_airport.json', 'what': 'runway ends, displaced thresholds, widths, taxiway lines and outlines, OSM holding positions; aip_facts (PAPI side and distance, approach light lengths, declared distances)', 'licence': 'ODbL 1.0; aip_facts not covered'},
            'taxigraph': {'file': 'data/sha_taxigraph.json', 'what': 'inferred runway-holding positions (90 m), use of the links (exit only)', 'licence': 'ODbL 1.0'},
            'mh5001': {'what': 'CAAC MH 5001-2021 ch. 7: short numeric rules with clause numbers, read from the notes of docs/phase1/standards_refs.md s.1.6 (the text itself was not opened again for this package)', 'redistributed': False},
            'aip_mirror': {'what': 'which light systems exist: docs/phase0/aip.md rows 24 and 26 (AD 2.9, AD 2.14, AD 2.20 2.8), label "AIP (mirror)"', 'redistributed': 'short facts only (owner decision OD3)'},
            'annex14': {'what': 'order of magnitude of intensities and beam widths, ICAO Annex 14 Vol I appendix 2, from memory: not checked, tagged inf', 'redistributed': False}},
        'not_known': ['positions of the real lamps', 'the approach light pattern (barrettes or single lamps)', 'whether taxiway centreline and edge lamps exist, and where', 'stop bars at the holding positions other than the rapid exits', 'intensity stages in use']}, ensure_ascii=False, indent=1) + '\n'
    files = {'data/sha_airfield_lights.json': text, 'data/sha_airfield_lights.js': js, 'data/SOURCES_lights.json': src}; bad = []
    for f, s in files.items():
        q = os.path.join(ROOT, f)
        if '--check' in sys.argv:
            if not os.path.exists(q) or open(q, encoding='utf-8').read() != s: bad.append(f)
        else:
            with open(q, 'w', encoding='utf-8', newline='\n') as fh: fh.write(s)
    json.loads(text); print('lamps', total, by, 'groups', len(groups), 'holds', len(H), 'exit only', sum(h['exit_only'] for h in H), 'rel', sum(q['rel'] for q in hold_rows), '| js', round(len(js) / 1024), 'KB'); print('STALE: ' + ', '.join(bad) if bad else 'check ok' if '--check' in sys.argv else 'written')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
