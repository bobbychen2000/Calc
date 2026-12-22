# Fleet models: the library and its frozen API

Builds detailed exterior models of the aircraft types common at Hayward (owner decision OD5). The design is `docs/phase3_fleet_design.md`; this file is what
the packages code against. **The signatures, ids, pivot senses, materials and file formats below are frozen (package A1, 2026-12-22): later changes are
additions.** Wishes go to `out/fleet/design/requests/<package>.md`, answered by the owner of the file.

**State (A1):** `Body`, `Wing`, tail, glazing, far shape, livery evaluation and the check pictures work; `verify.py` and the demo aircraft are being finished. A function that raises `NotImplementedError` is still a stub;
the docstring is the specification (inputs, units, frame, result).

## Run

```bash
cd hwd3d
nice -n 19 env OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 python3 -B tools/models/fleet/build.py _demo --fast --sheet
#   -> out/fleet/build/demo.glb, demo_meta.json, demo_sheet.jpg      (types: <type>.glb ...; a leading "_" is dropped from the file name)
#   --out=<dir>  --sheet=<palette>  --l3 (picture of the far shape)  --module=<file>  --opt=<word>  --list         exit code 1 = a fault in a full build
python3 -B tools/models/fleet/build.py _demo --opt=rotor                      # the demo with a main and a tail rotor
python3 -B tools/models/fleet/build.py _demo --module=kits --opt=nacelle --sheet   # one kit of package A2 alone (types/_demo/kits.py)
```

`--fast` sets the kernel's quality to 1 and doubles every grid step; use it while iterating. The quality (`PC12_RES`) is the only global, read once at import.
At full quality the kernel's round primitives take up to twice the segments asked for: wrap small or hidden pieces in `with res.coarse():` (from `lib.kernel`) to stay in budget.

## A type

`types/<type>/`, one owner: `params.py` (`P = TypeParams(...)`, numbers only), `facts.json` + `FACTS.md` (evidence), `build_type.py` (`def build(P, ctx) -> [Part]`), `layouts.py`
(`LAYOUTS = {name: Layout}`), `checks.json` (allowed exceptions: `{"<check>": "reason"}`). Copy `types/_demo/` to start. There must never be a `types/__init__.py`: a package called
`types` would hide Python's own module. One type uses another's functions with `C172 = lib.params.type_module('c172', 'build_type')`.

- **Numbers.** Every number is `V(value, 'obs' | 'inf', fact id)` in SI units, every table `Tab(rows, tag, fact id)`; both behave as float and tuple. `P.check()` finds bare numbers, ids
  without a row, values that differ from their row by more than rounding, obs rows without source or quoted figure, quotes missing from `FACTS.md` and rows nobody cites. The row
  schema is in the header of `lib/params.py`. A row with `value: null` and a `basis` line carries a fitted table or a modelling choice.
- **Never committed:** readings digitised from manufacturer drawings (they stay in `out/` or `refs/cache/local/models/`). A committed table is our own fitted line, tagged inf.
- **`ctx`:** `.att` (Attitude), `.fast`, `.out`, `.options`, `.use(call, stand_in)`: runs the stand-in while a library function is a stub and lists it.
- **Result:** all parts in *parked* axes.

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
| `flap` `aileron` `elevator` `tab` `trim` | trailing edge **down** | about + y, both sides | flap: `max, settings, travel?`; aileron: `range (-up, +down), sign`; elevator, trim: `range`; tab: `gearing, range?` (< 0 servo, > 0 anti-servo, 0 trim) |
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

Lamps (`kernel.LAMP_KINDS`): `navL navR tail beaconTop beaconBot strobeL strobeR strobeTail landL landR taxi`, set by the lamp functions of `lib/details.py`.

## Liveries (`lib/livery.py`)

A `Layout` has two `Zone`s: `side` in (x, z) for `livery_side`, `plan` in (x, |y|) for `livery_plan`; each at most four `Curve`s, a base slot and at most six `Layer`s painted in order. A layer is a band
`lo < d_i < hi`, optionally cut with `lo2 < d_j < hi2`. **Sign of d:** + on the left of the direction in which a line's points are listed (x to the right, z or |y| up): listed nose to tail, + is above
(side) or outboard (plan). Areas: negative inside. Layout names per class are `LAYOUT_NAMES`; the 16 palettes are `PALETTES` (the app reads `js/aircraft/livery_tables.js`, the test compares).

## Files

