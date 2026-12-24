// Paint tables of the fleet models (package L; docs/phase3_fleet_design.md 3.3 and 3.5): pure data, read by liveries.js.  Everything here is a design of this project [inf: own design values];
// names, colours and combinations stand for nothing outside it.  No factory scheme, operator livery, lettering, number or registration: which paint an aircraft wears is drawn at random per
// browser and says nothing about the real one (D1).  tools/models/fleet/lib/livery.py holds the same numbers for the check pictures; change both together.

/** Paint slots of a palette.  upper: body above the line, wings, tailplane; lower: body below it; ribbon: the broad accent on the line; pin: fine lines, always on the LOWER side of the
 *  line, so it has to stand out against `lower`; tip: fin, wing-tip and tailplane caps, the broad stripe of 'cheatline'; accent: spinner and other whole pieces. */
export const SLOTS = ['upper', 'lower', 'ribbon', 'pin', 'tip', 'accent'];

/** The three layouts of each livery class (the curves are in the type's own data; every layout has the same share). */
export const LAYOUT_NAMES = {
  single: ['cheatline', 'sweep', 'split'],
  jet:    ['waterline', 'crest', 'arc'],
  heli:   ['wave', 'split', 'band'],
};

/** Clear coat over every paint: factor, roughness. */
export const CLEAR_COAT = [1.0, 0.03];

/** paint -> linear base colour, metallic, roughness under the clear coat. */
export const PAINTS = {
  pearl_white: { base: [0.9, 0.905, 0.91], metal: 0, rough: 0.3 },
  midnight:    { base: [0.0065, 0.015, 0.052], metal: 0.35, rough: 0.44 },
  sky_metal:   { base: [0.055, 0.185, 0.43], metal: 0.45, rough: 0.38 },
  graphite:    { base: [0.02, 0.022, 0.027], metal: 0.4, rough: 0.44 },
  silver:      { base: [0.42, 0.42, 0.43], metal: 0.55, rough: 0.36 },
  ice_silver:  { base: [0.66, 0.69, 0.72], metal: 0.25, rough: 0.32 },
  copper:      { base: [0.47, 0.165, 0.058], metal: 0.6, rough: 0.34 },
  candy_red:   { base: [0.33, 0.006, 0.013], metal: 0.35, rough: 0.4 },
  teal:        { base: [0.006, 0.075, 0.092], metal: 0.35, rough: 0.42 },
  champagne:   { base: [0.52, 0.42, 0.27], metal: 0.45, rough: 0.36 },
  cream:       { base: [0.863, 0.791, 0.631], metal: 0, rough: 0.3 },
  sand:        { base: [0.694, 0.611, 0.456], metal: 0, rough: 0.32 },
  forest:      { base: [0.006, 0.051, 0.024], metal: 0.3, rough: 0.42 },
  burgundy:    { base: [0.102, 0.005, 0.014], metal: 0.3, rough: 0.42 },
  sunflower:   { base: [0.807, 0.381, 0.007], metal: 0, rough: 0.3 },
  tangerine:   { base: [0.694, 0.089, 0.013], metal: 0, rough: 0.3 },
  steel:       { base: [0.107, 0.171, 0.242], metal: 0.45, rough: 0.38 },
  royal:       { base: [0.006, 0.05, 0.305], metal: 0.1, rough: 0.36 },
  scarlet:     { base: [0.451, 0.006, 0.012], metal: 0, rough: 0.3 },
  bronze:      { base: [0.195, 0.102, 0.034], metal: 0.55, rough: 0.36 },
  charcoal:    { base: [0.024, 0.027, 0.033], metal: 0.25, rough: 0.42 },
  ice:         { base: [0.624, 0.745, 0.823], metal: 0, rough: 0.3 },
  sage:        { base: [0.159, 0.254, 0.188], metal: 0.2, rough: 0.4 },
};

