// Where the high-lift devices of the imported airliner models are, and how far they travel (js/aircraft/highlift.js).
// Coordinates are those of the unstretched model file: x forward (nose 0), |z| outboard, metres.
//   x, z0   plan box [aft, fore] and innermost |z| of the wing part that is looked at
//   el      devices of one side: k kind; z [inboard, outboard]; up / lo the cut in the upper / lower skin at both ends
//           (straight between them); nose: how far the hidden part of a flap reaches forward (default: just past the lower
//           lip); hinge: the spoilers' hinge line (their trailing edge is the flap's upper lip)
//   g       where the device itself ends, when the model has a gap beside it (default: z)
//   ang     deflection, deg, at each lever position (flaps 0..1); fow: share of the aft travel; max: spoiler angle, deg
//   src     where the numbers come from, in this order: spanwise ends (z), chordwise cut lines (up, lo, hinge). 'obs' = an edge or a
//           separate part of the model file itself lies there (at least 90 % of every line within 6 cm of a mesh edge of the same
//           direction: observed on the model, not on the aeroplane);
//           'inf' = inferred
//   full    the largest angle (lever 1) is observed: P. K. C. Rudolph, High-Lift Systems on Commercial Subsonic Airliners, NASA CR-4746,
//           1996, printed page given. 777: main flap 43, aft inboard flap 67 in all, outboard flap 38, slats 35 inboard, 31.6 outboard;
//           the linkage "develops very little Fowler motion at typical takeoff flap angles of 5 to 15 degrees", while the aft flap
//           "provides some Fowler motion at low flap angles". Every other angle, the shares of the aft travel, and the way from
//           lever to angle are 'inf'
//   out     (rows in shares) largest angle of the flaps outboard of the kink, where the report gives another one than inboard. Main flaps: our
//           models have one flap where the 747, 757, 767 have an aft flap behind it (52, 60 and 60.5 deg in all: not drawn)
const FOW777 = [[0, 0], [0.12, 0], [0.35, 0.1], [0.55, 0.3], [0.66, 0.45], [0.85, 0.75], [1, 1]];     // little aft travel at take-off settings: obs (p. 59); the shares: inf
export const HIGHLIFT = {
  b77w: { x: [-49.5, -26.5], z0: 2.9, el: [
    { k: 'flap', src: ['obs', 'inf'], z: [3.28, 7.9], g: [3.295, 7.862], up: [-38.6, -38.6], lo: [-38.8, -38.8], nose: [-37.98, -37.98], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.55, 15], [0.66, 20], [0.85, 30], [1, 43]], full: 'p. 59', fow: FOW777 },
    { k: 'vane', src: ['obs', 'obs'], z: [3.28, 7.9], g: [3.295, 7.862], up: [-39.675, -39.675], lo: [-38.92, -38.92], nose: [-38.62, -38.62], ang: [[0, 0], [0.35, 2], [0.66, 9], [1, 24]], full: 'p. 59', fow: [[0, 0], [0.12, 0], [0.35, 0.5], [0.66, 0.85], [1, 1]] },
    { k: 'drop', src: ['obs', 'inf'], z: [7.9, 11.065], g: [7.935, 11.03], up: [-38.92, -38.92], lo: [-38.9, -38.9], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 18], [1, 28]] },
    { k: 'flap', src: ['obs', 'inf'], z: [11.065, 21.05], g: [11.095, 21.05], up: [-38.55, -42.86], lo: [-38.35, -42.84], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.55, 15], [0.66, 20], [0.85, 28], [1, 38]], full: 'p. 59', fow: FOW777 },
    { k: 'drop', src: ['obs', 'obs'], z: [21.05, 29.54], up: [-43.27, -46.68], lo: [-43.25, -46.66], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 10], [1, 10]] },
    { k: 'spoiler', src: ['obs', 'obs'], z: [3.28, 7.88], hinge: [-37.28, -37.28], n: 2, max: 55 },
    { k: 'spoiler', src: ['inf', 'obs'], z: [11.8, 20.4], hinge: [-37.78, -42.0], n: 5, max: 55 },
    { k: 'slat', src: ['inf', 'inf'], own: 1, r: 2.4, z: [4.0, 8.5], up: [-28.05, -30.95], lo: [-27.6, -30.5], ang: [[0, 0], [0.12, 20], [0.66, 20], [0.85, 35], [1, 35]], full: 'p. 59' },
    { k: 'slat', src: ['obs', 'obs'], z: [11.15, 30.6], up: [-32.75, -46.0], lo: [-32.6, -45.8], ang: [[0, 0], [0.12, 20], [0.66, 20], [0.85, 31.6], [1, 31.6]], full: 'p. 59' },
  ] },
  b788: { x: [-37, -19], z0: 2.9, el: [
    { k: 'flap', src: ['inf', 'obs'], z: [3.25, 10.2], up: [-29.32, -29.6], lo: [-28.9, -29.22], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 20], [1, 32]], fow: [[0, 0], [0.12, 0], [0.35, 0.5], [0.66, 0.85], [1, 1]] },
    { k: 'drop', src: ['inf', 'obs'], z: [10.2, 12.2], up: [-29.6, -30.26], lo: [-29.36, -29.92], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 18], [1, 28]] },
    { k: 'flap', src: ['inf', 'obs'], z: [12.2, 20.96], up: [-30.26, -34.3], lo: [-29.93, -34.08], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 20], [1, 32]], fow: [[0, 0], [0.12, 0], [0.35, 0.5], [0.66, 0.85], [1, 1]] },
    { k: 'spoiler', src: ['inf', 'obs'], z: [3.25, 10.19], hinge: [-28.45, -28.82], max: 55 },
    { k: 'spoiler', src: ['inf', 'obs'], z: [12.25, 20.9], hinge: [-29.55, -33.8], max: 55 },
    { k: 'slat', src: ['inf', 'inf'], z: [4.2, 8.3], up: [-20.4, -23.2], lo: [-19.85, -22.65], ang: [[0, 0], [0.12, 20], [0.66, 20], [0.85, 31], [1, 31]] },
    { k: 'slat', src: ['inf', 'inf'], z: [11.2, 25.4], up: [-25.0, -34.72], lo: [-24.7, -34.4], ang: [[0, 0], [0.12, 20], [0.66, 20], [0.85, 31], [1, 31]] },
  ] },
  // The others in shares, all 'inf': spans, chords and angles are estimates from general knowledge of the types, NOT read from a drawing (the
  // makers' airport planning documents were not at hand). Edges and the kink of the trailing edge are measured on the model at load time.
  // flap [body side, kink, outer end] of the half span; c upper lip, lower lip, spoiler hinge as shares of the chord from the trailing
  // edge; ang flap angle at lever 0.35 / 0.66 / 1; sl slat angle likewise.
  a319: { sh: { flap: [0.135, 0.375, 0.775], c: [0.17, 0.23, 0.29], ang: [10, 20, 38], spl: [[0.15, 0.36], [0.40, 0.72]], slat: [[0.16, 0.30], [0.375, 0.955]] } },
  a320: { sh: { flap: [0.135, 0.375, 0.775], c: [0.17, 0.23, 0.29], ang: [10, 20, 40], full: 'p. 68 (slats 27)', spl: [[0.15, 0.36], [0.40, 0.72]], slat: [[0.16, 0.30], [0.375, 0.955]] } },
  a321: { sh: { flap: [0.135, 0.375, 0.775], c: [0.17, 0.23, 0.29], ang: [10, 20, 33], /* open: the report gives 36 (p. 72), another project 25; no second source */ spl: [[0.15, 0.36], [0.40, 0.72]], slat: [[0.16, 0.30], [0.375, 0.955]] } },
  a333: { sh: { flap: [0.135, 0.32, 0.70], c: [0.17, 0.23, 0.29], ang: [10, 20, 32], sl: [16, 20, 24], full: 'p. 75', spl: [[0.14, 0.31], [0.34, 0.68]], slat: [[0.373, 0.95]] } },
  a359: { sh: { flap: [0.115, 0.33, 0.67], c: [0.17, 0.23, 0.29], ang: [10, 20, 36], spl: [[0.13, 0.32], [0.35, 0.65]], slat: [[0.38, 0.93]] } },
  a388: { sh: { flap: [0.135, 0.32, 0.63], c: [0.17, 0.23, 0.29], ang: [10, 20, 33], spl: [[0.14, 0.30], [0.34, 0.61]], slat: [[0.43, 0.61], [0.67, 0.94]] } },
  b738: { sh: { flap: [0.125, 0.32, 0.71], c: [0.17, 0.23, 0.29], ang: [5, 20, 32], spl: [[0.14, 0.31], [0.36, 0.67]], slat: [[0.36, 0.93]], sl: [18, 24, 26] } },
  b744: { sh: { flap: [0.115, 0.38, 0.68], c: [0.17, 0.23, 0.29], ang: [6, 20, 32], full: 'p. 51', spl: [[0.13, 0.33], [0.41, 0.66]] } },
  b748: { sh: { flap: [0.115, 0.36, 0.68], c: [0.17, 0.23, 0.29], ang: [6, 20, 30], spl: [[0.13, 0.33], [0.41, 0.66]] } },
  b752: { sh: { flap: [0.125, 0.37, 0.74], c: [0.17, 0.23, 0.29], ang: [5, 20, 34], sl: [18, 22, 32], full: 'p. 54', spl: [[0.14, 0.35], [0.40, 0.71]], slat: [[0.38, 0.95]] } },
  b763: { sh: { flap: [0.13, 0.34, 0.74], c: [0.17, 0.23, 0.29], ang: [5, 20, 36], out: 43, sl: [18, 22, 38], full: 'p. 56, 59 (767-300)', spl: [[0.15, 0.32], [0.38, 0.71]], slat: [[0.39, 0.95]] } },
  b772: { sh: { flap: [0.115, 0.36, 0.69], c: [0.17, 0.23, 0.29], ang: [5, 20, 43], out: 38, fow: FOW777, sl: [20, 20, 31.6], full: 'p. 59', spl: [[0.13, 0.35], [0.40, 0.67]], slat: [[0.38, 0.94]] } },
  crj2: { sh: { flap: [0.15, 0.40, 0.70], c: [0.19, 0.24, 0.30], ang: [8, 20, 45], spl: [[0.17, 0.38]] } },
  crj7: { sh: { flap: [0.15, 0.36, 0.72], c: [0.19, 0.24, 0.30], ang: [8, 20, 45], spl: [[0.17, 0.35], [0.40, 0.66]], slat: [[0.20, 0.95]] } },
  crj9: { sh: { flap: [0.15, 0.36, 0.72], c: [0.19, 0.24, 0.30], ang: [8, 20, 45], spl: [[0.17, 0.35], [0.40, 0.66]], slat: [[0.20, 0.95]] } },
  e170: { sh: { flap: [0.155, 0.36, 0.72], c: [0.18, 0.24, 0.30], ang: [10, 20, 37], spl: [[0.17, 0.35], [0.40, 0.68]], slat: [[0.40, 0.95]] } },
  e190: { sh: { flap: [0.155, 0.36, 0.72], c: [0.18, 0.24, 0.30], ang: [10, 20, 37], spl: [[0.17, 0.35], [0.40, 0.68]], slat: [[0.40, 0.95]] } },
  e75l: { sh: { flap: [0.155, 0.36, 0.72], c: [0.18, 0.24, 0.30], ang: [10, 20, 37], spl: [[0.17, 0.35], [0.40, 0.68]], slat: [[0.40, 0.95]] } },
  md11: { sh: { flap: [0.138, 0.35, 0.70], c: [0.17, 0.23, 0.29], ang: [10, 25, 40], spl: [[0.145, 0.33], [0.42, 0.68]], slat: [[0.42, 0.95]] } },
};
