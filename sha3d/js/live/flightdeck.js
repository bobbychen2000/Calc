// The built flight deck of an aircraft near the camera (js/aircraft/flightdeck*.js): two more meshes, drawn while a window is a few pixels high; farther away the dark panes that are
// part of the aircraft's own mesh stand for them (js/shaders/flightdeck.js deckFar). Only on the tiers that build close-up detail (js/aircraft/rig.js DETAIL.minBudget); others load
// neither the meshes nor the shaders. js/live/aircraft.js calls RIG.deck.step() and .items(). Draws per aircraft: the inside, the glass twice, the inside once more per shadow map.
import { registerExtension } from './ext.js';
import { RIG, DETAIL } from '../aircraft/rig.js';
import { Mesh } from '../gl.js';
import { SHARP } from './models.js';

/** on; px: pixels per metre at which the clear glass begins to come out of the dark pane, and is all there (a pane is 0.6 m high) [inf]; crew: true / false = always / never aboard, null = while the aircraft is working */
export const DECK = (RIG.deckOpt = { on: true, px: [9, 15], crew: null, src: 'inf' });
const R3 = (M, p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];

/** the meshes of one model, made when the first one comes near */
function meshes(model) {
  const D = model.deck; if (D.gpu) return D.gpu; const I = D.inside, n = I.mat.length, uv = new Float32Array(n * 2), col = new Float32Array(n * 4); for (let i = 0; i < n; i++) { uv[i * 2] = I.mat[i]; uv[i * 2 + 1] = I.deep[i]; for (let k = 0; k < 3; k++) col[i * 4 + k] = I.sky[i * 3 + k]; }
  const inside = new Mesh({ pos: I.pos, nrm: I.nrm, uv, col, idx: I.idx }), G = D.glass, m = G.pos.length / 3, c2 = new Float32Array(m * 4), at = new Float32Array(m * 2), of = G.of, first = Math.min(...of), P = new Map(); for (let i = 0; i < m; i++) { if (!P.has(of[i])) P.set(of[i], []); P.get(of[i]).push(i); }
  // (at: which pane, 0 = windscreen; on it the distance to the nearer of its lower outer and upper inner corner, m)
  for (const L of P.values()) { const p = (i) => [G.pos[i * 3] * D.scale, G.pos[i * 3 + 1] * D.scale, Math.abs(G.pos[i * 3 + 2]) * D.scale], ws = Math.min(...L.map(i => p(i)[2])) < 0.2, best = (f) => L.reduce((b, i) => (f(p(i)) > f(p(b)) ? i : b)), A = [p(best(q => q[2] - q[1])), p(best(q => q[1] - q[2]))]; for (const i of L) { const q = p(i); at[i * 2] = ws ? 0 : 1; at[i * 2 + 1] = Math.min(...A.map(a => Math.hypot(a[0] - q[0], a[1] - q[1], a[2] - q[2]))); } }
  for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) c2[i * 4 + k] = G.film[i * 3 + k]; void first;
  const N = D.mats.length, tab = (f) => Float32Array.from(D.mats.flatMap(f)), [mn, mx] = D.box;
  return (D.gpu = { inside, glass: new Mesh({ pos: G.pos, nrm: G.nrm, uv: at, col: c2, idx: G.idx }), crew: I.crew, count: I.idx.length, mid: mn.map((v, k) => (v + mx[k]) / 2), r: (Math.hypot(...mx.map((v, k) => v - mn[k])) / 2 + 1) * D.scale,
    U: { uMat: tab(m => [...m.rgb, m.rough]), uMatD: tab(m => [...m.day.map(v => v * 0.16), m.metal]), uMatN: tab(m => [...m.night.map(v => v * 0.9), 0]), uPane: Float32Array.from(D.panes.flatMap(p => [...p, 0]).slice(0, 24)), uNose: [mx[0] - 0.35 / D.scale, mx[1] + 0.5 / D.scale, 0, 0], uEye: [...D.eye, 0] }, N });
}
/** engines running, on the move, or lit for it: somebody is aboard. (An aircraft that has just stopped keeps its crew until the fans stand.) */
const aboard = (ac) => DECK.crew ?? !!(ac.lightsOn.beacon || (ac.rigState && ac.rigState.n1.some(x => x > 0.2)));

const DECKS = {
  /** each frame for an aircraft with an imported model: is a window large enough on the screen? (measured to the nose, 35 m ahead of the place the aircraft is measured from elsewhere) */
  step(ac) {
    const M = ac.model, c = ac._cp, x = ac.T.xMain - 2.6, k = M && M.deck && c ? SHARP.pxm / Math.max(1, Math.hypot(ac.pos[0] + ac.fwd[0] * x - c[0], ac.pos[1] + 5.9 - c[1], ac.pos[2] + ac.fwd[2] * x - c[2])) : 0, on = !!(M && M.deck && DECK.on && ac.detailOn && k > DECK.px[0] * (ac.deckOn ? 0.95 : 1)); if (on !== !!ac.deckOn) { ac.deckOn = on; ac._items = null; }
    if (!on) return; M.all = M.allPit; const U = ac._deckU || (ac._deckU = { uFade: 0, uNightK: 0, uSel: 0, uPx: 0.001 }), t = Math.min(1, Math.max(0, (k - DECK.px[0]) / (DECK.px[1] - DECK.px[0]))); U.uFade = 1 - t * t * (3 - 2 * t); U.uNightK = Math.min(1, ac.cabin / 0.9); U.uSel = ac.selected ? 1 : 0; U.uPx = 1 / SHARP.pxm;
  },
  items(ac, out, model, prevModel, shadow) {
    const G = meshes(ac.model), c = R3(model, G.mid), bbox = [c[0] - G.r, c[1] - G.r, c[2] - G.r, c[0] + G.r, c[1] + G.r, c[2] + G.r], [f, n] = G.crew || [0, 0], U = ac._deckU, far = (cp) => Math.hypot(cp[0] - c[0], cp[1] - c[1], cp[2] - c[2]);
    const mesh = { draw: () => { if (!n || aboard(ac)) G.inside.drawRange(0, G.count); else { G.inside.drawRange(0, f); G.inside.drawRange(f + n, G.count - f - n); } } };
    out.push({ mesh, prog: 'deckin', model, prevModel, bbox, castShadow: shadow, shadowMaxCascade: 2, noCull: true, uniforms: Object.assign(Object.create(U), G.U, RIG.flood) });   // (RIG.flood: the lamps of the apron, js/shaders/objects.js)
    for (const back of [1, 0]) out.push({ mesh: G.glass, prog: 'deckpane', blend: 'alpha', bothPasses: true, model, prevModel, bbox, castShadow: false, noCull: true, sortKey: (cp) => far(cp) + back, uniforms: () => ({ ...U, ...RIG.flood, uBack: back, uRange: DECKS.R.curRange || [0, 1e9] }) });
  },
};

registerExtension({
  name: 'flightdeck', order: 63,
  buildWorld: async (ctx) => {
    if (!DETAIL.on || SHARP.budget < DETAIL.minBudget) return { items: [] };
    try { const { DECK_VS, DECK_FS, PANE_VS, PANE_FS } = await import('../shaders/flightdeck.js'), { DECK_MATS } = await import('../aircraft/flightdeck_inside.js'); ctx.R.addProgram('deckin', DECK_VS(DECK_MATS.length), DECK_FS); ctx.R.addProgram('deckpane', PANE_VS, PANE_FS); DECKS.R = ctx.R; RIG.deck = DECKS; }
    catch (e) { console.warn('[flight deck] the cockpit windows stay dark', e); }
    return { items: [] };
  },
});
