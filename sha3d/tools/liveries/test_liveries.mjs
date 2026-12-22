// SHA Live 3D Phase 4 (package LIV): does the page find the right texture for every airline x type pair? No browser; a second.
//   node tools/liveries/test_liveries.mjs [CODE ...]      fails when a wanted pair (seven movements or more) has no livery; with codes: also when one of these airlines still wears an inherited one
// The wanted pairs without a texture are named (OPEN='KAL,UEA': known to be open, only a note).
// Checks: the airline code gives the painted brand; its bake for the type is taken, not an inherited one; the three files are on disk where the page asks for them;
// with window.SHA_LIVERY_BASE (the copy of the app that keeps all textures in one folder) no name stands for two files.
import fs from 'node:fs';
import { LIVERY_MANIFEST } from '../../data/liveries/manifest.js';
import { SHA_BRANDS, SHA_CALLSIGN_BRAND } from '../../data/liveries/brands.js';
import { liveryTextureFor, neutralTextureFor, liveryBase } from '../../js/aircraft/liveries.js';
import { liveryForAirline, brandName } from '../../js/live/lookup.js';

const APP = new URL('../../', import.meta.url), P = JSON.parse(fs.readFileSync(new URL('pairs.json', import.meta.url), 'utf8')), want = process.argv.slice(2), OPEN = (process.env.OPEN || '').split(',');
const bad = [], fail = (m) => bad.push(m), there = (u) => fs.existsSync(new URL(u, APP)); const homes = new Map(); let here = 0, inh = 0, none = 0, nHere = 0;
for (const e of LIVERY_MANIFEST.entries) for (const v of [e, ...(e.variants || [])]) for (const f of Object.values(v.files || {})) {
  const h = v.home || 'sfo'; if (homes.has(f) && homes.get(f) !== h) fail(`${f} is listed in both folders`); homes.set(f, h); if (!there(liveryBase(h) + f)) fail(`${liveryBase(h) + f} is not there`);
}
const seen = new Set(); for (const e of LIVERY_MANIFEST.entries) { const k = e.brand + ':' + e.model; if (seen.has(k)) fail('two entries for ' + k); seen.add(k); const T = [e, ...(e.variants || [])].flatMap(v => v.types); if (new Set(T).size !== T.length) fail(k + ': a type is in two bakes'); }
for (const [a, b] of Object.entries(SHA_CALLSIGN_BRAND)) {
  const L = liveryForAirline(a, null, null, 'A320'); if (L.brand !== b || L.brandName !== SHA_BRANDS[b].name || brandName(b) !== SHA_BRANDS[b].name) fail(`${a} gives brand ${L.brand}, not ${b}`);
  if (!P.pairs.some(p => p.airline === a) && want.length) fail(`${a} has no movements in pairs.json`);
}
for (const p of P.pairs) {
  const L = liveryForAirline(p.airline, null, null, p.icao); const f = L.brand ? liveryTextureFor(L.brand, p.model, p.type) : null, n = P.pairs.filter(q => q.airline === p.airline && q.bake === p.bake).reduce((s, q) => s + q.n, 0);
  if (f && f.home === 'sha') { here++; nHere += p.n; } else if (f) inh++; else none++;
  if (f && !f.types.includes(p.type)) fail(`${p.airline} ${p.icao}: wears the bake of ${f.types}`);
  if (!f && n >= P.min && !want.includes(p.airline)) { const m = `${p.airline} ${p.icao} (${p.n} movements): no livery`; if (OPEN.includes(p.airline)) console.log('open: ' + m); else if (!want.length) fail(m); }
  if (want.includes(p.airline) && n >= P.min && !(f && f.home === 'sha')) fail(`${p.airline} ${p.icao} (${p.n} movements): ${f ? 'still inherited' : 'no livery'}`);
}
globalThis.window = { SHA_LIVERY_BASE: 'liveries/' };
for (const p of P.pairs) for (const r of ['hi', 'mid', 'lo']) { const b = liveryForAirline(p.airline, null, null, p.icao).brand, f = (b && liveryTextureFor(b, p.model, p.type, r)) || neutralTextureFor(p.model, p.type, r); if (f && (f.url !== 'liveries/' + f.key || homes.get(f.key) !== f.home)) fail(`${f.key}: ${f.url} (${f.home})`); }
console.log(`${P.pairs.length} airline x type pairs: ${here} painted here (${nHere} of ${P.movements} movements), ${inh} inherited, ${none} without; ${homes.size} files listed`);
for (const m of bad) console.log('FAILED ' + m); if (!bad.length) console.log('ok'); process.exit(bad.length ? 1 : 0);
