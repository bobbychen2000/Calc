// Stage: renderer, sky, sun + shadows, image-based light, cameras.
// World (model) axes: x right along the street, y into the lot, z up.  three axes: X = x, Y = z, Z = -y.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SkyDome, skyRadiance, groundRadiance } from './sky.js';
import { Picture, TONE_GLSL, CANOPY_LEAF } from './picture.js';

export const toGL = (p) => new THREE.Vector3(p[0], p[2], -p[1]);

// Tone mapping: the Khronos "PBR Neutral" curve (base colours pass ~1:1 up to the shoulder) with two changes for the
// shade (picture.js TONE_GLSL): the black offset is 0.02 (Khronos 0.04: a lifted toe), and the toe may not
// raise a dark colour's saturation by much -- it subtracts the same amount from every channel, which turned a
// shaded soil strip (a dark, slightly blue colour) navy-black; the photographs' deep shade is a dark neutral brown.
// three r160 has no built-in for it: it goes in as the custom tone-mapping function.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  TONE_GLSL + '\nvec3 CustomToneMapping( vec3 color ) { return houseTone( color * toneMappingExposure ); }');

// The image-based DIFFUSE light is split into the SKY's part and the GROUND's (uSkyGround x the lower half of the
// cosine lobe: what the lower hemisphere sends an upright face, sky.js groundRadiance, never more than there is), per
// channel:
// - picture.js replaces the share uSkyShare of the sky's part by shadowed sky samples while it refines a still (it took
//   one mean sky colour away, which on an up-facing surface exceeded the zenith's bluer light in red: shaded paving
//   went navy).  uSkyOff (the mean sky irradiance x the share) stays for looks/cover.js; both are zero between passes.
// - the CANOPY map (Stage.buildCanopy: how much of the sky a point sees past the tree crowns, at the ground, 1.2 m and
//   4 m over it, and the height of the ground / roof below) scales the sky's part by that visibility and the ground's by
//   how shaded the ground there is: the shade under a tree in a plain frame is the sky the crown hides, not only the
//   sun (the checker read the ground under the trees and the umbrella at 2x the photos' shade/sun).  Specular x 0.3 ..
//   1 likewise.  Off (uCanK.x 0) for materials the picture hook does not reach and for the crowns' own leaves.
THREE.ShaderChunk.envmap_physical_pars_fragment = `uniform vec3 uSkyOff;
uniform vec3 uSkyGround;
uniform float uSkyShare;
uniform sampler2D uCanMap;      // r sky seen at the ground (up-facing), g at 1.2 m (upright), b at 4 m, a ground height
uniform vec4 uCanXf;            // map: x (three) of its first column, z (three) of its first row, 1 / width (m), 0
uniform vec4 uCanK;             // on, the ground's light under a full crown, lowest height, height range (three y)
float canV = 1.0;
uniform sampler2D uBncMap;      // the ground's light (Stage.buildBounce): rgb its radiance / uBncK.y (mipmapped), a its height
uniform vec4 uBncXf;            // map: x (three) of its first column, z (three) of its first row, 1 / width (m), cell (m)
uniform vec4 uBncK;             // on, radiance scale, lowest height, height range (three y)
vec3 bncAt( vec2 q, float lod ) {
  vec2 uv = vec2( q.x - uBncXf.x, uBncXf.y - q.y ) * uBncXf.z;
  #if __VERSION__ >= 300
  return textureLod( uBncMap, uv, lod ).rgb;
  #else
  return texture2D( uBncMap, uv ).rgb;
  #endif
}
` + THREE.ShaderChunk.envmap_physical_pars_fragment;
THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace(
  'iblIrradiance += getIBLIrradiance( geometryNormal );',
  `{
      vec3 iblAll = getIBLIrradiance( geometryNormal );
      vec3 iblWn = inverseTransformDirection( geometryNormal, viewMatrix );
      vec3 iblGnd = min( iblAll, uSkyGround * envMapIntensity * ( 0.5 - 0.5 * iblWn.y ) );
      vec3 iblSky = iblAll - iblGnd;
      float canG = 1.0;
      if ( uCanK.x > 0.5 ) {
        vec3 canP = cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz;
        float canSide = 1.0 - abs( iblWn.y );
        vec2 canH = length( iblWn.xz ) > 1e-3 ? normalize( iblWn.xz ) : vec2( 0.0 );
        vec2 canQ = canP.xz + canH * ( 0.6 * canSide );           // an upright face reads the cell in front of it
        vec2 canUv = vec2( canQ.x - uCanXf.x, uCanXf.y - canQ.y ) * uCanXf.z;
        if ( canUv.x > 0.0 && canUv.x < 1.0 && canUv.y > 0.0 && canUv.y < 1.0 ) {
          vec4 canT = texture2D( uCanMap, canUv );
          float canDz = canP.y - ( uCanK.z + canT.a * uCanK.w );     // height over the ground / roof there
          float canUp = mix( canT.r, canT.b, smoothstep( 0.5, 4.0, canDz ) );
          float canWall = mix( canT.g, canT.b, clamp( ( canDz - 1.2 ) / 2.8, 0.0, 1.0 ) );
          float canN = max( iblWn.y, 0.0 );
          canV = mix( canWall, canUp, canN * canN );
          canG = uCanK.y + ( 1.0 - uCanK.y ) * canT.r;
        }
      }
      iblIrradiance += iblGnd * canG + iblSky * ( 1.0 - uSkyShare ) * canV;
    }`).replace(
  'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );',
  'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * mix( 1.0, canV, 0.7 );');

