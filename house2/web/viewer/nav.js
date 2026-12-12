// Navigation limits: the orbit / pan / zoom camera (mouse, wheel, touch) never enters the house's closed rooms (both
// storeys, the garage), never passes through a roof, a wall or the ground, and keeps out of the yard's structures --
// it may stand under the open porch and patio roofs and anywhere outside.  The house has no interiors.
//
// The volume comes from the meta ('nav', written by model/nav.py from the house zone's own data at build time): closed
// columns (the storeys' plan outlines from their floor up to the roof over each plan point), the porch ceiling, a slab
// per roof plane, oriented boxes for the other solid pieces, and a terrain height field.  dist() is an approximate
// signed distance to all of it (a lower bound away from the surfaces, so the sweeps below cannot tunnel); model/nav.py
// sdf() computes the same numbers for the tests.
//
// Every camera change the controls make while the user moves it is swept from the last accepted position: sphere-traced
// toward the new one, at a contact the rest of the move slides along the surface, then the camera is pushed out to the
// margin.  Pan moves the orbit target with the same correction (the view direction is kept); orbit and zoom leave it.
// The result is made consistent with the controls' own limits (distance, polar angle), so the next update reproduces
// it -- no jitter, and a still frame stays still.  Programmatic cameras (named views, photo-matched cameras, the
// resize reframing) are never touched: Nav only acts between the user's first input and the next setView (reset(), which also drops a coast still running).
// A camera that starts closer than the margin keeps the distance it started at until it moves away (no jump).
// ?nav=0 (main.js) switches it off.
import * as THREE from 'three';

const W = new THREE.Vector3();
const G = new THREE.Vector3();

// three (x, y, z) = world (x, z, -y)
const toWorld = (v, out) => out.set(v.x, -v.z, v.y);
const toThree = (x, y, z, out) => out.set(x, z, -y);

function b64ToInt16(s) {
  const bin = atob(s), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Int16Array(u8.buffer);
}

// a raster of the meta (int16 cm, base64) -> { x0, y0, dx, nx, ny, z: Float32Array }
function gridOf(G) {
  const z = b64ToInt16(G.z), f = new Float32Array(z.length);
  for (let i = 0; i < z.length; i++) f[i] = z[i] / 100;
  return { x0: G.x0, y0: G.y0, dx: G.dx, nx: G.nx, ny: G.ny, z: f };
}

// bilinear between cell centres x0 + (j + 0.5) dx, edge-clamped (model/nav.py _bilinear)
function bilinear(T, x, y) {
  const fx = Math.min(Math.max((x - T.x0) / T.dx - 0.5, 0), T.nx - 1.001);
  const fy = Math.min(Math.max((y - T.y0) / T.dx - 0.5, 0), T.ny - 1.001);
  const i = fy | 0, j = fx | 0, ty = fy - i, tx = fx - j, Z = T.z, o = i * T.nx + j;
  return Z[o] * (1 - tx) * (1 - ty) + Z[o + 1] * tx * (1 - ty) + Z[o + T.nx] * (1 - tx) * ty + Z[o + T.nx + 1] * tx * ty;
}

// rings (flat x, y lists) -> segments [ax, ay, dx, dy, 1 / L^2] and the plan box
function polyOf(rings) {
  const seg = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) {
    const n = r.length / 2;
    for (let i = 0; i < n; i++) {
      const ax = r[2 * i], ay = r[2 * i + 1], j = (i + 1) % n, bx = r[2 * j], by = r[2 * j + 1];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      x0 = Math.min(x0, ax); x1 = Math.max(x1, ax); y0 = Math.min(y0, ay); y1 = Math.max(y1, ay);
      if (L2 < 1e-12) continue;
      seg.push(ax, ay, dx, dy, 1 / L2);
    }
  }
  return { seg: new Float64Array(seg), x0, y0, x1, y1 };
}

