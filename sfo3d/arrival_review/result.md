# UAL900 arrival film: result

United 900, Boeing 787-9 N71112 (hex a9825a), London Heathrow to San Francisco, 8 November 2026. Branch `wf/arrival`, folder
`sfo3d/tools/trailer/takeoff/arrival/`. The film is not rendered: it **waits for the rebuilt 787** (next section).

## Preview `film-a1p` is nearly standing still: memory (23 December 2026, 09:55 UTC)

Read from the pushed parts with `farm.mjs list` and `status` (d5c22ad2); nothing was started or changed.

- 1615 of 1944 frames are there. Machines 2, 3, 4, 5, 6, 8 and 9 have finished their share. Missing: machine 1 177 frames (`pilots` 37-79, `taxi_lapse` 46-83, `dock`),
  machine 10 139 (`terminals` 63-71, `hold` 0-45, `turnin`), machine 7 13 (`round_g` 28-40).
- **Cause:** in `pilots`, `terminals`, `round_g` and `sister` nearly every session ends with `"stop": "memory ..."`, e.g. `pilots_0035_0035.json`: 3186 MB, floor `MEM_FLOOR_MB` 3200,
  own processes 13128 MB. It then has one to a few frames, and a new session costs about 6 minutes.
- Pace of the last seven pushes: machine 1 6.6 frames an hour, machine 7 12, machine 10 33. At that pace machine 1 needs about a day; the plan said 0.6 h for the whole share.
- The idle machines could take the rest of machines 1 and 10. **The final render meets the same limit in the same shots**, at 2560x1440, so the memory these shots need is worth
  bringing down before it starts. Only lowering the floor looks risky: the containers allow about 13.7 GB.

## For the merge, before the United textures are baked (23 December 2026, 00:40 UTC)

**The next bake on `wf/scene` turns the 777-300ER's wing tips blue again.** Tried at 6b03eea5 in a copy: `build.py UAL --models b77w` gives blue tips (0, 50, 161);
the texture shipped there now has plain ones (243, 243, 243). Cause: `_united` in `tools/liveries/liveries.py` says `if b787: c.bare_tips()`, `else: c.tips(UA['united'])`.
N2749U, parked beside UAL900 in `turnin` and `tail`, has plain tips on photographs in this livery. The line should be

    if b787 or c.key in ('b772', 'b77w') or c.type == 'b764': c.bare_tips()

The 777-200 and 767-400ER have no winglets either; plain tips are inferred for them, no photograph in this livery was found.

## Waiting for the rebuilt aircraft

The owner decided on 22 December 2026 to wait. A render on this branch was started and stopped within minutes; no clip of it is kept.

State of the work that belongs in this film, on that day at 22:20 UTC:

| Branch | What | In `wf/app-fixes`? |
|---|---|---|
| `wf/hero-787`, `wf/hero-777`, `wf/flaps` | rebuilt aircraft, moving flaps, slats and spoilers | yes |
| `wf/gear`, `wf/engines`, `wf/cockpit` | landing gear in motion, fans and cowls, flight-deck windows and glass | no |
| `wf/ground-fixes`, `wf/scene-effects` | taxiway lines; bridge landings, cars, tyre smoke | no |
| `wf/neighbours`, `wf/ua-globe` | parked types, United's globe livery | no |

The main session merges all lanes and then starts both film renders (`.wf/BOARD.md`; `.wf/briefs/90_merge.md` on its branch). This lane starts none.
What this film needs after the merge:

1. The merged scene on this branch. For the wing rule take **theirs** (`WING_AFT`, first in 3d354523 on `wf/app-fixes`), not no. 8 below: it also keeps the 777-300 whole.
   Tip colour, measured in the textures of `wf/app-fixes` and `wf/engines` at 22:35 UTC: 787 and 777-300ER plain, as they should be; United's 777-200 (N794UA is in `last`) and
   767-400ER still have blue tips. On this branch they are plain: `_united` in `tools/liveries/liveries.py`, the line with `bare_tips()`. Same rule, no photograph of these two.
2. Take the renderer of `wf/takeoff-v2` (0880b98e or later). Without it a lost graphics context can leave black clips that count as done.
3. `probe`, `check_cameras.mjs`, `arrival/city_check.mjs`, `meter`, `plan`, in this order. Only the shot list, texts and music carry over; `ev.json` does not.
4. Texts: the note "Modelled" says that flaps, spoilers and reversers are not shown. This will be wrong for flaps and spoilers.
5. Look again at the shots that were built around faults of the old model: `gear`, `engine`, `hold`, `lineup`, `touch`, `tower`. The waived wheel rule in `gear` too.
6. Stills of every shot, then the render. It needs a place for its clips, 3 to 4 GB; this machine is temporary.

