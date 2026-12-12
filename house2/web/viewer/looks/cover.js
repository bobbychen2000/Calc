// Cover: how much of the sky a point sees under the roofs (porches, loggias, eaves, the arbor, the play tower).
//
// The viewer's plain frame lights every surface with the whole sky (image-based light) -- a wall under a porch roof as
// bright as one in the open, soffits and porch ceilings as bright as the walls (the photos: a porch interior at a third
// of the open wall, columns and beams shaded under it).  The refined still (picture.js) shadows 70 % of the sky's
// light on up- and side-facing surfaces; down-facing ones and the rest of the light stay as they are.
//
// Here the scene is drawn ONCE from below, straight up, into a plan map (~4 cm cells): per cell the height of the
// lowest surface more than 1.9 m above the ground there -- a ceiling -- and, on the CPU, the distance from the cell to
// the nearest cell open to the sky.  A fragment at world position P with normal N looks its cell up (one texture
// fetch; a wall steps 0.3 m off itself first, so the building's inside is never read) and gets, from the ceiling's
// height above it (h) and the distance to the open (D), the elevation up to which it sees sky, th = atan(h / D):
//     wall     (2 th + sin 2 th) / pi          the band 0 .. th of a uniform sky on an upright face
//     floor    sin^2 th (all round at the edge of the roof, half the horizon deep inside)
//     ceiling  no sky: the light off the ground, less of it the deeper under the roof
// plus what the neighbouring surfaces bounce (uCovB).  That factor multiplies the image-based light, diffuse and
// (mostly) specular.  Under a roof that light is also turned neutral (the blue zenith is what the roof hides), and an
// up-facing face there takes an upright face's light (it is lit from the sides).  Everywhere, an upright face turned
// toward the sun's side of the sky gets a little more ambient light than one turned away (form in the shade).
// While a still refines (uSkyOff > 0) the sky samples do the shadowing: the factor then only acts on the unshadowed
// remainder, the bounce the removed sky light would have brought is given back, and the remainder is kept from going
// below the unsampled share per channel (the stage subtracts one mean sky colour: shaded paving turned navy).
// ?cover=0 turns all of it off (A / B).
//
// Wiring (../materials.js): cover.hook(material) patches a MeshStandardMaterial's shader, cover.request(renderer,
// scene) -- from any material's onBeforeRender -- builds the map after the first frame and asks for another frame.
import * as THREE from 'three';

const CLEAR = 1.9;               // m above the ground: lower things (furniture, railings, shrubs, wall tops) are no ceiling
const Y_MIN = -3.0, Y_RANGE = 12.75;      // heights are stored in 8 bits: 5 cm
const D_MAX = 6.375;             // m: distances to the open sky are stored in 8 bits, 2.5 cm
const SKIP = /^(pl_|foliage|bark$|yard_vine|ground_far|pool_water|spa_water)/;      // no ceilings: crowns, the far land, water
export const NO_COVER = /^(pl_leaf|pl_blossom|pl_far|foliage|yard_vine|ground_far|pl_nb_)/;      // materials that are not shaded by it

