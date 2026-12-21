# takeoff: design:detail  (journal wf_4c33986a-dc2)

- **path**: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_detail.md
- **summary**: I designed the engineering cut, "The Machine". It has 24 shots and runs 2:44.8 (2:39.8 of picture plus a 6-s end card). The take-off is the centrepiece: from lined up (T 1791.5) to 500 ft (T 1863.9) the clock never skips or repeats, across 13 shots. Inside that stretch, rotation runs at 1/2x, the wheels leaving the runway at 1/4x and the gear retraction at 1/2x, all labelled. Gate, push and taxi take 40 s and are time-lapsed and labelled where sped up.

Files:
- /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_detail.md
- /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_detail.json (schema sfo-film-shots/4d, a superset of the spotter design's /4, so one renderer can play either cut)
- Scripts that regenerate both files: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_detail_work/ (shotsd.py, meta.py, evald.py, build.py, gen_md.py, template.md)

How the cut works:
- **Rhythm.** Detail, detail, then a wide (aerial, tower cab or long-lens ground camera). A minimap inset runs from push-back to gear-up so the viewer always knows where the aircraft is.
- **Timing.** Details land on the drawn events: crash zoom-out on the left main truck at brake release (1806.78), rotation 1840.79, wheels off 1847.41, gear doors opening 1851.9-1853.5 and closing 1856.5-1858.0, gear up 1858.41. The take-off shots carry an anchor: a probe pass measures the event and shifts the shot's clock so it lands on its frame.
- **What the 777 model can show.** I checked js/three/aircraft.js: the model animates only the gear legs and the belly doors. It has no nose-wheel steering, wheel or fan rotation, truck tilt, flaps, slats or control-surface motion (the app's flap setting draws nothing on this model). So:
  - the GE90 fan close-up is at the stand with the engines off;
  - the trucks are shown close only when stopped or seen from behind;
  - steering, tyre and engine facts appear as callouts sourced from Boeing's airport planning document (refs/cache/acap);
  - every frame is checked so a fan face never exceeds 50 px with engines running, and a turning wheel never exceeds 40 px when its hub faces the camera.
- **Camera checks, frame by frame.** Detail-size limits from facts.md, the registration-decal 350 m limit, LOD and shadow distance, sun in frame, building sight lines, runway/taxiway pavement, the aircraft's swept path, the vehicles placed around a parked aircraft at G13, the take-off jet blast read from the Boeing document (s.6.1.12), platform speeds and other traffic. No flags remain except a 45 %-chance catering truck that could block d01; an alternate camera position is specified.
- **Render.** 2560x1440, high tier, `&fixedres=1&res=1`, hi livery, TRAA, 180-deg shutter, motion-blur sub-frames only where the background streaks more than 8 px. The 1080p version is a 1.78x supersampled downscale. Cost: 5,627 rendered frames in 50 browser sessions, about 570 min (9.5 h) on the render lock, plus a preview pass of about 2 h. Fallbacks save 47 and 21 min.
- **Sound.** It works with music.wav alone. Offset 12.66 s puts the E-to-A chord change on the frame where the wheels leave. Seven optional ATC slots are marked: in sync where a real-time shot covers the call, labelled excerpts otherwise, with the music ducked -12 dB under speech.
- **Delivery.** You said you can't download on mobile, so the film is planned as an HLS streaming page you open by link, plus a 1080p faststart MP4. The 1440p master stays on disk.
- **No repo or engine change is needed.** One optional render-quality change (an in-page motion-blur buffer behind `?acc=n`) is listed but not assumed in the budget.

Restart: no earlier engineering-cut files existed. I reused facts.md, explore/ and bench/, plus the spotter designer's geometry helpers, traffic tracks and JSON schema.
- **open_questions**: 
  - Owner decision: steering angle, main-truck tilt, flap/slat and control-surface deflection, wheel rotation and fan rotation (R1-R6) need aircraft-code changes this workflow may not make. Without them the brief's steering, truck-tilt, flap/slat and control-surface details are given as sourced callouts, not shown in motion.
  - Preview must list the vehicles placed around G13 (SFO.gateSys). If a catering truck stands at door 2R (probability 0.45), d01 switches to its alternate camera. It must also check whether a push tug is drawn at the nose before T 230 (d03) and how the tower cab glass and mullions look from inside (d06, d16, d20).
  - After the USGS terrain merge: re-check d02 and d22-d24 for camera height and terrain sight lines, rerun evald.py for new hangars, and look at the 777 fin from behind in d11, d13, d17 and d19.
  - Two display artefacts in js/live/traffic.js, not this workflow's code: (1) the drawn line-up heading snakes about 20-40 deg in 2-3 s between T 1763 and 1779, which the cut avoids; (2) the drawn roll starts 4.6 s after the raw brake release, which the end card states. Should either be fixed upstream?
  - For the integrator: the spotter design's s17 caption says 'flaps retracting 1897.2-1901.3', but nothing moves on the real 777 model, so that caption would be untrue on screen.
  - The design timelines come from packs trimmed at 0 and 1540; this cut renders with packs 0, 900, 1290 and 1610. The verify gates and anchors must confirm the drawn poses (d08 needs 86 warm-up steps and 2 sessions).
  - Inferences to confirm or accept: wheels treated as braked once retraction starts; the jet-blast contours extended beyond the width plotted in the Boeing document (d17 and d19 touch the extended 35 mph zone only).
  - ATC needs the owner's LiveATC archive files fetched by hand before 15 Nov 00:00Z, and LiveATC's written permission. Without them the film is complete with music only.
