"""
Parts -> an ordinary glTF 2.0 file, and the pose of its nodes.

    write(parts, path, axes='gltf', ...)     one node per part, one mesh per node, one primitive per material; core glTF 2.0 only: float32 POSITION and NORMAL, uint16 / uint32 indices, metallic-
                                             roughness factors, no texture, no extension.  A node's translation is its pivot; its rotation is left at identity (the pose of rest)
    check(path)                              reads the file back: chunks, accessors, index range, unit normals, winding -> [fault]
    pose(parts, state)                       {part id: 4 x 4} in model axes: the same arithmetic as js/aircraft/parts_kin.js, for pictures and for its test

Axes of the file: 'gltf'  X starboard, Y up, Z aft (as every .glb of hwd3d and pc12)     'xfwd'  X forward, Y up, Z starboard (the aircraft frame of sfo3d, sha3d and hwd3d at run time).
Both are turns of the model axes (x aft, y starboard, z up), so the winding is kept.  ALL vectors of a pivot are written in the axes of the file (pivot.axes names them).

extras.pivot = {kind, origin, axis, axes, ...}; + turns right-handed about `axis`; angles in degrees:
    flap        max, settings, travel [m at max], path [[deg, tx, ty, tz], ...] (metres added after the turn; goes before travel), lever (the flap angle at which this node is at its own `max`, for what only
                follows the flap: the tail of a track fairing)
    spoiler     open       gear  retract       gear_door  open, seq 'transit' | 'down', rest       brace  role, gear, A, B0, K0, L1, L2, bend
    spin        blades, rpm?       pitch  feather, reverse       steer  max_deg       wheel  r (rolling radius, m), strobe (number of equal openings)
    rotor       role, ratio, rpm, blades       blade_flap  droop, cone
"""
from __future__ import annotations
import json
import struct
from pathlib import Path

import numpy as np

from lib.assemble import merged
from lib.kernel import MATERIALS, rotation_about

AXES = {"gltf": np.array([[0, 1.0, 0], [0, 0, 1.0], [1.0, 0, 0]]), "xfwd": np.array([[-1.0, 0, 0], [0, 0, 1.0], [0, 1.0, 0]])}
AXES_NOTE = {"gltf": "X starboard, Y up, Z aft; metres", "xfwd": "X forward, Y up, Z starboard; metres"}

# materials of the parts that the library has no name for: (linear rgba, metallic, roughness) [inf: design values]
EXTRA = {
    "fan_dark":     ((0.045, 0.047, 0.052), 0.15, 0.34),                                      # composite blade
    "fan_metal":    ((0.42, 0.43, 0.45), 0.90, 0.30),
    "spinner_grey": ((0.10, 0.105, 0.115), 0.0, 0.32),
    "liner_grey":   ((0.34, 0.35, 0.36), 0.05, 0.55),
}
_POINTS, _DIRS = ("origin", "A", "B0", "K0"), ("axis", "travel", "bend")


def table(extra=None):
    """All materials: the library's, EXTRA and the caller's."""
    return {**MATERIALS, **EXTRA, **(extra or {})}


class Look:
    """What lib.raster asks of a type's numbers: the materials."""
    materials = EXTRA


def _num(v, n=6):
    if isinstance(v, dict):
        return {k: _num(q, n) for k, q in v.items()}
    if isinstance(v, (list, tuple, np.ndarray)):
        return [_num(q, n) for q in v]
    if isinstance(v, (bool, np.bool_)):
        return bool(v)
    if isinstance(v, (int, np.integer)):
        return int(v)
    if isinstance(v, (float, np.floating)):
        return round(float(v), n) + 0.0
    return v


def pivot_out(pv, axes="gltf"):
    """A pivot record of the library in the axes of the file."""
    M, out = AXES[axes], {}
    for k, v in pv.items():
        if v is None:
            continue
        if k in _POINTS + _DIRS:
            v = M @ np.asarray(v, float)
        elif k == "path":
            v = [[row[0], *(M @ np.asarray(row[1:], float))] for row in v]
        out[k] = v
    return _num({**out, "axes": axes}, 8)                                                        # a brace that is almost straight multiplies a rounding error by 30


