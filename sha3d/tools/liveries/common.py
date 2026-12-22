# forked from sfo3d@e3218d6 tools/liveries/common.py (sha3d: paths; models, pre-atlas models and model_features.py are read from ../sfo3d; the type table is sha3d's own)
"""Shared helpers for the livery tools (tools/liveries/*): paths, the runtime type table (js/aircraft/types.js + fit.js,
run under node so the painter uses exactly the fit the app renders), the fuselage section envelope of a model
(../sfo3d/data/models/features.json `sec`), and the Python port of js/live/models.js applyStretch."""
import json, os, subprocess, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))          # sha3d/
SFO = os.path.normpath(os.path.join(ROOT, '..', 'sfo3d'))        # read only
MD = os.path.join(SFO, 'data', 'models')                         # the atlased models (shared, not copied)
SFO_LIV = os.path.join(SFO, 'data', 'liveries')                  # the inherited liveries
LIV = os.path.join(ROOT, 'data', 'liveries')                     # the liveries painted here
WORK = os.path.join(ROOT, 'out', 'phase4', 'LIV')                # scratch (gitignored)
REFS = os.path.join(ROOT, 'refs', 'cache', 'livref')             # reference photographs (gitignored)
ORIG = os.path.join(SFO, 'refs', 'cache', 'models_orig')         # pre-atlas .sfom (sfo3d tools/liveries/atlas.py)
sys.path.insert(0, HERE)

NODE_DUMP = r"""
import { TYPES, SPEC, ICAO_TYPES } from './js/aircraft/types.js';
import { TYPE_MODEL, MODEL_BASE } from './js/aircraft/fit.js';
const o = { typeModel: TYPE_MODEL, base: MODEL_BASE, icao: ICAO_TYPES, types: {} };
for (const k in TYPES) { const T = TYPES[k]; if (k !== T.key) continue; const f = T.fit || null;
  o.types[k] = { name: T.name, L: T.L, R: T.R, top: T.top || 1.03, cls: T.cls, win: T.win, doors: T.doors, doorsOpt: T.doorsOpt || null,
    cockpit: T.cockpit || null, fin: T.fin, hstab: T.hstab, eng: T.eng || null, rear: T.rear || null,
    fit: f && { model: f.model, base: f.base, s: f.s, s0: f.s0, plugs: f.plugs, stretch: f.stretch } };
}
console.log(JSON.stringify(o));
"""
_app = None


def app():
    """TYPES geometry + fit per type, as the app computes them (node)."""
    global _app
    if _app is None:
        r = subprocess.run(['node', '--no-warnings', '--input-type=module', '-e', NODE_DUMP], cwd=ROOT, capture_output=True, text=True)
        if r.returncode: raise RuntimeError(r.stderr)
        _app = json.loads(r.stdout)
    return _app


def features():
    return json.load(open(os.path.join(MD, 'features.json')))


