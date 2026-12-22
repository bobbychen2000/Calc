#!/usr/bin/env python3
"""Checks one airline's livery (or all of them): facts complete and labelled, no registration and no photo file name in what is committed, every wanted
bake there, right sizes, made from the current brand file, within the size budget.

Usage: python3 tools/liveries/check.py [CODE ...]      exit 1 when something is wrong
"""
import json, os, re, sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common

BUDGET = dict(hi=220_000, mid=100_000, lo=50_000)          # bytes per bake
TOTAL = 20_000_000                                         # all bakes of data/liveries/
RUNTIME = {'top', 'belly', 'tail', 'tail2', 'eng', 'stripe', 'tip'}      # hex colours; bellyLine is a number
HEX = re.compile(r'#[0-9A-Fa-f]{6}$')
# aircraft registrations of the states whose airlines come here (China, Hong Kong, Macau, Taiwan; Japan; Korea; USA; Singapore, Malaysia; Thailand; Vietnam)
REG = re.compile(r'\bB-[0-9A-Z]{3,5}\b|\bJA\d{2,3}[A-Z]\b|\bHL\d{4}\b|\bN\d{2,5}[A-Z]{1,2}\b|\bN\d{4,5}\b|\b9[VM]-[A-Z]{3}\b|\bHS-[A-Z]{3}\b|\bVN-A\d{3}\b')
FILEISH = re.compile(r'\.(jpe?g|png|webp|tiff?)\b|File:', re.I)


def facts_errors(B):
    from kit import EVIDENCE
    bad = [f'BRAND has no {k}' for k in ('name', 'livery', 'colors', 'runtime', 'refs', 'evidence') if not B.get(k)]
    for k, v in (B.get('colors') or {}).items():
        if not (isinstance(v, (tuple, list)) and len(v) == 2 and HEX.match(str(v[0]))): bad.append(f'colors.{k} is not (hex, evidence)')
        elif not str(v[1]).startswith(EVIDENCE): bad.append(f'colors.{k}: evidence must start with one of {EVIDENCE}')
    R = B.get('runtime') or {}
    for k in ('top', 'belly', 'tail', 'eng'):
        if R and k not in R: bad.append(f'runtime.{k} is missing')
    for k, v in R.items():
        if k == 'bellyLine':
            if not isinstance(v, (int, float)): bad.append('runtime.bellyLine is not a number')
        elif k not in RUNTIME: bad.append(f'runtime.{k} is not known')
        elif not HEX.match(str(v)): bad.append(f'runtime.{k} is not a hex colour')
    for r in B.get('refs') or []:
        if not isinstance(r, dict) or not ('curid' in r or 'url' in r): bad.append('refs: use photo(...) or document(...)')
        elif r.get('curid') in (12345678, 23456789): bad.append(f'refs: {r["curid"]} is the page id of the template')
    for k in ('transferred', 'wears', 'card'):
        if not isinstance(B.get(k, {}), dict) or not all(re.fullmatch(r'[A-Z][A-Z0-9]{2,3}', str(t)) and isinstance(v, str) and v for t, v in B.get(k, {}).items()): bad.append(f'{k}: use dict(<ICAO type>=\'...\')')
    bad += [f'card.{t} does not start with "Livery: "' for t, v in B.get('card', {}).items() if not str(v).startswith('Livery: ')]
    s = json.dumps({k: v for k, v in B.items() if k != 'paint'}, ensure_ascii=False, default=str)
    if REG.search(s): bad.append('a registration in the facts: ' + REG.search(s).group())
    if FILEISH.search(s): bad.append('a photo file name in the facts')
    return bad


