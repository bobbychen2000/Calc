# Building the aircraft models

The files in `data/models` are built, not edited and not merged. When two branches change the Python, merge the Python and run

```bash
tools/models/build_models.sh            # about 4 minutes, 1.8 GB, no network; prints which files changed
```

The same input gives the same bytes, so a second run changes nothing: no change after a run means that the committed files are up to date.

| # | Command | Input | Output | Time |
|---|---|---|---|---|
| 1 | `python3 tools/models/hero_777.py` | `refs/cache/models_orig/b77w.sfom`, `hero_777_layout.json` (texture layout, frozen) | `b77w.sfom`, its row in `manifest.json` | 36 s |
| 2 | `python3 tools/models/hero_787.py --model` | `refs/cache/models_orig/b788.sfom` | `b788.sfom`, its row in `manifest.json`, `tools/models/hero_787_line.npz` | 17 s |
| 3 | `python3 tools/models/round_engines.py` | the 14 models of its table, as they are | the same files with round cowls and real fans; a file that has them is left alone | 1 s (new: 5 s a model) |
| 4 | `python3 tools/models/model_features.py` | all `.sfom`, `manifest.json` | `features.json`, `manifest.js` (`MODEL_DIMS`, `MODEL_FEATURES`: what `js/aircraft/fit.js` fits every type with) | 15 s |
| 5 | `node tools/models/dock_foot.mjs` | all `.sfom`, 4, `js/aircraft/fit.js`, `types.js` | `dock_foot.js` (skin at the doors, for the jet bridges) | 1 s |
| 6 | `python3 tools/liveries/build.py --frames` | all `.sfom`, 4 | `frames` in `data/liveries/manifest.json` and `.js` (places of the registrations on every airframe) | 131 s |
| 7 | `python3 tools/liveries/build_brands_js.py --info-only` | `tools/liveries/liveries.py`, `brands_meta.py` | `data/brands.js` | 1 s |

Step 4 must follow every change of a model's shape: `fit.js` stretches a fin that misses the published height, and with an old table it stretched the new,
right fin of the 777 a second time (0.55 m too high, found by `check_dims.py`).

Not in this list, because nothing is written for them: flight decks (`js/aircraft/flightdeck*.js`), landing gear and wheel wells (`js/aircraft/gear*.js`), flaps,
slats and spoilers (`js/aircraft/highlift.js`) are cut and built when the model is loaded.

**Liveries** are painted on the finished models, after step 7: `python3 tools/liveries/build.py UAL UAL-X UAL-G`, then `python3 tools/liveries/test_tips.py` (blue wing tips only on winglets; must say "all right").
The film's aircraft have painters of their own, 4096 px with door outlines drawn from the figures: `hero_787.py --liveries [BRAND ...]` for every 787, `hero_777.py --livery` for United's 777-300ER. `build.py` leaves these
textures out and starts the two painters at the end (`OWN`). Never `atlas.py b77w` or `atlas.py b788`: they write the coarse neutral skins back.

**The other models** (`python3 tools/liveries/atlas.py KEY`, 10 to 40 s each) need no new build. Tried on 22 Dec 2026: shape and texture layout come out as
committed; up to 0.7 % of the texels of the neutral skin differ, because detail pictures of some sources are not in `refs/cache/src`, and `b772` stops for the same reason
(`fg/777_export`). So keep the committed files, and put new steps on top of them as step 3 does. A model that is converted anew (`tools/convert_models.py`) goes through
`atlas.py` first, which takes off the light fans (`light_fans.py`) and calls step 3 itself.

## Checks after a build

`node tools/models/test_*.mjs` (engines, round engines, flaps, gear, flight decks, wings), `python3 tools/models/check_dims.py` (nothing unexplained),
`node tools/models/skin_check.mjs --baseline`, `node tools/models/dock_foot.mjs --check` (no door `stale`), and `qa_stance.mjs` in the browser.
