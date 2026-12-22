#!/usr/bin/env python3 -B
"""
Build one aircraft type of the fleet: types/<type>/ -> <type>.glb (plain glTF) + <type>_meta.json (packages A1 and T*; contract: README.md).

    nice -n 19 env OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python3 -B tools/models/fleet/build.py c172 [options]          (from hwd3d/)

      --fast              kernel quality 1 and grids twice as coarse; faults are printed but do not fail the build
      --out=<dir>         output directory (default out/fleet/build)
      --sheet[=<layout>:<palette>]  also <type>_sheet.jpg, six views, painted (default: the first layout, palette Harbor)          --l3   the sheet shows the far shape
      --liveries          also <type>_liveries.jpg: every layout in every palette of the class          --no-shade  the sheet without paint
      --module=<name>     types/<type>/<name>.py supplies build(P, ctx) instead of build_type.py; no dimension check, no layouts
      --opt=<word>        passed to the type in ctx.options (repeatable)
      --list              the types there are

Exit code 1 when the numbers, the part tree or a check has a fault that types/<type>/checks.json does not excuse (full build), or anything raised.
"""
from __future__ import annotations
import json
import os
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
ARGS = sys.argv[1:]
FAST = "--fast" in ARGS
os.environ["PC12_RES"] = "1" if FAST else "2"           # before the kernel is imported (cad/res.py reads it once)
HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from lib import assemble, livery, raster, verify                                   # noqa: E402
from lib.params import HWD, TYPES, load_type, type_module                          # noqa: E402


def opt(key, default=None):
    return next((a.split("=", 1)[1] for a in ARGS if a.startswith(f"--{key}=")), default)


def build(name, out, module="build_type", options=()):
    """Build a type -> (parts, meta, faults)."""
    t0 = time.time()
    out.mkdir(parents=True, exist_ok=True)
    P = load_type(name)
    facts = P.check()
    ctx = assemble.Build(P, out, options)
    parts = list(type_module(name, module).build(P, ctx))
    if not parts:
        raise SystemExit(f"{name}: build() returned no parts" + (f"; still stubs: {', '.join(sorted(set(ctx.pending)))}" if ctx.pending else ""))
    faults = assemble.check_parts(parts, P)
    rows, layouts, lay = [], None, {}
    if module == "build_type":
        rows = verify.dimensions(parts, P) + verify.ground_contact(parts) + verify.clearances(parts, P) + ctx.checks
        lay = type_module(name, "layouts").LAYOUTS
        layouts = livery.export_layouts(lay, ctx.att, parts)
        faults += livery.check_layouts(lay, P.livery_class, ctx.body, ctx.root)
    excused = json.loads((TYPES / name / "checks.json").read_text()) if (TYPES / name / "checks.json").exists() else {}
    stem = "_".join([name.lstrip("_"), *([module] if module != "build_type" else options)])
    glb = out / f"{stem}.glb"
    size, stats, anchors = assemble.write_glb(parts, str(glb), P)
    meta = assemble.write_meta(parts, out / f"{stem}_meta.json", P, glb, anchors, stats, layouts, rows, facts + faults, ctx.pending)
    n = meta["tris"]
    print(f"{P.icao} {P.name}: {len(parts)} parts, {n['L0']:,} triangles (interior {n['interior']:,}, far shape {n['L3']:,}), {size / 1e6:.2f} MB, {time.time() - t0:.1f} s"
          f"{', FAST' if FAST else ''}\n  {glb.relative_to(HWD) if glb.is_relative_to(HWD) else glb}  sha256 {meta['_provenance']['glb_sha256'][:16]}")
    f = meta["frame"]
    print("  frame " + "  ".join(f"{k} {f[k]:.3f}" for k in ("L", "span", "H", "xMain", "xNose", "track", "wheelbase") if k in f))
    print(verify.report(rows))
    for q in facts:
        print("  FACTS", q)
    for q in faults:
        print("  PART ", q)
    if ctx.pending:
        print("  library functions still stubs (stand-ins used):", ", ".join(sorted(set(ctx.pending))))
    for a in ARGS:
        if a == "--sheet" or a.startswith("--sheet="):
            q = (opt("sheet") or "").split(":")
            pal = next((v for v in q if v in livery.PALETTES), None if "--no-shade" in ARGS else "Harbor")
            one = lay.get(next((v for v in q if v in lay), next(iter(lay), None))) if "--no-shade" not in ARGS else None
            print("  picture", raster.sheet(parts, str(out / f"{stem}_sheet.jpg"), P, palette=pal, layout=one, att=ctx.att, level="L3" if "--l3" in ARGS else "L0"))
        if a == "--liveries" and lay:
            print("  picture", livery.contact_sheet(parts, lay, P.livery_class, str(out / f"{stem}_liveries.jpg"), ctx.att, exclude=P.livery.get("exclude", ()), P=P))
    return parts, meta, facts + faults + verify.failed(rows, excused)


def main():
    names = [a for a in ARGS if not a.startswith("--")]
    if "--list" in ARGS or not names:
        print("types:", " ".join(assemble.type_dirs()) or "(none)")
        return 0 if "--list" in ARGS else 2
    out = Path(opt("out", HWD / "out/fleet/build"))
    bad = 0
    for name in names:
        bad += bool(build(name, out if out.is_absolute() else Path.cwd() / out, opt("module", "build_type"), [a.split("=", 1)[1] for a in ARGS if a.startswith("--opt=")])[2])
    return 1 if bad and not FAST else 0


if __name__ == "__main__":
    sys.exit(main())