def write(parts, path, axes="gltf", name="part", extras=None, materials=None):
    """-> dict(bytes, triangles, vertices, nodes=[...], materials=[...], size)"""
    M, mats, by = AXES[axes], table(materials), {p.id: p for p in parts}
    origin = {k: (np.asarray(p.pivot["origin"], float) if p.pivot else np.zeros(3)) for k, p in by.items()}
    blob, views, accs, meshes, nodes, used = bytearray(), [], [], [], [], []
    info, lo, hi = [], np.full(3, 1e9), np.full(3, -1e9)

    def view(a, target):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": a.nbytes, "target": target})
        blob.extend(a.tobytes())
        return len(views) - 1

    def acc(a, ctype, typ, target, bounds=False):
        q = {"bufferView": view(a, target), "componentType": ctype, "count": len(a), "type": typ}
        if bounds:
            q.update(min=[float(v) for v in a.min(0)], max=[float(v) for v in a.max(0)])
        accs.append(q)
        return len(accs) - 1

    def make(pid):
        nonlocal lo, hi
        p, o, prims, tris = by[pid], origin[pid], [], {}
        for m, mat in merged(p.meshes):
            V, N = ((m.V - o) @ M.T).astype("<f4"), (m.N @ M.T).astype("<f4")
            F = m.F
            F = F[np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) > 1e-12]
            keep, F = np.unique(F, return_inverse=True)                                       # vertices in use
            V, N, F = V[keep], N[keep], F.reshape(-1, 3)
            if not len(F):
                continue
            w = np.round(np.c_[V * 2e5, N * 5e2]).astype(np.int64)                            # twins of 5 micrometres and equal normal are joined
            _, first, inv = np.unique(w, axis=0, return_index=True, return_inverse=True)
            V, N, F = V[first], N[first], inv.ravel()[F]
            F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
            if mat not in used:
                used.append(mat)
            small = len(V) < 65535
            prims.append({"attributes": {"POSITION": acc(V, 5126, "VEC3", 34962, True), "NORMAL": acc(N, 5126, "VEC3", 34962)},
                          "indices": acc(F.ravel().astype("<u2" if small else "<u4"), 5123 if small else 5125, "SCALAR", 34963), "material": used.index(mat), "mode": 4})
            tris[mat] = len(F)
            w = m.V @ M.T
            lo, hi = np.minimum(lo, w.min(0)), np.maximum(hi, w.max(0))
        node = {"name": pid}
        t = M @ (o - (origin[p.parent] if p.parent in by else 0))
        if np.abs(t).max() > 0:
            node["translation"] = _num(t)
        if prims:
            meshes.append({"name": pid, "primitives": prims})
            node["mesh"] = len(meshes) - 1
        ex = {"part": pid, "tris": sum(tris.values())}
        if p.pivot:
            ex["pivot"] = pivot_out(p.pivot, axes)
        for k in ("carries", "stands_on"):
            if k in p.info:
                ex[k] = p.info[k]
        node["extras"] = ex
        info.append({"node": pid, "parent": p.parent if p.parent in by else None, "tris": sum(tris.values()), "materials": tris, **({"pivot": ex["pivot"]} if p.pivot else {})})
        kids = [make(c) for c in by if by[c].parent == pid]
        if kids:
            node["children"] = kids
        nodes.append(node)
        return len(nodes) - 1

    root = {"name": name, "children": [make(k) for k, p in by.items() if p.parent not in by], "extras": {"axes": axes, **(extras or {})}}
    nodes.append(root)
    gl = {"asset": {"version": "2.0", "generator": "hwd3d fleet parts (tools/models/fleet/parts/export.py)"}, "scene": 0, "scenes": [{"nodes": [len(nodes) - 1]}], "nodes": nodes, "meshes": meshes,
          "materials": [], "accessors": accs, "bufferViews": views}
    for k in used:
        rgba, met, rough = mats[k][:3]
        c = [float(v) for v in rgba] + [1.0] * (4 - len(rgba))
        gl["materials"].append({"name": k, "pbrMetallicRoughness": {"baseColorFactor": c, "metallicFactor": float(met), "roughnessFactor": float(rough)}, "doubleSided": True, **({"alphaMode": "BLEND"} if c[3] < 1 else {})})
    while len(blob) % 4:
        blob.append(0)
    gl["buffers"] = [{"byteLength": len(blob)}]
    js = json.dumps(gl, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    data = struct.pack("<4sII", b"glTF", 2, 28 + len(js) + len(blob)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(blob), b"BIN\0") + bytes(blob)
    Path(path).write_bytes(data)
    return dict(bytes=len(data), triangles=sum(q["tris"] for q in info), vertices=sum(accs[p["attributes"]["POSITION"]]["count"] for m in meshes for p in m["primitives"]), nodes=info, materials=used,
                size=_num({"min": lo, "max": hi, "extent": hi - lo}, 4))


def check(path) -> list:
    """Reads a file of write() back -> faults."""
    d, bad = Path(path).read_bytes(), []
    magic, ver, n = struct.unpack_from("<4sII", d)
    if magic != b"glTF" or ver != 2 or n != len(d):
        return ["header"]
    nj = struct.unpack_from("<I", d, 12)[0]
    g, b = json.loads(d[20:20 + nj]), d[28 + nj:]
    if g.get("extensionsUsed") or g.get("extensionsRequired"):
        bad.append("extensions")
    typ = {5126: "<f4", 5123: "<u2", 5125: "<u4"}

    def get(i):
        a = g["accessors"][i]
        v = g["bufferViews"][a["bufferView"]]
        k = {"VEC3": 3, "SCALAR": 1}[a["type"]]
        return np.frombuffer(b, typ[a["componentType"]], a["count"] * k, v["byteOffset"]).reshape(-1, k)
    for m in g["meshes"]:
        for p in m["primitives"]:
            V, N, F = get(p["attributes"]["POSITION"]), get(p["attributes"]["NORMAL"]), get(p["indices"]).reshape(-1, 3)
            tag = f"{m['name']} / {g['materials'][p['material']]['name']}"
            if set(p["attributes"]) != {"POSITION", "NORMAL"}:
                bad.append(f"{tag}: attributes {sorted(p['attributes'])}")
            if F.max() >= len(V):
                bad.append(f"{tag}: index out of range")
            if not np.isfinite(V).all() or np.abs(np.linalg.norm(N, axis=1) - 1).max() > 1e-3:
                bad.append(f"{tag}: positions or normals")
            fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
            against = np.sum(fn * N[F].sum(1), 1) < 0
            share = np.linalg.norm(fn[against], axis=1).sum() / max(np.linalg.norm(fn, axis=1).sum(), 1e-12)
            if share > 0.01:
                bad.append(f"{tag}: {100 * share:.1f} % of the area is wound against its normals")
    return bad


# ------------------------------------------------------------------------------------------------ pose
DOOR_T = 0.12                       # share of the gear cycle in which the doors open, and close (js/aircraft/kinematics.js)


def _smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def gear_sequence(gear):
    """gear 1 = down .. 0 = up -> share of the leg's travel, of a 'transit' door, of a 'down' door."""
    s = min(1.0, max(0.0, 1 - gear))
    shut = 1 - _smooth((s - (1 - DOOR_T)) / DOOR_T)
    return dict(leg=_smooth((s - DOOR_T) / (1 - 2 * DOOR_T)), transit=_smooth(s / DOOR_T) * shut, down=shut)


def path_at(path, deg):
    """Shift (3,) of a flap path [[deg, tx, ty, tz], ...] at an angle."""
    P = np.asarray(path, float)
    return np.array([np.interp(deg, P[:, 0], P[:, k]) for k in (1, 2, 3)])


def pose(parts, state=None) -> dict:
    """{part id: 4 x 4 matrix (model axes) that carries the part from rest}.  state: flap (deg), gear (1 down .. 0 up), spoiler (0 .. 1), steer (deg), spin (deg), wheel_s (metres rolled), blade_pitch (deg), rotor (deg)."""
    s, by, out = {"flap": 0.0, "gear": 1.0, "spoiler": 0.0, "steer": 0.0, "spin": 0.0, "wheel_s": 0.0, "blade_pitch": 0.0, "rotor": 0.0, "rotor_k": 0.0, **(state or {})}, {p.id: p for p in parts}, {}
    seq = gear_sequence(s["gear"])

    def own(p):
        pv = p.pivot
        k, tr = pv["kind"], None
        if k == "flap":
            a = min(max(s["flap"], 0.0) * pv["max"] / pv.get("lever", pv["max"]), pv["max"])
            tr = path_at(pv["path"], a) if pv.get("path") else np.asarray(pv["travel"], float) * a / pv["max"] if pv.get("travel") else None
        elif k == "gear":
            a = pv["retract"] * seq["leg"]
        elif k == "gear_door":
            a = pv["open"] * (seq[pv.get("seq", "transit")] - pv.get("rest", 0.0))
        else:
            a = {"spoiler": lambda: pv["open"] * s["spoiler"], "steer": lambda: s["steer"] * (1 - min(1.0, seq["leg"] / 0.05)), "spin": lambda: s["spin"], "wheel": lambda: np.degrees(s["wheel_s"] / pv["r"]),
                 "pitch": lambda: min(max(s["blade_pitch"], pv["reverse"]), pv["feather"]), "rotor": lambda: s["rotor"] * pv.get("ratio", 1.0),
                 "blade_flap": lambda: -(pv["cone"] + pv["droop"]) * s["rotor_k"] ** 2}.get(k, lambda: 0.0)()
        M = rotation_about(pv["axis"], np.radians(a), pv["origin"])
        if tr is not None:
            M[:3, 3] += tr
        return M

    def go(pid):
        if pid not in out:
            p = by[pid]
            up = go(p.parent) if p.parent in by else np.eye(4)
            if p.pivot and p.pivot["kind"] == "brace":
                _brace(pid)
            else:
                out[pid] = up @ own(p) if p.pivot else up
        return out[pid]

    def _brace(pid):
        from lib.gear import solve_knee
        p = by[pid]
        u = p if p.pivot["role"] == "upper" else by[p.parent]
        lo, pv = next(q for q in parts if q.parent == u.id and q.pivot and q.pivot["kind"] == "brace"), u.pivot
        x, B0, K0 = (np.asarray(pv[k], float) for k in ("axis", "B0", "K0"))
        A_, B = np.asarray(pv["A"], float), (go(pv["gear"]) @ np.r_[B0, 1])[:3]
        K = solve_knee(A_, B, pv["L1"], pv["L2"], x, pv["bend"])

        def ang(a, b):
            a, b = a - x * (a @ x), b - x * (b @ x)
            return np.arctan2(x @ np.cross(a, b), a @ b)
        a1, a2 = ang(K0 - A_, K - A_), ang(B0 - K0, B - K)
        out[u.id] = rotation_about(x, a1, A_)
        out[lo.id] = out[u.id] @ rotation_about(x, a2 - a1, K0)
    for pid in by:
        go(pid)
    return out


def posed(parts, state=None) -> list:
    """Copies of the parts in the pose (for lib.raster and lib.verify)."""
    from lib.kernel import Bag, Part
    P, out = pose(parts, state), []
    for p in parts:
        q = Part(p.id, p.name, p.step, parent=p.parent, pivot=p.pivot, group=p.group, info=p.info)
        q.meshes = list(p.meshes) if np.allclose(P[p.id], np.eye(4)) else Bag(p.meshes).moved(P[p.id]).meshes
        out.append(q)
    return out
