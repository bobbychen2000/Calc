# Final merge of the film (written 2026-12-23 00:05 UTC)
Target: a copy of /home/user/calc-next (HEAD a90f4195 + the uncommitted edits of the LAMPS, DOTS and RIPPLES agents there).
Tried 00:03 UTC on scratchpad/merge1: air + fan (final states): exit 0, test_rig, check_glsl, test_skin, test_skin_shape, test_film, test_tips pass.
1. Wait: wzw6vk2r1 (cockpit, wf_45b53108-8b6), wb87j7zyu (leftovers, wf_77ef981e-03d), wzk3q944g (ripples, wf_46c54119-46e).
2. Copy calc-next/sha3d (tracked + untracked, without out/ refs/) to a scratch copy M; `python3 /home/user/calc-air/sha3d/out/film/air/finish/merge_all.py M air fan ck`.
3. shots.json: move all pos / aim / focus points of b06_engine and c03_fan by [0.683, 0.178, 0.216] (engine stands there now; see calc-fan/sha3d/out/film/fan/merge/fan_on_calc-air.patch); check b06_engine ev on the last key; js/film/film.js per-shot post options (render.post) must be there.
4. cp calc-air/sha3d/out/film/air/patches/test_skin_shape.mjs to tools/aircraft/.
5. skin.js chartOf belly line (4.9) must be in; shadeSkin: no clear coat on bare metal, fade highlight at grazing view (untested by PARTS team); remove unused ROTOR_VS/FS; traffic.js tugs(): tug: true; docs lines for CLAUDE.md.
6. Tests: test_rig test_flaps test_tips test_wing_stretch check_glsl test_skin test_skin_shape test_flightdeck test_flightdeck_inside test_film build_days --check test_gate_sync test_surroundings fit_sky --check.
7. Copy M/sha3d back over calc-next/sha3d; page jobs; then resume the realism workflow (director + two critics) with an updated director prompt.

## Added 00:25 UTC after the leftovers workflow (lamps, dots) finished
Edits already in calc-next (uncommitted): js/env/lighting/lamp_glare.js (new), js/env/aircraft_lights.js, js/shaders/sprites.js, js/film/post.js, js/world/gse_near.js, js/world/gse_turn.js, js/scene.js.
AFTER the merge, exact replacements (full text in wf_77ef981e-03d/journal.jsonl, field needed_elsewhere of both agents):
- js/film/film.js: `O.n = (now.shot.render && now.shot.render.n && n0 > 1) || n0;` -> `O.n = (n0 > 1 && now.shot.render && now.shot.render.n) || n0;`  (IMPORTANT: 7 shots with their own n were drawn with ONE sub-frame; render time of those shots goes up 6-8 times)
- js/film/film.js: jitter with COLS table (each sub-frame its own row and column).
- js/live/surroundings.js line 33: dt of cars (S.film, S.now[1]) - try and look.
- js/world/gse_apron.js line 68: unshift opaque items (identical picture, 4 % faster) - optional.
- tools/aircraft/check_glsl.mjs: add ['sprite', S.SPRITE_VS, S.SPRITE_FS].
- js/live/app.js: setLightEnv(E) (drop DAY_GAIN argument) - tidy.
- js/live/aircraft.js line 141: uLights separate for nose and wing lenses (wing lenses look lit while taxiing).
- docs/phase5/light.md section 7 and 8, tools/film/README.md lines (texts in the reports).
- Decide: a01_lights lens.flare 0.9 (lamps now modest in full sun).
