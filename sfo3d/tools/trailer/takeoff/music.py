#!/usr/bin/env python3
"""Score of a film, synthesised here (numpy / scipy; no samples, no recordings, no engine or radio sounds), laid out on the cues of the shot list.
  music.py --shots S.json --out music.wav [--stems DIR]
"music" in the shot list: {"bpm": 120, "seed": 7, "cues": {name: film second}, "hits": [film seconds]}. Cues, in this order (a missing one skips its part):
  start    pad and a slow piano line            pulse    soft pulse and arpeggio begin       hold    pulse stops, held chord
  tension  one low note, heartbeat, riser       drop     full drive: drums, bass, arpeggio   build   drums out, strings and toms rise
  still    everything filtered away (slow motion)   peak   the theme, half time             calm    drums thin out
  out      pad and piano (closing notes)        end      last sample
All cues should lie on the beat; the bar is 4 beats from second 0. Deterministic: same list, same samples."""
import argparse, json, os, sys, wave
import numpy as np
from scipy import signal
SR = 48000; A = argparse.ArgumentParser(); [A.add_argument(q, default=None) for q in ('--shots', '--out', '--stems')]; a = A.parse_args()
L = json.load(open(a.shots)); M = L.get('music') or sys.exit('the shot list has no "music"'); C = M['cues']; BPM = M.get('bpm', 120); B = 60 / BPM; BAR = 4 * B; END = C['end']; N = int(END * SR); rng = np.random.default_rng(M.get('seed', 7)); T = np.arange(N) / SR
order = ['start', 'pulse', 'hold', 'tension', 'drop', 'build', 'still', 'peak', 'calm', 'out', 'end']; have = [k for k in order if k in C]; nxt = {k: C[have[i + 1]] for i, k in enumerate(have[:-1])}; span = lambda k: (C[k], nxt[k]) if k in nxt else None
bus = {k: np.zeros((N + SR * 6, 2), np.float32) for k in ('pad', 'str', 'arp', 'bass', 'keys', 'drum', 'fx')}
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def put(b, t, x, g=1.0, pan=0.0):
    i = int(round(t * SR)); x = np.asarray(x, np.float32); x = x if x.ndim == 2 else np.stack([x * np.cos((pan + 1) * np.pi / 4), x * np.sin((pan + 1) * np.pi / 4)], 1) * 1.4142
    if i < 0: x = x[-i:]; i = 0
    n = min(len(x), len(bus[b]) - i)
    if n > 0: bus[b][i:i + n] += g * x[:n]
def adsr(n, at, dc, su, rl):                                                                    # n samples held, then release
    r = int(rl * SR); t = np.arange(n + r) / SR; e = np.minimum(t / max(at, 1e-4), 1) * (su + (1 - su) * np.exp(-np.maximum(t - at, 0) / dc)); e[n:] *= np.exp(-np.arange(r) / SR / (rl / 4)); return e
def saw(f, n, ph=0.0, vib=0.0):                                                                  # band-limited step (polyBLEP)
    t = np.arange(n) / SR; p = (f * t + (vib * f * 0.0009 * np.sin(2 * np.pi * 5.3 * t + ph * 6) * np.minimum(t / 0.8, 1)) / 1.0 + ph) % 1.0; d = f / SR; y = 2 * p - 1; lo = p < d; q = p[lo] / d; y[lo] -= q + q - q * q - 1; hi = p > 1 - d; q = (p[hi] - 1) / d; y[hi] -= q * q + q + q + 1; return y
def chorus(b, t, dur, m, g, at=0.5, rl=1.2, v=6, det=0.11, wide=0.9, vib=0.0):                                 # v detuned saws across the stereo field
    n = int(dur * SR); e = adsr(n, at, 9, 0.8, rl)
    for i in range(v): d = (i - (v - 1) / 2) / max(1, (v - 1) / 2); put(b, t, saw(hz(m + det * d + rng.normal(0, 0.012)), len(e), rng.random(), vib) * e, g / v ** 0.6, wide * d * (-1) ** i)
