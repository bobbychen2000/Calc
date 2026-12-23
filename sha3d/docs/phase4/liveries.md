# Airline liveries at Hongqiao (Phase 4, package LIV)

## State (22 December 2026)

- **25 airlines are painted, 62 textures. They cover 3,983 of the 4,005 simulated movements of the five recorded days (99.5 %).** Every airline and type with seven movements or more
  has a texture of its own; none still wears an inherited one. The other 22 movements: EVA Air 787-10 (2, approximate colours) and business jets (20, plain white).
- **Since 23 December 67 textures:** the five of the 787 are painted a second time for the newer 787 file, whose texture is laid out anew (`b788-r2@b789`, `b788-r2@b78x`; `docs/phase4/neighbours.md`). `bake.py` always makes both. With them 9.3 MB.
- What each airline looks like, after which photos, and what is not known: [East](liveries_EAST.md) (China Eastern, Shanghai, China United), [North](liveries_NORTH.md) (Air China,
  Shandong, Shenzhen, Hainan, Tibet, All Nippon), [South](liveries_SOUTH.md) (Spring, Juneyao, China Southern, Xiamen, Hong Kong, Air Macau, Cathay Pacific),
  [Others](liveries_OTHERS.md) (Korean, Chengdu, China Airlines, Tianjin, EVA, Asiana, Japan Airlines, Suparna, Hebei).
- The C919 is drawn as an A320 until it has a model and wears the airline's A320 texture.
- The painter is a copy of sfo3d's with three additions of our own (below: wings, small letters, nose). With them switched off it still gives sfo3d's files byte for byte
  (`tools/liveries/check_fork.py`).
- The app's share of flights in a livery, shown in the About panel, is counted by `merge.py` (`SHA_LIVERY_COVER`).

![Terminal 2, 20 November, 12:15, simulated traffic](liveries_t2.jpg)

Airline names, logos and liveries are trademarks of their owners. They are drawn again by us, for a non-commercial depiction. No registration is painted.

The textures are derivative works of the FlightGear aircraft models, which lend them their layout and surface detail, and so stand under the GPL-2.0; `data/SOURCES_liveries.json` (written by `merge.py`) lists
the models with their repositories, the fonts, and every reference photograph with its page, photographer, licence and year.

## Add an airline

Work from `sha3d/`. `CES` stands for the airline's three-letter code. Needs `pip install numpy scipy pillow fonttools cairosvg`.

1. **See what is wanted:** `python3 tools/liveries/pairs.py --print`.
2. **Find photos.** `python3 tools/liveries/refs.py search CES "China Eastern Airlines A321 2025"` puts small pictures of the hits into one image. Choose two to
   four that show the current standard scheme from both sides; many hits are special schemes. Commons wants every word, so few words find more;
   `'deepcat:"Spring Airlines" A321'` searches a category with all below it. Then `refs.py get CES <page id> ...`, look at them, and measure with
   `refs.py crop` and `refs.py pick`. The photos stay in `refs/cache/livref/`.
3. **Draw.** Copy `tools/liveries/brands/_template.py` to `tools/liveries/brands/CES.py`; write the facts (`BRAND`) and the drawing (`paint(c)`).
   `refs.py cite <page id> "A321, port side"` prints the line that names a photo.
4. **Look at a draft:** `python3 tools/liveries/bake.py CES --types A321 --draft` (about 25 s) gives `out/phase4/LIV/CES/draft_a321.png`. Repeat until it matches.
5. **Bake:** `python3 tools/liveries/bake.py CES` (about 10 s per texture), then `python3 tools/liveries/merge.py`.
6. **Check:** `python3 tools/liveries/check.py CES` and `node --no-warnings tools/liveries/test_liveries.mjs CES`.
7. **See it in the app:** `SOFTGL=1 PAIRS=CES:A321,CES:B738 VIEWS=left,right,front,nose,noses OUT=out/phase4/LIV/CES node livetest.mjs jobs/liveries.mjs`
   (software graphics: on the busy machine 6 pictures took 4.5 minutes and 12 took 10, so use drafts while drawing). `SHEET=1` adds one image with all
   pictures. `python3 tools/liveries/sheet.py CES A321` puts the photos above our pictures. Look once from above (`VIEWS=above`) and into the cockpit (`cockpit`) too.

