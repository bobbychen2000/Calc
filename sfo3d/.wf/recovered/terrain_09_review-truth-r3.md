# terrain: review:terrain:truth:r3  (journal wf_5145499a-908)

- **findings**: 
  - [1]
    - **id**: truth-r3-1
    - **severity**: major
    - **title**: Overlapping bridge decks at merges/diverges: one deck's barrier walls stand inside the other deck's lanes, tops interpenetrate
    - **evidence**: My own script on the decoded dk_* sections (out/decks.json from js/decks_dump.mjs; py/deck_overlap.py, deck_overlap2.py, deck_pair.py) finds 2,788 m of barrier centreline (4 m samples) lying inside another deck's carriageway within 1.0 m of its height. This involves 25 of the 39 decks and 31 deck pairs. Worst case: deck 11 (2-lane link, hw 5.79) runs into deck 19 (3-lane motorway, hw 8.53) at x -3139..-3299, z ~-1720. Their deck widths overlap by 1.8 to 14.3 m over ~160 m, so deck 11's 0.85 m barrier crosses deck 19's lanes. Decks 14/26 (two 1-lane ways, hw 3.96 each) run 0-4.6 m apart for ~180 m at (-2292..-2326, -861..-1035), overlapping by 3.5-7.9 m with heights 0.03-0.12 m apart. 237 centreline samples (about 950 m) lie inside another deck's carriageway at |dy| < 0.3 m (z-fight candidates). One continuation joint (decks 2/24 at (-2470,-1923)) kinks 17.5 deg, which leaves a ~1.8 m wedge notch, because every deck ends square to itself. js/world/decks.js:46-62 draws both barriers on every deck regardless of neighbours. check_terrain.mjs has no deck-deck overlap gate: its deck gates only test ends, top vs ground and piers. This breaks the owner rule that nothing intersects.
    - **suggested_fix**: Merge decks that share a node into one cross-section (union of footprints) or clip each deck's barriers and top where they fall inside another deck at the same level. Add a deck-deck overlap gate (barrier-inside-carriageway length = 0, no coplanar overlap).
  - [2]
    - **id**: truth-r3-2
    - **severity**: major
    - **title**: Flyover pits (look-r2-5) remain at 41 motorway bridges in the fine city bake outside the small lidar box; not documented
    - **evidence**: py/bridges_out.py reads the raw osm_motorways/overpass_motorways.json and samples the raw 1/3" DEM every 4 m. It finds 72 motorway/link ways tagged bridge=* inside the fine bake (x -8.4..0 km, z -4.3..4.1 km) that are not wholly in LIDAR_BOXES (x -4200..-1900, z -2600..-700). They are still drawn as draped ribbons. For 41 of them the DEM under the bridge drops more than 3 m below the end-node mean, and for 21 more than 6 m. Examples: way 24203887 (I-380 link) 16.1 m at (-4984,-1007); I-280 ways 27651523 and 27945632 11.6 m at (-4915,-945) and (-4313,115); US-101 way 4970206 10.9 m at (-2793,-3917). The I-280/I-380 interchange lies ahead of the d_climb track. terrain.md s.13 marks look-r2-5 as fixed and s.11 has no open question for the remaining bridges.
    - **suggested_fix**: Extend LIDAR_BOXES at least over the fine-bake rect (or all bridge ways seen in the film views), or list the remaining pits as an open question. Gate: no non-decked bridge way in the fine bake with a DEM drop above ~2 m.
  - [3]
    - **id**: truth-r3-3
    - **severity**: minor
    - **title**: Lidar (EPT EPSG:3857, +nadgrids=@null) points shifted 1.6 m by an extra WGS84->NAD83 correction
    - **evidence**: tools/terrain/fetch_sources.py:596 applies wx - WGS84_MINUS_NAD83_E, wz + WGS84_MINUS_NAD83_N to EPT coordinates. The cached ept.json PROJ4 string has +nadgrids=@null, so the source NAD83(2011) positions were carried through without a datum shift (geo_frame.py itself warns that PROJ's default NAD83->WGS84 transformation is null). py/lidar_shift.py takes 61,920 cached class-2 points and compares them with a window of the USGS 1 m DEM tile x55y417 (same 2023 collection, NAD83 UTM, fetched for this check). At the stored coordinates the MAD is 0.0375 m. The best fit is at a shift of (-1.60, -0.15) m with MAD 0.0115 m, which exactly undoes (+1.568, +0.159). Vertical effect on the shipped decks is small (median lidar minus deck 0.003 m stored vs 0.015 m corrected, p95 0.15 m). lidar_decks/SOURCES.json records the assumption as 'x, z (world m, via WGS 84)'.
    - **suggested_fix**: Convert EPT x/y with ll_to_world (no WGS84 shift), re-fetch or re-transform the npz, rebuild, and correct SOURCES.json and terrain.md s.2.
  - [4]
    - **id**: truth-r3-4
    - **severity**: minor
    - **title**: Legacy cinematic (index.html / js/main.js) loses the 39 flyover carriageways: ribbons skipped, decks never drawn
    - **evidence**: js/world/terrain_data.js:79 builds motorways.skip whenever the land-cover file has decks. js/world/world.js:122 (bakeGround, also used by js/main.js) calls buildMotorwayRibbons, which skips those ways (js/world/motorways.js:30-35). buildDeckGeo is called only in js/live/world.js:110 (grep). In the main.js / render.mjs path the I-380/US-101 bridge segments therefore have neither a ribbon nor a deck.
    - **suggested_fix**: Draw the deck item in js/world/world.js too, or apply the skip only where decks are drawn (for example set skip in buildLiveWorld instead of the decoder).
  - [5]
    - **id**: truth-r3-5
    - **severity**: minor
    - **title**: Shipped/doc cemetery area 5.593 km2 is wrong (7.30 km2): extra outer rings of multipolygons subtracted
    - **evidence**: tools/terrain/build_terrain.py:940 does cem_area += a_ if k == 0 else -a_ over join_rings output. The relations have several OUTER rings: Cypress Lawn has 4 (formula gives -0.626 km2), Italian Cemetery 2, Lone Tree 3. py/cem_area.py reproduces the formula exactly (5.593 km2), while the even-odd area of the same 52 elements is 7.299 km2. 5.593 appears in the sfo_landcover.bin header 'cemeteries.area_km2', the check output and the docs. The distance field itself is correct: py/cmp_cem_u.py samples 12,300 points against the union of the raw OSM outlines and finds 0 misclassified beyond 30 m and 0.05 % at 20-30 m.
    - **suggested_fix**: Compute the area from the even-odd polygon (shapely symmetric_difference / unary_union) and update header, check text and docs.
  - [6]
    - **id**: truth-r3-6
    - **severity**: minor
    - **title**: Phone tier (regionC at 1024^2) cemetery outlines are off by up to ~45-60 m; the gate tests only the 2048^2 field
    - **evidence**: js/live/app.js:57 sets low tier region2Res 1024, so regionC is box-halved (terrain_data.js halveRGBA). py/cmp_cem_low.py applies the same halving and bilinear sampling at 117 m texels. Misclassification is 0.68 % at |true d| > 30 m (full resolution 0.00 %), 0.15 % at > 45 m and 0.01 % at > 60 m. p95 |field - true distance| is 37.9 m vs 15.5 m at full resolution. The check_terrain cemetery gate decodes only the full-resolution plane. terrain.md s.4.5 claims crisp edges 'at any texel size'.
    - **suggested_fix**: Keep regionC.A at 2048^2 on the phone (it is one channel), or gate the halved field and document the phone accuracy.
  - [7]
    - **id**: truth-r3-7
    - **severity**: minor
    - **title**: Dam shores: water item edge up to 6.2 m above the drawn mesh within 3 m outside the ring (gate only checks 7-25 m)
    - **evidence**: In py/cmp_dams2.py / dam_bins.py on the 4 m grid of both dam patches, the drawn mesh at step 15 is below the lake level at 40 of 115 points within 0-3 m outside the Lower Crystal Springs ring, up to 6.21 m (low tier 26 points, 3.50 m). San Andreas: 30 of 118 points, 4.84 m (low 2.89 m). The 1 m DEM itself is above the level at every land point 0-10 m from both rings (0 below), so this comes from the 5/6 m lattice and the carved bed, not the data. The water item is the OSM ring polygon at level_y (js/live/app.js:132-133), so its edge hangs over lower drawn ground there. check_terrain's dam-spill gate deliberately starts at 7 m.
    - **suggested_fix**: Snap patch vertices on the ring or clamp ring-adjacent land vertices to >= level, and extend the spill gate to 0-7 m.
  - [8]
    - **id**: truth-r3-8
    - **severity**: minor
    - **title**: LC_VAR within-class variation (x0.4..x1.65) applied to every natural class, measured only for grass/shrub/tree
    - **evidence**: js/shaders/ground.js:457 (and the TSL twin) multiplies 'albedo', which is built from all classes: barren lowland salt pans 0.35, barren upland, marsh, green, and the cemetery turf. js/world/textures.js:136-146 documents a CV measured only on NLCD grass 71, shrub 52 and tree 41-43. My recompute (py/landsat_cv.py, flat-lit, NLCD-pure, clear Landsat 9 SR) gives CV 0.15-0.31 for grass/shrub/tree on San Bruno, Sweeney and Montara, which roughly supports those classes. Nothing supports the other classes, and no src/I tag marks that extension.
    - **suggested_fix**: Apply the factor only to the measured classes' weights (or measure barren, marsh and green CV on the existing Landsat windows) and tag the rest as inferred.
  - [9]
    - **id**: truth-r3-9
    - **severity**: minor
    - **title**: No r3 render or phone-load evidence: no REPORT.md, empty render logs, doc claims the phone artifact was not rebuilt
    - **evidence**: No REPORT.md exists under scratchpad/wf/terrain/r1..r3, although terrain.md s.12/s.13 send dispositions and renders to 'the workflow report'. r3/logs/render_all.log, render_old.log and render_r3a.log are 0 bytes. An r3 phone artifact was built (r3/phone, 15:32; diff -rq shows its js/ and data/terrain identical to HEAD), but there is no load output, and terrain.md:432 says 'the phone artifact was not rebuilt in r3'. My own headless loads of live.html (GLSL) and of that phone artifact (TSL, low tier) could not run: the shared render lock was held continuously by the film chain for more than 40 minutes. The r3 shader edits (fwidth cemetery edge, LC_VAR noise) and the 65k-vertex deck item on the phone are therefore not render-tested by anyone.
    - **suggested_fix**: Before merging, run both renderers headless (SOFTGL) and the phone artifact on the deck and cemetery views, record shader-compile results and stills, and fix the s.10 sentence.
  - [10]
    - **id**: truth-r3-10
    - **severity**: nit
    - **title**: Documented check command fails outside the main checkout (dam gate looks in <worktree>/refs/cache)
    - **evidence**: tools/terrain/check_terrain.mjs:85 defaults to ROOT/refs/cache. Run in a worktree as documented (terrain.md s.1, CLAUDE.md data table: 'node tools/terrain/check_terrain.mjs --bench') it gives 'FAIL | dam crests: EPQS reference and dam patches present', 74/75 passed (4 dam gates skipped). With SFO_CACHE=/home/user/Calc/sfo3d/refs/cache it gives 79/79.
    - **suggested_fix**: Add SFO_CACHE to the documented command, or make the default the absolute cache path the owner prescribes.
  - [11]
    - **id**: truth-r3-11
    - **severity**: nit
    - **title**: 'Sign Hill (South SF)' summit gate measures a San Bruno Mtn ridge point; real Sign Hill not gated
    - **evidence**: build_terrain.py:1082 puts the gate point at (-2700,-6200) = 37.6747 N, 122.4060 W. Sign Hill per Wikipedia is 37.6614 N, 122.4190 W (my frame: (-3842,-4731)), 581 ft/177 m. The gate's box maximum is 354.75 m NAVD88 (DEM y 353.76), which is not Sign Hill. At the real hill: 1/3" max 178.91 m and 1" max 176.07 m NAVD88. The drawn peak at step 15 is y 169.56 (js/peak_scan.mjs): -5.5 m vs 1", -8.4 m vs 1/3". height() max is y 172.71.
    - **suggested_fix**: Use the real Sign Hill position (and the 1/3" reference where it covers).
  - [12]
    - **id**: truth-r3-12
    - **severity**: nit
    - **title**: Stale or inaccurate statements in docs and headers
    - **evidence**: (a) terrain.md:202 and :397 say 'height() === GROUND_Y everywhere in F'. js/flat_dump.mjs finds 713 of 105,772 F lattice points (0.07 km2) with height() <= 0 (NAIP water early return, js/world/terrain.js:340). The floorAt comment acknowledges this. (b) The js/world/terrain.js header (lines 15-17) and the terrain_data.js comment describe regionC without the r3 cemetery channel A. (c) terrain.md:473 says an attic query 'reproduces it on any Overpass instance'; the OSM wiki lists dresel.systems (used for landuse and cemeteries) with attic data 'no'. (d) The deck item adds 65,512 vertices / 32,756 shadow-casting triangles on every tier (js/deckgeo.mjs), not counted in the documented low-tier 272,731 / <=276k budget. (e) 20 deck samples in 17 decks sit within 0.15 m of the drawn ground at ramp tails and at-grade ends (coplanar with the terrain), and the decks carry no lane markings while the adjacent ribbons do (decks.js uses plain MW_ASPHALT).
    - **suggested_fix**: Correct the sentences, add regionC.A to both headers, count the deck vertices in the phone budget, and add a polygon offset or lift the at-grade deck tails.
- **checked**: Worktree detached at wf/terrain-r3 (ca0d961). Scripts and outputs are in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rev3t/{py,js,out}. I wrote my own world frame (GRS80 ENU at the NASR ARP).

SOURCES and licences, pages fetched 27 Nov 2026:
- USGS copyrights page: public-domain sentence matches.
- AWS Registry usgs-lidar: 'US Government Public Domain'.
- OSM wiki Overpass instances: the dresel and VK Maps policy quotes match verbatim.
- NLCD 2021 page: CC0 and doi 10.5066/P9JZ7AO3.
- Landsat FAQ: public domain, credit requested.
- sha256 of every cached tif, npz and json matches its SOURCES.json.
- Both 1 m DEM windows re-read from the USGS COG: max |diff| 0.0 and identical transforms.
- 4 EPQS points re-queried: identical values.
- 1 m tile FGDC metadata confirms NAVD88, NAD83 and lidar dates 2023-09-05..12-11.

Reproducibility: build_terrain.py in my worktree reproduces both .bin files byte for byte (sha 7649c5c4..., b890a7b6...).

Tests:
- check_terrain --bench: 79/79 with SFO_CACHE (74/75 without).
- test_c3: 40/40.
- test_geo_frame: pass.
- invariants at step 30 (2026-11-07 18:00-18:40Z): no vert.ground, vert.below or vert.water events; vert.float.other_airfield 427 frames, the same as the implementer.

Heights: 420 random land points (my own land rule) plus 14 summits, height() and the drawn meshes against my bilinear read of the raw tiles.
- r0: rms 0.66 m vs 1/3" (p50 0.03).
- r1: rms 1.23 m vs 1" (p50 0.15).
- r2: rms 5.14 m vs 1" (max 21.9).
- Drawn mesh at step 15: 0.47 / 3.59 / 13.2 m rms.
- Drawn mesh at step 30: 1.11 / 7.61 / 32.3 m rms.
- Summits: San Bruno, Sweeney, Davidson, Montara, Tamalpais, Diablo, Grizzly, Vollmer, Mission, Twin Peaks and Sutro match the documented tolerances. The drawn peaks are within 6 m on both tiers, apart from Sign Hill (finding 11).

Land cover: 432 texels. Every share (tree, shrub, grass, green, barren split, marsh, developed) equals my own 3x3 nearest-NLCD recompute within 1/255 (developed within 0.006).

Flat zone: 105,059 of 105,772 F points are exactly 3.000. The raw ground in F is -7.25..+6.06 m from 3.

Shoreline: 3,000 points in the NAIP coverage, 0 mismatches with data/sfo_shore.js and 0 land points drawn below the plane.

Lakes: all 6 levels re-derived from the raw DEM and matching. Dam patches match my 1 m read within 3.4 cm, and the crests hold water in the 1 m data.

Vertical datum: NOAA MSL-NAVD88 per station, GEOID18 -32.638, 3DEP minus NASR at the runway ends (mean -0.132 m) and the Hayward ARP ground all re-derived.

Decks:
- 92 % of samples are matched by class-17 points: p50 -0.003 m, p95 0.15 m.
- Stacked clearance is at least 5.19 m.
- All 29 elevated ends meet another deck within 0.11 m.
- No intersection with any 3-D asset footprint.

Cemetery field at full resolution is exact beyond 30 m. Landsat CV recomputed.

Not done: the browser render and shader-compile probes (lock starvation, finding 9) and the stand/bridge checks (their tools read the cache inside the worktree only; the terrain branch does not touch that data).
