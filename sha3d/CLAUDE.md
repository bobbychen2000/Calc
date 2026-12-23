# SHA Live 3D (Shanghai Hongqiao, ZSSS) - project notes for Claude Code

A 3-D simulation of Shanghai Hongqiao International Airport (ZSSS / SHA), forked from `sfo3d/` (SFO Live 3D) at commit
**e3218d6**. Plain ES modules and a custom WebGL2 renderer (the `live.html` path; no framework, no bundler), offline
Python data tools, a stdlib Python relay, and a Playwright test harness.

Read first: `docs/PLAN.md` (§4 architecture, **§6a owner decisions OD0-OD4, binding**, §6b working defaults, §7 phases),
`docs/phase0/arch.md` (reuse map, what must not leak from sfo3d), and the phase reports in `docs/phase1/` and
`docs/phase2/` (`core.md`, `markings.md`, `gates.md`, `buildings.md`, `relay_ui.md`, `integration.md`).

**Status (2026-12-22): Phase 3 built and reviewed** - simulated traffic, every aircraft labelled inferred: a day plan (`js/sim/plan.js`), a deterministic scheduler, movement on
the real taxi graph, bridges and ground equipment that follow, a time bar (live / replay / snapshot), and a version for Claude. Read `docs/phase3/`: `design.md` (binding
interfaces §7.1), `app.md`, `schedule.md`, `movement.md`, `plan.md`, `faststart.md`, `gates_time.md`, `day_suite.md` (what passes and what does not), `artifact.md`,
`integration.md` (the end-to-end review: what it found, what was repaired, what is left). **Phase 4 begun:** airline liveries are painted (`docs/phase4/liveries.md`: 25 airlines, 62 textures, 99.5 % of the simulated
movements of the five days; `tools/liveries/`, `data/liveries/`, `jobs/liveries.mjs`). Next in Phase 4: C919 / C909 models.

**Phase 3 in short**
- After ANY change (a comment counts) to a `js/sim` module of `CODE_FILES` (`js/sim/daypack.js`), `js/aircraft/{fit,types}.js`, `js/env/wx/metar*.js`, `js/geo.js` or the data the
  simulator reads: `node tools/sim/build_days.mjs`; before a commit `--check`. A new route table also needs `python3 -I tools/sim/build_sim_inputs.py --refresh-routes`; a change of the
  gate engine `node tools/sim/build_gate_times.mjs` first.
- Tests: `node tools/sim/{test_plan,test_router,test_traj,test_sched,test_gate_sync,test_days,test_day}.mjs` (test_day = ten whole days, 4 min; its known failures are in `day_suite.md`);
  page: `SOFTGL=1 TRAFFIC=1 SCENES=checks|days,gone,tail|ui|perf|jumps W=640 H=400 node livetest.mjs jobs/traffic.mjs`. The harness has the traffic off without `TRAFFIC=1`.
- Moving parts (turning fans and wheels, flaps, spoilers, gear trucks, tyre smoke): `js/aircraft/rig.js`, `js/live/touchdown_fx.js`, `docs/phase4/moving_parts.md`, `node tools/aircraft/test_rig.mjs`;
  settings `SHA.moving`, `SHA.smoke`. Ground seen from close by: `js/world/ground_close.js`, `js/shaders/ground_close.js` (`?close=0`).
- Aircraft from close by (high and ultra tiers): `js/aircraft/detail_*.js` (engine, gear, wing, small parts of the 777; `SHA.moving.detail`), the GE90 fan `js/aircraft/{fan_ge90,detail_fan}.js`, the paint skin `js/live/skin.js` +
  `tools/liveries/skin.py` (`docs/phase4/skin.md`, `node tools/liveries/test_skin.mjs`), cut flaps, slats and spoilers `js/aircraft/highlift*.js` with `data/highlift/*.bin` (`docs/phase4/wings.md`). After a change of `highlift*.js`, of
  `repairNormals` in `js/live/models.js` or of a model file: `node tools/aircraft/build_highlift.mjs`. Tests: `node tools/aircraft/{test_rig,test_body,test_flaps,test_tips,test_wing_stretch,test_skin_shape,check_glsl}.mjs`.
- The other airliners (`docs/phase4/neighbours.md`): newer model files of our own `data/models/*-r2.sfom` for the high and ultra tiers (`NEWER` in `js/live/models.js`; phones and the copy for Claude keep those of sfo3d), the 787's liveries in
  both texture layouts (`b788@..`, `b788-r2@..`), fan blades by engine and airline (`ENGINE_OF` in `js/aircraft/rig.js`), beacons on the skin. Test: `node tools/aircraft/test_neighbours.mjs`.
- The apron from close by: `js/world/gse_*.js` (vehicles, tug, bridges, crew; `?gse=0`; `docs/phase2/gates.md`, `node tools/gates/test_apron.mjs`); houses, trees and cars round the airport: `js/live/surroundings.js` (order 45, `?sur=0`), `data/sha_surroundings.json`, `docs/phase5/surroundings.md`,
  `node tools/terrain/test_surroundings.mjs`; red obstruction lights `js/live/obstruction_lights.js`; the terminals (T1 after photo 02: `tools/buildings/photo02.py`) `docs/phase2/buildings.md`, last section, `node tools/buildings/test_buildings3d.mjs`. Light: `js/atmosphere.js`, `docs/phase5/light.md`, `node tools/light/fit_sky.mjs --check`, `SHA.light.haze`.
