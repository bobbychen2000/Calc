// The surroundings beyond the lot (zone 'backdrop', model/zones/backdrop.py).  Registered after house2.js, so its
// entries override the older ones there.
//
// pl_far_canopy -- THE FAR FIELD.  The zone lays one bounding sheet over the land from ~130 m out to the rim (~1.8 km):
// the top of a 15 m crown layer over the far terrain.  Each pixel of it marches its view ray down through that layer
// and stops on the first thing it meets in a height field drawn per pixel (no texel grid, no period):
//   - crowns (r10): two jittered lattices, 14 m (big oaks) and 6.5 m (smaller trees, a few conifers), each crown a low
//     ellipsoid with 3-5 lobes round its rim -- lit on the sun's side, shaded radially toward its rim, shadowed by its
//     neighbours (a short march toward the sun) -- merging into clumps; their kinds by groves (olive oaks, dark
//     evergreens, grey-green, yellow-green), stands of bare winter crowns toward the bay (twigs over the floor: a
//     fractional cover in their colour); a lattice whose crowns shrink to a few pixels fades into its mean canopy;
//   - houses: one in some 39 m cells (hip roofs, grey / terracotta / slate / light, stucco walls with dark window
//     bands), their yards cleared, streets along every other row of cells -- many on the flats beyond the freeway,
//     few in the big-lot neighbourhood and on the hills;
//   - the surveyed open land (extras 'bd': the fields and the freeway on p28, the clearings round the zone's own
//     neighbour houses, their pools) through a plan mask built here from those lists;
//   - the bay (p28: a pale strip under the hills), the town on the flats down to it, and the hills of the rim, wooded,
//     their skyline p28's own over its view (the zone's PROFILE).
// White mode (materials.js clayCut): the same relief and haze in the clay's colours.
// The hit's depth is written, so the zone's real houses / conifers stand in and behind the crowns.  Then aerial
// perspective: the colour fades into the SKY DOME's own colour along the view ray (sky.js SKIES stops, the sun's side
// and glow) -- the far land melts into the horizon's haze instead of ending on a hard line.  In the refined stills
// (picture.js renders scene-referred and tone maps later) the hazed colour is tone mapped here and passed through as
// display colour (alpha 0), as the sky dome is.
import * as THREE from 'three';
import { SKIES } from '../sky.js';
import { TONE_GLSL } from '../picture.js';
import { surface } from './textures.js';
import { grooveTex } from './surfaces.js';

const NSTOP = 7;

// ---- the sky dome's colour along a direction (display-referred, linear): the haze's colour ----------------------------
function domeValues(time) {
  const k = SKIES[time] || SKIES.day;
  const C = (h) => new THREE.Color(h);
  const stops = k.dome || [[0, k.horizon], [12, k.mid], [60, k.zenith], [90, k.zenith]];
  const c = [], e = [];
  for (let i = 0; i < NSTOP; i++) {
    const s = stops[Math.min(i, stops.length - 1)];
    c.push(C(s[1])); e.push(i < stops.length ? s[0] : 90 + i);
  }
  return {
    c, e, toward: new THREE.Vector3(...(k.toward || [0, 0, 0])), towardP: k.towardP || 1,
    tFade: new THREE.Vector3(...(k.tFade || [0, 0, 1])), glowCol: new THREE.Vector3(...(k.glowCol || [0, 0, 0])),
    glowW: k.glowW || 0.3,
  };
}

function skyUniforms() {
  const v = domeValues('day');
  return {
    uBdStopC: { value: v.c }, uBdStopE: { value: v.e }, uBdToward: { value: v.toward }, uBdTowardP: { value: v.towardP },
    uBdTFade: { value: v.tFade }, uBdGlowCol: { value: v.glowCol }, uBdGlowW: { value: v.glowW },
    uBdExp: { value: 1 },
    // haze toward the bay (p28: the canopy stays warm olive to ~800 m, the flats beyond ~1.1 km are as blue as the
    // hills) and toward the ridge (the approach frame's clearer air): start (m), length, power
    // (r10: 850 / 420 m -> 950 / 700: p28's flats at 1.2-1.4 km read 78-111, the render's veiled 119-132)
    uBdHaze: { value: new THREE.Vector4(950, 700, 1.6, 0) },
    uBdHaze2: { value: new THREE.Vector4(140, 3300, 2.0, 0) },
  };
}
const SKY_U = skyUniforms();
function setTime(t) {
  const v = domeValues(t);
  SKY_U.uBdStopC.value = v.c; SKY_U.uBdStopE.value = v.e; SKY_U.uBdToward.value.copy(v.toward);
  SKY_U.uBdTowardP.value = v.towardP; SKY_U.uBdTFade.value.copy(v.tFade); SKY_U.uBdGlowCol.value.copy(v.glowCol);
  SKY_U.uBdGlowW.value = v.glowW;
}

const HAZE_PARS = /* glsl */`
#ifndef TONE_MAPPING
${TONE_GLSL}
#endif
uniform vec3 uBdStopC[${NSTOP}];
uniform float uBdStopE[${NSTOP}];
uniform vec3 uBdToward, uBdTFade, uBdGlowCol;
uniform float uBdTowardP, uBdGlowW, uBdExp;
uniform vec4 uBdHaze, uBdHaze2;
uniform vec2 uBdC0;
varying vec3 vBdP;
vec3 bdSunW() {
  vec3 s = vec3( 0.3, 0.8, 0.5 );
  #if NUM_DIR_LIGHTS > 0
    s = inverseTransformDirection( directionalLights[ 0 ].direction, viewMatrix );
  #endif
  return normalize( s );
}
vec3 bdDome( vec3 d ) {
  float el = degrees( asin( clamp( d.y, 0.0, 1.0 ) ) );
  vec3 col = uBdStopC[ 0 ];
  for ( int i = 1; i < ${NSTOP}; i++ ) {
    float t = clamp( ( el - uBdStopE[ i - 1 ] ) / max( uBdStopE[ i ] - uBdStopE[ i - 1 ], 1e-3 ), 0.0, 1.0 );
    if ( el > uBdStopE[ i - 1 ] ) col = mix( uBdStopC[ i - 1 ], uBdStopC[ i ], t * t * ( 3.0 - 2.0 * t ) * 0.5 + 0.5 * t );
  }
  float mu = dot( d, bdSunW() );
  col += uBdToward * pow( 0.5 + 0.5 * mu, uBdTowardP ) * ( 1.0 - uBdTFade.x * smoothstep( uBdTFade.y, uBdTFade.z, el ) )
       + uBdGlowCol * exp( - acos( clamp( mu, -1.0, 1.0 ) ) / uBdGlowW );
  return min( col, vec3( 1.0 ) );
}
// the share of the sky's colour in front of a point at distance dist, azimuth weight wne (toward the ridge: a clearer day
// in the approach frame than in p28's haze over the bay)
float bdHazeK( float dist, float wne ) {      // wne here: the weight of the BAY's law (bdWsw)
  float k0 = 1.0 - exp( - pow( max( dist - uBdHaze.x, 0.0 ) / uBdHaze.y, uBdHaze.z ) );
  float k1 = 1.0 - exp( - pow( max( dist - uBdHaze2.x, 0.0 ) / uBdHaze2.y, uBdHaze2.z ) );
  return mix( k1, k0, wne );
}
// the colour of the air in front of far land: bluer and deeper than the pale horizon (p28's hills 144 180 213 under a
// horizon of 214 230 245): the dome a few degrees up
vec3 bdAir( vec3 d ) {
  vec3 e = normalize( vec3( d.x, max( d.y, 0.0 ) + 0.12, d.z ) );
  return bdDome( e ) * 0.94;
}
float bdWsw( vec2 q ) {      // toward p28's bay (az 221 deg) and ~60 deg either side: the hazier air of p28
  vec2 d = q - uBdC0;
  return smoothstep( -0.2, 0.6, cos( atan( d.y, d.x ) - 3.86 ) );
}
float bdWne( vec2 q ) {
  vec2 d = q - uBdC0;
  float c = max( 0.0, cos( atan( d.y, d.x ) - 0.60 ) );
  return c * c;
}
`;

