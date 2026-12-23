// node tools/film/test_sun.mjs   the sun and the moon of the app against a second source (JPL Horizons, stored in sun_ref.json: no network), at Hongqiao, over the film and over two whole days
import fs from 'node:fs'; import { sunPosition, moonPosition, directionWorld } from '../../js/env/ephemeris.js';
const REF = JSON.parse(fs.readFileSync(new URL('./sun_ref.json', import.meta.url), 'utf8')), DEG = Math.PI / 180, wrap = (a) => ((a % 360) + 540) % 360 - 180; let bad = 0; const ok = (name, c, more) => { if (!c) bad++; console.log(`${c ? 'PASS' : 'FAIL'} ${name}: ${more}`); };
/** largest difference in elevation and along the horizon (deg), as seen in the sky */
const worst = (rows, f) => { let e = 0, a = 0, l = 0; for (const [t, az, el, lit] of rows) { const p = f(new Date(t)); e = Math.max(e, Math.abs(p.elTrue - el)); a = Math.max(a, Math.abs(wrap(p.az - az)) * Math.cos(el * DEG)); if (lit !== undefined) l = Math.max(l, Math.abs(100 * p.illuminatedFraction - lit)); } return { e, a, l }; };
const say = (w, n) => `${n} instants, at most ${w.e.toFixed(4)} deg in height, ${w.a.toFixed(4)} deg sideways (the disc is 0.53 deg wide)`;
{ const w = worst(REF.film, sunPosition); ok('the sun of the film', w.e < 0.01 && w.a < 0.01, say(w, REF.film.length)); }
{ const w = worst(REF.sun, sunPosition); ok('the sun over a day of November and of June', w.e < 0.01 && w.a < 0.01, say(w, REF.sun.length)); }
{ const w = worst(REF.moon, moonPosition); ok('the moon over the same days', w.e < 0.01 && w.a < 0.01 && w.l < 0.3, say(w, REF.moon.length) + `, lit part within ${w.l.toFixed(2)} %`); }
{ let m = 0; for (const [t, az, el] of REF.film) { const d = directionWorld(az, el), h = Math.atan2(d[0], -d[2]) / DEG; m = Math.max(m, Math.abs(wrap(h - az)), Math.abs(Math.asin(d[1]) / DEG - el)); } ok('the direction in the world: x east, y up, z south', m < 1e-6, `${m.toExponential(1)} deg`); }
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
