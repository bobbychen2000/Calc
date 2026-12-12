# Second house exterior reconstruction — project notes for Claude Code

The same method as `house/` (read `house/CLAUDE.md`: pipeline, coordinates, viewer, packaging) applied to a second
listing: a 2008 two-storey Craftsman (grey cedar shingle, white trim, tapered columns on stone piers, wraparound front
porch, complex hip roofs with 50 solar panels), an attached 3-car garage, ~1 acre of grounds: gated paver driveway,
front lawns with curved flagstone walks, rear flagstone patio, pool + spa, stone outdoor fireplace, BBQ kitchen, vine
arbor, synthetic lawn, play structure in a wood-chip yard, fenced vegetable beds. Owner's brief (2026-11-27): "Construct
<listing> using similar approach to the last one we built".

**Public repo:** the listing photos and anything cut from their pixels live only in the git-ignored
`house2/refs/cache/` and `house2/out/`. Never commit them, and do not write the property's address or the listing URL
into committed files (the folder is called house2 for that reason).

## Sources
- 30 listing photos in `refs/cache/photos/` (2500 px): `p29` near-nadir drone aerial of the whole lot (the plan),
  `p28` high oblique drone view of the rear, `hero` / `p01` the front porch, `p18`-`p27` the rear yard, pool, fireplace,
  play area, garden; the rest are interiors.
- Listing facts: house 4,800 sq ft on two levels + 789 sq ft attached 3-car garage, lot 1.03 acres (44,866 sq ft),
  50-panel solar system, built 2008.
- The property video (Vimeo, 183 s, 4K source) cannot be fetched from this server: Vimeo answers every request from
  it with a Cloudflare human-verification page (the first house's video downloaded before that started). The owner
  supplied its frames every 100 ms instead (a screen recording of the player, 1362 x 766):
  `refs/cache/frames_all/frames/frame_<ms>ms.jpg` + `frame_timing.csv`. Shots used for SfM (`tools/sfm.py SHOTS`,
  ranges clear of the cross-dissolves; masks over the player's bar, icons, the watermark and the title):
  approach 14-16 s, pool top-down 21.5-22.8, front 24-26, front roof 26.5-28.3, play area + pool 123.5-126.5,
  rear 130-138.5 (three moves), top-down 139-141.5, lawn 142-146, rear 153.5-156.5, high orbit 157.5-160.5.

## Commands (run from `house2/`)
As in `house/CLAUDE.md`, with `house2` paths: `python3 -I model/build.py`, `node tools/shot.cjs ...` (dev server:
`python3 -m http.server 8777 --directory .` from `house2/`), `python3 -I tools/crop.py ...`, `python3 web/package.py`.
`python3 -I tools/vggt_run.py refs/cache/vggt/run1.txt refs/cache/vggt/run1.npz` = cameras + points of the 13 exterior
photos (CPU, ~20 min).

## Surveys
`survey/roof.json`, `site.json`, `front.json`, `rear.json`: every element in ORIGINAL image pixels of its photo
(written and then overlay-checked by agents; positions good to a few px).

## Frame, cameras, heights (done 2026-11-27)
- SfM (COLMAP) on the video frames: model 1 = 90 frames of the rear / pool / play area / lawn / high orbit (frame S);
  `tools/sfm_frame.py` uprights it from the drone gimbal (camera x axes level: ~1 deg).  The front shots formed separate
  models (not used).
- Photos registered by guided learned matching (`tools/lg_reg.py`: DISK + LightGlue, kornia, CPU): the aerial p29 is
  warped into each near-nadir frame's view by a homography and matched there (winter vs spring, ~150 deg turned: raw
  matches fail); p28 / the rear ground photos match the orbit / rear frames directly.  Frame pixels take their 3-D
  point from the SfM points around them (inverse depth fitted as a local plane).  Saved cameras go to
  `refs/cache/cams_fixed.json`; `model/frame.py world_cams()` merges them.  p29: 794 inliers, 1.4 px; p28 (re-fit with k1 free on the 16 orbit frames): 406, 1.9 px, hand-picked pool corners
  4 / 9 px; p21: 272, 1.8 px.  The other rear ground photos stand where the video never flew: fit them on the model.
- World frame (`survey/frame.json`): X = the aerial's image right, Y = its image up (into the lot; the gate at the
  image bottom-left, driveway up the left edge; the STREET itself lies ~50 m south behind the tile-roofed neighbour,
  reached by a lane from the SW gate: ground.STREET), Z up; origin = the pool water's centre, Z = 0 = the pool deck.
  Scale 8.548 m per S unit from the pool = 20 x 40 ft (PV modules 0.798 m and the 6 ft raised beds agree within 3 %).
