#!/usr/bin/env python3
"""Road traffic: lanes, routes and a repeating timetable of vehicles -> data/terrain/traffic.bin (read by js/anim/roadtraffic.js).

Roads: US-101, I-380, I-280, CA-92 with the San Mateo-Hayward Bridge, their ramps (the strips of data/terrain/roads.bin, OpenStreetMap lanes), and at the
airport the departures roads and the interchange decks (data/buildings3d/roadways.glb, same OpenStreetMap ways).

No car can meet another because all of them keep to one timetable. A lane is a row of slots, HEAD s apart, that move along it; at most one vehicle has
a slot. Vehicle in slot m passes node p of the lane at m * HEAD + T(p) + its own small offset. All lanes have the same HEAD, and the speed on every ramp is
trimmed (< HEAD / 2 on its whole length) so that its slots arrive between those of the lane it joins: a vehicle joins only where the slot is free. The
timetable repeats after SLOTS * HEAD s. The place of every vehicle is thus a function of the time alone. At the end every pair of vehicles is tested as
boxes over the whole period; one of a pair that touches is taken out.

Numbers: Caltrans Traffic Census 2023 (AADT, truck AADT). Sunday early afternoon = SUNDAY of the AADT in one hour, both ways [inferred]; speeds, the
share that takes each ramp, vehicle types and colours are inferred.
    python3 tools/terrain/build_traffic.py        (about a minute; needs only files of the repository)"""
import sys, time
from build_roads import *   # noqa: F403
from scipy.ndimage import median_filter

HEAD, SLOTS, JIT = 2.0, 512, 0.55; OUTF = os.path.join(OUT, 'traffic.bin'); SUNDAY = 0.060; RAMP = 480; APT = 470; RND = np.random.default_rng(20261108); LW = 3.66
# (APT: vehicles per hour and lane where the airport's roads begin: the ramps from the airport to US-101 and I-380 carry some 47,000 vehicles a day (Caltrans ramp volumes 2023: 21,100 + 16,300 + 9,500), 6 % of that in the hour, on six lanes of the terminal loop)
# vehicle types: length, width, height (m)
TYPES = [('sedan', 4.85, 1.85, 1.45), ('suv', 4.75, 1.92, 1.72), ('pickup', 5.75, 2.00, 1.88), ('van', 5.95, 2.05, 2.55), ('box', 8.6, 2.45, 3.45), ('semi', 20.2, 2.55, 4.05), ('bus', 12.2, 2.55, 3.35)]
# both-way AADT of 2023 at check points (road, x, z on the axis, AADT, truck share): Caltrans Traffic Census, 2023 volumes and truck AADT
B101, S92, S280, S380 = ('Bayshore',), ('San Mateo', 'CA 92', 'Younger'), ('Serra', 'Foran'), ('Kopp', 'I 380')
COUNTS = [('US-101 Hillsdale Blvd', B101, 8300, 8900, 232000, .034), ('US-101 Third Ave', B101, 5000, 4850, 245000, .044), ('US-101 Broadway', B101, 2600, 3500, 222000, .046), ('US-101 SFO', B101, -2160, -300, 229000, .046), ('US-101 Oyster Point', B101, -1600, -5600, 189000, .044), ('US-101 Sierra Point', B101, -1300, -7600, 182000, .044),
          ('CA-92 San Mateo-Hayward Bridge', S92, 14264, 2140, 104000, .065), ('CA-92 Hayward', S92, 21500, -700, 97000, .065), ('CA-92 Foster City', S92, 8120, 6820, 101000, .063), ('CA-92 US-101 .. SR-82', S92, 6030, 7360, 110000, .027), ('CA-92 Alameda de las Pulgas', S92, 4650, 7950, 60000, .023),
          ('I-280 CA-92', S280, 1700, 10600, 92000, .017), ('I-280 Hayne Rd', S280, -1100, 5970, 100000, .017), ('I-280 San Bruno', S280, -4600, -470, 104000, .017), ('I-280 Westborough', S280, -6120, -2620, 155000, .017), ('I-280 Serramonte', S280, -7960, -5000, 170000, .017), ('I-380', S380, -3290, -1710, 157000, .04)]


def hsh(*a):
    h = 0x9e3779b9
    for v in a: h = (h ^ (int(v) & 0xffffffff)) * 0x85ebca6b & 0xffffffff; h = (h ^ h >> 13) * 0xc2b2ae35 & 0xffffffff; h ^= h >> 16; h = (h + 0x9e3779b9) & 0xffffffff
    return h / 4294967296


# ------------------------------------------------------------------------------------------------ strips and pieces
def load():
    H, S = pack.read(os.path.join(OUT, 'roads.bin')); W = S['ways'].reshape(-1, 9).astype(int); x, z, y = (np.cumsum(S[k].astype(np.int64)) * 0.01 for k in 'xzy'); T = S['tilt'] * 1e-4; sb = S['sb'].reshape(-1, 4); A = []
    for k, w in enumerate(W):
        nm = H['names'][w[7]]; o, n = w[0], w[1]
        if w[3] not in (0, 4, 5) or not w[6] or x[o] < -10900 or 'Cabrillo' in nm or nm == 'CA 1' or n < 2: continue
        A.append({'k': k, 'o': o, 'xz': np.column_stack([x[o:o + n], z[o:o + n]]), 'y': y[o:o + n], 'tl': T[o:o + n], 'lanes': int(w[2]), 'rank': int(w[3]), 'ls': w[4] / 10, 'rs': w[5] / 10, 'lw': LW, 'name': nm, 'half': (w[2] * LW + w[4] / 10 + w[5] / 10) / 2, 'br': (sb[o:o + n, 2] & 1) > 0})
    return H, A, len(x)


def ground_near():
    """the shipped 5 m ring of ground heights"""
    H, S = pack.read(os.path.join(OUT, 'height_hi.bin')); s = next(q for q in H['sections'] if q['name'] in ('r0', 'h0')) if any(q['name'] in ('r0', 'h0') for q in H['sections']) else H['sections'][0]; return H, S, s


