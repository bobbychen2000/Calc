# takeoff: design:trailer  (journal wf_4c33986a-dc2)

- **path**: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_trailer.md
- **summary**: I wrote the shot design for the UAL857 take-off trailer. It's a design only: no repo changes and nothing rendered. The numbers come from geometry checks in a script, not from renders. The cut runs 2:40.4: 31 shots plus a 6-s end card, delivered at 2560x1072 (2.39:1) with a 1920x804 version for phones.

Files:
- Shot list as JSON (schema sfo-film/4): /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_trailer.json
- Write-up (concept, shot table, budget, music, ATC slots, schema): /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_trailer.md
- Wireframe storyboard (the 777 outline projected through each shot's camera, to check framing): /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_trailer_board.jpg
- Camera map: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_trailer_map.png
- Scripts that regenerate all of the above (`python3 export.py`): /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_trailer_work/

Restart: the killed designer left nothing for the trailer. I reused facts.md and its probes, design/geo_export.json, design/others.json and design_spotter_work/tracks.json.

**Structure.**
- Gate, push and taxi run 31 s: 1x close-ups at the gate, then 20x/6x/30x/28x time-lapses (labelled). One real-time beat: JAL1, also a 777-300ER, takes off on runway 1R past the waiting UAL857.
- The hold and the wait are real time: AAL3035 lands past the hold, a crane line-up, a telephoto from the runway end with SWA3480 crossing, a cockpit zoom, then the engine as the brake releases.
- The take-off is cut on the beat from the drawn brake release (T 1806.78). From lined up (T 1794.78) to 1000 ft (T 1874.6) every recorded second appears exactly once. Cut lengths shrink from 8 s to 1 s.
- Camera moves in the roll and rotation include:
  - a drone pacing the main gear until it is outrun at 26 m/s;
  - a head-on dolly-zoom done by locking the zoom to subject size;
  - helicopter angles, with the helicopter outrun at 126 kt;
  - motion-blurred whip passes from runway-edge cameras;
  - a crash zoom from the tower;
  - a ramp into 0.44x slow motion at rotation;
  - a rotation dolly-zoom;
  - the wheels leaving the runway at 1/4 speed (T 1847.41);
  - the shadow letting go, seen from a helicopter hovering 130 m up.
- Gear retraction is at 1/2 speed from below-left and head-on, then an overflight at 140 m. The finale is air-to-air and into the sun.

**Labels on screen.** Every speed change gets a label, including mid-shot ramps. A strip shows the recording clock (UTC) and ground speed from the replay. The end-card text carries the lighting and clear-sky overrides from the v3 tooling.

**Physical checks.**
- All ground cameras are on airport land at 2.5 m (the engine's floor), at least 13.6 m outside the wingtip.
- Drone and helicopter speeds and accelerations are capped. The camera jet only joins above about 485 ft.
- No camera is inside a building except the tower eye, which is the cab itself.
- No other ADS-B aircraft comes within 90 m of a ground camera during its shot.

**Close-ups.** Every close-up stays within the limits in facts.md. Three are at the edge: a01 registration (199 of 200 px/m), c04 cockpit (126/133), e03 main gear (89/133).

**Render settings.**
- 23 shots: 2560x1072 with `&res=1`, high tier, hi livery. Four of them use 2 motion-blur sub-frames.
- 8 fast shots: 1920x804 with 4 or 8 sub-frames, 180-degree shutter, averaged in linear light, upscaled into the master.
- Estimate: about 6.5 h of locked render time in 35 browser sessions of at most 200 renders each. The per-frame costs are interpolated from the measured benchmarks, so treat this as an estimate.
- No engine change is needed.

**Soundtrack.** music.wav starts 21.958 s into the file, so lift-off lands on the A-chord downbeat after E. Brake release and the slow-motion drop fall on bar lines. The film works with music only. Six optional ATC slots are listed with the windows where they would play in sync and how the music ducks. Those windows are inferred from the traffic, so they need the real audio to confirm.

**Delivery.** The phone version should stream without a download, since you said you can't download on mobile. I specified an H.264 encode with faststart, and 6-s HLS segments if it is published as artifact assets.
- **open_questions**: 
  - Before the full render, check in preview stills that the other aircraft appear on time: AAL3035 abeam the hold (raw T ~1711.1, shot c01), JAL1 crossing 28R on runway 1R (raw ~1397.0, b03), and SWA3480 crossing 28R on runway 1L, passing left of the 777's wingtip (raw ~1797.8, c03). Drop or re-time any shot whose aircraft is not in frame.
  - Check that a session using the 1540 replay pack reproduces the probe's events within 0.25 s (brake release 1806.78, rotation 1840.79, lift-off 1847.41, gear 1851.41). The take-off continuity across cuts depends on it.
  - After the terrain and scene branches merge, re-check ground height and obstacles at the cameras near the 10L end (f01, f02) and the 28R end (c03), and the backgrounds of the air-to-air shots g01-g03.
  - The 2.39:1 scope format (2560x1072 master) is a creative choice that needs the owner's OK. The 16:9 alternative is 2560x1440 at roughly 1.2x the render cost.
  - Is JAL1 drawn with the JAL livery? b03 is optional and can be dropped if that beat doesn't work.
  - Owner decision: whether to use the optional self-generated percussion/riser music layer, and the ATC audio slots, which only apply if usable recordings become available.
