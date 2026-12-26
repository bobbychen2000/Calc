# Phase 3 (OD3) — deterministic video pipeline

**Aircraft models SUPERSEDED since 2026-12-22 (OD5):** the frames, snapshots and model hashes on this page (SF50 `49242e41`, PC-12 `87731cce`) predate the rebuilt
models (SF50 `985f36f6`, PC-12 `79f52116`; `docs/phase3_models.md` 16.10). The final renders are made with the new ones (section 25).

**State 2026-12-23: both films are finished and were sent to the owner. Section 25 is the present state; read it first.** Case S, the take-off: 3,960 frames, 132 s. Case P, the
landing: 3,227 frames, 107.6 s. The pipeline as described in sections 1 to 4, 8 and 19 is still the one in use. **Section 26 (2026-12-25): both films at 2560 x 1440, rendered in pieces: the commands, the guards, the time it takes.** The rest is **history**, kept for the record:

- the status paragraphs below, down to "D1";
- lengths, camera places and the gate tables of sections 5 to 7;
- the 6-s end card of section 9 (it stands 10 s now and says more), the test clips of section 10, "the full videos are not rendered" in section 11;
- sections 12 to 18 and 20 to 24, the snapshots before the final renders.

**History: status 2026-12-22, fix round 7 iteration 2 (section 23):** video P taken again: its turn off 28L and its corner into the hangar row are each one even turn, the patches around
taxiway E are gone. All gates pass with no override (section 22: the yaw gate); determinism and stills re-checked. Video S was not taken again: its aircraft are unchanged on camera, its ground is not.

**Status 2026-12-22, fix round 6 iteration 2 (section 21):** both snapshots taken again on the engine with the smooth height track; a second new plan gate
checks the hero's vertical motion (0 faults in both). All gates pass with no override; determinism and stills re-checked. Re-snapshot before the final
render if OD4 still changes the renderer.

**Before that, the same day, fix round 6 (section 20):** both snapshots taken fresh from the whole tree (engine of round 6, today's renderer, models and hold
marking), re-scouted and re-planned; a new plan gate counts the hero's bank reversals (0 in both); video S's climbing turn ends without the swing to
the right, video P's roll-out brakes gently. All gates pass with no override; determinism and stills re-checked. Re-snapshot before the final render if
OD4 still changes the renderer.

**2026-12-21 (section 19):** the local work files of this page (`out/od3/`, `out/video/packs/`) were lost with a container and rebuilt; their
sources are now committed (`tools/video/jobs/{S,P}.template.json`) and `node tools/video/build_jobs.mjs` rebuilds them from the recordings.

**Status 2026-11-27, fix round 5 iteration 3 (section 18):** both snapshots refreshed with the iteration-3 engine; video P's PC-12
crosses 28R after its post-landing hold-short and taxis on at 5.9-12.4 kt (was: 8.9 → 0.6 kt at the far runway edge); all gates pass with
no override, determinism and spot stills re-checked; the corrected hold marking at video S's hold is in the app, not yet in the snapshots'
frozen world. **Before that, 2026-11-21, iteration 2 (section 17):** the snapshots on the iteration-2 engine (no wing rock in video S's
fix-following climbing turn). **Before that, 2026-11-21, fix round 5 (section 16):** both snapshots refreshed with the round-5 engine; video P's PC-12 retracts its
flaps once off the runway and keeps them up through the hold-short and the taxi-in (was: take-off flaps from the post-landing hold to the
stop), video S's SF50 no longer rocks its wings at the plan → fix hand-over (<= 1.8°/s, <= 2.4° of bank), its fix-following taxi no
longer stutters (drawn speed within 0.54 kt of the shown speed), and a new plan gate measures chase-camera judder; all gates pass with no
override, determinism and spot stills re-checked. **Before that, 2026-11-20, fix round 4 iteration 3 (section 15):** both snapshots refreshed with the iteration-3 engine; case P's roll-out
stutter and yaw are gone (drawn speed = shown speed within 0.14 kt, 0°/s of yaw on the roll), its `c-roll-dolly` passes the 1.5-px/frame²
gate with no override (the job's `heroAcc: 3` was removed), the SF50 keeps its take-off flaps from the hold to the climb, and its nose no
longer dips after the lift-off. **Before that, 2026-11-14, fix round 4 iteration 2 (section 14):** the snapshots now hold the final traffic engine (renderer,
models and data still frozen from Phase 3b); both cases re-scouted and re-planned, all gates pass, determinism and spot
stills re-checked. **Phase 3b integration (section 13).** The app now has the hooks this pipeline needed (section 8:
`HWD.stepEngine`, a separate engine dt, a no-draw frame, `HWD.setPost`, `HWD.setCamera`) and draws every PC-12 / SF50 with
its detailed model itself, with gear, flaps, propeller / fan, control surfaces and lights driven from the motion
(`js/live/aircraft.js`, `docs/phase2_app.md` section 11); the director's monkeypatches are gone. Both cases were
re-scouted and re-planned on the current engine, with packs at the 120-s lookahead of decision (c), and 2-s spot clips
were rendered at three key instants per case. Current models: SF50 `sf50.glb` **49242e41…**, PC-12 = the original
`pc12/out/pc12.glb` **87731cce…** (OD4, `docs/phase3_models.md` section 15). The earlier test clips of section 10 show
the models of their round (the PC-12 then was 6e349329…, a retired build). **The full videos were not rendered then**: the
orchestrator started them after the recheck, from a new snapshot (section 25).

Before that: status after **review fix round 1** of the video pipeline (findings F1–F13; section 12 maps each finding to
its fix). OD3 (docs/PLAN.md §6b) asks for two follow-cam videos of real recorded HWD movements: a **Cirrus SF50 Vision
Jet take-off** (case S) and a **Pilatus PC-12 landing** (case P), on runway 28L, with the full-quality renderer (OD1) and
the detailed models. This page describes the pipeline that makes them and the test clips that prove it. The full videos
were not rendered yet at that time (render time, section 7).

**D1.** The videos are type-only: no registration, callsign, operator or ICAO address anywhere (overlay, file names,
logs). The hero aircraft is chosen in the page **by rule** from a type-only replay pack (section 3); its key never leaves
the page closure. No committed file holds a case's date, time or identity: the job files with the window times are
`out/od3/video_S.json` and `out/od3/video_P.json` (gitignored), the timings below are video seconds and event-relative
offsets only, and the PRNG seed of the virtual clock is a neutral constant (`0x5eed`, not a date). **The frames
themselves do show the date and the time** (section 9): the caption clock gives the local time of day to the second, the
METAR line carries its day-time group (day of the month + time) and the end card names the month and year. With the type
and the airport, that may be enough to find the flight in public ADS-B history. Both heroes are masked in the pack as the
pack default (`type-only`), not because of a LADD / PIA flag. Whether a published video shows the date is an **owner
decision**; the job option `timeOnly: true` leaves the time of day only (no METAR day-time group, no month).

Labels: **[obs]** measured here; **[inf]** a design choice.

## 1. Files

| File | What |
|---|---|
| `js/video/vclock.js` | Virtual clock (classic script, injected by `page.addInitScript`): `Date`, `performance.now`, `requestAnimationFrame`, timers, seeded `Math.random` (section 2). |
| `js/video/timeline.js` | Frame schedule from the job's segments (data time, speed); linear speed ramps; sub-steps ≤ 1/30 s; skip segments (cuts in data time). Pure module (Node + page). |
| `js/video/director.js` | In-page director: hero by rule, the model preload, pre-roll, per-frame stepping through the app's hooks (section 2.4: camera, engine dt, no-draw frames, cuts, motion blur), the hero's pose + its driven state (gear, flaps, rotor, controls, lights) + the provenance of the current sample, overlay update. |
| `js/video/camera.js` | Scripted cinematic camera: shot kinds, critically damped springs with feed-forward, rule-of-thirds aiming, constraints and the per-shot report (on-screen motion included). Pure module: planned in Node from the scout trace. |
| `js/video/provenance.js` | Provenance class of each sample (obs / inf / rec / nos) and the per-frame caption track (pill + phase line, held ≥ 0.5 s). Pure module. |
| `js/video/overlay.js` | Caption overlay and end card (DOM over the canvas; captured with the frame). |
| `tools/video/lib.mjs` | The frozen app snapshot (copy, manifest, verify, pipeline-only refresh), the static server for it (127.0.0.1, ports 8700–8749, hashes and checks every byte served), Chromium + SwiftShader, the app boot under the virtual clock. |
| `tools/video/render.mjs` | The driver: `snapshot`, `scout`, `plan`, `render`, `encode`, `stills`, `determinism`. |
| `dev/video.html` | Interactive preview of a job (the WORKING TREE's app + virtual clock + planned camera + overlay, real time on a laptop GPU; no capture). |
| `tools/video/jobs/{S,P}.template.json` | The committed sources of the jobs: shot lists, speeds, times relative to the event (no date, clock time or window; section 19). |
| `tools/video/build_jobs.mjs`, `find_hero.py` | Rebuild the jobs, the video packs and the two harness windows from the recordings; the hero movement is found by rule (section 19). |
| `out/od3/video_{S,P}.json` | The jobs (gitignored: window times), written by `build_jobs.mjs`. |
| `out/video/packs/` | The type-only packs (`tools/live/build_replay.py --out out/video/packs`). |
| `out/video/<case>/app/` | The frozen app snapshot of the case + `MANIFEST.json` (gitignored). |
| `out/video/<case>/` | `trace.json`, `cams.json`, `frames/` (+ `PLAN_STAMP`), clips, stills, `render_log.json`, `determinism.json` (gitignored). |

```bash
node tools/video/build_jobs.mjs [--case=S|P] [--jobs-only]   # out/od3/{video_S,video_P,windows}.json + the packs (section 19); edit a shot in its template, then --jobs-only
node tools/video/render.mjs out/od3/video_S.json snapshot [--refresh | --refresh=video]   # freeze the app (section 2.1)
node tools/video/render.mjs out/od3/video_S.json scout     # engine-only run of the whole timeline -> trace.json + events
node tools/video/render.mjs out/od3/video_S.json plan      # camera + caption of every frame -> cams.json + report + gates
node tools/video/render.mjs out/od3/video_S.json render [--frames=a-b | --test=taxi | --pick=f1,f2,... --dir=picks] [--force] [--clean]
node tools/video/render.mjs out/od3/video_S.json encode [--frames=a-b | --test=taxi] [--name=clip] [--dir=frames]
node tools/video/render.mjs out/od3/video_S.json stills [--test=taxi | --name=clip]
node tools/video/render.mjs out/od3/video_S.json determinism --test=blur [--lead=6]
# preview: python3 -m http.server 8710 --bind 127.0.0.1, then
#   http://127.0.0.1:8710/dev/video.html?job=out/od3/video_S.json&mode=replay&fixedres=1&pack=out/video/packs/pack_vS.json.gz
```
`render` is resumable (a complete frame already on disk is skipped, a missing or damaged one is drawn; the state still
advances through every frame) and splittable: several processes can each take a `--frames=a-b` range into the same
`frames/` directory (each has its own browser and port). Every stage refuses to work on outputs of another snapshot, job
or plan (section 2.1).

## 2. Method

### 2.1 The frozen app snapshot and the stamp chain (finding F1)

Two fix rounds edit the engine (`js/live/traffic.js`) and the models (`js/aircraft/models/*.glb`) while this pipeline
runs; a 6–12-h render that is split or resumed must never mix versions. So **nothing is rendered from the working tree**:

- `snapshot` boots the working tree's app once (a probe: the director, three drawn frames, the overlay), then copies
  `live.html`, `live.css`, `js/**` (the engine, renderer, shaders, the models and `js/video/**` itself), `data/**`, the
  replay shim and the job's pack, plus anything else the probe requested (none so far), byte for byte into
  `out/video/<case>/app/`, and writes `MANIFEST.json`: sha256 of every file, `tree` = sha256 of the sorted
  "path sha" lines, the git head and the number of modified paths. 89 files per case [obs].
- Every later stage re-hashes the snapshot against its manifest first (a changed, missing or added file stops it), serves
  ONLY the snapshot (the server hashes every response: a byte that differs from the manifest, a 404 or a request outside
  the snapshot ends the run), imports the Node-side modules (`timeline`, `camera`, `provenance`, `site`, the airport,
  the fixtures) from it, and reads `vclock.js` from it. The models are hashed when they are served to the page (the bytes
  the page loads), and each render log records those hashes.
- **Stamps, chained:** `trace.json` carries `scoutKey = sha256(snapshot tree + the job's scout fields + seed)`;
  `cams.json` carries `planKey = sha256(scoutKey + sha256(trace.json) + the job's plan fields)`; a frames directory's
  `PLAN_STAMP = sha256(planKey + frame size + shutter + overlay options)`. Every stage recomputes the key it builds on and
  refuses a mismatch: a new snapshot needs a new scout and plan, and `render` / `encode` refuse a frames directory of
  another stamp (`--clean` empties it). Seen working [obs]: after the snapshot was refreshed, `render` refused the old
  P frames ("holds frames of another plan, snapshot or render setting").
- **Hero vs scout, enforced:** every frame of a render (the skip-ahead included) compares the hero's position, phase and
  label with the scout trace; more than `maxDevM` (default **0.01 m**) or a different phase / label aborts the run.
  Every run in this round: **0.00000 m**.
- `snapshot --refresh=video` replaces only `js/video/**` (a fix of the pipeline itself) and keeps the frozen engine,
  renderer, data and models; the manifest records the base tree. Used in this round: the fix rounds had changed
  `traffic.js` and `pc12.glb` since the snapshot was taken, half-way through their own work, so the pipeline fix went
  into the existing snapshot instead of freezing an engine in mid-edit.

Current snapshots [obs] (Phase 3b, section 13): case S tree `73209bc0db88…`, case P tree `df19cf8c2cd0…`, both taken
from the working tree (git `b6afcd3` + 10 modified paths) while the round-4 engine fix was in progress, so their engines
differ (`js/live/traffic.js` sha256 `fc8d38d3…` in S, `f2cb1bdd…` in P); models `sf50.glb` **49242e41…** and `pc12.glb`
**87731cce…** in both. (Earlier: S `e26c545e9385…`, P `90e710a5a07f…`, git `b0d55c1`, `pc12.glb` 6e349329….) Before the
full render, take a new snapshot of the then-current app (`snapshot --refresh`), scout and plan again (section 11).

### 2.2 The app and the virtual clock

**The pipeline does not modify the app**: it uses only the app's own hooks (section 2.4). The driver opens `live.html?mode=replay&fixedres=1&pack=out/video/packs/pack_vS.json.gz` at
1920 × 1080, DPR 1 (`?fixedres=1` pins the render scale: no dynamic resolution, OD1 full quality), from the snapshot. The
app runs its replay path: P1's in-page shim (`out/replay/replay_shim.js`) feeds the pack through the live code path
(stream feed, engine, physics, drawables).

**Virtual clock** (`js/video/vclock.js`, installed before any page script):
- `Date.now()` / `new Date()` → a virtual **wall** clock. The epoch is `t0 = (pack.from + lookahead_s) × 1000`, so the
  shim's offset is 0: the engine's wall clock IS the recording clock (+ the pack's display lookahead: 120 s since Phase 3b,
  decision (c); 60 s before). The tower state, the
  sun and the METAR follow the recording time.
- `performance.now()` → a separate virtual **frame** clock; `app.js tick()` takes its frame dt from it.
- `requestAnimationFrame` → a queue the driver runs once per output frame (`vclock.frame()`).
- `setTimeout` / `setInterval` with a delay > 0 → timers on the virtual wall timeline, fired in due order, each at its own
  due time; delay 0 goes to the real `setTimeout` (boot continuations); the driver lets real tasks run between steps.
- `Math.random` → mulberry32 with a fixed, neutral seed (`0x5eed`).

### 2.3 Stepping and the animation clock (finding F10)

Pre-roll: the engine alone (`traffic.update` + `physics.resolve`) in 0.1-s steps from the epoch to the first frame (case S
9,871 steps). Each output frame `f` advances the wall clock by `speed / fps` in `n = ceil(speed)` sub-steps of
`h ≤ 1/30 s`; sub-steps 1 … n−1 run the engine alone, the last one is the app's own frame callback (rAF). The director
advances `performance.now()` by **one video frame (1/30 s)** for that callback and, during it only, hands the engine its
own sub-step `h`, through the app's own frame call `HWD.qa.frame({ wall: 1/30, engineDt: h })` (Phase 3b; before, the
director wrapped `traffic.update` / `physics.resolve` on the instances). So the app's per-frame clock (`simT`:
propeller and fan angle, strobe and beacon phase; flap and gear lag; the 30-s environment refresh) runs at video rate in
every frame, and the engine steps exactly as before. Before this round the frame dt was `h`, so inside the 1×–2× speed
ramps (`h = speed / 60`) propellers and anti-collision lights ran at down to 52 % of their video-time rate. Probe [obs,
case P, frames 270–320, the 2× → 1× ramp, h down to 0.633/30]: the engine received `h` in every sub-step, `views.sync`
and the frame clock 1/30 s in all 51 frames, no mismatch.

