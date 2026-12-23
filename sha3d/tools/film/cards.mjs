// SHA Live 3D film: the words of the film - title, shot labels, the small clock line, end card - as transparent pictures and cards.json, which assemble.py reads.
//   node tools/film/cards.mjs <shots.json> --out <dir> [--size 1920x1080] [--rows <dir of the recorder>] [--clock auto|all|labels|none] [--list]
//     --rows    takes local time and speed of every frame from the recorder's .jsonl files (what was drawn); without them: from the clock keys of the shot list and
//               the simulator's events (hero.mjs), which is the same clock
//     --clock   shots without a label get the small line alone: auto = when the speed of the clock changes its kind (real time, slow motion, fast motion, time-lapse) and the shot lasts 1.8 s or longer
//     --list    prints the words and draws nothing
// Shot list: shot.label = "Text" or {text, sub, at, for, pos: "bl"|"br"|"tl"|"tr", clock: false}; shot.clockline = true|false; top level `texts` = {title, end} (TEXTS below holds the defaults;
// title: false or end: false leaves one out). Seconds; `at` of a label counts from the start of its shot, `at` of the title from the start of the film.
// This file decides what is written and when; the drawing is in assemble.py (class Card: Pillow, no browser, a few seconds).
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { curve } from './cam.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), SHA3D = path.resolve(HERE, '../..');

export const TEXTS = {
  title: { over: '上海虹桥', big: 'Flagship', small: 'China Eastern 777-300ER · Shanghai Hongqiao', at: 0.5, for: 4 },
  // the credits are those the data ask for (data/SOURCES_*.json, js/live/about.js): OpenStreetMap (ODbL), ESA WorldCover (CC BY 4.0), Copernicus Sentinel, Umbra radar (heights, CC BY 4.0), the model (GPL).
  // Three bars: 26 words above the line are read in about 6 s, the credits are there for a still picture. The length must stay a whole number of bars (2.5 s): the music ends with it
  end: {
    big: 'SHA Live 3D', small: 'Rendered in a browser, without a graphics chip',
    rows: [['Simulated', 'the flight'], ['Real', 'weather and sun of 10 November 2026'], ['Synthesised', 'music and sounds']],
    credit: ['Map © OpenStreetMap contributors · Land cover © ESA WorldCover 2021 (CC BY 4.0)', 'Contains modified Copernicus Sentinel data 2026 · Radar: Umbra (CC BY 4.0)', 'Aircraft model: FlightGear community (GPL-2.0) · Not affiliated with the airline'], for: 7.5,
  },
};

const lerpRate = (v) => (v >= 100 ? +v.toPrecision(1 + (v < 1000 ? 1 : 0)) : v >= 10 ? (Math.abs(v / (Math.round(v / 5) * 5) - 1) < 0.07 ? Math.round(v / 5) * 5 : Math.round(v)) : Math.abs(v - Math.round(v)) < 0.17 ? Math.round(v) : +v.toFixed(1));
/** simulated seconds per film second -> words; '' when the clock runs in real time (within 15 %) */
export const rateClass = (m) => (m < 0.87 ? 'slow motion' : m <= 1.15 ? '' : m < 6 ? 'fast motion' : 'time-lapse');
export function rateWords(lo, hi, mean) {
  const c = rateClass(mean); if (!c || hi / Math.max(1e-6, lo) > 1.7) return c;                      // a ramp gets the word without a number
  if (mean < 0.87) { const n = 1 / mean, k = Math.round(n); return k >= 2 && Math.abs(n / k - 1) < 0.13 ? `slow motion 1/${k}` : `slow motion ${mean.toFixed(1)}×`; }
  return `${c} ×${lerpRate(mean)}`;
}

/** local time (UTC+8) and speed of every frame of a shot */
function clockOf(shot, frames, fps, rows, events) {
  const T = [], R = [];
  if (rows) { let n = 0; for (const d of fs.existsSync(rows) ? fs.readdirSync(rows, { recursive: true }) : []) if (path.basename(String(d)).startsWith(shot.id + '.') && String(d).endsWith('.jsonl')) for (const l of fs.readFileSync(path.join(rows, String(d)), 'utf8').split('\n')) if (l) { const r = JSON.parse(l); const f = Math.round(r.t * fps); if (T[f] === undefined) n++; T[f] = r.local.slice(0, 5); R[f] = r.rate; } if (n >= frames) return { T, R, src: 'drawn' }; }
  const ev = events && events[shot.clock && shot.clock.ev], k = shot.clock && shot.clock.keys; if (!k) return null; const c = curve(k.map(q => +q[0]), k.map(q => +q[1]));
  for (let i = 0; i < frames; i++) { const t = i / fps; T[i] = ev ? new Date(ev + c.at(t) * 1000 + 288e5).toISOString().slice(11, 16) : ''; R[i] = k.length > 1 ? c.slope(t) : 1; } return { T, R, src: ev ? 'planned' : 'no time' };
}

