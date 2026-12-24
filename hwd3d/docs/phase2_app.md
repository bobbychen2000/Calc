# Phase 2 — P4 app shell, UI, harness, integration

Written 2026-11-13 by P4. Contract: `docs/phase2_fork_map.md` §2.10 (and §2.1–2.9 for what P4 consumes). P4 forked
sfo3d's live page, entry, app, UI, controls, about, ATC, stats and the test harness, and integrated P2's world and P3's
traffic through their contracts. P4 edits only its own files (FILE OWNERSHIP in the brief); where a contract was broken,
the problem is written up in §5 "Integration issues" and worked around in P4 files only. Nothing in `sfo3d/` or `pc12/`
was changed and nothing was committed.

Labels: **[obs]** measured/read here; **[inf]** a design choice.

## 1. Files (all P4-owned)

| File | What it is |
|---|---|
| `live.html` | Forked from sfo3d/live.html. The page: `#app`, `live.css`, the `js/live/entry.js` module. No Google Fonts (system font stack: works offline and in a sandboxed artifact, sends no third-party request). No three.js import map (hwd3d forks the `live.html` path only, fork map §0). |
| `live.css` | Forked from sfo3d/live.css. The dark glass HUD, the desktop side panel / phone bottom sheet, the card and popovers. Changed: the category colours of P3's `category()` (hwd_air blue, hwd_ground green, heli violet, overflight grey, vehicle amber), five list tabs, two panel status lines, the `inf` / `obs` / `type only` tags, the ATC pill tower state, the About sheet as a bottom sheet on phones. |
| `js/live/entry.js` | Mode select, relay detection (`api/ping` → `{hwdlive:1}`), the in-page replay shim (P1), the snapshot pack loader, the taxi graph, `startApp`. Sets `window.__hwdReady` / `__hwdError`. |
| `js/live/app.js` | Boot, render loop, the three feeds (live / replay / snapshot), the environment glue, the five named views, picking, the clocks, the UI glue, `window.HWD` + `HWD.qa`. |
| `js/live/controls.js` | `CameraRig`: touch orbit/pan/zoom/tilt, follow/chase, the tower eye, retuned near/split/far for a 2-km field (ground height from `site.groundY`). |
| `js/live/ui.js` | The DOM UI: top bar, view buttons, flight panel (tabs, phase line, runway line, search), the detail card (D1: names from `tr.ident` only; opaque ids, never a key), 3-D labels, the About / statistics / ATC sheets. |
| `js/live/about.js` | The About panel and the footer credit line; `NOTICES` is the ATTRIBUTION "Notices to show in the app" block verbatim, plus adsb.fi / weather / NAIP / LiveATC lines. |
| `js/live/atc.js` | The ATC link-out (D2): the LiveATC KHWD search link, the tower state at the scene time, tower hours, the NASR frequency table. No embedded audio, no synthetic voice. |
| `js/live/stats.js` | Airfield statistics from P3's `TrafficEvent`s at display time: movements per runway end, touch-and-goes and the circuit interval, helicopters, tower-closed operations; the phase-count status line. |
| `livetest.mjs` | The harness: a static server (never serving `refs/cache/local`), P1's relay spawned in replay mode on a free port 8700–8799 (or an external relay, or a pack-backed mock, or none → the app's shim fallback), headless Chromium, console-error capture, screenshots to `out/phase2/app_*.png`. |
| `jobs/views.mjs`, `smoke.mjs`, `relaycheck.mjs` | The QA jobs (named views + card + sheets; a quick smoke; the end-to-end relay check). |
| `package.json` | Playwright only (no three, no esbuild). |

## 2. Modes

- **live** — the relay's merged stream (`StreamFeed`, SSE deltas). The display delay starts from the relay's poll period
  (`ping.poll.adsblol_s`, ≥ 6.5 s, or 2 s with adsb.fi) and adapts to the report ages. METAR every 60 s.
- **replay** — the relay's own `--replay`, or P1's in-page shim (`out/replay/replay_shim.js installReplay`, imported
  before `detectRelay` so the app runs its live code path). The display runs `features.replay.lookahead_s` (60 s) behind
  with the delay fixed; the stream opens with `?history = lookahead_s + 5 s`.
- **snapshot** — one instant `S` of P1's pack, for the future artifact. The app runs the engine over the `PRE_S` (600 s)
  before `S` on the pack's own field-delta events (the live code path: `parsePayload → ingest → update → physics`), then
  freezes the engine clock at `S + lookahead_s`, so `S` is drawn between real fixes. Only rotors and lights then move.

The app auto-detects: `?mode=live` with no relay falls back to the shim and shows the recorded replay.

## 3. What the UI shows (brief requirements → where)

- **Phone-first touch** — `controls.js`: one finger pans, two pinch-zoom/twist/tilt, tap selects; inertia; follow/chase.
  Verified at 390 × 844 (`app_*_phone.png`).
- **Aircraft picking + info card** — `app.js tap()` projects each track with the near-range view-projection; the card
  (`ui.renderCard`) shows registration / type / model / operator / phase / parking spot / runway / tower / altitude MSL
  and height above the field (§9) / speed / data age. **LADD/PIA → type only** (the card says "Identity withheld", the rows say "withheld").
- **Follow-aircraft camera** — `rig.setFollow`; the card's Follow / Chase buttons.
- **Named views** — Overview, Tower (the cab eye from `site.anchors.tower`; a lens of 36 degrees, 28 on an upright phone, set again when the phone is turned), Green Ramp, West Hangars, 28L Final (behind
  an aircraft on the NASR 4.0° VASI path). `HWD.qa.view(name)`.
- **Compact status line (traffic by phase)** — `stats.js phaseCounts` / `statusLine`, always visible in the panel
  (`#phaseline`), e.g. "3 pattern · 1 runway · 1 taxi · 3 parked · 2 heli". A second line is the runway movements.
- **About / credits** — `about.js`: every notice from the block "Notices to show in the app" of `docs/ATTRIBUTION.md`, word for word, plus adsb.fi (only while used), weather and
  NAIP credits.
- **ATC link-out (D2) with tower hours** — `atc.js`: the tower state now/at the scene time, hours 07:00–21:00 local,
  CTAF 120.2 when closed, the NASR frequency table, and a single link to `https://www.liveatc.net/search/?icao=KHWD`.

## 4. Harness and what was run (2026-11-13, SwiftShader, this machine)

Every image below was looked at (Read tool) before this was written.

