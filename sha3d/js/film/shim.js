// SHA Live 3D film recorder: the page's clocks. A classic script that runs before every script of the page (tools/film/record.mjs adds it; the app
// never loads it). Date.now() stands still from the start. performance.now(), timers and animation frames run normally while the page starts,
// except that no animation frame is delivered; after freeze() all of them belong to the recorder (js/film/film.js), and nothing in the page can tell how
// long a frame really took:
//   __film.wall      what Date.now() answers        __film.perf   what performance.now() answers (ms, fractions allowed)
//   __film.advance(ms)  moves performance.now() on and runs the timers that fall due       __film.frames()  runs the waiting animation frames once
//   __film.real      {now, sleep(ms)}: the machine's own time (waiting for downloads, measuring)
(() => {
  const W = window, P = performance, now0 = P.now.bind(P), sT = W.setTimeout.bind(W), cT = W.clearTimeout.bind(W), sI = W.setInterval.bind(W), cI = W.clearInterval.bind(W);
  const F = W.__film = { on: true, frozen: false, wall: Date.UTC(2026, 11, 22), perf: 0, raf: [], timers: new Map(), id: 1e6, real: { now: now0, sleep: (ms) => new Promise(r => sT(r, ms)) } };
  const D0 = Date; class FilmDate extends D0 { constructor(...a) { if (a.length) super(...a); else super(F.wall); } static now() { return F.wall; } } W.Date = FilmDate;
  P.now = () => (F.frozen ? F.perf : now0());
  W.requestAnimationFrame = (f) => { const id = ++F.id; F.raf.push([id, f]); return id; }; W.cancelAnimationFrame = (id) => { F.raf = F.raf.filter(x => x[0] !== id); };
  W.setTimeout = (f, ms = 0, ...a) => { if (!F.frozen) return sT(f, ms, ...a); const id = ++F.id; F.timers.set(id, { at: F.perf + Math.max(0, +ms || 0), f: () => f(...a) }); return id; };
  W.setInterval = (f, ms = 0, ...a) => { const id = ++F.id, e = { every: Math.max(1, +ms || 1), f: () => f(...a) }; e.at = P.now() + e.every; F.timers.set(id, e); return id; };   // (never before freeze: polls and tickers of a live page)
  W.clearTimeout = W.clearInterval = (id) => { if (!F.timers.delete(id)) { cT(id); cI(id); } };
  F.freeze = () => { F.perf = Math.ceil(now0() / 1000) * 1000; F.frozen = true; };
  F.advance = (ms) => { const end = F.perf + ms; for (let n = 0; n < 1000; n++) { let k = null, e = null; for (const [i, x] of F.timers) if (x.at <= end && (!e || x.at < e.at)) { k = i; e = x; } if (!e) break; F.perf = Math.max(F.perf, e.at); if (e.every) e.at += Math.max(e.every, ms); else F.timers.delete(k); try { e.f(); } catch (err) { console.error(err); } } F.perf = end; };
  F.frames = () => { const L = F.raf; F.raf = []; for (const [, f] of L) f(F.perf); return L.length; };
})();
