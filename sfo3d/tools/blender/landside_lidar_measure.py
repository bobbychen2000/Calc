"""Observed heights for the landside assets, measured in the 3DEP lidar that landside_lidar_fetch.py stores in refs/cache/lidar/
-> tools/blender/landside_lidar_obs.json (committed; read by landside_airtrain.py, landside_geom.py, landside_united.py and
verify_landside.py). All heights are metres above the local grade: the median NAVD88 height of the ground returns (class 2)
around the object, which is subtracted (key `ground`), because the scene puts every asset on its own grade.

    python3 tools/blender/landside_lidar_measure.py [--only guideway,stations,facility,ltp,grid]

Groups
  guideway   deck level every 5 m along the OSM AirTrain tracks (west of x -1700) and along the SFO Museum guideway polygon
             (terminal area): the low surface between the trough walls = 20th percentile of the returns within 1.1 m of the track
             centre that lie on the deck; trough-wall top = 95th percentile 2-3 m off the centre
  stations   West Field Road / RCC / LTP station roofs and platforms
  ltp        Long-Term Parking garages: decks, PV canopies, light well, towers (fitted rectangles and planes)
  facility   AirTrain maintenance facility: main roof, south annex
  grid       roof heights of every landside building on a 4-m grid -> landside_lidar_grid.json (reference of verify_landside.py)"""
import argparse, json, math, os, sys
import cv2
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
CACHE = os.path.join(ROOT, 'refs', 'cache', 'lidar'); OUT = os.path.join(HERE, 'landside_lidar_obs.json')
OSM = json.load(open(os.path.join(HERE, 'landside_osm.json')))['ways']


class Cloud:
    def __init__(self, names):
        a = [np.load(os.path.join(CACHE, 'ls_%s.npz' % n)) for n in names]
        self.x = np.concatenate([d['x'] + float(d['x0']) for d in a]); self.z = np.concatenate([d['z'] + float(d['z0']) for d in a])
        self.h = np.concatenate([d['h'] for d in a]); self.cls = np.concatenate([d['cls'] for d in a])
        # 8-m bins for quick windows
        self.bx0, self.bz0 = float(self.x.min()), float(self.z.min()); self.nb = int((self.x.max() - self.bx0) / 8) + 2
        k = ((self.z - self.bz0) / 8).astype(np.int64) * self.nb + ((self.x - self.bx0) / 8).astype(np.int64)
        o = np.argsort(k, kind='stable'); self.x, self.z, self.h, self.cls = self.x[o], self.z[o], self.h[o], self.cls[o]
        self.start = np.searchsorted(k[o], np.arange((int((self.z.max() - self.bz0) / 8) + 2) * self.nb + 1))

    def win(self, x0, z0, x1, z1):
        out = []
        for iz in range(max(0, int((z0 - self.bz0) / 8)), int((z1 - self.bz0) / 8) + 1):
            a, b = max(0, int((x0 - self.bx0) / 8)), min(self.nb - 1, int((x1 - self.bx0) / 8))
            if a > b or (iz * self.nb + b + 1) >= len(self.start): continue
            s, e = self.start[iz * self.nb + a], self.start[iz * self.nb + b + 1]
            if e > s: out.append(np.arange(s, e))
        i = np.concatenate(out) if out else np.zeros(0, np.int64)
        m = (self.x[i] >= x0) & (self.x[i] <= x1) & (self.z[i] >= z0) & (self.z[i] <= z1)
        return i[m]

    def ground(self, x, z, r=30.0):
        for rr in (r, 2 * r, 4 * r):
            i = self.win(x - rr, z - rr, x + rr, z + rr); g = self.h[i][self.cls[i] == 2]
            if len(g) > 200: return float(np.median(g))
        return float('nan')

    def inside(self, poly):
        i = self.win(*poly.bounds); shapely.prepare(poly)
        return i[shapely.contains_xy(poly, self.x[i], self.z[i])]


