// Picture: progressive refinement when nothing moves.  Each pass renders the scene into a linear half-float
// target with (1) a sub-pixel camera jitter, (2) the sun moved within its disc and (3) part of the sky's light
// delivered by ONE shadow-casting directional light from a random sky direction instead of the image-based
// light; the passes are averaged in scene-referred light and tone mapped once.  Converged, that is antialiased,
// has soft sun shadows and real sky-light shadowing (under eaves, in the porch, between buildings).
import * as THREE from 'three';

// (the crowns' own leaves: the canopy map leaves them as they are)
export const CANOPY_LEAF = /^(pl_leaf|pl_blossom|pl_rose|foliage|yard_vine|yard_umbrella)/;

// The display transform (shared with stage.js, which installs it as three's custom tone mapping): the Khronos "PBR
// Neutral" curve -- base colours pass ~1:1 up to the shoulder, so a material's albedo is what the photo shows under the
// same light and white walls can sit near 245 without ACES' hue shifts -- with a lifted toe.  The curve's black offset
// (here TONE_B 0.02, Khronos 0.04) is taken from every channel alike, faded in over the darkest values of the SMALLEST
// channel: on a dark colour that multiplies its saturation (a shaded soil strip, linear (0.017, 0.017, 0.021), came out
// (16, 16, 26): navy-black, where the photographs show a dark neutral brown).  So the toe may raise a colour's
// saturation by 8 % + 0.01 at most; beyond that the result is moved toward its own luminance.
export const TONE_GLSL = /* glsl */`
vec3 houseTone( vec3 color ) {
  const float TONE_B = 0.02;
  const float startCompression = 0.8 - TONE_B;
  const float desaturation = 0.15;
  color = max( color, vec3( 0.0 ) );
  float x = min( color.r, min( color.g, color.b ) );
  float mxIn = max( color.r, max( color.g, color.b ) );
  float offset = x < 2.0 * TONE_B ? x - x * x / ( 4.0 * TONE_B ) : TONE_B;
  color -= offset;
  float mx = max( color.r, max( color.g, color.b ) ), mn = min( color.r, min( color.g, color.b ) );
  float sMax = min( 1.0, 1.08 * ( mxIn - x ) / max( mxIn, 1e-6 ) + 0.01 );
  float D = mx - mn;
  if ( D > sMax * mx && mx > 1e-6 ) {
    float lum = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
    float a = ( D - sMax * mx ) / max( D - sMax * mx + sMax * lum, 1e-6 );
    color = mix( color, vec3( lum ), clamp( a, 0.0, 1.0 ) );
  }
  float peak = max( color.r, max( color.g, color.b ) );
  if ( peak < startCompression ) return color;
  float d = 1.0 - startCompression;
  float newPeak = 1.0 - d * d / ( peak + d - startCompression );
  color *= newPeak / peak;
  float g = 1.0 - 1.0 / ( desaturation * ( peak - newPeak ) + 1.0 );
  return mix( color, vec3( newPeak ), g );
}`;

const QUAD_VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }

export class Picture {
  constructor(stage) {
    this.stage = stage;
    this.passes = 48;            // passes to convergence (the page shows the running average meanwhile)
    this.skyShare = 0.7;         // share of the sky's diffuse light delivered by shadowed sky samples
    // ... under an overcast sky, where it is all the light: the sampled sky sees the porch roofs' true occlusion, the
    // plain frame's covered faces looks/cover.js's bounce floors (calibrated on the photos); at 0.5 a refined p23 lost
    // 32 % on the covered columns and 10-15 % on the open deck / lawn against its plain frame, at 0.25 17 % / 2-4 %
    // (24 passes; the offset scales with the share, the passes' noise was gone by then), at 0.15 ~10 % / 1-2 %
    this.skyShareOvercast = 0.15;
    this.sunRadius = 0.6;        // degrees: half-angle of the sun's disc (a little hazy, as the photos' shadow edges)
    this.n = 0;
    this.enabled = true;
    const r = stage.renderer;
    this.type = r.capabilities.isWebGL2 && r.extensions.get('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    // running average: out = mix(prev, frame, 1 / (n + 1))
    this.blend = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, depthTest: false, depthWrite: false,
      uniforms: { tPrev: { value: null }, tFrame: { value: null }, uW: { value: 1 } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tPrev, tFrame; uniform float uW;
        void main() { gl_FragColor = mix(texture2D(tPrev, vUv), texture2D(tFrame, vUv), uW); }` });
    // display: tone map the opaque part (alpha 1), pass the sky's display colour through (alpha 0)
    this.show = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, depthTest: false, depthWrite: false,
      uniforms: { tAcc: { value: null }, uExposure: { value: 1 } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tAcc; uniform float uExposure; ${TONE_GLSL}
        void main() {
          vec4 c = texture2D(tAcc, vUv);
          vec3 lit = houseTone(max(c.rgb, 0.0) * uExposure);
          gl_FragColor = vec4(mix(c.rgb, lit, clamp(c.a, 0.0, 1.0)), 1.0);
          #include <colorspace_fragment>
        }` });
    this.skyLight = new THREE.DirectionalLight(0xffffff, 0);
    this.skyLight.castShadow = true;
    const s = stage.sun.shadow;
    this.skyLight.shadow.mapSize.copy(s.mapSize).multiplyScalar(0.5);
    Object.assign(this.skyLight.shadow.camera, { left: s.camera.left, right: s.camera.right, top: s.camera.top, bottom: s.camera.bottom, near: s.camera.near, far: s.camera.far });
    this.skyLight.shadow.bias = s.bias;
    this.skyLight.shadow.normalBias = s.normalBias * 1.5;
    this.skyLight.shadow.radius = 3;
    // the sky light joins the scene on the first refinement pass only: until then it would cost a shadow map and a
    // shadow lookup per fragment for nothing (one recompile of the programs then, in the ?hq= mode only)
    // shared uniforms (stage.js ShaderChunk patch): the share of the sky's part of the image-based diffuse light taken
    // out in a pass, the ground's irradiance in the map (pi x its radiance, which is not taken out), and the mean sky
    // irradiance x the share (looks/cover.js, looks/water.js)
    this.skyShareU = { value: 0 };
    this.skyGround = { value: new THREE.Color(0, 0, 0) };
    this.skyOff = { value: new THREE.Color(0, 0, 0) };
    this.iblSat = { value: new THREE.Vector4(0, 0, 0, 0) };      // (stage.applyLight: sky.js diffSat - 1)
    this.sunHome = new THREE.Vector3();
  }

  // every lit material gets the shared uniforms (see the ShaderChunk patch in stage.js), the canopy map's too -- but the
  // crowns' leaves (stage.js CANOPY_LEAF, or opts.noCanopy) get the map switched off: explicitly, since a program
  // shared with a material that has it on would keep that material's values
  hook(material, opts = {}) {
    if (material.userData.pictureHook || material.isShaderMaterial) return material;
    const prev = material.onBeforeCompile;
    const u = this.skyOff, sh = this.skyShareU, gr = this.skyGround, sat = this.iblSat, st = this.stage;
    const leaf = opts.noCanopy || CANOPY_LEAF.test(material.name || '');
    const can = leaf ? st.canOff : st.canU, bnc = leaf ? st.bncOff : st.bncU;      // (the ground's bounce likewise)
    material.onBeforeCompile = function (shader, renderer) {
      if (prev) prev.call(this, shader, renderer);
      shader.uniforms.uSkyOff = u;
      shader.uniforms.uSkyShare = sh;
      shader.uniforms.uSkyGround = gr;
      shader.uniforms.uIblSat = sat;
      Object.assign(shader.uniforms, can, bnc);
    };
    material.userData.pictureHook = true;
    return material;
  }