def airport(A, n0, log):
    """strips that roads.bin does not have: the decks of roadways.glb and the airport's own main roads. Heights: the deck of the glb; NaN = on the ground"""
    E = {e['id']: e for e in json.load(open(os.path.join(ROOT, 'refs', 'cache', 'osm', 'overpass_landside_at_20260926T030301Z.json')))['elements'] if e['type'] == 'way' and 'highway' in e.get('tags', {})}; IDS = b3d_ways(); mw = {e['id']: e for e in osm('motorways') or []}
    OK = ('motorway', 'motorway_link', 'primary', 'primary_link', 'secondary', 'secondary_link'); W = {}
    for i, e in E.items():
        t = e['tags']; a = way_xz(e)
        if t['highway'] not in OK or t.get('access') == 'private' or not (t.get('oneway') == 'yes' or t['highway'] == 'motorway') or t.get('tunnel', 'no') not in ('no',) or len(a) < 2: continue
        c = a.mean(0)
        if i not in IDS and (t['highway'] == 'motorway' or not (-2250 < c[0] < -690 and -350 < c[1] < 1120)): continue
        W[i] = (t, a)
    X = np.vstack([s['xz'] for s in A]); T = cKDTree(X); ends = defaultdict(list); out = []
    for i, (t, a) in W.items(): ends[key(a[0])].append((i, 0)); ends[key(a[-1])].append((i, 1))
    for i in IDS & set(mw):
        if i in W: W[i] = (W[i][0], way_xz(mw[i]))      # the geometry that roads.bin was cut from
    # upward surfaces of the glb, looked up on a 10 m grid
    V = b3d_roadways(); N = np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]); V = V[np.abs(N[:, 1]) > 0.85 * np.linalg.norm(N, axis=1)]; C = defaultdict(list); lo, hi = V[:, :, [0, 2]].min(1), V[:, :, [0, 2]].max(1)
    for q in range(len(V)):
        for cx in range(int(lo[q, 0] // 10), int(hi[q, 0] // 10) + 1):
            for cz in range(int(lo[q, 1] // 10), int(hi[q, 1] // 10) + 1): C[(cx, cz)].append(q)
    def levels(p):
        L = []
        for q in C.get((int(p[0] // 10), int(p[1] // 10)), ()):
            a, b, c = V[q]; d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2])
            if abs(d) < 1e-9: continue
            u = ((b[2] - c[2]) * (p[0] - c[0]) + (c[0] - b[0]) * (p[1] - c[2])) / d; v = ((c[2] - a[2]) * (p[0] - c[0]) + (a[0] - c[0]) * (p[1] - c[2])) / d
            if u > -1e-6 and v > -1e-6 and u + v < 1 + 1e-6: L.append(u * a[1] + v * b[1] + (1 - u - v) * c[1])
        return [m for m, _ in clusters(np.array(L), 0.35)] if L else []      # (kerbs and sidewalks stand less than 0.35 m above the pavement)
    airport.levels = levels
    def cont(i, end):
        a = W[i][1]; p, q = (a[0], a[1]) if end == 0 else (a[-1], a[-2]); d = (p - q) / np.hypot(*(p - q)); best = None
        for j, e in ends[key(p)]:
            if j == i: continue
            b = W[j][1]; r = b[1] if e == 0 else b[-2]; c = np.dot(r - p, d) / max(1e-6, np.hypot(*(r - p)))
            if e != end and c > 0.85 and (best is None or c > best[0]): best = (c, r)
        return None if best is None else best[1]
    o = n0; GY = 3.0
    for i, (t, a) in W.items():
        q, _ = smooth_line(a, cont(i, 0), cont(i, 1)); d, j = T.query(q); have = d < (0.4 if i in IDS else 2.0); run = ~have      # (2 m: the same way, smoothed in another window)
        lab, n = ndi.label(run); w, nl, ls, rs = width(t)
        for c in range(1, n + 1):
            r = np.nonzero(lab == c)[0]; r = np.arange(max(0, r[0] - 1), min(len(q), r[-1] + 2)); p = q[r]
            if len(r) < 2 or np.hypot(*(p[0] - p[-1])) < 1: continue
            # level of every station: Viterbi over the surfaces above the point; the steepest believable grade is 9 %; ground = level None
            lay = int(t.get('layer', '0') or 0); K = [[(v, 0.0) for v in levels(s)] + [(GY, 0.5 if t.get('bridge') else 0.06)] for s in p]
            for e, kk in ((0, r[0]), (-1, r[-1])):
                if have[kk]: yy = float(np.concatenate([s['y'] for s in A])[j[kk]]); K[e] = [(yy, 0.0)]
            cost = [np.array([k[1] for k in K[0]])]; back = []
            for s in range(1, len(K)):
                ds = max(2.0, np.hypot(*(p[s] - p[s - 1]))); M = np.array([[cost[-1][u] + max(0, abs(K[s][v][0] - K[s - 1][u][0]) / ds - 0.03) * 40 + abs(K[s][v][0] - K[s - 1][u][0]) * 0.05 + K[s][v][1] for u in range(len(K[s - 1]))] for v in range(len(K[s]))]); back.append(M.argmin(1)); cost.append(M.min(1))
            v = int(cost[-1].argmin()); L = [v]
            for b in back[::-1]: v = int(b[v]); L.append(v)
            L = L[::-1]; y = np.array([K[s][L[s]][0] for s in range(len(K))]); gr = np.array([L[s] == len(K[s]) - 1 and len(K[s]) > 0 and K[s][L[s]][0] == GY for s in range(len(K))])
            rank = RANK.get(t['highway'], 9); lw = LW if rank in (0, 1, 4, 5) else 3.35; out.append({'k': -i, 'o': o, 'xz': p, 'y': y, 'tl': np.zeros(len(p)), 'lanes': nl, 'rank': rank, 'ls': ls, 'rs': rs, 'lw': lw, 'half': w / 2, 'name': t.get('name', ''), 'br': ~gr, 'gr': gr, 'apt': True}); o += len(p)
    steep = [(s['k'], round(float(np.abs(np.diff(s['y']) / np.maximum(1, np.hypot(*np.diff(s['xz'], axis=0).T))).max()), 2)) for s in out]; log(f'airport: {len(W)} ways, {len(out)} strips, {o - n0} stations; grades above 12 %:', [s for s in steep if s[1] > .12]); return out


def pieces(A):
    """strips cut where another one starts or ends in their middle; nodes = ends that lie together"""
    X = np.vstack([s['xz'] for s in A]); sid = np.concatenate([np.full(len(s['xz']), k) for k, s in enumerate(A)]); loc = np.concatenate([np.arange(len(s['xz'])) for s in A]); T = cKDTree(X); cut = defaultdict(set)
    for k, s in enumerate(A):
        for e in (0, len(s['xz']) - 1):
            for j in T.query_ball_point(s['xz'][e], 0.45):
                if sid[j] != k and 0 < loc[j] < len(A[sid[j]]['xz']) - 1 and abs(A[sid[j]]['y'][loc[j]] - s['y'][e]) < 2.5: cut[sid[j]].add(loc[j])
    P = []
    for k, s in enumerate(A):
        c = [0] + sorted(cut[k]) + [len(s['xz']) - 1]
        for a, b in zip(c[:-1], c[1:]):
            q = s['xz'][a:b + 1]; t = tangents(q); d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); P.append({**{v: s[v] for v in ('lanes', 'rank', 'ls', 'rs', 'lw', 'half', 'name', 'k')}, 'apt': s.get('apt', False), 'i0': s['o'] + a, 'xz': q, 'y': s['y'][a:b + 1], 'tl': s['tl'][a:b + 1], 't': t, 'n': np.column_stack([-t[:, 1], t[:, 0]]), 'd': d, 'L': d[-1], 'u': [-s['half'] + s['ls'] + (i + 0.5) * s['lw'] for i in range(s['lanes'])], 'br': s['br'][a:b + 1]})
    E = np.array([[*p['xz'][0], p['y'][0]] for p in P] + [[*p['xz'][-1], p['y'][-1]] for p in P]); T = cKDTree(E * [1, 1, 0.2]); lab = np.full(len(E), -1); n = 0
    for i in range(len(E)):
        if lab[i] < 0: lab[T.query_ball_point(E[i] * [1, 1, 0.2], 0.5)] = n; n += 1
    for k, p in enumerate(P): p['a'], p['b'] = int(lab[k]), int(lab[k + len(P)])
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components      # isolated bits carry no traffic
    _, comp = connected_components(coo_matrix((np.ones(len(P)), ([p['a'] for p in P], [p['b'] for p in P])), shape=(n, n)), directed=False); tot = defaultdict(float)
    for p in P: tot[comp[p['a']]] += p['L']
    return [p for p in P if tot[comp[p['a']]] > 1200], n


def median(P, want=4.6):
    """where the lanes of the two carriageways would overlap (lanes x standard width is wider than the pavement between the OpenStreetMap axes) the inner
    lanes move apart: sq = shift of the innermost lane to the right, falling to 0 at the outermost"""
    M = [k for k, p in enumerate(P) if p['rank'] == 0]; X = np.vstack([P[k]['xz'] for k in M]); K = np.concatenate([np.column_stack([np.full(len(P[k]['xz']), k), np.arange(len(P[k]['xz']))]) for k in M]); T = cKDTree(X); n = 0.0
    for k, p in enumerate(P):
        p['sq'] = np.zeros(len(p['xz']))
        if p['rank'] != 0 or p['lanes'] < 2: continue
        need = np.zeros(len(p['xz']))
        for j, o in enumerate(p['xz']):
            for q in T.query_ball_point(o, 34.0):
                k2, j2 = K[q]; r = P[k2]
                if k2 == k or p['t'][j] @ r['t'][j2] > -0.8 or abs(p['y'][j] - r['y'][j2]) > 2.0: continue
                d = X[q] - o
                if abs(d @ p['t'][j]) > 12: continue
                D = -float(d @ p['n'][j])      # the other carriageway is on the left
                if D > 6: need[j] = max(need[j], (want - (D + p['u'][0] + r['u'][0])) / 2)
        d = p['d']; mx = np.array([need[np.abs(d - v) < 50].max() for v in d]); p['sq'] = np.array([mx[np.abs(d - v) < 50].mean() for v in d]); n += p['L'] * (p['sq'].max() > 0.05)
    return n


# ------------------------------------------------------------------------------------------------ lanes
def far(p, end, dist=45.0):
    """a point of the piece dist m away from its end (0: from its start)"""
    d = p['d'] if end == 0 else p['L'] - p['d']; return p['xz'][int(np.argmin(np.abs(d - min(dist, p['L']))))]


def connect(P, nn):
    """lane links at every node: prim[(piece, lane)] = (piece, lane) follows 1 : 1; div [(from, to, side)] splits off; mrg [(from, to, side)] joins"""
    I, O = [[] for _ in range(nn)], [[] for _ in range(nn)]
    for k, p in enumerate(P): O[p['a']].append(k); I[p['b']].append(k)
    prim, div, mrg = {}, [], []; pair = {}
    for v in range(nn):
        ins, outs = I[v], O[v]
        if not ins or not outs: continue
        best = None
        for a in ins:
            for b in outs:
                c = float(P[a]['t'][-1] @ P[b]['t'][0])
                if c < 0.5: continue
                s = c * 3 - 0.8 * (P[a]['rank'] + P[b]['rank']) * (1 if max(P[a]['rank'], P[b]['rank']) > 1 else 0) / 4 + 0.12 * min(P[a]['lanes'], P[b]['lanes']) + 0.3 * (P[a]['name'] == P[b]['name'])
                if best is None or s > best[0]: best = (s, a, b)
        if best is None: continue
        _, a, b = best; pair[v] = (a, b); t = P[a]['t'][-1] + P[b]['t'][0]; t /= np.hypot(*t); nr = np.array([-t[1], t[0]]); o = P[b]['xz'][0]; na, nb = P[a]['lanes'], P[b]['lanes']
        lat = lambda k, e, ref: float((far(P[k], e) - far(P[ref], e)) @ nr)
        Ri = sorted([k for k in ins if k != a and lat(k, 1, a) > 0], key=lambda k: lat(k, 1, a)); Li = sorted([k for k in ins if k != a and lat(k, 1, a) <= 0], key=lambda k: lat(k, 1, a)); Ro = sorted([k for k in outs if k != b and lat(k, 0, b) > 0], key=lambda k: lat(k, 0, b)); Lo = sorted([k for k in outs if k != b and lat(k, 0, b) <= 0], key=lambda k: lat(k, 0, b))
        # only lanes that leave / arrive in the direction of the road
        dr = lambda k, e: float(P[k]['t'][e] @ t) > 0.3
        Ri, Li = [k for k in Ri if dr(k, -1)], [k for k in Li if dr(k, -1)]; Ro, Lo = [k for k in Ro if dr(k, 0)], [k for k in Lo if dr(k, 0)]
        ri = [(k, l) for k in Ri for l in range(P[k]['lanes'])]; ro = [(k, l) for k in Ro for l in range(P[k]['lanes'])]; li = [(k, l) for k in Li for l in range(P[k]['lanes'])][::-1]; lo = [(k, l) for k in Lo for l in range(P[k]['lanes'])][::-1]      # from the road outwards
        sh = 0      # lane i of a continues in lane i + sh of b
        addR = addL = dropR = dropL = 0
        if nb > na: e = nb - na; addL = min(e, len(li)) if li and not ri else max(0, min(e - len(ri), len(li))) if ri else 0; addR = e - addL; sh = addL
        if nb < na: e = na - nb; dropL = min(e, len(lo)) if lo and not ro else max(0, min(e - len(ro), len(lo))) if ro else 0; dropR = e - dropL; sh = -dropL
        for i in range(na):
            if 0 <= i + sh < nb: prim[(a, i)] = (b, i + sh)
        def side(add, drop, xin, xout, edgeb, edgea, s):
            # new lanes of b, from the edge inwards, are fed by the outermost incoming lanes; what is left of those joins the outermost through lane
            new = [(b, edgeb - s * q) for q in range(add)]; rest = list(xin)
            for q in new:
                if rest: prim[rest.pop()] = q
                else: div.append(((a, edgea), q, s))
            tgt = (b, edgeb - s * add)
            for q in rest: mrg.append((q, tgt, s))
            old = [(a, edgea - s * q) for q in range(drop)]; rest = list(xout)
            for q in old:
                if rest: prim[q] = rest.pop()
                else: mrg.append((q, (b, edgeb), s))
            src = (a, edgea - s * drop)
            for q in rest: div.append((src, q, s))
        side(addR, dropR, ri, ro, nb - 1, na - 1, 1); side(addL, dropL, li, lo, 0, 0, -1)
    return prim, div, mrg, pair


class Lanes:
    """chains of lanes that follow 1 : 1, with their nodes (station, fraction, offset to the right) and times"""
    def __init__(s, P, prim, div, mrg, pair, log):
        s.P = P; nxt, prv = prim, {b: a for a, b in prim.items()}; s.where = {}; s.C = []
        LN = [(k, i) for k, p in enumerate(P) for i in range(p['lanes'])]; seen = set()
        for q in LN:
            if q in prv or q in seen: continue
            c = [q]
            while c[-1] in nxt: c.append(nxt[c[-1]])
            seen.update(c); s.C.append({'L': c})
        ring = [q for q in LN if q not in seen]; log('lanes', len(LN), 'chains', len(s.C), 'in rings (no traffic)', len(ring))
        for c, h in enumerate(s.C):
            for e, q in enumerate(h['L']): s.where[q] = (c, e)
        s.div = [(a, b, sd) for a, b, sd in div if a in s.where and b in s.where]; s.mrg = [(a, b, sd) for a, b, sd in mrg if a in s.where and b in s.where]
        s.main = {b: a for a, b in pair.values()}; s.follow = {a: b for a, b in pair.values()}; s.feed = {b: (a, sd) for a, b, sd in s.div}; s.join = {a: (b, sd) for a, b, sd in s.mrg}; s.pair = pair; s.prv = prv; s.nxt = nxt
        for h in s.C: s.geometry(h)
        s.ends()
        for _ in range(3): s.smooth()
        for h in s.C:      # a ramp that meets its lane at more than 9 deg is not used
            for e, q in (('from', h['X'][:3]), ('to', h['X'][-3:])):
                if e not in h or len(q) < 2: continue
                c, j = h[e]; g = s.C[c]['X'][max(0, j - 1):j + 2]; a, b = q[-1] - q[0], g[-1] - g[0]
                if abs(np.angle(complex(*a) / complex(*b))) > 0.16: h['dead' if e == 'from' else 'shut'] = True

    def line(s, k, end, dist=260.0):
        """stations of the through road from the node on (end 0: downstream from the start of piece k) or up to it (1)"""
        q, L = [], 0.0
        while k is not None and L < dist: q.append(k); L += s.P[k]['L']; k = s.follow.get(k) if end == 0 else s.main.get(k)
        q = q if end == 0 else q[::-1]; X = np.vstack([s.P[k]['xz'] for k in q]); ref = np.concatenate([np.column_stack([np.full(len(s.P[k]['xz']), k), np.arange(len(s.P[k]['xz']))]) for k in q]); return X, ref

    def beside(s, pts, X, ref):
        """lateral position of points against a line of stations: (offset to the right, piece, station, fraction)"""
        a, b = X[:-1], X[1:]; e = b - a; l2 = (e ** 2).sum(1); ok = l2 > 1e-4; out = []
        for p in pts:
            t = np.where(ok, ((p - a) * e).sum(1) / np.maximum(l2, 1e-4), 0); tc = np.clip(t, 0, 1); d = np.where(ok, np.hypot(*(p - a - e * tc[:, None]).T), 1e9); j = int(np.argmin(d)); l = np.sqrt(l2[j]); r = p - a[j]; out.append((float((-e[j, 1] * r[0] + e[j, 0] * r[1]) / l), int(ref[j, 0]), int(ref[j, 1]), float(tc[j]), abs(t[j] - tc[j]) * l))
        return out

    def pos(s, k, i, f, u):
        p = s.P[k]; j = min(i + 1, len(p['xz']) - 1); a, b = p['xz'][i] + p['n'][i] * u, p['xz'][j] + p['n'][j] * u; return a * (1 - f) + b * f

    def geometry(s, h):
        """nodes [piece, station, fraction, offset]: the lane centre; a ramp lane next to the road it leaves or joins stays beside (or on) the lane there"""
        N = []
        for e, (k, i) in enumerate(h['L']):
            p = s.P[k]; m = len(p['xz']); q = [[k, j, 0.0, p['u'][i] + p['sq'][j] * (1 - i / max(1, p['lanes'] - 1))] for j in range(m)]
            for end, v in ((0, p['a']), (1, p['b'])):
                if v not in s.pair: continue
                a, b = s.pair[v]
                if (k == b and end == 0) or (k == a and end == 1): continue
                road = b if end == 0 else a; P_, lanes = s.P[road], s.P[road]['lanes']
                # base: offset of the lane beside which it runs (coordinates of the road): one that shares its slots lies on that lane, a lane of its own next to it
                if end == 0: src = s.prv.get((k, i)) or s.feed.get((k, i), (None,))[0]; own = (k, i) in s.prv
                else: src = s.nxt.get((k, i)) or s.join.get((k, i), (None,))[0]; own = (k, i) in s.nxt
                if src is None: continue
                X, ref = s.line(road, end); B = s.beside([s.pos(*n) for n in q], X, ref); d = p['d'] if end == 0 else p['L'] - p['d']; mid = np.interp(min(45, p['L']), p['d'] if end == 0 else d[::-1], [b_[0] for b_ in B] if end == 0 else [b_[0] for b_ in B][::-1]); sd = 1 if mid > np.mean(P_['u']) else -1; edge = P_['u'][-1] if sd > 0 else P_['u'][0]; base = edge + (sd * LW if own else 0)
                # two lanes that leave together keep their order: the inner one shares or takes the first place
                for j in (range(m) if end == 0 else range(m - 1, -1, -1)):
                    lat, kk, jj, ff, off = B[j]
                    if d[j] > 240 or off > 3: break
                    if (lat - base) * sd > 0.02: break
                    q[j] = [kk, jj, ff, base]
            N += q if not N else q[1:] if len(q) > 1 else []
            h.setdefault('at', []).append(len(N) - 1)      # last node of the piece
        h['N'] = N; h['start'] = [0] + h['at'][:-1]      # node index where each piece starts

    def xy(s, h): return np.array([s.pos(*n) for n in h['N']])

    def ends(s):
        """lateral steps at the joints are spread over the 60 m behind them; a chain starts on the lane it leaves and ends on the lane it joins"""
        SP = 60.0
        for h in s.C:
            h['X'] = s.xy(h); h['off'] = np.zeros(len(h['N']))
        for h in s.C:      # steps inside the chain: node b is the first of the next piece (the shared station belongs to the piece before)
            X = h['X']; d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(X, axis=0).T))])
            for e in range(1, len(h['L'])):
                j = h['start'][e]
                if j + 1 >= len(X) or j < 1: continue
                k1, i1, f1, u1 = h['N'][j]; k2, i2, f2, u2 = h['N'][j + 1]; nr = s.P[k2]['n'][i2]; p2 = s.P[k2]['xz'][0] + s.P[k2]['n'][0] * (h['N'][j + 1][3] if h['N'][j + 1][0] == h['L'][e][0] else np.nan) if h['N'][j + 1][0] == h['L'][e][0] else None
                step = float((X[j] - p2) @ nr) if p2 is not None else float(((X[j] - X[j + 1]) @ nr))
                if abs(step) < 0.02 or abs(step) > 9: continue
                w = np.clip(1 - (d - d[j]) / SP, 0, 1); w = np.where(np.arange(len(d)) > j, w * w * (3 - 2 * w), 0); h['off'] += step * w
        def shift(h):
            for n, o in zip(h['N'], h['off']): n[3] += float(o)
            h['X'] = s.xy(h); h['off'] = np.zeros(len(h['N']))
        for h in s.C: shift(h)
        for (a, b, sd) in s.div:
            ca, ea = s.where[a]; cb, eb = s.where[b]; h, g = s.C[cb], s.C[ca]; p = g['X'][g['at'][ea]]
            if eb != 0: continue
            k, i, f, u = h['N'][0]; st = float((p - h['X'][0]) @ s.P[k]['n'][i]); X = h['X']; d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(X, axis=0).T))]); w = np.clip(1 - d / SP, 0, 1); h['off'] += st * w * w * (3 - 2 * w); h['from'] = (ca, g['at'][ea])
        for (a, b, sd) in s.mrg:
            ca, ea = s.where[a]; cb, eb = s.where[b]; h, g = s.C[ca], s.C[cb]; p = g['X'][g['start'][eb]]
            if ea != len(h['L']) - 1: continue
            k, i, f, u = h['N'][-1]; st = float((p - h['X'][-1]) @ s.P[k]['n'][i]); X = h['X']; d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(X, axis=0).T))]); w = np.clip(1 - (d[-1] - d) / SP, 0, 1); h['off'] += st * w * w * (3 - 2 * w); h['to'] = (cb, g['start'][eb])
        for h in s.C: shift(h)

    def smooth(s, W=32.0, K=12, ahead=45.0):
        """takes the kinks out of the paths: every node moves across the road onto a parabola fitted to W m on both sides (curves stay as they are);
        the first and the last node stay on the lanes they come from and go to"""
        old = [h['X'] for h in s.C]
        for h in s.C:
            X = h['X']; a, b = [], []
            if 'from' in h: c, j = h['from']; a = s.run(old[c], j, -1, ahead)
            if 'to' in h: c, j = h['to']; b = s.run(old[c], j, 1, ahead)
            Q = np.vstack([q for q in (a, X, b) if len(q)]); d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(Q, axis=0).T))]); n, o = len(X), len(a); i = np.arange(o, o + n); J = np.clip(i[:, None] + np.arange(-K, K + 1), 0, len(Q) - 1); D = d[J] - d[i][:, None]; dup = np.zeros_like(D, bool); dup[:, 1:] = J[:, 1:] == J[:, :-1]
            w = np.where(dup, 0, np.clip(1 - np.abs(D / W) ** 3, 0, 1) ** 3); D = D / W; B = np.stack([np.ones_like(D), D, D * D], -1); M = np.einsum('nk,nki,nkj->nij', w, B, B) + np.eye(3) * [0, 1e-6, 1e-4]; r = np.einsum('nk,nki,nkc->nic', w, B, Q[J]); p = np.linalg.solve(M, r)[:, 0]
            for m in range(n):
                if (m == 0 and 'from' in h) or (m == n - 1 and 'to' in h): continue
                k, st, f, u = h['N'][m]; h['N'][m][3] = u + float(np.clip((p[m] - X[m]) @ s.P[k]['n'][st], -1.2, 1.2))
        for h in s.C: h['X'] = s.xy(h)
        s.joints()

    def joints(s):
        for h in s.C:      # the joints follow the lanes
            for e, m in (('from', 0), ('to', -1)):
                if e in h: c, j = h[e]; k, st, f, u = h['N'][m]; h['N'][m][3] = u + float((s.C[c]['X'][j] - h['X'][m]) @ s.P[k]['n'][st]); h['X'][m] = s.pos(*h['N'][m])

    @staticmethod
    def run(X, j, way, L):
        """nodes of a lane next to node j: up to it (way -1) or behind it (1), L m long"""
        o = []; d = 0.0; i = j
        while 0 <= i + way < len(X) and d < L: d += float(np.hypot(*(X[i + way] - X[i]))); i += way; o.append(X[i])
        return np.array(o[::-1] if way < 0 else o) if o else []

    # -------------------------------------------------------------------------------------------- times
    def speeds(s):
        for h in s.C:
            X = h['X']; e = np.diff(X, axis=0); ds = np.maximum(np.hypot(*e.T), 1e-3); h['d'] = np.concatenate([[0], np.cumsum(ds)]); m = len(X); v = np.zeros(m); q = np.zeros(m, int)
            for a, b, (k, i) in zip(h['start'], h['at'], h['L']): q[a:b + 1] = k; p = s.P[k]; r = p['lanes'] - 1 - i; v[a:b + 1] = (27.6 + 1.1 * min(r, 3)) if p['rank'] == 0 else 24.0 if p['rank'] in (4, 5) and not p['apt'] else 15.0 if p['rank'] in (0, 4) else 10.5
            # curves: 2.0 m/s2 across
            D = h['d']; hd = np.unwrap(np.arctan2(e[:, 1], e[:, 0])); hm = np.interp(D, (D[1:] + D[:-1]) / 2, hd) if len(hd) > 1 else np.zeros(m); w = 22.0; k_ = np.abs(np.interp(D + w, D, hm) - np.interp(D - w, D, hm)) / (np.minimum(D + w, D[-1]) - np.maximum(D - w, 0) + 1e-6); v = np.minimum(v, np.sqrt(2.0 / np.maximum(k_, 1e-4))); h['v'] = np.maximum(v, 7.5)
        for it in range(3):
            for h in s.C:
                v = h['v'].copy()
                if 'from' in h: c, j = h['from']; v[0] = s.C[c]['v'][j]
                if 'to' in h: c, j = h['to']; near = h['d'][-1] - h['d'] < 90; v = np.where(near, s.C[c]['v'][j], v)
                ds = np.diff(h['d']); fix = 'from' in h
                for j in range(1, len(v)): v[j] = min(v[j], np.sqrt(v[j - 1] ** 2 + 2 * 1.6 * ds[j - 1]))
                for j in range(len(v) - 2, -1 if not fix else 0, -1): v[j] = min(v[j], np.sqrt(v[j + 1] ** 2 + 2 * 1.8 * ds[j]))
                h['v'] = v
        for h in s.C: v = h['v']; h['T'] = np.concatenate([[0], np.cumsum(np.diff(h['d']) * 2 / (v[1:] + v[:-1]))]); h['k'] = 1.0

    def phases(s, log):
        """start times: a chain starts with the slots of the lane it leaves; its speed is trimmed until it ends in step with the lane it joins"""
        for c, h in enumerate(s.C): h['T0'] = 0.0 if 'from' in h else HEAD * hsh(c, 7)
        for it in range(400):
            worst = 0
            for h in s.C:
                if 'from' in h: c, j = h['from']; g = s.C[c]; h['T0'] = g['T0'] + g['T'][j] * g['k']
                if 'to' in h:
                    c, j = h['to']; g = s.C[c]
                    if g is h: continue
                    r = g['T0'] + g['T'][j] * g['k'] - h['T0'] - h['T'][-1] * h['k']; r -= round(r / HEAD) * HEAD; worst = max(worst, abs(r)); k = h['k'] + r / h['T'][-1]
                    if 0.70 < k < 1.45: h['k'] = k
                    elif h['T'][-1] > HEAD: h['k'] = k - np.sign(r) * HEAD / h['T'][-1]
            if worst < 1e-6: break
        bad = 0
        for h in s.C:
            h['T'] = h['T'] * h['k'] + h['T0']; h['v'] = h['v'] / h['k']
        for h in s.C:
            if 'to' in h:
                c, j = h['to']; r = s.C[c]['T'][j] - h['T'][-1]; r -= round(r / HEAD) * HEAD
                if abs(r) > 1e-3 or not 0.6 < h['k'] < 1.7: h['shut'] = True; bad += 1
        log(f'slots in step after {it + 1} rounds; joins left out {bad}; trim {min(h["k"] for h in s.C):.2f} .. {max(h["k"] for h in s.C):.2f}')


