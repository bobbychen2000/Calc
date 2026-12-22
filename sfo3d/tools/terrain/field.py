"""numpy twin of js/world/terrain.js Terrain.height(): the shipped height rings and patches, bilinear, finest first"""
import os
import numpy as np
from common import *   # noqa: F403
import pack


class Field:
    def __init__(self, name='height_hi.bin'):
        self.H, S = pack.read(os.path.join(OUT, name)); self.G = [(s['x0'], s['z0'], s['s'], pack.dequant(S[s['name']]).astype(np.float32)) for s in self.H['sections'] if s['enc'] == 'h16']

    def __call__(self, x, z):
        x = np.asarray(x, np.float64); z = np.asarray(z, np.float64); out = np.full(np.broadcast(x, z).shape, np.nan); x, z = np.broadcast_to(x, out.shape), np.broadcast_to(z, out.shape); todo = np.ones(out.shape, bool)
        for x0, z0, s, a in self.G:
            u, v = (x - x0) / s, (z - z0) / s; m = todo & (u >= 0) & (v >= 0) & (u <= a.shape[1] - 1) & (v <= a.shape[0] - 1)
            if not m.any(): continue
            U, V = u[m], v[m]; i = np.minimum(U.astype(np.int64), a.shape[1] - 2); j = np.minimum(V.astype(np.int64), a.shape[0] - 2); U = U - i; V = V - j
            out[m] = (a[j, i] * (1 - U) + a[j, i + 1] * U) * (1 - V) + (a[j + 1, i] * (1 - U) + a[j + 1, i + 1] * U) * V; todo &= ~m
            if not todo.any(): break
        out[todo] = -7.8; return out
