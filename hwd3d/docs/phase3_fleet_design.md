# Fleet models: the shared build design (OD5)

> **Before you integrate, fix or review (2026-12-23):** what is handed to you in a prompt may be cut. The full reports of all packages are written by `python3 -I out/fleet/reports/make.py` to `out/fleet/reports/*.json` (local): run it and read those of your subject to the end.
> The one written list of open items is `docs/OPEN_ITEMS.md` (areas A, R, S and the checks W, T that your change touches): go through it, take what is yours, and name in your report the number of every item you closed (with its confirmation), left, or found new. Nothing may be dropped.

Status 2026-12-23: this is the design of 2026-12-22, and it is being built. The library, the packer and the renderer part exist; the Cessna 172 is in the app in an early file; the other eight
types of the first wave are in work, and none has passed its review yet. What was built and how it differs: `tools/models/fleet/README.md`. Audience: the agents who write the library, the renderer part and the
types. Goal: detailed **exterior** models of the aircraft common at Hayward at the level of the newest PC-12 and the rebuilt SF50,
wearing generic liveries, many of them on the ramp at once, in a page that can still be published.

Current files of the two hero models this page compares with: `sf50.glb` `985f36f6`, `pc12.glb` `79f52116` (`docs/phase3_models.md` section 16).

**How to read the references.** Paths are relative to `hwd3d/`. `wtP:` means `out/fleet/wtP/hwd3d/` (the renderer update that will be
merged; where it differs from the main tree, this design builds on `wtP:`). `wtS:` means `out/fleet/wtS/hwd3d/`. Statements about
existing code carry `file:line`. Values are marked **obs** (read in a source opened for this document) or **inf** (inferred, method given).
"Measured here" = a script run for this document on 2026-12-22 (section 9 says how to repeat it).
`wtP` is still being worked on: during this work its SF50 was packed (new `wtP:tools/models/sf50/pack_sf50.mjs`) and `models.js` moved by six lines. Line numbers
are those of 2026-12-22, about 09:05 UTC; when one no longer fits, search for the quoted name.
**Checked 2026-12-22, about 09:15-09:30 UTC, by an agent who did not write it.** All 143 `file:line` references were opened and the arithmetic redone; section 11 lists what was wrong. Corrected passages carry **[C1]** to **[C16]**.
Between the two readings `detailed.js` and `models.js` of `wtP` moved by one line (`FAR_ERR` now `:442`, `spin` `:449`, `rotorAng` `:548`, `MODEL_LOAD_OPTS` `:143`, `loadModel` `:168`, the tables `:179`).

## 0. Decisions in one page

| # | Decision | Why |
|---|---|---|
| 1 | Python builders on a new library `tools/models/fleet/lib/`, seeded with copies of the SF50's generic modules. The kernel and the SF50 builder are not edited. | The kernel copies must stay byte for byte (`tools/models/kernel/README.md:15`), and the SF50 file must stay reproducible from its sources (`tools/models/sf50/build_sf50.py:74`). |
| 2 | **Paint is not cut into the geometry.** A fragment-shader livery evaluates signed distance fields at the rest position of each fragment: 3 layouts x about 14 palettes per type from one mesh. | Paint and seam cuts put a floor under the coarse levels (section 4.2: 6,414 against 2,360 triangles for the SF50 fuselage at 8 mm), fix one layout per file (`tools/models/sf50/build_sf50.py:220-221`) and alias at a distance. Evaluated from the rest position, all levels carry identical paint, so a level switch cannot move a stripe. |
| 3 | **Four levels + one shadow level** per type, chosen by the size of a pixel on the aircraft: L0 below 25 mm, L1 below 80 mm, L2 below 400 mm, L3 above. Switches are screen-door cross-fades. | Same rule and same tolerance as the PC-12's checked switch (`wtP:js/aircraft/detailed.js:441`), extended downward. |
| 4 | **Instanced drawing per type** in a new program `acinst`; one opaque item per type and pass instead of about 45 items per aircraft. | 60 aircraft drawn one by one would be about 2,700 draw calls (section 4.4). |
| 5 | Two new pivot kinds are required: `rotor` (main and tail) and `blade_flap` (droop / coning). One is optional: `spoiler`. Everything else maps to existing kinds. | `wtP:js/aircraft/kinematics.js:104` has no rotor kind, and one shared `rotorAng` cannot drive a tail rotor. |
| 6 | Budget: fleet file **2.0 MB** (piston, helicopter) or **2.8-3.0 MB** (jet); PC-12 from 11.1 to **7.5 MB**, SF50 from 5.2 to **4.0 MB**. All models: 31.3 MB as files, 41.7 MB as base64; page with everything else: 52.7 MB. | Section 4.5. **[C1]** The 64 MB are the limit of one publish call, not of the page: a version may hold 256 MB. The budget is about download time; shrinking the PC-12 and SF50 is wanted, not forced. |
| 7 | Lamp visibility tables are computed offline and shipped in the file. | The page needs 9-15 s of work per type today (`wtP:docs/phase3_models.md:2077`); ten types would take minutes. |
| 8 | First wave: C172, C182, C152, SR22, P28A, E55P, GLF4, R44, B06. | PLAN 6b names "Phenom 300 / large Gulfstream, R44 / a turbine helicopter" beside the singles. GLF4 is the most seen Gulfstream (second jet after the E55P), B06 the most seen helicopter in PLAN section 3 (`docs/PLAN.md:90`, `:92`). |

## 1. The library

### 1.1 Directory layout

```
tools/models/fleet/
  build.py                    python3 -B tools/models/fleet/build.py c172 [--fast] [--out=out/fleet/build]
  lib/
    kernel.py                 imports of tools/models/kernel (as sf50_kernel.py:10-22), MATERIALS, smin / smax, outlines
    surf.py                   copy of sf50_surf.py: Surf, refine, cut, regions, imprint, rim, Fillet, march_to, ribbon
    params.py                 V (tagged number), TypeParams, loading facts.json
    body.py                   Body: fuselage / cabin / boom / cowl from control lines and section laws
    glazing.py                windshields, side windows, bubbles, frames
    wing.py                   Planform, Wing: skins, cut-outs, flaps, ailerons, tabs, tips, struts, root fairings
    tail.py                   fin, stabiliser / stabilator, T-tail bullet, dorsal and ventral fins
    prop.py                   spinner, blades, cowling inlets, exhaust stubs
    gear.py                   tyres, wheels, brakes, spring legs, oleos, pants, retractable legs, doors, braces
    nacelle.py                jet nacelle: lip, duct, fan, cowl, nozzle, pylon
    rotor.py                  hubs, blades, mast, swashplate, tail rotor
    skids.py                  skid tubes, cross tubes, shoes, steps
    interior.py               seats, panel, glareshield, yokes / cyclic: what shows through the glass
    details.py                seams, rivet rows, antennas, pitot, wicks, lamps, steps, tie-down rings, fuel caps
    coarse.py                 the L3 level straight from the analytic surfaces
    livery.py                 layouts (fields + layers), evaluation for the check pictures, export
    assemble.py               parts -> plain .glb + meta (from sf50_assemble.py)
    verify.py                 dimension table, ground contact, clearances
    raster.py                 copy of sf50/raster.py + livery evaluation per pixel
  types/<type>/               one directory per type, owned by one agent
    params.py (numbers)  build_type.py (calls)  layouts.py (paint curves)  FACTS.md  facts.json  checks.json (allowances of section 5)
  pack/
    fleet_pack.mjs            plain .glb -> levels, ambient light, lamp tables, packed .glb
    registry.mjs              generates js/aircraft/fleet_index.js and js/aircraft/models/fleet/SOURCES.json from the metas
    sheet.mjs                 side-by-side sheets (type | PC-12 | SF50)
  test_fleet.mjs
js/aircraft/fleet.js  fleet_index.js (generated)  liveries.js  models/fleet/<type>.glb + <type>_meta.json + SOURCES.json
```

`types/_demo/` (a plain tapered body, two wings, a wheel set, a propeller) is the library's own smoke test; it never ships.

### 1.2 What is reused, from where

| Library piece | Seed | Change |
|---|---|---|
| parametric surfaces, exact cuts | `tools/models/sf50/sf50_surf.py:32` (`Surf`), `:170` (`refine`), `:204-280` (`imprint`, `cut`, `regions`), `:289` (`rim`), `:332` (`Fillet`), `:380` (`ribbon`) | none beyond the import line (`:22`) |
| fair control lines | `tools/models/sf50/sf50_geom.py:96-115` (`SmoothLine`, quintic, tip-regular angle) | + crease stations, + open (cut-off) ends |
| section law and its implicit | `sf50_geom.py:128-167` (`section`, `side_y`, `fus_implicit`) | + rounded-box blend; made methods of `Body` |
| wing in (span, w) with x = w² | `tools/models/sf50/sf50_wing.py:41-65` | planform with breaks, dihedral breaks, any root / tip section |
| flap, cove, aileron and tab loops | `sf50_wing.py:74-176` | + plain, Fowler; corrugated skins |
| root fairings | `sf50_wing.py:392-442`, `sf50_tail.py:88-132` | one function for both |
| canoe, wick, pitot, tie-down ring | `sf50_wing.py:561`, `:647`, `:673-733` | parameters |
| tyre with grooves, wheel, brake, forged leg | `sf50_gear.py:46`, `:89`, `:128`, `:165` | parameters; twin wheels |
| nacelle surfaces, fan | `sf50_nacelle.py:108-141`, `:228-252` | round cowl off the body axis |
| seats, blade antenna, lens dome | `sf50_interior.py:20`, `:29`, `:98` | seat budget cut to 1,500 triangles |
| parts, pivots, materials to glTF | `sf50_assemble.py:70-116`; `Part` in `tools/models/kernel/model/parts.py:10-22` | root name, `lod` and `detail` tags |

