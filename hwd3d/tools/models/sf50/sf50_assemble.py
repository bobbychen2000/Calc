"""
Assembly writer for the SF50: parts -> glTF 2.0 binary (KHR_mesh_quantization, 16-bit normals, KHR clear coat / specular; the
meshes of one part share one quantisation grid, so the vertices of a paint boundary dequantise to the same point) with the
pc12 node conventions:
  part node  : name = part id, translation = pivot origin relative to the parent part's origin (glTF axes),
               extras = {part, name, step, group, qty, note, tris, info, pivot?}
  mesh nodes : '<part>#<k>' children carrying the de-quantisation transform; a mesh added as '<material>#line' is a panel gap's seal, drawn as a
               line (primitive extras {line: true}; tools/models/pc12/glbpack.mjs lines, js/aircraft/detailed.js 'acline')
  light nodes: 'light:<kind>' children, extras.light = '<kind>' (+ colour, src obs/inf, basis) - js/aircraft/glb.js reads these
  reg panels : part 'reg_panel_L/R', extras.info.reg_panel = {centre, normal, up, length, height} (model axes)
"""
from __future__ import annotations
import numpy as np

from sf50_kernel import GLBBuilder, Mesh, to_gl, MATERIALS


def _jsonable(o):
    if isinstance(o, dict):
        return {k: _jsonable(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_jsonable(v) for v in o]
    if isinstance(o, np.ndarray):
        return o.tolist()
    if isinstance(o, (np.floating,)):
        return float(o)
    if isinstance(o, (np.integer,)):
        return int(o)
    return o


def sound_normals(m):
    """Unit normals; a vertex whose own normal degenerated (a pole of a builder grid) takes the mean of its faces."""
    N = np.nan_to_num(np.asarray(m.N, float))
    L = np.linalg.norm(N, axis=1)
    bad = L < 0.5
    if bad.any():
        fn = np.cross(m.V[m.F[:, 1]] - m.V[m.F[:, 0]], m.V[m.F[:, 2]] - m.V[m.F[:, 0]])
        A = np.zeros_like(N)
        for k in range(3):
            np.add.at(A, m.F[:, k], fn)
        LA = np.linalg.norm(A, axis=1)
        ok = LA > 1e-14
        A[ok] /= LA[ok, None]
        A[~ok] = [0.0, 0.0, 1.0]
        N[bad] = A[bad]
        L = np.linalg.norm(N, axis=1)
    return N / np.maximum(L, 1e-12)[:, None]


def merged(meshes):
    """One mesh per material (the draw order and the shared vertices of each stay as built)."""
    by = {}
    for m, mat in meshes:
        if m is not None and m.nf:
            by.setdefault(mat, []).append(Mesh(m.V, m.F, sound_normals(m)))
    return [(ms[0] if len(ms) == 1 else Mesh.merge(ms), mat) for mat, ms in by.items()]


def light_src(a):
    """(src, basis) of a light anchor (fix round 3, finding V1): a 'src' field holds only 'obs' / 'inf' (the provenance rule
    of tools/check_airport.py); the evidence text goes to 'basis'. An anchor is a model position, so it is 'inf' unless its
    text says 'obs' and nothing inferred."""
    text = a.get("basis") or a.get("src")
    if text in ("obs", "inf"):
        return text, None
    src = "obs" if text and "[obs" in text and "inf" not in text else "inf"
    return src, text


def write_glb(parts, path, meta=None, quantize=True):
    gb = GLBBuilder(quantize=quantize, normal_bits=16)
    used = sorted({mat.split("#")[0] for p in parts.values() for _, mat in p.meshes})
    for name in used:
        rgba, met, rough, *ext = MATERIALS[name]
        gb.material(name, rgba, met, rough, double_sided=True, ext=ext[0] if ext else None)
    ids = list(parts.keys())
    origin_of = {pid: (np.asarray(parts[pid].pivot["origin"], float) if parts[pid].pivot else np.zeros(3)) for pid in ids}
    node_of = {}
    anchors = {}

    def make(pid):
        if pid in node_of:
            return node_of[pid]
        p = parts[pid]
        kids = []
        ms = merged(p.meshes)
        grid = gb.grid([m for m, _ in ms], origin=origin_of[pid]) if ms and quantize else None
        for k, (m, mat) in enumerate(ms):
            kids.append(gb.mesh_node(f"{pid}#{k}", m, gb.mat_index[mat.split("#")[0]], origin=origin_of[pid], grid=grid))
            if mat.endswith("#line"):
                gb.meshes[-1]["primitives"][0]["extras"] = {"line": True}
        for cid in [c for c in ids if parts[c].parent == pid]:
            kids.append(make(cid))
        info = dict(p.info)
        la = info.pop("light_anchors", None)
        if la:
            for kind, a in la.items():
                pt = np.asarray(a["p"], float)
                src, basis = light_src(a)
                kids.append(gb.node(f"light:{kind}", translation=to_gl(pt - origin_of[pid]),
                                    extras={"light": kind, "colour": a.get("colour"), "src": src, "basis": basis}))
                anchors[kind] = {"p": pt.tolist(), "p_gl": to_gl(pt).tolist(), "part": pid, "colour": a.get("colour"),
                                 "src": src, "basis": basis}
        parent_origin = origin_of[p.parent] if p.parent else np.zeros(3)
        extras = dict(part=pid, name=p.name, step=p.step, group=p.group, qty=p.qty, note=p.material_note,
                      explode=to_gl(np.asarray(p.explode, float)).tolist(), tris=int(p.tri_count()), info=_jsonable(info))
        if p.pivot:
            pv = dict(p.pivot)
            pv["origin"] = to_gl(np.asarray(pv["origin"], float)).tolist()
            pv["axis"] = to_gl(np.asarray(pv["axis"], float)).tolist()
            extras["pivot"] = _jsonable(pv)
        node_of[pid] = gb.node(pid, translation=to_gl(origin_of[pid] - parent_origin), children=kids, extras=extras)
        return node_of[pid]

    roots = [make(pid) for pid in ids if parts[pid].parent is None]
    root = gb.node("SF50", children=roots, extras=_jsonable(meta or {}))
    size = gb.write(path, [root], asset_extras={"generator_note": "hwd3d SF50 build (tools/models/sf50, vendored loftkit kernel)"})
    return size, gb.stats, anchors
