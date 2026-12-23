#!/usr/bin/env python3
"""Music and aircraft sounds for the film, synthesised from nothing (numpy / scipy: no samples, no downloads, no tune of anybody else).

    music.py cues.json music.wav [--shots shots.json] [--sfx sfx.wav] [--sfx-under 12] [--stems DIR] [--report report.json] [--plot check.png] [--chords] [--balance]
    music.py --octaves music.wav report.json      (levels per octave of every section, and how much louder the whole band is than what the speaker of a phone gives)

The piece is written for a cue file (cues.schema.md): sections with a length and an energy, and hits. 96 beats a minute, 4/4, one bar = 2.5 s, D major.
Each section takes a role (open, approach, land, taxi, gate, sunset, roll, climb, end) from its "role" or its name; the role picks harmony and players, the
energy how many of them play and how loud. One theme goes through the piece: three notes of it on the felt piano at the start, half of it at the touchdown,
all of it at lift-off. The take-off roll stands on the dominant (A) and resolves to D when the wheels leave the ground.
Output 48 kHz stereo 24 bit, exactly `duration` long, -16 LUFS integrated, true peak below -2.5 dBTP (a lossy codec adds a few tenths). The aircraft sounds go to a file of their own.
"""
import argparse, functools, json, math, re, sys, time, wave
import numpy as np
from scipy import signal

SR = 48000; BPM = 96.0; BEAT = 60 / BPM; BAR = 4 * BEAT; STEP = BEAT / 4
LUFS, CEIL = -16.0, -2.5                       # targets of the finished music: integrated loudness, true peak in dBTP
f32 = np.float32
mtof = lambda m: 440.0 * 2 ** ((np.asarray(m, float) - 69) / 12)
db = lambda x: 10 ** (np.asarray(x, float) / 20)
rng = np.random.default_rng(254)

