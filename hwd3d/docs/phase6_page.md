# Phase 6 — the shareable page

Written 2026-12-22, last changed 2026-12-26 (section 10: the last version). The owner wants a link that opens on an iPhone, with the full-quality version (OD1, OD2). `tools/page/build_page.mjs` writes that page
into `out/page/` (gitignored); the orchestrator publishes it as an artifact. The page replays a recorded hour (or one instant of it), asks no other
server for anything and shows every aircraft by type or by class only. **[obs]** = measured or read here, **[inf]** = a choice.

```bash
node tools/page/build_page.mjs                                   # -> out/page/ + out/page_work/publish.json (exit code 1 on any failed check)
node tools/page/build_page.mjs --sum                             # builds nothing: one sum over the files in out/page as they are now (section 7)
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
| 32 MiB a file; 256 files and 64 MiB in one publish | checked; `out/page_work/publish.json` names every file with its place on the disk and its place in the page, and splits what is more into several publishes |
| every file is reviewed before outsiders can open the page: no file with several hundred `data:` addresses, no embedded archive or PDF | checked in every build |
| each viewer has an own origin; `localStorage` may throw | every access is in try / catch; without a store the page only forgets its settings |
| only a `#name` survives in the address | `#snapshot` and `#replay` choose the mode; the Settings sheet sets them, and goes to another quarter of the hour |
| the page sits in a sandboxed frame: no dialogs of the browser, no downloads by script, no `window.open`; plain links to other sites work | nothing of that is used; tested in such a frame, with `fetch()` refused altogether |

**How the app gets its files.** The app is the same code as `live.html`. `tools/page/boot.js` runs first: it answers the app's `fetch()` from the js modules listed
in `assets/manifest.js` (three tries a part), refuses every other address, and tells the app how much has arrived. The builder reads the list of aircraft files
from `js/aircraft/models.js` (`MODELS`, any file address in it) and from `js/aircraft/fleet_index.js` (`FLEET`) when that file is there: **a new type needs no
change in the builder**. Program files are found by following the imports from `js/live/entry.js`; their comments are taken out by TypeScript.
Since the measured airport (2026-12-25) the ground pictures come from `js/world/tex/pictures.json`: every file named in it is packed, and the build fails if one is missing. A data file whose head
names the ODbL is offered under it at its own address, with its line in the About sheet (`OFFERED` in the builder); one without a line there stops the build. The first build with them: 43.0 MB with eight detailed types.

**What the builder refuses** (exit code 1, no publish plan), besides the host's limits:
- A licence notice that got lost. The header of a source that names a copyright, "(c)", the ODbL or a licence goes onto the page whole: the pavement, the buildings,
  the town, the paint, the triangulation, the ephemeris, the airport data and others.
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
- **Types that would point to a flagged aircraft are given as classes** (decision on Q-003; W-039). A type that flew in the page's hour, or in the part of the sky the app draws (5 NM, 3,000 ft; since 2026-12-26), only on aircraft with a privacy flag (LADD,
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
  shadow maps and (since the measured airport) about 510 MB for ground pictures, pavement, meshes and aircraft, whatever the screen. At pixel ratio 3 an iPhone's 1170 x 2532 pixels alone would be 360 MB. On touch devices the
  picture is therefore scaled so that everything together stays below 935 MB on a phone and 1,145 MB on a tablet (640 MB and 1 GB until 2026-12-25; raised so that the picture keeps its sharpness with the new airport, U-009) [inf: iOS publishes no limit; chosen by judgement, not measured on a
  device]. This is a cap by memory, not a quality tier: shading, shadow maps, textures, models and MSAA are the same everywhere.
- **Lost graphics context.** iOS takes it from a page in the background or when memory runs out. The page says so and starts again by itself, at the same view and the same
  place in the recording; when the page was in view at the time (so memory may be the reason) with one third fewer pixels. By itself at most twice in five minutes, then on a tap.

## 5. Light at a low sun and after sunset

**Exposure from noon to sunset** (2026-12-22)

