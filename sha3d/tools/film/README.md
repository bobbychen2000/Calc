# Film recorder

Turns a shot list (JSON) into video, frame by frame, with the app's own simulator and renderer. The same frame of the same list always gives the same picture, on any
machine speed. The app itself never loads any of this: `js/film/**` comes into the page through the recorder only.

| File | What |
|---|---|
| `cam.mjs` | shot list -> simulated time and camera at any film instant (pure; the page and the checker run the same code) |
| `hero.mjs` | the day, the hero aircraft, its events and pose in node, from the stored day of the simulator, with rotation and push-back as they are drawn (`js/aircraft/ride.js`) |
| `gen.mjs` | writes the film's list `shots.json` from a short form, with everything that hangs on the simulator's pose worked out anew: change a shot there (`--check`: is the stored list what comes out?) |
| `check.mjs` | checks a list without drawing it (seconds): run it first |
| `sight.mjs` | what a shot sees, in node, a second a picture: the hero as posed, buildings, generic houses and trees, other aircraft, the sun's disc; `--sun`: where the sun stands through a shot and what hides it |
| `grade.mjs` | the colours of the film stage in numbers (the arithmetic of `FILM_FS`), to try values and for the tests |
| `test_sun.mjs`, `sun_ref.json` | sun and moon at Hongqiao against JPL Horizons (stored, no network) |
| `record.mjs` | one browser: stills, or video pieces + one JSON line per frame |
| `render.mjs` | a whole list: one browser after the other, goes on where it stopped, joins the pieces of every shot |
| `freeze.sh` | a copy of the app for a long render |
| `sample.json` | four very different shots to try things with |
| `test_film.mjs` | tests without a browser (curves, points, clock, hero, checker, shaders of the film stage, colours, the stored list against the generator, the sun in b07, c07, c12, c13, d04, d05): `node tools/film/test_film.mjs` |
| `../../js/film/shim.js`, `film.js`, `post.js` | in the page: the clocks, the player, motion blur / lens blur / glare / grade |

`music.py`, `cards.mjs`, `assemble.py` (music, titles, the finished film) are described in their own headers.

## Use

```bash
cd sha3d; export SOFTGL=1                                   # Mesa in software (this machine has no graphics chip)
node tools/film/check.mjs film.json                          # faults and warnings, one line per shot; exit code 1 on a fault
node tools/film/record.mjs film.json --out out/film/x --stills s07_wheels@1.2,s09 --size 1280x720     # single pictures (@* = start, middle, end)
node tools/film/render.mjs film.json --out out/film/draft --draft --rough out/film/draft.mp4           # rough cut: 640x360, 8 frames a second, no extras
node tools/film/render.mjs film.json --out out/film/final --size 1920x1080 --n 4 --queue "/path/gl.sh"  # the film; the same command goes on after a stop
```

A render takes hours. While other people work on the app, freeze it first, or the shots will not match each other:

```bash
tools/film/freeze.sh out/film/frozen                         # code, data and models as they are now (22 MB)
node out/film/frozen/sha3d/tools/film/render.mjs film.json --out out/film/final --size 1920x1080 --n 4
```

`render.mjs` keeps `<dir>/<shot>.mp4`, `<shot>.jsonl`, `film.txt` (the shots in order, for `ffmpeg -f concat`) and `status.log` (one line per browser). A shot that has
been changed is drawn anew, the others stay, also when they move to another place in the film; after a change of the app's code use `--keep` (all, or `--shots a,b`). Options of both scripts are in their headers.

| Setting | Meaning | Default |
|---|---|---|
| `--n` | sub-frames per film frame: each has its own simulated instant, camera and sub-pixel offset; they are added in linear light | 4 (draft 1) |
| `--scale` | what every sub-frame is drawn at, per side (0.75: 1440 x 810 for 1920 x 1080); the offsets of the sub-frames add the detail back (from 5 sub-frames on it looks like full size) | 1 |
| `--aniso` | upper limit of the anisotropic texture filter; every step costs a software driver a full set of samples | 2 |
| `--msaa` | edge samples of every sub-frame (0 or 4) | 0 from 3 sub-frames on, else 4 |
| `--shutter` | open part of a film frame (0.5 = 180 degrees) | 0.5 |
| `--quality` | the app's quality tier (models, maps, shadow size) | ultra (draft medium) |
| `--post` | JSON for `js/film/post.js`: `taps`, `dofTaps`, `vignette`, `grain`, `bloom`, `sharp` | |

