"""The roof in 3-D from its survey on the near-nadir aerial (survey/roof.json) and a few measured heights.

    python3 -I model/roof_solve.py            # -> survey/roof_3d.json (+ a report)

Every roof-plane polygon of roof.json is drawn in p29 pixels.  A vertex lies on its pixel's ray through the registered
aerial camera, so only its height is unknown; each plane is z = a X + b Y + c.  Least squares over all of them:
  * every vertex of a plane lies on that plane (2 cm);
  * planes of the same storey that share a vertex (within 4 px) share its 3-D point; a one-storey roof vanishing under
    a two-storey eave meets that eave in the image but is a different point, so storeys never share;
  * eave vertices sit at their block's eave height, an unknown with a prior (EAVE below);
  * ridges are level; sloped planes have a pitch near PITCH and fall the way the survey says (downhill_img); the deck
    is flat.
Heights are metres above the pool deck (Z = 0).  The measured heights (tools/epi.py: aerial rays drawn into p28 / the
video's rear frames): one-storey eaves 3.1 (north porch) - 3.6 (patio wing PB), two-storey eaves 6.3-6.5, the core's
hip apex ~8.5 (so ~28 deg pitch), the balcony gable's apex ~7.5-8.0.
"""
import json
import os
import sys

import numpy as np
from scipy.optimize import brentq, least_squares

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
from model import frame  # noqa: E402
from tools import cams as CAMS  # noqa: E402

AERIAL = 'photos/p29_ddf5dc.jpg'
PITCH = 28.0                     # deg, prior for every sloped plane (6.4 / 12)
# round 3 (the lead's camera diagnosis, 2026-12-05): p29 was registered on deck-level points only, so its rays shear with
# height at the house.  Corners triangulated in the video's rear frames (SfM cameras, 1-4 px) -- the balcony gable's apex
# (-7.79, -1.96, 8.05), its eave corners (-7.81, 1.14, 6.43) / (-7.66, -4.88, 6.58), the core's NE eave corner
# (-10.48, 6.34, 6.54), the patio wing's NE eave corner (0.50, -10.51, 3.60) -- lay 0.13-0.21 m north (+Y) of the solve's
# points at 6.4-8 m.  Modelled as the aerial's centre moved by AERIAL_SHIFT with its deck-level homography kept: a
# pixel's ray goes through the same deck point (z 0) from C + AERIAL_SHIFT, i.e. +Y 1.38 z / 49 m (0.18 m at 6.5 m).
# Per corner the centre offset reads x -0.8..+0.8 (noise), y 0.85-1.97 (mean 1.38).  It is applied to the TWO-STOREY
# roofs only: the one-storey eave corners (patio wing, north porch) already reproject within 1-3 px in the SfM frames
# 130900 / 154700 / 155000 / 158300, and the same shift there (+0.10 m at 3.6) made them 4-8 px off (tried: the shear is
# not linear in height -- or the survey's one-storey pixels absorb it; a camera model cannot do both).
AERIAL_SHIFT = (0.0, 1.38, 0.0)
SHIFT_STOREYS = (2,)
EAVE = {1: (3.35, 0.35), 2: (6.50, 0.08)}           # storey -> (prior m above the deck, sigma); 2: 6.43-6.58 measured
EAVE_BLOCK = {'north_porch': (3.10, 0.10), 'patio_1st': (3.60, 0.10)}   # measured
EAVE_KINDS = ('eave', 'eave_over_lower_roof', 'eave_end')
MERGE_PX = 4.5
# ---- corrections from the oblique views (round 2: this file is the single source of the roofs; zones/house.py and
# zones/roof_details.py both read survey/roof_3d.json and apply no height corrections of their own) -------------------
# garage + north wing: the 28 deg prior stood 0.5-0.65 m above the roof's silhouette in p01 (front photo, fitted
# camera); ~19 deg puts the garage ridge at ~4.8 and the north wing's at ~5.1.
# round 3 rear (checker): the patio wing PB's hip roof is LOW -- its apex reads z 4.85 in the SfM frames 137200 (u 399, v 275)
# and 154700 (u 108, v 263; both within 1-2 px of z 4.85, 30-43 px under the 28 deg prior's 5.72), p21 / p18 / p26 agree
# (a ~1.5 m band of the upper storey's shingle wall shows above it): ~17 deg over its 3.6 eave
PITCH_BLOCK = {'garage_wing': (18.5, 1.0), 'north_wing': (18.0, 1.0), 'patio_1st': (17.0, 3.0)}
# the garage's south gable: 26 deg (the aerial's ridge displacement + p01's apex); the balcony gable ~27.5 deg
PITCH_PLANE = {'gb_w': (26.0, 1.5), 'gb_e': (26.0, 1.5), 'bg_n': (27.5, 2.0), 'bg_s': (27.5, 2.0),
               # round 3 rear: the wraparound porch's east / south legs (ep, spb, wpb) are ONE low roof with PB.  The
               # aerial draws the ep / pb_s valley and the ep / spb and spb / wpb hips at ~45 deg in plan (equal
               # pitches either side), p18 shows ep meeting the south wing's upper wall ~0.7 m over its eave (~15-17
               # deg); their 27 deg was the 28 deg prior (no photo sees spb / wpb: trees).  Left at 27 they forced PB's
               # valley node 0.5 m up (a 23-sigma residual).
               'ep': (17.0, 1.5), 'spb': (17.0, 1.5), 'wpb': (17.0, 1.5),
               # round 5 (camera lane + own checks): the west / south-west legs a_n, a_w, sp are the same ~17 deg roof.
               # The a_w / sp hip runs at ~45 deg in plan from the porch corner into the house's inner corner (frames
               # 27400 and 25000 both: their hip lines fit only p(a_w) ~ p(sp), the solve's 22.7 / 14.2 missed 27400's
               # by 51 px); hero (fitted 2.6 px) puts sp's junction with the upper wall on the 16 deg line, frame 25000
               # a_w's on the west wall at ~4.25 (16.5 deg).  The solve's 14-25 deg came from the 28 deg prior against
               # the strips the aerial sees under the eaves.  Tight (0.3): the held nodes they share with swp / cwk
               # (a few cm off a 17 deg plane) had tilted sp to 12 and a_n to 20 deg; each plane's vertices lie on its
               # own plane, and the house builds sp's valley with swp as their true intersection (VALLEY_TRUE).
               'a_n': (17.0, 0.3), 'a_w': (17.0, 0.3), 'sp': (17.0, 0.3)}
