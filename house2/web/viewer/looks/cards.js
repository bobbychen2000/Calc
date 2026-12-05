// Leaf cards (round 4): alpha-tested leaf-spray cards on the plants near the house (zone 'planting', materials
// pl_leaf_card_*; out/tmp/round4/foliage_verdict.md: approach A, with its grafts).  Each material draws its own atlas of
// leaf sprays on a canvas at load (seeded, deterministic, no image files):
//   pl_leaf_card_birch   4 x 1 TALL cells (1 : 4): pendulous birch strands -- 0 a whole strand (a root knot splitting
//                        into strands), 1 strands running through (a chained strand's upper part), 2 strands ending in
//                        tapering tips, 3 an upright spray (the crown's top)
//   pl_leaf_card_patio   2 x 2: clusters of small elliptic leaves on twigs (the patio crape myrtles); 3 a sparse spray
//   pl_leaf_card_maple   2 x 2: Japanese maple sprays of palmate leaves -- 0 green with bronze, 1 lime, 2 yellow-green,
//                        3 a sparse tip spray
//   pl_leaf_card_shrub   4 x 2: 0 round green leaves, 1 bronze-red, 2 lavender (narrow grey leaves + purple spikes),
//                        3 a grassy / strappy tuft, 4 white blossom on twigs (the dogwood), 5 dark glossy green, 6 lime
//                        green, 7 a grey-green perennial with pink / magenta flowers (the beds' blooms)
//   pl_leaf_card_oak     2 x 2: dense small dark evergreen leaves (the live oaks); 3 a sparse edge spray
// Card UVs (model/zones/planting.py): fract = atlas coordinate (v = 0 at the card's root), floor(u) = tint class 0..7,
// floor(v) = shade class 0..7 (7 open sky .. 0 deep inside).  The vertex normals are bent outward from the crown, so
// the shader does NOT flip them on back faces.  Light through the leaves from behind is added (translucency), and the
// sun-facing outer tips get a highlight (the photos' bright leaf edges: p01's birch reaches L p90 ~160).
// Coverage: on the MSAA canvas the cut-out edge is alpha to coverage, and from ~1.3 mip levels down the coverage is the
// mipmapped alpha itself (the mean coverage of the texels the pixel spans): the crowns do not thin out with distance.
// In picture.js's refinement passes (plain targets, no MSAA) the cut-out is stochastic -- the passes average to the
// coverage; without MSAA at all it is a plain cut-out.  The shadow map uses three's own depth material with the
// atlas's alpha: dappled cut-out shadows.
// Look development: ?card_b= / ?card_p= / ?card_m= / ?card_s= / ?card_o= take JSON merged into that class's spec
// (birch / patio / maple / shrub / oak), e.g. ?card_b={"gain":[0.9,0.9,0.8],"tip":[0.6,1.5]}; keys: gain, through
// [r, g, b, k], vary [brightness, warm / cool, shade of class 0], sat, tip [amount, power, desaturation], cov [lo, hi],
// cut, env, envD, thrMax, leafSun, occ, glint, edge, rough, sway (see LEAVES).  The atlases are drawn in the background
// from register() on, while the model loads (?cardPrebuild=0: in the first material's factory, as before).
import * as THREE from 'three';

const shared = { time: { value: 0 } };
const Q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const PHONE = Q.has('phone') ? Q.get('phone') === '1'
  : typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;

// ---- small tools ------------------------------------------------------------------------------------------------------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
const css = (c, k = 1) => `rgb(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))})`;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const pick = (R, arr) => arr[Math.min(arr.length - 1, Math.floor(R() * arr.length))];
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// ---- drawing leaves (a cell's own units: x right 0..1, y DOWN 0..asp; a card's root is the bottom centre) ------------
function leafShape(c, len, wid, belly, tipw) {
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(len * belly, -wid, len * 0.8, -wid * tipw, len, 0);
  c.bezierCurveTo(len * 0.8, wid * tipw, len * belly, wid, 0, 0);
}
function leaf(c, R, x, y, ang, len, wid, col, o = {}) {
  const belly = o.belly ?? 0.3, tipw = o.tipw ?? 0.45;
  c.save();
  c.translate(x, y); c.rotate(ang);
  leafShape(c, len, wid, belly, tipw);
  c.fillStyle = css(col); c.fill();
  c.beginPath(); c.moveTo(0, 0); c.lineTo(len, 0); c.bezierCurveTo(len * 0.8, wid * tipw, len * belly, wid, 0, 0);
  c.fillStyle = `rgba(0,0,0,${o.shade ?? 0.16})`; c.fill();
  if (o.gloss) {
    c.beginPath(); c.moveTo(len * 0.12, -wid * 0.12);
    c.bezierCurveTo(len * 0.35, -wid * 0.75, len * 0.7, -wid * 0.5, len * 0.9, -wid * 0.06);
    c.bezierCurveTo(len * 0.7, -wid * 0.2, len * 0.35, -wid * 0.25, len * 0.12, -wid * 0.12);
    c.fillStyle = `rgba(200,212,180,${o.gloss * (0.3 + 0.7 * R())})`; c.fill();
  }
  if (o.rib) {
    c.strokeStyle = o.rib; c.lineWidth = Math.max(len * 0.035, 0.0018);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(len * 0.94, 0); c.stroke();
  }
  c.restore();
}
// a palmate (Japanese maple) leaf: 5-7 pointed lobes fanned from its stalk, the middle one longest
function palmate(c, R, x, y, ang, size, col, o = {}) {
  const n = o.lobes ?? (R() < 0.5 ? 5 : 7), spread = o.spread ?? 2.3;
  c.save();
  c.translate(x, y); c.rotate(ang);
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) - 0.5 : 0;            // -0.5 .. 0.5 across the fan
    const a = u * spread, L = size * (1 - 0.55 * Math.abs(u) * Math.abs(u) * 2.2) * (0.9 + 0.2 * R());
    const sh = 0.82 + 0.3 * R();
    c.save(); c.rotate(a);
    leafShape(c, L, L * 0.2, 0.32, 0.3);
    c.fillStyle = css(col, sh); c.fill();
    c.beginPath(); c.moveTo(0, 0); c.lineTo(L, 0); c.bezierCurveTo(L * 0.8, L * 0.06, L * 0.32, L * 0.2, 0, 0);
    c.fillStyle = 'rgba(0,0,0,0.14)'; c.fill();
    c.restore();
  }
  c.restore();
}
function stroke(c, x0, y0, x1, y1, w, col, bend = 0) {
  const mx = (x0 + x1) / 2 - (y1 - y0) * bend, my = (y0 + y1) / 2 + (x1 - x0) * bend;
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(mx, my, x1, y1); c.stroke();
}
const inside = (x, y, m = 0.035) => x > m && x < 1 - m && y > m && y < 1 - m * 0.4;

// --- a round cluster of leaves; o: { n, len, wid, rad, cy, hang, holes, core, twigs, accent, pal }
function drawCluster(pal, opt) {
  return (c, R, k) => {
    const o = { ...opt, ...(opt.cells ? opt.cells[k] : {}) };
    const P = o.pal || pal;
    const cx = 0.5 + (R() - 0.5) * 0.06, cy = o.cy ?? 0.52, rad = o.rad ?? 0.4;
    const ph = [R() * 6.3, R() * 6.3, R() * 6.3];
    const edge = (th) => rad * (0.8 + 0.14 * Math.sin(3 * th + ph[0]) + 0.1 * Math.sin(5 * th + ph[1]) + 0.06 * Math.sin(8 * th + ph[2]));
    const nt = o.twigs ?? 5;
    for (let i = 0; i < nt; i++) {
      const th = R() * 6.3, r = edge(th) * (0.4 + 0.5 * R());
      stroke(c, 0.5, 0.99, cx + Math.cos(th) * r, cy + Math.sin(th) * r, 0.004 + R() * 0.005, css(P.twig, 0.8 + 0.4 * R()), (R() - 0.5) * 0.3);
    }
    const n = Math.round(o.n * (o.fill ?? 1));
    for (let i = 0; i < n; i++) {
      const layer = i / n;
      const th = R() * 6.3, rr = Math.pow(R(), o.core ?? 0.62) * edge(th);
      if (o.holes && Math.sin(th * 3 + ph[1]) * Math.sin(rr * 19 + ph[2]) > o.holes) continue;
      const x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr * (o.squash ?? 1);
      const out = Math.atan2(y - cy, x - cx);
      let a = out + (R() - 0.5) * 2.2;
      a = a + (o.hang ?? 0) * Math.sin(Math.PI / 2 - a);
      const len = o.len * (0.7 + 0.6 * R()), wid = len * o.wid * (0.8 + 0.4 * R());
      if (!inside(x + Math.cos(a) * len, y + Math.sin(a) * len, 0.02) || !inside(x, y, 0.02)) continue;
      let col = R() < (o.accent ?? 0.18) ? pick(R, P.accent) : pick(R, P.main);
      const b = (layer < 0.34 ? 0.55 : layer < 0.7 ? 0.78 : 1.0) * (0.86 + 0.28 * R()) * (1.08 - 0.3 * sstep(-0.2, 0.9, (y - cy) / rad));
      col = [col[0] * b, col[1] * b, col[2] * b];
      leaf(c, R, x, y, a, len, wid, col, { belly: o.belly, tipw: o.tipw, shade: o.shade, gloss: layer > 0.5 ? o.gloss : 0, rib: o.rib && layer > 0.3 ? o.rib : null });
    }
  };
}

