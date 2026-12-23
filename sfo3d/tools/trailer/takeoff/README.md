# Film renderer (tools/trailer/takeoff)

Renders a film of the live app from recorded traffic, frame by frame, so that the same shot list always gives the same
pictures: in one session, in many, after a crash, on another day. Nothing in here knows a flight number: flight, traffic
pack, events, labels and cameras come from the shot-list file (the take-off film and the arrival film use the same tools).

| file | what it does |
|---|---|
| `fetch_inputs.py`, `fetch_globe_history.py`, `fetch_types.py`, `make_parked.py`, `parked_engine.mjs` | inputs of the traffic pack (sources and licences: `docs/ATTRIBUTION.md`); the pack itself: `tools/build3/replay_pack.py --from --until` |
| `pack/` | the committed pack (20:38-21:26Z, 8 Nov 2026), the aircraft already parked when it begins, METAR, routes, provenance |
| `film.mjs` | `probe`, `site`, `meter`, `plan`, `run`, `still` |
| `page.js`, `browser.mjs` | the app on a virtual clock (why it is deterministic is explained at the top of `page.js`) |
| `cam.mjs` | shot list -> camera, film time, motion blur; pure functions |
| `events.mjs` | definitions of roll start, rotation, lift-off, gear up, touchdown ... |
| `check_cameras.mjs`, `hull.mjs` | the camera gate |
| `verify.mjs` | the check after the render, from the rendered frames' logs |
| `farm_queue.sh K` | one render machine of several: works off a list of jobs (`run`, `stills`) on the branch `wf/film-queue` and waits for more; `pause` or `stop` as the last line ends the running job. Format in the head of the file |
| `estimate.mjs` | hours and disk from measured costs, shot by shot: from the shot's own chunks at that size, scaled from its animatic, or from the other shots (it says which) |
| `make_ual857.mjs` -> `shotlist.json` | the take-off film: 33 shots in 144 s, 26 s of closing notes, every cut on the beat of the score; the generator holds the reasons for the cameras. Change the generator, not the JSON |
| `previs/previs.py` (`cams.mjs`, `raster.c`) | a shot list in seconds instead of hours: the film's own cameras and poses, the aircraft meshes with their liveries, aerial photograph, grey buildings. For framing and rhythm only: no light, no bridges, no tug |
| `music.py` | the score, synthesised (nothing sampled, no third-party sound), from `music` in the shot list: tempo, cue times, hits, loudness |
| `assemble.py`, `strip.mjs` | rendered chunks + titles, labels, data strip, closing notes + score -> MP4 (H.264, yuv420p, BT.709, +faststart), chapters below a given size, contact sheets. All texts come from the shot list; `"speed": "reports"` in it makes the counter show the reported ground speed (smoothed over a second, never above the drawn one) |
| `seams.py`, `small.sh` | after the render: jumps at the borders between pieces of different machines; a version of the finished film below a given size (two-pass H.264, picture size kept) for playing in a chat |
| `compare.mjs` | two renders of the same frames: poses and pixels |
| `test/` | `determinism.json` (three legal test shots), `arrival.json` (the other film's aircraft: the tools must not assume the take-off), `adversarial.json` (22 cameras that must fail), `looks.json` (close looks at tug, wheels, fans, registration, gear), `selftest.mjs [probe dir]` |

## Finding camera positions

```bash
node tools/trailer/takeoff/check_cameras.mjs --shots $S --out $O --scan tripod --at 1838 [--within 60-900] [--step 40] [--hex a9825a]
```
prints every grid position where such a camera breaks no rule at that moment (runway and taxiway areas, buildings, aircraft, water, jet wake, line of
sight to the aircraft), nearest first, with the distance and the aspect (0 = ahead of the nose, 90 = off the right side, -90 = left).

## Order of work

```bash
S=tools/trailer/takeoff/test/determinism.json; O=refs/cache/film/test
node tools/trailer/takeoff/film.mjs probe --shots $S --out $O      # ~4 min: whole pack simulated once -> poses, events, site
node tools/trailer/takeoff/check_cameras.mjs --shots $S --out $O   # must pass before anything is rendered
node tools/trailer/takeoff/film.mjs meter --shots $S --out $O      # automatic exposure per shot (or ev_group) -> ev.json
                                                                   # (every reading is kept in ev_readings.json: start it again and it goes on; below METER_FLOOR_MB of free memory, 4500, it changes to a new browser by itself)
node tools/trailer/takeoff/film.mjs plan  --shots $S --out $O      # frames, sub-frames, sessions
node tools/trailer/takeoff/film.mjs still --shots $S --out $O --at roll:12,chase:0 [--size 2560x1440]
node tools/trailer/takeoff/film.mjs run   --shots $S --out $O [--only roll] [--size 640x360 --fps 8] [--sessions 3]
node tools/trailer/takeoff/verify.mjs     --shots $S --out $O      # must pass before anything is assembled
node tools/trailer/takeoff/estimate.mjs   --shots $S --out $O
python3 tools/trailer/takeoff/music.py    --shots $S --out film.wav                                          # numpy; ~1 min
python3 tools/trailer/takeoff/assemble.py --shots $S --out $O --audio film.wav --mp4 film.mp4 --chapters chapters   # numpy, Pillow, ffmpeg, Inter (INTER_DIR)
```

Before that, to find the cut: `python3 tools/trailer/takeoff/previs/previs.py --shots $S --out $O --sheet x.jpg --n 4` (needs the probe only). After an animatic:
`assemble.py ... --size 640x360 --fps 8 --sheet x.jpg --every 0.5`. `assemble.py` stops at a frame that was not rendered; `--allow-missing` holds the last picture under a red bar.

`run` and `still` take the shared render lock themselves, one browser session at a time (`RENDER_LOCK=none` for a machine
of one's own), and release it between sessions. `run` renders what is missing: start it again after a crash, a stop or a
change of one shot. A chunk is `chunks/<size>_<fps>/<shot>_<first>_<last>.{mp4,jsonl,json}` (H.264 4:4:4, crf 10; one log line per frame:
film time, sub-frames, pose, gear, speed, camera, exposure, cost, picture hash). A chunk made with other settings (camera,
exposure, size, pack, parameters) or with another version of the app is not reused. Stops by itself below 8 GB of free disk or 1500 MB of free memory;
a session starts only when `MEM_NEED_MB` (9000) are free, else it gives the lock back and tries again, and goes on to another shot only with `MEM_SHOT_MB` (6000) free (the buildings of the last shot stay loaded). A session renders at most `--budget` (170) pictures and 200 frames.
Another size or frame rate (an animatic) goes to its own directory and never mixes with the film.

`run` moves chunks of a shot that were made with other settings to `stale/`; nothing is deleted.

A probe holds only the aircraft its shot list names (`hex`, `track`, and those a shot, eye or aim refers to) and replaces the one in `--out`: use one `--out` per film.
The probe has to be repeated when the pack, `parked`, `delay`, `track` or the app change, not when shots change. Probe, exposures and chunks carry a hash of the
app they were made with (`js`, `data`, `vendor/three/three.module.js`, `live3.html`; chunks also of `page.js` and the patched three.js): after a merge `run`, `still`, the gate and `verify` refuse
the old ones. `--any-scene` accepts them, for a change that cannot be seen in the film. Whatever the hashes say, the render stops if a drawn pose differs from
the probe's by more than 1 mm.

## What a frame waits for

A picture counts only when everything in it is there. `page.js F.detail` takes the cameras of the whole shot before its first frame: every building group and landside
unit that is in the picture at any time gets its detailed file, at any distance, and is never drawn as its far box; a file that does not load after three tries stops
the render. The level of detail (LOD0 or LOD1) is one per part and shot, chosen by the smallest distance during the shot, and a distance through a long lens
counts as the one at which the app's 50-degree lens shows the thing as large: nothing switches while the camera moves, and a resumed chunk has the levels of an
uninterrupted one. The ranges of aircraft models, liveries, registrations, their shadows, houses and trees are stretched by the longest lens of the shot.
Aircraft that are small in the picture are drawn with their vertices merged on a grid of at most 0.4 px (`thin` in `page.js`; the choice depends on pose and
camera only): a wide picture of the airport holds seventy of them. Before every output frame the frame is put together once without the graphics processor, at
its last sub-frame; aircraft that need a model or a livery hold it up until they have it. An object
without a finished shader program, a file still loading after five minutes, or a building gone at the end of a chunk is an error, not a log line.

## Shot list (`sfo-film/1`)

```jsonc
{ "schema": "sfo-film/1", "pack": "pack/...json.gz", "parked": "pack/parked_...json", "F0": "2026-11-08T20:45:58.662Z",   // F0 = film clock zero; T = seconds after it
  "hex": "a28dc8", "track": ["a9825a"],                      // hero; further aircraft whose exact poses are needed
  "fps": 24, "size": [2560, 1440], "quality": "high", "params": { "wheelspin": "1", "pushtug": "1", "pushtugfrom": "a28dc8:1794170280" },
  "delay": 12, "light": null, "ev": null, "blur": { "px": 6, "shutter": 0.5, "max": 40, "min": 1 },      // defaults for every shot
  "shots": [ {
    "id": "roll", "dur": 4 /* s; or "frames" */, "platform": "tripod",
    "time": { "T0": 1838, "speed": 1 },                      // or "speed": [[0,1],[2,0.5]] (film s, rate; linear between), or "keys": [[film s, T], ...]
    "eye": { "in": "rwy:28R", "at": [2100, 2.4, 130] },      // or "keys": [[s, [x,y,z], {"ease": "smooth", "in": ..., "hex": ...}], ...]
    "aim": { "in": "ac", "at": [-32, 5, 0] },
    "fov": 38,                                                // vertical degrees; or {"keys": [[0,30],[2,8,{"ease":"expo"}]]}; or {"frame_m": 70, "min": 1.2, "max": 60}: metres of frame height at the aim point
    "place": [0.1, -0.2],                                     // aim point off the middle, in half frames (keys allowed)
    "shake": { "deg": 0.03, "hz": 1.1, "seed": 3 },
    "light": "2026-11-08T23:30:00Z", "ev": 13.2, "ev_group": "roll", "blur": {...},
    "subject": "a28dc8", "no_subject": false, "waive": { "rsa": "reason" },
    "marks": [ { "s": 2.4, "event": "liftoff", "what": "downbeat" } ] } ],
  "labels": [ { "shot": "roll", "s": 1.5, "dur": 3, "text": "160 KT", "value": { "kt": 160 }, "event": "rotate" } ],   // checked by verify.mjs
                                                              // drawn by assemble.py: "kind" title | caption | badge | data | note, "at" and "to" in seconds of the film (its header)
  "music": { "bpm": 120, "seed": 7, "lufs": -15, "cues": { "start": 0, "pulse": 16, "drop": 64, "peak": 104, "end": 170 }, "hits": [ { "at": 8, "g": 0.5 } ] },   // music.py
  "finish": { "notes": 21, "chapters": [["Gate and taxi", 0], ["Take-off", 56]] } }
```

Frames for `eye` and `aim`: `world` [x east, y up, z south] · `ground` [x, metres above the airfield, z] · `rwy:28R` [along from the
threshold, height, right of the centreline] · `ac` aircraft axes with its attitude: [from the nose tip, aft negative; above the
main-gear ground plane; right] · `acyaw` the same, level, heading and position smoothed over `smooth` s (default 1; for chase cameras) ·
`acpos` world axes around the aircraft's middle · `polar` [bearing deg, height, distance] around it. Eases: `linear smooth smoother in out
expo hold spline` (`spline` = a smooth curve through all keys).
777-300ER landmarks in `ac`: intakes (-26.6, 2.8, ±9.9), main trucks (-37, 0.65, ±5.6), nose wheels (-6.3, 0.5, 0), wing tips (-45, 6.6, ±32), fin tip (-72, 18, 0).

Motion blur: sub-frames are averaged in linear light, spread evenly over the shutter. Their number comes from the largest measured motion of the
frame's corners, edges, ground and of the aircraft's extremities during the shutter (pan, zoom, parallax and roll included), so that two copies are never
more than `blur.px` apart; `plan` prints the count and flags a shot that runs into `max`. Camera and aircraft are evaluated at the
exact sub-frame time (no millisecond clock).

Exposure is fixed per shot or `ev_group` (cuts between shots of one group do not jump). `light` fixes the sun and sky of a shot to one
instant (time-lapse shots without flicker). Without it sun, sky and weather are those of the shot's first second, in a shot that covers more than a minute those
of each of its minutes, and so are the clouds in the light from the sky: the app takes them anew every thirty draws and with the clouds of the draw before, and the
ground of a still was up to 7 % brighter or darker depending on what the session had drawn before it. Strobes and beacons
are averaged over the time since the sub-frame before.

Reading a picture back does not hold up the page: it goes on with the next sub-frame while the picture is on its way, so a frame is written one turn after it was
drawn. `ms` in the log: `wall` (the frame's share of the clock), per sub-frame `prepare` (dry run), `draw`, `read` (waiting for the picture before), and triangles
and draw calls of the last one.

Turning parts: with `wheelspin` / `fanspin` a frame in which a tyre or a fan disc is large gets more copies (tyres up to 12, fans up to `blur.fan`, 9), whatever the camera does.
`blur.fan_px` (50) is the radius of a fan disc in 1440-line pixels above which that happens. Copies are the cost of a film: `slow`, `fast` and `streak` in `make_ual857.mjs` are the settings it was planned with.

The first frames after a cut or a resumed chunk: 12 renders (`PREROLL`) of the frames before it, not written, fill the temporal anti-aliasing; they are
averaged evenly (1, 1/2, 1/3 ... 1/20; `browser.mjs filmThree`), so a seam between two chunks has the same picture as an uninterrupted render to within
the numbers in "Determinism".

## Determinism

Measured on 22 Dec 2026 on the merged scene with `test/determinism.json` (24 frames each of `push`, 2 sub-frames, and of `roll`, 3 to 4 sub-frames and turning wheels;
960x540, camera and aircraft moving) and `compare.mjs`; one uninterrupted session against the others:

| | poses and camera | pictures |
|---|---|---|
| `push` 0-11 in a second session | equal to the last bit | equal to the last bit (hashes of the uncompressed frames) |
| `push` 12-23 in a third session, begun at frame 12 | equal to the last bit | 48.9 dB PSNR at the first frame after the seam, along edges only (0.06 % of the pixels by more than 25 of 255, 0.02 % three frames later, 0.0004 % at the end); 50 dB and more from the third frame on, as two encodings of equal pictures have |
| `roll` 12-23 in the same session, after `push` | equal to the last bit | 49.2 dB and 0.02 % at the seam, 0.0008 % and less from the third frame on |
| one still (`far_lens` of `test/looks.json`, 1280x720) alone, and after a shot three minutes earlier in the same session | - | 80.6 dB; 0.012 % of the pixels differ at all |

These clips were rendered before the push-back tug was made to leave for good (`js/anim/pushtug.js`, the same day): in `roll` they show it at the nose gear. The renderer
is the same, and the probe repeated with the change gave the same 615,641 pose values.

So a chunk rendered again is the same chunk, and a seam cannot be seen. What makes it so: one simulation grid from the start of the pack (100 ms), frame counters
and jitter taken from the film's frame number, exposure fixed, files loaded before the picture that needs them, one level of detail per shot. The lead-in of
every chunk logs a digest of the state of all aircraft and bridges; equal frames in two sessions must show equal digests.

`browser.mjs` serves a patched copy of the vendored three.js to the film page only (`filmThree`; the file in the repository is not touched, and the patch stops with an
error if three.js changes): even averaging after a cut, a sharper history filter, motion vectors in half floats, motion vectors of meshes with several materials,
and one shader program for equal materials (memory of the graphics process at a gate 3.3 GB instead of 6.8 GB before the first picture, 4.3 instead of 11 GB while rendering).
Two leaks ended the sessions of wide shots until 23 Dec: thinned aircraft were stored by the model's name, so variants of one model (737-700, -800, MAX) replaced each other in every draw, 40 MB a draw; and the browser keeps every uploaded picture until the worker that sent it ends, 14 MB a sub-frame at 1440p. Now a session of the widest shot stays at 11.9 GB at 2560x1440.

Events (`events.mjs`; T in `probe.json`): `push roll rotate liftoff gear_move gear_up gear_out gear_down touchdown park`. A `marks` or `labels` entry names one; `verify.mjs`
finds it again in the rendered frames.

## Known flaw of a model

The fan blades of the 787-9 do not fill the inlet: the blue inside of the cowl shows between them, with and without `fanspin` (same camera, both looked at). Keep the camera
out of its inlets, or have the model mended first. The fan of the 777-300ER is one closed part.

## Cost

Measured on 22 Dec 2026 on the merged scene at 2560x1440 (4 cores, software rendering, other lanes' programs running at times), per render, that is per sub-frame:
`push` 5.4-5.9 s, `chase` over the city 7.3-7.8 s, `roll` through a long lens across the airport 8.0-8.7 s. At 960x540: 2.4-2.9 s and 3.5-4.7 s. A frame has as many renders as
its motion blur needs (`plan` prints them: here 2, 7 and 6-8). In `chase` the ground takes about half of a render, the city a quarter, shadows a seventh.
A session needs 90 s to start, 60-110 s for the simulation up to a late shot, and per chunk 40-80 s of loading and 13 renders; its programs hold 9-11 GB. `estimate` adds
all this up for a shot list; render an animatic first and it takes every shot's own cost.

A session starts only with `MEM_NEED_MB` (9000) free, takes another shot only with `MEM_SHOT_MB` (6000) free (else exit code 4 and a new session) and stops at `MEM_FLOOR_MB` (1500).

## Camera gate

Platforms: `tripod remote dolly vehicle mast roof tower drone helicopter camera_plane onboard satellite`, each with height, speed, acceleration and
clearance limits (`PLATFORMS` in `check_cameras.mjs`). Any other name fails. Rules: ground, water, buildings (heights rasterised from the
meshes the renderer draws), aircraft (the hero and tracked aircraft on their own meshes), jet bridges, service vehicles, line of sight, runway safety and object free
areas, taxiway areas, pavement, jet wake, tower cab, and parts that do not turn (wheel hubs above 40 px at 30 kt unless
`wheelspin`, fan faces above 48 px). A rule can be waived for a shot, with a reason; the film's notes must then say so.

## Off by default in the app

`?wheelspin=1`, `?fanspin=1` (`js/anim/wheelspin.js`; wheels of the 737 and 777 models, fans of the 777, 787 and A350 models), `?pushtug=1[&pushtugfrom=hex:epoch]` (`js/anim/pushtug.js`). Without the parameters neither module is
loaded. `?pathfit=hex[,hex:from-to[@x/z/hdg]]` (needs `pushtug=1`; display time, epoch s) draws the push-back of `hex`, and its taxi within each window, along the recorded
heading and position instead of the engine's pursuit steering, whose swings of the nose (+-8 deg every ~11 s in the UAL857 push-back, 18 deg in the line-up) show as a
wagging tail in a time-lapse; `@x/z/hdg` is where the taxi ends (antenna, m; true heading, deg). Compare drawn and recorded headings for every time-lapse shot of a turn. Like
every parameter it changes the simulation: probe again. Test: `test/tug.mjs`. `window.SFO_FILM` (set by `page.js` only) replaces the app's simulated time for light flashes and water.
