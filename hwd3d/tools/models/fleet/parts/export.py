#!/usr/bin/env python3 -B
"""
One aircraft part with plain parameters -> an ordinary glTF 2.0 file and a JSON note.

    python3 -B export.py --list                                          the parts
    python3 -B export.py fan --help                                      its parameters
    python3 -B export.py fan blades=18 dia=2.8 sweep=0.3 --out=parts     parts/fan.glb + parts/fan.json
    python3 -B export.py nacelle dia=2.4 nozzle=separate --axes=xfwd --name=engine --sheet

  key=value      a parameter of the part (numbers; 0 / 1 for switches; lists with commas; a fan's laws as laws='chord=0:0.42,0.5:0.55,1:0.56;stagger=0:28,1:62')
  --out=<dir>    where to write (default: here)            --name=<file name without ending>  (default: the part's name)
  --axes=gltf    X starboard, Y up, Z aft (default)        --axes=xfwd   X forward, Y up, Z starboard (the aircraft frame of sfo3d, sha3d, hwd3d)
  --side=L       the port twin of a sided part (default R; an engine, a propeller, a rotor and a fan are not mirrored: use turn=)
  --fast         half the grid                             --sheet       also a picture (needs Pillow)
  --sheets=<dir> the two preview sheets of docs/shared/ (every part; half a minute)

The .glb is core glTF 2.0: one node per part, one primitive per material, float32 POSITION and NORMAL, indices, plain metallic-roughness materials, no extension, no texture.  A node that moves carries
extras.pivot (gltf.py names the fields); js/aircraft/parts_kin.js poses such a tree from {flap, gear, spoiler, ...} without any other file.
The .json names size, axes, triangles, pivots, materials, parameters, licence and how the shape was made.

TO RUN THIS IN ANOTHER BRANCH OR REPOSITORY copy three directories, side by side as they are here; nothing else of hwd3d is read:
    hwd3d/tools/models/fleet/parts      hwd3d/tools/models/fleet/lib      hwd3d/tools/models/kernel
    (elsewhere: FLEET_DIR=<folder that holds lib/>; lib/ looks for the kernel at ../../kernel)        Needs Python 3.10+, numpy, scipy; Pillow for pictures.
Same parameters and same sources give the same bytes.
"""
from __future__ import annotations

import hashlib
import json
import os
import signal
import sys
from pathlib import Path

sys.dont_write_bytecode = True
ARGS = sys.argv[1:] if __name__ == "__main__" else []
os.environ.setdefault("PC12_RES", "1" if "--fast" in ARGS else "2")                            # the kernel's quality, read once at import
for v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
    os.environ.setdefault(v, "1")
HERE = Path(__file__).resolve().parent
FLEET = Path(os.environ.get("FLEET_DIR") or HERE.parent).resolve()
if HERE.parent != FLEET:
    sys.path.insert(0, str(HERE.parent))                                                       # `parts` itself
sys.path.insert(0, str(FLEET))
sys.path[:] = [p for p in sys.path if Path(p or ".").resolve() != HERE]                         # `parts` is imported as a package, not file by file

import numpy as np                                                                              # noqa: E402
from lib.assemble import mirrored                                                              # noqa: E402
from lib.kernel import KERNEL, fast                                                            # noqa: E402
from parts import builders, gltf                                                               # noqa: E402

LICENCE = ("Own work, written in this repository (hwd3d, tools/models/fleet): no third-party geometry, no manufacturer drawing, no logo or airline scheme behind it. The repository has no licence file at its top, "
           "so outside of it ask the owner.")

FIT = ("where your aeroplane's skin must be cut and how it must lie. Metres. *_up: over the ground; wing_gap, belly_gap: the lower skin below the bearing, at the leg and at its lowest; slot_needs, bay_needs: what the well "
       "takes above the bearing, over the leg (it rises outboard with the folded leg) and over the wheels; bay_from: the high part starts this far inboard of the leg; opening: closed line on the lower skin in the axes of "
       "the file, a point every 8 cm where the skin is not level: lay your skin through these points and cut along them")


