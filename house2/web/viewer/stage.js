// Stage: renderer, sky, sun + shadows, image-based light, cameras.
// World (model) axes: x right along the street, y into the lot, z up.  three axes: X = x, Y = z, Z = -y.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SkyDome, skyRadiance, groundRadiance } from './sky.js';
import { Picture, TONE_GLSL } from './picture.js';

export const toGL = (p) => new THREE.Vector3(p[0], p[2], -p[1]);

// Tone mapping: the Khronos "PBR Neutral" curve (base colours pass ~1:1 up to the shoulder) with two changes for the
// shade (picture.js TONE_GLSL): the black offset is 0.02 (Khronos 0.04: a lifted toe), and the toe may not
// raise a dark colour's saturation by much -- it subtracts the same amount from every channel, which turned a
// shaded soil strip (a dark, slightly blue colour) navy-black; the photographs' deep shade is a dark neutral brown.
// three r160 has no built-in for it: it goes in as the custom tone-mapping function.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  TONE_GLSL + '\nvec3 CustomToneMapping( vec3 color ) { return houseTone( color * toneMappingExposure ); }');

// picture.js replaces part of the sky's image-based DIFFUSE light by shadowed sky samples while it refines a still:
// the share uSkyShare of the light that comes from the SKY at this normal (the map's irradiance less the ground's part,
// uSkyGround x the lower half of the cosine lobe) is taken out, per channel -- never more than there is.  (It took one
// mean sky colour away, which on an up-facing surface exceeded the zenith's bluer light in red: shaded paving went
// navy.)  uSkyOff (the mean sky irradiance x the share) stays for looks/cover.js.  All three are zero unless a
// material is hooked and a refinement pass is running.
THREE.ShaderChunk.envmap_physical_pars_fragment = 'uniform vec3 uSkyOff;\nuniform vec3 uSkyGround;\nuniform float uSkyShare;\n' + THREE.ShaderChunk.envmap_physical_pars_fragment;
THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace(
  'iblIrradiance += getIBLIrradiance( geometryNormal );',
  `{
      vec3 iblAll = getIBLIrradiance( geometryNormal );
      if ( uSkyShare > 0.0 ) {
        float iblNy = inverseTransformDirection( geometryNormal, viewMatrix ).y;
        iblAll -= uSkyShare * max( iblAll - uSkyGround * envMapIntensity * ( 0.5 - 0.5 * iblNy ), vec3( 0.0 ) );
      }
      iblIrradiance += iblAll;
    }`);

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
  dusk: { exposure: 1.0, sun: 0.45, sunColor: 0xffc4a4, env: 1.45 },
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
    const az = THREE.MathUtils.degToRad(this.time === 'dusk' ? this.sunDir.az + 95 : this.sunDir.az);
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
