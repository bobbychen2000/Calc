// Looks at the built page as a viewer gets it (docs/phase6_page.md section 6): serve_page.mjs (wrapped page, content policy, web types only), headless Chromium, every
// request to another server refused and counted. Software rendering here is slow (seconds a frame): the times of frames say nothing about a real phone.
//
//   node tools/page/test_page.mjs --dev=desktop|phone|phone430|landscape [--run=load,views,model,touch,mem,fail,lean,frame,snapshot,lost] [--out=out/page_test] [--dpr=2] [--dir=out/page] [--only=tower+final28l]
//     load      a first visit over a 20 Mbit/s line: what the page says while it loads
//     views     load time, every view, card small and full, follow, sheets, settings, list -> screenshots and checks (targets >= 44 px, nothing off screen, the
//               followed aircraft in the free part of the screen, no sideways scroll)
//     touch     one finger turns, two fingers move and zoom, a tap selects, a pinch does not zoom the page, a finger on a label turns
//     model     every detailed aircraft of the recording from close (the page started where one is near)
//     mem       graphics memory at pixel ratio 3 (gpu_meter.js), at a moment with a detailed aircraft near            fail   model, photograph, pack and taxi graph files answered with 500, one after the other
//     lean      half-float render targets only, 4096-px textures, localStorage and sessionStorage throw
//     frame     inside a sandboxed frame, fetch() refused altogether       snapshot   #snapshot            lost   the graphics context is taken away and the page comes back
// Exit code 1 on a failed check, a console error, or a request that left the page.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { serve } from './serve_page.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), HWD = path.resolve(HERE, '..', '..'), require = createRequire(import.meta.url);
const o = (k, d = null) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const DEV = o('dev', 'desktop'), RUN = o('run', 'views').split(','), OUT = path.resolve(HWD, o('out', 'out/page_test')), DIR = path.resolve(HWD, o('dir', 'out/page')); fs.mkdirSync(OUT, { recursive: true });
const D = { desktop: [1280, 720, 1, false], phone: [390, 844, 3, true], phone430: [430, 932, 3, true], landscape: [844, 390, 3, true] }[DEV]; if (!D) throw new Error('--dev');
const [W, H, , mobile] = D, UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const pw = require('playwright'), hasWebKit = (() => { try { return fs.existsSync(pw.webkit.executablePath()); } catch (e) { return false; } })();
const say = (...a) => console.log(`[${DEV}]`, ...a), bad = []; const check = (ok, what) => { say(ok ? 'ok    ' : 'FAILED', what); if (!ok) bad.push(what); };
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--js-flags=--max-old-space-size=3000'] });
say('Chromium', browser.version(), mobile ? `with an iPhone profile (WebKit installed: ${hasWebKit})` : '');