def smooth(v, w):
    """running median, then running mean, over +-w samples (nan-aware, ends shortened)."""
    v = np.asarray(v, float); n = len(v)
    f = lambda a, fn: np.array([fn(a[max(0, i - w):i + w + 1]) for i in range(n)])
    return f(f(v, np.nanmedian), np.nanmean)


def level_along(C, line, lo, hi, step=5.0):
    """[(x, z, deck above grade, wall top above grade or nan)] every `step` m along a track centre line."""
    n = max(2, int(round(line.length / step)) + 1); out = []
    for s in np.linspace(0, line.length, n):
        p = line.interpolate(s); a, b = line.interpolate(max(0, s - 1)), line.interpolate(min(line.length, s + 1))
        d = np.array([b.x - a.x, b.y - a.y]); d /= np.hypot(*d) + 1e-12
        i = C.win(p.x - 6, p.y - 6, p.x + 6, p.y + 6); dx, dz = C.x[i] - p.x, C.z[i] - p.y
        u, v = dx * d[0] + dz * d[1], np.abs(-dx * d[1] + dz * d[0]); h = C.h[i]; g = C.ground(p.x, p.y)
        q = (np.abs(u) < 3) & (h - g > lo) & (h - g < hi); c, w = h[q & (v < 1.1)], h[q & (v > 1.9) & (v < 3.0)]
        out.append((p.x, p.y, float(np.percentile(c, 20)) - g if len(c) >= 12 else np.nan, float(np.percentile(w, 95)) - g if len(w) >= 12 else np.nan))
    return np.array(out)


def guideway(C):
    """west part: one table per OSM track way; terminal area: the skeleton of the guideway polygon."""
    rows = []
    for i, w in OSM.items():
        if w['tags'].get('railway') != 'monorail' or 'tunnel' in w['tags']: continue
        P = np.array(w['pts']); L = LineString(P)
        if P[:, 0].max() > -1745:          # the two long ways continue to the terminals: only their western part here
            L = L.intersection(shapely.box(-2400, -2400, -1745, 420))
            L = max(L.geoms, key=lambda q: q.length) if hasattr(L, 'geoms') else L
        t = level_along(C, L, 6.5, 26.0)
        ok = ~np.isnan(t[:, 2])
        if ok.sum() < 1: continue
        rows.append((i, t))
    # a train standing on the track or a canopy over it reads high: reject samples more than 0.6 m above the lowest level of any
    # track sample within 25 m, then fill along the way
    A = np.concatenate([t for _, t in rows]); out = {}
    for i, t in rows:
        h = t[:, 2].copy()
        for k in range(len(h)):
            nb = np.hypot(A[:, 0] - t[k, 0], A[:, 1] - t[k, 1]) < 25; m = np.nanpercentile(A[nb, 2], 15)
            if not np.isnan(h[k]) and h[k] > m + 1.3: h[k] = np.nan
        if np.isnan(h).all(): continue
        k = np.arange(len(h)); ok = ~np.isnan(h); h = np.interp(k, k[ok], h[ok]); h = smooth(h, 2) if len(h) > 4 else np.full(len(h), np.median(h))
        out[i] = [[round(float(a), 2), round(float(b), 2), round(float(c), 2)] for a, b, c in zip(t[:, 0], t[:, 1], h)]
    wall = [q for _, t in rows for q in (t[:, 3] - t[:, 2]) if not np.isnan(q) and 0.2 < q < 3]
    return dict(tracks=out, wall_above_deck_m=round(float(np.median(wall)), 2), n_samples=int(sum(len(v) for v in out.values())))

def raster(C, box, res=0.25, lo=None, hi=None):
    """highest return per cell (nan where none), world box."""
    i = C.win(*box); W, H = int(round((box[2] - box[0]) / res)), int(round((box[3] - box[1]) / res)); h = C.h[i]
    m = np.ones(len(i), bool) if lo is None else (h > lo) & (h < hi); i, h = i[m], h[m]
    c = np.minimum(((C.x[i] - box[0]) / res).astype(int), W - 1); r = np.minimum(((C.z[i] - box[1]) / res).astype(int), H - 1)
    G = np.full(W * H, np.nan); o = np.argsort(h); G[(r * W + c)[o]] = h[o]
    return G.reshape(H, W)


