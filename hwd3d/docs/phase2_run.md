# Phase 2 — independent run of the integrated app

Written 2026-11-13 by an independent QA agent. **No app, relay or data file was changed and nothing was committed.** The
app was run as built by P1–P4 (`docs/phase2_app.md`), against P1's relay in replay mode, on two replay windows that the
builders had not used, at 1280 × 720 and at the 390 × 844 phone viewport. Every number below was measured in these runs;
every image listed was looked at (Read tool) before it was described. Aircraft are named by ICAO type only; the run
artefacts with identities (`out/phase2/run_*`, full-ident runs) are gitignored and never quoted here.

## 1. What was run

**Windows** (chosen from `out/replay/hours_rank.json`; the builders tested Sun 8 Nov 20Z and Mon 9 Nov 21Z):

| Window | Recording hour | Local | Rank data (ground / transitions / area) | Offline Phase 1 events in the first 12 min |
|---|---|---|---|---|
| **A** | Sat 7 Nov 2026 20:00Z | 12:00 PST | 22 / 19 / 125 (2nd busiest hour) | T&G 5, take-off 3, full-stop 2, low pass 3 |
| **B** | Wed 4 Nov 2026 23:00Z | 15:00 PST | 15 / 19 / 122 (weekday pattern work) | T&G 5, take-off 2, full-stop 3, low pass 1 (helicopter events not listed, D1) |

**Runs** (all through `node livetest.mjs <job>` with `RELAY=spawn`, i.e. `hwd_live_server.py --replay rec_pack --from <W>
--until <W+1h> --loop --no-adsbfi --quiet` on a free port 8760; the page was opened **on the relay's own port**, so static
files and `/api/*` came from the relay with its gzip — the real deployment path, not the harness's static server):

| Run | Window | Viewport | Relay identity mode | Scene span (display clock) | 10-Hz engine steps sampled |
|---|---|---|---|---|---|
| `satA_desktop` | A | 1280 × 720 | full (D1 masks LADD/PIA only) | 19:59:08 → 20:13:13Z | 6,604 (11.0 min) |
| `wedB_desktop` | B | 1280 × 720 | full | 22:59:16 → 23:13:12Z | 6,196 (10.3 min) |
| `satA_t_phone` | A | 390 × 844, DPR 1, touch, iPhone UA | `--ident type-only` | 19:59:07 → 20:13:13Z | 8,134 (13.6 min) |
| `wedB_t_phone` | B | 390 × 844 | type-only | 22:59:07 → 23:12:03Z | 7,477 (12.5 min) |
| `satA_t2_desktop` | A (a ~6-min part) | 1280 × 720 | type-only | not given (D1: it would date the cases it shows) | 2,949 (short type-only repeat for commit-safe HUD shots) |
| `perf` ×4 | pack (shim) | desktop high / low / dynamic res, phone | — | 30 s each after 20 s warm-up | frame-rate probe only |

The first ~60 s of every relay run show no aircraft: a freshly spawned replay relay has no backlog (P4's issue I2, confirmed).

**Method.** The job (`docs/phase2/phase2_run_job.mjs`) runs inside the integrated page and uses only the app's own objects
(`window.HWD`). Headless Chromium renders this app with SwiftShader at **0.6–2 frames per second** (§2.2), which is far too
slow to sample motion, so the job pauses the app's render loop (`HWD.qa.pause`) and steps the app's own engine in the
app's frame order — `traffic.update(now)` → `physics.resolve(traffic, dt)` — at 10 Hz (step interval p50 100 ms, p99
≤ 103.5 ms in every run), as a device rendering ≥ 10 fps would. Every 30 s it un-pauses the app for 3.5 s so the app's own
UI (list, phase line, runway line, status, clock, labels) refreshes, then reads the UI and scans the DOM. Frames for
screenshots are rendered on demand (`HWD.frameNow`, `HWD.qa.shot`). Pauses for screenshot sets (13–21 per run, ≤ 32 s)
are excluded from the kinematics (pairs with dt > 0.4 s). Measures are taken on **drawn** bodies (valid, alpha > 0.5,
inside the D6 window, not hidden) with the same definitions as P3's `tools/traffic/replay_engine.mjs`; keys never leave
the page (opaque per-run ids, ICAO types only in the output).

**D1 reference.** `tools/qa/phase2_run_ref.py` (in `docs/phase2/` until fix round 1) builds, locally, the identity strings (ICAO address, registration,
callsign, `ownOp`, Mictronics registration) of every LADD/PIA-flagged aircraft (readsb `dbFlags & 12`) within 8 NM in the
window's hour — A: 5 flagged aircraft, 12 strings; B: 11 flagged, 28 strings — and, as a positive control, the
registrations/callsigns of unflagged aircraft (206 / 192 strings). The lists stayed in a scratch directory (never in
the repository). The bit meanings were re-read from the source: `wiedehopf/readsb` `README-json.md` (dev branch,
fetched 2026-11-13, sha256 `abb581d9…2b30`, identical to the copy P1 quoted): "PIA = dbFlags & 4; LADD = dbFlags & 8".

## 2. Results

### 2.1 At a glance

| Check | A desktop | B desktop | A phone (type-only) | B phone (type-only) |
|---|---|---|---|---|
| Console errors / warnings / page errors / failed requests | 0 | 0 | 0 | 0 |
| Ready (`__hwdReady`) | 2.6 s | 2.1 s | 2.1 s | 2.1 s |
| Bytes on the wire at ready (63 requests) | 6.53 MB | 6.53 MB | 2.20 MB | 2.20 MB |
| Bytes after the run (incl. SSE stream) | 7.88 MB | 7.74 MB | 3.34 MB | 3.15 MB |
| Hosts contacted by the page | relay only | relay only | relay only | relay only |
| Tracks held / drawn at some time | 55 / 18 | 49 / 16 | 55 / 18 | 47 / 16 |
| Fixed-wing ground aircraft-samples | 26,774 | 30,000 | 32,568 | 36,996 |
| … off pavement (any wheel; site + NAIP mask) | **2** (0.007 %) | **68** (0.23 %) | **5** (0.015 %) | **105** (0.28 %) |
| … fuselage inside a building footprint | **66** | **15** | **149** | **15** |
| Ground overlaps (planforms, margin 0) | 0 | **56** (1 pair, both moving) | 0 | **60** (same pair) |
| Teleports (> 1.5 × speed × dt + 2 m) | 0 | 0 | 2 (a B738 overflight, 16.7 m) | 0 |
| ↳ *correction (fix round 2)* | *this row counted only jumps between consecutive drawn samples; fade cuts and absences of any length were not counted, so "0" was not true. Re-measured with the any-absence definition in section 7* ||||
| Airborne below the ground / ground y ≠ `site.groundY` (> 0.3 m) | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| D1: masked tracks; label = type; no reg/callsign/operator | 2; 2; 2 | 1; 1; 1 | 55; 55; 55 | 47; 47; 47 |
| D1: LADD/PIA identity strings found in the DOM (text + attributes) | 0 of 12 (23 scans) | 0 of 28 (20 scans) | 0 of 12 (27 scans) | 0 of 28 (24 scans) |
| Positive control: unflagged identity strings visible | 8–13 of 206 | 5–10 of 192 | 0 (type-only, expected) | 0 (expected) |
| Cards opened (every drawn aircraft, twice per run): masked cards "Identity withheld" / leaks | 2 / 0 | 1 / 0 | 21 / 0 | 16 / 0 |
| Track keys in the DOM / in console lines / `/api/ident` calls | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |
| `<audio>/<video>/<iframe>/<embed>/<object>` anywhere, any scan | 0 | 0 | 0 | 0 |
| ATC link | exactly one, `https://www.liveatc.net/search/?icao=KHWD`, `target=_blank rel=noopener` (all runs) ||||
| ATC sheet / pill / every card's Tower row at the scene time | "Tower open … (recorded)" / TWR / Open — correct for 12:00 and 15:00 PST, while the run itself took place at 06–07 PST (real tower closed): P4's I3 workaround works ||||
| About panel | all 6 notice blocks of `docs/ATTRIBUTION.md` found verbatim (whitespace-normalised); 7 links; LiveATC link-out; NAIP and weather credits (all runs) ||||

The two phone runs repeat their window's desktop run with a different identity mode: window A produced the **same 82
events with the same breakdown** in both runs (deterministic engine on the same input); B's phone run ended its scene
70 s earlier (73 vs 79 events).

### 2.2 Frame time and load size

Frame rate on this machine (4 CPUs, **SwiftShader software GL**; P4's in-page shim, 30 s after a 20 s warm-up, 8–9
aircraft drawn; `perf` probe):

| Configuration | Render size | rAF fps | rAF interval p50 / p90 / max | app `frameMs` (main-thread EMA) |
|---|---|---|---|---|
| desktop, high tier, `?fixedres=1` | 1280 × 720 | 0.63 | 1.60 / 3.12 / 3.12 s | 1,366 ms |
| desktop, `?quality=low`, fixed res | 1088 × 612 | 1.19 | 1.05 / 1.37 / 2.00 s | 1,056 ms |
| desktop, high tier, dynamic resolution on | 991 × 558 (scale 0.77) | 0.20 | 1.55 / 25.8 / 25.8 s | 1,230 ms |
| phone, low tier (auto), fixed res | 332 × 717 | 2.03 | 0.47 / 0.87 / 8.57 s | 61 ms |

These are software-rendering numbers and say nothing about a real phone GPU. Two observations still hold: the frame time
is dominated by the GL work (the `frameMs` EMA is the JS time of `frame()`, which blocks on the GPU process), and turning
on the dynamic-resolution controller made it worse here (one 25.8-s stall after a resize). P4's earlier "frameMs ~5.7 on
the phone" was not reproduced (61 ms here with the loop running).

Load size (relay serving, gzip, cold cache): the desktop high tier transfers **6.53 MB** before `ready`, of which the two
NAIP JPEGs are 6.04 MB (`naip2024_1m2.jpg` 3.55 MB, `naip2024_region_8m.jpg` 2.49 MB); 54 JS modules 0.48 MB gzip
(2.02 MB raw); `data/hwd_airport.js` 77 kB gzip (841 kB raw); `data/hwd_taxigraph.js` 82 kB gzip (348 kB raw); CSS 6 kB.
The phone (low tier) transfers **2.20 MB** (NAIP 1.71 MB: `naip2024_2m4.jpg` + `region_16m`). The SSE stream adds
0.94–1.33 MB per 13–14 min of replay (≈ 70–95 kB/min), METAR polls ≈ 0.7 kB/min.

### 2.3 Traffic counts by phase over time

`HWD.qa.counts().phases` and the runway line were read every 30 s (full series in the gitignored
`out/phase2/run_<w>_<dev>.json`). *(Round 5, R1: the table that stood here listed the phase counts, the scope counts and the
runway line at five scene times per window, about 2 min apart. With those times it placed individual movements within a few
minutes. It is replaced by window totals - D1, no committed time of an
individual aircraft's event.)* Ranges over those five readings per window, for the whole run (≈ 13-14 min of scene time):

| Window (whole run) | Drawn at a time | Tracks held at a time | Scope at a time: overflight / hwd / pending |
|---|---|---|---|
| A | 8–10 | 28–34 | 12–21 / 7–11 / 0–12 |
| B | 6–10 | 23–25 | 10–15 / 6–10 / 0–7 |

**Events vs the Phase 1 offline classifier** (window totals; live = whole run, ≈ 13 min; offline = first 12 min of the
window; helicopter events are not listed by window, D1):

| Event | A live / offline | B live / offline |
|---|---|---|
| touch_and_go | 5 / 5 | 6 / 5 |
| takeoff | 3 / 3 | 2 / 2 |
| full_stop_landing | 2 / 2 | 3 / 3 |
| low_pass_unresolved | 4 / 3 | 1 / 1 |
| runup · hold_short · park · unpark · hangar_in · hangar_out | 3 · 2 · 6 · 2 · 2 · 0 | 4 · 1 · 6 · 2 · 2 · 1 |

### 2.4 Speeds, accelerations, turn rates of the drawn bodies (10 Hz)

| Measure | A desktop | B desktop | Phone runs (A / B) |
|---|---|---|---|
| Ground speed on the ground: p99 / max | 48.8 / **71.7 kt** (C172 touch-and-go roll) | 33.0 / **80.0 kt** (PA46, phase still "final") | 49.7 / 71.8 · 35.5 / 80.0 |
| Taxi-type phases > 35 kt | 4 samples (RV12, 35.6 kt) | 0 | 0 · 0 |
| Air speed p99 / max | 173 / 209 kt (B738 overflight) | 140 / 190 kt (PA46) | 167 / 177 · 135 / 183 |
| GA singles > 200 kt; anything > 250 kt below 3,000 ft | 0; 0 | 0; 0 | 0; 0 |
| Ground longitudinal accel p50 / p99 / max (m/s²) | 0.43 / 5.25 / **258** | 0.77 / 3.41 / **370** | max 316 · 311 |
| Ground path-lateral accel p99 / max | 5.06 / 142 | 5.76 / 215 | 6.36 / 210 · 7.56 / 263 |
| Ground turn rate p99 / max (°/s) | 25 / 25 (the engine cap) | 25 / 25 | 25 / 50 · 25 / 25 |
| Crab (nose vs motion) p99 / max | 18° / 163° | 33° / 180° | 21° / 166° · 31° / 180° |
| Air longitudinal p99 / max · path-lateral p99 / max | 4.49 / 5.35 · 4.38 / 7.67 | 4.50 / 4.50 · 4.73 / 9.17 | — |
| Air turn rate p99 / max (°/s) | 6.3 / 9.9 | 12.4 / 25.1 (a helicopter) | 6.4 / 20 · 11.9 / 30 (the same helicopter) |
| Vertical speed p99 / max (ft/min) | 1,274 / 1,806 | 1,523 / 2,362 (PTS1 low pass) | 1,347 / 1,996 · 1,597 / 2,362 |
| Exceedances vs P3's [inf] limits: ground accel > 3 (taxi) / > 6 (roll); path-lateral > 3; crab > 10° | 69 / 4; 173; 113 | 103 / 9; 217; 135 | — |
| … air: path-lateral > 6; turn > 25 °/s; vs > 2,500 (jets 6,000) | 8; 0; 0 | 4; 1; 0 | — |

Denominators: ground pairs moving > 0.5 m/s 10,087 (A) / 9,911 (B); path pairs > 1 m/s 8,787 / 7,739; air pairs 30,808 /
17,773. The p99 values match P3's offline harness on other windows (`docs/phase2_traffic.md` §7); the single-sample maxima
of 258–370 m/s² are single-sample artefacts at touchdown or at a stop-and-pivot (F3c).

### 2.5 Parking

| | A | B |
|---|---|---|
| `park` events / matched to a Phase 1 spot / unspotted | 6 / 4 / 2 | 6 / 6 / 0 |
| Spot kinds matched | hangar apron 1, ramp 2, tie-down 1 | ramp 5, tie-down 1 |
| Fixed-wing on a helipad; two aircraft on one spot | 0; 0 | 0; 0 |
| Oversize matches (span > spot capacity, "neighbours free" rule) | bizjet 28.7 m on 14.9 m | P180 14.0 m on 9.3 m; DA42 13.6 m on 6.7 m |
| Parked pose vs spot point (aircraft at their spot) | 0.8–4.3 m | 0.6–2.9 m |
| **Stale park records** (spot still held by an aircraft that left) | 1: a C172, 2.9 km away and airborne | 1: an untyped single, 517–535 m away, taxiing |
| `hangar_in` / `hangar_out` | 2 / 0 | 2 / 1 |

### 2.6 D6 — HWD traffic vs overflights

| | A | B |
|---|---|---|
| Scope at the end of each track: overflight / hwd / pending | 40 / 11 / 4 | 34 / 11 / 4 (phone 31 / 11 / 5) |
| Overflights by emitter category | A3 23, A1 10, A5 4, A2 2, none 1 | A3 21, A1 5, A4 4, A2 3, A5 1 |
| GA types tagged overflight | C72R, C152, PA24, AA5, P28R, C182, RV7, SF50, C172, E55P, CC11 (1 each) | C150, C172, P28A, C208 ×2, GLF4, CL60, C68A |
| Overflight tracks with a runway, ground or park event | 0 | 0 |
| A3–A5 tracks classified hwd | 1 (a bizjet that parked on the field — correct) | 0 |
| Aircraft with Phase 1 offline HWD events in the window → live scope hwd | 7 of 7 | 6 of 6 |
| Overflights that came within 1.5 km of the ARP below 500 ft AGL | **1** (PA24, F6) | 0 |
| hwd tracks never on the ground and never within 4 km | 0 | 0 |
| overflight → hwd upgrades / hwd → overflight | 0 / 0 | 2 / 0 |

## 3. Findings (most severe first)

**F1 — A departing aircraft keeps its parking spot (P3, `traffic.js`).** `tr.park` is released only when a track is
re-acquired after silence ("moved while silent", l. 237), removed (l. 383) or parks elsewhere (l. 427) — not when it
taxis out and takes off while transmitting. Seen in both windows: a C172 still held "FBO Ramp (north-east) ramp spot 41"
while airborne 2.9 km away (`parking.occ` still mapped the spot to it, so no other aircraft could be matched to that spot),
and an untyped single held a Green Ramp tie-down while taxiing 517–535 m away. Its card shows the **Parking row during
the take-off** (image 3). Only 2 of 6 `park` events got an `unpark` in each window.

**F2 — The altitude in the list, the 3-D labels and the card is the newest report, up to 60 s ahead of the drawn
aircraft (P4, `ui.js altText` l. 252, `app.js` labels l. 338).** In replay the display runs `lookahead_s` = 60 s behind
the stream head, but both read `tr.last.altB`. Measured on drawn airborne aircraft, once per second: the printed report
is p50 35–42 s, p90 58–59 s ahead of the display time; it differs from the reported altitude at the display time by p50
199–230 ft, p90 500–548 ft, max 793–912 ft; **> 200 ft in 49–56 % of samples** (B desktop, both phone runs; the A desktop
run predates this measure). Image 3: "−50 ft · 40 ft AGL" on a climbing aircraft. The value is also the raw readsb
`alt_baro` (pressure altitude, not QNH-corrected; A3007 on 7 Nov), so finals read "−75 ft", "−100 ft". In live mode the
lead equals the adaptive delay (up to 65 s).

**F3 — Physical plausibility violations** (all rare, all with the evidence in `out/phase2/run_*_*.json`):
- **a. Nose through a closed hangar (A, deterministic).** A single-engine piston bridged a 51-s hole between two taxi fixes on a taxi
  route and stopped between the Hangar B and C rows with its nose inside the Hangar B footprint (1–6 of 18 fuselage sample
  points, depending on the heading, which was not logged; Hangar B is drawn 4.5 m tall, height [inf]); its reported GNSS fixes are outside every footprint. It stayed so until its signal
  ended (`hangar_in`, "In hangar · Hangar B"): 66 / 149 samples. It is real behaviour (entering its T-hangar), but no door
  is modelled and no door spot exists there, so the render shows the nose through the wall (image 4). Reproduced in a
  third, type-only run.
- **b. Two taxiing aircraft pass through each other (B, both B runs; 'case B1').** In window B, for about
  6 s, an untyped high-wing single taxiing at ~2.3 m/s (4.5 kt) on a taxi route crossed a second high-wing single that was
  in phase "runup" but creeping at 0.7–2 m/s, north-east of the 28R end; centre distance down to 0.4 m; 56 / 60
  overlapping samples (1 pair). GroundPhysics only
  nudges moving bodies with a fading offset, which did not separate them.
- **c. Touchdown drawn short of the runway, then stop-and-pivot (B).** A PA46 was drawn on the ground at 79 kt
  (40.8 m/s), 37 m before the 28R threshold on the extended centreline (all 3 wheels off pavement), while its recorded
  fix there was still airborne (−50 ft baro, 74 kt); a C150 was drawn on the ground 9 m before the 28R end decelerating
  from 45 kt to under 1 kt within 1–2 s, then crawling (0.4–8 kt) with its heading swinging 306°→330°, while the
  recording had it crossing the threshold airborne at 44 kt and reporting ground only about 140 m past it. The PA46 is the "ground, phase final,
  80 kt" maximum of §2.4; the single-sample ground maxima of 258–370 m/s² (a single-engine piston's landing roll in A, a PTS1 drawn on
  the ground in phase "downwind" in B) are artefacts of the same kind at touchdown or at a stop.
- **d. Partly off pavement while slowing (B).** A C172 stopped with 1–3 wheels off pavement at (351, 22) north-east of
  the 28R end (25 / 46 still samples). Overall off-pavement rates stay at 0.007–0.28 % of ground samples.
- **e. A parked P180 with its fuselage in a building** for 1.5 s at its ramp spot (181.6, 396.7) before the placement
  moved it (15 samples, both B runs).
- Not seen in any run: airborne aircraft below the ground, ground aircraft off `site.groundY`, fixed-wing aircraft on
  helipads, two aircraft on one spot. (*Correction, fix round 2:* this list also said "teleports of HWD traffic"; the
  measure behind it missed fade cuts and absences longer than one sample, so that claim was withdrawn - see section 7.)

**F4 — Phase label lags the drawn motion on departure (P3).** The card of image 3 says "Taxiing" for an aircraft drawn
40 ft above the runway at 50 kt and +650 ft/min (the take-off happened inside a recorder hole; the back-dated label
arrives later). The same class of lag shows as "final" for an aircraft already rolling (F3c). Labels marked
"provisional" are designed to change, but these were not marked provisional.

**F5 — Type-only mode loses Mictronics-derived types (P1 relay `_finish` + `D1.apply`).** Masking removes `_mx`, and
with it the type of aircraft whose adsb.lol record has no `t` (checked in the recording: the parked A3 bizjet of window A
and an A1 aircraft report no `t`). In the type-only runs that bizjet is labelled "Aircraft" and drawn with the A3
stand-in (airliner shape, 34.3 m span; image 5) instead of its 28.7 m bizjet placeholder, 11.2 m from its spot point.
Since published packs default to type-only (D1), the artifact will show this. The type is not identity under D1, so
keeping `_mx.t` / `_mx.d` as `t` / `desc` before masking would fix it (owner/P1 decision).

**F6 — One HWD departure tagged overflight (P3 classifier; 'case F6a').** In A, a single-engine piston was first seen
by the run just after lift-off (h ≈ 0 ft AGL, 83 kt), then 4 km away climbing. The run never
saw its ground part and D6 tagged it overflight after 90 s; the "L corridor fix" rule did not fire on that first low fix
(cause not verified). The same can happen to any take-off whose ground part the app has not seen.

**F7 — Start-up transient on the tower suffix (P4, minor).** In one scan (B, 5 s after `ready`) a list row carried
"tower closed (CTAF)" although the scene tower was open: the first list render uses `ui.towerOpen` computed before the
first data-clock update (wall clock ≈ 06:56 PST). Gone from the next refresh on.

**F8 — Runway line lists a runway with nothing on it (P4 `stats.js`, cosmetic).** "28L ↑0 ↓0 (last 3 min)" appears
when the only 28L event is a hold-short or low pass.

**F9 — Display limits of this machine, not app defects.** Under SwiftShader the app renders at 0.6 fps (desktop high) to
2 fps (phone low tier); with the render loop running, aircraft move in visible jumps and the follow camera does not
converge (a follow shot of A showed the runway without the aircraft). The fly-in close-ups of fast aircraft missed
them for the same reason. These shots were not used to judge the app.

What worked as designed and was checked: D1 everywhere in the UI (0 leaks, positive control positive, 0 keys in DOM or
console), the ATC link-out (one link, no media element), tower state from the data clock (I3), the About notices, the
phone bottom sheet (the fifth view button sits in a horizontally scrollable row, CSS `overflow-x: auto`; scrolling was
not exercised), D6 for every aircraft with offline HWD events (13 of 13), no overflight
with a runway event, deterministic event counts across two runs of the same window, ground heights on `site.groundY`.

## 4. Screenshots

Committed (JPEG, ≤ 307 kB each; captions, sources and licences in `docs/phase2/SOURCES.json`; every HUD shot is from a
`--ident type-only` relay, the clean shot has no HUD, so none shows a registration or callsign). *D1: the HUD
clock is pixelated in every shot that shows aircraft, the statistics sheet's event times, latest-events list and in-view line
are pixelated, and no caption gives the scene minute or the render's minute index.*

| File | What it shows |
|---|---|
| `docs/phase2/phase2_run_1_overview_desktop.jpg` | A, desktop Overview with the full HUD (type labels, phase line, runway line, list) |
| `docs/phase2/phase2_run_2_overview_phone.jpg` | A, phone portrait Overview, bottom sheet in peek state |
| `docs/phase2/phase2_run_3_card_stale_parking_phone.jpg` | F1 + F2 + F4 in one card: "Taxiing", Parking spot 41, "−50 ft · 40 ft AGL", 50 kt, +650 ft/min |
| `docs/phase2/phase2_run_4_hangar_clipping_desktop.jpg` | F3a: a single-engine piston's nose inside Hangar B (type label masked, D1 decision (d)) |
| `docs/phase2/phase2_run_5_type_only_bizjet_standin_desktop.jpg` | F5: parked bizjet as "Aircraft" with the airliner stand-in |
| `docs/phase2/phase2_run_6_runup_pad_clean_desktop.jpg` | B, three GA placeholders on/beside a paved pad, on pavement and apart (framebuffer, credit line added) |
| `docs/phase2/phase2_run_7_atc_sheet_phone.jpg` | ATC sheet: tower open at the scene time, LiveATC link, frequencies |
| `docs/phase2/phase2_run_8_stats_sheet_phone.jpg` | Statistics sheet: runway movements, circuit median (the clock, the in-view line, the per-runway last times and the latest-events list masked, D1) |

All run images (gitignored, 140 PNGs; the full-ident desktop runs show registrations and must not be published):
`out/phase2/run_{satA,wedB}_<view>_m<n>_desktop.png`, `run_{satA_t,wedB_t}_<view>_m<n>_phone.png` and
`run_satA_t2_*_desktop.png` (`m<n>`: the run minute of the shot set; not given here, D1), where `<view>` ∈ overview, tower, green, west, final28l, overview_clean, close_{parked,taxi,
air}[_clean], card_masked, follow, plus `about`, `atc`, `stats`, `card_stalepark`, `clip_*`. Per-run data:
`out/phase2/run_<w>_<dev>.json`; console files `out/phase2/app_console_run_<w>_<dev>.json`.

## 5. Not verified / limits

- **Real devices.** Only SwiftShader was exercised; frame times, GPU memory and touch feel on a real phone are unknown.
  The 10-Hz engine stepping emulates a device rendering ≥ 10 fps; the app's own pacing (variable dt, dynamic resolution)
  was measured only in the frame-rate probe.
- **Live mode** (adsb.lol / adsb.fi polling, adaptive delay) was not run; only the relay's replay path.
- **East flow** (10L/10R) is untested: every recorded hour is west flow.
- The cause of F6 (why the corridor rule did not fire) and of F3c (which code path set ground before the threshold) was
  not traced in the code; the observations are from the drawn state and the recording.
- Hangar heights (4.5 m T-hangar) are [inf] (P2); F3a's visual depth depends on them, the footprint test does not.
- The A desktop run predates the F2 measure and the violation context logs (added to the job between runs); B desktop
  predates the context logs. The phone runs carry both.
- Positive-control and leak lists cover the window's whole hour within 8 NM; a leak string not displayed during the run
  cannot be excluded by this test beyond what the scans saw (19–27 DOM scans and 16–21 cards per run).
- LiveATC terms (Q2) and whether `www.adsb.lol` is the normal docs host remain owner questions; nothing here re-read them.
- Network use of these runs: no adsb.lol or adsb.fi request (replay from the committed recording, `--no-adsbfi`; the
  relay's adsb.lol quota log is unchanged since 11:35Z); the relay fetched the KHWD METARs of the two new hour slots
  from aviationweather.gov once each (cached in the gitignored `out/replay/wx/`); the readsb README was fetched once
  from raw.githubusercontent.com.

## 6. Review fix round 1 (2026-11-13)

The Phase 2 review raised 40 findings (traffic behaviour 12, visual / world 10, provenance 18). Fix round 1 changed the
app, relay, data tools and docs (nothing committed). Every number below was measured after the fixes, on this machine;
every image named here was looked at.

### 6.1 Re-run of the review's traffic harness (three 1-h windows, 10 Hz, the app's replay path)

The reviewer's packs (heli = 5 Nov 19Z, pat = 8 Nov 22Z, night = 5 Nov 05Z; full-ident, gitignored, `out/review_traffic/`)
through a harness that follows the app (ingest at send time, display 60 s behind, `update` + `physics.resolve` at 10 Hz).
Before = the review's numbers.

| Measure | heli before → after | pat before → after | night before → after |
|---|---|---|---|
| Visible re-placements (invisible < 5 s, reappearing > 1.5 v·gap + 5 m and > 10 m away) | 28 → 5 | 27 → 2 | 6 → 1 |
| Lift-offs of fixed-wing aircraft below 40 kt | 3 of 12 → 0 of 11 | 12 of 34 → 0 of 33 | 1 of 5 → 0 of 6 |
| On-ground stops from > 40 kt to < 8 kt within 3 s | 14 in the three windows → 0 | | |
| Ghost-parked aircraft (drawn parked > 50 m from their newest fix) | 3 → 0 | 2 → 0 | 1 → 0 |
| Airborne label on a rolling aircraft / ground label > 50 ft up / "parked" while moving (10-Hz samples) | 1,052 / 20 / 203 → 0 / 0 / 0 | 3,002 / 114 / 530 → 0 / 0 / 0 | 978 / 162 / 29 → 0 / 0 / 0 |
| Air speed above 1.15 × the reported speed + 3 m/s (samples) | 5 → 6 | 178 → 0 | 0 → 0 |
| Helicopter drawn inside a building (samples) | 12,628 → 0 | 0 → 0 | 0 → 0 |
| Fixed-wing ground samples with a wheel off the site + NAIP pavement | 801 → 786 | 197 → 265 | 2 → 1 |

The remaining re-placements (by class only: these are named hours of full-ident packs, and a type plus an hour of a
LADD / PIA-flagged aircraft is not repeated in committed docs): heli two single-engine pistons (one twice, 205-256 m),
two helicopters (145 m, 16 m) and an airliner overflight (734 m); pat a single-engine piston (39 m) and a helicopter
(184 m); night a helicopter (321 m). The pat off-pavement count rose by 68 samples: aircraft now
follow taxi routes through two places where the site pavement has holes that NAIP shows paved (around (-220, -288) and
(-516, -484)); the heli count is mostly a C172 standing at the 28R end on grass by its GNSS fixes (15-20 m off the
pavement) [*correction, fix round 2: that attribution was wrong - the body was driving on a planned route (577 of its
773 off-pavement samples had route = 1) and only one of its fixes lay on grass; it shuttled ~12 m to and fro between a
GroundPhysics seek offset and its decay. Root cause and fix in section 7*]. 289 fixed-wing samples in the heli window still have the planform inside a building footprint (aircraft
entering hangars; review residual (d)).

### 6.2 P3's harness, now strict (`node tools/traffic/replay_engine.mjs <w> --strict`)

The harness now counts fade re-placements as teleports and fails on > 6 re-placements per hour, any ghost-parked frame,
lift-off below 0.7 × the approach speed, on-ground hard stop, hop, airborne hover, helicopter inside a building, and label
contradiction.

- **Weekday (Mon 9 Nov 21Z; *correction, fix round 2:* this line said "Wed 11 Nov 19Z", but the P3 weekday pack `out/replay/pack_weekday.json.gz` covers 2026-11-09T21:00-21:59Z): RESULT ALL PLAUSIBILITY CHECKS PASSED.** 2 re-placements (an R44 on the ground 25 m, an
  untyped aircraft on downwind 339 m), 0 ghost frames, 0 slow lift-offs, 0 hard stops, 0 hops, 0 hover frames, 0 label
  contradictions. Event counts unchanged from section 2.
- **Weekend (Sun 8 Nov 20Z): RESULT FAILED** on three checks: 7 re-placements in the hour (7.1 / h, limit 6), 1 ghost-parked
  frame and 1 hop. Before fix round 1 the harness did not count re-placements; the old fade counter gave 46 cuts in the
  review's pat window. The 7 (by phase only, see 6.1): an arrival (248 m), a downwind (316 m), two take-off rolls / climb-outs of
  two aircraft (432 and 971 m; 66 and 891 m) and a landing roll (294 m). One take-off case was traced: the last taxi fix
  lies 70 m from the runway end at 13 kt and the next fix, 48 s later, 455 m down the runway at 117 kt; a taxi route plus
  a 3.9 m/s2 roll needs 62 s, so no plan within the [inf] limits fits and the body is re-placed (`planRollTo`, new in
  this round, handles the feasible cases: 1 to 2 per window). The event counts are unchanged.

### 6.3 Other checks run after the fixes

| Check | Result |
|---|---|
| `python3 -I tools/live/test_relay.py` | 20 tests OK (new: late-flag purge + forget event, case-variant / allow-list serving, two processes sharing the quota file) |
| `node tools/live/test_shim.mjs` | PASS |
| `python3 -I tools/live/test_taxigraph.py` | 9 tests OK (graph rebuilt with 23 holds: 747 nodes, 1 component, 0 unreachable holds / spots / helipads) |
| `python3 -I tools/check_airport.py` | see the bullet below |
| Planted D1 token in an untracked `docs/phase2/*.md` | found by the extended scan (then deleted) |
| Headless renders (desktop + phone, day and night) | 0 console errors / warnings in every run |

`tools/check_airport.py` after the fixes: section 8 lists the 5 NAIP-only holds (contrast 22.4-32.0, 128-203 ft from the
centreline; 0 failing). The D1 scan reads 27 ADS-B-derived files plus 190 more committed text files (taxigraph,
docs/phase2, CLAUDE.md, code, generated modules), 0 findings. The SOURCES coverage now includes `docs/phase2/` and
`js/` data files and generated modules. The RESULT line still reports FAILED, on two items, and both come from files of
the concurrent Phase 3a work (`js/aircraft/models/`, untracked, not touched by this round): its `SOURCES.json` has an
entry without `made_by` / `note` (`sf50_meta.json`), and its `pc12_meta.json` / `sf50_meta.json` carry `src` texts other
than obs / inf. The same two items failed before this round's edits.

### 6.4 Renders looked at

- Night, 20:00 PST (tower open): the MIRL rows of both runways, the PAPI / VASI and the beacon (`phase2_fix1_9`); at
  23:30 PST (tower closed) only 10R/28L is lit, dimmer (preset low), 10L/28R dark.
- Tower: the shaft on its single-storey base (`phase2_fix1_10`); the Tower view's eye now stands over the shaft.
- Ground: before / after / NAIP on one camera (`phase2_fix1_11`). Over five off-airport tiles the render / NAIP mean RGB
  went from 0.80-0.82 / 0.77-0.79 / 0.72-0.74 to 0.87-0.91 on every channel, and the mean saturation from 0.22-0.32
  (NAIP 0.14-0.25) to within 0.01-0.015 of NAIP. On the runway and taxiway points of three airfield tiles the pavement
  luminance went from 0.68-0.73 to 0.84-0.93 of NAIP.
- The business jet that was cut in half at the FBO Ramp (south) edge is in-painted away. One aircraft-like object on the
  grass near the 28R end is not in the catalogue (not on pavement) and still shows as a flat image.
- The helicopter pad complex south of 10R/28L is paved (the helicopter that the review saw "on grass" there now stands
  on a pad).
- Phone card (`phase2_fix1_12`): "Identity not shown · type-only feed", icons on screen, opaque footer.

### 6.5 Per-finding status

| # | Finding (short) | Status | What changed / evidence |
|---|---|---|---|
| 1 | Re-placement cuts are visual teleports | fixed (residual) | `motion.js` profiles and plans the body can follow; re-placements counted as teleports in both harnesses; real alpha cross-fade (`uAlpha`). 28 / 27 / 6 → 5 / 2 / 1 per h; weekend P3 still 7.1 / h (6.2). *Fix round 2: both counts covered only absences < 5 s; with any-absence counting and the fixes of section 7: 0 in all five windows* |
| 2 | Stale park record → ghost + teleport back | fixed | park released on moving > 15 m or airborne; no "parked" from first-heard on a taxiway. Ghost-parked 6 → 0 aircraft in the review windows. *Correction (fix round 2): this row said "ground loss rests at the last fix pose" - true only on aprons / helipads / hangar-door taxilanes with gs < 1 kt; elsewhere the aircraft faded out and reappeared minutes later. Fixed in fix round 2 (section 7)* |
| 3 | Take-off / T&G in a hole: brake, pivot, slow lift-off | fixed | rolling start at the fix's own speed and position, line-up at the route's runway join, VLOF from the ACD approach speed; lift-offs < 40 kt 16 → 0, hard stops 14 → 0 |
| 4 | Chord across grass and runways | fixed | route → fast route → chord only if on pavement → forced route ≤ 1.5 × → hold; roll-out + exit split. The P46T grass chord is gone |
| 5 | Ground state from unsmoothed per-fix height | fixed | debounced ground (slow fixes < 0.45 Vapp on the ground, one airborne-by-altitude fix < 250 ft held, lift-off needs ≥ 0.8 VR) |
| 6 | Live: fixed-wing hovering after reports stop | fixed | air tracks dead-reckoned straight and level, faded after 20 s; synthetic live test: hovering 0 s at a 156-s poll period |
| 7 | Helicopters: no rest pose; inside a hangar | fixed | helicopter still runs and rest poses; hidden while the rest pose is in a hangar. Helicopter-in-building samples 12,628 → 0 |
| 8 | D6 'L corridor fix' rule not implemented | fixed | an L corridor fix within R_FIELD and ≤ H_PASS sets K.hwd; synthetic corridor test: scope hwd at t = 0 |
| 9 | Phase labels lag / contradict | fixed | `drawnPhase`: the plan's phase, then the drawn ground / air state; contradictions 0 in all windows |
| 10 | Runway end from the line-up turn | fixed (app); deferred (Phase 1 `events.py`) | end from the decisive airborne fix if aligned, else ground-speed-weighted ≥ 15 kt; the pat '10L ↑1' is gone. `events.py` not changed: regenerating the frozen Phase 1 `hwd_events.json` cascades into Phase 1 docs and counts |
| 11 | Six residuals | (a) fixed, (b) fixed, (c) fixed, (d) partly, (e) not a defect, (f) fixed | (a) speed cap 1.15 × target + 3 m/s, feed-forward (pat 178 → 0); (b) TIS-B echo de-duplication (150 m / 300 ft / 10 s); (c) one stop event per still run; (d) fillets keep wingtips clear, 289 heli-window samples remain near hangar doors; (e) the tie-down row pitch is 12.15 m, so matching 8-13 m would assign the neighbour's spot; (f) ground bodies > 3 km from the ARP are not drawn |
| 12 | Relay budget consequences | fixed (docs + record mode) | the real budget behaviour is in About, the status pill (poll period from `/api/ping`) and `phase2_relay.md`; adsb.fi polls only while a client is connected, also with `--record` |
| 13 | 5 hold bars missing | fixed | `NAIP_HOLDS` measured (contrast 22-32), data + taxigraph rebuilt (23 holds), check section 8 |
| 14 | TDZ bars not drawn | fixed | `END_PAINT_OBS` tdz groups (src obs); docs corrected |
| 15 | Night: airfield invisible | fixed | MIRL on both runways (type obs, positions inf), NASR schedule (`phase2_fix1_9`) |
| 16 | Tower massing | fixed | tall part ~8 × 9 m [inf, NAIP 2022 + 2024], base 4 m; eye over the shaft (`phase2_fix1_10`) |
| 17 | Unmapped helicopter pad area | fixed | `site.js HELI_APRON_NAIP` (NAIP-segmented outline, 4 pads); not added to the Phase 1 data set |
| 18 | NAIP aircraft as flat images | fixed (residual) | catalogued aircraft in-painted in the texture; one uncatalogued object on grass remains |
| 19 | PAPI / VASI without a vertical cut-off | fixed | PAPI 4°, VASI 6° above the aim, 4° below, with a fade |
| 20 | Surface-painted holding position signs | fixed (as a documented gap) | listed under "Not drawn" in `phase2_world.md` §4 |
| 21 | Phone UI defects | fixed | sticky icons, 44-px targets, opaque footer, label clamp, no "-0 ft", "unspotted" reworded, closer phone overview (`phase2_fix1_12`) |
| 22 | Ground tone and pavement patchwork | fixed | `uNaipSat` / `uNaipBal` and NAIP-calibrated asphalt (6.4; `phase2_fix1_11`) |
| 23 | D1: identity kept after a late flag | fixed | purge from `/api/ident` and history, `forget` SSE event, test; adsb.fi v3 verified to carry `dbFlags` |
| 24 | Type-only cards claim LADD / PIA | fixed | `_masked` 'd1' / 'type-only' → `maskWhy`; card text per reason |
| 25 | Persistence vs salted masked keys | fixed | masked tracks not stored / restored; reconcile restored stale tracks |
| 26 | Static deny rules case-sensitive | fixed | allow-list + lower-cased parts + case-insensitive realpath check; tests for `/Refs/…`, `/OUT/…`, `/JS/geo.js` |
| 27 | "Broadcast" for database fields | fixed | `adsb_db` source "aggregator database"; About reworded |
| 28 | `--record` guard too loose | fixed | inside hwd3d only `refs/cache/local/` or `out/` (not `out/replay/`) |
| 29 | ATTRIBUTION not updated | fixed | rows for the taxigraph, NAIP textures, regional mosaic, fixtures, pave mask, ACD module, docs/phase2 images, AWC, IEM METARs, earcut; adsb.fi row updated; NAIP terms still not re-read (marked unverified) |
| 30 | SOURCES.json / ODbL URI | fixed | `js/world/SOURCES.json`, `js/world/tex/SOURCES.json`, `js/aircraft/SOURCES.json`; URI in `pave_naip.js`; coverage check extended |
| 31 | D1 guard scope | fixed | every committed text file scanned (taxigraph node ids, synthetic test values, numeric tokens and FAA coordinates whitelisted); planted-token test |
| 32 | Flagged types + hour in docs | fixed | `phase2_app.md` and `phase2_traffic.md` now give counts / "business jets" only |
| 33 | Unescaped pack text in About | fixed | `esc()` on desc / src; `?pack=` same-origin relative only |
| 34 | About poll claim vs real budget | fixed | About text + status pill; the quota file is merged under a lock before each request |
| 35 | Regional backdrop provenance | fixed | described as a mosaic incl. undated overviews; raw kept in `refs/cache/local/naip/` (sha256 4b6b46a9…) |
| 36 | earcut ISC notice | fixed | licence text in `js/world/earcut.js`, ATTRIBUTION software row, `requests_to_sfo3d.md` R6 |
| 37 | Plain static server binds all interfaces | fixed | `--bind 127.0.0.1` in CLAUDE.md and `package.json` |
| 38 | QA script hygiene | fixed | moved to `tools/qa/phase2_run_ref.py` (not served), output refused outside `out/` / temp |
| 39 | Docs vs code (OD1, Phase 2 status, persistence comment) | fixed | `QUALITY` high only; CLAUDE.md "in review"; comment reworded |
| 40 | Derived N-number for unregistered addresses | fixed | shown only with a known type and marked [inf] (the FAA PIA program page was not re-read) |

## 7. Review fix round 2 (2026-11-13)

The second review raised 9 findings:

| Area | Findings |
|---|---|
| Traffic | F1-F5 |
| Relay | F6, F7 |
| Phone UI | F8 |
| Docs | F9 |

Fix round 2 changed these files (nothing committed):

- the app: `js/live/{traffic,motion,ground,feed,classifier,ui}.js` and `live.css`;
- the relay: `hwd_live_server.py`;
- the checks: both teleport harnesses, a new phone-UI job (`jobs/phone_ui.mjs`), and `tools/live/test_relay.py`;
- these docs.

Every number below was measured after the fixes, on this machine (4 CPUs, SwiftShader), and every image named here was
looked at.

**Windows.** All five run at 10 Hz through the app's replay path: ingest at send time, display 60 s behind,
`update` + `physics.resolve`.

| Window | Pack | Hour (UTC) |
|---|---|---|
| heli | review | 5 Nov 19Z |
| pat | review | 8 Nov 22Z |
| night | review | 5 Nov 05Z |
| weekday | P3 | Mon 9 Nov 21Z |
| weekend | P3 | Sun 8 Nov 20Z |

The review packs are full-ident and gitignored (`out/review_traffic/`); the P3 packs are in `out/replay/`.

**Before and after.** "Before" is the fix-round-1 code measured with the *new* counting, so the two columns compare like
with like.

### 7.1 How a teleport is counted now (F1)

Fix round 1 counted a re-placement only when the drawn body was invisible for less than 5 s. A fade-out, removal and
re-creation of the same aircraft somewhere else was never counted, and neither was a hidden segment. The gate also
allowed 6 re-placements per hour.

Both harnesses now follow each aircraft by its key across *any* absence: a fade cut, a fade-out and removal, `hideSeg`,
an air hide or the hangar. The harnesses are `tools/traffic/replay_engine.mjs` and the in-app `phase2_run_job.mjs`.

- **Counted as a teleport:** the aircraft reappears more than 1.5 × speed × absence + 10 m (and more than 10 m) from
  where it vanished.
- **Not counted:** absences only outside the D6 window or simulation range. These are reported as window re-entries.
- **Engine or signal:** each teleport is attributed to one of two causes.
  - *Engine:* the fixes on either side of the absence are no more than `SIGNAL_LOSS_S` = 90 s apart [inf]. That is
    longer than any recorder hole (≤ 52.4 s) plus `seen_pos` latency.
  - *Signal:* the aircraft was not heard for longer than that and moved unseen.
- **Gates:** `teleports_engine` = 0, and `teleports_signal_hwd` (signal teleports of HWD traffic) = 0. The 6 / h
  allowance is gone.
- **Independent check:** the reviewer's scratch harness measures the same quantity (`reappJump`).

With this count, the fix-round-1 code had these teleports:

| heli | pat | night | weekday | weekend |
|---|---|---|---|---|
| 7 (5 engine + 2 signal) | 3 | 1 | 5 | 12 |

Section 6.2's "weekday: ALL PASSED" was therefore true only under the old count.

### 7.2 Root causes and what changed

**F1 / F2 — silent ground aircraft.** A ground track whose reports stopped was faded out off an apron. It then came back
wherever it was next heard. This was the main source of the long-absence teleports, and of aircraft vanishing while
moving.

- `groundLost` now keeps such an aircraft drawn (`tr.stale`, phase `no_signal`, "No signal · last position", src inf).
  - It stays at the stop point of its own braking extrapolation (`groundStop`: taxi / roll deceleration, clipped to the
    pavement).
  - It is kept for up to 30 min (`LOST_KEEP_MS`); park records keep their own rule.
  - Only aircraft more than 3 km from the ARP (not drawn anyway) are removed.
- When the aircraft is heard again, the motion continues from the drawn pose. A continuation anchor at the current target
  pose is inserted before the new fix (`anchorAt`).
- **Race with `seen_pos` latency.** Ground loss now needs `MOVING_LOST_MS` (45 s) + `LATENCY_ALLOW_MS` (30 s) [inf], so
  a report that arrives late no longer races the loss.
- A heard, moving aircraft that drives into a silent, unparked one fades the silent one. That one is evidently gone
  (`staleOverrun`, 0-1 per window).
- (*Correction, fix round 3, M1:* this was wrong on runways.
  - A silent aircraft stayed standing on the runway while other traffic landed or rolled through it, and
    `staleOverrun` faded it only after the two bodies had overlapped (margin 0).
  - Measured on the 68b7c07 engine with the final harness: `stale_on_runway_frames` pat 56, weekend 550, od3p 54;
    `stale_overlap_frames` heli 3, pat 18, weekend 78.
  - Since round 3, a silent fixed-wing aircraft on a runway continues its take-off, or brakes to the first exit it can
    make and is kept clear of the runway (`runwayCont`). A mover fades a silent aircraft before the bodies would touch
    (`staleAhead`).
  - Both gates are 0 in all seven windows; see section 8.2.)

| Window | Silent aircraft kept (`groundLostKept`) |
|---|---|
| heli | 9 |
| pat | 13 |
| night | 1 |
| weekday | 6 |
| weekend | 16 |

**F3 — OAK arrivals faded high.** An arrival whose next fix is a ground fix more than 3 km away (OAK; its runways are not
modelled) fell into the generic hole rule. That rule hid the body at 55-2,063 ft.

- A *far* transition (`farTransition`) now flies a curve to a touchdown short of the roll fix, then rolls hidden.
- A far departure waits hidden at lift-off, then flies along the next fix's track.
- Air dead-reckoning hides a fixed-wing below 5 m/s.

**F4 — ground physics shuttling on grass.**

- **Root cause.** `GroundPhysics.resolve` decided "stationary" by the body's speed, so a body driving to its seek offset
  counted as *moving*. Its offset decayed, its target swung back, and it shuttled ~12 m to and fro for a minute. In the
  heli window this was 577 of 773 off-pavement samples, with `route = 1`.
- **The fix.** A body is now stationary when its *target* rests (`restPose`), whatever its own speed. The offset is kept
  while the target rests and decays from where it is once the target moves.
- **Other changes:**
  - Off-pavement ground fixes snap to the nearest paved point within 25 m, unless that point is inside a building
    [inf].
  - Roll fixes snap to the runway axis.
  - A route reversal over its first or last 15 m is penalised, and out-and-back spurs are removed (`despur`).
  - The rest-jitter threshold is 0.3 m.
  - `grass_route_frames` was reported but not gated; it is gated now.
  - Section 6.1's attribution was corrected.

**F5 — straight air-ground chord ('ag:lin').** When no take-off or landing plan fitted, the engine drew a straight chord
between an air fix and a ground fix. Finals and lift-offs could then be misaligned with the runway. The chord is gone:

- **Near failures** (`fallbackTransition`) roll along the runway axis: touchdown at threshold + 30 m or later, then the
  exit route.
  - A take-off with no feasible plan whose ground fix is more than 30 m of taxi route from the runway is not drawn
    rolling along taxilanes at take-off speed. It fades out where it stood and fades in on its climb-out (`replaceSignal`;
    1 case, heli window). This is a re-placement after a signal loss. The teleport count does not flag it, because the
    distance fits within 1.5 × speed × absence.
    (*Correction, fix round 3, M3* - first written in iteration 2 (m8 / F8), updated after the final recheck:
    - The fade-in was not harmless. Measured on the 68b7c07 engine with the final harness: the heli case faded in 743 m
      away over grass after a 33.5-s absence, and a weekend take-off faded in 2,025 m away (`ground_air_reappear`
      heli 1, weekend 1; `teleports_signal_hwd` heli 1; section 8.4).
    - The round-2 count let both pass because it allowed the larger of the two speeds.
    - Since round 3, a take-off across a hole is reconstructed on the runway (section 8.3). When no plan fits, it is
      hidden from its last ground position until its first airborne fix and appears THERE, at its reported height (the
      owner's M3 rule; `transitionFor`, `tr.m3Log`).
    - `fallbackTransition` / `replaceSignal` is no longer reached for take-offs at HWD (`replaceSignal` heli 1 → 0).
    - The harness counts such a case as `m3_hidden_takeoffs` only when the body appears at that fix within 8 s. Any
      other ground → air re-appearance fails `ground_air_reappear`.
    - Open (final recheck F3, section 8.6): 3 take-offs are hidden although a runway is consistent with their first
      airborne fix. The owner's rule does not allow that.)
- **Air curves** (`flightCurve`) are Hermite curves unless the curvature needs more than 30° of bank at the flown speed
  [inf].
  - Then `motion.js turnFlight` builds a turn-limited Dubins CSC path at 25 / 30 / 35° of bank.
  - It has a straight final of 300 m (600 m for jets) and a straight initial climb-out of 500 m (1,500 m for jets, and at
    most 0.4 × the distance) [inf].
- **Contacts before the threshold** that report only an altitude stay airborne.
- **Slow runway contacts** (< 0.7 × Vapp on the runway) are on the ground.
- **Implausible air fixes** are rejected. These are fixes whose implied acceleration exceeds 2 g over 2-20 s; three
  agreeing fixes override the rejection, and repeated copies of a rejected report are ignored.
- **New measures in the harness:**
  - `transition_linear` (INFO).
  - The gate `misaligned_transitions`: a lift-off or touchdown more than 15° off the runway heading, measured 2-12 s
    around it, within 2.5 km of the field.

**F6 — `--record` guard.** The guard lower-cased the path, so `Refs/Cache/Local/rec` passed on a case-sensitive file
system, and that directory is not gitignored. `record_dir_check` now checks the real path case-sensitively:

- Inside hwd3d it allows only `refs/cache/local/…` or `out/…`, not `out/replay/…`.
- It then requires `git check-ignore -q --no-index` to report a would-be recording file as ignored.
- Outside a work tree the directory is allowed. Without git, only the path rule applies.

**F7 — late-flag forget reached only open SSE streams, and only the last event.**

- The Hub keeps every forget event for 10 min, with the seq at which each key was first published.
- `/api/adsb?since=<seq>` adds `"forget": [keys]` for the events after `since` whose key the client had already seen.
- The SSE loop sends every pending event.
- `feed.js` polls with `?since=`.
- `traffic.forget` marks the track `maskWhy: 'd1'`.

**F8 — phone.** Several controls were smaller than 44 px (the sheet grab was 34 px). The view row also ran off the right
edge under the icons.

- The view buttons now wrap onto two rows.
- Icons, grab, stats line (one `#statsbtn` button), search and card actions are at least 44 px.
- The credit line and the pop-up sheets sit below the second view row.

**F9 — stale docs and image caption.**

- Image 3's caption now marks the pre-fix false "IDENTITY WITHHELD - LADD / PIA" header (`docs/phase2/SOURCES.json`).
- These places were corrected in place, marked *correction, fix round 2*:
  - the teleport row of 2.1 (after line 67);
  - the "not seen" list of section 3 (e);
  - the attribution in 6.1;
  - rows 1 and 2 of 6.5;
  - the weekday window in 6.2.
- `phase2_traffic.md`, `phase2_relay.md`, `phase2_app.md`, `phase2_fork_map.md` and `CLAUDE.md` describe the new
  behaviour.

### 7.3 P3's harness, strict (`node tools/traffic/replay_engine.mjs <w> --strict`)

(*Note, fix round 3:* these are the round-2 numbers of the round-2 harness.
- The same engine (68b7c07) measured with the final harness, next to the final engine, is in section 8.4.
- The per-iteration tables of round 3 are in 8.8.3, 9.3 and `phase2_traffic.md` §7.)

| Check (10-Hz samples unless stated) | heli | pat | night | weekday | weekend |
|---|---|---|---|---|---|
| Teleports, engine + signal | 7 → **0** | 3 → **0** | 1 → **0** | 5 → **0** | 12 → **0** |
| Window re-entries | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Ghost-parked frames | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → **0** |
| Slow lift-offs / hard stops / air hover / heli in building / label contradictions | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Hops | 0 → 0 | 1 → **1** | 0 → 0 | 0 → 0 | 1 → **0** |
| Route samples with a wheel on grass (`grass_route_frames`) | 579 → **9** | 141 → **58** | 1 → **1** | 1 → **5** | 110 → **74** |
| Misaligned lift-offs / touchdowns (> 15°) | 3 → **0** | 0 → 0 | 0 → 0 | 1 → **2** | 4 → **1** |
| Straight air-ground chords (`transition_linear`, INFO) | 23 → 0 | 20 → 0 | 10 → 0 | 16 → 0 | 26 → 0 |
| Fixed-wing ground samples off pavement (site + NAIP) | 786 → 42 | 376 → 99 | 1 → 1 | 57 → 37 | 845 → 143 |
| Fixed-wing in a building footprint | 19 → 0 | 0 → 0 | 0 → 0 | 2 → 2 | 29 → 29 |
| Ground planform overlaps, one body stopped (frames / pairs) | 0 → 3 / 1 | 8 / 1 → 24 / 2 | 0 → 0 | 0 → 0 | 75 / 1 → 78 / 2 |
| **RESULT** | FAIL → **FAIL** (grass 9) | FAIL → **FAIL** (hop 1, grass 58) | FAIL → **FAIL** (grass 1) | FAIL → **FAIL** (grass 5, misaligned 2) | FAIL → **FAIL** (grass 74, misaligned 1) |

The fixed-wing ground-sample denominator grew: heli 173,126 → 237,456 and weekend 227,715 → 310,934. Silent aircraft are
now drawn, so they are sampled.

**Event counts against the offline classifier.** Weekend take-offs were 7 live against 9 offline, the same as before.
There is one new difference, not traced in this round (*traced in round 3 iteration 2: one C172 take-off emitted twice,
15 min apart - fixed, section 8.8.2 F10*):

| Window | Event | Live before → after | Offline |
|---|---|---|---|
| Weekday | Touch-and-go | 13 → 13 | 14 |
| Weekday | Take-off | 6 → **7** | 6 |
| Weekend | Touch-and-go | 24 → 24 | 25 |
| Weekend | Full-stop landing | 9 → 10 | 10 |
| Weekend | Low pass | 18 → 18 | 15 |

Scope-HWD events fell: weekday 22 → 18, weekend 36 → 30. Unpark events fell too (weekday 9 → 7). This is consistent with
fewer remove-and-re-create cycles [inf].

### 7.4 The reviewer's scratch harness, re-run on its three windows

The script is `recheck/harness2.mjs`, a scratch file of the review that is not in the repo. Its "before" is the review's
own measurement of the fix-round-1 code.

| Measure | heli | pat | night |
|---|---|---|---|
| Re-appearance jumps after any absence (`reappJump`) | 7 → **0** | 3 → **0** | 1 → **0** |
| Cuts started / jumps | 5 / 5 → **0 / 0** | 2 / 2 → **0 / 0** | 1 / 1 → **0 / 0** |
| Vanished while moving, not fading (`vanishMoving`) | 8 → 2 | 9 → 1 | 9 → 1 |
| Height of those vanishes | 76-2,063 ft → 7-8 ft | 55-408 ft (+ 1 on the ground) → 5 ft | 1-775 ft → 5 ft |
| Fixed-wing samples off pavement (`fw_off`) | 786 → 42 | 265 → 99 | 1 → 1 |
| Fixed-wing in a building footprint (`g_in_bld`) | 289 → 179 | 0 → 0 | 0 → 0 |
| Air speed > 1.25 × reported + 10 kt (`a_overspeed`) | 6 → 0 | 0 → 0 | 0 → 0 |
| Air crab > 15° (`a_crab15`) | 478 → 0 | 103 → 0 | 0 → 0 |
| Ground body moving backwards (`g_back`) | 56 → 47 | 37 → 12 | 42 → 23 |
| Ground planform overlaps (`ovl_g`) | 0 → 3 | 8 → 24 | 0 → 0 |
| Phase-label contradictions / stale park poses | 0 / 0 → 0 / 0 | 0 / 0 → 0 / 0 | 0 / 0 → 0 / 0 |

The remaining `vanishMoving` cases are all jet arrivals to OAK. They now go out of sight at touchdown at 5-8 ft, where the
hidden far roll begins. Before, 19 of 26 vanished above 100 ft.

`g_in_bld` counts fixed-wing aircraft taxiing into hangar footprints (residual (d) of fix round 1). P3's own measure, which
excludes hangar-door spots, gives 0 in this window.

### 7.5 Other checks

| Check | Result |
|---|---|
| `python3 tools/live/test_relay.py` | 22 tests OK. New: `test_forget_reaches_pollers_and_every_pending_event`, `test_record_dir_case_sensitive_and_git_ignored` |
| `node tools/live/test_shim.mjs` | PASS |
| `hwd_live_server.py --replay rec_pack --record Refs/Cache/Local/rec` | refused, exit 1, no `Refs/` directory created |
| `feed.js` poll with a mocked `fetch` | requests `api/adsb`, then `api/adsb?since=5`; the forget list applied; seq 7 |
| Spawned replay relay (scratch job), `api/adsb?since=<seq>` and `?since=abc` | both answer the snapshot (200), 0 console errors |
| `MOBILE=1 RELAY=none node livetest.mjs jobs/phone_ui.mjs` | 53 controls in the default, sheet-open and card-open states: 0 smaller than 44 px, 0 off-screen, 0 covered; page scroll width = viewport; 0 console errors |
| Synthetic late flag in the strict harness (`d1_late_flag_forget`) | masked, `maskWhy` 'd1', no registration: 0 failures in all five windows |
| `node --check` on every edited JS file | OK |
| In-app run `phase2_run_job.mjs`, desktop, 8 min of the weekend hour (20:00Z), spawned relay with `--ident type-only` | **Teleports:** none counted.<br>**D1:** 53 tracks, all type-only; 0 leak or key hits.<br>**Pavement:** 42 of 19,680 fixed-wing ground samples off pavement, 34 of them on a route; 0 in buildings; 0 planform overlaps.<br>**Console:** 0 errors.<br>**Images:** overview and West Hangars looked at. |

### 7.6 Images (looked at)

- `phase2_fix2_13_phone_view_row.jpg`: the phone top bar. The five view buttons wrap onto two rows, clear of the 44-px
  icons; the credit line sits below them.
- `phase2_fix2_14_card_no_signal_phone.jpg`: a silent aircraft's card. It reads "No signal · last position", with the
  inf marker and "last signal N min ago" (the minutes pixelated, D1).
- `phase2_fix2_15_no_signal_taxiway_phone.jpg`: a silent single-engine aircraft drawn on the taxiway by a hold bar,
  where its signal stopped. With the fix-round-1 code such an aircraft faded out there. A helicopter is in the
  foreground.
- All three are type-only (D1); their notices are in `docs/phase2/SOURCES.json`.
- `phase2_run_3_card_stale_parking_phone.jpg` is kept as a record of the pre-fix state, and is captioned as such.

### 7.7 Per-finding status

| # | Finding | Status | Evidence |
|---|---|---|---|
| F1 | Teleports: re-placements after absences > 5 s uncounted; 6 / h gate; docs :67 / :223 | fixed | any-absence count in both harnesses; teleports 7 / 3 / 1 / 5 / 12 → 0 / 0 / 0 / 0 / 0; reviewer `reappJump` 7 / 3 / 1 → 0; gate 0; docs corrected |
| F2 | Silent aircraft vanish off aprons; race with `seen_pos` latency; doc :392 | fixed | kept as `no_signal` [inf] for 30 min; latency allowance 30 s; continuation anchors; images 14 / 15; 6.5 row 2 corrected. *Correction (fix round 3): not on runways. A silent aircraft was kept standing on the runway while others landed through it (M1); fixed in round 3, section 8.2* |
| F3 | OAK arrivals fade at 125-459 ft | fixed | far transitions; remaining vanishes at 5-8 ft (touchdown), before 76-2,063 ft |
| F4 | GroundPhysics seek / decay oscillation; `grass_route_frames` not gated; §6 attribution | fixed (root cause); residual open | stationary by target rest state; pavement snap; gated; route-on-grass 579 / 141 / 1 / 1 / 110 → 9 / 58 / 1 / 5 / 74 (the gate still fails); attribution corrected |
| F5 | 'ag:lin' straight chord; misaligned finals; transitions not counted | fixed (root cause); residual open | no chord (`transition_linear` 0 in all windows); turn-limited aligned finals; misaligned 3 / 0 / 0 / 1 / 4 → 0 / 0 / 0 / 2 / 1 (gated, still fails). *Correction (fix round 3): the take-off fallback of 7.2 F5 faded in over grass (M3); replaced in round 3, section 8.2. Misaligned transitions are 0 in all seven windows since round 3 (8.4)* |
| F6 | `--record` guard lower-cases paths | fixed | case-sensitive real-path rule + `git check-ignore`; test; CLI probe refused |
| F7 | Forget only via SSE, only the last event, no `maskWhy` | fixed | `?since` forget for pollers, pending event list, `maskWhy` 'd1'; relay test + harness check |
| F8 | Phone targets < 44 px; view row off-screen / covered | fixed | wrapped view row, 44-px controls; `jobs/phone_ui.mjs` 53 / 0 |
| F9 | Stale docs / image caption | fixed | run_3 re-captioned; 2.1, 3 (e), 6.1, 6.2, 6.5 corrected |

### 7.8 Residuals and limits (not verified)

**Strict harness still fails.** `--strict` fails in all five windows:

- route samples on grass: 1-74 per hour (≤ 7.4 s of drawn time);
- 1 hop in pat (a single-engine piston, 54 m, 0 ft: a ground / air flip at lift-off);
- 3 misaligned transitions: two lift-offs in the weekday window (25° and 67°) and a touchdown in the weekend window
  (18°).

**Where the grass samples cluster**, as 50-m cells (x, z):

| Window | Cells |
|---|---|
| pat | (-500, -500), (-200, -300) |
| weekday | (-250, -300) to (-350, -350) |
| weekend | (650, 550), (200, 300), (100, 250) |
| heli | (-50, -200) |

None of these residuals was traced to a root cause in this round. (*Round 3 traced them to gaps of the NAIP-derived
pavement mask - corners without their fillet, 1-2-m notches at pavement edges - see `phase2_traffic.md` §7; the counts
are unchanged in round 3 iteration 2, section 8.8.4.*)

**Ground planform overlaps rose.** With one body stopped they rose in pat (8 → 24 frames, 2 pairs; one pair is a
run-up aircraft and a hold-short aircraft 9.7 m apart at 28R) and heli (0 → 3). They are reported but not gated.

(*Correction, fix round 3, M1 / m4:*
- Since round 3 these overlaps are gated at 0: `ground_overlap_frames` (a moving body against a parked, resting or
  silent one) and `stale_overlap_frames`.
- Much of the weekend's 78 frames, and the heli 3, were moving aircraft driving through silent ones (M1).
- Measured with the final harness: 68b7c07 heli 3, pat 24, weekend 78 frames; final engine pat 6 (a pair whose reported
  positions are about 9 m apart), 0 elsewhere (section 8.4).
- One moving-vs-stationary overlap outside the gates remains (final recheck F9, section 8.6).)

**The new event difference is not traced:** weekday take-offs, 7 live against 6 offline. (*Traced and fixed in round 3
iteration 2, section 8.8.2 F10: the live classifier emitted one C172 take-off twice; now 6 against 6.*)

**Not run:**

- Live mode (adsb.lol / adsb.fi) was not run in this round. The `?since` path was exercised against the replay relay and
  a mocked `fetch`, not against a real late flag in live traffic.
- No real phone was used. The phone check is Chromium at 390 × 844, DPR 1, with touch emulation.

**Inferred, not sourced** [inf]:

- the 90-s signal-loss split;
- the 30-s latency allowance;
- the 30-min silent keep;
- the 25-m pavement snap;
- the bank limits and the final / climb-out lengths;
- the 2-g fix rejection.

**In-app teleport counter.** The run's JSON has no `teleports` key, because the counter keys were created only on the
first count; they are now initialised to 0. The counter was not shown to fire on a planted case.

**In-app re-placement cuts.** The in-app engine logged 59 re-placement cuts in 8 min (68 air-error triggers). The offline
harness logs 5-9 per hour, and round-1 in-app runs logged 98-118 in 12.5 min.

- The relay replays the whole Bay Area recording (53 tracks) where the P3 pack holds fewer.
- Neither harness counted a teleport, so these are probably tracks outside the drawn window [inf]. This was not
  traced.

**OAK.** OAK's runways are not modelled. Far arrivals and departures are drawn up to touchdown and from lift-off only.

**Teleport definition.** A disappearance followed by a reappearance within 1.5 × speed × absence + 10 m is not counted.
This is the same rule as the reviewer's `reappJump`, and the hidden take-off of 7.2 F5 passes under it.
(*Correction, fix round 3:* the rule has changed since.
- A ground → air re-appearance is allowed only the distance at the speed the body had *before* it vanished.
- A re-placement fade counts as an absence (iteration 3).
- A declared M3 appearance must be at its fix.
- Under the final count, the 68b7c07 hidden take-off of 7.2 F5 is a signal teleport (heli 1, section 8.4).)

## 8. Review fix round 3 (2026-11-13 to 2026-11-14)

The third review (the recheck of fix round 2) raised three major findings (M1-M3) and five minor ones (m4-m8). Round 3
fixed them and was then rechecked three times:

| Pass | Findings | Record |
|---|---|---|
| Round 3, first fixes | M1-M3, m4-m8 | `phase2_traffic.md` §4 / §7 "Fix round 3", `phase2_relay.md` (m6), `phase2_app.md` §9 (m7) |
| Recheck → iteration 2 | F1-F3 major, F4-F10 minor | 8.8 below; `phase2_traffic.md` §7 "Iteration 2 results" |
| Second recheck → iteration 3 | F1 major, F2-F8 minor | section 9; `phase2_traffic.md` §7 "Iteration 3 results" |
| Final recheck | F1 major, F2-F9 minor | **open**, 8.6 |

Round 3 is not accepted. Its code is in the WIP checkpoints b0d55c1, 47271d1 and 62fc2f8; the last one holds the final
engine measured here. Round 3 changed mainly `js/live/traffic.js` (the motion engine), `classifier.js`, `feed.js`, `ui.js`, `app.js` and `live.css`; the relay
(`hwd_live_server.py`, m6) and its tests; the strict harness `tools/traffic/replay_engine.mjs`; the pavement mask
(`tools/traffic/build_pave_mask.py` → `js/aircraft/pave_naip.js`); the new job `jobs/horizon.mjs`; and these docs.

This section is the summary of the whole round. Every count and measurement in 8.2-8.5 comes from runs made for this
section on this machine (4 CPUs, Node 22); the constants are read from the code. The findings of the final recheck in
8.6 are quoted from its report, and marked where I re-measured them.

### 8.1 Method

**Windows.** Seven windows, all 10 Hz, deterministic:

| Window | Pack |
|---|---|
| heli, pat, night | the reviewer's packs (full identity, gitignored, `out/review_traffic/`); hours as in section 7 |
| weekday, weekend | P3's packs (`out/replay/`); hours as in section 7 |
| od3s, od3p | two local type-only packs around OD3 case S (SF50 take-off) and OD3 case P (PC-12 landing), built by `tools/live/build_replay.py` into `out/od3/packs/` (gitignored). Their times are not given here (D1). *All seven packs were lost with a container and rebuilt type-only (2026-12-21): `build_replay.py --pack harness` and `tools/video/build_jobs.mjs`; table 15.4 is reproduced in every cell, `docs/phase3_video.md` section 19* |

**Harness.** `node tools/traffic/replay_engine.mjs <w> --strict --pack <pack>`.

- Since iteration 3 it reads the opening burst as `app.js` does (`--open app`, the default). Before that, every gate was
  blind to what the app draws in its first minute.
- It now has 39 gates, all with limit 0 [inf]. Round 3 added 28 of them:
  - *iteration 1 (M1-M3, m4, m5):* `stale_on_runway_frames`, `stale_overlap_frames`, `fast_off_runway_frames`,
    `landing_roll_speed_rise`, `liftoff_off_runway`, `touchdown_off_runway`, `ground_air_reappear`,
    `ground_overlap_frames`, `fw_in_building_frames`, `taxi_label_fast_frames`;
  - *iteration 2:* `off_reports_samples`, `air_overspeed_samples`, `air_climb_samples`, `low_air_off_runway_frames`,
    `air_pair_close_frames`, the planted cases `planted_reappear` / `planted_low_air_box`, and five label gates inside
    `label_contradictions`;
  - *iteration 3:* `air_float_runway_frames`, `recon_substall_samples`, `air_substall_samples`, `label_vertical_sense`,
    `label_base_aligned`, `label_taxi_stopped`, `label_roll_flicker`, `tg_no_contact`, `m3_hidden_runway_consistent`,
    `planted_open_burst`.
- Each gate is defined in the harness header and in 8.8.1 / 9.1.

**Before and after** (8.4):

- *Before* is the committed fix-round-2 engine. I took `js/`, `data/` and `tools/` of 68b7c07 with `git archive`, into
  a scratch directory, and ran it through the **final** harness.
- *After* is a snapshot of the working tree. Its engine and harness files are identical to commit 62fc2f8
  (`js/live/traffic.js` sha256 `8becc281…`).
- 68b7c07 has no `traffic.spd(tr)`, which two gates read for their reference speeds and climb rates. The scratch copy of
  the harness therefore got a shim: the current speed tables (`speedsOf`), with the current per-aircraft scaling to the
  slowest airborne fix ≥ 150 ft and > 20 kt. The current engine also requires `alt_baro` and `alt_geom` to agree within
  200 ft for that fix; the shim cannot check this, because 68b7c07 does not store `alt_geom`.
- Two gates read engine fields that 68b7c07 does not have: the reconstruction target and `tr.m3Log`. Their before
  column reads n/a.
- The per-iteration before → after tables of the fixers (each measured with that iteration's harness) stay in 8.8.3,
  9.3 and `phase2_traffic.md` §7. I did not re-run them.

**D1.**

- Cases are named by window, ICAO type and an anonymous label ("case A"). No time of an aircraft's event is given.
- An aircraft flagged LADD / PIA is named by class only. I checked locally, against the full-identity packs (types and
  counts only), that every type named here next to one of the five dated windows (heli, pat, night, weekday, weekend)
  belongs to unflagged aircraft. The OD3 windows are not dated here. Every other aircraft is named by class only. Sections 8.8 and 9
  were changed to match.

### 8.2 The third review's findings and their status

Gate counts are 68b7c07 → final (8.4).

**M1 - silent aircraft left standing on a runway.** Others landed through it. *Fixed.*

- What changed (`runwayCont` / `planRunwayCont`): a silent fixed-wing aircraft on a runway continues its take-off, or
  brakes on the centreline (≤ 2 m/s² for GA, 2.5 for others) to the first exit it can make and rolls clear of the
  runway.
- Since iteration 3, a silent aircraft last heard low on final continues its landing to an exit (`airLandCont`).
- A moving aircraft fades a silent one *before* their bodies would touch (`staleAhead`).
- Evidence: `stale_on_runway_frames` pat 56, weekend 550, od3p 54 → 0; `stale_overlap_frames` heli 3, pat 18,
  weekend 78 → 0.

**M2 - landing roll re-routed through the taxi graph onto the other runway.** *Fixed.*

- What changed (`rollExitRoute`): the roll stays on its own runway's centreline to an exit. Taxi routes avoid runway
  links (× 8 cost). `rollParts` holds and brakes so that the roll fits the hole.
- The body no longer speeds up on a roll to close a gap.
- Evidence: `fast_off_runway_frames` pat 58, weekday 39 → 0; `landing_roll_speed_rise` 946 / 2,292 / 513 / 1,121 /
  1,305 / 0 / 112 → 0.

**M3 - take-off / landing across recorder holes; a hidden take-off faded in over grass.** *Fixed, with residuals.*

- What changed: take-offs and landings are reconstructed on the runway from type performance (8.3). A take-off that
  cannot be timed is hidden until its first airborne fix (the owner's rule).
- Evidence: `ground_air_reappear` heli 1, weekend 1 → 0; `teleports_signal_hwd` heli 1 → 0; `misaligned_transitions`
  weekday 2, weekend 1 → 0.
- Residuals: the touch-and-go reconstruction (final recheck F1). Three hidden take-offs whose runway is consistent
  (F3: `m3_hidden_runway_consistent` heli 2, weekend 1).

**m4 - ground overlaps; wings in buildings.** *Partly fixed.*

- What changed:
  - `routeBlock` routes around parked, resting and silent aircraft; `staleAhead` (M1).
  - Iteration 2: the building test also samples the wing / tail outline.
  - Iteration 3: each taxi link carries its building clearance, and a too-narrow link is penalised 400 m. A slow body
    with a wing over a hangar footprint is faded as being in its door.
- Evidence: `ground_overlap_frames` heli 3, pat 24, weekend 78 → 0 / **6** / 0; `fw_in_building_frames` heli 179,
  weekday 2, weekend 225, od3p 30 → **11 / 2 / 57 / 11**.

**m5 - fast fixes flagged on the ground.** *Fixed, with a residual.*

- What changed:
  - Such a fix is drawn on the centreline of the runway it follows (within 60 m), or flying low at ≥ 0.8 VR.
  - A taxi label is never shown above 35 kt.
  - Iteration 3: a ground fix at ≥ 0.9 VR beside the runway is airborne. The counter `fastOffAir` reads weekday 8,
    weekend 4.
- Evidence: `taxi_label_fast_frames` 0 / 4 / 8 / 52 / 12 / 7 / 1 → 0.
- Residual: weekday C152 case A (final recheck F4).

**m6 - late flag lost on reconnects, pauses and old publications (relay).** *Fixed.*

- What changed:
  - SSE ids, with `Last-Event-ID` / `?since=` answered by the forget events since then.
  - `forget_horizon` when they have expired.
  - A seq base per relay process, and first publications kept for 24 h (`phase2_relay.md`).
  - `app.js` passes `onHorizon` (iteration 2).
- Evidence: `python3 -I -B tools/live/test_relay.py` 26 tests OK (re-run). `jobs/horizon.mjs` PASS in iteration 2 (not
  re-run here).

**m7 - altitude display.** The list, labels and card showed the raw `alt_baro` from a fix up to 60 s ahead.
*Fixed, with a residual.*

- What changed:
  - One value per aircraft (`phase2_app.md` §9).
  - Iteration 2: the drawn height, a single source.
  - Iteration 3: the height above the ground or runway below 300 ft.
- Evidence: the reviewer's probe in iterations 2-3 (`phase2_app.md` §10; not re-run here).
- Residual: final recheck F7 (the method tooltip).

**m8 - docs that overstated or no longer matched the code.** *Fixed in this section.*

- What changed: corrected in place in iteration 2 (7.2 F5, 7.3, 7.8, `phase2_traffic.md` §4 / §7). Corrected again
  here, for what was still wrong: 7.2 F1 / F2 and F5, 7.7, 7.8, 9.2 F3, 9.4.

### 8.3 Take-off and landing reconstruction across recorder holes (OD3)

The recorder heard ~14 s of every minute. A take-off or landing usually falls in a ~46-s hole between a ground fix and
an airborne fix. The engine draws it from the fixes on both sides (`traffic.js transitionFor`).

**Take-off** (`planTakeoff`, `departureRunway`, `takeoffAir`):

1. **Runway.** An aircraft already on a runway and aligned takes that one. Otherwise the engine takes the runway end
   most consistent with the first airborne fix: its track within 150° of the runway heading, its offset from the
   extended centreline for the distance flown, near the aircraft, in the current flow [inf weights].
2. **Ground part.**
   - Taxi to a line-up point that leaves the table roll × 1.1 + 40 m of runway ahead. This is the runway end or an
     intersection.
   - Pivot onto the centreline and wait lined up for ≤ 30 s.
   - Roll from rest on the centreline at one constant acceleration VR² / (2 × ground roll).
3. **Lift-off.** At VR, ≥ 30 m before the runway end. When the first airborne fix lies on the climb-out, the lift-off is
   also far enough before it to climb to its height at twice the type's climb rate, plus 30 m.
4. **Climb-out.**
   - A straight on the runway heading of 400 m (jets 800 m), then a bank-limited join to the fix (`flightCurve`).
   - The climb starts level at the wheels and rises monotonically.
   - The aircraft accelerates after lift-off no harder than it rolled (≤ 2.5 m/s²).
   - Its mean climb is ≤ 2 × the type's take-off climb, or 1.25 × the reported one.
   - Its speed is 0.75-1.2 × the reported speed.
5. **Timing.**
   - The plan is timed backwards from the first airborne fix.
   - It tries an option ladder in this order: the table acceleration, 1.15 ×, 1.3 ×; climb-out straights of 250 m, then
     150 m; 1.6 ×; a 25-kt taxi with a climb-out at ≤ 1.3 × the reported speed; 2.0 ×.
   - Spare time goes to the ground: a longer wait, or a slower taxi.
   - A rolling start (seen mid-roll, or a touch-and-go) lifts off at its own speed. An aircraft at ≥ 0.9 VR is never
     stopped and launched again.
6. **No option fits** (the owner's M3 rule). The aircraft is hidden from its last ground position until its first
   airborne fix, and appears there at its reported height. `tr.m3Log` records where; the harness checks that the body
   appears within 60 m (plus what it flew) within 8 s, or counts a teleport.

**Landing** (`planLanding`):

1. **Runway.** The runway aligned with the approach fix (≤ 150 m off its axis), else the runway beside the ground fix in
   the current flow.
2. **Touchdown.**
   - In the touchdown zone, never before the landing threshold (displaced thresholds from `data/hwd_airport.js`).
   - At least 60 m before a ground fix that is still on the runway.
   - From an approach fix below 100 ft, where a 3.5° path plus a 2.5-s flare ends, with 4.5 % of the speed bled off in
     the flare.
3. **Time split** (iteration 3).
   - Candidate touchdown points: the touchdown zone, then 25-m steps to 10 m past the threshold and on to twice the zone
     distance.
   - The approach takes between L / (1.1 × the faster speed) and L / `airFloor`.
   - `airFloor` = max(vmin, min(VR, 0.97 × the reported speed)): never slower than about 1.1 × the stall speed, unless
     the aircraft was observed slower.
   - The sampled air curve stays ≥ 0.93 × that floor. The ground part takes the rest of the hole, within its drivable
     time.
4. **Roll-out.**
   - One constant deceleration when it fits; otherwise braking parts of ≤ 2.5 m/s². Firm braking only when nothing
     else fits.
   - The roll follows its own runway to an exit (M2).
   - When the next fix back-taxis: roll-out, a U-turn on the runway, back-taxi.
   - A straight final of 400 m (jets 800 m) is kept.
5. **Far landings** (OAK / SFO, no pavement model) touch down earlier instead of flying slower. Their roll is hidden.

**Unseen touch-and-go across an air hole** (`touchGoFor` / `planTouchGo`, iteration 3).

- Two airborne fixes lined up with one runway, whose air curve would be flown below the floor, or that the classifier
  calls a touch-and-go: approach, touchdown, roll, lift-off, climb-out.
- 10 such plans in the seven windows (counter `touchGoPlans`: pat 1, weekday 4, weekend 5).
- **The final recheck found all 10 physically implausible** (8.6 F1).

**Constants and their basis:**

| Quantity | Value | Basis |
|---|---|---|
| VR | 0.85 × the FAA ACD approach speed (≈ 1.1 × the landing stall speed) | the ACD approach speed is 1.3 × Vso [recalled, not re-read: inf]; factor [inf] |
| VR, SF50 | 85 KIAS | Cirrus SF50 AFM P/N 31452-001 Rev 4, "VR 80-90 KIAS" (`tools/models/sf50/SF50_FACTS.md` S5) [obs range; the mid value is inf] |
| Ground roll, SF50 | 621 m (2,036 ft) | same AFM, SL ISA, 6,000 lb [obs; the weight is inf]; 1,483-2,231 ft over 5,000-6,000 lb and -20 to +20 °C [obs] |
| Ground roll, classes | single high-wing 290 m; low-wing 300; twin 340; turboprop 450; turboprop twin 600; light jet 750; business jet 1,000; airliner 1,700; other 250 | C172S POH 960 ft [recalled, not re-read: inf]; all others [inf] (`PERF_CLS`) |
| Take-off climb | SF50 1,892 ft/min; classes 3.0-12 m/s | SF50 AFM [obs]; classes [inf] |
| Roll acceleration ladder | 1, 1.15, 1.3, 1.6, 2.0 × the table | [inf]: a lighter aircraft rolls shorter (SF50 1,483 vs 2,036 ft = 1.37 × [obs]); wind, weight and density altitude are not modelled |
| Line-up | runway ahead ≥ roll × 1.1 + 40 m; wait ≤ 30 s | [inf] |
| Lift-off margin | ≥ 30 m before the runway end | [inf] |
| Climb-out | straight 400 / 250 / 150 m (jets 800 m); acceleration ≤ 2.5 m/s²; speed 0.75-1.2 (1.3) × reported; mean climb ≤ 2 × type | [inf] |
| Touchdown zone | 150 m past the landing threshold (pistons), 200 m (turboprops), 300 m (jets) | the aiming-point marking is 1,020 ft past the threshold (FAA AC 150/5340-1M) [obs]; light aircraft touch down before it [inf] |
| Approach floor | `airFloor` as above; curve ≥ 0.93 × floor; ≥ L / (1.1 × faster speed) | [inf] |
| Low approach fix (< 100 ft) | 3.5° path + 2.5-s flare, 4.5 % speed bleed | [inf] |
| Roll-out braking | ≤ 2.5 m/s²; firm 3.6 (jets, turboprops) / 3.0 (pistons) | [inf] |
| U-turn | half circle as wide as the runway allows, wheels ≥ 1.5 m inside the edge, ≥ 30 m straight back | [inf] |
| Pattern side / TPA (silent touch-and-go continuation) | 28L / 10L left, 28R / 10R right; 600 ft AGL (800 ft for 10L/28R) | FAA NASR + Chart Supplement, `data/hwd_airport.json` [obs]; jets 1,500 ft [inf] |

**Inferred marking.** Every reconstructed sample is drawn state, not data:

- the target carries `recon`;
- the phase shown is a drawn-state phase with `src: 'inf'` and `provisional`, so the list and card show the inf marker;
- the altitude method reads `drawn` [inf].

In the OD3 traces (`pos_src`), 4,538 of 5,700 samples of case S and 2,932 of 3,900 of case P are inferred: farther than
2 s from a fix, or reconstructed.

**The OD3 cases, re-traced on the final engine.** These are my runs of the fixer's trace script, on the snapshot, with
the output in a scratch directory; 1-Hz rows, local only. In the script's final form a comment had swallowed the
ingest call, so it did not parse; I repaired that first. The `out/od3/trace_case_{S,P}` files predate the final
engine, and I did not overwrite them.

- **Case S (SF50 take-off).**
  - It lines up at the 28L end, waits ~9 s, rolls from rest on the centreline (offset 0 m) and lifts off 477 m down 28L
    at 85.5 kt, with 1,258 m left. The mean roll acceleration is 2.0 m/s²: the 1.3 × rung of the ladder on the
    AFM-derived 1.54 m/s², and inside the AFM's 452-680-m range.
  - It climbs from level with no height drop (0 → 63 ft in 8 s) to its first airborne fix at ~112 kt.
  - 0 samples off pavement or on grass.
  - The trace's own "roll start" (by phase label) now reads 8.4 kt at 4.5 m, where the fixer's trace read "from rest".
    The motion is unchanged. The phase line shows 'Lined up' for the first 2 s of the roll (3.5-7.6 kt): this is the
    2-s hold on a change into a roll label of iteration 3.
- **Case P (PC-12 landing).**
  - It touches down 411 m down 28L at ~80 kt on the centreline (roll offset ≤ 0.4 m). It brakes at ~1.2 m/s² to its
    first ground fix at 63 kt and exits.
  - Its height never rises in the 40 s before touchdown.
  - 0 samples off pavement or on grass.
  - The largest 0.1-s speed change is -3.6 m/s², at the touchdown sample.

### 8.4 Results: strict harness, 68b7c07 → final, all seven windows

10-Hz frames unless the gate says samples (1 Hz). "From" names the finding that added the gate (i2 / i3 = iteration
2 / 3). **Bold** = still failing.

| Gate (limit 0) | From | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|---|
| `stale_on_runway_frames` | M1 | 0 → 0 | 56 → 0 | 0 → 0 | 0 → 0 | 550 → 0 | 0 → 0 | 54 → 0 |
| `stale_overlap_frames` | M1 | 3 → 0 | 18 → 0 | 0 → 0 | 0 → 0 | 78 → 0 | 0 → 0 | 0 → 0 |
| `fast_off_runway_frames` | M2 | 0 → 0 | 58 → 0 | 0 → 0 | 39 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| `landing_roll_speed_rise` | M2 | 946 → 0 | 2,292 → 0 | 513 → 0 | 1,121 → 0 | 1,305 → 0 | 0 → 0 | 112 → 0 |
| `ground_air_reappear` | M3 | 1 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 | 0 → 0 | 0 → 0 |
| `teleports_signal_hwd` | M3 | 1 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| `misaligned_transitions` | M3 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 | 1 → 0 | 0 → 0 | 0 → 0 |
| `ground_overlap_frames` | m4 | 3 → 0 | 24 → **6** | 0 → 0 | 0 → 0 | 78 → 0 | 0 → 0 | 0 → 0 |
| `fw_in_building_frames` | m4 | 179 → **11** | 0 → 0 | 0 → 0 | 2 → **2** | 225 → **57** | 0 → 0 | 30 → **11** |
| `grass_route_frames` | round 2 | 9 → **9** | 58 → **7** | 1 → **1** | 5 → **1** | 84 → **33** | 0 → 0 | 6 → **6** |
| `taxi_label_fast_frames` | m5 | 0 → 0 | 4 → 0 | 8 → 0 | 52 → 0 | 12 → 0 | 7 → 0 | 1 → 0 |
| `off_reports_samples` | i2 F1 | 5 → 0 | 0 → 0 | 0 → 0 | 11 → 0 | 0 → 0 | 0 → 0 | 5 → 0 |
| `air_overspeed_samples` | i2 F1 | 21 → **1** | 5 → **3** | 4 → **1** | 6 → 0 | 12 → **5** | 0 → 0 | 1 → 0 |
| `air_climb_samples` | i2 F1 | 81 → **61** | 80 → **80** | 5 → **5** | 42 → **31** | 166 → **124** | 8 → **3** | 22 → **24** |
| `low_air_off_runway_frames` | i2 F2 | 60 → 0 | 34 → 0 | 0 → 0 | 5 → 0 | 353 → 0 | 0 → 0 | 0 → 0 |
| `air_pair_close_frames` | i2 F3 | 0 → 0 | 0 → 0 | 0 → 0 | 17 → 0 | 44 → 0 | 0 → 0 | 0 → 0 |
| `label_contradictions` | round 1, i2 F6 | 201 → 0 | 106 → 0 | 68 → 0 | 207 → 0 | 338 → 0 | 23 → 0 | 45 → 0 |
| `recon_substall_samples` | i3 F1 | n/a → 0 | n/a → 0 | n/a → 0 | n/a → 0 | n/a → 0 | n/a → 0 | n/a → 0 |
| `air_substall_samples` | i3 F1 | 61 → 0 | 127 → 0 | 52 → 0 | 219 → 0 | 136 → **8** | 2 → 0 | 29 → 0 |
| `air_float_runway_frames` | i3 F1 | 0 → 0 | 85 → 0 | 0 → 0 | 542 → 0 | 40 → **9** | 0 → 0 | 0 → 0 |
| `label_vertical_sense` | i3 F4 | 5 → 0 | 41 → 0 | 1 → 0 | 55 → 0 | 101 → 0 | 0 → 0 | 3 → 0 |
| `label_base_aligned` | i3 F4 | 193 → 0 | 474 → 0 | 21 → 0 | 139 → 0 | 514 → 0 | 0 → 0 | 163 → 0 |
| `label_taxi_stopped` | i3 F4 | 442 → 0 | 206 → 0 | 54 → 0 | 674 → 0 | 822 → 0 | 78 → 0 | 137 → 0 |
| `label_roll_flicker` | i3 F4 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → **1** | 2 → 0 | 0 → 0 | 0 → 0 |
| `tg_no_contact` | i3 F4 | 2 → **1** | 3 → **1** | 0 → 0 | 3 → **1** | 4 → **2** | 0 → 0 | 1 → 0 |
| `m3_hidden_runway_consistent` | i3 F6 | n/a → **2** | n/a → 0 | n/a → 0 | n/a → 0 | n/a → **1** | n/a → 0 | n/a → 0 |
| `ghost_parked_frames` | round 1 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 3 → **3** | 0 → 0 |
| the other 12 gates (see below) | | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| **gates failing / RESULT** | | 17 → **6** FAIL | 17 → **5** FAIL | 10 → **3** FAIL | 18 → **5** FAIL | 21 → **8** FAIL | 6 → **2** FAIL | 14 → **3** FAIL |

The other 12 gates: `teleports_engine`, `slow_liftoff`, `hard_stops`, `hops`, `air_hover_frames`, `heli_in_bldg_frames`,
`liftoff_off_runway`, `touchdown_off_runway`, `planted_reappear`, `planted_low_air_box`, `planted_open_burst`,
`d1_late_flag_forget`.

How to read the table:

- **The final column equals the fixer's iteration-3 "after" (9.3) in every cell.** The final recheck said the same.
- **What the 68b7c07 column shows:**
  - heli: a hidden take-off faded in 743 m away over grass after a 33.5-s absence (M3; the signal teleport and the
    ground → air re-appearance);
  - weekend: one more such re-appearance, 2,025 m away over grass;
  - the silent aircraft on runways (M1) and the roll-outs that sped up (M2);
  - pat / weekday: the floats and sub-stall approaches that iteration 3 removed.
- **Not improved:** `label_roll_flicker` weekday 0 → 1, and `air_climb_samples` od3p 22 → 24 (pat 80 → 80).
- **INFO counters, final engine:**
  - `m3_hidden_takeoffs` heli 2, weekend 1. The harness found each body at its fix.
  - `transition_linear` 0 everywhere. `transition_fallback` 0 / 4 / 0 / 3 / 3 / 0 / 0. `replaceSignal` heli 1 → 0.
- **Events against the offline classifier:**

  | Window | Event | Live, 68b7c07 → final | Offline |
  |---|---|---|---|
  | weekday | take-offs | 7 → 6 | 6 |
  | weekend | take-offs | 7 → 7 | 9 |
  | weekend | touch-and-goes | 25 → 26 | 25 |
  | weekend | low passes | 17 → 16 | 15 |

  The weekend take-off difference was traced in iteration 2 (8.8.4).

### 8.5 Other checks (run for this section)

| Check | Result |
|---|---|
| `python3 -I -B tools/live/test_relay.py` | 26 tests OK |
| `node --check` on `js/live/{traffic,ui,app,classifier,feed}.js`, `tools/traffic/replay_engine.mjs`, `jobs/horizon.mjs` | OK |
| M3 cases with a longer display lookahead (`replay_engine.mjs heli --lookahead 120`, scratch copy) | Heli C172 'case B' is then planned. Heli C172 'case C' is still hidden. Both are unflagged (checked locally). With the default 60 s both are hidden; each is heard again ~1.2-1.3 km away |
| OD3 traces of case S / case P | 8.3 |
| `python3 -I -B tools/check_airport.py` (after these edits) | `RESULT: ALL HARD CHECKS PASSED`. D1: 29 committed ADS-B-derived files and 203-204 more committed text files scanned (the count moves with other workflows' files), 0 with a finding |

### 8.6 Open findings (final recheck, not fixed)

The strict harness FAILS in all seven windows (8.4). The final recheck's report lists:

| # | Severity | Finding | Status |
|---|---|---|---|
| F1 | major | **Unseen touch-and-go reconstruction (`planTouchGo`) moves in ways the aircraft cannot.** All 10 plans (pat 1, weekday 4, weekend 5; my counter agrees) hold a long ground roll near lift-off speed: 20-34 s at 44-59 kt. Then they accelerate at 3.1-4.5 m/s² right after lift-off, where the engine's own take-off table implies ~1.2 m/s² for the class. Speed peaks overshoot the next report. The labels never say touch-and-go. No gate catches it: there is no airborne-acceleration gate, and the 1-Hz `air_overspeed_samples` missed the peaks | open |
| F2 | minor | **Silent touch-and-go continuation.** A weekend single-engine piston vanishes over its crosswind leg, then pops in elsewhere, at another height, heading and speed. It is then labelled 'Climbing out 28L' for ~58 s on downwind. 9.2 F3 gave only the 82-m distance | open (9.2 F3 corrected) |
| F3 | minor | **M3 hidden take-off although a runway fits.** The owner's rule allows hiding only when no runway is consistent. Heli C172 'case B' and 'case C' and the weekend business jet are hidden (`m3_hidden_runway_consistent` heli 2, weekend 1). A 120-s lookahead plans case B only (8.5). Iteration 3 left this as a question to the owner instead of changing the behaviour | open: the behaviour still violates the rule |
| F4 | minor | **Weekday C152 'case A'.** The lift-off position is fixed (~390-400 m of 28R left; was 96-116 m). The roll is still implausible: 'ground' fixes at 59.5-61.5 kt on the runway stay on the ground. The 15-m cap of the iteration-3 rule then draws a level segment at ~47 ft just after lift-off, labelled 'Low pass' | open |
| F5 | minor | **Label contradictions the gates do not see.** (a) 'Base 28L' on aircraft lined up on short final directly over the runway at 58-7 ft: `onFinal` and `label_base_aligned` only look before the threshold. (b) 'Take-off roll 10R (provisional)' for 3 s on the weekend business jet back-taxiing at 20-21 kt. (c) 'Climbing out <rwy>' kept through crosswind and downwind, up to 165° off the runway heading and > 1 km off the axis (pre-existing). Also seen in iteration 3: a BL8 landing 28R labelled 'Landing roll 10L'. Also seen here: 'Lined up' during the first 2 s of a roll (8.3, case S) | open |
| F6 | minor | **Snapshot mode (the published iPhone artifact path).** A 'Recorded instant' is not frozen: the selected aircraft drifts on, and the card's speed and height change. Not checked against 68b7c07 | open, not re-checked here |
| F7 | minor | **Card method tooltip.** For drawn or reconstructed heights it gives the altimeter-equivalent value of the last fix as if it applied now, without saying it comes from an earlier fix | open |
| F8 | minor | **Ground pivots in place.** Bodies at ~0 kt rotate about their centre by up to 176° in a few seconds: parked aircraft swinging on position jitter, a body 'Lined up' 143° off the runway, 'Holding short' drawn on runway pavement. Both OD3 windows show it, including the SF50 leaving its FBO spot in case S (pre-existing since 68b7c07) | open |
| F9 | minor | **Strict residuals.** `grass_route_frames` 1-33, `fw_in_building_frames` 2-57, `air_overspeed_samples` 1-5, `air_climb_samples` 3-124, `ground_overlap_frames` pat 6, `ghost_parked_frames` od3s 3, `tg_no_contact` 1-2, `air_substall_samples` / `air_float_runway_frames` weekend 8 / 9, `label_roll_flicker` weekday 1, `m3_hidden_runway_consistent` 3. Outside the gates: an inferred touchdown before a displaced threshold, and one moving-vs-stationary overlap | open (numbers re-measured, 8.4) |

Causes of the residuals, where traced: 8.8.4, 9.4 and `phase2_traffic.md` §7.

### 8.7 Not verified / limits

- **Not run here:**
  - live mode (adsb.lol / adsb.fi);
  - a real phone;
  - the in-app sampler (`docs/phase2/phase2_run_job.mjs`) and the reviewer's extended harness on the final engine;
  - `jobs/horizon.mjs` and the card-altitude probes (iteration 2 / 3 results only);
  - the snapshot-mode finding F6.
- **Before column:** measured through a scratch shim for `traffic.spd` (8.1); two gates are n/a.
- **D1 in other docs.** `phase2_traffic.md` §4 / §7 did not yet follow the round-1 rule on types (6.1); reworded since.
- **Assumptions:** every constant of 8.3 not marked [obs] is a design value [inf]. Wind, weight and density altitude
  are not modelled. Only west-flow windows were run.

### 8.8 Record of iteration 2 (as written by its fixer, 2026-11-14)

(*Note:* the numbers in 8.8 were measured by the iteration-2 fixer, with the iteration-2 harness, which ingested the
opening burst at the start time. The final numbers are in 8.4.)

Round 3 (the third review's findings M1-M3, m4-m8, recorded in `phase2_traffic.md` §4 and §7 "Fix round 3") was
rechecked; the recheck raised 10 findings (F1-F3 major, F4-F10 minor). This iteration changed
`js/live/{traffic,classifier,ui,app}.js`, `tools/traffic/replay_engine.mjs`, a new job `jobs/horizon.mjs` and these docs
(nothing committed). Windows: heli, pat, night, weekday, weekend (as in section 7) and two local OD3 windows `od3s` /
`od3p` around OD3 case S (SF50 take-off) and OD3 case P (PC-12 landing); their definitions and packs are in
`out/od3/` (gitignored). Cases are named by window, type and an anonymous label. Every number was measured on this
machine after the fixes; "before" is the round-3 engine at the start of the iteration under the same (new) harness.

#### 8.8.1 New and fixed gates (`tools/traffic/replay_engine.mjs`)

- `off_reports_samples` (1 Hz): the drawn body more than 150 m from the position interpolated between its two reports
  when they are at most 5 s apart - the late join drew aircraft kilometres and minutes behind them (F1).
- `air_overspeed_samples` (> 1.15 × the faster bracketing airborne report), `air_climb_samples` (> 1.25 × the type's
  take-off climb and > 1 m/s more than the reports and their chord support) (F1).
- `low_air_off_runway_frames`: a fixed-wing aircraft below 35 ft AGL within 2.5 km, more than 30 m beside or 300 m
  beyond every runway (F2).
- `air_pair_close_frames`: two airborne aircraft drawn within 30 m while their reports are ≥ 60 m apart; pairs whose
  reports are that close are INFO (`air_pair_close_reported`) (F3).
- Label gates inside `label_contradictions`: hold short / run-up / in hangar moving > 5 kt, lined up > 15 kt, runway
  taxi off the runway, 'No signal' moving > 2 kt, a runway label > 50 ft up (F6).
- F4: the state before a vanish now stores `ground` and `cls` (the `ground_air_reappear` gate read a field that was never
  stored and could not fire); `fw_in_building_frames` tests the planform outline (wings, tail) as well as the fuselage,
  hangar-door spots excepted; planted cases `planted_reappear` (a ground → air re-appearance must fire, a declared M3
  appearance at its fix must not, an air → air re-placement within range must not) and `planted_low_air_box` must
  evaluate to 0.
- M3 hidden take-offs (`tr.m3Log`) are counted as `m3_hidden_takeoffs` (INFO) only when the body appears within
  60 m (+ what it flew) of the declared fix within 8 s; otherwise they are teleports.

#### 8.8.2 Root causes and what changed

| # | Finding | Root cause | Change | Status |
|---|---|---|---|---|
| F1 | Late join kilometres / minutes behind; m5 roll aborted, back-taxi, second take-off | `planTakeoff` timed forwards from the last ground fix and, when the climb-out could not reach the first airborne fix, pursued the track (`xplanAir`); a rolling start needed `roll / 2 + 40 m` of runway, so a C152 at 64 kt 112 m before the end was sent to the line-up point | Timing searched backwards from the first airborne fix over a ladder of ground options (1-2 × table acceleration, shorter climb-out straights, faster taxi), spare time spent on the ground; lift-off before an on-centreline first fix; ≥ 0.9 VR never aborted; no fit → the owner's M3 hidden fallback; `xplanAir` removed; helicopter holes on the geometric curve; airborne fixes that disagree with both velocities alpha-filtered | fixed: `off_reports_samples` 91 / 63 / 13 / 5 → 0 (heli / weekday / weekend / od3p); harness2 weekday `a_overspeed` 119 → 0 |
| F2 | Runway passes drawn as S-curves over the infield grass at 0-50 ft | Air holes used Hermite / Dubins curves with the fix's own direction from a low fix beside the axis; low fixes kept their GNSS offset | Low fixes (< 100 ft over a runway / extended centreline) drawn on the axis; the hole from / into them keeps a straight along the runway; the climb from a low fix levels off instead of sinking; approaches on a glide-path profile | fixed: `low_air_off_runway_frames` 35 / 109 → 0 (pat / weekend) |
| F3 | Mid-air convergence to 9 m; TIS-B echoes drawn beside their aircraft | The echo test ran only for '~' keys (a published pack masks every key), once per report at arrival time (60 s ahead of the drawing), against a 10-s-old ADS-B fix without extrapolation | Echo test per fix at display time for every TIS-B source, extrapolated, speed / track / altitude matched, sticky through the primary's holes; air separation offset (`airSeparate`) | fixed: `air_pair_close_frames` 17 / 44 → 0; harness2 closest pair weekday 29 → 79 m, weekend 9 → 48 m |
| F4 | `ground_air_reappear` dead code; wings in hangars not tested | `V.last` had no `ground`; the building test sampled the fuselage only | `ground`, `cls` stored; outline tested; planted cases | fixed (harness); the outline test raises `fw_in_building_frames` to 179 / 2 / 225 / 30 - residual, 8.8.4 |
| F5 | 'below field elevation' on a climbing aircraft; label and picture > 100 ft apart | The label used alt_baro with the KHWD altimeter setting, anchored to the drawn path; the picture uses the calibrated GNSS height | One source: the label is the drawn height (at a fix the report as the engine reads it, between fixes the drawn path, inf); the card's second value is the height above the ground for a body drawn lower than the field elevation; the altimeter-equivalent value only in the method note | fixed: reviewer's probe 0 'below field' and 0 > 100-ft differences of 10,397 (weekend) / 10,518 (pat) / 281 (od3s) / 1,320 (od3p) samples |
| F6 | Labels contradicting the motion | Phase from the fix label / plan without a motion check; 'No signal' set for any stale track | Labels derived from the drawn motion (3 kt / 15 kt, the runway rectangle); continued motion of a silent aircraft labelled by its plan | fixed: `label_contradictions` 220 / 107 / 54 / 269 / 329 / 23 / 37 → 0 |
| F7 | `app.js` did not pass `onHorizon` | — | `onHorizon: (h) => traffic.forgetHorizon(h)`; `HWD.feed()`; `jobs/horizon.mjs` | fixed: job PASS (8.8.3) |
| F8 | Docs stale / overstated | — | 7.2 F5, 7.3, 7.8 corrected in place; this section; `phase2_traffic.md` §4 / §7 corrected and extended; `phase2_fork_map.md` 2.1; `CLAUDE.md`; `phase2_app.md` | fixed |
| F9 | OD3 blemishes | Case P: taxi-graph nodes on the 28R centreline; case S: post-lift-off blend of a fixed min(0.25 D, 6) s and a climb started at up to 3 × the mean rate | Straight runway crossings; climb-out acceleration ≤ the roll's, ramps limited; climb starts level; trapezoid vertical profiles; quantised heights smoothed | fixed (8.8.3) |
| F10 | Strict residuals; weekday take-off count | One C172 take-off emitted twice by the classifier (its episode key changed when older fixes left the buffer) | Events also de-duplicated by type, runway and time | weekday 7 / 6 → 6 / 6 fixed; weekend 7 / 9 traced (8.8.4); grass / overlap / ghost residuals unchanged |

#### 8.8.3 Results

Strict harness, all seven windows (10-Hz frames unless stated; full table in `phase2_traffic.md` §7 "Iteration 2
results"):

| Gate | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| off_reports_samples (1 Hz) | 91 → 0 | 0 → 0 | 0 → 0 | 63 → 0 | 13 → 0 | 0 → 0 | 5 → 0 |
| low_air_off_runway_frames | 0 → 0 | 35 → 0 | 0 → 0 | 0 → 0 | 109 → 0 | 0 → 0 | 0 → 0 |
| air_pair_close_frames | 0 → 0 | 0 → 0 | 0 → 0 | 17 → 0 | 44 → 0 | 0 → 0 | 0 → 0 |
| label_contradictions | 220 → 0 | 107 → 0 | 54 → 0 | 269 → 0 | 329 → 0 | 23 → 0 | 37 → 0 |
| air_overspeed_samples (1 Hz) | 169 → 1 | 2 → 3 | 3 → 1 | 64 → 0 | 9 → 3 | 2 → 0 | 0 → 0 |
| air_climb_samples (1 Hz) | 74 → 61 | 77 → 76 | 5 → 5 | 48 → 30 | 167 → 121 | 8 → 3 | 25 → 24 |
| grass_route / fw_in_building / ground_overlap / ghost_parked | 9 / 179 / 0 / 0 | 7 / 0 / 6 / 0 | 1 / 0 / 0 / 0 | 1 / 2 / 0 / 0 | 33 / 225 / 0 / 0 | 0 / 0 / 0 / 3 | 6 / 30 / 0 / 0 |
| every other gate (teleports, hops, misaligned, off-runway lift-offs / touchdowns, ...) | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **RESULT** | FAIL | FAIL | FAIL | FAIL | FAIL | FAIL | FAIL |

Every window still fails on the residuals of 8.8.4 (the gates stay failing until those are fixed).

Other checks:

| Check | Result |
|---|---|
| `python3 tools/live/test_relay.py` | 26 tests OK |
| `python3 -I -B tools/check_airport.py` | ALL HARD CHECKS PASSED (D1: 29 + 203 committed files scanned, 0 findings) |
| `jobs/horizon.mjs` (full-ident replay relay on a local 89xx port, 8 Nov 20Z; the page reconnected with `?since=12345`) | PASS: 5 parked / silent bodies before → 5 kept and drawn; the silent one with an identity shows its type only (`withheld: 'horizon'`); 2 tracks withheld in all; `traffic.forget` not called (d1Forget 0 → 0); 0 console errors. A first run with a stricter check flagged two aircraft the relay had masked 'd1' before the horizon - a fault of the check, corrected |
| OD3 traces `out/od3/trace_case_{S,P}.{json,csv}` (refreshed; local) | Case S: line-up at the 28L end, roll from rest 477 m at a mean 2.0 m/s², lift-off at 85.5 kt with 1,258 m left, ≤ 2 m/s² to the first airborne fix, monotone climb from level, 0 samples off pavement. Case P: touchdown 412 m down 28L at 80.7 kt on the centreline, straight 8.8-kt crossing of 28R (no stop on the runway), 0 samples off pavement |
| `node --check` on every edited JS file | OK |

#### 8.8.4 Residuals and limits (not verified)

- **Hidden take-offs (M3 fallback, by design):** heli C172 'case B' and 'case C', the weekend business jet - no runway
  plan within the option ladder reaches their first airborne fix (8.8.2 F1; `phase2_traffic.md` §7). They fade out at
  their last ground position and appear at the fix. (*Correction, final recheck F3:* "by design" does not hold: the
  owner's rule allows hiding only when no runway is consistent, and for these three one is - open, 8.6 F3.)
- **Case S roll**: 477 m at 2.0 m/s² (1.3 × the AFM-derived table value; inside the AFM's 452-680 m range for 5,000-
  6,000 lb and -20 to +20 °C). With its first airborne fix at 112 kt 900 m down the runway, a 1.55-m/s² (621-m) roll
  cannot be followed by a climb-out that accelerates more gently than the roll; weight and temperature of the day are
  not known, and wind is not modelled.
- **air_climb / air_overspeed**: residual 1-121 / 0-3 samples per window, mostly 1-3-s excursions in short holes with
  25-ft altitude steps (`phase2_traffic.md` §7).
- **fw_in_building_frames** with the outline test: wings over building footprints at T-hangar rows and hangar doors
  (heli 179, weekday 2, weekend 225, od3p 30 frames). Not fixed: a sideways physics push was tried and reverted (it
  made the counts worse).
- **grass_route_frames, ground_overlap_frames (pat 6), ghost_parked_frames (od3s 3)**: unchanged from round 3.
- **Weekend take-offs 7 live vs 9 offline (traced, not changed)**: an RV4 first heard rolling on 28L (live: touch-and-go,
  offline: take-off with the taxi-out unobserved) and a C152 heard again on 28R after a silence at its tie-down (live:
  unresolved low pass, offline: take-off).
- **A two-fix TIS-B target** at 166-212 kt, 80-145 m from a weekday TF19 for ~3 s, is still drawn: it matches neither
  the TF19's speed nor its track.
- **Inferred, not sourced** [inf]: every new constant of 8.8.2 (the option ladder 1-2 ×, 400 / 250 / 150-m straights,
  kMax 1.2 / 1.3, the 0.9-VR rule, 1.5-m/s² touch-and-go braking, the 100 / 35-ft and 60 / 300-m low-pass band, the
  glide-profile ramp times, 15-m separation clearance and its rates, the echo tolerances, the 3 / 15-kt label limits,
  the 5-s event buckets, the 1-m/s² vertical ramps, the alpha filters).
- **Not run**: live mode against adsb.lol / adsb.fi; a real phone; the in-app sampler job (`phase2_run_job.mjs`) on this
  iteration's engine. The horizon job ran against the replay relay only.

## 9. Record of review fix round 3, iteration 3 (as written by its fixer, 2026-11-14)

(*Note, after the final recheck:* the summary of round 3 is in section 8, including the final numbers (re-measured,
identical to 9.3) and the open findings of the final recheck. Corrected in place below: 9.2 F3 and 9.4 (F6).)

The second recheck of round 3 raised F1 (major) and F2-F8 (minor). This iteration changed `js/live/{traffic,ui,app}.js`,
`tools/traffic/replay_engine.mjs` and these docs (nothing committed). Windows: heli, pat, night, weekday, weekend and the
local OD3 windows `od3s` / `od3p` (OD3 case S (SF50 take-off), OD3 case P (PC-12 landing); definitions and packs in
`out/od3/`, gitignored; the packs are the type-only ones `tools/live/build_replay.py` built in iteration 2, reused
unchanged). Cases are named by window, type and an anonymous label, never by time. "Before" is the iteration-2 engine
(the working tree at the start of this iteration) measured with the iteration-3 harness; "after" the iteration-3 engine.

### 9.1 The harness now sees what the app draws in the first minute (F2) - and the new gates

- **Opening burst (F2).** `replay_engine.mjs` ingested the first batch at the start time, so `traffic.js` dropped every
  fix older than 45 s of a track first heard in it, and every gate was blind to the opening minute. `--open app` (the
  default now) ingests it as `app.js onData` does: a payload older than 3 s at its arrival at its own send time, the rest
  at the arrival. `--open tstart` keeps the old mode for comparison; `--lookahead S` replays a pack with another display
  delay. Planted case `planted_open_burst`: a track heard 58 s, 50 s and 0 s before the start keeps all three fixes with
  `--open app` and only the newest with `--open tstart` (it must, or the gate fails).
- **Cuts are absences.** A re-placement fade (`tr.cutting`) counts as an absence for the teleport rule - a
  re-placement that faded only to alpha ~0.25 was never tested.
- **New gates (all limit 0; definitions in the harness, `iter3Frame` / `iter3End`):** `air_float_runway_frames` (fixed-wing
  airborne below 15 ft over a runway > 6 s at a speed varying < 2 kt; data-supported frames INFO),
  `recon_substall_samples` (a reconstructed airborne target below the type's stall speed `vapp / 1.3` and below 0.95 x
  the slower airborne report), `air_substall_samples` (the drawn body ditto), `label_vertical_sense` ('final' / 'base'
  climbing > 300 ft/min, 'climbing out' descending > 300 ft/min, above 50 ft; upwind / crosswind / departing legs flown
  descending are INFO `label_vertical_info`), `label_base_aligned` ('base' lined up on a final), `label_taxi_stopped`
  ('Taxiing' on a body still for > 30 s), `label_roll_flicker` (a roll label shown < 2 s between two spells of another),
  `tg_no_contact` (a touch-and-go event drawn without ground contact within 30 s), `m3_hidden_runway_consistent` (an M3
  hidden take-off although a runway was consistent). `label_runway_in_air` now fires above 15 ft (was 50 ft) and
  includes 'lined up'.

### 9.2 Root causes and what changed

| # | Finding | Root cause | Change | Status |
|---|---|---|---|---|
| F1 | Landing reconstruction flown at sub-stall speed (a business jet 'floating' at its floor speed low over the runway for many seconds, then re-placed and touching down far past the threshold) | `planLanding` gave the roll-out its natural time and ALL the rest of the hole to the approach, with no upper bound on the approach time: with the next fix back-taxiing at 9 kt the approach was planned at 23 kt. The fallback transitions (OAK / SFO arrivals, `landingF`) and air holes between a low fix and a climbing fix had the same flaw | `planLanding` rewritten: for each touchdown point (the touchdown zone, then 25-m steps toward the threshold and to twice the TDZ distance) the approach takes [L / 1.1 x the faster speed, L / `airFloor`] (`airFloor` = VR, i.e. ~1.1 x stall, or 0.97 x the reported speed if observed slower, never below `vmin`), the ground part the rest, within its shortest / longest drivable time; the air curve must stay ≥ 0.93 x the floor all along. A back-taxiing next fix (direction from the fixes after it) gets a roll-out, a U-turn on the runway (as wide as the runway allows) and the back-taxi; firm braking (3.6 m/s² jets / turboprops, 3.0 pistons) only when the normal braking cannot fit. A low approach fix (< 100 ft) touches down where a 3.5° path plus a 2.5-s flare ends, bleeding 4.5 % in the flare. Far / fallback landings touch down earlier instead of flying slower. New: an unseen touch-and-go across an air → air hole lined up with a runway when the air curve would be flown below the floor or the classifier decided a touch-and-go (`planTouchGo`); a silent aircraft last heard low on final continues its landing to an exit (`airLandCont`); the flare floor of the body follows the target's touchdown speed | fixed: teleports weekend 2 → 0; `recon_substall_samples` 58 / 213 / 56 / 277 / 174 / 0 / 26 → 0 everywhere; `air_float_runway_frames` pat 48 → 0, weekday 16 → 0, weekend 138 → 9; `air_substall_samples` 57 / 220 / 54 / 258 / 181 / 0 / 25 → 0 / 0 / 0 / 0 / 8 / 0 / 0. The business jet now touches down ~315 m past the displaced threshold at 122 kt, brakes, turns round at the west end at 11 kt and joins its back-taxi fix - no cut |
| F2 | Strict harness blind to the opening burst | `recv = tStart` for the first batch | `--open app` default (9.1), planted case | fixed |
| F3 | Silent touch-and-go continuation labelled 'Final', vanishing mid-air over the runway | the continuation's air segment fell back to the plan label 'final' (`P.kind` 'depart' is not 'takeoff'); the continuation ended after 20 s and nothing joined a fix heard later | continuation segments carry their phase (climbing out, crosswind); a pattern aircraft turns crosswind on its runway's NASR pattern side and climbs toward the TPA for up to 40 s more; a new fix heard during the continuation is joined by an airborne anchor from where the body is (did not occur in the seven windows: counter 0) | fixed: `label_vertical_sense` → 0 in all windows (weekend 96 → 0). The weekend C172 now climbs out, turns crosswind to the south (28L left traffic) and is hidden ~50 s after its last fix at the end of that leg (not over the runway); its next fix comes 137 s after the last, and it reappears 82 m from where it was hidden, on the take-off reconstruction to that fix. (*Correction, final recheck F2:* "82 m from where it was hidden" leaves out that it reappears at another height, heading and speed, and is then labelled 'Climbing out 28L' for ~58 s while it flies the downwind leg - open, 8.6 F2) |
| F4 | Visible label contradictions | runway labels kept on airborne bodies, no vertical-sense, base/final, stopped or debounce rules | `labelPost`: a runway or ground label on an airborne body becomes its flight phase (plan, else vertical sense); final climbing → go-around, base climbing → crosswind, climbing out descending → final / arriving, base lined up → final; a slow non-accelerating 'take-off roll' → runway taxi; 'Stopped' / 'Stopped on the runway' after 10 s at rest; changes into a roll label held 2 s, a roll label kept ≥ 2 s (a landing roll that speeds up is released at once) | fixed except `label_roll_flicker` weekday 4 → 1 and `tg_no_contact` 11 → 5 (residuals, 9.4); `label_base_aligned` 1,490 → 0, `label_taxi_stopped` 2,382 → 0 samples, `label_contradictions` 62 → 0 |
| F5 | Wings through hangar footprints | routes along apron connectors 3 m from T-hangar rows; slow manoeuvres at hangar doors | every taxi link carries its building clearance (`TaxiNet(G, site)`); routes for an aircraft whose half span + 1 m exceeds it are penalised 400 m; a slow (< 2.5 m/s) body with any planform point in a hangar footprint is in its door and faded like one inside | partly: `fw_in_building_frames` heli 179 → 11, weekend 225 → 57, od3p 30 → 11, weekday 2 → 2 |
| F6 | M3 hidden take-off although a runway is consistent | the 60-s display lookahead leaves too little time after a long silence | measured, not changed (owner decision, 9.4): with `--lookahead 90` or `120` heli 'case B' is planned (no hide); heli 'case C' and the weekend business jet remain hidden | open: gate `m3_hidden_runway_consistent` heli 2, weekend 1 (kept failing) |
| F7 | Weekday C152 'case A' rolled 838 m, lifting off 96 m before the 28R end | fast off-centreline ground fixes kept on the ground and snapped to the axis | a fixed-wing ground fix ≥ 0.9 VR more than the runway half-width beside the runway it moves along is airborne, low over the runway (3 m + 2 m per m/s over 0.9 VR, ≤ 15 m) | fixed: case A lifts off with ~400 m of 28R left (was 96-116 m) |
| F8 | Card '... above field' understated the height over the low west part of 10R/28L by up to 27 ft | the second value was referenced to the 52-ft field elevation | below 300 ft the card gives the height above the ground / runway under the aircraft ('30 ft above the runway'), higher 'N ft above airport elevation (52 ft)' | fixed: probe 0 card heights > 15 ft off the drawn height above the ground (pat 3,236, weekend 3,147, od3s 39, od3p 424 AGL samples) and 0 samples below 290 ft showing the airport-elevation form |

### 9.3 Results

Strict harness, `--open app`, all seven windows (10-Hz frames unless stated; **bold** = still failing):

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| teleports_engine | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 2 → 0 | 0 → 0 | 0 → 0 |
| label_contradictions | 5 → 0 | 18 → 0 | 8 → 0 | 8 → 0 | 14 → 0 | 0 → 0 | 9 → 0 |
| recon_substall_samples (1 Hz) | 58 → 0 | 213 → 0 | 56 → 0 | 277 → 0 | 174 → 0 | 0 → 0 | 26 → 0 |
| air_substall_samples (1 Hz) | 57 → 0 | 220 → 0 | 54 → 0 | 258 → 0 | 181 → **8** | 0 → 0 | 25 → 0 |
| air_float_runway_frames | 0 → 0 | 48 → 0 | 0 → 0 | 16 → 0 | 138 → **9** | 0 → 0 | 0 → 0 |
| label_vertical_sense (1 Hz) | 7 → 0 | 41 → 0 | 0 → 0 | 43 → 0 | 96 → 0 | 0 → 0 | 7 → 0 |
| label_base_aligned (1 Hz) | 192 → 0 | 474 → 0 | 22 → 0 | 140 → 0 | 502 → 0 | 0 → 0 | 160 → 0 |
| label_taxi_stopped (1 Hz) | 434 → 0 | 199 → 0 | 54 → 0 | 674 → 0 | 812 → 0 | 79 → 0 | 130 → 0 |
| label_roll_flicker | 0 → 0 | 2 → 0 | 2 → 0 | 4 → **1** | 2 → 0 | 0 → 0 | 0 → 0 |
| tg_no_contact | 1 → **1** | 2 → **1** | 0 → 0 | 3 → **1** | 5 → **2** | 0 → 0 | 0 → 0 |
| m3_hidden_runway_consistent | 2 → **2** | 0 → 0 | 0 → 0 | 0 → 0 | 1 → **1** | 0 → 0 | 0 → 0 |
| fw_in_building_frames | 179 → **11** | 0 → 0 | 0 → 0 | 2 → **2** | 225 → **57** | 0 → 0 | 30 → **11** |
| grass_route_frames | 9 → **9** | 7 → **7** | 1 → **1** | 1 → **1** | 33 → **33** | 0 → 0 | 6 → **6** |
| ground_overlap_frames / ghost_parked_frames | 0 / 0 | **6** / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / **3** | 0 / 0 |
| air_overspeed_samples (1 Hz) | 1 → **1** | 3 → **3** | 1 → **1** | 0 → 0 | 4 → **5** | 0 → 0 | 0 → 0 |
| air_climb_samples (1 Hz) | 61 → **61** | 76 → **80** | 5 → **5** | 24 → **31** | 122 → **124** | 3 → **3** | 24 → **24** |
| every other gate (signal teleports, slow lift-offs, hard stops, hops, hovering, misaligned / off-runway lift-offs and touchdowns, stale / fast-off-runway / roll-rise / taxi-label gates, off_reports, low_air_off_runway, air pairs, the three planted cases, D1 late-flag) | 0 → 0 |
| **RESULT** | FAIL | FAIL | FAIL | FAIL | FAIL | FAIL | FAIL |

With `--open tstart` (the round-3 ingestion) the iteration-3 engine fails the same gates, with the same or lower counts
except weekday `air_climb_samples` 37.

Other checks:

| Check | Result |
|---|---|
| `python3 tools/live/test_relay.py` | 26 tests OK |
| `python3 -I -B tools/check_airport.py` | ALL HARD CHECKS PASSED (D1 scan clean) |
| `node --check` on every edited JS file | OK |
| OD3 traces `out/od3/trace_case_{S,P}.{json,csv}` (refreshed, app ingestion; local) | identical to iteration 2: case S lines up at the 28L end, rolls from rest 477 m at a mean 2.0 m/s², lifts off at 85.5 kt with 1,258 m left, climbs from level with no height drop; case P touches down 412 m down 28L at 80.7 kt on the centreline, never rises before the touchdown; 0 samples off pavement in both |
| App snapshot of OD3 case S just after lift-off (desktop 1280 × 720, snapshot mode, looked at) | the SF50 drawn just above 28L; card 'Climbing out (provisional) [inf] · 70 ft MSL · 30 ft above the runway'; 0 console errors |
| Card-altitude probe (1 Hz, airborne fixed-wing within 3 km; pat / weekend / od3s / od3p) | 0 'below field elevation', 0 label-vs-drawn differences > 100 ft, 0 card heights above the ground / runway > 15 ft off the drawn height |

### 9.4 Residuals and limits (not verified)

- **Owner decision (F6).** The M3 hidden fallback is still used for three take-offs whose runway IS consistent but that
  cannot be timed: heli C172 'case B' and 'case C' (silent on a taxilane, heard again in the crosswind turn) and the
  weekend business jet (148 kt 834 m down 28L - physically inconsistent with any roll). The 60-s display lookahead
  leaves too little time after a long silence. Measured with `replay_engine.mjs heli --lookahead 90` and `120`: case B
  is then planned (taxi, roll, climb-out on 28R), case C still not; a pack built with `build_replay.py --lookahead 120`
  would do the same in the app (not built; the default stays 60 because the relay's replay mode then shows nothing for
  2 min after it starts, and Phase 3b's video packs use 60). Either the owner allows the hidden fallback for
  time-infeasible take-offs, or packs move to a 120-s lookahead; the gate stays failing until then.
  (*Correction, round 4:* owner decision (c) moved packs to a 120-s lookahead; `build_replay.py` now defaults to 120 s and
  live mode keeps 60 s - section 10.)
  (*Correction, final recheck F3:* the owner's rule already covers this case. It allows hiding a take-off only when no
  runway is consistent, so these three take-offs violate it. This is an open finding (8.6 F3), not a question for the
  owner. The 120-s probe was re-run for section 8.5: case B is planned, case C is still hidden.)
- **tg_no_contact (5):** touch-and-go events of the classifier (runway contact by altitude) whose drawn body passes
  low without touching because no touch-and-go fits the two fixes' timing; the label no longer says 'Touch-and-go' on
  the airborne body (it shows the flight phase), but the event list counts the touch-and-go.
- **air_substall_samples weekend 8 / air_float_runway_frames weekend 9:** a TAYD and a P28A at the follower's speed
  floor inside air holes (`aa:herm` / `aa:geo`), a GLAS climb-out for 1 s; a C172 fallback landing in its flare.
- **label_roll_flicker weekday 1:** a TF19 'Landing roll' for 0.1 s inside a take-off roll after a 2-s pending hold.
- **fw_in_building_frames:** aircraft taxiing at 2.5-5 m/s with a wing tip over a T-hangar row or a hangar door
  (weekend TAYD beside Hangar Q, heli DA40 at a maintenance hangar door, weekday C182 at Hangar C).
- **air_climb_samples** rose slightly (pat 76 → 80, weekday 24 → 31, weekend 122 → 124): the touch-and-go climb-outs
  reach up to ~1.3 x the C172 table climb for a few seconds. **grass_route, ground_overlap (pat), ghost_parked (od3s),
  air_overspeed:** unchanged (8.8.4).
- **Seen, not in the findings, not fixed:** a BL8 landing 28R westbound labelled 'Landing roll 10L' (the runway end in
  the classifier's label).
- **Inferred, not sourced** [inf]: every new constant (the 1.1 / 0.97 / 0.93 speed factors, the 1.12 path factor,
  25-m touchdown steps, 3.5° / 2.5-s flare and the 4.5 % bleed, the 3.6 / 3.0 m/s² firm braking, the U-turn margins,
  the 400-m link penalty and 25-m clearance search, 2.5 m/s door rule, 10-s 'Stopped', 2-s label holds, 15° / 100 m /
  4 km final test, 300 ft card threshold, the touch-and-go glide angles and acceleration factors, the 40-s crosswind
  continuation). The pattern sides and TPAs used are FAA NASR [obs].
- **Not run:** live mode; a real phone; the reviewer's extended harness (harness2) on this engine.

## 10. Fix round 4 - motion engine (items E1-E8, 2026-11-14)

The fourth review raised eight motion items (E1-E8). This round changed `js/live/{traffic,motion,ground,classifier}.js`,
the lookahead default of `tools/live/build_replay.py`, `tools/traffic/replay_engine.mjs` (new gates), the new
`tools/traffic/od3_trace.mjs` and these docs (nothing committed; `js/live/parking.js` was not changed). Windows: heli, pat,
night, weekday, weekend and the local OD3 windows `od3s` / `od3p` (definitions and packs in `out/od3/`, gitignored). Cases
are named by window, class and an anonymous label, never by time; the OD3 cases are 'case S' (a light-jet take-off) and
'case P' (a single-turboprop landing). The detailed write-up of every change and constant is in `docs/phase2_traffic.md` §4
("Fix round 4").

### 10.1 Method

- **Before** = the engine at the start of this round (a copy of `js/live/` kept in the scratch directory), measured with
  the FINAL round-4 harness, at the packs' own 60-s lookahead. **After** = the final engine, measured twice: with
  `--lookahead 120` (owner decision (c): packs are now built with a 120-s lookahead; this is the primary result) and at the
  packs' 60 s (what live mode and the existing 60-s packs show). `node tools/traffic/replay_engine.mjs <w> --strict --open
  app`, 10-Hz frames, deterministic.
- **Reproduce first.** Every item was reproduced in the before engine (a gate that counts it, or a 10-Hz probe of the
  case), the root cause found in the code, then fixed; the gate is limit 0 where the item is measurable.
- **Looked at like a pilot.** OD3 cases S and P are traced per second (`node tools/traffic/od3_trace.mjs S|P`, lookahead
  120): position, height, speed, heading, pitch, bank, label, phase, obs / inf, plus 10-Hz checks (accelerations, stalls,
  pitch steps, rest moves, roll / rotation / flare numbers) - `out/od3/trace_case_{S,P}.{json,csv}` (local only).

### 10.2 New gates (harness `r4Frame` / `r4End`, all limit 0)

`air_accel_samples` (E1: airborne dV/dt over 1 s above 1.25 x the type's take-off acceleration (≥ 1.0 m/s²) or a loss
above max(1.6, that), on reconstructed motion; fix-to-fix data INFO), `ground_fast_roll_frames` (E1: ≥ 0.9 VR on the
ground > 8 s), `tg_label_frames` (E1: a reconstructed touch-and-go roll not labelled so), `teleports_attitude` (E2: air →
air re-appearance jumping > 100 ft or > 45°, counted as a teleport), `fast_ground_fixes` (E4: ground fixes kept on the
ground at ≥ 1.1 VR that accelerate, or ≥ 1.3 VR), `liftoff_plateau_frames` (E4: < 100 ft/min for > 3 s within 25 s of a
lift-off below 200 ft), `label_takeoff_slow`, `label_climbout_leg`, `label_runway_end`, `label_lineup_rolling` (E5),
`rest_pose_change_frames`, `label_lineup_misaligned`, `label_hold_on_runway` (E6), `liftoff_pitch_low`,
`touchdown_pitch_bad`, `pitch_rate_frames`, `pitch_phase_samples`, `roll_turn_samples`, `ground_stall_frames`,
`roll_start_yaw_frames`, `taxi_hole_stop_frames`, `label_overflight_hwd`, `label_taxi_still` (E7) and `snapshot_drift`
(E8: a fresh engine pre-rolled to 25 / 50 / 75 % of the window, one catch-up update, then 30 updates at the same clock:
any drawn change). Definitions are in the harness header; `label_base_aligned` now includes the runway itself. A pivot toward the heading
of a PLANNED wait (the turn a take-off plan schedules before it taxis off at an angle, or at its line-up) is the plan's own
manoeuvre and counts as INFO `rest_turn_planned`, like a pivot toward an observed true heading (`rest_turn_observed`).

### 10.3 Items: reproduction, root cause, change

| # | Item | Reproduced (before) | Root cause | Change |
|---|---|---|---|---|
| E1 | Unseen touch-and-go rolled 20-34 s near lift-off speed, then accelerated at 3-4.5 m/s² in the air | `ground_fast_roll_frames`, `air_accel_samples`, `tg_label_frames` (table 10.4) | `planTouchGo` gave the roll the whole spare time at its touchdown speed (no braking), lifted off late and joined the climb-out fix with an unbounded speed change; the air follower accepted any target acceleration | roll = brake (2.0 / 1.5 / 2.5 m/s²) → slow roll (≤ 0.75 VR, ≤ 0.88 VR if needed) → take-off acceleration to VR; spare time to a slower approach, a later touchdown, the slow roll, or a stop-and-go; ≤ 8 s at ≥ 0.9 VR (also for every landing roll); no fit → a re-timed low pass (speed change ≤ 1.15 x accTO); climb-out acceleration ≤ 1.15 x accTO; air follower limits per class; label 'Touch-and-go (provisional)' |
| E2 | A silent climb-out heard again popped in at another height / heading | `teleports_attitude` | the next plan started from the last FIX, not from where the hidden continuation had drawn the body | the anchor of the next plan is the hidden continuation's state at its end (`anchorAt`); reappearances > 100 ft / 45° are teleports; the leg label follows the drawn leg |
| E3 | 120-s lookahead for packs | - | - | `build_replay.py` `LOOKAHEAD_S = 120` (decision c); live keeps 60 s + M3; the harness replays any pack with `--lookahead` |
| E4 | 'Ground' fixes at ≥ 1.1 VR kept on the ground, a level plateau after lift-off | `fast_ground_fixes`, `liftoff_plateau_frames` | the F7 rule (round 3) only lifted fast fixes BESIDE the runway; those on the centreline stayed on the ground; heights of lifted fixes were a fixed 3-15 m | fixes ≥ 1.1 VR not decelerating (or ≥ 1.3 VR) are airborne; height from a lift-off at VR after the last slower ground fix and 70 % of the table climb |
| E5 | Labels: 'Base' over the runway on short final, 'Take-off roll' on a slow back-taxi, 'Climbing out' through crosswind / downwind | `label_base_aligned`, `label_takeoff_slow`, `label_climbout_leg`, `label_runway_end` | label rules keyed to the classifier's fix phase, not to the drawn body; 'upwind' had no lateral limit | `labelPost` rewritten (runway label → plan phase / leg / departing-arriving on airborne bodies; slow non-accelerating roll → runway taxi; runway end by the body's motion); classifier `leg()` upwind ≤ 800 m off the axis; HWD scope from final-approach evidence (`onFinalFix`) |
| E6 | Ground bodies pivoting at ~0 kt; 'Lined up' 143° off; 'Holding short' on the runway | `rest_pose_change_frames`, `label_lineup_misaligned`, `label_hold_on_runway` | a resting body kept following its target's centimetre jitter (trail, rest heading, physics re-placement); the box filter grew at once when a trail was extended ahead of a still body | REST LOCK (3 m, 0.5 m/s; pivot only to an observed heading > 30° off or on a planned wait); heading at rest = arrival heading; box filter grows with the body's motion; constant 0.6 m/s² stop; line-up nose blend (12 m) and a taxi into a line-up-and-wait that ends at rest; 'Lined up' only within 30°; no 'Holding short' on runway pavement |
| E7 | Video motion: pitch at rotation / flare / climb / approach, bank, touchdown stall, roll-start yaw, a 16-s stop inside a 48-s moving taxi hole, parked pivots / hops, hold twitch; labels 'Overflight' on base / early final, 'Taxiing' while standing / at 0 kt parked | `liftoff_pitch_low`, `touchdown_pitch_bad`, `pitch_rate_frames`, `pitch_phase_samples`, `roll_turn_samples`, `ground_stall_frames`, `roll_start_yaw_frames`, `taxi_hole_stop_frames`, `label_overflight_hwd`, `label_taxi_still` | pitch was the flight-path angle only (no attitude model); the ground follower lost a frame at the air → ground switch (`behind` mode stood still when the target was level with it); stretched roll parts ran out early; the old trail behind a lined-up body; a long hole's chord direction pointed back; scope 'overflight' until a runway fix; 'Taxiing' had a 10-s grace | `attitude()` (class attitudes, rotation over 2.5 s, flare, rate limits, coordinated bank) and `disp.flapsF`; `c.td` touchdown flag and a bounded behind mode; smoothstep-warped roll clock; catch-up counted after the frame's own advance; `trkH` true track for holes; scope from final evidence; 'Stopped' / 'Parked' after 3 s |
| E8 | Snapshot not frozen | `snapshot_drift` | `update()` integrated the follower with dt > 0 even when the clock did not move | `update(now)` at the same `now` as the last frame returns at once (`counters.frozenFrames`) |

### 10.4 Results: strict harness, before → after, all seven windows

Cells: **before** (round-3 engine, final round-4 harness, 60-s lookahead) → **after at 120 s** (decision (c); **bold** =
still failing) (after at 60 s in brackets). `--open app`, 10-Hz frames unless the gate says samples (1 Hz). Gates that are 0
before and after in every window at both lookaheads are listed below the table.

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| teleports_signal_hwd | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 1 → 0 (1) | 0 → 0 (0) | 0 → 0 (0) |
| ghost_parked_frames | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 3 → **1** (1) | 0 → 0 (0) |
| grass_route_frames | 9 → 0 (0) | 7 → **5** (5) | 1 → **1** (1) | 1 → 0 (0) | 33 → **35** (34) | 0 → 0 (0) | 6 → 0 (0) |
| ground_overlap_frames | 0 → 0 (0) | 6 → **13** (12) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) |
| fw_in_building_frames | 11 → **6** (6) | 0 → 0 (0) | 0 → 0 (0) | 2 → **25** (25) | 57 → **84** (84) | 0 → 0 (0) | 11 → **6** (6) |
| off_reports_samples | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 0 → **4** (4) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) |
| air_overspeed_samples | 1 → 0 (0) | 3 → **7** (7) | 1 → **1** (1) | 0 → **1** (1) | 5 → **4** (3) | 0 → 0 (0) | 0 → 0 (0) |
| air_climb_samples | 61 → **58** (58) | 80 → **65** (65) | 5 → **3** (3) | 31 → **24** (24) | 124 → **101** (104) | 3 → **3** (3) | 24 → **23** (23) |
| low_air_off_runway_frames | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 0 → **21** (0) | 0 → 0 (0) | 0 → 0 (0) |
| air_float_runway_frames | 0 → 0 (0) | 0 → **4** (4) | 0 → 0 (0) | 0 → 0 (0) | 9 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) |
| air_substall_samples | 0 → **2** (2) | 0 → **2** (2) | 0 → 0 (0) | 0 → **2** (2) | 8 → **2** (2) | 0 → 0 (0) | 0 → **1** (1) |
| label_roll_flicker | 0 → 0 (0) | 0 → **1** (1) | 0 → 0 (0) | 1 → **1** (2) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) |
| tg_no_contact | 1 → **3** (3) | 1 → **4** (4) | 0 → 0 (0) | 1 → **2** (2) | 2 → **5** (5) | 0 → 0 (0) | 0 → **1** (1) |
| m3_hidden_runway_consistent | 2 → **1** (2) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 1 → **1** (1) | 0 → 0 (0) | 0 → 0 (0) |
| air_accel_samples | 40 → **13** (13) | 38 → **4** (4) | 17 → **5** (5) | 21 → **9** (9) | 92 → **28** (28) | 4 → 0 (0) | 15 → **3** (3) |
| ground_fast_roll_frames | 336 → **22** (22) | 161 → **20** (20) | 0 → 0 (0) | 56 → **4** (4) | 1319 → **33** (33) | 0 → 0 (0) | 115 → 0 (0) |
| tg_label_frames | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 557 → 0 (0) | 441 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) |
| teleports_attitude | 1 → **1** (1) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 2 → 0 (2) | 0 → 0 (0) | 0 → 0 (0) |
| fast_ground_fixes | 9 → 0 (0) | 51 → 0 (0) | 6 → 0 (0) | 8 → 0 (0) | 27 → 0 (0) | 0 → 0 (0) | 6 → 0 (0) |
| liftoff_plateau_frames | 59 → **18** (18) | 0 → **21** (21) | 0 → 0 (0) | 5 → **9** (9) | 23 → **229** (7) | 0 → 0 (0) | 0 → 0 (0) |
| label_takeoff_slow | 16 → 0 (0) | 8 → **7** (6) | 22 → **3** (3) | 3 → **8** (8) | 54 → **16** (10) | 0 → 0 (0) | 16 → 0 (0) |
| label_climbout_leg | 114 → 0 (0) | 796 → 0 (0) | 99 → 0 (0) | 319 → 0 (0) | 779 → 0 (0) | 176 → 0 (0) | 25 → 0 (0) |
| label_runway_end | 6 → 0 (0) | 3 → 0 (0) | 0 → 0 (0) | 2 → **2** (2) | 31 → **1** (1) | 0 → 0 (0) | 3 → 0 (0) |
| label_lineup_rolling | 25 → **1** (0) | 31 → 0 (0) | 37 → 0 (0) | 111 → **2** (2) | 72 → **1** (0) | 25 → 0 (0) | 18 → 0 (0) |
| rest_pose_change_frames | 1078 → 0 (0) | 1162 → 0 (0) | 15 → 0 (0) | 1045 → 0 (0) | 2297 → **1** (1) | 300 → 0 (0) | 289 → 0 (0) |
| label_lineup_misaligned | 13 → **1** (1) | 5 → 0 (0) | 0 → 0 (0) | 2 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 6 → 0 (0) |
| label_hold_on_runway | 5 → 0 (0) | 1 → 0 (0) | 1 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 4 → 0 (0) |
| liftoff_pitch_low | 10 → 0 (0) | 35 → 0 (0) | 6 → 0 (0) | 21 → 0 (0) | 36 → 0 (0) | 2 → 0 (0) | 7 → 0 (0) |
| touchdown_pitch_bad | 14 → 0 (0) | 40 → 0 (0) | 6 → 0 (0) | 19 → 0 (0) | 40 → 0 (0) | 0 → 0 (0) | 8 → 0 (0) |
| pitch_rate_frames | 1 → 0 (0) | 13 → 0 (0) | 0 → 0 (0) | 0 → 0 (0) | 4 → 0 (0) | 0 → 0 (0) | 1 → 0 (0) |
| pitch_phase_samples | 29 → 0 (0) | 49 → 0 (0) | 24 → 0 (0) | 23 → 0 (0) | 144 → **1** (1) | 1 → 0 (0) | 12 → 0 (0) |
| roll_turn_samples | 0 → 0 (0) | 0 → **1** (1) | 0 → 0 (0) | 0 → **1** (1) | 0 → **8** (5) | 0 → 0 (0) | 0 → 0 (0) |
| ground_stall_frames | 11 → **1** (1) | 33 → 0 (0) | 6 → 0 (0) | 19 → 0 (0) | 31 → **1** (1) | 0 → 0 (0) | 7 → 0 (0) |
| roll_start_yaw_frames | 32 → **33** (25) | 65 → **73** (73) | 130 → **54** (54) | 31 → **57** (57) | 68 → **82** (83) | 5 → **8** (8) | 33 → **26** (26) |
| taxi_hole_stop_frames | 152 → 0 (0) | 157 → **92** (92) | 93 → 0 (0) | 280 → 0 (0) | 283 → 0 (0) | 131 → 0 (0) | 112 → 0 (0) |
| label_overflight_hwd | 60 → 0 (3) | 168 → 0 (48) | 0 → 0 (0) | 0 → 0 (0) | 246 → **3** (61) | 0 → 0 (0) | 61 → 0 (3) |
| label_taxi_still | 198 → 0 (0) | 209 → 0 (0) | 42 → 0 (0) | 167 → 0 (0) | 318 → 0 (0) | 21 → 0 (0) | 90 → 0 (0) |
| snapshot_drift | 3 → 0 (0) | 3 → 0 (0) | 3 → 0 (0) | 3 → 0 (0) | 3 → 0 (0) | 2 → 0 (0) | 3 → 0 (0) |

Zero before and after in every window at both lookaheads: `teleports_engine`, `slow_liftoff`, `hard_stops`, `hops`, `air_hover_frames`, `heli_in_bldg_frames`, `label_contradictions`, `misaligned_transitions`, `stale_on_runway_frames`, `stale_overlap_frames`, `fast_off_runway_frames`, `landing_roll_speed_rise`, `liftoff_off_runway`, `touchdown_off_runway`, `ground_air_reappear`, `taxi_label_fast_frames`, `air_pair_close_frames`, `recon_substall_samples`, `label_vertical_sense`, `label_base_aligned`, `label_taxi_stopped`, `planted_reappear`, `planted_low_air_box`, `planted_open_burst`, `d1_late_flag_forget`.

**RESULT: FAIL in all seven windows, before and after** (residuals: 10.6).

### 10.5 OD3 cases S and P, per second, checked like a pilot

`node tools/traffic/od3_trace.mjs S` / `P` (final engine, lookahead 120, app ingestion; `out/od3/trace_case_{S,P}.{json,csv}`,
local only). "inf" = reconstructed / interpolated, "obs" = within 2 s of a fix.

**Case S (light-jet take-off, 28L).** Taxi to the 28L end at 10-13 kt, holding short (no pivot or hop at
the hold: 0 rest-pose changes in 570 s), on to the runway at 2.6 kt with the nose blending onto the runway heading (296.3 →
299.4 → 299.9°, the line-up taxi now ends at rest), lined up 8 s with flaps at the take-off setting (0.4), roll from rest
at the threshold (2 kt at -21.4 s), a constant ~2.0 m/s² to 85.1 kt in 477 m (the plan's 1.3 x table acceleration: the
type's AFM roll is 2,036 ft at maximum weight, sea level ISA; 1,258 m of 28L left), heading 299.8-299.9° on the
centreline (spread 0.1°, 0 m off it), rotation 1.7° (-2 s) → 5.1° (-1 s) → 7.9° at lift-off, 8-9° in the reconstructed
initial climb at ~500 ft/min accelerating to 112 kt, joining the first observed samples (+10 s: 84 ft, 115.6 kt) without a step;
0 ft height drop after lift-off; then the observed climb (670-1,690 ft/min) at 9-10°. Labels: Stopped → Taxiing → Holding
short → Taxiing → Lined up 28L → Take-off roll 28L → Climbing out → Crosswind → Departing (all provisional while
reconstructed). Pilot's notes: the roll is ~23 % shorter than the AFM maximum-weight figure (plausible lighter or colder,
but it is the plan's compression, [inf]); 9° nose-up while climbing only ~500 ft/min is the rotation floor (≤ 400 ft, 30 s)
and reads slightly high for that climb; the largest frame-to-frame airborne speed change is 2.06 m/s² in the first 0.1 s
after lift-off (one frame; the 1-s gate `air_accel_samples` is 0 here).

**Case P (single-turboprop landing, 28L).** Final 28L at ~596 ft/min (3.8° path), 89 → 82 kt, flaps at the landing
setting, attitude -0.1 to 0.1° (flat, as the class approach attitude gives), lined up within 3 m; the flare from ~20 ft
(-4 s): 1.7 → 3.3 → 4.6 → 5.0°, sink 549 → 287 ft/min; touchdown 411 m past the 28L threshold on the centreline at
80.7 kt, 5.0° nose up, no height rise before it; the nose lowers in ~2 s (4.6 → 0.7 → 0°). Landing roll: 80.7 → 72.7 kt in
2 s (2 m/s²), then 1-2 kt/s to the first fix at +10 s (61.4 kt), observed braking to 12 kt at +26 s, runway taxi at 12 kt
along 28L to the exit, flaps retracting after the landing roll; no speed rise, no frame without motion (`ground_stall_frames`
0; the rise 80.4 → 71.7 → 73.6 kt that the first round-4 trace still showed is gone), the largest braking 3.1 m/s² (observed
part, +21 s). Labels: Arriving → Final 28L → Landing roll 28L → Taxiing on the runway → Taxiing → Holding short → Taxiing →
Stopped (no 'Overflight' on the approach). 0 samples with a wheel off pavement in either case.

### 10.6 Residuals (not fixed, all measured above)

Every window still FAILS strict (failed gates before → after-120 (after-60): heli 28 → 13 (13), pat 25 → 15 (16), night
18 → 6 (6), weekday 24 → 15 (15), weekend 30 → 20 (20), od3s 12 → 3 (3), od3p 23 → 6 (7)). What is left, by cause:

- **Made worse by this round, open.** `fw_in_building_frames` weekday 2 → 25, weekend 57 → 84 and `ground_overlap_frames`
  pat 6 → 13: the REST LOCK keeps a body's pose and `GroundPhysics` places a locked body where it is drawn, so a rest pose
  with a wing tip over a T-hangar row or another aircraft is no longer pushed clear (E6 traded rest pivots / hops, 1,078-2,297
  frames per window → 0-1, for these). `tg_no_contact` 1/1/0/1/2/0/0 → 3/4/0/2/5/0/1 and `air_substall_samples` 0 → 1-2 in
  heli / pat / weekday / od3p: when no touch-and-go fits the type's braking and acceleration within 8 s at ≥ 0.9 VR, the hole
  is now a low pass (E1 rule), which never touches the runway the classifier saw it touch, and some of those passes sit
  below the type's stall-speed estimate for 1-2 s. `liftoff_plateau_frames` pat 0 → 21, weekday 5 → 9 and, at 120 s
  only, weekend 23 → 229 with `low_air_off_runway_frames` 0 → 21: a weekend single-engine piston whose next airborne fix is
  low and back toward the field is reconstructed with a climb-out at ~90 ft/min and a tight turn back (the 120-s lookahead
  plans this take-off; at 60 s it is not planned). `roll_start_yaw_frames` 31-130 → 8-82 (better in night / od3p, worse in
  weekday / pat / weekend): mostly observed ground fixes (`gg:herm`) whose track wanders > 2° off the axis at the roll start,
  plus planned rolls joined from a taxi at an angle. `label_takeoff_slow` weekday 3 → 8, `off_reports_samples` weekday 0 →
  4 (a touch-and-go roll 150 m from its reports), `air_overspeed_samples` pat 3 → 7, `roll_turn_samples` 0 → 1-8 (bank off
  the coordinated value in data turns), `label_roll_flicker` pat / weekday 1 (these four not analysed further).
- **Reduced, not to 0.** `air_accel_samples` 40/38/17/21/92/4/15 → 13/4/5/9/28/0/3 (fix-to-fix data with fast speed changes
  inside approach / departure curves of non-HWD traffic, plan joins); `ground_fast_roll_frames` 336/161/0/56/1319/0/115 →
  22/20/0/4/33/0/0 (not broken down per case); `ground_stall_frames`
  heli / weekend 1 (a planned landing roll advancing 0.3 m against 1.6 m in one frame; not analysed further); `label_lineup_rolling` /
  `label_lineup_misaligned` 1-2; `taxi_hole_stop_frames` pat 92 (a 48-s hole whose reports move but whose chord is a stop);
  `label_overflight_hwd` at 60 s pat 48 / weekend 61 / heli, od3p 3 (at 120 s: 0 / 3 / 0 / 0) - probably the final-approach
  evidence arrives with a fix the 60-s display has not reached yet [not verified]; `teleports_attitude` heli 1 (and weekend 2 at 60 s); `m3_hidden_runway_consistent`
  heli 1 (2 at 60 s), weekend 1; `rest_pose_change_frames` weekend 1.
- **Unchanged from round 3.** `grass_route_frames`, `air_climb_samples` (lower), `ghost_parked_frames` od3s 1 (was 3),
  `air_overspeed_samples` night / weekend.
- **Not attempted:** the round-3 residuals outside E1-E8 (grass routes, wings over hangars, over-climb samples) beyond what
  the changes above touched.

### 10.7 Other checks, wanted, not verified

- `node --check` on every edited JS file: OK. `python3 -I -B tools/check_airport.py`: ALL HARD CHECKS PASSED (D1 scan clean;
  it found one class name next to an OD3 case in a code comment during this round, which was removed).
- The engine files measured in 10.4 are the final ones except a comment-only edit made after the runs (no code change).
- **Wanted** (packages this round does not own): `js/live/aircraft.js` / the OD4 runtime could read the engine's flap
  fraction `disp.flapsF` (it derives its own flap setting; pitch / roll are read already, radians); the Phase 3b video packs
  should be rebuilt with `build_replay.py` at the new 120-s default; `app.js` needs nothing for E8.
- **Inferred, not sourced** [inf]: every new constant (`ATT_CLS` attitudes, `REST_LOCK_M` 3 m, `TG_BRAKE`, `TG_VM_MAX` /
  `TG_VM_HI`, `TG_HOLD_S`, `FAST_ROLL_S` 8 s, `AIR_ACC_K` 1.15, `AIR_DEC_MIN` 1.5, `FAST_AIR_K` 1.1, `STOP_LABEL_S` 3 s,
  `ROT_S` 2.5 s, `PITCH_RATE` / `ROLL_RATE` / `PITCH_DN`, `FLAPS_TO` 0.4, `LINEUP_M` 12 m, `BEHIND_S` 20 s, the 0.6 m/s²
  stop, `UPW_M` 800 m, `FIN_ALIGN` 20°). Attitudes are recalled from flight-training material, not read from a POH / AFM.
- **Not run:** live mode; the app in a browser (no screenshot was taken in this round: the change is in the engine, measured
  by the harness and the traces); a real phone.

## 11. Fix round 4, iteration 2 - recheck findings F1-F12 (2026-11-14)

The recheck of round 4 (section 10) raised twelve findings: two major (F1 a weekend single's implausible reconstructed
climb-out, F2 case S's line-up) and ten minor (F3-F12). This iteration changed `js/live/{traffic,motion,ground,classifier}.js`,
`tools/traffic/{replay_engine,od3_trace}.mjs`, `tools/video/{lib,render}.mjs` and these docs (nothing committed;
`js/live/parking.js`, the app files and every OD4-owned file were not changed). Every change and constant is written up in
`docs/phase2_traffic.md` §4 ("Fix round 4, iteration 2"); the video part (F9) in `docs/phase3_video.md` section 14. Cases
are named by window, class and an anonymous label: 'case W1' (the weekend single of F1), 'case S' / 'case P' (the OD3
cases), weekday 'case A' (the single of F8), never by time.

### 11.1 Method

- **Before** = the engine at the end of section 10 (a copy kept in the scratch directory), measured with the FINAL harness
  of this iteration; **after** = the final engine. Both at `--lookahead 120` (decision (c), the primary result) and at the
  packs' 60 s. `node tools/traffic/replay_engine.mjs <w> --strict --open app [--lookahead 120]`, 10-Hz frames,
  deterministic. The before run reproduces the round-4 numbers of section 10.4 exactly on every gate that existed then.
- **Reproduce first.** Each finding was reproduced in the before engine with a gate (new where none counted it) or a
  10-Hz probe of the case, its cause found in the code, fixed, and re-measured; probes are local scripts in the scratch
  directory (they print types and times and are not committed).
- **Looked at like a pilot**: cases W1, S and P per 0.1 s (height, speed, heading, pitch, bank, flaps, label); the OD3
  traces (`node tools/traffic/od3_trace.mjs S|P`, `out/od3/trace_case_{S,P}.{json,csv}`, local).
- The engine files measured below are the final ones (sha256 prefixes: `traffic.js` 5fd978f57963, `motion.js`
  d2d0e690282a, `ground.js` ec030d03a2c2, `classifier.js` f963f8f7cf95; harness `replay_engine.mjs` d667643f37c9); the
  video snapshots of `docs/phase3_video.md` section 14 hold the same engine files.

### 11.2 New and changed gates (harness `r4i2Frame`, all limit 0)

- `low_bank_frames` (F1): a PLANNED airborne body (plan / xplan / continuation) below 300 ft banking more than max(25°, 15°
  at 100 ft rising to 35° at 300 ft) + 0.5°. INFO: the same on fix-to-fix data (`low_bank_data_frames`) and with a 400-ft
  ceiling (`low_bank_400_frames`).
- `pivot_in_place` (F3): a fixed-wing ground body turning > 30° while its reference point moves less than min(0.5 m,
  0.2 x the main-gear track).
- `ground_slow_fast_roll` (F5): planned ground motion at ≥ 0.75 VR for more than 12 s (INFO: on data).
- `label_flicker` (F7): a label run shorter than 1 s that is not an event label (touchdown / lift-off inside it); flips
  of the '(provisional)' suffix only are INFO (`label_provisional_flips`); 'Parked' → 'Stopped' without movement counts.
- `label_final_arriving` (F6): 'Arriving' on a body lined up with a final (≤ 15°, ≤ 100 m beside the extended centreline,
  ≤ 5 km out), descending, below 2,000 ft.
- Changed: `label_overflight_hwd` looks 300 s back for HWD final-approach evidence (was 120 s; F6); `label_lineup_misaligned`
  counts at any speed (was < 5 kt; F1); the rest gates allow the reference-point displacement of a pivot about the inner
  main wheel (≤ 0.02 m + track / 2 x the heading change; F3); `teleports_attitude` excludes re-appearances after a
  'removed' / 'far' absence (F12); `hard_stops` now logs its cases (`hardLog`).

### 11.3 Findings: reproduction, cause, change, status

| # | Finding | Reproduced (before) | Cause | Change | Status (after, 120 s) |
|---|---|---|---|---|---|
| F1 (major) | Weekend single 'case W1': 120-s reconstructed take-off with a 35° turn at 29-49 ft, 70 ft/min for 20 s, a pivot at the hold, a grass taxi, 'Lined up' / 'Take-off roll' labels while misaligned | 10-Hz probe; `low_bank_frames` 26 / 108 / 0 / 215 / 284 / 0 / 0; `label_lineup_misaligned` 1-6 per window | `takeoffAir` accepted any climb-out that reached the first airborne fix (no low-height bank, minimum-climb or stall check); the line-up label had a 5-kt limit; 'Take-off roll' was promoted from any acceleration | `climbOutOk` (bank ≤ max(25°, 15° → 35° over 100-300 ft), climb ≥ 0.35 x the table over > 15 s, speed ≥ 1.05 x stall), refined W grid, a second plan pass with 6° bank tolerance (`BANK_TOL`), a 14° early-turn rule; longer finals for landings; line-up labels (section 11.2) | **W1 fixed**: waits lined up on 28R with take-off flaps, rolls from rest, lifts off at 47 kt (7.3° pitch) and climbs STRAIGHT (0° bank) at ~330 ft/min to its first fix (52 ft); `label_lineup_misaligned` 0 everywhere. `low_bank_frames` 24 / 1 / 0 / 13 / 7 / 0 / 0 remain - all from the tolerance pass (12 plans in four windows, ≤ 6° over the rule), traded for hidden take-offs; **m3 hides 1 / 2 / 0 / 2 / 3** (open, 11.7) |
| F2 (major) | Case S: line-up yaw 299.6 → 294.4° at 1 kt and an 18°/s snap-back; a 10-14-kt sawtooth line-up with 23°/s turns; a pivot at the FBO exit | OD3 trace + probe | the wait after the line-up lost the nose blend; the line-up speed was the taxi profile's (corner speeds from 3 m/s² lateral); the line-up straight joined the axis from 1.5 m beside it | `profilePath` line-up section (monotone, 0.6 m/s² / 12°/s / 5.8 kt, rungs to 25 kt and none), on-axis line-up straight, nose blend kept in the wait / rolling start; inner-wheel pivots (F3) | **Fixed**: constant 7.7-7.8 kt line-up, nose 290.8 → 299.9° monotone over ~2 s while joining the centreline, no snap-back, rolling start at 6.8-7.8 kt (11.5); `pivot_in_place` od3s 10 → 1 (a single's fix-following taxi turn, not case S) |
| F3 | Ground bodies pivoting about the reference point | `pivot_in_place` 59 / 30 / 13 / 43 / 84 / 10 / 27 | turn rate limited, position not: a turn at 0 kt spun the main-gear midpoint in place | pivot about the inner main wheel (`c.po` offset, `PIVOT_V`, `PO_FADE_M`), in place only where a wheel would leave the pavement | 3 / 6 / 2 / 3 / 3 / 1 / 0 (fix-following taxi turns at pavement edges, `counters.pivotInPlace`, and 0.4-0.5-m moves just under the gate) |
| F4 | Bodies at rest over buildings / overlapping (REST LOCK); touch-and-go lift-off at 44-47 kt below the 47-48-kt stall estimate | `fw_in_building_frames` 6 / 0 / 0 / 25 / 84 / 0 / 6, `ground_overlap_frames` pat 13 | the lock froze the pose before `GroundPhysics` could push it clear; lift-off speed clamped to the reported speed only | once-per-lock push along the nose (0.5-6 m, `PUSH_M`); lift-off ≥ 1.05 x stall unless the climb-out fix was slower (`recon_substall_samples` 0 everywhere) | **partly**: buildings weekday 25 → 24, weekend 84 → 60, heli 6 and od3p 6 unchanged; overlaps pat 13 → 10; `air_substall_samples` unchanged at 0-2 (data low passes) |
| F5 | Long constant-speed touch-and-go / landing rolls just under 0.9 VR | `ground_slow_fast_roll` 138 / 168 / 0 / 91 / 92 / 0 / 103 | the 0.9-VR / 8-s rule let a roll sit at 0.85 VR | ≤ 12 s at ≥ 0.75 VR on rolling starts, touch-and-goes and landing roll-outs | 52 / 9 / 0 / 2 / 0 / 0 / 0 (heli: landing roll-outs whose observed exit fix is fast; not broken down further) |
| F6 | Case P labelled 'Overflight' for 120 s while descending 8 km SE; 'Arriving' on an aligned final | `label_final_arriving` 103 / 37 / 0 / 24 / 78 / 0 / 43; `label_overflight_hwd` (300-s window) pat 170, weekend 286 | the classifier decided 'overflight' before any pattern / final evidence; 'Arriving' had no final rule | `arrivingField` (descending toward the field, < 10 km, < 6,000 ft → 'pending'), the overflight decision waits 60 s after such a fix or a pattern-leg fix; 'Arriving' aligned with a final < 2,000 ft → 'Final'; nearest-centreline end | `label_final_arriving` 0 everywhere; case P: 'Arriving' → 'Final' (no 'Overflight'); `label_overflight_hwd` **pat 122, weekend 154** (open) |
| F7 | Label flicker (0.1-0.7-s runs) | `label_flicker` 34 / 62 / 11 / 59 / 78 / 16 / 19 | no hysteresis between calm ground labels, the lined-up roll start, pattern-leg steps back, a still body's end of signal | targeted holds (11.2 / phase2_traffic.md F7), 'Stopped · no signal' | 15 / 41 / 8 / 33 / 39 / 0 / 6 (remaining: provisional / leg changes of fix-following traffic, not analysed one by one) |
| F8 | Weekday single 'case A': 'Low pass' and full flaps right after a take-off roll | probe | the fix label ('low pass' / 'final') was shown on a climbing body; flaps followed the label | 90-s after-take-off rule in `labelPost`; flaps ≤ the take-off setting (`TO_KEEP_S`) | fixed in this iteration's probe ('Climbing out' with the take-off flaps, then 0); not re-probed on the final engine, whose later changes do not touch this rule |
| F9 | Video snapshots from mid-round engines | snapshot manifests | the Phase 3b snapshots froze the engine of the moment | `render.mjs snapshot --refresh=engine`; re-scout, re-plan, determinism, spot stills on the final engine | done (`docs/phase3_video.md` section 14) |
| F10 | `od3_trace` used the wrong speed table | trace | `speedsOf(null)` after the hero's track ended | speeds cached while the track lives | fixed |
| F11 | A planned fallback final gained 11 kt at 5 m/s² and lost 48 kt at 3-4.5 m/s² | `air_accel_samples` | `airSeg` curves took the speed profile of their end speeds | re-timed to ramps ≤ 1.15 x accTO (`retimePath`) | `air_accel_samples` 13 / 8 / 5 / 9 / 28 / 0 / 3 (pat 4 → 8: fix-to-fix data and plan joins of non-HWD traffic, open) |
| F12 | Live mode: a silent low-pass continuation re-appeared with a 284-ft / 42° jump | `teleports_attitude` (60 s) weekend 1 | the late anchor was the continuation's END state, already passed by the display | anchor dead-reckoned to the display time (`anchorAt`) | `teleports_attitude` 0 at 60 and 120 s in every window |

### 11.4 Results: strict harness, before → after, all seven windows

Cells: **before → after at 120 s** (**bold** = still failing) (before → after at 60 s). `--open app`, 10-Hz frames unless
the gate says samples (1 Hz). Gates that are 0 before and after in every window at both lookaheads are listed below the
table.

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| teleports_signal_hwd | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| ghost_parked_frames | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) |
| hard_stops | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| grass_route_frames | 0 → 0 (0 → 0) | 5 → **6** (5 → 8) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 35 → **32** (34 → 30) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| ground_overlap_frames | 0 → 0 (0 → 0) | 13 → **10** (12 → 12) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| fw_in_building_frames | 6 → **6** (6 → 6) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 25 → **24** (25 → 24) | 84 → **60** (84 → 60) | 0 → 0 (0 → 0) | 6 → **6** (6 → 6) |
| off_reports_samples | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| air_overspeed_samples | 0 → 0 (0 → 0) | 7 → **7** (7 → 7) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 4 → **2** (3 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| air_climb_samples | 58 → **59** (58 → 59) | 65 → **65** (65 → 65) | 3 → **3** (3 → 3) | 24 → **21** (24 → 21) | 101 → **103** (104 → 106) | 3 → **3** (3 → 3) | 23 → **23** (23 → 23) |
| low_air_off_runway_frames | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 21 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| air_float_runway_frames | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| air_substall_samples | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| label_roll_flicker | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| tg_no_contact | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| m3_hidden_runway_consistent | 1 → **1** (2 → 2) | 0 → **2** (0 → 2) | 0 → 0 (0 → 0) | 0 → **2** (0 → 2) | 1 → **3** (1 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| air_accel_samples | 13 → **13** (13 → 13) | 4 → **8** (4 → 8) | 5 → **5** (5 → 5) | 9 → **9** (9 → 9) | 28 → **28** (28 → 28) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| ground_fast_roll_frames | 22 → **22** (22 → 22) | 20 → **20** (20 → 20) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 33 → **33** (33 → 33) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| teleports_attitude | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| liftoff_plateau_frames | 18 → **18** (18 → 18) | 21 → **21** (21 → 21) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 229 → **7** (7 → 7) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| label_takeoff_slow | 0 → 0 (0 → 0) | 7 → 0 (6 → 0) | 3 → **1** (3 → 1) | 8 → **10** (8 → 10) | 16 → **13** (10 → 10) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| label_runway_end | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| label_lineup_rolling | 1 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 2 → 0 (2 → 0) | 1 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| rest_pose_change_frames | 0 → 0 (0 → 0) | 0 → **1** (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **2** (1 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| label_lineup_misaligned | 6 → 0 (3 → 0) | 6 → 0 (6 → 0) | 0 → 0 (0 → 0) | 3 → 0 (3 → 0) | 5 → 0 (3 → 0) | 1 → 0 (1 → 0) | 2 → 0 (2 → 0) |
| pitch_phase_samples | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 1 → **1** (1 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| roll_turn_samples | 0 → **1** (0 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 8 → **3** (5 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| ground_stall_frames | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| roll_start_yaw_frames | 33 → **18** (25 → 18) | 73 → **47** (73 → 47) | 54 → **56** (54 → 56) | 57 → **41** (57 → 41) | 82 → **56** (83 → 59) | 8 → 0 (8 → 0) | 26 → **19** (26 → 19) |
| taxi_hole_stop_frames | 0 → 0 (0 → 0) | 92 → **92** (92 → 92) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| label_overflight_hwd | 0 → 0 (59 → 59) | 170 → **122** (221 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 286 → **154** (462 → 235) | 0 → 0 (0 → 0) | 0 → 0 (58 → 58) |
| low_bank_frames | 26 → **24** (0 → 0) | 108 → **1** (108 → 1) | 0 → 0 (0 → 0) | 215 → **13** (215 → 13) | 284 → **7** (140 → 7) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| pivot_in_place | 59 → **3** (57 → 2) | 30 → **6** (31 → 3) | 13 → **2** (13 → 2) | 43 → **3** (44 → 3) | 84 → **3** (84 → 5) | 10 → **1** (12 → 1) | 27 → 0 (27 → 0) |
| ground_slow_fast_roll | 138 → **52** (138 → 52) | 168 → **9** (168 → 9) | 0 → 0 (0 → 0) | 91 → **2** (91 → 2) | 92 → 0 (92 → 0) | 0 → 0 (0 → 0) | 103 → 0 (103 → 0) |
| label_flicker | 34 → **15** (34 → 13) | 62 → **41** (66 → 45) | 11 → **8** (11 → 8) | 59 → **33** (59 → 33) | 78 → **39** (76 → 38) | 16 → 0 (16 → 0) | 19 → **6** (19 → 6) |
| label_final_arriving | 103 → 0 (102 → 0) | 37 → 0 (37 → 0) | 0 → 0 (0 → 0) | 24 → 0 (24 → 0) | 78 → 0 (78 → 0) | 0 → 0 (0 → 0) | 43 → 0 (43 → 0) |

Zero before and after in every window at both lookaheads: `teleports_engine`, `slow_liftoff`, `hops`, `air_hover_frames`, `heli_in_bldg_frames`, `label_contradictions`, `misaligned_transitions`, `stale_on_runway_frames`, `stale_overlap_frames`, `fast_off_runway_frames`, `landing_roll_speed_rise`, `liftoff_off_runway`, `touchdown_off_runway`, `ground_air_reappear`, `taxi_label_fast_frames`, `air_pair_close_frames`, `recon_substall_samples`, `label_vertical_sense`, `label_base_aligned`, `label_taxi_stopped`, `tg_label_frames`, `fast_ground_fixes`, `label_climbout_leg`, `label_hold_on_runway`, `liftoff_pitch_low`, `touchdown_pitch_bad`, `pitch_rate_frames`, `label_taxi_still`, `snapshot_drift`, `planted_reappear`, `planted_low_air_box`, `planted_open_burst`, `d1_late_flag_forget`.

Failed gates (120 s): heli 17 → 15, pat 22 → 21, night 8 → 9, weekday 21 → 20, weekend 26 → 22, od3s 6 → 2, od3p 11 → 7
(60 s: heli 16 → 15, pat 22 → 20, night 8 → 9, weekday 21 → 20, weekend 26 → 22, od3s 6 → 2, od3p 12 → 8). The one new
failing gate is night `label_lineup_rolling` 1 (one 0.1-s frame between two log seconds, not traced). **RESULT: FAIL in all
seven windows, before and after** (residuals: 11.7). New engine counters at 120 s: `climbOutBankTol` (plans needing the
bank tolerance) heli 1, pat 3, weekday 3, weekend 5; `landingLongFinal` night 1, pat 3, weekday 4, weekend 5;
`lineupFaster` (a quicker line-up rung) 1-2 in five windows; `airSegRetimed` pat / od3p 1; `pivotInPlace` heli 4, weekend 2.

### 11.5 Cases W1, S and P, per 0.1 s, checked like a pilot

**Case W1 (weekend single, take-off, 28R; final engine, 120 s).** Taxis onto 28R at ~2 kt with the nose blending
272 → 299.9° over ~3.5 s, stops lined up and waits ~8 s with the take-off flaps (0.40), rolls from rest at ~1 m/s² for
23 s, rotates over the last ~2.5 s (0 → 7.3°) and lifts off at 47 kt; climbs straight ahead on 299.9° at 0° bank, 8° nose
up, ~330 ft/min, accelerating 49 → 64 kt, to its first airborne fix (52 ft, ~10 s after the lift-off), then follows the
data. Labels: Lined up 28R → Take-off roll 28R → Climbing out → Climbing out 28R (all provisional while reconstructed).
Pilot's note: the climb to the first fix is shallow because the fix itself is low (52 ft) - the data, not the plan.

**Case S (light-jet take-off, 28L; `node tools/traffic/od3_trace.mjs S`).** Holding short with no rest move (0
rest-pose changes, 0 planned pivots); the taxi onto the runway at a constant 7.7-7.8 kt (line-up rung C: its 50-s hole
leaves no time for the 5.8-kt rung with a roll inside the AFM range), joining the centreline from 3.3 m left at ~8° and
turning the nose 290.8 → 299.9° monotonically in ~2 s; 'Lined up 28L' for 5.7 s, the speed 7.8 → 6.0 kt at the roll start
(the line-up's monotone section ends at the rolling-start speed), then the roll at ~1.75 m/s² (f = 1.15 x the table) to
85 kt in 535 m (1,185 m of 28L left), heading 299.9° and ≤ 0.1 m off the centreline from the roll start (the trace's
`heading_spread_on_centreline_deg` 6.4 includes the last 5 s of the line-up on runway pavement); rotation 1.6° (-2 s) →
7.7° at lift-off, max 11° in the first 30 s, 887 ft/min 10 s after the lift-off, no height drop. Largest airborne speed
change 2.06 m/s² in the first 0.1 s (one frame, as in round 4). Labels: Parked → Taxiing → Holding short → Taxiing →
Lined up 28L → Take-off roll 28L → Climbing out → Climbing out 28L → Crosswind 28L → Departing; no label run under 1 s.

**Case P (single-turboprop landing, 28L; `od3_trace.mjs P`).** Arriving → Final 28R (provisional) for 3.6 s at ~5 km
(the track was then nearer the 28R extended centreline) → Final 28L; flare 0.1 → 5.0° over the last ~4 s, touchdown 411 m
past the 28L threshold on the centreline at 80.7 kt, 5.0° nose up, -223 ft/min, no height rise before it; landing roll
on the centreline (≤ 0.4 m off), runway taxi, turn-off labelled 'Taxiing on the runway 28L' → 'Taxiing' (the 0.5-s
'10R/28L' of an intermediate build is gone), holding short, taxi, 'Stopped' → 'Stopped · no signal'. No label run under
1 s; 0 ground stall frames, 0 rest moves, 0 samples off pavement. The trace's largest ground acceleration, 3.6 m/s² at
+79.7 s, is the inner-wheel pivot starting at its full rate at the hold (reference point 0 → 0.7 kt in one frame);
the lowest final pitch, -5° 60 s before touchdown, is a 1,446-ft/min interpolated descent between fixes (data).

### 11.6 Video (F9)

The two video snapshots were refreshed with the final engine files (`render.mjs snapshot --refresh=engine`; renderer,
shaders, models and data kept frozen), both cases re-scouted and re-planned, all plan gates pass (job overrides: two
removed as no longer needed, one added for the case P roll-out, with its reason), determinism 15 / 15 frames identical
in two fresh runs and 15 / 15 after rendering earlier frames, and ten spot stills were rendered and looked at. Details:
`docs/phase3_video.md` section 14.

### 11.7 Residuals (not fixed; all measured above)

- **Hidden take-offs although a runway is consistent** (`m3_hidden_runway_consistent` heli 1, pat 2, weekday 2, weekend
  3; before 1 / 0 / 0 / 1): rolling starts or touch-and-goes whose next airborne fix can only be reached with a 35-45°
  turn below 300 ft or a climb-out acceleration of 1.5-3.4 m/s², even with the 6° tolerance. This is the conflict F1
  leaves between the owner's M3 rule (hide only when no runway is consistent) and a plausible climb-out; one of them (a
  weekend rolling touch-and-go at 47-52 kt) is the `hard_stops` 1: the hidden fallback 'wait' stops the body at once
  while it fades out. Owner question: hide such a take-off, or draw the least implausible turn without a limit?
- `low_bank_frames` 24 / 1 / 0 / 13 / 7 (tolerance plans, ≤ 6° over the rule); `label_overflight_hwd` pat 122, weekend
  154 (fewer than before, 170 / 286; at 60 s pat 173, weekend 235, heli and od3p 58-59 - the 300-s gate window now
  catches overflight labels on traffic that flies a pattern minutes later; not analysed track by track);
  `label_flicker` 15 / 41 / 8 / 33 / 39 / 0 / 6; `ground_slow_fast_roll` heli 52; `pivot_in_place` 1-6 per window.
- On the last line-up rung the taxi may still speed up on the runway and slow to the 5.8-kt rolling start (od3s single:
  4 → 9 → 6 kt); case P's 3.6-s 'Final 28R' at 5 km; the pivot about the inner wheel starts at its full rate (11.5);
  night `label_lineup_rolling` 1 frame; weekday `label_takeoff_slow` 8 → 10 and pat `air_accel_samples` 4 → 8 (not
  analysed); `fw_in_building_frames` heli 6, od3p 6, weekday 24, weekend 60 and the other round-3 / round-4 residuals of
  section 10.6 that this iteration did not touch.

### 11.8 Other checks, wanted, inferred, not verified

- `node --check` on every edited JS file: OK. `python3 -I -B tools/check_airport.py`: ALL HARD CHECKS PASSED (run after
  these docs were written).
- **Wanted** (packages this iteration does not own): none new; the round-4 wants (section 10.7: `disp.flapsF` in the OD4
  runtime, `modelDims`) stand.
- **Inferred, not sourced** [inf]: every new constant - `LU_LEN` 60 m and `LU_RUNGS` (5.8 / 8 / 10 / 25 kt, 0.6-2.0 m/s²,
  12-25°/s), `LOW_BANK_*` / `BANK_HI_*` (15° at 100 ft → 35° at 300 ft), `CLIMB_BANK_MIN` / `TG_BANK_MIN` 25°, `BANK_TOL`
  6°, the 14° early-turn chord, `CLIMB_MIN_K` 0.35 over `CLIMB_MIN_S` 15 s to `CLIMB_TOP_FT` 400 ft, `LO_STALL_K` 1.05
  (stall = ACD approach speed / 1.3), `PIVOT_V` 0.5 m/s, `PO_FADE_M` 6 m, `PUSH_M` 6 m, `SLOW_FAST_K` 0.75 / `SLOW_FAST_S`
  12 s, `LABEL_HOLD_S` 1.5 s, `LEG_BACK_S` 5 s, `CALM_HOLD_S` 1 s, `TO_KEEP_S` 90 s, the classifier's `ARR_*` (10 km,
  6,000 ft, 30°, 60 s, -300 ft/min, 300 m closing). The bank limits are recalled training practice (no turns below
  ~400 ft, ≤ 30° in the pattern), not read from a handbook.
- **Not run:** live mode; the app in a browser beyond the video pipeline's frames; a real phone; the reviewer's probes
  for F8 (case A) and F12 on the final engine (F12 is measured by `teleports_attitude` at 60 s).

## 12. Fix round 4, iteration 3 - recheck findings F1-F10 (2026-11-14 / 2026-11-20)

The recheck of iteration 2 (section 11) raised ten findings: three major (F1 the PC-12 video's landing-roll stutter, F2 hidden
take-offs that make an aircraft vanish, F3 clock times of individual aircraft events in this file) and seven minor (F4-F10). This
iteration changed `js/live/{traffic,motion,ground,aircraft}.js`, `tools/traffic/{replay_engine,od3_trace}.mjs`, `tools/video/lib.mjs`,
`tools/check_airport.py` and the docs (`js/live/classifier.js`, `parking.js`, the app shell and every OD4-owned file were not changed).
It was interrupted once by the account usage limit (its partial work was checkpointed as WIP) and finished in a restart, which
re-measured everything below on the final files. Every change and constant is written up in `docs/phase2_traffic.md` §4 ("Fix round 4,
iteration 3"); the video part in `docs/phase3_video.md` section 15. Cases are named by window, class and an anonymous label, never by
time (D1): 'case P' / 'case S' (the OD3 heroes), weekend 'case H' (an aerobatic single) and 'case J' (a business jet), weekday 'case A'
(a single of iteration 2's F8), 'case T2' (a light single's touch-and-go; round 5, R8 (numbered R9 in round 5, corrected in round 5 iteration 3): it was called a light twin here before), weekend 'case W1' (iteration 2's F1 single).

### 12.1 Method

- **Before** = the engine at the end of section 11 (sha256 prefix of `traffic.js` 5fd978f57963), measured with the FINAL harness of
  this iteration; **after** = the final engine. Both at `--lookahead 120` (decision (c), the primary result) and at 60 s;
  `node tools/traffic/replay_engine.mjs <w> --strict --open app --lookahead 120|60`, 10-Hz frames, deterministic. Every harness run
  used a frozen copy of the engine (the working tree kept changing during the measurement); the final files are `traffic.js`
  56d24f9f7e91, `motion.js` b7a2c919ef7b, `ground.js` d793ac304a27, `classifier.js` f963f8f7cf95 (unchanged), `parking.js`
  24d5c0f2d885 (unchanged), harness `replay_engine.mjs` 3369690e691c (`aircraft.js` changed once more after the runs - one flap rule
  line, which the harness does not load; F4 below).
- **Reproduce first.** Each finding was reproduced in the before engine with a gate (new where none counted it, 12.2) or a 0.1-s probe
  of the case, its cause found in the code, fixed and re-measured. The probes are local scripts in the scratch directory (they print
  types and times and are not committed).
- **Looked at like a pilot**: cases P, S, H, J, A, T2 and W1 per 0.1 s (height, speed, heading, pitch, bank, flaps, label, target
  mode); the OD3 traces (`node tools/traffic/od3_trace.mjs S|P`); the two video scouts frame by frame (drawn speed against shown speed,
  yaw rate, flaps, pitch); spot stills of both videos and app snapshots of the SF50's flaps (all looked at; local only).

### 12.2 New and changed gates (harness `r4i3Frame` / `r4i3All`, all limit 0)

- `roll_yaw_rate_frames` (F1): on the ground on a runway (rectangle + 3 m), faster than 30 kt in both frames, the drawn heading turning
  faster than 3°/s over 0.3 s. `roll_speed_mismatch_frames` (F1): the same bodies, the drawn position's speed over 0.3 s differing from
  the shown speed (`disp.gs`) by more than 3 kt.
- `hard_stops_fade` (F2): a body drawn on the ground faster than 20 kt whose drawn speed falls below 2 kt within 2 s, WHATEVER its
  alpha (a fade-out does not excuse a stop). `hidden_rolling` (F2): a body drawn on the ground faster than 20 kt faded out by a hidden
  target (not a re-placement, a hangar or the edge of the view).
- `liftoff_pitch_dip` (F5): within 3 s after a drawn lift-off at HWD, the pitch more than 1.5° below its highest value since the
  lift-off. `label_landing_roll_rotating` (F6): 'Landing roll' on a ground body accelerating (> 0.3 m/s over 1 s) with the nose up
  (> 2°).
- `off_pavement_moving_frames` (F8): a moving fixed-wing ground body with a wheel off the physics' pavement in ANY target mode
  (`grass_route_frames` counts route mode only; the target mode is logged, `off_pave_moving_by_mode`).
- `low_bank_landing_frames` (F9): a planned landing / touch-and-go approach below 200 ft banked more than 15° (+ 0.5).
- Changed: `low_bank_frames` counts a FORCED take-off plan (F2: an aircraft already rolling on a runway, drawn with the least
  implausible climb-out instead of being hidden) as INFO `low_bank_forced_frames` - its excess over the limits is that plan's design
  and the owner question of 12.6; `ground_slow_fast_roll` counts only the PLANNED frames of a run above 0.75 VR (a run of 6 s of
  observed roll fixes between a planned re-acceleration and a planned lift-off was counted as 16 s of planned motion; the rest is INFO
  `ground_slow_fast_roll_reported`).

### 12.3 Findings: reproduction, cause, change, status

| # | Finding | Reproduced (before, 120 s) | Cause | Change | Status (after) |
|---|---|---|---|---|---|
| F1 (major) | Case P's landing roll stutters (52 → 43 → 37 → 50 kt drawn while 50 kt is shown) and yaws 4° at 50 kt; covered by a `heroAcc 3` plan-gate override | `roll_yaw_rate_frames` 131 / 650 / 65 / 470 / 546 / 0 / 47, `roll_speed_mismatch_frames` 81 / 231 / 39 / 111 / 185 / 0 / 34; video P plan gate 2.52 px/frame² | the fix-to-fix Hermite between roll fixes whose times jitter by 0.1-0.3 s (its speed is the reported one, its length the chord's); trail kinks where routes / plans / fixes join the axis; the release from 'behind' restarting the trail at a body beside the centreline; route roll-outs turning off at roll speed; a body held at its trail end still showing its speed | roll smoothing on observed fixes (reported speed integrated + kernel-mean residual corrections, smoothed speeds), nose held on the runway axis on a roll, lateral fade after 'behind', yaw-limited roll-out profile, shown speed = drawn speed at the trail end (`docs/phase2_traffic.md`) | **fixed**: both gates 0 in every window except `roll_yaw_rate_frames` night 3, weekday 6 (12.7); case P's roll-out in the video: drawn - shown ≤ 0.14 kt and yaw 0°/s over frames 1187-1930; the plan gate of `c-roll-dolly` 0.22 px/frame² with NO override (the job's `heroAcc 3` is removed) |
| F2 (major) | Hidden take-offs rose to 8; case H stops from 47 to 0 kt in 0.2 s mid-runway while it fades, case J vanishes at the hold and re-appears airborne | `m3_hidden_runway_consistent` 1 / 2 / 0 / 2 / 3, `hard_stops` weekend 1, `hard_stops_fade` 0 / 2 / 0 / 1 / 2, `hidden_rolling` 0 / 2 / 0 / 1 / 2 | the M3 fallback was a 'wait' at the last fix with a 0.4-s fade, also for aircraft already rolling | an aircraft already rolling on a runway is never hidden (forced least-implausible plan); any other M3 hide fades over 1.5 s while the body keeps its speed and direction | **fixed for rolling aircraft**: case H rolls on and climbs out (12.5); `hard_stops`, `hard_stops_fade`, `hidden_rolling` 0 everywhere; `m3_hidden_runway_consistent` 1 / 0 / 0 / 1 / 1 at 120 s (heli 2 at 60 s) - none rolling, **owner question** (12.6) |
| F3 (major, D1) | Some wording said more about single aircraft than D1 allows, and `check_airport.py` did not look for event times | text | the D1(d) scan tested flagged-type / window pairs only | reworded by window and an anonymous label; new hard check `d1_event_times` (12.8) | **fixed**: `python3 -I -B tools/check_airport.py` ALL HARD CHECKS PASSED, 0 clock times next to an aircraft event in 235 committed text files (13,254 units), 9 / 9 planted cases right |
| F4 | The SF50 retracts its take-off flaps on the taxi onto the runway and extends them again lined up (filmed) | video S trace: 0 → 15 at the hold, 15 → 0 taxiing, 0 → 15 lined up; app snapshot on that taxi: 0° | `flapRule` returned 0 for 'taxi'; no hold-to-runway state | take-off setting latched from the hold / run-up / line-up through 'taxi' / 'runway_taxi' (view latch + the engine's `tr._toFl`) | **fixed**: video S 0 → 15° at the hold (frames 959-999), held to 400 ft in the climb (frame 2867); the app snapshot on the taxi onto 28L draws 15° (was 0°) |
| F5 | The SF50's nose drops 2.8° just after lift-off at 0-1 ft | `liftoff_pitch_dip` 0 / 2 / 0 / 0 / 12 / 10 / 0 | the rotation hold needed vy > 0.3 m/s | lift-off attitude held 4 s while not descending, then blended; the attitude reached held within 1° for 3 s | **fixed**: 0 in every window; case S 8.3 → 8.5 → 9.0° and held (video and trace) |
| F6 | 'Low pass' at and after lift-offs (case A 2.2 s at 46-50 ft), 'Landing roll' flashes on take-off rolls | probe; `label_landing_roll_rotating` 0 / 0 / 0 / 0 / 7 / 0 / 0 (60 s: heli 3, od3p 3) | the lift-off latch was set only from roll labels, not from a fix-following lift-off | latch on the first airborne frame after a roll ≥ 0.6 VR; inside it 'Climbing out' when not descending; no 'Landing roll' on an accelerating, rotating body | **fixed**: case A reads Lined up → Take-off roll 28R → Climbing out 28R → Climbing out → Crosswind 28R; `label_landing_roll_rotating` 0; `label_flicker` 15 / 41 / 8 / 33 / 39 / 0 / 6 → 11 / 24 / 4 / 19 / 34 / 1 / 7 (no 'Take-off roll / Touch-and-go → Low pass → Climbing out' run left among the logged ones; one pat 'Climbing out → Low pass (~1 s) → Climbing out' on a fix-following climb remains) |
| F7 | Case T2 rolls ~20 s at a constant 41.4-41.7 kt | probe | the plateau of the 0.75-VR rule | no steady part > 3 s in the first pass (`vFit`); no approach floating > 6 s below 15 ft (the later touchdowns floated: weekday `air_float_runway_frames` 50 in a mid-iteration build) | **fixed**: T2 brakes 43 → 30 kt, 3 s at the bottom, accelerates to its lift-off; every touch-and-go of the weekday probe has a plateau ≤ 3 s; `ground_slow_fast_roll` 0 everywhere |
| F8 | Case W1's planned taxi out of the run-up area 'on grass' at 9.4 kt; 'Lined up' 18° off the axis | probe; `off_pavement_moving_frames` 9 / 6 / 1 / 0 / 71 / 0 / 11 | no pavement check on planned taxi connectors | paved connector search (`pavedEnds`), 'Taxiing on the runway' while > 10° off the axis, no second pivot dwell after a plan's pivot wait | **partly**: W1's connector crosses a NAIP-seen paved shoulder of the OSM taxiway (every wheel on the physics' pavement; `site.surface()`, OSM only, says 'grass'; looked at over NAIP), at ≤ 8.2 kt; no 'Lined up' while misaligned. `off_pavement_moving_frames` 9 / 0 / 1 / 0 / 92 / 0 / 11 - route-mode turns of large aircraft and rest poses (12.7) |
| F9 | Regressions against the round-3 final: wings over buildings while taxiing, low bank on reconstructed finals | `fw_in_building_frames` 6 / 0 / 0 / 24 / 60 / 0 / 6; `low_bank_landing_frames` 0 / 91 / 0 / 19 / 78 / 0 / 0 | the building push acted on bodies at rest only; landings used the climb-out bank rule; a resting body turned back toward a target starting behind it | sideways building push for taxiing bodies; rest wait for a target starting behind; 15° below 200 ft with longer finals for planned and fallback landings | **partly**: buildings weekday 24 → 16, weekend 60 → 61, heli 6 → 12 and od3p 6 → 12 (a hangar-door entry at 2-3 kt, 12.7); `low_bank_landing_frames` 0 / 12 / 0 / 16 / 42 / 0 / 0 (`landingBankOver` 3 / 1 / 4 plans: no final within 15° fits the hole) |
| F10 | Case S leaves the FBO at 12.5 kt, brakes at 3.1 m/s² into a 25°/s turn, turns at ~2 m/s² lateral (filmed at 8x) | OD3 trace | the taxi profile's corner limits were 2 m/s² / 25°/s, braking 2-3 m/s² | gentle taxi profile first (1 m/s² lateral, 20°/s, 1.5 m/s² braking, 10 kt on aprons), start pivot as a dwell, pivot onset ≤ 40°/s² | **partly**: 10-Hz trace ≤ 8.8 kt, braking ≤ 2.1 m/s², lateral ≤ 1.3 m/s², ≤ 21°/s; in the video's 30-fps grid the BODY still brakes at 3.0 m/s² for ~0.3 s and turns at 25°/s (1.7 m/s² lateral at 7.7 kt) - the follower's own corner rule (12.7) |

### 12.4 Results: strict harness, before → after, all seven windows

Cells: before → after at 120 s (after **bold** = still failing) (before → after at 60 s). `--open app`, 10-Hz frames unless the gate
says samples (1 Hz). "(new)" = gate added in this iteration (the before column is the before engine under the new gate).

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `hard_stops` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `grass_route_frames` | 0 → 0 (0 → 0) | 6 → 0 (8 → 2) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 32 → **54** (30 → 47) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_overlap_frames` | 0 → 0 (0 → 0) | 10 → **2** (12 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `fw_in_building_frames` | 6 → **12** (6 → 12) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 24 → **16** (24 → 16) | 60 → **61** (60 → 61) | 0 → 0 (0 → 0) | 6 → **12** (6 → 12) |
| `off_reports_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 4 → 0 (4 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_overspeed_samples` | 0 → 0 (0 → 0) | 7 → **3** (7 → 3) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_climb_samples` | 59 → **59** (59 → 59) | 65 → **65** (65 → 65) | 3 → **3** (3 → 3) | 21 → **16** (21 → 16) | 103 → **101** (106 → 104) | 3 → **3** (3 → 3) | 23 → **23** (23 → 23) |
| `air_float_runway_frames` | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_substall_samples` | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 2 → **3** (2 → 3) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `label_roll_flicker` | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 1 → **2** (2 → 2) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `tg_no_contact` | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `m3_hidden_runway_consistent` | 1 → **1** (2 → 2) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 2 → **1** (2 → 1) | 3 → **1** (3 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_accel_samples` | 13 → **13** (13 → 13) | 8 → **8** (8 → 8) | 5 → **5** (5 → 5) | 9 → **9** (9 → 9) | 28 → **27** (28 → 27) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| `ground_fast_roll_frames` | 22 → **19** (22 → 19) | 20 → **5** (20 → 5) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 33 → **25** (33 → 25) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_plateau_frames` | 18 → **18** (18 → 18) | 21 → **21** (21 → 21) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 7 → **7** (7 → 7) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_takeoff_slow` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **2** (1 → 2) | 10 → **11** (10 → 11) | 13 → **10** (10 → 8) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_runway_end` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_lineup_rolling` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `rest_pose_change_frames` | 0 → 0 (0 → 1) | 1 → 0 (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_turn_samples` | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_stall_frames` | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 18 → **16** (18 → 16) | 47 → **7** (47 → 7) | 56 → **52** (56 → 52) | 41 → **27** (41 → 27) | 56 → **45** (59 → 51) | 0 → 0 (0 → 0) | 19 → **16** (19 → 16) |
| `taxi_hole_stop_frames` | 0 → 0 (0 → 0) | 92 → **79** (92 → 79) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_overflight_hwd` | 0 → 0 (59 → 59) | 122 → **122** (173 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 154 → **154** (235 → 235) | 0 → 0 (0 → 0) | 0 → 0 (58 → 58) |
| `low_bank_frames` | 24 → **24** (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 13 → **13** (13 → 13) | 7 → **15** (7 → 15) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pivot_in_place` | 3 → **5** (2 → 6) | 6 → **1** (3 → 2) | 2 → **2** (2 → 2) | 3 → **1** (3 → 1) | 3 → **1** (5 → 3) | 1 → 0 (1 → 0) | 0 → **3** (0 → 3) |
| `ground_slow_fast_roll` | 52 → 0 (52 → 0) | 9 → 0 (9 → 0) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_flicker` | 15 → **11** (13 → 9) | 41 → **24** (45 → 27) | 8 → **4** (8 → 4) | 33 → **19** (33 → 19) | 39 → **34** (38 → 33) | 0 → **1** (0 → 1) | 6 → **7** (6 → 7) |
| `roll_yaw_rate_frames` (new) | 131 → 0 (131 → 0) | 650 → 0 (650 → 0) | 65 → **3** (65 → 3) | 470 → **6** (473 → 6) | 546 → 0 (547 → 0) | 0 → 0 (0 → 0) | 47 → 0 (47 → 0) |
| `roll_speed_mismatch_frames` (new) | 81 → 0 (81 → 0) | 231 → 0 (224 → 0) | 39 → 0 (39 → 0) | 111 → 0 (111 → 0) | 185 → 0 (184 → 0) | 0 → 0 (0 → 0) | 34 → 0 (34 → 0) |
| `hard_stops_fade` (new) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `hidden_rolling` (new) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_pitch_dip` (new) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 12 → 0 (12 → 0) | 10 → 0 (10 → 0) | 0 → 0 (0 → 0) |
| `label_landing_roll_rotating` (new) | 0 → 0 (3 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 7 → 0 (7 → 0) | 0 → 0 (0 → 0) | 0 → 0 (3 → 0) |
| `off_pavement_moving_frames` (new) | 9 → **9** (9 → 9) | 6 → 0 (8 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 71 → **92** (79 → 97) | 0 → 0 (0 → 0) | 11 → **11** (11 → 11) |
| `low_bank_landing_frames` (new) | 0 → 0 (0 → 0) | 91 → **12** (91 → 12) | 0 → 0 (0 → 0) | 19 → **16** (19 → 16) | 78 → **42** (78 → 42) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |

Zero before and after in every window at both lookaheads: `teleports_engine`, `teleports_signal_hwd`, `ghost_parked_frames`, `slow_liftoff`, `hops`, `air_hover_frames`, `heli_in_bldg_frames`, `label_contradictions`, `misaligned_transitions`, `stale_on_runway_frames`, `stale_overlap_frames`, `fast_off_runway_frames`, `landing_roll_speed_rise`, `liftoff_off_runway`, `touchdown_off_runway`, `ground_air_reappear`, `taxi_label_fast_frames`, `low_air_off_runway_frames`, `air_pair_close_frames`, `recon_substall_samples`, `label_vertical_sense`, `label_base_aligned`, `label_taxi_stopped`, `tg_label_frames`, `teleports_attitude`, `fast_ground_fixes`, `label_climbout_leg`, `label_lineup_misaligned`, `label_hold_on_runway`, `liftoff_pitch_low`, `touchdown_pitch_bad`, `pitch_rate_frames`, `label_taxi_still`, `snapshot_drift`, `label_final_arriving`, `planted_reappear`, `planted_low_air_box`, `planted_open_burst`, `d1_late_flag_forget`.

Failed gates (120 s): heli 18 → 15, pat 28 → 17, night 12 → 11, weekday 25 → 19, weekend 30 → 22, od3s 3 → 2, od3p 10 → 9 (60 s:
heli 19 → 16, pat 27 → 19, night 12 → 11, weekday 25 → 19, weekend 30 → 22, od3s 3 → 2, od3p 12 → 10); the before counts include the
eight new gates. **RESULT: FAIL in all seven windows, before and after** (residuals: 12.7). INFO at 120 s: `low_bank_forced_frames` 0 /
18 / 0 / 34 / 16 / 0 / 0 (forced take-offs, 12.6); `ground_slow_fast_roll_reported` 61 / 132 / 0 / 70 / 95 / 0 / 7. New engine counters
at 120 s (per window, heli / pat / night / weekday / weekend): `takeoffForced` 0 / 2 / 0 / 1 / 2, `touchGoFloatRefused` 0 / 0 / 0 / 240 /
0 (planning candidates), `restWaitBehind` 42-388 frames per window, `fallbackBankOver` weekday 1, `rollSmoothRuns` 7-30, `behindLatFade` 1-9, `landingBankOver`
0 / 3 / 1 / 0 / 4.

Against the round-3 final (section 9.3, the reviewer's F9 list), at 120 s: `tg_no_contact` 3 / 4 / 0 / 2 / 5 / 0 / 1 (unchanged by
this iteration), `m3_hidden_runway_consistent` 1 / 0 / 0 / 1 / 1 (round-3 final 2 / 0 / 0 / 0 / 1), `fw_in_building_frames` weekday
16 (2), weekend 61 (57), `ground_overlap_frames` pat 2 (6), `air_overspeed_samples` pat 3 (3), weekday 1 (0), `off_reports_samples`
weekday 0 (0), `air_substall_samples` heli / pat / weekday 2, weekend 3, od3p 1 (0 / 0 / 0 / 8 / 0), `air_float_runway_frames` pat 4 (0),
`hard_stops` 0 (0).

### 12.5 Cases, per 0.1 s, checked like a pilot (final engine, 120 s)

- **Case P (single-turboprop landing, 28L).** Touchdown unchanged: 411 m past the threshold on the centreline at 80.7 kt, 5.0° nose
  up, -223 ft/min, no height rise before it. The roll-out on observed fixes (`gg:roll` from +8.6 s) holds 299.9° to the turn-off and
  decelerates smoothly (61.9 → 39 kt over 12 s, ≤ ~2 m/s²; the largest ground deceleration of the trace, 3.1 m/s² at +21 s, is the
  planned route braking into the exit after the last roll fix). In the video scout: drawn - shown speed ≤ 0.14 kt and yaw 0°/s at
  every ground frame above 30 kt (frames 1187-1930; was 8.9-13 kt and up to 12.6°/s at frames 1601-1634). Labels unchanged (Arriving →
  Final 28R (provisional) 3.6 s → Final 28L → Landing roll 28L → Taxiing on the runway 28L → Taxiing → Holding short → Taxiing →
  Stopped → Stopped · no signal), no label run under 1 s.
- **Case S (light-jet take-off, 28L).** FBO exit ≤ 8.8 kt (10-Hz trace; video grid 8.4 kt, 12.7); take-off flaps from the hold
  through the taxi onto 28L and the line-up to 400 ft in the climb; constant 7.7-7.8-kt line-up, roll from 6 kt at ~1.75 m/s² to
  85 kt in 535 m on the centreline (≤ 0.1 m off); rotation 1.6° (-2 s) → 8.4° at the lift-off, then 8.5 → 9.0° held, 887 ft/min
  10 s after the lift-off, no height drop. The largest ground deceleration, 3.1 m/s² at -47.8 s, is a fix-to-fix Hermite between two
  taxi fixes near the hold (9.3 → 5.2 kt in 0.6 s; data-following, 12.7).
- **Case H (weekend aerobatic single, touch-and-go 28R; F2).** Touches down on observed fixes at 54 kt, rolls 6.9 s on the
  centreline to 46 kt, rotates 0 → 6.9° and lifts off at 46 kt (forced plan), climbs straight ahead at ~470 ft/min to ~190 ft, turns
  crosswind at 20-24° bank and joins its first fix on the downwind at ~380 ft. Labels: Final 28R → Touch-and-go 28R → Climbing out 28R
  (provisional) → Crosswind 28R (provisional) → Downwind 28R (provisional) → Downwind 28R. Before: 47 → 0 kt in 0.2 s while fading,
  absent 47 s, re-appearing 944 m away.
- **Case J (weekend business jet at the hold; F2, owner question).** Taxis to the hold at 7 kt, keeps taxiing at 7 kt while it fades
  out over 1.5 s (was 7 → 0 kt within 1 s), hidden ~45 s, re-appears airborne over 28L at ~20 ft and 148 kt (fades in over 0.5 s).
- **Case A (weekday single, take-off 28R; F6).** Lined up 28R → Take-off roll 28R (27.7 s) → Climbing out 28R (lift-off at 58 kt,
  7.6°) → Climbing out → Crosswind 28R; no 'Low pass', no 'Landing roll'.
- **Case T2 (weekday light single, touch-and-go 28L; F7).** 26 s on the ground: 43 → 30.3 kt at ~0.5 m/s², 3 s at 30.3 kt,
  accelerates at ~1.4 m/s² to its lift-off. The approach to it (fix-following, before the plan) dives at 1,100-1,300 ft/min with
  -3 to -5° pitch between 93 and 41 ft and then floats ~4 s at 0-5 ft (12.7).
- **Case W1 (weekend single, take-off 28R; F8).** Run-up pivot to the path heading in the plan's own wait, then taxi (no second
  8-s 'Stopped' dwell in the final engine), ≤ 8.2 kt over the NAIP-seen paved shoulder (all wheels on the physics' pavement), 'Taxiing
  on the runway 28R' while turning on, 'Lined up 28R' once aligned; the take-off itself as in section 11.5.

### 12.6 Owner question (F2): take-offs that are still hidden

The owner's M3 rule hides a take-off only when no runway is consistent. Three take-offs are still hidden at 120 s although a runway is
consistent (`m3_hidden_runway_consistent` 1 / 0 / 0 / 1 / 1): heli 'case C' (a single-engine piston, silent on a taxilane and heard
again at ~400 ft in the crosswind turn), a weekday single turboprop (heard again at ~200 ft) and weekend 'case J' (a business jet at the
hold, heard again at ~20 ft and 148 kt 885 m away 47 s later). None was rolling on a runway: each was taxiing or holding when it fell
silent, and no take-off within the plan limits reaches its next fix in the time left (`plan fail 11`). They fade out over 1.5 s while
they keep moving and fade in at their first airborne fix. Every aircraft that WAS rolling on a runway is now drawn with the least
implausible plan instead (forced: 5 take-offs in the five hour windows, `low_bank_forced_frames` 18 / 34 / 16 frames in pat / weekday /
weekend - e.g. a light single (case T2's aircraft) turning crosswind at 26-29° bank at 190-215 ft, 3-4° over the low-height rule). **Question:** should the
three non-rolling ones also be drawn with a forced plan (taxi, line-up and roll compressed, climb-out turn without the bank limit), or
stay hidden under M3? The engine supports both (`planTakeoffForced` is limited to rolling aircraft by `FORCE_V`).

### 12.7 Residuals (not fixed; all measured above)

- `roll_yaw_rate_frames` night 3, weekday 6: a planned landing roll-out turning onto an exit (night, 4°/s at 35 kt) and a fix-to-fix
  Hermite on 28L between two roll fixes, one of which fails the roll-run test (weekday, 6.7°/s at 40 kt, a 1.8-m S-curve beyond the
  15° axis hold).
- F10 in the video grid: the follower body turns at its 25°/s limit and brakes at 3.0 m/s² for ~0.3 s in case S's first FBO turn
  (frames 156-184, 7.7-8.4 kt): the follower's look-ahead uses the 2-m/s² body limits while the profile uses the gentle 1-m/s² ones.
  Case S also brakes 9.3 → 5.2 kt in 0.6 s near the hold on a fix-to-fix Hermite (data).
- F9: `fw_in_building_frames` heli 12, od3p 12 (a single entering a maintenance hangar door at 2-3 kt, its wing tips over the door
  jamb for ~1.2 s before the door rule fades it), weekday 16 (a high-wing single leaving its hangar, 'case C1'), weekend 61 (an
  observed single turning round in front of the west T-hangars at 0.5-3 kt, wings over the row for ~5 s); `low_bank_landing_frames`
  pat 12, weekday 16, weekend 42 (no final within 15° fits the hole; the least steep is drawn, 19-25° at 55-165 ft).
- F8: `off_pavement_moving_frames` weekend 92 (route mode 49: two business jets' route turns at taxi speed with one main wheel over
  a fillet edge - the same turns as before, more frames now that the gentle profile drives them slower, and `grass_route_frames`
  weekend 32 → 54 is the same; rest 36: a business jet settling onto its hold pose; landing plans 5, fix-following 2), heli 9 and
  od3p 11 (fix-following taxi past a grass corner), night 1.
- `pivot_in_place` 5 / 1 / 2 / 1 / 1 / 0 / 3: 30-32° turns with 0.29-0.5 m of movement in fix-following taxi (`gg:herm`, `extrap`) and
  routes, just under the gate's movement limit.
- `label_roll_flicker` pat 1, weekday 2, weekend 1 (a 'Landing roll' label held 0.3-1.8 s between two other labels: rolls that turn
  into a take-off roll or into runway taxi); `air_substall_samples` weekend 2 → 3 (a forced take-off's climb-out at 50 kt against a 54-kt estimate for 1 s);
  `low_bank_frames` weekend 7 → 15 (the one logged case: an aerobatic single's planned final at 27° at 214 ft, 0.1° over the
  rule; the weekend climb-outs of section 11.7 are forced plans now, INFO); heli 24 and weekday 13 as in section 11.7; case T2's dive and short float before its touchdown (data-following air hole before the plan).
- The other gates of section 11.7 (`air_climb_samples`, `air_accel_samples`, `liftoff_plateau_frames`, `roll_start_yaw_frames`,
  `taxi_hole_stop_frames`, `label_overflight_hwd`, `tg_no_contact`, ...) are unchanged or lower and were not worked on.
- Section 2.3's table (the first run's traffic counts every 2 min in windows A and B) gave the runway-movement counts of the moment,
  i.e. how many departures and landings happened in a 3-minute span. *Round 5 (R1): coarsened to window totals; `d1_event_times`
  now reads bare hh:mm:ss under a clock column header and flags such rows.*

### 12.8 Other checks, wanted, inferred, not verified

- `python3 -I -B tools/check_airport.py`: ALL HARD CHECKS PASSED, including D1(d) (types with dated windows) and the new
  `d1_event_times` hard check (F3): a clock time (hh:mm[:ss]Z / UTC / PST / PDT) in the same sentence or table row of committed text
  as an aircraft-event word (taxied, took off, landing roll, touchdown, lift-off, touch-and-go, crossed, first seen, signal ended,
  ...) is a hit; times on the hour, either end of a span of ≥ 5 min and a screenshot's 'scene hh:mm' are not; 9 planted cases
  (`--d1-windows` runs it alone in seconds). The window B caption in `docs/phase2/SOURCES.json` no longer gives the scene minute of
  case B1.
- **Round 5, D1 fixer (recheck R1 and R9, 2026-11-20).** R1: the planted cases of `d1_event_times` are synthetic, and committed text and images were reworded, coarsened to
  window totals or masked where they said more about single aircraft than D1 allows. `d1_event_times` now also reads:
  - string literals of .py / .js / .mjs files;
  - a bare hh:mm:ss under a clock column header;
  - a scene minute in a unit that names an aircraft's event or state;
  - offsets that pin an instant in a window or run.

  Markdown list items are read with their parent items. Its 23 planted cases use times built at run time from an instant in
  no recorded hour. `python3 -I -B tools/check_airport.py`: ALL HARD CHECKS PASSED (2 min). R8 (numbered R9 in round 5): case T2's aircraft is a light single, not a twin
  (12.0, 12.5, 12.6; `docs/phase2_traffic.md` §4).
- `node --check` on every edited JS file: OK. OD3 traces refreshed (`out/od3/trace_case_{S,P}.{json,csv}`, local). App snapshots of the
  SF50 at the hold, on the taxi onto 28L, lined up and climbing (`livetest.mjs` with the reviewer's job, local): flaps 15° at each,
  0 page errors.
- **Wanted** (packages this iteration does not own): none new; the round-4 wants (section 10.7: `modelDims`) stand.
- **Inferred, not sourced** [inf]: every new constant - `ROLLSM_V` 10 m/s, `ROLLSM_ALIGN` 15°, `ROLLSM_H` 5 s, `ROLLSM_VH` 2.5 s,
  `ROLLSM_RAMP` 2.5 s, the 15-m spike rule, the 8 / 15° axis hold, the max(30 m, 1.5 s) lateral fade, `ROLL_YAW_V` 15 m/s / `ROLL_YAW_W`
  3°/s, `HIDE_FADE_S` 1.5 s, `FORCE_V` 8 m/s, the forced-plan cost weights, `LO_HOLD_S` 4 s, `LO_PEAK_S` 3 s / 1°, `TG_PLATEAU_S` 3 s,
  `TG_FLOAT_S` 6 s, the 0.3-m/s² minimum braking of `vFit`, the 150-m paved-connector search, `BLD_PUSH_V` 8 m/s, the rest wait's
  REST_LOCK_M + 1 m and 60°, `LAND_BANK_FT` 200 / `LAND_BANK_DEG` 15, `TAXI_LAT_G` 1.0 m/s², `TAXI_W_G` 20°/s, `TAXI_DEC_G` 1.5 m/s²,
  `RAMP_V` 10 kt, `PIV_ACC` 40°/s², and the gate limits of 12.2.
- **Not run:** live mode; a real phone; the full videos (the orchestrator's).

## 13. Fix round 5 - engine and video (recheck R2-R9 of round 4 iteration 3; items V1-V7, 2026-11-20 / 2026-11-21)

The recheck of iteration 3 (section 12) left nine findings open (R1 D1 - the D1 fixer's, 12.8; R2-R9 here; *corrected in round 5 iteration 3,
15.3 G9: this section numbered the last two R9 / R10 - there are nine findings, R1-R9*). This round changed
`js/live/{traffic,motion,aircraft}.js`, `tools/traffic/replay_engine.mjs`, `js/video/camera.js`, `tools/video/render.mjs` and the docs
(`ground.js`, `classifier.js`, `parking.js` and the app shell unchanged; no OD4-owned file touched). It was stopped once by a container
restart; its partial work was checkpointed as WIP and the restart re-verified every item on frozen copies, corrected what did not
hold and re-measured everything below on the final files. The video part is in `docs/phase3_video.md` section 16. Cases are named by window,
class and an anonymous label, never by time (D1): 'case S' / 'case P' (the OD3 heroes), weekend 'case W1' (a single, R4), weekend 'case J' (a
business jet), heli 'case C' (a single), and from this round weekend 'case Q1' (a high-wing single) and 'case Q2' (a low-wing single), two forced take-offs, and
pat 'case Q3' (a light single's forced take-off).

### 13.1 Method

- **Before** = the final engine of section 12 (commit f4b9c59: `traffic.js` 56d24f9f7e91) measured with the FINAL harness of this round
  (`replay_engine.mjs` 80c282d7607b; for the import of the view flap rule the frozen copy carries the final `aircraft.js`, which without the
  engine's `tr._postLand` behaves as the iteration-3 rule). It reproduces every cell of table 12.4 (0 / 1,064 differ), so the before of the
  old gates is table 12.4 and the before of the new gates comes from the same runs. **After** = the final engine: `traffic.js` e200ec261122,
  `motion.js` c9b302d72d77, `aircraft.js` 2fbc4c333138, `ground.js` d793ac304a27, `classifier.js` f963f8f7cf95, `parking.js` 24d5c0f2d885
  (the last three unchanged). Harness `node tools/traffic/replay_engine.mjs <w> --strict --open app --lookahead 120|60 --log`, 10-Hz frames,
  deterministic, on frozen copies (the after runs used harness 788d4fd65f79, which differs from the final one only by the fallback of the
  hand-over gate for an engine without `target0`).
- **The interrupted attempt's WIP** (`traffic.js` 526842f98071) was measured first, the same way. It had fixed V1 and V4. It had NOT: the
  5-deg/s roll limit below 200 ft (V2) let the bank lag hard data turns there (`roll_turn_samples` weekend 3 → 16, heli 1 → 4, weekday 1 → 5)
  and hid their bank excess (`low_bank_landing_frames` weekend 42 → 17 only because the drawn bank lagged); forced take-offs still banked
  > 20 deg below 300 ft in 126 weekend frames and slowed in 21 / 25 / 88 pat / weekday / weekend frames; `taxi_speed_mismatch_frames`
  17-37 per window; `fw_in_building_frames` weekend 61 → 66; the hand-over gate compared against the target's vertical-speed field,
  which is not the derivative of its height (below). All of that is corrected in the final engine (13.3).
- **Reproduce first, then look like a pilot**: every item has a gate (13.2) and a 0.1-s probe of its case (local scripts in `out/`, not
  committed: they print types and window seconds); the OD3 traces per second (`node tools/traffic/od3_trace.mjs S|P`); the two video
  scouts frame by frame; spot stills and app snapshots (looked at; local only).

### 13.2 New and changed gates (harness `r5Frame`, all limit 0; plan gate in `tools/video/render.mjs`)

- `postland_toflaps_frames` (V1): on the ground after a drawn landing roll with no departure since (no line-up, take-off / touch-and-go /
  stop-and-go roll, run-up, take-off plan target, flight, parking or hangar), the engine's flap target at the take-off setting;
  `postland_toflaps_view_frames`: the same for the detailed models' rule (`js/live/aircraft.js` `flapRuleOf`, now exported pure and run per
  track with its own latch).
- `low_roll_rate_frames` (V2): airborne within 3 km below 200 ft AGL, the drawn bank changing faster than 5 deg/s over 0.3 s - an UNFORCED
  roll (wing rock); INFO `low_roll_rate_turn_frames`: the same while the engine's bank is catching up with the coordinated bank of the body's
  own turn (`disp.rollCatch`, 13.3 V2).
- `taxi_speed_mismatch_frames` (V3): on the ground within 3 km, shown speed 2-30 kt, the drawn position's speed over 0.3 s more than 1.5 kt off
  the shown speed.
- `label_lowpass_after_liftoff` (V4): 'Low pass' or 'Final' within 30 s after a drawn lift-off from a roll (>= 0.6 VR) while the body climbs
  or descends slower than 300 ft/min.
- `forced_low_bank_frames` (V6): a forced take-off plan airborne below 300 ft banked more than 20 deg (+ 0.5); `forced_speed_drop_frames`
  (V6): a forced plan's airborne speed falling by more than 0.5 kt over 1 s.
- `handover_rate_frames` (V2 / V6): in the first 6 s after a take-off plan hands over to fix-following in the air, the drawn speed changing
  faster than 1.2 m/s² or the vertical speed faster than 1.5 m/s² over 1 s AND more than 0.3 m/s² faster than the fix-following target
  does over the same second (INFO `handover_rate_raw_frames`: the drawn rate alone). The target's rates come from its POSITIONS (0.2-s
  differences): the vertical Hermite's `vy` field is the linear blend of its end slopes, not its derivative, and where the fixes' heights
  step it moved the target 100 ft in 1.4 s at a 'vy' of 4.9 m/s - the WIP gate blamed the hand-over for the data.
- Video plan gate `camAcc` <= 0.05 for chase shots (V3): the camera's judder - its per-frame step speeding up / slowing down / speeding up
  again by more than that fraction of the step (`js/video/camera.js`; the reviewer's stutter measures 0.37; `docs/phase3_video.md` 16).

### 13.3 Items: reproduction, cause, change, status

| # | Item (finding) | Reproduced (before, 120 s) | Cause | Change | Status (after) |
|---|---|---|---|---|---|
| V1 (R2) | Take-off flaps at a hold-short after a landing, kept through the taxi-in (video P on camera) | `postland_toflaps_view_frames` 11,705 / 6,240 / 2,015 / 10,130 / 20,244 / 0 / 3,598; video P 15° from the post-landing hold to the end | the iteration-3 latch was set by any hold-short and cleared only by a landing roll, parking, a hangar, no signal or the air | an ARRIVAL state (`tr._postLand`: set by a landing roll; cleared in the air, parked / in a hangar, by a departure - lined up, a take-off / touch-and-go / stop-and-go roll, a run-up, a take-off plan target - or after 5 min at rest): no take-off setting while arriving; the landing setting stays on the landing roll and runway taxi, the flaps go up once off the runway (after-landing check, timing [inf]) and stay up; the same rule in the views (`flapRuleOf`, exported) | **fixed**: both gates 0 in every window at both lookaheads; video P: flap target 0 from frame 2058 (off the runway), the flaps retracting through the hold-short (21° → 5°) and up (< 0.05°) from frame ~2166 *(round 5 iteration 3, 15.3 G9: this said ~2185)* to the stop (corrected in 14.6: this cell said 0° at the hold-short); app snapshot on the taxi-in 0° (was 15°) |
| V2 (R6) | SF50 wing rock at the plan → fix hand-over (-2.9 → +5.8° in 1.6 s at 45-70 ft) | `low_roll_rate_frames` 245 / 889 / 152 / 822 / 1,804 / 14 / 127; video S 15°/s at the hand-over | the climb-out's Dubins join turned at its full 25-deg radius for a 1-m / 1-deg offset (two short opposite arcs); the plan end and the fix-following target differ at the hand-over (a step in lateral position, heading, speed, vertical speed); the roll rate was 15°/s at any height | joins within 5 m / 4° fly straight to the fix's point abeam (`straightHermite`), others the longest straight with a natural Hermite join within 12° (`gentleJoin`, the climb-out kept straight >= 13 s); the hand-over is BLENDED (`target()`): from the body's own state, quintic weights over 5-12 s for the lateral, vertical and velocity differences and over up to 90 s (<= 0.6 m/s of extra speed) for an along-track gap; below 200 ft near the field the roll rate is <= 4.8°/s, except that the bank may not lag the coordinated bank of the body's own turn by more than 8° (then it follows at up to 15°/s, `disp.rollCatch`) | **fixed for wing rock**: `low_roll_rate_frames` 0 / 0 / 0 / 1 / 1 / 0 / 0; INFO turn-forced rolls 118 / 291 / 59 / 306 / 919 / 2 / 66 (data paths turning 7-13°/s below 200 ft); `roll_turn_samples` 1 / 1 / 0 / 1 / 3 / 0 / 0 → 0 / 0 / 0 / 1 / 3 / 0 / 0 (the WIP's hard limit had raised it to 4 / 1 / 0 / 5 / 16 / 0 / 1); case S: roll <= 1.8°/s and bank <= 2.4° through the hand-over (trace and video) |
| V3 (R7 + F10) | Fix-following taxi stutter (drawn 7.9 → 4.6 → 6.3 kt while 7.8 shown) and chase-camera judder in video S; P exit turn at 1.6-1.9 m/s²; S's first FBO turn braked at 3.0 m/s² | `taxi_speed_mismatch_frames` 44 / 172 / 61 / 194 / 205 / 6 / 17; video S scout 1.75 kt and a 3.99-m/s² hitch in `lineup-chase` | the Hermite through every observed taxi fix followed their GNSS scatter; route turn-offs used the 2-m/s² corner limits; the follower's look-ahead braked for corners at the body limits, not the gentle profile's | TAXI SMOOTHING on observed ground fixes (`taxiRunOf`: the fixes' polyline smoothed along its length, 6 m, ends pinned; the reported speeds integrated with kernel-mean residual corrections; no smoothing within 15 m of a hangar footprint; less where it would put a main or nose wheel on the grass); roll-outs that turn off take the turn at the gentle limits (1 m/s², 20°/s, braking <= 2 m/s² below taxi speed) when that does not keep them faster longer; the follower's corner look-ahead uses the gentle limits behind a gently profiled target; a corner's speed cap is its lowest within 8 m (no sawtooth); a body at its trail end shows the speed it moves at; video plan gate `camAcc` | **fixed in both videos**: video S drawn - shown <= 0.54 kt over every ground frame, judder 0-0.01 in its chase shots, FBO braking <= 1.95 m/s², lateral <= 0.9 m/s² (vertex frames to 1.57); video P exit and taxi-in lateral <= 1.22 m/s², yaw <= 12.7°/s. `taxi_speed_mismatch_frames` 18 / 19 / 4 / 2 / 27 / 1 / 13 (13.8) |
| V4 (R3) | 'Low pass' 2.4-4.5 s after touch-and-go lift-offs while climbing | `label_lowpass_after_liftoff` 27 / 129 / 0 / 12 / 29 / 0 / 0 | the lift-off latch mapped the label to the climb-out, but the runway-label branch preferred the plan phase ('low_pass' of a fix-to-fix low-pass curve) | inside the lift-off latch (not descending) the climb-out wins over a low-pass / final / base / arriving plan phase; a final descending at 150-300 ft/min within 30 s of a lift-off is a climb-out | **fixed**: 0 in every window at both lookaheads |
| V5 (R4) | Case W1: a 9.6-s stand ('Stopped' 7.7 s) between the run-up pivot and the taxi; three runway formats in the labels | probe of case W1 | the profile spent its spare time as a stop at the start of the taxi, after the plan's pivot wait; the runway end of a body turning onto the runway came from its heading | the profile's start stop is spent BEFORE the pivot wait (standing with the run-up label); the run-up / hold label stays until the body moves faster than 0.5 m/s; inside a take-off plan the runway end is the plan's while the body moves less than 90° from it, and a planned climb-out with no runway in its label reads the plan's | **fixed**: case W1 stands with 'Engine run-up' through the pivot and moves off 1.3 s after it (the rest-lock release) with no 'Stopped'; 'Taxiing on the runway 28R' → 'Lined up 28R'; case S reads 'Climbing out 28L' from the lift-off through the hand-over (was 'Climbing out' → 'Climbing out 28L'). Residual: W1 still creeps lined up at ~2 kt for ~10 s before its 14-s wait (13.8) |
| V6 (R5 + decision (e)) | Forced take-off plans banking 25-31° at 146-220 ft, their speed falling and rising, hand-over surges; three non-rolling take-offs hidden | `forced_low_bank_frames` 0 / 197 / 0 / 138 / 163 / 0 / 0, `forced_speed_drop_frames` 0 / 73 / 0 / 12 / 88 / 0 / 0, `handover_rate_frames` 65 / 13 / 26 / 13 / 61 / 3 / 40, `m3_hidden_runway_consistent` 1 / 0 / 0 / 1 / 1 | the forced climb-out took the first bank rung that flew the path at <= 1.3 x the reported speed, turned soon after the lift-off, slowed back to the fix's speed at its end; the body raced to close the gap it had left on the roll (2.4-11 kt faster than its plan, then slowed back); M3 hid every non-rolling take-off | every bank rung of 15 / 18 / 20 / 25 / 30° is tried with the straight climb long enough to reach the height where the forced rule (15° from the wheels, 20° at 300 ft, 30° above) allows it (>= 13 s), and the cheapest by the cost (bank above the rule x 5) is drawn; a forced climb-out's speed only rises until the join (or eases down at <= 0.2 m/s² from a fast lift-off); behind a planned climb-out the body flies <= 0.25 m/s faster than its target and the hand-over blend starts from the body; decision (e) (`docs/PLAN.md` 6b): in a recorded pack (display >= 90 s behind the recording) a take-off of an aircraft that was not yet rolling gets a forced plan - taxi, line-up (the fastest line-up rungs), roll at up to the class's roll limit, lift-off, join - when one within the physical limits exists (bank within the forced rule + 0.5°, 0.7-1.5 x the reported speed, climb within the class limit, roll acceleration within the class limit) | **partly**: `forced_speed_drop_frames` 0 everywhere; `forced_low_bank_frames` 0 / 5 / 0 / 0 / 137 / 0 / 0 (cases Q3, Q1, Q2: 13.8); `handover_rate_frames` 66 / 17 / 11 / 19 / 107 / 1 / 36 (13.8); decision (e): case J (weekend business jet at the hold) now taxis on, lines up, rolls and joins its first fix with a forced plan (`m3_hidden_runway_consistent` weekend 1 → 0 at 120 s; 60 s keeps M3: 1); heli case C and the weekday single turboprop stay hidden with the 1.5-s fade because no plan within the limits exists (13.6) |
| V7 (R9) | Regressions of iteration 3: `fw_in_building_frames` heli 6 → 12, od3p 6 → 12 (a hangar-door entry), `grass_route_frames` weekend 32 → 54 | table 12.4 | the door rule tested the TARGET's planform: the body runs ~1 m beside / behind it; the gentle profile drove two business jets' route turns slower over the same fillet edge | the door rule also tests the BODY's pose 0.6 s ahead while the target heads into a hangar (fades it before a wing tip crosses the jamb); the taxi smoothing is not used in front of hangar doors | **fw_in_building fixed**: heli 12 → 0, od3p 12 → 0, weekday 16 → 0, weekend 61 → 55; **grass_route partly**: weekend 54 → 49 (the nose wheel of a long-wheelbase jet swinging outside the fillet in route turns; a nose-wheel-on-the-centreline heading was tried and dropped - the trail does not reach a wheelbase ahead of the body in route mode) |

### 13.4 Results: strict harness, before → after, all seven windows

Cells: before → after at 120 s (after **bold** = still failing) (before → after at 60 s). `--open app`, 10-Hz frames unless the gate
says samples (1 Hz). Before of the old gates = table 12.4 (reproduced cell for cell); "(new)" = gate added in this round, before = the
iteration-3 engine under the final harness. Rows where every cell is 0 before and after are left out (list below the table).

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `grass_route_frames` | 0 → 0 (0 → 0) | 0 → 0 (2 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 54 → **49** (47 → 45) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `misaligned_transitions` | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_overlap_frames` | 0 → 0 (0 → 0) | 2 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `fw_in_building_frames` | 12 → 0 (12 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 16 → 0 (16 → 0) | 61 → **55** (61 → 55) | 0 → 0 (0 → 0) | 12 → 0 (12 → 0) |
| `air_overspeed_samples` | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_climb_samples` | 59 → **57** (59 → 57) | 65 → **66** (65 → 66) | 3 → **3** (3 → 3) | 16 → **16** (16 → 16) | 101 → **100** (104 → 103) | 3 → **3** (3 → 3) | 23 → **21** (23 → 21) |
| `air_float_runway_frames` | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_substall_samples` | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 3 → **2** (3 → 2) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `label_roll_flicker` | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 2 → **1** (2 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `tg_no_contact` | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `m3_hidden_runway_consistent` | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → 0 (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_accel_samples` | 13 → **13** (13 → 13) | 8 → **9** (8 → 9) | 5 → **6** (5 → 6) | 9 → **9** (9 → 9) | 27 → **32** (27 → 28) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| `ground_fast_roll_frames` | 19 → **19** (19 → 19) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 25 → **24** (25 → 24) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_plateau_frames` | 18 → **18** (18 → 18) | 21 → **21** (21 → 21) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 7 → **9** (7 → 8) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_takeoff_slow` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **1** (2 → 1) | 11 → **5** (11 → 5) | 10 → **5** (8 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_lineup_rolling` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `rest_pose_change_frames` | 0 → 0 (1 → 1) | 0 → 0 (1 → 14) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → 0 (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_turn_samples` | 1 → 0 (1 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_stall_frames` | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 16 → **10** (16 → 10) | 7 → **8** (7 → 8) | 52 → **5** (52 → 5) | 27 → **28** (27 → 28) | 45 → **25** (51 → 26) | 0 → 0 (0 → 0) | 16 → **10** (16 → 10) |
| `taxi_hole_stop_frames` | 0 → 0 (0 → 0) | 79 → **78** (79 → 78) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_overflight_hwd` | 0 → 0 (59 → 59) | 122 → **122** (173 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 154 → **154** (235 → 235) | 0 → 0 (0 → 0) | 0 → 0 (58 → 58) |
| `low_bank_frames` | 24 → **20** (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 13 → 0 (13 → 0) | 15 → **10** (15 → 10) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pivot_in_place` | 5 → **5** (6 → 6) | 1 → 0 (2 → 2) | 2 → **3** (2 → 3) | 1 → **3** (1 → 3) | 1 → **4** (3 → 2) | 0 → 0 (0 → 0) | 3 → **5** (3 → 5) |
| `label_flicker` | 11 → **6** (9 → 5) | 24 → **20** (27 → 22) | 4 → **4** (4 → 4) | 19 → **19** (19 → 21) | 34 → **32** (33 → 37) | 1 → 0 (1 → 0) | 7 → **4** (7 → 4) |
| `roll_yaw_rate_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 6 → **6** (6 → 6) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `off_pavement_moving_frames` | 9 → **15** (9 → 15) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 92 → **55** (97 → 62) | 0 → 0 (0 → 0) | 11 → **15** (11 → 15) |
| `low_bank_landing_frames` | 0 → 0 (0 → 0) | 12 → **10** (12 → 10) | 0 → 0 (0 → 0) | 16 → **15** (16 → 15) | 42 → **40** (42 → 40) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `postland_toflaps_view_frames` (new) | 11705 → 0 (11706 → 0) | 6240 → 0 (5741 → 0) | 2015 → 0 (2015 → 0) | 10130 → 0 (10130 → 0) | 20244 → 0 (17597 → 0) | 0 → 0 (0 → 0) | 3598 → 0 (3598 → 0) |
| `low_roll_rate_frames` (new) | 245 → 0 (212 → 0) | 889 → 0 (890 → 0) | 152 → 0 (152 → 0) | 822 → **1** (819 → 1) | 1804 → **1** (1805 → 1) | 14 → 0 (14 → 0) | 127 → 0 (117 → 0) |
| `taxi_speed_mismatch_frames` (new) | 44 → **18** (45 → 18) | 172 → **19** (173 → 20) | 61 → **4** (61 → 4) | 194 → **2** (194 → 2) | 205 → **27** (208 → 30) | 6 → **1** (5 → 0) | 17 → **13** (17 → 13) |
| `label_lowpass_after_liftoff` (new) | 27 → 0 (27 → 0) | 129 → 0 (129 → 0) | 0 → 0 (0 → 0) | 12 → 0 (12 → 0) | 29 → 0 (29 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `forced_low_bank_frames` (new) | 0 → 0 (0 → 0) | 197 → **5** (197 → 5) | 0 → 0 (0 → 0) | 138 → 0 (138 → 0) | 163 → **137** (164 → 137) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `forced_speed_drop_frames` (new) | 0 → 0 (0 → 0) | 73 → 0 (73 → 0) | 0 → 0 (0 → 0) | 12 → 0 (12 → 0) | 88 → 0 (88 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `handover_rate_frames` (new) | 65 → **66** (65 → 64) | 13 → **17** (13 → 19) | 26 → **11** (26 → 11) | 13 → **19** (13 → 19) | 61 → **107** (61 → 71) | 3 → **1** (3 → 1) | 40 → **36** (40 → 36) |

Zero before and after in every window at both lookaheads: `teleports_engine`, `teleports_signal_hwd`, `ghost_parked_frames`, `slow_liftoff`, `hard_stops`, `hops`, `air_hover_frames`, `heli_in_bldg_frames`, `label_contradictions`, `stale_on_runway_frames`, `stale_overlap_frames`, `fast_off_runway_frames`, `landing_roll_speed_rise`, `liftoff_off_runway`, `touchdown_off_runway`, `ground_air_reappear`, `taxi_label_fast_frames`, `off_reports_samples`, `low_air_off_runway_frames`, `air_pair_close_frames`, `recon_substall_samples`, `label_vertical_sense`, `label_base_aligned`, `label_taxi_stopped`, `tg_label_frames`, `teleports_attitude`, `fast_ground_fixes`, `label_climbout_leg`, `label_runway_end`, `label_lineup_misaligned`, `label_hold_on_runway`, `liftoff_pitch_low`, `touchdown_pitch_bad`, `pitch_rate_frames`, `label_taxi_still`, `snapshot_drift`, `ground_slow_fast_roll`, `label_final_arriving`, `roll_speed_mismatch_frames`, `hard_stops_fade`, `hidden_rolling`, `liftoff_pitch_dip`, `label_landing_roll_rotating`, `postland_toflaps_frames`, `planted_reappear`, `planted_low_air_box`, `planted_open_burst`, `d1_late_flag_forget`.

**Failed gates per window** (heli / pat / night / weekday / weekend / od3s / od3p): before (iteration-3 engine, final harness) 20 / 24 /
15 / 26 / 29 / 5 / 13 at 120 s and 21 / 26 / 15 / 26 / 29 / 5 / 14 at 60 s; **after 15 / 18 / 12 / 20 / 24 / 3 / 10 at 120 s and 16 /
20 / 12 / 20 / 26 / 2 / 11 at 60 s**. The strict harness still FAILS in all seven windows (residuals, 13.8). Exit code 1 in every run,
no crash; 10-Hz frames, deterministic.

INFO (120 s): `low_roll_rate_turn_frames` 118 / 291 / 59 / 306 / 919 / 2 / 66 (13.2), `handover_rate_raw_frames` 154 / 93 / 17 / 41 /
271 / 14 / 96. Engine counters (120 s): `handoverBlend` 6 / 11 / 5 / 9 / 17 / 2 / 4, `taxiSmoothRuns` 32 / 31 / 20 / 42 / 62 / 4 / 13,
`rollOutGentle` 15 / 63 / 4 / 11 / 72 / 0 / 10, `takeoffForced` (rolling) 0 / 2 / 0 / 1 / 3 / 0 / 0, `takeoffForcedAny` (decision (e))
weekend 1, `takeoffForcedNoFit` heli 1, weekday 1, `takeoffPreWait` weekend 1, `doorBody` heli 22, od3p 22.

### 13.5 Cases, per 0.1 s, checked like a pilot (final engine, 120 s)

- **Case S (light-jet take-off, 28L; V2, V3, V5).** From the FBO to the line-up (video scout, every frame): drawn - shown speed
  <= 0.54 kt, braking <= 1.95 m/s², lateral <= 0.9 m/s² (single route-vertex frames to 1.57), yaw <= 18.8°/s. Take-off flaps from the
  hold through the taxi onto 28L, the roll and the climb to 400 ft. Roll from 6 kt to 85 kt in 535 m on the centreline (<= 0.1 m
  off), lift-off 550 m past the threshold at 8.4° pitch, 802 ft/min 10 s after the lift-off, no height drop. The hand-over to the
  fixes 6-8 s after the lift-off at 45-70 ft is smooth: vertical speed 743 → 707 → 716 → 746 → 802 ft/min (1-s steps), 111.9 → 118 kt
  over 5 s, bank <= 2.4°, roll rate <= 1.8°/s (iteration 3: -2.9 → +5.8° in 1.6 s). Labels: Climbing out 28L (provisional) →
  Climbing out 28L. Not fixed: the crosswind turn at 900-1,570 ft rocks the wings (13.8).
- **Case P (single-turboprop landing, 28L; V1, V3).** Touchdown unchanged: 411 m past the threshold on the centreline at 80.7 kt,
  5.0° nose up, -223 ft/min. Roll-out on the centreline (<= 0.2 m), flaps 40° through the roll-out and the runway taxi; the flaps go
  up once the aircraft is off the runway - retracting through the post-landing hold-short (21° → 5°), up (< 0.05°) from frame ~2166 *(round 5 iteration 3, 15.3 G9: this said ~2185)* of video P
  (corrected in 14.6: this said 0° at the hold-short) - and stay up to the stop (iteration 3: 15° from that hold to the stop). Exit turn and taxi-in: lateral <= 1.22 m/s², yaw <= 12.7°/s (iteration 3: 1.6-1.9 m/s² at 20°/s in the exit
  turn). The largest ground deceleration, 3.6 m/s² at +21 s (12.5: 3.1), is still the planned route braking after the last roll
  fix, now into the gentler turn-off (13.8).
- **Case W1 (weekend single, take-off 28R; V5).** Stands with 'Engine run-up' through the run-up wait and the pivot, moves off 1.3 s
  after the pivot (the rest-lock release) with no 'Stopped' and no second stand; taxi <= 9.3 kt with every wheel on the physics'
  pavement; 'Taxiing on the runway 28R' while turning on, then 'Lined up 28R'. Residual: lined up, it creeps at ~2 kt for ~10 s before
  its 14-s wait (13.8).
- **Case J (weekend business jet at the hold; V6, decision (e)).** Before: faded out while taxiing at the hold, hidden ~45 s,
  re-appeared airborne at ~20 ft and 148 kt. Now drawn throughout: fix-following to the hold area (with a data stop-and-go, 8 → 0.7 →
  10 kt within ~5 s between two taxi fixes, before the plan starts), then the forced plan: taxi at 7 kt, 'Lined up 28L (provisional)'
  ~6 s before it stops on the centreline (it is still rolling at 7 kt when the label changes), an 8-s wait, the roll 0 → 118 kt in
  ~13.7 s over ~445 m at the jet class's roll limit (4.5 m/s², 13.8), rotation to 10°, lift-off at ~123 kt, a straight climb at 10°
  pitch, the hand-over at its first fix (~21 ft, 147 kt); there the data climb takes over: 480 → 2,650 ft/min within 5 s, pitch 10 →
  13.3° (counted by `handover_rate_frames`). Labels: Taxiing → Lined up 28L (provisional) → Take-off roll 28L (provisional) → Climbing
  out 28L (provisional) → Climbing out 28L.
- **Heli case C and the weekday single turboprop (V6, decision (e)): still hidden** with the 1.5-s fade (13.6).
- **Cases Q1, Q2 (weekend) and Q3 (pat), forced plans of aircraft that WERE rolling (V6).** No speed drop in any (`forced_speed_drop_frames`
  0; before 73 / 12 / 88 frames in pat / weekday / weekend). Q3: 21-22° at 283-291 ft for 0.5 s (5 frames; the forced rule allows ~19.7° there).
  Q1: 21-24° for ~10 s at 210-298 ft, up to 6.4° over the forced rule (the cheapest of the bank rungs by the cost). Q2: up to 31° for
  4 s at 136-198 ft (14.5° over the rule): its crosswind turn is flown at 99 kt and the drawn bank is the coordinated bank of the
  body's own turn at that speed.

### 13.6 Decision (e) and `m3_hidden_runway_consistent`

Decision (e) (`docs/PLAN.md` 6b, answering the owner question of 12.6): in a recorded pack (display >= 90 s behind the recording,
`REC_LOOK_S`) a take-off of an aircraft that was not yet rolling gets a forced plan when one within the physical limits exists:
bank within the forced rule (15° from the wheels, 20° at 300 ft, 30° above) + 0.5°, 0.7-1.5 x the reported speed, the climb within
the class limit, the roll acceleration within the class limit (`LIM.rollAcc`); live mode (no recording ahead) and plans outside the
limits keep M3. **`m3_hidden_runway_consistent` (120 s): 1 / 0 / 0 / 1 / 0 (before 1 / 0 / 0 / 1 / 1); 60 s: 2 / 0 / 0 / 1 / 1
(before 2 / 0 / 0 / 1 / 1).** Of the three take-offs of 12.6:
- weekend case J: forced plan drawn at 120 s (13.5); at the 60-s lookahead the next fix is not yet in the buffer when the plan is
  needed, so M3 keeps it hidden (1);
- heli case C (silent on a taxilane, heard again at ~400 ft in the crosswind turn): no plan within the limits - the best of the bank
  rungs needs 8.7° more bank than the forced rule allows, 1.27 x the reported speed, 4.5 m/s climb and 2.53 m/s² roll acceleration
  (class limit 2.5); hidden with the 1.5-s fade, as before;
- the weekday single turboprop (heard again at ~200 ft): the best rung needs 13.5° more bank than the rule allows (0.76 x the reported
  speed, roll 3.07 m/s² within its class limit 3.5); hidden, as before.
Heli at 60 s holds a second hidden take-off (2), unchanged from table 12.4.

### 13.7 Video

Both OD3 snapshots refreshed with this engine, re-scouted and re-planned (all gates pass, no override), determinism and spot stills
re-checked: `docs/phase3_video.md` section 16. The app's own snapshot cases: `docs/phase2_app.md` section 12.

### 13.8 Residuals (not fixed; all measured above)

- **NEW, open: wing rock above 200 ft in fix-following turns.** The drawn bank oscillates by 8-10° every ~0.7-1.4 s in steady turns
  on observed fixes (`aa:geo`): case S's crosswind turn at 900-1,570 ft swings between -14 and -24° (31 reversals of >= 4° in video
  S's `d-climb-chase`, frames 3256-3591), case J's at 500-770 ft between -12 and -23°. The traces show the body's turn rate jumping at each 1-s fix
  and decaying in between, and the bank (the coordinated bank of the body's own turn rate, 0.5-s lag, 15°/s above 250 ft) follows each pulse. Not introduced
  here: the Phase 3b / round-4 video S trace has 32 such reversals (the same 900-1,570-ft turn plus the low hand-over one fixed in
  V2), and the weekend window has 1,609 reversal episodes of >= 4° before and 1,591 after (local probe). No gate covers it above
  200 ft; a bank from a smoothed turn rate (~1.5-2 s) would remove it but changes every drawn bank and needs the video re-snapshot.
- `handover_rate_frames` 66 / 17 / 11 / 19 / 107 / 1 / 36 (before 65 / 13 / 26 / 13 / 61 / 3 / 40): at 1 Hz the drawn vertical speed
  changes at up to 2.5 m/s² (the follower's limit) or the speed at up to 2.9 m/s² in the first 6 s after a hand-over, mostly where
  the data climb steepens right after the plan's end (case J: 480 → 2,650 ft/min in 5 s) and the target's own rate is lower over the
  same second. Not traced to one cause in this round.
- `forced_low_bank_frames` pat 5 (case Q3), weekend 137 (cases Q1, Q2: ~10 s and 4 s; 13.5): forced plans of rolling aircraft are always drawn (the
  least implausible plan), unlike decision (e)'s, which must be within the limits.
- `taxi_speed_mismatch_frames` 18 / 19 / 4 / 2 / 27 / 1 / 13: data-following taxi between fixes that do not qualify for the smoothing
  (single fixes, stop-and-go fixes, runway-taxi plans, route mode into a stop) - e.g. case J's 8 → 0.7 → 10 kt; 0 in the two video
  heroes' ground frames.
- `low_roll_rate_frames` weekday 1, weekend 1: one frame each at 200 ft (5.1°/s, where the limit starts ramping up).
- Case J's forced roll at the jet class's roll limit (4.5 m/s², 0 → 118 kt in ~445 m): within the limits as they are, but the class
  limit [inf] is generous for a large-cabin jet (a real ground roll is well over 1 km); 'Lined up 28L (provisional)' while still rolling at
  7 kt for ~6 s.
- Case W1: ~2 kt creep while lined up for ~10 s before its 14-s wait.
- Case P: the planned braking after the last roll fix, 3.6 m/s² for ~3 s (12.5: 3.1), and the speed rise 62.54 → 63.26 kt at the plan →
  observed hand-over on the roll-out (unchanged).
- Regressions against table 12.4 (120 s unless noted): `misaligned_transitions` pat 0 → 1, `air_climb_samples` pat 65 → 66,
  `air_accel_samples` pat 8 → 9, night 5 → 6, weekend 27 → 32 (60 s: 28), `liftoff_plateau_frames` weekend 7 → 9,
  `rest_pose_change_frames` pat 60 s 1 → 14, `roll_start_yaw_frames` pat 7 → 8, weekday 27 → 28, `pivot_in_place` night 2 → 3, weekday
  1 → 3, weekend 1 → 4 (60 s: 3 → 2), od3p 3 → 5, `label_flicker` 60 s weekday 19 → 21, weekend 33 → 37, `off_pavement_moving_frames`
  heli 9 → 15, od3p 11 → 15 (in each window a smoothed taxi run crossing an OSM grass cell at 8-10 kt in `gg:taxi`: the
  smoothing's wheel guard did not catch it). The others were not traced to a cause in this round.
- Still failing as in 12.7: `grass_route_frames` weekend 49 (V7: the nose wheel of a long-wheelbase jet outside the fillet in route
  turns), `fw_in_building_frames` weekend 55, `air_climb_samples`, `air_accel_samples`, `tg_no_contact`, `liftoff_plateau_frames`,
  `ground_fast_roll_frames`, `label_overflight_hwd`, `taxi_hole_stop_frames` pat 78, `low_bank_landing_frames`, `air_substall_samples`,
  `air_overspeed_samples` (12.7).

### 13.9 Correction of section 12

12.3/12.5 corrected: section 12 (12.3 F8, 12.5 case W1) says the final engine had no second 8-s 'Stopped' dwell after the plan's pivot
wait. The recheck (R4) found that case W1 still stood 9.6 s between its run-up pivot and the taxi, 7.7 s of it labelled 'Stopped', and
that its labels used three runway formats: the dwell had moved before the taxi start, it had not gone. Fixed in this round (13.3 V5);
the other statements of 12.3 / 12.5 stand.

### 13.10 Other checks, wanted, inferred, not verified

- OD3 traces refreshed (`node tools/traffic/od3_trace.mjs S|P`, local), checked per second (13.5). App snapshot cases (`livetest.mjs`,
  local job, 14 instants on the two heroes, looked at every image): `docs/phase2_app.md` 12.
- `node --check` on every edited JS file: OK. `python3 -I -B tools/check_airport.py --d1-windows` with this section in place: passed
  (0 types named with a dated window, 0 event times; planted cases all classified right).
- **Wanted** (packages this round does not own): none new; the round-4 want (`modelDims`, 10.7) stands.
- **Inferred, not sourced** [inf]: every new constant - `GENTLE_BANK` 12°, `HO_MIN_S` / `HO_MAX_S` 5 / 12 s, `HO_AL_V` 0.6 m/s,
  `HO_AL_MAX_S` 90 s, `HO_LAT_M` 5 m / `HO_DH` 4° (the straight-join limits), `ROLL_RATE_LO` 4.8°/s below 200 ft within `LOWJ_R`
  3.5 km (rising to 15°/s by 250 ft; the code comments say 400 ft), `ROLL_LAG_MAX` 8°, `TSM_V` 1.5 m/s, `TSM_W` 6 m, `TSM_HC` 4 s,
  `TSM_VH` 2 s, `TSM_RAMP` 3.5 s, `TSM_HANGAR_M` 15 m, the forced bank rule (15° / 20° at 300 ft / 30°), `FORCE_BANKS`, `FORCE_KMAX`
  1.5, the 0.7 lower speed ratio, `FORCE_STRAIGHT_S` 13 s, `FORCE_DEC` 0.2 m/s², `TO_OVER_V` 0.25 m/s, `REC_LOOK_S` 90 s, the 5-min
  end of the arrival state, the 0.5-m/s run-up label hold, the 90° plan-end rule, the door rule's 0.6-s body look-ahead, the 8-m
  corner window, the gentle turn-off profile (1 m/s², 20°/s, braking <= 2 m/s² below taxi speed), the after-landing flap timing, and
  the gate limits of 13.2.
- **Not run:** live mode; a real phone; the full videos (the orchestrator's, after OD4's look fixes).

## 14. Fix round 5, iteration 2 - recheck findings G1-G10 (2026-11-21)

The recheck of section 13 left ten findings open (G1-G10: D1 / doc items, engine, video and QA). This iteration changed
`tools/check_airport.py`, `docs/phase2/` (seven images and `SOURCES.json`), `js/live/{traffic,motion}.js`,
`tools/traffic/replay_engine.mjs` and the docs (`js/live/aircraft.js`, `ground.js`, `classifier.js`, `parking.js`, the app shell,
`js/video/**`, `tools/video/**` and every OD4-owned file unchanged). Cases keep the names of section 13 (window, class, anonymous label).

### 14.1 Method

- **Before** = the final engine of section 13 (`traffic.js` e200ec261122, `motion.js` c9b302d72d77) under the final harness of this
  iteration (`replay_engine.mjs` 987e7e39fbca, with the gates of 14.2; an engine without `rollLimOf` is gated on its class limit). On every
  old gate it reproduces table 13.4 cell for cell. **After** = `traffic.js` 9437e3c5a1ea, `motion.js` ba446d169cb7 (the committed files).
  Harness `node tools/traffic/replay_engine.mjs <w> --strict --open app --lookahead 120|60 --log`, 10-Hz frames, frozen copies of the
  trees, deterministic.
- Every engine item was reproduced first on a 10-Hz probe of the case (local scripts in `out/`, not committed: they print types and window
  seconds), then fixed and re-probed. Three intermediate trees were measured in full and rejected (14.3 G5): the first held an engine cut, the
  second doubled `taxi_speed_mismatch_frames`, the third kept the reported landing-roll step. The OD3 traces (`node tools/traffic/od3_trace.mjs S|P`) and both video scouts were checked
  frame by frame on the final tree (14.5, `docs/phase3_video.md` section 17).

### 14.2 New gates (harness `r5i2Frame`, all limit 0)

- `bank_rock_episodes` (G3): airborne within 4.5 km of the ARP, at any height, the drawn bank swinging >= 4° one way and >= 4° back, each
  swing within 1.5 s (three consecutive extrema of the bank, 1° hysteresis) - wing rock. A roll into or out of a turn, however fast, is one
  swing and is not counted.
- `forced_roll_acc_frames` (G4): a forced take-off plan on the ground faster than 30 kt, the drawn speed rising faster over 1 s than the
  type's roll limit (`traffic.js` `rollLimOf`, 14.3 G4) + 0.1 m/s².
- `ground_decel_frames` (G5): on the ground within 4.5 km, the drawn speed - or the speed of the drawn position along the heading, where the
  shown speed is >= 1 m/s - falling by more than 3.6 m/s² (`LIM.rollDec` 3.5 + 0.1) over 0.3 s, unless the target itself brakes as hard
  and smoothly (<= 6 m/s²): INFO `ground_decel_plan_frames` (a planned roll-out's or the data's own braking, not a hand-over).

### 14.3 Findings: reproduction, cause, change, status

| # | Finding | Reproduced | Cause | Change | Status |
|---|---|---|---|---|---|
| G1 (major, D1) | Two planted cases of `d1_event_times` were not synthetic | text | the scan reads a literal with its placeholder, not the number, so it could not see them | every planted case rewritten with event wording unrelated to any case (east-flow runways 10L / 10R, which no recorded hour used; a twin, a gyroplane, a wash rack) and numbers built from an instant outside every recorded hour, stepped on while they equal an offset number the scanner knows from any earlier text | **fixed**: 23 / 23 planted cases right, 0 hits |
| G2 (major, D1) | Screenshots kept HUD elements derived from elapsed time | looked at the 15 images | the image rule treated only the HUD clock as a clock | those elements pixelated (Pillow, re-saved from the committed JPEGs; checked by eye that nothing is readable); `SOURCES.json` MASKED notes; every app screenshot now carries a by-eye **clock review** `d1_clock` (`checked ...` / `masked ...`), a hard check of `check_airport.py`: the HUD clock and every HUD element derived from elapsed time (the runway line's `(last N min)`, `watching since`, `last signal N min ago`) count as a clock and are masked wherever an aircraft is in view | **fixed**: 15 / 15 screenshots reviewed; the ATC-sheet screenshot keeps its clock (no aircraft in view) |
| G3 (major) | Wing rock above 200 ft in fix-following turns (video S's crosswind turn -14 <-> -24°; 2,091 swing frames weekend) | 10-Hz probes of every window (local) and the new gate: `bank_rock_episodes` 225 / 665 / 152 / 368 / 710 / 23 / 96 on the section-13 engine (120 s; heli / pat / night / weekday / weekend / od3s / od3p); the reviewer's swing count reproduced (weekend 1,928 swings above 200 ft) | (1) the drawn bank was the coordinated bank of the body's own heading rate, which follows the target's acceleration; (2) that acceleration pulses: the air curve of a hole drawn as a polyline (a Dubins arc in <= 5° steps, `retimePath`'s 96-point resampling, the pattern-departure arc) stepped its DIRECTION at every vertex - case S's crosswind turn every ~1.5 s -, and a Hermite between 1-s fixes interpolates the reported velocities linearly, its turn rate stepping at every fix with the scatter of the reported track angles | (a) `motion.js` `polyAtSmooth`: along a polyline air path the direction is interpolated between the vertex tangents, so the target turns smoothly (`turnFlight`, `straightHermite`, `retimePath`, the departure arc; the plan validators keep reading the old vertex directions, `atRaw`, so no plan choice changes with it); (b) `traffic.js` `turnRateS`: the bank target is the coordinated bank of the TARGET's mean turn rate from BANK_H = 1 s ago (its own history) to 1 s ahead (sampled ahead without side effects between two airborne fixes), kept within 8° of the coordinated bank of the body's own turn smoothed over 0.4 s, 0.3-s lag; on a reconstructed plan (smooth by design) the body's own smoothed turn, 0.5-s lag, as before; (c) gate `bank_rock_episodes` | **fixed for fix-following flight**: `bank_rock_episodes` 225 / 665 / 152 / 368 / 710 / 23 / 96 → 3 / 6 / 2 / 3 / 25 / 0 / 2 (120 s; 60 s in 14.4); video S: 0 swings in the crosswind turn (round 5: 33). Left: 14 of the weekend's 25 in one forced climb-out of a rolling aircraft (case Q2, both engines: its body's own turn rate pulses between < 1 and ~6.8°/s behind the plan), the rest single episodes in data turns (14.7) |
| G4 (major) | Decision (e)'s forced plan for weekend case J (a large-cabin business jet) rolled 0 -> 118 kt in 13 s at the jet class's 4.5 m/s² after an 8-s lined-up wait; 'Lined up 28L (provisional)' while still rolling at 7 kt | probe (local) and the round-5 strict run: `takeoffForcedAny` weekend 1, forced roll 4.5 m/s²; the section-13 engine gated on the type limit of this iteration (a local run of the before tree with `rollLimOf` in the gate): `forced_roll_acc_frames` weekend **102** (case J, 4.5 against 1.98 m/s²) | one roll limit per class (`LIM.rollAcc.jet` 4.5) in the decision-(e) fit test; the forced selection took the lowest cost with no regard for the roll; the line-up label at any speed inside a planned taxi | `rollLimOf(T)`: the class limit capped by the FAA ACD MTOW (jets <= 10 t 2.5, <= 20 t 2.1, heavier 1.8 m/s²; turboprops > 5.7 t 3.0), never below the type's own take-off table value; every forced rung above it is skipped (decision (e) and rolling forced plans); among the decision-(e) candidates within the limits the SLOWEST roll wins, then the cost (no lined-up wait bought with a faster roll); 'Lined up' only below 2.5 m/s (faster: Taxiing / Taxiing on the runway); gate `forced_roll_acc_frames`; `docs/PLAN.md` 6b (e) notes the type limit | **fixed**: `forced_roll_acc_frames` 0 in every window; case J has no plan within its 1.98 m/s² and is hidden with the 1.5-s fade, as M3 hides it at 60 s (`m3_hidden_runway_consistent` weekend 0 -> 1, by design, 14.5); case S no longer reads 'Lined up' while rolling |
| G5 (major) | Ground speed steps and dead stops at mode hand-overs (32.6 -> 6.4 kt in one frame, 12.4 -> 5.4 -> 0 kt, ...), not gated | 0.1-s probes and per-frame debug of the cases (local); the new gate: `ground_decel_frames` 30 / 68 / 15 / 52 / 85 / 0 / 15 on the section-13 engine (120 s) - 76 episodes: 22 target steps (the plan's or the data's speed itself jumps), 17 speed drops at hand-overs, 8 dead stops at taxi speed, 29 drops of the drawn position's speed alone | every step of the reported kind was the follower's trail-end clamp `c.v = (sEnd - c.s) / dt` firing where the target fell back to the body or stopped in front of it - a landing roll's 'behind' hold released with the target 0.3 m ahead after `BEHIND_S`; a smoothed taxi run at 13 kt handing over to a route whose profile starts with a turn-round stop | where the clamp would brake harder than G_DEC = 3 m/s² while the target still MOVES, and the body can reach its speed within max(3 m, 0.6 s of travel) past the trail end, the body runs on past the trail end along its last direction (`trailAt` extrapolates; the trail must give a direction - >= 0.5 m, or >= 0.1 m within 20° of the nose, as the fresh trail of a released 'behind' hold; the target's points are laid again once it is ahead; the trail restarts at the body if the overrun outgrows its allowance by 1 m or the target is > max(10 m, 3 s of travel) away and not ahead), letting the target catch up at <= 0.3 m/s per m (>= 0.8 x its speed); the box filter shrinks gradually past the end; gate `ground_decel_frames`. Measured in full and dropped: (1) the overrun on a one-point trail (a body created moving) held a trainer still while its target taxied off and cut it at 151 m - the only engine cut of the iteration; (2) a run-out past a STANDING target along a trail extension of its braking distance doubled `taxi_speed_mismatch_frames` (27 -> 54 weekend, 19 -> 36 pat) and added 6 wing-in-building frames for ~5 fewer decel frames; (3) a flat 0.5-m trail rule kept the reported 32.6 -> 6.4 kt step (that trail is 0.3 m long). Tried on two windows and dropped: never clamping a body that has overrun (off-pavement frames weekend 56 -> 92) | **partly fixed**: the reported steps are gone (the weekend landing roll released from its 'behind' hold 0.3 m behind its target, 32.6 -> 6.4 kt, and a similar release in the heli window, 31.8 -> 6.3 kt; one later 0.3-s sample of the weekend one still reads 11 m/s², 31.9 -> 25.6 kt; the 12.4 -> 5.4 -> 0 kt route start is a standing target and remains), hand-over speed drops 17 -> 6 episodes, but `ground_decel_frames` 30 / 68 / 15 / 52 / 85 / 0 / 15 → 24 / 65 / 12 / 52 / 77 / 0 / 15 (120 s) still fails in six windows (per episode: 22 target steps as before, dead stops at taxi speed 8 -> 15 - a body that has overrun its trail end stops dead when its target then stops -, 29 position-speed drops; 14.7) |
| G6 (minor, D1) | Two windows' counters were reported as one (wording corrected in round 5 iteration 3) | text | the counters of two windows were reported together | 13.3 / 13.4 / 13.8 and the round-4 cells of 11.3 / 11.7 / 12.3 / 12.7 (and `docs/phase2_traffic.md` §4) give each window's numbers separately | **fixed** |
| G7 (minor, docs) | 'Flaps 0° at the post-landing hold-short' (video P) is wrong: they are retracting through it; `CLAUDE.md` said every committed app screenshot has its clock pixelated | the round-5 scout: 20.9° at frame 2109 (hold), 5.2° at 2152, up (< 0.05°) from 2166 *(round 5 iteration 3, 15.3 G9: this said ~2185)* | the flap TARGET is 0 from frame 2058; the statements read the target | `docs/phase3_video.md` 16, 13.3 / 13.5 corrected in place (marked), `docs/phase2_app.md` 12 notes that a snapshot draws the target at once; `CLAUDE.md` reworded (screenshots that show aircraft; the ATC sheet keeps its clock) | **fixed**; this iteration's video P: 17 |
| G8 (minor) | (a) R5 residual of the forced climb-outs; (b) the engine's flap target went back to the landing setting when a landed aircraft crossed a runway after leaving the landing runway, while the views kept 0 | (b) `D.flapsF` 1.0 on post-landing runway crossings: heli 97 frames, weekday 83, weekend 160, od3p 32, pat 31, night 414 (recheck) | (b) `(post && ph === 'runway_taxi') ? 1` | (b) on the runway while arriving the engine now KEEPS its previous target (the views' rule): the landing setting from the landing roll through the runway taxi, 0 once the flaps went up | (b) **fixed**: the engine and the views agree (OD3 P trace: 1 through the runway taxi, 0 once off it; video P: 17); (a) **open**, not changed: `forced_low_bank_frames` pat 5 -> 15, weekend 137 -> 151 (the same plans; the body follows their smoothed direction and banks 1-2° more in the same turns, 14.7) |
| G9 (minor) | Strict harness regressions against table 12.4 (reproduced exactly) | the recheck's table equals 13.4 | listed in 13.8 | not addressed; kept in the residual list (14.7) with this iteration's own regressions | **open** (14.7) |
| G10 (minor, QA) | The local livetest job read the wheel contacts 11.4 m below the ground in four ground cases on the current tree | the recheck's job (a local copy) on the final tree: its first case of the session read -1,142 to -1,146 cm, the same case after the 90-frame freeze +0.3 / -0.3 / -1.1 cm, its later cases correctly | the job read `view.worldPt` right after the model loaded and the clock was paused - before a drawn frame had updated the view's model matrix (OD4's runtime) | the local job (out/, not committed) draws two frames at the frozen clock before it reads the contacts | **fixed** (a probe artefact; nothing drawn was affected): 7 ground cases within -2.3 / +2.1 cm at once and after the freeze, 21 images looked at (`docs/phase2_app.md` 13) |

### 14.4 Results: strict harness, before → after, all seven windows

Cells: 120-s lookahead before → after (60 s: before → after); bold = still above its limit. Gates that are 0 before and after in every
window are not listed. Before = section 13's final engine under this iteration's harness (14.1); after = the committed engine.

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `air_accel_samples` | 13 → **13** (13 → 13) | 9 → **8** (9 → 8) | 6 → **6** (6 → 6) | 9 → **9** (9 → 9) | 32 → **27** (28 → 27) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| `air_climb_samples` | 57 → **58** (57 → 58) | 66 → **66** (66 → 66) | 3 → **3** (3 → 3) | 16 → **16** (16 → 16) | 100 → **100** (103 → 103) | 3 → **3** (3 → 3) | 21 → **21** (21 → 21) |
| `air_float_runway_frames` | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_overspeed_samples` | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_substall_samples` | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `bank_rock_episodes` | 225 → **3** (226 → 3) | 665 → **6** (664 → 6) | 152 → **2** (152 → 2) | 368 → **3** (368 → 3) | 710 → **25** (717 → 25) | 23 → 0 (23 → 0) | 96 → **2** (98 → 2) |
| `forced_low_bank_frames` | 0 → 0 (0 → 0) | 5 → **15** (5 → 15) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 137 → **151** (137 → 151) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `forced_speed_drop_frames` | 0 → 0 (0 → 0) | 0 → **2** (0 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `fw_in_building_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 55 → **55** (55 → 55) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `grass_route_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 49 → **49** (45 → 45) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_decel_frames` | 30 → **24** (29 → 22) | 68 → **65** (61 → 58) | 15 → **12** (15 → 12) | 52 → **52** (52 → 52) | 85 → **77** (85 → 77) | 0 → 0 (0 → 0) | 15 → **15** (15 → 15) |
| `ground_fast_roll_frames` | 19 → **19** (19 → 19) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 24 → **24** (24 → 24) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_overlap_frames` | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_stall_frames` | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `handover_rate_frames` | 66 → **63** (64 → 63) | 17 → **15** (19 → 17) | 11 → **11** (11 → 11) | 19 → **21** (19 → 21) | 107 → **55** (71 → 55) | 1 → **1** (1 → 1) | 36 → **35** (36 → 35) |
| `label_flicker` | 6 → **7** (5 → 6) | 20 → **19** (22 → 21) | 4 → **4** (4 → 4) | 19 → **18** (21 → 20) | 32 → **28** (37 → 32) | 0 → 0 (0 → 0) | 4 → **5** (4 → 5) |
| `label_overflight_hwd` | 0 → 0 (59 → 59) | 122 → **122** (173 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 154 → **154** (235 → 235) | 0 → 0 (0 → 0) | 0 → 0 (58 → 58) |
| `label_roll_flicker` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_takeoff_slow` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 5 → **5** (5 → 5) | 5 → **5** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_plateau_frames` | 18 → **18** (18 → 18) | 21 → **21** (21 → 21) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 9 → **8** (8 → 8) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_frames` | 20 → **18** (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 10 → **2** (10 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_landing_frames` | 0 → 0 (0 → 0) | 10 → **12** (10 → 12) | 0 → 0 (0 → 0) | 15 → **16** (15 → 16) | 40 → **45** (40 → 45) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_roll_rate_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `m3_hidden_runway_consistent` | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `misaligned_transitions` | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `off_pavement_moving_frames` | 15 → **15** (15 → 15) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 55 → **56** (62 → 63) | 0 → 0 (0 → 0) | 15 → **15** (15 → 15) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pivot_in_place` | 5 → **5** (6 → 6) | 0 → 0 (2 → 2) | 3 → **3** (3 → 3) | 3 → **3** (3 → 3) | 4 → **3** (2 → 1) | 0 → 0 (0 → 0) | 5 → **5** (5 → 5) |
| `rest_pose_change_frames` | 0 → 0 (1 → 1) | 0 → 0 (14 → 14) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 10 → **10** (10 → 10) | 8 → **8** (8 → 8) | 5 → **5** (5 → 5) | 28 → **28** (28 → 28) | 25 → **25** (26 → 26) | 0 → 0 (0 → 0) | 10 → **10** (10 → 10) |
| `roll_turn_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 3 → **6** (3 → 6) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_yaw_rate_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 6 → **6** (6 → 6) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `taxi_hole_stop_frames` | 0 → 0 (0 → 0) | 78 → **78** (78 → 78) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `taxi_speed_mismatch_frames` | 18 → **13** (18 → 13) | 19 → **19** (20 → 20) | 4 → **4** (4 → 4) | 2 → **1** (2 → 1) | 27 → **23** (30 → 26) | 1 → **1** (0 → 0) | 13 → **9** (13 → 9) |
| `tg_no_contact` | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |

Failed gates per window (heli / pat / night / weekday / weekend / od3s / od3p), 120 s: 17 / 20 / 14 / 22 / 26 / 4 / 12 → 16 / 21 / 14 / 21 / 26 / 3 / 12; 60 s: 18 / 22 / 14 / 22 / 28 / 3 / 13 → 17 / 23 / 14 / 21 / 26 / 2 / 13.

### 14.5 Cases, checked like a pilot (final engine)

- **Case S (light-jet take-off, 28L; G3, G4 label).** Video S scout, every frame: the crosswind turn at 900-1,590 ft rolls in and out
  once - 0 swings of >= 4° within 1.5 s above 200 ft (round 5: 33 in `d-climb-chase`), roll rate <= 15°/s; below 200 ft <= 2.3° of bank at
  <= 2.5°/s. The OD3 trace (`od3_trace.mjs S`, per second) differs from the round-5 one in the bank (G3: up to 11.0° in the climbing turn; 80 rows differ by > 0.05° or 0.05 m) and slightly in the crosswind-turn path (up to 8.8 m), and in the labels *(corrected in round 5 iteration 3, 15.3 G9: this said 'the round-5 one except the labels'; case P's trace differs from round 5 in the bank too, up to 5.8° in 61 rows)*: the SF50 rolls onto 28L at 6-8 kt without
  stopping and now reads Taxiing (provisional) → Taxiing on the runway 28L (provisional) → Take-off roll 28L (provisional) (round 5: 'Lined
  up 28L (provisional)' for 5.8 s while rolling at 7 kt). Ground: drawn speed within 0.54 kt of the shown speed (2-30 kt), braking <= 1.96
  m/s² over 0.3 s; flaps 15° from the hold to 400 ft as before.
- **Case P (single-turboprop landing, 28L; G7, G8).** Touchdown, roll-out and exit unchanged (13.5). Flaps (video P scout, every frame):
  40° through the roll-out and the runway taxi, retracting from the exit (39.6° → 21.3° while taxiing to the hold-short), 20.9° → 5.5°
  through the post-landing hold-short, 5.2° → 0 on the taxi-in, 0 at the stop; the engine's own flap state (OD3 trace) is now the views':
  1 through the runway taxi, retracting from the exit. Largest ground deceleration over 0.3 s: 3.5 m/s² (the planned braking after the last
  roll fix, 13.8).
- **Case J (weekend large-cabin business jet at the hold; G4).** Its type's roll limit is 1.98 m/s² (the MTOW cap of 1.8 m/s², raised to
  the type's own take-off table value); no decision-(e) plan within the limits exists at any rung, so it is hidden with the 1.5-s fade, as
  M3 hides it at 60 s. Round 5 drew a 13-s roll at 4.5 m/s².
- **Cases Q1-Q3 (forced plans of rolling aircraft; G8 (a)).** Not changed: Q3 21-22° at 281-289 ft for ~1.5 s (round 5: 0.5 s), Q1 / Q2 as in
  13.5 with 14 more frames. Q2's forced crosswind turn at 99 kt also rocks 13 ↔ 21° about once a second from 240 to 450 ft (14 of the
  weekend's 25 `bank_rock_episodes`; the section-13 engine 9 ↔ 19°): on a plan the drawn bank is the body's own turn rate smoothed over
  0.4 s, and that rate pulses between < 1 and ~6.8°/s behind the plan's target (the air follower's heading limit cycle).
- **G5 cases.** The weekend trainer of the first final tree (14.3 G5): with the direction rule it follows its target as the section-13
  engine does (0.1-s probe, local). The landing roll released from its 'behind' hold no longer drops 32.6 → 6.4 kt in a frame; it runs
  on past its trail end; a later 0.3-s sample of the same roll still reads 11 m/s² (31.9 → 25.6 kt). The route that starts with a
  turn-round stop still stops the body (12.4 → 5.4 → 0 kt, a standing target).

### 14.6 Corrections of section 13

- 13.3 V1 / 13.5 case P (G7): 'flaps 0° at the post-landing hold-short' read the flap target; the drawn flaps retract through it
  (corrected in place, marked).
- 13.4 / 13.8 (G6): each window's counters are given separately (corrected in place).
- The wing-rock counts of 13.8 (1,609 / 1,591 reversal episodes in the weekend window, 31-33 in video S) were counted with a different,
  local measure; `bank_rock_episodes` (14.2) is the gate now. Values of that gate printed while this iteration's harness was being written
  were invalid (an extremum test that never confirmed the first extremum); every value in 14.3 / 14.4 is of the final harness.

### 14.7 Residuals (not fixed; all measured above)

- **G5:** `ground_decel_frames` 30 / 68 / 15 / 52 / 85 / 0 / 15 → 24 / 65 / 12 / 52 / 77 / 0 / 15 (120 s): 22 target steps (a plan → fix-following or roll → taxi hand-over whose target speed itself jumps,
  e.g. a landing roll handing over from its roll target to fix-following: 38.9 → 20.1 kt in 0.3 s, pat), 15 dead stops at taxi
  speed (8 before: fix-following targets that stop between two fixes, and now also a body that has overrun its trail end and stops dead
  when its target then stops - braking it at G_DEC past the end would remove those), 29 drops of the drawn position's speed alone (corner cuts of the box filter
  at hand-overs), 6 speed drops. `groundJoltKept` counts the clamp's firings that are left (5-35 per window).
- **G3:** `bank_rock_episodes` 225 / 665 / 152 / 368 / 710 / 23 / 96 → 3 / 6 / 2 / 3 / 25 / 0 / 2 (120 s; 60 s in 14.4) - case Q2's forced turn (14.5), the rest single episodes in data turns (fix-following Hermites at
  50-740 ft). `roll_turn_samples` weekend 3 → 6: three data turns where the windowed bank lags the body's turn by more than 8°.
- **G8 (a):** `forced_low_bank_frames` pat 5 → 15, weekend 137 → 151; `forced_speed_drop_frames` pat 0 → 2 (case Q3).
- **Other regressions of this iteration** (120 s): `low_bank_landing_frames` pat 10 → 12, weekday 15 → 16, weekend 40 → 45 (planned
  finals: the same plans and turns, 1-2° more bank behind the smoothed direction); `handover_rate_frames` weekday 19 → 21;
  `label_flicker` heli 6 → 7, od3p 4 → 5; `air_climb_samples` heli 57 → 58; `pitch_phase_samples` weekend 0 → 1;
  `off_pavement_moving_frames` weekend 55 → 56; Not traced further.
- **G9 (regressions against table 12.4, listed in 13.8):** unchanged where this iteration did not touch them (table 14.4 has the current
  values). Still failing as in 12.7 / 13.8: `grass_route_frames`, `fw_in_building_frames`, `air_climb_samples`, `air_accel_samples`,
  `tg_no_contact`, `liftoff_plateau_frames`, `ground_fast_roll_frames`, `label_overflight_hwd`, `taxi_hole_stop_frames`,
  `low_bank_landing_frames`, `air_substall_samples`, `air_overspeed_samples`, `handover_rate_frames`, `roll_start_yaw_frames`,
  `pivot_in_place`, `label_flicker`, `off_pavement_moving_frames`, `taxi_speed_mismatch_frames`.

### 14.8 Other checks, wanted, inferred, not verified

- `python3 -I -B tools/check_airport.py` (all hard checks, with this section in place): ALL HARD CHECKS PASSED; `--d1-windows`: 23 / 23
  planted event-time cases and 29 / 29 type cases right, 0 hits, 15 / 15 app screenshots with `d1_labels` and `d1_clock`.
- `node --check` on every edited JS file: OK. OD3 traces refreshed (local), checked per second (14.5). Video: `docs/phase3_video.md`
  section 17. App: `docs/phase2_app.md` section 13.
- **Wanted:** none new.
- **Inferred, not sourced** [inf]: `BANK_H` 1 s, `BANK_LAG_S` 0.3 s, `BANK_BAND` 8°, the 0.4-s smoothing of the body's own turn and the
  0.6-s shortest window; `G_DEC` 3 m/s², the overrun allowance max(3 m, 0.6 s of travel), the trail-direction rule (0.5 m, or 0.1 m within 20° of the nose), the catch-up rate 0.3 m/s per m
  (>= 0.8 x), the restart distance max(10 m, 3 s of travel); the type roll caps (2.5 / 2.1 / 1.8 m/s² for jets <= 10 t / <= 20 t /
  heavier, 3.0 m/s² for turboprops > 5.7 t: design values, not AFM figures; the MTOW is the FAA ACD's [obs]); the 2.5-m/s 'Lined up' limit;
  the gate limits of 14.2.
- **Not run:** live mode; a real phone; the full videos (the orchestrator's, after OD4's look fixes).

## 15. Fix round 5, iteration 3 - recheck findings G1-G10 (2026-11-27)

The recheck of section 14 left ten findings open (G1-G10: D1 screenshots, ground jolts, wing rock, doc items, world paint, a route stop,
roll labels, harness residuals). This iteration was stopped once (paused for the account usage limit) after the D1 part (G1) and the hold
marking (G6) had been written; its WIP was checkpointed and the restart re-verified both, then did the rest. It changed
`js/live/{traffic,motion,markings}.js`, `tools/traffic/replay_engine.mjs`, `tools/check_airport.py`, `docs/phase2/` (two images and
`SOURCES.json`) and the docs (`js/live/aircraft.js`, `ground.js`, `classifier.js`, `parking.js`, the app shell, `js/video/**`,
`tools/video/**` and every OD4-owned file unchanged). Cases keep the names of sections 13 / 14 (window, class, anonymous label).

### 15.1 Method

- **Before** = the final engine of section 14 (`traffic.js` 9437e3c5a1ea, `motion.js` ba446d169cb7) under the final harness of this
  iteration (`replay_engine.mjs` 49cac0e2f9fd, with the gates of 15.2). On every gate that 15.2 does not change it reproduces table 14.4
  cell for cell, in all seven windows at both lookaheads. **After** = `traffic.js` cf1d7dce5631, `motion.js` 255fa1fb9cf6 (the committed
  files). Harness `node tools/traffic/replay_engine.mjs <w> --strict --open app --lookahead 120|60 --log`, 10-Hz frames, frozen copies of the
  trees, deterministic. The machine was shared with another workflow's renders the whole time (load 15-27 on 4 CPUs); every run is nice'd.
- Every engine item was reproduced first on a 10-Hz probe of the case (local scripts in `out/`, not committed: they print types and window
  seconds), then fixed and re-probed. Intermediate trees measured in full and changed or dropped (15.3): a Dubins arc in 1-deg steps (G3:
  it changed which plans fit - `low_bank_frames` pat 0 -> 61); the lateral-first acceleration limit for every target (G3: `air_overspeed_samples`
  weekend 2 -> 10, `off_reports_samples` night 0 -> 2, weekend 0 -> 6, pat `bank_rock_episodes` 6 -> 10); a tangent shared by both intervals at
  an airborne fix (G3: pat `bank_rock_episodes` 6 -> 59, `air_accel_samples` 8 -> 34, `air_overspeed_samples` 3 -> 23); a 'Take-off roll' label
  from the first acceleration of a reconstructed touch-and-go (G8: `label_takeoff_slow` pat 0 -> 34, weekday 5 -> 121); the anticipation
  without the physics offset and without the lift-off rule, and the trail without its re-anchoring (G2: video S's plan gate failed, a pat
  touch-and-go lifted off 15 kt slow - 15.3); the braking behind a touchdown capped at `LIM.rollDec` (G2: `teleports_engine` weekend 0 -> 1).
  The OD3 traces (`node tools/traffic/od3_trace.mjs S|P`) and both video scouts were checked frame by frame on the final tree (15.5,
  `docs/phase3_video.md` section 18).

### 15.2 New and changed gates (harness `r5i3Frame`, all limit 0)

- `ground_decel_frames` (G2, changed): the target's own braking excuses a frame only up to the engine's roll braking limit, `LIM.rollDec`
  3.5 + 0.1 m/s² (it was 6 m/s²: bodies that copied a target braking harder than the engine allows were not counted - INFO
  `ground_decel_plan_frames` weekend 120, weekday 10, od3p 4, heli 2 frames on the section-14 engine).
- `label_roll_backward` (G8): a ground roll from a drawn touchdown (airborne the frame before) until the body is airborne again or slower
  than 7.7 m/s; once 'Take-off roll' has been shown, 'Landing roll' or 'Touch-and-go' again - episodes.
- `route_runway_stop_frames` (G7): on the ground within 4.5 km, the target a taxi route, the drawn speed below 0.5 m/s with the body's centre
  inside a runway's protected zone (nearer its centreline than its runway holding position - the taxigraph hold bars' median, `TaxiNet.holdDist`
  - along it +-30 m past its ends).

### 15.3 Findings: reproduction, cause, change, status

| # | Finding | Reproduced | Cause | Change | Status |
|---|---|---|---|---|---|
| G1 (major, D1) | Two screenshots of committed jobs were clocked by the job itself | the two jobs read, the images looked at | the clock rule covered only HUD elements derived from elapsed time, not a shot whose instant a committed job fixes | (restart: verified, unchanged) both JPEGs re-masked with Pillow from the committed JPEGs: the 3-D view (aircraft positions and every label), the card's state rows and the list / tab counts and phase / runway lines are blanked; what they document stays (the card header and type-only rows, the wrapped view row, the pills, the credit line, the sheet's tabs). `tools/check_airport.py` `_d1_job_clocked`: a SOURCES entry whose committed livetest job loads a recorded pack (`mode=replay` / `snapshot`) and waits a committed default before its shots counts as clocked; its `d1_clock` must say `job-clocked` and that every aircraft state is masked (or that none is shown) - hard, with 5 planted entries | **fixed**: 2 job-clocked screenshots, both reviewed; planted entries 5 / 5 right |
| G2 (major) | Ground speed steps of 10-23 kt in 0.1-0.3 s at landing-roll hand-overs and dead stops from taxi speed in every window but od3s; the gate excused bodies copying a target braking up to 6 m/s² | the recheck's 10-Hz probe reproduced exactly on the frozen section-14 tree (weekend 18 episodes, pat 9, heli 6, weekday 8, night 1, od3p 4, od3s 0; worst 35.9 -> 18.0 kt, 38.9 -> 20.1 kt); per-frame debug of the cases (local) | the body followed its target's CURRENT speed and position only: where the target stopped or slowed abruptly ahead (a fix-following run handing over to a route that starts by turning round, a planned landing roll handing over to the fixes at half its speed, a Hermite stopping between two fixes) the body reached the trail end at its old speed and was clamped to it; a fix-to-fix Hermite's speed FIELD (the reported speed at its first fix) also disagreed with its positions (31 kt against 40-45 kt), and the body braked to the field; behind a landing roll the body copied its target's braking + 0.2 m/s² | (a) **anticipation** (`traffic.js` `groundAhead`): a moving ground body samples its target 0.3-8 s ahead (up to its braking time + 1.5 s) along the target's own path and limits its speed so it can brake - at `G_DEC` 3 m/s² on a roll, `LIM.taxiDec` 2 m/s² taxiing - to every speed the target will have, by the point where the target has it (the speed there is the target's path speed, the secant between samples; a target that turns back stops first); without side effects (no instant past the newest fix, no take-off / landing transition or airborne interval, the rest pose / raw position / reconstruction restored, a late-join plan built by the samples dropped with its cache entries; the samples carry the body's current physics offset, `tr.physOff`, as its target does; a target that lifts off within the horizon is not braked for); (b) the body takes the target's PATH speed over the next 0.3 s where the speed field disagrees by > 0.5 m/s; (c) a body still faster than the creep when its target stops brakes along its own braking curve; (d) behind a touchdown a body ahead of or faster than its target brakes as hard as the target and no harder (the target's braking + 0.1 m/s², was + 0.2; up to 5 m/s²) - capping it at `LIM.rollDec` was tried and dropped: a large business jet rolled 17 m ahead of its planned landing roll braking at 3.7 m/s², into the plan's back-taxi turn, stopped there and pivoted while its target ran on, and was cut 155 m away (`teleports_engine` weekend 0 -> 1), the round-4 case this rule was made for; (e) the run past the trail end (round 5 iteration 2) also from 0.3 m/s while the target moves; (f) a body that has run past its trail end is anchored where it is before the target's next point is laid (the trail used to bend from its old end and the body's place on it jumped sideways); (g) gate exemption narrowed to <= 3.6 m/s². Two intermediate trees of this iteration were corrected after the video S plan's hero-motion gate failed on the first (the hero leaving the FBO: 7.9 kt behind a 5.2-kt route target - a 0.4-m physics offset read as 1.2 m/s of extra path speed - ran past its trail end at a corner and jumped 0.27 m sideways in one frame) and a pat probe showed a light single's touch-and-go braked in advance to the 33-kt hand-over speed and lifted off 15 kt slow: (a)'s offset and lift-off rules and (f) | **partly fixed**: `ground_decel_frames` 25 / 65 / 12 / 62 / 196 / 0 / 18 -> 6 / 41 / 11 / 39 / 98 / 0 / 5 (120 s; heli / pat / night / weekday / weekend / od3s / od3p); the recheck's probe (speed drops > 3.6 m/s² over 0.3 s, 120 s) 6 / 9 / 1 / 8 / 18 / 0 / 4 -> 1 / 2 / 0 / 3 / 5 / 0 / 1 episodes, the worst left a 13.8-kt stop at the start of a planned back-taxi turn (15.7 (e)); the left-overs: 15.7 |
| G3 (major) | Wing rock left in one forced climb-out (14 of the weekend's 25 `bank_rock_episodes`) and in fix-following data turns | 10-Hz air probes (local) of the forced climb-out and of a pat data turn: the forced plan's TARGET turned 1.3 -> 4.3 -> 5.5 -> 1.3 deg/s about once a second; the body 55-100 m behind it turned 0.6 <-> 6.0 deg/s frame by frame; in the data turn the target's direction jumped 25° in one frame at a fix | (1) `retimePath` resampled a Dubins arc drawn in 5-deg chords (66 m at 760 m radius) at 96 instants: resampled segments that straddled a chord vertex turned and the others did not; (2) the air follower scaled its acceleration as one vector: a large along-track error (a forced climb-out may not close its gap, `TO_OVER_V`) starved the turn, then the 'turning at its limit' rule gave the full turn for a frame - a limit cycle; (3) a fix-following Hermite chose its tangent per interval (the reported velocity where it agreed with THAT interval's chord, else the chord): a fix whose report agreed with one chord but not the other got two tangents and the target's direction jumped there | (1) `retimePath` re-times a path that can be evaluated along its own arc length (`motion.js` `turnFlight` / `straightHermite` `atS`) along it, not along the resampled polyline - the plan validators keep reading `atRaw`, so no plan choice changes (tried first and dropped: the Dubins arc in 1-deg steps - it changed which plans fit, `low_bank_frames` pat 0 -> 61); (2) behind a reconstructed plan (x/plan modes) the limit keeps the lateral part first and gives the along-track part the rest (tried for every target and dropped: `air_overspeed_samples` weekend 2 -> 10, `off_reports_samples` night 0 -> 2, weekend 0 -> 6, pat `bank_rock_episodes` 6 -> 10); (3) not changed: a tangent shared by both intervals at a fix (the report where it agrees with every chord around the fix, else the mean of the chords) was tried and dropped - it moved every fix-following air path (pat `bank_rock_episodes` 6 -> 59, `air_accel_samples` 8 -> 34, `air_overspeed_samples` 3 -> 23) | **partly fixed**: the forced climb-out turns evenly (15.5: bank 17.9-19.1°, was 13.3-25.5°); `bank_rock_episodes` weekend 25 -> 11, weekday 3 -> 2, the other windows unchanged (heli 3, pat 6, night 2, od3s 0, od3p 2); the data-turn rock is left (15.7) |
| G4 (minor, D1) | 14.3's G6 row described the effect instead of the change | text | - | the row now says only that two windows' counters were reported as one | **fixed** |
| G5 (minor, D1) | An earlier statement for the owner was incomplete | - | - | completed | the owner has the list (15.9) |
| G6 (minor, world paint) | Hold A1 (and Z1) near the 28L end drawn reversed: an aircraft holding there faced the dashed lines (video S's hold) | abs(`n . toRw`) computed from `data/hwd_airport.json`: 0.02 (A1) and 0.00 (Z1), every other hold 0.81-1.00; a local check of every hold bar (solid -> dashed vector) on the old and new `markings.js` | `markings.js` chose the holding side by the direction to the runway CENTRELINE, which is degenerate for a hold on a taxiway parallel to the runway | below 0.3 the runway side is the way's own direction toward the runway rectangle: walked along the way from the bar both ways in 1-m steps (<= 250 m), the direction that enters a runway rectangle first, else the one that comes closest (`holdWayToRunway`); the inventory notes it (2 holds) | **fixed**: A1 and Z1 flipped (solid lines now on the side away from the 28L entry, dashed toward it), the other 21 unchanged; app still: 15.5 |
| G7 (minor) | Video P / case P: after the post-landing hold the PC-12 crossed 28R and slowed from 8.9 to 0.6 kt at the far runway edge on an inferred route, then accelerated again | OD3 P trace (local, iteration-2 tree), per second at the 28R edge: 8.9 -> 5.4 -> 2.3 -> 0.8 -> 2.2 -> 4.1 kt; a debug print of the route profile: hole 49.1 s, route 196 m, start 0.57 m/s, end 6.3 m/s, at the 4.5-m/s typical cruise 46.9 s | `motion.js` `profilePath` put a route's spare time into ONE stop at the slowest point of the path (here the corner where the straight crossing rejoins the taxiway, on the runway's edge) whenever the cruise at the typical speed was still too fast; 'start at rest' meant < 0.5 m/s, so a start at 0.57 m/s got an interior stop (with no dwell left: a slow-down to ~0) | the spare time is spread over the whole path first: unless the path starts or ends at rest (< 0.5 m/s - a wait there, as before), the cruise goes on down to `TAXI_SLOW` 2.0 m/s (3.9 kt) before a stop is put in (bisection between that and the typical speed); a stop that is still needed is never put on a runway or between a runway and its holding position + half the aircraft's length (`stopOk`, `traffic.js` `rwyZone`: the taxigraph hold bars' median distance per runway) - else at the slowest allowed point | **fixed**: case P crosses 28R and taxis on at 8.2 kt (6.0-6.9 kt through the two corners after the crossing; OD3 P trace; video P: 15.5); gate `route_runway_stop_frames` (15.2) 9 / 122 / 0 / 6 / 5 / 0 / 8 -> 2 / 0 / 0 / 0 / 0 / 0 / 2 - the 2 left (heli 2, od3p 2) are routes that run along a runway their whole length (15.7) |
| G8 (minor) | Reconstructed touch-and-go rolls flipped their label: 'Take-off roll' at the touchdown, 'Landing roll', 'Take-off roll' | probe label sequences on `xplan:landing:roll` touchdowns (local): weekend 4, pat 4, weekday 1 such rolls with a label going back | the fix labels around the hole (the classifier's take-off roll / touch-and-go) and the plan phase (landing roll) were used by turns: `drawnPhase0` applies the plan phase only where the fix label is not a runway event | `traffic.js` `displayPhase`: the roll of a reconstructed landing (an x/plan landing roll) whose following fixes take off again (an airborne fix, or one labelled take-off roll / touch-and-go, before the roll slows to taxi speed) is labelled 'Touch-and-go' from the touchdown to the lift-off - the classifier's own label for the episode; a reconstructed roll that does not take off again is a landing roll, and once 'Take-off roll' has been shown it stays. (A first version labelled 'Take-off roll' from the first acceleration on; a take-off plan that joins the roll slowed down again on the runway, and 'Take-off roll' was shown at 22 kt while braking: `label_takeoff_slow` pat 0 -> 34, weekday 5 -> 121 - dropped.) Gate `label_roll_backward` (15.2) | **fixed** for reconstructed rolls: `label_roll_backward` 3 / 7 / 0 / 4 / 7 / 0 / 3 -> 2 / 0 / 0 / 0 / 1 / 0 / 2; the five left are not reconstructed touch-and-gos (15.7) |
| G9 (minor, docs) | 14.5 said case S's OD3 trace was the round-5 one except the labels; 13.3 V1, 13.5, 14.3 G7, `docs/phase2_app.md` 12 and `docs/phase3_video.md` 16 put video P's flaps up from frame ~2185; section 13 numbered the recheck's findings R1-R10 | the recheck's traces and the iteration-2 scout (local) | written from memory of an earlier trace / scout | corrected in place, each correction marked; 15.6 lists them | **fixed** |
| G10 (minor, QA) | The strict harness still fails in every window; rises of `off_pavement_moving_frames` (13.4: heli 9 -> 15, od3p 11 -> 15) and `pivot_in_place` (13.4: night 2 -> 3, weekday 1 -> 3, weekend 1 -> 4, od3p 3 -> 5) not traced | the harness's per-frame log lines of the section-12 and section-14 engines (local), 10-Hz probes | (traced) `off_pavement_moving_frames`: in heli one episode, in od3p one episode - a fix-following taxi past a corner with one main wheel over the pavement edge, 0.6-1 s longer than before round 5 (the round-5 smoothed fix-following taxi takes the corner on a slightly wider line); `pivot_in_place`: the new entries are 30-32° turns with 0.3-0.5 m of movement (the gate's limits: 30° within < 0.5 m) at walking speed - taxi starts in smoothed fix-following taxi (`gg:taxi`), on routes and at holds (rest, `gg:lin` hold-short) | not changed (no engine fault: both are at the gates' thresholds); the residuals per gate are in 15.7 | **traced**, open |

### 15.4 Results: strict harness, before → after, all seven windows

Cells: 120-s lookahead before → after (60 s: before → after); bold = still above its limit. Gates that are 0 before and after in every
window are not listed. Before = section 14's final engine under this iteration's harness (15.1); after = the committed engine.

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `air_accel_samples` | 13 → **13** (13 → 13) | 8 → **8** (8 → 8) | 6 → **6** (6 → 6) | 9 → **9** (9 → 9) | 27 → **27** (27 → 27) | 0 → 0 (0 → 0) | 3 → **4** (3 → 4) |
| `air_climb_samples` | 58 → **57** (58 → 57) | 66 → **66** (66 → 66) | 3 → **3** (3 → 3) | 16 → **16** (16 → 16) | 100 → **101** (103 → 104) | 3 → **3** (3 → 3) | 21 → **20** (21 → 20) |
| `air_float_runway_frames` | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_overspeed_samples` | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_substall_samples` | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `bank_rock_episodes` | 3 → **3** (3 → 3) | 6 → **6** (6 → 6) | 2 → **2** (2 → 2) | 3 → **2** (3 → 2) | 25 → **11** (25 → 11) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) |
| `forced_low_bank_frames` | 0 → 0 (0 → 0) | 15 → **13** (15 → 13) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 151 → **120** (151 → 120) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `forced_speed_drop_frames` | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `fw_in_building_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 55 → **53** (55 → 53) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `grass_route_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 49 → **47** (45 → 43) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_decel_frames` (changed, 15.2) | 25 → **6** (23 → 6) | 65 → **41** (58 → 36) | 12 → **11** (12 → 11) | 62 → **39** (62 → 39) | 196 → **98** (196 → 98) | 0 → 0 (0 → 0) | 18 → **5** (18 → 5) |
| `ground_fast_roll_frames` | 19 → **19** (19 → 19) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 24 → **24** (24 → 24) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_overlap_frames` | 0 → 0 (0 → 0) | 1 → 0 (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `handover_rate_frames` | 63 → **64** (63 → 64) | 15 → **15** (17 → 17) | 11 → **11** (11 → 11) | 21 → **20** (21 → 20) | 55 → **59** (55 → 59) | 1 → 0 (1 → 0) | 35 → **35** (35 → 35) |
| `label_flicker` | 7 → **7** (6 → 7) | 19 → **18** (21 → 20) | 4 → **3** (4 → 3) | 18 → **9** (20 → 12) | 28 → **26** (32 → 25) | 0 → 0 (0 → 0) | 5 → **4** (5 → 4) |
| `label_overflight_hwd` | 0 → 0 (59 → 59) | 122 → **122** (173 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 154 → **154** (235 → 235) | 0 → 0 (0 → 0) | 0 → 0 (58 → 58) |
| `label_roll_backward` (new) | 3 → **2** (2 → 2) | 7 → 0 (8 → 1) | 0 → 0 (0 → 0) | 4 → 0 (3 → 2) | 7 → **1** (7 → 2) | 0 → 0 (0 → 0) | 3 → **2** (2 → 2) |
| `label_roll_flicker` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_takeoff_slow` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 5 → 0 (5 → 2) | 5 → **5** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_plateau_frames` | 18 → **18** (18 → 18) | 21 → **21** (21 → 21) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 8 → **8** (8 → 8) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_frames` | 18 → **18** (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_landing_frames` | 0 → 0 (0 → 0) | 12 → **12** (12 → 12) | 0 → 0 (0 → 0) | 16 → **16** (16 → 16) | 45 → **45** (45 → 45) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `m3_hidden_runway_consistent` | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `misaligned_transitions` | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `off_pavement_moving_frames` | 15 → **15** (15 → 15) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 56 → **85** (63 → 86) | 0 → 0 (0 → 0) | 15 → **15** (15 → 15) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pivot_in_place` | 5 → **4** (6 → 5) | 0 → **1** (2 → 3) | 3 → **2** (3 → 2) | 3 → **2** (3 → 2) | 3 → **3** (1 → 3) | 0 → 0 (0 → 0) | 5 → **2** (5 → 2) |
| `rest_pose_change_frames` | 0 → 0 (1 → 1) | 0 → 0 (14 → 16) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 10 → **10** (10 → 10) | 8 → **8** (8 → 8) | 5 → **5** (5 → 5) | 28 → **28** (28 → 28) | 25 → **25** (26 → 26) | 0 → 0 (0 → 0) | 10 → **10** (10 → 10) |
| `roll_turn_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 6 → **7** (6 → 7) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_yaw_rate_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 6 → **6** (6 → 6) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `route_runway_stop_frames` (new) | 9 → **2** (9 → 2) | 122 → 0 (122 → 0) | 0 → 0 (0 → 0) | 6 → 0 (6 → 0) | 5 → 0 (5 → 0) | 0 → 0 (0 → 0) | 8 → **2** (8 → 2) |
| `taxi_hole_stop_frames` | 0 → 0 (0 → 0) | 78 → 0 (78 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `taxi_speed_mismatch_frames` | 13 → **9** (13 → 9) | 19 → **32** (20 → 33) | 4 → **8** (4 → 8) | 1 → 0 (1 → 0) | 23 → **11** (26 → 14) | 1 → **1** (0 → 0) | 9 → **9** (9 → 9) |
| `tg_no_contact` | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |

Failed gates per window (heli / pat / night / weekday / weekend / od3s / od3p), 120 s: 18 / 23 / 14 / 23 / 28 / 3 / 14 → 18 / 19 / 14 / 18
/ 26 / 2 / 14; 60 s: 19 / 25 / 14 / 23 / 28 / 2 / 15 → 19 / 22 / 14 / 20 / 26 / 1 / 15. (The before counts include the two new gates; on
the section-14 engine they fail in five windows each. `teleports_engine` and every other gate not listed: 0 before and after.)

### 15.5 Cases, checked like a pilot (final engine)

- **Case S (light-jet take-off, 28L).** The OD3 trace (`od3_trace.mjs S`, per second) is the iteration-2 one: 0 rows differ by > 0.05° of
  bank or 0.05 m (largest 0.03 m), the same labels, the same checks (lift-off 550 m along 28L at 85 kt, 8.4° pitch). Video S's scout (every
  frame, final snapshot): the plan's shot reports equal section 17's, 0 wing-rock swings, roll rate <= 15°/s above 200 ft and <= 2.4°/s
  below, no ground position step off the drawn speed but the timeline's two cuts, the shown speed's largest drop 2.1 m/s² over 0.3 s (the
  slow-down on 28L before the roll - the same on the section-14 engine, local probe of the video pack).
- **Case P (turboprop landing, 28L; G7).** The OD3 trace: the landing, the roll-out, the exit and the post-landing hold-short as in
  iteration 2 (the same labels: Final 28L -> Landing roll 28L -> Taxiing on the runway 28L -> Taxiing -> Holding short -> Taxiing -> Stopped);
  then the crossing of 28R on the inferred route no longer stops at the far edge: from the hold it accelerates to 8.0-8.3 kt, slows to
  6.8-6.9 kt through the corner onto the crossing and 6.0-6.1 kt through the corner after it, and taxis on at 8.2 kt (iteration 2: 8.9 ->
  5.4 -> 2.3 -> 0.8 -> 2.2 -> 4.1 kt at the far edge). Only the taxi after the hold differs from iteration 2 (and the landing roll by
  <= 0.4 kt / 6 cm); no bank differs. Video P's scout: from the post-landing hold-short the PC-12 taxis across 28R and on at 5.9-12.4 kt
  (5.9 kt at frame 2222, the corner after the crossing; iteration 2: 0.6 kt at the far edge), the drawn flaps up (< 0.05°) from frame 2166 as
  in iteration 2, 0 wing-rock swings, the roll-out's largest drop 3.2 m/s² over 0.3 s.
- **Weekend, forced climb-out of a light single (G3).** 10-Hz probe (local): the forced plan's target turns at a constant 3.70 °/s
  through the climbing turn (section-14 engine: 1.2-5.5 °/s, changing about once a second), the body at 3.4-3.9 °/s (0.2-6.8), the bank
  steady at 17.9-19.1° (13.3-25.5°).
- **Pat window, a data turn (G3 residual).** The fix-following target's direction still jumps 25° in one frame at a fix whose reported
  velocity agrees with one chord and not the other; the body rocks once there (15.7).
- **Reconstructed touch-and-goes (G8).** Weekend, pat and weekday rolls that went 'Take-off roll' -> 'Landing roll' -> 'Take-off roll' read
  'Touch-and-go' from the touchdown to the lift-off (`label_roll_backward` pat 7 -> 0, weekday 4 -> 0; the five left in heli, od3p and
  weekend are not touch-and-gos, 15.7).
- **Hold A1 (G6).** The app (`livetest.mjs`, snapshot mode, video S's pack at its hold; local, not committed): the SF50 holding short faces
  the two solid lines, the dashed lines are beyond them on the runway side; looked at from ahead of the aircraft and from its quarter.

### 15.6 Corrections of sections 13 and 14 (G9)

- 14.5 case S: 'the OD3 trace is the round-5 one except the labels' was wrong - it differed from the round-5 trace in the bank (G3: up to
  11.0° in the climbing turn; 80 rows differ by > 0.05° or 0.05 m), slightly in the crosswind-turn path (up to 8.8 m) and in the labels;
  case P's trace differed in the bank too (up to 5.8°, 61 rows). Measured on the two traces of the recheck (local); corrected in place.
- 13.3 V1, 13.5, 14.3 G7, `docs/phase2_app.md` 12 and `docs/phase3_video.md` 16: video P's drawn flaps were up (< 0.05°) from frame 2166
  of the iteration-2 scout, not ~2185 (read on that scout's trace: 20.9° at 2109, 5.2° at 2152, 0.4° at 2165, 0.03° at 2166; the same on
  this iteration's scout); corrected in place.
- Section 13 numbered the recheck's last two findings R9 / R10; that recheck had nine (R1-R9): the light-single correction is R8 and the
  strict residuals R9 (13 heading and intro, 13.3 V7, 12 intro / 12.8 R8). Corrected in place.

### 15.7 Residuals (not fixed; all measured above)

- **G2, `ground_decel_frames`** 6 / 41 / 11 / 39 / 98 / 0 / 5 (120 s). By kind (the harness's log lines, local): (a) a planned landing roll
  that brakes harder than `LIM.rollDec` and the body that follows it as hard (weekend, a large business jet's roll-out at 3.8 m/s², ~70
  frames; the body copying a touchdown hand-over's target braking at 3.7-4.0 m/s² in heli / od3p and weekend) - the plan's roll-out rate is
  the plan's (not changed here); (b) the gate's position term alone at taxi speeds (the drawn position's speed along the heading falling
  3.6-10 m/s² over 0.3 s while the shown speed falls < 3 m/s²: heli, pat, night, weekday, weekend); (c) targets that step by themselves
  (weekday: reconstructed touch-and-go / landing rolls whose target brakes at 5-9 m/s²; weekend: a reconstructed touch-and-go whose target
  steps at 29.5 m/s² and a fix-following one braking at 5.1 m/s²; pat: a touch-and-go whose roll hands over to the fixes 22 kt slower just
  before they climb away - the anticipation does not brake for a target that lifts off within its horizon); (d) a fix-following touchdown
  1.7 m behind its target and 6 kt faster, clamped to its trail end (pat, 57.5 -> 54.8 kt in 0.1 s; unchanged from section 14); (e)
  **new**: the large business jet of (a), now 1-3 m behind its planned landing roll (6-7 m on the section-14 engine), is released from the
  touchdown hold when the plan turns for its back-taxi with the target beside it, and the trail-follower holds its speed down for the
  misalignment: 13.8 -> 0.2 kt in 0.4 s, a pivot, then 36 m behind its target, caught up within ~35 s (no cut). The recheck's probe finds
  12 episodes left (46 on the section-14 engine): 4 of kind (a), 6 of (c), 1 of (d), 1 of (e).
- **G3, the data-turn rock** (`bank_rock_episodes` 3 / 6 / 2 / 2 / 11 / 0 / 2): a fix-following Hermite still takes its tangent per
  interval, and where a fix's reported velocity agrees with one chord and not the other the target's direction jumps at the fix (pat: 25°
  in one frame); the body rolls in and back once. The shared tangent that removes it moved every fix-following air path and was dropped
  (15.3 G3). The weekend's 11 are all fix-following air paths (`aa:herm` 10, `aa:geo` 1; 8 of them light singles in pattern work); the
  forced climb-out's 14 are gone.
- **G7, a route along a runway** (`route_runway_stop_frames` heli 2, od3p 2): a route that runs along 10R/28L its
  whole length has no point where a stop is allowed; it crawls at 0.7-1.6 kt with its spare time (2 frames below 1 kt). **G8**: the five
  `label_roll_backward` left (heli 2, weekend 1, od3p 2) are a fix-following roll at 82 kt (the
  classifier's take-off roll then landing roll) and the exit profiles of three reconstructed landings at 48-56 kt (heli, od3p, weekend) -
  not touch-and-goes; the G8 rule covers the reconstructed roll itself.
- **Rises in this iteration** (120 s): `taxi_speed_mismatch_frames` pat 19 -> 32, night 4 -> 8 - four new short episodes, each a slow, tight
  turn (a route corner at 2-3 kt where the section-14 engine stopped and pivoted - G7 spreads the time; a body that now arrives at its
  target's turn-round point at 5 kt instead of stopping dead there - G2) where the box-filtered place on the trail cuts the corner and the
  drawn motion falls 1.4-2.2 kt below the shown speed for 0.5-1 s (weekend 23 -> 11); `off_pavement_moving_frames` weekend 56 -> 85 - one
  episode, a business jet holding short that pivots at its rest pose with one main wheel over the taxiway edge, the same aircraft and place
  as on the section-14 engine and 3 s longer (timing: it arrives at its hold at a different instant); `pivot_in_place` pat 0 -> 1 (30°,
  0.17 m - at the gate's threshold); `rest_pose_change_frames` weekend 0 -> 1 (4 cm); `roll_turn_samples` weekend 6 -> 7;
  `handover_rate_frames` heli 63 -> 64, weekend 55 -> 59; `air_accel_samples` od3p 3 -> 4; `air_climb_samples` weekend 100 -> 101. The
  60-s lookahead has the same rises and `rest_pose_change_frames` pat 14 -> 16, `pivot_in_place` pat 2 -> 3, weekend 1 -> 3, `label_flicker`
  heli 6 -> 7 (not traced one by one).
- **G10 and the rest of the strict harness**: every window still fails (15.4); the traced rises of 13.4 are in 15.3 G10.

### 15.8 Other checks, wanted, inferred, not verified

- **Inferred constants added** (all [inf], chosen on the probes of 15.3, not from a source): the anticipation horizon `GA_TAUS` 0.3, 0.6, 1,
  1.5, 2, 2.5, 3, 4, 5, 6, 8 s up to `GA_H_MAX` 8 s and the body's braking time + 1.5 s, the stop margin `GA_M` 0.3 m, the braking used to plan
  it (`G_DEC` 3 m/s² on a roll, `LIM.taxiDec` 2 m/s² taxiing - the engine's own limits), a target that 'turns back' (the next sample's
  direction < -0.5 against the previous one), the 0.5-m/s disagreement between the speed field and the path speed, the run past the trail end
  from 0.3 m/s while the target moves, the braking behind a touchdown at the target's + 0.1 m/s² (<= 5 m/s²); `TAXI_SLOW` 2.0 m/s (3.9 kt) as
  the slowest spread cruise of an inferred route; the runway zone of a route stop (the hold bars' median distance per runway + half the
  aircraft's length, +-60 m past the runway ends); the touch-and-go label's 90-s look at the following fixes and its 7.7-m/s (15-kt) end of
  the episode; the lateral-first acceleration limit only behind an x/plan target.
- **Checked:** `python3 -I -B tools/check_airport.py` (full, after these docs were written) passes every hard check; `--d1-windows` alone,
  the same; `node --check` on every changed module; the committed tree names no type of 15.3's local probes next to a dated window
  (decision (d); the check's own D1(d) scan); a local probe of ground position steps (a drawn step in 0.1 s more than 0.15 m off the drawn
  speed, both frames on the ground): 43 frames on the section-14 engine, 37 on the final one, the largest 1.49 m in both (od3s, the same
  frames) - not traced one by one.
- **Video** (`docs/phase3_video.md` section 18): both snapshots refreshed to the final engine, re-scouted and re-planned - all gates pass, no
  override; determinism (6 / 6 frames identical per case) and spot stills looked at. **App** (`livetest.mjs`, 4 cases on the final tree,
  local): `docs/phase2_app.md` 14.
- **Not run:** live mode; a real phone; the full videos (the orchestrator's, after OD4's look fixes).
- **Wanted:** a fix-following tangent that does not jump at a fix and does not move every air path (G3 residual); a release from a
  touchdown hold that follows a target turning away beside the body (15.7 (e)); a strict-harness gate for a body's position step on the
  ground (the video plan's hero-motion gate caught 15.3 G2's first intermediate tree; the strict harness has none for every body).

### 15.9 Owner question (G5)

Whether anything in the branch's earlier commits has to be rewritten for D1 is the owner's decision; the owner has the list. Nothing was rewritten.

## 16. Fix round 6 - engine, video gates and D1 (recheck findings R0-R7, items H1-H7, 2026-12-21 / 2026-12-22)

The recheck of round 5 iteration 3 left R0-R7 open. This round was started twice: the first attempt was cut off with its edits in the tree
(comments '(round 6, H1)' to '(round 6, H7)'), the restart checked each of them before / after, corrected or
finished them, and froze the engine below. It changed `js/live/{traffic,motion,ground,aircraft}.js`, `tools/traffic/replay_engine.mjs`,
`tools/video/render.mjs` (the plan's reversal gate), `tools/check_airport.py`, `docs/phase2/` (one image and `SOURCES.json`) and the docs.
Cases are named by window, class and, where needed, an anonymous label. A recheck of this engine (K1-K8) led to iteration 2, **section 16.9**: the
vertical motion of every aircraft that follows its reports, plan building, the flight list, D1. 16.1-16.8 describe iteration 1.

### 16.1 Method

- **Before** = the engine of commit 7d32fa6 (section 15's final one, `traffic.js` cf1d7dce5631, `motion.js` 255fa1fb9cf6) under this round's
  harness; on every gate that 16.2 does not change it gives table 15.4's 'after' cell for cell. **After** = `traffic.js` 585b757fa719,
  `motion.js` 800ec1961265, `ground.js` 0ef12d61867a under `replay_engine.mjs` 7d0a9086429e. Command
  `node tools/traffic/replay_engine.mjs <w> --strict --open app --lookahead 120|60 --log`, 10-Hz frames, frozen copies of the trees.
- **Probes** (local scripts in `out/`, not committed: they print types and window seconds): every drawn track of the seven windows recorded
  at 10 Hz (position, speed, heading, bank, target mode, label) before and after; on them: shown-speed drops faster than 3.6 m/s² over 0.3 s
  on the ground, drawn position steps more than 0.15 m off the shown speed, bank swings (>= 4° one way and back within 1.5 s) and
  reversals, the bank below 50 ft after each lift-off, the roll rate and vertical acceleration within 2-3 s of each climb-out hand-over.
- The OD3 traces and both video scouts: `docs/phase3_video.md` section 20. The app: `docs/phase2_app.md` section 15.

### 16.2 New and changed gates

Harness (`r6Frame`, all limit 0; fixed-wing unless stated):
- `ground_pos_step_frames` (H1; also helicopters): on the ground in both frames, the drawn position's step more than 0.15 m off the step at the
  shown speed.
- `heli_ground_decel_frames` (H1): a helicopter on the ground slowing faster than 3.6 m/s² over 0.3 s.
- `bank_reversal_episodes` (H3): airborne, the drawn bank changing sign by >= 15° in total within 4 s, from >= 3° one way to >= 3° the other.
- `landing_roll_speed_rise` (H4, changed): also any phase after a drawn touchdown (the old gate counted only the 'Landing roll' label): frames more
  than 2 m/s above the roll's lowest speed, until the aircraft is airborne again (then it was a touch-and-go), slower than 7.7 m/s, or turned
  > 8° off its touchdown heading below 25 kt. A rise the reports make themselves is INFO `landing_roll_rise_reported` (a landed aircraft
  reported at 18 kt and 7 s later at 32-35 kt along the runway: weekend 643, pat 1,123, weekday 639 frames).

Video plan (`tools/video/render.mjs plan`): **bank reversals of the hero** by the same rule in data time, limit 0 (job key `gates.bankRev`).

### 16.3 Items: reproduction, cause, change, status

| # | Reproduced (engine of 7d32fa6) | Change | Status |
|---|---|---|---|
| H1 (R0, major) ground speed and position jolts | Weekend, a business jet released from its touchdown hold with its target turning away: shown speed 13.8 → 0.5 kt in 0.3 s, then a pivot in place; a helicopter's hover-to-ground: 15.4 → 0 kt in 0.3 s. Seven windows: 12 fixed-wing and 19 helicopter episodes faster than 3.6 m/s², 20 episodes of position steps | The body's speed is limited from its OWN speed: braking behind a touchdown <= 3.5 m/s², a merge that steers to a point on the target's sampled way ahead instead of dropping onto the trail end, a run past the trail end braked over the relative stopping distance, a target beside the body laid as a path, bodies created while moving given a trail with a direction, corner speed <= 0.9 x turn-rate limit x radius, the drawn point moved at the shown speed in corners; helicopters braked the same way. Labels: a landing roll that has become 'Taxiing on the runway' never goes back, and ends when the aircraft turns off the runway heading below 25 kt | Fixed: 0 fixed-wing, 0 helicopter speed episodes; 6 position-step episodes left (16.6). The jet slows to 10 kt and turns through its back-taxi without a stop |
| H2 (R1, major) S-turns and wing rock at fixes | Pat, a data turn: the target's direction jumped 25° in one frame at a fix whose report agrees with one chord only | One shared tangent only where a fix's two tangents disagree by > 6° (also beside a recorder hole, whose path starts along the report); every other interval keeps its curve. The drawn bank = the Hann-weighted mean of the target's turn rate over ±2.5 s (it was an even ±1 s, and inside a plan the body's own turn, late) | Fixed for the rock: `bank_rock_episodes` 3 / 6 / 2 / 2 / 11 / 0 / 2 → 1 / 1 / 0 / 0 / 2 / 0 / 0. Paths moved by the shared tangent alone: weekend 1.2 % of frames by > 0.05 m, 0.5 % by > 1 m, largest 10.8 m; pat 0.8 %, 0.2 %, 12.5 m; two and three tracks by > 1 m. `air_accel_samples` falls in five windows, `air_climb_samples` and `air_overspeed_samples` within ±2 |
| H3 (R6) reversals after a turn | Case S rolled out of its climbing turn -24 → +20 → +7°; weekend, a forced homebuilt climb-out +18 → -18 → +8° and 99 → 117 kt in 5 s | A hole's air path ends tangent to the first fix's track (the two-arc join that turns past it is replaced: same rung one way, else the widest one-way radius with an even speed rise, else an end <= 40 m beside the fix that the hand-over blend takes out); the gates of 16.2 | Case S -18 → -4 → -1°, no overshoot. `bank_reversal_episodes` 9 / 17 / 2 / 13 / 51 / 4 / 4 → 4 / 8 / 0 / 3 / 24 / 2 / 2: partly fixed (16.6) |
| H4 (R4) speed held or rising after a touchdown | Pat 225, weekend 44, od3p 10 frames rising with another label; roll-outs that held the touchdown speed for ~5 s | The roll-out never holds its touchdown speed (>= 0.5 m/s² from the wheels on), spends spare time later, and brakes at 1.8 m/s² where the hole leaves time (case P: 38 → 17 kt in 4 s became 38 → 15 kt in 7 s); a body on a planned landing roll never speeds up; an aircraft already in its flare is not flown faster to give the roll-out its time | Fixed: 0 in every window |
| H5 (R5) bank right after a lift-off, hand-over | 11 of 102 lift-offs banked > 5° below 50 ft (largest 15.1° at 4 ft) | Climb-outs keep the runway heading to ~50 ft; the drawn bank <= 3° at the wheels, <= 15° at 50 ft; the bank window of H2 runs across the hand-over | Below 50 ft 1 of 102 left (weekday, a light single, 7.7° at 50 ft). (*Correction, K5:* the count depends on where it stops: the same single reached 12.5° at 59 ft, five lift-offs passed 5° below 60 ft - 5.6 to 12.5° - and ten below 100 ft, five of them 10° or more, the largest 17.2°; 16.9.) Hand-overs (53): roll rate median 11.1 → 4.8, 90th percentile 15.0 → 9.3°/s; bank span 90th percentile 28.6 → 17.0°, largest 32.9 → 24.9°. **The vertical speed was not smoothed**: its change still reached the engine's limit (2.5 m/s²) at one hand-over in ten. (*Correction, K3:* this row said that the altitude reports ask for it. They do not: the surge came from the hand-over itself - the plan's surplus climb rate carried on for up to 12 s; 13 of 54 hand-overs swung by >= 1,000 ft/min within 12 s; 16.9) |
| H6 (R3, D1) | The statistics-sheet screenshot of section 8 showed clocks and movements at an instant a committed job fixes | Masked (57,660 bytes, by-eye `d1_clock` review); `check_airport.py`: every screenshot of a committed job is job-clocked and must have every aircraft state masked or none shown (8 planted entries) | `python3 -I -B tools/check_airport.py` passes every hard check |
| H7 (R7) strict gates | Table 16.4 | Beyond the above: a rest target of a long aircraft is reached at its main gear, not its antenna (a business jet turned twice through 360° at its hold); an arriving aircraft is not re-placed for a wheel over the pavement edge; a parked aircraft released only to turn does not creep to its target; dips of a climb-out's altitude reports <= 20 ft are not flown as descents | Failed gates 21 / 22 / 16 / 21 / 30 / 4 / 18 → 19 / 19 / 13 / 19 / 27 / 2 / 13. Every window still fails; the rises are listed in 16.6 |

### 16.4 Results: strict harness, before → after, all seven windows

Cells: 120-s lookahead before → after (60 s: before → after); bold = still above its limit (0). Gates that are 0 before and after in every
window are not listed (92 gates checked, 36 listed). Before = table 15.4's 'after' engine under this round's harness (16.1).

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `air_accel_samples` | 13 → **13** (13 → 13) | 8 → **5** (8 → 5) | 6 → **5** (6 → 5) | 9 → **7** (9 → 7) | 27 → **24** (27 → 24) | 0 → 0 (0 → 0) | 4 → **1** (4 → 1) |
| `air_climb_samples` | 57 → **58** (57 → 58) | 66 → **65** (66 → 65) | 3 → **3** (3 → 3) | 16 → **14** (16 → 17) | 101 → **101** (104 → 104) | 3 → **3** (3 → 3) | 20 → **20** (20 → 20) |
| `air_float_runway_frames` | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_overspeed_samples` | 0 → 0 (0 → 0) | 3 → **2** (3 → 2) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 2 → **4** (2 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_substall_samples` | 2 → **1** (2 → 1) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) |
| `bank_reversal_episodes` (new) | 9 → **4** (9 → 4) | 17 → **8** (17 → 8) | 2 → 0 (2 → 0) | 13 → **3** (13 → 4) | 51 → **24** (52 → 25) | 4 → **2** (4 → 2) | 4 → **2** (4 → 2) |
| `bank_rock_episodes` | 3 → **1** (3 → 1) | 6 → **1** (6 → 1) | 2 → 0 (2 → 0) | 2 → 0 (2 → 0) | 11 → **2** (11 → 2) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) |
| `forced_low_bank_frames` | 0 → 0 (0 → 0) | 13 → 0 (13 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 120 → **146** (120 → 146) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `fw_in_building_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 53 → **50** (53 → 50) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `grass_route_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 47 → **49** (43 → 47) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_decel_frames` | 6 → **8** (6 → 8) | 41 → **27** (36 → 27) | 11 → **5** (11 → 5) | 39 → **10** (39 → 10) | 98 → **15** (98 → 15) | 0 → 0 (0 → 0) | 5 → **3** (5 → 3) |
| `ground_fast_roll_frames` | 19 → **20** (19 → 20) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 24 → **14** (24 → 14) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_overlap_frames` | 0 → 0 (0 → 0) | 0 → 0 (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_pos_step_frames` (new) | 13 → **4** (12 → 4) | 22 → **4** (22 → 4) | 2 → 0 (2 → 0) | 12 → **1** (12 → 1) | 8 → **3** (5 → 3) | 4 → 0 (4 → 0) | 4 → **3** (4 → 3) |
| `handover_rate_frames` | 64 → **54** (64 → 50) | 15 → **19** (17 → 21) | 11 → **10** (11 → 10) | 20 → **19** (20 → 19) | 59 → **58** (59 → 58) | 0 → 0 (0 → 0) | 35 → **34** (35 → 34) |
| `heli_ground_decel_frames` (new) | 22 → 0 (27 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 7 → 0 (7 → 0) | 3 → 0 (3 → 0) | 0 → 0 (0 → 0) | 14 → 0 (14 → 0) |
| `label_flicker` | 7 → **7** (7 → 6) | 18 → **17** (20 → 19) | 3 → **2** (3 → 2) | 9 → **9** (12 → 11) | 26 → **23** (25 → 23) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) |
| `label_overflight_hwd` | 0 → 0 (59 → 59) | 122 → **122** (173 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 154 → **154** (235 → 235) | 0 → 0 (0 → 0) | 0 → 0 (58 → 58) |
| `label_roll_backward` | 2 → **1** (2 → 1) | 0 → 0 (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (2 → 1) | 1 → 0 (2 → 1) | 0 → 0 (0 → 0) | 2 → **1** (2 → 1) |
| `label_takeoff_slow` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (2 → 1) | 5 → **5** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `landing_roll_speed_rise` (changed) | 0 → 0 (0 → 0) | 225 → 0 (222 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 44 → 0 (44 → 0) | 0 → 0 (0 → 0) | 10 → 0 (10 → 0) |
| `liftoff_plateau_frames` | 18 → **18** (18 → 18) | 21 → **21** (21 → 21) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 8 → **8** (8 → 8) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_frames` | 18 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_landing_frames` | 0 → 0 (0 → 0) | 12 → 0 (12 → 0) | 0 → 0 (0 → 0) | 16 → **9** (16 → 9) | 45 → **22** (45 → 22) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `m3_hidden_runway_consistent` | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `misaligned_transitions` | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `off_pavement_moving_frames` | 15 → **16** (15 → 20) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 85 → **53** (86 → 56) | 0 → 0 (0 → 0) | 15 → **15** (15 → 15) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 0) | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pivot_in_place` | 4 → **2** (5 → 2) | 1 → **1** (3 → 3) | 2 → **1** (2 → 1) | 2 → **1** (2 → 1) | 3 → **1** (3 → 2) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) |
| `rest_pose_change_frames` | 0 → 0 (1 → 0) | 0 → **1** (16 → 19) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 10 → **11** (10 → 11) | 8 → **8** (8 → 8) | 5 → **5** (5 → 5) | 28 → **28** (28 → 28) | 25 → **25** (26 → 26) | 0 → 0 (0 → 0) | 10 → **11** (10 → 11) |
| `roll_turn_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 7 → **1** (7 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_yaw_rate_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 6 → 0 (6 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `route_runway_stop_frames` | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) |
| `taxi_speed_mismatch_frames` | 9 → **3** (9 → 3) | 32 → **8** (33 → 8) | 8 → **1** (8 → 1) | 0 → **2** (0 → 2) | 11 → **3** (14 → 3) | 1 → 0 (0 → 0) | 9 → 0 (9 → 0) |
| `tg_no_contact` | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |

Failed gates per window (heli / pat / night / weekday / weekend / od3s / od3p), 120 s: 21 / 22 / 16 / 21 / 30 / 4 / 18 → 19 / 19 / 13 / 19 /
27 / 2 / 13; 60 s: 22 / 25 / 16 / 23 / 30 / 3 / 19 → 20 / 21 / 13 / 20 / 28 / 2 / 14 (the before counts include the new gates). No teleport of
any kind before or after.

10-Hz probe (120 s; before → after): bank-swing frames heli 70 → 23, pat 159 → 26, night 11 → 8, weekday 124 → 34, weekend 422 → 106, od3s 0,
od3p 28 → 9; tracks with a swing 7 / 7 / 2 / 7 / 15 / 0 / 3 → 3 / 2 / 1 / 3 / 9 / 0 / 1.

### 16.5 Cases, checked like a pilot (final engine)

- **Case S (light-jet take-off, 28L).** OD3 trace per second: lines up at 7.3 kt without stopping, rolls at a steady 3.4 kt/s, rotates from 78 kt,
  lifts off 550 m along 28L at 85.0 kt and 8.4° pitch, wings level (<= 0.3°) to 60 ft, 802 ft/min 10 s after the lift-off, gear up from ~300 ft,
  flaps from ~420 ft, 1,740 ft/min in the climb; the turn rolls in over ~4 s, holds 20-23° left and rolls out -22 → -18 → -10 → -4 → -1.3° in
  4 s with no overshoot (before: +20° the other way). The labels never go back. What a pilot would still remark: it gains 25 kt in the first 7 s
  after the lift-off (1.8 m/s²) while climbing at only ~700 ft/min - the reports ask for it; at its hold it turns 3° on the spot once.
- **Case P (single-turboprop landing, 28L).** 596 ft/min down final at 95 → 82 kt, flare from ~28 ft, touchdown 411 m past the threshold at
  80.7 kt, 5.0° nose up and 223 ft/min; braking from the wheels on (4.5 kt in the first second, then easing), 61.9 kt at the first ground report,
  then the reports' ~2 kt/s to 38 kt and **1.8 m/s² to 15 kt** (before: 3.0 m/s² to 17 kt in 4 s), 12.7 kt to the exit, the turn-off at 6.7-8.1 kt,
  a 10-s hold-short, taxi-in at ~8 kt. No reversal, no label going back. The label still reads 'Final 28R' for ~4 s far out on final before
  'Final 28L' (as before).
- **A business jet's landing with a back-taxi (weekend).** Coasts at 0.5 m/s² for ~5 s after the touchdown, brakes at 3.5 m/s², slows to 15 kt, swings to the
  runway edge for its back-taxi turn without stopping (10 kt at the slowest), 'Landing roll' → 'Taxiing on the runway' once. An intermediate
  engine of this round flew the last seconds of such an approach faster than reported and flashed 'Take-off roll' at the touchdown: found on the
  label sequences, not by a gate; fixed (H4) and re-measured in all windows.
- **Weekend, the forced climb-out of a homebuilt single.** One turn at 15-24° of bank, rolled out to ~1° at the join, the speed rising evenly to its
  reported 117 kt.

### 16.6 Residuals (not fixed; measured above)

- **Position steps** (`ground_pos_step_frames` 4 / 4 / 0 / 1 / 3 / 0 / 3, 7 logged episodes): three helicopters at their touchdown from a hover
  (0.16-0.22 m drawn against 0.46-0.52 m shown in one frame, 9-10 kt); two taxi corners (0.08 against 0.26 m at 5 kt, a light single, pat; 0.15
  against 0.36 m at 6.7 kt, a single turboprop, heli); two bodies that step onto a new trail nearly at rest (0.57 m at 1.3 kt, a single turboprop,
  heli; 0.73 m at 2.6 kt, a homebuilt single, weekday).
- **`ground_decel_frames`** 8 / 27 / 5 / 10 / 15 / 0 / 3: all 22 logged episodes are the gate's position term - the drawn position's speed ALONG THE
  HEADING falls 3.6-6.5 m/s² over 0.3 s in a tight taxi corner while the shown speed falls <= 3 m/s² (18 of them at <= 11 kt, the rest 15-19 kt).
- **`bank_reversal_episodes`** 4 / 8 / 0 / 3 / 24 / 2 / 2: by kind (120 s, 43): reconstructed approaches turning onto final 11 (-10 to -23° → +3 to
  +4.5°: the approach path's last turn passes the runway line and comes back); fix-following paths 32, of which 9 are ONE homebuilt single in the
  weekend window whose fixes scatter (it also gives the `air_overspeed_samples` rise and the `fw_in_building_frames`).
- **Hand-over vertical speed** (H5): the vertical speed changes at the engine's 2.5-m/s² limit at one hand-over in ten. (*Correction, K3:* '5 of 53
  hand-overs by 500-770 ft/min' was too low: 13 of 54 swing by 1,000 ft/min or more within 12 s; fixed in 16.9.)
- **Rises against table 15.4** (120 s): `forced_low_bank_frames` weekend 120 → 146 (the eased climb-out of 16.5: 20.5-21.2° at 264-300 ft against the
  rule's 19-20°); `air_overspeed_samples` weekend 2 → 4; `grass_route_frames` weekend 47 → 49; `handover_rate_frames` pat 15 → 19 (one hand-over);
  `taxi_speed_mismatch_frames` weekday 0 → 2; `ground_decel_frames` heli 6 → 8 (position term); `ground_fast_roll_frames` heli 19 → 20;
  `off_pavement_moving_frames` heli 15 → 16; `roll_start_yaw_frames` heli, od3p 10 → 11; `air_climb_samples` heli 57 → 58; `rest_pose_change_frames`
  pat 0 → 1. At 60 s the same, and `off_pavement_moving_frames` heli 15 → 20, `rest_pose_change_frames` pat 16 → 19, `air_climb_samples` weekday
  16 → 17, `grass_route_frames` weekend 43 → 47.
- **The weekend's off-pavement frames** (H7) 85 → 53: the business jet at its hold no longer pivots over the taxiway edge; the 53 left are a main
  wheel over the edge in corners of inferred taxi routes at 4-13 kt (two business jets, three light singles).
- **Plan building stalls the page**: the longest single engine update in the weekend window takes 5.0 s here (5.4 s on the before engine; four
  more take 2.4-3.6 s; this machine, 4 shared CPUs), in the weekday window 12-19 s (measured in iteration 2). It happens when a hole's plan is
  first built, not per frame. Not changed here; 16.9.

### 16.7 For the owner: take-offs no plan fits (decision (e))

Two of the three are left; the one of the weekday window is drawn since round 9, see 20.1.

`takeoffForcedNoFit` (120-s lookahead; the 60-s one is below `REC_LOOK_S` and forces only aircraft that were already rolling): one case each in
three windows, none in pat, night, od3s, od3p. All three are hidden with the 1.5-s fade (M3).

| Window | Class | What blocks the least implausible plan |
|---|---|---|
| heli | light single | the turn onto its first airborne report below ~400 ft: 9° of bank over the forced rule (15° at the wheels, 20° at 300 ft), i.e. ~25-29° at low height |
| weekday | single turboprop | the same turn, tighter: 12° over the rule even with the fastest line-up; every rung fails on the bank, some also on the speed |
| weekend | large business jet | the runway left: it must reach ~122 kt within ~810 m of its line-up point, a mean 2.4-2.5 m/s² against the weight-capped 2.0 m/s² of `rollLimOf` |

Options, not taken here: allow ~30° at low height for the first two (steep for pattern work), or ~2.5 m/s² for the third (0 to 122 kt in ~25 s, hard for a
large-cabin jet [inf]); or keep them hidden.

### 16.8 Inferred constants, checks, not verified

- **Inferred constants added** (all [inf], chosen on the probes, not from a source): `TAN_JUMP_DEG` 6°, `BANK_W` 2.5 s, `BANK_BAND` 8 → 9°,
  `CLIMB_LEVEL_FT` 50 ft and the 3° / 15° caps below it, `A_ROLL0` 0.5 m/s², `ROLL_DEC_G` 1.8 m/s², `MERGE_LD` 2.5 s, `MERGE_S` 15 s, the 3°
  overshoot and the rungs of `easeJoin` (15-26°, <= 40 m), `CO_DIP_FT` 20 ft / 200 ft/min, the 0.5 % faster roll-out of an aircraft already in its
  flare, the arrival radius 8 m, the gates' limits (16.2).
- **Checked**: `node --check` on every changed module; `check_airport.py` in full after these docs; the two video cases re-snapshotted, re-scouted and
  re-planned (all gates pass, no override), 6 / 6 frames identical per case, stills looked at (`docs/phase3_video.md` 20); four app snapshots
  looked at (`docs/phase2_app.md` 15).
- **Not run**: live mode, a real phone, the full videos. Some label sequences of the weekend window were read by eye; the rest only
  through the gates.

### 16.9 Iteration 2 - recheck findings K1-K8 (2026-12-22)

Changed: `js/live/{traffic,motion,classifier,app,ui,stats,aircraft}.js`, `tools/traffic/replay_engine.mjs`, `tools/video/render.mjs`,
`tools/check_airport.py`, `tools/live/build_replay.py` (a comment), comments in `tools/adsb/derive.py`, `refs/cache/metar/`, docs. **Before** = the engine of 16.1
(`traffic.js` 585b757fa719) under this iteration's harness; **after** = `traffic.js` 81daf1d91fe6, `motion.js` a07ab816ffd5, `classifier.js` a4cdd27f9cbc,
`ground.js` 0ef12d61867a under `replay_engine.mjs` 06c11dd0ddf6 (sha1, first 12 digits, as in 16.1). Commands, windows and lookaheads as in 16.1; the
probes again read local 10-Hz recordings of every drawn track, now with the target's height and the reports as received.

| # | Reproduced | Cause and change | Status |
|---|---|---|---|
| K1 (major, D1) | Comments and docs together said more about single aircraft than decision (d) allows | The comments and three other docs say the class; figures that follow from a type's own table are gone. **New hard check** (`check_airport.py`, also in `--d1-windows`): a type that identifies a flagged aircraft in at least one of the nine named windows may not stand for ONE aircraft and what it did (an article or possessive before the type, an event word or a figure with a unit in the same sentence) in any committed doc, caption or comment, with or without the window. 26 such types; 10 planted cases; 0 hits | Fixed |
| K2 (major, D1) | Some weather wording in the docs | Reworded (`phase3_render.md`, `phase3_video.md`, ATTRIBUTION, the `docs/phase3/` captions); the METAR cache is the one NOAA NCEI file of the whole recording | Fixed |
| K3 (major) hand-over surge | Weekend, a homebuilt-type light single after a touch-and-go: 472 → 1,340 → -1,005 ft/min, 99 ft above its reports | (a) The plan ended at the first report's height and vertical speed, which the next reports contradict; it now ends on the fitted height track (K4). (b) The hand-over blends the vertical part on its own, over 3-6 s instead of the lateral part's 5-12 s | Fixed: 454 → 208 → 686 ft/min, never sinking; <= 31 ft off the reports. Hand-overs spanning >= 1,000 ft/min from 2 s before to 10 s after: 13 of 54 → 0 of 53 |
| K4 (major) porpoising, no flare | 59 vertical-speed swings through zero of >= 1,300 ft/min within 6 s; 19 of 113 touchdowns sinking faster than 350 ft/min (11 over 500, the hardest -1,521) | The drawn height followed the reported heights, which step by 25 ft or, on some aircraft, by 100 ft and back, while the reported vertical speed is smooth. **Height track** (`traffic.js vertFit`, `motion.js smoothHeights`): each run of airborne reports is fitted with a smoothing spline that reads both the heights and the vertical speeds; rates no ADS-B unit sends (not a multiple of 64 ft/min) or no such aircraft flies are ignored, rates the heights contradict count less, and a report whose height and rate both lie off the fit on the same side is not treated as an outlier. Every curve - between reports, across a hole, a plan's end - uses the fitted values, and the body follows the target's vertical acceleration. **Flare**: the last metres are flown at no more than 1.1 m/s + height / 2.6 s, so the touchdown comes 1-4 s later where the reports ask for the ground at once. A low pass rounds out before it climbs. **After a lift-off** that follows the reports the body climbs at no more than 1.25 x the type's climb rate, or 190 ft/min above the reports' own: the first airborne report is often 70-90 ft up 1.5 s after a ground one, and light singles climbed after it at up to 2,310 ft/min | Fixed: 0 swings, 0 of 113 touchdowns over 350 ft/min (hardest -249); light singles climbing > 1,300 ft/min in the first 30 s: 14 → 4 of 100 lift-offs. Drawn against reported height, 95th percentile: weekend 40 → 33 ft, pat 30 → 25, heli 53 → 46, weekday 29 → 21, night 22 → 20, od3s 23 → 18, od3p 60 → 47 |
| K5 bank after a lift-off | Above 5° below 60 ft: 5 of 102; above 10° below 100 ft: 5, largest 17.2° | Plans keep the runway heading to 100 ft where a path fits (else 50 ft, as before); the drawn bank is capped at 3° at the wheels, 5° at 60 ft, 15° at 110 ft | Below 60 ft: 0 over 5°. 60-100 ft: over 5°: 10 → 10 of 102, over 10°: 5 → 6, the largest 17.2 → 12.4° - the turn now builds up between 60 and 110 ft |
| K6 list before drawn | 'Arriving' entries with a frozen height up to 4 min before the aircraft appears | `traffic.js listed()`: drawn now or within 2 s, in a hangar, or silent and parked; used by the list, the search and the phase counts | Fixed (`docs/phase2_app.md` 16) |
| K7 card text | 'Drawn with the detailed model ... placeholder shown' | 'Placeholder shown, detailed model still loading' | Fixed |
| K8 residuals | One homebuilt single's scattered positions; page stalls | **Scattered positions** (`scatterFit`): a run whose positions lie more than 5 m (median) off the path of its own reported velocities - most aircraft: 2-3 m - is fitted the same way; all other runs keep their fixes exactly. **Plan building**: options that must fail are recognised before their path is built, and none is tried twice (the same plans, compared on the 10-Hz tracks of three windows); the app builds the next take-off plans ahead, 6 ms per frame (`Traffic.prebuild`; not in snapshots or videos), from the end of the recorder's burst on, i.e. ~50 s before the display needs them | Bank swings of >= 6° both ways within 5 s: 12 → 1 in the weekend window, 17 → 2 in all. Longest engine update: built when needed 5.0 s (weekend) and 12-19 s (weekday) → 1.4 and 3.5 s; built ahead <= 0.2 s in six windows, 0.9 s in heli (one landing plan); the slices themselves <= ~45 ms |

**Also found and fixed on the way:** a frame split into sub-steps when a silent aircraft was heard again built a take-off plan from its old place on the
runway and pulled the climbing aircraft down onto it at -1,800 ft/min (weekend, a light single; it depended on the frame times, so it could happen in the
app at any moment); a homebuilt single on final at 49 kt, slower than its type's table allows, was put on the runway and drawn 90 ft too low (weekday; its
touch-and-go is now planned as one); a climb that the reports turn into a descent was drawn climbing on, 130 ft above them, by this iteration's first
fit (its unit sends 100-ft heights, which only its pressure altitude shows).

**New gates** (`r6i2Frame`, limit 0, fixed-wing, within 4.5 km): `vs_reversal_episodes` (>= 1,300 ft/min through zero within 6 s, >= 300 either way),
`touchdown_sink_episodes` (> 360 ft/min in the last 0.4 s), `handover_vs_episodes` (>= 1,000 ft/min from 2 s before to 12 s after a hand-over),
`liftoff_bank_episodes` (> 5.5° below 60 ft). The video plan has the first two for the hero (`gates.vertical`).

**Strict harness**, cells and before / after as above (120 s; 60 s in brackets; bold = above the limit 0; gates that are 0 everywhere are not listed: 96 gates
checked, 38 listed). The before columns equal 16.4's 'after' cell for cell on the gates that existed then.

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `air_accel_samples` | 13 → **14** (13 → 14) | 5 → **4** (5 → 4) | 5 → **6** (5 → 6) | 7 → **7** (7 → 7) | 24 → **25** (24 → 25) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `air_climb_samples` | 58 → 0 (58 → 0) | 65 → 0 (65 → 0) | 3 → **1** (3 → 1) | 14 → 0 (17 → 0) | 101 → 0 (104 → 3) | 3 → 0 (3 → 0) | 20 → 0 (20 → 0) |
| `air_float_runway_frames` | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_overspeed_samples` | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 1 → 0 (1 → 0) | 1 → **1** (1 → 1) | 4 → **4** (4 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_substall_samples` | 1 → **1** (1 → 1) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 2 → **4** (2 → 4) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `bank_reversal_episodes` | 4 → **3** (4 → 3) | 8 → **9** (8 → 9) | 0 → 0 (0 → 0) | 3 → **4** (4 → 4) | 24 → **16** (25 → 16) | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) |
| `bank_rock_episodes` | 1 → **1** (1 → 1) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `forced_low_bank_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 146 → **27** (146 → 29) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `fw_in_building_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 50 → **50** (50 → 50) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `grass_route_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 49 → **49** (47 → 47) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_decel_frames` | 8 → **8** (8 → 8) | 27 → **27** (27 → 27) | 5 → **5** (5 → 5) | 10 → **10** (10 → 10) | 15 → **15** (15 → 15) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| `ground_fast_roll_frames` | 20 → **20** (20 → 20) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 14 → **2** (14 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_overlap_frames` | 0 → 0 (0 → 0) | 0 → 0 (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_pos_step_frames` | 4 → **4** (4 → 4) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| `ground_slow_fast_roll` | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `handover_rate_frames` | 54 → **14** (50 → 10) | 19 → **5** (21 → 7) | 10 → 0 (10 → 0) | 19 → **16** (19 → 16) | 58 → **22** (58 → 40) | 0 → 0 (0 → 0) | 34 → **6** (34 → 6) |
| `handover_vs_episodes` | 3 → 0 (3 → 0) | 2 → 0 (2 → 0) | 2 → 0 (2 → 0) | 1 → 0 (1 → 0) | 5 → 0 (5 → 0) | 1 → **1** (1 → 1) | 2 → 0 (2 → 0) |
| `label_flicker` | 7 → **6** (6 → 5) | 17 → **9** (19 → 11) | 2 → **2** (2 → 2) | 9 → **5** (11 → 6) | 23 → **22** (23 → 23) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) |
| `label_overflight_hwd` | 0 → 0 (59 → 60) | 122 → **122** (173 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 154 → **154** (235 → 235) | 0 → 0 (0 → 0) | 0 → 0 (58 → 59) |
| `label_roll_backward` | 1 → 0 (1 → 0) | 0 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (1 → 1) | 0 → 0 (1 → 1) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `label_takeoff_slow` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (1 → 1) | 5 → **5** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_bank_episodes` | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 3 → 0 (4 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_plateau_frames` | 18 → 0 (18 → 0) | 21 → **8** (21 → 8) | 0 → 0 (0 → 0) | 9 → **4** (9 → 4) | 8 → 0 (8 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_air_off_runway_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_landing_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 22 → **22** (22 → 22) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `m3_hidden_runway_consistent` | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `off_pavement_moving_frames` | 16 → **16** (20 → 20) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 53 → **53** (56 → 56) | 0 → 0 (0 → 0) | 15 → **15** (15 → 15) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (0 → 0) | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pivot_in_place` | 2 → **2** (2 → 2) | 1 → **1** (3 → 3) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) |
| `rest_pose_change_frames` | 0 → 0 (0 → 0) | 1 → **1** (19 → 19) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 11 → **11** (11 → 11) | 8 → **8** (8 → 8) | 5 → **5** (5 → 5) | 28 → **28** (28 → 28) | 25 → **25** (26 → 26) | 0 → 0 (0 → 0) | 11 → **11** (11 → 11) |
| `roll_turn_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **2** (1 → 2) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_yaw_rate_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `route_runway_stop_frames` | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) |
| `taxi_speed_mismatch_frames` | 3 → **3** (3 → 3) | 8 → **8** (8 → 8) | 1 → **1** (1 → 1) | 2 → **2** (2 → 2) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `tg_no_contact` | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **5** (5 → 4) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `touchdown_sink_episodes` | 2 → 0 (2 → 0) | 5 → 0 (5 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 8 → 0 (8 → 0) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) |
| `vs_reversal_episodes` | 9 → 0 (9 → 0) | 20 → 0 (20 → 0) | 1 → 0 (1 → 0) | 5 → 0 (6 → 0) | 28 → 0 (28 → 0) | 0 → 0 (0 → 0) | 4 → 0 (4 → 0) |

Failed gates per window (heli / pat / night / weekday / weekend / od3s / od3p; the before counts include the new gates): 120 s 22 / 23 / 15 / 22 / 31 / 3 / 16 → 16 / 17 / 11 / 17 / 24 / 2 / 12;
60 s 23 / 25 / 15 / 23 / 32 / 3 / 17 → 17 / 18 / 11 / 19 / 26 / 2 / 13. **Every window still fails.**

**Case S and P on this engine** (OD3 traces, `docs/phase3_video.md` 21): S lifts off at the same place and speed (550 m, 85 kt, 8.4°) and climbs evenly, 191 →
969 ft/min over the first 10 s, then 1,740; P touches down 411 m past the threshold at 80.7 kt, 5.0° nose up, sinking at 193 ft/min (223).

**Left open (measured above):**

- **Rises** (120 s): `air_substall_samples` weekday 2 → 4 (a light taildragger's longer flare, 42-44 kt at 3-7 ft); `low_air_off_runway_frames` weekend 0 → 1;
  `ground_slow_fast_roll` pat 0 → 1; `roll_turn_samples` weekday 1 → 2; `bank_reversal_episodes` pat 8 → 9 and weekday 3 → 4; `air_accel_samples` heli, night and
  weekend +1 each. At 60 s the same except the weekday's bank reversals (4 → 4), and `label_overflight_hwd` heli and od3p +1. All others are equal or lower.
- **`handover_vs_episodes`** od3s 1: the light jet's climb rate rises one way, 720 → 1,730 ft/min; its reports rise from 640 to 1,410 ft/min and the
  height across the following hole asks for 1,740. Not a surge; the gate counts any span.
- **Drawn against reported height**: single reports stay up to 160 ft off the drawn path where the unit's height jumps by 100 ft and back. For up to
  ~20 s after a data-following lift-off the body is up to 86 ft below the reports (it was up to 146 ft for a few seconds, and climbed faster than the type can).
- **`bank_reversal_episodes`** 3 / 9 / 0 / 4 / 16 / 2 / 2: 10 of the 36 are the last turn of a reconstructed approach (16.6), 1 a touch-and-go plan, the rest fix-following paths; three of
  the weekend's are the homebuilt single with the scattered positions.
- **Plan building**: only take-off plans are built ahead; one landing plan still takes ~1 s in the heli window. A plan built ahead that no longer fits its
  inputs when the display arrives is built again at once.
- Not touched: `label_overflight_hwd`, `fw_in_building_frames`, `off_pavement_moving_frames`, `roll_start_yaw_frames`, `ground_decel_frames`, the three take-offs of 16.7.

**Inferred constants added** (all [inf], chosen on the probes): heights 12 / 35 ft and vertical speeds 0.6 m/s as standard errors, stiffness 0.1 m²/s³ (`VF_*`); positions
5 m, 1.2 m/s, 20 m²/s³ (`HF_*`); the flare 1.1 m/s, 2.6 s, 3.5 m/s², 7.5° (`FLARE_*`); 1.25 x and 0.95 m/s (`LO_VS_*`); 100 / 50 ft (`CLIMB_LEVELS_FT`) and the
bank caps of K5; the vertical hand-over 3-6 s; 15 s / 6 s (`PRE_*`); the new gates' limits.

**Checked**: `node --check` on every changed module; `check_airport.py` in full; the harness table above; the plans built ahead against those built when needed on the
10-Hz tracks of all seven windows (0 of 1,982,138 drawn aircraft-frames differ by more than 0.05 m); both video cases (`docs/phase3_video.md` 21); the app (`docs/phase2_app.md` 16). **Not run**: live mode, a
real phone, the full videos.

## 17. Fix round 7 - ground motion, the video's yaw gate, D1 (recheck findings N1-N6, 2026-12-22)

The recheck of 16.9 found that aircraft do not steer like aircraft on the ground: the nose swung at runway crossings, a landing left the runway by a curve painted for
the other direction, and aircraft turned round on the spot on the ramp. Changed: `js/live/{traffic,motion,ui}.js`, the taxi graph (`tools/live/build_taxigraph.py`,
`data/hwd_taxigraph.*`, its test), `tools/traffic/{replay_engine,od3_trace}.mjs`, `tools/video/render.mjs`, `tools/check_airport.py` and docs.
Cases are named by window, class and, where needed, an anonymous label. A recheck of this engine (Q1-Q10) led to iteration 2, **section 17.6**.

### 17.1 Method

**Before** = the engine and the taxi graph of 16.9 (`traffic.js` 81daf1d91fe6, `motion.js` a07ab816ffd5) under this round's harness. **After** = `traffic.js` e1497b794ccc,
`motion.js` 17532357e81e, `hwd_taxigraph.js` 8b9f8475cefa under `replay_engine.mjs` f42a8de0baa9 (sha1, first 12 digits). Commands, windows, lookaheads and frozen copies as in 16.1. Local probes
(not committed) read the drawn tracks of all seven windows at 10 Hz, and one window at 30 Hz: heading swings of >= 10° one way and back within 8 s; heading changes that sum
to >= 200° within 40 s inside 15 m. Every remaining spin and the worst swings were looked at on plots over the NAIP image.

### 17.2 Findings

| # | Reproduced | Cause and change | After |
|---|---|---|---|
| N1 (major) nose swings at a crossing; the video of case P | The new plan gate finds 5 reversals in the old trace of video P | (a) The graph had only the lead-off curves at a runway, so a crossing ran out along one and back along the next: **straight crossing links** (`docs/phase2_relay.md` 6, derived, inferred). (b) The body started from its rest pose beside the route's first point and turned to it: it now joins the line gradually (`startOnLine`), and a route beside a recorder hole starts at the rest pose (`endPt`). (c) The last metres before a stop followed fixes that move less than their own error: one gentle path (`creepOf`). (d) Small jogs of painted lines: one shallow S (`motion.js straightenJogs`) | 0 reversals in video P; swings on all windows below |
| N2 (major) loop on the runway | Three landings (weekend, pat, weekday; light singles) stopped on 28R, looped right round to a lead-off curve painted for the other direction and swung out of it | The exit was the nearest graph node with any link off the runway. `exitsFor`: only links that leave within 50° of the landing direction, or a square taxiway (up to 100°); the exit point moves along the runway to one of them. Used by every reconstructed landing, roll-out and continuation | All three leave by one turn, the speed held at 8-11 kt |
| N3 (major) turning round on the spot | 27 spins (>= 200° within 40 s, 15 m) of fixed-wing aircraft in the seven windows; the worst a weekday light single through 621° and a weekend business jet through 473° | Not one cause but six: sharp corners, spurs and doubled-back vertices of routes, now **turn-straight-turn arcs a nose wheel can drive** (`motion.js drivePath`, radius 1.2 x wheelbase, 4-18 m, wheels on pavement, wings clear of buildings and standing aircraft); a start or an end that swings both ways, now one turn where the drawn pavement allows it (`shortcutS`); a fix up to a second old lying behind the aircraft (`backStep`); a true heading that points 45° off the motion for minutes (ignored while it does); scattered rest positions within their reported accuracy (`restOf`); headings taken from the chord across a hole (`runDir`). The label reads the speed of the body's reference point, so a turn about one wheel is 'Taxiing' (*correction, 17.6: not all of them*) | 27 → 5 (17.4) |
| N4 (minor) a dive far out | One ground report at flying speed between airborne ones was planned as a landing 9 km from the field: -2,360 ft/min | A ground report the aircraft cannot have reached from its last airborne one, or one between airborne reports away from the field, is a faulty flag (`report()`, `loneGround`) | The plan is gone. The 100-ft steps of its reports still give +520 → -995 → +1,699 ft/min (*corrected in 17.6*, where it is fixed; 2 episodes of the new far gate) |
| N5 (D1 check) | 'at N s' beside a window's name was not seen; a copy without its git repository passed on nothing | `check_airport.py`: D1T_AT and planted cases with synthetic numbers; every D1 scan reads its file list through `_git_files`, and no tracked file is a hard failure (planted case) | The tree passes; a copy without `.git` fails |
| N6 (minor) | (a) a weekend light single drawn 2 ft up on ground reports, 'Climbing out'; (b) a weekday light single yaws and brakes for 1 s on its roll; (c) the card's height line runs off its edge | (a) A touch that short is planned as a touch-and-go with >= 3 s on the wheels. (b) A runway roll takes the runway's direction where a single fix-to-fix chord is a few degrees off. (c) The line may wrap; only the number and its unit stay together (`ui.js`) | (a) touches down, rolls, 'Touch-and-go'; (b) gone; (c) `docs/phase2_app.md` 17 |

**Also changed on the way.** At the waiting start of a taxi route the body no longer pivots by less than 20° (`SOFT_HD`): a parked light jet yawed 11° on the spot more than a minute before
it left. A parked aircraft whose way out lies more than 45° off its nose keeps one slow pivot (as if turned by hand or tug). A chord across an apron goes round a standing aircraft. A landing already in its flare is not carried on for more than ~4 s to make its roll-out slower (`planLanding`).
Between calm ground labels the hold now applies below 2.3 m/s (was 1.5).

### 17.3 New gates

Harness (`r7Frame`, limit 0, fixed-wing, on the ground, within 2.5 km): `ground_wag_episodes` (>= 10° one way and >= 10° back, each within 4 s of the turning point),
`pirouette_episodes` (heading changes that sum to >= 200° within 40 s inside 15 m). `vs_reversal_far_episodes`: 16.9's vertical reversal beyond 4.5 km, as far as aircraft are drawn and
listed. The post-landing flap gate knows the engine's 5-minute rule. Now 99 gates. Video plan: `yawReversals`, the hero's heading on the ground turning >= 8° one way and back within
1 s of VIDEO time, limit 0 (`gates.yawRev = { max, why }` in the job overrides it).

### 17.4 Results

**Probes** (10 Hz, before → after): swings 231 → 119 (heli / pat / night / weekday / weekend / od3s / od3p: 56 / 42 / 12 / 40 / 59 / 4 / 18 → 30 / 22 / 4 / 18 / 34 / 5 / 6); spins 27 → 5 (7 / 1 / 1 / 6 / 8 / 1 / 3 → 1 / 0 / 0 / 1 / 3 / 0 / 0). The five left, looked at on
plots over the NAIP image: two U-turns of normal radius (in the run-up area, into a tie-down), one tight S into a parking row, and two of the homebuilt single whose reported
positions scatter between hangars.
**Frame rate**: on the first half of the weekend window the drawn heading differed by more than 10° between 10 and 30 Hz in 6,183 of 111,164 fixed-wing ground samples (up to 178°), now in 476 of
111,287 (up to 43°); swings at 30 Hz 38 → 23, spins 6 → 2. The business jet that turned 473° at 10 Hz and 205° at 30 Hz now drives into its place in one turn at either.

**Strict harness**, cells and before / after as in 16.9 (120 s; 60 s in brackets; gates that are 0 everywhere are not listed: 99 gates checked, 39 listed).

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `air_accel_samples` | 14 → **14** (14 → 14) | 4 → **2** (4 → 2) | 6 → **6** (6 → 6) | 7 → **7** (7 → 7) | 25 → **17** (25 → 17) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `air_climb_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_float_runway_frames` | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_overspeed_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 4 → **4** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_substall_samples` | 1 → **1** (1 → 1) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 4 → **6** (4 → 6) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `bank_reversal_episodes` | 3 → **3** (3 → 3) | 9 → **9** (9 → 9) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 16 → **16** (16 → 16) | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) |
| `bank_rock_episodes` | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `forced_low_bank_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 27 → **27** (29 → 29) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `fw_in_building_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 50 → **56** (50 → 56) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `grass_route_frames` | 0 → 0 (0 → 0) | 0 → **1** (0 → 0) | 1 → 0 (1 → 0) | 0 → **3** (0 → 4) | 49 → **48** (47 → 46) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_decel_frames` | 8 → **2** (8 → 2) | 27 → **19** (27 → 19) | 5 → **5** (5 → 5) | 10 → **9** (10 → 9) | 15 → **12** (15 → 12) | 0 → 0 (0 → 0) | 3 → 0 (3 → 0) |
| `ground_fast_roll_frames` | 20 → **20** (20 → 20) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_overlap_frames` | 0 → 0 (0 → 0) | 0 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_pos_step_frames` | 4 → **2** (4 → 2) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| `ground_slow_fast_roll` | 0 → 0 (0 → 0) | 1 → **15** (1 → 15) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_wag_episodes` | 55 → **27** (53 → 29) | 43 → **23** (49 → 25) | 13 → **4** (13 → 4) | 46 → **19** (45 → 21) | 58 → **28** (51 → 31) | 4 → **5** (3 → 4) | 19 → **7** (19 → 9) |
| `handover_rate_frames` | 14 → **8** (10 → 6) | 5 → **5** (7 → 7) | 0 → 0 (0 → 0) | 16 → **17** (16 → 17) | 22 → **22** (40 → 40) | 0 → **1** (0 → 1) | 6 → **6** (6 → 6) |
| `handover_vs_episodes` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) |
| `label_flicker` | 6 → **4** (5 → 4) | 9 → **5** (11 → 7) | 2 → **1** (2 → 1) | 5 → **5** (6 → 5) | 22 → **18** (23 → 21) | 0 → 0 (0 → 0) | 4 → **5** (4 → 5) |
| `label_overflight_hwd` | 0 → 0 (60 → 60) | 122 → **122** (173 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 154 → **154** (235 → 235) | 0 → 0 (0 → 0) | 0 → 0 (59 → 59) |
| `label_roll_backward` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (1 → 1) | 0 → 0 (1 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `label_takeoff_slow` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (1 → 1) | 5 → **3** (2 → 5) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_plateau_frames` | 0 → 0 (0 → 0) | 8 → **8** (8 → 8) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_air_off_runway_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_landing_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 22 → **22** (22 → 22) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `m3_hidden_runway_consistent` | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `off_pavement_moving_frames` | 16 → **16** (20 → 20) | 0 → **1** (0 → 0) | 1 → 0 (1 → 0) | 0 → **3** (0 → 4) | 53 → **52** (56 → 50) | 0 → **2** (0 → 2) | 15 → **16** (15 → 16) |
| `pirouette_episodes` | 8 → **1** (8 → 1) | 1 → 0 (1 → 0) | 1 → 0 (1 → 0) | 5 → **1** (4 → 1) | 9 → **2** (9 → 2) | 1 → 0 (1 → 1) | 3 → 0 (3 → 0) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pivot_in_place` | 2 → **1** (2 → 1) | 1 → **1** (3 → 2) | 1 → 0 (1 → 0) | 1 → 0 (1 → 0) | 1 → 0 (2 → 0) | 0 → 0 (0 → 0) | 2 → **1** (2 → 1) |
| `recon_substall_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `rest_pose_change_frames` | 0 → 0 (0 → 0) | 1 → 0 (19 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 11 → 0 (11 → 0) | 8 → 0 (8 → 0) | 5 → **5** (5 → 5) | 28 → **29** (28 → 29) | 25 → **21** (26 → 21) | 0 → 0 (0 → 0) | 11 → 0 (11 → 0) |
| `roll_turn_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_yaw_rate_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `route_runway_stop_frames` | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) |
| `taxi_speed_mismatch_frames` | 3 → 0 (3 → 0) | 8 → **8** (8 → 8) | 1 → 0 (1 → 0) | 2 → 0 (2 → 0) | 3 → 0 (3 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `tg_no_contact` | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **4** (4 → 3) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `vs_reversal_far_episodes` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **2** (1 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |

Failed gates per window (heli / pat / night / weekday / weekend / od3s / od3p; the before counts include the new gates): 120 s 18 / 19 / 13 / 19 / 27 / 4 / 14 → 16 / 18 / 9 / 19 / 24 / 5 / 11;
60 s 19 / 20 / 13 / 21 / 29 / 4 / 15 → 17 / 16 / 9 / 21 / 25 / 6 / 12. **Every window still fails.** The before columns equal 16.9's 'after' on the gates that existed then.

**Rises** (every one, 120 s unless noted):

- `grass_route_frames` pat 0 → 1, weekday 0 → 3 (60 s: 4) and `off_pavement_moving_frames` pat 0 → 1, weekday 0 → 3 (60 s: 4), od3s 0 → 2: routes into and out of the run-up areas cross a gap of
  8-14 m between the mapped apron and the taxiway strip. The NAIP image shows asphalt there, the pavement mask of the engine has it, the map the harness reads (and the scene draws) has not.
  od3p 15 → 16: a fix-following twin at the same place as before.
- `fw_in_building_frames` weekend 50 → 56: the homebuilt single whose reported positions lie against a hangar wall.
- `ground_slow_fast_roll` pat 1 → 15: one light single's roll-out stays above 0.75 VR 1.4 s longer than allowed, because its turn-off is now driven as a turn.
- `ground_wag_episodes` od3s 4 → 5 (60 s: 3 → 4): a light tail-dragger between scattered fixes, before its take-off.
- `air_substall_samples` weekday 4 → 6, `recon_substall_samples` weekday 0 → 1, `handover_rate_frames` weekday 16 → 17 and od3s 0 → 1: climb-outs whose plan starts from a slightly different place; the
  slowest is a light tail-dragger at 50 kt for 1-2 s at 220-230 ft, against 54.
- `label_flicker` od3p 4 → 5, `label_takeoff_slow` weekend at 60 s 2 → 5 (120 s: 5 → 3), `rest_pose_change_frames` night 0 → 1 (0.03 m), `roll_start_yaw_frames` weekday 28 → 29: one to three 0.1-s frames each.
- `vs_reversal_far_episodes` weekend 1 → 2: N4 above. The dive is gone, the reports' own steps count twice.

**Taxi graph**: the builder before this round reproduces the committed graph byte for byte; the new one, run twice, gives one result. `test_taxigraph.py` 10 / 10 (new: every crossing joins its two sides, stays on
pavement and turns within the limit).

**Cases S and P on this engine** (OD3 traces): S is unchanged, value for value, in all twenty columns of the trace, at 1 Hz. P touches down at the same place and speed (411 m, 80.7 kt, 5.0°), leaves 28L by one turn, stops
at the bar, crosses 28R within 2° of its heading and on the taxiway's centreline, and rolls to its stop without a swing. The acceptance checks of both are those of 16.9.

**Plan building**: path cleaning cost up to 0.4 s in one frame where an aircraft leaves a runway across a recorder hole (every exit was tried); the shortest are now tried first, and the search for
jogs skips samples that cannot be one. Frames with more than 0.1 s of engine time over an hour at 30 fps, before → after: heli 4 → 3, weekday 2 → 2, weekend 5 → 4. The longest is still 16.9's landing plan in the
heli window (~1.1 s). The faster code draws the same picture: 0 of 42 million recorded values differ.

### 17.5 Left open

(Section 17.6: the first is reduced, the second is now a slow turn right before the move that reads 'Being repositioned', the third is closed.)

- **Swings that remain** (113 episodes at 120 s, 58 on reconstructed paths, 55 following fixes): real run-up turns, corners taken between two fixes 1-2 m off, aircraft between hangars, and
  the pivots to a reported true heading at a hold.
- **A parked aircraft whose way out lies more than 45° off its nose pivots on the spot**, 'Parked', when its route becomes known - for case S's jet by 76°, more than a minute before it leaves and
  before the video's first frame. A drivable way out exists (right, then left, or across the ramp), but it would have changed video S on camera, or crossed ground the scene draws unpaved.
- **The map's gaps** between apron and taxiway (above): the scene draws unpaved ground where the image shows asphalt.
- The mode change into the last creep of case P adds 1 kt for half a second (3.3 → 4.4 kt) before the stop.
- Not touched: the gates 16.9 lists as open and the three take-offs of 16.7.

**Checked**: `node --check` on every changed module; `check_airport.py` in full; `test_taxigraph.py`; the harness table above; plots of every remaining spin; both video cases (`docs/phase3_video.md` 22); the app
(`docs/phase2_app.md` 17). **Not run**: live mode, a real phone, the full videos.

### 17.6 Iteration 2 - recheck findings Q1-Q10 (2026-12-22)

The recheck of 17.1-17.5 found aircraft that still turn round where they stand, zigzags along scattered or snapped reports, two D1 leaks and, in the video of case P, a turn and a corner
driven in steps and unpaved-looking patches on the apron. Changed: `js/live/{traffic,motion,airport}.js`, new `js/live/{paving,pave_gaps}.js` (`tools/traffic/build_pave_gaps.py`,
`js/live/SOURCES.json`), `live.css`, `tools/traffic/{replay_engine,shoot}.mjs`, `tools/video/lib.mjs`, `tools/check_airport.py` and docs. The taxi graph is unchanged.

**Method.** Three frozen engines under ONE harness (`replay_engine.mjs` c5853c21d7a3, 102 gates): 16.9 (`traffic.js` 81daf1d91fe6, `motion.js` a07ab816ffd5), 17.1 (e1497b794ccc, 17532357e81e)
and this one (`traffic.js` 6ca98fe25804, `motion.js` a96007bd5bf6, `hwd_taxigraph.js` 8b9f8475cefa). Local probes read the drawn tracks of all seven windows at 10 Hz and two of them at 30 Hz. 'On the spot' = a heading that changes
by >= 60° in one go within 5 m; a swing and a spin as in 17.1.

| # | Reproduced | Cause and change | After |
|---|---|---|---|
| Q1 (major) turns on the spot | 83 in the seven windows, up to 170° in 7-9 s, many read 'Parked' or 'Stopped' | (a) A target a few metres beside or behind a standing aircraft - scatter, an antenna's offset, a slow curve between two reports - turned it round: such a target now counts as reached (<= 8 m, not ahead of the nose). (b) The way out was turned to at once and at 20°/s: the aircraft keeps its arrival heading until just before it moves off, then turns at 5°/s, as if by hand or tug, 'Being repositioned' at a parking place, else 'Taxiing' (`TUG_W`, `nextMove`, the start pivot of a route and of a take-off plan). (c) An arrival now stops facing its way on where that can be driven (`leaveDir`), a hop of <= 45 m is one turn-straight-turn (`directHop`), and a parked heading that was only assumed is corrected by a fade when the true one is first heard. (d) 'Parked', 'Stopped' and 'Holding short' end when the body has turned 10° | 24, all read 'Taxiing' or 'Being repositioned': 8 slow turns before a move (5-6°/s, one 11°/s) and 16 tight turns while taxiing at 2-8 kt |
| Q2 (major) swings | The homebuilt single of 17.4, light singles by 40-60° both ways, a low-wing single, a single turboprop | Each report was moved onto the nearest taxi line by itself, so neighbouring reports went to different lines: the offsets of a run are now fitted together (`groundFit`); runs that scatter by more than they move, and slow runs that zigzag, get one smoothing spline. Two reports at 0 kt less than 5 m apart are one place (`HOP_MIN_M`); a hop across a hole that would need more than 120° of turning is not made below 6 m (`shortHop`) | Swings 231 → 119 → **95** (16.9 → 17.1 → now), spins 27 → 5 → **2**; moves of 1-5 m between two stops 16 → 6 |
| Q3, Q4 (major, D1) | Offsets in two docs and a scene minute in a command; sentences that broke the pointer rule of D1 | The texts say what was fixed without the number or the place. `check_airport.py`: a scene minute given as an option counts as an offset, the numbers of an exclusion list are searched in every text, and a new hard check applies the pointer rule | The tree passes; planted cases for each |
| Q5 (minor) | Offsets in other wordings passed | D1T_NUM / D1T_BARE: any number of >= 100 s or >= 3 min beside a window's name and an event, but for listed durations and limits; 20 more planted cases | As above |
| Q6 (minor) | The far-out homebuilt single flew +520 → -995 → +1,699 ft/min, its pitch from -3 to +9° (**correction**: 17.2 N4 gave +520 → -780 → +310) | Its geometric altitude jumps with its 100-ft pressure altitude: such a unit is now read as 100 ft (`vertFit`, `VF_JUMP`); one that runs smoothly in 25-ft steps keeps its unit | It climbs all the way, 310 to 630 ft/min, pitch 2.5 to 4.1° |
| Q7 (minor, video P) | Turn-off and corner in steps: 0.5 → 3.6 → 1.3 → 4.2° per frame, the speed 8.1 → 6.7 kt | An arrival's path is smoothed along its length (`smoothPath`), its first metres join the graph's line in one curve (`evenStart`), one speed holds within 14 m of a corner. Only in the 10 minutes after a landing: case S must not change on camera | The turn rises and falls once, <= 3.5° a frame, at 7.8 kt; the corner <= 2.7° at 9.7 kt (`docs/phase3_video.md` 23) |
| Q8 (minor, video P) | Grey-brown patches around taxiway E's apron | Gaps of the map between two paved areas where NAIP 2024 shows asphalt: 125 polygons, 29,587 m² [inf: a closing of 20 m, two false ones excluded by eye], painted as pavement. The harness's pavement gates count what the scene of the engine under test draws | Gone in the renders; the builder reproduces the file byte for byte |
| Q9 (minor) | Helicopters at up to 67 kt and 555 ft read 'Hover-taxi' for 38 to 64 s in three windows | On the ground, hovering or hover-taxiing above 50 ft or 25 kt is 'Helicopter in flight' | 0 s |
| Q10 (minor) | 'Registration' touched its value on the card | The label column is as wide as its longest label (`live.css`) | `docs/phase2_app.md` 18 |

**Correction of 17.2 N3**: 'a turn about one wheel is Taxiing' held only while the wheel's circle moved the reference point fast enough; 12 to 19 turns in each long window still read 'Parked', 'Stopped' or
'Holding short' (`standing_turn_episodes`).

**New gates** (`r7i2Frame`, limit 0; fixed-wing, on the ground, within 2.5 km): `spot_turn_episodes` (>= 60° in one go within 5 m at a mean above 5.5°/s; slower ones are listed as INFO), `standing_turn_episodes`
(>= 15° under a label that says the aircraft stands), and `heli_hover_label_frames` (Q9). Two old gates read a slow turn differently: a body that turns by more than 1°/s is not 'standing still'
(`label_taxi_still`, `label_taxi_stopped`), and the slow turn before a move is not a change of rest pose. All three engines are counted that way.

**Strict harness**, before = 16.9, after = this engine (120 s; 60 s in brackets; gates that are 0 everywhere are not listed):

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `air_accel_samples` | 14 → **14** (14 → 14) | 4 → **2** (4 → 2) | 6 → **6** (6 → 6) | 7 → **7** (7 → 7) | 25 → **17** (25 → 17) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `air_climb_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_float_runway_frames` | 0 → 0 (0 → 0) | 4 → **7** (4 → 7) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_overspeed_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 4 → **4** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_substall_samples` | 1 → **1** (1 → 1) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 4 → **6** (4 → 6) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `bank_reversal_episodes` | 3 → **3** (3 → 3) | 9 → **9** (9 → 9) | 0 → **1** (0 → 1) | 4 → **4** (4 → 4) | 16 → **16** (16 → 16) | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) |
| `bank_rock_episodes` | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `forced_low_bank_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 27 → **27** (29 → 29) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `fw_in_building_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 50 → **9** (50 → 9) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `grass_route_frames` | 0 → 0 (0 → 0) | 0 → **3** (0 → 4) | 1 → 0 (1 → 0) | 0 → **3** (0 → 3) | 49 → **39** (47 → 40) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_decel_frames` | 8 → **3** (8 → 3) | 27 → **16** (27 → 19) | 5 → **2** (5 → 2) | 10 → **3** (10 → 3) | 15 → **3** (15 → 4) | 0 → 0 (0 → 0) | 3 → 0 (3 → 0) |
| `ground_fast_roll_frames` | 20 → **20** (20 → 20) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_overlap_frames` | 0 → 0 (0 → 0) | 0 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_pos_step_frames` | 4 → **2** (4 → 2) | 4 → 0 (4 → 2) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| `ground_slow_fast_roll` | 0 → 0 (0 → 0) | 1 → **15** (1 → 15) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_wag_episodes` | 55 → **17** (53 → 16) | 43 → **23** (49 → 28) | 13 → **2** (13 → 3) | 46 → **15** (45 → 20) | 58 → **27** (51 → 35) | 4 → **2** (3 → 1) | 19 → **2** (19 → 4) |
| `handover_rate_frames` | 14 → **10** (10 → 6) | 5 → **5** (7 → 7) | 0 → **1** (0 → 1) | 16 → **17** (16 → 17) | 22 → **22** (40 → 40) | 0 → 0 (0 → 0) | 6 → **6** (6 → 6) |
| `handover_vs_episodes` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) |
| `heli_hover_label_frames` | 640 → 0 (640 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 386 → 0 (386 → 0) | 0 → 0 (0 → 0) | 386 → 0 (386 → 0) |
| `label_flicker` | 6 → **7** (5 → 5) | 9 → **6** (11 → 8) | 2 → 0 (2 → 0) | 5 → **3** (6 → 4) | 22 → **17** (23 → 18) | 0 → 0 (0 → 1) | 4 → **6** (4 → 6) |
| `label_landing_roll_rotating` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_overflight_hwd` | 0 → 0 (60 → 60) | 122 → **122** (173 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 154 → **154** (235 → 235) | 0 → 0 (0 → 0) | 0 → 0 (59 → 59) |
| `label_roll_backward` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (1 → 1) | 0 → 0 (1 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) |
| `label_takeoff_slow` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (1 → 1) | 5 → **2** (2 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_plateau_frames` | 0 → 0 (0 → 0) | 8 → **8** (8 → 8) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_air_off_runway_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_landing_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 22 → **21** (22 → 21) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `m3_hidden_runway_consistent` | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `off_pavement_moving_frames` | 16 → **16** (20 → 19) | 0 → **3** (0 → 4) | 1 → 0 (1 → 0) | 0 → **3** (0 → 3) | 53 → **39** (56 → 40) | 0 → 0 (0 → 0) | 15 → **15** (15 → 15) |
| `pirouette_episodes` | 8 → **1** (8 → 1) | 1 → 0 (1 → 1) | 1 → **1** (1 → 1) | 5 → 0 (4 → 0) | 9 → 0 (9 → 0) | 1 → 0 (1 → 0) | 3 → 0 (3 → 0) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pivot_in_place` | 2 → 0 (2 → 0) | 1 → 0 (3 → 2) | 1 → 0 (1 → 0) | 1 → 0 (1 → 0) | 1 → 0 (2 → 0) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) |
| `recon_substall_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → **2** (0 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `rest_pose_change_frames` | 0 → 0 (0 → 0) | 1 → 0 (19 → 3) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 11 → 0 (11 → 0) | 8 → 0 (8 → 0) | 5 → **5** (5 → 5) | 28 → 0 (28 → 0) | 25 → **22** (26 → 42) | 0 → 0 (0 → 0) | 11 → 0 (11 → 0) |
| `roll_turn_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_yaw_rate_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `route_runway_stop_frames` | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) |
| `spot_turn_episodes` | 34 → **4** (33 → 5) | 19 → **3** (18 → 5) | 4 → 0 (4 → 0) | 23 → **6** (27 → 7) | 40 → **4** (39 → 6) | 3 → 0 (3 → 0) | 14 → 0 (13 → 2) |
| `standing_turn_episodes` | 30 → 0 (27 → 0) | 20 → 0 (23 → 0) | 5 → 0 (5 → 0) | 26 → 0 (28 → 0) | 40 → 0 (43 → 0) | 8 → 0 (9 → 0) | 12 → 0 (11 → 0) |
| `taxi_speed_mismatch_frames` | 3 → 0 (3 → 0) | 8 → **2** (8 → 6) | 1 → 0 (1 → 0) | 2 → 0 (2 → 0) | 3 → 0 (3 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `tg_no_contact` | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **3** (4 → 3) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `vs_reversal_far_episodes` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |

Failed gates per window (heli / pat / night / weekday / weekend / od3s / od3p), 16.9 → 17.1 → now, the new gates counted in all: 120 s 21 / 21 / 15 / 21 / 30 / 6 / 17 → 19 / 20 / 11 / 21 / 27 / 7 / 14 → 16 / 17 / 12 / 18 / 24 / 3 / 9; 60 s 22 / 22 / 15 / 23 / 32 / 6 / 18 → 20 / 18 / 11 / 23 / 28 / 8 / 15 → 17 / 21 / 12 / 20 / 25 / 4 / 11. **Every window still fails.**

**Rises against 16.9** (every one, 120 s unless noted; `ground_slow_fast_roll` pat, `air_substall_samples` and `handover_rate_frames` weekday and `rest_pose_change_frames` night are those of 17.4):

- `air_float_runway_frames` pat 4 → 7, `bank_reversal_episodes`, `ground_slow_fast_roll` and `handover_rate_frames` night 0 → 1, `recon_substall_samples` weekday 0 → 2: reconstructed landings and climb-outs whose
  plan meets a slightly different taxi time. The first is a landing that floats 0.3 s longer at 1 ft, the second an S of 6 and 9° of bank onto final; the other three were not looked at one by one.
- `grass_route_frames` and `off_pavement_moving_frames` pat 0 → 3 (60 s: 4), weekday 0 → 3: one main wheel beside the pavement for 0.3 s where a route cuts a corner.
- `label_flicker` heli 6 → 7, od3p 4 → 6, od3s at 60 s 0 → 1: a label for less than 1 s as a body clips the edge of a runway or starts to turn.
- `label_landing_roll_rotating` weekend 0 → 1: one frame of a business jet, its nose still 2.4° up. `roll_start_yaw_frames` weekend at 60 s 26 → 42 (120 s: 25 → 22): a business jet 2.1-2.3° off the axis at
  14-16 kt.

**Rises against 17.1 only**: `ground_decel_frames` heli 2 → 3, `handover_rate_frames` heli 8 → 10, `label_flicker` pat 5 → 6, `pirouette_episodes` night 0 → 1 (one U-turn of 200° within 13 m), `roll_start_yaw_frames` weekend
21 → 22; at 60 s the first, and `label_flicker` pat 7 → 8 and heli 4 → 5, `ground_wag_episodes` pat 25 → 28 and weekend 31 → 35, `pirouette_episodes`
pat and night 0 → 1, `rest_pose_change_frames` pat 0 → 3.

**Frame rate** (weekend / pat, 17.1 → now, engine at 30 fps): turns on the spot 18 / 18 → 4 / 7, swings 34 / 23 → 29 / 21, spins 3 / 0 → 0 / 0. Heading apart by more than 10° between 10 and 30 fps: 498 → 55 of ~297,000 ground
samples and 7,002 → 3,361 of ~212,000, at most 30°. Position apart: at most 9.0 m (weekend; 4.7 m before) and 6.7 m (pat; 22.8 m before).

**Cases S and P** (OD3 traces, 1 Hz, read line by line; `docs/phase3_video.md` 23). S is unchanged from before the video's first frame on: position within 2.5 mm, heading within 0.09°, the same labels, and so are the six
other aircraft its camera sees. Only its turn before the taxi, off camera, is now slow. P: the touchdown and the roll as in 17.4, one even turn off 28L, the stop at the bar, 28R crossed on the
centreline, one even corner into the hangar row, the stop.

**Left open**

- **16 turns within 5 m at 2-8 kt** (radius 3-5 m; not checked against a type's handbook) and one slow turn at 11°/s: its move begins too soon after the report that shows it.
- **95 swings**: real run-up turns, corners between two reports a metre or two off, aircraft between hangars. **Correction (17.7)**: and aircraft whose reports are steady - at a hold bar, on a straight
  taxiway, at a line-up - some of them new in this iteration.
- **Snapshot mode** starts from 12 minutes of history. Of 16 instants compared with the running replay, 14 agree within 1 m; two aircraft that had just begun to move stood 6 m and 20 m away from it. Not compared for the older engines.
- Case P's last creep still speeds up for a second before the stop (17.5). **Correction (17.7)**: by 1.3 kt in the scout trace (3.3 → 4.6 kt), not 0.5; closed there.
- Not touched: the other gates 16.9 lists as open and the take-offs of 16.7. **Not run**: live mode, a real phone, the full videos.

### 17.7 Iteration 3 - recheck findings Q1-Q7 (2026-12-22)

The recheck of 17.6 (its own numbering again starts at Q1) found an aircraft that turned back on a taxiway, noses that swing although the reports are steady, some of them new in 17.6, D1 slips in the
checking tool's own text, and three small things in the video of case P. Changed: `js/live/{traffic,ground,pave_gaps}.js`, `js/live/SOURCES.json`, `tools/traffic/{replay_engine.mjs,build_pave_gaps.py}`,
`tools/live/{build_taxigraph,test_taxigraph}.py`, `data/hwd_taxigraph.{js,json}`, `tools/video/render.mjs`, `tools/check_airport.py` and docs. `motion.js` is that of 17.6.

**Method.** Two frozen engines under ONE harness (`replay_engine.mjs` 6a1b2c6fe74d, 104 gates): 16.9 and this one (`traffic.js` 7cd80852c68b, `motion.js` a96007bd5bf6,
`ground.js` 26c7144f2906, `pave_gaps.js` a8d3ca9cd05d, `hwd_taxigraph.js` 71c9e9279f97). Local probes read the drawn tracks of all seven windows at 10 Hz and at 30 fps, before (17.6) and after. L-a to L-d are the recheck's labels: light singles of the weekend window.

| # | Reproduced | Cause and change | After |
|---|---|---|---|
| Q1 (major) turning back on a taxiway | L-a brakes from 13 kt to a stop in mid-taxiway, turns 150° and drives 35 m back to a branch painted for the other direction; its parking place lies ahead of it. The new gate finds the pattern 9 times in the seven windows | The shortest route may begin with a turn no moving aircraft makes. A route that starts at a report above 3 kt and leaves its direction by more than 60° before the aircraft can have braked, or goes back, is replaced (`offMotion`) by the way straight across the apron (`crossApron`: on until it has braked, then turn-straight-turn, wheels on drawn pavement, wings clear) or by the next branch ahead (`TaxiNet.routeFwd`), whichever costs less | L-a taxis on, turns in 14 m further on in one curve and drives to its place at 5-9 kt. 0 episodes left |
| Q2 (major) swings with steady reports | L-b: 37 / 35° at the hold bar, ±13-22° on the straight taxiway; L-c: 52 / 41° around a report of 0 kt; L-d brakes to 0.7 kt on the runway and pivots 65° | (a) 17.6's fit let the reports' scatter through: reports of ONE straight taxi line, or of one straight way of their own, are now drawn on it, the standing ones included (`lineLock`: within 2.5 m, or 4.2 m where the reported track agrees with the line within 12°). (b) A path planned when its last report was the newest one ended in the direction known then: it is planned again, before the display reaches it, when later reports show another (`staleEnd`; not where the report gave a true heading). (c) An arrival whose rest pose lies beside or behind it stops straight ahead (`creepOf`); a hop starts where the aircraft stands (`startPt`); a true heading that is off the way of a taxi run is not used at its stop either (`thCheck`); the way out of a run-up pad to a line-up is one turn (`shortcutS`) | L-b holds 30 ± 0° at the bar and 120 ± 4° on the taxiway, L-c 243°, L-d turns onto 28R in one curve at 5 kt and rolls on. Swings (10 Hz) 95 → 59 (weekend 26 → 12, pat 21 → 17, heli 21 → 17, weekday 17 → 6, night 1 → 0, od3s 3 → 2, od3p 6 → 5); spins 3 → 2 (two taxi loops of ~190° within 15 m); turns of >= 60° within 5 m 24 → 17 |
| Q3 (major, D1) | Three places of `check_airport.py` | Reworded; the count and the origin are gone from the printed line. The pointer rule now reads every comment and string of the tool itself, but for its own patterns and planted cases | 0 hits; five more planted cases |
| Q4 (minor, video P) | A dark wedge inside the turn-off from 28L | The lobes of wide runway throats lie outside the 20-m closing of the gap rule. `build_pave_gaps.py` adds eight of them (throats of 28L, both blast pads), each from a seed set by eye, as far as the photograph keeps the seed's colour (±13 of 255) [inf] | Gone in the stills; looked at over NAIP one by one: each ends at the painted edge line |
| Q5 (minor, video P) | The last creep: 3.3 → 4.6 → 0 kt, and 'Taxiing' for 3 s after the stop | A creep to a stop (from a stop) has one falling (rising) speed (`profiled`, kind 'creep'); a body that its reports keep in place for 5 s more reads 'Stopped' after 1 s (`staysPut`). 17.6 said 0.5 kt: wrong, corrected there | Falls from 3.2 to 0 kt without the surge; 'Stopped' 0.9 s of video after the stop (`docs/phase3_video.md` 24) |
| Q6 (minor) | One pale patch of 126 m² on the west apron | Enclosed patches of < 300 m² that are not coloured like grass are added to the gaps (`islands`). The gaps count as pavement for the engine too (`ground.js pavedWith`) | 144 polygons, 33,083 m²; one enclosed island is left, ~1,000 m²: a hangar with its own yard and hedge, seen on NAIP |
| Q7 (minor) | Pat, a low-wing single: 460 m at up to 25 kt round to the far end of the tie-down lanes, a loop between the rows | (a) On the map four lanes of the Green Ramp end 5-45 m short of the taxiway beside their west ends, so every route went round. `build_taxigraph.py` prolongs the dead end of a taxi lane straight on to the next taxi line, <= 45 m and only over pavement (`conn:lane` [inf]: six links, one more refused; `docs/phase2_relay.md`). (b) A route that needs more than 13 kt on average gives way to the open apron where that is shorter; an apron path keeps half a span + 3 m clear of every tie-down spot it does not start or end at. (c) Paths that cannot be driven gently keep to 15 kt on aprons and taxi lanes where the time allows (`APRON_V`) | Along the taxiway into the lane's west end at 5-7 kt, no loop. Inferred driving above 15 kt on aprons and lanes (probe): weekend 10 → 0 s, night 10 → 0 s, pat 24 → 17 s (at most 25 → 16 kt); weekday 12 s at up to 21 kt is left |

**Also changed, seen in the checks of this iteration (labels only).** A single that braked from 39 to 27 kt after its landing and turned off read 'Take-off roll' for 31 s, the classifier's label of its reports: a roll-out now stays 'Landing roll'
until the body is 1 m/s over its slowest. An aircraft that crosses a runway at 20 kt no longer reads 'Take-off roll'. 'Stopped' is not shown for a moment before 'Holding short'. An aircraft turning on a runway reads 'Taxiing on the runway 28R', not 'Taxiing 28R'.

**New gates** (`r7i3Frame`, limit 0; fixed-wing, on the ground, within 2.5 km): `doubleback_episodes` (taxiing at >= 7 kt and within 60 s >= 15 m behind its farthest point, <= 35 m beside that line, while its next report does not lie
>= 8 m behind it; else INFO), `stop_surge_episodes` (>= 1 kt faster again within the last 10 m before a stop, once below 6 kt). Video plan: `stopSurges`, the same for the hero, limit 0 (`gates.stopSurge = { max, why }` overrides).

**Strict harness**, before = 16.9, after = this engine (120 s; 60 s in brackets; gates that are 0 everywhere are not listed):

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `air_accel_samples` | 14 → **14** (14 → 14) | 4 → **2** (4 → 2) | 6 → **6** (6 → 6) | 7 → **7** (7 → 7) | 25 → **17** (25 → 17) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `air_climb_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_float_runway_frames` | 0 → 0 (0 → 0) | 4 → **7** (4 → 7) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_overspeed_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 4 → **4** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `air_substall_samples` | 1 → **1** (1 → 1) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `bank_reversal_episodes` | 3 → **3** (3 → 3) | 9 → **9** (9 → 9) | 0 → **1** (0 → 1) | 4 → **4** (4 → 4) | 16 → **16** (16 → 16) | 2 → **2** (2 → 2) | 2 → **2** (2 → 2) |
| `bank_rock_episodes` | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `doubleback_episodes` | 2 → 0 (1 → 0) | 2 → 0 (1 → 0) | 1 → 0 (1 → 0) | 1 → 0 (1 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) |
| `forced_low_bank_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 27 → **27** (29 → 29) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `fw_in_building_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 50 → **9** (50 → 9) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `grass_route_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → **4** (0 → 4) | 49 → **39** (47 → 40) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_decel_frames` | 8 → **3** (8 → 3) | 27 → **13** (27 → 13) | 5 → **2** (5 → 2) | 10 → 0 (10 → 0) | 15 → 0 (15 → 2) | 0 → 0 (0 → 0) | 3 → 0 (3 → 0) |
| `ground_fast_roll_frames` | 20 → **20** (20 → 20) | 5 → **5** (5 → 5) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_overlap_frames` | 0 → 0 (0 → 0) | 0 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_pos_step_frames` | 4 → **2** (4 → 2) | 4 → 0 (4 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| `ground_slow_fast_roll` | 0 → 0 (0 → 0) | 1 → **15** (1 → 15) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_wag_episodes` | 55 → **13** (53 → 11) | 43 → **18** (49 → 20) | 13 → **1** (13 → 1) | 46 → **5** (45 → 8) | 58 → **11** (51 → 14) | 4 → **1** (3 → 1) | 19 → **1** (19 → 2) |
| `handover_rate_frames` | 14 → **10** (10 → 6) | 5 → **5** (7 → 7) | 0 → 0 (0 → 0) | 16 → **16** (16 → 16) | 22 → **22** (40 → 40) | 0 → 0 (0 → 0) | 6 → **6** (6 → 6) |
| `handover_vs_episodes` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) |
| `heli_hover_label_frames` | 640 → 0 (640 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 386 → 0 (386 → 0) | 0 → 0 (0 → 0) | 386 → 0 (386 → 0) |
| `label_flicker` | 6 → **5** (5 → 4) | 9 → **3** (11 → 5) | 2 → **1** (2 → 1) | 5 → **5** (6 → 5) | 22 → **14** (23 → 18) | 0 → 0 (0 → 1) | 4 → **5** (4 → 6) |
| `label_landing_roll_rotating` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `label_overflight_hwd` | 0 → 0 (60 → 60) | 122 → **122** (173 → 173) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 154 → **154** (235 → 235) | 0 → 0 (0 → 0) | 0 → 0 (59 → 59) |
| `label_roll_backward` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (1 → 1) | 0 → 0 (1 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) |
| `label_takeoff_slow` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → **3** (1 → 3) | 5 → **1** (2 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `liftoff_plateau_frames` | 0 → 0 (0 → 0) | 8 → **8** (8 → 8) | 0 → 0 (0 → 0) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_air_off_runway_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `low_bank_landing_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 9 → **9** (9 → 9) | 22 → **21** (22 → 21) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `m3_hidden_runway_consistent` | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) | 1 → **1** (1 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `off_pavement_moving_frames` | 16 → **16** (20 → 20) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → **4** (0 → 4) | 53 → **39** (56 → 40) | 0 → 0 (0 → 0) | 15 → **15** (15 → 15) |
| `pirouette_episodes` | 8 → 0 (8 → 0) | 1 → 0 (1 → 0) | 1 → 0 (1 → 0) | 5 → 0 (4 → 0) | 9 → 0 (9 → 0) | 1 → 0 (1 → 0) | 3 → 0 (3 → 0) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pivot_in_place` | 2 → 0 (2 → 0) | 1 → 0 (3 → 0) | 1 → 0 (1 → 0) | 1 → 0 (1 → 0) | 1 → 0 (2 → 0) | 0 → 0 (0 → 0) | 2 → 0 (2 → 0) |
| `rest_pose_change_frames` | 0 → 0 (0 → 0) | 1 → 0 (19 → 0) | 0 → **1** (0 → 1) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 11 → 0 (11 → 0) | 8 → 0 (8 → 0) | 5 → **5** (5 → 5) | 28 → 0 (28 → 0) | 25 → **20** (26 → 18) | 0 → 0 (0 → 0) | 11 → 0 (11 → 0) |
| `roll_turn_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_yaw_rate_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `route_runway_stop_frames` | 2 → **2** (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) |
| `spot_turn_episodes` | 34 → **3** (33 → 3) | 19 → **2** (18 → 3) | 4 → 0 (4 → 0) | 23 → **5** (27 → 5) | 40 → **2** (39 → 5) | 3 → 0 (3 → 0) | 14 → 0 (13 → 1) |
| `standing_turn_episodes` | 30 → 0 (27 → 0) | 20 → 0 (23 → 0) | 5 → 0 (5 → 0) | 26 → 0 (28 → 0) | 40 → 0 (43 → 0) | 8 → 0 (9 → 0) | 12 → 0 (11 → 0) |
| `stop_surge_episodes` | 14 → **2** (14 → 2) | 14 → **8** (16 → 7) | 1 → **2** (1 → 2) | 13 → **6** (15 → 7) | 21 → **13** (22 → 12) | 2 → 0 (2 → 0) | 4 → **1** (4 → 1) |
| `taxi_speed_mismatch_frames` | 3 → 0 (3 → 0) | 8 → **3** (8 → 3) | 1 → 0 (1 → 0) | 2 → 0 (2 → 0) | 3 → 0 (3 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `tg_no_contact` | 3 → **3** (3 → 3) | 4 → **4** (4 → 4) | 0 → 0 (0 → 0) | 2 → **2** (2 → 2) | 5 → **3** (4 → 3) | 0 → 0 (0 → 0) | 1 → **1** (1 → 1) |
| `vs_reversal_far_episodes` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → 0 (1 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |

Failed gates per window (heli / pat / night / weekday / weekend / od3s / od3p), 16.9 → now: 120 s 23 / 23 / 17 / 23 / 32 / 7 / 19 → 16 / 16 / 12 / 18 / 24 / 3 / 10; 60 s 24 / 24 / 17 / 25 / 34 / 7 / 20 → 17 / 16 / 12 / 19 / 26 / 4 / 12. On the 102 gates of 17.6, 17.6 → now:
120 s 16 / 17 / 12 / 18 / 24 / 3 / 9 → 15 / 15 / 11 / 17 / 23 / 3 / 9; 60 s 17 / 21 / 12 / 20 / 25 / 4 / 11 → 16 / 15 / 11 / 18 / 25 / 4 / 11. **Every window still fails.**

**Rises against 16.9** (every one, 120 s unless noted):

- As in 17.6 (explained there): `air_float_runway_frames` pat 4 → 7, `bank_reversal_episodes`, `rest_pose_change_frames` and `ground_slow_fast_roll` night 0 → 1, `ground_slow_fast_roll` pat 1 → 15,
  `label_landing_roll_rotating` weekend 0 → 1. The same values at 60 s.
- `grass_route_frames` and `off_pavement_moving_frames` weekday 0 → 4 (17.6: 3; 60 s the same): one main wheel beside the pavement for 0.4 s where a route cuts a corner.
- `label_flicker` od3p 4 → 5 (60 s: 4 → 6, od3s 0 → 1; 17.6 had 6, 6 and 1): 'Taxiing on the runway' for 0.3 s as a path clips the runway's edge, 'Holding short' for 0.2 s before a start.
- `label_takeoff_slow` weekday 0 → 3 (60 s: 1 → 3): a single in a rolling start, reported at 14-15 kt without speeding up, reads 'Take-off roll' 0.6 s sooner than before.
- `stop_surge_episodes` (new) night 1 → 2 (60 s the same): a second short move before a stop, 4.9 kt.

**Rises against 17.6 only**: `grass_route_frames` and `off_pavement_moving_frames` weekday 3 → 4 (heli at 60 s 19 → 20), `label_flicker` night 0 → 1 and weekday 3 → 5 (60 s: 0 → 1, 4 → 5), `label_takeoff_slow` weekday
0 → 3 (60 s: 1 → 3), `taxi_speed_mismatch_frames` pat 2 → 3. (17.6 by its own table; the two new gates were not run on it.)

**Frame rate**: the engine at 30 fps shows the same over the seven windows (17.6 → now): swings 101 → 59, coming back along its own line 13 → 5, turns of >= 60° within 5 m 24 → 16. Heading apart by more than 10° between 10 and 30 fps, in ground
samples: heli 18,894 → 0, pat 3,361 → 151, night 198 → 26, od3p 10,495 → 4, weekend 53 → 34, od3s 0 → 0, but weekday 48 → **1,247** of ~199,000 (one single at a run-up stand, below); at most 36°. Position apart: at most 11 m (night), 8 m (weekday), 6.7 m (pat). All figures of this paragraph count samples within 2.5 km of the field; over everything drawn, Oakland included, the recheck counted heli 114, od3s 24, weekend 56 and positions up to 50 m apart.
Engine time for the weekend window at 10 Hz: 61 → 66 s of CPU; frames over 0.2 s: 8 → 9, the longest 0.91 → 0.82 s (on this shared machine).

**Cases S and P** (OD3 traces, 1 Hz, read line by line; `docs/phase3_video.md` 24). S is the trace of 17.6 byte for byte, and at 10 Hz every aircraft of its video pack is the same from before the first frame on. P: touchdown, roll-out, the turn
off 28L, the stop at the bar and the crossing as in 17.6; in the bend after the crossing up to 0.3 m and 1.8° apart from it; the last metres fall from 10 to 0 kt in one go. Judged like a pilot: quiet; the stop at the hold bar is firm (12 → 1.7 kt in 3 s,
as before).

**Left open**

- **59 swings** of >= 10° one way and back within 8 s (15 of them far from the field, at Oakland). Near the field: real run-up turns, corners between two reports a metre or two off, an S of 75 / 61 / 39° of one low-wing single between two taxi lines
  that its reports show, planned line-ups that begin across the taxi line. 17 turns of >= 60° within 5 m; two taxi loops of ~190° within 15 m.
- **32 double stops** (`stop_surge_episodes`; 69 in 16.9): the aircraft stands, moves a few metres more at 1-6 kt and stands again, mostly between two reports a few metres apart (read as a list, not looked at one by one). What has one speed now is the last creep itself.
- **One run-up stand depends on the frame rate**: a weekday single stands there for two minutes at 239° at 10 fps and at 261° at 30 fps (17.6: 241 and 242°). The fit of its reports is made when they are first asked for, and that moment differs; not traced further.
- 5 times a taxiing aircraft still comes back >= 15 m along its own line (13 in 17.6); in three of them its reports do so, one is a back-taxi on the runway after a landing, one a planned line-up (gate: 0).
- Inferred driving above 15 kt on aprons and lanes: weekday 12 s (at most 21 kt), pat 17 s (at most 16 kt), od3p and heli 1 s. Not touched: the other gates 16.9 lists as open and the take-offs of 16.7.
- **The edge of the painted gaps** follows the photograph's pixels and is wavy by up to a metre close up.
- **Not run**: live mode, a real phone, the full videos. The upgraded aircraft models (OD5) are not in the video snapshot.

### 17.8 The last recheck of round 7 (2026-12-22)

An independent recheck on a frozen copy (own snapshot, scout and plan of case P, own probes at 10 Hz and 30 fps) found video P ready: every plan gate without an override, the nose wheel within 0.6 m of the taxi line from the runway exit to the
stop, no wheel off the drawn pavement. All 1,456 cells of the strict harness equal 17.7's table; every window still fails.

| Finding | State |
|---|---|
| (major) the privacy tool's picker of planted numbers | fixed: the planted numbers are synthetic and longer than any one-hour window; the pointer check now finds such a call |
| (minor) a unit test used an address that occurs in the recordings (a ground vehicle) | fixed: an invented one |
| (minor) the frame-rate paragraph of 17.7 did not name its area | fixed |
| (minor) the event-time scan misses plain wordings (verbs that are not on its list, a time "after the window opens") | open |
| (minor) labels: 36 stretches of 2 s or more name the wrong end of a runway, or 'Downwind' on the aligned final (not new) | open |
| (minor) 11 side slips of >= 25° at a runway exit (17 before), two of them in the default pack, both at 3.2 kt or less | open |

## 18. Round 8 - labels, side slips, the model's own frame, the frame rate, the privacy scan (2026-12-23)

Five leftovers of round 7 (17.7 and 17.8). Changed: `js/live/{traffic,classifier}.js`, `tools/traffic/{replay_engine,shoot}.mjs`, `tools/traffic/view.js`, `tools/check_airport.py` and docs; `motion.js`, `ground.js`, `parking.js`,
`paving.js` and the taxi graph are those of 17.7. Working copies and probes: `out/r8/` (local).

**Method.** Frozen engines under ONE harness (`replay_engine.mjs` 0376aac8f1bd, 112 gates): 17.7's (`traffic.js` f6cbb7cf4b02, `classifier.js` 556bd0e96d3b) and this one (`traffic.js` e1e8073a816a, `classifier.js` 6d3b52cdf48a). Before anything was changed the probes gave the
counts of 17.8's recheck again: 36 stretches of a wrong label, 11 side slips; and every old gate gave 17.7's value.

### 18.1 Items

| # | Reproduced | Cause and change | After |
|---|---|---|---|
| 1 labels | 36 stretches of 2 s or more. On a landing on 28R a light single reads 'Downwind 28R' down to 35 ft on the aligned final, then 'Low pass 10L' and 'Final 10L' | (a) The classifier took the runway end of a landing from the last airborne report before it when that was "aligned" with the runway: on the downwind leg it is, the other way round. Only a report within 300 m of the runway's line counts now, else the direction of the roll (`classifier.js`). (b) A report's label stands until the next report, 46 s on. The drawn body was given its own leg only on some legs, and never 'final'. `traffic.js lineLabel` now runs last, on every airborne label: on a runway's line (15°, 100 m, 4 km before to 1.5 km past it) the end is the one the body flies toward and the label one of that line; off it, a label whose direction the body has left is the leg flown (`classifier.legOf`); within 40 m of one centreline and more than 100 m from the other the runway is the one it is on | label gates 59 → 0 (120 s), 0 at 60 s |
| 2 side slips | 11 cases of 25° or more for 0.5 s at 2 kt or more; worst 64° at 11 kt | The target's way has a corner of 47-74° where a landing plan ends at the first report of the turn-off and the way to the next report begins (three cases), or where two reports lie beside a taxi line. The nose turns at 10-25 deg/s, the body slid. The target itself now takes such a corner as an aircraft does: its place is the mean of its way over ± W s (`cornerScan`, `cornerCut`), so the turn begins before the corner and ends as far behind it, at the reported speed. W is what the turn needs at 1.8 m/s² lateral and 20 deg/s; where that would pass more than 3 m inside the corner, or put a wheel off the pavement, a tighter turn (at most 3.0 m/s², 29 deg/s for the nose) [inf]. Below 5 kt a body whose next metre of way leads more than 40° off its nose turns first (`cornerFirst`) | 11 → 0 (120 s), 0 at 60 s |
| 3 frame | The engine placed the gear of the PC-12, the SF50 and the C172 by its class rule: main gear 0.47, 0.70 and 0.45 m off the drawn models' (the C172's model landed during this work) | `modelDims` at both places. `tailLimit`: the pitch stays 0.5° below the angle at which the model's tail touches the ground, wheels up or down; it reads `frame.tail` of the model or of the fleet index. No model gives that point yet, so nothing is limited today | `model_frame_missing` 5 → 0 |
| 4 run-up stand | A weekday single stands two minutes at 239° at 10 fps and at 261° at 30 fps | Not the fit of its reports: that is made when a report arrives and is the same at both rates. The PATH to the stand is planned when it is first asked for, 2.3 s sooner at 30 fps, and its end was the stand's rest pose, the median of the reports known by then. The pose moved 0.73 m from the one plan's end and 0.4 m from the other's; the limit for planning again is 0.7 m. The path now ends where the stand's first report puts it (`arrPt`), which no later report moves; a planned path starts with the heading of the path before it wherever that is known (it took the body's own heading within 15 m, another race). The place where it stopped before had the same fault in the body: against a target whose speed field says it moves while its place stands, the body stopped at 10 fps and ran on past the end of its trail at 30 | the same place (within 0.1 m) and heading at both rates, at both stands |
| 5 privacy scan | Sentences such as 'departs / vacates / stops / turns back at N s' beside a window's name passed | In a unit that names a window, 'at N s' and 'N s after / before the window opens / closes' (also 'from the start of the pack', 'in the <n>th minute') are hits without any verb. Exempt: the listed durations, limits, holes and lookaheads. 17 more planted cases (68), their numbers longer than any one-hour window | 0 hits in the committed text; 0 of 68 planted cases wrong |

Also: a planned stop no longer depends on whether the body's speed falls below a threshold within one frame (`stopT`: a target whose place stands still stands, whatever its speed field reads); a taxi path that clips a runway's edge for a second stays 'Taxiing'
(`offRwySoon`).

### 18.2 New gates (limit 0; 112 in all)

| Gate | Counts |
|---|---|
| `label_wrong_end_episodes` | airborne within 6 km, a label of the runway line names an end the body moves more than 90° away from, for 1 s or more |
| `label_downwind_final_episodes` | 'Downwind' within 30° of the landing direction it names, or below 300 ft on a runway's line, for 1 s or more |
| `label_leg_direction_episodes` | the other contradictions between a pattern label and the way flown |
| `label_parallel_episodes` | below 500 ft on one runway's line (within 40 m), the label names the other (more than 100 m off). Added last, not run on 17.7's engine; a probe counted 9 stretches there |
| `side_slip_episodes` | on the ground, 2 kt or more, moving 25° or more off the nose for 0.5 s or more (fixed wing) |
| `tail_low_frames` | the pitch above the angle at which the model's tail touches the ground, where the model gives the point |
| `model_frame_missing` | a detailed model exists but the engine carries the class rule's gear |
| `planted_round8` | each rule fires on a planted fault and stays quiet on a sound case |

### 18.3 Results

17.7 → now at 120 s of lookahead, in brackets at 60 s ("-": not run). Only the gates that changed and the new ones:

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `fw_in_building_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 9 → **7** (9 → 9) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `grass_route_frames` | 0 → 0 (0 → 0) | 0 → **6** (0 → 6) | 0 → 0 (0 → 0) | 4 → **2** (4 → 3) | 39 → **38** (40 → 39) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_decel_frames` | 3 → 0 (3 → 0) | 13 → 0 (13 → 0) | 2 → 0 (2 → 0) | 0 → 0 (0 → 0) | 0 → 0 (2 → 2) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `ground_pos_step_frames` | 2 → **3** (2 → 3) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) | 0 → 0 (0 → 0) | 3 → **3** (3 → 3) |
| `ground_wag_episodes` | 13 → **12** (11 → 11) | 18 → **17** (20 → 21) | 1 → **1** (1 → 1) | 5 → **7** (8 → 8) | 11 → **10** (14 → 16) | 1 → **3** (1 → 2) | 1 → **1** (2 → 2) |
| `handover_rate_frames` | 10 → **9** (6 → 6) | 5 → **5** (7 → 7) | 0 → 0 (0 → 0) | 16 → **16** (16 → 16) | 22 → **22** (40 → 40) | 0 → 0 (0 → 0) | 6 → **6** (6 → 6) |
| `label_downwind_final_episodes` | 1 → 0 (- → 0) | 13 → 0 (- → 0) | 3 → 0 (- → 0) | 4 → 0 (- → 0) | 11 → 0 (- → 0) | 0 → 0 (- → 0) | 0 → 0 (- → 0) |
| `label_flicker` | 5 → **5** (4 → 4) | 3 → **3** (5 → 5) | 1 → 0 (1 → 0) | 5 → **5** (5 → 5) | 14 → **10** (18 → 15) | 0 → **1** (1 → 2) | 5 → **5** (6 → 6) |
| `label_leg_direction_episodes` | 2 → 0 (- → 0) | 6 → 0 (- → 0) | 0 → 0 (- → 0) | 0 → 0 (- → 0) | 6 → 0 (- → 0) | 2 → 0 (- → 0) | 2 → 0 (- → 0) |
| `label_wrong_end_episodes` | 0 → 0 (- → 0) | 3 → 0 (- → 0) | 0 → 0 (- → 0) | 0 → 0 (- → 0) | 6 → 0 (- → 0) | 0 → 0 (- → 0) | 0 → 0 (- → 0) |
| `model_frame_missing` | 1 → 0 (- → 0) | 0 → 0 (- → 0) | 0 → 0 (- → 0) | 1 → 0 (- → 0) | 1 → 0 (- → 0) | 1 → 0 (- → 0) | 1 → 0 (- → 0) |
| `off_pavement_moving_frames` | 16 → **16** (20 → 20) | 0 → **6** (0 → 6) | 0 → 0 (0 → 0) | 4 → **2** (4 → 3) | 39 → **38** (40 → 39) | 0 → 0 (0 → 0) | 15 → **16** (15 → 16) |
| `pirouette_episodes` | 0 → 0 (0 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `pitch_phase_samples` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 1 → **1** (2 → 1) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `roll_start_yaw_frames` | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 5 → **4** (5 → 4) | 0 → 0 (0 → 0) | 20 → **18** (18 → 18) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |
| `side_slip_episodes` | 3 → 0 (- → 0) | 4 → 0 (- → 0) | 1 → 0 (- → 0) | 1 → 0 (- → 0) | 2 → 0 (- → 0) | 0 → 0 (- → 0) | 0 → 0 (- → 0) |
| `spot_turn_episodes` | 3 → **4** (3 → 4) | 2 → **3** (3 → 3) | 0 → 0 (0 → 0) | 5 → **5** (5 → 6) | 2 → **3** (5 → 6) | 0 → 0 (0 → 0) | 0 → 0 (1 → 1) |
| `stop_surge_episodes` | 2 → **4** (2 → 3) | 8 → **7** (7 → 6) | 2 → **2** (2 → 2) | 6 → **8** (7 → 9) | 13 → **11** (12 → 13) | 0 → **1** (0 → 0) | 1 → **1** (1 → 1) |
| `taxi_speed_mismatch_frames` | 0 → 0 (0 → 0) | 3 → 0 (3 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) | 0 → 0 (0 → 0) |

Unchanged in every window and at both lookaheads, still not zero in one or more windows (values: 17.7): `air_accel_samples`, `air_climb_samples`, `air_float_runway_frames`, `air_overspeed_samples`, `air_substall_samples`, `bank_reversal_episodes`, `bank_rock_episodes`, `forced_low_bank_frames`, `ground_fast_roll_frames`, `ground_slow_fast_roll`, `handover_vs_episodes`, `label_landing_roll_rotating`, `label_overflight_hwd`, `label_roll_backward`, `label_takeoff_slow`, `liftoff_plateau_frames`, `low_air_off_runway_frames`, `low_bank_landing_frames`, `m3_hidden_runway_consistent`, `rest_pose_change_frames`, `roll_turn_samples`, `roll_yaw_rate_frames`, `route_runway_stop_frames`, `tg_no_contact`.

Failed gates per window (heli / pat / night / weekday / weekend / od3s / od3p), 17.7 → now: 120 s, all 112 gates 20 / 20 / 14 / 21 / 29 / 5 / 12 → 15 / 16 / 10 / 18 / 24 / 5 / 10. On the 104 gates of 17.7: 120 s 16 / 16 / 12 / 18 / 24 / 3 / 10 → 15 / 16 / 10 / 18 / 24 / 5 / 10; 60 s 17 / 16 / 12 / 19 / 26 / 4 / 12 → 17 / 16 / 10 / 19 / 26 / 4 / 12.
The window od3s has two more failing gates than before, one case each (below). **Every window still fails.** The new gates were first run at 120 s on 17.7's engine; at 60 s they were run only after.

**Rises** (every one, 120 s unless noted)

- `grass_route_frames` and `off_pavement_moving_frames` pat 0 → 6 (60 s the same): the drawn model's gear. One main wheel of a light single is beside the pavement for 0.6 s on a straight way along the apron's edge; the class rule put the wheels 0.45 m further aft. The same
  engine with the class rule's figures counts 0 on the same way. `off_pavement_moving_frames` od3p 15 → 16 (60 s the same): one frame more of a crossing that was there before.
- `ground_pos_step_frames` heli 2 → 3 (60 s the same): the same three frames of one helicopter's turn at its lift-off; another package's new helicopter figures (2 cm) bring the third over the limit.
- `ground_wag_episodes` weekday 5 → 7, od3s 1 → 3 (60 s: pat 20 → 21, weekend 14 → 16, od3s 1 → 2): a turn now begins earlier and ends later, so two turns of one taxi lie inside the gate's 8 s; one is the S before the stand of item 4, which 17.7 drew at 30 fps only.
- `label_flicker` od3s 0 → 1 (60 s: 1 → 2): 'Taxiing on the runway' for 0.8 s in a planned line-up whose nose passes 90° off the axis.
- `spot_turn_episodes` heli 3 → 4, pat 2 → 3, weekend 2 → 3 (60 s: heli 3 → 4, weekday 5 → 6, weekend 5 → 6): bodies that slid sideways turn first now; two are the same turn of 60-100° into a parking place as before, now just inside the gate's 5 m.
- `stop_surge_episodes` heli 2 → 4, weekday 6 → 8, od3s 0 → 1 (60 s: heli 2 → 3, weekday 7 → 9, weekend 12 → 13): the pause of a body that turns first and then drives its last metres at 1-3 kt.
- `pirouette_episodes` heli 0 → 1 at 60 s only: a U-turn between two reports. The inferred way is planned earlier now, goes round by the taxi line and turns through 211° instead of 188°.

**Frame rate, fixed wing only** (helicopters were not counted; section 20, T-176), the weekday window at 10 against 30 fps, within 2.5 km: of ~199,500 ground samples of fixed-wing aircraft the heading is apart by more than 10° in 0 (17.7: 1,247), at most 8° (36°); the place by more than 1 m in 1,544 (17,275), at most 8 m, as before: a planned roll-through at 26 kt, 0.6 s apart. The other six windows were not compared.

### 18.4 Looked at in the app

`tools/traffic/shoot.mjs --cases FILE [--root DIR] [--out DIR]` draws the instants of a local file with a frozen engine and prints label, speed and heading. Looked at, before and after: three turn-offs of light singles and a jet's bend between two taxiways from
above (before, the nose still points along the runway while the aircraft moves off it; after, it turns with the way, and the speed no longer falls to walking pace in the turn), the final of 1 at about 290, 100 and 14 ft (all three read 'Final 28R'), and the parking place of 4 (it rolls in along its nose, stops once and stands). No picture is committed: every one shows an instant of a recording.

### 18.5 Left open

- **Every window still fails** the harness; the new gates are clean at 120 and 60 s, the old ones are not (table, and the unchanged ones of 17.7).
- **The registry's models change the engine now.** Each new model with its own gear moves wheels by up to half a metre: run the harness again when one lands. In this run the C172, the PC-12 and the SF50 have one.
- **No model gives `frame.tail`**, so the tail limit does nothing yet. The request to the model team is made; a type without the point is not limited and not checked.
- A rounded corner passes up to 3 m inside the corner of the reports; the place shown there is inferred.
- A path that no earlier path leads to still starts with the heading the body has when it is first asked for.
- A line-up reads 'Taxiing' for some seconds while the aircraft is on the runway 90° off its axis (the rule for crossings).
- **Not run**: live mode, a real phone, the full videos (the video snapshot does not hold this engine).
- **What the privacy scan does not see**: it runs here without the local Mictronics lookup (not in this container), so an aircraft whose record names no type is not matched to one: 8 flagged ones in the hours scanned.

### 18.6 Independent recheck (finished; its repairs are round 9, section 20)

A second reader measured round 8 with rules and scripts of its own on a frozen copy of the engine. The five items hold, every gate of the strict run equals
the figures of 18.3 (seven windows at 120 s, the default window also at 60 s), and nothing got worse in the default window. The engine is still not accepted:
a viewer can see three larger faults there. All of them were in the engine before round 8 too.

| Fault | Where | List |
|---|---|---|
| A parked silent aircraft fades when another one's inferred taxi way leads through its place | `traffic.js` staleAhead | T-173 |
| Between two reports on one runway's line the drawn aircraft swings to the parallel runway and back, low and with 24° of bank | `motion.js` turnFlight, path `aa:geo` | T-174 |
| One of the three hidden take-offs: the reports on both sides need a stronger roll than the cap for its weight allows | `traffic.js` rollLimOf | T-004, Q-016 |
| Labels away from the runway line contradict the flight ('Arriving' in a climb, 'Base' while flying away) | `classifier.js`, `traffic.js` lineLabel | T-175 |
| A helicopter's stop depends on the frame rate; the 0 samples of 18.3 count **fixed wing only** | `traffic.js` helicopter stop | T-176 |
| The privacy scan misses many plain ways to write an instant (19 of 63 invented sentences found; no such text is in the tree) | `tools/check_airport.py` | P-025 |

Not run by the second reader: live mode, a real phone, the films. The work paused here on the owner's word. What became of every line of this table is in section 20, except the privacy scan (P-025), which waits on the list.

## 19. The strict harness with seven aircraft of the library (2026-12-24)

The engine takes the places of the wheels, the size and the angle at which the tail touches from the drawn model (18.1). Until now three detailed models gave them, and of the C172 an early file without the tail point; now there are nine: PC-12, SF50, C172, C182, C152 (also for the C150), SR22 (also for the
S22T), PA-28, R44 and Bell 206B. The engine itself is unchanged. The same 112 gates ran on frozen copies of the app at 120 s of lookahead, before and after.

Against the class rule the main wheels of the new fixed-wing types stand 0.15 to 0.45 m elsewhere along the body, further forward on the Cessnas and further aft on the low-wing types; the C172 has them where its older file had them. The skids of the two helicopters stand 0.65 and 0.82 m further forward. The wheelbase of the C182 is 1.69 m where the rule gave 2.48, that of the C152 and C150 1.47 for 2.06.

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `ground_wag_episodes` | 12 | 17 | 1 | 7 | 10 → **9** | 3 | 1 |
| `label_flicker` | 5 | 3 | 0 | 5 | 10 → **9** | 1 | 5 |
| `pirouette_episodes` | 0 | 0 | 0 | 0 → **1** | 0 | 0 | 0 |
| `spot_turn_episodes` | 4 | 3 | 0 | 5 → **6** | 3 | 0 | 0 |
| failed gates of 112 | 15 | 16 | 10 | 18 → **19** | 24 | 5 | 10 |

Every other gate has the same value as before in every window, the 31 that are not zero too. `tail_low_frames` is 0 in all seven windows; it now has a tail point to ask for on every fixed-wing type of the library (T-072, A-020).

**The two rises are one and the same inferred way to a parking place**, inside a hole of the recorder; no report lies on it. With the wheels of the drawn model in place of those of the class rule the planner takes the other way round to the same place: a turn of 89 degrees inside 5.0 m, the gate's limit,
at walking pace, a stop 48 degrees off, and the rest turned standing. Before, it was one curve of 140 degrees. The sum of the turns inside 15 m rises from 139 to 224 degrees; the gate allows less than 200. The model's wheels are right, the choice of the way is not. It belongs to round 9, with the other
turns on the spot (T-015, T-093).

**The place at a hangar door** (T-179, later the same day). One parking place lies at the door of a T-hangar (`door_spot`), and the engine let an aircraft there reach into the building, nose in. A light single that reported nose out stood with its tail 4.3 m deep in the closed wall; the harness counted it apart (`door_spot_nose_in_hangar_frames`,
17,600 frames of the weekend window) and did not gate it. No door is modelled, so `clearOfDoor` (`js/live/traffic.js`) moves the aircraft along its own axis until nothing of it is over the building, and half a metre more, 4 to 6.5 m here, by the position it settles at [inf]; where 12 m do not do, it counts as in the hangar, like everybody else. The count is 0 now, and all
112 gates have the same value as in the table above in all seven windows.

**Follow and chase** start on a side from which no building hides the aircraft (W-009, `js/live/controls.js` `freeYaw`): the wished direction if it is free, else the nearest one with 12 degrees of free view on both sides. A chase that had to start beside the aircraft goes behind it as soon as nothing stands there.

### 19.1 With all nine types of the library (2026-12-25)

Now all nine types of the library give their wheels, their size and the point where the tail touches to the engine. For the last types that came in, the drawn wheelbase is 1.3 m shorter than the class rule gave. The strict harness ran at 120 s of lookahead in all seven windows before the last installation and after it,
twice: on frozen copies of the app from the middle of round 9 (119 gates), which differ in nothing else that the engine reads, and with the engine of section 20 (121 gates; "before" is the table of 20.3). Both comparisons give the same four changes and no other:

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `grass_route_frames` | 0 | 7 | 0 | 2 | 15 → **0** | 0 | 0 |
| `off_pavement_moving_frames` | 16 | 7 | 0 | 2 | 15 → **0** | 0 | 16 |
| `ground_wag_episodes` | 12 | 15 | 1 | 7 | 11 → **9** | 3 | 1 |
| `stop_surge_episodes` | 4 | 7 | 2 | 8 | 11 → **10** | 1 | 1 |
| failed gates of 119, frozen copies | 15 | 16 | 10 | 19 | 23 → **21** | 5 | 9 |
| failed gates of 121, engine of section 20 | 15 | 15 | 9 | 17 | 23 → **21** | 5 | 9 |

No gate rises in any window, and `tail_low_frames` stays 0. The 15 frames at the narrow taxiway corner of 20.4 are gone: with the shorter wheelbase the nose wheel stays on the pavement there. The cause named in 20.4, a body that points a little behind its way in a turn, is still in the engine; a longer aircraft can show it again.

## 20. Round 9 (2026-12-25)

What was left of the table of 18.6 and what its repairs brought to light. Changed: `js/live/{traffic,motion}.js`, `tools/traffic/replay_engine.mjs` (nine new gates, 121 in all, and three more after the second look of 20.5), `js/aircraft/glb.js` (A-588). Every place drawn
between two reports is inferred, as before; every limit named here is an estimate [inf]. An independent reader measured the first state of this round with rules of its own; what it found, and what was done about it, is in 20.5, and the
text below holds the corrected statements.

### 20.1 Items

**The swing between the runways is gone between two reports in the air (T-174).** When two reports low on one runway's line lay closer together than their speeds fly, `flightCurve()` made up the time with turns: a single
swung to the parallel runway and back at 100 ft, with 24 degrees of bank each way. New: `lineCurve()` in `js/live/traffic.js`. Both reports within 60 m of the centreline, within 20 degrees of
its direction and below 500 ft: the way is one shallow curve along the line, flown slower in the middle (`retimePath`), as long as it stays above the type's air floor and needs no more than 15 degrees of bank; otherwise as before.
The new gates and a comparison with the engine before round 9 found two faults of the first version of this repair, which no failed-gate count had shown. It was laid straight along the line, so a body whose first report pointed 16 degrees
off turned onto it within two seconds, with 22 degrees of bank at 160 ft; the curve now leaves and meets the line in the directions of the two reports. And it was tried before the touch-and-go: two inferred touch-and-goes of the weekday window became low passes, one of
them flown at stalling speed for 48 s (`air_substall_samples` 4 to 8). Where the first way is too slow for the type the touch-and-go comes first again, and the line takes the place of the re-timed low pass only when none fits. In the case the swing was
found in, the wings are never more than 9 degrees off level now, and that only while the turn before the first report ends.

**The same fault in planned landings (T-182).** `flightCurve()` also drew the approach of a planned landing. Where the last report in the air lies on the runway's line but points 10 to 20 degrees off its direction, it took that angle out with full turns: in the
largest case 23 degrees of bank to the left and 20 to the right at about 300 ft, 53 m beside the line. Seven planned landings in the weekend, pat and weekday windows had more than 15 degrees that no report asks for. This is older than round 9, and no gate showed it. New: `lineFinal()`. The approach is one shallow
curve onto the centreline, the shortest that needs no more than 10 degrees of bank (15 where the way is short), then straight to the touchdown; where the type would fly too slowly on it, the way is as before. On such a landing the wings are now never more than
8 degrees off level below 500 ft in the seven windows, but for one in the heli window, where they come level from the turn onto the final that the reports themselves give.

**The speed no longer jumps just before the wheels touch (T-189).** The repair of T-182 made an older fault worse, and a second look found it. The shallow approach was flown at one steady speed, and the whole change to the speed of the touchdown was squeezed into the last seconds above the runway, at up to 1.5 m/s2: light singles gained
up to 17 kt in the last 6 s before the wheels touched, others braked by up to 18. By the reader's rule (more than 8 kt within 6 s, below 100 ft) 7 of 81 planned landings did so before the repair of T-182, 15 after it, and 2 do now. It had two causes, both in `js/live/traffic.js`:

- *The change was not spread.* `evenRamps()` now looks for the gentlest pair of ramps, with one steady speed between them, that fits the length and the time of the approach. The steady speed lies between the two ends' where the mean speed does. Where the reports leave more time than both ends' speeds need, the approach
  slows down, but not below 1.05 x the stall estimate, and speeds up again at 0.5 m/s2; only where that does not fit does the first ramp, high above the ground, become the steeper one (up to 1.5 m/s2), and the last one last.
- *The plan asked for such speeds.* A touch-and-go was given the speed of the report on the runway as its touchdown speed, 62 to 67 kt on the way to the next lift-off, and the approach before it was flown at 51 to 54. And the first touchdown point whose roll fitted was taken, also where it left the approach far too little time: one was
  flown at 100 kt between reports of 75 and 33 kt. A landing whose first plan changes its speed by more than 6 kt within 6 s below 100 ft, or gains more than that on the way to the touchdown, is now planned again (`planLanding()`, `FINAL_ALTS`): a touch-and-go touches down at the usual speed of its type or up to
  14 per cent slower and speeds up on the ground; other touchdown points are tried with an approach no faster than the reports; after a report below 100 ft the touchdown is no slower than 0.9 x its speed. The first of these plans that is calm enough is flown, else the calmest, provided that it keeps to the runway's line and that its roll is
  neither fast for longer nor, on a touch-and-go, slower than before. 18 of the 81 landings get another plan that way; the others only have the gentler ramps.

The two that are left: a light single that is still running after its reports when the plan begins, at 80 kt where they say 71 (the hole before ended too slowly, T-192), and a jet whose own reports slow down by 5 kt in the seconds before. The bank of T-182 stays cured. No touch-and-go rolls more slowly than before, but for those that now touch down at a lower speed, 52 kt or more, and speed up from there. Every speed between two reports is inferred, as before.

**One of the three hidden take-offs is drawn now, two stay hidden (T-004).** This page first gave a wrong reason for one of them. The reports of the take-off in the weekday window do not ask for more bank than the rule allows. The planner found no plan because it
kept 13 s of straight climb after every lift-off, a measure of its own against turns away from the runway, not a limit of an aircraft. Where a take-off would be hidden, the ladder now runs once more with one climbing turn that begins sooner (`climbTurn()` in
`js/live/motion.js`, `takeoffAirForced()`). It banks 15 degrees at most, no more than the engine draws after any lift-off (5 degrees at 60 ft, 15 at 110 ft), and the first 2 to 12 s still run within 14 degrees of the runway. No limit was loosened. The take-off is now
drawn with a roll at 2.0 m/s2 (the limit for its class is 3.5) and the lift-off at 72 kt; the turn begins at about 50 ft, with 9 degrees of bank at 100 ft and 14 at the first report in the air, and the reports after it go on turning the same way. All of it is inferred.
The other two stay hidden. One is the light single in the heli window. The last report on the ground has it beyond the centreline and moving away. Once lining up takes 8 s or more, no plan inside the rule reaches the first report in the air; after 6 s one exists only with
a roll twice as strong as the type's table value. For the other, the jet in the weekend window, the reports leave 809 m of runway for a speed that takes 3.6 m/s2 on average. Question Q-016 is about these two.

**A parked aircraft no longer fades because somebody drives through its place (T-173).** `routeBlock()` kept routes off the taxi lines on which an aircraft stands, but the free pieces between
a stand and the lines were never tested; `staleAhead()` then faded the parked one. New: `roundStanding()`. A route that touches a standing aircraft gets the shortest way round it: two points
6 to 32 m beside it, every leg on pavement and clear of buildings and of all that stand there. In the seven windows there were two such cases (pat, weekend); both parked aircraft now stay. A third one, in the heli window, is
in the reports themselves: another aircraft's reports, three seconds apart, lead through the place, so the silent one has left unheard. It still fades; the harness names it (`parked_driven_through_reported`) and does not count it as a fault of the engine.

**A long aircraft keeps its nose wheel on the pavement in a turn (T-180).** The parked jet of the weekend window that stays since T-173 cut a corner when it drove off: not a main wheel but the nose wheel, far ahead of them, swung over the grass
beside the taxi line for 5 s. `filletPath()` rounds a corner with the main wheels tested only, and `drivePath()`, which tests the nose wheel too, looked only at corners tighter than about 6 m. New: a pass of `drivePath()` of its own (`opt.only`)
over the stretches on which the nose wheel is less than half a metre from the pavement's edge. They are turned wider or sooner where there is room: the main wheels cut the corner, the nose stays on the line. The test is asked for the direction of the way
and for that of its last metres, because a body close behind its target points a little behind the way (20.4). The jet now crosses the open apron to the line, all wheels on the pavement. It applies to five paths of the weekend window, one of the pat window and none elsewhere; the time a planned path takes did not
change measurably (by the reader's timer 3.8 ms on average in the weekend window, before round 9 too); the dearest one took 99 ms instead of 75.

**Labels that contradict the flight (T-175, T-181).** 'Arriving' only meant "closer to the field than three reports before", and it stood until the next report. So it stood on aircraft that climbed away, and for up to a minute on aircraft that had crossed the field and
flew away from it; 'Departing' stood on others that flew in to land. The first repair of this round read steep climbs only and cured neither of the last two; it even wrote a new wrong 'Departing' on an overflight. Now the drawn body decides (`senseLabel()`). A climb of more
than 500 ft/min, or a flight away from the field at more than 10 m/s that does not sink by more than 300 ft/min, reads 'Departing'; a flight toward it that does not climb by more than 300 ft/min reads 'Arriving'. Each has to last 3 s, and the last answer stands while the body
does neither. One exception: within 3 minutes after a take-off, above 1,500 ft and without a descent since, an aircraft that turns back over the field is still departing. That happens once (22 s, weekend window), and the harness names it. A base leg that has flown away
from the runway's line for 1.5 s is none, and no label of a flight stands on a body on the ground. Seconds in all seven windows with the reader's own rule (more than 10 m/s for 5 s or longer, 1 to 9 km out), first state of this round → now: 'Arriving' while flying away
152 → **0**, 'Departing' while flying in 144 → **22**, all of it the departure just named. The second look found one more (T-190): an overflight first seen climbing toward the field read 'Departing' for 13 s. A climb toward the field now makes a departure only of an aircraft that belongs to the field, took off here
in view or flew away before. The others read 'Overflight', marked as provisional, until the classifier has its own answer: 'Arriving' in a climb would be the fault of T-175.

**A helicopter stops at its place at every frame rate (T-176).** Between two reports far apart it flew at the mean speed right up to the second one, and stood still from that instant, or went on at the walking pace the report gives. No body can follow that. At
30 frames a second it was clamped to the end of its trail, 12 m/s to 0 within a frame or two; at 10 it slid 12 m past, turned round and came back. The figure of 0 samples in 18.3 counts fixed wing only and now says so. The rule of the wheeled body,
"a target whose place stands still stands", was already asked of helicopters; it could not help, because the target itself gave no time to stop. Now the way to a report on the ground is flown at one speed and slowed at 1 m/s2 to the speed of that report
(harder only where the time is too short), and a helicopter that stands there sets down at 1 m/s instead of sliding on its skids for 3 s at up to 26 kt (`target0`, `hSlow`). 10 against 30 frames a second, helicopters on the ground within 4.6 km, samples every 0.1 s, before → now:

| Window | samples | heading apart by more than 10 deg (at most) | place apart by more than 1 m (at most) |
|---|---|---|---|
| heli | 41,100 | 167 → **0** (178 → 8) | 671 → **40** (21 → 1.9 m) |
| weekday | 22,400 | 177 → **42** (158 → 20) | 244 → **0** (16 → 0.5 m) |
| weekend | 58,700 | 0 → 0 (9) | 17,700 → **0** (1.4 → 0.6 m) |
| pat | 18,000 | not run → **0** (4) | not run → **0** (0.6 m) |

What is left is a turn at rest that begins up to a second apart, and one creep at walking pace. In the air a helicopter that speeds up after a hole still differs by up to 24 m for some seconds (20.4).

**The place of a wheel** is now the middle of its lowest corners, not their mean (A-588, `js/aircraft/glb.js`): the track of the two larger types with twin or unevenly simplified tyres came out
wrong, by 3 mm at most on the types in the app. `tools/models/fleet/pack/reframe.mjs` wrote their stored frames anew.

### 20.2 New gates (limit 0; 124 in all, 127 with the three of round 10)

They measure the drawn places, bank and labels, and none reads a counter of the engine. Three of them take something else from it: `parked_driven_through` its speed, to tell an aircraft that stands (up to 0.3 m/s) from one that drives, `heli_overrun_episodes` the resting place and whether
the target stands, `line_swing_frames` the kind of way it flies (between two reports, or a planned landing). The reader's rules for the last two read the drawn places and the reports alone; they find no helicopter that runs past its place, and no such bank on either kind of way.

| Gate | Counts |
|---|---|
| `parked_driven_through` | T-173: an aircraft that has stood for 5 s or more fades from its place, and another drawn one drives through that place within 30 s. Not counted, but named in the log: the reports of the other one lead through it |
| `line_swing_frames` | T-174: between two reports more than 8 s apart, both below 500 ft on one runway's line: more than 15 degrees of bank (what a plan may bank close to the ground), or a place more than 40 m farther beside the line than both reports. Also (T-182), below 500 ft, on the approach of a planned landing whose report in the air lies on that line at any height. Not counted there: the first 2.5 s, as long as the wings only come level from the bank they had at the report |
| `label_arriving_climb_frames` | T-175: 'Arriving' on a body that has climbed by more than 500 ft/min in each of the last 4 s |
| `label_arriving_away_frames` | T-181: 'Arriving' more than 1 km out on a body that has flown away from the field by more than 10 m/s, and has not sunk by more than 300 ft/min, in each of the last 5 s |
| `label_departing_in_frames` | T-181: 'Departing' on one that has flown toward it by more than 10 m/s, and has not climbed by more than 300 ft/min, in each of the last 5 s. Named, not counted: the departure that turns back over the field (20.1) |
| `label_base_away_frames` | T-175: 'Base' on a body that has moved away from the runway's line by more than 10 m/s in each of the last 3 s |
| `label_flight_on_ground_frames` | T-175: a label of a flight on a fixed-wing body on the ground, at any speed |
| `heli_overrun_episodes` | T-176: a helicopter on the ground runs more than 3 m past its resting place |
| `planted_round9` | each rule fires on a planted fault and stays quiet on a sound case |
| `landing_speed_jumps` | T-189: a planned touchdown before which the drawn speed changes by more than 8 kt within 6 s, in the air and below 100 ft. An approach at idle that rounds out loses about 1 kt a second, 6 kt in that time, and gains nothing; the 2 kt beyond are for the scatter of the reports it begins with. Where the 6 s begin before the last report in the air, the change that the reports themselves give there is taken off; a landing that passes only by that is named (`landing_speed_jumps_reported`), not counted |
| `label_departing_unseen_frames` | T-190: 'Departing' more than 1 km out on a body that has flown toward the field by more than 10 m/s in each of the last 5 s, however it climbs, and has neither been on the ground nor flown away since it was first drawn |
| `planted_landing_jump` | T-189: planted jumps fire, an even approach and one whose jump lies in the reports do not |

The last three came with the second look (20.5). On the engine before the repair of T-182 the first of them counts 6 landings and names 1, on the one before T-189 it counts 14 and names 1. It reads touch-and-goes between two reports in the air too, 87 approaches in all.

The 5, 4 and 3 seconds are honest limits, not allowances: the engine lets a label stand for 3 and 1.5 s before it calls it wrong, or it would flicker at every gust. The gates count what lasts one or two seconds longer.

### 20.3 Results

The engine before round 9 (`traffic.js` of commit 383a68c4 in a copy of today's app) → now, one harness, 120 s of lookahead. Only the gates that changed and the new ones; every other gate has the same value in all seven windows:

| Gate (limit 0) | heli | pat | night | weekday | weekend | od3s | od3p |
|---|---|---|---|---|---|---|---|
| `air_accel_samples` | 14 | 2 → **0** | 6 | 7 | 17 | 0 | 1 |
| `air_float_runway_frames` | 0 | 7 → **4** | 0 | 0 | 0 | 0 | 0 |
| `air_substall_samples` | 1 | 2 → **0** | 0 | 4 | 2 | 0 | 0 |
| `bank_reversal_episodes` | 3 | 9 → **6** | 1 → **0** | 4 → **2** | 16 → **8** | 2 | 2 |
| `grass_route_frames` | 0 | 6 → **7** | 0 | 2 | 38 → **15** | 0 | 0 |
| `ground_fast_roll_frames` | 20 | 5 → **13** | 0 | 4 | 2 → **6** | 0 | 0 |
| `ground_pos_step_frames` | 3 → **1** | 0 | 0 | 0 | 3 → **0** | 0 | 3 → **0** |
| `ground_slow_fast_roll` | 0 | 15 → **16** | 1 → **0** | 0 | 0 | 0 | 0 |
| `ground_wag_episodes` | 12 | 17 → **15** | 1 | 7 | 9 → **11** | 3 | 1 |
| `handover_rate_frames` | 9 | 5 | 0 | 16 → **19** | 22 | 0 | 6 |
| `heli_overrun_episodes` | 2 → **0** | 0 | 0 | 1 → **0** | 0 | 0 | 2 → **0** |
| `label_arriving_away_frames` | 0 | 91 → **0** | 0 | 0 | 754 → **0** | 603 → **0** | 0 |
| `label_arriving_climb_frames` | 0 | 579 → **0** | 0 | 0 | 664 → **0** | 0 | 0 |
| `label_base_away_frames` | 16 → **0** | 10 → **0** | 0 | 0 | 357 → **0** | 0 | 16 → **0** |
| `label_departing_in_frames` | 0 | 636 → **0** | 0 | 0 | 355 → **0** | 0 | 0 |
| `label_departing_unseen_frames` | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `label_flicker` | 5 | 3 | 0 | 5 → **4** | 9 | 1 | 5 |
| `label_flight_on_ground_frames` | 0 | 36 → **0** | 0 | 0 | 65 → **0** | 0 | 0 |
| `landing_speed_jumps` | 1 → **0** | 2 → **0** | 1 → **0** | 0 | 2 → **1** | 0 | 0 |
| `line_swing_frames` | 9 → **0** | 191 → **0** | 0 | 11 → **0** | 528 → **0** | 0 | 0 |
| `low_bank_landing_frames` | 0 | 0 | 0 | 9 → **0** | 21 | 0 | 0 |
| `m3_hidden_runway_consistent` | 1 | 0 | 0 | 1 → **0** | 1 | 0 | 0 |
| `off_pavement_moving_frames` | 16 | 6 → **7** | 0 | 2 | 38 → **15** | 0 | 16 |
| `parked_driven_through` | 0 | 1 → **0** | 0 | 0 | 1 → **0** | 0 | 0 |
| `planted_round9` | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `roll_turn_samples` | 0 | 0 | 0 | 2 → **1** | 0 | 0 | 0 |

Failed gates (heli / pat / night / weekday / weekend / od3s / od3p): on the 112 old gates 15 / 16 / 10 / 19 / 24 / 5 / 10 before round 9, 15 / 16 / 10 / 19 / 23 / 5 / 9 in the state that the independent reader measured, **15 / 15 / 9 / 17 / 23 / 5 / 9** now; on all 121 gates 18 / 23 / 10 / 21 / 31 / 6 / 12 before and
**15 / 15 / 9 / 17 / 23 / 5 / 9** now. The nine new gates are 0 in every window, and the harness finds the old faults: on the engine before round 9 they are not 0 in 22 cells of the table, in six of the seven windows.

After the second look (T-189, T-190; the table holds its values) **15 / 14 / 8 / 17 / 22 / 5 / 9** of 124 gates fail, measured with the wheels of all nine library types (19.1; they alone had brought the weekend window from 23 to 21). The weekend's one more is the new gate `landing_speed_jumps`, on the first of the two landings that 20.1
names. Between the first repairs of this round and T-189 that gate stood at 3 / 5 / 1 / 0 / 3 / 0 / 2, and `label_departing_unseen_frames` at 85 frames in the weekend window.

**Rises** against the engine before round 9, every one:

- `ground_wag_episodes` weekend 9 → 11: the way round the parked jet turns out and back inside the gate's 8 s, two wags. In the pat window the same detour takes two away (17 → 15).
- `grass_route_frames` and `off_pavement_moving_frames` pat 6 → 7: one main wheel for one frame at the end of the detour. In the weekend window the detour had raised both to 82; T-180 is cured there, and the 29 frames of an older corner of the same kind are 15 now.
- `ground_fast_roll_frames` pat 5 → 13: a touch-and-go between two reports on the runway, drawn at 48 to 49 kt as they give it. The wheels touch at the same place as before and half a knot faster, so the roll stays above the gate's speed for 0.8 s longer.
- `ground_fast_roll_frames` weekend 2 → 6, with T-189: a touch-and-go that must reach the 68 kt of its next report on the runway. It touches down at 58 kt now instead of 69 and rolls no more slowly than 37 instead of 28; its run up to the 68 kt is above the gate's speed for 8.5 s instead of 8.2. One of the frames is a jet's
  roll-out, longer by a tenth of a second.
- `ground_slow_fast_roll` pat 15 → 16, with T-189: one second more of a roll at 40 kt whose approach, 27 ft high at its last report, no longer speeds up and brakes again.
- `handover_rate_frames` weekday 16 → 19: the three frames in which the take-off that was hidden (T-004) goes over to the reports, which turn harder than the plan did.

`ground_pos_step_frames` fell in three windows with the helicopters' new way to the ground (the one frame left in the heli window is another one, 0.2 m at walking pace). `bank_reversal_episodes` and `low_bank_landing_frames` fell with the shallow lines, `m3_hidden_runway_consistent` with the take-off
that is drawn now, `air_float_runway_frames` and `air_substall_samples` in the pat window with the straighter approaches.

**At 60 s of lookahead**, weekend, pat and weekday windows only: 25 / 15 / 19 of the 121 gates fail, and the nine new ones are 0 there too. The take-off of T-004 stays hidden there: forced plans are for recordings with 120 s (`docs/PLAN.md` 6b (c)). The second pass of the planner costs the
app no visible stop: with the plans built ahead in slices, as the app does, the longest step of the engine in the weekday window is 115 ms, the only one over 100.

Looked at: the turn of T-180 from above, before and after (`tools/traffic/shoot.mjs --cases`). Before, the nose hangs over the grass; after, the jet crosses the apron and joins the line. And the take-off of T-004 at four places from the roll to about 170 ft: wheels on the runway in the roll, a straight climb after the lift-off (350 m
from the start of the roll), then the turn away to the right, banked to the side of the turn. No picture is committed, every one shows an instant of a recording.

### 20.4 Left open

- **Every window still fails** the harness: the gates of the table that are not 0, and those of 18.3 that no item of this round touched.
- A body close behind its target points a few degrees behind its way in a turn, 9 at the most seen here: its heading is the mean from 6 m behind it to the end of its trail, 1 m ahead (`ctlGround`, `trailHdg`). At one narrow taxiway corner that leaves the nose wheel of a long aircraft up
  to half a metre beside the pavement for 1.5 s (the 15 frames of the weekend window). A cure turns the nose of every taxiing aircraft a little and belongs to a round of its own.
- A helicopter in the air that speeds up at the end of a hole lies up to 24 m apart at 10 and at 30 frames a second for 5 to 20 s, on the same way. Its stops do not.
- The frame rate still decides two fixed-wing cases on the ground, before this round too. Weekend window: a single stands at another heading at its run-up place (up to 93 degrees apart, 2,387 of 309,302 samples by more than 10) and is given another way to its line-up, up to 122 m apart.
  Pat window: a single stands 17 to 26 degrees apart for about two minutes, then turns differently, 3.2 m apart at the most (1,339 of 218,639 samples). The weekday window, the one that 18.3 compared, still has none in 199,866.
- The two take-offs that no plan fits (T-004, Q-016) and the choice between a turn on the spot and one curve (T-178) are as they were.
- Found by the reader and left for later, all older than this round: live mode with gaps of about 46 s between two reports predicts a take-off in the opposite direction after a landing (T-183), helicopters that leave a hover backwards (T-184), a touch-and-go that brakes to 7 kt although the next
  report says 43 (T-185). T-189 does not cure it. In the weekday window one more fell from 7.7 to 5.5 kt with the repair of T-182 and is still there; in the heli and weekend windows three are 4 to 9 kt faster at their slowest now.
- Between two reports in the air the drawn speed still changes by more than 10 kt within 6 s on some ways (T-192). One of the two landings that T-189 leaves begins with such a way.
- **Not run after the repairs of 20.5**: live mode, a real phone, the films; at 60 s of lookahead the heli, night and film windows, and none since T-189.

### 20.5 Independent recheck, and what it changed

A second reader measured the first state of this round on frozen copies of the engine, with recordings and rules of its own, at 120 s of lookahead in all seven windows and at 60 s in three. The repairs of T-173, T-174 (between two reports in the air), T-176 and T-180 hold. It had eight findings, and
each of them was right:

| Finding | What became of it |
|---|---|
| One hidden take-off does not need more bank than the rule allows; the reason given here was false | the text is corrected, and the take-off is drawn, inside every limit (T-004, 20.1) |
| 'Arriving' on aircraft that fly away from the field, 'Departing' on aircraft that fly in; the new gates do not look for it | repaired, with a gate for each direction (T-181, 20.1) |
| The swing of T-174 is left in planned landings, and no gate reads them above 200 ft | repaired, and `line_swing_frames` reads them now (T-182, 20.1) |
| The repair of T-175 writes a wrong 'Departing' on an overflight | gone with the rule of T-181 |
| A second fixed-wing case depends on the frame rate | named in 20.4 |
| Two of the new gates read something of the engine | said in 20.2 |
| The cost of the planned paths was that of an earlier version | corrected in 20.1 |
| The heading and the last line of 18.6 were out of date | corrected |

The reader's own rules on the engine as it is now, all seven windows, before → after these repairs: seven → **none** planned landings on a runway's line with more than 15 degrees of bank that no report asks for; the seconds of wrong labels stand in 20.1.

**A second look** at the repaired state, by the same reader with fresh recordings of all seven windows, found that the repairs hold, and four things more:

| Finding | What became of it |
|---|---|
| Planned landings change their speed too hard in the last seconds before the wheels touch, 15 of 81 by more than 8 kt within 6 s; the repair of T-182 had doubled their number, and no gate counts it | repaired, with a gate (T-189, 20.1): 2 are left, each with its reason |
| An overflight that climbs toward the field reads 'Departing' | repaired, with a gate (T-190, 20.1) |
| The reason given for the hidden light single still named a bound that was too high | the text says now what blocks it (20.1) |
| 16.7 and the last line of 18.6 did not say what had changed since | corrected |

## 21. Round 10: the engine on the measured airport (2026-12-25)

The airport phase brings measured ground, a measured pavement, new buildings, 286 parking places and moved taxi lines (`docs/phase4_design.md`). It may be switched on when the rules of its section 4.4 hold. On the engine of
round 9 they did not: on the new site gates rose from 0 in six of the seven windows, and the park events were not the same in two. This round found the causes. None of them lies in the new data. Each is a place where the engine decided by a
hair, and the new data only tipped it: a metre in the height of the runway, a taxi line moved by a metre, an arrival half a second later. No gate and no limit was changed. Every repair works on both sites.
Changed: `js/live/traffic.js`, `js/live/motion.js`, `tools/traffic/replay_engine.mjs` (three more gates). Every place drawn between two reports is inferred, as before, and so is every limit named here.

### 21.1 Causes and repairs

| What was seen on the new site | Cause | Repair |
|---|---|---|
| A landing reads 'Take-off roll' for some seconds (T-186), also at 65 kt | The scatter of the last reports of a roll-out makes the drawn body slow down too much and gain 1 to 4 m/s again. More than 1.0 m/s read as a take-off, 0.4 m/s did not | The reports after it decide (`fliesOn()`): if they are at taxi speed before one of them is in the air, the roll never becomes a take-off roll, and a body that follows its reports does not speed up on it. 26 s of the wrong label are gone, and the speed of these two roll-outs only falls |
| A light single slows to 14 kt after its landing, gains 4 kt and reads 'Take-off roll' for 2 s (weekday window, both sites; found by the check, 21.6; older than this round) | The landing lies between two reports, and the plan has more time than its braking takes. It slows below the 18 kt of the next report and rolls up to them. A plan called every part that gains speed a take-off roll, and the label believed the plan before the reports | On such a part the reports decide too: it reads 'Taxiing on the runway' unless one of them flies on. The gain itself stays, it is what the next report asks for |
| An aircraft turns 38 degrees where it stops, at a run-up place | Its way in ends at the first report of the stand, its rest pose is the middle of all of them, up to 1.5 m away. A body that had stopped was locked and stood; one that came half a second later, still at 0.3 m/s, turned round for the last metre | A body that rolls out below 1.5 m/s when its target comes to rest beside or behind it, within the 3 m of the rest lock, brakes along its nose and stays there |
| The first seconds after a take-off plan hands over to the reports change speed faster than 1.2 m/s2 | A climb-out flown faster than the reported speed lost the difference in its last 2 s, at 1.5 m/s2, still climbing | It loses it at 1.0 m/s2 as far as the time allows (`CLIMB_DEC`), and so does the body in the first 30 s after a lift-off, unless its target slows down faster |
| A light single flies at 50 kt after its take-off, below its stall speed | A plan that is drawn anew to turn onto the first report one way (`easeJoin()`) lost the ramp to the reported speed at its end, arrived 6 kt too fast and gave the distance back afterwards | It keeps the ramp |
| Two aircraft turn through 175 and 200 degrees within a few metres to set off; one of them slides sideways | They had stood since before the first report, without a heading. The engine turned them toward the nearest taxi line, and that line changed | They face the way they leave by, where the reports already received show it. Both drive straight off now, on both sites |
| An aircraft drives past its place and comes back to it | The taxi lines join that ramp on one side only, and a parked aircraft stood in the way | `cutBack()`: it leaves the lines sooner, by one or two straight legs across the open apron that hold to the rules of `pathOk()`, and only where the way led past its end and back |
| A wheel stands over the edge of a taxiway for two minutes, and the way on from there begins with a jump | Past its last report the aircraft rolled out until its middle left the pavement, not its wheels | The stop, and the place of a report beside the pavement, keep pavement under half a track and 0.3 m in eight directions (`wheelsOn()`) |
| Two and one park events more | On a taxi lane an aircraft counted as parked within 15 m of a hangar, which between two rows of T-hangars is everywhere, and its mapped edge decided for one that fell silent beside the line | At a hangar's door means within 8 m. Where the signal ends on a lane between the hangars the aircraft has been left there, on the lane's line or beside it |
| A climbing single loses 5 m/s for half a second | At a report the path takes the reported velocity or, where the two are far apart, that of the chord. 0.1 m in the place of the report, from the height of the ground under it, changed the choice | The one goes over into the other between 0.85 and 1.15 of the limit |
| A single that waits at its hold for eight minutes walks round its place and turns through 200 degrees | The direction it stands in was looked for in the last six reports only. Later it was taken from the nearest taxi line, 120, 217 and 213 degrees from one stand to the next, and a scattered report "ahead" of it moved it 13 m | A stand that begins within the reported position error of the last one, with no moving report between, keeps its direction |
| An aircraft turns round on a radius of 4 m at 2 kt, one second before a report that has it at 6 kt | The way was laid with the tightest turn that fits | The last turn of a way is as wide as the reported speed after it asks for (`TAXI_LAT_G`, at most 1.5 times the usual radius) where there is room; the tight one is the second choice |
| A single in front of the runway creeps 3 m in a minute, turns 34 degrees toward its way on, back, and there again | A hop of a few metres across a gap was drawn as one slow line when the report after it was faster than 2.5 m/s | It is a hop like the others: the aircraft stands until it moves |
| A light single lifts off at 0.8 times the speed of its plan | The plan rolled at 3.1 m/s2, the body at no more than 2.5 | No plan rolls harder than the body can follow |
| An aircraft comes to the first report after its take-off 16 kt too slow and makes it up at 3 m/s2 | Its steady climb speed came out 0.1 m/s below its lift-off speed, and for that case the plan had no ramp to the reported speed at its end | The ramp stays; the speed eases down slowly before it |
| 'Take-off roll' for a second on an aircraft that taxies, and on one that rolls onto the runway faster than its roll begins | The way out of sight of a take-off that cannot be drawn read as a roll. The label looked back one second | It reads 'Taxiing' below taxi speed. The label also looks back two seconds |
| Aircraft whose signal ends on a taxi lane between the tie-downs stand there, across the painted lines, to the end of the hour (found by the check, 21.6; both sites, older than this round) | A silent aircraft was drawn where it was last heard. It did not stay there. In all recorded hours 44 silences of more than 2.5 minutes begin on such a lane, and none of the aircraft was heard again at the same place. The three that were silent for less than 10 minutes had taxied on; of the other 41, 20 stood on a tie-down within 15 m when heard again [obs] | `handBack()`: 5 minutes after its last report (10 until 2026-12-26, 21.7) the aircraft is turned slowly and pushed back, tail first all the way, at 0.45 m/s, on one curve that ends on a free tie-down that fits, at most 13 m away. It reads 'Being repositioned', marked inferred. Of several places it takes the one that needs the least time: the right one in 12 of the 20 recorded cases, the nearest one in 3 [obs]. Where none fits, or the way is not clear, it stays. An aircraft that counted as parked at such a place already, but stands up to 7.5 m beside it on the lane, is pushed onto that place too (2026-12-26: one more in the weekend window, no gate changes). Heard again, it drives on from where it is drawn, and gives the place back |
| 'Low pass' for 0.1 to 0.6 s in front of 'Landing roll'; 'Stopped' or 'Parked' for half a second as an aircraft sets off | The body still holds off a few feet up when the reports roll already. The label for standing came 3 s after the stop, when the aircraft was about to go | On its final it stays 'Final'. No standing label begins on a body whose target moves |

A standing label ('Engine run-up') also came back for half a second on an aircraft that had turned and was driving off; it now waits until the aircraft stands again.

So 'Take-off roll' stands on no roll-out whose reports do not fly on. A roll-out can still gain speed: inside a plan, as in the second row, and where its reports do (one in the pat window rolls down the runway from 18 to 34 kt; it reads 'Taxiing on the runway').

### 21.2 New gates (limit 0; 127 in all: 121, the three of T-189 and T-190 in 20.2, and these three)

- `label_takeoff_rollout_frames`: 'Take-off roll' shown on a body that came down from the air and then stood or left the runway without having left the ground again. `label_takeoff_slow` saw 2 s of the 26, because the rest of it was faster than half the lift-off speed. The gate first counted down to 7.7 m/s only
  and stood at 0 for the single of the second row; as it is now it counts 21 frames there on the engine before that repair, and 0 in every window since.
- `pushed_back_faults`: the faults of an aircraft that is pushed back from a lane: less than 5 minutes after its last report (10 until 2026-12-26), without the label 'Being repositioned', faster than 0.6 m/s, across its own axis, with a wheel off the pavement, into another aircraft, or not onto a free tie-down in its direction.
  The harness also names, without a limit, how many silent aircraft stand on the line of a lane for longer than 12 minutes (`silent_on_lane`).
- `planted_round10`: both rules count a planted case and pass a sound one.

### 21.3 Results

Strict harness, 127 gates with the limit 0, 120 s of lookahead, all seven windows, the state after the repairs of 21.6. Old site and new site ran with the same `traffic.js`, on the same day and from frozen copies.

| Window | Round 9, old site | This engine, old site | This engine, new site | Gates that rise from the old to the new site | `off_pavement_moving` | Park events matched to a place, of all |
|---|---|---|---|---|---|---|
| heli | 15 | 15 | **14** | `route_runway_stop_frames` 2 → 4, `stop_surge_episodes` 4 → 5 | 16 → 0 | 9 → 8, of 23 |
| pat | 15 | 14 | **12** | `ground_wag_episodes` 13 → 16 | 7 → 0 | 6 → 7, of 10 |
| night | 9 | 6 | **6** | none | 0 → 0 | 0 → 0, of 1 |
| weekday | 17 | 16 | **12** | `air_substall_samples` 4 → 5, `label_flicker` 3 → 4, `ground_wag_episodes` 6 → 9, `spot_turn_episodes` 5 → 6 | 2 → 0 | 8 → 8, of 11 |
| weekend | 23 | 21 | **20** | `low_bank_landing_frames` 21 → 25, `forced_low_bank_frames` 27 → 30, `ground_wag_episodes` 9 → 14 | 0 → 0 | 19 → 17, of 28 |
| od3s | 5 | 4 | **3** | none | 0 → 0 | 7 → 7, of 7 |
| od3p | 9 | 9 | **8** | `route_runway_stop_frames` 2 → 3, `ground_wag_episodes` 1 → 2 | 16 → 0 | 4 → 4, of 9 |
| all | 93 | 85 | **75** | | | |

The new gates stand at 0 everywhere. The events are the same on both sites in every window: landings, take-offs, touch-and-goes, lift-offs, touch-downs, low passes, run-ups, park and hangar events, by number and one by one in time. `in_building_frames` is the same (7 in the weekend window, 0 elsewhere),
no teleport and no helicopter inside a building anywhere.

Every rise and its cause. None is larger than 5 counts:

- `ground_wag_episodes` (the nose turns 10 degrees one way and 10 back within a few seconds): the ways follow other lines now, and these bend at the mouths of the ramps, where a line leaves a stand and where a turn onto the parallel taxiway is followed by its curve. Each added case was looked at: one bend each way, driven once, at 1 to 9 m/s, some of it in the
  reports themselves, but for three. A light single at the mouth of a ramp (pat) goes through a small S at 3.4 kt: its nose turns from 88 to 75 degrees, back to 78 and on to 44. The gate counts it three times within 3 s, on the old site once; the bend lies between two reports 4 m apart, each off by a metre or
  so. A light jet (weekday) is turned at rest 37 degrees past the way it then takes (21.5). And a single in the weekend window takes its way between the tie-down rows, at up to 24 kt, because the lane is free since the silent aircraft on it has been pushed back; before, it went round by the taxiway (two counts; too fast for a
  lane, as other inferred ways on the aprons are).
  Two of them belong to one long aircraft that `js/live/ground.js` moves aside by up to 0.9 m in a turn, because its outer wheel would leave the asphalt; on the old site it left it.
- `low_bank_landing_frames`, `forced_low_bank_frames` (weekend): the same landing and the same take-off, with the same bank at the same place, a few tenths of a second longer below the height at which the rule asks. The landing leads to a runway that lies lower by
  measurement, so it comes in 3 m lower; the ground beside the runway under the take-off lies 1.7 m higher than the old plane.
- `route_runway_stop_frames` (heli, od3p): the same stop at a runway's edge, and in the heli window a second one, 0.2 s long: the last report before the runway lies inside the strip on the measured pavement, and the aircraft waits where it was heard.
- `stop_surge_episodes` (heli): a stop that is in the reports.
- `air_substall_samples` (weekday): the last second of one hold-off, with the wheels 0.3 ft up. The runway lies 0.45 m lower there, so they touch half a second later.
- `spot_turn_episodes` (weekday): two are new and one of the old site is gone. A single leaves its run-up place in one tight curve, rolling; on the old site it first turned slowly where it stood. The other is the light jet: it turns through 93 degrees on the spot at its place in 12 s and then swings back by 37; on the old site it drove straight off.
- `label_flicker` (weekday): 'Taxiing on the runway' for 0.8 s where a way out clips the runway's edge.

**Height noise.** With a smooth noise of up to 3 cm on the ground (a 5 m grid) the weekend and pat windows give the same number for every gate. An earlier state of this round gave the same for the weekday window.

### 21.4 The rules of `docs/phase4_design.md` 4.4

| Rule | Held |
|---|---|
| 1. No window has more failed gates than on the old site; a gate at 0 stays at 0 | yes, in all seven |
| 2. Every rise explained; none above 20 % and above 5 counts | yes (21.3) |
| 3. The same events | yes. In the weekend window two park events fewer match a place, in the heli window one fewer, in the pat window one more: these places lie elsewhere or are gone |
| 4. Buildings, teleports, helicopters in buildings | yes, nothing higher |
| 5. `off_pavement_moving` | 0 on the new site in all seven windows, so there was no new cell to look at |

The site was switched on with this engine. The numbers hold for the state of the data on the evening of 2026-12-25 (taxi graph `6346a383`, airport `c0723382`, buildings `9151282b`, md5). While this round ran, the taxi lines and `js/live/ground.js` changed more than once, and each time a gate or two left 0, in new places. Most of the causes in the second half of 21.1 were found that way.
After any further change of the taxi lines, the pavement, the parking places or `js/live/ground.js` the seven windows have to run again.

### 21.5 Left open

- On the old site one way in the weekday window still turns through 200 degrees within 15 m (T-178); on the new site none does, in any window, at 120 s of lookahead.
- **At 60 s of lookahead**, the relay's default for a recording, three gates leave 0 on the new site: `side_slip_episodes` and `handover_vs_episodes` 0 → 1 (weekend), `pirouette_episodes` 0 → 1 (pat); 24 and 13 gates fail there, 23 and 14 on the old site. All three are the same motion on both sites and cross the limit by a hair:
  a slip of 46 degrees lasts 0.5 instead of 0.4 s, the climb after a take-off plan spans 1,004 instead of about 950 ft/min in the seconds after it (limit 1,000), and an aircraft that leaves its stand turns through 206 instead of 193 degrees. Left open. Measured before `handBack()`; the other five windows were not run with the shorter lookahead.
- Silent aircraft on a lane: those between the hangars, on the taxiways and on ramps without tie-downs stay where they were heard, there is no place within 13 m. Seven of them stand on the line for longer than 12 minutes (4 in the weekend window, 2 in heli, 1 in pat). Which of several places a pushed aircraft gets is a guess, right in 12 of 20 recorded cases.
- A lane that is free again is used by the inferred ways of others, too fast for a lane (up to 24 kt, 21.3). That is the old item on driving above 15 kt on aprons.
- `label_flicker`, `handover_rate_frames` and `ground_wag_episodes` are above 0 on both sites and stay on the list.
- The slow turn at rest before a planned way begins (the start turn in `profiled()`) takes the direction of its first 4 metres. Where the way bends at once the nose comes back by up to 37 degrees: the light jet of 21.3.
- `js/live/ground.js`, not changed here: its shift onto the pavement ahead of the last report is dropped at that report. The body then steps back by up to 1 m and may turn on the spot for it.

### 21.6 Independent check of the switched state, and what it changed

Another reader measured the switched state on frozen copies, with recordings and rules of its own, on both sites, all seven windows at 120 s and two at 60 s of lookahead. It found no reason against the switch, and five things to repair:

| Finding | What became of it |
|---|---|
| "A roll-out never reads 'Take-off roll' and never speeds up" is not true: one light single reads it for 2 s, and the new gate cannot see it | right, on both sites, and older than this round. Repaired at its cause, the gate counts to the end of the roll-out, the sentence is corrected (21.1, 21.2). With this repair alone every drawn place, heading and speed of the seven windows is the same as before to the last digit; the label of those 21 frames is the only difference |
| 19 silent aircraft stand across a taxi lane or taxiway line | right; 17 without the two that the od3p window repeats. Eight stand between free tie-downs. One of them only pauses and is heard again; the other seven are pushed back now (`handBack()`, 21.1), five of them on the old site too. No fault by the new gate, and every other gate of the seven windows keeps its number but one (two wags, 21.3). Looked at in the app: the aircraft turns, a tug with a tow bar pushes it back, it stands on its tee and is tied down, and the card says 'Being repositioned', inferred. One aircraft whose signal ended while it still rolled counts as parked now, so the pat window has a park event more, on both sites |
| The number of gates is wrong in several places, and table 21.3 was not the state that was switched on | right; the table above is the final state |
| Two explanations in 21.3 do not cover every case | right; both cases are named now. The jet's turn is not made by `nextMove()`, but by the start of the planned way |
| At 60 s of lookahead three gates leave 0 | right; measured again and named in 21.5. The hand-over is a climb rate 5 per cent above the same one on the old site |

### 21.7 The final airport (2026-12-26)

All seven windows once more on the airport as repaired after its reviews (pavement, buildings, signs), with the push-back of 21.1 for an aircraft that already counts as parked beside its place. Failed gates of 127, heli / pat / night / weekday / weekend / od3s / od3p:
14 / 12 / 6 / 13 / 20 / 3 / 8, 76 in all. Six windows fail the same gates as in 21.3. In the weekday window `doubleback_episodes` counts one: a light single leaves a run-up pad, turns left by 114 degrees onto the runway and so comes to lie 16 m behind its farthest
point (limit 15; it was 12.9 m before a notch in the pavement there was closed). It does not drive back. The rule stays as it is and the count is accepted. Eight aircraft are pushed back from a lane, without a fault; six silent ones stay on the line of a lane or taxiway, 28 m or
more from any place.

**The wait before a push (`HAND_WAIT_S`) is 5 minutes now, not 10.** An aircraft that waits for its push stands across the lane, plain in the Tower view.
The recorded silences that begin on such a lane, 44 in all [obs]: one is shorter than the new wait, two lie between the new and the old one, 41 are longer than both. In those three the aircraft taxied on; none of the 41 was heard again at its place. So the new wait is too short for two aircraft in 43:
such an aircraft is pushed back and drives on from the tie-down when it is heard again. One of the nine pushed now in all windows together is such a case; it shows no fault.
All seven windows were run once more with the new wait: every number of all 127 gates is the same as before. The frozen instant that the page offers falls into such a wait and still shows one aircraft on a lane of the Green Ramp, where it was last heard; that is what was recorded, and it stays.