After any change to the brand file: steps 5 and 6 again (all 62 textures: about 8 minutes; an unchanged drawing gives the same bytes). `check.py` says when a texture is older than its drawing. A drawing that paints with another airline's file names it
(`uses=['CES']` in `BRAND`), so that a change there is noticed too. `test_liveries.mjs` without a code fails when any wanted pair has no livery.

**Several people at once.** The tools take turns by themselves: three bakes, two browser jobs and one request to Commons at a time in a checkout. Commons often
answers "too many requests"; `refs.py` then waits and goes on.

**Who writes what.** An airline has one drawing (`tools/liveries/brands/CES.py`) and one folder (`data/liveries/CES/`), and only its painter writes them. `merge.py`
makes `data/liveries/manifest.js`, `data/liveries/brands.js` and `data/SOURCES_liveries.json` from all folders; anyone may run it at any time. Do not edit those three files by hand. `kit.py`,
`paint.py`, `art.py` and `fonts.py` are shared: shapes of one airline belong in its own file.

## Things to know when drawing

- **Wings.** The atlas counts the inner wing as fuselage. The painter therefore paints it as plain wing skin at the end (`Canvas.wing_root`): above, below and at the leading edge.
  A drawing need not leave it out.
- **Small letters.** A title is averaged over each texture pixel (`Canvas._sample`). A narrow-body has 18 pixels per metre in the size the app uses, so capitals of 0.32 m are 6 pixels tall:
  strokes must stay thin enough to leave the openings of S, G, E and A free. Do not thicken a font to make it stronger.
- **Nose.** On the Airbus models and the 777 a few triangles of the nose share texture pixels with bits of the tail. They take the colour of the nose (`Canvas.nose_first`); before, a red tail left red
  spots beside the windscreen of the A320, and the stripe of the China Southern A350 had a white gap at the nose. A faint tint can remain beside the A320's windscreen.
- **Round marks on the fin** can come out narrower or wider than they are when measured with a camera fitted to our model (0.87 to 1.1), because the fins of the models are not exactly those of the
  aircraft. Draw them round.
- **Places** are fractions of the aircraft, so one drawing fits every type: station `sn` = distance from the nose / length; height as "cabin eta" (-1 keel,
  0 middle, +1 crown); on the fin `fu` (0 leading, 1 trailing edge) and `fv` (0 root, 1 tip). `c.type` ('a21n') tells the type where the airline paints types
  differently.
- **Text** put with `title()` or `put_title()` reads from left to right on both sides and is never mirrored. Some airlines paint Chinese characters from the nose
  aft on both sides, so that they read from right to left on the starboard side: `put_title_from_nose()`. Only a photo of the starboard side can tell.
- **Symbols on the fin** (`c.fin_decal`) face forward on both sides; use `mode='text'` for letters.
- **Fonts** come from Google Fonts (all under the SIL Open Font License). Brush faces for simplified characters: Ma Shan Zheng, Zhi Mang Xing, Liu Jian Mao Cao,
  Long Cang (weight 400). They lack 國, 際 and 門; for those Yuji Boku or LXGW WenKai TC. A character the font lacks stops the bake. Lettering no font comes near
  is drawn as a path: `svg_image('<svg ...>')`.
- **Sharklets and split tips** of the A320neo family and the 737 MAX are not part of the texture: they take `runtime.tip`, one plain colour. The winglets of the
  737-800 and A350 are in the texture: `c.tips()`.
- **The simple airframe** (far away, or until the texture is there) takes the `runtime` colours, except the fin: `merge.py` reads the mean colour of the painted fin out of the texture, one per
  type, so the tone of the fin stays about the same when the detailed model comes (`tools/liveries/far.py`; seen close up, a dark fin with a large light sign looks paler: Cathay Pacific, ANA, Spring). Where the body below the fin is painted too (Shanghai, Hainan, Shenzhen), it takes half of that colour. The
  two bands in `tail` and `tail2` are only drawn for an airline without a painted livery; `tail2` is not used here any more.