- Heights (tools/epi.py: an aerial pixel's ray drawn into p28 / a rear frame with height ticks): one-storey eaves
  3.1 (north porch) - 3.6 (patio wing), two-storey eaves 6.3-6.5, the core's hip apex ~8.5, the balcony gable 7.5-8.0,
  the balcony-gable porch / north recess floor 0.28, the raised rear patio block PB 0.44 (round 3).  `model/roof_solve.py` -> `survey/roof_3d.json`: every roof plane of roof.json in 3-D
  (vertices on their aerial rays, planes, level eaves, pitch prior 28 deg; one-storey roofs never share vertices with
  two-storey ones).  Two-stage solve; corrections live in roof_solve.py: REPLACE (the diagonal entry-porch leg),
  PITCH_BLOCK / PITCH_PLANE (garage + north wing ~19 deg), RIDGE_Z (balcony gable 7.97), UNDER_WALL, garage_gable
  (symmetric 26 deg south gable).  roof_3d.json is the single source: roof_details reads it, and imports
  house.footprints / _planes / OPENINGS / entry_frame() (keep those names).
- Cameras fitted on the MODEL (photos the drone never saw): hero / p01 in survey/cams_world.json (pairs_world.json),
  every other photo / video frame in survey/photo_cams/<name>.cam.json (+ .pairs.json; tools/fit_world.py PAIRS OUT);
  model/frame.py world_cams() loads SfM < cams_fixed < cams_world < photo_cams (the last wins).
  Keystone-corrected real-estate photos (p01: verticals straightened) are fitted LEVEL with a free principal point
  ("level": true in the pairs file: p01 5.0 px against 12 px tilted); the viewer renders such cameras as an
  off-centre window (stage.js setPhotoCamera, meta cameras carry cx / cy).
- Sun (round 3 light lane, model/build.py): every reference image carries the sun MEASURED from its shadows (SUNS:
  the front photos ~328 / 44 -- the street front is in open shade --, the rear photos ~320 / 40, the video sessions
  27-48 / 59-67, the winter aerials 345 / 37; p23 / p24 overcast), so a photo-matched view shows its own light.  The
  named views get a chosen sun that lights the facade they show (front / entry 255 / 34, aerial 255 / 38, rear / pool
  72 / 48, play 10 / 50: not the listing day's); build.SUN = the front view's.  The viewer applies a view's sun at once;
  dusk has its own fixed direction.  Shade under trees: stage.js buildCanopy (a sky-visibility map of the crowns,
  per-material crown transmission); ?canopy=0, ?sun=AZ,EL.

## Round-3 values (geometry lanes, 2026-12-05)
- Rear (house.py / roof_solve.py): PITCH_BLOCK patio_1st 17 deg; PITCH_PLANE ep / spb / wpb 17 deg; RIDGE_Z pb_n / pb_s
  4.85 (PB eave 3.56).  house.py: PB_ROOM y1 -13.52, PB_FLOOR 0.44, PB_COLS / PB_BEAM / PB_STEP_X / PB_STEP_Y /
  COURT_STEPS, BG_FRIEZE (0.12, 0.34), BG_COLLAR_Z 7.03, BG_VENT_SLOPE 0.60, EAST_LEG_END -18.40, NC_BUMP (the north
  porch is one bay; its west part is a bump-out room), window(zm_frac, rows).  roof_details imports house._planes,
  swp_pieces and entry_gable (gutters / caps on the built fascia): keep those names.
- Front (house.py): FRONT_DOOR (-16.195, -16.495), ENTRY_WALK -0.20 (4 risers of 0.12 from the porch floor 0.28: hero),
  TAIL_PHASE, VALLEY_TRUE (a plane grown to its true intersection under another roof); walls under the porch roof are
  'siding_shingle_taupe' (_wall_ring probes the porch floor plan).
- Ground (ground.py) controls: POLY_FIX (survey outlines corrected on the aerial; PLAY_RING = the play edging on the
  terrain), SERVICE (paved strips no survey element covers: the north service walk + the AC / bin pad), WALL_LINES
  (retaining walls: world / foot / xtops / tops per wall), RUN_INTO (an oblique wall carried into the wall it butts),
  SHELVES (level ground behind a wall's top: w, dz, slope), LEVELS + CLIP_LEVELS (fixed levels that are not survey areas;
  what they cut), TWISTS (a bank between two levels over an aerial box, t ** pow), gz(x, y) pushes a point in a corner
  between two walls off both in turn.

## Builder conventions (zones)
- `model/plan.py` is the shared plan: `aerial_xy(uv, z)` / `aerial_ring(poly, z)` (aerial pixel -> world at height z:
  ALWAYS pass the real height, p29 is a perspective view from 49 m), `site(id)` / `site_ring(id)` (site.json elements),
  `ground_z(x, y)` (terrain: REGIONS levels per surveyed area + a membrane between them), house datums FLOOR 0.45,
  REAR_PATIO_FLOOR, NCP_FLOOR, FRONT_PORCH_FLOOR, FRONT_WALK, EAVE_1 / EAVE_2.  Everything stands on ground_z.
- Zones (`model/zones/<zone>.py`, `build() -> [Part]`, optional `MATERIALS = {name: dict(color, roughness, ...)}`
  merged into the shared table; new names must not clash with `model/materials.py`).  Ownership: `ground` (terrain
  mesh, lawns / beds / flagstone / pavers / chips / gravel / turf surfaces, walks, steps, retaining walls, edging; may
  edit plan.py REGIONS / SLOPES), `pool` (pool, spa, coping, cover box, pool steps), `yard` (fireplace + seat wall,
  arbor + bar + BBQ kitchen, furniture, play structure + slides, vegetable garden + beds + fences + gates, small
  fixtures), `planting` (trees, shrubs, hedges, tree belts, bed plants), `backdrop` (`zones/backdrop.py`, round 4: neighbour houses,
  far redwoods, far canopy, hills -- reuses planting's builders and materials), `house`
  (`zones/house.py` + `model/roof_solve.py`: walls, openings, doors, windows, garage doors, porches, columns on stone
  piers, railings, balcony, trim), `roof_details` (solar arrays, skylights, vents, chimneys, gutters, downspouts,
  ridge / hip caps).  Edit only your own files; ask for shared changes in your report.
- Triangle budgets (the phone tier must stay light): house 150k, roof_details 60k, ground 120k, pool 30k, yard 120k,
  planting 130k (the leaf cards of round 4 included), backdrop 50k.  Flat-shaded primitives from `model/kit.py` / `model/massing_kit.py`; kits `model/pool.py`,
  `model/plants.py`, `model/furniture.py`, `model/fixtures.py`, `model/openings.py` came from house 1 (reuse, adapt
  in your own zone file).
- Verify by rendering through registered cameras: `python3 -I model/build.py --zones <zone> --out test_<zone>` (or
  several zones), then (dev server on 8777, from house2/) `node tools/shot.cjs OUT.png "view=<camera key>&mode=white
  &still=1&glb=test_<zone>.glb&meta=test_<zone>_meta.json" 1200` and `python3 -I tools/compare.py <camera key> OUT.png
  CMP.jpg edges [x0,y0,x1,y1]`.  Camera keys: `photos/p29_ddf5dc.jpg` (aerial), `photos/p28_7ae0dd.jpg` (high
  oblique from the NE over the play area), any photo in `refs/cache/cams_fixed.json`, and the video frames
  `frames_all/frames/frame_<ms>ms.jpg` (ms: pool top-down 21500-22700 step 300; play area + pool 123500-126500 step
  300; rear 130000-131800 / 132500-135500 / 136000-138400 step 300; top-down play 139000-141400 step 300; lawn
  142000-146000 step 400; rear low 153500-156500 step 300; high orbit 157500-160500 step 200).  The front photos
  (hero, p01) are not registered: fit them on the model with `tools/fit_world.py` (survey/pairs_world.json).
  Software GL: ~1-3 min a frame; render only what you need, 1000-1400 px wide, scratch files in out/tmp/ (ignored).
  tools/shot.cjs runs at most 3 renders at once on the machine (HOUSE_SHOT_SLOTS; the others wait for a slot).
- Finished look: `model/swatch.py` cuts photo patches (straightened on their plane at true scale, delit, tiled, mean
  albedo set) into out/swatch_*.jpg (never committed) for full builds; the viewer's looks for house 2's material names
  are in `web/viewer/looks/house2.js` (unknown names fall back to the GLB's colour).  Packaging ships the whole viewer
  folder and every swatch the meta lists.  White-model-only bundle: `python3 web/package.py --white`.
- Artifact: https://claude.ai/artifact/4XqAGij5ZB9PctWLKJ86qx (private; v1 white model only, v2 the textured model with
  the white-model toggle, v3 = the round-5 checkpoint, 2026-12-12; update it in place from a clean checkout's build:
  python3 web/package.py --model-dir DIR, then publish dist's index.html with ARTIFACT.json's file map).

## Status (paused 2026-12-12: the owner said "This is actually fine for now")
Score target: 8/10 on every lens (as the PC-12).  Independent checks at the pause: house 7.5, roof details 7, ground
7.4 (all with a second fix pass after the check), yard 7.5 (second pass not run), pool not reached in round 5, light
round 5 done but its check not run; planting 4.5 and backdrop 4 (judged; their round-5 fixes started and were cut off
by a usage limit -- partial, unchecked edits in planting.py / backdrop.py / cards.js / house2.js build and render
cleanly).  Cameras: p22 / p23 / p24 joint bundle ~1 px held-out; p18, p20, v133400, v124700 good; hero / p01 refit
(level, bundle) but REJECTED by their checker (held-out up to 22 / 33 px -- refit with p29 weighted up); p19 poor.
Open items to resume with: yard -- the balcony-gable lounge chairs ~1.0-1.3 m too far west, the PB table's short cross
bench, armless horizontal-slat dining chairs; house -- the FG block wants a roof_solve re-solve (apex ~7.61, centre line
~0.13 m SE, rake overhang ~0.75 m); fireplace cap 1.42 m wide, top 4.03, ~0.15 m further NE (triangulated); north-porch
NE column 0.36 m square at (-11.505, 6.721); looks -- yard_fieldstone x1.3, light-linen cushions, PB ceiling
soffit_white; planting -- the blob belts / hedges still read as boulders (a new approach, not more tuning), birch crown
open with white forked stems, ragged redwoods, fruit trees as card clumps; backdrop -- approach-frame ridge 1.1 deg high,
lollipop near ring, far-field shimmer, the bay strip, bead-string poplars.
