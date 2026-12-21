# takeoff: review:truth:r1  (journal wf_4c33986a-dc2)

- **findings**: 
  - [1]
    - **id**: F1
    - **severity**: major
    - **title**: The drawn timeline is not deterministic across sessions, so a chunk resumed mid-shot jumps in position, pitch and brightness, and the probe does not match the render
    - **evidence**: The branch's own determinism check (drift.mjs) exits 1. On the animatic, 19 of 29 shots are more than 2 m from the probe timeline (max 3.86 m f10, 3.82 m f23, 3.62 m f13). On the final-settings measurement chunks: f13 4.81 m, f22 2.86 m.

Lined-up stop at the same pack and T: probe along 105.54 m, animatic 109.05 m, final settings 110.32 m.

Chunk boundary f23 frames 38->39 (two sessions, 1/2x slow motion):
- along-track step 9.33 m against 7.33-7.39 m for the neighbouring frames (+2.0 m);
- pitch 4.563 -> 5.668 deg against +0.25 deg/frame (a +0.86 deg pop).

f15 frames 23->24: -1.2 m step, and mean luma 145.87 -> 149.17 against a trend of about -0.3 per frame (auto-exposure state differs after a resume).

I rendered f22 frames 12-23 at final settings in a fresh session (rv1/A) and compared them with tk/measure f22 0-23, which was rendered in one session:
- drawn pose 0.33 -> 0.17 m apart, gs 0.3 m/s apart;
- aim 0.32 m apart, about a 26 px background jump at 82 px/m;
- luma PSNR 31.7-36.8 dB.

The final plan (MAX_RENDERS 200) splits about 17 moving shots across sessions (f13, f15, f16, f18, f19, f22 x2, f23 x2, f24 at 165|166 right after lift-off, f25, f26 x2, f27, f28, f29), and the memory splits add more.

The README claim 'same pack + same schedule -> the same drawn timeline (verified per item: drawn antenna 0.0 m)' is only checked at stationary gate starts.
    - **suggested_fix**: Resume an item with f0>0 by re-running that shot from its frame 0 with the exact frame and sub-frame schedule, without drawing, instead of 5-s warm-up steps. Alternatively, never split moving shots across sessions.

Gate the final on drift.mjs with a tight tolerance on overlapping test chunks.

Pin exposure per shot: &ev=, or set SFO.R.fixedEV per item from the tooling.
  - [2]
    - **id**: F2
    - **severity**: major
    - **title**: The drawn push-back and take-off deviate from the replay far more than the end card says, and the 'ADS-B' data strip shows display values
    - **evidence**: I compared the raw a28dc8 positions (at their _pt timestamps) with the probe's drawn positions (rv1/events.py, rv1/drawn_vs_raw.py).

Push-back (f05):
- Raw: the aircraft has moved 5 m by T 234.1 and 13 m by T 239.3.
- Drawn: first motion at T 251.25, about 19 s late; the two are 36.7 m apart at T 253.
- Between T 298 and 316 the drawn path zig-zags: z -83.7 to -102.4 against raw -91.6 to -93.5, heading 91.6->116.4->67.4->87.5 deg against raw 95.6->87.2.
- The yaw wobble is visible in animatic f05 frames 25-32 (rv1/f05_wobble.jpg).

Line-up:
- Raw: stopped at along 92.4 m by T 1787.5.
- Drawn: keeps creeping (4.0 kt at T 1789.9) and holds at 105.5 m, 13 m further down the runway.

Brake release:
- Raw: gs 0.1 kt at 1801.2, 0.9 kt at 1803.1; a constant-acceleration fit gives t0 about 1801.0.
- Drawn roll start: 1806.75.

Mid-roll the drawn aircraft is behind the recorded positions by up to 66.6 m (f15, T 1819.5, about 1.9 s): 42-67 m through f14-f18, still 15 m at lift-off.

Drawn GS exceeds the ADS-B-reported GS by 9-19 kt while it catches up:
- T 1821: 82.7 vs 73.0 kt
- T 1828.9: 129.1 vs 110.1 kt
- T 1838.9: 161.1 vs 152.1 kt

The strip reads 'ADS-B hh:mm:ssZ . GS nnn kt' but takes both values from the display. The end card discloses only 'the roll starts 4.6 s after the raw brake release and catches up by lift-off'.
    - **suggested_fix**: Label the strip as display time and speed, or show the replay's own GS and altitude interpolated at the drawn T.

Extend the end-card note to cover:
- the push drawn about 19 s late and off the recorded path;
- the lined-up position 13 m past the recorded stop;
- the roll up to about 2 s / 67 m behind the recorded positions.

