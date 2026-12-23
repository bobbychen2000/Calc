# Phase 6 — the shareable page

Written 2026-12-22, last changed 2026-12-23. The owner wants a link that opens on an iPhone, with the full-quality version (OD1, OD2). `tools/page/build_page.mjs` writes that page
into `out/page/` (gitignored); the orchestrator publishes it as an artifact. The page replays a recorded hour (or one instant of it), asks no other
server for anything and shows every aircraft by type or by class only. **[obs]** = measured or read here, **[inf]** = a choice.

```bash
node tools/page/build_page.mjs                                   # -> out/page/ + out/page_work/publish.json (exit code 1 on any failed check)
node tools/page/serve_page.mjs --port=8790                       # a server that behaves like the host; --lan to open it from a phone on the same Wi-Fi
node tools/page/test_page.mjs --dev=phone --run=views,class,model,touch,mem,fail,frame,snapshot,lost   # desktop | phone | phone430 | landscape; pictures in out/page_test/
node tools/page/test_page.mjs --dev=phone --run=turn --browser=webkit   # Safari's engine, where Playwright has it (PLAYWRIGHT_BROWSERS_PATH)
RELAY=none OUT=out/page_test/lowsun W=960 H=540 node livetest.mjs jobs/lowsun.mjs                  # section 5
```

## 1. What the host allows, and what the page does about it

| Host (its own guide, read on 2026-12-23) | The page |
|---|---|
| `index.html` is one complete document that begins with `<!DOCTYPE html>`; a `<title>` of two to four words, right after it the host's search text (two to four plain sentences, under 600 characters) | written by `tools/page/page_text.mjs` (`TITLE`, `SEARCH`, `indexHtml`), its form is checked in every build; no other tag for the host |
| a `width=device-width` viewport, `viewport-fit=cover` only with `env(safe-area-inset-*)` padding | so; `live.css` keeps every bar inside the four safe areas |
| js, css, json, csv, images, woff2 are served; `.glb`, `.bin`, `.gz` are not | every binary file is base64 in js modules (`export default '…'`), in parts of 2.4 MB (3.1 MB of text) |
| no other server except script libraries | no library is used, no request leaves the page (counted in every test) |
| 32 MiB a file, 256 files a publish, 64 MiB in all | checked; `out/page_work/publish.json` splits the publishes at 256 files |
| every file is reviewed before outsiders can open the page: no file with several hundred `data:` addresses, no embedded archive or PDF | checked in every build |
| each viewer has an own origin; `localStorage` may throw | every access is in try / catch; without a store the page only forgets its settings |
| only a `#name` survives in the address | `#snapshot` and `#replay` choose the mode; the Settings sheet sets them, and goes to another quarter of the hour |
| the page sits in a sandboxed frame: no dialogs of the browser, no downloads by script, no `window.open`; plain links to other sites work | nothing of that is used; tested in such a frame, with `fetch()` refused altogether |

**How the app gets its files.** The app is the same code as `live.html`. `tools/page/boot.js` runs first: it answers the app's `fetch()` from the js modules listed
in `assets/manifest.js` (three tries a part), refuses every other address, and tells the app how much has arrived. The builder reads the list of aircraft files
from `js/aircraft/models.js` (`MODELS`, any file address in it) and from `js/aircraft/fleet_index.js` (`FLEET`) when that file is there: **a new type needs no
change in the builder**. Program files are found by following the imports from `js/live/entry.js`; their comments are taken out by TypeScript.

**What the builder refuses** (exit code 1, no publish plan), besides the host's limits:
- A licence notice that got lost. The header of a source that names a copyright, "(c)", the ODbL or a licence goes onto the page whole: the two maps of asphalt
  (`js/aircraft/pave_naip.js`, `js/live/pave_gaps.js`), the triangulation, the ephemeris, the airport data and others.
- A working word of this project in any file: branch names, the name of the notes file. Without TypeScript the comments stay in the program, some of them
  hold such words, and the build fails: install it (`npm install -g typescript`).
- An identity or a type that may not be there (section 3). How a model was built (`_provenance` of the model notes) is left out.

## 2. Order of loading

1. Program, airport data and the recorded hour, with "n of m files" on the first screen. A file that is missing here: a message and a "Try again" button. The script that
   plays the hour is asked for early by `boot.js`, and not at all for the frozen instant, which does not use it.