def check(code):
    import bake
    from PIL import Image
    B = bake.load_brand(code); bad = facts_errors(B); warn = []
    src = open(bake.brand_file(code), encoding='utf8').read()
    for i, l in enumerate(src.splitlines(), 1):
        if REG.search(l): bad.append(f'{code}.py:{i}: looks like a registration ({REG.search(l).group()})')
        if FILEISH.search(l): bad.append(f'{code}.py:{i}: looks like a photo file name')
    if len([r for r in B.get('refs') or [] if 'curid' in r]) < 2: warn.append('fewer than two reference photographs')
    import refs
    I = refs.index()
    for r in [r for r in B.get('refs') or [] if isinstance(r, dict) and 'curid' in r]:             # the citation against what Commons says (only where the photo was fetched)
        f = I.get(str(r['curid']))
        if not f or not f.get('file'): warn.append(f'photo {r["curid"]} is cited but was not fetched in this checkout')
        elif (r['by'], r['licence'], r['year']) != (f['by'], f['licence'], f['year']): bad.append(f'photo {r["curid"]}: Commons says {f["by"]!r}, {f["licence"]!r}, {f["year"]}')
    pf = os.path.join(common.LIV, code, 'part.json'); size = 0
    if not os.path.exists(pf): return bad + ['not baked yet'], warn, 0
    P = json.load(open(pf, encoding='utf8')); have = {r['bake']: r for r in P['bakes']}; want = bake.jobs(B)
    for k in ('transferred', 'wears', 'card'):
        bad += [f'{k}: {t} is not painted for this airline' for t in B.get(k, {}) if t not in {i for j in want.values() for i in j['icao']}]
    for n in want:
        if n not in have: bad.append(f'{n} ({", ".join(want[n]["icao"])}) is not baked')
    if json.loads(json.dumps(bake.facts(B))) != P['facts']: bad.append('the facts changed since the last bake: bake again')
    for n, r in have.items():
        if r.get('seen') != bake.seen(B, r['icao']): bad.append(f'{n}: `seen` does not say what the brand file says: bake again')
        if r['art']['brand'] != bake.art_sha(B): bad.append(f'{n}: the brand file changed since it was baked' + (f' (or {", ".join(B["uses"])}.py, which it paints with)' if B.get('uses') else ''))
        elif r['art']['shared'] != bake.shared_sha(): warn.append(f'{n}: a shared tool changed since it was baked')
        for res, px in bake.SIZES.items():
            f = os.path.join(common.LIV, r['files'][res])
            if not os.path.exists(f): bad.append('missing ' + r['files'][res]); continue
            im = Image.open(f); k = os.path.getsize(f); size += k
            if im.size != (px, px) or im.mode != 'RGBA': bad.append(f'{r["files"][res]}: {im.size} {im.mode}')
            if k > BUDGET[res]: warn.append(f'{r["files"][res]}: {k // 1000} kB, the budget is {BUDGET[res] // 1000}')
    return bad, warn, size


def main():
    import bake
    codes = sys.argv[1:] or sorted(f[:-3] for f in os.listdir(bake.BRANDS) if f.endswith('.py') and f != '_template.py'); fail = 0
    for c in codes:
        bad, warn, size = check(c); fail += bool(bad); print(f'{c}: ' + ('FAILED' if bad else 'ok') + f' ({size / 1e6:.2f} MB)')
        for x in bad: print('   error:', x)
        for x in warn: print('   note:', x)
    import merge
    src = open(merge.SRC, encoding='utf8').read() if os.path.exists(merge.SRC) else ''
    for bad in ['data/SOURCES_liveries.json is missing (merge.py)'] * (not src) + ['data/SOURCES_liveries.json: looks like a registration: ' + m.group() for m in REG.finditer(src)] + ['data/SOURCES_liveries.json: looks like a photo file name'] * bool(FILEISH.search(json.dumps(json.loads(src or '{}').get('photographs', {})))): fail += 1; print('   error:', bad)
    tot = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(common.LIV) for f in fs if f.endswith('.webp'))
    print(f'data/liveries: {tot / 1e6:.2f} MB of textures (limit {TOTAL / 1e6:.0f} MB)'); sys.exit(1 if fail or tot > TOTAL else 0)


if __name__ == '__main__':
    main()
