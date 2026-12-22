// forked from sfo3d@e3218d6 js/env/app_env.js
// App-side environment adapter (docs/research/environment_spec.md §3, §9.1 item 1, §11): owns the data clock, the
// METAR/SPECI/TAF reports and the current EnvState for js/live/app.js, which feeds BOTH renderers (the WebGL2
// js/renderer.js and, under live3.html, the three.js r186 js/three/renderer3.js) from it. Also the QA overlays:
// ?qa=env (EnvState HUD with tags, the METAR in use, its age and the open-question defaults) and ?qa=prov (airfield
// fixtures tinted by provenance: pub/obs green, std blue, inf orange, NV red, spec §11.4).
// Inputs by mode: snapshot / artifact = SNAPSHOT_METAR (3 reports) + SNAPSHOT_METARS (24 h before, IEM) selected by data clock, TAF = SNAPSHOT_TAFS; live / replay = the relay's
// /api/metar?format=json list (polled every 60 s) and /api/taf; ?wx=<preset> / ?metar=<raw> / ?t= / ?rwy= overrides.
import { DataClock, parseEnvQuery } from './clock.js';
import { buildEnvState, envHudLines, OPEN_QUESTION_SHORT } from './state.js';
import { metarSummary, splitReports, decodeMetar } from './wx/metar.js';
import { presetById, presetRunway, SNAPSHOT_TAF, SNAPSHOT_METARS, snapshotTafAt } from './presets.js';