The two traps to keep in mind: a mesh trimmed twice must have its field evaluated again (root `pc12/CLAUDE.md`, "Gotcha"; `cut` already
does, `sf50_surf.py:215`), and any wall next to a cut needs its own flat normals (`rim`, `sf50_surf.py:314-327`).

### 1.3 Functions the type builders call

Model axes as the SF50: x = station aft, y = butt line (+ starboard), z = height, ground = 0 (`sf50_geom.py:14-19`). All lengths in metres,
angles in degrees, every function returns meshes or adds to a `Part`; no function reads a global.

```python
# params.py
class V(float):   V(value, tag, fact)          # tag 'obs' | 'inf'; fact = row id of facts.json; behaves as a float
class TypeParams: icao, name, cls, facts, dims, body, wing, tail, gear, power, rotor, doors, lamps, budget, checks

# body.py
Body(crown, keel, half, zmw, n_top, n_bot, box=None, creases=(), ends=('tip'|'open', 'tip'|'open'))
   .section(x, t) .side_y(x, z) .t_of(x, z, side) .implicit(P) .surf      # Surf over (x, t)
   .skin(openings=[(name, field)], step=0.035) -> {name: Mesh}
   .patch(x0, x1, z0, z1, side, pad)                                      # doors, hatches as separate flush panels
box = [(x, q)]: section = (1 - q) x super-ellipse + q x rounded box with corner radius r(x); q = 1 is a slab-sided cabin

# glazing.py
windshield(body, outline_fields, post=None, frame=0.04) ; side_window(body, polygon, r, lean, frame) ; bubble(body, field, ...)
   -> pane ('glass_windshield' | 'glass_cabin'), frame ('gloss_black' | 'seal_cabin'), reveal ('lining')

# wing.py
Planform(stations=[(y, x_le, chord, z, twist)], airfoils=[(y, Airfoil)], tip)        # piecewise linear, breaks allowed
Wing(planform).skin(cutouts) .slotted_flap(y0, y1, x_lo, x_lip, max, settings, hinge) .fowler_flap(..., travel)
   .plain(y0, y1, xh, kind='aileron', range) .tab(...) .tip('round'|'drooped'|'upswept'|'winglet', **kw)
   .root_fairing(body, foot, height) .strut(p_body, p_wing, chord, t, cuffs) .boots(y0, y1, up, lo)
corrugate(surface, pitch, depth, x0, x1)       # beaded control-surface skins
winglet(planform, height, cant, sweep, blend)

# tail.py
fin(...), rudder(...), stabiliser(...), stabilator(..., tab_gearing), bullet(...), dorsal(...), ventral(...)

# prop.py
spinner(R, L, ...), blade(R, chord_law, twist_law, section, tip), propeller(n, hub, spinner, blade) -> Part tree (spin > pitch x n)
cowling(body, inlets=[field], chin=None, exhaust=[...], louvres=...)

# gear.py
tyre(...), wheel(...), brake(...)
spring_leg(p_body, p_axle, sections) ; oleo_nose(p_top, p_axle, fork='one'|'two'|'twin') ; torque_links(...)
pant(p_axle, L, W, H, cut_z, step)             # wheel fairing as a Surf, so it can carry the livery
retract_leg(trunnion, axis, angle, wheels, doors, brace)

# nacelle.py
Nacelle(axis_p, axis_d, stations=[(s, r)], lip, duct, fan, nozzle).build(); pylon(nacelle, body, chord, t)

# rotor.py / skids.py
main_rotor(kind='teeter'|'articulated'|'bearingless', n, R, chord, twist, tip, droop, cone, hub) ; tail_rotor(n, R, ...)
skid_set(track, length, cross_x=(a, b), tube_r, shoe, dampers) ; boom(body_like, ...) ; mast(...)

# interior.py: seat, bench, panel(width, height, displays), glareshield, yoke, stick, cyclic, headset hook
# details.py
seam(surface, polyline, w=0.0034) ; rivets(surface, polyline, head=...) ; antenna_blade, antenna_whip, puck, pitot, aoa_vane, wick,
step, tie_ring, fuel_cap, beacon, strobe, nav_lamp, landing_lamp   (each lamp returns its anchor for info['light_anchors'])
```

### 1.4 Four techniques that differ from the SF50

1. **Panel lines are ribbons, not cuts.** `seam()` lays a 3.4 mm strip 0.6 mm above the skin (`ribbon`, `sf50_surf.py:380`; the SF50 already
   does this for its radome strips, 1.2 mm up, `sf50_fuselage.py:237`). It costs about 2 triangles per 5 cm and leaves with L0 without
   touching the skin. **[C2]** A lift of 0.6 mm is not enough in the depth buffer: 32-bit float depth without reversal (`js/gl.js:186`) steps by z² / (near x 2^24), which is 0.6 mm at
   45 m in the orbit cameras (near 0.2 m) and at 90 m in the tower camera (near 0.8 m, `js/live/controls.js:36`). The tower zoomed to 4 deg draws L0 out to 387 m, where a step is 11 mm: seams would crawl in and
   out of the skin. The vertex shader therefore pulls `seam` and `rivet_row` vertices towards the camera by max(0.3 mm, 3 x z² / (near x 2^24)) (their material row is known there), and the two are never simplified apart from their skin
   (each may be off by 0.25 mm, so a 0.3 mm strip could sink). Real openings (flaps, ailerons, wheel wells, inlets) stay real cuts. Doors that nobody opens are seams plus handle
   and hinges: `js/live/aircraft.js` never sets a door (`setControls` call at `:126` names none).
2. **Rivets are ribbons with a bump.** Rows are strips of material `rivet_row`, 8 mm wide, 0.3 mm up, wearing the same livery rule as the
   skin below. The shader raises a round dome every pitch along the strip and leaves everything between the domes exactly as the skin,
   so without the shader feature the strips are invisible. The phase along the row is the rest position's own axis (x for stringer rows,
   span for spar rows, height for frame rows), so no extra vertex data is needed. Domes fade out when the pitch is under 3 pixels.
   Only for airframes whose facts file says the skin is riveted sheet (the 172S is a formed sheet-metal structure with aluminium skin: obs,
   section 8). Flush-riveted or composite skins get none.
3. **Closed ends, open cowls.** A cowled single has no pointed nose. `Body(ends=('open', ...))` stops the tip-regular mapping of
   `sf50_geom.py:90-93` at that end; `cowling()` closes it with a lofted front bowl through which the inlets are cut.
4. **L3 comes from the formulas, not from the simplifier.** `coarse.py` samples the same `Surf` objects at 16 x 24 points (body), 2 x 9 x 2 per
   wing panel and so on, without cut-outs, coves or ribs, and lays dark glass patches 5 mm outside the skin (the stand-ins' way,
   `js/aircraft/placeholder.js:76-79`). Simplifying the detailed wing stalls at about 2,200 triangles because of its hidden coves (section 4.2).

### 1.5 The per-type parameter file

`types/<type>/params.py` holds numbers only; `build_type.py` holds the calls. Every number is a `V`. `facts.json` is the machine-readable twin of the
facts table (id, value, unit, tag, tolerance, source, quoted figure); `test_fleet.mjs` fails when a fact id is missing, when a value differs
from its fact, or when a `facts.json` figure does not occur in `FACTS.md`. The facts files being written now under `out/fleet/facts/` become `FACTS.md`
(same columns and obs / inf discipline as `tools/models/sf50/SF50_FACTS.md`); raw records of measuring manufacturer drawings stay in the
gitignored `refs/cache/local/models/` (PLAN 6b (b), `docs/PLAN.md`).

```python
from lib.params import V, TypeParams
P = TypeParams(
  icao='C172', cls='single_hw', facts='facts.json',
  dims=dict(length=V(8.19, 'inf', 'len_static'), span=V(11.00, 'obs', 'span'), height=V(2.357, 'obs', 'height_parked')),   # [C3] parked, not the ACD's 2.713
  power=dict(kind='prop', blades=V(2, 'inf', 'prop_blades'), dia=V(1.930, 'obs', 'prop_dia'), pitch='fixed', rpm_run=V(2400, 'inf', 'rpm_cruise'), rpm_idle=V(800, 'inf', 'rpm_idle')),
  body=dict(crown=[(x, z), ...], keel=[...], half=[...], zmw=[...], n_top=[...], n_bot=[...], box=[...], creases=[...]),   # fitted lines, all 'inf' with one basis line
  ...)
```
(Example values: `out/fleet/facts/CESSNA_FACTS.md` section 4; propeller 76 in: section 8. FAA ACD row 137 prints 8.291 / 11.003 / 2.713 m: **[C3]** its height is the maximum with the nose strut compressed, 0.36 m above
the parked 172S (type certificate "Height 2.35661 m (7.73 ft.)"). The two speeds must come from the C172 facts file. The type owner decides which model year is drawn and says so in `FACTS.md`.)

One mesh may serve several designators only when FAA ACD length, span and height agree within 2 % and the facts file lists the visible
differences. From `js/aircraft/ga_acd.js`: S22T = SR22 (all three equal) and C150 on C152 (7.285 against 7.346 m, span and height equal) qualify. C72R has the
C172's three dimensions, but `RETRACT` lists it as retractable (`js/aircraft/ga_dims.js:51`, a class rule marked inf there): it keeps the stand-in.
GLF5 is 2.5 m longer than GLF4: no alias. The card then says which model is drawn.

## 2. Parts and pivots

### 2.1 Common rules

