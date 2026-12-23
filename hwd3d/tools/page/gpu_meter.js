// Counts the graphics memory a page asks for (tools/page/test_page.mjs adds it before the page's own scripts): textures with their mip levels, renderbuffers with
// their samples, vertex and index buffers, by WebGL2 call. window.__gpu() -> { total, peak, textures, renderbuffers, buffers, list: [largest] } in bytes. The driver's
// own overhead, the canvas buffers and compiled programs are not in it.
(() => {
  const P = WebGL2RenderingContext.prototype, live = new Map(), bound = { tex: new Map(), rb: null, buf: new Map() }; let unit = 0, vao = null, total = 0, peak = 0; const vaoIdx = new WeakMap();
  const BPP = { 0x8058: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x8CAC: 4, 0x81A6: 4, 0x81A5: 2, 0x822B: 2, 0x8229: 1, 0x8C41: 3, 0x822F: 4, 0x822D: 2, 0x8C3A: 4, 0x88F0: 4 };   // RGBA8 SRGB8A8 RGBA16F RGBA32F D32F D24 D16 RG8 R8 SRGB8 RG16F R16F R11G11B10F D24S8
  const set = (o, kind, bytes, what) => { if (!o) return; const p = live.get(o); if (p) total -= p.bytes; live.set(o, { kind, bytes, what }); total += bytes; peak = Math.max(peak, total); };
  const drop = (o) => { const p = o && live.get(o); if (p) { total -= p.bytes; live.delete(o); } };
  const wrap = (n, f) => { const real = P[n]; P[n] = function (...a) { const r = real.apply(this, a); try { f.call(this, a, r); } catch (e) { } return r; }; };
  wrap('activeTexture', ([u]) => { unit = u; }); wrap('bindTexture', ([t, o]) => bound.tex.set(unit + ':' + t, o)); wrap('bindRenderbuffer', ([, o]) => { bound.rb = o; });
  wrap('bindVertexArray', ([o]) => { vao = o; }); wrap('bindBuffer', ([t, o]) => { if (t === 0x8893 && vao) vaoIdx.set(vao, o); else bound.buf.set(t, o); });
  wrap('texStorage2D', ([t, lv, f, w, h]) => { let b = 0; for (let i = 0; i < lv; i++) b += Math.max(1, w >> i) * Math.max(1, h >> i) * (BPP[f] || 4); set(bound.tex.get(unit + ':' + t), 'textures', b, `${w}x${h} 0x${f.toString(16)} ${lv} lv`); });
  wrap('texStorage3D', ([t, lv, f, w, h, d]) => { let b = 0; for (let i = 0; i < lv; i++) b += Math.max(1, w >> i) * Math.max(1, h >> i) * d * (BPP[f] || 4); set(bound.tex.get(unit + ':' + t), 'textures', b, `${w}x${h}x${d}`); });
  wrap('texImage2D', (a) => { if (a[1] === 0 && typeof a[3] === 'number') set(bound.tex.get(unit + ':' + a[0]), 'textures', a[3] * a[4] * (BPP[a[2]] || 4), `${a[3]}x${a[4]}`); });
  wrap('renderbufferStorageMultisample', ([, s, f, w, h]) => set(bound.rb, 'renderbuffers', w * h * (BPP[f] || 4) * Math.max(1, s), `${w}x${h} 0x${f.toString(16)} x${s}`));
  wrap('renderbufferStorage', ([, f, w, h]) => set(bound.rb, 'renderbuffers', w * h * (BPP[f] || 4), `${w}x${h} 0x${f.toString(16)}`));
  wrap('bufferData', ([t, d]) => set(t === 0x8893 && vao ? vaoIdx.get(vao) : bound.buf.get(t), 'buffers', typeof d === 'number' ? d : d.byteLength, 'buffer'));
  wrap('deleteTexture', ([o]) => drop(o)); wrap('deleteRenderbuffer', ([o]) => drop(o)); wrap('deleteBuffer', ([o]) => drop(o));
  window.__gpu = () => { const s = { textures: 0, renderbuffers: 0, buffers: 0 }; for (const v of live.values()) s[v.kind] += v.bytes; return { total, peak, ...s, list: [...live.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 14).map(v => `${(v.bytes / 1e6).toFixed(1)} MB ${v.what}`) }; };
})();
