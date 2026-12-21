# issues: review:issues:truth:r2  (journal wf_3a5948ab-d03)

- **findings**: 
  - [1]
    - **id**: rv2-truth-1
    - **severity**: major
    - **title**: The film assembly grade adds a green cast to neutrals and sky, the direction of the 'olive' flaw that item D fixes
    - **evidence**: assemble_track.py:23 applies `eq=contrast=1.04:saturation=1.06` to every shot. With the pipeline's own ffmpeg (6.1.1), eq with saturation != 1 maps neutral chroma 128 to 127 on both U and V. Test: lavfi grey 0x808080 yuv420p; `eq=saturation=1.06` gives U 127 / V 127, `null` and `eq=contrast=1.04` give 128 / 128. I ran synthetic sRGB patches through record3's exact encode, then the assemble per-shot chain (crf 18, bt709 tags), then a BT.709 decode (script /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rv2r/pipe/tint.py). Results: (128,128,128)->(125,128,125); (60,60,60)->(54,57,54); (200,200,200)->(200,202,199); asphalt (154,141,126)->(153,141,123). The record3 encode alone stays within 1 level. On the 24 r2c frames r2/r2c_dep/fseq_d_roll_0_wb_*.png (script /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rv2r/pipe/cmp.py): the shot mp4 decoded as BT.709 vs the PNGs has mean |d| 0.77, p99 4, signed (+0.13,+0.06,+0.11), so the encode itself is fine. After the film grade: mean |d| 2.46, signed (-1.69,+0.61,-1.74). Near-neutral pixels go from Duv +0.0043 to +0.0069. Sky top rows go from (204.5,215.5,223.3) Duv +0.0055 to (203.9,217.9,223.9) Duv +0.0069. README.md:32 keeps the grade as 'an output grade outside the engine'; the pipeline tests only checked the record3 encode, never neutrals through the eq.
    - **suggested_fix**: Drop saturation from eq (keep contrast if wanted), or do the saturation with an explicitly rounded lutyuv around 128, or grade in RGB. Add a neutral-patch row (128/60/200 grey through the full record3 + assemble chain, |R-G|,|B-G| <= 1) to the pipeline test, and record the measured tint in the README.
  - [2]
    - **id**: rv2-truth-2
    - **severity**: major
    - **title**: 777 fin from behind: the C1 pass (sat ratio 0.739) was measured on a different aircraft pose; in the film-config d_roll_0 frame the fin is still a cream/grey blade (ratio ~0.11)
    - **evidence**: The doc's A/B (environment_impl.md:1236, r2/r2b_ab/metrics_ab_d_roll_0.json) is measured on r2/r2b_ab/ab_d_roll_0_r2.png. In that frame the 777 is ~30 deg yawed to the camera, a rear-quarter view with the fin side visible. The r2c film-config still r2/r2c_dep/d_roll_0.png (wb=scene, aod 0.0405; log_dep.json: cam (1649,18,566.3), aircraft (1534.6,10,575.9) hdg -100.2) is directly behind. I masked the fin with a hand polygon (x 995-1022, y 362-585). Mean (177,173,170), HSV sat 0.041, hue 27 deg. Upper half (218,209,196): cream. The side-view fin in r2c_dep/d_gearup_0.png measures (129,177,212), sat 0.388, hue 206 deg. Ratio 0.11 against the plan's >= 0.6, hue off by ~180 deg. So the look-r1-look-1 'cream blade' persists in the film. CPU shader test (/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rv2r/fin_cpu.mjs, sky_model.js skyRadianceCPU/modelLight at the logged geometry): incidence 82.7 deg; the mirror direction is az 252.5, el 2.7-5.4, 15-16 deg from the Sun; Schlick F 0.53; the coat reflection is 96% of the upper fin's radiance. The cream fin is therefore what the model predicts for this into-sun shot, plausibly physical, but nothing verifies it against a photograph. Root cause per the implementer's own A/B numbers: the base lobe (r1) moves sat 0.12->0.22 and the below-horizon environment (r2) 0.22->0.35; the normal flip is negligible (r2_oldnorm 0.338 vs 0.351). The doc's '0.465 / 0.463 ... base-lobe and old-normal variants' mislabels the data: 0.463 is r2_oldmat, and r2_oldnorm is 0.712.
    - **suggested_fix**: Re-measure C1 on the film's actual d_roll frames, not the A/B harness pose, and correct environment_impl.md:1236. Either show with a reference photo (open licence) that a 777 fin seen from behind into a low sun reads pale, and close C1 as physical, or change the shot (camera/time) and mark the into-sun residual as an open question for the owner.
  - [3]
    - **id**: rv2-truth-3
    - **severity**: major
    - **title**: Yard spur still ends in mid-air visually: five track beams stop 12 m above grade at the wall of a building that is not modelled
    - **evidence**: Own check (/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rv2r/yard_ends.py, my own WGS84->NAD83(2011) Helmert + ENU conversion of osm_map_west.xml) on the shipped LOD0 tiles. The deck covers OSM yard tracks 411477432/429/433, 941984168 and 411477431 to 0.74-0.86 m short of OSM building 155878480's north wall, deck top y 15.2 (12.2 m above GROUND_Y). The ends are supported: my own all-pairs geodesic overhang gives a 2.06 m max at (-2136.2,-556.2), and verify_landside rerun gives yard_spur 1.56 m. But the receiving facility is absent. A NAIP 2024 overlay (/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rv2r/naip_yard.png, measurement only) shows the facility roof with the tracks entering it. The r2c render r2/r2c_arr/at_spur_air.png shows the fan cut square in front of bare sand. OSM gives building:levels=3, and the tracks need at least ~13 m of building at that wall. landside_airtrain.py:756 says 'not modelled: no height source'. The original A1 film flaw (guideway ending in mid-air at the spur) is therefore only converted into a supported end facing nothing; trains would run into empty air.
    - **suggested_fix**: Keep the owner question open, but do not close A1. Either get the owner's go for a height method (NAIP shadow calibrated on DOF 1A roofs, or OSM levels x storey height, tagged inf) and model 155878480 with a portal at deck level, or explicitly accept the visible end in the film dispositions.
  - [4]
    - **id**: rv2-truth-4
    - **severity**: major
    - **title**: United base massing: the Voronoi part extents contradict the roof sections visible on NAIP, and the new buildings are plain white boxes, so the 'placeholder hangar' look persists
    - **evidence**: Own DOF parse of DOF.CSV (WGS 84 per the DOF_README 05-21-2026 I re-fetched) plus own OSM conversion. The 13 BLDG points, their AGL values and footprints match north_field.json, and parapet tops = 3 + AGL exactly (e.g. 35.61 for 06-035303's 107 ft), so the heights are right. The part EXTENTS are Voronoi cells (north_field_extract.py:13,89). The 107-ft point's cell is 13,825 m2 (near MAX_PART_M2 15,000), a 32.6-m block with diagonal step walls. On NAIP (/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rv2r/nf_naip_b15.png) the Voronoi boundaries run diagonally across rectangular roof sections, sawtooth roofs and a dark lower roof. The observed roof breaks are available for measurement but were not used, as the r1b open question #3 itself proposed ('each NAIP roof section that contains a DOF point'). The renders r2/r2c_arr/nf_base_air.jpg and r2/r2c_dep2/d_gearup_100.png show B15 as a white diagonal-cut wedge. All nf_* units and the MOC film-facing faces (ENE/SSE, kept plain by design) read as featureless primer-white boxes, the B complaint, now in more places.
    - **suggested_fix**: Split the footprints along NAIP-observed roof sections (obs), give each section the DOF top only where a point lies on it, and leave the others as the open owner question. Do not let one point's height fill a Voronoi cell. Get the owner's decision on question #3 before shipping; until then list B as not fixed for the films.
  - [5]
    - **id**: rv2-truth-5
    - **severity**: minor
    - **title**: The film end card lacks the OpenStreetMap ODbL notice and the AERONET acknowledgement for the new film content
    - **evidence**: cards_track.mjs:31 credits only ADSB.lol/adsb.fi, Virtual Radar Server and NOAA/NWS. r2/r2c put OSM-derived geometry into the films: yard track beams, LTP corner columns and platform clips, and the nf_* footprints (osm_films.json, north_field.json). ODbL requires a produced-work notice. docs/ATTRIBUTION.md (new AERONET row) states that 'the film credits should carry "Aerosol: AERONET NASA_Ames site, PIs ..."'. I re-fetched the AERONET data-usage page: public domain, the PI 'is entitled to be informed of any other use'.
    - **suggested_fix**: Add '(c) OpenStreetMap contributors, ODbL', 'FAA DOF', 'USDA NAIP (measurement)' and the AERONET/PI line to the end card. Keep the PI-notification item as an owner open question.
  - [6]
    - **id**: rv2-truth-6
    - **severity**: minor
    - **title**: Full camera white balance (adaptation degree 1 at Sun el 11 deg) is an unsourced key look decision applied to every film shot
    - **evidence**: white_balance.js:26 (WB_EL [-2,5], tagged I) plus make_shots3.py (WB='scene' for all shots). Own recomputation (/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rv2r/wbcheck.mjs, CIE 1931 CMF from the cached Bruneton constants.h) reproduces the doc: scene white 5453 K / Duv +0.0008 at 23:56Z with the film Mie (doc 5440 K), beam 4164 K, sky 10692 K. The grey card goes from (1.140,0.974,0.843) to neutral. So the films now neutralise the late-afternoon warmth completely. Whether a camera or eye would (versus a partial or daylight preset) is not sourced, and the owner has not decided it.
    - **suggested_fix**: Put the WB degree to the owner as an explicit look decision (or cite a camera AWB behaviour source), and tag the degree in shots3.json.
  - [7]
    - **id**: rv2-truth-7
    - **severity**: minor
    - **title**: The sky gates do not test the film configuration; A-WB is tautological
    - **evidence**: test_sky.mjs:315 evaluates A-SKYREF at the default Mie 21e-6 only, while the films run Mie 3.068e-5 (AOD 0.0405) with wb=scene. Four directions are still gated on their own measured value + 0.0002. A-WB only checks that wbMatrix maps its own input white to neutral, which holds by construction. I ran test_sky.mjs (185/185 PASS) and run_gates.sh (all PASS); none of them exercises the shipped film setting.
    - **suggested_fix**: Add an A-SKYREF pass at mieFromAod(0.0405), the film Sun, and a WB-on display check (e.g. the anti-solar el 1-3 deg sky hue/sat after WB + AgX) with recorded targets.
  - [8]
    - **id**: rv2-truth-8
    - **severity**: minor
    - **title**: LTP terminus tracks carry no running pads or guide rails (pre-existing)
    - **evidence**: Own exact xz distance from OSM monorail centrelines to the union of running_pad/guide_rail triangles (/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rv2r/align2.py, align3.py). Main lines match: median 0.00-0.15 m. But OSM 1086806517, 1090178810, 1086806518 and 1090178809 (the LTP approach and station tracks, x -2214..-2169, z -1823..-1752) are 17-77 m from any pad, though fully on deck. lsu_airtrain_-6_-5.glb has pads only at z -1753.5..-1681.1, identical in e3218d6. The terminus the films show (d_gearup u=1) is a bare slab.
    - **suggested_fix**: Extend the running pads and guide rails along the OSM station tracks to the deck end.
  - [9]
    - **id**: rv2-truth-9
    - **severity**: minor
    - **title**: The pipeline copies that run_track.sh uses are stale versus the committed tools
    - **evidence**: scratchpad track/run_track.sh:14 runs $T/record3.mjs with $T/shots3.json. Those scratchpad copies differ from the committed sfo3d/tools/trailer/track versions: record3.mjs (137 diff lines), assemble_track.py (21), make_shots3.py (20), shots3.json (236). The stale copies have no aod/wb, GPU guard, exact start or BT.709 tags. The committed shots3.json regenerates byte-identically from make_shots3.py (checked), and replay packs exist for all new offsets.
    - **suggested_fix**: Before the held 1080p render, copy the committed tools into the track dir (or point run_track.sh at the repo copies) and diff them.
  - [10]
    - **id**: rv2-truth-10
    - **severity**: nit
    - **title**: verify_landside.py crashes at the end on a clean checkout
    - **evidence**: verify_landside.py:1174 opens out/buildings3d/landside_verify.json without creating the directory. My first run failed with FileNotFoundError after 8 min 06 s. Rerun with the directory created: 232 checks, 0 failed (overhang max 2.29 m, ltp_terminus 1.0, yard_spur 1.56, 0 spans over 62 m), which reproduces the doc.
    - **suggested_fix**: os.makedirs(os.path.dirname(out), exist_ok=True) before writing.
  - [11]
    - **id**: rv2-truth-11
    - **severity**: nit
    - **title**: The old renderer was changed although the docs call it an accepted, frozen divergence
    - **evidence**: js/shaders/env.js ENV_FS below-horizon branch changed (r2), while common.js:133 and environment_impl.md say the old-renderer sky stays unchanged because live.html and the frozen Lite path use it. Uniforms are declared (uFog via common, uRefPos), so it compiles; the statement is inconsistent.
    - **suggested_fix**: Either revert the ENV_FS change or state in the D4 note that the old renderer's below-horizon IBL was changed too.
- **checked**: Worktree detached at wf/issues-r2c (6f977b0). Own scripts are in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/rv2r/.

Sources:
- sha256 of every cited cache file matches its SOURCES.json: aeronet html; osm_films west/north/moc; JCGT paper + json; Bruneton LICENSE, constants.h, demo.cc, model.cc, model.h, functions.glsl; GPL FAQ.
- Re-fetched and verified these pages: OSM copyright (ODbL), AERONET data-usage (public domain + PI terms), FAA DOF_README 05-21-2026 (WGS 84 horizontal datum, so north_field_extract's wgs84_to_world is right; my first NAD83 assumption was wrong).
- Shipped BSD-3 text equals the cached LICENSE body.
- AERONET: own parser gives 11 points, median AOD550 0.04050 (0.0401 with 500/675 log-log), Mie 3.07e-5.

Numbers:
- Own pyproj ITRF2020->NAD83(2011)@2026.73 + ENU reproduces dE 1.568 / dN -0.159. The LTP corner columns are 0.00 m from the OSM building:part centroids (1.48-1.50 m square, y 3.0-16.62).
- Own all-pairs geodesic overhang on the shipped LOD0 tiles: LTP <= ~1 m, yard max 2.06 m, no islands. Yard beams end 0.74-0.86 m short of the OSM wall at y 15.2.
- OSM main-line centrelines vs running pads: median 0.00-0.15 m.
- LTP deck 15.2-15.3 m above grade = 50 ft [pub].
- NAIP overlays of LTP, yard, MOC, Superbay and B15 (measurement only).
- nf_* footprints: 0 m2 outside OSM+0.5 m; parapet = DOF AGL + 3; DOF point matching identical.
- Superbay door leaves: 3,168 m2 per long face at LOD0/1/2.
- WB numbers reproduced.
- mp4 vs PNG decode: shot faithful; film grade tints.

Code read: aircraft.js specularIntensityNode against three r186 setupSpecular (F90 -> 0); facingNormalViewFF; aaRoughness against JCGT Listing 5; sky.js envColor below-horizon + terrain silhouette azimuth convention; renderer3 WB (row-major Matrix3.set, mat3 x vec3, el in scope); CAS clamp; msLUT cache; record3 GPU guard / b3d wait / start assert; old ENV_FS uniforms.

Tests: test_sky 185/185, run_gates all pass, check_winding 23/23, verify_landside 232/0, shots3.json regenerates identically.

Not done:
- No phone_artifact build (free disk 2.5-3.1 GB, ~350 MB build).
- No own browser render; the fin root cause was tested with a CPU shader test plus measurements of the implementer's A/B and r2c stills.
