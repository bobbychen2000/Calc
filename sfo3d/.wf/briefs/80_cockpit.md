# Cockpit seen from outside: 777-300ER and 787-9 (owner, 22 Dec 2026)

The owner: "Cockpit external view is also important. Just look at the before vs after for pc12 in Hayward. What a change". Goal: the nose and flight-deck windows of our two film aircraft at the level of Hayward's newest PC-12, seen from every film camera and from 3 m away.
Read `00_rules.md` and `60_aircraft.md` first; `docs/shared_parts/README.md` for the shared-parts vote (this becomes a candidate for question 6 A, so it must be a module others can copy).

**Level to reach.** `git show origin/claude/hwd-live-3d:hwd3d/docs/phase3/pc12_cockpit.jpg` (now) and the same path at `bd22c605` (before): real openings, one clean dark surround, thin frames, clear glass with sky reflection, seats, panel, overhead and sun visors visible behind it.
How it is drawn: `hwd3d/js/aircraft/detailed.js` (`acglass`: two passes, far faces first, Fresnel reflection + sun glint over tinted absorption), `hwd3d/tools/models/fleet/lib/{glazing,interior}.py`, `pc12/model/{cockpit_glazing,interior}.py`.

**State today** (`/tmp/claude-0/s/335132543821/scratchpad/wf/cockpit/before/`):
- 787 (`b788.sfom`): the windshield is an OPEN HOLE. One sees the inside of the far wall with the letters UNITED mirrored on it (`wf/aircraft/787/shots/after_front.png` in the scratchpad). Ragged window edges. No glass, no frame, no cockpit. Must not appear in the arrival film.
- 777 (`b77w.sfom`): flat opaque blue-grey shapes flush with the skin: no seal, no frame, no depth, nothing behind; the nose above the windshield is visibly angular in outline and shading (a kink at the top of the windshield); the air-data probes wear the livery colour.
- Two older ways of drawing flight-deck windows live beside each other: glass faces in the `.sfom` (KIND.glass) and the painted panes of `js/aircraft/cockpit.js` for the procedural aircraft.

**Wanted**
1. Openings with a reveal (skin thickness), rounded corners as on the aircraft, dark seal line and the thin frame / posts in their real width and colour; number and outline of panes from evidence (777: three a side; 787: two a side, four in all).
2. Glass as its own pieces: slightly tinted, clean sky reflection and sun glint, transparent enough to see the cockpit from close by in daylight, dark from far away as in photographs. Right with the film's exposure copies, depth pass, shadows, clouds behind, and at night (dim cockpit light, displays).
3. Behind it: glareshield, main panel with displays, centre pedestal, overhead panel, two pilot seats with headrests, sun visors, side walls, floor, closed rear wall (nothing of the cabin or the far fuselage wall is ever visible), and two pilots as simple figures (white shirt, headset; no likeness of anybody) [inf]. At most 15,000 triangles together, drawn only when the aircraft is near (say so in the code).
4. The nose skin round the windows: smooth outline and shading, no kink, no ragged edge; the livery stays where it is; eyebrow windows none. Wipers in their parked position. Probes and vanes bare metal.
5. As a module: `js/aircraft/flightdeck.js` (openings, frames, glass) and `js/aircraft/flightdeck_inside.js` (what is behind), pure arithmetic, no WebGL, no page, applied when the model is loaded like `js/aircraft/highlift.js` (no change to the .sfom files, so Hongqiao can use it on the same files); axes x forward, y up, z starboard, metres.
   If the other airliner models have glass faces that work with the same code, give them frame, glass and a plain dark inside too; not at the cost of the two film aircraft.
6. Test `tools/models/test_flightdeck.mjs`: no opening through which the far wall, the cabin or the sky can be seen from 200 directions; no crack between frame, glass and skin; nothing sticks out of the nose; triangle count; the stretched variants too.
7. The old WebGL renderer may keep the old look but must not show an open hole either: opaque dark glass there.

**Evidence.** Photographs with source and date (Wikimedia Commons pages; image downloads at most one try per 75 s; keep them in the scratchpad, never commit, never trace, never use as a texture), Boeing ACAP D6-58329-2 and D6-58333 (nose outline, window line). In hand: `prog/tips/n2639u.jpg`, `n22995.jpg`, `pae777.jpg` in the scratchpad. Every number `obs` with its source or `inf`.
**Hongqiao is said to be working on new cockpit glass for the same models** (`sha3d/docs/shared_parts/VOTES.md`, 20:19Z). Before you settle on the glass, look at `git fetch origin claude/sha-live-3d` for `sha3d/js/aircraft/*glass*`, `cockpit.js`, `detail_*`: if theirs is pushed and better, take it (credit the commit).

