#!/usr/bin/env python3
"""Taxi graph + extra pavement for the live traffic engine, from OpenStreetMap (ODbL 1.0, (c) OpenStreetMap
contributors, https://www.openstreetmap.org/copyright) -> data/sfo_taxigraph.js (a derived database: it stays ODbL).

Why OSM (docs/research/traffic_audit.md 6.8): real moving ADS-B ground reports fit the OSM aeroway=taxiway/taxilane
centrelines with median 0.8 m / p90 4.2 m, against p90 301 m for data/sfo_details.json (no ramp taxilanes). The
X-Plane gateway graph is GPL v2+ (not used).

Input : refs/cache/osm/ksfo_osm_parsed.json (Overpass extract cached by the xcheck agent; osm_base in the file).
Output: data/sfo_taxigraph.js  = export const TAXIGRAPH = {
          frame, source, licence, attribution,
          edges:   [[x0,z0,x1,z1, wayIndex], ...]      taxiway/taxilane centreline segments (world x,z, 0.1 m)
          ways:    [{ref, kind}]                        per OSM way (kind taxiway|taxilane|runway)
          aprons:  [[[x,z],...], ...]                   aeroway=apron outer rings (pavement where aircraft park)
          leadins: [{ref, pts:[[x,z],..], stop:[x,z], hdg}]  aeroway=parking_position lines (stand lead-in lines;
                                                        stop = the end at the stop point, hdg = parked true heading, deg)
          halfWidth: 7.6 }                              metres; see below
          retired: {taxiways: ['<SFO Museum name>#<polygon index>', ...], rings: [[[x,z],...], ...], why: [...]}
                                                        pavement that no longer exists (close-out round 3, realtime-13)
Positions: OSM is WGS 84 -> tools/geo_frame.py wgs84_to_world (= js/geo.js wgs84ToWorld). Runway centrelines are
added from the FAA ends (tools/geo_frame.py RWY_ENDS, NAD83 -> ll_to_world), not from OSM.
OSM edits after the pinned base (close-out round 3, realtime-13): the static track's decision list is the source --
data/sfo_details.json osmBase.updates (tools/build_airfield_details.py OSM_UPDATES, each edit with its evidence): the
'retired' ways (the old W alignment, the old J, two connectors -- deleted in OSM changeset 189525528) are dropped and the
'added' ways (the relocated W 1562117372, J 1562117374, the lead-on / lead-off arcs of changeset 190952582) are read from
the pinned update extract refs/cache/osm/<osmBase.updates.file>. Retired pavement: data/sfo_details.json pavementRetired
(whole SFO Museum taxiway polygons, geometry from data/sfo_airport.json) and pavementRetiredParts (rings) -- the engine
(js/live/traffic.js TaxiNet.paved) does not count taxiway strips or aprons inside them as paved (the rendered mask,
js/live/airport.js, already leaves them out).
halfWidth: the engine treats points within 7.6 m (25 ft) of a taxiway centreline as paved. 25 ft is half of 50 ft,
the narrowest taxiway width for the jets at SFO per FAA AC 150/5300-13B (taxiway width by Taxiway Design Group:
TDG 3 = 50 ft) [design value, used only as an extra "paved" test for gear points; the rendered pavement is unchanged].
Taxiway and taxilane lines lie on the drawn centre lines where there is one (data/sfo_markings.json, the paint of NAIP 2024: on_paint), so
that an aircraft taxiing on the graph has its nose wheel on the paint; OSM is 0.3-0.9 m off it on several straights and cuts the curves.
Usage: python3 tools/live/build_taxigraph.py [--out data/sfo_taxigraph.js]      (after tools/markings/build_markings.py and mend.py)
"""
import argparse, json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import geo_frame  # noqa: E402


def w(lat, lon):
    x, z = geo_frame.wgs84_to_world(lat, lon)
    return [round(x, 1), round(z, 1)]