def blobs(C, box, lo, hi, res=0.25, close=1.0, open_=0.6, amin=6.0):
    """connected roof areas between two heights (NAVD88): [dict(rect 4 corners, size, area, fill, h percentiles, centre)] by area."""
    import cv2
    M = (~np.isnan(raster(C, box, res, lo, hi))).astype(np.uint8)
    k = lambda m: np.ones((max(1, int(round(m / res))) | 1,) * 2, np.uint8)
    M = cv2.morphologyEx(cv2.morphologyEx(M, cv2.MORPH_CLOSE, k(close)), cv2.MORPH_OPEN, k(open_))
    n, L, st, ce = cv2.connectedComponentsWithStats(M); out = []
    for a in range(1, n):
        area = st[a, 4] * res * res
        if area < amin: continue
        cs, _ = cv2.findContours((L == a).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); c = max(cs, key=len)
        r = cv2.minAreaRect(c); q = cv2.boxPoints(r); w = lambda p: [round(float(box[0] + (p[0] + .5) * res), 2), round(float(box[1] + (p[1] + .5) * res), 2)]
        P = Polygon([w(p) for p in q]); j = C.inside(P); h = C.h[j]; h = h[(h > lo) & (h < hi)]
        out.append(dict(rect=[w(p) for p in q], size=[round(v * res + res, 2) for v in sorted(r[1], reverse=True)], area=round(area, 1), fill=round(area / max(P.area, .01), 2),
                        centre=w(ce[a]), h=[round(float(v), 2) for v in np.percentile(h, [5, 25, 50, 75, 95])]))
    return sorted(out, key=lambda b: -b['area'])


def agl(b, g):
    b = dict(b); b['h'] = [round(v - g, 2) for v in b['h']]; b['ground'] = round(g, 2); return b


def stations(C):
    """the AirTrain stations west of the terminals: canopy roof (oriented rectangle of the roof returns around the OSM platform,
    eaves / crown height) and the round stair towers beside them; LTP: cross-section levels (roof slab, eaves, platform, link)."""
    out = {}
    for k, i, lo, hi in (('RCC', '700618559', 12.2, 14.6), ('WFR_IN', '700740486', 13.2, 14.8), ('WFR_OUT', '700740487', 13.2, 14.8)):
        P = Polygon(OSM[i]['pts']); g = C.ground(P.centroid.x, P.centroid.y, 40); j = C.inside(P.buffer(0.8 if k == 'RCC' else 4.5)); h = C.h[j] - g; m = (h > lo) & (h < hi)
        ax = np.array(P.minimum_rotated_rectangle.exterior.coords); e = ax[1:3] - ax[0:2]; u = e[np.argmax(np.hypot(*e.T))]; u = u / np.hypot(*u); n = np.array([-u[1], u[0]])
        q = np.c_[C.x[j][m], C.z[j][m]]; s_, t_ = q @ u, q @ n
        ext = lambda v: [float(np.percentile(v, .4)), float(np.percentile(v, 99.6))]
        S, T = ext(s_), ext(t_); edge = np.minimum(t_ - T[0], T[1] - t_) < 1.0; mid = np.abs(t_ - .5 * (T[0] + T[1])) < 1.0
        rect = [[round(float(v), 2) for v in u * a_ + n * b_] for a_, b_ in ((S[0], T[0]), (S[1], T[0]), (S[1], T[1]), (S[0], T[1]))]
        tw = [agl(b, g) for b in blobs(C, P.buffer(12).bounds, g + 15.0, 45.0, close=0.8, amin=8.0) if max(b['size']) < 7]
        out[k] = dict(rect=rect, L=round(S[1] - S[0], 2), W=round(T[1] - T[0], 2), eaves=round(float(np.median(h[m][edge])), 2), crown=round(float(np.median(h[m][mid])), 2), towers=tw, ground=round(g, 2))
    P = Polygon(OSM['1086578540']['pts']); g = C.ground(-2202, -1807, 40); c = np.array(P.centroid.coords[0]); q = np.array(OSM['1086578540']['pts'])
    u = q[1] - q[0]; L = np.hypot(*u); u /= L; n = np.array([-u[1], u[0]]); j = C.inside(P.buffer(16)); d = np.c_[C.x[j], C.z[j]] - c; a_, v = d @ u, np.abs(d @ n); h = C.h[j] - g; m = np.abs(a_) < L / 2 - 4
    pk = lambda sel, lo, hi: round(float(np.median(h[m & sel & (h > lo) & (h < hi)])), 2)
    out['LTP'] = dict(ground=round(g, 2), roof=pk((v > 2) & (v < 4.5), 18.8, 19.8), roof_edge=pk((v > 5.3) & (v < 6.2), 19.7, 20.0), skylight=pk(v < 1, 19.8, 20.4), eaves=pk((v > 6.6) & (v < 7.6), 17.8, 18.3),
                      platform=pk(v < 1.0, 14.8, 15.3), deck=pk((v > 8.3) & (v < 10), 13.2, 13.75), deck_wall=pk((v > 10.2) & (v < 11.5), 14.3, 14.9), train_top=pk((v > 7) & (v < 9.5), 17.1, 17.6))
    lk = Polygon([(-2236.2, -1835.4), (-2234.3, -1831.4), (-2224.5, -1836.0), (-2226.4, -1840.0)]); hh = C.h[C.inside(lk)] - g
    out['LTP'].update(link_roof=round(float(np.median(hh[hh > 17])), 2), link_floor=round(float(np.median(hh[(hh > 14.2) & (hh < 15)])), 2))
    return out