`<type>.glb`: root node `<ICAO>`; per part a node with extras `{part, name, step, group, qty, note, tris, info, pivot?, detail?, lod?, show?}`; lamps as `light:<kind>` nodes. Read by today's
`js/aircraft/glb.js` as it is. Parts with `lod: 'L3'` feed level 3 only and never the others. `rivet_row_*` primitives carry `_AO` whose **second** channel is the position across the row (0 … 1).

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
6. `box` rows of a Body are `(x, q, r_top, r_bot)`. Wing and tail stations are given at the chord share `ref` (0.25), twist about it.
7. H of a helicopter includes the main rotor head, not the blades or the tail rotor. Parts tagged `detail` count in no overall dimension.
8. A palette's numbers stand in `lib/livery.py` for the check pictures and in `js/aircraft/livery_tables.js` for the app.

## Owners

A1: `build.py`, `lib/{kernel,surf,params,body,glazing,wing,tail,coarse,livery,assemble,verify,raster}.py`, `types/_demo/` except `kits.py`. A2: `lib/{prop,gear,nacelle,rotor,skids,interior,details}.py`,
`types/_demo/kits.py`. B: `pack/`, `test_fleet.mjs`. T1–T4: their `types/<type>/`. `lib/surf.py` is `sf50_surf.py` with one import line changed, the first part of `lib/raster.py` is `sf50/raster.py` unchanged: keep them so.

## Function list

Docstrings hold the full specification. `kernel`, `params` and `assemble` are not repeated here.

**`lib/body.py`**

```
class SmoothLine(table, x0, x1, ends=('tip', 'tip'), creases=(), knots=None)
class Body(crown, keel, half, zmw, n_top=2.0, n_bot=2.0, box=None, creases=(), ends=('tip', 'tip'), knots=None)
    .section(x, t)
    .side_y(x, z)
    .top_z(x, y)
    .bot_z(x, y)
    .t_of(x, z, side=1)
    .implicit(P)
    .on_side(x, z, side=1)
    .on_top(x, y=0.0)
    .on_belly(x, y=0.0)
    .stations(step=0.035, x0=None, x1=None)
    .skin(openings=(), step=0.035, around=152, x0=None, x1=None, sag=0.0004, imprints=())
    .patch(x0, x1, z0, z1, side, pad=0.03, step=0.02, lift=0.0)
    .cap(end, recess=0.0)
    .reveal(piece, depth=0.03, lead=0.0)
```

**`lib/glazing.py`**

```
limit_side(line, inside)
limit_plan(line, inside)
limit_lean(p0, p1, inside)
windshield(body, outline_fields, radii=0.05, post=None, frame=0.04, frame_out=0.0, reveal=0.02, name='windshield', glass='glass_windshield', frame_material='gloss_black', wrap=True)
side_window(body, name, polygon, side, r=0.05, lean=0.0, frame=0.02, frame_out=0.0, reveal=0.02, glass='glass_cabin', frame_material='seal_cabin', bars=())
rear_window(body, outline_fields, radii=0.05, post=None, frame=0.03, name='rear_window', **kw)
glaze(body, opening, mesh, bulge=0.0)
bubble(body, field, height, frame=0.03, glass='glass_windshield', post=None, chin=None, name='bubble')
far_panes(body, openings, lift=0.005, step=0.12)
```

**`lib/wing.py`**

```
class Planform(stations, airfoils, axis='y', ref=0.25, smooth=0.0)
    .airfoil(s)
    .section(s)
    .point(s, xc, zc)
    .area(s0=0.0)
    .mac()
class Wing(planform, body=None, name='wing', material='livery_plan')
    .on_skin(x, s, upper=True)
    .on_chord(s, xc, upper=True)
    .implicit(P)
    .slotted_flap(y0, y1, x_lo, x_lip, max, settings, hinge, travel=None, gap=0.006, corrugated=None, name='flap', tracks=())
    .fowler_flap(y0, y1, x_lo, x_lip, max, settings, travel, hinge=None, vane=None, gap=0.006, name='flap', tracks=())
    .plain(y0, y1, xh, kind='aileron', range=(-20.0, 15.0), gap=0.006, slot=0.008, corrugated=None, horn=None, name=None)
    .tab(parent, y0, y1, xt, gearing, range=None, gap=0.004, name=None)
    .spoiler(y0, y1, x0, x1, open, n=1, name='spoiler')
    .opening(name, outline, upper=False, depth=0.03, material=None)
    .boots(y0, y1, up, lo, material='deice_boot', lift=0.0, r=0.018)
    .lamp_bay(y0, y1, up, lo, lamps, r=0.02)
    .tip(kind, **kw)
    .root_fairing(foot, height, tail=0.0, material='livery_side', steps=17)
    .strut(p_body, p_wing, chord, t, cuffs=None, material='livery_plan', section=None)
    .skin(cutouts=(), step=0.14, around=97)
    .build(step=0.14, around=97)
    .seams(ribs=(), spars=(), rivets=False, upper=True, lower=True)
corrugate(surface, pitch, depth, x0, x1, along='s')
winglet(planform, height, cant, sweep, blend, tip_chord=None, toe=0.0, airfoil=None)
canoe(wing, y, x0, x1, depth, half, split=None)
hinge_bracket(wing, y, x0, x1, depth, t=0.004)
```

