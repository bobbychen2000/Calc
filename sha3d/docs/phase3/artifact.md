# Phase 3, package ART: the app as a page inside Claude

State 2026-12-24 (version 4): `tools/live/build_artifact.mjs` writes the page (315 files, 21.68 MB), `jobs/artifact.mjs` checks it. New since version 3: the aircraft, city, lamps, ground and apron of the film, moving flaps (`highlift/*.wasm`) and the
close paint of the China Eastern 777 (`liveries/CES/b77w-skin.webp`); both are asked for on the high and ultra tiers only, so phones do not load them. Not in the page: the newer aircraft files `*-r2`.

**Publishing an update.** One call takes 256 files at most, so a whole build needs two; an update needs only the files whose sha256 differs from the live version's list, and names those that are gone (24 December: 108 sent, 7
removed, one call). `index.html` belongs into the last call. The page declares `{ui: {claims: "all"}}`; a publish without a declaration keeps it. Everything
below was tested in an emulator of the viewer and in a test host of our own, both Chromium with software graphics. Every aircraft is simulated and labelled **inferred** (`src: 'inf'`).

The page is the app of app.md in snapshot mode: it opens at the recorded instant (20 Nov 2026, 12:15), plays, jumps and replays the five recorded days. No relay, no live mode, no
request to another address, no observed flight.

## Build, check, publish

```bash
node tools/live/build_artifact.mjs                    # -> out/artifact/site/ (the page), manifest.json, publish.json; 7 s
node tools/live/build_artifact.mjs --check            # is out/artifact/ what this checkout gives? exit 1 when not
SOFTGL=1 node jobs/artifact.mjs                       # 1280 x 720, every scene; also DEVICE='iPhone 15', DEVICE='iPhone 15 landscape', SCENES=load,days,...
python3 -I tools/sim/audit_identity.py --files $(find out/artifact/site -type f)      # only where the local tables are; without them exit 1, nothing checked
```

Build again after every change of `js/`, `data/`, `live.html` or `live.css`. The build stops when
- a file is missing or lies under `refs/`, the page names an outside address, or a limit of the host is broken;
- a data script of the page (`data/*.js`) says something else than the `.json` beside it, from which the day files are made;
- the page would not take one of the five days from its file. The tool opens each with the page's own client, scripts and files, so a stale day, a damaged one and one made for other
  data all count. `node tools/sim/build_days.mjs` makes them new;
- a module starts a request or sets an address (`fetch`, `Worker`, `.src =`, `<img` ...) that is not in the tool's list `LOADS`. This is a check of the program text, not a proof: it finds the
  usual ways, also through a variable. That no file is missing in use is shown by `jobs/artifact.mjs`, which counts every refused request.

**Publish** (the lead, with the Artifact tool): `file_path` = `out/artifact/site/index.html`, `root` = `out/artifact/site`, `files` = `batches[0].files` of `publish.json`; title, icon,
description and `capabilities` are in the same file. For an update, pass the page's `url` as well. Keep it private: airline names and colours are there for personal use only (OD4).

`capabilities: {ui: {claims: "all"}}` asks the host not to draw its own Share / Comment row over the page. If the row is there all the same, build with `--row 48`: the page then starts
48 px lower.

## What is in it

