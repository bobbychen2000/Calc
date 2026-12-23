// Materials of the close-up detail (js/aircraft/detail_*.js), in the terms of the airliner shader (js/shaders/aircraft_real.js):
//   kind 0 paint, 2 bare metal, 3 dark, 4 light; col linear; white: what counts as white on the texture; tex: texture number of the model (-1 none).
// Greys lighter than 0.4 go through the white level (`grey`): the shader replaces every light paint by 0.9 x its lightness on the texture; tex 1 of the 777 is
// white at WHITE and plain wing grey at WING / WINGLO, so a flap has exactly the paint of the wing it belongs to.
const WHITE = [0.42, 0.06], WING = [0.605, 0.605], WINGLO = [0.547, 0.885];
/** a light grey (linear 0.45 .. 0.9) with the gloss of paint */
export const grey = (v, rough = 0.35, extra = {}) => ({ tex: 1, uv: WHITE, col: [0.8, 0.8, 0.8], white: Math.pow(0.9 / v, 1 / 2.2), kind: 0, rough, metal: 0, ...extra });
const solid = (col, rough = 0.5, metal = 0, kind = 0) => ({ tex: -1, col, white: 1, kind, rough, metal });
/** no gloss, and out of the reach of the livery's skin (js/live/skin.js takes paint, kind 0) */
const matt = (r, g, b) => solid([r, g, b], 0.7, 0, 3);
export const MAT = {
  wing: { tex: 1, uv: WING, col: [0.8, 0.8, 0.8], white: 1, kind: 0, rough: 0.35, metal: 0 }, wingLo: { tex: 1, uv: WINGLO, col: [0.8, 0.8, 0.8], white: 1, kind: 0, rough: 0.38, metal: 0 },
  white: grey(0.86, 0.32), leg: grey(0.56, 0.42), truck: solid([0.33, 0.33, 0.32], 0.5), cowl: grey(0.58, 0.36), door: solid([0.385, 0.395, 0.405], 0.38), inside: matt(0.40, 0.40, 0.38), pylon: grey(0.6, 0.38),
  cove: matt(0.30, 0.29, 0.26), seam: matt(0.10, 0.10, 0.10), hollow: matt(0.09, 0.09, 0.088), dark: matt(0.035, 0.035, 0.037), black: matt(0.006, 0.006, 0.007), bay: matt(0.33, 0.33, 0.29), pipe: solid([0.36, 0.36, 0.37], 0.35, 0.7), hose: matt(0.022, 0.022, 0.024), rubber: matt(0.03, 0.029, 0.028),
  steel: solid([0.36, 0.36, 0.37], 0.38, 0.85), dull: solid([0.17, 0.165, 0.16], 0.55, 0.5), chrome: { tex: -1, col: [0.62, 0.62, 0.64], white: 1, kind: 2, rough: 0.2, metal: 1 }, alu: solid([0.39, 0.39, 0.40], 0.45, 0.6), brake: solid([0.075, 0.07, 0.066], 0.7, 0.25), gold: solid([0.33, 0.24, 0.10], 0.45, 0.6),
  hot: solid([0.47, 0.395, 0.31], 0.40, 0.92), plug: solid([0.30, 0.23, 0.175], 0.42, 0.92), burnt: solid([0.12, 0.10, 0.085], 0.5, 0.8), duct: matt(0.10, 0.10, 0.105), liner: matt(0.20, 0.205, 0.21), glass: solid([0.05, 0.055, 0.06], 0.08), lamp: { tex: -1, col: [0.9, 0.9, 0.88], white: 1, kind: 4, rough: 0.15, metal: 0 }, red: solid([0.35, 0.012, 0.01], 0.5), green: solid([0.01, 0.16, 0.06], 0.1), redGlass: solid([0.30, 0.01, 0.01], 0.1),
};