export class Nav {
  // data: meta.nav (null / undefined: no limits)
  constructor(stage, data, opts = {}) {
    this.stage = stage;
    this.camera = stage.camera;
    this.controls = stage.controls;
    this.on = !!(data && data.v === 1);
    this.stats = { changes: 0, corrected: 0, evals: 0, ms: 0, maxMs: 0 };
    if (!this.on) return;
    this.margin = data.margin;
    this.cap = data.cap;
    this.padTop = data.padTop;
    this.padBot = data.padBot;
    this.terrainK = data.terrainK;
    this.cols = [...data.rooms, ...data.ceilings].map((c) => Object.assign(polyOf(c.rings), { zlo: c.zlo, name: c.name,
      top: c.top ? gridOf(c.top) : null, ztop: c.ztop, lo: c.lo | 0 }));
    this.planes = data.planes.map((p) => Object.assign(polyOf([p.ring]), { a: p.abc[0], b: p.abc[1], c: p.abc[2],
      t: p.t, cos: p.cos, ring: Float64Array.from(p.ring), name: p.name, lo: !!p.lo }));
    this.fallback = -Infinity;
    for (const p of this.planes) {
      for (let i = 0; i < p.ring.length; i += 2) this.fallback = Math.max(this.fallback, p.a * p.ring[i] + p.b * p.ring[i + 1] + p.c);
    }
    this.boxes = Float64Array.from(data.boxes);
    this.buildBuckets();
    const T = data.terrain;
    this.slope = data.terrainSlope || 0.8;
    if (T) {
      this.T = gridOf(T);
      this.F = T.far ? gridOf(T.far) : null;
      const t = this.T;
      this.Tbox = [t.x0 + 0.5 * t.dx, t.y0 + 0.5 * t.dx, t.x0 + (t.nx - 0.5) * t.dx, t.y0 + (t.ny - 0.5) * t.dx];
    }
    this.user = false;
    this.mEff = this.margin;
    this.prev = new THREE.Vector3();         // last accepted camera / target (world)
    this.prevT = new THREE.Vector3();
    this.track();
    this.controls.addEventListener('start', () => { if (!this.user) { this.track(); this.user = true; } });
    this.hookFraming();
    this.controls.addEventListener('change', () => this.onChange());
    this.hookZoom();
  }

