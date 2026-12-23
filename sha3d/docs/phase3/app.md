# Phase 3, package D: the app and its UI

State 2026-12-22, after the corrections of two reviews (the second one: texts, phones, search and keys) and merged with the second round of the simulator and the sliced gate engine: the simulated traffic is on the screen, end to end: aircraft land, taxi, dock, are pushed back and take off, the
jet bridges, stairs and ground equipment follow them, and the page plays live, a replayed day or the snapshot. Everything drawn is
**inferred** (`src: 'inf'`) and labelled so; no flight identity is in this file or in its renders.

## What exists

| File | Role |
|---|---|
| `js/live/traffic.js` | extension `traffic`: aircraft, gate engine, selection, follow camera, push-back tractors, live ADS-B records |
| `js/live/sim_host.js` | the only module that talks to the simulator, through `js/sim/worker_client.js` (faststart.md): answers `ready(t)`, `stateAt(t)`, `events(a, b)` |
| `js/live/sim_clock.js` | the clock: live, replay x1 / x10 / x60, snapshot |
| `js/live/time_bar.js` | play, speed, Live / Snapshot, day, slider; folds day and slider away where they do not fit |
| `js/live/labels.js` | what a label, a list row and a card say; which aircraft get a label |
| `js/live/{app,entry,shell,ui,about,traffic_api}.js`, `js/env/{clock,app_env}.js`, `live.html`, `live.css` | hooks, pill, runway line, legend, card, About, weather of the replayed day |
| `jobs/traffic.mjs` | acceptance checks, renders, frame time, long tasks |

```bash
python3 sha_live_server.py                                          # live: today, by the wall clock, with the ZSSS METAR
python3 -m http.server 8000                                         # repository root; /sha3d/live.html = snapshot mode
SOFTGL=1 TRAFFIC=1 SCENES=checks W=640 H=400 node livetest.mjs jobs/traffic.mjs      # 24 checks, about 4 min; the job's header lists the rest
SOFTGL=1 TRAFFIC=1 SCENES=days,gone,tail W=640 H=400 node livetest.mjs jobs/traffic.mjs      # ?day=, a followed aircraft that is gone, tails
```

URL options: `traffic=0` (off; also a switch in Settings), `day=2026-11-12` (opens at the time of day of the start instant), `sim=<ISO time>`,
`speed=0|1|10|60`, `identity=0`. A date that does not exist, or one still to come in live mode, is refused with a note. A `park=` turns the
traffic off. The harness has it off unless `TRAFFIC=1`.

## How it works

- **Start.** Snapshot mode opens paused at the recorded instant, live mode at now. `js/live/entry.js` asks for the day before the scene is
  built (`prepareTraffic`), so the two run side by side. The recorded days come from a file (0.2-0.5 s of work), other days from a worker,
  or from time slices between the frames where neither works; all three give the same traffic. Until it is there the time bar shows
  "Preparing the day... n %" and the list "Preparing the simulated traffic of ...". In live mode only one minute ahead is decided: a
  METAR counts 12 min after its receipt, so a report still to come cannot change that minute.
- **Each frame.** Time -> gate events -> aircraft poses -> scene. On a jump (backward, or more than 120 s forward) the
  clock waits while the gate engine prepares the stands of the new instant a few ms per frame and the picture stays; then stands and
  aircraft change in one frame, the environment in the next. An instant asked for meanwhile gets a jump of its own after that (gates_time.md).
- **End of a day.** The clock stops at 04:00 and says so; Play starts the day again.
- **Environment.** Sun direction, sun colour and exposure follow every 10 s of sim time. The light of the sky is drawn and read back only when the sun
  has moved 1 deg (0.25 deg in the twilight) or the weather changes, because reading it back stalls a frame. A replayed day uses its own
  METARs; the relay's poll does not touch them. A day without recorded METARs is marked in the day menu.