// The GROUND'S BOUNCE on faces that look down (porch ceilings, soffits, the undersides of beams, roof overhangs and
// table tops): the lighting copy's lower hemisphere is one ground for the whole lot -- the sunlit garden toward the
// horizon, a dark nadir (the shaded ground at the foot of a wall: what an upright face in open shade sees, calibrated
// there) -- so a ceiling, which sees the nadir, read near black (p23's porch ceiling 8-28 against the photo's 206).  A
// real porch ceiling is lit by the ground and deck beyond the roof's edge.  Stage.buildBounce draws that ground from
// above (its own light: sun x its shadows + the sky it sees, x a typical albedo per material) into a mipmapped plan map;
// a face looking down at height H over the ground gathers it by the form factor of a level disc, r^2 / (r^2 + H^2):
// half of it within r = H straight below (the shaded deck under a porch), 0.36 out to 2.5 H, 0.14 beyond (the sunlit
// ground past the roof's edge) -- and that REPLACES the image-based light's ground part as the face turns down (upright
// faces keep the calibrated copy).  It is applied after looks/cover.js (its ceiling factor no longer acts on those
// faces: the map knows how deep under the roof a ceiling is).  Off where the picture hook does not reach (uBncK.x 0).
THREE.ShaderChunk.lights_fragment_end = `#if defined( STANDARD ) && defined( RE_IndirectSpecular ) && defined( USE_ENVMAP )
  if ( uBncK.x > 0.5 ) {
    vec3 bnWn = inverseTransformDirection( geometryNormal, viewMatrix );
    float bnD = smoothstep( 0.2, 0.8, - bnWn.y );
    if ( bnD > 0.0 ) {
      vec3 bnP = cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz;
      vec2 bnUv = vec2( bnP.x - uBncXf.x, uBncXf.y - bnP.z ) * uBncXf.z;
      if ( bnUv.x > 0.0 && bnUv.x < 1.0 && bnUv.y > 0.0 && bnUv.y < 1.0 ) {
        #if __VERSION__ >= 300
        float bnG = uBncK.z + textureLod( uBncMap, bnUv, 0.0 ).a * uBncK.w;
        #else
        float bnG = uBncK.z + texture2D( uBncMap, bnUv ).a * uBncK.w;
        #endif
        float bnH = clamp( bnP.y - bnG, 0.25, 30.0 );
        float bnL = log2( bnH / uBncXf.w );
        vec3 bnS0 = bncAt( bnP.xz, bnL + 0.2 ), bnS1 = vec3( 0.0 ), bnS2 = vec3( 0.0 );
        for ( int i = 0; i < 6; i ++ ) {
          float a = float( i ) * 1.0472;
          vec2 d1 = vec2( cos( a ), sin( a ) ), d2 = vec2( cos( a + 0.5236 ), sin( a + 0.5236 ) );
          bnS1 += bncAt( bnP.xz + d1 * ( 1.7 * bnH ), bnL + 0.7 );
          bnS2 += bncAt( bnP.xz + d2 * ( 4.2 * bnH ), bnL + 2.2 );
        }
        vec3 bnIrr = PI * uBncK.y * ( 0.5 * bnS0 + ( 0.362 / 6.0 ) * bnS1 + ( 0.138 / 6.0 ) * bnS2 );
        iblIrradiance = mix( iblIrradiance, bnIrr * ( 0.5 - 0.5 * bnWn.y ) * envMapIntensity, bnD );
      }
    }
  }
#endif
` + THREE.ShaderChunk.lights_fragment_end;

