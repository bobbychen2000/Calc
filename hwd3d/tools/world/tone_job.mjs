// Brightness of the drawn ground against NAIP 2024 (F-036). Job of livetest.mjs: pictures straight down at the sun of the flight, without paint, lamps, aircraft and lens effects.
//   W=1200 H=1200 RELAY=none node livetest.mjs tools/world/tone_job.mjs      -> out/phase4/work_ground/tone_<place>.png, tone_views.json
//   python3 -B tools/world/measure_tone.py                                   compares them with the photograph, class by class
import fs from 'node:fs'; import path from 'node:path';
const PLACES = { runways: [100, 60], north: [-150, -520], green: [-60, -330], east: [560, 130], south: [130, 330], town: [-900, 900] };   // 400 x 400 m each
export default async ({ page, base, log }) => {
  const dir = 'out/phase4/work_ground'; fs.mkdirSync(dir, { recursive: true });
  await page.goto(base + 'live.html?mode=snapshot&fixedres=1&site=' + (process.env.SITE || 'ground,pavement')); await page.waitForFunction(() => window.__hwdReady || window.__hwdError, null, { timeout: 0 }); const err = await page.evaluate(() => window.__hwdError); if (err) throw new Error(err);
  const el = await page.evaluate(async () => { HWD.qa.pause(true); await HWD.world.ready; const E = HWD.env; E.forced = true; E.reports = [{ rawOb: 'METAR KHWD 201754Z 00000KT 10SM CLR 17/10 A3000', obsTime: Date.parse('2024-05-20T17:54:00Z') / 1000 }];
    // the sun of the flight: 48.7 degrees high in the morning (docs of report A)
    let a = Date.parse('2024-05-20T14:00:00Z'), b = Date.parse('2024-05-20T19:30:00Z'); for (let i = 0; i < 24; i++) { const m = (a + b) / 2; E.clock.overrideT = m; HWD.applyEnv(); if (HWD.world.sunEl < 48.7) a = m; else b = m; }
    const keep = HWD.world.items.filter(it => /^(ground|land)/.test(it.prog)); HWD.world.items = keep; HWD.world.modules = {}; for (const v of HWD.views.map.values()) v.visible = false; HWD.scene.staticLights.length = 0; HWD.setPost({ vignette: 0, bloom: 0, grain: 0, sat: 1 }); return [HWD.world.sunEl, HWD.env.state.sun.az]; });
  log('sun', el.map(v => v.toFixed(1)).join(', '));
  for (const [k, p] of Object.entries(PLACES)) { const url = await page.evaluate((p) => { const h = 4000, y = HWD.site.groundY(p[0], p[1]) + h; HWD.setCamera(() => ({ pos: [p[0], y, p[1]], dir: [0, -1, 0], up: [0, 0, -1], fov: 2 * Math.atan(200 / h), near: 100, split: 8000, far: 40000, shadowSplits: [5000, 6000, 7000] })); for (const v of HWD.views.map.values()) v.visible = false; const it = HWD.world.items; HWD.world.items = it.filter(i => /^(ground|land)/.test(i.prog)); return HWD.qa.shot(1); }, p); fs.writeFileSync(path.join(dir, `tone_${k}.png`), Buffer.from(url.split(',')[1], 'base64')); log(k); }
  fs.writeFileSync(path.join(dir, 'tone_views.json'), JSON.stringify({ places: PLACES, half: 200, sun: el }));
};
