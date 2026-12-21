#!/usr/bin/env python3
"""Pack a recent window of real SFO traffic for the phone artifact's in-page replay (owner request, 8 Nov 2026: "an
artifact with the backend being your host's running server").

Why a replay and not a live link: the claude.ai artifact CSP blocks every fetch outside the artifact (measured in close-out
round 3, integration-4), so a published page cannot reach the relay. Instead this packs what the relay itself recorded
(sfo_live_server.py --record refs/cache/rec) and the page replays it at real speed through the app's own relay code path
(tools/build3/replay_shim.js fakes /api/ping, /api/stream, /api/adsb, /api/metar and /api/routeset).

Steps:
  1. tools/live/build_stream.py: the recordings -> the exact SSE event sequence the relay would have sent (same Hub merge).
  2. Keep only the aircraft fields js/live/feed.js normalizeAircraft() reads (smaller file, same app behaviour).
  3. METARs (aviationweather.gov, US Government work) and routes (adsb.lol routeset, ODbL; VRS standing data, CC0) for the
     window's callsigns, asked from the running relay at pack time.
  4. Write <out>/replay.json.gz: {v: 2, from, until, events: [{T, p}], metar: [...], routes: [...], attribution}.
     v2 stores the aircraft list of each event as field deltas (lossless; replay_shim.js rebuilds the full records):
     p.d = [[hex, {fields that changed since this hex's previous record}, [fields removed]?], ...] in the event's
     aircraft order. Midday traffic (157 aircraft per event, 8 Nov 2026 20:38-21:18Z) packed 109 MB of JSON / 16.4 MB
     gzipped as full snapshots; as deltas 24.9 MB / 4.5 MB, which a phone parses without a memory spike.
     No SFO gate plan: flysfo.com data has no licence to embed (docs/research/gate_truth.md, 'Snapshot / artifact mode').

Fixed-window mode (the take-off and arrival films, tools/trailer/takeoff): --from / --until name a past window; the ADS-B
comes from the committed trimmed adsb.lol hours (--rec-pack, default refs/cache/rec_pack), the METARs and routes from files
instead of the relay (--metar, --routes; tools/trailer/takeoff/fetch_inputs.py writes them). The output is byte-identical
for the same inputs (no pack time, gzip mtime 0), and <out>.provenance.json records the inputs' SHA-256 and licences.
--globe adds adsb.lol's own daily history of the same day (tools/trailer/takeoff/fetch_globe_history.py): the committed
hours were polled in bursts (about 12 s of responses, then 48 s without), which left UAL857 without a single position from
38 kt to 300 ft; the history holds ~1 position per second there. merge_globe() below says how the two are joined.

Usage: python3 tools/build3/replay_pack.py --minutes 35 [--end-ago 1] [--relay http://localhost:8000] --out DIR
       python3 tools/build3/replay_pack.py --from 2026-11-08T20:38:00Z --until 2026-11-08T21:26:00Z \
           --metar tools/trailer/takeoff/pack/metar_ksfo_20261108.json --routes tools/trailer/takeoff/pack/routes_20261108.json \
           --globe tools/trailer/takeoff/pack/globe_20261108.json.xz --types tools/trailer/takeoff/pack/types_20261108.json \
           --out tools/trailer/takeoff/pack/replay_20261108_2038_2126.json.gz
"""
import argparse, bisect, datetime as dt, gzip, hashlib, json, lzma, math, os, shutil, subprocess, sys, tempfile, time, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
# fields of a readsb jv2 aircraft record that js/live/feed.js normalizeAircraft() reads (keep in step with it)
KEEP = ('hex', 'flight', 'r', 't', 'desc', 'ownOp', 'year', 'type', 'lat', 'lon', 'lastPosition', 'alt_baro', 'ground',
        'alt_geom', 'gs', 'track', 'true_heading', 'mag_heading', 'track_rate', 'roll', 'baro_rate', 'geom_rate', 'squawk',
        'category', 'emergency', 'nav_altitude_mcp', 'nav_qnh', '_pt', 'seen_pos', 'seen', '_veh', '_src', '_prov', 'mlat',
        '_dbalt', '_faa')


def iso(t): return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(t))


def pack_events(raw):
    """stream_raw.jsonl.gz (build_stream.py) -> (events with the aircraft as field deltas, last position per callsign)."""
    ev = []; state = {}; last = {}   # last: each callsign's latest position, for the routeset request
    for line in gzip.open(raw, 'rt'):
        e = json.loads(line); p = e['p']; rows = []
        for x in p.get('ac', []):
            r = {k: x[k] for k in KEEP if k in x}; h = r.get('hex')
            if h is None: continue
            o = state.get(h, {}); miss = object()
            ch = {k: v for k, v in r.items() if k != 'hex' and o.get(k, miss) != v}
            rm = [k for k in o if k not in r]
            rows.append([h, ch, rm] if rm else [h, ch]); state[h] = r
            cs = (r.get('flight') or '').strip()
            if cs and r.get('lat') is not None: last[cs] = {'callsign': cs, 'lat': r['lat'], 'lng': r['lon']}
        q = {k: p[k] for k in ('now', 'dataNow', 'seq', '_source') if k in p}; q['d'] = rows
        ev.append({'T': round(e['T'], 3), 'p': q})
    return ev, last


