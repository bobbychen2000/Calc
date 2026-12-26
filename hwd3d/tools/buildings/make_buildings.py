"""data/buildings/facts_laser.json + facts_doors.json + the table below -> data/buildings/buildings.js (generated; two runs give the same bytes).

Rules of docs/phase4_design.md 5.2: outlines, eaves, ridges and rims from the laser survey (shifted by +0.205 / -0.055 m into the FAA frame);
door sides, bays, kinds and use from facts_doors.json; heights of what was built after the survey from shadows or from printed figures.
Laser outlines carry small steps of gutters and noise: a part that is a rectangle to within 3 % gets the rectangle of its long edges (`ring_iou`
says how well it covers the measured outline), any other part loses the steps below 0.9 m.
Everything read by eye on NAIP 2022 / 2024 (public domain) or on the photographs P1 to P8 (docs/phase4_airport.md) stands in this file, with its
picture position where it was read as a pixel.
usage: python3 -I make_buildings.py            (numpy, shapely)"""
import json, math, os, random, re, sys
import numpy as np
from shapely.geometry import Polygon
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from outline import ccw, dejog, iou, rect, simplify   # noqa: E402

HWD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')); D = os.path.join(HWD, 'data', 'buildings')
L = json.load(open(os.path.join(D, 'facts_laser.json'))); B = json.load(open(os.path.join(D, 'facts_doors.json')))
SH = (0.205, -0.055)   # laser frame -> FAA frame (measured on the runway paint; docs/phase4_design.md 1, decision 3)
LB = {b['id']: b for b in L['buildings']}; FB = B['buildings']; W = 'osm:way/'
r2 = lambda v: round(float(v), 2)
R2 = lambda ring: [[r2(p[0]), r2(p[1])] for p in ring]
sh = lambda p: (p[0] + SH[0], p[1] + SH[1])
dirv = lambda h: (math.sin(math.radians(h)), -math.cos(math.radians(h)))
hdg = lambda v: math.degrees(math.atan2(v[0], -v[1])) % 360
srgb = lambda r, g, b: [round(((c / 255 + 0.055) / 1.055) ** 2.4 if c > 10 else c / 255 / 12.92, 3) for c in (r, g, b)]


# ------------------------------------------------------------------------------------------------ outlines
# (js/world/building_kit.js and the tests read the same rules) -> tools/buildings/outline.py

# picture position on a crop (centre, heading that points up, pixels a metre, width and height in metres) -> world. NAIP 2024 leans: a roof point
# lies 0.12 m further east a metre of height (facts A, section 8)
class Pic:
    def __init__(s, cx, cz, up, px, w, h): s.c = (cx, cz); s.u = dirv(up); s.r = dirv(up + 90); s.px, s.w, s.h = px, w, h
    def at(s, X, Y, h=0):
        a, b = X / s.px - s.w / 2, s.h / 2 - Y / s.px; return (s.c[0] + a * s.r[0] + b * s.u[0] - 0.12 * h, s.c[1] + a * s.r[1] + b * s.u[1])


# ------------------------------------------------------------------------------------------------ colours (linear albedo)
GREY = srgb(*B['colours_srgb']['T_hangar_door_and_wall_grey']); RED = srgb(*B['colours_srgb']['T_hangar_fascia_red'])
COAT, WHITE, METAL = [0.72, 0.72, 0.70], [0.66, 0.66, 0.64], [0.58, 0.57, 0.53]
CREAM = srgb(214, 206, 190); ASC = srgb(200, 196, 194); CHAR = srgb(84, 85, 98); LOW = srgb(203, 200, 196); TOWER = srgb(214, 200, 180)
BLUEGREY = srgb(160, 170, 178); CONC = srgb(176, 172, 165); DARK = srgb(62, 60, 60); BASE = srgb(*B['colours_srgb']['signature_base_brown']); BAND = srgb(*B['colours_srgb']['signature_fascia_grey'])
RED = [round(v * 0.88, 3) for v in RED]; FRED = srgb(112, 24, 24); ROOFGREY = srgb(150, 152, 156); TAN = srgb(170, 130, 95); SLATE = srgb(88, 96, 108)
obs = lambda c, why: {'c': c, 'src': 'obs', 'why': why}
inf = lambda c, why: {'c': c, 'src': 'inf', 'why': why}
def mat(wall, roof, trim, pattern='ribbed', seam=0): return {'wall': wall, 'roof': roof, 'trim': trim, 'pattern': pattern, 'seam': seam}
P_ROW = 'photographs P3 to P6'; NAIP = 'NAIP 2024'
M_FQ = lambda roof, seam: mat(obs(GREY, P_ROW), roof, obs(RED, P_ROW + ', NAIP'), seam=seam)
R_COAT = obs(COAT, 'white coating: council reports, NAIP 2024'); R_MET = obs(METAL, 'light grey-beige metal: NAIP 2024')

OUT = []; THINGS = []; LAMPS = []; NOTES = []
CLOSED = {'kind': 'flat'}


def roof_of(p, ring):
    q = p['roof']; prof = [[r2(a), r2(b)] for a, b in q['profile']]; c = sh(q['centre'])
    return {'kind': q['kind'], 'centre': [r2(c[0]), r2(c[1])], 'axis': q['ridge_axis'], 'profile': prof, 'slope': q['slope_along_ridge'] if abs(q['slope_along_ridge']) >= 0.0008 else 0}


def part(p, how='rect', tol=0.9, src='obs', **over):
    raw = [sh(q) for q in p['ring']]; ax = p['roof'].get('ridge_axis')
    if ax is None or how == 'min': m = Polygon(raw).minimum_rotated_rectangle.exterior.coords; e = max(zip(m, list(m)[1:]), key=lambda k: math.dist(*k)); ax = [(e[1][i] - e[0][i]) / math.dist(*e) for i in (0, 1)]
    ring = rect(raw, ax) if how in ('rect', 'min') else dejog(raw, ax, tol) if how == 'dejog' else simplify(raw, tol) if how == 'simplify' else raw
    o = {'ring': R2(ccw(ring)), 'ring_iou': round(iou(raw, ring), 3), 'src': src, 'roof': roof_of(p, ring) if 'profile' in p['roof'] else dict(p['roof'])}
    if p.get('rim'): o['rim_h'] = p['rim']['h']
    if p.get('on_roof'): o['_on'] = [[r2(q['x'] + SH[0]), r2(q['z'] + SH[1]), q['dx'], q['dz'], q['above_roof']] for q in p['on_roof']]
    o.update(over); return o


def top(p):
    q = p['roof']
    if 'crest_h' in q: return q['crest_h']
    ext = 0
    if q.get('slope'): c = np.array(q['centre']); ext = max((np.array(v) - c) @ np.array(q['axis']) * q['slope'] for v in p['ring'])
    return r2(max([h for _, h in q['profile']] + ([p['rim_h']] if p.get('rim_h') else [])) + ext)