- **A type that was not seen on a photo** is named in the drawing: `transferred=dict(A332='A330-300')`. The card of such an aircraft then says "Livery: transferred from the A330-300, not seen on this type (inferred)".
  So marked: Air China A330-200, China Eastern A320 and the smaller 737 (-700), Shenzhen A320neo, Air Macau A330, Suparna A320neo. `part.json` says for every texture and type whether it was seen or transferred.
- **A type that wears another airline's colours** (Shanghai Airlines A321 and A330: China Eastern): `wears=dict(A321='CES')` gives the simple airframe those colours, `card=dict(A321='Livery: ...')` is the line on the card.
- **C919** is drawn as an A320 until it has a model, so it wears the airline's A320 texture.
- **A photographer whose user name looks like a registration** cannot be named in these files (`check.py` stops). Give the page id in `evidence` under `pages` and say that the name stands there.
- An sfo3d design can be used for one more type: `paint = sfo_livery('ANA')['paint']`. Look at it first; several are strongly simplified.

## Worked example

A test airline with the code `_T` went through all steps on 22 December 2026 and was then removed. Its drawing was the template with a Chinese and an English title,
baked for A321neo, 737 MAX 8, A330-200 and C919: four textures, 0.48 MB, 40 s. In the app both titles read correctly on both sides, the sharklets and split tips took
the colour of `runtime.tip`, and the C919 wore the A320 texture. With the code of Spring Airlines given to it, its parked aircraft wore it in the running traffic.

## Evidence

Each colour carries one of three labels: `measured on photo`, `official document` or `approx`. What could not be seen goes into `unknown`. A photo is named by its
Commons page id, photographer, licence and year, never by its file name or a registration; `check.py` stops on both. The labels and references are kept in
`data/liveries/<CODE>/part.json` and `data/liveries/brands.js`.

## Which texture covers what

A type has its own texture when its fuselage length or its row of windows differs from the type the model was built as (`a321@a21n`: the A321neo on the A321 model). An aircraft with a close-range skin (`docs/phase4/skin.md`) has the windows of the airline's own cabin in both: `bake.py` `own_windows()` reads the rows from `tools/liveries/skins/<CODE>_<model>.py`.
Movements of the five recorded days are in brackets. Pairs of one airline and type with fewer than seven movements are left out (EVA Air 787-10, two movements).

| Airline | Textures |
|---|---|
| China Eastern Airlines (CES) | `a321` (265), `b738` (248), `a320` (C919 236 + A320 81), `a321@a21n` (215), `a333` (148), `a333@a332` (137), `a320@a20n` (79), `b77w` (51), `a319` (17), `b738@b737` (13), `a359` (9) |
| Shanghai Airlines (CSH) | `b738` (364), `b788@b789` (48), `b738@b38m` (38), `a321` (37), `a333` (22) |
| Spring Airlines (CQH) | `a321@a21n` (209), `a320` (160), `a320@a20n` (117) |
| Juneyao Airlines (DKH) | `a321` (302), `a321@a21n` (29), `b788@b789` (28) |
| China Southern Airlines (CSN) | `a333` (91), `a321` (39), `a321@a21n` (37), `b738@b38m` (33), `b738` (24), `b77w` (22), `a359` (21), `a320` (8) |
| Air China (CCA) | `a359` (78), `a333` (45), `b738` (37), `a320` (C919 25), `a333@a332` (22), `a321@a21n` (20), `b77w` (9) |
| Xiamen Airlines (CXA) | `b738` (159) |
| Shandong Airlines (CDG) | `b738` (90) |
| Hainan Airlines (CHH) | `b788@b789` (42), `a333` (23), `b738` (9) |
| Shenzhen Airlines (CSZ) | `a321@a21n` (28), `a320` (13), `a359` (10), `a320@a20n` (9) |
| China United Airlines (CUA) | `b738` (32) |
| All Nippon Airways (ANA) | `b788@b78x` (24) |
| Cathay Pacific (CPA) | `a333` (24) |
| Hong Kong Airlines (CRK) | `a320` (23) |
| Xizang Airlines (TBA) | `a333@a332` (21) |
| Air Macau (AMU) | `a321` (14), `a333` (7) |
| Korean Air (KAL) | `a321@a21n` (18) |
| Chengdu Airlines (UEA) | `a321@a21n` (13) |
| China Airlines (CAL) | `a333` (11) |
| Tianjin Airlines (GCR) | `a321` (10) |
| EVA Air (EVA) | `a333` (8) |
| Asiana Airlines (AAR) | `a321@a21n` (8) |
| Japan Airlines (JAL) | `b788@b789` (8) |
| Suparna Airlines (YZR) | `a320@a20n` (8) |
| Hebei Airlines (HBH) | `b738` (7) |