// final colour: display-referred mix toward the dome (alpha 0 in the refined stills: picture.js passes it through)
const HAZE_OUT = /* glsl */`
{
  vec3 bdLit = gl_FragColor.rgb;
  #ifndef TONE_MAPPING
    bdLit = houseTone( max( bdLit, 0.0 ) * uBdExp );
  #endif
  bdLit = mix( bdLit, bdHazeCol, bdHaze );
  #ifdef TONE_MAPPING
    gl_FragColor.rgb = bdLit;
  #else
    gl_FragColor = vec4( bdLit, 0.0 );
  #endif
}
`;

// ---- the far field ----------------------------------------------------------------------------------------------------
const NPROF = 48;
const FAR_PARS = /* glsl */`
uniform vec4 uBdT0, uBdT1, uBdT2, uBdT3, uBdT4, uBdT5, uBdT6, uBdL;
uniform sampler2D uBdProfT;  // the rim's skyline profile (knots in a 1-row float texture: a uniform array indexed by a
uniform vec3 uBdProfA;       // computed int stepped the skyline in SwiftShader); first azimuth (deg), step, knots
uniform sampler2D uBdMask;
uniform vec3 uBdMaskB;
uniform vec2 uBdPz;          // the projection's z row (depth of the hit)
uniform vec3 uBdClay, uBdClayW;
float bdSS( float a, float b, float x ) { float t = clamp( ( x - a ) / ( b - a ), 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
// the far terrain (model/zones/backdrop.py terrain(): the same law, exact at every step of the march)
float bdTerrain( vec2 q ) {
  vec2 d = q - uBdC0;
  float r = length( d ), a = atan( d.y, d.x );
  float wne = max( 0.0, cos( a - uBdT0.y ) ), wsw = max( 0.0, cos( a - uBdT0.z ) );
  wne *= wne; wsw *= wsw;
  float b = uBdT2.x + uBdT2.y * wsw + uBdT2.z * wne;
  float rh = uBdT2.w + uBdT3.x * wsw;
  float b2 = uBdT4.x + uBdT4.y * wsw + uBdT4.z * wne;
  float deg = mod( degrees( a ), 360.0 );
  float dl = mod( deg - uBdT5.x + 180.0, 360.0 ) - 180.0;
  float f = 1.0 + ( 1.0 - bdSS( uBdT5.y, uBdT5.z, abs( dl ) ) ) * ( uBdT5.w * dl + uBdT6.x * dl * dl );
  float base = uBdT0.x + uBdT1.y * wne * max( 0.0, r - uBdT1.x )
             + f * ( b * bdSS( uBdT1.z, uBdT1.w, r ) + b2 * clamp( ( r - uBdT1.w ) / ( rh - uBdT1.w ), 0.0, 1.0 ) );
  float n = 0.5 * sin( 5.0 * a + 1.3 ) + 0.3 * sin( 11.0 * a + 4.1 ) + 0.2 * sin( 23.0 * a + 0.7 );
  float h = uBdT0.x + ( uBdT3.y + uBdT3.z * wne ) * ( 1.0 + uBdT3.w * n );
  if ( uBdProfA.z > 1.5 ) {
    float u = clamp( ( deg - uBdProfA.x ) / uBdProfA.y, 0.0, uBdProfA.z - 1.0 );
    int i = int( min( floor( u ), uBdProfA.z - 2.0 ) );
    float pv = mix( texelFetch( uBdProfT, ivec2( i, 0 ), 0 ).r, texelFetch( uBdProfT, ivec2( i + 1, 0 ), 0 ).r, u - float( i ) );
    float a1 = uBdProfA.x + uBdProfA.y * ( uBdProfA.z - 1.0 );
    h = mix( h, pv, bdSS( uBdProfA.x - 6.0, uBdProfA.x, deg ) * ( 1.0 - bdSS( a1, a1 + 6.0, deg ) ) );
  }
  return base + ( max( h, base + 10.0 ) - base ) * bdSS( rh, uBdT0.w, r );
}
vec4 bdH4( vec2 p ) {      // hash (Hoskins): no sines, no period
  vec4 p4 = fract( vec4( p.xyxy ) * vec4( 0.1031, 0.1030, 0.0973, 0.1099 ) );
  p4 += dot( p4, p4.wzxy + 33.33 );
  return fract( ( p4.xxyz + p4.yzzw ) * p4.zywx );
}
float bdVN( vec2 p ) {     // value noise
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( bdH4( i ).x, bdH4( i + vec2( 1.0, 0.0 ) ).x, f.x ), mix( bdH4( i + vec2( 0.0, 1.0 ) ).x, bdH4( i + vec2( 1.0, 1.0 ) ).x, f.x ), f.y );
}
vec4 bdMaskAt( vec2 q ) {
  vec2 uv = ( q - uBdMaskB.xy ) / uBdMaskB.z;
  if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) return vec4( 0.0 );
  return texture2D( uBdMask, uv );
}
float bdShore( float r, float a ) {
  return smoothstep( 0.70, 0.78, cos( a - uBdT0.z ) ) * bdSS( uBdT6.z - 230.0, uBdT6.z - 130.0, r );
}
float bdFarHill( float r, float a ) { return bdSS( 1350.0, 1500.0, r ) * smoothstep( 0.25, 0.55, cos( a - uBdT0.z ) ); }
// land use at a point (slow: every few steps): x tree density, y house share, z open grass, w water (the bay)
vec4 bdLand( vec2 q ) {
  vec2 d = q - uBdC0;
  float r = length( d ), a = atan( d.y, d.x );
  float wne = max( 0.0, cos( a - uBdT0.y ) ), wsw = max( 0.0, cos( a - uBdT0.z ) );
  wne *= wne; wsw *= wsw;
  float n1 = bdVN( q / 170.0 + 3.1 ), n2 = bdVN( q / 63.0 + 7.7 ), n3 = bdVN( q / 420.0 + 1.9 );
  float flats = bdSS( 600.0, 760.0, r ) * ( 1.0 - bdSS( 1350.0, 1480.0, r ) ) * ( 1.0 - wne );
  float hills = bdSS( 1350.0, 1500.0, r );
  float dens = mix( 0.95, 0.55, flats ) * mix( 0.78, 1.15, n1 ) * mix( 0.88, 1.1, n2 );
  dens = mix( dens, 0.9 * mix( 0.6, 1.1, n1 ), hills );
  // (r10d) few roofs show through the canopy, on the flats too (p28: dense wood beyond the freeway, the town only along
  // the bay's shore; the approach frame: a handful of roofs on the wooded ridge)
  float house = mix( mix( 0.05, 0.14, wne ), 0.16, flats ) * mix( 0.6, 1.3, n3 );
  house = mix( house, 0.10, hills );
  // (r10) none of the far field's own houses within ~150 m: the zone's surveyed neighbours stand there
  house *= bdSS( 140.0, 175.0, r );
  // (toward the ridge the approach frame shows the slopes wooded to the skyline: few clearings there)
  float open = smoothstep( 0.64, 0.72, n1 * 0.6 + n3 * 0.4 ) * ( 1.0 - 0.6 * flats ) * ( 1.0 - 0.8 * wne );
  open = max( open, hills * smoothstep( 0.66, 0.74, n2 * 0.5 + n1 * 0.5 ) * 0.9 * ( 1.0 - wne ) );
  float sec = smoothstep( 0.70, 0.78, cos( a - uBdT0.z ) );
  float rhl = uBdT2.w + uBdT3.x * wsw;
  // (r10) toward the bay the flats run on as town to the shore (p28: roofs and street trees right up to the water; the
  // r5 marsh drew a pale band there), then the bay from uBdT6.z to the hills' foot - uBdT6.w, its shore ragged
  float town = sec * bdSS( 1150.0, 1250.0, r ) * ( 1.0 - bdSS( uBdT6.z - 20.0, uBdT6.z + 10.0, r ) );
  dens = mix( dens, 0.42 * mix( 0.7, 1.2, n2 ), town ); house = mix( house, 0.9, town ); open *= 1.0 - town;
  // the shore's last ~150 m: low and flat (p28's pale strip of flats right under the bay; p28's far rays come in
  // level there -- the camera stands below the lifted flats -- so anything tall hid the bay)
  float shore = bdShore( r, a );
  dens *= 1.0 - 0.9 * shore; house *= 1.0 - 0.9 * shore;
  float bay = smoothstep( 0.74, 0.80, cos( a - uBdT0.z ) ) * bdSS( uBdT6.z - 15.0, uBdT6.z + 15.0, r + 25.0 * ( n2 - 0.5 ) )
            * ( 1.0 - bdSS( rhl - uBdT6.w - 25.0, rhl - uBdT6.w, r + 40.0 * ( n1 - 0.5 ) ) );
  // (r10) the hills over the bay are ~15 km off in truth: no crowns stand on their skyline (p28 shows it smooth), the
  // slopes are shaded as a forest's mean (bdFarHill)
  float fh = bdFarHill( r, a );
  dens *= 1.0 - fh; house *= 1.0 - fh; open *= 1.0 - fh;
  return vec4( clamp( dens, 0.0, 1.0 ) * ( 1.0 - open ), house * ( 1.0 - open ), open, bay );
}

// per pixel
vec4 bdLandP = vec4( 0.0 );
float bdStreetK = 0.0;
vec4 bdYc = vec4( 0.0, 0.0, -1.0, -1.0 );      // the current house's yard (centre, half sizes); bdYa its angle
float bdYa = 0.0;
const float BD_HC = 39.0;
// the house of a 39 m cell: x exists, centre, half sizes, angle, eave; returns its roof / wall height at q (0: none)
float bdHouse( vec2 q, out vec4 hh, out vec4 hh2, out vec2 hc, out vec2 lp, out vec2 hs, out float ang ) {
  vec2 hq = q / BD_HC, hi = floor( hq );
  hh = bdH4( hi + 71.3 ); hh2 = bdH4( hi + 13.7 );
  hc = ( hi + 0.5 + ( hh.yz - 0.5 ) * 0.18 ) * BD_HC;
  ang = ( hh.w < 0.5 ? 0.0 : 1.5708 ) + ( hh2.w - 0.5 ) * 0.3;
  hs = vec2( 6.5 + 3.5 * hh2.x, 4.2 + 2.3 * hh2.y );
  vec2 dq = q - hc;
  float ca = cos( ang ), sa = sin( ang );
  lp = vec2( ca * dq.x + sa * dq.y, - sa * dq.x + ca * dq.y );
  if ( hh.x > bdLandP.y || abs( lp.x ) > hs.x || abs( lp.y ) > hs.y ) return 0.0;
  float eave = hh2.z < 0.7 ? 2.9 + 0.6 * hh2.z : 5.6 + 0.6 * hh2.z;
  return eave + 0.45 * min( hs.y - abs( lp.y ), hs.x - abs( lp.x ) );
}
// (r5) groves and low scrub over ~30-100 m: one slow field lifts / lowers the crowns together
float bdGrove( vec2 q ) { return 0.55 + 0.9 * ( bdVN( q / 70.0 + 5.3 ) * 0.65 + bdVN( q / 29.0 + 1.7 ) * 0.35 ); }
// (r10) the crowns: two jittered lattices, 14 m (the big oaks, R 4.8-8.6 m) and 6.5 m (smaller trees, R 2.3-4.2 m,
// a few conifers), each crown a LOW ellipsoid -- h / w <= 1, its vertical wall under the equator <= 0.3 R -- with 3-5
// lobes round its rim; where they overlap the higher wins, so crowns of both sizes merge into clumps.  (r5's
// cylinders + dome caps on one 6.5 m lattice read as pills / mushrooms.)  win: centre, R, T; winB: Hv, species, size
// hash, cone.  The 2 x 2 cells round q hold every crown that reaches it (R < 0.75 of a cell).
float bdLattice( vec2 q, float S, float seed, float pres, float g, float capT, vec2 rr, vec2 tk, float cnOK,
                 inout vec4 win, inout vec4 winB ) {
  vec2 p = q / S, b = floor( p - 0.5 );
  float h = 0.0;
  for ( int j = 0; j < 2; j++ ) for ( int i = 0; i < 2; i++ ) {
    vec2 c = b + vec2( float( i ), float( j ) );
    vec4 k = bdH4( c + seed );
    if ( k.w > pres ) continue;
    vec2 cc = ( c + 0.25 + 0.5 * k.xy ) * S;
    vec2 dd = q - cc;
    float d2 = dot( dd, dd );
    float R0 = mix( rr.x, rr.y, k.z ) * ( 0.86 + 0.16 * g );
    if ( d2 >= 1.25 * R0 * R0 ) continue;
    if ( bdYc.z > 0.0 ) {      // the house's yard: no crowns on it
      vec2 dq = cc - bdYc.xy;
      vec2 l = abs( vec2( cos( bdYa ) * dq.x + sin( bdYa ) * dq.y, - sin( bdYa ) * dq.x + cos( bdYa ) * dq.y ) );
      if ( l.x < bdYc.z + 3.0 && l.y < bdYc.w + 3.5 ) continue;
    }
    float sy = fract( cc.y / BD_HC );
    if ( bdStreetK > 0.0 && ( sy < 0.08 || sy > 0.92 ) && mod( floor( cc.y / BD_HC + 0.5 ), 2.0 ) < 0.5 ) continue;
    // lobes: Re( z^3 e^i.a ) .. Re( z^5 e^i.b ) of the unit direction (no atan)
    vec2 v = dd * inversesqrt( max( d2, 1e-6 ) );
    vec2 z2 = vec2( v.x * v.x - v.y * v.y, 2.0 * v.x * v.y );
    vec2 z3 = vec2( z2.x * v.x - z2.y * v.y, z2.x * v.y + z2.y * v.x );
    vec2 z5 = vec2( z3.x * z2.x - z3.y * z2.y, z3.x * z2.y + z3.y * z2.x );
    float pa = 6.283 * k.y, pb = 6.283 * fract( k.x * 3.7 );
    float lob = mix( z3.x * cos( pa ) - z3.y * sin( pa ), z5.x * cos( pb ) - z5.y * sin( pb ), fract( k.z * 5.3 ) );
    float R = R0 * ( 0.89 + 0.11 * lob );
    if ( d2 >= R * R ) continue;
    float sp = fract( k.y * 13.7 + k.x * 5.3 );
    float cn = cnOK * step( 0.70, sp );      // (r10) p28's mid canopy: many tall conifers among the oaks
    if ( cn > 0.5 ) { R *= 0.62; if ( d2 >= R * R ) continue; }
    float T = R * mix( tk.x, tk.y, fract( k.z * 7.31 + k.y * 3.17 ) ) * ( 0.72 + 0.3 * g );
    T = cn > 0.5 ? max( T, 3.6 * R ) : T;
    T = min( T, capT );
    // broad, flattened domes: Hv 0.5-0.8 R, the wall under the equator ~0.25 R
    float Hv = cn > 0.5 ? T : clamp( T - 0.25 * R, min( 0.5 * R, T ), min( 0.8 * R, T ) );
    float hg = cn > 0.5 ? T * ( 1.0 - sqrt( d2 ) / R ) : T - Hv + Hv * sqrt( 1.0 - d2 / ( R * R ) );
    if ( hg > h ) { h = hg; win = vec4( cc, R, T ); winB = vec4( Hv, sp, k.z, cn ); }
  }
  return h;
}
// the crowns' LOD by the pixel's footprint fp (m): a lattice whose crowns are only a few pixels across fades into its
// mean canopy (no sub-pixel crowns: r5's stipple / shimmer)
vec2 bdLod( float fp ) { return vec2( smoothstep( 2.4, 6.0, fp ), smoothstep( 0.9, 2.2, fp ) ); }
float bdMeanB( float dens, float g, float capT ) { return min( dens * 5.0 * ( 0.7 + 0.3 * g ), capT ); }
float bdMeanS( float dens, float g, float capT ) { return min( dens * 3.4 * ( 0.7 + 0.3 * g ), capT ); }
// the height of the field over the ground at q (model x, y); ramp: the layer's share at the sheet's inner edge
float bdField( vec2 q, float ramp, vec4 m, float fp ) {
  vec4 hh, hh2; vec2 hc, lp, hs; float ang;
  float free = ( 1.0 - m.r ) * ( 1.0 - m.g ) * ( 1.0 - m.b ) * ( 1.0 - bdLandP.w );
  float h = bdHouse( q, hh, hh2, hc, lp, hs, ang ) * free;
  bdYc = hh.x <= bdLandP.y ? vec4( hc, hs ) : vec4( 0.0, 0.0, -1.0, -1.0 ); bdYa = ang;
  float dens = bdLandP.x * free * ramp * ramp;
  if ( dens < 0.01 ) return h;
  float g = bdGrove( q );
  float capT = ( uBdL.z - 1.0 ) * ramp + 1.0;
  vec2 lod = bdLod( fp );
  vec4 w1 = vec4( 0.0 ), w2 = vec4( 0.0 );
  float hB = lod.x < 1.0 ? bdLattice( q, 14.0, 17.0, dens * 0.80, g, capT, vec2( 4.8, 8.6 ), vec2( 0.75, 1.05 ), 0.0, w1, w2 ) : 0.0;
  float hS = lod.y < 1.0 ? bdLattice( q, 6.5, 0.0, dens * 0.72, g, capT, vec2( 2.3, 4.2 ), vec2( 1.0, 1.55 ), 1.0, w1, w2 ) : 0.0;
  return max( h, max( mix( hB, bdMeanB( dens, g, capT ), lod.x ), mix( hS, bdMeanS( dens, g, capT ), lod.y ) ) );
}
`;