  // A zoom stopped by the controls' minDistance with the orbit target floating in the air (the rear / pool views look
  // at a point 7-10 m short of the house) moves the target on along the line of sight to the first solid there: the
  // camera and the picture do not move, and the next zoom steps go on toward that surface (down to minDistance from it;
  // the sweep keeps the margin).  Wheel up, or two fingers spreading.  Nothing in the line of sight (sky): no change.
  hookZoom() {
    const el = this.controls.domElement;
    if (!el || !el.addEventListener) return;
    el.addEventListener('wheel', (e) => { if (e.deltaY < 0) this.zoomOn(); }, { passive: true });
    const tp = new Map();
    let spread = 0;
    const sp = () => { const p = [...tp.values()]; return p.length === 2 ? Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) : 0; };
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') { tp.set(e.pointerId, [e.clientX, e.clientY]); spread = sp(); } });
    el.addEventListener('pointermove', (e) => {
      if (!tp.has(e.pointerId)) return;
      tp.set(e.pointerId, [e.clientX, e.clientY]);
      const s = sp();
      if (s && spread && s > spread + 0.5) this.zoomOn();
      spread = s;
    });
    const up = (e) => { tp.delete(e.pointerId); spread = sp(); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  zoomOn() {
    const c = this.controls, cam = this.camera;
    if (!this.on || !c.enabled || c.enableZoom === false) return;
    const r = cam.position.distanceTo(c.target);
    if (r > c.minDistance + 0.05) return;
    const p = toWorld(cam.position, new THREE.Vector3());
    const u = toWorld(c.target, new THREE.Vector3()).sub(p);
    if (u.lengthSq() < 1e-12) return;
    u.normalize();
    let t = 0, hit = -1;
    for (let k = 0; k < 300 && t < c.maxDistance - 1; k++) {
      const d = this.dist(p.x + u.x * t, p.y + u.y * t, p.z + u.z * t);
      if (d < 0.02) { hit = t; break; }
      t += Math.max(d * 0.9, 0.02);
    }
    if (!(hit > c.minDistance + this.margin + 0.5)) return;
    const q = p.addScaledVector(u, Math.min(hit, c.maxDistance - 1));
    toThree(q.x, q.y, q.z, c.target);
    this.prevT.copy(q);
    this.stats.retarget = (this.stats.retarget || 0) + 1;
  }

  // a programmatic camera (named view, photo camera): accepted as it is; the user's next input starts from it.  A view
  // picked while the last drag still coasts would drift away on the coast's remaining motion (OrbitControls keeps it in
  // closure variables: the view ended 20-50 m off): one undamped update with its events held back spends it, then the
  // view's own pose is put back.
  reset() {
    if (!this.on) return;
    const c = this.controls, cam = this.camera;
    const p = cam.position.clone(), q = cam.quaternion.clone(), t = c.target.clone();
    const de = c.dispatchEvent, df = c.dampingFactor;
    c.dispatchEvent = () => {};
    c.dampingFactor = 1;
    try { c.update(); } finally { c.dispatchEvent = de; c.dampingFactor = df; }
    cam.position.copy(p); cam.quaternion.copy(q); c.target.copy(t);
    cam.updateMatrixWorld();
    this.track();
  }

  // A screen narrower than a 'dolly' view's composition steps the camera back along its line of sight (stage.js
  // frameDesign), and nothing looked at what stands there: the phone 'front' view ended 61 m out behind a belt of crowns
  // (only leaves in the frame).  When any surface of the model lies on the line of sight beyond the composed position (a
  // raycast per reframing, ~5 ms) the camera stays at the composed position and the lens widens instead, up to the 'fov'
  // views' 74 deg.  (Stopping 2 m short of that surface left the camera 47 m out between shrubs filling both sides.)  A
  // view that frames as composed (any 16:9 screen) or whose step back is clear (the aerial) is untouched.
  hookFraming() {
    const st = this.stage, orig = st.frameDesign;
    if (typeof orig !== 'function') return;
    st.frameDesign = (a) => { orig.call(st, a); this.clearDolly(); };
  }

  clearDolly() {
    const d = this.stage.design, cam = this.camera;
    if (!d || d.fit !== 'dolly') return;
    const D0 = d.pos.distanceTo(d.target), D1 = cam.position.distanceTo(d.target);
    if (!(D1 > D0 + 0.5)) return;
    if (!this.solids) {
      this.solids = [];
      this.stage.scene.traverse((o) => { if (o.isMesh && o.userData.matName) this.solids.push(o); });
    }
    const dir = cam.position.clone().sub(d.target).divideScalar(D1);
    const rc = new THREE.Raycaster(d.target.clone(), dir, D0, D1);
    let hitD = Infinity;
    for (const h of rc.intersectObjects(this.solids, false)) {
      let o = h.object, vis = true;
      for (; o; o = o.parent) if (!o.visible) { vis = false; break; }
      if (vis) { hitD = h.distance; break; }
    }
    this.lastClear = { D0, D1, hit: hitD };
    if (!(hitD < D1)) return;
    const Dn = D0, rad = THREE.MathUtils.degToRad;
    const tv = Math.min(Math.tan(rad(cam.fov / 2)) * D1 / Dn, Math.tan(rad(37)));
    cam.position.copy(d.target).addScaledVector(dir, Dn);
    cam.fov = Math.max(cam.fov, THREE.MathUtils.radToDeg(2 * Math.atan(tv)));
    cam.lookAt(d.target);
  }

  track() {
    if (!this.on) return;
    this.user = false;
    toWorld(this.camera.position, this.prev);
    toWorld(this.controls.target, this.prevT);
    const d = this.dist(this.prev.x, this.prev.y, this.prev.z);
    this.mEff = Math.min(this.margin, Math.max(0.02, d - 0.005));
  }

  // ---- distances (world metres) -------------------------------------------------------------------------------------
  buildBuckets() {
    const B = this.boxes, n = B.length / 8, R = this.cap, S = 2.0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const ext = [];
    for (let k = 0; k < n; k++) {
      const o = 8 * k, cx = B[o], cy = B[o + 1], ux = B[o + 2], uy = B[o + 3], hx = B[o + 4], hy = B[o + 5];
      const ex = Math.abs(ux) * hx + Math.abs(uy) * hy, ey = Math.abs(uy) * hx + Math.abs(ux) * hy;
      ext.push([cx - ex - R, cy - ey - R, cx + ex + R, cy + ey + R]);
      x0 = Math.min(x0, cx - ex - R); y0 = Math.min(y0, cy - ey - R); x1 = Math.max(x1, cx + ex + R); y1 = Math.max(y1, cy + ey + R);
    }
    if (!n) { this.bk = null; return; }
    const nx = Math.max(1, Math.ceil((x1 - x0) / S)), ny = Math.max(1, Math.ceil((y1 - y0) / S));
    const lists = Array.from({ length: nx * ny }, () => []);
    ext.forEach((e, k) => {
      const i0 = Math.floor((e[1] - y0) / S), i1 = Math.min(ny - 1, Math.floor((e[3] - y0) / S));
      const j0 = Math.floor((e[0] - x0) / S), j1 = Math.min(nx - 1, Math.floor((e[2] - x0) / S));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) lists[i * nx + j].push(k);
    });
    this.bk = { x0, y0, S, nx, ny, lists: lists.map((l) => Int32Array.from(l)) };
  }

