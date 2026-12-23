// Exposure at a low sun, before and after (Phase 6; js/env/render_env.js lowSunBoost, docs/phase6_page.md section 5): the same scene with the sun at 30, 20, 12, 8, 4 and
// 0 deg (morning of the recorded day; EVENING=1: the afternoon), each drawn with the former exposure (one constant down to 8 deg, +0.25 from 8 to 2 deg) and with the app's.
// Prints the mean and the median brightness of the ground part of each picture, so "half as bright as noon" is a number. Then LOOK at the pictures.
// SUN=8,4,2,0,-3,-6: other heights; NOON=0: without the noon pair.
//   RELAY=none OUT=out/page_test/lowsun W=960 H=540 node livetest.mjs jobs/lowsun.mjs
export default async ({ page, base, OUT, log }) => {
  const fs = await import('node:fs'), path = await import('node:path');
  await page.goto(base + 'live.html?mode=replay&fixedres=1'); await page.waitForFunction(() => window.__hwdReady || window.__hwdError, null, { timeout: 0 }); await page.waitForTimeout(9000);
  await page.evaluate(() => HWD.qa.pause(true));
  const times = await page.evaluate(async ({ evening, LIST, NOON }) => {
    const { sunPosition, sunEvents } = await import('./js/env/ephemeris.js'), D = new Date(HWD.qa.sceneTime() - 8 * 3600e3), E = sunEvents(D.getUTCFullYear(), D.getUTCMonth() + 1, D.getUTCDate(), -8), noon = E.transit.getTime(), out = NOON ? [['noon', noon]] : [];
    const el = (t) => { const p = sunPosition(new Date(t)); return p.elTrue ?? p.el ?? p.elevation; };
    for (const want of LIST) { let a = noon - 7 * 3600e3 * (evening ? -1 : 1), b = noon; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (el(m) < want) a = m; else b = m; } out.push([want, b]); } return out;
  }, { evening: !!process.env.EVENING, NOON: process.env.NOON !== '0', LIST: (process.env.SUN || '30,20,12,8,4,0').split(',').map(Number) });
  const V = { runway: [[-250, 0, 60], 118 + 180, 9, 420, 45], ramp: [[-60, 0, -335], 60, 16, 170, 45] }, only = (process.env.VIEWS || 'runway,ramp').split(',');
  for (const [name, t] of times) for (const v of only) for (const how of ['before', 'after']) {
    const r = await page.evaluate(async ({ t, v, how }) => {
      const { lowSunBoost } = await import('./js/env/render_env.js'), s = (a, b, x) => { const q = Math.min(1, Math.max(0, (x - a) / (b - a))); return q * q * (3 - 2 * q); };
      HWD.env.clock.overrideT = t; HWD.applyEnv(); const E = HWD.env.state, el = E.sun.elTrue, dark = s(2, -10, el), now = HWD.world._env.exposure, was = now + (0.25 * s(8, 2, el) - lowSunBoost(el)) * (1 - dark);
      HWD.setPost({ ev: how === 'before' ? Math.log2(was / now) : 0 }); const p = v[0]; HWD.qa.look([p[0], HWD.site.groundY(p[0], p[2]) + 1, p[2]], v[1], v[2], v[3], v[4]);
      const url = HWD.qa.shot(3), px = HWD.R.readPixels(), W = HWD.R.W, H = HWD.R.H, L = []; for (let y = 0; y < H * 0.55; y += 3) for (let x = 0; x < W; x += 3) { const i = (y * W + x) * 4; L.push(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]); } L.sort((a, b) => a - b);
      return { url, el: +el.toFixed(1), ex: +(how === 'before' ? was : now).toFixed(3), mean: Math.round(L.reduce((a, b) => a + b, 0) / L.length), med: Math.round(L[L.length >> 1]) };
    }, { t, v: V[v], how });
    fs.writeFileSync(path.join(OUT, `sun_${v}_${name}_${how}.png`), Buffer.from(r.url.split(',')[1], 'base64')); log(`${v} sun ${r.el} deg ${how}: exposure ${r.ex}, ground mean ${r.mean}, median ${r.med} of 255`);
  }
};