Frames that are not captured (the scout, the skip-ahead before a frame range, the opaque end card) are the app's no-draw
frame (`render: false`, Phase 3b; before: `R.render` / `R.present` stubbed by the director): it computes the camera and
sets the renderer's previous camera (`R.prev`) exactly as `R.render` ends, so the motion-blur reference of the first drawn
frame of a range, a resume or a pick is the true previous frame. Everything else (engine, drawables, their motion-vector bookkeeping in `scene.frame` /
`scene.commit`) advances as in a drawn frame.

### 2.4 The app's hooks (Phase 3b; before: seams on the app's instances)

The app's own loop is paused (`HWD.qa.pause(true)`): the director drives every frame.

- *Camera*: `HWD.setCamera(() => the planned camera of this frame)` (before: `HWD.rig.update` → no-op, `HWD.rig.camera`
  replaced).
- *Detailed models*: the app's own views draw every PC12 / SF50 with its `DetailedAircraft` and drive gear, flaps,
  propeller / fan, control surfaces and lights from the motion (`js/live/aircraft.js`; the rules and their [inf] values
  are in `docs/phase2_app.md` section 11). The director only loads both models before the first frame, so no model
  appears at a load-dependent frame. (Before: the director wrapped `HWD.views.sync`, swapped the hero's placeholder for a
  `DetailedAircraft` and set its rotor (PC-12 110 / 178 rad/s, SF50 100 / 120) and flaps (15 take-off, 40 / 39 landing);
  other PC-12s and SF50s stayed placeholders.)
- *Engine dt*: `HWD.qa.frame({ engineDt: h })`; the sub-steps and the pre-roll call `HWD.stepEngine(now, h)` (section 2.3).
- *No-draw frames*: `HWD.qa.frame({ render: false })` (section 2.3).
- *Motion blur* (finding F4): `HWD.setPost({ shutter: 0.5 })` (a 180° shutter: the app's own blur pass, `js/renderer.js`,
  clamped at 3 % of the width), set once by the director; the app's own loop keeps 0. At a cut the frame call carries
  `cut: true`, which clears `R.prev`, so the first frame of a shot carries no camera motion from the last one.
- *UI*: `HWD.qa.hideUI(true)` (`body.qa`) hides the HUD; `#loading` is hidden by the overlay CSS.

### 2.5 Two passes