def on_paint(pts, osm, lines, reach=3.0, turn=math.radians(12)):
    """An OSM line moved sideways on to the drawn centre lines: every 2 m to the line made from the same OSM way, else to the nearest one within
    1.5 m, never more than `reach` and only where both run the same way; the shift goes over into nothing within 20 m where no line is drawn."""
    import numpy as np
    P = np.array(pts, float); s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    if s[-1] < 4: return pts
    t = np.linspace(0, s[-1], max(3, int(s[-1] / 2) + 1)); q = np.stack([np.interp(t, s, P[:, k]) for k in (0, 1)], 1)
    u = np.gradient(q, axis=0); u /= np.hypot(*u.T)[:, None]; D = np.full(len(q), np.nan)
    for own in (True, False):
        for ids, a, b, bb in lines:
            if (osm in ids) != own or (bb[0] > q.max(0) + 3).any() or (bb[1] < q.min(0) - 3).any(): continue
            v = b - a; l = np.hypot(*v.T); v = v / l[:, None]
            for i in np.flatnonzero(np.isnan(D)):
                r = q[i] - a; k = np.clip((r * v).sum(1), 0, l); d = (a + v * k[:, None]) - q[i]; e = np.hypot(*d.T)
                e = np.where(np.abs((v * u[i]).sum(1)) < math.cos(turn), 1e9, e); j = int(e.argmin())
                if e[j] < (reach if own else 1.5) and abs(d[j] @ u[i]) < 0.2 + 0.25 * e[j]: D[i] = d[j] @ [-u[i, 1], u[i, 0]]
    kink = lambda c: (lambda v: np.r_[0, np.abs((v[1:] * v[:-1].conj() / np.maximum(1e-9, abs(v[1:] * v[:-1]))).imag), 0])(np.diff(c[:, 0] + 1j * c[:, 1]))
    n = np.stack([-u[:, 1], u[:, 0]], 1); k0 = kink(q)
    for _ in range(12):                                     # shifts that make a corner the OSM line does not have (from one drawn line to another) are dropped
        k = np.flatnonzero(~np.isnan(D))
        if not len(k): return pts
        far = np.array([np.abs(t[k] - x).min() for x in t]); w = np.interp(t, t[k], D[k]) * np.clip(1 - (far - 2) / 20, 0, 1); r = q + w[:, None] * n
        bad = [j for j in np.flatnonzero(kink(r) > 0.14) if kink(r)[j] > k0[max(0, j - 2):j + 3].max() + 0.04]
        if not bad: break
        for j in bad: D[max(0, j - 4):j + 5] = np.nan
    else: return pts
    q = r
    from shapely.geometry import LineString
    return [[round(x, 2), round(z, 2)] for x, z in LineString(q).simplify(0.03).coords]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--src', default=os.path.join(ROOT, 'refs/cache/osm/ksfo_osm_parsed.json'))
    ap.add_argument('--out', default=os.path.join(ROOT, 'data/sfo_taxigraph.js')); o = ap.parse_args()
    d = json.load(open(o.src))
    det = json.load(open(os.path.join(ROOT, 'data', 'sfo_details.json')))
    upd = (det.get('osmBase') or {}).get('updates') or {}
    retired_ids, added_ids = set(upd.get('retired') or []), set(upd.get('added') or [])
    upd_ways = []
    if added_ids:
        U = json.load(open(os.path.join(ROOT, 'refs', 'cache', 'osm', upd['file'])))
        for e in U['elements']:
            if e['type'] == 'way' and e['id'] in added_ids and e.get('tags', {}).get('aeroway') in ('taxiway', 'taxilane'):
                upd_ways.append({'id': e['id'], 'tags': e.get('tags', {}), 'pts': [(g['lat'], g['lon']) for g in e['geometry']], 'upd': True})
        assert len(upd_ways) == len(added_ids), 'update extract lacks added ways: %s' % (added_ids - {u['id'] for u in upd_ways})
    ways, edges = [], []
    n_ret = 0
    import numpy as np
    lines = []
    for l in json.load(open(os.path.join(ROOT, 'data', 'sfo_markings.json')))['centre']:
        c = np.array(l['pts'], float); lines.append((l.get('osm') or [], c[:-1], c[1:], (c.min(0), c.max(0))))
    for t in list(d['taxiways']) + upd_ways:
        if t['id'] in retired_ids: n_ret += 1; continue
        pts = [w(a, b) for a, b in t['pts']]
        if len(pts) < 2: continue
        pts = on_paint(pts, t['id'], lines)
        wi = len(ways); ways.append({'ref': t['tags'].get('ref') or t.get('ref'), 'kind': t['tags'].get('aeroway', 'taxiway'), 'osm': t['id'], **({'upd': upd.get('date')} if t.get('upd') else {})})
        for p, q in zip(pts, pts[1:]):
            if math.hypot(q[0] - p[0], q[1] - p[1]) > 0.05: edges.append([p[0], p[1], q[0], q[1], wi])
    for a, b in geo_frame.RWY_PAIRS:
        p = [round(v, 1) for v in geo_frame.end_world(a)]; q = [round(v, 1) for v in geo_frame.end_world(b)]
        wi = len(ways); ways.append({'ref': f'{a}/{b}', 'kind': 'runway', 'src': 'FAA NASR runway ends'})
        n = max(1, int(math.hypot(q[0] - p[0], q[1] - p[1]) // 200))
        for i in range(n):
            u0, u1 = i / n, (i + 1) / n
            edges.append([round(p[0] + (q[0] - p[0]) * u0, 1), round(p[1] + (q[1] - p[1]) * u0, 1), round(p[0] + (q[0] - p[0]) * u1, 1), round(p[1] + (q[1] - p[1]) * u1, 1), wi])
    aprons = [[w(a, b) for a, b in ap_['pts']] for ap_ in d['aprons'] if len(ap_['pts']) >= 4]
    leadins = []
    for p in d['parking_positions']:
        if p['type'] != 'way' or len(p['pts']) < 2: continue
        pts = [w(a, b) for a, b in p['pts']]
        stop = w(*p['stop'])
        if math.hypot(stop[0] - pts[0][0], stop[1] - pts[0][1]) < 0.5: pts = pts[::-1]     # stop at the end
        a, b = pts[-2], pts[-1]
        hdg = math.degrees(math.atan2(b[0] - a[0], -(b[1] - a[1]))) % 360
        leadins.append({'ref': p['tags'].get('ref'), 'pts': pts, 'stop': pts[-1], 'hdg': round(hdg, 1), 'osm': p['id']})
    # retired pavement (static track decisions, data/sfo_details.json): whole SFO Museum taxiway polygons + parts
    A = json.load(open(os.path.join(ROOT, 'data', 'sfo_airport.json')))
    tw = {t['name']: t for t in A['taxiways']}
    ret = {'taxiways': [], 'rings': [], 'why': []}
    for r in det.get('pavementRetired') or []:
        if r.get('layer') != 'taxiways' or r['name'] not in tw: continue
        ret['taxiways'].append('%s#%d' % (r['name'], r['poly'])); ret['rings'].append(tw[r['name']]['polys'][r['poly']][0]); ret['why'].append(r.get('why'))
    for r in det.get('pavementRetiredParts') or []:
        ret['rings'].append(r['ring']); ret['why'].append(r.get('why'))
    G = {'frame': geo_frame.FRAME_ID, 'source': f"OpenStreetMap via Overpass, osm_base {d.get('osm_base')} ({d.get('endpoint')})"
         + (f"; edits after it from the update extract of {upd.get('date')} (data/sfo_details.json osmBase.updates: {len(added_ids)} added, {len(retired_ids)} retired)" if upd else ''),
         'licence': 'ODbL 1.0', 'attribution': '© OpenStreetMap contributors', 'halfWidth': 7.6,
         'ways': ways, 'edges': edges, 'aprons': aprons, 'leadins': leadins, 'retired': ret}
    head = ('// generated by tools/live/build_taxigraph.py from OpenStreetMap (osm_base %s). Do not edit.\n'
            '// Data (c) OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright); this derived\n'
            '// database is licensed under the ODbL 1.0 as well. Runway centrelines: FAA NASR runway ends (js/geo.js).\n'
            '// Taxiway lines moved sideways on to the painted centre lines of USDA NAIP 2024 (data/sfo_markings.json), 3 m at most.\n') % d.get('osm_base')
    open(o.out, 'w').write(head + 'export const TAXIGRAPH = ' + json.dumps(G, separators=(',', ':')) + ';\n')
    print(f'{o.out}: {len(ways)} ways ({len(upd_ways)} from the update extract, {n_ret} retired ways dropped), {len(edges)} segments, '
          f'{len(aprons)} aprons, {len(leadins)} lead-in lines, {len(ret["rings"])} retired pavement rings, {os.path.getsize(o.out)} B')


if __name__ == '__main__':
    main()
