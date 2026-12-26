// Forked from sfo3d/js/live/controls.js @ a967f9b. Kept: CameraRig (map-style pan / zoom / rotate / tilt with mouse, touch
// and keyboard; one-finger drag pans, two fingers pinch-zoom about their midpoint, twist rotates, move together tilts; a
// tap calls onTap; flick inertia; follow and chase of an aircraft; the first-person tower eye; eased flyTo) and its
// yaw convention (yaw = bearing FROM the target TO the camera, radians; pitch > 0 = camera above the target).
// Changed for HWD (fork map 2.5 / 2.10): ground picking and the camera floor use heightAt (site.groundY: the NAVD 88 field
// surface 8.4-15.9 m, not sfo3d's constant GROUND_Y = 3); near / split / far for a 2-km field and 8-15 m aircraft:
// near 0.2-5 m (also <= 0.3 x the camera's height above the ground), split 4-8 km (the renderer draws blended items -
// paint, light sprites such as the VASI / PAPI - in the near range only: P2 docs/phase2_world.md asks for >= ~2.5 km),
// far 40 km (P2's terrain extent), shadow cascades scaled with the distance (P2's dev page values); zoom 12 m - 30 km and
// panning within 15 km of the ARP; follow distance 3.5 x the aircraft length, at least 35 m (sfo3d: 2.6 L, 60-400 m, for
// airliners); a portrait screen (phone) moves orbit cameras back (P2 dev/world.js portrait rule), the tower eye has a lens of its own there (app.js VIEWS);
// mouse: left drag pans, right / middle drag or a modifier rotates (as sfo3d).
// Phase 6 (docs/phase6_page.md section 4): on a touch screen ONE finger orbits (turn and tilt), TWO fingers pan, zoom and twist - a twist counts only
// after TWIST_ON, so a pinch does not turn the view; a finger that took part in a two-finger gesture never ends as a tap; setInset(top, bottom): the
// pixels a sheet covers, the followed aircraft is then aimed at the middle of what is left (follow and chase only).
// 2026-12-24 (W-009): roofAt(x, z) gives the top of the building at a place, or null. Follow and chase start on a side from which no building hides the aircraft (freeYaw); a chase that
// had to start beside the aircraft goes behind it as soon as nothing stands there.
// 2026-12-25 (F-099): the camera does not go into a building: over an outline its lowest height is the roof + 1 m (floorAt). The tower eye stands in the cab all the same, and a camera
// that is set past this rig (HWD.setCamera: films, test views) goes where it is told.
// 2026-12-26: once up it stays up until no building lies within 2.5 m, and it rises and sinks in about 0.3 s, ahead of the wall (settle). Before, it hopped along a wall and at a flat crossing.
// Dropped: nothing.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const DEG = Math.PI / 180;
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
const TWIST_ON = 7 * DEG;   // [inf]
const RISE = 14, AHEAD = 0.3, JUMP = 20;   // settle(): 1/s of the damped rise (95 % after 0.34 s); s looked ahead; m in one frame, from there on it is a cut and no motion
export const CONTROLS_HTML = '<p><b>Touch:</b> one finger turns and tilts the view · two fingers move it, pinch to zoom, twist to rotate · tap an aircraft, its label or a list row for its card. <b>Mouse:</b> drag moves the map, right-drag turns, wheel zooms. <i>Follow</i> keeps an aircraft in view, <i>Chase</i> flies behind it, <i>Free camera</i> lets go.</p>';
export const RIG_LIMITS = { minDist: 12, maxDist: 30000, panR: 15000, far: 40000, splitMin: 4000, splitMax: 8000 };

