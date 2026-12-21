# terrain: impl:terrain  (journal wf_02c4cfdc-9eb)

- **branch**: wf/terrain-r1b
- **commit**: 27abb33
- **summary**: I could not write /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/REPORT.md: the harness blocks subagents from writing report files. The report content is below instead. Since the owner is on mobile and can't download, please show the side-by-side images inline rather than as file links.

**Branch wf/terrain-r1b, head 27abb33.** It starts from wf/terrain-r1 (e261385) and adds 3 commits; base is e3218d6. 30 files changed against e3218d6. Nothing is pushed and nothing uncommitted is wanted (only the untracked node_modules symlink remains).

**1. What changed**
- **r1 (8 commits from the stopped implementer):** reviewed against plan.md and kept. Contents:
  - tools/terrain/fetch_sources.py: 3DEP crops with bounds snapped to the tile pixel grid (0 seam pixels), NLCD over the MRLC WCS service, OSM motorways, and a `--check` mode.
  - tools/terrain/build_terrain.py: three height rings (10/30/120 m), Bay-water rule, flat-zone weight, land-cover planes, OSM freeway plane, measured palette.
  - tools/terrain/naip_palette.py, check_terrain.mjs, lake_views.mjs.
  - js/world/terrain_data.js plus a rewrite of js/world/terrain.js: blended rings, lake beds, NAIP seawall, flat zone, nested-ring mesh with stitched T-junctions.
  - Both ground shaders: NLCD palette, shore band only next to water, no height gate on urban weight, freeway share, uRegion2.
  - traffic.js: `groundAt`/`floorY`, so aircraft at other airfields stand on real terrain.
  - Reservoir levels from 3DEP, plus Lake Merced as a water item.
  - Phone artifact ships the terrain as .wasm.
  - Docs: docs/research/terrain.md, ATTRIBUTION, about box, CLAUDE.md.
- **r1b commit 7817e8a (fixes):**
  - City bakes in both renderers (GLSL `urbanBlockCentre`, TSL `makeBlockCentre`) now read the NLCD developed weight once per block, at the block centre. Before, the per-pixel test cut blocks into wedge-shaped half slabs.
  - Removed the hashed commercial zones (6 % of 1.1 km zones). They drew whole commercial districts over NLCD 22/23 housing, against the data.
  - Data is now reproducible: build_terrain wrote the build day into the header, so a rebuild changed both sha256. `generated` is now the newest input retrieval date.
  - Header licence strings are no longer cut off at 160 characters.
  - Ring, flat and land-cover payloads are byte-identical to r1.
  - Fixed the palette comment in js/live/world.js.
- **r1b commit b460a61:** measured class-24 shares added to the class-24 open question.
- **r1b commit 27abb33:** verification notes added to terrain.md.

**2. Sources:** all re-hashed by `fetch_sources.py --check` and all OK.
- USGS 3DEP 1/3″ and 1″ DEMs: public domain.
- NLCD 2021, doi:10.5066/P9JZ7AO3: CC0.
- OSM motorways and Lake Merced: ODbL.
- FHWA lane and shoulder widths.
- Landsat 9 surface reflectance and NAIP 2024: measurement only.
- NOAA datums, FAA AC 150/5300-18C and NASR.
- Licence pages and URLs are in terrain.md §2 and SOURCES.json.

**3. Owner decisions 1–8 are applied and recorded in terrain.md §8.**
- Decision 7: re-running lake_views.mjs shows no inland lake in the climb, approach or near blend views. The Crystal Springs view sees two Newark salt ponds 26–28 km away and two small ponds at 15–20 km (about 8 px); these stay land.

**4. Numbers, before (procedural) → after, in m:**

| Place | Before | After |
|---|---|---|
| San Bruno Crestmoor | 191.9 | 12.1 |
| San Bruno El Camino | 77.1 | 2.9 |
| d_climb ground at u = 1 | 209.2 | 6.2 |
| Sign Hill | 81.8 | 312.5 |
| Mt Tamalpais | 30.6 | 774.0 |
| Kings Mtn | 258.5 | 635.1 |

- Mesh build time: step 15 went from 4.01 s to 0.46 s; step 30 from 1.46 s to 0.59 s.
- `height()` costs 0.18 µs per call, down from about 5.5 µs.
- Vertex counts: high 742k, low 250k.

