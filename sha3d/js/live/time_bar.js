// SHA Live 3D Phase 3 (package P3-D): the time controls (docs/phase3/design.md s.6.2). Laptop: one row right of the list
// (day, slider over the operating day 04:00-04:00, play / pause, speed, Live). Where the day menu and the slider do not fit
// into the row (measured: class 'fold'; an upright phone), the time is a button with day and arrow that opens them above it,
// and so does the clock at the top.
//   createTimeBar({ root, clock, days, day, homeLabel, onSeek(t), onDay(day), onHome() }) -> { el, update(state), setDay(day), open(on) }
//   update({t, wall, day, t0, t1, preparing: {frac, text} | null, error})   a few times a second
// Dragging the slider only previews the time; the jump happens when the drag pauses (DRAG_PAUSE_MS) or ends, because a jump
// rebuilds every stand (gates_time.md "Limits").
// Keys: space = play / pause, [ and ] = slower / faster, L = Live (snapshot mode: back to the recorded instant).
import { SPEEDS } from './sim_clock.js';
import { TZ } from '../env/clock.js';

const DRAG_PAUSE_MS = 350, MIN = 60000;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hm = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
export const dayShort = (d) => { const [y, m, x] = d.split('-'); return `${+x} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]}`; };
/** "20 Nov 2026" */
export const dayLong = (d) => `${dayShort(d)} ${d.slice(0, 4)}`;
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z"/></svg>';