// --- birch: pendulous strands in a TALL cell (x 0..1, y 0..asp, the root at (0.5, asp), the strands run up = world down)
const BIRCH_PAL = {
  // (r4 checker: the photo's birch is a darker, bluer green, 87 / 100 / 64 -- not the yellow-green of the first pass)
  // (r4 checker r2: under the sky's blue light that read grey-green, saturation 0.29-0.31 against 0.45-0.50: a purer green)
  main: [[86, 114, 50], [98, 126, 56], [76, 102, 44], [108, 134, 62], [90, 120, 52]],
  accent: [[146, 166, 92], [60, 84, 34], [124, 146, 78]],
  twig: [64, 48, 40],
};
function birchStrand(c, R, pts, o) {
  // pts: polyline from its root end to its tip end.  The leaves sit in CLUMPS along it (short spurs with 4-9 leaves,
  // every 0.2-0.4 cell widths, a few single leaves between): at a distance the mipmapped alpha stays clumpy.
  const pal = BIRCH_PAL;
  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / (pts.length - 1);
    stroke(c, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], lerp(o.w0 ?? 0.012, 0.004, t), css(pal.twig, 0.85 + 0.3 * R()));
  }
  const seg = [0];
  for (let i = 1; i < pts.length; i++) seg.push(seg[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = seg[seg.length - 1];
  const at = (s) => {
    let i = 1;
    while (i < seg.length - 1 && seg[i] < s) i++;
    const f = (s - seg[i - 1]) / Math.max(seg[i] - seg[i - 1], 1e-9);
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    return [lerp(x0, x1, f), lerp(y0, y1, f), Math.atan2(y1 - y0, x1 - x0)];
  };
  // a spur's leaves hang ALONG it (from its base out to its end, alternating sides, pointing down the strand and out),
  // not from one point: one point drew rosettes with the cell's background between them (r4 checker r2)
  const put = (x, y, da, side, n, spread, b, t, sx = 0, sy = 0) => {
    for (let q = 0; q < n; q++) {
      const f = n > 1 ? (q + 0.5 * R()) / n : 0;
      const a = da + side * (0.3 + R() * 0.8) * (q % 2 ? -1 : 1) + (R() - 0.5) * spread;
      const len = (o.len ?? 0.11) * (0.75 + 0.5 * R()) * (1 - 0.25 * t), wid = len * (0.55 + 0.15 * R());
      let col = R() < 0.2 ? pick(R, pal.accent) : pick(R, pal.main);
      const bb = b * (0.82 + 0.36 * R());
      col = [col[0] * bb, col[1] * bb, col[2] * bb];
      const ox = (R() - 0.5) * 0.025 + sx * f, oy = (R() - 0.5) * 0.025 + sy * f;
      leaf(c, R, x + ox, y + oy, a, len, wid, col, { belly: 0.22, tipw: 0.32, shade: 0.22, rib: 'rgba(160,176,96,0.4)', gloss: o.gloss ?? 0.25 });
    }
  };
  let s = total * (o.bare ?? 0.04) + R() * 0.1, side = R() < 0.5 ? -1 : 1;
  while (s < total) {
    const [x, y, da] = at(s), t = s / total;
    side = -side;
    const b = pick(R, o.tones ?? [0.32, 0.52, 0.75, 0.98, 1.2, 1.42]);
    const sa = da + side * (0.25 + R() * 0.4), sl = 0.06 + R() * 0.08;
    const bx = x + Math.cos(sa) * sl, by = y + Math.sin(sa) * sl;
    stroke(c, x, y, bx, by, 0.004, css(pal.twig, 0.9 + 0.2 * R()));
    put(x + (bx - x) * 0.25, y + (by - y) * 0.25, da, side, (o.clump ?? 6) + Math.floor(R() * 4) - 1, 0.9, b, t, (bx - x) * 0.85, (by - y) * 0.85);
    const gap = (o.gap ?? 0.28) * (0.7 + 0.6 * R());
    const nl = Math.floor(R() * (o.between ?? 2.5));
    for (let q = 0; q < nl; q++) {
      const [qx, qy, qa] = at(Math.min(total, s + gap * (q + 1) / (nl + 1)));
      put(qx, qy, qa, q % 2 ? side : -side, 1, 0.3, pick(R, [0.55, 0.8, 1.0]), t);
    }
    s += gap;
  }
}
function strandPath(R, x0, y0, x1, y1, n, wig) {
  const pts = [];
  const ph = R() * 6.3, fr = 0.8 + R() * 1.4;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([lerp(x0, x1, t) + wig * Math.sin(ph + fr * 6.3 * t) * Math.sin(Math.PI * t), lerp(y0, y1, t)]);
  }
  return pts;
}
function drawBirch(c, R, k, asp) {
  // round 5 (planting judge: 'a weeping willow curtain', leaves oversized / spotty): 4 x 2 cells of 1 : 2 -- 0-5 SHORT
  // hanging sprays (a root knot splitting into 3-6 strands that fan out and taper, leaves ~half r4's size in clumps along
  // them), 6 an upright spray (the crown's top), 7 a sparse twig with a few leaves
  const keep = (x) => Math.min(0.92, Math.max(0.08, x));
  const tones = [0.5, 0.62, 0.76, 0.9, 1.04, 1.18];
  if (k === 6) {
    for (let s = 0; s < 4; s++) {
      const x1 = keep(0.5 + (s - 1.5) * 0.2 + (R() - 0.5) * 0.08), y1 = asp * (0.05 + 0.25 * R());
      birchStrand(c, R, strandPath(R, 0.5, asp * 0.99, x1, y1, 14, 0.04), { len: 0.05, clump: 8, gap: 0.16, bare: 0.12, tones });
    }
    return;
  }
  const n = k === 7 ? 3 : [6, 5, 5, 4, 5, 4][k];
  for (let s = 0; s < n; s++) {
    const u = n > 1 ? (s - (n - 1) / 2) / ((n - 1) / 2) : 0;        // -1 .. 1 across the cell
    const xe = keep(0.5 + u * (0.3 + 0.08 * (k % 3)) + (R() - 0.5) * 0.12);
    const ye = asp * (Math.abs(u) < 0.5 ? 0.03 + 0.1 * R() : 0.08 + 0.3 * R());
    const xs = 0.5 + u * 0.04;
    birchStrand(c, R, strandPath(R, xs, asp * 0.985, xe, ye, 24, 0.03), k === 7
      ? { len: 0.05, clump: 4, gap: 0.3, between: 1.0, bare: 0.25, w0: 0.006, tones }
      : { len: 0.048, clump: 9, gap: 0.15, between: 3.0, bare: 0.06, w0: 0.007, tones });
  }
  stroke(c, 0.5, asp * 0.995, 0.5, asp * 0.94, 0.012, css(BIRCH_PAL.twig));
}

// --- Japanese maple: a spray of palmate leaves on a forked twig from the root (bottom centre), the leaves layered
// outward to the card's edges; o: { n, size, pal, sparse }
function drawMaple(pal, o) {
  return (c, R) => {
    const tw = [];                                        // twig ends: the leaves gather round them
    const nt = o.sparse ? 4 : 7;
    for (let i = 0; i < nt; i++) {
      const a = -Math.PI / 2 + (i / (nt - 1) - 0.5) * 2.4 + (R() - 0.5) * 0.3;
      const L = (o.sparse ? 0.45 : 0.5) + R() * 0.35;
      const x1 = 0.5 + Math.cos(a) * L * 0.62, y1 = 0.98 + Math.sin(a) * L;
      stroke(c, 0.5, 0.99, x1, y1, 0.006 + R() * 0.004, css(pal.twig, 0.85 + 0.3 * R()), (R() - 0.5) * 0.25);
      tw.push([x1, y1, a]);
    }
    const n = o.n;
    for (let i = 0; i < n; i++) {
      const layer = i / n;
      const [tx, ty, ta] = pick(R, tw);
      const f = Math.pow(R(), 0.7);
      const x = lerp(0.5, tx, 0.35 + 0.65 * f) + (R() - 0.5) * 0.16, y = lerp(0.99, ty, 0.35 + 0.65 * f) + (R() - 0.5) * 0.16;
      const size = o.size * (0.75 + 0.5 * R());
      if (!inside(x, y, size * 0.9)) continue;
      const a = ta + (R() - 0.5) * 1.6;
      let col = R() < (o.accent ?? 0.2) ? pick(R, pal.accent) : pick(R, pal.main);
      const b = (layer < 0.3 ? 0.58 : layer < 0.65 ? 0.8 : 1.0) * (0.88 + 0.24 * R());
      col = [col[0] * b, col[1] * b, col[2] * b];
      stroke(c, x, y, x - Math.cos(a) * size * 0.45, y - Math.sin(a) * size * 0.45, 0.003, css(pal.twig));
      palmate(c, R, x, y, a, size, col);
    }
  };
}