# ------------------------------------------------------------------------------------------------ vehicles
class Demand:
    """vehicles per hour: on the through lanes from the counts, on the ramps by balance (three rounds of trips)"""
    def __init__(d, L):
        d.P = P = L.P; d.L = L; M = [k for k, p in enumerate(P) if p['rank'] == 0]; C = np.array([P[k]['xz'][len(P[k]['xz']) // 2] for k in M]); d.pt = []
        for n, road, x, z, aadt, tr in COUNTS:
            q = [(np.hypot(*(P[k]['xz'] - [x, z]).T).min(), k) for k in M if any(r in P[k]['name'] for r in road)]; r, k = min(q); j = int(np.argmin(np.hypot(*(P[k]['xz'] - [x, z]).T))); d.pt.append((n, road, P[k]['xz'][j], aadt, tr, k))
        d.target = np.zeros(len(P)); d.truck = np.full(len(P), 0.03)
        for k in range(len(P)):
            p = P[k]; c = p['xz'].mean(0); q = [(np.hypot(*(o - c)), a, tr) for n, road, o, a, tr, _ in d.pt if any(r in p['name'] for r in road)]
            if p['rank'] == 0 and q: w = np.array([1 / (r + 300) ** 2 for r, _, _ in q]); d.target[k] = np.average([a for _, a, _ in q], weights=w) * SUNDAY / 2 / max(2, p['lanes']); d.truck[k] = np.average([t for _, _, t in q], weights=w)
            elif p['rank'] == 0: d.target[k] = 700
        d.src = {}; d.ex = {}

    def source(d, c, k, i):
        p = d.P[k]
        if c not in d.src: d.src[c] = APT if p['apt'] else d.target[k] * (0.94 + 0.12 * hsh(k, i, 5)) if p['rank'] == 0 else RAMP
        return d.src[c]

    def share(d, b):
        """share of a lane's vehicles that take the chain b"""
        if b not in d.ex: k = d.L.C[b]['L'][0][0]; p = d.P[k]; d.ex[b] = 0.34 if p['rank'] in (4, 5) and not p['apt'] else 0.5
        return d.ex[b]


def trips(L, log, D):
    """fills the slots: first the through roads, then the ramps. Every vehicle: route, slot on its first lane, offset, type"""
    P = L.P; EV = [dict(cuts=set()) for _ in L.C]; out = [[] for _ in L.C]
    for (a, b, sd) in L.div:
        ca, ea = L.where[a]; cb, eb = L.where[b]
        if eb == 0 and 'from' in L.C[cb] and cb != ca: EV[ca]['cuts'].add(L.C[ca]['at'][ea]); out[ca].append((L.C[ca]['at'][ea], cb))
    for c, h in enumerate(L.C):
        if 'to' in h: EV[h['to'][0]]['cuts'].add(h['to'][1])
        out[c].sort()
    segs = [sorted({0, len(h['N']) - 1} | e['cuts']) for h, e in zip(L.C, EV)]; pos = [{v: i for i, v in enumerate(q)} for q in segs]; busy = [np.zeros((len(q), SLOTS), np.uint8) for q in segs]; V = []; L.segs = segs; L.busy = busy
    def trace(c, m, sd):
        legs = []; j0 = 0
        while True:
            h = L.C[c]; ex = None
            for j, b in out[c]:
                if j < j0 or (j == j0 and legs): continue
                if not L.C[b].get('shut') and not L.C[b].get('dead') and hsh(sd, c, j, b, 3) < D.share(b): ex = (j, b); break
            j1 = ex[0] if ex else len(h['N']) - 1
            if any(j0 < g + 1 and g < j1 for g in h['steep']): return None
            legs.append((c, j0, j1, m))
            if len(legs) > 40: return None
            if ex: b = ex[1]; m = m + round((h['T'][j1] - L.C[b]['T'][0]) / HEAD); c, j0 = b, 0; continue
            if h.get('shut'): return None
            if 'to' in h: b, j = h['to']; m = m + round((h['T'][-1] - L.C[b]['T'][j]) / HEAD); c, j0 = b, j; continue
            return legs
    def put(legs):
        cells = [(c, g, m % SLOTS) for c, a, b, m in legs for g in range(pos[c][a], pos[c][b])]
        if len(set(cells)) < len(cells) or any(busy[c][g, m] for c, g, m in cells): return False
        for c, g, m in cells: busy[c][g, m] = 1
        return True
    src = [(c, h) for c, h in enumerate(L.C) if 'from' not in h]; src.sort(key=lambda q: (P[q[1]['L'][0][0]]['rank'] != 0, -q[1]['d'][-1])); L.first = {}
    for c, h in src:
        k, i = h['L'][0]; p = P[k]
        if h.get('shut') or h.get('dead'): continue
        right = p['lanes'] - 1 - i; flow = D.source(c, k, i); heavy = right <= 1 and p['rank'] in (0, 4) and not p['apt']; big = D.truck[k] * 0.62 * p['lanes'] / min(2, p['lanes']) if heavy else 0      # (box trucks, tractor-trailers, buses; two-axle pickups count as trucks at Caltrans)
        for m in range(SLOTS):
            if hsh(c, m, 11) > flow * HEAD / 3600: continue
            for tr in range(4):
                legs = trace(c, m, hsh(c, m, tr, 5) * 1e9)
                if legs and put(legs):
                    u = hsh(c, m, 17); q = hsh(c, m, 19); t = u / big if big else 9; ty = (4 if t < .60 else 5 if t < .92 else 6) if t < 1 else 0 if q < .40 else 1 if q < .80 else 2 if q < .92 else 3
                    V.append([legs, m, (hsh(c, m, 23) * 2 - 1) * (JIT if ty < 4 else 0.2), ty, hsh(c, m, 29)]); break
    return V


def balance(L, D, rounds, log):
    """ramp flows and exit shares are moved until the through lanes carry what the counts say"""
    P = L.P
    for r in range(rounds + 1):
        V = trips(L, log, D); F = lanes_flow(L); er = []
        for c, h in enumerate(L.C):
            for e, (k, i) in enumerate(h['L']):
                if P[k]['rank'] == 0 and D.target[k]: er.append(F[(k, i)] / D.target[k] - 1)
        log(f'round {r}: {len(V)} vehicles, through lanes {np.mean(er) * 100:+.0f} % of the counts, rms {np.std(er) * 100:.0f} %')
        if r == rounds: return V, F
        def ratio(c):      # flow of a chain on its through-road part / counts
            q = [(P[k]['L'], F[(k, i)], D.target[k]) for k, i in L.C[c]['L'] if P[k]['rank'] == 0 and D.target[k]]; w = sum(l * t for l, _, t in q); return max(.1, sum(l * f_ for l, f_, _ in q) / w) if w and sum(l for l, _, _ in q) > 400 else None
        def beside(c, j):      # the same for the 5 km behind node j
            h = L.C[c]; w = t = f_ = 0.0
            for e in range(min(int(np.searchsorted(h['at'], j)), len(h['L']) - 1), len(h['L'])):
                k, i = h['L'][e]
                if P[k]['rank'] != 0 or w > 5000: break
                w += P[k]['L']; t += P[k]['L'] * D.target[k]; f_ += P[k]['L'] * F[(k, i)]
            return max(.1, f_ / t) if t else 1.0
        new = {}
        for c, h in enumerate(L.C):
            k = h['L'][0][0]; own = ratio(c)
            if P[k]['apt']: continue
            if 'from' not in h:
                g = own if P[k]['rank'] == 0 else None
                if g is None:      # a ramp: what the lane it joins carries behind the joint
                    e = c
                    for _ in range(6):
                        if 'to' not in L.C[e]: break
                        e, j = L.C[e]['to']
                        if P[lane_at(L, e, j)[0]]['rank'] == 0: g = beside(e, j); break
                if g and c in D.src: new[c] = float(np.clip(D.src[c] * np.clip(1 / g, .6, 1.6), 90, 1450))
            elif c in D.ex:
                g = beside(*h['from']) if P[lane_at(L, *h['from'])[0]]['rank'] == 0 else 1.0; o = 1 / own if own else 1.0; D.ex[c] = float(np.clip(D.ex[c] * np.clip(np.sqrt(g * o) if own else g, .7, 1.4), .08, .62 if P[k]['rank'] else .8))
        D.src.update(new)


def lane_at(L, c, j):
    h = L.C[c]; e = int(np.searchsorted(h['at'], j)); return h['L'][min(e, len(h['L']) - 1)]


def lanes_flow(L):
    F = {}
    for c, h in enumerate(L.C):
        n = L.busy[c].sum(1) * 3600 / (SLOTS * HEAD)
        for s, e, q in zip(h['start'], h['at'], h['L']): F[q] = float(n[max(0, min(len(L.segs[c]) - 2, int(np.searchsorted(L.segs[c], (s + e) / 2, 'right')) - 1))])
    return F


def places(L, V):
    """per vehicle: times and nodes of its route"""
    R = {}; rid = []
    for v in V:
        q = tuple((c, a, b) for c, a, b, m in v[0])
        if q not in R: R[q] = len(R)
        rid.append(R[q])
    RT = []
    for q in R:
        T, X, Y, t0 = [], [], [], None
        for c, a, b in q:
            h = L.C[c]; s = 0 if not T else 1; tt = h['T'][a:b + 1]; tt = tt - tt[0] + (0 if not T else T[-1][-1]); T.append(tt[s:] if len(tt) > s else tt[:0]); X.append(h['X'][a:b + 1][s:]); Y.append(h['Y'][a:b + 1][s:])
            T = [t for t in T if len(t)]
        T, X, Y = np.concatenate(T), np.vstack(X), np.concatenate(Y); g = np.vstack([X[1:] - X[:-1], np.zeros(2)]); g[1:] += X[1:] - X[:-1]; RT.append((T, X, Y, g / np.maximum(1e-6, np.hypot(*g.T))[:, None]))
    t0 = np.array([v[1] * HEAD + L.C[v[0][0][0]]['T'][v[0][0][1]] + v[2] for v in V]); return list(R), np.array(rid), RT, t0


def heights(L, A):
    for h in L.C:
        Y = []
        for (k, i, f, u) in h['N']: p = L.P[k]; j = min(i + 1, len(p['y']) - 1); Y.append((p['y'][i] + p['tl'][i] * u) * (1 - f) + (p['y'][j] + p['tl'][j] * u) * f)
        Y = np.array(Y); apt = np.array([L.P[k]['apt'] for k, _, _, _ in h['N']])
        if apt.any() and len(Y) > 4: m = median_filter(Y, 5, mode='nearest'); Y = np.where(apt & (np.abs(Y - m) > 0.5), m, Y)      # (one station on a surface that is not the road: the underside of a deck above, a wall)
        h['Y'] = Y; g = np.abs(np.diff(Y)) / np.maximum(np.hypot(*np.diff(h['X'], axis=0).T), 2.0); e = np.diff(h['X'], axis=0); a = np.arctan2(e[:, 1], e[:, 0]); k = np.abs(np.angle(np.exp(1j * np.diff(a)))) * (np.minimum(np.hypot(*e[1:].T), np.hypot(*e[:-1].T)) > 0.8) if len(e) > 1 else np.zeros(0)
        h['steep'] = sorted({int(j) for j in np.nonzero(g > 0.13)[0]} | {int(j) for j in np.nonzero(k > 0.33)[0]})      # too steep, or a kink of 19 deg: nobody drives there



def inside(L, levels, log, half=0.98, gap=0.35):
    """keeps the vehicles between the parapets of the airport's modelled decks, which are narrower than lanes x standard width in places: the free pavement
    left and right of every node, looked up in the drawn surface; the lane moves by what a car (2 x half wide) needs, evenly over some 15 m"""
    G = np.arange(-4.5, 4.51, 0.1); free = lambda p, y: any(abs(v - y) < 0.12 for v in levels(p))
    def need(h, m):
        k, i, f, u = h['N'][m]; p = L.P[k]; X, Y = h['X'], h['Y']
        if not p['apt']: return 0.0, 0.0
        lo, hi = -9.0, 9.0
        for a, w in ((m, 0), (max(m - 1, 0), 0.33), (max(m - 1, 0), 0.67), (min(m + 1, len(X) - 1), 0.33), (min(m + 1, len(X) - 1), 0.67)):      # (between the nodes too: a chord of a curve)
            if w and a == m: continue
            c, y = X[m] * (1 - w) + X[a] * w, Y[m] * (1 - w) + Y[a] * w
            if not free(c, y) and abs(y - 3.0) < 0.05 or all(free(c + p['n'][i] * o, y) for o in (-half - gap, -half / 2, half / 2, half + gap)): continue
            ok = np.array([free(c + p['n'][i] * o, y) for o in G])
            if not ok.any(): continue
            c = np.nonzero(ok)[0]; c = c[np.argmin(np.abs(G[c]))]; a = b = c
            while a > 0 and ok[a - 1]: a -= 1
            while b < len(G) - 1 and ok[b + 1]: b += 1
            lo, hi = max(lo, G[a] + half + gap if a else -9.0), min(hi, G[b] - half - gap if b < len(G) - 1 else 9.0)
        o = (lo + hi) / 2 if lo > hi else min(max(0.0, lo), hi); return o, max(0.0, max(lo, -hi) - gap)
    for go in (0, 1, 2):
        n = bad = 0; worst = 0.0
        for h in L.C:
            if not any(L.P[k]['apt'] for k, _, _, _ in h['N']): continue
            q = np.array([need(h, m) for m in range(len(h['N']))]); n += len(q); bad += int((q[:, 1] > 0).sum()); worst = max(worst, q[:, 1].max())
            if go == 2 or not q[:, 0].any(): continue
            d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(h['X'], axis=0).T))]); D = np.abs(d[:, None] - d[None]) < 7.5; x = np.array([q[w, 0][np.abs(q[w, 0]).argmax()] for w in D]); x = np.array([x[w].mean() for w in D])
            for m, v in enumerate(x): h['N'][m][3] += float(v)
        log(f'airport lanes: {bad} of {n} nodes with a side of the car in or over a parapet, worst {worst:.2f} m' + (' (after the shift)' if go else ''))
        if go < 2:
            for h in L.C: h['X'] = L.xy(h)
            L.joints()
    # free pavement left and right of every node on the decks (the shadows end there); on the ground 25.5 m = no limit
    for h in L.C:
        h['D'] = np.full((len(h['N']), 2), 25.5)
        for m, (k, i, f, u) in enumerate(h['N']):
            c, y = h['X'][m], h['Y'][m]
            if not L.P[k]['apt'] or abs(y - 3.0) < 0.05: continue
            for e, s in ((0, -1), (1, 1)):
                o = next((o for o in np.arange(0.3, 12.1, 0.3) if not free(c + L.P[k]['n'][i] * s * o, y)), None)
                if o is not None: h['D'][m, e] = max([0.0] + [q for q in (o - 0.3, o - 0.2, o - 0.1) if free(c + L.P[k]['n'][i] * s * q, y)])