// the canopy map's crowns (and the trunks under them, the patio umbrella); the leaves themselves and the umbrella are not
// darkened by it (they are the cover)
export const CANOPY = /^(pl_leaf|pl_blossom|pl_bark|pl_rose|bark$|foliage|yard_vine|yard_umbrella)/;
export { CANOPY_LEAF };
// tau: the sky a crown lets through where a ray crosses it; open: crowns that let more through -- the weeping birches'
// hanging strands by the entry (p01 / hero: the walk in their shade reads as bright as the open shade by the rear
// patio, 0.13 / 0.14 of the sunlit flagstone against 0.115; at 0.15 the walk under them came out 0.62-0.72x the photos)
// minH: plants lower than this over their own ground are not canopy (the bed plants along the front walk had hidden
// its low sky as if they were crowns: hero's walk V 0.69, now 0.8x)
const CAN = { yMin: -5, yRange: 45, tau: 0.15, ground: 0.3, reach: 45, minH: 1.2,
  open: [[/^pl_leaf_card_birch/, 0.5], [/^pl_bark_white/, 0.5]] };
const canTau = (n) => { for (const [re, t] of CAN.open) if (re.test(n)) return t; return CAN.tau; };
const CAN_VERT = /* glsl */`varying float vY;
void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }`;
const CAN_FRAG = /* glsl */`varying float vY;
uniform float uTau;
void main() { float h = clamp( ( vY - ( ${CAN.yMin.toFixed(1)} ) ) / ${CAN.yRange.toFixed(1)}, 0.0, 1.0 ) * 255.0;
  gl_FragColor = vec4( floor( h ) / 255.0, fract( h ), uTau, 1.0 ); }`;

// Light, calibrated on the sunny photographs and video frames through their registered cameras (out/tmp/light):
//   sun      the sun's intensity (three's units: a surface facing it gets sun / pi x albedo)
//   env      the image-based light's gain (sky.js light copy)
//   levelEl  the exposure keeps G -- what a level sunlit surface receives, sun / pi sin el + the sky, ~1.28 at 45 deg --
//            whatever the sun's height (levelK: the share of that correction), as a photographer exposes each view:
//            sunlit flagstone ~0.55 display (p01 0.48-0.71), sunlit white facing the sun ~245.
// The hierarchy that follows, matched on SAME-SURFACE ratios in the photos (display-referred, out/tmp/light/final.py):
// the sky on level ground ~0.15 G (flagstone in the porch shadow 0.11-0.15 of sunlit flagstone, p01 0.12), an upright
// face in open shade ~0.14 G (the eave band on a sunlit shingle wall 0.13 of the wall, video 0.11-0.13), a face lit at
// cos 0.36 ~4x the same face in its shade.  Porch interiors and soffits take less still (looks/cover.js).  The listing
// photos' grade lifts large shaded areas (a shaded grey shingle wall reads 0.14 there, as bright as it could be only at
// albedo ~0.8 under this light): that is not copied -- the hierarchy is the light's, the albedos the looks'.
export const LOOK = {
  day: { exposure: 1.0, sun: 5.3, sunColor: 0xfff5e8, env: 0.95, levelEl: 45, levelK: 0.7 },
  // dusk: its glow stands in one fixed direction (az: the looks' dusk was tuned with the old sun 345 + 95), not the
  // chosen view's sun turned by 95 deg (every view had its own dusk)
  dusk: { exposure: 1.0, sun: 0.45, sunColor: 0xffc4a4, env: 1.45, az: 80 },
  shadow: { size: 4096, half: 34, near: 1, far: 220, bias: -0.00025, normalBias: 0.035, radius: 2.5 },
  // phones: a quarter of the shadow map's memory (34 MB instead of 134); texels 3.3 cm instead of 1.7, so twice the bias
  shadowPhone: { size: 2048, normalBias: 0.07 },
  // Views looking toward the sun's side of the sky open up a little, as the photographs of a facade in open shade do
  // (p01 / hero: x1.12).  The named views' own suns light the faces they show, so it hardly acts there.
  backlit: 0.25,
};

