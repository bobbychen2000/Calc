#!/usr/bin/env python3
"""Carries the airframe repairs (and, when named, the fan and the cockpit) into another tree, by three-way merge, and settles the conflicts that are known. Writes only into <target>, which must be a copy, never one of the four checkouts.
   python3 merge_all.py <target, holds sha3d/> air [fan] [ck]      (<target> starts as a copy of /home/user/calc-next)
A conflict that is not in KNOWN stays in the file with its marks and is reported."""
import os, re, shutil, subprocess, sys, tempfile
FROM = {'air': '/home/user/calc-air', 'fan': '/home/user/calc-fan', 'ck': '/home/user/calc-ck'}
def git(d, *a): return subprocess.run(['git', *a], cwd=d, capture_output=True)
def files(d): return [f for f in (l[3:] for l in git(d, 'status', '--short', '-uall').stdout.decode().splitlines()) if f.startswith('sha3d/') and not re.search(r'/(out|refs)/', f)]
def one(s, a, b):
    assert s.count(a) == 1, (s.count(a), a[:80]); return s.replace(a, b)
# what to do with a conflict: (part of the text of our side, function(ours, theirs) -> text)
keep = lambda o, t: o
both = lambda o, t: o + t
KNOWN = {
    'fan': {
        'sha3d/js/aircraft/detail_engine.js': [('// The GE90-115B on the 777-300ER from close by', keep), ('export function inlet(K, { wall', keep)],
        'sha3d/js/aircraft/rig.js': [('* out.spin: per group', lambda o, t: one(o, 'shown, 0]', 'shown, 0; a fan: 1 where no single blade can be seen any more]'))],
        'sha3d/js/live/models.js': [('import { PART, hasRig', lambda o, t: one(o, 'import { PART,', 'import { RIG, PART,'))],
        'sha3d/js/live/traffic.js': [("if (it.prog === 'rotor')", lambda o, t: one(o, "if (it.prog === 'rotor')", "if (it.prog === 'rotor' || it.prog === 'fan')"))],
        'sha3d/tools/aircraft/test_rig.mjs': [('the engine of the 777 in its true size', both)],
        'sha3d/js/film/film.js': [('const jitter = (i)', lambda o, t: one(o, 'const jitter = (i)', 'const post0 = F.opts, jitter = (i)'))],
        'sha3d/docs/phase4/moving_parts.md': [('| Engine | both cowls', lambda o, t: one(o, '| Engine | both cowls', '| Engine | the fan ("The fan" below), both cowls')),
                                              ('| Gear cycle, 7 s', lambda o, t: one(o, o[o.index('| Direction of the fan'):], t))],
    }, 'air': {}, 'ck': {
        'sha3d/tools/aircraft/pose.mjs': [("import { readModel } from './sfom.mjs'", lambda o, t: one(o, "import { m4 } from '../../js/math.js';", "import { m4 } from '../../js/math.js'; import { tidyNose } from '../../js/aircraft/flightdeck_tidy.js';")),
                                          ('M.gearRig = legs ?', lambda o, t: one(o, 'stretch }); M.extra = extra;', 'stretch }); tidyNose(M); M.extra = extra;'))],
        'sha3d/tools/aircraft/check_glsl.mjs': [('const { initGL, Program }', lambda o, t: one(o, "S = await import('../../js/shaders/sprites.js')", "S = await import('../../js/shaders/sprites.js'), F = await import('../../js/shaders/flightdeck.js')")),
                                                ("[['acr', A.ACR_VS", lambda o, t: one(o, "['smoke', S.SMOKE_VS, S.SMOKE_FS]", "['smoke', S.SMOKE_VS, S.SMOKE_FS], " + t[t.index("['deckin'"):t.index(']]) for (const def')] + ']'))],
        'sha3d/js/live/aircraft.js': [('this._skinWait = this._liftWait = false;', lambda o, t: one(o, 'this._skinWait = this._liftWait = false;           // (', 'this._skinWait = this._liftWait = false; this._cp = camPos;         // (_cp: for js/live/flightdeck.js; ')),
                                      ('if (!this.rigOn) {', lambda o, t: t.split('\n')[0] + '\n' + o),
                                      ('this._items = (this.liftOn', lambda o, t: one(o, 'mesh: this.detailOn ?', 'mesh: this.deckOn ? dr.pit : this.detailOn ?')),
                                      ('// procedural wing-tip device', lambda o, t: t.split('\n')[0] + '\n' + o)],
        'sha3d/js/live/models.js': [('ownCorners({ pos', lambda o, t: t + o), ('const liftable', lambda o, t: one(o, 'let near = false;', 'let near = false, deck = null;')),
                                    ('return { detail: !!near', lambda o, t: one(o, 'return { detail: !!near,', t[t.index('return { detail'):t.index(' allFar: far')]))],
        'sha3d/js/shaders/aircraft_real.js': [('float u = s / 0.5371', lambda o, t: o.rstrip('\n') + t[t.index(' S.bump *= smoothstep'):])],
        'sha3d/js/aircraft/detail_77w.js': [("import { mainGear", lambda o, t: one(o, "import { PART, PARTS as P } from './rig.js';", t.rstrip('\n').split('\n')[-1])),
                                            ('cowls(M, K, L);', lambda o, t: one(o, 'undercarriage(M, K, hide, drop, pc);', re.search(r'undercarriage\(M, K, hide, drop, pc\);[^\n]*', t).group(0)))],
    },
}
def settle(name, f, s):
    left = 0; rules = KNOWN[name].get(f, [])
    def fix(m):
        nonlocal left
        for key, fn in rules:
            if key in m.group(1): return fn(m.group(1), m.group(3))
        left += 1; return m.group(0)
    s = re.sub(r'<<<<<<< [^\n]*\n(.*?)\|\|\|\|\|\|\| [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n', fix, s, flags=re.S); return s, left