def state(RT, rid, t0, t, _c={}):
    """every vehicle on the road at t: (index, x, z, y, direction)"""
    PER = SLOTS * HEAD; BIG = 1e5
    if _c.get('key') is not RT: _c.update(key=RT, end=np.array([r[0][-1] for r in RT]), T=np.concatenate([r[0] + i * BIG for i, r in enumerate(RT)]), X=np.vstack([r[1] for r in RT]), Y=np.concatenate([r[2] for r in RT]), G=np.vstack([r[3] for r in RT]))
    a = np.mod(t - t0, PER); end = _c['end'][rid]; T, X, Y, G = _c['T'], _c['X'], _c['Y'], _c['G']; out = []
    for k in range(int(np.ceil(end.max() / PER))):
        q = a + k * PER; v = np.nonzero(q < end)[0]; q = q[v] + rid[v] * BIG; j = np.searchsorted(T, q, 'right') - 1; f = (q - T[j]) / np.maximum(1e-9, T[j + 1] - T[j]); g = 1 - f; e = G[j] * g[:, None] + G[j + 1] * f[:, None]; e /= np.maximum(1e-6, np.hypot(*e.T))[:, None]; out.append(np.column_stack([v, X[j] * g[:, None] + X[j + 1] * f[:, None], Y[j] * g + Y[j + 1] * f, e]))
    return np.vstack(out)


