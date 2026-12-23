#!/usr/bin/env python3
"""Put the painted airlines together with the inherited ones for the page. Fast (no baking), safe to run at any time and by several people at once.

Reads  ../sfo3d/data/liveries/manifest.json (inherited, read only) and every data/liveries/<CODE>/part.json (written by bake.py)
Writes data/liveries/manifest.js  LIVERY_MANIFEST: the textures (js/aircraft/liveries.js). A bake painted here carries home: 'sha' and its file lies in
                                  data/liveries/; all others lie in ../sfo3d/data/liveries/
       data/liveries/brands.js    SHA_BRANDS (name, scheme, colours for the simple airframe, references, evidence) and SHA_CALLSIGN_BRAND (airline code ->
                                  brand), read by js/live/lookup.js before the inherited data/brands.js. Per ICAO type also: far (the colours of the simple
                                  airframe, read from the texture: far.py), as (another airline whose colours it wears), card (a line for the aircraft's card)
       data/SOURCES_liveries.json licences and sources of the textures: models, fonts, reference photographs
Rule: for a type that is painted here the inherited bake is gone; an inherited bake of the same airline stays for the other types only.

Usage: python3 tools/liveries/merge.py [--check]      --check: write nothing; exit 1 when the three files are not what the parts give
"""
import argparse, copy, fcntl, json, os, re, sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common, far, sfom

MAN = os.path.join(common.LIV, 'manifest.js'); FACTS = os.path.join(common.LIV, 'brands.js'); SRC = os.path.join(common.ROOT, 'data', 'SOURCES_liveries.json')
REPO = {'FlightAirMap-3dmodels': 'https://github.com/Ysurac/FlightAirMap-3dmodels', 'FGMEMBERS/737-800': 'https://github.com/FGMEMBERS/737-800', 'FGMEMBERS/777': 'https://github.com/FGMEMBERS/777'}


# the plain white skins of the 787-9 and -10 in the layout of the newer 787 (data/models/b788-r2.sfom): copies of sfo3d@60b4573e (wf/scene) data/liveries/_N/b788@<type>-*.webp
NEUTRAL2 = {'b788-r2': ['b789', 'b78x']}


def neutral2():
    out = []
    for m, ts in NEUTRAL2.items():
        V = [dict(home='sha', types=[t], files={r: f'_N/{m}@{t}-{r}.webp' for r in ('hi', 'mid', 'lo')}, file=f'_N/{m}@{t}-mid.webp', painted_as=t) for t in ts]
        for v in V: v['bytes'] = {r: os.path.getsize(os.path.join(common.LIV, f)) for r, f in v['files'].items()}
        a = sfom.load(sfom.path(m), textures=False)['head']['atlas']; out.append(dict(brand='_N', model=m, pxm=round(a['kpm'] * 2048 / a['size'], 1), **V[0], variants=V[1:]))
    return out


def parts():
    out = []
    for b in sorted(os.listdir(common.LIV)):
        f = os.path.join(common.LIV, b, 'part.json')
        if not os.path.exists(f): continue
        p = json.load(open(f, encoding='utf8'))
        if p['brand'] != b: raise SystemExit(f'{f} says brand {p["brand"]}')
        for r in p['bakes']:
            for x in r['files'].values():
                if not os.path.exists(os.path.join(common.LIV, x)): raise SystemExit(f'{f}: {x} is missing (bake {b} again)')
        out.append(p)
    return out


def ref_text(r):
    if 'curid' in r: return f"https://commons.wikimedia.org/?curid={r['curid']} (photo: {r['by']}, {r['licence']}, {r['year']}; {r['shows']})"
    return r['url'] + f" ({r['title']}{', ' + str(r['year']) if r.get('year') else ''})"