def key(t, m, g, pan=0.0, ln=3.2):                                                                # soft struck string: inharmonic partials, the high ones die first
    n = int(ln * SR); x = np.zeros(n); u = np.arange(n) / SR; f = hz(m)
    for k in range(1, 9): fk = f * k * np.sqrt(1 + 0.0004 * k * k); x += (np.sin(2 * np.pi * fk * u + k) * np.exp(-u * (0.9 + 0.55 * k) * (f / 262) ** 0.4) / k ** 1.5) if fk < 9000 else 0
    put('keys', t, x * np.minimum(u / 0.006, 1) * np.minimum((n - np.arange(n)) / 4000, 1), g, pan)
def pluck(t, m, g, pan, dc=0.16): n = int(0.55 * SR); e = adsr(int(0.05 * SR), 0.003, dc, 0.0, 0.5)[:n]; u = np.arange(len(e)) / SR; e = np.minimum(u / 0.003, 1) * np.exp(-u / dc); put('arp', t, (saw(hz(m), len(e), rng.random()) + 0.7 * saw(hz(m + 0.07), len(e), rng.random()) + 0.35 * np.sin(2 * np.pi * hz(m + 12) * u)) * e, g, pan)
def noise(n): return rng.standard_normal(n).astype(np.float32)
def filt(x, lo=None, hi=None, o=2): s = signal.butter(o, [lo, hi] if lo and hi else (lo or hi), 'bandpass' if lo and hi else ('highpass' if lo else 'lowpass'), fs=SR, output='sos'); return signal.sosfilt(s, x)
u = np.arange(int(0.5 * SR)) / SR; KICK = np.sin(2 * np.pi * (47 * u + 5.2 * (1 - np.exp(-u / 0.028)))) * np.exp(-u / 0.13) + 0.25 * filt(noise(len(u)), 2500) * np.exp(-u / 0.004)
u = np.arange(int(0.6 * SR)) / SR; CLAP = filt(noise(len(u)), 900, 6500) * (np.exp(-u / 0.10) * 0.7 + sum(np.exp(-np.maximum(u - d, 0) / 0.009) * (u >= d) for d in (0, 0.011, 0.023)) * 0.5); SNARE = 0.8 * CLAP + 0.9 * np.sin(2 * np.pi * (178 * u + 1.4 * (1 - np.exp(-u / 0.02)))) * np.exp(-u / 0.09)
u = np.arange(int(0.09 * SR)) / SR; HAT = filt(noise(len(u)), 7800) * np.exp(-u / 0.018); u = np.arange(int(0.3 * SR)) / SR; OPEN = filt(noise(len(u)), 7000) * np.exp(-u / 0.075)
def tom(t, f, g, pan=0.0, dc=0.32): u = np.arange(int(1.3 * SR)) / SR; put('drum', t, np.sin(2 * np.pi * (f * u + 1.6 * (1 - np.exp(-u / 0.035)))) * np.exp(-u / dc) + 0.18 * filt(noise(len(u)), 200, 1800) * np.exp(-u / 0.05), g, pan)
def boom(t, g):                                                                                   # impact: falling sub, struck metal, air
    u = np.arange(int(4.5 * SR)) / SR; put('fx', t, np.sin(2 * np.pi * (31 * u + 14 * (1 - np.exp(-u / 0.22)))) * np.exp(-u / 1.1) * np.minimum(u / 0.002, 1), g); put('fx', t, filt(noise(len(u)), None, 900) * np.exp(-u / 0.35), 0.8 * g); put('fx', t, filt(noise(len(u)), 3500) * np.exp(-u / 0.9), 0.10 * g, -0.4); put('fx', t, filt(noise(len(u)), 3500) * np.exp(-u / 0.9), 0.10 * g, 0.4)
def rise(t0, t1, g, tone=None):                                                                       # swell of air into t1; tone: a gliding octave under it
    n = int((t1 - t0) * SR); u = np.arange(n) / n; x = np.zeros((n, 2)); edges = np.linspace(0, n, 25).astype(int)
    for c in (0, 1):
        z = noise(n); f, tt, Z = signal.stft(z, SR, nperseg=2048); fc = 300 * (9000 / 300) ** np.linspace(0, 1, Z.shape[1]) ** 1.3; W = np.exp(-0.5 * (np.log2(np.maximum(f[:, None], 20) / fc[None]) / 0.9) ** 2); x[:, c] = signal.istft(Z * W, SR, nperseg=2048)[1][:n]
    x *= (u ** 2.2)[:, None] * np.minimum((n - np.arange(n)) / (0.02 * SR), 1)[:, None]; put('fx', t0, x, g)
    if tone: f = hz(tone) * 2 ** (u ** 1.5); y = signal.sawtooth(2 * np.pi * np.cumsum(f) / SR); put('fx', t0, filt(y, None, 1800) * u ** 2, 0.28 * g)
