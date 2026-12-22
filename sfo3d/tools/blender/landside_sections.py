"""Roof sections of the United maintenance base, the AirTrain maintenance facility and neighbours, measured in the 3DEP lidar
-> tools/blender/landside_sections.json (committed; read by landside_united.py). Heights are observed (`src: obs`).

    python3 tools/blender/landside_sections.py [--only key,key] [--pics DIR]

Method, per OSM footprint: the lidar surface (highest return per 0.5-m cell, height above the local grade) is turned into the building's
own axis; small roof plant is removed with a 3.5-m median; a regression tree cuts the footprint along the building axes where the roof
steps (smallest leaf 5 m, smallest step 0.7 m), leaves of equal height are joined again. The sections therefore share their
edges exactly. What stands more than 0.8 m above its section is returned as roof plant boxes (centre, size, height). The parapet is
the 90th percentile within 1 m of the section edge where it is 0.3 m or more above the roof."""
import argparse, json, math, os, sys
import cv2
import numpy as np
import shapely
from scipy.ndimage import distance_transform_edt
from shapely.geometry import Polygon
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from landside_lidar_measure import OSM, Cloud  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE)); OUT = os.path.join(HERE, 'landside_sections.json'); RES = 0.5
# key: (OSM ways, axis way or None, smallest leaf m, smallest step m, name)
BLD = {
    'at_facility': (['155878480'], 6.0, 1.0, 'AirTrain maintenance facility'),
    'ual_b84': (['155794272'], 7.0, 0.9, 'United Airlines Building 84'),
    'ual_b15': (['43677953'], 7.0, 0.9, 'United Airlines Building 15'),
    'ual_b68': (['112582351'], 7.0, 0.8, 'United Airlines Building 68'),
    'ual_techops': (['544557455'], 6.0, 0.8, 'United Technical Operations'),
    'ual_test_cells': (['389687258', '389687259'], 4.0, 0.8, 'United engine test cells'),
    'ual_shops_n': (['389687260', '389514646'], 5.0, 0.8, 'United support buildings beside the MOC hangar'),
    'ual_shops_w': (['1596005941', '1299117090'], 5.0, 0.8, 'United support buildings west of Building 15'),
    'nf_cargo': (['155792911', '1473685129', '1473685130', '1473685131', '1473685132', '389514647'], 6.0, 0.8, 'North field buildings (east of the MOC hangar)'),
    'nf_cargo_e': (['156006993'], 7.0, 0.8, 'North field building (north-east)'),
    'uscg': (['155793242', '155793243', '155793244'], 5.0, 0.8, 'Coast Guard Air Station hangar and garages'),
}


def axis_of(P):
    """unit vector of the longest facade direction (edge directions modulo 90 degrees, weighted by length)."""
    c = np.array(P.exterior.coords); e = np.diff(c, axis=0); L = np.hypot(*e.T); a = np.arctan2(e[:, 1], e[:, 0]) % (math.pi / 2)
    z = (L * np.exp(4j * a)).sum(); a0 = np.angle(z) / 4
    u, v = np.array([math.cos(a0), math.sin(a0)]), np.array([-math.sin(a0), math.cos(a0)])
    return (u, v) if (L * np.abs(e / L[:, None] @ u)).sum() >= (L * np.abs(e / L[:, None] @ v)).sum() else (v, -u)