const PARS = /* glsl */`
uniform sampler2D uCovMap;      // r ceiling height, g distance to the open sky, a 1
uniform mat4 uCovPV;            // world -> the map's clip space
uniform vec4 uCovK;             // on, lowest height, height range, distance range
uniform vec4 uCovB;             // bounce: floors, walls, ceilings near the open, ceilings deep under the roof
float covBack = 0.0;            // share of the removed sky light to give back as bounce while a still refines
float covUnder = 0.0;           // how far the point is under a roof (0 open .. 1 deep under it)
float covUp = 0.0;              // ... for a face that looks up (a floor, a table top)
float covHid = 0.0;             // an upright face under a roof: the share of its sky the roof hides, x 2.5, to 1
float covSunLum = 5.0;          // the sun's luminance (0 under the overcast deck)
float covAmbient( vec3 wp, vec3 wn ) {
  float up = max( wn.y, 0.0 ), down = max( - wn.y, 0.0 ), side = 1.0 - abs( wn.y );
  float kDown = uCovB.z;
  if ( uCovK.x < 0.5 ) return 1.0 + down * ( kDown - 1.0 );
  vec2 nh = wn.xz / max( length( wn.xz ), 1e-4 );
  vec3 sp = wp + vec3( nh.x, 0.0, nh.y ) * ( 0.32 * side );
  vec4 c = uCovPV * vec4( sp, 1.0 );
  vec2 uv = c.xy * 0.5 + 0.5;
  if ( uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0 ) return 1.0 + down * ( kDown - 1.0 );
  vec4 t = texture2D( uCovMap, uv );
  float D = t.g * uCovK.w;
  float h = uCovK.y + t.r * uCovK.z - wp.y;
  float cov = smoothstep( 0.0, 0.06, D ) * smoothstep( 0.03, 0.12, h + 0.3 * down );      // under a ceiling at all
  float th = atan( max( h, 0.0 ), D + 0.32 * side + 0.02 );
  float s = sin( th );
  float fWall = ( 2.0 * th + sin( 2.0 * th ) ) * 0.31831;
  float fFloor = s * s * ( 0.5 + 0.5 * exp( - D / max( 0.5 * h, 0.05 ) ) );
  float kWall = uCovB.y + ( 1.0 - uCovB.y ) * fWall, kFloor = uCovB.x + ( 1.0 - uCovB.x ) * fFloor;
  kDown = mix( uCovB.z, uCovB.w, smoothstep( 0.25, 2.6, D ) );
  float k = up * mix( 1.0, kFloor, cov ) + side * mix( 1.0, kWall, cov ) + down * kDown;
  covBack = cov * ( up * uCovB.x * ( 1.0 - fFloor ) + side * uCovB.y * ( 1.0 - fWall ) );
  covUnder = cov * ( up * ( 1.0 - fFloor ) + side * ( 1.0 - fWall ) + down );
  covUp = cov * up * ( 1.0 - fFloor );
  covHid = cov * side * clamp( 2.5 * ( 1.0 - fWall ), 0.0, 1.0 );
  return k;
}
`;
const MAIN = /* glsl */`
{
  vec3 covWp = cameraPosition + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
  vec3 covWn = normalize( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).xyz );
  float covK = covAmbient( covWp, covWn );
  #if NUM_DIR_LIGHTS > 0
  {      // the sky is brighter round the sun than opposite it, and the sunlit ground bounces from that side: an upright
         // face turned toward the sun's side takes a little more of the ambient light than one turned away (the two
         // faces of a column in the shade differ, as in the photos; without it white trim in shade is one flat tone)
    // (2026-12-05: x how bright the sun is -- 0.14 by day (sun 5.3), 0.05 under the overcast deck, whose brightening
    // toward the hidden sun is faint: p23 / p24 now have a fixed az / el, so the term is deterministic there)
    vec3 covSun = ( vec4( directionalLights[ 0 ].direction, 0.0 ) * viewMatrix ).xyz;
    float covSunL = dot( directionalLights[ 0 ].color, vec3( 0.2126, 0.7152, 0.0722 ) );
    covSunLum = covSunL;
    covK *= 1.0 + 0.14 * clamp( covSunL / 4.0, 0.35, 1.0 ) * ( 1.0 - abs( covWn.y ) ) * dot( normalize( covWn.xz + 1e-5 ), normalize( covSun.xz + 1e-5 ) );
  }
  #endif
  irradiance *= covK;
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    float covW = 0.5 + 0.5 * covWn.y;
    #ifdef ENVMAP_TYPE_CUBE_UV
      // While a still refines, the stage takes the sampled share of the sky's light out of the image-based light as
      // one mean colour: on an up-facing surface that can be more than the light there is (the zenith is darker and
      // bluer than the mean), per channel -- red went to zero and shaded paving turned navy, covered floors black.
      // Never less than what the unsampled share (30 %) leaves, in the light's own colour.
      // (r4: times the crowns' sky visibility -- under the trees this floor had put the shade of a refined still back
      // to the open sky's)
      if ( uSkyOff.r + uSkyOff.g + uSkyOff.b > 0.0 ) iblIrradiance = max( iblIrradiance, getIBLIrradiance( geometryNormal ) * ( 1.0 - 0.7 * covW ) * canV );
    #endif
    iblIrradiance = iblIrradiance * covK + uSkyOff * covW * covBack;
    // 2026-12-12 (round 6, pass 2): an upright face deep under a roof also loses the bright near field an open wall sees
    // (its foreground is the shaded porch floor, its sky a low band) -- x (1 - 0.45 covHid).  Measured on EXACT-material
    // pairs (one albedo both sides; ray-cast classes, covered = a ray 45 deg up off the face meets the roof within 4 m):
    // covered / open-shade ratio, render / photo, ln: +0.42 [68 %: +0.26, +0.58] over 15 pairs in 9 images (hero trim
    // +0.43 / shingle +0.87, v153500 +0.45 / +0.50, v25000 +0.67 / +0.60, v133400 +0.66 / +0.74, p26 +0.57; p01 / p21
    // +0.07 / +0.02; p23 trim -1.19 the one other way) -- the porch walls read 0.9-1.0 of the open-shade wall where the
    // photos show 0.4-0.6 (out/tmp/r6/light/p2/exmat.py)
    iblIrradiance *= 1.0 - 0.45 * covHid;
    #ifdef ENVMAP_TYPE_CUBE_UV
      // A floor or a table top under a roof is not lit from the zenith (the roof) but from the sides: the low sky, the
      // sunlit garden.  The image-based light of an up-facing normal is the zenith's -- the darkest there is in the
      // shade -- so such a face takes the light an upright face gets instead (p23: the table top under the porch is
      // as light as the chair backs, p21: the loggia's floor a mid grey; with the zenith's light they went black).
      if ( covUp > 0.01 ) {
        vec3 covS = 0.5 * ( getIBLIrradiance( normalize( ( viewMatrix * vec4( 0.70, 0.25, 0.66, 0.0 ) ).xyz ) ) + getIBLIrradiance( normalize( ( viewMatrix * vec4( - 0.66, 0.25, - 0.70, 0.0 ) ).xyz ) ) );
        // (0.8 measured 2026-12-05: p23's covered deck 0.66 -> 0.73 of its open deck (photo 0.96), but p21's loggia
        // floor 1.23 -> 1.55 x the photo's: kept at 0.6)
        // 2026-12-12 (round 6): 0.8 under a diffuse sky only (no sun: the overcast deck, dusk) -- p21 is a sunny photo,
        // so it keeps 0.6; under the overcast deck the open floor's reference is the deck itself (no sun term to
        // compare with) and the side light a covered floor sees is the bright horizon band and the lit lawn: p23's
        // covered / open paving (same flagstone, same image) read 0.61 of the photo's 0.94 (n 2423 / 8136, ray-cast
        // classes with a 45 deg cover test), p24's 0.88 of the photo's 1.37 (n 272) -- x 1.33 puts them at ~0.8 / ~1.15
        iblIrradiance = mix( iblIrradiance, covS * mix( 0.8, 0.6, smoothstep( 0.6, 2.0, covSunLum ) ), covUp );
      }
    #endif
    // under a roof the blue zenith is what the roof hides: the light left comes from the low sky and off the sunlit
    // ground and walls -- near neutral, a little warm (a table top under the porch is grey in p23, not navy)
    iblIrradiance = mix( iblIrradiance, dot( iblIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) * vec3( 1.05, 1.0, 0.93 ), 0.85 * covUnder );
    // 2026-12-12 (round 6): an UPRIGHT face under a roof takes the warm hue of what it sees below the roof's edge -- the
    // sunlit garden, the deck, the lawn, the trees and the shrubs round a porch (the analytic sky's low band is open blue
    // sky, which round a real porch it mostly is not).  The share: how much of the face's sky the roof hides (x 2.5),
    // 0.7 of the way to a warm grey (luminance kept).  Measured (round 6 objective, ray-cast classes: covered = a ray
    // up 45 deg off the face meets the roof within 4 m): cream trim B/R covered / open shade, photos 0.58 (hero) ..
    // 0.53 (v153500) .. 0.39 (v133400), render 0.92 / 0.81 / 1.03 -- the covered light read as blue as the open shade's.
    // Not in the white model (uIblSat.w 0 there: the clay ground bounces neutral)
    if ( uIblSat.w > 0.0 ) iblIrradiance = mix( iblIrradiance, dot( iblIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) * vec3( 1.08, 1.0, 0.82 ), 0.7 * covHid );
    radiance *= mix( 1.0, covK, 0.75 );
  #endif
}
`;

