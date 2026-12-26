// OD3 video driver (hwd3d Phase 3, video): deterministic frame-by-frame capture of the UNMODIFIED app under a virtual
// clock, a scripted cinematic camera planned from the engine's own trace, a caption overlay, and the encode - all from a
// FROZEN SNAPSHOT of the app (out/video/<case>/app/), so a render that is split, resumed or run for hours while the fix
// rounds edit js/** and the models can never mix engine, renderer or model versions.
//
//   node tools/video/render.mjs <job.json> <stage> [options]
//   stages:  snapshot   copy the app (live.html, live.css, js/**, data/**, the replay shim, the job's pack and anything else a
//                       probe boot requested) to out/video/<case>/app/ + MANIFEST.json (sha256 per file, tree hash);
//                       refuses to replace an existing snapshot without --refresh (a new snapshot = scout + plan again);
//                       --refresh=video replaces only js/video/** (the pipeline) and keeps the frozen engine, data and models;
//                       --refresh=engine replaces the traffic engine (lib.mjs ENGINE_FILES) and js/video/**, keeps renderer, data, models
//            scout      engine-only run of the whole timeline (no GPU frames): the hero's pose per frame
//                       -> out/video/<case>/trace.json (+ the derived events, printed)
//            plan       the camera and the caption of every frame from the trace and the shot list (js/video/camera.js,
//                       js/video/provenance.js) -> out/video/<case>/cams.json + the per-shot report and its gates (printed)
//            render     PNG frames (the job's size, 2560x1440) -> out/video/<case>/frames/%05d.png; resumable (frames on disk are
//                       skipped - the state still advances through them) and splittable (--frames=a-b; --test=<name> = a job test
//                       range). A picture gets its name only once the page has answered for the NEXT one with its graphics context
//                       alive, and only if it shows something; a stop throws away what was not confirmed. When memory runs low it
//                       stops by itself with exit code 4: the same command goes on. A session that goes on after others draws the
//                       last picture on disk again and compares it: no seam where sessions meet
//            encode     ffmpeg libx264 -crf 16 -preset slow -pix_fmt yuv420p -r 30 +faststart -> out/video/<case>/<name>.mp4;
//                       refuses a missing frame or a frames directory of another plan, checks the encoded frame count
//            parts      the whole film in pieces of --len frames (300) for a disk that cannot hold all pictures: render a piece (new
//                       sessions until it is complete), encode it to a master out/video/<case>/parts/p_<a>_<b>.mp4 (x264, RGB,
//                       -crf 8), compare every picture of the master with the PNGs, delete these but for the last (the next piece
//                       is compared with it). Pieces that are there are kept; --n=<k>: at most k pieces in this call
//            join       all pieces -> out/video/<case>/<name>.mp4 in ONE encode over the whole film (tools/video/relayer.py)
//            stills     3 stills per clip with ffmpeg -> out/video/<case>/<name>_still<k>.png
//            determinism  the same range rendered by two fresh browser runs (and once after rendering earlier frames):
//                       sha256 of every PNG must match
//   options: --frames=a-b  --test=<name>  --pick=f1,f2,.. [--dir=picks]  --force (re-render frames of THIS plan)
//            --clean (empty a frames directory that holds another plan's frames)  --nogate (render a plan whose gates fail)
//            --refresh (snapshot: replace; =video: the pipeline only)  --out=<dir>  --name=<clip>  --lead=<n> (determinism)  --dir=<frames dir>
//            --memfloor=<MB> (1500: a render stops when less can still be taken)
// Stamps, chained: trace.json carries scoutKey = sha256(snapshot tree + the job's scout fields); cams.json carries
// planKey = sha256(scoutKey + sha256(trace.json) + the job's plan fields); a frames directory's PLAN_STAMP =
// sha256(planKey + the render fields: size, shutter, overlay options, the text the paints of the other aircraft are drawn from). Every stage recomputes the key it builds on and
// refuses a mismatch. A render aborts when the hero is more than job.maxDevM (default 0.01 m) from its scout pose, when
// its phase or label differs from the scout's, when the page logs an error, or when the server misses a file / serves a
// byte that differs from the manifest.
// The job (out/od3/video_<case>.json, gitignored: it holds the window times) is described in docs/phase3_video.md.
// D1: the hero is chosen in the page by rule (type + event in the window) from a type-only pack; no key, registration or
// callsign is printed, written or shown. Ports 8700-8749 only.
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawnSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
import { ROOT, log, startServer, launch, bootApp, readPack, epochOf, VIDEO_SEED, sha256, SNAP_BASE, listFiles, makeSnapshot, verifySnapshot, refreshSnapshot, ENGINE_FILES, FILM_SIZE, freeMB, sleep } from './lib.mjs';
import { pngOk, decodePng, emptyPicture, comparePictures } from './png.mjs';

const argv = process.argv.slice(2); const opt = (k, d) => { const a = argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : (argv.includes('--' + k) ? true : d); };
const jobFile = argv[0], stage = argv[1] || 'all';
if (!jobFile || !fs.existsSync(jobFile)) { console.error('usage: node tools/video/render.mjs <job.json> <snapshot|scout|plan|render|encode|parts|join|stills|determinism|all> [--frames=a-b] [--test=name]'); process.exit(2); }
const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
const OUTD = path.resolve(ROOT, opt('out', job.out || `out/video/${job.case}`)); fs.mkdirSync(OUTD, { recursive: true });
if (!path.relative(path.join(ROOT, 'out'), OUTD).split(path.sep).every(p => p !== '..')) throw new Error('--out must be under hwd3d/out/ (gitignored)');
const SNAP = path.join(OUTD, 'app');
const FPS = job.fps || 30, [VW, VH] = job.size || FILM_SIZE;
const SEED = job.seed ?? VIDEO_SEED, SHUTTER = job.shutter ?? 0.5, EV = +opt('ev', job.ev ?? 0) || 0 /* exposure compensation, stops */, MAXDEV = job.maxDevM ?? 0.01;
// the text the generic paints are drawn from (window.HWD_PAINT_SALT): one for the whole film, or every session paints the other aircraft anew (V-001)
const PAINT = String(job.paint || 'film ' + job.case);
const MEM_FLOOR = +opt('memfloor', 1500);   // MB, SFO's figure (sfo3d/tools/trailer/takeoff/film.mjs), counted against the container's own limit (lib.mjs freeMB)
const SESSION_MB = 3000;   // what the browser of one session takes
const OVO = { timeOnly: !!job.timeOnly, endDate: !!job.endDate };
const T = (v) => typeof v === 'number' ? v : Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(v) ? v : v + 'Z');
const P = (f) => path.join(OUTD, f);
const rd = (f) => JSON.parse(fs.readFileSync(P(f), 'utf8'));
const wr = (f, o) => fs.writeFileSync(P(f), typeof o === 'string' ? o : JSON.stringify(o));
const pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
// ---------------------------------------------------------------- the snapshot, its modules and the chained keys
let SN = null;        // { M (manifest), m (modules imported from the snapshot) }
async function snap() {
  if (SN) return SN;
  const M = verifySnapshot(SNAP);
  const u = (rel) => pathToFileURL(path.join(SNAP, rel)).href;
  const [tl, cam, site, ap, geo, fx, prov] = await Promise.all(['js/video/timeline.js', 'js/video/camera.js', 'js/world/site.js', 'data/hwd_airport.js', 'js/geo.js', 'js/world/fixtures_naip.js', 'js/video/provenance.js'].map(r => import(u(r))));
  SN = { M, m: { buildTimeline: tl.buildTimeline, planCamera: cam.planCamera, buildSite: site.buildSite, HWD_AIRPORT: ap.HWD_AIRPORT, rwyAxis: geo.rwyAxis, FIXTURES_NAIP: fx.FIXTURES_NAIP, captionTrack: prov.captionTrack } };
  log(`app snapshot ${path.relative(ROOT, SNAP)}: ${M.n} files, tree ${M.tree.slice(0, 12)}, taken ${M.made} (git ${String(M.git_head).slice(0, 10)} + ${M.git_modified_paths} modified paths)`);
  return SN;
}
const scoutKey = (M) => sha256(JSON.stringify({ tree: M.tree, job: pick(job, ['type', 'event', 'runway', 'window', 'segments', 'end', 'fps', 'rampS', 'seed', 'preStep', 'models', 'pack']), seed: SEED }));
const planKey = (sk, traceSha) => sha256(JSON.stringify({ sk, traceSha, job: pick(job, ['shots', 'size', 'gates', 'caption']) }));
const stampOf = (pk) => sha256(JSON.stringify({ pk, size: [VW, VH], shutter: SHUTTER, overlay: OVO, paint: PAINT, ...(EV ? { ev: EV } : {}) })).slice(0, 16);

