# takeoff: review:look:r2  (journal wf_4c33986a-dc2)

- **findings**: 
  - [1]
    - **id**: B1
    - **severity**: blocker
    - **title**: f24 hero close-up: main wheels frozen at 180-187 kt in 1/4x slow motion
    - **evidence**: 117.5-121.0 s (film), the music downbeat and the 'Wheels off' callout land here. Frame: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_119.9.jpg shows 'drawn GS 186 kt' and SLOW MOTION 1/4x. The 16-spoke hubs are about 150 px tall at 720p (about 290 px at 1440p) and perfectly still while the runway streaks past (r2c measured about 370 px per frame at the ramp). The engine does not rotate wheels: js/live/models.js gear roles swing legs only, and end card 3 says 'Not animated: wheels'. At 1/4x a 52-in tyre at 186 kt turns about 23 rev/s, or about 0.24 rev per output frame, so the hubs should be a blur. The shot list has wheel_hub_px checks for f13/f15/f17/f19-f21 (36-39 px) but none for f24, the one shot built around the wheels. A disclosure on the end card does not rescue a 5-s hero image.
    - **suggested_fix**: Reframe f24 so the hub faces do not read. Preferred: move the remote to the shadow (north) side of 28R at about along 2300 m, 80 m or more off the centreline and 0.8-1.5 m AGL; gate it for water and the RSA. At 11 deg sun from the WSW and heading 298 deg, the right truck is backlit, so the tyres silhouette against the sunlit runway and the wheels-off gap reads as light under dark tyres. Alternative: keep the south remote but put it about 30-35 deg aft of abeam and lower, so the hubs foreshorten to slivers. Add a gate rule: wheel_hub_px_max <= 40 at 1440p whenever the drawn gs is above 30 kt. Real wheel spin needs an aircraft-shader change (out of remit): request it from the aircraft workstream rather than faking it in post.
  - [2]
    - **id**: M1
    - **severity**: major
    - **title**: Fin and titles wash to white or lavender in far more shots than the M6 fallback covers
    - **evidence**: Fully white fin:
- 97.8 s, end of f19: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_97.8.jpg
- 99.5-100.0 s, f21: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_99.6.jpg. The insert's whole subject, 'fin and globe streaking away', is missing.
- 136.0-138.5 s, end of f26: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_136.6.jpg

Pale lavender fin:
- f04 hero close-up 17.5-23.5 s: t_18.5.jpg
- f12: t_65.0.jpg
- f06: t_33.6.jpg, t_35.2.jpg
- f09: t_52.8.jpg

The UNITED titles also fade blue to white (t_43.6.jpg, t_70.95.jpg).

Reference photos (rev1_look/ref_dl/ref_5113d5.jpg, ref_71935d.jpg, ref_d4d17c.jpg) show a solid deep-blue fin with a bright-blue globe, solid blue titles, and one smooth belly line. r2_options.M6_fallback only trims f19 and f21 by 0.5 s each.
    - **suggested_fix**: Make the v6 fin check a hard gate before the final: one still per timecode on v6 (f04 v1.0, f06 v3.0, f08 v0.5, f09 v2.5, f12 v1.5, f19 v1.8, f21 v0.1, f26 v11.0), with the fin hue and saturation compared against the reference photos. If any fin is still white or pale, widen the fallback:
- drop f21 and extend f20 to 3.0 s;
- end f26 at v 10.5;
- re-aim f12 on the left engine and gear instead of the fin;
- open f04 on the registration and tilt up only when the fin reads blue.

Do not change the aircraft material here: report it to the Issues fin item (0bd3c21).
  - [3]
    - **id**: M2
    - **severity**: major
    - **title**: f02: crude catering-truck box sits dead centre over 'NI' of UNITED for the whole drone rise
    - **evidence**: Over 6.0-11.0 s, the white box on a scissor post sits in front of the logo, which reads 'U  TED':