`scout` runs the whole timeline without drawing and records the hero's pose per frame (position, heading, pitch, roll,
ground speed, height above `site.groundY`, gear, flaps, the app's phase and label, the provenance of the sample, the
other drawn aircraft within 800 m) and derives events (first motion, line-up, roll, lift-off, touchdown, stop, park).
`plan` (Node, the snapshot's `js/video/camera.js` and `provenance.js` with `buildSite(data/hwd_airport.js)`) computes
every frame's camera and caption from that trace and applies the plan gates (section 5). `render` repeats the same run
with the planned cameras and captions and captures; the hero-vs-scout check (section 2.1) aborts it on any difference.

### 2.6 Capture and encode (finding F2)

`page.screenshot` (PNG, 1920 × 1080: the WebGL canvas and the DOM overlay as composited) → written to `%05d.png.part`,
then renamed (a crash never leaves a half-written frame under its name). `encode` checks, before ffmpeg runs, that the
frames directory's `PLAN_STAMP` is this plan's and that **every** frame of the range is on disk and a complete PNG (the
signature, every chunk's CRC, `IEND` last); then `ffmpeg -framerate 30 -start_number a -i frames/%05d.png -frames:v N
-c:v libx264 -crf 16 -preset slow -pix_fmt yuv420p -r 30 -movflags +faststart`, where any message at `-loglevel error`
fails the step; then `ffprobe -count_frames` must report exactly N frames (else the clip is renamed `.short`). A failed
encode leaves nothing under the clip's name (`.failed`). Why all three [obs, this round, on a copy of the P test frames]:
a **missing** frame makes the image2 demuxer stop at the gap and exit 0 (the review's finding; now refused before ffmpeg
runs: "1 of 90 frames missing"); a **truncated** frame (a crash mid-write) made ffmpeg 6.1 log a decode error, repeat the
previous frame and exit 0 with the full 90-frame count, so neither the exit code nor the count catches it (now refused by
the PNG check: "1 of 90 frames damaged", and `render` re-draws it on resume); a **CRC-valid but undecodable** frame
passes the PNG check, and ffmpeg again exits 0, but its error output now fails the step ("ffmpeg failed (exit 0, 2 error
line(s))"). The PNG check of 90 frames takes 0.2–0.3 s. And `render` re-draws a damaged frame on resume: frame 400 of the P test range, cut to 30 kB, was found, re-drawn alone (skip-ahead through 368–399) and
came out bit-identical to the original (sha256 `af185a23…`). Stills: `ffmpeg -ss` at 10 / 50 / 90 % of a clip.

## 3. Hero selection and provenance

**Rule** (`director.js selectHero`, on the pack the app itself replays): records of the job's type (`t` = `SF50` /
`PC12`) inside the job window, with at least one **ground** fix within 2.5 km of the ARP and the case's event — take-off:
an airborne fix after the first ground fix at HWD; landing: an airborne fix within 15 km before the last ground fix at
HWD. The track with the most ground fixes at HWD wins. Result [obs]: case S 1 candidate (142 ground fixes at HWD of
173), case P 1 candidate (60 of 110).

**Provenance of the current sample** (`provenance.js sampleSrc`, page side, from the track's own fixes around the display
time; refined over the whole trace by `captionTrack`, plan side) — finding F6:

| Class | When | Pill |
|---|---|---|
| `obs` (green) | between two fixes ≤ 8 s apart (`classifier.js HOLE_S`) | "Recorded ADS-B position" |
| `inf` (amber) | a recorder hole (8–90 s) with no start, stop, take-off or landing in it, or after the newest fix | "Interpolated between ADS-B fixes · recorder gap of N s" |
| `rec` (orange) | a ground ↔ air transition in a hole (the roll and lift-off / the touchdown have no fix at all) | "Reconstructed (no ADS-B fix) · N s between the last ground and the first airborne fix" |
| `rec` | a hole whose fixes say standing → moving or moving → standing: when it starts / stops is the engine's guess | "… · no fix for N s: when it starts to move is inferred" / "… when it stops is inferred" |
| `rec` | a hole whose two fixes both say moving (or both standing) but in which the DRAWN aircraft stands ≥ 2 s and moves: the stop is the engine's choice (new in this round, see below) | "… · no fix for N s: the stop is inferred" / "… the movement is inferred" |
| `nos` (grey) | a gap longer than 90 s with none of the above: the transponder itself was silent, not the recorder's duty cycle | "No ADS-B signal for N s · position inferred" |

The parked-to-taxi start of case S lies in a **274-s** gap with no fix at all; it now reads "Reconstructed (no ADS-B
fix) · no fix for 274 s: when it starts to move is inferred" (before: "Interpolated · recorder gap of 274 s"). Looking at
the S taxi test range showed one more case: the engine stops the SF50 for ~16 s of data in the middle of a 48-s hole whose
two end fixes are both moving (nearest other aircraft 81 m: not a separation stop), and once more for 2 s in the next
hole; those two holes now read "the stop is inferred" (rule above). The caption state is held for at least 0.5 s of video
(15 frames): a shorter state keeps the state before it on screen (at 24× a 14-s observed window passes in 6 frames; the
review saw the pill flip to green for 0.2 s twice); one forward pass over the trace, so it does not depend on where a
render starts. Phase line: the app's label ("(provisional)" dropped), except that a hero standing still on the ground
(< 0.5 kt for ≥ 2 s of data) that the app still calls "Taxiing" is shown as **"Stopped"** [inf: a video rule; the
classifier item is in section 8].

Caption runs in the plans [obs]: case S 24 runs, case P 18 runs, none shorter than 15 frames inside a shot; 30 (S) and
8 (P) frames show a held state. Scout counts of the page-side classes [obs]: case S obs 591 / inf 1,247 / rec 1,882
frames, case P obs 797 / inf 743 / rec 1,567.

## 4. Determinism (proof)

`render.mjs determinism` renders the same frame range three times, each in a fresh browser from the snapshot: A and B
identically, C starting a few frames earlier (so frames before the range are drawn in C and skipped in A / B). Every
PNG's sha256 must match. With motion blur on (shutter 0.5), A = C also proves the no-draw stub keeps the blur reference
right.

| Range | Frames | Shutter | A = B | A = C | Run |
|---|---|---|---|---|---|
| case S taxi chase (8×), 0.2 s | 6 | 0 | 6 / 6 | 6 / 6 (C drew 3 earlier frames) | first check (earlier round) |
| case S taxi chase (8×), 3.0 s | 90 | 0 | 90 / 90 | 90 / 90 (C drew 6 earlier frames) | earlier round |
| case S taxi chase (8×), the fastest whip pan (34 px/frame), 1.0 s | 30 | **0.5** | **30 / 30** | **30 / 30** (C drew 6 earlier frames) | this round, snapshot `0df6b37…` |
| the same, after the pipeline refresh | 30 | **0.5** | **30 / 30** | **30 / 30** (C drew 6 earlier frames) | this round, snapshot `e26c545…` |
| case S taxi chase (8×), job test `det3s`, 3.0 s, through the app's hooks with every PC-12 / SF50 drawn by the app | 90 | **0.5** | **90 / 90** | **90 / 90** (C drew 6 earlier frames) | Phase 3b, snapshot `73209bc0…` (A / B / C median 7.5 / 8.7 / 9.1 s per frame, load 8–11) |

Sources of nondeterminism found and removed: `Math.random` drawable seeds (seeded PRNG); wall-clock timers and rAF
(virtual); the dynamic resolution (`?fixedres=1`); real time leaking into the engine (the virtual epoch; boot under a
frozen clock); async METAR fetches (the shim's `Response` resolves within the real tasks `vclock.settle` lets through);
a stale blur reference after skipped frames (the stub sets `R.prev`); the working tree changing under a render (the
snapshot). Not removable from the page side, but not observed: SwiftShader's multi-threaded rasterisation order (the
A = B test is the check).

## 5. Scripted camera (`js/video/camera.js`)

Not the app's CameraRig. A shot is a kind plus parameters over a frame range; a new shot is a deliberate cut (spring state
restarts); inside a shot every moving quantity goes through a critically damped spring (x'' = −ω²(x − x*) − 2ωx',
ω = 2 / smoothing time, integrated exactly per frame in video time).

**Feed-forward.** A critically damped spring follows a moving target with X/T = ω² / (s + ω)²: behind a target moving at v
it settles v × smoothing time behind, and behind an accelerating one further still. So:
- a panning aim (establish, fixed, tower) is fed forward by the hero's velocity × the smoothing time;
- a chase aim is fed forward by its own target's rate (`aimFF`);
- the **dolly camera car** (finding F3) runs on target = s_H + lag + smooth × v + smooth²/4 × a (s_H, v, a: the hero's
  along-track position, velocity and acceleration from the trace, central differences over ±3 frames), which makes the
  car follow s_H + lag exactly, top speed permitting. Before, the target had no feed-forward and the car settled
  v × smooth behind its planned lag: in case S the car meant to run 12 m behind was 63 m behind at lift-off, and in case P
  the car meant to run 8 m behind fell to 48 m behind, swinging the PC-12 208 px across the frame in the 3.7 s after the
  cut. Now [obs, plans]: lag error ≤ **0.64 m** (S) and ≤ **1.25 m** (P, on the cut frame itself), the car never at its
  top speed, the hero's screen x on the thirds line (1,247–1,249 px) for the whole of both dolly shots.

Kinds: `establish` (fixed / slowly drifting wide camera placed by bearing, distance and height from the hero at the
shot's first frame, or its last: `anchor: 'end'`), `chase` (behind / above / beside in the smoothed heading frame),
`dolly` (a camera car on a line parallel to a runway centreline, lead room in the direction of motion), `fixed` (a point
that pans and zooms 30–55° after the hero; at a runway edge relative to an event from the trace), `tower` (the cab eye),
`hold` (end card). Framing by the rule of thirds: each shot puts the hero's centre at a chosen NDC point.

Constraints on every frame, after smoothing: camera ≥ `site.groundY` + 1.5 m; never inside a building footprint below its
roof; never within the body radius + 3 m of any drawn aircraft (pushed out); FOV 30–55° (vertical). A fixed runway-edge
camera is moved along the runway until it is 18 m from every VASI / PAPI unit (NAIP-measured) and the windsock /
segmented circle.

**Plan report and gates** (per shot; `plan` prints them, `cams.json` stores them, and `render` refuses a plan whose gates
failed unless `--nogate`): lowest camera height, largest per-frame move (absolute and relative to the hero), closest
aircraft and fixture, the hero's largest |NDC| and off-screen frames, building occlusions, constraint hits, and the
**on-screen motion**: the hero's screen speed (px/frame) and its change (px/frame²), the background's pan speed from the
camera's rotation alone (px/frame at the frame centre, and the number of frames above 20), the dolly's lag error, and the
hero's **rest jitter** (a hop or a yaw twitch while it stands, finding F5). Gates [inf: design limits], px at 1920 × 1080:

| Kind | hero px/frame | hero px/frame² | pan px/frame | other |
|---|---|---|---|---|
| establish | 4 | 3 | 5 | rest jitter 0 frames |
| chase | 6 | 1.5 | 40 (a 20-px streak at shutter 0.5) | |
| dolly | 4 | 1.5 | 5 | lag error 3 m |
| fixed | 32 | 3 | 50 | |
| tower | 20 | 3 | 30 | |

A job may override a gate per shot, with a `why` that `plan` prints. Two overrides are in use, both for engine motion
(section 8): S `a-establish` rest jitter ≤ 6 frames (the parked SF50 pivots on the spot before the reconstructed taxi
start with 0.07–0.14 m hops, 2–3 px at 72 m) and P `e-touchdown-edge` hero px/frame² ≤ 13 (the one-frame stall at
touchdown, 12.3 px/frame²).

## 6. Shot lists (30 fps; video time from the first frame)

The job gives each segment's speed and each shot's start as a data time or as an event of the scout trace plus an offset
(`{"event": "liftoff", "dt": -3.5}`); the times below are the current plans (`out/video/<case>/cams.json`). A speed change
is a 1-s linear ramp (a slow-down ends at the boundary, a speed-up starts there); a **skip segment** is a cut in data time
(no frame shows it; the engine runs through it) and must coincide with a shot start (`plan` checks). The overlay shows the
segment's factor.

**Case S — SF50 take-off, 28L** (3,720 frames, 2:04.0; the dolly and the edge camera stand south of the runway; since OD21 all cameras but the one of `hold-wide` stand elsewhere: section 26.2):

| Shot | Frames | Video | Speed | What |
|---|---|---|---|---|
| (a) `a-establish` | 0–180 | 0:00–0:06 | 1× | wide shot of the FBO ramp: 38 m south of the parked SF50 (190°), 6.2 m up, slow drift; hero on the right third (section 26.2; before 72 m south-east, 12 m up) |
| (b) `b-taxi-chase` | 181–958 | 0:06–0:32 | 1× → 8× | chase 40 m behind, 16 m up, aim 14 m ahead along the smoothed heading; heading spring 3.0 s (video) |
| `hold-wide` | 959–1098 | 0:32–0:36.6 | 24× | (cut: 10 s of data skipped) wide static view of the hold / run-up stop, 85 m south-south-east, 14 m up |
| `lineup-chase` | 1099–1514 | 0:36.6–0:50.5 | 4× → 1× | (cut: 34 s skipped) chase 34 m behind, 9 m up: to the runway end, line-up |
| (c) `c-roll-dolly` | 1515–2219 | 0:50.5–1:14.0 | 1× | camera car 60 m south of the 28L centreline, **5.0 m** up, 12 m behind the hero (held: lag error ≤ 0.61 m), top speed 42 m/s: the end of the line-up wait (the roll now starts ~5 s into the shot) and the whole (reconstructed) roll |
| (e) `e-liftoff-edge` | 2220–2475 | 1:14.0–1:22.5 | 1× | fixed runway-edge camera 42 m south, 70 m past the lift-off point, **4.5 m** up; from lift-off − 3.5 s; pans, zooms 30–54°: the rotation and the lift-off |
| (d) `d-climb-chase` | 2476–3539 | 1:22.5–1:58.0 | 1× → 2× | chase 45 m behind, **3 m below**, 12 m right (Phase 3b: from below, so the gear retraction is seen; before 55 m behind, 7 m above, 10 m right), through the left turn; from lift-off + 5 s |
| end card | 3540–3719 | 1:58–2:04 | — | credits (section 9) |

The two skip segments cut out engine motion at rest (finding F5): the 10 s around the stop at the hold, where the SF50
"at rest" yawed ~9° and back over 3 frames with a 0.2-m sideways step and later hopped 0.16 m backwards, and the end of
the hold, where a one-frame yaw snap sits at a hole edge. `hold-wide` now starts after them: rest jitter 0 frames [obs].

**Case P — PC-12 landing, 28L** (3,107 frames, 1:43.6):

| Shot | Frames | Video | Speed | What |
|---|---|---|---|---|
| (d) `d-final-chase` | 0–976 | 0:00–0:32.6 | 2× → 1× | chase 60 m behind, 6 m up, 9 m left on final (from where the app labels it "Final 28L") |
| (e) `e-touchdown-edge` | 977–1277 | 0:32.6–0:42.6 | 1× | fixed runway-edge camera 42 m south, 15 m before the touchdown point (section 26.2; before the picture round 70 m past it), **4.5 m** up; from touchdown − 7 s: the flare and the touchdown |
| (c) `c-roll-dolly` | 1278–1927 | 0:42.6–1:04.3 | 1× | camera car 60 m south of the centreline, **5.0 m** up, 8 m behind (held: lag error ≤ 1.22 m), from touchdown + 3 s through the roll-out |
| (b) `b-taxi-chase` | 1928–2529 | 1:04.3–1:24.3 | 1× → 8× | chase 42 m behind, 16 m up: taxi-in to the T-hangar lane |
| (a) `a-ramp-establish` | 2530–2926 | 1:24.3–1:37.6 | 2× → 1× | wide shot from the open end of the T-hangar lane, 75 m east-north-east of where it stops (`anchor: 'end'`), 16 m up: it taxis in and parks |
| end card | 2927–3106 | 1:37.6–1:43.6 | — | credits |

**Plan checks [obs, both cases, every frame; the Phase 3b re-plan in section 13]:** all gates pass; hero never off-screen (largest |NDC| 0.49), no line of
sight through a building, no constraint had to act, closest aircraft 13.4 m from the camera, closest light unit 16 m (the
S dolly passes the 28L VASI boxes). On-screen motion of the hero (px/frame at 1920 × 1080): ≤ 1.9 in every shot except the
P touchdown edge shot (≤ 9.7 at touchdown) — the 8× chases ≤ 1.5 (S) and ≤ 1.0 (P), the dollies ≤ 0.2 (S) and ≤ 1.9 (P);
its change ≤ 2.7 px/frame² (the P ramp shot, as the PC-12 turns into its spot) except the P touchdown frame (12.3, the
engine's one-frame stall, section 11). Background pan speed from the camera's rotation: ≤ 1.2 px/frame in the establishing shots and the dollies, ≤ 6.2 in the
climb-out and final chases; the fast pans are the S taxi chase (≤ 34.2 px/frame, 96 frames above 20), the S line-up chase
(≤ 24.2, 61 frames), the S lift-off edge (≤ 42.8, 66 frames), the P touchdown edge (≤ 32.5, 54 frames) and the P taxi
chase (≤ 18.6, none above 20): those carry the motion blur (section 2.4), which halves the streak a viewer sees between
two frames (the review measured a mean absolute difference of 15.9 per pixel between two frames of the S whip pan without
blur; with blur, between frames 270 and 271 of the determinism range: 3.3).

## 7. Render time (finding F12)

One frame = the engine sub-steps + the app's frame (SwiftShader WebGL2, 1920 × 1080, MSAA 4, 4096 shadow maps, the
detailed hero model, the motion-blur pass) + the overlay + `page.screenshot` (PNG) + the write. Measured on this machine
(4 CPUs, no GPU), seconds per frame [obs]:

| Run | Frames | min | median | max | load (1 min) |
|---|---|---|---|---|---|
| review: S frames 600–609, shutter 0 | 10 | 3.43 | **3.96** | 5.79 | 2.1–3.5 |
| review: determinism runs, shutter 0 | 30 × 3 | 3.27 / 4.17 / 5.52 | 3.37 / 4.57 / 6.82 | 4.68 / 7.20 / 7.43 | 4–11 |
| this round: determinism A / B / C, shutter 0.5 | 30 / 30 / 36 | 5.88 / 7.69 / 7.13 | 7.63 / 9.48 / 9.85 | 8.74 / 11.84 / 14.71 | 5.9 / 10.1 / 10.5 (median) |
| this round: P test clip (final chase), shutter 0.5 | 90 | 7.02 | 9.24 | 15.09 | 9.5 |
| this round: determinism A / B / C after the refresh, shutter 0.5 | 30 / 30 / 36 | 7.17 / 9.94 / 7.98 | 11.23 / 13.51 / 12.91 | 17.06 / 17.09 / 20.00 | 11.7 / 14.0 / 14.6 |
| this round: S test clip (taxi chase 8×), shutter 0.5 | 105 | 8.25 | 11.47 | 16.57 | 14.0 |
| this round: P test clip again (refreshed snapshot) | 90 | 7.47 | 13.43 | 16.99 | 14.3 |
| Phase 3b: S spot clips (3 × 60 picks, one process; app hooks, detailed models in the app) | 180 | 3.72 | 7.42 | 14.24 | 9.1 |
| Phase 3b: P spot clips (3 × 60 picks, one process) | 180 | 3.64 | **4.49** | 8.91 | 6.0 |

The other two workflows kept the load at 6–16 for every run of this round (and up to three of these runs overlapped), so
no quiet-machine figure with the blur pass exists; the blur pass is one full-screen pass (not timed separately). The end-card frames need no 3-D frame (0.1–0.5 s).
Skip-ahead before a range: ~100 frames/s; scout: case S 3,720 frames in 42 s.

**Estimate for the planned lists** (3-D frames: S 3,540 + P 2,927 = 6,467; + 360 end-card frames), using the **median**:

| | quiet machine (median 3.96 s/frame) | under the load of this round (load 10–15, median ~11 s/frame) |
|---|---|---|
| case S | 3.9 h | 10.8 h |
| case P | 3.2 h | 8.9 h |
| both, one process | **7.1 h** | 19.8 h |
| + encode (libx264 `-preset slow` at 1080p, measured 7.2 fps at load ~9 and 3.2–3.6 fps at load 14: 90 frames in 12.5–25.3 s, 105 in 32.9 s; 7,186 frames) | + **0.3 h** | + 0.6 h |
| total | **≈ 7.5 h** | ≈ 20 h |

Two processes at once on a quiet machine were not measured (in the earlier round, under load, two processes gave ~4.4 s
of throughput per frame against 6–8 s for one). **Disk:** a frame is 1.4–1.9 MB as PNG (with blur: S taxi chase 1.53 MB, S
whip pan 1.38 MB, P final chase 1.90 MB on average), so the two full frame sets need **~12 GB** (S 3,720 × ~1.5 + P 3,107 ×
1.9); the disk has 24 GB free [obs, df]. The old test-frame directories (`out/video/*/test*_frames`, `picks*`) can be deleted first (~0.7 GB).

**Proposal.** 30 fps (the 1× dolly and the edge pans need it), case S 2:04 and case P 1:44 as planned. If the time is too
long: trim the climb-out chase (33 s → 20 s) and the final chase (33 s → 22 s), which brings S to ~1:51 and P to ~1:33;
render each case as two `--frames` halves.

## 8. App changes: status (Phase 3b, 2026-11-14)

Items 2-6 were applied in `js/live/app.js` and item 1 in `js/live/aircraft.js` (except the `traffic.js` part); the
director now uses them (section 2.4). Items 7-10 belong to the Phase 2 owner (`js/live/traffic.js`, `classifier.js`).

1. **Phase 3b model wiring.** *Done in the views:* every PC12 / SF50 is a `DetailedAircraft`, built from the dims record
   with the model's frame (`withModelFrame`), with flaps (degrees, the model's own settings), rotor, control surfaces,
   lights and `groundRef` driven from the motion (`docs/phase2_app.md` section 11). *Open (engine owner):* `js/live/traffic.js`
   still makes its dims records with `gaDims` (two places), so the engine places the gear origin by the class rule and the
   drawn main gear sits 0.448 m (PC-12) / 0.693 m (SF50) off it along the axis; the two-line change to `modelDims` is in
   `docs/phase3_models.md` section 3.
2. **Engine-step hook** - done: `HWD.stepEngine(now, dt)`.
3. **Separate animation dt** - done: `frame(wall, { engineDt })`; `HWD.qa.frame({ wall, engineDt })`.
4. **No-draw frame** - done: `HWD.qa.frame({ render: false })` (and `cut: true` for a camera cut).
5. **Capture post settings** - done: `HWD.setPost({ shutter })`.
6. **Camera override** - done: `HWD.setCamera(fn | null)`.
7. **Sample provenance on the track** (open, engine): `tr.disp.mode` (the target's `o.mode`) and the gap around the display
   time; the director re-derives obs / inf / rec / nos from `tr.fx` with a copy of `HOLE_S` (8 s).
8. **Rest pose stability** (open, engine; finding F5): no pose change while the engine has an aircraft at rest unless a
   fix moves it. Re-planned on the current engine (section 13), the opening shot of case S measures a rest jitter of
   0 frames (the earlier 6-frame override is kept in the job but no longer needed); the hold is still cut by the two skip
   segments.
9. **A stop in the middle of a moving hole** (open, engine): in case S the engine stopped the taxiing SF50 for ~16 s of
   data inside a 48-s hole whose two end fixes both move; the video labels such a hole "Reconstructed · the stop is
   inferred" (section 3). Not re-checked in this round.
10. **Classifier labels seen in the videos** (open, `js/live/classifier.js`): case S is labelled "Taxiing" from the first
    frame while it still stands; case P "Taxiing" for the last seconds at 0 kt in its parking spot (the video shows
    "Stopped", a video rule [inf]). With the detailed models in the app this also keeps the engine at idle until the phase
    changes (the views shut it down only when parked, in a hangar or silent at rest).

## 9. Overlay and end card (findings F7, F8, F9)

Caption (top left): the type name — the ICAO type designator's family name only, **"Cirrus SF50 Vision Jet"** /
**"Pilatus PC-12"**: the pack's records carry the designator (`t`) and no model or variant field (fields of the PC12
records: `_drop, _masked, _prov, _pt, _src, alt_*, baro_rate, category, emergency, geom_rate, gs, lat, lon, mlat, nac_p,
nav_*, nic, seen*, t, tisb, track, true_heading, type`), and `PC12` covers the PC-12/45, /47, /47E (NG), NGX and PRO.
(Before this round the caption said "Pilatus PC-12 NGX", an unverified variant.) Then "Hayward Executive (KHWD) · runway
28L", the phase line (section 3) and the scene's local time from the data clock (`America/Los_Angeles`, to the second).
Top right: the time-lapse factor ("8×", "TIME-LAPSE"), hidden near 1×. Bottom left: the provenance pill (section 3).
Bottom right: the METAR in force at the scene time (the pack's KHWD reports, remarks cut) and a one-line credit.

End card (last 6 s): what the video is; the D1 sentence; how the holes are filled (interpolated / reconstructed / no
signal); **what the drawn model is and what the data does not say** — PC-12: "drawn as a PC-12 PRO (NGX airframe), the
model of this repository; the ADS-B data gives only the ICAO type designator PC12, which covers every PC-12 variant
(PC-12/45, /47, /47E, NGX, PRO), so this aircraft's variant is not known"; SF50: the production generation is not known;
and the credits: the six notices of `docs/ATTRIBUTION.md` "Notices to show in the app" word for word (imported from
`js/live/about.js NOTICES`, tags stripped), the METAR source (NOAA / NWS Aviation Weather Center), the ground imagery —
now word for word the line of the app's About panel, which keeps the caveat of `docs/ATTRIBUTION.md`: "Ground imagery:
USDA NAIP 2024 (…), public domain. The 24 km backdrop beyond the airport is the USDA NAIP image-service mosaic, which
includes undated overview imagery." (before: "USDA NAIP 2024 aerial imagery", which the backdrop is not) — and the two own
models.

**The date (D1, owner decision).** By default the frames show the date and the time: the caption clock (time of day to the
second), the METAR's day-time group (`ddhhmmZ`: the day of the month and the time) and the end card's "recorded ADS-B,
<month> <year>". (The earlier version of this page said "the end card names no date by default"; that was wrong.) Job
options: `timeOnly: true` drops the METAR day-time group and the month (the time of day stays); `endDate: true` puts the
full date and time on the end card. The overlay refuses to capture a frame whose text looks like a track key, a 6-hex
ICAO address or an N-number (a D1 guard). The overlay's classes carry a `vv-` prefix.

## 10. Test clips (what was rendered, and what the stills show)

All clips 1920 × 1080, 30 fps, H.264 High, yuv420p, CRF 16, `-preset slow`, faststart; frame count checked by ffprobe.
Three stills each (10 / 50 / 90 %), all looked at.

| Clip | Frames | Size | Shot | Snapshot | Hero vs scout |
|---|---|---|---|---|---|
| `out/video/S/test_taxi.mp4`, `test2_taxi.mp4` (earlier round) | 105, frames 427–531 | 2.07 / 2.05 MB | taxi chase, 8× | working tree | 0.0000 m |
| `out/video/P/test_final.mp4`, `test2_final.mp4` (earlier round) | 90, frames 368–457 | 2.71 / 2.64 MB | final chase | working tree | 3.96 m / 0.0000 m |
| `out/video/S/test3_taxi.mp4` (this round) | 105, frames 427–531 | 1.68 MB | taxi chase, 8× | `e26c545…` | **0.00000 m** |
| `out/video/P/test3_final.mp4` (this round; rendered on `baa39ff…`, then again on the refreshed `90e710a…`) | 90, frames 368–457 | 2.56 MB | final chase, 1× | `90e710a…` | **0.00000 m** (both) |

What the stills and spot frames show (all looked at; spot frames by `render --pick`, `out/video/<case>/picks4*/`):
- **S taxi chase (8×), test clip**: the detailed SF50 on the taxiway centreline with its shadow, the 8×
  badge, the METAR in force. In this range the engine stops the SF50 for ~16 s of data inside a recorder hole (section 3):
  the caption reads "Stopped" and "Reconstructed (no ADS-B fix) · no fix for 48 s: the stop is inferred", then "Taxiing"
  and the green "Recorded ADS-B position" as the observed window passes. Problems: the hangar wall fills the left third,
  the parked business jet beside the lane is a GA placeholder, and the grass right of the taxiway is a soft smear — the
  ground texture at that grazing angle, not the blur (the earlier round's shutter-0 still of the same view shows the same).
- **P final chase (1×), test clip**: "Pilatus PC-12" (no variant), gear down, the beacon lit in one still and dark in the
  next (its cycle), "Final 28L", "Reconstructed (no ADS-B fix) · 47 s between the last airborne and the first ground fix";
  the hero ~120 px right of centre (the camera is 9 m left), steady; the foreground ground 150 m below carries a light
  motion blur. From this angle the propeller disc and the flaps are not readable.
- **Motion blur**: S determinism frames 270 / 271 (the fastest whip pan of the taxi chase, 34 px/frame): the background
  streaks, the SF50 stays sharp; consecutive frames differ by 3.3 on average (the review: 15.9 without blur). S 2440 (the
  lift-off edge camera panning at ~42 px/frame), rendered with and without blur: with it the hangars and the runway
  markings streak along the pan, the SF50 is sharp in both. S 1000 (the static 24× hold shot) is bit-identical with and
  without blur: a still camera gets none.
- **Spot frames**: S 100 (`a-establish`: the parked SF50 on the right third, the pill "Reconstructed · no fix for 274 s:
  when it starts to move is inferred"; a parked GA placeholder sits in the foreground, 34 m from the camera); S 1000
  (`hold-wide`, 24×: the SF50 on the left third at the hold; the ground right of it is a soft smear in both renders);
  S 1600 (the dolly at 5 m: the SF50 starting its roll); S 2380 / 2440 (the edge camera at 4.5 m: the SF50 lifting off
  against the light); S 3000 (the climb-out chase in the left turn, 2×); S 3700 (end card); P 1213 (the touchdown edge
  camera at 4.5 m, the 28L VASI boxes 48 m away on the right); **P 1327** (24 frames after the cut into the dolly, the
  frame the review found off its thirds line: the PC-12 now sits on the right thirds line, the background streaked by the
  car's speed); P 1415 (roll-out); P 2214 (8× taxi chase in a turn); **P 2900** ("Stopped" in the T-hangar lane, where the
  app says "Taxiing"); P 3080 (end card: "Pilatus PC-12 · Landing, runway 28L", the model note, the imagery caveat);
  `timeOnly` variants S 1000 / 3700 and P 3080: no METAR day-time group, no month on the end card.
- Fixed after looking in this round: the engine's mid-hole stop was labelled "Interpolated between ADS-B fixes" (now
  "the stop is inferred", section 3). A precaution, not an observed fault: `dev/video.html` now treats frame 0 as a cut,
  so the preview's first frame can never blur against a camera the app rendered during boot (in the renders frame 0 is
  black under the fade-in).

**Phase 3b spot clips** (section 13; 2 s = 60 frames each, all 1920 × 1080, 30 fps, shutter 0.5, the planned cameras
of the Phase 3b plans, rendered as picks into `out/video/<case>/spots/` and encoded from there; hero vs scout 0.00000 m
in both runs, 0 page errors; three stills each at 10 / 50 / 90 %, all looked at, plus crops of the aircraft):

| Clip | Frames | Shot | Size | What the stills show |
|---|---|---|---|---|
| `out/video/S/spot_roll.mp4` | 1660–1719 | c-roll-dolly | 0.49 MB | the SF50 lined up at the 28L start (beside the chevrons), gear down, flaps 15, then the first metres of the roll; caption "Lined up" → "Take-off roll", pill "Reconstructed … 50 s between the last ground and the first airborne fix". The 5.4° yaw onto the runway heading at 3 kt (frames 1691–1697, section 11) is hard to see side-on |
| `out/video/S/spot_rotation.mp4` | 2280–2339 | e-liftoff-edge | 0.89 MB | the SF50 at ~80 kt with both wing-tip landing lights lit, then nose up with the nose wheel off (rotation), the main wheels leaving the runway at frame 2325; flaps 15, gear down |
| `out/video/S/spot_gear.mp4` | 2540–2599 | d-climb-chase (from below) | 1.05 MB | from behind and below, 15–25 m up: all three legs down at the start, then the main legs swinging inward and the nose leg folding (gear 0.94 → 0.6); the V-tail and the fan nacelle against the sky |
| `out/video/P/spot_flare.mp4` | 1090–1149 | e-touchdown-edge | 0.81 MB | the PC-12 ~3 m above 28L, landing lights and beacon lit, gear down, flaps 40, the nose rising (pitch 3 → 5°); far (~300 m) in this shot, the crops show the attitude |
| `out/video/P/spot_touchdown.mp4` | 1170–1229 | e-touchdown-edge | 1.14 MB | the main wheels on the runway with the nose still up and the propeller disc, then the nose lowering; the flaps' Fowler gap visible |
| `out/video/P/spot_rollout.mp4` | 1820–1879 | c-roll-dolly | 0.93 MB | the PC-12 side-on at 40 → 30 kt, flaps 40, nose wheel down; caption "Landing roll 28L", pill "… no fix for 48 s: when it stops is inferred"; the landing light goes out at 30 kt (frame 1865) |

Seen in the stills, not fixed here: the landing-light sprites are large white discs by day (the flare shot: each about a
tenth of the wing span across at ~300 m; `js/env/aircraft_lights.js`, P2's day size, already noted in `docs/phase2_traffic.md` §6); the
ground beside the runway is soft at the 4.5–5 m cameras (section 11, low cameras).

## 11. Open items / not verified

- **The full videos are not rendered** (~7.5 h on a quiet machine, section 7; the detailed models of every PC-12 / SF50
  in view and the low climb-out chase add a little). Before they are: wait until the fix rounds have landed, take a new
  snapshot of BOTH cases (`snapshot --refresh`: the Phase 3b snapshots hold two different mid-round engines, section 2.1),
  then `scout`, `plan` (check the gates, the report and the events of section 13: the shot starts are data times or
  events, and the c-roll-dolly of case S may want to start nearer the roll start), `render` (split into `--frames` ranges
  if wanted), `encode`, `stills`. The packs are now the 120-s lookahead ones (decision (c)); the 60-s packs of the earlier
  rounds are kept in `out/video/packs/old60/`.
- **The plan is tied to the exact timeline** (finding F13): the engine is sensitive to its step grid. Runs on an aligned
  grid agree (the review: 1× vs 8× / 24× within 4.5 cm, same phase, label and provenance), but the job's timeline (ramps
  with h < 1/30, a different pre-roll end) differs from a 1× run by up to 0.78 m, and the P touchdown one-frame stall
  depends on the grid. Any change to a segment's speed or start changes the path: scout and plan again (the stamp chain
  enforces it: the job's segments are part of the scout key).
- **Engine motion seen in the traces** (Phase 2 owner; section 8 items 8–10; re-measured on the Phase 3b scouts,
  section 13): (1) the one-frame stand-still of case P at touchdown is gone; instead the roll slows from 1.28 to 1.03 m per
  frame for one frame 1.3 s after touchdown and then speeds up from 74.6 to 76.0 kt (frames 1227–1240; 5.6 px/frame² on
  screen in the edge shot); (2) and (3) were "lands flat" / "lifts off flat": the current engine flares case P (pitch
  0 → 5° over the last 4.8 s, nose down 1.7 s after touchdown) and rotates case S (3 → 8° over the last 2.4 s of the roll,
  9° in the climb); (4) case S stands lined up 5.4° off the runway heading (294.4° against 299.8°) and yaws onto it in
  0.23 s at 3 kt as the roll starts (frames 1691–1697; seen in the roll spot clip); (5) the roll,
  lift-off, touchdown and roll-out of both cases lie in one recorder hole each (50 s / 47 s): all of it is reconstructed
  (the overlay says so) — the Phase 2 fixer's take-off / landing reconstruction will change them; (6) the parked pivot
  with hops in the opening shot of case S (2–3 px at 72 m; the rest-jitter gate of that shot is raised with a reason;
  the Phase 3b re-plan measures 0 frames);
  (7) the mid-hole stop of the S taxi.
- **Independent check of the scouts** [obs]: the Phase 2 fixer's per-second traces (`out/od3/trace_case_{S,P}.json`, its
  own harness run on its own pack window and step grid, with an earlier engine version) agree with the scouts on
  the ground within 1–3 m (S: taxi median 0.8 m, hold 0.03 m, roll 1.6 m; P: roll 1.1 m, taxi 0.1 m), and in the air
  within 5–20 m (S climb-out median 13.6 m, P final median 4.7 m) — consistent with the step-grid and pack-window
  sensitivity above, not a fault of either.
- **Low cameras** (finding F11): the edge and dolly cameras moved from 1.8–2.2 m to 4.5–5.0 m, so the 1.2-m NAIP ground in
  the lower part of the frame is magnified less (spot frames S 1600, 2380, 2440 and P 1213, 1327, 1415: the runway band
  now fills more of the frame; the near ground is still soft, but less of the frame than at 1.8–2.2 m). The ground near
  the 28L east end (the S hold shot) and beside the S taxi lane looks smeared even with the blur off (bit-identical
  renders): a ground-texture item for the world owner. No z-fighting, shadow acne, LOD pop or fade dither was found by
  the review (the hero's `lodDist` is 8,000 m; alpha 1.0 on every frame); distant hangar edges crawl slightly at
  sub-pixel motion.
- Every PC-12 / SF50 is drawn with its detailed model (Phase 3b), but still positioned with the engine's class-rule dims
  (section 8, item 1: `traffic.js` `modelDims` open); every other type is a GA placeholder (a blocky bizjet stands next
  to the detailed SF50 in the taxi shots).
- The S lift-off edge camera is back-lit, so the SF50 lifts off as a silhouette against the glare (left for
  the owner). In the 8× taxi chase of case S a hangar wall fills the left third for a few seconds.
- Not verified: `dev/video.html` on a real GPU (loaded headless in this round on the working tree: it boots, pre-rolls,
  steps three frames with the planned camera and the overlay; no page error, no missing file); the render time with the blur pass on a quiet machine and with two
  processes; SwiftShader only (a GPU machine should be several times faster — the pipeline is the same).

## 12. Review findings of fix round 1 and where they are addressed

| # | Finding | Fix | Verified by |
|---|---|---|---|
| F1 | renders not pinned to app / model versions; deviation logged only | frozen snapshot + manifest + checked server; stamp chain trace → plan → frames; abort at 0.01 m; models hashed when served; `--refresh=video` | section 2.1; stale P frames refused; 0.00000 m in every run |
| F2 | encode silently truncates at a missing frame | presence + PNG CRC check + PLAN_STAMP before ffmpeg; ffmpeg error output fails; ffprobe count; atomic writes; resume re-draws damaged frames | section 2.6: missing, truncated and CRC-valid-undecodable frames each refused |
| F3 | dolly car drifts to 63 m / 48 m behind | feed-forward of velocity and acceleration; hero px/frame, px/frame², pan, lag error in the report, gated | section 5: lag error ≤ 0.64 / 1.25 m; hero x 1,247–1,249 px |
| F4 | no motion blur on fast pans; stale blur reference | shutter 0.5 on captured frames; the no-draw stub sets `R.prev`; `R.prev` cleared at cuts | section 4: A = B and A = C with blur |
| F5 | SF50 twitch "at rest" in the hold shot | skip segments cut it; rest-jitter metric and gate; app change wanted | section 6; section 8 item 8 |
| F6 | provenance wording, short pill states, "Taxiing" at 0 kt | `rec` start / stop / pause / shift, `nos` for > 90 s; states held ≥ 0.5 s; "Stopped" | section 3 |
| F7 | seed = the recording date; "no date" claim wrong | neutral seed `0x5eed`; the doc states the date is visible; `timeOnly` option | sections 2.2, 9; `timeOnly` spot frames S 1000 / 3700, P 3080 |
| F8 | "PC-12 NGX" unverified | "Pilatus PC-12"; end card names the drawn model and the unknown variant | P test stills |
| F9 | imagery credit dropped the undated-overview caveat | the About panel's line, word for word | section 9 |
| F10 | animation clock slow in speed ramps | frame clock + `views.sync` at 1/fps, engine at h | section 2.3 probe |
| F11 | low cameras smear the NAIP ground | edge 4.5 m, dolly 5.0 m | section 11, picks |
| F12 | estimate used the minimum | median, encode time, disk budget | section 7 |
| F13 | step-grid sensitivity | the scout key includes the segments; noted | section 11 |

## 13. Phase 3b integration (2026-11-14): app hooks, detailed models in the app, re-scout and spot clips

**What changed.**

- `js/live/app.js`: the hooks of section 8 items 2-6 (`HWD.stepEngine`, `frame(wall, { engineDt, render, cut })`,
  `HWD.qa.frame`, `HWD.setPost`, `HWD.setCamera`; `docs/phase2_app.md` section 11).
- `js/live/aircraft.js`: every PC-12 / SF50 in the app is a `DetailedAircraft` with gear, flaps, propeller / fan,
  control surfaces and lights driven from the drawn motion by inferred rules (`docs/phase2_app.md` section 11 lists them);
  pitch and roll are the engine's `disp.pitch` / `disp.roll`.
- `js/video/director.js`: the monkeypatches are gone (rig, views, engine dt, renderer stubs, the `post` wrap); it pauses
  the app's own loop, preloads both models, and drives each frame through the hooks (section 2.4). The trace records the
  drawable's driven state per frame (`detailed`, `vgear`, `gearUp`, `vflaps`, `flapsTgt`, `rotor`, `running`, `ctl`,
  `lights` as N / B / S / L / T letters).
- The packs `out/video/packs/pack_v{S,P}.json.gz` were rebuilt type-only with `build_replay.py --lookahead 120`
  (decision (c); same windows, same payloads: 285 / 197 events, D1 leak check OK).
- Job S (local): `d-climb-chase` moved below the hero (back 45 m, up -3 m, side 12 m, lead 40 m, fov 36°) so the gear
  retraction is seen (section 6).

**Re-scout on the current engine** (snapshots of section 2.1; the round-4 engine fix was in progress, so this is "the
current engine" of the moment, not a final one). Events and the driven state, from the traces [obs, frames at 30 fps]:

| | Case S (SF50 take-off) | Case P (PC-12 landing) |
|---|---|---|
| events | line-up frame 1452 (48.4 s), roll start 1676 (gs > 0.5 kt), "take-off roll" label 1730, lift-off 2325 (77.5 s) at 85 kt | touchdown 1187 (39.6 s) at 81 kt, stop 2101 |
| before (round-1 snapshot, 60-s packs) | line-up 1416, roll 1549, lift-off 2401 | touchdown 1212 |
| pitch | rotation from frame 2253: 3 → 8° over the last 2.4 s of the roll, 9° in the climb (max 11°) | flare from frame 1044 (8 m up): 0 → 5° over the last 4.8 s, nose down 1.7 s after touchdown |
| gear | retraction commanded at frame 2525 (15 m up, 6.7 s after lift-off), fully up at 2704 (6.0 s later) | down throughout (frame 0 is on short final, 147 m up) |
| flaps | 15° from the line-up (set while lining up, 11°/s), up from frame 2867 (122 m = 400 ft, 23.6 s after lift-off) | 40° on final (below 500 ft), kept through the roll, up from frame 2058 as it taxis (56 s after touchdown) |
| fan / propeller | fan 100 rad/s taxiing, 120 on the roll and in the climb | propeller 178 rad/s on final and the roll, spooling to idle (110) below 30 kt |
| lights | taxi: N B T; lined up: N B S; roll and climb: N B S L | final and roll: N B S L; below 30 kt: landing light off, taxi light on (frame 1865) |
| controls | ailerons up to 0.35 of full travel in the climbing turn (bank to 27°); rudder with the nose-wheel steering on the ground | ailerons <= 0.21 on final |

**Plans** (`plan`, both cases): all gates pass. Case S: rest jitter of the opening shot 0 frames (the 6-frame override of
the job is no longer needed), c-roll-dolly lag error <= 0.61 m, hero px/frame <= 1.8 in every shot but the fast pans
listed in section 6; the low climb-out chase is never lower than 8.4 m above the ground and keeps >= 40.8 m from every
aircraft. Case P: the touchdown edge shot's largest hero acceleration is 5.6 px/frame² (was 12.3 with the one-frame
stand-still of the earlier engine; the job's override of 13 is no longer needed), dolly lag error <= 1.22 m.

**Spot clips** (section 10, "Phase 3b spot clips"): case S roll start, rotation, gear retraction; case P flare,
touchdown, roll-out. They show the engine's rotation and flare attitudes, the gear cycle (from below), the take-off and
landing flaps, the landing lights, beacon and strobes on the drawn model, and the propeller disc. Render: median 7.4 s
(S, load ~9) and 4.5 s (P, load ~6) per frame; hero vs scout 0.00000 m; 0 page errors.

**Determinism** (section 4, last row): the same 90 frames (case S taxi chase at 8×, shutter 0.5) rendered by two fresh
browser runs and by a third that drew 6 earlier frames first: 90 / 90 and 90 / 90 PNGs identical (sha256), hero vs
scout 0.00000 m in all three. The hooks, the no-draw frames, the cut flag and the app-side detailed models keep the
pipeline deterministic.

**After the snapshots** (working tree only, comments only, so the snapshots and their scouts / plans / spot clips
stand): one comment in `js/live/aircraft.js` and the director's header comment on the `models` job option.

**D1.** The packs are type-only (both heroes masked by the pack default); the hero is chosen in the page by rule; no
committed text names a case's date or time (the instants above are video frames and event offsets); the livetest
snapshots and the spot clips, which show the scene clock and the METAR day-time group, stay in `out/` (gitignored).
`python3 -I -B tools/check_airport.py`: ALL HARD CHECKS PASSED (D1 and D1(d) dated-window scans clean, after one
rewording in `docs/phase2_app.md`).

**Open / wanted** (owners elsewhere): `traffic.js` `modelDims` (section 8 item 1); the roll-start yaw of case S and the
one-frame speed dip with a 1.4-kt rise early in the case P roll (section 11); the landing-light day size; sections 8
items 7-10.

## 14. Fix round 4, iteration 2 (finding F9): the snapshots on the final engine (2026-11-14)

**Finding.** The Phase 3b snapshots of section 13 (S tree 73209bc0db88, P df19cf8c2cd0) froze the traffic engine in the
middle of fix round 4, so their scouts, plans and spot clips did not show the engine that round 4 ended with, let alone
this iteration's.

**What changed.** `node tools/video/render.mjs <job> snapshot --refresh=engine` replaces the traffic engine
(`tools/video/lib.mjs` `ENGINE_FILES`: `js/live/{traffic,motion,ground,classifier,parking,feed,lookup}.js`) and the
pipeline (`js/video/**`) from the working tree and keeps everything else of the snapshot frozen - renderer, shaders,
models, data and the app shell - because another workflow (OD4) is editing the renderer and model runtime while this
iteration runs. The manifest records the refresh (`refreshed`, `base` chain), and the stamp chain makes scout and plan
mandatory again. (`--refresh=video` remains: the pipeline only.)

**Snapshots now** (the engine was refreshed three times during the iteration as it changed; only the last is current,
and every number below is from it): S tree **f9f6642666d0**, P tree **be6a2b90f71b**, both holding `traffic.js` sha256
5fd978f57963… - the final engine of `docs/phase2_run.md` section 11 - over the frozen Phase 3b renderer, shaders, models
(pc12.glb 87731cce…, sf50.glb 49242e41…) and data. The OD4 look fixes made since the Phase 3b snapshot are therefore NOT
in these snapshots; a full render that should show them needs a full new snapshot (`--refresh`), then scout and plan.

**Re-scout** (events from the traces; video frames at 30 fps):

| | Case S (SF50 take-off) | Case P (PC-12 landing) |
|---|---|---|
| events now | line-up (label) frame 1523 (50.8 s) at 7.8 kt, roll start 1690 (56.3 s), lift-off 2362 (78.7 s) at 84.9 kt | touchdown 1187 (39.6 s) at 80.8 kt, stop 2101 |
| section 13 (mid-round-4 engine) | line-up 1452, roll start 1676, lift-off 2325 at 85 kt | touchdown 1187 at 81 kt, stop 2101 |
| line-up / roll-out | taxi onto 28L at a constant 7.7-7.8 kt, nose 290.8 → 299.9° monotonically in ~2 s while it joins the centreline, 'Lined up 28L' from frame 1530, 7.8 → 6.8 kt into the rolling start, then the roll | no speed rise in the roll; the observed roll-out runs ~0.9 m off the fix-following target and is pulled onto it near frame 1603 (below) |
| hero not drawn | 0 frames | 0 frames |

**Plans and gates** (`plan`): all gates pass in both cases. Case S: rest jitter 0 frames in every shot, including
`a-establish` (the job's `restJitter: 6` override, written for the parked SF50's pivots of the round-1 engine, is no longer
needed and was removed) and `lineup-chase` (hero ≤ 0.60 px/frame, ≤ 0.03 px/frame², rest jitter 0); c-roll-dolly lag
error ≤ 0.62 m. Case P: `e-touchdown-edge` now ≤ 0.47 px/frame² (its `heroAcc: 13` override for the old one-frame
stand-still at touchdown was removed); `c-roll-dolly` measures 2.52 px/frame² at frame 1603 (limit 1.5), where the
observed roll-out body (51 kt) is pulled 0.9 m onto its fix-following target (braking 3 → 1.4 m/s² within 0.2 s): the job
now carries `heroAcc: 3` for that shot with this reason (an engine residual, open). The job files stay local
(`out/od3/video_{S,P}.json`, gitignored).

**Determinism** (`determinism --frames=1683-1697`, case S at the roll start, shutter 0.5): 15 / 15 PNGs identical
(sha256) between two fresh browser runs, and 15 / 15 identical in a third run that drew 6 earlier frames first.

**Spot stills** (`render --pick=…`, 1920 × 1080, looked at; local in `out/video/{S,P}/picks_r4i2/`, they show the scene
clock and the METAR day-time group): case S frames 1450 (taxi turn toward 28L, 4× time-lapse), 1530 (lined up, the
nose still closing the last degrees onto the runway heading), 1690 (roll start on the centreline), 2300 (late roll,
landing lights on, edge shot) and 2362 (lift-off, nose up, 'Climbing out'); case P frames 1067 (short final, landing
lights), 1150 (flare), 1187 (touchdown), 1250 (landing roll) and 1603 (roll-out dolly, 'Recorded ADS-B position'). Hero vs
scout 0.00000 m, 0 page errors; 4.5 s (S) and 9.4 s (P, load ~9.5) median per frame.

**Not done here.** No clip was encoded (the spot clips of section 13 stand for the mid-round engine only); the full
videos are still the orchestrator's (section 11).

## 15. Fix round 4, iteration 3 (findings F1, F4, F5, F10): the snapshots on the iteration-3 engine (2026-11-20)

**Findings.** F1 (major): in case P's roll-out (frames 1601-1630, 13-16 s after touchdown) the drawn position moved at 52 → 43 → 37 →
50 kt while the shown speed stayed at 50-51 kt, and the nose swung 4° in 0.3 s (up to 12.6°/s); iteration 2 had covered it with a plan-gate
override (`heroAcc: 3` on `c-roll-dolly`, 2.52 px/frame² measured against the 1.5 limit). F4: the SF50 set its take-off flaps at the hold,
retracted them on the taxi onto 28L (frames 1123-1163, filmed in `lineup-chase`) and extended them again lined up. F5: its nose dropped
8.2 → 5.4° in the first second after the lift-off (`e-liftoff-edge`). F10: the 8x taxi chase out of the FBO showed 12.5 kt, a 3.1-m/s²
stop into a 25°/s turn and ~2 m/s² of lateral acceleration. The engine causes and changes are in `docs/phase2_run.md` section 12 and
`docs/phase2_traffic.md` §4.

**What changed in the pipeline.** `tools/video/lib.mjs`: `ENGINE_FILES` now include `js/live/aircraft.js` (its flap / gear / power
rules drive the detailed models from the engine's motion; its only dependency on the frozen model runtime is `js/aircraft/models.js`
`createAircraft` / `withModelFrame`, unchanged since the snapshot), so `snapshot --refresh=engine` carries the F4 rule; the static
server's port range can be moved with `HWD_VIDEO_PORTS=lo-hi` (default 8700-8749; this iteration used 8650-8699 because another workflow
held 87xx). The job of case P (`out/od3/video_P.json`, local) no longer carries the `heroAcc` override; nothing else in either job
changed.

**Snapshots now** (refreshed with `--refresh=engine` on the final engine files of `docs/phase2_run.md` 12.1 and the final
`aircraft.js`; renderer, shaders, models and data still frozen from Phase 3b, so the OD4 look fixes are NOT in them): P tree
**d89d78cfaff9**, S tree **5dabbf8e2640**; both re-scouted and re-planned. Events are unchanged (P: touchdown frame 1187 at 80.8 kt,
stop 2101; S: line-up 1509, roll 1686, lift-off 2362 at 84.9 kt); hero not drawn 0 frames.

**Plans and gates** (`plan`, both cases): **all gates pass with no override**. Case P `c-roll-dolly` hero ≤ 0.34 px/frame,
≤ 0.22 px/frame² (was 2.52 with the override), lag error ≤ 1.2 m; case S `c-roll-dolly` ≤ 0.11 px/frame², lag error ≤ 0.62 m,
`e-liftoff-edge` ≤ 0.47 px/frame².

**Checked on the scout traces** (every frame, [obs]):

| | Case P | Case S |
|---|---|---|
| F1: ground frames above 30 kt, drawn speed (over 3 frames) - shown speed | ≤ 0.14 kt (frames 1187-1930; was 8.9-13 kt at 1603-1629) | ≤ 0.06 kt (1500-2362) |
| F1: yaw rate on those frames | 0°/s (was up to 12.6°/s, 40 frames > 4°/s) | 0°/s |
| F4: flaps | 40° on final and through the roll (unchanged) | 0 → 15° at the hold (frames 959-999), 15° held through the taxi onto 28L and the line-up to 400 ft in the climb (2867), then up |
| F5: pitch in the first 3 s after the lift-off | - | 8.3° at the lift-off, 8.36-9.0° after (no dip; was 8.2 → 5.4°) |
| F10: the taxi out of the FBO (frames 76-958) | - | ≤ 9.8 kt; the gentle profile itself brakes ≤ 1.5 m/s² and corners at ≤ 1 m/s², but the drawn BODY still brakes at 3.0 m/s² for ~0.3 s and turns at its 25°/s limit (1.7 m/s² lateral at 7.7 kt) in the first FBO turn (frames 156-184, the follower's corner rule; open, `docs/phase2_run.md` 12.7) |

**Determinism.** Case P at the F1 roll-out (`determinism --frames=1597-1611`, shutter 0.5): 15 / 15 PNGs identical between two fresh
browser runs and 15 / 15 after rendering earlier frames first, hero vs scout 0.00000 m (on tree c39fd5f32a86, the engine of 12.1 before the
final one-line `aircraft.js` change; re-run on the final trees below). On the final trees (d89d78cfaff9 / 5dabbf8e2640): case P frames 1597-1611 and case S frames 1445-1459 (the taxi onto 28L with the
take-off flaps, F4), shutter 0.5: 15 / 15 identical between two fresh browser runs and 15 / 15 after rendering earlier frames, in both
cases; hero vs scout 0.00000 m, 0 page errors (10-13 s per frame at a load of ~11).

**Spot stills** (`render --pick`, 1920 × 1080, looked at; local in `out/video/{P,S}/picks_r4i3/`, they show the scene clock and the
METAR day-time group; rendered on trees c39fd5f32a86 / a5ae138379cb, the same hero motion as the final scouts): case P frames 1250
(landing roll, reconstructed), 1603 and 1625 (the F1 roll-out in the dolly: the PC-12 on the centreline, nose on the runway heading, at
the same screen place in both); case S frames 170 (taxi out of the FBO), 1000 (holding short, 24x), 1450 (the taxi onto 28L at 4x, flaps
down - looked at in a crop) and 2380 (just after the lift-off: nose up, gear down, landing lights). 4.2-6.8 s per frame, 0 page errors.

**App check (F4).** The app's own views (`js/live/aircraft.js`, snapshot mode on the type-only video pack, the reviewer's livetest job,
local): the SF50 draws 15° of flaps at the hold, on the taxi onto 28L (was 0°), lined up and in the climb; the PC-12 40° on its landing
roll; the E8 freeze test unchanged (no field or card change at the frozen clock).

**Not done here.** No clip was encoded; the full videos are still the orchestrator's (section 11), from a full new snapshot
(`--refresh`) once OD4's look fixes are to be in them.

## 16. Fix round 5 (recheck findings R2, R6, R7; items V1-V3): the snapshots on the round-5 engine (2026-11-21)

**Findings.** R2: video P's PC-12 set its take-off flaps (15°) at the hold-short after its landing and taxied in with them to the stop
(frames 2109-3106, filmed in `b-taxi-chase`, `a-ramp-establish` and the end card). R6: video S's SF50 rocked its wings -2.9 → +5.8° in
1.6 s at 45-70 ft where the take-off plan hands over to fix-following (`d-climb-chase`). R7: the SF50's fix-following taxi in
`lineup-chase` stuttered (drawn 7.9 → 4.6 → 6.3 → 6.4 → 5.5 → 7.1 kt while 7.8 kt was shown) and the chase camera juddered with it,
which no plan gate could see; video P's runway exit turn ran at 1.6-1.9 m/s² lateral at 20°/s. The engine causes and changes are in
`docs/phase2_run.md` section 13.

**What changed in the pipeline.**
- `js/video/camera.js`: a per-shot **camera judder** measure (`camAccMax` / `camAccAt` in the plan report): the camera's per-frame step
  (m per video frame) whose change reverses sign on two neighbouring frames - faster / slower / faster - as a fraction of the step. The
  reviewer's stutter (steps 0.47 → 0.27 → 0.37 → 0.32 m) measures 0.37 on it. The interrupted attempt of this round measured the camera's
  acceleration in data time instead; that is no measure here (the camera springs run in video time, and every time-lapse speed ramp read
  as up to 35 m/s²), and one smooth minimum - a hero slowing and rolling on - is a single reversal, not judder.
- `tools/video/render.mjs`: plan gate `camAcc` <= 0.05 for chase shots (with the other gates; [inf] design limit).
- The local job of case S (`out/od3/video_S.json`) starts 4 s earlier: on the round-5 engine the SF50 leaves its FBO spot ~4 s earlier
  in the job window than in the iteration-3 snapshot (the app now agrees with the Node trace of `tools/traffic/od3_trace.mjs`), so the
  opening shot would have started on a moving aircraft. It again opens on the parked SF50, which moves at frame 103. Every later frame of
  case S is 120 frames later than in section 15. Nothing else in either job changed; neither job carries a gate override.

**Snapshots now** (`snapshot --refresh=engine`: the engine files of `tools/video/lib.mjs` `ENGINE_FILES` and `js/video/**` from the
working tree; renderer, shaders, models and data still frozen from Phase 3b, so OD4's look fixes are NOT in them - the orchestrator
re-snapshots after OD4): S tree **8b46d7086b79**, P tree **91d35e6bf382**, holding `traffic.js` sha256 e200ec261122…, `motion.js`
c9b302d72d77…, `aircraft.js` 2fbc4c333138… (the final engine of `docs/phase2_run.md` 13.1). Both re-scouted and re-planned.

**Events** (scouts): S parked at frame 0, moves at 103, lined up 1636, roll 1811, lift-off 2482 at 84.9 kt; P touchdown 1187 at 80.8 kt.
Hero not drawn: 0 frames in both; 0 page errors.

**Plans and gates** (`plan`, both cases): **all gates pass with no override**. Camera judder in the chase shots: S `b-taxi-chase` 0.01,
`lineup-chase` 0, `d-climb-chase` 0; P `d-final-chase` 0, `b-taxi-chase` 0.02. Other values as in section 15 (S `c-roll-dolly` lag error
<= 0.62 m, `e-liftoff-edge` <= 0.47 px/frame²; P `c-roll-dolly` <= 0.21 px/frame², lag error <= 1.2 m).

**Checked on the scout traces** (every frame, [obs]; local checker over +-3 frames in data time):

| | Case S | Case P |
|---|---|---|
| ground frames 2-30 kt: drawn speed - shown speed | <= 0.54 kt over the whole video (iteration 3: up to 1.75 kt and a 3.99-m/s² hitch in `lineup-chase`) | <= 0.64 kt on the taxi-in, <= 0.11 kt on the roll-out |
| taxi braking / lateral / yaw | braking <= 1.95 m/s², lateral <= 0.9 m/s² (single frames at route vertices up to 1.57), yaw <= 18.8°/s, from the FBO to the line-up | exit turn and taxi-in: lateral <= 1.22 m/s², yaw <= 12.7°/s, braking <= 2.0 m/s² (iteration 3: 1.6-1.9 m/s² lateral at 20°/s in the exit turn); the planned braking after the last roll fix, 3.5 m/s² for ~3 s, remains |
| flaps | 0 → 15° at the hold (frame 1079), held through the taxi onto 28L, the roll and the climb to 400 ft (2987), then up | 40° on final and through the roll-out; target 0 from frame 2058 (off the runway): the flaps **retract through the post-landing hold-short** (20.9° at 2109, 5.2° at 2152, ~27 s of data time at 1/6 of the travel per s [inf]) and are up (< 0.05°) from frame 2166 to the stop *(round 5 iteration 3, G9: this said ~2185)* (iteration 3: 15° from the hold to the end). *Corrected in round 5 iteration 2 (G7): this row said 0° at the hold-short.* |
| roll below 200 ft | <= 1.8°/s and <= 2.4° of bank through the hand-over (frames 2662-2722, 6-8 s after the lift-off; iteration 3: 15°/s, -2.9 → +5.8°), <= 4.6°/s after it | <= 1.2°/s on final |
| labels | Parked → Taxiing → Holding short → Taxiing → Lined up 28L → Take-off roll 28L → Climbing out 28L (one runway format from the lift-off through the hand-over; was 'Climbing out' → 'Climbing out 28L') → Crosswind 28L → Departing | Final 28L → Landing roll 28L → Taxiing on the runway 28L → Taxiing → Holding short → Taxiing → Stopped |

Small rest: on P's roll-out, at the plan → observed hand-over (frames 1445-1452), the speed rises 62.54 → 63.26 kt (iteration 3, unchanged).

**Determinism** (`determinism --frames=…`, shutter 0.5, final trees): case S frames 2700-2714 (the hand-over): 15 / 15 PNGs identical between
two fresh browser runs and 15 / 15 after rendering earlier frames first; hero vs scout 0.00000 m, 0 page errors (5.9-12.5 s per frame at a
load of ~8).

Case P frames 2050-2064 (the runway exit, flaps retracting): 15 / 15 identical between two fresh runs and 15 / 15 after earlier frames
first; hero vs scout 0.00000 m, 0 page errors (9.4-17 s per frame at a load of ~12-16, another workflow rendering).

**Spot stills** (`render --pick`, final trees, looked at; local in `out/video/{S,P}/picks_r5/`, not committed: they show the scene clock
and the METAR day-time group): case S frames 1513 (`lineup-chase`, taxiing toward 28L with the take-off flaps set, the chase camera
steady behind it), 2452 (rotation, head-on, landing lights on), 2700 (the hand-over: wings level over the extended centreline, gear still
down); case P frames 1187 (touchdown on the mains, flaps 40°), 1637 (roll-out from the side, on the centreline), 2073 (the exit turn,
flaps going up), 2336 (taxi-in on the taxiway centreline, flaps up). Nothing wrong was seen; the look of the renderer and models is the
frozen Phase 3b one (OD4's fixes are not in these snapshots).

**App check** (`livetest.mjs`, the app itself on the working tree, `docs/phase2_app.md` 12): the snapshot cases on case P's taxi-in
(`P_taxiin`), its hold-short and its stop draw the PC-12 with the flaps up (iteration 3: 15° on the taxi-in); case S keeps 15° from the
hold to the climb.

**Not done here.** No clip was encoded and no full video rendered (the orchestrator renders them after OD4's look fixes, from a new
snapshot). The braking after P's last roll fix (3.5 m/s² for ~3 s, planned) and the small speed rise at P's plan → observed hand-over
remain (above).

## 17. Fix round 5, iteration 2 (recheck findings G3, G5, G7): the snapshots on the iteration-2 engine (2026-11-21)

**Findings.** G3: in fix-following turns the drawn bank of video S's SF50 rocked about ±5° every ~0.7 s of video (33 swings of >= 4° in
`d-climb-chase`, frames 3242-3601, at 920-1,590 ft); the round-5 roll limit applied only below 200 ft. G5: ground-speed steps and dead stops
at mode hand-overs in the app (no hero frame of either video was affected: S's taxi stays within 0.54 kt of the shown speed, as in section 16). G7: section
16 said video P's flaps were 0° at the post-landing hold-short; they were retracting through it (corrected in place). The engine causes and
changes are in `docs/phase2_run.md` section 14.

**Snapshots now** (`snapshot --refresh=engine`, renderer / shaders / models / data still frozen from Phase 3b, so OD4's look fixes are NOT in
them - the orchestrator re-snapshots after OD4): S tree **9a5930ad1a5e**, P tree **e814076cd53b**, holding `traffic.js` 9437e3c5a1ea…, `motion.js`
ba446d169cb7…, `aircraft.js` 2fbc4c333138… (unchanged). Both re-scouted and re-planned; the jobs are unchanged (no gate override). Nothing in
`js/video/**` or `tools/video/**` changed in this iteration.

**Events** (scouts): as in section 16 - S parked at frame 0, moves at 103, roll 1811 (it rolls onto 28L without stopping: the scout's
'lineup' event is the roll start), lift-off 2482 at 84.9 kt; P touchdown 1187 at 80.8 kt, stop event 2036. Hero not drawn: 0 frames;
0 page errors.

**Plans and gates** (`plan`): **all gates pass, no override**. S: every shot's report equals section 16's except `d-climb-chase` (camera
step <= 4.99 m against 5.02, |ndc| <= 0.22 against 0.21 - the smoother bank moves the chase camera's target a little); P: identical to
section 16.

**Checked on the scout traces** (every frame, [obs]; local checker):

| | Case S | Case P |
|---|---|---|
| wing rock (bank swinging >= 4° one way and back within 1.5 s of data time, above 200 ft) | **0** (round 5: 33 in `d-climb-chase`); the crosswind turn rolls in and out once; roll rate <= 15°/s | 0 |
| bank below 200 ft | <= 2.3°, <= 2.5°/s | <= 0.3°, <= 0.7°/s |
| ground: largest deceleration of the shown speed over 0.3 s | 1.96 m/s² (frame 1507, taxi) | 3.5 m/s² (frame 1831: the planned braking after the last roll fix, as in section 16) |
| flaps | 0 → 15° at the hold (frames 1079-1246), 15° through the taxi onto 28L, the roll and the climb to 400 ft, then up (as in section 16) | 40° on final, the roll-out and the runway taxi (to frame 2057); retracting from the exit: 39.6° → 21.3° taxiing to the hold-short, **20.9° → 5.5° through the post-landing hold-short** (2109-2151), 5.2° → 0 on the taxi-in; 0 at the stop (2851) |
| labels | Parked → Taxiing → Holding short → Taxiing → **Taxiing on the runway 28L** (1676-1810; section 16: 'Lined up 28L' while rolling at 8 kt) → Take-off roll 28L → Climbing out 28L → Crosswind 28L → Departing | Final 28L → Landing roll 28L → Taxiing on the runway 28L → Taxiing → Holding short → Taxiing → Stopped (unchanged) |

**Determinism** (`determinism --frames=…`, shutter 0.5, final trees): case S frames 3262-3276 (the crosswind turn in `d-climb-chase`): 15 / 15 PNGs identical between two fresh browser
runs and 15 / 15 after rendering earlier frames first (6 frames of lead); hero vs scout 0.00000 m, 0 page errors (3.1-8.7 s per frame at a
load of 3.5-10.7). Case P frames 2100-2114 (the post-landing hold-short, flaps retracting): 15 / 15 and 15 / 15; hero vs scout 0.00000 m,
0 page errors (4.2-6.0 s per frame at a load of ~3).

**Spot stills** (`render --pick`, final trees, looked at; local in `out/video/{S,P}/picks_r5i2/`, not committed: they show the scene clock
and the METAR day-time group): case S frames 1700 (`c-roll-dolly`: rolling onto 28L with the take-off flaps set, captioned 'Taxiing on the runway 28L'), 3262, 3270
and 3277 (`d-climb-chase`, the crosswind turn: the same steady left bank in all three - no rock -, the strobes flashing at 3277); case P
frames 1831 (`c-roll-dolly`, the roll-out on the centreline, flaps down), 2109 (`b-taxi-chase`, the post-landing hold-short: the flaps
visibly part-way down) and 2152 (taxiing on, flaps nearly up). Nothing wrong was seen; the look of the renderer and models is the frozen
Phase 3b one (OD4's fixes are not in these snapshots).

**App check** (`livetest.mjs`, the app itself on the working tree): `docs/phase2_app.md` section 13.

## 18. Fix round 5, iteration 3 (recheck findings G2, G3, G6, G7, G9): the snapshots on the iteration-3 engine (2026-11-27)

**Findings.** G2: ground-speed steps and dead stops at mode hand-overs in the app. G3: wing rock in one forced climb-out and in
fix-following data turns (in neither video: section 17's scouts had 0 swings). G6: the holding-position marking at video S's hold (A1 near
the 28L end) drawn reversed - the SF50 held facing the dashed lines. G7: video P's PC-12 slowed from 8.9 to 0.6 kt at the far edge of 28R
while crossing it on an inferred route, on camera in `b-taxi-chase`. G9: `docs/phase2_run.md` 13.3 / 13.5 / 14.3, `docs/phase2_app.md` 12 and
section 16 of this file put video P's drawn flaps up from frame ~2185; they were up (< 0.05°) from frame 2166 of the iteration-2 scout
(corrected in place, marked; section 17 had the right frames). The engine causes and changes are in `docs/phase2_run.md` section 15. The marking change is in `js/live/markings.js`,
which the snapshots' frozen world does NOT hold (`snapshot --refresh=engine` refreshes the traffic engine only): the video hold keeps the
old marking until the orchestrator re-snapshots (after OD4); the app shows the new one (`docs/phase2_app.md` 14).

**Snapshots now** (`snapshot --refresh=engine`, renderer / shaders / models / data still frozen from Phase 3b): S tree **e7c0a335222b**, P tree
**a396075b2608**, holding `traffic.js` cf1d7dce5631…, `motion.js` 255fa1fb9cf6…, `aircraft.js` unchanged. Both re-scouted and re-planned; the
jobs are unchanged (no gate override). Nothing in `js/video/**` or `tools/video/**` changed in this iteration.

**An intermediate engine failed the plan** (S, `a-establish`: hero 5.63 px/frame and 6.54 px/frame² at frame 275, against 4 and 3): the
hero leaving the FBO ran past its trail end at a corner and jumped 0.27 m sideways in one frame. Traced and fixed in the engine
(`docs/phase2_run.md` 15.3 G2: the anticipation read the body's physics offset as path speed; the trail's re-anchoring); the final snapshots
pass.

**Events** (scouts): as in section 17 - S parked at frame 0, moves at 103, roll 1811, lift-off 2482 at 84.9 kt; P touchdown 1187 at 80.8 kt,
stop event 2036 (the roll-out's end), 'Stopped' at the stand from frame 2850. Hero not drawn: 0 frames; 0 page errors.

**Plans and gates** (`plan`): **all gates pass, no override**. S: every shot's report equals section 17's; P: equal to section 17's except
`a-ramp-establish` (aircraft clearance >= 69.31 m against 69.39, fixture clearance 527.96 against 527.91 m - the traffic around the ramp moves a
little differently).

**Checked on the scout traces** (every frame, [obs]; local checker):

| | Case S | Case P |
|---|---|---|
| wing rock (bank swinging >= 4° one way and back within 1.5 s of data time) | 0; roll rate <= 15°/s above 200 ft, <= 2.4°/s below | 0 |
| ground: largest drop of the shown speed over 0.3 s of data time | 2.1 m/s² (frame 1793, the slow-down on 28L before the roll - the same on the section-14 engine) | 3.2 m/s² (frame 1821, the planned roll-out braking) |
| ground: drawn position step off the drawn speed (> 0.05 m) | none but the timeline's two cuts (frames 1079, 1219) | 1 frame, 0.075 m (frame 2149, starting from the hold-short at 0.7 kt) |
| taxi after the post-landing hold-short (G7) | - | across 28R and on at 5.9-12.4 kt: 6.5-6.8 kt away from the hold, 8.2 kt over the runway, 5.9 kt in the corner after it (frame 2222); section 17's scout: 8.9 -> 0.6 kt at the far edge |
| flaps | as in section 17 | 40° to the exit; retracting from frame 2058, 20.9° at the hold-short (2109), < 0.05° from frame 2166 (as in iteration 2) |
| labels | as in section 17 | as in section 17 |

**Determinism** (`determinism --frames=…`, shutter 0.5, final trees): case S frames 3262-3267 (the crosswind turn in `d-climb-chase`): 6 / 6
PNGs identical between two fresh browser runs and 6 / 6 after rendering earlier frames first (3 frames of lead); hero vs scout 0.00000 m, 0
page errors (6.4-11.5 s per frame at a load of 7.2-9.9). Case P frames 2216-2221 (taxiing on after the 28R crossing, into the corner of
G7): 6 / 6 and 6 / 6; hero vs scout 0.00000 m, 0 page errors (10.2-16.5 s per frame at a load of 9.1-10.5).

**Spot stills** (`render --pick`, final trees, looked at; local in `out/video/{S,P}/picks_r5i3/`, not committed: they show the scene clock
and the METAR day-time group): case S frames 1700 (`c-roll-dolly`: on 28L at 7 kt, captioned 'Taxiing on the runway 28L'), 3262 and 3277
(`d-climb-chase`, the crosswind turn: the same steady left bank in both, the strobes flashing at 3277); case P frames 1831 (`c-roll-dolly`,
the roll-out on the centreline, flaps down), 2109 (`b-taxi-chase`, the post-landing hold-short, flaps part-way down) and 2222 (the corner
after the 28R crossing, captioned 'Taxiing' at 6 kt: wings level, wheels on the pavement - section 17's scout was at 0.6 kt at the far edge
here). Nothing wrong was seen; the look of the renderer and models is the frozen Phase 3b one (OD4's fixes are not in these snapshots), and
video S's hold keeps the old A1 marking (above).

**App check** (`livetest.mjs`, the app itself on the final tree): `docs/phase2_app.md` section 14.

## 19. The local work files rebuilt (2026-12-21)

**What was lost.** The container was replaced, and with it everything gitignored: the replay packs, the OD3 windows, packs and jobs, the
snapshots and all evidence folders (paths into `out/` in the older sections no longer exist). This section says how the inputs were rebuilt
and how far they are the old ones. Everything below was compared on a detached checkout of commit **7d32fa6** (`traffic.js` cf1d7dce5631…,
`motion.js` 255fa1fb9cf6…, `aircraft.js` 2fbc4c333138…, harness 49cac0e2f9fd…), the tree the numbers of section 18 and of
`docs/phase2_run.md` 15.4 belong to; the working tree has moved on since.

**The commands** (from `hwd3d/`, a clean clone; numpy, scipy, shapely and Pillow are needed by `check_airport.py` only):

```bash
python3 tools/live/build_replay.py --pack harness     # out/replay/pack_{heli,pat,night,weekday,weekend}.json.gz (15 s)
node tools/video/build_jobs.mjs                       # out/od3/{windows,video_S,video_P}.json, out/od3/packs/, out/video/packs/ (1.5 min)
node tools/traffic/replay_engine.mjs <w> --strict --open app --lookahead 120|60 --log          # w = heli, pat, night, weekday, weekend
node tools/traffic/replay_engine.mjs od3s --pack out/od3/packs/pack_od3s.json.gz --strict ...  # and od3p
node tools/traffic/od3_trace.mjs S|P
node tools/video/render.mjs out/od3/video_S.json snapshot|scout|plan|render                     # and video_P.json
```

- **Sources.** The jobs are now committed as `tools/video/jobs/{S,P}.template.json`: shots, speeds, and times in seconds relative to the whole
  minute nearest to the first fix after the event's recorder hole. `tools/video/find_hero.py` finds the movement in all recorded hours by
  rule: the type, the event on 28L (a take-off whose first airborne report is on the runway line; a full stop whose first ground report is a
  roll on the runway), not flagged LADD / PIA; then section 3's own choice, the most ground reports at HWD, and at a tie the longer record. One
  movement meets case S's conditions. Three meet case P's, and two of those tie on the ground reports; the longer record is the documented
  case. Written only into `out/`; run by hand, `find_hero.py` prints nothing without `--show`.
- **D1.** `tools/check_airport.py` `d1_video_jobs` (hard, also in `--d1-windows`): no date, clock time, epoch, window or fix count in the
  templates, in any other committed video job, or in the code of `tools/video/`; 9 planted cases. It hits on both resolved jobs, as it should.
- **METARs.** The recorded hours are past the 30-day look-back of aviationweather.gov, so `build_replay.py` falls back to the committed cache
  `refs/cache/metar/`: the 140 KHWD reports of the recorded hours from NOAA NCEI's GHCN-hourly file. That file has no KHWD report
  from 9 Nov 2026 16:43 UTC to the end of the recording, so packs of those hours carry none (weekday); the default replay pack, weekend,
  has five. The engine does not read the METAR, the app's weather in replay mode does. `tools/live/test_shim.mjs` now expects the 120-s
  lookahead of decision (c) and, on a pack without reports, the shim's "no METAR" answer (502).
- **Keys.** Pack keys are salted per build, so packs differ byte for byte from the lost ones. No result below depends on it.

**Harness** (`docs/phase2_run.md` 15.4, 'after'): all seven windows at both lookaheads, 89 gates each: **1,246 of 1,246 cells equal**, and the
failed-gate counts too. The five named windows were built full-ident before and are type-only now; no gate changed. The end of the `od3s` pack
is not fixed by this: ends up to 5 min later than the one chosen give the same table (120 s; the shortest was taken). Its start is fixed by
the table, by the 281 airborne samples of `docs/phase2_app.md` 10 and by the trace's 0.1-s grid. `od3p` was the only one of the windows tried that
reproduces its column.

**OD3 traces** (`od3_trace.mjs`, against `docs/phase2_run.md` 11.5, 13.5 and 15.5): case S lift-off 550 m along 28L at 85.0 kt and 8.4°, roll 535 m,
802 ft/min 10 s later; case P touchdown 411 m past the threshold at 80.7 kt, 5.0° nose up, -223 ft/min, largest ground deceleration
3.6 m/s² at +21 s; the same label sequences. All as documented.

**Scouts and plans** (full snapshots of 7d32fa6, so the renderer, the models and the A1 marking are that commit's, not Phase 3b's):

| | Documented | Rebuilt |
|---|---|---|
| frames S / P; pre-roll S | 3,840 / 3,107; 9,871 steps less the 4 s of section 16 | 3,840 / 3,107; 9,831 |
| frames per provenance class (section 3), S (+ the 120 frames of section 16, all `rec`) / P | obs 591, inf 1,247, rec 1,882 + 120 / obs 797, inf 743, rec 1,567 | the same, to the frame |
| S events | moves 103, cuts 1079 and 1219, on the runway 1676, roll 1811, lift-off 2482 at 84.9 kt, flaps set from 1079, up from 2987 | the same |
| P events | touchdown 1187 at 80.8 kt, stop 2036, hold-short 2109-2151, 'Stopped' 2850; flaps 20.9° at 2109, < 0.05° from 2166; 5.9 kt at 2222 | the same |
| gates | all pass, no override | all pass, no override |
| S `c-roll-dolly` / `e-liftoff-edge` / `d-climb-chase` | lag <= 0.62 m / <= 0.47 px/frame² / step <= 4.99 m, \|ndc\| <= 0.22 | the same |
| P `e-touchdown-edge` / `c-roll-dolly` | <= 0.47 px/frame² / <= 0.21 px/frame², lag <= 1.2 m | the same |
| P `a-ramp-establish` clearance: aircraft / fixtures | 69.31 / 527.96 m | the same |
| camera judder: S taxi, line-up, climb; P final, taxi | 0.01, 0, 0; 0, 0.02 | the same |

**How the shot parameters were recovered.** Section 6 gives distances, heights and starts; fields of view, aim leads and framing points were not
written down. They were fitted to the plan figures of the earlier sections on the engines those figures belong to, scouted from the commits
that hold them: section 14 (65de1d9; also its events: line-up 1523, roll 1690, lift-off 2362, P stop 2101) `lineup-chase` 0.60 px/frame and
0.03 px/frame², P `c-roll-dolly` 2.52 px/frame² at frame 1603; section 15 (f4b9c59) S 0.11, P 0.34 and 0.22; sections 17 and 18 the ramp shot's
clearances (69.39 / 527.91, then 69.31 / 527.96 m). All are met by the committed templates. The two taxi chases were fitted to the pan
figures of section 6 on 343d5df, whose engine is close to, but not, the uncommitted one of that round (34.17 px/frame and 96 frames over 20
against 34.2 and 96).

**Not recovered exactly** (no documented figure depends on them; chosen from the text of sections 6 and 10): the azimuth and drift of S
`a-establish` (135°, "south-east"; 0.5 m/s) and of S `hold-wide` (157.5°, "south-south-east"), the field of view of both (38°, that of the ramp
shot), and the aim lead and field of view of P `d-final-chase` (60 m, 38°: the hero 117 px right of the centre, "~120 px"). These shots can differ
slightly from the lost ones in framing, not in what they show. The caption-run counts of section 3 (24 / 18) belong to an engine that was
never committed and were not compared.

**Stills looked at** (`render --pick`, hero vs scout 0.00000 m, 0 page errors, 2-4 s per frame): S 100, 700, 1100, 1450, 1700, 2482, 3262; P 400,
1187, 1831, 2109, 2222, 2900. One per shot of each case, and the framing is that of section 6: the parked SF50 on the right third with the
parked single in the foreground, the business jet beside the taxi lane, the hold on the left third, both dollies on the thirds line, the lift-off,
the climb seen from below; the PC-12 right of the centre on final, on the edge camera at the touchdown beside the VASI
boxes, taxiing, and stopped in the T-hangar lane.

**Not done.** No clip or full video; the determinism runs were not repeated. The snapshots, traces and stills of this comparison stay local
(`out/restore/results/`), and the renders need a new snapshot of the then-current tree anyway (section 11). Still lost, and not needed for the
above: the digitised drawing readings and the local ident lookup under `refs/cache/local/` (the tests that read them print SKIP) and the
offline event reference of `tools/traffic/ref_window.py` (an information column of the harness, not a gate).

## 20. Fix round 6 (recheck findings R0, R4-R7): fresh snapshots, the bank-reversal gate (2026-12-22)

**Findings.** R6: video S's SF50 rolled out of its climbing turn past level (-24 → +20 → +7°) before the end card; no gate saw it. R4: video P's
PC-12 braked from 38 to 17 kt in 4 s in its roll-out. R0 / R5 / R7 (ground jolts, bank right after a lift-off) touched neither hero. The engine
causes and changes are in `docs/phase2_run.md` section 16.

**New plan gate.** `plan` counts the hero's **bank reversals** (`tools/video/render.mjs`: the drawn bank going from >= 3° one way to >= 3° the other,
>= 15° in total, within 4 s of data time) and fails above `gates.bankRev` (default 0). Both cases: 0.

**Snapshots now** (`snapshot --refresh`, the WHOLE tree: engine, renderer, shaders, models, world paint; no frozen parts any more): S tree
**464b64b9d77f**, P tree **a50060854d53**, holding `traffic.js` 585b757fa719, `motion.js` 800ec1961265, `sf50.glb` 49242e41, `pc12.glb` 87731cce. The
jobs are unchanged. The renderer may still change under OD4: **re-snapshot, re-scout and re-plan before the final render.**

**Events** (scouts): S parked at frame 0, moves at 102, 'Holding short' from 1079, taxis on at 1247, on the runway 1676, roll 1811, lift-off 2482 at
84.9 kt, flaps up from 2987, 'Crosswind' 3360, 'Departing' 3493. P touchdown 1187 at 80.8 kt, 'Taxiing on the runway' from 1953 (section 18:
earlier, at 17 kt), off the runway 2055, hold-short 2109-2151, 'Stopped' 2850. Hero not drawn: 0 frames; 0 page errors.

**Plans** : **all gates pass, no override**. S: lag <= 0.62 m and hero <= 0.13 px/frame in `c-roll-dolly`, <= 0.47 px/frame² in `e-liftoff-edge`, camera
step <= 4.93 m and |ndc| <= 0.21 in `d-climb-chase` (section 19: 4.99, 0.22); 22 caption frames held over states shorter than 0.5 s. P: `c-roll-dolly`
hero <= 0.31 px/frame² (0.21) and lag <= 1.2 m, `a-ramp-establish` clearances 69.32 / 528.06 m; judder <= 0.01 (S taxi), else 0.

**Checked on the scout traces** (every frame, local checker):

| | Case S | Case P |
|---|---|---|
| bank reversals; roll rate below 200 ft / above | 0; <= 4.8 / <= 7.8°/s (section 18: 2.4 / 15) | 0; <= 0.2 / <= 1.1°/s |
| the climbing turn's end | -22.8° at frame 3500, -9.2° at 3540, -2.2° at 3560, -1.1° from 3577 to 3610, -1.5° at 3659: one way | - |
| ground: largest drop of the shown speed over 0.3 s | 2.1 m/s² (frame 1793, the slow-down on 28L before the roll) | 2.4 m/s² (frame 1520, the reports' own braking; section 18: 3.2 at 1821) |
| ground: drawn step off the drawn speed (> 0.05 m) | none but the timeline's two cuts | 1 frame, 0.07 m (2149, starting from the hold-short) |
| wings within 60 ft of the lift-off | <= 0.4° | - |
| taxi-in after the hold-short | - | 5.9-12.4 kt, 5.9 kt in the corner after the 28R crossing (2222) |
| flaps | 0 → 15° from 1079, up from 2987 | 40° to the exit, retracting from 2055, 19.8° at 2109, < 0.05° from 2163 |

**Determinism** (`determinism`, shutter 0.5, these snapshots): S frames 3574-3579 (the end of the climbing turn): 6 / 6 PNGs identical between two
fresh browser runs and 6 / 6 after rendering earlier frames first. P frames 1828-1833 (the roll-out): 6 / 6 and 6 / 6.

**Spot stills** (`render --pick`, hero vs scout 0.00000 m, 0 page errors, 2-3 s per frame; looked at; local, not committed: they show the scene clock):
S 1450, 1560, 1620 (`lineup-chase`: the turn onto 28L past the chevrons, on the yellow line), 1790, 2482 (rotation, mains just leaving the runway), 3262 (the climbing turn, steady left bank), 3577 and 3640 (wings level, no swing to the right), 3700 (end card); P 1187 (touchdown on the
mains beside the VASI boxes), 1400, 1831 and 1900 (roll-out on the centreline), 1980 (taxiing on the runway), 2036 (turning off), 2222 (after the 28R
crossing). Seen, not changed here: at 3577 the strobes flash as three round white discs, each about as wide as the fuselage (OD4's); at 2222 the PC-12 is
a few metres left of the taxiway centreline while its inferred route joins the line (not traced).

**Not done**: no clip and no full video.

## 21. Fix round 6, iteration 2 (recheck findings K3-K5): snapshots on the final engine, the vertical gate (2026-12-22)

The engine now draws a smooth height through the altitude reports and flies the last metres of every landing with a flare (`docs/phase2_run.md` 16.9).

**New plan gate** (`tools/video/render.mjs`, `verticalFaults`): in the scout trace, in data time, the hero's vertical speed may not go through zero by >= 1,300
ft/min within 6 s, and it may not touch down sinking faster than 360 ft/min. Limit 0; `gates.vertical = { max, why }` in the job overrides it. Both cases: 0 and 0.

**Snapshots now** (`snapshot --refresh`, the whole tree): S tree **8b5af3c7f3da**, P tree **f82360d1399b**, with the engine files of 16.9, `sf50.glb` 49242e41,
`pc12.glb` 87731cce. Jobs and packs unchanged.

**Events** (scouts): the same frames as section 20 (S lift-off 2482 at 84.9 kt; P touchdown 1187 at 80.8 kt). Hero not drawn: 0 frames; 0 page errors.

**Plans**: **all gates pass, no override**. S: lag <= 0.62 m and hero <= 0.13 px/frame in `c-roll-dolly`, <= 0.47 px/frame² in `e-liftoff-edge`, camera step
<= 4.92 m and |ndc| <= 0.21 in `d-climb-chase`. P: `c-roll-dolly` hero <= 0.31 px/frame² and lag <= 1.2 m, `a-ramp-establish` clearances 69.32 / 528.06 m.
Judder <= 0.01.

**The hero's vertical motion** (scout traces): S climbs without a dip from the lift-off on (315 ft/min at 7 ft, 1,000 at 120 ft, 1,740 from ~420 ft); P descends at
most 768 ft/min on final, 420 at 13 ft, 264 at 3 ft and touches down at 190 ft/min, 5.0° nose up.

**Determinism** (shutter 0.5, these snapshots): S frames 2600-2605 (just after the lift-off) and P frames 1185-1190 (across the touchdown): 6 / 6 PNGs identical between two
fresh browser runs and 6 / 6 after rendering earlier frames first, in both cases.

**Spot stills** (`render --pick`, hero vs scout 0.00000 m, 0 page errors; looked at; local, not committed: they show the scene clock): S 1790, 2482, 2600, 2800, 3262,
3577 and the end card; P 300, 900, 1140 (flare), 1187 (touchdown on the mains), 1400, 1831, 2036, 2222. As in section 20: the strobe discs at S 3577 (OD4's) and
the PC-12 a few metres left of the taxiway centreline at P 2222 are still there.

**Not done**: no clip and no full video.

## 22. Fix round 7 (recheck finding N1): the hero steers like an aircraft, the yaw gate (2026-12-22)

In the video of case P the hero's nose swung while it crossed 28R at 8 x speed. The causes and the changes are in `docs/phase2_run.md` 17: straight crossing links in the taxi graph, a start
from rest that joins its line gradually, one gentle path for the last metres before a stop, one shallow S for a jog of the painted line.

**New plan gate** (`tools/video/render.mjs`, `yawReversals`): in the scout trace the hero's heading on the ground may not turn >= 8° one way and >= 8° back within 1 s of VIDEO time
(a cut starts anew). Limit 0; `gates.yawRev = { max, why }` in the job overrides it. On the traces of section 21: P **5**, S 0. Now: **P 0, S 0**.

**Snapshots now** (`snapshot --refresh`, the whole tree): P tree **cd68ad41de08**, S tree **16099bf6f59e**, with the engine files of 17.1, `sf50.glb` 49242e41, `pc12.glb` 87731cce. Jobs and
packs unchanged. The upgraded aircraft models (owner decision OD5) are not in them yet: the renders need new snapshots, scouts and plans once those are in.

**Plans**: **all gates pass, no override**, for both cases. Events: the same frames as section 20 (P touchdown 1187 at 80.8 kt, S lift-off 2482 at 84.9 kt). Hero not drawn: 0 frames; 0 page errors.

**P**: the turn-off from 28L is one turn (301° → 29°), it stops at the bar on the centreline, crosses 28R at 30° ± 2° on the centreline, turns into the hangar row (34°, then 62°) and stops, 58°. Clearances:
`a-ramp-establish` >= 69.54 m to other aircraft, `c-roll-dolly` hero <= 0.31 px/frame², lag <= 1.2 m.

**S does not change on camera**: positions, attitudes and cameras of all 3,840 frames equal those of section 21 exactly. Only the caption differs, in 10 frames: 'Parked' and 'Holding short' stay 6 and 4 frames
longer as the jet starts to roll.

**Determinism** (shutter 0.5, this snapshot): P frames 2176-2181 (moving over the hold bar toward 28R): 6 / 6 PNGs identical between two fresh browser runs and 6 / 6 after rendering
earlier frames first.

**Spot stills** (`render --pick`, hero vs scout 0.00000 m, 0 page errors; looked at; local, not committed: they show the scene clock): P 2036, 2044, 2052, 2060 (the turn-off), 2090, 2109 (the
hold), every fifth frame from 2140 to 2245 (the crossing), 2290, 2310, 2385, 2395, 2405, 2440 (the corners on the way in), 2530, 2600, 2650, 2690, 2705, 2720, 2740, 2800 (the ramp and the stop). The nose holds the
centreline all the way across; in the bends of the painted line after it (2290-2310, 2385) the aircraft cuts the corner by 1-2 m. The 'few metres left of the centreline' of sections 20 and 21 are gone.

**Not done**: no clip and no full video.

## 23. Fix round 7, iteration 2 (recheck findings Q7, Q8): even turns, no patches (2026-12-22)

Causes and changes: `docs/phase2_run.md` 17.6. Changed in the pipeline: `tools/video/lib.mjs` `ENGINE_FILES` now include `js/live/paving.js` and `pave_gaps.js`, which the traffic engine imports.

**Snapshot now** (`snapshot --refresh`, the whole tree): P tree **f21be41d5887** (engine files of 17.6; `sf50.glb` 49242e41, `pc12.glb` 87731cce; job and pack unchanged). The upgraded aircraft models (OD5)
are not in it: the final render needs a new snapshot, scout and plan once they are in.

**Plan P**: **all gates pass, no override**, the yaw gate included (0 reversals). Hero not drawn: 0 frames; 0 page errors. Touchdown at frame 1187 at 80.8 kt, as before.

| Hero, per frame at 8 x | Recheck | Now |
|---|---|---|
| Turn off 28L (2019-2063) | 0.5 → 3.6 → 1.3 → 4.2°, speed 8.1 → 6.7 kt | up to 2.8°, 2.3° in the middle, up to 3.5°, then down to 0; 9.3 → 7.8 kt while it turns in, then 7.8 kt |
| Corner into the hangar row (2380-2399) | in steps | up to 2.7°, one way, 9.7 kt |
| Bend after the crossing (2281-2296) | - | up to 0.6° |

It stands at the bar until frame 2152, turns by 1.2° as it moves off, and crosses 28R at 31° ± 1°.

**Q8**: the pavement of the apron around taxiway E is one surface; the outer shoulders of the runways and taxiways stay the photograph. Taking the ground from this tree also changes the look of video S's ground.

**Case S**: all positions, headings and labels of the hero from before the first frame on, and of the six other aircraft its camera sees, equal those of section 22 (hero within 2.5 mm and 0.09°, the others within half a
pixel), read from the engine at 10 Hz with section 22's cameras. Its snapshot, scout and plan were not run again.

**Determinism** (shutter 0.5): P frames 2176-2181: 6 / 6 PNGs identical between two fresh browser runs and 6 / 6 after rendering earlier frames first.

**Spot stills** (`render --pick`, 59 frames, hero vs scout 0.00000 m, 0 page errors; all looked at; local, not committed: they show the scene clock): the touchdown, every fifth frame of 2020-2060 (turn-off) and
2140-2250 (hold and crossing), 2090, 2109, 2270-2440 (13, the bends and the corner), 2531-2926 (11, the ramp and the stop). The aircraft leaves 28L in one turn onto the taxiway's line, holds that line across 28R,
and stops between the hangars; in the two bends it cuts the painted corner by 1-2 m.

**Not done**: no clip and no full video.

## 24. Fix round 7, iteration 3 (recheck findings Q4, Q5): the turn-off's corner, the last metres before the stop (2026-12-22)

Causes and changes: `docs/phase2_run.md` 17.7.

**New plan gate** (`tools/video/render.mjs`, `stopSurges`): over the last 10 m the hero drives before it stands still on the ground, its shown speed may not rise by >= 1 kt from its lowest value there, once that is
below 6 kt (a cut starts anew). Limit 0; `gates.stopSurge = { max, why }` in the job overrides it. On the trace of section 23: P **1** (+1.3 kt from 3.3), S 0. Now: **P 0, S 0** (S on its trace of section 22, whose hero does not change).

**Snapshot now** (`snapshot --refresh`, the whole tree): P tree **2ea0f02f801e** (engine files of 17.7; `sf50.glb` 49242e41, `pc12.glb` 87731cce; job and pack unchanged). The upgraded aircraft models (OD5) are not in it: the final
render needs a new snapshot, scout and plan once they are in.

**Plan P**: **all gates pass, no override**. Hero not drawn: 0 frames; 0 page errors. Up to frame 2274 every position, heading and label of the hero equals section 23's (engine at 10 Hz, limits 1 cm and 0.1°); in the bend after the crossing (2275-2335) it differs by up to 0.33 m and 1.8°,
from frame 2690 on by up to 1.03 m.

- **The last creep** (Q5): 10.2 kt in the row, 3.2 kt at frame 2690, then down to 0 at frame 2765 without the surge; what is left of it is a wobble of 0.4 kt below 1 kt in the last 0.2 m (was 3.3 → 4.6 → 0 kt). The caption changes to 'Stopped' at frame 2791, 0.9 s of video (at 2 x) after the stop; it was about 1.5 s.
- **The turn-off** (Q4): the dark wedge on the inside of the turn off 28L is gone: the whole throat of taxiway E is painted, out to the edge line.
- Of the 24 other aircraft of the pack 23 equal section 23's from before the video's first frame on; a single turboprop on the ground is up to 0.23 m and 12.8° off it while the hero is still far out on the final.

**Case S**: the hero and every other aircraft of its pack equal section 23's from before the video's first frame on, sample for sample (positions within 5 mm, headings within 0.05°, the same labels; 10 Hz). Its ground gains the same pavement (the 28L throats and
the pad at the 28L end). Its snapshot, scout and plan were not run again.

**Determinism** (shutter 0.5): P frames 2690-2695 (the start of the last creep): 6 / 6 PNGs identical between two fresh browser runs and 6 / 6 after rendering earlier frames first.

**Spot stills** (`render --pick`, 93 frames, hero vs scout 0.00000 m, 0 page errors; all looked at; 89 were made on the tree before the last label changes of 17.7, whose scout trace is
the same number for number, and the 20 of them made again are the same byte for byte; local, not committed: they show the scene clock): the final and the touchdown, the roll-out, every fifth frame of 2005-2080 (turn-off), the hold,
every fifth frame of 2140-2250 (crossing), the bends and the corner (2260-2450), the ramp taxi-in and the stop (2500-3000). The wedge is gone; the nose wheel holds the yellow line
from the turn-off to the bar and across 28R; in the two bends it cuts the painted corner by 1-2 m; the stop in the hangar row is quiet.

**Not done**: no clip and no full video.

## 25. The final renders (2026-12-22)

Tree: the engine of section 24, the aircraft models of `docs/phase3_models.md` 16.10 (SF50 `985f36f6`, PC-12 `79f52116`), the renderer that goes with them. Jobs and packs unchanged but for one new option.

**New option `ev`** (job, or `--ev=` on the command line; part of the render stamp): an exposure compensation in stops, multiplied onto the environment's exposure (`HWD.setPost({ ev })`, `js/live/app.js`; 0 in the app). A camera
would do the same. The app's exposure is one constant from full sun down to a sun 8° high, so the early-morning frames of case S (sun about 10° high) came out at a mean of 54-108 of 255, where case P, near noon, has 142-157. Tried on
eight frames at 0, 0.5, 0.8 and 1.1 stops: **case S is rendered at +0.8** (mean 83-140, 99th percentile at most 241: the sky toward the sun keeps its gradient). Case P stays at 0. [inf: chosen by eye]
The app itself is unchanged; whether its exposure should open up at low sun is a question for the look of the whole scene.

**Snapshot, scout, plan** (both cases): all gates pass, no override. Hero not drawn: 0 frames; page errors: 0. P touches down at frame 1187 at 80.8 kt, S lifts off at frame 2482 at 84.9 kt, as in section 24. 27 preview stills of each case,
spread over every shot, looked at before the long render.

### 25.1 The first full render of case P, reviewed, and what changed before both were rendered again

Two independent reviewers went through all 3,107 frames of the first render of case P (crops of the aircraft, difference images, every cut). Motion, captions and the seam of the resumed render were right; the picture was not. The render of case S was stopped halfway for the last fault in this table.

| Fault | Cause | Fix |
|---|---|---|
| **Light dots crawling over both wing roots of the PC-12** | the outer side of the gear wells' walls, 2-6 mm under the wing skin: the depth buffer lets single samples through | walls of a wheel well (material 29) are drawn from inside the well only (`js/aircraft/detailed.js` ACOBJ_FS) |
| **Bright dots sparkling along the SF50's flap and aileron gaps** in the low sun | one of the four samples of a pixel hits a lip a few millimetres wide in full sun, or the inside of a skin shaded like polished paint; the samples are averaged before the tone curve, so the whole pixel turns white, and it comes and goes from frame to frame | the inside of every painted skin is dull lining that gets a fifth of the sun [inf]; and a filter after the resolve (`js/shaders/post.js` SPECK_FS): a pixel that holds a detailed aircraft may be at most 1.3 times as bright as the second brightest of its eight neighbours. A line or an area of light keeps its brightness (compared on three frames: the wing's highlight and its glow are unchanged), lamps are sprites and are left alone. Both also hold in the app |
| One frame with four light boxes flashing at a cut | the approach-slope lights took their colour from the last frame's camera | `js/live/app.js` sets this frame's camera before the scene is built |
| The aircraft smeared for one frame at a cut | the motion blur had the camera's reference cleared, not the aircraft's | a cut clears both |
| "Taxiing on the runway 28L" | the app's label followed by the runway's name | the overlay writes "Taxiing on runway 28L" |
| End card: "the recorder saw", "this repository", a legend for a caption that never appears, both models credited; 6 s too short to read | | reworded; the "No ADS-B signal" sentence only where a caption says so; the drawn model only; 10 s |
| A black first frame, which a player shows as the thumbnail | fade from black over 12 frames | no fade: picture and captions stand from frame 0. Behind the fade the first frame had the simple placeholder instead of the detailed aircraft (the model was bound one step later): a view now takes a loaded model at once, in the app too |
| Case P, final approach: the aircraft seemed to fly beside the runway | the chase camera stood 9 m to the left | 1.5 m left, 50 m back, 5.5 m up |

Left as it is: the propeller is close to invisible from the front at taxi speed (it is drawn as the even, thin disc that turning blades leave in a frame); thin shadow edges flicker a little on the roll.
Captions have a darker shadow in case S, where they stand over a bright morning sky.

### 25.2 The second render, reviewed, and the last corrections

Case P again went to two independent reviewers (every one of the 3,227 frames measured; watched as a viewer and as a pilot). Both cleared the flight; six of the seven faults of 25.1 were gone, the wing root was better but not clean, and one line of the end card was untrue.

| Fault | Fix |
|---|---|
| The end card called the PC-12's paint "neutral". It is the pc12 project's reconstruction of a real PC-12 PRO's scheme from photographs | the card says so, and that it is not the recorded aircraft's paint (checked against the recordings: the painted aircraft is not among those of that day); the same correction in `js/aircraft/models/SOURCES.json`, `pc12_meta.json`, `docs/phase3/SOURCES.json` and `docs/phase3_models.md`. The SF50's paint is invented, and its card says that |
| "The ADS-B data gives only the type designator" | "only the type designator is used": the identity is left out on purpose |
| A broken pale line on the right wing root in the taxi shot: the rim of the wheel well, 2-6 mm under the skin | nothing of a well is drawn when seen from above its opening (`js/aircraft/detailed.js`, the aircraft's own up axis); from below the wells look as before, on both types |
| The four approach-slope lights of the parallel runway switched on at once, a second into the film | light sprites are drawn in the near range of the camera only, and that ended at 2.5 km: now 4 km, in the video and in the app (`js/live/controls.js` splitMin). Besides, the lights now fade to nothing at the edge of their beam instead of stopping at a third (`js/live/lights.js`) |

How the film is put together: the parts these fixes touch are rendered again from their own snapshot with the same trace, the same cameras and the same captions (compared, equal) and replace the frames of the same numbers: the approach (0-976), the taxi shot (1928-2529) and the end card. Where two renders overlap without a change between them, the frames are the same byte for byte.

Open, all small: the aircraft's own shadow flickers for 2.5 s before the touchdown; the landing light of another aircraft stands in the sky of the touchdown shot as a white dot; the paint of a centre-line stripe covers the lowest 3 pixels of the nose wheel; strobes are off while taxiing on or across a runway (a rule for the app's light logic, to be checked against the AIM first).

### 25.3 New captions without a new render, and the final files

Case S went to two reviewers too (3,960 frames; both cleared it). Both named the same two weak points: the yellow phase word on the bright morning sky, and the dark band across the top, which lay over the sun and turned it into a grey dot. New look, both films: the shading only behind the title, the phase line and the time-lapse badge on dark plates; the
end card says which stretch is reconstructed (take-off roll and lift-off; last approach and touchdown).

The frames were not rendered again. `tools/video/layers.mjs` draws the caption layer alone, with its transparency, once per caption state, from the overlay code of any app tree; `tools/video/relayer.py` takes the old layer off a frame (picture = (frame - colour x a) / (1 - a); under the opaque strokes of a letter from its surroundings, where the new letter
covers it) and puts the new one on. It also joins the parts of a film that come from several renders and writes straight into ffmpeg. Compared with a real render under the new overlay on five frames of case S: mean difference 0.17-0.18 of 255, at most 110 pixels over 4 levels, all at far edges that the longer near range (25.2) moves.

| Film | Length | Parts |
|---|---|---|
| Case S, take-off | 3,960 frames, 132 s | render of 25.1 with the new caption layer; new end card |
| Case P, landing | 3,227 frames, 107.6 s | approach and taxi shot of 25.2; touchdown, roll and ramp shot of 25.1; all with the new caption layer; new end card |

```bash
node tools/video/layers.mjs <job.json> --cams=<cams.json> --root=<app tree of the render> --out=<layers/old>     # and --root=. for the new layer
python3 -I -B tools/video/relayer.py --plan=<parts.json> --new=<layers/new> --mp4=<file>
```

**A later render of case S**: since `docs/phase6_page.md` section 5 the app's exposure opens by itself at a low sun, so the job's `ev` is 0 now (it was 0.8 for the film above; with both the picture would be 0.8 stops too bright).

## 26. Films of 2560 x 1440, rendered in pieces (2026-12-25)

Both jobs ask for 2560 x 1440 now (`tools/video/jobs/*.template.json`). This section says how to do it, what a trial showed, and how the final films came out (26.4).

### 26.1 The commands

```bash
node tools/video/build_jobs.mjs                                   # the jobs and packs, once; without --jobs-only: the packs also have to say which parked aircraft are in the way (OD20)
J=out/od3/video_S.json                                            # then video_P.json; every line below for each film
node tools/video/render.mjs $J snapshot && node tools/video/render.mjs $J scout && node tools/video/render.mjs $J plan
node tools/video/render.mjs $J render --pick=0,700,1500,2482,3959 # single pictures, one a shot, to look at before the long render
node tools/video/render.mjs $J determinism --frames=2476-2481     # the same frames in three sessions, byte for byte
node tools/video/render.mjs $J parts --n=1                        # the next piece of 300 pictures; again until it says "complete" (without --n: all pieces in one call)
node tools/video/render.mjs $J join                               # -> out/video/S/sf50_takeoff.mp4, out/video/P/pc12_landing.mp4
```

Every command can be given again after a stop and goes on where it was. Nothing else that takes much memory should run beside a render: all jobs of a container share its limit, and the system ends the browser first.

### 26.2 What changed

- **Size.** A plate of 1920 x 1080 holds captions and end card and is scaled to the picture (`js/video/overlay.js`), so they keep their share of it. The app itself draws at most 3.2 million pixels and stretches them; a film picture has 3.7 million, so the director sets the
  render size to the size of the picture (`js/video/director.js`, `size`). The gates of the plan still count pixels of a picture 1080 lines high.
- **The same picture in every session** (V-001). The job holds a text (`paint`) from which the generic paints are drawn; `tools/video/lib.mjs` hands it to the page before the app starts. Before the first frame the director loads every type of the registry and of the library with
  its lamp tables and waits for the whole airport (`world.settled()`). It refuses a frame in which an aircraft still wears a stand-in although its type has a model. Packs that are not type-only are refused, because the paint text is public.
- **No bad picture is kept** (V-015, S-123). Free memory is what the container still allows, not what the machine has (`freeMB`); below 1,500 MB the render stops by itself (exit code 4). After each screenshot the page is asked whether its graphics context is alive, a picture that
  shows nothing is refused, and a picture gets its name only after the next one has passed; what was not confirmed at a stop is thrown away. The rules are SFO's (`sfo3d/tools/trailer/takeoff/film.mjs`, `page.js`).
- **Pieces.** `parts` renders 300 pictures, encodes them to a master (x264 in RGB, `-crf 8`), compares each picture of the master with its PNG (at least 44 dB, else nothing is deleted) and deletes the PNGs. Each session first draws the last picture of the one before again and
  compares the two; if they differ, it stops. `join` puts all masters through **one** encode (`tools/video/relayer.py`, which takes masters as well as folders of PNGs now), so a joint has no key frame and no jump in quality of its own.
- **A calm camera car.** The car beside the runway took the height of the ground under it. The measured ground has bumps there, so in case P the picture jumped by 7 cm of camera height from one frame to the next, and the plan failed its gate (1.55 px/frame², limit 1.5). The height is
  now evened out over 90 m of its line (`js/video/camera.js` `rideHeight`): 0.31 px/frame² in case P, 0.21 in case S (0.52 before).
- **Colours.** The films are encoded by the BT.709 matrix and say so. Before, ffmpeg took BT.601 without a word, while players read a picture of this height as BT.709.
- **The opening of case S.** With the parked aircraft of the photograph (OD20) a parked Phenom 300 stands 18 m from the SF50 at 123°, close to the line from the old camera (135°, 72 m): it stood right in front of the SF50 and looked like the subject. The camera stands at
  190°, 38 m away and 6.2 m up now. No parked aircraft lies between, and of the Phenom only the tip of a wing shows at the right edge of the first pictures.
- **The jet from its lit side** (case S; OD21, V-068). The camera looks away from the sun in every shot now. Before, it looked against the light for most of the taxi, the line-up and the lift-off, and the jet was a dark shape. The angles between the view and the sun do not belong on this
  page: with the places of the cameras they would tell when the flight took place (D1). The lift-off is filmed from a car that runs behind the jet and to its left at the runway's edge; in the taxi, the line-up and the climb the camera keeps its compass side while the jet turns
  (`hdgSmooth` 9999 holds the heading of the shot's first picture, from which `back` and `side` count: work both out again after a change of the engine or of a shot's start). In every second picture the lines from the camera to 28 points of the jet were followed with the drawn poses:
  no building, mast, sign, parked or other aircraft lies on them, and no caption covers the jet.
- **The touchdown without boxes in front** (case P; R-098). The camera stood 70 m past the touchdown point and 28 m behind the second pair of VASI boxes of 28L: at the start of the shot a box was larger than the aircraft, and from that flat angle the thin shadow of the wings flickered
  before the wheels touched. It stands 15 m before the touchdown point now (`dalong` -15). The aircraft passes side-on and in full sun, the boxes are small and far off, and the left end of the shadow jumps by 3.8 px from one picture to the next (mean of 20 pictures of 2560 x 1440) instead of 38. The price:
  in the last second before the cut the aircraft is small. The background pans by at most 34.8 px a frame (limit 50).
- **Shadows** (both cases; R-098). The finest shadow map ended at 0.6 of the camera's distance, at least 60 m away, so its border lay in front of the aircraft and crossed the shadow of a hall right beside it, blurred on one side and sharp on the other. It ends 12 m behind 1.15 times the
  distance now (`js/video/director.js` `camOf`; the least is still 60 m): in the ramp shot at 103 m with the aircraft 79 m away. The border itself is still there, farther off and smaller: in the ramp shot it crosses the shadow of the second hall (C9 of `docs/KNOWN_FLAWS.md`).
- **End cards** (V-016, V-018). They name the sources of the measured airport (`CREDITS` of `js/world/about_airport.js`), say that the time at which gear and flaps move and the way the gear folds are assumed, and what the other aircraft are.

### 26.3 The trial (2026-12-25 and 26)

On the tree of 26 December both cases pass all gates of the plan without an override, once the camera car of 26.2 was calmed. Twelve pictures of case S and ten of case P at 2560 x 1440, start to end card, looked at.

| Question | Result |
|---|---|
| The same moments in two sessions | 22 of 22 pictures the same byte for byte, the airport of phase 4 included; once more with the parked aircraft of the photograph (OD20) in the scene: 11 of 11 |
| A parked light aircraft of the library close to the camera, the first, third and 31st picture of a part, two sessions | before: green in one session, red in the other; now: 3 of 3 pictures the same byte for byte |
| A piece-wise render with faults built in (19 pictures, 3 pieces, 9 sessions) | a lost context, a lost context the page does not notice and four stops for memory, one of them real: every bad picture refused, each session's first picture the same as the last one's of the session before, the film whole |
| Loss by the pieces | masters 50.2 dB or better; the joined film agrees with the pictures as well as a straight encode does (39.3 to 39.7 dB both); at a joint the picture changes by 0.59 of 255 where it changes by 0.41 to 0.54 between its neighbours |
| Memory of a session | 2.5 GB (browser and tool) |

**Time.** On 4 processors without a graphics card, with the tool at the lowest priority:

| | Median s a picture, S / P | Case S (3,660 pictures and the card) | Case P (2,927 and the card) |
|---|---|---|---|
| other jobs on the machine, load 4 (with the parked aircraft of the photograph too: 7.3 / 7.6) | 7.0 / 7.6 | 7.1 h | 6.2 h |
| load 6 | 7.6 / 8.4 | 7.7 h | 6.8 h |
| load 9 | 9.1 / 14.2 | 9.3 h | 11.5 h |
| nothing else runs, reckoned from 8.5 s of processor time a picture, not measured [inf] | 4 to 6 | 4 to 6 h | 3.5 to 5 h |

Each piece costs about 5 minutes more (start, skipping ahead, master, comparison): 14 pieces for case S, 11 for case P. The join runs at about 2.4 pictures a second: half an hour a film. A picture takes 4.4 MB (S) or 4.7 MB (P), so a piece needs 1.4 GB beside the masters, which take some 2 GB a film [inf: reckoned from
short pieces].

### 26.4 The final films (2026-12-26)

Both were rendered once from the final state, frozen on that morning, and sent to the owner. They are not in the repository.

| | Case S, SF50 take-off | Case P, PC-12 landing |
|---|---|---|
| Pictures, length | 3,960, 132.0 s | 3,227, 107.6 s |
| File | 166 MB, H.264, 2560 x 1440, 30 a second, BT.709, index at the front | 173 MB, the same |
| Pieces | 14 | 11 |
| Seconds a picture, both films at once on 4 processors | 7 to 9; 3.3 once it was alone | 6.5 to 8 |

- **How.** Both side by side, piece by piece (`parts --n=1` in a loop, then `join`). Side by side a picture takes about as long as alone with other work on the machine, so both were done in about eight and a half hours of rendering. The machine of a session is switched off when no command of the session runs, and a command
  in the background is ended after two hours: start the loop as such a command and start it again when it ends. No finished picture was lost in six stops.
- **Watched** from start to end, picture by picture, by one viewer for each film who had no part in it: nothing is broken in either. Every picture decodes, none is black, missing or doubled; the joints cannot be seen; no caption lies over the aircraft. The jet of case S is seen from its lit side in every shot (OD21).
- **In them by the owner's word** (OD22): the soft fringe of the motion blur. The repair is in `js/shaders/post.js` for films to come.
- **Left for later:** KNOWN_FLAWS F13 to F18, D25 to D28. For F17: the taxi camera of case S at `back` 2.8, `side` -41.9, `up` 13 keeps the parked jet 16 m away and smaller; the cut to `hold-wide` is then only 7.5 degrees apart, so that shot would have to move too.
