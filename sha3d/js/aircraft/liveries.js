// forked from sfo3d@e3218d6 js/aircraft/liveries.js
// Brand x model livery textures (baked by tools/liveries/, listed in data/liveries/manifest.js): which texture an
// aircraft of a given brand, imported model and type wears, at which resolution.
//
// Every imported model (data/models/*.sfom) has a livery atlas as texture 0 (tools/liveries/atlas.py): the fuselage, fin,
// tailplane, nacelles, pylons, wing tips and gear doors laid out in one uniform texture. A livery is one texture in that
// layout, so wearing it is a single texture swap (js/live/aircraft.js here, js/three/aircraft.js in the three.js renderer).
// Types rendered with fuselage plugs (737-900 on the 737-800 model, 787-9/-10 on the 787-8 model, ...) or with a different
// cabin-window row than the model's own type (737 MAX 8 vs 737-800, A321neo vs A321, ...) have their own bake
// ("variants"), painted on the stretched airframe with that type's windows; the pseudo-brand `_N` holds their neutral skin.
// Resolutions: hi 2048, mid 1024, lo 512. In the app every aircraft wears lo, and one near the camera a sharp one (liverySteps()). 'auto' =
// mid, or hi for the models whose atlas is coarse at mid (manifest `pxm` / 2 < 11 px per metre: A330, A350, A380, 747,
// MD-11), so a widebody's titles are as sharp as a narrowbody's; set window.SHA_LIVERY_RES to force one size.
// Two homes (Phase 4, docs/phase4/liveries.md): a bake painted for this airport carries home: 'sha' in the manifest and lies in data/liveries/, an inherited one
// lies in ../sfo3d/data/liveries/. The manifest (tools/liveries/merge.py) never lists the same file name in both, so a copy of the app may put every
// texture it uses into one folder and name that folder in window.SHA_LIVERY_BASE (it then holds for both homes).
import { LIVERY_MANIFEST } from '../../data/liveries/manifest.js';
import { TYPES } from './types.js';
import './fit.js';        // TYPES[t].fit (plugs) is filled in by fit.js at import

const byKey = new Map();
for (const e of LIVERY_MANIFEST.entries || []) byKey.set(e.brand + ':' + e.model, e);

export function liveryRes() {
  if (typeof window === 'undefined') return 'mid';
  if (window.SHA_LIVERY_RES) return window.SHA_LIVERY_RES;
  const q = new URLSearchParams(window.location ? window.location.search : '').get('quality');
  return q === 'ultra' ? 'hi' : 'auto';
}
/** the two sizes of one aircraft's texture: `far` is always loaded, `near` only while it is close (js/live/aircraft.js, js/live/models.js sharpLivery).
 *  One forced size (SHA_LIVERY_RES) has no second step. near: window.SHA_LIVERY_NEAR, else the quality tier's (setLiveryNear) */
let nearRes = 'auto';
export function setLiveryNear(res) { nearRes = res; }
export function liverySteps() { const w = typeof window !== 'undefined' ? window : {}; return w.SHA_LIVERY_RES ? { far: w.SHA_LIVERY_RES, near: null } : { far: 'lo', near: w.SHA_LIVERY_NEAR || nearRes }; }
const AUTO_MIN_PXM = 11;     // px per metre wanted at the default resolution (narrowbodies: 16-28 at mid)
const HOMES = { sha: 'data/liveries/', sfo: '../sfo3d/data/liveries/' };
/** the folder of a bake's files; home: 'sha' (painted here) or 'sfo' (inherited, the default) */
export function liveryBase(home = 'sfo') { return (typeof window !== 'undefined' && window.SHA_LIVERY_BASE) || HOMES[home] || HOMES.sfo; }

// airframe of a type on its model: the fuselage plugs (js/aircraft/fit.js); a bake painted for another airframe of the
// same model would smear its titles over a plug
const plugSig = (t) => { const p = TYPES[t] && TYPES[t].fit && TYPES[t].fit.plugs; return p ? p.d1 + '/' + p.d2 : ''; };
function pick(e, typeKey) {
  for (const v of [e, ...(e.variants || [])]) if (v.types && v.types.includes(typeKey)) return v;
  return null;
}
function fileOf(e, f, res) {
  if (res === 'auto') res = e.pxm && e.pxm / 2 < AUTO_MIN_PXM ? 'hi' : 'mid';
  return (f.files && (f.files[res] || f.files.mid || f.files.hi)) || f.file || null;
}
// -> { url, brand, model, types, key, home, neutral, pxm (texels per metre of the hi size) } or null when no baked livery exists for this brand on this model.
// The bake painted for this type (its fuselage plugs and its cabin-window row, tools/liveries/windows.py) when there is
// one; else a bake of the brand for the same airframe; else null (the caller falls back to neutralTextureFor).
export function liveryTextureFor(brand, modelKey, typeKey, res = liveryRes()) {
  if (!brand || !modelKey) return null;
  const e = byKey.get(brand + ':' + modelKey); if (!e) return null;
  let f = pick(e, typeKey);
  if (!f) for (const v of [e, ...(e.variants || [])]) if (v.painted_as && plugSig(v.painted_as) === plugSig(typeKey)) { f = v; break; }
  if (!f) return null;
  const file = fileOf(e, f, res); if (!file) return null;
  return { url: liveryBase(f.home) + file, brand, model: modelKey, types: f.types || e.types, key: file, home: f.home || 'sfo', neutral: false, pxm: e.pxm || 28 };
}
// the neutral (white, titles-free) skin baked for a type whose airframe or cabin windows differ from its model's own type
// (pseudo-brand `_N`), or null: the model's own atlas is right for it. Worn with the brand's runtime colours
// (uLivTex = 0: zone recolouring, as the model's own atlas).
export function neutralTextureFor(modelKey, typeKey, res = liveryRes()) {
  const e = byKey.get('_N:' + modelKey); if (!e) return null;
  const f = pick(e, typeKey); if (!f) return null;
  const file = fileOf(e, f, res); if (!file) return null;
  return { url: liveryBase(f.home) + file, brand: null, model: modelKey, types: f.types, key: file, home: f.home || 'sfo', neutral: true, pxm: e.pxm || 28 };
}
export const LIVERY_BRANDS = LIVERY_MANIFEST.brands || {};
// freighter brands: no cabin windows (js/shaders/aircraft_real.js uNoCabin)
export function brandIsCargo(brand) { return !!(brand && LIVERY_BRANDS[brand] && LIVERY_BRANDS[brand].cargo); }

// design frame of the airframe a texture was baked for (tools/liveries/build.py save_frame: fuselage length L, cabin height
// H, window centre line winY and window height winH, in model units of the stretched model) from the texture key
// ('UAL/b738@b38m-mid.webp' -> 'b738@b38m'), else the model's own airframe
const FRAMES = LIVERY_MANIFEST.frames || {};
export function liveryFrame(key, modelKey) {
  const name = key ? key.split('/').pop().replace(/-(hi|mid|lo)\.webp$/, '') : modelKey;
  const F = FRAMES[name] || FRAMES[modelKey]; return F ? { ...F, name: FRAMES[name] ? name : modelKey } : null;
}
