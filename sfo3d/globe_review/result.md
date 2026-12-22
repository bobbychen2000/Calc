# United Globe livery on N2639U, tail globe of both liveries, 787 and 737 marks (22 Dec 2026)

`obs` = read on a dated photograph or an official drawing. `inf` = concluded, not seen.

## What is in the branch

| What | Status |
|---|---|
| N2639U (777-300ER, UAL857) wears the 2010 "Globe" livery | `obs` 24 May 2026 (photograph at Narita), `inf` for 8 Nov 2026: no later photograph, no report of a repaint found |
| Globe livery on the 777-300ER, 4096 px, 0.32 MB for the three sizes | positions, sizes, colours `obs` (starboard side); port side read from the front, `inf` |
| Tail globe, one construction for both liveries (`tools/liveries/united_globe.py`) | `obs`: fitted on N2639U (294 points, 3.3 cm rms, 11 cm at most) and N22995 (97 points, 3.2 cm rms, 12 cm at most) |
| Mirror image on the port side | `obs` for the 2019 livery (United's own drawing of the port side), `inf` for the Globe livery |
| 2019 fin: bare leading edge, light halftone towards the tip, dark zone above the globe | `obs` on N22995 (787-9), N37440 (737-9) and the drawing; other types `inf` |
| 787 marks: title through the window line, DREAMLINER, star, swoop, bare wing tips | `obs` on N22995; 787-8 and 787-10 `inf` (same stations from nose and tail) |
| 737 marks: title, star, swoop, white dorsal fin | `obs` on N37440; the other 737s `inf` |
| Registration and fleet number at run time, both renderers | places `obs` on the three photographs; which digits form the fleet number on other tails `inf` (0995 on N22995, 7440 on N37440, 2139 on N2639U) |

**To put N2639U back into the 2019 livery:** delete its line in `REG_OVERRIDE` (`tools/liveries/brands_meta.py`), run
`python3 tools/liveries/build_brands_js.py --info-only`. The registration and the fleet number follow by themselves.

## For the main session

1. **Rebuild the United textures** after merging (`python3 tools/liveries/build.py UAL UAL-X UAL-G`). Rebuilt here: `b77w` and the 737 family only. The `b788`
   textures in the branch are the old ones: until the rebuild the 787s show the old paint with the new registration row. The type loop was tried on
   772, 763, 752, 319, A21N, 78X, E75L, A320 (Globe) and looked at; nothing of that is committed.
2. **`g2_reg` aims at the old place of the registration** (ac -58.3, 7.2, 2.6). It is measured at about ac **-57.2, 5.1, 2.8**, below the gold line; the fleet
   number is at ac -60.8, 7.9.
3. The film's app hash changes with this branch (`--any-scene` was used here). The livery moves no aircraft.

## The neighbours (stage 2)

**No one was added to `REG_OVERRIDE`.** No photograph of 2026 could be got for any of the United aircraft that are large in the two films: Wikimedia Commons answered
nearly every request with 429, and planefinder, airhistory, FlyerTalk, Flightradar24 and Fandom refuse automated readers. What is known instead comes from one enthusiasts' list
([Infinite Flight community, fleet tracking thread](https://community.infiniteflight.com/t/united-airlines-fleet-tracking-thread/754508), post 1, last updated 22 Dec 2025; an
underlined registration is read as "in the 2019 livery": in 17 of its 19 types the number underlined equals the number in its "Painted" column, the other two differ by one).

| Aircraft | Largest (px long in a 2560 px picture) | In that list | Drawn as |
|---|---|---|---|
| N799UA 777-200, UAL892 | 3225 (`p1_tug`) | repainted | 2019 |
| N61115 787-9, UAL901 | 2344 (`u2_liftoff`) | not listed | 2019, `inf` |
| N71112 787-9, UAL900 | 1741 (arrival `dock`) | not listed (new in October 2026) | 2019, `inf` |
| N2749U 777-300ER | 1188 (arrival `last`) | repainted | 2019 |
| N794UA 777-200 | 1176 (arrival `last`) | repainted, with an unexplained asterisk | 2019; **may be in the Star Alliance livery** (title of its Flightradar24 page, undated) |
| N54561 A321neo | 776 | not listed | 2019, `inf` |
| N769UA, N779UA, N79011, N798UA 777-200 | 723, 697, 629, 417 | repainted | 2019 |
| N17104, N13138, N12109 757-200 | 661, 588, 575 | repainted | 2019 |
| N57863, N77865 757-300 | 644, 541 | repainted | 2019 |
| N67481 737 MAX 9 | 579 | not listed | 2019, `inf` |
| N17317 737 MAX 8 | 401 | repainted | 2019 |
| N77539 737-800, N67134 757-200 | 204, 191 | **not repainted in December 2025**, later unknown | 2019, `inf`; the most likely mistakes, both small |

The list also backs N2639U: not among the four repainted 777-300ERs of 22 Dec 2025, and not named in the thread's posts of 19 Dec 2025 to 7 Dec 2026 (two posts of that page could not be read).

**Wing tips of a 787 delivered in 2026: not checked,** no photograph could be got. N22995, photographed on 24 Oct 2026, has bare tips; that is what is painted.

## Checks

| Check | Result |
|---|---|
| Fin seen from behind (limit: hue 205-230, saturation > 0.3) | film shot `k1_gear` frame 20: hue 218, saturation 0.68, rgb 34 60 106. From higher up behind: hue 214, saturation 0.97. Port side in the sun: hue 216. Starboard side in the shade, `r7_north` frame 30: hue 222, saturation 0.87, rgb 4 13 32 |
| Nothing blue on wings, raked tips, tailplane, engines | looked at in 15 stills from all sides |
| Textures of other brands | byte for byte the same (554 files compared: only `UAL/b77w`, `UAL/b738`, `UAL-G/b738` and the two manifests changed, `UAL-G/b77w` new; no `b788`) |
| Size of the three 777 textures | Globe 0.32 MB, 2019 livery 0.49 MB (limit 1.5 MB) |
| `tools/env/run_gates.sh` | exit 0, all passed |
| `tools/models/skin_check.mjs --baseline` | exit 0, 0 rows worse against every stored baseline |
| `node tools/build3/build.mjs --app` | exit 0 |
| Delete the one line of `REG_OVERRIDE`, run the script | done in a copy: N2639U is gone from the table, nothing else in `data/brands.js` changes |
| Second renderer (WebGL2, recorded traffic; a parked 777 shown as N2639U, a 787-9 with the new texture) | paint, globe, registration and marks right on both sides (picture 15); N2639U read on both sides in closer views |
| `tools/models/qa_stance.mjs` | runs through, but its own check says **FAIL** for a 737-700 (a615d0) and a 737-9 (aa7ec2), nose tyre 0.54 and 1.33 m up. The commit this work started from gives the same values (to 2 mm) for every aircraft present in both runs, and fails too: not from this work, cause not looked into |

## Pictures

No photograph is in the repository. 03 to 10, 12 and 13 come from the film tool (three.js renderer, scene of 8 Nov 2026), 15 from the WebGL2 renderer. 01, 02, 11 and 14 are the
app's model files and textures drawn by a small script through the camera fitted to each photograph, with plain light; compared side by side with the photographs on this machine only.

| | |
|---|---|
| ![](01_from_the_photographs_camera.jpg) N2639U from the camera of the photograph of 24 May 2026 | ![](02_from_the_photographs_camera_tail.jpg) its tail, same camera |
| ![](03_port.jpg) port side, after take-off | ![](07_fin_port.jpg) port side of the fin. The flag's upper half is washed out by the sun's reflection; its blue field shows in the picture on the left |
| ![](04_starboard_shade_film_r7.jpg) starboard side in the shade, film shot `r7_north` | ![](05_behind_takeoff_film_k1.jpg) from behind at take-off, film shot `k1_gear` |
| ![](06_above.jpg) from above | ![](08_registration.jpg) registration and fleet number |
| ![](09_title_film_g1.jpg) title, film shot `g1_fan` | ![](10_tug_film_p1.jpg) film shot `p1_tug`; the neighbour behind wears the 2019 livery (its texture is an old one, see "For the main session") |
| ![](11_787_from_the_photographs_camera.jpg) 787-9 with the **new** 2019 paint (texture not committed), camera of the photograph of N22995 | ![](14_737_from_the_photographs_camera.jpg) 737-9, camera of the photograph of N37440. The app adds registration and fleet number at run time; they are missing in pictures 01, 02, 11 and 14 |
| ![](15_second_renderer.jpg) second renderer: N2639U and a 787-9 with the new paint, both sides | |
| ![](12_climb_film_c3.jpg) film shot `c3_back` | ![](13_belly_film_k2.jpg) film shot `k2_belly` |

## Not done, or not certain

- **Colours:** one photograph in one light. The white fuselage was the white point and the sky mirrored in the paint was taken off; no official values found.
  The gold line and the grey are the least certain (+-6 of 255).
- **The fin of the 777-300ER model** is 0.5 to 0.9 m longer in chord at the front than the real one on the photograph. The pattern is mapped by the share of the
  chord, so every bar and ring sits right on the fin; the shape itself was left alone.
- **The dark blue in full shade is darker than on a real fin.** Seen square on, away from the sun, it drops to nearly black (rgb 0 4 19 in an extreme test view), while the
  photograph's fin, under cloud, reads 69 84 127. The paint colour is the same on both sides, so the cause is in the app's shading (probably too little sky mirrored in dark paint; not
  traced further) and concerns every dark livery. Left alone.
- **Not painted:** the slogan below the star (letters about 6 cm; a texel is 2 to 3 cm), the thin white outlines round the windows inside the title, a small blue
  mark aft of door 1 of N2639U that could not be read.
- The middle arm of the E in UNITED is hidden by the wing on the photograph of N2639U: `inf`.
- WebGL2 renderer: light streaks on the outer face of the 737-9 winglet. The same on the starting commit; not touched.
- The E175 model has white wedges at the foot of the fin. They were there before (a gap in the model's atlas), not touched.
