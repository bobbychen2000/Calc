# Phase 3 (M1): Cirrus SF50 Vision Jet — own parametric model

**Current build: sections 10 to 13 (OD5 round, 2026-12-22)**, `sf50.glb` sha256 985f36f6… (6,273,752 B). Section 10 is the shape, section 11 the second build step
(levels of detail, baked light) and the merge with the PC-12's renderer, sections 12 and 13 the reviews after it: where they name a part, they are the current description. Sections 3-9 describe the model up to fix round 3 (build 49242e41…, SUPERSEDED):
frame, dimensions, pivots, travels and provenance rules still hold; where section 10 names a part (paint, glazing outline, wing tip, root fairings, nacelle,
tail tips, gear, kernel), section 10 is the current description.

Owner decision OD3 asks for a follow-cam video of a real SF50 take-off from 28L, so the SF50 must hold up at chase-camera
range: gear down and retracting, fan, control surfaces, flaps, lights, glazing. This is an own model, built in Python with
the `pc12/` loft kernel (vendored in `tools/models/kernel/` since section 10), from published dimensions and the manufacturer's flight-manual drawings. No third-party geometry,
texture, photo or drawing is in the repository.

| file | what |
|---|---|
| `tools/models/sf50/build_sf50.py` | build entry point → `out/sf50_src/sf50.glb` + `sf50_meta.json` (plain glTF) |
| `tools/models/sf50/pack_sf50.mjs` | second step → `js/aircraft/models/sf50.glb` + `sf50_meta.json`, the files the app loads (section 11) |
| `tools/models/sf50/sf50_geom.py` | every parameter, control line and section law, each tagged `[obs: …]` / `[inf: …]` |
| `tools/models/sf50/sf50_{fuselage,wing,tail,nacelle,gear,interior}.py` | component builders |
| `tools/models/sf50/sf50_surf.py`, `sf50_livery.py` | parametric surfaces (refine / cut / paint in parameter space, fillets); liveries (section 10) |
| `tools/models/sf50/sf50_kernel.py`, `sf50_assemble.py` | kernel import, airfoils, SDFs, materials; glTF writer |
| `tools/models/kernel/` | vendored copies of the newest pc12 kernel modules (README: branch, commit) |
| `tools/models/sf50/raster.py`, `render_checks.py` | numpy z-buffer rasteriser and the check renders below |
| `tools/models/sf50/SF50_FACTS.md` | **the fact table**: every value with its source URL, quoted words and obs/inf |

```bash
cd hwd3d
python3 -B tools/models/sf50/build_sf50.py        # ~40 s: 45 parts, 1,044,050 triangles, 18.8 MB of plain glTF in out/sf50_src, prints the checks
#   --livery=<layout>:<palette>                    (sf50_livery.py; default crest:copper)
node tools/models/sf50/pack_sf50.mjs              # ~10 min: js/aircraft/models/sf50.glb + sf50_meta.json + the SF50 entries of SOURCES.json
#   (needs meshoptimizer 0.22.0 in out/npm: tools/models/pc12/import_pc12.mjs header; --out=<file.glb>: trial, nothing else written)
python3 -B tools/models/sf50/render_checks.py     # ~7.5 min (CPU): docs/phase3/sf50_*.png + their captions in docs/phase3/SOURCES.json
node tools/models/test_models.mjs                 # M2's loader / kinematics / provenance test (fails on a stale SOURCES or caption)
```
Always run Python with `-B`: the builder imports `pc12/cad` and `pc12/model/{lifting,airfoil,parts}.py` and must not write
`__pycache__` into `pc12/` (`git status --porcelain pc12 sfo3d` stays empty; checked after every build).

## 1. Sources (details and quotes in SF50_FACTS.md)

- **FAA TCDS A00018CH Rev. 7** (found on FAA DRS by searching the number, read in DRS's public web viewer; it gives no
  dimensions; **obs** since fix round 3, decision (a) below): engine, weights,
  datum ("89 inches in front of the flat surface of forward cabin bulkhead"), **control-surface travels**
  (aileron UP 15 / DOWN 11.5, LH aileron trim ±10, ruddervator pitch UP 20 / DOWN 15, yaw ±9, trim UP 7 / DOWN 18,
  yaw SAS ±15, flaps 15° (50 %) / 39° (100 %)).
- **EASA TCDS EASA.IM.A.615 Issue 6**: configuration sentence and dimensions (length 9.36 m, span 11.67 m (38.3 ft),
  height "3.23 m (10.9 ft)", wing area 18.18 m²).
- **FAA TCDS E3GL Rev. 26**: FJ33-5A envelope (42.7 in long, 25.1 in high, 18.4 in forward flange). Fix round 2: length,
  height, dry weight and the 1,846 lbf rating are also in **EASA TCDS IM.E.016 Issue 13** (easa.europa.eu, HTTP 200).
- **FAA Aircraft Characteristics Database** (already in `data/ga_types.json`): 38.7 / 30.7 / 10.9 ft.
- **Cirrus AFM P/N 31452-001** (third-party hosted copy; reference only): Fig 1-1 three-view with dimensions (11.1 ft,
  18.3 ft, 14.7 ft, 11.2 ft track), Fig 1-2 interior dimensions with FS ticks, tyres, walk-around list, light counts.
