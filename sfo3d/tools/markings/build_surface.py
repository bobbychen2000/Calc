#!/usr/bin/env python3
"""What the airfield ground is made of, with sharp borders -> data/terrain/surface.webp (js/three/ground.js).

One texel per metre of APT_RECT (runway-aligned s, t; row 0 = largest t), RGBA8 lossless:
  R, G   way to the nearest border between two kinds of ground, in s and in t: (value - 128) / 127 * 3 m (0 further away). Linear between texels, so borders are drawn
         sharp at any distance from numbers one metre apart
  B      kind of ground: 0 unpaved, roads and car parks (drawn as imaged), 1 dark asphalt (lanes), 2 concrete slabs (aprons), 3 green no-taxi paint, 4 light aged
         asphalt (shoulders, the asphalt parts of the aprons), 5 asphalt of the vehicle service roads on the ramp
  A      255
Where the kinds lie: the pavement of the app (data/sfo_airport, sfo_details, sfo_pavement, sfo_paint, sfo_landside: what js/live/airport.js
paints), corrected within a few metres of its borders by the colours of USDA NAIP 2024 (public domain), without the yellow bars and lines that had
been read as holes in it; along the taxiway edge lines (data/sfo_markings.json) the border is the line itself. On the aprons the concrete slabs
(apron_slabs.json, from apron_slabs.py) and the service roads (data/sfo_aproads.json, from apron_roads.py) have the straight outlines measured on the same
pictures. Drawing only: physics, parking and lights keep the pavement mask of js/live/airport.js.

  python3 tools/markings/build_surface.py [--look DIR]
"""
import json, os, subprocess, sys, time
import cv2, numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import ROOT, picture, tangents, X0, Z0, RES

S0, T0, SW, TH = -2800.0, -1760.0, 4700.0, 3220.0; H = 0.5; NW, NH = int(SW / H), int(TH / H); DATA = os.path.join(ROOT, 'data'); load = lambda n: json.load(open(os.path.join(DATA, n)))
JS = '''const G = await import(ROOT + '/js/geo.js'), F = await import(ROOT + '/js/world/airfield.js'), L = await import(ROOT + '/js/live/airport.js');
const D = await import(ROOT + '/data/sfo_stands.js'), W = await import(ROOT + '/js/live/ground.js').catch(() => null); let gates = []; try { gates = L.standGates ? L.standGates(D.STANDS) : []; } catch (e) { gates = []; }
console.log(JSON.stringify({ U: G.U, V: G.V, RWY: F.RWY, RWY_W: F.RWY_W, rect: F.APT_RECT, ends: L.endZoneRects(), land: F.AIRPORT_LAND_ST || G.AIRPORT_LAND_ST || null,
  stands: gates.filter(g => g.bridge).map(g => L.standEnvelopeST(g, 6, 6, 14)), remote: gates.filter(g => g.remote && g.paveW).map(g => g.paveW) }));'''


def app():
    r = subprocess.run(['node', '--no-warnings', '--input-type=module', '-e', JS.replace('ROOT', json.dumps('file://' + ROOT))], capture_output=True, text=True)
    if r.returncode: raise SystemExit(r.stderr)
    return json.loads(r.stdout)


class Grid:
    def __init__(self, G): self.V, self.U = np.array(G['V']), np.array(G['U'])
    def st(self, p): p = np.asarray(p, float); e, n = p[..., 0], -p[..., 1]; return np.stack([e * self.V[0] + n * self.V[1], e * self.U[0] + n * self.U[1]], -1)
    def xz(self, s, t): return s * self.V[0] + t * self.U[0], -(s * self.V[1] + t * self.U[1])
    def px(self, p, st=False): q = np.asarray(p, float) if st else self.st(p); return np.stack([(q[..., 0] - S0) / H - 0.5, (T0 + TH - q[..., 1]) / H - 0.5], -1)
    def fill(self, m, rings, v=255, st=False, stroke=0.0):
        q = [np.round(self.px(r, st) * 16).astype(np.int32) for r in rings if len(r) > 2]
        if not q: return
        cv2.fillPoly(m, q, v, cv2.LINE_8, 4)
        if stroke: cv2.polylines(m, q, True, v, max(1, int(round(stroke / H))), cv2.LINE_8, 4)
    def line(self, m, p, w, v=255, st=False): cv2.polylines(m, [np.round(self.px(p, st) * 16).astype(np.int32)], False, v, max(1, int(round(w / H))), cv2.LINE_8, 4)


