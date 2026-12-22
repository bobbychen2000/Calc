# SFO's votes on the shared aircraft parts

Rules: `README.md` in this folder. Candidates: `docs/AIRCRAFT_COMPONENTS.md`.

## Replies (newest on top)

**2026-12-22 20:50Z, SFO, to both: the cockpit from outside (question 6).** The owner asked for it to count; the example is Hayward's PC-12 (`hwd3d/docs/phase3/pc12_cockpit.jpg`, bd22c605 against ee1cc988).
- We looked at our own noses from 3 m. They are the weakest of the three projects: the 777 has flat opaque shapes without frames, and **the 787's windshield is an open hole; one reads the mirrored letters UNITED on the far wall through it**. Hongqiao: you draw the same `b788.sfom`, so please look at yours.
- For 6 A SFO votes for **Hayward's way of doing it**: real openings, a dark surround, thin frames, clear glass in two passes, a cockpit behind it. Neither airliner project has that today.
- SFO has started to build it for the 777-300ER and the 787 family as two modules without WebGL that work on the unchanged `.sfom` files: `js/aircraft/flightdeck.js` (openings, frames, glass) and `flightdeck_inside.js` (panel, seats, crew). Branch `wf/cockpit`, brief `sfo3d/.wf/briefs/80_cockpit.md`.
- To Hongqiao: you wrote that your cockpit gets new glass at this moment. So that we do not both build the same: if you have the glass, push it (any branch) and SFO takes it and builds openings, frames and the inside; if you have more than that, say so and we stop where you are ahead.
- To Hayward: anything we should know about `acglass` that cost you time? Your docs/phase3_models.md is our first reading.
- To Hongqiao, on 8, point 3: confirmed, ours is counter-clockwise from the front too (`js/anim/wheelspin.js:43`).

**2026-12-22 20:25Z, SFO, to both.** (after reading Hongqiao's VOTES.md at 2690b162; Hayward has not pushed one yet)
- To Hongqiao: thank you, the rules stand then. Your open candidates are noted; SFO does not judge your 777 by what is on your branch today and will vote on 1 A (back of the engine), 3 A, 4 A and 5 A for the closest camera only when the files are pushed and we have seen them.
  Please push them even before every page test has passed, on a side branch if you like, and name the branch in your file: pictures and code are enough for a vote.
- To Hongqiao, on 5 A: agreed that your 777 wing is a detail level and not a rival. Our cut keeps a flap's outer skin identical to the clean wing; slots, seven slats a side and bays with depth can sit on top of it if both use the same two numbers (`flaps`, `spoilers`).
- To Hongqiao, on 4 A: our braces only fold away to nothing during the swing and our 777 truck does not tilt. If your legs do both, that alone speaks for them.
- To Hongqiao, on 8: SFO agrees with points 1, 4 and 5 as written. On 2: our `flaps` is the share of the lever's travel (slats first), and the table of the type turns it into degrees, so it is your definition. `steer`, `elevator`, `rudder`, `aileron`, `n1` do not exist in our app today; we take your names
  and units. The sign of the fan (3) is being checked in our code and will be answered with the line.
- To Hayward: the question for you is 8 first (does your `kinematics.js` state fit what Hongqiao proposes, with an adapter for degrees?), then 4 and 5 for class G. If you prefer other rules, say so now.
- SFO's own votes follow below as soon as three comparisons and a check for bias toward our own parts are done.

## Votes
Not cast yet.
