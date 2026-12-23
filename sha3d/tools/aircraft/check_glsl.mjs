// node tools/aircraft/check_glsl.mjs - compiles the aircraft, rotor and smoke shaders with glslangValidator (Debian / Ubuntu package glslang-tools), without a browser
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const src = []; const fake = new Proxy({}, { get: (t, k) => (k === 'shaderSource' ? (s, x) => src.push(x) : k === 'getShaderParameter' || k === 'getProgramParameter' ? (p, q) => (q === 'ACTIVE_UNIFORMS' ? 0 : true) : /^[A-Z_0-9]+$/.test(String(k)) ? k : () => ({})) });
const { initGL, Program } = await import('../../js/gl.js'); initGL({ getContext: () => fake }); await import('../../js/shaders/common.js'); const A = await import('../../js/shaders/aircraft_real.js'), Q = await import('../../js/aircraft/detail_rotor.js'), S = await import('../../js/shaders/sprites.js'), N = await import('../../js/aircraft/detail_fan.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glsl-')); let bad = 0;
for (const [n, v, f] of [['acr', A.ACR_VS, A.ACR_FS], ['rotor', Q.ROTOR_VS, Q.ROTOR_FS], ['fan', N.FAN_VS, N.FAN_FS], ['smoke', S.SMOKE_VS, S.SMOKE_FS]]) for (const def of [{}, { SHADOW_PASS: 1 }]) {
  src.length = 0; new Program(v, f, def); src.forEach((s, i) => { if (i && def.SHADOW_PASS) return; const p = path.join(dir, `${n}${def.SHADOW_PASS ? '_shadow' : ''}.${i ? 'frag' : 'vert'}`); fs.writeFileSync(p, s); const r = spawnSync('glslangValidator', [p], { encoding: 'utf8' }); if (r.error) { console.log('glslangValidator is not installed'); process.exit(2); } const ok = r.status === 0; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', path.basename(p), ok ? '' : r.stdout.slice(0, 1500)); });
}
process.exit(bad ? 1 : 0);