**Where.** Work tree `/home/user/wt/cockpit`, branch `wf/cockpit` (flaps, 777, 787, scene effects already merged in). Pictures: `js/three/dev/hltest.html` + `tools/models/shot_flaps.mjs` (one aircraft, 10 s a picture; the 787-9 is type `b789` on model `b788`: a patched page is `wf/cockpit/nosetest.html` in the scratchpad), under `light.lock`.
Do not touch: `js/aircraft/highlift*.js`, `fit.js`, `stretch.js`, the liveries, `tools/liveries/**` (other agents), engines, gear.

**Update 20:37Z: Hongqiao builds the same thing** (its VOTES.md, 20:31Z): modules `js/aircraft/flightdeck*.js`, one table of pane outlines per type measured on photographs with the error in centimetres, first the 777, then A320 family, 737, A330, A350, last the 787. SFO has proposed this split (docs/shared_parts/VOTES.md): **SFO finishes the 787 family first**
and builds the inside for both wide-bodies; Hongqiao measures and builds the 777's openings and the narrow-bodies. So: do the 787 before the 777, look at `git fetch origin claude/sha-live-3d; git ls-tree -r --name-only origin/claude/sha-live-3d sha3d/js/aircraft` when you start and before every larger step, take their 777 outline table if it is there and
fits better than ours (credit the commit), and keep our interface (design.md) so that a table of theirs fits in. Do not wait for them: the film needs both types from us if theirs is not there.

**Update 21:10Z: Hongqiao accepts the split** (its VOTES.md at 3915dd74): it builds outline, openings, frames and glass of the 777 (then A320 family, 737, A330, A350), file `sha3d/data/flightdeck_panes.json` in the format of design.md / SFO's reply; SFO builds the 787 family. Both build an inside for the 777, the better one stays.
Its measurement on photographs, use it as the check for both types: **a pane is 0.08 to 0.62 as bright as the paint beside it, and the contrast inside one pane is 2 to 45**. Panes that are evenly dark (0.03 to 0.05, contrast 1.7 to 2.6) look wrong.

**Update 21:50Z: Hayward looked at 4af4c78c as a third party** (`git show origin/claude/hwd-live-3d:hwd3d/docs/shared_parts/VOTES.md`, 21:44Z): the best airliner cockpit of the three projects, outlines right, test 31 of 31. Not judged yet: glass and light in the running page. Its check list for the glass, from what cost it time; go through it before the final pictures:
1. Panes in two passes, back faces first; one pass gives a dotted hatch where one looks through two panes.
2. The pane's own diffuse return decides the look: none = black holes, the full sun in it = milky beige. Hayward ended at 0 for cabin windows, 0.9 for the windshield, 0.45 for the side windows, by eye.
3. Half of the milkiness was the bloom (six levels at 1.2 % each over a dark pane); see `BLOOM_KNEE` in `hwd3d/js/renderer.js`. Check whether our three.js film renderer has the same effect.
4. Count the pane once: on the way to the eye, not on the light's way in as well. Panes cast no shadow, so the shadow mesh needs real holes, or no sun reaches the deck.
5. The deck needs its own share of the light, wider than the closed cabin's; otherwise the windshield is a black visor.
6. The inside of a painted skin is lining, not paint (that cures mirrored letters).
7. Walls, seats and displays seen edge-on come out as ticks on the nose for single frames, visible only in motion: look at a short run of consecutive film frames, not only at stills.
8. The dark surround needs one glossy lobe, not two. Displays weak by day. No hollow over 0.5 mm in the windshield, or the sun's highlight breaks in two.
9. Tests: rays from all round may meet a back face only through a listed opening; a ray through a cockpit pane ends on the deck, the bulkhead or another pane, never on painted skin or in the passenger cabin.
**Also:** the 737-800 (and every type that uses its model) still has open windows with the far wall behind them. It stands in the background of both films: give it at least the dark repair, better a simple nose of its own with `flightdeck.js`.
10. (main session, seen on `A/out3/b77w_34s.png`) The 777's silhouette has a dent and then a bulge between the foot of the windshield and the radome (about x 1290, y 690 of 1920 x 1080). It was in the old mesh too. Compare with a side photograph of a 777: if the real one runs on smoothly, smooth it. The 787's front view (`B/eng/789_front2.png`) is very good.
