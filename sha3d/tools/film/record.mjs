// SHA Live 3D film recorder: one browser, one piece of a film. Renders frames of a shot list and writes video pieces, stills, and one JSON line per frame.
// Several pieces one after the other: tools/film/render.mjs. The browser needs the graphics driver of this machine: SOFTGL=1 = Mesa in software.
//   SOFTGL=1 node tools/film/record.mjs <list.json> --out <dir> [options]
//     --size 1920x1080   --n 4 (sub-frames)   --msaa 0|4   --shutter 0.5   --quality ultra|high|medium   --fps 24
//     --scale 0.75 (every sub-frame is drawn at 0.75 of the size per side; their offsets add up to the full detail: use 6 or more)
//     --aniso 2 (0: as the app sets it; in a software driver 4-8 double the time of the ground, and with several sub-frames nobody sees a difference)
//     --shots a,b        only these shots      --frames 0-149   film frames of the whole list (both ends included)
//     --stills s07@1.2,s09,...   single pictures instead of video: shot@film second (no second: the middle; shot@* = start, middle, end)
//     --draft            640x360, 8 frames a second, one sub-frame, medium quality (unless given)
//     --crf 12  --preset slow  --png (also every frame as PNG)  --post '{"grain":0}'  --profile  --keep (draw again what is already there)
// Files in <dir>: <shot>.<first>-<last>.mp4 (frame numbers in the shot), <shot>.<first>-<last>.jsonl; stills <shot>_<frame>.png and stills.jsonl.
// A piece is written under a .part name and renamed when it is complete, so what has its final name is whole; a second run leaves it alone.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { spawn, spawnSync } from 'node:child_process'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), SHA3D = path.resolve(HERE, '../..'), ROOT = path.resolve(SHA3D, '..'), APP = '/' + path.basename(SHA3D) + '/';
export function args(argv) { const o = { _: [] }; for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (!a.startsWith('--')) { o._.push(a); continue; } const [k, v] = a.slice(2).split('='); o[k] = v !== undefined ? v : argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') && !['draft', 'png', 'profile', 'keep', 'costs', 'verbose'].includes(k) ? argv[++i] : true; } return o; }
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };

/** static files of the repository (never refs/), no /api, and the pictures of the page */
export async function serve(onPicture) {
  const server = http.createServer((req, res) => {
    let p; try { p = path.posix.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)); } catch (e) { res.statusCode = 400; return res.end(); }
    if (req.method === 'POST' && p === '/film-picture') { const L = []; req.on('data', c => L.push(c)); req.on('end', async () => { try { await onPicture(Buffer.concat(L)); res.end('ok'); } catch (e) { res.statusCode = 500; res.end(String(e)); } }); return; }
    if (p === '/film-blank') { res.setHeader('Content-Type', 'text/html'); return res.end('<!doctype html>'); }
    if (/(^|\/)(refs|api)(\/|$)/i.test(p)) { res.statusCode = 404; return res.end(); } const f = path.join(ROOT, p); if (!f.startsWith(ROOT + path.sep)) { res.statusCode = 403; return res.end(); }
    fs.readFile(f, (e, d) => { if (e) { res.statusCode = 404; return res.end(); } res.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); res.setHeader('Cache-Control', 'no-store'); res.end(d); });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); return { base: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}
/** what this process has started (the browser with its graphics process): resident memory (MB), processor time so far (s, all cores) */
const tree = () => { const T = spawnSync('ps', ['-eo', 'pid=,ppid=,rss=,cputimes='], { encoding: 'utf8' }).stdout.trim().split('\n').map(l => l.trim().split(/\s+/).map(Number)), S = new Set([process.pid]); let mb = 0, cpu = 0; for (let k = 0; k < 6; k++) for (const [p, q] of T) if (S.has(q)) S.add(p); for (const [p, , r, c] of T) if (S.has(p) && p !== process.pid) { mb += r / 1024; cpu += c; } return { mb: Math.round(mb), cpu }; };
/** a picture without any light and dark in it is no picture: a browser that has lost its graphics context goes on with black ones and says nothing */
export const empty = (b) => { let lo = 255, hi = 0; for (let i = 0; i < b.length; i += 4 * 997) { const v = Math.max(b[i], b[i + 1], b[i + 2]); if (v < lo) lo = v; if (v > hi) hi = v; } return hi - lo < 3 ? `an empty picture (${lo} to ${hi})` : ''; };
function ffmpeg(a, file) { const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a, file], { stdio: ['pipe', 'inherit', 'inherit'] }); const done = new Promise((ok, no) => { p.on('error', no); p.on('close', c => (c ? no(new Error('ffmpeg ended with ' + c + ' for ' + file)) : ok())); }); done.catch(() => {}); p.stdin.on('error', () => {}); return { put: (b) => new Promise(r => (p.stdin.write(b) ? r() : p.stdin.once('drain', r))), end: () => { p.stdin.end(); return done; }, kill: () => p.kill() }; }

