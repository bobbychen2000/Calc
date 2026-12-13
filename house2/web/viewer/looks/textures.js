// Procedural texture helpers of the "surfaces" look family (./surfaces.js).
// Everything is generated at load from seeded noise: no image files, no network.
//
// Conventions
//   * A texture is a tile of W x H METRES (the kit's UVs are metres): repeat = (1 / W, 1 / H), RepeatWrapping.
//   * Row 0 of a texture is its TOP: rows run down the wall / down the slope (the GLB stores v flipped and the
//     textures use flipY = false), columns run along +u.  So a pattern is authored the way it is seen.
//   * Colour maps are sRGB bytes made from LINEAR albedo values (srgb8); "NR packs" hold the tangent-space
//     normal in RG (z is rebuilt in the shader), the roughness factor in B and 255 in A.
//   * surface() returns a MeshStandardMaterial whose shader also blends a shared DETAIL tile (crisp grain at
//     1.5 m, mip-mapped away at distance) and two octaves of a shared MACRO noise (no visible tiling at 30 m).
import * as THREE from 'three';

// ------------------------------------------------------------------------------------------------ numbers
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LUT = (() => {
  const t = new Uint8Array(4097);
  for (let i = 0; i <= 4096; i++) {
    const v = i / 4096;
    t[i] = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  }
  return t;
})();
/** linear 0..1 -> sRGB byte */
export const srgb8 = (v) => LUT[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0];
/** sRGB bytes -> linear triple */
export const lin = (r, g, b) => [r, g, b].map((c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
export const smooth = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

// generation time of the family (ms), read by the tests: window.__surfaceTex
export const TIMES = { total: 0, items: {} };
if (typeof globalThis !== 'undefined') globalThis.__surfaceTex = TIMES;
export function timed(name, fn) {
  const t0 = performance.now();
  const r = fn();
  const dt = performance.now() - t0;
  TIMES.items[name] = Math.round(dt * 10) / 10;
  TIMES.total = Math.round((TIMES.total + dt) * 10) / 10;
  return r;
}

// ------------------------------------------------------------------------------------------------ noise
/** out += amp * tileable value noise on a cx x cy lattice (smoothstep interpolation), range -amp .. amp */
export function addNoise(out, w, h, cx, cy, amp, seed) {
  const r = prng(seed);
  const L = new Float32Array(cx * cy);
  for (let i = 0; i < L.length; i++) L[i] = r() * 2 - 1;
  const x0 = new Int32Array(w), x1 = new Int32Array(w), fx = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const u = (x * cx) / w, i = Math.floor(u), f = u - i;
    x0[x] = i % cx; x1[x] = (i + 1) % cx; fx[x] = f * f * (3 - 2 * f);
  }
  let o = 0;
  for (let y = 0; y < h; y++) {
    const v = (y * cy) / h, j = Math.floor(v);
    let g = v - j;
    g = g * g * (3 - 2 * g);
    const r0 = (j % cy) * cx, r1 = ((j + 1) % cy) * cx;
    for (let x = 0; x < w; x++) {
      const a = L[r0 + x0[x]], c = L[r1 + x0[x]], f = fx[x];
      const top = a + (L[r0 + x1[x]] - a) * f, bot = c + (L[r1 + x1[x]] - c) * f;
      out[o++] += amp * (top + (bot - top) * g);
    }
  }
  return out;
}

/** tileable fractal noise, zero mean, about -1 .. 1 (sd ~0.3) */
export function fbm(w, h, cx, cy, oct, seed, gain = 0.5) {
  const out = new Float32Array(w * h);
  let amp = 1, sum = 0;
  for (let o = 0; o < oct; o++) {
    if ((cx << o) > w || (cy << o) > h) break;
    addNoise(out, w, h, cx << o, cy << o, amp, seed + o * 1013);
    sum += amp; amp *= gain;
  }
  const k = 1.6 / sum;
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}

// the shared noise bank: two fractal fields and white noise of S x S (S a power of two), sampled with wrap
const BANKS = new Map();
export function bank(S) {
  if (!BANKS.has(S)) {
    BANKS.set(S, timed('noise bank ' + S, () => {
      const r = prng(977);
      const Wn = new Float32Array(S * S);
      for (let i = 0; i < Wn.length; i++) Wn[i] = r() * 2 - 1;
      return { S, M: S - 1, A: fbm(S, S, 4, 4, 8, 11, 0.55), B: fbm(S, S, 24, 24, 5, 23, 0.6), W: Wn };
    }));
  }
  return BANKS.get(S);
}

// ------------------------------------------------------------------------------------------------ layouts
/** rows of pieces: each of `rows` rows is filled with pieces whose lengths (in units) come from `choices`,
 *  summing to `units`; the joints of a row are shifted by a random number of units.  Returns rects in units. */
export function coursed(rows, units, choices, rnd, rowH = 1) {
  const out = [];
  const lo = Math.min(...choices);
  for (let j = 0; j < rows; j++) {
    let x = 0;
    const shift = Math.floor(rnd() * units);
    let last = -1;
    while (x < units) {
      const rem = units - x;
      let ok = choices.filter((c) => c === rem || rem - c >= lo);
      const alt = ok.filter((c) => c !== last);
      if (alt.length && rnd() < 0.7) ok = alt;
      const c = ok.length ? ok[Math.floor(rnd() * ok.length)] : rem;
      out.push({ x0: x + shift, x1: x + c + shift, y0: j * rowH, y1: (j + 1) * rowH, row: j });
      x += c; last = c;
    }
  }
  return out;
}

/** rasterise rects (pixels, may run past the edges: wrapped) -> id per pixel and the distance (px) to the
 *  piece's border, with corners rounded by `round` px */
export function rasterRects(w, h, rects, round = 0) {
  const id = new Int32Array(w * h).fill(-1), edge = new Float32Array(w * h);
  for (let k = 0; k < rects.length; k++) {
    const q = rects[k];
    const ya = Math.ceil(q.y0 - 0.5), yb = Math.ceil(q.y1 - 0.5), xa = Math.ceil(q.x0 - 0.5), xb = Math.ceil(q.x1 - 0.5);
    for (let y = ya; y < yb; y++) {
      const dy = Math.min(y + 0.5 - q.y0, q.y1 - y - 0.5), row = (((y % h) + h) % h) * w;
      for (let x = xa; x < xb; x++) {
        const dx = Math.min(x + 0.5 - q.x0, q.x1 - x - 0.5);
        let d = dx < dy ? dx : dy;
        if (dx < round && dy < round) d = round - Math.hypot(round - dx, round - dy);
        const i = row + (((x % w) + w) % w);
        id[i] = k; edge[i] = d;
      }
    }
  }
  return { id, edge };
}

// ------------------------------------------------------------------------------------------------ packing
/** height field (metres) of a W x H m tile -> RGBA bytes: normal xy, roughness (array or number), 255.
 *  three's derivative tangent frame shortens the shorter axis of a non-square tile; the slopes are
 *  pre-scaled so the shaded normal is the metric one. */
export function packNR(hgt, w, h, W, H, rough = 1, gain = 1) {
  const out = new Uint8Array(w * h * 4);
  const M = Math.max(W, H);
  const kx = (w / W) * 0.5 * (M / W) * gain, ky = (h / H) * 0.5 * (M / H) * gain;
  const ra = typeof rough === 'number' ? null : rough, rc = ra ? 0 : Math.round(rough * 255);
  for (let y = 0; y < h; y++) {
    const ym = ((y + h - 1) % h) * w, yp = ((y + 1) % h) * w, yo = y * w;
    for (let x = 0; x < w; x++) {
      const xm = (x + w - 1) % w, xp = (x + 1) % w;
      const sx = (hgt[yo + xp] - hgt[yo + xm]) * kx, sy = (hgt[yp + x] - hgt[ym + x]) * ky;
      const inv = 127.5 / Math.sqrt(sx * sx + sy * sy + 1), o = (yo + x) * 4;
      out[o] = 127.5 - sx * inv; out[o + 1] = 127.5 - sy * inv;
      out[o + 2] = ra ? Math.max(0, Math.min(255, ra[yo + x] * 255)) : rc;
      out[o + 3] = 255;
    }
  }
  return out;
}

export function texture(ctx, data, w, h, W, H, srgb = false) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  finish(ctx, t, W, H, srgb);
  return t;
}
export function canvasTexture(ctx, canvas, W, H, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.flipY = false;
  finish(ctx, t, W, H, srgb);
  return t;
}
function finish(ctx, t, W, H, srgb) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / W, 1 / H);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = Math.min(ctx.anisotropy || 1, 8);
  t.needsUpdate = true;
}