def swell(t, g, ln=2.0): n = int(ln * SR); v = np.arange(n) / n; put('fx', t - ln, np.stack([filt(noise(n), 2500), filt(noise(n), 2500)], 1) * (np.exp(5 * (v - 1)) * np.minimum((n - np.arange(n)) / 900, 1))[:, None], g)   # reversed cymbal
# ---------------------------------------------------------------- harmony: D minor, the theme turns to its relative major
CH = {'Dm9': (38, [50, 57, 60, 64, 65]), 'Dm': (38, [50, 57, 62, 65]), 'Bb9': (34, [53, 57, 60, 62]), 'Bb': (34, [53, 58, 62, 65]), 'F9': (41, [53, 57, 60, 67]), 'F': (41, [53, 57, 60, 65]), 'Csus': (36, [55, 60, 62, 67]), 'C': (36, [55, 60, 64, 67]), 'Gm': (43, [55, 58, 62, 65]), 'C/E': (40, [55, 60, 64, 67]), 'Asus': (33, [52, 57, 62, 64])}
def bars(k, prog, step):                                                                          # (start, length, chord) of a part
    if not span(k): return []
    t0, t1 = span(k); out = []; i = 0; t = t0
    while t < t1 - 1e-6: e = min(t1, (np.floor(t / step + 1e-6) + 1) * step) if i == 0 else min(t1, t + step); out.append((t, e - t, prog[i % len(prog)])); t = e; i += 1
    return out
cut = {'pad': [(0, 500)], 'str': [(0, 1500)], 'arp': [(0, 700)], 'bass': [(0, 300)]}; auto = lambda b, *k: cut[b].extend(k)
motif = {'F': (69, 72), 'F9': (69, 72), 'C': (67, 76), 'Csus': (67, 74), 'C/E': (67, 76), 'Dm': (77, 76), 'Dm9': (77, 76), 'Bb': (74, 72), 'Bb9': (74, 72), 'Gm': (74, 70)}
kicks = []
def kick(t, g=1.0): kicks.append((t, g)); put('drum', t, KICK, 0.95 * g)
def arps(t0, t1, prog_at, g, div=4, top=12):
    t = t0; i = 0
    while t < t1 - 1e-6: c = CH[prog_at(t)][1]; seq = [c[0], c[2 % len(c)], c[1], c[-1], c[2 % len(c)], c[-1], c[1], c[0] + 12]; m = seq[i % 8] + top; pluck(t, m, g * (1.0 if i % 4 == 0 else 0.72) * (0.9 + 0.2 * rng.random()), 0.55 * np.sin(i * 1.1)); t += B / div; i += 1
def lookup(lst): return lambda t: next((c for s, d, c in lst if s - 1e-6 <= t < s + d - 1e-6), lst[-1][2])
if span('start'):
    P = bars('start', ['Dm9', 'Bb9', 'F9', 'Csus'], 2 * BAR); t0, t1 = span('start'); auto('pad', (t0, 350), (t1, 1100))
    for s, d, c in P: r, n = CH[c]; [chorus('pad', s, d, m, 0.075, 1.2 if s > t0 else 2.2, 1.8) for m in n]; chorus('pad', s, d, r, 0.10, 1.0, 1.5, 3, 0.05, 0.2); key(s + (0.5 if s == t0 else 0), motif[c][0], 0.20, -0.15); key(s + 3 * B, motif[c][1] - (0 if motif[c][1] < 76 else 12), 0.15, 0.2); key(s + 5 * B, n[1] + 12, 0.10, 0.1)