- `part` ids reuse the names the renderer already recognises, because the cabin and glass rules are keyed on them: `fuselage`, `windshield`,
  `cabin_windows` (`wtP:js/aircraft/models.js:57`), `cockpit_interior` (`:62`), `cabin_lining`, `cabin_seats` (`:48`). **[C4]** Doors are not matched by a pattern `door_*`: the rule at `:57` lists `door_airstair, door_cargo, door_frames,
  door_upper, door_lower, door_baggage` one by one, so any other door id would be lit as an outside part. Fleet doors are seams on `fuselage` (section 1.4); a type that needs a door part gets its id added to the list by R. Interior parts have group `Interior`, which switches on the
  baked window light (`wtP:js/aircraft/glb.js:73`, `:376`).
- Pivot origin = node origin; right-handed; + = trailing edge down for every surface. The tests measure the sign (`tools/models/test_models.mjs`, header item 5).
- Rest pose: gear down, flaps up, surfaces neutral, doors shut, blade 1 up, two-blade main rotor fore and aft, tyres flattened on z = 0.
- Material names are the contract of section 3.4. Tyres must be named `tire*`: the origin is measured from them
  (`wtP:js/aircraft/glb.js:208`, `:299-326`). Helicopters have none, so their registry entry gives `originGl`; `convertGLB` accepts it (`:325`) but `MODEL_LOAD_OPTS` does not
  pass it on (`wtP:js/aircraft/models.js:142`): one word to add.

### 2.2 Parts by class

| Part (id) | Pivot kind | Singles | Jets | Helicopters |
|---|---|---|---|---|
| `propeller` > `blade_1..n` | `spin` > `pitch` | all. Fixed pitch: `feather: 0, reverse: 0`, so the clamp at `wtP:js/aircraft/kinematics.js:134` holds it still while the blades still count as blades for the blurred disc (`wtP:js/aircraft/detailed.js:450`) | - | - |
| `fan_L`, `fan_R` | `spin` | - | 2 | - |
| `rotor_main` > `rblade_1..n` | **`rotor`** > **`blade_flap`** | - | - | yes |
| `rotor_tail` | **`rotor`** (`role: 'tail'`) | - | - | yes (shrouded types too) |
| `flap_L/R` | `flap` with `settings`, `max`, `travel` | yes | yes | - |
| `aileron_L/R`, tabs | `aileron`, `tab` | yes | yes | - |
| `elevator_L/R` or `stabilator` | `elevator` | the stabilator is one `elevator` pivot carrying a `tab` with positive gearing | child of `stabilizer` | - |
| `stabilizer` | `trim` | static | where the facts file says it trims. The app never sets `stabTrim` (`js/live/aircraft.js:126`), so it stays at the built angle: build it at the take-off setting [inf]; on one of the two jet types it moves with the flaps (JETS_FACTS 2.4) and is left still | static |
| `rudder_ventral` | none (static) **[C5]** | - | E55P: moves 30 deg either way (JETS_FACTS 1.4), but no source opened says what drives it; do not tie it to the pedals | - |
| `rudder`, `rudder_tab` | `rudder`, `tab` | yes | yes | - |
| `nose_steer` | `steer` | yes (castering noses too: `pedal_deg` then stands for the trailing angle [inf]) | child of `gear_nose` | - |
| `gear_main_L/R`, `gear_nose` | `gear` | only retractable types | yes | - |
| `gear_door_*`, `brace_*` | `gear_door`, `brace` | - | yes. Doors that stay open on the ground (E55P and C510 nose doors, facts files): `seq: 'down'` (`wtP:js/aircraft/kinematics.js:30-33`) | - |
| `spoiler_L/R` | **`spoiler`** (optional) | - | where the facts file shows them | - |
| everything else | none | fuselage, cowling, wings, struts, fin, legs, pants, details | fuselage, wings, nacelles, pylons | cabin, boom, skids, mast fairing |

Limit: 16 movers for a single, 32 for a jet, 7 for a two-blade helicopter. No doors, yokes or pedals.

### 2.3 New kinds in `kinematics.js`

| Kind | Fields | Motion |
|---|---|---|
| `rotor` | `origin, axis, role: 'main' or 'tail', ratio` (tail speed / main speed), `rpm, blades` | main: `state.rotorAng`; tail: `state.tailAng`. Right-handed about `axis`: main axis up = counter-clockwise from above, tail axis to port = counter-clockwise seen from port, so the port-side tail rotors of R44, B06 and EC145 (clockwise seen from port) take the axis to **starboard** (HELIS_FACTS section 5) **[C6]**. A second accumulator is needed because `rotorAng` is stored modulo 2 pi (`wtP:js/aircraft/detailed.js:547`) and a non-integer ratio of a wrapped angle jumps |
| `blade_flap` | `origin` (hinge or blade root), `axis` (tangential, + = tip down), `droop` (deg at rest), `cone` (deg at running speed) | angle = droop + (-cone - droop) x k², k = speed / running speed |
| `spoiler` | `origin, axis, open` (deg) | open x `state.spoiler` (0..1; 1 on the landing roll of a jet [inf: rule]) |

Also needed there: `ANIMATED` (`wtP:js/aircraft/kinematics.js:104`) and `DEFAULT_STATE` (`:103`) gain the names; the "unsupported" test (`:113`) then passes.
`resources()` in `detailed.js` finds only the **first** `spin` mover (`wtP:js/aircraft/detailed.js:448`), so the right fan of a twin jet would keep false motion vectors
(`:584` compares with that one mover). The fleet class uses a list of rotors instead: `[{ mover, blades[], disc, role }]`.

### 2.4 Turning blades

**Main and tail rotors of helicopters follow `docs/phase3_models.md` 16.12 since 2026-12-24** (what a blade hides from each direction, a pale shadow, each rotor by its own speed). The rules below on fading between 8 and 20 rad/s and on the missing shadow hold for propellers only.

Propellers keep the present picture: blades fade out and a disc in between 25 and 60 rad/s (`wtP:js/aircraft/detailed.js:391`). A main rotor turns at about 41-43 rad/s at full speed
(R44 II 404-408 rpm, B06 394 rpm, both obs, section 8), exactly in the middle of that range, so it would be drawn half as blades and half as an even disc
for the whole flight. The rotor rule therefore is:

- a **cone** instead of a flat disc (`discGeo` is flat, `wtP:js/aircraft/detailed.js:473-487`), at the coning angle of the moment;
- each blade is a sector at its **true** angle, as wide as the blade's chord plus the angle turned while a shutter is open: speed x 1/60 s (0.7 rad at 42 rad/s);
  opacity = chord / sector width, soft edges of 0.1 rad; colour and coverage by radius measured from the blades as the propeller's rings are (`:455-461`);
- solid blades fade out between 8 and 20 rad/s; the hub, pitch links and mast always turn at the true angle;
- shadow **[C7]**: the solid blades' shadow fades out with them between 8 and 20 rad/s (the `acobj` shadow program already dithers by `uAlpha`, `ACOBJ_SHADOW_FS`), nothing above (as the blurred propeller today: the disc item has
  `castShadow: false`, `:646`). A hard cut at 8 rad/s, as first written, would make two 5 m shadows on the ramp vanish in one frame;
- **spool [C7]**: today a helicopter's speed is 40 or 0 with nothing between (`js/live/aircraft.js:111`: 40 in the air, above 0.5 m/s or hovering, else 0). With this model that one frame would take the blades from drooping and solid to coned and
  blurred at every landing. The rotor speed therefore goes through the same first-order lag as the propellers (`S.rotor`, `:116`) with its own time constant (about 6 s up, 12 s down [inf]); a helicopter that is
  not parked keeps its rotor at ground speed; and below 2 rad/s the main rotor runs out to its rest azimuth (two blades: fore and aft) instead of stopping anywhere;
- a sector is never wider than 2 pi / blades: a tail rotor turns 4 rad in 1/60 s and is then an even disc.

The same shader draws tail rotors (role `tail`, speed x ratio) and fast fans stay as they are.

## 3. Liveries

### 3.1 How one mesh wears many schemes

A type file holds **no paint edges**. Its painted skins use two materials: `livery_side` (fuselage, cowl, fin, nacelles, pants, helicopter cabin and boom)
and `livery_plan` (wings, tailplane, struts). The vertex shader passes the rest position; the fragment shader looks up four signed distances and blends
the paint slots.

- **Layout** = data: up to 4 curves per zone (a line z = D(x) in side view, x = E(y) in plan view, or a closed polygon) and up to 6 **layers**, painted in order. A layer is
  a band `lo < d_i < hi`, optionally intersected with a second band, and a slot. Two-tone, ribbon, pin-stripes, tail flash, tip caps and nose arcs are
  all bands. Offsets are perpendicular distances in the view plane, the rule the SF50 uses "so the ribbon and the pins run on without a step"
  (`sf50_livery.py:98-101`).