async function open({ url = '', connect, fail = null, dpr = +(o('dpr') || (mobile ? 2 : 1)), frame = false, meter = false, wait = true, resume = null, mbit = 0, lean = false } = {}) {
  const S = await serve({ dir: DIR, connect: connect || "'self'", fail }), errors = [], foreign = [];
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile, userAgent: mobile ? UA : undefined }), page = await ctx.newPage(); page.setDefaultTimeout(0);
  await ctx.route((u) => !u.href.startsWith(S.url), (r) => { if (/^(data|blob):/.test(r.request().url())) return r.continue(); foreign.push(r.request().url()); r.abort(); });
  if (resume != null) await page.addInitScript((s) => { if (!sessionStorage.getItem('t0')) { sessionStorage.setItem('t0', '1'); sessionStorage.setItem('hwdlive.resume', JSON.stringify({ at: Date.now(), view: 'overview', startS: s })); } }, resume);
  if (lean) await page.addInitScript(() => {   // what a phone's browser may not offer: full-float render targets, linear filtering of float textures, big textures; and a store that throws
    const P = WebGL2RenderingContext.prototype, ge = P.getExtension, gp = P.getParameter, no = /^(EXT_color_buffer_float|OES_texture_float_linear)$/; P.getExtension = function (n) { return no.test(n) ? null : ge.call(this, n); }; P.getParameter = function (k) { return k === 0x0D33 ? 4096 : gp.call(this, k); };
    delete Uint8Array.fromBase64; for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('denied', 'SecurityError'); } }); });
  if (meter) await page.addInitScript({ path: path.join(HERE, 'gpu_meter.js') });
  page.on('console', m => { const t = m.text(); if (/GPU stall|GL Driver|Automatic fallback|swiftshader/i.test(t)) return; if (process.env.VERBOSE) say('console', m.type(), t.slice(0, 200)); if (/error|warning/.test(m.type())) errors.push(t.slice(0, 300)); }); page.on('pageerror', e => errors.push('page error: ' + e.message + ' ' + (e.stack || '').split('\n')[1]));
  if (mbit) await (await ctx.newCDPSession(page)).send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: mbit * 125000, uploadThroughput: mbit * 125000 });
  const t0 = Date.now(); await page.goto(S.url + (frame ? 'frame' : url)); let F = page; if (frame) { await page.waitForSelector('iframe'); F = page.frames().find(f => f !== page.mainFrame()); }
  const T = {}; if (wait) { await F.waitForFunction(() => window.__hwdReady || window.__hwdError, null, { timeout: 0, polling: 200 }); T.ready = Date.now() - t0; const e = await F.evaluate(() => window.__hwdError || null); if (e) errors.push('start: ' + e); }
  const E = (f, a) => F.evaluate(f, a), nap = (ms) => page.waitForTimeout(ms);
  const shot = async (n) => { const f = path.join(OUT, `${DEV}_${n}.png`); await page.screenshot({ path: f }); say('picture', path.relative(HWD, f)); };
  return { S, page, F, E, nap, shot, errors, foreign, T, close: async () => { await ctx.close(); S.close(); } };
}
const finish = async (p, name, allow = null) => { const er = allow ? p.errors.filter(e => !allow.test(e)) : p.errors; check(!er.length, `${name}: console clean${er.length ? ': ' + er.slice(0, 4).join(' || ') : ''}`); check(!p.foreign.length, `${name}: no request to another server${p.foreign.length ? ': ' + p.foreign.slice(0, 3).join(' ') : ''}`); const no = p.S.log.filter(l => l.code === 404); check(!no.length, `${name}: no file missing${no.length ? ': ' + no.map(l => l.rel).slice(0, 5).join(' ') : ''}`); await p.close(); };
const modelsIn = (p, ms = 240000) => p.F.waitForFunction(() => { const v = [...HWD.views.map.values()]; return !document.querySelector('#note:not([hidden]).load') && v.every(x => x.loaded !== false || x.error); }, null, { timeout: ms, polling: 1000 }).then(() => true, () => false);
// the camera has arrived (its flight is counted in frames, which are slow here)
const settle = async (p, ms = 90000) => { await p.nap(600); await p.F.waitForFunction(() => { const r = HWD.rig, f = r.mode === 'follow' ? (r.inset.bottom - r.inset.top) / 2 : 0; return !r.anim && Math.abs(r.lift - Math.max(-.4 * r.H, Math.min(.4 * r.H, f))) < 4; }, null, { timeout: ms, polling: 500 }).catch(() => say('(the camera had not arrived)')); await p.nap(900); };
// controls: size, inside the screen, not covered; and the page's own width
const scan = (p, state) => p.E(({ state, mobile }) => {
  const vw = innerWidth, vh = innerHeight, out = [], MIN = 44; let n = 0;
  for (const el of document.querySelectorAll('button, a[href], input, select, #list .row')) {
    if (!el.checkVisibility || !el.checkVisibility()) continue; const r = el.getBoundingClientRect(); if (!r.width || r.top >= vh - 0.5) continue;
    if (el.closest('#attrib') || (el.tagName === 'A' && el.closest('.pop') && !el.classList.contains('listen'))) continue;   // links inside a sentence
    let clip = false; for (let q = el.parentElement; q && q !== document.body; q = q.parentElement) { if (/(auto|scroll|hidden)/.test(getComputedStyle(q).overflowY)) { const a = q.getBoundingClientRect(); if (r.bottom <= a.top + 1 || r.top >= a.bottom - 1 || r.bottom > a.bottom + 1 || r.top < a.top - 1) clip = true; } } if (clip) continue;
    n++; const name = el.id || el.getAttribute('aria-label') || el.textContent.trim().slice(0, 18), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2), lab = el.type === 'checkbox' ? el.closest('label').getBoundingClientRect() : r;
    if (mobile && (lab.width < MIN - .5 || lab.height < MIN - .5)) out.push(`${state}: ${name} ${Math.round(r.width)}x${Math.round(r.height)}`); if (r.left < -.5 || r.right > vw + .5 || r.top < -.5 || r.bottom > vh + .5) out.push(`${state}: ${name} off screen`);
    if (t && !(el === t || el.contains(t) || t.contains(el)) && !(t.closest('#card') && el.closest('#panel')) && !t.closest('.pop')) out.push(`${state}: ${name} covered by ${t.id || t.className}`);
  }
  const cr = document.querySelector('#attrib').getBoundingClientRect(); if (cr.height > 60 || cr.height < 12 || cr.right > vw + .5) out.push(`${state}: credit line ${Math.round(cr.width)}x${Math.round(cr.height)}`);
  return { n, out, sw: document.documentElement.scrollWidth, vw };
}, { state, mobile });
const audit = async (p, state) => { const r = await scan(p, state); check(!r.out.length && r.sw <= r.vw, `${state}: ${r.n} controls >= 44 px, on screen, not covered; page ${r.sw} px wide of ${r.vw}${r.out.length ? ' -> ' + r.out.join(' | ') : ''}`); };
// where the selected aircraft is drawn, against the bars and sheets
const free = async (p, state) => { const r = await p.E(() => { const c = HWD.ui.covered(), id = HWD.qa.idOf ? null : 0, k = HWD.qa.selected && HWD.qa.selected(), s = k ? HWD.qa.screen(k) : null; return { c, s, H: innerHeight }; }); if (!r.s) { check(false, `${state}: the selected aircraft is not on the screen`); return; }
  const top = r.c.top, bot = r.H - r.c.bottom; check(r.s.y > top + 8 && r.s.y < bot - 8, `${state}: the aircraft at y ${Math.round(r.s.y)} px, free from ${Math.round(top)} to ${Math.round(bot)}`); };
