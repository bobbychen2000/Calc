"""OpenStreetMap building outlines (and streets, for the street lamps) around the airport -> out/phase4/dl/town/osm_<part>.json (raw, not committed).

One Overpass request a part, never two at the same time, with long pauses. A busy server (429, 504) is asked again after a wait, any other
refusal ends the run. Data (c) OpenStreetMap contributors, ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/
usage: python3 -I fetch_osm_town.py [--at=2026-12-25T14:07:21Z] [--part=buildings]      --at: the map as it was at that moment, so that town.js can be made again from the same outlines"""
import hashlib, json, os, sys, time, urllib.error, urllib.parse, urllib.request
HWD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
sys.path.insert(0, os.path.join(HWD, 'tools', 'common'))
import hwd_frame as F   # noqa: E402

DL = os.path.join(HWD, 'out', 'phase4', 'dl', 'town')
BOX = (-4000.0, -3500.0, 4000.0, 3500.0)          # world metres: x0, z0, x1, z1 (8 x 7 km)
SERVERS = ['https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
UA = {'User-Agent': 'python-urllib (map data tools)'}


def bbox():
    c = [F.world_to_ll(x, z)[:2] for x in BOX[::2] for z in BOX[1::2]]
    return ','.join('%.5f' % v for v in (min(p[0] for p in c), min(p[1] for p in c), max(p[0] for p in c), max(p[1] for p in c)))


def ask(q):
    for turn in range(4):
        for s in SERVERS:
            t = time.time()
            try:
                with urllib.request.urlopen(urllib.request.Request(s, data=urllib.parse.urlencode({'data': q}).encode(), headers=UA), timeout=300) as r: raw = r.read()
                d = json.loads(raw)
                if d.get('remark') and not d.get('elements'): print(s, d['remark'][:200], flush=True); continue
                return s, raw, d
            except urllib.error.HTTPError as e:
                print(s, 'HTTP', e.code, '%.0f s' % (time.time() - t), flush=True)
                if e.code not in (429, 502, 503, 504): continue
            except (OSError, ValueError) as e: print(s, repr(e)[:160], '%.0f s' % (time.time() - t), flush=True)
            time.sleep(30)
        time.sleep(240 * (turn + 1))
    raise SystemExit('no server answered')


def main():
    at, only = [next((a.split('=', 1)[1] for a in sys.argv if a.startswith(k)), None) for k in ('--at=', '--part=')]
    os.makedirs(DL, exist_ok=True); b = bbox(); meta = {'bbox': b, 'box_world': BOX, 'parts': []}
    for part, sel in (('buildings', f'way["building"]({b});relation["building"]({b});'), ('streets', f'way["highway"]({b});')):
        p = os.path.join(DL, f'osm_{part}.json')
        if os.path.exists(p) or only not in (None, part): continue
        q = f'[out:json][timeout:240][maxsize:536870912]{f"[date:{chr(34)}{at}{chr(34)}]" if at else ""};({sel});out geom qt;'
        s, raw, d = ask(q); base = d.get('osm3s', {}).get('timestamp_osm_base')
        if at and base: raw = raw.replace(base.encode(), at.encode(), 1); base = at   # the head of the answer names the moment of asking: with the moment of the map in its place the file is the same, byte for byte
        open(p, 'wb').write(raw)
        meta['parts'].append({'part': part, 'query': q, 'server': s, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'osm_base': base, 'elements': len(d['elements'])})
        json.dump(meta, open(os.path.join(DL, 'osm_meta.json'), 'w'), indent=1); print(meta['parts'][-1], flush=True); time.sleep(60)


if __name__ == '__main__': main()