const FAR_MAIN = /* glsl */`
vec3 bdHit = vBdP;
vec3 bdN = vec3( 0.0, 1.0, 0.0 );
vec3 bdAlb = vec3( 0.1 );
float bdAO = 1.0, bdSunVis = 1.0, bdHaze = 0.0, bdWater = 0.0, bdCrown = 0.0;
vec3 bdHazeCol = vec3( 0.8 );
{
  vec3 V = normalize( vBdP - cameraPosition );
  vec2 q0 = vec2( vBdP.x, - vBdP.z ), vq = vec2( V.x, - V.z );
  float pix = max( length( fwidth( V ) ), 1e-5 );      // one pixel (rad)
  float dist0 = length( vBdP - cameraPosition );
  float rimR = uBdT0.w;
  // (r10) the march: exact terrain at every step, out to where the ray leaves the rim in plan (a ray still above the
  // land there is sky: the skyline is the rim's, smooth); r5 interpolated the terrain over 8 steps and capped the
  // march at 420 m, which stepped the skyline along the sheet's facets
  float tRim = 1e5;
  {
    vec2 o = q0 - uBdC0;
    float a2 = dot( vq, vq ), b2 = dot( o, vq ), c2 = dot( o, o ) - rimR * rimR, disc = b2 * b2 - a2 * c2;
    if ( a2 > 1e-8 && disc > 0.0 ) tRim = max( ( - b2 + sqrt( disc ) ) / a2, 0.0 );
  }
  float g0 = bdTerrain( q0 );
  vec2 gg = vec2( bdTerrain( q0 + vec2( 2.0, 0.0 ) ) - g0, bdTerrain( q0 + vec2( 0.0, 2.0 ) ) - g0 ) * 0.5;
  float sink = - ( V.y - dot( gg, vq ) );           // how fast the ray nears the ground per metre along it
  float above = vBdP.y - g0;
  // a ground estimate only for steep rays (the top-down views); any other ray marches to the rim (r10: a short
  // estimate on the hills' slopes ended rays in mid-air -- shaded as hill -- and stepped the skyline)
  float tG = V.y < -0.05 && sink > 1e-3 ? 1.6 * max( above, 0.0 ) / sink + 6.0 : 1e5;
  bool toRim = tRim <= tG;
  float tEnd = min( min( tRim, tG ), 6000.0 );
  // world-anchored jitter (r5's was screen-anchored: it crawled over the land as the camera moved)
  float jit = bdH4( floor( q0 * 8.0 ) + 0.37 ).x;
  float t = 0.0, tHit = -1.0, tPrev = 0.0, sHit = 1.0;
  float ramp = 1.0;
  bool hit = false;
  bdLandP = bdLand( q0 );
  bdStreetK = smoothstep( 0.30, 0.45, bdLandP.y );
  for ( int i = 0; i <= 56; i++ ) {
    float s = ( float( i ) + jit ) / 56.0;
    t = i == 56 ? tEnd : tEnd * s * ( 0.3 + 0.7 * s );      // dense near the start, where the detail is
    vec2 q = q0 + vq * t;
    if ( mod( float( i ), 4.0 ) < 0.5 ) { bdLandP = bdLand( q ); bdStreetK = smoothstep( 0.30, 0.45, bdLandP.y ); }
    float hz = vBdP.y + V.y * t - bdTerrain( q );
    if ( hz <= 0.0 ) { tHit = t; sHit = s; hit = true; break; }
    if ( hz < uBdL.z + 0.5 ) {
      float rr = length( q - uBdC0 );
      ramp = clamp( ( rr - uBdL.x ) / ( uBdL.y - uBdL.x ), 0.0, 1.0 );
      // the LOD's footprint: the pixel's, or the step's where that is coarser (a crown between two samples is
      // only a guess: it goes into the mean canopy)
      float fpS = max( ( dist0 + t ) * pix, 0.3 * tEnd * ( 0.3 + 1.4 * s ) / 56.0 );
      if ( hz <= bdField( q, ramp, bdMaskAt( q ), fpS ) ) { tHit = t; sHit = s; hit = true; break; }
    }
    tPrev = t;
  }
  if ( ! hit ) {
    if ( toRim ) discard;                              // past the rim: the sky
    tHit = tEnd;
  }
  float fpStep = 0.3 * tEnd * ( 0.3 + 1.4 * min( sHit, 1.0 ) ) / 56.0;
  for ( int i = 0; i < 7; i++ ) {      // refine between the last step above and the first below
    float tm = 0.5 * ( tPrev + tHit );
    vec2 q = q0 + vq * tm;
    float rr = length( q - uBdC0 );
    float rp = clamp( ( rr - uBdL.x ) / ( uBdL.y - uBdL.x ), 0.0, 1.0 );
    float hz = vBdP.y + V.y * tm - bdTerrain( q );
    if ( hz <= 0.0 || hz <= bdField( q, rp, bdMaskAt( q ), max( ( dist0 + tm ) * pix, fpStep ) ) ) tHit = tm; else tPrev = tm;
  }
  vec2 qh = q0 + vq * tHit;
  float rh = length( qh - uBdC0 );
  if ( rh > rimR + 1.0 ) discard;
  float gh = bdTerrain( qh );
  float hz = vBdP.y + V.y * tHit - gh;
  float fpPix = ( dist0 + tHit ) * pix, fpH = max( fpPix, fpStep );      // the pixel's footprint; the LOD's
  bdHit = vec3( qh.x, gh + max( hz, 0.0 ), - qh.y );
  gg = vec2( bdTerrain( qh + vec2( 2.0, 0.0 ) ) - gh, bdTerrain( qh + vec2( 0.0, 2.0 ) ) - gh ) * 0.5;
  vec3 nT = normalize( vec3( - gg.x, - gg.y, 1.0 ) );        // the ground's normal (model axes)
  bdLandP = bdLand( qh ); bdStreetK = smoothstep( 0.30, 0.45, bdLandP.y );
  ramp = clamp( ( rh - uBdL.x ) / ( uBdL.y - uBdL.x ), 0.0, 1.0 );
  vec4 m = bdMaskAt( qh );
  float free = ( 1.0 - m.r ) * ( 1.0 - m.g ) * ( 1.0 - m.b ) * ( 1.0 - bdLandP.w );
  // ---- what was hit: the winning crown (or its lattice's mean canopy), a house, the ground
  vec4 hh, hh2; vec2 hc, lp, hs; float ang;
  float hHouse = bdHouse( qh, hh, hh2, hc, lp, hs, ang ) * free;
  bdYc = hh.x <= bdLandP.y ? vec4( hc, hs ) : vec4( 0.0, 0.0, -1.0, -1.0 ); bdYa = ang;
  float dens = bdLandP.x * free * ramp * ramp;
  float grove = bdGrove( qh );
  float capT = ( uBdL.z - 1.0 ) * ramp + 1.0;
  vec2 lod = bdLod( fpH );
  vec4 wB = vec4( 0.0 ), wB2 = vec4( 0.0 ), wS = vec4( 0.0 ), wS2 = vec4( 0.0 );
  float hB = dens > 0.01 ? bdLattice( qh, 14.0, 17.0, dens * 0.80, grove, capT, vec2( 4.8, 8.6 ), vec2( 0.75, 1.05 ), 0.0, wB, wB2 ) : 0.0;
  float hS = dens > 0.01 ? bdLattice( qh, 6.5, 0.0, dens * 0.72, grove, capT, vec2( 2.3, 4.2 ), vec2( 1.0, 1.55 ), 1.0, wS, wS2 ) : 0.0;
  float eB = mix( hB, bdMeanB( dens, grove, capT ), lod.x ), eS = mix( hS, bdMeanS( dens, grove, capT ), lod.y );
  bool big = eB >= eS;
  // (r10d) the SHADING's level of detail follows the pixel's footprint only: where the march's step was coarser than
  // the crowns (grazing rays over a far forest: steps of 15-55 m) it hit the mean canopy, and r10c shaded that as one
  // smooth surface -- the approach frame's wooded ridge read as a bare olive plain.  There the crown under the pixel
  // (the taller of the two lattices' at qh) is drawn on the mean surface as a texture, and the gaps between crowns dark
  vec2 lodS = bdLod( fpPix * 1.5 );
  float geo = max( lod.x, lod.y );
  bool bigS = geo > 0.5 ? hB >= hS : big;
  vec4 w = bigS ? wB : wS, w2 = bigS ? wB2 : wS2;
  float lk = bigS ? lodS.x : lodS.y, best = max( eB, eS );
  float gapK = 0.0;
  if ( ( bigS ? hB : hS ) < 0.05 ) { gapK = geo * ( 1.0 - min( lodS.x, lodS.y ) ); lk = 1.0; }      // a gap / the mean canopy
  float wne = bdWne( qh );
  float tone = bdVN( qh / 23.0 ) * 0.6 + bdVN( qh / 9.0 + 3.3 ) * 0.4;
  // species by GROVES (a slow field at the crown's centre, so neighbours share their kind), a little per crown
  vec2 ck = lk < 1.0 ? w.xy : qh;
  float gN = bdVN( ck / 52.0 + 4.7 );
  float sv = clamp( gN + ( ( lk < 1.0 ? w2.y : 0.5 ) - 0.5 ) * 0.35, 0.0, 1.0 );
  // (warmer than r5's: the sky's light on the crowns' tops had turned them blue-grey -- p28's mid canopy 107 101 80)
  vec3 olive = vec3( 0.072, 0.082, 0.038 ), dark = vec3( 0.042, 0.055, 0.025 ), blue = vec3( 0.058, 0.068, 0.043 ),
       yell = vec3( 0.095, 0.098, 0.040 );      // (r10d: less yellow under the hotspot law)
  vec3 leafC = sv < 0.34 ? olive : sv < 0.58 ? dark : sv < 0.74 ? blue : sv < 0.88 ? olive * 1.1 : yell;      // (r10d: fewer yellow)
  // bare winter crowns (p28 toward the bay, February): coherent stands, none toward the ridge (the spring approach
  // frame shows every crown in leaf); their twigs let the floor show through -- a fractional cover, as albedo
  float bare = smoothstep( 0.62, 0.78, bdVN( ck / 85.0 + 1.3 ) + ( ( lk < 1.0 ? w2.z : 0.5 ) - 0.5 ) * 0.25 ) * ( 1.0 - wne );
  vec3 floorC = vec3( 0.060, 0.058, 0.042 );
  vec3 bareC = mix( vec3( 0.125, 0.104, 0.088 ), floorC, 0.35 );
  if ( hz > 0.08 && best >= hHouse - 0.05 && best > 0.05 ) {
    // a crown
    float R = max( w.z, 0.1 ), T = w.w, Hv = max( w2.x, 0.1 );
    vec2 u = ( qh - w.xy ) / R;
    float uu = dot( u, u );
    float s = sqrt( max( 1.0 - uu, 0.0 ) );
    bool cone = w2.w > 0.5;
    vec3 nm;
    float ao;
    if ( cone ) { nm = normalize( vec3( u * T / R, length( u ) + 1e-3 ) ); ao = mix( 0.62, 1.0, s ); }
    else if ( geo < 0.5 && hz < T - Hv - 0.05 ) { nm = normalize( vec3( u, 0.12 ) ); ao = 0.66; }     // the short wall
    else { nm = normalize( vec3( u / R, s / Hv ) ); ao = mix( 0.72, 1.0, smoothstep( 0.0, 0.9, s ) ); }      // radial
    // sprays (~1.4 m) and lobes (~3.5 m) on the crown, each octave only where it is bigger than a few pixels
    float k1 = 1.0 - smoothstep( 0.22, 0.6, fpPix ), k2 = 1.0 - smoothstep( 0.7, 1.8, fpPix );
    vec2 lq = qh / 1.4, lq2 = qh / 3.5 + 7.1;
    vec2 lg = vec2( bdVN( lq + vec2( 0.5, 0.0 ) ) - bdVN( lq - vec2( 0.5, 0.0 ) ), bdVN( lq + vec2( 0.0, 0.5 ) ) - bdVN( lq - vec2( 0.0, 0.5 ) ) );
    vec2 lg2 = vec2( bdVN( lq2 + vec2( 0.5, 0.0 ) ) - bdVN( lq2 - vec2( 0.5, 0.0 ) ), bdVN( lq2 + vec2( 0.0, 0.5 ) ) - bdVN( lq2 - vec2( 0.0, 0.5 ) ) );
    nm = normalize( nm + vec3( - lg * 2.4 * k1 - lg2 * 1.5 * k2, 0.0 ) );
    // clumps of foliage with darker gaps between them (band-limited like the sprays): no smooth bubble
    nm = normalize( mix( nm, nT, lk ) );
    bdN = vec3( nm.x, nm.z, - nm.y );
    vec3 alb = cone ? vec3( 0.024, 0.036, 0.026 ) : mix( leafC, bareC, bare );
    float var = lk < 1.0 ? 0.80 + 0.40 * fract( w2.z * 5.7 + w2.y * 3.1 ) : 1.0;
    float clump = smoothstep( 0.2, 0.8, bdVN( qh / 1.8 + 2.9 ) ) * 0.6 + smoothstep( 0.15, 0.85, bdVN( qh / 0.7 + 5.1 ) ) * 0.4 * k1;
    bdAlb = alb * mix( var, 1.0, lk ) * ( 0.88 + 0.24 * tone ) * mix( 1.0, 0.62 + 0.55 * clump, k2 );
    bdAO = mix( mix( ao, 1.0, 0.15 * bare ), 0.80, lk );
    // a gap between crowns seen on the mean canopy: the shaded floor / lower crowns
    bdAlb = mix( bdAlb, mix( dark, floorC, 0.4 ) * 0.8, gapK );
    bdAO = mix( bdAO, 0.5, gapK );
    bdCrown = 1.0;
  } else if ( hHouse > 0.05 && hz > 0.08 ) {
    // a house: roof planes (hip) or a wall
    float eave = hh2.z < 0.7 ? 2.9 + 0.6 * hh2.z : 5.6 + 0.6 * hh2.z;
    float ca = cos( ang ), sa = sin( ang );
    vec3 nl;
    if ( hz < eave - 0.05 ) {
      vec2 e = hs - abs( lp );
      nl = e.x < e.y ? vec3( sign( lp.x ), 0.0, 0.0 ) : vec3( 0.0, sign( lp.y ), 0.0 );
      vec3 wall = hh2.y < 0.55 ? vec3( 0.62, 0.60, 0.56 ) : hh2.y < 0.8 ? vec3( 0.48, 0.45, 0.40 ) : vec3( 0.30, 0.30, 0.29 );
      float win = step( 0.95, hz ) * step( hz, 2.1 ) + ( eave > 5.0 ? step( 3.8, hz ) * step( hz, 4.9 ) : 0.0 );
      float along = e.x < e.y ? lp.y : lp.x;
      win *= step( 0.45, fract( along / 3.1 ) ) * ( 1.0 - smoothstep( 0.3, 0.6, fpPix ) );
      bdAlb = mix( wall * mix( 1.0, 0.8, smoothstep( 0.3, 0.6, fpPix ) ), vec3( 0.03, 0.035, 0.04 ), win * 0.85 );
      bdAO = 0.8;
    } else {
      vec2 e = hs - abs( lp );
      nl = e.y < e.x ? normalize( vec3( 0.0, sign( lp.y ) * 0.45, 1.0 ) ) : normalize( vec3( sign( lp.x ) * 0.45, 0.0, 1.0 ) );
      float rt = fract( hh.z * 9.1 + hh2.x * 3.7 );
      // (r10) p28: grey and dark roofs, a few light ones, tile rare (r5's many terracotta roofs read as a toy town)
      bdAlb = rt < 0.45 ? vec3( 0.13, 0.13, 0.135 ) : rt < 0.57 ? vec3( 0.28, 0.17, 0.12 ) : rt < 0.85 ? vec3( 0.075, 0.075, 0.085 ) : vec3( 0.40, 0.38, 0.34 );
      bdAlb *= 0.9 + 0.2 * tone;
    }
    vec3 nm = vec3( ca * nl.x - sa * nl.y, sa * nl.x + ca * nl.y, nl.z );
    bdN = vec3( nm.x, nm.z, - nm.y );
  } else {
    // the ground: lawns and dry grass round the houses, the forest floor under the crowns, fields, roads, water
    bdN = vec3( nT.x, nT.z, - nT.y );
    vec3 lawn = mix( vec3( 0.075, 0.12, 0.035 ), vec3( 0.13, 0.15, 0.06 ), tone );
    vec3 dry = mix( vec3( 0.20, 0.18, 0.11 ), vec3( 0.13, 0.14, 0.07 ), tone );
    vec3 g = mix( mix( floorC, lawn, min( bdLandP.y * 1.5, 1.0 ) ), dry, bdLandP.z * 0.6 );
    // (r10) the fields: 30-60 m patches of straw and green, darker mown strips across each (r5: one flat pale mint)
    {
      float pn = bdVN( qh / 45.0 + 2.2 ) * 0.7 + bdVN( qh / 17.0 + 8.1 ) * 0.3;
      vec3 fc = mix( vec3( 0.150, 0.140, 0.075 ), vec3( 0.070, 0.115, 0.038 ), smoothstep( 0.38, 0.62, pn ) );
      vec2 cell = floor( qh / 55.0 );
      float th = 6.283 * bdH4( cell + 3.3 ).x;
      float strip = 0.5 + 0.5 * sin( dot( qh, vec2( cos( th ), sin( th ) ) ) * 6.283 / 6.0 );
      fc *= mix( 1.0, 0.84 + 0.16 * strip, 1.0 - smoothstep( 0.5, 1.6, fpPix ) );
      g = mix( g, fc, m.r );
    }
    float st = 0.0;
    { vec2 hq = qh / BD_HC; float sy = fract( hq.y ); st = bdStreetK * step( mod( floor( hq.y + 0.5 ), 2.0 ), 0.5 ) * ( 1.0 - smoothstep( 0.055, 0.07, min( sy, 1.0 - sy ) ) ); }
    g = mix( g, vec3( 0.075, 0.075, 0.078 ), st );
    g = mix( g, vec3( 0.20, 0.20, 0.195 ), m.b );      // the freeway (concrete, light in p28)
    float aq = atan( qh.y - uBdC0.y, qh.x - uBdC0.x );
    float fh = bdFarHill( rh, aq );
    g = mix( g, vec3( 0.040, 0.052, 0.036 ) * ( 0.75 + 0.5 * tone ), fh );      // the far hills' forest, as a mean
    g = mix( g, mix( vec3( 0.22, 0.215, 0.20 ), vec3( 0.15, 0.15, 0.14 ), tone ), bdShore( rh, aq ) * ( 1.0 - bdLandP.w ) );
    bdAlb = g;
    bdWater = max( m.a, bdLandP.w );
    bdAO = mix( 0.62, 1.0, max( bdLandP.z, m.r ) );
    bdHit.y += 0.04;      // over zone ground's flat far plane where they coincide (no fighting)
  }
  #ifdef BD_CLAY
    bdAlb = bdWater > 0.5 ? uBdClayW : uBdClay;
  #endif
  // ---- shadows of the crowns / houses: a short march toward the sun
  vec3 sunW = bdSunW();
  {
    vec2 sq = vec2( sunW.x, - sunW.z );
    float vis = 1.0;
    float z0 = max( hz, 0.0 ) + 0.15;
    for ( int i = 0; i < 4; i++ ) {
      float ts = float( i * i + i + 1 ) * 1.3;          // 1.3, 3.9, 9.1, 16.9 m along the sun's ray
      vec2 q = qh + sq * ts;
      float zr = gh + z0 + sunW.y * ts - bdTerrain( q );
      float rr = length( q - uBdC0 );
      float rp = clamp( ( rr - uBdL.x ) / ( uBdL.y - uBdL.x ), 0.0, 1.0 );
      vis = min( vis, smoothstep( -0.6, 0.6, zr - bdField( q, rp, bdMaskAt( q ), fpH ) ) );
    }
    bdSunVis = mix( vis, 1.0, 0.5 * lk * step( 0.05, best ) );
  }
  // (r10d) a canopy's phase law: the leaves the camera sees are the sunlit ones when the sun stands behind it (the
  // hotspot) and the shaded ones when it looks toward the sun -- the approach frame looks at az 34 into a sun at az 33 /
  // el 59 (its ridge forest 46-59; r10c's smooth Lambert crowns 100-114), p28 has the sun behind-left (its mid canopy
  // 86-92 against 65-72)
  {
    float hot = dot( normalize( cameraPosition - bdHit ), sunW );
    float ph = smoothstep( -0.6, 0.6, hot );
    #ifdef BD_CLAY
      bdSunVis *= mix( 1.0, mix( 0.70, 1.15, ph ), bdCrown );      // the clay: a milder law (one material, as the near trees)
    #else
      bdSunVis *= mix( 1.0, mix( 0.40, 1.40, ph ), bdCrown );
      bdAlb *= mix( 1.0, mix( 0.72, 1.22, ph ), bdCrown );
    #endif
  }
  // ---- aerial perspective
  float dist = length( bdHit - cameraPosition );
  float wsw = bdWsw( qh );
  bdHaze = bdHazeK( dist, wsw );
  bdHazeCol = bdAir( normalize( bdHit - cameraPosition ) );
  float hill = bdSS( uBdT2.w + uBdT3.x * max( 0.0, cos( atan( qh.y - uBdC0.y, qh.x - uBdC0.x ) - uBdT0.z ) ), uBdT0.w, rh );
  {
    // (r10) the flats under p28's haze are warm grey (99 98 93), the hills a deep blue-green (110-150 148-185 191-217):
    // the air over the flats warmer, the hills' haze held to ~0.6 (r5's 0.86 washed them out to the sky's pale blue)
    float warm = wsw * bdSS( 650.0, 1000.0, rh ) * ( 1.0 - hill );
    bdHazeCol *= mix( vec3( 1.0 ), vec3( 1.04, 0.99, 0.90 ), warm );
    bdHaze = mix( bdHaze, clamp( bdHaze, 0.50, 0.62 ), hill * ( 1.0 - wne ) );
    bdHazeCol = mix( bdHazeCol, bdHazeCol * vec3( 0.80, 0.90, 1.0 ), hill * ( 1.0 - wne ) );
  }
  if ( bdWater > 0.5 ) {      // the bay: the sky it mirrors, faint ripples
    vec3 rd = reflect( normalize( bdHit - cameraPosition ), vec3( 0.0, 1.0, 0.0 ) );
    vec3 sky = bdDome( rd ) * vec3( 0.95, 0.99, 1.03 ) * ( 0.97 + 0.04 * bdVN( qh / vec2( 30.0, 6.0 ) ) );
    #ifdef BD_CLAY
      sky = mix( sky, uBdClayW, 0.5 );
    #endif
    bdHazeCol = mix( bdHazeCol, sky, smoothstep( 0.5, 0.9, bdWater ) );
    bdHaze = max( bdHaze, 0.96 * smoothstep( 0.5, 0.9, bdWater ) );
  }
  #ifdef BD_CLAY
    bdHaze *= 0.75;
  #endif
  #if __VERSION__ >= 300
  {
    float zv = ( viewMatrix * vec4( bdHit, 1.0 ) ).z;
    gl_FragDepth = clamp( 0.5 * ( uBdPz.x * zv + uBdPz.y ) / ( - zv ) + 0.5, 0.0, 1.0 );
  }
  #endif
}
diffuseColor.rgb = bdAlb;
`;

