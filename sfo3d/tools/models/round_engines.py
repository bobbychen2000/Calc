#!/usr/bin/env python3
"""Round cowls and real fans for the airliners that stand next to the close-up models, on the finished data/models/<key>.sfom.

  python3 tools/models/round_engines.py b772 a321 ...      in place (no key: every model of ENGINES); a file that is done already is left alone
  python3 tools/models/round_engines.py b772 --src DIR     takes DIR/<key>.sfom as the source (the file before this step) and writes data/models/<key>.sfom

tools/liveries/atlas.py write_sfom() calls patch() for every model it writes, after light_fans.py, so a new build is done too.

COWLS. The FlightGear nacelles have 16 to 32 flat sides. Every triangle of the engine (zone 2) is split round the engine's axis and the new
corners are put on the curve through the old ones: station x and radius r are smooth functions of the angle (a cubic through the old corners of
the ring; on a circle about the axis that is the circle, on the 737's flattened cowl the flattened outline, on a raked inlet the raked ring).
  - The texture layout is not touched: the old corners keep their place and texture coordinates byte for byte and stay the first corners of the
    file; a new corner takes the texture coordinates at the same share of the old edge. 62 airlines are painted on these layouts.
  - An edge is split in the same way from both sides, also where the pylon or the wing shares it, so nothing opens. (A corner of one part that
    lies in the middle of another's open edge counts as a corner of that edge too.)
  - The normals of the engine are made again: smooth round the axis and along the profile, sharp where the profile turns by more than CREASE.
FANS. The flat pictures and paper blades are taken out and a rotor of closed, twisted blades with a spinner is put in, with a dark wall behind it.
  The blade follows the generator of the Hayward project (hwd3d/tools/models/fleet/parts/fan.py on claude/hwd-live-3d, commit in HAYWARD), reduced
  to a coarse blade. Blades, diameter, spinner and direction of rotation per engine with their sources: ENGINES below, table in docs/research/engines_neighbours.md.
  Each fan is a run of corners of its own; head['fans'] names it (first, count, blades, turn), which is what js/anim/wheelspin.js findFans takes."""
import argparse, fcntl, gzip, hashlib, json, os, struct, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); MD = os.path.normpath(os.path.join(HERE, '../../data/models'))
VERSION = 1
SAG = 0.0018         # m (model units): largest distance between the drawn side and the true curve
CREASE = 50.0        # deg: a sharper turn of the profile stays an edge
STEEP = 0.45         # an edge that climbs more than this (along x or r, per metre round the axis) is not part of a ring
WIDE = 50.0          # deg: a longer edge round the axis is a chord of a flat closing face, not a side of a ring: stays straight

HAYWARD = '2fa8df7a02fcf55562112053d682aca8be1abde9'   # hwd3d/tools/models/fleet/parts/fan.py at this commit: blade laws and section, spinner curves, painted comma

# The engines. Stations x and radii r in model units (1 unit = 0.98 .. 1.03 m), measured on the unrounded meshes; sources of n, dia and turn:
# docs/research/engines_neighbours.md. n = blades; dia = fan diameter of the real engine (m); turn: +1 clockwise, -1 anti-clockwise seen from behind; R = tip radius drawn (what
# the model's inlet has room for); x = middle of the blades; x0 = about where the new inlet barrel begins, on the inside of the lip or duct;
# win = how far fore and aft of x0 the end of the lip is looked for; wall = the
# dark wall behind the fan; drop = old fan, spinner, discs, duct: (material or None, x0, x1, r0, r1), triangles that lie in it whole (skin with the livery only where
# its material is named). Stations are those of the starboard engine (the A320's port engine sits 0.14 m further aft: moved by its own cowl); line = old duct that
# gets the grey of the barrel; nose = shape and length (in R) of the spinner [inf]; hub = hub / tip radius [inf]; blade: 'ti' titanium, 'cf' carbon with a metal edge.
A320F = lambda d, **k: dict(dict(eng='V2527-A5', n=22, dia=1.613, turn=1, R=0.820, x=-12.60 + d, x0=-11.80 + d, wall=-12.88 + d, nose=('coniptical', 0.62), hub=0.31, blade='ti', drop=[(None, -13.45 + d, -11.98 + d, 0, 0.965), (4, -13.45 + d, -11.30 + d, 0, 0.965), (5, -13.45 + d, -11.30 + d, 0, 0.965), (None, -12.7 + d, -11.3 + d, 0, 0.5)]), **k)
CRJ7F = lambda d: dict(eng='CF34-8C5', n=28, dia=1.173, turn=1, R=0.590, x=-22.50 + d, x0=-22.05 + d, win=0.14, wall=-22.68 + d, nose=('coniptical', 0.60), hub=0.33, blade='ti', drop=[(None, -22.62 + d, -22.10 + d, 0, 0.62)], line=[(-22.6 + d, -21.955 + d, 0.55, 0.62)])
EJET = lambda d, **k: dict(dict(eng='CF34-8E5', n=28, dia=1.173, turn=1, R=0.592, x=-10.22 + d, x0=-9.74 + d, win=0.14, wall=-10.42 + d, nose=('coniptical', 0.60), hub=0.33, blade='ti', drop=[(None, -10.70 + d, -9.76 + d, 0, 0.72)]), **k)
ENGINES = {
    'b772': dict(lips=(-21.72,), fans=[dict(eng='PW4077', ns=7, n=22, dia=2.845, turn=1, R=1.460, x=-22.62, x0=-21.45, wall=-22.98, nose=('coniptical', 0.56), hub=0.31, blade='ti', drop=[(13, -22.4, -21.8, 0, 1.6), (10, -22.4, -21.28, 0, 1.6)])]),
    'a321': dict(fans=[dict(eng='PW1133G-JM', n=20, dia=2.057, turn=1, R=0.868, x=-17.42, x0=-16.45, wall=-17.74, nose=('ellipse', 0.52), hub=0.30, blade='ti', drop=[(None, -18.80, -17.02, 0, 0.965)])]),
    'b752': dict(fans=[dict(eng='RB211-535E4B', n=22, dia=1.882, turn=-1, R=0.920, x=-17.35, x0=-16.55, wall=-17.68, nose=('cone', 0.66), hub=0.31, blade='ti', drop=[(7, -18.2, -16.3, 0, 1.0), (14, -18.2, -16.6, 0, 1.0), (10, -17.6, -16.6, 0, 0.4), (22, -18.2, -16.44, 0, 0.93), (4, -17.7, -17.4, 0, 1.3)])]),
    'b738': dict(fans=[dict(eng='CFM56-7B', ns=7, n=24, dia=1.549, turn=1, R=0.773, x=-14.52, x0=-13.82, win=0.14, wall=-14.76, nose=('coniptical', 0.60), hub=0.32, blade='ti', max=False, drop=[(None, -14.80, -13.86, 0, 0.80), (70, -14.80, -13.86, 0, 0.84), (15, -14.80, -13.86, 0, 0.84), (37, -14.80, -13.86, 0, 0.84), (44, -14.8, -14.5, 0, 0.95), (23, -14.8, -14.5, 0, 0.95)]),
                       dict(eng='LEAP-1B', ns=7, n=18, dia=1.763, turn=1, R=0.773, x=-14.52, nose=('coniptical', 0.56), hub=0.30, blade='cf', max=True)]),
    'a320': dict(fans=[A320F(0)]), 'a319': dict(fans=[A320F(1.259, R=0.808)]),
    'a359': dict(fans=[dict(eng='Trent XWB-84', ns=7, n=22, dia=2.997, turn=-1, R=1.476, x=-23.28, x0=-22.20, win=0.14, wall=-23.62, nose=('cone', 0.62), hub=0.29, blade='ti', drop=[(2, -23.8, -22.3, 0, 1.6), (None, -26.5, -23.62, 0, 1.45), (8, -23.63, -22.2, 1.40, 1.52)], line=[(-23.9, -22.24, 1.40, 1.50)])]),
    'a333': dict(fans=[dict(eng='Trent 772B', gap=0.009, n=26, dia=2.474, turn=-1, R=1.244, x=-23.14, x0=-22.45, win=0.14, wall=-23.36, nose=('cone', 0.62), hub=0.32, blade='ti', drop=[(7, -23.6, -22.7, 0, 1.4), (14, -24.3, -22.36, 1.0, 1.30), (24, -24.3, -22.36, 1.0, 1.30), (12, -24.3, -22.36, 1.0, 1.30), (21, -24.2, -23.1, 0, 1.40)])]),
    'e75l': dict(box=(-13.7, -9.5, -1.70, 4.02, 0.95), fans=[EJET(0)]), 'e170': dict(fans=[EJET(0)]),
    'e190': dict(fans=[EJET(-1.79, eng='CF34-10E', n=24, dia=1.346, R=0.650)]),
    'crj7': dict(fans=[CRJ7F(0)]), 'crj9': dict(fans=[CRJ7F(-4.007)]),
    'crj2': dict(fans=[dict(eng='CF34-3B1', n=28, dia=1.118, turn=1, R=0.522, duct=-16.95, x=-17.35, x0=-17.05, win=0.05, wall=-17.55, nose=('coniptical', 0.60), hub=0.33, blade='ti', drop=[(3, -17.65, -17.15, 0, 0.62)], line=[(3, -17.65, -16.69, 0.44, 0.64), (20, -17.65, -16.69, 0.44, 0.64)])]),
}
# colours of the new parts; 'dark' = drawn with the colour, gloss and metal given here, never with the airline's engine colour
# They carry part of the duct's own shade: aircraft further off have no shadow inside the inlet, and with the plain colours of titanium and liner
# (0.25, 0.42) the inlets of the arrival film's far aircraft looked white [set by eye on the shots p1_tug and last]
MATS = {'ti': ((0.135, 0.138, 0.147), 0.40, 0.6), 'cf': ((0.045, 0.047, 0.052), 0.45, 0.0), 'edge': ((0.36, 0.36, 0.355), 0.36, 0.85), 'nose': ((0.055, 0.056, 0.060), 0.45, 0.0), 'mark': ((0.62, 0.62, 0.60), 0.5, 0.0),
        'liner': ((0.17, 0.172, 0.178), 0.6, 0.0), 'case': ((0.07, 0.07, 0.073), 0.7, 0.0), 'wall': ((0.012, 0.012, 0.013), 0.9, 0.0)}


