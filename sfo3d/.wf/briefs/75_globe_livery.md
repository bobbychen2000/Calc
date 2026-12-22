# The take-off film's 777 in the paint it really wore (22 Dec 2026)

UAL857 on 8 Nov 2026 was N2639U (hex a28dc8, 777-300ER, fleet number 2139). The scene paints it in United's 2019 blue livery. A dated photograph shows that this aircraft still wore the older "Globe" livery:
Wikimedia Commons `File:N2639U NRT 2026-05-24.jpg` (author LMP 2001, CC BY-SA 4.0, camera date 24 May 2026 16:32, Narita). Thumbnail for viewing:
`https://upload.wikimedia.org/wikipedia/commons/thumb/f/fc/N2639U_NRT_2026-05-24.jpg/1920px-N2639U_NRT_2026-05-24.jpg`. A fleet list (community, last changed 22 Dec 2025) counts 4 repainted aircraft of 22.
No later photograph was found: "Globe" is `obs` for 24 May 2026 and `inf` for 8 Nov 2026. Say it that way in the data and the docs. If you find a photograph of N2639U in blue taken before 8 Nov 2026, stop and report it: that would settle it the other way.

Photographs are a REFERENCE for looking and measuring only: keep them in the gitignored `refs/cache/livref/`, never commit, trace or use them as texture. Wikimedia limits downloads: one request at a time, generic User-Agent,
wait at least 75 s after an HTTP 429. More photographs of N2639U and its sisters: Commons `Category:N2639U (aircraft)`, `Category:Current Boeing 777-300ER of United Airlines` (one category per registration); use Globe-livery ones for the port side and the nose.

## What exists
`tools/liveries/liveries.py` `UAL-G` (`united_globe`): painted for b738, a319, a320 only, colours marked "approx". `tools/liveries/brands_meta.py` `REG_OVERRIDE`: registration -> brand, reaching the app through `data/brands.js`
(`tools/liveries/build_brands_js.py`) and `js/live/lookup.js` `brandFor`. `REG` in liveries.py: place of the registration, now "as UAL (inf)" for `UAL-G`, which is wrong for this aircraft (see below).

## Stage 1: N2639U (must be finished, close-up quality)
Seen on the photograph (starboard side; check each on a second photograph where you can):
- fuselage white above and light grey below a thin gold line; the line runs just below the doors' lower third, level along the whole length, up to the nose and to the tail; measure its height against windows and doors;
- "UNITED" in dark blue capitals above the windows, wide letter spacing, about as tall as a door is wide, from just behind door 1 to about door 2; small Star Alliance mark near the cockpit; the flag small, above the last windows ahead of door 5;
- the registration in dark blue BELOW the gold line, aft, under the flag; the fleet number 2139 small, aft of the top of door 5;
- fin dark blue, a cut globe on its lower part: gold tiles, white thin rings, the globe running from the leading edge to the rudder hinge and down to the fuselage; thin white / bare leading edge; the rudder has the same paint (it looks lighter through the light);
- engines plain white to light grey with a bare metal lip, dark exhaust; wings, raked tips, tailplane light grey, NOTHING blue on them.
Do: paint `UAL-G` on the 777-300ER (`b77w`) at the same texture quality as the new `UAL` one on this branch; measured colours corrected for the light (white fuselage as the white point), better than "approx";
the globe art checked against the photograph's own pattern (number of tiles, ring spacing, centre); add the `REG` row measured on the photograph; add `N2639U` to `REG_OVERRIDE` with the source and the dates.
The 2019 livery of the type stays as it is for the others, and one line (`REG_OVERRIDE`) must be enough to switch N2639U back.
Prove it: a picture of the model from the photograph's own camera side by side with the photograph (local only; commit your render, not the photograph); port side; from behind at take-off (the film's `k1_gear` camera); from above.
Fin seen from behind must stay dark blue: hue 205-230, saturation > 0.3 on the scene render.

