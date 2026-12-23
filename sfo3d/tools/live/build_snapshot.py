#!/usr/bin/env python3
"""data/snapshot.js (the snapshot-mode app's recorded traffic) from adsb.lol records only.

adsb.fi's terms forbid licensing its data ("You may not license, sell, rent, or lease any part of the data or the service",
docs/research/realtime_feeds.md s.3.2), so nothing from adsb.fi goes into a published file; adsb.lol: "all data ADSB.lol makes
public is ODbL" (s.3.1). Two sources:

--globe FILE   (data/snapshot.js, 23 Dec 2026) traces of adsb.lol's public daily archive (ODbL 1.0), cut out by
               tools/trailer/takeoff/fetch_globe_history.py. Every aircraft stands at its last report at or before --at; none
               is interpolated. Kept: airliners (by type) with an airline callsign, or without one on the ground, whose last
               report is at most 60 s old (300 s for one that reports again from the same spot after --at); no vehicles, no private aircraft, none flagged military, PIA or LADD. The METARs are kept from the present data/snapshot.js (same moment).
without        one adsb.lol response of the own recording (refs/cache/rec/adsblol_*.jsonl.gz), METARs of that time from the
               relay's replay cache (aviationweather.gov, NOAA / NWS, U.S. Government work); a candidate for another moment.

usage: python3 tools/trailer/takeoff/fetch_globe_history.py --from 2026-09-23T17:30:00Z --until 2026-09-23T18:10:00Z --out G.json.xz
       python3 tools/live/build_snapshot.py --at 2026-09-23T17:51:25Z --globe G.json.xz --out data/snapshot.js
       python3 tools/live/build_snapshot.py --at 2026-11-04T19:30:00Z [--radius-km 60] [--out out/live/snapshot_adsblol.js]
"""
import argparse, datetime as dt, glob, gzip, json, lzma, math, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
ARP = (37.618806, -122.375417)   # KSFO aerodrome reference point (FAA NASR; js/geo.js)
KEEP = ('hex', 'flight', 't', 'r', 'lat', 'lon', 'alt_baro', 'alt_geom', 'gs', 'track', 'true_heading', 'baro_rate', 'category', 'squawk', 'seen', 'seen_pos')


def ts(s): return dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()


def lines(p):
    try:
        with gzip.open(p, 'rt') as fh:
            for l in fh:
                try: yield json.loads(l)
                except ValueError: return   # the hour file being written: stop at its end
    except EOFError:
        return


AIRLINER = re.compile(r'(A2[0-2]|A3[0-9]|B7[0-9]|B[0-9]{2}M|B3[89]M|BCS|E1[79]|E75|E29|CRJ|MD1)')   # ICAO type designators


def from_globe(o):
    """-> (records, epoch ms) from archive traces, each [t, lat, lon, alt|'ground', gs, track, flags, rate, aircraft, source, ...]"""
    T = ts(o.at); G = json.load(lzma.open(o.globe, 'rt')); out = []; left = {}
    def skip(why): left[why] = left.get(why, 0) + 1
    for a in G['aircraft']:
        past = [q for q in a['trace'] if q[0] <= T]
        if not past: skip('no report yet'); continue
        q = past[-1]; ident = next((r[8] for r in reversed(past) if r[8]), None) or {}
        cs = (ident.get('flight') or '').strip(); ty = a.get('t'); gnd = q[3] == 'ground'; age = T - q[0]
        if a.get('dbFlags', 0) & (1 | 4 | 8): skip('military, PIA or LADD'); continue
        big = AIRLINER.match(ty) if ty else ident.get('category') in ('A3', 'A4', 'A5')          # type unknown: by its emitter category
        if not big or not (gnd and not cs or re.match(r'[A-Z]{3}\d', cs)): skip('no airliner'); continue
        nxt = next((r for r in a['trace'] if r[0] > T), None)           # the archive thins the reports of a standing airplane:
        stood = gnd and nxt and nxt[3] == 'ground' and math.hypot((nxt[1] - q[1]) * 111200, (nxt[2] - q[2]) * 88100) < 15   # same spot before and after --at
        if age > 60 and not (stood and age <= 300): skip('report too old'); continue
        if math.hypot((q[1] - ARP[0]) * 111.2, (q[2] - ARP[1]) * 111.2 * math.cos(math.radians(ARP[0]))) > o.radius_km: skip('too far'); continue
        r = {'hex': a['icao'], 'flight': cs or None, 't': ty, 'r': a.get('r'), 'lat': q[1], 'lon': q[2], 'alt_baro': q[3], 'gs': q[4],
             ('true_heading' if gnd else 'track'): q[5], 'baro_rate': None if gnd else q[7], 'seen': round(age, 1), 'seen_pos': round(age, 1), '_prov': 'adsb.lol'}
        out.append({k: v for k, v in r.items() if v is not None})
    out.sort(key=lambda r: r['hex'])
    print('left out:', left)
    return out, int(T * 1000)


