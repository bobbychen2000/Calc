"""Outlines: rectangles, right-angled outlines without small steps, simple outlines. Shared by make_buildings.py and make_town.py."""
import math
import numpy as np
from shapely.geometry import Polygon


def to_axis(ring, u):
    return [(p[0] * u[0] + p[1] * u[1], -p[0] * u[1] + p[1] * u[0]) for p in ring]   # s along u, d along n = (-uz, ux)


def from_axis(sd, u): return [(s * u[0] - d * u[1], s * u[1] + d * u[0]) for s, d in sd]


def wmed(v, w):
    o = np.argsort(v); c = np.cumsum(np.asarray(w)[o]); return np.asarray(v)[o][np.searchsorted(c, c[-1] / 2)]


def rect(ring, u):
    """rectangle along u whose sides lie on the length-weighted median of the outline's edges near each side"""
    P = np.array(to_axis(ring, u)); Q = np.roll(P, -1, 0); out = []
    for k, sg in ((0, -1), (0, 1), (1, -1), (1, 1)):
        far = (sg * P[:, k]).max(); v, w = [], []
        for a, b in zip(P, Q):
            m = sg * (a[k] + b[k]) / 2; l = abs(b[1 - k] - a[1 - k])
            if far - m < 1.4 and l > abs(b[k] - a[k]): v.append(sg * m); w.append(l)
        out.append(wmed(v, w) if v else sg * far)
    s0, s1, d0, d1 = out; return from_axis([(s0, d0), (s1, d0), (s1, d1), (s0, d1)], u)


def dejog(ring, u, tol):
    """right-angled outline without steps shorter than tol: a short edge goes, its two neighbours meet at their weighted middle"""
    P = to_axis(ring, u); E = []
    for a, b in zip(P, P[1:] + P[:1]):
        k = 0 if abs(b[1] - a[1]) > abs(b[0] - a[0]) else 1   # k = coordinate that stays the same
        off, l = (a[k] + b[k]) / 2, abs(b[1 - k] - a[1 - k])
        if E and E[-1][0] == k: E[-1] = [k, (E[-1][1] * E[-1][2] + off * l) / max(1e-9, E[-1][2] + l), E[-1][2] + l]
        else: E.append([k, off, l])
    if len(E) > 1 and E[0][0] == E[-1][0]: e = E.pop(); E[0] = [e[0], (e[1] * e[2] + E[0][1] * E[0][2]) / (e[2] + E[0][2]), e[2] + E[0][2]]
    while len(E) > 4:
        i = min(range(len(E)), key=lambda j: E[j][2])
        if E[i][2] >= tol: break
        a, b = E[i - 1], E[(i + 1) % len(E)]; m = [a[0], (a[1] * a[2] + b[1] * b[2]) / (a[2] + b[2]), a[2] + b[2]]
        j = (i + 1) % len(E); h = (i - 1) % len(E); E[h] = m
        for q in sorted((i, j), reverse=True): del E[q]
    pts = []
    for a, b in zip(E, E[1:] + E[:1]): pts.append((a[1], b[1]) if a[0] == 0 else (b[1], a[1]))
    return from_axis(pts, u)


def simplify(ring, tol):
    return [tuple(p) for p in list(Polygon(ring).simplify(tol).exterior.coords)[:-1]]


def iou(a, b):
    A, B_ = Polygon(a).buffer(0), Polygon(b).buffer(0); return A.intersection(B_).area / A.union(B_).area


def ccw(ring):
    """walls face outward when the ring runs with a positive x-z area (js/world/building_kit.js)"""
    a = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(ring, ring[1:] + ring[:1])); return list(ring) if a > 0 else list(ring)[::-1]