**`lib/tail.py`**

```
fin(pf, body=None, tip='round', tip_kw=None, fairing=None)
rudder(fin_, z0, z1, xh, range, horn=None, corrugated=None, foot=None, gap=0.006)
stabiliser(pf, body=None, trim=None, tip='round', tip_kw=None, fairing=None)
elevator(stab, y0, y1, xh, range, horn=None, corrugated=None, tab=None, tab_side='R', gap=0.006)
stabilator(pf, hinge, range, tab_gearing, tab_xt=0.8, tab_y=None, tab_range=None, body=None, tip='square', tip_kw=None)
bullet(crown, keel, half, stab=None, fin_=None, movable=False)
dorsal(body, fin_, line, half=0.02, foot=0.05)
ventral(body, outline, cant=0.0, t=0.03, side=0, foot=0.03, moving=None)
endplate_fin(boom, outline, at, cant=0.0, t=0.03, side=1)
```

**`lib/prop.py`**

```
spinner(R, L, n=2, blade_r=0.045, back=0.0, nose=0.35, material='slot_accent')
blade(R, chord_law, twist_law, section='clark', tip='round', r0=0.1, sweep=None, bands=(), material='prop_blade', back_material=None)
propeller(n, hub, axis=(-1.0, 0.0, 0.0), spinner=None, blade=None, pitch='fixed', feather=0.0, reverse=0.0, rpm=None, azimuth=0.0)
cowling(body, inlets=(), chin=None, exhaust=(), louvres=(), bowl=0.1, spinner_r=0.0, spinner_x=None, split_z=None, x_back=None, flaps=(), fasteners=True)
exhaust_stub(p, d, r, L, t=0.0015, cut=0.0, material='exhaust')
```

**`lib/gear.py`**

```
tyre(c, R, W, r_rim, axis=(0.0, 1.0, 0.0), grooves=(-0.29, 0.0, 0.29), squat=0.006, ground=0.0, n=88, square=2.9)
wheel(c, r_rim, W, axis=(0.0, 1.0, 0.0), side=1, style='split', holes=8, hub_r=0.03, bolts=8, cap=None, material='wheel')
brake(c, r_disc, side=-1, at=90.0, axis=(0.0, 1.0, 0.0), kind='single', line=None)
wheel_set(p_axle, tyre_d, tyre_w, rim_d, twin=0.0, brake_side=-1, style='split', squat=0.006, axle_r=0.017, **wheel_kw)
spring_leg(p_body, p_axle, sections, bow=0.0, fairing=None, step=None, brake_line=True, material='slot_upper')
oleo_main(p_top, p_axle, r_cyl, r_piston, stroke_shown, links='aft', fairing=None)
oleo_nose(p_top, p_axle, fork='two', r_cyl=0.03, r_piston=0.021, stroke_shown=0.1, tyre_d=0.0, tyre_w=0.0, rim_d=0.0, twin=0.0, links='aft', pedal_deg=10.0, max_deg=None, damper=True, lamp=None, bar=None)
castor_nose(p_top, p_pivot, p_axle, sections, tyre_d, tyre_w, rim_d, trail_deg=10.0, material='slot_upper')
torque_links(p0, p1, reach, direction=(1.0, 0.0, 0.0), half=0.026, material='gear_leg')
pant(p_axle, L, W, H, cut_z, step=0.02, nose_x=0.42, tail='pointed', top=0.55, leg=None, split_z=None, material='livery_side')
main_leg(kind, trunnion, p_axle, tyre_d, tyre_w, rim_d, twin=0.0, knee=None, r=0.032, lamp=None, **kw)
retract_leg(name, trunnion, axis, angle, leg, doors=(), braces=())
gear_door(name, surface, outline, hinge, open, seq='transit', rest=0.0, t=0.006, material='livery_side')
brace(name, gear_id, A, B, L1, L2, axis, bend, r=0.012)
well(surface, outline, depth, liner='gear_bay')
```

**`lib/nacelle.py`**

```
class Nacelle(axis_p, axis_d, stations, lip, duct, fan, nozzle, squash=None, scoop=())
    .on_skin(s, angle, side='R')
    .implicit(P, side='R')
    .build(side='R', openings=(), seams=(), step=0.035)
pylon(nacelle, body, chord, t, x0, z=None, sweep=0.0, side='R', fairing=0.04)
```