- **`jobs/views.mjs`**, desktop 1280 × 720 and phone 390 × 844 @ DPR 1, through P1's shim (`?mode=replay`, the
  artifact's cold start, which draws aircraft within ~5 s): ready in ~2.4 s; **0 console errors / warnings** both
  devices; world `terrain 166,044 tris / map 3994×2427 @ 0.5 m / NAIP 1m2 fit residual 0.007 m`. Shots:
  `overview, tower, green, west, final28l` (clean 3-D, fast framebuffer read), `card`, `follow`, `about`, `atc`,
  `stats` (full HUD).
  - **D1 in the UI**: a locally-built **full-ident** pack (gitignored, then deleted; the committed default is
    type-only) with 27 tracks in view: **2 masked** (business jets; their types are not named here, fix round 1: a type plus a named hour of a flagged aircraft is not repeated in committed docs) leaked nothing (reg/callsign/operator null, label = the
    type designator); **23 of 25 unmasked carried real identity** (positive control: registration, callsign and operator shown for
    unflagged airline and GA tracks; the identities are not repeated here, default D1); **no hex key reached the DOM** (`keyInDom: false`). On the committed type-only
    pack all 25 tracks are masked and type-only.
- **`jobs/smoke.mjs`**, snapshot mode: 14 aircraft drawn, 63 events over the 10-min pre-roll, runway line
  "28L ↑1 ↓3 T&G 2 · 28R ↑1 ↓1 T&G 1", 0 errors.
- **`jobs/relaycheck.mjs`**, end-to-end against `hwd_live_server.py --replay` (spawned): the app detects the relay
  (`hwdlive:1`), and after the fresh relay's cold start (I2 below) draws 9 aircraft, classifies them, and advances the
  relay seq; 0 console errors.

What the renders show: the NAIP ground and the airfield read correctly; tie-down tees and taxiway centrelines on the
Green Ramp; the tower eye over the hangars; placeholders taxiing and in the pattern on pavement; 3-D labels (type +
phase/altitude); the card, About, statistics and ATC sheets legible on both desktop and phone; the phone portrait view
framed along the runways.

## 5. Integration issues (contracts found imperfect; worked around in P4 files only)

- **I1 — opening-burst fixes dropped as stale (P3 `traffic.js ingest`).** `ingest()` drops a **new** track's fix when
  `recvNow − fix.t > MOVING_LOST_MS` (45 s). The 60-s start-up history (`?history`) has a ~46-s polling hole, so its
  older cluster of fixes is 50–63 s old and was all dropped; the display (60 s behind) then had no fix until it caught
  up, and aircraft appeared only ~58 s after load. **Workaround** (`app.js onData`): a payload whose `now` is more than
  ~3 s old (an opening-burst / catch-up payload) is ingested at **its own send time** (`p.now`) rather than
  `Date.now()`, so those historical fixes are kept, as they would have been had they arrived live. Aircraft now draw
  within ~5 s via the shim. **Request to P3**: accept a new track's fix up to `lookahead_s` old during a history burst
  (e.g. a `ingest(payload, recvNow, {history})` flag, or widen the new-track acceptance window for payloads whose `now`
  is well behind `recvNow`).
- **I2 — a freshly spawned replay relay has no backlog.** `hwd_live_server.py --replay` advances its replay head with
  wall time from spawn, and a new client's display (`lookahead_s` behind) reaches real data only after ~`lookahead_s`
  (~60 s). This is a P1 relay trait, not a P4 bug: the in-page **shim** starts `lookahead_s` into the window and draws
  immediately, so the phone artifact and `?mode=replay` have no cold start; only a fresh `--replay` relay does. The
  harness's `views` job therefore drives through the shim; `relaycheck` waits out the cold start. **Request to P1**:
  start a `--replay` relay's head `lookahead_s` into the window (as the shim does), or pre-fill the history buffer, so a
  first client sees data at once.
- **I3 — tower status / local hour keyed off the engine wall clock (P3 `classifier.js` / `traffic.js`).** The
  classifier stamps each event's `tower` and the phase's tower suffix from `towerStatus(fix.t)`, where `fix.t` is the
  engine (wall) clock. In **replay / snapshot** the depicted scene is at the recording's time of day, which differs, so
  a noon scene was labelled "tower closed (CTAF)" and after-hours counts reflected the real-world run time, not the
  recording. **Workaround** (P4 files): the UI computes the tower state from the **data clock** — the card's Tower row
  and the ATC sheet already use `atc.towerAt(sceneTime)`; `ui.ph()` strips a false "tower closed (CTAF)" suffix when the
  scene tower is open, and `app.js` passes `towerOf(e) = towerStatus(toData(e.t))` into `stats.js` so the
  movement-sheet after-hours count and the per-event tags use the recording's local time. In **live** mode the two
  clocks coincide, so nothing changes. **Request to P3**: pass the data clock (or the per-fix data time) to the
  classifier for tower/local-hour decisions, so the offline `tower` field matches the depicted scene in replay.

None of these required editing P1/P2/P3 files.

## 6. Deviations from the fork map

- The five named views are Overview, Tower, Green Ramp, West Hangars and 28L Final (the fork map listed a longer menu,
  §2.10 `qa.view`; the rest are reachable through `HWD.qa.view`, `spot`, `hold`, `thr`, `aircraft`).
- `HWD.qa.shot()` renders from the renderer's final framebuffer (as P2's dev page does) so the harness avoids
  recompositing the heavy SwiftShader scene with `page.screenshot`; a `qa.pause(on)` stops the rAF loop during QA stills
  so the harness drives frames. The DOM-overlay shots (card, follow, About, ATC, statistics) still use `page.screenshot`.
- One quality level (owner decision OD1): the full-feature, highest-resolution tier only. The `low` tier, `?quality=`
  and the Settings switch were removed in review fix round 1 (`app.js QUALITY` has `high` only); sfo3d's
  dynamic-resolution controller and canvas caps remain.
- The settings "lighting" menu is the data clock's light-mode machine (Scene time / Dawn / Day / Dusk / Night, P2's
  `clock.js`), not sfo3d's fixed UTC presets.

## 7. What was not verified / limits

- Only SwiftShader (software) rendering was exercised; real phone GPUs were not. The low tier keeps the canvas ≤ 1.1 Mpx
  and uses P2's 1 m pavement map / 2.4 m NAIP, but texture memory on a real phone GPU is untested (a P2 note).
- A busy **live** period was not observed (the relay was exercised against the recording and, by P1, for ~22 s at night
  with 4 aircraft). The live adaptive delay (up to 65 s with 6.5–60 s polls) is exercised only through the replay path.