/** palette -> paint per slot; weight = relative share within a livery class, 0 = never. */
export const PALETTES = {
  Harbor:     { upper: 'pearl_white', lower: 'midnight', ribbon: 'sky_metal', pin: 'ice_silver', tip: 'midnight', accent: 'sky_metal', weight: { single: 3, jet: 3, heli: 2 } },
  Skyway:     { upper: 'pearl_white', lower: 'pearl_white', ribbon: 'royal', pin: 'sky_metal', tip: 'royal', accent: 'royal', weight: { single: 4, jet: 1, heli: 1 } },
  Foothill:   { upper: 'pearl_white', lower: 'pearl_white', ribbon: 'scarlet', pin: 'graphite', tip: 'scarlet', accent: 'scarlet', weight: { single: 4, jet: 1, heli: 2 } },
  Goldfield:  { upper: 'pearl_white', lower: 'pearl_white', ribbon: 'sunflower', pin: 'royal', tip: 'royal', accent: 'sunflower', weight: { single: 2, jet: 0, heli: 1 } },
  Baywater:   { upper: 'pearl_white', lower: 'ice', ribbon: 'teal', pin: 'champagne', tip: 'teal', accent: 'teal', weight: { single: 2, jet: 1, heli: 1 } },
  Vineyard:   { upper: 'pearl_white', lower: 'burgundy', ribbon: 'champagne', pin: 'pearl_white', tip: 'burgundy', accent: 'champagne', weight: { single: 2, jet: 2, heli: 1 } },
  Copperline: { upper: 'pearl_white', lower: 'graphite', ribbon: 'copper', pin: 'ice_silver', tip: 'graphite', accent: 'copper', weight: { single: 2, jet: 3, heli: 1 } },
  Fogbank:    { upper: 'pearl_white', lower: 'silver', ribbon: 'steel', pin: 'graphite', tip: 'steel', accent: 'steel', weight: { single: 3, jet: 4, heli: 1 } },
  Granite:    { upper: 'ice_silver', lower: 'charcoal', ribbon: 'scarlet', pin: 'silver', tip: 'charcoal', accent: 'scarlet', weight: { single: 2, jet: 2, heli: 3 } },
  Meadow:     { upper: 'pearl_white', lower: 'sage', ribbon: 'forest', pin: 'pearl_white', tip: 'forest', accent: 'forest', weight: { single: 2, jet: 0, heli: 1 } },
  Redwood:    { upper: 'cream', lower: 'forest', ribbon: 'bronze', pin: 'cream', tip: 'forest', accent: 'bronze', weight: { single: 1, jet: 1, heli: 2 } },
  Sandbar:    { upper: 'sand', lower: 'pearl_white', ribbon: 'bronze', pin: 'graphite', tip: 'bronze', accent: 'bronze', weight: { single: 1, jet: 1, heli: 1 } },
  Linen:      { upper: 'cream', lower: 'cream', ribbon: 'midnight', pin: 'bronze', tip: 'midnight', accent: 'midnight', weight: { single: 1, jet: 3, heli: 1 } },
  Dusk:       { upper: 'midnight', lower: 'midnight', ribbon: 'tangerine', pin: 'ice_silver', tip: 'tangerine', accent: 'tangerine', weight: { single: 1, jet: 1, heli: 3 } },
  Poppy:      { upper: 'tangerine', lower: 'pearl_white', ribbon: 'charcoal', pin: 'tangerine', tip: 'charcoal', accent: 'charcoal', weight: { single: 1, jet: 0, heli: 2 } },
  Nightfall:  { upper: 'graphite', lower: 'charcoal', ribbon: 'copper', pin: 'silver', tip: 'copper', accent: 'copper', weight: { single: 0, jet: 2, heli: 2 } },
};

/** Combinations a type never wears, 'layout:Palette' or '*:Palette' (every layout), by the designator of the drawn model.  Judged on contact sheets of all layouts x palettes beside the makers'
 *  brochure and web pictures.  Types not listed: nothing excluded so far. */
export const EXCLUDE = {
  // blue lines under the windows of a white airframe: nearest of the 45 to the maker's present scheme
  C172: ['cheatline:Skyway'],
  // white with a black hull and black on the fin: nearest to the maker's present black and white scheme
  C182: ['sweep:Copperline', 'split:Copperline'],
  // Poppy: orange over white with dark lines is the maker's show colour.  Dusk: a dark wing on an all-composite airframe is not believable [inf: such wings are kept light]
  SR22: ['*:Poppy', '*:Dusk'],
  // Harbor, Copperline: white over navy or black with a swoosh into a dark tail is the maker's scheme.  Sandbar, Poppy: on this type 'sweep' keeps the belly in the upper colour, a light band
  // between two darker areas looks patched
  P28A: ['sweep:Harbor', 'sweep:Copperline', 'sweep:Sandbar', 'sweep:Poppy'],
  // white over navy: nearest to the maker's brochure scheme.  crest:Granite: the same composition in dark grey, a light top over a dark belly with a red stripe that rises to the engine
  E55P: ['*:Harbor', 'crest:Granite'],
  // one colour above and below the line leaves only the ribbon with its thin line under it, from the foot of the windshield to the rear of the cowl: the maker's own stripe (Nightfall: two greys, nearly one)
  R44: ['split:Skyway', 'split:Foothill', 'split:Goldfield', 'split:Linen', 'split:Dusk', 'split:Nightfall'],
  // orange over white: near the colours of the type's military trainer
  B06: ['split:Poppy', 'wave:Poppy'],
  // white with red or orange reads as an air-rescue fleet
  EC45: ['*:Foothill', '*:Poppy'],
};
