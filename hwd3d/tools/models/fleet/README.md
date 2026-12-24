# Fleet models: the library and its frozen API

> **Before you integrate, fix or review (2026-12-23):** what is handed to you in a prompt may be cut. The full reports of all packages are written by `python3 -I out/fleet/reports/make.py` to `out/fleet/reports/*.json` (local): run it and read those of your subject to the end.
> The one written list of open items is `docs/OPEN_ITEMS.md` (areas A, R, S and the checks W, T that your change touches): go through it, take what is yours, and name in your report the number of every item you closed (with its confirmation), left, or found new. Nothing may be dropped.

Builds detailed exterior models of the aircraft types common at Hayward (owner decision OD5). The design is `docs/phase3_fleet_design.md`; this file is what
the packages code against. **The signatures, ids, pivot senses, materials and file formats below are frozen (package A1, 2026-12-22): later changes are
additions.** Wishes go to `out/fleet/design/requests/<package>.md`, answered by the owner of the file.

**State (A1):** everything A1 owns works: `kernel, surf, params, body, glazing, wing, tail, coarse, livery, assemble, verify, raster`, `build.py` and the demo aircraft. A function anywhere in `lib/` that raises
`NotImplementedError` is still a stub; its docstring is the specification (inputs, units, frame, result).

## Run

```bash
cd hwd3d
nice -n 19 env OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python3 -B tools/models/fleet/build.py _demo --fast --sheet=crest:Harbor
#   -> out/fleet/build/demo.glb, demo_meta.json, demo_sheet.jpg      (types: <type>.glb ...; a leading "_" is dropped from the file name)
#   --out=<dir>  --sheet=<layout>:<palette>  --l3 (picture of the far shape)  --liveries (every layout x palette of the class)  --module=<file>  --opt=<word>  --list
#   exit code 1 = a fault in a full build that types/<type>/checks.json does not excuse
python3 -B tools/models/fleet/build.py _demo --opt=rotor                      # the demo with a main and a tail rotor -> demo_rotor.glb
python3 -B tools/models/fleet/build.py _demo --module=kits --opt=nacelle --sheet   # one kit of package A2 alone (types/_demo/kits.py)
```

`--fast` sets the kernel's quality to 1 and doubles every grid step; use it while iterating (the demo: 9 s fast, 15 s full). The quality (`PC12_RES`) is the only global, read once at import.
At full quality the kernel's round primitives take up to twice the segments asked for: wrap small or hidden pieces in `with res.coarse():` (from `lib.kernel`) to stay in budget.

## A type

`types/<type>/`, one owner: `params.py` (`P = TypeParams(...)`, numbers only), `facts.json` + `FACTS.md` (evidence), `build_type.py` (`def build(P, ctx) -> [Part]`), `layouts.py`
(`LAYOUTS = {name: Layout}`), `checks.json` (allowed exceptions: `{"<check>": "reason"}`; `wells`, `openings`: header of `test_fleet.mjs`). Copy `types/_demo/` to start: `build_type.py` there is a strut-braced high-wing
single with one call per part. There must never be a `types/__init__.py`: a package called
`types` would hide Python's own module. One type uses another's functions with `C172 = lib.params.type_module('c172', 'build_type')`.

- **Numbers.** Every number is `V(value, 'obs' | 'inf', fact id)` in SI units, every table `Tab(rows, tag, fact id)`; both behave as float and tuple. `P.check()` finds bare numbers, ids
  without a row, values that differ from their row by more than rounding, obs rows without source or quoted figure, quotes missing from `FACTS.md` and rows nobody cites. The row
  schema is in the header of `lib/params.py`. A row with `value: null` and a `basis` line carries a fitted table or a modelling choice.
- **Never committed:** makers' drawings and the raw records of measuring them (they stay in `out/` or `refs/cache/local/models/`). The parameters of a type follow the drawings as closely as possible (`docs/PLAN.md` OD18); what is not printed is tagged inf with an honest basis.
- **`ctx`:** `.att` (Attitude), `.fast`, `.out`, `.options`, `.use(call, stand_in)`: runs the stand-in while a library function is a stub and lists it; `.checks`: append rows of `lib/verify.py` that need the type's Body and
  Wing (`movers_clear`, `surface_travel`, `gear_sweep`, `interior_inside`, `planform_area`, `pane_bulges`); `.body`, `.root`: set them and the layouts are checked against the fuselage and the wing root.
- **Result:** all parts in *parked* axes.

## Shapes: what to know before drawing one

- **Control lines.** `Body` fits a quintic spline to each table, as fair as 2.5 mm + 0.05 % of the length allows (`Body.residuals`), so a reading error does not become a dent. A real edge (windshield base) is a `crease`; give it per line
  (`{'crown': [x]}`). An open end stays open (`cowling()`, `cap()`); a closed one is round. `box` q near 1 makes a slab-sided cabin.
- **Skins are cut in parameter space**, pieces share their rim: windows, panes and frames are flush by construction. `Body.skin` starts from an 8 cm grid and splits where the surface bows more than `sag`, so ask for a finer
  grid only where a picture shows the need. `body.refine` (not `surf.refine`) follows cut lines: it splits only where the line turns.
- **Cowled singles:** `cowling(body, ..., x_back=x)` makes the skin ahead of x, the fuselage is `body.skin(ops, x0=x, around=n)` with the same `around`.
- **Moving surfaces** are cut out of the wing's own surface: skins, beads (`corrugated`), nose, cove, ribs. They get their geometry in `Wing.build()` (once). A surface that ends at the last station takes the tip behind its nose with
  it when it is a rudder or an elevator (`with_tip`). Hinge shares may be a pair (at y0, at y1).
- **Slotted flaps:** the flap slides out under the shroud lip only if its hinge lies ahead of the lip, at about `x_lip - 0.02`; the end gaps grow by what dihedral moves the flap sideways. `tracks`: plates, or canoes as dicts.
- **Fairings:** `Wing.root_fairing`, the `cuffs` of a strut and every tail fillet are `wing.junction()`: a foot of constant width on the surface, a top line walked along the body's skin, tangent to both. Where only part of the
  section meets the body (wing over the cabin, wing under the belly) it covers that part. Skins are trimmed on the body itself, never on the fairing.
- **Lines on skins** are ribbons (`details.seam`, `Wing.seams`): `Wing.free_runs` keeps them off cut-outs, bands, lamps and the fairing.
- **Far shape (L3):** `coarse.far_*`, about 1,100 triangles for the demo (`make_far` there). Give it the Wing, fin and tailplane objects of the detailed model, so the tips agree; flaps as `far_wing(W, without=[W.flap])` + `far_flap(W,
  W.flap)` with the same `nw`; plates (rudder foot, open gear doors, torque links) as `far_plate`; what folds with a leg goes on that leg's mover. Its outline may differ from L0 by 2 % of the area and 80 mm.
- **Look at it:** `raster.sheet(parts, path, P, views=[...], layout=, palette=, att=)`: views are names, directions or `{view, zoom, target}`; `zebra=True` shows every break in a surface; `assemble.posed(parts, {'flap_R': 30})` turns
  movers. `raster.Shot` shades one camera many times. The paint there uses the shader's formulas.

## Axes

x = station, metres aft; y = butt line, + starboard; z = height, ground 0. Metres and degrees in every signature. Rotations are right-handed about their axis.

- **Level axes:** the airframe is lofted with its water lines horizontal, any datum. Layout curves are level too.
- **Parked axes:** as it stands on its gear. `Attitude(pitch, x0, z0, sink)` turns nose-up about the main contact (x0, z0), then lowers by `sink`; `Attitude.from_ground_line(x0, z0, slope)`
  for a type given with a sloping ground line. `att.pose(parts)` once on everything lofted level; **gear, legs and skids are built directly in parked axes** (tyres are flattened on z = 0) with
  attach points from `att.point(p)`.
- **File:** glTF X = y, Y = z, Z = x.

## Records (`lib/kernel.py`)

- `Bag`: loose geometry `[(Mesh, material)]` + lamp anchors: `.add(mesh, material)`, `.take(bag, ...)`, `.lamp(kind, p, colour, src)`, `.moved(M)`, `.mirrored()`, `.repainted(old='new')`.
- `Part`: a node of the file, made with `assemble.new_part(id, pivot, ...)`, which fills name, step, group and parent from the table `assemble.RULES` (design 2.2) and refuses an unknown id. Fields of the
  fleet: `detail=True` (wicks, vanes, whips, steps: not in L2, L3, S0), `lod='L3'` (far shape, ids `l3_*`), `show`. `.take(bag, ...)` adds a Bag.
- `Opening`: a hole in a skin: name, field `g(P, uv)` in metres along the skin (negative inside), rim edge length, info for its filler. Flow: *make openings → `Body.skin(openings)` → fill each
  piece* (`glazing.glaze`), so skin, frame and pane share their vertices.
- Kits build the **right** side; `assemble.both(parts)` adds the left. `spin` and `rotor` parts are not mirrored: both engines turn the same way.

## Pivots (`assemble.pivot(kind, origin, axis, **fields)`)