if span('pulse'):
    P = bars('pulse', ['Dm', 'Bb', 'F', 'C'], 2 * BAR); t0, t1 = span('pulse'); at = lookup(P); mid = (t0 + t1) / 2; auto('pad', (t0, 900), (t1, 1500)); auto('arp', (t0, 500), (mid, 1400), (t1, 2600)); auto('bass', (t0, 220), (t1, 500)); arps(t0, t1, at, 0.105, 2 if False else 4, 0)
    for s, d, c in P: r, n = CH[c]; [chorus('pad', s, d, m, 0.06, 0.6) for m in n]; key(s, motif[c][0], 0.15, -0.2); key(s + 3 * B, motif[c][1] - 12, 0.11, 0.2)
    t = t0; i = 0
    while t < t1 - 1e-6: r = CH[at(t)][0]; e = adsr(int(0.16 * SR), 0.005, 0.2, 0.4, 0.12); put('bass', t, saw(hz(r), len(e)) * e + 0.8 * np.sin(2 * np.pi * hz(r) * np.arange(len(e)) / SR) * e, 0.17); kick(t, 0.42 if t < mid else 0.6) if i % 2 == 0 else None; put('drum', t + B / 2, HAT, 0.05 if t < mid else 0.09, 0.3); put('drum', t, CLAP, 0.07) if t >= mid and i % 4 == 2 else None; t += B / 2; i += 1
    swell(t1, 0.25)
if span('hold'):
    P = bars('hold', ['Bb9', 'Gm', 'Asus', 'Asus'], 2 * BAR); t0, t1 = span('hold'); auto('pad', (t0, 1500), (t1, 700)); auto('arp', (t0, 2200), (t1, 500))
    for s, d, c in P: r, n = CH[c]; [chorus('pad', s, d, m, 0.075, 0.8) for m in n]; chorus('pad', s, d, r, 0.10, 0.5, 1.5, 3, 0.05, 0.2); key(s, n[-1] + 12, 0.18, 0.1); key(s + 4 * B, n[-2] + 12, 0.13, -0.2)
    arps(t0, t1, lookup(P), 0.05, 2, 0); boom(t0, 0.25); rise(t1 - 4 * BAR, t1, 0.22)
if span('tension'):
    t0, t1 = span('tension'); auto('pad', (t0 + 0.01, 260), (t1 - 0.5, 1600), (t1 - 0.05, 300)); auto('str', (t0, 500), (t1 - 0.1, 3500)); boom(t0, 0.55)
    for m, g in ((38, 0.16), (45, 0.08), (50, 0.05)): chorus('pad', t0, t1 - t0 - 0.12, m, g, 0.8, 0.15, 4, 0.06, 0.5)
    n = int((t1 - t0) / B)
    for i in range(n): w = i / n; tom(t0 + i * B, 52, 0.30 + 0.25 * w); tom(t0 + i * B + 0.17, 47, 0.16 + 0.15 * w)
    for j, m in enumerate((62, 65, 69, 74)): s = t0 + (t1 - t0) * (0.25 + 0.17 * j); chorus('str', s, t1 - s - 0.12, m, 0.055, (t1 - s) * 0.8, 0.12, 6, 0.13, 0.9, 1.0)
    rise(t1 - min(8 * B, t1 - t0), t1 - 0.12, 0.24, 38); swell(t1, 0.24, 2.0)
if span('drop'):
    P = bars('drop', ['Dm', 'Bb', 'F', 'C'], BAR); t0, t1 = span('drop'); at = lookup(P); half = t0 + (t1 - t0) / 2; auto('arp', (t0, 900), (half, 2600), (t1, 7000)); auto('bass', (t0, 260), (half, 700), (t1, 1500)); auto('pad', (t0, 700), (t1, 3200)); auto('str', (t0, 900), (t1, 5200)); boom(t0, 1.0); boom(half, 0.5); swell(half, 0.35)
    arps(t0, t1, at, 0.13, 4, 0); arps(half, t1, at, 0.07, 4, 12)
    for s, d, c in P: r, n = CH[c]; [chorus('pad', s, d, m, 0.05, 0.06, 0.4) for m in n]
    for s, d, c in P:
        if s >= half - 1e-6: chorus('str', s, d / 2, motif[c][0], 0.075, 0.12, 0.35, 6, 0.12, 0.8, 1.0); chorus('str', s + d / 2, d / 2, motif[c][1], 0.075, 0.12, 0.5, 6, 0.12, 0.8, 1.0)
    i = 0; t = t0
    while t < t1 - 1e-6:
        b = i / 4; r = CH[at(t)][0]; late = t >= half
        if i % 4 == 0: kick(t); put('drum', t, HAT, 0.05)
        else: e = adsr(int(0.08 * SR), 0.004, 0.12, 0.35, 0.07); put('bass', t, (saw(hz(r + (12 if i % 8 == 7 else 0)), len(e)) + 0.9 * np.sin(2 * np.pi * hz(r) * np.arange(len(e)) / SR)) * e, 0.20)
        if i % 4 == 2: put('drum', t, OPEN, 0.10 if late else 0.07, 0.15)
        if late and i % 2 == 1: put('drum', t, HAT, 0.09, -0.3)
        if i % 8 == 4 and t >= t0 + 2 * BAR - 1e-6: put('drum', t, CLAP, 0.30 if late else 0.18)
        if i % 32 in (26, 28, 29, 30, 31) and i % 64 >= 32: tom(t, (110, 98, 87, 73, 65)[(26, 28, 29, 30, 31).index(i % 32)], 0.32, (i % 32 - 28) * 0.2)
        t += B / 4; i += 1