def edges(ring):
    """(mid, length, outward heading) of every side of a ring in the order of ccw()"""
    out = []
    for a, b in zip(ring, ring[1:] + ring[:1]):
        l = math.dist(a, b); d = ((b[0] - a[0]) / l, (b[1] - a[1]) / l); out.append((((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), l, hdg((d[1], -d[0]))))
    return out


def side(ring, h, c=None):
    """the side that faces heading h (nearest to c when several do)"""
    E = [e for e in edges(ring) if abs((e[2] - h + 180) % 360 - 180) < 12]
    if not E: raise SystemExit(f'no side faces {h}: {[round(e[2]) for e in edges(ring)]}')
    def off(e): a = dirv(e[2] - 90); n = dirv(e[2]); v = (c[0] - e[0][0], c[1] - e[0][1]); return abs(v[0] * n[0] + v[1] * n[1]) + max(0, abs(v[0] * a[0] + v[1] * a[1]) - e[1] / 2)
    return min(E, key=off) if c is not None else max(E, key=lambda e: e[1])


def on_side(ring, h, c):
    """c moved square onto the side that faces h"""
    m, l, hh = side(ring, h, c); a = dirv(hh - 90); t = (c[0] - m[0]) * a[0] + (c[1] - m[1]) * a[1]
    return (m[0] + a[0] * t, m[1] + a[1] * t), t, l, hh


def at_side(ring, h, u, c=None):
    """point of the side that faces h, u metres to the right of its middle, seen from outside"""
    m, l, hh = side(ring, h, c); a = dirv(hh - 90); return (m[0] + a[0] * u, m[1] + a[1] * u)


class Bld:
    def __init__(s, id, name, kind, use, parts, m, gy=None, since=None, src='obs', **kw):
        s.o = {'id': id, 'name': name, 'kind': kind, 'use': use, 'src': src, 'ground_y': gy, 'mat': m, 'parts': parts}
        if since: s.o['exists_since'] = since
        s.o.update(kw)
        for i, p in enumerate(parts): p['h'] = top(p)
        s.o['height_m'] = max(p['h'] for p in parts)
        on = []
        for p in parts: on += p.pop('_on', [])
        if on: s.o['on_roof'] = on
        OUT.append(s.o); s.n = 0

    def door(s, pi, h, c, w, hgt, kind, src, conf, leaves=1, mount='wall', **kw):
        ring = s.o['parts'][pi]['ring']; q, t, l, hh = on_side(ring, h, c); s.n += 1
        lim = l / 2 - w / 2
        if abs(t) > lim + 0.02 and mount != 'rail':   # moved along the wall until it fits: said in the data
            t2 = max(-lim, min(lim, t)); a = dirv(hh - 90); q = (q[0] + a[0] * (t2 - t), q[1] + a[1] * (t2 - t)); kw['moved'] = r2(t2 - t); NOTES.append(f"{s.o['id']} door {s.n}: moved {t2 - t:+.2f} m along the wall")
        s.o.setdefault('doors', []).append({'id': f"{s.o.get('letter') or s.o['id'].split('/')[-1].split(':')[-1]}/{s.n}", 'part': pi, 'kind': kind, 'side_hdg': round(hh, 1), 'c': [r2(q[0]), r2(q[1])], 'w': r2(w), 'h': r2(hgt), 'leaves': leaves, 'mount': mount, 'open': 0, 'src': src, 'conf': conf, **kw})

    def man(s, pi, h, u, src='inf', c=None, **kw):
        q = at_side(s.o['parts'][pi]['ring'], h, u, c); s.door(pi, h, q, 0.95, 2.1, 'man', src, 0.6 if src == 'inf' else 1, **kw)

    def win(s, pi, h, u0, u1, y0, y1, pane, src='inf', rows=1, c=None, **kw):
        q = at_side(s.o['parts'][pi]['ring'], h, (u0 + u1) / 2, c)
        s.o.setdefault('windows', []).append({'part': pi, 'side_hdg': round(side(s.o['parts'][pi]['ring'], h, c)[2], 1), 'c': [r2(q[0]), r2(q[1])], 'w': r2(u1 - u0), 'y': [y0, y1], 'pane': pane, 'rows': rows, 'src': src, **kw})

    def canopy(s, pi, h, u, w, deep, y, col='trim', src='inf', c=None, **kw):
        q = at_side(s.o['parts'][pi]['ring'], h, u, c)
        s.o.setdefault('canopies', []).append({'part': pi, 'side_hdg': round(side(s.o['parts'][pi]['ring'], h, c)[2], 1), 'c': [r2(q[0]), r2(q[1])], 'w': w, 'deep': deep, 'y': y, 'col': col, 'src': src, **kw})

    def sky(s, pts, along, across, src='obs', kind='skylight'):
        """sky lights: world places of their middles, size along the ridge and across it"""
        s.o.setdefault('skylights', []).append({'at': R2(pts), 'along': along, 'across': across, 'kind': kind, 'src': src})

    def lamp(s, pi, h, u, y, out, src='inf', c=None):
        r = s.o['parts'][pi]['ring']; q = at_side(r, h, u, c); n = dirv(side(r, h, c)[2]); LAMPS.append([r2(q[0] + n[0] * out), r2(y), r2(q[1] + n[1] * out), 'wall flood', src, s.o['id'], round(side(r, h, c)[2], 1)])


def lb(k, name=None): return LB[(W + k) if k.isdigit() else k]
def fb(k): return FB[k]


# ================================================================================================ hangar rows A to Q
ROWS = dict(A='204797810', B='204797800', C='204797809', D='204797811', E='204797807', F='204797802', G='204797812', H='204797799', I='204797801', J='204797803', K='204797813', L='204797808', M='204797806', N='204795468', O='204795472', P='204795473', Q='204795470')
for letter, k in ROWS.items():
    b, f = lb(k), fb(k); red = letter in 'FGHIJKLMNOPQ'; ps = [part(b['parts'][0])]
    if letter == 'E': ps.append(part(b['parts'][1]))
    p = ps[0]; rim = p.get('rim_h'); big = letter == 'Q'
    # the band: its lower edge was seen at 3.9 m on H and I (laser, a line 0.5 m in front of the wall); above the 12 ft 5 in doors elsewhere
    band = None
    if red: band = {'h0': 4.25 if big else 3.9, 'h1': rim, 'out': 0.5, 'sides': 'all', 'src': 'obs' if letter in 'HI' else 'inf', 'why': 'laser: line 0.5 m in front of the wall at 3.9 m' if letter in 'HI' else 'as measured on H and I, above the door height of the city sheet'}
    elif letter in 'BCDE': band = {'h0': 3.9, 'h1': rim, 'out': 0.3, 'sides': 'long', 'src': 'inf', 'why': 'rim along both long sides from the laser; its lower edge above the door height of the city sheet'}
    roof = R_MET if letter in 'NOPQ' else obs(srgb(188, 186, 180), 'grey roof: NAIP 2024') if letter == 'A' else R_COAT
    m = M_FQ(roof, 0.6 if letter in 'NOPQA' else 0) if red else mat(inf(GREY, 'no photograph found: the grey of rows F to Q'), roof, inf([0.40, 0.40, 0.39], 'no red edge on NAIP'), seam=0.6 if letter == 'A' else 0)
    o = Bld(b['id'], b['name'], 't_hangar_row', f['use'], ps, m, b['ground_y'], letter=letter, band=band, year=f['year_built'])
    for g in f['doors']:
        for c in g['centres_xz']:
            o.door(0, g['side_hdg'], c, g['width_m'], g['height_m'], 't_sliding', 'inf', g['conf'], 4)
    u = b['parts'][0]['roof']['ridge_axis']; ax = f['axis_hdg']; c0 = Polygon(ps[0]['ring']).centroid.coords[0]
    if letter == 'E': c0 = Polygon(ps[0]['ring'] ).union(Polygon(ps[1]['ring'])).centroid.coords[0]
    N = dirv(ax)
    pos = lambda s, h, half: (c0[0] + N[0] * s + dirv(h)[0] * half, c0[1] + N[1] * s + dirv(h)[1] * half)
    half = side(ps[0]['ring'], f['doors'][0]['side_hdg'])[1]
    for hb in f.get('half_bays', []):
        h = float(re.search(r'hdg (\d+)', hb['half']).group(1)); q = pos(hb['s'], h, 8)
        o.door(0, h, q, 0.95, 2.1, 'man', 'inf', 0.7, room=True)
        if letter in 'NOPQ':
            a = dirv(h - 90); o.door(0, h, (q[0] + a[0] * 2.2, q[1] + a[1] * 2.2), 2.4, 2.4, 'sliding', 'inf', 0.6, 2, room=True)
    if letter == 'E':
        e = f['executive_bay']; q = pos(sum(e['s']) / 2, 120, 8)
        o.door(1, 120, q, 14.3, e['door_m'][1], 'sliding', 'inf', 0.5, 4, why='size of the bay from the city sheet; which of the two sides is not known')
    if letter == 'M':   # airport maintenance: end bay and the half bay beside it, 208 m2
        s = sum(f['maintenance_bay']['s']) / 2
        for h in (60, 240): o.door(0, h, pos(s, h, 8), 7.0, 3.6, 'overhead', 'inf', 0.5, why='maintenance bay of the airport: use from the master plan, doors not seen')
    if letter == 'A':
        s = sum(f['office_end']['s']) / 2
        for h in (120, 300): o.man(0, h, 0, c=pos(s, h, 5)); d = o.o['doors'][-1]; q, *_ = on_side(ps[0]['ring'], h, pos(s, h, 5)); d['c'] = R2([q])[0]; d['why'] = 'offices at the northern end'
        for h in (120, 300):
            q0 = pos(s - 2.6, h, 5); q, t, *_ = on_side(ps[0]['ring'], h, q0); o.win(0, h, t - 0.9, t + 0.9, 1.0, 2.1, 0.9); q, t, *_ = on_side(ps[0]['ring'], h, pos(s + 2.6, h, 5)); o.win(0, h, t - 0.9, t + 0.9, 1.0, 2.1, 0.9)
    # one mark a bay on each half of the roof, over the middle of its door (facts B: a comb of equal steps fitted to NAIP); drawn from the doors, not listed one by one
    if letter in 'NOPQ': o.o['skylights'] = [{'bays': 2.9, 'along': 0.9, 'across': 3.2, 'kind': 'skylight', 'src': 'obs'}]   # 3.2 x 0.9 m, 2.9 m from the ridge: NAIP 2024
    elif letter != 'A': o.o['skylights'] = [{'bays': 2.6, 'along': 0.45, 'across': 0.45, 'kind': 'vent', 'src': 'obs'}]     # rows with a coated roof show a small dark vent
    for g in f['doors']:   # small floodlights on the band: seen on photographs of F and of one more row; their places are a rule
        for i, c in enumerate(g['centres_xz']):
            q, t, *_ = on_side(ps[0]['ring'], g['side_hdg'], c); o.lamp(0, g['side_hdg'], t + g['width_m'] / 2, (band['h0'] + 0.45) if band else 2.85, 0.18, 'inf') if i % 2 == 0 else None
    o.o['letter_on'] = [r2(ax), r2((ax + 180) % 360)]; o.o['letter_src'] = 'obs' if letter == 'P' else 'inf'


# ================================================================================================ city box hangars, shelter
def grid(pic, xs, ys, h=5): return [pic.at(x, y, h) for x in xs for y in ys]


for k, tag, red in (('204795471', 'EX1', False), ('204797804', 'EX2', True)):
    b, f = lb(k), fb(k); p = part(b['parts'][0])
    trim = obs(RED, 'red edge: NAIP 2024') if red else obs(WHITE, 'white edge: NAIP 2024')
    band = {'h0': 5.05, 'h1': p['rim_h'], 'out': 0.5, 'sides': 'all', 'src': 'obs', 'why': 'laser: line 0.5 m in front of the wall at 5.0 m'}
    o = Bld(b['id'], f"Hangar {tag} ({f['name']})", 'box_hangar', f['use'], [p], mat(inf(GREY, 'as the rows beside it'), R_COAT, trim), b['ground_y'], letter=None, band=band, year=f['year_built'])
    for g in f['doors']:
        l = side(p['ring'], g['side_hdg'])[1]; n = len(g['centres_xz']); w = min(g['width_m'], (l - 1.0) / n - 0.45)   # 60 ft openings side by side leave no room for posts: 17.5 and 17.8 m drawn
        for c in g['centres_xz']: o.door(0, g['side_hdg'], c, w, 4.88, 'sliding', 'inf', g['conf'], 6, w_sheet=g['width_m'])
        for i, c in enumerate(g['centres_xz']): t = on_side(p['ring'], g['side_hdg'], c)[1]; o.lamp(0, g['side_hdg'], t, 5.6, 0.18)
    for h in (330, 150): o.man(0, h, -9); o.man(0, h, 9)

b = lb('204800995'); S = Pic(-475, -540, 330, 14, 90, 70)
o = Bld(b['id'], 'Aircraft maintenance shelter', 'building', 'City of Hayward: shelter for owner maintenance, wash rack beside it', [part(b['parts'][0])], mat(inf(GREY, 'as the rows beside it'), obs(METAL, NAIP), obs(RED, 'red edge: NAIP 2024'), seam=0.6), b['ground_y'], band={'h0': 4.7, 'h1': 6.33, 'out': 0.35, 'sides': 'all', 'src': 'inf', 'why': 'rim from the laser, lower edge below the eaves'}, year=1988)
for c in ((-485.4, -538.0),):   # two aircraft stand in it (plan of 2002): the long side towards the hangars is taken as open
    pass
o.door(0, 60, at_side(o.o['parts'][0]['ring'], 60, -7.3), 13.6, 4.6, 'open_bay', 'inf', 0.5, 0, why='shelter for two aircraft (city plan of 2002); open sides not seen on any picture')
o.door(0, 60, at_side(o.o['parts'][0]['ring'], 60, 7.3), 13.6, 4.6, 'open_bay', 'inf', 0.5, 0, why='as above')
o.sky(grid(S, (494, 532, 570), (371, 476, 577, 683)), 0.6, 2.6)

# ================================================================================================ Hayward Hangars
b, f = lb('971132675'), fb('971132675')
M_HH = mat(obs(BLUEGREY, 'company pictures'), obs(COAT, NAIP), obs(RED, 'red eave trim: company pictures'), seam=0.6)
o = Bld(b['id'], f['name'], 'box_hangar', f['use'], [part(b['parts'][0])], M_HH, b['ground_y'], year=f['year_built'], eave_trim=0.32)
for g in f['doors']:
    for c in g['centres_xz']: o.door(0, g['side_hdg'], c, 12.0, 4.88, 'bifold', 'obs', 1, 1, wicket=True, fold=2.44); t = on_side(o.o['parts'][0]['ring'], g['side_hdg'], c)[1]; o.lamp(0, g['side_hdg'], t + 6.35, 5.4, 0.2)
f = FB['new:hayward_hangars_A']; ring = f['ring']; m, l, h = side(ccw([tuple(p) for p in ring]), 120); u = dirv(30); c = np.mean(ring, 0)
hw = [r2(-dirv(120)[0] * 0 + 13.72)]
pA = {'ring': R2(ccw([tuple(p) for p in ring])), 'src': 'obs', 'ring_src': f['ring_src_note'], 'roof': {'kind': 'gable', 'centre': R2([c])[0], 'axis': [round(u[0], 4), round(u[1], 4)], 'profile': [[-13.72, 6.3], [0, 7.15], [13.72, 6.3]], 'slope': 0, 'src': 'inf', 'why': 'height and slope of Building B: same company, same door height'}}
o = Bld('new:hayward_hangars_A', f['name'], 'box_hangar', f['use'], [pA], M_HH, None, since=2025, eave_trim=0.32, year=2025)
for g in f['doors']:
    for c in g['centres_xz']: o.door(0, g['side_hdg'], c, 14.4, 4.88, 'one_piece', 'obs', 0.95, 1, wicket=True); t = on_side(pA['ring'], g['side_hdg'], c)[1]; o.lamp(0, g['side_hdg'], t + 7.6, 5.4, 0.2)
b, f = lb('204801545'), fb('204801545')
o = Bld(b['id'], f['name'], 'box_hangar', 'private hangar', [part(b['parts'][0])], mat(inf(WHITE, 'white roof edge on NAIP; walls not seen'), obs(COAT, NAIP), inf(WHITE, 'as the roof'), seam=0.6), b['ground_y'], eave_trim=0.25)
o.door(0, 181.5, (244.75, -226.0), 24.0, 4.40, 'sliding', 'obs', 0.97, 6, mount='rail', rail={'h': 4.52, 'past': [3.95, 3.95], 'src': 'obs'}, why='rail past both corners at 4.52 m (laser), concrete apron on this side (NAIP)')
o.man(0, 1.5, 6); o.win(0, 1.5, -9, -5.4, 1.1, 2.2, 1.2); o.win(0, 91.5, -6, 4.8, 1.1, 2.2, 1.2)
for q, why in (('lidar:annex_244_w', 'west'), ('lidar:annex_244_e', 'east')):
    b = LB[q]; p = part(b['parts'][0], 'min')
    pr = p['roof']; pr.update(kind='flat', profile=[[-9, 2.45 if why == 'west' else 2.82], [9, 2.45 if why == 'west' else 2.82]], slope=0)
    Bld(b['id'], b['name'], 'annex', 'small building beside the hangar', [p], mat(inf(WHITE, 'not seen'), obs(ROOFGREY, NAIP), inf(WHITE, 'not seen'), 'plain'), b['ground_y'])

# ================================================================================================ Ascend: four buildings with 15 large doors
M_ASC = mat(obs(ASC, 'photograph P8'), obs(COAT, NAIP), obs(RED, 'red roof edge: photograph P8, NAIP'), 'panel')
BIG = 'laser: fold of the closed door at 5.0 to 5.3 m; full height twice the fold [inf]'
b, f = lb('204801541'), fb('204801541'); p = part(b['parts'][0]); ev = b['door_evidence'][0]
o = Bld(b['id'], f['name'], 'box_hangar', 'corporate hangars', [p], M_ASC, b['ground_y'], year=2003, eave_trim=0.45)
f0, al = sh(ev['facade_from']), ev['along']
for q in ev['bays']:
    s = (q['from_m'] + q['to_m']) / 2; o.door(0, 150, (f0[0] + al[0] * s, f0[1] + al[1] * s), q['width'], 10.0, 'bifold', 'obs', 1, 1, fold=q['fold_h'], ledge=q['ledge_reach'], h_src='inf', why=BIG)
def entrance(o, pi, h, u, chord=None, deep=2.8, y=8.4, c=None, src='obs'):
    """glass front, two red canopies (NAIP), windows left and right [inf], and the curved sun shade where the laser saw one"""
    for s in (-1, 1): o.canopy(pi, h, u + s * 2.1, 2.6, 1.5, 3.05, 'red', src, c=c)
    o.win(pi, h, u - 3.6, u + 3.6, 0.05, 2.7, 1.2, src='inf', c=c, glass_door=True)
    if chord: o.canopy(pi, h, u, chord, deep, y, 'frame', 'obs', c=c, arch=True)
for a in b['entrance_arches']['list']:
    _, t, *_ = on_side(p['ring'], 330, sh(a['middle'])); entrance(o, 0, 330, t, a['chord'], a['depth'], a['h'])
    for s in (-1, 1): o.win(0, 330, t + s * 11 - 7, t + s * 11 + 7, 6.6, 8.8, 1.75, src='inf', why='dark window band high on the walls: photograph P8 on the other buildings')
ASCW = 'photograph P8: dark band high on the wall'
b, f = lb('204802919'), fb('204802919'); p0, p1 = part(b['parts'][0]), part(b['parts'][1], 'dejog', 2.5)
u1 = b['parts'][0]['roof']['ridge_axis']
q = [sh(v) for v in ([86.08, -465.41], [115.13, -415.58], [131.45, -425.10], [102.50, -475.05])]; p1['ring'] = R2(ccw(rect(q, u1))); p1['ring_iou'] = round(iou([sh(v) for v in b['parts'][1]['ring']], p1['ring']), 3)
# the two parts share a wall: the second begins at the first
e = side(p0['ring'], 150, tuple(np.mean(p1['ring'], 0)))
o = Bld(b['id'], f['name'], 'box_hangar', 'corporate hangars', [p0, p1], M_ASC, b['ground_y'], year=2006, eave_trim=0.45)
g = f['doors'][0]
for c, w in zip(g['centres_xz'], g['width_m']):
    pi = 1 if abs(side(p1['ring'], 60, c)[0][0] - c[0]) + abs(side(p1['ring'], 60, c)[0][1] - c[1]) < 32 and on_side(p1['ring'], 60, c)[1] == max(-30, min(30, on_side(p1['ring'], 60, c)[1])) and abs(on_side(p1['ring'], 60, c)[1]) < side(p1['ring'], 60, c)[1] / 2 - 4 else 0
    l = side(o.o['parts'][pi]['ring'], 60, c)[1]; o.door(pi, 60, c, min(w, 22.0 if pi else 24.0), 10.0, 'bifold', 'obs', 0.95, 1, fold=5.0, h_src='inf', why='four lead-in lines (NAIP); height as on the hall beside it')
o.door(0, 330, sh([38.0, -499.5]), 25.5, 10.0, 'bifold', 'obs', 1, 1, fold=5.0, open=1, h_src='inf', why='open leaf 25.5 x 4 m on NAIP 2022 and 2024')
o.win(0, 240, -14.0, 8.0, 6.5, 8.9, 1.85, src='obs', why=ASCW); o.win(1, 240, 2.5, 13.5, 6.5, 8.9, 1.85, src='obs', why=ASCW); o.win(1, 240, 15.0, 27.0, 6.5, 8.9, 1.85, src='obs', why=ASCW)
a = b['entrance_arches']['list'][0]; _, t, *_ = on_side(p0['ring'], 150, sh(a['middle'])); entrance(o, 0, 150, t, a['chord'], a['depth'], a['h']); o.win(0, 150, t - 1.6, t + 1.6, 4.4, 6.6, 1.6, src='obs', frame='red', why='red window over the entrance: photograph P8')
b, f = lb('204802917'), fb('204802917')
o = Bld(b['id'], f['name'], 'box_hangar', 'corporate hangars', [part(b['parts'][0])], M_ASC, b['ground_y'], year=2006, eave_trim=0.45)
g = f['doors'][0]
for c, w in zip(g['centres_xz'], g['width_m']): o.door(0, 240, c, w, 10.0, 'bifold', 'obs', 0.95, 1, fold=5.0, h_src='inf', why='three lead-in lines (NAIP); height as on the hall beside it')
A = Pic(45, -505, 330, 7, 230, 170)
_, t, *_ = on_side(o.o['parts'][0]['ring'], 60, A.at(1396, 910, 3)); entrance(o, 0, 60, t)
for s in (-1, 1): o.win(0, 60, t + s * 20 - 12, t + s * 20 + 12, 6.6, 8.8, 1.85, src='inf', why='a dark window band high on the street side')
b, f = lb('204802918'), fb('204802918')
o = Bld(b['id'], f['name'], 'box_hangar', 'corporate hangar', [part(b['parts'][0])], M_ASC, b['ground_y'], year=2006, eave_trim=0.45)
o.door(0, 330, f['doors'][0]['centres_xz'][0], 20.0, 7.6, 'bifold', 'inf', 0.85, 1, fold=3.8, h_src='inf', why='one lead-in line (NAIP); the other long side is a garden; height below the eaves of 9.1 m')
o.win(0, 240, -7.6, 7.6, 4.8, 7.3, 1.9, src='obs', why=ASCW); o.man(0, 150, 14); o.canopy(0, 60, 0, 2.6, 1.5, 3.05, 'red', 'obs'); o.man(0, 60, 0)

# ================================================================================================ Parkavion
K = Pic(190, -260, 30, 7, 230, 210)
b, f = lb('204801544'), fb('204801544')
o = Bld(b['id'], f['name'], 'box_hangar', f['use'], [part(b['parts'][0])], mat(obs(CREAM, 'photographs P1, P2'), obs(COAT, NAIP), obs(WHITE, 'photograph P1'), seam=0.6), b['ground_y'], eave_trim=0.3)
for g in f['doors']:
    for c in g['centres_xz']: o.door(0, g['side_hdg'], c, 16.4, 5.0, 'sliding', 'obs', g['conf'], 5, h_src='inf', why='sliding leaves side by side along the whole wall (photographs P1, P2); height below the eaves of 5.7 m')
o.sky(grid(K, (31, 87, 139, 190), (511, 627, 721, 772, 869, 986)), 0.9, 3.0)
for h in (30, 210): o.man(0, h, 10); o.man(0, h, -6)
b, f = lb('204801537'), fb('204801537')
ps = [part(b['parts'][0]), part(b['parts'][1], 'dejog', 1.6), part(b['parts'][2], 'min')]; ps[1]['roof'].update(kind='flat', profile=[[-22, 3.7], [22, 3.7]], slope=0); ps[2]['roof'].update(kind='flat', profile=[[-5, 3.15], [5, 3.15]], slope=0)
o = Bld(b['id'], f['name'], 'box_hangar', 'hangar with offices in front', ps, mat(obs(WHITE, 'photograph P1, 2007'), obs(COAT, NAIP), obs(WHITE, 'photograph P1'), seam=0.6), b['ground_y'], eave_trim=0.3)
o.o['parts'][1]['mat'] = mat(inf(CREAM, 'offices, not seen'), obs(ROOFGREY, 'grey flat roof: NAIP 2024'), inf(WHITE, 'not seen'), 'plaster')
o.door(0, 120, f['doors'][0]['centres_xz'][0], 24.0, 5.0, 'sliding', 'inf', 0.5, 6, h_src='inf', why=f['doors'][0].get('evidence', '') + '; the other candidate is the side of 210')
o.sky(grid(K, (595, 653, 704, 762), (372, 413, 487, 527)), 0.9, 3.0)
o.win(1, 30, -17, -4, 1.0, 2.4, 1.3); o.win(1, 30, 1, 14, 1.0, 2.4, 1.3); o.man(1, 30, -1.5); o.win(1, 300, -4, 4, 1.0, 2.4, 1.3); o.man(0, 210, 8)

# ================================================================================================ jet centre: east ramp
E_ = Pic(440, -100, 333, 9, 170, 170)
def vents(o, pts): o.sky([sh(p) for p in pts], 0.8, 0.8, 'obs', 'ridge_vent')
b, f = lb('204798811'), fb('204798811')
o = Bld(b['id'], f['name'], 'box_hangar', 'jet centre hangar', [part(b['parts'][0])], mat(obs(WHITE, NAIP), obs([0.62, 0.62, 0.58], NAIP), inf(WHITE, 'as the walls'), seam=0.6), b['ground_y'], eave_trim=0.2)
o.door(0, 333, (366.86, -222.22), 21.0, 3.95, 'sliding', 'inf', 0.85, 6, mount='rail', rail={'h': 4.07, 'past': [0, 5.15], 'src': 'obs'}, why='rail at 4.07 m that runs 5.15 m past the western corner on this side (laser, NAIP), lead-in line to its middle (NAIP 2022). Facts B gave 243 after a concrete pad; that pad is the floor of a building that is gone, and the eaves on 243 are only 3.7 m high')
o.man(0, 243, 6); vents(o, [(371.4, -213.5), (375.9, -204.9)]); o.o.pop('on_roof', None)
b, f = lb('204798810'), fb('204798810')
o = Bld(b['id'], f['name'], 'box_hangar', 'jet centre hangar', [part(b['parts'][0])], mat(obs(WHITE, NAIP), obs([0.62, 0.62, 0.58], NAIP), inf(WHITE, 'as the walls'), seam=0.6), b['ground_y'], eave_trim=0.2)
o.door(0, 243, (390.82, -148.72), 17.4, 5.40, 'sliding', 'obs', 0.97, 6, mount='rail', rail={'h': 5.57, 'past': [2.75, 3.55], 'src': 'obs'}, h_src='obs', why='rail at 5.57 m past both corners (laser, NAIP)')
o.man(0, 63, 5); o.win(0, 63, -5, -2.6, 1.1, 2.2, 1.2); vents(o, [(410.1, -159.2), (398.8, -153.4)]); o.o.pop('on_roof', None)
V = Pic(430, -185, 333, 24, 50, 50)
b, f = lb('204798813'), fb('204798813')
o = Bld(b['id'], f['name'], 'box_hangar', 'private hangar', [part(b['parts'][0])], mat(inf(WHITE, 'not seen'), obs([0.62, 0.66, 0.68], 'light blue-grey metal: NAIP'), inf(WHITE, 'not seen'), seam=0.6), b['ground_y'], eave_trim=0.25)
o.door(0, 243, f['doors'][0]['centres_xz'][0], 13.0, 4.5, 'sliding', 'inf', 0.55, 4, h_src='inf', why='canopy or rail beam along this end (NAIP); the other candidate is the side of 333')
o.sky([V.at(x, y - 1204, 6) for x in (362, 480, 657, 778) for y in (1710, 1818, 1908)] + [V.at(778, y - 1204, 6) for y in (1660, 1752, 1860, 1942)], 0.45, 3.2)
o.canopy(0, 243, 4.6, 5.0, 2.4, 3.4, 'grey', 'obs', why='white and dark roof in front of the corner: NAIP 2022, 2024'); o.win(0, 153, -10, 2, 1.0, 2.2, 1.2); o.man(0, 153, 5)
b, f = lb('204800994'), fb('204800994')
o = Bld(b['id'], f['name'], 'box_hangar', 'jet centre hangar', [part(b['parts'][0])], mat(obs(CREAM, 'photograph P10 at dusk'), obs(COAT, NAIP), obs(CREAM, 'photograph P10'), seam=0.6), b['ground_y'], eave_trim=0.3)
o.door(0, 153, f['doors'][0]['centres_xz'][0], 24.0, 6.2, 'sliding', 'inf', 0.9, 6, h_src='inf', why='ramp on this side only; height below the eaves of 7.4 m')
b = LB['lidar:fbo_ne_east']; q = part(b['parts'][0], 'dejog', 3.0); q['roof'].update(kind='flat', profile=[[-20, 3.27], [20, 3.27]], slope=0)
o.o['parts'].append(q); q['h'] = 3.91; q['mat'] = mat(obs(CREAM, 'photograph P10'), obs(COAT, NAIP), obs(CREAM, 'photograph P10'), 'plaster')
q['id'] = b['id']
for u in (-11, -6.5, 6.5, 11): o.win(1, 63, u - 0.7, u + 0.7, 1.0, 2.0, 1.4, src='obs', why='four small windows on the street end: photograph P10')
o.man(1, 63, 0, 'obs')
b, f = lb('971132674'), fb('971132674'); L0 = LB['lidar:fbo_ne_lounge']
o = Bld(b['id'], f['name'], 'box_hangar', 'fixed-base operator: hangar and terminal', [part(b['parts'][0])], mat(obs(srgb(196, 198, 200), 'light grey ribbed metal: company text'), obs(COAT, NAIP), inf(DARK, 'approved drawing'), seam=0.6), b['ground_y'], since=2017, eave_trim=0.3)
o.door(0, 153, f['doors'][0]['centres_xz'][0], 46.0, 8.53, 'sliding', 'obs', 0.95, 8, h_src='obs', w_src='inf', why='28 ft high, leaves about 6 m wide (press text); width [inf]')
o.win(0, 333, -24, 24, 7.6, 8.8, 2.0, src='obs', place_src='inf', why='a window band: company text; place [inf]'); o.man(0, 333, 20); o.man(0, 333, -20)
tr = [tuple(p) for p in f['terminal_ring']]; M_T = mat(inf(srgb(205, 205, 203), 'drawing looked at only'), obs(COAT, NAIP), inf(DARK, 'drawing looked at only'), 'plaster')
lo, hi = part(L0['parts'][0], 'simplify', 0.9), part(L0['parts'][1], 'min'); lo['roof'].update(kind='flat', profile=[[-9, 3.9], [9, 3.9]], slope=0); hi['roof'].update(kind='flat', profile=[[-9, 7.3], [9, 7.3]], slope=0)
t3 = part(L0['parts'][2], 'min'); t3['roof'].update(kind='flat', profile=[[-9, 3.88], [9, 3.88]], slope=0)
o = Bld(L0['id'], 'APP Jet Center, terminal', 'fbo_building', 'terminal of the fixed-base operator', [lo, hi, t3], M_T, L0['ground_y'], since=2017, note='raised hall with a lower wing on each side; two storeys of glass at the entrance (approved drawing, looked at only)')
o.win(1, 243, -4.2, 4.2, 0.05, 6.6, 1.4, rows=4, src='inf', glass_door=True, why='two storeys of glass at the entrance: approved drawing'); o.win(0, 243, -5.0, 3.6, 0.9, 2.9, 1.4); o.win(0, 153, -4, 4, 0.9, 2.9, 1.4)
for q in L0['parts'][3:]:
    p = part(q, 'min'); THINGS.append({'id': 'canopy:app_' + str(len(THINGS)), 'kind': 'canopy', 'ring': p['ring'], 'h': 2.82, 'thick': 0.25, 'col': DARK, 'src': 'obs', 'solid': False})
b, f = lb('204800996'), fb('204800996')
o = Bld(b['id'], f['name'], 'box_hangar', 'private hangar', [part(b['parts'][0])], {**mat(obs(CHAR, 'photograph P7'), obs(COAT, NAIP), obs(CREAM, 'photograph P7'), seam=0.6), 'low': {'c': LOW, 'h': 4.9, 'src': 'obs', 'why': 'photograph P7: cream ribs below, charcoal above'}}, b['ground_y'], since=2004, eave_trim=0.25)
o.door(0, 243, f['doors'][0]['centres_xz'][0], 37.0, 7.2, 'sliding', 'obs', 0.97, 8, h_src='inf', col=LOW, why='leaves to both sides under a stepped front wall: photograph P7; height below the measured eaves')
o.o['stepped_front'] = {'side_hdg': 243, 'steps': 5, 'rise': 0.55, 'src': 'obs', 'why': 'photograph P7: front wall with a stepped top; number and height of the steps by eye'}
for u in (-24, -12, 0, 12, 24):
    o.win(0, 153, u - 2.6, u + 2.6, 6.0, 7.6, 1.73, src='obs', why='groups of three windows high on the side wall: photograph P7; places by eye')
    o.win(0, 333, u - 2.6, u + 2.6, 6.0, 7.6, 1.73, src='inf', why='as on the other side')
o.man(0, 153, -28); o.canopy(0, 63, -12.3, 4.0, 1.2, 3.0, 'red', 'obs', why='red edge at the street end: NAIP 2024'); o.win(0, 63, -15, -9.6, 0.05, 2.6, 1.35, glass_door=True); o.canopy(0, 63, 6, 6.0, 1.2, 3.0, 'red', 'obs', why='as above'); o.win(0, 63, 3, 9, 0.9, 2.6, 1.5)
for i in range(5): o.lamp(0, 243, -20 + 10 * i, 8.9, 0.35, 'obs')
b, f = lb('204800997'), fb('204800997'); q = b['parts'][0]
p = part(q); o = Bld(b['id'], f['name'], 'box_hangar', 'private hangar', [p], mat(inf(CREAM, 'as the hangar beside it'), obs(srgb(212, 208, 198), 'beige metal: NAIP 2024'), inf(CREAM, 'as the walls'), seam=0.6), b['ground_y'], eave_trim=0.25)
o.door(0, 153, f['doors'][0]['centres_xz'][0], 18.0, 4.5, 'sliding', 'inf', 0.6, 4, h_src='inf', why='new asphalt strip along this wall (NAIP); 0.3 m below the measured eaves at its low end'); o.sky(grid(E_, (895, 940, 1008, 1053), (1356, 1381, 1421, 1446)), 0.45, 3.0)
o.win(0, 63, -4, 4, 1.0, 2.2, 1.35); o.man(0, 63, 5.6)
b, f = lb('204800998'), fb('204800998'); q = part(b['parts'][1], 'min'); q['roof'].update(kind='flat', profile=[[-5, 2.47], [5, 2.47]], slope=0)
o = Bld(b['id'], f['name'], 'box_hangar', 'private hangar', [part(b['parts'][0]), q], mat(obs(CREAM, 'photograph P10 at dusk'), obs(WHITE, NAIP), obs(CREAM, 'photograph P10'), seam=0.6), b['ground_y'], eave_trim=0.2)
o.door(0, 243, (431.69, -42.93), 19.6, 4.35, 'sliding', 'obs', 0.98, 6, mount='rail', rail={'h': 4.46, 'past': [3.55, 3.55], 'src': 'obs'}, h_src='obs', why='rail at 4.46 m on struts past both corners (laser: one corner; NAIP 2024: both)')
o.win(0, 153, 4, 7.6, 1.1, 2.2, 1.2); vents(o, [(446.1, -50.3), (440.6, -47.7)]); o.o.pop('on_roof', None)
b = LB['lidar:annex_440_e']; p = part(b['parts'][0], 'min'); p['roof'].update(kind='flat', profile=[[-9, 2.58], [9, 2.58]], slope=0)
Bld(b['id'], b['name'], 'annex', 'canopy or store on the back wall', [p], mat(inf(srgb(196, 120, 80), 'orange-brown edge: NAIP 2024'), obs(ROOFGREY, NAIP), inf(WHITE, 'not seen'), 'plain'), b['ground_y'])
f = FB['new:app_hangar_2026']; ring = ccw([tuple(p) for p in f['ring']]); c = np.mean(ring, 0); u = dirv(152.6)
p = {'ring': R2(ring), 'src': 'obs', 'ring_src': f['ring_src_note'], 'roof': {'kind': 'gable', 'centre': R2([c])[0], 'axis': [round(u[0], 4), round(u[1], 4)], 'profile': [[-30.48, 10.52], [0, 13.18], [30.48, 10.52]], 'slope': 0, 'src': 'obs', 'why': f['height_src_note']}}
o = Bld('new:app_hangar_2026', f['name'], 'box_hangar', 'jet centre hangar', [p], mat(inf(srgb(196, 198, 200), 'as the main hangar of the same company'), obs(METAL, 'metal roof: council report'), inf(DARK, 'as the main hangar'), seam=0.6), None, since=2026, eave_trim=0.3, replaces='osm:way/204803615', note='the roof stood on every satellite picture from September 2026 on; whether doors and walls were finished is not known [inf]')
o.door(0, 152.6, f['doors'][0]['centres_xz'][0], 46.0, 8.53, 'sliding', 'obs', 0.95, 8, h_src='obs', w_src='inf', why='eight leaves, 28 ft clear: elevation in the council report; width [inf]'); o.man(0, 152.6, 27); o.man(0, 332.6, 20); o.man(0, 332.6, -20)

# ================================================================================================ jet centre: north ramp
N_ = Pic(-40, -650, 330, 11, 150, 110)
b, f = lb('204797798'), fb('204797798')
q1 = part(b['parts'][1], 'dejog', 2.6); q1['roof'].update(kind='flat', profile=[[-30, 3.35], [30, 3.35]], slope=0); q0 = part(b['parts'][0])
o = Bld(b['id'], f['name'], 'box_hangar', 'jet centre hangar, offices of schools and charter firms along the south side', [q0, q1], mat(inf(CREAM, 'not seen'), obs(srgb(205, 206, 205), 'grey-white roof: NAIP 2024'), inf(WHITE, 'not seen'), seam=0.6), b['ground_y'], eave_trim=0.25)
q1['mat'] = mat(inf(CREAM, 'not seen'), obs(srgb(205, 206, 205), NAIP), inf(WHITE, 'not seen'), 'plaster')
o.door(0, 330, f['doors'][0]['centres_xz'][0], 44.0, 5.2, 'sliding', 'inf', 0.65, 8, h_src='inf', why='the offices close the opposite side; height below the measured eaves of 5.6 m')
o.sky(grid(N_, (188, 322, 457, 590), (497,)) + grid(N_, (188, 256, 322, 390, 457, 522, 590), (688,)), 1.2, 1.8); o.sky(grid(N_, (188, 322, 457, 590), (557, 622)), 0.5, 0.5, kind='vent')
b, f = lb('204797805'), fb('204797805')
o = Bld(b['id'], f['name'], 'box_hangar', 'jet centre hangar', [part(b['parts'][0])], mat(inf(CREAM, 'not seen'), obs(srgb(228, 226, 218), 'white metal: NAIP 2024'), inf(WHITE, 'not seen'), seam=0.6), b['ground_y'], eave_trim=0.25)
o.door(0, 240, f['doors'][0]['centres_xz'][0], 34.0, 6.6, 'sliding', 'inf', 0.5, 6, h_src='inf', why='gable end towards the other hangar; the other candidate is the side of 60')
o.sky(grid(N_, (1125, 1165, 1213, 1252, 1293, 1332, 1381, 1420, 1460, 1500, 1548, 1588), (452, 536, 742, 828)) + grid(N_, (1145, 1233, 1313, 1400, 1482, 1568), (601, 672)), 0.45, 2.6)
o.man(0, 150, 10); o.man(0, 150, -12); o.canopy(0, 150, 13.6, 3.6, 1.6, 3.0, 'grey', 'obs', why='white roof at the wall: NAIP 2024')

# ================================================================================================ south: Signature
b, f = lb('971132676'), fb('971132676'); h0, t0 = part(b['parts'][0]), part(b['parts'][1])
t0['mat'] = {**mat(obs(srgb(224, 224, 220), 'press picture'), obs(COAT, NAIP), obs(BAND, 'grey ribbed band at the top: press picture'), 'plaster'), 'low': {'c': BASE, 'h': 1.2, 'src': 'obs', 'why': 'dark brown base: press picture'}, 'high': {'c': BAND, 'h': 3.75, 'src': 'obs', 'why': 'press picture'}}
o = Bld(b['id'], f['name'], 'box_hangar', 'fixed-base operator: hangar and terminal', [h0, t0], mat(obs(srgb(226, 226, 222), 'white ribs: press picture'), obs(COAT, NAIP), obs(WHITE, NAIP), seam=0.6), b['ground_y'], since=2016, eave_trim=0.3)
o.door(0, 29.3, f['doors'][0]['centres_xz'][0], 55.0, 8.53, 'sliding', 'inf', 0.97, 10, h_src='inf', why='the only side with a ramp; height as usual for jets of this size, below the eaves of 11 m')
o.win(0, 209.3, -30, 30, 9.1, 10.3, 3.0, src='obs', translucent=True, why='translucent strip high on the rear wall: press picture')
for h, us in ((299.3, (-18, -14, -10, -6, 6, 10, 14, 18)), (29.3, (-4.5, 0.5)), (209.3, (-4, 1.5))):
    for u in us: o.win(1, h, u - 0.95, u + 0.95, 1.3, 3.1, 1.9, src='obs', place_src='inf', why='square windows: press picture; places [inf]')
o.win(1, 299.3, -3.6, 3.6, 0.05, 3.3, 1.2, glass_door=True); o.canopy(1, 299.3, 0, 9.0, 3.0, 3.5, 'grey', 'inf'); o.win(1, 29.3, 3.2, 5.6, 0.05, 2.6, 1.2, glass_door=True)

# ================================================================================================ terminal
b = lb('1372203791'); T = L['terminal']; c = b['parts'][0]; f = b['parts'][1]
p0 = part(c, 'raw'); p0['ring'] = R2(ccw([sh(v) for v in ([14.06, -439.72], [6.02, -453.15], [-14.91, -440.8], [-4.4, -433.1], [-0.4, -431.1])]))
p1 = part(f, 'raw'); p1['ring'] = R2(ccw([sh(v) for v in ([14.32, -436.36], [10.43, -437.58], [-0.1, -431.3], [2.75, -427.6], [11.99, -420.88], [13.51, -421.75], [18.66, -429.34])]))
for p, q in ((p0, c), (p1, f)): p['ring_iou'] = round(iou([sh(v) for v in q['ring']], p['ring']), 3)
p1['roof'].update(kind='flat', profile=[[-9, 4.1], [9, 4.1]], slope=0)
o = Bld(b['id'], b['name'], 'terminal_admin', 'airport administration, opened October 2014', [p0, p1], mat(inf(srgb(214, 206, 192), 'colour not found: light plaster'), obs(srgb(122, 118, 118), 'dark grey curved metal roof: NAIP'), inf(srgb(96, 96, 100), 'dark metal edge'), 'plaster', 0.45), b['ground_y'], since=2014, eave_trim=0.3)
p1['mat'] = mat(inf(srgb(214, 206, 192), 'as above'), obs(COAT, 'white flat roof: NAIP'), inf(srgb(96, 96, 100), 'as above'), 'plaster')
G = 'lounge and terrace towards the ramp (city text); size [inf]'
sw = [e for e in edges(p0['ring'])]; 
o.o['glass_front'] = {'src': 'inf', 'why': G}
for e in sw:
    if 190 < e[2] < 260 and e[1] > 8: o.win(0, e[2], -e[1] / 2 + 0.6, e[1] / 2 - 0.6, 0.9, 5.4, 1.5, rows=3, src='inf', c=e[0], why=G)
    if e[2] > 320 or e[2] < 20: o.win(0, e[2], -8, 8, 0.9, 3.2, 1.4, rows=2, src='inf', c=e[0])
for e in edges(p1['ring']):
    if e[1] > 6: o.win(1, e[2], -e[1] / 2 + 1.0, e[1] / 2 - 1.0, 0.9, 2.7, 1.4, src='inf', c=e[0])
for q in T:
    if q['kind'] == 'canopy':
        a = dirv(q['axis_hdg']); n = (-a[1], a[0]); x, z = sh((q['x'], q['z'])); l, w = q['length'] / 2, q['width'] / 2
        THINGS.append({'id': 'canopy:terminal_' + ('sw' if q['x'] < 5 else 'ne'), 'kind': 'canopy', 'ring': R2(ccw([(x + a[0] * i * l + n[0] * j * w, z + a[1] * i * l + n[1] * j * w) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])), 'h': q['top_h'], 'thick': 0.3, 'col': srgb(122, 118, 118), 'posts': True, 'src': 'obs', 'solid': False})
    if q['kind'] == 'footbridge': BR = q

# ================================================================================================ fire station and training ground (built after the survey)
FP = {p['id']: p for p in L['rebuilt_after_survey']['parts']}; F_ = Pic(345, 555, 0, 7, 170, 160)
WHY = L['rebuilt_after_survey']['src_note']
def box(k, axis, prof, **over):
    q = FP[k]; r = ccw([tuple(p) for p in q['ring']]); c = np.mean(r, 0); return {'ring': R2(r), 'src': 'inf', 'why': WHY, 'roof': {'kind': 'flat' if len(set(h for _, h in prof)) == 1 else 'shed', 'centre': R2([c])[0], 'axis': axis, 'profile': prof, 'slope': 0}, **over}
def solar(o, pi, rects):
    """panels read on NAIP 2024 (pixel boxes of the crop), lying on the roof"""
    o.o.setdefault('solar', []).extend({'part': pi, 'ring': R2([F_.at(x0, y0, 8), F_.at(x1, y0, 8), F_.at(x1, y1, 8), F_.at(x0, y1, 8)]), 'src': 'obs'} for x0, y0, x1, y1 in rects)
ax = [1.0, 0.0]   # ridge axis east: d runs south
M_F = {**mat(obs(CONC, 'bare light concrete: city pictures'), obs(WHITE, 'white roof: NAIP 2024'), obs(srgb(110, 112, 114), 'city pictures'), 'concrete'), 'high': {'c': srgb(72, 74, 78), 'h': 6.4, 'src': 'obs', 'why': 'dark cladding above: city pictures; its lower edge by eye'}}
a, bb, n = FP['naip2024:fire_main'], FP['naip2024:fire_main2'], FP['naip2024:fire_north']
P0 = box('naip2024:fire_main', ax, [[-4.35, 11.58], [4.35, 9.53]]); P1 = box('naip2024:fire_main2', ax, [[-4.95, 11.38], [4.95, 9.43]]); P2 = box('naip2024:fire_north', ax, [[-3.05, 5.95], [3.05, 5.95]], rim_h=6.15)
P1['ring'] = R2(ccw([(270.73, 588.3), (325.93, 588.3), (325.93, 598.2), (270.73, 598.2)]))
o = Bld('naip2024:fire_station', 'Hayward Fire Station Number 6', 'fire_station', 'fire station of the city and regional training centre, opened June 2023', [P0, P1, P2], M_F, a['ground_y'], since=2023, src='obs', height_src='inf', height_rule=WHY)
for i in range(3):
    o.door(1, 180, (277.2 + 6.3 * i, 598.2), 4.6, 4.6, 'overhead', 'inf', 0.8, 1, col=FRED, why='dark red engine doors on both sides of the west half: city pictures; number, size and places worked out')
    o.door(2, 0, (278.6 + 6.3 * i, 573.5), 4.6, 4.6, 'overhead', 'inf', 0.8, 1, col=FRED, why='dark red engine doors on both sides of the west half: city pictures; number, size and places worked out')
o.win(1, 180, -2.4, 9.0, 0.05, 7.0, 1.5, rows=4, src='obs', glass_door=True, w_src='inf', h_src='inf', why='glass hall in the middle: city pictures; size [inf]'); o.win(1, 180, 12.5, 25.5, 1.1, 2.9, 1.6); o.win(1, 180, 12.5, 25.5, 4.6, 6.2, 1.6); o.win(2, 0, -23, -6, 1.1, 3.0, 1.6); o.win(2, 0, -4, 4, 0.05, 4.4, 1.6, rows=2, glass_door=True)
solar(o, 0, [(105, 749, 288, 771), (347, 752, 452, 773)]); solar(o, 1, [(105, 805, 295, 832), (312, 805, 450, 832)])
z3 = [498.9, 507.3, 515.2, 524.1]
gp = []
for i in range(3):
    r = [(291.54, z3[i]), (326.64, z3[i]), (326.64, z3[i + 1]), (291.54, z3[i + 1])]; w = (z3[i + 1] - z3[i]) / 2; c = np.mean(r, 0)
    gp.append({'ring': R2(ccw(r)), 'src': 'inf', 'why': WHY + '; three saw-tooth roofs: NAIP 2024', 'roof': {'kind': 'shed', 'centre': R2([c])[0], 'axis': ax, 'profile': [[r2(-w), 6.97], [r2(w), 5.74]], 'slope': 0}})
o = Bld('naip2024:fire_garage', 'Training centre, engine building', 'fire_station', 'fire training centre', gp, M_F | {'high': {'c': srgb(72, 74, 78), 'h': 4.9, 'src': 'inf', 'why': 'as the station'}}, FP['naip2024:fire_garage']['ground_y'], since=2023, height_src='inf', height_rule=WHY)
for i in range(5): o.door(2, 180, (296.0 + 6.5 * i, 524.1), 4.4, 4.3, 'overhead', 'inf', 0.6, 1, col=FRED, why='engines stand in front of this side (NAIP); number [inf]'); o.door(0, 0, (296.0 + 6.5 * i, 498.9), 4.4, 4.3, 'overhead', 'inf', 0.5, 1, col=FRED, why='as above')
solar(o, 0, [(245, 186, 447, 212)]); solar(o, 1, [(245, 243, 447, 267)]); solar(o, 2, [(242, 299, 447, 322)])
q = box('naip2024:fire_small', ax, [[-4.75, 6.87], [4.75, 5.64]]) if 'naip2024:fire_small' in FP else None
def misc(k, name, prof, m, axis=ax, how=None, **over):
    q = box(k, axis, prof); o = Bld(k, name, 'fire_station', 'fire training centre', [q], m, FP[k]['ground_y'], since=2023, height_src='inf', height_rule=WHY, **over); return o
KEYS = {q['what']: k for k, q in FP.items()}
k = KEYS['smaller building with solar panels']; o = misc(k, 'Training centre, building with solar panels', [[-4.75, 6.87], [4.75, 5.64]], M_F | {'high': {'c': srgb(72, 74, 78), 'h': 4.6, 'src': 'inf', 'why': 'as the station'}}); solar(o, 0, [(370, 62, 457, 74), (365, 78, 457, 88), (376, 93, 454, 103)]); o.door(0, 270, (309.15, 486.8), 4.4, 4.0, 'overhead', 'inf', 0.5, 1, col=FRED)
M_C = mat(obs(CONC, 'bare concrete: NAIP, city pictures'), obs(srgb(188, 186, 180), NAIP), obs(srgb(120, 122, 124), NAIP), 'concrete')
k0, k1 = KEYS['training building, higher part (stairs) in the north-west'], KEYS['training building with an open top floor']
q0, q1 = box(k0, ax, [[-3, 14.04], [3, 14.04]]), box(k1, ax, [[-6, 10.2], [6, 10.2]], rim_h=11.17)
o = Bld('naip2024:training_tower', 'Training centre, tower block', 'fire_station', 'fire training centre', [q1, q0], M_C, FP[k1]['ground_y'], since=2023, height_src='inf', height_rule=WHY)
for lv in range(3):
    for u in (-9, -4, 1, 6): o.win(0, 180, u - 0.6, u + 0.6, 1.0 + 3.1 * lv, 2.2 + 3.1 * lv, 1.2, src='inf', shutter=True, why='openings with shutters, as usual on a training tower'); o.win(0, 0, u + 1.4, u + 2.6, 1.0 + 3.1 * lv, 2.2 + 3.1 * lv, 1.2, src='inf', shutter=True)
o.man(0, 180, 10.5); o.man(0, 90, 0)
k = KEYS['training house with a dark roof']; o = misc(k, 'Training centre, practice house with a dark roof', [[-8.6, 7.6], [0, 9.74], [8.6, 7.6]], mat(inf(srgb(196, 190, 178), 'not seen'), obs(SLATE, NAIP), inf(WHITE, 'not seen'), 'plaster', 0.4), eave_trim=0.2)
for lv in range(2):
    for u in (-4, 0, 4): o.win(0, 180, u - 0.7, u + 0.7, 1.0 + 3 * lv, 2.2 + 3 * lv, 1.4); o.win(0, 270, u - 0.7, u + 0.7, 1.0 + 3 * lv, 2.2 + 3 * lv, 1.4)
k = KEYS['training house with a tan hip roof, eave']; q = box(k, [0.0, 1.0], [[-5.15, 2.87], [0, 4.9], [5.15, 2.87]]); q['roof'] = {'kind': 'hip', 'centre': q['roof']['centre'], 'axis': [0.0, 1.0], 'eave': 2.87, 'crest_h': 4.9, 'src': 'inf', 'why': 'hip roof: NAIP 2024; height of the ridge from a slope of 22 degrees'}; q['h'] = 4.9
o = Bld(k, 'Training centre, practice house with a tan roof', 'fire_station', 'fire training centre', [q], mat(inf(srgb(206, 196, 178), 'not seen'), obs(TAN, NAIP), inf(WHITE, 'not seen'), 'plaster'), FP[k]['ground_y'], since=2023, height_src='inf', height_rule=WHY); o.win(0, 180, -3, -1.2, 1.0, 2.1, 0.9); o.win(0, 180, 1.4, 3.2, 1.0, 2.1, 0.9); o.man(0, 180, 0)
ka, kb_ = KEYS['white building'], KEYS['white building, lower part']
o = Bld('naip2024:white_store', 'Training centre, store', 'fire_station', 'fire training centre', [box(ka, ax, [[-4.45, 5.84], [4.45, 4.41]]), box(kb_, ax, [[-2.05, 3.59], [2.05, 3.59]])], mat(inf(WHITE, 'not seen'), obs(WHITE, NAIP), inf(WHITE, 'not seen'), seam=0.5), FP[ka]['ground_y'], since=2023, height_src='inf', height_rule=WHY); o.door(0, 180, (396.6, 502.5), 4.0, 3.6, 'overhead', 'inf', 0.5)
k = KEYS['concrete training blocks, walls']; burn = [((393.96, 515.7), (404.5, 527.6), 2.87), ((394.3, 528.0), (412.66, 540.3), 2.87), ((404.9, 516.2), (412.4, 527.2), 2.4)]
o = Bld(k, 'Training centre, burn building', 'fire_station', 'fire training centre', [{'ring': R2(ccw([(x0, z0), (x1, z0), (x1, z1), (x0, z1)])), 'src': 'inf', 'why': WHY + '; divided after NAIP 2024 by eye', 'roof': {'kind': 'flat', 'centre': R2([((x0 + x1) / 2, (z0 + z1) / 2)])[0], 'axis': ax, 'profile': [[-9, h - 0.3], [9, h - 0.3]], 'slope': 0}, 'rim_h': h} for (x0, z0), (x1, z1), h in burn], M_C, FP[k]['ground_y'], since=2023, height_src='inf', height_rule=WHY)
o.man(0, 270, 2); o.man(1, 270, -2); o.man(1, 180, 3)
k = [q for q in FP if 'deck' in FP[q]['what']][0]
THINGS.append({'id': k, 'kind': 'raised_deck', 'ring': R2(ccw([tuple(p) for p in FP[k]['ring']])), 'h': FP[k]['h_high'], 'thick': 1.54, 'col': CONC, 'src': 'inf', 'why': WHY, 'solid': True, 'ground_y': FP[k]['ground_y']})

# ================================================================================================ smaller buildings
b = lb('479071719'); p = part(b['parts'][0]); q = b['parts'][0]['roof']; ax2 = b['parts'][1]['roof']['ridge_axis']; p['ring'] = R2(ccw(rect([sh(v) for v in b['parts'][0]['ring']], ax2))); p['ring_iou'] = round(iou([sh(v) for v in b['parts'][0]['ring']], p['ring']), 3)
p['roof'] = {'kind': 'mansard', 'eave': 4.74, 'crest_h': 6.3, 'inset': 2.25, 'inner_h': 4.71, 'src': 'obs'}
o = Bld(b['id'], 'Water pumping station', 'building', 'water pumping station of the city (city map); not an airport building', [p], mat(inf(srgb(190, 176, 156), 'not seen'), obs(srgb(150, 96, 70), 'tile edge, white flat roof: NAIP 2024'), inf(srgb(120, 90, 70), 'as the tiles'), 'plaster'), b['ground_y'])
inner = [q for q in b['parts'][1]['on_roof']]; o.o['on_roof'] = [[r2(v['x'] + SH[0]), r2(v['z'] + SH[1]), v['dx'], v['dz'], v['above_roof']] for v in inner]; o.man(0, 211, 6); o.man(0, 211, -8); o.win(0, 31, -12, -6, 1.2, 2.4, 1.5); o.win(0, 31, 4, 10, 1.2, 2.4, 1.5)
b = lb('1185317159'); p = part(b['parts'][0], 'min'); Bld(b['id'], 'Small building by the south fence', 'building', 'not known', [p], mat(inf(LOW, 'not seen'), obs(ROOFGREY, NAIP), inf(WHITE, 'not seen')), b['ground_y'], eave_trim=0.15).man(0, side(p['ring'], 12)[2] if False else edges(p['ring'])[0][2], 0)
S17 = lb('1185317212'); p = part(S17['parts'][0]); o = Bld(S17['id'], 'House south-east of the 28L end', 'building', 'not known', [p], mat(inf(srgb(200, 192, 176), 'not seen'), obs(ROOFGREY, NAIP), inf(WHITE, 'not seen'), 'plaster'), S17['ground_y'], eave_trim=0.2); o.man(0, 293, 0)
# 1185317211: a hall with side wings; the laser gives four roof planes, drawn as four blocks
b = lb('1185317211'); ps = []
for i, how in ((0, 'min'), (1, 'simplify'), (2, 'simplify'), (3, 'simplify')):
    p = part(b['parts'][i], how, 0.6); q = b['parts'][i]['roof']; hh = {0: 7.6, 1: 3.57, 2: 5.6, 3: 4.0}[i]
    if i == 0: p['roof'] = {'kind': 'shed', 'centre': p['roof']['centre'], 'axis': [-1.0, 0.0], 'profile': [[-7.4, 7.7], [-4.1, 7.65], [7.2, 2.65]], 'slope': 0}
    else: p['roof'] = {'kind': 'flat', 'centre': p['roof']['centre'], 'axis': [1.0, 0.0], 'profile': [[-30, hh], [30, hh]], 'slope': 0}
    ps.append(p)
o = Bld(b['id'], 'Hall south of the 28L end', 'building', 'not known, outside the airport', ps, mat(inf(srgb(206, 198, 184), 'not seen'), obs(srgb(170, 165, 158), NAIP), inf(srgb(150, 140, 130), 'not seen'), 'plaster'), b['ground_y'])
b = lb('1185317213'); ps = []
for i in range(6):
    p = part(b['parts'][i], 'rect' if i < 2 else 'simplify', 0.6)
    if i == 0: p['ring'] = R2(ccw(rect([sh(v) for v in ([368.3, 572.35], [415.05, 572.55], [414.1, 597.3], [369.2, 596.8])], [-0.0115, 0.9999])))
    if i == 1: p['ring'] = R2(ccw(rect([sh(v) for v in ([369.2, 596.8], [414.1, 597.3], [414.6, 616.5], [367.9, 616.1])], [-0.0115, 0.9999])))
    if i >= 2: hh = b['parts'][i]['roof']['ridge_h']; p['roof'].update(kind='flat', profile=[[-20, hh], [20, hh]], slope=0); p.pop('rim_h', None)
    ps.append(p)
Bld(b['id'], 'Works hall east of the fire station', 'building', 'not known, outside the airport', ps, mat(inf(srgb(178, 172, 160), 'not seen'), obs(srgb(196, 194, 186), 'old ribbed sheets: NAIP 2024'), inf(srgb(150, 146, 138), 'not seen'), seam=0.8), b['ground_y'], eave_trim=0.15)
b = lb('1185317215'); p = part(b['parts'][0]); p['roof'].update(kind='flat', profile=[[-9, 2.75], [9, 2.75]], slope=0); Bld(b['id'], 'Containers beside the works hall', 'shed', 'not known, outside the airport', [p], mat(obs(srgb(150, 82, 60), 'rust-red: NAIP 2024'), obs(srgb(150, 82, 60), NAIP), inf(srgb(120, 70, 55), 'as the roof')), b['ground_y'])
for k, nm in (('lidar:shed_168', 'Containers at the south-west fence'), ('lidar:shed_176', 'Containers at the south-west fence'), ('lidar:shed_123', 'Container at the south-west fence'), ('lidar:shed_159', 'Small flat building at the south-west fence'), ('lidar:vault_box', 'Box in the walled yard, generator or tank [inf]')):
    b = LB[k]; p = part(b['parts'][0], 'min')
    if k != 'lidar:shed_159': hh = b['parts'][0]['roof']['ridge_h']; p['roof'].update(kind='flat', profile=[[-9, hh], [9, hh]], slope=0)
    Bld(k, nm, 'shed', 'not known', [p], mat(inf(srgb(168, 172, 170), 'not seen'), obs(ROOFGREY, NAIP), inf(ROOFGREY, 'as the roof')), b['ground_y'])
p = {'ring': R2(ccw([(158.25, 446.5), (161.0, 447.9), (157.25, 454.75), (154.5, 453.3)])), 'src': 'obs', 'roof': {'kind': 'flat', 'profile': [[-9, 3.4], [9, 3.4]], 'slope': 0, 'centre': [157.75, 450.6], 'axis': [-0.48, 0.877]}}
Bld('naip:container_157_451', 'White container at the corner of the south FBO hangar', 'shed', 'not known', [p], mat(inf(srgb(214, 214, 210), 'as the roof'), obs(srgb(232, 232, 228), 'white: NAIP 2022 and 2024'), inf(srgb(190, 190, 186), 'as the roof')), 10.76)
b = LB['lidar:vault_house']; p = part(b['parts'][0], 'simplify', 0.7); p['roof'].update(kind='flat', profile=[[-9, 3.2], [9, 3.2]], slope=0); o = Bld(b['id'], 'Small building in a walled yard at the bend of the road', 'utility', 'lighting vault or pump house [inf]', [p], mat(inf(srgb(188, 178, 162), 'not seen'), obs(ROOFGREY, NAIP), inf(srgb(150, 140, 128), 'not seen'), 'plaster'), b['ground_y']); o.man(0, edges(p['ring'])[0][2], 0)
b = LB['lidar:guard_hangar']; ps = []
G0 = part(b['parts'][0]); G1 = part(b['parts'][1]); g2 = part(b['parts'][2], 'raw')
u = b['parts'][0]['roof']['ridge_axis']; g2['ring'] = R2(ccw(rect([sh(v) for v in ([-11.16, 587.59], [-7.24, 583.09], [3.13, 529.23], [1.17, 523.55])], u)))
full = rect([sh(v) for v in ([1.17, 523.55], [-48.06, 514.07], [-60.4, 578.11], [-11.16, 587.59])], u); G0['ring'] = R2(ccw(full)); G0['roof']['kind'] = 'curved'; G1['roof'].update(kind='flat', profile=[[-33, 7.18], [33, 7.18]], slope=0)
o = Bld(b['id'], 'Hangar of the former Air National Guard site', 'box_hangar', 'empty since 1980; not in aviation use', [G0, G1], mat(inf(srgb(186, 180, 166), 'not seen'), obs(srgb(176, 172, 162), 'grey curved roof: NAIP 2024'), inf(srgb(150, 146, 136), 'not seen'), seam=0.8), b['ground_y'], eave_trim=0.2); o.o.pop('on_roof', None)
o.door(0, 100.9, side(G0['ring'], 100.9)[0], 34.0, 9.0, 'sliding', 'inf', 0.4, 10, h_src='inf', why='curved gable end towards the old apron; not seen')
for k, nm in (('1185317145', 'Flat building of the former Air National Guard site'), ('lidar:guard_trailers', 'Long low building of the former Air National Guard site')):
    b = lb(k); p = part(b['parts'][0], 'dejog' if k.isdigit() else 'min', 2.0); hh = b['parts'][0]['roof']['ridge_h']; p['roof'].update(kind='flat', profile=[[-40, hh], [40, hh]], slope=0)
    o = Bld(b['id'], nm, 'building', 'empty', [p], mat(inf(srgb(186, 178, 162), 'not seen'), obs(ROOFGREY, NAIP), inf(srgb(150, 146, 136), 'not seen'), 'plaster'), b['ground_y'])
    for e in edges(p['ring']):
        if e[1] > 20: [o.win(0, e[2], u - 1.2, u + 1.2, 1.1, 2.3, 1.2, src='inf', c=e[0]) for u in np.arange(-e[1] / 2 + 3, e[1] / 2 - 2, 6.0)]

# ================================================================================================ things: fuel, bridges
S1 = B['fuel']['self_serve']; mid = lambda r: tuple(np.mean(r, 0))
def tank(id, r, h, src, why, saddle=0.45, **kw):
    r = [tuple(p) for p in r]; e = sorted((math.dist(a, b), a, b) for a, b in zip(r, r[1:] + r[:1])); l, a, b = e[-1]; c = mid(r); THINGS.append({'id': id, 'kind': 'tank', 'c': R2([c])[0], 'hdg': round(hdg((b[0] - a[0], b[1] - a[1])) % 180, 1), 'l': r2(l), 'd': r2(min(e[0][0], h - saddle)), 'h': h, 'ring': R2(ccw(r)), 'src': src, 'why': why, 'solid': True, **kw})
tank('fuel:self_large', S1['tank_large'], 3.1, 'obs', 'NAIP: white lying tank 11.1 x 2.8 m; height [inf]', h_src='inf'); tank('fuel:self_small', S1['tank_small'], 2.9, 'obs', 'NAIP: white lying tank 5 x 2.6 m; height [inf]', h_src='inf')
THINGS.append({'id': 'fuel:self_yard', 'kind': 'fence', 'pts': R2([tuple(p) for p in S1['compound']] + [tuple(S1['compound'][0])]), 'h': 2.1, 'src': 'obs', 'h_src': 'inf', 'why': 'fenced yard: NAIP; height [inf]', 'gate': [0, 0.35, 0.65], 'solid': False})
THINGS.append({'id': 'fuel:self_slab', 'kind': 'slab', 'ring': R2(ccw([tuple(p) for p in S1['compound']])), 'h': 0.06, 'col': CONC, 'src': 'inf', 'why': 'concrete floor of the yard', 'solid': False})
pad = [tuple(p) for p in S1['fuelling_pad']]; e = min(edges(ccw(pad)), key=lambda e: math.dist(e[0], mid(S1['compound']))); n = dirv(e[2]); a = dirv(e[2] - 90)
DP = (e[0][0] + n[0] * 1.6, e[0][1] + n[1] * 1.6)
THINGS.append({'id': 'fuel:self_dispenser', 'kind': 'dispenser', 'c': R2([DP])[0], 'hdg': round((e[2] + 180) % 360, 1), 'src': 'inf', 'why': 'self-serve station: pump and card terminal between the marked field and the yard; place [inf] between the two, both of them seen', 'ring': R2(ccw([(DP[0] + a[0] * i * 1.6 + n[0] * j * 0.45, DP[1] + a[1] * i * 1.6 + n[1] * j * 0.45) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])), 'h': 1.9, 'solid': True})
S3 = B['fuel']['signature']
for i, q in enumerate([t for t in L['fuel_places'][0]['things'] if t['top_h'] > 3]):
    a = dirv(q['axis_hdg']); n = (-a[1], a[0]); c = sh((q['x'], q['z'])); w = 2.9; l = q['length']
    tank(f'fuel:south_{i + 1}', [(c[0] + a[0] * s * l / 2 + n[0] * t * w / 2, c[1] + a[1] * s * l / 2 + n[1] * t * w / 2) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))], q['top_h'], 'obs', 'laser: closed body on the pad; NAIP', 0.6)