# measured ridge heights (plane id -> (z, sigma)): the balcony gable's apex (p21: 0.2 m under the first solve; epi 7.5-8.0)
RIDGE_Z = {'bg_n': (8.05, 0.01), 'bg_s': (8.05, 0.01),     # round 3: triangulated 8.05 (was 7.97 on the sheared rays)
           'pb_n': (4.85, 0.02), 'pb_s': (4.85, 0.02)}     # round 3 rear: the patio wing's ridge (137200 / 154700)
# the north porch roof: the aerial sees only the 0.3-0.5 m strip outside the two-storey eave; in p28 both planes run on
# up-slope under that eave to the upper walls (the NC north wall with the triple window beside the north chimney, the
# NC east wall).  plane id -> (axis, wall line): the same lines as zones/house.py NC_Y_N / BG_X_WALL.
UNDER_WALL = {'ncp_n': ('y', 5.60)}        # (ncp_e's surveyed strip already ends on the NC east wall line, x -11.0)
GARAGE_GABLE_PITCH = 26.0        # rebuilt symmetric after the solve (garage_gable below)
# survey corrections (p29 at 3.5x): the diagonal front-porch leg is one shed sloping SW from under the front gable FG's
# eave to the porch eave; the small entry gable over the steps (apex ~(725,1249), ridge NE-SW) stands on it and is built
# in model/zones/house.py.  (The survey's two gable planes put the leg's NW valley vertex on the downhill side of its
# own eave, which forced the solve flat there.)
REPLACE = {
    'roof.swp_nw': {'id': 'roof.swp', 'type': 'roof_plane', 'poly': [[698, 1147], [820, 1264], [809, 1274], [790, 1295],
                                                                       [687, 1192], [707, 1172]],
                    'attrs': {'block': 'porch_1st', 'storey': 1, 'downhill_img': [-0.707, 0.707],
                              'edges': [{'a': [698, 1147], 'b': [820, 1264], 'kind': 'under_upper_eave'},
                                        {'a': [820, 1264], 'b': [809, 1274], 'kind': 'valley'},
                                        {'a': [809, 1274], 'b': [790, 1295], 'kind': 'eave'},
                                        {'a': [790, 1295], 'b': [687, 1192], 'kind': 'eave'},
                                        {'a': [687, 1192], 'b': [707, 1172], 'kind': 'eave'},
                                        {'a': [707, 1172], 'b': [698, 1147], 'kind': 'valley'}]}},
    'roof.swp_se': None,
}