def facility(C):
    P = Polygon(OSM['155878480']['pts']); g = C.ground(P.centroid.x, P.centroid.y, 60); b = P.buffer(3).bounds
    return dict(roofs=[agl(q, g) for q in blobs(C, b, 11.0 + 3.0, 40.0, res=.5, close=1.0, amin=60.0)], main=[agl(q, g) for q in blobs(C, b, 18.4, 21.0, res=.5, amin=60.0)],
                annex=[agl(q, g) for q in blobs(C, b, 14.0, 18.2, res=.5, amin=60.0)], plant=[agl(q, g) for q in blobs(C, b, 20.3, 40.0, res=.5, close=1.5, amin=3.0)][:12],
                deck_fan=round(float(np.nanmedian(C.h[C.inside(Polygon([(-2160, -556), (-2140, -562), (-2150, -590), (-2168, -588)]))])) - g, 2))


def plane_fit(C, poly, g):
    """height above grade of the surface inside `poly`: plane z = c + a (x - xc) + b (z - zc), robust to cars / edges."""
    q = poly.buffer(-0.8); i = C.inside(q); x, z, h = C.x[i], C.z[i], C.h[i] - g; xc, zc = poly.centroid.x, poly.centroid.y; k = np.abs(h - np.median(h)) < 2.5
    for _ in range(4):
        A = np.c_[x[k] - xc, z[k] - zc, np.ones(k.sum())]; co = np.linalg.lstsq(A, h[k], rcond=None)[0]; r = h - (co[0] * (x - xc) + co[1] * (z - zc) + co[2]); k = np.abs(r) < max(.1, 2.5 * np.median(np.abs(r[k])))
    return dict(c=[round(float(xc), 2), round(float(zc), 2)], h=round(float(co[2]), 2), grad=[round(float(co[0]), 4), round(float(co[1]), 4)], res=round(float(np.median(np.abs(r[k]))), 2))