## Numbers

These are for the scene as it is on this branch now.


- Film: 162 s of picture (26 shots, 3,888 frames at 24 fps, 2560x1440) and 18 s of closing notes: 180 s with the notes.
- Camera check (`check_cameras.mjs`): 26 shots, 0 broken rules, 1 waived. The waived rule is the wheel hubs in `gear`: the wheels stand still in the air before landing.
- Cameras against the city buildings and trees (`arrival/city_check.mjs`, own tool): 0 shots with a finding.
- Plan (`film.mjs plan`): 26 shots, 3888 frames (162.0 s), 8788 renders, 68 sessions to do. No frame needs more than the limit of 24 copies (most: `shore` 24, `tower` 23, `pilots` 22, each for a moment in a zoom).
- Time (`estimate.mjs`, scaled from the 640x360 draft): render lock: 13.3 - 21.6 h (expected 15.7 h: frames 11.7, before them 4.0).
- Time from the 1440p stills' own render times (last still of each shot): about 10.5 h for the frames, plus the session starts above.
- Disk: clips 2.78 - 4.17 GB; with master and deliverables up to 7.22 GB; free now 62 GB, floor 8 GB
- Per shot: `estimate.txt`. The time is for one machine like this one (4 cores, 16 GB, software rendering). It splits well over several.

Render command (from `sfo3d/`, after `probe`):

```bash
node tools/trailer/takeoff/film.mjs run --shots tools/trailer/takeoff/arrival/shotlist.json --out DIR --budget 170
```

`ev.json` in this folder holds the exposures; copy it to `DIR/ev.json` first. Texts, notes, chapters and score cues are in
`shotlist.json` (`labels`, `finish`, `music`), in the format of `assemble.py` and `music.py` on `wf/takeoff-v2` (a27dad5).

## Shot list

| No. | Shot | Film time, s | Camera | Speed | What it shows |
|---|---|---|---|---|---|
| 01 | `open` | 0-8 | camera_plane | 1x | London flight over the south bay, camera comes round from behind |
| 02 | `fin` | 8-13 | camera_plane | 1x | fin and N71112, crash zoom out to the whole aircraft |
| 03 | `gear` | 13-21 | camera_plane | 1x | landing gear coming down, close |
| 04 | `glitter` | 21-26 | camera_plane | 1x | from above against the Sun on the water |
| 05 | `wing` | 26-31 | onboard | 1x | view over the wing: Foster City lagoons |
| 06 | `bridge` | 31-38 | camera_plane | 1x | from above over the San Mateo-Hayward Bridge |
| 07 | `shore` | 38-44 | drone | 1x | long lens from the shore, passing overhead |
| 08 | `pilots` | 44-52 | onboard | 1x | runways from flight-deck height, crash zoom in |
| 09 | `crossing` | 52-58 | tripod | 1x | 757 lifts off runway 1R under the approaching 787 |
| 10 | `flyby` | 58-64 | helicopter | 1x | beside the aircraft, over water |
| 11 | `fence` | 64-68 | camera_plane | 1x | over the light pier to the runway numbers |
| 12 | `touch` | 68-74 | remote | 1x, 1/2x around the touchdown | touchdown, labelled 1/2 speed |
| 13 | `terminals` | 74-80 | remote | 1x | landing roll in front of the terminals |
| 14 | `rollout` | 80-85 | helicopter | 1x | landing roll from above |
| 15 | `tower` | 85-90 | tower | 1x | from the tower cab, zoom in |
| 16 | `exit` | 90-96 | remote | 1x | leaving runway 28R |
| 17 | `taxi_lapse` | 96-103 | drone | 9x | taxi from above, 9x |
| 18 | `engine` | 103-107 | drone | 1x | engine and logo passing close |
| 19 | `hold` | 107-112 | drone | 1x | pan along the waiting aircraft |
| 20 | `sister` | 112-120 | drone | 2.5x | United 901, also a 787-9, passes |
| 21 | `round_g` | 120-127 | drone | 9x | around Boarding Area G, 9x |
| 22 | `lineup` | 127-132 | drone | 2x | along the pier, crash zoom to the nose |
| 23 | `turnin` | 132-139 | drone | 8x | turn into G7 from above, 8x |
| 24 | `tail` | 139-144 | drone | 2x | N71112, pull back to the gate |
| 25 | `dock` | 144-152 | drone | 12x | both jet bridges drive to the doors, 12x |
| 26 | `last` | 152-162 | drone | 1x | gate G7, zoom out to the whole airport, United 857 lifts off |