// ---------------------------------------------------------------- pack + timeline
function ensurePack() {
  const file = job.pack.file; if (fs.existsSync(path.join(ROOT, file))) return file;
  const b = job.pack.build; if (!b) throw new Error('pack missing and no build options: ' + file);
  log('building the type-only pack with tools/live/build_replay.py');
  const r = spawnSync('python3', ['-B', 'tools/live/build_replay.py', '--from', b.from, '--minutes', String(b.minutes), '--name', b.name, '--out', path.dirname(file)], { cwd: ROOT, stdio: 'inherit' });
  if (r.status !== 0 || !fs.existsSync(path.join(ROOT, file))) throw new Error('pack build failed');
  return file;
}
function timeline(buildTimeline) {
  const segs = job.segments.map(s => ({ from: T(s.from), to: T(s.to), speed: s.speed ?? 1, label: s.label || '', skip: !!s.skip }));
  if (job.end && job.end.seconds) { const l = segs[segs.length - 1]; segs.push({ from: l.to, to: l.to + job.end.seconds * 1000, speed: 1, label: 'end card' }); }
  return buildTimeline({ segments: segs, fps: FPS, rampS: job.rampS ?? 1.0 });
}
const frameAt = (TL, t) => { const F = TL.frames; let lo = 0, hi = F.length; while (lo < hi) { const m = (lo + hi) >> 1; if (F[m].t < t) lo = m + 1; else hi = m; } return lo; };
// events of the hero from the trace (frame indices + positions)
function eventsOf(tr) {
  const E = {};
  const first = (pred, from = 0) => { for (let i = from; i < tr.length; i++) { const p = tr[i]; if (p && p.found && p.valid && pred(p, i)) return i; } return null; };
  E.firstValid = first(() => true);
  E.move = first((p) => p.ground && p.gs > 3);
  E.lineup = first((p) => p.phase === 'line_up' || p.phase === 'takeoff_roll');
  E.roll = first((p) => p.phase === 'takeoff_roll' || (p.ground && p.gs > 35));
  E.liftoff = first((p, i) => !p.ground && i > 0 && tr[i - 1] && tr[i - 1].ground);
  E.touchdown = first((p, i) => p.ground && i > 0 && tr[i - 1] && tr[i - 1].found && tr[i - 1].valid && !tr[i - 1].ground);
  E.stop = E.touchdown != null ? first((p) => p.ground && p.gs < 8, E.touchdown) : null;
  E.park = first((p) => p.phase === 'parked', E.stop ?? E.touchdown ?? (E.liftoff != null ? tr.length : 0));
  const out = {}; for (const [k, f] of Object.entries(E)) if (f != null) { const p = tr[f]; out[k] = { f, t: p.t, x: +p.x.toFixed(1), z: +p.z.toFixed(1), y: +p.y.toFixed(1), hdg: +p.hdg.toFixed(1), gs: +p.gs.toFixed(1), phase: p.phase }; }
  return out;
}
const resolveT = (v, ev) => {   // ISO / epoch ms, or {event, dt (s)}
  if (v == null) return null;
  if (typeof v === 'object') { const e = ev[v.event]; if (!e) throw new Error('event not in the trace: ' + v.event); return e.t + (v.dt || 0) * 1000; }
  return T(v);
};

// ---------------------------------------------------------------- the page (served from the snapshot)
async function openPage({ root = SNAP, manifest } = {}) {
  const packUrl = job.pack.file; const pack = readPack(packUrl, root); const t0 = epochOf(pack);
  // (the paints are drawn from the keys of the pack and a text that is public: only the salted keys of a type-only pack may go into that, js/aircraft/liveries.js)
  if (!pack.d1 || pack.d1.ident !== 'type-only') throw new Error('the pack is not type-only');
  const srv = await startServer({ root, manifest }); const br = await launch({ W: VW, H: VH });
  const quit = async () => { await br.browser.close().catch(() => {}); srv.server.close(); };
  let b; try { b = await bootApp(br.page, { base: srv.base, packUrl, t0, seed: SEED, paint: PAINT, root }); } catch (e) { e.again = browserGone(e); await quit(); throw e; }
  log(`app ready in ${b.bootMs} ms (${VW}x${VH}, port ${srv.port}, served from ${path.relative(ROOT, root) || '.'})`);
  const check = (what) => {   // a miss / a byte mismatch / a page error ends the run (nothing outside the snapshot, ever)
    if (srv.missed.length) throw new Error(`${what}: the server could not serve ${srv.missed.slice(0, 4).join(', ')} (not in the snapshot)`);
    if (srv.bad.length) throw new Error(`${what}: served bytes differ from the manifest: ${srv.bad.slice(0, 4).join(', ')}`);
    const e = br.errors.filter(x => x.type !== 'warning'); if (e.length) throw new Error(`${what}: page error: ${e[0].text.slice(0, 200)}`);
  };
  // (S-123, V-015) a lost graphics context: everything on the screen is black from then on, and the app loads itself again after 1.5 s of film
  const alive = async (what) => { if (!(await br.page.evaluate(() => !!window.__vd && __vd.alive()))) throw Object.assign(new Error(`${what}: the browser has lost its graphics context (${freeMB()} MB of memory free)`), { again: true }); };
  const models = () => Object.fromEntries([...srv.served].filter(([k]) => k.endsWith('.glb')).map(([k, h]) => [path.basename(k), h]));
  return { ...br, srv, pack, packUrl, t0, check, alive, models, close: quit };
}
// the browser itself died under a call (the kernel ends it first when a container runs out of memory): no fault of the film, a new session may go on
const browserGone = (e) => /crash|has been closed|Target closed|disconnected/i.test(String(e && e.message));
async function installDirector(S, TL, extra = {}) {
  const cfg = { t0: S.t0, packUrl: S.packUrl, type: job.type, event: job.event, runway: job.runway || '28L', models: job.models !== false, fps: FPS,
    window: job.window ? { from: T(job.window.from), to: T(job.window.to) } : null, frames: TL.frames, cams: null, preStep: job.preStep || 0.1, size: [VW, VH], overlay: OVO, ...extra };
  const info = await S.page.evaluate(async (cfg) => (await import('/js/video/director.js')).installDirector(cfg), cfg);
  if (!info.hero) throw new Error('no hero of type ' + job.type + ' with a ' + job.event + ' at HWD in the window (rule)');
  log('director:', JSON.stringify({ hero: info.heroStats, frames: info.frames, models: info.models, shutter: info.shutter, cuts: info.cuts }));
  if (job.models !== false && !Object.values(info.models).every(Boolean)) throw new Error('detailed models did not load: ' + Object.entries(info.models).filter(([, ok]) => !ok).map(([k]) => k).join(', '));
  if (info.world && info.world.length) throw new Error('parts of the airport did not load: ' + info.world.join('; '));
  const pr = await S.page.evaluate(() => __vd.prepare()); log('pre-roll:', pr.steps, 'engine steps');
  return info;
}

