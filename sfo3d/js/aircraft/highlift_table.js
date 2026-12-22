// Where the high-lift devices of the imported airliner models are, and how far they travel (js/aircraft/highlift.js).
// Coordinates are those of the unstretched model file: x forward (nose 0), |z| outboard, metres.
//   x, z0   plan box [aft, fore] and innermost |z| of the wing part that is looked at
//   el      devices of one side: k kind; z [inboard, outboard]; up / lo the cut in the upper / lower skin at both ends
//           (straight between them); nose: how far the hidden part of a flap reaches forward (default: just past the lower
//           lip); hinge: the spoilers' hinge line (their trailing edge is the flap's upper lip)
//   ang     deflection, deg, at each lever position (flaps 0..1); fow: share of the aft travel; max: spoiler angle, deg
//   src     'obs' = read from the model's own geometry or painted panel lines; 'inf' = inferred
const T = [0, 0];
void T;
export const HIGHLIFT = {
  b77w: { x: [-49.5, -26.5], z0: 2.9, el: [
    { k: 'flap', z: [3.29, 7.9], up: [-38.6, -38.6], lo: [-38.8, -38.8], nose: [-37.98, -37.98], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.55, 15], [0.66, 20], [0.85, 25], [1, 31]], fow: [[0, 0], [0.12, 0], [0.35, 0.5], [0.55, 0.75], [0.66, 0.85], [1, 1]] },
    { k: 'vane', z: [3.29, 7.9], up: [-39.66, -39.66], lo: [-38.92, -38.92], nose: [-38.62, -38.62], ang: [[0, 0], [0.35, 2], [0.66, 8], [1, 20]], fow: [[0, 0], [0.12, 0], [0.35, 0.4], [0.66, 0.8], [1, 1]] },
    { k: 'drop', z: [7.9, 11.05], up: [-38.92, -38.92], lo: [-38.9, -38.9], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 18], [1, 28]] },
    { k: 'flap', z: [11.05, 21.05], up: [-38.55, -42.86], lo: [-38.35, -42.84], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.55, 15], [0.66, 20], [0.85, 25], [1, 31]], fow: [[0, 0], [0.12, 0], [0.35, 0.5], [0.55, 0.75], [0.66, 0.85], [1, 1]] },
    { k: 'drop', z: [21.05, 29.54], up: [-43.27, -46.68], lo: [-43.25, -46.66], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 10], [1, 10]] },
    { k: 'spoiler', z: [3.3, 7.88], hinge: [-37.28, -37.28], n: 2, max: 55 },
    { k: 'spoiler', z: [11.8, 20.4], hinge: [-37.78, -42.0], n: 5, max: 55 },
    { k: 'slat', own: 1, z: [4.0, 8.5], up: [-28.05, -30.95], lo: [-27.6, -30.5], ang: [[0, 0], [0.12, 20], [0.66, 20], [0.85, 31], [1, 31]] },
    { k: 'slat', z: [11.15, 30.6], up: [-32.75, -46.0], lo: [-32.6, -45.8], ang: [[0, 0], [0.12, 20], [0.66, 20], [0.85, 31], [1, 31]] },
  ] },
  b788: { x: [-37, -19], z0: 2.9, el: [
    { k: 'flap', z: [3.22, 10.2], up: [-29.32, -29.6], lo: [-28.9, -29.22], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 20], [1, 32]], fow: [[0, 0], [0.12, 0], [0.35, 0.5], [0.66, 0.85], [1, 1]] },
    { k: 'drop', z: [10.2, 12.2], up: [-29.6, -30.26], lo: [-29.36, -29.92], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 18], [1, 28]] },
    { k: 'flap', z: [12.2, 20.96], up: [-30.26, -34.3], lo: [-29.93, -34.08], ang: [[0, 0], [0.12, 0], [0.35, 5], [0.66, 20], [1, 32]], fow: [[0, 0], [0.12, 0], [0.35, 0.5], [0.66, 0.85], [1, 1]] },
    { k: 'spoiler', z: [3.25, 10.15], hinge: [-28.45, -28.82], max: 55 },
    { k: 'spoiler', z: [12.25, 20.9], hinge: [-29.55, -33.8], max: 55 },
    { k: 'slat', z: [4.2, 8.3], up: [-20.4, -23.2], lo: [-19.85, -22.65], ang: [[0, 0], [0.12, 20], [0.66, 20], [0.85, 31], [1, 31]] },
    { k: 'slat', z: [11.2, 25.4], up: [-25.0, -34.72], lo: [-24.7, -34.4], ang: [[0, 0], [0.12, 20], [0.66, 20], [0.85, 31], [1, 31]] },
  ] },
};