def build_stream(t0, t1, rec, raw):
    subprocess.run([sys.executable, os.path.join(ROOT, 'tools/live/build_stream.py'), '--from', t0, '--until', t1,
                    '--rec', rec, '--gates-every', '0', '--out', raw], check=True)


def write_pack(pack, out, mtime=None):
    with open(out, 'wb') as fh, gzip.GzipFile(filename='', mode='wb', compresslevel=9, fileobj=fh, mtime=mtime) as f:
        f.write(json.dumps(pack, separators=(',', ':')).encode())


def sha(p): return hashlib.sha256(open(p, 'rb').read()).hexdigest()


HOLD_GAP_S, HOLD_M = 100.0, 3.0   # merge_globe(): a history gap this long, with both ends within this distance, is a standing aircraft
LIST_S = 60.0                     # an aircraft stays in the response this long after its last position (readsb's own limit)


def merge_globe(hours, globe, t0, t1, out, step=1, types=None):
    """One adsb.lol response per `step` seconds, written in the recorder's format (adsblol_<day>_<hour>.jsonl.gz in `out`), from the
    recorded responses and adsb.lol's daily history of the same receivers. Every position is an observed one: for each aircraft the
    positions of both sources are put in time order (position time = response time - seen_pos), and a response at time T
    carries the newest one at or before T with its real age. The other fields (callsign, squawk, category, NIC, ...) come
    from the newest recorded response or history detail record at or before T. The only repeats: the history does not write
    a new point while nothing changes, so inside a gap of at most HOLD_GAP_S whose two ends lie within HOLD_M (a standing
    aircraft) the first end is repeated every 5 s; `stats.holds` counts them."""
    G = json.load(lzma.open(globe)); st = {'responses': 0, 'recorded_positions': 0, 'history_positions': 0, 'duplicates': 0, 'holds': 0}
    meta, pos, polls = {}, {}, []            # hex -> [(t, record)], hex -> [(t, fields)], recorded response times
    PV = ('lat', 'lon', 'alt_baro', 'gs', 'track', 'true_heading', 'mag_heading', 'track_rate', 'roll', 'baro_rate', 'alt_geom', 'geom_rate', 'type')
    for p in hours:
        for line in lzma.open(p, 'rt'):
            r = json.loads(line); d = r.get('d')
            if not isinstance(d, dict) or not t0 - 120 <= r['t'] <= t1: continue
            polls.append(r['t'])
            for x in d.get('ac', []):
                h = x.get('hex'); meta.setdefault(h, []).append((r['t'], x))
                if x.get('lat') is not None: pos.setdefault(h, []).append((round(r['t'] - (x.get('seen_pos') or 0), 3), 0, {k: x[k] for k in PV if k in x}))
    base = {}
    for a in G['aircraft']:
        h = a['icao']; base[h] = {k: v for k, v in (('hex', h), ('r', a.get('r')), ('t', a.get('t')), ('desc', a.get('desc'))) if v}
        if types and h in types and not a.get('t'): base[h] = {**base[h], **types[h]}      # (aircraft adsb.lol's database did not know yet)
        for p in a['trace']:
            t, lat, lon, alt, gs, trk, fl, vr, ob, src, ag, gr, ias, roll = (p + [None] * 14)[:14]
            g = alt == 'ground'; f = {'lat': lat, 'lon': lon, 'alt_baro': alt, 'gs': gs, 'true_heading' if g else 'track': trk, 'type': src}
            if not g: f.update({'geom_rate' if (fl or 0) & 4 else 'baro_rate': vr, 'alt_geom': ag, 'geom_rate': gr, 'roll': roll})
            pos.setdefault(h, []).append((round(t, 3), 1, {k: v for k, v in f.items() if v is not None}))
            if ob: meta.setdefault(h, []).append((t, {k: v for k, v in ob.items() if k not in PV}))
    for h, L in pos.items():
        L.sort(key=lambda e: (e[0], e[1])); keep = []
        for e in L:                          # the same position message seen in both sources (or in two responses)
            if keep and e[0] - keep[-1][0] < 0.35 and e[2]['lat'] == keep[-1][2]['lat'] and e[2]['lon'] == keep[-1][2]['lon']:
                st['duplicates'] += 1; continue
            keep.append(e); st['history_positions' if e[1] else 'recorded_positions'] += 1
        fill = []
        for a, b in zip(keep, keep[1:]):
            d = math.hypot((a[2]['lat'] - b[2]['lat']) * 111120, (a[2]['lon'] - b[2]['lon']) * 88000)
            if a[2].get('alt_baro') == 'ground' == b[2].get('alt_baro') and 5 < b[0] - a[0] <= HOLD_GAP_S and d <= HOLD_M:
                t = a[0] + 5
                while t < b[0] - 1: fill.append((round(t, 3), 2, dict(a[2], gs=0.0))); st['holds'] += 1; t += 5
        pos[h] = sorted(keep + fill, key=lambda e: (e[0], e[1]))
    for h in meta:                           # (a detail record without them keeps the last callsign, squawk and category)
        meta[h].sort(key=lambda e: e[0]); c = {}
        for _, x in meta[h]:
            c.update({k: x[k] for k in ('flight', 'squawk', 'category') if x.get(k)}); x.update(c)
    PT = {h: [e[0] for e in L] for h, L in pos.items()}; MT = {h: [e[0] for e in L] for h, L in meta.items()}
    files = {}; order = sorted(pos)
    T = math.ceil(t0)
    while T <= t1:
        ac = []
        for h in order:
            i = bisect.bisect_right(PT[h], T) - 1
            if i < 0 or T - PT[h][i] > LIST_S: continue
            rec = dict(base.get(h, {'hex': h})); m = meta.get(h)
            if m:
                j = bisect.bisect_right(MT[h], T) - 1
                for _, x in m[max(0, min(j, len(m) - 1)):max(0, j) + 1]: rec.update({k: v for k, v in x.items() if k not in PV})
            tp, _, f = pos[h][i]; rec.update(f); rec['seen_pos'] = round(T - tp, 3); rec['seen'] = min(rec.get('seen', 0.0), rec['seen_pos'])
            for k in ('dst', 'dir', 'messages', 'rssi', 'mlat', 'tisb'): rec.pop(k, None)
            ac.append(rec)
        k = time.strftime('adsblol_%Y%m%d_%H.jsonl.gz', time.gmtime(T))
        if k not in files: files[k] = gzip.open(os.path.join(out, k), 'wt')
        files[k].write(json.dumps({'t': float(T), 'tr': T + 0.05, 'p': 'adsblol', 'code': 200, 'd': {'ac': ac, 'now': T * 1000, 'total': len(ac)}}, separators=(',', ':')) + '\n')
        st['responses'] += 1; T += step
    for f in files.values(): f.close()
    return st, G