# ---------------------------------------------------------------- file
def read(path):
    raw = gzip.decompress(open(path, 'rb').read()); assert raw[:4] == b'SFOM', path
    hl = struct.unpack('<I', raw[8:12])[0]; h = json.loads(raw[12:12 + hl]); B = 12 + hl; o = h['offsets']; nv = h['nv']
    g = lambda ty, n, k: np.frombuffer(raw, ty, n, B + o[k])
    m = dict(h=h, pq=g(np.uint16, nv * 3, 'pos').reshape(-1, 3).astype(np.int64), nq=g(np.int8, nv * 4, 'nrm').reshape(-1, 4)[:, :3].copy(), uq=g(np.uint16, nv * 2, 'uv').reshape(-1, 2).astype(np.int64),
             zone=g(np.uint8, nv, 'zone').copy(), idx=g(np.uint16 if h['idxType'] == 'u16' else np.uint32, h['ni'], 'idx').reshape(-1, 3).astype(np.int64), tex=[raw[B + t['offset']:B + t['offset'] + t['length']] for t in h['textures']])
    m['mat'] = np.zeros(len(m['idx']), np.int32)
    for d in h['draws']: m['mat'][d['first'] // 3:(d['first'] + d['count']) // 3] = d['mat']
    m['pmin'], m['pscale'] = np.array(h['quant']['pmin']), np.array(h['quant']['pscale'])
    return m


def write(path, m):
    h = dict(m['h']); nv = len(m['pq']); idx = m['idx']; ty = np.uint16 if nv < 65536 else np.uint32; blob = bytearray()
    def put(b):
        off = len(blob); blob.extend(b); blob.extend(b'\0' * (-len(blob) % 4)); return off
    order = []; draws = []                       # one draw a material, in the order the file had them
    for q in dict.fromkeys([d['mat'] for d in h['draws']] + sorted(set(m['mat'].tolist()))):
        t = np.flatnonzero(m['mat'] == q)
        if len(t): draws.append(dict(mat=int(q), first=3 * sum(map(len, order)), count=int(3 * len(t)), zone=h['mats'][q]['zone'])); order.append(t)
    ib = idx[np.concatenate(order)].reshape(-1).astype(ty); n4 = np.zeros((nv, 4), np.int8); n4[:, :3] = m['nq']
    off = dict(pos=put(m['pq'].astype(np.uint16).tobytes()), nrm=put(n4.tobytes()), uv=put(m['uq'].astype(np.uint16).tobytes()), zone=put(m['zone'].astype(np.uint8).tobytes()), idx=put(ib.tobytes()))
    tx = [dict(t, offset=put(b), length=len(b)) for t, b in zip(h['textures'], m['tex'])]
    h.update(nv=nv, ni=int(len(ib)), idxType='u16' if ty is np.uint16 else 'u32', offsets=off, draws=draws, textures=tx)
    hj = json.dumps(h, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4); gz = gzip.compress(b'SFOM' + struct.pack('<II', 1, len(hj)) + hj + bytes(blob), 9, mtime=0)
    open(path, 'wb').write(gz); return h, len(gz)


# ---------------------------------------------------------------- parts and their axes
def label(W, n):
    """number of the connected part of every triangle (corner numbers W)"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    return connected_components(coo_matrix((np.ones(2 * len(W)), (np.r_[W[:, 0], W[:, 1]], np.r_[W[:, 1], W[:, 2]])), shape=(n, n)), False)[1]


def circle(q):
    """centre and radius of the circle through points q (n, 2), least squares"""
    A = np.c_[2 * q, np.ones(len(q))]; s = np.linalg.lstsq(A, (q ** 2).sum(1), rcond=None)[0]; return s[:2], float(np.sqrt(max(s[2] + s[:2] @ s[:2], 0)))


class Axis:
    """the line y = a + b x, z = c + d x"""
    def __init__(self, y, z): self.p = np.array([[y, 0.0], [z, 0.0]])
    def at(self, x): return self.p[:, 0] + np.multiply.outer(np.asarray(x, float), self.p[:, 1])
    def polar(self, P):
        d = P[..., 1:] - self.at(P[..., 0]); return np.hypot(d[..., 0], d[..., 1]), np.arctan2(d[..., 1], d[..., 0])
    def point(self, x, r, t):
        c = self.at(x); return np.stack([np.asarray(x, float), c[..., 0] + r * np.cos(t), c[..., 1] + r * np.sin(t)], -1)


wrap = lambda a: (a + np.pi) % (2 * np.pi) - np.pi


def ring_edges(E, X, R, T):
    """share of the climb of each edge (a, b) round the axis, and its angle"""
    dt = wrap(T[E[:, 1]] - T[E[:, 0]]); rm = 0.5 * (R[E[:, 0]] + R[E[:, 1]]); s = np.hypot(X[E[:, 1]] - X[E[:, 0]], R[E[:, 1]] - R[E[:, 0]]) / np.maximum(rm * np.abs(dt), 1e-9)
    return s, dt


def fit_axis(P, vs, E):
    """axis of the part with the corners vs and edges E, and the widest ring's share of a full turn (0: not a body of revolution)"""
    q = P[vs]; ax = Axis(*(0.5 * (q[:, 1:].min(0) + q[:, 1:].max(0)))); share = 0.0
    for _ in range(4):
        R, T = ax.polar(P); s, dt = ring_edges(E, P[:, 0], R, T); ok = (s < STEEP) & (np.abs(dt) > np.radians(1.5)) & (np.abs(dt) < np.radians(WIDE)); F = E[ok]
        if len(F) < 6: return ax, 0.0
        loc = np.unique(F); inv = np.searchsorted(loc, F); from_ = np.arange(len(loc))
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        lab = connected_components(coo_matrix((np.ones(len(F)), (inv[:, 0], inv[:, 1])), shape=(len(loc),) * 2), False)[1]; C = []; share = 0.0
        for l in range(lab.max() + 1):
            v = loc[lab == l]
            if len(v) < 6: continue
            t = np.sort(T[v]); gap = np.max(np.diff(np.r_[t, t[0] + 2 * np.pi])); cov = 1 - gap / (2 * np.pi)
            if cov < 0.7: continue
            c, r = circle(P[v][:, 1:]); C.append((P[v][:, 0].mean(), *c, r * len(v))); share = max(share, cov)
        if not C: return ax, 0.0
        C = np.array(C); w = np.sqrt(C[:, 3]); A = np.c_[np.ones(len(C)), C[:, 0]]
        if np.ptp(C[:, 0]) > 0.3 and len(C) > 2:
            for k in (0, 1): ax.p[k] = np.linalg.lstsq(A * w[:, None], C[:, 1 + k] * w, rcond=None)[0]
            ax.p[:, 1] = np.clip(ax.p[:, 1], -0.12, 0.12);
            for k in (0, 1): ax.p[k, 0] = np.average(C[:, 1 + k] - ax.p[k, 1] * C[:, 0], weights=C[:, 3])
        else: ax.p = np.array([[np.average(C[:, 1], weights=C[:, 3]), 0.0], [np.average(C[:, 2], weights=C[:, 3]), 0.0]])
    return ax, share


# ---------------------------------------------------------------- the curved edge
class Part:
    """one round part: polar coordinates of its corners, the direction in which each ring runs through a corner, and the points on its edges"""
    def __init__(self, P, W, ax):
        self.P, self.ax = P, ax; self.R, self.T = ax.polar(P); self.X = P[:, 0]; self.hid = None
        E = np.unique(np.sort(np.r_[W[:, [0, 1]], W[:, [1, 2]], W[:, [2, 0]]], 1), axis=0); vs = self.vs = np.unique(W); self.rmax = float(self.R[vs].max())
        self.rmin = max(0.03, 0.06 * self.rmax)
        s, dt = ring_edges(E, self.X, self.R, self.T); ok = (s < STEEP) & (np.abs(dt) > 1e-3) & (np.abs(dt) < np.radians(WIDE)) & (self.R[E].min(1) > self.rmin)
        best = {}                                # corner -> [flattest ring edge on the - side, on the + side] as (climb, angle, dx/dangle, dr/dangle)
        for (a, b), s_, d in zip(E[ok].tolist(), s[ok], dt[ok]):
            g = ((self.X[b] - self.X[a]) / d, (self.R[b] - self.R[a]) / d)
            for v, side in ((a, int(d > 0)), (b, int(d < 0))):
                e = best.setdefault(v, [None, None])
                if e[side] is None or s_ < e[side][0]: e[side] = (s_, abs(d), *g)
        self.tan = {}
        for v, (m, p) in best.items():
            if m and p:                          # three corners in a row: slope of the parabola; a real corner of the outline stays one
                if np.hypot(m[2] - p[2], m[3] - p[3]) < 0.5 * self.R[v]: self.tan[v] = np.array([(m[k] * p[1] + p[k] * m[1]) / (m[1] + p[1]) for k in (2, 3)])
        # edges inside a flat closing face (every triangle on them stands square to the axis) are chords, no rings: they stay straight
        flat = np.ptp(self.X[W], axis=1) < 0.0015; side = {}
        for t, l in zip(W.tolist(), flat.tolist()):
            for i in range(3): e = (min(t[i], t[(i + 1) % 3]), max(t[i], t[(i + 1) % 3])); side.setdefault(e, []).append(l)
        self.inner = {e for e, l in side.items() if len(l) > 1 and all(l)}
        # mean slope round the axis at an edge that runs across the rings: that of the ring edges beside it
        self.mu = {}; key = lambda a, b: (a, b) if a < b else (b, a); chord = {key(a, b): (s_, np.array([(self.X[b] - self.X[a]) / d, (self.R[b] - self.R[a]) / d])) for (a, b), s_, d in zip(E[ok].tolist(), s[ok], dt[ok])}
        self.chord = chord; acc = {}
        for t in W.tolist():
            es = [key(t[i], t[(i + 1) % 3]) for i in range(3)]; ring = [chord[e] for e in es if e in chord]
            if not ring: continue
            flat = min(ring, key=lambda c: c[0])
            for e in es: acc.setdefault(e, []).append(flat)
        for e, l in acc.items():
            own = chord.get(e); f = min(l, key=lambda c: c[0])
            self.mu[e] = own[1] if own and own[0] <= f[0] + 1e-9 else np.mean([c[1] for c in l], 0)

    def cut(self, a, b):
        """number of equal steps round the axis into which the edge (a, b) is split"""
        if min(self.R[a], self.R[b]) < self.rmin or (min(a, b), max(a, b)) in self.inner: return 1
        if self.hid and max(self.X[a], self.X[b]) > self.hid[0] and all(self.hid[0] - 0.35 < self.X[v] < self.hid[1] and self.Rh[v] < self.hid[2] for v in (a, b)): return 1
        d = abs(wrap(self.T[b] - self.T[a])); r = max(self.R[a], self.R[b]); return 1 if d >= np.radians(WIDE) else max(1, int(np.ceil(0.5 * d / np.arccos(1 - self.sag(r) / max(r, 0.05)) - 0.02)))

    def points(self, a, b, n):
        """the n - 1 points between the corners a and b, on the curve; the same from both ends"""
        if a > b: return self.points(b, a, n)[::-1]
        t = np.arange(1, n) / n; d = wrap(self.T[b] - self.T[a]); A = np.array([self.X[a], self.R[a]]); B = np.array([self.X[b], self.R[b]]); q = A + t[:, None] * (B - A); mu = self.mu.get((a, b)); lim = 0.4 * max(self.R[a], self.R[b])
        if mu is not None:
            for v, w in ((a, t * (1 - t) ** 2), (b, -t ** 2 * (1 - t))):
                g = self.tan.get(v)
                if g is not None and np.hypot(*(g - mu)) < lim: q = q + (w * d)[:, None] * (g - mu)
        return self.ax.point(q[:, 0], q[:, 1], self.T[a] + t * d)
    def normal(self, p): return None


SMOOTH = 3e-6        # of a lip's section: takes out the scatter of a few mm between its rings


class Lip(Part):
    """an inlet lip whose corners do not stand in rings (the 777-200's has been thinned out). The surface through them is one section all round, sheared by
    the tilt of its front plane: x = X(u) + slope . (y, z), r = R(u), u along the section. New corners and all normals lie on it"""
    def __init__(self, P, W, ax):
        super().__init__(P, W, ax); from scipy.interpolate import PchipInterpolator, make_smoothing_spline
        v = np.unique(W); x, r, t = self.X[v], self.R[v], self.T[v]; rc = 0.5 * (r.min() + r.max()); G = np.c_[r * np.cos(t), r * np.sin(t)]; front = np.abs(r - rc) < 0.2 * np.ptp(r)
        k = np.linalg.lstsq(np.c_[G[front], np.ones(front.sum())], x[front], rcond=None)[0][:2]
        for _ in range(4):
            u = x - G @ k; c = np.array([u.max() - 0.6 * np.ptp(u), rc]); f = np.arctan2(r - rc, u - c[0]); o = np.argsort(f); gap = np.flatnonzero(np.diff(f[o]) > np.radians(4)); L = np.split(o, gap + 1)
            A = np.array([(f[q].mean(), u[q].mean(), r[q].mean()) for q in L]); m = np.concatenate([u[q] - u[q].mean() for q in L]); g = np.concatenate([G[q] - G[q].mean(0) for q in L]); k = k + np.linalg.lstsq(g, m, rcond=None)[0]
        self.k, self.c = k, c; S = np.r_[0, np.cumsum(np.hypot(*np.diff(A[:, 1:], axis=0).T))]; self.sec = make_smoothing_spline(S, A[:, 1:], lam=SMOOTH); self.u = PchipInterpolator(A[:, 0], S, extrapolate=True); self.end = S[-1]; self.F = np.zeros(len(P)); self.F[v] = self.u(f)
        self.e = np.zeros(len(P)); self.e[v] = np.linalg.norm(self.surf(self.F[v], t) - P[v], axis=1); self.err = float(self.e.max()); self.rings = len(L)
    def surf(self, u, t):
        q = self.sec(np.clip(u, 0, self.end)); return self.ax.point(q[..., 0] + q[..., 1] * (self.k[0] * np.cos(t) + self.k[1] * np.sin(t)), q[..., 1], t)
    def points(self, a, b, n):
        if a > b: return self.points(b, a, n)[::-1]
        t = np.arange(1, n) / n; f, h = self.F[a] + t * (self.F[b] - self.F[a]), self.T[a] + t * wrap(self.T[b] - self.T[a])
        return self.surf(f, h) + t[:, None] * (self.P[b] - self.surf(self.F[b], self.T[b])) + (1 - t)[:, None] * (self.P[a] - self.surf(self.F[a], self.T[a]))
    def normal(self, p):
        r, t = self.ax.polar(p); f = float(np.clip(self.u(np.arctan2(r - self.c[1], p[0] - r * (self.k[0] * np.cos(t) + self.k[1] * np.sin(t)) - self.c[0])), 1e-3, self.end - 1e-3)); h = 1e-3
        n = np.cross(self.surf(f + h, t) - self.surf(f - h, t), self.surf(f, t + h) - self.surf(f, t - h)); return n / np.linalg.norm(n)


def zipper(A, B, ua, ub):
    """triangles between two chains of numbers with common ends (A[0] = B[0], A[-1] = B[-1]), by the running shares ua, ub"""
    i = j = 0; out = []
    while i < len(A) - 1 or j < len(B) - 1:
        if j == len(B) - 1 or (i < len(A) - 1 and ua[i + 1] <= ub[j + 1] + 1e-9): t = (A[i], A[i + 1], B[j]); i += 1
        else: t = (A[i], B[j + 1], B[j]); j += 1
        if len(set(t)) == 3: out.append(t)
    return out


# ---------------------------------------------------------------- rounding
def inbox(P, T, box):
    x0, x1, y, z, r = box; q = P[T]; return ((q[..., 0] > x0) & (q[..., 0] < x1) & (np.hypot(q[..., 1] - y, np.abs(q[..., 2]) - z) < r)).all(1)


def mains(P, W, eng):
    """[(radius, axis, first station, last station)] of the widest round part of each side (port, starboard)"""
    box = []
    for s in (-1, 1):
        t = W[eng & (np.sign(P[W[:, 0], 2]) == s)]
        if not len(t): continue
        lab = label(t, len(P)); l = lab[t[:, 0]]; best = (0, None)
        for q in np.unique(l):
            w = t[l == q]; v = np.unique(w)
            if len(w) < 24 or np.ptp(P[v, 1]) < best[0]: continue
            ax, share = fit_axis(P, v, np.unique(np.sort(np.r_[w[:, [0, 1]], w[:, [1, 2]], w[:, [2, 0]]], 1), axis=0))
            if share > 0.7: best = (np.ptp(P[v, 1]), (ax, P[v, 0].min(), P[v, 0].max()))
        if best[1]: box.append((best[0] / 2, *best[1]))
    return box


def coaxial(P, W, zt, eng, ok, log):
    """mask of the triangles of round parts on an engine's axis that the file keeps in another zone (the 777-200's polished lip is in zone 0)"""
    out = np.zeros(len(W), bool); box = mains(P, W, eng)
    cand = np.flatnonzero(ok & ~eng & np.isin(zt, (0, 7))); keep = np.zeros(len(cand), bool)
    for R, ax, x0, x1 in box:
        r = ax.polar(P[W[cand]])[0].max(1); x = P[W[cand], 0]; keep |= (r < R + 0.05) & (x.max(1) < x1 + 1.0) & (x.min(1) > x0 - 3.0)
    cand = cand[keep]
    if not len(cand): return out
    lab = label(W[cand], len(P))[W[cand][:, 0]]
    for q in np.unique(lab):
        t = cand[lab == q]; v = np.unique(W[t])
        if len(t) < 24: continue
        ax, share = fit_axis(P, v, np.unique(np.sort(np.r_[W[t][:, [0, 1]], W[t][:, [1, 2]], W[t][:, [2, 0]]], 1), axis=0)); x = P[v, 0].mean()
        if share > 0.9 and min(np.hypot(*(ax.at(x) - b[1].at(x))) for b in box) < 0.05:
            out[t] = True; log(f"    also round, from zone {int(zt[t[0]])}: x {P[v, 0].min():.2f} .. {P[v, 0].max():.2f}, r {ax.polar(P[v])[0].max():.3f}, {len(t)} triangles")
    return out


def round_cowls(m, drop=None, log=print, lips=(), box=None, wall=None):
    """splits the engine's triangles; m is changed. drop = mask of triangles left out (the old fan); lips = first stations of the lips to be fitted as
    Lip; box = (x0, x1, y, |z|, r) of the engines where the file does not mark them (zone 2); wall = station of the dark wall behind the fan:
    what lies inside the cowl between it and 0.35 ahead of the cowl's rear end cannot be seen and keeps its flat sides. -> parts"""
    P0 = m['pmin'] + m['pq'] * m['pscale']; T, Z, M = m['idx'], m['zone'], m['mat']; eng = (Z[T] == 2).all(1) if box is None else inbox(P0, T, box) & (Z[T] == 0).all(1); drop = np.zeros(len(T), bool) if drop is None else drop
    # corners by place: the quantised place is the identity (parts that touch have the same numbers)
    uq, inv = np.unique(m['pq'], axis=0, return_inverse=True); inv = inv.reshape(-1); W = inv[T]; P = m['pmin'] + uq * m['pscale']; n = len(P)
    ok = (W[:, 0] != W[:, 1]) & (W[:, 1] != W[:, 2]) & (W[:, 2] != W[:, 0])
    use = eng & ok & ~drop; use |= coaxial(P, W, Z[T[:, 0]], use, ok & ~drop, log); lab = label(W[use], n); tl = np.full(len(T), -1); tl[use] = lab[W[use][:, 0]]
    parts = {}; report = []
    for l in np.unique(tl[use]):
        t = W[tl == l]
        if len(t) < 24: continue
        vs = np.unique(t); E = np.unique(np.sort(np.r_[t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]], 1), axis=0); ax, share = fit_axis(P, vs, E)
        if share < 0.7: continue
        parts[l] = (Lip if any(abs(P[vs, 0].min() - x) < 0.03 for x in lips) else Part)(P, t, ax); report.append(dict(l=int(l), tris=len(t), share=share, r=parts[l].rmax, x=(float(P[vs, 0].min()), float(P[vs, 0].max())), centre=ax.at(P[vs, 0].mean()).round(3).tolist()))
    # what is not on the axis of the engine is none of it (a lamp at the nose, the tail cone)
    for s in (-1, 1):
        q = {l: p for l, p in parts.items() if (p.ax.p[1, 0] > 0) == (s > 0)}
        if not q: continue
        w = max((p for p in q.values() if abs(p.ax.p[1, 0]) > 1), key=lambda p: p.rmax); Rw = w.rmax; cowl = [p for p in q.values() if p.rmax > 0.93 * Rw and np.hypot(*(p.ax.at(w.X[w.vs].mean()) - w.ax.at(w.X[w.vs].mean()))) < 0.3 * Rw]; hid = wall and (min(p.X[p.vs].min() for p in cowl) + 0.35, wall - 0.02, 0.90 * Rw)
        c0 = w.ax.at(0.5 * (w.X[w.vs].min() + w.X[w.vs].max()))
        for l, p in q.items():
            x = p.X[p.vs].mean()
            if np.hypot(*(p.ax.at(x) - w.ax.at(x))) > 0.3 * Rw or p.X[p.vs].min() > w.X[w.vs].max() + Rw or p.X[p.vs].max() < w.X[w.vs].min() - 2 * Rw: del parts[l]
            else: p.sag = lambda r: SAG; p.hid = hid; p.Rh = np.hypot(P[:, 1] - c0[0], P[:, 2] - c0[1])      # (one axis for all parts, the header's)
    # open edges of the round parts and the corners that lie on them (T-joints)
    from scipy.spatial import cKDTree
    key = lambda a, b: (a, b) if a < b else (b, a); owner = {}; count = {}
    for i in np.flatnonzero(np.isin(tl, list(parts))):
        for k in range(3): e = key(int(W[i, k]), int(W[i, (k + 1) % 3])); owner[e] = tl[i]; count[e] = count.get(e, 0) + 1
    border = np.unique([v for e, c in count.items() if c == 1 for v in e]) if count else np.zeros(0, int); tree = cKDTree(P[border]) if len(border) else None; on = {}
    for (a, b), c in count.items():
        if c != 1: continue
        d = P[b] - P[a]; l = np.linalg.norm(d)
        if l < 0.03: continue
        q = border[tree.query_ball_point(0.5 * (P[a] + P[b]), 0.5 * l)]; q = q[(q != a) & (q != b)]
        if not len(q): continue
        u = (P[q] - P[a]) @ d / l ** 2; h = np.linalg.norm(P[q] - P[a] - u[:, None] * d, axis=1); g = (h < 0.002) & (u > 0.02) & (u < 0.98)
        if g.any(): o = np.argsort(u[g]); on[(a, b)] = (q[g][o].tolist(), u[g][o].tolist())
    # points on every edge: shares and places, from the smaller corner number to the larger
    pts = {}
    def edge(a, b):
        e = key(a, b)
        if e in pts: return pts[e]
        p = parts[owner[e]]; mid, um = on.get(e, ([], [])); vs = [e[0]] + mid + [e[1]]; us = [0.0] + um + [1.0]; S, Q = [], []
        for i in range(len(vs) - 1):
            k = p.cut(vs[i], vs[i + 1])
            if k > 1: S += [us[i] + (us[i + 1] - us[i]) * j / k for j in range(1, k)]; Q += list(p.points(vs[i], vs[i + 1], k))
            if i < len(vs) - 2: S.append(us[i + 1]); Q.append(P[vs[i + 1]])
        pts[e] = (np.array(S), np.array(Q).reshape(-1, 3)); return pts[e]
    # every triangle on such an edge is split, the neighbours of other zones too
    rnd = np.isin(tl, list(parts)); near = {e for e in owner}; keep = ~drop & ok; new = []; src = []; round_ = []
    cand = np.flatnonzero(keep & (rnd | np.array([any(key(int(t[k]), int(t[(k + 1) % 3])) in near for k in range(3)) for t in W])))
    out_tri = []; VP, VU, VZ, VM, VN, VE = [], [], [], [], [], []; passive = 0
    for i in cand:
        w = [int(v) for v in W[i]]; o = T[i]; loc = [(P0[o[k]], m['uq'][o[k]].astype(float), int(o[k]), w[k]) for k in range(3)]; side = []
        for k in range(3):
            a, b = w[k], w[(k + 1) % 3]; e = key(a, b)
            if e not in near: side.append(([], [])); continue
            S, Q = edge(a, b); side.append((S, Q) if a < b else (1 - S[::-1], Q[::-1]))
        if not rnd[i]:
            if not any(len(s[0]) for s in side): continue
            passive += 1
        base = len(VP); N0 = m['nq'][o] / 127.0
        for k in range(3): VP.append(P0[o[k]]); VU.append(m['uq'][o[k]].astype(float)); VZ.append(Z[o[k]]); VN.append(N0[k]); VM.append((i, int(o[k]))); VE.append((base + k, base + k, 0.0))
        ring = []
        for k in range(3):
            j = (k + 1) % 3; ids = []
            for s, q in zip(*side[k]): ids.append(len(VP)); VP.append(q); VU.append(m['uq'][o[k]] * (1 - s) + m['uq'][o[j]] * s); VZ.append(Z[o[k]]); VN.append(N0[k] * (1 - s) + N0[j] * s); VM.append((i, -1)); VE.append((base + k, base + j, float(s)))
            ring.append(ids)
        # the edge with the longest way round is one chain, the other two the second
        p = parts.get(tl[i]);
        if p is not None and min(p.R[v] for v in w) >= p.rmin: way = [abs(wrap(p.T[w[(k + 1) % 3]] - p.T[w[k]])) for k in range(3)]; ang = max(way) < np.radians(WIDE)
        else: ang = False
        k = int(np.argmax(way)) if ang else int(np.argmax([len(r) for r in ring])); j, l = (k + 1) % 3, (k + 2) % 3
        A = [base + k] + ring[k] + [base + j]; B = [base + k] + ring[l][::-1] + [base + l] + ring[j][::-1] + [base + j]
        if ang:
            t0 = p.T[w[k]]; sg = np.sign(wrap(p.T[w[j]] - t0)) or 1.0; tw = max(way[k], 1e-9)
            f = lambda c: [0.0] + [float(sg * wrap(p.ax.polar(np.array(VP[v]))[1] - t0) / tw) for v in c[1:-1]] + [1.0]
        else:
            d = VP[base + j] - VP[base + k]; f = lambda c: [0.0] + [float(np.clip((VP[v] - VP[base + k]) @ d / (d @ d), 0, 1)) for v in c[1:-1]] + [1.0]
        ua, ub = np.maximum.accumulate(f(A)), np.maximum.accumulate(f(B))
        for t in zipper(A, B, ua, ub): out_tri.append(t); src.append(i); round_.append(bool(rnd[i]))
    out_tri = np.array(out_tri, np.int64); src = np.array(src); round_ = np.array(round_); VP = np.array(VP); VU = np.array(VU); VN = np.array(VN); VZ = np.array(VZ)
    # places on the file's own grid; triangles that vanish on it are left out (never at an edge: both sides round alike)
    grow(m, VP); vq = np.round((VP - m['pmin']) / m['pscale']).astype(np.int64); assert vq.min() >= 0 and vq.max() <= 65535
    k = [vq[out_tri[:, j]] for j in range(3)]; good = ~((k[0] == k[1]).all(1) | (k[1] == k[2]).all(1) | (k[2] == k[0]).all(1)); out_tri, src, round_ = out_tri[good], src[good], round_[good]
    N = normals(VP, vq, out_tri, src, round_, VN, m, T, np.array(VE), [parts.get(l) for l in tl])
    # corners: the old ones keep their number where the material and the normal allow it
    taken = {}; idx = np.zeros_like(out_tri); nq = m['nq'].copy(); addP, addU, addZ, addN = [], [], [], []; first = {}; nv0 = len(m['pq']); mats = M[src]
    other = np.zeros(nv0, bool); done = np.zeros(len(T), bool); done[src] = True; other[T[~done & ~drop]] = True
    Nq = np.round(np.clip(N, -1, 1) * 127).astype(np.int64)
    for t in range(len(out_tri)):
        for c in range(3):
            v = out_tri[t, c]; old = VM[v][1]; nn = tuple(Nq[t, c].tolist()); uu = tuple(np.round(VU[v]).astype(int).tolist()); pp = tuple(vq[v].tolist()); q = (pp, nn, uu, int(VZ[v]), int(mats[t])); w = taken.get(q)
            if w is None:
                if old >= 0 and not other[old] and old not in first: w = old; first[old] = nn; nq[old] = nn
                elif old >= 0 and other[old] and tuple(int(x) for x in m['nq'][old]) == nn: w = old
                else: w = nv0 + len(addP); addP.append(pp); addN.append(nn); addU.append(uu); addZ.append(q[3])
                taken[q] = w
            idx[t, c] = w
    keep = ~done & ~drop; m['idx'] = np.r_[T[keep], idx]; m['mat'] = np.r_[M[keep], mats].astype(np.int32)
    if addP: m['pq'] = np.r_[m['pq'], np.array(addP, np.int64)]; m['nq'] = np.r_[nq, np.array(addN, np.int8)]; m['uq'] = np.r_[m['uq'], np.array(addU, np.int64)]; m['zone'] = np.r_[Z, np.array(addZ, np.uint8)]
    else: m['nq'] = nq
    log(f"  {len(parts)} round parts, {int(rnd.sum())} triangles -> {int(round_.sum())}; {passive} neighbours split along; {sum(len(v[0]) for v in on.values())} T-joints; {len(addP)} new corners")
    for r in sorted(report, key=lambda r: -r['tris'])[:12]: log(f"    r {r['r']:.3f} m, x {r['x'][0]:.2f} .. {r['x'][1]:.2f}, centre y {r['centre'][0]} z {r['centre'][1]}, {r['tris']} -> {int((rnd[src] & (tl[src] == r['l'])).sum())} triangles, {r['share']:.0%} of a turn")
    for p in parts.values():
        if isinstance(p, Lip): log(f"    lip on one section of {p.rings} rings: old corners within {1e3 * p.err:.1f} mm of it")
    return parts, tl