def in_axis(C, P, u, lo, hi, amin, res=0.5, open_=2, inside=0.0):
    """rectangles in the axis frame (u, v = u turned +90 deg towards +z) where the surface height above grade lies in lo..hi."""
    u = np.asarray(u, float) / np.hypot(*u); v = np.array([-u[1], u[0]]); o = np.array(P.centroid.coords[0]); g = C.ground(o[0], o[1], 220); i = C.inside(P.buffer(-inside if inside else 0.5))
    a = (C.x[i] - o[0]) * u[0] + (C.z[i] - o[1]) * u[1]; b = (C.x[i] - o[0]) * v[0] + (C.z[i] - o[1]) * v[1]; h = C.h[i] - g
    a0, b0 = np.floor(a.min()) - 2, np.floor(b.min()) - 2; W, H = int((a.max() - a0) / res) + 4, int((b.max() - b0) / res) + 4; T = np.full((H, W), -9.)
    np.maximum.at(T, (((b - b0) / res).astype(int), ((a - a0) / res).astype(int)), h); T = np.where(T < -8, cv2.dilate(T.astype(np.float32), np.ones((3, 3))), T)
    m = ((T > lo) & (T < hi)).astype(np.uint8); m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3))), cv2.MORPH_OPEN, np.ones((open_ * 2 + 1,) * 2)); n, L, st, ce = cv2.connectedComponentsWithStats(m); out = []
    w = lambda p, q: [round(float(t), 2) for t in o + u * p + v * q]
    for k in range(1, n):
        ar = st[k, 4] * res * res
        if ar < amin: continue
        jj, ii = np.where(L == k); p0, p1 = a0 + np.percentile(ii, .5) * res, a0 + (np.percentile(ii, 99.5) + 1) * res; q0, q1 = b0 + np.percentile(jj, 1) * res, b0 + (np.percentile(jj, 99) + 1) * res
        R = Polygon([w(p0, q0), w(p1, q0), w(p1, q1), w(p0, q1)]); out.append(dict(rect=[w(p0, q0), w(p1, q0), w(p1, q1), w(p0, q1)], size=[round(float(p1 - p0), 1), round(float(q1 - q0), 1)], fill=round(float(ar / ((p1 - p0) * (q1 - q0))), 2), h=round(float(np.median(T[L == k])), 2),
                                 **({'plane': plane_fit(C, R, g)} if lo > 0 else {})))
    return round(float(g), 2), sorted(out, key=lambda d: -d['size'][0] * d['size'][1])


def ltp(C):
    """Long-Term Parking Garages: deck levels, PV canopies, light well, helices, towers and the link bridges."""
    import landside_geom as LG
    out = {}
    P2 = LG.sfom_union('Long-Term Parking Garage 2'); P1 = LG.sfom_union('Long-Term Parking Garage 1')
    def axis(P):
        r = np.array(P.minimum_rotated_rectangle.exterior.coords); e = max((r[i + 1] - r[i] for i in range(4)), key=lambda q: np.hypot(*q)); return e / np.hypot(*e)
    u2 = axis(P2); u2 = np.array([.4226, .9063]) if abs(u2[0] * .4226 + u2[1] * .9063) < .9 and abs(-u2[1] * .4226 + u2[0] * .9063) < .9 else u2
    g, pv = in_axis(C, P2, u2, 20.4, 25.5, 60); out['ltp2'] = dict(axis=[round(float(q), 5) for q in u2], ground=g, high=pv, well=in_axis(C, P2, u2, -5, 6.0, 60, inside=6.0)[1], deck=in_axis(C, P2, u2, 17.6, 19.4, 3000, open_=1)[1][:1])
    u1 = axis(P1); g, hi = in_axis(C, P1, u1, 22.5, 40, 6, open_=1); out['ltp1'] = dict(axis=[round(float(q), 5) for q in u1], ground=g, high=hi, voids=in_axis(C, P1, u1, -5, 8, 30, inside=2.0)[1], deck=in_axis(C, P1, u1, 19.0, 21.0, 3000, open_=1)[1][:1])
    i = C.inside(P1.buffer(-1)); h = C.h[i] - g; H, e = np.histogram(h[(h > 10) & (h < 26)], np.arange(10, 26.2, .2)); out['ltp1']['hist'] = [[round(float(e[k]), 1), int(H[k])] for k in np.argsort(-H)[:8]]
    return out