def merge(P):
    base = json.load(open(os.path.join(common.SFO_LIV, 'manifest.json'), encoding='utf8')); man = copy.deepcopy(base); notes = []
    ent = {(e['brand'], e['model']): e for e in man['entries'] + neutral2()}
    for m, ts in NEUTRAL2.items():
        for b in [m] + [f'{m}@{t}' for t in ts]: man['frames'][b] = dict(man['frames'][b.replace('-r2', '')])      # (the same airframe: only the texture is laid out anew)
    brands, calls = {}, {}; import pairs; flown = {(p['airline'], p['type']) for p in pairs.load()['pairs']}
    for p in P:
        code, F = p['brand'], p['facts']; by = {}
        for r in p['bakes']: by.setdefault(r['model'], []).append(r)
        for model, rs in by.items():
            own = [dict(home='sha', types=r['types'], files=r['files'], file=r['files']['mid'], painted_as=r['painted_as'], bytes=r['bytes']) for r in sorted(rs, key=lambda r: (r['bake'] != model, r['bake']))]
            done = {t for v in own for t in v['types']}; names = {f for v in own for f in v['files'].values()}; rest = []
            old = ent.get((code, model))
            for v in ([{k: x for k, x in old.items() if k not in ('brand', 'model', 'pxm', 'variants')}] + old.get('variants', [])) if old else []:
                left = [t for t in v['types'] if t not in done]
                if left and names & set(v['files'].values()): notes.append(f'{code} {model}: the inherited bake for {", ".join(left)} is dropped, its file name is taken')
                elif left: rest.append(dict(v, types=left))
            e = dict(brand=code, model=model, pxm=rs[0]['pxm'], **own[0]); e['variants'] = own[1:] + rest; ent[(code, model)] = e
            for r in rs:
                f0 = man['frames'].get(r['bake'])
                if f0 is None: man['frames'][r['bake']] = r['frame']
                elif any(abs(f0[k] - r['frame'][k]) > 0.005 for k in r['frame']): notes.append(f'{code} {r["bake"]}: the airframe differs from the inherited frame ({f0} / {r["frame"]})')
        for (b, m), e in ent.items():
            for v in [e] + e.get('variants', []):
                left = [t for t in v['types'] if (code, t) in flown]
                if b == code and v.get('home') != 'sha' and left: notes.append(f'{code} {m} ({", ".join(left)}): still the inherited bake')
        man['brands'][code] = dict(name=F['name'], livery=F['livery'], since=F.get('since'), cargo=F.get('cargo', False))      # (no registration is painted: no `reg`)
        brands[code] = dict(name=F['name'], livery=F['livery'], since=F.get('since'), colors=F['runtime'], refs=[ref_text(r) for r in F.get('refs', [])],
                            evidence=dict(F.get('evidence', {}), colours={k: v[1] for k, v in F['colors'].items()}), lettering=F.get('lettering'), unknown=F.get('unknown', []),
                            far={i: c for r in p['bakes'] for c in [far.far_of(r)] for i in r['icao']})
        if F.get('wears'): brands[code]['as'] = F['wears']
        cards = {i: f'Livery: {how}, not seen on this type (inferred)' for r in p['bakes'] for i, how in r['seen'].items() if how.startswith('transferred')} | F.get('card', {})
        if cards: brands[code]['card'] = cards
        for a in F['airlines']:
            if a in calls: raise SystemExit(f'airline {a} is claimed by two brands: {calls[a]} and {code}')
            calls[a] = code
    for code, b in brands.items():
        for i, k in b.get('as', {}).items():
            if k not in brands or i not in b['far']: raise SystemExit(f'{code}: wears={{{i}: {k}}}: no such airline or type painted here')
    man['entries'] = sorted(ent.values(), key=lambda e: (e['brand'], e['model'])); man['generator'] = 'tools/liveries/merge.py'
    return man, brands, calls, notes


def text(man, brands, calls):
    js = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
    a = ('// Generated by tools/liveries/merge.py - do not edit. Brand x model livery textures (js/aircraft/liveries.js): the inherited ones of sfo3d@e3218d6\n'
         "// (files in ../sfo3d/data/liveries/) and those painted for this airport (home: 'sha', files in data/liveries/).\nexport const LIVERY_MANIFEST = " + js(man) + ';\n')
    b = ('// Generated by tools/liveries/merge.py from data/liveries/<CODE>/part.json - do not edit. The airlines whose livery is painted for this airport;\n'
         '// js/live/lookup.js reads them before the inherited data/brands.js. Airline names, logos and liveries are trademarks of their owners.\n'
         'export const SHA_BRANDS = {' + ','.join('\n' + json.dumps(k) + ':' + js(v) for k, v in brands.items()) + '\n};\nexport const SHA_CALLSIGN_BRAND = ' + js(calls) + ';\n'
         '// how many of the movements of the recorded days wear a livery painted here (the About panel says so)\nexport const SHA_LIVERY_COVER = ' + js(cover(man, calls)) + ';\n')
    return a, b