def picture_st(g):
    P = picture(); out = np.zeros((NH, NW, 3), np.uint8)
    for a in range(0, NH, 800):
        i, j = np.mgrid[a:min(NH, a + 800), 0:NW].astype(np.float32); x, z = g.xz(S0 + (j + 0.5) * H, T0 + TH - (i + 0.5) * H); out[a:a + 800] = cv2.remap(P, ((x - X0) / RES - 0.5).astype(np.float32), ((z - Z0) / RES - 0.5).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return out


def app_masks(g, G):
    """pavement, concrete and green paint as js/live/airport.js paintAirportMapReal paints them"""
    A, D, PV, PT, LS = load('sfo_airport.json'), load('sfo_details.json'), load('sfo_pavement.json'), load('sfo_paint.json'), load('sfo_landside.json'); z = lambda: np.zeros((NH, NW), np.uint8); apron = z()
    for r in D['apron']: g.fill(apron, r)
    for r in A['terminalComplex']: g.fill(apron, [r[0]], stroke=12)
    term = z(); [g.fill(term, [r[0]]) for r in A['terminalComplex']]
    for r in G['stands']: g.fill(apron, [r], st=True)
    for r in G['remote']: g.fill(apron, [r])
    road, AR = z(), load('sfo_aproads.json')
    for i, r in enumerate(LS['roads']):
        if i not in AR['roads']: g.line(road, r['pts'], r['w'])
    for r in LS['parking']: g.fill(road, [r['pts']])
    pave, path, pathc = apron.copy(), z(), z(); gone = {'%s#%d' % (r['name'], r['poly']) for r in D['pavementRetired'] if r.get('layer') == 'taxiways'}; tw = z()
    for r in G['RWY']:
        h = G['RWY_W'] / 2 + 7.5; q = [[r['a0'] - 60, r['c'] - h], [r['a1'], r['c'] - h], [r['a1'], r['c'] + h], [r['a0'] - 60, r['c'] + h]] if r['axis'] == 0 else [[r['c'] - h, r['a0'] - 60], [r['c'] + h, r['a0'] - 60], [r['c'] + h, r['a1'] + 60], [r['c'] - h, r['a1'] + 60]]; g.fill(pave, [q], st=True)
    for t in A['taxiways']:
        for i, p in enumerate(t['polys']):
            if '%s#%d' % (t['name'], i) not in gone: g.fill(tw, p, stroke=3)
    for r in D['pavementRetiredParts']: g.fill(tw, [r['ring']], 0)
    pave |= tw
    for r in A['runways']:
        for p in r['polys']: g.fill(pave, p)
    for i, r in enumerate(LS.get('airside_paths', [])):
        if r.get('drawn') and r.get('w') and i not in AR['paths']:
            g.line(path, r['pts'], r['w'])
            if (r.get('material') or 'concrete') == 'concrete': g.line(pathc, r['pts'], r['w'])
    for e in G['ends']: g.fill(pave, [e['rect']], st=True)
    green = z()
    for p in PT['polys']: g.fill(green, p)
    late = z(); [g.fill(late, p) for p, src in zip(PT['polys'], PT['src']) if src.startswith('inferred')]
    conc = apron | pathc
    for p, c in zip(PV['polys'], PV['conc']):
        g.fill(pave, p)
        if c: g.fill(conc, p)
    strip = z(); [g.fill(strip, r) for r in AR['strips']]
    return dict(pave=pave | path | road | green | strip, strip=strip, conc=conc, green=green, road=road, path=path, apron=apron, tw=tw, late=late > 0, terminal=term > 0)


UNPAVED, DARK, CONC, GREEN, LIGHT, ROAD = 0, 1, 2, 3, 4, 5; KINDS = ('as imaged', 'dark', 'concrete', 'green', 'light', 'service roads')
dist = lambda m: cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 5) * H
def _open(m, r): e = dist(m) > r; return dist(~e) <= r       # what a disc of radius r fits into
def _close(m, r): return ~_open(~m, r)