## What was checked

- Every shot was rendered at least once at 2560x1440 and looked at as a whole picture. One line per picture is in the next table.
- The whole film was rendered at 640x360, 6 fps, one copy per frame, and watched as contact sheets, in the version of the list committed
  here, before the wingtips were mended. `verify.mjs` on these clips: 8 marks and labels, 0 failures; gear out, gear down and touchdown are drawn within one frame of the probe's times.
  The clips themselves are not committed.
- Texts: a trial of `assemble.py` from `wf/takeoff-v2` on the 640x360 clips put title, captions, speed strip and closing notes where they
  belong. A trial of `music.py` gave 180 s of score at -15.6 LUFS, peak -1.0 dBFS. Neither the clip nor the sound is committed.
- Exposures (`ev.json`): metered with the present shot list and aircraft, three readings per shot, 78 in all; one value per group of shots (median).
- Facts in the texts and where each comes from: `arrival/cards.json`.
- Touchdown 13:02:24 PST and parking 13:14:40 PST are the times of the smoothed track.

## Pictures in this folder

The number in front is the shot, the number behind is the frame. All are 2560x1440.

| File | What was seen |
|---|---|
| `01_open_0150` | Aircraft over the south bay, bridge line and hills in haze. Clean. |
| `02_fin_0112` | Port side, N71112 and flag. Belly closed (an earlier camera from below looked into the open wheel bay). |
| `03_gear_0160` | Both main legs down. The door is a plain white square and the lower beacon sits just clear of the belly. |
| `04_glitter_0060` | Aircraft against the Sun on the water. Clean. |
| `05_wing_0070` | Wing over the Foster City lagoons. Near ground is soft imagery, houses stand only in part of it. |
| `06_bridge_0090` | From above over the bridge. No cars on it. |
| `07_shore_0100` | Port side from below, gear down, N71112 readable. The near engine covers part of the logo at this moment. |
| `08_pilots_0040`, `_0150` | Runways 28L and 28R from far and near; light piers, terminals, traffic. Clean. |
| `09_crossing_0086` | 757 lifting off under the 787. Far left the bridge ends in the air (about 20 pixels, see below). |
| `10_flyby_0080` | Port side low over the water. Clean. |
| `11_fence_0046` | Aircraft over the light pier, runway numbers, the 757 climbing. Clean. |
| `12_touch_0096` | The moment of touchdown: right main gear on the runway, left just above it. Registration missing (see below). |
| `13_terminals_0110` | Landing roll, sign "8" (8,000 ft left), terminals and hills. |
| `14_rollout_0060` | Runway from above with shadow. Clean. |
| `15_tower_0070` | From the tower across both runways. The registration is missing (see below), taxiway edge lines have kinks. |
| `16_exit_0060` | Leaving the runway, N71112 readable. |
| `17_taxi_lapse_0070` | Crossing runway 28L towards the terminals. |
| `18_engine_0060` | Engine, nose and logo. The lower beacon hangs just under the belly, the edge of the "U" is stepped. |
| `19_hold_0030`, `_0060`, `_0104` | Start, middle and end of the pan along the aircraft. In the middle the plain square gear door passes through the centre of the picture. |
| `20_sister_0110` | United 900 and 901 passing, tower and Boarding Area F behind. |
| `21_round_g_0060` | Boarding Area G, International Terminal, tower. |
| `22_lineup_0030`, `_0100` | Aircraft in front of the pier with signs G4, G7 and G8; nose and engine close. |
| `23_turnin_0120` | Turning onto the G7 line, wing clear of the 777 at G8. |
| `24_tail_0012`, `_0112` | N71112 filling the frame, then the aircraft in front of G7. |
| `25_dock_0176` | Both bridges at the doors, none touches wing or engine; sign G7 with "B789". |
| `26_last_0200` | Whole airport, UAL900 at G7, United 857 lifting off behind. |

## Problems in the scene and the tools (only no. 8 was changed there)

1. **Registration disappears with long lenses.** `js/three/aircraft.js` has 32 slots for registrations, given to whoever asks first
   (`RegAtlas`, lines 366-381; the comment promises the nearest). The film tool divides the distance by the zoom (`page.js:90`), so a long lens
   near the terminals makes 50-80 aircraft ask. Six shots were rebuilt with shorter lenses. More than 32 still ask in `crossing`, `touch`,
   `tower`, `engine` and `last`; it was seen missing in `touch` and `tower`. Giving the slots to the nearest aircraft, or more slots, would mend it.