Cost, measured on 2026-12-22 on this machine (4 cores, Mesa in software, two or three browsers at once; sample shots c_stand, all ground and aircraft / d_climb, half sky). The processor
time is what counts: it does not depend on what else is running, and several browsers at once (`--jobs`) use the cores better than one.

| Picture | Settings | Processor time per frame | Wall time per frame while others were working |
|---|---|---|---|
| 640 x 360 | `--draft` | about 1 s | 1 s |
| 1280 x 720 | `--n 4` | 8 / 5 s | 8 / 6 s |
| 1920 x 1080 | `--n 4` | 13 / 10 s | 13 / 11 s |
| 2560 x 1440 | `--n 5 --scale 0.75` | 16 / 14 s | 17 / 16 s |

Measured again on 2026-12-23 at 2560 x 1440, `--n 5 --scale 0.75`, with the finished aircraft, city and ground and three browsers at once (seconds per picture; processor time was within 4 % of it): d05_sun 10,
a08_brakes 18, b06_engine with its 8 sub-frames 45; the first picture of a browser takes 20 to 40 s longer. The whole film is an estimate: the 35 shots at 960 x 540, scaled by a line through five shots measured at both
sizes (it misses them by 1.2 s at most), give 24 s a picture and about 16 hours for 2,400 pictures, some 6 hours with three browsers. `--scale 0.667` gained about 3 % (two pictures only), Mesa about a tenth over the
browser's own software renderer. b05_push and c04_chase looked the same with 5 and with 8 sub-frames.

A start of the browser takes 11-20 s, entering a shot 1-6 s, a browser 1.5-2.4 GB. Most of the time goes into the close-range ground shader.

