// SHA Live 3D UI shell (new, P2e: relay / modes / UI shell / About). Registered as the extension 'shell' (order 90: its
// start() runs after the markings / gates / terminals packages, so it can merge what they put into the legend and the
// About panel). It owns:
//   - the status pill and the clock line by mode (app.hooks.status): Live (relay) / Snapshot / Static / Relay offline;
//     the weather text from the raw METAR in the report's units (js/env/wx/metar_zsss.js: m/s, metres, hPa);
//   - the inferred runway mode (tail-wind rule, fallback "into the wind", Settings switch): window.SHA.runwayMode(),
//     SHA.setRunwayRule(rule), window event 'sha:runway' {detail: mode} on every change - for the Phase 3 traffic engine;
//   - relay polls the core does not do: the TAF (every 15 min) and the observed ADS-B list (only when the relay runs with
//     --adsb; the relay itself asks adsb.lol at most once per 180 s): window.SHA.observed;
//   - stand labels (projected every 100 ms, nearest first, overlaps hidden), the stand card, stands in the list search;
//   - the Observed / Inferred legend (default lines + whatever other packages added), the About panel's closing notice.
// Phase 3 (P3-D, docs/phase3/design.md s.6): while the simulated traffic runs (app.traffic, js/live/traffic.js) the pill and
// the clock follow the sim clock, the runway line is the simulator's own R(t) (SHA.sim.runway), the note carries the identity
// line and the plan / commit hashes, the rule switch decides the day again, and an open stand card shows the occupant.
// Without it (?traffic=0, the switch in Settings, ?park=) list, status, legend and About say that it is off (offText).
import { registerExtension } from './ext.js';
import { RELAY, fetchTaf, fetchAdsb } from './relay.js';
import { modeLine, trafficOffAbout } from './about.js';
import { dayShort } from './time_bar.js';
import { isPhone } from './ui.js';
import { decode as decodeZsss, runwayMode, windText, RULES } from '../env/wx/metar_zsss.js';
import { TZ } from '../env/clock.js';
import { STAND_CAM, standCamWedge, standCamClearance, standCamNearList } from './gate_system.js';   // (fix round 2, N1) the stand camera, defined once