2. **787-9 model:** plain square main-gear doors, open wheel bays without doors when the gear is up, lower beacon not touching the belly,
   stepped logo edges very near, thin seams through some windows. Flaps, spoilers and reversers do not move,
   wheels do not turn, no tyre smoke. The closing notes say so for flaps, spoilers and reversers.
3. **San Mateo-Hayward Bridge** ends in the air at its landing (`tools/terrain/build_roads.py`), seen in `crossing`. It carries no cars.
4. **Taxiway lines:** kinks in the edge lines near taxiway E and coarse curves at Boarding Areas F and G; soft patches on the apron.
5. **`check_cameras.mjs` does not know the city buildings and trees.** Two cameras stood in or behind a building and passed. `city_check.mjs`
   covers this for the present list.
6. **`film.mjs meter` keeps all shots in one session** and ran out of memory after 14 shots. Four runs of 5 to 8 shots, merged into
   `ev.json`, went through.
7. **The copy planner overstates movement** in shots flown beside the aircraft (points in empty air). These shots have a larger blur step by hand.
8. **Wingtips of the 787-9: wrong shape and wrong colour** (seen by the owner). **Mended on this branch**, in the shared aircraft files, with the owner's
   leave: `js/aircraft/fit.js`, `js/aircraft/stretch.js`, `tools/liveries/` and United's textures. Before and after: `wingtips_before_after.jpg`.
   All 31 stills in this folder were made again after that and looked at beside the old ones: the tips and their shadows differ,
   and the exposure by at most 0.12 stops.
   - Shape: the 787-9 is the 787-8 model made longer. `js/aircraft/stretch.js` moved everything behind a cut 38 m from the nose 3.05 m back. The swept
     tips reach behind that cut and were pulled along: a blade with two kinks. Tip end was 45.98 m from the nose, is 42.93 m now; Boeing
     (D6-58333 Rev Q, p. 2-6): 43.36 m. The wing outside the body is now left alone.
   - The same fault bent the outer wings of the 787-10, A350-1000, 777-300, 777-200LR, 777-9, 737-600, 737-700 and 737 MAX 7; these are mended too.
     Left over: the wing roots of the 777-300 and 777-200LR, where the cuts themselves lie in the wing.
   - Colour: United's release says "engines and wingtips" in United Blue, and the project painted it on every type. Photographs of three 787-9s (two in
     this livery, one in a special scheme) and two 777-300ERs show unpainted tips; one of these is N2749U, the 777
     parked beside UAL900 in `turnin` and `tail`. The blue now stays on types with winglets. The 787s, 777s and the
     767-400 have plain tips; for the 777-200 and 767-400 this is inferred, no photograph in this livery was found.
   - Checks, old against new: `check_dims.py` 35 flagged rows, all explained, both times (only the 737-700 winglet heights differ, now closer);
     `test_gear_rig`, `dock_check`, `skin_check`, `qa_stance` same results; JavaScript and Python give the same shape for 43 types. In the textures
     only the tips changed. A new `probe` gave the same flight, byte for byte.
   - Other branches and films get the fix only when this branch is merged. Their own `probe` and `meter` must then be run again: the film tool
     refuses recordings and exposures from another version of `js/` or `data/`.

## Not done

- No film rendered, no 1440p moving clip. Stills cannot show flicker or stutter at full size.
- Music heard only as numbers and level, not by ear.
- Tools of `wf/takeoff-v2` not merged; they were only run from a copy outside the repository.

## Doubts

- **Memory:** no whole 1440p chunk was rendered. `pilots` left 4.7 GB free at 1440p. Still sessions that go through several shots ran short of memory after
  3 to 7 stills on this 16 GB machine; the tool then starts a new session by itself. The estimate does not count such extra starts.
- **Render time.** `estimate.mjs` scales from 640x360 and moved by several hours when draft clips were exchanged. The 1440p stills logged their own
  render times; with these the frames alone come to about 10.5 h, one or two stills per shot. Session starts come on top.
- **Touchdown:** the smoothed track keeps the aircraft within 0.6 m of the runway for 2.6 s before the wheels touch, so the speed strip says "~0 ft" from the
  start of `touch`. The real height in these seconds is not in the reports.
- `dock` (12x) and the start of `last` show jet bridges and vehicles moving by the model's own rules, not from a recording.
- Parked aircraft that send nothing come from `pack/parked_20261108_2038.json`: they were seen arriving at the stand, that they stayed is inferred.