def load():
    r = json.load(open(os.path.join(HERE, 'survey', 'roof.json')))
    planes = []
    for e in r['elements']:
        if e['type'] not in ('roof_plane', 'roof_flat'):
            continue
        if e['id'] in REPLACE:
            if REPLACE[e['id']] is not None:
                planes.append(REPLACE[e['id']])
            continue
        planes.append(e)
    return r, planes


def aerial_rays(uv, cam=None, storey=2):
    """Rays of aerial pixels (storey in SHIFT_STOREYS: corrected for the shear, from C + AERIAL_SHIFT through the
    pixel's deck point z 0).  Returns (origins (n, 3), unit directions (n, 3))."""
    cam = cam or frame.world_cams()[AERIAL]
    uv = np.asarray(uv, float).reshape(-1, 2)
    st = np.broadcast_to(np.asarray(storey), (len(uv),))
    X0 = CAMS.hit_plane(cam, uv, z=0.0)
    sh = np.where(np.isin(st, SHIFT_STOREYS)[:, None], np.asarray(AERIAL_SHIFT, float)[None], 0.0)
    o = np.asarray(cam['C'], float)[None] + sh
    d = X0 - o
    return o, d / np.linalg.norm(d, axis=1, keepdims=True)


def aerial_xy(uv, z, storey=2):
    """World (x, y) of aerial pixels at heights z on the (corrected) rays."""
    o, d = aerial_rays(uv, storey=storey)
    t = (np.asarray(z, float) - o[:, 2]) / d[:, 2]
    return (o + t[:, None] * d)[:, :2]