# ---------------------------------------------------------------- fans
def laws(n, rt, rh, solidity=1.22, stagger=61.0, camber=44.0, belly=0.08, sweep=0.20, lean=4.0, t_hub=0.095, t_tip=0.020):
    """the blade laws of the Hayward generator over q = 0 (hub) .. 1 (tip) [all inferred, own choices there]: chord, stagger, camber, sweep, lean, thickness"""
    from scipy.interpolate import PchipInterpolator
    ct = solidity * 2 * np.pi * rt / n; g = PchipInterpolator([0.0, 0.40, 0.78, 1.0], [0.72, 0.90, 1.06, 0.99])
    return lambda q: (ct * g(q), np.degrees(np.arctan((rh + (rt - rh) * q) / rt * np.tan(np.radians(stagger)))), 5 + (camber - 5) * (1 - q) ** 1.4, ct * (sweep * q ** 4 - belly * np.sin(np.pi * q) ** 1.3), lean * np.sin(np.pi * q), t_tip + (t_hub - t_tip) * (1 - q) ** 1.3)


def section(c, st, ca, tc, u):
    """one section in the unrolled cylinder, (aft, with the rotation): the two faces at the shares u of the chord, leading edge first, closed at both ends"""
    w = np.linspace(0, 1, 241); be = np.radians(st + ca * (0.5 - w)); cum = lambda f: np.r_[0, np.cumsum(0.5 * (f[1:] + f[:-1]) * np.diff(w))]
    x, y = cum(np.cos(be)) * c, -cum(np.sin(be)) * c; x, y = x - np.interp(0.5, w, x), y - np.interp(0.5, w, y); um = 0.46; v = np.clip((u - um) / (1 - um), 0, 1)
    h = 0.5 * tc * c * np.where(u < um, np.sqrt(np.clip(1 - ((um - u) / um) ** 2, 0, 1)), 1 - v ** 1.8); b = np.interp(u, w, be); n = np.stack([np.sin(b), np.cos(b)], 1); m = np.stack([np.interp(u, w, x), np.interp(u, w, y)], 1)
    return m + h[:, None] * n, m - h[:, None] * n


unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def grid_faces(r, c, closed=False):
    i, j = np.meshgrid(np.arange(r - 1), np.arange(c if closed else c - 1), indexing='ij'); i, j = i.ravel(), j.ravel(); k = (j + 1) % c; return np.r_[np.c_[i * c + j, i * c + k, (i + 1) * c + k], np.c_[i * c + j, (i + 1) * c + k, (i + 1) * c + j]]


def grid_normals(P):
    a = np.zeros_like(P); b = np.zeros_like(P); a[1:-1] = P[2:] - P[:-2]; a[0] = P[1] - P[0]; a[-1] = P[-1] - P[-2]; b[:, 1:-1] = P[:, 2:] - P[:, :-2]; b[:, 0] = P[:, 1] - P[:, 0]; b[:, -1] = P[:, -1] - P[:, -2]; return unit(np.cross(a, b))


NOSES = {'cone': (1.0, 1.06), 'coniptical': (1.45, 1.35), 'ellipse': (2.0, 2.0)}


def rotor(f, sides=32):
    """[(material, corners (n, 3), normals, triangles)] of the blades (first), the spinner with its platform and the painted comma. Frame: x forward, y up,
    z starboard, about (0, 0, 0) = the axis at the middle of the blades. A blade is a skin of 6 x (ns - 1) fields round the section, open only at the root (inside the hub) and
    at the tip (3 mm from the casing)"""
    ns = f.get('ns', 8); R, n, rh = f['R'] * 0.996, f['n'], f['R'] * f['hub']; q = np.linspace(0, 1, ns) ** 0.92; q = np.r_[-0.07 * rh / (R - rh), q[1:]]; r = rh + (R - rh) * q; ch, st, ca, sw, ln, tk = (np.asarray(v, float) for v in laws(n, R, rh)(np.clip(q, 0, 1))); cf = f['blade'] == 'cf'
    S = []
    for i in range(ns):
        ue = float(np.clip((0.045 * R if cf else 0.10 * ch[i]) / ch[i], 0.03, 0.2)); a, b = section(ch[i], st[i], ca[i], tk[i], np.array([0, ue, 0.5, 1.0])); t = np.radians(st[i]); S.append(np.r_[a[::-1], b[1:]] + sw[i] * np.array([np.cos(t), -np.sin(t)]))
    S = np.array(S); th = S[..., 1] / r[:, None] + np.radians(ln)[:, None]; mid = 3; out = {}
    polar = lambda x, rr, t: np.stack([x, rr * np.cos(f['turn'] * t), rr * np.sin(f['turn'] * t)], -1)     # + t = with the rotation; clockwise seen from behind = from up to starboard
    def add(mat, P, N, F):
        P, N, F = P.reshape(-1, 3), unit(N.reshape(-1, 3)), np.asarray(F).reshape(-1, 3); g = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); w = (g * N[F].sum(1)).sum(1) < 0; F = np.where(w[:, None], F[:, ::-1], F); out.setdefault(mat, []).append((P, N, F))
    for k in range(n):
        P = polar(-S[..., 0], np.repeat(r[:, None], S.shape[1], 1), th + 2 * np.pi * k / n); N = grid_normals(P); N = N if (N * (P - P.mean(1, keepdims=True))).sum() > 0 else -N; N[:, mid] = unit(P[:, mid] - 0.5 * (P[:, mid - 1] + P[:, mid + 1]))
        for a, b, mat in ((0, mid - 1, 'cf'), (mid - 1, mid + 1, 'edge'), (mid + 1, 6, 'cf')) if cf else ((0, 6, 'ti'),): add(mat, P[:, a:b + 1], N[:, a:b + 1], grid_faces(ns, b - a + 1))
    ax0 = 0.5 * ch[0] * np.cos(np.radians(st[0])) + 0.02 * R; kind, ln_ = f['nose']; L = ln_ * R; a, b = NOSES[kind]; law = lambda x: rh * (1 - (1 - np.clip(x / L, 0, 1)) ** a) ** (1 / b)
    u = np.array([0.012, 0.06, 0.16, 0.32, 0.54, 0.78, 1.0]) * L; rr = np.r_[law(u), 1.08 * rh]; x = np.r_[ax0 + L - u, -ax0 - 0.03 * R]; t = np.linspace(0, 2 * np.pi, sides, endpoint=False); P = polar(np.repeat(x[:, None], sides, 1), np.repeat(rr[:, None], sides, 1), np.tile(t, (len(x), 1)))
    d = np.gradient(rr, -x); N = np.stack([np.repeat(d[:, None], sides, 1), np.cos(f['turn'] * t) + 0 * P[..., 0], np.sin(f['turn'] * t) + 0 * P[..., 0]], -1); add('nose', P, N, grid_faces(len(x), sides, True))
    add('nose', np.r_[[[ax0 + L, 0, 0]], P[0]], np.r_[[[1, 0, 0]], N[0] + [1, 0, 0]], [(0, 1 + i, 1 + (i + 1) % sides) for i in range(sides)])
    w = np.linspace(0, 1, 26); m = L * (0.05 + 0.66 * w ** 1.15); g = -2 * np.pi * 0.70 * w ** 0.9; hw = 0.10 * rh * np.sin(np.pi * np.clip(0.03 + 0.97 * w, 0, 1) ** 0.8); c = np.stack([m - hw, m + hw]); P = polar(ax0 + L - c + 0.002, law(c) + 0.005, np.stack([g, g])); s_ = (law(c + 1e-3) - law(c - 1e-3)) / 2e-3
    add('mark', P, np.stack([s_, np.cos(f['turn'] * g) + 0 * s_, np.sin(f['turn'] * g) + 0 * s_], -1), grid_faces(2, 26))
    row = [f['blade']] + (['edge'] if cf else []); res = []
    for mat in row + ['nose', 'mark']:
        l = out[mat]; o = np.cumsum([0] + [len(x[0]) for x in l]); res.append((mat, np.concatenate([x[0] for x in l]), np.concatenate([x[1] for x in l]), np.concatenate([x[2] + k for x, k in zip(l, o)])))
    return res, sum(len(x[1]) for x in res[:len(row)])


