// Caption overlay and end card of the OD3 videos (hwd3d Phase 3, video). DOM drawn over the app's canvas and captured with
// the frame (page.screenshot in tools/video/render.mjs); the app's own UI is hidden by CSS (body.qa + #loading).
// What it shows (D1: type only - no registration, callsign, operator or address, ever; the models' registration panels are
// blank): the type name (the ICAO type designator's family name only: the data carries no model / variant field), the
// airport and runway, the phase line (js/video/provenance.js captionTrack), the scene's local time (PST/PDT from the data
// clock), the provenance of the CURRENT motion (js/video/provenance.js classes obs / inf / rec / nos), the time-lapse factor,
// the METAR in force at the scene time; and an end card with the notices of docs/ATTRIBUTION.md word for word
// (js/live/about.js NOTICES, tags stripped), the sources of the measured airport (js/world/about_airport.js CREDITS) and
// the weather, imagery and model credits.
// Sizes: everything is laid out on a plate of 1920 x 1080 and the plate is scaled to the window, so captions and end card
// take the same share of a picture of any size (V-067).
// The DATE: the METAR's day-time group (ddhhmmZ) and the end card's month name it, the clock gives the time of day to the
// second. Option timeOnly (job `timeOnly: true`) drops both, leaving the time of day only; endDate adds the full date to
// the end card. Which one a published video uses is the owner's decision (docs/phase3_video.md section 9).
import { NOTICES } from '../live/about.js';
import { CREDITS, isNew } from '../world/about_airport.js';
import { ABOUT_SHORT } from '../live/parked.js';

const D1_BAD = [/\bx[0-9a-f]{8}\b/, /\b(?=[0-9a-f]*[a-f])[0-9a-f]{6}\b/, /\bN[1-9][0-9]{0,4}[A-HJ-NP-Z]{0,2}\b/];
// the ICAO type designator's name (ICAO Doc 8643): the pack's records carry the designator (`t`) only, no model or variant
export const TYPE_NAMES = { SF50: 'Cirrus SF50 Vision Jet', PC12: 'Pilatus PC-12' };
// what the drawn model is, and what the data does not say (owner rule: no unverified key assumption)
export const MODEL_NOTES = {
  PC12: 'It is drawn as a PC-12 PRO (NGX airframe), this project\'s own model. Its paint follows photographs of another PC-12 PRO and is not the recorded aircraft\'s. Only the type designator PC12, which covers every PC-12 variant, is used from the data.',
  SF50: 'It is drawn with this project\'s own SF50 model, in a paint scheme of our own invention. Only the type designator SF50 is used from the data, so the production generation is left open.',
};
// what moves on the drawn aircraft and is not in the data (js/live/aircraft.js, rules marked inferred there). The way the SF50's legs fold has no source at all (docs/phase3_sf50.md), and the
// credits of its film have to say so (docs/phase3_models.md section 9, last point; V-016); the PC-12's gear stays down through its film
export const MOTION_NOTES = {
  takeoff: 'When its landing gear and flaps move, and the way the gear folds, are assumed: the data does not tell.',
  landing: 'The positions of its landing gear and flaps are assumed: the data does not tell.',
};
const plain = (h) => String(h).replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// credits added to the ATTRIBUTION notices (each with its source): weather (aviationweather.gov, US Government work; the
// pack's METARs, tools/live/build_replay.py), the ground imagery (word for word the line of the app's About panel,
// js/live/about.js, which carries the undated-overview caveat of docs/ATTRIBUTION.md), the two own models
// (js/aircraft/models/SOURCES.json "own work (this repository); no third-party geometry or texture")
export const EXTRA_CREDITS = [
  'Weather: KHWD METAR from NOAA (NWS Aviation Weather Center / NCEI GHCN-hourly), a U.S. Government work',
  'Ground imagery: USDA NAIP 2024 (USDA Farm Production and Conservation Business Center, Geospatial Enterprise Operations), public domain. The 24 km backdrop beyond the airport is the USDA NAIP image-service mosaic, which includes undated overview imagery.',
];
// the credit of the model that is drawn, and what the other aircraft in view are (js/aircraft/fleet_index.js, js/aircraft/liveries.js, js/aircraft/placeholder.js)
export const OTHERS = ' Other aircraft: own models of common types in generic paint drawn at random, plain stand-ins for the rest.';
export const MODEL_CREDITS = {
  SF50: 'Aircraft model: Cirrus SF50 Vision Jet, built for Hayward Live 3D from published dimensions; own work, invented paint, no logos and no registration.',
  PC12: 'Aircraft model: Pilatus PC-12 PRO (NGX airframe), parametric model of our own PC-12 project; paint after photographs of a real PC-12 PRO, no logos and no registration.',
};