def solve(verbose=True):
    r, planes = load()
    cam = frame.world_cams()[AERIAL]
    # nodes: (storey, pixel) clusters
    nodes, node_st = [], []
    pv = []                                      # per plane: list of node ids (polygon order)
    for p in planes:
        st = p['attrs']['storey']
        ids = []
        for uv in p['poly']:
            uv = np.asarray(uv, float)
            j = None
            for k, (q, s) in enumerate(zip(nodes, node_st)):
                if s == st and np.linalg.norm(q['uv'] - uv) < MERGE_PX:
                    j = k
                    break
            if j is None:
                nodes.append({'uv': uv, 'n': 1})
                node_st.append(st)
                j = len(nodes) - 1
            else:
                q = nodes[j]
                q['uv'] = (q['uv'] * q['n'] + uv) / (q['n'] + 1)
                q['n'] += 1
            if not ids or ids[-1] != j:
                ids.append(j)
        if len(ids) > 1 and ids[0] == ids[-1]:
            ids.pop()
        pv.append(ids)
    N, M = len(nodes), len(planes)
    uv = np.array([q['uv'] for q in nodes])
    o, d = aerial_rays(uv, cam, np.array(node_st))
    kx, ky = d[:, 0] / d[:, 2], d[:, 1] / d[:, 2]

    def xy(z, ids=slice(None)):
        return o[ids, 0] + kx[ids] * (z - o[ids, 2]), o[ids, 1] + ky[ids] * (z - o[ids, 2])

    # edge kinds per (plane, node pair)
    def nearest(p_uv):
        return int(np.argmin(np.linalg.norm(uv - p_uv, axis=1)))
    eave_nodes = {}                              # node -> block
    ridge_pairs = []
    for p in planes:
        st = p['attrs']['storey']
        for ed in p['attrs'].get('edges', []):
            a = b = None
            for k in range(N):
                if node_st[k] != st:
                    continue
                if np.linalg.norm(uv[k] - ed['a']) < MERGE_PX + 1:
                    a = k
                if np.linalg.norm(uv[k] - ed['b']) < MERGE_PX + 1:
                    b = k
            if a is None or b is None:
                continue
            if ed['kind'] in EAVE_KINDS:
                eave_nodes[a] = eave_nodes.get(a, p['attrs']['block'])
                eave_nodes[b] = eave_nodes.get(b, p['attrs']['block'])
            elif ed['kind'] == 'ridge':
                ridge_pairs.append((a, b))
    blocks = sorted({p['attrs']['block'] for p in planes})
    bidx = {b: i for i, b in enumerate(blocks)}
    bst = {p['attrs']['block']: p['attrs']['storey'] for p in planes}
    eprior = np.array([EAVE_BLOCK.get(b, EAVE[bst[b]]) for b in blocks])
    flat = np.array([p['type'] == 'roof_flat' for p in planes])
    pid = [p['id'].split('.', 1)[1] for p in planes]
    pprior = [PITCH_PLANE.get(pid[i], PITCH_BLOCK.get(p['attrs']['block'], (PITCH, 6.0))) for i, p in enumerate(planes)]
    ridge_z = []                                 # (node, z, sigma)
    for i, p in enumerate(planes):
        if pid[i] not in RIDGE_Z:
            continue
        st = p['attrs']['storey']
        for ed in p['attrs'].get('edges', []):
            if ed['kind'] != 'ridge':
                continue
            for q in (ed['a'], ed['b']):
                for k in range(N):
                    if node_st[k] == st and np.linalg.norm(uv[k] - q) < MERGE_PX + 1:
                        ridge_z.append((k,) + tuple(RIDGE_Z[pid[i]]))
    down = []
    for p in planes:
        dv = p['attrs'].get('downhill_img')
        down.append(None if dv is None else np.array([dv[0], -dv[1]], float) / max(np.hypot(*dv), 1e-9))

    # initial values
    z0 = np.array([eprior[bidx[eave_nodes[k]], 0] if k in eave_nodes else
                   (EAVE[node_st[k]][0] + 1.2) for k in range(N)])
    t = np.tan(np.radians(PITCH))
    P0 = []
    for i, p in enumerate(planes):
        X, Y = xy(z0[pv[i]], pv[i])
        if flat[i] or down[i] is None:
            P0 += [0.0, 0.0, float(np.max(z0[pv[i]]))]
        else:
            g = -down[i] * t
            c = np.mean(z0[pv[i]] - g[0] * X - g[1] * Y)
            P0 += [g[0], g[1], c]
    x0 = np.r_[z0, np.array(P0), eprior[:, 0]]

    def resid(x, pprior=[(PITCH, 6.0)] * M, ridge_z=()):
        z = x[:N]
        P = x[N:N + 3 * M].reshape(M, 3)
        e = x[N + 3 * M:]
        X, Y = xy(z)
        out = []
        for i in range(M):
            ids = pv[i]
            out.append((z[ids] - (P[i, 0] * X[ids] + P[i, 1] * Y[ids] + P[i, 2])) / 0.02)
            g = P[i, :2]
            if flat[i]:
                out.append(g / 0.01)
            else:
                out.append([(np.degrees(np.arctan(np.hypot(*g))) - pprior[i][0]) / pprior[i][1]])
                if down[i] is not None:
                    gn = -g / max(np.hypot(*g), 1e-6)
                    out.append([(gn[0] * down[i][1] - gn[1] * down[i][0]) / 0.25,
                                min(0.0, gn @ down[i]) / 0.1])
        for k, b in eave_nodes.items():
            out.append([(z[k] - e[bidx[b]]) / 0.04])
        for a, b in ridge_pairs:
            out.append([(z[a] - z[b]) / 0.05])
        for k, zr, sg in ridge_z:
            out.append([(z[k] - zr) / sg])
        out.append((e - eprior[:, 0]) / eprior[:, 1])
        return np.concatenate([np.atleast_1d(np.asarray(v, float)) for v in out])

    # stage 1: the survey alone (one pitch prior).  Stage 2: the corrected blocks / planes re-solved with their own
    # priors, everything else held (nodes they share with other planes included), so a correction stays local.
    sol = least_squares(resid, x0, loss='soft_l1', f_scale=2.0, x_scale='jac', max_nfev=4000)
    x = sol.x.copy()
    aff = [i for i in range(M) if pprior[i] != (PITCH, 6.0) or pid[i] in RIDGE_Z]
    if aff:
        other = {k for i in range(M) if i not in aff for k in pv[i]}
        free = np.zeros(len(x), bool)
        for i in aff:
            free[N + 3 * i:N + 3 * i + 3] = True
            for k in pv[i]:
                free[k] = k not in other
        for k, _, _ in ridge_z:              # a measured ridge moves even where it runs into a held roof
            free[k] = True
        for b in blocks:
            if all(i in aff for i, p in enumerate(planes) if p['attrs']['block'] == b):
                free[N + 3 * M + bidx[b]] = True

        def resid2(xf):
            xx = x.copy()
            xx[free] = xf
            return resid(xx, pprior, ridge_z)
        sol = least_squares(resid2, x[free], loss='soft_l1', f_scale=2.0, x_scale='jac', max_nfev=4000)
        x[free] = sol.x
    z = x[:N]
    P = x[N:N + 3 * M].reshape(M, 3)
    e = x[N + 3 * M:]
    X, Y = xy(z)
    res = resid(x, pprior, ridge_z)
    out = {'_note': 'generated by model/roof_solve.py from survey/roof.json + the registered aerial; metres, world frame '
                    '(Z above the pool deck). planes: id, block, storey, plane z = a X + b Y + c, poly = 3-D vertices '
                    '(each on its own plane), edges = the survey kinds per polygon edge.',
           'eaves': {b: round(float(e[i]), 3) for i, b in enumerate(blocks)}, 'planes': []}
    for i, p in enumerate(planes):
        ids = pv[i]
        a_, b_, c_ = P[i]
        # vertex on its own plane: re-intersect the ray with the plane (shared vertices differ by mm)
        zz = (c_ + a_ * (o[ids, 0] - kx[ids] * o[ids, 2]) + b_ * (o[ids, 1] - ky[ids] * o[ids, 2])) / \
            (1 - a_ * kx[ids] - b_ * ky[ids])
        Xi, Yi = xy(zz, ids)
        kinds = []
        for j in range(len(ids)):
            ka, kb = uv[ids[j]], uv[ids[(j + 1) % len(ids)]]
            kind = 'edge'
            for ed in p['attrs'].get('edges', []):
                if (np.linalg.norm(np.subtract(ed['a'], ka)) < MERGE_PX + 1 and np.linalg.norm(np.subtract(ed['b'], kb)) < MERGE_PX + 1) or \
                   (np.linalg.norm(np.subtract(ed['b'], ka)) < MERGE_PX + 1 and np.linalg.norm(np.subtract(ed['a'], kb)) < MERGE_PX + 1):
                    kind = ed['kind']
            kinds.append(kind)
        out['planes'].append({'id': p['id'].split('.', 1)[1], 'block': p['attrs']['block'], 'storey': p['attrs']['storey'],
                              'flat': bool(flat[i]), 'plane': [round(float(v), 5) for v in (a_, b_, c_)],
                              'pitch_deg': round(float(np.degrees(np.arctan(np.hypot(a_, b_)))), 2),
                              'poly': [[round(float(a), 3), round(float(b), 3), round(float(c), 3)] for a, b, c in zip(Xi, Yi, zz)],
                              'edges': kinds})
    garage_gable(out)
    north_porch(out)
    north_porch_roof(out)
    ridge_into(out)
    porch_legs(out)
    json.dump(out, open(os.path.join(HERE, 'survey', 'roof_3d.json'), 'w'), indent=1)
    if verbose:
        print('nodes %d, planes %d, cost %.1f, rms resid %.2f sigma' % (N, M, sol.cost, np.sqrt(np.mean(res ** 2))))
        for b, v in out['eaves'].items():
            print('  eave %-20s %.2f m' % (b, v))
        for q in out['planes']:
            zs = [v[2] for v in q['poly']]
            print('  %-8s %-18s pitch %5.1f  z %.2f..%.2f' % (q['id'], q['block'], q['pitch_deg'], min(zs), max(zs)))
        big = np.argsort(-np.abs(res))[:8]
        print('largest residuals (sigma):', np.round(res[big], 1))
    return out


