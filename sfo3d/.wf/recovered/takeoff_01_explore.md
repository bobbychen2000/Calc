# takeoff: explore  (journal wf_4c33986a-dc2)

- **path**: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/facts.md
- **summary**: facts.md (484 lines) has six sections: conventions, timeline, render cost, close-up quality, camera geometry and lighting, plus an ATC-audio section for the owner's request. Every figure was read from the replay data or the app's own state, or measured in renders on the v5 Full build. Inferences are marked [inf]. Stills and contact sheets are in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/explore/ and benchmark JSON/logs in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/bench/. Large intermediates (mp4 files, full-size PNGs) were deleted and the close-up stills converted to JPEG.

**1. Timeline (T = s after F0 20:45:58.662Z).**
- Raw ADS-B:
  - Push-back about 232.5-328; a further 72 m forward roll from 328 to 381; stationary until about 637.
  - Taxi starts about 637-639, with stops at 684-746 and 1279-1405.
  - Holds short of 28R from 1601 to 1725, lines up 1725-1787.5, then sits at the displaced threshold.
  - Brake release 1802.2 (21:16:00.9Z). Speeds of 20/40/60/80/100/120/140/160/180 kt are timed, and lift-off is about 1847.3 at about 2300 m along the runway.
  - 500/1000/2000 ft AGL at 1863.5/1874.3/1896.8.
- The app's display:
  - Roll starts 1806.78, rotation 1840.79 (8 deg reached at 1845.54), lift-off 1847.41.
  - Gear retracts 1851.41-1858.41; flaps 1897-1901.
  - The tables include positions (x, y, z), main-gear position, heading, speed, pitch, gear and flaps, plus the gate, push and taxi phases.
- Other traffic: a B788 crosses the 28L threshold at the moment of UAL857's lift-off, and a China Airlines 777 is at the hold behind it.

**2. Render cost.**
- Seconds per frame and survival:
  - 1080p high, hi livery: 2.08 s/frame, survived 220 frames.
  - 1440p: 3.10 s/frame, survived 220.
  - 4K: 8.2 s/frame; the renderer was killed by the out-of-memory killer at about frame 66.
  - 4x sub-frame accumulation at 1080p: 11.4 s per output frame. It works with TRAA (no ghosting; the background turns into a box-shutter streak).
  - Terminal orbit at 1080p: 2.08 s/frame, survived 220 frames.
- The real memory ceiling is a 14.34 GB limit shared by every workflow's shell commands, not the 15.7 GB of RAM. The Chromium GPU process grows about 10 MB for every frame the virtual clock advances, so the rule is at most about 200 frames per browser session.
- `&res=1` is needed for anything above 1080p; record3 does not pass it today.
- The v5 build forces the 512-px (`lo`) livery; the v2 films used it too.
- Draws of the same shot drifted by up to 3.2 s between runs.
- Recommendation: 1440p, high tier, hi livery, about 5-5.5 h for 3600 frames. Use accumulation only on selected fast shots. 4K and the ultra/hybrid tiers are not recommended.

**3. Close-up limits (1080p, vfov 30, hi livery).** Nose gear, engines and wing hold up from 10 m, the main truck from 15-20 m, the fin globe from 30-40 m, the cockpit from 15-20 m and the registration from 8-10 m. Frame gear retraction from 25-30 m. The gear rig folds rigidly and there are no wheel wells.

**4. Camera.**
- Limits:
  - The floor is 2.5 m above ground and there is no collision test.
  - Roll is impossible and the fov is vertical.
- record3 lacks:
  - multi-key moves
  - aircraft-local look-at points or mounts
  - dolly-zoom
  - roll
  - variable speed within a shot
  - deterministic resume
- Vantage points: tower eye at (-739.0, 62.15, 323.5), with lift-off at 871 m on bearing 22 deg and the G13 gate blocked by the ITB roof. Also the G-pier roof, ground positions near 28R, and speed envelopes for camera platforms.

**5. Lighting.** The film sun is az 238.4, el 11.3, 60 deg left of the nose, so the left side is lit. The sun is in frame at yawOff about 120 deg. The engine has no lens-flare effect.

**6. ATC audio.** The section gives UTC times, frequencies and the LiveATC terms; nothing was retrieved.
- **open_questions**: 
  - ATC audio: the owner must decide. Using archived LiveATC audio in a shown or published film needs LiveATC's written permission, and the archive files for KSFO Ground 121.8 / Tower 120.5, 8 Nov 2026 about 20:49-21:18Z, have to be fetched interactively. Which NorCal Departure frequency UAL857 was handed to is unknown.
  - Livery: the v5 Full build ships and forces only the 512-px liveries. May the film tooling serve the repo's 2048-px liveries (overlay plus a non-writable SFO_LIVERY_RES, no engine change), or should the build ship them?
  - Memory growth of about 10 MB per advanced frame in the GPU process (the cause of the context losses): fix it in the engine, or work around it with chunks of 200 frames or fewer and a deterministic restart?
  - Can the final render run with no other workflows' heavy jobs in the shared 14.34 GB memory cgroup? The render lock does not cover them, and they cut the frame budget per session.
  - record3 tooling changes need approval: pass &res=1, run the warm-up at a small canvas, chunk long shots with deterministic resume and precomputed heading smoothing, add aircraft-local look-at points, multi-key moves, frame-locked dolly-zoom and variable speed within a shot. Camera roll would need a small engine change behind a URL parameter.
  - Run-to-run pose drift of up to 3.2 s: should record3 step the virtual clock from the pack start instead of running it in real time during warm-up?
  - Hybrid/ultra tiers were not measured here; specs are ready in bench/. Only worth running if the designer wants them, given the earlier out-of-memory evidence near the terminals.
  - Terrain is being replaced by the parallel workflow: re-check ground and low camera positions and heights near 28R and the climb-out after the merge.
  - Facts the data cannot settle: whether the 72 m forward movement after the push was a tug pull or the aircraft's own power, and the V-speeds (ADS-B has no IAS or pitch). Rotation pitch and gear timing come from the app's model, not from data.