2. The airport is drawn. The ground photograph gets at most 6 s before the page opens without it (drawn grass until it is there).
3. The detailed aircraft, two files at a time, only the types that are in the picture: "Loading 1 detailed aircraft: 4.7 of 11.2 MB", then "Preparing …" while
   the model is unpacked. Until then the stand-in of the type is drawn.
4. A file that does not come is named in one line for 20 s (model: "a plain stand-in is shown"; photograph; traffic) and the page goes on. Without the traffic the clock,
   the sun and the tower follow the recorded hour from its start all the same, never the present time (which may be night).

## 3. Modes and privacy

- **Replay** (default) and **snapshot** ("One instant, frozen": the busiest instant of the hour). Live mode is not offered. The status says "Recorded hour" or
  "Recorded instant". The ATC button links to LiveATC.net (D2). The page has no sound.
- **Pack.** Built by `tools/live/build_replay.py --pack weekend --flagged-types class` with the 120-s lookahead of decision (c). The builder refuses a pack with one record that is not type-only, one key
  that is not a random one, or an identity field. The page's copy leaves out the build date, the count of flagged aircraft and the name of the recording it was cut from, and says
  "a Sunday from noon to 1 pm in November 2026" instead of the date. The recording's clock values stay in it: the sun and the weather need them.
- **Identity check** (`tools/page/check_ident.py`, part of every build): all registrations, callsigns and addresses the recording holds for that hour (780) against every
  file of the page, the JSON of the aircraft models included. Planted ones were found in each place (text, json string, comment, model), a clean file passes.
- **Types that would point to a flagged aircraft are given as classes** (decision on Q-003). A type that flew in the page's hour only on aircraft with a privacy flag (LADD,
  PIA) is replaced by its class where the page's pack is made: `Business jet`, `Jet airliner`, `Piston single`, `Piston twin`, `Turboprop single`, `Turboprop twin`,
  `Helicopter`, `Glider`. The class stands in the type field, so the label, the list, the search, the card, the counts, the drawn stand-in and the traffic engine know
  nothing else. Which types these are is worked out from the recording at build time; only their number is printed. `js/live/replay_classes.js` gives each class its
  size and speeds: the median of the class in the FAA table [inf]. The engine therefore flies such an aircraft with the speeds and limits of its class.
- **The airport data set of the page names no aircraft types.** The committed one lists the types seen at each parking spot over days of recordings; beside the recorded
  hour they could undo the point above. The page's copy, the loaded one and the offered one, goes without them. The app never read them.
- **Type check** (same script, in every build): the types that only flagged aircraft flew are counted once more, from the raw recording, and searched in every file, with
  the names the FAA table gives them. Generic lists of types (`js/aircraft/`, the model files, the keys of a table) may name any type.
- **Type only is not anonymous.** Somebody who has another record of the same hour can match an aircraft by place and time. That is inherent in showing real positions,
  and the About sheet says so in one sentence (Q-004).
- **About sheet**: the page's own section first (recorded hour, type only, classes, positions and times are real, what is observed and inferred, all paint is generic, which
  types have detailed models, no live mode and no sound, the five data files under the ODbL), then the app's text with every notice of `docs/ATTRIBUTION.md`.

## 4. The phone

- **Touch.** One finger turns and tilts, two fingers move, pinch to zoom, twist to rotate (a twist counts after 7° [inf], so a pinch does not turn the view). A tap selects
  the aircraft or its label; a finger that starts on a label turns the view like anywhere else. The mouse is as before: drag moves, right-drag turns.
- **The page itself does not zoom or scroll**: `touch-action`, Safari's gesture events, 16-px fields (Safari zooms into smaller ones). Nothing under a finger is redrawn.
- **Sheets and the selected aircraft.** The card opens small (name, phase, one line of numbers, Follow / Chase / Free / Details); the view buttons make room for it. The
  app measures what bars, card and sheets cover, and the camera looks lower by just the angle that puts the followed aircraft in the middle of the free part.
- **Height.** `dvh`, safe areas on all four sides, and the canvas itself is followed (ResizeObserver), once the size has been still for 0.18 s: an address bar that
  slides away does not make the render targets anew at every step. A canvas that gets a new size is empty until it is drawn; the new size is therefore only noted and
  given at the start of the next animation frame, which draws at once. Before, the adjustment of the render scale could give it after the drawing, and a turned phone
  showed black until the next frame.
- **Tower view.** The cab is 13 m above the field, so both runways lie within 3° below the horizon. The view has a long lens (36° high on wide screens, 28° on upright
  ones, turned to where no hangar stands before the runways) and is aimed again when the phone is turned, as long as nobody has moved it.
