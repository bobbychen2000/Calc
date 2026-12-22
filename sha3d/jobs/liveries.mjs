// SHA Live 3D Phase 4 (package LIV): one airline x type pair standing alone in daylight at the real renderer, from the left, the right and three-quarter front.
//   SOFTGL=1 PAIRS=CES:A321,CES:B738 OUT=out/phase4/LIV/CES node livetest.mjs jobs/liveries.mjs        pictures <OUT>/<airline>_<type>_<view>.png
//   SOFTGL=1 PAIRS=CES:* SHEET=1 ...                          every wanted type of the airline (tools/liveries/pairs.json), and <OUT>/sheet.jpg with all pictures
//   SOFTGL=1 PAIRS=CES:A321,CSH:B738 SHEET=docs/phase4/liveries_x VIEWS=left,front ...                 the sheet under a name of its own (from sha3d/; .jpg is added)
// VIEWS (default left,right,front): left | right (whole aircraft from the side) | front (three-quarter front, port) | fronts (starboard) | rear (three-quarter rear, port) |
//       nose, noses (forward fuselage close up, port / starboard: to read the titles) | tail, tails (fin close up) | above, aboves (wing roots from 42 deg up) | cockpit
// RES=lo|mid|hi forces a texture size (default: what the app takes); T=<ISO> the time (default 2026-11-14T03:00:00Z = 11:00 local); QUALITY (default high);
// AT=x,z where it stands (default: the middle of the first runway).
// The aircraft is turned, not the camera: every side is seen with the sun behind the camera. Prints for every pair which texture it wears and whether that was painted
// here ('sha'), inherited ('sfo') or missing; exit 1 when a texture does not load or a pair of the list has none (ALLOW_NONE=1: only a note).
// Pictures of the renderer only: a sheet with reference photographs is made by tools/liveries/sheet.py and stays in out/.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.resolve(HERE, '..');
const P = JSON.parse(fs.readFileSync(path.join(APP, 'tools/liveries/pairs.json'), 'utf8'));

function wanted(spec) {
  const out = [];
  for (const s of spec.split(',').map(s => s.trim()).filter(Boolean)) {
    const [al, ty] = s.split(':'); if (!ty) throw new Error('PAIRS: ' + s + ' is not <airline>:<type>');
    if (ty === '*') { const by = new Map(); for (const p of P.pairs) if (p.airline === al) by.set(p.bake, [...(by.get(p.bake) || []), p]); for (const q of by.values()) if (q.reduce((a, p) => a + p.n, 0) >= P.min) out.push([al, q[0].icao, q[0].as || q[0].icao]); }
    else { const p = P.pairs.find(p => p.icao === ty); out.push([al, ty, (p && p.as) || ty]); }
  }
  if (!out.length) throw new Error('no pairs: ' + spec); return out;
}
// view: [turn of the aircraft against the direction to the camera (deg, 90 = its left side faces the camera), camera pitch, frame width / L, centre along the body (0 nose .. 1 tail), centre height / overall height, picture height / width]
const VIEW = { left: [90, 3, 1.05, 0.5, 0.5, 0.38], right: [-90, 3, 1.05, 0.5, 0.5, 0.38], front: [42, 9, 0.98, 0.5, 0.42, 0.5], fronts: [-42, 9, 0.98, 0.5, 0.42, 0.5], rear: [140, 9, 0.98, 0.5, 0.42, 0.5],
  above: [55, 42, 0.62, 0.42, 0.5, 0.56], aboves: [-55, 42, 0.62, 0.42, 0.5, 0.56], cockpit: [12, 8, 0.16, 0.04, 0.32, 0.56],
  nose: [90, 2, 0.5, 0.24, 0.3, 0.3], noses: [-90, 2, 0.5, 0.24, 0.3, 0.3], tail: [90, 3, 0.44, 0.88, 0.68, 0.56], tails: [-90, 3, 0.44, 0.88, 0.68, 0.56] };

// Two of these jobs at a time in a checkout (a browser with software graphics takes a whole processor or more); a third waits. A place whose process is gone is free.
async function place(n = 2) {
  const d = path.join(APP, 'out/phase4/LIV/slots'); fs.mkdirSync(d, { recursive: true }); const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
  for (let told = false; ;) {
    for (let i = 0; i < n; i++) {
      const f = path.join(d, 'shot' + i); try { const pid = +fs.readFileSync(f, 'utf8'); if (pid && !alive(pid)) fs.unlinkSync(f); } catch (e) { }
      try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); process.on('exit', () => { try { fs.unlinkSync(f); } catch (e) { } }); return; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    if (!told) { console.log('waiting for one of the', n, 'places for this job'); told = true; } await new Promise(r => setTimeout(r, 2000));
  }
}

