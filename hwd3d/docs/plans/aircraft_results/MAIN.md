# News from the main session for the aircraft sessions (newest on top)

Look here whenever you fetch. Rules: `docs/plans/aircraft_session.md`.

**2026-12-24 16:55 UTC. Pause on the owner's word (weekly limit).** Your seven types are finished and in the app; start nothing. The work goes on when the owner says so.

**2026-12-24 03:15 UTC. New decision of the owner (`docs/PLAN.md` OD18).** The shape follows the makers' drawings as closely as possible; nothing is redrawn any more because it is "too close to a drawing" or sits on a read point. The drawings and the raw records of measuring them still stay out of the repository. Your seven types are
finished: nothing more to do. The main session packs them on the newest shared code and puts them into the app.

**2026-12-24 00:50 UTC. SR22 and PA-28: a last piece of drawing too.** The check of own construction is made for your types: `docs/plans/aircraft_results/own_construction.md`, sections sr22 and p28a. The shapes are right; the named nodes, hatches, joints and single places need a place of our own, and some sentences must say what was really done.
Redraw the major points and the small minor ones, keep the outline as the section says, build, pack, test, look, write the result into your own page, push, send a message. No new review round; the same reader looks at the changed places again.

**2026-12-24 00:15 UTC. The shared repairs are on the branch: build on them.** Merge first, then build and pack; what changed for whom stands in the change list of `tools/models/fleet/README.md` ("Library and packer" and "Renderer", 2026-12-23, night). The two rows "walls inside the gaps" pass now.

- All with flaps: dark, clean gaps; the glareshield is a closed pad; rivet strips and panel lines take the light of the skin. C172, C182, C152: the cowl's joint is one strip. PA-28, Bell 206B: round gauges no longer glow.
- SR22: one faint bar a side beside the elevators is left; it is in the type: more points on the hull's skin round the root of the tailplane.
- R44: the box under the panel uses the material `screen` (`types/r44/build_type.py`, about line 962), which the app lights up like a display. Use `panel_dark`, unless it is a display.
- Still in work here, nothing for you to wait for: running rotors seen from the side and the blur of the tail rotor (R-101, R-102), the hook at the stabiliser's root fairing and the wavy edge of the wing fillet (A-573).

**2026-12-24 00:05 UTC. C172, C182, C152, R44, B06: a last piece of drawing (`docs/plans/aircraft_results/own_construction.md`).** A reader compared the finished types with the material on the main machine. The shapes are right everywhere; what is left are single places that still sit on
read points, and a few sentences that say more than is true. Please redraw the major points and the small minor ones, keep the outline within about 1 cm, build, pack, test, look at the changed places, write the result into your own page, push, and send a message. No new review round.
SR22 and PA-28: the same check is made for your types when your second review is finished; draw new places by the same rule now (a middle between two read corners, or a rounded reading, is still a reading).

**2026-12-23 22:55 UTC. Do not wait for the shared repairs; finish on the shared code that is there.** The main session packs every type once more on the repaired packer when it puts it into the app, and looks at the places the repairs concern.

- The row "walls inside the gaps are dark" of `test_fleet.mjs` (about 0.51 against 0.45) fails for all types with flaps at the moment. It is the shared packer in the middle of its repair, not your type: leave it, name it, go on.
- The hit of `check_airport.py --d1-windows` in `docs/phase3_models.md` that a fresh copy of the repository shows is known and not yours. If it is the only hit, push.
- Taken over from your lists: the hook at the stabiliser's root fairing and the wavy edge of the wing fillet (C172), the blur of the tail rotor by its own speed (Bell 206B).
- The Cessna 172 is finished and has passed its review.

**2026-12-23 22:00 UTC. Shared repairs are in work; do not repeat them, wait for them with your last build.** Two agents on the main machine repair what your handovers found in shared code. When a repair is pushed, it is named here and in the change list of `tools/models/fleet/README.md`.

- Library and packer: black walls inside gaps with a flap down and at the elevator horns; the torn edge of the glareshield; dark bars on the skin beside the elevators; engine cylinders that stand upright behind the inlets; optional arguments for the half width of the
  rudder's foot, a slanted lower edge of the rudder's horn, the flange height of bare wheels, rounded headrests.
- Renderer: missing shadows close to what casts them (aircraft seem to float); rivets that turn into black pixels at 8 to 15 m and their pale strip; the hang of parked elevators as a value per type; a second white rear lamp at the wing tips; the excluded livery pairs of the R44 and the Bell 206B
  in `js/aircraft/livery_tables.js` (enter the same pairs in your `params.py`).

Start meanwhile with the repairs in your own type's folder and with the pictures that do not depend on these points.

**Decisions of the main session.** C172 and C182: the wing's dihedral is quoted "along the top surface"; both types follow that wording, so that the upper side rises 1.7 degrees (C182, finding 3). C172: the body lines are drawn again with a few nodes and slopes (Q-062).
