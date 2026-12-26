// The caption layer of a finished film, alone and with its transparency (hwd3d Phase 3, docs/phase3_video.md section 25.3): one PNG per caption state, from the overlay code of
// one app tree. tools/video/relayer.py takes the layer of the old overlay off the rendered frames and puts the new one on, so a change of the captions needs no new render.
//   node tools/video/layers.mjs <job.json> --cams=<cams.json of the render> --root=<app tree whose js/video/overlay.js is used> --out=<dir>
// Writes <dir>/<k>.png (RGBA) and <dir>/index.json { frames: [k per frame, null from the end card on] }. Works in out/ only.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, startServer, launch, readPack, log, FILM_SIZE } from './lib.mjs';

const job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const opt = (k) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : null; };
const root = path.resolve(opt('root')), OUT = path.resolve(opt('out')), C = JSON.parse(fs.readFileSync(opt('cams'), 'utf8')); fs.mkdirSync(OUT, { recursive: true });
const FPS = job.fps || 30, [W, H] = job.size || FILM_SIZE, T = (x) => (typeof x === 'number' ? x : Date.parse(x));
const { buildTimeline, speedLabel } = await import(pathToFileURL(path.join(root, 'js/video/timeline.js')).href);
// the frames of the film, as tools/video/render.mjs timeline() makes them
const segs = job.segments.map(s => ({ from: T(s.from), to: T(s.to), speed: s.speed ?? 1, label: s.label || '', skip: !!s.skip }));
if (job.end && job.end.seconds) { const l = segs[segs.length - 1]; segs.push({ from: l.to, to: l.to + job.end.seconds * 1000, speed: 1, label: 'end card' }); }
const F = buildTimeline({ segments: segs, fps: FPS, rampS: job.rampS ?? 1.0 }).frames; if (F.length !== C.capIdx.length) throw new Error('the cameras are of another timeline');
const endF = job.end && job.end.seconds ? F.length - Math.round(job.end.seconds * FPS) : F.length;
const metars = (readPack(job.pack.file, ROOT).metar || []).slice().sort((a, b) => a.obsTime - b.obsTime);
const srv = await startServer({ root }), br = await launch({ W, H });
await br.page.goto(srv.base + '/live.css'); await br.page.evaluate(async (o) => {
  document.documentElement.innerHTML = '<head><link rel="stylesheet" href="/live.css"></head><body></body>'; await new Promise(r => { document.querySelector('link').onload = r; });
  const st = document.createElement('style'); st.textContent = 'html, body { background: transparent !important; }'; document.head.appendChild(st);
  window.__ov = new (await import('/js/video/overlay.js')).Overlay(o); }, { type: job.type, event: job.event, runway: job.runway || '28L' });
const seen = new Map(), idx = [];
for (let f = 0; f < F.length; f++) {
  if (f >= endF) { idx.push(null); continue; }
  const c = C.capTab[C.capIdx[f]], t = F[f].t, m = metars.filter(x => x.obsTime * 1000 <= t).pop();   // js/video/director.js overlay()
  const s = { phase: c.phase || '', tData: Math.floor(t / 1000) * 1000, src: c.cls, srcText: c.text, srcSub: c.sub, speed: speedLabel(F[f].nominal ?? F[f].speed), metar: m ? m.rawOb : '', end: 0, nos: C.capTab.some(q => q.cls === 'nos'), fade: 0, caption: 1 };
  const k = JSON.stringify(s); if (!seen.has(k)) { const n = seen.size; seen.set(k, n); await br.page.evaluate((s) => window.__ov.update(s), s); await br.page.screenshot({ path: path.join(OUT, n + '.png'), omitBackground: true }); }
  idx.push(seen.get(k));
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ job: job.case, root, frames: idx }));
log(`caption layers: ${seen.size} states for ${endF} frames -> ${path.relative(ROOT, OUT)}`); process.exit(0);
