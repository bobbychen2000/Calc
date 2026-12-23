# Open points for the director (from the judge of the shot list and the lead, 2026-12-22)

Check each of these on the new code. What a realism package has not repaired is yours to repair (you may edit any file of the checkout), or to avoid by framing.

Aircraft
1. b06_engine, c03_fan: engine lip and cowl show flat facets in close-up; the lip fills the frame, it must be round and smooth.
2. a01_lights, 0.5 to 1.5 s: the nose wheels come straight through the closed belly as two dark squares: no nose gear doors, no bay.
3. a06_touch, c13_liftoff: thin ladder parts and hoses at the main legs end in the air (left leg); tyres slightly many-sided at full size.
4. b07_sunwheels, c06_edge: a comb of small bright dashes along the seam of the engine cowl.
5. d02_gear, gear half way up: light patches on the belly between the bays look like blank plates.

Light and motion blur
6. Fast shots fall apart into four separate edges with 4 sub-frames (c06_edge at 1920x1080, wing root and engine). Best: the blur of one sub-frame reaches exactly to the next. The list asks for 8 sub-frames in a09, c06, c08, c09, d04 and 6 in a04, b01 as a fallback; look at c06 at full size.
7. c07_tower: the 777 is pale and only 43 % of the width at the end; the glow over the whole field lowers the contrast. Keep the glow, keep the black.
8. Brightness steps of about 2 stops at the cuts at 42.5 s, 61.25 s and 73.75 s.
9. d05_sun ends with the sky going dark and the sun as an ember behind the end card (per-key "ev"): must still work with the new sky.

Land and buildings
10. a02_airport: the weakest picture. Blur outside the fence, plain boxes, large swirls in the airfield grass besides the regular mowing stripes. If it stays weak, shorten or replace it, but keep the touchdown at 17.5 s of the film.
11. c02_brakes: a wide slab of housing blocks right behind the aircraft with a printed grid of windows. Better facades, or another place for the camera.
12. b05_push: the tractor in front of the best livery view.

Not seen by anyone yet: motion at 24 frames a second (shake, ramps, whip pans).
The generator gen.mjs recomputes the sun lines of b07, d04, d05 and the clock joint before lift-off; b07's moment and c13's sideways camera place are fixed numbers and must be found again by hand.

End card
13. The credit line must also name the other data the picture uses, as data/SOURCES_*.json ask for: ESA WorldCover (CC BY 4.0) and modified Copernicus Sentinel data, and what the surroundings package added. Three short lines are fine; give the card 6 to 7 s if they need it (texts.end.for). Keep the total length a whole number of bars.

Engine fan (wish of the owner, must be in the film)
14. The owner said: "I feel like the engine blade is not the perfect ... worth fixing the blade". A separate team is rebuilding the fan of the 777 in the checkout /home/user/calc-fan (new file js/aircraft/fan_ge90.js plus a few small edits; the lead carries it over). Do not rework the blades yourself. If js/aircraft/fan_ge90.js is not in your checkout when you draw the stills, judge b06_engine, c03_fan, b05_push and c06_edge without the blades and note it.

Cockpit windows (wish of the owner)
15. The owner wants the cockpit to look right from outside. A separate team is building the windows, frames, glass and flight deck of the 777 in the checkout /home/user/calc-ck (new files js/aircraft/flightdeck*.js); the lead carries it over. Do not rework the panes yourself. In your stills judge b03_bridge, b05_push, c11_face, a08_brakes and c08_under without the windows and note it.