def inlet(P, F, ax, f, log):
    """barrel from the inside of the lip (or duct) to the casing of the fan, and the dark wall behind it. Its first ring follows the lip: rays from the axis find its
    inner skin (the nearer of two hits; behind the lip there is only the outer one) at stations about x0; the ring lies 2 mm inside it, just ahead of its rear edge. -> as rotor(), in the model's frame"""
    R, xw, xc = f['R'], f['wall'], f['x']; n = int(4 * np.ceil(np.pi / np.arccos(1 - 0.0016 / R) / 4)); t = 2 * np.pi * np.arange(n) / n; d = np.stack([0 * t, np.cos(t), np.sin(t)], 1); win = f.get('win', 0.30); xs = np.arange(f['x0'] + win, f['x0'] - win, -0.01)
    A, B, C = (P[F[:, k]] for k in range(3)); s = (np.minimum(np.minimum(A[:, 0], B[:, 0]), C[:, 0]) <= xs[0]) & (np.maximum(np.maximum(A[:, 0], B[:, 0]), C[:, 0]) >= xs[-1]); A, u, v = A[s], (B - A)[s], (C - A)[s]; H = np.full((n, len(xs)), np.nan)
    for i in range(n):                           # Moeller and Trumbore
        h = np.cross(d[i], v); a = (u * h).sum(1); a = np.where(np.abs(a) < 1e-12, np.nan, a)
        for j, x in enumerate(xs):
            q = ax.point(x, 0.0, 0.0) - A; b = (q * h).sum(1) / a; w = np.cross(q, u); c = (w @ d[i]) / a; r = (v * w).sum(1) / a; ok = (b > -1e-3) & (c > -1e-3) & (b + c < 1.001) & (r > 0.75 * R) & (r < 1.5 * R)
            if ok.any() and np.ptp(r[ok]) > 0.015 and r[ok].min() < 1.13 * R: H[i, j] = r[ok].min()
    g = np.isfinite(H); assert g.any(1).mean() > 0.7, (f['eng'], 'no skin at x0', g.any(1).mean()); last = np.array([xs[np.flatnonzero(k)[-1]] if k.any() else np.nan for k in g]); have = np.isfinite(last)
    turn = np.arange(n); full = lambda y, ok: np.interp(turn, turn[ok], y[ok], period=n); roll = lambda y, w: np.stack([np.roll(y, k) for k in range(-w, w + 1)])
    last = full(last, have); x0 = np.maximum(roll(roll(last, 2).max(0), 2).mean(0), last) + 0.012      # the first ring: a little ahead of the lip's (ragged) rear edge, and inside its skin there
    r = np.array([min(np.interp(-x, -xs[k], h[k]), h[k & (xs <= x)].min(initial=9)) if k.any() else np.nan for x, h, k in zip(x0, H, g)]); r = full(r, have); r0 = np.minimum(r, roll(r, 1).mean(0)) - f.get('gap', 0.005)
    log(f"    {f['eng']}: inlet begins at x {x0.max():.2f} .. {x0.min():.2f}, r {r0.min():.3f} .. {r0.max():.3f} ({have.mean():.0%} of the rays; within {1e3 * np.max(r - r0):.0f} mm of the lip), barrel to r {R:.3f}, {n} sides")
    xf = min(xc + 0.24 * R, x0.min() - 0.05); w = np.linspace(0, 1, 4); sm = (w * w * (3 - 2 * w))[:, None]; X = x0 + (xf - x0) * w[:, None]; rr = r0 + sm * (R - r0); X, rr, sm = np.r_[x0[None] + 0.004, X], np.r_[r0[None] + 0.018, rr], np.r_[sm[:1], sm]      # (ring 0: a collar inside the hollow lip, so that no line of sight passes between the two)
    # (the barrel ends on the fan's own axis, the line along x through the axis at the middle of the blades)
    ce = ax.at(X) * (1 - sm[..., None]) + ax.at(xc) * sm[..., None]; L = np.stack([X, ce[..., 0] + rr * np.cos(t), ce[..., 1] + rr * np.sin(t)], -1); c = ax.at(xc); ring = lambda x: np.stack([np.full(n, x), c[0] + R * np.cos(t), c[1] + R * np.sin(t)], -1); e = -d; sl = np.gradient(rr.mean(1), X.mean(1)); N = np.stack([e + [k, 0, 0] for k in sl])
    out = [('liner', L.reshape(-1, 3), unit(N.reshape(-1, 3)), grid_faces(5, n, True)), ('case', np.r_[ring(xf), ring(xw)], np.tile(e, (2, 1)), grid_faces(2, n, True)), ('wall', ring(xw), np.tile([1.0, 0, 0], (n, 1)), np.array([(0, i, i + 1) for i in range(1, n - 1)]))]; res = []
    for mat, V, N, F in out: q = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); b = (q * N[F].sum(1)).sum(1) < 0; res.append((mat, V, N, np.where(b[:, None], F[:, ::-1], F)))
    return res