  // the fine grid over the lot; outside it the far grid (ground_far, the backdrop's far terrain), and the fine grid's
  // edge falling at the slope limit (model/nav.py terrain_z)
  terrainZ(x, y) {
    const T = this.T;
    if (!T) return -Infinity;
    const z = bilinear(T, x, y), B = this.Tbox;
    if (!this.F) return z;
    const ox = Math.max(B[0] - x, x - B[2], 0), oy = Math.max(B[1] - y, y - B[3], 0);
    if (ox === 0 && oy === 0) return z;
    return Math.max(z - this.slope * Math.sqrt(ox * ox + oy * oy), bilinear(this.F, x, y));
  }

  // signed plan distance to an even-odd polygon (negative inside); the nearest boundary point in this._q
  sdPoly(P, x, y) {
    const s = P.seg;
    let best = Infinity, qx = 0, qy = 0, inside = false;
    for (let k = 0; k < s.length; k += 5) {
      const ax = s[k], ay = s[k + 1], dx = s[k + 2], dy = s[k + 3];
      let t = ((x - ax) * dx + (y - ay) * dy) * s[k + 4];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + t * dx, py = ay + t * dy, d = (x - px) * (x - px) + (y - py) * (y - py);
      if (d < best) { best = d; qx = px; qy = py; }
      const by = ay + dy;
      if ((ay > y) !== (by > y) && x < dx * (y - ay) / dy + ax) inside = !inside;
    }
    this._qx = qx; this._qy = qy;
    best = Math.sqrt(best);
    return inside ? -best : best;
  }

  inRing(r, x, y) {
    let inside = false;
    const n = r.length / 2;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ax = r[2 * j], ay = r[2 * j + 1], bx = r[2 * i], by = r[2 * i + 1];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }

  // the highest roof plane over (x, y): its height in this._tz, its cos(pitch) in this._tc; where none covers the
  // point, a room's raster (the nearest covered point's roof: model/nav.py _top_raster) or a ceiling's own top
  // the highest roof plane over (x, y); for the ground-floor column (C.lo 1) the highest ONE-STOREY plane where one
  // covers the point, else the highest of all; for the porch ceilings (C.lo 2) the one-storey planes only (model/nav.py
  // _roof_top: a two-storey eave over a one-storey roof had stood the ground-floor column up to that eave -- its top
  // jumped 2 m, and a camera sliding up the lower roof stepped into it)
  roofTop(x, y, C) {
    let z = -Infinity, c = 1;
    const last = C && C.lo === 2 ? 1 : 2;           // lo 2 (porch ceilings): the one-storey planes only
    for (let pass = C && C.lo ? 0 : 1; pass < last && z === -Infinity; pass++) {
      for (const p of this.planes) {
        if (pass === 0 && !p.lo) continue;
        if (x < p.x0 - 1e-6 || x > p.x1 + 1e-6 || y < p.y0 - 1e-6 || y > p.y1 + 1e-6) continue;
        const zp = p.a * x + p.b * y + p.c;
        if (zp > z && this.inRing(p.ring, x, y)) { z = zp; c = p.cos; }
      }
    }
    if (z === -Infinity) {
      z = C && C.top ? bilinear(C.top, x, y) : C && C.ztop !== undefined ? C.ztop : this.fallback;
      c = 1;
    }
    this._tz = z; this._tc = c;
  }

  static extrude(d2, dz) {
    const a = d2 > 0 ? d2 : 0, b = dz > 0 ? dz : 0;
    return Math.sqrt(a * a + b * b) + Math.min(Math.max(d2, dz), 0);
  }

  static boxDist(px, py, x, y) {
    const dx = Math.max(px.x0 - x, 0, x - px.x1), dy = Math.max(px.y0 - y, 0, y - px.y1);
    return Math.sqrt(dx * dx + dy * dy);
  }