- **Card.** Its text scrolls by itself above the camera buttons and fades at the lower edge while there is more; no line lies under the buttons.
- **"inf" markers.** In the list the phase text and the marker are elements of their own: a long text loses letters, the marker stays whole. The small card marks its altitude too.
- **Graphics memory.** Counted with `tools/page/gpu_meter.js` [obs], section 6. The renderer needs 121 bytes for each rendered pixel (4 x MSAA in half-float), 201 MB for the three
  shadow maps and about 125 MB for the ground textures, whatever the screen. At pixel ratio 3 an iPhone's 1170 x 2532 pixels alone would be 360 MB. On touch devices the
  picture is therefore scaled so that everything together stays below 640 MB on a phone and 1 GB on a tablet [inf: iOS publishes no limit; chosen by judgement, not measured on a
  device]. This is a cap by memory, not a quality tier: shading, shadow maps, textures, models and MSAA are the same everywhere.
- **Lost graphics context.** iOS takes it from a page in the background or when memory runs out. The page says so and starts again by itself, at the same view and the same
  place in the recording; when the page was in view at the time (so memory may be the reason) with one third fewer pixels. By itself at most twice in five minutes, then on a tap.

## 5. Exposure at a low sun

`js/env/render_env.js` had one exposure from noon down to a sun 8° high (+0.25 between 8° and 2°, then the night ramp). `lowSunBoost` now opens it evenly by 0.8 stops between
25° and 6° and carries that through sunset into the night ramp. It never gets darker as the sun goes down; above 25° and below −6° nothing changes. How far is a choice of
appearance [inf]. The same scene drawn both ways (`jobs/lowsun.mjs`; mean brightness of the ground part of the picture, 0-255, view along the runways) [obs]:

| Sun | exposure before → after | stops | ground before → after |
|---|---|---|---|
| 36° (noon), 30° | 0.450 → 0.450 | 0 | 145, 132 → the same |
| 20° | 0.450 → 0.507 | +0.17 | 101 → 109 |
| 12° | 0.450 → 0.702 | +0.64 | 64 → 90 |
| 8° | 0.450 → 0.770 | +0.77 | 42 → 66 |
| 4° | 0.635 → 0.957 | +0.59 | 27 → 40 |
| 2° | 0.700 → 1.141 | +0.70 | 16 → 27 |
| 0° | 0.826 → 1.280 | +0.63 | 9 → 16 |
| −3° | 1.339 → 1.521 | +0.18 | 2 → 3 |

All pairs were looked at: paint, tie-down marks and grass can be made out again at 12° to 2°, the sky keeps its colours and the bright strip above the horizon does not burn out. The first version
(between 25° and 6° only) left 4° and 0° as dark as before, so the opening was carried on. **Still too dark: after sunset.** At −3° the ground is nearly black whatever the exposure, because the
renderer's skylight is weak there; that is a matter of the sky, not of this curve, and was not touched.

**The videos.** Their tree has its own copy of this file, so nothing changes for the two that are being rendered. `tools/video/jobs/S.template.json` carries `"ev": 0.8`, which
made up for the old exposure: a new render from this tree must set it to 0, or the picture gets 0.8 stops too bright.

## 6. Tests

Chromium only: Playwright's WebKit is not installed here, so "phone" means Chromium with an iPhone's screen, touch and user agent, on software rendering. **A real iPhone has not
been tried.** The server sends a content policy like the host's and serves web types only.

**Sizes** (the build of 2026-12-23; the hour of the default pack, models C172 and PC-12) [obs]

| Part | Files | MB |
|---|---|---|
| program (modules, style sheet, boot script, page) | 69 | 1.6 |
| airport data, taxiway graph; indexes of the models and the photographs | 5 | 1.3 |
| recorded traffic | 1 | 1.7 |
| ground photographs | 2 | 6.0 |
| aircraft models (base64) | 6 | 17.2 |
| data offered under the ODbL, not loaded by the page | 3 | 2.7 |
| all | 86 | 30.6 |

**Graphics memory** at pixel ratio 3, 390 x 844, one detailed model on the screen [obs]: canvas and render targets 880 x 1905 (2.26 of the 3 pixels of the ratio), 546 MB asked for (shadow
maps 201, ground 120, multisampled targets 134, other targets 73, meshes 18) and about 20 MB for the canvas. Without the cap the 1170 x 2532 pixels would have needed about 730 MB.