/** a canvas whose 2-D context draws every stroke nine times so the picture tiles */
export function tileCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  return { c, g, w, h };
}

// ------------------------------------------------------------------------------------------------ shared tiles
const SHARED = new Map();
export function shared(key, make) {
  if (!SHARED.has(key)) SHARED.set(key, make());
  return SHARED.get(key);
}

/** the macro noise: 3 decorrelated fractal channels, sampled at two large scales by every surface */
export function macroNoise(ctx) {
  return shared('macro', () => timed('macro noise', () => {
    const n = 256, d = new Uint8Array(n * n * 4);
    const f = [fbm(n, n, 3, 3, 6, 301, 0.55), fbm(n, n, 3, 3, 6, 302, 0.55), fbm(n, n, 4, 4, 6, 303, 0.55)];
    for (let i = 0; i < n * n; i++) {
      for (let c = 0; c < 3; c++) d[i * 4 + c] = Math.max(0, Math.min(255, 127.5 + f[c][i] * 190));
      d[i * 4 + 3] = 255;
    }
    return texture(ctx, d, n, n, 1, 1);
  }));
}

/** detail tiles: RG normal, B albedo factor, A roughness offset (all neutral at 0.5).  kind: grit | fibre | blades */
export function detailTile(ctx, kind) {
  const n = ctx.quality === 'low' ? 256 : 512;
  return shared('detail:' + kind, () => timed('detail ' + kind, () => {
    const hgt = new Float32Array(n * n), alb = new Float32Array(n * n);
    const r = prng(kind.length * 7919 + 5);
    if (kind === 'grit') {                       // grains of 1 - 4 mm on a 0.37 m tile
      addNoise(hgt, n, n, n / 2, n / 2, 1.0, 51); addNoise(hgt, n, n, n / 4, n / 4, 0.8, 52);
      addNoise(hgt, n, n, n / 8, n / 8, 0.5, 53); addNoise(hgt, n, n, n / 32, n / 32, 0.35, 54);
      addNoise(alb, n, n, n / 2, n / 2, 0.7, 61); addNoise(alb, n, n, n / 6 | 0, n / 6 | 0, 0.6, 62);
      addNoise(alb, n, n, n / 20 | 0, n / 20 | 0, 0.5, 63);
      for (let i = 0; i < n * n; i++) alb[i] = alb[i] * 0.6 + hgt[i] * 0.25;
    } else if (kind === 'fibre') {               // fibres along v on a 0.33 m tile
      addNoise(hgt, n, n, n / 2, 6, 1.0, 71); addNoise(hgt, n, n, n / 4, 3, 0.8, 72); addNoise(hgt, n, n, n / 8, 12, 0.5, 73);
      addNoise(alb, n, n, n / 2, 8, 0.8, 74); addNoise(alb, n, n, n / 6 | 0, 3, 0.8, 75);
      for (let i = 0; i < n * n; i++) alb[i] = alb[i] * 0.55 + hgt[i] * 0.2;
    } else {                                     // blades: thin strokes, mostly along v, on a 0.45 m tile
      const { g } = tileCanvas(n, n);
      g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
      g.lineCap = 'round';
      const N = n * 9;
      for (let i = 0; i < N; i++) {
        const x = r() * n, y = r() * n, a = (r() - 0.5) * 1.9 + (r() < 0.2 ? Math.PI / 2 : 0), l = n * (0.05 + r() * 0.1);
        const dx = Math.sin(a) * l, dy = -Math.cos(a) * l, bend = (r() - 0.5) * l * 0.6;
        const v = Math.round(60 + (i / N) * 150 + r() * 45);
        g.strokeStyle = `rgb(${v},${v},${v})`;
        g.lineWidth = n / 512 * (0.8 + r() * 1.0);
        for (let oy = -n; oy <= n; oy += n) {
          if (y + oy < -l || y + oy > n + l) continue;
          for (let ox = -n; ox <= n; ox += n) {
            if (x + ox < -l || x + ox > n + l) continue;
            g.beginPath(); g.moveTo(x + ox, y + oy);
            g.quadraticCurveTo(x + ox + dx * 0.5 + bend, y + oy + dy * 0.5, x + ox + dx, y + oy + dy); g.stroke();
          }
        }
      }
      const px = g.getImageData(0, 0, n, n).data;
      for (let i = 0; i < n * n; i++) { hgt[i] = px[i * 4] / 255 * 2 - 1; alb[i] = hgt[i] * 0.85; }
    }
    const d = new Uint8Array(n * n * 4);
    const k = kind === 'blades' ? 1.6 : 0.9;
    for (let y = 0; y < n; y++) {
      const ym = ((y + n - 1) % n) * n, yp = ((y + 1) % n) * n, yo = y * n;
      for (let x = 0; x < n; x++) {
        const sx = (hgt[yo + (x + 1) % n] - hgt[yo + (x + n - 1) % n]) * k, sy = (hgt[yp + x] - hgt[ym + x]) * k;
        const inv = 127.5 / Math.sqrt(sx * sx + sy * sy + 1), o = (yo + x) * 4;
        d[o] = 127.5 - sx * inv; d[o + 1] = 127.5 - sy * inv;
        d[o + 2] = Math.max(0, Math.min(255, 127.5 + alb[yo + x] * 127.5));
        d[o + 3] = Math.max(0, Math.min(255, 127.5 - hgt[yo + x] * 90));
      }
    }
    return texture(ctx, d, n, n, 1, 1);
  }));
}