export class AppEnv {
  /** opts: {mode: 'live'|'snapshot', relayInfo, snapshotNow, snapshotMetar (text), search (location.search), groundY} */
  constructor(opts = {}) {
    this.q = parseEnvQuery(opts.search || '');
    this.qa = this.q.qa;
    this.preset = this.q.wx ? presetById(this.q.wx) : null;
    const replay = opts.relayInfo && opts.relayInfo.features && opts.relayInfo.features.replay;
    const override = { t: this.q.t != null ? this.q.t : this.preset ? Date.parse(this.preset.time_utc) : null };
    this.clock = new DataClock({ mode: opts.mode, replay: replay || null, snapshotNow: opts.snapshotNow, override });
    if (opts.relayInfo && opts.relayInfo.dataNow) this.clock.setDataNow(opts.relayInfo.dataNow, Date.now());
    this.groundY = opts.groundY ?? 3;
    this.forced = !!(this.preset || this.q.metar);              // a fixed report: always the current one
    this.reports = this.q.metar ? [this.q.metar] : this.preset ? [this.preset.metar] : splitReports(opts.snapshotMetar);
    // snapshot / artifact: also the archived reports of the 24 h before the snapshot (review truth2-7), deduplicated
    if (opts.mode === 'snapshot' && !this.forced && SNAPSHOT_METARS) {
      const key = (r) => String(r).replace(/^(METAR|SPECI)\s+/, '').trim(); const have = new Set(this.reports.map(key));
      for (const r of SNAPSHOT_METARS) if (!have.has(key(r))) { this.reports.push(r); have.add(key(r)); }
    }
    this.snapshotMode = opts.mode === 'snapshot' && !this.forced; this.snapshotNow = opts.snapshotNow ?? null;
    // snapshot reports are all from at or before the snapshot time: resolve their day-of-month against it (an earlier
    // ?t= / light mode must not read 231722Z as 23 Aug), so before the earliest report there is none (review truth2-7)
    if (this.snapshotMode && this.snapshotNow != null) this.reports = this.reports.map(r => {
      const raw = typeof r === 'string' ? r : r.raw || r.rawOb; const d = raw ? decodeMetar(raw, new Date(this.snapshotNow)) : null;
      return d && d.time && d.time.utc ? { raw, obsTime: Date.parse(d.time.utc) / 1000 } : r;
    });
    this.rwyOverride = this.q.rwy || (this.preset ? presetRunway(this.preset) : null);
    // snapshot / artifact: the TAF in force at the snapshot time (spec §3.4); live / replay: the relay's /api/taf
    this.taf = opts.mode === 'snapshot' && !this.forced && SNAPSHOT_TAF ? SNAPSHOT_TAF.raw : null;
    this.state = null; this.hudEl = null; this.provCounts = null;
  }
  setTraffic(traffic) { this.clock.traffic = traffic; }
  setDataNow(ms, wall = Date.now()) { if (ms != null) this.clock.setDataNow(ms, wall); }
  setLightMode(m) { this.clock.setLightMode(m); }
  /** Relay JSON list [{obsTime, receiptTime, rawOb}] (ignored while a preset / ?metar= pins the report). */
  setReports(list) { if (this.forced || !Array.isArray(list) || !list.length) return; this.liveReports = list; if (!this.dayReports) this.reports = list; }
  /** (Phase 3 P3-D, design s.1.4) the recorded reports of the day the sim clock shows, or null = back to the live / snapshot
   *  list. While set, the relay's 60 s poll (setReports) only updates the live list, so a replayed day keeps its own weather. */
  setDayReports(list) {
    if (this.forced) return; if (!this.baseReports) this.baseReports = this.reports;
    this.dayReports = Array.isArray(list) ? list.map(r => ({ raw: r.rawOb || r.raw, obsTime: r.obsTime, receiptTime: r.receiptTime || null })) : null;
    this.reports = this.dayReports || this.liveReports || this.baseReports;
  }
  setTaf(t) { if (t) this.taf = t.rawTAF || t; }
  /** EnvState at wall time `wall` (observedFlow: js/live/stats.js runwayConfig of the traffic events). */
  update(wall = Date.now(), observedFlow = null) {
    const c = this.clock.now(wall);
    // snapshot: the latest TAF issued at or before min(t_env, snapshot time) (never one issued after the snapshot: Q8)
    if (this.snapshotMode) { const x = snapshotTafAt(Math.min(c.tEnv, this.snapshotNow ?? c.tEnv)); this.taf = x ? x.raw : null; }
    // (a replayed day has its own METARs; the relay's TAF is today's)
    const taf = this.dayReports && !this.snapshotMode ? null : this.taf;
    this.state = buildEnvState(c.tEnv, { mode: c.mode, overridden: c.overridden || !!this.preset, reports: this.reports, taf,
      live: this.forced || (c.mode === 'live' && !c.overridden && !c.replayed), observedFlow, rwyOverride: this.rwyOverride, groundY: this.groundY, prev: this.state });
    this.state.tTraffic = c.tTraffic; this.state.lightMode = c.lightMode;
    if (this.hudEl) this.renderHud();
    return this.state;
  }
  /** Compact view of the current report for the UI and traffic QNH ({windDir, windKt, visSM, clouds, altim, ...}). */
  summary() { return this.state && this.state.wx.decoded ? metarSummary(this.state.wx.decoded) : null; }
  /** "environment time ≠ traffic time" note for the UI clock (spec §3.2). */
  clockNote() {
    const s = this.state; if (!s) return '';
    // beyond the latest METAR the weather is the TAF's prevailing forecast (spec §3.3: label the scene "forecast")
    const fc = s.wx && s.wx.forecast ? ` (TAF ${s.wx.forecast.issued} forecast)` : s.wx && s.wx.none ? ' (no weather data: clear default)' : '';
    if (!s.overridden) return fc;
    const t = new Date(s.tEnv).toISOString().slice(0, 16).replace('T', ' ') + 'Z';
    return fc + ` · env ${t}${this.preset ? ' (' + this.preset.id + ')' : s.lightMode && s.lightMode !== 'real' ? ' (' + s.lightMode + ')' : ''} ≠ traffic`;
  }
  // ------------------------------------------------------------------------------------------------ QA overlays
  attachHud(root) {
    if (!this.qa.has('env') || typeof document === 'undefined') return;
    const el = document.createElement('pre'); el.id = 'qa-env';
    el.style.cssText = 'position:absolute;left:6px;top:6px;z-index:50;max-width:min(72vw,820px);max-height:46vh;overflow:hidden;margin:0;padding:4px 6px;background:rgba(0,0,0,.55);color:#e8f0ff;font:10px/1.25 "IBM Plex Mono",monospace;white-space:pre-wrap;pointer-events:none;border-radius:3px';
    root.appendChild(el); this.hudEl = el; if (this.state) this.renderHud();
  }
  renderHud() {
    const L = envHudLines(this.state);
    if (this.provCounts) L.push(`?qa=prov: pub/obs ${this.provCounts.pub} green · std ${this.provCounts.std} blue · inf ${this.provCounts.inf} orange · NV ${this.provCounts.NV} red (photometry NV ${this.provCounts.photometryNV})`);
    L.push('owner-question defaults [I]: ' + OPEN_QUESTION_SHORT);
    if (this.rendererNote) L.push(this.rendererNote);   // known limits of the renderer in use (js/live/app.js)
    this.hudEl.textContent = L.join('\n');
  }
  /** ?qa=prov: fixture records -> sprite records tinted by provenance (omnidirectional, fixed intensity, day and night). */
  provSprites(records, tint, counts) {
    this.provCounts = counts || null;
    return records.map(r => ({ p: r.p, c: tint[r.provClass], i: 30, s: 0.35 }));
  }
}
