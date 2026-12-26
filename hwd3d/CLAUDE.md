# Hayward Live 3D (KHWD) — project notes for Claude Code

A real-time, interactive 3-D view of **Hayward Executive Airport (KHWD)** driven by live or recorded ADS-B traffic. It is the
sibling of `sfo3d/` (SFO Live 3D) and was **forked from sfo3d @ commit a967f9b**. Same stack: plain ES modules + a custom
WebGL2 renderer (no framework, no bundler), offline Python and Node tools, and a Python-stdlib relay. The repository is public.
Work happens on the branch `claude/hwd-live-3d`. All paths and commands below are relative to `hwd3d/`.

**Everything planned is finished (2026-12-26). Where to pick up: the top of `docs/OPEN_ITEMS.md`; what is left for later: `docs/KNOWN_FLAWS.md`.** No scope creep: new finds go into the two lists, nothing in them is repaired without the owner's word.

**Read next** (this file is the top-level guide):

| Page | What it holds |
|---|---|
| `docs/OPEN_ITEMS.md` | the one list of everything that is open, with owner and state |
| `docs/KNOWN_FLAWS.md` | the list of what is left for later (OD19): flaws, untested points, questions, each with what is known and where to start; nothing in it is repaired without the owner's word |
| `docs/PLAN.md` | facts, risks, defaults D1–D6 (6a), the owner's decisions (6b), phases and what is left of them (7) |
| `docs/phase2_fork_map.md` | the contract between the packages; write-ups `docs/phase2_{relay,world,traffic,app}.md` |
| `docs/phase2_run.md` | the traffic engine, round by round, with every measurement; the newest round is the last section |
| `docs/phase3_models.md`, `docs/phase3_sf50.md` | the PC-12 and the SF50, the aircraft shaders |
| `docs/phase3_fleet.md` | the aircraft library in the app: types, sizes, limits |
| `docs/phase3_fleet_design.md`, `tools/models/fleet/README.md` | the same library: design, and the frozen API |
| `docs/phase3_video.md` | the films; section 25 is the look, section 26 how they are rendered now and how they came out |
| `docs/phase6_page.md` | the shareable web page |
| `docs/phase4_airport.md`, `docs/phase4_design.md` | the airport as built: sources, numbers, tests, what is open; the design behind it |
| `docs/phase1_data_report.md`, `docs/phase1_crosscheck.md` | the airport data: how it was made and checked |
| `docs/plans/` | written-out work plans of the airport phase and of the first wave of the aircraft library (both done; kept as a record) |
| `docs/shared_aircraft_parts.md`, `docs/shared_parts/` | parts shared with SFO and Shanghai Hongqiao; `FIXES.md`: repairs of ours that they need, `TAKE.md`: what we should take from them |
| `docs/ATTRIBUTION.md` | every data source, its licence and the notice it needs |

## Objective (owner's definition of done, inherited from sfo3d and adapted for a GA field)

A physically plausible, phone-first simulation laid on top of real data. For HWD, the general-aviation realities drive
the design: small aircraft (8–15 m) at 1–1.5 m position error, tie-downs and hangars instead of jet bridges, a
pattern-work classifier (touch-and-go, low approach, run-up, hover-taxi), a tower that closes at night (CTAF 120.2),
and a recorder that saw only ~14 s of every minute, so motion is interpolated between real fixes across ~46 s holes.

## Owner's rules (non-negotiable)

- **Never make unverified key assumptions.** Verify coordinates, dimensions, frequencies, licences and API terms against
  the original source, or mark them inferred. Keep **observed (`obs`) vs inferred (`inf`)** visible in the data and in
  the UI (an "inf" marker on the card and the list).
- **Nothing may be missed.** Every review finding, promised fix, running check and unmerged piece stands in
  `docs/OPEN_ITEMS.md` with an owner and one of three states: done, being worked on, left out (with the reason). Some double
  work is acceptable; a dropped item is not. Go through the list **at least once an hour while work runs, again before the web
  page is published, and again before phase 6 is called finished**. A question for the owner goes to the top of the next result.
  Only the main session writes the list; everybody else reports the numbers of the items they touched.
