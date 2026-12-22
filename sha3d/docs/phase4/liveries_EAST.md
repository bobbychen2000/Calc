# Liveries painted: China Eastern, Shanghai, China United

State 22 December 2026. Three airlines, 17 textures, 2,040 of the 4,005 simulated movements of the five recorded days. Every pair of these airlines with seven movements or more has a texture.
Pictures: `liveries_EAST.png` (our renders only: left, right, three-quarter front). How it is done: `liveries.md`. The drawings are `tools/liveries/brands/<CODE>.py`; each photo's page id,
photographer, licence and year are in the drawing and in `data/liveries/<CODE>/part.json`.

Names, logos and liveries are trademarks of their owners; they are drawn again by us for a non-commercial depiction. No registration is painted.

| Airline | Scheme | Photos (year) | Colours | Known differences |
|---|---|---|---|---|
| **China Eastern** (CES) A321, B738, C919, A320, A21N, A333, A332, A20N, B77W, A319, B737, A359 | White all over. Red and blue swallow on the white fin and on the winglets of the 737, A330 and A350. Red 中國東方航空 and blue CHINA EASTERN above the windows, small grey alliance mark behind the cockpit. Engines white on the 737, light grey on the others. | 13 (2024 to 2026): A321 and 737-800 from both sides; A321neo, A330-300, A350 from the left; A320neo, A319, A330-200, 777, C919 from the right | red and blue measured on photos; white and the greys approx | On the right side the Chinese characters run from the nose aft (空航方東國中), as on the aircraft. The C919 wears the A320 texture; on the real one both titles sit about 1.2 m farther aft. The 737-700 was not seen: places taken from the 737-800. The A320 with the older engines was not seen either: places taken from the A320neo, which is as long. The card of both types says so. The swallow is missing on the sharklets, on the small wing-tip fences and on the 737-700. Names of branch companies are left out. The inherited 777 (white, no titles) is replaced. |
| **Shanghai Airlines** (CSH) B738, B789, B38M; A321, A333 | White body, light grey belly. A red sweep with a dark edge rises from under the nose, runs below the windows and becomes the red tail with a white line in it. White crane on the red fin and the 737-800 winglets. Black brush title 上海航空 and SHANGHAI AIRLINES. | 4 (2025, 2026): 737-800 from both sides, 787-9 from the left; 5 more as small pictures | red, dark edge, black measured on photos; white, belly, engines approx | On the right side the Chinese characters run from the nose aft (空航海上), as on the aircraft. Some 737-800 wear a second form, whose sweep starts at the tip of the nose and climbs into the window row; the more frequent form is painted. The 737 MAX was seen on a small picture only: places taken from the 737-800. The right side of the 787 was not seen. **The A321 and A330 of this airline wear China Eastern's colours** and are painted so, after three aircraft of 2024 to 2026 (page ids in the drawing). The photos do not name Shanghai Airlines; that the aircraft are its own comes from the Commons categories "Airbus A321 / A330-200 / A330-300 of Shanghai Airlines", which hold them. Commons lists them as current China Eastern aircraft as well. |
| **China United** (CUA) B738 | Scheme of January 2024: white, dark blue tail that runs down to the belly in a slant, red ring open to the right (a C) on the fin, dark blue 中国联合航空 and CHINA UNITED. Winglets red outside with dark blue bows, dark blue inside. | 3 (2026): 737-800 from the left, 737-700 from the right, 737-800 with a special body for the titles and the ring | dark blue and red measured on photos, haze taken out by eye; white approx | Titles and ring read from left to right on both sides. The older scheme (red, black and red band, red tail with the letters CUA) still flew in 2025; it is not painted. The small red mark behind the English title is drawn as two ovals: what it shows could not be made out. |

**How places were measured.** Our own model of the type was laid over the photo with a fitted camera, and stations and heights were read off the model. Good to about 0.2 m on side views, less on slanting ones.

**Lettering.** Swallow, crane, ring, the brush title 上海航空 and the letters SHANGHAI AIRLINES are our own vector shapes. The other titles use the nearest free font (SIL Open Font License), named in each drawing under `lettering`. Our
brush title is close to the handwriting on the aircraft, not equal to it. SHANGHAI AIRLINES is drawn about a tenth taller than on the aircraft, so that its S and G stay open at 5 to 6 cm per pixel.

**Good to know.** `CSH.py` paints its two Airbus types with the drawing in `CES.py`. After a change to `CES.py`, bake `CSH --types A321,A333` too; `check.py CSH` says so.

**Faults that are not in the drawings**

- Repaired on 22 December: the outer wings of the 737-700 (bent, winglets squeezed to 0.2 m, because the fuselage section that is taken out also cut the wing) and the raked wing tips of the 787-9 and 787-10 (moved back by 3.0 and 5.5 m, because they
  reach behind the rear section that is put in). In both cases the outer wing now moves as one piece (`stretch.wingOut` in `js/aircraft/fit.js`: 8 m and 15 m from the middle). All textures baked again are the same, byte for byte.
- Titles on narrow-bodies are a little soft close up (1024 px texture, 5 to 6 cm per pixel).
- Thin light lines on the 737 at a seam of the forward body and at the rudder: gaps between parts of the model's texture.
- The A321, A320 and A319 models have wing-tip fences; many of these aircraft have sharklets.