// ---------------------------------------------------------------- stages
async function snapshotStage() {
  // --refresh=video: only the video pipeline (js/video/**) from the working tree, the engine / renderer / data / models of
  // the existing snapshot kept as they are (a pipeline fix while the fix rounds are half-way through an engine edit)
  if (opt('refresh') === 'video') {
    const M = refreshSnapshot(SNAP, 'js/video');
    log(`snapshot ${path.relative(ROOT, SNAP)}: js/video/** refreshed from the working tree, everything else kept from tree ${M.base.tree.slice(0, 12)} (${M.base.made}); new tree ${M.tree.slice(0, 12)}`);
    return;
  }
  // --refresh=engine (round 4 iteration 2, F9): the traffic engine (ENGINE_FILES) and the pipeline (js/video/**) from the working tree; the
  // renderer, shaders, models and data stay frozen (another workflow is editing them)
  if (opt('refresh') === 'engine') {
    const M = refreshSnapshot(SNAP, [...ENGINE_FILES, 'js/video']);
    log(`snapshot ${path.relative(ROOT, SNAP)}: the engine (${ENGINE_FILES.length} files) and js/video/** refreshed from the working tree, everything else kept from tree ${M.base.tree.slice(0, 12)} (${M.base.made}); new tree ${M.tree.slice(0, 12)}`);
    return;
  }
  if (fs.existsSync(path.join(SNAP, 'MANIFEST.json')) && !opt('refresh')) {
    const M = JSON.parse(fs.readFileSync(path.join(SNAP, 'MANIFEST.json'), 'utf8'));
    throw new Error(`a snapshot exists (${M.n} files, tree ${M.tree.slice(0, 12)}, ${M.made}); --refresh replaces it (then scout and plan again)`);
  }
  ensurePack();
  // probe: boot the working tree's app once with the director, step a few drawn frames, and list every file it requested
  const { buildTimeline } = await import(pathToFileURL(path.join(ROOT, 'js/video/timeline.js')).href);
  const TL = timeline(buildTimeline); const S = await openPage({ root: ROOT });
  let served;
  try {
    await installDirector(S, TL);
    for (let i = 0; i < 3; i++) await S.page.evaluate(() => __vd.step(true));
    await S.page.evaluate(() => __vd.overlay({ fade: 0, caption: 1, end: 0 }));
    served = [...S.srv.served.keys()];
    if (S.srv.missed.length) log('probe: not found (left out):', S.srv.missed.slice(0, 8).join(', '));
  } finally { await S.close(); }
  const base = [...SNAP_BASE.flatMap(r => listFiles(ROOT, r)), job.pack.file];
  const extra = served.filter(r => !base.includes(r));
  const M = makeSnapshot(SNAP, [...base, ...extra], { case: job.case, probe_served: served.length, extra });
  log(`snapshot ${path.relative(ROOT, SNAP)}: ${M.n} files (${extra.length} beyond js/, data/, live.*, the shim and the pack${extra.length ? ': ' + extra.join(', ') : ''}), tree ${M.tree.slice(0, 12)}`);
  const glb = Object.entries(M.files).filter(([k]) => k.endsWith('.glb')).map(([k, h]) => `${path.basename(k)} ${h.slice(0, 8)}`); log('models in the snapshot:', glb.join(', '));
}
async function scout() {
  const { M, m } = await snap(); const TL = timeline(m.buildTimeline); const S = await openPage({ manifest: M });
  try {
    await installDirector(S, TL);
    const t = Date.now(); const trace = [];
    for (let a = 0; a < TL.frames.length; a += 300) {
      const part = await S.page.evaluate(async ([a, b]) => { const o = []; for (let f = a; f < b; f++) o.push(await __vd.step(false)); return o; }, [a, Math.min(TL.frames.length, a + 300)]);
      for (const p of part) { if (p.near) p.near = p.near.slice(0, 12); trace.push(p); }
      S.check('scout');
    }
    const ev = eventsOf(trace);
    wr('trace.json', { job: path.basename(jobFile), scoutKey: scoutKey(M), app: M.tree, frames: TL.frames.length, fps: FPS, made: new Date().toISOString(), served_models: S.models(), events: ev, trace });
    const cnt = (k) => trace.reduce((m, p) => (m[p[k]] = (m[p[k]] || 0) + 1, m), {});
    log(`scout: ${trace.length} frames (${(trace.length / FPS).toFixed(1)} s of video, ${((TL.t1 - TL.t0) / 1000).toFixed(0)} s of data) in ${((Date.now() - t) / 1000).toFixed(1)} s`);
    log('src:', JSON.stringify(cnt('src')), 'kind:', JSON.stringify(cnt('kind')), 'phase:', JSON.stringify(cnt('phase')));
    log('hero not drawn:', trace.filter(p => !p.found || !p.valid || !(p.alpha > 0.05)).length, 'frames');
    for (const [k, e] of Object.entries(ev)) log(`event ${k.padEnd(9)} frame ${String(e.f).padStart(5)}  video ${(e.f / FPS).toFixed(1).padStart(6)} s  at (${e.x}, ${e.z}) y ${e.y} hdg ${e.hdg} ${e.gs} kt ${e.phase}`);
    log('models served:', JSON.stringify(Object.fromEntries(Object.entries(S.models()).map(([k, h]) => [k, h.slice(0, 8)]))), 'errors:', S.errors.length);
  } finally { await S.close(); }
}
// fixtures a camera must keep clear of: [x, z, radius]
const FIX_CLEAR = 18;
// plan gates per shot kind (px per frame / px per frame^2 of a picture 1080 lines high, whatever the size of the film; m): the hero's screen speed and its change, the
// background's pan speed from the camera's rotation (captured frames carry motion blur, shutter 0.5: a 40-px/frame pan is
// a 20-px streak), the dolly's lag error, the hero's rest jitter in a static shot, (round 5, V3) the camera's judder in a chase shot
// (camAcc: its per-frame step speeding up / slowing down / speeding up again by more than that fraction of the step - a stuttering hero
// made the whole frame judder; js/video/camera.js); job.gates[kind] and shot.gates override
// (with a `why`, printed) [inf: design limits]
const GATES = {
  establish: { heroPx: 4, heroAcc: 3, pan: 5, restJitter: 0 },
  chase: { heroPx: 6, heroAcc: 1.5, pan: 40, camAcc: 0.05 },
  dolly: { heroPx: 4, heroAcc: 1.5, pan: 5, lagErr: 3 },
  fixed: { heroPx: 32, heroAcc: 3, pan: 50 },
  tower: { heroPx: 20, heroAcc: 3, pan: 30 },
  hold: {},
};
// (round 6, H3) the hero's bank reversals in a scout trace (frames { t data ms, roll deg, ground, found }): within 4 s of data time the bank
// goes from >= 3 deg one way to >= 3 deg the other, >= 15 deg apart -> [{ f, from, to, dt }] (one per episode; the window restarts)
function bankReversals(trace) {
  const out = []; let W = [];
  for (const q of trace) {
    if (!q || !q.found || q.ground || q.roll == null || q.t == null) { W = []; continue; }
    if (W.length && (q.t < W[W.length - 1].t || q.t - W[W.length - 1].t > 1000)) W = [];
    if (W.length && q.t === W[W.length - 1].t) continue;
    W.push(q); while (W.length && W[0].t < q.t - 4000) W.shift();
    if (Math.abs(q.roll) < 3) continue;
    const p = W.find(r => r.roll * q.roll < 0 && Math.abs(r.roll) >= 3 && Math.abs(r.roll - q.roll) >= 15);
    if (p) { out.push({ f: q.f, from: +p.roll.toFixed(1), to: +q.roll.toFixed(1), dt: +((q.t - p.t) / 1000).toFixed(1) }); W = [q]; }
  }
  return out;
}
// (round 6 iteration 2, K3 / K4) the hero's vertical motion in a scout trace (vs m/s): [reversals] the vertical speed through zero from >= 300 ft/min one
// way to >= 300 ft/min the other, >= 1,300 ft/min in total, within 6 s of data time; [sinks] a touchdown sinking faster than 360 ft/min (the strict
// harness's vs_reversal_episodes and touchdown_sink_episodes)
function verticalFaults(trace) {
  const rev = [], sink = []; let W = []; const FM = 60 / 0.3048;
  for (const q of trace) {
    if (!q || !q.found || q.vs == null || q.t == null) { W = []; continue; }
    if (W.length && (q.t < W[W.length - 1].t || q.t - W[W.length - 1].t > 1000)) W = [];
    if (q.ground) { if (W.length) { const mn = Math.min(...W.filter(r => r.t >= q.t - 450).map(r => r.vs * FM)); if (mn < -360) sink.push({ f: q.f, fpm: Math.round(mn) }); } W = []; continue; }
    if (W.length && q.t === W[W.length - 1].t) continue;
    W.push(q); while (W.length && W[0].t < q.t - 6000) W.shift();
    const v = q.vs * FM; if (Math.abs(v) < 300) continue; const p = W.find(r => r.vs * q.vs < 0 && Math.abs(r.vs * FM) >= 300 && Math.abs(r.vs * FM - v) >= 1300);
    if (p) { rev.push({ f: q.f, from: Math.round(p.vs * FM), to: Math.round(v), dt: +((q.t - p.t) / 1000).toFixed(1) }); W = [q]; }
  }
  return { rev, sink };
}
// (round 7, N1) the hero's HEADING REVERSALS on the ground in a scout trace, in VIDEO time (a taxi plays at 8 x: a 4-s swing of the nose is half a second on the screen): within `win`
// frames (1 s) of one segment the drawn heading goes >= 8 deg one way and >= 8 deg back -> [{ f, a, b, frames }] (a, b: the two halves, deg; one per episode, the window
// restarts). A cut of the timeline (cuts: frame numbers) or a frame off the ground restarts it. [inf: 8 deg, 1 s]
function yawReversals(trace, win, cuts = new Set(), lim = 8) {
  const out = [], wr = (d) => ((d % 360) + 540) % 360 - 180; let W = [], acc = 0, pv = null;
  for (let f = 0; f < trace.length; f++) { const q = trace[f];
    if (!q || !q.found || !q.ground || q.hdg == null || cuts.has(f)) { W = []; pv = null; if (!q || !q.found || !q.ground || q.hdg == null) continue; }
    if (pv != null) acc += wr(q.hdg - pv); pv = q.hdg; W.push([f, acc]); while (W[0][0] <= f - win) W.shift();
    // the extremes of the window before now, and how far the heading had come to them
    let mx = -1e9, mn = 1e9, up = 0, dn = 0, fu = f, fd = f;
    for (const [g, a] of W) { mn = Math.min(mn, a); mx = Math.max(mx, a); if (a - mn > 0 && Math.min(a - mn, a - acc) > up) { up = Math.min(a - mn, a - acc); fu = g; } if (mx - a > 0 && Math.min(mx - a, acc - a) > dn) { dn = Math.min(mx - a, acc - a); fd = g; } }
    if (Math.max(up, dn) >= lim) { const g = up >= dn ? fu : fd, e = W.find(r => r[0] === g)[1], a0 = up >= dn ? Math.min(...W.filter(r => r[0] <= g).map(r => r[1])) : Math.max(...W.filter(r => r[0] <= g).map(r => r[1])); out.push({ f: g, a: +(e - a0).toFixed(1), b: +(acc - e).toFixed(1), frames: f - W[0][0] }); W = [[f, acc]]; } }
  return out;
}
// (round 7 iteration 3, Q5) the hero's SURGES before a stop on the ground in a scout trace: over the last 10 m it drives before standing still (< 0.3 kt) the shown speed may not rise by
// >= 1 kt from its lowest value there, once that is below 6 kt -> [{ f (of the stop), up, lo (kt) }]. A cut restarts it. [inf: 10 m, 1 kt, 6 kt]
function stopSurges(trace, cuts = new Set()) {
  const out = []; let W = [], still = true;
  for (let f = 0; f < trace.length; f++) { const q = trace[f]; if (!q || !q.found || !q.ground || cuts.has(f)) { W = []; still = true; if (!q || !q.found || !q.ground) continue; }
    const p = W[W.length - 1]; W.push({ s: (p ? p.s : 0) + (p ? Math.hypot(q.x - p.x, q.z - p.z) : 0), x: q.x, z: q.z, v: q.gs }); while (W.length > 2 && W[W.length - 1].s - W[1].s > 10) W.shift();
    if (q.gs < 0.3) { if (!still && W[W.length - 1].s > W[0].s + 1) { let lo = 1e9, up = 0, l0 = 0; for (const r of W) { if (r.v < lo) lo = r.v; else if (lo < 6 && r.v - lo > up) { up = r.v - lo; l0 = lo; } } if (up >= 1) out.push({ f, up: +up.toFixed(1), lo: +l0.toFixed(1) }); } still = true; W = []; } else if (q.gs > 0.6) still = false; }
  return out;
}
async function plan() {
  const { M, m } = await snap(); const TL = timeline(m.buildTimeline);
  const raw = fs.readFileSync(P('trace.json')); const { trace, events, scoutKey: sk } = JSON.parse(raw);
  if (sk !== scoutKey(M)) throw new Error('trace.json is of another snapshot or job (scoutKey): run the scout again');
  if (trace.length !== TL.frames.length) throw new Error('trace.json is of another timeline: run the scout again');
  const obstacles = [...m.FIXTURES_NAIP.units.map(u => [u.x, u.z, 1]), ...(m.HWD_AIRPORT.markers || []).map(mk => [mk.x, mk.z, mk.kind === 'segmented_circle' ? (mk.diameter_m || 30) / 2 : 2])];
  const shots = job.shots.map((s, i) => {
    const f0 = frameAt(TL, resolveT(s.from, events)); const nx = job.shots[i + 1];
    const f1 = nx ? frameAt(TL, resolveT(nx.from, events)) : TL.frames.length;
    const o = { ...s, f0, f1 }; delete o.from; delete o.gates;
    if (o.at && o.at.event) { const e = events[o.at.event]; const A = m.rwyAxis(o.at.rwy); const al = (e.x - A.origin[0]) * A.dir[0] + (e.z - A.origin[1]) * A.dir[1]; o.at = { ...o.at, along: al + (o.at.dalong || 0) }; }
    // a fixed camera at the runway edge keeps FIX_CLEAR m from the light units (VASI / PAPI boxes, NAIP-measured) and the
    // windsock / segmented circle: moved along the runway in 5-m steps (alternately past / short of the planned point)
    if (o.at) { const A = m.rwyAxis(o.at.rwy); const pt = (al) => [A.origin[0] + A.dir[0] * al + A.right[0] * o.at.across, A.origin[1] + A.dir[1] * al + A.right[1] * o.at.across];
      const clear = (q) => obstacles.every(([x, z, r]) => Math.hypot(q[0] - x, q[1] - z) >= r + FIX_CLEAR);
      let k = 0; const a0 = o.at.along; while (!clear(pt(o.at.along)) && k < 40) { k++; o.at.along = a0 + (k % 2 ? 1 : -1) * 5 * Math.ceil(k / 2); }
      if (k) log(`shot ${o.name}: camera moved ${(o.at.along - a0).toFixed(0)} m along ${o.at.rwy} to keep ${FIX_CLEAR} m from the light units`); }
    return o;
  });
  const site = m.buildSite(m.HWD_AIRPORT);
  const { cams, report } = m.planCamera({ trace, shots, site, rwyAxis: m.rwyAxis, fps: FPS, aspect: VW / VH, obstacles, heightPx: 1080 });
  // gates
  const fails = [];
  for (const [i, r] of report.entries()) {
    const g = { ...(GATES[r.kind] || {}), ...((job.gates || {})[r.kind] || {}), ...(job.shots[i].gates || {}) }; r.gates = g;
    const chk = (k, v, at) => { if (g[k] != null && v != null && v > g[k]) fails.push(`${r.name}: ${k} ${v} > ${g[k]}${at != null ? ' at frame ' + at : ''}`); };
    if (g.why) log(`shot ${r.name}: gates ${JSON.stringify(Object.fromEntries(Object.entries(g).filter(([k]) => k !== 'why')))} - ${g.why}`);
    chk('heroPx', r.heroPxMax, r.heroPxAt); chk('heroAcc', r.heroAccMax, r.heroAccAt); chk('pan', r.bgPxMax, r.bgPxAt); chk('lagErr', r.lagErrMax, r.lagErrAt); chk('restJitter', r.restJitter, r.restJitterAt); chk('camAcc', r.camAccMax, r.camAccAt);
    for (let f = r.f0 + 1; f < r.f1; f++) if (TL.frames[f] && TL.frames[f].cut) fails.push(`${r.name}: a skip segment ends inside the shot (frame ${f}): start a shot there`);
    if (r.offScreen) fails.push(`${r.name}: hero off-screen in ${r.offScreen} frames`);
    if (r.occluded) fails.push(`${r.name}: line of sight through a building in ${r.occluded} frames`);
  }
  // (round 6, H3) bank reversal over the whole timeline, in data time: the hero's drawn bank changing sign by >= 15 deg in total within 4 s,
  // from >= 3 deg one way to >= 3 deg the other (the strict harness's bank_reversal_episodes; video S's climbing turn ended -22 -> +21 -> 0 deg
  // in 4 s, which the per-shot gates did not see); limit 0, job.gates.bankRev = { max, why } overrides
  { const rev = bankReversals(trace), revLim = (job.gates && job.gates.bankRev && job.gates.bankRev.max) ?? 0;
    log(`bank reversals (>= 15 deg through level within 4 s of data time): ${rev.length}${rev.length ? ' - ' + rev.map(r => `frame ${r.f}: ${r.from} -> ${r.to} deg in ${r.dt} s`).join('; ') : ''}`);
    if (rev.length > revLim) fails.push(`hero bank reversal x${rev.length} (first at frame ${rev[0].f}: ${rev[0].from} -> ${rev[0].to} deg in ${rev[0].dt} s)`); }
  // (round 6 iteration 2, K3 / K4) and its vertical motion: no porpoising, no touchdown without a flare; limit 0, job.gates.vertical = { max, why } overrides
  { const V = verticalFaults(trace), lim = (job.gates && job.gates.vertical && job.gates.vertical.max) ?? 0;
    log(`vertical: speed reversals (>= 1,300 ft/min through zero within 6 s) ${V.rev.length}, touchdowns over 360 ft/min ${V.sink.length}${V.rev.length + V.sink.length ? ' - ' + JSON.stringify(V) : ''}`);
    if (V.rev.length + V.sink.length > lim) fails.push(`hero vertical motion: ${V.rev.length} reversal(s), ${V.sink.length} hard touchdown(s) ${JSON.stringify(V)}`); }
  // (round 7, N1) and its nose on the ground: no swing >= 8 deg one way and back within 1 s of video; limit 0, job.gates.yawRev = { max, why } overrides
  { const Y = yawReversals(trace, FPS, new Set(TL.frames.map((q, i) => (q && q.cut ? i : -1)).filter(i => i >= 0))), lim = (job.gates && job.gates.yawRev && job.gates.yawRev.max) ?? 0;
    log(`heading reversals on the ground (>= 8 deg one way and back within 1 s of video): ${Y.length}${Y.length ? ' - ' + Y.map(r => `frame ${r.f}: ${r.a} / ${r.b} deg`).join('; ') : ''}`);
    if (Y.length > lim) fails.push(`hero heading reversal on the ground x${Y.length} (first at frame ${Y[0].f}: ${Y[0].a} / ${Y[0].b} deg)`); }
  // (round 7 iteration 3, Q5) and its last metres before a stop: one falling speed; limit 0, job.gates.stopSurge = { max, why } overrides
  { const Z = stopSurges(trace, new Set(TL.frames.map((q, i) => (q && q.cut ? i : -1)).filter(i => i >= 0))), lim = (job.gates && job.gates.stopSurge && job.gates.stopSurge.max) ?? 0;
    log(`speed surges before a stop on the ground (>= 1 kt within the last 10 m): ${Z.length}${Z.length ? ' - ' + Z.map(r => `frame ${r.f}: +${r.up} kt from ${r.lo}`).join('; ') : ''}`);
    if (Z.length > lim) fails.push(`hero speed surge before a stop x${Z.length} (frame ${Z[0].f}: +${Z[0].up} kt from ${Z[0].lo})`); }
  // the caption of every frame (pill + phase line, held >= 0.5 s of video), deduplicated
  const cap = m.captionTrack(trace, { fps: FPS, ...(job.caption || {}), cuts: shots.map(s => s.f0).filter(f => f > 0) }); const tab = [], ix = new Map(), capIdx = cap.map(c => { const k = JSON.stringify([c.phase, c.cls, c.text, c.sub]); if (!ix.has(k)) { ix.set(k, tab.length); tab.push({ phase: c.phase, cls: c.cls, text: c.text, sub: c.sub }); } return ix.get(k); });
  const held = cap.filter(c => c.held).length;
  const pk = planKey(sk, sha256(raw));
  wr('cams.json', { planKey: pk, scoutKey: sk, app: M.tree, frames: cams.length, shots: shots.map(s => ({ kind: s.kind, name: s.name, f0: s.f0, f1: s.f1 })), cuts: shots.map(s => s.f0).filter(f => f > 0),
    report, gates: { ok: !fails.length, fails }, capTab: tab, capIdx, cams });
  for (const r of report) log(`shot ${String(r.name).padEnd(16)} ${String(r.f0).padStart(5)}-${String(r.f1).padStart(5)} (${(r.frames / FPS).toFixed(1).padStart(5)} s)  camAGL>=${r.camAglMin}  step<=${r.stepMax} (rel ${r.relStepMax})  ac>=${r.acClearMin}  fixt>=${r.fixtureMin}  |ndc|<=${r.ndcMax}  off ${r.offScreen} occl ${r.occluded} raised ${r.raised} pushed ${r.pushed}  fov ${r.fov}`
    + `\n      hero px/f<=${r.heroPxMax}@${r.heroPxAt} px/f2<=${r.heroAccMax}@${r.heroAccAt}  pan px/f<=${r.bgPxMax}@${r.bgPxAt} (>20: ${r.bgOver20})${r.lagErrMax != null ? `  lag err<=${r.lagErrMax} m@${r.lagErrAt} vmax ${r.carAtVmax} f` : ''}  rest jitter ${r.restJitter}${r.restJitterAt != null ? '@' + r.restJitterAt : ''}  cam judder<=${r.camAccMax}@${r.camAccAt}`);
  log(`plan: ${cams.length} frames, ${(cams.length / FPS).toFixed(1)} s of video; captions: ${tab.length} states, ${held} frames held (< 0.5 s states)`);
  if (fails.length) { log('GATES FAILED (render refuses this plan without --nogate):'); for (const f of fails) log('  ' + f); process.exitCode = 3; }
  else log('gates: all passed');
}
function rangeOf(TL) {
  const t = opt('test'); if (t) { const T0 = job.tests && job.tests[t]; if (!T0) throw new Error('no test ' + t); const ev = fs.existsSync(P('trace.json')) ? rd('trace.json').events : {};
    const a = frameAt(TL, resolveT(T0.from, ev)); return [a, Math.min(TL.frames.length - 1, a + Math.round(T0.seconds * FPS) - 1)]; }
  const fr = opt('frames'); if (fr) { const [a, b] = String(fr).split('-').map(Number); return [a, Math.min(TL.frames.length - 1, b)]; }
  return [0, TL.frames.length - 1];
}
// overlay state of frame f: the picture and its captions stand from the first frame (a player shows that frame as the thumbnail), the end card fades in over 0.8 s
function overlayState(TL, f) {
  const F = TL.frames, endF = job.end && job.end.seconds ? F.length - Math.round(job.end.seconds * FPS) : F.length;
  return { fade: 0, caption: 1, end: f >= endF ? clamp01((f - endF + 1) / (0.8 * FPS)) : 0 };
}
const clamp01 = (x) => Math.max(0, Math.min(1, x));
/** the plan of the current snapshot + job, checked: -> { TL, C (cams.json), tr (trace), stamp } */
async function checkedPlan() {
  const { M, m } = await snap(); const TL = timeline(m.buildTimeline);
  const raw = fs.readFileSync(P('trace.json')); const tj = JSON.parse(raw); const C = rd('cams.json');
  const sk = scoutKey(M);
  if (tj.scoutKey !== sk) throw new Error('trace.json is of another snapshot or job: scout and plan again');
  if (C.planKey !== planKey(sk, sha256(raw))) throw new Error('cams.json is of another trace, snapshot or shot list: plan again');
  if (C.cams.length !== TL.frames.length) throw new Error('cams.json is of another timeline: plan again');
  if (!C.gates.ok && !opt('nogate')) throw new Error(`the plan's gates failed (${C.gates.fails.length}: ${C.gates.fails[0]}): fix the shots and plan again, or pass --nogate`);
  return { M, TL, C, tr: tj.trace, stamp: stampOf(C.planKey) };
}
function guardDir(FD, stamp) {
  const sf = path.join(FD, 'PLAN_STAMP');
  if (fs.existsSync(sf) && fs.readFileSync(sf, 'utf8').trim().split('\n')[0] !== stamp) {
    if (!opt('clean')) throw new Error(`${path.relative(ROOT, FD)} holds frames of another plan, snapshot or render setting (PLAN_STAMP): pass --clean to empty it, or move them away`);
    for (const f of fs.readdirSync(FD)) if (/^\d{5}\.png$|^p_\d{5}_\d{5}\.(mp4|json|joint|psnr)$/.test(f)) fs.rmSync(path.join(FD, f));
    log(`--clean: emptied ${path.relative(ROOT, FD)} (frames of another plan)`);
  }
  fs.writeFileSync(sf, stamp + '\n');
}
async function render({ dir = 'frames', range = null, quiet = false } = {}) {
  const { M, TL, C, tr, stamp } = await checkedPlan(); const { cams } = C;
  const picks = !range && opt('pick') ? String(opt('pick')).split(',').map(Number).filter(Number.isFinite).sort((x, y) => x - y) : null;
  const [a, b] = range || (picks ? [picks[0], picks[picks.length - 1]] : rangeOf(TL)); const FD = P(picks ? opt('dir', 'picks') : dir); fs.mkdirSync(FD, { recursive: true });
  const name = (f) => path.join(FD, String(f).padStart(5, '0') + '.png');
  guardDir(FD, stamp);
  for (const f of fs.readdirSync(FD)) if (/^\d{5}\.png\.part$/.test(f)) fs.rmSync(path.join(FD, f));   // (a run that was killed: pictures nothing has confirmed)
  // a frame on disk is kept only when it is a complete PNG (a resume after a crash re-draws a frame cut short)
  const force = !!opt('force'); const todo = []; let damaged = 0;
  for (const f of (picks || Array.from({ length: b - a + 1 }, (_, i) => a + i))) { const ex = fs.existsSync(name(f)); if (force || !ex || !pngOk(name(f))) { todo.push(f); if (ex && !force) damaged++; } }
  if (damaged) log(`render: ${damaged} damaged frame(s) on disk in ${a}-${b}: drawn again`);
  const todoSet = new Set(todo);
  if (!todo.length) { log(`render: frames ${a}-${b} already on disk`); return { a, b, times: [] }; }
  if (freeMB() < MEM_FLOOR + SESSION_MB) { log(`render: ${freeMB()} MB of memory free, a session needs ${MEM_FLOOR + SESSION_MB}: not started`); return { a, b, times: [], stop: 'memory' }; }
  // this session goes on where another one ended: the last picture of that one is drawn once more and must come out the same
  const seam = !picks && todo[0] > 0 && pngOk(name(todo[0] - 1)) ? todo[0] - 1 : null; let seamRes = null, stop = null;
  // pictures wait under another name until the page has answered for the next one: a graphics context that dies is noticed a moment after the first black picture
  const hold = [], confirm = () => { while (hold.length) { const h = hold.shift(); fs.renameSync(h + '.part', h); } };
  const S = await openPage({ manifest: M }); const times = [], loads = []; let maxDev = 0, maxDevAt = null;
  try {
    await installDirector(S, TL, { cams, cuts: C.cuts, shutter: SHUTTER, ev: EV });
    S.check('boot');
    // skip ahead (state only) to the first frame to draw
    const first = seam ?? todo[0]; const tk = Date.now();
    for (let f = 0; f < first; f += 300) {
      const devs = await S.page.evaluate(async (n) => { const o = []; for (let i = 0; i < n; i++) { const p = await __vd.step(false); o.push(p.found ? [p.f, p.x, p.y, p.z, p.phase, p.label] : [p.f]); } return o; }, Math.min(300, first - f));
      for (const d of devs) { const q = tr[d[0]]; if (d.length > 1 && q && q.found) { const dv = Math.hypot(d[1] - q.x, d[2] - q.y, d[3] - q.z); if (dv > maxDev) { maxDev = dv; maxDevAt = d[0]; } if (dv > MAXDEV || d[4] !== q.phase || d[5] !== q.label) throw new Error(`frame ${d[0]} (skip-ahead): the hero is ${dv.toFixed(4)} m from its scout pose (limit ${MAXDEV}), phase ${d[4]} / ${q.phase}: the engine is not the one scouted - snapshot, scout and plan again`); } }
      S.check('skip-ahead');
      if (freeMB() < MEM_FLOOR) throw Object.assign(new Error(`${freeMB()} MB of memory free while skipping ahead`), { again: true });
    }
    if (first) log(`skip-ahead: ${first} frames (state only) in ${((Date.now() - tk) / 1000).toFixed(1)} s`);
    const endF = job.end && job.end.seconds ? TL.frames.length - Math.round(job.end.seconds * FPS) : TL.frames.length;
    for (let f = first; f <= b; f++) {
      const t1 = Date.now(); const ov = overlayState(TL, f); const draw = todoSet.has(f) || f === seam; const cap = C.capTab[C.capIdx[f]];
      // a fully opaque end card needs no 3-D frame
      const pose = await S.page.evaluate(async ([gpu, capt, ov]) => { const p = await __vd.step(gpu); if (capt) __vd.overlay({ ...ov, pose: p }); return p; }, [draw && !(ov.end >= 1), draw, { ...ov, cap, nos: C.capTab.some(c => c.cls === 'nos') }]);
      const q = tr[f];
      if (q && pose.found && q.found) { const dv = Math.hypot(pose.x - q.x, pose.y - q.y, pose.z - q.z); if (dv > maxDev) { maxDev = dv; maxDevAt = f; }
        if (dv > MAXDEV || pose.phase !== q.phase || pose.label !== q.label) throw new Error(`frame ${f}: the hero is ${dv.toFixed(4)} m from its scout pose (limit ${MAXDEV}), phase ${pose.phase} / ${q.phase}, label ${pose.label} / ${q.label}: snapshot, scout and plan again`); }
      else if (!!(q && q.found) !== !!pose.found) throw new Error(`frame ${f}: hero found ${pose.found} in the render, ${q && q.found} in the scout`);
      S.check('frame ' + f);
      if (!draw) continue;
      const png = await S.page.screenshot({ type: 'png' });
      await S.alive('frame ' + f); confirm();
      const pic = decodePng(png), bad = ov.end > 0 ? null : emptyPicture(pic);
      if (pic.w !== VW || pic.h !== VH) throw new Error(`frame ${f}: the picture is ${pic.w}x${pic.h}, wanted ${VW}x${VH}`);
      if (bad) throw Object.assign(new Error(`frame ${f}: an empty picture (${bad}), ${freeMB()} MB of memory free`), { again: true });
      if (f === seam) { seamRes = { frame: f, ...comparePictures(pic, decodePng(fs.readFileSync(name(f)))) }; log(`frame ${f} drawn again to compare with the session before: ${seamRes.same ? 'the same picture' : JSON.stringify(seamRes)}`);
        if (seamRes.over > 5e-4) throw new Error(`frame ${f}: this session draws another picture than the one before (${(100 * seamRes.over).toFixed(2)} % of the pixels, up to ${seamRes.max} of 255): a seam would show`); continue; }
      fs.writeFileSync(name(f) + '.part', png); hold.push(name(f));   // never a half-written frame under its name
      const free = freeMB(), dt = (Date.now() - t1) / 1000; times.push(dt); loads.push(os.loadavg()[0]);
      if (!quiet) log(`frame ${f} (${f - a + 1}/${b - a + 1}) ${dt.toFixed(2)} s  ${cap.phase} · ${cap.cls} ${pose.gs != null ? pose.gs.toFixed(0) + ' kt' : ''}  ${free} MB free`);
      if (f < b && free < MEM_FLOOR) { stop = 'memory'; log(`render: ${free} MB of memory free (floor ${MEM_FLOOR}): stopped after frame ${f}`); break; }
    }
    if (hold.length) { await S.page.evaluate(() => __vclock.settle(4)); await S.alive('after the last picture'); confirm(); }
    const rl = fs.existsSync(P('render_log.json')) ? rd('render_log.json') : [];
    const sp = times.length ? { min: +Math.min(...times).toFixed(2), median: +median(times).toFixed(2), max: +Math.max(...times).toFixed(2) } : null;
    rl.push({ at: new Date().toISOString(), dir: path.basename(FD), range: [a, b], drawn: times.length, ...(stop ? { stop } : {}), ...(seamRes ? { seam: seamRes } : {}), stamp, app: M.tree, git_head: M.git_head, s_per_frame: sp,
      load1: loads.length ? { min: +Math.min(...loads).toFixed(1), median: +median(loads).toFixed(1), max: +Math.max(...loads).toFixed(1) } : null,
      max_dev_m: +maxDev.toFixed(5), max_dev_at: maxDevAt, limit_m: MAXDEV, shutter: SHUTTER, errors: S.errors.length, models_served: S.models() });
    wr('render_log.json', JSON.stringify(rl, null, 1));
    log(`render ${a}-${b}: ${times.length} frames; s/frame min ${sp.min} median ${sp.median} max ${sp.max} (load ${rl[rl.length - 1].load1.median}); hero vs scout max ${maxDev.toFixed(5)} m (limit ${MAXDEV}); errors ${S.errors.length}; models ${Object.entries(S.models()).map(([k, h]) => k + ' ' + h.slice(0, 8)).join(', ')}`);
    if (endF < TL.frames.length && b >= endF) log('end card from frame', endF);
  } catch (e) {
    if (hold.length) log(`render: ${hold.length} picture(s) nothing had confirmed thrown away: ${hold.map(h => path.basename(h)).join(', ')}`);
    if (!e.again) e.again = browserGone(e) || await S.page.evaluate(() => !!window.__glLost).catch(() => true);   // (an error of a page that has lost its context is that loss, not a fault of its own)
    e.drawn = times.length - hold.length; e.seam = seamRes; throw e;
  } finally { for (const h of hold) fs.rmSync(h + '.part', { force: true }); await S.close().catch(() => {}); }
  return { a, b, times, maxDev, stop, seam: seamRes };
}
const median = (v) => { const s = v.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
// any message at -loglevel error fails the step: ffmpeg 6.1 exits 0 after a decode error (it repeats the previous frame)
function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], { stdio: ['ignore', 'inherit', 'pipe'] });
  const err = r.stderr ? r.stderr.toString().trim() : '';
  if (err) console.error(err.split('\n').slice(0, 8).join('\n'));
  if (r.status !== 0 || err) throw new Error(`ffmpeg failed (exit ${r.status}${err ? ', ' + err.split('\n').length + ' error line(s)' : ''})`);
}
const clipName = () => opt('name', opt('test') ? 'test_' + opt('test') : job.case.toLowerCase() === 's' ? 'sf50_takeoff' : 'pc12_landing');
// RGB -> video colours by the BT.709 matrix, and the file says so: without a word ffmpeg takes the BT.601 matrix, and players read a picture of this height as BT.709 (the same settings in relayer.py)
const FINAL = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart'];
const MASTER = ['-c:v', 'libx264rgb', '-crf', '8', '-preset', 'medium', '-g', '60', '-movflags', '+faststart'];   // stays in RGB: 50 dB or more against the pictures at a ninth of their size (measured, docs/phase3_video.md 26)
const countFrames = (file) => parseInt(spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', file]).stdout.toString().trim(), 10);
/** frames a..b of a directory -> a video file; every picture must be there, whole, and of this plan: the image2 demuxer stops at the first gap and exits 0 */
function encodeRange(FD, stamp, a, b, out, how) {
  const sf = path.join(FD, 'PLAN_STAMP');
  if (!fs.existsSync(sf) || fs.readFileSync(sf, 'utf8').trim().split('\n')[0] !== stamp) throw new Error(`${path.relative(ROOT, FD)} holds no frames of this plan (PLAN_STAMP): render first`);
  const miss = [], bad = []; const tc = Date.now();
  for (let f = a; f <= b; f++) { const fn = path.join(FD, String(f).padStart(5, '0') + '.png'); if (!fs.existsSync(fn)) miss.push(f); else if (!pngOk(fn)) bad.push(f); }
  if (miss.length) throw new Error(`${miss.length} of ${b - a + 1} frames missing (first ${miss.slice(0, 6).join(', ')}): render them first`);
  if (bad.length) throw new Error(`${bad.length} of ${b - a + 1} frames damaged (not a complete PNG; first ${bad.slice(0, 6).join(', ')}): render the range again (damaged frames are re-drawn)`);
  log(`encode: frames ${a}-${b} all present and complete (PNG CRCs checked in ${((Date.now() - tc) / 1000).toFixed(1)} s)`);
  const t = Date.now();
  try {
    ffmpeg(['-framerate', String(FPS), '-start_number', String(a), '-i', path.join(FD, '%05d.png'), '-frames:v', String(b - a + 1), ...how, '-r', String(FPS), out]);
  } catch (e) { if (fs.existsSync(out)) fs.renameSync(out, out + '.failed'); throw new Error(`${e.message}: nothing encoded under ${path.basename(out)} (kept as ${path.basename(out)}.failed)`); }
  const got = countFrames(out);
  if (got !== b - a + 1) { fs.renameSync(out, out + '.short'); throw new Error(`encoded ${got} frames, expected ${b - a + 1}: kept as ${path.basename(out)}.short`); }
  log('encoded', path.relative(ROOT, out), (fs.statSync(out).size / 1e6).toFixed(2), 'MB,', got, 'frames (ffprobe count),', ((Date.now() - t) / 1000).toFixed(1), 's');
  return out;
}
async function encode() { const { TL, stamp } = await checkedPlan(); const [a, b] = rangeOf(TL); return encodeRange(P(opt('dir', 'frames')), stamp, a, b, P(clipName() + '.mp4'), FINAL); }
// ---------------------------------------------------------------- a film in pieces (V-067): two films of 2560 x 1440 need some 29 GB as single pictures
const PIECE_DB = 44;   // dB: the least a picture of a master may agree with its PNG (measured: 50 and more; the picture of the next frame stays far below)
const pieceName = (a, b) => `p_${String(a).padStart(5, '0')}_${String(b).padStart(5, '0')}`;
function piecesOf(n) { const len = Math.max(2, Math.round(+opt('len', 300))), L = []; for (let a = 0; a < n; a += len) L.push([a, Math.min(n, a + len) - 1]); if (L.length > 1 && L[L.length - 1][1] === L[L.length - 1][0]) { L.pop(); L[L.length - 1][1] = n - 1; } return L; }
/** what is there: [{ a, b, file, meta }] in the order of the film; a file without its record (a stop in the middle) does not count */
function piecesDone(MD, stamp) {
  if (!fs.existsSync(MD)) return []; const L = [];
  for (const f of fs.readdirSync(MD).sort()) { const m = /^p_(\d{5})_(\d{5})\.json$/.exec(f); if (!m) continue; const meta = JSON.parse(fs.readFileSync(path.join(MD, f), 'utf8')), file = path.join(MD, f.replace(/json$/, 'mp4'));
    if (meta.stamp === stamp && fs.existsSync(file) && fs.statSync(file).size === meta.bytes) L.push({ a: +m[1], b: +m[2], file, meta }); }
  return L;
}
async function parts() {
  const { TL, stamp } = await checkedPlan(); const MD = P('parts'), FD = P('frames'); fs.mkdirSync(MD, { recursive: true }); fs.mkdirSync(FD, { recursive: true }); guardDir(MD, stamp); guardDir(FD, stamp);
  const all = piecesOf(TL.frames.length), have = new Set(piecesDone(MD, stamp).map(q => pieceName(q.a, q.b))), left = all.filter(q => !have.has(pieceName(...q))); let n = +opt('n', left.length);
  if (have.size && ![...have].every(k => all.some(q => pieceName(...q) === k))) throw new Error('the pieces that are there have another length: call with the same --len');
  log(`parts: ${all.length} pieces, ${left.length} to do`);
  for (const [a, b] of left) {
    if (n-- <= 0) break; const t = Date.now(), nm = pieceName(a, b), out = path.join(MD, nm + '.mp4'), sf = path.join(MD, nm + '.psnr'), jf = path.join(MD, nm + '.joint'); let idle = 0;
    const st = fs.statfsSync(OUTD), gb = st.bavail * st.bsize / 1e9, need = (b - a + 1) * VW * VH * 1.6 / 1e9 + 1;   // (a PNG of the trial takes 1.0 to 1.4 bytes a pixel)
    if (gb < need) throw new Error(`${gb.toFixed(1)} GB free on the disk, a piece of ${b - a + 1} pictures needs up to ${need.toFixed(1)}: make room or take a shorter --len`);
    for (;;) {
      let r; try { r = await render({ range: [a, b] }); } catch (e) { if (!e.again) throw e; log('session ended:', e.message); r = { times: new Array(e.drawn || 0), stop: 'lost', seam: e.seam }; }
      if (r.seam && r.seam.frame === a - 1) fs.writeFileSync(jf, JSON.stringify(r.seam)); if (!r.stop) break;
      idle = r.times.length ? 0 : idle + 1; if (idle >= 5) { log(`five sessions without a picture (${r.stop}): stopped, the same command goes on`); process.exitCode = 4; return; }
      if (idle) await sleep(60000);
    }
    encodeRange(FD, stamp, a, b, out, MASTER);
    // the master against the pictures, one by one, before these are deleted
    ffmpeg(['-i', out, '-framerate', String(FPS), '-start_number', String(a), '-i', path.join(FD, '%05d.png'), '-lavfi', `[0:v]settb=1/${FPS},setpts=N,format=gbrp[x];[1:v]settb=1/${FPS},setpts=N,format=gbrp[y];[x][y]psnr=shortest=1:stats_file=${sf}`, '-frames:v', String(b - a + 1), '-f', 'null', '-']);
    const db = [...fs.readFileSync(sf, 'utf8').matchAll(/psnr_avg:(\S+)/g)].map(m => m[1] === 'inf' ? 99 : +m[1]), lo = Math.min(...db); fs.rmSync(sf);
    if (db.length !== b - a + 1 || !(lo >= PIECE_DB)) throw new Error(`${nm}: the master does not show the pictures (${db.length} compared, worst ${lo} dB, wanted ${PIECE_DB}): pictures kept`);
    fs.writeFileSync(path.join(MD, nm + '.json'), JSON.stringify({ stamp, range: [a, b], bytes: fs.statSync(out).size, sha256: sha256(fs.readFileSync(out)), psnr_min: lo, seam: fs.existsSync(jf) ? JSON.parse(fs.readFileSync(jf, 'utf8')) : null })); fs.rmSync(jf, { force: true });
    for (let f = Math.max(0, a - 1); f < b; f++) fs.rmSync(path.join(FD, String(f).padStart(5, '0') + '.png'), { force: true });   // (the last one stays: the next piece is compared with it)
    log(`piece ${nm}: ${(fs.statSync(out).size / 1e6).toFixed(1)} MB, worst picture ${lo.toFixed(1)} dB, pictures deleted; ${((Date.now() - t) / 60000).toFixed(1)} min`);
  }
  const rest = all.length - piecesDone(MD, stamp).length; log(rest ? `parts: ${rest} to do` : 'parts: complete, next: join');
}
async function join() {
  const { TL, stamp } = await checkedPlan(); const L = piecesDone(P('parts'), stamp), N = TL.frames.length; let at = 0;
  for (const q of L) { if (q.a !== at) break; if (sha256(fs.readFileSync(q.file)) !== q.meta.sha256) throw new Error(`${path.basename(q.file)} is not the file that was checked`); at = q.b + 1; }
  if (at !== N) throw new Error(`the pieces end at frame ${at - 1} of ${N - 1}: run the parts stage`);
  const open = L.filter(q => q.a > 0 && !(q.meta.seam && q.meta.seam.same)); if (open.length) log(`join: at ${open.length} joint(s) the last picture was not found the same byte for byte: ${open.map(q => q.a).join(', ')}`);
  const plan = P('parts/parts.json'), out = P(clipName() + '.mp4'); fs.writeFileSync(plan, JSON.stringify(L.map(q => ({ video: q.file, old: null, range: [q.a, q.b] }))));
  const r = spawnSync('python3', ['-I', '-B', path.join(ROOT, 'tools/video/relayer.py'), '--plan=' + plan, '--mp4=' + out, '--fps=' + FPS], { stdio: 'inherit' }); if (r.status !== 0) throw new Error('relayer.py failed');
  const got = countFrames(out); if (got !== N) { fs.renameSync(out, out + '.short'); throw new Error(`joined ${got} frames, expected ${N}: kept as ${path.basename(out)}.short`); }
  log('joined', path.relative(ROOT, out), (fs.statSync(out).size / 1e6).toFixed(1), 'MB,', got, 'frames from', L.length, 'pieces');
}
function stills() {
  const nm = clipName(); const clip = P(nm + '.mp4');
  const dur = +spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', clip]).stdout.toString().trim();
  const outs = [];
  for (const [k, q] of [[1, 0.1], [2, 0.5], [3, 0.9]]) { const o = P(`${nm}_still${k}.png`); ffmpeg(['-ss', (dur * q).toFixed(3), '-i', clip, '-frames:v', '1', o]); outs.push(o); }
  log('stills:', outs.map(o => path.relative(ROOT, o)).join(' '));
}
async function determinism() {
  const { TL } = await checkedPlan(); const [a, b] = rangeOf(TL);
  const hash = (d) => Object.fromEntries(fs.readdirSync(P(d)).filter(f => f.endsWith('.png')).map(f => [f, sha256(fs.readFileSync(path.join(P(d), f)))]));
  for (const d of ['det_A', 'det_B', 'det_C']) fs.rmSync(P(d), { recursive: true, force: true });
  const whole = async (o) => { if ((await render({ ...o, quiet: true })).stop) throw new Error('stopped for lack of memory: run determinism again'); };
  await whole({ dir: 'det_A', range: [a, b] });
  await whole({ dir: 'det_B', range: [a, b] });
  const c0 = Math.max(0, a - (+opt('lead', 6)));
  await whole({ dir: 'det_C', range: [c0, b] });   // renders c0..a-1 too: a drawn frame must not change later ones
  const A = hash('det_A'), B = hash('det_B'), Cc = hash('det_C');
  const keys = Object.keys(A).sort(); let ab = 0, ac = 0;
  for (const k of keys) { if (A[k] === B[k]) ab++; if (A[k] === Cc[k]) ac++; }
  const res = { range: [a, b], lead: a - c0, shutter: SHUTTER, frames: keys.length, sameAB: ab, sameAC: ac, sha: Object.fromEntries(keys.map(k => [k, A[k].slice(0, 16)])) };
  wr('determinism.json', res); log('determinism:', JSON.stringify({ frames: res.frames, shutter: SHUTTER, identical_two_runs: ab, identical_after_rendering_earlier_frames: ac }));
  if (ab !== keys.length || ac !== keys.length) process.exitCode = 4;
}

const stages = stage === 'all' ? ['scout', 'plan', 'render', 'encode', 'stills'] : [stage];
for (const s of stages) {
  if (s === 'snapshot') await snapshotStage(); else if (s === 'scout') await scout(); else if (s === 'plan') await plan(); else if (s === 'render') { if ((await render()).stop) process.exitCode = 4; }
  else if (s === 'encode') await encode(); else if (s === 'parts') await parts(); else if (s === 'join') await join(); else if (s === 'stills') stills(); else if (s === 'determinism') await determinism();
  else { console.error('unknown stage', s); process.exit(2); }
  if (process.exitCode && stages.length > 1) break;
}
process.exit(process.exitCode || 0);