- **D1 (privacy).** An aircraft flagged **LADD** (`dbFlags & 8`) or **PIA** (`dbFlags & 4`) is shown by **type only** —
  no registration, callsign, operator or address, anywhere in the UI. **No committed file holds a per-aircraft identity
  derived from ADS-B.** The replay/snapshot pack is generated into `out/` (gitignored) by a committed script and is
  never committed; a pack meant for a published artifact defaults to **type-only** for every aircraft.
- **D1 in committed text, comments, code strings and images** (a hard check, `--d1-windows` runs it alone in seconds):
  - No type is named with a recording window when it identifies a flagged aircraft (`docs/PLAN.md` 6b (d)). This holds for comments
    and pages that name no window too: such a type may not stand for one aircraft and what it did. Name the class instead.
  - No text gives the time of one aircraft's event: no clock time, no scene minute in a caption, no offset that pins an instant.
  - A committed screenshot of the app that shows aircraft has the HUD clock and every HUD element derived from elapsed time (the runway
    line's '(last N min)', 'watching since', 'last signal N min ago') pixelated. Its SOURCES entry carries a by-eye `d1_clock` review.
  - No text points a reader to an earlier version of a file for such data.
- **No Google imagery, ever.** The ground texture is USDA NAIP (public domain).
- **Physical plausibility everywhere**: aircraft are solid bodies, on pavement when on the ground, never clipping, with
  real spacing.
- **One quality level: the full-feature, highest-resolution, complex-shading version** (OD1, confirmed again for the web page on
  2026-12-23). No phone "lite" version and no `quality=low` path; the owner checks performance on a laptop. The published page must
  still open and be usable on an iPhone (layout + touch, OD2), without phone performance work.
- **Aircraft models** (OD5): detailed exteriors at the level of the newest PC-12 model, **the cockpit as seen from outside included**. Own work or
  openly licensed only. Paint without logo, name or registration. The shape follows the makers' drawings as closely
  as possible (OD18): nothing is redrawn because it is close to a drawing. The drawings themselves and the raw records of measuring them are never committed: they stay in the gitignored `refs/cache/local/models/`.
- **Never modify `sfo3d/`, `sha3d/` or `pc12/`** (read them freely). Wishes for sfo3d go to `docs/requests_to_sfo3d.md`; what concerns shared
  aircraft parts goes to `docs/shared_parts/VOTES.md`.
- **Worth fixing now, or later** (OD19). Now: the gain for the viewer is worth the effort before the last page and the films; always now: something stands plainly wrong or is plainly missing at the airport (a hall that floats, a runway marking that is not there), it keeps the app or the page from working, breaks privacy or a licence, is a false statement, or
  can lose work for good. Later: everything else, however real; it goes into `docs/KNOWN_FLAWS.md` (in the style of SFO's list) with what is known and where to start, and is **not repaired** now. No new features, no extra work.
- **Only with the owner's word:** a scored visual review, a rewrite of the pushed history, a pull request, and everything under "Open owner
  decisions" at the end of this file.

The decisions (a) to (f), taken under the owner's delegation, are in `docs/PLAN.md` 6b. They bind until the owner overrules them.

## Coordinates & conventions

- **World frame** `ltp-nad83-2011-hwd` (`js/geo.js`): **x = east, z = south, y = up, metres.** The origin is the NASR
  ARP. **y is the NAVD 88 height**, not a constant ground: runway surfaces run 8.44 m (10R) to 15.88 m (28L). Anything
  on the ground uses **`site.groundY(x, z)`** (`js/world/site.js`), never a constant `GROUND_Y`.
- **Headings at package boundaries are degrees true**, `[0, 360)`. `geo.js hdgVec(deg) = [sin, −cos]`. Inside a module,
  radians are fine (sfo3d's `traffic.js hdgVec` took radians — never mix the two in one file).
- hwd3d forks only the WebGL2 `live.html` path of sfo3d, not three.js `live3.html`. Aircraft files are glTF (X = starboard, Y = up, Z = aft);
  `js/aircraft/glb.js` converts them. The aircraft library works in its own axes (x aft, y starboard, z up): `tools/models/fleet/README.md`.
- Times are **epoch milliseconds**; the relay's `_pt` is epoch **seconds**. `displayTime(now) = now − delay`.
- **Track keys** are internal handles (lower-case hex, `~…` anon, `x`+8 hex for a D1-masked aircraft). **No UI text,
  label, URL or log line may contain a key** — the UI uses opaque per-page ids (`window.HWD.qa.idOf`).
- Names: `window.HWD`, `window.__hwdReady` / `__hwdError`, localStorage prefix `hwdlive.`, mode override `HWD_MODE`.

## What a new machine needs

The app and the relay need nothing but a browser and Python 3. The rest: `tools/setup_machine.sh` installs the Python packages, poppler-utils and meshoptimizer and says when Playwright is missing; by hand:

```bash
pip install numpy scipy shapely pillow      # check_airport.py, the airport build, all model builders
pip install rasterio                        # only: tools/imagery, tools/world/heights/terrain.py, tools/buildings/make_town.py
pip install pyproj pypdf openpyxl matplotlib   # only: tools/common/test_hwd_frame.py | tools/faa/cs_hwd.py, tools/registry/build_lookup.py | tools/faa/taf_hwd.py | plots (pyproj also: tools/world/heights; matplotlib also: tools/live/build_taxigraph.py)
pip install laspy                           # only: the laser survey, tools/world/heights/{fetch_lidar,lidar_control}.py, tools/buildings/fetch_town_points.py
apt-get install poppler-utils ffmpeg        # pdftotext and pdftoppm (check_airport.py, airport build) | films
npm install && npx playwright install chromium   # Node 22; every browser test. WebKit is optional (page test), so is TypeScript (it strips the comments of the page)
# the two hero packers and the fleet packer: meshoptimizer 0.22.0 into out/npm/ (command in the header of tools/models/pc12/import_pc12.mjs)
```

`out/` is gitignored and dies with the container. So does `refs/cache/local/` (full-size photographs and documents, readings of
drawings, per-aircraft working files): checks that need it say SKIPPED.

## Run

```bash
# the app, served by the relay (adsb.lol inside its 500/day quota, + adsb.fi live only):
python3 hwd_live_server.py                 # http://localhost:8000/  -> live.html (live mode)
python3 hwd_live_server.py --host 0.0.0.0  # open it from a phone on the same Wi-Fi
# a recorded hour, re-timed to wall clock, through the same merge path (120 s of lookahead as in the packs; the default is 60):
python3 hwd_live_server.py --replay rec_pack --from 2026-11-08T20:00Z --lookahead 120 --loop
# relay-less (plain static server): the app falls back to the in-page replay pack (out/replay/).
# Bind it to this machine only: http.server has no deny rules and binds every interface by default, so refs/cache/local/
# (identity working files) and out/ (full-ident screenshots / packs) would be served to the LAN.
python3 -m http.server 8000 --bind 127.0.0.1   # http://localhost:8000/live.html?mode=replay

# the packs, rebuilt from the committed recordings (generated, gitignored; type-only by default):
python3 tools/live/build_replay.py                  # -> out/replay/pack.json.gz + replay_shim.js
python3 tools/live/build_replay.py --pack harness   # the five windows of the strict harness: heli, pat, night, weekday, weekend
node tools/video/build_jobs.mjs                     # the two film windows od3s / od3p, their packs and the film jobs (docs/phase3_video.md section 19)

# the app in a headless browser: static server + relay in replay mode (RELAY=spawn, the default) or the in-page pack (RELAY=none)
node livetest.mjs jobs/views.mjs                        # desktop 1280x720
MOBILE=1 PREFIX=phone node livetest.mjs jobs/views.mjs  # phone 390x844 @ DPR 1
RELAY=spawn WAIT=80000 node livetest.mjs jobs/relaycheck.mjs   # end-to-end against hwd_live_server.py --replay
#   -> out/phase2/app_*.png, app_console_<prefix>_<dev>.json. LOOK at every image: these jobs do not fail on an empty picture.

# the shareable page (docs/phase6_page.md)
node tools/page/build_page.mjs                 # -> out/page/ + out/page_work/publish.json; exit code 1 on any failed check
node tools/page/bundle.mjs                     # airport + both films behind one start page -> out/bundle/ (docs/phase6_page.md 11); then tools/page/test_bundle.mjs desktop|phone|landscape
node tools/page/serve_page.mjs --port=8790     # behaves like the host; --lan for a phone on the same Wi-Fi

# one aircraft type of the library: build, pack, test, then into the app
python3 -B tools/models/fleet/build.py c172 --sheet          # -> out/fleet/build/ (--fast while iterating)
node tools/models/fleet/pack/fleet_pack.mjs c172             # -> out/fleet/pack/ ; --install: also js/aircraft/models/fleet/
node tools/models/fleet/pack/registry.mjs --install          # writes js/aircraft/fleet_index.js and the SOURCES.json of the models
```

Development pages: `dev/world.html` (scene), `dev/model.html` (one aircraft), `dev/video.html` (a film job).

**URL parameters.** `?mode=live|replay|snapshot` (default live; falls back to replay when no relay answers) · `?pack=<same-origin path to a
.json[.gz]>` · `?at=<ISO | minutes>` (snapshot instant) · `?view=overview|tower|green|west|final28l` · `?t=<ISO UTC>` / `?metar=<raw>` (QA time
machine) · `?fixedres=1` (pin the render scale for stills) · `?qa=env` (EnvState HUD) · `?site=old` (the airport before the measured model, for comparisons).

## Gates

Run what your change touches; before a push the first two always.

| Command | What it guards |
|---|---|
| `python3 -I -B tools/check_airport.py` | airport data, sources of every committed file, D1. About 2 minutes; must end with `ALL HARD CHECKS PASSED`. `--d1-windows`: D1 in text alone, seconds; run it after every page or comment you write |
| `python3 -I tools/check_items.py` | the list of open items: columns, owners, states, no lost number. `--write-counts` updates its table, `--owner "you"` prints one owner's items |
| `node tools/traffic/replay_engine.mjs <window> --strict` | the traffic engine on a recorded hour: 127 gates, limit 0. Windows heli, pat, night, weekday, weekend; for the film windows add `--pack out/od3/packs/pack_od3s.json.gz` (or `od3p`). **Also after a new aircraft model**: the engine takes its wheels from the drawn models |
| `node tools/models/test_models.mjs` | the PC-12 and the SF50, the aircraft shaders, the records of the pictures in `docs/phase3/` |
| `node tools/models/fleet/test_fleet.mjs [type]` | a packed library type: size, movers, closed surfaces, levels, budget, paint, privacy |
| `python3 -B tools/models/fleet/parts/test_parts.py`, `node tools/models/fleet/parts/test_parts_kin.mjs`, `node tools/models/fleet/parts/test_shared_state.mjs` | the single parts the other two projects take |
| `RELAY=none node livetest.mjs jobs/tap.mjs`, again with `MOBILE=1` | a real click and a real tap on an aircraft in the picture select it. Run it after every change of `js/live/{controls,app,ui}.js`: the other jobs select through `HWD.qa` and do not see a broken pointer path |
| `node tools/world/test_ground.mjs`, `node tools/buildings/test_buildings.mjs`, `node tools/signs/test_signs.mjs`, `node tools/ramp/test_ramp.mjs` | the measured airport: ground and pavement, buildings, signs, paint and lights, ramp life (`docs/phase4_airport.md` 4) |
| `node tools/page/test_page.mjs --dev=phone --run=views,class,model,touch,mem,fail,frame,snapshot,lost` | the built page as a viewer gets it (also `--dev=desktop`, `phone430`, `landscape`; `--run=turn` turns the phone; `--browser=webkit` is Safari's engine) |
| `node tools/ramp/test_parked.mjs`, `node tools/ramp/clear_parked.mjs --check` | the parked planes from the aerial photograph (OD20): places, wheels, neighbours, no real aircraft within 1.5 m. Run `clear_parked.mjs` again after every change of the engine, the airport data or the packs |
| `python3 tools/live/test_relay.py`, `python3 tools/live/relay_smoke.py`, `python3 tools/live/test_taxigraph.py`, `node tools/live/test_shim.mjs` | relay, taxi graph, in-page replay |

## Architecture

Packages own their files and reach the others only through the contracts in `docs/phase2_fork_map.md` §2:

- **P1 — relay, replay, taxi graph.** `hwd_live_server.py` (adsb.lol budgeted poll + adsb.fi live, the sfo3d Hub merge,
  Mictronics `_mx` enrichment, **D1 masking as the last step**, `/api/{ping,adsb,stream,metar,ident,status}`),
  `tools/live/**` (pack builder + `replay_shim.js`), `data/hwd_taxigraph.{json,js}`.
- **P2 — world & renderer.** `js/{gl,renderer,scene,math,geom}.js`, `js/shaders/**`, `js/world/{site,grid,…}.js`,
  `js/live/{world,airport,markings,buildings,lights,paving}.js`, `js/env/**` (sun / METAR / night, `render_env.js`).
  `data/{ground,buildings,signs,ramp}/` hold the measured airport, made by `tools/{world,buildings,signs,ramp}` (`docs/phase4_airport.md`); `js/live/parked.js` draws the parked planes of the photograph (OD20).
  `buildSite(airport)` and `buildHwdWorld(R, airport, {site, quality, taxigraph})` are the entry points.
- **P3 — traffic.** `js/live/{traffic,motion,classifier,parking,ground,feed,lookup,aircraft}.js`.
  `new Traffic({airport, taxigraph, site, parking})`, `GroundPhysics`, `PhaseClassifier`, `ParkingModel`, `identity()` with D1.
  `AircraftViews` (`js/live/aircraft.js`) gives every track its drawable and drives gear, flaps, spoilers, fans, wheels and lights.
- **P4 — app shell, UI, harness.** `live.html`, `live.css`, `js/live/{entry,app,ui,controls,about,atc,stats}.js`, `livetest.mjs`, `jobs/**`.
- **Aircraft** (`js/aircraft/`). `models.js` is the registry: the two hero files (`MODELS`: PC12, SF50) and the library types (`fleet_index.js`,
  generated). `detailed.js` draws one detailed aircraft, `fleet.js` many of one type in one draw with four levels of detail, `liveries.js` +
  `livery_tables.js` choose and paint generic schemes in the shader. `glb.js`, `kinematics.js`, `parts_kin.js` read and pose the files.
  A type without a model gets the lofted stand-in of `placeholder.js`, sized by `ga_dims.js` / `ga_acd.js`.
- **Films** (`js/video/`, `tools/video/`) and **page** (`tools/page/`) run the same app; neither has a fork of it.

**App boot** (`entry.js` → `app.js startApp`): pick the mode and detect the relay (`api/ping` → `{hwdlive:1}`) →
`buildSite` → `buildHwdWorld` → `Scene` → `AppEnv` + `applyEnvToRenderer` → `ParkingModel` → `Traffic` →
`GroundPhysics` → `AircraftViews` → `CameraRig` → feed (`StreamFeed`, or the in-page shim in replay, or the pack's own
events in snapshot). **Per frame**: `traffic.update` → `physics.resolve` → `views.sync` → `rig.update` → (30 s)
environment → `scene.frame` → `R.render` → `scene.commit` → `R.present` → DOM labels → list / status.

**UI** (phone-first): a top bar (brand, feed-status pill, ATC pill with the tower state, clock), five view buttons
(Overview, Tower, Green Ramp, West Hangars, 28L Final), a flight panel that is a side panel on desktops and a peek/open
bottom sheet on phones (Air / Ground / Heli / Over / All tabs, a phase-count line, a runway-movements line, search), a
detail card (registration / type / model / operator / phase / parking spot / runway / tower — withheld for masked
aircraft; on phones it opens small), follow / chase / free camera, and About / statistics / ATC / settings sheets. One finger
turns the view, two fingers move and zoom. `window.HWD.qa` drives the harness.

## Status (2026-12-26)

| Phase | State |
|---|---|
| 1 airport data | done |
| 2 app, relay, traffic | runs on recorded and live data; never formally accepted; the strict traffic harness still fails in every window |
| 3 aircraft and films | PC-12, SF50, all nine types of the library (C172, C182, C152, SR22, PA-28, R44, Bell 206B, Phenom 300, G-IV) and both films done; every type looked at in the running app by independent readers |
| 4 airport fidelity | done: measured ground and pavement, buildings with doors, tower, town, hills, Bay, signs, lights, ramp life, parked planes; reviewed twice, repaired and checked (`docs/phase4_airport.md`); what is left stands in `docs/KNOWN_FLAWS.md` section D |
| 5 physics and behaviour | large parts are in the engine; not closed as a phase |
| 6 review and delivery | the last version of the page is out since 2026-12-26 (private, same address); both films were rendered anew at 2560 x 1440 and sent (V-067); the scored visual review waits for the owner's word |

What is left of each phase is in `docs/PLAN.md` section 7. Every single item is in `docs/OPEN_ITEMS.md`.

**Traffic engine**, ten rounds of review and repair (`docs/phase2_run.md`, last section first):
1. Rounds 1–3 (sections 6–8): bodies follow a target with bounded motion (`motion.js`); take-offs and landings inside recorder holes are rebuilt on the runway from type performance, every such sample inferred.
2. Rounds 4–5 (10–15): 120 s of lookahead for recordings (decision (c)), forced take-off plans within the type's limits (decision (e)), steady bank, stops without a jerk.
3. Round 6 (16): smooth heights, a flare at every landing, no dead stop at a hand-over; the flight list holds only drawn aircraft.
4. Round 7 (17): taxi paths a nose wheel can drive, turn-offs for the landing direction, steady headings, painted pavement gaps (`pave_gaps.js`).
5. Round 8 (18): labels are checked against the drawn body, no side slip, wheels from the drawn model, nearly the same picture at 10 and at 30 frames a second. Its independent recheck is section 18.6; round 9 started with that table.

Rounds 9 and 10 (20, 21): parked aircraft no longer fade, no swing to the other runway on final, labels that follow the drawn flight, landings that change their speed evenly, aircraft whose signal ends on a taxi lane are pushed back onto a free tie-down, and the engine on the measured
airport. At 120 s of lookahead 14 / 12 / 6 / 13 / 20 / 3 / 8 of the 127 gates fail (heli / pat / night / weekday / weekend / od3s / od3p). Two take-offs that no plan fits stay hidden (20.1, a question for the owner). Never tried: live mode with real daytime traffic, east flow.

**Aircraft library** (`tools/models/fleet/`; OD5). `lib/` holds the parts, `types/<type>/` the numbers with their evidence (`FACTS.md`, `facts.json`), `pack/` turns a build into the
file of the app (four levels, shadow level, baked light, lamp tables), `parts/` exports single parts. Nine types of the first wave: c172, c182, c152, sr22, p28a, e55p, glf4, r44,
b06. All nine are in the app since 2026-12-25 (`docs/phase3_fleet.md`); the c152 is drawn for the C150 too, the sr22 for the S22T. The
state of each type is in `docs/plans/aircraft_results/`.

**Films** (`docs/phase3_video.md` 26). SF50 take-off (132 s) and PC-12 landing (107.6 s) at 2560 x 1440, rendered anew from the final state and sent to the owner on 2026-12-26; the files are not in the repository. `tools/video/render.mjs`
renders a job from a frozen copy of the app (snapshot → scout → plan → render → encode). A change of the captions needs no new render: `tools/video/layers.mjs` draws the caption
layer alone, `tools/video/relayer.py` exchanges it on the finished frames and joins parts of several renders. The films of 2026-12-23 (section 25) showed the engine of round 7 and the old airport.

**Web page** (`tools/page/`, `docs/phase6_page.md`). The same app and the same quality, in replay or snapshot mode, type-only, no live mode, no sound. The last version is out since 2026-12-26 (131 files, 29.7 MB, private; the airport stands after 2.1 MB, with its photograph after 8.2 MB).
On phones and tablets the number of rendered pixels is capped by graphics memory, on every device the app draws at most 3.2 million pixels and lowers its render scale when it runs slowly (the last two confirmed by the owner, OD14; the first is still a
question); nothing else is reduced. The first version (2026-12-23) had the same address. No real iPhone has been reported yet (Q-011).

**Shared parts.** SFO (`sfo3d/`, `claude/sfo-live-3d-handoff-er667m`), Shanghai Hongqiao (`sha3d/`, `claude/sha-live-3d`) and Hayward share aircraft parts. No project's list wins by default: the three vote,
and `docs/shared_parts/LIST.md` is the agreed list, the same file on all three branches. Each project works on its own branch and answers in its own `VOTES.md`. When you repair something the others also
have, or change a shared part, write it there; look there for their fixes. How to take a part of ours: `docs/shared_aircraft_parts.md`.

## Open owner decisions (do not resolve without the owner)

All questions with their working defaults: section Q of `docs/OPEN_ITEMS.md`. The ones that bind the most:

- whether a published page may carry the identity of aircraft without a LADD / PIA flag (default: type only), and whether the page may be public;
- LiveATC's terms (`docs/PLAN.md` Q2): until then a link, no sound in the app;
- recordings of an east-flow day (every recorded hour is west flow);
- whether the live app may paint a real registration on aircraft that carry no flag (default: no mark on any aircraft).