/** a 4 x 4 flat NR pack for surfaces without relief */
export function flatNR(ctx) {
  return shared('flatNR', () => {
    const d = new Uint8Array(64);
    for (let i = 0; i < 16; i++) d.set([128, 128, 255, 255], i * 4);
    return texture(ctx, d, 4, 4, 1, 1);
  });
}

// ------------------------------------------------------------------------------------------------ material
const FRAG_PARS = `
varying vec2 vSurfUv;
#ifdef SURF_HTINT
varying float vSurfY;
uniform vec2 surfHT;
uniform vec3 surfHTk;
#endif
#ifdef SURF_MACRO
uniform sampler2D surfNoise;
uniform vec4 surfMacro;      // scale 1, scale 2 (1 / m), brightness amount, tint amount
uniform vec3 surfTint;
#endif
#ifdef SURF_DETAIL
uniform sampler2D surfDetail;
uniform vec4 surfDetailP;    // uv scale (1 / m) x, y; albedo amount; normal amount
uniform float surfDetailRough;
#endif
#ifdef SURF_FACE
uniform vec3 surfFaceK;         // the colour x this on the upright faces, x 1 on the level ones
#endif
#ifdef SURF_BTINT
varying vec3 vSurfW;
uniform vec4 surfBT[ 4 ];       // boxes in plan (three axes): x0, z0, x1, z1
uniform vec2 surfBTy[ 4 ];      // ... and in height
uniform vec3 surfBTk;           // the colour x this inside a box
#endif
#ifdef SURF_SWATCH
uniform sampler2D surfSwatch;   // a photo patch that takes over from the drawn pattern with distance
uniform vec4 surfSwatchP;       // uv scale (1 / m) x, y; fade from .. to (m from the eye)
uniform vec3 surfNearK;         // the drawn look's tone matched to the patch's mean (surface() swatchMatch)
uniform float surfSwatchFlat;   // the drawn relief's share left where the patch has taken over (it carries its own)
#endif
#ifdef SURF_SLOPE
uniform vec4 surfSlope;         // courses on the sloped faces only (a board roof): course height, piece width (m), tone variation, butt shadow
#endif
#ifdef SURF_GRAZE
uniform vec3 surfGraze;         // the SUN's light x .x seen edge-on, x 1 from n.v .z up (smoothstep from n.v .y)
float surfGrazeK = 1.0;
#endif
#ifdef SURF_SPEC
uniform float surfSpecK;        // the specular reflectance x this (granular, dusty finishes: no sheen of the sky)
#endif
#ifdef SURF_FAR
uniform vec3 surfFarP;          // from, to (m from the eye), share: the colour greyed toward its own luminance x surfFarTint
uniform vec3 surfFarTint;
#endif
float surfFade = 0.0;
`;
const FRAG_ALBEDO = `
#ifdef SURF_SWATCH
surfFade = smoothstep( surfSwatchP.z, surfSwatchP.w, length( vViewPosition ) );
diffuseColor.rgb = mix( diffuseColor.rgb * surfNearK, texture2D( surfSwatch, vSurfUv * surfSwatchP.xy ).rgb, surfFade );
#endif
#ifdef SURF_GRAZE
{      // the face's own normal from the position's derivatives (flat or smooth meshes alike)
  vec3 sgN = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
  float sgNV = abs( dot( sgN, normalize( vViewPosition ) ) );
  surfGrazeK = mix( surfGraze.x, 1.0, smoothstep( surfGraze.y, surfGraze.z, sgNV ) );
}
#endif
#ifdef SURF_MACRO
{
  vec3 sn1 = texture2D( surfNoise, vSurfUv * surfMacro.x ).rgb;
  vec3 sn2 = texture2D( surfNoise, vSurfUv.yx * surfMacro.y + vec2( 0.37, 0.11 ) ).rgb;
  diffuseColor.rgb *= 1.0 + surfMacro.z * ( sn1.r + sn2.g - 1.0 );
  float st = clamp( ( sn1.b + sn2.r - 1.0 ) * 1.5 + 0.5, 0.0, 1.0 );
  diffuseColor.rgb *= mix( vec3( 1.0 ), surfTint, surfMacro.w * st );
}
#endif
#ifdef SURF_DETAIL
vec4 surfDt = texture2D( surfDetail, vSurfUv * surfDetailP.xy );
diffuseColor.rgb *= 1.0 + surfDetailP.z * ( surfDt.b * 2.0 - 1.0 );
#endif
#ifdef SURF_FAR
{      // a saturated finish seen from afar (turf from the drone: the blades' sheen and the air grey it)
  float sfk = surfFarP.z * smoothstep( surfFarP.x, surfFarP.y, length( vViewPosition ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) * surfFarTint, sfk );
}
#endif
#ifdef SURF_HTINT
diffuseColor.rgb *= mix( surfHTk, vec3( 1.0 ), smoothstep( surfHT.x, surfHT.y, vSurfY ) );
#endif
#ifdef SURF_FACE
diffuseColor.rgb *= mix( surfFaceK, vec3( 1.0 ), smoothstep( 0.5, 0.8, abs( inverseTransformDirection( normalize( vNormal ), viewMatrix ).y ) ) );
#endif
#ifdef SURF_SLOPE
{      // shakes / shingles where the face slopes (|n.y| 0.55 - 0.87): staggered pieces, each its own tone, the butt's shadow
  float sly = abs( inverseTransformDirection( normalize( vNormal ), viewMatrix ).y );
  float sl = smoothstep( 0.5, 0.58, sly ) * ( 1.0 - smoothstep( 0.85, 0.9, sly ) );      // roofs of 30 - 55 deg, not the braces / decks
  if ( sl > 0.0 ) {
    float cv = vSurfUv.y / surfSlope.x, ci = floor( cv ), fr = cv - ci;
    float uu = vSurfUv.x / surfSlope.y + fract( sin( ci * 12.9898 ) * 43758.5453 ) * 5.0;
    float si = floor( uu + 0.3 * sin( ci * 3.1 + floor( uu ) * 1.7 ) );
    float hs = fract( sin( si * 78.233 + ci * 12.9898 ) * 43758.5453 );
    float fu = fract( uu + 0.3 * sin( ci * 3.1 + floor( uu ) * 1.7 ) );
    float sgap = smoothstep( 0.0, 0.04, min( fu, 1.0 - fu ) );
    float sk = ( 1.0 + surfSlope.z * ( 2.0 * hs - 1.0 ) ) * ( 1.0 - surfSlope.w * smoothstep( 0.78, 1.0, fr ) ) * ( 0.55 + 0.45 * sgap );
    diffuseColor.rgb *= mix( 1.0, sk, sl );
  }
}
#endif
#ifdef SURF_BTINT
{
  float surfIn = 0.0;
  for ( int i = 0; i < 4; i++ ) {
    vec4 b = surfBT[ i ];
    vec2 e = min( vSurfW.xz - b.xy, b.zw - vSurfW.xz );
    surfIn = max( surfIn, smoothstep( 0.0, 0.12, min( min( e.x, e.y ), min( vSurfW.y - surfBTy[ i ].x, surfBTy[ i ].y - vSurfW.y ) ) ) );
  }
  diffuseColor.rgb *= mix( vec3( 1.0 ), surfBTk, surfIn );
}
#endif
`;
const FRAG_ROUGH = `
float roughnessFactor = roughness;
#ifdef USE_NORMALMAP
vec4 surfNR = texture2D( normalMap, vNormalMapUv );
roughnessFactor *= surfNR.b;
#endif
#ifdef SURF_DETAIL
roughnessFactor = clamp( roughnessFactor + surfDetailRough * ( surfDt.a * 2.0 - 1.0 ), 0.05, 1.0 );
#endif
`;
const FRAG_NORMAL = `
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 mapN = vec3( ( surfNR.rg * 2.0 - 1.0 ) * normalScale, 0.0 );
  #ifdef SURF_DETAIL
    mapN.xy += ( surfDt.rg * 2.0 - 1.0 ) * surfDetailP.w;
  #endif
  #ifdef SURF_SWATCH
    // the drawn courses / joints in relief only where they are drawn: beyond, the photo patch carries its own, and a
    // periodic relief seen at a grazing angle beats with the pixels (the roofs' chevrons from 10 - 30 m)
    mapN.xy *= 1.0 - ( 1.0 - surfSwatchFlat ) * surfFade;
  #endif
  mapN.z = sqrt( max( 1.0 - dot( mapN.xy, mapN.xy ), 0.04 ) );
  normal = normalize( tbn * mapN );
#endif
#if defined( SURF_WORLD_UV ) || defined( SURF_LEVEL )
{      // paving laid on a faceted terrain: the stones lie level, the facets of the mesh should not show in the light
  vec3 surfUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  if ( dot( nonPerturbedNormal, surfUp ) > 0.6 ) normal = normalize( normal + 0.85 * ( surfUp - nonPerturbedNormal ) );
}
#endif
`;