THINGS.append({'id': 'fuel:south_rim', 'kind': 'rim', 'ring': R2(ccw([tuple(p) for p in S3['farm_pad']])), 'h': 0.35, 'w': 0.25, 'col': CONC, 'src': 'obs', 'h_src': 'inf', 'why': 'concrete pad with a low rim: laser, NAIP; rim height [inf]', 'solid': True, 'keep_open': [1, 0.55, 0.95]})
S2 = B['fuel']['app_east']; t = S2['trench_line']; n = int(math.dist(*t) // 1.55)
pad = Polygon(S2['pad']); e = max(edges(ccw([tuple(p) for p in S2['pad']])), key=lambda e: e[0][1] * 0 + (1 if 40 < e[2] < 80 else 0))
pts = [at_side(ccw([tuple(p) for p in S2['pad']]), 120, u) for u in np.arange(-9.5, 9.6, 1.45)] 
THINGS.append({'id': 'fuel:east_posts', 'kind': 'bollards', 'pts': R2(pts), 'h': 1.05, 'd': 0.17, 'src': 'obs', 'h_src': 'inf', 'why': 'row of posts along the south-east edge of the pad: NAIP 2024; height [inf]', 'solid': False})
THINGS.append({'id': 'fuel:east_drain', 'kind': 'drain', 'pts': R2(t), 'w': 0.5, 'src': 'obs', 'why': 'drain across the pad: NAIP', 'solid': False})
WK = B['walkways']; q = [tuple(p) for p in WK['terminal_bridge']]
THINGS.append({'id': 'bridge:terminal', 'kind': 'covered_bridge', 'ring': R2(ccw(q)), 'from': R2([sh(BR['from'])])[0], 'to': R2([sh(BR['to'])])[0], 'w': 3.0, 'deck_y': r2(np.mean([v for _, v in BR['deck_y_along']])), 'roof_h': 2.9, 'col': srgb(200, 196, 188), 'src': 'obs', 'h_src': 'inf', 'why': 'covered bridge over the ditch: city text, laser (deck), NAIP (roof); roof height [inf]', 'solid': True})
q = [tuple(p) for p in WK['blue_awning_bridge']]
THINGS.append({'id': 'bridge:awning', 'kind': 'awning_bridge', 'ring': R2(ccw(q)), 'roof_h': 3.0, 'col': srgb(28, 92, 178), 'src': 'obs', 'h_src': 'inf', 'why': 'bridge with a blue awning beside the tower, gate from the ramp: city page, photograph P9, NAIP; height [inf]', 'solid': True})
FP_C = Pic(25, -420, 330, 16, 90, 60).at(1021, 932, 0)
THINGS.append({'id': 'flagpole:tower', 'kind': 'flagpole', 'c': R2([FP_C])[0], 'ring': R2(ccw([(FP_C[0] + i * 0.4, FP_C[1] + j * 0.4) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])), 'h': 9.0, 'src': 'inf', 'why': 'on photograph P9 (no date), nothing there in the laser survey of 2019; place: a round base on NAIP 2022, height: a usual one', 'solid': True})

THINGS.append({'id': 'shelter:guard_lawn', 'kind': 'open_shelter', 'ring': R2(ccw([(-26.6, 502.1), (-18.75, 503.3), (-19.95, 511.35), (-27.9, 510.0)])), 'h': 4.7, 'eave': 2.75, 'col': srgb(150, 150, 152), 'top': srgb(150, 70, 55), 'src': 'obs', 'posts_src': 'inf', 'why': 'pyramid roof on the lawn: outline and colours NAIP 2022, 2024, heights laser; posts [inf]', 'solid': True})
# ================================================================================================ tower
Tw = L['tower']; bs = {q['id']: q for q in Tw['base']}
sr = lambda r: R2(ccw([sh(p) for p in r])); up = lambda v, k: v.get(k)
TOWER_ = {'id': Tw['id'], 'name': 'Hayward ATCT', 'kind': 'control_tower', 'use': 'control tower, built 1960 or 1961', 'src': 'obs', 'ground_y': 9.98, 'axis': Tw['axis_u'], 'axis_hdg': Tw['axis_hdg'],
          'shaft': {'ring': sr(Tw['shaft']['ring']), 'top_h': 17.79}, 'walkway': {'ring': sr(Tw['walkway']['ring']), 'deck_h': 15.78, 'rail_h': 16.89}, 'cab': {'ring': sr(Tw['cab']['ring']), 'sill_h': 17.79, 'soffit_h': 19.77, 'roof_h': 20.4, 'rail_h': 21.44, 'rail_inset': 0.16},
          'beacon': {'c': R2([sh((Tw['beacon']['x'], Tw['beacon']['z']))])[0], 'low_h': 21.6, 'top_h': 22.44, 'd': 1.2, 'stand_h': 1.2, 'rod_h': 24.06, 'lamp_h': 22.0, 'src': 'inf', 'why': 'object seen, that it is the beacon follows from the airport diagram'},
          'antennas': [[*R2([sh((a['x'], a['z']))])[0], a['top_h']] for a in Tw['antennas']], 'dish': {'c': R2([sh((42.7, -403.3))])[0], 'h0': 15.92, 'h1': 17.12, 'd': 1.3, 'src': 'obs'}, 'ladder': {'c': R2([sh((45.1, -414.71))])[0], 'h0': 15.8, 'h1': 21.4, 'src': 'obs'},
          'base': [{'id': k, 'ring': sr(q['ring']), 'h': q['roof_h'], 'units_h': q.get('units_on_roof_top_h'), 'src': 'obs'} for k, q in bs.items()],
          'mat': {'panel': {'c': TOWER, 'src': 'obs', 'why': 'cream ribbed panel: photograph P9, colour from the sunlit wall'}, 'column': {'c': srgb(120, 112, 104), 'src': 'obs', 'why': 'darker corner columns: photographs P8, P9'}, 'cab': {'c': srgb(168, 172, 170), 'src': 'obs', 'why': 'grey panels below the glass: photograph P8'}, 'rail': {'c': srgb(70, 80, 92), 'src': 'obs', 'why': 'dark blue-grey railing: photographs P1, P9'}, 'awning': {'c': srgb(28, 92, 178), 'src': 'obs', 'why': 'blue awning at the entrance: photograph P9'}},
          'windows': {'sides': [round((Tw['axis_hdg'] + 90) % 360, 1), round((Tw['axis_hdg'] + 270) % 360, 1)], 'rows': [[2.9, 4.3], [6.1, 7.7], [9.3, 10.9], [12.6, 14.6]], 'src': 'obs', 'why': 'four rows of dark windows on the side to the field (photograph P8), rows on the side of 217 in P9; the opposite side [inf]'}, 'closed_side': round(Tw['axis_hdg'], 1), 'units': [4.6, 8.4, 12.2]}

# ================================================================================================ which doors stand open: one in fifteen, by a fixed seed, none with a parking place in front of it
apt = json.load(open(os.path.join(HWD, 'data', 'hwd_airport.json'))); PL = [(s['x'], s['z']) for s in apt['parking']] if isinstance(apt.get('parking'), list) and 'x' in apt['parking'][0] else []
if not PL:
    for v in apt.values():
        if isinstance(v, list) and v and isinstance(v[0], dict) and 'heading' in v[0] and 'x' in v[0]: PL += [(s['x'], s['z']) for s in v]
print('parking places read:', len(PL)); rnd = random.Random(1501); cand = []
for b in OUT:
    for d in b.get('doors', []):
        if d['kind'] in ('man', 'open_bay') or d.get('room') or b['kind'] == 'fire_station': continue
        n = dirv(d['side_hdg']); a = dirv(d['side_hdg'] - 90); near = any(-6 < (x - d['c'][0]) * n[0] + (z - d['c'][1]) * n[1] < 24 and abs((x - d['c'][0]) * a[0] + (z - d['c'][1]) * a[1]) < d['w'] / 2 + 6 for x, z in PL)
        cand.append((b, d, near))
free = [(b, d) for b, d, near in cand if not near and 'guard' not in b['id'] and not b['id'].endswith('204801545')]; want = round(len(cand) / 15); rnd.shuffle(free); nopen = 0
for i, (b, d) in enumerate(free):
    if nopen >= want: break
    if d['open'] == 1: nopen += 1; continue
    if sum(1 for q in b['doors'] if q['open']) >= 2 or (d['w'] > 30 and any(q['open'] and q['w'] > 30 for x in OUT for q in x.get('doors', []))): continue
    d['open'] = 1 if d['kind'] in ('bifold', 'one_piece') else round(rnd.choice([0.3, 0.5, 0.75, 1.0]), 2); d['open_src'] = 'inf'; nopen += 1
print('doors', len(cand), 'open', nopen, 'with a place in front', sum(1 for c in cand if c[2]))

GONE = [{'id': 'osm:way/204798809', 'why': B['gone']['osm:way/204798809']}, {'id': 'osm:way/204798812', 'why': B['gone']['osm:way/204798812']}, {'id': 'osm:way/204803615', 'why': 'stood in 2019; gone on Sentinel-2 pictures of September 2025, the new hangar of the jet centre stands there'}, {'id': 'naip:fire_station', 'why': 'read by eye in phase 2; replaced by naip2024:fire_station'}]
DATA = {'frame': 'ltp-nad83-2011-hwd: x east, z south, metres; h = metres above the ground beside the building; headings degrees true', 'laser_shift': list(SH),
        'sources': {'laser': 'USGS 3DEP CA_AlamedaCo_2_2021, flown August 2019, public domain', 'naip2024': 'USDA NAIP 2022 and 2024, public domain', 's2': 'contains modified Copernicus Sentinel data 2024 to 2026', 'city': 'City of Hayward, public papers (figures only)', 'photos': 'openly licensed photographs P1 to P10, looked at only (docs/phase4_airport.md)', 'osm': 'ids and names: OpenStreetMap contributors, ODbL 1.0'},
        'buildings': OUT, 'tower': TOWER_, 'things': THINGS, 'lamps': LAMPS, 'gone': GONE}
# compact form: reasons that repeat stand once in the list `why`; a door without `part` stands on part 0, without `open` it is closed, without `mount` in its wall
WHY_L, WHY_I = ['']  , {}
def compact(o):
    if isinstance(o, list): return [compact(x) for x in o]
    if not isinstance(o, dict): return o
    r = {}
    for k, v in o.items():
        if k == 'why' and isinstance(v, str):
            if v not in WHY_I: WHY_I[v] = len(WHY_L); WHY_L.append(v)
            v = WHY_I[v]
        elif (k, v if not isinstance(v, (list, dict)) else None) in (('part', 0), ('open', 0), ('mount', 'wall'), ('rows', 1), ('leaves', 1)) or k == 'leaves' and o.get('kind') == 't_sliding' or v is None or k == 'ring_iou' and v >= 0.965: continue
        r[k] = compact(v)
    return r
DATA = compact(DATA); DATA['why'] = WHY_L; MATS = []
for o in [x for b in DATA['buildings'] for x in [b, *b['parts']] if 'mat' in x]:   # equal sets of colours stand once in `mats`
    if o['mat'] not in MATS: MATS.append(o['mat'])
    o['mat'] = MATS.index(o['mat'])
DATA['mats'] = MATS; NR = {b['id']: i for i, b in enumerate(DATA['buildings'])}
for l in DATA['lamps']: l[5] = NR[l[5]]
HEAD = '''// Buildings of Hayward Executive Airport: outlines, roofs, doors, windows, colours, the control tower, fuel tanks, bridges (docs/phase4_design.md 5).
// Generated by tools/buildings/make_buildings.py from data/buildings/facts_laser.json (USGS 3DEP laser survey, public domain) and
// data/buildings/facts_doors.json (city papers, NAIP, Sentinel-2, photographs). Do not edit.
// Building ids and names: (c) OpenStreetMap contributors, ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/ . Contains modified Copernicus
// Sentinel data 2024 to 2026. src: obs = read in a source or measured, inf = worked out; `why` = number of the
// reason in the list `why` at the end, `mat` = number of the set of colours in `mats`. lamps: [x, metres above the ground, z, kind, src, number of the building, side].
export const BUILDINGS = '''
js = json.dumps(DATA, ensure_ascii=False, separators=(',', ':'), default=lambda v: r2(v)); js = re.sub(r'\},\{"id"', '},\n{"id"', js); js = js.replace(',"tower":', ',\n"tower":').replace(',"things":', ',\n"things":').replace(',"lamps":', ',\n"lamps":')
open(os.path.join(D, 'buildings.js'), 'w', encoding='utf-8').write(HEAD + js + ';\n')
print('\n'.join(NOTES)); print(len(OUT), 'buildings', sum(len(b.get('doors', [])) for b in OUT), 'doors', sum(len(b.get('windows', [])) for b in OUT), 'windows', len(THINGS), 'things', len(LAMPS), 'lamps', os.path.getsize(os.path.join(D, 'buildings.js')), 'bytes')
for b in OUT:
    for i, p in enumerate(b['parts']):
        if p.get('ring_iou') is not None and p['ring_iou'] < 0.93: print('  iou', b['id'], i, p['ring_iou'])