class Envelope:
    """Fuselage section of a model along the body, per station s (m aft of the nose, model units): top and bottom of the
    skin on the centre plane and the maximum half width, measured on the mesh by planar cuts every 0.5 m through the
    body, fin and gear-door zones. The raw cuts also catch the wing (the half width jumps to the semi-span), the
    tailplane and the fin (the top jumps to the fin tip). Those are removed:
      - half width: max |z| of the cut between the corrected top and bottom, bounded by 1.25 x the cabin aspect ratio x
        the local half height (the wing root fillet is counted, the wing is not); isolated outliers (door gaps) are
        replaced by the running median;
      - top: aft of the fin leading edge (first aft station where the top rises > 0.12 m above the cabin top), the tail
        cone top is a straight line from the fin root to the tail tip (last station before the bottom line jumps up to
        the fin, + 10 % of the cabin height), which is how the tail cones of these aircraft are drawn in side view.
        Where the cut shows the body beside the fin, the top is measured there instead (below); where the cone is
        narrower than that band (737 APU tail cone) and the fin is its own zone, the top of the body under the fin is
        taken (close-out round 4: the straight line ends 0.66 m below the FG 737-800's upswept tail cone, whose upper
        skin then fell outside the envelope and was painted as fin).
      - the tailplane halves (welded zone-0 components entirely aft of 0.75 L, reaching |z| > 0.06 L, flat: lateral
        extent > 2 x vertical) are not body: they are left out of the half width and of the side measurement of the
        tail-cone top (close-out round 4: after the FG 737-800 tailplane re-fit, the elevator roots beside the tail cone
        raised the measured top to 2.15 m at 37 m, and the stabiliser roots outside the old cone had widened it to 0.75 m).
    """
    def __init__(self, P, idx, zone, L, dx=0.5):
        sys.path.insert(0, os.path.join(SFO, 'tools', 'models'))
        from model_features import plane_segments
        tri = idx[np.isin(zone[idx], (0, 1, 4)).all(1)]
        tp = tailplane_tris(P, tri, zone, L)
        triB = tri[~tp]                                                    # body + fin, no tailplane halves
        tri0 = triB[np.isin(zone[triB], (0, 4)).all(1)]                    # body only (fin zone left out)
        tri1 = idx[(zone[idx] == 1).all(1)]                                # fin zone
        self.nTailplane = int(tp.sum())
        s = np.arange(0, L + dx, dx); n = len(s)
        _cc = {}
        def cut(which, i):
            # planar cut of one triangle set at station i, (y, z) points; cached (only the aft stations need these)
            k = (which, i)
            if k not in _cc:
                T_ = dict(B=triB, b0=tri0, f=tri1)[which]
                seg = plane_segments(P, T_, -min(max(s[i], 0.02), L - 0.02)) if len(T_) else []
                _cc[k] = seg.reshape(-1, 2) if len(seg) else np.zeros((0, 2))
            return _cc[k]
        def cutB(i): return cuts[i] if not len(triB) or len(triB) == len(tri) else cut('B', i)
        cuts = []
        top = np.full(n, np.nan); bot = np.full(n, np.nan)
        for i, st in enumerate(s):
            seg = plane_segments(P, tri, -min(max(st, 0.02), L - 0.02))
            pts = seg.reshape(-1, 2) if len(seg) else np.zeros((0, 2))
            cuts.append(pts)
            if not len(pts): continue
            c = pts[np.abs(pts[:, 1]) < 0.3]
            if not len(c): c = pts
            top[i] = c[:, 0].max(); q = pts[np.abs(pts[:, 1]) < max(0.5 * np.abs(pts[:, 1]).max(), 0.3), 0]; bot[i] = q.min() if len(q) else pts[:, 0].min()
        def fill(a):
            ok = ~np.isnan(a)
            return np.interp(s, s[ok], a[ok]) if ok.any() else np.zeros(n)
        top = fill(top); bot = fill(bot)
        m = (s > 0.45 * L) & (s < 0.7 * L)
        self.mainTop = float(np.median(top[m])); self.mainBot = float(np.median(bot[m]))
        H = self.mainTop - self.mainBot
        # tail tip: last station before the bottom line jumps (> 0.25 H within 1 m) onto the fin
        iend = n - 1; k = max(1, int(round(1.0 / dx)))
        for i in range(int(0.7 * n), n - k):
            if bot[i + k] - bot[i] > 0.25 * H: iend = i; break
        ifin = None
        for i in range(int(0.5 * n), iend):
            if top[i] > self.mainTop + 0.12 and top[min(i + 1, n - 1)] >= top[i] - 0.05: ifin = i; break
        topr = top.copy()
        if ifin is not None:
            t0 = min(top[ifin - 1], self.mainTop); t1 = bot[iend] + 0.1 * H
            for i in range(ifin, n):
                f = (s[i] - s[ifin - 1]) / max(s[iend] - s[ifin - 1], 1e-6)
                topr[i] = t0 + (t1 - t0) * min(f, 1.0)
        # where the cut shows the body beside the fin (|z| 0.35-0.8 m), the tail-cone top is measured there instead
        # (extrapolated to the centre plane with the local section curvature); the straight line is only a fallback
        if ifin is not None:
            for i in range(ifin, iend + 1):
                pts = cutB(i)
                if not len(pts): continue
                q = pts[(np.abs(pts[:, 1]) > 0.35) & (np.abs(pts[:, 1]) < 0.8) & (pts[:, 0] > bot[i])]
                if len(q) < 2:
                    # cone narrower than the band: the top of the body under a fin of its own zone, on the centre band,
                    # not above the fin's lowest point nor the cabin top at the fin root (a merged fin's zone-0 root
                    # rises to the converter's fin split, above the cabin top: left to the straight line)
                    if tp.any():
                        pf = cut('f', i); pb = cut('b0', i)
                        c = pb[(np.abs(pb[:, 1]) < 0.35) & (pb[:, 0] > bot[i])] if len(pb) else pb
                        if len(pf) and len(c):
                            est = float(c[:, 0].max())
                            if est > topr[i] and est < top[i] - 0.05 and est <= t0 + 0.02 and est <= pf[:, 0].min() + 0.05: topr[i] = est
                    continue
                R = max((topr[i] - bot[i]) / 2, 0.3)
                est = float(np.max(q[:, 0] + q[:, 1] ** 2 / (2 * R)))
                if est < top[i] - 0.05 and est > topr[i]: topr[i] = est
        botr = bot.copy(); botr[iend + 1:] = botr[iend]; topr[iend + 1:] = topr[iend]
        # cabin aspect (half width / half height) from mid-height widths
        mw = []
        for i in np.where(m)[0]:
            pts = cuts[i]; yc = (topr[i] + botr[i]) / 2; hh = (topr[i] - botr[i]) / 2
            q = pts[np.abs(pts[:, 0] - yc) < 0.15 * hh] if len(pts) else pts
            if len(q): mw.append(np.abs(q[:, 1]).max() / hh)
        asp = float(np.median(mw)) if mw else 1.0
        asp = min(asp, 1.2)
        hw = np.full(n, np.nan)
        for i in range(n):
            pts = cuts[i] if (ifin is None or i < ifin) else cutB(i)        # tailplane halves are not body width
            if not len(pts) or s[i] > s[iend] + dx: continue
            hh = max((topr[i] - botr[i]) / 2, 0.05)
            sel = (pts[:, 0] > botr[i] - 0.1) & (pts[:, 0] < topr[i] + 0.1) & (np.abs(pts[:, 1]) < 1.25 * asp * hh + 0.15)
            if sel.any(): hw[i] = np.abs(pts[sel, 1]).max()
        hw = fill(hw)
        from scipy.ndimage import median_filter
        med = median_filter(hw, size=5, mode='nearest')
        bad = (np.abs(hw - med) > 0.25 * np.maximum(med, 0.2)) & (s > 1.5)
        if bad.any(): ok = ~bad; hw = np.interp(s, s[ok], hw[ok])
        hw[iend + 1:] = np.minimum(hw[iend + 1:], hw[iend])
        self.s = s; self.top = topr; self.bot = botr; self.hw = hw; self.L = L; self.sEnd = float(s[iend]); self.iFin = ifin
        self.mainHW = float(np.median(hw[m])); self.asp = asp; self.rawTop = top

    def at(self, st):
        st = np.asarray(st, float)
        return np.interp(st, self.s, self.top), np.interp(st, self.s, self.bot), np.interp(st, self.s, self.hw)