# ---------------------------------------------------------------------------------------------------------------- harmony
# name: bass note, voicing of the pads (midi numbers, middle register), pitch classes a melody may rest on beside the voicing (9, 11, 13)
CH = {
    'Dadd9':  (38, [57, 62, 64, 66, 69], [11]),          'A/C#': (37, [57, 61, 64, 69, 71], []),        'Bm7': (35, [57, 62, 66, 69], [1, 4]),
    'Gmaj9':  (31, [59, 62, 66, 69], [4]),                'D/F#': (42, [57, 62, 64, 69], [6, 11]),       'Gadd9': (43, [59, 62, 67, 69], [4, 6]),
    'Em9':    (40, [59, 62, 66, 67], [9, 4]),             'Asus4': (33, [57, 62, 64, 69], [11, 7]),      'A': (33, [57, 61, 64, 69], [11, 6]),
    'A9sus':  (33, [57, 62, 64, 67, 71], []),             'Bm9': (35, [57, 62, 66, 73], [4, 11]),        'D6': (38, [57, 62, 66, 71], [4]),
    'Em7':    (40, [59, 62, 64, 67], [9, 6]),             'Bm(9)': (35, [54, 59, 61, 66], [2, 9]),       'Bm/A': (33, [57, 62, 66, 71], []),
    'Gmaj7#11': (31, [59, 61, 66, 71], [2, 9]),           'F#m7': (30, [57, 61, 64, 66], [11]),
    'G/A':    (33, [55, 59, 62, 67], [9]),                'D/A': (33, [57, 62, 66, 69], [4]),            'Em7/A': (33, [59, 62, 64, 67, 71], [9]),
    'A7sus':  (33, [62, 64, 67, 69, 74], [11]),           'D(end)': (26, [54, 57, 62, 64, 69], [11]),    'G/D': (26, [59, 62, 67, 69], [4, 6]),
}
NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
nname = lambda m: NAMES[m % 12] + str(m // 12 - 1)

# the theme: eight bars, (beat, length in beats, midi). Bars 1-4 ask, 5-8 answer
THEME_CH = [['Dadd9'], ['A/C#'], ['Bm7'], ['Gmaj9'], ['D/F#'], ['Gadd9'], ['Em9'], ['Asus4', 'A']]
THEME = [
    [(0, 1.5, 66), (1.5, .5, 69), (2, 2, 76)], [(0, 1.5, 73), (1.5, .5, 74), (2, 1, 76), (3, 1, 69)],
    [(0, 1.5, 74), (1.5, .5, 78), (2, 2, 81)], [(0, 1.5, 78), (1.5, .5, 76), (2, 1, 74), (3, 1, 71)],
    [(0, 1.5, 78), (1.5, .5, 81), (2, 1, 83), (3, 1, 81)], [(0, 1.5, 74), (1.5, .5, 76), (2, 1, 78), (3, 1, 79)],
    [(0, 1, 78), (1, 1, 76), (2, 1, 79), (3, 1, 83)], [(0, 2, 81), (2, 1, 76), (3, 1, 73)]]
# the felt piano at the start: the theme's first three notes over a progression that keeps the tonic back
OPEN_CH = [['Gmaj9'], ['Bm9'], ['Gmaj9'], ['A9sus']]
OPEN = [[(0, 1.5, 66), (1.5, .5, 69), (2, 2, 76)], [(0, 1.5, 74), (1.5, .5, 73), (2, 2, 69)], [(0, 1.5, 66), (1.5, .5, 69), (2, 2, 78)], [(0, 1.5, 76), (1.5, .5, 74), (2, 2, 71)]]
APP_CH = [['Bm7'], ['Gmaj9'], ['D/F#'], ['Asus4', 'A']]
APP = [[(2, 2, 69)], [(0, 1.5, 66), (2, 2, 71)], [(2, 2, 74)], [(0, 1.5, 76), (2, 2, 73)]]
# the gate: two chords a bar and a riff in sixteenths (step, length in steps, midi) on the notes D E F# A B
GATE_CH = [['D6', 'Gadd9'], ['Bm7', 'A'], ['Gadd9', 'D/F#'], ['Em7', 'Asus4']]
GATE = [[(0, 2, 69), (3, 2, 71), (6, 2, 74), (8, 2, 78), (10, 2, 76), (12, 2, 74), (14, 2, 71)], [(0, 2, 78), (3, 2, 74), (6, 1, 76), (8, 3, 76), (11, 3, 73), (14, 2, 69)],
        [(0, 2, 71), (3, 2, 74), (6, 2, 76), (8, 2, 78), (10, 2, 81), (12, 2, 78), (14, 2, 74)], [(0, 2, 79), (3, 2, 76), (6, 2, 71), (8, 2, 74), (10, 2, 76), (12, 3, 69)],
        [(0, 2, 81), (2, 2, 78), (4, 1, 76), (6, 2, 74), (8, 2, 76), (11, 2, 78), (14, 2, 74)], [(0, 2, 78), (3, 2, 74), (6, 2, 73), (8, 3, 76), (12, 1, 73), (13, 1, 76), (14, 2, 81)],
        [(0, 2, 83), (2, 2, 81), (4, 1, 78), (6, 2, 76), (8, 2, 78), (10, 2, 81), (13, 1, 78), (14, 2, 76)], [(0, 2, 79), (3, 2, 76), (6, 2, 78), (8, 2, 76), (10, 2, 74), (12, 3, 69)]]
SUN_CH = [['Bm(9)'], ['Gmaj7#11'], ['Bm(9)'], ['F#m7']]
SUN = [[(1, 1, 66), (2, 2, 73)], [(1, 1, 66), (2, 2, 71)], [(1, 1, 66), (2, 2, 74)], [(0, 1.5, 73), (2, 2, 69)]]
ROLL_CH = ['G/A', 'D/A', 'Em7/A', 'Bm/A', 'A7sus', 'A7sus']
END_CH = [['D(end)']]
END = [[(0, 1.5, 66), (1.5, .5, 69), (2, 2, 76)], [(0, 4, 74)], [(0, 1.5, 78), (1.5, .5, 76), (2, 2, 74)]]

ROLES = [('land', r'touch|land|reverse|roll.?out|brak'), ('climb', r'lift|climb|theme|away|airborne'), ('roll', r'roll|take.?off|\brun\b'), ('taxi', r'taxi|between'),
         ('gate', r'gate|turn|lapse|dock|bridge|push|engine|stand|stay'), ('sunset', r'sunset|dusk|line.?up|hold|dark'), ('approach', r'approach|final|pulse|descent'),
         ('end', r'end|outro|credit|card'), ('open', r'open|intro|title|sky|start')]
FC = dict(open=(350, 1100), approach=(550, 2300), land=(2400, 3200), taxi=(1500, 2200), gate=(1200, 2600), sunset=(240, 620), roll=(420, 5200), climb=(4200, 6500), end=(3600, 700))


def role_of(s):
    if s.get('role'): return s['role']
    for r, pat in ROLES:
        if re.search(pat, s['name'].lower()): return r
    return 'climb' if s['energy'] > .85 else 'gate' if s['energy'] > .55 else 'approach' if s['energy'] > .35 else 'open'


def edit(shots, fps=None):
    """where every shot of a shot list begins in the film: {id: (start s, length s, shot)}, and the length of all shots"""
    fps = fps or shots.get('film', {}).get('fps', 24); t = 0; E = {}
    for s in shots['shots']: n = round(s['dur'] * fps); E[s['id']] = (t / fps, n / fps, s); t += n
    return E, t / fps


def end_seconds(shots): e = (shots.get('texts') or {}).get('end', {}); return 0.0 if e is False or e.get('over') else float(e.get('for', 5.0))


def resolve(cues, shots):
    """times of a cue file may be words: a shot ("s07", "s07@1.25" = 1.25 s into it) or an event that a shot shows ("touchdown", "liftoff"), then "+2b", "-0.5", "+3f" (beats, seconds, frames)"""
    from scipy.interpolate import PchipInterpolator
    E, total = edit(shots) if shots else ({}, 0); fps = shots.get('film', {}).get('fps', 24) if shots else 24
    def when(v):
        if not isinstance(v, str): return float(v)
        m = re.match(r'^([A-Za-z]\w*)(?:@([\d.]+))?(?:([+-][\d.]+)([bfs]?))?$', v.replace(' ', ''))
        if not m: raise SystemExit(f'cues: cannot read the time "{v}"')
        k, at, off, unit = m.groups(); d = float(off or 0) * dict(b=BEAT, f=1 / fps).get(unit, 1.0)
        if k == 'end' and k not in E: return total + d
        if k in E: return E[k][0] + float(at or 0) + d
        for t0, L, s in E.values():                                                  # the film second at which the clock of a shot passes the event (the recorder's curve is the same monotone cubic)
            c = s.get('clock', {}); q = c.get('keys', [])
            if c.get('ev') != k or not q or not q[0][1] <= 0 <= q[-1][1]: continue
            x, y = zip(*q); f = PchipInterpolator(x, y) if len(x) > 1 else (lambda u: u * 0); u = np.unique(np.concatenate([np.linspace(0, L, 5001), [v for v in x if 0 <= v <= L]])); return t0 + float(np.interp(0, f(u), u)) + d
        raise SystemExit(f'cues: no shot and no event in a shot called "{k}" (in "{v}")')
    out = json.loads(json.dumps(cues)); out['sections'] = [{**s, 'at': round(when(s['at']), 4)} for s in cues['sections']]
    for g in ('hits', 'sfx'): out[g] = [{**h, 'at': round(when(h['at']), 4), **({'to': round(when(h['to']), 4)} if 'to' in h else {})} for h in cues.get(g, [])]
    if shots and cues.get('duration', 'auto') == 'auto': out['duration'] = round(total + end_seconds(shots), 4)
    return out


def plan(cues):
    """sections with role, end, bars and their chords and melody; checks the grid"""
    dur = float(cues['duration']); out = []; warn = []
    ss = sorted(cues['sections'], key=lambda s: s['at'])
    for i, s in enumerate(ss):
        at = float(s['at']); end = min(dur, ss[i + 1]['at'] if i + 1 < len(ss) else dur)
        if s.get('bars') and i + 1 < len(ss) and abs(at + s['bars'] * BAR - end) > .02: warn.append(f"section {s['name']}: {s['bars']} bars end at {at + s['bars'] * BAR:.2f}, the next section begins at {end:.2f}")
        if abs(at / BEAT - round(at / BEAT)) > .02: warn.append(f"section {s['name']} at {at} is not on a beat")
        r = role_of(s); n = max(1, math.ceil((end - at) / BAR - .02)); bars = []
        for b in range(n):
            if r == 'climb': k = 6 + b - (n - 2) if n > 2 and b >= n - 2 else b % 8; ch, mel = THEME_CH[k], THEME[k]                  # always from the beginning, always with the cadence at the end
            elif r == 'land': k = b % 4; ch, mel = THEME_CH[k], [(t, d, m - 12) for t, d, m in THEME[k]]
            elif r in ('approach', 'taxi'): k = 3 if b == n - 1 else 1 if b == n - 2 and b % 4 == 3 else b % 4; ch, mel = APP_CH[k], APP[k]                    # ends on the dominant
            elif r == 'gate': ch, mel = GATE_CH[b % 4], [(a * .25, l * .25, m) for a, l, m in GATE[b % 8]]
            elif r == 'sunset': ch, mel = SUN_CH[(b + (4 - n % 4) % 4) % 4], SUN[(b + (4 - n % 4) % 4) % 4]        # the last bar is always F#m7, on the way to A
            elif r == 'roll': ch, mel = [ROLL_CH[min(5, round(b * 4 / max(1, n - 1)))]], []
            elif r == 'end': ch, mel = END_CH[0], END[b % 3] if b < 3 and (b + 1) * BAR <= end - at + .1 else []
            else: ch, mel = OPEN_CH[b % 4], OPEN[b % 4]
            bars.append(dict(at=at + b * BAR, chords=ch, melody=mel, len=min(BAR, end - at - b * BAR)))
        out.append(dict(name=s['name'], role=r, at=at, end=end, energy=float(s['energy']), bars=bars))
    for a, b in zip(out, out[1:]): a['next'] = b['role']
    hits = []
    for h in sorted(cues.get('hits', []), key=lambda h: h['at']): hits.append(dict(strength=.8, **h) if 'strength' not in h else dict(h))
    for i, h in enumerate(hits):
        if h['kind'] == 'riser' and 'to' not in h: h['to'] = next((k['at'] for k in hits[i + 1:] if k['kind'] in ('impact', 'breath', 'drop')), min(dur, h['at'] + 2 * BAR))
        if h['kind'] == 'breath' and 'to' not in h: h['to'] = next((k['at'] for k in hits[i + 1:] if k['kind'] in ('impact', 'drop') and k['at'] - h['at'] < 2), h['at'] + BEAT)
        if h['kind'] == 'breath' and not BEAT * .3 <= h['to'] - h['at'] <= 2: warn.append(f"breath at {h['at']}: {h['to'] - h['at']:.2f} s long")
    return dur, out, hits, warn


def harmony(secs):
    """every melody note against its chord: a note may rest when it is in the voicing or among the named tensions; anything else must be short and move by step"""
    rows, bad = [], []
    for s in secs:
        for i, b in enumerate(s['bars']):
            half = 4 / len(b['chords']); txt = []; flat = [m for m in b['melody']]
            for j, (t, d, m) in enumerate(flat):
                name = b['chords'][min(len(b['chords']) - 1, int(t / half))]; bass, voic, tens = CH[name]; pcs = {bass % 12, *[v % 12 for v in voic]}
                ok = m % 12 in pcs or m % 12 in tens; step = j + 1 < len(flat) and abs(flat[j + 1][2] - m) <= 2
                mark = '' if m % 12 in pcs else '+' if ok else '~' if d <= .5 and step else '!'
                if mark == '!': bad.append((s['name'], i + 1, name, nname(m)))
                txt.append(nname(m) + mark)
            rows.append((s['name'], i + 1, round(b['at'], 3), ' '.join(b['chords']), ' '.join(txt)))
    return rows, bad


# ---------------------------------------------------------------------------------------------------------------- sound makers
@functools.lru_cache(256)
def table(k, kind='saw'):
    """one period, band-limited to k harmonics, soft edge"""
    n = 4096; h = np.arange(1, k + 1); s = np.zeros(n // 2 + 1, complex); a = np.cos(np.pi * h / (2 * (k + 1))) ** 1.2 / h
    if kind == 'square': a = a * (h % 2)
    if kind == 'soft': a = a / h ** .6
    s[h] = -1j * a; t = np.fft.irfft(s, n) * n * .32
    return np.append(t, t[0]).astype(f32)


def osc(f, n, ph=0.0, kind='saw', top=17000):
    f = np.asarray(f, np.float64); tb = table(int(max(1, min(1500, top / float(f.max())))), kind)
    p = ph + (np.arange(n) * (f / SR) if f.ndim == 0 else np.cumsum(f) / SR); p = (p % 1.0) * 4096; i = p.astype(np.int32); g = (p - i).astype(f32)
    return tb[i] * (1 - g) + tb[i + 1] * g


def noise(n): return rng.standard_normal(n).astype(f32)
def filt(x, kind, f, order=2): return signal.sosfilt(signal.butter(order, np.minimum(np.asarray(f, float), SR * .47), kind, fs=SR, output='sos'), x, axis=-1).astype(f32)
def tail(x, ms=4): k = min(x.shape[-1], int(SR * ms / 1000)); x[..., -k:] *= np.linspace(1, 0, k, dtype=f32); return x
def st(x, p=0.0): a = (p + 1) * math.pi / 4; return np.stack([x * math.cos(a) * 1.4142, x * math.sin(a) * 1.4142]).astype(f32)


def adsr(n, a, d, s, hold, r):
    """hold = seconds until the release starts"""
    t = np.arange(n, dtype=f32) / SR; e = np.where(t < a, np.sin(np.pi / 2 * np.minimum(1, t / max(a, 1e-4))) ** 2, s + (1 - s) * np.exp(-(t - a) / max(d, 1e-3)))
    eh = s + (1 - s) * math.exp(-max(0, hold - a) / max(d, 1e-3)); return np.where(t > hold, eh * np.exp(-(t - hold) / (r / 4.5)), e).astype(f32)


def mlp(x, fc, q=.75, poles=4, block=96):
    """low-pass with a moving cut-off: fc = one value per block (or a curve that is resampled to the blocks)"""
    n = x.shape[-1]; nb = -(-n // block); fc = np.interp(np.linspace(0, 1, nb), np.linspace(0, 1, len(fc)), fc); fc = np.clip(fc, 30, SR * .42)
    w = 2 * np.pi * fc / SR; al = np.sin(w) / (2 * q); c = np.cos(w); a0 = 1 + al; b1 = (1 - c) / a0; ks = poles // 2
    sos = np.stack([b1 / 2, b1, b1 / 2, np.ones(nb), -2 * c / a0, (1 - al) / a0], 1); y = np.empty_like(x); zi = np.zeros((ks,) + x.shape[:-1] + (2,))
    for i in range(nb): y[..., i * block:(i + 1) * block], zi = signal.sosfilt(np.repeat(sos[i:i + 1], ks, 0), x[..., i * block:(i + 1) * block], axis=-1, zi=zi)
    return y


def stack(m, n, voices, cents, vib=0.0, width=1.0, kind='saw', drift=2.5, top=17000):
    """several detuned oscillators spread over the stereo field, each with its own slow drift"""
    out = np.zeros((2, n), f32); f0 = float(mtof(m)); t = np.arange(n) / SR
    for v in range(voices):
        d = (v - (voices - 1) / 2) / max(1, (voices - 1) / 2) * cents + rng.normal(0, 1.2); f = f0 * 2 ** ((d + drift * np.sin(2 * np.pi * (rng.uniform(.08, .3) * t + rng.random()))) / 1200)
        if vib: f = f * 2 ** (vib * np.clip((t - .18) / .5, 0, 1) * np.sin(2 * np.pi * (rng.uniform(4.7, 5.6) * t + rng.random())) / 1200)
        out += st(osc(f, n, rng.random(), kind, top), width * (((v * 2) % voices) / max(1, voices - 1) * 2 - 1 if voices > 1 else 0))
    return out / math.sqrt(voices)


def pluck(m, n, bright=1.0, decay=.35, kind='pluck'):
    """a struck or plucked string: harmonics that die the faster the higher they are"""
    f0 = float(mtof(m)); t = np.arange(n, dtype=f32) / SR; y = np.zeros((2, n), f32); K = int(min(28, 14000 / f0))
    for k in range(1, K + 1):
        if kind == 'mallet': a = {1: 1.0, 4: .28, 10: .07}.get(k, .012); dk = decay / (1 + .5 * (k - 1))
        else: a = abs(math.sin(math.pi * k * .19)) / k ** (1.55 - .60 * bright); dk = decay * 1.4 / (1 + .28 * (k - 1))
        for c in (0, 1): y[c] += (a * np.sin(2 * np.pi * f0 * k * (1 + (c - .5) * .0011) * math.sqrt(1 + 2e-4 * k * k) * t + (c * .5 + k)) * np.exp(-t / dk)).astype(f32)
    y += filt(rng.standard_normal((2, n)).astype(f32), 'bandpass', (2400, 9000), 1) * np.exp(-t / .0035) * (.05 + .13 * bright)          # the pick
    y *= 1 - np.exp(-t * 1800); return tail(y, 8)


@functools.lru_cache(200)
def piano(m, vel):
    """felt piano: two strings a side, soft hammer, a little key noise, no hard top"""
    f0 = float(mtof(m)); T = 3.4 * (261 / f0) ** .45; n = int(SR * min(6, T * 1.5)); t = np.arange(n, dtype=f32) / SR; y = np.zeros((2, n), f32); r = np.random.default_rng(m)
    for k in range(1, 15):
        fk = f0 * k * math.sqrt(1 + 3.6e-4 * k * k)
        if fk > 9000: break
        a = abs(math.sin(math.pi * k * .125)) * math.exp(-k * (.72 - .30 * vel)) * 2.2; dk = T / (1 + .42 * (k - 1)); e = .72 * np.exp(-t / (dk * .28)) + .28 * np.exp(-t / dk)
        for c in (0, 1):
            for s in (-1, 1): y[c] += (.5 * a * e * np.sin(2 * np.pi * fk * 2 ** ((s * .8 + r.normal(0, .35)) / 1200) * t + r.random() * .6)).astype(f32)
    y *= (np.sin(np.pi / 2 * np.minimum(1, t / .007)) ** 2).astype(f32)
    kn = filt(r.standard_normal(n).astype(f32), 'bandpass', (140, 700)) * np.exp(-t / .028) * (1 - np.exp(-t * 900)); y += kn * .05 * (.5 + vel); return tail(y, 60)


def kick(soft=0.0):
    n = int(SR * .5); t = np.arange(n) / SR; f = 46 + 92 * np.exp(-t / .030) + (1 - soft) * 160 * np.exp(-t / .0055); y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (.15 + .05 * soft))
    y = np.tanh(1.7 * y) * .8 + (1 - soft) * .16 * filt(noise(n), 'bandpass', (1800, 6500)) * np.exp(-t / .0045); y *= 1 - np.exp(-t * 3500); return tail(st(y), 30)


def clap(rich=1.0):
    n = int(SR * .42); t = np.arange(n) / SR; e = sum(np.where(t >= d, np.exp(-(t - d) / .007), 0) for d in (0, .010, .021)) + .75 * np.where(t > .028, np.exp(-(t - .028) / .085), 0)
    return tail(np.stack([filt(noise(n), 'bandpass', (950, 5200)) for _ in (0, 1)]) * e.astype(f32) * .55 * rich, 30)


def snare(big=1.0):
    n = int(SR * .9); t = np.arange(n) / SR; tone = np.sin(2 * np.pi * np.cumsum(220 + 70 * np.exp(-t / .018)) / SR) * np.exp(-t / .13)
    nz = np.stack([filt(noise(n), 'bandpass', (1100, 9500)) for _ in (0, 1)]) * (np.exp(-t / .05) + .4 * np.exp(-t / (.17 * big)))
    return tail((st(tone * .85) + nz * .62) * (1 - np.exp(-t * 2500)), 60).astype(f32)


def hat(open_=0.0, p=0.0):
    n = int(SR * (.09 + .3 * open_)); t = np.arange(n) / SR; x = filt(filt(noise(n), 'highpass', 7200, 4), 'lowpass', 12500, 2) + .10 * filt(sum(np.sign(np.sin(2 * np.pi * f * t + f)) for f in (2371, 3233, 4421, 5377, 6211, 7919)).astype(f32), 'highpass', 7000, 2)
    return tail(st(x * np.exp(-t / (.022 + .10 * open_)) * .5, p), 6)


def shaker(p=0.0): n = int(SR * .11); t = np.arange(n) / SR; return tail(st(filt(noise(n), 'bandpass', (4800, 9800)) * np.sin(np.pi * np.minimum(1, t / .075)) ** 2.4 * .5, p), 6)


def snap(p=0.0):
    n = int(SR * .16); t = np.arange(n) / SR; x = filt(noise(n), 'bandpass', (1500, 2500), 2) * np.exp(-t / .016) * 1.6 + filt(noise(n), 'bandpass', (3000, 7000)) * np.exp(-t / .005) * .5
    return tail(st(x, p), 6)


def tick(f=2600, p=0.0): n = int(SR * .05); t = np.arange(n) / SR; return tail(st((np.sin(2 * np.pi * f * t) * .6 + np.sin(2 * np.pi * f * 1.53 * t) * .35 + .25 * noise(n)) * np.exp(-t / .0055) * .5, p), 4)


def taiko(m=0.0, p=0.0):
    n = int(SR * 1.1); t = np.arange(n) / SR; b = 2 ** ((m + rng.normal(0, .25)) / 12); f = b * (62 + 38 * np.exp(-t / .045))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .30) + .38 * np.sin(2 * np.pi * np.cumsum(f * 1.59) / SR) * np.exp(-t / .13) + .16 * np.sin(2 * np.pi * np.cumsum(f * 2.3) / SR) * np.exp(-t / .07)
    y = np.tanh(1.5 * y) * .75 + filt(noise(n), 'bandpass', (250, 2600)) * np.exp(-t / .020) * .55; return tail(st(y * (1 - np.exp(-t * 3000)), p), 60)


def crash(bright=1.0, dec=1.5):
    n = int(SR * dec * 2.6); t = np.arange(n) / SR; w = np.stack([filt(noise(n), 'bandpass', (2400, 11500)) * np.exp(-t / dec) + .5 * filt(noise(n), 'bandpass', (6000, 12000)) * np.exp(-t / (dec * .4)) for _ in (0, 1)])
    return tail(w * (1 - np.exp(-t * 1200)) * .42 * bright, 200).astype(f32)


def impact(s):
    """the big one: a falling low sine, a dense low crack, a wash of noise"""
    n = int(SR * 3.6); t = np.arange(n) / SR; low = np.sin(2 * np.pi * np.cumsum(33 + 52 * np.exp(-t / .11)) / SR) * np.exp(-t / .85); mid = np.sin(2 * np.pi * np.cumsum(88 + 120 * np.exp(-t / .03)) / SR) * np.exp(-t / .20)
    y = st(np.tanh(1.8 * low) * .8 + .5 * mid) + np.stack([filt(noise(n), 'lowpass', 3200) for _ in (0, 1)]) * (np.exp(-t / .016) * .9 + .22 * np.exp(-t / .22)); y *= 1 - np.exp(-t * 4500)
    w = crash(.75, 1.3); y[:, :min(n, w.shape[1])] += w[:, :n]; return tail(y * s, 400).astype(f32)


# ---------------------------------------------------------------------------------------------------------------- rooms
def room(rt, pre=.018, hi=.34, seed=1, low=170):
    """impulse response: decorrelated noise, five bands that decay at their own rate, a few early reflections"""
    r = np.random.default_rng(seed); n = int(SR * rt * 1.25); t = np.arange(n) / SR; ir = np.zeros((2, n + int(pre * SR)), np.float64); k = int(pre * SR)
    for lo, hz, g, m in ((low, 420, .8, 1.0), (420, 1100, 1.0, .95), (1100, 2800, .85, .78), (2800, 6500, .55, .52), (6500, 14000, .26, hi)):
        sos = signal.butter(2, (lo, hz), 'bandpass', fs=SR, output='sos')
        for c in (0, 1): ir[c, k:] += g * signal.sosfilt(sos, r.standard_normal(n)) * 10 ** (-3 * t / (rt * m)) * (1 - np.exp(-t / .012))
    for _ in range(14): d = int(SR * r.uniform(.006, .075)); c = r.integers(2); ir[c, d] += r.choice([-1, 1]) * .5 * math.exp(-d / SR / .05)
    return ir / np.sqrt((ir ** 2).sum(1).mean())


def conv(x, ir): return signal.fftconvolve(x, ir, axes=-1)[:, :x.shape[1]].astype(f32)


def echo(x, d, fb=.45, n=7, lo=350, hi=5200):
    """ping-pong delay"""
    y = np.zeros_like(x); k = int(d * SR); s = filt(filt(x.mean(0), 'highpass', lo, 1), 'lowpass', hi, 1)
    for i in range(1, n + 1):
        if k * i >= x.shape[1]: break
        c = i % 2; y[c, k * i:] += s[:-k * i] * fb ** i; y[1 - c, k * i:] += s[:-k * i] * fb ** i * .25
    return y


class Mix:
    def __init__(self, dur):
        self.n = int(round(dur * SR)); self.pad = 8 * SR; self.b = {}
    def bus(self, k):
        if k not in self.b: self.b[k] = np.zeros((2, self.n + self.pad), f32)
        return self.b[k]
    def put(self, k, t, x, g=1.0):
        i = int(round(t * SR)); b = self.bus(k)
        if x.ndim == 1: x = np.stack([x, x])
        if i < 0: x = x[:, -i:]; i = 0
        m = min(x.shape[1], b.shape[1] - i)
        if m > 0: b[:, i:i + m] += x[:, :m] * f32(g)


# ---------------------------------------------------------------------------------------------------------------- the players
def late(sd=.0035): return float(np.clip(rng.normal(.0015, sd), -.006, .009))     # nobody plays on the grid to the millisecond
def vel(v, sd=.09): return float(np.clip(v * (1 + rng.normal(0, sd)), 0, 1.4))


def compose(dur, secs, hits, log=print):
    M = Mix(dur); put = M.put; kicks = []; land_at = [h['at'] for h in hits if h['kind'] in ('impact', 'drop')]; breath = [(h['at'], h['to']) for h in hits if h['kind'] == 'breath']
    quiet = lambda t: any(a - .02 <= t < b - .01 for a, b in breath)
    def K(t, g=1.0, soft=0.0, duck=1.0):
        if quiet(t) or t >= dur: return
        put('drum', t, kick(soft), .95 * g); kicks.append((t, duck * min(1, g)))
    def D(bus, t, x, g):
        if not quiet(t) and t < dur: put(bus, t, x, g)
    fcs = []                                                                          # moving cut-off of the pads
    for si, s in enumerate(secs):
        r, e, T0, T1 = s['role'], s['energy'], s['at'], s['end']; nb = len(s['bars']); a, z = FC[r]; k = .7 + .6 * e; fcs += [(T0, a * k), (T1 - .05, z * k)]
        for bi, b in enumerate(s['bars']):
            t0, L = b['at'], b['len']; p = (bi + .5) / nb; q = bi / max(1, nb - 1); half = 4 / len(b['chords']); last = bi == nb - 1
            # ---- harmony: pads, strings bed, bass
            for ci, cn in enumerate(b['chords']):
                tc = t0 + ci * half * BEAT; hold = min(half * BEAT, T1 - tc)
                if hold <= .05: continue
                bass, voic, _ = CH[cn]
                if r == 'end' and bi: continue                                        # one chord, struck once, left to ring
                if r == 'end': hold = max(.8, T1 - tc - 1.6)
                att, rel = dict(open=(.7, 1.6), sunset=(.8, 1.8), roll=(.25, .9), climb=(.05, .6), land=(.05, .6), gate=(.06, .45), end=(.03, 3.2)).get(r, (.25, 1.1)); n = int(SR * (hold + rel))
                env = adsr(n, att, 1.5, .8, hold, rel); pg = dict(open=1.35, approach=.95, land=.95, taxi=.95, gate=.70, sunset=.9, roll=.7, climb=.95, end=1.1)[r]
                for vi, m in enumerate(voic): put('pad', tc, stack(m, n, 6 if r != 'gate' else 4, 11, width=.55 + .1 * vi) * env, .085 * pg)
                if r in ('climb', 'end', 'land') or (r == 'roll' and p > .45):        # upper octave of the bed, wide and airy
                    for m in voic[-2:]: put('pad', tc, stack(m + 12, n, 5, 14, width=1.0) * env, .038 * pg)
                if r in ('open', 'sunset', 'end'):                                    # glass: slow sines high above
                    for m in voic[1:3]: tt = np.arange(n) / SR; put('air', tc, st((np.sin(2 * np.pi * mtof(m + 24) * tt) * (.6 + .4 * np.sin(2 * np.pi * .31 * tt + m))).astype(f32) * env, rng.uniform(-.8, .8)), .010)
                # bass
                sub = bass if bass >= 33 else bass + 12
                if r in ('open', 'sunset', 'end') or (r == 'roll' and p < .2):
                    x = osc(float(mtof(sub)), n, 0, 'soft', 900) * adsr(n, .25 if r != 'end' else .01, 2.5, .7, hold, rel); put('bass', tc, x, .30 if r != 'sunset' else .36)
                else:
                    ln = {'approach': [(i * .5, .42) for i in range(int(half * 2))], 'taxi': [(0, 1.4), (1.5, .4), (2.5, .4), (3, .9)] if half == 4 else [(0, .9), (1.5, .4)],
                          'land': [(0, .9), (1, .45), (1.5, .45), (2.5, .45), (3, .45), (3.5, .45)] if half == 4 else [(0, .9), (1, .45), (1.5, .45)],
                          'gate': [(0, .30), (.75, .22), (1.5, .35)], 'roll': [(i * (.5 if p < .6 else .25), .40 if p < .6 else .2) for i in range(int(half * (2 if p < .6 else 4)))],
                          'climb': [(0, 1.4), (1.5, .45), (2, .9), (3, .45), (3.5, .45)] if half == 4 else [(0, .95), (1, .45), (1.5, .45)]}[r]
                    for i, (bt, bl) in enumerate(ln):
                        tb = tc + bt * BEAT
                        if tb >= T1 - .03 or quiet(tb): continue
                        m = sub + (12 if (r == 'gate' and i == 2) or (r == 'climb' and bt == 3.5) else 0); nn = int(SR * (bl * BEAT + .12)); ev = adsr(nn, .004, .16, .62, bl * BEAT, .12)
                        g = dict(approach=.34 + .16 * q, taxi=.42, land=.52, gate=.50, roll=.30 + .24 * p, climb=.56)[r] * vel(1, .06); f0 = float(mtof(m))
                        x = osc(f0, nn, 0, 'soft', 700) * .85; hz = stack(m + 12, nn, 3, 9, width=0, kind='saw', drift=0).mean(0); bc = dict(approach=500 + 900 * q, gate=1500, roll=500 + 1700 * p, climb=1900, land=1500, taxi=1000)[r]
                        hz = mlp(hz, bc * (.35 + .65 * np.exp(-np.linspace(0, bl * BEAT + .12, 40) / .12)), .9, 2); put('bass', tb + (0 if bt == 0 else late(.002)), np.tanh(1.3 * (x + .42 * hz)) * ev, g * .62)
            # ---- melody and figures
            chord_at = lambda beat: CH[b['chords'][min(len(b['chords']) - 1, int(beat / half))]]
            if r in ('open', 'approach', 'taxi', 'sunset', 'end'):
                pg = dict(open=.95, approach=.52, taxi=.75, sunset=.72, end=.9)[r]
                for bt, bl, m in b['melody']:
                    tn = t0 + bt * BEAT
                    if tn < T1 - .2: put('piano', tn + late(.006), piano(m + (12 if r in ('sunset', 'end') else 0), round(min(1, .45 + .4 * e + (.12 if bt in (0, 2) else 0)), 1)), .30 * pg * vel(1))
                if r in ('open', 'taxi'):                                             # left hand: broken chord in eighths
                    v = chord_at(0)[1]; pat = [0, 1, 2, 3, 2, 1, 2, 1] if len(v) > 3 else [0, 1, 2, 1] * 2
                    for i, vi in enumerate(pat):
                        if t0 + i * BEAT / 2 < T1 - .1: put('piano', t0 + i * BEAT / 2 + late(.007), piano(v[vi] - (12 if i == 0 else 0), .4 if i % 4 else .5), .15 * pg * vel(1, .15))
            if r in ('land', 'climb'):
                n2 = r == 'climb'; gg = 1.0 if n2 else .62
                for bt, bl, m in b['melody']:
                    tn = t0 + bt * BEAT; ln = min(bl * BEAT, T1 - tn)
                    if ln < .08: continue
                    n = int(SR * (ln + .5)); ev = adsr(n, .05, .5, .82, ln * .97, .42); sw = 1 + .10 * np.sin(np.pi * np.minimum(1, np.arange(n) / SR / ln))
                    for oc, g in (((0, 1.0), (12, .42)) if n2 else ((0, 1.0), (12, .35))): put('string', tn + late(.003), stack(m + oc, n, 7, 13, 7, .8) * ev * sw, .135 * g * gg)
                    voic = chord_at(bt)[1]; low = max([v + o for v in voic for o in (-12, 0, 12) if 3 <= m - v - o <= 9], default=None)   # second voice: the next chord note a third to a sixth below
                    if low and bl >= 1: put('string', tn + late(.003), stack(low, n, 6, 12, 6, .9) * ev, .080 * gg)
                    if n2:                                                            # horns an octave below, opening with every note
                        h = stack(m - 12, n, 5, 8, 4, .35) + .6 * stack(m - 12, n, 2, 3, 0, .1, 'square'); br = 420 + 2300 * np.minimum(1, np.linspace(0, ln + .5, 60) / .10) * (.55 + .45 * np.exp(-np.linspace(0, ln + .5, 60) / .5))
                        put('brass', tn + late(.003), mlp(h, br, .85, 4) * adsr(n, .035, .6, .75, ln * .95, .3), .17)
                    put('piano', tn, piano(m + 12, 1.0 if n2 else .8), .15 * gg); put('pluck', tn, pluck(m + 12, int(SR * 1.2), .8, .5), .035 * gg)
            if r == 'gate':
                for bt, bl, m in b['melody']:                                         # the riff: mallet and short string together, slightly swung
                    i = round(bt * 4); tn = t0 + i * STEP + (STEP * .10 if i % 2 else 0) + late(.003); v = vel(1.0 if i in (0, 8) else .78, .10)
                    if tn < T1 - .05 and not quiet(tn): put('pluck', tn, pluck(m, int(SR * .9), 1.0, .20), .26 * v); put('pluck', tn, pluck(m + 12, int(SR * .7), 1, .16, 'mallet'), .20 * v)
                    if e > .55 and bi >= nb / 2 and tn < T1 - .05: put('pluck', tn, pluck(m - 12, int(SR * .6), .8, .16), .15 * v)
                for i in (2, 6, 10, 14):                                              # short off-beat chords
                    tn = t0 + i * STEP; v = chord_at(i / 4)[1]
                    if tn < T1 - .05: [put('stab', tn + late(.003), stack(m + 12, int(SR * .22), 3, 9, width=.8) * adsr(int(SR * .22), .004, .06, .25, .09, .1), .095) for m in v[:4]]
            if r in ('approach', 'land', 'climb', 'taxi') or (r == 'open' and last):  # running figure in sixteenths
                lvl = dict(approach=.05 + .10 * q, land=.12, climb=.13, taxi=.06, open=.03)[r] * (.6 + .5 * e); shp = [0, 2, 1, 3, 2, 4, 3, 1] if r != 'climb' else [0, 2, 3, 4, 2, 3, 1, 4]
                for i in range(16 if r != 'taxi' else 8):
                    tn = t0 + i * STEP * (1 if r != 'taxi' else 2); v = chord_at(tn / BEAT - t0 / BEAT)[1]; m = (v + [v[0] + 12, v[1] + 12])[shp[i % 8] % (len(v) + 2)] + 12
                    if tn < T1 - .04 and not quiet(tn): put('arp', tn + late(.002), pluck(m, int(SR * .7), .7 + .4 * q, .17), lvl * vel(1.15 if i % 4 == 0 else .8, .12))
            if r == 'roll':                                                           # short strings on the chord, eighths, then sixteenths, louder and louder
                v = chord_at(0)[1]; dv = 2 if p < .42 else 4; pat = [0, 2, 1, 2, 3, 2, 1, 2] if len(v) > 3 else [0, 1, 2, 1] * 2
                for i in range(4 * dv):
                    tn = t0 + i * BEAT / dv
                    if tn >= T1 - .03 or quiet(tn): continue
                    m = v[pat[i % 8] % len(v)]; n = int(SR * .24); g = (.055 + .11 * ((tn - T0) / max(.1, T1 - T0)) ** 1.2) * (1.3 if i % dv == 0 else .85)
                    for oc, og in ((0, 1.0), (12, .2 + .6 * p)): put('short', tn + late(.003), stack(m + oc, n, 5, 10, width=.7) * adsr(n, .006, .07, .28, .10, .11), g * og * vel(1))
            # ---- rhythm
            fill = last and s.get('next') in ('climb', 'land', 'gate') and r != 'roll'
            for i in range(16):
                tn = t0 + i * STEP; on = i % 4 == 0; bt = i / 4
                if tn >= T1 - .02: break
                acc = tn if on else tn + late(.0025)
                if r == 'approach':
                    if on and (q >= .4 or nb < 3): K(tn, .45 + .35 * q, .7, .6)
                    if q > .15 or nb < 3: D('hat', acc, shaker(.35 if i % 2 else -.25), (.09 + .10 * q) * vel(1.3 if i % 4 == 2 else .7, .15))
                    if i == 8 and q > .3: D('drum2', tn, taiko(0, -.2), .28)
                elif r == 'land':
                    if i in (0, 6, 8, 14) if bi % 2 else i in (0, 8, 10): K(tn, .95 if i in (0, 8) else .7, 0)
                    if i in (4, 12): D('drum', tn, clap(), .55); D('drum', tn, snare(.6), .28)
                    if i % 2 == 0: D('hat', acc, hat(.5 if i % 4 == 2 else 0, .2), .30 * vel(1 if i % 4 == 2 else .65))
                    if i % 2: D('hat', acc, hat(0, -.3), .10 * vel(1))
                elif r == 'taxi':
                    if i in (0, 10): K(tn, .55, .6, .6)
                    if i in (4, 12): D('drum', acc, snap(.15), .40)
                    if i % 2 == 0: D('hat', acc, shaker(.3), .13 * vel(1, .2))
                elif r == 'gate':
                    if last and i >= 12 and s.get('next') in ('sunset', 'end'): continue                   # one beat of air before the dark
                    if on: K(tn, .80, .25, .8)
                    if i in (4, 12): D('drum', tn, snap(.1), .60); D('drum', tn, clap(.8), .30)
                    sw = STEP * .10 if i % 2 else 0; D('hat', tn + sw + late(.002), shaker(-.3 if i % 2 else .3), .17 * vel(1.3 if i % 4 == 2 else .75, .15))
                    if i % 4 == 2: D('hat', acc, hat(.35, .15), .22)
                    if i in (3, 7, 11, 15) or bi % 4 == 3: D('hat', tn + sw, tick(2600 if i % 8 < 4 else 2100, -.5 if i % 2 else .5), .10 * vel(1))
                elif r == 'sunset':
                    if i in (0, 3): D('drum2', tn, kick(1.0), .34 if i == 0 else .20)                      # a heart, far away
                elif r == 'roll':
                    u = (tn - T0) / max(.1, T1 - T0); pat = (0, 10) if u < .25 else (0, 6, 10) if u < .5 else (0, 3, 6, 8, 11, 14) if u < .75 else range(0, 16, 2) if u < .9 else range(16)
                    if i in pat: D('drum2', acc if i else tn, taiko([0, 3, 0, 5][i % 4] if i else -2, .5 * (-1) ** i), (.34 + .46 * u) * vel(1.15 if on else .72, .1))
                    if on and u > .5: K(tn, .5 + .4 * u, .3, .7)
                    if u > .35 and (i % 2 == 0 or u > .7): D('hat', acc, shaker(.4 if i % 4 else -.4), (.06 + .16 * u) * vel(1, .15))
                    if u > .72: D('drum', acc, snare(.5), .05 + .30 * (u - .72) / .28 * (1.2 if on else .8))
                elif r == 'climb':
                    drive = bi >= 4 and nb > 5
                    if (on if drive else i in ((0, 10) if bi % 2 == 0 else (0, 6, 10))): K(tn, 1.0 if i in (0, 10) else .85)
                    if i in ((4, 12) if drive else (8,)): D('drum', tn, snare(1.2), .70 if not drive else .52); D('drum', tn, clap(1.1), .45)
                    if i in (0, 6, 14): D('drum2', tn, taiko(-2 if i == 0 else 2, .4 * (-1) ** i), .40 if i == 0 else .26)
                    if i % 2 == 0: D('hat', acc, hat(.6 if i % 4 == 2 else .1, .2), .32 * vel(1 if i % 4 == 2 else .7))
                    if i % 2 and drive: D('hat', acc, shaker(-.35), .20 * vel(1))
                if fill and i >= 12 and r not in ('gate',): D('drum2', tn, taiko([0, 2, 4, 7][i - 12], [-.5, .5, -.3, .3][i - 12]), (.24 + .06 * (i - 12)) * (.45 + .6 * e))
            if r in ('climb', 'land') and bi % 4 == 0 and not any(abs(t0 - h) < .05 for h in land_at): D('crash', t0, crash(.8, 1.2), .30)
            if r == 'end' and bi == 0: D('drum', t0, kick(.3), .6); D('drum2', t0, taiko(-3), .4); D('crash', t0, crash(.6, 1.6), .22); kicks.append((t0, .5))
        log(f"  {s['name']:<12} {r:<9} {T0:7.3f} - {T1:7.3f}  {nb} bars")
    for h in hits:
        t, g, kd = h['at'], h['strength'], h['kind']
        if kd == 'impact': put('hit', t, impact(1.0), .80 * g); kicks.append((t, 1.0))
        elif kd == 'drop':
            n = int(SR * 2.4); tt = np.arange(n) / SR; x = np.sin(2 * np.pi * np.cumsum(31 + 92 * np.exp(-tt / .5)) / SR) * np.exp(-tt / .8) * (1 - np.exp(-tt * 2500)); x = np.tanh(2.2 * x)
            nz = mlp(np.stack([noise(n), noise(n)]), 9000 * np.exp(-np.linspace(0, 2.4, 200) / .45) + 120, .9, 2) * np.exp(-tt / .6); x += .9 * np.sin(2 * np.pi * np.cumsum(95 + 260 * np.exp(-tt / .012)) / SR) * np.exp(-tt / .045); put('hit', t, st(x * .7) + nz * .22, .75 * g); kicks.append((t, .9))
        elif kd == 'swell':                                                             # runs backwards into its cue
            L = float(h.get('len', 1.5)); n = int(SR * L); u = np.linspace(0, 1, n); x = np.stack([filt(noise(n), 'bandpass', (2000, 10500)) for _ in (0, 1)]) * .32 * u ** 3.2
            sc = next((s for s in secs if s['at'] - .05 <= t < s['end'] - .05), secs[-1]); v = CH[sc['bars'][0]['chords'][0]][1]
            for m in v: x += stack(m + 12, n, 4, 14) * .05 * u ** 2.4
            put('hit', t - L, tail(x.astype(f32), 5), .62 * g)
        elif kd == 'riser':
            t2 = h['to']; n = int(SR * max(.5, t2 - t)); u = np.linspace(0, 1, n); x = np.stack([noise(n), noise(n)]); hpf = x - mlp(x, 200 * 18 ** np.linspace(0, 1, 400), .7, 2); x = mlp(hpf, 700 * 16 ** np.linspace(0, 1, 400), 1.3, 2) * .16 * u ** 2.0
            for m in (57, 64, 69):                                                    # A, E and A sliding up one octave, trembling faster and faster
                for c in (-9, 0, 9): x += st(osc(mtof(m) * 2 ** (u ** 1.7 + c / 1200), n, rng.random(), top=12000), c / 9 * .8) * .030 * u ** 1.8
            tr = np.cumsum(np.where(u < .5, 2, np.where(u < .8, 4, 8)) / BEAT) / SR; x *= 1 - (.15 + .45 * u) * (.5 + .5 * np.cos(2 * np.pi * tr)); put('hit', t, tail(x.astype(f32), 12), 1.0 * g)
    return M, kicks, fcs


def section_gain(secs, dur, n, x, hits):
    """rides the faders: brings every section to the loudness its energy asks for (a mixing engineer's first pass)"""
    pts = [];
    for s in secs:
        a, b = int(s['at'] * SR), int(min(s['end'], dur) * SR); e = s['energy']; want = -27 + 13.5 * e ** .8; seg = x[:, a:b].copy()
        for h in hits:
            if h['kind'] == 'breath': i, j = int(h['at'] * SR) - a, int(h['to'] * SR) - a; seg = np.concatenate([seg[:, :max(0, i)], seg[:, max(0, j):]], 1) if j > 0 and i < seg.shape[1] else seg
        have = loudness(seg)[0] if seg.shape[1] > SR else want; pts.append((s['at'], s['end'], float(np.clip(want - have, -12, 12)), s['role'], have))
    g = np.zeros(n, f32); t = np.arange(n) / SR; xs, ys = [], []
    for i, (a, b, d, r, _) in enumerate(pts): xs += [a + (.02 if i else 0), max(a + .1, b - .30)]; ys += [d, d]
    return np.interp(t, xs, ys).astype(f32), pts


# ---------------------------------------------------------------------------------------------------------------- mixing and mastering
KW = [signal.tf2sos([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585]), signal.tf2sos([1, -2, 1], [1, -1.99004745483398, .99007225036621])]


def loudness(x):
    """BS.1770-4 at 48 kHz: integrated, momentary curve (400 ms, every 100 ms)"""
    y = np.asarray(x, np.float64)
    for s in KW: y = signal.sosfilt(s, y, axis=-1)
    c = np.concatenate([[0], np.cumsum((y ** 2).sum(0))]); w, h = int(.4 * SR), int(.1 * SR); i = np.arange(0, max(1, x.shape[1] - w + 1), h); p = (c[np.minimum(i + w, x.shape[1])] - c[i]) / w; m = -.691 + 10 * np.log10(p + 1e-12)
    g = p[m > -70]
    if not len(g): return -99.0, m
    r = -.691 + 10 * np.log10(g.mean()) - 10; g = p[(m > -70) & (m > r)]; return float(-.691 + 10 * np.log10(g.mean())), m


def true_peak(x): return float(20 * np.log10(np.abs(signal.resample_poly(np.asarray(x, np.float64), 4, 1, axis=-1)).max() + 1e-12))


def glide(d, a, r):
    """attack / release smoothing of a gain-reduction curve in dB, at 1 kHz"""
    ka, kr = math.exp(-1 / (1000 * a)), math.exp(-1 / (1000 * r)); y = np.empty_like(d); s = 0.0
    for i, v in enumerate(d.tolist()): k = ka if v < s else kr; s = v + (s - v) * k; y[i] = s
    return y


def compress(x, thr, ratio, att, rel, knee=6, side_hp=90):
    s = filt(x, 'highpass', side_hp, 1); h = SR // 1000; m = x.shape[1] // h; e = np.sqrt((s[:, :m * h].reshape(2, m, h) ** 2).mean((0, 2)) + 1e-12); L = 20 * np.log10(e); o = L - thr
    gr = np.where(o <= -knee / 2, 0, np.where(o >= knee / 2, o, (o + knee / 2) ** 2 / (2 * knee))) * (1 / ratio - 1); g = glide(gr, att, rel); return x * db(np.interp(np.arange(x.shape[1]), np.arange(m) * h, g)).astype(f32), g


def limit(x, ceil_db, look=.004, rel=.09):
    """look-ahead limiter on the four times oversampled peak"""
    c = float(db(ceil_db)); pk = np.abs(signal.resample_poly(np.asarray(x, np.float64), 4, 1, axis=-1)).max(0)[:x.shape[1] * 4].reshape(-1, 4).max(1); h = 24; m = -(-len(pk) // h); pk = np.pad(pk, (0, m * h - len(pk))).reshape(m, h).max(1)
    need = np.minimum(1, c / np.maximum(pk, 1e-9)); w = int(look * SR / h); from scipy.ndimage import minimum_filter1d, uniform_filter1d
    g = minimum_filter1d(need, 2 * w + 1); k = math.exp(-h / SR / rel); s = 1.0; o = np.empty_like(g)
    for i, v in enumerate(g.tolist()): s = v if v < s else v + (s - v) * k; o[i] = s
    o = np.minimum(uniform_filter1d(o, w), 1)                                          # the minimum reaches further than the average: the gain is down before the peak comes
    return (x * np.interp(np.arange(x.shape[1]), np.arange(m) * h + h / 2, o)).astype(f32), 20 * np.log10(o.min())


def bell(x, f, g, q):
    A = 10 ** (g / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / (2 * q); c = np.cos(w); a0 = 1 + al / A; return signal.sosfilt([[(1 + al * A) / a0, -2 * c / a0, (1 - al * A) / a0, 1, -2 * c / a0, (1 - al / A) / a0]], x, axis=-1).astype(f32)


def shelf(x, f, g, high=True):
    A = 10 ** (g / 40); w = 2 * np.pi * f / SR; c, s = np.cos(w), np.sin(w); al = s / 2 * math.sqrt(2); k = 1 if high else -1; r = 2 * math.sqrt(A) * al
    b = [A * ((A + 1) + k * (A - 1) * c + r), -k * 2 * A * ((A - 1) + k * (A + 1) * c), A * ((A + 1) + k * (A - 1) * c - r)]; a = [(A + 1) - k * (A - 1) * c + r, k * 2 * ((A - 1) - k * (A + 1) * c), (A + 1) - k * (A - 1) * c - r]
    return signal.sosfilt([[v / a[0] for v in b] + [1, a[1] / a[0], a[2] / a[0]]], x, axis=-1).astype(f32)


def mono_low(x, f=130):
    """everything below f goes to the middle: the side signal is high-passed"""
    m, s = (x[0] + x[1]) / 2, (x[0] - x[1]) / 2; s = filt(filt(s, 'highpass', f, 4), 'highpass', 60, 2); return np.stack([m + s, m - s])


def master(x, target=LUFS, ceil_db=CEIL, glue=True):
    x = filt(x, 'highpass', 27, 2); gr = np.zeros(1)
    if glue: x = x * f32(db(-18 - loudness(x)[0])); x, gr = compress(x, -17, 1.8, .025, .20)
    x = mono_low(x); g = target - loudness(x)[0]; lim = 0.0
    for _ in range(6):                                                                # louder until the target is met behind the limiter
        up = signal.resample_poly(x * f32(db(g)), 2, 1, axis=-1); k = 1.12; up = np.where(np.abs(up) > .5, np.sign(up) * (.5 + np.tanh((np.abs(up) - .5) * k) / k), up)   # only the tops are rounded
        y, lim = limit(signal.resample_poly(up, 1, 2, axis=-1)[:, :x.shape[1]], ceil_db); d = target - loudness(y)[0]
        if abs(d) < .03: break
        g += d
    return y, dict(glue_db=round(float(gr.min()), 1), limiter_db=round(float(lim), 1))


# presence by the part of the piece: dB of the band round 4 kHz that is added to itself, share of new overtones of the players, share of the overtones of bass and drums (phones play nothing below 300 Hz:
# the ear puts the low note back when it hears its overtones). Loud parts have enough of their own
PRES = dict(open=(3.0, .55, .5), approach=(4.0, 1.0, .9), land=(2.0, .9, .7), taxi=(4.0, 1.0, .9), gate=(3.0, 1.2, .9), sunset=(1.5, .35, .7), roll=(4.5, 1.2, 2.6), climb=(0, .5, .6), end=(.5, .25, .6))


def overtones(x, lo, hi, out_lo, out_hi, slow=.12):
    """second and third harmonics of the band lo..hi, as loud as the band is: a bent curve at the level of the moment, so quiet notes get as much as loud ones"""
    s = filt(x, 'bandpass', (lo, hi), 2); h = SR // 1000; m = s.shape[1] // h; e = np.sqrt((s[:, :m * h].reshape(2, m, h) ** 2).mean((0, 2)) + 1e-10); e = np.maximum(ndimage_max(e, int(1000 * .02)), 1e-4); e = signal.lfilter([1 - math.exp(-1 / (1000 * slow))], [1, -math.exp(-1 / (1000 * slow))], e); e = np.maximum(e, 1e-4)
    E = np.interp(np.arange(s.shape[1]), np.arange(m) * h, e).astype(f32); u = np.clip(s / (2.2 * E), -1.6, 1.6); return filt(E * (.9 * u * u + 1.1 * u * np.abs(u)), 'bandpass', (out_lo, out_hi), 2)


def ndimage_max(e, w):
    from scipy.ndimage import maximum_filter1d
    return maximum_filter1d(e, w)


def mixdown(M, kicks, fcs, hits, secs, dur, log=print, stems=None):
    N = M.n + M.pad; T = np.arange(N) / SR; duck = np.zeros(N, f32); nd = int(SR * .6); shp = np.exp(-np.arange(nd) / SR / .13).astype(f32) * (1 - np.exp(-np.arange(nd) / SR / .003)).astype(f32)
    for t, g in kicks: i = int(t * SR); m = min(nd, N - i); m > 0 and np.maximum(duck[i:i + m], shp[:m] * g, out=duck[i:i + m])
    B = M.bus; xs, ys = zip(*fcs); cut = np.exp(np.interp(np.arange(0, N, 96) / SR, xs, np.log(ys))) * (1 + .13 * np.sin(2 * np.pi * .071 * np.arange(0, N, 96) / SR) + .07 * np.sin(2 * np.pi * .173 * np.arange(0, N, 96) / SR + 1))
    b = {}
    pad = filt(mlp(B('pad'), cut, .85, 4), 'highpass', 130, 2); k = int(.011 * SR); ch = np.zeros_like(pad); mod = (k + .0025 * SR * np.sin(2 * np.pi * .23 * T)); ix = np.clip(np.arange(N) - mod, 0, N - 1); i0 = ix.astype(int); fr = (ix - i0).astype(f32); i1 = np.minimum(i0 + 1, N - 1)
    for c in (0, 1): s = pad[1 - c]; ch[c] = s[i0] * (1 - fr) + s[i1] * fr           # slow chorus, crossed over
    b['pad'] = (pad + .35 * ch) * (1 - .50 * duck)
    b['air'] = B('air'); b['piano'] = shelf(B('piano'), 3800, -2); b['bass'] = B('bass') * (1 - .60 * duck); b['arp'] = filt(B('arp'), 'highpass', 260, 1) * (1 - .28 * duck); b['pluck'] = B('pluck') * (1 - .15 * duck)
    b['stab'] = filt(filt(B('stab'), 'highpass', 300, 2), 'lowpass', 4200, 1) * (1 - .35 * duck); s = filt(filt(B('string'), 'highpass', 190, 2), 'lowpass', 6800, 2); b['string'] = bell(bell(s, 420, 1.5, 1), 2700, 2.0, 1.1) * (1 - .20 * duck)
    b['brass'] = bell(filt(B('brass'), 'highpass', 110, 1), 1200, 1.5, .9) * (1 - .22 * duck); b['short'] = bell(filt(filt(B('short'), 'highpass', 170, 2), 'lowpass', 7200, 1), 2300, 2, 1); b['drum'] = B('drum'); b['drum2'] = B('drum2'); b['hat'] = B('hat'); b['crash'] = B('crash'); b['hit'] = B('hit')
    lvl = dict(pad=-2.0, air=0, piano=1.0, bass=-3.0, arp=0, pluck=0, stab=-1, string=1.5, brass=-.5, short=4, drum=-1.5, drum2=-1, hat=0, crash=-3, hit=-1.5)
    for k in b: b[k] = b[k] * f32(db(lvl[k]))
    dl = echo(b['arp'] * 1.3 + b['pluck'] * 1.0 + b['stab'] * .6 + b['piano'] * .30, 3 * STEP) * (1 - .3 * duck)
    hall = conv(b['pad'] * .30 + b['air'] * .9 + b['piano'] * .55 + b['string'] * .42 + b['brass'] * .36 + b['short'] * .30 + b['arp'] * .28 + b['pluck'] * .22 + dl * .5 + b['drum2'] * .34 + b['hit'] * .30 + b['crash'] * .25, room(3.4, .028, seed=3))
    small = conv(b['drum'] * .20 + b['stab'] * .3 + b['pluck'] * .22 + b['hat'] * .12 + b['short'] * .18 + b['drum2'] * .12, room(.9, .008, .5, seed=5, low=260))
    pv = [np.interp(T, [t for z in secs for t in (z['at'] + .05, max(z['at'] + .1, z['end'] - .4))], [PRES[z['role']][i] for z in secs for _ in (0, 1)]).astype(f32) for i in (0, 1, 2)]
    tops = overtones(b['piano'] * 1.1 + b['pad'] * .55 + b['arp'] * .8 + b['pluck'] * .7 + b['string'] * .5, 900, 3200, 2600, 7800) * pv[1]; lows = (overtones(b['bass'], 45, 190, 210, 1500) * .85 + overtones(b['drum'] + 1.2 * b['drum2'] + .5 * b['hit'], 50, 260, 260, 2600, .05) * .55) * pv[2]; b['tops'] = tops * f32(1.7); b['lows'] = lows * f32(2.6)
    b['echo'] = dl; b['hall'] = shelf(filt(hall, 'highpass', 160, 1), 6000, -2) * f32(.55) * (1 - .28 * duck); b['room'] = small * f32(.55)
    x = sum(b.values()); gate = np.ones(N, f32)
    ride, pts = section_gain(secs, dur, N, x, hits); x = x * db(ride).astype(f32); hush = np.ones(N, f32)
    for h in hits:                                                                    # the breath: everything stops, the room included, and is back on the cue to the sample
        if h['kind'] == 'breath':
            i, j = int(h['at'] * SR), int(round(h['to'] * SR)); d = 10 ** (-(18 + 24 * h['strength']) / 20); f = int(.10 * SR); hush[i:j] = np.minimum(hush[i:j], d); u = np.linspace(0, np.pi, f); hush[i:i + f] = d + (1 - d) * (.5 + .5 * np.cos(u)); hush[j - 48:j] = np.linspace(d, 1, 48)
    x = (x * hush)[:, :M.n]; fo = int(min(2.2, dur * .05) * SR); u = np.linspace(0, np.pi, fo); x[:, -fo:] *= (.5 + .5 * np.cos(u)).astype(f32) ** 1.3; x[:, :480] *= np.linspace(0, 1, 480, dtype=f32)
    pr = pv[0][:M.n]; x = x + filt(x, 'bandpass', (2700, 6200), 1) * (db(pr) - 1).astype(f32)      # (presence, by the part of the piece)
    if stems:
        for k, v in b.items(): write(f'{stems}/{k}.wav', (v[:, :M.n] * db(ride[:M.n]) * .5))
    x = shelf(bell(bell(shelf(x, 85, -1.5, False), 310, -1.5, .8), 3200, 1.5, .7), 11000, -2.5); y, info = master(x); info['ride_db'] = {s['name']: round(p[2], 1) for s, p in zip(secs, pts)}; log('  master', info)
    return y, info, b, ride


# ---------------------------------------------------------------------------------------------------------------- aircraft sounds
def bands(n, *bs): return sum(g * filt(noise(n), 'bandpass', (lo, hi), 1) for lo, hi, g in bs)
def curve(n, pts): return np.interp(np.arange(n) / SR, [p[0] for p in pts], [p[1] for p in pts])
def smooth(x, ms): k = max(1, int(SR * ms / 1000)); return signal.fftconvolve(np.pad(x, (k, k), 'edge'), np.hanning(k + 2)[1:-1] / np.hanning(k + 2).sum(), 'same')[k:-k]


def pan_move(x, p0, p1, prof=None):
    n = len(x); u = np.linspace(0, 1, n) if prof is None else prof; p = np.clip(p0 + (p1 - p0) * u, -1, 1); a = (p + 1) * np.pi / 4; k = np.arange(n) - (p * .5 + .5) * .0005 * SR; k2 = np.arange(n) - (.5 - p * .5) * .0005 * SR
    return np.stack([np.interp(k, np.arange(n), x) * np.cos(a), np.interp(k2, np.arange(n), x) * np.sin(a)]).astype(f32) * 1.4142          # level and a little time between the ears


def buzz(n, f, k=24, tilt=.9):
    """the saw-tooth fan tone of a big engine at high power: harmonics of the shaft, uneven like real blades"""
    p = np.cumsum(f) / SR; r = np.random.default_rng(7); return sum(r.uniform(.3, 1) / j ** tilt * np.sin(2 * np.pi * (j * p + r.random())) for j in range(3, k)).astype(f32)


def sound(kind, L, h):
    """one aircraft sound, mono or stereo, and where in it the cue lies (seconds)"""
    p0, p1 = h.get('pan', [-.6, .6] if kind in ('pass', 'roar') else [0, 0])
    if kind == 'pass':                                                                # flies past the microphone: whine before, rumble after, the comb of the ground echo sweeping through
        n = int(SR * L); t = np.arange(n) / SR - L * .5; w = L * .11; near = 1 / np.sqrt(1 + (t / w) ** 2); s = np.tanh(t / (w * 1.6)); dop = 1 / (1 + .19 * s); x = noise(n)
        rum = filt(bands(n, (60, 500, 1.3), (300, 1800, .6)), 'lowpass', 2600) * (.35 + .65 * smooth((s > -.2) * 1.0, 500)); his = filt(x, 'bandpass', (1200, 7000), 1) * near ** 1.2 * .5; ph = np.cumsum(dop) / SR
        fan = sum(a * np.sin(2 * np.pi * f * ph + 3 * np.sin(2 * np.pi * r * t)) for f, a, r in ((1180, .10, .7), (2360, .05, 1.1), (1310, .05, .5))) * (.25 + .75 * smooth((s < .1) * 1.0, 400)); y = (rum + his + fan * near ** .3) * near ** 1.25
        dly = (1.2 + 6.5 * (1 - near)) / 1000 * SR; y = y + .55 * np.interp(np.arange(n) - dly, np.arange(n), y); return pan_move(y, p0, p1, .5 + .5 * s), L * .5
    if kind == 'touch':                                                               # two bogies of tyres, a moment apart
        n = int(SR * 1.5); t = np.arange(n) / SR; y = np.zeros((2, n), f32)
        for d, p, g in ((0, -.25, 1), (.055, .3, .85)):
            i = int(d * SR); m = n - i; u = t[:m]; f = 760 + 520 * np.exp(-u / .09); sq = (np.sin(2 * np.pi * np.cumsum(f * (1 + .02 * filt(noise(m), 'lowpass', 60))) / SR) * .35 + filt(noise(m), 'bandpass', (700, 2600), 1) * .9) * np.exp(-u / .10) * (1 - np.exp(-u * 500))
            th = np.sin(2 * np.pi * np.cumsum(48 + 45 * np.exp(-u / .03)) / SR) * np.exp(-u / .11) * .9; y[:, i:] += st(sq + th, p) * g
        rl = filt(noise(n), 'lowpass', 260) * (1 - np.exp(-t / .1)) * np.exp(-t / .55) * 1.1; return y + st(rl), 0
    if kind == 'reverse':                                                             # thrust reversers: swells, holds, falls
        n = int(SR * L); u = min(1.1, L * .3); d = min(1.6, L * .35); e = smooth(curve(n, [(0, .05), (u, 1), (L - d, .9), (L, 0)]), 200); f = curve(n, [(0, 24), (u, 37), (L - d, 35), (L, 20)]); x = bands(n, (50, 420, 1.5), (300, 1500, .8), (1500, 5000, .25))
        fl = 1 + .22 * filt(noise(n), 'lowpass', 9) * 6; return pan_move((x * np.clip(fl, .4, 1.6) + .10 * buzz(n, f)) * e ** 1.4, p0, p1), 0
    if kind == 'spool':                                                               # an engine runs down
        n = int(SR * L); f = 1500 * np.exp(-np.arange(n) / SR / (L * .55)) + 180; p = np.cumsum(f) / SR; x = (np.sin(2 * np.pi * p) * .30 + .16 * np.sin(2 * np.pi * 2.02 * p) + .1 * np.sin(2 * np.pi * .5 * p)) + mlp(noise(n), f * 1.4, .8, 2) * .5
        return pan_move(x * smooth(curve(n, [(0, 0), (.25, 1), (L, 0)]), 120) ** 1.2, p0, p1), 0
    if kind == 'start':                                                               # an engine starts: air, a rising whine, light-off
        n = int(SR * L); u = np.linspace(0, 1, n); f = 120 + 1750 * (1 / (1 + np.exp(-7 * (u - .48)))) ** 1.2; p = np.cumsum(f * (1 + .003 * np.sin(2 * np.pi * 3.1 * u * L))) / SR
        x = (np.sin(2 * np.pi * p) * .28 + .15 * np.sin(2 * np.pi * 1.51 * p + 1) + .10 * np.sin(2 * np.pi * 2.98 * p)) * u ** .7 + filt(noise(n), 'bandpass', (900, 5000), 1) * .22 * np.exp(-((u - .25) / .25) ** 2) + bands(n, (45, 260, 1.4)) * smooth((u > .42) * 1.0, 700) * .8
        return pan_move(x * smooth(curve(n, [(0, 0), (.3, .8), (L * .8, 1), (L, 0)]), 200), p0, p1), 0
    if kind == 'bridge':                                                              # electric drive of a jet bridge: hum, gear whine, rubber wheels
        n = int(SR * L); t = np.arange(n) / SR; e = smooth(curve(n, [(0, 0), (.18, 1), (L - .25, 1), (L, 0)]), 80); f = 372 * smooth(curve(n, [(0, .35), (.35, 1), (L - .3, 1), (L, .4)]), 120) * (1 + .006 * np.sin(2 * np.pi * 1.7 * t)); p = np.cumsum(f) / SR
        x = sum(a * np.sin(2 * np.pi * k * p + k) for k, a in ((1, .30), (2, .16), (3, .11), (5, .05))) + sum(a * np.sin(2 * np.pi * 100 * k * t) for k, a in ((1, .3), (2, .22), (3, .1))) + filt(noise(n), 'bandpass', (90, 700), 1) * .35; return pan_move(x * e * (1 + .12 * np.sin(2 * np.pi * 7.3 * t)), p0, p1), 0
    if kind == 'dock':                                                                # rubber bellows meet the fuselage
        n = int(SR * .8); t = np.arange(n) / SR; return pan_move(np.sin(2 * np.pi * np.cumsum(70 + 40 * np.exp(-t / .02)) / SR) * np.exp(-t / .10) + filt(noise(n), 'bandpass', (150, 900), 1) * np.exp(-t / .05) * .8 * (1 - np.exp(-t * 300)), p0, p1), 0
    if kind == 'roar':                                                                # take-off thrust: grows, crackles, passes at `peak` (0..1 of the length), leaves
        n = int(SR * L); pk = float(h.get('peak', .7)); u = np.linspace(0, 1, n); e = np.where(u < pk, .10 + .90 * (u / pk) ** 1.6, 1 / (1 + (np.maximum(0, u - pk) / (.33 * (1 - pk) + .01)) ** 1.6)); e = smooth(e * np.clip(u * L / .6, 0, 1) * np.clip((1 - u) * L / 1.2, 0, 1), 150)
        cr = filt(noise(n), 'bandpass', (180, 2400), 1); gate = np.clip(filt(noise(n), 'lowpass', 45) * 9 - .5, 0, 2.2); x = bands(n, (32, 180, 2.0), (120, 700, 1.3), (700, 3200, .45)) + cr * gate * 1.3 * u ** .4
        sh = 1 - .06 * np.tanh((u - pk) * 14); x = x + .13 * buzz(n, 38.5 * sh * (.9 + .1 * np.minimum(1, u * 6)), 30, .8) * np.where(u < pk + .05, 1, .4); dl = np.interp(np.arange(n) - (2 + 5 * np.abs(u - pk)) / 1000 * SR, np.arange(n), x); return pan_move((x + .4 * dl) * e, p0, p1, .5 + .5 * np.tanh((u - pk) * 5)), 0
    if kind == 'gear':                                                                # doors, hydraulics, and the lock: the thump is at the end
        n = int(SR * (L + .7)); t = np.arange(n) / SR; m = np.clip(1 - np.abs((t - L / 2) / (L / 2)) ** 8, 0, 1); f = 205 * (1 + .10 * np.sin(np.pi * np.clip(t / L, 0, 1))); p = np.cumsum(f) / SR
        x = (sum(a * np.sin(2 * np.pi * k * p) for k, a in ((1, .22), (2, .15), (3, .10), (6, .05))) + filt(noise(n), 'bandpass', (250, 1600), 1) * .30) * smooth(m, 90)
        for d, g in ((.04, .55), (L, 1.25), (L + .085, .7)): i = int(d * SR); v = t[:n - i]; x[i:] += g * (np.sin(2 * np.pi * np.cumsum(58 + 60 * np.exp(-v / .018)) / SR) * np.exp(-v / .095) * 1.5 + filt(noise(n - i), 'bandpass', (180, 1500), 1) * np.exp(-v / .025) * .8)
        return pan_move(x, p0, p1), 0
    if kind == 'wind':                                                                # air over the wing
        n = int(SR * L); x = bands(n, (90, 600, 1.0), (500, 2400, .35)) * (1 + .5 * np.clip(filt(noise(n), 'lowpass', .8, 1) * 60, -.7, .9)); y = np.stack([x, np.roll(x, int(.017 * SR))]); return y * smooth(curve(n, [(0, 0), (min(1.5, L * .3), 1), (L - min(1.5, L * .3), 1), (L, 0)]), 200).astype(f32), 0
    raise SystemExit(f'unknown aircraft sound: {kind}')


LEN = dict(bridge=2.5, touch=1.5, reverse=4.0, spool=3.0, start=5.0, dock=.8, roar=10.0, gear=2.2, wind=5.0); LEN['pass'] = 4.0
MIX = dict(bridge=-7, touch=1, reverse=0, spool=-7, start=-5, dock=-2, roar=2.5, gear=-1, wind=-8); MIX['pass'] = 0


def aircraft(cues, dur, hits, under=12.0, music=LUFS, log=print):
    """second track: `sfx` of the cue file; its gated loudness lies `under` dB below the music"""
    n = int(round(dur * SR)); y = np.zeros((2, n + 8 * SR), f32); ev = cues.get('sfx', [])
    if not ev: return y[:, :n]
    for h in ev:
        L = float(h['to'] - h['at'] if 'to' in h else h.get('len', LEN.get(h['kind'], 3))); x, c = sound(h['kind'], L, h); x = x if x.ndim == 2 else st(x); x = x / max(1e-6, np.sqrt((filt(x, 'highpass', 120, 1) ** 2).mean(0)).max() * 3.2 + np.abs(x).max() * .35)
        i = int(round((h['at'] - c) * SR)); x = x[:, max(0, -i):]; i = max(0, i); m = min(x.shape[1], y.shape[1] - i); y[:, i:i + m] += tail(x[:, :m].astype(f32), 15) * f32(db(MIX.get(h['kind'], 0) + h.get('gain_db', 0)) * .3); log(f"  {h['kind']:<8} {h['at']:7.3f}  {L:.1f} s")
    y = y + conv(y, room(1.6, .03, .2, seed=11, low=120)) * f32(.10); y = mono_low(filt(y, 'highpass', 32, 2), 110)
    for h in hits:
        if h['kind'] == 'breath': i, j = int(h['at'] * SR), int(h['to'] * SR); f = int(.12 * SR); g = np.ones(y.shape[1], f32); g[i:j] = .30; g[i:i + f] = np.linspace(1, .30, f); g[j:j + f] = np.linspace(.30, 1, f); y = y * g
    y = y[:, :n]; f = int(1.5 * SR); y[:, -f:] *= np.linspace(1, 0, f, dtype=f32); y = y * f32(db(music - under - loudness(y)[0])); return limit(y, min(-6.0, music - under + 16))[0]


# ---------------------------------------------------------------------------------------------------------------- files, checks
def write(path, x):
    v = np.clip(np.round(np.asarray(x, np.float64).T * 8388607 + rng.uniform(-.5, .5, x.T.shape) + rng.uniform(-.5, .5, x.T.shape)), -8388608, 8388607).astype('<i4'); raw = v.reshape(-1, 1).view(np.uint8).reshape(-1, 4)[:, :3].tobytes()
    with wave.open(str(path), 'wb') as w: w.setnchannels(2); w.setsampwidth(3); w.setframerate(SR); w.writeframes(raw)


def read(path):
    with wave.open(str(path), 'rb') as w:
        assert w.getframerate() == SR and w.getnchannels() == 2, path; b = np.frombuffer(w.readframes(w.getnframes()), np.uint8); s = w.getsampwidth()
    if s == 3: v = np.zeros((len(b) // 3, 4), np.uint8); v[:, 1:] = b.reshape(-1, 3); v = v.view('<i4').ravel() / 2 ** 31
    else: v = b.view('<i2') / 32768
    return v.reshape(-1, 2).T.astype(f32)


def onset(x, t, win=.12):
    """where the level jumps nearest to t: the steepest rise of the 2 ms energy within +- win, ms from t"""
    a = int((t - win) * SR); b = int((t + win) * SR); a = max(0, a); s = filt(x[:, a:b + 96].mean(0), 'lowpass', 9000, 1); h = 24; e = np.convolve(s ** 2, np.ones(96) / 96, 'valid')[::h]; L = 10 * np.log10(e + 1e-7); g = np.maximum(0, L[4:] - L[:-4]) * np.sqrt(e[4:]); i = int(np.argmax(g)); return ((a + (i + 4) * h) / SR - t) * 1000


def report(y, secs, hits, dur, info):
    I, m = loudness(y); tm = np.arange(len(m)) * .1 + .2; S = []
    for s in secs: k = (tm >= s['at'] + .2) & (tm < s['end'] - .2); g = 10 ** (m[k] / 10); S.append(dict(name=s['name'], role=s['role'], at=s['at'], end=s['end'], energy=s['energy'], lufs=round(float(10 * np.log10(g.mean() + 1e-9)), 1), top=round(float(m[k].max()), 1)))
    lo = filt(y, 'lowpass', 100, 4); a, b = lo; oc = {}; F, P = signal.welch(y.mean(0), SR, nperseg=16384)
    for f in (31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000): k = (F >= f / 2 ** .5) & (F < f * 2 ** .5); oc[str(f)] = round(float(10 * np.log10(P[k].sum() + 1e-15)), 1)
    r = max(oc.values()); oc = {k: round(v - r, 1) for k, v in oc.items()}; H = []
    for h in hits:
        q = dict(kind=h['kind'], at=h['at'])
        if h['kind'] in ('impact', 'drop'): q['found_ms'] = round(onset(y, h['at']), 1)
        if h['kind'] == 'breath': i, j = int((h['at'] + .12) * SR), int((h['to'] - .005) * SR); q['to'] = h['to']; q['rms_db'] = round(float(20 * np.log10(np.sqrt((y[:, i:j] ** 2).mean()) + 1e-9)), 1); q['before_db'] = round(float(20 * np.log10(np.sqrt((y[:, i - SR // 2 - 6000:i - 6000] ** 2).mean()) + 1e-9)), 1)
        H.append(q)
    side = filt((y[0] - y[1]) / 2, 'lowpass', 100, 4); mid = filt((y[0] + y[1]) / 2, 'lowpass', 100, 4)
    return dict(duration=y.shape[1] / SR, lufs=round(I, 2), true_peak_dbtp=round(true_peak(y), 2), sample_peak=round(float(np.abs(y).max()), 4), clipped=int((np.abs(y) >= .999).sum()), dc=[float(f'{v:.2e}') for v in y.mean(1)], low_end_correlation=round(float((a * b).sum() / np.sqrt((a * a).sum() * (b * b).sum())), 4),
                low_side_minus_mid_db=round(float(10 * np.log10((side ** 2).sum() / (mid ** 2).sum())), 1), correlation=round(float((y[0] * y[1]).sum() / np.sqrt((y[0] ** 2).sum() * (y[1] ** 2).sum())), 3), octaves_db=oc, sections=S, hits=H, **info)


def balance(b, ride, secs, n):
    """loudness of every player in every section (before the master), dB against the whole"""
    print('  ' + ' ' * 14 + ''.join(f'{k:>8}' for k in b)); x = sum(b.values())
    for s in secs: i, j = int(s['at'] * SR), min(n, int(s['end'] * SR)); v = [loudness(q[:, i:j] * db(ride[i:j]))[0] for q in (*b.values(), x)]; ref = v[len(b)]; print(f"  {s['name'][:13]:<14}" + ''.join(f'{q - ref:8.1f}' if q > -90 else '       -' for q in v[:len(b)]))


def plot(path, y, secs, hits, sfx=None):
    try: import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    except ImportError: return print('no matplotlib, no picture')
    k = 3 if sfx is not None else 2; fig, ax = plt.subplots(k, 1, figsize=(18, 4.2 * k), dpi=80); T = y.shape[1] / SR; I, m = loudness(y); tm = np.arange(len(m)) * .1 + .2; ax[0].plot(tm, m, lw=1); ax[0].set_ylim(-60, -5); ax[0].set_xlim(0, T); ax[0].grid(alpha=.3); ax[0].set_ylabel('momentary LUFS')
    if sfx is not None: ax[0].plot(tm, loudness(sfx)[1], lw=1, c='tab:orange');
    for s in secs: ax[0].axvline(s['at'], c='k', lw=.6); ax[0].text(s['at'] + .2, -8, f"{s['name']} {s['energy']}", fontsize=8)
    for h in hits: ax[0].axvline(h['at'], c='r', lw=.8, ls=':'); ax[0].text(h['at'], -58, h['kind'], fontsize=7, rotation=90, color='r')
    for a, x in zip(ax[1:], (y, sfx)):
        F, t, S = signal.stft(x.mean(0), SR, nperseg=4096, noverlap=4096 - 1024); f = np.geomspace(30, 18000, 300); Z = 20 * np.log10(np.abs(S) + 1e-7); Z = np.stack([np.interp(f, F, Z[:, i]) for i in range(0, Z.shape[1], 2)], 1); a.imshow(Z, origin='lower', aspect='auto', extent=[0, T, 0, 300], vmin=-105, vmax=-25, cmap='magma'); a.set_yticks([np.interp(v, f, range(300)) for v in (50, 100, 200, 500, 1000, 2000, 5000, 10000)], ['50', '100', '200', '500', '1k', '2k', '5k', '10k'])
    fig.tight_layout(); fig.savefig(path)


def octaves(path, rep):
    """levels per octave under the strongest one, by section; loudness, and what is left of it on a phone (nothing under 320 Hz)"""
    y = read(path); R = json.load(open(rep)); F0 = [63, 125, 250, 500, 1000, 2000, 4000, 8000]; out = []; print(f"  {'dB under the strongest':<24}" + ''.join(f'{f:7d}' for f in F0) + '    LUFS  phone')
    for s in [*R['sections'], dict(name='whole', at=0, end=R['duration'])]:
        x = y[:, int(s['at'] * SR):int(s['end'] * SR)]; F, P = signal.welch(x.mean(0), SR, nperseg=16384); v = [10 * np.log10(P[(F >= f / 2 ** .5) & (F < f * 2 ** .5)].sum() + 1e-15) for f in F0]; v = [a - max(v) for a in v]; q = filt(filt(x, 'highpass', 320, 4), 'lowpass', 14000, 2); l, m = loudness(x)[0], loudness(q)[0]
        out.append(dict(name=s['name'], db=v, lufs=l, phone=m)); print(f"  {s['name']:<24}" + ''.join(f'{a:7.1f}' for a in v) + f'  {l:6.1f} {m - l:6.1f}')
    return out


def main():
    if sys.argv[1:2] == ['--octaves']: octaves(*sys.argv[2:4]); return
    ap = argparse.ArgumentParser(); ap.add_argument('cues'); ap.add_argument('out'); ap.add_argument('--shots', help='shot list, when the cue file names shots or events'); ap.add_argument('--sfx'); ap.add_argument('--sfx-under', type=float, default=12.0); ap.add_argument('--stems'); ap.add_argument('--report'); ap.add_argument('--plot'); ap.add_argument('--chords', action='store_true'); ap.add_argument('--only-sfx', action='store_true'); ap.add_argument('--balance', action='store_true'); a = ap.parse_args()
    t0 = time.time(); cues = resolve(json.load(open(a.cues)), json.load(open(a.shots)) if a.shots else None); dur, secs, hits, warn = plan(cues); rows, bad = harmony(secs)
    for w in warn: print('WARNING', w)
    if a.chords:
        for r in rows: print(f'  {r[0]:<12} bar {r[1]:<2} {r[2]:7.3f}  {r[3]:<14} {r[4]}')
        print('  + = named tension (9, 11, 13), ~ = passing note, ! = clash')
    print('harmony:', f'{len(rows)} bars, {len(bad)} clashes', bad or '')
    y = None; sfx = None
    if not a.only_sfx:
        M, kicks, fcs = compose(dur, secs, hits); print(f'  played in {time.time() - t0:.0f} s'); y, info, b, ride = mixdown(M, kicks, fcs, hits, secs, dur, stems=a.stems); write(a.out, y); rep = report(read(a.out), secs, hits, dur, info); rep['clashes'] = bad; rep['warnings'] = warn; print(json.dumps({k: v for k, v in rep.items() if k not in ('sections', 'hits')}))
        for s in rep['sections']: print('  ', s)
        for h in rep['hits']: print('  ', h)
        if a.balance: balance(b, ride, secs, y.shape[1])
        if a.report: json.dump(rep, open(a.report, 'w'), indent=1)
    if a.sfx: sfx = aircraft(cues, dur, hits, a.sfx_under); write(a.sfx, sfx); print(f'aircraft sounds {loudness(sfx)[0]:.1f} LUFS, true peak {true_peak(sfx):.1f} dBTP')
    if a.plot: plot(a.plot, y if y is not None else read(a.out), secs, hits, sfx)
    print(f'{time.time() - t0:.0f} s')


if __name__ == '__main__': main()