const HEIGHT_VERT = /* glsl */`
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const enc = `gl_FragColor = vec4( clamp( ( vW.y - ( ${Y_MIN.toFixed(2)} ) ) / ${Y_RANGE.toFixed(2)}, 0.0, 1.0 ), 0.0, 0.0, 1.0 );`;
const GROUND_FRAG = /* glsl */`varying vec3 vW; void main() { ${enc} }`;
const CEIL_FRAG = /* glsl */`
varying vec3 vW;
uniform sampler2D tGround;
uniform vec2 uSize;
void main() {
  vec4 g = texture2D( tGround, gl_FragCoord.xy / uSize );
  float ground = ${Y_MIN.toFixed(2)} + g.r * ${Y_RANGE.toFixed(2)};
  if ( vW.y < ground + ${CLEAR.toFixed(2)} ) discard;
  vec3 n = normalize( cross( dFdx( vW ), dFdy( vW ) ) );
  if ( abs( n.y ) < 0.3 ) discard;                       // upright faces cut by the plane of sight are no ceiling
  ${enc}
}`;

export class Cover {
  constructor(ctx) {
    this.ctx = ctx;
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    blank.needsUpdate = true;
    let on = true;
    try { on = new URLSearchParams(location.search).get('cover') !== '0'; } catch (e) { /* no page */ }
    this.enabled = on;
    this.U = {
      uCovMap: { value: blank },
      uCovPV: { value: new THREE.Matrix4() },
      uCovK: { value: new THREE.Vector4(0, Y_MIN, Y_RANGE, D_MAX) },
      // bounce (share of the open light that is left with no sky in sight): floors, walls, ceilings near the open, deep
      // r4: walls / floors under a roof keep less bounce (0.27: the eave bands and the walls under the porches read too
      // light against the photos), the ceilings more (the porch ceilings and soffits at half the photos' level)
      // 2026-12-05: walls 0.18 -> 0.24 (looks lane; covered columns 0.55-0.64 of the photos in hero / p01 / p21).  It
      // acts where a wall sees little sky (fWall small: deep under a roof); the walls under the porches and eaves of the
      // photo views see the sky up to 45-60 deg (fWall 0.85-0.95), so it moves their classes < 1 % (out/tmp/light_r5)
      uCovB: { value: on ? new THREE.Vector4(0.20, 0.24, 0.80, 0.60) : new THREE.Vector4(1, 1, 1, 1) },
    };
    this.state = on ? 0 : 2;       // 0 idle, 1 asked, 2 built / off
  }

  /** patch a MeshStandardMaterial (after the look's own onBeforeCompile) */
  hook(m) {
    if (!m || !m.isMeshStandardMaterial || m.userData.coverHook) return m;
    m.userData.coverHook = true;
    const prev = m.onBeforeCompile, U = this.U, key = m.customProgramCacheKey;
    m.onBeforeCompile = function (shader, renderer) {
      if (prev) prev.call(this, shader, renderer);
      Object.assign(shader.uniforms, U);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PARS)
        .replace('#include <lights_fragment_end>', MAIN + '#include <lights_fragment_end>');
    };
    m.customProgramCacheKey = function () { return (key ? key.call(this) : '') + '|cover-8'; };
    return m;
  }

  /** called from onBeforeRender: build the map once, after the frame that is being drawn */
  request(renderer, scene) {
    if (this.state || !scene || !scene.isScene) return;
    this.state = 1;
    Promise.resolve().then(() => {
      try { this.build(renderer, scene); } catch (e) { console.warn('cover map', e); }
      this.state = 2;
    });
  }

  build(renderer, scene) {
    const t0 = performance.now();
    const skip = (o) => !o.userData.matName || SKIP.test(o.userData.matName);
    const isGround = (o) => /^ground_/.test(o.name) || (o.parent && /^ground_/.test(o.parent.name));
    // the region: everything that can be a ceiling or stand under one, without the far land
    const box = new THREE.Box3(), b = new THREE.Box3(), sz = new THREE.Vector3();
    const meshes = [];
    scene.traverse((o) => {
      if (!o.isMesh) return;
      meshes.push(o);
      if (skip(o) || !o.visible) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      b.getSize(sz);
      if (sz.x < 150 && sz.z < 150) box.union(b);
    });
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    box.getSize(sz);
    const half = Math.min(64, Math.max(sz.x, sz.z) / 2 + 1.5);
    const max = renderer.capabilities.maxTextureSize || 2048;
    // 2048 cells a side (~4 cm) on a desktop, 1024 on the low tier and on touch devices (a quarter of the memory)
    let small = this.ctx.quality === 'low';
    try { small = small || matchMedia('(pointer: coarse)').matches; } catch (e) { /* no page */ }
    const S = Math.min(max, small ? 1024 : 2048), cell = 2 * half / S;
    // one camera for both passes: looking straight up from under the lot (right = +X, up = +Z)
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0, 40);
    cam.position.set(c.x, -12, c.z);
    cam.up.set(0, 0, 1);
    cam.lookAt(c.x, 0, c.z);
    cam.updateMatrixWorld(true);
    const PV = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);

    const opts = { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false };
    const rtG = new THREE.WebGLRenderTarget(S, S, opts), rtC = new THREE.WebGLRenderTarget(S, S, opts);
    const matG = new THREE.ShaderMaterial({ vertexShader: HEIGHT_VERT, fragmentShader: GROUND_FRAG, side: THREE.DoubleSide });
    const matC = new THREE.ShaderMaterial({ vertexShader: HEIGHT_VERT, fragmentShader: CEIL_FRAG, side: THREE.DoubleSide,
      uniforms: { tGround: { value: rtG.texture }, uSize: { value: new THREE.Vector2(S, S) } }, extensions: { derivatives: true } });

    const keep = { rt: renderer.getRenderTarget(), over: scene.overrideMaterial, col: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha(),
      auto: renderer.autoClear, vis: meshes.map((o) => o.visible), tm: renderer.toneMapping, shadow: renderer.shadowMap.needsUpdate };
    renderer.shadowMap.needsUpdate = false;      // (the shadow maps are not redrawn with half the scene hidden)
    const show = (fn) => meshes.forEach((o, i) => { o.visible = keep.vis[i] && !skip(o) && fn(o); });
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = true;
    const pxC = new Uint8Array(S * S * 4);
    try {
      // (a) the ground's height: the HIGHEST ground surface per cell -- the same camera with its depth turned round
      const P = cam.projectionMatrix.elements;
      P[10] = -P[10]; P[14] = -P[14];
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      show(isGround);
      scene.overrideMaterial = matG;
      renderer.setRenderTarget(rtG);
      renderer.setClearColor(new THREE.Color((0 - Y_MIN) / Y_RANGE, 0, 0), 1);      // no ground mesh: level 0
      renderer.clear();
      renderer.render(scene, cam);
      P[10] = -P[10]; P[14] = -P[14];
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      // (b) the lowest surface well above it
      show(() => true);
      scene.overrideMaterial = matC;
      renderer.setRenderTarget(rtC);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.readRenderTargetPixels(rtC, 0, 0, S, S, pxC);
    } finally {
      scene.overrideMaterial = keep.over;
      meshes.forEach((o, i) => { o.visible = keep.vis[i]; });
      renderer.setRenderTarget(keep.rt);
      renderer.setClearColor(keep.col, keep.a);
      renderer.autoClear = keep.auto;
      renderer.toneMapping = keep.tm;
      renderer.shadowMap.needsUpdate = keep.shadow;
      rtG.dispose(); rtC.dispose(); matG.dispose(); matC.dispose();
    }

    // distance to the nearest open cell (two-pass chamfer 3-4, in cells), ceiling heights spread one step into the open
    const N = S * S, d = new Float32Array(N), INF = 1e9;
    let covered = 0;
    for (let i = 0; i < N; i++) { const cv = pxC[i * 4 + 3] > 127; d[i] = cv ? INF : 0; if (cv) covered++; }
    const a = 1, dg = 1.4142;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        if (d[i] === 0) continue;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + a);
        if (y > 0) { v = Math.min(v, d[i - S] + a); if (x > 0) v = Math.min(v, d[i - S - 1] + dg); if (x < S - 1) v = Math.min(v, d[i - S + 1] + dg); }
        d[i] = v;
      }
    }
    for (let y = S - 1; y >= 0; y--) {
      for (let x = S - 1; x >= 0; x--) {
        const i = y * S + x;
        if (d[i] === 0) continue;
        let v = d[i];
        if (x < S - 1) v = Math.min(v, d[i + 1] + a);
        if (y < S - 1) { v = Math.min(v, d[i + S] + a); if (x < S - 1) v = Math.min(v, d[i + S + 1] + dg); if (x > 0) v = Math.min(v, d[i + S - 1] + dg); }
        d[i] = v;
      }
    }
    const out = new Uint8Array(N * 4);
    for (let i = 0; i < N; i++) {
      const o = i * 4;
      out[o] = pxC[o];
      out[o + 1] = Math.min(255, Math.round(Math.min(d[i], 1e6) * cell / D_MAX * 255));
      out[o + 3] = 255;
    }
    for (let pass = 0; pass < 2; pass++) {      // open cells beside a ceiling take its height: the bilinear lookup at the edge
      const src = pass ? out.slice() : out;
      for (let y = 1; y < S - 1; y++) {
        for (let x = 1; x < S - 1; x++) {
          const i = y * S + x;
          if (d[i] !== 0 || (pass && src[i * 4 + 2])) continue;
          let m = 0;
          for (const j of [i - 1, i + 1, i - S, i + S]) if (d[j] > 0 || (pass && src[j * 4 + 2])) m = Math.max(m, src[j * 4]);
          if (m) { out[i * 4] = m; out[i * 4 + 2] = 1; }
        }
      }
    }
    const tex = new THREE.DataTexture(out, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    if (this.U.uCovMap.value) this.U.uCovMap.value.dispose();
    this.U.uCovMap.value = tex;
    this.U.uCovPV.value.copy(PV);
    this.U.uCovK.value.x = 1;
    this.info = { size: S, cell, half, covered: covered / N, ms: Math.round(performance.now() - t0) };
    if (this.ctx.changed) this.ctx.changed();
  }
}
