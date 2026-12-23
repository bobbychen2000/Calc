# Unfinished work, saved on 23 December 2026

The owner paused the work of this night to save the shared weekly limit. Nothing in this folder is used by the app; it holds what was not joined yet (the new tail of the 777 and the second shadow repair are joined since 04:30 UTC), so that the work can go on on another machine.
What is finished, half done and left stands in `../docs/OPEN_ITEMS.md`.

| File | What it is | How to take it up again |
|---|---|---|
| `repair_round.patch` + `repair_round/` | program changes of the nine repair teams (tree `calc-fix`), made on commit 163b2770; the folder holds changed pictures | `git worktree add --detach ../calc-fix 163b2770`, then `git apply --exclude='*.webp' sha3d/wip/repair_round.patch` there, then copy the pictures to `data/liveries/CES/` |
| new files `data/models/*-2.sfom`, `data/highlift/*-2.bin`, `data/liveries/*/b788-2*` | round engine cowls and fans of the neighbour aircraft, the new 787 with its paint; nothing loads them before the patch above is in | rename `b788-2` (it reads like a Chinese registration and disturbs the identity check) |
| `cockpit.patch` | the flight deck of the 777 seen from outside (tree `calc-ck`), made on commit b10669cc of that tree; join it with `tools/merge_all.py` | the two replacements for the new shadow maps in `js/shaders/flightdeck.js` (`tools/flightdeck_shadow_change.txt`, newer than the three in `tools/MERGE_RECIPE.md`) are a must |
| `cockpit_study/` | measured window outlines of the A320 family, 737-800, A330, A350, 777-300ER and 787-9 with the tools that solved them; the building of the four other types had just begun | brief: `briefs/cockpit-from-outside.js`, last stage |
| `tools/` | join script and recipe, generator of the sun-locked film shots, notes of the film's first judge, the list of items per team | |
| `reports/` | what each repair team did, item by item, what it left out and what it newly found | |
| `briefs/` | the full orders of the repair round, of the director and the two critics, and of the cockpit team | start again from there; team FILM worked from 04:50 to 05:42 UTC by mistake (it was not to start) and was stopped: end card, music for phone speakers, sun lines of c12 and c13, bloom with a knee and the title shade are in the patch, no report was written, the texture filter and the exposure steps are open |
| `item_rows/` | the 1,127 notes of the six readers behind `OPEN_ITEMS.md`, and which note went into which item (`map.tsv`) | |

Before joining `repair_round.patch`: the published state has the new tail since 04:30 UTC, the patch was made before it. Both change `js/aircraft/rig.js`, `js/shaders/aircraft_real.js`, `tools/liveries/skin.py` and `skins/CES_b77w.py`; join three ways, then draw the
paint skin once more: `python3 tools/liveries/skin.py CES b77w` (2 minutes), because both sides hold a picture `b77w-skin.webp` of their own.
A new machine also needs: fonts and photographs of `refs/cache` (not public), `numpy scipy pillow fonttools`, `glslangValidator`, and for films `SOFTGL=1` with SwiftShader (`tools/film/README.md`).
