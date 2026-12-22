// forked from sfo3d@e3218d6 js/live/ui.js
// DOM user interface: status bar, flight lists, search, detail card, 3D labels, view presets, settings, about, and a legend
// slot. Mobile first: on phones the list is a bottom sheet (live.css).
// sha3d changes: brand and views for ZSSS; clock in Asia/Shanghai; no ATC sheet (PLAN s.6b Q4: no audio toggle); the SFO
// gate-plan rows, flysfo deep links, US regional-brand headline and runway-statistics sheet are removed; the traffic label
// functions come from ./traffic_api.js (Phase 2 stubs, the Phase 3 traffic engine re-exports its own there); setLegend()
// is the slot for the planned Observed / Inferred legend; setNote() shows a one-line scene note (e.g. "no traffic yet").
// P2e (UI shell): the Observed / Inferred legend box (a key line that opens a per-layer body; ui.el.legend is the body, so
// setLegend(html) and other packages' 'prev + mine' appends keep working; addLegendLine(key, html) for new lines), stand
// labels (updateStandLabels) and a stand card (renderStandCard), stands in the search, a close button on the popovers,
// the runway-rule setting, mode-aware empty text. Phone portrait: bottom sheet; laptop: side panel (live.css).
// Phase 3 (P3-D): list rows, card and labels of the simulated traffic (js/live/labels.js UiTrack: chips, source lines, model
// note), `now` = sim time for the phase texts, the stand card's live part (updateStandLive), label declutter by text width.
// Search: words, stand numbers and airline codes (airlineOf, set by the shell); rows, pop-ups and the card work with the keys
// Enter, Escape and the arrows; on phones the note is one line that opens (live.css), and it scrolls away with the list.
import { phaseLabel, category, gateLabel } from './traffic_api.js';
import { TZ } from '../env/clock.js';

/** the phone layout: upright, or on its side (live.css has the same two conditions) */
export const PHONE = '(max-width: 760px), (max-height: 480px) and (orientation: landscape)';
export const isPhone = () => matchMedia(PHONE).matches;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtInt = (v) => v == null || isNaN(v) ? '—' : Math.round(v).toLocaleString('en-US');
const CHIP = { inf: ['inf', 'inferred (simulated)'], obs: ['obs', 'observed'], 'obs elsewhere': ['oe', 'identity observed by open ADS-B elsewhere; its time at Hongqiao is inferred'], published: ['pub', 'flight number from a published schedule'], 'seen other days': ['rep', 'flight number seen at this time on other days; not confirmed today'] };
const chipsHtml = (list) => (list || []).map(c => { const [k, t] = CHIP[c] || ['', c]; return `<span class="srcchip ${k}" title="${esc(t)}">${esc(c)}</span>`; }).join('');
const CAT_NAME = { arr: 'Arrivals', dep: 'Departures', ground: 'On ground', all: 'All' };
// view buttons: [id, label]; js/live/app.js view() knows each id
export const VIEW_BUTTONS = [['overview', 'Overview'], ['t2', 'T2'], ['t1', 'T1'], ['runways', 'Runways'], ['tower', 'Tower'], ['top', 'Top']];