function farField(ctx, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  m.color.setRGB(1, 1, 1);
  m.envMapIntensity = 0.85;
  const U = Object.assign({
    uBdT0: { value: new THREE.Vector4() }, uBdT1: { value: new THREE.Vector4() }, uBdT2: { value: new THREE.Vector4() },
    uBdT3: { value: new THREE.Vector4() }, uBdT4: { value: new THREE.Vector4() }, uBdT5: { value: new THREE.Vector4(0, 1, 2, 0) },
    uBdT6: { value: new THREE.Vector4(0, 0, 1440, 40) }, uBdL: { value: new THREE.Vector4(88, 104, 15, 0) },
    uBdProfT: { value: null }, uBdProfA: { value: new THREE.Vector3(0, 1, 0) },
    uBdC0: { value: new THREE.Vector2() }, uBdMask: { value: null }, uBdMaskB: { value: new THREE.Vector3(0, 0, 1) },
    uBdPz: { value: new THREE.Vector2(-1, -0.2) },
    uBdClay: { value: new THREE.Vector3(0.80, 0.79, 0.76) }, uBdClayW: { value: new THREE.Vector3(0.47, 0.65, 0.73) },
  }, SKY_U);
  if (opts.clay) {      // white mode: the clay's colours (materials.js CLAY / CLAY_WATER), the same relief and haze
    const c = (opts.clay.color || new THREE.Color(0xe9e7e2)), w = new THREE.Color(0xb7d3df);
    U.uBdClay.value.set(c.r, c.g, c.b);
    U.uBdClayW.value.set(w.r, w.g, w.b);
    m.defines = { BD_CLAY: '' };
  }
  U.uBdMask.value = emptyMask();
  U.uBdProfT.value = profTex(null);
  m.userData.backdrop = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBdP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBdP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    const lights = THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight );\n\t\tif ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= bdSunVis;');
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', HAZE_PARS + FAR_PARS + '\nvoid main() {')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FAR_MAIN)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( ( viewMatrix * vec4( bdN, 0.0 ) ).xyz );')
      .replace('#include <lights_fragment_begin>', lights)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= bdAO;\nreflectedLight.indirectSpecular *= bdAO;\nreflectedLight.directDiffuse *= mix( 1.0, bdAO, 0.5 );')
      .replace('#include <tonemapping_fragment>', '#include <tonemapping_fragment>\n' + HAZE_OUT);
  };
  m.onBeforeRender = (renderer, scene, camera, geometry, object) => {
    U.uBdExp.value = renderer.toneMappingExposure;
    const e = camera.projectionMatrix.elements;
    U.uBdPz.value.set(e[10], e[14]);
    if (!m.userData.bdReady) {
      let o = object;
      while (o && !(o.userData && o.userData.bd)) o = o.parent;
      if (o) { m.userData.bdReady = true; setup(U, o.userData.bd); if (ctx.changed) ctx.changed(); }
    }
  };
  m.customProgramCacheKey = () => (opts.clay ? 'h2-backdrop-far-clay-3' : 'h2-backdrop-far-3');
  return m;
}