  size(w, h) {
    const o = { type: this.type, depthBuffer: true, samples: 0, colorSpace: THREE.LinearSRGBColorSpace };
    for (const k of ['frame', 'a', 'b']) if (this[k]) this[k].dispose();
    this.frame = new THREE.WebGLRenderTarget(w, h, o);
    this.a = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false });
    this.b = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false });
    this.w = w; this.h = h;
    this.n = 0;
  }

  reset() { this.n = 0; }

  get done() { return this.n >= this.passes; }

  // one refinement pass; returns true while more are wanted
  pass() {
    const st = this.stage, r = st.renderer, cam = st.camera, i = this.n;
    if (!this.skyLight.parent) st.scene.add(this.skyLight, this.skyLight.target);
    r.shadowMap.needsUpdate = true;                   // the sun and the sky light move from pass to pass
    const pr = r.getPixelRatio(), W = Math.round(st.canvas.clientWidth * pr), H = Math.round(st.canvas.clientHeight * pr);
    if (!this.frame || this.w !== W || this.h !== H) this.size(W, H);
    // (1) sub-pixel jitter
    const jx = i ? halton(i, 2) - 0.5 : 0, jy = i ? halton(i, 3) - 0.5 : 0;
    const bv = cam.userData.baseView;                  // a photo camera with an off-centre principal point (stage.js)
    if (bv) cam.setViewOffset(bv[0], bv[1], bv[2] + jx * bv[4] / W, bv[3] + jy * bv[5] / H, bv[4], bv[5]);
    else cam.setViewOffset(W, H, jx, jy, W, H);
    // (2) the sun within its disc
    const sun = st.sun, home = this.sunHome.copy(sun.position);
    const dir = home.clone().sub(sun.target.position), dist = dir.length();
    dir.normalize();
    const t1 = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
    const t2 = new THREE.Vector3().crossVectors(dir, t1);
    const rr = Math.sqrt(halton(i + 1, 5)) * Math.tan(THREE.MathUtils.degToRad(this.sunRadius)), th = 2 * Math.PI * halton(i + 1, 7);
    sun.position.copy(sun.target.position).addScaledVector(dir.clone().addScaledVector(t1, rr * Math.cos(th)).addScaledVector(t2, rr * Math.sin(th)).normalize(), dist);
    // (3) one sky sample, uniform over the upper hemisphere (pdf 1 / 2pi): a directional light of intensity
    //     2pi L(w) has the sky's irradiance as its expectation on any surface.  Stratified: the sine of the elevation
    //     from the base-2 radical inverse (every power of two of passes covers 0..1 evenly), the azimuth turned by the
    //     golden angle -- the Halton bases 11 / 13 put the first ten samples all below 34 deg (sin 0.03 + 0.97 i / 11),
    //     so a short refinement lost up to 60 % of the light on level ground under the overcast sky
    const u1 = halton(i + 1, 2), phi = (i + 1) * 2.3999632 + 0.7;
    const sinE = 0.03 + 0.97 * u1, cosE = Math.sqrt(1 - sinE * sinE);
    const d = new THREE.Vector3(cosE * Math.cos(phi), sinE, cosE * Math.sin(phi));
    const share = st.skyKey === 'overcast' ? this.skyShareOvercast : this.skyShare;
    this.skyLight.color.copy(st.skyRadiance(d));
    this.skyLight.intensity = 2 * Math.PI * share;
    this.skyLight.position.copy(sun.target.position).addScaledVector(d, dist);
    this.skyLight.target.position.copy(sun.target.position);
    // ... and that share of the sky's part of the image-based diffuse light is taken out, per normal and channel (the
    // map's irradiance less the ground's (1 - n.y) / 2 of it: stage.js)
    this.skyShareU.value = share;
    this.skyGround.value.copy(st.skyGround);           // (also set by stage.applyLight: the canopy term uses it)
    this.skyOff.value.copy(st.skyMean).multiplyScalar(Math.PI * share);
    st.sky.mat.uniforms.uAlpha.value = 0;
    const tm = r.toneMapping;
    r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(this.frame);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(st.scene, cam);
    // average
    const prev = i % 2 ? this.a : this.b, next = i % 2 ? this.b : this.a;
    this.quad.material = this.blend;
    this.blend.uniforms.tPrev.value = prev.texture;
    this.blend.uniforms.tFrame.value = this.frame.texture;
    this.blend.uniforms.uW.value = 1 / (i + 1);
    r.setRenderTarget(next);
    r.render(this.quadScene, this.cam);
    // show
    r.setRenderTarget(null);
    this.quad.material = this.show;
    this.show.uniforms.tAcc.value = next.texture;
    this.show.uniforms.uExposure.value = r.toneMappingExposure;
    r.render(this.quadScene, this.cam);
    // restore
    r.toneMapping = tm;
    if (bv) cam.setViewOffset(...bv); else cam.clearViewOffset();
    sun.position.copy(home);
    this.skyLight.intensity = 0;
    this.skyOff.value.set(0, 0, 0);
    this.skyShareU.value = 0;
    st.sky.mat.uniforms.uAlpha.value = 1;
    this.n = i + 1;
    return this.n < this.passes;
  }
}
