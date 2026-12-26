// First script of the published page (tools/page/build_page.mjs copies it to out/page/boot.js; docs/phase6_page.md section 2). It stands between the app, which
// asks for its data with fetch(), and a host that serves only web types (js, css, json, images; no .glb, .bin or .gz) and lets the page ask no other server:
//  - fetch() of a file named in assets/manifest.js is answered from JS modules (binary files as base64, in parts, `export default '...'`), with three tries a
//    part; the detailed aircraft wait until the airport is on the screen; at most two of them at a time;
//  - window.HWD_ASSETS = { state() -> { bytes, got, failed }, onchange }: how much of the aircraft files asked for has arrived (js/live/app.js notes);
//  - any other address: the page's own files as they are, everything else refused here (nothing in the app asks for it in the two modes of the page);
//  - window.HWD_PAGE for js/live/entry.js; the replay script early, where it is needed; the first screen's progress line and its error with a button to try again.
import { ASSETS, PAGE } from './assets/manifest.js';

const ROOT = new URL('.', import.meta.url), sleep = (ms) => new Promise(r => setTimeout(r, ms));
const boot = document.getElementById('boot'), say = (t) => { const m = boot && boot.querySelector('.msg'); if (m) m.textContent = t; };

// ---------------------------------------------------------------- the files of the page
const S = { bytes: 0, got: 0, failed: 0, open: 0 };
const A = window.HWD_ASSETS = { state: () => ({ bytes: S.bytes, got: S.got, failed: S.failed }), onchange: null };
const changed = () => { if (A.onchange) try { A.onchange(); } catch (e) { console.error(e); } };
const onScreen = (async () => { const t0 = performance.now(); while (!window.__hwdReady && performance.now() - t0 < 40000) await sleep(120); })();
let slots = 2; const queue = [];
const enter = () => slots > 0 ? (slots--, Promise.resolve()) : new Promise(r => queue.push(r));
const leave = () => { const n = queue.shift(); if (n) n(); else slots++; };
async function part(p) {   // a module that failed to load is remembered as failed by some browsers: the second and third try ask under another address
  for (let i = 0; ; i++) { try { return (await import(new URL(p.f + (i ? '?try=' + i : ''), ROOT).href)).default; } catch (e) { if (i === 2) throw new Error('file ' + p.f + ' did not load'); await sleep(700 * (i + 1)); } }
}
function unbase64(s, out, at) {
  if (Uint8Array.fromBase64) { const u = Uint8Array.fromBase64(s); out.set(u, at); return u.length; }
  const b = atob(s), n = b.length; for (let i = 0; i < n; i++) out[at + i] = b.charCodeAt(i); return n;
}
async function answer(a) {
  const head = { status: 200, headers: { 'Content-Type': a.type } };
  if (a.text) return new Response(await part(a.parts[0]), head);
  const big = !!a.model; if (big) { S.open++; S.bytes += a.bytes; changed(); await onScreen; await enter(); }
  let mine = 0; try {
    const out = new Uint8Array(a.bytes); let at = 0;
    for (const p of a.parts) { at += unbase64(await part(p), out, at); if (big) { S.got += p.n; mine += p.n; changed(); } await sleep(0); }
    if (at !== a.bytes) throw new Error(`${at} of ${a.bytes} bytes`);
    return new Response(out.buffer, head);
  } catch (e) { if (big) { S.failed++; S.got += a.bytes - mine; } throw e; }
  finally { if (big) { leave(); if (--S.open === 0) S.bytes = S.got = 0; changed(); } }
}
const nameOf = (u) => { if (ASSETS[u]) return u; try { const x = new URL(u, document.baseURI); return x.origin === ROOT.origin && x.pathname.startsWith(ROOT.pathname) ? decodeURIComponent(x.pathname.slice(ROOT.pathname.length)) : null; } catch (e) { return null; } };
const real = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const u = String((input && input.url) || input), n = nameOf(u);
  if (n && ASSETS[n]) return answer(ASSETS[n]);
  if (n && /^api\//.test(n)) return new Response('{"error":"no relay on this page"}', { status: 404, headers: { 'Content-Type': 'application/json' } });
  if (n) return real(input, init);
  throw new TypeError('this page asks no other server');
};

// ---------------------------------------------------------------- the page around the app
// the script that plays the hour is fetched along with the others - but not for the frozen instant, which never uses it (the mode as js/live/entry.js finds it)
{ let m = location.hash.slice(1); if (m !== 'replay' && m !== 'snapshot') try { m = JSON.parse(sessionStorage.getItem('hwdlive.mode') || 'null'); } catch (e) { }
  if (m !== 'snapshot') { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = 'out/replay/replay_shim.js'; document.head.appendChild(l); } }
window.HWD_PACK = PAGE.pack;
window.HWD_PAGE = { mode: 'replay', imageWaitS: 6, from: PAGE.from, about: (html, mode) => {
  // the page's own section first, in place of the app's first paragraph (it says the same of the recording), and in place of its sentence on paint, which names types that this page may not hold
  const own = PAGE.about.replace(/<([a-z]+) data-mode="([a-z]+)">([\s\S]*?)<\/\1>/g, (m, t, k, x) => k === mode ? `<${t}>${x}</${t}>` : '');
  return html.replace(/<\/h3>\s*<p>Hayward Executive Airport[\s\S]*?<\/p>/, '</h3>').replace(/<li><b>The paint is not the aircraft's own\.<\/b>[\s\S]*?<\/li>\s*/, '').replace(/<\/h3>/, (h) => h + own);
} };

const t = setInterval(() => {   // honest progress of the first screen: the program files that have arrived
  if (!document.getElementById('boot')) { clearInterval(t); return; }
  const got = new Set(performance.getEntriesByType('resource').filter(e => e.responseEnd > 0).map(e => nameOf(e.name))); let n = 0; for (const f of PAGE.code) if (got.has(f)) n++;
  say(n < PAGE.code.length ? `Loading the airport: ${n} of ${PAGE.code.length} files` : 'Starting…');
}, 150);
import('./js/live/entry.js').catch((e) => {
  console.error(e); clearInterval(t); window.__hwdError = String(e && e.message || e);
  if (boot) { say('The page did not load completely.'); const b = document.createElement('button'); b.textContent = 'Try again'; b.onclick = () => location.reload(); boot.querySelector('.msg').append(document.createElement('br'), b); }
});
