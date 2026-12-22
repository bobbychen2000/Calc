"""OpenStreetMap extract for the landside buildings lane (AirTrain tracks, stations, maintenance facility, United base):
data (c) OpenStreetMap contributors, ODbL 1.0. Re-runnable; raw replies go to refs/cache/osm/ (not in git), the derived extract to
tools/blender/landside_osm.json (committed: it is what landside_airtrain.py / landside_united.py read).

    python3 tools/blender/landside_osm_fetch.py            # fetch (OSM API 0.6 /map, three boxes) + extract
    python3 tools/blender/landside_osm_fetch.py --offline  # re-extract from the cached replies

OSM coordinates are WGS84: they enter the world frame through geo_frame.wgs84_to_world (reading them as NAD83 puts everything
1.6 m to the west). Registration against the 3DEP lidar (tools/blender/landside_lidar_measure.py): 0.0 / 0.25-0.5 m."""
import argparse, hashlib, json, os, sys, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import geo_frame as GF  # noqa: E402

RAW = os.path.join(ROOT, 'refs', 'cache', 'osm')
OUT = os.path.join(HERE, 'landside_osm.json')
API = 'https://api.openstreetmap.org/api/0.6/map.json?bbox=%.7f,%.7f,%.7f,%.7f'
BOXES = {'ltp': (-2430, -2300, -1900, -1550), 'mid': (-2330, -1550, -1900, -900), 'yard': (-2330, -900, -1900, -100),      # world x0, z0, x1, z1
         'moc': (-1900, -2230, -1490, -1550), 'nfe': (-1490, -2230, -1000, -1450)}

KEEP = ('building', 'building:part', 'building:levels', 'building:min_level', 'name', 'height', 'min_height', 'layer', 'railway', 'service', 'tunnel', 'bridge',
        'man_made', 'content', 'roof:shape', 'aeroway', 'amenity')


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--offline', action='store_true'); a = ap.parse_args()
    os.makedirs(RAW, exist_ok=True)
    N, W, src = {}, {}, []
    for k, (x0, z0, x1, z1) in BOXES.items():
        p = os.path.join(RAW, 'landside_map_%s.json' % k)
        lo, hi = GF.world_to_wgs84(x0, z1), GF.world_to_wgs84(x1, z0)
        url = API % (lo[1], lo[0], hi[1], hi[0])
        if not (a.offline and os.path.exists(p)):
            raw = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'geo-data-fetch/1.0'}), timeout=120).read()
            open(p, 'wb').write(raw); time.sleep(1.0)
        raw = open(p, 'rb').read(); d = json.loads(raw)
        src.append(dict(box=k, url=url, bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest(), fetched=time.strftime('%Y-%m-%d', time.gmtime(os.path.getmtime(p)))))
        for e in d['elements']:
            if e['type'] == 'node': N[e['id']] = [round(v, 2) for v in GF.wgs84_to_world(e['lat'], e['lon'])]
            elif e['type'] == 'way': W[e['id']] = e
    ways = {}
    for i, w in sorted(W.items()):
        t = w.get('tags', {})
        keep = t.get('railway') in ('monorail', 'platform') or 'building' in t or 'building:part' in t or t.get('man_made') in ('storage_tank', 'silo')
        if not keep: continue
        pts = [N[n] for n in w['nodes'] if n in N]
        if len(pts) < 2 or len(pts) < len(w['nodes']): continue          # cut by the box
        ways[str(i)] = dict(tags={k: t[k] for k in KEEP if k in t}, v=w.get('version'), pts=pts)
    json.dump(dict(about='OpenStreetMap extract for tools/blender/landside_*.py; (c) OpenStreetMap contributors, ODbL 1.0; world frame ltp-nad83-2011 (x east, z south, m)',
                   source=src, ways=ways), open(OUT, 'w'), separators=(',', ':'))
    print(len(ways), 'ways', os.path.getsize(OUT) // 1024, 'kB')


if __name__ == '__main__':
    main()