// --- dogwood: white four-bract flowers on twigs with a few fresh leaves
function drawBlossom(c, R) {
  const twig = [86, 72, 60];
  const ends = [];
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i / 6 - 0.5) * 2.6 + (R() - 0.5) * 0.3, L = 0.5 + R() * 0.38;
    const x1 = 0.5 + Math.cos(a) * L * 0.62, y1 = 0.98 + Math.sin(a) * L;
    stroke(c, 0.5, 0.99, x1, y1, 0.006, css(twig, 0.9 + 0.2 * R()), (R() - 0.5) * 0.2);
    ends.push([x1, y1]);
  }
  for (let i = 0; i < 40; i++) {
    const [ex, ey] = pick(R, ends), f = 0.4 + 0.6 * R();
    const x = lerp(0.5, ex, f) + (R() - 0.5) * 0.1, y = lerp(0.99, ey, f) + (R() - 0.5) * 0.1, len = 0.06 + 0.04 * R();
    if (!inside(x, y, 0.08)) continue;
    const col = pick(R, [[110, 138, 60], [126, 150, 70], [96, 122, 52]]);
    leaf(c, R, x, y, R() * 6.3, len, len * 0.5, col, { belly: 0.4, tipw: 0.5, shade: 0.15 });
  }
  for (let i = 0; i < 34; i++) {
    const [ex, ey] = pick(R, ends), f = 0.55 + 0.45 * R();
    const x = lerp(0.5, ex, f) + (R() - 0.5) * 0.12, y = lerp(0.99, ey, f) + (R() - 0.5) * 0.12, s = 0.032 + 0.018 * R();
    if (!inside(x, y, s * 2.4)) continue;
    const a0 = R() * 1.57, v = 0.9 + 0.12 * R();
    for (let q = 0; q < 4; q++) {
      const col = [240 * v, 238 * v, 222 * v];
      leaf(c, R, x, y, a0 + q * Math.PI / 2, s * 1.9, s * 1.05, col, { belly: 0.45, tipw: 0.75, shade: 0.08 });
    }
    c.beginPath(); c.arc(x, y, s * 0.25, 0, 6.3); c.fillStyle = 'rgb(150,160,80)'; c.fill();
  }
}

// --- a flowering perennial: grey-green leaves, small pink / magenta / pale flowers over them (the beds' blooms)
function drawFlowers(c, R) {
  drawCluster(PAL.shrub, { n: 420, len: 0.05, wid: 0.5, rad: 0.42, belly: 0.42, tipw: 0.6, cy: 0.56, holes: 0.3,
    pal: { main: [[86, 108, 64], [98, 120, 72], [76, 96, 56], [104, 122, 84]], accent: [[120, 136, 90], [64, 84, 48]], twig: [80, 70, 52] } })(c, R, 0);
  const cols = [[186, 82, 146], [204, 110, 164], [170, 76, 126], [226, 204, 216], [158, 116, 176]];
  for (let i = 0; i < 12; i++) {                        // (r4 checker: a few pink dots, not a pink mound)
    const a = R() * 6.3, r = Math.sqrt(R()) * 0.36, x = 0.5 + Math.cos(a) * r, y = 0.5 + Math.sin(a) * r * 0.9 - 0.04;
    if (!inside(x, y, 0.05)) continue;
    const col = pick(R, cols), s = 0.014 + 0.012 * R(), v = 0.85 + 0.25 * R();
    for (let q = 0; q < 5; q++) {
      c.beginPath(); c.ellipse(x + Math.cos(q * 1.257) * s * 0.8, y + Math.sin(q * 1.257) * s * 0.8, s * 0.7, s * 0.5, q * 1.257, 0, 6.3);
      c.fillStyle = css(col, v); c.fill();
    }
  }
}

// --- lavender: narrow grey-green leaves from the root, purple spikes on thin stalks above them
function drawLavender(c, R) {
  const leafPal = [[108, 124, 96], [120, 136, 104], [96, 112, 86], [132, 144, 112]];
  for (let i = 0; i < 150; i++) {
    const a = -Math.PI / 2 + (R() - 0.5) * 2.4 * Math.pow(R(), 0.6), r0 = R() * 0.08;
    const x = 0.5 + Math.cos(a) * r0 * 2, y = 0.98 - R() * 0.35;
    const len = 0.06 + R() * 0.07;
    const b = (i < 60 ? 0.6 : 1.0) * (0.85 + 0.3 * R());
    const col = pick(R, leafPal);
    leaf(c, R, x, y, a + (R() - 0.5) * 0.6, len, len * 0.16, [col[0] * b, col[1] * b, col[2] * b], { belly: 0.4, tipw: 0.5, shade: 0.12 });
  }
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI / 2 + (R() - 0.5) * 1.5, L = 0.45 + R() * 0.35;
    const x0 = 0.5 + (R() - 0.5) * 0.2, y0 = 0.85;
    const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L;
    if (!inside(x1, y1, 0.04)) continue;
    stroke(c, x0, y0, x1, y1, 0.004, 'rgb(110,122,90)');
    const sp = 0.06 + R() * 0.05;
    for (let j = 0; j < 7; j++) {
      const t = 1 - (j / 7) * sp / L;
      const px = lerp(x0, x1, t), py = lerp(y0, y1, t);
      const v = 0.85 + 0.3 * R();
      c.beginPath(); c.ellipse(px, py, 0.008, 0.011, a, 0, 6.3);
      c.fillStyle = css([118 * v, 96 * v, 168 * v]); c.fill();
    }
  }
}
// --- a grassy / strappy perennial tuft: narrow arching blades, a few small flowers
function drawGrass(c, R) {
  const pal = [[92, 120, 50], [104, 132, 56], [80, 106, 44], [120, 140, 66]];
  for (let i = 0; i < 90; i++) {
    const x0 = 0.5 + (R() - 0.5) * 0.14, y0 = 0.98;
    const a = -Math.PI / 2 + (R() - 0.5) * 2.2, L = 0.35 + R() * 0.5;
    const x1 = x0 + Math.cos(a) * L, y1 = y0 + Math.sin(a) * L * 0.9;
    if (!inside(x1, y1, 0.03)) continue;
    const b = (i < 35 ? 0.6 : 1.0) * (0.85 + 0.3 * R());
    stroke(c, x0, y0, x1, y1, 0.008 + R() * 0.006, css(pick(R, pal), b), (R() - 0.5) * 0.35);
  }
  for (let i = 0; i < 10; i++) {
    const x = 0.25 + R() * 0.5, y = 0.15 + R() * 0.4;
    c.beginPath(); c.arc(x, y, 0.012 + R() * 0.01, 0, 6.3);
    c.fillStyle = pick(R, ['rgb(236,232,214)', 'rgb(214,200,120)', 'rgb(196,120,170)']); c.fill();
  }
}

const PAL = {
  patio: { main: [[150, 166, 80], [166, 180, 90], [134, 150, 70], [158, 172, 100]], accent: [[196, 198, 120], [146, 130, 82], [112, 132, 60]], twig: [118, 100, 80] },
  shrub: { main: [[70, 100, 42], [80, 112, 46], [62, 90, 38], [76, 106, 50]], accent: [[110, 136, 62], [56, 80, 34]], twig: [70, 58, 44] },
  // the beds' fine perennials (salvia, catmint, rose leaves): yellow-green and grey-green mixed
  // (r2: the beds read uniformly pale grey-green against the photos' mix of mid / dark greens and grey lavender)
  fine: { main: [[84, 116, 48], [98, 128, 56], [70, 98, 40], [100, 118, 82], [62, 90, 36], [90, 110, 70]], accent: [[132, 152, 88], [118, 132, 104], [52, 76, 30]], twig: [80, 70, 52] },
  bronze: { main: [[110, 66, 46], [124, 78, 52], [96, 58, 42], [118, 88, 58]], accent: [[90, 100, 52], [104, 110, 60], [140, 96, 64]], twig: [72, 48, 40] },
  dark: { main: [[40, 62, 30], [48, 72, 34], [34, 54, 26], [52, 76, 40]], accent: [[78, 98, 52], [30, 44, 22]], twig: [60, 50, 40] },
  lime: { main: [[132, 160, 62], [146, 172, 70], [118, 146, 56], [140, 166, 84]], accent: [[176, 186, 96], [100, 128, 48]], twig: [90, 78, 60] },
  yellow: { main: [[168, 166, 62], [182, 176, 72], [150, 152, 56], [176, 172, 90]], accent: [[198, 190, 110], [130, 140, 56]], twig: [100, 84, 60] },
  maple: { main: [[118, 140, 40], [130, 150, 46], [104, 124, 36], [124, 140, 56]], accent: [[150, 150, 60], [124, 90, 50]], twig: [84, 64, 54] },
  mapleLime: { main: [[150, 172, 70], [164, 184, 80], [136, 160, 62], [156, 176, 92]], accent: [[184, 192, 100], [120, 146, 56]], twig: [96, 80, 62] },
  mapleYellow: { main: [[176, 172, 70], [188, 182, 82], [160, 160, 62], [182, 176, 96]], accent: [[200, 190, 110], [150, 160, 70]], twig: [104, 86, 64] },
  oak: { main: [[52, 66, 30], [60, 74, 34], [44, 58, 26], [66, 80, 40]], accent: [[92, 104, 52], [36, 48, 22], [80, 86, 50]], twig: [62, 52, 42] },
  // r4 (blobs lane): the hedges' fringes -- p22's yellow-green screen behind the north wall (lit leaves ~150 165 70,
  // the mass 57 64 30), the mid-green and the dark olive clipped evergreens (p18, frame 159.5 s)
  // (r4c: a shade darker and less saturated -- the orchard balls read 118 against 84 at 140.5 s, p24's screen B / G 0.27 against 0.5)
  hedgeYG: { main: [[110, 124, 52], [120, 132, 58], [98, 112, 46], [114, 124, 64]], accent: [[142, 148, 82], [78, 94, 38], [130, 134, 92]], twig: [84, 70, 52] },
  hedgeMid: { main: [[76, 100, 38], [86, 110, 42], [68, 90, 34], [82, 104, 50]], accent: [[118, 136, 62], [52, 74, 30]], twig: [70, 58, 44] },
  hedgeOlive: { main: [[58, 70, 30], [66, 78, 34], [50, 62, 26], [70, 82, 42]], accent: [[96, 108, 54], [40, 52, 24], [84, 92, 56]], twig: [62, 52, 42] },
  // (r4c checker: the blue-green read cold beside the photos' olive evergreens (Lab hue ~107): warmed to a dark olive-green)
  hedgeBlue: { main: [[50, 64, 32], [58, 72, 36], [44, 56, 28], [62, 76, 42]], accent: [[90, 104, 58], [34, 46, 24]], twig: [58, 50, 42] },
};