const PLATE = [1920, 1080];   // CSS px of the plate all sizes below are made for
const CSS = `
#vov { position: fixed; left: 0; top: 0; width: ${PLATE[0]}px; height: ${PLATE[1]}px; transform-origin: 0 0; z-index: 50; pointer-events: none; font-family: Inter, 'DejaVu Sans', sans-serif; color: #fff;
  -webkit-font-smoothing: antialiased; }
#vov .vv-scrim-top { position: absolute; left: 0; right: 0; top: 0; height: 250px; background: linear-gradient(180deg, rgba(4,8,14,.58) 0%, rgba(4,8,14,.30) 50%, rgba(4,8,14,0) 100%);
  -webkit-mask-image: linear-gradient(90deg, #000 0%, rgba(0,0,0,.86) 18%, rgba(0,0,0,.42) 36%, rgba(0,0,0,.1) 52%, transparent 66%); mask-image: linear-gradient(90deg, #000 0%, rgba(0,0,0,.86) 18%, rgba(0,0,0,.42) 36%, rgba(0,0,0,.1) 52%, transparent 66%); }   /* behind the title only: over the whole width it turned the sun into a grey dot */
#vov .vv-scrim-bot { position: absolute; left: 0; right: 0; bottom: 0; height: 170px; background: linear-gradient(0deg, rgba(4,8,14,.62) 0%, rgba(4,8,14,.25) 55%, rgba(4,8,14,0) 100%); }
#vov .vv-cap { position: absolute; left: 64px; top: 52px; text-shadow: 0 1px 3px rgba(0,0,0,.55); }
#vov .vv-type { font-size: 50px; font-weight: 650; letter-spacing: -0.01em; line-height: 1.08; }
#vov .vv-where { font-size: 27px; font-weight: 450; opacity: .92; margin-top: 8px; }
#vov .vv-what { font-size: 27px; font-weight: 500; margin: 8px 0 0 -18px; display: inline-flex; gap: 18px; align-items: baseline; padding: 6px 20px 7px 18px; border-radius: 24px; background: rgba(8,12,18,.55); }
#vov .vv-what .vv-ph { color: #ffe9b0; }
#vov .vv-what .vv-tm { opacity: .9; font-weight: 450; font-variant-numeric: tabular-nums; }   /* tnum only here: Inter's tnum also widens the hyphen ('ADS - B') */
#vov .vv-spd { position: absolute; right: 44px; top: 38px; padding: 10px 20px 13px 24px; border-radius: 24px; background: rgba(8,12,18,.55); text-align: right; text-shadow: 0 1px 3px rgba(0,0,0,.55); transition: none; }
#vov .vv-spd .vv-k { font-size: 64px; font-weight: 700; line-height: 1; }
#vov .vv-spd .vv-l { font-size: 21px; opacity: .85; margin-top: 4px; letter-spacing: .04em; text-transform: uppercase; }
#vov .vv-src { position: absolute; left: 64px; bottom: 58px; display: flex; align-items: center; gap: 14px; padding: 10px 20px 10px 16px; border-radius: 28px;
  background: rgba(8,12,18,.62); border: 1px solid rgba(255,255,255,.16); font-size: 24px; font-weight: 520; }
#vov .vv-src .vv-dot { width: 16px; height: 16px; border-radius: 50%; flex: none; }
#vov .vv-src.vv-obs .vv-dot { background: #49d17d; box-shadow: 0 0 0 4px rgba(73,209,125,.22); }
#vov .vv-src.vv-inf .vv-dot { background: #ffb02e; box-shadow: 0 0 0 4px rgba(255,176,46,.24); }
#vov .vv-src.vv-rec .vv-dot { background: #ff7a45; box-shadow: 0 0 0 4px rgba(255,122,69,.26); }
#vov .vv-src.vv-nos .vv-dot { background: #9fb3c8; box-shadow: 0 0 0 4px rgba(159,179,200,.24); }
#vov .vv-src .vv-sub { font-size: 19px; font-weight: 420; opacity: .8; }
#vov .vv-wx { position: absolute; right: 64px; bottom: 62px; font-family: 'JetBrains Mono', 'DejaVu Sans Mono', monospace; font-size: 19px; opacity: .9; text-align: right; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
#vov .vv-credit { position: absolute; right: 64px; bottom: 30px; font-size: 15px; opacity: .72; text-align: right; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
#vov .vv-end { position: absolute; inset: 0; background: #0a0e13; opacity: 0; display: flex; flex-direction: column; justify-content: center; padding: 0 150px; }
#vov .vv-end h1 { font-size: 46px; font-weight: 650; margin: 0 0 10px; letter-spacing: -0.01em; }
#vov .vv-end .vv-sub { font-size: 25px; opacity: .88; margin-bottom: 26px; line-height: 1.35; }
#vov .vv-end .vv-note { font-size: 20px; opacity: .78; margin-bottom: 28px; line-height: 1.4; max-width: 1500px; }
#vov .vv-end h2 { font-size: 21px; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; opacity: .7; margin: 0 0 12px; }
#vov .vv-end ul { margin: 0; padding: 0; list-style: none; font-size: 17px; line-height: 1.42; opacity: .9; max-width: 1620px; }
#vov .vv-end li { margin: 0 0 9px; padding-left: 18px; position: relative; }
#vov .vv-end li::before { content: ''; position: absolute; left: 0; top: .62em; width: 6px; height: 6px; border-radius: 50%; background: #6c8aa8; }
#vov .vv-fade { position: absolute; inset: 0; background: #000; opacity: 0; }
body.qa #loading, #loading { display: none !important; }
`;

