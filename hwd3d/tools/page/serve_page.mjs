// A plain static server that behaves like the host of the published page (docs/phase6_page.md section 1): index.html wrapped in a document, a strict content policy, only
// web file types, no /api, no other server. Used by test_page.mjs; by hand:   node tools/page/serve_page.mjs [--dir=out/page] [--port=8790] [--connect=none] [--fail=<regexp>] [--lan]
//   --connect=none  fetch() refused altogether (the page must not need it)    --fail  files whose path matches are answered with 500 (one failed file must not stop the page)
//   --lan           listen on every interface, to open the page from a phone on the same network (only out/page is served)
//   /frame          the page inside a sandboxed frame, as a viewer app shows it
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
const HWD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', woff2: 'font/woff2' };
export const wrap = (body) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="light">
<style>:root{color-scheme:light;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style></head><body>${body}</body></html>`;
export const policy = (connect = "'self'") => `default-src 'none'; script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src ${connect}; worker-src 'self' blob:; base-uri 'none'; form-action 'none'`;
const packed = new Map();   // text files go out gzipped, as from any web host
export function serve({ dir = path.join(HWD, 'out/page'), port = 0, host = '127.0.0.1', connect = "'self'", fail = null } = {}) {
  const log = [], srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), rel = decodeURIComponent(u.pathname).replace(/^\/+/, '') || 'index.html';
    if (rel === 'frame') { r.writeHead(200, { 'Content-Type': TYPE.html }); return r.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;display:block}</style><iframe sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms" src="/"></iframe>'); }
    const f = path.resolve(dir, rel), ext = path.extname(f).slice(1); let code = 200, b = null;
    if (!f.startsWith(path.resolve(dir) + path.sep) || !TYPE[ext] || !fs.existsSync(f)) code = 404; else if (fail && fail.test(rel)) code = 500; else b = fs.readFileSync(f);
    const gz = b && rel !== 'index.html' && /^(js|css|json)$/.test(ext) && /gzip/.test(q.headers['accept-encoding'] || ''), raw = b ? b.length : 0; if (gz) { const k = f + fs.statSync(f).mtimeMs; if (!packed.has(k)) packed.set(k, zlib.gzipSync(b, { level: 6 })); b = packed.get(k); }
    log.push({ rel, code, bytes: raw, sent: b ? b.length : 0 });
    if (code !== 200) { r.writeHead(code); return r.end(); }
    r.writeHead(200, { 'Content-Type': TYPE[ext], 'Cache-Control': 'max-age=600', 'X-Content-Type-Options': 'nosniff', ...(gz ? { 'Content-Encoding': 'gzip' } : {}), ...(ext === 'html' ? { 'Content-Security-Policy': policy(connect) } : {}) }); r.end(rel === 'index.html' ? wrap(b.toString('utf8')) : b);
  });
  return new Promise((ok) => srv.listen(port, host, () => ok({ url: `http://127.0.0.1:${srv.address().port}/`, log, close: () => srv.close() })));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const o = (k, d) => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
  const s = await serve({ dir: path.resolve(HWD, o('dir', 'out/page')), port: +o('port', 8790), host: process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1', connect: o('connect') === 'none' ? "'none'" : "'self'", fail: o('fail') ? new RegExp(o('fail')) : null });
  console.log('page at', s.url, process.argv.includes('--lan') ? '(all interfaces)' : '');
}