const pick = (p, how) => p.E((how) => { const t = HWD.qa.tracks().filter(x => x.drawn && x.inView && Math.hypot(x.x, x.z) < 2500), q = how === 'air' ? t.filter(x => !x.ground) : how === 'PC12' ? t.filter(x => x.type === 'PC12') : t.filter(x => x.ground); return (q[0] || t[0] || {}).id ?? null; }, how);

// a first visit over a 20 Mbit/s line with 60 ms latency: the first screen, the moment the airport shows, what is said until the detailed aircraft are in
if (RUN.includes('load')) {
  const p = await open({ mbit: 20, wait: false }), t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1) + ' s', sent = () => (p.S.log.reduce((a, l) => a + l.sent, 0) / 1e6).toFixed(1) + ' MB sent'; await p.nap(700); await p.shot('00_boot'); let said = '', quiet = 0;
  for (let i = 0; i < 400; i++) { const s = await p.E(() => ({ m: (document.querySelector('#boot .msg') || document.querySelector('#loading .msg') || {}).textContent || '', n: (document.querySelector('#note:not([hidden])') || {}).textContent || '', r: !!window.__hwdReady, e: window.__hwdError })).catch(() => null); if (!s) { await p.nap(150); continue; }
    const t = s.r ? 'airport on the screen; ' + (s.n || 'nothing left to load') : s.m; if (t !== said) { say(at().padStart(7), '|', t, '|', sent()); if (s.r && !/^airport/.test(said)) await p.shot('00_airport'); said = t; } quiet = s.r && !s.n ? quiet + 1 : 0; if (s.e || quiet > 14) break; await p.nap(s.r ? 400 : 120); }
  await finish(p, 'load');
}
if (RUN.includes('views')) {
  const p = await open(); say(`ready in ${(p.T.ready / 1000).toFixed(1)} s (software rendering); files ${p.S.log.length}, ${(p.S.log.reduce((a, l) => a + l.sent, 0) / 1e6).toFixed(1)} MB sent`);
  if (o('only')) { for (const v of o('only').split('+')) { await p.E((v) => HWD.view(v, true), v); await p.nap(4500); await p.shot('02_view_' + v); } await finish(p, 'views'); process.exitCode = bad.length ? 1 : 0; await browser.close(); process.exit(); }
  await p.nap(5000); await p.shot('01_first'); await audit(p, 'overview'); say('aircraft files in:', await modelsIn(p));
  say('state', JSON.stringify(await p.E(() => ({ ...HWD.qa.counts().scope, drawn: HWD.qa.counts().drawn, render: HWD.qa.counts().render, scale: HWD.qa.counts().scale, status: document.querySelector('#status').innerText, clock: document.querySelector('#clock').innerText, mode: HWD.env.clock.mode }))));
  const txt = await p.E(() => document.body.innerText); check(!/\bN[1-9]\d{1,4}[A-Z]{0,2}\b/.test(txt), 'no registration-like text on the page');
  for (const v of ['tower', 'green', 'west', 'final28l', 'overview']) { await p.E((v) => HWD.view(v, true), v); await p.nap(4500); await p.shot('02_view_' + v); }
  const gnd = await pick(p, 'ground'); await p.E((id) => HWD.qa.select(id, true), gnd); await settle(p); await p.shot('03_card_ground'); await audit(p, 'card'); if (mobile) await free(p, 'card small');
  if (mobile && DEV !== 'landscape') { await p.page.tap('#card [data-act="more"]'); await settle(p); await p.shot('04_card_full'); await audit(p, 'card full'); await free(p, 'card full'); await p.page.tap('#card [data-act="more"]'); await p.nap(500); }
  const air = await pick(p, 'air'); await p.E((id) => HWD.qa.select(id, true), air); await p.nap(6000); await p.E(() => document.querySelector('#card [data-act="chase"]').click()); await settle(p); await p.shot('05_chase_air'); if (mobile) await free(p, 'chase');
  for (const [b, n] of [['#btn-about', 'about'], ['#btn-atc', 'atc'], ['#statsbtn', 'stats'], ['#btn-settings', 'settings']]) {
    if (n === 'about' || n === 'stats' || n === 'settings') { await p.E(() => document.querySelector('#card [data-act="close"]') && document.querySelector('#card [data-act="close"]').click()); await p.nap(800); }
    await p.E((b) => document.querySelector(b).click(), b); await p.nap(2500); await p.shot('06_' + n); await audit(p, n);
    if (n === 'about') { const t = await p.E(() => document.querySelector('#about').innerText); check(/recorded hour/i.test(t) && /ODbL/.test(t) && /paint is generic/i.test(t) && /Mictronics/.test(t), 'About: recorded hour, notices, generic paint');
      await p.E(() => { const a = document.querySelector('#about'); a.scrollTop = a.scrollHeight * 0.35; }); await p.nap(400); await p.shot('06_about2'); await p.E(() => { const a = document.querySelector('#about'); a.scrollTop = a.scrollHeight; }); await p.nap(400); await p.shot('06_about3'); }
    await p.E(() => { for (const q of document.querySelectorAll('.pop')) q.hidden = true; }); await p.nap(300);
  }
  if (mobile) { const g = await pick(p, 'ground'); await p.E((id) => HWD.qa.select(id, true), g); await settle(p); await p.E(() => document.querySelector('#btn-atc').click()); await settle(p); await p.shot('07_atc_with_aircraft'); await free(p, 'ATC sheet over a selected aircraft'); await p.E(() => { document.querySelector('#atc').hidden = true; document.querySelector('#card [data-act="close"]').click(); }); await p.nap(500); }
  if (mobile) { await p.E(() => document.querySelector('#grab').click()); await p.nap(3500); await p.shot('08_list'); await audit(p, 'list'); }
  await finish(p, 'views');
}
// when a type with a detailed model is within 2.2 km of the airport: { type: [recording times] }, from the page's own file
const nearby = () => {
  const pack = JSON.parse(fs.readFileSync(path.join(DIR, 'data/recorded_hour.json'), 'utf8')), M = JSON.parse(fs.readFileSync(path.join(DIR, 'assets/manifest.js'), 'utf8').match(/export const ASSETS = (.*);/)[1]), have = new Set(Object.keys(M).filter(k => M[k].model).map(k => path.basename(k, '.glb').toUpperCase()));
  const seen = {}, st = {}, C = pack.center; for (const e of pack.events) for (const [k, ch] of e.p.d) { const a = st[k] ||= {}; Object.assign(a, ch); if (have.has(a.t) && a.lat && Math.hypot((a.lat - C.lat) * 111, (a.lon - C.lon) * 88) < 2.2) (seen[a.t] ||= []).push(e.T); }
  return { pack, seen };
};
// a detailed aircraft from close: the page is started at a place of the recording where one is near the airport (found in the page's own file, not printed)
if (RUN.includes('model')) {
  const { pack, seen } = nearby();
  for (const t of Object.keys(seen)) { const q = seen[t], at = Math.max(0, q[Math.floor(q.length * 0.4)] - pack.from - 25);
    const p = await open({ resume: at }); await p.nap(5000); let id = null; for (let i = 0; i < 60 && id == null; i++) { id = await p.E((t) => (HWD.qa.tracks().find(x => x.type === t && x.drawn && Math.hypot(x.x, x.z) < 3000) || {}).id ?? null, t); await p.nap(1500); }
    if (id == null) { check(false, `${t}: not on the screen near the airport`); await finish(p, t); continue; }
    await p.E((id) => HWD.qa.select(id, true), id); await p.nap(1500); await p.shot('09_loading_' + t); say(t, 'line while loading:', await p.E(() => document.querySelector('#note').textContent)); check(await modelsIn(p), `${t}: the detailed model arrived`); await p.E(() => { HWD.rig.dist = 26; HWD.rig.pitch = 0.2; }); await settle(p); await p.shot('09_model_' + t); say(t, 'card:', await p.E(() => (document.querySelector('#card .model') || {}).textContent));
    await finish(p, 'model ' + t); }
}
if (RUN.includes('mem')) {
  const p = await open({ dpr: D[2], meter: true, url: '?fixedres=1', resume: (() => { const { pack, seen } = nearby(), all = Object.values(seen).sort((a, b) => a.length - b.length)[0]; return all ? Math.max(0, all[all.length >> 1] - pack.from - 25) : 0; })() }); await p.nap(6000); await modelsIn(p); await p.nap(4000); const g = await p.E(() => ({ m: [...new Set([...HWD.views.map.values()].filter(v => v.loaded).map(v => v.T.type))], g: __gpu(), c: HWD.qa.counts().render, cv: [document.querySelector('#gl').width, document.querySelector('#gl').height] }));
  const mb = (x) => (x / 1e6).toFixed(0) + ' MB'; say(`detailed models on the screen: ${g.m.join(', ') || 'none'}`); say(`pixel ratio ${D[2]}: canvas ${g.cv.join(' x ')}, render ${g.c.join(' x ')}`); say(`graphics memory asked for: ${mb(g.g.total)} (peak ${mb(g.g.peak)}): textures ${mb(g.g.textures)}, renderbuffers ${mb(g.g.renderbuffers)}, meshes ${mb(g.g.buffers)}; canvas buffers about ${mb(g.cv[0] * g.cv[1] * 12)} more`); for (const l of g.g.list) say('   ', l);
  if (mobile) check(g.g.total + g.cv[0] * g.cv[1] * 12 < 660e6, 'phone: graphics memory inside the budget'); await finish(p, 'mem');
}
if (RUN.includes('touch')) {
  const p = await open(), c = await p.page.context().newCDPSession(p.page), send = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q[0], y: q[1], id: i })) }); await p.nap(3000);
  const cam = () => p.E(() => ({ yaw: HWD.rig.yaw, pitch: HWD.rig.pitch, dist: HWD.rig.dist, t: HWD.rig.target.slice(), z: visualViewport.scale, sx: scrollX, sy: scrollY })), X = W / 2, Y = H * 0.5;
  const drag = async (a, b, n = 6) => { await send('touchStart', a); for (let i = 1; i <= n; i++) { await send('touchMove', a.map((q, k) => [q[0] + (b[k][0] - q[0]) * i / n, q[1] + (b[k][1] - q[1]) * i / n])); await p.nap(60); } await send('touchEnd', []); await p.nap(1500); };
  let a = await cam(); await drag([[X, Y]], [[X + 90, Y + 30]]); let b = await cam(); check(Math.abs(b.yaw - a.yaw) > 0.2 && Math.hypot(b.t[0] - a.t[0], b.t[2] - a.t[2]) < 1, `one finger turns (${((b.yaw - a.yaw) * 57.3).toFixed(0)} deg), the place stays`);
  a = await cam(); await drag([[X - 40, Y], [X + 40, Y]], [[X - 40 + 50, Y + 60], [X + 40 + 50, Y + 60]]); b = await cam(); check(Math.hypot(b.t[0] - a.t[0], b.t[2] - a.t[2]) > 20 && Math.abs(b.dist / a.dist - 1) < 0.06 && Math.abs(b.yaw - a.yaw) < 0.03, `two fingers move the view (${Math.hypot(b.t[0] - a.t[0], b.t[2] - a.t[2]).toFixed(0)} m), no turn, no zoom`);
  a = await cam(); await drag([[X - 40, Y], [X + 40, Y]], [[X - 120, Y], [X + 120, Y]]); b = await cam(); check(b.dist < a.dist * 0.5 && b.z === 1 && b.sx === 0 && b.sy === 0, `pinch zooms the view (x${(a.dist / b.dist).toFixed(1)}), not the page (scale ${b.z})`);
  const none = await p.E(() => HWD.ui.sel == null); check(none, 'no gesture selected an aircraft'); await p.E(() => HWD.view('overview', true)); await p.nap(3000);
  const L = await p.E(() => HWD.ui.boxes.map(q => ({ id: q.id, x: (q.b[0] + q.b[2]) / 2, y: (q.b[1] + q.b[3]) / 2 })).find(q => q.y > 230 && q.y < innerHeight - 220) || null);
  if (L) { a = await cam(); await drag([[L.x, L.y]], [[L.x + 60, L.y]]); b = await cam(); check(Math.abs(b.yaw - a.yaw) > 0.15, 'a finger that starts on a label turns the view'); await p.E(() => HWD.view('overview', true)); await p.nap(2500);
    const q = await p.E(() => HWD.ui.boxes.map(q => ({ id: q.id, x: (q.b[0] + q.b[2]) / 2, y: (q.b[1] + q.b[3]) / 2 })).find(q => q.y > 230 && q.y < innerHeight - 220) || null); if (q) { const d = send('touchStart', [[q.x, q.y]]); await new Promise(r => setTimeout(r, 60)); await Promise.all([d, send('touchEnd', [])]);   /* (not waited for: the answer comes a slow frame later, and a long press is no tap) */ await settle(p); check(await p.E((id) => HWD.qa.selected() === id, q.id), 'a tap on a label selects its aircraft'); await free(p, 'after the tap'); await p.shot('10_tap'); } }
  await p.page.evaluate(() => { document.querySelector('#gl').style.height = '80%'; }); await p.nap(3000); const z = await p.E(() => [document.querySelector('#gl').clientHeight, HWD.rig.H, document.querySelector('#gl').height / document.querySelector('#gl').width - document.querySelector('#gl').clientHeight / document.querySelector('#gl').clientWidth]); check(z[0] === z[1] && Math.abs(z[2]) < 0.01, `a canvas that changes its height is followed (${z[0]} px)`);
  await finish(p, 'touch');
}
if (RUN.includes('lean')) { const p = await open({ lean: true }); await p.nap(5000); await modelsIn(p); const s = await p.E(() => ({ n: HWD.qa.counts().drawn, half: !!HWD.R.skyBase, g: HWD.world.groundMode })); check(s.n > 3 && s.g === 'naip', `without full-float targets and without any store: ${s.n} aircraft, ground ${s.g}`); await p.E(() => HWD.view('final28l', true)); await p.nap(4000); await p.shot('16_lean'); await finish(p, 'lean'); }
if (RUN.includes('snapshot')) { const p = await open({ url: '#snapshot' }); await p.nap(6000); await modelsIn(p); const s = await p.E(() => ({ a: HWD.qa.sceneTime(), st: document.querySelector('#status').innerText, n: HWD.qa.counts().drawn, sel: document.querySelector('[data-set="mode"]').value })); await p.nap(4000); const b = await p.E(() => HWD.qa.sceneTime()); check(s.a === b && s.n > 5 && s.sel === 'snapshot', `one instant, frozen: ${s.n} aircraft, "${s.st}"`); await p.shot('11_snapshot'); await p.E(() => document.querySelector('#btn-about').click()); await p.nap(1500); await p.shot('11_snapshot_about');
  await p.E(() => { document.querySelector('#about').hidden = true; const m = document.querySelector('[data-set="mode"]'); m.value = 'replay'; m.dispatchEvent(new Event('change', { bubbles: true })); }); await p.nap(3000); await p.F.waitForFunction(() => window.__hwdReady, null, { timeout: 0 }); check(await p.E(() => HWD.env.clock.mode === 'replay' && location.hash === '#replay'), 'the settings change it to the recorded hour');
  await p.E(() => { window.__old = 1; const m = document.querySelector('[data-set="jump"]'); m.value = '1800'; m.dispatchEvent(new Event('change', { bubbles: true })); }); await p.F.waitForFunction(() => !window.__old && window.__hwdReady, null, { timeout: 0, polling: 300 }); await p.nap(5000); const j = await p.E(() => ({ m: (HWD.qa.sceneTime() - window.__hwdReplay.from) / 60e3, n: HWD.qa.counts().drawn })); check(j.m >= 29.9 && j.m < 33 && j.n > 3, `the settings go to the middle of the hour: minute ${j.m.toFixed(1)}, ${j.n} aircraft`); await finish(p, 'snapshot'); }
