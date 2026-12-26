// The words of the published page (tools/page/build_page.mjs): index.html and the page's own section of the About sheet.
// Only [obs] facts of the build and the project's documented rules; no registration, callsign, operator, address, no time of one aircraft's event (D1).
const list = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
export const TITLE = 'Hayward Live 3D';   // two to four words
export const HOST_TAG = 'claude:search';   // the host's name for its search text; the only tag for the host
/** The host's search text: two to four plain sentences, under 600 characters, nothing the page itself does not show. build_page.mjs checks the form. */
export const SEARCH = 'A 3-D view of Hayward Executive Airport (KHWD), California, that replays one recorded hour of real air traffic: small aircraft, jets and helicopters land, take off, taxi and fly the pattern. Turn, move and zoom the view with fingers or mouse, tap an aircraft for its card, follow or chase it. Aircraft are shown by type or class only. A flight tracker and airport simulator in one.';
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** One complete document (docs/phase6_page.md section 1). The viewport may cover the notch because live.css keeps every bar inside env(safe-area-inset-*); 16-px fields and
 *  maximum-scale keep Safari from zooming into them. */
export function indexHtml({ preload, css }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${TITLE}</title>
<meta name="${HOST_TAG}" content="${attr(SEARCH)}">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0a0e13">
<meta name="description" content="Hayward Executive Airport (KHWD) in 3-D: a recorded hour of real traffic, every aircraft by type or class only.">
<link rel="stylesheet" href="${css}">
${preload.map(f => `<link rel="modulepreload" href="${f}">`).join('\n')}
<style>html,body{margin:0;height:100%;background:#0a0e13;color:#e9eef4;overflow:hidden}#boot{position:fixed;inset:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);display:grid;place-items:center;background:radial-gradient(ellipse at 50% 40%,#16202c,#07090c 70%);font:14px system-ui,-apple-system,sans-serif;text-align:center}#boot b{display:block;font-size:30px;margin-bottom:14px}#boot .msg{color:#a9b4c2;line-height:1.5}</style>
</head>
<body>
<div id="app"></div>
<div id="boot"><div><b>Hayward Live 3D</b><div class="msg">Loading the airport…</div><noscript>This page needs JavaScript and WebGL 2.</noscript></div></div>
<script type="module" src="boot.js"></script>
</body>
</html>
`;
}
/** when: the hour in words; names: the detailed models; files: { pack, airport, graph, grey, gaps } published paths of the ODbL data; byClass: some aircraft are shown by class */
export function aboutTop({ when, names, files, lookaheadS, byClass }) {
  // the two types whose paint is not chosen at random, when the page holds their models
  const fixed = [[/PC-12/, 'Every PC-12 wears the blue paint of one real PC-12 PRO, after photographs of it.'], [/SF50/, 'Every SF50 wears one design of our own.']].filter(([re]) => names.some(n => re.test(n))).map(q => q[1]);
  const link = (f) => `<a href="${f}" target="_blank" rel="noopener">${f}</a>`;
  return `
<p data-mode="replay">Hayward Executive Airport (KHWD), Hayward, California. <b>This page shows a recorded hour, not live traffic</b>: ${when}, local time, at real speed and in a loop. The clock at the top is the recording's.</p>
<p data-mode="snapshot">Hayward Executive Airport (KHWD), Hayward, California. <b>This page shows one recorded instant, not live traffic</b>: ${when}, local time. The clock at the top is the recording's; "The recorded hour" in the settings lets it run.</p>
<ul>
<li><b>Every aircraft is shown by type only.</b> This page and its files hold no registration, callsign, operator or address of any aircraft. An aircraft whose type is not known reads "Aircraft".</li>
${byClass ? `<li><b>Some aircraft are shown by class only</b>, for example "Business jet": where only aircraft whose owners asked the FAA for privacy (LADD, PIA) flew a type in this hour, or in the part of the sky drawn here, the type would point to them. The page and its data then hold the class, and a stand-in of that class is drawn.</li>
` : ''}<li><b>The reported positions and the times are real</b>, so somebody with a record of their own of that hour could match an aircraft shown here.</li>
<li><b>Observed:</b> the reported positions, heights and speeds, the types, the weather reports, the runways, the ground photograph. <b>Inferred</b> <span class="inf">inf</span>: everything between two reports (the recorder heard about 14 s of every minute; the picture runs ${lookaheadS} s behind it, so a gap lies between two real reports), take-offs and landings that fell into a gap, the phase of flight, most parking spots, and how gear, flaps, propellers and lights are set.</li>
<li><b>${fixed.length ? 'Nearly all' : 'All'} paint is generic</b> <span class="inf">inf</span>, made for this project: the detailed models wear a design chosen at random, the plain stand-ins are white. ${fixed.join(' ')}${fixed.length ? ' ' : ''}No aircraft here wears its own paint, and none carries a name, logo or registration: the paint says nothing about the aircraft it is drawn on.</li>
<li><b>Most of the parked aircraft are not part of the recording</b> <span class="inf">inf</span>: they stand where the aerial photograph of 2024 shows one. That one stands there now, and its type, are assumed. A tap on one says so.</li>
<li><b>Shapes:</b> ${names.length ? `detailed models for the ${list(names)}; every other type is a plain stand-in` : 'plain stand-ins'}, with the size of its type where the FAA's table or a printed figure gives it, else an assumed one.</li>
<li><b>No live mode and no sound here.</b> The page asks no other server for anything; the ATC button is a link to LiveATC.net, which opens in a new tab and plays live radio, not the radio of the recording.</li>
<li><b>Data of this page, free to take under the Open Database License (ODbL 1.0)</b>; each is a file beside the page:
<ul><li>${link(files.pack)}: the recorded hour (adsb.lol data, made type-only and cut to 8 NM around the airport)</li>
<li>${link(files.airport)}: the airport data set (from OpenStreetMap and adsb.lol, with FAA and USDA sources; without the aircraft types seen at its parking spots)</li>
<li>${link(files.graph)}: the taxiway graph made from it</li>
<li>${link(files.grey)} and ${link(files.gaps)}: the asphalt that OpenStreetMap does not map, read from USDA NAIP 2024 next to it</li></ul>
If you publish something made from them, keep the notices below and the same licence.</li>
</ul>`;
}