def measure(C, P, leaf, step):
    P = P.buffer(0); u, v = axis_of(P); o = np.array(P.centroid.coords[0]); ground = C.ground(o[0], o[1], 0.5 * math.sqrt(P.area) + 20)
    loc = lambda q: np.c_[(np.asarray(q) - o) @ u, (np.asarray(q) - o) @ v]; wor = lambda q: o + np.outer(np.asarray(q)[:, 0], u) + np.outer(np.asarray(q)[:, 1], v)
    PL = shapely.transform(P, loc); x0, y0, x1, y1 = PL.bounds; x0, y0 = math.floor(x0) - 1.0, math.floor(y0) - 1.0; W, H = int((x1 - x0) / RES) + 4, int((y1 - y0) / RES) + 4
    i = C.inside(P.buffer(1.0)); q = loc(np.c_[C.x[i], C.z[i]]); c, r = ((q[:, 0] - x0) / RES).astype(int).clip(0, W - 1), ((q[:, 1] - y0) / RES).astype(int).clip(0, H - 1); h = C.h[i] - ground
    G = np.full(W * H, np.nan, np.float32); s = np.argsort(h); G[(r * W + c)[s]] = h[s]; G = G.reshape(H, W)
    yy, xx = np.mgrid[0:H, 0:W]; X, Y = x0 + (xx + .5) * RES, y0 + (yy + .5) * RES
    ins = shapely.contains_xy(PL, X.ravel(), Y.ravel()).reshape(H, W); core = shapely.contains_xy(PL.buffer(-0.8), X.ravel(), Y.ravel()).reshape(H, W)
    ok = core & ~np.isnan(G); idx = distance_transform_edt(~ok, return_distances=False, return_indices=True); F = G[tuple(idx)]
    M = cv2.medianBlur(F.astype(np.float32), 5); M = cv2.erode(cv2.dilate(M, np.ones((3, 3))), np.ones((3, 3)))
    k = 7; M8 = np.clip(np.round(M * 5), 0, 255).astype(np.uint8); M8 = cv2.medianBlur(M8, 2 * k + 1); base = M8.astype(np.float32) / 5
    # regression tree on the opened surface
    S1 = np.pad(np.cumsum(np.cumsum(np.where(ins, base, 0), 0), 1), ((1, 0), (1, 0))); S2 = np.pad(np.cumsum(np.cumsum(np.where(ins, base ** 2, 0), 0), 1), ((1, 0), (1, 0))); S0 = np.pad(np.cumsum(np.cumsum(ins.astype(float), 0), 1), ((1, 0), (1, 0)))
    box = lambda S, a, b, c_, d: S[b, d] - S[a, d] - S[b, c_] + S[a, c_]
    sse = lambda n, s1, s2: np.where(n > 0, s2 - s1 ** 2 / np.maximum(n, 1e-9), 0)
    leaves = []; ml = int(round(leaf / RES))

    def cut(a, b, c_, d):
        n, s1, s2 = box(S0, a, b, c_, d), box(S1, a, b, c_, d), box(S2, a, b, c_, d)
        if n < 16: return
        tot = sse(n, s1, s2); best = (0, None)
        for ax in (0, 1):
            lo, hi = (a, b) if ax == 0 else (c_, d)
            if hi - lo < 2 * ml: continue
            t = np.arange(lo + ml, hi - ml + 1)
            if ax == 0: n1, p1, q1 = (S[t, d] - S[a, d] - S[t, c_] + S[a, c_] for S in (S0, S1, S2))
            else: n1, p1, q1 = (S[b, t] - S[a, t] - S[b, c_] + S[a, c_] for S in (S0, S1, S2))
            g = tot - sse(n1, p1, q1) - sse(n - n1, s1 - p1, s2 - q1); g = np.where((n1 > 40) & (n - n1 > 40), g, 0)
            j = int(np.argmax(g))
            if g[j] > best[0]: best = (g[j], (ax, int(t[j])))
        # a cut must explain a step of `step` m over at least one leaf area
        if best[1] is None or best[0] < 0.25 * step ** 2 * (ml * ml * 2.0) or tot / n < (0.18 * step) ** 2: leaves.append((a, b, c_, d)); return
        ax, t = best[1]
        if ax == 0: cut(a, t, c_, d); cut(t, b, c_, d)
        else: cut(a, b, c_, t); cut(a, b, t, d)
    cut(0, H, 0, W)
    # each leaf: median; join neighbours of the same level
    hs = np.array([np.median(base[a:b, c_:d][ins[a:b, c_:d]]) for a, b, c_, d in leaves]); par = list(range(len(leaves)))

    def find(k_):
        while par[k_] != k_: k_ = par[k_]
        return k_
    order = sorted(((abs(hs[p] - hs[q_]), p, q_) for p in range(len(leaves)) for q_ in range(p) if
                    (min(leaves[p][1], leaves[q_][1]) - max(leaves[p][0], leaves[q_][0]) >= 0 and min(leaves[p][3], leaves[q_][3]) - max(leaves[p][2], leaves[q_][2]) >= 0) and
                    (min(leaves[p][1], leaves[q_][1]) - max(leaves[p][0], leaves[q_][0])) + (min(leaves[p][3], leaves[q_][3]) - max(leaves[p][2], leaves[q_][2])) > 2))
    rng = {k_: [hs[k_], hs[k_]] for k_ in range(len(leaves))}
    for dh, p, q_ in order:
        if dh > 0.55 * step: break
        p, q_ = find(p), find(q_)
        if p == q_: continue
        lo, hi = min(rng[p][0], rng[q_][0]), max(rng[p][1], rng[q_][1])
        if hi - lo <= step: par[p] = q_; rng[q_] = [lo, hi]
    groups = {}
    for k_ in range(len(leaves)): groups.setdefault(find(k_), []).append(leaves[k_])
    secs, plant, lab = [], [], np.full((H, W), -1)
    for gr in groups.values():
        g = unary_union([shapely.box(x0 + c_ * RES, y0 + a * RES, x0 + d * RES, y0 + b * RES) for a, b, c_, d in gr]).intersection(PL).buffer(0)
        for p in (g.geoms if hasattr(g, 'geoms') else [g]):
            if p.geom_type != 'Polygon' or p.area < 12: continue
            m = np.zeros((H, W), bool); m.flat[np.flatnonzero(shapely.contains_xy(p, X.ravel(), Y.ravel()))] = True; lab[m] = len(secs)
            inn = m & (distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1] * RES > 1.5); z = float(np.median(M[inn] if inn.sum() > 20 else M[m]))
            rim = m & (distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1] * RES <= 1.25) & ok; pz = float(np.percentile(G[rim], 60)) if rim.sum() > 20 else z
            res = base[inn] - z if inn.sum() > 20 else np.zeros(1)
            pts = wor(np.array(shapely.simplify(p, 0.15).exterior.coords))
            # least-squares plane (sloped roofs): rise per metre along u, v
            A = np.c_[X[inn], Y[inn], np.ones(inn.sum())]; co = np.linalg.lstsq(A, base[inn], rcond=None)[0] if inn.sum() > 60 else np.zeros(3)
            secs.append(dict(h=round(z, 2), parapet=round(max(0.0, min(pz - z, 2.0)), 2), rms=round(float(np.sqrt((res ** 2).mean())), 2), slope=[round(float(co[0]), 4), round(float(co[1]), 4)], area=round(p.area, 1),
                             poly=[[round(float(a), 2), round(float(b), 2)] for a, b in pts[:-1]], holes=[[[round(float(a), 2), round(float(b), 2)] for a, b in wor(np.array(hh.coords))[:-1]] for hh in p.interiors if Polygon(hh).area > 4]))
    zs = np.array([q_['h'] for q_ in secs] + [0.0]); Z = zs[lab]
    up = ((G - Z) > 0.8) & (lab >= 0) & ok & (distance_transform_edt(lab >= 0) * RES > 1.0)
    up = cv2.morphologyEx(cv2.morphologyEx(up.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)); n, L, st, ce = cv2.connectedComponentsWithStats(up)
    for a in range(1, n):
        bw, bh, ar = st[a, 2] * RES, st[a, 3] * RES, st[a, 4] * RES * RES
        if ar < 3.0 or ar / (bw * bh) < 0.42 or min(bw, bh) < 1.2: continue
        m = L == a; cxy = np.array([[x0 + (st[a, 0] + st[a, 2] / 2) * RES, y0 + (st[a, 1] + st[a, 3] / 2) * RES]]); w = wor(cxy)[0]
        plant.append(dict(c=[round(float(w[0]), 2), round(float(w[1]), 2)], size=[round(float(bw), 1), round(float(bh), 1)], h=round(float(np.percentile(G[m], 75)), 2), base=round(float(zs[int(np.bincount(lab[m][lab[m] >= 0]).argmax())]), 2)))
    plant.sort(key=lambda p_: -p_['size'][0] * p_['size'][1] * (p_['h'] - p_['base']))
    # quality: distance of the section heights from the lidar surface
    e = np.abs(np.where(ok, G - Z, np.nan))[lab >= 0]; e = e[~np.isnan(e)]
    return dict(axis=[round(float(u[0]), 5), round(float(u[1]), 5)], origin=[round(float(o[0]), 2), round(float(o[1]), 2)], ground=round(ground, 2), area=round(P.area, 1), fit=dict(median_abs_m=round(float(np.median(e)), 2), p80_abs_m=round(float(np.percentile(e, 80)), 2)),
                sections=sorted(secs, key=lambda q_: -q_['area']), plant=plant), (G, Z, lab)