def garage_gable(out):
    """The garage's south gable rebuilt symmetric about the middle of its two rake feet at GARAGE_GABLE_PITCH (the
    solve leaves its ridge ~0.3 m off centre: the ridge pixel is displaced by its unknown height).  gb_w / gb_e become
    ridge - rake - eave - valley quads whose valleys lie ON g_s's plane, and g_s's notch takes the same three points."""
    Q = {p['id']: p for p in out['planes']}
    gw, ge, gs = Q['gb_w'], Q['gb_e'], Q['g_s']
    fw, fe = np.array(gw['poly'][2]), np.array(ge['poly'][2])       # rake feet
    a, b, c = gs['plane']
    xr, ze, yf = (fw[0] + fe[0]) / 2, (fw[2] + fe[2]) / 2, (fw[1] + fe[1]) / 2
    half = (fe[0] - fw[0]) / 2
    t = np.tan(np.radians(GARAGE_GABLE_PITCH))
    za = ze + half * t
    on_gs = lambda x, z: (z - a * x - c) / b                        # noqa: E731  y where g_s is at height z
    apex = [xr, on_gs(xr, za), za]
    vw, ve = [fw[0], on_gs(fw[0], ze), ze], [fe[0], on_gs(fe[0], ze), ze]
    rnd = lambda P: [[round(float(v), 3) for v in q] for q in P]    # noqa: E731
    gw['poly'] = rnd([apex, [xr, yf, za], [fw[0], yf, ze], vw])     # edges: ridge, rake, eave, valley
    ge['poly'] = rnd([apex, ve, [fe[0], yf, ze], [xr, yf, za]])     # edges: valley, eave, rake, ridge
    gw['plane'] = [round(float(v), 5) for v in (t, 0.0, ze - t * fw[0])]
    ge['plane'] = [round(float(v), 5) for v in (-t, 0.0, ze + t * fe[0])]
    gw['pitch_deg'] = ge['pitch_deg'] = GARAGE_GABLE_PITCH
    # g_s: ['hip', 'hip', 'eave', 'valley', 'valley', 'eave'] -> vertices 3, 4, 5 = east valley foot, apex, west valley foot
    P = [np.array(v) for v in gs['poly']]
    d = [np.linalg.norm(P[3][:2] - np.array(v[:2])) for v in (ve, vw)]
    first, last = (ve, vw) if d[0] < d[1] else (vw, ve)
    gs['poly'] = rnd([P[0], P[1], P[2], first, apex, last])


