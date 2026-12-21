# takeoff: judge  (journal wf_4c33986a-dc2)

- **scores**: 
  - [1]
    - **designer**: detail ("The Machine", design_detail.md/.json)
    - **score**: 40
    - **notes**: Out of 50: a7 b9 c9 d7 e8. The most truthful design. It checked what the real 777 model animates (only the gear: no flaps, wheel or fan rotation, steering or truck tilt), applied static-fan and static-wheel rules, the ACAP take-off jet-wake envelope, GSE zones and swept-path clearance, and found and cut around the line-up heading snake. Grammar is detail, detail, wide, with a minimap and sourced callouts. Weaknesses: the roll is five 5-7-s medium shots with no build-up and the aerial is a static zoom. 50 browser sessions mean ~3.75 h of start-ups. Its ACC range merger inflated cost (d12 rendered at x3 for a static truck). It did not consider telephoto shadow resolution. Chosen as the spine.
  - [2]
    - **designer**: trailer ("cut like a feature trailer", design_trailer.md/.json)
    - **score**: 36
    - **notes**: Out of 50: a9 b7 c5 d6 e9. Best rhythm and "fancy" moves: cuts tighten on a beat grid, the drone and helicopter get outrun, subject-locked dolly-zooms, a tower crash zoom, speed ramps, the drone rise over G13, the into-the-sun finale; it also has the best music plan. Truth problems on screen: d01 shows "6 tyres spinning up" (wheels never rotate); g01 claims "flaps still at take-off" (flaps are not drawn on the real 777, aircraft.js:540 fullProc); c05 holds tight on a static GE90 fan at take-off thrust (~220 px); head-on 40-44-m frames (d02/e02/f02) and wheel whip-pans (d04/d06/d10) show static fans and hubs; c02 at 10.5x shows the line-up heading snake; the registration decal pops in or out at 350 m in d02/e02/e03. Plausibility: a helicopter 12-20 m AGL and 85-95 m from the roll, a drone 13.6 m outside the wingtip, a 28-m crane 75 m from the centreline. Feasibility: sessions count renders but not warm-up; fast shots render at 1920x804 and are upscaled; 2560x1072 has fewer lines than 1080p; hyperlapses streak 184-276 px per frame with no blur. Most of its moves were grafted after fixing these.
  - [3]
    - **designer**: spotter ("Heavy on 28 Right", design_spotter.md/.json)
    - **score**: 36
    - **notes**: Out of 50: a6 b9 c7 d6 e8. Clearest story: the tower is a recurring vantage, the clock is unbroken, there is a data strip and the cameras are realistic spotter or outside-OFA positions. Introduced the static-fan and registration-decal rules and the HLS phone delivery. Too few angle switches for the brief, with long 6-15-s takes. s17's "flaps retracting" is untrue on screen, and s06 (7x, T 1730-1793) shows the line-up snake. Feasibility: 10.9 h plus 1.5 h of previews leaves almost no re-render room; ACC is applied everywhere (s13 alone is 1,112 renders). Grafted: the real-time long look along the holding 777 (f08), the tower recurrence, the decal rule and the streaming delivery.
- **spine**: design_detail (engineering cut "The Machine"), with grafts from design_trailer (rhythm, platform outrun beats, dolly-zoom, crash zoom, whip-pan, speed ramps, drone rise, push orbit, crane, A321neo pass, SWA3480 crossing, shadow separation, overflight, into-the-sun finale) and design_spotter (hold long look, tower recurrence, decal rule, phone streaming delivery)
- **path**: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/final_shotlist.md
- **summary**: I wrote /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/final_shotlist.md and /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/final_shotlist.json (schema sfo-film-shots/4f, a superset of the /4d and /4 schemas; documented in md s.12). No repo changes were made and nothing was rendered.

The generator and frame-by-frame checker are re-runnable in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/final_work/: final_shots.py, meta_final.py, fevald.py (design_detail's evald.py extended with orbit and pace cameras and ACC fixes), run_final.py, proj_others.py and build_final.py.

**Final film:** 29 shots, 2:41.0 of picture plus a 6-s end card, 2:47 in total.
- Gate shots are real time; push and taxi are time-lapse.
- The take-off is record-contiguous from lined up (T 1791.5) to just past 500 ft (T 1864.45), across 17 shots.
- The roll is unbroken real time with accelerating cuts of 5-5-5-4-3-2-1.5-1.5 s.
- Slowed stretches: a speed ramp to 1/2x across the rotation; the wheels leave at 1/4x on the music's A downbeat (film 2:00.0, music offset 8.0 s); the gear cycle at 1/2x ramps back to real time.
- All cuts fall on the 0.5-s music grid.

**Checks:** every shot is flag-free on the per-frame checks:
- static fan faces ≤ 50 px while the engines run, and static tyres ≤ 40 px while rolling;
- detail floors, and the registration decal never crossing its 350-m draw limit with legible letters;
- platform speed, acceleration and clearance limits;
- no camera on pavement, inside a building or in the 50-mph jet-wake contour.

Other traffic was verified against the raw tracks: AAL3035 in f09, SWA3480 crossing on runway 1L in f12, and JAL1 on runway 1R in the optional insert.

**Problems found and fixed** (evidence in md s.1.1):
- Flaps are not drawn on the real 777 (js/three/aircraft.js:540).
- Wheels and fans never rotate.
- The drawn line-up heading snakes between T 1757 and 1791.
- The registration decal pops in and out at 350 m.
- Telephoto shadow cascades are coarse (CSM sizes them by frustum diagonal, about 0.5 m per texel at 700 m). This is covered by optional E1 below.
- Helicopter, drone and crane positions were implausibly close.
- Session plans did not count warm-up clock advances against the memory leak.
- The ACC range merger inflated cost.
- Only 2.5 GB of disk is free.

**Render settings:** 2560x1440 for every shot (&res=1&fixedres=1), high tier, hi livery, TRAA, 180-degree shutter. ACC motion blur (2-8 sub-frames, averaged in linear light) is used only where the streak needs it. Warm-up is deterministic in 5-s steps at 640x360. Each session is capped at 200 renders and 90 warm-up steps, with a 13.3 GB cgroup watchdog. Pack 1540 is used for all take-off shots, with one pack-wide anchor shift.

**Budget:** 5,572 renders in 30 sessions take 7.7 h. Adding pre-production (probe, splice test, previews, E1 A/B, 2.3 h) and a re-render reserve (1.5 h) gives about 11.5 h on the render lock, within 14 h.

**Delivery:** because the owner is on mobile and cannot download, the deliverable is a private HLS streaming artifact page with 1440p and 720p rungs. If .m3u8 is refused, the fallback is chapter MP4s of 15 MB or less. A 1440p master and a 1080p MP4 stay on disk.

**Engine changes:** none required. One small optional change, E1, sits behind ?csmtele=1 in js/live/controls.js only and tightens telephoto shadow cascades; adopt it only if an A/B still pair shows a gain.

**Open questions:**
- ATC needs LiveATC's permission and the owner's archive files.
- Approve E1?
- Include the optional JAL1 insert?
- Add the optional percussion/riser music layer?
- Infield remote cameras inside runway strips: keep them, or move to perimeter spots?
- Aspect 16:9 or 2.39:1?
- Keep the late-afternoon lighting override?
- Is 2:47 the right length?
- Aircraft-code requests R1-R6 (steering, truck tilt, flaps, control surfaces, wheel and fan rotation) are outside this workflow.
- May the integrator free disk by removing the v2 film files?
- After the scene merge, re-check sight lines and terrain.
- **est_render_hours**: 7.7