const DEG = Math.PI / 180;
const store = { get(k, d) { try { const v = localStorage.getItem('shalive.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('shalive.' + k, JSON.stringify(v)); } catch (e) { } } };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hhmmZ = (ms) => new Date(ms).toISOString().slice(11, 16).replace(':', '') + 'Z';
const localFmt = (ms, opts) => new Date(ms).toLocaleString('en-GB', { timeZone: TZ, ...opts });
const S = { stands: [], byName: new Map(), sel: null, tLab: 0, rwy: null, rule: 'tailwind', observed: null, app: null };

/** what list, status, legend and About say while there is no simulated traffic */
function offText(app) {
  const w = (app.trafficOff || {}).why || '';
  return w === 'park' ? 'Simulated traffic is off while ?park= shows static aircraft.' : /^no /.test(w) ? 'Simulated traffic is not available in this copy.' : 'Simulated traffic is switched off (Settings).';
}

/** Stand records for the UI from data/sha_stands.js (all positions are OSM stop nodes: observed). */
function standRecords(data, hdgVec) {
  const D = data && data.stands; if (!D || !D.stands) return [];
  const remote = new Map((D.remote || []).map(r => [r.name, r])), alt = (window.SHA_GATE_TIMES || {}).alt || {};
  return D.stands.map(s => {
    const br = s.bridges || [];
    const P = s.push || null, shares = s.bridge_status === 'shared' ? alt[s.name] || String(s.name).replace(/\D+$/, '') : null;   // (238A, 259A: a second stop position in front of the bridge of 238, 259)
    return { name: String(s.name), alias: s.alias || [], area: s.area || '', nose: s.nose, at: s.nose.map((v, k) => v + hdgVec(s.hdg)[k] * (((D.class_ref || {})[s.cls] || {}).nose_gear_m || 5) + hdgVec(s.hdg)[k] * AHEAD_M), hdg: Math.round(s.hdg), hdgSrc: 'obs',
      cls: s.cls, clsSrc: s.cls_src === 'obs' ? 'obs' : 'inf', spanMax: s.span_max, contact: !!s.contact, shares,
      bridges: br.length, bridgesObs: br.filter(b => b.src === 'obs').length, osmNode: s.osm && s.osm.node ? String(s.osm.node) : null,
      service: !s.contact && remote.get(String(s.name)) ? remote.get(String(s.name)).service : null,
      push: P ? `${Math.round(P.push_dist_m || 0)} m back along the lead-in line, then onto the apron lane` : null,
      note: `Class ${s.cls_src === 'obs' ? 'from Sentinel-2 parked-aircraft evidence (observed)' : 'by rule from the stand geometry and neighbours (inferred)'}; ` +
        `aircraft park with the nose wheel on the stop node (CAAC MH 5001-2021 6.2.16-7; OSM tagging). Bridges: ${br.length ? br.filter(b => b.src === 'obs').length + ' seen on Umbra SAR, ' + br.filter(b => b.src !== 'obs').length + ' from OSM gate nodes only' : shares ? `none of its own, it uses the bridge of stand ${shares} (inferred)` : 'none (remote stand: bus service inferred)'}.` };
  });
}

/** a closure of the stand by NOTAM on the day shown, as the card says it, or null (t: the instant shown, [a, b): its operating day) */
function closedText(name, t, [a, b]) {
  for (const n of (window.SHA_SIM_INPUTS || {}).notams || []) if (n.kind === 'stand_closed' && String(n.target.stand) === String(name)) for (const [x, y] of n.windows)
    if (x < b && y > a && y > t) return `closed by NOTAM ${x > t ? 'from ' + localFmt(x, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' ' : ''}until ${localFmt(y, { day: 'numeric', month: 'short' })}`;
  return null;
}
/** the live part of an open stand card: who stands there, what the bridge does there, a closure */
function standLive(app, now) {
  const s = S.byName.get(S.sel), TR = app.traffic, st = app.envCore.state; if (!s) return; const t = TR ? TR.t() : st ? st.tEnv : now, t0 = Math.floor((t - 20 * 3600e3) / 864e5) * 864e5 + 20 * 3600e3;   // (the operating day begins at 04:00 local = 20:00Z)
  const i = TR ? TR.standInfo(S.sel) : null; let bridge = null;
  if (i && i.id && s.contact) { const a = TR.tracks.get(i.id), m = a && TR.host.movement(a.mv), N = ((window.SHA_GATE_TIMES || {}).dockN || {})[s.name]; if (m && N && N[m.typeKey] === 0) bridge = 'at rest'; }   // (dockN: how many bridges reach a door of the type there, docs/phase3/gates_time.md)
  app.ui.updateStandLive(i ? { ...i, contact: s.contact, bridge } : null, closedText(s.name, t, [t0, t0 + 864e5]));
}

function legendLines(app) {
  const names = new Set(app.extensions().map(e => e.name));
  const L = [];
  L.push(['airfield', '<b>Airfield:</b> outlines from OpenStreetMap <span class="srcchip obs">obs</span>; widths, shoulders, which surfaces are concrete, slab joints <span class="srcchip inf">inf</span> (unless the AIP (mirror) gives them).']);
  L.push(['stands', '<b>Stand labels:</b> number and stop from OpenStreetMap <span class="srcchip obs">obs</span>; the class letter is green when Sentinel-2 showed a wide-body there <span class="srcchip obs">obs</span>, amber when set by rule <span class="srcchip inf">inf</span>. Dashed: remote stand.']);
  if (names.has('markings')) L.push(['markings', '<b>Markings and signs:</b> CAAC MH 5001-2021 dimensions; presence and placement inferred from the map <span class="srcchip inf">inf</span> (ZSSS paint not surveyed).']);
  if (names.has('terminals')) L.push(['buildings', '<b>Buildings:</b> outlines from OpenStreetMap <span class="srcchip obs">obs</span>; heights, forms, facades, the tower form <span class="srcchip inf">inf</span>. At night, the dim glow on the roofs, the city blocks and the built-up land beyond the detailed area is <span class="srcchip inf">inf</span>.']);
  else L.push(['buildings', '<b>Buildings:</b> outlines from OpenStreetMap <span class="srcchip obs">obs</span>; heights <span class="srcchip inf">inf</span>.']);
  L.push(['weather', `<b>Weather:</b> the ZSSS METAR <span class="srcchip obs">obs</span> (${window.SHA_ARTIFACT ? 'recorded' : 'live via the relay, or recorded in a snapshot'}); the runway direction in use <span class="srcchip inf">inf</span>. Rain, snow and thunderstorms are not drawn; the weather line names them.`]);
  L.push(['traffic', app.traffic ? '<b>Traffic:</b> simulated from a day plan <span class="srcchip inf">inf</span>: every position, stand, taxi route and runway is inferred. <span class="srcchip pub">published</span>: flight number from a published airport schedule (Hong Kong, Taipei Songshan).'
    + (window.SHA_ARTIFACT ? '' : ' <span class="srcchip oe">obs elsewhere</span>: a flight seen by open ADS-B outside the Shanghai coverage gap, its time at Hongqiao inferred; only on days with such records, in a local copy that has them.') + ' No registration is invented.'
    : '<b>Traffic:</b> ' + offText(app)]);
  // (Phase 5, docs/phase5/lights.md) which lamps exist follows the AIP (mirror) and the standard; no lamp has been surveyed
  if (names.has('lights') && app.lights) L.push(['lighting', '<b>Airfield lighting:</b> approach, runway, PAPI and taxiway lights, stop bars. Which systems exist follows the AIP (mirror), their pattern the CAAC standard; every position, brightness and on / off state is <span class="srcchip inf">inf</span>, as are the apron glow (brighter near the masts; it also lights the aircraft, vehicles and jet bridges on the apron), the floodlight-mast lamps, the lit signs, the faint glow on aircraft away from the apron and the patch of light ahead of a taxi or landing light.']);
  else L.push(['lighting', '<b>Airfield lighting:</b> switched off: no runway or taxiway lights, stop bars or approach lights. The apron glow (brighter near the masts; it also lights the aircraft, vehicles and jet bridges on the apron), the floodlight-mast lamps, the lit signs, the faint glow on aircraft away from the apron and the patch of light ahead of a taxi or landing light are <span class="srcchip inf">inf</span>.']);
  return L;
}

function setupLegend(app) {
  const ui = app.ui;
  // keyed lines other packages added before us (P2f: gates' 'gates' line), kept and placed after the stand-label line;
  // raw html another package may have put into the body without addLegendLine is kept as one 'packages' line
  const keep = [...ui.legendLines.entries()];
  const prev = keep.length ? '' : (ui.el.legend.innerHTML || '').replace(/^\s*<b>Observed \/ inferred<\/b>(<br>)?/, '').trim();
  ui.setLegend('');
  for (const [k, h] of legendLines(app)) { ui.addLegendLine(k, h); if (k === 'stands') for (const [k2, h2] of keep) ui.addLegendLine(k2, h2); }
  if (prev) ui.addLegendLine('packages', prev);
  const q = new URLSearchParams(location.search).get('legend');
  ui.openLegend(q === '1' ? true : q === '0' ? false : !!store.get('legend', false));
  document.getElementById('lg-h').addEventListener('click', () => store.set('legend', !ui.el.legend.hidden));
}

function rwyText(m) {
  if (!m) return '';
  const r = m.report;
  const arr = m.arr.length ? 'arr ' + m.arr.join(' ') : 'no arrivals', dep = m.dep.length ? 'dep ' + m.dep.join(' ') : 'no departures';
  return `Runway in use (inferred): ${m.flow} flow · ${arr} · ${dep}` + (r ? ` · ${m.rule === 'intowind' ? 'into-the-wind rule' : 'tail-wind rule'}` : ' · no METAR: default direction');
}

function noteUpdate(app) {
  const t = [S.wxLine, S.rwyLine, S.dayLine].filter(Boolean).join('\n'), m = S.rwy, w = (k, L) => (L.length ? k + ' ' + L.join(' ') : 'no ' + k);
  app.ui.setNote(t, [S.wxShort || 'No weather report', m ? w('landing', m.arr) + ', ' + w('take-off', m.dep) : ''].filter(Boolean).join(' · '));
}
// (Phase 3) the simulator's runway state at the shown instant: report latency, start anchor, NOTAM closures (design s.6.1)
function rwyTextSim(m) {
  const arr = m.arr.length ? 'arr ' + m.arr.join(' ') : 'no arrivals', dep = m.dep.length ? 'dep ' + m.dep.join(' ') : 'no departures'; const r = m.report && /\b(\d{6})Z\b/.exec(m.report.raw || '');
  return `Runway in use (inferred): ${m.flow} flow · ${arr} · ${dep}${m.closed && m.closed.length ? ' · closed (NOTAM): ' + m.closed.join(' ') : ''}${r ? ` · ${m.rule === 'intowind' ? 'into-the-wind rule' : 'tail-wind rule'}, METAR ${r[1].slice(2)}Z` : ' · no METAR: default direction'}`;
}
const hash6 = (h) => String(h || '').slice(0, 6);
function trafficLines(app) {
  const m = app.traffic.runway(), h = app.traffic.hashes(); if (!m) { S.dayLine = ''; return false; }
  const key = [m.dir, m.arr.join(), m.dep.join(), m.rule, m.closed && m.closed.join(), m.report && m.report.raw].join('|');
  if (S.rwyKey !== key) { const changed = !S.rwy || S.rwy.dir !== m.dir; S.rwy = m; S.rwyKey = key; S.rwyLine = rwyTextSim(m); if (changed) { try { window.dispatchEvent(new CustomEvent('sha:runway', { detail: m })); } catch (e) { } } }
  S.dayLine = `${app.traffic.dayLine()}${h ? `\nplan ${hash6(h.plan)} · commit ${hash6(h.commit)} (${h.n} decisions)` : ''}`;
  return true;
}
function computeRunway(app, force) {
  if (app.traffic) { if (force) S.rwyKey = null; if (trafficLines(app)) noteUpdate(app); return; }
  const E = app.envCore; const st = E.state; if (!st) return;
  const m = runwayMode(E.reports || [], { rule: S.rule, tMs: st.tEnv });
  const key = m.dir + m.arr.join() + m.dep.join() + (m.report ? m.report.raw : '') + S.rule;
  if (!force && S.rwy && S.rwyKey === key) return;
  const changed = !S.rwy || S.rwy.dir !== m.dir;
  S.rwy = m; S.rwyKey = key;
  S.rwyLine = rwyText(m); noteUpdate(app);
  if (changed || force) { try { window.dispatchEvent(new CustomEvent('sha:runway', { detail: m })); } catch (e) { } }
}

const WX = { DZ: 'drizzle', RA: 'rain', SN: 'snow', SG: 'snow grains', IC: 'ice crystals', PL: 'ice pellets', GR: 'hail', GS: 'small hail', UP: 'precipitation', BR: 'mist', FG: 'fog', FU: 'smoke', VA: 'volcanic ash', DU: 'dust', SA: 'sand', HZ: 'haze', PO: 'dust whirls', SQ: 'squalls', FC: 'funnel cloud', SS: 'sandstorm', DS: 'dust storm' },
  WXD = { MI: 'shallow', PR: 'partial', BC: 'patches of', DR: 'drifting', BL: 'blowing', FZ: 'freezing' }, SKY = { FEW: 'few clouds', SCT: 'scattered clouds', BKN: 'cloudy', OVC: 'overcast', VV: 'sky hidden' };
/** the report in plain words for one line: wind, weather (or low visibility, or the thickest cloud layer) */
function plainWx(d) {
  const one = (g) => { const p = g.phenomena.map(k => WX[k] || k).join(' and '), t = g.descriptor === 'TS' ? 'thunderstorm' + (p && ' with ' + p) : g.descriptor === 'SH' ? (p ? p + ' ' : '') + 'showers' : [WXD[g.descriptor], p].filter(Boolean).join(' '); return g.intensity === 'light' || g.intensity === 'heavy' ? g.intensity + ' ' + t : g.intensity === 'vicinity' ? t + ' nearby' : t; };
  const w = (d.wx || []).filter(g => g.phenomena).map(one).join(', '), low = d.vis_m != null && d.vis_m < 5000 ? `visibility ${d.vis_m < 1000 ? d.vis_m + ' m' : +(d.vis_m / 1000).toFixed(1) + ' km'}` : '', c = (d.sky || []).map(s => s.cover).filter(k => SKY[k]).sort((a, b) => Object.keys(SKY).indexOf(b) - Object.keys(SKY).indexOf(a))[0];
  return ['Wind ' + windText(d.wind), w || low || (c ? SKY[c] : 'good visibility')].join(' · ');
}

// (Phase 3, design s.6.2) pill texts by the sim clock's mode; every title says that the traffic is simulated
function trafficStatus(app, TR, M, st, mi, cfg) {
  const ui = app.ui, C = TR.clock, t = TR.t(), day = TR.day(); const d = day ? dayShort(day) : ''; const SIM = 'Every aircraft is simulated from a day plan (inferred); open ADS-B does not cover Hongqiao.';
  const met = M ? 'METAR ' + (M.raw.split(' ').find(x => /^\d{6}Z$/.test(x)) || '').slice(2) : 'no METAR'; const noMetar = cfg.relayInfo && cfg.relayInfo.features && cfg.relayInfo.features.metar === false;
  if (C.mode === 'live') {
    const obs = S.observed && S.observed.enabled ? ` · ${S.observed.ac.length} observed` : '';
    if (cfg.relay && M) ui.setStatus({ state: 'live', text: 'Live weather', more: ' · simulated traffic', sub: met + obs, title: `${SIM} Weather: ZSSS METAR / TAF through the local relay${S.observed && S.observed.enabled ? '; observed ADS-B on (adsb.lol, at most one request per 180 s)' : '; observed ADS-B off'}.` });
    else if (cfg.relay) ui.setStatus({ state: 'wait', text: 'No live weather', more: ' · simulated traffic', sub: (noMetar ? 'relay without METAR' : 'no METAR yet') + obs, title: `${SIM} ${noMetar ? 'The relay runs without METARs' : 'The relay has no ZSSS METAR yet'}: clear default weather and default runway direction.` });
    else ui.setStatus({ state: 'wait', text: 'No live weather', more: ' · simulated traffic', sub: 'no relay', title: `${SIM} No relay: clear default weather and default runway direction.` });
  } else if (C.mode === 'snapshot') {
    ui.setStatus({ state: mi.relayWanted && !cfg.relay ? 'err' : 'snap', text: 'Snapshot', more: C.speed ? ` ▶ ×${C.speed}` : ' · ' + d, sub: 'simulated traffic' + (mi.relayWanted && !cfg.relay ? ' · relay offline' : ''),
      title: `${SIM} Snapshot: recorded ZSSS weather of ${d}, no network.` + (mi.relayWanted && !cfg.relay ? ' The relay was requested (?relay=1) but did not answer' + (mi.relayError ? ' (' + mi.relayError + ')' : '') + '.' : '') });
  } else ui.setStatus({ state: 'snap', text: 'Replay', more: ` ${C.speed ? '×' + C.speed : 'paused'} · ${d}`, sub: 'simulated traffic' + (TR.recordedDay() ? '' : ' · no recorded weather'),
    title: `${SIM} ${TR.recordedDay() ? `Replay of ${d} with that day's recorded ZSSS weather.` : `No ZSSS weather is recorded for ${d}: clear default sky and default runway direction.`}` });
  ui.el.status.dataset.sim = '1';
}

function status(app, now) {
  const ui = app.ui, cfg = app.cfg || {}, mi = cfg.modeInfo || {}, st = app.envCore.state;
  const M = app.envCore.summary();
  const TR = app.traffic || null; const tShown = TR ? TR.t() : cfg.mode === 'snapshot' && st ? st.tEnv : now;
  if (TR) trafficStatus(app, TR, M, st, mi, cfg);
  else if (cfg.mode === 'live' && cfg.relay) {
    const age = M && st && st.wx && st.wx.ageMin != null ? Math.round(st.wx.ageMin) : null;
    const obs = S.observed && S.observed.enabled ? ` · ${S.observed.ac.length} observed` : '';
    ui.setStatus({ state: 'live', text: 'Live weather', sub: (M ? 'METAR ' + M.raw.split(' ').find(t => /^\d{6}Z$/.test(t))?.slice(2) : 'no METAR yet') + obs,
      title: `Live through the local relay: ZSSS METAR / TAF${age != null ? ' (latest report ' + age + ' min old)' : ''}; ${S.observed && S.observed.enabled ? 'observed ADS-B on (adsb.lol, at most one request per 180 s)' : 'observed ADS-B off'}. ${offText(app)}` });
  } else if (cfg.mode === 'snapshot') {
    const t = cfg.snapshot ? cfg.snapshot.now : now;
    const sub = localFmt(t, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    if (mi.relayWanted) ui.setStatus({ state: 'err', text: 'Relay offline', sub: 'snapshot ' + sub, title: 'The relay was requested (?relay=1) but did not answer' + (mi.relayError ? ' (' + mi.relayError + ')' : '') + ': showing the recorded snapshot instead. ' + offText(app) });
    else ui.setStatus({ state: 'snap', text: 'Snapshot · ' + localFmt(t, { day: 'numeric', month: 'short' }), sub: localFmt(t, { hour: '2-digit', minute: '2-digit' }) + ' UTC+8', title: 'Snapshot: recorded ZSSS weather at ' + (cfg.snapshot ? cfg.snapshot.nowUtc : '') + ' (no network). ' + offText(app) });
  } else {
    ui.setStatus({ state: 'wait', text: 'Static scene', sub: 'no relay', title: 'No relay: no live weather (clear default). ' + offText(app) + ' Start sha_live_server.py for live ZSSS weather.' });
  }
  // clock line: Beijing time, labelled UTC+8 (fix round 1, review L8: 'CST' is also US Central time) + weather in the report's own units
  let wx = ''; S.wxShort = '';
  if (M && M.raw) {
    const d = decodeZsss(M.raw);
    const vis = d.cavok ? 'CAVOK' : d.vis_m != null ? (d.vis_ge ? '≥10 km' : d.vis_m >= 5000 ? (d.vis_m / 1000).toFixed(0) + ' km' : d.vis_m + ' m') : '';
    const sky = d.cavok ? '' : (d.sky || []).filter(s => s.base_ft != null).map(s => s.cover + String(s.base_ft / 100).padStart(3, '0') + (s.type || '')).join(' ');
    const now = (d.wx || []).map(g => g.raw).join(' '); S.wxShort = plainWx(d);   // (the present weather as reported: it is not drawn)
    wx = [windText(d.wind), vis, now, sky, d.qnh_hpa ? 'Q' + d.qnh_hpa : ''].filter(Boolean).join(' · ');
    const tt = d.day != null ? String(d.hour).padStart(2, '0') + String(d.minute).padStart(2, '0') + 'Z' : '';
    const tr = (d.trend || []).map(g => g.kind).join(' ');
    S.wxLine = `${d.type || 'METAR'} ${tt} (observed): ${wx}${d.temp_c != null ? ' · ' + d.temp_c + '/' + d.dew_c + ' °C' : ''}${tr ? ' · trend ' + tr + ' not applied' : ''}`;
  } else S.wxLine = st && st.wx && st.wx.forecast ? 'Weather: TAF forecast (no current METAR)' : 'Weather: no report (clear default sky)';
  if (TR) trafficLines(app);
  noteUpdate(app);
  if (ui.cardKind === 'stand' && S.sel) standLive(app, now);
  ui.setClock(new Date(tShown), wx + app.envCore.clockNote());
  // integration fix round 3: also when a new METAR list arrives (live mode with ?t= keeps tEnv fixed, so the runway line
  // stayed at "no METAR: default direction" until 30 s of wall clock had passed)
  const rep = app.envCore.reports;
  if (!TR && st && (!S.tRwy || now - S.tRwy > 30000 || S.rwyEnvT !== st.tEnv || S.rwyRep !== rep)) { S.tRwy = now; S.rwyEnvT = st.tEnv; S.rwyRep = rep; computeRunway(app, false); }
}

// ------------------------------------------------------------------------------------------------ stand labels
// They hang over the ground ahead of the nose, on the terminal's side, not over the cockpit. A stand with an aircraft on it shows its
// number only when the camera is near: from farther away the row of numbers covered the row of aircraft [inf: distances by eye].
const OCCUPIED_M = 500, AHEAD_M = 5;
function standLabels(app) {
  const R = app.R, C = R.curCam; if (!C || !C.vpNear) return;
  const canvas = R.canvas || document.getElementById('gl'); const W = canvas.clientWidth, H = canvas.clientHeight;
  const vp = C.vpNear, cp = C.pos, G = app.geo.GROUND_Y;
  const maxD = app.rig.mode === 'fp' ? 1800 : Math.max(500, Math.min(2600, 250 + 1.35 * (app.rig.dist || 0))); const items = [];
  if (!(app.rig.mode === 'fp' || (app.rig.dist || 1e9) < 3200)) { app.ui.updateStandLabels([], W, H); return; }
  const occ = app.traffic && app.traffic.state() ? app.traffic.state().stands : null;
  for (const s of S.stands) {
    const x = s.at[0] - cp[0], y = G + 1.5 - cp[1], z = s.at[1] - cp[2], o = occ && occ.get(s.name);
    const dist = Math.hypot(x, y, z); if (dist > (o && o.af && o.state !== 'pushing' ? Math.min(maxD, OCCUPIED_M) : maxD) && s.name !== S.sel) continue;
    const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15]; if (cw < 0.5) continue;
    const sx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / cw, sy = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / cw;
    items.push({ name: s.name, x: (sx * 0.5 + 0.5) * W, y: (0.5 - sy * 0.5) * H, depth: dist, cls: s.cls, clsSrc: s.clsSrc, contact: s.contact, sel: s.name === S.sel ? 1 : 0 });
  }
  app.ui.updateStandLabels(items, W, H);
}
// "Fly to stand": the stand camera (gate_system.js STAND_CAM: ahead-left of the stand, looking back at a point 18 m behind
// the stop node, 24 deg down, 90 m / 120 m for E / EL / F). (fix round 2, review N1) Side +1 (the aircraft's left, the
// bridge side) unless an apron floodlight mast stands in it (gate_system.js standCamPos: projected into the camera, its pole
// passes within STAND_CAM.subjDeg of the image of the class reference parked there and the bridge rotundas / cabs, or
// crosses the centre band in front of the target) and side -1 is clearer. placeMasts keeps side +1 of every contact stand and at least one side of
// every remote stand clear, so side -1 is only taken at remote stands. Uses the stand's exact heading (not the rounded card
// record) and the subject points the mast placement used (SHA.qa.camSubject; without the gates package, the data's).
// (fix round 3, review_visual_fix2.md V2) A side is clear only when no mast is in its near field either (gate_system.js
// standCamNear: the head or the pole above 10 m in the frame at a depth under 55 m (45 m before fix round 4, F3), or the pole within 25 m of the
// camera). Order: side +1 if clear; side -1 if clear; else side +1 if its subject is clear; else the side with the larger
// subject clearance.
function standCam(app, s, side) {
  const D = app.data && app.data.stands; const r = (D && D.stands || []).find(x => String(x.name) === s.name) || s;
  const h = app.geo.hdgVec(r.hdg); let subj = app.qa && typeof app.qa.camSubject === 'function' ? app.qa.camSubject(s.name) : null;   // as the masts were placed
  if (!subj) { const ng = (D && D.class_ref && D.class_ref[r.cls] && D.class_ref[r.cls].nose_gear_m) || 0; const H = STAND_CAM.subjH;   // (no gates package: from the data)
    subj = [{ p: [r.nose[0] + h[0] * ng, r.nose[1] + h[1] * ng], y: H.tip }];
    for (const b of (Array.isArray(r.bridges) ? r.bridges : [])) { if (b.rotunda) subj.push({ p: b.rotunda, y: H.rotunda }); if (b.cab) subj.push({ p: b.cab, y: H.cab }); } }
  return standCamWedge(r.nose, h, r.cls, side, subj);
}
function standCamSides(app, s) {   // per side (+1, -1): {clear: subject clearance (multiples of the margin), near: masts in the near field}
  const M = (app.qa && typeof app.qa.masts === 'function' && (app.qa.masts() || {}).masts) || []; const P = M.map(m => m.p);
  return [1, -1].map(sd => { const W = standCam(app, s, sd); return { side: sd, clear: M.length ? standCamClearance(W, P) : Infinity, near: M.length ? standCamNearList(W, M) : [] }; });
}
function standCamSide(app, s, K = standCamSides(app, s)) {
  const ok = (k) => k.clear >= 1 && !k.near.length;
  if (ok(K[0])) return 1; if (ok(K[1])) return -1; if (K[0].clear >= 1) return 1;
  return K[1].clear > K[0].clear ? -1 : 1;
}
function flyToStand(app, s) {
  const G = app.geo.GROUND_Y; const W = standCam(app, s, standCamSide(app, s));
  app.rig.stopFollow(); app.rig.leaveTower();
  app.rig.flyTo({ target: [W.T[0], G, W.T[1]], dist: W.dist, yaw: Math.atan2(W.o[0], -W.o[1]), pitch: STAND_CAM.pitch * DEG, fov: STAND_CAM.fov * DEG });
  app.ui.root.querySelectorAll('#views [data-view]').forEach(b => b.classList.remove('on'));
  return W.side;
}
function selectStand(app, name, fromLabel = false, fly = false) {
  const s = S.byName.get(String(name)); if (!s) { app.ui.renderStandCard(null); S.sel = null; return false; }
  if (app.traffic) app.traffic.select(null);
  S.sel = s.name; app.ui.renderStandCard(s); standLive(app, Date.now());
  if (fly || !fromLabel) { flyToStand(app, s); if (isPhone()) app.ui.compact(true); }   // phone: keep the stand in view
  if (app.ui.sheet === 'open' && isPhone()) app.ui.setSheet('peek');
  return true;
}

registerExtension({
  name: 'shell', order: 90,
  async start(app) {
    S.app = app; const ui = app.ui, cfg = app.cfg || {};
    S.rule = RULES[store.get('rwyrule', 'tailwind')] ? store.get('rwyrule', 'tailwind') : 'tailwind';
    const sel = ui.root.querySelector('[data-set="rwyrule"]'); if (sel) sel.value = S.rule;
    // stands: labels, card, search
    S.stands = standRecords(app.data, app.geo.hdgVec); S.byName = new Map(S.stands.map(s => [s.name, s]));
    ui.setStands(S.stands);
    ui.onStand = (name, fromLabel, fly) => selectStand(app, name, fromLabel, fly);
    app.shell = { closeStand: () => { if (S.sel) { S.sel = null; ui.renderStandCard(null); } } };
    if (app.traffic) ui.emptyText = 'No aircraft here at this time. All traffic is simulated (inferred). Search a stand number to find it.';
    else ui.emptyText = offText(app) + ' Search a stand number to find it.';
    ui.airlineOf = (q) => { const T = app.traffic, A = T && T.day() ? T.host.airlineOf(q) : null; return A && { ...A, day: dayShort(T.day()) }; };
    // two switches that need data most copies do not have: ADS-B records from the relay; the local tables of flights seen elsewhere (every observed day, js/live/traffic.js repOpts)
    const feat = (cfg.relay && cfg.relayInfo && cfg.relayInfo.features) || {}, need = ((window.SHA_SIM_INPUTS || {}).params || {}).observedDays || [], show = (k, on) => { const e = ui.root.querySelector(`[data-set="${k}"]`); if (e) e.closest('label').hidden = !on; };
    show('others', feat.adsb); show('repflights', !!app.traffic && (!!window.SHA_IDENTITY || (need.length > 0 && Array.isArray(feat.identity) && need.every(d => feat.identity.includes(d)))));
    ui.renderList(true, []);
    // settings: runway rule
    ui.onExtraSetting = (k, v) => { if (k === 'rwyrule' && RULES[v]) { S.rule = v; store.set('rwyrule', v); if (app.traffic) app.traffic.setRule(v); computeRunway(app, true); } };
    // legend and About (the closing notice after the other packages' sections; the mode line refreshed)
    setupLegend(app);
    const ab = ui.el.about; const tail = ab.querySelector('.about-tail'); if (tail) ab.appendChild(tail);
    if (!app.traffic) trafficOffAbout(ab, offText(app));
    const ml = ab.querySelector('#about-mode'); if (ml && cfg.modeInfo) ml.innerHTML = modeLine({ ...cfg.modeInfo, traffic: !!app.traffic });
    ui.el.attrib.addEventListener('click', e => { if (e.target.closest('[data-about]')) { e.preventDefault(); ui.toggle(ui.el.about); } });
    // status / clock / runway
    app.hooks.status = (now) => status(app, now);
    computeRunway(app, true); status(app, Date.now());
    // relay polls beyond the core's METAR poll
    if (cfg.relay) {
      const f = (cfg.relayInfo && cfg.relayInfo.features) || {};
      if (f.taf) { const taf = async () => { const t = await fetchTaf(); if (t && t.rawTAF) { app.envCore.setTaf(t.rawTAF); app.applyEnv(Date.now(), true); } }; taf(); setInterval(taf, RELAY.tafPollMs); }
      if (f.adsb) {
        const ob = async () => { const j = await fetchAdsb(); if (j) { S.observed = { enabled: !!j.enabled, ac: (j.ac || []).filter(a => a.src === 'obs'), fetched: j.fetched_utc, excluded: j.excluded || {}, next: j.next_request_in_s }; app.observed = S.observed; show('others', S.observed.enabled); } };
        ob(); setInterval(ob, RELAY.adsbPollMs);
      }
    }
    // API for the traffic phase and QA
    app.runwayMode = () => S.rwy; window.SHA.runwayMode = app.runwayMode;
    app.setRunwayRule = (r) => { if (!RULES[r]) return false; S.rule = r; store.set('rwyrule', r); if (sel) sel.value = r; if (app.traffic) app.traffic.setRule(r); computeRunway(app, true); return true; };
    Object.assign(app.qa, {
      selectStand: (n, fly = true) => selectStand(app, n, !fly, fly),
      closeCard: () => { S.sel = null; ui.renderStandCard(null); return true; },
      standCam: (n) => { const s = S.byName.get(String(n)); if (!s) return null; const K = standCamSides(app, s);   // (fix round 2, N1) the "Fly to stand" side; (fix round 3, V2) near: masts in the near field per side
        return { stand: s.name, side: standCamSide(app, s, K), clear: K.map(k => +Math.min(999, k.clear).toFixed(2)), near: K.map(k => k.near), subjDeg: STAND_CAM.subjDeg, centreDeg: STAND_CAM.centreDeg,
          nearDepth: STAND_CAM.nearDepth, nearDist: STAND_CAM.nearDist, src: STAND_CAM.src }; },
      openAbout: (on = true) => { ui.openPop(ui.el.about, on); return true; },
      openSettings: (on = true) => { ui.openPop(ui.el.settings, on); return true; },
      openLegend: (on = true) => { ui.openLegend(on); return true; },
      sheet: (s) => { ui.setSheet(s); return true; },
      search: (q) => { ui.el.search.value = q; ui.el.search.dispatchEvent(new Event('input')); return true; },
      standLabels: () => [...ui.standLabels.values()].filter(e => e.style.display !== 'none').map(e => e.dataset.stand),
      runway: () => S.rwy, mode: () => ({ mode: cfg.mode, relay: !!cfg.relay, features: cfg.relayInfo && cfg.relayInfo.features || null, snapshot: cfg.snapshot ? cfg.snapshot.nowUtc : null }),
    });
  },
  frame(t, app) {
    const now = performance.now(); if (now - S.tLab > 100) { S.tLab = now; try { standLabels(app); } catch (e) { } }
    return [];
  },
});
