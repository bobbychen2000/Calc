// The words of the published page (tools/page/build_page.mjs): index.html and the page's own section of the About sheet.
// Only [obs] facts of the build and the project's documented rules; no registration, callsign, operator, address, no time of one aircraft's event (D1).
const list = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
export const TITLE = 'Hayward Live 3D';

/** head: lines the host wants after the title (build_page.mjs --head) */
export function indexHtml({ preload, css, head = '' }) {
  return `<title>${TITLE}</title>
${head}<meta name="description" content="Hayward Executive Airport (KHWD) in 3-D: a recorded hour of real traffic, every aircraft by type only.">
<link rel="stylesheet" href="${css}">
${preload.map(f => `<link rel="modulepreload" href="${f}">`).join('\n')}
<style>html,body{margin:0;height:100%;background:#0a0e13;color:#e9eef4;overflow:hidden}#boot{position:fixed;inset:0;display:grid;place-items:center;background:radial-gradient(ellipse at 50% 40%,#16202c,#07090c 70%);font:14px system-ui,-apple-system,sans-serif;text-align:center}#boot b{display:block;font-size:30px;margin-bottom:14px}#boot .msg{color:#a9b4c2;line-height:1.5}</style>
<div id="app"></div>
<div id="boot"><div><b>Hayward Live 3D</b><div class="msg">Loading the airport…</div><noscript>This page needs JavaScript and WebGL 2.</noscript></div></div>
<script type="module" src="boot.js"></script>
`;
}
export function aboutTop({ when, names, files, lookaheadS }) {
  const link = (f, t) => `<a href="${f}" target="_blank" rel="noopener">${t}</a>`;
  return `
<p data-mode="replay">Hayward Executive Airport (KHWD), Hayward, California. <b>This page shows a recorded hour, not live traffic</b>: ${when}, local time, at real speed and in a loop. The clock at the top is the recording's.</p>
<p data-mode="snapshot">Hayward Executive Airport (KHWD), Hayward, California. <b>This page shows one recorded instant, not live traffic</b>: ${when}, local time. The clock at the top is the recording's; "The recorded hour" in the settings lets it run.</p>
<ul>
<li><b>Every aircraft is shown by type only.</b> This page and its files hold no registration, callsign, operator or address of any aircraft. A few aircraft sent no type and read "Aircraft".</li>
<li><b>Observed:</b> the reported positions, heights and speeds, the types, the weather reports, the runways, the ground photograph. <b>Inferred</b> <span class="inf">inf</span>: everything between two reports (the recorder heard about 14 s of every minute; the picture runs ${lookaheadS} s behind it, so a gap lies between two real reports), take-offs and landings that fell into a gap, the phase of flight, most parking spots, and how gear, flaps, propellers and lights are set.</li>
<li><b>All paint is generic</b> <span class="inf">inf</span>. No aircraft here wears the paint of the real one: the schemes and colours are made for this project, without any real operator's name, logo or registration, and say nothing about the aircraft they are drawn on.</li>
<li><b>Shapes:</b> ${names.length ? `detailed models for the ${list(names)}; every other type is a plain stand-in of the right size` : 'plain stand-ins of the right size'}.</li>
<li><b>No live mode and no sound here.</b> The page asks no other server for anything; the ATC button is a link to LiveATC.net, which opens in a new tab and plays live radio, not the radio of the recording.</li>
<li><b>Data of this page, free to take under the Open Database License (ODbL 1.0):</b> ${link(files.pack, 'the recorded hour')} (adsb.lol data, made type-only and cut to 8 NM around the airport), ${link(files.airport, 'the airport data set')} and ${link(files.graph, 'the taxiway graph')} (from OpenStreetMap, with FAA and USDA sources). If you publish something made from them, keep the notices below and the same licence.</li>
</ul>`;
}
