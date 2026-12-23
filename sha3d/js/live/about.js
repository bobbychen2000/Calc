// About panel and the always-visible credit line for SHA Live 3D (replaces sfo3d@e3218d6 js/live/about.js; P2e owns it).
// All notices in one place: what is observed and what is inferred, the statement that Hongqiao traffic is simulated /
// inferred, and every source and licence notice (OSM ODbL, adsb.lol ODbL, Copernicus Sentinel and DEM, Umbra CC BY 4.0,
// ESA WorldCover CC BY 4.0, VRS standing data CC0, Mictronics ODC-By, NOAA/NWS METAR, the AIP (mirror) short-facts notice,
// the CAAC MH 5001-2021 cited parameters, the aircraft-model licences, the airline trademark notice). Wording follows
// docs/phase1/*.md (sources_sim.md s.3.1, standards_refs.md, observed_elsewhere.md attribution), docs/PLAN.md s.2 and
// sfo3d docs/ATTRIBUTION_models.md. Other packages may append their own section (e.g. terminals: buildings); the shell
// (js/live/shell.js) moves the tail (Not included, Controls, closing notice) to the end after they did.
// Phase 3 (P3-D): while the simulated traffic runs, js/live/traffic.js calls trafficAbout(el, info): the lead statement and the
// mode line then say what is on the screen, and a "Simulated traffic" section (design s.6.1, s.8) is added. Without traffic
// (?traffic=0, the switch in Settings) js/live/shell.js calls trafficOffAbout(el, text) instead. The version for Claude
// (window.SHA_ARTIFACT, tools/live/build_artifact.mjs) has neither relay nor web fonts, so it does not name them.
import { SHA_LIVERY_COVER as LC } from '../../data/liveries/brands.js';
const A = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
const CCBY = A('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0');
const ODBL = A('https://opendatacommons.org/licenses/odbl/1-0/', 'ODbL 1.0');
const ART = typeof window !== 'undefined' && !!window.SHA_ARTIFACT;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** One line about the current mode (also used by the status pill tooltip). */
export function modeLine({ mode, relay, relayInfo, relayWanted, relayError, snapshot, traffic = false }) {
  if (mode === 'live' && relay) {
    const f = (relayInfo && relayInfo.features) || {};
    return `<b>Live</b> through the local relay: ZSSS weather (METAR / TAF) ${f.metar ? 'on' : 'off'}; observed ADS-B (adsb.lol) ${f.adsb ? 'on, at most one request per 180 s' : 'off'}.`;
  }
  if (mode === 'snapshot') {
    const t = snapshot && snapshot.nowUtc ? snapshot.nowUtc.replace('T', ' ').replace(':00Z', 'Z') : '';
    return `<b>Snapshot</b> (static, no network): recorded ZSSS weather at ${esc(t)} (${(snapshot && snapshot.metars || []).length} METARs, ${(snapshot && snapshot.tafs || []).length} TAF), ${traffic ? 'simulated traffic of that day; other days with recorded weather in the time bar' : 'no traffic'}.` +
      (relayWanted ? ` <span class="warn">The relay was requested but did not answer${relayError ? ' (' + esc(relayError) + ')' : ''}.</span>` : '');
  }
  if (traffic) return '<b>Wall clock</b> without a relay: no live weather (clear default, default runway direction), simulated traffic.';
  return '<b>Static scene</b> on the wall clock: no relay, so no live weather (clear default) and no traffic.';
}