def fixed_window(a):
    """--from / --until: a past window from the committed adsb.lol hours, METARs and routes from files."""
    pt = lambda s: dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()
    t0, t1 = pt(a.t0), pt(a.t1); os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    hours = []; h = t0 - t0 % 3600
    while h < t1: hours.append(os.path.join(a.rec_pack, time.strftime('adsblol_%Y%m%d_%H.jsonl.xz', time.gmtime(h)))); h += 3600
    with tempfile.TemporaryDirectory() as tmp:
        stats = G = None
        if a.globe: stats, G = merge_globe(hours, a.globe, t0, t1, tmp, types=json.load(open(a.types))['types'] if a.types else None)
        for p in [] if a.globe else hours:    # the recorder's gzip format, which build_stream.py / recio.py read
            with lzma.open(p) as i, gzip.open(os.path.join(tmp, os.path.basename(p)[:-3] + '.gz'), 'wb', 6) as o: shutil.copyfileobj(i, o)
        raw = os.path.join(tmp, 'stream_raw.jsonl.gz'); build_stream(a.t0, a.t1, tmp, raw)
        ev, last = pack_events(raw)
    if not ev: sys.exit('no events in the window')
    M = json.load(open(a.metar)); metar = [m for m in (M['metar'] if isinstance(M, dict) else M) if (m.get('obsTime') or 0) <= ev[-1]['T']]
    R = json.load(open(a.routes)); routes = [r for r in (R['routes'] if isinstance(R, dict) else R) if r.get('callsign') in last]
    att = {'adsb': 'Aircraft data: contains information from ADSB.lol (https://adsb.lol), which is made available here under the Open '
                   'Database License (ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/).',
           'routes': 'Routes: Virtual Radar Server standing data (https://github.com/vradarserver/standing-data, CC0 1.0).',
           'metar': 'Weather: NOAA NCEI ASOS observations of KSFO (public domain).'}
    # (packed = until: a fixed value, so the same inputs give the same bytes)
    write_pack({'v': 2, 'from': ev[0]['T'], 'until': ev[-1]['T'], 'events': ev, 'metar': metar, 'routes': routes, 'attribution': att, 'packed': ev[-1]['T']}, a.out, mtime=0)
    rel = lambda p: os.path.relpath(os.path.abspath(p), ROOT)
    prov = {'about': 'Inputs of ' + os.path.basename(a.out) + ' (tools/build3/replay_pack.py, fixed-window mode)', 'window': [a.t0, a.t1],
            'first_event': ev[0]['T'], 'last_event': ev[-1]['T'], 'events': len(ev), 'aircraft': len({r[0] for e in ev for r in e['p']['d']}),
            'output_sha256': sha(a.out), 'licence': 'ODbL 1.0 (database derived from ADSB.lol data)',
            'inputs': [{'file': rel(p), 'sha256': sha(p)} for p in hours + ([a.globe] if a.globe else []) + ([a.types] if a.types else []) + [a.metar, a.routes]], 'attribution': att,
            'note': 'adsb.lol only, trimmed to 25 nm / 18,000 ft of SFO; one provider response every ~5.5 s, positions time-stamped by the '
                    'provider (_pt). The packs of November 2026 also merged adsb.fi, whose terms do not allow redistribution.'}
    if a.globe:
        prov['merge'] = dict(stats, how='replay_pack.py merge_globe(): one response per second, each aircraft with its newest observed position and its real age; '
                             'holds = repeats of a standing aircraft inside history gaps of at most %g s and %g m' % (HOLD_GAP_S, HOLD_M))
        prov['history'] = {'source': G['source'], 'fetched': G.get('fetched'), 'licence': G['licence']}
        prov['note'] = prov['note'].replace('one provider response every ~5.5 s, ', '')
    json.dump(prov, open(a.out.replace('.json.gz', '') + '.provenance.json', 'w'), indent=1)
    print(f'{a.out}: {len(ev)} events {iso(ev[0]["T"])} - {iso(ev[-1]["T"])}, {len(metar)} METARs, {len(routes)} routes, {os.path.getsize(a.out) / 1e6:.2f} MB')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--minutes', type=float, default=35.0)
    ap.add_argument('--end-ago', type=float, default=1.0, help='minutes before now where the window ends')
    ap.add_argument('--relay', default='http://localhost:8000')
    ap.add_argument('--rec', default=os.path.join(ROOT, 'refs/cache/rec'))
    ap.add_argument('--from', dest='t0', help='fixed window: start (ISO 8601, Z); needs --until, --metar, --routes; --out is a file')
    ap.add_argument('--until', dest='t1'); ap.add_argument('--metar'); ap.add_argument('--routes')
    ap.add_argument('--globe', help="adsb.lol's daily history of the window (tools/trailer/takeoff/fetch_globe_history.py)"); ap.add_argument('--types', help='types of aircraft the ADS-B data has none for (tools/trailer/takeoff/fetch_types.py)')
    ap.add_argument('--rec-pack', default=os.path.join(ROOT, 'refs/cache/rec_pack'))
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    if a.t0:
        if not (a.t1 and a.metar and a.routes): ap.error('--from needs --until, --metar and --routes')
        return fixed_window(a)
    os.makedirs(a.out, exist_ok=True)
    t1 = time.time() - a.end_ago * 60; t0 = t1 - a.minutes * 60
    raw = os.path.join(a.out, 'stream_raw.jsonl.gz'); build_stream(iso(t0), iso(t1), a.rec, raw)
    ev, last = pack_events(raw)
    if not ev: sys.exit('no events in the window')
    metar = json.load(urllib.request.urlopen(a.relay + '/api/metar?ids=KSFO&format=json', timeout=20))
    metar = [m for m in metar if (m.get('obsTime') or 0) <= ev[-1]['T']] or metar
    routes = []; planes = list(last.values())
    for i in range(0, len(planes), 100):
        req = urllib.request.Request(a.relay + '/api/routeset', data=json.dumps({'planes': planes[i:i + 100]}).encode(),
                                     headers={'Content-Type': 'application/json'}, method='POST')
        try:
            txt = urllib.request.urlopen(req, timeout=30).read().decode().strip()
            if txt: routes += [r for r in json.loads(txt) if isinstance(r, dict) and r.get('callsign')]
        except Exception as e:  # routes are optional, as in the app
            print('routes:', e, file=sys.stderr)
    ping = json.load(urllib.request.urlopen(a.relay + '/api/ping', timeout=20))
    out = os.path.join(a.out, 'replay.json.gz')
    write_pack({'v': 2, 'from': ev[0]['T'], 'until': ev[-1]['T'], 'events': ev, 'metar': metar, 'routes': routes,
                'attribution': ping.get('attribution'), 'packed': time.time()}, out)
    os.remove(raw)
    print(f'{out}: {len(ev)} events {iso(ev[0]["T"])} - {iso(ev[-1]["T"])}, {len(metar)} METARs, {len(routes)} routes, '
          f'{os.path.getsize(out) / 1e6:.2f} MB')


if __name__ == '__main__':
    main()