function profTex(prof) {
  const d = new Float32Array(NPROF * 4);
  if (prof) for (let i = 0; i < Math.min(NPROF, prof.length); i++) d[4 * i] = prof[i];
  const t = new THREE.DataTexture(d, NPROF, 1, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

function emptyMask() {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

// the zone's description of the far field (part extras 'bd') -> uniforms + the plan mask:
// R the open fields, G the clearings round the zone's houses, B roads, A water
const MASKS = new Map();      // one mask per description (the clay and the look share it)
function setup(U, bd) {
  const T = bd.terr;
  U.uBdC0.value.set(bd.c[0], bd.c[1]);
  U.uBdT0.value.set(T.z0, T.aNE, T.aSW, T.rim);
  U.uBdT1.value.set(T.foot[0], T.foot[1], T.flat[0], T.flat[1]);
  U.uBdT2.value.set(T.B[0], T.B[1], T.B[2], T.rh[0]);
  U.uBdT3.value.set(T.rh[1], T.H[0], T.H[1], T.H[2]);
  U.uBdT4.value.set(T.B2[0], T.B2[1], T.B2[2], 0);
  const tl = T.tilt || [0, 1, 2, 0, 0], by = T.bay || [1440, 40];
  U.uBdT5.value.set(tl[0], tl[1], tl[2], tl[3]);
  U.uBdT6.value.set(tl[4], 0, by[0], by[1]);
  if (T.prof && T.prof.length > 3) {
    const k = Math.min(NPROF, T.prof.length - 2);
    U.uBdProfT.value = profTex(T.prof.slice(2));
    U.uBdProfA.value.set(T.prof[0], T.prof[1], k);
  }
  U.uBdL.value.set(bd.rs, bd.rr, bd.hmax, 0);
  const M = bd.mask, n = M.n, x0 = M.c[0] - M.half, y0 = M.c[1] - M.half, s = (2 * M.half) / n;
  U.uBdMaskB.value.set(x0, y0, 2 * M.half);
  if (MASKS.has(bd)) { U.uBdMask.value = MASKS.get(bd); return; }
  const d = new Uint8Array(n * n * 4);
  const put = (i, j, ch, v) => { const k = 4 * (j * n + i) + ch; if (v > d[k]) d[k] = v; };
  const tx = (x) => (x - x0) / s - 0.5, ty = (y) => (y - y0) / s - 0.5;
  const fillPoly = (pts, ch, grow = 0) => {
    let a = 1e9, b = -1e9, c = 1e9, e = -1e9;
    for (let k = 0; k < pts.length; k += 2) { a = Math.min(a, pts[k]); b = Math.max(b, pts[k]); c = Math.min(c, pts[k + 1]); e = Math.max(e, pts[k + 1]); }
    const i0 = Math.max(0, Math.floor(tx(a - grow))), i1 = Math.min(n - 1, Math.ceil(tx(b + grow)));
    const j0 = Math.max(0, Math.floor(ty(c - grow))), j1 = Math.min(n - 1, Math.ceil(ty(e + grow)));
    const np = pts.length / 2;
    for (let j = j0; j <= j1; j++) {
      const y = y0 + (j + 0.5) * s;
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * s;
        let inside = false;
        for (let k = 0, l = np - 1; k < np; l = k++) {
          const xk = pts[2 * k], yk = pts[2 * k + 1], xl = pts[2 * l], yl = pts[2 * l + 1];
          if ((yk > y) !== (yl > y) && x < (xl - xk) * (y - yk) / (yl - yk) + xk) inside = !inside;
        }
        if (inside) put(i, j, ch, 255);
      }
    }
  };
  for (const f of bd.fields || []) fillPoly(f, 0);
  for (const r of bd.clear || []) {      // [x, y, half length, half width, angle deg]
    const [cx, cy, hx, hy, ang] = r, ca = Math.cos(ang * Math.PI / 180), sa = Math.sin(ang * Math.PI / 180);
    const pts = [];
    for (const [u, v] of [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]]) pts.push(cx + ca * u - sa * v, cy + sa * u + ca * v);
    fillPoly(pts, 1);
  }
  for (const p of bd.clearPolys || []) fillPoly(p, 1);      // (r10) irregular yards / meadow edges
  for (const p of bd.pools || []) fillPoly(p, 1);
  for (const rd of bd.roads || []) {      // [width, x, y, x, y, ...]
    const w = rd[0] / 2;
    for (let k = 1; k + 3 < rd.length; k += 2) {
      const ax = rd[k], ay = rd[k + 1], bx = rd[k + 2], by2 = rd[k + 3];
      const i0 = Math.max(0, Math.floor(tx(Math.min(ax, bx) - w - s))), i1 = Math.min(n - 1, Math.ceil(tx(Math.max(ax, bx) + w + s)));
      const j0 = Math.max(0, Math.floor(ty(Math.min(ay, by2) - w - s))), j1 = Math.min(n - 1, Math.ceil(ty(Math.max(ay, by2) + w + s)));
      const vx = bx - ax, vy = by2 - ay, l2 = vx * vx + vy * vy;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * s, y = y0 + (j + 0.5) * s;
        const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / l2));
        const dd = Math.hypot(x - ax - t * vx, y - ay - t * vy);
        if (dd < w) put(i, j, 2, 255);
      }
    }
  }
  const tex = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  MASKS.set(bd, tex);
  U.uBdMask.value = tex;
}

