#!/usr/bin/env python3
"""Takes the light fans off a converted model: flat rosettes of eight triangles, 0.7-1.4 m wide, that the FlightGear 777s carry in front of
the navigation light of each wing tip (there they glow at night; here they were a white disc standing at the tip by day).

  python3 tools/models/light_fans.py b772 b77w      data/models/<key>.sfom in place (indices, draws and counts only)

tools/liveries/atlas.py write_sfom() calls drop() for every model it writes, so a new build stays without them."""
import gzip, json, os, struct, sys
import numpy as np
sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'liveries')]


def fans(P, T):
    """mask of the triangles of loose fans: all triangles of a piece (welded at 3 mm) share one corner, at least six of them, outside 0.85 of the half span"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    w = np.unique(np.round(P / 0.003).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1); W = w[T]; n = int(w.max()) + 1
    lab = connected_components(coo_matrix((np.ones(2 * len(W)), (np.r_[W[:, 0], W[:, 1]], np.r_[W[:, 1], W[:, 2]])), shape=(n, n)), False)[1][W[:, 0]]
    out = np.zeros(len(T), bool); far = np.abs(P[T][..., 2]).min(1) > 0.85 * np.abs(P[:, 2]).max(); count = np.bincount(lab)
    for i in np.unique(lab[far]):
        if not 6 <= count[i] <= 12: continue
        s = lab == i; q = np.unique(W[s]); V = P[T[s]].reshape(-1, 3)
        if any((W[s] == v).any(1).all() for v in q) and 0.5 < np.ptp(V, axis=0).max() < 2: out |= s
    return out


def drop(P, T, draws):
    """-> triangles and draws without the fans"""
    f = fans(P, T)
    if not f.any(): return T, draws
    before = np.r_[0, np.cumsum(f)]; new = []
    for d in draws:
        a, b = d['first'] // 3, (d['first'] + d['count']) // 3; g = dict(d, first=int((a - before[a]) * 3), count=int((b - a - before[b] + before[a]) * 3))
        if g['count']: new.append(g)
    print(f'  {int(f.sum())} triangles of light fans taken off'); return T[~f], new


def patch(path):
    raw = gzip.decompress(open(path, 'rb').read()); hl = struct.unpack('<I', raw[8:12])[0]; h = json.loads(raw[12:12 + hl]); b = bytearray(raw[12 + hl:]); o = h['offsets']; q = h['quant']
    P = np.frombuffer(b, np.uint16, h['nv'] * 3, o['pos']).reshape(-1, 3) * np.array(q['pscale']) + np.array(q['pmin']); ty = np.uint16 if h['idxType'] == 'u16' else np.uint32
    T, draws = drop(P, np.frombuffer(bytes(b), ty, h['ni'], o['idx']).reshape(-1, 3).astype(np.int64), h['draws'])
    if T.size == h['ni']: print('nothing to do:', path); return
    # the index block keeps its place and length; its unused end is zero
    new = T.reshape(-1).astype(ty).tobytes(); b[o['idx']:o['idx'] + len(new)] = new; e = o['idx'] + h['ni'] * ty().nbytes; b[o['idx'] + len(new):e] = bytes(e - o['idx'] - len(new))
    h.update(ni=int(T.size), draws=draws); hj = json.dumps(h, separators=(',', ':')).encode(); hj += b' ' * (-len(hj) % 4); gz = gzip.compress(b'SFOM' + struct.pack('<II', 1, len(hj)) + hj + bytes(b), 9, mtime=0)
    open(path, 'wb').write(gz); mp = os.path.join(os.path.dirname(path), 'manifest.json'); man = json.load(open(mp)); k = h['key']
    if k in man: man[k].update(ni=h['ni'], size=len(gz)); json.dump(man, open(mp, 'w'), indent=1)


if __name__ == '__main__':
    for k in sys.argv[1:]: patch(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/models', k + '.sfom'))