// through: [r, g, b, k] colour and amount of the light through the leaves (only the outer cards: x (shade class / 7)^2,
// the direct light as the shadow map lets it reach the card, at most thrMax (0.6) x the front-lit diffuse); vary:
// [brightness +-, warm / cool +-, shade of class 0]; gain: linear colour multiplier (calibrated against the photos); sat:
// saturation (1 = the atlas's); envD: the image-based DIFFUSE light's level (three's envMapIntensity: the sky lighting
// the crown); env: the leaves' REFLECTIONS alone; leafSun: share of the sun's diffuse taken with each leaf's own hashed
// facing instead of the crown's smooth normal (bright leaves among dark ones on the side away from the sun); tip:
// [highlight of the sun-facing (N.L > 0.6) outer tips, its power along the card, its desaturation (0.8)]; occ: [the
// indirect diffuse at shade class 0, its specular there, the light through the leaves there] (x (class / 7)^2 up to 1:
// the inner crown dark, as the photos -- and as the refined still's shadowed sky light has it); glint: [amount, the
// leaves' own roughness, their tilt off the card, glint cell in texels] (waxy leaves mirroring the sun / sky: sparse
// near-white sparkle on the outer leaves, band-limited to its mean where a cell is under a pixel); cov: [lo, hi] of the
// distant (mipmapped) coverage ramp; edge: [lo, hi] of |N.V| over which an edge-on card fades out (no smears);
// atlas: cells [columns, rows]; size: [width, height] px
// Calibrated (round 4, after the alpha-to-coverage alpha fix: keepAlpha) on the plain still through the photos' cameras,
// leaf pixels p10 / p50 / p90 (photo in brackets): birch p01 36 / 79 / 171 (35 / 86 / 165), hero 46 / 86 / 157 (38 / 94 /
// 190), the named front view's sunlit crowns 71 / 141 / 214; maple p20 63 / 104 / 159, saturation 0.70 (52 / 112 /
// 213, 0.77); the hero's front beds 49 / 97 / 154 (47 / 135 / 211: sunlit in the photo, in the house's shade in the
// model).
const LEAVES = {
  // round 5: 4 x 2 cells of short sprays (planting.py BIRCH_SPRAY); less saturated (p01 sat 0.45 / b* 21 against 0.35 / 15)
  // and less speckled (hp1 25.6 against 15.5: the tip lift and the glints halved)
  pl_leaf_card_birch: { size: [1024, 1024], atlas: [4, 2], seed: 111, rough: 0.7, cut: 0.4, sway: 0.03, through: [0.85, 1.0, 0.6, 1.4], vary: [0.16, 0.05, 0.3], env: 0.5, envD: 1.0,
    gain: [3.4, 3.4, 3.6], sat: 0.82, thrMax: 0.8, leafSun: 1.2, tip: [0.45, 0.9], occ: [0.15, 0.16, 0.15], glint: [0.5, 0.32, 0.6, 9], cov: [0.05, 0.45], edge: [0.12, 0.3],
    draw: (c, R, k, asp) => drawBirch(c, R, k, asp) },
  // (round 5, issue 12: the backlit patio crape myrtles read near-black at p21 / v133400 -- more light through the leaves)
  pl_leaf_card_patio: { size: [1024, 1024], atlas: [2, 2], seed: 222, rough: 0.7, cut: 0.4, sway: 0.02, through: [0.95, 1.0, 0.75, 1.6], vary: [0.2, 0.05, 0.35], env: 0.7, envD: 1.0,
    gain: [1.0, 1.0, 0.92], sat: 0.95, thrMax: 1.0, tip: [0, 1.0], occ: [0.35, 0.25, 0.15], glint: [0.6, 0.35, 0.6, 7], cov: [0.08, 0.6], edge: [0.12, 0.3],
    draw: drawCluster(PAL.patio, { n: 360, len: 0.075, wid: 0.42, rad: 0.44, hang: 0.3, belly: 0.4, tipw: 0.5, gloss: 0.2, rib: 'rgba(170,186,110,0.4)',
      cells: [{ n: 300, holes: 0.3 }, { n: 280, core: 0.5, holes: 0.25 }, { n: 240, holes: 0.45 }, { n: 120, rad: 0.38, holes: 0.12, twigs: 8 }] }) },
  pl_leaf_card_maple: { size: [1024, 1024], atlas: [2, 2], seed: 555, rough: 0.75, cut: 0.4, sway: 0.02, through: [0.75, 0.8, 0.3, 1.0], vary: [0.18, 0.06, 0.35], env: 0.5, envD: 0.85,
    gain: [1.6, 1.6, 1.3], sat: 1.65, thrMax: 0.7, tip: [0.3, 1.0, 0.25], occ: [0.35, 0.25, 0.15], glint: [0.25, 0.35, 0.6, 12], cov: [0.08, 0.6], edge: [0.2, 0.36],
    draw: (c, R, k) => (k === 0 ? drawMaple(PAL.maple, { n: 120, size: 0.085, accent: 0.1 })
      : k === 1 ? drawMaple(PAL.mapleLime, { n: 120, size: 0.085 })
        : k === 2 ? drawMaple(PAL.mapleYellow, { n: 120, size: 0.085 })
          : drawMaple(PAL.maple, { n: 60, size: 0.08, sparse: true, accent: 0.3 }))(c, R) },
  // shrub cells: fine leaves (r4 checker: the beds' plants are airy, fine-textured), 0 a grey / yellow-green perennial
  pl_leaf_card_shrub: { size: [2048, 1024], atlas: [4, 2], seed: 333, rough: 0.85, cut: 0.4, sway: 0.01, through: [0.9, 1.0, 0.4, 0.5], vary: [0.10, 0.04, 0.4], env: 0.8, envD: 0.9,
    gain: [1.22, 1.22, 1.18], sat: 0.92, tip: [0.2, 1.0], occ: [0.4, 0.3, 0.2], glint: [0.35, 0.4, 0.6, 7], cov: [0.08, 0.6], edge: [0.12, 0.3],
    draw: (c, R, k) => [
      drawCluster(PAL.fine, { n: 760, len: 0.045, wid: 0.5, rad: 0.44, belly: 0.42, tipw: 0.6, gloss: 0.06, holes: 0.35, accent: 0.3 }),
      drawCluster(PAL.bronze, { n: 520, len: 0.06, wid: 0.5, rad: 0.44, belly: 0.4, tipw: 0.6, accent: 0.35, holes: 0.25 }),
      drawLavender, drawGrass, drawBlossom,
      drawCluster(PAL.dark, { n: 560, len: 0.055, wid: 0.5, rad: 0.44, belly: 0.4, tipw: 0.6, gloss: 0.3, holes: 0.2 }),
      drawCluster(PAL.lime, { n: 620, len: 0.048, wid: 0.55, rad: 0.44, belly: 0.42, tipw: 0.7, gloss: 0.06, holes: 0.3 }),
      drawFlowers,
    ][k](c, R, k) },
  // r4 (blobs lane): the FRINGE of the hedges' blob bodies (planting.py _hedge_fringe): 0.5-0.9 m cards along their tops
  // and sides, a mat of ~900 small leaves (2-3 cm on a 0.75 m card) with a ragged outline; cells 0 yellow-green (the
  // north screen), 1 mid green, 2 dark olive, 3 dark blue-green
  // (r4c checker: the fringe read pale / flat over the bodies -- the sky in the cards' reflections: env 0.7 -> 0.35, a
  // little darker and more saturated, the cards' tone the body's)
  pl_leaf_card_hedge: { size: [1024, 1024], atlas: [2, 2], seed: 666, rough: 0.8, cut: 0.4, sway: 0.004, through: [0.7, 0.85, 0.3, 0.5], vary: [0.14, 0.05, 0.35], env: 0.35, envD: 0.85,
    gain: [0.92, 0.92, 0.84], sat: 1.0, tip: [0.25, 1.0], occ: [0.35, 0.25, 0.15], glint: [0.35, 0.4, 0.6, 5], cov: [0.06, 0.55], edge: [0.12, 0.3],
    // (~2100 leaves a cell: the cells' coverage ~0.85, so a distant (mipmapped) card stays a leafy mass -- 900 leaves
    // covered ~40 % of the cell and the cards faded to scattered flakes beyond ~10 m)
    // (r4c checker: 4 cm leaves read coarse on a clipped hedge -- 3 cm, ~1.8 x as many: the same coverage)
    draw: drawCluster(PAL.hedgeMid, { n: 3700, len: 0.030, wid: 0.5, rad: 0.47, core: 0.5, belly: 0.42, tipw: 0.6, accent: 0.2, twigs: 2, gloss: 0.12, holes: 0.75,
      cells: [{ pal: PAL.hedgeYG }, { pal: PAL.hedgeMid }, { pal: PAL.hedgeOlive }, { pal: PAL.hedgeBlue, gloss: 0.25 }] }) },
  // round 5: the lot's belts' fringe (planting.py _belt_crown) -- the hedge atlas (shared, no new texture), a darker,
  // less saturated tone (v015000's belts read b* 16-18 / saturation 0.41-0.46 against the photo's 6-9 / 0.31-0.33), and
  // on the phone tier faded out from 38 to 50 m from the eye (the judge's frame-time ratio: the belts' fringe)
  pl_leaf_card_belt: { atlasOf: 'pl_leaf_card_hedge', size: [1024, 1024], atlas: [2, 2], seed: 666, rough: 0.8, cut: 0.4, sway: 0.006,
    through: [0.7, 0.85, 0.4, 0.45], vary: [0.14, 0.05, 0.35], env: 0.3, envD: 0.8, gain: [0.74, 0.78, 0.78], sat: 0.78, tip: [0.2, 1.0],
    occ: [0.3, 0.22, 0.12], glint: [0.25, 0.4, 0.6, 5], cov: [0.06, 0.55], edge: [0.12, 0.3], farPhone: [38, 50] },
  // (round 4 blobs: gain 1 read the live oaks 0.55-0.7 x the photos' values in p22 / p28 -- 'olive, lit on top'; r4c: the
  // fireplace oak still 37 against 73 at p22 and greyer there (sat 0.36): x 1.25, less saturated)
  pl_leaf_card_oak: { size: [512, 512], atlas: [2, 2], seed: 444, rough: 0.8, cut: 0.4, sway: 0.006, through: [0.6, 0.7, 0.3, 0.45], vary: [0.10, 0.04, 0.35], env: 0.75, envD: 0.85,
    gain: [2.2, 2.05, 1.75], sat: 0.85, tip: [0.25, 1.0], occ: [0.35, 0.25, 0.15], glint: [0.5, 0.35, 0.6, 5], cov: [0.06, 0.55], edge: [0.12, 0.3],
    draw: drawCluster(PAL.oak, { n: 650, len: 0.045, wid: 0.45, rad: 0.45, belly: 0.4, tipw: 0.6, accent: 0.2, twigs: 3, gloss: 0.15,
      cells: [{}, { n: 600, core: 0.5 }, { n: 560, holes: 0.25 }, { n: 220, rad: 0.38, twigs: 8, holes: 0.05 }] }) },
};
// look development: per-class JSON overrides
for (const [k, name] of [['b', 'birch'], ['p', 'patio'], ['m', 'maple'], ['s', 'shrub'], ['o', 'oak'], ['h', 'hedge']]) {
  const v = Q.get('card_' + k);
  if (!v) continue;
  try { Object.assign(LEAVES['pl_leaf_card_' + name], JSON.parse(v)); } catch (e) { console.warn('card_' + k + ': not JSON', e); }
}

