// SHA Live 3D Phase 3 (package P3-D): the simulation clock (docs/phase3/design.md s.1.4, s.7.1). Pure ES module, no DOM.
//
//   new SimClock({mode: 'live' | 'snapshot', t0, t1, now}) -> {now(wall), mode, speed, setT(t), setSpeed(k), live(), onJump(fn)}
//
//   mode 'live'      t = wall clock
//   mode 'replay'    t = anchor + (wall - wall anchor) x speed; speed 0 (paused), 1, 10, 60
//   mode 'snapshot'  the snapshot's operating day: starts paused at the recorded instant `now` and plays like a replay
// `home` is the mode the page was opened in: live() goes back to it (snapshot: the recorded instant, paused).
// [t0, t1) is the operating day on screen (setDay); a clock that reaches its end stops there (atEnd; play then starts the day
// again), a replay of today that reaches the wall clock turns live. hold(true) freezes the time while the day is being prepared
// (or the tab is hidden).
export const SPEEDS = [1, 10, 60];
/** a jump longer than this resets the gate engine and the display instead of playing the events (design s.1.4) */
export const JUMP_FORWARD_MS = 120000;

export class SimClock {
  get simClock() { return true; }           // (js/env/clock.js tells it from sfo3d's traffic engine)
  constructor({ mode = 'snapshot', t0 = null, t1 = null, now = null } = {}) {
    this.home = mode === 'live' ? 'live' : 'snapshot';
    this.mode = this.home; this.instant = now;
    this.homeDay = [t0, t1]; this.t0 = t0; this.t1 = t1;
    this.playing = this.home === 'live'; this.rate = 1;
    this.tA = now; this.wA = Date.now(); this.held = false;
    this._jump = new Set(); this._change = new Set();
  }
  /** 0 while paused, else the rate */
  get speed() { return this.playing ? this.rate : 0; }
  /** stopped at the end of the operating day */
  get atEnd() { return !this.playing && this.mode !== 'live' && this.t1 != null && this.tA >= this.t1 - 1000; }
  /** not the wall clock: the environment then takes the report of that instant, not the latest one (js/env/app_env.js) */
  get replayed() { return this.mode !== 'live'; }
  _raw(wall) { return this.tA + (this.playing && !this.held ? (wall - this.wA) * this.rate : 0); }
  now(wall = Date.now()) {
    if (this.mode === 'live') return wall;
    let t = this._raw(wall);
    if (this.home === 'live' && t >= wall) { this.mode = 'live'; this.playing = true; this.rate = 1; this._emit(this._change, { kind: 'live' }); return wall; }
    if (this.t1 != null && t >= this.t1 - 1000) { t = this.t1 - 1000; this.tA = t; this.wA = wall; if (this.playing) { this.playing = false; this._emit(this._change, { kind: 'end' }); } }
    if (this.t0 != null && t < this.t0) t = this.t0;
    return t;
  }
  /** the interface of js/env/clock.js DataClock.traffic */
  displayTime(wall = Date.now()) { return this.now(wall); }
  _anchor(t, wall) { this.tA = t; this.wA = wall; }
  /** the operating day on screen (after a day change; no jump event) */
  setDay(t0, t1) { this.t0 = t0; this.t1 = t1; }
  setT(t, wall = Date.now(), { play = null } = {}) {
    if (this.t0 != null) t = Math.max(this.t0, Math.min(this.t1 - 1000, t));
    if (this.home === 'live' && t >= wall - 500) return this.live(wall);
    const wasLive = this.mode === 'live';
    this.mode = this.home === 'snapshot' && this.t0 === this.homeDay[0] ? 'snapshot' : 'replay';
    if (wasLive) this.rate = 1;
    if (play != null) this.playing = play;
    this._anchor(Math.round(t), wall);
    this._emit(this._jump, { t: Math.round(t), kind: 'set' }); this._emit(this._change, { kind: 'set' });
    return this.now(wall);
  }
  /** k = 0 pauses, else plays at k (1, 10, 60) */
  setSpeed(k, wall = Date.now()) {
    const t = this.now(wall), again = k > 0 && this.atEnd;   // (played on at the end of the day: from its start)
    if (this.mode === 'live') { if (k >= 1) return; this.mode = 'replay'; }   // (live cannot run ahead of the wall clock)
    this._anchor(again ? this.t0 : t, wall);
    if (k > 0) { this.rate = k; this.playing = true; } else this.playing = false;
    if (again) this._emit(this._jump, { t: this.t0, kind: 'again' });
    this._emit(this._change, { kind: 'speed' });
  }
  toggle(wall = Date.now()) { this.setSpeed(this.playing ? 0 : this.rate || 1, wall); }
  /** back to the home mode: the wall clock, or the snapshot's instant (paused) */
  live(wall = Date.now()) {
    this.rate = 1;
    if (this.home === 'live') { this.mode = 'live'; this.playing = true; }
    else { this.mode = 'snapshot'; this.playing = false; this.t0 = this.homeDay[0]; this.t1 = this.homeDay[1]; this._anchor(this.instant, wall); }
    this._emit(this._jump, { t: this.now(wall), kind: 'home' }); this._emit(this._change, { kind: 'home' });
    return this.now(wall);
  }
  /** freeze (true) / release (false) the time; the live clock is never frozen */
  hold(on, wall = Date.now()) {
    if (!!on === this.held) return;
    if (this.mode !== 'live') this._anchor(this._raw(wall), wall);
    this.held = !!on;
  }
  onJump(fn) { this._jump.add(fn); return () => this._jump.delete(fn); }
  /** any change of mode, speed or time (for the controls) */
  onChange(fn) { this._change.add(fn); return () => this._change.delete(fn); }
  _emit(S, e) { for (const f of S) { try { f(e); } catch (err) { console.warn('[clock]', err); } } }
}