export default async ({ page, shot, base, W, OUT }) => {
  await place();
  const pairs = wanted(process.env.PAIRS || ''), views = (process.env.VIEWS || 'left,right,front').split(','); for (const v of views) if (!VIEW[v]) throw new Error('unknown view ' + v);
  const H = Math.ceil(W * Math.max(...views.map(v => VIEW[v][5]))); await page.setViewportSize({ width: W, height: H });          // (no higher than the pictures need: software graphics pay by the pixel)
  const t = process.env.T || '2026-11-14T03:00:00Z'; if (process.env.RES) await page.addInitScript((r) => { window.SHA_LIVERY_RES = r; }, process.env.RES);
  await page.goto(base + `live.html?fixedres=1&traffic=0&quality=${process.env.QUALITY || 'high'}&t=${encodeURIComponent(t)}${process.env.QUERY ? '&' + process.env.QUERY : ''}`);
  await page.waitForFunction(() => window.__shaReady || window.__shaError, null, { timeout: 0 }); const err = await page.evaluate(() => window.__shaError || null); if (err) throw new Error(err);
  await page.evaluate(() => SHA.qa.hideUI(true));
  const frames = (n) => page.evaluate((n) => new Promise(r => { let k = 0; const f = () => { if (++k >= n) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), n);
  const at = process.env.AT ? process.env.AT.split(',').map(Number) : null; const done = []; let bad = 0;
  for (const [al, icao, as] of pairs) {
    const info = await page.evaluate(async ([al, icao, as, at, app]) => {
      const m = (f) => import(app + f); const [{ LiveAircraft }, LOOK, { typeForIcao }, LIV] = [await m('js/live/aircraft.js'), await m('js/live/lookup.js'), await m('js/aircraft/fit.js'), await m('js/aircraft/liveries.js')];
      const S = SHA.scene; if (window.__liv) { const i = S.aircraft.indexOf(window.__liv); if (i >= 0) S.aircraft.splice(i, 1); }
      const M = typeForIcao(as); const L = LOOK.liveryForAirline(al, null, null, icao); const f = L.brand ? LIV.liveryTextureFor(L.brand, M.m, M.t) : null;
      const ac = window.__liv = new LiveAircraft(M.t, M.m, L, { id: 'liv', lod: 1, lodDist: 1e5, shadowDist: 1e5 });
      const R = SHA.geo.RUNWAYS[0], mid = [(R.a[0] + R.b[0]) / 2, (R.a[1] + R.b[1]) / 2]; const c = at || mid;
      ac.uNoReg = true; ac.gear = 1; ac.dirt = 0.2; ac.pos = [c[0], SHA.geo.GROUND_Y, c[1]]; ac.fwd = [0, 0, -1]; S.add(ac); await ac.ready;
      return { type: M.t, model: M.m, brand: L.brand, tex: f && f.key, home: f && f.home, L: ac.T.L, xMain: ac.T.xMain, H: ac.T.H || 0.3 * ac.T.L, sunAz: SHA.env().sun.az, sunEl: SHA.env().sun.el };
    }, [al, icao, as, at, base]);
    const ok = !!info.tex; if (!ok) { if (!process.env.ALLOW_NONE) bad++; } console.log(`${al} ${icao}: ${info.type} on ${info.model}, ${ok ? `wears ${info.tex} (${info.home === 'sha' ? 'painted here' : 'inherited'})` : 'NO LIVERY (brand ' + info.brand + ')'}`);
    const imgs = [];
    for (const v of views) {
      const [turn, pitch, wide, along, up, crop] = VIEW[v];
      await page.evaluate(([I, turn, pitch, wide, along, up, asp]) => {
        const D = Math.PI / 180, ac = window.__liv, cam = I.sunAz + 28, fov = 16;              // the camera stands 28 deg beside the sun's direction, with a long lens
        const hd = (cam + turn) * D; ac.fwd = [Math.sin(hd), 0, -Math.cos(hd)];                 // turn 90: the nose points to the left of the picture
        const w = wide * I.L, dist = w / 2 / (Math.tan(fov / 2 * D) * asp), k = I.xMain - I.L * along;
        SHA.qa.look([ac.pos[0] + ac.fwd[0] * k, ac.pos[1] + up * I.H, ac.pos[2] + ac.fwd[2] * k], cam % 360, pitch, dist, fov);
      }, [info, turn, pitch, wide, along, up, W / H]);
      await frames(3); await page.waitForFunction(() => { const a = window.__liv; return a.model && (!a._livTexKey || a.livTex || a._livFailed) && !a.liverySharpPending(); }, null, { timeout: 0 }); await frames(4);
      const st = await page.evaluate(() => { const a = window.__liv; return { draw: a.lodState(SHA.rig.camera().pos).draw, failed: !!a._livFailed, key: a._livTexKey }; }); if (st.failed) { console.log('  FAILED to load', st.key); bad++; }
      if (st.draw !== 'real') { console.log('  drawn as', st.draw); bad++; }
      const h = Math.min(H, Math.round(W * crop)); imgs.push([v, await shot(`${al}_${icao}_${v}`, { clip: { x: 0, y: Math.round((H - h) / 2), width: W, height: h } })]);
    }
    done.push({ al, icao, info, imgs });
  }
  if (process.env.SHEET) {   // all pictures in one, a row per pair, made in a page of its own
    const name = process.env.SHEET === '1' ? path.join(OUT, 'sheet.jpg') : path.resolve(APP, process.env.SHEET + '.jpg'); const cw = +(process.env.CELL || Math.min(620, Math.floor(1860 / views.length)));
    const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64'), al = (a) => (P.names[a] || a);
    const pg = await page.context().newPage(); await pg.setViewportSize({ width: cw * views.length + 8 * (views.length + 1), height: 600 });
    await pg.setContent(`<style>body{margin:0;padding:4px;background:#fff;font:14px/1.3 sans-serif;color:#111}.r{display:flex;gap:8px;padding:0 4px;align-items:center}h4{margin:8px 4px 3px;font-weight:600}img{width:${cw}px;display:block}</style>`
      + done.map(d => `<h4>${al(d.al)} ${d.icao}${d.info.tex ? '' : ' (no livery)'}</h4><div class=r>${d.imgs.map(i => `<img src="${uri(i[1])}">`).join('')}</div>`).join(''));
    await pg.waitForFunction(() => [...document.images].every(i => i.complete)); fs.mkdirSync(path.dirname(name), { recursive: true }); await pg.screenshot({ path: name, fullPage: true, type: 'jpeg', quality: 88 }); await pg.close(); console.log('sheet', name);
  }
  if (bad) { console.log(bad + ' problem(s)'); process.exitCode = 1; }
};