/** mean LINEAR colour of a texture's image (DataTexture bytes, a canvas or a loaded image), or null; cached per texture */
const MEANS = new WeakMap();
export function meanLinear(t) {
  if (!t || !t.image) return null;
  if (MEANS.has(t)) return MEANS.get(t);
  let px = null;
  const im = t.image;
  try {
    if (im.data) px = im.data;
    else {
      const n = 96, c = document.createElement('canvas');
      c.width = c.height = n;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0, n, n);
      px = g.getImageData(0, 0, n, n).data;
    }
  } catch (e) { return null; }
  const srgb = t.colorSpace === THREE.SRGBColorSpace;
  const dec = (v) => { v /= 255; return srgb ? (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) : v; };
  const LUTD = new Float32Array(256); for (let i = 0; i < 256; i++) LUTD[i] = dec(i);
  const s = [0, 0, 0], step = Math.max(1, Math.floor(px.length / 4 / 65536));
  let n = 0;
  for (let i = 0; i < px.length; i += 4 * step) { s[0] += LUTD[px[i]]; s[1] += LUTD[px[i + 1]]; s[2] += LUTD[px[i + 2]]; n++; }
  const r = n ? s.map((v) => v / n) : null;
  MEANS.set(t, r);
  return r;
}

/** MeshStandardMaterial of a surface.
 *  o = { color: [r, g, b] linear | hex, roughness, metalness, map, nr (NR pack), normalScale, specular (x F0 / F90),
 *        swatchFade: [from, to] m, swatchFlat (the drawn relief's share beyond the fade, 0.35), swatchMatch,
 *        detail: { kind, size (m), albedo, normal, rough }, macro: { s1, s2 (m), amount, tint: [r, g, b], tintAmount },
 *        envMapIntensity } */