- Cirrus product page, AOPA Pilot (July 2017) flight report, FAA FSB report, Wikipedia (secondary), Lednicer's airfoil guide.
- **Refused**: Wikimedia Commons API (HTTP 429). FAA DRS's data-pull API needs a key (403); the two TCDS PDFs and the
  FSB report were then opened through the public DRS web viewer in headless Chromium (no login, no key, no bot check).
  **Decided in fix round 3 (decision (a), orchestrator decision 2026-11-13 under the owner's delegation; the owner may
  overrule):** the DRS public web viewer is the FAA's intended public interface for type certificate data sheets, so the
  values read there (every control-surface travel and flap deflection, datum, weights, fuel, the FJ33-5A flange
  diameters) are **obs** with the TCDS citation in SF50_FACTS and in the test labels (fix round 2 had marked them
  "inf (DRS)"). Fix round 2 had also found the FSB item word for word in the FSB Rev 4 *draft* on faa.gov
  (https://www.faa.gov/aircraft/draft_docs/fsb/FSBR_SF50_Rev_4_Draft.pdf, HTTP 200) and the FJ33-5A length / height /
  weight / rating in EASA IM.E.016. No DRS access was made in fix rounds 1-3.
- Fix round 1: Cirrus product-page photographs (fetched by the review, scratch only, never committed) were used
  qualitatively for the wing-tip and nacelle shapes (SF50_FACTS S11).

Conflicts kept visible: span 38.7 ft (three sources, used) vs 38.3 ft (EASA); EASA's "3.23 m (10.9 ft)" read as a
transposition of 3.32 m; the AFM side view draws the cabin crown higher than the AFM interior figure and front view
(the model follows the latter two).

**Digitised drawing data (decision (b), fix round 3):** every reading of the AFM figures (outlines, stations, per-butt-line
water lines, angles, raster scales and registrations) is local reference data in the gitignored
`refs/cache/local/models/afm_sf50_meas.json` (with a `src` note); committed files keep only the fitted model parameters with
a one-line basis (as `pc12/` does), and the drawing-vs-model checks of `tools/models/test_models.mjs` print SKIP in a
clean clone. Dimension labels printed on the figures (e.g. "11.1 ft (3.4 m)") are published values and stay quoted.

## 2. Frame and origin

Model axes as `pc12/`: **x = FS, metres aft of the TCDS datum** (the nose tip is at FS 0.900 [inf]), y = butt line
(+ starboard), z = height above ground, aircraft static on its gear. glTF axes (pc12 `to_gl`): **X = starboard,
Y = up, Z = aft**. **glTF origin = FS 0 (TCDS datum), butt line 0, ground plane.** The main-gear ground contact is at
glTF (0, 0, 5.353) ± 1.707 in X; `js/aircraft/glb.js` measures it from the tyres (M2's test: origin_gl [0, 0, 5.353],
track 3.414, nose contact 3.305 ahead). Rest pose: gear down and locked, flaps up, surfaces neutral, doors closed; the
nose-gear doors are closed in the geometry and open through their pivot (`seq: 'down'`).

## 3. Method

1. **Digitising the reference drawings** (scratch only; readings local since fix round 3): AFM Fig 1-1 was rasterised; enclosed regions (windows,
   door, nacelle, V-tail, strakes, gear doors, wheels) were segmented and measured row by row, outlines read on gridded
   crops. Scales come from the drawing's own dimensions (the figures are not drawn to one scale; registrations local).
   Fig 1-2's FS ticks give the cabin OML outline, which anchors the station of every window and the nose (FS 0.900 m:
   three windows agree within 4 cm).
2. **Fuselage**: lofted like `pc12/model/fuselage.py` from four control lines (crown, keel, half-breadth, max-breadth
   water line) and a super-ellipse section law whose exponents flatten the belly over the wing box (the wing-root fairing,
   lowest at 0.60 m). Overlay of the lines on the AFM views: [scratch images, not committed]; the check renders below show
   the result. Openings are cut with signed-distance fields and `trim` (marching triangles): two wrap-around windshield
   panes with an 8 cm centre post (plan outline + sill line), squircle cabin windows (3 port incl. the door window, 3
   starboard incl. the egress window), the clam-shell cabin door (parallelogram, upper half up / lower half down), the
   baggage door, the nose-gear bay. Glass is recessed 5–6 mm behind black seals with inward reveals; the windshield has a
   dark frame band. Panel lines (radome joint, CAPS cover ahead of the windshield, door seams) are thin seam bands.
3. **Livery** (original, neutral, no logo): white, light-grey belly, slate-blue swoosh along the lower side rising to the
   tail with a cool-grey pin-stripe; de-ice boots dark grey; bare-metal heated inlet lip. **Registration panels**: blank
   1.25 × 0.30 m areas on both sides of the aft fuselage (separate parts `reg_panel_L/R`, material `reg_panel`,
   `info.reg_panel` = centre / normal / up / text direction) — the runtime may fill them only for aircraft not flagged
   LADD/PIA (D1); the videos are type-only.
4. **Wing**: planform solved from the TCDS area and the 38.7 ft span with the chord ratio (0.643, tip fairing / fuselage
   side) and LE sweep (5.65°) fitted to Fig 1-1 (model chords 1.838 / 1.181 m after the scaling to the area), root TE
   fillet reaching the 18.3 ft station; NACA 23015 → 23012 (the real section is unpublished; the 230xx family is
   documented on the Citation I and is exactly defined); dihedral 4.8°, washout 3° [inf]. Wing skin trimmed at
   the fuselage OML. Single-slotted flaps on a drop hinge (0/15/39°), ailerons with the left trim tab and the right servo
   tab, flap-hinge fairings, aileron fences, root vortex generators, pitot probes, static wicks. Main-gear wells: a disc
   for the stowed tyre plus the leg slot, closed by the leg door when retracted.
   **Wing root height (fix round 2)**: `Z_LE0` 0.735 → **0.835 m**, fitted to the AFM Fig 1-1 front view registered on
   the main-wheel bottoms and checked against its fuselage max-width line (readings and residuals in the local reference
   file; `tools/models/test_models.mjs` checks mid-line, upper-line slope and the wing top vs the fuselage max-width line
   when it is present). The remaining difference on the upper / lower lines is section thickness (the drawn outline is
   thicker than NACA 230xx [inf]). The belly fairing (keel 0.60 m, fitted to the AFM side view) is unchanged; the main-gear
   trunnion (WL 0.820 → 0.920), the leg-door top, the stowed-tyre well (BL 1.096 → 0.996) and the leg slot moved with the
   wing (`G.WING_DZ`), so the retracted gear is still flush (test).
   **Wing tip (fix round 1, height and shape revised in fix round 2)**: an upswept, aft-raked tip lofted from the tip rib
   (BL 5.50) with banked sections (`sf50_wing.py TIP`, `tip_extension`): the leading edge rounds aft over a ~0.3 m body,
   the outer part turns up 70° from the wing plane (bend radius 0.060 m) into a **short pointed fin whose top is 0.13 m
   above the tip chord plane, i.e. 0.058 m above the extrapolated upper-surface line**, fitted to the AFM Fig 1-1 front
   view (fix round 1 had a fin about twice as high, a broad plate with a 0.265 m square top, and its test cited the figure
   for a limit it does not show; the reading is local reference data since fix round 3) — with the top 0.16 m behind the
   rib trailing edge and a 0.05 m top chord (the leading edge rakes aft past the rib trailing edge, `le_top` 1.10), the slender raked spike of the Cirrus
   photos; the photos read taller than the drawing, but are perspective views: the height follows the orthographic
   drawing (conflict in SF50_FACTS). The body reach is solved so the outermost point is at the 38.7 ft span (model 11.793 m). Lamps
   are **flush**: a clear lens cut into the tip leading edge (inboard 60 % landing light, outboard 40 % red / green
   position light, reflectors 14 mm behind it, dark rim) and a clear strobe lens on the outboard face of the upturn.
   Evidence: AFM Fig 1-1 plan / front, Fig 8-1, Cirrus photos; every number is inferred.