if span('build'):
    P = bars('build', ['Gm', 'C/E'] if (span('build')[1] - span('build')[0]) < 6 * BAR else ['Gm', 'Bb', 'C/E'], BAR); t0, t1 = span('build'); at = lookup(P); auto('str', (t0, 2500), (t1, 7000)); auto('arp', (t0, 1500), (t1, 6000)); auto('pad', (t0, 900), (t1, 4200)); auto('bass', (t0, 500), (t1, 1500)); boom(t0, 0.7)
    for s, d, c in P: r, n = CH[c]; [chorus('pad', s, d, m, 0.065, 0.1, 0.6) for m in n]; [chorus('str', s, d, m + 12, 0.045, 0.25, 0.5, 6, 0.13, 0.9, 1.0) for m in n[1:]]; chorus('bass', s, d, r, 0.20, 0.05, 0.2, 3, 0.05, 0.2)
    arps(t0, t1, at, 0.13, 4, 12); n = int(round((t1 - t0) / (B / 4)))
    for i in range(n):
        w = i / n
        if i % (4 if w < 0.34 else 2 if w < 0.7 else 1) == 0: put('drum', t0 + i * B / 4, SNARE, 0.10 + 0.24 * w ** 1.5); tom(t0 + i * B / 4, 82 if i % 8 else 62, 0.16 + 0.22 * w, 0.5 * np.sin(i))
    rise(t0, t1, 0.24, 43)
if span('still'):
    t0, t1 = span('still'); auto('pad', (t0 + 0.01, 3000), (t0 + 0.8, 420), (t1 - 0.2, 260)); auto('str', (t0 + 0.02, 5000), (t0 + 1.0, 700), (t1 - 0.3, 1100)); auto('arp', (t0 + 0.02, 3000), (t0 + 0.8, 400), (t1 - 0.05, 400)); r, n = CH['C']; boom(t0, 0.45)
    for m in n: chorus('pad', t0, t1 - t0 - 0.25, m, 0.09, 0.05, 0.2)
    for m in (72, 79, 84): chorus('str', t0, t1 - t0 - 0.2, m, 0.05, 1.5, 0.2, 6, 0.10, 1.0, 1.0)
    for i in range(int((t1 - t0) / (2 * B))): tom(t0 + i * 2 * B, 46, 0.5); tom(t0 + i * 2 * B + 0.2, 42, 0.3)
    swell(t1, 0.3, 2.4); rise(t0 + (t1 - t0) * 0.4, t1 - 0.05, 0.18, 48)
if span('peak'):
    P = bars('peak', ['F', 'C/E', 'Dm', 'Bb'], 2 * BAR); t0, t1 = span('peak'); at = lookup(P); auto('pad', (t0, 5200), (t1, 3600)); auto('str', (t0, 8000), (t1, 6000)); auto('arp', (t0, 6500), (t1, 3000)); auto('bass', (t0, 1100), (t1, 700)); boom(t0, 1.25)
    for s, d, c in P:
        r, n = CH[c]; [chorus('pad', s, d, m, 0.085, 0.03, 0.9, 7, 0.14, 1.0) for m in n]; chorus('bass', s, d, r, 0.26, 0.02, 0.3, 3, 0.05, 0.15); put('bass', s, np.sin(2 * np.pi * hz(r - (0 if r < 36 else 12)) * np.arange(int(d * SR)) / SR) * adsr(int((d - 0.1) * SR), 0.02, 9, 0.9, 0.1)[:int(d * SR)], 0.30)
        q = motif[c]; line = [(0, 3 * B, q[0]), (3 * B, 1 * B, q[1]), (4 * B, 3 * B, q[1]), (7 * B, B, q[0] if c != 'Bb' else 74)]
        for o, dl, m in line:
            if o < d - 1e-6: [chorus('str', s + o, min(dl, d - o), m + k, 0.085 if k else 0.10, 0.09, 0.55, 7, 0.13, 0.9, 1.0) for k in (0, 12)]; key(s + o, m + 12, 0.14, 0.1)
        if s > t0: boom(s, 0.32)
    arps(t0, t1, at, 0.10, 4, 12); t = t0; i = 0
    while t < t1 - 1e-6:
        q = i % 16
        if q in (0, 7, 10): kick(t, 1.0 if q == 0 else 0.7)
        if q == 8: put('drum', t, SNARE, 0.55); tom(t, 92, 0.4)
        if q % 2 == 0: put('drum', t, HAT, 0.08, 0.3 if q % 4 else -0.3)
        if i % 64 >= 56: tom(t, (120, 110, 98, 92, 82, 73, 65, 58)[i % 64 - 56], 0.42, (i % 64 - 60) * 0.2)
        t += B / 4; i += 1