- /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_6.05.jpg
- t_7.0.jpg
- t_8.2.jpg

It is still over the letters under the title at 11.0 s (crop_11_tail.jpg).

Decision (d) trimmed f01 precisely to keep this box out of frame. f02 then puts it at centre frame, about 60 m from the lens, right after the cut. The r2 claim that the title starts after UNITED reads whole is not met. The gate already logs a GSE sight-line warning on f02.
    - **suggested_fix**: Shift f02's start key about 20-25 m aft along the starboard side, so the truck projects onto the wing and engine rather than the title; or start the rise at about 15 m AGL so the truck sits low under the fuselage line. Add a framing.cjs check, 'GSE box outside the UNITED decal bbox for all frames', to the gate. Re-check at the first and last frames that both bridges still read as docked on the far side.
  - [4]
    - **id**: M3
    - **severity**: major
    - **title**: The film's first frame shows the belly-line zig-zag and a jagged wing-root fairing
    - **evidence**: f01, 0.0-6.0 s. In the upper-left quadrant of frame 1, the dark belly line steps about 15 px under the wing root, and the wing-to-fuselage underside edge is a saw-toothed polygon:
- /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_0.1.jpg
- crop_0_belly.jpg

The kink is still visible at 5.8 s (t_5.8.jpg). It is also in the 1440p f13 test frame (r2c/look/acc/f13_1.png, right of the main truck). The r2c report lists the kink only in f04, f07 and f22. The reference photos show one smooth line.
    - **suggested_fix**: Re-aim f01 about 3-4 m outboard and 0.5 m lower, so the left third of the frame is pylon, nacelle and ramp. Stop the pull-back at about 19-20 deg vfov rather than 21.6 deg, which still respects decision (d). Then run project.cjs with the kink's aircraft-local coordinates on every shot's logs, and add a framing rule: the kink stays outside the frame wherever the scale exceeds about 60 px/m at 1440p (f01, f04, f07, f13, f22). Report the root fairing to the aircraft workstream.
  - [5]
    - **id**: M4
    - **severity**: major
    - **title**: f22/f23/f24: large, crisp, static fan faces at take-off thrust
    - **evidence**: - f23, 104.5-109.0 s: both GE90 fans are about 120 px across at 720p (about 240 px at 1440p), every blade sharp, at 165 kt. /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_104.6.jpg, t_105.6.jpg
- f24 opening, 114.5-116.5 s: the right fan is about 100 px (t_116.2.jpg).
- f22: the fan is visible (t_102.8.jpg).

Fans are not animated (end card 3). The earlier design capped fan faces (f11: 'each fan face <= 47 px'; fan_face_px_max checks), but f22-f24 have no such check, and f23 opens at 2.1 deg vfov on 'nose_engines'.
    - **suggested_fix**: Open f23 on the nose gear and nose: aim local [-2, 1, 0] with a frame of about 12-14 m, so the nacelles sit cropped at the frame edges. Keep each fan face at or below 48 px at 1440p until the inlets are more than 60 deg off axis. Add fan_face_px_max <= 48 to the gate for every frame with gs above 30 kt. In f24, start the push-in about 1 s earlier so the engine face leaves the frame before the 1/4x section.
  - [6]
    - **id**: M5
    - **severity**: major
    - **title**: f22 'comes at the lens' and the f26 head: the frame-lens zoom-out cancels the approach
    - **evidence**: f22, 101.0-104.5 s. The per-frame projection from the r2c chunk logs (/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/proj.json) shows the distance falling from 484 to 258 m while the 777 shrinks from 0.77 to 0.53 of frame width. The lens is frame 44 -> 58 m, vfov 5.1 -> 12 deg. Compare t_101.1.jpg with t_104.4.jpg.

The 160-kt charge just before rotation reads as a receding, static aircraft.