- **Slots**: `upper, lower, ribbon, pin, tip, accent` (the SF50's five, `sf50_livery.py:70`, plus `accent` for spinner and pants).
- **Palette** = slot -> paint (linear base, metallic, roughness, clear coat 1.0 / 0.03 as `sf50_kernel.py:90-91`).
- **Edges** are filtered analytically: coverage of the band inside the pixel, `max(0, min(d + h, hi) - max(d - h, lo)) / 2h` with h half the screen footprint
  of d. An 8 mm pin-stripe at 300 m is a faint even line instead of a crawling row of dots.

```glsl
#ifdef AC_LIVERY
uniform sampler2DArray uLivF;   // RGBA16F, 512 x 128; layer = 2 * layout + zone; four signed distances in metres
uniform vec4 uLivBox[2];        // side, plan: tile origin and 1 / size in rest coordinates
flat in ivec2 vLiv;             // (first row of the layout's layers, first row of the palette) in uMat
in vec3 vLP;                    // rest position (local frame)
float livBand(float d, float h, float lo, float hi){ return clamp((min(d + h, hi) - max(d - h, lo)) / (2.0 * h), 0.0, 1.0); }
// for k in 0..5: c = livBand(d[i], h[i], lo, hi) * livBand(d[j], h[j], lo2, hi2); base, rough, metal = mix(.., slot row, c)
#endif
```

The distance fields are computed in the page when a type is first shown, from the control points in the file (a few hundred bytes per layout):
half-float textures are filterable in WebGL2 and hold 0.24 mm steps at 0.25-0.5 m from a line. 512 x 128 texels cover the longest type of the first wave (26.9 metres, ACD) at 53 mm per texel; the
error of a bilinear distance to a curve of 1 m radius is then 53² / 8 = 0.35 mm. Memory 0.5 MB per tile, 3 MB per type with three layouts.

The material table grows by rows, not by formats: today 3 RGBA32F texels per row (`wtP:js/aircraft/detailed.js:414-417`); layer rows and palette rows are appended to the same texture.
Units: `acobj` uses at most 7 samplers (six frame samplers, `js/gl.js:17`, and `uMat`); `uLivF` is the eighth of 16 (`js/gl.js:21`).

**Why not cells baked into the mesh** (every curve of every layout cut into the skin, a table mapping cell to slot): it works with today's shader, but it
multiplies the borders that already stop the simplifier, and thin stripes keep aliasing. It is the fallback if the shader route fails review: `regions()` and the
material-row path exist, only the packer's budget would suffer (about + 25 % per file [inf]).

### 3.2 Layouts per type: three, none baked

| Class | Layouts |
|---|---|
| singles | `cheatline`: two parallel level lines that kick up onto the fin; `sweep`: one S-curve from the lower cowl to the fin tip, coloured below, ribbon and pin above; `split`: straight two-tone at the door sill with a single pin |
| jets | `waterline`: a thin double line under the windows, coloured fin top; `crest`: the SF50's idea (`sf50_livery.py:38-43`), low at the nose, rising into the pylon; `arc`: light cabin, coloured tail cone and fin |
| helicopters | `wave`: a rising S from the chin to the boom; `split`: dark roof, light belly; `band`: a ribbon round the cabin that runs out along the boom |

The type agent draws the curves for its airframe in `layouts.py`; `lib/livery.py` shows them on the check pictures with the same formulas as the shader. Rules: no
curve within 20 deg of the crown or keel unless it crosses it steeply (the side projection stretches there); at the wing-root fairing the side slot must equal the wing's base slot.

### 3.3 Palettes (16)

Paints reused from `sf50_livery.py:21-33`: pearl_white, midnight, sky_metal, graphite, silver, ice_silver, copper, candy_red, teal, champagne.
New ones, linear base / metallic / roughness [inf: own design values]:

| cream (.863 .791 .631) 0 / .30 | sand (.694 .611 .456) 0 / .32 | forest (.006 .051 .024) .30 / .42 | burgundy (.102 .005 .014) .30 / .42 |
|---|---|---|---|
| **sunflower** (.807 .381 .007) 0 / .30 | **tangerine** (.694 .089 .013) 0 / .30 | **steel** (.107 .171 .242) .45 / .38 | **royal** (.006 .050 .305) .10 / .36 |
| **scarlet** (.451 .006 .012) 0 / .30 | **bronze** (.195 .102 .034) .55 / .36 | **charcoal** (.024 .027 .033) .25 / .42 | **ice** (.624 .745 .823) 0 / .30 |
| **sage** (.159 .254 .188) .20 / .40 | | | |

| Palette | upper | lower | ribbon | pin | tip | accent | Weight single / jet / heli |
|---|---|---|---|---|---|---|---|
| Harbor | pearl_white | midnight | sky_metal | ice_silver | midnight | sky_metal | 3 / 3 / 2 |
| Skyway | pearl_white | pearl_white | royal | sky_metal | royal | royal | 4 / 1 / 1 |
| Foothill | pearl_white | pearl_white | scarlet | graphite | scarlet | scarlet | 4 / 1 / 2 |
| Goldfield | pearl_white | pearl_white | sunflower | royal | royal | sunflower | 2 / 0 / 1 |
| Baywater | pearl_white | ice | teal | champagne | teal | teal | 2 / 1 / 1 |
| Vineyard | pearl_white | burgundy | champagne | pearl_white | burgundy | champagne | 2 / 2 / 1 |
| Copperline | pearl_white | graphite | copper | ice_silver | copper | copper | 2 / 3 / 1 |
| Fogbank | pearl_white | silver | steel | graphite | steel | steel | 3 / 4 / 1 |
| Granite | ice_silver | charcoal | scarlet | silver | charcoal | scarlet | 2 / 2 / 3 |
| Meadow | pearl_white | sage | forest | pearl_white | forest | forest | 2 / 0 / 1 |
| Redwood | cream | forest | bronze | cream | forest | bronze | 1 / 1 / 2 |
| Sandbar | sand | pearl_white | bronze | graphite | bronze | bronze | 1 / 1 / 1 |
| Linen | cream | cream | midnight | bronze | midnight | midnight | 1 / 3 / 1 |
| Dusk | midnight | midnight | tangerine | ice_silver | tangerine | tangerine | 1 / 1 / 3 |
| Poppy | tangerine | pearl_white | charcoal | pearl_white | charcoal | charcoal | 1 / 0 / 2 |
| Nightfall | graphite | charcoal | copper | silver | graphite | copper | 0 / 2 / 2 |

Three layouts x the palettes of a class give 45 (singles), 39 (jets) and 48 (helicopters) combinations. Most of the weight is on light upper bodies, so a ramp looks like a
ramp. All names, curves and combinations are this project's own; a review step compares each against the reference photos of its type and rejects any that reads as a
known factory scheme or operator livery. No lettering, no number, no blank registration panel.

**Exclusions per type [C8].** A rejected combination must stay out, so `fleet_index.js` carries `exclude: ['layout:Palette', ...]` per type and `pickLivery` skips them. To start with: E55P `*:Harbor` (white over navy, the nearest of the 16 to the maker's
brochure scheme, JETS_FACTS 1.7), EC45 `*:Foothill`, `*:Poppy` (white with red or orange reads as an air-rescue fleet, HELIS_FACTS 3.7). The palettes named in the facts files are ideas in other colours; the 16 here are the ones built, and a
facts palette joins them only through L.

### 3.4 Material names (contract between builders, packer and shader)

| Name | Meaning | Id |
|---|---|---|
| `livery_side`, `livery_plan` | painted by the layout, side / plan zone. **[C4]** Back faces read as cabin lining only on the parts of `AC_PART_CABIN` (id 29); the same material on fin, nacelles, pants, boom and wheel wells takes id 34. One id for all would bring back the fault that `wtP:js/aircraft/models.js:49-56` describes: wells and fairings lit as a cabin, near black. Today only id 25 is lining (`wtP:js/aircraft/detailed.js:311`) | 29 / 34, 30 |
| `slot_upper` .. `slot_accent` | one whole piece in one slot: spinner, pants, struts, rims | 31 |
| `rivet_row`, `seam` | ribbons of section 1.4; `seam` fades into the paint between 12 and 25 mm per pixel | 32, 33 |
| `glass_windshield`, `glass_cabin`, `lens` | blended glass (`wtP:js/aircraft/models.js:42`, `:69-72`) | 27, 24, 0 |
| `glass_far` | opaque dark glass of L2 and L3 | 0 |
| `tire*`, `metal*`, `gear_leg`, `black`, `exhaust*`, `leather*`, `lining*`, `screen`, `light_*` | the PC-12 / SF50 table, values unchanged (`sf50_kernel.py:104-162`) | as today |

### 3.5 Which aircraft wears what

```js
// js/aircraft/liveries.js
paintSalt()                          // 128 random bits (crypto.getRandomValues), made once per browser, localStorage 'hwdlive.paintSalt'
pickLivery(file, cls, key, salt)     // hash(salt | key) -> layout (equal shares) and palette (weights of section 3.3)
```

- **Stable** (unmasked keys only): same browser, same aircraft key -> same paint, also after a reload. Parked aircraft are remembered under their key (`js/live/traffic.js:4696`), so they keep it too.
- **Reveals nothing**: the salt is needed because the key of an unflagged aircraft is its plain ICAO address (`js/live/traffic.js:4696`). Without a salt the paint would be a public
  function of the address, a few bits of identity in every picture. With it, two viewers see different paints and no picture can be traced back.
  The hash input is the key and the salt only: never registration, callsign, operator or serial.
- **D1**: a flagged aircraft has a per-relay salted key (`hwd_live_server.py:90`, `:696`). When a flag arrives late the track is dropped and published again under the new key
  (`js/live/traffic.js:799`): the paint is then drawn afresh from the new key. Carrying the old paint over would link the two and is forbidden; a test covers it.
  **[C9]** The relay's salt lives as long as the relay process (`hwd_live_server.py:690`), which can be weeks. With a stored browser salt the same flagged aircraft would come back in the same paint day after day, a recognition mark the app gives nowhere else
  (masked aircraft are not even remembered, `js/live/traffic.js:4629`). Masked keys (`tr.ident.masked`) therefore use a second salt that lives only in the page and is never stored.
- **Videos [C10]**: the renderer splits and resumes a render over several browser sessions (`tools/video/render.mjs:361`), and its virtual clock replaces `Math.random`, not `crypto` (`js/video/vclock.js:52`): with a salt per session the background aircraft would change paint at every
  resume. `paintSalt()` therefore takes `window.HWD_PAINT_SALT` first; the video job draws one random salt per render, hands it to every session and keeps it in `out/` only.
- **QA**: `?paint=<text>` pins the salt, `dev/model.html?livery=sweep:Harbor` names a scheme. Committed stills never use a pinned salt with real tracks.
- Small per-aircraft differences from the same hash, so a row of one type does not look cloned: propeller rest angle, nose-wheel angle within 8 deg, elevator droop, rotor azimuth (multi-blade only).
- The PC-12 and SF50 keep their baked schemes. The SF50 can take its own palettes through material rows (names in `sf50_meta.json` `liveries`, `build_sf50.py:219-221`); that is an extra, not in wave 1.

**Card text** (replaces the return at `js/live/aircraft.js:182` for fleet types; shown by `js/live/ui.js:243`):

> Drawn with this project's C172 model. Paint: generic design "Sweep, Harbor", chosen at random for this browser; it is not this aircraft's real paint [inferred]. Gear, flaps, propeller and lights follow the drawn motion by rule [inferred].

An alias adds "(C152 model used for a C150)". `js/live/about.js:69` still says that aircraft are placeholders; it needs the same change, and `:71` (what this browser stores) must name the paint salt.

## 4. Levels, drawing and budgets

### 4.1 Pixel size and switches

Pixel size s = 2 tan(fov / 2) / H x distance from the camera to the nearest point of the aircraft's bounding sphere, the PC-12's measure (`wtP:js/aircraft/detailed.js:588`).

| Level | Drawn while | Geometric error | Error in pixels at its nearest use | at 45 deg / 1080 lines | at 45 deg / 1414 lines | at 50 deg / 1080 |
|---|---|---|---|---|---|---|
| L0 | s < 25 mm | 0.25 mm | 0.05 at the closest app view (12 m to the target, `js/live/controls.js:19`, about 8 m to the skin: 4.7 mm per pixel) | to 33 m | to 43 m | to 29 m |
| L1 | 25-80 mm | 1.5 mm | 0.06 (= `FAR_PX`, `wtP:js/aircraft/detailed.js:441`) | 33-104 m | 43-137 m | 29-93 m |
| L2 | 80-400 mm | 8 mm | 0.10 | 104-522 m | 137-683 m | 93-463 m |
| L3 | > 400 mm | 40 mm | 0.10 | beyond | beyond | beyond |

In the app's own views that means: following an aircraft (3.5 x its length, at least 35 metres, fov 45, `js/live/controls.js:81-82`) L0 for singles and helicopters (21 mm per pixel at 1080 lines), but **L1 for the E55P and GLF4** (54.7 and 94.2 metres: 33 and 58 mm; at 1414 lines 25 and 45 mm, the E55P right in the L0 / L1
fade band) **[C11]**; judge their L1 as a close-up level; "Green Ramp" (230 m, fov 50, `js/live/app.js:153`) L2; "Overview" (2,700 m,
`:151`) L3, about 4 pixels for a C172. A tower view zoomed to 4 deg (`js/live/controls.js:105`) has 13 mm per pixel at 200 m, so everything in its narrow field is L0; that is why
instances are culled to the view before they are counted.