`js/env/render_env.js` had one exposure from noon down to a sun 8° high (+0.25 between 8° and 2°, then the night ramp). `lowSunBoost` now opens it evenly by 0.8 stops between
25° and 6° and carries that through sunset into the night ramp. It never gets darker as the sun goes down; above 25° nothing changes. How far is a choice of
appearance [inf]. The same scene drawn both ways (`jobs/lowsun.mjs`; mean brightness of the ground part of the picture, 0-255, view along the runways) [obs]:

| Sun | exposure before → after | stops | ground before → after |
|---|---|---|---|
| 36° (noon), 30° | 0.450 → 0.450 | 0 | 145, 132 → the same |
| 20° | 0.450 → 0.507 | +0.17 | 101 → 109 |
| 12° | 0.450 → 0.702 | +0.64 | 64 → 90 |
| 8° | 0.450 → 0.770 | +0.77 | 42 → 66 |
| 4° | 0.635 → 0.957 | +0.59 | 27 → 40 |

All pairs were looked at: paint, tie-down marks and grass can be made out again, the sky keeps its colours and the bright strip above the horizon does not burn out. Below 4° the next part has taken over.

**The light after sunset** (2026-12-23; `docs/OPEN_ITEMS.md` W-030, R-013). At Dawn, Dusk and Night the airport was black. The cause was the sky, not the exposure: light scattered more than once stood in the shader
as one number for the whole sky that ran out at −3.8°, and the night had a floor of light that shows as 3 of 255. The ground was darkest at −4° and got brighter again towards the night. Now, below a sun 4° high:

- **The sky** (`js/shaders/common.js` `SKY_PRECOMPUTE_FS`). Light scattered more than once is worked out along each line of sight from the height of the sun as seen from that place in the air, and the sunlight
  passes the ozone layer. Both come from the sky of the Shanghai Hongqiao project (its table fitted by one curve; the ozone colours set by comparing the two skies). Before any gain our light of the whole sky at 0°, −3° and −6° is
  1.2, 1.2 and 1.5 times theirs, while it falls to a 140th. New to see: a blue sky overhead with orange below it, and opposite the sunset the dark band of the Earth's shadow under a pink one.
- **Units of the night** (`js/env/render_env.js` `TWI`, `twilight()`). The real light falls more than ten thousand times between 4° and −9°. The night here is drawn at an exposure of 2.4, which suits lamps and windows. The light of the sky
  is brought into these units step by step, the picture of the sky by less than its light on the ground, so the sky does fade. The exposure itself opens by up to 0.43 more between 4° and −9° and never above the night's 2.4,
  so runway lamps and lit windows are nowhere brighter than they are at night.
- **Night.** The town's lamps are not drawn one by one; their light falls on everything (3.5 times the old floor, neutral instead of blue) and glows faintly at the horizon.
- **Clouds** (`js/renderer.js` `setupSky`). Under a cloud deck the light after sunset is greyer and up to a fifth weaker, otherwise an overcast evening got brighter after 4°. The lamps light a deck from below, not on its top (`js/shaders/env.js`).

How bright each step looks is a choice of appearance [inf], solved so that the ground gets darker evenly. Mean brightness, 0-255, 960 x 540, evening, clear sky, before → after [obs]; "sky" is the top eighth of the view along the runways:

| Sun | exposure | ground, along the runways | ground, overview | sky |
|---|---|---|---|---|
| 8° | 0.770 → the same | 68 → 68 | 75 → 75 | 148 → 148 |
| 4° | 0.957 → the same | 42 → 42 | 49 → 49 | 143 → 143 |
| 2° | 1.141 → 1.292 | 29 → 41 | 35 → 48 | 134 → 144 |
| 0° | 1.280 → 1.665 | 16 → 40 | 21 → 46 | 108 → 140 |
| −1° | 1.356 → 1.786 | 12 → 39 | 15 → 45 | 91 → 135 |
| −2° | 1.439 → 1.869 | 7 → 38 | 9 → 44 | 70 → 124 |
| −3° | 1.521 → 1.951 | 3 → 38 | 4 → 42 | 48 → 115 |
| −4° | 1.629 → 2.051 | 1 → 36 | 1 → 40 | 25 → 109 |
| −6° | 1.959 → 2.228 | 1 → 30 | 2 → 34 | 3 → 81 |
| −9° | 2.367 → 2.375 | 3 → 21 | 3 → 23 | 0 → 30 |
| −12° | 2.400 → the same | 3 → 17 | 3 → 20 | 0 → 13 |
| −18° | 2.400 → the same | 3 → 16 | 3 → 19 | 0 → 13 |

