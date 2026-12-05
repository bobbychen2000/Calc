// The surroundings beyond the lot (zone 'backdrop', model/zones/backdrop.py).  Registered after house2.js, so its
// entries override the older ones there.
//
// pl_far_canopy -- THE FAR FIELD.  The zone lays one bounding sheet over the land from ~130 m out to the rim (~1.8 km):
// the top of a 15 m crown layer over the far terrain.  Each pixel of it marches its view ray down through that layer
// and stops on the first thing it meets in a height field drawn per pixel (no texel grid, no period):
//   - crowns: one per 6.5 m lattice cell (jittered, 0.4-0.74 of a cell across, 5-14 m tall), each an ellipsoidal dome
//     -- lit on the sun's side, shaded on the other, darker toward its foot, shadowed by its neighbours (a short march
//     toward the sun) -- in the kinds of tree p28 / the orbit show: olive oaks, dark evergreens, yellow-green and
//     blue-green crowns, a few bare grey-brown winter crowns (lacy: the ray passes through their twigs at random);
//   - houses: one in some 39 m cells (hip roofs, grey / terracotta / slate / light, stucco walls with dark window
//     bands), their yards cleared, streets along every other row of cells -- many on the flats beyond the freeway,
//     few in the big-lot neighbourhood and on the hills;
//   - the surveyed open land (extras 'bd': the fields and the freeway on p28, the clearings round the zone's own
//     neighbour houses, their pools) through a plan mask built here from those lists;
//   - the bay (p28: a pale strip under the hills) and the hills of the rim, wooded.
// The hit's depth is written, so the zone's real houses / conifers stand in and behind the crowns.  Then aerial
// perspective: the colour fades into the SKY DOME's own colour along the view ray (sky.js SKIES stops, the sun's side
// and glow) -- the far land melts into the horizon's haze instead of ending on a hard line.  In the refined stills
// (picture.js renders scene-referred and tone maps later) the hazed colour is tone mapped here and passed through as
// display colour (alpha 0), as the sky dome is.
import * as THREE from 'three';
import { SKIES } from '../sky.js';
import { TONE_GLSL } from '../picture.js';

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
    uBdHaze: { value: new THREE.Vector4(850, 420, 1.6, 0) },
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
const FAR_PARS = /* glsl */`
uniform vec4 uBdT0, uBdT1, uBdT2, uBdT3, uBdT4, uBdL;
uniform sampler2D uBdMask;
uniform vec3 uBdMaskB;
uniform vec2 uBdPz;          // the projection's z row (depth of the hit)
float bdSS( float a, float b, float x ) { float t = clamp( ( x - a ) / ( b - a ), 0.0, 1.0 ); return t * t * ( 3.0 - 2.0 * t ); }
// the far terrain (model/zones/backdrop.py terrain(): the same law)
float bdTerrain( vec2 q ) {
  vec2 d = q - uBdC0;
  float r = length( d ), a = atan( d.y, d.x );
  float wne = max( 0.0, cos( a - uBdT0.y ) ), wsw = max( 0.0, cos( a - uBdT0.z ) );
  wne *= wne; wsw *= wsw;
  float b = uBdT2.x + uBdT2.y * wsw + uBdT2.z * wne;
  float rh = uBdT2.w + uBdT3.x * wsw;
  float b2 = uBdT4.x + uBdT4.y * wsw + uBdT4.z * wne;
  float base = uBdT0.x + uBdT1.y * wne * max( 0.0, r - uBdT1.x ) + b * bdSS( uBdT1.z, uBdT1.w, r )
             + b2 * clamp( ( r - uBdT1.w ) / ( rh - uBdT1.w ), 0.0, 1.0 );
  float n = 0.5 * sin( 5.0 * a + 1.3 ) + 0.3 * sin( 11.0 * a + 4.1 ) + 0.2 * sin( 23.0 * a + 0.7 );
  float h = uBdT0.x + ( uBdT3.y + uBdT3.z * wne ) * ( 1.0 + uBdT3.w * n );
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
// land use at a point (slow: per pixel): x tree density, y house share, z open grass, w water (the bay)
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
  float house = mix( mix( 0.26, 0.40, wne ), 0.72, flats ) * mix( 0.6, 1.3, n3 );
  house = mix( house, 0.10, hills );
  // (toward the ridge the approach frame shows the slopes wooded to the skyline: few clearings there)
  float open = smoothstep( 0.64, 0.72, n1 * 0.6 + n3 * 0.4 ) * ( 1.0 - 0.6 * flats ) * ( 1.0 - 0.8 * wne );
  open = max( open, hills * smoothstep( 0.66, 0.74, n2 * 0.5 + n1 * 0.5 ) * 0.9 * ( 1.0 - wne ) );
  // the bay: a strip under the hills toward p28's view, its shore ragged
  // toward the bay the flats end in open marsh (no trees, no houses: the bay stays in sight over them)
  float marsh = smoothstep( 0.70, 0.78, cos( a - uBdT0.z ) ) * bdSS( 1180.0, 1300.0, r );
  dens *= 1.0 - marsh; house *= 1.0 - marsh; open = max( open, marsh );
  float rhl = uBdT2.w + uBdT3.x * wsw;
  float bay = smoothstep( 0.74, 0.80, cos( a - uBdT0.z ) ) * bdSS( 1440.0, 1470.0, r + 25.0 * ( n2 - 0.5 ) ) * ( 1.0 - bdSS( rhl - 40.0, rhl - 5.0, r + 40.0 * ( n1 - 0.5 ) ) );
  return vec4( clamp( dens, 0.0, 1.0 ) * ( 1.0 - open ), house * ( 1.0 - open ), open, bay );
}

// per pixel
vec4 bdLandP = vec4( 0.0 );
float bdStreetK = 0.0;
const float BD_S = 6.5, BD_HC = 39.0;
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
// the height of the field over the ground at q (model x, y); ramp: the layer's share at the sheet's inner edge
// (r5) groves and low scrub over ~30-100 m: one slow field lifts / lowers the crowns together, so the canopy undulates
// instead of showing one even grain of equal domes (the approach frame's hillside); read at the sample point (it
// changes little across a crown)
float bdGrove( vec2 q ) { return 0.55 + 0.9 * ( bdVN( q / 70.0 + 5.3 ) * 0.65 + bdVN( q / 29.0 + 1.7 ) * 0.35 ); }
float bdField( vec2 q, float ramp, vec4 m ) {
  vec4 hh, hh2; vec2 hc, lp, hs; float ang;
  float free = ( 1.0 - m.r ) * ( 1.0 - m.g ) * ( 1.0 - m.b ) * ( 1.0 - bdLandP.w );
  float h = bdHouse( q, hh, hh2, hc, lp, hs, ang ) * free;
  bool yard = hh.x <= bdLandP.y;
  vec2 hq = q / BD_HC;
  vec2 p = q / BD_S, b = floor( p - 0.5 );
  float dens = bdLandP.x * free * ramp * ramp * ( 1.0 - bdLandP.w );
  float grove = bdGrove( q );
  for ( int j = 0; j < 2; j++ ) for ( int i = 0; i < 2; i++ ) {
    vec2 c = b + vec2( float( i ), float( j ) );
    vec4 k = bdH4( c );
    if ( k.w > dens ) continue;
    vec2 cc = ( c + 0.25 + 0.5 * k.xy ) * BD_S;
    if ( yard ) {      // the house's yard: no crowns on it
      vec2 dq = cc - hc;
      vec2 l = abs( vec2( cos( ang ) * dq.x + sin( ang ) * dq.y, - sin( ang ) * dq.x + cos( ang ) * dq.y ) );
      if ( l.x < hs.x + 3.0 && l.y < hs.y + 3.5 ) continue;
    }
    float sy = fract( cc.y / BD_HC );
    if ( bdStreetK > 0.0 && ( sy < 0.08 || sy > 0.92 ) && mod( floor( cc.y / BD_HC + 0.5 ), 2.0 ) < 0.5 ) continue;
    vec2 dd = q - cc;
    float R = BD_S * ( 0.42 + 0.32 * k.z ) * ( 0.88 + 0.12 * sin( 3.0 * atan( dd.y, dd.x ) + 6.28 * k.x ) );
    float d2 = dot( dd, dd );
    if ( d2 >= R * R ) continue;
    float T = min( ( 4.5 + 9.5 * fract( k.z * 7.31 + k.y * 3.17 ) ) * ( 0.9 + 0.2 * k.z ) * grove, ( uBdL.z - 1.0 ) * ramp + 1.0 );
    float sp = fract( k.y * 13.7 + k.x * 5.3 );
    // bare winter crowns (p28, toward the bay) -- none toward the ridge, where the spring approach frame shows every
    // crown in leaf: lacy, the ray passes their twigs at random
    if ( sp > 0.68 + 0.33 * bdWne( q ) ) {
      if ( bdH4( floor( q * 1.6 ) + c ).x > 0.58 ) continue;
    }
    float Hv = min( 0.78 * R, T - 1.0 );
    float hgt = sp > 0.62 && sp <= 0.68 ? T * ( 1.0 - sqrt( d2 ) / R ) : T - Hv + Hv * sqrt( 1.0 - d2 / ( R * R ) );
    h = max( h, hgt );
  }
  return h;
}
`;