**No pops.** Each switch is a cross-fade over 16 % of the distance (0.92-1.08 of the switch): both levels are drawn with complementary halves of the 4 x 4 screen-door pattern
that already fades aircraft (`wtP:js/aircraft/detailed.js:294-303`). The fade depends on the distance alone, so a camera standing in the band is stable. Four things must
not change across a switch and are therefore handled outside the geometry: paint (section 3), seams (faded to the paint before L0 ends), rivets (faded by pitch), glass
(L2's opaque `glass_far` is tuned per type to the median of L1's blended pane at the switch).

What each level holds: **L0** everything. **L1** same movers, no rivets or seams, seats as 250-triangle shapes. **L2 [C12]** all movers whose swing is over half a pixel at 80 mm: `gear`, `gear_door`, `brace`, `flap`, `elevator`, `rudder`, `spoiler`, `spin`, `pitch`, `rotor`,
`blade_flap`; no interior, no blended glass, parts tagged `detail` (wicks, vanes, whips, steps) and pieces thinner than 10 mm left out. **L3** `gear`, `gear_door`, `flap` (jets), `rotor` / disc, and one body. **Every other part merges into its nearest kept ancestor, never straight into the body**: `nose_steer` hangs
under `gear_nose`, tabs under their surface. As first written ("the rest merged into one body at rest") the nose wheel and the folding struts of a jet would have stayed hanging in the air with the gear up, and a parked single's drooped elevator (about 9 cm at the trailing edge), a taxiing
jet's rudder (about 24 cm) and open spoilers would have snapped to neutral at the L1 / L2 switch. At L3 `brace` parts are left out. **S0** (shadow): L2's movers, opaque only, within 4 mm (the PC-12's tolerance, `wtP:tools/models/pc12/import_pc12.mjs:44`), used in the first cascade; the other two
cascades draw L3 (their texels are far coarser than its 40 mm: at 45 deg and 16:9 the three cascades have about 29, 186 and 1,160 mm per texel [inf: computed from `js/renderer.js:184-211` with the splits of `js/live/controls.js:46`]).

### 4.2 What the existing models measure

| Sample (measured here) | Source triangles | 0.1 mm | 0.3 mm | 1.5 mm | 8-12 mm |
|---|---|---|---|---|---|
| SF50 fuselage + right wing | 203,939 (914 kB) | 125,079 (600 kB) | 67,176 (354 kB) | 18,843 | 11,203 |
| SF50 nacelle, tail, main leg, details | 202,961 (790 kB) | 118,990 (536 kB) | 60,250 (305 kB) | 18,871 | 7,976 |
| PC-12 centre fuselage, wing, main leg | 279,365 (1,044 kB) | 146,289 (657 kB) | 82,776 (416 kB) | 16,901 | 8,700 |

Sizes are `HWD_mesh_pack` files (first column at the PC-12's quantisation, the others at 0.1 mm / 13 bits, which alone saves 11-12 %). Two thirds of the triangles at the bar are below what any
camera here can resolve.

| Paint borders as a floor (measured here) | as built, one mesh per material | same surface, one material |
|---|---|---|
| SF50 fuselage at 1.5 mm | 11,673 | 7,424 |
| SF50 fuselage at 8 mm | 6,414 | 2,360 |
| SF50 fuselage at 40 mm | 5,620 | 1,612 |
| SF50 tail half at 8 mm | 621 | 221 |
| SF50 right wing at 40 mm (coves, not paint) | 2,697 | 2,217 |

| Packed files in the update (measured here) | near | far, 1.5 mm | shadow, 4 mm | file |
|---|---|---|---|---|
| PC-12 | 1,787,215 tri, 7.09 MB, 3.97 B each | 360,270, 3.15 MB, 8.7 B each | 134,126, 0.92 MB | 11,083,568 B |
| SF50 (still being rebuilt: 5,197,724 B at 09:23) | 794,945 tri, 3.51 MB, 4.41 B each | 122,179, 1.25 MB, 10.3 B each | 57,944, 0.40 MB | 5,200,568 B |

A far triangle costs more than twice a near one, because the re-lit corner normals split its vertices. The PC-12 gzips to 10.9 MB (it is deflated inside already); the SF50 as plain glTF was
16,387,104 B, 9.77 MB gzipped.

### 4.3 Budgets per type

| | Singles | Jets | Helicopters | bytes per triangle, measured on the smoke test, 2026-12-22 (the first estimate) |
|---|---|---|---|---|
| L0 (of it interior) | 200,000 (20,000) | **330,000 (20,000)** | 190,000 (25,000) | 4.7 (5.8); the SF50 packed as a fleet type 5.0 |
| L1 | 60,000 | **110,000** | 60,000 | 8.7 (10.5); SF50 11.7 |
| L2 | 8,000 | **14,000** | 9,000 | 19.6 (10.5): 2.4 vertices a triangle, since the re-lit corners share few |
| L3 | 1,200 | 1,400 | 1,600 | 8.3 (9) |
| S0 | 14,000 | **24,000** | 16,000 | 4.5 (7) |
| **All** | **283,000** | **479,000** | **277,000** | |
| Lamp tables | 49 kB | 49 kB | 49 kB | 5.4 kB a lamp, nine lamps on the smoke test (40 kB) |
| **File** | **2.0 MB** | **3.5 MB** | **2.0 MB** | |
| GPU memory (20 B a vertex, `wtP:js/aircraft/detailed.js:418-424`, 32-bit indices) | 7 MB | 10 MB | 7 MB | |

**Jets, raised on 2026-12-23 (`docs/PLAN.md` OD15; before: L0 280,000 with 15,000 of cabin, L1 80,000, L2 10,000, S0 18,000, file 2.8 MB, GLF4 3.0).** Reason: the two business jets of the first wave matter most to the owner; a followed jet is
drawn at L1 in the app and at L0 in the films, and few jets are ever close at once. Their gear alone (oleos, links, doors, braces, one or two wheels a leg) takes some 80,000 triangles of L0. The numbers stand in `BUDGETS` of `lib/params.py`.

These are limits, not aims; a builder that is done at 120,000 triangles is done. The SF50's exterior samples keep a third of their triangles at 0.3 mm, about 250,000 for its whole outside, so L0 has the density of the bar.
Typical split of a single's L0: fuselage and cowl 45,000, wings and struts 35,000, tail 15,000, gear with three tyres and pants 40,000, propeller 12,000, glazing 8,000, details and seams 25,000, interior 20,000.

### 4.4 Drawing many aircraft

New file `js/aircraft/fleet.js`:

- `class FleetAircraft extends DetailedAircraft`: same public interface (`wtP:js/aircraft/detailed.js:5-16`), so `js/live/aircraft.js` treats it like any other. It keeps the light
  sprites and controls, owns `livery`, `tailAng`, and caches its pose: a parked aircraft computes its matrices once.
- `class FleetBatch` (one per type): each frame `FleetAircraft.items()` registers with the batch and returns only its glass; the batch adds **one opaque item per type** through
  `scene.extraItemFns` (`js/scene.js:100`). The item's mesh is a proxy: the renderer only calls `it.mesh.draw()` (`js/renderer.js:234`), and at that moment `curCam` is the current camera (set before the
  shadow passes, `js/renderer.js:249`). The item's bbox is the union of the aircraft it draws. On its first draw of a frame the proxy culls, picks levels, sorts and uploads one instance buffer; each pass then draws
  `(level, mover group, offset, count)` ranges with `drawElementsInstanced`.
- **One place decides the level [C13].** `items(camPos)` runs before the renderer sets the new camera (`js/scene.js:97`), the proxy's first draw after it: if each picked for itself, a camera cut would show one frame with blended glass over a level that has none, or with none at all. `items()` picks from
  `camPos` and the lens of the frame being drawn (handed to `scene.frame`), stores the pick on the aircraft, and the batch only culls and uploads. The union box of a type can span the near / far split (2.5-8 km), so the proxy is called in both passes (`js/renderer.js:293`, `:309`): it must drop instances
  outside the pass's own depth range or every aircraft is drawn twice.
- **Instance data**, 8 vec4 at locations 4-11 (4 are used by the mesh, `wtP:js/aircraft/detailed.js:131`; WebGL2 guarantees 16): three rows of the model matrix, three of the previous one
  (the existing instanced path has none, `js/shaders/objects.js:18-19`, and moving aircraft need motion vectors), `(alpha, level fade, ground height, livery code)`, `(gear-door ambient, selected, seed, 0)`.
- **Program** `acinst` = the `acobj` sources with `#define AC_INST` and `AC_LIVERY`: one shading code for the hero and the fleet. The chunk's `uniform float uGroundRef` (`wtP:js/aircraft/detailed.js:63`) becomes a
  flat varying under `AC_INST`. So does `uDeckPlane` (a world plane computed per aircraft, `wtP:js/aircraft/detailed.js:598-600`): under `AC_INST` the shader compares the rest position with the type's `deck.xAft` instead **[C13]**; `polyOffset` stays an item field.
- **Glass**: L0 and L1 only, one back-face and one front-face item per aircraft (as `wtP:js/aircraft/detailed.js:625-638`), each a range of one instance, so the renderer's sort by
  distance stays right between types. L2 and L3 have none.
- `PRI` in `js/scene.js:74` does not list the aircraft programs, so they are drawn after the ground; add `acobj: 0, acinst: 0`, and move the sort (`:99`) below `extraItemFns` (`:100`).

| Worst case: 60 aircraft, 40 of one type, camera at ramp level among them [inf] | Aircraft | Triangles |
|---|---|---|
| L0 / L1 / L2 / L3 in the main pass | 3 / 8 / 20 / 29 | 600,000 + 480,000 + 160,000 + 35,000 = 1.28 M |
| first shadow cascade, S0 | 6 | 0.08 M |
| other two cascades, L3 | 60 | 0.14 M |
| **Sum** | | **1.5 M** (the PC-12 alone, near: 2.12 M, `wtP:docs/phase3_models.md:2087`) |
| Draw calls: about 45 per type instead of per aircraft | | 200-450 for 10 types; one by one about 2,700 |

**A type of the class jet is counted 20 times, not 60 (2026-12-23, OD15):** 1 / 3 / 7 / 9 aircraft at L0 / L1 / L2 / L3, 2 in the first shadow cascade, 20 in the other two. A jet needs about three times the ground of a single (E55P 15.6 x 15.9 m,
C172 8.3 x 11.0 m), so a third as many fit into the picture and a third as many stand close. A jet at all its limits comes to 0.87 M triangles on that ramp, a single at its limits to 1.50 M. The row of `test_fleet.mjs` keeps its limit of 1.6 M for both.

"40 of one type" is the stand-ins' design case (`js/aircraft/placeholder.js:202`). Nothing limits the count: if someone parks a hundred, all are drawn at full quality (OD1).

**File format.** `HWD_mesh_pack` stays (`wtP:js/aircraft/glb.js:59-68`). Two additions: `lod` 4 = L2 and 5 = L3 next to 0 near, 1 far, 2 shadow (3 is the line level the renderer update has added since) (the loader keeps three lists today and would fail on a fourth,
`:269`, `:278`), and a `lamps` block. Step 0.1 mm and 13-bit normals are read from the file already (`:108-109`), so they need no code. Merged movers of L2 / L3 need none either: positions
are in scene coordinates at rest (`:68`), so the packer hangs those primitives on a part `lod_body`.

**Lamp tables.** `lampTables(model, { flaps: false, transit: false })` (`wtP:js/aircraft/glb.js:589`) run in the packer: one 128 x 64 table per lamp. The atlas takes 256 layers on every device and both present types
use 82 (`js/scene.js:25-27`); 9 types x about 9 lamps fit. `loadModel` skips the computation (`wtP:js/aircraft/models.js:178`) when the file brings its tables. PC-12 and SF50 get theirs the same way.

### 4.5 Download

| Part of the published page | As files | As base64 |
|---|---|---|
| Base: code 1.67 MB, NAIP ground 7.75 MB, airport + taxi graph 1.20 MB, replay pack and rest 0.32 MB (measured here) | 10.9 MB | 10.9 MB (already text / images) |
| PC-12: 11.1 MB now -> target | 7.5 MB | 10.0 MB |
| SF50: 5.2 MB now -> target | 4.0 MB | 5.3 MB |
| 9 fleet types (7 at 2.0, E55P 2.8, GLF4 3.0) | 19.8 MB | 26.4 MB |
| **Sum** | **42.2 MB** | **52.7 MB** |

- Limits **[C1]** (the publishing tool's own text): "32MB for the page and each file; one publish sends at most 255 files and 64MB, while a version may hold up to 511 files and 256MB in all, so a larger set goes up over several publishes to the same `url`". The 64 MB therefore bound one call, not the page: publish the base
  first, the models in a second call. The largest single file is the PC-12 at 10 MB (14.8 MB as it is). **Working target** for all models together: 36 MB as files (48 MB base64, page 58.9 MB), a choice for the download, which leaves room for two types of a second wave; the owner may raise it. No type is dropped or coarsened (OD1) for this number.
- **Binary model files do not load on a public link**: the publishing tool's own description says that `.glb` and other binary files "don't load on a public link or for viewers
  outside the organization". So the artifact build writes each model as a script module, `export default '<base64>'`, and `loadModel` gets a `fetchFn` that decodes it (the option exists, `wtP:js/aircraft/models.js:167`). The repository and
  the relay keep the plain `.glb`. Plan with the base64 column.
- Only types present in the pack are loaded; the stand-in is shown until then and is swapped with a 0.5 s screen-door fade.

**What should shrink.** Without changes to the two existing files the page would be at 59.0 MB as base64 with the first wave. That can be published (two calls), so package S is an improvement, not a condition for shipping **[C1]**.

1. **PC-12** (`wtP:tools/models/pc12/import_pc12.mjs`): the near level is the source's full tessellation. Simplify it within 0.2 mm with `relight` (0.04 pixel at the closest app view), quantise at 0.1 mm / 13 bits. From
   the samples above: near 7.09 -> about 3.5 MB, far + shadow 4.07 -> about 3.6 MB, tables 0.2 MB: 7.3 MB [inf].
2. **SF50** (`wtP:tools/models/sf50/pack_sf50.mjs`, "near: the builder's surfaces at full tessellation"): the same two steps: near 3.52 -> about 2 MB, rest 1.66 -> about 1.5 MB, tables 0.1 MB: 3.6 MB [inf].

This is not a "lite" mode: one file for everyone, error below a twentieth of a pixel. Both are accepted only if stills at the existing cameras differ by no more than the PC-12's own level check did (section 5.4).

## 5. Checks

`node tools/models/fleet/test_fleet.mjs [type]`, separate from `tools/models/test_models.mjs`, which loops over `MODELS` and carries PC-12 and SF50 expectations throughout.

### 5.1 Dimensions and frame

| Check | Limit |
|---|---|
| length, span, height, track, wheelbase, propeller or rotor diameter, tyre sizes against `facts.json` | the tolerance in the fact; default 0.5 % or 10 mm for obs values, 2 % for inf |
| length and span against FAA ACD (fixed wing) | 2 %, as `test_models.mjs` (header item 2); a conflict between ACD and the manufacturer is recorded in `FACTS.md` and listed here |
| **height [C3]**: against the **parked** height of the facts file, in the parked attitude (172S 2.357, 182T 2.544, 152 2.40 (2.24 before: the side view it came from is squeezed by 6 % in height, `types/c152/FACTS.md` section 8), SR22 2.71, Archer III 2.225, E55P 5.10, G-IV 7.445 m) | 1 % for obs, 3 % for inf. Not against ACD: its Cessna heights (2.713, 2.835, 2.591 m) are maxima with the nose strut compressed; a 2 % test would force models 0.3 m too tall |
| wing area from the planform, where the type certificate prints it | 1 % |
| control travels and flap settings against the certificate, sign measured from the trailing edge | 0.05 deg |
| `fleet_index.js` frame = the packed file | 5 mm |
| every obs value cites a row; every row is used | none missing |

### 5.2 Ground and clearances

- All tyres touch z = 0 within 1 mm; nothing else below 0; left and right contacts symmetric within 10 mm. Skids: the shoes touch along at least 60 % of their length.
- Propeller and tail-rotor ground clearance, main-rotor tip height, tail skid height: against the fact where printed, else reported and > 0.
- Gear swept from down to up: no vertex through the skin except the listed wells; stowed wheels under the upper skin (as `test_models.mjs`, header item 6). Flaps at each setting do not cut the
  fuselage or the aileron. Main rotor at droop clears the tail boom by at least the fact, else 0.15 m [inf].
- Interior inside the skin (the idea of `pc12/test/fit_check.py`).

### 5.3 Closed silhouettes

For each level: 26 directions, parallel rays on a 5 mm grid (L3: 20 mm). The first surface a ray meets must be a front face; back faces are allowed only through listed openings (wells, ducts, cabin through glass). Limit 0.01 % of
the hits and no cluster over 2 x 2 rays. Open edges left after welding must lie within 1 mm of another surface or be invisible from outside (`bakeAmbient` reports hidden vertices, `wtP:tools/models/pc12/glbpack.mjs:198-202`).
Silhouette of L1, L2, L3 against L0 in 12 directions: area within 0.3 / 0.8 / 2 %, largest gap within 2 x the level's error (L3: 80 mm; parts tagged `detail` excepted). **[C12]** In every drawn pose, not only at rest: gear up, gear half way, full flap, parked elevator droop, full rudder, spoilers open, rotor stopped.

### 5.4 Pictures

- **Side by side** (`pack/sheet.mjs`, cameras of `dev/model.js:117-128`, already scaled by length, `:159`): the new type, the PC-12 and the SF50 in the same light: sheet 1 front 3/4, rear 3/4, side, front; sheet 2 nose, gear, tail, chase (the layout of
  `out/fleet/ref/sf50_new/sheet_2_close.jpg`). A reviewer who did not build the type answers for each row: glazing flush with frames? panel lines? tyres, wheels, brakes real? cabin behind the glass? edges and highlights clean? Any "worse than the neighbours" is a fail.
- **All three layouts, all palettes** of the class on one contact sheet per type.
- **Level switch**: lossless stills of both levels at 0.77 x each switch distance (1.3 times closer). At most 500 of 2,073,600 pixels may differ by more than 24 levels, the PC-12's own result at its switch (504 and 410, `wtP:docs/phase3_models.md:2093`).
  A 6 s dolly through each band: the aircraft's mean brightness changes between two frames by no more than twice the median change before and after. Also: a camera cut across each switch (no frame without glass), a helicopter from hover to stop and back, and seams from the tower at 4 deg, 90 to 390 m.
- **Ramp still**: 20 aircraft of the type with a random salt; no two neighbours identical, no visible repetition.
- Stills use the dev viewer only: no app screenshot, so no HUD clock and no track.

### 5.5 Budget, provenance, privacy

File, triangles per level, movers and materials within section 4.3; synthetic ramp of 60 aircraft (jets: 20) within 1.6 M triangles and 450 draw calls (counted in Node with the stub context the present tests use). SHA-256 of every
file in `SOURCES.json`, builder source hashes as `build_sf50.py:48-74`, second build gives the same bytes. `pickLivery`: distribution within 2 % of the weights over 100,000 keys; different salt, different result; a key change never keeps the
livery object; a masked key never uses the stored salt; an excluded pair never appears; no text field, title or part name matches a registration pattern; `python3 -I -B tools/check_airport.py` passes.

## 6. Changes to shared files

All by one agent (package R), after `wtP` is merged. Nothing else in `js/` is touched by builders.

| File | Change |
|---|---|
| `js/aircraft/fleet.js`, `liveries.js` (new) | section 4.4, 3.5 |
| `js/aircraft/fleet_index.js` (generated) | type -> file, frame, `originGl`, power, class, layouts, aliases |
| `js/aircraft/glb.js` | five level lists (`:269`, `:336-356`), `lamps` block, `originGl` for skid types |
| `js/aircraft/kinematics.js` | kinds `rotor`, `blade_flap`, `spoiler`; state `tailAng`, `rotorK`, `spoiler` |
| `js/aircraft/detailed.js` | `#ifdef AC_INST` / `AC_LIVERY` blocks in `AC_VS`, `ACOBJ_FS`, `GLASS_FS`, the shadow program and the `acbrdf` chunk; rotor branch of `DISC_FS`. The PC-12 / SF50 path must give identical pixels before and after |
| `js/aircraft/models.js` | `hasModel`, `createAircraft`, `withModelFrame` also look in the fleet index; tables from the file; `MODEL_LOAD_OPTS` passes `originGl` and the common `look` table; `AC_MAT` / `AC_PART_MAT` give the ids of section 3.4 **[C4]** |
| `js/live/traffic.js` **[C14]** | `:819` and `:4667` (main tree; `wtP` `:783`, `:4496`) call `gaDims`, not `modelDims`: the motion engine and `js/live/ground.js` would go on with the class-rule gear while the drawing uses the model's. Main gear behind the nose, class rule against facts: GLF4 15.61 / 13.97 m, E55P 9.07 / 8.06, C510 6.81 / 5.98, R44 2.85 / 2.04, B06 3.04 / 2.38, EC45 3.71 / 3.05, C172 3.15 / 2.69. A nose would stand up to 1.6 m from where the engine keeps it clear. Two calls change, then the strict harness runs before and after (`tools/traffic/replay_engine.mjs <w> --strict`); the round 7 owner of the file does it |
| `js/aircraft/ga_dims.js` | helicopter figures "recalled, not verified" (`:62-69`) replaced by the facts of R44 and B06 |
| `js/live/aircraft.js` | power per type from the index instead of the default `{ idle: 100, run: 150 }` (`:113`); helicopters set rotor speed from the index instead of 40 (`:111`), with the spool of section 2.4, and also `groundRef` (set for fixed wing only today); card text (`:182`) |
| `js/renderer.js` | `this.pass = { kind, cascade }` set before each `drawItems` call (`:271`, `:293`, `:303`, `:309`, `:315`) so the batch knows which level the pass wants |
| `js/scene.js` | `PRI` entries, sort after the extra items |
| `js/live/about.js`, `dev/model.js` | placeholder sentence; `model=<fleet type>`, `livery=`, `level=` parameters |

## 7. Work packages

One owner each; a package writes only its own files. Wishes go to `out/fleet/design/requests/<package>.md` and are answered by the owner of the file. The API of sections 1.3, 2.2 and 3.4 is frozen when A1 lands; later
changes are additions.

| Package | Owned files | Needs | Done when |
|---|---|---|---|
| **A1** Library core | `tools/models/fleet/{build.py, lib/{kernel,surf,params,body,glazing,wing,tail,assemble,verify,raster,livery,coarse}.py, types/_demo/}` | this document | `_demo` builds; stubs of every function of 1.3 exist with their signatures from the first commit, so A2 and the types can import them |
| **A2** Library kits | `lib/{prop,gear,nacelle,rotor,skids,interior,details}.py` | A1's stubs | each kit has a one-call example in `_demo` and a check picture |
| **B** Packer and tests | `tools/models/fleet/{pack/**, test_fleet.mjs}`, additions to `tools/models/pc12/glbpack.mjs` (the `lamps` block; it already writes any `lod`, step and normal bits) **[C15]** | `wtP:tools/models/pc12/glbpack.mjs`; `wtP:tools/models/sf50/pack_sf50.mjs` is the template (hidden triangles, air tyres, window light) | `_demo` packed, unpacked and tested; the closed-silhouette test catches a hole cut on purpose |
| **R** Renderer | the files of section 6 except `js/live/traffic.js`, the palette tables in `liveries.js` (L) and the generated index (its first version, with `_demo` only, comes from B's `registry.mjs`) **[C15]** | `wtP` merged **and round 7 landed** (it is changing `js/live/*` in the main tree now) | `_demo` drawn 60 times in the dev viewer; PC-12 and SF50 pixels unchanged; rotor and livery seen on `_demo` |
| **L** Livery design | `js/aircraft/livery_tables.js` (palettes, weights, exclusions as data; `liveries.js` of R imports it, so no file has two owners **[C15]**); `out/fleet/design/liveries/` sheets | A1 `livery.py` | 16 palettes on a neutral shape in sun and shade, reviewed |
| **S** Shrink | `tools/models/pc12/import_pc12.mjs`, `tools/models/sf50/pack_sf50.mjs`, `js/aircraft/models/{pc12,sf50}.*`, their entries in `js/aircraft/models/SOURCES.json` and the figures `tools/models/test_models.mjs` expects of them **[C15]** | B, `wtP` merged, and the videos rendered | sizes of 4.5, stills as 5.4 |
| **T1** C172, then C182, C152 | `types/{c172,c182,c152}/`, `js/aircraft/models/fleet/{c172,c182,c152}*` | A1, A2 (gear, prop, details), facts | section 5 passes for each |
| **T2** SR22, P28A | `types/{sr22,p28a}/`, their model files | same | same |
| **T3** E55P, GLF4 | `types/{e55p,glf4}/`, their model files | A2 nacelle, gear | same |
| **T4** R44, B06 | `types/{r44,b06}/`, their model files | A2 rotor, skids; R for the moving pictures | same |
| **Q** Review | none (reads all) | each T | the sheets of 5.4 answered row by row |
| **I** Integration | generated `fleet_index.js`, `models/fleet/SOURCES.json` (type agents never commit either: they build into `out/`, I runs the generator **[C15]**), `docs/phase3_fleet.md`, artifact module writer | T*, R, S | all types in one page, size table filled with real numbers |

Order: A1 stubs first (short), then A1, A2, B, R, L in parallel. Type agents start with `params.py`, `FACTS.md` and `layouts.py` at once, geometry as soon as A1's `Body` and `Wing` are in. S after the two videos, whose look
must not move under them. T1 begins with the C172 alone as the pilot: it runs the whole chain, including Q, before T2-T4 finish, so mistakes in the shared code are found once. In T1 the C182 and C152 share functions through
`types/c172/build_type.py` imports, not through new library files. Second wave, after the size table is real: M20P, C510, EC45, BE20 or C72R, whichever the owner prefers.

Working rules: builds and packs run `nice`, one at a time per agent (4 CPUs); `--fast` (kernel quality 1 through `PC12_RES`, `tools/models/kernel/cad/res.py:39`, no ambient bake) for iterations. Every
type has a real picture check before its numbers are reported.

## 8. Facts used here to size the library

Only what changes the architecture; the types' own facts files are the authority. Documents are the text copies in `out/fleet/ref/dl/`, opened for this design.

| Fact | Value as printed | Source | |
|---|---|---|---|
| R44 rotors | "Main rotor: 2-blade, free to teeter and cone, rigid in-plane"; "Tail rotor: 2-blade, free to teeter, rigid in-plane"; "Aluminium skids"; main 10.06 m, tail 1.47 m | EASA TCDS IM.R.121 issue 08, p. 5 | obs |
| R44 main-rotor speed, power on | **R44 II: 404 (101 %) to 408 (102 %) rpm** (p. 13). 396 to 408 is the first section, the older R44; the facts file models the R44 II **[C16]** | same, "Rotor Speed Limitations" | obs |
| Bell 206 (first model section) | "2-blade main/tail rotor, single turbine engine helicopter"; main 10.16 m, tail 1.65 m; "100% Nr (394 rpm)" | EASA TCDS IM.R.512 issue 4, pp. 5-6 | obs |
| 172S | "Propeller Type: Fixed pitch", 76 in; "externally braced wings"; "single slot type flaps"; ailerons with "'V' type corrugated aluminum skin"; "tubular spring steel main landing gear struts"; semimonocoque of "formed sheet metal bulkhead, stringer, and skin" | Cessna Model 172S information manual (`c172/poh_172s_befa/t.txt:99, 302, 6921-6940, 7242`) | obs |
| 182T | "3-Bladed, Constant Speed", 79 in | Cessna 182T Nav III POH 182TPHBUS-03 (`c182/poh_182t_gfc700/t.txt:164`) | obs |
| 152 | "Propeller Type: Fixed pitch." | Cessna 152 information manual (`c150/poh_152_tm/t.txt:319`) | obs |
| SR22T | 78 in 3-blade propeller; "free castering nose wheel" | Cirrus AFM P/N 44767-001 (`sr22/afm_g7/g7.txt:484, 6309`) | obs |
| PA-28 | **PA-28-181 Archer III (the drawn model): stabilator up 14 / down 2 deg**, tab up 3 / down 12 (block XV-B, `:1321-1322`). The 18 deg first quoted here belong to the PA-28-160 of 1960 (`:92-93`) **[C16]** | FAA TCDS 2A13, `pa28/tcds/2A13_touring.txt` | obs |
| Phenom 300 | "Low wing jet with a T-tail configuration, powered by two high bypass turbofan engines mounted on aft fuselage pylons"; single wheels; 15.64 x 15.91 x 5.10 m | EASA TCDS IM.A.158 issue 11 | obs |
| G-IV | "two aft mounted turbofan engines, low swept wings with winglets, and a T-tail" | EASA TCDS IM.A.070 issue 9.0 | obs |
| G-IV wheels | "Each MLG incorporates twin 18 inch rims and 34x9.25 tyres"; nose "twin 10 inch rims and 21-7.25 tyres" | same, section 5 (GIV), chapter 20 | obs |

Not checked and therefore not used: everything else one knows about these aircraft. Where the text above names a feature without a source it is a library option, not a claim about a type.

## 9. Method notes

- Triangle and byte figures of section 4.2: one-off Node scripts run at low priority on `wtS:js/aircraft/models/sf50.glb`, `out/fleet/pc12new/pc12/out/pc12.glb` and `wtP:js/aircraft/models/pc12.glb`, using `readParts`, `weld`, `simplify`, `split`, `writePacked` of
  `wtP:tools/models/pc12/glbpack.mjs` and meshoptimizer 0.22.0 as the PC-12 import does. Normal weights 0.01-0.05. They lack the ambient bytes (a constant there); 0.5 B per triangle was added in section 4.3. Bytes per level of the two packed files: the byte planes of each level deflated on their own.
- "One material" column: the paint and seam primitives merged, vertices with equal position and nearly equal normal joined, then the same simplifier.
- Pixel sizes and cascade texel: computed from the formulas at the cited lines. The worst-case frame is a count, not a frame time; no GPU was measured, as for the PC-12 (`wtP:docs/phase3_models.md:2180`).

## 10. Open questions

1. Is the page shared publicly or only inside the organisation? Decides binary files or base64 (section 4.5). The design assumes public.
2. PC-12: may its near level be simplified within 0.2 mm for the committed file, or only for the published page? The design assumes one file for both (OD1).
3. Is a light aircraft without any registration mark acceptable to the owner's eye? D1 and the livery rule exclude real ones; an obviously fictional pattern would need his word.
4. Model years: which 172, 182 and PA-28 to draw (the designator covers decades)? The facts files now propose 172S, 182T, 152 (150M by parameter), PA-28-181 Archer III, SR22 G5 on, G-IV-SP, R44 II, 206B-3, EC145 C-2; to be stated on the card.
5. C72R (four airframes in PLAN section 3) needs a retractable variant of the C172: second wave, or alias with a visible note?
6. Should the SF50 and PC-12 in the app also vary in colour? Possible with material rows; the SF50 has the palettes, the PC-12 would need them.
7. **Measured (package B, 2026-12-22), no longer open.** On the smoke test `_demo` (a strut-braced single with the whole library on it: flaps, spoilers, a folding nose leg in a bay, corrugated tail; 249,558 triangles built, 21 movers): L0 167,500
   triangles within 0.25 mm at 4.65 B, L1 63,600 within 1 mm at 8.7 B, S0 13,600 at 4.5 B, L2 9,600 within 8 mm at 19.6 B, L3 1,100 at 8.3 B; nine lamp tables 49 kB; the file 1.67 MB. With the limits of a single the same shape gives L1 52,700, still
   within 1 mm, and L2 7,800, outline still inside its limits (run without baked light). The SF50's own surfaces with paint borders and seam cuts closed, through the same packer (776,646 triangles built): L0 280,200 at 5.0 B, L1 73,100 within 1.5 mm at 11.7 B, where its shipped far level has 123,000. So
   the claim holds for jets: without paint borders a model at the density of the bar fits L1's 80,000. Its L0 is 200 triangles over 280,000 with the shading weighted as low as the packer goes, so that limit is exactly the bar, without reserve; its L2 (23,200) and S0 (36,300)
   do not fit: small parts must carry `detail`, and the builder brings the far shape. A type at all its limits makes about 1.75 MB (single) or 2.7 MB (jet, bytes as the SF50's), inside the file limits of 4.3 [computed]. Draw ranges, not asked
   then: 24 a type in L0 and in L1, 18 in L2 and S0, 4 in L3, so 96 when 60 aircraft of one type show every level and 672 for ten types; the 450 of 5.5 need movers merged in L1.

## 11. Check of 2026-12-22 (what was wrong, and where it is corrected)

| # | Weight | Finding | Section |
|---|---|---|---|
| C12 | critical | L2 and L3 merged every part but a few into one body at rest: the nose wheel (`nose_steer` under `gear_nose`) and the gear struts would hang in the air in flight; elevator droop, rudder and spoilers would snap at the switch; the silhouette test looked at the rest pose only | 4.1, 5.3 |
| C3 | major | the height test against FAA ACD (2 %) would reject correct Cessnas (parked 2.357 against 2.713 m) or make builders raise them 0.36 m; the example file used the same figure | 1.5, 5.1 |
| C14 | major | the motion engine does not use the model's gear layout (`gaDims` at two places in `traffic.js`); up to 1.64 m between the body it keeps clear and the one drawn; the file was in nobody's package | 6 |
| C7 | major | rotor speed jumps between 40 and 0 in one frame and the blade shadow was cut hard at 8 rad/s: a pop at every helicopter landing | 2.4, 6 |
| C10 | major | a paint salt per browser session would repaint the background aircraft at every resume of a video render | 3.5 |
| C9 | major | a stored salt plus a long-lived relay key gives a flagged aircraft a lasting paint, i.e. a recognition mark | 3.5 |
| C2 | major | seams 0.6 mm above the skin are below the depth buffer's step from 45 m (orbit) and 90 m (tower): crawling lines in zoomed tower views | 1.4 |
| C15 | major | `liveries.js` had two owners; `fleet_index.js`, `glbpack.mjs`, `SOURCES.json`, `test_models.mjs` had none or came too late; R would collide with round 7 in `js/live/` | 7 |
| C1 | major | 64 MB is the limit of one publish, not of the page (256 MB per version): "what must shrink" was no must | 0, 4.5 |
| C4 | major | `door_*` is a fixed list, not a pattern; one id for all side paint would light wheel wells and fairings as a cabin; the material rules were missing from the list of changes | 2.1, 3.4, 6 |
| C13 | minor | glass and body chose their level at different moments; a type's box in both depth ranges is drawn twice; the flight-deck plane is per aircraft | 4.4 |
| C11 | minor | followed jets are drawn at L1, not L0 | 4.1 |
| C16 | minor | R44 rotor speed and PA-28 stabilator travel came from the wrong model's block | 8 |
| C6 | minor | the sense of `rotor` was not defined; the port tail rotors need their axis to starboard | 2.3 |
| C8 | minor | no way to keep a rejected palette off one type | 3.3 |
| C5 | minor | the E55P's ventral rudder and the G-IV's moving stabiliser had no rule | 2.2 |

**Redone and right:** pixel sizes and switch distances of 4.1 (all twelve), cascade texels (29 / 186 / 1,160 mm), triangle and byte sums of 4.3 (283,200 / 389,400 / 276,600; 2.02 / 2.75 / 1.99 MB), the 1.5 M worst case, 31.3 / 41.7 / 52.7 / 59.0 MB, the base of 10.9 MB from the files, the PC-12's level figures
(1,787,215 / 360,270 / 134,126 triangles; 7.03 / 3.14 / 0.92 MB) from the file itself, the livery counts 45 / 39 / 48, the ACD values, every code statement not listed above.
**Not repeated:** the simplifier runs of 4.2 (first two tables; they need minutes of CPU, which this phase does not allow), so the 5.8 B per triangle of L0 and the 60,000 triangles of L1 were estimates then; measured since (section 10, item 7).
