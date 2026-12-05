// tools/shot.cjs + timing: renders like the project's tool, then times N plain frames (renderNow + a 1-pixel read,
// so the GPU work is finished) and reports renderer.info, the MSAA sample count and the card atlases' build time.
//   HOUSE_PORT=8791 node shot2.cjs OUT.png "query" WIDTH [N]
const { chromium } = require('/opt/node-tools/node_modules/playwright');
(async () => {
  const [out, q, wArg, nArg] = process.argv.slice(2);
  const w = +(wArg || 1100), N = +(nArg || 0);
  const port = process.env.HOUSE_PORT || 8777;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(600000);
  const logs = [];
  page.on('console', (m) => { if (m.type() === 'error') logs.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => logs.push('pageerror: ' + e));
  let aspect = 16 / 9;
  const P = new URLSearchParams(q);
  try {
    const meta = await (await fetch(`http://localhost:${port}/out/${P.get('meta') || 'house_meta.json'}`)).json();
    const c = (meta.cameras || {})[P.get('view')];
    if (c) aspect = c.w / c.h;
  } catch (e) { logs.push('meta: ' + e); }
  await page.setViewportSize({ width: w, height: Math.round(w / aspect) });
  const t0 = Date.now();
  await page.goto(`http://localhost:${port}/web/index.html?ui=0&${q}`);
  const info = await page.evaluate(async (N) => {
    const t0 = performance.now();
    while (!window.viewer && performance.now() - t0 < 60000) await new Promise((r) => setTimeout(r, 50));
    const r = await window.viewer.ready;
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    window.viewer.renderNow();
    const passes = await window.viewer.settle();
    const st = window.viewer.stage, rd = st.renderer, gl = rd.getContext();
    const px = new Uint8Array(4);
    const times = [];
    for (let i = 0; i < N; i++) {
      const t = performance.now();
      rd.render(st.scene, st.camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      times.push(Math.round(performance.now() - t));
    }
    const atl = {};
    for (const [k, v] of Object.entries(window.__cardsAtlas || {})) atl[k] = Math.round(v.ms);
    return Object.assign({ passes, samples: gl.getParameter(gl.SAMPLES), calls: rd.info.render.calls, tris: rd.info.render.triangles, times, atlasMs: atl }, r);
  }, N).catch((e) => ({ error: String(e) }));
  await page.screenshot({ path: out });
  console.log(out, Math.round((Date.now() - t0) / 1000) + 's', JSON.stringify(info));
  for (const l of logs.slice(0, 8)) console.log(l);
  await browser.close();
})();