def polar_box(P, T, axes, q):
    """mask of the triangles that lie whole in the box q = (.., x0, x1, r0, r1) about either engine's axis"""
    x0, x1, r0, r1 = q[-4:]; V = P[T]; out = np.zeros(len(T), bool)
    for (_, ax, *_), dx in zip(axes, shifts(axes)): r = ax.polar(V)[0]; out |= ((V[..., 0] > x0 + dx) & (V[..., 0] < x1 + dx) & (r >= r0) & (r <= r1)).all(1)
    return out


def shifts(axes):
    """how far each side's cowl stands ahead of the starboard one"""
    return [a[3] - next(b for b in axes if b[1].p[1, 0] > 0)[3] for a in axes]


def fans(m, F, axes, log):
    """puts the rotors, barrels and walls into m -> (head['fans'], the runs of the other new corners)"""
    h = m['h']; mats = h['mats']; num = {}; table = []; runs = []; P0 = m['pmin'] + m['pq'] * m['pscale']; I0 = m['idx']; near = lambda ax: ax.polar(P0[I0[:, 0]])[0] < 3
    def put(mesh, at):
        first = len(m['pq'])
        for mat, V, N, T in mesh:
            if mat not in num: c, ro, me = MATS[mat]; num[mat] = len(mats); mats.append(dict(kind='dark', zone=2, tex=-1, white=0.05, color=list(c), rough=ro, metal=me, alphaTest=False))
            V = V + at; k = len(m['pq']); m['pq'] = np.r_[m['pq'], np.round((V - m['pmin']) / m['pscale']).astype(np.int64)]; m['nq'] = np.r_[m['nq'], np.round(N * 127).astype(np.int8)]; m['uq'] = np.r_[m['uq'], np.zeros((len(V), 2), np.int64)]; m['zone'] = np.r_[m['zone'], np.full(len(V), 2, np.uint8)]
            T = T + k; g = m['pq'][T]; ok = ~((g[:, 0] == g[:, 1]).all(1) | (g[:, 1] == g[:, 2]).all(1) | (g[:, 2] == g[:, 0]).all(1)); m['idx'] = np.r_[m['idx'], T[ok]]; m['mat'] = np.r_[m['mat'], np.full(ok.sum(), num[mat], np.int32)]
        return [first, len(m['pq']) - first]
    if F[0].get('duct'):                         # the old duct stays as the inlet and has an axis of its own, 2 cm above the cowl's (CRJ200). duct = the station its triangles all reach, the short ones of the cowl's nose do not
        q = F[0]['line'][0]; V = P0[np.unique(I0[polar_box(P0, I0, axes, q) & (P0[I0, 0].min(1) < F[0]['duct'])])]; own = []
        for a, dx in zip(axes, shifts(axes)): w = V[np.sign(V[:, 2]) == np.sign(a[1].p[1, 0])]; c = circle(w[:, 1:])[0]; own.append(Axis(float(c[0]), float(c[1]))); log(f"    axis of the old duct {np.round(c, 3)}, the cowl's {np.round(a[1].at(F[0]['x']), 3)}")
        dxs, axes = shifts(axes), [(None, a) for a in own]
    else: dxs = shifts(axes)
    for (_, ax, *_), dx in zip(axes, dxs): runs.append(put(inlet(P0, I0[near(ax)], ax, dict(F[0], **{k: F[0][k] + dx for k in ('x', 'x0', 'wall')}), log), 0.0))
    for f in F:
        mesh, row = rotor(f)
        for (_, ax, *_), dx in zip(axes, dxs):
            c = ax.at(f['x'] + dx); a, n = put(mesh, np.array([f['x'] + dx, *c])); q = dict(eng=f['eng'], first=a, count=n, row=row, blades=f['n'], turn=f['turn'], z=round(float(c[1]), 3))
            if 'max' in f: q['max'] = f['max']
            table.append(q)
        log(f"    {f['eng']}: {f['n']} blades, {'clockwise' if f['turn'] > 0 else 'anti-clockwise'} seen from behind, radius {f['R']:.3f} (the engine's: {f['dia'] / 2:.3f} m), {sum(len(x[3]) for x in mesh)} triangles")
    return table, runs