| kind | + means | axis | fields |
|---|---|---|---|
| `wheel` | rolls **forward** | to port (- y) | `r, strobe?` |
| `flap` `aileron` `elevator` `tab` `trim` | trailing edge **down** | about + y, both sides | flap: `max, settings, travel?, path?, lever?`; aileron: `range (-up, +down), sign`; elevator, trim: `range`; tab: `gearing, range?` (< 0 servo, > 0 anti-servo, 0 trim) |
| `rudder`, its tab | trailing edge to **starboard** | about + z | `range (-port, +starboard)` |
| `spoiler` | trailing edge **up** | about - y | `open` |
| `spin` | clockwise **seen from behind** | forward (- x) | `rpm?, blades?` |
| `pitch` | | outward along the blade | `feather, reverse` (both 0 = fixed pitch) |
| `rotor` | main: counter-clockwise from above; tail: right-handed about ± y | up; ± y | `role 'main' / 'tail', ratio, rpm, blades` |
| `blade_flap` | tip **down** | z × r (r = outward) | `droop` (deg at rest), `cone` (deg at speed), both positive |
| `steer` | nose wheel to the **right** | strut axis pointing **down** | `pedal_deg, max_deg?` |
| `gear`, `gear_door` | | any | `retract`; `open, seq?, rest?` (signed degrees) |
| `brace` | | normal of its plane | `role, gear`; upper link also `A, B0, K0, L1, L2, bend` |

`assemble.check_parts` measures the sense on the geometry of every build and reports a wrong one.

## Materials (`kernel.MATERIALS`, the contract of design 3.4)

Painted faces are **never** a colour: `livery_side` (seen from the side: fuselage, cowl, fin, nacelles, pants, cabin, boom), `livery_plan` (seen from above: wings, tailplane, struts), `slot_upper` … `slot_accent` (a
whole piece in one slot). `seam` and `rivet_row_*` are ribbons (`details.seam`, `details.rivets`), not cuts. Glass: `glass_windshield` on part `windshield` only, `glass_cabin` on `windshield` or
`cabin_windows`, `lens` anywhere, `glass_far` (opaque) on the far shape. Tyres must be `tire*`. The rest is the PC-12 / SF50 table with its values; the panes have the PC-12's clear opacities, a
tinted type overrides them in `TypeParams.materials`. Interior parts: `cockpit_interior`, `cabin_seats`, `cabin_lining`. No door parts: a door is an outline seam, a handle and hinges.

Lamps (`kernel.LAMP_KINDS`): `navL navR tail` (or `tailL tailR`) `beaconTop beaconBot strobeL strobeR strobeTail landL landR taxi`, set by the lamp functions of `lib/details.py`.

## Liveries (`lib/livery.py`)

A `Layout` has two `Zone`s: `side` in (x, z) for `livery_side`, `plan` in (x, |y|) for `livery_plan`; each at most four `Curve`s, a base slot and at most six `Layer`s painted in order. A layer is a band
`lo < d_i < hi`, optionally cut with `lo2 < d_j < hi2`. **Sign of d:** + on the left of the direction in which a line's points are listed (x to the right, z or |y| up): listed nose to tail, + is above
(side) or outboard (plan). Areas: negative inside. Layout names per class are `LAYOUT_NAMES`; the 16 palettes are `PALETTES` (the app reads `js/aircraft/livery_tables.js`, the test compares).

## Files

`<type>.glb`: root node `<ICAO>`; per part a node with extras `{part, name, step, group, qty, note, tris, info, pivot?, detail?, lod?, show?}`; lamps as `light:<kind>` nodes. Read by today's
`js/aircraft/glb.js` as it is. Parts with `lod: 'L3'` feed level 3 only and never the others. Positions and normals are written as
floats (normals to 16 bits): the file is an intermediate, the packer quantises. A build may hold about twice the L0 and interior limits of the design; the limit is checked on the packed file. `rivet_row_*` primitives carry `_AO` whose **second** channel is the position across the row (0 … 1).

`<type>_meta.json`: `frame` {L, span, H, xMain, xNose, track, wheelbase, originGl, contacts}, `attitude`, `power`, `rotor`, `rivets` {pitch, head}, `look`, `deck`, `layouts` (`livery.export_layouts`: rest frame of the
app, polylines), `livery` {exclude}, `limits`, `tris`, `parts`, `pivots`, `light_anchors`, `params` (every V with tag and fact id), `checks`, `problems`, `stubs`, `quality`, `_provenance` (source hashes, file hash).
No clock time and no git state: the same sources give the same bytes. A file with `quality: 'fast'`, with `problems` or with `stubs` must not be packed for the app (the demo may be packed for tests).

## Where this sharpens the design

1. Rivet material is `rivet_row_x`, `rivet_row_y` or `rivet_row_z` (the axis the shader counts the domes on); pitch and head radius are one pair per type (`meta.rivets`); the position across the strip comes
   from the second `_AO` channel, because the rest position alone cannot give it. The packer must bake only the first channel there.
2. `lod: 'L3'` marks the far shape inside the same file; the packer derives L1, L2 and S0 from the untagged parts.
3. Windows are cut in one step (`Opening`), so 1.3's "pane, frame, reveal" come from `glaze()` after `Body.skin()`.
4. `Attitude`: several facts files give level drawings and a parked angle; tyres stand on z = 0 after it.
5. Fixed gear uses the ids `gear_main_*`, `gear_nose` without a pivot; `nose_steer` hangs under `gear_nose` in both cases.
6. `box` rows of a Body are `(x, q, r_top, r_bot[, q_bot])`. Wing and tail stations are given at the chord share `ref` (0.25), twist about it.
7. H of a helicopter includes the main rotor head, not the blades or the tail rotor. Parts tagged `detail` count in no overall dimension.
8. A palette's numbers stand in `lib/livery.py` for the check pictures and in `js/aircraft/livery_tables.js` for the app.
9. Glass of the far shape stands 20 mm (not 5) outside the true skin: the coarse body may bulge by up to its 40 mm where the skin is hollow (rear windows).
10. `H.build()[:1] + elevator(...)`: the elevators of both sides come from `tail.elevator`, because a trim tab sits on one side only.

## Change list (after the freeze: additions and repairs, nothing renamed)

**T1, pilot type C172, 2026-12-22**