  // approximate signed distance (world point) to the nearest solid, capped at this.cap
  dist(x, y, z) {
    this.stats.evals++;
    let d = this.cap;
    if (this.T) d = Math.min(d, (z - this.terrainZ(x, y)) * this.terrainK);
    for (const C of this.cols) {
      if (Nav.boxDist(C, x, y) >= d) continue;
      const d2 = this.sdPoly(C, x, y);
      if (d2 >= d) continue;
      if (d2 > 0) {
        const vx = this._qx - x, vy = this._qy - y, L = Math.max(Math.hypot(vx, vy), 1e-9);
        this.roofTop(this._qx + vx / L * 0.05, this._qy + vy / L * 0.05, C);
      } else this.roofTop(x, y, C);
      const dz = Math.max(C.zlo - z, (z - this._tz) * this._tc);
      d = Math.min(d, Nav.extrude(d2, dz));
    }
    for (const p of this.planes) {
      if (Nav.boxDist(p, x, y) >= d) continue;
      const d2 = this.sdPoly(p, x, y);
      if (d2 >= d) continue;
      const zc = p.a * x + p.b * y + p.c, mid = zc + (this.padTop - p.t - this.padBot) / 2;
      const half = (p.t + this.padTop + this.padBot) / 2;
      d = Math.min(d, Nav.extrude(d2, (Math.abs(z - mid) - half) * p.cos));
    }
    const K = this.bk;
    if (K) {
      const i = Math.floor((y - K.y0) / K.S), j = Math.floor((x - K.x0) / K.S);
      if (i >= 0 && i < K.ny && j >= 0 && j < K.nx) {
        const L = K.lists[i * K.nx + j], B = this.boxes;
        for (let n = 0; n < L.length; n++) {
          const o = 8 * L[n], dx = x - B[o], dy = y - B[o + 1], ux = B[o + 2], uy = B[o + 3];
          const qx = Math.abs(dx * ux + dy * uy) - B[o + 4], qy = Math.abs(-dx * uy + dy * ux) - B[o + 5];
          const qz = Math.abs(z - (B[o + 6] + B[o + 7]) / 2) - (B[o + 7] - B[o + 6]) / 2;
          const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
          const e = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0);
          if (e < d) d = e;
        }
      }
    }
    return d;
  }

  grad(x, y, z, out) {
    const h = 0.02;
    out.set(this.dist(x + h, y, z) - this.dist(x - h, y, z), this.dist(x, y + h, z) - this.dist(x, y - h, z),
      this.dist(x, y, z + h) - this.dist(x, y, z - h));
    const L = out.length();
    if (L < 1e-9) out.set(0, 0, 1); else out.multiplyScalar(1 / L);
    return out;
  }

  // ---- the sweep -------------------------------------------------------------------------------------------------
  // from p0 (free) toward p1: the last free point along the move, the rest slid along the contact (3 contacts at most),
  // then pushed out to margin m; result in `out`.
  // A contact is a move INTO a surface: inside the contact band (closer than m + 2 mm) the march stops only where the
  // distance falls (at the start: where the move points against the surface's normal).  A move along the surface or
  // away from it marches on, so a camera resting at the margin is as free to orbit, pan or zoom out as anywhere else
  // (it had stopped at t = 0 whatever the direction: every move after a contact was frozen).  In the band the steps
  // are a share of the true distance (a lower bound: no step crosses a surface); the push-out restores the margin.
  sweep(p0, p1, m, out) {
    let px = p0.x, py = p0.y, pz = p0.z, rx = p1.x - p0.x, ry = p1.y - p0.y, rz = p1.z - p0.z;
    let contacts = 0;
    for (let it = 0; it < 4; it++) {
      const L = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (L < 1e-7) break;
      const ux = rx / L, uy = ry / L, uz = rz / L;
      let t = 0, hit = false, steps = 0, dPrev = Infinity, tPrev = 0;
      for (;;) {
        const d = this.dist(px + ux * t, py + uy * t, pz + uz * t) - m;
        if (d <= 0.002) {
          let inward;
          if (t === 0) {
            const n = this.grad(px, py, pz, G);
            inward = ux * n.x + uy * n.y + uz * n.z < -0.02;
          } else inward = d < dPrev - 1e-4 || d < -0.5 * m;
          if (inward) {
            // a distance that fell faster than the step (a jump in the field, e.g. a column whose top changes
            // abruptly): the contact is the last point before it, never the point past it
            if (t > 0 && d < dPrev - (t - tPrev) - 0.01) t = tPrev;
            hit = true; break;
          }
        }
        if (t >= L) break;
        dPrev = d; tPrev = t;
        t = Math.min(L, t + Math.max(d * 0.8, d < 0.05 ? 0.4 * (d + m) : 0, 0.02));
        if (++steps > 400) break;
      }
      px += ux * t; py += uy * t; pz += uz * t;
      if (!hit || it === 3) break;
      contacts++;
      const n = this.grad(px, py, pz, G);
      const k = 1 - t / L;
      rx *= k; ry *= k; rz *= k;
      const into = rx * n.x + ry * n.y + rz * n.z;
      if (into < 0) { rx -= n.x * into; ry -= n.y * into; rz -= n.z * into; }
    }
    // the push-out: each step along the gradient must itself be clear (marched, never through a solid) and gain
    // distance -- at a jump in the field (a column whose top changes at a ring edge) the gradient can point INTO a
    // solid, and an unchecked step had carried the camera through the 10 cm porch ceiling (fr_d wall-az236)
    let pushFail = false;
    for (let k = 0; k < 8; k++) {
      const d = this.dist(px, py, pz);
      if (d >= m - 1e-4) break;
      const n = this.grad(px, py, pz, G);
      const s = m - d + 0.002;
      const qx = px + n.x * s, qy = py + n.y * s, qz = pz + n.z * s;
      if (!this.segClear(px, py, pz, qx, qy, qz) || this.dist(qx, qy, qz) <= d) { pushFail = true; break; }
      px = qx; py = qy; pz = qz;
    }
    this.contacts = contacts;
    // never deeper than the move started: a push-out that could not restore the margin refuses the move -- the
    // camera stays where it was
    const dEnd = this.dist(px, py, pz);
    if (pushFail || dEnd < m - 0.01) {
      const d0 = this.dist(p0.x, p0.y, p0.z);
      if (dEnd < Math.min(m, d0) - 0.01) { this.stats.refused = (this.stats.refused || 0) + 1; return out.copy(p0); }
    }
    return out.set(px, py, pz);
  }

  // the straight segment a -> b stays outside every solid (lower-bound steps, so none is skipped)
  segClear(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (L < 1e-7) return true;
    let t = 0;
    for (let k = 0; k < 96; k++) {
      const d = this.dist(ax + dx * t / L, ay + dy * t / L, az + dz * t / L);
      if (d < 0.004) return false;
      if (t >= L) return true;
      t = Math.min(L, t + Math.max(d * 0.9, 0.003));
    }
    return false;
  }

  onChange() {
    if (!this.on) return;                        // (tests switch it off at run time: the same start with and without)
    const cam = this.camera, ctl = this.controls;
    const cur = toWorld(cam.position, new THREE.Vector3()), tgt = toWorld(ctl.target, new THREE.Vector3());
    if (!this.user) { this.prev.copy(cur); this.prevT.copy(tgt); return; }
    const t0 = performance.now();
    this.stats.changes++;
    const panned = tgt.distanceToSquared(this.prevT) > 1e-12;
    const q = this.sweep(this.prev, cur, this.mEff, new THREE.Vector3());
    const dx = q.x - cur.x, dy = q.y - cur.y, dz = q.z - cur.z;
    let moved = false;
    if (dx * dx + dy * dy + dz * dz > 1e-12) {
      cam.position.add(toThree(dx, dy, dz, W));
      if (panned) ctl.target.add(W);
      moved = true;
    }
    // a panned orbit target stays over the lot's surroundings and above the ground (an orbit or a zoom leaves it as
    // the view set it: a photo camera's target 15 m ahead may lie below the ground, and moving it would turn the view)
    if (panned) {
      const T = toWorld(ctl.target, new THREE.Vector3());
      const tx = Math.min(Math.max(T.x, -90), 70), ty = Math.min(Math.max(T.y, -80), 60);
      const tz = Math.min(Math.max(T.z, this.T ? this.terrainZ(tx, ty) : -5), 40);
      if (tx !== T.x || ty !== T.y || tz !== T.z) {
        const s = toThree(tx, ty, tz, new THREE.Vector3()).sub(ctl.target);   // the camera moves with it: the pan stops
        ctl.target.add(s);
        if (tx !== T.x || ty !== T.y) cam.position.add(s.setY(0));
        moved = true;
      }
    }
    // consistent with the controls' limits, so that their next update leaves the camera where it is
    const off = W.copy(cam.position).sub(ctl.target);
    let r = off.length();
    if (r > 1e-9) {
      const minD = ctl.minDistance, maxD = ctl.maxDistance;
      if (r < minD || r > maxD) {
        const want = Math.min(Math.max(r, minD + 1e-3), maxD - 1e-3);
        ctl.target.copy(cam.position).addScaledVector(off, -want / r);
        off.copy(cam.position).sub(ctl.target); r = want; moved = true;
      }
      const cosMax = Math.cos(ctl.maxPolarAngle);
      if (off.y < r * cosMax - 1e-6) {                 // below the polar limit: lower the target, keep the camera
        const h = Math.sqrt(Math.max(off.x * off.x + off.z * off.z, 1e-9));
        const want = h / Math.tan(ctl.maxPolarAngle) + 1e-4;
        ctl.target.y = cam.position.y - want;
        moved = true;
      }
    }
    if (moved) { cam.lookAt(ctl.target); this.stats.corrected++; }
    toWorld(cam.position, this.prev);
    toWorld(ctl.target, this.prevT);
    const d = this.dist(this.prev.x, this.prev.y, this.prev.z);
    this.mEff = Math.min(this.margin, Math.max(this.mEff, d - 0.005));
    const ms = performance.now() - t0;
    this.stats.ms += ms;
    this.stats.maxMs = Math.max(this.stats.maxMs, ms);
  }

  // (tests) distance at a world point / where the camera is
  distAt(p) { return this.on ? this.dist(p[0], p[1], p[2]) : null; }
  cameraWorld() { const v = toWorld(this.camera.position, new THREE.Vector3()); return [v.x, v.y, v.z]; }
}