- Every recorded hour is **west flow** (PLAN §3). East-flow views (10L/10R finals, the `28L Final` view's opposite) are
  untested because no east-flow window exists.
- The P4 D1 UI test is strong (masked tracks leak nothing; unmasked carry identity; no key in the DOM) but was run on
  one window; P3's own leak harness covers the engine across both windows.
- (Fixed in review fix round 1.) The card header said "Identity withheld · LADD / PIA" for every masked track, also
  on type-only packs where no aircraft need be enrolled. The record now carries the reason (`_masked` 'd1' /
  'type-only' -> `ident.maskWhy`): 'd1' reads "Identity withheld · LADD / PIA", 'type-only' "Identity not shown in this
  recording".

## 8. Review fix round 1 (2026-11-13), app shell

- **Provenance on the card.** Registration, type and model come from the aggregator's database (readsb / tar1090-db), not
  from the broadcast: the card's source reads "aggregator database (adsb.lol / adsb.fi)" (`adsb_db`); "broadcast" stays
  for callsign, position, altitude, speed, squawk and category. A registration derived from the ICAO address
  (`nNumberFromHex`) is shown only when the type is known, with an "inf" marker. The About bullet says the same.
- **About.** Pack text (`desc`, `src`) is HTML-escaped (`about.js esc`); `?pack=` accepts only same-origin relative paths
  (`entry.js safePack`). The live-data line states the real adsb.lol budget behaviour (fast for the first hour, then
  minutes, then about hourly until the rolling 24 h frees up) and the status pill shows the current poll period from
  `/api/ping` (refreshed every 60 s in live mode). The regional backdrop is credited as a USDA NAIP image-service mosaic
  with undated overviews.
- **Phone.** The icon buttons stay on screen (sticky on the right of the top bar), touch targets are 44 px (the sheet
  grab 34 px tall), the tabs 44 px, the ODbL footer has an opaque backing at 11 px; 3-D labels are clamped to the
  viewport, altitudes cannot print "-0 ft", "unspotted" reads "Parked here … no mapped spot", and the phone overview
  starts closer (1,250 m).
  - *Fix round 2.* The fix-round-1 statement was not true everywhere: the grab was 34 px and other controls were small.
    The view row also ran off the right edge, under the icons. Now:
    - The view buttons wrap onto two rows.
    - The icons, the sheet grab, the stats line (one `#statsbtn` button holding the phase line and the runway line),
      the search field and the card actions are each at least 44 px tall.
    - The credit line and the pop-up sheets moved below the second view row.
  - `jobs/phone_ui.mjs` (new, `MOBILE=1 RELAY=none node livetest.mjs jobs/phone_ui.mjs`) checks every visible button,
    link, input and list row in three states: default, sheet open and card open. Each must be at least 44 × 44 px, in
    the viewport and not covered at its centre (`elementFromPoint`). It exits 1 on any violation.
    - Exempt: the inline credit links (WCAG 2.2 SC 2.5.8 inline exception), controls below the bottom edge (the sheet
      in peek) and the sheet under an open card.
    - Result: 53 controls, 0 violations, 0 console errors (`docs/phase2/phase2_fix2_13_phone_view_row.jpg`).
- **Persistence (D1).** Masked tracks are neither stored nor restored (`hwdlive.parked.v1`); a restored stale track is
  reconciled with a new same-type stationary track within 15 m.
- **Docs / commands.** `CLAUDE.md` and `package.json` bind the plain static server to 127.0.0.1; Phase 2 is "in review".

## 9. Altitude display (round-2 recheck m7, 2026-11-13)

**Problem.** The list, the 3-D labels and the card printed `alt_baro` raw as "N ft". `alt_baro` is the transponder's
*pressure* altitude, referenced to 29.92 inHg (14 CFR 91.217(a)(2), LII copy read 2026-11-13). In the five review windows the KHWD
altimeter setting was 30.06-30.17 inHg, so `alt_baro` read 128-229 ft below the altitude MSL (computed with H below), so aircraft on final showed "Final 28L -150 ft" and helicopters "-100 ft".
The card set this value beside a drawn height from another datum ("Altitude 400 ft · 560 ft AGL"). The value also came
from the newest fix, which in replay is up to 60 s ahead of the drawn position. Over the five review windows, 1,095 of
8,279 airborne fixes within 5 km had a negative raw `alt_baro` [obs, aggregate].

**What is shown now** (`js/live/ui.js altitudeOf / altFor / altCard / altMethod`, `js/live/app.js altCtx / qnhAt`):

- **One value per aircraft.** List row, 3-D label and card read the same number: altitude MSL at the display time,
  rounded to 10 ft. It is refreshed on the list's 1-s tick, before the labels are drawn. On the ground the card says
  "On the ground" and the list and label show no altitude.
- **List and labels:** "1,450 ft". A legend line above the rows says "Altitudes in ft MSL · <method> [inf]".
- **Card:** "Altitude 1,450 ft MSL · 1,400 ft above field". The height above the field is the rounded MSL value minus
  the NASR field elevation (52.1 ft, `data/hwd_airport.json frame.field_elev_ft`), so a reader's own subtraction
  agrees. Within ±10 ft of the field elevation it reads "at field elevation"; lower values read "N ft below field
  elevation". The data line names the method, marked inf, for example "altitude: pressure altitude corrected with the
  KHWD altimeter 30.13 inHg (METAR <local time>), between fixes [inf]". Its tooltip gives the formula and the sources.

**Method** (in order; the first plausible value is used):

1. **baro** (default). The aircraft's altitude is what an altimeter set to the current KHWD altimeter setting A would
   read: `MSL = alt_baro - H(A)`, where `H(p) = (1 - (p / 1013.25 hPa)^0.190284) x 145,366.45 ft`.
   - `H` is the NWS pressure-altitude equation (weather.gov/media/epz/wxcalc/pressureAltitude.pdf, read 2026-11-13) [V].
   - The NWS altimeter-setting equation (weather.gov/media/epz/wxcalc/altimeterSetting.pdf, read 2026-11-13) is the same
     relation solved for A at the station elevation. Rearranged, station elevation = H(P_station) - H(A) [V].
   - There is no temperature correction: this is indicated altitude, not true altitude [inf].
   - The cockpit rule of thumb (1 inHg ≈ 1,000 ft) would add about 8 % (dH/dA at 29.92 is 924 ft per inHg, computed).
   - **Which setting.** A comes from the KHWD report at or before the *scene* time (the data clock: the recording's
     time in replay and snapshot). It must be at most 90 min old (`state.js STALE_MIN`, spec §3.3). The reports are the
     ones the environment already holds: the relay's `/api/metar`, the shim's pack reports, or the snapshot pack's.
   - A QA weather override (`?metar=`, `?wx=`) is not the traffic's weather and is never used for altitudes.
2. **geom** applies when there is no usable report or no `alt_baro`. `MSL = alt_geom + 108.09 ft`, the Phase 1
   calibration of the GNSS height against the NASR runway surfaces (`GEOM_OFF`, n 797, `classifier.js RULES`) [obs
   calibration, inf use]. The legend gives the reason, for example "no KHWD METAR at or before this time" or "the QA
   weather override is not used for altitudes".
3. **drawn** applies when neither fix has a usable value, for example a take-off or landing reconstructed across a
   recorder hole. The engine's drawn height (NAVD 88 ≈ MSL) is shown [inf].

**Between fixes** [inf]:
- At a fix, the value is that fix's report.
- Between two fixes, it is the drawn height plus the report-minus-drawn offset (`report MSL - f.y`). The offset is taken
  at the two fixes around the display time and interpolated in time. The number therefore follows the 3-D picture
  through a hole (flare, reconstructed climb-out) and still equals the reports at the fixes.
- A straight interpolation of the reports printed "110 ft MSL" over an aircraft the engine drew touching down (case C
  below); the anchored value reads "50 ft MSL".

**Plausibility** [inf]: an airborne aircraft is not below the ground under it.
- A value more than 25 ft below that ground (the 25-ft report quantum) falls through to the next method. Causes: an
  encoder outside the 125-ft tolerance, or a fix flagged airborne on the runway.
- A value up to 25 ft below the ground is shown at the ground height.
- Measured over the five windows: 156 of 8,279 airborne fixes within 5 km gave a QNH-corrected value below 0 ft MSL
  [obs, aggregate].

**Agreement of the two methods** (QNH-corrected `alt_baro` minus `alt_geom + 108.09 ft`, fixes with both values within
9 km and below 4,000 ft, METAR ≤ 90 min old; aggregate only, script in the fixer's scratch directory):

| window | n | median | IQR |
|---|---|---|---|
| weekend | 3,199 | +9 ft | −16 to +34 |
| weekday | 2,005 | −2 ft | −52 to +23 |
| heli | 2,127 | −6 ft | −31 to +19 |
| pat | 3,226 | −21 ft | −71 to +4 |
| night | 632 | −37 ft | −37 to −12 |

Single aircraft can differ by more. In the weekend window, case D (a C152) reads about 100 ft below its GNSS height.

**Checked in the app** (`livetest.mjs`, shim, type-only weekend pack, snapshot mode). Desktop 1280×720 and phone
390×844, 0 console errors; every image looked at.

| case | what | before | now (list = label = card) |
|---|---|---|---|
| A | C172 on final 28L | 200 ft (newest fix, 60 s ahead) | 490 ft; card "490 ft MSL · 440 ft above field" |
| B | R22 in flight | 600 ft | 650-660 ft MSL · 600-610 ft above field (it climbs while the snapshot runs) |
| C | BL8 on short final 28R | −150 ft | 50 ft MSL · at field elevation |

- **Replay mode.** The setting is picked up the same way, from the shim's `/api/metar` (A3013, 6 min old).
- **QA override.** With `?metar=…A2992…` all values switch to the geom method. For the same aircraft they are 10-90 ft
  from the baro values (case D: 760 vs 670 ft).
- **Phone UI.** `jobs/phone_ui.mjs`: 52 controls, 0 violations. One fix was needed. With the 44-px grab of fix round 2,
  the card-open peek (56 px) left 9 px of the tab row on screen, which gave five half-visible targets. The card-open
  peek is now 47 px, so only the grab shows.
  - The job samples 0.8 s after selecting. Under SwiftShader the sheet transition had not started 1.8 s after
    selecting and had finished by 4.8 s, so the job may see either end state. The settled state was measured separately: grab 798-842 px, tabs at 844 px (below the edge).

**Not done / limits.**
- No temperature correction (cold-day true altitude is lower).
- No per-aircraft encoder calibration for the baro value: the classifier's per-aircraft geom offset is not applied
  to it.
- A one-second refresh: a 2,000 ft/min climb moves in about 30-ft steps.
- `about.js` (not a file of this task) still says altitudes "are what the aircraft broadcast". It should say that the
  shown altitude is the broadcast pressure altitude corrected with the KHWD altimeter setting.
- Observed in passing, not changed: in snapshot mode, airborne aircraft keep moving and slowing after the engine
  clock is frozen (about 1 kt and 5 m per 10 frames). §2 says only rotors and lights move.


## 10. Review round 3, iteration 2 (2026-11-14): one altitude source, forget horizon

**Altitude (F5).** The baro method of section 9 printed a number that contradicted the 3-D picture: the engine draws the
calibrated GNSS height (alt_geom - GEOM_OFF), the label showed alt_baro with the KHWD altimeter setting, shifted on to the
drawn path between fixes. The recheck measured the two more than 100 ft apart in 11-19 % of the airborne samples within
3 km and an SF50 drawn 23 ft above the runway just after lift-off labelled "40 ft MSL · 10 ft below field elevation".
Now (`js/live/ui.js altitudeOf / altCard / altMethod`):

- **One source.** List, 3-D labels and card show the DRAWN height (D.y, NAVD 88 ~ MSL [inf]). At a fix (within 1.5 s)
  that is the fix's report as the engine reads it (`method` 'geom', or 'baro' = the pressure altitude mapped on to the
  GNSS calibration by the unit's own offset, classifier.js prep); between fixes or in a reconstructed take-off / landing
  it is the drawn path (`method` 'drawn', inf). The data line says which.
- **Never 'below field elevation' for a body drawn airborne.** When the rounded value is at or below the field elevation
  (the 10R end lies 24 ft below it), the card gives the height above the ground under the aircraft ("20 ft above the
  ground", or "just above the ground").
- **The altimeter-equivalent value** (alt_baro - H(A), NWS equations as in section 9, no temperature correction) is kept
  only in the method note's tooltip, with the METAR it used; it is never the headline number.
- **Measured** (the reviewer's scratch probe, 1 Hz, airborne fixed-wing within 3 km): 0 samples labelled below the field
  elevation and 0 whose label differs from the drawn height by > 100 ft, of 10,397 (weekend), 10,518 (pat), 281 (od3s)
  and 1,320 (od3p) samples. In the app (desktop 1280 × 720, snapshot mode on the local od3s pack, RELAY=none): OD3 case S
  1 s after lift-off reads "Altitude 50 ft MSL · just above the ground" (drawn 5 ft above the runway; round 3 read
  "10 ft below field elevation" there) and 3 s later "60 ft MSL · 10 ft above field" (drawn 22 ft up, over a part of 28L
  that lies below the field elevation); the list row and the 3-D label show the same 50 / 60 ft; 0 console errors.
  Both images were looked at (scratch, not committed: the pack is local).
- `about.js` still describes the section-9 method (not changed here; noted for P4).

**Forget horizon (F7).** `js/live/app.js` now passes `onHorizon: (h) => traffic.forgetHorizon(h)` to `StreamFeed` (the
feed fell back to `onForget(absent)`, which marked every silent and parked aircraft LADD / PIA and faded it out on each
relay restart) and exposes the feed as `HWD.feed()`. `jobs/horizon.mjs` (RELAY = a full-ident replay relay; WAIT ms)
reconnects the page's feed with a seq from another relay process and checks: every parked / silent body is kept and
drawn, the silent ones show their type only (`ident.withheld = 'horizon'`), nothing is marked LADD / PIA by the horizon
(`counters.d1Forget` unchanged). Run on this machine against `hwd_live_server.py --replay rec_pack --from 2026-11-08T20:00Z`
on a local 89xx port: PASS (5 bodies kept, 1 silent aircraft with an identity → type only, 2 tracks withheld,
0 console errors). The job prints counts only; its JSON goes to `out/phase2/` (or `OUT`).

**Card height (review round 3, iteration 3, F8).** The card's second value was the height above the NASR field elevation
(52.1 ft); over the west half of 10R/28L, which lies up to ~24 ft lower, it understated the drawn height above the
runway by up to 27 ft ('60 ft MSL · 10 ft above field' on a body drawn 20 ft above the runway). `ui.js altCard` now
gives, below 300 ft drawn above the ground (`AGL_CARD_FT` [inf]), the height above the ground or runway under the
aircraft - "30 ft above the runway" / "30 ft above the ground" / "just above the runway" - from the drawn height and
`site.groundY` (`app.js altCtx().surface` = `site.surface`, so the card knows a runway is beneath); higher up it says
"1,110 ft above airport elevation (52 ft)", so it is not read as a height above the ground. MSL, the list rows and the
3-D labels are unchanged. Checked: a scratch probe (1 Hz, airborne fixed-wing within 3 km; pat / weekend / od3s /
od3p) found 0 card heights above the ground / runway more than 15 ft from the drawn height and 0 samples below 290 ft
showing the airport-elevation form; a desktop snapshot of OD3 case S (SF50 take-off) just after lift-off reads
"70 ft MSL · 30 ft above the runway" (looked at; scratch, not committed). The phase line can now read "Stopped" /
"Stopped on the runway" (`phaseInfo.label` of a `taxi` / `runway_taxi` body at rest for 10 s; `docs/phase2_traffic.md`
§4 "Fix round 3, iteration 3").

## 11. Phase 3b integration (2026-11-14): detailed models in the app, hooks for the video pipeline

Files changed: `js/live/aircraft.js`, `js/live/app.js` (and, for the pipeline, `js/video/director.js`; section 8 of
`docs/phase3_video.md`). `js/aircraft/**`, the renderer and `js/live/traffic.js` were not edited (other owners).

**Detailed models.** `AircraftViews` creates, for every drawn track whose type has a model in `js/aircraft/models.js`
(PC12, SF50), a `DetailedAircraft` (`createAircraft`, with the renderer so the `acobj` / `acglass` programs are
installed), and the GA placeholder for every other type. Both are built from the track's dims record with the model's
measured frame (`withModelFrame`: `xMain`, `xNose`, `track`, `L`, `span`, `H` of the model; `views.dimsOf(tr)`). The card
says which: "Drawn with the detailed PC12 model (pc12/ parametric model (own work)); gear, flaps, propeller and lights
follow the drawn motion by rule [inferred]". The model loads asynchronously on the first aircraft of its type (the
placeholder is drawn until then, and kept if the load fails); a parked PC-12 is drawn detailed too (~430 k triangles per
PC-12, ~460 k per SF50, shared per type; frame time on a laptop GPU not measured here, OD1).

**What drives the model** (all [inf]: the ADS-B data says nothing about gear, flaps, power or lights; every rule is in the
header of `js/live/aircraft.js`, every value there is marked):

| Part | Rule |
|---|---|
| attitude | `disp.pitch` / `disp.roll` of the engine (rad; 0 when absent), about the main-gear contact. The engine fixer's round-4 work draws a rotation on the take-off roll and a flare (section 9 of `docs/phase3_video.md` measures both in the OD3 cases) |
| gear (retractable types) | up once climbing: > 15 m above the ground, vertical speed (smoothed 2 s) > 0.75 m/s, 2 s after lift-off, not on an approach leg; down on an approach leg (downwind / base / final / arriving) below 2,000 ft or below 1,000 ft when descending > 1.5 m/s (each after >= 10 s up), and always below 400 ft when descending; a full cycle 6 s (as traffic.js); an aircraft first drawn in the air starts in its rule state; never drawn gear-up on the ground. Fixed gear: the engine's `disp.gear` as before |
| flaps (deg, the model's own pivot settings) | take-off setting (PC-12 15, SF50 15) from the hold / run-up / line-up through the taxi onto the runway (fix round 4 iteration 3, F4: kept while the aircraft taxis on - the view's own latch and the engine's `tr._toFl`, so a view created after the hold, e.g. a snapshot, draws them too; they used to go up on that taxi and down again lined up), the roll and the climb to 400 ft; the same on a downwind below 1,500 ft; approach setting (PC-12 30, SF50 15) on base and on final above 500 ft; landing setting (PC-12 40, SF50 39) on final below 500 ft, kept through the landing roll until the aircraft taxis; up otherwise |
| propeller / fan | off when parked, in a hangar or silent at rest; spooling (2.5 s) to idle on the ground below 30 kt and to the run speed on a roll and in the air: PC-12 178 rad/s (the pc12 pivot's 1,700 rpm) / 110 idle; SF50 fan 120 / 100 (idle values and the fan speed not sourced). PC-12 blades feathered at rest, reverse (-15 deg) on a landing roll above 40 kt (drawn only below the disc blur, i.e. at start-up / shut-down) |
| control surfaces | ailerons from the roll rate, elevator from the pitch rate, rudder from the nose-wheel steering angle on the ground (pedals centre at rest) and a little with the aileron in the air; smoothed, capped at 0.35 / 0.35 / 0.6 of full travel, then the drawable's own lag |
| lights | `aircraftLightStates` (P2) as before: nav and beacon while the engine runs, strobes on the runway and in the air, landing lights on the take-off / landing roll and low in the air, taxi light while taxiing. Changed: a silent aircraft whose motion the engine continues (a take-off or roll-out after the signal ended) counts as operating; before, its lights went out at once |

**Follow / chase camera.** The follow target and the 3-D label height use `views.dimsOf(tr)` (the drawn model's frame).
Follow and Chase were checked on both types on the ground and in the air (below).

**Hooks for the video pipeline** (`docs/phase3_video.md` section 8 items 2-6, now applied; the director's monkeypatches
of the rig, the views, the engine and the renderer were removed):

- `HWD.stepEngine(now, dt)` = the engine part of a frame (`traffic.update` + `physics.resolve`);
- `frame(wall, { engineDt, render, cut })`: the animation dt (`wall`: simT, the drawables' lags, the rig, the 30-s
  environment timer) and the engine's own step (`engineDt`) separate; `render: false` = a no-draw frame (everything advances,
  the renderer only computes the camera and keeps it as `R.prev`, as `R.render` ends); `cut: true` clears `R.prev` first;
- `HWD.qa.frame({ wall, engineDt, render, cut })` (with `HWD.qa.pause(true)` the caller owns the frames);
- `HWD.setPost({ shutter, bloom, vignette, grain, sat })` (the exposure stays the environment's);
- `HWD.setCamera(fn | null)`: `fn({ dt, now, simT })` replaces the rig (the rig is not updated while it is set).

The app's own loop is unchanged (`frame(wall)` without options behaves as before).

**Checks run** (2026-11-14, this machine, SwiftShader):

- `livetest.mjs` desktop 1280 x 720, snapshot mode, RELAY=none, on the local type-only video packs (OD3 case S and case P
  windows; instants and images local only, `out/p3b/lt/`, not committed). Looked at every image. SF50 taxiing (gear down,
  flaps 0, fan 100 rad/s, nav + beacon + taxi light), SF50 climbing out (gear up, flaps 15, lights N/B/S/L), PC-12 on short
  final (gear down, flaps 40, landing lights and strobes lit, propeller disc), PC-12 on its landing roll (flaps 40, reverse,
  landing light above 30 kt); orbit views, then the card's Follow and Chase buttons on each: the camera frames the detailed
  model, the card shows the model note; 0 console errors in both runs. Found and fixed while looking: a gear that extended
  again right after the retraction (the "below 400 ft" rule fired while climbing) and an aircraft first drawn on its
  landing roll with flaps up.
- A scratch Node run of the engine plus `AircraftViews` on a fake scene (the model loads fail in Node, the rules run the
  same) over the case S, case P and weekend packs, every retractable fixed-wing type (35 aircraft drawn, 7 lift-offs of
  aircraft first seen on the ground): 0 touchdowns with the gear not fully down, 0 frames with the gear up below 10 m in the
  air, 0 on the ground; the one PC-12 touchdown with landing flaps (40) and the one SF50 lift-off with take-off flaps (15);
  1 gear cycle shorter than 20 s (a single-engine piston on final after a climb), down from 3 before the 2-s smoothing and the
  10-s hold.
- `node tools/models/test_models.mjs`: "placeholder sync covers every field js/live/aircraft.js sets" PASS (OD4 has since
  added `groundRef` to `js/aircraft/detailed.js SYNC_KEYS`), every runtime and provenance check of the drawable PASS. The
  last run reported one FAIL outside these files: a raster-reading token in `docs/phase3_models.md` (OD4's page,
  decision (b)).

**Not done / wanted** (owners elsewhere):

- `js/live/traffic.js` still makes its dims records with `gaDims` (lines ~627 and ~2709 now): the engine and the ground
  physics place a PC-12 / SF50 by the class-rule layout, so the drawn main gear stands 0.448 m (PC-12) / 0.693 m (SF50)
  along the axis from the engine's gear origin, and `ground.js` separates the class-rule body. The two-line change to
  `modelDims` is in `docs/phase3_models.md` section 3 (owner: the engine fixer).
- Engine-side state the views would use if it existed: the sample provenance (`docs/phase3_video.md` section 8 item 7) and
  a "parked" / "stopped" phase for an aircraft at rest that the classifier still calls "Taxiing" (its engine keeps idling
  in the views until the phase changes).

## 12. Fix round 5 (2026-11-21): the views' flap rule after a landing (finding R2)

**App shell unchanged** (`live.html`, `entry.js`, `app.js`, `ui.js`, `controls.js` and the hooks of section 11 are as before). The
change is in the views: `js/live/aircraft.js` now exports the detailed models' flap rule as a pure function, `flapRuleOf(set, prev, D,
agl, phase, S, tr)` (`AircraftViews.flapRule` calls it), so `tools/traffic/replay_engine.mjs` can gate it per track
(`postland_toflaps_view_frames`, `docs/phase2_run.md` 13.2). The rule reads the engine's new arrival state `tr._postLand` (set by a
landing roll; cleared in the air, parked or in a hangar, by a departure - lined up, a take-off / touch-and-go / stop-and-go roll, a
run-up, a take-off plan - or after 5 min at rest): while arriving, a hold-short no longer sets the take-off flaps; the landing setting
stays on the landing roll and the runway taxi, the flaps go up once the aircraft has left the runway (the after-landing check, [inf])
and stay up to parking. The take-off latch of round 4 iteration 3 (hold → taxi onto the runway → line-up) is unchanged for departures.

**Checks run** (2026-11-21, this machine, SwiftShader; `livetest.mjs` desktop 1280 x 720, snapshot mode, RELAY=none, on the local
type-only video packs; a local job, images local only, looked at every image): 14 snapshot instants on the two OD3 heroes, each with the
driven state, the wheel contacts against `site.groundY` and a 90-frame freeze test (E8); the last column is the same job on the
iteration-3 tree (local run of round 4 iteration 3):

| case | label (engine) | flaps | iteration 3 |
|---|---|---|---|
| S parked | Parked | 0 | 0 |
| S taxiing to the hold | Taxiing | 0 | 0 |
| S at the hold | Holding short | 15 | 15 |
| S taxiing onto the runway | Taxiing | 15 | 15 |
| S lined up / take-off roll / climbing out (196 ft, gear up) | Lined up / Take-off roll / Climbing out | 15 | 15 |
| P final / flare / landing roll | Final / Final / Landing roll | 40 | 40 |
| P at the post-landing hold-short | Holding short | **0** | 15 |
| P taxiing on from the hold-short | Taxiing | **0** | 15 |
| P taxi-in (`P_taxiin`, 9.1 kt) | Taxiing | **0** | 15 |
| P stopped at the end of the taxi-in | Stopped | **0** | 15 |

(A snapshot opened at an instant draws the model at its flap target at once; in continuous play the PC-12's flaps are still retracting
through the post-landing hold-short - 21° → 5° in video P, up (< 0.05°) from frame ~2166 *(round 5 iteration 3, 15.3 G9: this said ~2185)*, `docs/phase3_video.md` 16 as corrected in round 5
iteration 2, G7.)

The wheels touch the ground within -4.2 / +1.8 cm in every ground case; E8: no pose, label or card change in 90 frames at the frozen
clock in any case; 0 page errors in the final runs. The first run had one page error (`Unexpected identifier` in
`js/shaders/sprites.js`, OD4's file, caught mid-edit by OD4's own workflow; it stopped the P hold / taxi-in / stop cases); those three
were re-run once the file was valid again, with 0 errors. The video pipeline's spot stills of the same movements are in
`docs/phase3_video.md` section 16.

## 13. Fix round 5, iteration 2 (2026-11-21): bank, labels, hand-overs, the QA contact probe (findings G3, G4, G5, G7, G10)

No app-shell file changed. What the app shows changed with the engine (`docs/phase2_run.md` section 14):
- **Bank.** The drawn bank of every fixed-wing aircraft is the coordinated bank of a smoothed turn rate (the target's mean turn rate over
  ±1 s, kept within 8° of the body's own turn; on reconstructed plans the body's own turn smoothed over 0.4 s): no more wing rock in
  fix-following turns. The detailed models' aileron / control deflections follow the drawn bank rate (`js/live/aircraft.js controls`,
  unchanged), so they no longer flick with every fix either.
- **Labels.** 'Lined up' is shown only below 2.5 m/s; a body still moving onto the line-up point reads 'Taxiing' / 'Taxiing on the
  runway', and a rolling start that never stops (video S's SF50) reads Taxiing → Taxiing on the runway 28L → Take-off roll 28L (the snapshot
  case at S's line-up instant, 7.3 kt, reads 'Taxiing'; section 12's table said 'Lined up').
- **Decision (e).** A forced take-off of an aircraft that was not yet rolling is drawn only within its type's roll limit; weekend case J
  (a large-cabin business jet) is again hidden with the 1.5-s fade (no plan within its limit exists).
- **Ground hand-overs (G5, partly fixed).** A body whose moving target falls back to it at a mode hand-over runs on past its trail end
  instead of stopping dead (a landing roll released from its 'behind' hold no longer drops 32.6 -> 6.4 kt in a frame); dead stops in front of
  a standing target remain (`docs/phase2_run.md` 14.7).
- **G7.** Section 12's table is a snapshot table: a snapshot opened at an instant draws the model at its flap target at once (note added
  there); in continuous play the PC-12's flaps retract through the post-landing hold-short.

**G10 - the livetest wheel-contact probe.** The recheck's local job read the wheel contacts 11.4 m below the ground in four of eight ground
cases on the current tree, while the images showed the wheels on the pavement. Cause: the job read `view.worldPt(contact)` right after the
model had loaded and the clock was paused - before a drawn frame had updated the view's model matrix. The local
job (`out/`, not committed; jobs are not changed) now draws two frames at the frozen clock before it reads the contacts. Re-run on the final tree (2026-11-21, this machine, SwiftShader, desktop 1280 x 720, RELAY=none, local type-only video packs; 7 ground
instants: S at the hold, taxiing on with the take-off flaps, rolling onto 28L; P at the post-landing hold-short, taxiing in, stopped, at the
exit): the wheel contacts read -2.3 / +2.1 cm both at the first read and after the 90-frame freeze; E8: no pose, label or card change;
0 page errors; all 21 images looked at (wheels on the pavement; flaps 15° on the SF50, up on the PC-12 - a snapshot draws the flap target
at once). The recheck's job, run once more for three of the cases: its FIRST case of the session read -1,142 to -1,146 cm, the same case
after the freeze +0.3 / -0.3 / -1.1 cm, its later cases correctly - the first loaded model's matrix is set by the first drawn frame. A probe
artefact: the app draws frames continuously, and nothing drawn is affected.

## 14. Fix round 5, iteration 3 (2026-11-27): ground hand-overs, bank, the hold marking, routes, roll labels (findings G2, G3, G6-G8)

No app-shell file changed. What the app shows changed with the engine and the world paint (`docs/phase2_run.md` section 15):
- **Ground hand-overs (G2).** A moving ground aircraft looks ahead along its target's path (0.3-8 s) and starts braking before its target
  stops or slows abruptly (a hand-over from the fixes to a route that turns round, from a planned landing roll to the fixes, a Hermite that
  stops between two fixes); it follows the target's path speed where the fixes' reported speed disagrees with their positions. The recheck's
  probe of speed drops faster than 3.6 m/s² over 0.3 s finds 12 episodes in the seven windows where it found 46 (residuals:
  `docs/phase2_run.md` 15.7).
- **Bank (G3).** A forced take-off plan's climb-out turns evenly (the re-timed plan path is evaluated along its own arc; the body keeps the
  lateral part of its acceleration first behind a plan): the forced climb-out that rocked 13 <-> 25° banks at 18-19°.
- **The hold marking (G6).** The runway holding-position markings on the two taxiways that run parallel to 28L at its east end (A1, Z1) now
  have their solid lines on the side away from the runway entry, as on every other hold: video S's SF50 at its hold faces the solid lines
  (looked at in the app, snapshot mode, local).
- **Routes (G7).** An inferred taxi route with spare time taxis slower over its whole length (down to 3.9 kt) before it stops, and never stops
  on a runway or between a runway and its holding position: the landed PC-12 of video P crosses 28R and taxis on at ~8 kt.
- **Roll labels (G8).** A reconstructed landing roll whose next fixes take off again reads 'Touch-and-go' from the touchdown to the lift-off,
  never 'Take-off roll' -> 'Landing roll' -> 'Take-off roll'.

App check (`livetest.mjs`, the app on the final tree, the local job of section 13 with a top-down view added, snapshot mode on the
type-only video packs, 4 cases): video S's SF50 at its hold (Holding short, take-off flaps 15°) and video P's PC-12 at its post-landing
hold-short, crossing 28R at 7.0 kt and taxiing in at 9.1 kt - wheel contacts -2.2 to +1.8 cm against `site.groundY`, the 90-frame freeze at
the frozen clock changes neither pose nor card, the card type-only; the 16 images looked at (the hold marking as above; the PC-12 on the
pavement, wheels on the ground, across the runway edge line at 7 kt). Local only (`out/`), not committed: they show recorded traffic.

## 15. Fix round 6 (2026-12-22): motion at hand-overs, roll-outs, labels (findings R0, R1, R4-R7)

No app-shell file changed; what the app shows changed with the engine (`docs/phase2_run.md` section 16). In `js/live/aircraft.js` one text changed: the
card says 'model still loading, placeholder shown' while a PC-12 / SF50 is drawn with its placeholder (it claimed the detailed model).
- **Ground**: no aircraft or helicopter stops dead at a hand-over any more; roll-outs brake from the touchdown on and gently where there is time; a
  landing roll that has become 'Taxiing on the runway' does not go back to 'Landing roll'.
- **Air**: turns end without a swing the other way where the path is reconstructed; the wings follow the turn, not the scatter of single reports; the
  wings stay level just after a lift-off.

App check (`livetest.mjs`, a local job, snapshot mode on the type-only video packs, desktop 1280 x 720): video S's SF50 holding short with its take-off
flaps, in the climbing turn (-21.8° of bank, 133 kt) and after it (-1.3°); video P's PC-12 turning off 28L at 6.7 kt and taxiing in at 8.2 kt. In all
five the drawn aircraft is within 0.34 m of the OD3 trace at that instant with the same speed, bank and label, the 90-frame freeze changes nothing, the card is
type-only and the console is clean. Looked at; local only.

**For OD4 (not fixed here):** the detailed models did not load within 120 s in this app on this machine (SwiftShader, ~2 frames/s): `loadModel`
builds its lamp tables in 25-ms slices with one turn of the event loop between them, and every turn here waits for a whole frame. With the app's loop
paused (`HWD.qa.pause()`) they load in 6-13 s. At 30 frames/s or more the wait is short, but the placeholder is what a slow device shows first.
Also seen: in the desktop card the line '... ft above airport elevation' runs out of the card's right edge.

## 16. Fix round 6, iteration 2 (2026-12-22): the list, the card, heights (findings K3, K4, K6-K8)

- **K6 - listed before drawn.** The flight list, the search and the phase counts asked only for a valid position in view; with the 120-s lookahead of a
  recorded pack an aircraft stood there for up to 4 minutes with a frozen height and speed before it was drawn, and selecting it showed an empty sky.
  `traffic.js listed(tr)` now decides for all of them (`ui.js shown`, `stats.js phaseCounts`): drawn now or within the last 2 s (a re-placement
  fade), in a hangar, or silent and parked.
- **K7 - the card's model line** while a PC-12 / SF50 is still loading: 'Placeholder shown, detailed model still loading'; after an error: 'Placeholder
  shown, the detailed model failed to load'. The sentence about the detailed model appears only once that model is drawn.
- **K3 / K4 - heights.** The engine now draws a smooth height through the reports (`docs/phase2_run.md` 16.9). The card's height is called a report
  ('reported GNSS height ..., smoothed as drawn') only where the drawn height is within one 25-ft step of it, else 'drawn height, smoothed through
  the reports'.
- **K8 - page stalls.** `app.js` calls `traffic.prebuild(6)` after each frame: the next take-off plans are built ahead, at most ~6 ms per frame (one
  step more where a step is longer). Not in snapshot mode and not under the video pipeline's virtual clock, whose results stay independent of the machine's speed.

**Checked.** K6 on the default replay pack, second by second in the engine: the old rule listed an aircraft that was not drawn in 1,468 of 3,553 s, `listed` in 2 s
(the re-placement fade), and no drawn aircraft was missing from the list. In the app (`livetest.mjs`, a local job, desktop 1280 x 720): the weekend window's climb-out of
K3 as two snapshots, +250 and +500 ft/min on the card (was +1,350, then -1,000); a light single just after its lift-off, +950 ft/min with 'altitude: drawn height,
smoothed through the reports'; video S's SF50 with 'Placeholder shown, detailed model still loading' and, once loaded, the detailed model and its own
text; one minute of replay with no listed aircraft missing from the scene. Console clean. Looked at; local only. **Not checked:** the frame rate gained by building
plans ahead on a real GPU (SwiftShader here is too slow to show it); a phone. The card's '... ft above airport elevation' line still runs out of its right edge.

## 17. Fix round 7 (2026-12-22): ground motion in the app, the card's height line (findings N2, N3, N6)

- **Ground motion** (`docs/phase2_run.md` 17): aircraft leave a runway by a turn-off painted for their direction, cross runways straight, drive into and out of parking places on arcs their nose wheel can
  follow, and no longer depend on the frame rate for it. A body that turns about one wheel reads 'Taxiing' (it read 'Stopped').
- **The card's height line** ('... ft above airport elevation (52 ft)') ran out of the right edge: the span was kept on one line. It now wraps; only a number and its unit stay together (`ui.js`).
- The next path of an aircraft leaving a runway across a recorder hole took up to 0.4 s of one frame in this round's first engine; no such frame over 0.17 s is left in the heli and weekday windows (`docs/phase2_run.md` 17.4).

**Checked** (`livetest.mjs`, a local job, desktop 1280 x 720, snapshot mode, RELAY=none; the camera on the aircraft): the three landings of N2, three instants each (roll, turn-off, clear of the runway); the
business jet of N3 at five instants ('Taxiing' at 8 and 4 kt while it turns into its place, then 'Stopped'); the weekday light single and the heli window's single turboprop of N3; the touch-and-go of N6 at two instants; a
climbing homebuilt single's card with its height line on three lines inside the card. 20 images, all looked at; console clean; snapshots frozen. Local only. **Not checked:** the phone layout of the longer
line, a real phone, live mode.

## 18. Fix round 7, iteration 2 (2026-12-22): labels of slow turns, helicopters, the card's label column (findings Q1, Q9, Q10)

- **New label 'Being repositioned'** [inf]: an aircraft at a parking place that is turned at about 5°/s before it moves off, as if by hand or tug. Elsewhere such a turn reads 'Taxiing'. 'Parked', 'Stopped' and 'Holding
  short' end once the body has turned 10°, and the new label holds for 2 s after the turn, so it does not flicker.
- **Helicopters** above 50 ft or 25 kt read 'Helicopter in flight', no longer 'Hover-taxi'.
- **The card**: the label column is as wide as its longest label (`live.css`, `max-content`), on desktop and phone; 'Registration' touched its value.
- **The ground**: asphalt that the map leaves out between two paved areas is painted as pavement (`js/live/paving.js`, `docs/phase2_run.md` 17.6 Q8).

**Checked** (`livetest.mjs`, a local job, snapshot mode, RELAY=none; the camera on the aircraft): 16 instants on the desktop (1280 x 720) - the weekend business jet parked, being repositioned and taxiing;
weekend, pat and weekday light singles parked, at a run-up, turning at a hold, leaving a runway and after a touch-and-go; the homebuilt and the low-wing single; a heli-window single - and two on the phone layout
(390 x 844). All 18 images looked at; console clean; snapshots frozen; the card's columns are apart in every one. Local only. **Not checked:** a real phone, live mode.

## 19. Fix round 7, iteration 3 (2026-12-22): ground motion and labels in the app (findings Q1, Q2, Q6, Q7)

- **Ground motion** (`docs/phase2_run.md` 17.7): an aircraft that is moving when its reports stop no longer turns back on the taxiway; it crosses the open apron or takes the next branch. Reports along a taxi line are drawn on it.
- **Labels**: 'Stopped' appears 1 s after a stop where the reports show that the aircraft stays (it took 3 s); a landing roll reads 'Landing roll' until the aircraft speeds up again; an aircraft that crosses a runway no longer reads
  'Take-off roll'; one that turns on a runway reads 'Taxiing on the runway'.
- **The ground**: the throats of the wide turn-offs, both blast pads and the small pale patches on the west apron are painted as pavement (`js/live/pave_gaps.js`).

**Checked** (`livetest.mjs`, a local job, snapshot mode, RELAY=none; the camera on the aircraft, which stood within 5 m of where the engine's 10-Hz recording has it): 22 instants on the desktop (1280 x 720) - the weekend singles of Q1 and Q2 (taxiing on, turning in, on the taxiway, at the ramp's edge, lining up), the pat low-wing single and the
night single of Q7, a business jet, a turboprop and light singles after landings, turns and stops of the earlier findings N2 and N3 - and two on the
phone layout (390 x 844). All 24 images looked at; console clean; snapshots frozen. Local only. **Snapshot mode** cannot show the end of a pack (it needs the reports after the instant): one more still, asked for there, showed an earlier one. **Seen:** the edge of the painted gaps is wavy by up to a metre where it follows the photograph (a light single's still beside a taxiway throat). **Not checked:** a real phone, live mode.