The same frame-lens effect appears in f26 v 0-7.5: width stays 0.27-0.33 while the distance drops from 455 to 128 m.
    - **suggested_fix**: - f22: use a fixed vfov, e.g. hold 7.5 deg, so the 777 grows from about 50 % to about 95 % of frame width; or use a slow push-in (frame 44 -> 34 m).
- General rule: use fixed focal lengths for approach shots and keep frame lenses for pace and orbit shots.
- Re-check f23's opening, which has the same lens type, after the M4 re-aim.
  - [7]
    - **id**: M6
    - **severity**: major
    - **title**: f26 opens with about 8 s of dead air at 1/2x; the callout fires before the gear can be seen
    - **evidence**: 125.5-133.5 s. The 777 stays at 27-33 % of frame width, a constant size, while it climbs toward the camera (proj.json f26 v0-7.5; sheet /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/sheets/f26_gear.jpg). The belly-door event at T 1851.9-1853.5 happens when the trucks are about 45 px. The callout 'Gear retraction · simulated 7-s cycle' runs 126.3-130.3; the gear snap comes at 133.5.

Act IV is 47.5 s, 31.5 s of it slow motion: f23 10 s, f24 8.5 s, f26 13 s. After the climax the energy drops.
    - **suggested_fix**: - Start f26 at v 4.0 (T 1853.2), playing real time and ramping 1x -> 1/2x over v 4-6 into the snap; or cut its first 4 s.
- Move the callout to v 8.0-11.0, after the snap.
- Shift the music automation's 125.5 low-pass start with the cut.
- Spend the reclaimed 3-4 s on the end cards (M8) so the runtime stays 2:47.
  - [8]
    - **id**: M7
    - **severity**: major
    - **title**: Roll middle (74-93 s): four shots with the same composition, and the f15 'outrun' reads backwards
    - **evidence**: f14-f17 are four consecutive nose-left side or rear views, 19 s in total, all at 60-80 % of frame width (sheets f15_drone.jpg, f16_dolly.jpg, f17_heli.jpg). f15 -> f16 is a 2x punch-in on nearly the same axis, so it reads as a jump cut: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/f15_f16_f22.jpg.

In f15 the aim slides from local x -20 to -14 and the lens widens from 39 to 43 deg. The 777 therefore drifts back in frame (nose x 0.14 -> 0.27, proj.json) while it is supposed to be out-running the drone.

The livery-less CAL5346 also merges with the hero's silhouette at 79.0-80.5 s: a second white fin pokes up behind the wing (t_79.1.jpg).

Zoom grammar overall: 8 zoom-outs (f01, f02, f04, f13, f16, f22, f23, f28) against 3 zoom-ins, so the 'zoom in/out' asked for is one-directional.
    - **suggested_fix**: - f15: lock the aim to the drone's heading (or slide it to local x -40) and hold vfov, so the 777 visibly pulls left and leaves the frame by about v 5. Start at v 1.5 so CAL5346 is clear.
- f16: replace the side-on with a different angle, e.g. a low head-on quarter with edge lights streaking in the foreground, or a push-in follow; or cut it to 3 s.
- Re-time the boundaries to the music: f14/f15 at 79.5 (the roll accent at 79.35-80.5), f16/f17 at 88.0 (chord change), f22/f23 at 104.0. The T clock stays continuous; only the shot boundaries move.
  - [9]
    - **id**: M8
    - **severity**: major
    - **title**: End cards 1 and 3 run at about 10 words per second; the honesty card cannot be read
    - **evidence**: 152-167 s:
- Card 1, credits: about 39 words in 4 s. /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_153.5.jpg
- Card 3, 'What is simulated': about 51 words in 5 s (t_164.0.jpg).
- Card 2, overrides: 34 words in 6 s; acceptable.

