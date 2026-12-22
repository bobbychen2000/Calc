# Lane: takeoff (worktree /home/user/wt/takeoff, branch wf/takeoff-v2)

Owns: `tools/trailer/takeoff/**`, `js/anim/pushtug.js` (or where the push-back tug lives), film-only hooks that are off unless a URL parameter turns them on.
Specification: `../recovered/takeoff_01..11`. 01 = measured limits, 05 = the judged shot list, 06 + 09 = tooling, 10 + 11 = open defects.

The film: United UAL857 (Boeing 777-300ER N2639U, hex a28dc8), 8 Nov 2026, gate G13, push-back, taxi, take-off from runway 28R, climb-out. Real recorded ADS-B.
F0 = 2026-11-08T20:45:58.662Z. About 2:45, 2560x1440, 24 fps, music only (final decision: no ATC audio, no voice).
Owner's words: "fancy angle switches and fancy zoom in/out with details and higher resolution and much better rendering"; "I also don't see landing gear pull up during take off video".

1. Replay pack: rebuild the 8 Nov 20:38-21:26Z window from `refs/cache/rec_pack/adsblol_20261108_20|21.jsonl.xz`. Give `tools/build3/replay_pack.py` a fixed
   `--from/--until` mode that takes METARs from an archive (e.g. Iowa State ASOS archive or aviationweather.gov) and routes from a stored file. Commit the pack (a few MB) with its provenance.
2. `film.mjs`: deterministic renderer. Virtual clock stepped from the pack start; same frame number gives the same pose in any session; chunks of at most 200 frames per
   browser session; resumable by chunk; per-frame log (pose, gear, speed, camera). Motion blur by accumulation: n per frame from the measured screen motion including zoom at the frame corners,
   at most 6 px between copies; camera sub-steps are continuous (not limited by the 1 ms clock). It must render any shot list, because the arrival film (UAL900) will use the same tool.
3. `shotlist.json` (committed): re-create the judged list with every fix of reviews 10 and 11. In particular: gear retraction clearly visible as its own shot; lift-off shot with the main
   wheels either visibly spinning (URL-gated wheel spin from ground speed) or not the subject; fast crash zooms with enough blur copies; ground at most about 30 % of low infield frames;
   varied angles during the roll; no sign or logo cropped at a cut; cut points on the music's phrases; the last cards long enough to read; honest labels for time-lapse, slow motion, lighting override
   and drawn (approximate) speeds.
4. `check_cameras`: every platform type known or the gate fails; no camera inside ground, water, buildings or aircraft; line of sight; runway safety area rules for ground cameras.
5. Post-render check: recompute roll start, rotation, lift-off, gear-up from the per-frame logs; fail if a label or cut is off by more than one frame.
6. `music.py` build with an arc for the roll and lift-off; cards (title, facts, sources: OSM ODbL, adsb.lol ODbL, FAA, USDA NAIP, USGS, NLCD, AERONET as used); assembler to MP4 (H.264, yuv420p, +faststart) and
   chapters under 30 MB each for mobile.
7. `estimate`: render hours and disk from measured per-frame costs on this machine, as a range.
8. Prove it with an animatic (640x360, 6-8 fps) of the whole film and 1440p stills of the 8 hardest moments, on the current scene. The final render waits for the merged v6 scene.

Both films count (owner, 21 Dec 2026): after the take-off film the UAL900 (787-9) arrival film is re-rendered on the same scene with this tool. Keep film.mjs, the camera gate,
the post-render check, cards, music and assembly free of UAL857-specific assumptions (flight, pack, events and texts come from the shot list file).
The arrival uses the SAME replay pack (UAL900, hex a9825a, N71112, touchdown about T 980 s after F0, pull-in at G7 about T 1740; old shot list in tools/trailer/track/make_shots3.py).
Known flaw to fix for it: the registration painted on the 787 livery is N61115, not N71112. Check the 777's painted registration (N2639U) for the same mistake.

