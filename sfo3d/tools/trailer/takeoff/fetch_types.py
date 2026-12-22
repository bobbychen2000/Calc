#!/usr/bin/env python3
"""Aircraft types that adsb.lol's history does not carry (pack/types_<day>.json).

adsb.lol's database did not know aircraft registered shortly before the day of the recording: 737 MAX 9, A321neo and 787-9
delivered in 2026, among them N71112 of UAL900. Without a type the app draws a marker and no aircraft. This looks up exactly those
addresses (N-numbered, no type in the --globe files) in the current tar1090-db and writes one line each; airport vehicles and
aircraft the database does not know either stay without a type.

Usage: python3 tools/trailer/takeoff/fetch_types.py --globe tools/trailer/takeoff/pack/globe_20261108.json.xz \\
         refs/cache/film/globe_20261108_1230_2040.json.xz --out tools/trailer/takeoff/pack/types_20261108.json
"""
import argparse, csv, datetime as dt, gzip, hashlib, io, json, lzma, os, urllib.request
URL = 'https://raw.githubusercontent.com/wiedehopf/tar1090-db/csv/aircraft.csv.gz'
NAME = {'B39M': 'BOEING 737 MAX 9', 'B789': 'BOEING 787-9 Dreamliner', 'A21N': 'AIRBUS A-321neo'}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--globe', nargs='+', required=True); ap.add_argument('--cache', default='refs/cache/film/acdb/tar1090_aircraft.csv.gz'); ap.add_argument('--out', required=True); a = ap.parse_args()
    want = {}
    for g in a.globe:
        for x in json.load(lzma.open(g))['aircraft']:
            if not x.get('t') and x.get('r'): want[x['icao']] = x['r']
    if not os.path.exists(a.cache):
        os.makedirs(os.path.dirname(a.cache), exist_ok=True); q = urllib.request.Request(URL, headers={'User-Agent': 'Mozilla/5.0 (compatible; data-fetch/1.0)'}); open(a.cache, 'wb').write(urllib.request.urlopen(q, timeout=300).read())
    raw = open(a.cache, 'rb').read(); out = {}
    for r in csv.reader(io.TextIOWrapper(gzip.GzipFile(fileobj=io.BytesIO(raw)), encoding='utf-8', errors='replace'), delimiter=';'):
        h = r[0].lower()
        if h in want and len(r) > 4 and r[2]:
            if r[1] != want[h]: print('registration differs, skipped:', h, want[h], r[1]); continue
            out[h] = {k: v for k, v in (('r', r[1]), ('t', r[2]), ('desc', r[4] or NAME.get(r[2]))) if v}
    json.dump({'about': __doc__.split('\n\n')[1], 'source': URL, 'source_sha256': hashlib.sha256(raw).hexdigest(), 'looked_up': dt.date.today().isoformat(), 'unknown': {h: r for h, r in sorted(want.items()) if h not in out}, 'types': dict(sorted(out.items()))}, open(a.out, 'w'), indent=1)
    print(len(want), 'without a type,', len(out), 'found:', ', '.join(f"{v['r']} {v['t']}" for v in out.values()))


if __name__ == '__main__': main()