// ---- far conifers / houses: plain materials hazed like the far field -----------------------------------------------------
function hazed(ctx, color, rough = 0.9) {
  const m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: 0 });
  m.color.setRGB(color[0], color[1], color[2], THREE.LinearSRGBColorSpace);
  const U = Object.assign({ uBdC0: { value: new THREE.Vector2(-5, -10) } }, SKY_U);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBdP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBdP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', HAZE_PARS + '\nvoid main() {')
      .replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>
      float bdHaze = bdHazeK( length( vBdP - cameraPosition ), bdWsw( vec2( vBdP.x, - vBdP.z ) ) );
      vec3 bdHazeCol = bdAir( normalize( vBdP - cameraPosition ) );
      ` + HAZE_OUT);
  };
  m.onBeforeRender = (renderer) => { U.uBdExp.value = renderer.toneMappingExposure; };
  m.customProgramCacheKey = () => 'h2-backdrop-hazed-1';
  return m;
}

// (r10) the neighbours: the tile less orange and mottled (p28's B: 196 166 152, the model's r5 222 157 112), the slate
// mottled, dark glazing / doors, a light garage door, the pool coping
function nbTile(ctx, color = [0.48, 0.25, 0.14]) {
  return surface(ctx, { color, roughness: 1.0, ...grooveTex(ctx, 'nbtile', true, 0.3, 0.1, 0.04),
    macro: { s1: 2.3, s2: 9, amount: 0.34, tint: [1.12, 0.96, 0.86], tintAmount: 0.6 } });
}
function nbSlate(ctx) {
  return surface(ctx, { color: [0.17, 0.175, 0.19], roughness: 0.9, ...grooveTex(ctx, 'nbslate', true, 0.22, 0.03, 0.01),
    macro: { s1: 1.7, s2: 6.5, amount: 0.38, tint: [1.15, 1.02, 0.86], tintAmount: 0.5 } });
}
function nbGlass(ctx) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0 });
  m.color.setRGB(0.025, 0.03, 0.035, THREE.LinearSRGBColorSpace);
  return m;
}

export function register(lib) {
  lib.add('pl_far_canopy', (ctx) => farField(ctx), { noShadow: true, clayCut: (ctx, clay) => farField(ctx, { clay }) });
  lib.add('pl_nb_tile', (ctx) => nbTile(ctx));                                  // A: terracotta, as p28
  lib.add('pl_nb_tile_pale', (ctx) => nbTile(ctx, [0.40, 0.29, 0.23]));          // B: weathered, paler
  lib.add('pl_nb_slate', nbSlate);
  lib.add('pl_nb_window', nbGlass);
  lib.add('pl_nb_door', (ctx) => surface(ctx, { color: [0.05, 0.040, 0.032], roughness: 0.6 }));
  lib.add('pl_nb_garage', (ctx) => surface(ctx, { color: [0.55, 0.53, 0.49], roughness: 0.8, ...grooveTex(ctx, 'nbgarage', false, 0.55, 0.02, 0.006) }));
  lib.add('pl_nb_coping', (ctx) => surface(ctx, { color: [0.56, 0.55, 0.52], roughness: 0.9, macro: { s1: 1.3, s2: 5, amount: 0.1 } }));
  lib.add('pl_far_conifer', (ctx) => hazed(ctx, [0.034, 0.055, 0.038]));
  lib.add('pl_far_wall', (ctx) => hazed(ctx, [0.46, 0.43, 0.38]));
  lib.add('pl_far_roof_grey', (ctx) => hazed(ctx, [0.15, 0.15, 0.155], 0.85));
  lib.add('pl_far_roof_tile', (ctx) => hazed(ctx, [0.34, 0.17, 0.10], 0.85));
  lib.add('pl_far_roof_light', (ctx) => hazed(ctx, [0.45, 0.43, 0.40], 0.85));
  lib.onTime((t) => setTime(t));
}