// colour of empty texels = the colour of the nearest leaf (two sweeps), so mip-maps and soft edges do not darken
function bleed(d, w, h) {
  const n = w * h, ok = new Uint8Array(n);
  let sr = 0, sg = 0, sb = 0, cnt = 0;
  for (let i = 0; i < n; i++) if (d[i * 4 + 3] > 48) { ok[i] = 1; sr += d[i * 4]; sg += d[i * 4 + 1]; sb += d[i * 4 + 2]; cnt++; }
  const mr = cnt ? sr / cnt : 80, mg = cnt ? sg / cnt : 90, mb = cnt ? sb / cnt : 50;
  const copy = (i, j) => { d[i * 4] = d[j * 4]; d[i * 4 + 1] = d[j * 4 + 1]; d[i * 4 + 2] = d[j * 4 + 2]; ok[i] = 2; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (ok[i]) continue;
    if (x > 0 && ok[i - 1]) copy(i, i - 1); else if (y > 0 && ok[i - w]) copy(i, i - w);
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (ok[i] === 1) continue;
    if (x < w - 1 && ok[i + 1] === 1) copy(i, i + 1);
    else if (y < h - 1 && ok[i + w] === 1) copy(i, i + w);
    else if (!ok[i]) { if (x < w - 1 && ok[i + 1]) copy(i, i + 1); else if (y < h - 1 && ok[i + w]) copy(i, i + w); }
  }
  for (let i = 0; i < n; i++) if (!ok[i]) { d[i * 4] = mr; d[i * 4 + 1] = mg; d[i * 4 + 2] = mb; }
}

