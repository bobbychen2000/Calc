// Stage: renderer, sky, sun + shadows, image-based light, cameras.
// World (model) axes: x right along the street, y into the lot, z up.  three axes: X = x, Y = z, Z = -y.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SkyDome, SKIES, skyRadiance, groundRadiance } from './sky.js';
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
uniform vec4 uIblSat;           // re-saturation - 1 of the diffuse sky part: facing up, upright, down; of the ground part
uniform sampler2D uCanMap;      // r sky seen at the ground (up-facing), g at 1.2 m (upright), b at 4 m, a ground height
uniform vec4 uCanXf;            // map: x (three) of its first column, z (three) of its first row, 1 / width (m), panels
uniform vec4 uCanK;             // on, the ground's light under a full crown, lowest height, height range (three y)
uniform float uCanLeaf;         // the share of the crowns' shade kept: 1 in leaf, CAN.leafless for the winter images
float canV = 1.0;
uniform sampler2D uBncMap;      // the ground's light (Stage.buildBounce): rgb sqrt(radiance / scale) (mipmapped), a its height
uniform vec4 uBncXf;            // map: x (three) of its first column, z (three) of its first row, 1 / width (m), cell (m)
uniform vec4 uBncK;             // on, radiance scale x gain, lowest height, height range (three y)
uniform vec2 uBncWall;          // x the ground's light given back to upright faces under a roof, y the far ring's weight
vec3 bnIblPre = vec3( 0.0 );    // the image-based irradiance before looks/cover.js, and its ground part
vec3 bnGndPre = vec3( 0.0 );
vec3 bncAt( vec2 q, float lod ) {      // (stored as the square root: the dark covered ground keeps its precision)
  vec2 uv = vec2( q.x - uBncXf.x, uBncXf.y - q.y ) * uBncXf.z;
  #if __VERSION__ >= 300
  vec3 c = textureLod( uBncMap, uv, lod ).rgb;
  #else
  vec3 c = texture2D( uBncMap, uv ).rgb;
  #endif
  return c * c;
}
` + THREE.ShaderChunk.envmap_physical_pars_fragment;
THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace(
  'iblIrradiance += getIBLIrradiance( geometryNormal );',
  `{
      vec3 iblAll = getIBLIrradiance( geometryNormal );
      vec3 iblWn = inverseTransformDirection( geometryNormal, viewMatrix );
      vec3 iblGnd = min( iblAll, uSkyGround * envMapIntensity * ( 0.5 - 0.5 * iblWn.y ) );
      vec3 iblSky = iblAll - iblGnd;
      {      // the diffuse light less grey than the map (sky.js diffSat): the low sky an upright face sees, the warm ground
        const vec3 iblLw = vec3( 0.2126, 0.7152, 0.0722 );
        float iblS = 1.0 + ( iblWn.y > 0.0 ? mix( uIblSat.y, uIblSat.x, iblWn.y ) : mix( uIblSat.y, uIblSat.z, - iblWn.y ) );
        float iblL = dot( iblSky, iblLw ), iblG = dot( iblGnd, iblLw );
        iblSky = max( vec3( iblL ) + ( iblSky - vec3( iblL ) ) * iblS, vec3( 0.0 ) );
        iblGnd = max( vec3( iblG ) + ( iblGnd - vec3( iblG ) ) * ( 1.0 + uIblSat.w ), vec3( 0.0 ) );
      }
      float canG = 1.0;
      if ( uCanK.x > 0.5 ) {
        vec3 canP = cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz;
        float canSide = 1.0 - abs( iblWn.y );
        vec2 canH = length( iblWn.xz ) > 1e-3 ? normalize( iblWn.xz ) : vec2( 0.0 );
        vec2 canQ = canP.xz + canH * ( 0.6 * canSide );           // an upright face reads the cell in front of it
        vec2 canUv = vec2( canQ.x - uCanXf.x, uCanXf.y - canQ.y ) * uCanXf.z;
        if ( canUv.x > 0.0 && canUv.x < 1.0 && canUv.y > 0.0 && canUv.y < 1.0 ) {
          float canPn = max( uCanXf.w, 1.0 );
          vec4 canT = texture2D( uCanMap, vec2( canUv.x / canPn, canUv.y ) );
          float canDz = canP.y - ( uCanK.z + canT.a * uCanK.w );     // height over the ground / roof there
          float canUp = mix( canT.r, canT.b, smoothstep( 0.5, 4.0, canDz ) );
          float canHk = clamp( ( canDz - 1.2 ) / 2.8, 0.0, 1.0 );
          float canWall = mix( canT.g, canT.b, canHk );
          if ( canPn > 2.5 && canSide > 0.02 ) {      // the half of the sky the face looks into (+x, +z, -x, -z panels)
            float canX = clamp( canUv.x, 0.002, 0.998 );
            vec4 canD1 = texture2D( uCanMap, vec2( ( 1.0 + canX ) / 3.0, canUv.y ) );
            vec4 canD4 = texture2D( uCanMap, vec2( ( 2.0 + canX ) / 3.0, canUv.y ) );
            vec4 canW = vec4( max( canH.x, 0.0 ), max( canH.y, 0.0 ), max( - canH.x, 0.0 ), max( - canH.y, 0.0 ) );
            canW /= max( canW.x + canW.y + canW.z + canW.w, 1e-3 );
            canWall = mix( dot( canD1, canW ), dot( canD4, canW ), canHk );
          }
          float canN = max( iblWn.y, 0.0 );
          canV = 1.0 - ( 1.0 - mix( canWall, canUp, canN * canN ) ) * uCanLeaf;
          canG = 1.0 - ( 1.0 - uCanK.y ) * ( 1.0 - canT.r ) * uCanLeaf;
        }
      }
      bnGndPre = iblGnd * canG;
      iblIrradiance += bnGndPre + iblSky * ( 1.0 - uSkyShare ) * canV;
      bnIblPre = iblIrradiance;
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
// ground past the roof's edge; BNC.far of it is taken) -- and that REPLACES the image-based light's ground part as the
// face turns down (upright faces keep the calibrated copy).  It is applied after looks/cover.js (its ceiling factor no
// longer acts on those faces: the map knows how deep under the roof a ceiling is).  Off where the picture hook does not
// reach (uBncK.x 0).
THREE.ShaderChunk.lights_fragment_end = `#if defined( STANDARD ) && defined( RE_IndirectSpecular ) && defined( USE_ENVMAP )
  if ( uBncK.x > 0.5 ) {
    vec3 bnWn = inverseTransformDirection( geometryNormal, viewMatrix );
    float bnD = smoothstep( 0.2, 0.8, - bnWn.y );
    // an UPRIGHT face under a roof: looks/cover.js scaled its whole image-based light by how much of the sky the roof
    // hides (kWall) -- but the roof hides the sky, not the ground in front of the face (the porch floor, the lawn
    // beyond): that part comes back (uBncWall of it: the floor under the roof is shadier than the open ground the
    // calibrated copy holds).  Faces in the open (cover 1) and up-facing ones (no ground part) are untouched.
    const vec3 bnLum = vec3( 0.2126, 0.7152, 0.0722 );
    float bnPre = dot( bnIblPre, bnLum ), bnPost = dot( iblIrradiance, bnLum );
    if ( bnPre > 1e-6 && bnPost < bnPre )
      iblIrradiance += bnGndPre * ( ( 1.0 - bnPost / bnPre ) * uBncWall.x * ( 1.0 - bnD ) );
    if ( bnD > 0.0 ) {
      vec3 bnP = cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz;
      vec2 bnUv = vec2( bnP.x - uBncXf.x, uBncXf.y - bnP.z ) * uBncXf.z;
      if ( bnUv.x > 0.0 && bnUv.x < 1.0 && bnUv.y > 0.0 && bnUv.y < 1.0 ) {
        #if __VERSION__ >= 300
        float bnG = uBncK.z + textureLod( uBncMap, bnUv, 0.0 ).a * uBncK.w;
        #else
        float bnG = uBncK.z + texture2D( uBncMap, bnUv ).a * uBncK.w;
        #endif
        // the map's surface above the point (the underside of a table, a bench, a beam, a coping lip: what the map shows
        // there is its own top) -- the image-based light stays
        bnD *= smoothstep( 0.02, 0.15, bnP.y - bnG );
        float bnH = clamp( bnP.y - bnG, 0.25, 30.0 );
        float bnL = log2( bnH / uBncXf.w );
        vec3 bnS0 = bncAt( bnP.xz, bnL + 0.2 ), bnS1 = vec3( 0.0 ), bnS2 = vec3( 0.0 );
        for ( int i = 0; i < 6; i ++ ) {
          float a = float( i ) * 1.0472;
          vec2 d1 = vec2( cos( a ), sin( a ) ), d2 = vec2( cos( a + 0.5236 ), sin( a + 0.5236 ) );
          bnS1 += bncAt( bnP.xz + d1 * ( 1.7 * bnH ), bnL + 0.7 );
          bnS2 += bncAt( bnP.xz + d2 * ( 4.2 * bnH ), bnL + 2.2 );
        }
        vec3 bnIrr = PI * uBncK.y * ( 0.5 * bnS0 + ( 0.362 / 6.0 ) * bnS1 + ( uBncWall.y / 6.0 ) * bnS2 );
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
// leafless: the share of the crowns' shade a WINTER image keeps (build.py SUNS leafless: p23 / p24 / p28 / p29 -- the
// birches, maples and crape myrtles bare, the oaks and redwoods in leaf): bare crowns pass ~0.6 instead of tau 0.15,
// (1 - 0.6) / (1 - 0.15) = 0.47 of the shade, ~half the crowns evergreen -> 0.6 (p24's fireplace face at 0.55x the photo
// under a maple the photo shows bare; with no canopy at all 1.06x)
const CAN = { yMin: -5, yRange: 45, tau: 0.15, ground: 0.3, reach: 45, minH: 1.2, leafless: 0.6,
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
  // (round 6: env 1.45 -> 0.9, sun 0.45 -> 0.35 -- judge r2: dusk had read only 29 % darker than the day; the lamps
  // below carry the scene's near light)
  dusk: { exposure: 1.0, sun: 0.35, sunColor: 0xffc4a4, env: 0.9, az: 80 },
  // dusk lamps: a shadowless PointLight on every fixture of these materials (connected pieces clustered within 0.8 m:
  // the GLB holds one mesh a part and material), shown at dusk only; [colour, candela, reach m, height offset m from the
  // piece's top (from its centre: 'c'), priority].  At most 10 on desktops, 5 on phones (the highest priority first,
  // then the nearest the house's centre): every lit fragment walks them all.
  lamps: {
    fx_lamp_glow: [0xffb868, 1.6, 6.0, 'c', 0],           // the arbor's hanging lanterns
    fx_can_glow: [0xffd6a4, 1.4, 5.0, -0.12, 1],          // porch ceiling cans (none built yet: picked up when they are)
    light_glow: [0xffd2a0, 0.5, 2.5, 0.02, 2],            // path-light heads
    light_fixture: [0xffd2a0, 0.5, 2.5, 0.06, 2],         // path lights without a glow head (skipped within 0.5 m of one)
    fx_step_glow: [0xffc98a, 0.25, 1.6, 'c', 3],
    pool_light: [0x9fe6ff, 0.3, 3.0, 'pool', 4],          // the pool's lenses: a faint cyan uplight at the water line
  },
  lampMax: 10, lampMaxPhone: 5,
  // overcast (build.py SUNS overcast: p23 / p24): no sun -- the whole light from the cloud deck (sky.js SKIES.overcast,
  // whose light scale sets the level: level open ground as bright as the photographs show it, which a photographer
  // exposes up), the sun's direction kept for the dome's faint brightening and the looks' form term; env as the day's
  // (mirror-like materials keep their 1 / envGain)
  overcast: { exposure: 1.0, sun: 0, sunColor: 0xf4f2ee, env: 0.95 },
  shadow: { size: 4096, half: 34, near: 1, far: 220, bias: -0.00025, normalBias: 0.035, radius: 2.5 },
  // phones: a quarter of the shadow map's memory (34 MB instead of 134); texels 3.3 cm instead of 1.7, so twice the bias
  shadowPhone: { size: 2048, normalBias: 0.07 },
  // Views looking toward the sun's side of the sky open up a little, as the photographs of a facade in open shade do
  // (p01 / hero: x1.12).  The named views' own suns light the faces they show, so it hardly acts there.
  backlit: 0.25,
};

// The ground's bounce (shader above, Stage.buildBounce): the map's radiance scale (8-bit square roots of L / scale),
// the gain for the light that goes on bouncing between a porch's floor, walls and ceiling and for what the one-bounce
// gather leaves out (the sunlit walls, the columns): at 1.0 the porch ceilings and soffits read 0.17 / 0.18 / 0.22 of
// the sunlit paving in hero / p01 / p21 against the photographs' 0.29 / 0.38 / 0.28 (through their cameras, the
// ceilings' pixels); 1.5 -> ~0.26 / 0.27 / 0.32 on the map with the eave-level pieces in it.  Without them (the
// per-triangle clip) the lit lobes they had drawn under every soffit are gone and the porch ceilings fell to 0.8x the
// photographs (hero 0.099 / 0.125, p01 0.133 / 0.158): 1.9 puts them at 0.122 / 0.166.  far: the weight of the ring of
// taps at 4.2 H (the form factor beyond 2.7 H is 0.12-0.14 over open ground; 0.09: the house, the posts, railings and
// plants hide part of it, and the shallow rear eaves over the sunlit paving had read ~1.3x).  white: the gather's
// factor in the white model (the clay ground, 0.81, is ~2.3x the finished site's mean albedo, and the image-based light
// the clay's columns get is the finished site's: hero's porch ceiling 0.35 = 2.05x its columns, at 0.45 0.93x).
// wall: the ground's light given back to an upright face under a roof (looks/cover.js took it with the sky).  clip:
// the height over the ground above which a triangle is no ground (roofs, ceilings, soffits, a wall mesh's eave-level
// pieces: their floors are drawn from above instead); the ground heights' 8-bit range.
export const BNC = { scale: 4, gain: 1.9, clip: 2.0, white: 0.45, wall: 0.8, far: 0.09, yMin: -5, yRange: 25 };
// look development: ?bnc=gain,far,white,wall
try {
  const q = new URLSearchParams(location.search).get('bnc');
  const names = ['gain', 'far', 'white', 'wall'];
  if (q) q.split(',').forEach((v, i) => { if (v !== '' && isFinite(+v) && names[i]) BNC[names[i]] = +v; });
} catch (e) { /* no location (worker / node) */ }
const BNC_PART = /^(ground_|pool_)/, BNC_SKIP = /^(ground_far|pl_far|pl_nb_)/;
const BNC_FRAG = /* glsl */`varying float vY;
void main() { float h = clamp( ( vY - ( ${BNC.yMin.toFixed(1)} ) ) / ${BNC.yRange.toFixed(1)}, 0.0, 1.0 ) * 255.0;
  gl_FragColor = vec4( floor( h ) / 255.0, fract( h ), 0.0, 1.0 ); }`;

// cells with nothing drawn: the mean height of the drawn cells round them, grown inward for up to `passes` cells
function fillHoles(hgt, has, S, passes) {
  let todo = 0;
  for (let i = 0; i < S * S; i++) if (!has[i]) todo++;
  for (let pass = 0; pass < passes && todo; pass++) {
    const nh = has.slice();
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        if (has[i]) continue;
        let s = 0, n = 0;
        if (x > 0 && has[i - 1]) { s += hgt[i - 1]; n++; }
        if (x < S - 1 && has[i + 1]) { s += hgt[i + 1]; n++; }
        if (y > 0 && has[i - S]) { s += hgt[i - S]; n++; }
        if (y < S - 1 && has[i + S]) { s += hgt[i + S]; n++; }
        if (n) { hgt[i] = s / n; nh[i] = 1; todo--; }
      }
    }
    has.set(nh);
  }
}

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
    this.controls.addEventListener('start', () => { this.design = this.designs = null; });   // the user moves: resizes keep their camera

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
      uCanK: { value: new THREE.Vector4(0, CAN.ground, CAN.yMin, CAN.yRange) }, uCanLeaf: { value: 1 } };
    this.canOff = { uCanMap: { value: blank }, uCanXf: { value: new THREE.Vector4(0, 0, 1, 0) },
      uCanK: { value: new THREE.Vector4(0, 1, 0, 1) }, uCanLeaf: { value: 1 } };
    // the ground's bounce (buildBounce), likewise: on where the picture hook reaches, off on the crowns' leaves
    const bBlank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    bBlank.needsUpdate = true;
    this.bncU = { uBncMap: { value: bBlank }, uBncXf: { value: new THREE.Vector4(0, 0, 1, 1) },
      uBncK: { value: new THREE.Vector4(0, BNC.scale * BNC.gain, BNC.yMin, BNC.yRange) },
      uBncWall: { value: new THREE.Vector2(BNC.wall, BNC.far) } };
    this.bncOff = { uBncMap: { value: bBlank }, uBncXf: { value: new THREE.Vector4(0, 0, 1, 1) },
      uBncK: { value: new THREE.Vector4(0, 1, 0, 1) }, uBncWall: { value: new THREE.Vector2(0, 0) } };
    this.bounceOn = opts.bounce !== false;
    this.bounceDirty = false;
    this.overcast = false;                  // an overcast photograph's light (setOvercast)
    this.viewExp = 1;                       // a view's own exposure factor (build.py SUNS ev), finished look only
    this._white = false;                    // the white model (main.js applyMode): see `set white`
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
    this.lampsBuilt = false;              // a (new) model: its fixtures are found again at the next dusk
    this.applyLight();
  }

  // dusk lamps (LOOK.lamps): built from the scene's fixtures the first time it is dusk with a model loaded, shown only
  // at dusk (hidden lights do not count in three's light set: one more program variant each, compiled once)
  syncLamps() {
    const dusk = this.time === 'dusk';
    if (dusk && !this.lampsBuilt && this.scene) {
      if (this.lampGroup) { this.scene.remove(this.lampGroup); this.lampGroup = null; }
      const T = LOOK.lamps, found = [], v = new THREE.Vector3();
      this.scene.traverse((o) => {
        const n = o.isMesh && o.userData.matName;
        if (!n || !T[n] || !o.geometry || !o.geometry.attributes.position) return;
        const P = o.geometry.attributes.position, cl = [];
        o.updateMatrixWorld();
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
          let c = cl.find((q) => q.c.distanceTo(v) < 0.8);
          if (!c) cl.push(c = { c: v.clone(), lo: v.clone(), hi: v.clone(), sum: new THREE.Vector3(), k: 0 });
          c.lo.min(v); c.hi.max(v); c.sum.add(v); c.k++;
        }
        for (const c of cl) found.push({ n, cfg: T[n], ctr: c.sum.multiplyScalar(1 / c.k), top: c.hi.y });
      });
      const glows = found.filter((f) => f.n === 'light_glow');
      const lamps = found.filter((f) => f.n !== 'light_fixture' || !glows.some((g) => Math.hypot(g.ctr.x - f.ctr.x, g.ctr.z - f.ctr.z) < 0.5));
      lamps.sort((a, b) => a.cfg[4] - b.cfg[4] || a.ctr.distanceTo(this.centre) - b.ctr.distanceTo(this.centre));
      const g = new THREE.Group();
      g.name = 'dusk_lamps';
      for (const f of lamps.slice(0, this.phone ? LOOK.lampMaxPhone : LOOK.lampMax)) {
        const [col, cd, reach, off] = f.cfg;
        const L = new THREE.PointLight(col, cd, reach, 2);
        L.castShadow = false;
        L.position.copy(f.ctr);
        if (off === 'pool') L.position.y = 0.0;                    // the water line (pool deck = 0)
        else if (off !== 'c') L.position.y = f.top + off;
        g.add(L);
      }
      this.lampGroup = g;
      this.scene.add(g);
      this.lampsBuilt = true;
    }
    if (this.lampGroup) this.lampGroup.visible = dusk;
  }

  // ms > 0: swept there (the shortest way round in azimuth) with the shadows following; the image-based light, whose
  // sun glow moves with it, is rebuilt once at the end
  setSun(az, el, ms = 0) {
    const to = this.sunAnim ? this.sunAnim.to : this.sunDir;
    const daz = ((az - to.az) % 360 + 540) % 360 - 180;
    if (Math.abs(daz) < 1e-3 && Math.abs(el - to.el) < 1e-3) return;
    if (ms > 0 && this.skyKey === 'day' && this.envRT) {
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

  // the sky the light comes from: the time of day, or the overcast sky by day (setOvercast)
  get skyKey() { return this.time === 'day' && this.overcast ? 'overcast' : this.time; }

  // an overcast view (main.js: build.py SUNS overcast): no sun, the cloud deck's light; the next view's sun undoes it.
  // opts.az / el: the sun's direction behind the clouds (the dome's faint brightening), else the current one is kept
  setOvercast(on, opts = {}) {
    on = !!on;
    const dir = Number.isFinite(opts.az) && Number.isFinite(opts.el);
    if (on === this.overcast && !dir) return;
    this.overcast = on;
    this.sunAnim = null;
    if (dir) this.sunDir = { az: opts.az, el: opts.el };
    this.applyLight();
  }

  // a winter image (build.py SUNS leafless): the crowns keep CAN.leafless of their shade (sky and ground light); the
  // next view without the flag puts the leaves back
  setLeafless(on) {
    const v = on ? CAN.leafless : 1;
    if (this.canU.uCanLeaf.value === v) return;
    this.canU.uCanLeaf.value = v;
    this.picture.reset();
    this.bounceChanged();
  }

  // a per-image dome (build.py SUNS sky: 'haze' = the winter aerials' milky sky, sky.js SKIES.day.haze): the sky AS
  // SEEN only -- the light, the reflections' map and the exposure stay the day's; the next view without it clears it
  setSkyKey(key) {
    key = key === 'haze' || key === 'deep' ? key : null;      // sky.js SKIES.day.haze (winter aerials) / .deep (the video)
    if (key === (this.domeKey || null)) return;
    this.domeKey = key;
    this.sky.set(this.skyKey, this.sky.mat.uniforms.uSunDir.value, this.skyKey === 'day' ? key : null);
    this.picture.reset();
    this.needs = true;
  }

  // the ground's bounce is drawn again before the next frame (light, mode or materials changed)
  bounceChanged() { this.bounceDirty = true; this.needs = true; }

  // the sun's light, its direction in the dome, and the exposure that goes with its height; returns the sun's
  // direction (three axes)
  placeSun() {
    const L = LOOK[this.skyKey];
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
    // overcast: the sun stays a shadow-casting light of intensity 0 (no recompile in and out), but its map is not drawn
    this.sun.shadow.autoUpdate = L.sun > 0;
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
    const key = this.skyKey, L = LOOK[key];
    // the lighting sky's upper hemisphere: its mean radiance (picture.js, looks/cover.js) and its irradiance on a
    // level surface (cosine-weighted samples); its ground, as the environment map holds it (picture.js)
    this.skyMean.setRGB(0, 0, 0);
    let eUp = 0;
    for (let i = 0; i < 64; i++) {
      const a = i * 2.399963, u = (i + 0.5) / 64;
      let y = u, c = Math.sqrt(1 - y * y);
      this.skyMean.add(skyRadiance(key, new THREE.Vector3(c * Math.cos(a), y, c * Math.sin(a)), L.env, this._white));
      y = Math.sqrt(1 - u); c = Math.sqrt(u);
      const r = skyRadiance(key, new THREE.Vector3(c * Math.cos(a), y, c * Math.sin(a)), L.env, this._white);
      eUp += 0.2126 * r.r + 0.7152 * r.g + 0.0722 * r.b;
    }
    this.skyMean.multiplyScalar(1 / 64);
    this.eUp = eUp / 64;                   // as an albedo multiplier (irradiance / pi), like the sun's term below
    this.skyGround.copy(groundRadiance(key, L.env)).multiplyScalar(Math.PI);
    this.picture.skyGround.value.copy(this.skyGround);      // always: the canopy term splits sky and ground every frame
    const d = this.placeSun();
    this.sky.set(key, d, key === 'day' ? this.domeKey || null : null);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.sky.environment(this.pmrem, key, d, L.env);
    // the diffuse light's re-saturation (sky.js diffSat; the shader's uIblSat holds factor - 1: unhooked materials 0)
    const ds = !this._white && SKIES[key].light.diffSat;
    this.picture.iblSat.value.set(...(ds ? ds.map((v) => v - 1) : [0, 0, 0, 0]));
    this.scene.environment = this.envRT.texture;
    this.picture.reset();
    this.shadowsChanged();
    this.envGain = L.env;                // the image-based light is this much brighter than the sky looks: mirror-like
                                         // materials (glass, water) divide their envMapIntensity by it (stage.envGain)
    this.syncLamps();
    this.bounceDirty = true;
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
    this.design = this.designs = null;
    this.controls.target.copy(this.camera.position).addScaledVector(fwd, 15);
    this.resize();
  }

  // A named view is composed for a landscape screen (opts.aspect, 16:9).  On a narrower screen it keeps most of its
  // width: 'dolly' views (from outside the lot or above it) step back along their line of sight, 'fov' views (eye level
  // inside the lot, where stepping back would put a fence in front of the lens) widen the lens up to 74 deg instead.
  // opts.portrait {pos, target, fov, aspect}: the view's own composition for a portrait screen (build.py VIEWS), used
  // whenever the screen is taller than wide; it widens like a 'fov' view below its aspect (390 x 844 by default).  A
  // 'dolly' that steps far enough back for a phone's width can put the lens behind the trees round the lot (the front
  // view x2.37 stood 61 m out inside the context crowns: a frame of leaves) -- such views carry a portrait composition.
  setOrbit(pos, target, fov = 40, opts = {}) {
    this.fixed = null;
    const p = opts.portrait;
    this.designs = { land: { pos: toGL(pos), target: toGL(target), fov, fit: opts.fit || 'fov', aspect: opts.aspect || 16 / 9 },
      portrait: p ? { pos: toGL(p.pos), target: toGL(p.target), fov: p.fov || fov, fit: 'fov', aspect: p.aspect || 390 / 844 } : null };
    this.design = this.designs.land;      // the composition in use (resize picks it; nav.js clearDolly reads it)
    this.resize();
  }

  frameDesign(a) {
    const d = this.design, rad = THREE.MathUtils.degToRad;
    let fov = d.fov;
    const pos = d.pos.clone();
    if (a < d.aspect) {
      const cover = a < 1 && d.aspect >= 1 ? 0.8 : 1;             // portrait: 80 % of the composed width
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
    if (this.designs && !this.fixed) {
      this.design = this.designs.portrait && w < h ? this.designs.portrait : this.designs.land;
      this.frameDesign(w / h);
    }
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

  skyRadiance(d) { const k = this.skyKey; return skyRadiance(k, d, LOOK[k].env, this._white); }

  // the white model (main.js applyMode): the clay keeps the plain exposure (meter) and a neutral sky light -- the lighting
  // copy's one desat at every elevation (sky.js desatLo is the finished look's) -- so the image-based light is redrawn
  get white() { return this._white; }
  set white(v) {
    v = !!v;
    if (v === this._white) return;
    this._white = v;
    if (this.envRT) this.applyLight();
  }

  // (tests) the canopy map at a model point [x, y]: sky seen at 0.3 m (up), 1.2 m and 4 m (upright), ground height
  canopyAt(p) {
    const D = this.canopyData;
    if (!D) return null;
    const u = (p[0] - D.x0) * D.k, v = (D.z0 + p[1]) * D.k;
    if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return null;
    const i = (Math.floor(v * D.S) * D.S + Math.floor(u * D.S)) * 4, o = D.out;
    const dir = (h) => (D.dOut ? Array.from(D.dOut[h].subarray(i, i + 4), (v) => v / 255) : null);   // +x +z -x -z (three)
    return { up: o[i] / 255, side: o[i + 1] / 255, side4: o[i + 2] / 255, z0: CAN.yMin + o[i + 3] / 255 * CAN.yRange,
      dir: dir(0), dir4: dir(1) };
  }

  // The canopy map: the plan of the lot from straight above in cells of ~0.4 m -- the crowns' top and bottom heights
  // and the highest other surface (ground, roof) -- then, on the CPU, for every cell and three heights over that
  // surface (0.3, 1.2, 4 m) the share of the sky the crowns leave: 12 azimuths marched out to 45 m, an elevation band
  // hidden where a crown stands between its bottom and top; a crown lets its tau of the light through (gaps: CAN.tau,
  // the open birches CAN.open; plants under CAN.minH over their own ground are no crowns).  Weighted as
  // an up-facing face (sin^2 bands) at 0.3 m, as an upright one (cos^2) at 1.2 and 4 m -- the latter also per FACING
  // (opts.dir, OFF by default, ?candir=1): an upright face sees only the half of the sky in front of it, the azimuths
  // weighted by the cosine to its normal, kept for +x / +z / -x / -z (three) in two more panels of the texture (3 S x S:
  // base | 1.2 m | 4 m).  Measured (round 4): it moved the photo views' upright classes by -10 .. +15 % and none toward
  // the photos on balance (hero's porch columns / open trim / stone 0.173 / 0.193 / 0.026 -> 0.158 / 0.187 / 0.022
  // against 0.189 / 0.246 / 0.043; p24's overcast fireplace face 0.060 -> 0.062 against 0.114: the crown that darkens
  // it stands in front of it), so the calibrated isotropic mean stays.  Drawn once after the load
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
    // facing weights: azimuth a (its cells step (cos, sin) in (column, row); a row up the image is -z in three)
    // against +x, +z, -x, -z
    const DIR = opts.dir === true, dW = [], dN = [0, 0, 0, 0];
    for (let a = 0; a < NA; a++) {
      const ang = (a + 0.5) * 2 * Math.PI / NA, ex = Math.cos(ang), ez = -Math.sin(ang);
      dW.push([Math.max(0, ex), Math.max(0, ez), Math.max(0, -ex), Math.max(0, -ez)]);
      for (let d = 0; d < 4; d++) dN[d] += dW[a][d];
    }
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
    const dv = DIR ? [new Float32Array(N * 4), new Float32Array(N * 4)] : null;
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
            let va = 0;
            for (let k = 0; k < NB; k++) {
              const f = blocked[k];
              vu += wUp[k] * f; va += wSide[k] * f;
            }
            vs += va;
            if (dv && h > 0) for (let d = 0; d < 4; d++) dv[h - 1][i * 4 + d] += dW[a][d] * va / dN[d];
          }
          vis[h][i] = (h === 0 ? vu : vs) / NA;
        }
      }
      if (performance.now() - tStart > 40) { await new Promise((res) => setTimeout(res, 0)); tStart = performance.now(); }
    }
    // a 3 x 3 blur (the march's steps are whole cells), then RGBA8 (the facing panels beside it: tex)
    const out = new Uint8Array(N * 4), dOut = dv ? [new Uint8Array(N * 4), new Uint8Array(N * 4)] : null;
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
        if (dOut) for (let h = 0; h < 2; h++) for (let d = 0; d < 4; d++) {
          let s = 0, n = 0;
          for (let yy = Math.max(0, y - 1); yy <= Math.min(S - 1, y + 1); yy++)
            for (let xx = Math.max(0, x - 1); xx <= Math.min(S - 1, x + 1); xx++) { s += dv[h][(yy * S + xx) * 4 + d]; n++; }
          dOut[h][i * 4 + d] = Math.round(255 * Math.min(1, s / n));
        }
      }
    }
    const NP = dOut ? 3 : 1, texData = dOut ? new Uint8Array(N * 4 * 3) : out;
    if (dOut) for (let y = 0; y < S; y++) {
      texData.set(out.subarray(y * S * 4, (y + 1) * S * 4), y * S * 12);
      texData.set(dOut[0].subarray(y * S * 4, (y + 1) * S * 4), y * S * 12 + S * 4);
      texData.set(dOut[1].subarray(y * S * 4, (y + 1) * S * 4), y * S * 12 + S * 8);
    }
    const tex = new THREE.DataTexture(texData, S * NP, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    const U = this.canU;
    if (U.uCanMap.value && U.uCanMap.value !== this.canOff.uCanMap.value) U.uCanMap.value.dispose();
    U.uCanMap.value = tex;
    // texture row 0 = the bottom of the image = the map's +z (three) edge; column 0 its -x edge
    U.uCanXf.value.set(c.x - half, c.z + half, 1 / (2 * half), NP);
    U.uCanK.value.x = opts.off ? 0 : 1;
    this.canopyData = { out, dOut, S, x0: c.x - half, z0: c.z + half, k: 1 / (2 * half), top, tau };
    this.canFrame = { cam, c: c.clone(), half, S, cell };
    this.bounceDirty = true;
    let mean = 0, under = 0;
    for (let i = 0; i < N; i++) { mean += vis[0][i]; if (vis[0][i] < 0.6) under++; }
    this.canopyInfo = { size: S, cell, half, dir: !!dOut, meanUp: mean / N, under: under / N, ms: Math.round(performance.now() - t0) };
    this.needs = true;
    return this.canopyInfo;
  }

  // The ground's bounce map (shader above): the lot drawn from straight above in the canopy map's frame with its own
  // materials and light -- the sun with its shadows (drawn first with everything in place), the sky with the canopy map
  // and the cover -- so a cell holds the radiance the viewer gives that ground: sunlit lawn, the shaded deck under a
  // porch roof, the overcast sky's light.  What stands higher than BNC.clip over the ground there is left out PER
  // TRIANGLE (bncClip: roofs, ceilings, soffits, and the eave-level pieces of a part that also reaches the ground -- a
  // trim or siding mesh's rafter tails and brackets had drawn eave-height dashes into the map along every wall, and the
  // trust term below them flickered bay by bay: light and dark lobes along the soffits), so the floor under them is what
  // is drawn; the crowns and the far land too.  Then square roots of L / scale in 8 bits with mipmaps averaged in linear
  // light, the ground's height in alpha.  The heights are drawn once (the geometry does not change); the light before the
  // frame after a change of the light, the mode or the materials (~0.1-0.4 s in software GL).  In the white model the
  // gather is scaled by BNC.white: the clay ground (0.81) is ~2.3x the finished site's mean albedo, and the image-based
  // light the clay's walls and columns get is the finished site's.
  buildBounce() {
    this.bounceDirty = false;
    const F = this.canFrame, U = this.bncU;
    if (!F || !this.bounceOn) { U.uBncK.value.x = 0; return null; }
    const t0 = performance.now(), r = this.renderer, scene = this.scene, S = F.S, cam = F.cam, N = S * S;
    const float = r.capabilities.isWebGL2 && !!r.extensions.get('EXT_color_buffer_float');
    const rt = new THREE.WebGLRenderTarget(S, S, { type: float ? THREE.FloatType : THREE.UnsignedByteType, depthBuffer: true,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    const meshes = [];
    scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const keep = { rt: r.getRenderTarget(), over: scene.overrideMaterial, col: r.getClearColor(new THREE.Color()), a: r.getClearAlpha(),
      auto: r.autoClear, vis: meshes.map((o) => o.visible), geo: meshes.map((o) => o.geometry), shadow: r.shadowMap.needsUpdate,
      on: U.uBncK.value.x };
    const read = float ? new Float32Array(N * 4) : new Uint8Array(N * 4), K = float ? 1 : 1 / 255;
    const L = new Float32Array(N * 3);
    let H;
    try {
      r.autoClear = true;
      r.setRenderTarget(rt);
      r.setClearColor(0x000000, 0);
      if (r.shadowMap.needsUpdate) {      // the shadows with everything in place (never redrawn with the roofs hidden)
        r.clear();
        r.render(scene, cam);
        keep.shadow = false;
      }
      r.shadowMap.needsUpdate = false;
      U.uBncK.value.x = 0;
      H = this.bncHeights(meshes, keep.vis, rt, read, K);
      // the light: the parts' kept triangles with their own materials
      meshes.forEach((o, i) => {
        const g = keep.vis[i] ? o.userData.bncGeo : null;
        o.visible = !!g;
        if (g) o.geometry = g;
      });
      r.clear();
      r.render(scene, cam);
      r.readRenderTargetPixels(rt, 0, 0, S, S, read);
      for (let i = 0; i < N; i++) {
        if (!H.drawn[i]) continue;
        for (let c = 0; c < 3; c++) L[i * 3 + c] = Math.max(0, read[i * 4 + c] * K);
      }
    } finally {
      scene.overrideMaterial = keep.over;
      meshes.forEach((o, i) => { o.visible = keep.vis[i]; o.geometry = keep.geo[i]; });
      r.setRenderTarget(keep.rt);
      r.setClearColor(keep.col, keep.a);
      r.autoClear = keep.auto;
      r.shadowMap.needsUpdate = keep.shadow;
      U.uBncK.value.x = keep.on;
      rt.dispose();
    }
    const hgt = H.hgt;
    // the mip chain in linear light down to 1 x 1, each level stored as square roots
    const levels = [];
    let w = S, h = S, cur = L;
    const enc = (src, W, Hh) => {
      const out = new Uint8Array(W * Hh * 4);
      for (let i = 0; i < W * Hh; i++) {
        for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(255 * Math.sqrt(Math.min(1, src[i * 3 + c] / BNC.scale)));
        out[i * 4 + 3] = 0;
      }
      return out;
    };
    const lvl0 = enc(L, S, S);
    for (let i = 0; i < N; i++) lvl0[i * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (hgt[i] - BNC.yMin) / BNC.yRange)));
    levels.push({ data: lvl0, width: S, height: S });
    while (w > 1 || h > 1) {
      const W = Math.max(1, w >> 1), Hh = Math.max(1, h >> 1), nxt = new Float32Array(W * Hh * 3);
      for (let y = 0; y < Hh; y++) {
        for (let x = 0; x < W; x++) {
          const x0 = x * 2, y0 = y * 2, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
          for (let c = 0; c < 3; c++) {
            nxt[(y * W + x) * 3 + c] = 0.25 * (cur[(y0 * w + x0) * 3 + c] + cur[(y0 * w + x1) * 3 + c] + cur[(y1 * w + x0) * 3 + c] + cur[(y1 * w + x1) * 3 + c]);
          }
        }
      }
      levels.push({ data: enc(nxt, W, Hh), width: W, height: Hh });
      cur = nxt; w = W; h = Hh;
    }
    const tex = new THREE.DataTexture(lvl0, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.mipmaps = levels;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    if (U.uBncMap.value !== this.bncOff.uBncMap.value) U.uBncMap.value.dispose();
    U.uBncMap.value = tex;
    U.uBncXf.value.set(F.c.x - F.half, F.c.z + F.half, 1 / (2 * F.half), F.cell);
    U.uBncK.value.set(1, BNC.scale * BNC.gain * (this.white ? BNC.white : 1), BNC.yMin, BNC.yRange);
    this.bounceData = { L, hgt, S, x0: F.c.x - F.half, z0: F.c.z + F.half, k: 1 / (2 * F.half) };
    this.bounceInfo = { size: S, float, ms: Math.round(performance.now() - t0), heights: H.fresh, clip: H.info };
    return this.bounceInfo;
  }

  // The bounce map's heights (cached until the set of visible parts changes): (1) the ground parts' own height (ground_,
  // pool_), (2) per mesh of the other parts the triangles whose top lies less than BNC.clip over that ground (userData
  // bncGeo: the mesh's own geometry when all of it, a new index over its attributes when part of it, null when none),
  // (3) the highest surface of all those, holes filled from round them (the inside of the house where no ground runs
  // under it).  Called by buildBounce inside its render-state guard (meshes / vis as there).
  bncHeights(meshes, vis, rt, read, K) {
    const F = this.canFrame, S = F.S, N = S * S, r = this.renderer, scene = this.scene, cam = F.cam;
    const under = (o, re) => { for (let p = o, i = 0; p && i < 5; p = p.parent, i++) if (re.test(p.name || '')) return true; return false; };
    for (const o of meshes) {
      if (o.userData.bncKind !== undefined) continue;
      const n = o.userData.matName;
      o.userData.bncKind = (!n || CANOPY.test(n) || BNC_SKIP.test(n) || under(o, BNC_SKIP)) ? 0 : under(o, BNC_PART) ? 1 : 2;
    }
    const key = meshes.map((o, i) => (vis[i] && o.userData.bncKind ? o.id : '')).join(',');
    if (this.bncH && this.bncH.key === key && this.bncH.F === F) return { ...this.bncH, fresh: false };
    const t0 = performance.now();
    const mat = new THREE.ShaderMaterial({ vertexShader: CAN_VERT, fragmentShader: BNC_FRAG, side: THREE.FrontSide });
    const heights = (sel) => {
      meshes.forEach((o, i) => {
        const g = vis[i] ? sel(o) : null;
        o.visible = !!g;
        if (g) o.geometry = g;
      });
      r.clear();
      r.render(scene, cam);
      r.readRenderTargetPixels(rt, 0, 0, S, S, read);
      const hgt = new Float32Array(N), has = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        if (read[i * 4 + 3] * K < 0.5) continue;
        has[i] = 1;
        hgt[i] = BNC.yMin + (Math.round(read[i * 4] * K * 255) + read[i * 4 + 1] * K) / 255 * BNC.yRange;
      }
      return { hgt, has };
    };
    // (front faces only, as the materials draw them from above: the open top of a massing box shows its floor, not the
    // inside of its underside -- the upper storey over the rear patio)
    scene.overrideMaterial = mat;
    let info;
    try {
      const G = heights((o) => (o.userData.bncKind === 1 ? o.geometry : null));
      const t1 = performance.now();
      fillHoles(G.hgt, G.has, S, 64);
      const t2 = performance.now();
      info = this.bncClip(meshes, vis, G.hgt);
      const t3 = performance.now();
      const A = heights((o) => o.userData.bncGeo || null);
      const drawn = A.has.slice();
      fillHoles(A.hgt, A.has, S, 24);
      info.t = [t1 - t0, t2 - t1, t3 - t2, performance.now() - t3].map(Math.round);
      this.bncH = { key, F, hgt: A.hgt, ground: G.hgt, drawn, info };
    } finally {
      scene.overrideMaterial = null;
      mat.dispose();
    }
    this.bncH.info.ms = Math.round(performance.now() - t0);
    return { ...this.bncH, fresh: true };
  }

  // per mesh, the triangles whose highest corner lies less than BNC.clip over the ground parts' height at their centre
  // (gh: that height map, in the canopy frame); cached on the mesh (its geometry and place do not change)
  bncClip(meshes, vis, gh) {
    const F = this.canFrame, S = F.S, x0 = F.c.x - F.half, z0 = F.c.z + F.half, k = S / (2 * F.half);
    const ground = (x, z) => {
      const c = Math.min(S - 1, Math.max(0, Math.floor((x - x0) * k))), rr = Math.min(S - 1, Math.max(0, Math.floor((z0 - z) * k)));
      return gh[rr * S + c];
    };
    let all = 0, part = 0, none = 0, tris = 0, kept = 0;
    meshes.forEach((o, i) => {
      const u = o.userData;
      if (u.bncFrame === F) return;
      u.bncFrame = F;
      u.bncGeo = null;
      if (!u.bncKind) return;
      if (u.bncKind === 1 || o.isInstancedMesh || o.isSkinnedMesh) { u.bncGeo = o.geometry; return; }
      const g = o.geometry, pos = g.attributes.position, idx = g.index, e = o.matrixWorld.elements;
      if (!pos) return;
      const nv = pos.count, wx = new Float32Array(nv), wy = new Float32Array(nv), wz = new Float32Array(nv);
      for (let v = 0; v < nv; v++) {
        const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
        wx[v] = e[0] * x + e[4] * y + e[8] * z + e[12];
        wy[v] = e[1] * x + e[5] * y + e[9] * z + e[13];
        wz[v] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      const nt = Math.floor((idx ? idx.count : nv) / 3), out = new Uint32Array(nt * 3);
      let n = 0;
      for (let t = 0; t < nt; t++) {
        const a = idx ? idx.getX(3 * t) : 3 * t, b = idx ? idx.getX(3 * t + 1) : 3 * t + 1, c = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
        const top = Math.max(wy[a], wy[b], wy[c]);
        if (top < ground((wx[a] + wx[b] + wx[c]) / 3, (wz[a] + wz[b] + wz[c]) / 3) + BNC.clip) { out[n++] = a; out[n++] = b; out[n++] = c; }
      }
      tris += nt; kept += n / 3;
      if (n === 0) { none++; return; }
      if (n === nt * 3) { all++; u.bncGeo = g; return; }
      part++;
      const ng = new THREE.BufferGeometry();
      for (const name of Object.keys(g.attributes)) ng.setAttribute(name, g.attributes[name]);
      ng.setIndex(new THREE.BufferAttribute(nv < 65536 ? new Uint16Array(out.subarray(0, n)) : out.slice(0, n), 1));
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (!g.boundingBox) g.computeBoundingBox();
      ng.boundingSphere = g.boundingSphere; ng.boundingBox = g.boundingBox;
      u.bncGeo = ng;
    });
    return { all, part, none, tris, kept };
  }

  // (tests) the bounce map at a model point [x, y]: the ground's radiance (linear rgb) and height
  bounceAt(p) {
    const D = this.bounceData;
    if (!D) return null;
    const u = (p[0] - D.x0) * D.k, v = (D.z0 + p[1]) * D.k;
    if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return null;
    const i = Math.floor(v * D.S) * D.S + Math.floor(u * D.S);
    return { L: [D.L[i * 3], D.L[i * 3 + 1], D.L[i * 3 + 2]], z: D.hgt[i] };
  }

  // one animation frame: a plain render when something changed, else refinement passes until the still converges
  // Exposure: the level for the sun's height (placeSun), opened up a little (LOOK.backlit) when the view looks toward
  // the sun's side of the sky at the shaded faces, as a photographer would.  It was 1.5x while one winter sun left
  // every showcase facade in shade; with the views' own suns that made the shade read as bright as the sun.  Steep
  // views (the aerial) are never opened.
  // No per-view tone grade (2026-12-05, out/tmp/light_r5): the listing photos' HDR grade lifts their shade (covered
  // trim 1.6-2.0x the render in hero / p01 / p21) while the video frames of the same faces read darker than the render
  // (v25000: covered trim 0.58x, open-shade trim 0.32x, at the same sunlit paving) -- the light sits between the two
  // cameras' curves.  A display gamma 0.75 for the photo views brought hero's covered trim / ceiling / shaded paving
  // within 5-16 % but its shingle walls and roofs to 2.4 / 3.6x (sum |ln ratio| 4.0 -> 3.0), and p01 (the same shoot,
  // within 10 % but for the covered trim) moved away in 7 of its 8 classes (1.2 -> 3.2): not used.
  meter() {
    const L = LOOK[this.skyKey];
    let k = 1;
    if (this.skyKey === 'day' && this.sunDir && this.autoExposure !== false && LOOK.backlit) {
      const f = this.camera.getWorldDirection(new THREE.Vector3());
      const az = THREE.MathUtils.degToRad(this.sunDir.az);
      const sun = toGL([Math.sin(az), Math.cos(az), 0]);
      const flat = Math.hypot(f.x, f.z);
      const toward = flat > 1e-6 ? (f.x * sun.x + f.z * sun.z) / flat : 0;
      k = 1 + LOOK.backlit * THREE.MathUtils.smoothstep(toward, -0.15, 0.75) * THREE.MathUtils.smoothstep(flat, 0.35, 0.8);
    }
    // a view's own exposure (an image exposed brighter than the others, build.py SUNS ev) is the daylight image's --
    // not the white model's: its clay (albedo 0.81) at p23's 1.8 went white all over
    const ev = this.time === 'day' && !this.white ? this.viewExp || 1 : 1;
    this.renderer.toneMappingExposure = L.exposure * this.levelExp * k * ev;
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
      if (this.bounceDirty && !this.sunAnim) {
        try { this.buildBounce(); } catch (e) { this.bounceDirty = false; console.warn('bounce map', e); }
      }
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