5. **V-tail**: 38° dihedral, root 1.29 m / tip 0.70 m chord, NACA 0010 [inf], tip height 3.325 m. Ruddervators
   (66 % hinge, pivot kind `ruddervator` with `pitchRange [-20, 15]`, `side ±1`, `yawGain 9`) with pitch servo / trim
   tabs; boots; tip caps. **Ventral fins** canted 40° from vertical below the tail, each with a yaw-SAS surface at its aft
   end (kind `rudder`, ±15°).
6. **Nacelle**: cowl along a 4° nose-down centre line, model inlet highlight FS 5.865, exit FS 8.010 (fitted to Fig 1-1), short diverter under the
   inlet, D-to-round inlet duct to an 18-blade fan (0.41 m, kind `spin`), exhaust nozzle with a 12-lobe mixer and plug,
   aft pylon fairing, pylon NACA inlets and louver, metal exhaust tray on the tail cone. The FJ33-5A's 1.085 m length fits
   between the fan face and the exit (1.805 m). **Fix round 1** (`sf50_nacelle.py section_yz`, `FILLET`, `WAIST`): the
   upper half keeps the AFM side top line and plan half-width (the fitted value in `sf50_geom.py`; the reading is local
   reference data, decision (b)); the lower half is a flatter D at the inlet and
   blends aft into concave fillets that leave the cowl side vertically and meet the fuselage crown tangentially 0.13 m
   outboard (FS 6.4-7.3, tapering to 0.07 m at the exit); the inlet opening is a D with a flat bottom; an 8.5 % waist
   0.13 m behind the highlight leaves the polished lip ring ~2 cm proud (lip half-width 0.344 m at FS 5.92, waist 0.324 m
   at FS 6.03). Before: one super-ellipse tube lying on the spine with the inlet the size of the tube.
7. **Gear**: trailing-link mains (oleo, link inboard of the tyre, shock absorber, brake disc and caliper, leg-mounted
   door whose plane leans so it lies along the sloping lower skin when stowed) retract **inward 90°** about a fore-aft
   axis at the trunnion (WL 0.920 since fix round 2); the tyre stows flat in the wing. Castering nose gear (oleo, fork, torque links, drag brace,
   **landing light** on the strut) retracts **forward 100°** into the keel bay between two doors. Retracted-gear
   clearance is checked by M2's test: nothing protrudes more than 1 mm except inside the openings, and (fix round 3)
   no gear vertex stands above the upper skin. **Fix round 3 (S1)**: stowed, the inboard side of the main gear faces up,
   so the trailing link lies on top of the flat tyre; its end stood 3.5-4.5 mm above the wing upper skin at BL 1.02 (12
   vertices per side). The link now runs 0.092 m inboard of the wheel centre (was 0.100) with a 0.020 m tube (was 0.022)
   (`sf50_gear.py LINK_DY, LINK_R` [inf]): its top is 5.5 mm below the skin, 0.9 mm clear of the tyre sidewall.
8. **Cabin**: panel with two large displays and two touch controllers, glareshield, side yokes, 2 crew + 2 middle +
   3 aft seats at the AFM Fig 1-2 stations, lining, carpet, bulkheads — visible through the glazing.
9. **Lights**: named anchor nodes `light:<kind>` with `extras.light = kind`: navL / navR (behind the tip lenses), strobeL /
   strobeR (strobe lenses on the upturns), landL / landR (tip landing lights), taxi (the nose-gear lamp, which the AFM
   calls the nose landing light; moves with the gear), tail, strobeTail and iceLight. Since fix round 1 the runtime keeps
   every kind and draws strobeTail in phase with the tip strobes (3 anti-collision lights, AFM); iceLight is kept, not
   drawn. The SF50 has no rotating beacon (AFM: anti-collision = 3). Per-tip landing-light count and positions are [inf]
   (SF50_FACTS "Lights").

Smooth shading on the lofted skins (one continuous grid per surface); crisp edges at every trimmed opening, door, seam,
control-surface gap and rib (separate vertices, flat rims).

## 4. Checks (model vs source; `sf50_meta.json` → `checks`)

| check | source | model | Δ | source |
|---|---|---|---|---|
| overall length | 9.357 m | 9.357 | 0 mm | FAA ACD / AFM 30.7 ft |
| span (to the outermost tip point) | 11.796 m | 11.793 | −3 mm | FAA ACD / AFM / Cirrus 38.7 ft (EASA 11.67) |
| height | 3.322 m | 3.325 | +3 mm | FAA ACD / AFM / Cirrus 10.9 ft |
| wing reference area | 18.18 m² | 18.18 | 0 | EASA TCDS / AFM |
| main-gear track | 3.414 m | 3.414 | 0 | AFM 11.2 ft |
| wheelbase | 3.322 m | 3.305 | −17 mm | FAA ACD row 368 `Wheelbase_ft 10.9` (fix round 3; before: the model's own drawing-fitted value); the model's axles are fitted to the AFM side view [inf] |
| V-tail tip to tip | 4.481 m | 4.490 | +9 mm | AFM 14.7 ft |
| nose → wing root LE | 3.383 m | 3.383 | 0 | AFM 11.1 ft |
| nose → wing root TE (fillet) | 5.578 m | 5.585 | +7 mm | AFM 18.3 ft |
| fuselage max width (OML) vs cabin width | 1.549 m (61 in) | 1.696 | +147 mm = the walls [inf] | AFM Fig 1-2 table / Cirrus 5.1 ft (fix round 3; before: a reading of the Fig 1-2 outline, now local); the OML is fitted to that outline |
| main tyre OD | 0.457 m | 0.457 | 0 | AFM 18 × 5.5 |
| FJ33-5A length in the nacelle | 1.085 m | 1.805 available | ok | TCDS E3GL |

M2's `node tools/models/test_models.mjs` (run 2026-11-13 after **fix round 3** on build 2026-11-13T21:13:45Z, sha256
49242e41…; fix round 2 ran on 37e2952f…): parse (0 bad indices, unit normals), ACD length / span / height within 0.1 %, origin on the main-gear contact,
nose wheel on the ground, nothing below the ground, pivots present (door 3, flap 2, aileron 2, tab 4, ruddervator 2,
rudder 2, spin 1, gear_door 2, gear 3; none unsupported), pivot origin = node origin, left / right symmetry, **every
control-surface travel vs the TCDS table with the sign measured from the trailing-edge motion** (ailerons, LH trim tab,
ruddervators, ruddervator tabs [−7, +18], yaw SAS; full pull / push / yaw / roll; the geared tab reaches +8 / −6 without
clamping; labels **obs** TCDS A00018CH since fix round 3), gear retracted flush, **no gear vertex above the upper skin**
(fix round 3: worst −5.5 mm, the link end; was +4.5 mm), every light node kept (3 anti-collision drawn), registration
panels with text_dir, **wing outline vs the AFM front view** (mid-line, upper-line slope, wing top vs the fuselage
max-width line), **wing-tip rise vs the AFM front view** (model 0.058 m) — both from the gitignored local reference file
since fix round 3 and SKIP in a clean clone — **wing tips** (outermost point 5.897 m = span / 2; top chord 0.05 m; lens = an
open patch on the skin opening, rim within 2 mm; lamps behind it), fan motion vectors at 40 / 59 / 178 rad/s with an
off-axis point, builder sources = the recorded hashes, **nacelle** (lip 2.0 cm proud of the waist, fillet foot 0.422 m
half-width at FS 6.80), the traffic frame — all PASS (with the local file present; the 3 AFM checks SKIP without it).