def hits(S, ty, margin=(0.45, 0.32)):
    """pairs of vehicles whose boxes touch (level within 2.6 m); the margins cover what js/anim/roadtraffic.js adds: size +-4.5 %, place in the lane +-0.25 m"""
    dim = np.array([t[1:3] for t in TYPES]); v = S[:, 0].astype(int); p = S[:, 1:3]; e = S[:, 4:6]; hl, hw = dim[ty[v], 0] / 2 + margin[0], dim[ty[v], 1] / 2 + margin[1]; T = cKDTree(p); q = T.query_pairs(21, output_type='ndarray'); q = q[np.abs(S[q[:, 0], 3] - S[q[:, 1], 3]) < 2.6]; a, b = q[:, 0], q[:, 1]
    q = q[np.hypot(*(p[a] - p[b]).T) < np.hypot(hl[a], hw[a]) + np.hypot(hl[b], hw[b])]; a, b = q[:, 0], q[:, 1]; ok = np.ones(len(q), bool); d = p[b] - p[a]; n = np.column_stack([-e[:, 1], e[:, 0]])
    for ax in (e[a], n[a], e[b], n[b]):
        r = lambda i: hl[i] * np.abs((e[i] * ax).sum(1)) + hw[i] * np.abs((n[i] * ax).sum(1)); ok &= np.abs((d * ax).sum(1)) < r(a) + r(b)
    return np.column_stack([v[a[ok]], v[b[ok]]])