if span('calm'):
    P = bars('calm', ['F', 'C/E', 'Bb'], 2 * BAR); t0, t1 = span('calm'); at = lookup(P); auto('pad', (t0, 3200), (t1, 900)); auto('str', (t0, 5000), (t1, 1600)); auto('arp', (t0, 2600), (t1, 700)); boom(t0, 0.4); arps(t0, t1, at, 0.085, 4, 0)
    for s, d, c in P: r, n = CH[c]; [chorus('pad', s, d, m, 0.08, 0.3, 1.4) for m in n]; chorus('pad', s, d, r, 0.12, 0.1, 1.0, 3, 0.05, 0.2); [chorus('str', s + o, min(l, d - o), m, 0.075, 0.25, 0.9, 6, 0.12, 0.8, 1.0) for o, l, m in ((0, 4 * B, motif[c][0]), (4 * B, 4 * B, motif[c][1])) if o < d - 1e-6]; key(s, motif[c][0] + 12, 0.12)
    t = t0
    while t < t1 - BAR - 1e-6: kick(t, 0.5); put('drum', t + 2 * B, CLAP, 0.10); t += BAR
if span('out'):
    P = bars('out', ['Bb9', 'F9', 'Csus', 'Bb9', 'F9'], 2 * BAR); t0, t1 = span('out'); auto('pad', (t0, 900), (t1, 350)); auto('str', (t0, 1200), (t1, 500)); boom(t0, 0.3)
    for i, (s, d, c) in enumerate(P): r, n = CH[c]; w = 1 - 0.35 * (s - t0) / (t1 - t0); [chorus('pad', s, d, m, 0.075 * w, 1.0, 2.0) for m in n]; chorus('pad', s, d, r, 0.10 * w, 0.8, 1.5, 3, 0.05, 0.2); key(s, motif[c][0], 0.22 * w, -0.1); key(s + 3 * B, motif[c][1], 0.17 * w, 0.2) if d > 3 * B else None; key(s + 5 * B, n[1] + 12, 0.12 * w, 0.0) if d > 5 * B else None
for h in M.get('hits', []): boom(h['at'] if isinstance(h, dict) else h, h.get('g', 0.4) if isinstance(h, dict) else 0.4)
# ---------------------------------------------------------------- filters that move, ducking under the kick, room, master
def sweep(x, pts):
    pts = sorted(pts); f, tt, Z = signal.stft(x.T, SR, nperseg=2048, noverlap=1536); fc = np.exp(np.interp(tt, [p[0] for p in pts], np.log([p[1] for p in pts]))); return signal.istft(Z * (1 / np.sqrt(1 + (f[:, None] / fc[None]) ** 6)).astype(np.float32), SR, nperseg=2048, noverlap=1536)[1].T[:len(x)]