const ATLASES = new Map();
// The atlases are drawn in STEPS (one cell, then the bleed + upload) so that register() can start them in the
// background while the model downloads and parses (round 4 checker: 290-570 ms drawn at once in the first material's
// factory); a factory that needs an atlas before its background build is done finishes the remaining steps itself.
// window.__cardsAtlas[name] = { ms: all the drawing, block: the part a factory waited for, ... }
const BUILDS = new Map();
function atlasStart(ctx, name, spec) {
  const half = PHONE || ctx.quality === 'low';               // phones: half-size atlases (a quarter of the memory)
  if (ctx.quality === 'low') LOW = true;
  const W = half ? spec.size[0] / 2 : spec.size[0], H = half ? spec.size[1] / 2 : spec.size[1];
  const cv = makeCanvas(W, H);
  const st = { name, spec, ctx, W, H, cv, c: cv.getContext('2d', { willReadFrequently: true }), k: 0, n: spec.atlas[0] * spec.atlas[1], ms: 0 };
  BUILDS.set(name, st);
  return st;
}
function atlasStep(st) {
  const t0 = performance.now(), { spec, c, W, H } = st;
  if (st.k < st.n) {
    const [nx, ny] = spec.atlas, Sw = W / nx, Sh = H / ny, asp = Sh / Sw, k = st.k++;
    const R = rng(spec.seed * 31 + k * 7);
    c.save();
    c.translate((k % nx) * Sw, Math.floor(k / nx) * Sh);
    c.beginPath(); c.rect(Sw * 0.01, Sh * 0.01, Sw * 0.98, Sh * 0.985); c.clip();
    c.scale(Sw, Sw);                       // uniform: x 0..1 across the cell, y 0..asp down it
    spec.draw(c, R, k, asp);
    c.restore();
  } else {
    const img = c.getImageData(0, 0, W, H);
    bleed(img.data, W, H);
    const t = new THREE.DataTexture(new Uint8Array(img.data.buffer), W, H, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = Math.min(4, st.ctx.anisotropy || 1);
    t.needsUpdate = true;
    ATLASES.set(st.name, t);
    BUILDS.delete(st.name);
  }
  st.ms += performance.now() - t0;
  if (ATLASES.has(st.name) && typeof window !== 'undefined')
    (window.__cardsAtlas = window.__cardsAtlas || {})[st.name] = { ms: st.ms, block: st.block || 0, canvas: st.cv, w: W, h: H };
}
function atlasTexture(ctx, name, spec) {
  if (spec.atlasOf) return atlasTexture(ctx, spec.atlasOf, LEAVES[spec.atlasOf]);     // (round 5) a shared atlas
  if (ATLASES.has(name)) return ATLASES.get(name);
  const st = BUILDS.get(name) || atlasStart(ctx, name, spec), t0 = performance.now();
  st.block = 0;
  while (!ATLASES.has(name)) atlasStep(st);
  if (typeof window !== 'undefined') window.__cardsAtlas[name].block = performance.now() - t0;
  return ATLASES.get(name);
}
// background: one step per task (~10-60 ms each), between the loader's own tasks
function prebuildAtlases(ctx) {
  if (typeof setTimeout === 'undefined' || typeof document === 'undefined' || Q.get('cardPrebuild') === '0') return;
  const names = Object.keys(LEAVES).filter((n) => !LEAVES[n].atlasOf);
  const tick = () => {
    const name = names.find((n) => !ATLASES.has(n));
    if (!name) return;
    atlasStep(BUILDS.get(name) || atlasStart(ctx, name, LEAVES[name]));
    setTimeout(tick, 0);
  };
  setTimeout(tick, 0);
}

// ---- coverage (shared by the leaf material and white mode's clay cut-out) ------------------------------------------------
// The cut-out's coverage: the atlas's alpha sampled at the MINOR axis's mip level (at most 2 levels finer than the major
// axis's, a 4 : 1 anisotropic footprint) -- a card seen obliquely keeps its leaves sharp across instead of smearing into
// a soft streak --, sharp (alpha to coverage over one pixel) up close, the mipmapped alpha's smooth ramp (the mean
// coverage of the texels a pixel spans) from ~1.3 levels down, and faded out where the card is edge-on (|N.V| under
// uPlMode.zw).  Modes (uPlMode.x): 0 alpha to coverage on an MSAA target, with a dither keyed on the SCREEN position only
// (stable from frame to frame: no boiling); 1 stochastic discard in picture.js's refinement passes (no MSAA there), seeded
// with the frame (the passes average it); 2 a plain cut-out of the same coverage (no MSAA at all).
const COVER_PARS = /* glsl */`
uniform vec2 uPlCov;
uniform vec3 uPlFar;
uniform vec2 uPlTex;
uniform vec4 uPlMode;
float plCov = 1.0;
float plLod = 0.0;
float plIGN( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
`;
const COVER_FRAG = /* glsl */`
#ifdef USE_ALPHATEST
{
  vec2 plT = vMapUv * uPlTex;
  vec2 plDx = dFdx( plT ), plDy = dFdy( plT );
  float plX2 = dot( plDx, plDx ), plY2 = dot( plDy, plDy );
  float plMaj = 0.5 * log2( max( plX2, plY2 ) + 1e-8 ), plMin = 0.5 * log2( min( plX2, plY2 ) + 1e-8 );
  plLod = max( plMin, plMaj - 2.0 );
  float plA = diffuseColor.a;
  #if __VERSION__ >= 300
  plA = textureLod( map, vMapUv, max( plLod, 0.0 ) ).a;
  #endif
  vec3 plNg = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
  float plEdge = smoothstep( uPlMode.z, uPlMode.w, abs( dot( plNg, normalize( vViewPosition ) ) ) );
  float plSharp = clamp( ( plA - alphaTest ) / max( fwidth( plA ), 1e-4 ) + 0.5, 0.0, 1.0 );
  plCov = mix( plSharp, smoothstep( uPlCov.x, uPlCov.y, plA ), clamp( plLod - uPlFar.z, 0.0, 1.0 ) ) * plEdge
    * ( 1.0 - smoothstep( uPlFar.x, uPlFar.y, length( vViewPosition ) ) );
  if ( uPlMode.x > 1.5 ) {
    if ( plCov < 0.5 ) discard;
    plCov = 1.0;
  } else if ( uPlMode.x > 0.5 ) {
    if ( plCov <= plIGN( gl_FragCoord.xy + 5.588238 * uPlMode.y ) * 0.98 + 0.01 ) discard;
    plCov = 1.0;
  } else {
    if ( plCov < 0.999 ) plCov = clamp( plCov + ( plIGN( gl_FragCoord.xy ) - 0.5 ) * 0.22, 0.0, 1.0 );
    if ( plCov < 0.03 ) discard;
  }
}
#endif`;

// Alpha to coverage takes the sample mask from the fragment's alpha, but WebGL writes that alpha into the colour buffer
// as well, and three creates the canvas with an alpha channel (premultiplied): every partly covered leaf pixel then let
// the PAGE's background through when the browser composited the canvas -- the plain view's crowns read ~12 % lighter
// than the refined still and the plain cut-out (round 4 checker: "plain and hq disagree by ~20 %").  The colour is
// written as is and the alpha takes max(src, dst): the cleared canvas's 1 stays 1.
function keepAlpha(m) {
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor;
  m.blendEquationAlpha = THREE.MaxEquation; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor;
}
// The leaves' COLOUR at the coverage's level (the minor axis's, at most 2 levels finer than the major axis's): three's
// texture2D picks the major axis's level wherever the device filters isotropically (SwiftShader), and an oblique card's
// sharp cut-out was filled with a smeared colour -- streaks of lime and bronze across the near maples at p21 (r4).
const MAP_LOD = /* glsl */`
#ifdef USE_MAP
{
  vec2 plTm = vMapUv * uPlTex, plDxm = dFdx( plTm ), plDym = dFdy( plTm );
  float plXm = dot( plDxm, plDxm ), plYm = dot( plDym, plDym );
  float plLm0 = max( 0.5 * log2( min( plXm, plYm ) + 1e-8 ), 0.5 * log2( max( plXm, plYm ) + 1e-8 ) - 2.0 );
  #if __VERSION__ >= 300
  vec4 sampledDiffuseColor = textureLod( map, vMapUv, max( plLm0, 0.0 ) );
  #else
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  #endif
  diffuseColor *= sampledDiffuseColor;
}
#endif`;
function msaaOf(ctx) {
  let samples = 0;
  try { const gl = ctx.renderer.getContext(); samples = gl.getParameter(gl.SAMPLES); } catch (e) { samples = 0; }
  return samples >= 2 && Q.get('a2c') !== '0';
}
// the mode follows the target the material is drawn into (picture.js's refinement targets have 0 samples)
let LOW = false;
const LOW_TIER = () => PHONE || LOW;
function coverUniforms(m, map, spec, a2c) {
  const U = {
    uPlTex: { value: new THREE.Vector2(map.image.width, map.image.height) },
    uPlCov: { value: new THREE.Vector2(...(spec.cov || [0.08, 0.62])) },
    uPlMode: { value: new THREE.Vector4(a2c ? 0 : 2, 0, ...(spec.edge || [0.12, 0.3])) },
    // (round 5) a distance fade (m from the eye: full .. gone) -- the phone tier's LOD of the belts' fringe cards
    // .z: the mip level where the sharp cut hands over to the mipmapped ramp -- 0.3; on the half-size atlases of the
    // phone tier one level earlier, at the same footprint on the screen as the full atlas (the judge: the phone's birch
    // speckle, high-pass sd 31.3 against the desktop's 22.8 at the same 800 px)
    uPlFar: { value: new THREE.Vector3(...((LOW_TIER(spec) && spec.farPhone) || [1e6, 2e6]), LOW_TIER(spec) ? -0.7 : 0.3) },
  };
  m.onBeforeRender = (renderer) => {
    const rt = renderer.getRenderTarget();
    U.uPlMode.value.x = rt ? (rt.samples > 0 ? 0 : 1) : (a2c ? 0 : 2);
    U.uPlMode.value.y = renderer.info.render.frame % 4096;
  };
  return U;
}

function foliageMaterial(ctx, name, spec) {
  if (ctx.quality === 'low') LOW = true;
  const map = atlasTexture(ctx, name, spec);
  const a2c = msaaOf(ctx);
  const m = new THREE.MeshStandardMaterial({ map, roughness: spec.rough, metalness: 0, side: THREE.DoubleSide, alphaTest: spec.cut });
  m.color.setRGB(spec.gain[0], spec.gain[1], spec.gain[2], THREE.LinearSRGBColorSpace);
  m.alphaToCoverage = a2c;
  if (a2c && Q.get('keepAlpha') !== '0') keepAlpha(m);
  m.shadowSide = THREE.DoubleSide;
  // envMapIntensity scales three's image-based DIFFUSE light as well (the sky that lights a crown in open shade): it
  // stays at the class's diffuse level envD; `env` scales the leaves' REFLECTIONS alone (uPlRefl)
  m.envMapIntensity = spec.envD ?? 1.0;
  const occ = spec.occ || [0.35, 0.25, 0.15], gl = spec.glint || [0, 0.35, 0.6, 8];
  const U = {
    uPlTime: shared.time,
    uPlSway: { value: spec.sway },
    uPlAtlas: { value: new THREE.Vector2(spec.atlas[0], spec.atlas[1]) },
    uPlThrough: { value: new THREE.Vector3(spec.through[0], spec.through[1], spec.through[2]).multiplyScalar(spec.through[3]) },
    uPlVar: { value: new THREE.Vector3(...spec.vary) },
    uPlLook: { value: new THREE.Vector4(spec.sat ?? 1, spec.tip ? spec.tip[0] : 0, spec.tip ? spec.tip[1] : 1, spec.leafSun ?? 0.6) },
    uPlOcc: { value: new THREE.Vector4(occ[0], occ[1], occ[2], spec.thrMax ?? 0.6) },
    uPlGl: { value: new THREE.Vector4(...gl) },
    uPlRefl: { value: (spec.env ?? 0.8) / (spec.envD ?? 1.0) },
    uPlOcc2: { value: spec.tip && spec.tip.length > 2 ? spec.tip[2] : 0.8 },        // the tip lift's desaturation
    ...coverUniforms(m, map, spec, a2c),
  };
  m.userData.plant = U;
  m.userData.swatchOwn = true;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uPlTime;\nuniform float uPlSway;\nuniform vec2 uPlAtlas;\nvarying vec3 vPl;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec2 plC = floor( uv );
        float plW = fract( ( 1.0 - ( uv.y - plC.y ) ) * uPlAtlas.y );       // 0 at the card's root .. 1 at its tip
        vPl = vec3( plC.x, - plC.y - 1.0, plW );
        float plPh = dot( position, vec3( 0.9, 0.6, 1.1 ) );
        float plA = uPlSway * plW * plW * min( uPlTime, 1.0 ) * ( 0.65 + 0.35 * sin( uPlTime * 0.37 + plPh * 0.08 ) );
        transformed += plA * vec3( sin( uPlTime * 1.7 + plPh ), 0.4 * sin( uPlTime * 2.3 + plPh * 1.3 ), cos( uPlTime * 1.3 + plPh * 0.8 ) );
      }`);
    const lights = THREE.ShaderChunk.lights_fragment_begin.split('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
    const dir = lights[1].split('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
    dir[0] = dir[0]
      .replace('RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );',
        `RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
        {
          // light through the leaves: the direct light as the shadow map lets it reach this card (no unshadowed share:
          // the inner cards of a back-lit crown had glowed as if lit from inside)
          float plBack = saturate( - dot( geometryNormal, directLight.direction ) );
          float plVL = saturate( dot( geometryViewDir, - directLight.direction ) );
          plThrough += directLight.color * ( 0.75 * plBack + 0.35 * plVL * plVL );
          plThroughL += directLight.color;
          #if UNROLLED_LOOP_INDEX == 0
          // the sun's (light 0) tip lift and glints only: picture.js's shadowed sky samples (a second directional
          // light while a still refines) are already the sky in the leaves' own reflections (getIBLRadiance below)
          plTipL += directLight.color * smoothstep( 0.6, 0.9, dot( geometryNormal, directLight.direction ) );
          plGlint += directLight.color * plGlintSun( directLight.direction, geometryViewDir );
          // each leaf's own facing (the hashed per-leaf normal, turned to the eye) instead of the crown's smooth one: on
          // the side of a crown away from the sun some leaves still catch it (the photos' bright leaves among dark ones);
          // where a leaf is under a pixel, its expected value (no hash noise)
          float plNL0 = dot( geometryNormal, directLight.direction );
          float plLeafL = mix( saturate( dot( plGlN, directLight.direction ) ), 0.8 * smoothstep( -0.9, 1.0, plNL0 ), plGlFar );
          plLeafSun += directLight.color * ( plLeafL - saturate( plNL0 ) );
          #else
          // picture.js's shadowed sky samples (lights 1..): the crown's own cards shadow them, which the plain path's
          // image-based sky light does not see -- the refined still came out ~17 % darker in the crowns (r4 checker:
          // the paths disagreed by ~20 %).  Most of what the shadow took is given back and occluded by the shade class
          // instead (lights_fragment_end), as in the plain path
          plSkyFill += ( directionalLights[ i ].color - directLight.color ) * saturate( dot( geometryNormal, directLight.direction ) );
          #endif
        }`);
    const lightsChunk = lights[0] + '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )' + dir.join('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
    sh.fragmentShader = sh.fragmentShader
      // (round 5) past the far fade nothing is shaded (the phone's belt fringe beyond ~50 m)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if ( length( vViewPosition ) > uPlFar.y ) discard;')
      .replace('#include <common>', `#include <common>
      uniform vec3 uPlThrough;
      uniform vec3 uPlVar;
      uniform vec4 uPlLook;
      uniform vec4 uPlOcc;
      uniform vec4 uPlGl;
      uniform float uPlRefl;
      uniform float uPlOcc2;
      varying vec3 vPl;
      ${COVER_PARS}
      float plS = 1.0;
      vec3 plJit = vec3( 0.0 );
      vec3 plGlN = vec3( 0.0, 0.0, 1.0 );
      vec3 plN0 = vec3( 0.0, 0.0, 1.0 );
      float plGlFar = 0.0;
      vec3 plThrough = vec3( 0.0 );
      vec3 plThroughL = vec3( 0.0 );
      vec3 plTipL = vec3( 0.0 );
      vec3 plGlint = vec3( 0.0 );
      vec3 plLeafSun = vec3( 0.0 );
      vec3 plSkyFill = vec3( 0.0 );
      vec3 plHash3( vec2 p ) {
        vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
        q += dot( q, q.yxz + 33.33 );
        return fract( ( q.xxy + q.yzz ) * q.zyx );
      }
      float plGGX( float nh, float a ) { float a2 = a * a; float d = nh * nh * ( a2 - 1.0 ) + 1.0; return a2 / ( PI * d * d ); }
      // a leaf's own glossy reflection of a directional light: its normal = the card's tilted by a hashed per-leaf
      // offset (sparse glints up close), the mean of those lobes (a wider lobe on the card's normal) where a leaf cell
      // is under a pixel
      vec3 plGlintSun( vec3 L, vec3 V ) {
        vec3 H = normalize( L + V );
        float vh = saturate( dot( V, H ) );
        float F = 0.04 + 0.96 * pow( 1.0 - vh, 5.0 );
        float a = uPlGl.y * uPlGl.y;
        float nl1 = dot( plGlN, L ), nv1 = dot( plGlN, V );
        float g1 = nl1 > 0.0 && nv1 > 0.0 ? plGGX( saturate( dot( plGlN, H ) ), a ) * nl1 / ( 4.0 * max( nv1, 0.25 ) * max( nl1, 0.25 ) ) : 0.0;
        vec3 n0 = plN0;
        float a0 = sqrt( a * a + uPlGl.z * uPlGl.z * 0.5 );
        float nl0 = dot( n0, L ), nv0 = dot( n0, V );
        float g0 = nl0 > 0.0 ? plGGX( saturate( dot( n0, H ) ), a0 ) * nl0 / ( 4.0 * max( nv0, 0.25 ) * max( nl0, 0.25 ) ) : 0.0;
        return vec3( F * mix( g1, g0, plGlFar ) );
      }`)
      .replace('#include <map_fragment>', `${MAP_LOD}
      {
        float plH1 = fract( vPl.x * 0.6180339 + 0.21 ), plH2 = fract( vPl.x * 0.3819660 + 0.57 );
        diffuseColor.rgb *= ( 1.0 + uPlVar.x * ( plH1 * 2.0 - 1.0 ) ) * mix( vec3( 1.0 + uPlVar.y, 1.0, 1.0 - uPlVar.y ), vec3( 1.0 - uPlVar.y, 1.0, 1.0 + 0.5 * uPlVar.y ), plH2 );
        plS = clamp( vPl.y / 7.0, 0.0, 1.0 );
        diffuseColor.rgb *= mix( uPlVar.z, 1.0, plS );
        float plL = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
        diffuseColor.rgb = max( mix( vec3( plL ), diffuseColor.rgb, uPlLook.x ), 0.0 );
        plJit = plHash3( floor( vMapUv * uPlTex / uPlGl.w ) ) * 2.0 - 1.0;
      }`)
      .replace('#include <alphatest_fragment>', COVER_FRAG + `
      plGlFar = smoothstep( log2( uPlGl.w ) - 2.5, log2( uPlGl.w ) - 0.5, plLod );`)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '') + `
      {
        plN0 = normal * sign( dot( normal, normalize( - vViewPosition ) ) );        // the leaf faces the eye
        plGlN = normalize( plN0 + uPlGl.z * plJit );
        if ( dot( plGlN, normalize( - vViewPosition ) ) < 0.05 ) plGlN = plN0;
      }`)
      .replace('#include <lights_fragment_begin>', lightsChunk)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        // the inner crown: less of the sky (and its reflections) reaches it -- by the shade class, squared
        float plS2 = plS * plS;
        reflectedLight.indirectDiffuse *= mix( uPlOcc.x, 1.0, plS2 );
        reflectedLight.indirectSpecular *= mix( uPlOcc.y, 1.0, plS2 ) * uPlRefl;
        vec3 plTr = plThrough * BRDF_Lambert( material.diffuseColor * uPlThrough ) * mix( uPlOcc.z, 1.0, plS2 );
        reflectedLight.directDiffuse += min( plTr, uPlOcc.w * plThroughL * BRDF_Lambert( material.diffuseColor ) );
        reflectedLight.directDiffuse += uPlLook.w * plLeafSun * BRDF_Lambert( material.diffuseColor );
        reflectedLight.directDiffuse += 0.75 * plSkyFill * BRDF_Lambert( material.diffuseColor ) * mix( uPlOcc.x, 1.0, plS2 );
        // the sun-facing outer tips: a lift toward a pale, desaturated green (the photos' bright leaf edges)
        float plTip = uPlLook.y * pow( clamp( vPl.z, 0.0, 1.0 ), uPlLook.z ) * smoothstep( 3.0, 7.0, vPl.y );
        float plLm = dot( material.diffuseColor, vec3( 0.2126, 0.7152, 0.0722 ) );
        reflectedLight.directDiffuse += plTipL * plTip * BRDF_Lambert( mix( material.diffuseColor, vec3( plLm ), uPlOcc2 ) * 1.6 );
        // glints: the outer leaves mirror the sun (above) and the sky (here, its image-based light) off their own
        // normals -- near-white sparkle on dark green, as the photos' birch
        float plOut = uPlGl.x * smoothstep( 0.3, 0.85, plS );
        vec3 plSky = vec3( 0.0 );
        #ifdef USE_ENVMAP
        {
          vec3 plGn = normalize( mix( plGlN, plN0, plGlFar ) );
          float plR = mix( uPlGl.y, min( 1.0, uPlGl.y + 0.5 * uPlGl.z ), plGlFar );
          // the split-sum Fresnel (not Schlick at the leaf's own n.v: tilted leaf normals near grazing had mirrored the
          // whole sky -- the crowns went a pale blue-grey); where a leaf is under a pixel the base reflection has it
          plSky = EnvironmentBRDF( plGn, geometryViewDir, vec3( 0.04 ), 1.0, plR ) * getIBLRadiance( geometryViewDir, plGn, plR )
            * uPlRefl * ( 1.0 - 0.7 * plGlFar );
        }
        #endif
        reflectedLight.directSpecular += plOut * plGlint;
        reflectedLight.indirectSpecular += plOut * plSky;
      }`)
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4( outgoingLight, plCov );');
  };
  m.customProgramCacheKey = () => 'cards-leaf-3-' + (a2c ? 'a2c' : 'cut');
  return m;
}

