#!/usr/bin/env python3
"""Downloads the references of the clear-sky model into refs/cache/ (not committed) and checks / prints their SHA-256.

  bruneton2017/  LICENSE, constants.h, demo.cc of the precomputed-atmospheric-scattering code (BSD-3-Clause): solar
                 irradiance, ozone cross-section, colour-matching functions -> tools/env/build_sky_spectral.mjs
  aeronet/       NASA_Ames daily averages, Version 3 Level 2.0 -> monthly medians of js/env/atmo/clear_day.js
                 (python3 tools/env/fetch_sky_refs.py --months prints them from the cached file)
The surface reflectance of js/env/atmo/ibl_probe.js has its own script: tools/env/measure_albedo.py.
"""
import csv, hashlib, math, pathlib, statistics, sys, urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2] / 'refs' / 'cache'
GH = 'https://raw.githubusercontent.com/ebruneton/precomputed_atmospheric_scattering/master/'
FILES = [   # (path below refs/cache, URL, SHA-256 or None for a query whose result grows)
    ('bruneton2017/LICENSE', GH + 'LICENSE', '530cf0bc2bf96a7e41400683ce6cfb3301ba8cf0166f6528b2f5caf87fa7df38'),
    ('bruneton2017/constants.h', GH + 'atmosphere/constants.h', '0c01133e995ae9c232a486445e99543a01b036e17f665524edc7da98ffbb6ffc'),
    ('bruneton2017/demo.cc', GH + 'atmosphere/demo/demo.cc', '7e3659cdd8c23feca988b49801029e36e201ff0701e693fee2069b441ffa40d2'),
    ('aeronet/nasa_ames_aod20_daily.csv', 'https://aeronet.gsfc.nasa.gov/cgi-bin/print_web_data_v3?site=NASA_Ames&year=2000&month=1&day=1&year2=2026&month2=11&day2=30&AOD20=1&AVG=20&if_no_html=1', None),
]


def fetch():
    bad = 0
    for rel, url, want in FILES:
        p = ROOT / rel; p.parent.mkdir(parents=True, exist_ok=True)
        if not p.exists():
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (data fetch script)'}), timeout=300) as r: p.write_bytes(r.read())
        h = hashlib.sha256(p.read_bytes()).hexdigest(); ok = want is None or h == want; bad += not ok
        print(('ok  ' if ok else 'BAD ') + rel, h)
    return bad


def months(f=ROOT / 'aeronet/nasa_ames_aod20_daily.csv'):
    rows = f.read_text().splitlines(); k = next(i for i, l in enumerate(rows) if l.startswith('AERONET_Site,')); M = {}; A = []; days = []
    for r in csv.DictReader(rows[k:]):
        a, e = float(r['AOD_500nm']), float(r['440-870_Angstrom_Exponent'])
        if a <= -900 or e <= -900: continue
        d, m, y = r['Date(dd:mm:yyyy)'].split(':'); M.setdefault(int(m), []).append(a * (550 / 500) ** -e); A.append(e); days.append(f'{y}-{m}-{d}')
    allv = [v for q in M.values() for v in q]
    print(len(allv), 'days', min(days), '-', max(days), 'median AOD550', round(statistics.median(allv), 4), 'Angstrom', round(statistics.median(A), 2))
    print('AOD550_MONTH', [round(statistics.median(M[m]), 4) for m in range(1, 13)])


if __name__ == '__main__':
    if '--months' in sys.argv: months()
    else: sys.exit(fetch())
