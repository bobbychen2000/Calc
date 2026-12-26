// The pictures of phase 4 (docs/phase4_design.md 11): the same cameras for everybody, from the real app with recorded traffic (one frozen instant).
//   W=1600 H=900 RELAY=none node livetest.mjs jobs/airport.mjs
//   CAMS=overview,tower,..   (default: all)      LIGHTS=noon,low,dusk,night,closed,grey   (default: noon,night)
//   DIR=out/phase4/pictures/<name>               (default: out/phase4/pictures/now)
//   SITE=new | old | ground,pavement             the model of the airport (js/world/site_model.js)
//   AT=<minutes into the recording>              another instant; PACK=<path> another recording
//   EYE=name:x,h,z,yaw,pitch,fov;..           more cameras (h: metres above the ground), taken instead of CAMS
//   WALK=<n>                                     n frames of a slow sideways camera at each place (flicker test) -> <cam>_<light>_wNN.png and a difference figure
//   TIME=<n>                                     n frames of each camera, timed (no picture kept)
// Pictures stay in out/. No clock, no panel, no name is in them.
import fs from 'node:fs'; import path from 'node:path';
const env = process.env, D = Math.PI / 180;
// an eye camera: e = [x, metres above the ground, z], look at a heading (deg true) and pitch (deg, down > 0); o: an orbit camera like the app's views
export const CAMS = {
  overview: { view: 'overview' }, tower: { view: 'tower' }, green: { view: 'green' }, west: { view: 'west' },
  final28l: { final: ['28L', 2000, 4.0, 35], fov: 28 },
  chase: { chase: true },
  ne_ramp: { o: [425, -150], yaw: 60, pitch: 30, dist: 330, fov: 50 },
  south_ramp: { o: [165, 385], yaw: 200, pitch: 28, dist: 300, fov: 50 },
  eye_rows: { e: [-262, 1.7, -607], yaw: 28, pitch: 1, fov: 60 },
  eye_hold: { e: [-160, 1.7, -282], yaw: 256, pitch: 2, fov: 60 },
  low28l: { e: [905, 9, 640], yaw: 300, pitch: 8, fov: 50 },
  hills: { e: [-700, 260, 250], yaw: 68, pitch: 6, fov: 50 },
  bay: { e: [-2300, 300, 900], yaw: 244, pitch: 9, fov: 50 },
  fuel: { o: [-67, -544], yaw: 20, pitch: 24, dist: 90, fov: 50 },
};
// t: a day of the recording's month; low: the afternoon moment with the sun 6 degrees high; the reports are made up for the test (grey: overcast, wind, rain far off)
const DAY = '2026-11-10T';
export const LIGHTS = {
  noon: { t: DAY + '20:00:00Z', wx: '29008KT 10SM FEW060 19/12 A2992' },
  low: { el: 6, wx: '29008KT 10SM FEW060 17/12 A2992' }, dusk: { el: -4, wx: '29006KT 10SM CLR 15/11 A2992' },
  night: { t: '2026-11-11T04:30:00Z', wx: '29005KT 10SM CLR 13/10 A2994' }, closed: { t: '2026-11-11T07:30:00Z', wx: '29003KT 10SM CLR 12/10 A2994' },
  grey: { t: DAY + '20:00:00Z', wx: '20018G27KT 5SM BR OVC012 14/12 A2966' },
};
export default async ({ page, base, log, OUT }) => {
  const dir = path.resolve(env.DIR || 'out/phase4/pictures/now'); fs.mkdirSync(dir, { recursive: true });
  const extra = (env.EYE || '').split(';').filter(Boolean).map(e => { const [n, v] = e.split(':'), [x, h, z, yaw, pitch, fov] = v.split(',').map(Number); CAMS[n] = { e: [x, h, z], yaw, pitch, fov }; return n; });
  const cams = extra.length ? extra : (env.CAMS || Object.keys(CAMS).join(',')).split(','), lights = (env.LIGHTS || 'noon,night').split(','), t0 = Date.now();
  const q = new URLSearchParams({ mode: 'snapshot', fixedres: '1' }); if (env.SITE) q.set('site', env.SITE); if (env.AT) q.set('at', env.AT); if (env.PACK) q.set('pack', env.PACK);
  await page.goto(base + 'live.html?' + q); await page.waitForFunction(() => window.__hwdReady || window.__hwdError, null, { timeout: +(env.BOOT || 400) * 1000 });   // (a module with an error in it never sets either)
  const err = await page.evaluate(() => window.__hwdError); if (err) throw new Error(err);
  await page.evaluate(async () => { HWD.qa.pause(true); HWD.qa.hideUI(true); await HWD.world.ready; if (HWD.world.settled) await HWD.world.settled(); });
  // the detailed aircraft are there, too
  await page.waitForFunction(() => { HWD.frameNow(); return ![...HWD.views.map.values()].some(v => v.loaded === false && !v.error); }, null, { timeout: 180000, polling: 1500 }).catch(() => log('some aircraft models did not load in time'));
  log('ready in', Date.now() - t0, 'ms', JSON.stringify(await page.evaluate(() => ({ stats: HWD.world.stats, counts: HWD.qa.counts().phases }))).slice(0, 1500));
  for (const l of lights) {
    const el = await page.evaluate(([L, day]) => {
      const E = HWD.env, set = (t) => { E.clock.overrideT = t; const d = new Date(t), z = (n) => String(n).padStart(2, '0'), ob = new Date(t - 20 * 60e3);
        E.forced = true; E.reports = [{ rawOb: `METAR KHWD ${z(ob.getUTCDate())}${z(ob.getUTCHours())}${z(ob.getUTCMinutes())}Z ${L.wx}`, obsTime: ob / 1000 }]; HWD.applyEnv(); return HWD.world.sunEl; };
      if (L.t) return set(Date.parse(L.t)); let a = Date.parse(day + '20:00:00Z'), b = a + 7 * 3600e3; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (set(m) > L.el) a = m; else b = m; } return set(a);
    }, [LIGHTS[l], DAY]);
    for (const c of cams) {
      const K = CAMS[c]; if (!K) { log('no camera', c); continue; } const t1 = Date.now();
      const ok = await page.evaluate(async (K) => {
        const site = HWD.site, D = Math.PI / 180, h = site.terrainY || site.groundY, eye = (pos, yaw, pitch, fov, hAbove) => ({ pos, dir: [Math.cos(pitch * D) * Math.sin(yaw * D), -Math.sin(pitch * D), -Math.cos(pitch * D) * Math.cos(yaw * D)], up: pitch > 89 ? [0, 0, -1] : [0, 1, 0], fov: fov * D, near: Math.min(2, Math.max(0.2, hAbove * 0.15)), split: 5000, far: 40000, shadowSplits: [80, 450, 2500] });
        let cam = null; HWD.setCamera(null);
        if (K.view) { if (!HWD.qa.view(K.view)) return false; }
        else if (K.o) HWD.qa.look([K.o[0], h(K.o[0], K.o[1]), K.o[1]], K.yaw, K.pitch, K.dist, K.fov);
        else if (K.e) cam = eye([K.e[0], h(K.e[0], K.e[2]) + K.e[1], K.e[2]], K.yaw, K.pitch, K.fov, K.e[1]);
        else if (K.final) { const { thrWorld, rwyAxis, FT } = await import('./js/geo.js'), [end, d, gp, tch] = K.final, A = rwyAxis(end), T = thrWorld(end), hh = d * Math.tan(gp * D) + tch * FT;
          cam = eye([T[0] - A.dir[0] * d, h(T[0], T[2]) + hh, T[2] - A.dir[1] * d], A.hdg, Math.atan2(hh, d + 300) / D, K.fov, hh); }
        else if (K.chase) { const T = HWD.qa.tracks().filter(t => t.drawn && t.valid && t.cls !== 'heli'), on = (t) => HWD.site.runwayAt(t.x, t.z), t = T.find(t => /landing|roll|flare/i.test(t.phase) && on(t)) || T.filter(t => !t.ground).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]; if (!t || !HWD.qa.aircraft(t.id, 45, 12)) return false; }
        HWD.__cam = cam; HWD.setCamera(cam ? () => HWD.__cam : null); return true;
      }, K);
      if (!ok) { log('camera has nothing to look at:', c); continue; }
      // a detailed model fades in over its stand-in by the clock, which stands still here: the models this camera needs are loaded and their fade is ended
      await page.waitForFunction(() => { HWD.frameNow(); const V = [...HWD.views.map.values()]; for (const v of V) if (v._in < 1 && v.loaded) v._in = 1; return !V.some(v => v.loaded === false && !v.error); }, null, { timeout: 60000, polling: 500 }).catch(() => log('some aircraft models did not load in time'));
      await page.evaluate(async () => { HWD.frameNow(); if (HWD.parked) await HWD.parked.settle(HWD.lastCamera().pos); });   // (and the parked aircraft of the photograph)
      const grab = (n) => page.evaluate((n) => HWD.qa.shot(n), n);
      if (env.TIME) { const ms = await page.evaluate((n) => { HWD.frameNow(); HWD.R.readPixels(); const T = []; for (let i = 0; i < n; i++) { const a = performance.now(); HWD.frameNow(); HWD.R.readPixels(); T.push(performance.now() - a); } T.sort((a, b) => a - b); return T; }, +env.TIME); log('time', c, l, 'median', Math.round(ms[ms.length >> 1]), 'ms, least', Math.round(ms[0])); continue; }
      if (env.WALK) { await page.evaluate(() => { HWD.__w = null; HWD.frameNow(); }); for (let i = 0; i < +env.WALK; i++) { await page.evaluate((i) => { const C = HWD.lastCamera(), s = 0.12; if (!HWD.__w) HWD.__w = { pos: C.pos.slice(), dir: C.dir.slice() }; const w = HWD.__w, r = [-w.dir[2], 0, w.dir[0]], n = Math.hypot(r[0], r[2]) || 1;
          const k = { ...(HWD.__cam || HWD.rig.camera()), pos: [w.pos[0] + r[0] / n * s * i, w.pos[1], w.pos[2] + r[2] / n * s * i], dir: w.dir }; delete k.target; HWD.setCamera(() => k); }, i); fs.writeFileSync(path.join(dir, `${c}_${l}_w${String(i).padStart(2, '0')}.png`), Buffer.from((await grab(1)).split(',')[1], 'base64')); } log('walk', c, l, ((Date.now() - t1) / 1000).toFixed(0) + ' s'); continue; }
      fs.writeFileSync(path.join(dir, `${c}_${l}.png`), Buffer.from((await grab(2)).split(',')[1], 'base64')); log(`${c}_${l}.png  sun ${el.toFixed(1)}  ${((Date.now() - t1) / 1000).toFixed(1)} s`);
    }
  }
};