export function createTimeBar({ root, clock, days, day, homeLabel = 'Live', homeTitle = '', onSeek, onDay, onHome }) {
  const el = document.createElement('div'); el.id = 'timebar'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Simulation time');
  // hour ticks and the night band (22:00-06:00 local, a display convention) in per cent of the 04:00-04:00 track
  const pc = (h) => ((h - 4 + 24) % 24) / 24 * 100; const ticks = []; for (let h = 5; h < 28; h++) ticks.push(`<i class="${h % 4 === 0 ? 'maj' : ''}" style="left:${pc(h % 24)}%"></i>`);
  const nums = [8, 12, 16, 20, 24].map(h => `<b style="left:${pc(h % 24)}%">${String(h % 24).padStart(2, '0')}</b>`).join('');
  el.innerHTML = `
<div class="tb-row">
  <button class="tb-play" data-tb="play" aria-label="Play">${PLAY}</button>
  <div class="tb-speeds" role="group" aria-label="Speed">${SPEEDS.map(k => `<button data-k="${k}" title="${k} times real time">×${k}</button>`).join('')}</div>
  <button class="tb-live" data-tb="home" title="${esc(homeTitle)}">${esc(homeLabel)}</button>
  <button class="tb-now" data-tb="time" aria-expanded="false"><i></i> <span class="mono"></span><svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 5l4-4 4 4"/></svg></button>
  <span class="tb-sim" title="Every aircraft is simulated from a day plan; none is observed">simulated <span class="srcchip inf">inf</span></span>
</div>
<div class="tb-slide">
  <select data-tb="day" aria-label="Day"></select>
  <div class="tb-track"><div class="tb-night" style="left:0;width:${pc(6)}%"></div><div class="tb-night" style="left:${pc(22)}%;right:0"></div><div class="tb-future" hidden></div>${ticks.join('')}${nums}
    <input type="range" min="0" max="1439" step="1" value="0" aria-label="Time of the operating day"></div>
</div>
<div class="tb-prep" hidden><i></i><span></span></div>`;
  root.appendChild(el);
  const $ = (s) => el.querySelector(s); const btn = $('.tb-play'), range = $('input'), sel = $('select'), nowBtn = $('.tb-now'), timeEl = $('.tb-now span'), prep = $('.tb-prep'), fut = $('.tb-future');
  let t0 = 0, t1 = 0, drag = false, down = false, timer = null, cur = day, limit = null, last = {};
  const fill = () => { sel.innerHTML = days.map(d => `<option value="${esc(d.day)}">${esc(d.label)}</option>`).join(''); sel.value = cur; }; fill();
  const dayText = () => { const s = cur ? dayShort(cur) : ''; if (last.d !== s) { last.d = s; $('.tb-now i').textContent = s; } }; dayText();
  const showT = (t, preview) => { const s = hm(t); if (last.s !== s) { timeEl.textContent = s; last.s = s; } el.classList.toggle('preview', !!preview); };
  const at = () => { let t = t0 + +range.value * MIN; if (limit != null && t > limit) t = limit; return t; };
  const seek = () => { if (timer) { clearTimeout(timer); timer = null; } onSeek(at()); if (!down) { drag = false; el.classList.remove('preview'); } };
  range.addEventListener('pointerdown', () => { drag = down = true; });
  range.addEventListener('input', () => { drag = true; showT(at(), true); if (timer) clearTimeout(timer); timer = setTimeout(seek, DRAG_PAUSE_MS); });
  range.addEventListener('change', () => { down = false; seek(); });
  for (const ev of ['pointerup', 'pointercancel']) range.addEventListener(ev, () => { down = false; setTimeout(() => { drag = false; }, 60); });
  sel.addEventListener('change', () => onDay(sel.value));
  const open = (on) => { on = el.classList.toggle('open', el.classList.contains('fold') && (on == null ? !el.classList.contains('open') : !!on)); nowBtn.setAttribute('aria-expanded', String(on)); return on; };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; if (e.detail > 0) b.blur();   // (after a click the space bar is the play key again)
    if (b.dataset.k) clock.setSpeed(+b.dataset.k); else if (b.dataset.tb === 'play') clock.toggle(); else if (b.dataset.tb === 'home') onHome(); else if (b.dataset.tb === 'time') open();
    render();
  });
  const ck = document.getElementById('clock'); if (ck) ck.addEventListener('click', () => open());
  /** does everything fit into the row? Else the day menu and the slider fold away, and the time becomes their button (tight: day above time) */
  function fit() {
    const over = () => el.scrollWidth > el.clientWidth + 1; el.classList.remove('fold', 'tight'); const f = over(); el.classList.toggle('fold', f); el.classList.toggle('tight', f && over()); if (!f) open(false); const t = f ? 'Choose the day and the time' : '';
    nowBtn.tabIndex = f ? 0 : -1; nowBtn.title = t; nowBtn.setAttribute('aria-label', f ? 'Simulation time, choose the day and the time' : 'Simulation time'); if (ck) { ck.classList.toggle('tap', f); ck.title = f ? 'Simulation time: ' + t.toLowerCase() : ''; }
  }
  fit(); try { new ResizeObserver(fit).observe(el); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit); } catch (e) { window.addEventListener('resize', fit); }
  const faster = (d) => { const i = SPEEDS.indexOf(clock.rate); const k = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + d))]; clock.setSpeed(k); };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target && /input|textarea|select/i.test(e.target.tagName) && e.target !== range)) return;
    if (e.key === ' ') { if (e.target && e.target.tagName === 'BUTTON') return; clock.toggle(); } else if (e.key === '[') faster(-1); else if (e.key === ']') faster(1); else if (e.key === 'l' || e.key === 'L') onHome(); else return;
    e.preventDefault(); render();
  });
  function render() {
    const live = clock.mode === 'live', sp = clock.speed;
    const pk = sp > 0 ? 'Pause' : clock.atEnd ? 'Play the day again' : 'Play';
    if (last.play !== pk) { last.play = pk; btn.innerHTML = sp > 0 ? PAUSE : PLAY; btn.setAttribute('aria-label', pk); btn.title = pk + (clock.atEnd && !(sp > 0) ? ', from 04:00 (space)' : ' (space)'); }
    for (const b of el.querySelectorAll('[data-k]')) { const k = +b.dataset.k; b.classList.toggle('on', sp > 0 ? clock.rate === k : false); b.classList.toggle('sel', sp === 0 && clock.rate === k); b.disabled = live && k > 1; }
    const home = $('.tb-live'); home.classList.toggle('on', live || (clock.mode === 'snapshot' && !clock.playing && Math.abs(clock.tA - clock.instant) < 1000));
  }
  function update(st) {
    if (st.t0 !== t0 || st.t1 !== t1) { t0 = st.t0; t1 = st.t1; }
    if (st.day !== cur) { cur = st.day; if ([...sel.options].some(o => o.value === cur)) sel.value = cur; dayText(); }
    limit = st.limit ?? null;                 // (live: nothing later than the wall clock)
    fut.hidden = limit == null || limit >= t1; if (!fut.hidden) fut.style.left = Math.max(0, (limit - t0) / (t1 - t0) * 100).toFixed(2) + '%';
    if (!drag) { showT(st.t, false); const v = String(Math.max(0, Math.min(1439, Math.floor((st.t - t0) / MIN)))); if (range.value !== v) range.value = v; }
    const P = st.error ? { frac: 1, text: st.error } : st.preparing;
    prep.hidden = !P; el.classList.toggle('busy', !!P && !st.error); el.classList.toggle('err', !!st.error);
    if (P) { prep.querySelector('i').style.width = Math.round(P.frac * 100) + '%'; const s = st.error ? P.text : `${P.text}… ${Math.round(P.frac * 100)} %`; if (last.p !== s) { prep.querySelector('span').textContent = s; last.p = s; } }
    render();
  }
  return { el, update, open, render, setDays: (d, c) => { days = d; cur = c; fill(); dayText(); fit(); } };
}