- **Every open item is in `docs/OPEN_ITEMS.md`** (owner's order of 2026-12-23: looked through every hour of work, and before a version is published).
- Films: `tools/film/README.md` (shot list, recorder, music, titles, assembly). `js/film/**` is loaded only by the recorder.
- URL options: `traffic=0`, `day=YYYY-MM-DD`, `sim=<ISO>`, `speed=0|1|10|60`, `identity=0`. In the page: `SHA.traffic`, `SHA.sim`.
- For Claude: `node tools/live/build_artifact.mjs` (`--check`), `SOFTGL=1 [DEVICE='iPhone 15'] node jobs/artifact.mjs`. A new `fetch` / `Worker` / image address in `js/` must be added to
  `LOADS` in the builder. It has no flight identities and no option for them.
- Before every commit: `python3 -I tools/sim/audit_identity.py --staged` (exit 0; packed day files are looked at once and passed with `--reviewed`). It works only on a machine that has
  the local tables of `refs/cache/observed_elsewhere/`; without them it checks nothing and ends with exit 1, so such a checkout cannot give the all-clear.
  `data/liveries/manifest.js` and `js/live/lookup.js` hold 22 hits inherited from sfo3d (photo captions, comments; public since the fork): when one of them changes, audit the new text alone.

**Phase 2 (2026-11-20)** - a static, sun-lit, weather-aware ZSSS scene: airfield pavement with CAAC
MH 5001-2021 markings and signs, 164 stands with 56 jet bridges, VDGS and stand signs, parametric T1 / T2 / tower /
hangars, the surroundings of the 23.5 km² extent plus a low-detail far ground, the relay (ZSSS METAR / TAF), snapshot and
live modes, the phone / laptop UI with the Observed / Inferred legend and the About panel. Traffic came with
Phase 3 (above): open ADS-B sees nothing at Hongqiao (PLAN §3), so it is simulated.

**Phase 2 fix round 1 (2026-11-21)** answered `docs/phase2/review_visual.md` (each package report has a "Fix round 1"
section; `integration.md` the integration). **Fix round 2 (2026-11-21)** answered `docs/phase2/review_visual_fix1.md`:
inferred stand-head fill at the edge stands (R1), masts out of the app's stand cameras (N1), the apron light map with mast
pools and spill (N2 / M1), aircraft, GSE and jet bridges lit by the apron flood (N3), lead-ons continuous over threshold
marking (M4 / N8); "Fix round 2" sections in the same reports. **Fix round 3 (2026-11-27)** answered
`docs/phase2/review_visual_fix2.md`: every stand lit at least to the stand level at night, whatever the mast places (V1);
backtrack curves stop at the runway edge (V6); masts out of the near field of every "Fly to stand" camera and out of the
equipment areas, base plates on pavement, the same 58 masts on every quality tier (V2, V4, N5); a night ambient on the
terminal roofs, a lit landside and far ground at night (V3, V5); a boundary-layer far haze (L9); the pier-tip fill as
apron concrete (N6); the laptop tower view framed above the cab terrace (L3); the laptop UI views pinned to the snapshot
instant (V7). "Fix round 3" sections in the same reports. **Fix round 4 (2026-11-27)** answered
`docs/phase2/review_visual_fix3.md` F1-F7: no mast in the app's Tower view foreground (laptop and phone; F1), stand-camera
near field 55 m (F3), mast plates 2 m clear of the envelope lines (F4), the fill under the bridges split into the asphalt
band and apron-kind fill (F2), a dark (not black) aerodrome at night (F5), `stand_head_fill` cut against the whole airside
fill (F6), the mast placement stored in `data/sha_masts.json` (F7; ~1.1 s less start-up). "Fix round 4" sections in
`gates.md` (with the round's regression checks), `markings.md`, `buildings.md`. Conventions that changed are listed under
"Conventions". **Verification fixes, round 1** (same day, sections of that name in `gates.md` / `markings.md`): the Tower view
is clear up to an aspect of 2.4:1 (wide landscape windows and phones, portrait tablets; near field 250 m = a head
under 1 deg; at 32:9 mast 112 is still in the frame, see `docs/phase2/review_visual_fix4.md`), at the price of the T1 west face masts (57 masts; 113-121 have none within 120 m); the gap fill ranks its
candidates by the head size they show in the "Fly to stand" cameras; a stale `data/sha_masts.json` is a console warning.

## Rules (owner decisions and working defaults; non-negotiable unless the owner says otherwise)

- **Do not modify `sfo3d/`, `pc12/` or `hwd3d/`.** Copy what you need into `sha3d/`; every copied file starts with
  `forked from sfo3d@e3218d6 <path>`. Things sfo3d should change go to `docs/requests_to_sfo3d.md`.
- **Sub-agents do not `git commit` / `push`**; the lead does. Commit only redistributable content (see "Committing").
- **Observed vs inferred stays visible**: data `src` fields (`obs` / `inf`, plus "AIP (mirror)"), item tags, the legend,
  labels, cards, About. Never unlabelled synthetic traffic; only `adsb_icao` records count as observed.
- **No FAA marking / sign / lighting constants in sha3d code paths.** Use CAAC MH 5001-2021 values with their clause
  numbers (`docs/phase1/standards_refs.md`, `js/live/caac_markings.js` is the ONE parameter table) or a clearly marked
  `inf` placeholder. Remaining US-origin values (photocell thresholds in `js/env/state.js`, bridge slope limits in
  `js/live/gate_system.js`) are labelled `inf placeholder`; aircraft-side rules (lights, METAR coding) are not airfield.
- **No SFO values may leak**: SFO ARP, headings 117.83 / 27.83, `GROUND_Y 3`, `GEOID_M 32.29`, flysfo plan logic, SFO
  data imported at module scope (inject `window.SHA_*` instead), degree / radian mixing.
- **Feeds**: never call OpenSky. adsb.lol at most one request per 180 s (keyless quota 500/day; the local recorder may
  share the IP) - the relay's `--adsb` is OFF by default, its floor cannot be lowered, and it keeps a persisted 24 h cap.
  aviationweather.gov at most one METAR and one TAF request per 10 min (relay cache). Relay and tool User-Agents are
  generic (`sha-live-3d-relay/0.1 (personal non-commercial visualisation; python-stdlib)`): no names, e-mail or URLs.
  The browser never talks to a provider; the relay is OFF unless `?relay=1` (its `/` redirect adds it).
- **Personal use only (OD4)**, but the repo is public: real flight identities "observed elsewhere" are read at run time
  from the gitignored `refs/cache/observed_elsewhere/` and are **never committed**. No history rewrite.
- **Legal posture (PLAN §6b Q3)**: detail only inside the 23.5 km² extent (convex hull of the aerodrome + 1 km); beyond
  it only 50 m land-cover fractions. Sensitive OSM features (military, armed police, police, prison, GNSS stations) are
  filtered and never drawn or labelled. No Google / Baidu / Amap imagery. AIP values come from an unofficial mirror
  (OD3): short cited facts labelled "AIP (mirror)" only, never whole lists. No ATC audio (Q4). English UI (Q8).
- **Aircraft models** are sfo3d's `.sfom` files loaded **by URL** from `../sfo3d/data/models/` (`window.SHA_MODEL_BASE`
  overrides); seven have a newer copy of our own in `data/models/` (`docs/phase4/neighbours.md`). C919 / C909 come in Phase 4.
- **The UI must work on a phone (portrait, touch) and a laptop.** Check both with the harness.
- **Look at your renders yourself** (deviceScaleFactor 1 for checks).

## Run

```bash
python3 sha_live_server.py [--port 8000]          # from sha3d/: relay + static files -> http://localhost:8000/ (live mode)
python3 sha_live_server.py --no-metar             # offline (never contacts aviationweather.gov)
python3 sha_live_server.py --adsb                 # also relay adsb.lol (>= 180 s between requests, daily cap 200)
python3 -m http.server 8000                       # from the REPOSITORY ROOT (so ../sfo3d/data/models/ resolves):
                                                  #   http://localhost:8000/sha3d/live.html  -> snapshot mode
```

URL options (`live.html?...`): `mode=auto|live|snapshot` (auto = live when a relay answers, else snapshot),
`relay=1`, `t=<ISO>` (environment time), `quality=low|medium|high|ultra`, `fixedres=1` (no dynamic resolution),
`metar=<raw>` / `wx=<id>`, `legend=1|0`, `park=<stand>[:<ICAO>],...|contact|remote|all` (**DEBUG** static aircraft,
bridges dock; the panel says "DEBUG ?park=: n static aircraft (not traffic)"), `debug=push` (lead-in / push-back overlay),
`bld=0` (core placeholder buildings), `far=0` (neutral ground beyond the extent), `qa=env` (environment HUD).

## Harness and checks

`livetest.mjs` serves the repository root, opens `/sha3d/live.html` in headless Chromium (`require('playwright')`) and
runs a job script `export default async ({page, shot, base, W, H, OUT}) => {}`. This sandbox has no GPU: always
`SOFTGL=1` (Mesa llvmpipe via ANGLE/EGL; about 1-1.5 s per frame at 1280 × 720, so allow minutes per run).

```bash
# env: SOFTGL=1 | SWS=1; W, H, DPR (default 1); MOBILE=1 (iPhone UA + touch) or DEVICE='iPhone 15'; OUT, PREFIX;
#      MOCK_RELAY=1 [MOCK_ADSB=1] (ping / METAR / TAF mock) or RELAY=http://127.0.0.1:8792 (proxy /api/* to a real relay)
SOFTGL=1 OUT=docs/phase2 PREFIX=view T=snapshot VIEWS=@full node livetest.mjs jobs/views.mjs     # the named view set
SOFTGL=1 VIEWS='overview;rwy:18L;t2;stand:233,A320;hold:H1' node livetest.mjs jobs/views.mjs
SOFTGL=1 RELAY=http://127.0.0.1:8792 SCENES=snapshot,live,offline,park,standalone node livetest.mjs jobs/integration.mjs
SOFTGL=1 SCENES=perf TIERS=low,high node livetest.mjs jobs/integration.mjs                       # frame time per tier
SOFTGL=1 DEVICE='iPhone 15' OUT=docs/phase2 PREFIX=ui_phone node livetest.mjs jobs/ui.mjs        # UI shell
# the laptop "live" named views, pinned (fix round 3, V7): mock relay with the snapshot's METAR / TAF, ?t= and the page clock
SOFTGL=1 W=1440 H=900 SHOWUI=1 MOCK_RELAY=1 CLOCK=2026-11-20T04:15:00Z T=2026-11-20T04:15:00Z \
  METAR='METAR ZSSS 200400Z 33006MPS 300V360 CAVOK 13/M05 Q1027 NOSIG' \
  TAF='TAF ZSSS 200301Z 2006/2112 31004MPS 8000 SCT030 TX12/2006Z TX14/2106Z TN04/2022Z' OUT=docs/phase2 PREFIX=view_laptop \
  VIEWS='ui:legend;t2@live_t2;ui:close;park:233+234+230+229;ui:fly:233;stand:233,-,90,1,26@live_stand_233' node livetest.mjs jobs/views.mjs
```
The full named set (25 `docs/phase2/view_*.png`: `@full`, the night views, the phone views and the pinned laptop views) is
the four commands in `docs/phase2/integration.md` "Fix round 3", I3.

`jobs/views.mjs` view kinds: `overview | top | runways | t1 | t2` (app views), `rwy:<end>` (behind the landing
threshold), `tower` (orbit), `towercab` (the app's cab view), `stand:<name>[,<ICAO>|-][,dist,side,pitch]`,
`bridge:<stand>`, `hold:<taxiway ref>`, `look:x,y,z,yaw,pitch,dist[,fov]`, `park:<stand>[:<ICAO>]+...` / `unpark`,
`ui:legend|card:<stand>|fly:<stand>|nocard|about|close` (with `SHOWUI=1`), `<view>@<name>` (file name). `T=snapshot` keeps the app's
snapshot instant; otherwise `T` defaults to 2026-11-14T03:00Z (11:00 local, clear default sky). `CLOCK=<ISO>` pins the page's
wall clock (Playwright `page.clock.setFixedTime`: `Date.now` fixed, timers and frames run), for live-mode UI views that must
match between rounds.
Package jobs: `jobs/markings.mjs` (`end: endtop: hold: sign: plate: thr: park:`; `thr:<end>` = the app's threshold view, as
`views.mjs rwy:<end>`; also prints the apron light-map statistics and the stand-floor summary; `LIGHTTABLE=1`: the light
factor at every stand node against the stand level), `jobs/gates.mjs` (`SET='fix1;fix1night'`: stop convention, masts,
idle stairs; `SET='fix2;fix2night'`: the "Fly to stand" cameras, every stand camera against the masts, the stands without a
mast, the mast-lamp cap; `SET='fix3;fix3night;fix3low'` (`CHECK_ONLY=1`: checks without renders): every stand's "Fly to
stand" camera and the named stand views against the near field (contact stands must be 0), equipment areas, base plates,
coverage, the high / low tier hash; since fix round 4 also the app's Tower view (from the app's own camera at the job viewport,
1920 x 970, iPhone 15 landscape 734 x 343 and portrait 393 x 659, tablet portrait 820 x 1080: no mast in the frame nearer than
250 m and none >= 20 px within 300 m), feet >= 3.13 m from the envelope lines, the heads >= 40 px beyond 45 m, and the
stored placement (used by the page, equal to a live pass); prints "fix3 requirements: met" or FAILED (exit 1); `SET=masts`
rewrites `data/sha_masts.json` / `.js` from the page's live pass - run it after any change to the placement code or its
inputs; `SET=fix4`: Tower view, F3 "Fly to stand" renders; view kinds `fly: stand: mast: vdgs: tower masttop:`),
`jobs/buildings.mjs` (photo-match views; `FILLCHECK=1` counts fixed-link points, rotundas and VDGS posts on pavement; `HEADCHECK=1` is the review's pavement probe: stop nodes, nose tips, equipment areas, envelopes, mast feet, idle
stairs; prints a console tally; `FIX3=off` switches the fix-round-3 shader terms off for before / after pairs),
`tools/buildings/band_contrast.py` (band / detail contrast of a render, `--terrace`: the cab terrace's share of the tower
view), `jobs/ui.mjs` (`SCENES=snapshot,offline,live`; also checks that the card leaves the credit strip free and the strip's
contrast).

Tests (no browser):
```bash
node tools/common/test_geo_js.mjs           # js/geo.js vs tools/common/frame.py and the data (mm)
python3 -I tools/live/test_relay.py         # relay against a local mock: limits, allow-list, UA (12 tests)
node tools/wx/test_metar_zsss_js.mjs        # ZSSS METAR decoder vs the Python reference (archive part needs refs/cache)
node tools/buildings/test_buildings3d.mjs   # building geometry checks
python3 -I tools/common/test_frame.py       # the frame (Python)
node tools/airport/test_ground.mjs          # ground, grass and line shaders compile; line width on the screen; decals per tier; lamps against streets and screens
```

In the page, `window.SHA` = `{R, scene, rig, ui, world, view, applyEnv, qa, env(), envCore, geo, data, extensions,
cfg, mode, hooks, quality, runwayMode(), setRunwayRule(), observed, markings, light}` (`light`: `{deck, clouds, exposure}`, the inferred lighting values of `docs/phase2/core.md` section 10); readiness `window.__shaReady` /
`__shaError`; storage prefix `shalive.`. `SHA.qa`: `hideUI, look, view, threshold, stand, tower, placeModel` (QA only),
`clearModels, info`; gates: `park, unpark, unparkAll, parked, gates, gate, bridgeView`; shell: `selectStand, closeCard,
openAbout, openSettings, openLegend, sheet, search, standLabels, runway, mode, standCam(name)` (the "Fly to stand" side,
both clearances and the near-field masts per side); gates: `masts()` (57 inferred apron floodlight masts since the fix-4 verification round, the same list on
every quality tier (`stats.hash`), base plate + 2 m on pavement, clear of the stand cameras incl. their near field, of the
Tower view, of the equipment areas and 2 m of the envelope lines; `stats.cameras` (incl. `tower`), `uncovered`,
`stats.source` 'cache' = `data/sha_masts.json` / 'live'), `mastsLive(rules)` (a dry live placement pass with the page's inputs,
places nothing), `pavedVec(x, z)` (the placement's tier-independent pavement test),
`idleStairs()` (staged idle stair cues), `camSubject(name)` (the stand camera's subject points);
`SHA.markings.holds() / signs() / info() / apron() / plan() / apronLight()` (`apron()`: equipment areas, stand envelopes,
bridge areas as world rings, src inf; `apronLight()`: the night light-map statistics incl. `masts.standLevel`,
`standMeanFactor`, `otherFloorFactor`, `check926`; `at(x, z)` -> [lit, factor = G × `APRON_FLOOD.gScale` (the shader's
factor; before fix round 3 it returned G × 2), stand flag: 1 painted stand, 2 fill under contact bridges, 0 other, band: 1 on
the asphalt service band (fix round 4)]).

## Architecture

**Frame** (`js/geo.js` = `tools/common/frame.py`, frame id `ltp-wgs84-zsss`): x = east, z = south, y = up, metres;
origin = centre of RWY 18L/36R from the OSM runway ends, 31.19784885 N 121.3362899 E (OD0); WGS 84 local tangent plane.
`GROUND_Y` 2.5 m nominal (flat ground, inf); AD ELEV 3.0 m; EGM2008 plane fit for heights. Headings are **degrees true**
everywhere: `hdgVec(h) = [sin h, -cos h]`. Runways 18L/36R 177.34°, 18R/36L 177.33° (close parallels 365 m apart).

**Boot**: `live.html` loads the data scripts (window globals) -> `js/live/entry.js` (mode, relay detection, snapshot,
model URLs) -> `js/live/app.js` `startApp` (quality tier, renderer, `buildLiveWorld`, environment, camera, UI, loop,
`window.SHA`) -> each extension's `start(app)`.

**Extensions** (`js/live/ext.js`): each package owns one file and calls `registerExtension({name, order, shaderChunks,
groundUniforms, pavement, claimBuildings, buildWorld, start, frame, lights})`; `entry.js` imports them.

| File | Package | Role |
|---|---|---|
| `js/live/markings.js` (+ `caac_markings.js` table, `caac_decals.js`, `caac_signs.js`) | P2b | CAAC runway paint in the ground shader (`sha_ground_paint` chunk), taxiway / hold / stand decals, sign assemblies |
| `js/live/gates.js` (+ `gate_system.js` engine, `gate_signs.js`, `js/world/gates.js` GSE) | P2c | stands -> gate objects, apron-drive jet bridges, VDGS, CAAC stand-number signs, remote-stand stairs / buses, DEBUG park, push overlay |
| `js/live/terminals.js` (+ `js/world/buildings3d.js`) | P2d | T1 / T2 parts, east tower (`anchors.tower` with `eyeY`, `cabHalf`), hangars, hub, context LOD blocks, far ground (`sha_ground_far` chunk) |
| `js/live/airfield_lights.js` (order 60) | P5 | approach, runway, PAPI and taxiway lights, stop bars, guard lights (6,620 lamps placed by rule, inf); `SHA.lights`, `?lights=0` |
| `js/live/shell.js` (order 90) | P2e | status pill / clock by mode, METAR + inferred runway lines, legend, stand labels / card / search, TAF and ADS-B polls, About tail |

Core: `js/live/world.js` (ground + placeholders + extensions), `js/world/ground.js` (1 m airfield map, 4 m context map,
Sentinel-2 hint, `pavedAt`), `js/shaders/ground.js` (paint and far-ground hooks), `js/world/placeholders.js`,
`js/live/ui.js` (phone bottom sheet / laptop side panel; `setNote` + keyed `setNoteLine`, legend lines, stand labels),
`js/live/about.js`, `js/live/relay.js` (client), `js/env/*` (sun / moon, METAR / TAF, `wx/metar_zsss.js` decoder in report
units + runway rule), `js/aircraft/*` + `js/live/models.js` (sfo3d's model pipeline), `js/live/traffic_api.js` (the hooks the traffic extension fills;
it removes `body.no-traffic`). Relay: `sha_live_server.py` (`/api/ping`, `/api/metar`, `/api/taf`,
`/api/adsb`, `/api/status`; static allow-list: `sha3d/live.html`, `live.css`, `js/**`, `data/**`, sfo3d models and
liveries; never `refs/`, `tools/`, `docs/`, `out/`, `jobs/`).

## Conventions (since Phase 2 fix rounds 1-3)

- **Stand stop node = nose-wheel stop** (MH 5001-2021 6.2.16-7; OSM `aeroway=parking_position`). A type parks with its
  nose-gear contact on `stands[].nose` and its nose tip `noseGearX(T)` ahead (`js/live/gate_system.js` `noseGearX(T)`,
  `standTip(stand, T)`; Phase 3 traffic: `setOccupant(g, key, ..., {nose: standTip(g, T), dir})`). `sha_stands.json`
  `class_ref.<cls>.nose_gear_m` (+ `nose_gear_src`) per reference type; the bridges' `cab` points are door 1 of the class
  reference parked that way. The painted envelopes, safety lines, hatching and equipment areas (`caac_decals.js`) are
  shifted forward by `nose_gear_m`; the stop line, lead-in and alignment line stay at the node. The stand card says so.
- **Stand-head fill** (fix round 2): `sha_buildings3d.json` `stand_head_fill` (src inf: OSM apron gap ahead of the edge
  stands, Sentinel-2 grass test; 21 rings for 69 stands, 28,181 m², cut against the whole airside fill - band and apron part -
  since fix round 4, F6) is drawn by `terminals.js` through the `pavement(api)` hook as **apron** (paved + G 255:
  apron concrete and the apron flood). Its head rectangle uses `nose_gear_m`, `stand.noseE` and `clearB` read from
  `js/live/caac_markings.js`, so a value change there needs `python3 -I tools/buildings/build_buildings3d.py`.
  Every stop node, class nose tip and envelope front is on pavement (`test_buildings3d.mjs` checks it).
- **Ground shader hooks** (`js/shaders/ground.js`): the paint hook is `shaGroundPaint(wp, fw, dxy, apt, paved, rough)`
  (`dxy` = dFdx / dFdy of `wp.xz`, for directional footprints); chunk `sha_apron_flood` (`shaApronFlood`, level
  `APRON_FLOOD` 0.42 × albedo, warm, inf) lights the apron and the decals at night. Since fix round 2 it also reads the
  markings **apron light map** (ground uniforms `uApLight` / `uApLightRect` / `uApLightOn`, RG8 at 4 m: R = lit area =
  apron + airside pavement that packages add + a ~20-30 m spill; G = mast pools / `APRON_FLOOD.gScale` 2.5, updated in
  place on the first frame after the gates package has placed its masts; parameters `CAAC.apronFlood`). Keep the texture
  reference: it is updated in place, not replaced. **Floors** (fix round 3, V1; none of them depends on where the masts
  stand): painted stand texels (envelopes, bridge and equipment areas) >= `standFloor` 1.0 × the stand level (the pools'
  mean over the envelopes; MH 5001-2021 9.2.6-1, inf); the airside / stand-head fill within `standFillR` 60 m of a
  contact-stand node (the ground under the bridges) >= `standFillLevel` 1.25 × the stand mean on the asphalt service band
  (`airside_fill.polys`) and >= `standFillApron` 1.0 × the reference (= `standFloor`) on the apron-kind fill there
  (`apron_polys`, `stand_head_fill`) (fix round 4, F2; inf, photos 13 / 19); every other lit texel >= 0.5 × the stand mean
  (9.2.6-2); the raised level falls off over `standEdge` 12 m; the stored G is rounded up. The **landside** inside the extent glows at night at `URBAN_NIGHT` (`ground.js`: k 0.8 × albedo on built-up
  ground, road 0.3 × albedo on landside roads, warm, inf; fix round 3, V5), the far ground beyond it at `terminals.js`
  `uFarNight` / `uFarNightAir` (built-up glow and a warm night airlight in the far haze, inf). The **aerodrome** is dark, not
  black, at night (fix round 4, F5; `ground.js AERO_NIGHT`, inf): a sky glow k 0.10 × albedo (URBAN_NIGHT tint) and the urban
  glow feathered ~200-400 m into it (mip `featherLod` 5.5 of the context map's aerodrome alpha), both kept off the flood-lit
  apron (`shaApronLit`). Airfield lighting: `js/live/airfield_lights.js` (`docs/phase5/lights.md`, every position and
  level inf). The ground program has one free texture unit (15 of 16 since the shadow maps share one texture, `docs/phase5/light.md` section 5): keep it free, a new picture goes into a layer of `uGdTex` (`docs/phase5/ground_close.md`).
- **Object and aircraft flood** (fix round 2): chunk `sha_obj_flood` (`js/shaders/objects.js` `shaObjFlood`, inf) gives
  object surfaces over the lit apron the ground's flood (faded out 14-24 m above the ground). The object programs and
  both aircraft programs (`aircraft.js` AC_FS, `aircraft_real.js` ACR_FS) include it; `app.js floodUniforms` binds the
  airfield map and the light map per draw (`R.extraCommon.uFloodNight`). Items opt out with `noFlood: true` (the
  terminal buildings and the tower: the spill made the pier roofs glow); since fix round 3 (V3) such items get a night
  ambient instead, `item.nightAmb` = [up, vertical] × `APRON_FLOOD.level` × albedo, warm (`objects.js OBJ_NIGHT`, inf:
  buildings [0.12, 0.04], context LOD blocks [0.20, 0.14]); every other item gets [0, 0].
- **Taxiway centrelines** are continuous across threshold marking, the bar and the DTHR arrows included (MH 5001-2021
  6.2.8-3, `CAAC.taxiway.crossThreshold`), and cut only at the designation numerals (6.2.1-2, `cutAtDesignation`). Lead-ons
  towards the pavement end are not drawn as take-off parallels; in a displaced portion their backtrack curves stop at the
  runway edge (`CAAC.taxiway.backtrackStop`, within `backtrackReach` 150 m of the tangent point, inf; fix round 3, V6),
  `backtrackClear` 0.9 m being only the lower bound.
- **Stand camera** (fix round 2): defined once in `js/live/gate_system.js` `STAND_CAM` / `standCamWedge` (target 18 m
  behind the stop node, 0.75 × heading + 0.66 × left × side, 24° down, 90 / 120 m, fov 50°; inf). `placeMasts` tests every
  mast candidate in image space against each stand's camera (`standCamPos`: 4° from the class reference, rotundas and
  cabs; ±8° centre band): side +1 of every contact stand stays clear, at least one side of every remote stand. "Fly to
  stand" (`shell.js`) takes the clear side. Mast lamp sprites are capped at 24 px and fade within 40 m of the camera.
  Since fix round 3 (V2) each camera also has a **near field** (`STAND_CAM.nearDepth` 55 m since fix round 4, F3 (was 45 m),
  `nearDist` 25 m, `nearPoleMin` 10 m, `standCamNear`, inf): a side is clear only when no mast is in its subject / centre
  margins or its near field (the head or the pole above 10 m in the 16:9 frame closer than 55 m, or the pole within 25 m of
  the camera); contact stands keep
  side +1 clear, remote stands one side; "Fly to stand" takes side +1 if clear, else a clear side -1; 238A / 259A have their
  own camera. Masts: the base plate + 2 m on pavement at its centre and four corners, 2 m clear of every equipment area
  (V4) and of every painted envelope line (`MAST_ENV_CLEAR`, fix round 4, F4: foot >= 3.13 m); the app's **Tower view** is a
  camera too (`towerViewCams` from `anchors.tower`: the widest landscape frame, aspect 2.4 - `app.js` keeps the 46 deg vertical
  field on every landscape aspect - and the union of all portrait frames, half width 29 deg; `TOWER_CAM.nearDepth` 250 m =
  a 4.4 m head under `headDeg` 1.0 deg, and its subject / centre band; fix round 4 F1 and its verification round, inf; the
  T1 west face stands 113-121 have no mast within 120 m because of it); stands still without a mast within 120 m get a
  gap-fill try (`MAST_GAP_GRID` radii 18-114 m by 6 m, every 7.5 deg) ranked by the largest head a candidate shows in any
  stand's "Fly to stand" camera (`MAST_GAP_HEAD` 3.0 deg = < 40 px at 1280 x 720; the Tower view at 1.0 deg) and its
  closeness to their subjects (`MAST_GAP_SUBJ` 2 x the subject margin), nearest first among the candidates under the limits
  (verification round; `standCamHead`); the result is stored in `data/sha_masts.json` and used when its `inputs` equals the
  hash of the page's placement inputs (code, constants, stands, bridges, envelopes, pavement, cameras; else the live pass runs,
  ~2 s on llvmpipe, and the page logs a console **warning**, so the clean-console jobs fail; fix round 4, F7): after any change
  to the placement code or its inputs run `SOFTGL=1 SET=masts node livetest.mjs jobs/gates.mjs`, then
  `SET='fix3;fix3low' CHECK_ONLY=1`; placement is **tier-independent** (`gates.js
  vectorPavement`: the polygons the airfield map is painted from plus the packages' `pavement(api)` fills - a package that
  adds pavement through that hook counts automatically, and its hook is called a second time, with `api.rect` null and
  `api.res` 1; keep it free of call-count side effects).
- **`aip_facts.blast_pad_m`** = [length, width] of the pad at both ends (AD 2.12), not one value per end.
- `caac_markings.js` also carries table 4.9.5 (`separation.twyCLToObject` / `taxilaneCLToObject`, used for the masts).
- Pavement added by packages through the `pavement(api)` hook is in the airfield map: the T1 / T2 **airside fill**
  (`sha_buildings3d.json` `airside_fill`, src inf: OSM apron gap, paved in S2 / photo 09) is a 12 m asphalt service band
  along the facades (`polys`, `service_w_m`) plus apron concrete beyond it (`apron_polys`, drawn as apron; fix round 3, N6).
- The UI clock and pill say **UTC+8** (Beijing time), not "CST". The tower view (`app.js`) faces the 18L/36R midpoint
  (`anchors.tower.cabYaw`); on a landscape screen it has a 46° vertical field and frames to 1° below the cab terrace edge
  (`anchors.tower.terraceHalf / terraceY`; fix round 3, L3), portrait keeps -11° and 58-72°. The far haze follows the
  METAR surface extinction (L = clamp(0.8 / σ, 1.2, 20 km)) and is a boundary-layer haze since fix round 3 (L9): the hazed
  path is weighted by exp(-h / H), H = the core's surface-slab depth clamped to 0.3-2 km (`terminals.js FAR_HAZE_H`, inf;
  ground-level views unchanged). The Sentinel-2 hint is cross-faded into the far ground over the inner 60-480 m of the
  extent (`terminals.js featherS2`).
- In live mode the shell recomputes the runway line also when a new METAR list arrives (integration fix round 3: with
  `?t=` the environment time is fixed and the line stayed "no METAR: default direction" for up to 30 s).

## Data (`data/`, generated - do not hand-edit)

| File | Global | Contents | Made by |
|---|---|---|---|
| `sha_airport.js/.json` | `SHA_AIRPORT` | frame block, runways (+ `aip_facts`), taxiways, taxilanes, aprons, holds, surfaces, buildings, context (OSM, ODbL) | `tools/airport/build_airport.py` |
| `sha_stands.js/.json` | `SHA_STANDS` | 164 stands (sfo3d schema: name, nose, hdg, cls, src, bridges[], remote[], span_max, push) | `tools/airport/build_stands.py` |
| `sha_taxigraph.js/.json` | `SHA_TAXIGRAPH` | taxi graph | `tools/airport/build_taxigraph.py` |
| `sha_ground_s2.js` | `SHA_GROUND_S2` | Sentinel-2 L2A ground-colour hint, 10 m, inside the extent | `tools/terrain/s2_ground_hint.py` |
| `sha_buildings3d.js/.json` | `SHA_BUILDINGS3D` | building parts, towers, hangars, claims, `airside_fill` (asphalt band + `apron_polys`), `stand_head_fill` (inf) | `tools/buildings/build_buildings3d.py` (also reads `js/live/caac_markings.js`) |
| `sha_landcover_far.js` | `SHA_LANDCOVER_FAR` | ESA WorldCover 2021 at 50 m beyond the extent (CC BY 4.0) | `tools/terrain/worldcover_far.py` |
| `sha_masts.js/.json` | `SHA_MASTS` (the page fetches the `.json`) | the stored apron floodlight mast placement (inf): `inputs` hash, `hash`, `masts`, `uncovered`, `stats` | `jobs/gates.mjs SET=masts` (the page's own live pass) |
| `sha_snapshot.js/.json` | `SHA_SNAPSHOT` | snapshot instant 2026-11-20 04:15Z, METARs + TAF, `days[]` = the five replay days with their recorded METARs (no observed aircraft) | `tools/live/build_snapshot.py` |
| `sha_airfield_lights.js/.json` | `SHA_AIRFIELD_LIGHTS` | the airfield lamps (inf); rebuild after a change of `sha_airport.json` or `sha_taxigraph.json` | `tools/airport/build_lights.py` (`--check`) |
| `sha_airfield_roads.js/.json` | `SHA_AIRFIELD_ROADS` | service roads and open drains inside the aerodrome (lines OpenStreetMap, ODbL; widths inf); needs the pinned map extract in `refs/cache/` | `tools/airport/build_airfield_roads.py` (`--check`) |
| `sha_sim_inputs.js/.json` | `SHA_SIM_INPUTS` | what the day plan is made from: hourly profile, airline and type shares (aggregates), published Hong Kong / Taipei rows, NOTAM effects, parameters | `tools/sim/build_sim_inputs.py` |
| `sha_routes.js/.json` | `SHA_ROUTES` | taxi routes of every stand and runway end, with the NOTAM variant | `tools/sim/build_routes.mjs` |
| `sha_gate_times.js/.json` | `SHA_GATE_TIMES` | dock and retract times per stand and type, `dockN` = bridges that reach the type (0: the bridge stays at rest, and the stand card says so), `alt` = 238A / 259A | `tools/sim/build_gate_times.mjs` |
| `sha_sim_days/<day>.json` | - (read by URL) | the five replay days, already decided; accepted only by the program text they were made with | `tools/sim/build_days.mjs` |
| `liveries/<airline>/*.webp`, `liveries/manifest.js`, `liveries/brands.js` | - | the 25 airlines painted here, 62 textures in three sizes, and the lists made from them (`docs/phase4/liveries.md`) | `tools/liveries/bake.py`, `merge.py` |
| `meas/*.json` | - | measurements (runway ends, taxiway refit, SAR / S2 stand evidence, building heights) | `tools/airport/*`, B3 |
| `models/*-r2.sfom`, `models/SOURCES.json` | - | newer files of seven aircraft models, copies from sfo3d's branch `wf/scene` | sfo3d `tools/models/{round_engines,hero_787}.py` |
| `models/manifest.js`, `models/dock_foot.js`, `lookup.js`, `brands.js` | - | copied sfo3d metadata (the `.sfom` models and the liveries of other airports stay in sfo3d) | sfo3d |

Sources and licences: `data/SOURCES_*.json` (`_airport`, `_stands`, `_routes`, `_sim`, `_simdays`; `_liveries` = photographs, fonts and models behind the textures; `_scene` = ground, far ground,
buildings, masts, weather, gate times, model numbers, names), `docs/phase1/SOURCES_*.json`. Third-party downloads live in the gitignored
`refs/cache/` (local only unless redistributable and staged with `git add -f` next to a `SOURCES.json`).

## Committing

Safe to commit: `live.html`, `live.css`, `js/**`, `data/**` (generated, licensed as their headers say), `jobs/**`,
`livetest.mjs`, `sha_live_server.py`, `tools/**` except `tools/geo/gcj02.py` (gitignored, local until the owner
decides), `docs/**` (reports and renders), `CLAUDE.md`, `.gitignore`. Never: `out/` (harness output, relay state),
`refs/cache/**` unless its `SOURCES.json` marks it redistributable, anything with per-flight observed-elsewhere data,
AIP lists, COMAC ACAP figures, Google / Baidu imagery. The latest list with reasons is in `docs/phase2/integration.md`.