const FAR_MAIN = /* glsl */`
vec3 bdHit = vBdP;
vec3 bdN = vec3( 0.0, 1.0, 0.0 );
vec3 bdAlb = vec3( 0.1 );
float bdAO = 1.0, bdSunVis = 1.0, bdHaze = 0.0, bdWater = 0.0;
vec3 bdHazeCol = vec3( 0.8 );
{
  vec3 V = normalize( vBdP - cameraPosition );
  vec2 q0 = vec2( vBdP.x, - vBdP.z ), vq = vec2( V.x, - V.z );
  float g0 = bdTerrain( q0 );
  vec2 gg = vec2( bdTerrain( q0 + vec2( 2.0, 0.0 ) ) - g0, bdTerrain( q0 + vec2( 0.0, 2.0 ) ) - g0 ) * 0.5;
  float sink = - ( V.y - dot( gg, vq ) );           // how fast the ray nears the ground per metre along it
  float above = vBdP.y - g0;
  bdLandP = bdLand( q0 );
  bdStreetK = smoothstep( 0.30, 0.45, bdLandP.y );
  float tEnd = sink > 1e-3 ? min( 1.4 * max( above, 0.0 ) / sink, 420.0 ) : 420.0;
  float foot = length( fwidth( vBdP ) );             // one pixel on the sheet (m)
  float dt = max( tEnd / 44.0, 0.6 );
  float jit = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  float t = 0.0, tHit = -1.0, tPrev = 0.0;
  float rimR = uBdT0.w;
  vec4 m = vec4( 0.0 );
  float ramp = 1.0;
  float tA = 0.0, tB = -1.0, gA = g0, gB = g0;
  for ( int i = 0; i < 48; i++ ) {
    t = min( ( float( i ) + jit ) * dt, tEnd );
    vec2 q = q0 + vq * t;
    if ( t > tB ) {      // the terrain every 8 steps (piecewise linear between), the land use with it
      tA = t; gA = bdTerrain( q ); tB = t + 8.0 * dt; gB = bdTerrain( q0 + vq * tB );
      bdLandP = bdLand( q ); bdStreetK = smoothstep( 0.30, 0.45, bdLandP.y );
    }
    float hz = vBdP.y + V.y * t - mix( gA, gB, ( t - tA ) / ( tB - tA ) );
    float rr = length( q - uBdC0 );
    ramp = clamp( ( rr - uBdL.x ) / ( uBdL.y - uBdL.x ), 0.0, 1.0 );
    m = bdMaskAt( q );
    if ( hz <= bdField( q, ramp, m ) || t >= tEnd ) { tHit = t; break; }
    tPrev = t;
  }
  if ( tHit < 0.0 ) tHit = tEnd;
  for ( int i = 0; i < 6; i++ ) {      // refine between the last step above and the first below
    float tm = 0.5 * ( tPrev + tHit );
    vec2 q = q0 + vq * tm;
    float rr = length( q - uBdC0 );
    float rp = clamp( ( rr - uBdL.x ) / ( uBdL.y - uBdL.x ), 0.0, 1.0 );
    if ( vBdP.y + V.y * tm - bdTerrain( q ) <= bdField( q, rp, bdMaskAt( q ) ) ) tHit = tm; else tPrev = tm;
  }
  vec2 qh = q0 + vq * tHit;
  float rh = length( qh - uBdC0 );
  if ( rh > rimR + 1.0 ) discard;                     // past the rim: the sky
  float gh = bdTerrain( qh );
  float hz = vBdP.y + V.y * tHit - gh;
  bdHit = vec3( qh.x, gh + max( hz, 0.0 ), - qh.y );
  gg = vec2( bdTerrain( qh + vec2( 2.0, 0.0 ) ) - gh, bdTerrain( qh + vec2( 0.0, 2.0 ) ) - gh ) * 0.5;
  bdLandP = bdLand( qh ); bdStreetK = smoothstep( 0.30, 0.45, bdLandP.y );
  ramp = clamp( ( rh - uBdL.x ) / ( uBdL.y - uBdL.x ), 0.0, 1.0 );
  m = bdMaskAt( qh );
  float free = ( 1.0 - m.r ) * ( 1.0 - m.g ) * ( 1.0 - m.b );
  // ---- what was hit: the winning crown, a house, the ground
  vec4 hh, hh2; vec2 hc, lp, hs; float ang;
  float hHouse = bdHouse( qh, hh, hh2, hc, lp, hs, ang ) * free * ( 1.0 - bdLandP.w );
  float best = 0.0, bR = 1.0, bT = 1.0, bHv = 1.0, bSp = 0.0, bZ = 0.5, cone = 0.0;
  vec2 bC = qh;
  float grove = bdGrove( qh );
  {
    vec2 p = qh / BD_S, b = floor( p - 0.5 );
    float dens = bdLandP.x * free * ramp * ramp * ( 1.0 - bdLandP.w );
    bool yard = hh.x <= bdLandP.y;
    for ( int j = 0; j < 2; j++ ) for ( int i = 0; i < 2; i++ ) {
      vec2 c = b + vec2( float( i ), float( j ) );
      vec4 k = bdH4( c );
      if ( k.w > dens ) continue;
      vec2 cc = ( c + 0.25 + 0.5 * k.xy ) * BD_S;
      if ( yard ) {
        vec2 dq = cc - hc;
        vec2 l = abs( vec2( cos( ang ) * dq.x + sin( ang ) * dq.y, - sin( ang ) * dq.x + cos( ang ) * dq.y ) );
        if ( l.x < hs.x + 3.0 && l.y < hs.y + 3.5 ) continue;
      }
      float sy = fract( cc.y / BD_HC );
      if ( bdStreetK > 0.0 && ( sy < 0.08 || sy > 0.92 ) && mod( floor( cc.y / BD_HC + 0.5 ), 2.0 ) < 0.5 ) continue;
      vec2 dd = qh - cc;
      float R = BD_S * ( 0.42 + 0.32 * k.z ) * ( 0.88 + 0.12 * sin( 3.0 * atan( dd.y, dd.x ) + 6.28 * k.x ) );
      float d2 = dot( dd, dd );
      if ( d2 >= R * R ) continue;
      float T = min( ( 4.5 + 9.5 * fract( k.z * 7.31 + k.y * 3.17 ) ) * ( 0.9 + 0.2 * k.z ) * grove, ( uBdL.z - 1.0 ) * ramp + 1.0 );
      float sp = fract( k.y * 13.7 + k.x * 5.3 );
      float Hv = min( 0.78 * R, T - 1.0 );
      bool cn = sp > 0.62 && sp <= 0.68;
      float hgt = cn ? T * ( 1.0 - sqrt( d2 ) / R ) : T - Hv + Hv * sqrt( 1.0 - d2 / ( R * R ) );
      if ( hgt > best ) { best = hgt; bR = R; bT = T; bHv = Hv; bSp = sp; bC = cc; bZ = k.z; cone = cn ? 1.0 : 0.0; }
    }
  }
  vec3 sunW = bdSunW();
  float wne = bdWne( qh );
  float tone = bdVN( qh / 23.0 ) * 0.6 + bdVN( qh / 9.0 + 3.3 ) * 0.4;
  if ( hz > 0.08 && best >= hHouse - 0.05 && best > 0.05 ) {
    // a crown
    vec2 u = ( qh - bC ) / bR;
    float s = sqrt( max( 1.0 - dot( u, u ), 0.0 ) );
    vec3 nm = cone > 0.5 ? normalize( vec3( u * bT / bR, length( u ) + 1e-3 ) ) : normalize( vec3( u / bR, s / bHv ) );
    // lumps on the crown (sprays ~1.5 m): only where they are bigger than a few pixels
    float lk = 1.0 - smoothstep( 0.25, 0.6, foot );
    vec2 lq = qh / 1.4;
    vec2 lg = vec2( bdVN( lq + vec2( 0.5, 0.0 ) ) - bdVN( lq - vec2( 0.5, 0.0 ) ), bdVN( lq + vec2( 0.0, 0.5 ) ) - bdVN( lq - vec2( 0.0, 0.5 ) ) );
    nm = normalize( nm + vec3( - lg * 1.6 * lk, 0.0 ) );
    bdN = vec3( nm.x, nm.z, - nm.y );
    vec3 alb = bSp < 0.30 ? vec3( 0.080, 0.082, 0.032 )        // olive (live oaks)
             : bSp < 0.46 ? vec3( 0.040, 0.050, 0.024 )        // dark green
             : bSp < 0.54 ? vec3( 0.13, 0.125, 0.032 )         // yellow-green
             : bSp < 0.62 ? vec3( 0.055, 0.064, 0.040 )        // blue-green (grey-green oaks)
             : bSp < 0.68 ? vec3( 0.026, 0.040, 0.028 )        // conifers
             : bSp < 0.68 + 0.33 * wne ? vec3( 0.080, 0.090, 0.034 )      // (toward the ridge: in leaf)
             : vec3( 0.125, 0.100, 0.085 );                    // bare winter crowns (grey-brown twigs)
    bdAlb = alb * vec3( 1.12, 1.0, 0.78 ) * ( 0.70 + 0.60 * fract( bZ * 5.7 + bSp * 3.1 ) ) * ( 0.85 + 0.30 * tone ) * mix( 1.0, 0.85 + 0.3 * bdVN( qh * 1.3 ), lk );
    float foot0 = bT - ( cone > 0.5 ? bT : bHv );
    bdAO = mix( 0.42, 1.0, smoothstep( foot0, bT, hz ) );
  } else if ( hHouse > 0.05 && hz > 0.08 ) {
    // a house: roof planes (hip) or a wall
    float eave = hh2.z < 0.7 ? 2.9 + 0.6 * hh2.z : 5.6 + 0.6 * hh2.z;
    float ca = cos( ang ), sa = sin( ang );
    vec3 nl;
    if ( hz < eave - 0.05 ) {
      vec2 e = hs - abs( lp );
      nl = e.x < e.y ? vec3( sign( lp.x ), 0.0, 0.0 ) : vec3( 0.0, sign( lp.y ), 0.0 );
      vec3 wall = hh2.y < 0.55 ? vec3( 0.62, 0.59, 0.52 ) : hh2.y < 0.8 ? vec3( 0.55, 0.50, 0.42 ) : vec3( 0.36, 0.36, 0.35 );
      float win = step( 0.95, hz ) * step( hz, 2.1 ) + ( eave > 5.0 ? step( 3.8, hz ) * step( hz, 4.9 ) : 0.0 );
      float along = e.x < e.y ? lp.y : lp.x;
      win *= step( 0.45, fract( along / 3.1 ) );
      bdAlb = mix( wall, vec3( 0.03, 0.035, 0.04 ), win * 0.85 );
      bdAO = 0.8;
    } else {
      vec2 e = hs - abs( lp );
      nl = e.y < e.x ? normalize( vec3( 0.0, sign( lp.y ) * 0.45, 1.0 ) ) : normalize( vec3( sign( lp.x ) * 0.45, 0.0, 1.0 ) );
      float rt = fract( hh.z * 9.1 + hh2.x * 3.7 );
      bdAlb = rt < 0.42 ? vec3( 0.15, 0.15, 0.155 ) : rt < 0.68 ? vec3( 0.34, 0.17, 0.10 ) : rt < 0.84 ? vec3( 0.09, 0.09, 0.10 ) : vec3( 0.40, 0.37, 0.32 );
      bdAlb *= 0.9 + 0.2 * tone;
    }
    vec3 nm = vec3( ca * nl.x - sa * nl.y, sa * nl.x + ca * nl.y, nl.z );
    bdN = vec3( nm.x, nm.z, - nm.y );
  } else {
    // the ground: lawns and dry grass round the houses, the forest floor under the crowns, fields, roads, water
    bdN = normalize( vec3( - gg.x, 1.0, gg.y ) );
    vec3 lawn = mix( vec3( 0.075, 0.12, 0.035 ), vec3( 0.13, 0.15, 0.06 ), tone );
    vec3 dry = mix( vec3( 0.20, 0.18, 0.11 ), vec3( 0.13, 0.14, 0.07 ), tone );
    vec3 g = mix( mix( vec3( 0.05, 0.05, 0.035 ), lawn, bdLandP.y * 1.5 ), dry, bdLandP.z * 0.6 );
    g = mix( g, mix( vec3( 0.10, 0.17, 0.05 ), vec3( 0.16, 0.20, 0.08 ), bdVN( qh / 40.0 ) ), m.r );      // the green fields
    float st = 0.0;
    { vec2 hq = qh / BD_HC; float sy = fract( hq.y ); st = bdStreetK * step( mod( floor( hq.y + 0.5 ), 2.0 ), 0.5 ) * ( 1.0 - smoothstep( 0.055, 0.07, min( sy, 1.0 - sy ) ) ); }
    g = mix( g, vec3( 0.075, 0.075, 0.078 ), st );
    g = mix( g, vec3( 0.20, 0.20, 0.195 ), m.b );      // the freeway / roads (concrete, light in p28)
    bdAlb = g;
    bdWater = max( m.a, bdLandP.w );
    bdAO = mix( 0.55, 1.0, bdLandP.z );
  }
  // ---- shadows of the crowns / houses: a short march toward the sun
  {
    vec2 sq = vec2( sunW.x, - sunW.z );
    float sl = max( length( sq ), 1e-3 );
    float vis = 1.0;
    float z0 = max( hz, 0.0 ) + 0.15;
    for ( int i = 0; i < 4; i++ ) {
      float ts = float( i * i + i + 1 ) * 1.3;          // 1.3, 3.9, 9.1, 16.9 m along the sun's ray
      vec2 q = qh + sq * ts;
      float zr = z0 + sunW.y * ts;
      float rr = length( q - uBdC0 );
      float rp = clamp( ( rr - uBdL.x ) / ( uBdL.y - uBdL.x ), 0.0, 1.0 );
      vis = min( vis, smoothstep( -0.6, 0.6, zr - bdField( q, rp, bdMaskAt( q ) ) ) );
    }
    bdSunVis = vis;
  }
  // ---- aerial perspective
  float dist = length( bdHit - cameraPosition );
  bdHaze = bdHazeK( dist, bdWsw( qh ) );
  bdHazeCol = bdAir( normalize( bdHit - cameraPosition ) );
  {      // the rim's hills (toward the bay: ~15 km off in truth) deep in the haze; toward the ridge they stay green
    float hill = bdSS( uBdT2.w + uBdT3.x * max( 0.0, cos( atan( qh.y - uBdC0.y, qh.x - uBdC0.x ) - uBdT0.z ) ), uBdT0.w, rh );
    bdHaze = mix( bdHaze, max( bdHaze, 0.86 ), hill * ( 1.0 - wne ) );
  }
  if ( bdWater > 0.5 ) {      // the bay: the sky it mirrors, a little darker, faint ripples
    vec3 rd = reflect( normalize( bdHit - cameraPosition ), vec3( 0.0, 1.0, 0.0 ) );
    bdHazeCol = mix( bdHazeCol, bdDome( rd ) * ( 0.86 + 0.06 * bdVN( qh / vec2( 30.0, 6.0 ) ) ), smoothstep( 0.5, 0.9, bdWater ) );
    bdHaze = max( bdHaze, 0.9 * smoothstep( 0.5, 0.9, bdWater ) );
  }
  #if __VERSION__ >= 300
  {
    float zv = ( viewMatrix * vec4( bdHit, 1.0 ) ).z;
    gl_FragDepth = clamp( 0.5 * ( uBdPz.x * zv + uBdPz.y ) / ( - zv ) + 0.5, 0.0, 1.0 );
  }
  #endif
}
diffuseColor.rgb = bdAlb;
`;