Model size: 43 parts, 463,121 triangles, 284,128 vertices, **7,051,212 bytes** (KHR_mesh_quantization; fix round 2:
7,051,052 B; fix round 1: 463,845 / 7,059,280), comparable to pc12.glb (current since 2026-11-14, OD4: the original `pc12/out/pc12.glb`, 87731cce…, 422,663 triangles drawn; the retired fix-round-3-iteration-3 variant: 957b3c4e…, 427,257; iteration 2: 6e349329…, 423,853; fix round 3: c46fe4fb…, 415,703; M2's fix-round-2 import: 9ccfd9a5…, 410,834). (The size M1 reported for the reviewed build, 6,864,552 B, was wrong:
that file had 6,864,788 B; superseded.)

## 5. Check renders (`docs/phase3/`, numpy rasteriser, not the app renderer)

- `sf50_side.png`, `sf50_top.png`, `sf50_front.png` — orthographic, dimensioned (blue = published value, orange = inferred).
- `sf50_34.png` — 3/4 front, gear down. `sf50_34rear.png` — flaps 39°, half pull, roll 0.4, cabin door open.
- `sf50_gearup.png` — from below, gear retracted. `sf50_nose.png`, `sf50_tail.png`, `sf50_inlet.png` — close range.
- **Fix round 3**: `sf50_gearup.png` re-rendered from build 49242e41… and looked at (the S1 change is inside the wing,
  invisible from below); new hwd3d-renderer still `viewer_sf50_gearup_root_top.jpg` (gear up, starboard wing root from
  above: clean upper skin; the recheck's close-up camera on the old build showed the shield-shaped patch, the same camera
  on this build shows plain skin, scratch `out/fr3_sf50/`). The other eight check renders and M2's `viewer_sf50_*` stills
  are of build 37e2952f…, which differs only in the trailing link (8 mm, inside the wing when stowed) and the light-anchor
  metadata; their captions carry `superseded` with exactly that note (not re-rendered: CPU budget).