def engine_box(parts):
    """stations and axis of the widest round part of each side and the lip in front of it, for the test"""
    b = {}
    for s, k in ((-1, 'p'), (1, 's')):
        q = [p for p in parts.values() if np.sign(p.ax.p[1, 0]) == s]; w = max(q, key=lambda p: p.rmax); vs = w.vs; x0, x1 = float(w.X[vs].min()), float(w.X[vs].max()); y, z = w.ax.at(0.5 * (x0 + x1)); b.update({'y' + k: round(float(y), 3), 'z' + k: round(float(z), 3)})
        for p in q:
            if p.rmax > 0.75 * w.rmax: x1 = max(x1, float(p.X[p.vs].max()))
        b.update(x0=round(min(x0, b.get('x0', 9e9)), 3), x1=round(max(x1, b.get('x1', -9e9)), 3), R=round(max(w.rmax + 0.06, b.get('R', 0)), 3))
    return b


def grow(m, V):
    """a wider grid for the places if the new corners need it (A330: the cowl is the lowest part of the file); the old corners move by half a step at most"""
    lo, hi = V.min(0), V.max(0); a, b = m['pmin'], m['pmin'] + 65535 * m['pscale']
    for k in range(3):
        if lo[k] >= a[k] - 0.4 * m['pscale'][k] and hi[k] <= b[k] + 0.4 * m['pscale'][k]: continue
        p = a[k] + m['pq'][:, k] * m['pscale'][k]; c, d = min(a[k], lo[k] - 1e-4), max(b[k], hi[k] + 1e-4); m['pmin'][k] = c; m['pscale'][k] = (d - c) / 65535; m['pq'][:, k] = np.round((p - c) / m['pscale'][k]); m['grown'] = True
    if m.get('grown'): m['h']['quant'] = dict(m['h']['quant'], pmin=m['pmin'].tolist(), pscale=m['pscale'].tolist())