Cut f05 to avoid T 298-318, or reframe it. Report the push zig-zag to the realtime workstream.
  - [3]
    - **id**: F3
    - **severity**: major
    - **title**: The plausibility gate can be broken: whole classes of implausible cameras pass
    - **evidence**: I ran adversarial shots (rv1/adv_shots.py -> rv1/adv_shotlist.json) through check_cameras.mjs.

Passed (should have failed):
- A: a 'tripod' 40 m above the ground. There is no maximum height for ground platforms.
- B: a 'tower' camera hovering 300 m over the 28R threshold. Tower limits are min_agl 0 and min_clearance 0, every /tower/i building is skipped, and nothing ties the camera to the cab.
- C: a camera inside the right GE90 nacelle with tower limits. Engines are not in airframeClear; it reports '6.8 m from the airframe'.
- K: the same nacelle point on a platform with a 1-m clearance.
- F: inside the wing root. The wing is a single 1-m-radius line at fwd -28 m, so this point reads 3 m clear.

Caught: inside the ITB hall, inside the fin, under the belly, below ground, 2 m over the nose with drone limits.

Also never checked:
- jet bridges;
- GSE after push-back;
- procedural buildings (cargo, hangars, fuel farm, the v5 hangar boxes), because only integration.json is read;
- other aircraft when no probe 'others' record exists within 1.5 s.

RENDER_LOGS re-checks only clamp, inside-building and airframe clearance. The current 29 shots are unaffected (minimum clearances 11-1458 m), but 'fails loudly' overstates the gate.
    - **suggested_fix**: - Add per-platform maximum heights above ground (tripod and remote about 3 m, mast about 30 m).
- Require tower cameras to sit inside the manifest cab ring: cab_centre, between glass_sill_h and glass_head_h, within glass_sill_r.
- Add the nacelles (fan centre [-14.5, 2.7, ±9.7], about 4.3 m diameter, 7.3 m long), the gear legs and a swept wing planform to airframeClear.
- Pass the scene's extra buildings via EXTRA_BUILDINGS.
- Check bridges and GSE at the rendered T.
  - [4]
    - **id**: F4
    - **severity**: major
    - **title**: Main-session decisions (a), (c), (d) and (g) are not on the branch yet
    - **evidence**: - (a) Tug: no push-back tug code anywhere (git grep pushtug/tug finds nothing); f05 still pushes with no tug and also wobbles (F2).
- (c) Motion blur: render.acc still has f13 crash zoom n=3, f22 n=3 for the whole shot, and f19 n=4-6.
- (d) f01: the lens still ends at a 16 m frame, so the rendered vfov is 30.9 deg (computed and logged) instead of about 24 deg.
- (g) Disk floor: session.sh MIN_FREE_MB is 1500 and film.mjs DISK_FLOOR_MB is 300, so a render may take the shared disk down to 0.3 GB.

