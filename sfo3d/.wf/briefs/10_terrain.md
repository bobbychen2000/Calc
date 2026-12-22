# Lane: terrain (worktree /home/user/wt/terrain, branch wf/terrain-v2)

Owns: `js/world/terrain*.js`, new terrain / land-cover / deck modules, the ground and terrain parts of `js/three/ground.js` and
`js/shaders/ground.js`, `data/terrain/**`, `tools/terrain/**`. Shared files (`renderer3.js`, `world.js`, `traffic.js`): smallest
possible, clearly separated edits; list each of them in your result.
Specification: `../recovered/terrain_01..10`. 02+05+08 describe the design that worked; 09 and 10 are the open defects.

Two agents work here one after the other: T1 (data and runtime), then T2 (look).

## T1: real terrain data and runtime
1. Fetch and build (scripts in `tools/terrain/`, resumable): USGS 3DEP rings around SFO as in report 02/08 (fine near the field and
   along the 28R climb corridor, coarser to the horizon), NLCD land cover, OSM water / motorways / bridges, NAIP where used.
2. Lakes and reservoirs at measured levels; dams from 1 m data with a bounded lift, and shore edges that close against the dam.
3. The airfield keeps the existing surveyed ground; blend without a step. No airport parking structure or building may be buried
   (the LTP garages were about 30 m under terrain in the old scene).
4. Motorways (US-101, I-380, I-280) as ribbons that follow the ground; bridges as decks with their real clearance: lidar where
   available. Correct the 1.6 m WGS84 / NAD83 datum shift of the lidar boxes; extend the lidar boxes to the 41 bridges that were left as
   undecked pits; merge overlapping decks (no barrier through a carriageway). San Mateo-Hayward bridge: published clearances only,
   anything else tagged `inf`.
5. Aircraft and vehicles never go below terrain or decks (traffic floors); legacy `live.html` keeps working.
6. Phone / low tiers: only a simple fallback that loads without errors (owner: no work on the light version). Put the effort into the full tier; its data may be larger (up to about 60 MB in total).
7. A verification script `tools/terrain/verify_terrain.py` with pass/fail numbers (height error against 3DEP samples, step at the field
   edge, buried buildings, deck clearances, lake levels).

## T2: look of the land
Judge from the film's own viewpoints (low infield, tower, chase during climb-out over San Bruno / the Bay, high aerials).
1. Palette for early November, late-afternoon sun: golden-brown grassland hills with dark oak / chaparral / eucalyptus, never white or
   snow-like; mid-tone tan, darker than the haze. Grass / shrub / barren albedo about 0.15-0.20. Variation (LC_VAR) only on classes that were measured.
2. City: housing and commercial blocks with varied street orientation from OSM, no visible tiling, no zebra pattern; roofs and trees read
   as such from 300-1500 m. Forest canopy and turf with texture at several scales. Cemeteries as green fields (fix the area formula).
3. Hill relief: gully normals and a finer mesh toward the climb corridor, so San Bruno Mountain and the coastal range do not look like dunes.
4. Airfield infields: grass / soil with variation, not uniform sand. West Field and other land inside the airport without a class gets a
   developed / pavement fallback instead of tan; paved ground under existing road and parking markings (OSM highway / parking polygons).
5. Check the frame cost of the full tier at 1440p (seconds per frame and memory in the software renderer): quality first, but the film has about 4000 frames, so report the cost of each expensive feature.
6. Seen by the main session in T1's renders (21 Dec, climb500 and climb1500 cameras): commercial blocks are blank grey slabs on a perfect grid; houses repeat in
   regular rows; freeway ramps blend into one surface where they merge (no gore areas, barriers or lane edges, one smooth grey). Fix all three: roof detail and varied footprints
   for commercial blocks, broken-up house rows following the OSM streets, and readable merges / diverges with edge lines and gores.
7. (main session, from r2/a1_*) Big improvement. Left to check: I-380 in climb500 still reads as one wide pale slab where carriageways merge (barriers, lane edges, asphalt/concrete joints);
   trees are plain ellipsoids up close; warehouse walls blank (dock doors, parapet shade are enough); the overall palette leans grey, compare vegetation and roof saturation with NAIP;
   the infield near 28L/28R looks blotchy from the bay view.
