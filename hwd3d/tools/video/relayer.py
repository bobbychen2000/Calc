#!/usr/bin/env python3
"""Exchange the caption layer of rendered film frames and put a film together from several renders (hwd3d Phase 3, docs/phase3_video.md section 25.3).

  python3 -I -B tools/video/relayer.py --plan=<parts.json> --new=<layers> --out=<dir>                 one PNG per frame
  python3 -I -B tools/video/relayer.py --plan=<parts.json> --new=<layers> --mp4=<file> [--fps=30]     straight into ffmpeg (the settings of tools/video/render.mjs encode)

parts.json: [{ "frames": <dir>, "old": <layers of that render's overlay, or null: take the frames as they are>, "range": [a, b] }, ..], in the order of the film, no gap. The layers come from
tools/video/layers.mjs. A browser blends a layer as frame = picture x (1 - a) + colour x a, so the picture under a translucent band is (frame - colour x a) / (1 - a); under the opaque strokes of a
letter it is taken from its surroundings, and the new letter covers it there. Pixels at which both layers are the same are not touched. Works in out/ only."""
import json, os, subprocess, sys
import numpy as np
from PIL import Image

A = dict(a[2:].split('=', 1) for a in sys.argv[1:]); PLAN = json.load(open(A['plan'])); PIPE = None
assert all(PLAN[i]['range'][0] == PLAN[i - 1]['range'][1] + 1 for i in range(1, len(PLAN))), 'the parts leave a gap'
if 'mp4' in A: PIPE = subprocess.Popen(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', A.get('size', '1920x1080'), '-framerate', A.get('fps', '30'), '-i', '-',
                                        '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-r', A.get('fps', '30'), '-movflags', '+faststart', A['mp4']], stdin=subprocess.PIPE)
else: os.makedirs(A['out'], exist_ok=True)
IN = json.load(open(os.path.join(A['new'], 'index.json')))['frames']
def layer(d, k):
    q = np.asarray(Image.open(os.path.join(d, f'{k}.png')).convert('RGBA'), np.float32); a = q[..., 3:] / 255.0
    return q[..., :3] * a, a
def box(x, r):
    c = np.cumsum(np.pad(x, ((r + 1, r), (r + 1, r)) + ((0, 0),) * (x.ndim - 2), mode='edge'), axis=0, dtype=np.float64); c = np.cumsum(c, axis=1)
    n = 2 * r + 1; return c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]
def put(f, im):
    if PIPE: PIPE.stdin.write(im.tobytes())
    else: Image.fromarray(im).save(os.path.join(A['out'], f'{f:05d}.png'), compress_level=1)
n = 0
for part in PLAN:
    IO = json.load(open(os.path.join(part['old'], 'index.json')))['frames'] if part['old'] else None; last = None
    for f in range(part['range'][0], part['range'][1] + 1):
        im = np.asarray(Image.open(os.path.join(part['frames'], f'{f:05d}.png')).convert('RGB')).copy(); n += 1
        if IO is None: put(f, im); continue
        key = (IO[f], IN[f])
        if key != last:
            (Co, ao), (Cn, an) = layer(part['old'], key[0]), layer(A['new'], key[1]); D = (np.abs(Co - Cn).max(2) > 0) | (np.abs(ao - an)[..., 0] > 0); last = key
            ys, xs = np.nonzero(D); y0, y1, x0, x1 = (ys.min(), ys.max() + 1, xs.min(), xs.max() + 1) if len(ys) else (0, 1, 0, 1)
            S = np.s_[y0:y1, x0:x1]; co, a, cn, b, d = Co[S], ao[S], Cn[S], an[S], D[S]; solid = a[..., 0] > 0.8; w = (~solid).astype(np.float32); bw = np.maximum(box(w, 6), 1e-3)[..., None] if solid.any() else None
        q = im[S].astype(np.float32); u = np.clip((q - co) / np.maximum(1 - a, 0.05), 0, 255)
        if bw is not None: u = np.where(solid[..., None], box(u * w[..., None], 6) / bw, u)
        im[S] = np.where(d[..., None], np.clip(np.rint(u * (1 - b) + cn), 0, 255).astype(np.uint8), im[S]); put(f, im)
if PIPE: PIPE.stdin.close(); assert PIPE.wait() == 0, 'ffmpeg failed'
print(f'relayer: {n} frames, {len(PLAN)} parts -> {A.get("mp4") or A["out"]}')
