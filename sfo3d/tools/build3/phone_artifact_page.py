"""Assemble the phone-test artifact page (see phone_artifact.sh): inline live.css and the app bundle, add a test card
that reports backend (WebGPU / WebGL 2), tier, fps, frame-time p50/p95, load time, canvas and GPU; copy the supporting
files. Snapshot mode (artifacts cannot fetch live data), low-resolution liveries."""
import glob, gzip, json, os, shutil, sys
S, O = sys.argv[1], sys.argv[2]
os.makedirs(O, exist_ok=True)
tmpl = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'phone_artifact_template.html')).read()
bundle = open(f'{S}/out/build3/live3.bundle.js').read()
assert '</script' not in bundle
# close-out round 3 (integration-4): more rows on the test card, so the owner's next phone test answers what the
# headless runs cannot: (1) whether the artifact page may compile WebAssembly (the meshopt / KTX2 decoders need it; the
# artifact CSP is unverified - a CSP without 'wasm-unsafe-eval' / 'unsafe-eval' makes WebAssembly.compile throw), probed
# with the 8-byte empty module; (2) memory. Nothing is sent anywhere.
# Fix round 2 (verifier v5): performance.memory is the V8 heap only (Chromium only, bucketed; n/a on iOS Safari) and leaves
# out the ArrayBuffer backing stores where the geometry lives, so the memory row adds what the page can count itself on
# every browser - the bytes of the scene's geometry buffers (unique BufferAttribute arrays + indices under SFO.R.engine.scene)
# and three.js' texture estimate (SFO.R.debugInfo().texMB) - plus performance.measureUserAgentSpecificMemory() where the
# page is cross-origin isolated (its total includes ArrayBuffers). "Copy results" is built by this probe alone: one
# capture-phase handler composes the whole text from the card's rows (the template's included), writes the clipboard once
# and stops the template's own handler (round 3 had two writeText calls in one gesture, the second appending these rows).
PROBE_ROWS = ('<div class="row"><span class="k">WebAssembly</span><span id="pt-wasm">–</span></div>'
              '<div class="row"><span class="k">JS heap (V8 only)</span><span id="pt-heap">–</span></div>'
              '<div class="row"><span class="k">Geometry / textures</span><span id="pt-mem">–</span></div>')