# relief lean of the NAIP 2024 image per unit: roof points are imaged at (x + kx h, z + kz h); fitted by moving the lidar roof edges
# over the image gradient (units without a clear optimum take the trend of their neighbours)
LEAN = dict(at_facility=(0.10, -0.12), ual_b84=(0.30, -0.02), ual_b15=(0.31, -0.03), ual_b68=(0.18, 0.0), ual_techops=(0.34, -0.03), ual_test_cells=(0.34, 0.0),
            ual_shops_n=(0.35, -0.03), ual_shops_w=(0.20, 0.0), nf_cargo=(0.43, -0.02), nf_cargo_e=(0.45, 0.0), uscg=(0.40, 0.06))
NAIP_K = 0.57       # NAIP digital number (as sRGB) -> albedo (docs/research/buildings3d.md: apron concrete 0.56 in the image, 0.32 in the airfield bake)


def tones(O, n=8):
    """median NAIP tone of every roof section at its imaged position, quantised to n tones (k-means over the section areas)."""
    sys.path.insert(0, os.path.join(ROOT, 'tools', 'buildings')); import draw_lib as DLb
    A, T = DLb._naip(); lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4); inv = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
    S = []
    for k, b in O['buildings'].items():
        for p in b['parts']:
            for s in p['sections']:
                P = Polygon(s['poly'], s['holes']).buffer(0); Q = P.buffer(-1.5); Q = Q if Q.area > 8 else P; kx, kz = LEAN[k]
                x0, z0, x1, z1 = Q.bounds; X, Z = np.meshgrid(np.arange(x0, x1, .7), np.arange(z0, z1, .7)); ok = shapely.contains_xy(Q, X, Z)
                if ok.sum() < 4: S.append((s, None)); continue
                c = np.round((X[ok] + kx * s['h'] - T['x0']) / T['res'] - .5).astype(int); r = np.round((Z[ok] + kz * s['h'] - T['z0']) / T['res'] - .5).astype(int); m = (c >= 0) & (r >= 0) & (c < A.shape[1]) & (r < A.shape[0])
                S.append((s, lin(np.median(np.asarray(A[r[m], c[m]], float), 0)[::-1] / 255) * NAIP_K if m.sum() > 3 else None))
    V = np.array([v for s, v in S if v is not None]); W = np.array([s['area'] for s, v in S if v is not None]); C = V[np.argsort(V.mean(1))[np.linspace(0, len(V) - 1, n).astype(int)]]
    for _ in range(60):
        L = np.argmin(((V[:, None] - C[None]) ** 2).sum(2), 1); C = np.array([np.average(V[L == i], 0, W[L == i]) if (L == i).any() else C[i] for i in range(n)])
    for s, v in S: s['tone'] = int(np.argmin(((v - C) ** 2).sum(1))) if v is not None else int(np.argmax(np.bincount(L)))
    O['tones'] = [[int(round(q * 255)) for q in inv(c)] for c in C]; print('tones (sRGB of the albedo)', O['tones'], np.bincount(L, W).round())


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--only'); ap.add_argument('--pics'); ap.add_argument('--tones', action='store_true', help='only renew the roof tones'); a = ap.parse_args()
    if a.tones:
        O = json.load(open(OUT)); tones(O); json.dump(O, open(OUT, 'w'), separators=(',', ':')); return
    O = json.load(open(OUT)) if os.path.exists(OUT) else {}
    O['about'] = 'roof sections above local grade measured in USGS 3DEP lidar CA_CaliforniaGaps_3_B23 (public domain) inside OpenStreetMap footprints (ODbL 1.0) by tools/blender/landside_sections.py; world frame ltp-nad83-2011'
    C = Cloud(['north_field', 'north_east', 'west']); O.setdefault('buildings', {})
    for k in (a.only.split(',') if a.only else BLD):
        ways, leaf, step, name = BLD[k]; parts = []
        for w in ways:
            d, (G, Z, lab) = measure(C, Polygon(OSM[w]['pts']), leaf, step); d['way'] = w; parts.append(d)
            print('%-15s %s area %7.0f ground %.2f sections %2d plant %3d fit %s heights %s' % (k, w, d['area'], d['ground'], len(d['sections']), len(d['plant']), d['fit'], [s_['h'] for s_ in d['sections']][:14]))
            if a.pics:
                from matplotlib import cm
                t = lambda A: (cm.turbo(np.clip(np.nan_to_num(A) / max(8, np.nanpercentile(G, 99)), 0, 1))[:, :, 2::-1] * 255).astype(np.uint8)
                cv2.imwrite(os.path.join(a.pics, 'sec_%s_%s.png' % (k, w)), cv2.resize(np.concatenate([t(G), t(np.where(lab >= 0, Z, np.nan))], 1), None, fx=2, fy=2, interpolation=cv2.INTER_NEAREST))
        O['buildings'][k] = dict(name=name, parts=parts)
    tones(O); json.dump(O, open(OUT, 'w'), separators=(',', ':')); print(os.path.getsize(OUT) // 1024, 'kB')


if __name__ == '__main__':
    main()