export function surface(ctx, o) {
  const m = new THREE.MeshStandardMaterial({ roughness: o.roughness ?? 1, metalness: o.metalness ?? 0 });
  if (Array.isArray(o.color)) m.color.setRGB(o.color[0], o.color[1], o.color[2], THREE.LinearSRGBColorSpace);
  else if (o.color !== undefined) m.color.set(o.color);
  if (o.map) m.map = o.map;
  m.normalMap = o.nr || flatNR(ctx);
  const ns = o.normalScale ?? 1;
  m.normalScale.set(ns, ns);
  if (o.envMapIntensity !== undefined) m.envMapIntensity = o.envMapIntensity;
  const U = {};
  m.defines = { ...(m.defines || {}) };
  if (o.macro && o.macro.amount !== 0) {
    m.defines.SURF_MACRO = '';
    U.surfNoise = { value: macroNoise(ctx) };
    U.surfMacro = { value: new THREE.Vector4(1 / (o.macro.s1 || 9.7), 1 / (o.macro.s2 || 31), o.macro.amount ?? 0.1, o.macro.tintAmount ?? 0) };
    U.surfTint = { value: new THREE.Vector3(...(o.macro.tint || [1, 1, 1])) };
  }
  if (o.detail) {
    m.defines.SURF_DETAIL = '';
    const s = o.detail.size || 0.37;
    U.surfDetail = { value: detailTile(ctx, o.detail.kind || 'grit') };
    U.surfDetailP = { value: new THREE.Vector4(1 / s, 1 / (o.detail.sizeV || s), o.detail.albedo ?? 0.1, o.detail.normal ?? 0.2) };
    U.surfDetailRough = { value: o.detail.rough ?? 0 };
  }
  if (o.swatchFade) {      // [from, to] metres: ../materials.js applySwatch lays the photo patch in here instead of over the map
    U.surfSwatch = { value: null };
    U.surfSwatchP = { value: new THREE.Vector4(1, 1, o.swatchFade[0], o.swatchFade[1]) };
    U.surfNearK = { value: new THREE.Vector3(1, 1, 1) };
    U.surfSwatchFlat = { value: o.swatchFlat ?? 0.35 };
    m.userData.swatchFade = (t, size) => {
      U.surfSwatch.value = t; U.surfSwatchP.value.x = 1 / size[0]; U.surfSwatchP.value.y = 1 / size[1];
      // TONE MATCH: the drawn look up close takes the patch's mean colour (o.swatchMatch = how far, 0 .. 1, in log
      // terms), so the hand-over at the fade distance is not a step in tone whatever albedo the swatch lane sets
      const k = o.swatchMatch ?? 1;
      if (k > 0) {
        const far = meanLinear(t), near = m.map ? meanLinear(m.map) : [1, 1, 1], c = [m.color.r, m.color.g, m.color.b];
        if (far && near) {
          const r = [0, 1, 2].map((i) => Math.min(4, Math.max(0.25, far[i] / Math.max(1e-4, near[i] * c[i]))) ** k);
          U.surfNearK.value.set(r[0], r[1], r[2]);
          m.userData.swatchTone = { far, near: near.map((v, i) => v * c[i]), k: r };
        }
      }
      m.defines.SURF_SWATCH = ''; m.needsUpdate = true;
    };
  }
  if (o.slope) {      // { h, w, tone, butt }: courses on the faces that slope (the play tower's board roof as shakes)
    m.defines.SURF_SLOPE = '';
    U.surfSlope = { value: new THREE.Vector4(o.slope.h ?? 0.18, o.slope.w ?? 0.16, o.slope.tone ?? 0.15, o.slope.butt ?? 0.5) };
  }
  if (o.specular !== undefined) {      // the specular reflectance (F0 and F90) x this: asphalt shingle, turf, grass, gravel
    m.defines.SURF_SPEC = '';
    U.surfSpecK = { value: o.specular };
  }
  if (o.farTint) {      // { d: [from, to] m, amount, tint: [r, g, b] (luminance ~1) }: greyed toward its luminance x tint far off
    m.defines.SURF_FAR = '';
    U.surfFarP = { value: new THREE.Vector3(o.farTint.d[0], o.farTint.d[1], o.farTint.amount ?? 0.3) };
    U.surfFarTint = { value: new THREE.Vector3(...(o.farTint.tint || [1, 1, 1])) };
  }
  if (o.heightTint) {      // { y0, y1, k: [r, g, b] }: the colour x k below world height y0 (m), x 1 above y1
    m.defines.SURF_HTINT = '';
    U.surfHT = { value: new THREE.Vector2(o.heightTint.y0, o.heightTint.y1) };
    U.surfHTk = { value: new THREE.Vector3(...o.heightTint.k) };
  }
  if (o.boxTint) {      // { boxes: [[x0, y0, x1, y1, z0, z1], ...] (model metres, at most 4), k: [r, g, b] }: the colour x k inside
    m.defines.SURF_BTINT = '';
    const bx = [], by = [];
    for (let i = 0; i < 4; i++) {
      const b = o.boxTint.boxes[i] || [1e6, 1e6, 1e6, 1e6, 0, 0];
      bx.push(new THREE.Vector4(b[0], -b[3], b[2], -b[1]));
      by.push(new THREE.Vector2(b[4], b[5]));
    }
    U.surfBT = { value: bx };
    U.surfBTy = { value: by };
    U.surfBTk = { value: new THREE.Vector3(...o.boxTint.k) };
  }
  if (o.graze) {      // [k, n0, n1]: the SUN's light x k seen edge-on rising to x 1 from n.v n0 to n1 -- a coursed roof seen low
    // shows the shadow strips the sun casts under its course butts foreshortened into most of what is seen; the sky's
    // light casts none (r6 pass 2: the sunlit shingle 1.68 x the photo in the low rear frame v153500, 1.08 - 1.10 in the
    // steep p28; on the whole colour it also put v25000's shaded front roof 0.84 -> 0.52)
    m.defines.SURF_GRAZE = '';
    U.surfGraze = { value: new THREE.Vector3(...o.graze) };
  }
  if (o.faceK) {      // [r, g, b]: the upright faces' colour x this (a tile band whose top and faces differ)
    m.defines.SURF_FACE = '';
    U.surfFaceK = { value: new THREE.Vector3(...o.faceK) };
  }
  if (o.worldUV !== undefined) {      // worldUV = the pattern's turn in plan (radians, from +X toward +Y of the model)
    m.defines.SURF_WORLD_UV = '';
    U.surfWorldRot = { value: new THREE.Vector2(Math.cos(o.worldUV), Math.sin(o.worldUV)) };
  }      // metres in plan instead of the mesh's UVs (ground surfaces)
  if (o.level) m.defines.SURF_LEVEL = '';      // the terrain's facets kept out of the light, with the mesh's own UVs
  m.userData.surf = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\nvarying vec2 vSurfUv;\n#ifdef SURF_HTINT\nvarying float vSurfY;\n#endif\n#ifdef SURF_BTINT\nvarying vec3 vSurfW;\n#endif\n#ifdef SURF_WORLD_UV\nuniform vec2 surfWorldRot;\n#endif')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvSurfUv = uv;\n#ifdef SURF_HTINT\nvSurfY = ( modelMatrix * vec4( position, 1.0 ) ).y;\n#endif\n#ifdef SURF_BTINT\nvSurfW = ( modelMatrix * vec4( position, 1.0 ) ).xyz;\n#endif\n#ifdef SURF_WORLD_UV\nif ( abs( normalize( mat3( modelMatrix ) * normal ).y ) > 0.6 ) { vec4 surfW = modelMatrix * vec4( position, 1.0 ); vSurfUv = vec2( surfWorldRot.x * surfW.x - surfWorldRot.y * surfW.z, - surfWorldRot.y * surfW.x - surfWorldRot.x * surfW.z );\n#ifdef USE_MAP\nvMapUv = ( mapTransform * vec3( vSurfUv, 1.0 ) ).xy;\n#endif\n#ifdef USE_NORMALMAP\nvNormalMapUv = ( normalMapTransform * vec3( vSurfUv, 1.0 ) ).xy;\n#endif\n}\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + FRAG_PARS)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + FRAG_ALBEDO)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef SURF_SPEC\nmaterial.specularColor *= surfSpecK;\nmaterial.specularF90 *= surfSpecK;\n#endif');
    if (o.graze) {      // the sun is the scene's first directional light (stage.js; looks/backdrop.js relies on it too)
      sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        'getDirectionalLightInfo( directionalLight, directLight );\n\t\tif ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= surfGrazeK;'));
    }
  };
  m.customProgramCacheKey = () => 'surfaces-4';
  return m;
}
