// SHA Live 3D surroundings extension (new): the land round the airport on the medium, high and ultra tiers - generic buildings, trees, streets with cars, and the
// ground's colour. docs/phase5/surroundings.md. The low tier (phones) and the lite version of the page load none of it and keep the plain blocks and the 10 m colour.
// Loads data/sha_surroundings.json; everything else is computed in the page after the start, in slices of about 10 ms (a third of a slow frame), so that nothing waits for it
// (the film recorder does it at once). Everything is inferred [inf]: see surroundingsNote() for the sentence in About.
// ?sur=0 switches it off (comparisons, measurements). In the page: SHA.surroundings = {on, stats, tier, done}.
import { registerExtension } from './ext.js';

const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('sur') === '0';
/** does this quality tier show them? (js/live/terminals.js leaves out its plain context blocks and bank kerbs then) */
export const surroundingsOn = (q) => !OFF && !!q && !q.lite && ['medium', 'high', 'ultra'].includes(q.name);
export const surroundingsNote = () => `<h4>City and countryside round the airport</h4>
<p><span class="srcchip inf">inf</span> Houses, trees, streets and cars beyond the airport are <b>generic</b>. Inside the detailed area (23.5 km²) the streets, railways, water and 401 building outlines are those of
OpenStreetMap; everything else there is placed by rule and chance where the 10 m colours of Sentinel-2 show roofs, rows of houses or green. Outside it nothing is mapped: blocks, streets, canals, fields and towers are made up,
steered only by the share of trees, open land, buildings and water in each cell of ESA WorldCover. No building, street or tree out there stands for a real one, and an area without mapped buildings is filled like any other.</p>`;

let S = null, job = null, info = { state: 'off' };
const film = () => typeof window !== 'undefined' && !!(window.__film || (window.SHA_FILM && window.SHA_FILM.on));
registerExtension({
  name: 'surroundings', order: 45,
  async buildWorld(ctx) {
    if (!surroundingsOn(ctx.quality)) { info = { state: OFF ? 'off (?sur=0)' : 'off on this tier' }; return { info }; }
    const X = (await import('../world/surroundings_build.js')).surroundings(ctx); S = X.S; const load = X.load().then(w => { job = w; if (film()) { while (!job.next().done); job = null; } }).catch(e => { console.warn('[surroundings] not available', e); S.info.state = 'failed: ' + (e && e.message || e); });
    if (film()) await load; return { items: X.items, info: { tier: ctx.quality.name } };
  },
  start(app) {
    if (S) try { app.ui.addLegendLine('surroundings', '<b>Surroundings:</b> city, trees, streets and cars round the airport are generic, placed by rule and chance <span class="srcchip inf">inf</span>; only what the map outlines inside the detailed area is <span class="srcchip obs">obs</span>.'); if (app.ui.el.about && !app.ui.el.about.innerHTML.includes('City and countryside')) app.ui.el.about.insertAdjacentHTML('beforeend', surroundingsNote()); } catch (e) { console.warn('[surroundings] texts', e); }
    app.surroundings = { get on() { return !!S && S.on; }, set on(v) { if (S) S.on = v; }, get info() { return S ? S.info : info; }, get stats() { return S && S.stats; }, get tier() { return S && S.T; }, get done() { return !S || !/^(loading|building)$/.test(S.info.state); }, sys: S };
    if (!S) return; const W = app.world.items, g = W.filter(it => it.ground); app.R.progs.groundS = app.R.progs.ground; for (const it of g) { W.splice(W.indexOf(it), 1); if (it.prog === 'ground') it.prog = 'groundS'; } W.push(...g);   // (the ground last: what stands on it hides the most expensive pixels; js/scene.js would put 'ground' before the city)
  },
  frame(t, app) {
    if (!S) return [];
    if (job) { const t0 = performance.now(), ms = film() ? 1e9 : Math.max(10, Math.min(250, 0.35 * (t0 - (S.tj || t0)))); S.tj = t0; const I = S.info; try { while (performance.now() - t0 < ms) { const a = performance.now(), d = job.next().done; I.work = Math.round((I.work || 0) + performance.now() - a); { const q = Math.round(performance.now() - a); if (q > (I.slice || 0)) { I.slice = q; I.at = Object.keys(I.ms || {}).pop() || 'start'; } } if (d) { job = null; break; } } } catch (e) { console.warn('[surroundings] stopped', e); I.state = 'failed: ' + e.message; job = null; S.on = S.ready; } }
    if (S.ready && S.on) { const F = window.SHA_FILM, d = t - S.t0, dt = F && F.on && F === S.film && S.now ? S.now[1] : F && F.on ? (d > 0 && d < 1.5 * F.rate / F.fps ? d : F.exposure) : S.t0 === undefined ? 0 : Math.min(0.2, Math.max(0, t - S.t0)); S.t0 = t; S.film = F; S.now = [t, dt, (app.R.extraCommon && app.R.extraCommon.uNight) || 0, F && F.on ? F.exposure : dt]; return S.roadItems || []; }
    return [];
  },
});