def _hits(a):
    RT, rid, t0, ty, ts = a; o = set()
    for t in ts: o |= {(int(min(q)), int(max(q))) for q in hits(state(RT, rid, t0, t), ty)}
    return o


def conflicts(RT, rid, t0, ty, step=0.2):
    """pairs of vehicles that touch at any time of the period"""
    from concurrent.futures import ProcessPoolExecutor
    ts = np.arange(0, SLOTS * HEAD, step); n = os.cpu_count() or 1
    with ProcessPoolExecutor(n) as ex: r = list(ex.map(_hits, [(RT, rid, t0, ty, q) for q in np.array_split(ts, n * 4)]))
    return set().union(*r)


def thin(V, pairs):
    """takes out the vehicle with the most conflicts until none is left"""
    N = defaultdict(set)
    for a, b in pairs: N[a].add(b); N[b].add(a)
    gone = set()
    while True:
        v = max(N, key=lambda k: (len(N[k]), k), default=None)
        if v is None or not N[v]: break
        gone.add(v)
        for w in N.pop(v): N[w].discard(v)
    return [v for i, v in enumerate(V) if i not in gone], gone


def save(path, H, X, n0, L, V):
    """see js/anim/roadtraffic.js"""
    used = sorted({c for v in V for c, a, b, m in v[0]}); new = {c: i for i, c in enumerate(used)}; R = {}; rows = []
    for v in V:
        l0 = v[0]; q = tuple((new[c], L.segs[c].index(a), L.segs[c].index(b), m - l0[0][3]) for c, a, b, m in l0); r = R.setdefault(q, len(R)); rows.append((r, v[1] % SLOTS, round(v[2] / JIT * 127), v[3], int(v[4] * 255.99)))
    rows.sort(); rows = np.array(rows); legs = np.array([l for q in R for l in q]); cn, st, fr, u, dt, T0, cuts, cc, wd = [], [], [], [], [], [], [], [], []
    for c in used:
        h = L.C[c]; N = h['N']; T = np.round(h['T'] * 1000).astype(np.int64); cn.append(len(N)); T0.append(T[0]); dt.append(np.diff(T, prepend=T[0])); cuts += L.segs[c]; cc.append(len(L.segs[c]))
        for (k, j, f_, u_), w in zip(N, h['D']):
            st.append(L.P[k]['i0'] + j); fr.append(round(f_ * 250)); u.append(round(float(u_) * 200))
            if st[-1] >= n0: wd.append(w)
    dt = np.concatenate(dt); assert dt.max() < 65536 and dt.min() >= 0; I = lambda a: np.diff(np.asarray(a, np.int64), prepend=0); ap = np.vstack([s['xz'] for s in X]); ay = np.concatenate([s['y'] for s in X]); gr = np.concatenate([s['gr'] for s in X]); HR, SR = pack.read(os.path.join(OUT, 'roads.bin'))
    meta = {'what': 'road traffic (tools/terrain/build_traffic.py)', 'head': HEAD, 'slots': SLOTS, 'jitter': JIT, 'types': [list(t) for t in TYPES], 'stations': int(n0), 'check': [int(SR['x'].astype(np.int64).sum()), int(SR['z'].astype(np.int64).sum())], 'src': 'inf: volumes from Caltrans Traffic Census 2023 (public domain), single vehicles, speeds and routes inferred', 'licence': 'lanes (c) OpenStreetMap contributors, ODbL'}
    sec = [('apx', 'i32', I(np.round(ap[:, 0] * 100)), {}), ('apz', 'i32', I(np.round(ap[:, 1] * 100)), {}), ('apy', 'i16', np.round(ay * 100), {}), ('apg', 'u8', gr, {}), ('aps', 'i32', np.array([len(s['xz']) for s in X]), {}), ('cn', 'i32', np.array(cn), {}), ('t0', 'i32', np.array(T0), {}), ('st', 'i32', I(st), {}), ('fr', 'u8', np.array(fr), {}), ('u', 'i16', np.array(u), {}), ('dt', 'u16', dt, {}), ('cc', 'i32', np.array(cc), {}), ('cuts', 'i32', np.array(cuts), {}),
           ('rn', 'u16', np.array([len(q) for q in R]), {}), ('lc', 'u16', legs[:, 0], {}), ('la', 'u16', legs[:, 1], {}), ('lb', 'u16', legs[:, 2], {}), ('lm', 'i32', legs[:, 3], {}), ('vr', 'u16', I(rows[:, 0]), {}), ('vs', 'u16', rows[:, 1], {}), ('vo', 'u8', rows[:, 2] + 127, {}), ('vt', 'u8', rows[:, 3], {}), ('vh', 'u8', rows[:, 4], {})]
    wd = np.round(np.array(wd) * 10); sec += [('dl', 'u8', wd[:, 0], {}), ('dr', 'u8', wd[:, 1], {})]
    return pack.write(path, meta, sec)