def parse(name, words):
    """['blades=18', ...] -> keywords of the part, in the type of the default."""
    have, out = dict(builders.signature(name)), {}
    for w in words:
        k, eq, v = w.partition("=")
        if not eq or k not in have:
            raise SystemExit(f"{name}: unknown parameter {w!r}; it has: {', '.join(have)}")
        d = have[k]
        try:
            if k == "laws":
                out[k] = {q.split("=", 1)[0].strip(): [tuple(float(n) for n in p.split(":")) for p in q.split("=", 1)[1].split(",")] for q in v.split(";") if q.strip()}
            elif isinstance(d, bool):
                out[k] = v.lower() in ("1", "true", "yes", "on")
            elif isinstance(d, int):
                out[k] = int(v)
            elif isinstance(d, float):
                out[k] = float(v)
            elif isinstance(d, tuple):
                out[k] = tuple(float(q) for q in v.split(","))
            elif builders.words(name, k) and v not in builders.words(name, k):
                raise ValueError("one of " + " | ".join(builders.words(name, k)))
            else:
                out[k] = v
        except (ValueError, IndexError) as e:
            raise SystemExit(f"{name}: {k}={v!r}: {e}") from None
    return out


def make(name, side="R", **kw):
    """The parts of a builder (lib.kernel.Part), model axes."""
    parts = builders.PARTS[name](**kw)
    if side == "L":
        if any(p.pivot and p.pivot["kind"] in ("spin", "rotor") for p in parts):
            raise SystemExit(f"{name}: not mirrored; both sides of an aircraft turn the same way (turn=ccw makes the other hand)")
        parts = [port(p) for p in parts]
    return parts


def port(p):
    """The port twin of one part.  lib.assemble.mirrored wants an id with a side; parts of this package have none."""
    from lib.kernel import Bag, Part
    if "skin" in p.info:                                                                       # the skin round a leg's opening, for gear_fit.faults()
        p = p.__class__(**{**{k: getattr(p, k) for k in p.__dataclass_fields__}, "info": {**p.info, "skin": p.info["skin"] * [1, -1, 1], "opening": p.info["opening"] * [1, -1, 1], "upper": (up := p.info.get("upper")) and (lambda x, y: up(x, -y))}})
    if any(p.id.endswith(s) or s + "_" in p.id for s in ("_R", "_L")):
        q = mirrored(p)
        if p.pivot and p.pivot.get("path"):
            q.pivot = dict(q.pivot, path=[[d, x, -y, z] for d, x, y, z in p.pivot["path"]])
        return q
    b = Bag(p.meshes).mirrored()
    q = Part(p.id, p.name, p.step, parent=p.parent and p.parent.replace("_R", "_L"), group=p.group, info=dict(p.info))
    if p.pivot:
        pv = dict(p.pivot)
        for k in ("origin", "A", "B0", "K0", "travel", "bend"):
            if pv.get(k) is not None:
                pv[k] = (np.asarray(pv[k], float) * [1, -1, 1]).tolist()
        pv["axis"] = (np.asarray(pv["axis"], float) * [-1, 1, -1]).tolist()
        if "gear" in pv:
            pv["gear"] = pv["gear"].replace("_R", "_L")
        q.pivot = pv
    return q.take(b)


def sources():
    """One hash over everything that shaped the file."""
    h = hashlib.sha256()
    for f in sorted([*(FLEET / "lib").glob("*.py"), *HERE.glob("*.py"), *KERNEL.glob("*/*.py")], key=lambda f: (f.parent.name, f.name)):
        h.update(f"{f.parent.name}/{f.name} ".encode() + hashlib.sha256(f.read_bytes()).digest())
    return h.hexdigest()


