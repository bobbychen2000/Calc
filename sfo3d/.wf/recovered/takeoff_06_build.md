# takeoff: build  (journal wf_4c33986a-dc2)

- **branch**: wf/takeoff-r1b
- **commit**: 96cdaee7e4512eabfaf5fc31697976119aa3f5ec
- **summary**: The UAL857 animatic is rendered on the v5 build, assembled with cards and music, every contact sheet has been reviewed, and the tooling is committed on wf/takeoff-r1b (d2667d7 + 96cdaee, not pushed). Measured at final settings, the final render needs about 5.7 h on the render lock.

Animatic: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/animatic.mp4
- 1280x720 at 24 fps, 167.0 s (161 s of picture + 6-s end card), music only, -14.9 LUFS.
- Rendered as 966 frames at 640x360, 6 fps, high tier, in 11 sessions plus one re-render of f09; no out-of-memory, lost context or black frames.
- On screen: title, phase labels, speed badges, data strip, minimap, callouts with sources, and an end card stating the lighting-time and sky overrides. No ATC and no LiveATC credit, as decided.

Sheets: 29, one per shot, at /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/animatic/sheet_<id>.jpg. I looked at every one.

Fixes made in fix_shotlist.py; the corrected list is now tools/trailer/takeoff/shotlist.json:
- f01: the fan aim point was 7 m forward of where the engine is drawn, so r1 framed the catering truck. Aim moved to [-14.5, 2.7, 9.7], measured by projecting points into rendered frames.
- f08: nacelle aim point moved to match.
- f09: aim raised from 12 m to 27.5 m (two iterations) so the A321 landing pass is fully in frame.
- End card: "sky cleared" was not true — the clear-sky setting still draws the renderer's default thin cirrus — so the line now says so.

Tooling changes:
- Memory watchdog reads the session's memory cgroup.
- Chunks survive crashes and lost contexts.
- Warm-up steps skip GPU work.
- run.sh: passes, profiles, defaults to `&b3d=near`.
- estimate.py and project.cjs.
- README with measured numbers.

Memory finding: the GPU process grows with every draw. Without `&b3d=near` it reached 14.1 GB on the tower view and was killed; with it, every session stayed at or below 12 GB.

Estimate: 4 sessions at the final settings (2560x1440, 24 fps, motion-blur sub-frames, CRF 12), 92 frames.
- Cost: 2.2-2.7 s per plain frame plus 2.0 s per extra sub-frame; 19 s page load plus 18 s lead-in per session.
- Default plan: 40 sessions, 5,757 renders → 5.7 h. Allow about 7 h with re-renders.

Problems I could not fix within the remit:
- f05 shows the push-back with no tug, because the engine has no tug model.
- 777 livery: the belly line has a kink at the wing-root fairing.
- The fin's globe goes white when viewed toward the low sun.
- Terrain behind the long-lens shots looks smeared.
- At 1440p, 3 blur sub-frames give visible ghosting in fast motion.

BUILD_REPORT: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/BUILD_REPORT.md
- **checks**: 
  - [1]
    - **name**: Animatic render, v5 build
    - **result**: pass: 966 frames at 640x360, 6 fps, high tier, b3d=near; 11 sessions plus 1 f09 re-render; browser at most 12.0 GB; no out-of-memory, lost context or black frames
  - [2]
    - **name**: Assembly (assemble.py + cards.py + audio.py)
    - **result**: pass: animatic.mp4 is 1280x720, 24 fps, 167.0 s, 25.1 MB; no missing frames; 1768 caption events; ATC not used; -14.9 LUFS, peak -1.6 dBFS
  - [3]
    - **name**: Contact sheets reviewed
    - **result**: pass: 29 of 29 viewed; f09 aim fixed and re-rendered; end-card sky wording corrected; problems outside the remit listed in the report
  - [4]
    - **name**: prep.mjs timing tables
    - **result**: pass with 3 warnings: f09 anchor -0.71 s (shot shifted, framing holds), f06 last-frame antenna 8.7 m from design (tolerance 8 m), f11 lined_up event 0.9 s early; pack-1540 shift -0.066 s
  - [5]
    - **name**: check_cameras.mjs on the design
    - **result**: pass: 29 shots, 1 warning (catering truck crosses the f02 sight line)
  - [6]
    - **name**: check_cameras.mjs on the rendered cameras (RENDER_LOGS)
    - **result**: pass: 966 rendered frames checked
  - [7]
    - **name**: Callout numbers vs drawn values (cards.py)
    - **result**: pass: no warnings
  - [8]
    - **name**: Drawn antenna vs design at each item start (film.mjs)
    - **result**: pass: 0.0 m
  - [9]
    - **name**: Final-settings measurement (2560x1440, 24 fps, blur sub-frames, CRF 12, b3d=near)
    - **result**: pass: 4 sessions, 92 frames (f02, f06, f13, f22); t = 0.22 + 2.04 x sub-frames s; memory growth flat to +28 MB per render
  - [10]
    - **name**: Syntax (node --check, py_compile, sh -n)
    - **result**: pass
  - [11]
    - **name**: Temporary disk-guard lowering reverted and nothing pushed
    - **result**: pass: session.sh back to the committed state; film.mjs disk floor default back to 300 MB; branch not pushed