def main(log=print):
    t1 = time.time(); H, A, n0 = load(); X = airport(A, n0, log); A += X; P, nn = pieces(A); log(len(A), 'strips', len(P), 'pieces', nn, 'nodes'); ms = median(P); log(f'inner lanes moved apart on {ms / 1000:.1f} km'); prim, div, mrg, pair = connect(P, nn); log('lane links', len(prim), 'splits', len(div), 'joins', len(mrg)); L = Lanes(P, prim, div, mrg, pair, log); heights(L, A); inside(L, airport.levels, log); heights(L, A); L.speeds(); L.phases(log); D = Demand(L); V, F = balance(L, D, 7, log)
    return H, A, X, n0, L, V, D, F, t1


if __name__ == '__main__':
    H, A, X, n0, L, V, D, F, t1 = main(); P = L.P
    for n, road, o, a, tr, k0 in D.pt:
        q = [k for k, p in enumerate(P) if P[k]['rank'] == 0 and any(r in p['name'] for r in road) and np.hypot(*(p['xz'] - o).T).min() < 60]; print(f'  {n}: AADT {a}, Sunday early afternoon {a * SUNDAY:.0f} an hour; lanes of the model', [[int(F[(k, i)]) for i in range(P[k]['lanes'])] for k in q])
    R, rid, RT, t0 = places(L, V); ty = np.array([v[3] for v in V]); q = conflicts(RT, rid, t0, ty); V, gone = thin(V, q); print(f'{len(q)} pairs touch: {len(gone)} vehicles taken out'); R, rid, RT, t0 = places(L, V); n = [len(state(RT, rid, t0, t)) for t in (0, 300, 700)]
    print(len(V), 'vehicles,', len(R), 'routes, on the road at once', n, 'types', np.bincount([v[3] for v in V]).tolist()); save(OUTF, H, X, n0, L, V); print(f'{time.time() - t1:.0f} s')
    if '--pickle' in sys.argv: import pickle; pickle.dump((L, V, R, rid, RT, t0, np.array([v[3] for v in V]), n0, X, F, [p for p in P]), open(sys.argv[sys.argv.index('--pickle') + 1], 'wb'))