- **Pose.** Nose wheel at the simulator's contact point, body on its axis, wheels at the ground height, pitch about the main wheels. The
  same formula as the gate engine's, so nothing moves when a taxi-in ends or a push begins. The pitch is limited so that the rear fuselage keeps
  0.17 m or more above the runway at the rotation [inf, from the type's dimensions]; the simulator's own pitch would push the A330, B777 and B787
  tails through it.
- **Models.** The nearest 12 / 24 / 40 / 80 aircraft (low / medium / high / ultra) show their detailed model if they are at least 34
  pixels long, the others a one-mesh body with its gear. C919 is drawn as an A320; the card says so. What the aircraft wear: `docs/phase4/liveries.md`.
- **Draw calls.** An aircraft whose body and shadow are both outside the picture is not drawn; a far aircraft is one mesh; every aircraft casts its
  shadow in one draw, only into the shadow maps where it can be seen; equal uniforms are not set again. Moving bridges are written anew every
  frame near the camera, 5 times a second elsewhere. The pictures are the same as without all this, but for details smaller than a pixel.
- **Labels.** At most 30: the selected one, then moving aircraft, then parked ones within 420 m. An aircraft without an identity is in italics
  and dimmer. Overlapping labels are hidden; stand labels give way to aircraft labels. A stand label hangs 5 m ahead of the nose, on the terminal's side; a stand with an
  aircraft on it shows its label only within 500 m of the camera, a free one as far as before, the selected one always [inf: distances by eye].
- **Camera.** Follow keeps the direction, Chase stays behind. Selection: tap the aircraft, its label or its row. When a followed aircraft leaves the
  simulated area, or does not exist at the instant of a jump, a note says so and the camera returns to the last view.
- **Phone.** Upright: list sheet, time bar and card from below, and a followed aircraft is held in the middle of the picture above the card. On its side:
  one row of controls above, the time bar with its slider below, the list folded to its tabs, the card a column on the right. The note above the list is one line
  there (wind, weather, landing and take-off runway); a tap opens the rest, and it scrolls away with the list. Settings and About stay at the right edge; only the view buttons
  scroll. On touch screens the buttons of card, views and legend answer in at least 40 x 40 px; what is drawn is smaller.
- **Time bar.** Day menu and slider are in the row wherever they fit (measured: a bar of 592 px has room, one of 552 px has not). Where they do not, the time is a button with the day and an arrow, and opens
  them above the bar; so does the clock at the top.
- **Card.** Its buttons stay at the lower edge while the rest scrolls. A row of the list, an aircraft's or a stand's, flies there and opens the card (on phones with its first lines only). A stand
  card also says: closed by NOTAM (with the dates), which bridge 238A and 259A use, and that a bridge stays at rest where it reaches no door of the type (`dockN` 0 in the gate-time table).
- **Search.** Words, stand numbers, and the airlines' codes of three and two letters (DKH, HO). A code finds only that airline. Below the hits: how many are at the airport now, and how
  many movements that airline has in the day's plan. The row and the card show the code that is on the map.
- **Keys.** Tab and the arrows go through the rows, Enter opens one; Enter in the search opens the first hit; Escape closes a pop-up, then the card. Settings and About take the focus and give it
  back. About lists the keys of the camera and the time.
- **What is not there is not offered.** "Show traffic not bound for SHA" is in Settings only when the relay delivers ADS-B, "Flight numbers seen on other days" only when the local tables of all observed
  days exist. With the traffic off, list, status, legend and About say "Simulated traffic is switched off (Settings)."
- **Weather line.** It names the present weather as the report does (-RA BR). Rain, snow and thunderstorms are not drawn; legend and About say so.

The pictures were made before the second review. Since then the name of the airport is in the head line, the phone's note is one line, the time bar folds, and stand labels hang ahead of the nose.

![The overview, T2 and T1](app_airport.png)
![Stand 233 and 404](app_stand.png)
![A push-back](app_push.png)
![A landing](app_landing.png)
![Runways](app_runway.png)
![Night](app_night.png)
![Laptop](app_laptop.png)
![Live mode](app_live.png)
![Phone](app_phone.png)
![Phone on its side](app_side.png)

## Measured (2026-12-22, this container: 4 CPUs shared with other work, software graphics, headless Chromium)

| Criterion (design §7.2 P3-D) | Result |
|---|---|
| Snapshot, live and replay with a clean console; `no-traffic` removed | pass: snapshot; replay of 12 and 14 Nov; live through the real relay (METAR list of today, no identity) |
| List counts equal `stateAt` | pass at 5 instants (66 / 114 / 70 / 128 / 80 aircraft) and live |
| Hashes in the page equal node's | pass: plan, commit (800 movements) and 50 of 50 state hashes of 20 Nov; plan and commit of the live day |
| Bridges dock 20-60 s after on-block plus the table time | pass: first movement at +32 s, docked at 20 s + table time at 233, 229 and 109 |
| Bridges clear before the push | pass: 0 of 18 pushes in 40 min at x60; at x10 retracted 100-117 s before off-block |
| No bridge animates after a backward scrub | pass: 0 animations in the future, 0 stands in a wrong state |
| Stairs and bus at remote stands; cold stands at night | pass; at 02:00 all 128 aircraft without equipment and lights |
| Parked aircraft where the gate engine docks them | 0.0 mm at 56 stands; no step over 0.1 mm / 0.001 deg at 800 on-blocks and pushes |
| Card texts as design §6.1; runway line = `SHA.sim.runway(t)` | pass (tier `inf` on the public plan; tier `obs elsewhere` with fabricated records) |
| A replayed day keeps its METARs over 5 min of live polling | pass: 310 s, 5 polls |
| UI on `iPhone 15`, `iPhone 15 landscape` and 1280 x 720, after the second review | pass: 29, 25 and 24 checks; no panel covers another, the list or the credit strip, no control of the time bar another. On its side the phone shows about 240 of 343 px of scene |
| Phone upright (393 x 659), before and after the second review | whole rows with the sheet open: 3 -> 4 (with the note opened 2); closed sheet 138 -> 104 px high; a tap on the row of stand 233: the camera stayed where it was and "Fly to stand" lay under the time bar -> the camera is at the stand and the button can be hit |
| Other sizes, looked at: 768 x 1024, 1000 x 700, 960 x 540 and 640 x 360 (200 % zoom), 360 x 640, 320 x 568 | nothing covers anything; day and slider are in the row at 1000 x 700 and 640 x 360; at 960 x 540, 768 x 1024 and on upright phones they fold. At 320 px the status is cut after a few letters |
| 14 Nov 09:30, weather | "040° 2 m/s · 5 km · -RA BR · BKN006 · Q1017", on phones "Wind 040° 2 m/s · light rain, mist · landing 36R, take-off 36L" |
| `?day=`, the end of a day, days without weather, impossible dates | pass: 8 checks, clean console; in live mode tried by hand |
| A followed aircraft that leaves the area or is not there after a jump | pass: a note, and the camera returns to the last view |
| Rear fuselage above the runway at the rotation, 16 types, 401 departures | pass: 0.17 m (A332) or more; with the simulator's own pitch -0.40 m (A333, B789), -0.39 (B78X), -0.15 (A332), -0.11 (B77W) |
| A relay without METARs (`--no-metar`) | pass: "No live weather · simulated traffic", no METAR request, clean console |
| `?traffic=0` is Phase 2; `?park=` turns traffic off | pass: 5 views differ from `docs/phase2/view_*.png` by at most 3 of 255 in any pixel |
| Frame time within budget (at most +4 ms) | met here for JavaScript: +0 to +3.1 ms (table below). The work of a graphics driver and a real phone were not measured |
| Renders with `identity=0`, looked at | pass; the job refuses a render while an identity is on the page |

**Frame time.** JavaScript per frame in ms at 10:00 (79 aircraft, 11 moving, 1280 x 720), median, in brackets the lower quartile, because other jobs shared the
CPUs. Draw calls and read-backs are switched off while measuring: the software driver works on the same thread and would hide the rest
(`SCENES=perf`).

| Tier, view | Traffic off | Traffic on | Difference | Draw calls off / on |
|---|---|---|---|---|
| low, overview | 8.1 (4.4) | 9.0 (6.0) | +0.9 (+1.6) | 195 / 345 |
| low, T2 | 2.6 (1.9) | 5.7 (4.4) | +3.1 (+2.5) | 124 / 287 |
| low, stand 233 | 2.5 (1.6) | 5.0 (4.2) | +2.5 (+2.6) | 106 / 261 |
| high, overview | 6.2 (4.1) | 6.1 (5.4) | -0.1 (+1.3) | 195 / 345 |
| high, T2 | 2.7 (2.1) | 5.1 (4.0) | +2.4 (+1.9) | 124 / 350 |
| high, stand 233 | 2.4 (1.6) | 5.1 (4.0) | +2.7 (+2.4) | 106 / 287 |

An earlier version of this page blamed the graphics driver for its overrun. That was wrong: without the driver the old code still added 4.4 / 9.0 / 8.5 ms
on the low tier and 6 to 26 ms on the high tier (1,544 draw calls at T2). What is left: the simulator's state 0.3-0.9 ms, the scene list 0.5 ms, setting uniforms and
drawing 1-2 ms. A bridge that moves near the camera costs another 0.1 ms or so per frame (gates_time.md).

**Long tasks** (over 50 ms on the page's thread, nothing drawn, `SCENES=jumps`). "Sky" is the read-back of the sky's light, nearly all of it waiting for the software
driver.

| | Before | Now | What the longest are |
|---|---|---|---|
| Start: all aircraft there after the page is ready | 9.0 s | 1.8 s (file), 3.5 s (worker), 11 s (time slices) | |
| ... longest tasks | 540 / 430 / 170 ms | 844 / 742 / 98 ms | the sky's light and the renderer; the gate engine at most about 70 ms |
| Jump to another hour | 603-1,065 ms | 369-700 / 76 / 56 ms | sky |
| Day change | 2.4 s until there | 1.0 s; 647 / 54 ms | sky |
| x10 for 12 s | 9 tasks, 659-674 ms every 3 s | 6 tasks, at most 94 ms | |
| x60 for 12 s | 20 tasks, up to 810 ms every second | 4 tasks, 590-660 ms | sky, every 4 s |
| 4x slower CPU: start | 24.5 s after the page is ready [review] | 9.1 s | |

"Now" is one run on the merged code (gate engine in slices, `gates_time.md`); single runs differ by up to a factor of two with the load of the machine.

**Start.** From page load, with the software renderer drawing: page ready after 13-15 s, all 66 aircraft in their places after 19-22 s, with their detailed models after
22-24 s. Without drawing 13.7 s (low), 2.4 s after the page is ready. The simulator's own work on this thread is 0.2-0.5 s for a recorded day; it
was 4.5 s.

**Camera.** Chase through a runway exit: the aircraft stays centred within 0.1 %, the camera's turn rate changes by at most 0.7 deg/s per 1/30 s. The aircraft steers
smoothly: its turn rate changes by at most 1.1 deg/s within 0.1 s on all recorded days (day_suite.md); before, it jumped by up to 23 deg/s. Read from the numbers and
single frames, because the software renderer shows about one frame a second.

## Limits

- **Night.** No runway or taxiway lights (Phase 5), so a landing aircraft shows only its windows and lamps. The apron flood casts no shadows: parked
  and taxiing aircraft look slightly detached from the ground.
- **Flaps, slats and spoilers** move on the high and ultra tiers (docs/phase4/moving_parts.md, wings.md); on low and medium the detailed models keep a clean wing.
- **No warm start.** Each day is planned alone, so at 04:00 the parked aircraft change at once. The hashes stay those of the day suite.
- **The commit code grows** while the rest of the day is decided; it can be compared between two devices only with the same count beside it.
- **A jump is not free.** The gate engine works in slices now (gates_time.md); what is left of the long tasks is the sky's light. A phone was
  not measured.
- **Live days** and days without a file need seconds of work in a worker before the first aircraft appear. The files of the recorded days must be rebuilt after
  each change of `js/sim` (faststart.md §2); until then the page decides those days itself, with the same result.
- The switch "Flight numbers seen on other days" and the days with identities work only with the local tables (tried locally, counts only).
- JavaScriptCore (iPhone) is untested; `DEVICE='iPhone 15'` is Chromium with that screen and touch.
- The push-back tractor and the lit cabin windows are inventions of this package [inf].