def north_porch(out):
    """ncp_n / ncp_e run on up their own planes from the surveyed 'under_upper_eave' edge to the upper wall behind it
    (UNDER_WALL); that edge becomes 'wall', the edges up to it keep their kinds ('hip' / 'chimney' / 'eave_end' run on
    as 'under_upper_eave': hidden from above)."""
    for q in out['planes']:
        if q['id'] not in UNDER_WALL:
            continue
        ax, w = UNDER_WALL[q['id']]
        k = 'xy'.index(ax)
        a, b, c = q['plane']
        i = q['edges'].index('under_upper_eave')
        P, E, n = q['poly'], q['edges'], len(q['poly'])
        u0, u1 = list(P[i]), list(P[(i + 1) % n])
        for u in (u0, u1):
            u[k] = w
            u[2] = round(a * u[0] + b * u[1] + c, 3)
        # ... P[i], u0, u1, P[i+1] ...
        poly = P[:i + 1] + [u0, u1] + P[i + 1:]
        edges = E[:i] + ['under_upper_eave', 'wall', 'under_upper_eave'] + E[i + 1:]
        q['poly'], q['edges'] = poly, edges


# round 6 (house fix r6 pass 2): the north porch roof as measured -- its north eave at 3.42-3.45 (p28; p29 + p28
# triangulated (-13.95, 7.57, 3.43), 2.0 / 1.4 px), the NE corner (-10.41, 7.555, 3.41) (p29 + p28 + frame 158300,
# <= 2.5 px), the east eave's gutter 3.29-3.34 under its edge (p21) and its south end at z 3.46 (p28), the roof meeting
# the NC north wall at 3.90-3.94 and the hip's top at (-12.3, 5.72, 3.90) (p28): both planes ~15 deg up from one level
# eave at 3.40, the hip the true intersection from the corner to the wall.  The solve had put the eave at 3.10, ncp_n at
# 26 deg and ncp_e at 17 deg with a step along x -10.98 between them: the east plane's south end hung 0.3 m under the
# NC header (judge r2, p23: a soffit stub, a fascia and a gutter end below the beam).
NCP_EAVE = 3.40
NCP_PITCH = 15.0


def north_porch_roof(out):
    Q = {p['id']: p for p in out['planes']}
    qn, qe = Q['ncp_n'], Q['ncp_e']
    t = np.tan(np.radians(NCP_PITCH))
    eave = {}
    for q in (qn, qe):
        P = np.array(q['poly'], float)
        i = q['edges'].index('eave')
        e0, e1 = P[i, :2], P[(i + 1) % len(P), :2]
        d = (e1 - e0) / np.linalg.norm(e1 - e0)
        up = np.array([-d[1], d[0]])
        if (P[:, :2].mean(0) - e0) @ up < 0:
            up = -up
        g = up * t
        q['plane'] = [round(float(g[0]), 5), round(float(g[1]), 5), round(float(NCP_EAVE - g @ e0), 5)]
        q['pitch_deg'] = NCP_PITCH
        eave[q['id']] = (e0, d)
    C = _line_x(eave['ncp_n'][0], eave['ncp_n'][1], eave['ncp_e'][0], eave['ncp_e'][1])
    (a1, b1, c1), (a2, b2, c2) = qn['plane'], qe['plane']
    Pn, En = qn['poly'], qn['edges']
    ih, iw = En.index('hip'), En.index('wall')
    W = Pn[iw][1]                                                   # the NC north wall line (UNDER_WALL)
    Hw = [-((b1 - b2) * W + c1 - c2) / (a1 - a2), W]                # the true hip meets the wall line
    qn['poly'] = Pn[:ih] + [list(C)] + [Hw] + Pn[iw + 1:]
    qn['edges'] = En[:ih + 1] + ['wall'] + En[iw + 1:]
    Pe, Ee = qe['poly'], qe['edges']
    iu = Ee.index('under_upper_eave')
    U, A = np.array(Pe[iu][:2]), np.array(Pe[(iu + 1) % len(Pe)][:2])
    V = U + (A - U) * (W - U[1]) / (A[1] - U[1])                    # the upper east wall's line at the north wall
    ie = Ee.index('eave')
    Pe[ie] = list(C)
    qe['poly'] = Pe[:iu + 1] + [list(V), Hw]
    qe['edges'] = Ee[:iu + 1] + ['wall', 'hip']
    for q in (qn, qe):
        a, b, c = q['plane']
        q['poly'] = [[round(float(v[0]), 3), round(float(v[1]), 3), round(float(a * v[0] + b * v[1] + c), 3)]
                     for v in q['poly']]
    out['eaves']['north_porch'] = NCP_EAVE


