"""
All kits of package A2 set out side by side (owner: A2), 6 m apart.  One kit alone, with every function called once: kits_<name>.py.  The numbers are invented [inf]; no real type.

    build.py _demo --module=kits --sheet                      every kit
    build.py _demo --module=kits_gear --sheet                 one kit: prop, cowling, gear, interior, details, nacelle, rotor, skids
    build.py _demo --module=kits_gear --opt=jet --sheet       a kit with variants: gear (single, low, jet), rotor (teeter, articulated, bearingless)
"""
from __future__ import annotations
import numpy as np

from lib.kernel import Bag, Part
from lib.params import type_module

KITS = ("prop", "cowling", "gear", "interior", "details", "nacelle", "rotor", "skids")


def build(P, ctx):
    """The kits named by --opt, else all of them; ids that a kit further left has already used are left out."""
    want = [k for k in KITS if not ctx.options or k in ctx.options]
    out, seen = [], set()
    for i, k in enumerate(want):
        parts = [p for p in type_module("_demo", f"kits_{k}").build(P, ctx) if p.id not in seen]
        mine = {p.id for p in parts}
        M = np.eye(4)
        M[1, 3] = 6.0 * i
        for p in parts:
            if p.parent is not None and p.parent not in mine:
                continue
            seen.add(p.id)
            b = Bag(p.meshes)
            b.anchors = p.info.get("light_anchors", {})
            pv = p.pivot and dict(p.pivot, **{q: (np.asarray(p.pivot[q], float) + M[:3, 3]).tolist() for q in ("origin", "A", "B0", "K0") if q in p.pivot})
            q = Part(p.id, p.name, p.step, parent=p.parent, pivot=pv or None, group=p.group, info={a: v for a, v in p.info.items() if a != "light_anchors"}, detail=p.detail)
            out.append(q.take(b.moved(M)))
    return out