for b, p in cut.items(): bus[b] = np.pad(sweep(bus[b], p), ((0, 0), (0, 0))).astype(np.float32); bus[b] = np.vstack([bus[b], np.zeros((max(0, N + SR * 6 - len(bus[b])), 2), np.float32)])[:N + SR * 6]
duck = np.ones(N + SR * 6, np.float32)
for t, g in kicks: i = int(t * SR); n = int(0.42 * SR); j = min(len(duck), i + n); duck[i:j] = np.minimum(duck[i:j], (1 - 0.62 * g * np.exp(-np.arange(n) / SR / 0.11) * np.minimum(np.arange(n) / 120, 1))[:j - i])
for b in ('pad', 'str', 'arp', 'bass'): bus[b] *= duck[:, None] if b != 'str' else (0.5 + 0.5 * duck)[:, None]
d = int(0.75 * B * SR); dl = np.zeros_like(bus['arp']); src = bus['arp'][:, ::-1] * 1.0
for k in range(1, 6): dl[d * k:] += (src if k % 2 else src[:, ::-1])[:-d * k] * 0.42 ** k
bus['arp'] += dl
n = int(3.4 * SR); u = np.arange(n) / SR; IR = np.stack([filt(noise(n), 180, 3200) * np.exp(-u / 0.75) + 0.8 * filt(noise(n), 3200, 11000) * np.exp(-u / 0.28) for _ in (0, 1)], 1) * np.minimum(u / 0.012, 1)[:, None]; IR /= np.sqrt((IR ** 2).sum(0))
send = {'pad': 0.30, 'str': 0.42, 'arp': 0.22, 'keys': 0.45, 'drum': 0.12, 'fx': 0.30, 'bass': 0.0}; gain = {'pad': 0.95, 'str': 1.0, 'arp': 0.85, 'bass': 1.0, 'keys': 1.0, 'drum': 0.95, 'fx': 0.8}
W = sum(bus[b] * gain[b] * send[b] for b in bus); wet = np.stack([signal.fftconvolve(W[:, c], IR[:, c])[:len(W)] for c in (0, 1)], 1); mix = sum(bus[b] * gain[b] for b in bus) + wet; mix = signal.sosfiltfilt(signal.butter(2, 28, 'highpass', fs=SR, output='sos'), mix, axis=0)[:N]
low = signal.sosfilt(signal.butter(2, 130, 'lowpass', fs=SR, output='sos'), mix, axis=0); mix = mix - low + low.mean(1, keepdims=True)                                              # (mono below 130 Hz)
def lufs(x):                                                                                      # ITU-R BS.1770-4, gated (K weighting for 48 kHz)
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0); y = signal.lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], y, axis=0); w, h = int(0.4 * SR), int(0.1 * SR); c = np.cumsum(np.vstack([[0, 0], y ** 2]), 0); z = ((c[w::h] - c[:-w:h][:len(c[w::h])]) / w).sum(1); l = -0.691 + 10 * np.log10(z + 1e-12); g = z[l > -70]; r = -0.691 + 10 * np.log10(g.mean()) - 10; g = z[(l > -70) & (l > r)]; return -0.691 + 10 * np.log10(g.mean()), l
mix *= 10 ** ((M.get('lufs', -15) - lufs(mix)[0]) / 20) * np.minimum(1, np.minimum(T / 0.6, np.maximum((END - T) / M.get('fade', 3.0), 0) ** 1.5))[:, None]
for _ in range(2): pk = np.abs(mix).max(1); e = np.maximum(1, signal.oaconvolve(np.repeat(np.maximum.reduceat(pk, np.arange(0, N, 256)), 256)[:N], np.hanning(4800) / np.hanning(4800).sum(), 'same') / 0.80); mix = mix / e[:, None]
mix = np.tanh(mix * 1.0) / np.tanh(1.0) * 0.985 * 0.9; mix *= 0.89  / max(0.89, np.abs(mix).max()); I, l = lufs(mix)
def save(f, x): w = wave.open(f, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x + (np.random.default_rng(1).random(x.shape) - np.random.default_rng(2).random(x.shape)) / 32768, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
save(a.out, mix); print(f'{a.out}: {END:g} s, {I:.1f} LUFS integrated, peak {20 * np.log10(np.abs(mix).max()):.1f} dBFS')
for k in have[:-1]: s = l[int(C[k] * 10):int(nxt[k] * 10)]; print(f'  {k:8s} {C[k]:6.1f}-{nxt[k]:6.1f} s  {10 * np.log10(np.mean(10 ** (s / 10))):6.1f} LUFS (momentary max {s.max():.1f})')
if a.stems: os.makedirs(a.stems, exist_ok=True); [save(f'{a.stems}/{b}.wav', np.clip(x[:N] * gain[b], -1, 1)) for b, x in bus.items()]