def normals(VP, vq, tri, src, rnd, VN, m, T, VE, part):
    """normal of every corner of the new triangles (n, 3, 3). At an old corner: the mean of the faces about it, as far as they turn by less than
    CREASE from the triangle's own; at a new corner on an edge: between those of the edge's two ends, in the round frame (along, outward, round)"""
    a, b, c = VP[tri[:, 0]], VP[tri[:, 1]], VP[tri[:, 2]]; f = np.cross(b - a, c - a); ar = np.linalg.norm(f, axis=1); f = f / np.maximum(ar, 1e-12)[:, None]
    # the normals of the file say which side is out (its winding does not always)
    P0 = m['pmin'] + m['pq'] * m['pscale']; t0 = T[src]; g = np.cross(P0[t0[:, 1]] - P0[t0[:, 0]], P0[t0[:, 2]] - P0[t0[:, 0]]); f = f * np.where((g * (m['nq'][t0].astype(float).sum(1))).sum(1) < 0, -1.0, 1.0)[:, None]
    out = VN[tri].copy(); _, w = np.unique(vq, axis=0, return_inverse=True); w = w.reshape(-1); at = {}; own = {}; cs = np.cos(np.radians(CREASE))
    ang = np.stack([_corner(VP, tri, k) for k in range(3)], 1) * np.minimum(ar, 1e-2)[:, None] ** 0.5
    for t in np.flatnonzero(rnd):
        for k in range(3): at.setdefault(int(w[tri[t, k]]), []).append((t, k)); own.setdefault(int(tri[t, k]), []).append((t, k))
    N = VN.copy(); mean = lambda l, r: (lambda F, wt: (((F @ r > cs) if r is not None else np.ones(len(F), bool)) * wt) @ F)(f[[q[0] for q in l]], np.array([ang[q] for q in l]))
    unit = lambda v: v / max(np.linalg.norm(v), 1e-9)
    for v, l in own.items():                     # v = a corner of one old triangle
        if VE[v, 2] == 0: N[v] = unit(mean(at[int(w[v])], unit(mean(l, None))))
    for v, l in own.items():
        n = part[src[l[0][0]]].normal(VP[v])
        if n is not None: N[v] = n * (1.0 if n @ mean(l, None) > 0 else -1.0)
    for v in own:
        i, j, s = int(VE[v, 0]), int(VE[v, 1]), VE[v, 2]
        if s == 0 or isinstance(part[src[own[v][0][0]]], Lip): continue
        p = part[src[own[v][0][0]]]; q = []
        for e in (i, j): t = p.ax.polar(VP[e])[1]; n = N[e]; q.append(np.array([n[0], n[1] * np.cos(t) + n[2] * np.sin(t), n[2] * np.cos(t) - n[1] * np.sin(t)]))
        t = p.ax.polar(VP[v])[1]; n = q[0] * (1 - s) + q[1] * s; N[v] = unit(np.array([n[0], n[1] * np.cos(t) - n[2] * np.sin(t), n[1] * np.sin(t) + n[2] * np.cos(t)]))
    r = np.flatnonzero(rnd); out[r] = N[tri[r]]; n = np.linalg.norm(out, axis=2, keepdims=True); return out / np.maximum(n, 1e-9)


def _corner(P, tri, k):
    a = P[tri[:, k]]; u = P[tri[:, (k + 1) % 3]] - a; v = P[tri[:, (k + 2) % 3]] - a
    c = (u * v).sum(1) / np.maximum(np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1), 1e-12); return np.arccos(np.clip(c, -1, 1))


def patch(path, src=None, log=print):
    m = read(src or path); key = m['h']['key']
    if key not in ENGINES: return False
    E = ENGINES[key]; F = E.get('fans', [])
    if m['h'].get('engines', {}).get('v'): log(f'{key}: engines done already'); return False
    n0, v0 = len(m['idx']), len(m['pq']); log(f'{key}: {n0} triangles, {v0} corners'); sha = lambda a, ty: hashlib.sha256(a.astype(ty).tobytes()).hexdigest()[:16]
    P, T, Z = m['pmin'] + m['pq'] * m['pscale'], m['idx'], m['zone']; u, inv = np.unique(m['pq'], axis=0, return_inverse=True); W = inv.reshape(-1)[T]; box = E.get('box'); eng = ((Z[T] == 2).all(1) if box is None else inbox(P, T, box) & (Z[T] == 0).all(1)) & (W[:, 0] != W[:, 1]) & (W[:, 1] != W[:, 2]) & (W[:, 2] != W[:, 0])
    axes = mains(m['pmin'] + u * m['pscale'], W, eng); drop = np.zeros(n0, bool); assert len(axes) == 2, key
    for q in [q for f in F for q in f.get('drop', [])]: k = polar_box(P, T, axes, q) & ((m['mat'] == q[0]) if q[0] is not None else ~np.isin(m['mat'], [i for i, t in enumerate(m['h']['mats']) if t.get('atlas')])); drop |= k; log(f"    out: {int(k.sum())} triangles of the old fan and duct in {q}")
    parts, tl = round_cowls(m, drop, log, E.get('lips', ()), box, F[0]['wall'] if F else None); m['h']['engines'] = dict(box=engine_box(parts), fans=bool(F)); P, h = m['pmin'] + m['pq'] * m['pscale'], m['h']
    hid = [p.hid for p in parts.values() if p.hid]
    if hid: m['h']['engines']['hid'] = [round(float(f(h[k] for h in hid)), 3) for k, f in enumerate((min, max, max))]
    if F:
        q = np.zeros(len(m['idx']), bool)
        for b in F[0].get('line', []): q |= polar_box(P, m['idx'], axes, b) & (P[m['idx'], 0].min(1) < F[0].get('duct', 0)) & (True if len(b) == 4 else m['mat'] == b[0])
        if q.any():                              # the old duct gets the colour of the new barrel; corners it shares with another material are doubled. The lip keeps the paint of the livery
            c, ro, me = MATS['liner']; h['mats'].append(dict(kind='dark', zone=2, tex=-1, white=0.05, color=list(c), rough=ro, metal=me, alphaTest=False)); both = np.intersect1d(m['idx'][q], m['idx'][~q]); to = np.arange(len(m['pq'])); to[both] = len(to) + np.arange(len(both)); m['idx'][q] = to[m['idx'][q]]; m['mat'][q] = h['engines']['duct'] = len(h['mats']) - 1; log(f"    {int(q.sum())} triangles of the old duct in the colour of the new one")
            for k in ('pq', 'nq', 'uq', 'zone'): m[k] = np.r_[m[k], m[k][both]]
        m['h']['fans'], m['h']['engines']['added'] = fans(m, F, axes, log)
    # what the test compares: the old corners are the first of the new file, with their places, texture coordinates and zones
    m['h']['engines'].update(v=VERSION, nv0=v0, pos=sha(m['pq'][:v0], np.uint16), uv=sha(m['uq'][:v0], np.uint16), zone=sha(m['zone'][:v0], np.uint8), grid=bool(m.get('grown')))
    h, size = write(path, m); log(f"  -> {len(m['idx'])} triangles (+{len(m['idx']) - n0}), {len(m['pq'])} corners, {size / 1e3:.0f} kB")
    mp = os.path.join(os.path.dirname(path), 'manifest.json')
    if os.path.exists(mp):
        with open(mp, 'r+') as f:                # (several models may be built at the same time)
            fcntl.flock(f, fcntl.LOCK_EX); man = json.load(f)
            if key in man: man[key].update(nv=h['nv'], ni=h['ni'], size=size); f.seek(0); f.truncate(); json.dump(man, f, indent=1)
    return True


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('keys', nargs='*'); ap.add_argument('--src', default=None); a = ap.parse_args()
    for k in a.keys or list(ENGINES): patch(os.path.join(MD, k + '.sfom'), a.src and os.path.join(a.src, k + '.sfom'))
