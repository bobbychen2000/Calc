# takeoff: design:spotter  (journal wf_4c33986a-dc2)

- **path**: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_spotter.md
- **summary**: I wrote the spotter-style shot list for the new UAL857 take-off film in two files: design_spotter.md (the design document) and design_spotter.json (the machine-readable shot list). The json uses an extended format, called sfo-film-shots/4, which section 11 of the md documents. I made no repo changes and rendered nothing. I also drew a plan-view map of every camera: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_spotter_map.png. The scripts that build both files and run the checks are in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/design_spotter_work/v2/ (shots.py holds the design, evalshots.py the checks); re-run them after any change.

**The film: 18 shots, 2:37.5 including a 6-s end card.**
- **Gate to runway (0:00-0:23):** all time-lapse and labelled. A ramp camera zooms in on the cockpit at G13 under the title (4x), the push-back from the west apron (12x), and the taxi on taxiway C from the tower cab (8x).
- **The wait (0:23-0:49):** a real-time long-lens look along the 777 at the 28R hold (cockpit, engine side, registration N2639U). Then a locked-off long lens of AAL3035 landing in front of the waiting 777, which is the real reason it held. Then the line-up at 7x.
- **Take-off (0:49-2:32.5), 103.5 s of the film:** from lined up (T 1799) to climbing through about 160 m (T 1863.4), the recording clock never skips or repeats. The 64.4 s of real time is cut across 10 camera positions. CAL5346 is visible at the hold behind the lined-up 777.
- **Slow motion:** the lift-off at 1/4x, tight on the left main gear and the registration from an infield remote camera 108-271 m away; the wheels leave at T 1847.41. The gear retraction at 1/2x from below-left near the 10L end.
- **Camera positions:** the tower cab is used three times. A helicopter hovers at about 1000 ft over the shoreline. A camera jet joins only from T 1890 (about 1,800 ft and 202 kt), with the flaps retracting in shot, then drops back at 4x.

**Checks:** all times and positions come from the replay. Aircraft poses come from the measured display timeline (tl_full / tl_takeoff), and the other traffic from the raw ADS-B. A script checked every one of the 3,660 frames against the measured limits in facts.md, and no warnings remain. The limits checked were:
- the minimum framing for each detail (cockpit, gear, fin, registration);
- the registration decal, which is only drawn within 350 m of the camera;
- the fan blades, which are not animated, so engine fronts stay small whenever the engines are running;
- aircraft detail distance (1800 m) and shadow distance (1600 m);
- sun in frame, clearance from the aircraft, sight lines past buildings, and other aircraft near a camera.

**Render settings:** high tier, 2560x1440 with res=1, hi livery, 180-degree shutter. Motion blur (2-5 sub-frames) is applied only to the time ranges where the background streak exceeds 8 px. That makes 6,991 rendered frames in 43 browser sessions, about 10.9 h on the render lock. Capping the blur at 2 sub-frames (except the lift-off and landing-traffic shots) brings it to 9.2 h. Never ultra/hybrid or 4K.

**Deliverables:** a 1440p master and a 1080p phone version. The owner says they cannot download on their phone, so the plan also includes an HLS streaming page.

**Sound:** the film works with music alone. The music starts 22.5 s in, so its A chord lands on the frame where the wheels leave. Six optional ATC slots are marked. Each plays at its recorded time if that falls in a real-time shot, otherwise as a labelled excerpt; music ducks by 12 dB under speech. All on-screen labels, the data strip and the end-card wording (including the lighting and clear-sky overrides) are specified in the md.

**No engine change is needed.** The tooling changes the renderer needs are in md section 12: keyframes, aim points on the aircraft, zoom by subject size, per-range blur, a deterministic warm-up, chunked sessions, and checks that the drawn pose matches the data.

**Reused from the interrupted designers:** facts.md, the explore and bench results, others.json, and geo.py / tracks.json / landpoly.json / map.py. No partial shot list existed.
- **open_questions**: 
  - Fan rotation is not animated in the aircraft models. The design keeps engine fronts small (fan at most 50 px at 1440p) whenever the engines are running. Animating it would be model code, outside this film-tooling task. Does the owner want it before the final render?
  - Five cameras (A, B, D, F, G) are remote cameras inside the runway strips. They are physically possible but would need airport permission, and the end card calls the cameras virtual. Does the owner accept them, or want only public/perimeter positions? Without them, the close lift-off and gear shots get wider.
  - Three things must be checked in preview stills after the parallel scene merge: the tower-cab view through the tinted glass and mullions (s03, s11, s14); whether equipment or aircraft sit at the two apron camera spots by G13; the helicopter (H) and camera-jet heights against the new USGS terrain. evalshots.py should also be re-run if hangars are added to integration.json.
  - ATC needs the owner to fetch the LiveATC archive files before 15 Nov 00:00Z, plus LiveATC's written permission. Which departure frequency UAL857 was handed to (135.1 or 120.9) is not in the data.
  - The cost of one motion-blur sub-frame at 1440p (4.25 s) and the 4.5-min start-up per session are estimates, not measurements. The first preview pass should measure them, and also memory use during the warm-up steps.
