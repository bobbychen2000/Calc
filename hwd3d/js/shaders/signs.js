// Faces of the airfield signs (phase 4, W3; docs/phase4_design.md 6.2). Triangles only, no picture: field, border, letters lie in layers in one plane; each layer is drawn a little nearer to the eye.
// When the stroke of a letter gets thinner than a pixel the face goes over into its mean colour, so that a distant sign is a quiet red or yellow spot and does not sparkle.
export const SIGN_VS = `
#include <common>
#include <vout>
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNrm; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aCol; layout(location=4) in vec4 aExtra;
out vec3 vWP; flat out vec3 vN; flat out vec4 vC; flat out vec4 vM; flat out float vStroke;
void main(){
  vec3 t = uCamPos - aPos; float d = length(t);                              // aCol = colour, layer; aExtra = mean colour of the face, 1 = lit from inside; aUV.x = width of a stroke (m)
  vWP = aPos; vN = aNrm; vC = aCol; vM = aExtra; vStroke = aUV.x;
  emitClip(aPos + t / d * aCol.w * max(0.004, d * 0.0005), aPos + t / d * aCol.w * max(0.004, d * 0.0005));
}`;
export const SIGN_FS = `
#include <common>
#include <shadow>
#include <fout>
in vec3 vWP; flat in vec3 vN; flat in vec4 vC; flat in vec4 vM; flat in float vStroke;
uniform float uLit;      // brightness of a face that is lit from inside
void main(){
  vec3 V = uCamPos - vWP; float dist = length(V); V /= dist; vec3 N = normalize(vN);
  float px = max(length(dFdx(vWP)), length(dFdy(vWP)));                     // metres in a pixel, along the worse of its sides
  float seen = vStroke > 0.0 ? smoothstep(0.45, 1.3, vStroke / px) : 1.0;
  vec3 alb = mix(vM.rgb, vC.rgb, seen) * (0.94 + 0.06 * texture(uNoise, vWP.xz * 0.9 + vWP.yy).r);
  vec3 col = shadePBR(alb, N, V, 0.42, 0.0, getShadow(vWP, N, dist) * cloudShadow(vWP), 1.0, 0.7);
  col += alb * uLit * vM.a * smoothstep(0.02, 0.35, dot(N, V));
  col = applyFog(col, vWP); writeOut(col, vWP, 1.0);
}`;
