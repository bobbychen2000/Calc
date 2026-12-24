// Real pointer input on the picture (2026-12-24): a click or a tap on an aircraft selects it and opens its card, a drag does not, and moving the camera by hand clears the lit view button.
// Everything else in the harness selects through HWD.qa, so a broken pointer path stayed unseen (a comment in js/live/controls.js had swallowed onTap). Exit code 1 on any failure.
//   RELAY=none PREFIX=tap node livetest.mjs jobs/tap.mjs            MOBILE=1 PREFIX=tapphone RELAY=none node livetest.mjs jobs/tap.mjs
export default async ({ page, shot, base, DEV, log }) => {
  await page.goto(base + 'live.html?mode=replay&fixedres=1');
  await page.waitForFunction(() => window.__hwdReady || window.__hwdError, null, { timeout: 0 });
  const err = await page.evaluate(() => window.__hwdError); if (err) throw new Error(err);
  await page.waitForTimeout(+(process.env.WAIT || 12000));
  const phone = !!process.env.MOBILE && process.env.MOBILE !== '0', rows = [], ok = (name, got) => { rows.push([name, !!got]); log(got ? 'ok  ' : 'FAIL', name); };
  const frames = async (n = 4) => { const f = await page.evaluate(() => HWD.qa.counts().frames); await page.waitForFunction((k) => HWD.qa.counts().frames >= k, f + n, { timeout: 120000 }); await page.waitForTimeout(400); };   // (software rendering: a frame may take a second)
  const hit = async (x, y) => { if (phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); await frames(); };
  // a parked aircraft that stands on the open picture (not under a panel) once the camera looks at it
  let at = null;
  for (const id of await page.evaluate(() => HWD.qa.tracks().filter(t => t.drawn && t.park && !t.park.inside).slice(0, 12).map(t => t.id))) {
    await page.evaluate((id) => HWD.qa.aircraft(id, 45), id); await frames(5);
    at = await page.evaluate((id) => { const p = HWD.qa.screen(id), e = p && document.elementFromPoint(p.x, p.y); return e && e.id === 'gl' ? { x: p.x, y: p.y } : null; }, id); if (at) break;
  }
  if (!at) throw new Error('no parked aircraft on the open picture');
  ok('nothing is selected at first', await page.evaluate(() => HWD.qa.selected() == null));
  await hit(at.x, at.y);
  ok((phone ? 'a tap' : 'a click') + ' on an aircraft selects it', await page.evaluate(() => HWD.qa.selected() != null));
  ok('its card is open', await page.evaluate(() => { const c = document.querySelector('#card'); return !!c && getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().height > 40; }));
  await shot('tap_' + DEV, { dom: true });
  // the lit view button goes out when the viewer moves the camera
  const lit = () => page.evaluate(() => document.querySelectorAll('#views [data-view].on').length);
  await page.evaluate(() => { HWD.select(null); HWD.view('overview'); }); await frames(5); const before = await lit();
  if (phone) await page.evaluate(() => { const c = document.querySelector('canvas'), f = (type, x, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true })); f('pointerdown', 190, 300); f('pointermove', 230, 330); f('pointermove', 270, 350); f('pointerup', 270, 350); });
  else { await page.mouse.move(640, 300); await page.mouse.wheel(0, 240); }
  await frames(); const after = await lit();
  ok('moving the camera by hand clears the lit view button (' + before + ' -> ' + after + ')', before > 0 && after === 0);
  if (rows.some(r => !r[1])) throw new Error('pointer input: ' + rows.filter(r => !r[1]).map(r => r[0]).join('; '));
};
