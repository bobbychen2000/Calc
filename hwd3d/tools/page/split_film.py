#!/usr/bin/env python3
"""Splits a finished film (one H.264 track, index at the front, tools/video) into films of at most --max bytes that each play alone, without encoding anything again, so that a host with a limit
per file can hold it. The page puts them together again: head + the picture data of every piece = the original file, byte for byte (checked here by its sum).

  python3 -I tools/page/split_film.py <film.mp4> <out dir> [--max=31000000]      -> 01.mp4, 02.mp4 .., pieces.json { bytes, sha256, seconds, head (base64), parts: [{ f, bytes, a, b }] }
"""
import base64, hashlib, json, os, subprocess, sys

def boxes(b):
    """top-level boxes of an MP4: (type, start of the payload, end)"""
    i = 0
    while i + 8 <= len(b):
        n, t, h = int.from_bytes(b[i:i + 4], 'big'), b[i + 4:i + 8].decode('latin1'), 8
        if n == 1: n, h = int.from_bytes(b[i + 8:i + 16], 'big'), 16
        elif n == 0: n = len(b) - i
        yield t, i + h, i + n
        i += n

def one(b, t):
    q = [x for x in boxes(b) if x[0] == t]
    if len(q) != 1: sys.exit(f'{len(q)} boxes "{t}", not one: this film is not laid out as expected')
    return q[0][1], q[0][2]

def main():
    src, out = sys.argv[1], sys.argv[2]; top = next((int(a[6:]) for a in sys.argv if a.startswith('--max=')), 31_000_000)
    whole = open(src, 'rb').read(); a, b = one(whole, 'mdat')
    if b != len(whole): sys.exit('the picture data does not stand at the end of the film')
    P = [q.split(',') for q in subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time,size,flags', '-of', 'csv=p=0', src], text=True).split()]
    cuts, n = [], 0; key = None; since = 0   # greedy: as many groups of pictures as fit
    for t, size, flags in P:
        if 'K' in flags:
            if key is not None and n + since > top: cuts.append(key); n = 0
            n += since; since = 0; key = float(t)
        since += int(size)
    if n + since > top: cuts.append(key)
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out): os.remove(os.path.join(out, f))
    cmd = ['ffmpeg', '-v', 'error', '-i', src, '-c', 'copy', '-f', 'segment', '-segment_format', 'mp4', '-segment_format_options', 'movflags=+faststart', '-reset_timestamps', '1', '-segment_start_number', '1']
    subprocess.check_call(cmd + ['-segment_times', ','.join(f'{c - 0.01:.3f}' for c in cuts), os.path.join(out, '%02d.mp4')])
    parts, h, data = [], hashlib.sha256(whole[:a]), 0
    for f in sorted(os.listdir(out)):
        q = open(os.path.join(out, f), 'rb').read(); i, j = one(q, 'mdat'); h.update(q[i:j]); data += j - i; parts.append({'f': f, 'bytes': len(q), 'a': i, 'b': j})
        if len(q) > top * 1.04: sys.exit(f'{f}: {len(q)} bytes, more than allowed')
    want = hashlib.sha256(whole).hexdigest()
    if h.hexdigest() != want: sys.exit(f'the pieces do not give the film again ({data} of {b - a} bytes of picture data)')
    sec = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], text=True))
    json.dump({'bytes': len(whole), 'sha256': want, 'seconds': sec, 'head': base64.b64encode(whole[:a]).decode(), 'parts': parts}, open(os.path.join(out, 'pieces.json'), 'w'))
    print(f'{os.path.basename(src)}: {len(parts)} pieces, largest {max(p["bytes"] for p in parts) / 1048576:.1f} MiB; together with the head the same file, sha256 {want[:16]}')

if __name__ == '__main__': main()