- **open_questions**: 
  - f05 push-back is drawn without a tug (the engine has no tug model). Options: (a) a small engine change behind a URL parameter (e.g. &pushtug=1) that draws a tug at the nose gear while traffic.js towOn is true; (b) start f05 at the forward tow (T 331); (c) keep it with a callout. I recommend (a), for v6.
  - Keep &b3d=near as the default for the final render (now run.sh's default)? Risk: a far building group could pop into view when a moving camera brings it into range mid-shot; none was seen in the 29 sheets.
  - Raise the motion-blur sub-frame count to 8 or more in fast-motion ranges (f13 crash zoom, f22 telephoto pan, f19 whip)? At 3 the 1440p frames show discrete ghosts; the change adds about 0.3 h.
  - Stop f01's zoom-out at about 24 degrees vertical field of view, before the drawn catering truck (a crude box model) fills the right edge?
  - Aircraft workstream: is the 777's white belly with a thin dark line that kinks at the wing-root fairing (f03, f04, f08) correct for N2639U's 2019 livery? This needs photos; I have not verified it.
  - Aircraft materials: is it right that the fin's globe goes completely white when viewed toward the low sun (f19, f21, f23)?
  - Terrain looks smeared behind the long-lens shots (f22, f24; hills in f06, f12): check on the v6 terrain before the final.
  - Disk: the shared disk sat at 106-200 MB free all evening; the final needs about 1.5 GB free (about 0.6 GB of chunks plus assembly).
- **dispositions**: 
  - [1]
    - **id**: f01_fan aim
    - **action**: fixed
    - **reason**: fan aim point measured on the drawn model ([-14.5, 2.7, 9.7]); the design point was 7 m forward, so r1 framed the catering truck
  - [2]
    - **id**: f08_hold aim
    - **action**: fixed
    - **reason**: nacelle aim point moved to [-17, 2.8, 9.7], behind the measured fan
  - [3]
    - **id**: f09_a21n aim
    - **action**: fixed
    - **reason**: aim raised from 12 m to 27.5 m: the A321's whole pass, fin tip included, is now in frame; re-rendered and reviewed
  - [4]
    - **id**: end card sky wording
    - **action**: fixed
    - **reason**: the clear-sky setting still draws js/three/sky.js default cirrus; the card now says so
  - [5]
    - **id**: f05 push-back without a tug
    - **action**: open question
    - **reason**: needs an engine or GSE change, which is outside the tooling remit
  - [6]
    - **id**: livery belly line and fin wash-out
    - **action**: reported
    - **reason**: aircraft code is excluded by owner decision 4
  - [7]
    - **id**: telephoto terrain smear
    - **action**: reported
    - **reason**: terrain shaders are excluded; recheck on the v6 terrain
  - [8]
    - **id**: motion-blur ghosting at 3 sub-frames
    - **action**: open question
    - **reason**: the sub-frame count comes from the judge's render.acc; raising it is a cost/quality choice (+0.3 h)
  - [9]
    - **id**: f11 wide and empty
    - **action**: kept
    - **reason**: the judge's fan-size limit (at most 47 px) forces the wide frame
  - [10]
    - **id**: f02 catering truck hides part of the title
    - **action**: kept
    - **reason**: the truck is real drawn ground equipment, visible for the first second only, and f02 has no alternative camera
- **est_final_render_hours**: 5.7
