# issues: impl:issues  (journal wf_02c4cfdc-9eb)

- **branch**: wf/issues-r1b
- **commit**: 559d657ce62872aff1a49c5abca46d27082d8330
- **summary**: I did not write REPORT.md: the harness refuses report .md files from subagents. This summary is the report.

**Main finding (root cause the plan missed):** the v2/v5 films never showed the Blender buildings. They showed the app's first-pass placeholders: plain boxes for the RCC, CAC and Superbay (26, 20 and 34 m) and the first-pass AirTrain deck.
- How it happened: js/three/buildings3d.js loads its groups after page ready, and the 24 landside units stay hidden until the last one is in. three r186 checks each shader compile once per requestAnimationFrame, and record3.mjs's manual rAF starved those checks, so loading never finished.
- Consequence: none of r1's A/B asset work (end bents, LTP columns, Superbay/RCC LOD2, dielectric cladding) could reach a film. r1's own "after" renders also showed placeholders.

**Commits on wf/issues-r1b**, after r1's 850b358, e507ac6 and c5133d3:
- **ccc80e9 (B):** CAC window bands added as geometry at LOD1 (cac_bands1, 184 tris, 0.015 m proud) and LOD2 (0.05 m proud).
  - The bands were only in the LOD0 texture and averaged out beyond ~450 m.
  - New material glass_cac, sRGB 46,58,66 [inf, the texture's glazing tone]; it gets the office night glow.
  - louvre and louvre_blade metalness 0.45 -> 0 (painted, so dielectric).
  - manifest.json now carries landside.airtrain.deck_ends. r1's doc cited it, but it was only in out/.
  - Regenerated data/buildings3d. CAC footprint 4781.6 -> 4788.1 m2.
- **e490270:** record3.mjs waits for the buildings before each shot. B3D_WAIT_S bounds the wait (exit 7 if not ready); B3D=0 skips it. README updated, and its pipe-test numbers corrected.
- **685df38:** the wait now skips the app's drawing and steps one 17-ms frame per tick with 80 ms of real time between ticks.
  - The first version still drew each frame and loaded only 16/24 units in 900 s.
  - Also added ?b3dcompile=view to buildings3d.js: the low tier's compile path on any tier, LOD selection unchanged. record3 sets it.
  - Without the flag, the llvmpipe GPU process reached 11.7 GB and the container memory limit killed it (blank frame).
- **adb73bb:** docs/research/buildings3d.md "Film fix r1b" section. docs/ATTRIBUTION.md Blender-output row now cites GNU GPL FAQ #WhatCaseIsOutputGPL (copy and sha256 in refs/cache/licences/SOURCES.json).
- **559d657:** README warning about GPU memory on close building shots.

**Review of r1:**
- C (one specular layer, flip by triangle winding, NDF anti-aliasing) and D (16-bin spectral sky plus Hillaire multiple scattering, A-SKYREF gate) are sound.
- A and B code is sound. The gaps were the CAC, the missing manifest record, the louvre metalness and the Blender licence row; all are fixed above.

**Renders and how to read them** (960x540, same replays and shot specs, scratchpad wf/issues/r1/):
- before_ = e3218d6 without the wait (what the films showed). beforeW_ = e3218d6 with the wait. after_ = branch head with the wait.
- For the before builds I patched the compile flag into build_before/pub with sed. It is harness-only; the original is at r1b/before_pub_orig.html.
- Every after and beforeW job logged buildings3d done, 24/24 units shown, no failed group. Waits were 6-17 s real (4.2-14.7 s of page clock).

**What the images show:**
- **d_roll:** the white box on the horizon is now the Superbay, with its curved roof end and darker door face, plus the MOC hangars beside it.
- **a_taxi2:** the RCC is a garage with level bands and roof cars, where the films had a white box. The CAC's long face now shows its 4 bands at LOD1; with the same wait, the base build showed a light grid on that face.
- **d_taxi2 and d_gearup:** the garages and the LTP structures appear. The films showed nothing at the LTP.
- **a_td:** a hangar where the films had a box.
- **Spur end close-up:** the yard spur ends on its new end bent.

**Numbers, before -> after:**
- Fin from behind (d_roll u=0): saturation 0.116 -> 0.211, hue 223.6 -> 216.6 deg. Flip pixels 2 -> 0; 24-frame sequence mean 1.0 -> 0.12.
- Sky Duv, mean of 3 sky points: d_lineup 0.0088->0.0075, d_roll 0.0075->0.0069, d_rotate 0.0076->0.0063, a_td 0.0093->0.0076, a_taxi2 0.0081->0.0070, d_gearup 0.0091->0.0082.
- Building box mean sRGB: d_roll Superbay 188,189,180 -> 166,166,161; a_taxi2 RCC 153,150,141 -> 100,96,88.

**Deviations and what is not done:**
- The cause sat in the recorder, so the fix is recorder plus app flag, not only assets.
- D target "Duv <= +0.004" not used: r1 found the reference skies themselves sit higher.
- Buildings with no height source are not modelled.
- Close-up QA stills: only spur_end and spur_end_w (after) are valid. qa_after_ltp_north was killed by the memory limit (GPU process 11.1 GB). The before close-ups (qa_before_*) were not completed.
- d_roll fin variants were skipped (FINVAR=0) after an earlier out-of-memory crash.
- beforeW d_roll is not comparable: the replay put the tracked aircraft 65 m back (still taxiing) at the same time; the after run matched before_.
- The repo keeps an untracked node_modules symlink, created on 13 Nov.
- **checks**: 
  - [1]
    - **name**: verify_landside (branch head)
    - **result**: 212 checks, 0 failed. Deck-end gate: 0 overhang ends > 3.5 m, worst 3.41 m; the listed RCC-west residual of 7.0 m is unchanged
  - [2]
    - **name**: b3d_integrate
    - **result**: rc 1 with the same 7 pre-existing conflicts as e3218d6, list unchanged; 14 notes. CAC footprint +6.5 m2 from the LOD2 bands
  - [3]
    - **name**: b3d_lod2_check
    - **result**: 47 units, 0 flagged
  - [4]
    - **name**: tools/env/run_gates.sh
    - **result**: 181/181 PASS (plus review r2 23/23 and close-out r3 37/37)
  - [5]
    - **name**: tools/models/check_winding.mjs
    - **result**: all 23 models >= 0.999
  - [6]
    - **name**: tools/sat/check.py and check_bridges.py
    - **result**: 0 issues, 41 warnings (unchanged, not touched)
  - [7]
    - **name**: film pipe test (BT.709 tags)
    - **result**: 1.2 mean / 3 max levels with record3's exact flags (old BT.601 untagged: 4.6 / 12)
  - [8]
    - **name**: recorder buildings wait
    - **result**: all 11 after/beforeW jobs: done, 24/24 landside units shown, failed none, 6-17 s real. Earlier versions: drawing during the wait gave 16/24 units in 900 s; no compile flag gave a GPU OOM at 11.7 GB (blank d_lineup)
  - [9]
    - **name**: GPU-process memory with b3dcompile=view
    - **result**: film shots peak 8.3 GB (d_gearup). Close-up QA view 150 m from the LTP station: 11.1 GB, killed by the container memory limit
  - [10]
    - **name**: C fin from behind, d_roll u=0 (before_ -> after_)
    - **result**: saturation 0.116 -> 0.211; hue 223.6 -> 216.6 deg; flip px 2 -> 0; sequence flip px mean 1.0 -> 0.12; behind/side saturation ratio 0.349 -> 0.414
  - [11]
    - **name**: D sky Duv, mean of 3 points (before_ -> after_)
    - **result**: d_lineup 0.0088->0.0075, d_roll 0.0075->0.0069, d_rotate 0.0076->0.0063, a_td 0.0093->0.0076, a_taxi2 0.0081->0.0070, d_gearup 0.0091->0.0082
  - [12]
    - **name**: B box mean sRGB (before_ -> after_)
    - **result**: d_roll Superbay 188,189,180 -> 166,166,161; a_taxi2 RCC 153,150,141 -> 100,96,88; a_taxi2 CAC 173,163,148 -> 148,141,128 (beforeW 154,146,131)
- **open_questions**: 
  - AirTrain maintenance facility (OSM way 155878480, building=yes, levels=3, about 3,610 m2): the yard spur now ends on an end bent at its north wall, but the building itself has no FAA DOF point or published height. May I model it with a roof height measured from NAIP 2024 shadows, calibrated on DOF roofs in the same tile (observed, low confidence, about +-1-2 m)? Or can you supply a height source (drawing, elevation, or a photo with scale)?
  - LTP AirTrain station enclosed body (OSM way 663272148, building=transportation, levels=5, min_level=3): the north end now stands on the four observed corner columns (OSM 1443984242..245), but the enclosed body has no height source. Is a NAIP-shadow roof height acceptable, or can you give a source for the station roof height?
  - United maintenance base around the MOC (not modelled): Building 15 (OSM 43677953, DOF tops 107..36 ft at 9 points), Building 84 (155794272, DOF 79 ft), 112582351, Technical Operations (544557455, DOF 60 ft x2), ParkSFO (389687735, DOF 92 ft), USCG hangar (155793242, DOF 60 ft), and 155793241 / 156006993 / 155792911 (no DOF). Each NAIP roof section that contains a DOF point would take that DOF top. For the other sections, choose (a) OSM levels x 4.5 m [inf], (b) NAIP-shadow heights [obs, low], or (c) leave them out.
  - United MOC hangar door face (WSW long face): door count, sizes and colour cannot be measured on NAIP. Is there an openly licensed photo of it, or do we keep the face plain?
  - MOC barrel-vault hangar heights (14 / 24 m) are still placeholders [unk]: can you supply a source?
  - Sky colour (D): references put the displayed sky at Duv +0.005..+0.0097, the plan asked for <= +0.004, and after r1 the views still read olive looking east (d_rotate Duv 0.0063). Do you want the physically referenced sky, or a cooler graded look applied as an output grade outside the engine?
  - Integrator: sync the scratchpad track/record3.mjs from the repo (it still equals e3218d6), then re-render every film shot (the old ones show placeholders). Watch the GPU-process size on the shots near buildings (a_pull*, a_dock*, d_gate, d_push*): an LOD0 close-up hit 11.1 GB and was killed.
  - Integrator: the harness is non-deterministic. In beforeW d_roll the tracked aircraft was 65 m behind (still taxiing) at the same simT, while the after run matched before_. Shot framing can drift between runs.
  - Follow-up: the LTP garages seen from 130 m (d_gearup u=1) read as plain light boxes with no visible roof deck or cars at LOD1/LOD2. Worth a look before the climb shots ship.
  - Follow-up (C): the side-view fin saturation measured 0.33 -> 0.51 (d_gearup u=0), but the poses differ between runs, so plan_C's 'side view within dE 3' could not be confirmed. It needs a same-pose check.
- **dispositions**: 
  - [1]
    - **id**: A
    - **action**: fixed (r1) + made visible (r1b)
    - **reason**: r1's end bents and LTP columns pass the gate (worst 3.41 m). The films could not show them until the recorder waited for the buildings3d landside units; deck_ends are now in the manifest
  - [2]
    - **id**: B
    - **action**: fixed
    - **reason**: Root cause: the recorder showed first-pass placeholders; fixed by the wait plus b3dcompile=view. Also added CAC LOD1/LOD2 window bands and dielectric louvres. Renders show the Superbay, RCC and CAC as modelled; the MOC-area buildings without a height source are owner questions
  - [3]
    - **id**: C
    - **action**: kept (r1), verified
    - **reason**: Fin from behind: saturation 0.116 -> 0.211, flip pixels 2 -> 0
  - [4]
    - **id**: D
    - **action**: kept (r1), partly met
    - **reason**: Sky Duv down 0.0006-0.0017 in every view; the plan's <= 0.004 target is not used (it contradicts the references); owner question raised
  - [5]
    - **id**: REPORT.md
    - **action**: not written
    - **reason**: The harness refuses report .md files from subagents; the full report is in this summary
- **renders**: 
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_d_roll_0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_d_roll_50.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_d_roll_100.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_d_lineup_0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_d_gearup_0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_d_gearup_100.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_a_taxi2_0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_a_taxi2_25.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_a_taxi2_50.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_d_taxi2_0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_a_td_0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_a_td_100.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_d_rotate_0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/after_d_rotate_50.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/beforeW_a_taxi2_0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/beforeW_a_td_100.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/beforeW_d_gearup_100.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/beforeW_d_roll_0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/qa_after_spur_end.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1/qa_after_spur_end_w.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1b/cmp_superbay_droll0.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1b/cmp_cac_rcc_taxi2.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1b/fin_before_crop.png
  - /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/issues/r1b/fin_after_crop.png