def grid(step=4.0, r=0.8):
    """observed roof heights for the verifier: every `step` m inside each landside building the median return height above the local
    grade, kept only where the surface is flat (5-95 % spread < 0.6 m) or a plane (residual < 0.4 m) -> landside_lidar_grid.json {key: {g, p: [[x, z, h]]}}."""
    import landside_geom as LG
    out = {}; names = ('north_field', 'west', 'terminals', 'superbay'); clouds = {}
    for B in LG.build_all()[0]:
        P = B.footprint_w; b = P.bounds; got = None
        for n in names:
            d = clouds.get(n) or clouds.setdefault(n, Cloud([n]))
            bb = shapely.box(d.x.min(), d.z.min(), d.x.max(), d.z.max())
            if bb.intersection(P).area > 0.7 * P.area: got = d; break
        if B.key == 'nf_cargo_e': got = Cloud(['north_field', 'north_east'])      # (it straddles the edge of two downloads)
        if got is None: print(B.key, 'no lidar'); continue
        g = float(getattr(B, 'grade', None) or got.ground(*P.centroid.coords[0], 60.0)); q = P.buffer(-1.0); X, Z = np.meshgrid(np.arange(np.floor(b[0]) + 2, b[2], step), np.arange(np.floor(b[1]) + 2, b[3], step)); ok = shapely.contains_xy(q, X, Z); pts = []
        for x, z in zip(X[ok], Z[ok]):
            i = got.win(x - r, z - r, x + r, z + r)
            if len(i) < 4: continue
            h = got.h[i]
            if len(i) >= 6:                              # sloped roofs: plane through the returns, value at the point
                M = np.c_[got.x[i] - x, got.z[i] - z, np.ones(len(i))]; c = np.linalg.lstsq(M, h, rcond=None)[0]; e = h - M @ c
                if np.hypot(c[0], c[1]) < 1.4 and np.percentile(e, 95) - np.percentile(e, 5) < 0.4: pts.append([int(x), int(z), round(float(c[2]) - g, 2)]); continue
            if np.percentile(h, 95) - np.percentile(h, 5) < 0.6: pts.append([int(x), int(z), round(float(np.median(h)) - g, 2)])
        out[B.key] = dict(ground=round(g, 2), p=pts); print(B.key, round(g, 2), len(pts), 'of', int(ok.sum()))
    f = os.path.join(HERE, 'landside_lidar_grid.json'); json.dump(dict(about='roof heights above the local grade on a %g-m grid, USGS 3DEP lidar CA_CaliforniaGaps_3_B23 (public domain), landside_lidar_measure.py --only grid; reference for verify_landside.py' % step, buildings=out), open(f, 'w'), separators=(',', ':'))
    return dict(file=os.path.basename(f), n=sum(len(v['p']) for v in out.values()))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--only'); a = ap.parse_args()
    O = json.load(open(OUT)) if os.path.exists(OUT) else {}
    O['about'] = 'heights above local grade measured in USGS 3DEP lidar CA_CaliforniaGaps_3_B23 (public domain; work unit survey 2023) by tools/blender/landside_lidar_measure.py; world frame ltp-nad83-2011'
    O['source'] = json.load(open(os.path.join(CACHE, 'SOURCES.json')))
    groups = dict(guideway=lambda: guideway(Cloud(['north_field', 'west', 'terminals'])),
                  stations=lambda: stations(Cloud(['north_field', 'west'])), facility=lambda: facility(Cloud(['west'])), ltp=lambda: ltp(Cloud(['north_field', 'west'])), grid=grid)
    for k in (a.only.split(',') if a.only else groups):
        O[k] = groups[k](); print(k, 'done')
    json.dump(O, open(OUT, 'w'), separators=(',', ':')); print(os.path.getsize(OUT) // 1024, 'kB')


if __name__ == '__main__':
    main()