- **Even.** 43 steps between 4.1° and −14°: no jump, no step back (up to 0.4 of wobble from aircraft and runway lamps in the picture). The same in 14 steps under few, broken
  and overcast clouds; under scattered ones, whose shadows drift through the picture, one value stands out by 1.5.
- **Nothing changed by day.** The same frozen instant without aircraft, drawn by the old and the new program at noon, 20°, 8°, 6°, 5° and 4.05° in two views: not one byte differs.
- **The choices of the settings sheet**, 390 x 844, overview, middle of the picture: Day 152 → 152, Dawn (−3.4°) 2 → 41, Dusk (−4.1°) 2 → 43, Night 3 → 19.
- **Looked at**: overview, tower, along the runways, towards the sunset and away from it, Green Ramp, West Hangars, 28L approach with its lamps, an overcast evening, a parked aircraft with a detailed model and one with a stand-in from
  9 to 30 m. Pavement, grass, roofs, paint and aircraft are told apart in all of them; windows, runway, approach-slope and aircraft lamps stay the brightest things; no steps in the sky. Burnt-out
  share of the picture with the approach-slope lamps at −3°: 0.06 → 0.07 % (they shine at their day level until it is dark, as before).
- **Browsers.** WebKit 26.6 gives the same values, and so does a browser that refuses 32-bit float targets.
- **Cost.** The shader work per frame is the same (median frame here in software 1.16 → 1.17 s). The sky is drawn anew when the sun has moved by 0.1°, as before, in the same time (0.65 s here in software, before 0.6 to 0.7 s).

Left: at night the apron has no lamps, because no source gives their places, and the town below the overview has no street lights. Without a sun nothing lies in shade: aircraft and hangars stand on the ground without a darker patch under them.
Measure with `SUN=8,4,2,0,-3,-6` in front of `jobs/lowsun.mjs`; its "before" pictures show the exposure of the first table only and are not the former picture below 4°.

**The videos.** Their tree has its own copy of this file, so nothing changes for the two that are being rendered. `tools/video/jobs/S.template.json` carries `"ev": 0.8`, which
made up for the old exposure: a new render from this tree must set it to 0, or the picture gets 0.8 stops too bright.

## 6. Tests

On software rendering, in two browsers: Chromium with an iPhone's screen, touch and user agent, and WebKit 26.6, the engine of Safari, with the same profile. **A real iPhone has
not been tried.** The server sends a content policy like the host's, serves web types only and refuses an `index.html` that is not a complete document.

**The tested build**, made once from the final tree on 2026-12-23 [obs]: 87 files, 30.42 MB, sum `ef53252b0ae722de1be37c2b572b4c5fb266a91351253f412fdcf08e38e95800` (section 7). Everything in this section
was run on exactly these files, one step after the other, except where a row says otherwise; the sum was the same before and after. The hour of the default pack, models C172 and PC-12.

**Sizes** [obs]

| Part | Files | MB |
|---|---|---|
| program (modules, style sheet, boot script, page) | 70 | 1.6 |
| airport data, taxiway graph; indexes of the models and the photographs | 5 | 1.2 |
| recorded traffic | 1 | 1.7 |
| ground photographs | 2 | 6.0 |
| aircraft models (base64) | 6 | 17.2 |
| data offered under the ODbL, not loaded by the page | 3 | 2.6 |
| all | 87 | 30.4 |

**Graphics memory** at pixel ratio 3, 390 x 844, one detailed model on the screen [obs]: canvas and render targets 880 x 1905 (2.26 of the 3 pixels of the ratio), 546 MB asked for (shadow
maps 201, ground 120, multisampled targets 134, other targets 73, meshes 18) and about 20 MB for the canvas. Without the cap the 1170 x 2532 pixels would have needed about 730 MB.

**Checks** (`tools/page/test_page.mjs`, and in WebKit a walk through the page with real taps; every picture was looked at) [obs]