def export(name, out=".", stem=None, axes="gltf", side="R", **kw):
    """-> (path of the .glb, note)"""
    stem, out = stem or name, Path(out)
    out.mkdir(parents=True, exist_ok=True)
    parts = make(name, side, **kw)
    glb = out / f"{stem}.glb"
    st = gltf.write(parts, glb, axes, f"{stem}_root", extras={"part": name, "side": side})
    faults, warn = gltf.check(glb), builders.warnings(name, parts)
    mats = gltf.table()
    cut = next((p.info for p in parts if "opening" in p.info), None)
    full = {k: kw.get(k, d) for k, d in builders.signature(name)}
    if full.get("skin_file"):
        full["skin_file"] = Path(full["skin_file"]).name
    note = {
        "part": name, "file": glb.name, "bytes": st["bytes"], "sha256": hashlib.sha256(glb.read_bytes()).hexdigest(),
        "axes": gltf.AXES_NOTE[axes], "origin": builders.NOTES[name]["where"], "size": st["size"], "triangles": st["triangles"], "vertices": st["vertices"],
        "nodes": st["nodes"],
        **({"fit": {"what": FIT, **gltf._num(cut["fit"], 3), "opening": gltf._num(cut["opening"] @ gltf.AXES[axes].T, 4)}} if cut else {}),
        "materials": {k: {"rgba_linear": list(mats[k][0]), "metallic": mats[k][1], "roughness": mats[k][2]} for k in st["materials"]},
        "params": gltf._num(full), "quality": "fast" if fast() else "full",
        "shape": builders.NOTES[name]["shape"], "evidence": "inf: every number is an invented design value of a generic part, no aeroplane or engine is meant" + ("" if not kw else "; the parameters given on the command line are the caller's"),
        "licence": LICENCE, "made_by": "hwd3d/tools/models/fleet/parts/export.py", "sources_sha256": sources(), "faults": faults, "warnings": warn}
    (out / f"{stem}.json").write_text(json.dumps(note, indent=1) + "\n", encoding="utf8")
    return glb, note, parts


def main():
    if hasattr(signal, "SIGPIPE"):
        signal.signal(signal.SIGPIPE, signal.SIG_DFL)                                           # `| head` is no error
    opt = lambda k, d=None: next((a.split("=", 1)[1] for a in ARGS if a.startswith(f"--{k}=")), d)
    words = [a for a in ARGS if not a.startswith("--")]
    if opt("sheets"):
        from parts import sheet
        for p in sheet.catalogue(opt("sheets"), only=words):
            print(p)
        return 0
    if "--list" in ARGS or (not words and "--help" not in ARGS):
        for k, fn in builders.PARTS.items():
            print(f"{k:13s} {(fn.__doc__ or '').strip().splitlines()[0]}")
        return 0
    if not words:
        print(__doc__)
        return 0
    name = words[0]
    if name not in builders.PARTS:
        raise SystemExit(f"no part {name!r}; there are: {', '.join(builders.PARTS)}")
    if "--help" in ARGS:
        print(f"{name}: {(builders.PARTS[name].__doc__ or '').strip()}\n\n  origin: {builders.NOTES[name]['where']}\n  defaults: " + "  ".join(f"{k}={','.join(map(str, d)) if isinstance(d, tuple) else int(d) if isinstance(d, bool) else d}"
                                                                                                                                           for k, d in builders.signature(name)))
        return 0
    axes, side = opt("axes", "gltf"), opt("side", "R")
    if axes not in gltf.AXES or side not in ("R", "L"):
        raise SystemExit("--axes=gltf | xfwd    --side=R | L")
    try:
        glb, note, parts = export(name, opt("out", "."), opt("name"), axes, side, **parse(name, words[1:]))
    except ValueError as e:
        raise SystemExit(f"{name}: {e}") from None
    e = note["size"]["extent"]
    print(f"{glb}  {note['bytes']:,} bytes, {note['triangles']:,} triangles, {e[0]:.2f} x {e[1]:.2f} x {e[2]:.2f} m, {len(note['nodes'])} nodes")
    for n in note["nodes"]:
        pv = n.get("pivot")
        print(f"  {n['node']:18s} {n['tris']:7,}  " + (f"{pv['kind']}: " + ", ".join(f"{k} {v}" for k, v in pv.items() if k in ("max", "retract", "open", "seq", "r", "blades", "max_deg", "rpm")) if pv else ""))
    if "slot_needs" in note.get("fit", {}):
        f = note["fit"]
        print(f"  well: {f['slot_needs']:.2f} m over the bearing in the wing, {f['bay_needs']:.2f} m over the wheels from {f['bay_from']:.2f} m inboard; your upper skin: {f['upper_skin']}")
    for f in note["faults"]:
        print("  FAULT", f)
    for f in note["warnings"]:
        print("  WARNING", f)
    if "--sheet" in ARGS:
        from parts import sheet
        print(" ", sheet.one(parts, str(glb.with_suffix(".jpg"))))
    return 1 if note["faults"] else 0


if __name__ == "__main__":
    sys.exit(main())