def kinds(g, G, M, I, mk):
    """label per cell (0.5 m)"""
    f = I.astype(np.int16); B, Gr, R = f[..., 0], f[..., 1], f[..., 2]; L = (B + Gr + R) // 3; pave = M['pave'] > 0; field = np.zeros((NH, NW), np.uint8); g.fill(field, [np.array(G['land'])], st=True); field = (field > 0)
    # NAIP: brown and grass (blue well under red), green paint (green well over red, blue not under it)
    soil = (R - B > 17) & ((R - B) * 9 > L); gp = (Gr - R > 16) & (B - R > 2); del f, B
    bar = np.zeros((NH, NW), np.uint8)
    for x, z, a, b, l in mk['bars']: g.line(bar, [[x - a * 0.4, z - b * 0.4], [x + a * (l + 0.6), z + b * (l + 0.6)]], 2.6)
    for h in load('sfo_details.json')['holds']: g.line(bar, [h['a'], h['b']], 4.0)
    for k in ('centre', 'edge'):
        for e in mk[k]: g.line(bar, e['pts'], 1.6)
    bar = bar > 0; soil = _open(soil & ~gp & ~bar, 1.6)          # the yellow bars (0.9 m wide) and lines are no ground
    pi, po = dist(pave), dist(~pave); near = (pi < 7) & (po < 7); aside = (M['road'] == 0) & (M['apron'] == 0) & field
    grey = ~soil & ~gp & (R > 60)
    p = np.where(near & aside, np.where(pave, ~soil, _open(grey, 2.0) & (po < 5)), pave)
    p = _close(_open(p | (M['path'] > 0), 0.8), 1.2)
    # holes and islands of a few square metres
    for v in (1, 0):
        n, lb, st, _ = cv2.connectedComponentsWithStats((p == bool(v)).astype(np.uint8), connectivity=4); small = st[:, cv2.CC_STAT_AREA] * H * H < 60; small[0] = False; p[small[lb]] = not v; del lb
    # green paint lies beside the taxiways and runways, never under a centre line: what NAIP alone shows elsewhere is the Bay, a roof or an aircraft (blue, or its shadow)
    line, new = np.zeros((NH, NW), np.uint8), np.zeros((NH, NW), np.uint8); late = set(load('sfo_details.json')['osmBase']['updates']['added'])
    for e in mk['centre']:
        g.line(line, e['pts'], 0.5)
        if e['obs'] < 0.05 and late & set(e.get('osm') or []): g.line(new, e['pts'], 23.0)      # built after the picture: 75 ft of pavement across what was painted before
    dl = dist(line == 0); by = dl < 45
    for r in G['RWY']: q = [[r['a0'] - 150, r['c'] - 90], [r['a1'] + 150, r['c'] - 90], [r['a1'] + 150, r['c'] + 90], [r['a0'] - 150, r['c'] + 90]]; k = np.zeros((NH, NW), np.uint8); g.fill(k, [q if r['axis'] == 0 else [p[::-1] for p in q]], st=True); by |= k > 0
    green = _open(_close(((M['green'] > 0) | gp & by) & field & ~M['terminal'] & (M['road'] == 0), 1.8), 1.4) & ~soil & (new == 0); n, lb, st, _ = cv2.connectedComponentsWithStats(green.astype(np.uint8), connectivity=4)
    num = lambda m: np.bincount(lb[m], minlength=n); out = (st[:, cv2.CC_STAT_AREA] * H * H < 40) | (num(green & (dl < 2.5)) > 8) & (num(green & (M['green'] > 0)) < 0.05 * st[:, cv2.CC_STAT_AREA]); out[0] = False; green[out[lb]] = False; del lb, dl; p |= green | bar
    lab = np.full((NH, NW), UNPAVED, np.uint8); conc = M['conc'] > 0; lab[p & ~conc] = DARK; lab[p & conc] = CONC; lab[p & (M['tw'] > 0)] = DARK
    # pavement outside the mapped taxiways and aprons: light or dark as NAIP shows it over some metres
    free = p & (M['tw'] == 0) & (M['apron'] == 0) & (M['road'] == 0); s = 4; v = cv2.resize(L.astype(np.uint8), None, fx=1 / s, fy=1 / s, interpolation=cv2.INTER_AREA); v = cv2.resize(cv2.medianBlur(v, 5), (NW, NH), interpolation=cv2.INTER_LINEAR)
    ramp = np.zeros((NH, NW), np.uint8)
    for r in json.loads(open(os.path.join(DATA, 'sfo_taxigraph.js')).read().split('TAXIGRAPH = ', 1)[1].rstrip().rstrip(';'))['aprons']: g.fill(ramp, [r])
    lab[free & (v >= 150)] = LIGHT; lab[free & (v >= 150) & (ramp > 0)] = CONC; lab[free & (v < 150)] = DARK; lab[p & (M['path'] > 0) & (M['conc'] == 0) & (M['tw'] == 0)] = LIGHT; lab[green] = GREEN; lab[(M['road'] > 0) & (M['tw'] == 0)] = UNPAVED
    island = np.zeros((NH, NW), np.uint8)         # inside a closed edge line: no ramp
    for e in mk['edge']:
        if e.get('closed'): g.fill(island, [e['pts']])
    lab[(island > 0) & ((lab == CONC) | (lab == DARK) & (v >= 150))] = LIGHT
    _, near = cv2.distanceTransformWithLabels((bar | (dist(~bar) < 0.6)).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); i, j = np.nonzero(~(bar | (dist(~bar) < 0.6))); src = np.zeros(near.max() + 1, np.uint8); src[near[i, j]] = lab[i, j]; lab[bar] = src[near[bar]]; lab = lanes(g, lab, M, mk, v, green)
    # islands as they are since the picture: the inferred green ground whole, and a green band along the edge of a taxiway that now cuts an island short
    late = _close(M['late'] | green & (dist(~M['late']) < 15), 9.0) & (dist(~M['late']) < 6) | (dist(new == 0) < 8.3) & (new == 0)
    lab[late & (cv2.erode(island, np.ones((3, 3), np.uint8)) > 0)] = GREEN
    for e in mk['edge']:
        if islet(e): m = np.zeros((NH, NW), np.uint8); g.fill(m, [e['pts']]); m = m > 0; lab[m] = GREEN if green[m].mean() > 0.25 else lab[m]
    return lab