**Checks** (`tools/page/test_page.mjs`; every picture was looked at)

| Run | Where | Result |
|---|---|---|
| views: first picture, five views, small card, full card, chase, About, ATC, statistics, settings, list | 390 x 844, 430 x 932, 844 x 390, 1280 x 720 | every control at least 44 px (touch screens), on the screen and not covered; no sideways scroll; console clean; no request to another server; no missing file |
| the followed aircraft against bars and sheets | 390 x 844, 430 x 932 | in the free part with the small card, the full card, Chase, and the ATC sheet open |
| touch | 390 x 844 | one finger turns, two move and zoom, no page zoom, tap on a label selects, a finger on a label turns, a canvas that changes its height is followed |
| first visit over 20 Mbit/s, 60 ms | 390 x 844 | 0.9 MB until the airport is drawn, 7 MB with the photograph, then the models |
| half-float targets only, 4096-px textures, both stores throw | 390 x 844 | runs, same picture |
| sandboxed frame, `fetch()` refused by the policy | 390 x 844 | runs, models and ground photograph included |
| `#snapshot`, back to the hour by the settings, a jump to the middle of it | 390 x 844 | frozen instant with 17 aircraft; then running |
| model, photograph, traffic or taxi graph files answered with 500 | 390 x 844 | the page runs and names what is missing; without the graph the aircraft move freely |
| context taken away | 390 x 844 | message, then back at the same view and place in the recording |
| each detailed model from close (a second build, `--window=weekday`) | 390 x 844 | loaded with its megabytes counted, drawn, named on the card |
| the normal app: `jobs/phone_ui.mjs`, `jobs/views.mjs`, `jobs/relaycheck.mjs` | 390 x 844, 1280 x 720 | 40 controls without a fault, all views and sheets, console clean; relay found, aircraft drawn. Two console errors with the relay: it answers the weather request with HTTP 502, as `hwd_live_server.py` documents for hours it has no report for |

The first version failed the tap check: on slow frames the time between finger down and up was measured when the frame got round to it, not when it happened. It now uses the
events' own times.

## 7. Publishing

`out/page_work/publish.json` lists the publishes. With the present models one is enough: `index.html` as the page, `root: out/page`, every other file under its own path. With more
than 60 MB: the program, the textures and the first models go first, the rest in further publishes to the same address; until they are there those types are shown as stand-ins.

## 8. Not done, left open

- **A real iPhone** (or Safari at all): the frame rate, the 640-MB budget, the return after a lost context and the safe areas are checked only in Chromium with an iPhone profile.
- **Load time on a phone** is not known: software rendering on a busy machine says nothing about it (5 to 60 s here until the airport shows).
- After sunset the ground is nearly black (section 5).
- The base64 text of a model stays in the browser's memory after it is unpacked (modules cannot be let go): about 1.35 times the file size for each type.
- `js/live/about.js` still describes the former touch controls; `js/live/entry.js` puts the right ones in their place (`controls.js CONTROLS_HTML`).
- A camera that follows an aircraft parked beside a hangar can stand behind that hangar at first; one finger turns it away.
- In the default hour only light singles come near the airport with a detailed model so far; more types appear as they are added to `js/aircraft/fleet_index.js`.

## 9. Independent check (finished: not ready to publish; its repairs have not started)

A second reader built the page twice from the tree and walked through it with real taps in WebKit 26.6, the engine of Safari, at 390 x 844, and in Chromium at
four sizes. This corrects section 6, which says that no WebKit was available. **Still nobody has opened the page on a real iPhone.**

- **Passed:** first load, all views, label tap, card small and full, follow and chase, list, search, About, settings, turning the phone, 15 s behind another
  tab, lost graphics context, sandboxed frame with `fetch()` refused, four kinds of missing file, a slow line. Its own search of every file against all
  addresses, registrations and callsigns of the recording found nothing.
- **To repair before publishing** (numbers of `docs/OPEN_ITEMS.md`): project words in three files (W-017), two data files without their ODbL notice (W-031),
  almost black airport at Dawn, Dusk and Night (W-030), the cut 'inf' marker in the flight list (W-032), types of flagged aircraft in a dated hour (Q-003).
- **Small:** W-021 and W-034 to W-037.
- **Then:** build `out/page` once from the final tree, run `tools/page/test_page.mjs` on exactly that build, publish it (W-033). The builds that lie in `out/`
  are out of date.