# numbers of the fan that change with the true cowl
AFTER = {'fan': [
    ('sha3d/js/aircraft/detail_fan.js', [
        ("import { FAN_GLSL, glf } from './fan_ge90_glsl.js';", "import { FAN_GLSL, glf } from './fan_ge90_glsl.js'; import { ENG_77W as ENG, cowlR } from './stretch.js';"),
        (re.compile(r"/\*\* the engine in the model of the 777-300ER, whose nacelle.*?export const ENGINE = \{.*?\]\] \};", re.S),
         "/** the engine in the model of the 777-300ER (js/aircraft/stretch.js ENG_77W, which has moved the model's nacelle to its true size and place): x station of the inlet plane on the axis, k model units per metre, lean: m forward\n *  per m up at the lip, gone where the fan case begins; out: the outside of the lip, [s, r] in metres, as far as the edge of the paint; it lies 2 mm over the lip of detail_engine.js, which the lower tiers see */\nexport const ENGINE = { x: ENG.x, k: ENG.k, lean: ENG.lean, out: [0.004, 0.016, 0.036, 0.064, 0.10, 0.145, 0.20, 0.265, 0.335, ENG.lip].map(s => [s, cowlR(s)]) };"),
        (re.compile(r"/\*\* the lip as rings for detail_engine\.js inlet.*?\n\}\n", re.S), ''),
    ]),
    ('sha3d/js/aircraft/fan_ge90.js', [('export const CASE = { lip: 1.69,', 'export const CASE = { lip: 1.735,')]),
    ('sha3d/js/aircraft/detail_77w.js', [('engine(K); inlet(K); strake(K);', 'engine(K); inlet(K, { wall: false }); strake(K);')]),
    ('sha3d/docs/phase4/moving_parts.md', [('The nacelle of the model is 4 to 5 % smaller than the real one, so the fan is drawn 3.7 % smaller too (3.13 m; it used to be 2.82 m). The lip got the matching throat.', 'The fan has its true size (3.25 m; it used to be 2.82 m), because the nacelle has ("The engine of the 777").')]),
    # b06_engine: "ev" stands in its first two camera keys only, so the curve runs on and the end of the shot gets 1.9 stops darker; left alone when the fan team has put it right
    ('sha3d/tools/film/shots.json', [lambda s: re.sub(r'("id":"b06_engine".*?"fov":36,"blur":0)(\}\],"ease")', r'\1,"ev":0\2', s, count=1)]),
], 'air': [], 'ck': []}
if __name__ == '__main__':
    M = os.path.abspath(sys.argv[1]); assert M not in ('/home/user/Calc', '/home/user/calc-next', *FROM.values()); bad = 0
    for name in sys.argv[2:]:
        d = FROM[name]
        for f in files(d):
            src, dst, b = os.path.join(d, f), os.path.join(M, f), git(d, 'show', 'HEAD:' + f); os.makedirs(os.path.dirname(dst), exist_ok=True)
            if b.returncode: print(name, f, 'new'); shutil.copy(src, dst); continue
            with tempfile.NamedTemporaryFile() as t:
                t.write(b.stdout); t.flush(); r = subprocess.run(['git', 'merge-file', '--diff3', '-L', 'here', '-L', 'base', '-L', name, dst, t.name, src], capture_output=True); assert r.returncode < 128, r.stderr
            if r.returncode == 0: print(name, f, 'clean'); continue
            s, left = settle(name, f, open(dst, encoding='utf8').read()); open(dst, 'w', encoding='utf8').write(s); bad += left; print(name, f, f'{r.returncode} conflicts, {left} left' if left else f'{r.returncode} conflicts, settled')
        for f, L in AFTER[name]:
            p = os.path.join(M, f); s = open(p, encoding='utf8').read()
            for r in L:
                if callable(r): s = r(s); continue
                a, b = r
                if isinstance(a, str): s = one(s, a, b)
                else:
                    assert len(a.findall(s)) == 1, (f, a.pattern[:60]); s = a.sub(lambda m: b, s)
            open(p, 'w', encoding='utf8').write(s); print(name, f, 'numbers')
    sys.exit(1 if bad else 0)