| Run | Where | Result |
|---|---|---|
| views: first picture, five views, small card, full card, chase, About, ATC, statistics, settings, list | Chromium, 390 x 844, 430 x 932, 844 x 390, 1280 x 720 | every control at least 44 px (touch screens), on the screen and not covered; no sideways scroll; every "inf" marker of the list whole, also beside a phase text far too long for its row; the last line of the full card above its buttons; console clean; no request to another server; no missing file |
| walk with real taps: first picture, five views, tap on a label, small and full card, Chase, Free, Follow, list with its five tabs, search with and without a hit, tap on a row, About, ATC, statistics, settings | WebKit, 390 x 844 | all steps passed, console clean |
| the four lights of the settings, chosen by tap, in three views | WebKit, 390 x 844 | table below |
| the phone turned six times, WebKit filming its own output (`--run=turn`) | WebKit, 390 x 844 | 1,043 frames, none black, darkest 134 of 255. With the size given after the frame's drawing (before the repair), three of six turns showed black for 1 to 1.6 s at the speed here |
| 15 s behind another tab; context lost once while hidden and twice in view; jump to the middle of the hour; one instant and back | WebKit, 390 x 844 | the scene goes on; a hidden page waits and starts again on return; the third loss waits for a tap, the tap starts it; the clock stands in the instant and runs again in the hour |
| an aircraft shown by class, one of each class of the hour | Chromium, 390 x 844 | label, list row and card say the class, the stand-in of the class is drawn |
| the followed aircraft against bars and sheets | Chromium, 390 x 844, 430 x 932 | in the free part with the small card, the full card, Chase, and the ATC sheet open |
| touch | Chromium, 390 x 844 | one finger turns, two move and zoom, no page zoom, tap on a label selects, a finger on a label turns, a canvas that changes its height is followed |
| the detailed C172 from close | Chromium and WebKit, 390 x 844 | loaded, drawn, named on the card |
| the detailed PC-12, which this hour never shows (below) | Chromium and WebKit, 390 x 844 | the recording was handed out with PC12 written in place of C172, in the test only: the model arrived, was drawn and named on the card; the five files give the source file back byte by byte |
| first visit over 20 Mbit/s, 60 ms | Chromium, 390 x 844 | airport on the screen after 11.5 s with software rendering; 0.9 MB until the airport is built, 7.0 MB with the photograph, 8.6 MB with the first detailed model |
| half-float targets only, 4096-px textures, both stores throw | Chromium, 390 x 844 | runs, same picture |
| sandboxed frame, `fetch()` refused by the policy | both browsers, 390 x 844 | runs, models and ground photograph included |
| `#snapshot`, back to the hour by the settings, a jump to the middle of it | Chromium, 390 x 844 | frozen instant with 17 aircraft; then running; no warning of the browser about an unused file |
| model, photograph, traffic or taxi graph files answered with 500 | both browsers, 390 x 844 | the page runs and names what is missing; without the graph the aircraft move freely; without the traffic the clock starts at the recorded hour |
| context taken away | Chromium, 390 x 844 | message, then back at the same view and place in the recording |
| the normal app: `jobs/views.mjs`, `jobs/smoke.mjs` | Chromium, 390 x 844, 1280 x 720 | all views, sheets and cards, console clean; the privacy scan read the list, the labels, the sheets and all 29 and 31 cards against 780 identities and found nothing. With the relay 9 aircraft drawn after 80 s, and two console errors: it answers the weather request with HTTP 502, as `hwd_live_server.py` documents for hours it has no report for |

Run on earlier builds only: the turned phone at 430 x 932, `--run=class` in WebKit, the models of the hour `--window=weekday`, `jobs/phone_ui.mjs`, `jobs/relaycheck.mjs`.

**The PC-12 was in the first version but never in its picture** [obs]. The builder packed every type that occurs in the recorded area of 8 NM; the app draws what is within 5 NM, and there is no PC-12 among those 52 of the 142 aircraft. Its model was half
of the page. Since 2026-12-26 (W-039) only the models of types that come into the picture, or stand parked on the photograph, are packed; the About sheet names those.

**The lights in the page**, WebKit, 390 x 844; mean brightness of the ground part of the picture, 0-255 [obs]. Day and the recorded hour have the same sun here. No part of a picture is black or burnt out (at most 1.8 % below 4
of 255, at night in the overview).