## Update 22 Dec 2026, 04:10Z
- The new terrain (T1 + T2), the sky / light work and the film tools up to e43807e3 are merged on `claude/sfo-live-3d-handoff-er667m` (27840674 and later). Merge that branch into
  `wf/takeoff-v2` (`git merge origin/claude/sfo-live-3d-handoff-er667m`) before you frame shots, make hard stills or estimate the render time: hills, city, exposure and cost all changed.
  Landside (AirTrain end, hangars, United base, parking garages) and clouds (`wf/clouds-v2`, high thin cloud and a few low scraps) follow; do not wait for them.
- Weather is observed and constant over both films: FEW008 BKN200, 10SM, wind 030-060 at 3-5 kt (5-minute observations 20:30-22:05Z). Keep it; do not switch to a clear sky. Today's hard-edged
  clouds are being replaced.
- Building units load one by one (20-70 s of compilation each here): a frame counts only when every unit in view has its detailed model, never the plain box.

## Update 22 Dec 2026, 10:00Z (read this before the shot list)
- Landside (hangars, United base, AirTrain end, garages) and the corrected ground under it are merged on `claude/sfo-live-3d-handoff-er667m` (758159e1 and later). Merge that
  branch before you frame shots. The new clouds (thin cirrus, a few scraps far away) follow soon and change only the sky and the depth of the shadows (deeper).
- The film will be rendered on several cloud machines at once (a pilot gave bit-identical pictures on a second machine). Measured there at 2560x1440: 8.6 s per copy
  (sub-frame) over the field, about 6 minutes of start and lead-in per session, some 100 to 170 copies per session (memory limit of the container: 13.7 GB, MEM_FLOOR_MB=3200).
- So the number of COPIES is the budget, not the number of frames: keep the whole film at or below about 10,000 copies (`film.mjs plan` prints it) for about 3,960 frames.
  Ways that do not hurt: up to 8 to 10 px between copies where the background streaks and nothing in it is read (6 px stays for the aircraft and for slow pans),
  a shorter shutter (0.35 to 0.4) in fast pans, tyres and fans only where they are large in the picture. Do not drop the crash zooms, the detail shots or the gear shot for it.
- Animatic and stills run on this machine under the lock as before. Commit the shot list as soon as it passes the camera gate and send the first good 1440p stills early:
  the owner asked for pictures as they are ready (put them in `/tmp/claude-0/s/335132543821/scratchpad/wf/takeoff/stills/`).
- FOUND in the pilot's `roll` frames and in `detA/roll` (22 Dec): the push-back tug stood at the nose at 156 kt. Cause: after the drive-off `tr._tug` was deleted and `?pushtugfrom`
  coupled a new one. Fixed on the session branch (`js/anim/pushtug.js`, test `node tools/trailer/takeoff/test/tug.mjs`); it reaches you with the merge. Lesson for every still and
  animatic frame: look at the whole picture for things that cannot be (tug, stairs, bridges, vehicles on the runway, other aircraft through each other), not only at the hero.
- 22 Dec, 10:55Z: the clouds are merged too (7902b0b2 on `claude/sfo-live-3d-handoff-er667m`), with the white balance and the exposure target following the light that is drawn. The scene is now
  complete: merge that branch into yours first (it merges clean), then probe and meter anew; stills and exposures from before that commit do not count. The day now has thin high cloud,
  deep shadows and a warm-neutral white; the Sun stands at about 32 deg in the south (azimuth about 200). Large dense cirrus patches can look like an even white: prefer framings with streaks or blue in them.
- `tools/trailer/takeoff/farm.mjs` (on the session branch) spreads the final render over several machines. You do not run it: finish shot list, cards, music, animatic and exposures (`ev.json`), and say in
  your report which commit, shot list and `--budget` the final render has to use.
- 22 Dec, 11:55Z: the merged scene was looked at from tower, 28R, climb 500 / 1500 ft and the Bay in the film's weather: hills, sky, city and light are good. In a plain page load the detailed landside
  units (Superbay hangar, United base, garages) come last, about 18 minutes in, and stand as blank boxes until then: after your merge, prove on one still that `F.detail` brings them in
  (`superbay` seen from the 28R threshold: doors and glazing, not a white box).