All of them are painted. `tools/liveries/pairs.json` holds the list; `pairs.py` makes it again from the app's own flight plans.

## Files and size

| File | Size | Used |
|---|---|---|
| `-lo` | 512 px, 1.4 MB of graphics memory | every aircraft, always |
| `-mid` | 1024 px, 5.6 MB | in addition, while the aircraft is close: narrow-bodies (5 to 6 cm per pixel), on a phone and in the version inside Claude all types |
| `-hi` | 2048 px, 22 MB | in addition, while the aircraft is close: wide-bodies (A330, A350, 777) on a laptop; everything with `?quality=ultra` |

**Two sizes per aircraft** (`liverySteps()` in `js/aircraft/liveries.js`, `sharpLivery()` in `js/live/models.js`). All 62 textures in the size of a close look would take some 750 MB of
graphics memory in a replay of five days, too much for a phone. So the small texture is always there, and the sharp one is asked for while the small one is coarser than the picture, or
the aircraft is selected. The sharp ones share a limit: 72 MB on a phone, 144 MB in `medium`, 288 MB in `high`, 640 MB in `ultra`. When it is reached, one that nobody has used for 1.5 s goes first, then
that of the farthest aircraft if it is 1.5 times as far away as the one that asks. `window.SHA_LIVERY_RES` forces one size without a second step (`jobs/liveries.mjs` `RES=`).

**The textures of the models themselves** (`modelTexture()` in `js/live/models.js`). All stretched versions of one model show the same uploaded pictures. On the low tier (phones) none of them is larger than
1024 px, and the livery atlas of a model, which is only seen on an aircraft without a painted livery, not larger than 512 px (it is halved on the graphics chip after loading). One aircraft of every type on 20 November,
one after another, on an iPhone 15 on its side (emulated), low tier: 383 MB of textures; before, with an own upload per version and no limit, 710 MB. In the high tier the pictures stayed the same: in four views
at most 96 pixels differ, by one step of 255.

A texture may take up to 220, 100 and 50 kB in the three sizes; `check.py` notes larger ones. All together must stay under 20 MB; the 62 take 8.2 MB (on average 76, 38 and 19 kB).

## In the app

- Two faults of the models that spoilt every livery are repaired when a model is loaded or drawn: the A330's cockpit panes were white (`js/live/models.js`), and through the open cockpit windows
  of the 737 and 787 one saw the outside paint on the inside of the body (`uOpenPit` in `js/shaders/aircraft_real.js`; now dark). Both are reported to sfo3d (`docs/requests_to_sfo3d.md`, R4).
- `js/aircraft/liveries.js` takes a texture painted here from `data/liveries/` and an inherited one from `../sfo3d/data/liveries/` (`home` in the manifest).
  `window.SHA_LIVERY_BASE` names one folder for both; no file name occurs in both.
- `js/live/lookup.js` asks `data/liveries/brands.js` first, so an airline painted here wins over the inherited tables and over the approximate colours in
  `js/live/traffic.js`. For a type that is not painted here the inherited texture stays; `merge.py` prints which.
- After a network loss: a model or livery that could not be loaded is asked for again after 10 s, and at once when the browser says that the network is back (`NET` in `js/live/models.js`). The page says it once per loss:
  'No network: some aircraft are drawn simply'. Measured with the software renderer in the view of T1: with a loss before the view, all models and liveries were there 42 s after the network came back; without a
  loss the same view took 41 s from the first request, so the time is that of loading and not of waiting.
- The version inside Claude carries the textures of both folders in 512 and 1024 px (`tools/live/build_artifact.mjs`).