| Part | Files | Bytes | gzip |
|---|---|---|---|
| `index.html`: `live.html` without skeleton and web fonts (its title is the page's), `live.css`, a loading cover, the switches (`SHA_MODE`, `SHA_MODEL_BASE`, ...) | 1 | 57 kB | 13 kB |
| Data scripts of `live.html` | 10 | 4.69 MB | 1.48 MB |
| Modules reached from `js/live/entry.js`, byte for byte (the day files accept only the program text they were made with) | 91 | 2.85 MB | 0.94 MB |
| `sha_masts.json` | 1 | 12 kB | 3 kB |
| Day files (one is read at the start) | 5 | 0.38 MB | 0.22 MB |
| The simulator's worker (used for the other runway rule) | 1 | 7 kB | 3 kB |
| Aircraft models, `.sfom` published as `.wasm` because the host refuses types it does not know | 9 | 5.07 MB | 4.86 MB |
| Liveries, 512 px, and 1024 px for an aircraft close to the camera | 126 | 3.55 MB | 3.51 MB |
| **All** | **244** | **16.61 MB** | 11.0 MB |

**Before the first picture: 103 files, 7.61 MB** (2.43 MB if the host compresses; the emulator does not), and 73 kB for the day with its aircraft. Models and liveries come when an aircraft is near.

- **Which models and liveries** follows from the day plans: 4,005 movements, 68 pairs of airline and type, both runway rules. A baked airline scheme exists for 63 pairs, 3,983 movements
  (`docs/phase4/liveries.md`); the other 22 movements are an EVA Air 787-10 and business jets.
- **Where one is absent:** the neutral skin of the type, or the model's own white one, in approximate airline colours; plain white where none are known. The card says which. C919 is drawn as
  an A320. A model that does not load leaves the simple body.
- **Limits of the host:** 255 files and 64 MB per publish, 32 MB per file, 511 files and 256 MB in all.

## In the frame

| Question | Answer |
|---|---|
| Empty `location.search` | Fine: `index.html` sets the switches |
| Settings that start the page again (quality, traffic) | `location.reload()` works in the emulator for the owner, a viewer and a public link. With closed storage the address carries the choice; when a frame ignores the reload the page says so. Day, time, speed, camera and card go into the address (`?day= &sim= &speed= &restore=`) for this one start and are removed after it |
| `localStorage` throws | Everything else works; settings are not remembered |
| Visible height | The page fills its frame, tried from 205 to 852 px |
| Share / Comment row | In the emulator it is a bar above the frame (393 to 1200 px wide), so it covers nothing. `claude.use('ui')` answers `null` there, so the effect of the claim **could not be tried**. A mock of the row in the corner covers the clock and part of the status on an upright phone, and the view buttons on its side; with `--row 48` nothing |
| The host stops serving the files while the page is open (mock: every request refused after the start) | Another day and the other runway rule still work: the page decides them itself, in 11-28 s here |
| A program file or data script does not arrive at the start | The loading cover names it, asks to open the page again, and stays (tried with a module and two data scripts) |
| Another file does not arrive | The page goes on: without a day file the day is decided on the spot, without a model its aircraft keep the simple body, without `sha_masts.json` the page places the light masts itself |
| Slow phone | The page waits up to 60 s for a day file. Time in which the page is blocked by building its scene does not count (`js/sim/worker_client.js`). A refused request still falls back at once |
| Links in About | Open a new tab |
| No doctype | The emulator serves the page without a skeleton, the publish adds one: both work |

![The page in the emulator's viewer](artifact_viewer.png)
![On a phone (test host)](artifact_phone.png)

Both pictures: simulated traffic, fixed resolution (it would otherwise fall with the slow software graphics).

## Tested (2026-12-22, 4 CPUs shared with other work, load 6-14)

The first row and a last look in the emulator are from the merged code, the rest from the build before the merge.

| Check | Result |
|---|---|
| `jobs/artifact.mjs`, every scene (start, play, jumps, five days, card, follow, layout, settings with and without storage, a reload that is ignored, files that do not arrive, a page blocked while the day file comes, the same picture as `live.html`), merged code | 1280 x 720: 53 of 53 in two runs, iPhone 15: 49 of 49, iPhone 15 on its side (without the picture comparison): 48 of 48 |
| Slow phone, iPhone 15 profile, day from its file | CPU 4x slower, 150 ms a request: 2 of 2; CPU 6x slower, 250 ms: 1 of 1. The build before the longer wait: 0 of 1 (the day was decided in the worker, 78 s until everything was there instead of 43 and 56 s) |
| Console, refused requests, requests to other addresses | none, in every scene; in the emulator only messages about the headers of the emulator itself |
| Each of the five days | from its file (`host.source` 'file'), list = simulator; every model and texture its plan asks for is in the page |
| Emulator, this build: start, Play, five days from their files | works |
| Emulator, the build before (it differs in `index.html` only): traffic off and on, x10, other runway rule (worker, 16 s), a link in About | works |
| The same scene in `live.html`, T2 and T1, 960 x 540, high | 0 of 518,400 pixels differ in both views (T1 with the build before; texture size 512 px in both; some ground equipment appears up to 6 s after the aircraft, in either of them) |
| Build refuses: one digit changed in each of six data scripts, or in script and `.json` alike; one character changed in a day file; a day file that is missing; a comment added to the simulator; `fetch` with a fixed or a variable address, under another name, or once more in a module that may do it once; an image address, `<img`, `XMLHttpRequest`; a missing module, a link out of the app, a file over 32 MB, an outside script | yes, each tried |
| Identity audit over all 127 files | **64 exact hits in 6 files, exit 1**; see below |

**With the painted liveries (22 December 2026, 244 files):** iPhone 15 48 of 48, 960 x 540 with the picture comparison 7 of 7 (0 of 472,320 pixels differ in the T2 view). The table above and the times below
are from the build before.

**After the second review (22 December 2026, 244 files, 16.61 MB):** the head line, the loading cover, the page title and the phone sheet are those of app.md. iPhone 15: 49 of 49 (every scene but the
picture comparison), and after the last changes of the layout 45 of 45 (eight scenes); 1280 x 720, start, layout and picture comparison: 16 of 16 (253 of 860,160 pixels of the T2 view differ by more than 8 of
255; 395 differ in the page by itself between two pictures 6 s apart). New in the job: About and legend name neither relay nor web fonts nor flights observed elsewhere.

**24 December 2026, version 4 (315 files):** 1280 x 720 53 of 54 (the picture comparison missed its fixed limit by 9 of 860,160 pixels: people, cars and lamps move by themselves now; the limit is today what each of the two changes by itself in 6 s), iPhone 15
50 of 50. The app itself on the same state: `jobs/traffic.mjs` checks 24 of 24, days 11 of 11, touch scene 29 of 29, `jobs/integration.mjs` all scenes clean, stand cameras and masts met on both tiers. Identity audit of all 315 files: 50 hits in 7 files, all known: the six of
before and one chance match in the binary flap file of the A330.

**Identity audit, older builds.** In the first 127 files: no hit in the day files, plan inputs, routes, snapshot or page. The 64 are the same in files that have been public since the fork: 50 are registrations and flight numbers in the
captions of reference photos (`refs` in `data/brands.js` and `data/liveries/manifest.js`, which the program does not use), 5 stand elsewhere in the livery list, 7 are type names in `data/lookup.js` and comments in `js/live/lookup.js`, 2 are chance
matches in the binary data of two models (their text headers: none). They say nothing about a flight at Hongqiao. Flagged for a look by eye because the tool cannot
read them: the 9 models and 3 day files. 20 published flight numbers of Hong Kong and Taipei are allowed on their own dates.

**Time from open** (seconds, load 6-12). Loading the files takes 1-5 s of it; the rest is the scene being built and drawn by the software renderer, so the times follow the load of the
machine: at load 17-23 the emulator took 33 / 37 / 96 s to the first picture, and in another earlier series the iPhone 15 profile with a CPU 4x slower took 91 s.

| | Program running | First picture | All aircraft in it | Moving after Play |
|---|---|---|---|---|
| Emulator, 1200 x 609, high | 2.6 | 30 | 41 | 0.1 |
| Emulator, low | 2.3 | 14 | 17 | 0.1 |
| Emulator, low, CPU 4x slower | 8.6 | 41 | 55 | 0.1 |
| Test host, 1280 x 672, low (2 runs) | 1.4-1.5 | 22-23 | 29-31 | 0.1 |
| Test host, iPhone 15, low (2 runs) | 1.2-1.3 | 22-23 | 29-31 | 0.1 |
| Test host, iPhone 15, CPU 4x slower, 150 ms a request (2 runs) | 3.4-3.6 | 36-41 | 42-56 | 0.1-0.3 |
| Test host, iPhone 15, CPU 6x slower, 250 ms a request | 5.1 | 51 | 63 | 0.2 |

## Limits

- **Never opened in the real host or on a real phone.** Safari (JavaScriptCore) is untested; `DEVICE='iPhone 15'` is Chromium with that screen and touch. The times say nothing about real graphics hardware.
- System fonts instead of Barlow and IBM Plex Mono: labels are a little wider.
- Close to the camera the wide-bodies' liveries (1024 px) are softer than in the app on a laptop (2048 px).
- With `--row 48` in a frame only 205 px high, the list tabs and the legend button overlap.
- "Flight numbers seen on other days" and "Show traffic not bound for SHA" are not in Settings, because the page has neither the local tables nor a relay (`js/live/shell.js` shows them only where the
  data are). About names neither the relay nor the web fonts (`window.SHA_ARTIFACT`).
- The page does not update itself: a new build has to be published.