PROBE_JS = r"""<script>
(function () {
  var $ = function (id) { return document.getElementById(id); }, r = { wasm: 'probing', heap: null, mem: null, ua: null };
  function show() { if ($('pt-wasm')) $('pt-wasm').textContent = r.wasm; if ($('pt-heap')) $('pt-heap').textContent = r.heap || 'n/a (no performance.memory)';
    if ($('pt-mem')) $('pt-mem').textContent = (r.mem || '–') + (r.ua ? ' · UA total ' + r.ua : ''); }
  try {
    if (typeof WebAssembly !== 'object') r.wasm = 'no WebAssembly object';
    else WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).then(function () { r.wasm = 'compiles (meshopt / KTX2 decoders possible)'; show(); },
      function (e) { r.wasm = 'blocked: ' + String(e && e.message || e).slice(0, 160); show(); });
  } catch (e) { r.wasm = 'blocked: ' + String(e && e.message || e).slice(0, 160); }
  function geoMB() {   // unique geometry ArrayBuffer bytes in the three.js scene (attributes + indices; shared arrays once)
    var S = window.SFO && SFO.R && SFO.R.engine && SFO.R.engine.scene; if (!S || !S.traverse) return null;
    var seen = new Set(), b = 0;
    S.traverse(function (o) { var g = o.geometry; if (!g || !g.attributes) return; var A = [];
      for (var k in g.attributes) A.push(g.attributes[k]); if (g.index) A.push(g.index);
      for (var i = 0; i < A.length; i++) { var a = A[i] && (A[i].array || (A[i].data && A[i].data.array)); if (a && a.buffer && !seen.has(a.buffer)) { seen.add(a.buffer); b += a.buffer.byteLength; } } });
    return b / 1048576;
  }
  function poll() {
    var m = performance.memory; if (m) r.heap = (m.usedJSHeapSize / 1048576).toFixed(0) + ' / ' + (m.totalJSHeapSize / 1048576).toFixed(0) + ' MB';
    try { var g = geoMB(), t = window.SFO && SFO.R && SFO.R.debugInfo ? SFO.R.debugInfo().texMB : null;
      if (g != null) r.mem = 'geometry ' + g.toFixed(0) + ' MB' + (t != null ? ' · textures ~' + Number(t).toFixed(0) + ' MB' : ''); } catch (e) { r.mem = 'n/a (' + String(e.message || e).slice(0, 60) + ')'; }
    show();
  }
  setInterval(poll, 3000);
  if (window.crossOriginIsolated && performance.measureUserAgentSpecificMemory) {
    var ua = function () { performance.measureUserAgentSpecificMemory().then(function (x) { r.ua = (x.bytes / 1048576).toFixed(0) + ' MB'; show(); }, function () {}); };
    setTimeout(ua, 20000); setInterval(ua, 60000);
  }
  function text() {
    var L = ['SFO Live 3D phone test'], rows = document.querySelectorAll('#ptest .body .row');
    for (var i = 0; i < rows.length; i++) { var s = rows[i].querySelectorAll('span'); if (s.length >= 2) L.push(s[0].textContent + ': ' + s[1].textContent); }
    L.push('state: ' + ($('pt-state') ? $('pt-state').textContent : '?'), 'navigator.gpu: ' + (navigator.gpu ? 'yes' : 'no'), 'dpr: ' + (window.devicePixelRatio || 1), 'ua: ' + navigator.userAgent);
    if (window.__sfoError) L.push('error: ' + String(window.__sfoError).slice(0, 300));
    return L.join('\n');
  }
  document.addEventListener('click', function (e) {
    if (!e.target || e.target.id !== 'pt-copy') return;
    e.stopImmediatePropagation(); poll();
    var t = text(), out = $('pt-out'), btn = e.target; if (out) { out.textContent = t; out.hidden = false; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { btn.textContent = 'Copied'; }, function () { btn.textContent = 'Select text below'; });
    else btn.textContent = 'Select text below';
  }, true);
  show();
})();
</script>
"""
page = tmpl.replace('/*LIVE_CSS*/', open(f'{S}/live.css').read()).replace('/*APP_BUNDLE*/', bundle)
k_row = '<div class="row"><span class="k">GPU</span><span id="pt-gpu">–</span></div>'; k_js = '<script type="module">'
assert page.count(k_row) == 1 and page.count(k_js) >= 1
page = page.replace(k_row, k_row + PROBE_ROWS, 1).replace(k_js, PROBE_JS + k_js, 1)
# Owner request 8 Nov 2026 ("an artifact with the backend being your host's running server"): REPLAY=<replay.json.gz from
# tools/build3/replay_pack.py> ships a recent window of the cloud relay's own merged stream as data/replay.wasm (renamed
# like the models: artifacts serve standard web types only) and inlines tools/build3/replay_shim.js, which answers the
# relay endpoints in the page, so the app runs its live code path on that real traffic (the artifact CSP blocks any
# fetch to the relay itself). Without REPLAY the page stays in snapshot mode.
REPLAY = os.environ.get('REPLAY')
if REPLAY:
    os.makedirs(f'{O}/data', exist_ok=True); shutil.copy(REPLAY, f'{O}/data/replay.wasm')
    shim = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'replay_shim.js')).read()
    assert '</script' not in shim
    # PARKED=<parked list of the pack>: the airplanes at the gates when the window begins (js/live/traffic.js loadParked's own records)
    parked = json.dumps(json.load(open(os.environ['PARKED']))['parked'], separators=(',', ':')).replace('</', '<\\/') if os.environ.get('PARKED') else 'null'
    page = page.replace(k_js, "<script>window.SFO_REPLAY = {url: 'data/replay.wasm', from: " + repr(json.load(gzip.open(REPLAY))['from']) + ', parked: ' + parked + '};\n' + shim + '</script>\n' + k_js, 1)
# Owner request 8 Nov 2026 ("a lite version I can use on my iPhone"; published as its own artifact, the full one stays):
# LITE=1 sets window.SFO_LITE before the app runs (js/live/app.js pickQuality, js/three/engine.js LITE3 via renderer3.js,
# js/three/buildings3d.js lod2 mode) and makes the building default B3D=lod2 (the far-LOD files only, ~7 MB instead of ~56 MB).
LITE = os.environ.get('LITE') == '1'
if LITE:
    assert page.count('<title>SFO Live 3D</title>') == 1
    page = page.replace('<title>SFO Live 3D</title>', '<title>SFO Live 3D Lite</title>', 1)
    page = page.replace(k_js, '<script>window.SFO_LITE = true;</script>\n' + k_js, 1)
