#!/usr/bin/env python3
"""Which bakes the airlines of the recorded days need: airline x type pairs (tools/liveries/pairs.mjs, from the page's own plans), the model each type is
drawn with, and the bake that covers it. Writes tools/liveries/pairs.json (read by bake.py, check.py and jobs/liveries.mjs) and prints the table.

A bake is one texture on one model for one airframe: <model>, or <model>@<type> when the type has other fuselage plugs or another window row than the type
the model was built as (sfo3d tools/liveries/build.py, the same rule). Two pairs share a bake when both agree (here only C919 and A320: the C919 is drawn as an A320).

Usage: python3 tools/liveries/pairs.py [--min 7] [--print]      (--print: only the table, pairs.json stays)
"""
import argparse, collections, json, os, subprocess, sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common, windows

FILE = os.path.join(common.HERE, 'pairs.json')
_sig = {}


def plug_sig(A, t):
    p = (A['types'][t]['fit'] or {}).get('plugs')
    return (round(p['d1'], 2), round(p['d2'], 2)) if p else None


def sig(A, t):
    """airframe of a type on its model: fuselage plugs + cabin-window rows (forked from sfo3d@e3218d6 tools/liveries/build.py)"""
    if t not in _sig:
        rows = windows.type_rows(t, A)
        _sig[t] = (plug_sig(A, t), tuple((r['deck'], round(r['eta'] or 0, 2), tuple(round(float(x), 2) for x in r['s'])) for r in rows) or None)
    return _sig[t]


def bake_name(A, t):
    m = A['typeModel'][t]; return m if sig(A, t) == sig(A, A['base'][m]) else f'{m}@{t}'


def load():
    return json.load(open(FILE, encoding='utf8'))


def build(least):
    r = subprocess.run(['node', '--no-warnings', os.path.join(common.HERE, 'pairs.mjs')], capture_output=True, text=True)
    if r.returncode: raise SystemExit(r.stderr)
    d = json.loads(r.stdout); A = common.app(); out = []
    for p in d['pairs']:
        if not p['airline'] or p['t'] not in A['types']: continue          # business jets: one white body, no airline
        out.append(dict(airline=p['airline'], icao=p['icao'], n=p['n'], type=p['t'], model=p['model'], bake=bake_name(A, p['t']), **({'as': p['as']} if p['as'] else {})))
    return dict(what='airline x type pairs of the recorded days and the livery bake of each; written by tools/liveries/pairs.py', days=d['days'],
                movements=d['movements'], min=least, names=d['names'], pairs=out)


def inherited():
    """(airline code, type key) -> True for the pairs sfo3d has a bake for"""
    man = json.load(open(os.path.join(common.SFO_LIV, 'manifest.json'), encoding='utf8')); out = set()
    for e in man['entries']:
        for v in [e] + e.get('variants', []):
            for t in v.get('types', []): out.add((e['brand'], t))
    return out


def painted():
    out = set()
    for b in sorted(os.listdir(common.LIV)):
        f = os.path.join(common.LIV, b, 'part.json')
        if os.path.exists(f):
            p = json.load(open(f, encoding='utf8'))
            for r in p['bakes']:
                for al in p['facts']['airlines']:
                    for t in r['types']: out.add((al, t))
    return out


def table(d):
    inh, own = inherited(), painted(); by = collections.defaultdict(list)
    for p in d['pairs']: by[p['airline']].append(p)
    tot = d['movements']; need = cov = have = 0; nb = 0
    for al in sorted(by, key=lambda a: -sum(p['n'] for p in by[a])):
        ps = by[al]; g = collections.OrderedDict()
        for p in ps: g.setdefault(p['bake'], []).append(p)
        n = sum(p['n'] for p in ps); print(f"{al}  {d['names'].get(al, '')}: {n} movements ({100 * n / tot:.1f} %)")
        for b, q in sorted(g.items(), key=lambda x: -sum(p['n'] for p in x[1])):
            k = sum(p['n'] for p in q); wanted = k >= d['min']; o = all((al, p['type']) in own for p in q); i = all((al, p['type']) in inh for p in q)
            st = 'painted here' if o else 'inherited from sfo3d' if i else 'TO PAINT' if wanted else 'rare, not wanted'
            if wanted: nb += 1; need += k; cov += k if o or i else 0; have += 1 if o or i else 0
            print(f"    {b:12s} {k:4d}  {' + '.join(p['icao'] + ':' + str(p['n']) for p in q):22s} {st}")
    print(f"{nb} bakes cover {need} of {tot} movements ({100 * need / tot:.1f} %); there now: {have} bakes, {cov} movements ({100 * cov / tot:.1f} %)")


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--min', type=int, default=7); ap.add_argument('--print', action='store_true'); a = ap.parse_args()
    if a.print: d = load()
    else:
        d = build(a.min); lines = ',\n '.join(json.dumps(p, ensure_ascii=False) for p in d.pop('pairs'))
        head = json.dumps(d, ensure_ascii=False)[:-1]
        tmp = f'{FILE}.{os.getpid()}'; open(tmp, 'w', encoding='utf8').write(head + ', "pairs": [\n ' + lines + '\n]}\n'); os.replace(tmp, FILE); d = load()
    table(d)