export class CameraRig {
  constructor(el, { heightAt = () => 11.4, roofAt = null, onTap = null, onUserMove = null } = {}) {
    this.el = el; this.heightAt = heightAt; this.roofAt = roofAt; this.beside = false; this.besideT = 0; this.onTap = onTap; this.onUserMove = onUserMove;   // beside: a chase started off the tail (freeYaw)
    this.target = [40, 12, 30]; this.yaw = 202 * DEG; this.pitch = 30 * DEG; this.dist = 2700; this.fov = 45 * DEG;
    this.mode = 'orbit'; this.followFn = null; this.chase = false; this.chaseOff = 0; this.fp = null;
    this.anim = null; this.air = null; this.pointers = new Map(); this.vel = null; this.W = 1; this.H = 1;
    this.inset = { top: 0, bottom: 0 }; this.lift = 0;   // px the aimed point sits above the middle of the canvas (eased)
    this.bind();
  }
  // portrait screens (phones): the views are framed for 16:9; keep most of the horizontal coverage (P2 dev/world.js)
  portraitK() { const a = this.W / Math.max(1, this.H); return a < 1 ? Math.min(2.4, (16 / 9) / a * 0.62) : 1; }
  /** Lowest height of the camera at a place, and what lies below it: 2 m above the ground, 1 m above the roof of a building. A building is higher than 2.5 m (a fence is not) and wide: of eight
   *  places `r` metres around, two neighbours lie under it (none do at a pole). So the camera is up before it reaches the wall. */
  floorAt(x, z, r = 1) {
    const g = this.heightAt(x, z); if (!this.roofAt) return { min: g + 2, base: g, over: false };
    let top = -1e9, first = false, last = false, wide = false; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r, t = this.roofAt(u, v), in_ = t != null && t - this.heightAt(u, v) > 2.5; if (in_) { top = Math.max(top, t); wide = wide || last; } if (!i) first = in_; last = in_; }
    return (wide || (first && last)) && top + 1 > g + 2 ? { min: top + 1, base: top, over: true } : { min: g + 2, base: g, over: false };
  }
  /** what places the camera, and the place it would have if nothing stood in its way */
  pose() { return [this.target[0], this.target[2], this.yaw, this.pitch, this.dist * (this.mode === 'follow' ? 1 : this.portraitK())]; }
  wished([x, z, yaw, pitch, d]) { return [x + Math.cos(pitch) * Math.sin(yaw) * d, this.target[1] + Math.sin(pitch) * d, z - Math.cos(pitch) * Math.cos(yaw) * d]; }
  /** Once a frame: how far the lowest height stands above the 2 m over the ground (air.rise), eased. It goes up for a building within 1 m of the camera or of its way in the next 0.3 s, and down when none is
   *  within 2.5 m. A camera that is nearly in a building all the same (a fast pan) is put over the roof at once. After a cut there is nothing to ease. */
  settle(dt) {
    if (!this.roofAt || this.mode === 'fp') { this.air = null; return; }
    const P = this.pose(), p = this.wished(P), g = this.heightAt(p[0], p[2]) + 2, A = this.air, roof = (q, r) => { const F = this.floorAt(q[0], q[2], r); return F.over ? F.min : null; }, here = roof(p); let top = here;
    if (!A || Math.hypot(p[0] - A.p[0], p[2] - A.p[2]) > JUMP) { this.air = { p, P, way: [0, 0, 0, 0, 0], up: top != null, rise: top != null ? top - g : 0, v: 0 }; return; }
    if (!(dt > 0)) return;
    const k = 1 - Math.exp(-dt / 0.1); for (let i = 0; i < 5; i++) A.way[i] += ((P[i] - A.P[i]) / dt - A.way[i]) * k; A.p = p; A.P = P;
    for (let i = 1; i <= 3; i++) { const q = roof(this.wished(P.map((v, j) => v + A.way[j] * AHEAD * i / 3))); if (q != null) top = Math.max(q, top ?? q); }
    if (top == null && A.up) top = roof(p, 2.5) ?? roof(p, 1.75); A.up = top != null;
    const want = A.up ? Math.max(0, top - g) : 0, x = A.rise - want, a = A.v + RISE * x, e = Math.exp(-RISE * dt); A.rise = want + (x + a * dt) * e; A.v = (A.v - RISE * a * dt) * e;
    const t = here != null ? this.roofAt(p[0], p[2]) : null; if (t != null && g + A.rise < t + 0.3) { A.rise = t + 0.3 - g; A.v = Math.max(0, A.v); }
  }
  // ---------------------------------------------------------------- camera output (renderer camera, fork map 2.5)
  camera() {
    if (this.mode === 'fp') {
      const f = this.fp;
      const dir = [Math.cos(f.pitch) * Math.sin(f.yaw), Math.sin(f.pitch), -Math.cos(f.pitch) * Math.cos(f.yaw)];
      return { pos: f.pos.slice(), dir, fov: Math.min(75 * DEG, f.fov), near: 0.8, split: 3000, far: RIG_LIMITS.far, shadowSplits: [150, 600, 2500] };
    }
    const P = this.pose(), d = P[4], pos = this.wished(P), A = this.air;
    // settle() has the height for this place and for what a finger moves between two frames; a place set without a frame (test views) is worked out on the spot
    const F = this.floorAt(pos[0], pos[2]); if (A && Math.hypot(pos[0] - A.p[0], pos[2] - A.p[2]) < 3) { const g = this.heightAt(pos[0], pos[2]); F.min = g + 2 + A.rise; if (F.base > F.min) F.base = g; }
    if (pos[1] < F.min) pos[1] = F.min;
    const hAbove = Math.max(1, pos[1] - F.base);
    // a sheet over the lower part of the screen: the camera looks lower by the angle that puts the aimed point in the middle of the free part (not past
    // straight down)
    let dir; if (Math.abs(this.lift) > 0.5) {
      const f = norm(sub(this.target, pos)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), down = Math.asin(clamp(-f[1], -1, 1));
      const a = Math.min(Math.atan(2 * this.lift / this.H * Math.tan(this.fov / 2)), Math.max(0, 89 * DEG - down)), c = Math.cos(a), s = Math.sin(a);
      dir = [f[0] * c - u[0] * s, f[1] * c - u[1] * s, f[2] * c - u[2] * s];
    }
    return { pos, target: this.target.slice(), ...(dir ? { dir } : {}), fov: this.fov, near: clamp(Math.min(d * 0.004, hAbove * 0.3), 0.2, 5), split: clamp(d * 3.5, RIG_LIMITS.splitMin, RIG_LIMITS.splitMax), far: RIG_LIMITS.far,
      shadowSplits: [Math.max(60, d * 0.6), Math.max(400, d * 2.2), Math.max(2500, d * 4.5)] };
  }
  /** px of the canvas covered at the top and at the bottom (sheets on a phone) */
  setInset(top, bottom) { this.inset.top = top; this.inset.bottom = bottom; }
  // ---------------------------------------------------------------- per-frame update
  update(dt) {
    { const want = this.mode === 'follow' ? clamp((this.inset.bottom - this.inset.top) / 2, -0.4 * this.H, 0.4 * this.H) : 0;
      this.lift += (want - this.lift) * (dt > 0 ? 1 - Math.exp(-dt / 0.18) : 1); }
    if (this.anim) {
      const A = this.anim; A.t += dt; const u = ease(Math.min(1, A.t / A.dur));
      const fo = A.to.follow && this.followFn ? this.followFn() : null;
      const tgt = fo ? fo.p : A.to.target;
      for (let k = 0; k < 3; k++) this.target[k] = A.from.target[k] + (tgt[k] - A.from.target[k]) * u;
      this.dist = Math.exp(Math.log(A.from.dist) + (Math.log(A.to.dist) - Math.log(A.from.dist)) * u);
      this.yaw = A.from.yaw + wrapPi(A.to.yaw - A.from.yaw) * u; this.pitch = A.from.pitch + (A.to.pitch - A.from.pitch) * u;
      if (A.to.fov) this.fov = A.from.fov + (A.to.fov - A.from.fov) * u;
      if (A.t >= A.dur) this.anim = null; this.foP = fo ? fo.p.slice() : null;
    } else if (this.mode === 'follow' && this.followFn) {
      const f = this.followFn(); if (!f) { this.mode = 'orbit'; this.followFn = null; } else {
        // the aimed point goes with the aircraft, what it is off by dies away (Phase 6: a plain lag of 0.25 s kept it 12 m behind an aircraft at 90 kt)
        const k = Math.exp(-dt / 0.25), P = this.foP || f.p;
        for (let i = 0; i < 3; i++) this.target[i] = f.p[i] + (this.target[i] - P[i]) * k;
        this.foP = f.p.slice();
        if (this.chase && this.beside && (this.besideT += dt) > 0.5) { this.besideT = 0; if (this.clearTo(f.p, f.hdg + Math.PI, this.pitch, this.dist) >= this.dist) { this.beside = false; this.chaseOff = 0; } }
        if (this.chase) { const want = f.hdg + Math.PI + this.chaseOff; this.yaw += wrapPi(want - this.yaw) * (1 - Math.exp(-dt / 1.2)); }
      }
    }
    if (this.vel && !this.pointers.size) { // inertia after a flick
      const v = this.vel; const k = Math.exp(-dt / 0.35);
      if (v.kind === 'pan') this.panBy(v.x * dt, v.y * dt); else if (v.kind === 'orbit') this.orbitBy(v.x * dt, v.y * dt);
      v.x *= k; v.y *= k; if (Math.hypot(v.x, v.y) < 2) this.vel = null;
    }
    this.settle(dt);
  }
  /** jump without animation (QA views, first frame) */
  set(to) { this.anim = null; this.air = null; this.mode = 'orbit'; this.followFn = null; this.chase = false; this.target = (to.target || this.target).slice(); if (to.dist != null) this.dist = to.dist; if (to.yaw != null) this.yaw = to.yaw; if (to.pitch != null) this.pitch = to.pitch; if (to.fov != null) this.fov = to.fov; }
  flyTo(to, dur = 1.6) {
    this.anim = { t: 0, dur, from: { target: this.target.slice(), dist: this.dist, yaw: this.yaw, pitch: this.pitch, fov: this.fov },
      to: { target: to.target || this.target.slice(), dist: to.dist ?? this.dist, yaw: to.yaw ?? this.yaw, pitch: to.pitch ?? this.pitch, fov: to.fov, follow: !!to.follow } };
  }
  setFollow(fn, opts = {}) {
    this.foP = null; this.followFn = fn; this.mode = 'follow'; this.chase = !!opts.chase; this.chaseOff = 0;
    const f = fn(); if (!f) return;
    const dist = opts.dist ?? clamp(f.L * 3.5, 35, 300), pitch = opts.pitch ?? clamp(this.pitch, 10 * DEG, 32 * DEG), want = this.chase ? f.hdg + Math.PI : this.yaw, yaw = this.freeYaw(f.p, want, pitch, dist);
    this.beside = this.chase && yaw !== want; if (this.beside) this.chaseOff = wrapPi(yaw - want);
    this.flyTo({ target: f.p, dist, yaw, pitch, fov: 45 * DEG, follow: true }, opts.dur ?? 1.4);
  }
  /** How far (m) one sees from the point p toward a camera at this yaw, pitch and distance before a building stands in the way; the distance itself if nothing does. */
  clearTo(p, yaw, pitch, dist) {
    if (!this.roofAt) return dist; const cp = Math.cos(pitch), sp = Math.sin(pitch), sx = Math.sin(yaw), cz = Math.cos(yaw);
    for (let s = 2; s <= dist + 1; s += 1) { const x = p[0] + cp * sx * s, z = p[2] - cp * cz * s, top = this.roofAt(x, z); if (top != null && Math.max(p[1] + sp * s, this.heightAt(x, z) + 2) < top + 1) return Math.min(s, dist - 1); }
    return dist;
  }
  /** The yaw nearest to the wished one with a free view of p, 12 degrees of it on both sides (so that a wall does not fill the picture); the one with the farthest view if no side is free. */
  freeYaw(p, yaw, pitch, dist) {
    let best = yaw, far = this.clearTo(p, yaw, pitch, dist); if (far >= dist) return yaw;
    for (let k = 1; k <= 12; k++) for (const sg of [1, -1]) { const y = yaw + sg * k * 15 * DEG, c = Math.min(...[-12, 0, 12].map(a => this.clearTo(p, y + a * DEG, pitch, dist))); if (c >= dist) return y; if (c > far) { far = c; best = y; } }
    return best;
  }
  stopFollow() { if (this.mode === 'follow') this.mode = 'orbit'; this.followFn = null; this.chase = false; }
  setTower(pos, look) { this.stopFollow(); this.anim = null; this.mode = 'fp'; this.fp = { pos: pos.slice(), yaw: look.yaw, pitch: look.pitch, fov: look.fov || 55 * DEG }; }
  leaveTower() { if (this.mode === 'fp') this.mode = 'orbit'; }
  // ---------------------------------------------------------------- motions
  pxToM() { return 2 * this.dist * this.portraitK() * Math.tan(this.fov / 2) / this.H; }
  panBy(dx, dy) {
    if (this.mode === 'fp') { this.orbitBy(dx, dy); return; }
    if (this.mode === 'follow') { this.orbitBy(dx, dy); return; }
    const s = this.pxToM() * (1 + 0.6 * (1 - Math.sin(this.pitch)));
    const r = [-Math.cos(this.yaw), 0, -Math.sin(this.yaw)], f = [-Math.sin(this.yaw), 0, Math.cos(this.yaw)]; // screen right, forward (horizontal)
    this.target[0] += (-dx * r[0] + dy * f[0]) * s; this.target[2] += (-dx * r[2] + dy * f[2]) * s;
    const R = Math.hypot(this.target[0], this.target[2]); if (R > RIG_LIMITS.panR) { this.target[0] *= RIG_LIMITS.panR / R; this.target[2] *= RIG_LIMITS.panR / R; }
    this.target[1] = this.heightAt(this.target[0], this.target[2]);
  }
  orbitBy(dx, dy) {
    if (this.mode === 'fp') { const f = this.fp; const k = f.fov / this.H; f.yaw -= dx * k; f.pitch = clamp(f.pitch + dy * k, -60 * DEG, 40 * DEG); return; }
    if (this.mode === 'follow' && this.chase) { this.beside = false; this.chaseOff = wrapPi(this.chaseOff + dx * 0.005); }
    else this.yaw += dx * 0.005;
    this.pitch = clamp(this.pitch + dy * 0.004, 2 * DEG, 88 * DEG);
  }
  zoomBy(f, sx, sy) {
    if (this.mode === 'fp') { this.fp.fov = clamp(this.fp.fov * f, 4 * DEG, 75 * DEG); return; }
    const nd = clamp(this.dist * f, RIG_LIMITS.minDist, RIG_LIMITS.maxDist);
    // zoom toward the ground point under the cursor / pinch midpoint (orbit mode)
    if (sx != null && this.mode === 'orbit') {
      const hit = this.groundHit(sx, sy);
      if (hit) { const k = 1 - nd / this.dist; this.target[0] += (hit[0] - this.target[0]) * k; this.target[2] += (hit[2] - this.target[2]) * k; this.target[1] = this.heightAt(this.target[0], this.target[2]); }
    }
    this.dist = nd;
  }
  /** screen point (CSS px) -> ground point [x, y, z] (ray against the field surface: plane at the target's height, then
   *  one refinement at the hit's own height), or null */
  groundHit(sx, sy) {
    const c = this.camera(); const pos = c.pos;
    const f = c.dir || norm(sub(c.target, pos)); const r = norm(cross(f, [0, 1, 0])); const u = cross(r, f);
    const th = Math.tan(this.fov / 2), asp = this.W / this.H;
    const nx = (sx / this.W) * 2 - 1, ny = 1 - (sy / this.H) * 2;
    const d = norm([f[0] + r[0] * nx * th * asp + u[0] * ny * th, f[1] + r[1] * nx * th * asp + u[1] * ny * th, f[2] + r[2] * nx * th * asp + u[2] * ny * th]);
    if (d[1] > -1e-3) return null;
    let y = this.target[1], t = (y - pos[1]) / d[1]; if (t > 60000) return null;
    y = this.heightAt(pos[0] + d[0] * t, pos[2] + d[2] * t); t = (y - pos[1]) / d[1];
    return [pos[0] + d[0] * t, y, pos[2] + d[2] * t];
  }
  // ---------------------------------------------------------------- input
  bind() {
    const el = this.el;
    el.style.touchAction = 'none';
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      try { el.setPointerCapture(e.pointerId); } catch (err) { }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: e.timeStamp, btn: e.button, touch: e.pointerType === 'touch', mod: e.ctrlKey || e.shiftKey || e.altKey || e.metaKey });
      this.anim = null; this.vel = null; this.gesture = null; this.twist = 0; this.twisting = false;
      if (this.pointers.size > 1) for (const q of this.pointers.values()) q.multi = true;
      if (this.onUserMove) this.onUserMove();
    });
    const end = (e) => {
      const p = this.pointers.get(e.pointerId); if (!p) return;
      this.pointers.delete(e.pointerId);
      const moved = Math.hypot(e.clientX - p.x0, e.clientY - p.y0), dt = e.timeStamp - p.t0;   // the events' own times: on a slow frame both are handled late
      if (e.type === 'pointerup' && moved < 10 && dt < 500 && !this.gesture && !p.multi && this.onTap) { const r = el.getBoundingClientRect(); this.onTap(e.clientX - r.left, e.clientY - r.top); }
      if (this.pointers.size < 2) this.gesture = null;
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('pointermove', e => {
      const p = this.pointers.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; const now = performance.now();
      if (this.pointers.size === 1) {
        if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 6) this.gesture = this.gesture || 'drag';
        if (!this.gesture && p.touch) { p.x = e.clientX; p.y = e.clientY; return; }   // a tap that trembles does not turn the view
        const orbit = p.touch || p.btn === 2 || p.btn === 1 || p.mod || this.mode === 'follow' || this.mode === 'fp';
        if (orbit) this.orbitBy(dx, dy); else this.panBy(dx, dy);
        const dtp = Math.max(8, now - (p.t || now - 16)); this.vel = { kind: orbit ? 'orbit' : 'pan', x: dx / dtp * 1000, y: dy / dtp * 1000 };
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const before = { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x) };
        p.x = e.clientX; p.y = e.clientY;
        const after = { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x) };
        this.gesture = 'multi'; this.vel = null;
        if (before.d > 10 && after.d > 10) {
          const r = el.getBoundingClientRect();
          this.zoomBy(before.d / after.d, after.cx - r.left, after.cy - r.top);
          const da = wrapPi(after.ang - before.ang), dx = after.cx - before.cx, dy = after.cy - before.cy; this.twist += da;
          if (!this.twisting && Math.abs(this.twist) > TWIST_ON) this.twisting = true;
          if (this.mode === 'fp') this.orbitBy(dx, dy);
          else {
            if (this.twisting) { if (this.mode === 'follow' && this.chase) { this.beside = false; this.chaseOff -= da; } else this.yaw -= da; }
            if (this.mode === 'orbit') this.panBy(dx, dy);
          }
        }
        return;
      }
      p.x = e.clientX; p.y = e.clientY; p.t = now;
    });
    el.addEventListener('wheel', e => {
      e.preventDefault(); this.anim = null; if (this.onUserMove) this.onUserMove();
      const r = el.getBoundingClientRect();
      const k = e.deltaMode === 1 ? 0.05 : 0.0016;
      this.zoomBy(Math.exp(clamp(e.deltaY, -300, 300) * k), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    window.addEventListener('keydown', e => {
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      const s = 40; let used = true;
      switch (e.key) {
        case 'ArrowLeft': case 'a': this.panBy(s, 0); break; case 'ArrowRight': case 'd': this.panBy(-s, 0); break;
        case 'ArrowUp': case 'w': this.panBy(0, s); break; case 'ArrowDown': case 's': this.panBy(0, -s); break;
        case 'q': this.orbitBy(-30, 0); break; case 'e': this.orbitBy(30, 0); break;
        case 'r': this.orbitBy(0, 25); break; case 'f': this.orbitBy(0, -25); break;
        case '+': case '=': this.zoomBy(0.8); break; case '-': case '_': this.zoomBy(1.25); break;
        default: used = false;
      }
      if (used) { this.anim = null; if (this.onUserMove) this.onUserMove(); }
    });
  }
  resize(W, H) { this.W = W; this.H = H; }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