def write(o, out, now_ms, raw, tool):
    when = dt.datetime.fromtimestamp(now_ms / 1000, dt.timezone.utc)
    snap = {'now': now_ms, 'ac': out, '_source': 'recorded snapshot (adsb.lol only)', '_licence': 'ODbL 1.0',
            '_attribution': 'Contains information from ADSB.lol (https://adsb.lol), made available under the ODbL'}
    head = (f'// Recorded ADS-B snapshot around SFO, {when:%d %b %Y %H:%M:%S} UTC, adsb.lol records only; every record carries _prov.\n'
            f'// Contains information from ADSB.lol (https://adsb.lol), made available under the ODbL 1.0. Generated: {tool}\n'
            f'// KSFO METARs of that time: aviationweather.gov (NOAA / NWS, U.S. Government work). Do not edit by hand.\n')
    os.makedirs(os.path.dirname(os.path.abspath(o.out)), exist_ok=True)
    with open(o.out, 'w') as fh:
        fh.write(head + 'export const SNAPSHOT = ' + json.dumps(snap, separators=(',', ':')) + ';\n'
                 + 'export const SNAPSHOT_METAR = ' + json.dumps(raw) + ';\n')
    print(f'{o.out}: {len(out)} aircraft within {o.radius_km:g} km at {when:%Y-%m-%d %H:%M:%S}Z, {len(raw.splitlines())} METARs, {os.path.getsize(o.out)} B')


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--at', required=True); ap.add_argument('--radius-km', type=float, default=60.0)
    ap.add_argument('--out', default=os.path.join(ROOT, 'out', 'live', 'snapshot_adsblol.js'))
    ap.add_argument('--globe'); o = ap.parse_args()
    if o.globe:
        old = open(os.path.join(ROOT, 'data', 'snapshot.js')).read()
        if abs(int(re.search(r'"now":(\d+)', old)[1]) / 1000 - ts(o.at)) > 60: sys.exit('the METARs of data/snapshot.js belong to another moment')
        out, now_ms = from_globe(o)
        return write(o, out, now_ms, json.loads(re.search(r'SNAPSHOT_METAR = (".*?");\s*$', old, re.S)[1]), 'tools/live/build_snapshot.py --globe (adsb.lol daily archive)')
    T = ts(o.at); hour = dt.datetime.utcfromtimestamp(T).strftime('%Y%m%d_%H')
    best = None
    for r in lines(os.path.join(ROOT, 'refs', 'cache', 'rec', f'adsblol_{hour}.jsonl.gz')):
        t = r.get('tr') or r.get('t')
        if r.get('p') != 'adsblol' or not isinstance(r.get('d'), dict) or not r['d'].get('ac'): continue
        if t <= T: best = r
        else: break
    if not best: sys.exit(f'no adsb.lol response at or before {o.at} in refs/cache/rec/adsblol_{hour}.jsonl.gz')
    d = best['d']; now_ms = int(round((d.get('now') if d.get('now', 0) > 1e11 else (d.get('now') or best['t']) * 1000)))
    out = []
    for a in d['ac']:
        lat, lon = a.get('lat'), a.get('lon')
        if lat is None or lon is None: continue
        dk = math.hypot((lat - ARP[0]) * 111.2, (lon - ARP[1]) * 111.2 * math.cos(math.radians(ARP[0])))
        if dk > o.radius_km: continue
        rec = {k: (a[k].strip() if isinstance(a[k], str) and k == 'flight' else a[k]) for k in KEEP if k in a and a[k] is not None}
        rec['_prov'] = 'adsb.lol'; out.append(rec)
    out.sort(key=lambda a: a.get('hex', ''))
    # KSFO METARs observed at or before T (the newest three), from the relay's replay cache
    mets = {}
    for p in glob.glob(os.path.join(ROOT, 'refs', 'cache', 'replay', 'wx', 'metar_ksfo_*.json')):
        for m in json.load(open(p)):
            if m.get('obsTime') and m['obsTime'] <= T and m.get('rawOb'): mets[m['obsTime']] = m['rawOb']
    raw = '\n'.join(mets[k] for k in sorted(mets, reverse=True)[:3])
    write(o, out, now_ms, raw, f'tools/live/build_snapshot.py --at {o.at}')


if __name__ == '__main__':
    main()