| file | change |
|---|---|
| `body.py` | `box` rows may carry a fifth column `q_bot`: the lower half's own rounded-box share (an arched windshield over a slab-sided hull; one share for both halves left a dent in the belly) |
| `prop.py` | the nose bowl follows a cowl that already runs down to the spinner (raked chin) instead of bulging below it; `cowling(back_line=, front_line=)` for joints that are not a straight cut at one station, their fasteners on the upper half only, the joint's line without a hole where the bowl ends; finer screen in the chin opening; fins behind the inlets no longer mirror the sky; `spinner`: a dark core, so that no back face shows through the blade cut-outs; `exhaust_stub`: wall 3.5 mm (L1 is only good to 1.5 mm) |
| `gear.py` | `oleo_nose(crown=, link_lift=)` for a fork inside a wheel fairing; `pant`: a dark floor just inside the slot and the leg hole takes the place of the liner (which had gaps and cost three times the triangles) |
| `wing.py` | `corrugate(width=)` and `corrugated=dict(pitch, depth, width)`: narrow crimped ridges with flat skin between, rows of points only where the ridge turns (sharper than waves and fewer triangles); two cut-outs that touch (flap and aileron): the deeper one gets its end wall up to the neighbour's edge; lamp covers lie in the skin, not 0.3 mm over it |
| `tail.py` | the foot of a rudder is closed on top where it reaches further aft than the rudder |
| `surf.py` | two repairs of `sf50_surf.py` ported: `metric` keeps the plain value where the field jumps (a stray piece of panel line), `cut` refuses a mesh that was lifted off its surface before the cut |
| `kernel.py` | `soap_film`, `dome`: a point that no triangle uses any more stays where it is (singular matrix: the smoke test's `--fast` build broke off in a lamp bay) |
| `details.py` | `mound`: its flat top survives the packer's weld (opposed triangles); `beacon`, `strobe`, `nav_lamp`: bases closed underneath and 8-14 mm deep |

**T1 again, after the review of the pilot, 2026-12-22**

| file | change |
|---|---|
| `verify.py` | **`movers_clear(parts, P)`: every moving surface, the steered wheel and the propeller against every other part**, triangle against triangle, at rest, at both limits, flaps at every setting, elevators as they hang when parked, and the pairs that meet with both deflected. Call it in every type. (`surface_travel` asks the fuselage only: the rudder of the pilot cut the tailplane and all checks passed.) `test_fleet.mjs` repeats it on the packed file. A fitting on which a mover runs names it: `info={"carries": "flap_R"}` |
| `tail.py`, `wing.py` | `elevator(inner=(span at the trailing edge, metres))`, `plain(inner=, root_open=)`: chamfered inner ends, the V-shaped cut-out in which the rudder swings; the fixed tailplane ends at the hinge line over the whole span. **Any type with a rudder between its elevators needs it.** A rudder with a `foot` leaves no fixed fin behind the hinge below it |
| `wing.py` plain surfaces | the lips of the fixed skin end where nose and skin clear them at every angle (they touched at rest, 790 crossings on one aileron); a pair of hinge shares gives a hinge line that is straight in space (it bowed by 8 mm); one grid line per cut-out edge along a whole run (a tongue of skin was left behind the rudder's hinge); 17 instead of 5 sections for the tangent points (a hairline along the hinge) |
| `wing.py` `junction` | both edges stand 0.5 mm over the skins and are turned down into them (`lift`): no nicks where a rounder skin came through between two points; `cut_off`: a fairing that ends at a cove gets flat end walls; a section with a round trailing edge (`faired()`, `round_w()`, now the default of `strut`) needs no fan and does not tear |
| `wing.py` `strut` | `cuffs={"body": {..., "material": "livery_side"}}`: the foot takes the hull's paint |
| `wing.py` `slotted_flap` | `tracks=[dict(y=)]`: track plates inside the cove, hidden while the flap is up (Part `details_tracks_R`, `detail`) |
| `wing.py` `lamp_bay` | lamp heads sit between the two skins, as far back as their rims need (they stuck out under the wing) |
| `prop.py` | with `front_line` the bowl is the body's own section from just ahead of the joint back: the joint no longer waves over the nose |
| `gear.py` | `pant(lines=dict(crown=, keel=, half=, corners=))`: a fairing from its own side view (chamfered tail, straight ramp), squarer below; `oleo_nose(tuck=)`: a fork that fits inside |
| `details.py` | `hinge_cover`: streamlined cover of a door hinge, `livery_side` |
| `coarse.py` | `far_wing` cuts the same notch between chamfered elevators |
| `pack/preview.mjs` | the paint cut halves an edge in both triangles beside it or in none: the specks of light on dark hulls were cracks of the preview, not rivet strips (those are left out of it) |

**T1 again, after the second review, 2026-12-22**

| file | change |
|---|---|
| `params.py` | **drafting helpers**: `sides(...)`, `bends(...)`, `ramp(...)`, `meet(...)`: outlines drawn from a few design numbers (a side = a place and a slope) instead of corner tables; `wing_from_print(mac, taper, ...)`: chords of a wing from printed figures |
| `gear.py` | `fairing_lines(outline, radii, half, tail_r)`: `lines=` of `pant()` from a side view of straight sides; `pant`: a chamfered tail is flat and ends in one round edge (a strip 10 mm high stood out like a thorn). `tyre`: the tread rolls off the ground over 15-20 mm, spokes on both sides of the ends of the patch (kinks and a trapezoid before) |
| `tail.py` | the foot of a rudder: its rear edge may start on the rudder's trailing edge higher up (`foot` outline carried up to where the two meet); a thin wedge follows it (a step of 28 mm before). The foot has the rudder's own section where they join |
| `wing.py` `junction` | the edges of every fairing slope gently under the skin (2.5 mm out, 1 mm deep) instead of an upright wall of 0.7 mm, which overhung after packing and was lit from the wrong side: the dotted light hairline on dark paint |
| `prop.py` | the lips of inlets and chin opening lap 10 mm under the skin (4 before: L1 got slits) |
| `verify.py` | `pane_bulges(body, windshield)`: every water-line section of a windshield that lies in the body's skin must be convex (hollow under 0.5 mm) |

**F, owner of the library from here on, 2026-12-22** (new things are optional: without them a type is built as before; working example of all of them: `types/_demo/kits_jet.py`)

| what | how to use it |
|---|---|
| **Wheels that turn** (`gear.py`, pivot kind `wheel`) | last line of the type's gear function, in parked axes, before `both()`: `parts = gear.turning(parts)`. Rim, hub, bolts and brake disc of `wheel_set`, `main_leg`, `oleo_nose`, `castor_nose` go to `wheel_main_R` / `wheel_nose`; the tyres stay on the leg (they are flat on the ground). + = rolls forward. Three movers more; leave it out where fairings hide the wheels |
| **Flap that runs aft first** (`wing.py`, `flap_path.py`) | `fowler_flap(..., travel=(aft, 0.0), aft_first=2.0)`, also `slotted_flap`: the pivot gets a `path` [[deg, x, y, z], ...]; the height follows from the open slot (`slot=` metres, else 3 % of the flap's chord). `posed`, `movers_clear`, the packer and the tests follow it |
| **Track fairings that do not gape** | `tracks=[dict(y=, x0=, x1=, depth=, half=, split=, droop=deg)]`: the tail of the canoe is a part `fairing_R_1` that droops with the flap (pivot field `lever`); its fixed half stays out of the flap's nose. Give `droop` as a `V` in `params.py`: the test looks for every angle there |
| **Engine with a lofted fan** (`nacelle.engine`) | arguments of `Nacelle`, `fan=dict(dia=, n=, hub=hub / tip radius, ...)` (all words: docstring; blades and spinner: `parts/fan.py`). `detail=1` 141, `detail=2` 435 triangles a blade. New materials `fan_dark`, `fan_metal`, `spinner_grey`, `liner_grey` |
| `verify.lining_closed(parts, ctx.att)` | new check: no hole between two pieces of cabin lining or beside a window. Call it in every type with a `cabin_lining`. A floor that steps is **one** call now: `cabin_lining(b, x0, x1, [(x0, z0), (x_step, z1)], ...)`; two calls end to end left a triangular hole in the ceiling of the C172. Make the windows' `reveal` 3 mm deeper than the lining's `offset` and let the lining lap over it (`grow=-0.003`): with a shallower one light came through the slit in single pixels. `types/_demo` does it so (`reveal=0.023`, `offset=0.02`, `grow=-0.003`); with 20 mm reveals and a lining 30 mm inside the hull it had a gap of 19 mm beside the windshield |
| `verify.gear_sweep` | also: the folded legs of both sides stay 5 cm apart |
| `details.outline_seam` | goes through the outline's own points: round corners are round, sharp ones sharp (before, one point every 2 cm: polygons). `Outline.poly` divides wide fillets finer (a chord lies at most 0.12 mm inside its arc) |
| `body.cut` | a sharp corner of an opening is cut out whole (a tongue of skin was left over the corners of spoilers); spoiler openings have exact corners |
| `slotted_flap`, `fowler_flap` | a hinge line with dihedral or sweep carries the flap sideways: half of that is taken back by the travel, so the end gaps are narrower and equal on both sides |
| **`Body(p_top=)`** | an exponent of its own for y in the upper half: \|y / half\|^p_top + \|z\|^n_top = 1. Two exponents let the hull's shoulder beside a windshield lie as low as drawn while every water-line section of the pane stays convex, which one exponent does not (C172: the lower edge of the glass up to 54 mm too high before, 29 mm now; the rest needs a deck that dips: types/c172/FACTS.md section 7) |
| `params.fair` (by T1b) | a crown or keel line from a few nodes with slopes |
| `Wing.plain(gap=(inner, outer))` | different clearances at the two ends of an aileron or elevator |
| `body.tidy(m)` (by T4) | collapses the crumbs a cut skin has round the tip of a nose (edges under 0.9 mm); no open edge moves by more than 0.3 mm |
| plain surfaces: the nose meets its own skins | the round nose of an aileron, elevator or rudder ends on the front edges of the skins behind it. The two were computed apart and missed each other by up to 1 mm along the chord, a dotted hairline beside the hinge at 2 m; on beaded surfaces the nose also gets sections where a break of the planform is rounded off (`smooth`). Nothing to call: it comes with the next build (C172: 290,815 triangles built, 289,969 before) |
| `details.louvre(hood=)` | the hoods are lined with the slot's material (they were open from behind) |
| `verify`: main rotor above the airframe | fittings that hang on `rotor_main` and turn with it no longer count as airframe |
| packer | the walls inside the gaps of flaps, ailerons, elevators, rudder, tabs and spoilers are baked with everything at rest and come out dark (they were white lines from below). Only walls with another body within 8 cm in front of them are touched, never the open skin. (Their shading normals were turned toward the ground until 2026-12-23, night: see below.) `packed.frame.tail` {d, h}: what touches first when the nose comes up |
| materials `tire*` | on tyres only: the packer mirrors every `tire*` mesh of a leg about the hub for the round tyre of the air. The tread of the step on `gear.spring_leg` was painted so and hung free under the leg in flight (found by T1B); it is `black` now, and `test_fleet.mjs` (ground) looks for it |
| known limits (found by T3) | a plate whose two faces share one rim (`details.antenna_fin` and blades under 0.10 m, the lid of `canoe(lid=True)`) can be folded by the packer's weld ("opposed neighbouring triangles"): give small blades a section with thickness. The petals of `parts/fan.py Engine(mixer)` are one sheet: put them into a part with a two-sided material. A control's `slot=` has to be given when the control is made; changed after `Fin.plain()` the lips of the fixed part keep the old size |
| known limits (found by T2) | in the last ring of a rounded tip, and where a gap runs out into it, two skins come closer than the packer's weld and fold: call `lib.body.unpinched(parts)` last, on all posed parts, as `types/c172` does: `out = unpinched(ctx.att.pose(parts) + legs)` (T2 wrote it; its first copy is in `types/sr22`). Beside a blade one can look past the rim of the cut-out into `prop.spinner`: `blade_wells(...)` in `types/sr22/build_type.py` lines each cut-out. `Wing.root_fairing`: rows of `foot` at chord share 1 of about equal width above and below, else the fan behind the trailing edge folds |
| **bands of paint must overlap** (found by T4) | two layers that only touch (`lower` up to 0, `ribbon` from 0) show the base colour as a pale hairline: in the pixel on the edge each covers half of what is there, a quarter stays. Paint the ribbon first and let the next colour lap over it: `types/c172/layouts.py`. `test_fleet.mjs` section `paint` finds the others |
| **`pack/repaint.mjs`** | new layouts, facts or notes without a new pack: `build.py <type>`, then `node tools/models/fleet/pack/repaint.mjs <type> --src= --out=` puts the builder's new meta file round the levels that are there (the packed `.glb` holds no paint). It refuses when the mesh, frame, limits or parts differ |
| private helpers in use | `rotor._blade`, `rotor._frame`, `rotor._tilt`, `interior._strap`, `details._grid`, `details._transport`, `gear._collar` are called by types: their signatures stay |

**T1B, 2026-12-22** (all optional: without them a type is built as before)

| file | change |
|---|---|
| `prop.py` | `cowling(screens=[Outline (y, z)])`: screened air openings in the skin behind the nose bowl (the induction inlet low in a raked chin; `chin=` cuts the bowl only) |
| `prop.py` | `cowling(split_z=[(x, z), ...])`: a joint between upper and lower cowl that slopes; a number as before |
| `wing.py` | `Wing.tip(..., fall=)`: share of the tip's length that is lost from mid chord to the trailing edge: a fin cap whose top sinks aft; with `te=` it also reaches aft of the rudder |
| known limit (2026-12-23) | the front face of the slot ahead of a rudder's horn balance goes 4 mm past the joint of the fin cap; on a fin swept by 50 deg or so it then stands 3 mm aft of the cap's end wall and shows its back from above (one row of 5 test rays on the 152). `horn_ledge(F, x)` in `types/c182/build_type.py` makes a closed ledge of it: `F.take(C182.horn_ledge(F, share of the horn's nose))` before `F.build()`. The horn's slot may be narrower than the one at the rudder's foot: `gap=(foot, horn)` |

**T4, 2026-12-23**

| file | change |
|---|---|
| `assemble.py` `measure_frame` | on skids only tyres give a nose contact: the middle of an arched cross tube was taken for a nose wheel (B06: `xNose` 3.19 m, `wheelbase` -0.80 m, and `sheet.mjs` found no origin). Types with tyres: unchanged |

**T2, 2026-12-23** (optional: without it a type is built as before)

| file | change |
|---|---|
| `wing.py` `_add_tip` | `W._record(part)["tip_room"] = metres`: the fixed half of a tip ends so much further forward than the nose of the surface that takes the other half with it: a rudder that turns 28 deg cut the fixed fin cap by 7 mm (P28A) |

**T3, 2026-12-23** (types with spoilers only: E55P, GLF4 and the sample `_demo`. For the others no line of it runs: read in the code, not packed again to prove it. `--fast` leaves this function out, so a fast pack does not test it)

| file | change |
|---|---|
| `pack/levels.mjs` `gapWalls` | the underside of a raised spoiler and the floor of its recess were baked at rest, face to face, and came out black. They now get at most 112 / 255 and 140 / 255 of the light and keep their normals; the edges round the lid stay dark as in any gap. 112 / 255 is 0.439 and the test row "walls inside the gaps are dark" allows 0.45: both jets pass it at 0.439, so this number leaves no room; the recess floor (0.549) lies in the tenth of the area that the row lets off |

**E55P, 2026-12-23, evening** (nothing here changes what a single or a helicopter builds; of the packs only the last two lines do)

| file | change |
|---|---|
| `params.py` `BUDGETS`, `test_fleet.mjs`, design 4.3 / 4.4 | higher limits for jets (`docs/PLAN.md` OD15): L0 330,000 with 20,000 of cabin, L1 110,000, L2 14,000, S0 24,000, file 3.5 MB; the ramp row counts 20 of a jet type (1 / 3 / 7 / 9 per level), 60 of the others |
| `nacelle.py` | a scoop has inside walls between its mouth and its dark end (one saw the back of its cover). Types with an engine only: E55P, GLF4 |
| `pack/levels.mjs` | a tyre pressed in by more than 16 mm keeps its round shape for the air in L2 too (parts `tyre_*`, `tyre_*_air`); before, L2 drew it flat in flight, 23 mm off on the E55P. All singles are pressed in by 10 to 15 mm: their packs do not change |
| `pack/levels.mjs` `upright` | L0 of **every** type: where a thin edge collapsed, a corner of the skin could keep the normal of the edge's own face, and a triangle as large as a hand at the end of a flap's lip mirrored the blue sky (E55P, seen from below). Triangles with a corner normal more than 72 degrees off get the normals of the original again, as all of L1 does; shape and triangle count stay as they are. Since 2026-12-24 also a triangle of more than 100 square centimetres with a corner more than 45 degrees off (the GLF4 kept three with 69 degrees, up to 0.08 m2, at the inner front corner of one flap: a blue patch from below); none of the seven types in the app has one, nothing has to be packed again. The number is `L0_relit` in the meta. What was packed before 23:55 is not wrong otherwise: pack it again when it is packed anyway |
| `pack/levels.mjs` `shade`, `test_fleet.mjs` `gapLight` | a wall that faces straight down never sees the sun: it counts as shut now (it counted as open, 3 % of the walls of the E55P, most of it the foot of the rudder); nothing looks different. The row "walls inside the gaps are dark" leaves out walls that are black anyway (materials `seal`, `black`, `inlet_dark`): the nose of the Phenom's rudder lies in a slot of 4 cm, which the sun does reach |

**GLF4, 2026-12-23, evening** (every line is optional or starts only beyond a type's limit: nothing here changes what another type builds or packs)

| file | change |
|---|---|
| `wing.py` `slotted_flap`, `fowler_flap` | `nose=` (metres): how far the round of the flap's nose may reach ahead of its lower skin. Default as before, 1.2 % of the chord; on a jet's inner wing that is 6 cm and left a dark slit under the wing along a flap that is up (S-122). The G-IV asks for 16 mm |
| `coarse.py` `mid_wheel`, `mid_rod`, `mid_plate`, `mid_door`, `mid_parts`, `assemble.py` `count_tris`, `pack/levels.mjs` | a type may bring plain shapes of its retractable legs (parts `l3_mid_<leg>`): the packer draws them in L2 and S0 in place of the leg, its wheels and its tyres (ground and air). Twin wheels are hundreds of small pieces that no simplifier thins out: 9,000 of the 14,000 triangles of L2 on the G-IV. Keep them within 8 mm of the real leg: the outline test measures L2 against L0. `mid_wheel(dish=False)`: flat discs, two thirds of the triangles of a dished one They do not count as L3 |
| `coarse.py` `far_wing` | a tip surface of the type's own (`wing._tip` with `.surf`) may carry `.far_rows`, the five parameters along the tip at which its far shape has its rows, and `.far_material`, the paint of that shape; without them the rows are evenly spread and the shape wears `livery_side`, as before |
| `pack/levels.mjs` `TYRE`, `FOLD` | three new material names, each only where a type defines it in its `materials`: `seam_tire`, the grooves of a tyre as strips on a smooth tread, drawn in L0 alone, on the flat tyre and on the round one; `exit_band`, a painted band that takes the hull's paint in L2; `window_ring`, a frame that is part of the dark pane in L2 |
| `pack/levels.mjs` L2 | one more setting at the end of the search, tried only by a type for which nothing else kept both its limit and the outline: 8 mm of error and 16 mm of reach as before, but it starts from the surfaces with their hidden triangles, whose ragged edges cost more than they do, light and normals count nothing (they are taken anew from the original anyway), and every side of a long triangle is compared with the original at each eighth of its length, not in its middle alone (`simplify.mjs` `dense: 8`; without it the bend under a winglet was filled in by 23 mm). It takes the place of the settings of 10 and 12 mm, which gave more triangles, not fewer |
| `pack/levels.mjs` L1 | three more settings, 1.65, 1.8 and 2 mm of error with 2.85 mm of reach (3 before) and `dense: 4`, tried only by a type that would pass its limit; the normals count nothing there, the light twice as much |
| `pack/levels.mjs` S0 | within 4 mm as before; where that passes the type's limit, within 6, 8 or at most 10 mm (`S0_error_mm` in the meta file). The shader asks for the shadow 1.5 texels in front of a surface, 4 cm in the finest map |

**Library and packer, 2026-12-23, night** (repairs of what the independent reviews of c172, c182, c152 and sr22 found in shared code; "pack" = pack again, "build" = build and pack again, nothing to change in the type's own files unless it says so)

| file | change | types | what a type has to do |
|---|---|---|---|
| `pack/levels.mjs` `gapWalls` | the walls inside gaps keep the normals of the geometry. They were turned 45 degrees toward the ground to keep the sun out, and from behind and above the end wall of a lowered flap and the front of a hanging elevator's horn were pure black. The gap is dark through the baked light (0.20-0.30; 0.35-0.45 for walls that a flap setting or the parked elevators show) and through the sun's shadow, which the renderer now finds close to what casts it. **New in the file:** the second light channel of the outer walls is the share of the sun that gets there: 0 inside the gaps, 255 elsewhere (rivet strips and the cabin as before). `js/aircraft/detailed.js` multiplies the sun by it in the instanced path; without that line the last third of the gap beside a thin trailing edge is a white line from below | all fixed-wing types | pack |
| `test_fleet.mjs` `gaps` | first row: at most a tenth of the gap walls (the upper side of a flap's nose and the underside of a spoiler left out) may let in more than half of the sun (channel 1). Second row: every wall that a flap setting or the parked elevators show is shaded within 15 degrees of the way it faces (5 % let off) | all fixed-wing types | fails on packs made before this change |
| `pack/levels.mjs` `gapWalls` | the dark of a gap ends within 3 cm on the fixed skins; long thin triangles drew it out as bars of 10 cm beside the elevators. What is left on the SR22 (one faint bar a side) is not the packer's: points of the hull that lie hidden under the fin, dark as they should be, 8 cm from the next open ones. More points on that skin cure it, in the type | sr22 (seen), all types with a tail on the hull | pack |
| `pack/levels.mjs` `reseat` | rivet strips and panel lines take normal and light of the skin under them. With their own (up to 39 of 255 darker, on the tail cone up to 16 degrees off) they were paler ribbons in a highlight and grey dashes in the shade | all types with rivets | pack |
| `interior.py` `glareshield` | the hood is a closed pad (`t=0.011`) with a closed roll along its rear edge (radius half of `lip`, 12 to 18 mm) and closed ends. It was one open sheet, and the simplifier tore its lip into teeth. Outline, place and arguments as before | all with a glareshield | build |
| `prop.py` `cowling` | `engine=True` draws a flat engine now: barrels across, fins as upright plates; the old picture is `engine='inline'`. The joint between upper and lower cowl runs up to the joint of the nose bowl (it stopped 1 to 2 cm short with `front_line=`) | c172, c182, c152, sr22, p28a | build |
| `prop.py` `cowling(front_line=)`, new `details.seam_across` | the joint between upper and lower cowl is one strip from the bowl on to the body. It was two end to end, and as the renderer fades every line out at its ends, it had a hole of 1 to 3 cm there | c172, c182, c152 | build |
| `interior.py` `panel(gauges=)` | the faces of round instruments are `panel_dark`. They were `screen`, which the app lights up as a glass display, at night too. `displays=` keep `screen` | b06, p28a (c152 had `.repainted(screen="panel_dark")`, which now does nothing) | build |
| `tail.py` `rudder(foot_half=)` | half width of the foot at its front edge, a number or `[(z, half width)]`: it continues the tail cone flush and tapers straight to its rear edge. Let the rows come back to the rudder's own half width at `z_rudder[0]`; check the elevators at full rudder with `movers_clear` | c152, c172, sr22 if wanted | optional |
| `tail.py`, `wing.py` `horn=dict(s=, x=, slant=)` | metres by which the inner edge of a horn lies further outboard at its front than at the hinge: the Z of a Cessna's rudder. The slot keeps its width; a ledge taken with `F.take` before `F.build()` follows | c152, c172, c182 if wanted | optional |
| `gear.py` `flange=` | height of the rim's flange (m) in `tyre`, `wheel`, `wheel_set`, `oleo_nose`, `castor_nose`; the side wall of the tyre goes down inside it. None: `flange_h()` as before | c152 (bare wheels) | optional |
| `interior.py` `seat(headrest='round')`, `bench(headrests='round')` | an oval cushion instead of the block | sr22 | optional |
| `interior.py` `bulkhead` | the points of its edge stand close together under the roof: the built edge lies within 2 mm of the roof line, 3.5 mm before. The packer's cabin level may still take 2.5 mm off, so a trace of the polygon can stay | all with `bulkheads=` | build |
| `kernel.py` lamps | `tailR` / `tailL`: a white rear lamp at each wing tip in place of `tail` (`details.nav_lamp(p, n, 'tailR')`, `both()` makes the left one) | sr22, e55p | optional |

**Renderer, 2026-12-23, night** (repairs of what the reviews found in the app's own shaders; no type has to be packed again because of them, and packs made before look the same but for the faults named)

| file | change | what a type has to do |
|---|---|---|
| `js/shaders/common.js`, `js/aircraft/detailed.js` | shadows begin at the foot of what casts them. The bias of the lookups was a share of the depth of a map of 7,500 m, 0.6 to 1.35 m along the light; it is a length now (1 to 2 cm plus half a texel; `getShadowGround` for the ground, which casts nothing). A tyre stands on its shadow, a wing shades the cabin right under it, the shadow of a strut reaches its foot. Inside cabins the old reach is kept (`SH_IN`), spread over the lookups: the comb on the R44's rear wall is gone, the light behind the panes is as it was | nothing. Shadows show shapes that stayed hidden before: look once more at places where parts stand less than a metre apart |
| `js/aircraft/detailed.js` `rivet` | heads are drawn where a pitch covers 5 to 8 pixels or more (3 to 5 before), and the slope of a head goes with its size, full from 5 pixels across. Only the heads of a strip are drawn; between them one sees the skin itself, no ribbon | nothing |
| `js/aircraft/detailed.js` (many-aircraft path) | the sun on an outer surface is multiplied by the second channel of its baked light (row `gapWalls` above) | nothing; packs made before have 1 there |
| `js/aircraft/glb.js` `KINDS`, `js/env/aircraft_lights.js` | lamps `tailL`, `tailR`: a white rear light at each wing tip, each as strong as `tail` and seen over the same 140 degrees behind | a type that wants them gives both and no `tail`, each at its own lens (`details.nav_lamp(p, n, 'tailR')`), and is packed again: their tables come from the packer |
| `js/aircraft/models.js` `FLEET_DROOP` | the hang of parked elevators by type where it differs from the class. SR22: 0 | another type: name the share of the down travel and its reason, the main session enters it |
| `js/aircraft/livery_tables.js` `EXCLUDE` | R44: `split` in Skyway, Foothill, Goldfield, Linen, Dusk, Nightfall. B06: `split:Poppy`, `wave:Poppy` | **r44, b06: the same pairs in `livery=dict(exclude=[...])` of `params.py`**, or `registry.mjs` and the row "exclusions as in livery_tables.js" refuse the type |
| `dev/model.js` | `splits=60,400,2500`: the ends of the three shadow maps. The viewer takes finer maps for its close cameras than the app does | for a still that shows shadows as the app draws them |

**Library, 2026-12-24** (what the packed C172 still showed of A-573; "build" = build and pack again, nothing to change in the type's own files unless it says so)

| file | change | types | what a type has to do |
|---|---|---|---|
| `wing.py` `Wing._refair`, `junction(fade=)` | where a rudder or an elevator is hinged right down to the root, the root fairing of the fin or stabiliser runs out to a tenth of its size over the last stretch ahead of the lips (four times its foot or height). It ended there at full size in a wall 2 cm high that faces aft: a dark hook with a dashed line up the hull, seen from behind. `junction()` alone keeps the old end (`fade=0`) | fin: c172, c152, sr22, p28a, e55p, glf4; stabiliser: c172, c182, c152, sr22 | build |
| `wing.py` `Wing._refair`, `junction(clear=)` | the fairing of a wing whose planform dives into the body, or that meets it at a flat angle, ran up to 7 mm under the wing's own skin near the leading edge and behind mid chord; what one saw there was the wavy edge of the skin's facets. There the fairing is drawn flatter now, both edges where they were. Nothing changes, to the last bit, where it does not lie more than 0.5 mm under the skin, and a place that this does not cure (the nose of the C152's wing, 1 mm) stays as it was. Only root fairings ask for it: struts, legs and pylons do not | wing: c172, c182, c152 (its rear end only), e55p, glf4 (a few points at the nose); fin: c182 | build |
| `wing.py` `Wing.skin`, `body.py` `refine(sag_in=)` | under a fairing cured that way, and 15 mm beyond its foot, the skin follows its hollow within 0.4 mm. Its wide facets stood up to 2.5 mm off it, over the edge of the fairing. 500 to 1,100 triangles a wing in the build of a high-wing type | the same | build |
| `wing.py` `plain(horn=dict(..., lid=True))` | closes both walls of a horn's slot where they go 4 mm past the joint of the tip: they stand up to 3 mm off the tip's own end walls there, and seen along the span or from above one looks behind them. The eye does not find it at the distances of the app, but the row "closed" of `test_fleet.mjs` does, by the luck of its grid (one row of three rays each at the fin cap and the tailplane's tip of the C172, after its tailplane was drawn anew). The same as `horn_ledge` of `types/c182` and the lids of `lean_tip_gap` of `types/c152`: a type uses one or the other | **c172: `lid=True` in both horns of `make_tail`** | optional |

Left as it is: the lower wall of a slanted horn (`slant=`) is a fan that cuts through the hollow side of the bend. The C152, the only type with a slanted horn, exchanges it with its own `rung_wall`; a second one has to take that function over.

**Renderer, 2026-12-24** (rotors of helicopters: R-101, R-102; far panes: R-108; no type has to be packed again, packs made before are drawn the same way)

| file | change | what a type has to do |
|---|---|---|
| `js/aircraft/fleet.js` `rotorGeo`, programs `acrotor`, `acrotsh` | the blur of a running main or tail rotor hides what the blades hide in every direction, and shows their upper side from above, the lower one from below. Before, both sides were mixed to one grey (black above and white below on the 206B, the bright bands of the R44 with its black underside) and only the chord counted, so the main rotor was gone from level to 30 degrees above. A pale shadow of the main rotor lies on the ground | nothing. The blades are measured in the file: give each side its real colour (`bands=`, `under=` of `main_rotor`), it shows in flight now |
| `js/aircraft/fleet.js` `speedOf` | the blur of a tail rotor follows its own speed: the main rotor's times `ratio` of its pivot | `ratio` has to be right |
| propellers and fans of aeroplanes | not changed (propellers since: next table). Their discs mix the two sides of the blades too (white tip bands in front, black behind: grey from both sides) and are thinnest edge-on; the two film aircraft wear them | nothing |
| `js/aircraft/detailed.js` id 38, `js/aircraft/models.js` `FLEET_LOOK` (R-108) | the opaque panes of L2 and L3 (`glass_far`) are lit by the surroundings alone, the same from every side, and mirror like glass. One colour for all types, set by the app: `glass_far` in `params.py` no longer reaches the app, it serves the check pictures of the tools | nothing; do not measure `glass_far` for a new type |

**Renderer after the look in the app, 2026-12-24** (R-116, R-106, A-586, A-587, R-117; no type has to be packed again)

| file | change | what a type has to do |
|---|---|---|
| `js/aircraft/fleet.js` `rotorsOf`, `closedSpinner` | propellers get the blur of the rotors, measured on their blades, and a shadow. While it runs, the spinner is a closed body of revolution, made from the skin of the packed part `propeller`: the outline of the material with the largest surface (not `black`, `steel_dark`, `metal_dark`), dimmed where the blade openings are. What stands behind the skin's rear edge, the back plate, stays | nothing; the skin has to be one material |
| `js/aircraft/fleet.js` `PANE_AHEAD`, `js/aircraft/detailed.js` id 38 | the opaque panes of L2 and L3 that face ahead grow darker toward straight ahead, on helicopters more than on aeroplanes | nothing |
| `js/aircraft/detailed.js` id 22 | `screen` glows faintly on library types, the same by day and at night | `screen` only for displays, as before |
| `js/env/aircraft_lights.js` | a type without a lamp `taxi` taxis with `landL` and `landR` | give it `taxi` where the aircraft has one |

**Packer, 2026-12-24, for the E55P** (starts only for a material that no other type has: no other type is packed differently, none has to be packed again)

| file | change | types | what a type has to do |
|---|---|---|---|
| `pack/levels.mjs` baked ambient light | a material called `inlet_wall` counts the light its own surface throws back (its own colour as the reflectance, the formula that paint has with 0.5). A light inlet duct was black in the shade behind its lip: the rays see only the opening, not the lit wall opposite | e55p | give the duct its own material of that name in `params.py` `materials` and `nacelle(liner=)`; without it the duct is packed as before |

**Paint that is another colour on part of a skin** (a walkway, 2026-12-24, PA-28): cut it out of the skin and put the piece back in its material, `W._holes.append((Opening(name, field, h), material, 0.0))` after the seams have been made (`types/p28a/build_type.py` `make_wing`). Laid 0.7 mm over the skin it broke into stripes from 15 m on.

What the pilot found, for the next types:

- **Give `pant()` the free tyre** (`tyre_size=(free diameter, width)`), not twice the parked axle height: otherwise the crown of the tyre stands out of the top.
- **L2 and S0 limits**: put what is small or hidden into parts marked `detail` (`split_small` in `types/c172/build_type.py`: cylinder fins, screens, fasteners, wheels and forks inside fairings, door fittings). That took the
  C172 from 9,090 to 7,980 triangles in L2.
- **A wing over a cabin** whose roof is the wing's own upper side: let the planform dive into the body just inboard of the root (`wing.stations`, second and third row) and lead the crown line 4 mm over the wing's upper side;
  the wing's nose then ends in a cuff beside the windshield, as on the aeroplane.
- **A windshield edge made of two limits** (deck in plan, side in side view) waves where they run almost parallel and `radii` rounds between them. Fit both to one curve (they coincide over some 5 cm, then part) and
  give that joint a radius of 4 mm.
- `sheet.mjs <type> --src=<dir> --packed=<dir>` draws a type from its owner's own directories, without a second pack; a changed viewer or packer in out/fleet/wtP needs `--refresh` once.
- Lay the outlines of the level model over the levelled drawings first (side, plan) and correct there; look at perspective pictures afterwards.
- Let `flap` y1 and `aileron` y0 be the same number; the `gap` keywords make the slot.
- **Outlines: as close to the drawing as possible** (`docs/PLAN.md` OD18, 2026-12-24; until then an outline that lay on read points had to be drawn anew, which is no longer asked). Printed sizes on printed stations come first (both doors of the C172 are the printed openings hung on the printed frames).
  Straight sides, slopes, radii and arcs (helpers of `lib/params.py`) keep an outline clean where single points would make it wobble. Lay it on the drawing and state how far it stays off.
- **Tyres**: the flattening follows from the printed pressure and the empty weight (`facts.json` `axle_main` of c172), not from half the rated load; about 12 mm on a light single, not 20.
- **Windshields**: section exponents that dip and rise again under the pane make it hollow. Search for them with the water-line sections in view (`pane_bulges`); the drawn lower edge can be kept.
- `glass_far` in `materials=` of `params.py` serves the check pictures of the tools only; the app has one colour for all types (R-108, `docs/phase3_models.md` 16.13).
- Paint fittings with the zone they sit on (`livery_side`, `livery_plan`), not `slot_upper`: that is a white blob on a dark hull.
- After the last source change build, pack and test once more: the meta file names the hash of every source.

## Owners

Since the pilot: **F** owns `build.py`, `lib/`, `pack/`, `test_fleet.mjs`, this file, `types/_demo/`, `types/c172/`; T1b, T2, T3, T4 their `types/<type>/`. Wishes and faults: `out/fleet/design/requests/<package>.md`; F reads them after
every step and answers there. `parts/` (parts for other projects, `parts/export.py`, `docs/shared_aircraft_parts.md`) has its own owner. `lib/surf.py` is `sf50_surf.py` with one import line changed, the first part of `lib/raster.py` is `sf50/raster.py` unchanged: keep them so.

## Function list

Docstrings hold the full specification. `kernel` (sections, outlines, `Bag`, `Part`, `Opening`, `soap_film`, `raised`), `params` and `assemble` are not repeated here. Arguments after those of the design are additions with defaults.

**`lib/params.py`** (drafting only)

```
meet(a, b)
sides(*lines)
bends(*lines, start, end)
ramp(line, into, r, start, n=9)
wing_from_print(mac, taper, y_break, y_tip, tip=0.0)
```

**`lib/body.py`**

```
class SmoothLine(table, x0, x1, ends=('tip', 'tip'), creases=(), knots=None, tol=None)
refine(surf, m, fields=(), levels=7, sag=None, sag_levels=3, reach=8.0, tol=0.00035, poles=(), sag_in=None)
cut(surf, m, g)
tidy(m, h=9e-4, passes=6)
unpinched(parts, tol=3.2e-4, weld=1.2e-4, thin=6e-4)
pin(surf, m, corners)
full_grid(surf, us, vs)
sound(m)
welded(m, tol=1e-06)
wall(m, depth, lead=0.0, hole=False)
class Body(crown, keel, half, zmw, n_top=2.0, n_bot=2.0, box=None, creases=(), ends=('tip', 'tip'), knots=None, p_top=None)
    .section(x, t)
    .side_y(x, z)
    .top_z(x, y)
    .bot_z(x, y)
    .t_of(x, z, side=1)
    .implicit(P)
    .on_side(x, z, side=1)
    .on_top(x, y=0.0)
    .on_belly(x, y=0.0)
    .opening(name, outline, view='plan', side=1, h=0.015)
    .stations(step=0.035, x0=None, x1=None)
    .metric(f, near=0.35)
    .skin(openings=(), step=0.08, around=None, x0=None, x1=None, sag=0.0006, imprints=())
    .finish(m, lift=0.0)
    .patch(x0, x1, z0, z1, side, pad=0.03, step=0.02, lift=0.0)
    .cap(end, recess=0.0)
    .reveal(piece, depth=0.03, lead=0.0, hole=True)
```

**`lib/glazing.py`**

```
limit_side(line, inside)
limit_plan(line, inside)
limit_lean(p0, p1, inside)
windshield(body, outline_fields, radii=0.05, post=None, frame=0.04, frame_out=0.0, reveal=0.02, name='windshield', glass='glass_windshield', frame_material='gloss_black', wrap=True, strip_material='livery_side', strip_lift=0.0012)
side_window(body, name, polygon, side, r=0.05, lean=0.0, frame=0.02, frame_out=0.0, reveal=0.02, glass='glass_cabin', frame_material='seal_cabin', bars=(), strip_material='livery_side', strip_lift=0.0012)
rear_window(body, outline_fields, radii=0.05, post=None, frame=0.03, name='rear_window', **kw)
glaze(body, opening, mesh, bulge=0.0)
bubble(body, field, height, frame=0.03, glass='glass_windshield', post=None, chin=None, name='bubble', frame_material='gloss_black', reveal=0.02, step=0.035, around=152)
far_panes(body, openings, lift=0.02, step=0.12)
```

**`lib/wing.py`**

```
law(v, a=0.0, b=1.0)
class Planform(stations, airfoils, axis='y', ref=0.25, smooth=0.0)
    .camber_thickness(s, x)
    .airfoil(s)
    .section(s)
    .point(s, xc, zc)
    .area(s0=0.0)
    .mac()
gradient(f, P, e=0.0008)
pierce(surf, w, implicit, s_out, s_in, n=140)
junction(surf, implicit, s_out, s_in, foot, height, tail=0.0, w=None, fan=34, k=(0.6, 0.5), steps=12, rows=None, cut_off=False, lift=0.0005, clear=False, fade=0.0)
faired(t, te=0.16)
round_w(n)
corrugate(surface, pitch, depth, x0, x1, along='s', width=None)
class Wing(planform, body=None, name='wing', material='livery_plan')
    .on_skin(x, s, upper=True)
    .on_chord(s, xc, upper=True)
    .implicit(P)
    .patch(s, xa, xb, upper=True, n=9, lift=0.0, surf=None, xs=None)
    .slotted_flap(y0, y1, x_lo, x_lip, max, settings, hinge, travel=None, gap=0.006, corrugated=None, name='flap', tracks=(), vane=None, aft_first=None, slot=None, nose=None)
    .fowler_flap(y0, y1, x_lo, x_lip, max, settings, travel, hinge=None, vane=None, gap=0.006, name='flap', tracks=(), aft_first=None, slot=None, nose=None)
    .plain(y0, y1, xh, kind='aileron', range=(-20.0, 15.0), gap=0.006, slot=0.008, corrugated=None, horn=None, name=None, with_tip=None, inner=None, root_open=False)
    .tab(parent, y0, y1, xt, gearing, range=None, gap=0.004, name=None)
    .spoiler(y0, y1, x0, x1, open, n=1, name='spoiler')
    .opening(name, outline, upper=False, depth=0.03, material=None)
    .boots(y0, y1, up, lo, material='deice_boot', lift=0.0, r=0.018)
    .lamp_bay(y0, y1, up, lo, lamps, r=0.02)
    .tip(kind, **kw)
    .root_fairing(foot, height, tail=0.0, material='livery_side', steps=12)
    .take(*bags)
    .strut(p_body, p_wing, chord, t, cuffs=None, material='livery_plan', section=None)
    .skin(cutouts=(), step=0.26, around=97)
    .build(step=0.26, around=97)
    .free_runs(s, w, margin=0.012, least=0.05)
    .seams(ribs=(), spars=(), rivets=False, upper=True, lower=True)
winglet(planform, height, cant, sweep, blend, tip_chord=None, toe=0.0, airfoil=None, cap=0.03)
canoe(wing, y, x0, x1, depth, half, split=None, lid=None)
hinge_bracket(wing, y, x0, x1, depth, t=0.004, xm=None, bolt=True)
```

**`lib/tail.py`**

```
fin(pf, body=None, tip='round', tip_kw=None, fairing=None)
rudder(fin_, z0, z1, xh, range, horn=None, corrugated=None, foot=None, gap=0.006, foot_half=None)
stabiliser(pf, body=None, trim=None, tip='round', tip_kw=None, fairing=None)
elevator(stab, y0, y1, xh, range, horn=None, corrugated=None, tab=None, tab_side='R', gap=0.006, inner=None)
new_like(p)
stabilator(pf, hinge, range, tab_gearing, tab_xt=0.8, tab_y=None, tab_range=None, body=None, tip='square', tip_kw=None)
bullet(crown, keel, half, stab=None, fin_=None, movable=False, n=2.0, zmw=None)
dorsal(body, fin_, line, half=0.02, foot=0.05)
class Sheet(outline, origin, e_s, e_t, t, tip=0.02, e_x=(1.0, 0.0, 0.0), section=None)
    .grid(step=0.05, around=57)
ventral(body, outline, cant=0.0, t=0.03, side=0, foot=0.03, moving=None)
endplate_fin(boom, outline, at, cant=0.0, t=0.03, side=1)
```

**`lib/prop.py`**

```
spinner(R, L, n=2, blade_r=0.045, back=0.0, nose=0.35, material='slot_accent', hub_r=None)
blade(R, chord_law, twist_law, section='clark', tip='round', r0=0.1, sweep=None, bands=(), material='prop_blade', back_material=None, axis_at=0.42, n=26, rows=26)
propeller(n, hub, axis=(-1.0, 0.0, 0.0), spinner=None, blade=None, pitch='fixed', feather=0.0, reverse=0.0, rpm=None, azimuth=0.0)
cowling(body, inlets=(), chin=None, exhaust=(), louvres=(), bowl=0.1, spinner_r=0.0, spinner_x=None, split_z=None, x_back=None, flaps=(), fasteners=True, spinner_z=None, lamps=(), lip=0.014, step=0.035, around=152, fastener_pitch=0.11, material='livery_side', engine=True, back_line=None, front_line=None)
exhaust_stub(p, d, r, L, t=0.0035, cut=0.0, material='exhaust')
```

**`lib/gear.py`**

```
flange_h(r_rim)
tyre(c, R, W, r_rim, axis=(0.0, 1.0, 0.0), grooves=(-0.29, 0.0, 0.29), squat=0.006, ground=0.0, n=88, square=2.9, flange=None)
wheel(c, r_rim, W, axis=(0.0, 1.0, 0.0), side=1, style='split', holes=8, hub_r=0.03, bolts=8, cap=None, material='wheel', flange=None)
brake(c, r_disc, side=-1, at=90.0, axis=(0.0, 1.0, 0.0), kind='single', line=None, offset=0.065)
turning(parts)
wheel_set(p_axle, tyre_d, tyre_w, rim_d, twin=0.0, brake_side=-1, style='split', squat=0.006, axle_r=0.017, n=72, axle_in=0.1, brake_at=60.0, disc_r=None, square=2.9, axis=(0.0, 1.0, 0.0), **wheel_kw)
leg_path(p0, p1, bow=0.0, n=14)
spring_leg(p_body, p_axle, sections, bow=0.0, fairing=None, step=None, brake_line=True, material='slot_upper', inset=0.1)
torque_links(p0, p1, reach, direction=(1.0, 0.0, 0.0), half=0.026, material='gear_leg')
oleo_main(p_top, p_axle, r_cyl, r_piston, stroke_shown, links='aft', fairing=None, inset=0.1, material='gear_leg')
oleo_nose(p_top, p_axle, fork='two', r_cyl=0.03, r_piston=0.021, stroke_shown=0.1, tyre_d=0.0, tyre_w=0.0, rim_d=0.0, twin=0.0, links='aft', pedal_deg=10.0, max_deg=None, damper=True, lamp=None, bar=None, trail=0.0, arm_side=-1, material='gear_leg', style=None, n=64, crown=0.03, link_lift=0.0, tuck=0.0, **wheel_kw)
castor_nose(p_top, p_pivot, p_axle, sections, tyre_d, tyre_w, rim_d, trail_deg=10.0, material='slot_upper', bow=0.0, max_deg=None, n=64, **wheel_kw)
fairing_lines(outline, radii, half, tail_r=0.013)
pant(p_axle, L, W, H, cut_z, step=0.02, nose_x=0.42, tail='pointed', top=0.55, leg=None, split_z=None, material='livery_side', tyre_size=None, max_x=0.4, tail_w=None, gap=0.012, n_top=2.05, lines=None)
main_leg(kind, trunnion, p_axle, tyre_d, tyre_w, rim_d, twin=0.0, knee=None, r=0.032, lamp=None, inset=None, stroke_shown=0.1, links='aft', r_piston=None, style='slotted', span=0.1, material='gear_leg', **kw)
retract_leg(name, trunnion, axis, angle, leg, doors=(), braces=())
stowed(leg_parts, angle=None)
gear_door(name, surface, outline, hinge, open, seq='transit', rest=0.0, t=0.006, material='livery_side', lower=True, inner='gear_bay')
leg_door(surface, outline, trunnion, axis, angle, t=0.012, material='livery_side', lower=True, inner='gear_bay')
solve_knee(A_, B, L1, L2, axis, bend)
brace(name, gear_id, A, B, L1, L2, axis, bend, r=0.012, material='gear_leg')
well(surface, outline, depth, liner='gear_bay', lower=True)
```

**`lib/nacelle.py`**

```
class Nacelle(axis_p, axis_d, stations, lip, duct, fan, nozzle, squash=None, scoop=())
    .on_skin(s, angle, side='R')
    .implicit(P, side='R')
    .build(side='R', openings=(), seams=(), step=0.035, around=96)
engine(axis_p, axis_d, stations, lip, duct, fan, nozzle, squash=None, scoop=(), **kw)
pylon(nacelle, body, chord, t, x0, z=None, sweep=0.0, side='R', fairing=0.04, z_nacelle=None, n=52, material='livery_side')
```

**`lib/rotor.py`**

```
main_rotor(kind, n, R, chord, twist, tip='square', droop=3.0, cone=3.0, hub=(0.0, 0.0, 0.0), axis=(0.0, 0.0, 1.0), root=0.12, rpm=400.0, section=None, bands=(), under=None, azimuth=0.0, hinge=None, hub_kw=None, material='blade_black', le_strip=None, tab=None, pitch75=2.0)
tail_rotor(n, R, chord, hub, axis=(0.0, 1.0, 0.0), ratio=6.0, rpm=None, twist=0.0, root=0.1, bands=(), kind='teeter', azimuth=90.0, pusher=True, shroud=None, material='blade_black', pitch75=6.0, shaft=0.1, section=None, tip='square', hub_material='blade_grey')
mast(p0, p1, r, links=2, swashplate=None, boot=None, material='steel', reach=0.15)
boom(crown, keel, half, x_root, body=None, n=2.2, frames=(), rivets=False, zmw=None, end='open', step=0.06, around=72, openings=(), overlap=0.1)
tail_guard(points, r, bands=(), brackets=(), bend=0.12, material='blade_white')
gearbox(p, size, axis=(0.0, 1.0, 0.0), fairing=None, material='metal_dark')
```

**`lib/skids.py`**

```
skid_set(track, length, cross_x, tube_r, x0, shoe=0.6, dampers=False, body=None, z_attach=None, cross_r=None, bow=0.0, toe=(0.35, 0.2), heel=(0.0, 0.0), struts='arch', fairing=None, steps=(), material='skid_black', y_attach=None, cross_material=None, fairing_material='slot_upper', lugs=())
ground_wheels(track, x, r=0.09, width=0.055, tube_r=0.035)
```

**`lib/interior.py`**

```
seat(p, w=0.48, back_h=0.58, recline=14.0, headrest=True, base=0.25, harness=True, material='leather', shell='leather_crew_shell', L=0.5)
bench(p, w, back_h=0.5, places=2, headrests=True, material='leather', recline=14.0, base=0.22, L=0.46, shell='leather_crew_shell', harness=True)
panel(body, x, z0, z1, displays=(), lean=0.0, gauges=(), material='panel_dark', gap=0.03, width=None)
glareshield(body, x0, x1, z, crown=0.03, material='leather_glareshield', gap=0.025, lip=0.035, t=0.011)
yoke(p, w=0.3, shaft=0.25, material='black')
stick(p, h=0.4, side=0.0, material='black')
cyclic(p, h=0.55, kind='T', material='black', span=0.8)
collective(p, L=0.45, angle=20.0, material='black')
headset_hook(p, headset=True, material='black')
cabin_lining(body, x0, x1, z_floor, offset=0.03, openings=(), bulkheads=(), step=0.1, around=52, material='lining', grow=0.004)
bulkhead(body, x, z0=None, z1=None, door=None, material='lining', gap=0.02, t=0.02)
```

**`lib/details.py`**

```
A(*v)
nseg(r, lo=8, hi=96, tol=None)
u1(v)
axes_of(n, aft=(1.0, 0.0, 0.0))
ring_axes(axis, up=(0.0, 0.0, 1.0))
rev(prof, c, axis, n=None, crease=32.0, closed=False)
rod(p0, p1, r, r1=None, cap=True, edge=None, n=None)
smooth_path(P, n=8)
bent_path(P, r, n=6)
tube(path, r, n=None, cap='flat')
fan(ring, nrm)
surface(P, closed=False, out=None)
arm(path, secs, fore=(1.0, 0.0, 0.0), e=2.6, n=None, cap=True)
aero_loop(n=24, t=0.12, te=0.02)
fin_plate(p, up, aft, h, chord, taper=1.0, sweep=0.0, t=0.1, n=20, round_tip=0.1, rows=5)
plate(pts, p, ex, ey, t, crease=32.0, edge=0.0)
rrect_pts(hx, hy, r, k=3)
rbox(c, size, r, R=None, k=2)
mound(p, ax, hx, hy, h, e=2.6, n=None, rows=5, skirt=0.0)
ring_plate(c, axis, r0, r1, t, n=None)
hex_nut(p, axis, r=0.006, h=0.005)
bolt_circle(c, axis, s, r, n, rad=0.005, h=0.005, phase=0.5)
drop(surface_, pts, view=None, side=1, it=12)
strip_on(surface_, polyline, w, lift, closed=False, step=0.02)
seam(surface, polyline, w=0.0034, lift=0.0006, closed=False, step=0.02, material='seam')
seam_across(first, then, w=0.0034, lift=0.0006, step=0.02, material='seam')
outline_seam(surface, outline, view, side=1, **kw)
rivets(surface, polyline, axis='x', w=0.008, lift=0.0003, step=0.05)
screws(p, n, r=0.004, material='steel_dark')
handle(p, n, along=(1.0, 0.0, 0.0), size=(0.12, 0.03), kind='flush', material='metal')
hinge(p, n, along=(1.0, 0.0, 0.0), size=(0.06, 0.012), material='slot_upper')
hinge_cover(p, n, along=(1.0, 0.0, 0.0), size=(0.26, 0.044, 0.014), material='livery_side')
louvre(p, n, along=(1.0, 0.0, 0.0), n_slots=6, size=(0.05, 0.006), pitch=0.018, material='vent_dark', hood=None)
antenna_blade(p, n, h=0.2, chord=0.12, taper=0.62, sweep=20.0, t=0.1, aft=(1.0, 0.0, 0.0), material='antenna_white')
antenna_whip(p, n, L=0.4, rake=45.0, r=0.0022, base=True, aft=(1.0, 0.0, 0.0), material='antenna_white')
antenna_vee(p, L=0.55, sweep=45.0, rise=5.0, r=0.003)
puck(p, n, size=(0.12, 0.09, 0.018), aft=(1.0, 0.0, 0.0), material='antenna_white')
pitot(p, n, kind='L', size=(0.12, 0.16), aft=(1.0, 0.0, 0.0), material='metal')
aoa_vane(p, n, L=0.09, aft=(1.0, 0.0, 0.0))
stall_tab(p, n, w=0.03, aft=(1.0, 0.0, 0.0))
wick(p, d=(1.0, 0.0, 0.0), L=0.125, material='black')
step(p, n, drop=0.25, size=(0.12, 0.08), kind='tube', material='black')
tie_ring(p, n, r=0.018, wire=0.003, material='steel')
fuel_cap(p, n, r=0.045, recess=0.0, material='metal')
vortex_generators(p, n, size=(0.025, 0.012), angle=15.0, alternate=True, material='slot_upper', aft=(1.0, 0.0, 0.0))
beacon(p, n, kind='beaconTop', colour='red', r=0.035, h=0.05, src='')
strobe(p, n, kind, r=0.018, h=0.02, src='')
nav_lamp(p, n, kind, r=0.02, h=0.022, teardrop=0.0, src='', aft=(1.0, 0.0, 0.0))
landing_lamp(p, d=(-1.0, 0.0, 0.0), kind='landR', r=0.06, housing='flush', depth=0.05, src='', material='metal_dark')
```

**`lib/coarse.py`**

```
far_surf(surf, us, vs, material='livery_side')
far_body(body, nx=16, nt=24, x0=None, x1=None, cap=True, material='livery_side')
far_wing(wing, ns=2, nw=9, s0=None, s1=None, both=True, without=())
far_flap(wing, part, ns=2, nw=9)
far_plate(outline, t, material='livery_side', y=0.0, cant=0.0)
far_nacelle(nacelle, ns=6, nt=12)
far_wheel(p_axle, R, W, n=12, pant=None)
far_tube(p0, p1, r, n=6, material='slot_upper')
far_blade(R, chord, t=0.02, root=0.1, material='blade_black')
far_parts(static, movers=())
mid_wheel(p_axle, R, W, r_rim, squat=0.0, n=8, material='gear_leg', hub='wheel', dish=True)
mid_rod(p0, p1, r, r1=None, n=8, material='gear_leg', cap=True)
mid_plate(p0, p1, w0, w1, t, across, material='gear_leg')
mid_door(door)
mid_parts(movers)
```

**`lib/livery.py`**

```
polyline(curve, step=0.02)
distance(curve, a, b, zone='side')
band(d, h, lo, hi)
shade(layout, palette, P, zone, h=0.0)
slot_paint(palette, slot)
materials_of(palette)
export_layouts(layouts, att, parts, step=0.05)
check_layouts(layouts, cls, body=None, root=None, wing_slot=None)
slots_at(zone, a, b)
contact_sheet(parts, layouts, cls, path, att, view='side', exclude=(), P=None, size=(420, 236), cols=6, ssaa=2, zoom=1.0, target=None)
```

**`lib/verify.py`**

```
row(check, want, got, limit, unit='m', source='')
least(check, want, got, unit='m', source='')
dimensions(parts, P)
disc(parts, hub, blades)
ground_contact(parts)
clearances(parts, P)
surface_travel(parts, P, body=None, att=None, depth=0.002)
soup(p)
crossings(X, Y, cell=0.06)
movers_clear(parts, P, depth=0.001)
gear_sweep(parts, P, body, wing=None, att=None, steps=24, wells=(), slack=0.004)
interior_inside(parts, body, att, margin=0.0)
lining_closed(parts, att=None, limit=0.012, window=0.024, ends=0.03, step=0.006)
pane_bulges(body, opening, limit=0.0005, step=0.025, n=1400)
planform_area(wing, P)
report(rows)
failed(rows, allowed=None)
```
