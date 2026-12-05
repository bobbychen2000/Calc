"""Pinhole stand-ins for video-frame cameras with lens distortion.

    python3 -I tools/pinhole_frames.py MS [MS ...] [--k1-min 0.0]

The viewer renders a plain pinhole and ignores the SfM cameras' radial term k1, so overlays through frames with
k1 != 0 drift 7-20 px toward the edges (out/tmp/reg_vdiag findings).  For each frame: the SfM points it sees,
projected through the true camera (with k1), and a pinhole (f free, centred, k1 = 0) fitted to those pairs over the
whole frame -> survey/photo_cams/v<MS>.cam.json (photo_cams wins in model.frame.world_cams).  No hand work.  Frames
that already have a photo_cams file are skipped (hand-checked fits are kept)."""
import json
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
from model import frame  # noqa: E402
from tools import cams as C  # noqa: E402


def main(argv):
    sfm = C.load(os.path.join(HERE, 'refs', 'cache', 'cams_sfm.json'))
    P = frame.to_world(np.load(os.path.join(HERE, 'refs', 'cache', 'sfm_points_S.npz'))['P'].astype(float))
    for a in argv:
        if a.startswith('--'):
            continue
        ms = int(a)
        key = 'frames_all/frames/frame_%06dms.jpg' % ms
        dst = os.path.join(HERE, 'survey', 'photo_cams', 'v%d.cam.json' % ms)
        if os.path.exists(dst):
            print(ms, 'kept (exists)')
            continue
        if key not in sfm:
            print(ms, 'no SfM camera')
            continue
        cam = frame.cam_to_world(sfm[key])
        uv, z = C.project(cam, P, depth=True)
        w, h = cam['w'], cam['h']
        ok = (z > 0) & (uv[:, 0] >= 0) & (uv[:, 0] < w) & (uv[:, 1] >= 0) & (uv[:, 1] < h * 0.88)
        X, U = P[ok], uv[ok]
        # one point per 40 px cell: spread over the frame, not dominated by dense texture
        cell = (U // 40).astype(int)
        _, first = np.unique(cell[:, 0] * 1000 + cell[:, 1], return_index=True)
        X, U = X[first], U[first]
        pairs = np.c_[X, U]
        pin = dict(cam, k1=0.0, cx=w / 2, cy=h / 2)
        fit, rms = C.refine(pin, pairs, free=('f',), loss='soft_l1', f_scale=2.0)
        err = np.linalg.norm(C.project(fit, X) - U, axis=1)
        before = np.linalg.norm(C.project(pin, X) - U, axis=1)
        out = {key: dict(w=w, h=h, f=float(fit['f']), cx=w / 2, cy=h / 2, k1=0.0, R=np.round(fit['R'], 8).tolist(),
                         C=np.round(fit['C'], 4).tolist(), rms=round(float(np.sqrt(np.mean(err ** 2))), 2),
                         src='pinhole fitted to %d SfM points through the k1 camera (tools/pinhole_frames.py)' % len(U))}
        json.dump(out, open(dst, 'w'), indent=1)
        print('%d: k1 %.3f, %d points; plain pinhole p95 %.1f px -> fitted p95 %.1f px (max %.1f)' % (
            ms, cam.get('k1', 0.0), len(U), np.percentile(before, 95), np.percentile(err, 95), err.max()))


if __name__ == '__main__':
    main(sys.argv[1:])