**5. Checks on the branch head**

| Check | Result |
|---|---|
| check_terrain --bench | 40/40 |
| run_gates.sh | all pass, including env-14 (lakes ≥ 95 % visible at steps 15 and 30) |
| check_als_placement | PASS |
| sat/check.py and check_bridges.py | 0 issues; 41 warnings, same as before |
| Reproducibility | rebuild matches sha256; build_reservoirs and naip_palette reproduce their outputs |
| GLSL compile (old renderer) | all 5 programs compile |
| Invariants | r1 run used, since traffic.js and the terrain payload are unchanged: vert.* 0 |

**6. Renders:** 17 named views each, before and after, saved as r1/before_*.png, after_*.png and side-by-side cmp_*.png. I looked at all of them.
- San Bruno and South SF now sit at sea level with houses, where before they were beige dunes.
- San Bruno Mountain, Sweeney Ridge, Montara and the East Bay hills are real.
- Lakes are full to their shores.
- No seams and no cliff at the airport edge; the LTP garages and AirTrain sit on the flat zone.
- Airport views are unchanged apart from the horizon.
- The low tier works.
- The remaining slabs are NLCD class 24 (Tanforan, South SF industrial).
- Dark patches along US-101/I-380 are freeway cut and fill slopes facing away from the 16° sun (N·L ≤ 0, measured). They are not a bug.
- Phone artifact (built to wf/terrain/phone2) loads headless: terrain .wasm files served with HTTP 200, 250,151 vertices, test card shows terrain load/mesh 306/324 ms, no page errors. The screenshot timed out at about 0.1 fps on SwiftShader.

**7. Deviations from the plan:** r1's deviations are listed in terrain.md §9. r1b adds the commercial rule described above.

**8. Process incidents**
- The shared render lock was deadlocked from about 05:35 to 06:30Z by an orphaned http.server from the issues workflow, which had inherited the lock. My attempt to kill it was denied. I reported it to main and it then cleared.
- My scripts now use `flock -o` and port 8813.
- One of my after-render runs ran about 25 minutes without the lock, overlapping my locked run. It was left over after I killed its parent flock. Those images were overwritten by the locked run.
- No adversarial reviewer subagent was run: I have no tool to spawn one here.
- **checks**: 
  - [1]
    - **name**: node tools/terrain/check_terrain.mjs --bench
    - **result**: 40/40 passed (integrity, heights per ring, summits, seams, airport flat zone, blend, shoreline, land cover, mesh cracks, perf: height() 0.177 us, buildMeshes(15) 458 ms)
  - [2]
    - **name**: build_terrain.py reproducibility
    - **result**: rebuild reproduces both sha256 after the generated-date fix; decoded payloads identical to r1
  - [3]
    - **name**: sh tools/env/run_gates.sh
    - **result**: all pass; test_c3 env-14 40/40 (lakes visible 96-99 % at steps 15 and 30)
  - [4]
    - **name**: node tools/env/check_als_placement.mjs
    - **result**: PASS
  - [5]
    - **name**: python3 tools/sat/check.py / check_bridges.py
    - **result**: exit 0, ISSUES 0, WARNINGS 41 (same as e3218d6)
  - [6]
    - **name**: fetch_sources.py --check
    - **result**: all cached files match SOURCES.json; 0 nodata/seam pixels in both DEM crops
  - [7]
    - **name**: build_reservoirs.py / naip_palette.py rerun
    - **result**: reservoirs_data.js and palette.json reproduced byte for byte
  - [8]
    - **name**: GLSL compile (old renderer, headless Chromium)
    - **result**: ground, bake_apt, bake_aux, bake_city, bake_cityfar all compile
  - [9]
    - **name**: invariants.mjs (r1 run, 40-min window)
    - **result**: vert.ground/vert.below 0; air.vacc 155->191 frames and vert.float.other_airfield 386->429 (GA near Hayward/Oakland, terrain floor); traffic.js unchanged in r1b
  - [10]
    - **name**: before/after renders (17 views each)
    - **result**: all rendered and inspected; cmp_*.png montages in r1/
  - [11]
    - **name**: phone artifact build + headless load
    - **result**: built to wf/terrain/phone2/pub (84 MB, terrain .wasm 2.4 + 3.2 MB); loads with no page errors, terrain 306/324 ms; screenshot timed out on SwiftShader