export async function record(list, o) {
  const draft = !!o.draft, [W, H] = String(o.size || (draft ? '640x360' : (list.film.size || [1280, 720]).join('x'))).split('x').map(Number), fps = +(o.fps || (draft ? 8 : list.film.fps || 24)), n = +(o.n || (draft ? 1 : 4)), msaa = +(o.msaa ?? (n > 2 ? 0 : 4)), quality = o.quality || (draft ? 'medium' : 'ultra');
  if (W % 2 || H % 2) throw new Error('the size must be even'); const out = path.resolve(o.out || path.join(SHA3D, 'out/film/rec/run')); fs.mkdirSync(out, { recursive: true }); const say = (m) => console.log(`[film ${new Date().toISOString().slice(11, 19)}] ${m}`);
  // ---- what to draw: jobs [{id, a, b}] (frames of a shot) or stills [{id, k}]
  const F = []; { let t = 0; for (const s of list.shots) { const fr = Math.round(s.dur * fps); F.push({ id: s.id, frame0: Math.round(t * fps), frames: fr, dur: s.dur }); t += +s.dur; } }
  const only = o.shots ? String(o.shots).split(',') : null, [f0, f1] = o.frames ? String(o.frames).split('-').map(Number) : [0, 1e9]; for (const s of only || []) if (!F.some(f => f.id === s)) throw new Error('no shot ' + s);
  let jobs = [], stills = []; if (o.stills) for (const w of o.stills === true ? F.map(f => f.id) : String(o.stills).split(',')) { const [sid, at] = w.split('@'), f = F.find(f => f.id === sid); if (!f) throw new Error('no shot ' + sid); for (const t of at === '*' ? [0, f.dur / 2, f.dur] : [at === undefined ? f.dur / 2 : +at]) stills.push({ id: sid, k: Math.max(0, Math.min(f.frames - 1, Math.round(t * fps))) }); }
  else for (const f of F) { if (only && !only.includes(f.id)) continue; const a = Math.max(0, f0 - f.frame0), b = Math.min(f.frames - 1, f1 - f.frame0); if (b >= a) jobs.push({ id: f.id, a, b }); }
  const name = (j) => `${j.id}.${String(j.a).padStart(4, '0')}-${String(j.b).padStart(4, '0')}`, order = F.map(f => f.id); if (!o.keep) jobs = jobs.filter(j => !(fs.existsSync(path.join(out, name(j) + '.mp4')) && fs.existsSync(path.join(out, name(j) + '.jsonl')))); stills.sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id) || x.k - y.k);
  if (!jobs.length && !stills.length) { say('nothing to do'); return { frames: 0 }; }
  // ---- the browser
  let chromium; const rq = createRequire(import.meta.url); ({ chromium } = rq(process.env.PLAYWRIGHT_MODULE || 'playwright')); let picture = null; const srv = await serve(async (b) => { if (b.length !== W * H * 4) throw new Error(`a picture of ${b.length} bytes`); const why = empty(b); if (why) { errors.push(why); throw new Error(why); } await picture(b); });
  const gpu = process.env.SOFTGL ? ['--use-gl=angle', '--use-angle=gl-egl'] : [], env = process.env.SOFTGL ? { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', GALLIUM_DRIVER: 'llvmpipe', LP_NUM_THREADS: process.env.LP_NUM_THREADS || '4' } : process.env, tB = Date.now();
  const browser = await chromium.launch({ args: [...gpu, '--ignore-gpu-blocklist', '--js-flags=--max-old-space-size=4000', '--disable-gpu-watchdog', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-gpu-process-crash-limit'], env }), errors = []; const stat = { frames: 0, ms: 0 };
  try {
    const page = await (await browser.newContext({ viewport: { width: 480, height: 270 }, deviceScaleFactor: 1 })).newPage(); page.setDefaultTimeout(0);   // (a small window: the picture is drawn at its own size and never shown)
    page.on('console', m => { const t = m.text(); if (/GPU stall|GL Driver|Automatic fallback|fonts\.g/.test(t)) return; if (m.type() === 'error' && !/404/.test(t)) errors.push(t); if (o.verbose || m.type() === 'error' || m.type() === 'warning') console.log('[page]', t.slice(0, 600)); }); page.on('pageerror', e => { errors.push(e.message); console.log('[pageerror]', e.message, (e.stack || '').split('\n').slice(1, 3).join(' | ')); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' })); await page.addInitScript({ path: path.join(SHA3D, 'js/film/shim.js') }); await page.addInitScript((k) => { window.SHA_HARNESS = { traffic: true, identity: false }; if (k) { const P = WebGL2RenderingContext.prototype, f = P.texParameterf; P.texParameterf = function (t, n, v) { return f.call(this, t, n, n === 0x84FE ? Math.min(v, k) : v); }; } }, +(o.aniso ?? 2));   // (0x84FE: the anisotropy of a texture; every step of it costs a software driver a full set of samples)
    await page.goto(`${srv.base}${APP}live.html?mode=snapshot&fixedres=1&traffic=1&identity=0&speed=0&quality=${quality}&day=${list.film.day}`); await page.waitForFunction(() => window.__shaReady || window.__shaError, null, { polling: 200 }); const err = await page.evaluate(() => window.__shaError || null); if (err) throw new Error(err);
    const opt = { W, H, scale: +(o.scale || 1), n, msaa, fps, shutter: +(o.shutter ?? 0.5), post: o.post ? JSON.parse(o.post) : {}, profile: !!o.profile };
    const info = await page.evaluate(async ([app, list, opt]) => { const { start } = await import(app + 'js/film/film.js'); const f = await start(list, opt); return f.info(); }, [APP, list, opt]); say(`ready in ${((Date.now() - tB) / 1000).toFixed(0)} s: ${JSON.stringify(info)}`);
    const enter = async (sid) => { const r = await page.evaluate((s) => FILM.enter(s), sid); say(`shot ${sid}: ${r.steps} steps, ${(r.ms / 1000).toFixed(1)} s to settle, ${r.aircraft} aircraft`); }, check = () => { if (errors.length) throw new Error('the page reported: ' + errors.slice(0, 3).join(' | ').slice(0, 800)); };
    const draw = async (k) => { const t = performance.now(), r = await page.evaluate(async (k) => { const r = await FILM.frame(k); await FILM.send('/film-picture'); return r; }, k); r.ms = Math.round(performance.now() - t); return r; };   // (the whole way: the graphics driver works on after the page has given its orders)
    // ---- single pictures
    let cur = null; for (const s of stills) {
      if (cur !== s.id) { await enter(s.id); cur = s.id; } const f = path.join(out, `${s.id}_${String(s.k).padStart(4, '0')}.png`), ff = ffmpeg(['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-i', '-', '-vf', 'vflip', '-pix_fmt', 'rgb24', '-frames:v', '1'], f); picture = ff.put;
      const row = await draw(s.k); await ff.end(); check(); fs.appendFileSync(path.join(out, 'stills.jsonl'), JSON.stringify(row) + '\n'); stat.frames++; stat.ms += row.ms; say(`still ${f}  ${row.local} rate ${row.rate} ${(row.ms / 1000).toFixed(1)} s`); if (o.profile) say(JSON.stringify(await page.evaluate(() => FILM.prof()))); if (o.costs) say('costs (ms, calls, triangles)\n' + (await page.evaluate((k) => FILM.costs(k), s.k)).map(c => c.join('  ')).join('\n'));
    }
    // ---- video
    for (const j of jobs) {
      await enter(j.id); for (let k = Math.max(0, j.a - 240); k < j.a - 1; k++) await page.evaluate((k) => FILM.skip(k), k); const base = path.join(out, name(j)), rows = []; const inp = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-'];
      const ff = ffmpeg([...inp, '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', o.preset || (draft ? 'veryfast' : 'slow'), '-crf', String(o.crf ?? (draft ? 20 : 12)), '-g', String(fps), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-f', 'mp4'], base + '.mp4.part');
      const pf = o.png ? ffmpeg([...inp, '-vf', 'vflip', '-pix_fmt', 'rgb24', '-start_number', String(j.a)], path.join(out, `${j.id}_%04d.png`)) : null; picture = async (b) => { await ff.put(b); if (pf) await pf.put(b); }; const t0 = Date.now(), c0 = tree().cpu;
      try { for (let k = j.a; k <= j.b; k++) { const r = await draw(k); check(); rows.push(JSON.stringify(r)); stat.frames++; stat.ms += r.ms; if (o.verbose || (k - j.a) % 24 === 0) say(`${j.id} ${k}/${j.b}  ${r.local}  ${(r.ms / 1000).toFixed(1)} s`); } await ff.end(); if (pf) await pf.end(); } catch (e) { ff.kill(); if (pf) pf.kill(); throw e; }
      fs.writeFileSync(base + '.jsonl', rows.join('\n') + '\n'); fs.renameSync(base + '.mp4.part', base + '.mp4'); const T = tree(); say(`done ${base}.mp4: ${rows.length} frames, ${((Date.now() - t0) / 1000 / rows.length).toFixed(2)} s each (${((T.cpu - c0) / rows.length).toFixed(1)} s of processor time), browser ${T.mb} MB`); if (o.profile) say(JSON.stringify(await page.evaluate(() => FILM.prof())));
    }
    const end = await page.evaluate(() => FILM.info()); say(`${stat.frames} frames, ${(stat.ms / 1000 / stat.frames).toFixed(2)} s each, page heap ${end.heapMB} MB, GL error ${end.err}`); stat.info = end; if (end.err) throw new Error('WebGL error ' + end.err);
  } finally { await browser.close().catch(() => {}); srv.close(); }
  return stat;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const o = args(process.argv.slice(2)); if (!o._[0]) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n')); process.exit(2); }
  record(JSON.parse(fs.readFileSync(o._[0], 'utf8')), o).then(() => process.exit(0), e => { console.error('[film] FAILED:', e && e.stack || e); process.exit(1); });
}