/** what is written on which shot */
export function plan(list, { rows = null, events = null, clock = 'auto' } = {}) {
  const fps = (list.film && list.film.fps) || 24, out = [], warn = [], T = list.texts || {}, title = T.title === false ? null : { ...TEXTS.title, ...T.title }, end = T.end === false ? null : { ...TEXTS.end, ...T.end }; let at = 0, said = '';
  for (const s of list.shots) {
    const frames = Math.round(s.dur * fps), L = typeof s.label === 'string' ? { text: s.label } : s.label || null, C = clockOf(s, frames, fps, rows, events), o = { shot: s.id, film_at: at / fps, dur: frames / fps }; at += frames;
    o.at = L && L.at != null ? +L.at : Math.min(0.4, o.dur * 0.15); o.for = Math.min(L && L.for ? +L.for : Math.max(2.4, Math.min(3.2, o.dur - o.at - 0.2)), o.dur - o.at); o.pos = (L && L.pos) || 'bl'; o.text = (L && L.text) || '';
    const a = Math.round(o.at * fps), b = Math.max(a + 1, Math.min(frames, Math.round((o.at + o.for) * fps))), Rw = C ? C.R.slice(a, b) : [1], Tw = C ? C.T.slice(a, b) : [], mean = Rw.reduce((x, y) => x + y, 0) / Rw.length, words = rateWords(Math.min(...Rw), Math.max(...Rw), mean), cls = rateClass(mean), news = cls !== said; o.rate = words; o.src = C && C.src;
    if (!cls) said = '';
    const line = s.clockline != null ? s.clockline : clock === 'all' || (clock === 'auto' && words && news && o.dur >= 1.8); if (!L && (!line || clock === 'none')) continue; if (L && !L.text && !L.sub) continue;
    if (title && o.film_at + o.at < title.at + title.for + 0.3 && o.pos === (title.pos || 'bl')) {     // the title stands there: the label waits or stays away
      const w = title.at + title.for + 0.3 - o.film_at; if (!o.text || o.dur - w < 1.6) { if (o.text) warn.push(`${s.id}: no room beside the title, label left out`); continue; } o.for = Math.min(o.for, o.dur - w); o.at = w;
    }
    const show = clock !== 'none' && !(L && L.clock === false) && Tw.some(Boolean); o.time = show ? Tw[0] : ''; o.running = show && new Set(Tw).size > 1 ? Tw : null; o.sub = L && L.sub != null ? L.sub : clock === 'none' || (L && L.clock === false) ? '' : words;
    if (o.text && o.for < 1.6) warn.push(`${s.id}: the label stands only ${o.for.toFixed(2)} s`); if (o.text.split(/\s+/).length > 7) warn.push(`${s.id}: more than 7 words`); if (o.text || o.sub || o.time) { out.push(o); if (o.sub === words) said = cls; }
  }
  return { labels: out, title, end, warn, seconds: at / fps };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const o = { _: [] }, A = process.argv.slice(2); for (let i = 0; i < A.length; i++) { if (!A[i].startsWith('--')) { o._.push(A[i]); continue; } const k = A[i].slice(2); o[k] = A[i + 1] !== undefined && !A[i + 1].startsWith('--') ? A[++i] : true; }
  if (!o._[0]) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); process.exit(2); }
  const list = JSON.parse(fs.readFileSync(o._[0], 'utf8')); let events = null; try { const { loadFacts } = await import('./hero.mjs'); events = (await loadFacts(SHA3D, list.film || {})).events; } catch (e) { console.log('[cards] no events from the simulator, no local time: ' + e.message); }
  const P = plan(list, { rows: typeof o.rows === 'string' ? o.rows : null, events, clock: o.clock || 'auto' });
  for (const l of P.labels) console.log(`${l.film_at.toFixed(2).padStart(7)}  ${l.shot.padEnd(18)} +${l.at.toFixed(2)} for ${l.for.toFixed(2)}  ${l.pos}  "${l.text}"  ${l.time}${l.running ? ' to ' + l.running.at(-1) : ''}  ${l.sub}  (${l.src})`);
  for (const w of P.warn) console.log('[cards] WARNING ' + w);
  if (!o.list) {
    const out = path.resolve(o.out || 'cards'), [W, H] = String(o.size || (list.film && list.film.size || [1920, 1080]).join('x')).split('x').map(Number); fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'words.json'), JSON.stringify({ size: [W, H], ...P }, null, 1));
    const r = spawnSync('python3', [path.join(HERE, 'assemble.py'), '--draw-cards', out], { stdio: 'inherit' }); if (r.status) process.exit(r.status || 1);
  }
}