- **open_questions**: 
  - I could not write REPORT.md: the harness forbids subagent report files. Its content is in this summary.
  - No adversarial reviewer subagent was run, because no agent-spawning tool is available in this session.
  - The palette was calibrated on Landsat 9 surface reflectance. That goes beyond the owner's 'measure on NAIP' wording, because NAIP digital numbers are not reflectance.
  - NLCD class 24 mixes row houses with commercial land, so Daly City (15 %) and the Sunset draw commercial slabs. OSM landuse (ODbL) could split them, but there is no owner decision on a second OSM layer.
  - The measured hill albedos are about 2x darker relative to the inferred airfield bake (0.355) than in the Landsat scene, and class 21 (cemeteries, parks) draws dark olive. Either the palette or the procedural albedos may be off.
  - Freeway albedo stays at 0.17 (inferred); the measurement was inconclusive.
  - Sea-level rise since the NOAA 1983-2001 epoch is not verified; the water plane may sit a few centimetres low.
  - The OSM motorways came from the maps.mail.ru Overpass mirror (current state 2026-11-13 17:38-18:42Z), because overpass-api.de reset connections.
  - Pilarcitos and the East Bay reservoirs stay land (owner decision 7). Two 0.06/0.14 km2 ponds about 8 px wide are visible in the Crystal Springs view.
  - On the shared render lock: a leaked server from the issues workflow held it for about 55 minutes. Every agent should use flock -o, or close the lock fd before starting background servers.
- **renders**: 
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_climb_look_2496_252_1539_120_5_13_222_5_42.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_climb_look_3233_368_1918_104_5_15_270_42.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_climb_look_1747_144_1170_136_5_11_175_42.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_climb_view_overview.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_bay_look_15227_814_6026_233_3_5_5_147_5_40.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_bay_look_8838_441_3508_202_9_3_132_5_40.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_bay_look_8838_441_3508_110_3_400_40.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_bay_view_overview.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_blend_look_2250_10_1900_250_20_600_50.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_blend_look_2700_5_480_240_15_900_50.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_blend_look_4400_140_2400_90_20_2500_50.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_blend_look_3400_90_13500_300_25_3000_50.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_blend_tower.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_blend_gate_B26_60_1_14.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_blend_hold_12.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_low_look_2496_252_1539_120_5_13_222_5_42.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/terrain/r1/cmp_low_view_overview.png
- **dispositions**: 
  - [1]
    - **id**: r1-terrain-runtime-and-tools
    - **action**: kept
    - **reason**: Reviewed against plan.md. Code is sound; all gates pass and the data reproduces.
  - [2]
    - **id**: r1-commercial-hash-zones
    - **action**: fixed
    - **reason**: Hashed 6 % commercial zones contradicted NLCD 22/23. Removed; commercial now means NLCD 24 only (7817e8a).
  - [3]
    - **id**: r1-commercial-per-pixel-wedges
    - **action**: fixed
    - **reason**: The developed weight is now read once per block, at the block centre, in GLSL and TSL (7817e8a).
  - [4]
    - **id**: r1-data-not-reproducible
    - **action**: fixed
    - **reason**: The header's generated field was the build date. It is now the newest input retrieval date, and a rebuild matches sha256 (7817e8a).
  - [5]
    - **id**: r1-header-licence-truncation
    - **action**: fixed
    - **reason**: Full licence strings are now kept in the bin headers (7817e8a).
  - [6]
    - **id**: plan-5.2-renders
    - **action**: completed
    - **reason**: 17 views rendered before (e3218d6) and after (head) and inspected; the earlier round had only climb and partial bay.
  - [7]
    - **id**: phone-artifact
    - **action**: completed
    - **reason**: Built with phone_artifact.sh into scratch and loaded headless once with no errors.
  - [8]
    - **id**: dark-freeway-patches
    - **action**: no_change_needed
    - **reason**: Measured as 3DEP cut and fill slopes facing away from the low sun (N.L <= 0). The shading is physically right.
