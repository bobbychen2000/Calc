"""
The path of a slotted or Fowler flap: aft first, then down, with a slot under the shroud lip that does not close.

A flap that moves in proportion to its angle (lib pivot field `travel`) turns before it has left its cove.  A real Fowler flap runs back on its tracks first.  Here the aft travel leads the angle
(share = 1 - (1 - angle / max) ^ aft_first) and the height follows from the slot: at every angle the highest point of the turned flap that still lies ahead of the lip's edge stays `slot` metres below it.
The rule "travel first, height from the slot" is that of this repository's sfo3d (js/aircraft/highlift.js rigHighLift, branch wf/flaps); this is a new implementation on a lofted flap.

    pivot.path = [[deg, tx, ty, tz], ...]     metres, added after the turn about (origin, axis); straight between rows; the last row takes the place of `travel` at max

Wing.fowler_flap(aft_first=) and Wing.slotted_flap(aft_first=) call solve(); at() reads a path (the app: js/aircraft/parts_kin.js pathAt).  (The same rule as parts/flap_path.py, which the part export keeps for itself.)
"""
from __future__ import annotations

import numpy as np

from .kernel import rotation_about


def at(path, deg):
    """Shift (3,) of a path at an angle: straight between its rows."""
    P = np.asarray(path, float)
    return np.array([np.interp(float(deg), P[:, 0], P[:, k]) for k in (1, 2, 3)])


def contour(T, y):
    """Where the plane y = const cuts triangles T (n, 3, 3) -> segments (k, 2, 2) in (x, z)."""
    s = T[..., 1] - y
    hit = (s.min(1) < 0) & (s.max(1) > 0)
    T, s = T[hit], s[hit]
    out = []
    for i, j, k in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):                                          # corner i alone on its side
        m = (np.sign(s[:, i]) != np.sign(s[:, j])) & (np.sign(s[:, i]) != np.sign(s[:, k]))
        a, b, c = T[m, i], T[m, j], T[m, k]
        f, g = (s[m, i] / (s[m, i] - s[m, j]))[:, None], (s[m, i] / (s[m, i] - s[m, k]))[:, None]
        out.append(np.stack([(a + f * (b - a))[:, [0, 2]], (a + g * (c - a))[:, [0, 2]]], 1))
    return np.concatenate(out) if out else np.zeros((0, 2, 2))


def top_ahead(seg, x):
    """Largest height of a contour at and ahead of station x (x runs aft), or None."""
    a, b = seg[:, 0], seg[:, 1]
    lo, hi = np.where((a[:, 0] <= b[:, 0])[:, None], a, b), np.where((a[:, 0] <= b[:, 0])[:, None], b, a)
    z = [q[q[:, 0] <= x][:, 1] for q in (lo, hi)]
    m = (lo[:, 0] <= x) & (hi[:, 0] > x)
    z.append(lo[m, 1] + (hi[m, 1] - lo[m, 1]) * (x - lo[m, 0]) / np.maximum(hi[m, 0] - lo[m, 0], 1e-12))
    z = np.concatenate(z)
    return float(z.max()) if len(z) else None


def solve(flap, lips, aft, slot, aft_first=2.0, step=2.5, skip=("canoe",)):
    """flap = the Part (its pivot gives hinge, axis and max); lips = [(x, y, z)] of the lip's lower edge at a few spans; aft = whole aft travel (m); slot = height of the open slot (m).
    -> rows [[deg, tx, ty, tz]]"""
    pv = flap.pivot
    T = np.concatenate([m.V[m.F] for m, mat in flap.meshes if mat not in skip])
    a, o, mx = np.asarray(pv["axis"], float), np.asarray(pv["origin"], float), float(pv["max"])
    deg = np.linspace(0.0, mx, int(np.ceil(mx / step)) + 1)
    rows, rest = [], None
    for d in deg:
        f = 1 - (1 - d / mx) ** aft_first
        M = rotation_about(a, np.radians(d), o)
        Q = T @ M[:3, :3].T + M[:3, 3] + [aft * f, 0, 0]
        room = []
        for x, y, z in lips:
            t = top_ahead(contour(Q, y), x)
            room.append(None if t is None else z - t)
        room = [np.inf if v is None else v for v in room]
        if rest is None:
            rest = room
        g = min(1.0, 1.1 * f)
        g = g * g * (3 - 2 * g)
        want = [r0 + (slot - r0) * g if np.isfinite(r0) else None for r0 in rest]               # a lip with no flap under it at rest says nothing about the slot
        dz = min((r - w for r, w in zip(room, want) if w is not None and np.isfinite(r)), default=rows[-1][3] if rows else 0.0)
        rows.append([float(d), float(aft * f), 0.0, float(dz) if d else 0.0])
    return rows