if (RUN.includes('frame')) { const p = await open({ frame: true, connect: "'none'" }); await p.nap(6000); say('aircraft files in:', await modelsIn(p)); const s = await p.E(() => ({ n: HWD.qa.counts().drawn, g: HWD.world.groundMode, m: [...HWD.views.map.values()].filter(v => v.loaded).length })); check(s.n > 3 && s.g === 'naip' && s.m > 0, `in a sandboxed frame without fetch(): ${s.n} aircraft, ground ${s.g}, ${s.m} detailed`); await p.shot('12_frame'); await finish(p, 'frame', /allow-scripts and allow-same-origin/); }
if (RUN.includes('fail')) for (const [n, re, want] of [['model', new RegExp((Object.entries(nearby().seen).sort((a, b) => b[1].length - a[1].length)[0] || ['none'])[0] + '\\.glb\\.\\d+\\.js', 'i'), /did not load/], ['photograph', /naip.*\.jpg/, /photograph did not load/], ['traffic', /assets\/pack\.js/, /traffic did not load/], ['graph', /hwd_taxigraph\.js/, null]]) {
  const p = await open({ fail: re }); let note = ''; for (let i = 0; i < 40 && !(want && want.test(note)); i++) { await p.nap(1500); note = await p.E(() => document.querySelector('#note').textContent); if (!want && i > 3) break; } const s = await p.E(() => HWD.qa.counts().drawn);
  check(!want || want.test(note), `${n} file missing: the page runs, ${s} aircraft drawn, says "${note}"`); await p.shot('13_fail_' + n); await finish(p, 'fail ' + n, /500|did not load|not loaded|Failed to load|NAIP|taxi graph/); }
if (RUN.includes('lost')) { const p = await open(); await p.nap(9000); await p.E(() => HWD.view('green', true)); const t = await p.E(() => HWD.qa.sceneTime()); await p.E(() => { window.__old = 1; const e = document.querySelector('#gl').getContext('webgl2').getExtension('WEBGL_lose_context'); e.loseContext(); }); await p.nap(700); await p.shot('14_lost'); await p.F.waitForFunction(() => !window.__old && window.__hwdReady, null, { timeout: 0, polling: 300 }); await p.nap(4000); const b = await p.E(() => ({ t: HWD.qa.sceneTime(), v: (document.querySelector('#views .on') || {}).dataset, r: HWD.qa.counts().render })); check(b.v && b.v.view === 'green' && b.t >= t - 3000 && b.t < t + 120000, `after a lost context the page is back: view ${b.v && b.v.view}, ${((b.t - t) / 1000).toFixed(0)} s on in the recording, render ${b.r.join(' x ')}`); await p.shot('15_back'); await finish(p, 'lost', /CONTEXT_LOST|context/i); }
await browser.close(); say(bad.length ? `${bad.length} FAILED` : 'all checks passed'); for (const b of bad) say('  ', b); process.exit(bad.length ? 1 : 0);