class Aprons:
    """what the aprons are made of: concrete slabs inside the outlines of apron_slabs.json, service roads inside those of data/sfo_aproads.json, aged asphalt elsewhere"""
    def __init__(self, g, M):
        from shapely.geometry import Polygon; from shapely.ops import unary_union; many = lambda x: list(getattr(x, 'geoms', [x]))
        S = json.load(open(os.path.join(ROOT, 'tools', 'markings', 'apron_slabs.json'))); road = unary_union([Polygon(g.st(np.array(r[0])), [g.st(np.array(h)) for h in r[1:]]).buffer(0) for r in load('sfo_aproads.json')['strips']])
        slab = unary_union([Polygon(r).buffer(0) for r in S['slabs'].values()]).difference(unary_union([Polygon(r) for r in S['holes'].values()])); by = road.buffer(4.0)
        # a wedge of asphalt or of concrete narrower than 4 m between a road and its neighbour is too narrow for borders on a grid of one metre: it goes to the neighbour
        wedge = unary_union([slab, road]).buffer(2.0, quad_segs=2).buffer(-2.0, quad_segs=2).difference(road).difference(slab).intersection(by); slab = unary_union([slab, wedge]).difference(road); thin = slab.difference(slab.buffer(-2.0, join_style=2).buffer(2.05, quad_segs=2)).intersection(by); slab = slab.difference(thin).buffer(-0.05, join_style=2).buffer(0.05, join_style=2)
        rings = lambda x: [np.array(r.coords) for p in many(x) if p.area > 20 for r in [p.exterior, *p.interiors] if len(r.coords) > 3 and Polygon(r).area > 3]; self.rings = rings(slab) + rings(road); self.slab = np.zeros((NH, NW), np.uint8); self.strip = np.zeros((NH, NW), np.uint8); self.carts = np.zeros((NH, NW), np.uint8); ramp = np.zeros((NH, NW), np.uint8)
        g.fill(self.slab, rings(slab), st=True); g.fill(self.strip, rings(road), st=True); g.fill(self.carts, list(S['asphalt'].values()), st=True)
        for r in json.loads(open(os.path.join(DATA, 'sfo_taxigraph.js')).read().split('TAXIGRAPH = ', 1)[1].rstrip().rstrip(';'))['aprons']: g.fill(ramp, [r])
        g.fill(ramp, [S['landside']], 0, st=True); apron = M['apron'].copy(); g.fill(apron, [S['landside']], 0, st=True)          # (inside the ring of terminals: as it was)
        self.zone = ((apron > 0) | (ramp > 0) | (self.slab > 0)) & (M['road'] == 0); self.strip = (self.strip > 0) & ~((M['tw'] > 0) & (M['apron'] == 0))
    def paint(self, lab):
        m = self.zone & ((lab == CONC) | (lab == LIGHT) | (lab == ROAD)); lab[m] = np.where(self.slab[m] > 0, CONC, LIGHT); lab[(self.carts > 0) & (lab == UNPAVED)] = LIGHT; lab[self.strip] = ROAD; return lab
    def outlines(self):
        """points every 0.25 m along the outlines, with the normal"""
        c, n = [], []
        for r in self.rings:
            for a, b in zip(r[:-1], r[1:]):
                l = np.hypot(*(b - a)); u = np.arange(0.125, l, 0.25) if l > 0.25 else np.array([l / 2])
                if l > 1e-6: c.append(a + (b - a) * (u / l)[:, None]); n.append(np.tile(np.array([a[1] - b[1], b[0] - a[0]]) / l, (len(u), 1)))
        return np.vstack(c), np.vstack(n)