def tailplane_tris(P, tri, zone, L):
    """bool per triangle of `tri`: part of a horizontal-tailplane half (stabiliser, elevator, tab objects), i.e. a welded
    (2 mm) connected component of zone-0 triangles that lies entirely aft of 0.75 L, reaches |z| > 0.06 L (the fuselage
    half width is ~0.05 L on every model), is flat (lateral extent > 2 x vertical extent) and not above the cabin top +
    0.5 m (T-tail pieces stay: the fin logic handles them). Merged meshes whose tailplane is part of the fuselage
    component are not matched (their component reaches forward of 0.75 L)."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    out = np.zeros(len(tri), bool)
    X = -P[:, 0]
    sel = np.where((zone[tri] == 0).all(1) & (X[tri].min(1) > 0.6 * L))[0]
    if not len(sel): return out
    mid = (zone == 0) & (X > 0.45 * L) & (X < 0.7 * L) & (np.abs(P[:, 2]) < 0.3)
    cabTop = float(P[mid, 1].max()) if mid.any() else np.inf
    T = tri[sel]
    q = np.round(P[np.unique(T)] / 0.002).astype(np.int64)
    vs = np.unique(T); _, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.reshape(-1)
    loc = np.full(len(P), -1, np.int64); loc[vs] = inv; Tq = loc[T]; nv = int(inv.max()) + 1
    g = coo_matrix((np.ones(3 * len(Tq)), (Tq.ravel(), np.roll(Tq, 1, 1).ravel())), shape=(nv, nv))
    _, lab = connected_components(g, directed=False); tl = lab[Tq[:, 0]]
    for c in np.unique(tl):
        k = tl == c; V = P[T[k]].reshape(-1, 3); az = np.abs(V[:, 2])
        if (-V[:, 0]).min() > 0.75 * L and az.max() > 0.06 * L and (az.max() - az.min()) > 2 * np.ptp(V[:, 1]) and V[:, 1].max() < cabTop + 0.5:
            out[sel[k]] = True
    return out


ZONE_NOFIN = (2, 3, 7)


def apply_stretch(P, Z, st):
    """Python port of js/live/models.js applyStretch (wing span fit, fin height fit, fuselage plugs), model units. A negative
    plug (shorter type) collapses the removed section onto the plug station instead of sliding the aft body over the
    forward body (no doubled skin, no doubled windows)."""
    P = np.array(P, float, copy=True)
    if not st: return P
    W, F = st.get('wing'), st.get('fin')
    if st.get('tipCut'):                                      # the model's own winglet folded away (js/live/models.js)
        c = st['tipCut']; m = (np.abs(P[:, 2]) > c['z0']) & (P[:, 1] > c['y0'])
        P[m, 1] = c['yTo']; P[m, 2] = np.sign(P[m, 2]) * np.minimum(np.abs(P[m, 2]), c['zTo'])
    if st.get('tipFold'):                                     # plain tip: winglet folded onto the wing's own tip section (js/aircraft/stretch.js)
        c = st['tipFold']; m = np.abs(P[:, 2]) > c['z0']
        x = np.clip(P[m, 0], c['x'][0], c['x'][-1]); P[m, 0] = x
        P[m, 1] = np.minimum(np.maximum(P[m, 1], np.interp(x, c['x'], c['lo'])), np.interp(x, c['x'], c['up']))
        P[m, 2] = np.sign(P[m, 2]) * c['zTo']
    if st.get('tipScale'):                                    # wing-tip device height (737NG blended winglet, js/aircraft/fit.js TIP_H)
        q = st['tipScale']; m = (P[:, 0] >= q['xMin']) & (np.abs(P[:, 2]) > q['z0']) & (P[:, 1] > q['y0']) & ~np.isin(np.asarray(Z), ZONE_NOFIN)
        P[m, 1] = q['y0'] + (P[m, 1] - q['y0']) * q['k']
    if st.get('engScale'):                                    # nacelles scaled radially (737 MAX), then raised by dy
        k = st['engScale']['k']; top = st['engScale'].get('keep') == 'top'; dy = st['engScale'].get('dy') or 0.0   # (keep 'top': the pylon line stays)
        for sg in (-1, 1):
            m = (np.asarray(Z) == 2) & (np.sign(P[:, 2]) == sg)
            if not m.any(): continue
            y0, y1 = P[m, 1].min(), P[m, 1].max(); yc = (y0 + y1) / 2; zc = P[m, 2].mean()
            P[m, 1] = yc + (P[m, 1] - yc) * k + (k - 1) * (yc - (y1 if top else y0)) + dy; P[m, 2] = zc + (P[m, 2] - zc) * k
    if W:
        az = np.abs(P[:, 2]); m = (P[:, 0] >= W['xMin']) & (az > W['z0'])
        add = np.where(az >= W['z1'], W['dz'], (az - W['z0']) * W['dz'] / (W['z1'] - W['z0']))
        P[m, 2] += np.sign(P[m, 2]) * add[m]
    if st.get('tipShear'):                                    # winglet cant (js/aircraft/stretch.js, js/aircraft/fit.js WINGLET)
        q = st['tipShear']; m = (P[:, 0] >= q['xMin']) & (np.abs(P[:, 2]) > q['z0']) & (P[:, 1] > q['y0'])
        u = P[m, 1] - q['y0']; P[m, 2] += np.sign(P[m, 2]) * q['k'] * u * (u / (q['yt'] - q['y0'])) ** (q.get('p', 1) - 1)
    if F:
        m = (P[:, 0] < F['xF']) & (P[:, 1] > F['yF']) & ~np.isin(Z, ZONE_NOFIN) & (np.abs(P[:, 2]) <= F.get('zMax', np.inf))
        P[m, 1] = F['yF'] + (P[m, 1] - F['yF']) * F['k']
    if st.get('wingLift'):                                    # wing dihedral fit (js/live/models.js)
        q = st['wingLift']; az = np.abs(P[:, 2]); m = (az > q['z0']) & (P[:, 0] >= q['xMin']) & ~np.isin(Z, (1, 3))
        P[m, 1] += q['t'] * (az[m] - q['z0'])
    if st.get('htLift'):                                      # tailplane dihedral fit
        q = st['htLift']; az = np.abs(P[:, 2]); m = (az > q['z0']) & (P[:, 0] < q['xMax']) & ~np.isin(Z, (1,))
        P[m, 1] += q['t'] * (az[m] - q['z0'])
    if st.get('squash'):                                      # vertical compression below the centre line (engine clearance)
        q = st['squash']; m = P[:, 1] < q['y0']; P[m, 1] = q['y0'] + (P[m, 1] - q['y0']) * q['k']
    if st.get('fairing'):                                     # belly-fairing depth fit (js/aircraft/stretch.js fairing)
        q = st['fairing']; Zn = np.asarray(Z); m = (P[:, 1] < q['y0']) & (np.abs(P[:, 2]) <= q['zMax']) & ~np.isin(Zn, (2, 3, 7))
        P[m, 1] = q['y0'] + (P[m, 1] - q['y0']) * q['k']
    if st.get('noseExt'):                                     # nose-leg length change (737 family stance; e < 0: compression; js/aircraft/stretch.js)
        q = st['noseExt']; m = (np.asarray(Z) == 3) & (P[:, 0] > q['xMin']) & (P[:, 1] < q['yTop'])
        P[m, 1] -= q['e'] * np.minimum(1.0, (q['yTop'] - P[m, 1]) / (q['yTop'] - q['yBot']))
    if st.get('gearUp'):                                      # oleo compression of the model's own gear (zone 3)
        P[np.asarray(Z) == 3, 1] += st['gearUp']
    if st.get('cut1') is not None:
        x = P[:, 0].copy(); dx = np.zeros(len(x))
        # engines / pylons (zones 2, 7) inside a removed section move rigidly with the wing
        # (js/aircraft/stretch.js rigidShift; close-out round 3 fix round 2: the 737-600's forward removal crushed the nacelles)
        rig = np.isin(np.asarray(Z), (2, 7)) if Z is not None else None
        out = np.abs(P[:, 2]) > st['wingOut'] if st.get('wingOut') else None      # outer wing: moves with the wing (js/aircraft/stretch.js)
        for i, (c, d, bl) in enumerate(((st['cut1'], st['d1'], 0.0), (st['cut2'], st['d2'], st.get('bl2') or 0.0))):
            if i and out is not None: fwd = dx.copy()
            if d >= 0: dx[x < c] -= d                         # plug: everything aft of the station moves aft
            else:                                             # negative plug: [c + d - bl, c) compressed onto [c - bl, c)
                D = -d
                dx[x <= c - D - bl] += D
                q = (x > c - D - bl) & (x < c)
                if rig is not None: dx[q & rig] += D; q = q & ~rig
                t = (c - x[q]) / (D + bl)
                dx[q] += (c - t * bl) - x[q]
        if out is not None: dx[out] = fwd[out]
        P[:, 0] = x + dx
    return P


def srgb_to_lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(c):
    c = np.clip(np.asarray(c, dtype=np.float64), 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def hex_rgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def repair_normals(pos, nrm, idx):
    """Python port of js/live/models.js repairNormals: replace degenerate / contradictory vertex normals by the area-weighted
    normal of the vertex's faces (faces oriented to agree with the stored normal, or with the outward radial direction
    where the stored normal is degenerate). Returns the repaired copy and the number of vertices changed."""
    pos = np.asarray(pos, float); nrm = np.array(nrm, float, copy=True); T = np.asarray(idx).reshape(-1, 3)
    f = np.cross(pos[T[:, 1]] - pos[T[:, 0]], pos[T[:, 2]] - pos[T[:, 0]])
    acc = np.zeros_like(nrm)
    for k in range(3):
        v = T[:, k]; ref = nrm[v].copy()
        deg = (ref ** 2).sum(1) < 0.09; ref[deg] = np.stack([np.zeros(deg.sum()), pos[v[deg], 1], pos[v[deg], 2]], 1)
        sg = np.where((f * ref).sum(1) < 0, -1.0, 1.0)
        np.add.at(acc, v, f * sg[:, None])
    al = np.linalg.norm(acc, axis=1); nl = np.linalg.norm(nrm, axis=1)
    cos = np.where((al > 1e-12) & (nl > 1e-6), (acc * nrm).sum(1) / np.maximum(al * nl, 1e-12), 0)
    bad = (al > 1e-12) & ((nl < 0.6) | (cos < 0.5))
    nrm[bad] = acc[bad] / al[bad, None]
    return nrm, int(bad.sum())


# models whose forward-fuselage skin is faceted / lumpy in the source mesh (review round 1: dark blotches on the FAM 747-8
# nose in the renders, with a clean texture): the vertex normals of the fuselage skin ahead of the given fraction of the
# length are smoothed (tools/liveries/atlas.py applies it when it writes the model; smooth_normals.py patches a model)
NORMAL_SMOOTH = {'b748': 0.30, 'b744': 0.30}


def smooth_normals(P, N, Z, frac, radius=0.9):
    """Gaussian average (sigma = radius / 2) of the normals of the skin vertices (zone 0) within `radius` metres, for
    vertices ahead of `frac` x length and inside the fuselage (|z| < 4 m, |y| < 5 m: not wings or engines). Normals of
    neighbours facing away (dot < 0.3, i.e. across a hard edge such as the windshield frame) are not averaged."""
    from scipy.spatial import cKDTree
    P = np.asarray(P, float); N = np.array(N, float, copy=True)
    L = -P[:, 0].min()
    sel = np.flatnonzero((np.asarray(Z) == 0) & (-P[:, 0] < frac * L) & (np.abs(P[:, 2]) < 4.0) & (np.abs(P[:, 1]) < 5.0))
    if not len(sel): return N, 0
    tree = cKDTree(P[sel]); out = N.copy()
    for a, i in enumerate(sel):
        nb = tree.query_ball_point(P[i], radius)
        J = sel[nb]; d = np.linalg.norm(P[J] - P[i], axis=1); w = np.exp(-(d / (radius / 2)) ** 2)
        ok = (N[J] @ N[i]) > 0.3
        v = (N[J][ok] * w[ok, None]).sum(0); l = np.linalg.norm(v)
        if l > 1e-6: out[i] = v / l
    return out, len(sel)