# a gable's ridge that dies into a higher hip plane: (gable planes, the plane it runs into).  The solve gives the shared
# ridge-end node one aerial pixel, but the measured ridge (RIDGE_Z) leaves the gable 0.2 m under the hip plane there,
# so the hip's notch and the gable's valleys met 0.2 m apart in height (roof_details r3: 'the bg ridge step').  The
# ridge end moves along the ridge to the point where it meets the hip plane; both valleys become the true intersection
# lines (from the shared eave corners, where both planes stand at the eave, to that point).
RIDGE_INTO = {('bg_n', 'bg_s'): 'e'}


def ridge_into(out):
    Q = {p['id']: p for p in out['planes']}
    rnd = lambda v: [round(float(x), 3) for x in v]                  # noqa: E731
    for (gn, gs), h in RIDGE_INTO.items():
        P = np.array(Q[gn]['poly'])
        E = Q[gn]['edges']
        i = E.index('ridge')
        a, b, c = Q[h]['plane']
        under = lambda v: v[2] - (a * v[0] + b * v[1] + c)              # noqa: E731  < 0: under the hip plane
        r0, r1 = P[i], P[(i + 1) % len(P)]
        if under(r0) > under(r1):
            r0, r1 = r1, r0                                          # r0 = the ridge end into the hip
        if under(r0) >= 0 or under(r1) <= 0:
            continue                                                 # already on the hip plane
        d = r1 - r0
        s = brentq(lambda s_: under(r0 + s_ * d), 0.0, 1.0)
        X = rnd(r0 + s * d)
        for pid in (gn, gs, h):
            q = Q[pid]
            k = int(np.argmin([np.linalg.norm(np.subtract(v[:2], r0[:2])) for v in q['poly']]))
            q['poly'][k] = X



# the west porch legs as one roof (round 5): a_w (sloping west), a_n (north) and sp (south) at one pitch from one level
# eave, so their hips are the true intersections at ~45 deg from the porch corners (frames 27400 / 25000: the a_w / sp
# hip runs at 45 deg in plan into the house's inner corner; the survey's hip-top node at 57 deg -- where the hip
# disappears under the upper eave in the aerial -- is that eave's corner, not the hip's).  The solve's priors leave each
# plane tilted a little along its eave (a_w 3.39 -> 3.44, the shared corner nodes 5-9 cm apart in height).  Each plane
# is rebuilt through its eave edge (survey xy) at PORCH_EAVE and PORCH_PITCH; every vertex gets that plane's height; the
# shared hip-top node moves onto the true hip where it crosses the neighbour's 'under_upper_eave' edge, and the plane
# that loses the wedge gives that edge's piece to the other one.
PORCH_LEGS = ('a_w', 'a_n', 'sp')
PORCH_PITCH = 17.0
PORCH_EAVE = 3.39
PORCH_HIPS = (('a_w', 'sp'), ('a_w', 'a_n'))


def _line_x(p0, d0, p1, d1):
    """intersection of the plan lines p0 + s d0 and p1 + t d1"""
    A = np.array([d0, -np.asarray(d1)]).T
    s_ = np.linalg.solve(A, np.asarray(p1) - np.asarray(p0))[0]
    return np.asarray(p0) + s_ * np.asarray(d0)