| Setting | Sun | Overview | Tower | Green Ramp |
|---|---|---|---|---|
| Dawn | −2.8° | 39 | 51 | 39 |
| Day | 35.6° | 147 | 167 | 152 |
| Dusk | −3.5° | 41 | 58 | 38 |
| Night | −23.1° | 17 | 22 | 17 |

*For whoever tests in WebKit:* a screenshot taken directly after `HWD.R.readPixels()` is often black (7 of 10). That is a fault of the screenshot: the browser's own film of 2,090 frames with twenty such readings has no black one.
Take the picture first, then read.

**Planted faults** [obs]: a type that only flagged aircraft flew, put into the pack, a parking spot, the About text or the program, is found each time (also by the name the FAA
table gives it); as the key of a table it passes, as intended. A build with the comments left in fails for three files.

**What the classes change in the motion** (`tools/traffic/replay_engine.mjs`, the page's hour with types and with classes, everything else equal) [obs]: only the aircraft shown by
class move differently; every other aircraft stays within half a metre at every second and keeps its phase. They are off by about 1 m on average, by up to some 70 m for a few seconds of a landing or a taxi run that was
rebuilt in a gap of the recording. 21 instead of 24 of the 112 strict gates fail. Start the engine with `node --import ./js/live/replay_classes.js`, else it does not know the classes.

The first version failed the tap check: on slow frames the time between finger down and up was measured when the frame got round to it, not when it happened. It now uses the
events' own times.

## 7. Publishing

`out/page_work/publish.json` is written by the builder: the title, the sum of the build, and `publishes`, each with its `files` as `{ as, path }` (`as`: the path in the page, `path`: the
absolute path on this machine), `index.html` first. With the present models one publish is enough.

**Publish the build that was tested.** Every build gives the aircraft new random keys, so two builds of the same tree are never the same files. `node tools/page/build_page.mjs --sum` must still
print the `sum` of `publish.json` and of section 6. If it does not, somebody has built again, and the checks of section 6 do not hold for that build.

The host takes 256 files and 64 MiB in one publish. What is more goes into further publishes to the same address, the models last; until they are there those types are shown as
stand-ins. The builder writes such a plan and says so, but publishing in parts has never been tried (W-010).

A successful publish does not mean that outsiders can open the page: the host reviews every file afterwards, and one file that fails keeps the whole version closed to them. A new page
is private until its owner shares it; after that, open the link once without being signed in.

## 8. Not done, left open

- **A real iPhone**: the frame rate, the 640-MB budget, the return after a lost context and the safe areas are checked only in browsers on this machine.
- **Load time on a phone** is not known: software rendering on a busy machine says nothing about it (here 8 to 12 s until the airport shows, up to 60 s when the machine is busy).
- The light after sunset: section 5. Night is dim on purpose (17 to 22 of 255); whether that is enough on a phone in daylight nobody has tried.
- Labels can lie under other things: the selected aircraft's label under the credit line of a phone, labels under the list and the view buttons on wide and turned screens (U-036).
- The base64 text of a model stays in the browser's memory after it is unpacked (modules cannot be let go): about 1.35 times the file size for each type.
- A camera that follows an aircraft parked beside a hangar can stand behind that hangar at first; one finger turns it away. (Repaired in the app on 2026-12-24: follow and chase start on the free side. The page gets it with its next build.)
- In the default hour only light singles come near the airport with a detailed model so far; more types appear as they are added to `js/aircraft/fleet_index.js`.
- From the tower the runways stay narrow strips, whatever the lens: the cab is 13 m above the field.

## 9. Independent check, and its repairs

A second reader built the page twice from the tree and walked through it with real taps in WebKit 26.6 at 390 x 844 and in Chromium at four sizes. Verdict on 2026-12-23: not
ready to publish. **Still nobody has opened the page on a real iPhone.**

- **Passed then:** first load, all views, label tap, card small and full, follow and chase, list, search, About, settings, turning the phone, 15 s behind another
  tab, lost graphics context, sandboxed frame with `fetch()` refused, four kinds of missing file, a slow line. Its own search of every file against all
  addresses, registrations and callsigns of the recording found nothing.
- **Repaired after it** (numbers of `docs/OPEN_ITEMS.md`): working words in three files (W-017), licence notices of two data files (W-031), the cut "inf" marker (W-032), types of
  flagged aircraft in a dated hour (Q-003), the sentence on matching aircraft (Q-004), the host's tags in the committed files (W-019), the unused script (W-021), the black moment after
  a turn (W-034), the Tower view (W-035), the clock without traffic (W-036), small texts (W-037), the privacy scan of the app (P-011), the dark airport at Dawn, Dusk and Night (W-030, section 5).
- **Checked again on the one build of section 6** by a reader who had made none of these repairs (W-033): all of them hold, and nothing in the page had to be changed. Only the publish plan of
  the builder was extended (served and absolute path of every file, the sum) before that build was made.
- **Then:** compare the sum (section 7), publish that build, open the link on a real iPhone.

## 10. The last version (2026-12-26)

Built once from the final state, with the measured airport, the parked planes of the photograph, the light of the picture round and the traffic engine of round 10, and put at the same private address. Sections 6 and 9 describe the first version.

| | First version (2026-12-23) | Last version |
|---|---|---|
| Files, size | 87, 30.4 MB | 131, 29.7 MB |
| Detailed models | C172, PC-12 (never in the picture) | C152, C172, C182, SR22, PA-28, R44, Bell 206B |
| Sum of the build | `ef53252b…` | `f3d36866a3bb086235619606ad197f656d22014565639e3f1d7105bee0abe67f` |
| Graphics memory on a phone at pixel ratio 3, counted by the page | not comparable (old airport) | 833 MB, limit 935 MB |

- **Tests on exactly this build** [obs], Chromium 158 with software rendering: every run of `tools/page/test_page.mjs` (load, views, class, model, touch, mem, fail, lean, frame, snapshot, lost, turn) at 390 x 844, views and turn at 430 x 932, views at 844 x 390, views, class, model, snapshot and fail at
  1280 x 720: all passed.
- **Independent check** of the build before it: one reader took privacy, licences, words and the host's rules, one walked through the page with real clicks and taps. Two false statements were found: the About sheet contradicted itself on paint (W-047), and an aircraft that had just left a runway read "Holding short" (U-043). Both are
  repaired; a third reader confirmed them on the final build, with its own search for identities (none) and for the types that only flagged aircraft fly (none named).
- **Not tested:** Safari's engine, which is not installed on this machine (the first version was tested in it), a real iPhone and a real graphics card (Q-011, Q-012).

## 11. One page for everything (2026-12-26)

The owner asked for the 3-D airport and both films together in one private page that can be pinned. It has an address of its own; the page of section 10 stays as it is.

- **What it is:** a start page with three pictures (`tools/page/hub.html`). The airport opens in a frame, as the build of section 10 without any change (sums compared, only its `index.html` is called `airport.html`). Each film opens in a player. A bar leads back to the start; `#airport`, `#sf50-takeoff` and
  `#pc12-landing` open them directly.
- **The films are the originals, byte for byte.** The host takes 32 MiB a file, so `tools/page/split_film.py` cuts each film at key frames into seven films that play alone, without encoding anything again; the page puts them together. A film plays once all of it has arrived (166 and 173 MB).
- **Two limits of the host:** 64 MiB a publish, and 256 MiB for all files of one version. The airport and both films are 353 MiB. So the seven pieces of the SF50 film are uploaded assets of the page, which are counted apart (1 GiB), and the page asks for them by their address. `out/bundle/assets.json`
  holds file, id and sum of each; `bundle.mjs` compares the sums.
- **Commands:** `node tools/page/bundle.mjs` (writes `out/bundle/site` and the publish plan `out/bundle/publish.json`), then `node tools/page/test_bundle.mjs desktop`, `phone` and `landscape`.
- **Checked** [obs], Chromium 158: all checks at the three sizes (both films play at 2560 x 1440 and are the original files, jumping works, going back frees the film, the airport starts and answers, a missing piece is said in words). In the host's own viewer code: the airport runs, the PC-12 film plays, and all seven
  uploaded pieces come back with the right sums; the SF50 film as a whole was not played there, because that tool holds 128 MiB of uploads at most.
- **Not tested:** Safari and a real iPhone (Q-011). The films lie in the phone's memory while they play.
- **Never commit** `out/bundle`: the films and their stills show recorded flights.
