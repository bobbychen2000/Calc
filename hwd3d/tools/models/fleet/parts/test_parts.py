#!/usr/bin/env python3 -B
"""
Checks of the part exporter.      nice -n 19 python3 -B tools/models/fleet/parts/test_parts.py [--fast]      (about 2 minutes; exit code 1 on a fault)
    --poses=<dir>   writes <part>.glb and <part>_poses.json (matrices of gltf.pose in the axes of the file) for tools/models/fleet/parts/test_parts_kin.mjs and stops
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

sys.dont_write_bytecode = True
os.environ.setdefault("PC12_RES", "1" if "--fast" in sys.argv else "2")
for v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(v, "1")
sys.path[0] = str(Path(__file__).resolve().parents[1])

import numpy as np                                                         # noqa: E402
from lib import verify                                                     # noqa: E402
from lib.kernel import Bag, Mesh, rotation_about                           # noqa: E402
from parts import builders as B, export, fan as F, gear_fit, gltf          # noqa: E402

BAD = []
POSES = {"gear_main": [{"gear": g} for g in (1, 0.9, 0.7, 0.5, 0.31, 0.1, 0)] + [{"wheel_s": 1.7}], "gear_nose": [{"gear": g, "steer": 20.0} for g in (1, 0.8, 0.45, 0)],
         "flap": [{"flap": d, "spoiler": s} for d, s in ((0, 0), (4, 0), (10, 0.3), (21, 0), (35, 1))], "propeller": [{"spin": 47.0, "blade_pitch": 30.0}], "rotor": [{"rotor": 33.0, "rotor_k": 0.8}]}


def say(ok, name, text=""):
    print(f"{'PASS' if ok else 'FAIL'}  {name}{': ' + text if text else ''}")
    if not ok:
        BAD.append(name)


def write_poses(out):
    out = Path(out)
    for name, states in POSES.items():
        for axes in ("gltf", "xfwd"):
            _, _, parts = export.export(name, out, f"{name}_{axes}", axes)
            M = np.eye(4)
            M[:3, :3] = gltf.AXES[axes]
            rows = [{"state": s, "nodes": {k: (M @ m @ M.T).T.ravel().round(9).tolist() for k, m in gltf.pose(parts, s).items()}} for s in states]
            (out / f"{name}_{axes}_poses.json").write_text(json.dumps(rows))


def verts(p):
    return np.vstack([m.V for m, _ in p.meshes])


def fan_checks():
    for n in (18, 20, 22):
        for turn in ("cw", "ccw"):
            row = F.blades(n, 0.9, 0.27, (0, 0, 0), (1, 0, 0), (-1, 0, 0) if turn == "cw" else (1, 0, 0), only=2)
            ax = np.array([-1.0, 0, 0]) if turn == "cw" else np.array([1.0, 0, 0])
            metal = next(m for m, mat in row.meshes if mat == "titanium").V
            dark = next(m for m, mat in row.meshes if mat == "fan_dark").V
            one = lambda V: V[(V[:, 2] > 0) & (np.abs(V[:, 1]) < 0.35) & (V[:, 2] > 0.55)]                            # outer half of the blade that stands up
            a, b = one(metal), one(dark)
            s = np.cross(ax, [0, 0, 1.0])
            lead = a[a[:, 2] < 0.8].mean(0) - b[b[:, 2] < 0.8].mean(0)
            r = np.linalg.norm(np.vstack([metal, dark])[:, 1:], axis=1).max()
            ok = lead @ s > 0.05 and lead[0] < -0.02 and r <= 0.9 + 1e-6
            say(ok, f"fan {n} blades, {turn}", f"leading edge {100 * lead @ s:.0f} cm ahead in the turn and {-100 * lead[0]:.0f} cm forward of the blade's middle, tips at {r:.4f} m")
        row = F.blades(n, 0.9, 0.27, (0, 0, 0), (1, 0, 0), (-1, 0, 0), only=1)
        T = np.concatenate([m.V[m.F] for m, _ in row.meshes])
        P, _ = verify.crossings(T, T @ rotation_about((1, 0, 0), 2 * np.pi / n)[:3, :3].T)
        say(len(P) == 0, f"fan {n} blades: neighbours stay apart", f"{len(P)} crossings")
    row = F.blades(20, 0.9, 0.27, (0, 0, 0), (1, 0, 0), (-1, 0, 0), only=1)                                          # closed but for the root, which is inside the hub
    m = Mesh.merge([q for q, _ in row.meshes])
    q = np.unique(np.round(m.V * 1e6).astype(np.int64), axis=0, return_inverse=True)[1].ravel()[m.F]
    q = q[(q[:, 0] != q[:, 1]) & (q[:, 1] != q[:, 2]) & (q[:, 0] != q[:, 2])]
    e = np.sort(np.vstack([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 0]]]), 1)
    u, c = np.unique(e, axis=0, return_counts=True)
    r = {}
    for v, i in zip(m.V, np.unique(np.round(m.V * 1e6).astype(np.int64), axis=0, return_inverse=True)[1].ravel()):
        r[int(i)] = float(np.hypot(v[1], v[2]))
    open_ = max((max(r[int(a)], r[int(b)]) for a, b in u[c == 1]), default=0.0)
    say(0 < open_ < 0.27, "a blade is closed", f"open edges only up to r = {open_:.3f} m, the hub is at 0.270 m")
    E = F.engine(dia=1.8, blades=18, sweep=0.35)
    out, fan = E.build("R")
    V = np.vstack([q.V for q, mat in fan.meshes if mat in ("fan_dark", "titanium")])
    x0, x1 = E.duct["x"] + E.reach[0] - 0.02, E.duct["x"] + E.reach[1] + 0.03
    say(V[:, 0].min() > x0 and V[:, 0].max() < x1, "nacelle: the blades stand in the cylindrical part of the casing", f"{V[:, 0].min():.3f} .. {V[:, 0].max():.3f} m in {x0:.3f} .. {x1:.3f}")
    gap = 0.9 - np.hypot(V[:, 1], V[:, 2]).max()
    say(0.002 < gap < 0.006, "nacelle: clearance of the tips", f"{1000 * gap:.1f} mm")


def flap_checks():
    for kw in (dict(), dict(kind="double"), dict(kind="slotted"), dict(chord=1.4, span=2.0, max=40.0, thick=0.15, sweep=0.0, fairings=0)):
        label = "flap " + " ".join(f"{k}={v}" for k, v in kw.items())
        parts = B.PARTS["flap"](**kw)
        w = B.warnings("flap", parts)
        say(not w, f"{label}: clear of the wing at 8 angles", "; ".join(w))
        f = next(p for p in parts if p.id == "flap_R")
        path = f.pivot.get("path")
        if path:
            say(path[0][1:] == [0.0, 0.0, 0.0] and all(a[1] < b[1] for a, b in zip(path, path[1:])), f"{label}: the path starts at rest and runs aft", f"{len(path)} rows, {1000 * path[-1][1]:.0f} mm aft, {1000 * path[-1][3]:.0f} mm in height")
            mx = f.pivot["max"]
            at10 = np.interp(10, [r[0] for r in path], [r[1] for r in path]) / path[-1][1]
            say(at10 > 1.5 * 10 / mx, f"{label}: aft first", f"{100 * at10:.0f} % of the travel at 10 of {mx:.0f} deg (in proportion: {1000 / mx:.0f} %)")
    bad = B.warnings("flap", B.PARTS["flap"](kind="slotted", x_lo=0.60, x_lip=0.90))
    say(bool(bad), "a flap with a lip far behind its hinge is reported", "; ".join(bad))


GEARS = {
    "gear_main": ("gear_main", {}), "gear_main axles=2": ("gear_main", dict(axles=2, twin=0.95, d=1.25, w=0.46, rim=0.55, height=2.9, r=0.14)),
    "gear_main axles=3": ("gear_main", dict(axles=3, twin=1.0, d=1.25, w=0.46, rim=0.55, height=3.1, r=0.15)), "gear_main axles=3, large": ("gear_main", dict(axles=3, twin=1.4, d=1.34, w=0.53, rim=0.56, height=4.0, r=0.20)),
    "gear_main kind=trailing": ("gear_main", dict(kind="trailing", twin=0.0, d=0.62, w=0.20, rim=0.305, height=1.10, r=0.036, trail=0.22, squat=0.02)),
    "gear_main twin=0": ("gear_main", dict(twin=0.0, height=1.6, d=0.8, w=0.28, rim=0.4, r=0.07)), "gear_main height=3.1": ("gear_main", dict(height=3.1, d=1.17, w=0.43, rim=0.53, twin=0.93, r=0.12)),
    "gear_main in a flat skin": ("gear_main", dict(wing_gap=0.64)), "gear_main retract=84": ("gear_main", dict(retract=84.0)), "gear_main retract=100": ("gear_main", dict(retract=100.0)),
    "gear_nose": ("gear_nose", {}), "gear_nose twin=0": ("gear_nose", dict(twin=0.0, d=0.45, w=0.14, rim=0.2, height=1.05, r=0.04)),
    "gear_nose, large": ("gear_nose", dict(twin=0.6, d=1.05, w=0.4, rim=0.5, height=2.9, r=0.11, rake=3.0, retract=95.0))}

TOO_LOW = ("gear_main retract=84",)                                         # wheels that hang lower want a deeper belly, 1.4 m over the ground, and a door of 1.6 m


def plan(T):
    """Area of triangles (n, 3, 3) seen from above, those that look down and lie flatter than 60 degrees."""
    n = 0.5 * np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    return float(-n[n[:, 2] < -0.5 * np.linalg.norm(n, axis=1), 2].sum())


def one_piece(parts):
    """Loose pieces of a leg with everything that is fastened to it (the lamps' bulbs float in their reflectors)."""
    return gear_fit.pieces(Bag([(m, mat) for p in parts if p.id.startswith(("gear_main", "gear_nose", "nose_steer")) for m, mat in p.meshes if not mat.startswith("light_")]))


def knees(parts, n=121):
    """Way of the middle joint of the brace in n steps of the travel."""
    lo = next(p for p in parts if p.id.startswith("brace") and p.id.endswith("_lo"))
    return np.array([(gltf.pose(parts, {"gear": float(g)})[lo.id] @ np.r_[lo.pivot["origin"], 1])[:3] for g in np.linspace(1, 0, n)])


def gear_checks():
    for label, (name, kw) in GEARS.items():
        parts = B.PARTS[name](skin=True, **({**kw, "n": 36, "holes": 0} if kw else {}))                                # the variants with simpler wheels: a quarter of the time
        leg = parts[0]
        skin = leg.info["skin"]
        bad = [text for text, _ in gear_fit.faults(parts)]
        say(not bad, f"{label}: nothing goes through the skin, the well, a door or the brace in 13 positions", "; ".join(bad))
        w = B.warnings(name, parts, 0)
        say(bool(w) == (label in TOO_LOW), f"{label}: " + ("the belly door is reported as longer than the belly is high" if label in TOO_LOW else "no other warning"), "; ".join(w))
        loose = one_piece(parts)
        say(len(loose) == 1, f"{label}: the leg and what it carries are one piece", "" if len(loose) == 1 else str([q.mean(0).round(2).tolist() for q in loose[1:]]))
        face = [m.V[m.F] for m, mat in leg.meshes if mat == "livery_side"]
        if face:
            P, _ = verify.crossings(np.concatenate(face), np.concatenate([m.V[m.F] for m, mat in leg.meshes if mat not in ("livery_side", "gear_bay")]))
            say(len(P) == 0, f"{label}: the rods and their pads end inside the door", f"{len(P)} crossings with its outer face")
        down = min(float(verts(p)[:, 2].min()) for p in parts)
        say(abs(down) < 0.002, f"{label}: stands on the ground", f"{1000 * down:.1f} mm")
        up = {p.id: p for p in gltf.posed(parts, {"gear": 0})}
        low = min(float(verts(p)[:, 2].min()) for i, p in up.items() if i.startswith("wheel"))
        say(low > skin[..., 2].min() + 0.02, f"{label}: wheels folded above the skin", f"{1000 * (low - skin[..., 2].min()):.0f} mm")
        e = skin.reshape(-1, 3)[:, :2]
        hole = float(np.prod(e.max(0) - e.min(0))) - plan(skin)
        shut = plan(np.concatenate([m.V[m.F] for i, p in up.items() if i.startswith(("gear_door", "gear_main_R")) for m, mat in p.meshes if mat == "livery_side"]))
        say(0.95 < shut / hole < 1.001, f"{label}: the shut doors fill the opening", f"{100 * shut / hole:.1f} % of {hole:.2f} m2")
        P = next(p.pivot for p in parts if p.id.startswith("brace") and p.id.endswith("_up"))
        near = skin.reshape(-1, 3)[np.argmin(np.linalg.norm(skin.reshape(-1, 3)[:, :2] - P["B0"][:2], axis=1), keepdims=True)][0]
        say(P["B0"][2] < near[2] - 0.04, f"{label}: the brace holds the leg below the skin", f"{1000 * (near[2] - P['B0'][2]):.0f} mm")
        worst = 0.0
        for g in np.linspace(1, 0, 13):
            M = gltf.pose(parts, {"gear": float(g)})
            lo = next(q for q in parts if q.parent and q.parent.startswith("brace"))
            worst = max(worst, float(np.linalg.norm((M[lo.id] @ np.r_[P["B0"], 1])[:3] - (M[P["gear"]] @ np.r_[P["B0"], 1])[:3])))
        say(worst < 1e-3, f"{label}: the folding brace stays on the leg", f"{1000 * worst:.3f} mm")
        step = np.linalg.norm(np.diff(knees(parts), axis=0), axis=1).max()
        say(step < 0.15 * P["L1"], f"{label}: its knee moves without a jump", f"{1000 * step:.0f} mm at most in a step of 1 / 120")
    left = B.warnings("gear_main", export.make("gear_main", "L"))
    say(not left, "gear_main, port twin: no warning", "; ".join(left))

    # does the check notice what it is there for?
    def spoilt(text, change, find):
        parts = B.PARTS["gear_main"]()
        change({p.id: p for p in parts}, parts)
        got = [q for q, _ in gear_fit.faults(parts, 7)] + ([f"{len(one_piece(parts))} pieces"] if len(one_piece(parts)) > 1 else [])
        say(any(find in q for q in got), f"noticed: {text}", got[0] if got else "nothing")

    def lower(by, parts):
        by["gear_main_R"].info["skin"] = by["gear_main_R"].info["skin"] - [0, 0, 0.25]
    spoilt("a skin 25 cm nearer to the wheels", lower, "the skin beside the opening")

    def flat_well(by, parts):
        b = Bag(by["well"].meshes).moved(np.diag([1, 1, 0.9, 1.0]))
        by["well"].meshes = b.meshes
    spoilt("a well a tenth lower", flat_well, "the well")

    def no_rods(by, parts):
        by["gear_main_R"].meshes = [q for k, q in enumerate(by["gear_main_R"].meshes) if q[1] != "steel"]
    spoilt("a door without its rods", no_rods, "pieces")

    def inward(by, parts):
        by["gear_door_trunnion_R"].meshes = Bag(by["gear_door_trunnion_R"].meshes).moved(rotation_about((1, 0, 0), np.radians(-35), by["gear_door_trunnion_R"].pivot["origin"])).meshes
    spoilt("the hinged door 35 degrees too little open", inward, "door trunnion_R goes through the leg")

    def other_bend(by, parts):
        by["brace_main_R_up"].pivot["bend"] = [0.0, 0.0, 1.0]
    parts = B.PARTS["gear_main"](well=False)
    other_bend({p.id: p for p in parts}, parts)
    step = np.linalg.norm(np.diff(knees(parts), axis=0), axis=1).max()
    say(step > 0.15, "noticed: a brace whose knee changes sides", f"{1000 * step:.0f} mm in one step")


def main():
    poses = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--poses=")), None)
    if poses:
        write_poses(poses)
        return 0
    with tempfile.TemporaryDirectory() as tmp:
        for name in B.PARTS:
            n = {}
            for axes in ("gltf", "xfwd"):
                glb, note, parts = export.export(name, tmp, f"{name}_{axes}", axes)
                n[axes] = note
            e, x = n["gltf"]["size"]["extent"], n["xfwd"]["size"]["extent"]
            say(not n["gltf"]["faults"] and not n["xfwd"]["faults"] and np.allclose(e, [x[2], x[1], x[0]], atol=1e-3), f"{name}: written and read back", f"{note['triangles']:,} triangles, {note['bytes'] / 1e6:.2f} MB " + "; ".join(note["faults"]))
            ids = [n["node"] for n in note["nodes"]]
            say(len(set(ids)) == len(ids) and f"{name}_xfwd_root" not in ids, f"{name}: every node has a name of its own")
            again = export.export(name, tmp, f"{name}_xfwd", "xfwd")[1]
            say(again["sha256"] == note["sha256"], f"{name}: same bytes again")
        for name in ("gear_main", "flap", "winglet", "wheel"):
            r, l_ = (export.export(name, tmp, f"{name}_{s}", "gltf", s)[1]["size"] for s in "RL")
            say(abs(r["min"][0] + l_["max"][0]) < 2e-3 and abs(r["max"][0] + l_["min"][0]) < 2e-3, f"{name}: port twin mirrored")
        g = {p.id: p for p in export.make("gear_main", "L")}
        up = min(verts(p)[:, 2].min() for i, p in {p.id: p for p in gltf.posed(list(g.values()), {"gear": 0})}.items() if i.startswith("wheel"))
        say(up > 1.0, "the port gear folds up too", f"{up:.2f} m")
    fan_checks()
    flap_checks()
    gear_checks()
    print(f"{len(BAD)} faults" if BAD else "all pass")
    return 1 if BAD else 0


if __name__ == "__main__":
    sys.exit(main())