**`lib/rotor.py`**

```
main_rotor(kind, n, R, chord, twist, tip='square', droop=3.0, cone=3.0, hub=(0.0, 0.0, 0.0), axis=(0.0, 0.0, 1.0), root=0.12, rpm=400.0, section=None, bands=(), under=None, azimuth=0.0, hinge=None, hub_kw=None)
tail_rotor(n, R, chord, hub, axis=(0.0, 1.0, 0.0), ratio=6.0, rpm=None, twist=0.0, root=0.1, bands=(), kind='teeter', azimuth=90.0, pusher=True, shroud=None)
mast(p0, p1, r, links=2, swashplate=None, boot=None)
boom(crown, keel, half, x_root, body=None, n=2.2, frames=(), rivets=False)
tail_guard(points, r, bands=(), brackets=())
gearbox(p, size, axis=(0.0, 1.0, 0.0), fairing=None)
```

**`lib/skids.py`**

```
skid_set(track, length, cross_x, tube_r, x0, shoe=0.6, dampers=False, body=None, z_attach=None, cross_r=None, bow=0.0, toe=(0.35, 0.2), heel=(0.0, 0.0), struts='arch', fairing=None, steps=(), material='skid_black')
ground_wheels(track, x, r=0.09)
```

**`lib/interior.py`**

```
seat(p, w=0.48, back_h=0.58, recline=14.0, headrest=True, base=0.25, harness=True, material='leather', shell='leather_crew_shell')
bench(p, w, back_h=0.5, places=2, headrests=True, material='leather')
panel(body, x, z0, z1, displays=(), lean=0.0, gauges=(), material='panel_dark')
glareshield(body, x0, x1, z, crown=0.03, material='leather_glareshield')
yoke(p, w=0.3, shaft=0.25)
stick(p, h=0.4, side=0.0)
cyclic(p, h=0.55, kind='T')
collective(p, L=0.45, angle=20.0)
headset_hook(p, headset=True)
cabin_lining(body, x0, x1, z_floor, offset=0.03, openings=(), bulkheads=(), step=0.1)
bulkhead(body, x, z0=None, z1=None, door=None, material='lining')
```

**`lib/details.py`**

```
seam(surface, polyline, w=0.0034, lift=0.0006, closed=False, step=0.02, material='seam')
outline_seam(surface, outline, view, side=1, **kw)
rivets(surface, polyline, axis='x', w=0.008, lift=0.0003, step=0.05)
screws(p, n, r=0.004, material='steel_dark')
handle(p, n, along=(1.0, 0.0, 0.0), size=(0.12, 0.03), kind='flush', material='metal')
hinge(p, n, along=(1.0, 0.0, 0.0), size=(0.06, 0.012), material='slot_upper')
louvre(p, n, along=(1.0, 0.0, 0.0), n_slots=6, size=(0.05, 0.006), pitch=0.018, material='vent_dark')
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
vortex_generators(p, n, size=(0.025, 0.012), angle=15.0, alternate=True, material='slot_upper')
beacon(p, n, kind='beaconTop', colour='red', r=0.035, h=0.05, src='')
strobe(p, n, kind, r=0.018, h=0.02, src='')
nav_lamp(p, n, kind, r=0.02, h=0.022, teardrop=0.0, src='')
landing_lamp(p, d=(-1.0, 0.0, 0.0), kind='landR', r=0.06, housing='flush', depth=0.05, src='')
```

**`lib/coarse.py`**

```
far_body(body, nx=16, nt=24, x0=None, x1=None, cap=True)
far_wing(wing, ns=2, nw=9, s0=None, s1=None, both=True)
far_nacelle(nacelle, ns=6, nt=12)
far_wheel(p_axle, R, W, n=12, pant=None)
far_tube(p0, p1, r, n=6, material='slot_upper')
far_blade(R, chord, t=0.02, root=0.1, material='blade_black')
far_parts(static, movers=())
```

**`lib/livery.py`**

```
distance(curve, a, b, zone='side')
band(d, h, lo, hi)
shade(layout, palette, P, zone, h=0.0)
slot_paint(palette, slot)
materials_of(palette)
export_layouts(layouts, att, parts, step=0.05)
check_layouts(layouts, cls, body=None)
contact_sheet(parts, layouts, cls, path, att, view='side', exclude=())
```

**`lib/verify.py`**

```
row(check, want, got, limit, unit='m', source='')
dimensions(parts, P)
ground_contact(parts)
clearances(parts, P)
surface_travel(parts, P, body=None, att=None)
gear_sweep(parts, P, body, wing=None, att=None, steps=24)
interior_inside(parts, body, att, margin=0.0)
planform_area(wing, P)
report(rows)
failed(rows)
```