// white mode (materials.js clayCut): clay coloured, cut out by the same atlas with the same coverage (minor-axis mip,
// mipmapped ramp, edge-on fade, stable dither) -- so the white model's crowns keep their density with distance
export function clayCutMaterial(ctx, name, clay) {
  const spec = LEAVES[name];
  const map = atlasTexture(ctx, name, spec);
  const a2c = msaaOf(ctx);
  const m = new THREE.MeshStandardMaterial({ color: clay.color, roughness: clay.roughness, metalness: 0, map,
    alphaTest: spec.cut, side: THREE.DoubleSide });
  m.shadowSide = THREE.DoubleSide;
  m.alphaToCoverage = a2c;
  if (a2c && Q.get('keepAlpha') !== '0') keepAlpha(m);
  const U = coverUniforms(m, map, spec, a2c);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COVER_PARS)
      // the atlas gives the alpha only: the colour stays clay
      .replace('#include <map_fragment>', '#ifdef USE_MAP\n\tdiffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif')
      .replace('#include <alphatest_fragment>', COVER_FRAG)
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4( outgoingLight, plCov );')
      // the normals are the crown's (bent outward), for both faces of a card -- as the finished look does: flipped on
      // the back faces they read as dark flakes all over the white crowns and hedges (round 4 blobs)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
  };
  m.customProgramCacheKey = () => 'cards-clay-4-' + (a2c ? 'a2c' : 'cut');
  return m;
}