def islet(e):
    """a painted island of a few metres in the middle of open pavement: no lane ends at it"""
    p = np.array(e['pts']); q = np.roll(p, 1, 0); return bool(e.get('closed')) and abs((p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0]).sum()) / 2 < 400


def lanes(g, lab, M, mk, v, green):
    """a lane reaches from its centre line to its painted edge line, whatever the mapped outline says; the strip outside the edge line is shoulder:
    green, dark or light as NAIP shows it"""
    from scipy.spatial import cKDTree
    C = np.vstack([dense(g.st(np.array(e['pts'])), 1.0) for e in mk['centre']]); T = cKDTree(C); tw = M['tw'] > 0; road = M['road'] > 0; ref = lab.copy(); n0 = 0; ramp = ((ref == CONC) | (ref == LIGHT)) & ~road; wall = np.zeros((NH, NW), np.uint8); wide = np.zeros((NH, NW), bool)
    for e in mk['edge']: g.line(wall, e['pts'], 2.0)
    wall = wall > 0; B = np.array(mk['bars'], float); BT = cKDTree(g.st(B[:, :2]))
    for e in mk['edge']:
        q = dense(g.st(np.array(e['pts'])), 0.25)
        if len(q) < 8 or islet(e): continue
        t = np.gradient(q, axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; n = np.stack([-t[:, 1], t[:, 0]], 1); a, b = T.query(q + n * 3)[0], T.query(q - n * 3)[0]; side = np.where(a < b, 1.0, -1.0); k = 61
        side = np.where(np.convolve(np.pad(side, k // 2, mode='edge'), np.ones(k), 'valid') >= 0, 1.0, -1.0) if len(q) > k else np.full(len(q), 1.0 if side.sum() >= 0 else -1.0); n = n * side[:, None]; far = np.minimum(np.where(a < b, a, b) + 3.5, 32.0)
        R = np.arange(0.3, 32.0, 0.4); X = q[:, None] + n[:, None] * R[None, :, None]; i, j = cell(X); hit = tw[i, j] & (ref[i, j] == DARK) | (R[None] > far[:, None]); stop = np.where(hit.any(1), hit.argmax(1), 0); m = np.arange(len(R))[None] <= stop[:, None]; m &= hit.any(1)[:, None] & ~road[i, j]; lab[i[m], j[m]] = DARK; n0 += int((ref[i[m], j[m]] != DARK).sum())
        # no edge line on the other side (a ramp lies open to the lane): as wide there as on this side
        dc = np.where(a < b, a, b) + 3; R = np.arange(0.4, 52.0, 0.4); X = q[:, None] + n[:, None] * R[None, :, None]; i, j = cell(X); on = R[None] > dc[:, None]; stop = on & ~(ramp[i, j] | (lab[i, j] == DARK)) | on & wall[i, j] | on & tw[i, j] & (ref[i, j] == DARK); m = on & (R[None] < 2 * dc[:, None]) & ~np.logical_or.accumulate(stop, 1) & (dc < 24)[:, None]
        wide[i[m], j[m]] = True
        R = np.arange(0.4, 9.0, 0.4); X = q[:, None] - n[:, None] * R[None, :, None]; i, j = cell(X); w = tw[i, j] & (ref[i, j] == DARK) & ~road[i, j]; w &= np.logical_and.accumulate(w, 1); on = w.all(1)
        if on.any():        # bars stand on it: shoulder as wide as they are long, though the mapped taxiway goes on behind it
            br = np.isfinite(BT.query(q - n * 1.0, distance_upper_bound=1.8)[0]).astype(float); br = np.convolve(np.pad(br, 100, mode='constant'), np.ones(201), 'valid') > 0; w[on & ~br] = False; w[on] &= (R[None] < 8.0) & (T.query(X[on].reshape(-1, 2), distance_upper_bound=9.0)[0].reshape(on.sum(), -1) > 8.9)
        i, j = i[w], j[w]; lab[i, j] = np.where(green[i, j], GREEN, np.where(v[i, j] >= 150, LIGHT, DARK))      # (a strip that does not end within 9 m is the next lane)
    wide = _open(_close(wide, 1.6), 3.0) & ramp & ~wall; lab[wide & (lab != GREEN)] = DARK; print('lanes beside open ramps: %d m2' % (wide.sum() * H * H)); return tidy(lab)


def tidy(lab):
    """slivers under 1.6 m wide and spots of a few square metres go to the kind of ground around them: spots of pavement to the pavement next to them,
    ground as imaged only where the whole pavement is a sliver or a spot"""
    def nearest(lab, out, src):
        _, near = cv2.distanceTransformWithLabels((~src).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); i, j = np.nonzero(src); k = np.zeros(near.max() + 1, np.uint8); k[near[i, j]] = lab[i, j]; lab[out] = k[near[out]]
    def spots(m, least):
        o = _open(m, 0.8); _, lb, st, _ = cv2.connectedComponentsWithStats(o.astype(np.uint8), connectivity=4); small = st[:, cv2.CC_STAT_AREA] * H * H < least; small[0] = False; o[small[lb]] = False; return m & ~o
    lab = lab.copy()
    for _ in range(2):
        out = spots(lab == UNPAVED, 60); nearest(lab, out, (lab != UNPAVED)); out = spots(lab != UNPAVED, 60); lab[out] = UNPAVED; out = np.zeros(lab.shape, bool)
        for v, least in ((DARK, 150), (CONC, 100), (GREEN, 40), (LIGHT, 60)): out |= spots(lab == v, least)
        nearest(lab, out, (lab != UNPAVED) & ~out)
    return lab


def dense(q, step):
    q = q[np.r_[True, np.hypot(*np.diff(q, axis=0).T) > 1e-3]]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; u = np.linspace(0, s[-1], max(2, int(s[-1] / step) + 1)); return np.stack([np.interp(u, s, q[:, 0]), np.interp(u, s, q[:, 1])], 1)


class Lines:
    """border lines given exactly: taxiway edge lines (the border lies 0.32 m outside the middle of the double line) and runway edges"""
    def __init__(self): self.c, self.n, self.k, self.off = [], [], [], []
    def add(self, q, off):          # q in s, t
        t0 = tangents(q); s = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]; u = np.arange(0, s[-1], 0.25); ip = lambda v: np.interp(u, s, v); t = np.stack([ip(t0[:, 0]), ip(t0[:, 1])], 1); t /= np.hypot(*t.T)[:, None]
        self.c.append(np.stack([ip(q[:, 0]), ip(q[:, 1])], 1)); self.n.append(np.stack([-t[:, 1], t[:, 0]], 1)); self.k.append(np.full(len(u), len(self.k))); self.off.append(np.full(len(u), off))
    def done(self): self.c, self.n, self.k, self.off = (np.concatenate(v) for v in (self.c, self.n, self.k, self.off)); return self


cell = lambda q: (np.clip(((T0 + TH - q[..., 1]) / H).astype(int), 0, NH - 1), np.clip(((q[..., 0] - S0) / H).astype(int), 0, NW - 1)); centre = lambda i, j: np.stack([S0 + (j + 0.5) * H, T0 + TH - (i + 0.5) * H], -1)
BAND = 3.2


def snap(lab, ln):
    """on both sides of the border lines the kind of ground found a few metres away reaches up to the line"""
    m = np.ones((NH, NW), np.uint8); i, j = cell(ln.c); m[i, j] = 0; own = np.full((NH, NW), -1, np.int32); own[i, j] = np.arange(len(ln.c)); d, near = cv2.distanceTransformWithLabels(m, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL); src = np.zeros(near.max() + 1, np.int32); src[near[i, j]] = own[i, j]; band = d * H < BAND
    I_, J_ = np.nonzero(band); k = src[near[I_, J_]]; p = centre(I_, J_); 
    for _ in range(2):          # nearest sample exactly
        for a in (-3, -1, 1, 3): q = np.clip(k + a, 0, len(ln.c) - 1); better = (ln.k[q] == ln.k[k]) & (((p - ln.c[q]) ** 2).sum(1) < ((p - ln.c[k]) ** 2).sum(1)); k = np.where(better, q, k)
    side = np.sign(((p - ln.c[k]) * ln.n[k]).sum(1) + 1e-9); new = lab[I_, J_].copy(); todo = np.ones(len(k), bool)
    for r in (4.4, 3.4, 2.4, 1.6, 1.1):
        q = ln.c[k] + ln.n[k] * (side * r)[:, None]; a, b = cell(q); ok = todo & (d[a, b] * H > 0.85 * r); new[ok] = lab[a[ok], b[ok]]; todo &= ~ok
    out = lab.copy(); out[I_, J_] = new
    # the outside of an edge line is the side with the lighter or green ground
    a, b = (out[cell(ln.c + ln.n * (s * 1.0))] for s in (1, -1)); return out, band, a, b


def borders(lab, band, ln, a, b, ap):
    """points on all borders with their normals"""
    diff = a != b; rank = np.array([2, 0, 1, 3, 2, 0]); up = np.where(rank[a] >= rank[b], 1.0, -1.0); n = max(1, int(8 / 0.25)); vote = np.convolve(np.where(diff, up, 0), np.ones(2 * n + 1), 'same'); up = np.where(vote >= 0, 1.0, -1.0); E = ln.c[diff] + ln.n[diff] * (up * ln.off)[diff][:, None]; EN = ln.n[diff]
    c, n = ap.outlines(); far = cKDTree(ln.c).query(c, distance_upper_bound=0.9)[0] > 0.9; k = far & (lab[cell(c + n * 0.6)] != lab[cell(c - n * 0.6)]); E, EN = np.vstack([E, c[k]]), np.vstack([EN, n[k]]); m = np.ones((NH, NW), np.uint8); m[cell(c[k])] = 0; band = band | (dist(m) < 2.0)          # outlines of slabs and service roads: exact as well
    G = {}; same = ~band
    for v in range(6): G[v] = cv2.GaussianBlur((lab == v).astype(np.float32), (0, 0), 1.1 / H)
    best = np.zeros((NH, NW), np.float32); smooth = np.zeros((NH, NW), np.uint8)
    for v in range(6): w = G[v] > best; best[w] = G[v][w]; smooth[w] = v
    lab = np.where(band, lab, smooth); P = []
    for di, dj in ((0, 1), (1, 0)):
        x, y = lab[:NH - di, :NW - dj], lab[di:, dj:]; i, j = np.nonzero(x != y); va, vb = x[i, j], y[i, j]; t = np.full(len(i), 0.5, np.float32); both = same[i, j] & same[i + di, j + dj]
        for u in range(6):
            for v in range(6):
                k = np.flatnonzero((va == u) & (vb == v) & both)
                if u == v or not len(k): continue
                d1 = G[u][i[k], j[k]] - G[v][i[k], j[k]]; d2 = G[u][i[k] + di, j[k] + dj] - G[v][i[k] + di, j[k] + dj]; t[k] = np.clip(d1 / np.maximum(d1 - d2, 1e-6), 0, 1)
        p = centre(i, j); p[:, 0] += dj * H * t; p[:, 1] -= di * H * t; P.append(p)
    del G; P = np.vstack(P); P = P[~np.isfinite(cKDTree(E).query(P, distance_upper_bound=0.9)[0])]
    T = cKDTree(P); q = np.zeros_like(P); N = np.zeros_like(P)          # local straight line through the neighbours
    for s in range(0, len(P), 200000):
        dd, k = T.query(P[s:s + 200000], k=8, distance_upper_bound=2.0); w = np.isfinite(dd).astype(float); X = P[np.minimum(k, len(P) - 1)]; m = (X * w[..., None]).sum(1) / w.sum(1)[:, None]; Y = (X - m[:, None]) * w[..., None]; C = np.einsum('nki,nkj->nij', Y, Y); th = 0.5 * np.arctan2(2 * C[:, 0, 1], C[:, 0, 0] - C[:, 1, 1]); nn = np.stack([-np.sin(th), np.cos(th)], 1); z = P[s:s + 200000]; q[s:s + 200000] = z - nn * ((z - m) * nn).sum(1)[:, None]; N[s:s + 200000] = nn
    return lab, np.vstack([E, q]), np.vstack([EN, N])


def main():
    t0 = time.time(); log = lambda *a: print('%5.1f' % (time.time() - t0), *a, flush=True); G = app(); g = Grid(G); M = app_masks(g, G); I = picture_st(g); log('masks of the app and NAIP 2024 on the runway grid')
    mk = load('sfo_markings.json'); lab = kinds(g, G, M, I, mk); ap = Aprons(g, M); lab = ap.paint(tidy(ap.paint(lab))); log('kinds of ground: ' + ', '.join('%s %.3f km2' % (n, (lab == v).sum() * H * H / 1e6) for v, n in enumerate(KINDS)))
    ln = Lines(); E = mk['edge']
    for e in E: q = g.st(np.array(e['pts'])); q = q[np.r_[True, np.hypot(*np.diff(q, axis=0).T) > 1e-3]]; ln.add(q, 0.32)
    for r in G['RWY']:
        w = G['RWY_W'] / 2
        for s in (-w, w):
            q = np.array([[r['a0'], r['c'] + s], [r['a1'], r['c'] + s]] if r['axis'] == 0 else [[r['c'] + s, r['a0']], [r['c'] + s, r['a1']]], float); ln.add(q, 0.0)
        box = [[r['a0'], r['c'] - w], [r['a1'], r['c'] - w], [r['a1'], r['c'] + w], [r['a0'], r['c'] + w]] if r['axis'] == 0 else [[r['c'] - w, r['a0']], [r['c'] + w, r['a0']], [r['c'] + w, r['a1']], [r['c'] - w, r['a1']]]; g.fill(lab, [box], DARK, st=True)
    ln.done(); lab, band, a, b = snap(lab, ln); lab = ap.paint(lab); a, b = (lab[cell(ln.c + ln.n * s)] for s in (1, -1)); lab, Q, N = borders(lab, band, ln, a, b, ap); log('%d border points' % len(Q))
    w, h = int(SW), int(TH); out = np.zeros((h, w, 4), np.uint8); out[..., :2] = 128; out[..., 3] = 255; T = cKDTree(Q); R = 3.0
    for i0 in range(0, h, 200):
        i, j = np.mgrid[i0:min(h, i0 + 200), 0:w]; p = np.stack([S0 + j + 0.5, T0 + TH - i - 0.5], -1).reshape(-1, 2); d, k = T.query(p, distance_upper_bound=R + 0.6, workers=2); f = np.flatnonzero(np.isfinite(d)); v = Q[k[f]] - p[f]; n = N[k[f]]; dn = (v * n).sum(1); dt = np.abs((v - n * dn[:, None])); dt = np.hypot(*dt.T); v = np.where((dt < 0.7)[:, None], n * dn[:, None], v); l = np.hypot(*v.T); v = np.where((l > R)[:, None], 0, v)
        x = p.copy(); u = v / np.maximum(l, 1e-6)[:, None]; x[f] -= u * 0.35; c, e = cell(x); o = out[i0:i0 + 200].reshape(-1, 4); o[:, 2] = lab[c, e]; o[f, :2] = np.clip(np.round(v / R * 127) + 128, 0, 255); out[i0:i0 + 200] = o.reshape(-1, w, 4)
    from PIL import Image; F = os.path.join(DATA, 'terrain', 'surface.webp'); Image.fromarray(out).save(F, lossless=True, quality=90, method=5, exact=True); log('data/terrain/surface.webp %d kB' % (os.path.getsize(F) // 1024))
    if '--look' in sys.argv: np.savez(os.path.join(sys.argv[sys.argv.index('--look') + 1], 'surface.npz'), lab=lab, out=out, Q=Q, N=N, I=I)


if __name__ == '__main__': main()