- All nine re-rendered in fix round 2 from build 37e2952f… and looked at (fix round 1: 0db80513…); captions with the
  model hash in `docs/phase3/SOURCES.json` (written by `render_checks.py`). The hwd3d-renderer stills of this build
  (M2's files) include `viewer_sf50_tip_front.jpg`, `viewer_sf50_tip_rear.jpg`, `viewer_sf50_nacelle.jpg`,
  `viewer_sf50_lights_dusk.jpg`.

Looked at against the AFM three-view (overlays in scratch, never committed): profile, plan and front silhouettes,
window and door stations, nacelle top line and inlet station, V-tail angle and tip, gear stance agree to within the
drawing's own tolerance (~2 %). M2's viewer stills of this model in the real renderer are `docs/phase3/viewer_sf50_*.jpg`
(M2's files).

## 6. Inferred / open (to check against photographs when allowed)

Window shapes, windshield outline and frame width, door split line, wing-tip numbers (upturn angle, height, rake) and
the lamp layout, nacelle fillet width and waist, the pylon, wing dihedral, incidence and airfoil, flap / aileron spans
and the drop-hinge flap, V-tail airfoil and hinge line, ventral-fin shape and cant, gear geometry (trunnion, link,
**retraction directions: no primary source found**, nose doors), light positions and the per-tip landing-light count,
antenna positions, interior layout. The wheelbase (3.305 m) is drawing-derived and agrees with the FAA ACD (3.322 m);
the turning-radius table suggests ≈3.0 m. Renderer: nothing is required from Phase 3b for this model.

## 7. Review fix round 1 (2026-11-13)

| finding | disposition |
|---|---|
| wing tips: no upswept, raked tip; protruding box lamps | **fixed**: §3 item 4; test "wing tip R / L" |
| nacelle: tube on the spine, inlet = tube | **fixed**: §3 item 6; test "nacelle" |
| ruddervator tab range inverted | **fixed**: `sf50_tail.py` range [−7, +18]; gearing −0.4 kept (a servo tab moves opposite to its surface); test "travel rv_tab_* vs type certificate" and the functional controls check |
| FAA ACD gear values not recorded | **fixed** (docs): SF50_FACTS wheelbase / track rows; the PC-12 ACD values are in `docs/phase3_models.md` |
| lights provenance (landing-light row misread) | **fixed** (docs): SF50_FACTS "Lights"; per-tip count marked inf |
| gear retraction directions unsourced | **not resolved**: searched (AFM text, AOPA, web search 2026-11-13), nothing found; kept **[inf]**, to be named in the video credits |
| DRS web-viewer access (two findings) | **deferred to the owner**: question below; values marked "not independently verified" |
| digitised AFM tables committed | **deferred to the owner**: question below |

Questions for the owner (resolved in fix round 3 by orchestrator decisions (a) and (b) under the owner's delegation,
§9; the owner may overrule):
1. **DRS access.** After DRS's data API refused with 403 (key required), M1 read TCDS A00018CH, E3GL and the FSB report
   through DRS's public web viewer in headless Chromium (no login, no key). Is that the intended public interface
   (record the decision in PLAN.md 6a/6b), or a work-around under your rule? If the latter, the control-surface travels
   and the FJ33-5A envelope have no other public source we found and stay "not independently verified".
2. **Digitised drawing data.** `sf50_geom.py` commits control lines and stations fitted to the third-party-hosted Cirrus
   AFM drawings (at the time, pixel scales in SF50_FACTS §3; local reference data since fix round 3). pc12 keeps "data extracted from" manufacturer drawings in a gitignored
   cache but commits its fitted parameters. May these SF50 tables stay committed, or should they move to
   `refs/cache/local/` (the build would then need that cache)?
3. **Fix round 2 addendum.** The digitised numbers now also include the AFM Fig 1-1 front-view wing outline (7 butt
   lines, upper / lower WL), the tip-top height and the wing-top-to-fuselage-line distance in
   `tools/models/test_models.mjs` (`AFM_SF50`), as measured facts with their source; they fall under question 2. (Since
   fix round 3 all of them are in the local reference file; `test_models.mjs` keeps only the loader.)

## 8. Review fix round 2 (2026-11-13)

| finding | disposition |
|---|---|
| wing ~0.10-0.11 m low vs the AFM front view (Z_LE0 from "belly = root lower surface") | **fixed**: `Z_LE0` 0.835 (§3 item 4, SF50_FACTS "Wing root height"); gear trunnion / wells / slot / leg door moved with it (`G.WING_DZ`); new test "wing front-view outline vs AFM Fig 1-1" (mid-line, upper-line slope and top vs the fuselage line within their limits; the readings are local since fix round 3); retracted gear still flush |
| tip fin twice the AFM front-view height, square top; test limit cited Fig 1-1 wrongly | **fixed**: fin top 0.058 m above the extrapolated upper line (fitted to the front view), pointed 0.05 m top chord; the test now measures the rise the way the figure is read (above the extrapolated upper line, fit BL 3.5-5.4), limits from the front-view reading (local reference file since fix round 3), top chord ≤ 0.08 m [inf: photos]; drawing-vs-photo conflict in SF50_FACTS |
| fan motion vectors (runtime) | fixed by M2 (`docs/phase3_models.md` §10) |
| provenance: build commit did not contain the builder | **fixed**: `_provenance` records `builder_state` ("working tree (uncommitted: tools/models/sf50 is not in git)"), sha256 of every builder and pc12-kernel source and a tree hash; SOURCES.json carries them; the test fails if a source on disk differs from the recorded hash. Rebuild from this tree is bit-identical (checked: the fix-round-1 sources reproduced 0db80513… before the edits, the new ones 37e2952f… twice) |
| DRS access route (owner) | **deferred to the owner**, narrowed: FSB item and FJ33-5A envelope / rating moved to non-DRS sources (S12 faa.gov FSB draft, S13 EASA IM.E.016); control-surface travels and flap deflections stay DRS-only and are now **inf (DRS)** in SF50_FACTS and the test labels; the SF50 video must show the inf marker for the control motion unless the owner approves the route → **decided in fix round 3** (decision (a), §9): obs |
| digitised AFM data committed (owner) | **deferred to the owner** (question 2 + addendum 3) → **decided in fix round 3** (decision (b), §9): local reference file |
| gear retraction directions unsourced | **deferred (no source found)**: AFM §7 refers to the non-public Pilot's Information Manual; AFM 3A-15 alternate extension does not say which way the legs swing; web search (Twin & Turbine Apr 2019, AOPA, Wikipedia, Skybrary) has nothing. Stays **[inf, unverified]**; the take-off video credits must carry the inf marker, or the owner supplies a source (PIM §7 or a retraction video frame) |

## 9. Review fix round 3 (2026-11-13)

Orchestrator decisions for this round (2026-11-13, under the owner's delegation; the owner may overrule): **(a)** FAA DRS's
public web viewer (no login, no key, no bot check) is the FAA's intended public interface for type certificate data sheets;
values read there from TCDS A00018CH / E3GL are **obs** with the TCDS citation. **(b)** Digitised measurements of the AFM
figures are not committed; they live in the gitignored `refs/cache/local/models/afm_sf50_meas.json`, the tests SKIP without
it, and committed code keeps only fitted parameters with a one-line basis.

| finding | disposition |
|---|---|
| S1: with gear 0, 12 vertices of each stowed main-gear leg 3.5-4.5 mm above the wing upper skin at the root | **fixed**: trailing link 0.092 m inboard of the wheel centre, tube 0.020 m (`sf50_gear.py LINK_DY, LINK_R` [inf]); link top now 5.5 mm below the skin (0 vertices above), 0.9 mm clear of the tyre. New test "gear retracted: no gear vertex above the upper skin" (upper skin interpolated in the upward-facing skin triangles at each gear vertex's plan position, topmost counts; runs for every model). Renders: `sf50_gearup.png`, `viewer_sf50_gearup_root_top.jpg` (looked at) |
| V1: light-anchor `src` held free text in `sf50_meta.json` / `pc12_meta.json` (check_airport fails); SOURCES entry for `sf50_meta.json` without made_by / note; no ATTRIBUTION row; check_airport did not scan docs/phase3 | **fixed**: `sf50_assemble.py light_src` writes `src` obs / inf and the text to `basis` (GLB node extras and meta); `import_pc12.mjs` does the same for the PC-12 meta lights (takes effect at the next PC-12 import); `import_pc12.mjs` writes made_by / note for the SF50 meta entry; `docs/ATTRIBUTION.md` has a Phase 3 models / renders row; `tools/check_airport.py` scans docs/phase3 (js/aircraft/models was already in js/) |
| (a) DRS values inf (DRS) | **obs** with the TCDS citation: SF50_FACTS (S1 / S3 / S8 rows, travel rows), the test labels (`TRAVEL`), this document. The take-off video needs no inf marker for the control motion; the gear retraction directions stay **inf** (no source) |
| (b) digitised AFM data committed | **moved** to `refs/cache/local/models/afm_sf50_meas.json` (front-view wing outline per butt line, wing-top distance, tip rise, scales, registrations, every reading quoted in SF50_FACTS / `sf50_geom.py` / `sf50_wing.py` comments / this document), with a `src` note. `test_models.mjs` `loadLocalRef(name)` (shared with the PC-12 checks): the wing-outline and two tip-rise checks SKIP when absent (checked by moving the file away: 3 SKIP, no FAIL from them). The meta checks compare with published values only (wheelbase: FAA ACD 10.9 ft; fuselage width: the 61 in cabin) |


Runs after fix round 3 (build 49242e41…, bit-identical on a second build into `out/fr3_sf50/rebuild`; `git status pc12 sfo3d`
clean): `node tools/models/test_models.mjs` — every SF50 check PASS (with the local reference file; 3 SKIP without it, 4
since fix round 3 iteration 2, which made the nacelle's AFM plan-view comparison a local-reference check, finding F1);
the run reports 3 FAIL that are not SF50 items: the PC-12 "no gear vertex above the upper skin" (the new check: 4 vertices
of the stowed PC-12 oleo piston 1.9 mm above the wing upper skin, PC-12 variant), the Phase 3b gaDims diff (a new
`gaDims` call in `js/live/traffic.js`, Phase 2 work in progress) and `docs/phase3_models.md` not naming the new SF50 hash.
`python3 -B tools/check_airport.py` — SOURCES coverage now includes docs/phase3 (160 files, 0 without an entry, 0 entries
without made_by / note); "src values" still FAILS on the committed `pc12_meta.json` light anchors until the next PC-12
import (`import_pc12.mjs` now writes `src` obs / inf + `basis`; dry run: all 10 anchors `inf`); `sf50_meta.json` is clean.
(Those three FAILs were closed by M2's PC-12 fix-round-3 build and doc updates; after fix round 3 iteration 2 the whole
suite has 0 FAIL, with and without the local reference data: `docs/phase3_models.md` section 6.)

**Fix round 3 iteration 3 (2026-11-14).** Docs only for the SF50 (findings F1 / F2 / F5 of that iteration): the nacelle row
of SF50_FACTS gives model values (inlet / exit FS, cowl half-width, top), labelled as fitted model parameters, and §3 item 4
names the chord ratio fitted to Fig 1-1 and the model chords instead of the drawn ones; `sf50_geom.py` / `sf50_wing.py`
comments name fitted parameters and their basis without the AFM readings or raster scales. The SF50 was rebuilt only to
refresh its provenance after that comment edit: the GLB is **bit-identical (49242e41…)**; `sf50_meta.json` `_provenance`
now records the edited `sf50_geom.py` (its sha256 had changed: the test's "builder sources = recorded" check failed until
the rebuild) and the builder state "committed (= HEAD)". Decisions (a) and (b) are now also recorded in `docs/PLAN.md` §6b.
A new provenance check in `test_models.mjs` greps the Phase 3a write-ups, builders, facts, metas and captions for raster
tokens (px/m, px/in, "<n> px", "<n> dpi"): 0 hits (it would have caught the old `docs/phase3_render.md` D3 and the old
`sf50_geom.py` header).

## 10. OD5 round: the exterior raised to the newest PC-12's level (2026-12-22)

Owner, 2026-12-22: "Sf50, at least, needs to be at pc12 fidelity (the pc12 model in another cc session in same repo)", and earlier
"make sure aircraft modeling look sane ;) and even better with some common cool good looking liveries". The bar was that
session's PC-12 (branch `claude/pc12-modeling-migration-jcghrf` @ ce305b33). The first build of this section was 48408354…
(plain glTF, 942,890 triangles, 45 parts); section 11 corrects the wing root and packs the file. Evidence for shapes: Cirrus product-page photographs, looked at only (SF50_FACTS S14, section 2b).

### 10.1 Defect list (old SF50 against the PC-12 and the photographs, same cameras) and what was done

| defect | done |
|---|---|
| dashed / broken seams on the nose, cheat line and ventral fins (3.5 mm bands cut from a 22 mm grid) | skins are analytic surfaces refined and cut in parameter space; the centre line of every seam and stripe is imprinted first, so a band is continuous at any width |
| wobbling highlights along the fuselage | control lines are quintic least-squares splines (C4) through the fitted tables (largest residual 11 mm, printed in the meta) instead of a pchip of every table point; normals come from the surface function, 16-bit in the GLB |
| windshield: pointed lower aft corner, wide dull frame, thick post | level top edge, aft edge parallel to the door, large corner radii, flush glass, 42 mm gloss-black border, thin post |
| cabin windows: recessed squircles | flush, leaning, rounder at the top, thin dark edge band; egress-window panel line |
| wing stuck to the fuselage without a fairing | concave root fairing round the whole contour with a tail cone behind the trailing edge |
| pale greenish wing-tip lens block, spike-like tip | one clear lens over the leading edge with round LED optics in a dark housing; lower surface swept up to a straight top edge with a pointed aft corner (height unchanged: 0.058 m, AFM) |
| boots: matt strips with square ends | glossy, rounded ends, stopping at the root fairing and at the tip lens |
| nose-gear door: a flat slab | the keel skin itself, 13 mm thick with rolled edges, a stiffened inner face and hinge arms, in the body's lower colour |
| saw-tooth edge between leg door and wing | the door is cut out of the wing's lower skin at its stowed position and swung down with the leg; its top ends just below the skin |
| simplified legs, wheels, tyres, brakes | forged leg, clevis, trailing arm, shock absorber with chrome rod, hose, folding side brace (kinematic `brace` pairs), slotted wheels, tie bolts, disc and caliper, ribbed tyres with a contact patch; arched nose fork, torque links, LED landing light |
| nacelle: oval exit, visible gap patches | round nozzle over a stainless tray with rivets and drains, shoulders that let go at FS 7.6, cowl panel lines, side strakes, flush inlets, louver, antennas; fan with 20 cambered blades |
| V-tail: no root fillets, plain tips | root fairings with a panel line, balance horns, rounded nearly square tips; fixed and moving skins cut from one surface, so the paint runs across the gaps |
| flap fairings: ellipsoids | three canoes per side, tails on the flap |
| missing small parts | static wicks, pitot probes, root vortex generators, fuel caps, tie-down rings, spray bar, AOA vane plate, radome strips, belly scoops and blades |

### 10.2 Surfaces, paint and size

`sf50_surf.py`: `Surf` (P(u, v), normals by central differences), `refine` (splits edges near the zero sets of fields), `cut` /
`regions` / `imprint`, `rim` (door and lip edges with a rolled radius), `Fillet`. Both sides of every cut hold the same (u, v), and
the meshes of one part share one quantisation grid, so paint edges are crack-free. Materials carry the names **and values** of
`pc12/model/assemble.py` @ ce305b33 wherever the thing is the same (paint_white, tyres, wheels, brakes, chrome, inlet lip, seams,
boots ...). The SF50's own values, each commented in `sf50_kernel.py`: pane opacity 0.50 / 0.62 (tinted panes; pc12 0.30 / 0.45),
`lens` (dark and thin: pc12's 0.85 base turned the large leading-edge lens into a grey plate in this renderer), `antenna_white`,
`fan`, `strip_grey`, `exhaust_tray` and the livery slots.

### 10.3 Liveries (original designs, no logo, lettering or registration)

`sf50_livery.py` has two layouts. **crest**: a dividing line that leaves the nose low, sweeps up under the windows, over the pylon and
across the nacelle's tail; below it the dark body, wings and tail; on it a ribbon that widens from 10 mm to 0.2 m, and an
8.5 mm pin-stripe under the ribbon; the ribbon returns on the V-tail under a light tip; wing tips in the ribbon colour. **arc**: light cabin
and wings between a coloured nose and a coloured tail with a double stripe. Tried in the renderer, in sun and against a low sun: crest
in azure, ember and copper, and arc in azure. **Default: crest:copper** (pearl white over graphite, copper ribbon): the white cabin keeps
its shape against a low sun, and it does not repeat the PC-12's blue. Palettes of one layout are pure material changes:
`sf50_meta.json` `liveries.table` lists the linear values per GLB material (`paint_white` = upper body, `paint_lower`, `paint_ribbon`,
`paint_pin`, `paint_tip`, since section 12 `paint_belly`), so a runtime can select one without a new mesh; the other layout needs `--livery=arc:<palette>`.
Registration panels stay blank parts (`reg_panel_L/R`), now in the body paint, so nothing shows until something is drawn there (D1).

### 10.4 What stayed the same

Dimensions and frame (`js/aircraft/models.js` SF50 frame: every value within 3 mm of the measured model, limit 5 mm), light kinds,
registration-panel fields, and the 21 pivots of the old model with their kinds, limits and travel. Axes and origins are the old ones
except where the skin they sit on moved: the three doors' hinges by 2.5-5 mm, the nose-gear doors' by 3 mm, and the two small
ventral-fin tabs (`yaw_sas_{L,R}`, kind `rudder`), whose hinge line is now square to the fuselage axis as on the photographs (it ran
along the old swept trailing edge). New pivots: `brace_main_{L,R}_{up,lo}` (kind `brace`, already supported). Stowed gear (`sf50_gear.check_stowed`, written to the meta): mains 3.9 mm below the upper skin and flush below,
brace knee 16 mm inside, nose gear 17 mm above the keel and 15 mm below the bay roof (raised to WL 1.21: the stowed tyre used to
pass through the old roof).

### 10.5 Open points of the shape

- Within one layout a livery is a pure material change (10.3); the other layout needs a rebuild of both steps. `arc:lagoon` was built but not looked at.
- **[inf]:** stations and sizes of the small parts (antennas, vortex generators, inlets, wicks, spray bar, tie-downs), the window and door outlines, the
  root fairing, the brace geometry, the nacelle shoulders and the tyre tread are read by eye from photographs, not measured; the gear retraction directions are
  unchanged from section 3. The wheelbase stays 17 mm under the ACD's rounded value and the V-tail span 10 mm over the AFM's.

Stills: `docs/phase3/sf50_{side,top,front,34,34rear,gearup,nose,tail,inlet}.png` (`render_checks.py`, this build) and `docs/phase3/sf50_od5_compare.jpg` (the
SF50 beside the PC-12 at the same cameras in the hwd3d renderer).

## 11. OD5 round, second step: one path for both aircraft (2026-12-22)

The SF50 now goes through the same offline tools, the same file form and the same shading as the PC-12 (`docs/phase3_models.md` sections 16 and 16.8).
`js/aircraft/models/sf50.glb`: 5,415,400 B, sha256 dd2a58d3… at the end of this step (the builder's plain glTF: 16.8 MB, 972,506 triangles); the present file and its numbers are in section 12.

| Level | Triangles | What |
|---|---|---|
| near | 822,930 | every surface of the builder at full tessellation; the cabin as seen through the panes: 24,241 of 274,294 triangles, within 2.5 mm (the reveals behind the panes 0.4 mm); 42,459 triangles that no ray reaches from outside are left out |
| far | 122,977 | the same surfaces within 1.5 mm (cabin 8 mm); drawn from about 45 m on (40° lens, 1080 lines) |
| shadow | 79,602 | opaque surfaces within 2 mm, for the shadow maps (the PC-12's: 4 mm; the polished inlet lip threw a polygon on its pylon at 4 mm) |

- **Baked light.** Exterior: ambient visibility, 96 rays per vertex, as the PC-12's; the nose-gear doors are baked open, the pose in which they are seen (they are
  built shut). Cabin: `glbpack.mjs bakeWindowLight`, the measure of `pc12/cad/ao.py` (share of the hemisphere that sees out through the panes, plus one bounce).
  Median on the seats 0.14-0.15, the PC-12's seats 0.12-0.15. The constant cabin shares of OD4 are not used by either model any more. A vertex buried in the skin
  (the foot of an antenna or a vane) takes its neighbours' value; light between the white surfaces around the nacelle is added after Jimenez et al. 2016 [inf].
- **Tyres** stand flattened by 6 mm on the ground and are round in the air (part extras `show`, as the PC-12's).
- **Materials.** `js/aircraft/models.js LOOK` holds what both aircraft share (reflections of the panes, tyres, inlet duct, lamps that are off). Of its own the SF50 has the white
  lamps as mirrors (LED clusters in reflectors) and the windshield veil of section 15.10 there.
- **Lamps.** The builder's anchors (nav, landing, strobe in each wing tip, tail light and tail strobe, taxi light on the nose leg) travel as part extras `light_anchors`.

Found when both models stood side by side in the merged tree, and fixed:

| finding | cause and fix |
|---|---|
| a black wedge, 0.16 m wide, under each wing root at the trailing edge, seen from below in the climb | the lower wing skin started at BL 0.62, but the fairing's foot runs in to BL 0.46 where the fuselage has narrowed: a hole. The skin starts at BL 0.30 now; a pinhole left at the corner is backed (`sf50_wing.py`) |
| a row of light dots in the wing's shadow on the ground | the sun through the slot of the aileron tab. In the shadow level the tabs overlap their slots by 8 mm (`pack_sf50.mjs`) |
| white specks on dark surfaces: the leg door, the PC-12's flap gaps | renderer: `docs/phase3_models.md` 16.8 |
| white vanes on the V-tail read as holes in the paint | light grey, as the other small plates |
| nav and landing lamps like white and green balls | the look above |
| wavy mirrored shadow edges on the strongly curved root fairing, 3 m away | the fairing's grid was too coarse for its curvature: 301 x 33 points (`sf50_wing.py`) |
| gear up, the leg door showed as a dark patch in the wing's lower skin (28.7 against 47.3 of 255 beside it) | renderer: `docs/phase3_models.md` 16.8 (46.3 after) |

**Tests** (`node tools/models/test_models.mjs`): the packed SF50 passes every check that runs; the AFM outline checks are SKIP (the local reference file is not in this container).
**Open:** no device GPU was measured; the outlines were not compared again with the AFM figure after this step (the shape did not change, except for the closed
holes and the finer fairing named above).

## 12. OD5 round, review of 2026-12-22: findings V1–V16

The review, its causes and the renderer's share are in `docs/phase3_models.md` 16.9. What changed in the SF50's own shape and paint:

| | Change | Source |
|---|---|---|
| nozzle, tray | the dark disc at the end of the duct has rings of vertices (`sf50_nacelle.py`), so the packer cannot take it for hidden; the stainless tray is a trough let **into** the tail-cone spine, FS 7.84–8.56, 0.146 m half wide under the nozzle, 46 mm deep, closing to a point between the tail roots, with a front wall, rivets and the two drains; the nozzle ring stands clear of it, whole | ring and V-shaped tray: S14 (lifestyle 20) [obs]; numbers [inf] |
| pylon inlets, louvers | openings in the skin (class `Recess`): NACA inlets 160 mm long, 68 mm wide at the lip, 36 mm deep at the throat, two to starboard, one to port; one framed louver panel of six slots to port, a small three-slot one on each side; rolled edges of 2.8 mm; dark inside; the panel lines keep clear of them | position and kind: S14 [obs]; numbers [inf] |
| wing-root fairing | the trailing edge runs from the flap's inner end to the body in one curve (`sf50_geom.py TE_FIL`, `te_lift`) and crosses the fuselage outline at FS 5.580 (AFM 18.3 ft = 5.578); behind it the fairing closes in a point on the tail cone. Where the fairing's surface dipped under the fuselage skin and came out again (up to 15 mm) its tangent now turns away from the body. Inboard of the flap the wing is up to 10.5 % thicker (`root_thick`), so that the stowed wheel stays 4.0 mm under the upper skin | AFM station [obs]; curve [inf: photographs] |
| flap-track fairings | short half moons, 0.43 m long, 0.122 m deep, 86 mm wide, centred on 79.5 % of the chord (`sf50_wing.py CANOE`) | shape: Cirrus photographs (west-coast-jet-0179, air-to-air-08), looked at only [inf: numbers] |
| cabin door, nose | the door's skin is cut before it is lifted by its paint thickness; every gap round a door, the ruddervator tabs, the horns and the leg doors has a seal: a strip in the paint of the skin with a dark line on it | - |
| pylon front | closed (the skin ended in an open wedge under the inlet) | - |
| underside | livery slot `belly` (below) | original design |

**Livery slot `belly`** (`sf50_livery.py`, layout crest): a leaf along the keel from the nose-gear doors to the ventral fins whose edge meets the wing's leading edge and
runs on from the point of the root fairing; with it the lower skins of the wings, flaps and ailerons, the wheel wells' rims, the flap-track fairings and the belly scoops. In the default palette, copper, it is
the PC-12's silver; material `paint_belly`. From below against the sky the aircraft was one black shape; now belly, wing, fairings and gear read apart. The arc layout has no belly slot (its underside is light already).
The dimension checks (section 4) are unchanged: length +0.4 mm, span 0.0, height +2.9, track 0.0, wheelbase −17.3, V-tail +10.5, wing root LE 0.0, TE +1.6 mm (was +7).

`js/aircraft/models/sf50.glb` at the end of this step: 6,236,344 B, sha256 24512936… (the builder's plain glTF: 18.7 MB, 1,034,402 triangles); the present file is in section 13.

| Level | Triangles | What |
|---|---|---|
| near | 896,727 | as in section 11, the window and door reveals as built; 26,537 triangles that no ray reaches from outside are left out, decided on the face, not only at the corners; everything in the exhaust stays |
| far | 156,769 | within 1.5 mm (cabin 8 mm) |
| shadow | 110,270 | within 2 mm; flaps, ailerons, tabs 9 mm larger all round, so no sun falls through their slots |
| lines | 50,075 | 45 panel lines, pin-stripes and seals, 68 m, 2.4–10.2 mm wide, drawn by the renderer as lines |

**Fan.** The 20 blades are a part of their own (`fan_blades`, shown while the fan turns slowly); a running fan is a disc with the blades' coverage and mean colour at each radius.

The slats of the louvers and the wing-root vortex generators are single plates.

## 13. OD5 round, small leftovers before filming (2026-12-22)

Findings and the renderer's share: `docs/phase3_models.md` 16.10. In the SF50 itself:

- **Yaw-SAS surfaces** (`sf50_tail.py build_ventral`). The dark wall in the slot runs along the hinge line and the inboard end only; before, it ringed the whole cut-out and stayed in the air as a wire frame when the surface moved.
  The surface now includes the tip of the fin aft of its hinge (18 mm that stood still beside it) [inf, as the surface's size], and its trailing edge is as sharp as the fin's.
- **Tail of the wing-root fairing** (`sf50_wing.py root_fillet`, `sf50_surf.py Fillet`). The fairing goes once round the wing's contour and behind the trailing edge, and its first and last curve are the same line on the lower surface.
  They were computed as the two ends of an open strip: 9.4 mm apart in the middle and at an angle, a lip seen from below. The control curves run on over that join now, with one slope and one curvature; the smoothing round the tail starts gradually
  and keeps the fairing tangent to the wing along its foot (0.0° at the lower side, up to 3° before at the upper). The wing's skin reaches 4 mm under the fairing measured on the skin; measured across the aircraft it was 20 mm at the
  trailing edge, which runs aft along the body, and stood out as bright slivers. Within 0.12 m of the point where the trailing edge ends (fading out by 0.26 m) the shading normals are the surface's averaged over 22 mm [inf: for the look]. The shape moved by up to 18 mm in the last 0.15 m, up to 8 mm in the 0.3 m
  before it and less than 6 mm elsewhere; the dimension checks are unchanged.
- **Flap-track fairings.** The 4 mm slit between the fixed and the moving half is bridged 1 mm under the surface and its bulkheads are dark: from abeam it flashed white for single frames.
- **Shadow level**: `docs/phase3_models.md` 16.10, N5.

`js/aircraft/models/sf50.glb`: **6,273,752 B, sha256 985f36f6…** (the builder's plain glTF: 18.8 MB, 1,044,050 triangles).

| Level | Triangles |
|---|---|
| near | 906,303 |
| far | 158,417 |
| shadow | 111,316 |
| lines | 50,071 |
