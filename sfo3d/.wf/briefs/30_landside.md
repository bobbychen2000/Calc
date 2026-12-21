# Lane: landside (worktree /home/user/wt/landside, branch wf/landside-v2)

Owns: `tools/blender/*landside*`, `tools/blender/verify_landside.py`, `data/buildings3d/**` for landside and hangar assets, `data/sfo_landside.*`,
building material settings used by them. Specification: `../recovered/issues_01..05` (AirTrain, hangar and United-base items).

1. AirTrain: the guideway must not end in mid-air. Long-Term Parking terminus with station, platforms, pads, columns down to the ground, end of track;
   the yard spur continues to the OSM track ends and the maintenance facility (OSM way 155878480) gets massing at the spur's end. Decks closed at both ends and underneath.
   Columns of the LTP branch stand on the ground (terrain lane keeps this area flat; until merged use the current ground).
2. LTP garages visible, correct height, with their PV roof as seen in NAIP (measured, not used as texture).
3. United maintenance base and north field: Superbay, MOC, barrel-vault hangars and support buildings from OSM footprints split along roof sections seen in
   NAIP; heights from FAA DOF or lidar where available (`src: obs`), else inferred and tagged. Hangar doors: multi-leaf doors with header / track band on the
   apron faces only; roof ribs / skylight bands; roof plant; wall albedo about 0.6-0.7, not primer white. Vault gables triangulated as strips or flat-shaded (no fan artefact).
   LOD0-LOD2 all show the doors and roof tone at film distance (300-1500 m).
4. `verify_landside.py`: create its output directory (makedirs), and extend it to the new buildings (footprint, height, no floating parts, closed meshes).
5. Report triangle counts and render cost before / after for the full tier only.
