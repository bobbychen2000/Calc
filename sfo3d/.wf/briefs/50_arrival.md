# Lane: arrival film (branch wf/arrival, own cloud machine)

Owner's goal: two films from the full SFO Live 3D rendering, the UAL857 take-off (made in parallel on `wf/takeoff-v2`) and this one, the UAL900 arrival, on the same scene with the same tool.
"Fancy angle switches and fancy zoom in/out with details and higher resolution and much better rendering"; music only (no ATC, no voice); the owner watches on a phone.

The film: United UAL900, Boeing 787-9 N71112, hex a9825a, London Heathrow to San Francisco, 8 Nov 2026. Real recorded ADS-B, same replay pack as the take-off film
(`tools/trailer/takeoff/pack/`). F0 = 2026-11-08T20:45:58.662Z. Events (s after F0): gear out 791.0, gear down 798.0, touchdown 985.5, parked at gate G7 1721.1. About 2:45, 2560x1440, 24 fps.

What there is
- `tools/trailer/takeoff/README.md`: read it completely first (order of work: probe, check_cameras, meter, plan, still, run, verify, estimate; shot-list schema `sfo-film/1`).
  `test/arrival.json` is a two-shot smoke test with this aircraft. The old arrival film's list is `tools/trailer/track/make_shots3.py` (older scene, older tool; take the ideas that worked, not the format).
- `.wf/briefs/40_takeoff.md`: the take-off film's brief with every lesson so far (copies as the budget, loading of the detailed buildings, things that cannot be in a picture). It holds here too.
- `.wf/briefs/00_rules.md`: rules of the repository. Never a voice or ATC audio, no Google imagery in anything, no personal data, no model names in commits.
- Weather and light are observed: FEW008 BKN200, thin wind-drawn cirrus, Sun about 32 to 34 deg up in the south. Do not change them.

What to make (all under `tools/trailer/takeoff/arrival/`; do not edit the shared tools, `js/`, `data/`: report what is wrong with them instead)
1. `shotlist.json`: about 20 to 28 shots, about 3,960 frames, at most about 9,000 copies (`film.mjs plan`). Arc: over the Bay or the hills on the way in, gear coming down as its own clear shot,
   over the water on final, runway from the flight deck's height, touchdown with tyres and spoilers (use the slow motion with care, labelled), reverse / roll-out, exit and taxi past the terminal and other
   traffic, the turn into G7, parked, last wide shot. Fast crash zooms in and out, detail shots (flaps, main gear, engine, winglet curve, fin with the painted registration N71112), changing sides and heights.
   Known faults to frame around: the 787-9 fan does not fill its inlet (never look into it), other aircraft parked at neighbour gates may be simple, the apron is soft from very near.
   Time-lapse, slow motion and drawn speeds get honest labels. `check_cameras.mjs` with 0 broken rules.
2. Exposures metered on this scene (`ev.json`), and an estimate.
3. Stills: at least one 1440p still for every shot family (approach, gear, final, touchdown, roll-out, taxi, gate), looked at one by one at full size and corrected until nothing looks wrong: hero, but also
   the whole picture (vehicles on runways, bridges through aircraft, blank boxes where a detailed building belongs, floating or sunken wheels, cropped logos, empty frames).
4. An animatic of the whole film, 640x360 at 6 to 8 fps, watched as contact sheets.
5. Cards and music: the take-off lane writes the shared tools for them on `wf/takeoff-v2` (item 6 of its brief). Fetch that branch when you get there; if they are there, use them with this film's own texts
   and a cut on the music's phrases; if not, commit the texts and times as `cards.json` and leave the rest to the coordinator.

How to work here
- `export MEM_FLOOR_MB=3200 RENDER_LOCK=none`; the container allows 13.7 GB, one browser at a time. Known-good environment for rendering: `.wf/briefs/render.md`. Runs over 10 minutes go into the background.
- Commit and push to `wf/arrival` after every step (this machine can vanish), stills as JPG or PNG under `sfo3d/arrival_review/` (at most 3 MB each, they are deleted before the merge), films and probes not.
- Commit messages end with the two attribution lines given in your own session. No pull request, no other branch.
- Finish with `sfo3d/arrival_review/result.md`: commit, shot list, `--budget`, copies, estimate, the stills with one line each on what you saw, what is not done, what you doubt.
