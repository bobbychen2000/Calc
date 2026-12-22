# Vendored "loftkit" kernel (own work of this repository)

Byte-for-byte copies of modules of this repository's `pc12/` project, taken **2026-12-22** from branch
`claude/pc12-modeling-migration-jcghrf` @ `ce305b33` (the newest PC-12 model). Vendored so that the hwd3d model builders do not
depend on which `pc12/` version a branch carries, and so that nothing is ever written into `pc12/`.

| file | copied from | what |
|---|---|---|
| `cad/mesh.py` | `pc12/cad/mesh.py` | meshes, grid surfaces, implicit trimming, revolve / sweep / super-ellipsoid |
| `cad/glb.py` | `pc12/cad/glb.py` | glTF writer: quantised positions, 16-bit normals, clear-coat / specular / sheen, shared grids |
| `cad/res.py`, `cad/refine.py` | same names | tessellation quality (`PC12_RES`, default 2) and curvature-adaptive refinement |
| `cad/sdf2d.py` | same name | 2-D signed distances |
| `model/{lifting,airfoil,parts}.py` | same names | lifting surfaces, sections, the `Part` record |

Do not edit these copies: change `pc12/` (its own project) and copy again, recording the commit here.