export class UI {
  constructor(root, opts) {
    this.root = root; this.o = opts; // {onSelect(hex), onView(name), onFollow(mode), onSetting(k,v), showOthers()}
    this.tab = 'all'; this.q = ''; this.sel = null; this.atcMark = new Map(); this.labels = new Map(); this.showLabels = true; this.sheet = 'peek';
    this.build();
  }
  build() {
    const R = this.root;
    R.insertAdjacentHTML('beforeend', `
<div id="slabels" aria-hidden="true"></div>
<div id="labels" aria-hidden="true"></div>
<header id="top">
  <div class="brand"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg><span><b>Shanghai Hongqiao</b><i> Live 3D</i></span></div>
  <button id="status" class="pill" title="Data status"><i class="dot"></i><span class="txt">Starting…</span></button>
  <div id="clock" class="mono"></div>
</header>
<nav id="views" aria-label="Views">
  <div class="vs">${VIEW_BUTTONS.map(([v, l]) => `<button data-view="${v}">${l}</button>`).join('')}</div>
  <button id="btn-settings" class="icon" title="Settings" aria-label="Settings"><svg viewBox="0 0 24 24"><path d="M12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7m7.43-2.53c.04-.32.07-.64.07-.97s-.03-.66-.07-1l2.11-1.63-2-3.46-2.49 1a7.3 7.3 0 0 0-1.69-.98l-.38-2.65h-4l-.38 2.65c-.61.25-1.17.58-1.69.98l-2.49-1-2 3.46L4.57 11c-.04.34-.07.67-.07 1s.03.65.07.97l-2.11 1.66 2 3.46 2.49-1c.52.4 1.08.73 1.69.98l.38 2.65h4l.38-2.65c.61-.25 1.17-.58 1.69-.98l2.49 1 2-3.46z"/></svg></button>
  <button id="btn-about" class="icon" title="About the data" aria-label="About"><svg viewBox="0 0 24 24"><path d="M11 17h2v-6h-2zm1-15a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16M11 9h2V7h-2z"/></svg></button>
</nav>
<aside id="panel" class="peek">
  <button id="grab" aria-label="Expand list"><i></i></button>
  <div class="tabs" role="tablist">
    <button data-tab="arr" class="t-arr">Arrivals <b></b></button><button data-tab="dep" class="t-dep">Departures <b></b></button>
    <button data-tab="ground" class="t-ground">Ground <b></b></button><button data-tab="all" class="t-all">All <b></b></button>
  </div>
  <div class="scroll">
    <div id="note" class="rwystats" hidden><div class="nf"></div><button class="n1" aria-expanded="false" title="Weather, runways and the simulated day"><span></span></button><div class="nx"></div></div>
    <div class="search"><input id="search" type="search" placeholder="Flight, airline, type, stand" aria-label="Search flights, airlines, types and stands" autocomplete="off" spellcheck="false"></div>
    <div id="list" role="group" aria-label="Aircraft and stands"></div>
  </div>
</aside>
<section id="card" hidden></section>
<div id="settings" class="pop" role="dialog" aria-label="Settings" tabindex="-1" hidden>
  <h3>Settings</h3>
  <label>Lighting <select data-set="light"><option value="real">Real time at Hongqiao</option><option value="dawn">Dawn</option><option value="day">Day</option><option value="dusk">Dusk</option><option value="night">Night</option></select></label>
  <label>Quality <select data-set="quality"><option value="auto">Auto</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
  <p class="again">Starts the page again; place and time are kept.</p>
  <label class="chk"><input type="checkbox" data-set="labels" checked> Show labels (stands, traffic)</label>
  <label title="Which runway direction the simulation infers from the METAR wind (docs/phase1/sources_sim.md s.5.2)">Runway direction rule <select data-set="rwyrule"><option value="tailwind">Tail-wind rule (default)</option><option value="intowind">Into the wind (fallback)</option></select></label>
  <label class="chk" hidden><input type="checkbox" data-set="others" checked> Show traffic not bound for SHA</label>
  <label class="chk p3"><input type="checkbox" data-set="traffic" checked> Show simulated traffic</label>
  <p class="again">Starts the page again; place and time are kept.</p>
  <label class="chk p3" hidden title="Needs the local tables of the days observed elsewhere; the number is not confirmed for the day shown"><input type="checkbox" data-set="repflights"> Flight numbers seen on other days</label>
</div>
<div id="about" class="pop wide" role="dialog" aria-label="About the data" tabindex="-1" hidden></div>
<div id="legendbox" class="lg"><button id="lg-h" class="lg-h" aria-expanded="false" aria-controls="legend" title="What is observed and what is inferred"><span class="srcchip obs">obs</span> observed <span class="srcchip inf">inf</span> inferred <i class="lg-c" aria-hidden="true"></i></button><div id="legend" class="lg-b" hidden></div></div>
<div id="toast" class="glass" role="status" aria-live="polite" hidden></div>
<footer id="attrib"></footer>
<div id="loading"><div class="lbox"><div class="brand big"><b>SHA</b> Live 3D</div><div class="place">Shanghai Hongqiao Airport, simulated traffic</div><div class="bar"><i></i></div><div class="msg">Loading…</div></div></div>
`);
    this.el = { status: $('#status'), clock: $('#clock'), list: $('#list'), card: $('#card'), panel: $('#panel'), labels: $('#labels'), search: $('#search'), settings: $('#settings'), about: $('#about'), attrib: $('#attrib'), loading: $('#loading'), note: $('#note'), legend: $('#legend'), legendBox: $('#legendbox'), slabels: $('#slabels'), toast: $('#toast') };
    this.standLabels = new Map(); this.stands = []; this.onStand = null; this.onExtraSetting = null; this.airlineOf = null; this.legendLines = new Map();
    $('#lg-h').addEventListener('click', () => this.openLegend(this.el.legend.hidden));
    this.el.slabels.addEventListener('click', e => { const l = e.target.closest('[data-stand]'); if (l && this.onStand) this.onStand(l.dataset.stand, true); });
    this.pops = [this.el.settings, this.el.about];
    // fix round 1 (review L7): the card's bottom edge stays above the credit line (live.css #card uses --attrib-h)
    try { const ro = new ResizeObserver(() => { const h = this.el.attrib.getBoundingClientRect().height; document.documentElement.style.setProperty('--attrib-h', Math.ceil(h) + 'px'); }); ro.observe(this.el.attrib); } catch (e) { }
    R.querySelectorAll('#panel .tabs button').forEach(b => b.addEventListener('click', () => { this.tab = b.dataset.tab; this.renderList(true); if (this.sheet === 'peek') this.setSheet('open'); }));
    this.el.search.addEventListener('input', () => { this.q = this.el.search.value.trim().toLowerCase(); if (this.q && this.tab !== 'all') this.tab = 'all'; this.renderList(true); $('#panel .scroll').scrollTop = this.el.list.scrollTop = 0; });
    this.el.search.addEventListener('focus', () => { if (this.sheet !== 'open') this.setSheet('open'); });
    $('#grab').addEventListener('click', () => this.setSheet(this.sheet === 'open' ? 'peek' : 'open'));
    R.querySelectorAll('#views [data-view]').forEach(b => b.addEventListener('click', () => this.o.onView(b.dataset.view)));
    // a row, tapped or opened with Enter: the camera flies there and the card opens (an aircraft's and a stand's alike)
    const openRow = (r) => { if (r.dataset.stand) { if (this.onStand) this.onStand(r.dataset.stand, false, true); } else this.o.onSelect(r.dataset.hex, true); };
    this.el.list.addEventListener('click', e => { const r = e.target.closest('.row'); if (r) openRow(r); });
    this.el.list.addEventListener('keydown', e => { const r = e.target.closest('.row'), step = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!r || !(step || e.key === 'Enter' || e.key === ' ')) return; e.preventDefault(); e.stopPropagation();   // (not the camera, nor play / pause)
      if (!step) { openRow(r); return; } const L = [...this.el.list.querySelectorAll('.row')], n = L[L.indexOf(r) + step]; if (n) n.focus(); });
    this.el.search.addEventListener('keydown', e => { if (e.key !== 'Enter') return; const r = this.el.list.querySelector('.row'); if (!r) return; e.preventDefault(); if (isPhone()) this.el.search.blur(); openRow(r); });
    this.el.note.querySelector('.n1').addEventListener('click', () => this.openNote());
    this.el.labels.addEventListener('click', e => { const l = e.target.closest('[data-hex]'); if (l) this.o.onSelect(l.dataset.hex, true); });
    for (const [b, p] of [['#btn-settings', this.el.settings], ['#btn-about', this.el.about], ['#status', this.el.about]]) $(b).addEventListener('click', e => this.toggle(p, e.currentTarget));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && this.closeTop()) e.preventDefault(); });
    this.el.settings.addEventListener('change', e => { const k = e.target.dataset.set; if (!k) return; const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (k === 'labels') this.showLabels = v; this.o.onSetting(k, v); if (this.onExtraSetting) this.onExtraSetting(k, v); });
    document.addEventListener('pointerdown', e => { for (const p of this.pops) if (!p.hidden && !p.contains(e.target) && !e.target.closest('#btn-settings,#btn-about,#status')) p.hidden = true; });
    const C = this.el.card;
    this.el.card.addEventListener('click', e => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (this.cardKind === 'stand') { if (a === 'close') this.renderStandCard(null); else if (a === 'fly' && this.onStand) this.onStand(this.sel, false, true); else if (a === 'more') this.compact(); return; }
      if (a === 'more') { this.compact(); return; }
      if (a === 'close') this.o.onSelect(null); else this.o.onFollow(a);
    });
    for (const p of this.pops) { p.addEventListener('click', e => { if (e.target.closest('[data-close]')) this.openPop(p, false); }); p.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); }); }   // (arrows and space scroll the open panel: they are not for camera and clock)
  }
  /** a short message above the time bar, for `ms` */
  toast(text, ms = 6000) { const e = this.el.toast; e.textContent = text; e.hidden = false; clearTimeout(this._toast); this._toast = setTimeout(() => { e.hidden = true; }, ms); }
  /** phones: the card with its first lines only (on), whole (off), or the other way than now */
  compact(on) { const C = this.el.card, c = C.classList.toggle('compact', on); const b = C.querySelector('.more'); if (b) b.setAttribute('aria-expanded', String(!c)); }
  /** Phase 3: while the day on the screen is being prepared (text), the list says so and shows no counts; null: normal */
  setPreparing(text, tracks = null) { if (this._prep === text) return; this._prep = text; this.renderList(true, tracks ? tracks() : []); }
  toggle(p, from) { this.openPop(p, p.hidden, from); }
  /** a pop-up (Settings, About): it takes the focus when it opens, and gives it back to where it was (from) when it closes */
  openPop(p, on = true, from = document.activeElement) {
    for (const q of this.pops) if (!q.hidden && (q !== p || !on)) { q.hidden = true; if (!on && this._from && this._from.isConnected) this._from.focus({ preventScroll: true }); }
    if (on && p.hidden) { if (!this.pops.some(q => q.contains(from))) this._from = from; p.hidden = false; p.scrollTop = 0; p.focus({ preventScroll: true }); }
  }
  /** Escape: closes what lies on top - a pop-up, the opened time slider, the card. true: there was something to close */
  closeTop() {
    const p = this.pops.find(q => !q.hidden); if (p) { this.openPop(p, false); return true; } const t = $('#timebar.fold.open'); if (t) { t.classList.remove('open'); return true; }
    const x = !this.el.card.hidden && $('#card [data-act="close"]'); if (x) { x.click(); return true; } return false;
  }
  setSheet(s) { this.sheet = s; this.el.panel.className = s; this.el.panel.scrollTop = 0; $('#panel .scroll').scrollTop = 0; }
  progress(frac, msg) { const L = this.el.loading; if (!L) return; L.querySelector('.bar i').style.width = Math.round(frac * 100) + '%'; if (msg) L.querySelector('.msg').textContent = msg; }
  ready() { const L = this.el.loading; L.classList.add('done'); setTimeout(() => L.remove(), 700); this.el.loading = null; }
  fail(msg) { const L = this.el.loading; if (L) { L.querySelector('.msg').innerHTML = msg; L.classList.add('err'); return; }
    let F = this.el.fatal; if (!F) { F = this.el.fatal = document.createElement('div'); F.id = 'fatal'; F.setAttribute('role', 'alert'); (this.root || document.body).appendChild(F); }
    F.innerHTML = '<div class="lbox"><div class="msg">' + msg + '</div></div>'; F.hidden = false; }
  setAbout(html) { this.el.about.innerHTML = '<button class="x" data-close aria-label="Close">×</button>' + html; }
  setAttrib(html) { this.el.attrib.innerHTML = html; }
  /** Legend body (the Observed / Inferred box; the key line stays): replaces the body html ('' empties it). */
  setLegend(html) { this.el.legend.innerHTML = html || ''; this.legendLines.clear(); if (!html) this.openLegend(false); }
  /** Add or replace one legend line (key = layer name). */
  addLegendLine(key, html) {
    let e = this.el.legend.querySelector(`[data-lg="${CSS.escape(key)}"]`);
    if (!e) { e = document.createElement('div'); e.className = 'lg-l'; e.dataset.lg = key; this.el.legend.appendChild(e); }
    e.innerHTML = html; this.legendLines.set(key, html);
  }
  openLegend(on) { const b = this.el.legend; b.hidden = !on || !b.innerHTML; $('#lg-h').setAttribute('aria-expanded', String(!b.hidden)); this.el.legendBox.classList.toggle('open', !b.hidden); }
  /** Phase 3: tab captions, e.g. {ground: 'At stand'} (the counts stay) */
  setTabs(names) { for (const k in names) { const b = this.root.querySelector(`#panel .tabs [data-tab="${k}"]`); if (b) b.firstChild.textContent = names[k] + ' '; } }
  /** Note at the top of the list panel (the UI shell's weather, runway and day lines); line = the gist of it, all that a phone shows until it is tapped. */
  setNote(text, line = '') { this._noteMain = text || ''; this._noteLine = line; this._renderNote(); }
  openNote(on) { const e = this.el.note; on = e.classList.toggle('open', on); e.querySelector('.n1').setAttribute('aria-expanded', String(on)); }
  /** P2f: an extra keyed note line under the main note ('' removes it), e.g. the gates package's DEBUG ?park= line, so
   *  the shell's once-a-second setNote() no longer overwrites it. */
  setNoteLine(key, text, opts = {}) { if (!this._noteLines) this._noteLines = new Map(); if (text) this._noteLines.set(key, { text, first: !!opts.first }); else this._noteLines.delete(key); this._renderNote(); }
  _renderNote() {
    const L = this._noteLines ? [...this._noteLines.values()] : [];   // {first: true} lines go above the main note (phone peek shows the top lines)
    const T = [L.filter(l => l.first).map(l => l.text).join('\n'), this._noteLine || '', [this._noteMain, ...L.filter(l => !l.first).map(l => l.text)].filter(Boolean).join('\n')], t = T.join('\n');
    const e = this.el.note; if (e._t === t) return; e._t = t; [...e.children].forEach((c, i) => { (c.firstElementChild || c).textContent = T[i]; c.hidden = !T[i]; }); e.classList.toggle('short', !!T[1]); e.hidden = !T[0] && !T[2];
  }

  // ------------------------------------------------------------ status bar
  /** more: the end of the text, which phones leave out (their time bar shows the day, the speed and the word "simulated") */
  setStatus({ state, text, more = '', sub, title }) {
    const s = this.el.status; s.dataset.state = state; const t = s.querySelector('.txt'); if (t.textContent !== text + more) { t.textContent = text; if (more) t.insertAdjacentHTML('beforeend', `<span class="d">${esc(more)}</span>`); }
    let p = s.querySelector('.prov'); if (!p) { p = document.createElement('span'); p.className = 'prov'; s.appendChild(p); } const ps = sub ? '· ' + sub : ''; if (p.textContent !== ps) p.textContent = ps;
    if (title) s.title = title;
  }
  setClock(d, extra) {
    const t = d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
    // fix round 1 (review L8): Beijing time labelled UTC+8 - 'CST' also reads as US Central time in an English UI
    this.el.clock.innerHTML = `${esc(t)} <span class="dim" title="Beijing time (China Standard Time, UTC+8)">UTC+8</span>${extra ? ' <span class="wx">' + esc(extra) + '</span>' : ''}`;
  }

  // ------------------------------------------------------------ lists (filled by the Phase 3 traffic engine)
  rowsFor(tracks, tab = this.tab) {
    const q = this.q, out = [], A = q && this.airlineOf ? this.airlineOf(q) : null;   // (a code finds that airline's aircraft, not every text that holds these letters)
    for (const tr of tracks) {
      if (!tr.disp.valid && !tr.stale) continue;
      const cat = category(tr);
      if (tab !== 'all' && cat !== tab) continue;
      if (tab === 'all' && cat === 'other' && !this.o.showOthers()) continue;
      if (cat === 'vehicle' && !q) continue;
      if (q) {
        const hay = [tr.cs && tr.cs.display, tr.info.flight, tr.info.reg, tr.info.icao, tr.type && tr.type.full, tr.row, tr.gate && 'stand ' + tr.gate.name, tr.cs && tr.cs.airline && tr.cs.airline.name, tr.gate && tr.gate.name, tr.hex, ...(tr.codes || [])].filter(Boolean).join(' ').toLowerCase();
        if (A && A.exact ? !(tr.codes || []).includes(A.code) : !hay.includes(q)) continue;
      }
      out.push({ tr, cat });
    }
    if (!tracks.some(t => t.row)) out.sort((a, b) => Math.hypot(a.tr.disp.x, a.tr.disp.z) - Math.hypot(b.tr.disp.x, b.tr.disp.z));
    return out;
  }
  renderList(force, tracks = this._tracks || []) {
    this._tracks = tracks;
    const counts = { arr: 0, dep: 0, ground: 0, all: 0 };
    for (const tr of tracks) { if (!tr.disp.valid && !tr.stale) continue; const c = category(tr); if (counts[c] != null) counts[c]++; if (c !== 'other' || this.o.showOthers()) counts.all++; }
    this.root.querySelectorAll('#panel .tabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === this.tab); b.querySelector('b').textContent = this._prep ? '–' : counts[b.dataset.tab]; });
    if (!force && this.sheet !== 'open' && isPhone()) return;   // (phone, sheet closed: the counts only)
    const rows = this.rowsFor(tracks); const now = this.now ? this.now() : Date.now();
    const rowsHtml = rows.length ? rows.map(({ tr, cat }) => {
      const I = tr.info, D = tr.disp; const name = tr.cs && tr.cs.display || I.reg || tr.hex.toUpperCase();
      const alt = D.ground || tr.stale || I.altBaro == null ? '' : `${fmtInt(I.altBaro)} ft`;
      const spd = tr.stale ? '' : D.gs > 1 ? `${fmtInt(D.gs / 0.514444)} kt` : '';
      const src = tr.src === 'inf' ? '<span class="srcchip inf" title="inferred (simulated)">inf</span>' : tr.src === 'obs' ? '<span class="srcchip obs" title="observed">obs</span>' : '';
      if (tr.row) return `<div class="row c-${cat}${this.cardKind === 'track' && this.sel === tr.hex ? ' sel' : ''}" data-hex="${esc(tr.hex)}" role="button" tabindex="0">
  <div class="l1"><b class="${tr.info.flight ? '' : 'anon'}">${esc(tr.row)}</b>${chipsHtml(tr.chips)}<span class="ph">${esc(phaseLabel(tr, now, true))}</span></div>
  <div class="l2"><span class="rt">${tr.codes && tr.codes.length ? `<span class="mono">${esc(tr.codes[0])}</span> · ` : ''}${esc(this.rowNote ? this.rowNote(tr) : '')}</span><span class="nums mono">${esc([alt, spd].filter(Boolean).join('  '))}</span></div></div>`;
      return `<div class="row c-${cat}${this.sel === tr.hex ? ' sel' : ''}${tr.stale ? ' stale' : ''}" data-hex="${tr.hex}" role="button" tabindex="0">
  <div class="l1"><b>${esc(name)}</b><span class="ty mono">${esc(I.icao || '····')}</span>${src}<span class="ph">${esc(phaseLabel(tr, now))}</span></div>
  <div class="l2"><span class="rt">${esc(tr.gate ? gateLabel(tr.gate) : '')}</span><span class="nums mono">${esc([alt, spd].filter(Boolean).join('  '))}</span></div></div>`;
    }).join('') : '';
    const sr = this.standRows(), sum = this.sumRow(tracks);
    const html = (rowsHtml || sr || sum) ? rowsHtml + sum + sr : `<div class="empty">${esc(this._prep || (this.q ? 'No matches.' : this.emptyText || 'No traffic.'))}</div>`;
    if (force || html !== this._lastHtml) {   // (a row that had the focus keeps it)
      const E = this.el.list, st = E.scrollTop, a = E.contains(document.activeElement) ? document.activeElement.dataset : null; E.innerHTML = html; E.scrollTop = st; this._lastHtml = html;
      const r = a && [...E.querySelectorAll('.row')].find(r => r.dataset.hex === a.hex && r.dataset.stand === a.stand); if (r) r.focus({ preventScroll: true });
    }
  }
  /** under the aircraft that a search found: how many they are, and how many movements the day's plan has of the airline that was meant */
  sumRow(tracks) {
    if (!this.q || this._prep) return ''; const n = this.rowsFor(tracks, 'all').length, A = this.airlineOf ? this.airlineOf(this.q) : null;
    return n || A ? `<div class="sum">${n} at the airport now${A ? ` · ${A.n} movement${A.n === 1 ? '' : 's'} of ${esc(A.name)} in the plan of ${esc(A.day)}` : ''}</div>` : '';
  }

  // ------------------------------------------------------------ detail card (generic; Phase 3 adds runway / stand rows)
  renderCard(tr, extra = {}) {
    const C = this.el.card;
    if (!tr) { if (this.cardKind === 'stand') return; C.hidden = true; this.sel = null; this.cardKind = null; document.body.classList.remove('has-card'); return; }
    const same = this.cardKind === 'track' && this.sel === tr.hex && !C.hidden;
    this.sel = tr.hex; this.cardKind = 'track'; C.hidden = false; document.body.classList.add('has-card');
    const I = tr.info, D = tr.disp, cat = category(tr), now = extra.now ?? (this.now ? this.now() : Date.now()); const al = tr.cs && tr.cs.airline;
    if (tr.row) { this._trafficCard(tr, extra, { cat, now, same }); return; }
    C.className = 'c-' + cat;
    C.innerHTML = `
<div class="ch"><div class="al">${esc(al ? al.name : I.flight ? 'Callsign ' + I.flight : 'Unidentified')}</div><button data-act="close" class="x" aria-label="Close">×</button></div>
<div class="fl"><b>${esc(tr.cs && tr.cs.display || I.reg || tr.hex.toUpperCase())}</b></div>
<div class="ty">${esc(tr.type ? tr.type.full : 'Type not known')}${I.icao ? ` <span class="mono dim">${esc(I.icao)}</span>` : ''}</div>
<div class="ph c-${cat}">${esc(phaseLabel(tr, now))}</div>
<dl>
  ${tr.gate ? `<dt>Stand</dt><dd class="mono">${esc(gateLabel(tr.gate))}</dd>` : ''}
  <dt>Altitude</dt><dd class="mono">${D.ground || I.altBaro == null ? 'On ground' : fmtInt(I.altBaro) + ' ft'}</dd>
  <dt>Speed</dt><dd class="mono">${fmtInt(D.gs / 0.514444)} kt</dd>
  <dt>Source</dt><dd>${tr.src === 'obs' ? 'observed' : tr.src === 'inf' ? 'inferred (simulated)' : '—'}</dd>
</dl>
${extra.modelNote ? `<div class="model">${esc(extra.modelNote)}</div>` : ''}
<div class="acts"><button data-act="follow" class="${extra.follow === 'follow' ? 'on' : ''}">Follow</button><button data-act="chase" class="${extra.follow === 'chase' ? 'on' : ''}">Chase</button><button data-act="free">Free camera</button></div>`;
  }

  /** Phase 3: the card of a simulated (or live observed) aircraft; texts of design s.6.1 (js/sim/identity.js) */
  _trafficCard(tr, x, { cat, now, same }) {
    const C = this.el.card, I = tr.info, D = tr.disp, al = tr.cs && tr.cs.airline, L = tr.lines || [];
    const facts = L.slice(1).map(s => { const i = s.indexOf(' '); return [s.slice(0, i), s.slice(i + 1)]; }).filter(f => f[0] !== 'Type');
    const kt = fmtInt(D.gs / 0.514444);
    const html = `
<div class="ch"><div class="al">${esc(al ? al.name : '')}${tr.codes && tr.codes.length ? ` <span class="mono">${esc(tr.codes.join(' '))}</span>` : ''}</div><button data-act="more" class="more"><span class="m1">details</span><span class="m2">less</span></button><button data-act="close" class="x" aria-label="Close">×</button></div>
<div class="fl"><b class="${I.flight ? '' : 'anon'}">${esc(tr.cs ? tr.cs.display : tr.row)}</b><span class="chips">${chipsHtml(tr.chips)}</span></div>
<div class="ty">${esc(tr.type ? tr.type.full : '')} <span class="mono dim">${esc(I.icao || '')}</span></div>
<div class="ph c-${cat}">${esc(phaseLabel(tr, now))}</div>
<dl>
  ${facts.map(f => `<dt>${esc(f[0])}</dt><dd class="mono">${esc(f[1])}</dd>`).join('')}
  ${tr.gate ? `<dt>Stand</dt><dd><span class="mono">${esc(gateLabel(tr.gate))}</span>${x.standNote ? ` <span class="dim">${esc(x.standNote)}</span>` : ''}${x.note && cat === 'ground' ? ` <span class="dim">· ${esc(x.note)}</span>` : ''}</dd>` : ''}
  ${x.runway ? `<dt>Runway</dt><dd class="mono">${esc(x.runway)}</dd>` : ''}
  <dt>Altitude</dt><dd class="mono">${D.ground || I.altBaro == null ? 'On ground' : fmtInt(I.altBaro) + ' ft'}</dd>
  <dt>Speed</dt><dd class="mono">${kt} kt</dd>
  <dt>Source</dt><dd>${tr.src === 'obs' ? 'observed' : 'inferred (simulated)'}</dd>
</dl>
${L[0] ? `<div class="model src">${esc(L[0])}</div>` : ''}
${x.modelNote ? `<div class="model">${esc(x.modelNote)}</div>` : ''}
<div class="acts"><button data-act="follow" class="${x.follow === 'follow' ? 'on' : ''}">Follow</button><button data-act="chase" class="${x.follow === 'chase' ? 'on' : ''}">Chase</button><button data-act="free">Free camera</button></div>`;
    if (same && this._cardHtml === html) return;
    const compact = same && C.classList.contains('compact'), st = same ? C.scrollTop : 0;
    C.className = 'track c-' + cat + (compact ? ' compact' : ''); C.innerHTML = html; C.scrollTop = st; this._cardHtml = html;
  }
  // ------------------------------------------------------------ stands (P2e): search rows, labels, card
  /** stands: [{name, area, cls, clsSrc, contact, src, ...}] (js/live/shell.js builds them from data/sha_stands.js) */
  setStands(list) { this.stands = list || []; this.renderList(true); }
  standRows() {
    const q = this.q; if (!q || !this.stands.length) return '';
    const hit = this.stands.filter(s => s.name.toLowerCase().startsWith(q) || ('stand ' + s.name).startsWith(q) || (s.area || '').toLowerCase().includes(q)).slice(0, 40);
    if (!hit.length) return '';
    return `<div class="sect">Stands <span class="dim">(${hit.length}${hit.length === 40 ? '+' : ''})</span></div>` + hit.map(s => `<div class="row c-stand${this.cardKind === 'stand' && this.sel === s.name ? ' sel' : ''}" data-stand="${esc(s.name)}" role="button" tabindex="0">
  <div class="l1"><b>Stand ${esc(s.name)}</b><span class="ty mono">class ${esc(s.cls)}</span><span class="srcchip ${s.clsSrc === 'obs' ? 'obs' : 'inf'}" title="class ${s.clsSrc === 'obs' ? 'observed (Sentinel-2 wide-body evidence)' : 'inferred'}">${s.clsSrc === 'obs' ? 'obs' : 'inf'}</span><span class="ph">${s.contact ? 'contact' : 'remote'}</span></div>
  <div class="l2"><span class="rt">${esc(s.area || '')}</span></div></div>`).join('');
  }
  /** Stand labels: items [{name, x, y, depth, cls, clsSrc, sel}] in CSS px; overlapping labels are hidden (nearest wins). */
  updateStandLabels(items, W, H) {
    const L = this.standLabels, seen = new Set(), taken = this.showLabels && this._acBoxes || [];   // (Phase 3: aircraft labels win)
    if (!this.showLabels) items = [];
    items.sort((a, b) => (b.sel - a.sel) || (a.depth - b.depth));
    const boxes = []; let shown = 0;
    for (const it of items) {
      const w = 18 + it.name.length * 7.5 + 16, h = 18;
      const box = [it.x - w / 2, it.y - h - 8, it.x + w / 2, it.y - 6];
      if (!it.sel && taken.length && taken.some(b => b[0] < box[2] + 2 && box[0] < b[2] + 2 && b[1] < box[3] + 1 && box[1] < b[3] + 1)) continue;
      if (!it.sel && (shown >= 90 || boxes.some(b => b[0] < box[2] + 2 && box[0] < b[2] + 2 && b[1] < box[3] + 1 && box[1] < b[3] + 1))) continue;
      if (it.x < -40 || it.y < -40 || it.x > W + 40 || it.y > H + 40) continue;
      boxes.push(box); shown++;
      let e = L.get(it.name);
      if (!e) { e = document.createElement('div'); e.dataset.stand = it.name; e.innerHTML = `<b>${esc(it.name)}</b><i>${esc(it.cls)}</i>`; this.el.slabels.appendChild(e); L.set(it.name, e); }
      const cls = 'slbl ' + (it.clsSrc === 'obs' ? 'obs' : 'inf') + (it.contact ? ' contact' : ' remote') + (it.sel ? ' sel' : '');
      if (e.className !== cls) e.className = cls;
      e.title = `Stand ${it.name} · class ${it.cls} (${it.clsSrc === 'obs' ? 'observed' : 'inferred'}) · ${it.contact ? 'contact' : 'remote'}`;
      e.style.display = ''; e.style.transform = `translate3d(${it.x.toFixed(1)}px, ${it.y.toFixed(1)}px, 0)`;
      seen.add(it.name);
    }
    for (const [n, e] of L) if (!seen.has(n)) e.style.display = 'none';
  }
  /** Stand card: s = shell stand record (or null to close). */
  renderStandCard(s) {
    const C = this.el.card;
    if (!s) { if (this.cardKind === 'stand') { C.hidden = true; this.sel = null; this.cardKind = null; document.body.classList.remove('has-card'); this.renderList(true); } return; }
    this.cardKind = 'stand'; this.sel = s.name; C.hidden = false; document.body.classList.add('has-card'); C.className = 'c-stand';   // (re-render: not compact)
    const chip = (src) => `<span class="srcchip ${src === 'obs' ? 'obs' : 'inf'}">${src === 'obs' ? 'obs' : 'inf'}</span>`;
    C.innerHTML = `
<div class="ch"><div class="al">${esc(s.area || 'Stand')}</div><button data-act="more" class="more"><span class="m1">details</span><span class="m2">less</span></button><button data-act="close" class="x" aria-label="Close">×</button></div>
<div class="fl"><b>Stand ${esc(s.name)}</b>${s.alias && s.alias.length ? `<span class="dim">also ${esc(s.alias.join(', '))}</span>` : ''}</div>
<div class="shut" hidden></div>
<div class="ty">${s.contact ? 'Contact stand' : 'Remote stand'}${s.service ? ` <span class="dim">· ${esc(s.service)}</span>` : ''}</div>
<dl>
  <dt>Position</dt><dd>OpenStreetMap stop node${s.osmNode ? ` <span class="mono dim">${esc(s.osmNode)}</span>` : ''} ${chip('obs')}</dd>
  <dt>Heading</dt><dd class="mono">${esc(s.hdg)}° <span class="dim">(lead-in line)</span> ${chip(s.hdgSrc || 'obs')}</dd>
  <dt>Class</dt><dd><b>${esc(s.cls)}</b> <span class="dim">· span ≤ ${esc(s.spanMax)} m</span> ${chip(s.clsSrc)}</dd>
  <dt>Bridges</dt><dd>${s.bridges ? `${s.bridges} ${s.bridgesObs ? `(${s.bridgesObs} seen on SAR)` : ''} ${chip(s.bridgesObs ? 'obs' : 'inf')}` : s.shares ? `uses the bridge of stand ${esc(s.shares)} (inferred)` : '—'}</dd>
  <dt>Push-back</dt><dd>${s.push ? esc(s.push) + ' ' + chip('inf') : '—'}</dd>
</dl>
<div class="occ" hidden></div>
<div class="model">${esc(s.note || '')}</div>
<div class="acts"><button data-act="fly">Fly to stand</button><button data-act="close">Close</button></div>`;
    this.renderList(true);
  }

  /** Phase 3: the live part of an open stand card: {occupant, service, next} (js/live/traffic.js standInfo), bridge = what the bridge does there ('at rest':
   *  it cannot dock the type of the occupant), or null; shut = a closure by NOTAM on the day shown, or null */
  updateStandLive(i, shut = null) {
    const e = this.cardKind === 'stand' ? this.el.card.querySelector('.occ') : null; if (!e) return; const x = this.el.card.querySelector('.shut'), c = shut || ''; if (x._t !== c) { x._t = c; x.hidden = !c; x.innerHTML = `${esc(c)} <span class="srcchip obs" title="published by the CAAC">obs</span>`; }
    const rest = i && i.bridge === 'at rest' ? 'bridge stays at rest: it cannot reach this type here (inferred model)' : ''; const chip = '<span class="srcchip inf" title="inferred (simulated)">inf</span>';
    const h = i ? `<dl><dt>Occupant</dt><dd>${i.occupant ? esc(i.occupant) : 'none'} ${chip}</dd>${i.service ? `<dt>Service</dt><dd>${i.service === 'cold' ? 'cold: no ground equipment, lights off' + (rest && '; ' + rest) : 'turn-round: ground equipment' + (rest ? '; ' + rest : i.contact ? ', bridge' : ', stairs and bus')} ${chip}</dd>` : ''}<dt>Next</dt><dd>${i.next ? esc(i.next) + ' ' + chip : 'nothing planned today ' + chip}</dd></dl>` : '';
    if (e._h !== h) { e._h = h; e.innerHTML = h; e.hidden = !h; }
  }

  // ------------------------------------------------------------ 3D labels
  // items: [{hex, x, y, depth, pri, cat, text, sub, sel, dim, obs}] in priority order (js/live/labels.js labelItems)
  updateLabels(items, W, H) {
    const L = this.labels, seen = new Set(); this._acBoxes = [];
    if (!this.showLabels) { for (const [, e] of L) e.style.display = 'none'; return; }
    // the selected one first; then a label that is already shown keeps its place against a new one of the same priority
    items.sort((a, b) => (b.sel - a.sel) || ((a.pri ?? 1) - (b.pri ?? 1)) || (this._on(b.hex) - this._on(a.hex)) || (a.depth - b.depth));
    const boxes = this._acBoxes; let shown = 0;
    for (const it of items) {
      let e = L.get(it.hex);
      if (!e) { e = document.createElement('div'); e.dataset.hex = it.hex; e.innerHTML = '<b></b><span></span>'; this.el.labels.appendChild(e); L.set(it.hex, e); e.style.display = 'none'; }
      seen.add(it.hex);
      const w = 16 + 7.1 * Math.max(it.text.length, (it.sub || '').length * 0.9), h = it.sub ? 34 : 20;
      const box = [it.x - w / 2, it.y - h - 14, it.x + w / 2, it.y - 12];
      const clash = !it.sel && (shown >= 30 || boxes.some(b => b[0] < box[2] + 3 && box[0] < b[2] + 3 && b[1] < box[3] + 2 && box[1] < b[3] + 2));
      if (clash || (box[1] < 0 && !it.sel) || it.x < -60 || it.y < -20 || it.x > W + 60 || it.y > H + 60) { e.style.display = 'none'; continue; }
      boxes.push(box); shown++;
      const cls = 'lbl c-' + it.cat + (it.sel ? ' sel' : '') + (it.dim ? ' inf' : '') + (it.obs ? ' obs' : '') + (it.sub ? '' : ' mini');
      if (e.className !== cls) e.className = cls;
      if (e._t !== it.text) { e.firstChild.textContent = it.text; e._t = it.text; e.title = it.obs ? 'observed (ADS-B)' : 'simulated (inferred)'; }
      const sub = it.sub || ''; if (e._s !== sub) { e.children[1].textContent = sub; e._s = sub; }
      e.style.display = '';
      e.style.transform = `translate3d(${it.x.toFixed(1)}px, ${it.y.toFixed(1)}px, 0)`;
    }
    for (const [hex, e] of L) if (!seen.has(hex)) { if (e._gone) { e.remove(); L.delete(hex); } else { e.style.display = 'none'; e._gone = true; } } else e._gone = false;
  }
  _on(hex) { const e = this.labels.get(hex); return e && e.style.display !== 'none' ? 1 : 0; }
}
export { CAT_NAME };