// ---- bark (round 4 checker): the birches' chalk-white paper bark and the crape myrtles' pale mottled bark ---------------
// Both read the trunk mesh's own UVs (model/zones/planting.py _trunk: u round the stem in metres, v along it in metres
// from the ground), so the marks keep their true size on every stem.
//   pl_bark_white_paper  white (~0.72) with short black horizontal lenticels (2-6 cm), a few dark knot chevrons, the
//                        lowest ~1 m dark grey and fissured; band-limited (the marks fade to their mean under a pixel)
//   pl_bark_crape        smooth pale grey-tan (sRGB ~165 / 150 / 130) with lighter cream and grey-green patches
const BARK = {
  pl_bark_white_paper: { color: [0.80, 0.79, 0.75], rough: 0.75, kind: 0 },
  pl_bark_crape: { color: [0.38, 0.305, 0.225], rough: 0.7, kind: 1 },
};
function barkMaterial(ctx, spec) {
  const m = new THREE.MeshStandardMaterial({ roughness: spec.rough, metalness: 0 });
  m.color.setRGB(spec.color[0], spec.color[1], spec.color[2], THREE.LinearSRGBColorSpace);
  m.userData.swatchOwn = true;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBk;\nvarying vec3 vBkW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBk = uv;\nvBkW = ( modelMatrix * vec4( position, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      varying vec2 vBk;
      varying vec3 vBkW;
      float bkH( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
      float bkN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( bkH( i ), bkH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( bkH( i + vec2( 0.0, 1.0 ) ), bkH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }`)
      .replace('#include <map_fragment>', spec.kind === 0 ? `#include <map_fragment>
      {
        vec2 p = vec2( vBk.x, - vBk.y );                   // u round the stem, v up it (m; glTF stores -v)
        float fw = max( fwidth( p.y ), fwidth( p.x ) );
        // lenticels: rows every ~1.7 cm, in each a dash 2-6 cm long where a hash says so, ~3-4 mm high
        float rowH = 0.017, ri = floor( p.y / rowH ), fy = fract( p.y / rowH );
        float cw = 0.075, ci = floor( p.x / cw + bkH( vec2( ri, 3.1 ) ) * 7.0 ), fx = fract( p.x / cw + bkH( vec2( ri, 3.1 ) ) * 7.0 );
        float hh = bkH( vec2( ri, ci ) ), len = 0.3 + 0.55 * bkH( vec2( ci, ri + 9.0 ) ), st = 0.05 + ( 0.9 - len ) * bkH( vec2( ri + 4.0, ci ) );
        // irregular: not every row, a dash's height in the row and its thickness hashed (r2: an even barcode)
        float dy = ( bkH( vec2( ci + 5.0, ri ) ) - 0.5 ) * 0.4, th = 0.06 + 0.14 * bkH( vec2( ri, ci + 11.0 ) );
        float dash = step( 0.6, hh ) * smoothstep( 0.0, 0.08, fx - st ) * smoothstep( 0.0, 0.08, st + len - fx )
          * ( 1.0 - smoothstep( th, th + 0.1, abs( fy - 0.5 - dy ) ) );
        float lent = mix( dash, 0.07, smoothstep( 0.004, 0.02, fw ) );          // under a pixel: the mean
        // knots: a dark chevron (an inverted V) in a few 0.3 x 0.6 m cells
        vec2 kc = vec2( 0.3, 0.6 ), ki = floor( p / kc ), kf = fract( p / kc ) - 0.5;
        float kn = step( 0.72, bkH( ki + 17.0 ) ) * ( 1.0 - smoothstep( 0.012, 0.022, abs( kf.y * kc.y + 0.45 * abs( kf.x * kc.x ) ) ) )
          * ( 1.0 - smoothstep( 0.05, 0.08, abs( kf.x * kc.x ) ) );
        kn = mix( kn, 0.02, smoothstep( 0.01, 0.04, fw ) );
        float v = ( 0.92 + 0.08 * bkN( p * vec2( 30.0, 8.0 ) ) ) * ( 1.0 - 0.85 * lent ) * ( 1.0 - 0.8 * kn );
        v *= mix( 1.0, 0.8, smoothstep( 0.7, 0.84, bkN( p * vec2( 9.0, 2.5 ) + 3.0 ) ) );   // grey weathered patches
        // the base: dark grey, fissured, up to ~0.8-1.2 m
        float h0 = 0.8 + 0.4 * bkN( vec2( p.x * 6.0, 1.7 ) );
        float base = 1.0 - smoothstep( h0 - 0.25, h0 + 0.2, p.y );
        float fis = smoothstep( 0.35, 0.65, bkN( vec2( p.x * 40.0, p.y * 3.0 ) ) );
        v = mix( v, mix( 0.12, 0.30, fis ), base );
        diffuseColor.rgb *= v;
      }` : `#include <map_fragment>
      {
        vec3 w = vBkW;                                      // world position: the patches keep their size on the limbs too
        float n1 = bkN( vec2( w.x + w.z, w.y ) * 4.0 ) * 0.6 + bkN( vec2( w.x - w.z, w.y ) * 11.0 ) * 0.4;
        float n2 = bkN( vec2( w.z - w.x, w.y ) * 3.0 + 7.0 );
        float cream = smoothstep( 0.55, 0.62, n1 ), sage = smoothstep( 0.6, 0.68, n2 ) * ( 1.0 - cream );
        vec3 c = diffuseColor.rgb * ( 0.92 + 0.12 * bkN( vec2( w.x + w.z, w.y ) * 40.0 ) );
        c = mix( c, c * vec3( 1.28, 1.26, 1.24 ), cream );
        c = mix( c, c * vec3( 0.9, 0.96, 0.9 ), sage );
        diffuseColor.rgb = c;
      }`);
  };
  m.customProgramCacheKey = () => 'cards-bark-' + spec.kind;
  return m;
}

export function register(lib) {
  // clayCut: white mode keeps the atlas's cut-out and coverage (materials.js clay())
  for (const [name, spec] of Object.entries(LEAVES)) lib.add(name, (ctx) => foliageMaterial(ctx, name, spec), { cutout: true, clayCut: (ctx, clay) => clayCutMaterial(ctx, name, clay) });
  for (const [name, spec] of Object.entries(BARK)) lib.add(name, (ctx) => barkMaterial(ctx, spec));
  lib.onTick((s) => { shared.time.value = s; });
  if (lib.ctx) prebuildAtlases(lib.ctx);
}
export { LEAVES };
