// Puts the detailed jet bridges (js/world/gse_bridge.js) into the gate engine's own meshes: the engine calls bridgeFixed() once per bridge and bridgePose() for every
// pose; here both are replaced on the one engine of the page, on the same numbers (pose, sections, floors, stair side, solids stay the engine's). What the engine alone
// can do - the corridor between drum and tunnel cut against the fixed link, the closure fitted to the fuselage, the stand number sign and the light sprites - is still
// its own code: it runs into a sieve that lets those shapes through and drops the rest.
import { m4, v3 } from '../math.js';
import { GeoBuf, bellows, bellowsOf } from '../live/gate_system.js';
import * as B from './gse_bridge.js';

const DEG = Math.PI / 180, WALK_W = 2.6, WALK_H = 3.0;   // (the fixed link's size in the engine)
class Sieve extends GeoBuf {   // out: where what may pass goes; recol: [colour, extra] for the corridor
  constructor() { super(64, 64); this.out = null; this.fixed = false; }
  to(out, fixed) { this.reset(); this.out = out; this.fixed = fixed; return this; }
  vert() { return 0; } tri() { } box() { }
  quad(a, b, c, d, col, e) { if (this.fixed) return; const N = B.NECK_MAT; this.out.quad(a, b, c, d, N.c4 || (N.c4 = [...N.c, 1]), N.e); }
  extrude(p, y0, y1, wc, we, rc, re) { if (this.fixed) return this.out.extrude(p, y0, y1, wc, we, rc, re); const N = B.NECK_MAT, c = [...N.c, 1]; this.out.extrude(p, y0, y1, c, N.e, c, N.e); }
  cap(p, y, c, e, up) { if (this.fixed) this.out.cap(p, y, c, e, up); else { const N = B.NECK_MAT; this.out.cap(p, y, [...N.c, 1], N.e, up); } }
  cylinder(r, h, seg, c, e, M, cap) { if (this.fixed && r < 0.2) this.out.cylinder(r, h, seg, c, e, M, cap); }
}
const q = (x, s) => Math.round(x / s) * s, hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/** near: Set of stand ids drawn in full detail; feet: Map(bridge -> {id, L}) filled with the dark feet of its wheels, NearLayer.foot() arguments */
export function fitBridges(sys, G, near, feet = new Map()) {
  const fixed0 = sys.bridgeFixed, pose0 = sys.bridgePose, sig0 = sys.poseSig, gse0 = sys.gseSig, S = new Sieve(), part = B.part, emit = B.emit;
  sys.poseSig = function (g) { const s = sig0.call(this, g); return s === '' || s === 'A' || !near.has(g.id) ? s : s + '|N'; };
  sys.gseSig = function (g, pose) { return gse0.call(this, g, pose && pose.endsWith('|N') ? pose.slice(0, -2) : pose); };   // (the places of the vehicles do not depend on the detail)
  // (the link, its columns and the rotunda never move, but they are written with the pose, so that they change their detail with the rest of the bridge)
  sys.bridgeFixed = function (g, b, geo, sgn) { fixed0.call(this, g, b, S.to(geo, true), sgn); };
  function still(g, b, geo, far) {
    let run = 0; const rot = b.rot, f = far ? 'f' : 'n';
    for (const W of sys.ownWalk(b)) { const A = W.first ? v3.add(W.A, v3.mul(W.d, -0.3)) : W.drawA || W.A, d = v3.sub(W.B, A), L = v3.len(d); if (L < 0.05) continue; const Lq = Math.max(0.5, q(L, 0.5)), D = part('link' + f + Lq, () => B.link(Lq, WALK_W, WALK_H, far || Lq < 1.5), {}, far); emit(geo, D, m4.mul(m4.basis(d, [0, 1, 0], A), m4.scale(L / Lq, 1, 1)));
      const L2 = Math.hypot(W.B[0] - W.A[0], W.B[2] - W.A[2]); for (let s = 7 - (run % 14); s < L2; s += 14) { const p = v3.lerp(W.A, W.B, s / L2); if (s < 1.5 || L2 - s < b.rotR + 1.5 && W.last || !sys.columnOk(b, p)) continue; const H = q(p[1] - G - 0.30, 0.05); emit(geo, part('lcol' + f + H.toFixed(2), () => B.linkColumn(H, far), { ground: 0 }, far), m4.basis(W.d, [0, 1, 0], [p[0], G, p[2]])); } run += L2; }
    const R = q(b.rotR, 0.05), H = q(b.Hr, 0.02); emit(geo, part(`rot${f}${R.toFixed(2)},${H.toFixed(2)}`, () => B.rotunda(R, H, far), { ground: 0 }, far), m4.basis([b.u ? b.u[0] : 1, 0, b.u ? b.u[2] ?? b.u[1] ?? 0 : 0], [0, 1, 0], [rot[0], G, rot[2]]));
  }
  sys.bridgePose = function (g, b, k, geo) {
    const n0 = (this.sprites || []).length, Q = pose0.call(this, g, b, k, S.to(geo, false)), p = Q.q, m = b.m, rot = b.rot, u = Q.dir, side = v3.norm(v3.cross(u, [0, 1, 0])), far = !near.has(g.id), f = far ? 'f' : 'n', at = (s, y) => [rot[0] + u[0] * s, y, rot[2] + u[2] * s], fl = (s) => G + this.floorAt(b, p, s), hd = [u[0], 0, u[2]], UP = [0, 1, 0];
    still(g, b, geo, far); const secs = this.sections(b, p.e), n = secs.length, dc = this.driveAt(b, p.e), board = hash(g.name) % B.BOARDS;
    secs.forEach(([s0, s1, w, h], i) => { const dy = (h - secs[0][3]) / 2, A = at(s0, fl(s0) - dy), Z = at(s1, fl(s1) - dy), L = +(s1 - s0).toFixed(3), bd = i === n - 1 ? board : null, col = i === n - 1 ? q(dc - s0, 0.1) : 0; const D = part(`sec${f}${L},${w},${h},${i},${n},${bd},${col.toFixed(1)}`, () => B.section(L, w, h, i, n, bd, col, far), {}, far); emit(geo, D, m4.basis(v3.sub(Z, A), UP, A)); });
    const last = secs[n - 1], dy = (last[3] - secs[0][3]) / 2, slope = v3.sub(at(last[1], fl(last[1])), at(last[0], fl(last[0]))), w = last[2], h = last[3];
    emit(geo, part(`dup${f}${w},${h}`, () => B.driveUp(w, h, far), {}, far), m4.basis(hd, UP, at(dc, fl(dc) - dy))); emit(geo, part(`dlo${f}${w}`, () => B.driveLow(w, far), { ground: 0 }, far), m4.basis(hd, UP, at(dc, G)));
    { // the wheels stand across the tunnel while the bridge swings, along it while it drives out or in; a bridge at rest keeps the angle it came with
      let a = 1.1 - 2.2 * ((hash(g.name + b.door) % 100) / 100); const X = this.anims.get(g.id), PL = X && X.plans && X.plans.get(b); if (PL && PL.ok && PL.total) { const q0 = this.qAt(b, PL, Math.max(0, k - 0.004)), q1 = this.qAt(b, PL, Math.min(1, k + 0.004)), P2 = (c) => { const s = this.driveAt(b, c.e); return [Math.cos(c.a) * s, Math.sin(c.a) * s]; }, A = P2(q0), Z = P2(q1), d = [Z[0] - A[0], Z[1] - A[1]]; if (Math.hypot(...d) > 1e-4) a = Math.atan2(d[0] * -u[2] + d[1] * u[0], d[0] * u[0] + d[1] * u[2]); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; }
      const D = part('bog' + f, () => B.bogie(far), { ground: 0 }, far), wd = [u[0] * Math.cos(a) - u[2] * Math.sin(a), 0, u[2] * Math.cos(a) + u[0] * Math.sin(a)]; for (const s of [-1, 1]) { const c = v3.add(at(dc, G), v3.mul(side, s * (w / 2 + 0.33))); emit(geo, D, m4.basis(wd, UP, c)); }
      if (!far) { const F = []; for (const s of [-1, 1]) { const c = v3.add(at(dc, G), v3.mul(side, s * (w / 2 + 0.33))); for (const x of [-0.56, 0.56]) for (const z of [-0.26, 0.26]) F.push([c[0] + wd[0] * x - wd[2] * z, c[2] + wd[2] * x + wd[0] * z, wd[0], wd[2], 0.40, 0.40, 0.82]); F.push([c[0], c[2], wd[0], wd[2], 1.35, 0.85, 0.40]); } feet.set(g.id + '|' + (this.bridgesOf(g) || []).indexOf(b), { id: g.id, L: F }); } }
    const ps = Math.max(last[0] + 0.7, dc - 1.8), py = fl(ps) - 0.15, clear = py - G; if (clear > 1.8) emit(geo, part(`pca${clear > 2.3}${f}`, () => B.pca(clear > 2.3, far), {}, far), m4.basis(hd, UP, at(ps, py - (far ? 0 : 0.22))));
    const piv = Q.cab, fc = Q.facing, cabM = m4.basis(fc, UP, piv), fr = m.spacer - 0.45, bell = 0.45 + 0.15 * Q.kk, shp = Q.kk > 0 && Q.plan && Q.plan.ok ? bellowsOf(Q.T, b.upper ? 3 : (b.door || 1), Q.kk) : null, open = !shp, on = k > 0.001 && k < 0.999; for (let i = n0; i < (this.sprites || []).length; i++) if (this.sprites[i].beacon) this.sprites[i].p = m4.xform(cabM, B.BEACON);   // (the glow sits on the lamp that is drawn)
    emit(geo, part(`cab${f}${fr.toFixed(3)}${open}${on}`, () => B.cab(fr, open, far, on), {}, far), cabM); if (shp) { const c = B.CANOPY_MAT; bellows(geo, cabM, fr, bell, shp, Q.kk, c.c4 || (c.c4 = [...c.c, 1]), c.e); }
    const sd = b.stairSide || 1, sL = p.e - 3.3, hL = fl(sL), lp = v3.add(at(sL, hL), v3.mul(side, sd * 2.15)), H = Math.max(0.7, q(hL - G, 0.05)); emit(geo, part(`st${f}${H.toFixed(2)}`, () => B.stair(H, far), far ? null : { dirs: 12, res: 48 }), m4.basis([-hd[0], 0, -hd[2]], UP, lp));
    return Q;
  };
  const dummy = new GeoBuf(1024, 2048);
  /** build at most n parts of stand g's bridges in full detail; true when nothing is missing any more */
  return function prepare(g, n) { const had = near.has(g.id), sp = sys.sprites; near.add(g.id); sys.sprites = []; B.budget(n); try { for (const b of sys.bridgesOf(g)) { const k = sys.anims.get(g.id); sys.bridgePose(g, b, k ? k.k || 0 : g.acType && sys.docks(g, b) ? 1 : 0, dummy.reset()); } return true; } catch (e) { if (e !== B.NOT_YET) throw e; return false; } finally { B.budget(Infinity); sys.sprites = sp; if (!had) near.delete(g.id); } };
}