**The final film of 24 December 2026** ("Flagship", 107.5 s): `render.mjs --size 2560x1440 --n 5 --scale 0.75 --msaa 4 --piece 60 --jobs 3` from a frozen copy, 2,400 pictures in 7 hours (mean 30 s a picture and browser). `--msaa 4` takes the teeth off thin bright edges for about a quarter more
time. Each browser with its recorder takes 3 to 4.5 GB: four at once ran out of memory on 16 GB, and the system stopped two of them (their pieces were drawn again by themselves). Then `cards.mjs --rows`, `assemble.py --sfx-db 4 --crf 17`; versions to send by two-pass x264 from the master (1080p 27.5 MB, 1440p 93 MB), the
music-only ones by changing the sound track alone. Two pictures of d04_window were bridged from their neighbours (another aircraft's strobe at the edge of the picture).

## Shot list

```jsonc
{ "film": { "day": "2026-11-10", "hero": { "airline": "CES", "icao": "B77W", "arrival": "14", "departure": "16" }, "fps": 24, "bpm": 96, "size": [1920, 1080] },
  "shots": [ { "id": "s07_wheels", "what": "one line", "dur": 2.5,
      "clock": { "ev": "touchdown", "keys": [[0, -1.0], [1.5, 0.2], [2.5, 0.45]] },
      "cam": { "keys": [ { "t": 0, "pos": P, "aim": P, "fov": 24, "roll": 0, "focus": P, "blur": 0 } ], "ease": "smooth" },
      "lens": { "shake": 0, "flare": 0 }, "ev": 0, "grade": "day", "label": { "text": "...", "at": 0.4, "for": 2 }, "render": { "n": 8 } } ] }
```

- `dur` film seconds, a multiple of 0.625 (one beat). `clock.keys` = [film second, simulated second relative to `ev`]; a smooth curve that never runs backwards. Slow
  motion, time-lapse and speed ramps are just keys. Events: touchdown, onblock, dock, docked, undock, pushstart, pushend, takeoff (start of roll), liftoff.
- A point `P` is one of
  - `{"hero": [f, u, r]}` metres forward / up / right of the main-gear contact, level axes, moving with the aircraft; `"ground": true`: u counts from the ground
    instead of the wheels, so a camera can fly along below a climbing aircraft;
  - `{"body": [f, u, r]}` the same, tilted with pitch and roll and moving with the body on its legs (camera bolted to the airframe): after a touchdown the body sinks by 0.8 m within 1.5 s, in the air it stands
    0.96 m above the wheels' track. `hero` points stay on the track;
  - `{"from": "touchdown", "at": -2, "hero": [f, u, r]}` those axes frozen at that simulated moment: a camera that stands still; with
    `"ground": true` u counts from the ground (after the lift-off the axes are in the air);
  - `{"rwy": "36L", "s": 1200, "lat": 40, "h": 2}` along the runway in the direction of travel from the start of the pavement, right of the centreline, above the ground;
  - `{"stand": "267", "local": [f, u, r]}` from the nose-wheel stop, f = parking direction; `{"world": [x, y, z]}` east, up, south.
- Every number runs through its keys on a monotone curve: no overshoot, no stop at a key, and at a cut the move goes on as it was. `"ease": "inout"` starts and ends at
  rest, `"linear"` goes straight. The field of view is eased as a zoom (equal steps look equal). To change the kind of a point, give both kinds in the two keys between which
  they fade: `"pos": [P1, P2]`.
- `focus` = the sharp point (default: `aim`); `blur` 0..1: how large the discs of what is out of focus get (1: the far background as discs of 4 % of the picture's height).
- `roll` in degrees, positive = the camera leans to its right. `lens.shake` = amplitude in degrees; `lens.flare` = glare of sun and lamps (0.3 gentle, 1 strong).
- `ev` = exposure trim in stops on top of the app's exposure and the grade. The exposure follows the sun without steps, so it never jumps inside a shot; between neighbouring
  shots keep `grade` and `ev` equal unless the cut is meant to be seen. Grades: `day`, `sunset`, `dusk`.
- A camera key may carry its own `ev` (stops, added to that of the shot): for a move into the sun or a time-lapse into the evening, where one value cannot serve both ends.
- `render.n`: more sub-frames for a shot that needs them.

## How it works

- **Time.** `shim.js` replaces Date, performance.now, timers and animation frames before the page's own scripts run. After the start only the recorder moves them. Per
  sub-frame the simulation clock is set to the shot's simulated instant; clouds, beacons, bridges, vehicles and effects follow simulated time. Before a frame is drawn, everything
  the app is still loading for it (models, sharp liveries, ground equipment) is waited for.
- **Entering a shot** is always a jump of the simulation to 1.5 simulated seconds before its first frame, never a continuation of the last shot. A piece that starts in the middle of a shot
  plays the frames before it without drawing. That is why pieces, stills and whole shots agree.
- **`window.SHA_FILM`** `= {on, fps, n, i, shutter, rate, exposure}` is there only while the recorder runs: `shutter` = film seconds this sub-frame is exposed for, `rate` = simulated seconds per
  film second, `exposure = shutter x rate` = simulated seconds this sub-frame sees. The same two values go to `SHA.moving` (turning wheels and fans, `js/aircraft/rig.js`).
- **Motion blur**: the sub-frames, and inside each a filter along the motion vectors for its share of the exposure (js/film/post.js), so that n = 2 is already smooth. Parts whose
  motion is not in the vectors (gear legs, bridges) are right because they are drawn at n instants.
- **Shadows** are fitted to what the camera looks at (`cam.shadowFocus`), so a long lens from 1,700 m still has 3 cm shadows on the aircraft.
- **Sun and sky** are a function of the simulated time: direction and colour of the sun in every sub-frame, the sky itself every 4 simulated seconds near the horizon (30 by day).
- Nothing of the interface is drawn, no flight identity is asked for (`/api` answers 404), `refs/` is never served.
- **Sub-frames**: `render.n` of a shot counts as soon as the recorder runs with more than one; every sub-frame has its own row and column of the pixel (`COLS` in `js/film/film.js`).
- **Fast clocks**: from 12 simulated seconds per film second on nobody walks (everyone stands at a place of work, 290 simulated seconds at most, then at another), from 150 on trains are seen only where they stop (`LAPSE` in `js/world/gse_turn.js`).

## Per-frame rows (`.jsonl`)

`{film, shot, frame, t, sim, local, rate, hero: {main, hdg, pitch, gs, gear, flaps, spoilers, phase}, cam: {pos, aim, dist, fov, roll, focus, blur}, sun, fog, cloud, exposure, ms}`: `film` = frame in the whole film,
`sim` = simulated epoch ms, `rate` = simulated seconds per film second, `sun` = elevation in degrees, `gs` in m/s.