Risk for (c): with n>=8 inside slow-motion ranges, the sub-steps drop below the 1-ms virtual-clock quantum (1/4x at 24 fps gives 0.65 ms). runFor rounds to whole milliseconds, so sub-frames collapse.
    - **suggested_fix**: Implement (a), (c) and (d) before the final. Set MIN_FREE_MB to 2500 or more and DISK_FLOOR_MB to 2000 or more. Cap n so each sub-step is at least 1 ms of recorded time, or keep n low in slow motion. Re-plan and re-estimate afterwards.
  - [5]
    - **id**: F5
    - **severity**: minor
    - **title**: Final-render estimate: per-frame cost is right, start-up is overestimated, some costs are left out
    - **evidence**: estimate.py on copies of the measurement logs reproduces 5.68 h (MEM_FLOOR 1.8; 5.48 h with the README's 1.5).

My timed session A (f22 frames 12-23, 2560x1440, n=3):
- 6.61 s/frame against the model's 0.22 + 2.04x3 = 6.34 s (+4%);
- chunk 88 s against 92 s modelled;
- but 121 s to the first frame (load 43 s, lead-in 10.5 s, 1.13 s per warm-up step) against the modelled 19 + 18 + 59x2.5 = 185 s.

Left out of the model:
- The first frame of each chunk takes 14.5-23 s against 6.6 s steady state; it is excluded from the regression and never added back (about +0.2-0.3 h over 60-70 chunks).
- Pack-0 memory growth was measured over only 32 renders ('flat'), so pack-0 sessions are never split; the animatic's pack-0 session grew 9.0 -> 11.9 GB over 175 renders.
- The decision (c) ACC increase.

Net: 5.7 h is plausible to slightly conservative, about ±15%.
    - **suggested_fix**: Add the first-frame overhead to the model, re-measure pack-0 growth over at least 150 renders, and re-plan with the new ACC ranges and the 25% re-render reserve.
  - [6]
    - **id**: F6
    - **severity**: minor
    - **title**: Lighting time comes from the session's first item, not each shot, and the end card's sun angle only fits the take-off
    - **evidence**: film.mjs sets lightT = first.sh.light.t for the whole session. My f22 session was lit at 23:56:55Z; the measurement session's f22 was lit at f13's 23:56:21Z. A shot split across sessions therefore gets two light times; the difference is small (at most 0.4 deg of sun within pack 1540).

The end card says 'sun 11 deg'. My computation gives 11.2 deg at 23:56Z, which fits the take-off, but the gate act is lit at 23:29:34Z, where the sun is 15.6 deg. The recorded 32 deg checks out (32.3 deg at 21:15Z).
    - **suggested_fix**: Set the environment time per item inside the page, or use one fixed light time for the whole film. Change the card to 'sun 16 deg -> 11 deg'.
  - [7]
    - **id**: F7
    - **severity**: minor
    - **title**: ACC averaging is correct, but there is a timing offset where n changes
    - **evidence**: Checked offline with rv1/acc_lut.mjs and in rendered frames:
- The sRGB/linear LUT round-trips static pixels exactly for n = 2, 3, 4 and 8, and two-value mixes are within 1 level of the exact linear mean.
- Sub-steps sit at (k+0.5)/n x 1/2 frame.
- The logged T is the last sub-step and matches the formula to 0.1 ms.
- Session A frame 12 shows triple images spaced about 9 px, matching the predicted 1/6-frame spacing of 8.7 px (rv1/A_f12_sign.png).

The offset: n=1 frames are sampled at the frame start, while n>1 frames are centred 1/4 frame later. Every switch between n=1 and n>1 therefore shifts time by 1/4 frame; f08 has 4 such switches, and f13, f16, f18, f23, f24 and f26 have them too.

Also: the data strip and minimap use the last sub-step's T, and accumulation happens after tone mapping.
    - **suggested_fix**: Centre exposure the same way for all n (shift n=1 frames by 1/4 frame, or centre the shutter on the frame time), and log the centroid T.
  - [8]
    - **id**: F8
    - **severity**: minor
    - **title**: Shot-list derived fields are stale after fix_shotlist.py
    - **evidence**: f01's lens keys and checks still say dist 23.3 m and vfov 20.7 -> 37.93 deg. With the corrected fan aim [-14.5, 2.7, 9.7], filmcam gives dist 28.9 m and vfov 16.7 -> 30.9 deg (the rendered log agrees: 30.886). f08 engine_side is in the same state.
    - **suggested_fix**: Have fix_shotlist.py recompute or strip the derived lens and check annotations after it changes an aim.
  - [9]
    - **id**: F9
    - **severity**: nit
    - **title**: Supersampling does what it claims but the final profile does not use it
    - **evidence**: Three lossless renders of f04 frames 0-2: B1 1280x720 native, B2 SS=2 (2560x1440 canvas, Lanczos down), B3 2560x1440 native.
- B2 against Lanczos(B3): 42.1-42.8 dB, so SS is a 2x render plus Lanczos, as claimed.
- Against a 2x2 linear-light box of B3: B1 37.9-38.2 dB, B2 41.1-41.8 dB (+3.3 to +3.7 dB).
- Strong-edge luma error: 10.05 -> 6.83 (-32%).
- High-frequency energy: B1 5.27, B2 3.91, reference 3.59.
- Cost: 2.83 s/frame against 1.41 s native.
- Gamma-space Lanczos is 0.2 levels darker than the linear box (negligible).

The final profile is 2560x1440 with SS=1, so it gets no supersampling; SS 1.5 would need a 3840x2160 canvas (memory risk).
    - **suggested_fix**: Optional: run an SS 1.5 A/B on the f04 lettering if memory allows.
  - [10]
    - **id**: F10
    - **severity**: minor
    - **title**: Optional JAL1 insert: the raw lift-off falls outside its time window
    - **evidence**: JAL1 (868056, JA738J, B77W) is confirmed on the 1R centreline (|lat| <= 2.5 m), gs 158 -> 172 kt over T 1395-1400. But alt_baro stays at -125/-100 ft until 1399.3, reads -75 at 1401.0 and -25 at 1402.9, so lift-off is about T 1401-1403. o01 covers T 1395.5-1400.5, so its 'lifts off' expectation is not supported by the data.
    - **suggested_fix**: If o01 is used, extend it to about T 1404 and check the drawn timeline, or drop the lift-off claim.
  - [11]
    - **id**: F11
    - **severity**: nit
    - **title**: Small code and robustness issues
    - **evidence**: - plan.py, cards.py and audio.py always use the smooth ramp formula and ignore ease 'linear' (filmcam.cjs handles it); this is only correct because no linear ramps exist.
- FilmCam.labelAt throws when labels is undefined.
- film.mjs renames a chunk without checking ffmpeg's exit code, and plan.py counts frames from the chunk name. A short mp4 is reported as 'ALL FRAMES RENDERED' and only assemble.py notices.
- tk/www/data is currently empty (the symlinks are gone); run.sh and probe.sh recreate them through serve.sh.
- check_cameras hard-codes the off-block time 239.3 for the GSE zones.
- The gate uses XMAIN 23.43 while renders use the measured 22.34 m (negligible).
- Nothing logs b3d near-mode loads per frame, so decision (b), checking moving shots for building pop-in, cannot be audited from the logs.
    - **suggested_fix**: Log the b3d loaded set per frame, or wait for b3d.settled() before each frame (the virtual clock is paused, so this only costs wall time). Check ffmpeg's exit code and frame count before renaming a chunk.
- **checked**: Reviewed branch wf/takeoff-r1b at 96cdaee (diff from e3218d6: sfo3d/tools/trailer/takeoff/*, tooling only, no engine change). I checked it out detached in my worktree and left the worktree unchanged.

**What checks out**
- **Event times from the replay.** I decoded the raw a28dc8 track myself (rv1/raw857.py).
  - Raw ADS-B: lined up and stopped by about T 1787.5 at along 92.4 m; brake release about 1801-1802. The switch to airborne position messages at T 1825.3 (gs 92 kt) is not the lift-off. Geometric and baro climb starts about 1847-1849, consistent with the drawn lift-off at 1847.4 within the 25-ft quantisation. 500 ft about 1862.5-1863.8 (drawn 1863.06); 2,000 ft about 1895-1897 (drawn 1894.55).
  - ADS-B carries no pitch or gear. The on-screen labels correctly call rotation, gear and doors simulated.
  - Drawn events re-measured from the probe: roll start 1806.75, rotation 1840.625 (onset 1840.4), lift-off 1847.375, gear start 1851.375 (lift-off + 4 s), gear up 1858.375 (7-s cycle). These match prep.json; the pack shift is -0.066 s (spread 0.135 s).
- **Shot times and labels.**
  - Every clock segment is continuous and the ramp T1 values equal the integrals.
  - f11-f27 are record-contiguous: 0.000 s gaps at every cut.
  - All speed badges match the clock speed (0 mismatches, sampled every 0.01 s).
  - Rendered T matches the clock to 0.3-6 ms.
- **Callouts and identities.**
  - Identities match the replay: N2639U B77W United; AAL3035 N444UW A21N landing 28R; SWA3480 N8545V B738 departing 1L, crossing 28R at about T 1796.9.
  - "Wheels off 187 kt" is the drawn value; ADS-B reported 181 kt and the position-derived speed is about 190 kt.
- **End card.** Sun 11.2 deg (override) against 32.3 deg (recorded) and the quoted METAR are correct for the take-off.
- **Field of view.** The rig and qa.look fov is vertical: three's PerspectiveCamera.fov via engine.js setCamera, and app.js look() sets rig.fov directly. The task note saying horizontal is wrong; the tooling is right.
- **Tower camera.** It sits at the manifest cab centre at eye height (59.15 m above grade, inside the glass band).
- **Accumulation.** The LUT arithmetic, the sub-step times and the rendered ghost spacing all check out.

**What I ran**
- drift.mjs on the animatic and measurement chunks (fails).
- A per-shot drawn-vs-raw comparison.
- check_cameras.mjs on 12 adversarial cameras.
- Four render sessions, each under flock on the shared render lock, in rv1/:
  - A: f22 frames 12-23 at final settings, as a resume test and to time a segment;
  - B1/B2/B3: f04 at 1280 SS1, 1280 SS2 and 2560 SS1, lossless, for the supersampling comparison.
- estimate.py re-run on copies of the measurement logs (5.68 h reproduced).

**Not done**
- The 777 reference-photo check (out of this lens).
- An offline audit of b3d building pop-in (no per-frame logs exist).

**Housekeeping**
- Free disk stayed at 6.3 GB or more; my scratch output is 4.2 MB.
- Nothing pushed or committed. The main checkout was not touched.

All files are in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rv1/:
- scripts: raw857.py, events.py, drawn_vs_raw.py, drift_detail.py, adv_shots.py, acc_lut.mjs, cmp_ss.py, cmp_resume.py, runs.sh
- data and evidence: adv_shotlist.json, f05_wobble.jpg, A_f12_sign.png
- session outputs: A/, B1/, B2/, B3/