def sources(P):
    """data/SOURCES_liveries.json: what the textures are made of and under which licences"""
    models, faces = {}, {}
    for p in P:
        for r in p['bakes']:
            h = far.heads[r['model']]; repo = next((u for k, u in REPO.items() if k in h['source']), None)
            if not repo: raise SystemExit(f"{r['model']}: no address known for its source ({h['source']})")
            models.setdefault(r['model'], dict(name=h['name'], source=h['source'], repository=repo, licence=h['license'], file=os.path.relpath(sfom.path(r['model']), common.ROOT), worn_by=[]))['worn_by'].append(p['brand'])
            for f in r['fonts']: faces.setdefault(re.sub(r' \d+( italic)?$', '', f), set()).add(p['brand'])
    photos = {p['brand']: dict(airline=p['facts']['name'], photos=[dict(page=r['curid'], photographer=r['by'], licence=r['licence'], year=r['year'], shows=r['shows']) for r in p['facts']['refs'] if 'curid' in r],
                               **{k: v for k, v in dict(documents=[dict(url=r['url'], title=r['title']) for r in p['facts']['refs'] if 'url' in r], other_pages=p['facts'].get('evidence', {}).get('pages')).items() if v}) for p in P}
    return dict(what='sources and licences of the airline liveries painted for this airport: data/liveries/<CODE>/*.webp', generator='tools/liveries/merge.py (from data/liveries/<CODE>/part.json)',
                textures=dict(licence='GPL-2.0', why='derivative works of the FlightGear aircraft models below: the shape of each texture and its surface detail (panel lines, doors, shading) come from the model it is painted for; the colours, letters and '
                              'emblems on top are drawn by us (tools/liveries/brands/<CODE>.py)', files=sum(len(r['files']) for p in P for r in p['bakes']), airlines=len(P)),
                trademarks='Airline names, logos and liveries are trademarks of their owners. They are drawn again here for a non-commercial depiction; no airline and no owner of a mark takes part in this project or endorses it.',
                models={k: dict(models[k], worn_by=sorted(set(models[k]['worn_by']))) for k in sorted(models)},
                fonts=dict(licence='SIL Open Font License 1.1', source='https://fonts.google.com', use='letters are drawn into the textures; no font file is part of this repository', families={k: sorted(faces[k]) for k in sorted(faces)}),
                photographs=dict(use='looked at and measured (places, colours); never copied: no photograph and no part of one is in this repository', page='https://commons.wikimedia.org/?curid=<page>', airlines=photos))


def cover(man, calls):
    import pairs
    d = pairs.load(); worn = {(e['brand'], t) for e in man['entries'] for v in [e] + e.get('variants', []) if v.get('home') == 'sha' for t in v['types']}
    return dict(movements=sum(p['n'] for p in d['pairs'] if (calls.get(p['airline']), p['type']) in worn), of=d['movements'], days=len(d['days']))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--check', action='store_true'); a = ap.parse_args()
    os.makedirs(common.WORK, exist_ok=True)
    with open(os.path.join(common.WORK, 'merge.lock'), 'w') as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)                  # (the last one to run sees every finished part)
        P = parts(); man, brands, calls, notes = merge(P); A, B = text(man, brands, calls); W = ((MAN, A), (FACTS, B), (SRC, json.dumps(sources(P), ensure_ascii=False, indent=1) + '\n'))
        if a.check:
            bad = [os.path.basename(f) for f, t in W if not os.path.exists(f) or open(f, encoding='utf8').read() != t]
            print('not up to date: ' + ', '.join(bad) + ' (python3 tools/liveries/merge.py)' if bad else 'manifest.js, brands.js and SOURCES_liveries.json are up to date'); sys.exit(1 if bad else 0)
        for f, t in W:
            tmp = f'{f}.{os.getpid()}'; open(tmp, 'w', encoding='utf8').write(t); os.replace(tmp, f)
    n = sum(len(p['bakes']) for p in P); by = {r: sum(b['bytes'][r] for p in P for b in p['bakes']) for r in ('hi', 'mid', 'lo')}
    print(f"{len(P)} airlines painted here ({', '.join(p['brand'] for p in P) or 'none'}), {n} bakes, " + ', '.join(f'{k} {v / 1e6:.2f} MB' for k, v in by.items()) + f', together {sum(by.values()) / 1e6:.2f} MB; {len(man["entries"])} entries in manifest.js')
    for x in notes: print('  note:', x)


if __name__ == '__main__':
    main()
