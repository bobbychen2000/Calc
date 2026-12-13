// Headless screenshots of the dev viewer (software GL).  Needs `python3 -m http.server 8777 --directory house`.
//   node tools/shot.cjs OUT.png "view=cam:frames/seg002_043.jpg&mode=white" [WIDTH | WIDTHxHEIGHT] [OUT2.png "query2" ...]
// The canvas takes the aspect of a photo-matched camera when the view names one; WIDTH (default 1280) sets its width.
// Add hq=N to the query for a refined still (N passes: soft shadows, sky-light shading, antialiasing; slow in software GL).
const { chromium } = require('playwright');

(async () => {

const args = process.argv.slice(2);
const jobs = [];
for (let i = 0; i < args.length;) {
  const out = args[i++], q = args[i++];
  let w = 1280, h = 0;
  if (i < args.length && /^\d+(x\d+)?$/.test(args[i])) { const m = args[i++].split('x'); w = +m[0]; h = +(m[1] || 0); }
  jobs.push({ out, q, w, h });
}
const port = process.env.HOUSE_PORT || 8777;
// At most HOUSE_SHOT_SLOTS (default 3) of these run at once on the machine: several agents rendering in parallel with
// software GL had put 6 browsers (~1.2 GB each) on 4 cores.  A slot is a directory under /tmp/house_shot_slots holding
// the owner's pid (mkdir is atomic); a slot whose owner is gone is taken over.  HOUSE_SHOT_SLOTS=0 switches it off.
const fs = require('fs');
const nSlots = +(process.env.HOUSE_SHOT_SLOTS ?? 3);
let slot = null;
if (nSlots > 0) {
  const root = '/tmp/house_shot_slots';
  fs.mkdirSync(root, { recursive: true });
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  let waited = 0;
  while (slot === null) {
    for (let i = 0; i < nSlots && slot === null; i++) {
      const d = `${root}/slot${i}`;
      try { fs.mkdirSync(d); fs.writeFileSync(`${d}/pid`, String(process.pid)); slot = d; break; } catch (e) { /* taken */ }
      let pid = 0;
      try { pid = +fs.readFileSync(`${d}/pid`, 'utf8'); } catch (e) { /* being written */ }
      let age = 0;
      try { age = Date.now() - fs.statSync(d).mtimeMs; } catch (e) { /* gone */ }
      if ((pid && !alive(pid)) || (!pid && age > 10000)) fs.rmSync(d, { recursive: true, force: true });
    }
    if (slot === null) {
      if (waited % 60 === 0) console.error(`shot.cjs: waiting for a render slot (${nSlots} busy, ${waited} s)`);
      await new Promise((r) => setTimeout(r, 2000)); waited += 2;
    }
  }
  const free = () => { try { fs.rmSync(slot, { recursive: true, force: true }); } catch (e) { /* gone */ } };
  process.on('exit', free);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { free(); process.exit(130); });
}
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(240000);
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e));
for (const j of jobs) {
  const url = `http://localhost:${port}/web/index.html?ui=0&${j.q}`;
  // the aspect of a photo camera is in the meta file: read it first
  let aspect = 16 / 9;
  const view = new URLSearchParams(j.q).get('view');
  const metaName = new URLSearchParams(j.q).get('meta') || 'house_meta.json';
  try {
    const meta = await (await fetch(`http://localhost:${port}/out/${metaName}`)).json();
    const c = (meta.cameras || {})[view];
    if (c) aspect = c.w / c.h;
  } catch (e) { logs.push('meta: ' + e); }
  // WIDTHxHEIGHT (e.g. 390x844, a phone held upright) sets both; ?phone=1 in the query gives the phone tier
  await page.setViewportSize({ width: j.w, height: j.h || Math.round(j.w / aspect) });
  await page.goto(url);
  const info = await page.evaluate(async () => {
    const t0 = performance.now();
    while (!window.viewer && performance.now() - t0 < 60000) await new Promise((r) => setTimeout(r, 50));
    const r = await window.viewer.ready;
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    window.viewer.renderNow();
    const passes = await window.viewer.settle();
    return Object.assign({ passes }, r);
  }).catch((e) => ({ error: String(e) }));
  await page.screenshot({ path: j.out });
  console.log(j.out, JSON.stringify(info));
}
for (const l of logs.slice(0, 12)) console.log(l);
await browser.close();
})();