On a phone (phone_sim.jpg) the body text is about 15 px in landscape at 844 px and 4-5 px in portrait at 390 px. Card 2 does state both overrides correctly: the light time (sun 16 -> 11 deg, recorded 34 -> 32 deg) and the clear sky (recorded few clouds at 800 ft, broken cirrus at 20,000 ft).
    - **suggested_fix**: - Card 3: cut it to the real disclosures, about 28 words, and give it at least 7 s. Drop 'Time-lapse ... marked · cameras are virtual' (the badges already disclose it) and shorten the timing line.
- Card 1: cut it to two lines in about 3 s, or move the credits into one footer line under card 2.
- Body text: at least 40 px at the 1080 reference.
- Pay for the time with the f26 head trim (M6).
  - [10]
    - **id**: m1
    - **severity**: minor
    - **title**: Exposure jumps between shots under the same sun in rapid cuts
    - **evidence**: EV pinned per shot (first line of each r2c chunk log, /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/r2c/anim/chunks/*/0-*.jsonl):
- f19 13.12 -> f20 13.40 -> f21 13.57: 0.45 stop across two 1.5-2 s cuts with the same white fuselage.
- f06 13.44 -> f07 13.91.
- f04 14.26 -> f05 13.85.
    - **suggested_fix**: Pin one EV per light pack or scene group: add a shot-list 'ev_group', and have film.mjs EV_PIN read the group's file. For pack 1540, use 13.57, which most roll shots already have. Exempt tower and aerial shots only after an A/B.
  - [11]
    - **id**: m2
    - **severity**: minor
    - **title**: f03: title carried over the white fuselage; the amber kicker is illegible
    - **evidence**: 12.5-14.5 s: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_12.6.jpg and t_14.0.jpg. The 'DEPARTURE · RECORDED ADS-B' amber small caps sit on a grey-white belly, and the gradient backing reads as a dirty smudge on the fuselage.
    - **suggested_fix**: End the title at the f02/f03 cut (show it 9.0-12.3 with a fade), or start it at 8.0. If it must carry over, raise the backing alpha behind the kicker to about 0.55, or set the kicker in white.
  - [12]
    - **id**: m3
    - **severity**: minor
    - **title**: Source lines and minimap labels too small for a phone; backings show hard rectangle edges
    - **evidence**: At 844x475 (/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/phone_sim.jpg):
- source lines are about 7 px;
- minimap 'G13' and '28R' are about 5 px, and 'G13' is half hidden by the aircraft marker (t_24.3.jpg).

In t_0.1.jpg the bottom-left backing ends in a visible vertical edge at x ≈ 750 and the top-left one at x ≈ 500. Labels, callouts and badges are legible.
    - **suggested_fix**: - Source lines: at least 30 px at 1080, or a short 'source: ACAP' token with the full citations in the end card or description.
- Minimap labels: 30 px, with the marker drawn beside the label rather than over it.
- Backings: feather the right and top edges over 120 px or more.
  - [13]
    - **id**: m4
    - **severity**: minor
    - **title**: f06: hero small and pale; an all-blue airliner crosses the foreground and steals the eye
    - **evidence**: 33.0-34.5 s: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_33.6.jpg. The hero is about 20 % of frame width at 1.1 km, with a whitish fin, while the foreground airliner is larger and more saturated. A staircase-aliased roof strip runs along the bottom edge at 31.2 s (crop_31_bottom.jpg).
    - **suggested_fix**: End f06 at v 2.5 (33.0 s), or pan so the crossing aircraft stays out. Tighten to about 4.5 deg vfov, and tilt up about 0.3 deg to drop the bottom-edge roof.
  - [14]
    - **id**: m5
    - **severity**: minor
    - **title**: f26 snap lands on the crudest detail: the gear bay as a white box with black lumps
    - **evidence**: 133.5-135.5 s: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_134.2.jpg. The open doors read as a white rectangle with blocky black wheels at frame centre. The r2 note had already called this 'a white box with blocky wheels'.
    - **suggested_fix**: Snap to a 34-40 m frame instead of 28 m, aimed at the wing root and engine, so the bay stays under about 15 % of the frame. Or hold the snap for 1 s and pull out.
  - [15]
    - **id**: m6
    - **severity**: minor
    - **title**: Low infield framings give 35-45 % of the frame to featureless tan ground, with white 'peaks' on the horizon
    - **evidence**: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/ t_61.8.jpg (f11), t_65.0.jpg (f12), t_97.8.jpg (f19), t_102.8.jpg (f22: pale snowy-looking peaks along the horizon) and t_70.95.jpg (f13). The ground and terrain belong to the parallel scene workflow (decision f). The framing that features them belongs to this one.
    - **suggested_fix**: Aim so the ground is at most about 30 % of the frame (horizon in the lower third) in f11, f12, f19, f21 and f22. Re-check on v6, with its real land cover and terrain, before locking the aims.
  - [16]
    - **id**: m7
    - **severity**: minor
    - **title**: Close-ups expose the GE90 core-nozzle sawtooth and the belly kink (f13, f24)
    - **evidence**: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/crop_119_nozzle.jpg (f24, 119.9 s): the core nozzle is drawn as blue and black saw teeth; the GE90-115B has a plain nozzle. The same nozzle and the belly kink appear at 1440p in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/r2c/look/acc/f13_1.png.
    - **suggested_fix**: - f24: aim about 2 m aft so the nozzle leaves the frame by v 4.0.
- f13: centre the truck and cut the nacelle at the left edge.
- Report the nozzle geometry to the aircraft workstream.
  - [17]
    - **id**: m8
    - **severity**: minor
    - **title**: f27: tracking through near-zenith spins the aircraft about 180 deg on screen under the callout
    - **evidence**: 141.0-143.5 s (sheet /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/sheets/f27_overflight.jpg). The pan/tilt flip is physically consistent, but it reads as an unmotivated barrel roll, and 'Climbing out · 200 kt' appears during it. v5 cirrus speckle is visible in the same frames (fixed in v6).
    - **suggested_fix**: Cut to f28 at about 141.5 s, before the flip; or move the tripod a further 100-150 m off the extended centreline so the peak elevation stays under about 60 deg and the pan rate stays moderate. Move the callout to the flip-free part.
  - [18]
    - **id**: m9
    - **severity**: minor
    - **title**: Music is a 32-s loop; cuts ignore phrase changes
    - **evidence**: Onset analysis of the animatic audio: the strongest accents repeat every 32 s at 15.5, 47.5, 79.5, 111.5 and 143.5 s, and chords change every 8 s (film 0, 8, ... 152). Only the 24.0 and 152.0 cuts fall on a phrase change. The roll accent (79.35-80.5) lands 0.4 s after the f14/f15 cut. Source: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/animatic.mp4 with the shot list's audio block.
    - **suggested_fix**: Apply the boundary moves in M7 (79.5 or 80.0, 88.0, 104.0). Consider the shot list's own M2 option, a self-made percussion/riser layer from 70.78 to 120, so the roll has a musical build rather than gain automation alone.
  - [19]
    - **id**: n1
    - **severity**: nit
    - **title**: Foreground signs slide through the badge corner at the f23/f24 openings
    - **evidence**: - f23, 104.5-105.4 s: the 'E | 10L-28R' sign races out of the bottom right (/tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/strip_f23_sign.jpg).
- f24, 114.5-116.5 s: the 'T | 10L-28R' sign butts against the SLOW MOTION badge (t_116.2.jpg).
- f10, 56.5-58.5 s: a sign is half cut at the frame edge.
    - **suggested_fix**: Aim about 0.3 deg higher in the f23 and f24 openings, or start them 0.5 s later.
  - [20]
    - **id**: n2
    - **severity**: nit
    - **title**: f08 opens on 'TED' (logo cropped) for about 2 s; f26 label 'Gear up' shows while the gear is still down
    - **evidence**: 43.0-45.0 s: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_43.6.jpg. In f26 the label reads 'Gear up' from v 0 while the drawn gear value is still 1.0.
    - **suggested_fix**: - f08: start the pan about 6 m further aft so UNITED reads whole at v 0, or open on the nose alone.
- f26: label it 'Gear retracting'.
  - [21]
    - **id**: n3
    - **severity**: nit
    - **title**: Livery-less CAL5346 is still visible in f13 (wide) and f18
    - **evidence**: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/t_70.95.jpg: the plain white 777 is under the hero's wing. At the start of f18 (93.0 s) it shares the tower view with the small hero, which makes it ambiguous which aircraft is UAL857. r2b framed it out of f16 and f22 for this reason.
    - **suggested_fix**: Nudge the end aim of f13 and the start of f18 so CAL5346 stays outside the frame or behind the hero.
- **checked**: Material reviewed:
- The animatic /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/animatic.mp4 (2:47, 1280x720, 6-fps renders held to 24 fps), decoded at 6 fps into rev2_look/f6/.
- Per-shot contact sheets: /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/sheets/<shot>.jpg, 0.5-s tiles with film timecode.
- About 55 full-size frames and crops in /tmp/claude-0/-home-user-Calc/3fd08d73-28ea-592f-8f33-69ede4de867b/scratchpad/wf/film/rev2_look/full/.
- The r2c contact sheets, FIX_REPORT_r2.md, the README and the shotlist.json of wf/takeoff-r2c (03deb56, checked out detached in my worktree; no edits).

Measurements:
- Projected the drawn 777 into every logged animatic frame (r2c chunk jsonl: camera P/A/vfov plus drawn pose; rev2_look/tools/proj.py -> rev2_look/proj.json). This gave screen direction, aircraft size and drift per frame.
- Scanned frame-to-frame change inside shots for pops and flicker (tools/diffscan.py). Spikes appear only at the title fades, the f13/f18 crash zooms, the f26 snap and the final fade, so no building pop-in shows within a shot.
- Read the pinned EV per shot.
- Ran an onset and loudness analysis of the music.
- Simulated phone sizes (844x475 landscape, 390x219 portrait).
- Compared the aircraft with the three United 777-300ER Blue Evolution reference photos in rev1_look/ref_dl/ (reference only). They show a solid deep-blue fin, solid blue titles and one smooth belly line, so the white/lavender fin and the belly zig-zag in the model are confirmed as defects.

Verified OK:
- Honesty labels on every shot: REAL TIME, TIME-LAPSE 9x/16x/4.5x, SLOW MOTION 1/2x and 1/4x, and SPEED RAMP with the live speed.
- End card 2 states the lighting override (sun 16->11 deg vs recorded 34->32 deg) and the clear-sky override (recorded FEW008, BKN200).
- Screen direction: nose right f01-f10, nose left f11-f28, with the flip bridged by the head-on f11 and the tail-on f12.
- Gear state across f24-f28 is continuous (down, retracting, up).
- Replay time is continuous from f13 to f27.
- The push-back tug sits under the nose through all of f05 (rev2_look/full/tug_strip.jpg).
- Light time per pack advances roughly with the replay time.
- I saw no camera inside ground, buildings or aircraft, no clipping and no floating aircraft. Runway 28R is the one shown throughout.

Not judged:
- Motion-blur ghosts (decision c): the animatic is ACC=0 at 640x360.

No extra stills rendered:
- Free disk was 2.4-2.5 GB against the 2 GB floor, and the render lock is contended.
- None was needed: every finding is evidenced by animatic frames, the per-frame render logs, or the r2c 1440p test frames.

Out of scope, noted only (decision f):
- white hangar boxes (f06, f12, f19, f21, f26);
- terrain smear and dune-like hills (f06, f08, f12, f28);
- crude terminal massing (f02, f05);
- v5 cirrus speckle (f19, f26, f27).

Scratch output is 27 MB, kept for the cited frame paths.
