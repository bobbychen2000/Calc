#!/usr/bin/env python3
"""Aircraft already parked at SFO when the film's replay pack begins (pack/parked_<day>_<time>.json).

An aircraft at a stand switches its transponder off: UAL857's 777 (N2639U) arrived as UAL838 at 17:26Z, stopped at G13 and
was not heard again until its push-back at 20:49:59Z. The live app shows such an aircraft where it parked (js/live/traffic.js
saveParked / loadParked, at most 8 h); a pack that starts at 20:38Z cannot know it. This runs the app's own traffic engine in
Node over the hours before the pack (the recorded hours + adsb.lol's daily history, joined as in replay_pack.py) and writes
what the app itself would have stored at the pack's first second. Positions are observed; that the aircraft stayed there while
silent is the app's inference (confirmed for those heard again at the same stand).

Usage: python3 tools/trailer/takeoff/make_parked.py --from 2026-11-08T12:38:00Z --at 2026-11-08T20:38:00Z \\
         --globe refs/cache/film/globe_20261108_1230_2040.json.xz --types tools/trailer/takeoff/pack/types_20261108.json --out tools/trailer/takeoff/pack/parked_20261108_2038.json
       (CANVAS_MODULE = path of @napi-rs/canvas/index.js, as for tools/live/replay_engine.mjs)
"""
import argparse, datetime as dt, json, os, subprocess, sys, tempfile, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..')); sys.path.insert(0, os.path.join(ROOT, 'tools/build3'))
import replay_pack as R  # noqa: E402


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--from', dest='t0', required=True); ap.add_argument('--at', required=True); ap.add_argument('--globe', required=True); ap.add_argument('--types')
    ap.add_argument('--rec-pack', default=os.path.join(ROOT, 'refs/cache/rec_pack')); ap.add_argument('--step', type=int, default=3); ap.add_argument('--out', required=True); a = ap.parse_args()
    pt = lambda s: dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp(); t0, t1 = pt(a.t0), pt(a.at); hours = []; h = t0 - t0 % 3600
    while h < t1:
        p = os.path.join(a.rec_pack, time.strftime('adsblol_%Y%m%d_%H.jsonl.xz', time.gmtime(h))); h += 3600
        if os.path.exists(p): hours.append(p)
    with tempfile.TemporaryDirectory() as tmp:
        st, G = R.merge_globe(hours, a.globe, t0, t1, tmp, step=a.step, types=json.load(open(a.types))['types'] if a.types else None); print(st, flush=True)
        raw = os.path.join(tmp, 'stream.jsonl.gz'); R.build_stream(a.t0, a.at, tmp, raw)
        out = os.path.join(tmp, 'parked.json'); subprocess.run(['node', os.path.join(HERE, 'parked_engine.mjs'), raw, str(t1), out], check=True)
        P = json.load(open(out))
    doc = {'about': __doc__.split('\n\n')[0], 'at': a.at, 'from': a.t0, 'licence': 'ODbL 1.0 (derived from ADSB.lol data)', 'merge': st, 'source': G['source'],
           'inputs': [{'file': os.path.relpath(p, ROOT), 'sha256': R.sha(p)} for p in hours + [a.globe] + ([a.types] if a.types else [])], 'parked': P}
    json.dump(doc, open(a.out, 'w'), indent=0, separators=(',', ':')); print(a.out, len(P), 'aircraft', os.path.getsize(a.out), 'bytes')


if __name__ == '__main__': main()
