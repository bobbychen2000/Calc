#!/usr/bin/env python3
"""Full-rate ADS-B traces around SFO for a past window, from adsb.lol's public daily history (ODbL 1.0).

Why: the relay's own adsb.lol recording of 8 Nov 2026 was polled in bursts (about 12 s of polls, then a 48 s pause while the
API rate-limited it), and one pause (20:16:12.5Z-21:17:00Z, T 1813.8-1861.8 of the film clock) covers UAL857's whole take-off
roll, rotation and lift-off. adsb.lol publishes every day's readsb traces as release files of
https://github.com/adsblol/globe_history_2026 (README: "This database is made available under the Open Database License";
"All files are downloadable from the releases tab"). One trace holds every position kept by the server (about one per 1-4 s).

The two parts of the day's tar are read as one stream; nothing is stored but the points inside the window, the radius and the
ceiling (the same trim as refs/cache/rec_pack: 25 nm, 18,000 ft or on the ground).

Trace format (readsb README-json.md, 'Trace JSONs'): {icao, r, t, desc, dbFlags, timestamp, trace: [[dt, lat, lon, alt_baro |
'ground' | null, gs, track | true heading on ground, flags, vertical rate, aircraft object | null, source, alt_geom,
geom_rate, ias, roll], ...]}.

usage: python3 tools/trailer/takeoff/fetch_globe_history.py --from 2026-11-08T20:30:00Z --until 2026-11-08T21:32:00Z \\
           --out tools/trailer/takeoff/pack/globe_20261108.json.xz        (about 3.5 GB of transfer, 5-15 min)
"""
import argparse, datetime as dt, gzip, hashlib, io, json, lzma, math, sys, tarfile, urllib.request

ARP = (37.6188056, -122.3754167)   # KSFO ARP (js/geo.js)
BASE = 'https://github.com/adsblol/globe_history_{y}/releases/download/v{d}-planes-readsb-{kind}-0/v{d}-planes-readsb-{kind}-0.tar.{part}'


class Parts(io.RawIOBase):
    """The release parts as one readable stream, with byte count and SHA-256 per part."""
    def __init__(self, urls): self.urls = list(urls); self.cur = None; self.info = []; self.next()
    def next(self):
        if self.cur is not None: self.info[-1]['sha256'] = self.h.hexdigest(); self.cur = None
        if not self.urls: return False
        u = self.urls.pop(0); self.cur = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'sfo-live-3d-tools/1.0'}), timeout=120)
        self.h = hashlib.sha256(); self.info.append({'url': u, 'bytes': 0, 'length': int(self.cur.headers.get('Content-Length') or 0)}); return True
    def readable(self): return True
    def readinto(self, b):
        while self.cur is not None:
            d = self.cur.read(len(b))
            if d: b[:len(d)] = d; self.h.update(d); self.info[-1]['bytes'] += len(d); return len(d)
            i = self.info[-1]
            if i['length'] and i['bytes'] != i['length']: raise IOError(f"short read of {i['url']}: {i['bytes']} of {i['length']}")
            if not self.next(): break
        return 0


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--from', dest='t0', required=True); ap.add_argument('--until', dest='t1', required=True)
    ap.add_argument('--kind', default='prod', help='prod | staging (the server replica)'); ap.add_argument('--nm', type=float, default=25.0); ap.add_argument('--ft', type=float, default=18000)
    ap.add_argument('--out', required=True); a = ap.parse_args()
    pt = lambda s: dt.datetime.fromisoformat(s.replace('Z', '+00:00')); t0, t1 = pt(a.t0), pt(a.t1); d = t0.strftime('%Y.%m.%d'); a0, a1 = t0.timestamp(), t1.timestamp()
    P = Parts([BASE.format(y=t0.year, d=d, kind=a.kind, part=p) for p in ('aa', 'ab')])
    out = []; n = 0; kx = math.cos(math.radians(ARP[0])) * 60
    with tarfile.open(fileobj=io.BufferedReader(P, 1 << 20), mode='r|') as tar:
        for m in tar:
            if not m.isfile() or 'trace_full_' not in m.name: continue
            raw = tar.extractfile(m).read(); n += 1
            if n % 5000 == 0: print(n, 'traces read,', len(out), 'kept,', sum(i['bytes'] for i in P.info) // 1000000, 'MB', file=sys.stderr, flush=True)
            try: j = json.loads(gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw)
            except Exception as e: print('bad trace', m.name, e, file=sys.stderr); continue
            b = j.get('timestamp') or 0; keep = []; last = None
            for r in j.get('trace', []):
                t = b + r[0]
                if r[8]: last = r[8]
                if t < a0 or t > a1: continue
                if r[1] is None or math.hypot((r[1] - ARP[0]) * 60, (r[2] - ARP[1]) * kx) > a.nm: continue
                if isinstance(r[3], (int, float)) and r[3] > a.ft: continue
                q = [round(t, 3)] + r[1:]
                if not keep and not q[8] and last: q[8] = last    # identity fields the aircraft last sent before the window
                keep.append(q)
            if keep: out.append({k: j[k] for k in ('icao', 'r', 't', 'desc', 'dbFlags', 'noRegData') if k in j} | {'trace': keep})
    while P.cur is not None and P.read(1 << 20): pass
    out.sort(key=lambda x: x['icao'])
    doc = {'about': 'ADS-B traces within %g nm of KSFO, at most %g ft or on the ground' % (a.nm, a.ft), 'window': [a.t0, a.t1], 'licence': 'ODbL 1.0 (ADSB.lol, https://adsb.lol)',
           'source': P.info, 'fetched': dt.date.today().isoformat(), 'aircraft': out}
    with lzma.open(a.out, 'wt', preset=9 | lzma.PRESET_EXTREME) as f: json.dump(doc, f, separators=(',', ':'))
    print(len(out), 'aircraft,', sum(len(x['trace']) for x in out), 'points;', json.dumps(P.info))


if __name__ == '__main__': main()