def porch_legs(out):
    Q = {p['id']: p for p in out['planes']}
    t = np.tan(np.radians(PORCH_PITCH))
    eave = {}
    for pid in PORCH_LEGS:
        q = Q[pid]
        P = np.array(q['poly'], float)
        i = q['edges'].index('eave')
        e0, e1 = P[i, :2], P[(i + 1) % len(P), :2]
        d = (e1 - e0) / np.linalg.norm(e1 - e0)
        up = np.array([-d[1], d[0]])
        if (P[:, :2].mean(0) - e0) @ up < 0:
            up = -up                                                  # up-slope: into the polygon
        g = up * t
        q['plane'] = [round(float(g[0]), 5), round(float(g[1]), 5), round(float(PORCH_EAVE - g @ e0), 5)]
        q['pitch_deg'] = PORCH_PITCH
        eave[pid] = (e0, d)
    z = lambda pid, xy: Q[pid]['plane'][0] * xy[0] + Q[pid]['plane'][1] * xy[1] + Q[pid]['plane'][2]   # noqa: E731
    for A, B in PORCH_HIPS:
        C = _line_x(eave[A][0], eave[A][1], eave[B][0], eave[B][1])  # the porch corner, both eaves
        a1, b1, _ = Q[A]['plane']
        a2, b2, _ = Q[B]['plane']
        h = np.array([-(b1 - b2), a1 - a2])                           # along the planes' intersection
        h = h / np.linalg.norm(h)
        for pid in (A, B):
            P = Q[pid]['poly']
            k = int(np.argmin([np.linalg.norm(np.subtract(v[:2], C)) for v in P]))
            P[k] = [float(C[0]), float(C[1]), PORCH_EAVE]
        if h @ (np.mean(np.array(Q[A]['poly'])[:, :2], axis=0) - C) < 0 and \
                h @ (np.mean(np.array(Q[B]['poly'])[:, :2], axis=0) - C) < 0:
            h = -h
        # the hip's top node: the vertex after / before the corner along each polygon's 'hip' edge
        tops = {}
        for pid in (A, B):
            P, E = Q[pid]['poly'], Q[pid]['edges']
            n = len(P)
            k = int(np.argmin([np.linalg.norm(np.subtract(v[:2], C)) for v in P]))
            if E[k] == 'hip':
                tops[pid] = ((k + 1) % n, +1)                         # edge k: corner -> top
            elif E[(k - 1) % n] == 'hip':
                tops[pid] = ((k - 1) % n, -1)                         # edge k-1: top -> corner
        if len(tops) < 2:
            continue
        # where the true hip crosses an 'under_upper_eave' edge next to either top node
        best = None
        for pid in (A, B):
            P, E = Q[pid]['poly'], Q[pid]['edges']
            n = len(P)
            j, sgn = tops[pid]
            m = (j + sgn) % n                                         # the top's other neighbour
            e = j if sgn > 0 else m                                   # edge between top j and neighbour m
            if E[e] != 'under_upper_eave':
                continue
            p0, p1 = np.array(P[j][:2]), np.array(P[m][:2])
            X = _line_x(C, h, p0, p1 - p0)
            u = (X - p0) @ (p1 - p0) / ((p1 - p0) @ (p1 - p0))
            if -0.05 <= u <= 1.05:
                best = (pid, j, m, X)
        if best is None:
            # the hip leaves the neighbour edges: just put the shared top node on the true hip (closest point)
            for pid in (A, B):
                P = Q[pid]['poly']
                j = tops[pid][0]
                v = np.array(P[j][:2])
                X = C + h * ((v - C) @ h)
                P[j] = [float(X[0]), float(X[1]), 0.0]
            continue
        win, j, m, X = best                                           # X lies on win's edge j -> m
        lose = B if win == A else A
        # the plane whose edge holds X: its top node j moves to X; the other plane's top node keeps its place (the
        # upper eave's corner) and X is added after it, the piece j_old -> X of the edge going to it
        Pw = Q[win]['poly']
        old = list(Pw[j])
        Pw[j] = [float(X[0]), float(X[1]), 0.0]
        Pl, El = Q[lose]['poly'], Q[lose]['edges']
        jl, sl = tops[lose]
        if np.linalg.norm(np.subtract(Pl[jl][:2], old[:2])) < 0.15:
            if sl > 0:                                                # lose: corner -> top(jl) -> ...: corner, X, jl
                Pl.insert(jl, [float(X[0]), float(X[1]), 0.0])
                El.insert(jl, 'under_upper_eave')
                El[(jl - 1) % len(El)] = 'hip'
            else:                                                     # lose: ... top(jl) -> corner: jl, X, corner
                Pl.insert(jl + 1, [float(X[0]), float(X[1]), 0.0])
                El[jl] = 'under_upper_eave'
                El.insert(jl + 1, 'hip')
    for pid in PORCH_LEGS:
        q = Q[pid]
        q['poly'] = [[round(float(v[0]), 3), round(float(v[1]), 3), round(float(z(pid, v[:2])), 3)] for v in q['poly']]

if __name__ == '__main__':
    solve()