function farField(ctx) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  m.color.setRGB(1, 1, 1);
  m.envMapIntensity = 1.0;
  const U = Object.assign({
    uBdT0: { value: new THREE.Vector4() }, uBdT1: { value: new THREE.Vector4() }, uBdT2: { value: new THREE.Vector4() },
    uBdT3: { value: new THREE.Vector4() }, uBdT4: { value: new THREE.Vector4() }, uBdL: { value: new THREE.Vector4(126, 150, 15, 0) },
    uBdC0: { value: new THREE.Vector2() }, uBdMask: { value: null }, uBdMaskB: { value: new THREE.Vector3(0, 0, 1) },
    uBdPz: { value: new THREE.Vector2(-1, -0.2) },
  }, SKY_U);
  U.uBdMask.value = emptyMask();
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
  m.customProgramCacheKey = () => 'h2-backdrop-far-2';
  return m;
}

function emptyMask() {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
}

// the zone's description of the far field (part extras 'bd') -> uniforms + the plan mask:
// R the open fields, G the clearings round the zone's houses, B roads, A water
function setup(U, bd) {
  const T = bd.terr;
  U.uBdC0.value.set(bd.c[0], bd.c[1]);
  U.uBdT0.value.set(T.z0, T.aNE, T.aSW, T.rim);
  U.uBdT1.value.set(T.foot[0], T.foot[1], T.flat[0], T.flat[1]);
  U.uBdT2.value.set(T.B[0], T.B[1], T.B[2], T.rh[0]);
  U.uBdT3.value.set(T.rh[1], T.H[0], T.H[1], T.H[2]);
  U.uBdT4.value.set(T.B2[0], T.B2[1], T.B2[2], 0);
  U.uBdL.value.set(bd.rs, bd.rr, bd.hmax, 0);
  const M = bd.mask, n = M.n, x0 = M.c[0] - M.half, y0 = M.c[1] - M.half, s = (2 * M.half) / n;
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
  for (const p of bd.pools || []) fillPoly(p, 1);
  for (const rd of bd.roads || []) {      // [width, x, y, x, y, ...]
    const w = rd[0] / 2;
    for (let k = 1; k + 3 < rd.length; k += 2) {
      const ax = rd[k], ay = rd[k + 1], bx = rd[k + 2], by = rd[k + 3];
      const i0 = Math.max(0, Math.floor(tx(Math.min(ax, bx) - w - s))), i1 = Math.min(n - 1, Math.ceil(tx(Math.max(ax, bx) + w + s)));
      const j0 = Math.max(0, Math.floor(ty(Math.min(ay, by) - w - s))), j1 = Math.min(n - 1, Math.ceil(ty(Math.max(ay, by) + w + s)));
      const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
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
  U.uBdMask.value = tex;
  U.uBdMaskB.value.set(x0, y0, 2 * M.half);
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

export function register(lib) {
  lib.add('pl_far_canopy', (ctx) => farField(ctx));
  lib.add('pl_far_conifer', (ctx) => hazed(ctx, [0.030, 0.048, 0.034]));
  lib.add('pl_far_wall', (ctx) => hazed(ctx, [0.60, 0.57, 0.51]));
  lib.add('pl_far_roof_grey', (ctx) => hazed(ctx, [0.15, 0.15, 0.155], 0.85));
  lib.add('pl_far_roof_tile', (ctx) => hazed(ctx, [0.34, 0.17, 0.10], 0.85));
  lib.add('pl_far_roof_light', (ctx) => hazed(ctx, [0.45, 0.43, 0.40], 0.85));
  lib.onTime((t) => setTime(t));
}