# a complete document (the publishing service takes the file as it is): the head that the earlier publishing tool put around it, and the line for its search
page = page.replace('</title>', '</title>\n<meta name="claude:search" content="Three-dimensional San Francisco International Airport with real recorded air traffic: airplanes taxi, take off, land and park at the gates on a map of the airport, the bay and the hills. Tap an airplane to follow it, choose a camera, search a flight. Flight tracker, airport viewer, plane spotting.">', 1)
page = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}html{scroll-padding-top:env(safe-area-inset-top,0px)}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>\n' + page + '\n</body></html>\n'
open(f'{O}/sfo_phone_test.html', 'w').write(page)
for f in glob.glob(f'{S}/out/build3/assets/*'):
    os.makedirs(f'{O}/assets', exist_ok=True); shutil.copy(f, f'{O}/assets/')
for f in glob.glob(f'{S}/data/models/*.sfom'):
    os.makedirs(f'{O}/data/models', exist_ok=True); shutil.copy(f, f'{O}/data/models/' + os.path.basename(f)[:-5] + '.wasm')
for f in glob.glob(f'{S}/data/liveries/*/*-lo.webp'):
    d = os.path.join(O, os.path.relpath(os.path.dirname(f), S)); os.makedirs(d, exist_ok=True); shutil.copy(f, d)
# Blender building assets (js/three/buildings3d.js): renamed .glb -> .wasm like the models (artifacts serve standard web
# types only; the loader fetches the bytes, window.SFO_B3D_EXT = '.wasm' in the template). B3D=all (default since the
# integration review round 1: the phone's low tier shows the *_lod2 files first and loads a group's full file when the
# camera comes near it, ?b3d=near; a desktop browser loads the full ones) | lod2 | none. Artifact limits: 15 MB per binary
# file - a larger file is split into PART_MB pieces <name>.part<i>.wasm (window.SFO_B3D_PARTS = {name: n}, joined by the
# loader) -, 64 MB per publish (publish in two calls if the total says so).
PART_MB = 12
# Terrain, ground images and the city around the airport (js/world/terrain_data.js): .bin -> .wasm like the models; the lite page reads only the *_lo files
for f in sorted(glob.glob(f'{S}/data/terrain/*')):
    n = os.path.basename(f); os.makedirs(f'{O}/data/terrain', exist_ok=True)
    if LITE and n in ('height_hi.bin', 'cover_hi.bin', 'city.bin', 'traffic.bin', 'surface.webp'): continue
    shutil.copy(f, f'{O}/data/terrain/' + (n[:-4] + '.wasm' if n.endswith('.bin') else n))
b3d = os.environ.get('B3D', 'lod2' if LITE else 'all'); nb = 0; parts = {}
# integration review round 2 (finding 4): the landside asset ships per building (lsu_<unit>.glb, tools/blender/b3d_split.py,
# loaded per unit by buildings3d.js in every mode) with its shared images as plain files (lsu_img_*.png / .jpg, referenced
# by URI): landside.glb itself is then not shipped
units = glob.glob(f'{S}/data/buildings3d/lsu_*.glb')
for f in sorted(glob.glob(f'{S}/data/buildings3d/*.glb')):
    if b3d == 'none' or (b3d == 'lod2' and not f.endswith('_lod2.glb')): continue
    if f.endswith(('_f1.glb', '_f2.glb')) and 'alt' not in b3d: continue  # the tower's alternative height family (tower_f1.glb, ?b3dtower=f1): B3D=all+alt
    if units and os.path.basename(f) == 'landside.glb': continue
    sz = os.path.getsize(f); name = os.path.basename(f)[:-4]
    os.makedirs(f'{O}/data/buildings3d', exist_ok=True)
    if sz >= 14 * 1024 * 1024:
        data = open(f, 'rb').read(); step = PART_MB * 1024 * 1024; n = (len(data) + step - 1) // step
        for i in range(n): open(f'{O}/data/buildings3d/{name}.part{i}.wasm', 'wb').write(data[i * step:(i + 1) * step])
        parts[name] = n
    else: shutil.copy(f, f'{O}/data/buildings3d/' + name + '.wasm')
    nb += sz
if units and b3d != 'none' and b3d != 'lod2':
    for f in glob.glob(f'{S}/data/buildings3d/lsu_img_*'): shutil.copy(f, f'{O}/data/buildings3d/'); nb += os.path.getsize(f)
if parts:
    h = f'{O}/sfo_phone_test.html'; t = open(h).read(); k = "window.SFO_B3D_EXT = '.wasm';"; assert k in t
    open(h, 'w').write(t.replace(k, k + ' window.SFO_B3D_PARTS = ' + json.dumps(parts) + ';', 1))
print('buildings3d:', b3d, '%.1f MB' % (nb / 1e6), 'split:', parts or 'none')
print('files:', sum(len(fs) for _, _, fs in os.walk(O)), '%.1f MB' % (sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(O) for f in fs) / 1e6))
