// The mean colour of the used pavement, measured: SOFTGL=1 W=320 H=200 node livetest.mjs jobs/ground_used.mjs
// It runs the shader's own gdPave (js/shaders/ground_close.js) over patches of 120 x 120 m, a sample every 0.12 m, and averages the albedo. The aprons are held against the median of the
// Sentinel-2 picture (0.204, 0.183, 0.146; docs/phase5/ground_close.md): that picture sees joints, dirt and paint too, so clean concrete must be lighter than it and used concrete about equal.
export default async ({ page, base }) => {
  await page.goto(base + 'live.html?fixedres=1&quality=high&t=2026-11-10T06%3A20%3A00Z'); await page.waitForFunction(() => window.__shaReady || window.__shaError, null, { timeout: 0 });
  const r = await page.evaluate(async () => {
    const { gl, Program, FBO } = await import('./js/gl.js'), { GROUND_Y } = await import('./js/geo.js'), W = SHA.world, U = W.groundU; W.ground.close.finish();
    const P = new Program('layout(location=0) in vec3 aPos; void main(){ gl_Position = vec4(aPos.xy, 0.0, 1.0); }', `
#include <common>
layout(location=0) out vec4 o; uniform vec2 uGridDir; uniform vec4 uAt; uniform float uC; uniform float uAp;
#include <sha_ground_close>
void main(){ vec2 p = uAt.xy + gl_FragCoord.xy * uAt.z; vec4 dxy = vec4(uAt.z, 0.0, 0.0, uAt.z); float L = gdLod(dxy); vec4 a = gdN(p, 1.0 / 1900.0, L), b = gdN(p, 1.0 / 150.0, L), c = gdN(p, 1.0 / 11.0, L);
  GdS s = GdS(vec2(0.0), 0.0, 0.5, 1.0, 1e3, -1e3, 0.0, 0.0, vec4(0.5), vec4(0.5), L, 0.0, 0.0); vec2 g = vec2(dot(p, vec2(-uGridDir.y, uGridDir.x)), dot(p, uGridDir)); vec4 j = vec4(dot(dxy.xy, vec2(-uGridDir.y, uGridDir.x)), dot(dxy.xy, uGridDir), dot(dxy.zw, vec2(-uGridDir.y, uGridDir.x)), dot(dxy.zw, uGridDir));
  gdFetch(g, j, 40.0, vec4(1.0, uC, 0.0, 0.0), s); float r = 0.9; o = vec4(gdPave(vec3(p.x, ${GROUND_Y}.0, p.y), 40.0, g, j, uC, 0.0, uAp, a, b, c, r, s), 1.0); }`.replace(/2\.5\.0/, '2.5'), { SHA_GD: 1 });
    const N = 1000, F = new FBO(N, N, [{ internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT }], null), buf = gl.createBuffer(), vao = gl.createVertexArray(), px = new Float32Array(N * N * 4), out = {}; const noise = W.textures.noise;
    const run = (list, c, ap) => { const m = [0, 0, 0], sd = []; for (const [x, z] of list) { F.bind(); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); P.use().setAll({ uNoise: noise, uGdTex: U.uGdTex, uGdRwA: U.uGdRwA, uGdRwB: U.uGdRwB, uGdNRw: 0, uGdK: U.uGdK, uGridDir: U.uGridDir, uAt: [x, z, 0.12, 0], uC: c, uAp: ap });
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, px);
      const q = [0, 0, 0]; let s2 = 0; for (let i = 0; i < px.length; i += 4) { for (let k = 0; k < 3; k++) q[k] += px[i + k]; s2 += px[i + 1] ** 2; } for (let k = 0; k < 3; k++) m[k] += q[k] / (N * N) / list.length; sd.push(Math.sqrt(Math.max(0, s2 / (N * N) - (q[1] / (N * N)) ** 2)) / (q[1] / (N * N))); } return { mean: m.map(v => +v.toFixed(4)), spread: +(sd.reduce((a, b) => a + b, 0) / sd.length).toFixed(3) }; };
    const spots = SHA.world.stands.stands.filter((s, i) => i % 9 === 0).map(s => [s.nose[0] - 60, s.nose[1] - 60]); gl.bindVertexArray(null);
    out.apron = run(spots, 1, 1); out.taxiway = run(spots, 1, 0.8); out.asphalt = run(spots, 0, 0); out.gl = gl.getError(); return out;
  });
  console.log(JSON.stringify(r)); const S2 = [0.204, 0.183, 0.146], y = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2], q = y(r.apron.mean) / y(S2); console.log('apron: ' + q.toFixed(3) + ' x the satellite picture; ' + (q > 0.95 && q < 1.15 ? 'ok' : 'FAIL (0.95 to 1.15)')); if (!(q > 0.95 && q < 1.15) || r.gl) process.exitCode = 1;
};
