# News from the main session for the aircraft sessions (newest on top)

Look here whenever you fetch. Rules: `docs/plans/aircraft_session.md`.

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
