# Hayward Live 3D (KHWD) — project notes for Claude Code

A real-time, interactive 3-D view of **Hayward Executive Airport (KHWD)** driven by live ADS-B traffic. It is the
sibling of `sfo3d/` (SFO Live 3D) and was **forked from sfo3d @ commit a967f9b**. Same stack: plain ES modules + a
custom WebGL2 renderer (no framework, no bundler), offline Python data tools, and a Python-stdlib relay. The repo is
public; Pilatus-style private reference material is not an issue here, but **ADS-B-derived per-aircraft identity is never
committed** (see D1 below).

This file is the project's top-level guide. Phase history, decisions and the data provenance are in `docs/`:
`PLAN.md` (facts, inventory, risks, working defaults D1–D6, phases), `docs/phase2_fork_map.md` (the contract between the
four Phase 2 packages), `docs/phase2_{relay,world,traffic,app}.md` (each package's write-up), `docs/ATTRIBUTION.md`
(every data source, its licence and the notice it needs) and `docs/phase1_data_report.md`.

**Never modify `sfo3d/` or `pc12/`** (read them freely). Wishes for sfo3d go to `docs/requests_to_sfo3d.md`.

## Objective (owner's definition of done, inherited from sfo3d and adapted for a GA field)

A physically plausible, phone-first simulation laid on top of real data. For HWD, the general-aviation realities drive
the design: small aircraft (8–15 m) at 1–1.5 m position error, tie-downs and hangars instead of jet bridges, a
pattern-work classifier (touch-and-go, low approach, run-up, hover-taxi), a tower that closes at night (CTAF 120.2),
and a recorder that saw only ~14 s of every minute, so motion is interpolated between real fixes across ~46 s holes.

## Owner's rules (non-negotiable)

- **Never make unverified key assumptions.** Verify coordinates, dimensions, frequencies, licences and API terms against
  the original source, or mark them inferred. Keep **observed (`obs`) vs inferred (`inf`)** visible in the data and in
  the UI (an "inf" marker on the card and the list).
- **D1 (privacy).** An aircraft flagged **LADD** (`dbFlags & 8`) or **PIA** (`dbFlags & 4`) is shown by **type only** —
  no registration, callsign, operator or address, anywhere in the UI. **No committed file holds a per-aircraft identity
  derived from ADS-B.** The replay/snapshot pack is generated into `out/` (gitignored) by a committed script and is
  never committed; a pack meant for a published artifact defaults to **type-only** for every aircraft.
- **No Google imagery, ever.** The ground texture is USDA NAIP (public domain).
- **Physical plausibility everywhere**: aircraft are solid bodies, on pavement when on the ground, never clipping, with
  real spacing.
- **One quality level: the full-feature, highest-resolution, complex-shading version** (owner decision OD1,
  2026-11-13). No phone "lite" version and no `quality=low` path; the owner checks performance on a laptop. The
  published artifact must still open and be usable on an iPhone (layout + touch, OD2), without phone performance work.
  See `docs/PLAN.md` §6b.

## Coordinates & conventions

- **World frame** `ltp-nad83-2011-hwd` (`js/geo.js`): **x = east, z = south, y = up, metres.** The origin is the NASR
  ARP. **y is the NAVD 88 height**, not a constant ground: runway surfaces run 8.44 m (10R) to 15.88 m (28L). Anything
  on the ground uses **`site.groundY(x, z)`** (P2's `js/world/site.js`), never a constant `GROUND_Y`.
- **Headings at package boundaries are degrees true**, `[0, 360)`. `geo.js hdgVec(deg) = [sin, −cos]`. Inside a module,
  radians are fine (sfo3d's `traffic.js hdgVec` took radians — never mix the two in one file).
- glTF / three convention is not used (hwd3d forks only the WebGL2 `live.html` path, not three.js `live3.html`).
- Times are **epoch milliseconds**; the relay's `_pt` is epoch **seconds**. `displayTime(now) = now − delay`.
- **Track keys** are internal handles (lower-case hex, `~…` anon, `x`+8 hex for a D1-masked aircraft). **No UI text,
  label, URL or log line may contain a key** — the UI uses opaque per-page ids (`window.HWD.qa.idOf`).
- Names: `window.HWD`, `window.__hwdReady` / `__hwdError`, localStorage prefix `hwdlive.`, mode override `HWD_MODE`.

## Run

```bash
pip install playwright   # the harness only; the app and relay need no installs
# the app, served by the relay (adsb.lol inside its 500/day quota, + adsb.fi live only):
python3 hwd_live_server.py                 # http://localhost:8000/  -> live.html (live mode)
python3 hwd_live_server.py --host 0.0.0.0  # open it from a phone on the same Wi-Fi
# a recorded hour, re-timed to wall clock, through the same merge path:
python3 hwd_live_server.py --replay rec_pack --from 2026-11-08T20:00Z --loop
# relay-less (plain static server): the app falls back to the in-page replay pack (out/replay/, P1's shim).
# Bind it to this machine only: http.server has no deny rules and binds every interface by default, so refs/cache/local/
# (identity working files) and out/ (full-ident screenshots / packs) would be served to the LAN.
python3 -m http.server 8000 --bind 127.0.0.1   # http://localhost:8000/live.html?mode=replay

# the replay / snapshot pack (generated, gitignored; type-only by default):
python3 tools/live/build_replay.py         # -> out/replay/pack.json.gz + replay_shim.js (P1)

# out/ is gitignored and dies with the container. The inputs of the strict harness, the OD3 traces and the video pipeline are
# rebuilt from the committed recordings (docs/phase3_video.md section 19):
python3 tools/live/build_replay.py --pack harness   # the five named windows heli, pat, night, weekday, weekend
node tools/video/build_jobs.mjs                     # out/od3/{windows,video_S,video_P}.json + the od3s / od3p / video packs

# harness: static server + relay in replay mode (spawned) OR the in-page shim, headless Chromium, named views
node livetest.mjs jobs/views.mjs                        # desktop 1280x720, RELAY=none uses the shim, RELAY=spawn the relay
MOBILE=1 PREFIX=phone node livetest.mjs jobs/views.mjs  # phone 390x844 @ DPR 1
RELAY=spawn WAIT=80000 node livetest.mjs jobs/relaycheck.mjs   # end-to-end against hwd_live_server.py --replay
#   -> out/phase2/app_*.png ; out/phase2/app_console_<prefix>_<dev>.json (console errors). LOOK at every image.
```

### URL parameters
`?mode=live|replay|snapshot` (default live; falls back to replay when no relay answers) · `?pack=<same-origin path to a .json[.gz]>` ·
`?at=<ISO | minutes>` (snapshot instant) · `?t=<ISO UTC>` / `?metar=<raw>` (QA time machine) ·
`?fixedres=1` (pin the render scale for stills) · `?qa=env` (EnvState HUD).

## Architecture

Four Phase 2 packages, each owning its files and reaching the others only through the contracts in
`docs/phase2_fork_map.md` §2:

- **P1 — relay, replay, taxigraph.** `hwd_live_server.py` (adsb.lol budgeted poll + adsb.fi live, the sfo3d Hub merge,
  Mictronics `_mx` enrichment, **D1 masking as the last step**, `/api/{ping,adsb,stream,metar,ident,status}`),
  `tools/live/**` (pack builder + `replay_shim.js`), `data/hwd_taxigraph.{json,js}`.
- **P2 — world & renderer.** `js/{gl,renderer,scene,math,geom}.js`, `js/shaders/**`, `js/world/{site,grid,…}.js`,
  `js/live/{world,airport,markings,buildings,lights}.js`, `js/env/**` (sun / METAR / night, `render_env.js`).
  `buildSite(airport)` and `buildHwdWorld(R, airport, {site, quality, taxigraph})` are the entry points.
- **P3 — traffic.** `js/live/{traffic,classifier,parking,ground,feed,lookup,aircraft}.js`, `js/aircraft/**`.
  `new Traffic({airport, taxigraph, site, parking})`, `GroundPhysics`, `PhaseClassifier`, `ParkingModel`,
  `AircraftViews` (GA placeholder drawables), `identity()` with D1.
- **P4 — app shell, UI, harness (this package).** `live.html`, `live.css`, `js/live/{entry,app,ui,controls,about,atc,
  stats}.js`, `livetest.mjs`, `jobs/**`, `package.json`, this file and `docs/phase2_app.md`.

**App boot** (`entry.js` → `app.js startApp`): pick the mode and detect the relay (`api/ping` → `{hwdlive:1}`) →
`buildSite` → `buildHwdWorld` → `Scene` → `AppEnv` + `applyEnvToRenderer` → `ParkingModel` → `Traffic` →
`GroundPhysics` → `AircraftViews` → `CameraRig` → feed (`StreamFeed`, or the in-page shim in replay, or the pack's own
events in snapshot). **Per frame**: `traffic.update` → `physics.resolve` → `views.sync` → `rig.update` → (30 s)
environment → `scene.frame` → `R.render` → `scene.commit` → `R.present` → DOM labels → list / status.

**UI** (phone-first): a top bar (brand, feed-status pill, ATC pill with the tower state, clock), five view buttons
(Overview, Tower, Green Ramp, West Hangars, 28L Final), a flight panel that is a side panel on desktops and a peek/open
bottom sheet on phones (Air / Ground / Heli / Over / All tabs, a phase-count line, a runway-movements line, search), a
detail card (registration / type / model / operator / phase / parking spot / runway / tower — withheld for masked
aircraft), follow / chase / free camera, and About / statistics / ATC bottom sheets. `window.HWD.qa` drives the harness.

## Status / next steps

- **Phase 2 is in review** (not yet accepted). P1–P4 built a working app on recorded (shim / relay) and live data:
  phone-first UI, D1 throughout, the ATC link-out (D2), the About panel with every ATTRIBUTION notice. Three review fix
  rounds followed (`docs/phase2_run.md` sections 6, 7 and 8):
  - round 1 reworked the motion engine (`js/live/motion.js`) and the relay's D1 / serving rules;
  - round 2 counts a teleport across an absence of any length, keeps silent ground aircraft drawn ("No signal", [inf]),
    replaces the straight air-ground chord with aligned paths, and sends late-flag forgets to polling clients;
  - round 3 (three iterations; WIP checkpoints, not accepted) reconstructs take-offs and landings across recorder
    holes on the runway from type performance, with every sample inferred (`docs/phase2_run.md` 8.3). It moves silent
    aircraft off runways, keeps landing rolls on their runway, labels the drawn state, and gives the card's height above
    the ground / runway.

  `node tools/traffic/replay_engine.mjs <w> --strict` (39 gates, limit 0; windows heli, pat, night, weekday, weekend and
  the local OD3 windows od3s / od3p) still FAILS in all seven windows on residuals (`docs/phase2_run.md` 8.4). The
  main ones are grass-route samples, wings over building footprints and over-climb samples. The final recheck left 9
  findings open (`docs/phase2_run.md` 8.6):
  - major: the unseen touch-and-go reconstruction (`planTouchGo`) rolls 20-34 s near lift-off speed, then accelerates
    at 3-4.5 m/s² in the air;
  - minor: three take-offs hidden although a runway is consistent, which the owner's M3 rule does not allow; snapshot
    mode not frozen; ground bodies pivoting in place.

  Rounds 4 and 5 (`docs/phase2_run.md` section 10 onward) continued the motion engine work. **D1 in committed files** is a
  hard part of `python3 -I -B tools/check_airport.py` (`--d1-windows` runs it alone in seconds). No type may be named
  with a dated window when it identifies a flagged aircraft (`docs/PLAN.md` 6b (d)). No committed text may give the time
  of an individual aircraft's event: clock times, scene minutes in captions, and offsets that pin an instant in a window
  are all hits, in docs, JSON and code string literals alike. Committed app screenshots that show aircraft have the HUD clock
  and every HUD element derived from elapsed time (the runway line's '(last N min)', 'watching since', 'last signal N min ago')
  pixelated; each carries a by-eye `d1_clock` review in its SOURCES entry (hard check). The ATC-sheet screenshot shows its clock
  (no aircraft in view).
  Orchestrator decision (e) (`docs/PLAN.md` 6b): recorded packs also give a forced take-off plan to aircraft that were
  not yet rolling, within the TYPE's roll limit (`rollLimOf`: class limit capped by MTOW). Round 5 iteration 2
  (`docs/phase2_run.md` 14): the drawn bank follows a smoothed turn rate (`bank_rock_episodes` 0-25 per window, was 23-710),
  polyline air paths turn smoothly (`motion.js polyAtSmooth`), and a ground body whose moving target falls back to it at a mode
  hand-over runs on past its trail end instead of stopping dead (G5 is only partly fixed: `ground_decel_frames` still fails, 14.7).
  Round 5 iteration 3 (`docs/phase2_run.md` 15): a moving ground body anticipates its target's stops and abrupt slow-downs
  (`traffic.js groundAhead`; `ground_decel_frames` 0-196 -> 0-98 per window, partly fixed), forced climb-outs turn evenly, inferred routes
  spread their spare time and never stop on a runway, reconstructed touch-and-goes read 'Touch-and-go', and holds A1 / Z1 are painted the
  right way round; the fix-following wing rock and a stop at the start of a planned back-taxi turn remain (15.7).
  Round 6 (`docs/phase2_run.md` 16): no dead stops at ground hand-overs (0 episodes over 3.6 m/s², fixed-wing and helicopters), the drawn bank is a
  ±2.5-s weighted mean of the target's turn (`bank_rock_episodes` 0-2 per window), reconstructed climb-outs turn onto their fix one way, roll-outs brake
  from the touchdown; new gates for position steps, helicopter braking and bank reversals (also in the video plan). Three take-offs no plan fits are
  listed for the owner (16.7). Iteration 2 (16.9): the drawn height is a smoothing spline through each run of reports (`traffic.js vertFit`, `motion.js
  smoothHeights`; no vertical-speed swing through zero >= 1,300 ft/min is left, was 59), every landing has a flare (0 of 113 touchdowns over 350 ft/min),
  take-off plans are built ahead of the display (`Traffic.prebuild`, called by `app.js`), the flight list holds only drawn aircraft (`listed`). The strict
  harness (96 gates then) still fails in every window. Round 7 (`docs/phase2_run.md` 17): the taxi graph has straight, inferred links across the runways (`conn:cross`); taxi paths are
  made drivable for a nose wheel (`motion.js drivePath`, `shortcutS`, `straightenJogs`); a landing leaves its runway only by a turn-off for its direction (`exitsFor`). Spins on the spot 27 -> 5, nose swings
  231 -> 119 over the seven windows, no engine jump. New gates `ground_wag_episodes`, `pirouette_episodes`, `vs_reversal_far_episodes` (99 now) and the video plan's `yawReversals`; every window still fails
  (17.4, 17.5). Iteration 2 (17.6): a resting aircraft keeps its heading until it moves off, then turns at ~5 deg/s ('Being repositioned' / 'Taxiing'); reports of one run are map-matched together (`groundFit`);
  arrivals turn evenly (`smoothPath`, `evenStart`); map gaps with asphalt on NAIP are painted (`js/live/pave_gaps.js`, generated by `tools/traffic/build_pave_gaps.py`). Turns on the spot 83 -> 24, swings 95, spins 2;
  102 gates (`spot_turn_episodes`, `standing_turn_episodes`, `heli_hover_label_frames`); every window still fails. `check_airport.py` has a hard check for D1 pointers.
  Iteration 3 (17.7): a route that starts at a moving report no longer begins by turning back where another way exists - the aircraft crosses the open apron (`crossApron`) or takes the next branch ahead (`TaxiNet.routeFwd`); reports of one straight
  taxi line are drawn on it, the stop at a hold bar included (`lineLock`); a path planned early is planned again when later reports show the way on (`staleEnd`); a creep to a stop has one falling speed;
  the taxi graph joins the lanes that end short of a taxiway (`conn:lane`). Swings 95 -> 59, turning back 9 -> 0 episodes. Gates `doubleback_episodes`, `stop_surge_episodes` (104) and the video plan's `stopSurges`; every window still fails.
  Round 8 (`docs/phase2_run.md` 18): every airborne label is checked last against the drawn body (`traffic.js lineLabel`: the runway end it flies toward, no 'Downwind' on the aligned final); the target rounds the corners of its way before the body gets there
  (`cornerScan`, `cornerCut`), so an aircraft on wheels moves along its nose; the engine uses the drawn model's own gear (`modelDims`; `tailLimit` waits for a model that gives `frame.tail`), so a new model in the registry changes the engine: run the harness again;
  a stand no longer depends on the frame rate. Label faults 59 -> 0, side slips 11 -> 0 over the seven windows. Gates `label_{wrong_end,downwind_final,leg_direction,parallel}_episodes`, `side_slip_episodes`, `tail_low_frames`, `model_frame_missing` (112); every window still fails.
  **D1 also covers comments and docs that name no window**: a type that identifies a flagged aircraft in any
  named window may not stand for one aircraft and what it did (hard check, `--d1-windows`).

  Integration notes: `docs/phase2_app.md`.
- **Phase 3 — aircraft** (`docs/PLAN.md` §7): real GA models (C172, PA-28, SR22, C182, the PC-12 from `pc12/`, a bizjet
  set, three helicopters) with N-number decals, replacing the placeholders. Verify each model's licence.
- **Phase 4 — airport fidelity**: hangar doors, FBO buildings, the fuel island, signs and light fixtures (positions not
  yet sourced), tie-down chains, GSE.
- **Open owner decisions** (do not resolve without the owner): whether a published artifact may carry full identity for
  aircraft not flagged LADD/PIA (default type-only); LiveATC terms (Q2); the east-flow recording gap (every recorded
  hour is west flow).