/** Phase 3: rewrite the About panel for the running simulation. info: {inputs (SHA_SIM_INPUTS), mode, days: [...], identityDays} */
export function trafficAbout(el, info = {}) {
  const I = info.inputs || {}, P = I.params || {}; const inf = '<span class="srcchip inf">inf</span>', obs = '<span class="srcchip obs">obs</span>';
  const lead = el.querySelector('.note-strong');
  if (lead) lead.innerHTML = `<b>All Hongqiao traffic here is simulated and inferred, not observed.</b> Open ADS-B receivers do not cover Hongqiao:
in three full days of the open adsb.lol archive (8, 10 and 12 November 2026) none of its about 780 daily movements was seen. Every aircraft
is generated from published facts and stated rules and labelled ${inf}. No flight number or registration is invented.${ART ? '' : ` The rare aircraft
seen live near Shanghai (only with the relay's ADS-B option) would be ${obs}.`}`;
  const sec = document.createElement('section'); sec.id = 'about-traffic';
  sec.innerHTML = `
<h4>Simulated traffic</h4>
<ul>
<li><b>Day plan</b> ${inf}: about 800 movements a day (CAAC airport statistics; winter 2026/27 season plan from a news report). The spread over the hours
follows the archived departures and arrivals of the far airports; airlines and types follow the mix seen there. Nobody publishes
Hongqiao's own stand and runway use, so stands, taxi routes, runways, push-backs and times are inferred.</li>
<li><b>What a label says:</b> <i>CES · A321</i> = airline and type only ${inf}. <span class="srcchip pub">published</span> = a flight number from a
published airport schedule of that date (Hong Kong, Taipei Songshan).${ART ? '' : ` <span class="srcchip oe">obs elsewhere</span> = the flight was seen by open ADS-B outside
the Shanghai coverage gap; its time at Hongqiao is inferred (only in a local copy that has the observation files).`}</li>
<li><b>Runway direction</b> ${inf}: the rule below, applied to the reports as they would have arrived (12 min after their receipt, or 20 min after the
observation where the receipt time is not known); after a change, aircraft close to their runway still use the old direction.</li>
<li><b>NOTAMs</b> in force 2026-11-02 07:06Z (summary of that date); later NOTAMs are not known. Used: the night closure of 18L/36R, closed taxiway
links, a closed stand, the first rapid exits.</li>
<li><b>Night:</b> nothing is scheduled between 01:00 and 06:00; parked aircraft are dark, without ground equipment, their bridges docked ${inf}.</li>
<li><b>Overflow:</b> when a terminal side is full, aircraft park on the other side's remote stands; their card says so ${inf}.</li>
<li><b>Pictures:</b> C919 and C909 are drawn with an Airbus A320 and a Bombardier CRJ900 until their own models exist. The airlines
of ${Math.floor(100 * LC.movements / LC.of)} % of the simulated movements of the five days wear their liveries, drawn again from photographs (colours measured there or approximate, lettering in the nearest free
font or our own strokes; no registrations); the rest wear approximate airline colours without titles or plain white ${inf}. The push-back tractor and all ground equipment are ${inf}.
Flaps, slats and spoilers move on the high and ultra quality levels only.</li>
<li>Two devices that show the same plan code, commit code and number of decisions (last line of the note above the list) show the same traffic. This is tested in Chromium and in
Node; agreement with Safari's JavaScript engine (JavaScriptCore) is untested.</li>
<li>Sources of the plan: ${(I.attribution || []).map(esc).join('. ')}. Airlines and routes: Virtual Radar Server standing data (CC0 1.0); aircraft types: Mictronics
aircraft database (ODC-By 1.0).</li>
</ul>`;
  const h = [...el.querySelectorAll('h4')].find(x => /Weather and runway/.test(x.textContent)); if (h) h.before(sec); else el.appendChild(sec);
  const c = [...el.querySelectorAll('h4')].find(x => /Controls/.test(x.textContent)); if (c && c.nextElementSibling) c.nextElementSibling.innerHTML += ' Tap an aircraft, its label or its row for its card, then Follow or Chase. Time keys: space = play / pause, [ ] = slower / faster, L = back to the start mode.';
}
/** the About panel while there is no simulated traffic; text says why (js/live/shell.js offText) */
export function trafficOffAbout(el, text) {
  const lead = el.querySelector('.note-strong'); if (lead) lead.innerHTML = `<b>${esc(text)}</b> The page now shows the airfield and the weather only. The traffic it can show is simulated and inferred, not
observed: open ADS-B receivers do not cover Hongqiao, so every aircraft is generated from published facts and stated rules and labelled <span class="srcchip inf">inf</span>.`;
}

export function aboutHtml(info = {}) {
  const { s2 } = info;
  return `
<h3>About SHA Live 3D</h3>
<p>A 3-D model of <b>Shanghai Hongqiao International Airport</b> (ZSSS / SHA), built from open data. Times are Beijing time (UTC+8).</p>
<p class="note-strong"><b>Hongqiao traffic is simulated and inferred, not observed.</b> Open ADS-B receivers do not cover Hongqiao:
in three full days of the open adsb.lol archive (8, 10 and 12 November 2026) none of its about 780 daily movements was seen. Every
aircraft is generated from published facts and stated rules and labelled <span class="srcchip inf">inf</span>.</p>
<p class="mode" id="about-mode">${modeLine(info)}</p>

<h4>Observed and inferred</h4>
<ul>
<li><span class="srcchip obs">obs</span> <b>Observed:</b> seen in a source or measured by us: runway, taxiway, apron, stand and building
outlines mapped in OpenStreetMap; runway ends and jet bridges seen on Sentinel-2 and Umbra radar images; runway dimensions,
displaced thresholds and surfaces from the AIP (mirror); the ZSSS weather reports; ADS-B positions.</li>
<li><span class="srcchip inf">inf</span> <b>Inferred:</b> made by a stated rule or a default: pavement widths and shoulders, which
surfaces are concrete, stand size classes without image evidence, jet-bridge models and rest poses, painted markings and
signs (CAAC dimensions, placement from the map: ZSSS paint is not surveyed), building heights and forms, the control-tower
form, the runway direction in use, and all traffic.</li>
<li>Labels and lists carry the chips; the legend at the bottom of the screen lists each layer.</li>
</ul>

<h4>Weather and runway in use</h4>
<ul>
<li>ZSSS METARs are decoded from their raw text: wind in m/s, visibility in metres, QNH in hPa. The trend part (NOSIG,
BECMG, TEMPO) is a forecast and is never drawn as the current sky.</li>
<li>Rain, snow and thunderstorms are not drawn; the weather line names them, in the report's letters (-RA = light rain, BR = mist).</li>
<li>The runway direction is <span class="srcchip inf">inf</span>: the AIP (mirror) names no preferred direction. The default rule turns
the runways after two reports with more than 1.5 m/s tail wind, or one with more than 4 m/s (agreement with the runway named in
ZSSS reports 2023-2026: 86 % in sample, 78 % out of sample); the fallback is "always into the wind" (80.5 %), selectable in
Settings. Arrivals use 18L/36R and departures 18R/36L (AIP (mirror) AD 2.20).</li>
</ul>

<h4>Sources and licences</h4>
<ul class="src">
<li>Airport geometry, stands, taxiways, buildings, roads, rail and water © ${A('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors')},
available under the Open Database License (${ODBL}). Our data files are Derivative Databases under the same licence.</li>
<li>Contains modified Copernicus Sentinel data 2023-2026 (runway-end and stand measurements${s2 ? ', ground colour' : ''}).</li>
<li>Building-height measurements: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space
GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved (Copernicus DEM GLO-30, modified).</li>
<li>Umbra Lab, Inc., Umbra SAR Open Data, ${CCBY}, modified (runway ends, stands, jet bridges, heights).</li>
<li>Land cover beyond the detailed area: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021)
processed by ESA WorldCover consortium, ${CCBY}.</li>
<li>Aircraft positions, live and archived: contains information from ${A('https://adsb.lol', 'ADSB.lol')}, made available under the
${ODBL}. ${ART ? '' : `Live positions only when the local relay runs with its adsb.lol option, and only ADS-B (adsb_icao) records count as
observed. `}Coverage statistics from the adsb.lol archive.</li>
<li>Routes and airline / aircraft-type names: ${A('https://github.com/vradarserver/standing-data', 'Virtual Radar Server standing data')} (CC0 1.0).</li>
<li>Aircraft registrations and types: ${A('https://www.mictronics.de/aircraft-database/', 'Mictronics aircraft database')},
Open Data Commons Attribution License (ODC-By 1.0).</li>
<li>Weather: NOAA/NWS Aviation Weather Center (${A('https://aviationweather.gov', 'aviationweather.gov')}) data, and the Iowa
Environmental Mesonet, Iowa State University (archive). The ZSSS reports are issued by the CAAC aviation meteorological
service. Not official NOAA material.</li>
<li>Runway, stand and procedure facts: AIP China AD 2 ZSSS (CAAC), EFF 2026-07-08, read in an unofficial mirror copy
("AIP (mirror)") and used as reference only. Only short facts are cited, no AIP list is reproduced, and they may be out of
date. These facts are not covered by the ODbL.</li>
<li>Marking, sign and stand-sign dimensions: CAAC MH 5001-2021 Aerodrome technical standards (with amendments 1-4), cited
parameters with their clause numbers; © CAAC, not reproduced. Their presence and placement at ZSSS are inferred.</li>
<li>Aircraft models: FlightGear aircraft (FGMEMBERS, GPL-2.0 or later) via FlightAirMap-3dmodels; Boeing 737-800, 777-200ER
and 777-300ER from FGMEMBERS / FlightGear (GPL-2.0), converted for SFO Live 3D. The A380 textures may still be under CC BY-NC 3.0
(non-commercial). Corresponding source: the pinned FlightGear repositories and SFO Live 3D's converter.</li>
<li>Livery textures: our own drawings on the surface detail of the FlightGear models, GPL-2.0; reference photographs and fonts are
listed in the project's data/SOURCES_liveries.json.</li>
<li>Airline names, logos and liveries are trademarks of their respective owners. They are re-drawn for a non-commercial
depiction; no endorsement is implied. Aircraft type names are trademarks of their manufacturers.</li>
${ART ? '' : `<li>Fonts: Barlow Semi Condensed and IBM Plex Mono (SIL Open Font License 1.1), when the browser can load them.</li>
`}<li>The licence of every data file: the project's data/SOURCES_*.json.</li>
</ul>

<div class="about-tail">
<h4>Not included</h4>
<ul>
<li>No ATC audio: no lawful, verified source exists for Hongqiao.</li>
<li>No flight-board data of the Shanghai airports, no Google, Baidu or Amap imagery, no OpenSky data.</li>
<li><b>No surveyed airfield lights.</b> The approach, runway, PAPI and taxiway lights, stop bars and guard lights are drawn where
the CAAC standard and the systems named in the AIP (mirror) would put them; their positions, brightness and state are inferred, so a
night view is not a picture of the real airfield at night. The apron glow (also on the aircraft,
vehicles and jet bridges standing on the apron), the floodlight-mast lamps, the lit signs and windows, and the dim night
glow of the roofs, the city blocks and the built-up land around the airport are inferred.</li>
</ul>

<h4>Controls</h4>
<p>Drag to pan · right-drag or two-finger twist / tilt to rotate · scroll or pinch to zoom · tap a stand label for its card ·
search an airline, its code, a type or a stand number in the list. Camera keys: arrows = move, + - = zoom, q e = turn, r f = tilt.
Enter = open a list row, Escape = close a panel or the card.</p>
<p class="dim about-end">Not for navigation or operational use. Not affiliated with or endorsed by CAAC, the Shanghai airport
authority, any airline or any data provider.</p>
</div>`;
}
// always-visible credit line (short; the About panel has the full notices)
export function attribHtml() {
  return `© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors (ODbL) · Contains modified Copernicus Sentinel data · Umbra Open Data (CC BY 4.0) · <a href="#" data-about>About &amp; licences</a>`;
}
