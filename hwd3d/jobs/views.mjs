// Named views + UI panels of the Hayward Live 3D app, through P1's in-page replay pack (?mode=replay: the shim starts
// 60 s into the window so aircraft are drawn within a few seconds, as on the phone artifact). Desktop (1280x720) or
// phone (MOBILE=1 -> 390x844 @ DPR 1 for the checks). Prints the D1-safe counts, the status / phase / runway lines, scans all
// the page can say for identities (exit code 1 if one is there), prints a sample card, then shoots every view plus the card, About, ATC and statistics sheets. LOOK at every image.
//   node livetest.mjs jobs/views.mjs                 (desktop)
//   MOBILE=1 PREFIX=phone node livetest.mjs jobs/views.mjs
import { spawnSync } from 'node:child_process';
import { isClass } from '../js/live/replay_classes.js';
// the registrations, callsigns and addresses of the pack's window, read from the recording into memory (never printed, never written)
function identities(meta) {
  const py = `import sys, json; sys.path[:0] = ['tools/live', '.']\nimport build_replay as R, hwd_live_server as S\na, f = R.originals(S.REC_PACK, ${+meta.window.from}, ${+meta.window.until}, 60.0, 60000.0, None)\nprint(json.dumps(sorted(${meta.d1.ident === 'full' ? 'f' : 'a'})))`;
  const r = spawnSync('python3', ['-B', '-c', py], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) return [];
  return JSON.parse(r.stdout).filter(i => i.length >= 4 && /[0-9]/.test(i));
}
export default async ({ page, shot, base, DEV, MOBILE, errors, log }) => {
  const t0 = Date.now();
  await page.goto(base + 'live.html?mode=replay&fixedres=1');
  await page.waitForFunction(() => window.__hwdReady || window.__hwdError, null, { timeout: 0 });
  const err = await page.evaluate(() => window.__hwdError); if (err) throw new Error(err);
  log('ready in', Date.now() - t0, 'ms');
  await page.waitForTimeout(+(process.env.WAIT || 12000));   // let the replay run and NAIP load
  const S = (f, a) => page.evaluate(f, a);
  log('counts', JSON.stringify(await S(() => HWD.qa.counts())));
  log('status', await S(() => [document.querySelector('#status .txt').textContent, document.querySelector('#phaseline').textContent, document.querySelector('#rwystats').textContent]));
  // D1: everything the page can say is read - top bar, list under every tab, labels, the card of every aircraft in both sizes, the four sheets, with their titles and
  // attributes (the HTML, not only the text) - and compared with the identities the recording holds (all of them for a type-only pack, those of flagged aircraft for a full
  // one). Only counts are printed. A track key anywhere, or a masked aircraft named by anything but its type or class, is a failure too.
  await S(() => HWD.qa.pause(true));
  const seen = await S(() => {
    const out = {}, put = (k) => { out[k] = (out[k] || '') + '\n' + document.querySelector('#app').outerHTML.replace(/<svg[\s\S]*?<\/svg>/g, ''); };
    for (const t of ['air', 'ground', 'heli', 'over', 'all']) { document.querySelector(`#panel [data-tab="${t}"]`).click(); put('list'); } HWD.frameNow(); put('labels');
    const T = HWD.qa.tracks(); for (const t of T) { if (!HWD.qa.select(t.id, false)) continue; put('cards'); document.querySelector('#card [data-act="more"]').click(); put('cards'); } HWD.select(null);
    for (const b of ['#btn-about', '#btn-atc', '#statsbtn', '#btn-settings']) { document.querySelector(b).click(); HWD.frameNow(); put('sheets'); document.querySelector(b).click(); }
    out.title = document.title + ' ' + location.href; const keys = [...HWD.traffic.tracks.keys()];
    return { out, cards: T.length, masked: T.filter(t => t.masked).length, names: T.filter(t => t.masked).map(t => t.label), keysFound: keys.filter(k => Object.values(out).some(h => h.includes(k))).length };
  });
  const meta = await S(async () => { const r = await fetch('out/replay/pack_meta.json'); return r.ok ? r.json() : null; }), ids = meta ? identities(meta) : [], bad = [];
  for (const [where, html] of Object.entries(seen.out)) { const words = new Set(html.toLowerCase().match(/[a-z0-9~-]{4,}/g) || []), n = ids.filter(i => words.has(i)).length, key = (html.match(/\bx[0-9a-f]{8}\b/g) || []).length; if (n) bad.push(`${where}: ${n} identities of the recording`); if (key) bad.push(`${where}: ${key} track keys`); }
  if (seen.keysFound) bad.push(`${seen.keysFound} track keys on the page`); const odd = seen.names.filter(n => !/^[A-Z0-9]{2,4}$/.test(n) && n !== 'Aircraft' && !isClass(n)).length; if (odd) bad.push(`${odd} masked aircraft named by something else than type or class`);
  if (ids.length < 50) bad.push('the identities of the recording were not read: nothing was compared'); if (!seen.cards) bad.push('no aircraft, so no card was read');
  log('D1', JSON.stringify({ cards: seen.cards, masked: seen.masked, against: ids.length, read: Object.fromEntries(Object.entries(seen.out).map(([k, v]) => [k, v.length])) }), bad.length ? 'FAILED: ' + bad.join('; ') : 'nothing found');
  if (bad.length) process.exitCode = 1;
  // card for one drawn aircraft
  const pick = await S(() => { const t = HWD.qa.tracks().filter(x => x.drawn); return (t.find(x => x.park) || t[0] || {}).id ?? null; });
  if (pick != null) { await S((id) => HWD.qa.select(id, false), pick); await page.waitForTimeout(600);
    log('card:', (await S(() => document.querySelector('#card') && document.querySelector('#card').innerText.replace(/\n+/g, ' | '))));
    await shot('card_' + DEV, { dom: true }); await S(() => HWD.select(null)); }
  // every view
  for (const v of await S(() => HWD.qa.views())) {
    const ok = await S((v) => { const r = HWD.qa.view(v); HWD.frameNow(); return r; }, v);
    if (!ok) { log('view failed', v); continue; }
    await page.waitForTimeout(+(process.env.SETTLE || 700));
    await shot(v + '_' + DEV);
  }
  // follow an airborne aircraft (card + follow camera)
  const air = await S(() => { const t = HWD.qa.tracks().filter(x => x.drawn && !x.ground); return (t[0] || {}).id ?? null; });
  if (air != null) { await S(() => HWD.qa.pause(false)); await S((id) => HWD.qa.select(id, true), air); await page.waitForTimeout(2000); await shot('follow_' + DEV, { dom: true }); await S(() => HWD.qa.pause(true)); }
  // sheets: About, ATC, statistics
  await S(() => document.querySelector('#btn-about').click()); await page.waitForTimeout(400); await shot('about_' + DEV, { dom: true }); await S(() => document.querySelector('#btn-about').click());
  await S(() => document.querySelector('#btn-atc').click()); await page.waitForTimeout(400); log('atc:', await S(() => document.querySelector('#atc').innerText.replace(/\n+/g, ' | ').slice(0, 240))); await shot('atc_' + DEV, { dom: true }); await S(() => document.querySelector('#btn-atc').click());
  await S(() => document.querySelector('#phaseline').click()); await page.waitForTimeout(500); log('stats:', await S(() => document.querySelector('#rstats').innerText.replace(/\n+/g, ' | ').slice(0, 300))); await shot('stats_' + DEV, { dom: true });
  log('errors', errors.length);
};
