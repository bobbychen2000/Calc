# Lane: env (worktree /home/user/wt/env, branch wf/env-v2)

Owns: `js/three/sky.js`, `js/env/**`, tone mapping / post, image-based lighting (IBL), aircraft-paint reflection settings in
`js/three/aircraft.js`, moon, clouds / cirrus. Specification: `../recovered/issues_01..05` (sky, white balance, fin, moon items).

1. 777 fin seen from behind (chase camera 2-6 deg off the tail axis, slightly above): it must read dark blue on both faces
   (hue 205-230, saturation > 0.3 in the fin's pixels, measured on frames rendered with the film's settings), without making all paint matt.
   The environment probe has to see dark ground and terrain below the horizon, not bright sand; and paint must not turn into a mirror at grazing angles.
   Apply the same to every airliner livery. Cross-check two other liveries (dark and white).
2. Sky: blue aloft paling to whitish blue-grey at the horizon; warm only near the sun's azimuth (about 30-40 deg); no olive or khaki band.
   Gate: sky pixels above the horizon more than 40 deg from the sun keep hue 190-230.
3. White balance: a camera-like partial adaptation to the sun colour (decide the degree, document it, keep noon neutral and sunset warm).
   IBL ground albedo about 0.30 was too warm: correct it. The final video step must not use `eq=saturation` (it caused a green cast).
4. Visibility: METAR "10SM" is a lower bound (10 statute miles or more). On a clear day use a clear-day visual range for the haze, marked as inferred;
   lower METAR values stay as reported. Look at 5 km, 20 km and 50 km targets.
5. Sun-glare plume in downward-looking views: remove. Moon: phase-correct and invisible near new moon in daylight, no dark ring. Cirrus speckle: gone.
6. Restore the third-party licence texts the review asked for (BSD-3 text of the atmosphere code).
7. Re-check dawn, noon, dusk, night, fog and overcast presets: no regression. Contact sheet before / after with the same cameras.
8. (added 21 Dec 2026, seen in the terrain lane's first renders) Clouds at the FEW / BKN presets read as flat, hard-edged paper shapes, and low clouds seen from above as white blobs.
   Soften edges, give them volume shading, and keep them out of the way of low-altitude cameras. The films use a clear sky, so do this last.
9. (main session, from a3/finsun_777) Looking toward the sun, the whole 777 fin still blows out to pure white. A real satin-painted fin shows a glint, not a fully white face: check the
   specular / clear-coat energy at grazing incidence and the exposure for that view. Also check that shaded whites do not turn too blue (after/plume_mid leans cool).