export class Stage {
  // opts.phone: the lighter tier for phones (shadow map size)
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.phone = !!opts.phone;
    // no stencil and no preserved drawing buffer: nothing uses them, and on a phone they cost memory and bandwidth
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: false, preserveDrawingBuffer: false,
      powerPreference: 'high-performance' });
    if (!r.getContext()) throw new Error('WebGL is not available');
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.CustomToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    // the shadows only change when the light, the casters or the materials change (applyLight, main.js applyMode,
    // picture passes, a context restore): they are not redrawn on every frame
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 2000);
    this.camera.position.set(-18, 9, 26);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.497;
    this.controls.minDistance = 2;
    this.controls.maxDistance = 220;
    this.controls.addEventListener('change', () => {
      const off = this.fixed && this.fixed.full;
      this.fixed = null;
      if (off) this.resize();                          // leave the photograph's off-centre window
      this.needs = true;
    });
    this.controls.addEventListener('start', () => { this.design = null; });   // the user moves: resizes keep their camera

    this.sky = new SkyDome();
    this.scene.add(this.sky.mesh);
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    const s = opts.phone ? { ...LOOK.shadow, ...LOOK.shadowPhone } : LOOK.shadow;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(s.size, s.size);
    Object.assign(this.sun.shadow.camera, { left: -s.half, right: s.half, top: s.half, bottom: -s.half, near: s.near, far: s.far });
    this.sun.shadow.bias = s.bias;
    this.sun.shadow.normalBias = s.normalBias;
    this.sun.shadow.radius = s.radius;
    this.scene.add(this.sun, this.sun.target);
    this.pmrem = new THREE.PMREMGenerator(r);
    this.time = 'day';
    this.sunDir = { az: 200, el: 42 };      // azimuth clockwise from +y (into the lot) seen from above, elevation, degrees
    this.centre = new THREE.Vector3(0, 0, 0);
    this.needs = true;
    this.fixed = null;                      // a photo-matched camera pins the aspect
    // the canopy map's uniforms (buildCanopy), shared by every material the picture hook reaches
    const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1);
    blank.needsUpdate = true;
    this.canU = { uCanMap: { value: blank }, uCanXf: { value: new THREE.Vector4(0, 0, 1, 0) },
      uCanK: { value: new THREE.Vector4(0, CAN.ground, CAN.yMin, CAN.yRange) } };
    this.canOff = { uCanMap: { value: blank }, uCanXf: { value: new THREE.Vector4(0, 0, 1, 0) },
      uCanK: { value: new THREE.Vector4(0, 1, 0, 1) } };
    this.picture = new Picture(this);
    this.refine = false;                    // progressive refinement of stills (main.js turns it on)
    this.skyMean = new THREE.Color(0, 0, 0);
    this.skyGround = new THREE.Color(0, 0, 0);
    this.eUp = 0;                           // the sky's irradiance / pi on a level surface (luminance), for the level
    this.levelExp = 1;                      // exposure factor for the sun's height (placeSun)
    this.sunAnim = null;                    // a sun swept between two views' times of day
    window.addEventListener('resize', () => this.resize());
    // iOS may take the GPU back (memory pressure, the app in the background): three re-creates its own resources on
    // restore (its listeners were added first), the image-based light is a render target and is baked again here
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      if (this.onLost) this.onLost();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = null;
      this.applyLight();
      if (this.onRestored) this.onRestored();
    });
    this.resize();
  }

  // the shadow maps are drawn again on the next frame
  shadowsChanged() { this.renderer.shadowMap.needsUpdate = true; this.needs = true; }

  setCentre(p) {
    this.centre.copy(p);
    this.controls.target.copy(p);
    this.applyLight();
  }

  // ms > 0: swept there (the shortest way round in azimuth) with the shadows following; the image-based light, whose
  // sun glow moves with it, is rebuilt once at the end
  setSun(az, el, ms = 0) {
    const to = this.sunAnim ? this.sunAnim.to : this.sunDir;
    const daz = ((az - to.az) % 360 + 540) % 360 - 180;
    if (Math.abs(daz) < 1e-3 && Math.abs(el - to.el) < 1e-3) return;
    if (ms > 0 && this.time === 'day' && this.envRT) {
      const from = { ...this.sunDir }, dz = ((az - from.az) % 360 + 540) % 360 - 180;
      this.sunAnim = { from, daz: dz, del: el - from.el, to: { az, el }, t0: performance.now(), ms };
      this.needs = true;
      return;
    }
    this.sunAnim = null;
    this.sunDir = { az, el };
    this.applyLight();
  }

  setTime(t) { this.time = t; this.applyLight(); }

  // the sun's light, its direction in the dome, and the exposure that goes with its height; returns the sun's
  // direction (three axes)
  placeSun() {
    const L = LOOK[this.time];
    const el = THREE.MathUtils.degToRad(this.time === 'dusk' ? 1.5 : this.sunDir.el);
    const az = THREE.MathUtils.degToRad(this.time === 'dusk' ? L.az : this.sunDir.az);
    // unit vector toward the sun in model axes, then three axes
    const d = toGL([Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)]);
    // at dusk the "sun" light is the bright part of the sky, well above the horizon
    const lit = this.time === 'dusk' ? toGL([Math.sin(az) * 0.94, Math.cos(az) * 0.94, 0.34]).normalize() : d;
    this.sun.position.copy(this.centre).addScaledVector(lit, 120);
    this.sun.target.position.copy(this.centre);
    this.sun.color.set(L.sunColor);
    this.sun.intensity = L.sun;
    // A camera exposes for the light on the scene: a level sunlit surface keeps its value whatever the sun's height,
    // in part (levelK) -- a high summer sun still reads a little brighter than a low one.
    this.levelExp = 1;
    if (L.levelEl && this.eUp > 0) {
      const c = this.sun.color, lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
      const G = (e) => L.sun * lum / Math.PI * Math.sin(THREE.MathUtils.degToRad(Math.max(e, 3))) + this.eUp;
      this.levelExp = Math.pow(G(L.levelEl) / G(this.sunDir.el), L.levelK);
    }
    this.renderer.toneMappingExposure = L.exposure * this.levelExp;
    return d;
  }

  applyLight() {
    const L = LOOK[this.time];
    // the lighting sky's upper hemisphere: its mean radiance (picture.js, looks/cover.js) and its irradiance on a
    // level surface (cosine-weighted samples); its ground, as the environment map holds it (picture.js)
    this.skyMean.setRGB(0, 0, 0);
    let eUp = 0;
    for (let i = 0; i < 64; i++) {
      const a = i * 2.399963, u = (i + 0.5) / 64;
      let y = u, c = Math.sqrt(1 - y * y);
      this.skyMean.add(skyRadiance(this.time, new THREE.Vector3(c * Math.cos(a), y, c * Math.sin(a)), L.env));
      y = Math.sqrt(1 - u); c = Math.sqrt(u);
      const r = skyRadiance(this.time, new THREE.Vector3(c * Math.cos(a), y, c * Math.sin(a)), L.env);
      eUp += 0.2126 * r.r + 0.7152 * r.g + 0.0722 * r.b;
    }
    this.skyMean.multiplyScalar(1 / 64);
    this.eUp = eUp / 64;                   // as an albedo multiplier (irradiance / pi), like the sun's term below
    this.skyGround.copy(groundRadiance(this.time, L.env)).multiplyScalar(Math.PI);
    this.picture.skyGround.value.copy(this.skyGround);      // always: the canopy term splits sky and ground every frame
    const d = this.placeSun();
    this.sky.set(this.time, d);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.sky.environment(this.pmrem, this.time, d, L.env);
    this.scene.environment = this.envRT.texture;
    this.picture.reset();
    this.shadowsChanged();
    this.envGain = L.env;                // the image-based light is this much brighter than the sky looks: mirror-like
                                         // materials (glass, water) divide their envMapIntensity by it (stage.envGain)
    this.needs = true;
  }

  // photo-matched camera: {w, h, f, R (world->camera rows: right, down, forward), C}
  setPhotoCamera(cam) {
    const R = cam.R, right = toGL(R[0]), down = toGL(R[1]), fwd = toGL(R[2]);
    const m = new THREE.Matrix4().makeBasis(right, down.clone().negate(), fwd.clone().negate());
    this.camera.quaternion.setFromRotationMatrix(m);
    this.camera.position.copy(toGL(cam.C));
    // an off-centre principal point (keystone-corrected photographs, fitted level): the photograph is a window of a
    // larger centred frame [full w, full h, x0, y0, w, h]
    const cx = cam.cx ?? cam.w / 2, cy = cam.cy ?? cam.h / 2;
    let full = null, fh = cam.h;
    if (Math.abs(cx - cam.w / 2) > 0.5 || Math.abs(cy - cam.h / 2) > 0.5) {
      const W = 2 * Math.max(cx, cam.w - cx), H = 2 * Math.max(cy, cam.h - cy);
      full = [W, H, W / 2 - cx, H / 2 - cy, cam.w, cam.h];
      fh = H;
    }
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(fh / 2 / cam.f));
    this.fixed = { aspect: cam.w / cam.h, full };
    this.design = null;
    this.controls.target.copy(this.camera.position).addScaledVector(fwd, 15);
    this.resize();
  }

  // A named view is composed for a landscape screen (opts.aspect, 16:9).  On a narrower screen it keeps most of its
  // width: 'dolly' views (from outside the lot or above it) step back along their line of sight, 'fov' views (eye level
  // inside the lot, where stepping back would put a fence in front of the lens) widen the lens up to 74 deg instead.
  setOrbit(pos, target, fov = 40, opts = {}) {
    this.fixed = null;
    this.design = { pos: toGL(pos), target: toGL(target), fov, fit: opts.fit || 'fov', aspect: opts.aspect || 16 / 9 };
    this.resize();
  }

  frameDesign(a) {
    const d = this.design, rad = THREE.MathUtils.degToRad;
    let fov = d.fov;
    const pos = d.pos.clone();
    if (a < d.aspect) {
      const cover = a < 1 ? 0.8 : 1;                              // portrait: 80 % of the composed width
      let tv = Math.tan(rad(d.fov / 2)) * d.aspect * cover / a;   // tan(half vertical fov) that shows it
      const tvMax = Math.tan(rad(d.fit === 'dolly' ? d.fov / 2 + 6 : 37));
      if (d.fit === 'dolly' && tv > tvMax) pos.sub(d.target).multiplyScalar(tv / tvMax).add(d.target);
      tv = Math.min(tv, tvMax);
      fov = THREE.MathUtils.radToDeg(2 * Math.atan(tv));
    }
    this.camera.position.copy(pos);
    this.controls.target.copy(d.target);
    this.camera.fov = fov;
    this.camera.lookAt(d.target);
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    if (this.design && !this.fixed) this.frameDesign(w / h);
    const full = this.fixed && this.fixed.full;
    this.camera.userData.baseView = full || null;
    if (full) {
      this.camera.aspect = full[0] / full[1];
      this.camera.setViewOffset(...full);              // updates the projection
    } else {
      if (this.camera.view) this.camera.clearViewOffset();
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.needs = true;
  }

  skyRadiance(d) { return skyRadiance(this.time, d, LOOK[this.time].env); }

  // (tests) the canopy map at a model point [x, y]: sky seen at 0.3 m (up), 1.2 m and 4 m (upright), ground height
  canopyAt(p) {
    const D = this.canopyData;
    if (!D) return null;
    const u = (p[0] - D.x0) * D.k, v = (D.z0 + p[1]) * D.k;
    if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return null;
    const i = (Math.floor(v * D.S) * D.S + Math.floor(u * D.S)) * 4, o = D.out;
    return { up: o[i] / 255, side: o[i + 1] / 255, side4: o[i + 2] / 255, z0: CAN.yMin + o[i + 3] / 255 * CAN.yRange };
  }

  // The canopy map: the plan of the lot from straight above in cells of ~0.4 m -- the crowns' top and bottom heights
  // and the highest other surface (ground, roof) -- then, on the CPU, for every cell and three heights over that
  // surface (0.3, 1.2, 4 m) the share of the sky the crowns leave: 12 azimuths marched out to 45 m, an elevation band
  // hidden where a crown stands between its bottom and top; a crown lets its tau of the light through (gaps: CAN.tau,
  // the open birches CAN.open; plants under CAN.minH over their own ground are no crowns).  Weighted as
  // an up-facing face (sin^2 bands) at 0.3 m, as an upright one (cos^2) at 1.2 and 4 m.  Drawn once after the load
  // (~1-3 s); the sun does not enter.  The materials read it through the picture hook (the ShaderChunk patch above).
  async buildCanopy(opts = {}) {
    const t0 = performance.now(), r = this.renderer, scene = this.scene;
    const meshes = [], box = new THREE.Box3(), b = new THREE.Box3(), sz = new THREE.Vector3();
    let any = false;
    scene.traverse((o) => {
      if (!o.isMesh) return;
      meshes.push(o);
      const n = o.userData.matName;
      if (!n || !o.visible || !CANOPY.test(n)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      b.getSize(sz);
      if (sz.x < 200 && sz.z < 200) { box.union(b); any = true; }
    });
    if (!any) return null;
    const c = box.getCenter(new THREE.Vector3());
    box.getSize(sz);
    const half = Math.min(62, Math.max(sz.x, sz.z) / 2 + 4), S = opts.size || (this.phone ? 256 : 320), cell = 2 * half / S;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 140);
    cam.position.set(c.x, 100, c.z);
    cam.up.set(0, 0, -1);
    cam.lookAt(c.x, 0, c.z);
    cam.updateMatrixWorld(true);
    const rt = new THREE.WebGLRenderTarget(S, S, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      generateMipmaps: false });
    const mat = new THREE.ShaderMaterial({ vertexShader: CAN_VERT, fragmentShader: CAN_FRAG, side: THREE.DoubleSide,
      uniforms: { uTau: { value: CAN.tau } } });
    // each crown writes its own transmission (B) while the override material draws it
    const setTau = function () { mat.uniforms.uTau.value = this.userData.canTau; mat.uniformsNeedUpdate = true; };
    const obr = meshes.map((o) => o.onBeforeRender);
    const keep = { rt: r.getRenderTarget(), over: scene.overrideMaterial, col: r.getClearColor(new THREE.Color()), a: r.getClearAlpha(),
      auto: r.autoClear, vis: meshes.map((o) => o.visible), tm: r.toneMapping, shadow: r.shadowMap.needsUpdate };
    meshes.forEach((o) => { o.userData.canTau = o.userData.matName ? canTau(o.userData.matName) : CAN.tau; o.onBeforeRender = setTau; });
    const px = [new Uint8Array(S * S * 4), new Uint8Array(S * S * 4), new Uint8Array(S * S * 4)];
    const P = cam.projectionMatrix.elements;
    try {
      r.shadowMap.needsUpdate = false;
      r.toneMapping = THREE.NoToneMapping;
      r.autoClear = true;
      scene.overrideMaterial = mat;
      r.setRenderTarget(rt);
      r.setClearColor(0x000000, 0);
      const pass = (fn, flip, out) => {
        meshes.forEach((o, i) => { o.visible = keep.vis[i] && !!o.userData.matName && fn(o.userData.matName); });
        if (flip) { P[10] = -P[10]; P[14] = -P[14]; }
        cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        r.clear();
        r.render(scene, cam);
        if (flip) { P[10] = -P[10]; P[14] = -P[14]; }
        r.readRenderTargetPixels(rt, 0, 0, S, S, out);
      };
      const crown = (n) => CANOPY.test(n), other = (n) => !CANOPY.test(n) && !/^(pl_far|pl_nb_)/.test(n);
      pass(crown, false, px[0]);            // the crowns' tops (the highest surface)
      pass(crown, true, px[1]);             // ... and bottoms (the lowest: the depth test turned round)
      pass(other, false, px[2]);            // the ground, roofs, walls' tops
    } finally {
      scene.overrideMaterial = keep.over;
      meshes.forEach((o, i) => { o.visible = keep.vis[i]; o.onBeforeRender = obr[i]; });
      r.setRenderTarget(keep.rt);
      r.setClearColor(keep.col, keep.a);
      r.autoClear = keep.auto;
      r.toneMapping = keep.tm;
      r.shadowMap.needsUpdate = keep.shadow;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      rt.dispose(); mat.dispose();
    }
    const N = S * S, NaN_ = -1e9;
    const dec = (p, i) => (p[i * 4 + 3] > 127 ? CAN.yMin + (p[i * 4] + p[i * 4 + 1] / 255) / 255 * CAN.yRange : NaN_);
    const top = new Float32Array(N), bot = new Float32Array(N), gnd = new Float32Array(N), tau = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      top[i] = dec(px[0], i); bot[i] = dec(px[1], i);
      tau[i] = Math.min(px[0][i * 4 + 2], px[1][i * 4 + 3] > 127 ? px[1][i * 4 + 2] : 255) / 255;
      const g = dec(px[2], i);
      gnd[i] = g > NaN_ / 2 ? g : 0;
    }
    // elevation bins (degrees): their weights for an up-facing face (sin^2) and an upright one ((e + sin e cos e) / (pi/2))
    const E = [0, 4, 8, 13, 19, 26, 34, 44, 56, 70, 90].map((e) => e * Math.PI / 180), NB = E.length - 1;
    const wUp = [], wSide = [], tanC = [];
    const side = (e) => (e + Math.sin(e) * Math.cos(e)) / (Math.PI / 2);
    for (let k = 0; k < NB; k++) {
      wUp.push(Math.sin(E[k + 1]) ** 2 - Math.sin(E[k]) ** 2);
      wSide.push(side(E[k + 1]) - side(E[k]));
      tanC.push(Math.tan((E[k] + E[k + 1]) / 2));
    }
    const NA = 12, sDx = [], sDy = [], sR = [], sA = [0];
    for (let a = 0; a < NA; a++) {
      const ang = (a + 0.5) * 2 * Math.PI / NA;
      let last = -1;
      for (let rr = 0.35; rr <= CAN.reach; rr *= 1.2) {
        const dx = Math.round(rr * Math.cos(ang) / cell), dy = Math.round(rr * Math.sin(ang) / cell);
        const key = dx * 4096 + dy;
        if (key === last) continue;
        last = key;
        sDx.push(dx); sDy.push(dy); sR.push(Math.max(rr, cell * 0.5));
      }
      sA.push(sDx.length);
    }
    const H = [0.3, 1.2, 4.0], vis = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
    const blocked = new Float32Array(NB), tMin = Math.min(CAN.tau, ...CAN.open.map((o) => o[1])) + 1e-3;
    let tStart = performance.now();
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        for (let h = 0; h < 3; h++) {
          const zs = gnd[i] + H[h];
          let vu = 0, vs = 0;
          for (let a = 0; a < NA; a++) {
            blocked.fill(1);
            let nb = 0;
            for (let q = sA[a]; q < sA[a + 1]; q++) {
              const xx = x + sDx[q], yy = y + sDy[q], rr = sR[q];
              if (xx < 0 || yy < 0 || xx >= S || yy >= S) break;
              const j = yy * S + xx, tp = top[j];
              if (tp < -1e8 || tp <= zs || tp - gnd[j] < CAN.minH) continue;
              const lo = (bot[j] - zs) / rr, hi = (tp - zs) / rr;
              const tj = tau[j];      // a bin takes the densest crown it crosses (not the product: one crown spans cells)
              for (let k = 0; k < NB; k++) if (tj < blocked[k] && tanC[k] > lo && tanC[k] < hi) { blocked[k] = tj; if (tj <= tMin) nb++; }
              if (nb === NB) break;
            }
            for (let k = 0; k < NB; k++) {
              const f = blocked[k];
              vu += wUp[k] * f; vs += wSide[k] * f;
            }
          }
          vis[h][i] = (h === 0 ? vu : vs) / NA;
        }
      }
      if (performance.now() - tStart > 40) { await new Promise((res) => setTimeout(res, 0)); tStart = performance.now(); }
    }
    // a 3 x 3 blur (the march's steps are whole cells), then RGBA8
    const out = new Uint8Array(N * 4);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        for (let h = 0; h < 3; h++) {
          let s = 0, n = 0;
          for (let yy = Math.max(0, y - 1); yy <= Math.min(S - 1, y + 1); yy++)
            for (let xx = Math.max(0, x - 1); xx <= Math.min(S - 1, x + 1); xx++) { s += vis[h][yy * S + xx]; n++; }
          out[i * 4 + h] = Math.round(255 * s / n);
        }
        out[i * 4 + 3] = Math.round(255 * Math.min(Math.max((gnd[i] - CAN.yMin) / CAN.yRange, 0), 1));
      }
    }
    const tex = new THREE.DataTexture(out, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    const U = this.canU;
    if (U.uCanMap.value && U.uCanMap.value !== this.canOff.uCanMap.value) U.uCanMap.value.dispose();
    U.uCanMap.value = tex;
    // texture row 0 = the bottom of the image = the map's +z (three) edge; column 0 its -x edge
    U.uCanXf.value.set(c.x - half, c.z + half, 1 / (2 * half), 0);
    U.uCanK.value.x = opts.off ? 0 : 1;
    this.canopyData = { out, S, x0: c.x - half, z0: c.z + half, k: 1 / (2 * half), top, tau };
    let mean = 0, under = 0;
    for (let i = 0; i < N; i++) { mean += vis[0][i]; if (vis[0][i] < 0.6) under++; }
    this.canopyInfo = { size: S, cell, half, meanUp: mean / N, under: under / N, ms: Math.round(performance.now() - t0) };
    this.needs = true;
    return this.canopyInfo;
  }

  // one animation frame: a plain render when something changed, else refinement passes until the still converges
  // Exposure: the level for the sun's height (placeSun), opened up a little (LOOK.backlit) when the view looks toward
  // the sun's side of the sky at the shaded faces, as a photographer would.  It was 1.5x while one winter sun left
  // every showcase facade in shade; with the views' own suns that made the shade read as bright as the sun.  Steep
  // views (the aerial) are never opened.
  meter() {
    const L = LOOK[this.time];
    let k = 1;
    if (this.time === 'day' && this.sunDir && this.autoExposure !== false && LOOK.backlit) {
      const f = this.camera.getWorldDirection(new THREE.Vector3());
      const az = THREE.MathUtils.degToRad(this.sunDir.az);
      const sun = toGL([Math.sin(az), Math.cos(az), 0]);
      const flat = Math.hypot(f.x, f.z);
      const toward = flat > 1e-6 ? (f.x * sun.x + f.z * sun.z) / flat : 0;
      k = 1 + LOOK.backlit * THREE.MathUtils.smoothstep(toward, -0.15, 0.75) * THREE.MathUtils.smoothstep(flat, 0.35, 0.8);
    }
    this.renderer.toneMappingExposure = L.exposure * this.levelExp * k;
  }

  // a sun sweep in progress: move the light and the dome's sun, redraw the shadows; at the end the full light
  stepSun() {
    const a = this.sunAnim, t = Math.min(1, (performance.now() - a.t0) / a.ms), e = t * t * (3 - 2 * t);
    if (t >= 1) { this.sunAnim = null; this.sunDir = { ...a.to }; this.applyLight(); return; }
    this.sunDir = { az: ((a.from.az + a.daz * e) % 360 + 360) % 360, el: a.from.el + a.del * e };
    this.sky.setSunDir(this.placeSun());
    this.shadowsChanged();
  }

  frame() {
    if (this.lost) return;
    if (!this.fixed) this.controls.update();
    if (this.sunAnim) this.stepSun();
    if (this.needs) {
      this.needs = false;
      this.meter();
      this.picture.reset();
      if (this.refine) { this.picture.pass(); } else { this.renderer.render(this.scene, this.camera); }
      this.frames = (this.frames || 0) + 1;
    } else if (this.refine && !this.picture.done) {
      this.picture.pass();
    }
  }
}
