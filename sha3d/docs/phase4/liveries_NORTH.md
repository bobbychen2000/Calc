# Liveries painted: Air China, Shandong, Shenzhen, Hainan, Tibet, All Nippon

State 22 December 2026. Six airlines, 17 textures, 505 of the 4,005 simulated movements of the five recorded days. Every pair of these airlines with seven movements or more has a texture. Pictures: `liveries_NORTH.png`
(our renders only: left, right, three-quarter front). How it is done: `liveries.md`. The drawings are `tools/liveries/brands/<CODE>.py`; each photo's page id, photographer, licence
and year are in the drawing and in `data/liveries/<CODE>/part.json` (one photographer is not named, see the end).

Names, logos and liveries are trademarks of their owners; they are drawn again by us for a non-commercial depiction. No registration is painted.

| Airline | Scheme | Photos (year) | Colours | Known differences |
|---|---|---|---|---|
| **Air China** (CCA) A359, A333, A332, B738, A21N, C919, B77W | White body, a thin and a broad blue line straight below the windows, light grey belly, red phoenix on the white fin and on the winglets. Flag, AIR CHINA and the handwritten Chinese title above the windows; order and place differ per type. | 7 (2024, 2026): A350, A330-300, 737-800, 777, C919 from the right, A321neo from the left | blue, red, black, grey measured on photos; white approx | The C919 wears its own layout of titles on our A320 model. The A330-200 was not seen: places taken from the A330-300. On the A321neo the phoenix on the sharklets is missing (they take one plain colour). The inherited 777 (white, no titles) is replaced. |
| **Shandong** (CDG) B738 | White body, dark blue SDA over a red ribbon, dark blue fin and winglets with the white disc of geese. | 2 (2024, 2025): both sides | dark blue and red measured, haze taken out by eye; white approx | On the right side the Chinese characters run from the nose aft (司公空航東山), as on the aircraft. |
| **Shenzhen** (CSZ) A21N, A320, A359, A20N | White body, red tail behind two curved gold stripes, gold bird on the red fin and on the engines. | 4 (2025, 2026): A321neo both sides, A320 right, A350 right | red, gold, dark red, ink measured, and measured again on the A321neo and A350 photos; white approx | The A320neo was not seen: taken from the A321neo. The left side of the A320 and A350 was not seen: same places as on the right. The stripes of the A350 over the wing are hidden in the photo and drawn on. One A350 wears a special scheme; not painted. Our A320 has no wing-tip fences, so the red fences are missing. |
| **Hainan** (CHH) B789, A333, B738 | White body, red and yellow wave that fills the tail, red fin with yellow curls. Red emblem, Chinese and English title. | 4 (2024 to 2026): 787-9 both sides, A330-300 right, 737-800 left; the airline's fleet page | red, yellow, title red measured; white, shadow line approx | On the right side emblem and Chinese title run from the nose aft (空航南海), as on the aircraft. The right side of the 737 was not seen. |
| **Tibet** (TBA) A332 | White body, ribbon in red, yellow, green and blue along the body, the same ribbon as a curl on the fin, on the engines and as bands on the winglets. Titles in Chinese, English and Tibetan. | 4 (2018, 2025, 2026): left side | all measured on photos; white approx | The airline is also called Xizang Airlines now; in May 2026 the aircraft still read TIBET AIRLINES. The right side was not seen: same places, titles read from left to right. The ribbon behind the wing is drawn on smoothly. |
| **All Nippon** (ANA) B78X | White body, dark and light blue band rising from nose to tail, grey belly, dark blue fin with a light blue edge and the letters ANA. | 2 (2024, 2026): right side | blues, grey, red disc measured; white approx | The left side was not seen: same places, letters read from left to right. The inherited 787-8, 787-9 and 777 of this airline keep the old design. |

**Lettering.** AIR CHINA, both ANA, the phoenix, bird, geese, curls and emblem are our own vector shapes. All other titles use the nearest free font (SIL Open Font License); the font is named in each
drawing under `lettering`. The Chinese title of Air China is handwriting: each character comes from the free brush font nearest to it, so it is close, not equal.

**Faults that are not in the drawings**

- Thin light or coloured lines round the body where two parts of a model's texture meet (737, 787, A350, 777). They come from too little space between the parts at small sizes.
- The A321neo model has the doors of the older A321, so titles cross a door outline.
- Colours look brighter in the app's daylight than on the photos; the grey belly of Air China looks almost white in the sun.

**One photographer is not named in the files.** Two Shenzhen photos (Commons page ids 168360426 and 199939483, CC BY-SA 4.0) were used to measure the A321neo, the A350 and the colours. The photographer's user
name has the form of an aircraft registration, and no registration is written in these files. The colour labels and `evidence.pages` therefore give the two page ids and say that the photographer
stands on the Commons page. `data/liveries/brands.js` carries this too. `check.py` needs no exception.
