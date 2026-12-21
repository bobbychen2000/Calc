# takeoff: review:truth:r2  (journal wf_4c33986a-dc2)

- **findings**: 
  - [1]
    - **id**: T2-01
    - **severity**: major
    - **title**: Decision (c) not met: fast ranges outside f13/f19/f22 render with n=2-5, so discrete copies 13-58 px apart
    - **evidence**: I used a camera-motion model (rev2t/blur.cjs, blur_f24.cjs) calibrated against r2c's observed copy spacing (23 px for f24 180-203 at n=8, 9 px for f13). At 1440p it predicts: f18_tower_crash v1-3 at n=2 with a crash zoom of 215 px/frame at r=300 px, copies up to 58 px apart (frame 38), 37 frames over 6 px; f23_rotate n=2/3, 215 frames over 6 px (worst 16.1 px, frame 7); f26_gear n=2/3, 59 frames (18.5 px); f08_hold n=3, 58 frames (13.4 px); f16 n=2, 6 frames (12.6 px). f24 v0-7 is n=5 because of the 1-ms cap (filmcam.cjs:179-181 accN), giving 19-21 px copies. The worst f24 frame is 172 (v 7.17, 26.7 px). That is inside the v7-8.5 'n=20' ramp, but accN caps it to 5-6 because the speed there is only about 0.25-0.3x. So the r2c claim 'n=20 at the f24 peak' misses the worst frames. My s6 run (f24 130-135 at 2560x1440, n=5, at wheels-off) showed no visible copies, but only because the background in that window is featureless: |dI/dx| <= 0.7 in the pavement band, and the autocorrelation peaks are inconclusive. Root cause: the cap is justified by Date.now's 1-ms resolution for traffic.update, but film.mjs:424-425 computes the camera (filmOf) at the continuous sub-time vs[k]. Only page.clock.runFor is quantised.
    - **suggested_fix**: Derive n per frame from the measured screen motion, including zoom at the frame corners, with a target of 6 px or less between copies. Set n>=8 for f18 v1-3, f23, f26 v5.6-8.0, f08 and f16's fast tail. Lift the 1-ms cap for camera motion: keep the camera sub-steps continuous and let consecutive sub-steps reuse the same traffic millisecond (or add a sub-ms clock shim behind a URL parameter). Then re-test f24 frames 165-180 and f18 30-44 at 1440p and look at crops of textured background.
  - [2]
    - **id**: T2-02
    - **severity**: major
    - **title**: f24 1/4x lift-off close-up shows the 777 main-gear wheels not turning at ~185 kt
    - **evidence**: In s6 (f24 frames 130-135 at 1440p, rev2t/s6_wheel.png and s6_sheet.png), the 20-spoke hubs and the polygonal tyre facets have the same orientation in all six frames and are crisp in every n=5 ACC frame. At 95 m/s a ~1.3 m tyre turns about 22 rev/s: 85 deg per output frame at 1/4x and about 42 deg during the 180-deg shutter, so a real camera would show the spokes heavily smeared. js/three/aircraft.js has gear retraction (uGearT) and no wheel spin. The aircraft is drawn airborne from T 1847.375, so this window is the wheels-off moment of the hero shot. Decision (f) puts engine and scene issues out of scope, but the shot design is what makes this visible, and it breaks the owner's physical-plausibility rule.
    - **suggested_fix**: Either add a URL-gated wheel spin (rotate the zone 3/4 wheel vertices about the axle by the integral of gs/r while on the ground; a small engine change behind a URL parameter, as the constraints allow) and render that range with enough sub-steps, or reframe/re-time f24 so the wheels are not the slow-motion subject. Check f13/f23 for the same exposure.
  - [3]
    - **id**: T2-03
    - **severity**: major
    - **title**: Shared-disk free space is below session.sh's own floor, so the final cannot start and would breach decision (g)
    - **evidence**: Free space during this review was 2275-2460 MB (2382 MB after I cleaned up). session.sh:7-10 refuses below MIN_FREE_MB=2500 (exit 70, and run.sh then stops with 'DISK'); my tests had to run with MIN_FREE_MB=2200. Output size: a calm 1440p CRF-12 chunk is about 98 KB/frame (s1: 2.36 MB for 24 frames). The final is about 3650 frames, with larger fast shots, plus assembly intermediates, so it needs at least 0.4-0.6 GB. That would take the disk under the 2 GB floor. Neither plan.py nor estimate.py reports a disk budget.
    - **suggested_fix**: Get about 3.5 GB free (or point OUT at another volume) before launching. Add a disk line to estimate.py (frames x measured bytes per frame by shot type + assembly) and have run.sh check the remaining budget before each session.
  - [4]
    - **id**: T2-04
    - **severity**: minor
    - **title**: check_cameras gate can be bypassed: platform whitelist, drones exempt from the RSA, no ROFA/TSA, mask-only buildings without line of sight
    - **evidence**: The ground rules (water, pavement, RSA, MAX_AGL) apply only to names in GROUND_PLATFORMS/MAX_AGL (check_cameras.mjs:88, 98, 133, 137, 152), and platform names are never validated: 'Tripod', a typo or a new name skips every ground rule. Drone, heli_low, heli and jet (9 shots) are exempt from the RSA: f15 (drone) sits at lateral -75 m, inside the 76.2 m RSA half-width, at 8 m AGL during the take-off roll and passes. There is no TSA/TOFA/ROFA test, so an adversarial tripod 3 m off a taxiway edge passes and 14 shot-list cameras are inside the D-V ROFA. Scene-extra mask buildings are tested only for agl<25 and never for line of sight. The airframe model is coarse (fin/stab chord, no dihedral). The RENDER_LOGS re-check (lines 179-188) covers only AGL and RSA.
    - **suggested_fix**: Fail on unknown platforms. Apply the RSA/ROFA to drones and helicopters, or give those shots an honesty label (e.g. 'drone position not operationally possible during an active take-off'). Add TSA/TOFA half-widths for ground platforms, a line-of-sight test against mask cells, and run every rule again on the rendered logs.
  - [5]
    - **id**: T2-05
    - **severity**: minor
    - **title**: Final-render estimate: components are off by 20-60%; the total is only roughly right because the errors offset
    - **evidence**: I timed one session at the final settings myself (s1: f14_rear 0-23, 2560x1440, CRF 12 medium, CSMTELE=1, b3d=near): 176 s measured vs 236 s from estimate.py's model. Page ready 51.1 s (model 46); lead-in 12.1 s (14); warm-up 0.72 s/step (1.73, which mixes in resumed-chunk replay time); plain frame 2.20 s (1.79; all 117 measured 1440p plain frames average 2.56 s); first frame 19.7 s. Frames with n>1 fit t = 1.84 + 2.31n, vs the model's -1.10 + 2.89n (n=20: 47.9 vs 56.7 s); the r2c n=20 rows are not in estimate.txt. s6: n=5 frames took 14.6-15.5 s (model 13.35) and the resume replay was 0.186 s/step (650 steps in 121 s). Over the final's frame mix: 4.82 h modelled vs 5.39 h with the piecewise fit (+12%).
    - **suggested_fix**: Use a piecewise model (plain-frame mean + n>1 fit), include the n=20 and r2c 1440p rows, keep warm-up and resume replay separate, and quote a range.
  - [6]
    - **id**: T2-06
    - **severity**: minor
    - **title**: Fast n=1 ranges move 24-77 px per frame with no motion blur (strobing at 24 fps)
    - **evidence**: Same model (blur.cjs): n=1 frames moving more than 24 px/frame (an equivalent 180-deg shutter would smear them over 12+ px): f27 155 frames (38 px), f26 134 (77.5 px at frame 202), f06 119 (36.6 px), f16 113 (46 px), f04 27, f23 24.
    - **suggested_fix**: Give these ranges n>=4-8. Where the cost is too high, choose camera moves that stay under about 24 px/frame.
  - [7]
    - **id**: T2-07
    - **severity**: minor
    - **title**: Speed call-out and event disclosure use the drawn track without saying so
    - **evidence**: From the replay (rev2t/events.py): drawn lift-off is at T 1847.375 at 187.3 kt, while raw ADS-B at that time is 181.5 kt; the f24 call-out says '187 kt' with no 'drawn' or '~'. The drawn roll start (gs>0.5) is 1806.75, but the raw track already moves at 1801.2-1803.1 s, i.e. 3.6-5.5 s earlier. During the roll the drawn track lags raw by up to 66 m (T 1820). This is disclosed only in the source line. The f11 label comes 1.5 s early (creep). Other event times (rotation 1840.625 / 165.7 kt, gear start 1851.375, gear up 1858.375, 60/100 kt 1817.875/1823.75) match the shots.
    - **suggested_fix**: Mark speed call-outs as approximate or drawn ('~185 kt'), or use the raw value. Put the start-of-roll shim in the card text, and move the f11 label.
  - [8]
    - **id**: T2-08
    - **severity**: minor
    - **title**: No post-render check that events and labels match the frames actually rendered; probe-vs-final drift is measurable
    - **evidence**: I measured 3.81 m / 3.23 deg probe-vs-final drift on f14. Labels and shot times come from the probe timeline (check_cameras tl.events()). Nothing re-measures roll start, rotation, lift-off or gear-up from the chunk jsonl poses (gs, gear, y), which film.mjs already logs per frame. Pop-in screening was done on the 6-fps animatic, whose ratio of real time to virtual time is not that of the 1440p final.
    - **suggested_fix**: Add a post-render pass that reads chunks/*/*.jsonl, recomputes the events from the logged poses and fails if any label or cut is off by more than 1 frame. Re-screen pop-in on the final chunks.
  - [9]
    - **id**: T2-09
    - **severity**: minor
    - **title**: First output frame of a resumed chunk differs visibly from a one-session render (TRAA history)
    - **evidence**: Poses are bit-identical across resume and across resolutions (0.000 m, s3 vs s5, f14_rear 3-5 at 720p). But the first resumed frame scores 36.35 dB PSNR against the one-session frame, rising to 39.0 and 39.8 dB on the next frames. The diff (rev2t/resume_diff_f3.png) is edge-only, and a distant aircraft's centroid moves by <0.8 px, so this is TRAA history/jitter phase, not position. It can show as a one-frame shimmer at chunk joins.
    - **suggested_fix**: Draw more frames before a resumed chunk's first output frame (RESUME_DRAW>=4) and match the TRAA jitter index to the frame number, or have plan.py place chunk boundaries at cuts or low-detail frames.
  - [10]
    - **id**: T2-10
    - **severity**: nit
    - **title**: session.sh takes the exit code from the last 'SESSION END' in a log that may hold an earlier run
    - **evidence**: session.sh appends to LOG (>>), then reads rc from the last 'SESSION END ... exit N' line (and checks for 'PROBE DONE'). run.sh names logs p${pass}_s$i.log and restarts pass numbering on every invocation. If a re-run session dies before writing SESSION END, it reports the earlier run's code, and estimate.py parses duplicated lines.
    - **suggested_fix**: Truncate the LOG or write a per-session marker, and read rc only after that marker.
  - [11]
    - **id**: T2-11
    - **severity**: nit
    - **title**: Stale 140 kt event time
    - **evidence**: The shot list/probe event says 1834.54; recomputing from the probe (0.25 s) gives 1834.125.
    - **suggested_fix**: Regenerate the event table from the current probe.
  - [12]
    - **id**: T2-12
    - **severity**: nit
    - **title**: Gate airframe constants differ from the drawn model
    - **evidence**: Gate XMAIN is 23.43 m vs 22.34 m drawn. Fin/stab chord is coarse and wing dihedral is ignored.
    - **suggested_fix**: Read the gear x and fin/stab outlines from the model data the renderer uses.
  - [13]
    - **id**: T2-13
    - **severity**: nit
    - **title**: Plain-frame SS works but is unused, and Xvfb's size caps it
    - **evidence**: SS=2 at 720p gives +4.4-5.4 dB PSNR toward a 2x2-supersampled reference with the same EV (ss_acc.json). The final uses SS=1, and the 3840x2160 Xvfb screen in session.sh rules out SS=2 at 1440p (5120x2880).
    - **suggested_fix**: Either document SS as 720p-only or make the Xvfb screen follow W*SS x H*SS.
  - [14]
    - **id**: T2-14
    - **severity**: nit
    - **title**: Card sky wording relies on a regex over the minified page
    - **evidence**: cards.py:268-274 decides 'thin default cirrus' vs 'clear' with the regex cirrus\(x,y\)\.mul\(\.22\). If a minifier or code change breaks the pattern, the card silently says 'clear' while cirrus is drawn.
    - **suggested_fix**: Read an explicit flag exposed by the page (or SKY_CIRRUS=1/0) and fail when auto-detection finds no match.
  - [15]
    - **id**: T2-15
    - **severity**: nit
    - **title**: Fresh chunks spend 16 overhead renders but plan.py budgets SETTLE=8
    - **evidence**: s1 (fresh chunk, 24 n=1 frames) logged 'SESSION END renders 40', i.e. 16 renders over the output frames (SETTLE 8 + EV-pin settles + canvas). Resumed s5: 3 frames, 13 renders.
    - **suggested_fix**: Budget the measured overhead per fresh chunk in plan.py and estimate.py.
  - [16]
    - **id**: T2-16
    - **severity**: nit
    - **title**: f05: UAL755 is pushed back with no tug, just outside the frame top
    - **evidence**: The b753 push has no tug, about 3-5% of frame height above the top edge. A small reframe or drift would reveal a push with no tug.
    - **suggested_fix**: Inject pushtug for that track too, or add margin.
- **checked**: Branch wf/takeoff-r2c (03deb56), reviewed against e3218d6 in worktree /home/user/Calc/.claude/worktrees/wf_4c33986a-dc2-11. The repo is unmodified: no edits, commits or pushes.

Event times recomputed from the replay and probe (rev2t/events.py):
- Drawn: roll start 1806.75, rotation 1840.625 (165.7 kt), lift-off 1847.375 (187.3 kt), gear start 1851.375, gear up 1858.375.
- Raw: movement starts 1801.2-1803.1; 181.5 kt at lift-off.
- Shot times, labels and badges are consistent with these, except the items in T2-07/T2-11.
- Verified correct: slow-motion and time-lapse badges against clock speeds; clock continuity across cuts; reproducibility; sun position, METAR, PST and AAL3035; the card numbers 13.2 m, 1.99 s, 19.2 kt and ~19.8 s push; pushtug follows the nose gear; E1 is consumed; reference photos (smooth belly line, blue fin).

Camera gate: I built adversarial cameras (rev2t/adv.py, adv2.py, mask.py) to try to break it; results are in T2-04.

ACC: the linear-light maths (sRGB LUT, Float32 sum, inverse) and the sub-step times (k+0.5)/n x shutter are correct. An instrumented copy dumped every sub-frame (DUMP_SUB) and the timestamps matched.

SS: SS vs a plain frame gives +4.4-5.4 dB PSNR at the same EV.

Resume: poses are bit-identical, but the first resumed frame scores 36.35 dB (T2-09).

Render sessions, all under one flock of render.lock at final settings:
- s1: f14 0-23 at 1440p, used for timing.
- s2: SS=2.
- s3: sub-frame dumps.
- s5: resumed chunk.
- s6: f24 130-135 at 1440p, n=5, at wheels-off. No visible copies (the background there is featureless), but the wheels are static (T2-02).

Large intermediates are deleted (scratch now 4 MB). Free disk afterwards: 2382 MB.
