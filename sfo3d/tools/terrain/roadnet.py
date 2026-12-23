"""The road network of the terrain: motorways, trunk roads, their ramps, and the street bridges, as polylines in world coordinates."""
from collections import defaultdict
from geodata import *   # noqa: F403

LANE = 3.66
# class rank: the senior surface wins where two overlap at the same level
RANK = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'motorway_link': 4, 'trunk_link': 5, 'primary_link': 5, 'tertiary': 6, 'secondary_link': 6, 'tertiary_link': 7, 'unclassified': 8, 'residential': 8}


def width(t):
    """(paved width, lanes, left shoulder, right shoulder), m. OSM lanes; shoulders after Caltrans HDM table 302.1 (freeway 4 lanes+: 10 ft right, 5-10 ft
    left; ramps 8 ft right, 4 ft left); src inf where lanes is not tagged"""
    h = t['highway']; one = t.get('oneway') == 'yes' or h.startswith('motorway')
    try: n = int(float(t.get('lanes', '').split(';')[0]))
    except ValueError: n = {'motorway': 4, 'trunk': 2, 'motorway_link': 1, 'trunk_link': 1}.get(h, 2)
    n = max(1, n)
    if h == 'motorway': l, r = 2.4, 3.05
    elif h == 'trunk': l, r = 1.2, 2.4
    elif h.endswith('_link'): l, r = 1.2, 2.4
    else: l, r = 0.6, 0.6
    if not one: l = r = min(r, 1.5) if h == 'trunk' else r
    return n * (LANE if h in ('motorway', 'trunk') or h.endswith('_link') else 3.35) + l + r, n, l, r


def key(p): return (round(float(p[0]) * 20), round(float(p[1]) * 20))


def network(win=NEAR, pad=0, srcs=('motorways', 'streets')):
    """[{id, tags, xz (n, 2), bridge, w, lanes, ls, rs, rank}] of the ways that touch the window (whole ways; clip = the caller)"""
    B = box(win[0] - pad, win[1] - pad, win[2] + pad, win[3] + pad); W = []; seen = set()
    for src in srcs:
        for e in osm(src):
            t = e.get('tags', {}); br = t.get('bridge', 'no') != 'no'
            if e['id'] in seen or t.get('tunnel', 'no') not in ('no', 'building_passage') or t.get('area') == 'yes' or t.get('access') == 'private' and src != 'motorways': continue
            if src != 'motorways' and (not br or t['highway'] == 'service'): continue
            a = way_xz(e)
            if len(a) < 2 or not B.intersects(LineString(a)): continue
            seen.add(e['id']); w, n, l, r = width(t); W.append({'id': e['id'], 'tags': t, 'xz': a, 'bridge': br, 'w': w, 'lanes': n, 'ls': l, 'rs': r, 'rank': RANK.get(t['highway'], 9), 'street': src != 'motorways', 'oneway': t.get('oneway') == 'yes' or t['highway'] == 'motorway'})
    return W


def b3d_roadways():
    """plan footprint of the airport's own roadway model (data/buildings3d/roadways.glb LOD0): its ramps and viaducts are not built twice"""
    import struct
    b = open(os.path.join(ROOT, 'data', 'buildings3d', 'roadways.glb'), 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); B0 = 20 + n + 8; off = np.array(g['nodes'][0]['translation']); P = []
    for nd in g['nodes']:
        if not str(nd.get('name', '')).startswith('L0_') or 'mesh' not in nd: continue
        for p in g['meshes'][nd['mesh']]['primitives']:
            def acc(i, m):
                a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; dt = {5123: np.uint16, 5125: np.uint32, 5126: np.float32, 5122: np.int16}[a['componentType']]; o = B0 + v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', 0) or np.dtype(dt).itemsize * m
                return np.ndarray((a['count'], m), dt, b, o, (st, np.dtype(dt).itemsize)).copy()
            V = acc(p['attributes']['POSITION'], 3).astype(float) + off; I = acc(p['indices'], 1)[:, 0].reshape(-1, 3); T = V[I]; A = (T[:, 1, [0, 2]] - T[:, 0, [0, 2]]); C = (T[:, 2, [0, 2]] - T[:, 0, [0, 2]]); ar = np.abs(A[:, 0] * C[:, 1] - A[:, 1] * C[:, 0]); P.append(T[ar > 0.5])
    return np.concatenate(P)      # triangles (n, 3, 3)


def b3d_ways():
    """OSM ids of the ways that roadways.glb is built from"""
    import struct
    b = open(os.path.join(ROOT, 'data', 'buildings3d', 'roadways.glb'), 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; return {int(i) for nd in json.loads(b[20:20 + n])['nodes'] for i in nd.get('extras', {}).get('osm_ways', [])}


if __name__ == '__main__':
    W = network(); print(len(W), 'ways', sum(w['bridge'] for w in W), 'bridges'); T = b3d_roadways(); print('roadways.glb plan', T.reshape(-1, 3).min(0), T.reshape(-1, 3).max(0), len(T))
