#!/usr/bin/env python3
"""Fetch the two inputs of the film's replay pack that are not in the ADS-B recording, and extract what the pack needs.

  pack/metar_ksfo_20261108.json   KSFO surface observations 18:55Z-20:55Z of 8 Nov 2026, as the app's METAR records
                                  [{obsTime, receiptTime, rawOb}] (newest first)
  pack/routes_20261108.json       origin / destination of every callsign in the window

Sources (both re-fetchable; the raw files go to refs/cache/film/, which is not committed):
  * NOAA NCEI, ASOS five-minute data, KSFO, November 2026 (US Government work, public domain):
    https://www.ncei.noaa.gov/data/automated-surface-observing-system-five-minute/access/2026/11/asos-5min-KSFO-202611.dat
    The file holds one observation every 5 minutes in METAR code. The hh:55Z observation stands in for the routine METAR
    of hh:56Z. Groups that only exist in the five-minute format (pressure altitude, humidity, density altitude, magnetic
    wind) are dropped. Cross-check: the METAR recorded on the day from aviationweather.gov,
    'KSFO 082056Z 06003KT 10SM FEW008 BKN200 18/13 A3010' (tools/trailer/track/make_shots3.py), differs from the 082055Z
    observation only by 1 kt of wind. (The Iowa Environmental Mesonet archive holds the METAR text itself; the host reset
    every connection on 21 Dec 2026.)
  * Virtual Radar Server standing data (CC0 1.0) through the mirror the relay uses, https://vrs-standing-data.adsb.lol/
    (routes.csv.gz, airports.csv.gz), looked up with sfo_live_server.py Routes('mirror'). The route table is the one of the
    fetch date, not of 8 November: a callsign re-used for another route since then shows the later route. UAL857 is
    SFO-PVG and UAL900 LHR-SFO in the table of 21 Dec 2026, as on the day.

usage: python3 tools/trailer/takeoff/fetch_inputs.py --from 2026-11-08T20:38:00Z --until 2026-11-08T21:26:00Z
"""
import argparse, datetime as dt, hashlib, json, lzma, os, re, sys, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, ROOT)
UA = {'User-Agent': 'sfo-live-3d-tools/1.0'}
ASOS5 = 'https://www.ncei.noaa.gov/data/automated-surface-observing-system-five-minute/access/{y}/{m:02d}/asos-5min-KSFO-{y}{m:02d}.dat'
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()


def parse_t(s): return dt.datetime.fromisoformat(s.replace('Z', '+00:00'))


def asos5(raw, t0, t1):
    """hh:55 observations from 2 h before t0 to t1 -> METAR records, newest first."""
    out = []
    for line in open(raw, encoding='ascii', errors='replace'):
        m = re.search(r'5-MIN (KSFO (\d\d)(\d\d)(\d\d)Z .*?A\d{4}) .*?(RMK .*)$', line.rstrip())
        if not m or m.group(4) != '55': continue
        t = dt.datetime(t0.year, t0.month, int(m.group(2)), int(m.group(3)), 55, tzinfo=dt.timezone.utc)
        if not (t0 - dt.timedelta(hours=2) <= t <= t1): continue   # (nothing a live client could not have had)
        rmk = m.group(5).replace(' $', '')
        out.append({'icaoId': 'KSFO', 'obsTime': int(t.timestamp()), 'receiptTime': t.strftime('%Y-%m-%dT%H:%M:%SZ'),
                    'metarType': 'METAR', 'rawOb': f'METAR {m.group(1)} {rmk}', 'src': 'ASOS five-minute observation'})
    return sorted(out, key=lambda r: -r['obsTime'])


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--from', dest='t0', required=True); ap.add_argument('--until', dest='t1', required=True)
    ap.add_argument('--rec-pack', default=os.path.join(ROOT, 'refs/cache/rec_pack')); ap.add_argument('--out', default=os.path.join(HERE, 'pack'))
    a = ap.parse_args(); t0, t1 = parse_t(a.t0), parse_t(a.t1); day = t0.strftime('%Y%m%d')
    cache = os.path.join(ROOT, 'refs/cache/film'); os.makedirs(cache, exist_ok=True); os.makedirs(a.out, exist_ok=True)
    url = ASOS5.format(y=t0.year, m=t0.month); raw = os.path.join(cache, os.path.basename(url))
    if not os.path.exists(raw):
        open(raw, 'wb').write(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read())
    M = asos5(raw, t0, t1)
    json.dump({'source': url, 'licence': 'NOAA NCEI ASOS five-minute data: U.S. Government work, public domain', 'sha256_raw': sha(raw),
               'fetched': dt.date.today().isoformat(), 'metar': M}, open(os.path.join(a.out, f'metar_ksfo_{day}.json'), 'w'), indent=1)
    print(len(M), 'observations', [m['rawOb'][6:40] for m in M])
    planes = {}
    h = t0.replace(minute=0, second=0)
    while h < t1:
        for line in lzma.open(os.path.join(a.rec_pack, h.strftime('adsblol_%Y%m%d_%H.jsonl.xz')), 'rt'):
            r = json.loads(line)
            if not (t0.timestamp() <= r['t'] <= t1.timestamp()): continue
            for x in (r.get('d') or {}).get('ac', []):
                cs = (x.get('flight') or '').strip()
                if cs and x.get('lat') is not None: planes[cs] = {'callsign': cs, 'lat': x['lat'], 'lng': x['lon']}
        h += dt.timedelta(hours=1)
    import sfo_live_server as S
    R = S.Routes('mirror', cache_dir=os.path.join(cache, 'routes')); L = sorted(planes.values(), key=lambda p: p['callsign']); out = []
    for i in range(0, len(L), 100): out += R.lookup(L[i:i + 100])[0]
    known = [r for r in out if r.get('_airport_codes_iata') not in (None, 'unknown')]
    json.dump({'source': [S.Routes.MIRROR + f for f in ('routes.csv.gz', 'airports.csv.gz')], 'licence': 'Virtual Radar Server standing data, CC0 1.0',
               'sha256_raw': {f: sha(os.path.join(cache, 'routes', 'vrs_' + f)) for f in ('routes.csv.gz', 'airports.csv.gz')},
               'fetched': dt.date.today().isoformat(), 'callsigns': len(L), 'routes': out}, open(os.path.join(a.out, f'routes_{day}.json'), 'w'), separators=(',', ':'))
    print(len(L), 'callsigns,', len(known), 'with a route;', {r['callsign']: r['_airport_codes_iata'] for r in known if r['callsign'] in ('UAL857', 'UAL900')})


if __name__ == '__main__': main()