## Stage 1b: the tail globe of BOTH liveries, and the 787's own marks (must be finished)
Found 22 Dec 2026 19:49Z on Commons `File:N22995 @ KSFO, 2026-10-24.jpg` (787-9 in the 2019 livery taxiing at SFO; thumbnail
`https://upload.wikimedia.org/wikipedia/commons/thumb/7/73/N22995_%40_KSFO%2C_2026-10-24.jpg/1920px-N22995_%40_KSFO%2C_2026-10-24.jpg`). The globe our `tools/liveries/art.py` `united_globe` draws does not look like the real one:
- real: the pole lies near the leading edge, at about half the height of the fin; the rings are wide arcs around it, bold; the tiles are few and large, long sky-blue bars fanning out down and aft, wider with distance; no grid of small squares.
  Ours: a fine lat/lon grid that converges at the top. The Globe livery (N2639U) uses the same construction in gold with thin white rings;
- the outer ring crosses the fin from the leading edge at about half height, aft and down to the rudder's trailing edge; the globe fills everything below it to the fuselage; the leading edge of the fin is bare / white along its whole length;
- the light blue at the top of the fin is a halftone (fine diagonal dots growing towards the top and the trailing edge), not a plain blend: draw it so that it reads as a smooth gradient from afar and as fine dots close up, without shimmer.
Measure it: mark at least 12 points of the pattern (pole, ring crossings, tile corners) on both photographs, rectify them onto the fin (its corners are known on the model), fit pole direction, ring spacing, tile count, gaps; give the residuals. Port and starboard are mirrored: check on a port-side photograph.
Apply it to `UAL`, `UAL-X` and `UAL-G`. For the types painted here rebuild their textures (b77w, b738 and what stage 2 needs); the 787's texture layout changes on branch `wf/hero-787`, so do not commit new `b788` textures: the main session rebuilds all United textures after merging.
The 787s of the 2019 livery also carry, on both sides (check port): "DREAMLINER" with its crescent in dark grey below the last windows, small flag and registration above them (letters about 0.6 as tall as ours), the small fleet number (last digits) aft of the top of the last door,
Star Alliance mark behind the cockpit. Wing tips: unpainted. "UNITED" runs through the window line from door 1 to just past door 2. Compare each with what our painter does and correct it for the 787 in the painter (not for types without evidence).

## Stage 2: the neighbours (bounded: only after stages 1 and 1b are pushed, at most about 90 minutes)
In both films other United aircraft stand or taxi near the camera, all in blue; about half the fleet still wore Globe in 2026. Take the shot lists (`tools/trailer/takeoff/shotlist.json` on `wf/takeoff-v2`, `tools/trailer/takeoff/arrival/shotlist.json`
on `wf/arrival`), list the registrations of the about 15 United aircraft that are largest in the pictures, and look for a photograph of each dated 2026 (Commons category of the registration, the newest file). Dated evidence of Globe:
add the aircraft to `REG_OVERRIDE` with source and date, and paint `UAL-G` for its model (b738, a319, a320 exist; others as needed). No dated evidence: leave it blue, and write it down. Never guess from the age of the aircraft.
N71112 (UAL900) was delivered new in October 2026: it stays blue; check it on a photograph of a sister delivered in 2026 (for example `N12109 & N31114 @ KSFO, 2026-10-24.jpg`), and note whether its wing tips are painted.

## Checks and hand-over
`tools/liveries` own checks, `skin_check`, `qa_stance`, `tools/env/run_gates.sh`, `node tools/build3/build.mjs --app`; run independent checks at the same time, not one after the other. Existing textures of brands other than United byte-identical (`git diff --stat` shows only what you meant to change).
Sizes: at most 1.5 MB for the 777's three textures. Docs: `docs/research/liveries.md` §3.1 (fleet in transition), `docs/ATTRIBUTION.md`.
Commit and push after every step. Report in `sfo3d/globe_review/result.md` with the pictures (jpg, 2560x1440): what is `obs`, what is `inf`, what is not done. Then stop.