export class Overlay {
  /** opts: { type, event: 'takeoff'|'landing', runway, tz, endDate (show the date on the end card), timeOnly (the time of day
   *  only: no METAR day-time group, no month on the end card) } */
  constructor(opts = {}) {
    this.o = { runway: '28L', tz: 'America/Los_Angeles', ...opts };
    const st = document.createElement('style'); st.id = 'vov-css'; st.textContent = CSS; document.head.appendChild(st);
    const el = this.el = document.createElement('div'); el.id = 'vov';
    const name = TYPE_NAMES[this.o.type] || this.o.type || 'Aircraft';
    const ev = this.o.event === 'landing' ? 'Landing' : 'Take-off';
    el.innerHTML = `<div class="vv-scrim-top"></div><div class="vv-scrim-bot"></div>
<div class="vv-cap"><div class="vv-type">${esc(name)}</div><div class="vv-where">Hayward Executive (KHWD) · runway ${esc(this.o.runway)}</div>
<div class="vv-what"><span class="vv-ph"></span><span class="vv-tm"></span></div></div>
<div class="vv-spd"><div class="vv-k"></div><div class="vv-l">time-lapse</div></div>
<div class="vv-src"><span class="vv-dot"></span><span class="vv-t"></span><span class="vv-sub"></span></div>
<div class="vv-wx"></div><div class="vv-credit">Recorded ADS-B: adsb.lol (ODbL) · Map data © OpenStreetMap contributors (ODbL) · USDA NAIP · FAA NASR</div>
<div class="vv-end"><h1>${esc(name)} · ${ev}, runway ${esc(this.o.runway)}</h1>
<div class="vv-sub">Hayward Executive Airport (KHWD), Hayward, California · <span class="vv-day"></span></div>
<div class="vv-note">A real recorded flight: the picture follows the aircraft's own ADS-B reports of position, altitude and speed, received by adsb.lol, shown by aircraft type only: registration, callsign and operator are left out on purpose. Our recording holds about 14 s of each minute. The motion between the reports is interpolated, and stretches marked <i>reconstructed</i> have no report at all: ${this.o.event === 'landing' ? 'the last approach and the touchdown are such a stretch' : 'the take-off roll and the lift-off are such a stretch'}.<span class="vv-nosnote"> <i>No ADS-B signal</i> marks a silence of the aircraft's transponder itself.</span> ${esc(MODEL_NOTES[this.o.type] || '')} ${esc(MOTION_NOTES[this.o.event] || '')} ${esc(ABOUT_SHORT)} Rendered with the Hayward Live 3D WebGL2 renderer.</div>
<h2>Credits</h2><ul>${[...NOTICES.map(plain).map(t => t.replace('are in this repository', 'are in the project\'s public repository').replace(/^Aircraft identity \([^)]*\)/, 'Aircraft type names')), ...(isNew() ? CREDITS : []), ...EXTRA_CREDITS, MODEL_CREDITS[this.o.type] && MODEL_CREDITS[this.o.type] + OTHERS].filter(Boolean).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
<div class="vv-fade"></div>`;
    document.body.appendChild(el);
    this.fit = () => { el.style.transform = `scale(${Math.min(innerWidth / PLATE[0], innerHeight / PLATE[1])})`; }; this.fit(); window.addEventListener('resize', this.fit);
    this.q = (s) => el.querySelector(s);
    this.last = {};
  }
  set(sel, prop, v) { if (this.last[sel + prop] === v) return; this.last[sel + prop] = v; const e = this.q(sel); if (prop === 'text') e.textContent = v; else if (prop === 'cls') e.className = v; else e.style[prop] = v; }
  /** s: { phase, tData (ms), src: 'obs'|'inf'|'rec'|'nos', srcText, srcSub, speed (label or null), metar (raw line or ''), end (0..1), fade (0..1), caption (0..1), nos (false: no caption of this video says 'No ADS-B signal') } */
  update(s) {
    const tz = this.o.tz, d = new Date(s.tData);
    const tm = d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' });
    this.set('.vv-what .vv-ph', 'text', (s.phase || '').replace(/ on the runway (?=\d)/, ' on runway '));   // the app's label is 'Taxiing on the runway' + the end
    this.set('.vv-nosnote', 'display', s.nos === false ? 'none' : '');
    this.set('.vv-what .vv-tm', 'text', tm);
    this.set('.vv-spd', 'opacity', s.speed ? '1' : '0'); this.set('.vv-spd .vv-k', 'text', s.speed || '');
    this.set('.vv-src', 'cls', 'vv-src vv-' + (s.src || 'obs')); this.set('.vv-src .vv-t', 'text', s.srcText || ''); this.set('.vv-src .vv-sub', 'text', s.srcSub || '');
    this.set('.vv-wx', 'text', metarLine(s.metar || '', { timeOnly: this.o.timeOnly }));
    // the date: by default the end card names the month and the METAR its day-time group; endDate adds the full date,
    // timeOnly leaves the time of day only (a date + time + type at one airport can be enough to look the flight up in
    // public ADS-B history: docs/phase3_video.md section 9, an owner decision)
    const month = d.toLocaleDateString('en-US', { timeZone: tz, month: 'long', year: 'numeric' });
    this.set('.vv-end .vv-day', 'text', this.o.endDate && !this.o.timeOnly ? d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ', ' + tm : this.o.timeOnly ? 'recorded ADS-B' : 'recorded ADS-B, ' + month);
    const cap = s.caption == null ? 1 : s.caption;
    for (const k of ['.vv-cap', '.vv-spd', '.vv-src', '.vv-wx', '.vv-credit', '.vv-scrim-top', '.vv-scrim-bot']) if (k !== '.vv-spd') this.set(k, 'opacity', String(cap));
    this.set('.vv-end', 'opacity', String(s.end || 0));
    this.set('.vv-fade', 'opacity', String(s.fade || 0));
    // D1 guard: nothing on screen may look like a track key ('x' + 8 hex in a type-only pack, a 6-hex ICAO address) or a
    // US registration (N-number); the overlay is built from the type name and the app's phase label only, so this never
    // fires unless a label source changes - then the frame is refused rather than captured
    const txt = this.el.textContent;
    if (D1_BAD.some(re => re.test(txt))) throw new Error('overlay: identity-like text on screen (D1)');
  }
  remove() { window.removeEventListener('resize', this.fit); this.el.remove(); const c = document.getElementById('vov-css'); if (c) c.remove(); }
}
/** "METAR KHWD ddhhmmZ dddffKT ... Annnn RMK ..." -> the line without the remarks (RMK and after); timeOnly: also without
 *  the day-time group (ddhhmmZ names the day of the month) */
export const metarLine = (raw, { timeOnly = false } = {}) => {
  if (!raw) return '';
  let s = String(raw).replace(/\s+RMK\b.*$/, '').trim();
  if (timeOnly) s = s.replace(/\s\d{6}Z(?=\s)/, '');
  return s;
};
