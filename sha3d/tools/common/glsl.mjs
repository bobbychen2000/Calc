// Compiles the app's shaders in node with glslangValidator (package glslang-tools), as tools/aircraft/check_glsl.mjs does for the aircraft: glsl([[name, vertex, fragment, defines], ...]) ->
// {bad, lines, tool} (tool false: the validator is not installed, nothing was compiled).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const src = [], fake = new Proxy({}, { get: (t, k) => (k === 'shaderSource' ? (s, x) => src.push(x) : k === 'getShaderParameter' || k === 'getProgramParameter' ? (p, q) => (q === 'ACTIVE_UNIFORMS' ? 0 : true) : /^[A-Z_0-9]+$/.test(String(k)) ? k : () => ({})) });
export async function glsl(list) {
  if (spawnSync('glslangValidator', ['--version']).error) return { bad: 0, lines: [], tool: false }; globalThis.window ||= {}; const G = await import('../../js/gl.js'); if (!G.gl) G.initGL({ getContext: () => fake }); await import('../../js/shaders/common.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glsl-')), lines = []; let bad = 0; for (const [n, v, f, def] of list) { src.length = 0; new G.Program(v, f, def || {}); src.forEach((s, i) => { const p = path.join(dir, `${n}.${i ? 'frag' : 'vert'}`); fs.writeFileSync(p, s); const r = spawnSync('glslangValidator', [p], { encoding: 'utf8' }); if (r.status) { bad++; lines.push(`${n}.${i ? 'frag' : 'vert'}: ${r.stdout.split('\n').filter(l => /ERROR/.test(l)).slice(0, 3).join(' | ')}`); } }); } fs.rmSync(dir, { recursive: true }); return { bad, lines, tool: true };
}
